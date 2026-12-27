'use strict';
// 雙路輸出可把觀眾那一路延後（同步偏移為負值）。歌詞頁是給觀眾看的，要跟著那一路，
// 不能跟主播耳機。沒有延後時，行為必須和以前完全相同。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadDisplay } = require('./helpers/runtime-audit-fixtures');

const track = { id: 'a', title: 'A', lyrics: '', parsedLyrics: [], duration: 200 };
function start(delay, at = 0) {
  const d = loadDisplay();
  let pos = 0;
  const send = (extra) => d.emit('lyrics:sync', { currentTime: pos / 1000, duration: 200, trackId: 'a',
    ...(delay ? { streamDelayMs: delay } : {}), ...extra });
  d.emit('play:track', track);
  // 面板每 200 ms 送一次目前位置
  const run = (ms, rate = 1) => { for (let i = 0; i < ms / 200; i++) { d.advance(200); pos += 200 * rate; send(); } };
  const seek = (ms) => { pos = ms; d.emit('play:seek', ms / 1000); send(); };
  if (at) seek(at);
  return { d, run, seek, send, set delay(v) { delay = v; }, get pos() { return pos; }, move(ms) { pos = ms; } };
}

test('the lyric page follows the copy of the music the audience hears', () => {
  const f = start(180);
  f.run(5000);
  assert.equal(f.d.clock(), 4820);
  f.d.advance(100);
  assert.equal(f.d.clock(), 4920, 'keeps running between updates');
  const plain = start(0);
  plain.run(5000);
  assert.equal(plain.d.clock(), 5000);
});

test('playback speed scales the hold, and a speed change does not count it twice', () => {
  const f = start(200);
  f.run(2000);
  f.d.emit('speed:update', 1.5);
  assert.equal(f.d.clock(), 2000 - 200 * 1.5);
  f.run(2000, 1.5);
  assert.equal(f.d.clock(), 5000 - 300);
});

test('a jump shows the chosen position at once and waits there for the sound', () => {
  for (const target of [60000, 1000]) {
    const f = start(180, 20000);
    f.run(4000);
    f.seek(target);
    assert.equal(f.d.clock(), target);
    f.d.advance(100);
    assert.equal(f.d.clock(), target, 'the audience has not heard this position yet');
    f.d.advance(100);
    assert.equal(f.d.clock(), target + 20);
    f.run(1000);
    assert.equal(f.d.clock(), f.pos - 180);
  }
});

test('a loop that only reports its new position is followed too', () => {
  const f = start(180, 60000);
  f.run(4000);
  f.move(30000);
  f.send();
  assert.equal(f.d.clock(), 30000);
  f.run(2000);
  assert.equal(f.d.clock(), 32000 - 180);
});

test('pausing does not move the lyrics, and a paused jump stays exact', () => {
  const f = start(180);
  f.run(5000);
  f.d.emit('play:toggle', { playing: false });
  assert.equal(f.d.clock(), 4820);
  f.d.emit('play:toggle', { playing: true });
  assert.equal(f.d.clock(), 4820);
  f.d.emit('play:toggle', { playing: false });
  f.seek(30000);
  assert.equal(f.d.clock(), 30000);
});

test('a new song and a state refresh never inherit the last jump', () => {
  const f = start(180, 90000);
  f.run(1000);
  f.d.emit('play:track', { ...track, id: 'b' });
  assert.equal(f.d.clock(), 0);
  const g = start(180, 90000);
  g.run(1000);
  g.d.emit('state:sync', { currentTrack: { id: 'b', title: 'B', offset: 0 }, currentTime: 10, isPlaying: true, playbackAgeMs: 0 });
  g.d.advance(400);
  assert.equal(g.d.clock(), 10220);
});

test('removing the hold brings the lyrics back, and bad values are ignored', () => {
  const f = start(180);
  f.run(5000);
  f.delay = 0;
  f.send();
  assert.equal(f.d.clock(), 5000);
  for (const streamDelayMs of [NaN, Infinity, -50, '180', null, 5000]) {
    f.send({ streamDelayMs });
    assert.equal(f.d.clock(), 5000, String(streamDelayMs));
  }
});

test('the largest manual offset still leaves room for the pitch-correction hold', () => {
  const f = start(1035);
  f.run(5000);
  assert.equal(f.d.clock(), 3965);
});

test('the panel reports the hold on every position it sends', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
  const sends = source.match(/SocketClient\.send\('lyrics:sync',.*/g);
  assert.equal(sends.length, 3);
  assert.equal(sends.filter(line => line.includes('syncPosition(')).length, 2);
  const from = source.indexOf('  function syncPosition(');
  const body = source.slice(from, source.indexOf('\n  }', from) + 4);
  let held = 0;
  const env = { AppShared: { getStreamDelayMs: () => held }, currentTrackId: () => 'a', state: { playlist: [{ id: 'a' }], currentTrackIndex: 0 } };
  vm.runInNewContext(body, env);
  const plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(env.syncPosition(1, 2)), { currentTime: 1, duration: 2, trackId: 'a' });
  held = 179.98;
  env.state.playlist[0].entryId = 'encore';
  assert.deepEqual(plain(env.syncPosition(1, 0, { seeking: true })),
    { currentTime: 1, duration: 0, seeking: true, trackId: 'a', entryId: 'encore', streamDelayMs: 180 });
});

test('the panel sends the row and real output delay together, discarding other pointers and drags left over from a previous load', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
  const part = (begin, end) => source.slice(source.indexOf(begin), source.indexOf(end, source.indexOf(begin)));
  const events = {}, sends = [];
  const bar = {
    addEventListener: (name, action) => { events[name] = action; },
    getBoundingClientRect: () => ({ left: 0, width: 100 }),
  };
  const env = {
    AppShared: { getStreamDelayMs: () => 150 }, currentTrackId: () => 'same',
    state: { playlist: [{ id: 'same', entryId: 'first' }, { id: 'same', entryId: 'second' }], currentTrackIndex: 0 },
    SocketClient: { send: (event, payload) => sends.push([event, JSON.parse(JSON.stringify(payload))]) },
    audioPlayer: { duration: 60 }, stActive: () => false, stLoadToken: 1, isPlaying: true,
    isSeeking: null, setCurrentTime() {}, formatTime: String, setProgressFill() {},
  };
  vm.runInNewContext(part('  function syncPosition(', '\n  // SoundTouch') +
    part('  function seekRatioFromEvent(', '  bindSeekTrack(dom.progressTrack)'), env);
  env.bindSeekTrack(bar);
  events.pointerdown({ pointerId: 1, clientX: 50 });
  events.pointerup({ pointerId: 2, clientX: 20 });
  assert.equal(env.audioPlayer.currentTime, 30);
  assert.equal(sends.length, 2);
  env.stLoadToken++;
  env.state.currentTrackIndex = 1;
  env.audioPlayer.currentTime = 0;
  events.pointerup({ pointerId: 1, clientX: 75 });
  assert.equal(env.audioPlayer.currentTime, 0);
  assert.equal(sends.length, 2);
  events.pointerdown({ pointerId: 3, clientX: 40 });
  events.pointerup({ pointerId: 3, clientX: 60 });
  assert.deepEqual(sends.slice(-2), [
    ['play:seek', { time: 36, trackId: 'same', entryId: 'second' }],
    ['lyrics:sync', { currentTime: 36, duration: 60, trackId: 'same', entryId: 'second', seeking: false, streamDelayMs: 150 }],
  ]);
  events.pointerdown({ pointerId: 4, clientX: 40 });
  events.pointermove({ pointerId: 4, clientX: 75 });
  events.pointercancel({ pointerId: 4, clientX: 0 });
  assert.equal(sends.at(-1)[1].currentTime, 45);
  assert.equal(sends.at(-1)[1].seeking, false);
  assert.equal(env.audioPlayer.currentTime, 45);
  assert.equal(env.isSeeking, null);
});
