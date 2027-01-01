'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const AdmZip = require('adm-zip');
const express = require('express');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);
const store = require('../server/services/alert-designs');
const router = require('../server/routes/api/alert-designs');
const auth = require('../server/services/auth-store');
const { createOverlayShow, MAX_QUEUE } = require('../server/services/overlay-show');
const tiers = require('../server/services/donation-tiers');
const catalog = require('../public/alert-show/catalog.json');
const D = require('../public/js/alert-design');
const R = require('../public/js/alert-rules');
const dir = id => path.join(isolated.env.ELITESAND_DATA_DIR, id);
function save(db, event, duration = 4, apply = false, id) {
  const { tier, index } = D.choices(event, catalog)[0];
  return db.save({ id, name: event + duration, apply,
    design: { version: 1, event, tier, variant: index, duration, layers: [] } }).item.id;
}
const rule = (event, id, targets, extra = {}) => ({ event, id, targets, ...extra });

function player(folder) {
  const db = store.createStore(dir(folder)), pending = new Map(), sent = [], usage = [];
  let time = new Date(2026, 11, 31, 20).getTime();
  const timers = {
    setTimeout(fn, ms) { pending.set(fn, time + ms); return fn; },
    clearTimeout(fn) { pending.delete(fn); },
  };
  function tick(ms) {
    time += ms;
    for (const [fn, at] of pending) if (at <= time) { pending.delete(fn); fn(); }
  }
  const settings = {
    alerts: { subEnabled: true, giftEnabled: true, followEnabled: true },
    donations: { enabled: true, minTwd: 1 }, raid: { enabled: true, minViewers: 1, mode: 'card' },
  };
  const service = createOverlayShow({
    designs: db, store: { load: () => settings, save() {} }, timers, now: () => time, random: () => 0,
    emit: (type, p) => { if (type === 'overlay-show:play') sent.push(p.payload); },
    onRealShow: kind => usage.push(kind),
  });
  return { db, sent, tick, service, usage };
}

test('date boundaries, recurring date ranges, exact viewer and every twelfth month', () => {
  const base = { event: 'resub', name: 'Mika', months: 24 };
  const r = { enabled: true, event: 'resub', viewer: '@mika', min: 12, max: 24,
    anniversary: true, start: '2026-12-30', end: '2027-01-02' };
  assert(R.matches(r, base, r.start));
  assert(R.matches(r, base, r.end));
  assert(!R.matches(r, base, '2027-12-31'));
  r.yearly = true;
  assert(R.matches(r, base, '2027-12-31'));
  assert(R.matches(r, { ...base, months: 12 }, '2040-01-02'));
  assert(!R.matches(r, base, '2040-01-03'));
  for (const change of [{ name: 'Mika2' }, { anonymous: true }, { months: 13 }, { months: 36 }, { event: 'sub' }]) {
    assert(!R.matches(r, { ...base, ...change }, '2027-01-01'));
  }
});

test('local rule storage is ordered, bounded, event-scoped and cleans stale references', () => {
  const root = dir('storage'), db = store.createStore(root);
  const a = save(db, 'gift'), b = save(db, 'gift'), c = save(db, 'raid');
  const good = rule('gift', 'first', [b,a], { min: 2, max: 8, cooldownSec: 30 });
  const put = rules => db.updateRules({ event: 'gift', rules });
  put([good]);
  db.updateRules({ event: 'raid', rules: [rule('raid', 'raid', [c])] });
  for (const patch of [{ targets: [c] }, { targets: [] }, { targets: [b,b] }, { targets: ['unknown'] },
    { event: 'raid' }, { min: 9 }, { max: -1 }, { start: '2025-02-29' }, { start: '2026-01-02', end: '2026-01-01' },
    { min: '3' }, { cooldownSec: -1 }, { mergeSec: 61 }, { id: 'raid' }, { enabled: 'yes' }, { viewer: '@' }]) {
    assert.throws(() => put([{ ...good, ...patch }]), { code: 'INVALID_RULE' });
  }
  assert.throws(() => put(Array.from({ length: 25 }, (_, i) => ({ ...good, id: 'r' + i }))), { code: 'INVALID_RULE' });
  const reopened = store.createStore(root);
  assert.deepEqual(reopened.rulesFor('gift')[0].targets, [b,a]);
  reopened.remove(a);
  assert.deepEqual(reopened.rulesFor('gift')[0].targets, [b]);
  save(reopened, 'sub', 4, false, b);
  assert.equal(reopened.rulesFor('gift').length, 0);
  assert.deepEqual(reopened.rulesFor('raid')[0].targets, [c]);
});

test('old libraries and a cleared event retain their assignments and on-disk format', () => {
  const root = dir('old'), fresh = store.createStore(root);
  assert.deepEqual(fresh.list(), { items: [], active: {}, media: [] });
  const gift = save(fresh, 'gift', 4, true);
  const sub = save(fresh, 'sub', 5, true);
  const file = path.join(root, 'designs.json');
  const original = fs.readFileSync(file, 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(original)), ['version', 'items', 'active']);
  const loaded = store.createStore(root);
  assert.deepEqual(loaded.rulesFor('gift'), []);
  assert.equal(loaded.resolveDesign('gift').duration, 4);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  loaded.updateRules({ event: 'gift', rules: [rule('gift', 'a', [gift])] });
  loaded.updateRules({ event: 'sub', rules: [rule('sub', 'b', [sub])] });
  loaded.updateRules({ event: 'gift', rules: [] });
  const reopened = store.createStore(root);
  assert.deepEqual(reopened.rulesFor('gift'), []);
  assert.equal(reopened.rulesFor('sub').length, 1);
  assert.deepEqual(reopened.updateRules({ event: 'sub', rules: [] }).rules, []);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.deepEqual(store.createStore(root).list(), fresh.list());
});

test('private conditions stay out of backups and public payloads, and anonymous gifts cannot target a viewer', async () => {
  const { db, service, sent } = player('privacy');
  const event = 'gift', a = save(db, event), b = save(db, event, 6);
  db.updateRules({ event, rules: [
    rule(event, 'private-rule', [a], { viewer: 'PrivateViewer' }), rule(event, 'public-rule', [b]),
  ] });
  const bytes = await db.exportPackage(a);
  const doc = new AdmZip(bytes).readAsText('design.json');
  assert.doesNotMatch(doc, /private-rule|PrivateViewer/);
  const input = { eventId: 'secret-id', type: event, userId: 'secret-user', name: 'PrivateViewer', anonymous: true };
  assert(service.handleSupport(input).ok);
  assert.equal(sent[0].design.duration, 6);
  assert.equal(sent[0].name, '');
  assert.doesNotMatch(JSON.stringify(sent[0]), /secret-user|secret-id|PrivateViewer|private-rule|public-rule/);
  service.skip();
  service.handleSupport({ ...input, eventId: 'named', anonymous: false });
  assert.equal(sent[1].design.duration, 4);
  assert.doesNotMatch(JSON.stringify(sent[1]), /secret-user|private-rule|public-rule/);
});

test('priority, non-repeating random pool, cooldown and fallback preserve the original settings', () => {
  const { db, service, sent, tick } = player('priority');
  const event = 'gift', a = save(db, event, 4), b = save(db, event, 5), other = save(db, event, 6);
  save(db, event, 7, true);
  const first = rule(event, 'viewer', [a,b], { min: 2, viewer: 'Mika', cooldownSec: 10 });
  const second = rule(event, 'everyone', [other], { min: 2, max: 5 });
  db.updateRules({ event, rules: [first, second] });
  function send(count, name = 'Mika', eventId) {
    assert(service.handleSupport({ eventId, type: event, name, count }).ok);
    service.skip();
    return sent.at(-1).design.duration;
  }
  assert.equal(send(3, 'Mika', 'sim-1'), 4);
  assert.equal(send(3), 4);
  assert.equal(send(3), 6);
  tick(10000);
  assert.equal(send(3), 5);
  assert.equal(send(1), 7);
  assert.equal(send(6, 'Mika2'), 7);
  db.updateRules({ event, rules: [second, first] });
  assert.equal(send(3), 6);
  db.updateRules({ event, rules: [] });
  db.activate({ event, id: '' });
  service.handleSupport({ type: event, count: 7 });
  assert.equal(sent.at(-1).design, undefined);
});

test('short gift bursts stay in FIFO order, deduplicate, respect privacy and never disclose rule metadata', () => {
  const { db, service, sent, tick } = player('burst');
  const event = 'gift', a = save(db, event);
  db.updateRules({ event, rules: [rule(event, 'batch', [a], { mergeSec: 3 })] });
  const send = (eventId, p) => service.handleSupport({ eventId, type: event, name: 'A', userId: 'secret', count: 2, ...p });
  const first = send('g1');
  assert.equal(send('g1').reason, 'duplicate');
  tick(2000);
  assert.equal(send('g2').id, first.id);
  assert.notEqual(send('g3', { userId: 'second' }).id, first.id);
  assert.notEqual(send('g4', { anonymous: true }).id, first.id);
  assert.equal(sent.length, 0);
  tick(1000);
  assert.equal(sent[0].n, 4);
  assert(!JSON.stringify(sent[0]).includes('secret'));
  assert(!Object.hasOwn(sent[0], 'merge'));
  service.skip();
  tick(2000);
  assert.equal(sent[1].n, 2);
  service.skip();
  assert.equal(sent[2].name, '');
  service.skip();
  send('g5');
  service.clearAll();
  tick(5000);
  assert.equal(sent.length, 3);
});

test('donations match TWD and merge only like currency, source and anonymity without changing receipts', () => {
  const { db, service, sent, tick, usage } = player('money');
  const event = 'donation', a = save(db, event), anon = save(db, event, 6);
  db.updateRules({ event, rules: [
    rule(event, 'named', [a], { viewer: 'Mika', min: tiers.toTwd(1, 'USD'), mergeSec: 2 }),
    rule(event, 'public', [anon], { mergeSec: 2 }),
  ] });
  const receipt = Object.freeze({ eventId: 'd1', source: 'manual', amount: 1, currency: 'USD', name: 'Mika', message: 'A' });
  const send = patch => service.handleDonation({ ...receipt, ...patch });
  const first = service.handleDonation(receipt);
  assert(first.ok);
  assert.equal(send({}).reason, 'duplicate');
  assert.equal(send({ eventId: 'd2', amount: 2.5, message: 'B' }).id, first.id);
  assert.notEqual(send({ eventId: 'd3', amount: 150, currency: 'TWD' }).id, first.id);
  assert.notEqual(send({ eventId: 'd4', source: 'nekolive' }).id, first.id);
  assert.notEqual(send({ eventId: 'd5', anonymous: true }).id, first.id);
  tick(2000);
  assert.equal(receipt.amount, 1);
  assert.equal(sent[0].amount, 3.5);
  assert.equal(sent[0].amountText, tiers.formatAmount(3.5, 'USD'));
  assert.equal(sent[0].message, 'A / B');
  assert.equal(sent[0].design.duration, 4);
  service.skip(); service.skip(); service.skip();
  assert.equal(sent[3].name, '');
  assert.equal(sent[3].anonymous, true);
  assert.equal(sent[3].design.duration, 6);
  assert.equal(usage.length, 5);
});

test('follow, raid, sub and resub select their own designs and still honor visibility and event switches', () => {
  const { db, service, sent, tick } = player('events');
  for (const event of ['follow','raid','sub','resub']) {
    const condition = { follow: { mergeSec: 2 }, raid: { min: 12 }, sub: {}, resub: { anniversary: true } }[event];
    db.updateRules({ event, rules: [rule(event, event, [save(db, event)], condition)] });
  }
  service.handleSupport({ type: 'follow', name: 'Mika', userId: 'a' });
  service.updateSettings({ alerts: { followEnabled: false } });
  tick(3000);
  assert.equal(sent.length, 0);
  service.setHidden(true);
  service.handleRaid({ fromName: 'A', viewers: 12 });
  assert.equal(sent.length, 0);
  service.setHidden(false);
  assert.equal(sent[0].design.event, 'raid');
  assert.equal(sent[0].n, 12);
  service.skip();
  service.setSongState(true);
  service.handleSupport({ type: 'resub', months: 24, name: 'A' });
  service.handleSupport({ type: 'sub', name: 'A' });
  service.releaseWaiting();
  assert.equal(sent[1].design.event, 'resub');
  service.skip();
  assert.equal(sent[2].design.event, 'sub');
  service.clearAll();
  service.setSongState(false);
  service.handleRaid({ fromName: 'B', viewers: 11 });
  assert.equal(sent[3].design, undefined);
});

test('a full queue must not consume a cooldown', () => {
  const { db, service, sent } = player('full');
  const event = 'gift';
  db.updateRules({ event, rules: [rule(event, 'wait', [save(db, event)], { cooldownSec: 60 })] });
  for (let i = 0; i <= MAX_QUEUE; i++) assert(service.handleSupport({ type: 'sub' }).ok);
  assert.equal(service.handleSupport({ type: event }).reason, 'queue-full');
  service.clearAll();
  assert(service.handleSupport({ type: event }).ok);
  assert.equal(sent.at(-1).design.event, event);
});

test('rule changes require the PIN and invalid requests leave saved rules intact', async t => {
  const app = express();
  app.use(express.json());
  app.use('/api/alert-designs', router);
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => server.close());
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/alert-designs';
  const event = 'sub', id = save(store, event);
  const rules = [rule(event, 'one', [id])];
  const headers = { 'X-Pin': '1234' };
  assert(auth.setPin('1234').ok);
  const send = (rules, pin) => fetch(endpoint + '/rules', { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...pin }, body: JSON.stringify({ event, rules }) });
  assert.equal((await send(rules)).status, 401);
  assert.equal((await send(rules, headers)).status, 200);
  assert.equal((await fetch(endpoint)).status, 401);
  const invalid = await send([{ ...rules[0], targets: [] }], headers);
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, 'INVALID_RULE');
  const read = await fetch(endpoint, { headers });
  assert.equal((await read.json()).rules[0].id, 'one');
  assert.deepEqual((await (await send([], headers)).json()).rules, []);
  assert.deepEqual((await (await fetch(endpoint, { headers })).json()).rules, []);
});
