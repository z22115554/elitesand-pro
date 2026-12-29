'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../public/js/app-bgm.js'), 'utf8');

function fixture() {
  let reply;
  const calls = [], track = { id: 'old' };
  const ctx = {
    tracks: [track], currentIndex: 0, localPlaying: true, pendingPlay: null,
    SocketClient: { sendWithCallback: (event, data, fn) => { assert.equal(event, 'bgm:list'); reply = fn; } },
    loadTrack: (...args) => calls.push(args), pausePlayback: () => calls.push('pause'), renderTrackList() {}, renderTransportState() {},
  };
  vm.runInNewContext(src.slice(src.indexOf('  function applyPlaylist('), src.indexOf('  function pushSettings(')), ctx);
  return { ctx, calls, track, refresh: (...args) => { ctx.requestPlaylist(); reply(...args); } };
}

test('remote BGM switch restores the last settings only for a command known not to have left the phone', () => {
  const remote = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');
  const start = remote.indexOf('  const bgmToggle =');
  const end = remote.indexOf('  // ═══', start);
  assert.ok(start >= 0 && end > start);
  let tap, update, reply;
  const calls = [], notices = [];
  const toggle = { addEventListener(event, fn) { assert.equal(event, 'change'); tap = fn; } };
  const status = { dataset: {}, setAttribute() {} };
  vm.runInNewContext(remote.slice(start, end), {
    document: { getElementById(id) { return id === 'ctrl-bgm-toggle' ? toggle : status; } },
    window: {}, t: key => key, showToast: (key, kind) => notices.push([key, kind]),
    SocketClient: {
      on(event, fn) { assert.equal(event, 'bgm:settings:update'); update = fn; },
      sendWithCallback(event, _, cb) { calls.push(event); reply = cb; },
    },
  });
  for (const enabled of [true, false]) {
    update({ enabled, playing: enabled });
    toggle.checked = !enabled;
    tap();
    assert.equal(toggle.disabled, true);
    reply(null, { code: 'DISCONNECTED' });
    assert.equal(toggle.disabled, false);
    assert.equal(toggle.checked, enabled);
    assert.equal(status.dataset.state, enabled ? 'on' : 'off');
    assert.deepEqual(notices.pop(), ['controller.bgmNotSent', 'warning']);
  }
  toggle.checked = true;
  tap();
  reply({ ok: true, settings: { enabled: true, playing: false } });
  assert.equal(status.dataset.state, 'muted');
  toggle.checked = false;
  tap();
  update({ enabled: false, playing: false });
  reply(null, { code: 'TIMEOUT' });
  assert.equal(toggle.checked, false);
  assert.equal(toggle.disabled, false);
  assert.deepEqual(calls, ['bgm:disable', 'bgm:enable', 'bgm:enable', 'bgm:disable']);
  assert.deepEqual(notices, []);
});

function withAlertChain() {
  let seq = 0;
  let resumes = 0;
  const timers = new Map();
  const ctx = {
    alertActive: '', pausedForAlert: false, pendingResumeTimer: null, alertSafetyTimer: null, alertResumeTimer: null,
    localPlaying: true, pendingPlay: null, manualPause: false, songIsPlaying: false,
    alertTiming: { bgm: 'pause', bgmDuck: 25 },
    rampDuck() {},
    pausePlayback() { ctx.localPlaying = false; },
    startPlayback() { resumes++; ctx.localPlaying = true; },
    setTimeout(fn, ms) { timers.set(++seq, { fn, ms }); return seq; },
    clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(src.slice(src.indexOf('  function onAlertStart('), src.indexOf('  function applyAlertTiming(')), ctx);
  function runResumeTimers() {
    for (const [id, timer] of [...timers]) {
      if (timer.ms !== 700) continue;
      timers.delete(id);
      timer.fn();
    }
  }
  return {
    ctx, resumes: () => resumes, runResumeTimers,
    start: (id) => ctx.onAlertStart({ kind: 'donation', id }), end: (id) => ctx.onAlertEnd({ id }),
    resumeTimers: () => [...timers].filter(([, timer]) => timer.ms === 700).map(([id]) => id),
  };
}

test('consecutive shows keep BGM paused until the last show ends, then resume once', () => {
  const f = withAlertChain();
  f.start('a'); f.end('a'); f.start('b');
  assert.equal(f.resumeTimers().length, 0, 'a fresh show cancels the previous resume timer');
  f.runResumeTimers();
  assert.equal(f.resumes(), 0);
  f.end('a');
  assert.equal(f.ctx.alertActive, 'b', 'the earlier show cannot end the new one');
  f.end('b');
  assert.equal(f.resumeTimers().length, 1);
  f.runResumeTimers();
  assert.equal(f.resumes(), 1);
  assert.equal(f.ctx.pausedForAlert, false);
});

test('when the next show ends quickly it gets its own grace window, not the old timer', () => {
  const f = withAlertChain();
  f.start('a'); f.end('a');
  const oldTimer = f.resumeTimers()[0];
  f.start('b'); f.end('b');
  assert.equal(f.resumeTimers().length, 1);
  assert.notEqual(f.resumeTimers()[0], oldTimer);
  f.runResumeTimers();
  assert.equal(f.resumes(), 1);
});

test('a manual pause, a playing song, and already-idle BGM still do not auto-resume', () => {
  for (const blocked of ['manualPause', 'songIsPlaying', 'idle']) {
    const f = withAlertChain();
    if (blocked === 'idle') f.ctx.localPlaying = false;
    f.start('a'); f.end('a'); f.start('b'); f.end('b');
    if (blocked !== 'idle') f.ctx[blocked] = true;
    f.runResumeTimers();
    assert.equal(f.resumes(), 0);
    assert.equal(f.ctx.pausedForAlert, false);
  }
});

test('BGM keeps playing the current track when a playlist query times out or returns invalid data', () => {
  const f = fixture();
  f.refresh(null, { code: 'TIMEOUT' });
  f.refresh({ ok: false, tracks: [] });
  assert.deepEqual(f.ctx.tracks, [f.track]);
  assert.equal(f.ctx.currentIndex, 0);
  assert.deepEqual(f.calls, []);
});

function updateOrderedBgm(oldIds, index, newIds, { paused = false, singing = false, pendingPlay = null } = {}) {
  const f = fixture();
  f.ctx.tracks = oldIds.map(id => ({ id }));
  f.ctx.currentIndex = index;
  if (paused || singing || pendingPlay) f.ctx.localPlaying = false;
  if (pendingPlay) {
    f.ctx.pendingPlay = pendingPlay;
    f.ctx.enabled = true;
    f.ctx.manualPause = false;
    f.ctx.songIsPlaying = false;
    f.ctx.audioEl = { pause() { f.calls.push('pending-pause'); } };
  }
  f.refresh({ ok: true, tracks: newIds.map(id => ({ id })) });
  return f;
}

test('removing the playing BGM song continues with the first surviving successor', () => {
  const old = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(updateOrderedBgm(old, 1, ['a', 'c', 'd', 'e']).calls, [[1, true]]);
  assert.deepEqual(updateOrderedBgm(old, 1, ['a', 'd', 'e']).calls, [[1, true]]);
  assert.deepEqual(updateOrderedBgm(old, 1, ['e', 'a', 'd', 'c']).calls, [[3, true]]);
});

test('BGM removal wraps to the current first song only when no previous successor remains', () => {
  const old = ['a', 'b', 'c', 'd'];
  assert.deepEqual(updateOrderedBgm(old, 3, ['a', 'b', 'c']).calls, [[0, true]]);
  assert.deepEqual(updateOrderedBgm(old, 1, ['e', 'a']).calls, [[0, true]]);
  assert.deepEqual(updateOrderedBgm(old, 1, ['d']).calls, [[0, true]]);
  assert.deepEqual(updateOrderedBgm(old, 0, []).calls, ['pause']);
});

test('reordering or removing a different BGM row does not touch playback', () => {
  const f = updateOrderedBgm(['a', 'b', 'c', 'd'], 1, ['d', 'a', 'b']);
  assert.deepEqual(f.calls, []);
  assert.equal(f.ctx.currentIndex, 2);
});

test('removing the selected BGM row while paused or yielding to a song does not start audio', () => {
  for (const options of [{ paused: true }, { singing: true }]) {
    const f = updateOrderedBgm(['a', 'b', 'c'], 1, ['a', 'c'], options);
    assert.equal(f.ctx.currentIndex, -1);
    assert.deepEqual(f.calls, []);
  }
});

test('removing a BGM song still loading keeps the existing cancel-and-resume path', () => {
  const f = updateOrderedBgm(['a', 'b', 'c'], 1, ['a', 'c'], { pendingPlay: {} });
  assert.equal(f.ctx.pendingPlay, null);
  assert.deepEqual(f.calls, ['pending-pause', [0, true]]);
});

test('BGM still pauses for an authoritative empty list and switches when a song is removed', () => {
  const empty = fixture();
  empty.refresh({ ok: true, tracks: [] });
  assert.deepEqual(empty.calls, ['pause']);
  const changed = fixture();
  changed.refresh({ ok: true, tracks: [{ id: 'next' }] });
  assert.deepEqual(changed.calls, [[0, true]]);
});

test('BGM finalization requires the requested ID in the acknowledgement, not just ok', async () => {
  const events = [];
  let options;
  let reply;
  const ctx = {
    AppShared: { queueYouTubeImport: (url, opts) => { options = opts; return Promise.resolve(); } },
    SocketClient: { sendWithCallback: (event, data, cb) => { events.push([event, Array.from(data.trackIds)]); reply = cb; } },
    requestPlaylist: () => events.push('refresh'),
    t: (key) => key,
  };
  vm.runInNewContext(src.slice(src.indexOf('  function importYouTubeUrl('), src.indexOf('  async function uploadLocalFiles(')), ctx);
  ctx.importYouTubeUrl('fixture');
  assert.equal(options.skipPlaylistInsert, true);
  const add = () => options.onLibraryImported({ id: 'track' });
  const unconfirmed = add();
  reply(null);
  await assert.rejects(unconfirmed, /bgm.importAddUnconfirmed/);
  const notAdded = add();
  reply({ ok: true, added: 0, trackIds: ['other'] });
  await assert.rejects(notAdded, /bgm.importNotAdded/);
  const existing = add();
  reply({ ok: true, added: 0, trackIds: ['track'] });
  assert.equal(await existing, 'bgm.importAdded');
  assert.deepEqual(events, [
    ['bgm:addTracks', ['track']], ['bgm:addTracks', ['track']], ['bgm:addTracks', ['track']], 'refresh',
  ]);
});

test('library-only placement stays pending until confirmed and keeps downloaded audio for retry', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-youtube-import.js'), 'utf8');
  const start = source.indexOf('  async function finishLibraryOnlyImport(');
  const end = source.indexOf('  async function drainYtImportQueue(', start);
  assert.ok(start >= 0 && end > start);
  const changes = [];
  const ctx = { activeRequestIds: new Set(['request']), updateJob: (j, patch) => { Object.assign(j, patch); changes.push(patch.status); } };
  vm.runInNewContext(source.slice(start, end), ctx);
  const track = { id: 'track', title: 'Already downloaded' };
  let reply;
  let resolved;
  const place = (value) => new Promise((resolve, reject) => { assert.equal(value, track); reply = { resolve, reject }; });
  const job = { requestId: 'request', onLibraryImported: place, resolve: value => { resolved = value; } };
  const pending = ctx.finishLibraryOnlyImport(job, track);
  assert.equal(job.status, 'placing');
  assert.equal(job.libraryImportedTrack, track);
  assert.equal(ctx.activeRequestIds.has('request'), false);
  assert.equal(resolved, undefined);
  reply.reject(new Error('Unconfirmed'));
  await assert.rejects(pending, /Unconfirmed/);
  assert.equal(job.libraryImportedTrack, track);
  const retry = ctx.finishLibraryOnlyImport(job, job.libraryImportedTrack);
  reply.resolve('bgm.importAdded');
  await retry;
  assert.deepEqual(changes, ['placing', 'placing', 'completed']);
  assert.equal(job.completedPlacement, 'bgm.importAdded');
  assert.equal(job.libraryImportedTrack, null);
  assert.equal(resolved, track);
});

function withPendingMedia(controls) {
  const events = new Map(), actions = new Map(), statuses = [], attempts = [];
  const audio = {
    src: '', style: {}, pauses: 0, ended: false,
    addEventListener(name, callback) {
      if (name === 'ended') this.end = () => { this.ended = true; callback(); };
      if (name === 'error') this.onError = callback;
    },
    play() {
      this.ended = false;
      return new Promise((resolve, reject) => attempts.push({ src: this.src, resolve, reject }));
    },
    pause() { this.pauses++; },
  };
  const window = {};
  const button = { addEventListener(name, cb) { actions.set(name, cb); } };
  const ctx = {
    window, SharedUtils: { escapeHtml: String },
    document: {
      readyState: 'complete',
      addEventListener() {},
      getElementById(id) {
        return id === 'bgm-transport-play' ? button : null;
      },
      createElement() { return audio; },
      body: { appendChild() {} },
    },
    SocketClient: {
      on(name, cb) { events.set(name, cb); },
      send(name, value) { if (name === 'bgm:status') statuses.push(value.playing); },
      sendWithCallback() {},
    },
    clearTimeout, setTimeout,
  };
  window.addEventListener = () => {};
  if (controls) {
    window.I18n = require('../public/js/i18n');
    ctx.SharedUtils = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8'), { window });
    ctx.AppShared = { showToast: (message, type) => controls.notices.push({ message, type }) };
    const get = ctx.document.getElementById;
    const next = { addEventListener(_, cb) { controls.next = cb; } };
    ctx.document.getElementById = id => id === 'bgm-transport-next' ? next : get(id);
  }
  vm.runInNewContext(src, ctx);
  events.get('bgm:settings:update')({ enabled: true });
  const receive = (tracks, ok = true) => events.get('bgm:playlist')({ ok, tracks });
  receive([{ id: 'a', filename: 'a.wav' }]);
  actions.get('click')();
  return { window, button, audio, attempts, receive, statuses, play: actions.get('click') };
}

test('BGM cancels a pending start when the last playable track is removed', async () => {
  const f = withPendingMedia();
  f.receive([]);
  assert.equal(f.audio.pauses, 1);
  f.attempts[0].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, []);
  f.receive([{ id: 'b', filename: 'b.wav' }]);
  assert.equal(f.attempts.length, 1, 'refilling an empty list must not restart audio');
  f.play();
  assert.equal(f.attempts[1].src, '/audio/b.wav');
  f.attempts[1].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, [true]);
});

test('only a failed automatic BGM handoff clears its own status and logs a safe error', async () => {
  for (const scenario of ['current', 'removed', 'manual', 'paused', 'superseded', 'stale', 'aborted']) {
    const controls = { notices: [] }, f = withPendingMedia(controls);
    const { notices } = controls;
    f.receive([{ id: 'a', filename: 'a.wav' }, { id: 'b', filename: 'b.wav' }]);
    f.attempts[0].resolve();
    await Promise.resolve();
    if (scenario === 'manual') controls.next();
    else if (scenario === 'removed') f.receive([{ id: 'b', filename: 'b.wav' }]);
    else f.audio.end();
    assert.equal(f.attempts[1].src, '/audio/b.wav');
    assert.deepEqual(f.statuses, [true], 'no status flicker between tracks');
    if (scenario === 'paused') f.play();
    if (scenario === 'superseded') f.receive([{ id: 'a', filename: 'a.wav' }]);
    f.audio.paused = true;
    f.audio.currentSrc = scenario === 'stale' ? '/audio/a.wav' : f.audio.src;
    f.audio.error = { code: scenario === 'aborted' ? 1 : 4, message: 'private filename' };
    f.attempts[1].reject(new Error('private URL'));
    await new Promise(resolve => setImmediate(resolve));
    f.audio.onError?.(); // a rejected start can also emit a media error
    const automaticFailure = scenario === 'current' || scenario === 'removed';
    assert.deepEqual(f.statuses, automaticFailure || scenario === 'paused' ? [true, false] : [true], scenario);
    if (!automaticFailure) {
      assert.deepEqual(notices, [], scenario);
      continue;
    }
    assert.equal(notices.length, 1);
    assert.equal(notices[0].type, 'error');
    assert.match(notices[0].message, /BGM.*AUDIO_SOURCE_UNUSABLE.*下一首/);
    assert.doesNotMatch(notices[0].message, /private/);
  }
});

test('BGM replaces a removed pending track and never lets the old result affect its replacement', async () => {
  const f = withPendingMedia();
  f.receive([{ id: 'b', filename: 'b.wav' }]);
  assert.equal(f.attempts[1]?.src, '/audio/b.wav');
  f.attempts[0].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, []);
  f.attempts[1].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, [true]);
});

test('BGM keeps a pending start during failed refresh or a reorder that still includes it', async () => {
  const f = withPendingMedia();
  f.receive([], false);
  f.receive([{ id: 'b', filename: 'b.wav' }, { id: 'a', filename: 'a.wav' }]);
  assert.equal(f.audio.pauses, 0);
  assert.equal(f.attempts.length, 1);
  f.attempts[0].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, [true]);
});

function liveTransport(f, soundTouch) {
  const playback = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
  const audioPlayer = new EventTarget();
  const ctx = {
    window: f.window, dom: { btnPlay: { setAttribute() {} } }, stActive: () => soundTouch,
    isPlaying: false, pendingAutoplay: false, handlePlaybackEnded() {},
    nativeMixerIntent: null, audioPlayer,
  };
  const a = playback.indexOf('  function updatePlayButton(');
  const b = playback.indexOf("  audioPlayer.addEventListener('ended', handlePlaybackEnded);");
  vm.runInNewContext(playback.slice(a, playback.indexOf('  // 迷你播放器', a)) +
    playback.slice(b, playback.indexOf('  // Phase 5:', b)), ctx);
  return { update(playing) { ctx.isPlaying = playing; ctx.updatePlayButton(); }, audioPlayer };
}

test('direct live start makes BGM yield; standby unlocks without starting BGM or releasing player mode', async () => {
  const f = withPendingMedia();
  const live = liveTransport(f, true);
  f.attempts[0].resolve();
  await Promise.resolve();
  live.update(false);
  assert.deepEqual(f.statuses, [true]);
  live.update(true);
  live.update(true);
  assert.deepEqual(f.statuses, [true, false]);
  assert.equal(f.button.disabled, true);
  f.play();
  assert.equal(f.attempts.length, 1);
  f.window.PlayerMode = { isActive: () => true };
  live.update(false);
  assert.equal(f.button.disabled, true);
  f.window.PlayerMode = null;
  live.update(false);
  assert.equal(f.button.disabled, false);
  assert.equal(f.attempts.length, 1);
});

test('native autoplay only holds the pending BGM when the audio is playing', async () => {
  const f = withPendingMedia();
  const live = liveTransport(f, false);
  live.update(true);
  assert.equal(f.button.disabled, false);
  live.audioPlayer.dispatchEvent(new Event('playing'));
  f.attempts[0].resolve();
  await Promise.resolve();
  assert.equal(f.button.disabled, true);
  assert.equal(f.audio.pauses, 1);
  assert.deepEqual(f.statuses, []);
});

function initialDuckGain({ alertActive, mode = 'duck', percent = 25 }) {
  const gainNodes = [];
  const context = {
    window: {
      AudioContext: class {
        createMediaElementSource() { return { connect() {} }; }
        createGain() {
          const node = { gain: { value: 1 }, connect() {} };
          gainNodes.push(node);
          return node;
        }
      },
    },
    audioEl: {}, alertActive, alertTiming: { bgm: mode, bgmDuck: percent }, volume: 70,
  };
  const start = src.indexOf('  let actx = null');
  const end = src.indexOf('  const FADE_SECONDS', start);
  vm.runInNewContext(src.slice(start, end) + '\nensureAudioGraph();\nensureAudioGraph();', context);
  assert.equal(gainNodes.length, 4, 'the existing BGM graph is reused');
  return gainNodes.map((node) => node.gain.value);
}

test('first BGM start during a viewer show starts at the configured duck level', () => {
  assert.deepEqual(initialDuckGain({ alertActive: 'donation-1' }), [1, 0.7, 0, 0.25]);
  assert.deepEqual(initialDuckGain({ alertActive: 'raid-2', percent: 0 }), [1, 0.7, 0, 0]);
});

test('initial BGM gain stays normal with no active show or without ducking', () => {
  assert.equal(initialDuckGain({ alertActive: '' })[3], 1);
  assert.equal(initialDuckGain({ alertActive: 'gift-3', mode: 'none' })[3], 1);
  assert.equal(initialDuckGain({ alertActive: 'gift-4', mode: 'pause' })[3], 1);
});

test('BGM follows normalization without restarting, replacing the loaded measurement or changing other gains', () => {
  const gain = {
    value: 1, ramps: [],
    cancelScheduledValues() { this.ramps.length = 0; },
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v, t) { this.ramps.push([v, t]); this.value = v; },
  };
  let toggle;
  const LoudnessGain = require('../public/js/loudness-gain');
  const ctx = {
    LoudnessGain, window: { LoudnessGain, AudioProcessor: { isNormalizationEnabled: () => false } },
    el: id => id === 'normalization-toggle' ? { addEventListener(name, cb) { toggle = checked => cb({ target: { checked } }); } } : null,
    ensureAudioGraph() { ctx.trackGainNode = { gain }; },
    actx: { currentTime: 2 }, trackGainNode: null, localPlaying: true,
    manualTogglePlay() {}, manualNext() {},
  };
  vm.runInNewContext(src.slice(src.indexOf('  let loadedLufs'), src.indexOf('  function applyVolume('))
    + src.slice(src.indexOf('  function wireUi()'), src.indexOf("  SocketClient.on('bgm:settings:update'")), ctx);
  ctx.wireUi();
  toggle(true);
  assert.equal(ctx.trackGainNode, null, 'no BGM graph created just for toggling');
  const track = { loudnessLufs: -20 };
  ctx.applyTrackLoudness(track);
  assert.equal(gain.value, 1, 'off on first load');
  track.loudnessLufs = -9;
  toggle(true);
  assert.deepEqual(gain.ramps, [[LoudnessGain.dbToLinear(6), 2.02]]);
  toggle(false);
  assert.deepEqual(gain.ramps, [[1, 2.02]]);
  ctx.window.AudioProcessor.isNormalizationEnabled = () => true;
  ctx.applyTrackLoudness(track);
  assert.deepEqual(gain.ramps, []);
  assert.equal(gain.value, LoudnessGain.dbToLinear(-5));
  ctx.applyTrackLoudness({ loudnessLufs: null });
  assert.equal(gain.value, 1);
});

test('a BGM source that fails after playback starts reports stopped once and Next can recover', async () => {
  const controls = { notices: [] }, f = withPendingMedia(controls);
  f.receive([{ id: 'a', filename: 'a.wav' }, { id: 'b', filename: 'b.wav' }]);
  f.attempts[0].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, [true]);
  Object.assign(f.audio, { paused: true, currentSrc: f.audio.src, error: { code: 2, message: 'private path' } });
  f.audio.onError?.();
  f.audio.onError?.();
  assert.deepEqual(f.statuses, [true, false]);
  assert.equal(f.attempts.length, 1);
  assert.equal(controls.notices.length, 1);
  assert.equal(controls.notices[0].type, 'error');
  assert.match(controls.notices[0].message, /AUDIO_FETCH_FAILED.*下一首/);
  assert.doesNotMatch(controls.notices[0].message, /private/);
  controls.next();
  assert.equal(f.attempts[1].src, '/audio/b.wav');
  f.attempts[1].resolve();
  await Promise.resolve();
  assert.deepEqual(f.statuses, [true, false, true]);
  Object.assign(f.audio, { currentSrc: f.audio.src, error: { code: 3 } });
  f.audio.onError?.();
  assert.deepEqual(f.statuses, [true, false, true, false]);
  assert.match(controls.notices[1].message, /AUDIO_DECODE_FAILED/);
});

test('BGM media errors ignore paused, cleared, superseded, still playing and aborted sources', async () => {
  for (const scenario of ['pause', 'clear', 'next pending', 'stale', 'playing', 'abort']) {
    const controls = { notices: [] }, f = withPendingMedia(controls);
    f.attempts[0].resolve();
    await Promise.resolve();
    if (scenario === 'pause') f.play();
    if (scenario === 'clear') f.receive([]);
    if (scenario === 'next pending') controls.next(); // one-track loop reuses the same URL
    f.audio.currentSrc = scenario === 'stale' ? '/audio/old.wav' : f.audio.src;
    f.audio.paused = scenario !== 'playing';
    f.audio.error = { code: scenario === 'abort' ? 1 : 2 };
    f.audio.onError?.();
    assert.deepEqual(f.statuses, ['pause', 'clear'].includes(scenario) ? [true, false] : [true], scenario);
    assert.deepEqual(controls.notices, [], scenario);
  }
});
