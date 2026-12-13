'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/lyric-template-columnflow.js'), 'utf8');
const start = source.indexOf('  function applyGlyphStates(');
const end = source.indexOf('  function syncVariant(', start);
assert.ok(start >= 0 && end > start);
const render = vm.runInNewContext(source.slice(start, end) + '\napplyGlyphStates');

function column(times) {
  let calls = 0;
  let queries = 0;
  const glyphs = times.map(startMs => {
    const flags = new Set();
    return { startMs, flags, el: { classList: {
      add(key) { calls++; flags.add(key); },
      remove(key) { calls++; flags.delete(key); },
      toggle(key, enabled) { calls++; if (enabled) flags.add(key); else flags.delete(key); },
    } } };
  });
  const item = {
    glyphs, onCount: 0, currentGlyph: -1,
    el: { querySelector() { queries++; return glyphs.find(g => g.flags.has('cf-cur')); } },
  };
  return {
    item, glyphs, calls: () => calls, queries: () => queries,
    check(on, current) {
      assert.deepEqual(glyphs.map(g => g.flags.has('cf-on')), times.map((_, i) => i < on));
      assert.deepEqual(glyphs.map(g => g.flags.has('cf-cur')), times.map((_, i) => i === current));
    },
  };
}

test('只更新新增或倒帶跨過的字與目前字，穩定幀不寫 class', () => {
  const c = column(Array.from({ length: 80 }, (_, i) => i * 50));
  render(c.item, -1, true); c.check(0, -1);
  render(c.item, 0, true); c.check(1, 0);
  const last = c.calls();
  render(c.item, 50, true); c.check(2, 1);
  assert.equal(c.calls() - last, 3);
  const stable = c.calls();
  for (let i = 0; i < 600; i++) render(c.item, 52, true);
  assert.equal(c.calls(), stable);
  render(c.item, 600, true); c.check(13, 12);
  render(c.item, 80, true); c.check(2, 1);
});

test('殘影整列亮起，不查 DOM；倒帶到句末仍恢復目前字', () => {
  const c = column([100, 250, 500, 500]);
  render(c.item, 120, true); c.check(1, 0);
  render(c.item, 520, false); c.check(4, -1);
  const steady = c.calls();
  for (let i = 0; i < 600; i++) render(c.item, 520, false);
  assert.equal(c.calls(), steady);
  render(c.item, 510, true); c.check(4, 3);
  render(c.item, 100, true); c.check(1, 0);
  assert.equal(c.queries(), 0);
});

test('保留同時碼順序、不改空欄或未排序輸入的既有可見前綴', () => {
  const c = column([100, 100, 600, 320]);
  render(c.item, 100, true); c.check(2, 1);
  render(c.item, 400, true); c.check(2, 1);
  render(c.item, 600, true); c.check(4, 3);
  const empty = column([]);
  render(empty.item, 100, false); empty.check(0, -1);
  render(empty.item, 100, true); empty.check(0, -1);
});
