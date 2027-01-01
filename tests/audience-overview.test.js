'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);
const auth = require('../server/services/auth-store');
const { createRouter } = require('../server/routes/api/audience');
const { createOverlayShow, MAX_QUEUE, MAX_WAITING } = require('../server/services/overlay-show');
const { formatAmount } = require('../server/services/donation-tiers');

function fixture(designs) {
  const sent = [], tasks = new Map();
  let time = 1760000000000, saves = 0;
  function tick(ms) {
    time += ms;
    for (const [fn, until] of tasks) if (until <= time) {
      tasks.delete(fn);
      fn();
    }
  }
  const show = createOverlayShow({
    now: () => time, designs, random: () => 0,
    store: { load: () => ({
      alerts: { subEnabled: true, giftEnabled: true, followEnabled: true },
      raid: { enabled: true, mode: 'card' }, donations: { enabled: true, minTwd: 1 },
    }), save() { saves++; } },
    timers: {
      setTimeout(fn, ms) { tasks.set(fn, time + ms); return fn; },
      clearTimeout(fn) { tasks.delete(fn); },
    },
    emit: (topic, data, output) => sent.push({ topic, data, output }),
  });
  return { show, sent, tick, saves: () => saves, now: () => time };
}

const design = event => ({ event, tier: 'sub', variant: 0, duration: 4, token: 'private-token' });
const ids = list => list.map(row => row.id);

test('overview follows play order, holds, countdown, emergency hide and clear without changing OBS', () => {
  const f = fixture(), {show} = f;
  assert.deepEqual(show.overview(), { active: null, queued: [], waiting: [], recent: [],
    hidden: false, songPlaying: false, serverNow: f.now() });
  const at = f.now();
  const first = show.handleSupport({ type: 'resub', eventId: 'private-id', name: 'private-user',
    userId: 'private-account', message: 'private-message', months: 8 });
  f.tick(200);
  const second = show.handleRaid({ eventId: 'sim-private-id', fromName: 'private-raid', viewers: 40 });
  const a = show.overview();
  assert.deepEqual(a.active, { id: first.id, type: 'resub', source: 'twitch', at, months: 8, test: false });
  assert.deepEqual(a.queued, [{ id: second.id, type: 'raid', source: 'twitch', at: at + 200, count: 40, test: true }]);
  assert.deepEqual(a.recent, [a.queued[0], a.active]);
  assert.doesNotMatch(JSON.stringify(a), /private/);
  assert.deepEqual(f.sent.map(x => x.topic), ['overlay-show:play']);
  assert.equal(f.sent[0].data.payload.name, 'private-user');
  a.active.type = 'changed';
  a.recent[0].source = 'changed';
  a.queued.length = 0;
  assert.equal(show.overview().active.type, 'resub');
  assert.equal(show.overview().recent[0].source, 'twitch');
  assert.deepEqual(ids(show.overview().queued), [second.id]);
  show.setSongState(true);
  const third = show.handleSupport({ type: 'gift', source: 'youtube', eventId: 'private-gift', count: 5 });
  assert.equal(third.waiting, true);
  assert.equal(show.overview().songPlaying, true);
  assert.deepEqual(ids(show.overview().waiting), [second.id, third.id]);
  assert.deepEqual(show.overview().queued, []);
  show.skip();
  show.setSongState(false, 'pause');
  assert.equal(show.overview().active, null);
  f.tick(3000);
  assert.equal(show.overview().active.id, second.id);
  assert.deepEqual(ids(show.overview().queued), [third.id]);
  show.setHidden(true);
  assert.equal(show.overview().hidden, true);
  assert.equal(show.overview().active, null);
  assert.deepEqual(ids(show.overview().waiting), [third.id]);
  assert.equal(show.test('raid'), null);
  show.setHidden(false);
  assert.equal(show.overview().active.source, 'youtube');
  assert.equal(show.overview().active.count, 5);
  show.clearAll();
  assert.equal(show.overview().active, null);
  assert.deepEqual(ids(show.overview().recent), [third.id, second.id, first.id]);
  assert.equal(f.saves(), 0);
  assert.doesNotMatch(JSON.stringify(f.sent), /"summary"|"recent"|"test"|"serverOnly"/);
  assert.deepEqual(Object.keys(show.status()).sort(), ['hidden', 'releaseAt', 'serverNow', 'songPlaying', 'waiting']);
  assert.deepEqual(fixture().show.overview().recent, []);
});

test('overview projects only known event fields and separates paid notices from previews', () => {
  const {show} = fixture({ playbackDesign: ({id}) => id ? design('donation') : null });
  show.handleDonation({ eventId: 'private-donation', source: 'nekolive', name: 'private-name',
    amount: 580, currency: 'TWD', message: 'private-donation-text' });
  show.test('alert', { designId: 'private-design-id', amountText: 'private-caption',
    name: 'private-test', live: { entries: [{ name: 'private-list' }] } });
  const submit = (type, source, fields) => show.handleAudience({
    eventId: 'private-' + type, type, source, name: 'private-name', message: 'private-text',
    amountText: 'private-caption', ...fields,
  }, { design: design(type), owner: 'private-owner', fixed: true });
  submit('superchat', 'youtube', { amount: 7.25, currency: 'USD' });
  submit('membership', 'youtube', { eventId: 'sim-private-membership', months: 4 });
  submit('custom', 'private-provider', { count: 9 });
  submit('bits', 'twitch', { bits: 51 });
  submit('reward', 'twitch', { points: 1234 });
  const view = show.overview();
  assert.equal(view.active.source, 'nekolive');
  assert.equal(view.active.amountText, formatAmount(580, 'TWD'));
  assert.equal(view.active.test, false);
  const [preview, chat, member, custom, bits, reward] = view.queued;
  assert.equal(preview.test, true);
  assert.equal(preview.amountText, undefined);
  assert.equal(chat.amountText, formatAmount(7.25, 'USD'));
  assert.equal(chat.source, 'youtube');
  assert.equal(chat.test, false);
  assert.equal(member.test, true);
  assert.equal(member.months, 4);
  assert.equal(custom.source, 'local');
  assert.equal(custom.count, 9);
  assert.equal(bits.bits, 51);
  assert.equal(reward.points, 1234);
  assert.doesNotMatch(JSON.stringify(view), /private|token|name|message|owner|eventId/i);
  show.cancelAudience('private-owner');
  assert.deepEqual(ids(show.overview().queued), [preview.id]);
});

test('recent is bounded independently from the queue and excludes rejected or duplicate notices', () => {
  const {show} = fixture();
  const first = show.handleSupport({ type: 'sub', eventId: 'id' });
  assert.equal(show.handleSupport({ type: 'sub', eventId: 'id' }).reason, 'duplicate');
  assert.equal(show.handleSupport({ type: 'follow', name: '' }).reason, 'no-name');
  assert.equal(show.handleAudience({ type: 'custom' }).reason, 'no-design');
  assert.equal(show.overview().recent.length, 1);
  for (let i = 0; i < MAX_QUEUE; i++) assert.ok(show.test('raid'));
  assert.equal(show.test('raid'), null);
  assert.equal(show.overview().recent.length, 1 + MAX_QUEUE);
  show.setSongState(true);
  for (let i = 0; i < MAX_WAITING; i++) assert.ok(show.handleSupport({ type: 'sub' }).ok);
  assert.equal(show.handleSupport({ type: 'sub' }).reason, 'queue-full');
  const view = show.overview();
  assert.equal(view.recent.length, 30);
  assert.equal(view.active.id, first.id);
  assert.equal(view.waiting.length, MAX_WAITING);
  assert.deepEqual(ids(view.recent), ids(view.waiting).reverse().slice(0, 30));
  show.clearWaiting();
  assert.equal(show.overview().waiting.length, 0);
  assert.equal(show.overview().recent.length, 30);
});

test('pending rule windows surface immediately and remain a single show when merged', () => {
  const rule = { enabled: true, event: 'gift', start: '', end: '', targets: ['art'], mergeSec: 2 };
  const {show, tick} = fixture({ rulesFor: () => [rule], playbackDesign: () => design('gift') });
  const send = (eventId, count, source) => show.handleSupport({ eventId, type: 'gift', name: 'private-user', count, source });
  const first = send('a', 2);
  assert.equal(show.overview().active, null);
  assert.equal(send('b', 3).id, first.id);
  assert.equal(show.overview().queued[0].count, 5);
  assert.equal(show.overview().recent.length, 1);
  assert.equal(show.overview().recent[0].count, 5);
  const youtube = send('c', 7, 'youtube');
  assert.notEqual(first.id, youtube.id);
  assert.equal(send('d', 2, 'youtube').id, youtube.id);
  assert.deepEqual(show.overview().queued.map(row => [row.source, row.count]), [['twitch', 5], ['youtube', 9]]);
  assert.deepEqual(ids(show.overview().recent), [youtube.id, first.id]);
  tick(2000);
  assert.equal(show.overview().active.id, first.id);
  assert.equal(show.overview().active.count, 5);
  show.skip();
  assert.equal(show.overview().active.id, youtube.id);
  assert.deepEqual(show.overview().queued, []);
});

test('queue-only and merge changes coalesce into control-only status without replay', () => {
  const rule = { enabled: true, event: 'gift', start: '', end: '', targets: ['art'], mergeSec: 2 };
  const { show, sent, tick } = fixture({ rulesFor: () => [rule], playbackDesign: () => design('gift') });
  const send = i => show.handleSupport({ type: 'gift', eventId: 'private-' + i, name: 'private-user' });
  for (let i = 0; i < 100; i++) send(i);
  assert.equal(show.overview().queued[0].count, 100);
  assert.equal(sent.length, 0);
  tick(150);
  assert.deepEqual(sent, [{ topic: 'overlay-show:status', data: show.status(), output: undefined }]);
  send(100);
  tick(150);
  assert.equal(sent.length, 2);
  assert.equal(show.overview().queued[0].count, 101);
  show.skip();
  tick(150);
  assert.deepEqual(show.overview().queued, []);
  assert.equal(sent.length, 3);
  assert.ok(sent.every(x => x.topic === 'overlay-show:status' && x.output === undefined));
  show.test('raid');
  show.test('postcard');
  tick(150);
  assert.equal(sent.at(-1).topic, 'overlay-show:status');
  assert.equal(show.overview().queued.length, 1);
  show.onTrackChanged();
  tick(150);
  assert.equal(sent.length, 6);
  assert.equal(sent.at(-1).topic, 'overlay-show:status');
  assert.equal(show.overview().queued.length, 0);
});

async function api(t, show) {
  assert.equal(auth.setPin('9173', '9173').ok, true);
  const server = express().use(express.json()).use('/api/audience', createRouter({show})).listen(0, '127.0.0.1');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port + '/api/audience';
}

test('GET /api/audience/overview enforces PIN, is no-store, and never broadcasts or leaks private data', async t => {
  const {show, sent} = fixture();
  const url = await api(t, show) + '/overview';
  show.armPostcard('private-id', { title: 'private-song', name: 'private-user', message: 'private-message' });
  const id = show.onTrackPlaying({ entryId: 'private-id' });
  const before = sent.length;
  for (const headers of [{}, { 'X-Pin': '1111' }]) {
    const res = await fetch(url, { headers });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'PIN_REQUIRED');
  }
  const res = await fetch(url, { headers: { 'X-Pin': '9173' } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(body, show.overview());
  assert.equal(body.active.type, 'postcard');
  assert.equal(body.active.id, id);
  assert.match(id, /^show-[a-z0-9]+-\d+$/);
  assert.doesNotMatch(JSON.stringify(body), /private/);
  assert.equal(sent.length, before);
});

test('stop-all requires authenticated JSON and clears only current, queued and waiting shows', async t => {
  const {show, sent, tick, saves} = fixture();
  const url = await api(t, show) + '/stop-all';
  const stop = headers => fetch(url, { method: 'POST', headers, body: '{}' });
  const pin = { 'X-Pin': '9173' }, json = { 'Content-Type': 'application/json' };
  const id = show.test('alert', { tier: 'sub' });
  show.setSongState(true);
  show.handleSupport({ type: 'gift', eventId: 'held' });
  show.test('raid');
  const before = show.overview();
  assert.equal(before.queued.length, 1);
  assert.equal(before.waiting.length, 1);
  assert.equal((await stop(json)).status, 401);
  assert.equal((await stop(pin)).status, 400);
  assert.deepEqual(show.overview(), before);
  sent.length = 0;
  const response = await stop({ ...pin, ...json });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(show.overview(), { ...before, active: null, queued: [], waiting: [] });
  tick(60000);
  assert.deepEqual(sent, [
    { topic: 'overlay-show:clear', data: { id, kind: 'alert' }, output: 'lyrics' },
    { topic: 'overlay-show:status', data: { ...show.status(), serverNow: before.serverNow }, output: undefined },
  ]);
  show.setHidden(true);
  show.handleSupport({ type: 'sub', eventId: 'hidden' });
  show.setSongState(false);
  assert.ok(show.status().releaseAt);
  sent.length = 0;
  assert.equal((await stop({ ...pin, ...json })).status, 200);
  assert.equal(show.status().releaseAt, null);
  assert.equal(show.status().hidden, true);
  assert.equal(show.status().waiting, 0);
  tick(60000);
  assert.deepEqual(sent.map(x => x.topic), ['overlay-show:status']);
  assert.equal(saves(), 0);
});
