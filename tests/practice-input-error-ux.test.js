'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const src = readFileSync(join(__dirname, '../public/js/app-practice.js'), 'utf8');

function fixture(mode = 'mic', { loadError, captureError, demoError, tracked = false } = {}) {
  const logs = [], toasts = [], calls = [];
  const sink = { gain: {}, connect() {}, disconnect() { calls.push('sink-disconnected'); } };
  const audioContext = {
    audioWorklet: { async addModule(path) { calls.push(['module', path]); if (loadError) throw loadError; } },
    createGain() { return sink; },
  };
  const ui = { source: { value: mode }, device: { value: 'chosen-device' }, deviceField: { hidden: false }, gainField: { hidden: false }, echoField: { hidden: false }, latency: { disabled: false } };
  const ctx = {
    detector: { mode, request: 1, loading: null,
      stream: tracked ? { getTracks: () => [{ stop: () => calls.push('track-stopped') }] } : null },
    snapshot: { audioContext }, ui, prefs: {},
    AudioWorkletNode: class {
      constructor() { this.port = {}; }
      connect(node) { return node; }
      disconnect() { calls.push('node-disconnected'); }
    },
    WORKLET_URL: '/test-worklet.js',
    window: { AppShared: { connectPracticeVocalTap() { calls.push('demo-tap'); if (demoError) throw demoError; } } },
    navigator: { mediaDevices: { async getUserMedia(options) {
      calls.push(['get-user-media', options.audio.deviceId.exact]);
      throw captureError;
    } } },
    engine: { resetInput() { calls.push('reset-input'); }, songTime: () => 5, setPlaying: (...args) => calls.push(args) },
    syncLatencyProfile: enabled => calls.push(['latency-profile', enabled]),
    renderGuideState: () => calls.push('guide-rendered'),
    console: { warn: msg => logs.push(msg) },
    toast: (message, level) => toasts.push([message, level]),
    t: (key, vars) => vars?.message ? key + ':' + vars.message : key,
  };
  const start = src.indexOf('  async function ensureDetector(');
  assert.ok(start >= 0);
  runInNewContext(src.slice(start, src.indexOf('  async function setSource(', start)), ctx);
  return { ctx, ui, calls, logs, toasts, fail: error => ctx.detectorError(error),
    run: () => ctx.attachCurrentDetector ? ctx.attachCurrentDetector() : ctx.attachDetector().catch(ctx.detectorError) };
}

test('a stale explicit device keeps the selector available without capturing again', async () => {
  const f = fixture('mic', { captureError: Object.assign(new Error('private device'), { name: 'OverconstrainedError', constraint: 'deviceId' }) });
  await f.run();
  assert.equal(f.ui.deviceField.hidden, false);
  assert.equal(f.ui.source.value, 'off');
  assert.equal(f.ctx.detector.stream, null);
  assert.deepEqual(f.toasts, [['practice.micChooseDevice', 'error']]);
  assert.deepEqual(f.logs, ['[Practice] PRACTICE_MIC_SELECTION']);
  assert.equal(f.calls.filter(x => x[0] === 'get-user-media').length, 1);
  assert.ok(f.calls.includes('node-disconnected'));
});

test('permission, no microphone, hardware trouble and other constraints are distinct', () => {
  for (const [name, constraint, key, code, selector] of [
    ['NotAllowedError', undefined, 'micDenied', 'MIC_DENIED', false],
    ['NotFoundError', undefined, 'micNotFound', 'MIC_NOT_FOUND', true],
    ['NotReadableError', undefined, 'micOpenFailed', 'MIC_OPEN_FAILED', true],
    ['AbortError', undefined, 'micOpenFailed', 'MIC_OPEN_FAILED', true],
    ['OverconstrainedError', 'sampleRate', 'micInputFailed', 'MIC_INPUT', true],
  ]) {
    const f = fixture('mic', { tracked: true });
    f.fail({ name, constraint, message: 'internal path' });
    assert.deepEqual(f.toasts, [['practice.' + key, 'error']]);
    assert.deepEqual(f.logs, ['[Practice] PRACTICE_' + code]);
    assert.equal(f.ui.deviceField.hidden, !selector);
    assert.equal(f.ui.latency.disabled, true);
    assert.ok(f.calls.includes('track-stopped'));
    assert.ok(f.calls.some(x => Array.isArray(x) && x[0] === false && x[1] === 5));
  }
});

test('an opaque worklet load error logs only the detector stage, in either input mode', async () => {
  for (const mode of ['mic', 'demo']) {
    const f = fixture(mode, { loadError: new Error('internal site url') });
    await f.run();
    assert.deepEqual(f.toasts, [['practice.micWorklet', 'error']]);
    assert.deepEqual(f.logs, ['[Practice] PRACTICE_DETECTOR_MODULE']);
    assert.equal(f.calls.some(x => x[0] === 'get-user-media'), false);
    assert.equal(f.ui.deviceField.hidden, true);
  }
});

test('demo tap failure never prompts the user to grant microphone permission', async () => {
  const f = fixture('demo', { demoError: { name: 'NotAllowedError', message: 'private audio issue' } });
  await f.run();
  assert.deepEqual(f.toasts, [['practice.demoInputFailed', 'error']]);
  assert.deepEqual(f.logs, ['[Practice] PRACTICE_DEMO_INPUT']);
  assert.equal(f.calls.some(x => x[0] === 'get-user-media'), false);
  assert.equal(f.ui.deviceField.hidden, true);
});

test('new notices use all five supported languages', () => {
  const text = readFileSync(join(__dirname, '../public/js/i18n.js'), 'utf8');
  for (const key of ['micChooseDevice', 'micOpenFailed', 'micInputFailed', 'demoInputFailed']) {
    const line = text.split('\n').find(s => s.includes("'practice." + key + "'"));
    assert.ok(line, key);
    const values = JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1));
    assert.equal(values.length, 5);
    assert.ok(values.every(v => typeof v === 'string' && v.trim()));
  }
});

test('late rejections cannot disable a newer source or audio context', async () => {
  for (const transition of [
    ctx => { ctx.detector.request++; ctx.detector.mode = 'mic'; ctx.ui.source.value = 'mic'; },
    ctx => { ctx.snapshot = { audioContext: {} }; },
  ]) {
    const f = fixture('demo');
    let reject;
    f.ctx.attachDetector = () => new Promise((_, fail) => { reject = fail; });
    const job = f.run();
    transition(f.ctx);
    reject(new Error('old demo graph'));
    await job;
    assert.notEqual(f.ctx.detector.mode, 'off');
    assert.notEqual(f.ui.source.value, 'off');
    assert.deepEqual(f.logs, []);
    assert.deepEqual(f.toasts, []);
  }
});

test('automatic failure immediately refreshes the off state and hides unusable controls', async () => {
  const f = fixture('mic', { captureError: { name: 'NotFoundError' } });
  await f.run();
  assert.equal(f.ui.source.value, 'off');
  assert.equal(f.ui.gainField.hidden, true);
  assert.equal(f.ui.echoField.hidden, true);
  assert.equal(f.ui.deviceField.hidden, false);
  assert.ok(f.calls.includes('guide-rendered'));
});

test('demo with no playback context or vocal graph is not a microphone or connection error', async () => {
  const f = fixture('demo');
  const snapshot = f.ctx.snapshot;
  f.ctx.snapshot = null;
  await f.run();
  assert.equal(f.ctx.detector.mode, 'demo');
  f.ctx.snapshot = snapshot;
  await f.run();
  assert.ok(f.calls.includes('demo-tap'));
  assert.equal(f.ctx.detector.mode, 'demo');
  assert.deepEqual(f.toasts, []);
  assert.deepEqual(f.logs, []);
});
