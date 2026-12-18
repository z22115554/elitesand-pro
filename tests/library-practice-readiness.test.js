const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');
const source = readFileSync(join(__dirname, '../public/js/media-library.js'), 'utf8');
const action = source.indexOf("  document.getElementById('lib-batch-backing')?.addEventListener");
const after = source.indexOf('  if (btnRefresh)', action);
const bar = source.indexOf('  function renderBatchBar()');
const afterBar = source.indexOf('  // 套用搜尋過濾', bar);
assert.ok(action >= 0 && after > action && bar >= 0 && afterBar > bar);

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function fixture(backing, target = 'lib-batch-practice') {
  const ready = deferred();
  const guide = deferred();
  const items = ['one', 'two'].map(id => ({ id }));
  const selectedIds = new Set(items.map(x => x.id));
  const calls = [];
  let click;
  const button = { disabled: false, querySelector: () => null, addEventListener: (_, handler) => { click = handler; } };
  const barEl = { classList: { toggle() {} } };
  const ctx = createContext({
    cache: items, viewCache: items, selectedIds, practiceBatch: null, wordBatch: null,
    document: { getElementById: id => id === target ? button : id === 'lib-batch' ? barEl : null },
    window: {
      AiSeparation: { ensureReady: () => { calls.push('ready'); return ready.promise; } },
      AutoSync: { syncTrack: async id => { calls.push('sync:' + id); return { ok: false }; } },
      PracticePrep: { prepare: async id => { calls.push('prepare:' + id); return guide.promise; } },
    },
    PinAuth: { fetchWithPin: url => { calls.push(url); return guide.promise; } },
    hasBacking: () => backing,
    selectedItems: () => items.filter(x => selectedIds.has(x.id)),
    clearSelection: () => { selectedIds.clear(); ctx.renderBatchBar(); },
    tx: key => key, tr: key => key, toast: (key, type) => calls.push('toast:' + type), applyView() {},
  });
  // Run the real action and toolbar without any AI, sockets or song data.
  const state = source.match(/^  let (?:practiceBatchPreparing|backingBatchSubmitting) = .*$/gm)?.join('\n') || '';
  const toolbar = (source.match(/^  const librarySelectionIds = .*$/m)?.[0] || '') + '\n' + source.slice(bar, afterBar);
  runInContext(state + '\n' + toolbar + source.slice(action, after), ctx);
  return { ready, guide, calls, button, selectedIds, click: () => click({ currentTarget: button }), refresh: () => ctx.renderBatchBar() };
}

test('a pending AI readiness check cannot be started twice, even after a toolbar refresh', async () => {
  const f = fixture(false);
  f.guide.resolve(true);
  const a = f.click();
  f.refresh();
  const disabled = f.button.disabled;
  const b = f.click();
  f.ready.resolve(true);
  await Promise.all([a, b]);
  assert.deepEqual(f.calls, ['ready', 'sync:one', 'prepare:one', 'sync:two', 'prepare:two', 'toast:success']);
  assert.equal(disabled, true);
});

test('readiness refusal or rejection keeps the selection and restores the control', async () => {
  for (const reject of [false, true]) {
    const f = fixture(false);
    const a = f.click();
    assert.equal(f.button.disabled, true);
    if (reject) f.ready.reject(new Error('unavailable')); else f.ready.resolve(false);
    await a;
    assert.equal(f.button.disabled, false);
    assert.deepEqual([...f.selectedIds], ['one','two']);
    assert.deepEqual(f.calls, reject ? ['ready', 'toast:error'] : ['ready']);
  }
});

test('after processing starts, Stop still finishes only the current song', async () => {
  const f = fixture(true);
  const a = f.click();
  await Promise.resolve();
  assert.equal(f.button.disabled, false);
  await f.click();
  f.guide.resolve(true);
  await a;
  assert.deepEqual(f.calls, ['sync:one','prepare:one','toast:success']);
});

test('backing batch retains one owner through readiness, toolbar refresh and pending requests', async () => {
  const f = fixture(false, 'lib-batch-backing');
  const first = f.click();
  f.refresh();
  const checking = f.button.disabled;
  const second = f.click();
  f.ready.resolve(true);
  await new Promise(setImmediate);
  f.refresh();
  const sending = f.button.disabled;
  const third = f.click();
  f.guide.resolve({ ok: true, json: async () => ({ ok: true }) });
  await Promise.all([first, second, third]);
  assert.deepEqual(f.calls, ['ready', '/api/library/one/separate', '/api/library/two/separate', 'toast:success']);
  assert.ok(checking && sending);
  assert.equal(f.selectedIds.size, 0);
  assert.equal(f.button.disabled, true);
});

test('backing batch releases the control on declined or failed checks and permits a fresh try', async () => {
  for (const reject of [false, true]) {
    const f = fixture(false, 'lib-batch-backing');
    const run = f.click();
    if (reject) f.ready.reject(new Error('unavailable')); else f.ready.resolve(false);
    await run;
    assert.equal(f.button.disabled, false);
    assert.deepEqual([...f.selectedIds], ['one', 'two']);
    assert.deepEqual(f.calls, reject ? ['ready', 'toast:error'] : ['ready']);
    f.ready.promise = Promise.resolve(true);
    f.guide.resolve({ ok: true, json: async () => ({ ok: true }) });
    await f.click();
    assert.deepEqual(f.calls.slice(-4), ['ready', '/api/library/one/separate', '/api/library/two/separate', 'toast:success']);
  }
});
