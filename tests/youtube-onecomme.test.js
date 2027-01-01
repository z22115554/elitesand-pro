'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createOneComme } = require('../server/services/youtube-sources/onecomme');

const flush = () => new Promise(resolve => setImmediate(resolve));
const liveId = 'liveVideo01';
function comment(giftType, fields = {}, outer = {}) {
  return { service: 'youtube', id: 'slot', url: '', data: {
    id: giftType + '-private-id', liveId, name: 'Test user', userId: 'never-forward-this-id',
    comment: 'Text <img src="private-image"> &amp; more', giftType, hasGift: true,
    timestamp: new Date().toISOString(), ...fields,
  }, ...outer };
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'es-oc-'));
  const directory = path.join(root, 'data');
  const app = path.join(root, 'onecomme'), pluginsDir = path.join(app, 'plugins');
  const folder = path.join(pluginsDir, 'elitesand-pro');
  const file = path.join(folder, 'plugin.js'), pair = path.join(directory, 'onecomme-pair.json');
  const requests = [], responses = [], statuses = [], events = [], jobs = new Map(), overrides = [];
  let serial = 0, plugin;
  const timers = {
    setTimeout(fn, delay) { jobs.set(++serial, { fn, delay }); return serial; },
    clearTimeout(id) { jobs.delete(id); },
  };
  async function fetch(url, options) {
    const req = { method: options.method, body: JSON.parse(options.body), params: {}, url };
    requests.push({ url, req, options });
    if (overrides.length) return overrides.shift()(req);
    const result = await plugin.request(req);
    responses.push(result);
    return Response.json(result.response, { status: result.code });
  }
  const oc = createOneComme({ directory, pluginsDir, fetch, timers, onStatus: s => statuses.push(s),
    onEvent: (event, meta) => events.push({ event, meta }) });
  async function start() {
    fs.mkdirSync(app);
    oc.install();
    plugin = require(file);
    plugin.init({ dir: folder }, { comments: [comment('subscribe')] });
    oc.start();
    await flush();
    return plugin;
  }
  async function tick() {
    assert.equal(jobs.size, 1, 'exactly one outstanding poll');
    const [id, job] = jobs.entries().next().value;
    jobs.delete(id);
    job.fn();
    await flush();
    return job.delay;
  }
  t.after(() => {
    oc.stop();
    plugin?.destroy();
    delete require.cache[file];
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, directory, app, pluginsDir, folder, file, pair, oc, start, tick, jobs, timers,
    events, requests, responses, statuses, overrides };
}

test('OneComme only installs into an existing app root and never executes another plugin', t => {
  const f = fixture(t);
  assert.equal(f.oc.installed(), 'missingApp');
  assert.throws(f.oc.install, { code: 'missingApp' });
  assert.equal(fs.existsSync(f.app), false);
  fs.mkdirSync(f.app);
  assert.equal(f.oc.installed(), 'missing');
  fs.mkdirSync(f.folder, { recursive: true });
  const original = 'throw Error("unrelated")';
  fs.writeFileSync(f.file, original);
  assert.equal(f.oc.installed(), 'conflict');
  assert.throws(f.oc.install, { code: 'conflict' });
  assert.equal(fs.readFileSync(f.file, 'utf8'), original);
  assert.equal(fs.existsSync(f.directory), false);
});

test('OneComme signs its own installation, upgrades signed older copies and respects edits', t => {
  const f = fixture(t);
  fs.mkdirSync(f.app);
  f.oc.install();
  assert.equal(f.oc.installed(), 'installed');
  const saved = fs.readFileSync(f.file, 'utf8'), pair = JSON.parse(fs.readFileSync(f.pair, 'utf8'));
  assert.ok(!saved.includes(pair.key) && !saved.includes(f.directory));
  const other = createOneComme({ directory: f.directory, pluginsDir: f.pluginsDir });
  other.install();
  assert.equal(fs.readFileSync(f.file, 'utf8'), saved);
  const old = saved.slice(saved.indexOf('\n') + 1) + '\n// earlier build';
  const key = crypto.createPrivateKey({ key: Buffer.from(pair.key, 'base64'), type: 'pkcs8', format: 'der' });
  const signature = crypto.sign(null, Buffer.from(old), key).toString('base64');
  fs.writeFileSync(f.file, '// Elitesand Pro ' + signature + '\n' + old);
  assert.equal(other.installed(), 'outdated');
  other.install();
  assert.equal(fs.readFileSync(f.file, 'utf8'), saved);
  fs.appendFileSync(f.file, '\n// edited');
  assert.throws(other.install, { code: 'conflict' });
  assert.ok(fs.readFileSync(f.file, 'utf8').endsWith('edited'));
});

test('OneComme public key and signed handshake survive production minification', async t => {
  const f = fixture(t);
  fs.mkdirSync(f.app);
  const files = ['onecomme.js', 'onecomme-plugin.js'].map(name => {
    const file = path.join(f.root, name);
    fs.copyFileSync(require.resolve('../server/services/youtube-sources/' + name), file);
    return file;
  });
  require('../tools/build-production-bundles').minifyInPlace(files, { rootForRelPath: f.root });
  const states = [];
  const oc = require(files[0]).createOneComme({
    directory: f.directory, pluginsDir: f.pluginsDir, timers: f.timers,
    fetch: async (_, opts) => Response.json(await plugin.request({ method: opts.method, body: JSON.parse(opts.body) })),
    onStatus: state => states.push(state),
  });
  oc.install();
  assert.equal(oc.installed(), 'installed');
  assert.doesNotMatch(fs.readFileSync(f.file, 'utf8'), /__ELITESAND_PUBLIC_KEY__/);
  const plugin = require(f.file);
  t.after(() => {
    oc.stop();
    plugin.destroy();
    for (const file of files) delete require.cache[file];
  });
  plugin.init();
  oc.start();
  await flush();
  assert.deepEqual(states.at(-1), { state: 'live', code: '' });
});

test('OneComme refuses traversal, linked directories and hardlinked files without modifying targets', t => {
  const f = fixture(t);
  const outside = path.join(f.root, 'outside');
  fs.mkdirSync(f.app);
  fs.mkdirSync(outside);
  const bad = createOneComme({ directory: f.directory, pluginsDir: f.app + '/../outside' });
  assert.throws(bad.install, { code: 'conflict' });
  for (const link of [f.directory, f.pluginsDir]) {
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    try { assert.throws(f.oc.install, { code: 'conflict' }); }
    finally { fs.unlinkSync(link); }
  }
  assert.deepEqual(fs.readdirSync(outside), []);
  f.oc.install();
  for (const file of [f.file, f.pair]) {
    const hardlink = path.join(outside, path.basename(file));
    fs.linkSync(file, hardlink);
    assert.equal(f.oc.installed(), 'conflict');
    assert.throws(f.oc.install, { code: 'conflict' });
    fs.unlinkSync(hardlink);
  }
});

test('OneComme requests only comments and verifies short-lived, non-replayable signed POSTs', async t => {
  const f = fixture(t);
  const plugin = await f.start();
  assert.deepEqual(plugin.permissions, ['comments']);
  assert.equal(plugin.name, 'Elitesand Pro');
  assert.equal(f.statuses.at(-1).state, 'live');
  const { url, options, req } = f.requests[0];
  assert.equal(url, 'http://127.0.0.1:11180/api/plugins/' + plugin.uid);
  assert.equal(options.redirect, 'error');
  assert.equal(req.method, 'POST');
  assert.equal((await plugin.request(req)).code, 403);
  assert.equal((await plugin.request({ method: 'GET' })).code, 405);
  const altered = await plugin.request({ ...req, body: { ...req.body, nonce: '0'.repeat(32) } });
  assert.deepEqual(altered, { code: 403, response: {} });
  assert.ok(!JSON.stringify(f.requests).includes(JSON.parse(fs.readFileSync(f.pair)).key));
  assert.deepEqual(f.events, []);
  f.oc.start({ port: 12345 });
  await flush();
  assert.equal(f.requests.at(-1).url, 'http://127.0.0.1:12345/api/plugins/' + plugin.uid);
  f.oc.start({ port: '11180@outside.invalid' });
  assert.deepEqual(f.statuses.at(-1), { state: 'error', code: 'invalid' });
  assert.equal(f.jobs.size, 0);
});

test('OneComme gives the YouTube parser only eligible event data, once and without account identifiers', async t => {
  const f = fixture(t);
  const plugin = await f.start();
  const inputs = [
    comment('subscribe', { membership: { sub: 'Gold' } }),
    comment('milestonechat', { membership: { primary: '1 年 6 個月', sub: 'Plus' } }),
    comment('sponsorgift', { giftCount: 5, giftMembershipLevelName: 'Silver', giftReceivers: [{ id: 'private-receiver' }] }),
    comment('superchat', { currency: 'TWD', price: 45.25, paidText: 'NT$45.25' }),
    comment('supersticker', { unit: '¥', price: 120 }),
    comment('giftreceived'), comment('jewel'), comment(undefined, { isMember: true }),
    comment('superchat', { id: 'other', price: 55, currency: 'USD' }, { service: 'other' }),
    comment('sponsorgift', { id: 'receipt', giftCount: 1, isSponsorshipGiftReceiver: true }),
    comment('subscribe', { id: 'replay' }, { meta: { isUpdate: true } }),
    comment('subscribe', { id: 'old', timestamp: new Date(Date.now() - 180000).toISOString() }),
  ];
  plugin.subscribe('comments', inputs);
  plugin.subscribe('comments', inputs);
  await f.tick();
  assert.deepEqual(f.events.map(x => x.event.type), ['membership', 'membership', 'gift', 'superchat', 'superchat']);
  assert.ok(f.events.every(x => x.event.source === 'youtube' && !x.meta.test && !x.event.eventId.startsWith('sim-')));
  const [member, milestone, gift, chat, sticker] = f.events.map(e => e.event);
  assert.equal(member.title, 'Gold');
  assert.equal(milestone.months, 18);
  assert.equal(gift.count, 5);
  assert.equal(chat.currency, 'TWD');
  assert.equal(chat.amount, 45.25);
  assert.equal(chat.message, 'Text  & more');
  assert.equal(sticker.key, 'superStickerEvent');
  assert.equal(sticker.currency, 'JPY');
  assert.equal(sticker.message, '');
  assert.doesNotMatch(JSON.stringify(f.responses), /private-|never-forward|liveVideo01/);
  await f.tick();
  assert.equal(f.events.length, 5);
  assert.equal(f.responses.at(-1).response.events.length, 0);
  f.oc.start();
  await flush();
  plugin.subscribe('comments', inputs);
  await f.tick();
  assert.equal(f.events.length, 5);
});

test('a placeholder month label keeps the membership message without fabricating a duration', async t => {
  const f = fixture(t);
  const plugin = await f.start();
  plugin.subscribe('comments', [comment('milestonechat', {
    membership:{primary:'メンバー歴Nか月'}, comment:'ありがとう',
  }, { id:'test' })]);
  await f.tick();
  assert.equal(f.events[0].event.key, 'memberMilestoneChatEvent');
  assert.equal(f.events[0].event.months, 0);
  assert.equal(f.events[0].event.message, 'ありがとう');
  assert.equal(f.events[0].meta.test, true);
});

test('OneComme keeps tester events separate, redacts anonymous content and refuses mixing streams', async t => {
  const f = fixture(t);
  const plugin = await f.start();
  plugin.subscribe('comments', [
    comment('milestonechat', { liveId: 'test', membership: { primary: 'Member for 7 months' } }, { id: 'test' }),
    comment('superchat', { currency: 'USD', price: 5, name: 'Hidden', comment: 'Private', meta: { anonymity: true } }),
    comment('subscribe', { liveId: 'liveVideo02' }),
  ]);
  await f.tick();
  assert.equal(f.events.length, 2);
  assert.equal(f.events[0].meta.test, true);
  assert.equal(f.events[0].event.months, 7);
  assert.equal(f.events[1].event.anonymous, true);
  assert.equal(f.events[1].event.message, '');
  assert.doesNotMatch(JSON.stringify(f.responses), /Hidden|Private/);
  assert.equal(f.statuses.at(-1).code, 'limited');
});

test('OneComme unwraps 9.2 responses and observes plugin status even on HTTP 200', async t => {
  const f = fixture(t);
  const plugin = await f.start();
  plugin.subscribe('comments', [comment('subscribe')]);
  for (const [code, expected] of [[403, 'auth'], [404, 'pluginOff'], [429, 'limited']]) {
    f.overrides.push(() => Response.json({ code, response: {} }));
    await f.tick();
    assert.equal(f.statuses.at(-1).code, expected);
  }
  f.overrides.push(async req => Response.json(await plugin.request(req)));
  await f.tick();
  assert.deepEqual(f.statuses.at(-1), { state: 'live', code: '' });
  assert.equal(f.events.length, 1);
  assert.equal(f.events[0].event.type, 'membership');
  await f.tick();
  assert.equal(f.events.length, 1);
});

test('OneComme reconnects with bounded retries, ignores stale replies and cancels in-flight fetch', async t => {
  const f = fixture(t);
  const plugin = await f.start();
  f.overrides.push(() => Response.json({}, { status: 404 }), () => { throw Error('private'); },
    () => Response.json({}, { status: 403 }), () => new Response('bad JSON'));
  await f.tick();
  assert.equal(f.statuses.at(-1).code, 'pluginOff');
  assert.equal(await f.tick(), 1000);
  assert.equal(f.statuses.at(-1).code, 'network');
  assert.equal(await f.tick(), 2000);
  assert.equal(f.statuses.at(-1).code, 'auth');
  assert.equal(await f.tick(), 4000);
  assert.equal(f.statuses.at(-1).code, 'invalid');
  await f.tick();
  assert.deepEqual(f.statuses.at(-1), { state: 'live', code: '' });
  assert.doesNotMatch(JSON.stringify(f.statuses), /private/);
  plugin.subscribe('comments', [comment('subscribe')]);
  let release;
  f.overrides.push(req => new Promise(resolve => { release = async () => resolve(Response.json((await plugin.request(req)).response)); }));
  await f.tick();
  const pending = f.requests.at(-1);
  f.oc.stop();
  assert.ok(pending.options.signal.aborted);
  await release();
  await flush();
  assert.equal(f.jobs.size, 0);
  assert.deepEqual(f.events, []);
});
