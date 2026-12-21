'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '../public/js', name), 'utf8').replace(/\r\n/g, '\n');
const source = read('app-practice.js');

function fixture(start, polls = [], selected = 'song') {
  const warnings = [], requests = [], panel = [], waits = [];
  const ctx = {
    trackId: selected, guideToken: 7, guideState: { status: 'busy' }, window: {},
    GUIDE_ACTIVE: ['queued', 'processing', 'cancelling'],
    console: { warn: text => warnings.push(text) }, t: key => key,
    async startGuide(id) { requests.push(['start', id]); return typeof start === 'function' ? start() : start; },
    async request(path) { const entry = polls.shift(); requests.push(['GET', path]); return typeof entry === 'function' ? entry() : entry; },
    sleep: async ms => waits.push(ms),
    loadGuide: (id, token) => panel.push([id, token]),
  };
  const startAt = source.indexOf(source.includes('  const PREP_FAILURE_KEYS') ? '  const PREP_FAILURE_KEYS' : '  async function prepareGuideFor');
  runInNewContext(source.slice(startAt, source.indexOf('  function guideMessage(', startAt)), ctx);
  return { prep: ctx.window.PracticePrep, warnings, requests, panel, waits };
}

function importer(prep, warn = []) {
  const source = read('app-youtube-import.js');
  const start = source.indexOf('              if (job.practice && window.PracticePrep)');
  const end = source.indexOf('            } catch (separationError)', start);
  assert.ok(start >= 0 && end > start);
  const updates = [];
  const call = runInNewContext('(async () => {' + source.slice(start, end) + '})', {
    window: { PracticePrep: prep },
    job: { practice: true }, data: { track: { id: 'song', title: 'Song' } }, placementKey: 'library',
    updateJob(_job, next) { updates.push(next); },
    AppShared: { showToast: (...args) => warn.push(args) },
    t: (key, args) => args?.message ? key + ':' + args.message : key,
  });
  return { call, updates };
}

test('an unanswered request to begin analysis is not called a failed job or retried', async () => {
  const f = fixture(() => { throw new Error('private path /test-file.wav'); });
  await assert.rejects(f.prep.prepare('song'), { code: 'PRACTICE_PREP_START_UNCONFIRMED' });
  assert.deepEqual(f.requests, [['start', 'song']]);
  assert.deepEqual(f.warnings, ['[Practice] PRACTICE_PREP_START_UNCONFIRMED']);
});

test('status cannot be confirmed after a GET fault or an incomplete response', async () => {
  for (const bad of [() => { throw new Error('private HTTP reply'); }, {}, { status: 'ready' }]) {
    const f = fixture({ status: 'queued' }, [bad]);
    await assert.rejects(f.prep.prepare('song'), { code: 'PRACTICE_PREP_STATUS_UNCONFIRMED' });
    assert.deepEqual(f.requests, [['start', 'song'], ['GET', '/guides/song']]);
    assert.deepEqual(f.waits, [1500]);
  }
});

test('cancelled, missing vocals and missing runtime get specific safe import messages', async () => {
  for (const [start, polls, reason] of [
    [{ status: 'processing' }, [{ status: 'cancelled', job: { error: 'private cancel detail' } }], 'cancelled'],
    [() => { throw Object.assign(new Error('private audio data'), { code: 'PRACTICE_VOCALS_REQUIRED' }); }, [], 'vocals'],
    [{ status: 'processing' }, [{ status: 'failed', job: { code: 'PRACTICE_RUNTIME_MISSING', error: 'private runtime detail' } }], 'runtime'],
  ]) {
    const f = fixture(start, polls);
    const toasts = [];
    const view = importer(f.prep, toasts);
    await view.call();
    assert.deepEqual(toasts, [['import.practice.result.' + reason, 'warning']]);
    assert.equal(view.updates.at(-1).status, 'completed');
    assert.equal(view.updates.at(-1).completedTitle, 'Song');
  }
});

test('an unexpected practice error no longer leaks raw messages into the completed import', async () => {
  const toasts = [];
  const view = importer({ prepare: async () => { throw new Error('private raw reply'); } }, toasts);
  await view.call();
  assert.deepEqual(toasts, [['import.practice.result.incomplete', 'warning']]);
  assert.equal(view.updates.at(-1).status, 'completed');
});

test('successful analysis retains progress, panel refresh and import placement', async () => {
  const f = fixture({ status: 'queued' }, [{ status: 'ready', guide: { guideId: 'saved' } }]);
  const toasts = [];
  const view = importer(f.prep, toasts);
  await view.call();
  assert.deepEqual(toasts, []);
  assert.deepEqual(f.panel, [['song', 7], ['song', 7]]);
  assert.deepEqual(f.waits, [1500]);
  assert.equal(view.updates.at(-1).completedPlacement, 'library');
});

test('import guidance keys have translations in all five languages', () => {
  const src = read('i18n.js');
  for (const kind of ['startUnconfirmed', 'statusUnconfirmed', 'cancelled', 'vocals', 'runtime', 'incomplete']) {
    const line = src.split('\n').find(l => l.includes("'import.practice.result." + kind + "'"));
    assert.ok(line, kind);
    const values = JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1));
    assert.equal(values.length, 5);
    assert.ok(values.every(s => typeof s === 'string' && s.trim()));
  }
});

test('manual guide cancellation disarms a pending retry without blocking a fresh build', async () => {
  const start = source.indexOf('  /** 開始建立練唱音軌。');
  const end = source.indexOf('  /**\n   * 匯入後處理用', start);
  assert.ok(start >= 0 && end > start);
  const requests = [], replies = [], waits = [];
  const ctx = {
    trackId: 'song', guideToken: 0, pollTimer: 0, guideState: { status: 'missing' }, window: {},
    guideStartAttempts: new Map(), renderGuideState() {}, clearTimeout() {},
    sleep() { return new Promise(resolve => waits.push(resolve)); },
    async request(path) {
      requests.push(path);
      if (path.endsWith('/cancel')) return { cancelled: false };
      return replies.shift()();
    },
    applyGuideResult(_id, _token, result) { ctx.guideState = { status: result.status }; },
  };
  const notReady = () => { throw Object.assign(new Error('not ready yet'), { code: 'PRACTICE_VOCALS_REQUIRED' }); };
  replies.push(notReady, notReady, () => ({ status: 'queued' }), () => ({ status: 'queued' }));
  runInNewContext(source.slice(start, end) + '\nthis.build = buildGuide; this.cancel = cancelGuide;', ctx);
  const first = ctx.build();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(waits.length, 1);
  await ctx.cancel();
  assert.equal(ctx.guideState.status, 'cancelled');
  const second = ctx.build();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(waits.length, 2);
  waits.shift()();
  await first;
  assert.deepEqual(requests, ['/guides/song', '/guides/song/cancel', '/guides/song']);
  assert.equal(ctx.guideState.status, 'busy');
  waits.shift()();
  await second;
  assert.deepEqual(requests, ['/guides/song', '/guides/song/cancel', '/guides/song', '/guides/song']);
  assert.equal(ctx.guideState.status, 'queued');
});

async function practiceBatchFixture(initial) {
  const { loadEngine, fakeRoot } = require('./helpers/practice-engine-harness');
  const PracticeScoring = require('../public/js/practice/practice-scoring');
  let at = 0, cached = initial, announcements = 0;
  const engine = loadEngine().createPracticeEngine({
    role: 'panel', root: fakeRoot(), clock: () => ({ t: at, tempo: 1, playing: true }),
    onSync: message => { if (message.type === 'song') announcements++; },
  });
  const events = new Map(), requests = [], clockUpdates = [];
  const snapshot = { playing: false, pitchShift: 0 };
  const ctx = {
    window: {}, engine, PracticeScoring, AppShared: {}, trackId: 'song', guideToken: 4,
    guideState: { status: 'loading' }, visible: true, pollTimer: null, snapshot,
    detector: { mode: 'mic', ctx: null }, ui: { heading: { textContent: '測試歌曲' } },
    lastPlaying: true, timeline: { record: value => clockUpdates.push(value) },
    syncLatencyProfile() {}, renderLoopControls() {},
    feedback: { reset() {}, refresh() {}, contextChanged() {}, playback: () => false },
    renderGuideState() {}, renderObsUrls() {}, renderKey() {}, checkModel() {},
    currentClock: () => ({ t: at }), t: key => key, console,
    clearTimeout, setTimeout,
    document: { addEventListener: (event, listener) => events.set(event, listener) },
    PinAuth: { fetchWithPin: async (path, options) => {
      requests.push([path, options.method || 'GET']);
      const result = { status: 'ready', guide: structuredClone(cached) };
      if (options.method === 'POST') result.cacheHit = true;
      return { ok: true, json: async () => result };
    } },
  };
  function chunk(start, end) {
    const a = source.indexOf(start), b = source.indexOf(end, a);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  }
  runInNewContext([
    chunk('  async function request(path, options)', '  // 音符是照歌詞時間切的'),
    chunk('  const PREP_FAILURE_KEYS', '  function guideMessage('),
    chunk("    document.addEventListener('view:change'", "    window.addEventListener('i18n:change'"),
    chunk('  function onPlayback(s)', '  // 整首唱完'),
    'this.loadGuide = loadGuide; this.playback = onPlayback;',
  ].join('\n'), ctx);
  await ctx.loadGuide('song', ctx.guideToken);
  assert.equal(ctx.guideState.status, 'ready');

  let click;
  const media = read('media-library.js');
  const start = media.indexOf("  document.getElementById('lib-batch-practice')?.addEventListener(");
  const end = media.indexOf('  if (btnRefresh)', start);
  assert.ok(start >= 0 && end > start);
  const batchWindow = {
    PracticePrep: ctx.window.PracticePrep, AiSeparation: {},
    AutoSync: { syncTrack: async (id, options) => {
      assert.equal(id, 'song');
      assert.equal(options.skipConfirmed, true);
      return { reason: 'HAND_EDITED' }; // preserve the real test guide's lyric revision
    } },
  };
  const toasts = [];
  runInNewContext(media.slice(start, end), {
    document: { getElementById: () => ({ addEventListener: (_kind, handler) => { click = handler; } }) },
    window: batchWindow, practiceBatchPreparing: false, practiceBatch: null,
    selectedItems: () => [{ id: 'song' }], hasBacking: () => true,
    clearSelection() {}, renderBatchBar() {}, applyView() {},
    toast: (message, kind) => toasts.push([message, kind]), tx: key => key,
  });
  const button = { querySelector() { return this; }, textContent: '' };
  return {
    engine, requests,
    replaceCache: value => { cached = value; },
    switchView(view) { events.get('view:change')({ detail: { view } }); },
    sing() {
      at = 1;
      engine.setRange({ start: 1, end: 4 });
      engine.setPlaying(true, at);
      ctx.snapshot = { valid: true, playing: true, track: { id: 'song' }, sourceTime: at,
        pitchShift: 0, playbackRate: 1, generation: 1, audioContext: null };
      for (let i = 0; i < 225; i++, at += 0.01) {
        engine.pitch({ f0: 261.6256, clarity: .98, localClarity: .98, rms: .05 },
          { valid: true, t: at, audioTime: at, playing: true, generation: 1, key: 0, tempo: 1 });
        if (i % 5 === 0) engine.syncFrame();
      }
    },
    updateTransport(pitchShift, playbackRate) {
      ctx.playback({ ...ctx.snapshot, contextTime: at, sourceTime: at, pitchShift, playbackRate });
      assert.equal(clockUpdates.at(-1).tempo, playbackRate);
      assert.equal(engine._state.key, pitchShift);
    },
    async clickBatch() {
      await click({ currentTarget: button });
      // The production prep call may schedule the panel lookup without awaiting it.
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(toasts, [['library.batch.practiceDonelibrary.batch.practiceHandEdited', 'success']]);
    },
    take() { return { frames: engine._state.pitchTrace.length, voiced: engine._state.voicedTime, score: engine._state.scoreTarget, key: engine._state.key, announcements, range: JSON.stringify(engine.getRange()) }; },
  };
}

function cachedGuide(overrides = {}) {
  return {
    trackId: 'song', guideId: 'a'.repeat(64), createdAt: '2026-01-02T03:04:05.000Z',
    algorithm: 'yin-cpu', requestedAlgorithm: 'auto', sourceFingerprint: 'c'.repeat(64),
    lyricsKey: 'd'.repeat(64), lyricOffsetMs: 0,
    duration: 12, tuning: 0,
    lines: [{ text: '同一首', start: 1, end: 3.7, words: [{ text: '歌', start: 1, end: 3.7 }] }],
    notes: [{ start: 1, end: 3.7, midi: 60, line: 0, word: 0 }],
    ...overrides,
  };
}

test('bulk practice prep of the same cached guide preserves an active take after changing views', async (t) => {
  const f = await practiceBatchFixture(cachedGuide());
  t.after(() => f.engine.destroy());
  f.sing();
  f.updateTransport(2, .9); // Current playback changes without changing the persisted guide.
  const before = f.take();
  assert.ok(before.frames >= 20 && before.voiced > 0.5 && before.score > 0, JSON.stringify(before));
  assert.ok(f.engine.getRange());
  f.switchView('library');
  assert.deepEqual(f.take(), before, 'changing views itself leaves the take intact');
  await f.clickBatch();
  f.switchView('practice');
  assert.deepEqual(f.take(), before);
  assert.deepEqual(f.requests, [['/api/practice/guides/song', 'GET'], ['/api/practice/guides/song', 'POST']]);
  f.engine.startNewPass();
  assert.equal(f.take().frames, 0, 'an explicit restart still clears the old take');
});

test('a real new guide or one without a reliable identity still reloads normally', async (t) => {
  for (const changed of [
    { guideId: 'b'.repeat(64), lyricOffsetMs: 350, lyricsKey: 'e'.repeat(64) }, // new offset revision
    { createdAt: '2026-01-02T03:05:06.000Z' },    // rebuilt with the same settings
    { createdAt: undefined },                   // no reliable generation check
    { trackId: undefined },                     // old guide payload without track identity
  ]) {
    const f = await practiceBatchFixture(cachedGuide());
    t.after(() => f.engine.destroy());
    f.sing();
    assert.ok(f.take().frames > 0);
    f.switchView('library');
    f.replaceCache(cachedGuide(changed));
    await f.clickBatch();
    f.switchView('practice');
    assert.deepEqual(f.requests, [['/api/practice/guides/song', 'GET'],
      ['/api/practice/guides/song', 'POST'], ['/api/practice/guides/song', 'GET']]);
    assert.equal(f.take().frames, 0);
    assert.equal(f.engine.getGuide().guideId, changed.guideId || 'a'.repeat(64));
    assert.equal(f.engine.getGuide().lyricOffsetMs, changed.lyricOffsetMs || 0);
  }
});
