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

function parsingFixture() {
  const start = src.indexOf('  // 歌詞檔案解析');
  const fn = src.indexOf('  async function uploadLyricsFile');
  const end = src.indexOf('  // 貼上歌詞按鈕', fn);
  assert.ok(fn >= 0 && end > fn);
  const replies = [], applied = [], toasts = [];
  let target = 'song-a';
  const upload = vm.runInNewContext(src.slice(start < 0 ? fn : start, end) + '\nuploadLyricsFile;', {
    FormData: class { append() {} }, window: {}, tr: value => value,
    AppShared: { showToast: (...args) => toasts.push(args) },
    PinAuth: { fetchWithPin: () => new Promise((resolve, reject) => replies.push({ resolve, reject })) },
    prepTargetTrackId: () => target,
    applyManualLyrics: (id, lyrics) => applied.push([id, lyrics]),
  });
  const reply = (index, lyrics) => replies[index].resolve({
    json: async () => ({ success: true, lyrics, lyricsType: 'lrc', parsedLyrics: [], lineCount: 1 }),
  });
  return { upload, select: id => { target = id; }, applied, toasts, replies, reply };
}

test('overlapping file parses only apply the newest file for each song', async () => {
  const f = parsingFixture();
  const old = f.upload({});
  const latest = f.upload({});
  f.select('song-b');
  const other = f.upload({});
  f.reply(1, 'new-a'); await latest;
  f.reply(2, 'new-b'); await other;
  f.reply(0, 'old-a'); await old;
  assert.deepEqual(f.applied, [['song-a', 'new-a'], ['song-b', 'new-b']]);
  assert.equal(f.toasts.length, 2);
});

test('superseded upload errors are quiet but the current failure is shown', async () => {
  const f = parsingFixture();
  const old = f.upload({});
  const current = f.upload({});
  f.replies[0].reject(new Error('old'));
  await old;
  assert.deepEqual(f.toasts, []);
  f.replies[1].resolve({ json: async () => ({ success: false, error: 'Current failure' }) });
  await current;
  assert.deepEqual(f.toasts, [['Current failure', 'error']]);
  assert.deepEqual(f.applied, []);
});

test('desktop picker rejects a changed song before upload, not a reorder or another copy of the same song', () => {
  const handlers = {}, sent = [], alerts = [];
  const input = { addEventListener(name, fn) { handlers[name] = fn; } };
  const state = { playlist: [{ id: 'a' }, { id: 'b' }, { id: 'a' }], currentTrackIndex: 0 };
  let index = 0;
  const start = src.indexOf('  if (dom.lyricsFileInput) {');
  const end = src.indexOf('  let pasteTargetId', start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(src.slice(start, end), {
    dom: { lyricsFileInput: input }, state, AppShared: { prepTargetIndex: () => index, showToast: text => alerts.push(text) },
    uploadLyricsFile: file => sent.push(file.name), T: key => key, console: { warn() {} },
  });
  const finish = (name) => { input.files = [{ name }]; input.value = name; handlers.change(); assert.equal(input.value, ''); };
  handlers.click?.();
  index = 1;
  finish('a.lrc');
  assert.deepEqual(sent, []);
  assert.deepEqual(alerts, ['validation.lyricsTargetChanged']);
  handlers.click?.();
  handlers.cancel?.();
  index = 0;
  handlers.click?.();
  index = 2;
  finish('a.lrc');
  handlers.click?.();
  state.playlist = [{ id: 'b' }, { id: 'a' }];
  index = 1;
  finish('a2.lrc');
  handlers.click?.();
  state.playlist = [{ id: 'b' }];
  index = 0;
  finish('missing.lrc');
  handlers.click?.();
  finish('b.lrc');
  assert.deepEqual(sent, ['a.lrc', 'a2.lrc', 'b.lrc']);
  assert.equal(alerts.length, 2);
});
