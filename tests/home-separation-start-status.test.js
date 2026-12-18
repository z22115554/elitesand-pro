'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/home-ai-separation-panel.js'), 'utf8');
const a = source.indexOf('  async function startSeparateRequest');
const b = source.indexOf('  // ─── 事件', a);
assert.ok(a >= 0 && b > a);

const response = (status, body) => ({ status, ok: status < 400, json: async () => body });
function panel(fetch, { ready = async () => true, working = () => false } = {}) {
  const requests = [], toasts = [], logs = [];
  const btn = { disabled: false };
  const ctx = vm.createContext({
    T: (key, vars) => vars?.count != null ? key + ':' + vars.count : vars?.message ? key + ':' + vars.message : key,
    toast: (...args) => toasts.push(args), console: { warn: (line) => logs.push(line) },
    window: { AiSeparation: { ensureReady: ready } },
    PinAuth: { fetchWithPin(url, opts) { requests.push([url, opts.method]); return fetch(url); } },
    trackId: (track) => track.id,
    statusOf: () => ({ key: working() ? 'working' : 'none' }),
    render() {}, installed: false, queueingAll: false,
    setTimeout(fn) { fn(); },
    track: { id: 'song1' }, btn, state: { playlist: [{ id: 'song1' }, { id: 'song2' }, { id: 'song3' }] },
  });
  vm.runInContext(source.slice(a, b), ctx);
  return { requests, toasts, logs, btn, ctx, run: () => vm.runInContext('makeOne(track, 0, btn)', ctx),
    batch: () => vm.runInContext('queueAll(false)', ctx) };
}

test('lost or incomplete POST responses warn without claiming failure or resending', async () => {
  for (const result of [
    () => Promise.reject(new Error('synthetic-private-detail')),
    async () => ({ ok: false, status: 502, json: async () => { throw new Error('malformed'); } }),
    async () => response(200, null),
  ]) {
    const h = panel(result);
    await h.run();
    assert.deepEqual(h.toasts, [['home.ai.startUnconfirmed', 'warning']]);
    assert.deepEqual(h.requests, [['/api/library/song1/separate', 'POST']]);
    assert.ok(!JSON.stringify([h.toasts, h.logs]).includes('synthetic-private-detail'));
    assert.equal(h.btn.disabled, false);
  }
});

test('a definite server failure keeps its specific reason instead of saying unconfirmed', async () => {
  for (const [status, error, message] of [
    [500, 'START_FAILED', 'START_FAILED'],
    [401, 'PIN_REQUIRED', 'PIN_REQUIRED'],
    [500, undefined, 'HTTP 500'],
    [404, 'other missing', 'other missing'],
  ]) {
    const h = panel(async () => response(status, { ok: false, error }));
    await h.run();
    assert.deepEqual(h.toasts, [['home.ai.startFailed:' + message, 'error']]);
    assert.equal(h.requests.length, 1);
    assert.equal(h.btn.disabled, false);
  }
});

test('known pre-queue rejections and readiness failure have specific guidance', async () => {
  for (const [status, error, key] of [
    [404, '找不到這首歌的音檔', 'home.ai.startSourceMissing'],
    [409, 'AI_RUNTIME_NOT_READY', 'home.ai.startRuntimeNotReady'],
  ]) {
    const h = panel(async () => response(status, { ok: false, error }));
    await h.run();
    assert.deepEqual(h.toasts, [[key, 'error']]);
  }
  const h = panel(async () => { throw new Error('not used'); }, { ready: async () => { throw new Error('private'); } });
  await h.run();
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.toasts, [['home.ai.startRuntimeNotReady', 'error']]);
});

test('an accepted response, already-running job, or progress before a lost ACK does not generate a false warning', async () => {
  for (const data of [
    [200, { ok: true, jobId: null, queued: true }],
    [200, { ok: true, jobId: 'started', queued: false }],
    [409, { ok: false, error: 'ALREADY_PROCESSING' }],
  ]) {
    const h = panel(async () => response(...data));
    await h.run();
    assert.deepEqual(h.toasts, []);
    assert.equal(h.requests.length, 1);
  }
  let active = false;
  const h = panel(async () => { active = true; throw new Error('lost'); }, { working: () => active });
  await h.run();
  assert.deepEqual(h.toasts, []);
  assert.equal(h.requests.length, 1);
});

test('batch still sends sequentially and tallies rejected or unconfirmed requests as before', async () => {
  const h = panel(async (url) => url.endsWith('song1/separate') ? response(409, { ok: false, error: 'ALREADY_PROCESSING' })
    : url.endsWith('song2/separate') ? response(404, { ok: false, error: '找不到這首歌的音檔' })
    : response(200, { ok: true, queued: true, jobId: null }));
  await h.batch();
  assert.deepEqual(h.requests.map(([url]) => url), [1, 2, 3].map(i => '/api/library/song' + i + '/separate'));
  assert.deepEqual(h.toasts, [['home.ai.queueAllPartial:1', 'warning']]);
});

test('every new diagnostic has five translations', () => {
  const i18n = require('../public/js/i18n');
  for (const suffix of ['startUnconfirmed', 'startSourceMissing', 'startRuntimeNotReady']) {
    const key = 'home.ai.' + suffix;
    const values = i18n.LOCALES.map((locale) => {
      i18n.setLocale(locale, { persist: false, reload: false });
      const value = i18n.t(key);
      assert.notEqual(value, key);
      return value;
    });
    assert.equal(new Set(values).size, 5);
  }
});

test('homepage batch makes one request per song even when it appears in several playlist entries', async () => {
  const h = panel(async () => response(200, { ok: true, queued: true }));
  h.ctx.state.playlist = [
    { id: 'song1', entryId: 'first' },
    { id: 'song2', entryId: 'second' },
    { id: 'song1', entryId: 'encore' },
  ];
  await h.batch();
  assert.deepEqual(h.requests, ['/api/library/song1/separate', '/api/library/song2/separate'].map(url => [url, 'POST']));
  assert.deepEqual(h.toasts, []);
});

test('retry only counts each failed song once and skips non-failed songs', async () => {
  const h = panel(async () => response(404, { ok: false, error: '找不到這首歌的音檔' }));
  h.ctx.state.playlist = [
    { id: 'song1', entryId: 'older', separationStatus: 'failed' },
    { id: 'song2', entryId: 'ready', separationStatus: 'done' },
    { id: 'song1', entryId: 'encore', separationStatus: 'failed' },
  ];
  h.ctx.statusOf = (track) => ({ key: track.separationStatus });
  await vm.runInContext('queueAll(true)', h.ctx);
  assert.deepEqual(h.requests, [['/api/library/song1/separate', 'POST']]);
  assert.deepEqual(h.toasts, [['home.ai.queueAllPartial:1', 'warning']]);
});

test('batch and failed-only retry explain when readiness cannot be read, then allow a manual retry', async () => {
  for (const onlyFailed of [false, true]) {
    let checks = 0;
    const h = panel(async () => response(200, { ok: true, queued: true }), {
      async ready() {
        if (++checks === 1) throw new Error('synthetic-private-readiness-detail');
        return true;
      },
    });
    h.ctx.state.playlist = [{ id: 'song1', separationStatus: 'failed' }];
    h.ctx.statusOf = track => ({ key: track.separationStatus });
    const batch = () => vm.runInContext(`queueAll(${onlyFailed})`, h.ctx);
    await assert.doesNotReject(batch);
    assert.deepEqual(h.requests, []);
    assert.deepEqual(h.toasts, [['aiInstall.statusFailed', 'error']]);
    assert.deepEqual(h.logs, ['[HomeAI] SEPARATION_BUNDLE_STATUS_UNAVAILABLE']);
    assert.equal(h.ctx.queueingAll, false);
    assert.equal(h.ctx.installed, false);
    await batch();
    assert.equal(checks, 2);
    assert.deepEqual(h.requests, [['/api/library/song1/separate', 'POST']]);
    assert.equal(h.toasts.length, 1);
  }
});

test('declining the batch readiness prompt remains silent and sends nothing', async () => {
  const h = panel(async () => assert.fail('no separation should be requested'), { ready: async () => false });
  await h.batch();
  assert.equal(h.ctx.queueingAll, false);
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.toasts, []);
  assert.deepEqual(h.logs, []);
});

function livePrep(h) {
  const state = { playlist: [{ id: 'a' }, { id: 'b' }], currentTrackIndex: 0 };
  const nodes = {};
  for (const id of ['live-prep', 'live-prep-title', 'live-prep-sub', 'live-prep-load', 'live-prep-ready', 'live-prep-ai-make']) {
    nodes[id] = { classList: { toggle() {} }, dataset: {}, querySelector: () => null,
      addEventListener(k, fn) { this[k] = fn; } };
  }
  const document = { getElementById: (id) => nodes[id], addEventListener() {}, dispatchEvent() {} };
  const AppShared = { state };
  const window = { AppShared, addEventListener() {}, HomeAiSeparation: {
    statusOf: (track) => ({ key: track.stage || 'none' }),
    make: (track, btn) => h.ctx.makeOne(track, state.playlist.indexOf(track), btn),
  } };
  const script = fs.readFileSync(path.join(__dirname, '../public/js/live-prep.js'), 'utf8');
  vm.runInNewContext(script, { document, window, AppShared, CustomEvent: class {}, setInterval() {} });
  return { state, btn: nodes['live-prep-ai-make'], select: window.LivePrep.select };
}

test('live preparation tracks pending starts per song across target changes and playlist rebuilds', async () => {
  const replies = [];
  const h = panel(() => new Promise(resolve => replies.push(resolve)));
  const { state, btn, select } = livePrep(h);
  btn.click();
  state.playlist = state.playlist.map(t => ({ ...t }));
  select('b');
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, 'livePrep.makeAi');
  btn.click();
  select('a');
  assert.equal(btn.disabled, true);
  assert.equal(btn.textContent, 'aiJob.preparing');
  btn.click(); // even a second delivery of the event must not start A twice
  select('b');
  await new Promise(setImmediate);
  assert.deepEqual(h.requests.map(([url]) => url), ['/api/library/a/separate', '/api/library/b/separate']);
  replies[0](response(409, { error: 'AI_RUNTIME_NOT_READY' }));
  await new Promise(setImmediate);
  assert.equal(btn.disabled, true);
  assert.equal(btn.textContent, 'aiJob.preparing');
  assert.deepEqual(h.toasts, [['home.ai.startRuntimeNotReady', 'error']]);
  state.playlist[1].stage = 'working';
  replies[1](response(200, { ok: true }));
  await new Promise(setImmediate);
  assert.equal(btn.hidden, true);
  select('a');
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, 'livePrep.makeAi');
});

test('live preparation restores its label on decline or unknown result, and allows a new start after cancellation', async () => {
  let checks = 0;
  const h = panel(async () => checks === 2 ? response(200, null) : response(200, { ok: true }),
    { ready: async () => ++checks > 1 });
  const { state, btn, select } = livePrep(h);
  await btn.click();
  assert.equal(h.requests.length, 0);
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, 'livePrep.makeAi');
  await btn.click();
  assert.deepEqual(h.toasts, [['home.ai.startUnconfirmed', 'warning']]);
  assert.equal(btn.disabled, false);
  await btn.click();
  for (const stage of ['working', 'done', 'none']) {
    state.playlist[0].stage = stage;
    select('a');
    assert.equal(btn.hidden, stage !== 'none');
  }
  assert.equal(btn.disabled, false);
  await btn.click();
  assert.equal(h.requests.length, 3);
});
