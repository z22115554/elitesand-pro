'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const i18n = require('../public/js/i18n');
const source = readFileSync(require.resolve('../public/js/controller.js'), 'utf8');
const begin = source.indexOf('  // Phase 5: 手動歌詞補救');
const end = source.indexOf('  if (dom.btnLyricsPaste)', begin);
assert.ok(begin >= 0 && end > begin);

function setup(sent, response = { success: true, lyrics: 'new', lyricsType: 'txt', lineCount: 1 }) {
  const song = { id: 'a', lyrics: 'original', lyricsType: 'lrc' };
  const toasts = [], writes = [], messages = [];
  const ui = {
    button: {}, input: { files: [{}], click() {} },
    listeners: {},
  };
  ui.button.addEventListener = (name, listener) => { ui.listeners[name] = listener; };
  ui.input.addEventListener = ui.button.addEventListener;
  let renders = 0;
  runInNewContext(source.slice(begin, end), {
    window: {}, dom: { btnLyricsDrop: ui.button, lyricsFileInput: ui.input },
    currentTrackIndex: 0, playlist: [song],
    t: key => key, showToast: (...args) => toasts.push(args),
    renderPlaylist() { renders++; },
    FormData: class { append() {} },
    PinAuth: { async fetchWithPin() { return { json: async () => response }; } },
    SocketClient: { send(event, data) { writes.push([event, data.trackId]); messages.push(data); return sent; } },
  });
  return { song, toasts, writes, messages, get renders() { return renders; }, async select() {
    ui.listeners.click();
    ui.listeners.change();
    await new Promise(resolve => setImmediate(resolve));
  } };
}

test('mobile file parse success without a socket send does not replace the existing lyrics', async () => {
  const f = setup(false);
  await f.select();
  assert.deepEqual(f.writes, [['lyrics:manual', 'a']]);
  assert.deepEqual(f.toasts.at(-1), ['controller.lyricsFileNotSent', 'warning']);
  assert.equal(f.song.lyrics, 'original');
  assert.equal(f.song.manualLyrics, undefined);
  assert.equal(f.renders, 0);
});

test('a true socket send keeps the existing local preview but does not say saved', async () => {
  const f = setup(true);
  await f.select();
  assert.deepEqual(f.writes, [['lyrics:manual', 'a']]);
  assert.deepEqual(f.toasts.at(-1), ['controller.lyricsFileSent', 'info']);
  assert.equal(f.song.lyrics, 'new');
  assert.equal(f.song.manualLyrics, true);
  assert.equal(f.renders, 1);
});

test('a file parse failure does not send anything and keeps the existing error', async () => {
  const f = setup(true, { success: false, error: 'invalid file' });
  await f.select();
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.toasts.at(-1), ['invalid file', 'error']);
  assert.equal(f.song.lyrics, 'original');
});

test('mobile upload has five-language sent and reconnect instructions', () => {
  for (const locale of i18n.LOCALES) {
    for (const key of ['controller.lyricsFileSent', 'controller.lyricsFileNotSent']) {
      assert.ok(i18n.catalogs[locale][key], locale + ': ' + key);
    }
  }
});

test('mobile upload passes a converted LRC offset as a default, not an adjustment', async () => {
  const f = setup(true, { success: true, lyricsType: 'krc', lyrics: 'converted', offset: -300, lineCount: 1 });
  await f.select();
  assert.deepEqual(f.writes, [['lyrics:manual', 'a']]);
  assert.equal(f.messages[0].importedLrcOffset, -300);
  assert.equal(f.messages[0].lrcOffset, undefined);
});
