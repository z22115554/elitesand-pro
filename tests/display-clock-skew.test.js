'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadState, loadDisplay } = require('./helpers/runtime-audit-fixtures');

for (const event of ['state:sync', 'state:recovery']) {
  for (const skew of [-86400000, 0, 86400000]) {
    test(`${event}: recovery uses server age with client clock skew ${skew}ms`, () => {
      const display = loadDisplay(undefined, { wallTime: 100000 + skew });
      display.emit(event, { currentTime: 10, isPlaying: true, playbackRate: 1.5,
        serverTimestamp: 99200, playbackAgeMs: 800 });
      assert.equal(display.clock(), 11200);
      display.setWallTime(-90000000);
      display.advance(200);
      assert.equal(display.clock(), 11500, 'wall-clock changes must not change the running slope');
      display.emit('speed:update', 0.5);
      assert.equal(display.clock(), 11500);
      display.advance(200);
      assert.equal(display.clock(), 11600);
    });
  }

  test(`${event}: paused and older-server snapshots never use client wall time`, () => {
    const display = loadDisplay(undefined, { wallTime: 999999999 });
    display.emit(event, { currentTime: 10, isPlaying: false, playbackRate: 1.5,
      serverTimestamp: 1, playbackAgeMs: 800 });
    display.advance(200);
    assert.equal(display.clock(), 10000);
    display.emit(event, { currentTime: 20, isPlaying: true, serverTimestamp: 1 });
    assert.equal(display.clock(), 20000, 'older servers safely recover at the supplied position');
  });

  test(`${event}: invalid values cannot poison the recovered clock`, () => {
    const display = loadDisplay();
    for (const age of [NaN, Infinity, -1, 30001, '800', null]) {
      display.emit(event, { currentTime: 10, isPlaying: true, serverTimestamp: 1,
        playbackAgeMs: age, playbackRate: NaN });
      assert.equal(display.clock(), 10000);
    }
    for (const time of [NaN, Infinity, Number.MAX_VALUE, -1, '10']) {
      display.emit(event, { currentTime: time, isPlaying: true, playbackAgeMs: 0 });
      assert.equal(display.clock(), 10000);
    }
    display.emit(event, { currentTime: 10, isPlaying: true, playbackAgeMs: 800, playbackRate: 99 });
    assert.equal(display.clock(), 11200, 'recovery uses the same bounded rate as speed updates');
  });
}

test('server snapshots provide bounded age for control, read-only and recovery paths', () => {
  const { state } = loadState();
  state.playState.currentTime = 10;
  state.playState.lastStateUpdateTimestamp = 99200;
  for (const method of ['getPublicState', 'getReadOnlyState', 'getFullRecoveryState']) {
    assert.equal(state[method]().playbackAgeMs, 800, method);
    assert.equal(state[method]().serverTimestamp, 99200, 'old clients retain their existing field');
  }
  for (const timestamp of [NaN, Infinity, 100001, -1000000, '99200']) {
    state.playState.lastStateUpdateTimestamp = timestamp;
    assert.equal(state.getPublicState().playbackAgeMs, 0, `unusable timestamp ${timestamp}`);
  }
});

test('one real server snapshot restores identically in clients one day apart', () => {
  const { state } = loadState();
  state.playState.currentTime = 45;
  state.playState.isPlaying = true;
  state.playState.playbackRate = 0.5;
  state.playState.lastStateUpdateTimestamp = 99000;
  const snapshot = JSON.parse(JSON.stringify(state.getReadOnlyState()));
  const displays = [loadDisplay(undefined, { wallTime: 1 }), loadDisplay(undefined, { wallTime: 86400001 })];
  displays.forEach(display => display.emit('state:recovery', snapshot));
  assert.deepEqual(displays.map(display => display.clock()), [45500, 45500]);
  displays.forEach(display => display.advance(200));
  assert.deepEqual(displays.map(display => display.clock()), [45600, 45600]);
});

function bindHandlers(relative, ctx, io) {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const { createRequire } = require('node:module');
  const filename = require.resolve(relative);
  const load = createRequire(filename);
  const noop = () => {};
  const stubs = {
    '../../utils/logger': { createLogger: () => ({ info: noop, warn: noop }) },
    '../../services/playlist-export-store': {},
    '../../services/library-store': { peekEntry: () => null, updateMeta: noop },
    '../../services/lyric-offset-sync': { getSuggestedOffset: async () => null, lyricsKeyFor: () => null },
    '../../services/usage-telemetry': { recordIncident: noop },
    '../../services/romanizer': {},
    './lyrics': { LYRIC_TEMPLATES: [] },
  };
  const module = { exports: {} };
  vm.compileFunction(fs.readFileSync(filename, 'utf8'), ['module', 'require', 'Date'], { filename })(
    module, (name) => Object.hasOwn(stubs, name) ? stubs[name] : load(name),
    class extends Date { static now() { return 100000; } },
  );
  const commands = new Map();
  module.exports(io || { emit: noop }, { on: (name, cb) => commands.set(name, cb) }, ctx);
  return commands;
}

function playbackFixture(rate, sampleAgeMs) {
  const { state, emitted } = loadState();
  const playing = { id: 'playing', title: 'Playing now', entryId: 'current-row', filename: 'fixture.wav', duration: 180 };
  Object.assign(state.playState, {
    playlist: [playing], currentTrack: playing, currentTime: 45, currentTrackStarted: true,
    isPlaying: true, playbackRate: rate, lastStateUpdateTimestamp: 100000 - sampleAgeMs,
  });
  const current = (room = 'access:read-only') =>
    emitted.findLast(message => message.room === room && message.event === 'state:sync')?.payload;
  const display = loadDisplay(undefined, { wallTime: 100000 + 86400000 });
  const initial = state.getReadOnlyState();
  display.emit('state:recovery', { ...initial, playbackAgeMs: 0 });
  display.advance(sampleAgeMs);
  return { state, display, current, playlist: bindHandlers('../server/routes/handlers/playlist', state) };
}

for (const [rate, age] of [[1, 400], [1.5, 250]]) {
  test(`adding the next song does not rewind OBS at ${rate}x`, () => {
    const f = playbackFixture(rate, age);
    const elapsed = 45000 + age * rate;
    assert.equal(f.display.clock(), elapsed);
    let ack;
    f.playlist.get('playlist:insert-next')({ id: 'next', title: 'Next song' }, reply => { ack = reply; });
    assert.equal(ack.ok, true);
    assert.equal(f.state.playState.playlist[1].id, 'next');
    const stateOnWire = JSON.parse(JSON.stringify(f.current()));
    f.display.emit('state:sync', stateOnWire);
    assert.equal(f.display.clock(), elapsed);
    assert.equal(stateOnWire.playbackAgeMs, age);
    assert.equal(f.current('access:control').playbackAgeMs, age);
    assert.equal(stateOnWire.currentTime, 45, 'a metadata change does not synthesize another playback sample');
    f.display.advance(10);
    assert.equal(f.display.clock(), elapsed + 10 * rate);
  });
}

for (const event of ['play:seek', 'lyrics:sync']) {
  test(`${event} rejects a prior request of the same song and packets after stop`, () => {
    const { state } = playbackFixture(1, 2);
    const sent = [];
    const playback = bindHandlers('../server/routes/handlers/playback', state, { emit: (...args) => sent.push(args) });
    const send = (entryId, time) => playback.get(event)({ trackId: 'playing', entryId, time, currentTime: time });
    send('old-row', 152);
    assert.equal(state.playState.currentTime, 45);
    assert.equal(sent.length, 0);
    send('current-row', 12);
    assert.equal(state.playState.currentTime, 12);
    send(undefined, 6);
    assert.equal(state.playState.currentTime, 6, 'older clients still work');
    state.playState.currentTrack = null;
    state.playState.currentTime = 0;
    send('current-row', 90);
    send(undefined, 93);
    assert.equal(state.playState.currentTime, 0);
    assert.equal(sent.length, 2);
  });
}

test('live pause and late readings do not reach a running player projection', () => {
  const { state } = playbackFixture(1, 0);
  state.isReadOnlyProjected = () => true;
  const sent = [];
  const playback = bindHandlers('../server/routes/handlers/playback', state, {
    emit: event => sent.push(['all', event]),
    to: room => ({ emit: event => sent.push([room, event]) }),
  });
  playback.get('play:toggle')(false);
  playback.get('lyrics:romanized')({ parsedLyrics: [] });
  assert.deepEqual(sent, [['access:control', 'play:toggle'], ['access:control', 'lyrics:romanized']]);
});

test('a real backward seek reanchors the sample, while pause still holds it', () => {
  const f = playbackFixture(1.5, 250);
  const playback = bindHandlers('../server/routes/handlers/playback', f.state);
  playback.get('play:seek')({ time: 12, trackId: 'playing' });
  f.playlist.get('playlist:insert-next')({ id: 'next', title: 'Next song' }, () => {});
  f.display.emit('state:sync', f.current());
  assert.equal(f.display.clock(), 12000);
  assert.equal(f.current().playbackAgeMs, 0, 'the seek is a newly sampled position');
  f.display.advance(100);
  assert.equal(f.display.clock(), 12150);

  playback.get('play:toggle')(false);
  f.display.emit('state:sync', f.current());
  assert.equal(f.current().isPlaying, false);
  const paused = f.display.clock();
  f.display.advance(500);
  assert.equal(f.display.clock(), paused);
});
