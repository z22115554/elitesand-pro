'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-twitch.js'), 'utf8');
const start = source.indexOf("  el('twitch-reject-all')?.addEventListener('click'");
const end = source.indexOf("  el('twitch-request-quick-toggle')", start);
assert.ok(start >= 0 && end > start);

function fixture(ids) {
  let click, resolve;
  const pending = new Map(ids.map((id) => [id, { requestId: id }]));
  const decisions = [], dialog = [];
  vm.runInNewContext(source.slice(start, end), {
    pending, el: () => ({ addEventListener: (_type, handler) => { click = handler; } }),
    formatNumber: String, t: (key, vars) => vars?.count || key,
    window: { PanelConfirm: { request(opts) {
      dialog.push(opts.title);
      return new Promise((r) => { resolve = r; });
    } } },
    rejectRequest: (id) => { if (pending.has(id)) decisions.push(id); },
  });
  return { pending, decisions, dialog, click, resolve: (value) => resolve(value) };
}

test('batch confirmation only rejects requests included in the displayed count', async () => {
  const f = fixture(['A', 'B', 'C']);
  const result = f.click();
  assert.deepEqual(f.dialog, ['3']);
  f.pending.set('new', { requestId: 'new' });
  f.pending.delete('B'); // already canceled elsewhere
  f.resolve(true);
  await result;
  assert.deepEqual(f.decisions, ['A', 'C']);
});

test('cancel and empty queue do not send a rejection', async () => {
  const f = fixture(['A']);
  const result = f.click();
  f.pending.set('B', { requestId: 'B' });
  f.resolve(false);
  await result;
  assert.deepEqual(f.decisions, []);
  f.pending.clear();
  await f.click();
  assert.deepEqual(f.dialog, ['1']);
});


function snapshotFixture(rows = []) {
  const before = source.indexOf('  function applyPendingRequests(requests)');
  const event = source.indexOf("  SocketClient.on('twitch:requests'");
  const next = source.indexOf("  SocketClient.on('twitch:song-request:expired'", event);
  let update;
  const context = vm.createContext({
    pending: new Map(rows.map((row) => [row.requestId, row])),
    SocketClient: { on(name, handler) {
      assert.equal(name, 'twitch:requests'); update = handler;
    } },
    renderRequests() {},
  });
  vm.runInContext(source.slice(before < 0 ? event : before, next), context);
  return { update, get: (id) => context.pending.get(id) };
}

test('a reconnect snapshot keeps a local completed import only for the same still-pending request', () => {
  const same = { requestId: 'fixture-A', url: 'https://www.youtube.com/watch?v=SYNTH__0001', source: 'channel-points', createdAt: 1000 };
  const imported = { success: true, title: 'Fixture track', position: 'Next', queue: 4 };
  const f = snapshotFixture([{ ...same, importResult: imported }]);
  const untouched = { ...same, requestId: 'fixture-B', createdAt: 1001 };
  f.update([{ ...same, importResult: null, priority: 7 }, untouched]);
  assert.strictEqual(f.get(same.requestId).importResult, imported);
  assert.equal(f.get(same.requestId).priority, 7);
  assert.equal(f.get(untouched.requestId).importResult, undefined);

  // A server-confirmed result, even if it differs from the provisional local result, takes priority.
  const official = { ...imported, queue: 8 };
  f.update([{ ...same, importResult: official }]);
  assert.strictEqual(f.get(same.requestId).importResult, official);

  f.update([]);
  assert.equal(f.get(same.requestId), undefined, 'a removed request is not preserved');
  f.update([same]);
  assert.equal(f.get(same.requestId).importResult, undefined, 'a later row cannot bring the old marker back');

  for (const changed of [
    { ...same, url: 'https://www.youtube.com/watch?v=SYNTH__0002' },
    { ...same, source: 'chat' },
    { ...same, createdAt: 1002 },
    { ...same, createdAt: undefined },
    { ...same, importResult: { success: false } },
  ]) {
    const fresh = snapshotFixture([{ ...same, importResult: imported }]);
    fresh.update([changed]);
    assert.strictEqual(fresh.get(same.requestId), changed);
  }
});
