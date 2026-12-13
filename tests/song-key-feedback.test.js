'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const format = require('../public/js/song-key-format');
const i18n = require('../public/js/i18n');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-song-key.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const ready = { status: 'ready', result: { tonicPc: 0, mode: 'major', confidence: 'high' } };

function panel({ mobile = false, response, locale = 'zh-TW' } = {}) {
  const value = {}, note = {}, calls = [], listeners = new Map(), sockets = new Map(), timers = new Set();
  const root = {
    classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {},
    querySelector: key => key.includes('"value"') ? value : note,
  };
  const window = {
    SongKeyFormat: format, I18n: { t: key => i18n.catalogs[locale][key] ?? key },
    addEventListener: (name, fn) => listeners.set(name, fn),
  };
  vm.runInNewContext(source, {
    window,
    document: { getElementById: id => id === (mobile ? 'ctrl-song-key' : 'song-key') ? root : null },
    SocketClient: { on: (name, fn) => sockets.set(name, fn) },
    fetch: async (url, opts) => {
      calls.push([url, opts.method || 'GET']);
      return { ok: response?.http !== 404, json: async () => response?.body || { status: 'processing' } };
    },
    setTimeout: () => { const key = Symbol(); timers.add(key); return key; },
    clearTimeout: key => timers.delete(key),
  });
  const load = id => listeners.get(mobile ? 'song-key:track' : 'track:loaded')({
    detail: mobile ? { id } : { track: { id } },
  });
  const push = (id, state) => sockets.get('song-key:update')({ trackId: id, ...state });
  return { value, note, load, push, calls, timers };
}

test('a current-song FFmpeg failure from the socket says how to fix it; another song does not', async () => {
  const p = panel();
  p.load('a');
  await flush();
  p.push('b', { status: 'failed', code: 'FFMPEG_MISSING' });
  assert.match(p.value.textContent, /分析中/);
  p.push('a', { status: 'failed', code: 'FFMPEG_MISSING' });
  assert.match(p.value.textContent, /FFmpeg/);
  assert.match(p.note.textContent, /設定.*補裝/);
  assert.equal(p.timers.size, 0);
  p.push('a', ready);
  assert.equal(p.value.textContent, 'C');
  assert.equal(p.note.hidden, true);
  assert.equal(p.calls.length, 1);
});

test('a cached missing-audio HTTP reply is actionable on mobile, without starting analysis', async () => {
  const p = panel({ mobile: true, response: { http: 404, body: { status: 'failed', code: 'AUDIO_MISSING' } } });
  p.load('a');
  await flush();
  assert.match(p.value.textContent, /音檔遺失/);
  assert.match(p.note.textContent, /補回/);
  assert.deepEqual(p.calls, [['/api/song-keys/a', 'GET']]);
  assert.equal(p.timers.size, 0);
});

test('the five locales distinguish missing FFmpeg and audio from an inconclusive result', async () => {
  const messages = new Set();
  for (const locale of i18n.LOCALES) {
    for (const [code, key, hint] of [
      ['FFMPEG_MISSING', 'home.songKeyFfmpegMissing', 'home.songKeyFfmpegHint'],
      ['AUDIO_MISSING', 'home.songKeyAudioMissing', 'home.songKeyAudioHint'],
    ]) {
      const p = panel({ locale, response: { body: { status: 'failed', code } } });
      p.load('a');
      await flush();
      const catalog = i18n.catalogs[locale];
      assert.ok(catalog[key] && catalog[hint]);
      assert.equal(p.value.textContent, catalog[key]);
      assert.equal(p.note.textContent, catalog[hint]);
      assert.notEqual(p.value.textContent, catalog['home.songKeyUnknown']);
      messages.add(p.note.textContent);
    }
  }
  assert.equal(messages.size, 10);
});

test('unrecognized failures do not expose internal error text, and don’t invent a missing component', async () => {
  const p = panel({ response: { body: { status: 'failed', code: 'ANALYSIS_FAILED', message: 'private file path' } } });
  p.load('a');
  await flush();
  assert.equal(p.value.textContent, '無法判定');
  assert.equal(p.note.hidden, true);
  p.push('a', { ...ready, result: { ...ready.result, confidence: 'none' } });
  assert.equal(p.value.textContent, '無法判定');
  assert.equal(p.note.hidden, true);
});
