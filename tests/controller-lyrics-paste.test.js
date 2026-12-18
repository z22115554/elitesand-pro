const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');
const start = source.indexOf('  if (dom.btnLyricsPaste) {');
const end = source.indexOf('  // Phase 7: 變調控制', start);
assert.ok(start >= 0 && end > start);
const ownerStart = source.indexOf('  let lyricsPasteSession = ');
const ownerCode = ownerStart < 0 ? '' : source.slice(ownerStart, start);

function fixture({ connected = true } = {}) {
  const listeners = {};
  const classes = new Set();
  const requests = [];
  const sent = [];
  const toasts = [];
  const button = (id) => ({
    disabled: false,
    addEventListener(event, fn) { listeners[id + ':' + event] = fn; },
  });
  const dom = {
    btnLyricsPaste: button('open'),
    lyricsPasteConfirm: button('apply'),
    lyricsPasteCancel: button('cancel'),
    lyricsPasteTextarea: { value: '', disabled: false, focus() {} },
    lyricsPasteTrack: {},
    lyricsPasteModal: { classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } },
  };
  const a = { id: 'A', title: 'Song A' };
  const b = { id: 'B', title: 'Song B' };
  const context = {
    dom, playlist: [a, b], currentTrackIndex: 0,
    t: (key) => key,
    showToast: (key, kind) => toasts.push({ key, kind }),
    renderPlaylist() {},
    PinAuth: {
      fetchWithPin: (url, options) => new Promise((resolve, reject) => {
        requests.push({ url, body: JSON.parse(options.body), resolve, reject });
      }),
    },
    SocketClient: { send(event, message) {
      if (!connected) return false;
      sent.push({ event, ...message });
      return true;
    } },
  };
  vm.runInNewContext(ownerCode + source.slice(start, end), context);
  const click = (id) => listeners[id + ':click']();
  return {
    a, b, dom, requests, sent, toasts,
    reconnect() { connected = true; },
    open: () => click('open'), apply: () => click('apply'), cancel: () => click('cancel'),
    switchSong: () => { context.currentTrackIndex = 1; },
    get visible() { return classes.has('active'); },
  };
}

function succeed(request, lyrics) {
  assert.equal(request.url, '/api/lyrics/paste');
  request.resolve({ json: async () => ({ success: true, lyrics, lyricsType: 'lrc', lineCount: 1 }) });
}

test('the paste dialog names and updates the song it opened for even after remote playback changes', async () => {
  const ui = fixture();
  ui.open();
  ui.dom.lyricsPasteTextarea.value = 'words for A';
  ui.switchSong();
  const applying = ui.apply();
  succeed(ui.requests[0], 'A lyrics');
  await applying;
  assert.deepEqual(ui.sent.map(({ event, trackId }) => [event, trackId]), [['lyrics:manual', 'A']]);
  assert.equal(ui.dom.lyricsPasteTrack.textContent, 'Song A');
  assert.equal(ui.a.lyrics, 'A lyrics');
  assert.equal(ui.b.lyrics, undefined);
  assert.equal(ui.visible, false);
});

test('mobile paste keeps the converted word-lyric default on the original song only', async () => {
  for (const [lyricsType, offset, expected] of [['krc', 700, 700], ['krc', 0], ['krc', undefined], ['lrc', 500]]) {
    const ui = fixture();
    ui.open();
    ui.dom.lyricsPasteTextarea.value = 'words for A';
    const applying = ui.apply();
    ui.switchSong();
    ui.requests[0].resolve({ json: async () => ({ success: true, lyrics: 'converted', lyricsType, offset, lineCount: 1 }) });
    await applying;
    assert.equal(ui.sent.length, 1);
    assert.equal(ui.sent[0].trackId, 'A');
    assert.equal(ui.sent[0].importedLrcOffset, expected);
    assert.equal(ui.sent[0].lrcOffset, undefined);
  }
});

test('cancelling during parsing never publishes or changes the newly opened dialog', async () => {
  const ui = fixture();
  ui.open();
  ui.dom.lyricsPasteTextarea.value = 'old words';
  const old = ui.apply();
  ui.cancel();
  ui.switchSong();
  ui.open();
  assert.equal(ui.dom.lyricsPasteTrack.textContent, 'Song B');
  ui.dom.lyricsPasteTextarea.value = 'new words';
  const current = ui.apply();
  succeed(ui.requests[0], 'old lyrics');
  await old;
  assert.deepEqual(ui.sent, []);
  assert.equal(ui.visible, true);
  assert.equal(ui.dom.lyricsPasteConfirm.disabled, true);
  assert.equal(ui.dom.lyricsPasteTextarea.disabled, true);
  assert.equal(ui.dom.lyricsPasteTextarea.value, 'new words');
  succeed(ui.requests[1], 'new lyrics');
  await current;
  assert.deepEqual(ui.sent.map(({ trackId }) => trackId), ['B']);
  assert.equal(ui.b.lyrics, 'new lyrics');
});

test('duplicate taps are ignored while parsing, and a current error keeps text available for retry', async () => {
  const ui = fixture();
  ui.open();
  ui.dom.lyricsPasteTextarea.value = 'words';
  const first = ui.apply();
  const duplicate = ui.apply();
  assert.equal(ui.requests.length, 1);
  ui.requests[0].reject(new Error('unavailable'));
  await Promise.all([first, duplicate]);
  assert.equal(ui.sent.length, 0);
  assert.equal(ui.visible, true);
  assert.equal(ui.dom.lyricsPasteTextarea.value, 'words');
  assert.equal(ui.dom.lyricsPasteTextarea.disabled, false);
  assert.equal(ui.dom.lyricsPasteConfirm.disabled, false);
  assert.equal(ui.toasts.at(-1).kind, 'error');
});

test('a parse failure from a cancelled dialog does not replace the current feedback', async () => {
  const ui = fixture();
  ui.open();
  ui.dom.lyricsPasteTextarea.value = 'old';
  const old = ui.apply();
  ui.cancel();
  ui.open();
  ui.requests[0].reject(new Error('unavailable'));
  await old;
  assert.deepEqual(ui.toasts, []);
  assert.equal(ui.visible, true);
  assert.equal(ui.dom.lyricsPasteConfirm.disabled, false);
});

test('mobile paste keeps the original draft on a failed send and retries only on explicit apply', async () => {
  const ui = fixture({ connected: false });
  ui.a.lyrics = 'previous';
  ui.open();
  const raw = '  line one\nline two  ';
  ui.dom.lyricsPasteTextarea.value = raw;
  const pending = ui.apply();
  ui.switchSong();
  succeed(ui.requests[0], 'parsed text');
  await pending;
  assert.deepEqual(ui.toasts, [{ key: 'controller.lyricsPasteNotSent', kind: 'warning' }]);
  assert.equal(ui.visible, true);
  assert.equal(ui.dom.lyricsPasteTextarea.value, raw);
  assert.equal(ui.dom.lyricsPasteTextarea.disabled, false);
  assert.equal(ui.dom.lyricsPasteConfirm.disabled, false);
  assert.equal(ui.a.lyrics, 'previous');
  assert.equal(ui.a.manualLyrics, undefined);
  ui.reconnect();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.sent.length, 0);
  ui.dom.lyricsPasteTextarea.value = 'revised';
  const retry = ui.apply();
  assert.equal(ui.requests[1].body.content, 'revised');
  succeed(ui.requests[1], 'revised');
  await retry;
  assert.deepEqual(ui.sent.map(({ trackId, lyrics }) => [trackId, lyrics]), [['A', 'revised']]);
  assert.equal(ui.b.lyrics, undefined);
  assert.equal(ui.visible, false);
});

test('mobile paste reconnect guidance is available in all interface languages', () => {
  const i18n = require('../public/js/i18n');
  for (const locale of i18n.LOCALES) {
    const catalog = i18n.catalogs[locale];
    assert.ok(catalog['controller.lyricsPasteNotSent']?.includes(catalog['controller.applyLyrics']), locale);
  }
});
