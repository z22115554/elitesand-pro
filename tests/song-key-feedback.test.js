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

function panel({ mobile = false, response, locale = 'zh-TW', withShift = false } = {}) {
  const state = { playlist: [], currentTrackIndex: -1 }, pending = [], inputs = [];
  const male = { dataset: { songKeyShift: 'male' }, addEventListener(name, fn) { this[name] = fn; } };
  const slider = { addEventListener() {}, dispatchEvent() { inputs.push(this.value); } };
  const value = {}, note = {}, calls = [], listeners = new Map(), sockets = new Map(), timers = new Set();
  const root = {
    classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {},
    closest: () => null, querySelectorAll: () => [male],
    querySelector: key => key.includes('"value"') ? value : note,
  };
  const window = {
    AppShared: { state }, SongKeyFormat: format, I18n: { t: key => i18n.catalogs[locale][key] ?? key },
    addEventListener: (name, fn) => listeners.set(name, fn),
  };
  vm.runInNewContext(source, {
    window, Event, AbortController, queueMicrotask,
    document: { getElementById: id => id === (mobile ? 'ctrl-song-key' : 'song-key') ? root
      : withShift && id === 'pitch-slider' ? slider : null },
    PinAuth: { fetchWithPin: (url, opts) => new Promise(resolve => pending.push({
      signal: opts.signal, finish: () => resolve({ ok: true, json: async () => ({ male: { status: 'ready', shift: 4 } }) }),
    })) },
    SocketClient: { connected: () => true, on: (name, fn) => sockets.set(name, fn) },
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
  return { value, note, load, push, calls, timers, sockets, root, state, male, pending, inputs };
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

function retryFixture() {
  const key = {}, note = {}, calls = [], requests = [], events = new Map(), socket = new Map();
  const button = { addEventListener(event, fn) { this[event] = fn; } };
  const root = {
    classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, closest: () => null,
    querySelector: (selector) => selector.includes('"value"') ? key : note,
  };
  vm.runInNewContext(source, {
    window: {
      SongKeyFormat: format, I18n: { t: (id) => i18n.catalogs['zh-TW'][id] ?? id },
      addEventListener: (id, listener) => events.set(id, listener),
    },
    document: { getElementById: (id) => ({ 'song-key': root, 'song-key-retry': button })[id] || null },
    SocketClient: { on: (id, listener) => socket.set(id, listener) },
    fetch: async (url, options) => {
      calls.push([url, options.method || 'GET']);
      return { json: async () => ({ status: 'failed', code: 'FFMPEG_MISSING' }) };
    },
    PinAuth: { fetchWithPin: (url, options) => new Promise((resolve) => requests.push({
      url, options, answer: (data) => resolve({ json: async () => data }),
    })) },
    AbortController, AbortSignal, setTimeout: () => 1, clearTimeout() {},
  });
  const load = (id) => events.get('track:loaded')({ detail: { track: { id } } });
  const update = (id, info) => socket.get('song-key:update')({ trackId: id, ...info });
  return { key, note, button, calls, requests, load, update };
}

test('修好 FFmpeg 可以對同首明確再分析；第二次點擊與晚到的佇列回覆不覆蓋原調', async () => {
  const p = retryFixture();
  p.load('a');
  await flush();
  assert.equal(p.button.hidden, false);
  assert.deepEqual(p.calls, [['/api/song-keys/a', 'GET']]);
  const first = p.button.click();
  assert.equal(p.button.disabled, true);
  await p.button.click();
  assert.equal(p.requests.length, 1);
  assert.equal(p.requests[0].url, '/api/song-keys/a/analyze');
  assert.equal(p.requests[0].options.method, 'POST');
  p.update('a', ready);
  p.requests[0].answer({ status: 'queued' });
  await first;
  assert.equal(p.key.textContent, 'C');
  assert.equal(p.button.hidden, true);
});

test('換歌取消舊調性重試；目前元件仍失敗時可再按，不會自動重試', async () => {
  const p = retryFixture();
  p.load('a');
  await flush();
  const first = p.button.click();
  p.load('b');
  await flush();
  assert.equal(p.requests[0].options.signal.aborted, true);
  p.requests[0].answer(ready);
  await first;
  assert.match(p.key.textContent, /FFmpeg/);
  const second = p.button.click();
  p.requests[1].answer({ status: 'failed', code: 'FFMPEG_MISSING' });
  await second;
  assert.equal(p.requests.length, 2);
  assert.equal(p.requests[1].url, '/api/song-keys/b/analyze');
  assert.equal(p.button.hidden, false);
  assert.equal(p.button.disabled, false);
});

test('the six locales distinguish missing FFmpeg and audio from an inconclusive result', async () => {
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
  assert.equal(messages.size, i18n.LOCALES.length * 2);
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

test('桌面確認清空後停止原曲輪詢，遲到的變調建議不得套在無曲狀態', async () => {
  for (const event of ['playlist:update', 'state:sync']) {
    const p = panel({ withShift: true });
    const empty = () => p.sockets.get(event)?.(event === 'playlist:update' ? [] : { currentTrack: null, playlist: [] });
    p.state.playlist = [{ id: 'a' }];
    p.state.currentTrackIndex = 0;
    p.load('a');
    await flush();
    p.male.click();
    assert.equal(p.timers.size, 1);
    empty(); // app-song-key 先收到，稍後才由 app.js 在同一輪套用清單。
    p.state.playlist = [];
    p.state.currentTrackIndex = -1;
    await flush();
    assert.equal(p.root.hidden, true);
    assert.equal(p.timers.size, 0);
    assert.equal(p.pending[0].signal.aborted, true);
    p.pending[0].finish();
    p.male.click();
    await flush();
    assert.deepEqual(p.inputs, []);
    assert.equal(p.pending.length, 1);

    p.state.playlist = [{ id: 'b' }];
    p.state.currentTrackIndex = 0;
    p.load('b');
    p.male.click();
    empty();
    await flush();
    assert(!p.pending[1].signal.aborted);
    p.pending[1].finish();
    await flush();
    assert.equal(p.root.hidden, false);
    assert.deepEqual(p.inputs, ['4']);
  }
});
