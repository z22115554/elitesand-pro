'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8');
const src = read('app-lyrics-timeline.js');
const socket = read('socket-client.js');
const copy = (value) => JSON.parse(JSON.stringify(value));

function editor({ connected = false, bridge = true } = {}) {
  const events = {}, sent = [], toasts = [];
  let click;
  const track = { id: 'song' };
  const another = { id: 'another' };
  const edits = [{ time: 2400, text: 'B' }, { time: 1200, text: 'A' }];
  const state = { playlist: [track, another], currentTrackIndex: 0 };
  const modal = { hidden: false };
  const ctx = vm.createContext({
    state, ltTrackId: track.id, ltWorkingLines: edits, ltLyricPayload: {
      lyrics: 'synthetic lyrics', lyricsType: 'lrc', lyricsSource: 'manual',
    },
    dom: { ltModal: modal, ltApply: { addEventListener(_type, cb) { click = cb; } } },
    window: { I18n: { t: (key) => key } }, console: { warn() {}, log() {} },
    tr: (key) => key,
    AppShared: { showToast: (...args) => toasts.push(args), renderPlaylist() {}, renderLyricsPreview() {} },
    io: () => ({
      on: (name, fn) => { events[name] = fn; }, onAny() {},
      emit(name, data) { if (name === 'lyrics:manual') sent.push(copy(data)); },
    }),
  });
  const vk = read('app.js').match(/    applyManualLyrics: [^\n]+\n      AppShared\.applyManualLyrics\([^\n]+\),/);
  const close = src.match(/^  function closeLyricsTimeline\(\).+$/m);
  const a = src.indexOf('  if (dom.ltApply)');
  const b = src.indexOf('  // ═', a);
  const c = src.indexOf('  function applyManualLyrics(');
  const d = src.indexOf('  // 供 window.VKState.applyManualLyrics', c);
  assert.ok(vk && close && a >= 0 && b > a && c >= 0 && d > c);
  vm.runInContext(socket + '\nSocketClient.init("controller");\n' + close[0]
    + '\n' + src.slice(c, d) + '\nAppShared.applyManualLyrics = applyManualLyrics;\n'
    + (bridge ? '\nwindow.VKState = {' + vk[0] + '};\n' : '\n')
    + src.slice(a, b), ctx);
  if (connected) events.connect();
  return { click, state, modal, edits, sent, toasts, track, another,
    connect: () => events.connect(), working: () => ctx.ltWorkingLines, close: () => vm.runInContext('closeLyricsTimeline()', ctx) };
}

test('offline Apply preserves the working edit; manual retry keeps order and the original song', () => {
  const h = editor();
  h.click();
  assert.equal(h.modal.hidden, false);
  assert.equal(h.working(), h.edits);
  assert.deepEqual(h.edits.map((l) => l.time), [2400, 1200]);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.toasts, [['lyrics.timelineNotSent', 'warning']]);
  h.state.currentTrackIndex = 1;
  h.connect();
  assert.deepEqual(h.sent, []);
  h.click();
  assert.equal(h.modal.hidden, true);
  assert.equal(h.working(), null);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].trackId, 'song');
  assert.equal(h.sent[0].source, 'manual');
  assert.deepEqual(h.sent[0].parsedLyrics.map((l) => l.time), [1200, 2400]);
  assert.equal(h.another.parsedLyrics, undefined);
});

test('a missing bridge cannot falsely close edits; deliberately closing still works', () => {
  const h = editor({ bridge: false, connected: true });
  h.click();
  assert.equal(h.modal.hidden, false);
  assert.equal(h.working(), h.edits);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.toasts, [['lyrics.timelineNotSent', 'warning']]);
  h.close();
  assert.equal(h.modal.hidden, true);
  assert.equal(h.working(), null);
});

test('timeline not-sent message is translated in all five locales', () => {
  const i18n = require('../public/js/i18n');
  const key = 'lyrics.timelineNotSent';
  const values = i18n.LOCALES.map((locale) => {
    i18n.setLocale(locale, { persist: false, reload: false });
    return i18n.t(key);
  });
  assert.ok(values.every((text) => text !== key));
  assert.equal(new Set(values).size, 5);
});
