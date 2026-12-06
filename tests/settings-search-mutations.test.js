'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../public/js/settings-slim.js'), 'utf8');

function setup() {
  let observer, observed, nextId = 0, reads = 0, renders = 0;
  const pending = new Map(), events = {};
  const card = { value: 'card', textContent: 'ffmpeg ready', getAttribute() { return this.value; } };
  const { haystack } = vm.runInNewContext(`
    (() => {
      const cardCat = new Map([[card, 'components']]), cardsBox = {};
      function render() { haystack(card); measuredRender(); }
      ${source.slice(source.indexOf('    let haystacks = new Map();'), source.indexOf('    // 其他地方'))}
      ${source.slice(source.indexOf('    let timer = 0;'), source.indexOf('    render();\n    window.SettingsSlim'))}
      return { haystack };
    })()
  `, {
    card, search: { addEventListener() {} }, measuredRender() { renders++; },
    document: {}, window: {
      I18n: { searchText(node) { reads++; return node.textContent; } },
      addEventListener(name, fn) { (events[name] ||= []).push(fn); },
    },
    MutationObserver: class { constructor(fn) { observer = fn; } observe(_target, options) { observed = options; } },
    setTimeout(fn) { pending.set(++nextId, fn); return nextId; },
    clearTimeout(id) { pending.delete(id); },
  });
  function mutatedClass(value, node = card) {
    const oldValue = node.value;
    node.value = value;
    return { target: node, type: 'attributes', attributeName: 'class', oldValue: observed.attributeOldValue ? oldValue : null };
  }
  function flush() {
    const callbacks = [...pending.values()];
    pending.clear();
    callbacks.forEach((fn) => fn());
  }
  return { card, pending, haystack, mutatedClass, flush, observer, events, reads: () => reads, renders: () => renders };
}

test('own card visibility updates do not re-render or invalidate multilingual search', () => {
  const ui = setup();
  assert.equal(ui.haystack(ui.card), 'ffmpeg ready');
  for (let i = 0; i < 30; i++) {
    ui.observer([ui.mutatedClass(i % 2 ? 'card' : 'card sslim-off')]);
    ui.flush();
    assert.equal(ui.haystack(ui.card), 'ffmpeg ready');
  }
  assert.equal(ui.renders(), 0);
  assert.equal(ui.reads(), 1);
});

test('mixed batches still refresh on content, hidden and genuine class changes', () => {
  const ui = setup();
  ui.haystack(ui.card);
  ui.card.textContent = 'ffmpeg unavailable';
  ui.observer([ui.mutatedClass('card sslim-off'), { type: 'characterData', target: {} }]);
  ui.flush();
  assert.equal(ui.haystack(ui.card), 'ffmpeg unavailable');
  const child = { value: 'pending', getAttribute() { return this.value; } };
  ui.observer([ui.mutatedClass('ok', child)]);
  ui.flush();
  assert.equal(ui.renders(), 2);
  ui.observer([ui.mutatedClass('card sslim-off card-ready')]);
  ui.flush();
  assert.equal(ui.renders(), 3);
  ui.observer([{ type: 'attributes', attributeName: 'hidden', target: ui.card }]);
  ui.flush();
  assert.equal(ui.renders(), 4);
  ui.observer([{ type: 'childList', target: ui.card }]);
  ui.flush();
  assert.equal(ui.renders(), 5);
});

test('locale changes still refresh the search index and overview', () => {
  const ui = setup();
  ui.haystack(ui.card);
  ui.card.textContent = 'FFmpeg 可使用';
  ui.events['i18n:change'].forEach((fn) => fn());
  assert.equal(ui.haystack(ui.card), 'ffmpeg 可使用');
  ui.flush();
  assert.equal(ui.renders(), 1);
  assert.equal(ui.reads(), 2);
});
