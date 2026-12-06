'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../public/js/help-search.js'), 'utf8');

function setup({ withI18n = true } = {}) {
  const obs = { tagName: 'DETAILS', textContent: 'OBS 沒有出現歌詞。到設定把歌詞畫面拖進 OBS。', open: false };
  const lyrics = { tagName: 'DETAILS', textContent: '找不到歌詞，或歌詞是錯的', open: true };
  const location = { tagName: 'DIV', textContent: 'OBS 字型', open: false };
  const rows = [obs, lyrics, location];
  const listeners = {};
  const blocks = [[obs, lyrics], [location], []].map((group) => ({
    querySelector: () => group.find((row) => !row.hidden),
  }));
  const body = {
    querySelectorAll: (selector) => selector === '.help-block' ? blocks : rows,
    classList: { toggle() {} },
  };
  const input = { value: '', closest: () => body, addEventListener: (key, fn) => { listeners[key] = fn; } };
  const empty = { hidden: true };
  const window = { addEventListener: (key, fn) => { listeners[key] = fn; } };
  if (withI18n) window.I18n = { searchText: (node) => node.textContent + (node === obs ? ' Lyrics are missing from the OBS overlay / OBS に歌詞が表示されない' : '') };
  vm.runInNewContext(source, {
    window, document: { getElementById: (id) => id === 'help-search' ? input : empty },
  });
  return { obs, lyrics, location, empty, blocks, set(value) { input.value = value; listeners.input(); }, localeChanged() { listeners['i18n:change'](); } };
}

test('help search requires every term on the same row, regardless of order or repeated spaces', () => {
  const ui = setup();
  ui.set('  歌詞   oBs ');
  assert.equal(ui.obs.hidden, false);
  assert.equal(ui.obs.open, true);
  assert.equal(ui.lyrics.hidden, true);
  assert.equal(ui.location.hidden, true);
  assert.equal(ui.blocks[0].hidden, false);
  assert.equal(ui.blocks[1].hidden, true);
  assert.equal(ui.empty.hidden, true);
});

test('help search still uses all supported languages and updates on language change', () => {
  const ui = setup();
  ui.set('overlay lyrics');
  assert.equal(ui.obs.hidden, false);
  ui.localeChanged();
  ui.set('OBS に歌詞');
  assert.equal(ui.obs.hidden, false);
  assert.equal(ui.lyrics.hidden, true);
});

test('help search keeps single-term and no-match behavior and restores original FAQ expansion', () => {
  const ui = setup({ withI18n: false });
  ui.set('OBS');
  assert.equal(ui.obs.hidden, false);
  assert.equal(ui.obs.open, true);
  assert.equal(ui.location.hidden, false);
  ui.set('OBS 找不到');
  assert.equal(ui.empty.hidden, false);
  assert.equal(ui.blocks.every((block) => block.hidden), true);
  ui.set('  ');
  assert.equal(ui.obs.open, false);
  assert.equal(ui.lyrics.open, true);
  assert.equal(ui.empty.hidden, true);
  assert.equal(ui.blocks.every((block) => !block.hidden), true);
});
