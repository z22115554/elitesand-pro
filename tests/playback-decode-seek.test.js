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

test('paused remote jumps immediately refresh both clocks, lyric alignment and waveform without echoing a seek', () => {
  const dom = { progressFill: { style: {} }, miniProgressFill: { style: {} }, timeCurrent: {}, miniTimeCurrent: {} };
  const track = { entryId: 'encore' };
  const positions = [], lyrics = [], waves = [];
  let remote;
  const env = {
    SocketClient: { on: (_, callback) => { remote = callback; } },
    dom, AppShared: {}, isPlaying: false, isSeeking: null, formatTime: String,
    stLoadToken: 12, pausedWaveSeek: null, stDesiredStartTime: 0, lastPlayTimeMs: 0,
    currentLoadedTrack: () => track, stActive: () => true, separationActive: false,
    SoundTouchEngine: { getDuration: () => 24, seek: value => positions.push(value) },
    renderHomeLyricNow: force => { if (force) lyrics.push(env.lastPlayTimeMs); },
    window: { LivePrep: { refreshPausedSeek: row => waves.push(row) } },
  };
  const handler = source.slice(source.indexOf("  SocketClient.on('play:seek'"), source.indexOf('  // 歌曲「唱完」'));
  vm.runInNewContext(['setCurrentTime', 'setProgressFill'].map(pick).join('\n') + '\n' + handler, env);
  remote(12);
  assert.deepEqual(positions, [12]);
  assert.equal(dom.timeCurrent.textContent, '12');
  assert.equal(dom.miniTimeCurrent.textContent, '12');
  assert.equal(dom.progressFill.style.width, '50%');
  assert.equal(dom.miniProgressFill.style.width, '50%');
  assert.equal(env.stDesiredStartTime, 12);
  assert.deepEqual(lyrics, [12000]);
  assert.deepEqual(waves, [track]);
  remote(12);
  assert.equal(waves.length, 1, 'a local echo must not redraw the same waveform');
  remote(0);
  assert.equal(dom.timeCurrent.textContent, '0');
  assert.equal(env.lastPlayTimeMs, 0);
  env.isSeeking = { pointerId: 7 };
  remote(7);
  assert.equal(positions.at(-1), 0);
  env.isSeeking = null;
  env.stActive = () => false;
  env.audioPlayer = { currentTime: 0, duration: 24 };
  remote(0.2);
  assert.equal(env.audioPlayer.currentTime, 0.2, 'do not drop short remote jumps when stopped');
  assert.equal(env.stDesiredStartTime, 0.2, 'decode completion retains the new position');
});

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
    updateOffsetDisplay: noop, applyTrackPitchSpeed: noop,
    applyTrackLoudness: t => ({ hasStems: separated && t === track, masterFilename: (separated && t === track) ? t.instrumentalFile : t.filename }),
    applyTrackVolume: noop,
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
  vm.runInContext(['seekLoadedTrack', 'setAudioErrorSkipIntent', 'playTrack', 'syncPosition', 'applySeek'].map(pick).join('\n'), context);
  const finish = async i => {
    context.stReady = true;
    pending[i]('ok');
    await new Promise(resolve => setImmediate(resolve));
  };
  context.stStandbySeekToken = null;
  return { context, finish, master, vocal, audioPlayer, emitted };
}

test('a zero offset stays zero when loading a file with an embedded offset', async () => {
  const f = fixture(false);
  const row = f.context.state.playlist[0];
  row.offset = 0;
  row.lrcOffset = 750;
  f.context.playTrack(0, false, { notifyServer: false });
  assert.equal(f.context.currentOffsetMs, 0);
  await f.finish(0);
  delete row.offset;
  f.context.playTrack(0, false, { notifyServer: false });
  assert.equal(f.context.currentOffsetMs, 750);
  await f.finish(1);
});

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
