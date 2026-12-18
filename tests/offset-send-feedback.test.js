'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(process.env.ELITESAND_OFFSET_BASE || path.join(root, 'public/js/app-playback.js'), 'utf8');
const socketSource = fs.readFileSync(path.join(root, 'public/js/socket-client.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
function excerpt(code, from, to) {
  const a = code.indexOf(from), b = code.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a);
  return code.slice(a, b);
}
function fixture() {
  const calls = [], errors = [], toasts = [], binds = {}, subscriptions = {};
  const dom = Object.fromEntries(['offsetDisplay', 'offsetPlus01', 'offsetMinus01', 'offsetReset', 'offsetAlign'].map(id => [id, {
    textContent: '', addEventListener(name, fn) { binds[id] = fn; },
  }]));
  const playlist = [
    { id: 'first', offset: 1000, parsedLyrics: [{ time: 7000 }] },
    { id: 'next', offset: -300 },
  ];
  let target = 0, paints = 0;
  const state = { playlist, currentTrackIndex: 0 };
  const env = {
    state, dom, playlist, currentTrackIndex: 0, currentOffsetMs: 1000, isPlaying: true, lastPlayTimeMs: 5000,
    isConnected: false, socket: { emit: (...args) => calls.push(JSON.parse(JSON.stringify(args))) },
    console: { warn() {} }, emit: (...args) => errors.push(args), t: key => key,
    renderHomeLyricNow() { paints++; },
    AppShared: { state, prepTargetIndex: () => target, showToast: (...args) => toasts.push(args), renderPlaylist() {} },
  };
  const ctx = vm.createContext(env);
  env.window = env;
  vm.runInContext(fs.readFileSync(path.join(root, 'public/js/shared-utils.js'), 'utf8'), ctx);
  env.SocketClient = {
    send: vm.runInContext(excerpt(socketSource, '  function send(event, data)', '  /**') + '\nsend;', ctx),
    on: (name, callback) => { subscriptions[name] = callback; },
  };
  vm.runInContext(excerpt(source, '  function prepTargetIndex(', '  // Live Bar'), ctx);
  env.AppShared.updateOffsetDisplay = env.updateOffsetDisplay;
  Object.defineProperty(state, 'currentOffsetMs', { set: value => { env.currentOffsetMs = value; }, get: () => env.currentOffsetMs });
  vm.runInContext(excerpt(appSource, "  SocketClient.on('offset:update'", '  // ═'), ctx);
  env.updateOffsetDisplay();
  return { env, playlist, dom, calls, errors, toasts, paints: () => paints, act: id => binds[id](),
    target(index) { target = index; }, connect() { env.isConnected = true; },
    authoritative: (...payload) => subscriptions['offset:update'](...payload) };
}

test('mobile offset updates every occurrence of the song in one playlist render', () => {
  const code = fs.readFileSync(path.join(root, 'public/js/controller.js'), 'utf8');
  const playlist = [
    { id: 'same', entryId: 'a', offset: 300 },
    { id: 'other', entryId: 'b', offset: -400 },
    { id: 'same', entryId: 'c', offset: 300 },
  ];
  let receive, paints = 0, updates = 0;
  const ctx = vm.createContext({
    playlist, currentTrackIndex: 2, currentOffsetMs: 300,
    renderPlaylist() { paints++; },
    updateOffsetDisplay() { updates++; },
    SocketClient: { on(event, fn) { assert.equal(event, 'offset:update'); receive = fn; } },
  });
  vm.runInContext(excerpt(code, "  SocketClient.on('offset:update'", '  // ═'), ctx);
  for (const offset of [800, 0, -200, 300]) {
    receive({ trackId: 'same', offset });
    assert.deepEqual(playlist.map(t => t.offset), [offset, -400, offset]);
    assert.equal(ctx.currentOffsetMs, offset);
  }
  assert.deepEqual([paints, updates], [4, 4]);
  playlist.reverse();
  ctx.currentTrackIndex = 1;
  ctx.currentOffsetMs = -400;
  receive({ trackId: 'same', offset: 0 });
  receive({ trackId: 'gone', offset: 500 });
  assert.deepEqual(playlist.map(t => [t.entryId, t.offset]), [['c', 0], ['b', -400], ['a', 0]]);
  assert.equal(ctx.currentOffsetMs, -400);
  assert.deepEqual([paints, updates], [5, 4]);
});

test('disconnected offset adjustment, reset and alignment leave the current track and next track unchanged', () => {
  const f = fixture();
  const before = f.paints();
  f.act('offsetPlus01'); f.act('offsetReset'); f.act('offsetAlign');
  f.target(1); f.act('offsetMinus01'); f.act('offsetReset');
  assert.equal(f.env.currentOffsetMs, 1000);
  assert.equal(f.playlist[1].offset, -300);
  assert.equal(f.paints(), before);
  assert.equal(f.dom.offsetDisplay.textContent, '+1.0s');
  assert.equal(f.toasts.length, 0);
  assert.equal(f.calls.length, 0);
  assert.deepEqual(f.errors.map(([event, data]) => [event, data.event]), [
    ['operation:error', 'offset:adjust'], ['operation:error', 'offset:reset'], ['operation:error', 'offset:adjust'],
    ['operation:error', 'offset:adjust'], ['operation:error', 'offset:reset'],
  ]);
});

test('connected micro-adjustment and reset still target the selected song; replies can restore the file offset', () => {
  const f = fixture(); f.connect();
  f.target(1);
  f.act('offsetPlus01');
  assert.equal(f.playlist[1].offset, -200);
  f.act('offsetReset');
  assert.equal(f.playlist[1].offset, 0);
  f.authoritative({ trackId: 'next', offset: 650 });
  assert.equal(f.playlist[1].offset, 650);
  assert.equal(f.env.currentOffsetMs, 1000);
  assert.deepEqual(f.calls, [['offset:adjust', { trackId: 'next', delta: 100 }], ['offset:reset', 'next']]);
});

test('first-line preview is clearly pending, and the server still corrects the final visible value', () => {
  const f = fixture(); f.connect(); f.act('offsetAlign');
  assert.equal(f.env.currentOffsetMs, 2000);
  assert.deepEqual(f.toasts, [['playback.offsetAlignmentSent', 'info']]);
  assert.deepEqual(f.calls, [['offset:adjust', { trackId: 'first', delta: 1000 }]]);
  f.authoritative({ trackId: 'first', offset: 1500 });
  assert.equal(f.env.currentOffsetMs, 1500);
  assert.equal(f.dom.offsetDisplay.textContent, '+1.5s');
  assert.equal(f.calls.length, 1);
});


test('first-line alignment uses the first visible lyric in a restored raw-only LRC', () => {
  for (const [raw, expected] of [
    ['[00:02.00]\n[00:08.00]燈亮了', 8000],
    ['[00:09.50]雨停了\n[00:08.00]燈亮了', 8000],
    ['[00:08:4][00:06]<00:06.00>燈亮了', 6000],
    ['[123:08.4]燈亮了', 7388400],
    ['[00:08.00]燈亮了\n[00:09.50]雨停了', 8000],
  ]) {
    const f = fixture(); f.connect();
    f.playlist[0] = { id: 'first', lyricsType: 'lrc', lyrics: raw, parsedLyrics: null };
    f.env.lastPlayTimeMs = expected;
    f.env.AppShared.getPlaybackPositionMs = () => expected;
    f.act('offsetAlign');
    assert.deepEqual(f.calls, [['offset:adjust', { trackId: 'first', delta: -1000 }]], raw);
  }
});

test('an LRC with only timed blank markers cannot move the song offset', () => {
  const f = fixture(); f.connect();
  f.playlist[0] = { id: 'first', lyricsType: 'lrc', lyrics: '[00:02.00]\n[00:08.00] <00:08.00>', parsedLyrics: null };
  f.env.AppShared.getPlaybackPositionMs = () => 8000;
  f.act('offsetAlign');
  assert.deepEqual(f.calls, []);
  assert.equal(f.env.currentOffsetMs, 1000);
});
