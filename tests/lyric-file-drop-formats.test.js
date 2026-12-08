'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const I18n = require('../public/js/i18n');
const src = fs.readFileSync(require.resolve('../public/js/app-lyrics-timeline.js'), 'utf8');
const html = fs.readFileSync(require.resolve('../public/index.html'), 'utf8');
const accept = html.match(/id="lyrics-file-input"[^>]*accept="([^"]+)"/)?.[1];
assert.ok(accept);

function setup(hasInput = true) {
  const events = {}, uploaded = [], toasts = [];
  const zone = { classList: { add() {}, remove() {} }, addEventListener(name, fn) { events[name] = fn; } };
  const dom = { lyricsDropZone: zone, lyricsFileInput: hasInput ? { accept } : null };
  vm.runInNewContext(src.slice(src.indexOf('  // 歌詞檔案拖曳上傳'), src.indexOf('  if (dom.lyricsFileInput) {\n')), {
    dom, window: { I18n }, tr: (text) => text,
    AppShared: { showToast: (...args) => toasts.push(args) },
    uploadLyricsFile: (file) => uploaded.push(file.name),
  });
  return { uploaded, toasts, drop(...names) { events.drop({
    preventDefault() {}, stopPropagation() {}, dataTransfer: { files: names.map((name) => ({ name })) },
  }); } };
}

test('desktop drop accepts every file picker suffix, including uppercase KRC', () => {
  const ui = setup();
  for (const ext of accept.split(',')) ui.drop('test' + ext.toUpperCase());
  assert.deepEqual(ui.uploaded, accept.split(',').map((ext) => 'test' + ext.toUpperCase()));
  assert.ok(ui.uploaded.includes('test.KRC'));
  assert.deepEqual(ui.toasts, []);
});

test('drop skips unsupported files in a selection; fallback accepts KRC', () => {
  const ui = setup(false);
  ui.drop('no.exe', 'yes.KRC', 'later.lrc');
  assert.deepEqual(ui.uploaded, ['yes.KRC']);
});

test('unsupported or empty drops give a translated message without echoing the name', () => {
  const ui = setup();
  I18n.setLocale('en', { persist: false, updateQuery: false });
  ui.drop('private-name.krc.exe');
  assert.deepEqual(ui.uploaded, []);
  assert.equal(ui.toasts[0][1], 'error');
  for (const ext of accept.split(',')) assert.ok(ui.toasts[0][0].includes(ext));
  assert.doesNotMatch(ui.toasts[0][0], /private-name/);
  ui.drop();
  assert.deepEqual(ui.toasts.at(-1), ['No lyrics file selected', 'error']);
});

test('drop follows the picker suffix selection across generated mixed-case names and invalid neighbors', () => {
  let seed = 0x8d66970f;
  const formats = accept.split(',');
  const ui = setup();
  const expected = [];
  for (let round = 0; round < 45; round++) {
    const suffix = formats[round % formats.length];
    const casing = Array.from(suffix, (character) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 31 ? character.toUpperCase() : character.toLowerCase();
    }).join('');
    const allowed = '夜空.live.' + round + casing;
    const unsupported = 'looks-allowed' + casing + '.backup';
    const other = 'later' + formats[(round + 1) % formats.length];
    ui.drop(unsupported, allowed, other);
    expected.push(allowed);
    assert.deepEqual(ui.uploaded, expected);
  }
  assert.deepEqual(ui.toasts, []);
});
