const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const loadShared = (locale) => {
  const context = vm.createContext({ window: { location: { search: '?lang=' + locale } }, URL, URLSearchParams });
  for (const file of ['i18n-auto.js', 'i18n.js', 'shared-utils.js']) {
    vm.runInContext(read(file), context);
  }
  context.window.I18n.setLocale(locale, { persist: false, reload: false });
  return context.window.SharedUtils;
};
const raw = 'synthetic-private-details';
const media = (code) => ({ code, message: raw });

test('distinguishes native media stages and does not guess that the file is missing', () => {
  const { getAudioErrorMessage: describe } = loadShared('en');
  for (const [code, tag] of [[1, 'LOAD_ABORTED'], [2, 'FETCH_FAILED'], [3, 'DECODE_FAILED'], [4, 'SOURCE_UNUSABLE']]) {
    const msg = describe(media(code), 'media');
    assert.ok(msg.endsWith('[AUDIO_' + tag + ']'), msg);
    assert.ok(!msg.includes(raw) && !/missing|file does not exist/i.test(msg), msg);
  }
});

test('recognizes play() DOMExceptions by name without confusing their legacy codes', () => {
  const { getAudioErrorMessage: describe } = loadShared('en');
  for (const [name, tag] of [['NotAllowedError', 'PLAY_BLOCKED'], ['NotSupportedError', 'SOURCE_UNUSABLE'], ['AbortError', 'PLAY_ABORTED'], ['IndexSizeError', 'PLAY_FAILED']]) {
    const msg = describe(new DOMException(raw, name), 'play');
    assert.ok(msg.endsWith('[AUDIO_' + tag + ']'), msg);
    assert.ok(!msg.includes(raw), msg);
  }
  assert.match(describe(null, 'play'), /Audio playback failed/);
  assert.match(describe(media(99), 'media'), /Audio playback failed/);
});

test('the blocked message identifies where to press Play in each supported language', () => {
  for (const [locale, words] of [['zh-TW', '主畫面按播放'], ['en', 'Press Play'], ['ja', '再生ボタン'], ['ko', '재생 버튼'], ['zh-CN', '主界面按播放']]) {
    const msg = loadShared(locale).getAudioErrorMessage(new DOMException(raw, 'NotAllowedError'), 'play');
    assert.ok(msg.includes(words), locale + ': ' + msg);
    assert.ok(msg.endsWith('[AUDIO_PLAY_BLOCKED]'), msg);
  }
});

function loadErrorSkip() {
  const code = read('app-playback.js');
  const extract = (name) => code.match(new RegExp('^  function ' + name + '\\([^]*?^  }', 'm'))?.[0];
  const bodies = ['setAudioErrorSkipIntent', 'currentLoadedTrack', 'handleAudioError'].map(extract);
  assert.ok(bodies.every(Boolean));
  const toasts = [], events = [], timers = new Map(), plays = [], volumeResets = [];
  let nextTimer = 0;
  const sandbox = vm.createContext({
    SharedUtils: loadShared('en'), stLoadToken: 7, desktopRouting: false, dualAudioModeEnabled: false, nativeMixerIntent: null,
    separationActive: false, audioErrorCount: 0, audioErrorSkipAllowed: true, audioErrorSkipTimer: null,
    loadedTrackEntryId: 'entry-a', outputFault: false,
    endChristmasVolume: () => volumeResets.push(true),
    state: { playlist: [{ id: 'TRACK_1', entryId: 'entry-a' }, { id: 'TRACK_2', entryId: 'entry-b' }], currentTrackIndex: 0 },
    AppShared: { showToast: (...args) => toasts.push(args) },
    SocketClient: { send: (...args) => events.push(args) },
    setTimeout: (fn, ms) => { const id = ++nextTimer; timers.set(id, [fn, ms]); return id; },
    clearTimeout: (id) => timers.delete(id),
    playTrack: (...args) => plays.push(args)
  });
  const [report, setIntent] = vm.runInContext(bodies.join('\n') + '\n[handleAudioError, setAudioErrorSkipIntent];', sandbox);
  return { code, toasts, events, timers, plays, volumeResets, sandbox, report, setIntent };
}

test('native event and play rejection keep the safe toast/socket and skip flow', () => {
  const { code, toasts, events, timers, plays, volumeResets, sandbox, report } = loadErrorSkip();
  assert.match(code, /handleAudioError\(error, 'media'\)/);
  report(media(3), 'media');
  report(new DOMException(raw, 'NotAllowedError'));
  assert.equal(timers.size, 0);
  report(new Error(raw));
  assert.equal(sandbox.audioErrorCount, 3);
  assert.equal(volumeResets.length, 3);
  assert.equal(timers.size, 1);
  const [[callback, delay]] = timers.values();
  assert.equal(delay, 1500);
  callback();
  sandbox.stLoadToken++;
  callback();
  assert.equal(plays.length, 1);
  assert.equal(plays[0][0], 1);
  assert.equal(plays[0][2].auto, true);
  assert.deepEqual(events.map(([name, data]) => [name, data.trackId, data.message]), [
    ['audio:error', 'TRACK_1', toasts[0][0]],
    ['audio:error', 'TRACK_1', toasts[1][0]],
    ['audio:error', 'TRACK_1', toasts[2][0]]
  ]);
  assert.ok(!JSON.stringify({ events, toasts }).includes(raw));
  assert.doesNotMatch(code, /console\.error\('\[Audio\] 播放失敗:', err\)/);
});

test('pausing cancels the one pending skip and later media errors do not re-arm it', () => {
  const { report, setIntent, timers, plays, events } = loadErrorSkip();
  for (let i = 0; i < 4; i++) report(media(3), 'media');
  assert.equal(timers.size, 1);
  const [[callback]] = timers.values();
  setIntent(false);
  assert.equal(timers.size, 0);
  callback();
  report(media(3), 'media');
  assert.equal(timers.size, 0);
  assert.equal(plays.length, 0);
  assert.equal(events.length, 5);
  setIntent(true);
  report(media(3), 'media');
  assert.equal(timers.size, 1, 'a new explicit play may still receive a fresh countdown');
});

test('the skip uses the latest position of the loaded entry, even with the same song twice', () => {
  const { report, timers, plays, sandbox } = loadErrorSkip();
  sandbox.state.playlist.push({ id: 'TRACK_1', entryId: 'entry-a-copy' });
  for (let i = 0; i < 3; i++) report(media(3), 'media');
  const [original, next, duplicate] = sandbox.state.playlist;
  sandbox.state.playlist = [duplicate, original, next];
  sandbox.state.currentTrackIndex = 1;
  const [[callback]] = timers.values();
  callback();
  assert.equal(plays[0]?.[0], 2);
});

test('clearing or replacing the rows, or losing output, invalidates an overdue skip', () => {
  for (const apply of [
    ({ state }) => { state.playlist = []; state.currentTrackIndex = -1; },
    ({ state }) => { state.playlist[0] = { id: 'TRACK_1', entryId: 'other-entry' }; },
    (sandbox) => { sandbox.outputFault = true; },
  ]) {
    const { report, timers, plays, sandbox } = loadErrorSkip();
    for (let i = 0; i < 3; i++) report(media(3), 'media');
    const [[callback]] = timers.values();
    apply(sandbox);
    callback();
    assert.equal(plays.length, 0);
  }
});

test('native media errors still report a genuine next source after clearing the old one', () => {
  const code = read('app-playback.js');
  const listener = code.match(/^  audioPlayer\.addEventListener\('error', \(\) => \{[^]*?^  \}\);/m)?.[0];
  assert.ok(listener);
  const error = media(4);
  function event(src, currentError) {
    const handled = [];
    const audioPlayer = {
      error: currentError,
      getAttribute(name) { assert.equal(name, 'src'); return src; },
      addEventListener(name, callback) { assert.equal(name, 'error'); this.emitError = callback; },
    };
    vm.runInNewContext(listener, {
      audioPlayer, suppressNextAudioError: true, // No stop-time event has been delivered.
      handleAudioError: (...args) => handled.push(args),
    });
    audioPlayer.emitError();
    return handled;
  }
  assert.deepEqual(event('', error), [], 'empty source from a manual stop');
  assert.deepEqual(event('/audio/next.wav', error), [[error, 'media']], 'real error on the next track');
  assert.deepEqual(event('/audio/next.wav', null), [], 'late event without an active error');
});


// Run the actual live error listener, error reporting and dual-output stop
// logic. Only the app's media element, worklet clock and hardware are doubles.
function loadFallbackMedia({ dual = false, exclusive = false } = {}) {
  const fixture = loadErrorSkip();
  const { code, sandbox } = fixture;
  const actions = [], warnings = [];
  const clock = {
    valid: true, playing: true, audioContext: { state: 'running' },
    contextTime: 12, effectiveContextTime: 11.978,
  };
  let masterPlaying = true;
  const filename = 'synthetic backing track.wav';
  const audioPlayer = {
    muted: true, paused: true, source: '/audio/' + encodeURIComponent(filename),
    error: null,
    getAttribute(name) { assert.equal(name, 'src'); return this.source; },
    addEventListener(name, callback) { assert.equal(name, 'error'); this.emitError = callback; },
    pause() { this.paused = true; actions.push('native-pause'); },
  };
  Object.assign(sandbox, {
    audioPlayer, useSoundTouch: true, stReady: true, isPlaying: true,
    loadedMasterFilename: filename, singleOutputEntry: null,
    desktopRouting: true, dualAudioModeEnabled: dual, separationActive: true,
    dualSinkGeneration: 2, dualSinkAppliedKey: 'selected',
    dualStreamAudioEl: { pause() { actions.push('stream-pause'); } },
    routeFailure: null, christmasVolume: null,
    SoundTouchEngine: {
      isPlaying: () => masterPlaying,
      getPlaybackSnapshot: () => clock,
      pause() { masterPlaying = false; actions.push('master-pause'); },
    },
    vocalsSTEngine: { pause() { actions.push('vocals-pause'); } },
    VocalScenes: { syncWithPlayback(on) { actions.push(['scene', on]); } },
    window: { ExclusiveMusic: { active: exclusive, playbackFailed() { actions.push('exclusive-fault'); } } },
    renderOutputIssue() { actions.push('output-issue'); },
    cancelOutroPauseFinish() {}, stopDualAudioClickTest() {}, updatePlayButton() {},
    console: { warn: (...args) => warnings.push(args) },
  });
  const parts = [
    code.match(/^  function stActive\(\) \{.*\}$/m)?.[0],
    code.match(/^  const currentEntryUsesSingleOutput = .*;$/m)?.[0],
    code.match(/^  function reportOutputFault\([^]*?^  }/m)?.[0],
    code.match(/^  audioPlayer\.addEventListener\('error', \(\) => \{[^]*?^  \}\);/m)?.[0],
  ];
  assert.ok(parts.every(Boolean));
  vm.runInContext(parts.join('\n'), sandbox);
  const fire = code => { audioPlayer.error = media(code); audioPlayer.emitError(); };
  return { ...fixture, audioPlayer, actions, warnings, clock, fire, stopMaster: () => { masterPlaying = false; } };
}

for (const mode of ['shared', 'dual', 'exclusive']) {
  test('備援媒體讀取錯誤不誤停仍正常播放的 SoundTouch (' + mode + ')', () => {
    const f = loadFallbackMedia({ dual: mode === 'dual', exclusive: mode === 'exclusive' });
    for (const code of [2, 3, 4]) {
      f.fire(code);
      assert.equal(f.sandbox.isPlaying, true, 'single backup error must not stop current playback');
      assert.equal(f.sandbox.SoundTouchEngine.isPlaying(), true);
    }
    assert.equal(f.sandbox.stLoadToken, 7);
    assert.equal(f.sandbox.audioErrorCount, 0);
    assert.equal(f.sandbox.outputFault, false);
    assert.deepEqual(f.actions, [], '不停止導唱、混音、主軌或雙路輸出');
    assert.deepEqual(f.toasts, [], '不對仍播放的主播報播放失敗');
    assert.deepEqual(f.events, [], '不向 OBS 或回報路徑送出誤暫停/錯誤');
    assert.deepEqual(f.volumeResets, []);
    assert.equal(f.timers.size, 0, '不累積到自動跳歌');
    assert.equal(f.warnings.length, 3, '保留備援錯誤診斷');
    assert.ok(!JSON.stringify(f.warnings).includes(raw));
  });
}

test('原生備援起播、主引擎尚未確認、換歌或非同一來源的真錯誤仍走既有診斷', () => {
  for (const alter of [
    f => { f.audioPlayer.muted = false; }, // 原生備援實際起播
    f => { f.audioPlayer.paused = false; },
    f => { f.sandbox.stReady = false; }, // 下一首尚未完成主軌解碼
    f => { f.sandbox.useSoundTouch = false; },
    f => { f.stopMaster(); },
    f => { f.clock.valid = false; },
    f => { f.clock.playing = false; },
    f => { f.clock.audioContext.state = 'suspended'; },
    f => { f.clock.effectiveContextTime -= 2; },
    f => { f.clock.effectiveContextTime = NaN; },
    f => { f.sandbox.isPlaying = false; },
    f => { f.sandbox.singleOutputEntry = 'entry-a'; },
    f => { f.sandbox.state.playlist[0] = { id: 'TRACK_1', entryId: 'new-entry' }; },
    f => { f.audioPlayer.source = '/audio/new-source.mp3'; },
  ]) {
    const f = loadFallbackMedia();
    alter(f);
    f.fire(2);
    assert.equal(f.sandbox.audioErrorCount, 1);
    assert.equal(f.toasts.length, 1);
    assert.match(f.toasts[0][0], /\[AUDIO_FETCH_FAILED\]$/);
    assert.deepEqual(f.events.map(x => x[0]), ['audio:error']);
    assert.deepEqual(f.warnings, []);
  }
});

test('備援靜音待命時的錯誤不阻礙此曲之後真正切到原生備援時回報錯誤', () => {
  const f = loadFallbackMedia();
  f.fire(2);
  assert.equal(f.sandbox.audioErrorCount, 0);
  f.sandbox.stReady = false;
  f.audioPlayer.muted = false;
  f.stopMaster();
  f.fire(4);
  assert.equal(f.sandbox.audioErrorCount, 1);
  assert.equal(f.toasts.length, 1);
  assert.match(f.toasts[0][0], /\[AUDIO_SOURCE_UNUSABLE\]$/);
  assert.deepEqual(f.events.map(x => x[0]), ['audio:error']);
});
