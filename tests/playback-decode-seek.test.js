'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
const pickFrom = script => name => {
  const code = script.match(new RegExp('^  function ' + name + '\\(.*(?:}\\r?$|\\n[^]*?^  })', 'm'))?.[0];
  assert.ok(code, name);
  return code;
};

const pick = pickFrom(source);

test('accepted manual jumps past B leave practice loops, unlike range seeks and rejected jumps', () => {
  const f = fixture(true), c = f.context, notified = [];
  let looping = true, exits = 0;
  Object.assign(c, { stReady: true, separationActive: true, isPlaying: true,
    getPracticePlaybackSnapshot: () => ({ valid: true, playing: c.isPlaying, durationSeconds: 12 }),
    engine: { getRange: () => ({ start: 2, end: 6 }) },
    feedback: { isLooping: () => looping, stopLoop() { looping = false; exits++; } },
    renderLoopControls() {},
  });
  const practice = readFileSync(join(__dirname, '../public/js/app-practice.js'), 'utf8').replace(/\r\n/g, '\n');
  vm.runInContext([pick('seekPracticeTo'), pickFrom(practice)('onPracticeManualSeek')].join('\n'), c);
  c.AppShared.onPracticeManualSeek = seconds => { notified.push(seconds); c.onPracticeManualSeek(seconds); };
  assert.equal(c.seekPracticeTo(2, { resume: true }), true); // loop return
  c.applySeek(4 / 12, false);
  assert.deepEqual(notified, [4]);
  assert.equal(exits, 0);
  assert.equal(c.seekPracticeTo(9, { resume: true, manual: true }), true);
  assert.equal(exits, 1);
  c.applySeek(9 / 12, true);
  assert.equal(exits, 1);
  looping = true;
  c.isPlaying = false;
  assert.equal(c.seekPracticeTo(9, { resume: true, manual: true }), false);
  assert.equal(c.seekPracticeTo(13, { manual: true }), false);
  assert.equal(exits, 1);
  c.applySeek(8 / 12, true);
  assert.equal(exits, 2);
  delete c.AppShared.onPracticeManualSeek;
  c.applySeek(0.5, false);
  assert.deepEqual(f.master.at(-1), ['seek', 6, 4096]);
});

function fixture(separated = false) {
  const master = [], vocal = [], emitted = [];
  const dom = { albumArt: { style: {}, classList: { add() {} } } };
  const audioPlayer = { currentTime: 0, duration: 12, readyState: 1, pause() {}, load() {} };
  const track = { id: 'track-a', entryId: 'entry-a', filename: 'a.wav', instrumentalFile: 'stem.wav' };
  const next = { id: 'track-b', entryId: 'entry-b', filename: 'b.wav' };
  const state = { playlist: [track, next], currentTrackIndex: 0 };
  const pending = [];
  const noop = () => {};
  const context = vm.createContext({
    dom, state, audioPlayer, window: {}, stLoadToken: 0, stReady: false, stDesiredStartTime: 0,
    desktopRouting: false, dualAudioModeEnabled: false, useSoundTouch: true, separated,
    lastPlayTimeMs: 0, loadedTrackEntryId: null, singleOutputEntry: null, outputFault: null,
    practiceSourceEntryId: null, currentOffsetMs: 0, currentPitchShift: 0, currentPlaybackRate: 1,
    separationActive: false, dualAudioActive: false, vocalsLoadPromise: null, isPlaying: false,
    lastSeekBroadcast: 0, audioErrorCount: 0, audioErrorSkipAllowed: false, audioErrorSkipTimer: null,
    clearTimeout, vocalsSTEngine: separated ? {
      dispose: noop, setPitch: noop, setTempo: noop, seek: (...args) => vocal.push(['seek', ...args]),
      play: (...args) => vocal.push(['play', ...args]),
    } : null,
    AppShared: { setMarqueeText: noop, renderLyricsPreview: noop, renderPlaylist: noop },
    christmasVolume: null,
    cancelPendingAudioMetadataSeek: noop,
    SocketClient: { send: (...args) => emitted.push(args) }, CustomEvent: class {},
    cancelOutroPauseFinish: noop, clearOutputIssue: noop, notifyPracticePlayback: noop,
    markLocalTrackPlayed: noop, updateMiniPlayerInfo: noop, safeHttpUrl: () => '',
    updateOffsetDisplay: noop, applyTrackPitchSpeed: noop, applyTrackLoudness: noop, applyTrackVolume: noop,
    currentEntryUsesSingleOutput: () => false, trackSupportsSeparation: t => separated && t === track,
    wireDualRouting: noop, ensureVocalsChain: noop, updateSeparationUiForTrack: noop, updatePlayButton: noop,
    setCurrentTime: noop, setTotalTime: noop, setProgressFill: noop, formatTime: String,
    sepSharedFrame: () => 4096, currentTrackId: () => state.playlist[state.currentTrackIndex].id,
    stLoadCurrent: () => new Promise(resolve => pending.push(resolve)), loadVocalsFor: () => Promise.resolve(true),
    SoundTouchEngine: { stop: noop, setPitch: noop, setTempo: noop, getDuration: () => 12,
      seek: (...args) => master.push(['seek', ...args]), play: (...args) => master.push(['play', ...args]) },
  });
  context.window.dispatchEvent = noop;
  context.stActive = () => context.useSoundTouch && context.stReady;
  vm.runInContext(['seekLoadedTrack', 'setAudioErrorSkipIntent', 'playTrack', 'applySeek'].map(pick).join('\n'), context);
  const finish = async i => {
    context.stReady = true;
    pending[i]('ok');
    await new Promise(resolve => setImmediate(resolve));
  };
  context.stStandbySeekToken = null;
  return { context, finish, master, vocal, audioPlayer, emitted };
}

function pausedOutro() {
  const row = { id: 'a', entryId: 'second', parsedLyrics: [{ text: 'sing', time: 12000, duration: 6000 }] };
  const finishes = [], listeners = new Set();
  let scheduled;
  const ctx = vm.createContext({
    state: { playlist: [row], currentTrackIndex: 0 }, isPlaying: false,
    stLoadToken: 3, loadedTrackEntryId: row.entryId, currentOffsetMs: 0, lastPlayTimeMs: 21000,
    outroPauseTimer: null, outroPauseFinishSec: 3, PlaybackSequence: require('../public/js/playback-sequence'),
    SoundTouchEngine: { getDuration: () => 25, getPlaybackSnapshot: () => ctx.clock,
      subscribePlayback(fn) { listeners.add(fn); return () => listeners.delete(fn); } },
    stActive: () => true, clock: { valid: true, playing: true, generation: 4, sourceTime: 21 },
    setTimeout(fn, ms) { assert.equal(ms, 3000); scheduled = fn; return fn; }, clearTimeout() {},
    practiceTakesOverEnd: () => false, finishCurrentTrack: why => finishes.push(why),
    AppShared: { showToast() {} }, t: key => key,
  });
  vm.runInContext(['currentLoadedTrack', 'cancelOutroPauseFinish', 'loadedDurationMs',
    'pausedPastLyrics', 'scheduleOutroPauseFinish'].map(pick).join('\n'), ctx);
  ctx.scheduleOutroPauseFinish();
  const notify = changes => {
    ctx.clock = { ...ctx.clock, ...changes };
    for (const fn of listeners) fn(ctx.clock);
  };
  return (values = {}, updates = {}, following = []) => {
    const original = scheduled;
    let expire = original;
    Object.assign(ctx, updates);
    notify({ valid: true, playing: false, generation: 5, reason: 'seek', sourceTime: 6, ...values });
    for (const step of following) {
      if (step === 'cancel') ctx.cancelOutroPauseFinish();
      else if (step === 'rearm') {
        ctx.scheduleOutroPauseFinish();
        original();
        assert.equal(finishes.length, 0);
        assert.equal(listeners.size, 1);
        expire = scheduled;
      } else notify(step);
    }
    expire();
    assert.equal(listeners.size, 0);
    assert.equal(ctx.lastPlayTimeMs, 21000);
    return finishes;
  };
}

test('a committed seek into lyrics while paused vetoes outro finish without changing the clock', () => {
  for (const sourceTime of [0, 6, 13.057, 17.999]) assert.deepEqual(pausedOutro()({ sourceTime }), []);
  const ended = ['outro-paused'];
  for (const other of [{ reason: 'pause' }, { generation: 4 }, { valid: false }, { playing: true },
    { sourceTime: -1 }, { sourceTime: NaN }, { sourceTime: 18 }, { sourceTime: 22 }]) {
    assert.deepEqual(pausedOutro()(other), ended);
  }
  assert.deepEqual(pausedOutro()({}, { loadedTrackEntryId: 'first' }), ended);
  assert.deepEqual(pausedOutro()({ sourceTime: 17.5 }, { currentOffsetMs: 500 }), ended);
});

test('only the currently confirmed paused seek survives pitch/tempo and the timer always detaches', () => {
  const ended = ['outro-paused'];
  for (const reason of ['pitch', 'tempo']) {
    assert.deepEqual(pausedOutro()({}, {}, [{ reason }]), []);
    assert.deepEqual(pausedOutro()({ reason }), ended);
  }
  for (const later of [{ generation: 6, sourceTime: 22 }, { valid: false }, { playing: true },
    { reason: 'pause', generation: 6 }, { reason: 'pitch', sourceTime: 10 }]) {
    assert.deepEqual(pausedOutro()({}, {}, [later]), ended);
  }
  assert.deepEqual(pausedOutro()({ sourceTime: 22 }, {}, ['cancel']), []);
  assert.deepEqual(pausedOutro()({ sourceTime: 22 }, {}, ['rearm', { generation: 6, sourceTime: 6 }]), []);
});

test('an old outro timer cannot finish another row, load, or resumed song', () => {
  const state = { playlist: [{ id: 'a', entryId: 'first' }], currentTrackIndex: 0 };
  const replaced = { playlist: [{ id: 'b', entryId: 'second' }], currentTrackIndex: 0 };
  for (const change of [{ state }, { state: replaced }, { stLoadToken: 4 }, { isPlaying: true }]) {
    assert.deepEqual(pausedOutro()({ sourceTime: 21 }, change), []);
  }
});

test('standby decode does not undo a newer seek after native metadata is ready', async () => {
  const f = fixture();
  f.context.playTrack(0, false, { notifyServer: false, startTime: 3 });
  f.context.applySeek(7 / 12, true);
  await f.finish(0);
  assert.equal(f.audioPlayer.currentTime, 7);
  assert.equal(f.context.lastPlayTimeMs, 7000);
  assert.deepEqual(f.master, [['seek', 7, undefined]]);
  assert.equal(f.emitted.find(([event]) => event === 'play:seek')[1].time, 7);
});

function lateVocal() {
  const f = fixture(true);
  const c = f.context;
  let finish, ready = false;
  c.loadVocalsFor = () => (c.vocalsLoadPromise = new Promise(resolve => { finish = resolve; }));
  c.vocalsSTEngine.isReady = () => ready;
  c.SoundTouchEngine.getProjectedTime = () => 0;
  c.SoundTouchEngine.frameNow = () => 48000;
  c.SoundTouchEngine.projectedTimeAt = () => 4.25;
  c.scheduleOutroPauseFinish = () => {};
  if (!c.requestPlayback) vm.runInContext(pick('requestPlayback'), c);
  f.join = async () => {
    ready = true;
    finish(true);
    await new Promise(resolve => setImmediate(resolve));
  };
  return f;
}

test('standby starts from its latest seek and late vocals join without rewinding the playing master', async () => {
  const f = lateVocal();
  f.context.playTrack(0, false, { notifyServer: false, startTime: 1 });
  f.context.applySeek(3 / 12, true);
  await f.finish(0);
  f.context.requestPlayback(true);
  await f.join();
  assert.deepEqual(f.master, [['play', 3, 4096]]);
  assert.deepEqual(f.vocal, [['play', 4.25, 4096]]);
});

test('a pause before vocals finish cannot turn into a rewind or unsolicited start', async () => {
  const f = lateVocal();
  f.context.playTrack(0, false, { notifyServer: false });
  await f.finish(0);
  f.context.requestPlayback(true);
  f.context.requestPlayback(false);
  await f.join();
  assert.deepEqual(f.master, [['play', 0, 4096]]);
  assert.deepEqual(f.vocal, []);
  assert.equal(f.context.isPlaying, false);
});

test('still in standby, both stems honor the requested position without starting', async () => {
  const f = lateVocal();
  f.context.playTrack(0, false, { notifyServer: false, startTime: 2 });
  await f.finish(0);
  await f.join();
  assert.deepEqual(f.master, [['seek', 2, 4096]]);
  assert.deepEqual(f.vocal, [['seek', 2, 4096]]);
});

test('a requested zero is respected and remains on the same frame in dual-stem autoplay', async () => {
  const f = fixture(true);
  f.context.playTrack(0, true, { notifyServer: false, startTime: 3 });
  f.context.seekLoadedTrack(7);
  f.context.seekLoadedTrack(0);
  await f.finish(0);
  assert.deepEqual(f.master, [['play', 0, 4096]]);
  assert.deepEqual(f.vocal, [['play', 0, 4096]]);
});

<<<<<<< HEAD
test('dual autoplay only holds early panel and remote seeks until the shared play frame', async () => {
  const f = fixture(true);
  let now = 0, remote;
  f.context.SoundTouchEngine.scheduleFrame = delay => now + Math.round(delay * 48000);
  f.context.SoundTouchEngine.isPlaying = f.context.vocalsSTEngine.isPlaying = () => f.context.isPlaying;
  f.context.SocketClient.on = (name, fn) => { assert.equal(name, 'play:seek'); remote = fn; };
  const frame = source.indexOf('  function sepSharedFrame(');
  const seek = source.indexOf("  SocketClient.on('play:seek',");
  assert.ok(frame > 0 && seek > frame);
  vm.runInContext(source.slice(frame, source.indexOf('  // SoundTouch 播放時', frame))
    + source.slice(seek, source.indexOf('\n  });', seek) + 6), f.context);

  f.context.playTrack(0, true, { notifyServer: false, startTime: 1 });
  await f.finish(0);
  f.context.applySeek(.25, false);
  remote(5);
  now = 5000;
  f.context.applySeek(.75, true);
  remote(8);
  for (const stem of [f.master, f.vocal]) {
    assert.deepEqual(stem, [
      ['play', 1, 4320], ['seek', 3, 4320], ['seek', 5, 4320],
      ['seek', 9, 7400], ['seek', 8, 7400],
    ]);
  }
});

=======

function nativeFallbackFixture() {
  const f = fixture();
  const c = f.context;
  const playback = [];
  const listeners = new Map();
  c.pendingAudioMetadataSeek = null;
  vm.runInContext(pick('cancelPendingAudioMetadataSeek'), c);
  c.initAudioProcessorOnce = () => {};
  c.audioProcessorReady = false;
  c.handleAudioError = (error) => { throw error; };
  f.audioPlayer.addEventListener = (event, callback) => listeners.set(event, callback);
  f.audioPlayer.removeEventListener = (event, callback) => {
    if (listeners.get(event) === callback) listeners.delete(event);
  };
  f.audioPlayer.play = () => {
    playback.push(f.audioPlayer.currentTime);
    return Promise.resolve();
  };
  return { ...f, c, listeners, playback };
}

test('native fallback after an autoplay reload starts at the requested song position', async () => {
  for (const seconds of [0, 4.5]) {
    const f = nativeFallbackFixture();
    f.c.stLoadCurrent = async () => 'ok'; // Worklet load completed unsuccessfully (stReady remains false).
    f.c.playTrack(0, true, { notifyServer: false, startTime: seconds });
    await new Promise(setImmediate);
    assert.deepEqual(f.playback, [seconds]);
  }
});

test('the native fallback clamps the newest requested position when that media becomes ready', async () => {
  const f = nativeFallbackFixture();
  f.audioPlayer.readyState = 0;
  let finish;
  f.c.stLoadCurrent = () => new Promise(resolve => { finish = resolve; });
  f.c.playTrack(0, true, { notifyServer: false, startTime: 2 });
  f.c.seekLoadedTrack(4);
  f.audioPlayer.readyState = 1;
  f.audioPlayer.duration = 3;
  finish('ok');
  await new Promise(setImmediate);
  assert.deepEqual(f.playback, [3]);
  assert.equal(f.c.lastPlayTimeMs, 4000);
  assert.equal(f.listeners.has('loadedmetadata'), false);
});

test('a delayed native metadata event applies this fallback request before progressing', async () => {
  const f = nativeFallbackFixture();
  f.audioPlayer.readyState = 0;
  f.c.stLoadCurrent = async () => 'ok';
  f.c.playTrack(0, true, { notifyServer: false, startTime: 5 });
  await new Promise(setImmediate);
  assert.ok(f.listeners.has('loadedmetadata'));
  f.audioPlayer.readyState = 1;
  f.listeners.get('loadedmetadata')();
  assert.equal(f.audioPlayer.currentTime, 5);
});

test('a failed earlier autoplay load cannot apply its resume time to a newer song', async () => {
  const f = nativeFallbackFixture();
  const pending = [];
  f.c.stLoadCurrent = () => new Promise(resolve => { pending.push(resolve); });
  f.c.playTrack(0, true, { notifyServer: false, startTime: 8 });
  f.c.playTrack(1, true, { notifyServer: false, startTime: 2 });
  pending[1]('ok');
  await new Promise(setImmediate);
  assert.deepEqual(f.playback, [2]);
  pending[0]('ok'); // Finish the old unsuccessful attempt after the new native source is playing.
  await new Promise(setImmediate);
  assert.equal(f.c.loadedTrackEntryId, 'entry-b');
  assert.deepEqual(f.playback, [2]);
});

>>>>>>> 179b7ebb (fix: 伴奏備援播放沿用最新的位置 [skip ci])
test('new playback occurrence keeps its own start even if the older decode returns last', async () => {
  const f = fixture();
  f.context.playTrack(0, false, { notifyServer: false, startTime: 3 });
  f.context.seekLoadedTrack(7);
  f.context.playTrack(1, false, { notifyServer: false, startTime: 1 });
  await f.finish(1);
  await f.finish(0);
  assert.equal(f.audioPlayer.currentTime, 1);
  assert.deepEqual(f.master, [['seek', 1, undefined]]);
});
