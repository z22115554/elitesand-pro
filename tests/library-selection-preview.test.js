'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');

function fixture() {
  const rows = ['front', 'back'].map(id => {
    const box = { checked: false };
    const selected = new Set();
    return { dataset: { id }, box, selected,
      querySelector: selector => { assert.equal(selector, '.lib-select'); return box; },
      classList: { toggle(name, on) { if (on) selected.add(name); else selected.delete(name); } } };
  });
  const listeners = new Map();
  let fullPaints = 0, batchPaints = 0;
  const scope = {
    selectedIds: new Set(['filtered-out']),
    viewCache: [...rows.map(row => ({ id: row.dataset.id })), { id: 'outside-window' }],
    listEl: { querySelectorAll(selector) { assert.equal(selector, '.lib-row[data-id]'); return rows; } },
    document: { getElementById: id => ({ addEventListener: (_type, fn) => listeners.set(id, fn) }) },
    renderVirtualWindow(force) { assert.equal(force, true); fullPaints++; },
    renderBatchBar() { batchPaints++; },
  };
  const begin = source.indexOf("  document.getElementById('lib-select-all')?.addEventListener");
  const helper = source.indexOf('  function syncVisibleSelection()');
  const end = source.indexOf('  // 排進播放清單：', begin);
  assert.ok(begin >= 0 && end > begin);
  vm.runInNewContext(source.slice(helper >= 0 && helper < begin ? helper : begin, end), scope);
  return { rows, scope, listeners, fullPaints: () => fullPaints, batchPaints: () => batchPaints };
}

test('selecting/unselecting the filtered view keeps rendered rows and off-filter selections', () => {
  const f = fixture();
  const change = f.listeners.get('lib-select-all');
  change({ target: { checked: true } });
  assert.deepEqual([...f.scope.selectedIds], ['filtered-out', 'front', 'back', 'outside-window']);
  for (const r of f.rows) { assert.equal(r.box.checked, true); assert.ok(r.selected.has('is-selected')); }
  assert.equal(f.fullPaints(), 0);
  change({ target: { checked: false } });
  for (const r of f.rows) { assert.equal(r.box.checked, false); assert.ok(!r.selected.has('is-selected')); }
  assert.deepEqual([...f.scope.selectedIds], ['filtered-out']);
  assert.equal(f.fullPaints(), 0);
  assert.equal(f.batchPaints(), 2);
});

test('the Clear Selection button unchecks in place; actual batch reset can still render new row badges', () => {
  const f = fixture();
  f.listeners.get('lib-select-all')({ target: { checked: true } });
  f.listeners.get('lib-batch-clear')();
  assert.equal(f.scope.selectedIds.size, 0);
  for (const r of f.rows) { assert.equal(r.box.checked, false); assert.ok(!r.selected.has('is-selected')); }
  assert.equal(f.fullPaints(), 0);
  f.scope.clearSelection();
  assert.equal(f.fullPaints(), 1);
  assert.equal(f.batchPaints(), 3);
});
