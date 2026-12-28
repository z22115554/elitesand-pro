'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const read = (name) => readFileSync(join(__dirname, '../public/js', name), 'utf8');
const playback = read('app-playback.js').replace(/\r\n/g, '\n');
const noop = () => {};
const plain = (value) => JSON.parse(JSON.stringify(value));

function excerpt(source, start, stop) {
  const from = source.indexOf(start);
  const to = source.indexOf(stop, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}

function randomFor(seed) {
  return (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * limit);
  };
}

function simulatedAudioNode() {
  const downstream = new Set();
  return {
    gain: { value: 0 }, delayTime: { value: 0 }, downstream,
    connect: (node) => downstream.add(node),
    disconnect: (node) => node ? downstream.delete(node) : downstream.clear(),
  };
}

function volumeFixture({ wired, beforeMute, vocalPercent, hasMonitor }) {
  const sliderHandlers = {};
  const slider = {
    addEventListener: (event, fn) => { sliderHandlers[event] = fn; },
    dispatchEvent: (event) => sliderHandlers[event.type](),
  };
  const stCtx = { destination: simulatedAudioNode(), createGain: simulatedAudioNode, createDelay: simulatedAudioNode };
  const dualHeadphoneDelay = hasMonitor ? simulatedAudioNode() : null;
  const dualStreamDelay = simulatedAudioNode();
  const tap = simulatedAudioNode();
  let engineOutput;
  const writes = [];
  const box = {
    dom: { volumeSlider: slider },
    Event, document: {}, audioPlayer: {}, desktopRouting: false, audioProcessorReady: false,
    AudioProcessor: { setVolume: (volume, { remember }) => { writes.push([volume, remember]); } },
    stCtx, stGain: simulatedAudioNode(), vocalsSTEngine: null, practiceVocalTaps: new Set([tap]),
    vocalsGain: null, vocalsMasterGain: null, vocalsDelay: null, vocalsTap: null,
    vocalsVolume: vocalPercent / 100, separationCompLatencySec: 0.006,
    dualRoutingWired: wired, dualHeadphoneDelay, dualStreamDelay, transientVolumeChange: false,
    rememberTrackVolume: () => false, perSongVolume: false, updateRangeFill: noop, updateVolumeIconLevel: noop,
    endChristmasVolume: noop, stInitChain: noop, window: { createSoundTouchEngine: (options) => ({
      attach(context, node) { assert.equal(context, stCtx); assert.equal(options.preserveFormants, true); engineOutput = node; },
    }) },
  };
  const make = runInNewContext([
    excerpt(playback, '  function ensureVocalsChain()', '  function retireVocalsChain()'),
    excerpt(playback, '  function setVolumeTransient(', '  function renderTrackVolumeMemory('),
    excerpt(playback, '  if (dom.volumeSlider) {\n    // 初始化', '  if (dom.normalizationToggle)'),
    '({ ensureVocalsChain, toggleMute, setVolumePercent })',
  ].join('\n'), box);
  if (beforeMute) make.toggleMute();
  make.ensureVocalsChain();
  return { ...make, box, engineOutput, tap, slider, writes };
}

test('new vocal routing follows the already-open monitor and keeps an independent gain across mute and slider actions', () => {
  const choose = randomFor(0xd2af50ac);
  for (let run = 0; run < 96; run += 1) {
    const wired = choose(2) === 0;
    const hasMonitor = choose(2) === 0;
    const beforeMute = choose(2) === 0;
    const vocalPercent = choose(151);
    const { box, engineOutput, tap, slider, setVolumePercent, toggleMute, ensureVocalsChain, writes } =
      volumeFixture({ wired, beforeMute, vocalPercent, hasMonitor });
    const { vocalsGain, vocalsMasterGain, vocalsDelay, dualHeadphoneDelay, stCtx } = box;
    assert.deepEqual([...engineOutput.downstream], [vocalsGain, tap]);
    assert.deepEqual([...vocalsGain.downstream], [vocalsMasterGain]);
    assert.deepEqual([...vocalsMasterGain.downstream], [vocalsDelay]);
    assert.deepEqual([...vocalsDelay.downstream], [wired && hasMonitor ? dualHeadphoneDelay : stCtx.destination]);
    assert.equal(vocalsDelay.delayTime.value, 0.006);
    assert.equal(vocalsMasterGain.gain.value, beforeMute ? 0 : 1);
    assert.equal(vocalsGain.gain.value, vocalPercent / 100);
    ensureVocalsChain();
    assert.equal(box.vocalsDelay, vocalsDelay, 'a second attach cannot create a duplicate output path');

    let last = beforeMute ? 0 : 70;
    let restore = beforeMute ? 70 : null;
    for (let step = 0; step < 24; step += 1) {
      const manual = choose(3) !== 0;
      if (!manual) {
        toggleMute();
        if (restore === null) { restore = last; last = 0; }
        else { last = restore; restore = null; }
      } else {
        last = choose(3) === 0 ? 0 : choose(101);
        restore = null;
        setVolumePercent(last);
      }
      assert.equal(Number(slider.value), last);
      assert.equal(box.stGain.gain.value, last / 100);
      assert.deepEqual(writes.at(-1), [last / 100, manual]);
      assert.equal(vocalsGain.gain.value, vocalPercent / 100);
      assert.equal(vocalsMasterGain.gain.value, restore === null ? 1 : 0);
    }
  }
});

test('completed stems reload only their active song and preserve its play position and pause state', () => {
  const choose = randomFor(0x33b5fa90);
  const production = [
    excerpt(playback, '  function trackSupportsSeparation(', '  function ensureVocalsChain('),
    excerpt(playback, '  let sepReloadTimer =', '  if (dom.separationVocalsVolume)'),
  ].join('\n');
  for (let run = 0; run < 80; run += 1) {
    const events = new Map(), timers = new Map(), reloads = [];
    let id = 0;
    const first = { id: 'a', title: 'First', separationStatus: 'processing' };
    const second = { id: 'b', title: 'Second', separationStatus: 'done', vocalsFile: 'v-b', instrumentalFile: 'i-b' };
    const state = { currentTrackIndex: 0, playlist: [first, second] };
    const context = {
      state, isPlaying: choose(2) === 0, lastPlayTimeMs: 1 + choose(200000), separationActive: false,
      SocketClient: { on: (event, fn) => events.set(event, fn) }, AppShared: { showToast: noop },
      playTrack: (...args) => reloads.push(plain(args)),
      setTimeout(fn, ms) { assert.equal(ms, 400); timers.set(++id, fn); return id; },
      clearTimeout: (key) => timers.delete(key),
    };
    runInNewContext(production, context);
    const progress = events.get('separation:progress');
    progress({ stage: 'done', trackId: 'b' });
    assert.equal(timers.size, 0);
    progress({ stage: 'done', trackId: 'a' });
    assert.equal(timers.size, 1);
    const steps = choose(9);
    for (let i = 0; i < steps; i += 1) {
      const [next] = timers.values();
      next();
      assert.equal(timers.size, 1);
      assert.equal(reloads.length, 0);
    }
    first.separationStatus = 'done';
    first.vocalsFile = 'v-a'; first.instrumentalFile = 'i-a';
    if (run % 3 === 1) state.currentTrackIndex = 1;
    if (run % 3 === 2) context.separationActive = true;
    const [next] = timers.values();
    next();
    assert.equal(timers.size, 0);
    assert.deepEqual(reloads, run % 3 === 0 ? [[0, context.isPlaying, { notifyServer: false, startTime: context.lastPlayTimeMs / 1000 }]] : []);
  }
});

test('native media error codes and play rejections remain distinct and do not echo raw diagnostics', () => {
  const choose = randomFor(0xb09b32c2);
  const scope = { window: { I18n: { translate: (label) => 'translated:' + label } } };
  runInNewContext(read('shared-utils.js'), scope);
  const { getAudioErrorMessage } = scope.window.SharedUtils;
  const media = ['AUDIO_LOAD_ABORTED', 'AUDIO_FETCH_FAILED', 'AUDIO_DECODE_FAILED', 'AUDIO_SOURCE_UNUSABLE'];
  const play = { NotAllowedError: 'AUDIO_PLAY_BLOCKED', NotSupportedError: 'AUDIO_SOURCE_UNUSABLE', AbortError: 'AUDIO_PLAY_ABORTED' };
  const names = [...Object.keys(play), 'TypeError', 'UnknownError'];
  for (let run = 0; run < 128; run += 1) {
    const code = choose(6);
    const name = names[choose(names.length)];
    const raw = 'raw-detail-' + choose(100000);
    for (const stage of ['media', 'play', 'unknown']) {
      const error = { code, name, message: raw };
      const expected = (stage === 'media' ? media[code - 1] : stage === 'play' ? play[name] : null) || 'AUDIO_PLAY_FAILED';
      const displayed = getAudioErrorMessage(error, stage);
      assert.ok(displayed.startsWith('translated:'));
      assert.ok(displayed.endsWith('[' + expected + ']'));
      assert.ok(!displayed.includes(raw));
    }
  }
});

function dualRouteFixture(mode = 'ok') {
  const calls = [];
  const monitor = {
    sinkId: '', state: 'suspended',
    async resume() { this.state = 'running'; },
    async setSinkId(id) {
      calls.push(['monitor', id]);
      if (mode === 'monitor-connect') throw Error('unavailable');
      this.sinkId = id;
    },
  };
  const program = {
    sinkId: '', paused: true,
    async setSinkId(id) {
      calls.push(['program', id]);
      if (mode === 'program-connect') throw Error('unavailable');
      this.sinkId = id;
    },
    async play() { calls.push(['start program']); this.paused = false; },
    pause() { this.paused = true; },
  };
  const box = {
    dualAudioModeEnabled: true, desktopRouting: true, stCtx: monitor, dualStreamAudioEl: program,
    dualHeadphoneDeviceId: 'headphone', dualStreamDeviceId: 'stream',
    dualSinkAppliedKey: '', dualSinkPendingKey: '', dualSinkGeneration: 0,
    routeFailure: null, outputFault: null, dualSinkApplyChain: Promise.resolve(), dualSinkReadyPromise: null,
    navigator: { mediaDevices: { enumerateDevices: async () => [
      ...(mode !== 'monitor-missing' ? [{ kind: 'audiooutput', deviceId: box.dualHeadphoneDeviceId }] : []),
      ...(mode !== 'program-missing' ? [{ kind: 'audiooutput', deviceId: box.dualStreamDeviceId }] : []),
    ] } },
    rememberAudioOutputLabels: noop, ensureDualAudioRouting: noop, wireDualRouting: noop,
    notifyPracticePlayback: () => confirmed.push([monitor.sinkId,program.sinkId]),
    currentSinksMatch: () => monitor.sinkId === box.dualHeadphoneDeviceId && program.sinkId === box.dualStreamDeviceId,
  };
  const confirmed = [];
  const ready = runInNewContext(excerpt(playback, '  function dualSinkKey(', '  /** 切換 stGain/')
    + '\nensureDualAudioReady', box);
  return { box, calls, program, monitor, ready, confirmed };
}

test('dual output readiness shares warm work, never starts an unavailable route, and retains the latest device selection', async () => {
  const choose = randomFor(0x107396a1);
  const modes = ['ok', 'monitor-missing', 'program-missing', 'monitor-connect', 'program-connect', 'same'];
  for (let run = 0; run < 72; run += 1) {
    const mode = modes[run % modes.length];
    const f = dualRouteFixture(mode);
    f.box.dualHeadphoneDeviceId = 'headphones-' + choose(100000);
    f.box.dualStreamDeviceId = mode === 'same' ? f.box.dualHeadphoneDeviceId : 'program-' + choose(100000);
    const priming = f.ready();
    assert.equal(f.ready(), priming, 'pending request is reused for the same sink pair');
    assert.equal(await priming, mode === 'ok');
    if (mode === 'ok') {
      assert.deepEqual(f.calls, [['monitor', f.box.dualHeadphoneDeviceId], ['program', f.box.dualStreamDeviceId], ['start program']]);
      assert.equal(await f.ready(), true);
      assert.equal(f.calls.length, 3, 'the warmed pair is retained for playback');
      assert.equal(f.box.routeFailure, null);
      assert.deepEqual(f.confirmed,[[f.box.dualHeadphoneDeviceId,f.box.dualStreamDeviceId]]);
    } else {
      const [role, code = 'same'] = mode.split('-');
      assert.deepEqual(plain(f.box.routeFailure), {
        code, role: role === 'program' ? 'program' : 'monitor',
      });
      assert.equal(f.program.paused, true);
      assert.equal(f.box.dualSinkAppliedKey, '');
      assert.ok(!f.calls.some(([call]) => call === 'start program'));
      assert.deepEqual(f.confirmed,[]);
    }
  }

  for (let run = 0; run < 24; run += 1) {
    const f = dualRouteFixture();
    let enter;
    let finish;
    const inFlight = new Promise((resolve) => { enter = resolve; });
    const oldSetter = f.monitor.setSinkId;
    f.monitor.setSinkId = async function (id) {
      if (id === 'headphone') await new Promise((resolve) => { finish = resolve; enter(); });
      return oldSetter.call(this, id);
    };
    const old = f.ready();
    await inFlight;
    f.box.dualHeadphoneDeviceId = 'replacement-' + choose(100000);
    f.box.dualStreamDeviceId = 'replacement-program-' + choose(100000);
    const replacement = f.ready();
    finish();
    assert.equal(await old, false);
    assert.equal(await replacement, true);
    assert.equal(f.monitor.sinkId, f.box.dualHeadphoneDeviceId);
    assert.equal(f.program.sinkId, f.box.dualStreamDeviceId);
    assert.deepEqual(f.calls.filter(([kind]) => kind === 'program'), [['program', f.box.dualStreamDeviceId]]);
    assert.equal(f.calls.filter(([kind]) => kind === 'start program').length, 1);
    assert.deepEqual(f.confirmed,[[f.box.dualHeadphoneDeviceId,f.box.dualStreamDeviceId]]);
  }
});

const flushPromises = () => new Promise(setImmediate);

test('a locally activated play wakes a pending standby load without starting another decode', async () => {
  const source = excerpt(playback, '  let stLoadToken =', '  // 快速切歌時，拖曳/timeupdate');
  const files = [], activations = [], warnings = [];
  let wake;
  const suspended = new Promise(resolve => { wake = resolve; });
  const userActivation = { isActive: false };
  const scope = {
    useSoundTouch: true, stReady: false, loadedTrackEntryId: 'row-A', practiceSourceEntryId: null,
    stInitChain: () => true, applyStLoudnessGain: noop, notifyPracticePlayback: noop,
    navigator: { userActivation }, console: { warn: (...args) => warnings.push(args) },
    SoundTouchEngine: { async load(url) { files.push(url); return true; } },
    stCtx: { state: 'suspended', resume() {
      activations.push(userActivation.isActive);
      if (activations.length === 1) return suspended;
      this.state = 'running';
      wake();
      return Promise.resolve();
    } },
  };
  const load = runInNewContext(source + '\nstLoadCurrent', scope);
  const opening = load('restored song.wav', 0);
  const noGesture = load('restored song.wav', undefined, { localPlay: true });
  userActivation.isActive = true;
  const remote = load('restored song.wav', undefined, { localPlay: false });
  assert.deepEqual(activations, [false]);
  assert.deepEqual(files, []);
  const click = load('restored song.wav', undefined, { localPlay: true });
  assert.deepEqual(activations, [false, true]);
  assert.deepEqual(await Promise.all([opening, noGesture, remote, click]), ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(files, ['/audio/restored%20song.wav']);
  assert.equal(scope.practiceSourceEntryId, 'row-A');
  assert.equal(scope.stReady, true);
  assert.deepEqual(warnings, []);
});

test('only local play gestures cross the mini player and hotkey click proxies', () => {
  const targets = [], shared = {};
  const button = () => ({
    addEventListener(_, listener) { this.press = listener; },
    click() { if (!this.disabled) this.press({ isTrusted: false }); },
  });
  const dom = { btnPlay: button(), miniBtnPlay: button() };
  const setup = excerpt(playback, '  if (dom.miniBtnPlay) dom.miniBtnPlay.addEventListener', '  // 遙控器/Stream Deck');
  runInNewContext(setup + '\nrequestPlayback = record;', {
    dom, AppShared: shared, isPlaying: false, pendingAutoplay: false,
    record: (play, { localPlay = false } = {}) => targets.push([play, localPlay]),
  });
  let keydown, globalShortcut;
  const Hotkeys = require('../public/js/hotkeys');
  runInNewContext(read('app-hotkeys.js'), {
    window: {
      Hotkeys, AppShared: { ...shared, dom }, addEventListener: noop,
      ElitesandShell: { hotkeys: {
        get: async () => ({ config: Hotkeys.defaults() }),
        onTrigger(fn) { globalShortcut = fn; },
      } },
    },
    document: {
      addEventListener(type, fn) { if (type === 'keydown') keydown = fn; },
      querySelectorAll: () => [], getElementById: () => null,
    },
  });
  const key = { code: 'Space', isTrusted: true, preventDefault: noop, stopPropagation: noop };
  dom.btnPlay.press({ isTrusted: true });
  dom.miniBtnPlay.press({ isTrusted: true });
  keydown(key);
  keydown({ ...key, target: { tagName: 'INPUT' } });
  keydown({ ...key, repeat: true });
  keydown({ ...key, isTrusted: false });
  globalShortcut('play-toggle');
  dom.btnPlay.disabled = true;
  dom.miniBtnPlay.press({ isTrusted: true });
  dom.btnPlay.disabled = false;
  dom.btnPlay.click();
  assert.deepEqual(targets, [[true, true], [true, true], [true, true], [true, false], [true, false], [true, false]]);
});

test('a stale decoder completion cannot change the newer SoundTouch clock, readiness or seek', async () => {
  const choose = randomFor(0x032beb14);
  const source = excerpt(playback, '  let stLoadToken =', '  // 快速切歌時，拖曳/timeupdate');
  for (let run = 0; run < 48; run += 1) {
    const decoder = new Map(), seeks = [], notices = [];
    const scope = {
      stReady: false, useSoundTouch: true, stCtx: { state: 'running' },
      stInitChain: () => true, applyStLoudnessGain: noop,
      SoundTouchEngine: {
        load: (name) => new Promise((resolve) => decoder.set(name, resolve)),
        seek: (target) => seeks.push(target),
      },
      loadedTrackEntryId: 'old', practiceSourceEntryId: null,
      notifyPracticePlayback() { notices.push(scope.practiceSourceEntryId); },
    };
    const { load, setTarget } = runInNewContext(source + '\n({ load: stLoadCurrent, setTarget: (time) => { stDesiredStartTime = time; } })', scope);
    const old = load('old file.m4a');
    const oldMatch = decoder.get('/audio/old%20file.m4a');
    scope.loadedTrackEntryId = 'current';
    const target = 1 + choose(240000) / 1000;
    setTarget(target);
    const current = load('new file.m4a');
    const newMatch = decoder.get('/audio/new%20file.m4a');
    const currentOkay = choose(3) > 0;
    const olderFirst = choose(2) > 0;
    if (olderFirst) {
      oldMatch(choose(2) > 0);
      assert.equal(await old, 'stale');
      assert.deepEqual(notices, []);
      assert.deepEqual(seeks, []);
      newMatch(currentOkay);
      assert.equal(await current, 'ok');
    } else {
      newMatch(currentOkay);
      assert.equal(await current, 'ok');
      oldMatch(choose(2) > 0);
      assert.equal(await old, 'stale');
    }
    assert.equal(scope.stReady, currentOkay);
    assert.deepEqual(notices, [currentOkay ? 'current' : null]);
    assert.deepEqual(seeks, currentOkay ? [target] : []);
  }
});

test('only the current download may update, release or report failure for a playback item', async () => {
  const choose = randomFor(0x612f2c85);
  const source = excerpt(read('player-mode.js'), '  function ensureDownload(', '  // ═');
  for (let run = 0; run < 30; run += 1) {
    const jobs = new Map(), active = new Map(), requests = [], errors = [];
    const scope = {
      jobs, AbortController, renderStatuses: noop, t: (key) => key,
      send: (event, data) => errors.push([event, plain(data)]),
      window: { AppShared: { queueYouTubeImport: (_url, options) => new Promise((resolve, reject) => {
        requests.push({ options, resolve, reject });
      }) } },
    };
    const { start, keep } = runInNewContext(source + '\n({ start: ensureDownload, keep: cancelJobs })', scope);
    for (let step = 0; step < 48; step += 1) {
      const action = choose(5);
      const key = 'song-' + choose(4);
      if (action === 0 || action === 1) {
        const length = requests.length;
        start({ key, title: key, url: '/test/' + key });
        if (active.has(key)) assert.equal(requests.length, length);
        else {
          assert.equal(requests.length, length + 1);
          active.set(key, { request: requests.at(-1), percent: 0 });
        }
      } else if (action === 2) {
        const retained = new Set([key, 'song-' + choose(4)]);
        keep(retained);
        for (const [id, owner] of active) {
          if (retained.has(id)) continue;
          assert.equal(owner.request.options.signal.aborted, true);
          active.delete(id);
        }
      } else if (requests.length) {
        const at = choose(requests.length);
        const request = requests[at];
        const id = request.options.playerKey;
        const matches = active.get(id)?.request === request;
        if (action === 3) {
          const percent = choose(1001) / 10;
          request.options.onUpdate({ status: 'active', percent });
          if (matches) active.get(id).percent = Math.round(percent);
        } else {
          const failed = choose(2) > 0;
          const count = errors.length;
          requests.splice(at, 1);
          if (failed) request.reject(Error('download failure'));
          else request.resolve();
          await flushPromises();
          if (matches) active.delete(id);
          assert.equal(errors.length, count + (matches && failed ? 1 : 0));
          if (matches && failed) assert.deepEqual(errors.at(-1), ['player:failed', { key: id, reason: 'download failure' }]);
        }
      }
      assert.equal(jobs.size, active.size);
      for (const [id, owner] of active) {
        const found = jobs.get(id);
        assert.equal(found.controller.signal, owner.request.options.signal);
        assert.equal(found.percent, owner.percent);
      }
    }
    keep(new Set());
    for (const request of requests) request.resolve();
    await flushPromises();
  }
});

test('loudness backfill writes only to surfaces still pointing to the measured file', async () => {
  const filename = require.resolve('../server/services/loudness-backfill');
  const module = { exports: {} };
  const logger = { info: noop, warn: noop };
  runInNewContext(readFileSync(filename, 'utf8'), { module, require: () => ({ createLogger: () => logger }) });
  const { createLoudnessBackfill } = module.exports;
  const choose = randomFor(0x029d60d7);
  for (let run = 0; run < 80; run += 1) {
    const initial = 'file-' + run + '.m4a';
    const replacement = 'new-' + run + '.m4a';
    const track = { id: 'same', filename: initial };
    const currentTrack = { id: 'same', filename: initial };
    const library = { filename: initial };
    const notify = [];
    let measured;
    const service = createLoudnessBackfill({
      playState: { playlist: [track], currentTrack },
      persistState: () => notify.push('persist'), broadcastState: () => notify.push('broadcast'),
      measure: (input) => new Promise((resolve) => { assert.equal(input, initial); measured = resolve; }),
      audioExists: () => true, readLibraryFilename: () => library.filename,
      updateLibraryMeta: (_id, changes) => Object.assign(library, changes), logger,
    });
    const inProgress = service.runOnce();
    const flags = run % 8;
    const surfaces = [track, currentTrack, library];
    surfaces.forEach((surface, index) => {
      if (flags & (1 << index)) Object.assign(surface, { filename: replacement, loudnessLufs: -10 - index });
    });
    const score = -18 - choose(60) / 20;
    measured(score);
    assert.deepEqual(plain(await inProgress), flags & 1 ? { measured: 0, skipped: 1 } : { measured: 1, skipped: 0 });
    surfaces.forEach((surface, index) => {
      const replaced = (flags & (1 << index)) !== 0;
      assert.equal(surface.loudnessLufs, replaced ? -10 - index : (flags & 1) ? undefined : score);
    });
    assert.deepEqual(notify, flags & 1 ? [] : ['persist', 'broadcast']);
  }
});

test('a dual-audio fallback requires confirmation and stays tied to the affected playlist row', () => {
  const choose = randomFor(0xecee98b4);
  const fallback = excerpt(playback, '  const currentEntryUsesSingleOutput =', "  document.addEventListener('i18n:changed', renderOutputIssue)");
  const rendering = excerpt(playback, '  function renderOutputIssue()', '  function reportOutputFault(');
  const owningRow = excerpt(playback, '    if (options.singleOutput && outputFault', '    const playSingle =');
  for (let run = 0; run < 84; run += 1) {
    const codes = ['missing', 'connect', 'same', 'removed', 'decode', 'unsupported'];
    const roles = [null, 'monitor', 'program'];
    const code = codes[choose(codes.length)];
    const role = roles[choose(roles.length)];
    let click;
    const node = { addEventListener: (_event, fn) => { click = fn; } };
    const loadedTrackEntryId = 'active-row-' + choose(1000);
    const calls = [];
    const env = {
      state: { currentTrackIndex: choose(60) }, issuePanel: {}, issueMessage: {}, issueContinue: node, issueNote: {}, issueSelect: { addEventListener: noop },
      loadedTrackEntryId, singleOutputEntry: null, issueRetry: null, outputFault: { code, role },
      t: (key) => key, outputName: (roleName) => roleName, lastPlayTimeMs: choose(780000),
    };
    const { render, ownsSingleOutput, applyOptions } = runInNewContext(rendering + fallback
      + '\n({ render: renderOutputIssue, ownsSingleOutput: currentEntryUsesSingleOutput, applyOptions: options => {\n'
      + owningRow + '\nreturn currentEntryUsesSingleOutput();\n} })', env);
    env.playTrack = (index, play, options) => { calls.push([index, play, plain(options)]); assert.equal(applyOptions(options), true); };
    render();
    assert.equal(env.issueMessage.textContent, 'dualAudio.issue.' + code);
    assert.equal(env.issuePanel.hidden, false);
    assert.equal(env.issueContinue.hidden, code === 'decode');
    click();
    assert.deepEqual(calls, []);
    if (code === 'decode') {
      assert.equal(env.issueNote.hidden, true);
      continue;
    }
    assert.equal(env.issueNote.textContent, 'dualAudio.issueConsequence.' + (code === 'same' ? 'both' : role || 'both'));
    assert.equal(ownsSingleOutput(), false);
    click();
    assert.deepEqual(calls, [[env.state.currentTrackIndex, true, {
      notifyServer: false, resumeAfterIssue: true, startTime: env.lastPlayTimeMs / 1000, singleOutput: true,
    }]]);
    assert.equal(ownsSingleOutput(), true);
    env.loadedTrackEntryId = loadedTrackEntryId + '-duplicate';
    assert.equal(applyOptions({}), false);
    env.loadedTrackEntryId = loadedTrackEntryId;
    assert.equal(ownsSingleOutput(), false);
  }
});

test('stream playback routes through HTMLAudioElement srcObject and reports playback errors on desktop', async () => {
  const source = excerpt(playback, '  function ensureDualAudioRouting(', '  function dualSinkKey(');
  const choose = randomFor(0xe62173bf);
  for (let run = 0; run < 24; run += 1) {
    const stream = { id: 'fixture-stream-' + choose(100000) };
    let audioEl = null;
    const faults = [];
    class FakeAudio {
      constructor() { this.srcObject = null; this.sinkId = ''; this.paused = true; this.error = null; this.listeners = {}; audioEl = this; }
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    }
    const makeNode = () => ({ gain: { value: 1 }, connected: [], connect(dest) { this.connected.push(dest); return dest; } });
    const ctxListeners = {};
    const stCtx = {
      destination: { kind: 'destination' },
      sinkId: 'hp-1',
      createDelay: () => ({ ...makeNode(), delayTime: { value: 0 } }),
      createGain: () => makeNode(),
      createMediaStreamDestination: () => ({ stream, connected: [] }),
      addEventListener(type, fn) { (ctxListeners[type] ||= []).push(fn); },
    };
    const box = {
      Audio: FakeAudio,
      stCtx,
      desktopRouting: true,
      dualStreamDelay: null, dualHeadphoneDelay: null, dualStreamGain: null, dualHeadphoneGain: null,
      dualStreamMediaDest: null, dualStreamAudioEl: null,
      dualStreamVolume: 1, dualHeadphoneVolume: 1, dualSyncOffsetMs: 0,
      dualSinkAppliedKey: 'k', dualHeadphoneDeviceId: 'hp-1', isPlaying: true,
      stInitChain: () => true, applyDualSyncOffset: noop,
      recordDualSinkError: noop,
      reportOutputFault: (issue) => faults.push(issue),
    };
    const ensure = runInNewContext(source + '\nensureDualAudioRouting', box);
    ensure();
    assert.ok(audioEl);
    assert.equal(audioEl.srcObject, stream);
    for (const fn of audioEl.listeners.error || []) fn();
    assert.equal(faults.length, 1);
    assert.equal(faults[0].code, 'connect');
    assert.equal(faults[0].role, 'program');
  }
});

test('both stems reconcile mismatched AudioWorklet backends without changing newer load readiness', async () => {
  const choose = randomFor(0xd6e95446);
  const load = excerpt(playback, '  function loadVocalsFor(', '  // 已分離歌曲');
  for (let trial = 0; trial < 100; trial += 1) {
    const track = { vocalsFile: 'guide ' + choose(9000) + '.m4a', instrumentalFile: 'track ' + choose(9000) + '.aac' };
    const mode = trial % 5;
    const guideReady = trial % 9 !== 0;
    const masterReady = trial % 11 !== 0;
    const current = mode !== 1;
    const differentBackends = mode === 2 || mode === 4;
    const requests = [];
    const waits = new Map();
    const engine = (role, backend) => ({
      getBackend: () => backend,
      load(file, options) {
        requests.push([role, file, options?.backend ?? null]);
        return new Promise((resolve) => waits.set(role + (options ? '-retry' : '-initial'), resolve));
      },
    });
    const env = {
      stLoadToken: trial, stReady: masterReady,
      SoundTouchEngine: engine('master', 'soundtouch'),
      vocalsSTEngine: engine('guide', differentBackends ? 'signalsmith' : 'soundtouch'),
      vocalsLoadPromise: null,
    };
    const start = runInNewContext(load + '\nloadVocalsFor;', env);
    let resolveMaster;
    const master = new Promise((resolve) => { resolveMaster = resolve; });
    const ready = start(track, master);
    assert.equal(env.vocalsLoadPromise, ready);
    if (!current) env.stLoadToken += 1;
    if (choose(2)) {
      resolveMaster(masterReady ? 'ok' : 'skip');
      waits.get('guide-initial')(guideReady);
    } else {
      waits.get('guide-initial')(guideReady);
      resolveMaster(masterReady ? 'ok' : 'skip');
    }
    await flushPromises();
    const valid = current && guideReady && masterReady;
    const encodedGuide = '/audio/' + encodeURIComponent(track.vocalsFile);
    const encodedMaster = '/audio/' + encodeURIComponent(track.instrumentalFile);
    const initial = [['guide', encodedGuide, null]];
    if (!valid || !differentBackends) {
      assert.deepEqual(requests, initial);
      assert.equal(await ready, valid);
      assert.equal(env.stReady, masterReady);
      continue;
    }
    assert.equal(env.stReady, false);
    assert.deepEqual(requests, [...initial, ['master', encodedMaster, 'soundtouch'], ['guide', encodedGuide, 'soundtouch']]);
    const masterSucceeded = trial % 3 !== 0, guideSucceeded = trial % 7 !== 0;
    if (mode === 4) {
      env.stLoadToken += 1;
      env.stReady = true;
    }
    waits.get('master-retry')(masterSucceeded);
    waits.get('guide-retry')(guideSucceeded);
    assert.equal(await ready, mode === 2 && masterSucceeded && guideSucceeded);
    assert.equal(env.stReady, mode === 4 || masterSucceeded);
  }
});

test('a stale autoplay awaits either delivery order and cannot trigger SoundTouch or native fallback', async () => {
  const choose = randomFor(0x741f3c87);
  const callback = excerpt(playback, '          Promise.all([masterLoadPromise, vocalsPromise, dualReadyPromise]).then(([result, vocalsOk, outputsReady])', '        } else {\n          if (desktopRouting && wantDualAudio)');
  for (let trial = 0; trial < 114; trial += 1) {
    const outputs = [];
    const mode = trial % 6;
    const stReady = mode === 0 || mode === 2 || mode === 4;
    const current = mode !== 0 && mode !== 1;
    const desktopDual = mode === 4 || mode === 5;
    const vocals = trial % 2 === 0;
    const startTime = choose(150000) / 1000;
    const engines = (name) => ({ play: (...args) => outputs.push([name, ...args]), setPitch: noop, setTempo: noop });
    const clocks = new Map();
    const wait = (name) => new Promise((resolve) => clocks.set(name, resolve));
    const env = {
      masterLoadPromise: wait('master'), vocalsPromise: wait('vocals'), dualReadyPromise: wait('outputs'),
      loadToken: trial, stLoadToken: trial, desktopRouting: desktopDual, wantDualAudio: desktopDual, stReady,
      reportOutputFault: (fault) => outputs.push(['warning', fault?.code ?? null]), currentSinksMatch: () => true,
      wantSeparation: vocals, sepSharedFrame: () => 444, isPlaying: false, updatePlayButton: noop,
      SoundTouchEngine: engines('master'), vocalsSTEngine: engines('guide'), guardedAutoplay: false,
      currentPitchShift: 1, currentPlaybackRate: 0.9, startTime, stDesiredStartTime: startTime,
      audioPlayer: { muted: true, play: async () => { outputs.push(['native']); } },
      seekLoadedTrack: (seconds) => { outputs.push(['seek-native', seconds]); },
      audioProcessorReady: false, initAudioProcessorOnce: noop, handleAudioError: assert.fail,
    };
    const outcome = runInNewContext(callback, env);
    if (!current) env.stLoadToken += 1;
    const result = [mode === 0 ? 'stale' : stReady ? 'ok' : 'skip', vocals, mode !== 4];
    const names = ['master', 'vocals', 'outputs'];
    const first = choose(3);
    for (let i = 0; i < names.length; i += 1) {
      const index = (first + i) % names.length;
      clocks.get(names[index])(result[index]);
      if (i < names.length - 1) {
        await flushPromises();
        assert.deepEqual(outputs, []);
      }
    }
    await outcome;
    const expected = !current ? [] : mode === 4 ? [['warning', null]] : mode === 5 ? [['warning', 'decode']]
      : stReady ? [['master', startTime, vocals ? 444 : undefined], ...(vocals ? [['guide', startTime, 444]] : [])]
      : [...(startTime > 0 ? [['seek-native', startTime]] : []), ['native']];
    assert.deepEqual(outputs, expected);
    assert.equal(env.audioPlayer.muted, !expected.some(([role]) => role === 'native'));
  }
});

test('SoundTouch worklet ramps actual stereo samples to silence after pausing', () => {
  const choose = randomFor(0xd6e95446);
  const source = readFileSync(join(__dirname, '../public/vendor/soundtouch-worklet.js'), 'utf8');
  for (const sampleRate of [44100, 48000]) {
    let Processor;
    const scope = {
      sampleRate, currentFrame: 0, Float32Array, Math,
      AudioWorkletProcessor: class { constructor() { this.port = { postMessage: noop }; } },
      registerProcessor: (_id, implementation) => { Processor = implementation; },
    };
    runInNewContext(source, scope);
    for (let trial = 0; trial < 15; trial += 1) {
      const processor = new Processor();
      const send = (data) => processor.port.onmessage({ data });
      const frequency = 160 + choose(600);
      const stereo = [0.18, -0.25].map((amp) => Float32Array.from({ length: sampleRate },
        (_, i) => amp * Math.cos(i * 2 * Math.PI * frequency / sampleRate)));
      send({ type: 'load', left: stereo[0], right: stereo[1], sampleRate, duration: 1 });
      send({ type: 'play', position: 0 });
      scope.currentFrame = 0;
      const frame = () => {
        const outputs = [new Float32Array(128), new Float32Array(128)];
        processor.process([], [outputs]);
        scope.currentFrame += 128;
        return outputs;
      };
      const blocks = 12 + choose(30);
      let before;
      for (let i = 0; i < blocks; i += 1) before = frame();
      assert.ok(before.some((channel) => Math.abs(channel.at(-1)) > 0.0001));
      send({ type: 'pause' });
      const paused = frame();
      for (let ch = 0; ch < 2; ch += 1) {
        for (let i = 0; i < 64; i += 1) {
          const expected = before[ch].at(-1) * (63 - i) / 64;
          assert.ok(Math.abs(paused[ch][i] - expected) < 0.000001);
        }
        assert.ok(paused[ch].subarray(64).every((sample) => sample === 0));
      }
      assert.ok(frame().every((channel) => channel.every((sample) => sample === 0)));
    }
  }
});

test('reopened same-day logs rotate at the actual persisted byte boundary and retain the new messages', () => {
  const { execFileSync } = require('node:child_process');
  const { mkdtempSync, statSync, readdirSync, openSync, readSync, closeSync, rmSync } = require('node:fs');
  const { tmpdir } = require('node:os');
  const root = mkdtempSync(join(tmpdir(), 'elitesand-reopened-log-'));
  const logger = join(__dirname, '../server/utils/logger.js');
  const max = 50 * 1024 * 1024;
  const script = [
    'const fs = require("node:fs"); const path = require("node:path");',
    'const { createLogger, shutdown, LOG_DIR } = require(process.argv[1]);',
    'const now = new Date();',
    'const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, "0")).join("-");',
    'const base = path.join(LOG_DIR, "elitesand-pro-" + date + ".log");',
    'fs.closeSync(fs.openSync(base, "w"));',
    'fs.truncateSync(base, Number(process.argv[2]));',
    'const broken = () => { throw Object.assign(new Error("fixture pipe closed"), { code: "EPIPE" }); };',
    'console.log = broken; console.warn = broken; console.error = broken;',
    'const log = createLogger("Fixture");',
    'log.info("first-marker 指示"); log.warn("second-marker 가사"); log.error("third-marker 歌詞");',
    'shutdown().then(() => process.stdout.write(path.basename(base)));',
  ].join('\n');
  try {
    for (const headroom of [0, 64, 120, 200, 1024, 4096]) {
      const output = join(root, String(headroom));
      require('node:fs').mkdirSync(output);
      const active = execFileSync(process.execPath, ['-e', script, logger, String(max - headroom)], {
        env: { ...process.env, ELITESAND_LOGS_DIR: output },
        encoding: 'utf8', timeout: 5000,
      }).trim();
      const files = readdirSync(output);
      const before = files.filter(name => name !== active);
      assert.equal(before.length, headroom <= 200 ? 1 : 0, 'rotation for headroom ' + headroom);
      if (files.includes(active)) assert.ok(statSync(join(output, active)).size <= max);
      const tails = files.map(name => {
        const file = join(output, name);
        const size = statSync(file).size;
        const fd = openSync(file, 'r');
        const buffer = Buffer.alloc(2048);
        try { return buffer.subarray(0, readSync(fd, buffer, 0, buffer.length, Math.max(0, size - buffer.length))).toString('utf8'); }
        finally { closeSync(fd); }
      }).join('\n');
      for (const marker of ['first-marker 指示', 'second-marker 가사', 'third-marker 歌詞']) {
        assert.equal(tails.split(marker).length, 2, 'preserved exactly once for headroom ' + headroom);
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rapid rotations at the same timestamp keep the latest 30 log segments in order', async () => {
  const { mkdtempSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
  const { createRequire } = require('node:module');
  const { tmpdir } = require('node:os');
  const root = mkdtempSync(join(tmpdir(), 'elitesand-rapid-log-'));
  const loggerPath = join(__dirname, '../server/utils/logger.js');
  const loggerRequire = createRequire(loggerPath);
  const source = readFileSync(loggerPath, 'utf8').replace('50 * 1024 * 1024', '500');
  const module = { exports: {} };
  class FixedTick extends Date { static now() { return 1_789_000_000_000; } }
  const loggerOptions = {
    Buffer, Date: FixedTick, module,
    console: { log: noop, warn: noop, error: noop },
    require(name) {
      if (name === './app-paths') return { logsDir: root };
      if (name === './exit-hooks') return { onExit: noop };
      return loggerRequire(name);
    },
  };
  try {
    writeFileSync(join(root, 'other-app.log'), 'unrelated');
    runInNewContext(source, loggerOptions, { filename: loggerPath });
    const logger = module.exports.createLogger('Fixture');
    for (let index = 0; index < 96; index += 1) {
      const fill = '詞'.repeat(83 + index % 7);
      logger.info('marker-' + String(index).padStart(3, '0') + ':' + fill);
    }
    await module.exports.shutdown();
    const allFiles = readdirSync(root);
    assert.ok(allFiles.includes('other-app.log'));
    const segments = allFiles.filter(name => name.startsWith('elitesand-pro-')).sort((a, b) => a.localeCompare(b));
    assert.equal(segments.length, 30);
    const retained = segments.flatMap(name => Array.from(readFileSync(join(root, name), 'utf8').matchAll(/marker-([0-9]+):/g), match => Number(match[1])));
    const tail = Array.from({ length: 24 }, (_, index) => 72 + index);
    assert.deepEqual(retained.filter(index => index >= 72), tail);
    assert.equal(retained.includes(0), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fatal server handlers survive a throwing logger and stop it from reentering either event', () => {
  const source = readFileSync(join(__dirname, '../server/index.js'), 'utf8');
  const handler = excerpt(source, 'let handlingFatalError = false;', '// 非正常結束偵測');
  const eventNames = ['uncaughtException', 'unhandledRejection'];
  for (const outgoing of eventNames) {
    for (const nested of eventNames) {
      for (const fail of [false, true]) {
        const registered = new Map();
        const received = [];
        let nesting = false;
        runInNewContext(handler, {
          process: { on: (event, listener) => registered.set(event, listener) },
          require() { return { reportError: noop }; },
          log: { error(prefix, error) {
            received.push(error);
            if (!nesting) {
              nesting = true;
              registered.get(nested)(new Error('nested'));
              nesting = false;
            }
            if (fail) throw new Error('logger failed');
          } },
        });
        assert.deepEqual([...registered.keys()], eventNames);
        const faults = [new Error('first'), new Error('later')];
        for (const fault of faults) assert.doesNotThrow(() => registered.get(outgoing)(fault));
        assert.deepEqual(received, faults);
      }
    }
  }
});

function remoteRelayAudit({ guardedAutoplay = false, outputFault = null } = {}) {
  const listener = excerpt(playback, "  SocketClient.on('play:track',", "  SocketClient.on('play:stop',");
  const notify = excerpt(playback, '    AppShared.renderLyricsPreview(track.lyrics);', '    AppShared.renderPlaylist();\n  }\n\n  function stopPlayback(');
  const attempts = [], sent = [];
  const state = { playlist: [{id:'a', entryId:'row-0'}, {id:'a', entryId:'row-1'}] };
  const c = {
    state, guardedAutoplay, outputFault, attempts,
    AppShared: { renderLyricsPreview() {} },
    SocketClient: { on(event, fn) { if (event==='play:track') c.relay=fn; }, getId: ()=>'ours',
      send(event, value) { sent.push([event, plain(value)]); } },
  };
  runInNewContext(`
    function playTrack(index, autoplay = true, options = {}) {
      const track = state.playlist[index], notifyServer = options.notifyServer !== false;
      attempts.push([index, autoplay]);
      ${notify}
    }
    ${listener}
  `, c);
  return { c, attempts, sent };
}
test('an accepted remote or prompter selection starts the exact local row without selecting it on the server again', () => {
  for (const source of ['remote','prompter']) {
    const { c, attempts, sent } = remoteRelayAudit();
    const track = { id:'a', entryId:'row-1', _originClientType:source, _originSocketId:'other' };
    c.relay({ ...track, _originClientType:'controller' });
    c.relay({ ...track, _originSocketId:'ours' });
    c.relay({ ...track, entryId:'missing' });
    assert.deepEqual(attempts, []);
    c.relay(track);
    c.relay(track); // a genuine replay is still executed, not time-debounced
    assert.deepEqual(plain(attempts), [[1,true],[1,true]]);
    assert.deepEqual(sent, []);
    c.relay({ ...track, autoplay:false });
    assert.deepEqual(sent, [['play:toggle',false]]);
  }
});
test('local starts, standby and guarded outputs keep their previous acknowledgments', () => {
  const { c, sent } = remoteRelayAudit();
  c.playTrack(0, true);
  c.playTrack(0, false);
  c.playTrack(0, true, {notifyServer:false});
  assert.deepEqual(sent.map(([e,v])=>[e,v?.autoplay ?? v]), [
    ['play:track',true], ['play:track',false], ['play:toggle',false],
  ]);
  for (const guard of [{guardedAutoplay:true}, {outputFault:{code:'missing'}}]) {
    const h = remoteRelayAudit(guard);
    h.c.relay({ id:'a', entryId:'row-1', _originClientType:'remote', _originSocketId:'other' });
    assert.deepEqual(h.sent, [['play:track',{id:'a',entryId:'row-1',autoplay:false}]]);
  }
});
