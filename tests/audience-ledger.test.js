'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);

const { createAudienceLedger, LIMITS, TYPES } = require('../server/services/audience-ledger');
const { toTwd } = require('../server/services/donation-tiers');

function setup(options = {}) {
  let at = 1000;
  const directory = path.join(isolated.env.ELITESAND_DATA_DIR, randomUUID());
  const open = () => createAudienceLedger({ directory, now: () => at, ...options });
  return { db: open(), open, directory, file: path.join(directory, 'audience-ledger.jsonl'), tick: () => ++at };
}
const input = (type, metric = 'events', extra = {}) => ({ type, metric, ...extra });
const goal = (...inputs) => ({ title: 'Concert', unit: 'pts', target: 100, inputs });
const event = (type, eventId, extra) => ({ source: 'local', type, eventId, ...extra });

test('goals aggregate independently, and overlapping filters count once per event', () => {
  const { db, open } = setup();
  const total = db.save({ ...goal(input('reward'), input('reward', 'count', { key: 'star', weight: 3 }),
    input('reward', 'count', { key: 'star', weight: 4 }), input('custom', 'events', { key: 'red' }),
    input('resub', 'months', { weight: 0.5, min: 3 })), base: 1, designId: 'studio:scene' });
  const bonus = db.save({ ...goal(input('reward', 'amount', { key: 'star' })), designId: 'preset:gift:g5:1' });
  const reward = event('reward', 5, { count: 2, key: 'star', amount: 40, name: 'Mika' });
  const first = db.ingest(reward);
  assert.deepEqual(first.goals.map(g => g.current), [7, 40]);
  assert.deepEqual(db.ingest(reward), { changed: false, goals: [], celebrations: [] });
  assert.equal(db.ingest({ ...reward, source: 'secondary' }).goals.length, 2);
  assert.equal(db.ingest(event('reward', 6, { key: 'Star' })).goals.length, 1);
  assert.equal(db.ingest(event('custom', 7, { key: 'redder' })).changed, false);
  assert.equal(db.ingest(event('custom', 8, { key: 'red' })).changed, true);
  assert.equal(db.ingest(event('resub', 9, { months: 2 })).changed, false);
  assert.equal(db.ingest(event('resub', 10, { months: 3 })).changed, true);
  const stored = open();
  assert.deepEqual(stored.list(), db.list());
  assert.equal(stored.read(total.id).current, 16.5);
  assert.equal(stored.read(total.id).total, 5);
  assert.equal(stored.read(bonus.id).current, 80);
  assert.deepEqual(stored.read(bonus.id).leaders, [{ name: 'Mika', value: 80 }]);
  first.goals[0].inputs.length = 0;
  first.goals[1].leaders[0].name = 'modified';
  assert.deepEqual(db.list(), stored.list());
});

test('native audience units use their own values and supported monetary units only', () => {
  const { db } = setup();
  const values = goal(input('bits', 'bits'), input('reward', 'points'), input('raid', 'viewers'));
  const sample = db.preview(values, [
    { type: 'bits', bits: 10, count: 999 }, { type: 'bits', count: 2 }, { type: 'bits', amount: 3 },
    { type: 'reward', points: 50, amount: 999 }, { type: 'reward', amount: 5 },
    { type: 'raid', viewers: 80, count: 999 }, { type: 'raid', count: 1 },
  ]);
  assert.equal(sample.current, 151);
  const monetary = goal(input('donation', 'amountTwd'));
  for (const currency of ['XXX', '??', 'USD_extra', '', 'constructor']) {
    const row = { type: 'donation', amount: 500, currency };
    assert.equal(db.preview(monetary, [row, { ...row, amountTwd: toTwd(500, currency) }]).current, 0);
    assert.equal(db.preview(goal(input('donation', 'amount')), [row]).current, 500);
  }
  assert.equal(db.preview(monetary, [{ type: 'donation', currency: ' usd ', amount: 10 },
    { type: 'donation', amountTwd: 10 }, { type: 'donation', amount: 999 }]).current, toTwd(10, 'USD') + 10);
});

test('a reward matches its exact ID or title, never twice or by a partial title', () => {
  const { db } = setup();
  const by = key => input('reward', 'points', { key });
  const { id } = db.save(goal(by('star'), by('Add a star')));
  const reward = (n, key, title) => event('reward', n, { key, title, points: 20 });
  const rows = [reward(1, 'star', 'Renamed'), reward(2, 'new-id', 'Add a star'),
    reward(3, 'star', 'Add a star'), reward(4, 'new-id', 'Add a star!')];
  for (const row of rows) db.ingest(row);
  assert.equal(db.read(id).current, 60);
  assert.equal(db.preview(db.read(id), rows).total, 3);
  assert.equal(db.preview(goal(input('custom', 'events', { key: 'Add a star' })),
    [{ ...rows[1], type: 'custom' }]).total, 0);
});

test('recovery, activation, reset and manual corrections respect the original event time and peak', () => {
  const { db, open, tick } = setup();
  const celebrationId = randomUUID();
  const { id } = db.save({ ...goal(input('gift', 'count')), celebrationId, milestones: [50, 10, 50, 90], enabled: false });
  const gift = (eventId, count, at) => event('gift', eventId, { count, at });
  assert.equal(db.ingest(gift('old', 100)).changed, false);
  assert.equal(db.snapshot(id), null);
  tick();
  assert.deepEqual(db.save({ id, enabled: true }).milestones, [10, 50, 90]);
  const replay = { recovery: true };
  assert.equal(db.ingest(gift('before', 100, 1000), replay).changed, false);
  assert.equal(db.ingest(gift('no-timestamp', 100), replay).changed, false);
  assert.equal(db.ingest(gift('anonymous-id', 1, 1001), replay).changed, true);
  assert.deepEqual(db.ingest(gift('a', 9, tick()), replay).celebrations, []);
  assert.equal(db.read(id).current, 10);
  assert.equal(db.ingest(gift('a', 9, tick())).changed, false);
  assert.deepEqual(db.ingest(gift('b', 84)).celebrations,
    [{ id, celebrationId, milestone: 90, target: 100, current: 94 }]);
  db.adjust(id, -20);
  assert.deepEqual(db.ingest(gift('c', 16)).celebrations, []);
  assert.equal(db.ingest(gift('d', 11)).celebrations[0].milestone, 100);
  const next = open();
  const finished = next.undo(id);
  assert.equal(finished.current, 121);
  assert.equal(finished.total, 5);
  assert.equal(finished.progress, 100);
  assert.equal(finished.reached, true);
  assert.throws(() => next.undo(id), { code: 'NO_UNDO', status: 409 });
  next.adjust(id, -60);
  assert.deepEqual(next.ingest(gift('e', 40)).celebrations, []);
  tick();
  const reset = next.reset(id);
  assert.equal(reset.current, 0);
  assert.equal(reset.total, 0);
  assert.equal(reset.canUndo, false);
  assert.deepEqual(reset.entries, []);
  assert.deepEqual(reset.leaders, []);
  const restarted = open();
  assert.equal(restarted.ingest(gift('d', 11, tick())).changed, false);
  assert.equal(restarted.ingest(gift('old-order', 10, 1002), replay).changed, false);
  assert.equal(restarted.ingest(gift('new', 10)).celebrations[0].milestone, 10);
});

test('legacy placement defaults to the center and partial changes stay independent of progress', () => {
  const { db, open, file } = setup();
  const { id } = db.save(goal(input('follow')));
  db.adjust(id, 10);
  const follow = event('follow', 'before-change');
  db.ingest(follow);
  // Recreate the older v1 checkpoint without display settings, preserving the
  // following support record and the original numeric undo stack.
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const [, checkpoint] = JSON.parse(lines[0]);
  delete checkpoint.goals[0].spec.placement;
  delete checkpoint.goals[0].spec.visible;
  delete checkpoint.goals[0].spec.displays;
  const digest = createHash('sha256').update(JSON.stringify(checkpoint)).digest('base64url');
  lines[0] = JSON.stringify([digest, checkpoint]);
  fs.writeFileSync(file, lines.join('\n'));
  const restored = open();
  assert.equal(restored.snapshot(id).visible, true);
  assert.deepEqual(restored.read(id).displays, []);
  assert.deepEqual(restored.read(id).placement, { x: 960, y: 540, scale: 100, opacity: 100, z: 0 });
  assert.equal(restored.read(id).current, 11);
  assert.equal(restored.undo(id).current, 1);
  assert.equal(restored.ingest(follow).changed, false);
  const placement = { x: 0, y: 1080, scale: 400, opacity: 0, z: -100 };
  const edited = restored.save({ id, placement });
  edited.placement.scale = 1;
  assert.deepEqual(restored.snapshot(id).placement, placement);
  restored.snapshot(id).placement.y = 0;
  restored.save({ id, placement: { x: 1920, scale: 1, z: 100 } });
  assert.deepEqual(open().snapshot(id).placement, { ...placement, x: 1920, scale: 1, z: 100 });
  for (const invalid of [[], null, { x: 0.1 }, { y: -1 }, { x: 1921 }, { opacity: 101 },
    { scale: 0 }, { scale: 401 }, { z: -101 }, { z: 101 }, { z: '100' }]) {
    assert.throws(() => restored.save({ id, placement: invalid }), { code: 'INVALID_GOAL' });
  }
});

test('multiple displays share one progress history, one privacy setting and independent placement', () => {
  const { db, open, tick } = setup();
  const displays = [
    { designId: 'studio:charm', placement: { x: 35 }, showNames: true },
    { designId: randomUUID(), placement: { z: 3 }, visible: false },
  ];
  const saved = db.save({ ...goal(input('gift', 'count')), designId: 'preset:gift:g5:1', displays });
  const { id } = saved;
  assert.equal(saved.visible, true);
  assert.equal(saved.displays[0].visible, true);
  assert.equal(saved.displays[1].visible, false);
  assert.equal(saved.displays[1].placement.x, 960);
  assert(!('showNames' in saved.displays[0]));
  const expected = structuredClone(saved.displays);
  displays[0].placement.x = 80;
  saved.displays[0].placement.x = 300;
  db.list()[0].displays.pop();
  db.snapshot(id).displays[1].placement.z = 10;
  assert.deepEqual(db.read(id).displays, expected);
  tick();
  db.save({ id, visible: false });
  const gift = event('gift', 'gift-1', { name: 'Mika', count: 4, at: 1000 });
  assert.equal(db.ingest(gift).goals.length, 1);
  db.adjust(id, 6, { name: 'Mika' });
  const reloaded = open();
  const [obs] = reloaded.snapshot();
  assert.equal(obs.visible, false);
  assert.deepEqual(obs.displays, expected);
  assert.equal(obs.current, 10);
  assert.equal(obs.total, 2);
  assert.deepEqual(obs.leaders, [{ name: '', anonymous: true, value: 10 }]);
  assert.equal(reloaded.undo(id).current, 4);
  assert.equal(reloaded.ingest(gift).changed, false);
  reloaded.save({ id, showNames: true });
  assert.deepEqual(reloaded.snapshot(id).leaders, [{ name: 'Mika', value: 4 }]);
  const imported = setup().db.save({ ...JSON.parse(JSON.stringify(reloaded.read(id))), id: '' });
  assert.deepEqual(imported.displays, expected);
  assert.equal(imported.visible, false);
  assert.equal(imported.current, 0);
  reloaded.save({ id, enabled: false });
  assert.deepEqual(reloaded.snapshot(), []);
  assert.equal(reloaded.ingest({ ...gift, eventId: 'gift-2', at: tick() }).changed, false);
  reloaded.save({ id, displays: [] });
  assert.deepEqual(open().read(id).displays, []);
});

test('manual receipts are anonymous on demand and can be reversed once without disturbing live credits', () => {
  const { db, open, tick, file } = setup();
  const { id } = db.save({ ...goal(input('gift', 'count')), base: 20, showNames: true, celebrationId: randomUUID() });
  assert.equal(db.adjust(id, 5).total, 0);
  const named = db.adjust(id, 75, { name: '  Mika  ' });
  assert.equal(named.current, 100);
  assert.equal(named.peak, 100);
  assert(!('peak' in db.snapshot(id)));
  assert.equal(named.reached, true);
  assert.equal(named.total, 1);
  assert.equal(named.entries[0].type, 'manual');
  assert.deepEqual(db.snapshot(id).leaders, [{ name: 'Mika', value: 75 }]);
  const live = event('gift', 'credited-once', { name: 'Mika', count: 20, at: tick() });
  db.ingest(live);
  const restarted = open();
  const remaining = restarted.undo(id);
  assert.equal(remaining.current, 45);
  assert.equal(remaining.peak, 120);
  assert.deepEqual(remaining.leaders, [{ name: 'Mika', value: 20 }]);
  assert.deepEqual(remaining.entries.map(e => e.type), ['gift']);
  assert.throws(() => restarted.removeEntry(id, named.entries[0].entryId), { code: 'NOT_FOUND' });
  const anonymous = restarted.adjust(id, 50, { name: 'secret-name', anonymous: true });
  assert.equal(anonymous.entries.at(-1).name, '');
  assert.equal(anonymous.entries.at(-1).anonymous, true);
  assert.equal(anonymous.total, 2);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /secret-name/);
  assert.equal(restarted.removeEntry(id, anonymous.entries.at(-1).entryId).current, 45);
  assert.equal(restarted.undo(id).current, 40);
  assert.throws(() => restarted.undo(id), { code: 'NO_UNDO' });
  assert.equal(restarted.ingest(live).changed, false);
  assert.deepEqual(restarted.ingest(event('gift', 'next', { count: 60 })).celebrations, []);
  assert.equal(open().read(id).total, 2);
});

test('a manual receipt remains reversible when newer automatic receipts fill the recent list', () => {
  const { db, open, tick } = setup();
  const { id } = db.save(goal(input('follow')));
  assert.throws(() => db.adjust(id, 15, { name: 'Mika', anonymous: 'false' }), { code: 'INVALID_GOAL' });
  const manual = db.adjust(id, 15, { name: 'Mika' });
  assert.equal(db.snapshot(id).entries[0].name, '');
  for (let i = 0; i < LIMITS.entries; i++) {
    db.ingest(event('follow', i, { name: 'Mika', at: tick() }));
  }
  const after = open().undo(id);
  assert.equal(after.current, LIMITS.entries);
  assert.equal(after.total, LIMITS.entries);
  assert.equal(after.entries.length, LIMITS.entries);
  assert.deepEqual(after.leaders, [{ name: 'Mika', value: LIMITS.entries }]);
  assert(after.entries.every(row => row.entryId !== manual.entries[0].entryId));
});

test('contributor histories stay private and one receipt can be removed without replaying it', () => {
  const { db, open, file } = setup();
  const { id } = db.save(goal(input('donation', 'amountTwd'), input('superchat', 'amountTwd')));
  const order = (eventId, name, amount, at, extra) => event('donation', eventId,
    { name, amount, at, currency: 'USD', message: 'secret-chat', title: 'secret-title', ...extra });
  db.ingest(order('secret-order-3', 'A', 2, 1003));
  db.ingest(order('secret-order-1', 'A', 5, 1001, { amountTwd: 15 }), { recovery: true });
  db.ingest(order('secret-order-2', 'B', 1, 1002));
  db.ingest(order('secret-order-4', 'secret-name', 7, 1004, { anonymous: true }));
  const before = open().read(id);
  assert.deepEqual(before.entries.map(r => r.at), [1001, 1002, 1003, 1004]);
  assert.deepEqual(before.leaders, [{ name: 'A', value: toTwd(2, 'USD') + 15 }, { name: 'B', value: toTwd(1, 'USD') }]);
  assert.equal(before.entries.at(-1).name, '');
  assert.equal(before.entries.at(-1).anonymous, true);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /secret-/);
  const [safe] = db.snapshot();
  assert(!('inputs' in safe || 'celebrationId' in safe || 'canUndo' in safe));
  assert(safe.entries.every(r => r.name === '' && r.anonymous && !('entryId' in r)));
  assert(safe.leaders.every(r => r.name === '' && r.anonymous));
  assert.deepEqual(safe.leaders.map(r => r.value), before.leaders.map(r => r.value));
  db.save({ id, showNames: true });
  assert.equal(db.snapshot(id).leaders[0].name, 'A');
  assert.equal(db.snapshot(id).entries.at(-1).name, '');
  const entryId = before.entries[0].entryId;
  const corrected = db.removeEntry(id, entryId);
  assert.equal(corrected.current, before.current - 15);
  assert.equal(corrected.total, 3);
  assert.equal(corrected.leaders[0].value, toTwd(2, 'USD'));
  assert.throws(() => db.removeEntry(id, entryId), { code: 'NOT_FOUND' });
  assert.equal(open().ingest(order('secret-order-1', 'A', 5, 1001)).changed, false);
  db.remove(id);
  assert.deepEqual(open().list(), []);
  assert.equal(db.read(id), null);
  assert(!fs.readFileSync(file, 'utf8').includes(before.entries[2].entryId));
});

test('first chat and keyword filters can share the same message without retaining chat text', () => {
  const { db, open, file } = setup();
  const keyword = input('chat', 'events', { key: 'hello' });
  assert.throws(() => db.save(goal(input('chat', 'events', { key: '  ' }))), { code: 'INVALID_GOAL' });
  db.save(goal(keyword, input('firstChat')));
  db.save(goal(keyword));
  db.save(goal(input('firstChat')));
  const message = { source: 'twitch', message: 'HELLO confidential!', name: 'Anna' };
  assert.equal(db.ingest(event('chat', 'miss', { message: 'other' })).changed, false);
  assert.equal(db.ingest(event('firstChat', 'first:chat-1', message)).goals.length, 2);
  const next = open();
  assert.equal(next.ingest(event('chat', 'chat-1', message)).goals.length, 1);
  assert.deepEqual(next.list().map(g => g.total), [1, 1, 1]);
  next.ingest(event('chat', 'chat-2', message));
  next.ingest(event('firstChat', 'first:chat-2', message));
  assert.deepEqual(open().list().map(g => g.total), [2, 2, 2]);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /confidential|chat-1|chat-2/);
});

test('preview handles all event types in memory, including source-specific units and injected types', () => {
  const { db, directory, file } = setup();
  const all = goal(...TYPES.map(type => input(type, 'events', type === 'chat' ? { key: 'ok' } : {})));
  const events = TYPES.map(type => ({ type, message: 'OK' }));
  assert.equal(db.preview(all, events).current, TYPES.length);
  assert(!fs.existsSync(directory));
  const saved = db.save(goal(input('bits', 'amount', { weight: 0.01 })));
  db.ingest(event('bits', 'persist', { amount: 5 }));
  const before = fs.readFileSync(file);
  const trial = db.preview(saved, [
    event('bits', 'persist', { amount: 5 }), event('bits', 'persist', { amount: 5 }),
    { type: 'bits', amount: 10 }, { type: 'bits', amount: -100 }, { type: 'other', amount: 10 },
  ]);
  assert.equal(trial.current, 0.15);
  assert.equal(trial.total, 2);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(db.read(saved.id).current, 0.05);
  const custom = setup({ types: ['localEvent'] }).db;
  assert.throws(() => custom.save(all), { code: 'INVALID_GOAL' });
  assert.equal(custom.preview(goal(input('localEvent')), [{ type: 'localEvent' }]).total, 1);
});

test('limits, malformed data and partial edits never substitute invalid settings', () => {
  const { db, open } = setup();
  const spec = goal(input('raid', 'count'));
  const saved = db.save(spec);
  for (const patch of [
    { target: 0 }, { target: NaN }, { target: '20' }, { base: -1 }, { enabled: 'false' },
    { showNames: 1 }, { designId: '../data' }, { celebrationId: 'other:' },
    { visible: 0 }, { displays: {} }, { displays: [null] }, { displays: [{ visible: 'false' }] },
    { displays: [{ designId: '../data' }] }, { displays: [{ placement: { scale: 401 } }] },
    { inputs: [input('unknown')] }, { inputs: [input('raid', 'unsupported')] },
    { inputs: [input('chat', 'events', { key: 123 })] },
    { inputs: [input('gift', 'count', { weight: 0 })] }, { inputs: [input('bits', 'amount', { min: -1 })] },
    { milestones: [-1] }, { milestones: [null] },
  ]) assert.throws(() => db.save({ id: saved.id, ...patch }), { code: 'INVALID_GOAL', status: 400 });
  assert.throws(() => db.preview(spec, Array(LIMITS.preview + 1)), { code: 'LIMIT_EXCEEDED' });
  assert.throws(() => db.save(goal(...Array(LIMITS.inputs + 1).fill(input('raid')))), { code: 'LIMIT_EXCEEDED' });
  assert.throws(() => db.save({ ...spec, milestones: Array(LIMITS.milestones + 1).fill(10) }), { code: 'LIMIT_EXCEEDED' });
  const displays = Array(8).fill({ designId: 'studio:star' });
  assert.equal(db.preview({ ...spec, displays }).displays.length, 8);
  assert.throws(() => db.save({ id: saved.id, displays: [...displays, {}] }), { code: 'LIMIT_EXCEEDED' });
  assert.throws(() => db.adjust(saved.id, -5), { code: 'INVALID_GOAL' });
  assert.throws(() => db.adjust(saved.id, Infinity), { code: 'INVALID_GOAL' });
  for (const row of [{}, { type: 'raid' }, event('raid', 'x', { at: Infinity, count: 4 }),
    event('raid', 'x', { count: Infinity }), event('raid', '', { count: 7 })]) assert(!db.ingest(row).changed);
  assert.deepEqual(open().list(), [saved]);
  for (let i = 1; i < LIMITS.goals; i++) db.save(spec);
  assert.throws(() => db.save(spec), { code: 'LIMIT_EXCEEDED', status: 413 });
  assert.throws(() => db.remove(randomUUID()), { code: 'NOT_FOUND', status: 404 });
  assert.equal(db.save({ id: saved.id, title: 'Renamed' }).inputs[0].metric, 'count');
});

test('a compacted ledger keeps cumulative ranks and deduplication beyond the removable tail', () => {
  const { db, open, file, tick } = setup();
  const { id } = db.save(goal(input('follow')));
  const first = event('follow', 'one', { name: 'First', at: tick() });
  const entryId = db.ingest(first).goals[0].entries[0].entryId;
  for (let i = 0; i < 2050; i++) {
    db.ingest(event('follow', 'new-' + i, { at: tick(), name: 'Viewer-' + i % 20 }));
  }
  assert(fs.readFileSync(file, 'utf8').split('\n').length < 100);
  const reloaded = open();
  const after = reloaded.read(id);
  assert.deepEqual(after, db.read(id));
  assert.equal(after.current, 2051);
  assert.equal(after.total, 2051);
  assert.equal(after.leaders.length, LIMITS.leaders);
  assert.equal(after.leaders[0].value, 103);
  assert.equal(after.entries.length, LIMITS.entries);
  assert.equal(reloaded.ingest(first).changed, false);
  assert.throws(() => reloaded.removeEntry(id, entryId), { code: 'NOT_FOUND' });
});

test('a failed disk flush does not advance the ledger or consume a retry', () => {
  const { db, open, file } = setup();
  const saved = db.save({ ...goal(input('donation', 'amount')), celebrationId: randomUUID() });
  const before = fs.readFileSync(file);
  const payment = event('donation', 'paid', { amount: 105 });
  const original = fs.fdatasyncSync;
  try {
    fs.fdatasyncSync = () => { throw new Error('disk error'); };
    assert.throws(() => db.ingest(payment), { code: 'STORE_UNAVAILABLE', status: 503 });
  } finally { fs.fdatasyncSync = original; }
  assert.deepEqual(db.read(saved.id), saved);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(db.ingest(payment).celebrations.length, 1);
  assert.equal(open().read(saved.id).current, 105);
});

test('stale writers, truncated records and altered checkpoints cannot silently replace real totals', () => {
  const { db, open, file } = setup();
  const saved = db.save(goal(input('donation', 'amount')));
  const stale = open();
  assert.deepEqual(stale.list(), [saved]);
  db.ingest(event('donation', 'a', { amount: 51 }));
  assert.throws(() => stale.reset(saved.id), { code: 'STORE_UNAVAILABLE' });
  assert.throws(() => stale.ingest(event('donation', 'b', { amount: 9 })), { code: 'STORE_UNAVAILABLE' });
  assert.equal(open().read(saved.id).current, 51);
  const raw = fs.readFileSync(file, 'utf8');
  for (const damaged of ['', raw.slice(0, -5), raw.replace('Concert', 'Changed'), raw + 'bad\n']) {
    fs.writeFileSync(file, damaged);
    const blocked = open();
    assert.throws(() => blocked.list(), { code: 'STORE_UNAVAILABLE' });
    assert.throws(() => blocked.save(goal()), { code: 'STORE_UNAVAILABLE' });
    assert.equal(fs.readFileSync(file, 'utf8'), damaged);
  }
});
