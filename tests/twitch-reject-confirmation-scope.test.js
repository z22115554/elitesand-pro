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
