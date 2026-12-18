'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { createContext, runInContext, runInNewContext } = require('node:vm');
const { join } = require('node:path');
const { loadSignalsmith, preparePlayback } = require('./helpers/playback-worklet-harness');
const { loadDisplay, loadState } = require('./helpers/runtime-audit-fixtures');
const { isPastLyrics, manualAdvance, nextAfterEnded } = require('../public/js/playback-sequence');

function randomFor(seed) {
  return (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * limit);
  };
}

test('OBS recovery remains continuous across wall-clock jumps and changes of playback rate', () => {
  const pick = randomFor(0x7a92f019);
  const rates = [0.5, 0.75, 1, 1.25, 1.5];
  const server = loadState().state;
  for (const recovery of ['state:recovery', 'state:sync']) {
    const displays = [loadDisplay(undefined, { wallTime: 1 }), loadDisplay(undefined, { wallTime: 86400001 })];
    for (let run = 0; run < 16; run += 1) {
      const age = pick(30001);
      const positionSec = pick(800);
      let rate = rates[pick(rates.length)];
      server.playState.currentTime = positionSec;
      server.playState.isPlaying = true;
      server.playState.playbackRate = rate;
      server.playState.lastStateUpdateTimestamp = 100000 - age;
      const packet = JSON.parse(JSON.stringify(server.getReadOnlyState()));
      let elapsedMusic = positionSec * 1000 + age * rate;
      for (const display of displays) {
        display.emit(recovery, packet);
        assert.equal(display.clock(), elapsedMusic, recovery + ' snapshot ' + run);
      }

      for (let step = 0; step < 16; step += 1) {
        const elapsedReal = 1 + pick(600);
        const nextRate = rates[pick(rates.length)];
        elapsedMusic += elapsedReal * rate;
        for (const display of displays) {
          display.setWallTime((pick(200000) - 100000) * 1000);
          display.advance(elapsedReal);
          assert.equal(display.clock(), elapsedMusic, 'old rate through the elapsed interval');
          display.emit('speed:update', nextRate);
          assert.equal(display.clock(), elapsedMusic, 'changing speed preserves the anchor');
        }
        rate = nextRate;
      }
    }
  }
});

test('OBS chooses the first section during an intro gap and the nearest previous section during later gaps', () => {
  const source = readFileSync(require.resolve('../public/js/display'), 'utf8');
  const start = source.indexOf('  function findSectionLabel(');
  const end = source.indexOf('  function applySectionAwareTemplate(', start);
  assert.ok(start >= 0 && end > start);
  const sectionAt = runInNewContext(source.slice(start, end) + '\nfindSectionLabel');
  const pick = randomFor(0xf044e6df);

  assert.equal(sectionAt([], 0), null);
  for (let run = 0; run < 60; run += 1) {
    let nextStart = 1 + pick(20);
    const sections = Array.from({ length: 2 + pick(16) }, (_, index) => {
      const segment = { start: nextStart, end: nextStart + 1 + pick(12), label: 'section-' + index };
      nextStart = segment.end + pick(6);
      return segment;
    });
    assert.equal(sectionAt(sections, 0), sections[0].label);
    sections.forEach((segment, i) => {
      assert.equal(sectionAt(sections, segment.start), segment.label);
      assert.equal(sectionAt(sections, segment.end - 0.25), segment.label);
      const following = sections[i + 1];
      if (!following || following.start > segment.end) {
        assert.equal(sectionAt(sections, segment.end), segment.label);
        assert.equal(sectionAt(sections, (segment.end + (following?.start ?? segment.end + 100)) / 2), segment.label);
      } else {
        assert.equal(sectionAt(sections, segment.end), following.label);
      }
    });
  }
});

test('outro continuation starts only at the last musical boundary and wraps only on an explicit next action', () => {
  const pick = randomFor(0x831c0de2);
  for (let run = 0; run < 100; run += 1) {
    const start = 10000 + pick(90000);
    const length = 1 + pick(9000);
    const timedWord = { text: 'last', start: length - 1, duration: 1 };
    const mode = pick(3);
    const last = { time: start, text: 'last' };
    if (mode === 0) last.duration = length;
    if (mode === 1) last.words = [timedWord];
    const end = start + (mode === 2 ? 5000 : length);
    const lines = [last, { time: end + 1000, text: ' ' }, { time: 1000, text: 'first' }];
    const offsetMs = pick(10000) - 5000;
    const durationMs = end + 15000;
    const boundary = end - offsetMs;
    assert.equal(isPastLyrics({ lines, durationMs, offsetMs, positionMs: boundary - 1 }), false);
    assert.equal(isPastLyrics({ lines, durationMs, offsetMs, positionMs: boundary }), true);
    assert.equal(isPastLyrics({ lines: [], durationMs, positionMs: durationMs - 5001 }), false);
    assert.equal(isPastLyrics({ lines: [], durationMs, positionMs: durationMs - 5000 }), true);

    const playlistLength = 1 + pick(200);
    const current = pick(playlistLength);
    assert.equal(nextAfterEnded(current, playlistLength, false), null);
    assert.equal(nextAfterEnded(playlistLength - 1, playlistLength, true), null);
    assert.equal(manualAdvance(playlistLength - 1, playlistLength, -1, 1), 0);
    if (current + 1 < playlistLength) {
      assert.deepEqual(nextAfterEnded(current, playlistLength, true), { index: current + 1, autoplay: true });
    }
  }
});

test('KTV soft correction converges over elapsed time independently of OBS frame cadence', () => {
  const source = readFileSync(require.resolve('../public/js/display'), 'utf8');
  const start = source.indexOf('  let smoothClockMs =');
  const end = source.indexOf('  // ─── 動畫更新迴圈', start);
  assert.ok(start >= 0 && end > start);
  const pick = randomFor(0xfe0a34ee);

  for (let run = 0; run < 48; run += 1) {
    const elapsed = 120 + pick(1700);
    const correction = pick(201) - 100;
    const rate = [0.5, 0.75, 1, 1.25, 1.5][pick(5)];
    for (const jitter of [9, 18, 38]) {
      let clock = 1;
      let targetOffset = 0;
      const smooth = runInNewContext(source.slice(start, end) + '\ngetSmoothTimeMs', {
        performance: { now: () => clock },
        getCurrentTimeMs: () => 1000 + (clock - 1) * rate + targetOffset,
        isControllerPlaying: true,
        currentPlaybackRate: rate,
      });
      assert.equal(smooth(), 1000);
      targetOffset = correction;
      while (clock < elapsed + 1) {
        clock = Math.min(elapsed + 1, clock + 1 + pick(jitter));
        smooth();
      }
      const expected = 1000 + elapsed * rate + correction * (1 - Math.pow(0.94, elapsed * 60 / 1000));
      assert.ok(Math.abs(smooth() - expected) < 1e-8, 'frame cadence ' + jitter + ', run ' + run);
    }
  }
});

test('synthetic word timing uses the explicit line duration rather than the next verse', () => {
  const source = readFileSync(require.resolve('../public/js/lyric-motion-kernel'), 'utf8');
  const { ensureWordTimings } = runInNewContext(source + '\nLyricMotion');
  const pick = randomFor(0x37cfe165);
  const texts = ['春天的風吹過', 'Swing into morning', '君と歌う hello'];
  for (let run = 0; run < 80; run += 1) {
    const time = pick(160000);
    const duration = 300 + pick(12000);
    const interlude = 1 + pick(120000);
    const line = { time, duration, text: texts[pick(texts.length)] };
    const words = ensureWordTimings(line, [line, { time: time + duration + interlude }], 0);
    assert.ok(words.length > 1);
    assert.equal(words[0].startMs, time);
    assert.equal(words.at(-1).endMs, time + duration);
    words.forEach((word, index) => {
      assert.ok(word.endMs > word.startMs);
      if (index > 0) assert.equal(word.startMs, words[index - 1].endMs);
    });
  }
});

function browserChunk(source, begin, end) {
  const start = source.indexOf(begin);
  const stop = source.indexOf(end, start + begin.length);
  assert.ok(start >= 0 && stop > start, begin);
  return source.slice(start, stop);
}

function displaySettingsFixture(base) {
  const source = readFileSync(require.resolve('../public/js/display'), 'utf8');
  const css = new Map(), handlers = new Map(), rendererSettings = [], mounts = [];
  let mounted;
  const context = {
    document: {
      body: { dataset: {}, classList: { add() {}, remove() {} } },
      documentElement: { style: { setProperty: (key, value) => css.set(key, value), getPropertyValue: (key) => css.get(key) || '' } },
    },
    clearTimeout() {},
    displayFontProbeTimer: null,
    applyLocalFontAssets: async () => ({}),
    fontAssetApplyVersion: 0,
    obsProgressBar: null,
    applyBackgroundSettings() {},
    layoutController: null,
    LyricTemplates: { has: (id) => ['classic', 'ktv', 'particle', 'spellbook'].includes(id) },
    KaraokeEngine: {
      setTemplate(id) {
        if (id !== mounted) mounts.push(id);
        mounted = id;
      },
      notifyTemplateSettings(settings) { rendererSettings.push(settings); },
    },
    currentTrackData: { sections: [{ start: 0, end: 5, label: 'chorus' }] },
    SocketClient: { on: (name, listener) => handlers.set(name, listener) },
  };
  context.window = context;
  runInNewContext([
    browserChunk(source, '  const SECTION_LABEL_ALIAS', '  let previewSampleActive'),
    browserChunk(source, '  function applyLyricSettings(', '  // ─── 自訂背景（Phase 4）───'),
    browserChunk(source, '  function applyIncomingLyricSettings(', '  // ─── 排版模式（只有面板'),
  ].join('\n'), context);
  const patch = (value) => handlers.get('lyric-settings:update')(structuredClone(value));
  const frame = () => context.applySectionAwareTemplate(2500);
  patch(base);
  frame();
  mounts.length = rendererSettings.length = 0;
  return { css, rendererSettings, mounts, patch, frame, current: () => mounted };
}

test('DOM-template position drags update CSS without restarting the renderer', () => {
  const pick = randomFor(0xc9ad4a94);
  const base = { template: 'classic', sectionAwareEnabled: false, offsetX: 0, offsetY: 0, fontSize: 42 };
  const { css, rendererSettings, mounts, patch } = displaySettingsFixture(base);
  for (let i = 0; i < 96; i += 1) {
    const offsetX = i + 1;
    const offsetY = pick(1000) - 500;
    patch({ ...base, offsetX, offsetY });
    assert.equal(css.get('--lyric-offset-x'), offsetX + 'px');
    assert.equal(css.get('--lyric-offset-y'), offsetY + 'px');
    assert.equal(rendererSettings.length, 0);
    assert.deepEqual(mounts, []);
  }
  patch({ ...base, offsetX: 130, fontSize: 58 });
  assert.equal(css.get('--display-font-size'), '58px');
  assert.equal(rendererSettings.length, 1, 'a real style change still reaches a non-section renderer');
  assert.deepEqual(mounts, [], 'an in-place style change must not remount the same template');
});

test('position changes reach section-aware and special renderers instead of taking the DOM shortcut', () => {
  const pick = randomFor(0x8956b9df);
  for (const base of [
    { template: 'classic', sectionAwareEnabled: true, sectionTemplateMap: { chorus: 'ktv' } },
    { template: 'particle', sectionAwareEnabled: false },
    { template: 'spellbook', sectionAwareEnabled: false },
  ]) {
    const initial = { ...base, offsetX: 0, offsetY: 0 };
    const { rendererSettings, patch, frame, css, current } = displaySettingsFixture(initial);
    for (let i = 0; i < 40; i += 1) {
      const updated = { ...initial, offsetX: i + 1, offsetY: pick(600) - 300 };
      patch(updated);
      frame();
      assert.equal(rendererSettings.length, i + 1);
      assert.equal(rendererSettings.at(-1).offsetY, updated.offsetY);
      assert.equal(css.get('--lyric-offset-x'), updated.offsetX + 'px');
      assert.equal(current(), base.sectionAwareEnabled ? 'ktv' : base.template);
    }
  }
});

function liveStatusFixture() {
  const source = readFileSync(require.resolve('../public/js/app-setlist-panel'), 'utf8');
  const status = () => {
    const node = { active: false };
    node.classList = { toggle: (name, value) => { assert.equal(name, 'is-active'); node.active = value; } };
    return node;
  };
  const list = status(), summary = status(), reset = {}, restart = {};
  const now = 180000000;
  const context = {
    AppShared: { dom: { sessionStatus: list, sessionReset: reset } },
    document: { getElementById: () => summary },
    sessionNewStart: restart,
    I18n: { t: (key, data) => 'test:' + key + (data?.source ? ' ' + data.source : '') },
    Date: class extends Date { static now() { return now; } },
  };
  context.window = context;
  const render = runInNewContext(
    browserChunk(source, '  const { dom } = AppShared;', "  window.addEventListener('i18n:change'") + '\nrenderSetlistPanel',
    context,
  );
  return { render, list, summary, reset, restart, now };
}

test('both panel status badges and reset gates follow the received session snapshot', () => {
  const pick = randomFor(0x44d6f990);
  const { render, list, summary, reset, restart, now } = liveStatusFixture();
  const sources = ['obs', 'twitch', 'manual', null];
  const day = 24 * 60 * 60 * 1000;
  const liveStatus = { obs: 'sourceObs', twitch: 'sourceTwitch', manual: 'sourceLive' };
  for (let i = 0; i < 112; i += 1) {
    const active = pick(2) === 0;
    const age = (i % 5 === 0 ? day : pick(day * 2));
    const source = sources[pick(sources.length)];
    const songs = Array.from({ length: pick(6) }, (_, n) => ({ title: 'Song ' + n }));
    render({ active, startedAt: now - age, source, songs });
    const stale = age > day;
    let expectedStatus;
    if (active && stale) expectedStatus = 'statusStale';
    else if (active && !source) expectedStatus = 'statusPending';
    else if (active) expectedStatus = 'statusLive test:home.session.' + liveStatus[source];
    else expectedStatus = songs.length ? 'statusEnded' : 'statusNotLive';
    assert.equal(list.textContent, 'test:home.session.' + expectedStatus);
    assert.equal(list.textContent, summary.textContent);
    assert.equal(list.active, active && !stale && !!source);
    assert.equal(list.active, summary.active);
    assert.equal(reset.disabled, (active && !stale) || songs.length === 0);
    assert.equal(restart.disabled, active && !stale);
  }
});

function pitchRenderers(sampleRate, signalsmith) {
  let Processor;
  const scope = createContext({
    sampleRate, currentFrame: 0,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {} }; } },
    registerProcessor(_name, type) { Processor = type; },
  });
  const processorSource = readFileSync(join(__dirname, '../public/vendor/soundtouch-worklet.js'), 'utf8');
  runInContext(processorSource, scope);
  if (signalsmith) loadSignalsmith(scope);
  return async (input, key) => {
    const processor = new Processor();
    const message = (data) => processor.port.onmessage({ data });
    assert.equal(await preparePlayback(processor), signalsmith ? 'signalsmith' : 'soundtouch');
    message({ type: 'load', pitchSemitones: key, tempo: 1, left: input, right: input, sampleRate });
    message({ type: 'play', position: 0 });
    const left = new Float32Array(128);
    const right = new Float32Array(128);
    const observation = new Float32Array(96 * left.length);
    for (let block = 0; block < 360; block += 1) {
      scope.currentFrame = block * left.length;
      processor.process([], [[left, right]]);
      if (block >= 250 && block < 346) observation.set(left, (block - 250) * left.length);
    }
    return observation;
  };
}

function spectralAmplitude(wave, frequency, rate) {
  let real = 0;
  let imag = 0;
  for (let i = 0; i < wave.length; i += 1) {
    const window = 1 - Math.cos(2 * Math.PI * i / wave.length);
    const angle = 2 * Math.PI * frequency * i / rate;
    real += wave[i] * window * Math.cos(angle);
    imag += wave[i] * window * Math.sin(angle);
  }
  return 2 * Math.hypot(real, imag) / wave.length;
}

test('octave shifts preserve synthetic musical tones while reducing alias and image artifacts', async () => {
  const sampleRate = 48000;
  const old = pitchRenderers(sampleRate, false);
  const current = pitchRenderers(sampleRate, true);
  const pick = randomFor(0xff41f8de);
  for (let i = 0; i < 10; i += 1) {
    const key = i % 2 ? -12 : 12;
    const low = 800 + pick(450);
    const high = (key > 0 ? 17000 : 9000) + pick(2000);
    const expectedLow = low * (key > 0 ? 2 : 0.5);
    const artifact = key > 0 ? sampleRate - high * 2 : sampleRate / 2 - high / 2;
    const input = Float32Array.from({ length: sampleRate * 2 }, (_, n) => {
      const phase = 2 * Math.PI * n / sampleRate;
      return 0.15 * Math.sin(phase * low) + 0.35 * Math.sin(phase * high);
    });
    const [original, revised] = await Promise.all([old(input, key), current(input, key)]);
    const originalNoise = spectralAmplitude(original, artifact, sampleRate);
    const revisedNoise = spectralAmplitude(revised, artifact, sampleRate);
    const musical = spectralAmplitude(revised, expectedLow, sampleRate);
    assert.ok(originalNoise > 0.001, 'legacy artifact must reproduce at ' + high + 'Hz');
    assert.ok(revisedNoise < originalNoise / 50, 'artifact at ' + high + 'Hz: ' + originalNoise + ' → ' + revisedNoise);
    assert.ok(musical > 0.035, 'musical tone must remain audible at ' + expectedLow + 'Hz');
  }
});

test('the outro timer finishes only the same still-paused row after the configured delay', () => {
  const source = readFileSync(require.resolve('../public/js/app-playback'), 'utf8');
  const timerCode = browserChunk(source, '  let outroPauseTimer =', "  audioPlayer.addEventListener('ended'");
  const pick = randomFor(0x270c9b7a);

  for (let run = 0; run < 84; run += 1) {
    const action = ['nothing', 'resume', 'changeRow', 'seekBack', 'practice', 'cancel', 'off'][run % 7];
    const jobs = new Map(), finished = [];
    let nextJobId = 1;
    const end = 30000 + pick(12000);
    const parsedLyrics = [{ time: end - 1000, text: 'last', duration: 1000 }];
    const state = { playlist: [
      { id: 'same', entryId: 'entry-a', parsedLyrics },
      { id: 'same', entryId: 'entry-b', parsedLyrics },
    ], currentTrackIndex: 0 };
    const context = {
      PlaybackSequence: require('../public/js/playback-sequence'),
      stActive: () => false, stLoadToken: 0,
      audioPlayer: { duration: (end + 20000) / 1000 },
      state, lastPlayTimeMs: end + 1, currentOffsetMs: 0, isPlaying: false,
      practiceTakesOverEnd: () => action === 'practice',
      finishCurrentTrack: (reason) => finished.push(reason),
      AppShared: { showToast() {} }, t: (key) => key,
      setTimeout(callback, delay) { const id = nextJobId++; jobs.set(id, { callback, delay }); return id; },
      clearTimeout: (id) => jobs.delete(id),
    };
    const { schedule, cancel, setDelay } = runInNewContext(timerCode + '\n({ schedule: scheduleOutroPauseFinish, cancel: cancelOutroPauseFinish, setDelay: value => { outroPauseFinishSec = value; } })', context);
    const duration = action === 'off' ? 0 : 3 + pick(28);
    setDelay(duration);
    schedule();
    if (duration === 0) {
      assert.equal(jobs.size, 0);
      continue;
    }
    if (action === 'resume') context.isPlaying = true;
    if (action === 'changeRow') state.currentTrackIndex = 1;
    if (action === 'seekBack') context.lastPlayTimeMs = end - 1;
    if (action === 'cancel') {
      cancel();
      assert.equal(jobs.size, 0);
      continue;
    }
    assert.equal(jobs.size, 1);
    const [job] = jobs.values();
    assert.equal(job.delay, duration * 1000);
    job.callback();
    assert.deepEqual(finished, action === 'nothing' ? ['outro-paused'] : []);
  }
});

test('ASCII refrains do not change whether lyric display preserves Japanese forms', () => {
  const karaoke = readFileSync(require.resolve('../public/js/karaoke'), 'utf8');
  const options = {
    OpenCC: require('opencc-js'),
    parsedLyrics: [],
  };
  runInNewContext(browserChunk(karaoke, '  let s2tEnabled = true;', '  function setTraditional(')
    + '\nthis.convert = s2tLine;', options);
  const pick = randomFor(0x3980be97);
  for (let i = 0; i < 80; i += 1) {
    const kana = (i % 2 ? 0 : 1) + pick(8);
    const total = Math.max(kana + 1, 1 + kana * 3 + (i % 3 - 1) * 2);
    const lines = Array.from({ length: total }, (_, n) => ({ text: n < kana ? '学校へ帰った' : '学校' }));
    const preserve = kana > 0 && kana * 3 >= lines.length;
    options.parsedLyrics = lines;
    const withoutRefrain = options.convert('学校', '学校');
    assert.equal(withoutRefrain, preserve ? '学校' : '學校');
    const extended = lines.slice();
    const englishRefrains = 1 + pick(40);
    for (let insert = 0; insert < englishRefrains; insert += 1) {
      extended.splice(pick(extended.length + 1), 0, { text: 'English refrain / 123' });
    }
    options.parsedLyrics = extended;
    assert.equal(options.convert('学校', '学校'), withoutRefrain);
    assert.equal(options.convert('学校', '学校へ帰った'), '学校', 'Japanese lines stay unchanged even in another song');
  }
});

test('debounced playback transforms can only write the newest revision for the same song row and load', () => {
  const source = readFileSync(require.resolve('../public/js/app-playback'), 'utf8');
  const transformCode = browserChunk(source, '  function createTrackScopedTransform(', '  const sendPitchChange =');
  const pick = randomFor(0xaf89ff7e);
  const tracks = [
    { id: 'repeat', entryId: 'first' },
    { id: 'repeat', entryId: 'second' },
    { id: 'different', entryId: 'third' },
  ];
  for (let run = 0; run < 40; run += 1) {
    const state = { playlist: tracks, currentTrackIndex: 0 };
    const sent = [], scheduled = [], commands = [];
    const context = {
      state, stLoadToken: 1,
      SocketClient: { send: (event, data) => sent.push([event, data.value, data.trackId, data.entryId]) },
      ErrorHandler: { debounce: (dispatch) => (command) => scheduled.push(() => dispatch(command)) },
    };
    const makeTransform = runInNewContext(transformCode + '\ncreateTrackScopedTransform', context);
    const transforms = ['pitch:change', 'speed:change'].map((event) => makeTransform(event));
    const revision = [0, 0];
    const expected = [];
    for (let step = 0; step < 100; step += 1) {
      const action = pick(5);
      if (action <= 1) {
        const index = pick(transforms.length);
        const value = index === 0 ? pick(25) - 12 : 0.5 + pick(101) / 100;
        const track = tracks[state.currentTrackIndex];
        const command = { index, value, track, load: context.stLoadToken, revision: ++revision[index] };
        transforms[index](value, action === 0);
        if (action === 0) {
          expected.push([index ? 'speed:change' : 'pitch:change', value, track?.id ?? null, track?.entryId ?? null]);
        } else {
          commands.push(command);
        }
      } else if (action === 2) {
        state.currentTrackIndex = pick(4) - 1;
        context.stLoadToken += 1;
      } else if (action === 3) {
        context.stLoadToken += 1;
      } else if (commands.length) {
        const at = pick(commands.length);
        const [command] = commands.splice(at, 1);
        const [dispatch] = scheduled.splice(at, 1);
        const { index, value, track } = command;
        if (command.load === context.stLoadToken && command.revision === revision[index] && track === tracks[state.currentTrackIndex]) {
          expected.push([index ? 'speed:change' : 'pitch:change', value, track?.id ?? null, track?.entryId ?? null]);
        }
        dispatch();
      }
      assert.deepEqual(sent, expected, 'run ' + run + ', step ' + step);
    }
  }
});

test('alignment countdown stays with its current row during random times, offsets and same-song reselection', () => {
  const source = readFileSync(require.resolve('../public/js/app-playback'), 'utf8');
  const countdownCode = browserChunk(source, '  const COUNTDOWN_LEAD_S', "  if (dom.countdownAlignBox) dom.countdownAlignBox.addEventListener");
  const pick = randomFor(0x0090de04);
  const entry = { id: 'same', entryId: 'target' };
  for (let run = 0; run < 84; run += 1) {
    const classes = new Set();
    const classList = { add: (name) => classes.add(name), remove: (name) => classes.delete(name) };
    const dom = { countdownAlignBox: { classList }, countdownNumber: { textContent: '' }, offsetAlign: { classList } };
    const timers = new Map(), delays = new Map(), seeks = [];
    let nextId = 1;
    const firstLine = 5000 + pick(50000);
    const offset = pick(8000) - 4000;
    const audioFirst = firstLine - offset;
    const state = { playlist: [{ ...entry }], currentTrackIndex: 0 };
    const context = {
      dom, state, currentOffsetMs: offset, isPlaying: true, lastPlayTimeMs: 0,
      firstLineTimeMs: () => firstLine, seekLoadedTrack: (value) => seeks.push(value),
      setInterval(fn) { const id = nextId++; timers.set(id, fn); return id; },
      setTimeout(fn, delay) { const id = nextId++; delays.set(id, { fn, delay }); return id; },
      clearInterval: (id) => timers.delete(id),
      clearTimeout: (id) => delays.delete(id),
    };
    const start = runInNewContext(countdownCode + '\ncountdownAlign', context);
    start();
    assert.deepEqual(seeks, [Math.max(0, audioFirst / 1000 - 10)]);
    assert.ok(classes.has('is-running'));
    const sameRow = run % 3 === 0;
    state.playlist = sameRow ? [{ ...entry }] : run % 3 === 1 ? [{ ...entry, entryId: 'other' }] : [];
    const remaining = 100 + pick(16000);
    context.lastPlayTimeMs = audioFirst - remaining;
    timers.forEach((tick) => tick());
    if (!sameRow) {
      assert.deepEqual([...classes], []);
      assert.equal(timers.size, 0);
      assert.equal(delays.size, 0);
      continue;
    }
    assert.equal(Number(dom.countdownNumber.textContent), Math.min(10, Math.ceil(remaining / 1000)));
    context.lastPlayTimeMs = audioFirst;
    timers.forEach((tick) => tick());
    assert.ok(classes.has('is-cue'));
    assert.equal(timers.size, 0);
    assert.deepEqual(Array.from(delays.values(), (job) => job.delay), [800, 6000]);
  }
});

function observedPlaybackStop(playState) {
  const events = new Map(), calls = [];
  const log = { info() {}, warn() {}, error() {} };
  const production = { exports: {} };
  const filename = require.resolve('../server/routes/handlers/playback');
  const imports = {
    '../../utils/logger': { createLogger: () => log },
    '../../utils/socket-broadcast': {},
    '../../services/library-store': {},
    '../../services/romanizer': {},
    '../../utils/track-schema': {},
    '../../services/usage-telemetry': {},
    './lyrics': { LYRIC_TEMPLATES: [] },
    '../../../public/js/lyric-template-defaults': require('../public/js/lyric-template-defaults'),
    '../../../public/js/playback-sequence': require('../public/js/playback-sequence'),
  };
  runInNewContext(readFileSync(filename, 'utf8'), {
    module: production, Set,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), 'unexpected import ' + id);
      return imports[id];
    },
  }, { filename });
  production.exports({
    emit(event, data) { calls.push([event, JSON.parse(JSON.stringify(data))]); },
  }, {
    on: (event, fn) => events.set(event, fn),
  }, {
    playState,
    markTrackPlayed(track) { playState.playedEntryIds.add(track.entryId); playState.lastPlayedEntryId = track.entryId; },
    persistState() { calls.push(['persist state']); },
    emitSetlist() { calls.push(['emit setlist']); },
    broadcastState() { calls.push(['broadcast state']); },
  });
  return { stop: events.get('play:stop'), calls };
}

test('an outdated explicit ended event cannot clear the new song, while matching and legacy stops still work', () => {
  const pick = randomFor(0x1ee83ad9);
  for (let run = 0; run < 30; run += 1) {
    const played = 'history-' + run;
    const oldRow = 'previous-' + pick(10000);
    const newRow = 'active-' + pick(10000);
    const currentTrack = { id: 'song-' + pick(5), entryId: newRow };
    const currentTime = (1 + pick(500000)) / 1000;
    const cases = [
      { packet: { reason: 'ended', endedEntryId: oldRow }, keepPlaying: true },
      { packet: { reason: 'outro-paused', endedEntryId: oldRow }, keepPlaying: true },
      { packet: { reason: 'ended', endedEntryId: newRow }, mark: true },
      { packet: { reason: 'outro-paused', endedEntryId: newRow }, mark: true },
      { packet: { reason: 'stopped', endedEntryId: oldRow } },
      { packet: { reason: 'ended' } },
      { packet: undefined },
      { packet: { reason: 'ended', endedEntryId: oldRow }, oldShape: true },
    ];
    for (const scenario of cases) {
      const track = scenario.oldShape ? { id: currentTrack.id } : currentTrack;
      const playState = {
        currentTrack: track,
        currentTime,
        isPlaying: true,
        currentTrackStarted: true,
        lastPlayedEntryId: played,
        playedEntryIds: new Set([played]),
      };
      const f = observedPlaybackStop(playState);
      f.stop(scenario.packet);
      if (scenario.keepPlaying) {
        assert.equal(playState.currentTrack, track);
        assert.equal(playState.currentTime, currentTime);
        assert.equal(playState.isPlaying, true);
        assert.equal(playState.currentTrackStarted, true);
        assert.equal(playState.lastPlayedEntryId, played);
        assert.deepEqual([...playState.playedEntryIds], [played]);
        assert.deepEqual(f.calls, []);
        continue;
      }
      assert.equal(playState.currentTrack, null);
      assert.equal(playState.currentTime, 0);
      assert.equal(playState.isPlaying, false);
      assert.equal(playState.currentTrackStarted, false);
      const lastPlayedEntryId = scenario.mark ? newRow : played;
      const playedEntryIds = scenario.mark ? [played, newRow] : [played];
      assert.equal(playState.lastPlayedEntryId, lastPlayedEntryId);
      assert.deepEqual([...playState.playedEntryIds], playedEntryIds);
      assert.deepEqual(f.calls, [
        ['play:stop', { reason: scenario.packet?.reason ?? 'stopped', lastPlayedEntryId, playedEntryIds }],
        ['emit setlist'], ['broadcast state'], ['persist state'],
      ]);
    }
  }
});
