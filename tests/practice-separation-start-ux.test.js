'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const source = readFileSync(join(__dirname, '../public/js/app-practice.js'), 'utf8');

function fixture(initial = { status: 'vocals' }) {
  const calls = [], warns = [], actions = [], timers = [];
  const queue = [];
  let cached = null;
  let readiness = async () => true;
  const node = () => ({ dataset: {}, classList: { toggle() {} }, style: {} });
  const ui = Object.fromEntries(['status', 'build', 'cancel', 'progress', 'progressBar', 'empty', 'emptyText', 'calibrate', 'heading'].map(id => [id, node()]));
  const ctx = {
    ui, guideState: initial, guideToken: 7, pollTimer: 0, trackId: 'song',
    snapshot: null, detector: { mode: 'off' }, window: { AiSeparation: { get: () => cached, label: st => st.stage, ensureReady: () => readiness() } }, AbortController,
    AppShared: {}, feedback: { reset() {}, refresh() {} },
    engine: { setGuide: guide => actions.push(['setGuide', guide.trackId]), setKey() {} },
    PracticeScoring: { prepareGuide: guide => ({ ...guide }) },
    console: { warn: message => warns.push(message) },
    PinAuth: { fetchWithPin(path, options) {
      calls.push([path, options.method || 'GET']);
      return Promise.resolve().then(() => queue.shift()());
    } },
    t: key => key, renderLoopControls() {}, renderStats() {},
    clearTimeout() {}, setTimeout(fn, ms) { timers.push([fn, ms]); return timers.length; },
    buildGuide: () => actions.push('build'), separateAndBuild: () => actions.push('separateAndBuild'),
  };
  const slice = (a, b) => {
    const start = source.indexOf(a), end = source.indexOf(b, start);
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  runInNewContext(slice('  async function request(', '  /** 開始建立練唱音軌')
    + slice('  const SEPARATION_END', source.includes('  async function checkGuideAfterCancel(') ? '  async function checkGuideAfterCancel(' : '  async function cancelGuide(')
    + slice('  function guideMessage(', '  // ── A–B 循環')
    + slice('  function renderGuideState(', '  // ── 偵測器'), ctx);
  return {
    ctx, calls, warns, actions, timers, ui,
    emit: st => { cached = st; ctx.onSeparation(st); },
    cache: st => { cached = st; }, ready: fn => { readiness = fn; },
    queue: fn => queue.push(fn),
    reply(status, body) {
      queue.push(() => ({ status, ok: status >= 200 && status < 300, json() {
        if (body === undefined) throw new Error('not JSON');
        return body;
      } }));
    },
    reject: () => queue.push(() => { throw new Error('internal fixture data'); }),
    load: () => ctx.loadGuide(ctx.trackId, ctx.guideToken),
    click: () => ctx.separateAndBuild(), build: () => ctx.onBuildClick(),
  };
}

const endpoint = '/api/library/song/separate';

test('preflight cancellation does not submit and a preflight error is safe', async () => {
  const f = fixture();
  f.ready(async () => false);
  await f.click();
  assert.deepEqual(f.calls, []);
  assert.equal(f.ctx.guideState.status, 'vocals');
  f.ready(async () => { throw new Error('private path'); });
  await f.click();
  assert.deepEqual(f.calls, []);
  assert.equal(f.ui.status.textContent, 'practice.separationCheckSetup');
  assert.deepEqual(f.warns, ['[Practice] PRACTICE_SEPARATION_PRECHECK_FAILED']);
});

test('ambiguous POST in any form hides resubmission and keeps late progress actionable', async () => {
  for (const prepare of [f => f.reject(), f => f.reply(502, { error: 'raw reply' }), f => f.reply(200, { ok: true })]) {
    const f = fixture();
    prepare(f);
    await f.click();
    assert.equal(f.ui.status.textContent, 'practice.separationUnconfirmed');
    assert.equal(f.ui.build.hidden, true);
    await f.build();
    assert.deepEqual(f.actions, []);
    assert.deepEqual(f.calls, [[endpoint, 'POST']]);
    assert.deepEqual(f.warns, ['[Practice] PRACTICE_SEPARATION_UNCONFIRMED']);
    f.emit({ trackId: 'song', stage: 'done' });
    assert.deepEqual(f.actions, ['build']);
  }
});

test('known runtime and missing audio are distinct from accepted queue or already running', async () => {
  for (const [status, body, state, label] of [
    [409, { error: 'AI_RUNTIME_NOT_READY' }, 'sepFailed', 'practice.separationCheckSetup'],
    [404, { ok: false, error: '找不到這首歌的音檔' }, 'sepNoAudio', 'practice.separationNoAudio'],
    [409, { error: 'ALREADY_PROCESSING' }, 'separating', 'practice.separating'],
    [200, { ok: true, queued: true, jobId: null }, 'separating', 'practice.separating'],
    [200, { ok: true, queued: false, jobId: 'fixture' }, 'separating', 'practice.separating'],
  ]) {
    const f = fixture();
    f.reply(status, body);
    await f.click();
    assert.equal(f.ctx.guideState.status, state);
    assert.equal(f.ui.status.textContent, label);
    assert.deepEqual(f.calls, [[endpoint, 'POST']]);
  }
});

test('an active job found during preflight or pushed before ACK keeps its actual state', async () => {
  const f = fixture();
  f.cache({ trackId: 'song', stage: 'queued', percent: 0 });
  await f.click();
  assert.deepEqual(f.calls, []);
  assert.equal(f.ctx.guideState.label, 'queued');
  const g = fixture();
  g.queue(() => {
    g.emit({ trackId: 'song', stage: 'processing', percent: 32 });
    throw new Error('late POST fault');
  });
  await g.click();
  assert.equal(g.ctx.guideState.status, 'separating');
  assert.equal(g.ctx.guideState.progress, 32);
  assert.deepEqual(g.warns, []);
});

test('terminal push before the raw POST failure wins without exposing its message', async () => {
  for (const stage of ['done', 'error', 'cancelled']) {
    const f = fixture();
    f.queue(() => { f.emit({ trackId: 'song', stage, errorMessage: 'raw issue' }); throw new Error('late'); });
    await f.click();
    if (stage === 'done') assert.deepEqual(f.actions, ['build']);
    if (stage === 'error') assert.equal(f.ui.status.textContent, 'practice.separationFailedSafe');
    if (stage === 'cancelled') assert.equal(f.ctx.guideState.status, 'vocals');
    assert.equal(f.warns.includes('[Practice] PRACTICE_SEPARATION_UNCONFIRMED'), false);
  }
});

test('same-song double click and A→B→A turn do not change the pending POST outcome', async () => {
  const f = fixture();
  f.queue(() => { f.ctx.guideToken += 2; f.ctx.guideState = { status: 'ready' }; throw new Error('late'); });
  const pending = f.click();
  await f.click();
  await pending;
  assert.equal(f.ctx.guideState.status, 'ready');
  assert.deepEqual(f.calls, [[endpoint, 'POST']]);
  assert.deepEqual(f.warns, []);
});

test('new separation notices use all five supported languages', () => {
  const src = readFileSync(join(__dirname, '../public/js/i18n.js'), 'utf8');
  for (const key of ['separationCheckSetup', 'separationFailedSafe', 'separationNoAudio', 'separationUnconfirmed']) {
    const line = src.split('\n').find(line => line.includes("'practice." + key + "'"));
    assert.ok(line, key);
    assert.ok(JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1)).every(s => s.trim()));
    assert.equal(JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1)).length, 5);
  }
});
