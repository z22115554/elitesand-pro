const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-hotkeys.js'), 'utf8');
const start = source.indexOf('  function stopRecording(');
const end = source.indexOf('  if (table) {', start);
assert.ok(start >= 0 && end > start);

function fixture({ focused = true, disabled = false, missing = false } = {}) {
  const data = { id: 'volume-up', scope: 'inApp' };
  const unrelated = { name: 'other input' };
  const button = { classList: { remove(name) { assert.equal(name, 'is-recording'); } } };
  const removed = [], focusedWith = [], errors = [], lookups = [];
  const document = {
    activeElement: focused ? button : unrelated,
    removeEventListener(...args) { removed.push(args); },
  };
  const replacement = { disabled, focus(opts) { focusedWith.push(opts.preventScroll); document.activeElement = this; } };
  const table = { querySelector(selector) { lookups.push(selector); return missing ? null : replacement; } };
  let renders = 0, saved = 0;
  const config = { inApp: { 'volume-up': 'Ctrl+ArrowUp' } };
  const context = { table, document, recording: { ...data, button }, config,
    render() { if (document.activeElement === button) document.activeElement = null; renders += 1; },
    save() { saved += 1; return Promise.resolve(); }, setError(value) { errors.push(value); },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  return {
    removed, focusedWith, errors, lookups, unrelated, replacement, document, config, context,
    counts() { return [renders, saved]; },
    escape() {
      let prevented = 0, stopped = 0;
      context.onRecordKey({ code: 'Escape', preventDefault() { prevented++; }, stopPropagation() { stopped++; } });
      assert.equal(prevented, 1); assert.equal(stopped, 1);
    },
  };
}

test('Esc ends recording and keeps focus on the matching shortcut without writing settings', () => {
  const f = fixture();
  f.escape();
  assert.equal(f.context.recording, null);
  assert.equal(f.document.activeElement, f.replacement);
  assert.deepEqual(f.focusedWith, [true]);
  assert.deepEqual(f.lookups, ['.hotkey-key[data-action="volume-up"][data-scope="inApp"]']);
  assert.deepEqual(f.counts(), [1, 0]);
  assert.deepEqual(f.errors, ['']);
  assert.equal(f.removed.length, 1);
  assert.equal(f.removed[0][0], 'keydown');
  assert.equal(f.removed[0][1], f.context.onRecordKey);
  assert.equal(f.removed[0][2], true);
  assert.equal(f.config.inApp['volume-up'], 'Ctrl+ArrowUp');
});

test('blur cancellation does not steal focus from another control', () => {
  const f = fixture({ focused: false });
  f.context.stopRecording();
  assert.equal(f.document.activeElement, f.unrelated);
  assert.deepEqual(f.lookups, []);
});

test('removed or disabled shortcuts are not refocused', () => {
  for (const state of [{ missing: true }, { disabled: true }]) {
    const f = fixture(state);
    f.escape();
    assert.deepEqual(f.focusedWith, []);
    assert.equal(f.context.recording, null);
  }
});
