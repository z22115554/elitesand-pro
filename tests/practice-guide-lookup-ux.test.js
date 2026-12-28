'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const source = readFileSync(join(__dirname, '../public/js/app-practice.js'), 'utf8');

function fixture(initial = { status: 'loading' }) {
  const calls = [], warns = [], actions = [], timers = [];
  const queue = [];
  const node = () => ({ classList: { toggle() {} }, style: {} });
  const ui = Object.fromEntries(['status', 'build', 'cancel', 'progress', 'progressBar', 'empty', 'emptyText', 'calibrate', 'heading'].map(id => [id, node()]));
  const ctx = {
    ui, guideState: initial, guideToken: 7, pollTimer: 0, trackId: 'song',
    snapshot: null, detector: { mode: 'off' }, window: {},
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
    separationRunning: () => null, showSeparation: () => actions.push('separating'),
    buildGuide: () => actions.push('build'), separateAndBuild: () => actions.push('separateAndBuild'),
  };
  const slice = (a, b) => {
    const start = source.indexOf(a), end = source.indexOf(b, start);
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  runInNewContext(slice('  async function request(', '  /** 開始建立練唱音軌')
    + slice('  function guideMessage(', '  // ── A–B 循環')
    + slice('  function renderGuideState(', '  // ── 偵測器'), ctx);
  return {
    ctx, calls, warns, actions, timers, ui,
    reply(status, body) {
      queue.push(() => ({ status, ok: status >= 200 && status < 300, json() {
        if (body === undefined) throw new Error('not JSON');
        return body;
      } }));
    },
    defer() {
      let finish;
      const pending = new Promise(resolve => { finish = resolve; });
      queue.push(() => pending);
      return (body, status = 200) => finish({ status, ok: status >= 200 && status < 300, json: () => body });
    },
    reject: () => queue.push(() => { throw new Error('internal fixture data'); }),
    load: () => ctx.loadGuide(ctx.trackId, ctx.guideToken),
    click: () => ctx.onBuildClick(),
  };
}

test('404 without explicit missing code, server faults, invalid JSON and network failure only offer a recheck', async () => {
  for (const prime of [
    f => f.reply(404, { error: 'infrastructure' }), f => f.reply(404, { code: 'TRACK_NOT_FOUND' }),
    f => f.reply(200), f => f.reply(500, { code: 'PRACTICE_REQUEST_FAILED', error: 'internal fixture data' }),
    f => f.reply(401, { code: 'PIN_REQUIRED' }), f => f.reply(200, { status: 'ready' }), f => f.reject(),
  ]) {
    const f = fixture();
    prime(f);
    await f.load();
    assert.equal(f.ui.build.textContent, 'practice.guideLookupRetry');
    assert.equal(f.ui.status.textContent, 'practice.guideLookupUnconfirmed');
    assert.equal(f.ui.build.hidden, false);
    assert.deepEqual(f.warns, ['[Practice] PRACTICE_GUIDE_LOOKUP_UNCONFIRMED']);
    assert.deepEqual(f.actions, []);
  }
});

test('recheck is a single GET, then exact guide-not-found enables the normal build action', async () => {
  const f = fixture();
  f.reject();
  await f.load();
  f.reply(404, { code: 'GUIDE_NOT_FOUND' });
  const pending = f.click();
  assert.equal(f.ui.build.disabled, true);
  await f.click();
  await pending;
  assert.deepEqual(f.calls, [['/api/practice/guides/song', 'GET'], ['/api/practice/guides/song', 'GET']]);
  assert.deepEqual(f.actions, []);
  assert.equal(f.ui.build.disabled, false);
  assert.equal(f.ui.build.textContent, 'practice.buildGuide');
  f.click();
  assert.deepEqual(f.actions, ['build']);
});

test('a temporary lookup failure leaves a loaded guide present and makes the retry explicit', async () => {
  const f = fixture({ status: 'ready', progress: 100, algorithm: 'yin' });
  f.reply(503, null);
  await f.load();
  assert.equal(f.ctx.guideState.status, 'ready');
  assert.equal(f.ctx.guideState.algorithm, 'yin');
  assert.equal(f.ui.empty.hidden, true);
  assert.equal(f.ui.status.textContent, 'practice.guideLookupUsingLoaded');
  assert.deepEqual(f.actions, []);
  f.reply(200, { status: 'ready', guide: { algorithm: 'yin' } });
  await f.click();
  assert.equal(f.ui.status.textContent, 'practice.readyPickSource');
  assert.deepEqual(f.actions, [['setGuide', 'song']]);
});

test('old lookup errors do not replace the new track or log a warning', async () => {
  const f = fixture();
  f.reply(503);
  const work = f.load();
  f.ctx.guideToken++;
  f.ctx.trackId = 'other';
  f.ctx.guideState = { status: 'ready' };
  await work;
  assert.equal(f.ctx.guideState.status, 'ready');
  assert.deepEqual(f.warns, []);
});

test('known job failures, active polling, stale guides and missing vocals keep their actions', async () => {
  const f = fixture();
  f.reply(409, { code: 'PRACTICE_VOCALS_REQUIRED' });
  await f.load();
  assert.equal(f.ui.build.textContent, 'practice.separateAndBuild');
  f.reply(202, { status: 'processing', job: { progress: 30 } });
  await f.load();
  assert.equal(f.ctx.guideState.progress, 30);
  assert.equal(f.timers[0][1], 1000);
  for (const status of ['stale', 'failed']) {
    f.reply(200, { status });
    await f.load();
    assert.equal(f.ctx.guideState.status, status);
    assert.equal(f.ui.build.textContent, 'practice.rebuildGuide');
  }
});

test('lookup statuses have localized text for all five supported languages', () => {
  const src = readFileSync(join(__dirname, '../public/js/i18n.js'), 'utf8');
  for (const key of ['guideLookupUnconfirmed', 'guideLookupUsingLoaded', 'guideLookupRetry']) {
    const line = src.split('\n').find(line => line.includes("'practice." + key + "'"));
    assert.ok(line, key);
    const values = JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1));
    assert.equal(values.length, 5);
    assert.ok(values.every(s => typeof s === 'string' && s.trim()));
  }
});

test('切回練唱時，較晚收到的舊音高不會重設已開始唱的一輪', async () => {
  const f = fixture();
  const initialReply = f.defer();
  const revisitReply = f.defer();
  const initial = f.load();
  const revisit = f.load();
  revisitReply({ status: 'ready', guide: { algorithm: 'yin' } });
  await revisit;
  initialReply({ status: 'ready', guide: { algorithm: 'yin' } });
  await initial;
  assert.equal(f.calls.length, 2, '切回可再查，不被停滯的舊請求擋住');
  assert.deepEqual(f.actions, [['setGuide', 'song']]);
});

test('新的明確查詢取得進度後，舊遺失或失敗回覆不能覆蓋', async () => {
  for (const stale of ['missing', 'error']) {
    const f = fixture();
    const oldReply = f.defer();
    const progressReply = f.defer();
    const old = f.load();
    const retry = f.load();
    progressReply({ status: 'processing', job: { progress: 45 } });
    await retry;
    oldReply({ status: 'missing' }, stale === 'error' ? 503 : 200);
    await old;
    assert.equal(f.ctx.guideState.progress, 45);
    assert.equal(f.timers.length, 1);
    assert.deepEqual(f.warns, []);
  }
});

test('舊查詢在等轉繁字典時也不能蓋掉新的音高', async () => {
  const f = fixture();
  let release;
  let starts = 0;
  const dictionary = new Promise(resolve => { release = resolve; });
  f.ctx.AppShared.lyricS2T = {
    enabled: () => true,
    ensure: () => { starts++; return starts === 1 ? dictionary : Promise.resolve(); },
  };
  f.ctx.PracticeScoring.applyLyricText = () => false;
  f.reply(200, { status: 'ready', guide: { algorithm: 'old' } });
  const old = f.load();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts, 1);
  f.reply(200, { status: 'ready', guide: { algorithm: 'new' } });
  await f.load();
  release();
  await old;
  assert.equal(f.ctx.guideState.algorithm, 'new');
  assert.deepEqual(f.actions, [['setGuide', 'song']]);
});

function editedGuide() {
  const f = fixture({ status: 'ready', progress: 100, algorithm: 'yin' });
  const guide = { trackId: 'song', guideId: 'g1', notes: [{ midi: 63 }] };
  f.ctx.visible = true;
  f.ctx.snapshot = { valid: true, track: { id: 'song' }, playing: false };
  f.ctx.engine.getGuide = () => guide;
  f.ctx.feedback.reset = () => f.actions.push('reset');
  f.ctx.renderGuideState();
  return f;
}

const edited = { ok: true, status: 'stale', reason: 'lyrics-changed' };
const sameGuide = { ok: true, status: 'ready', guide: { trackId: 'song', guideId: 'g1' } };

test('returning idle after edits checks one local guide, shows rebuild, and recognizes undo without resetting the take', async () => {
  const f = editedGuide(), c = f.ctx;
  c.noteGuideEdit({ trackId: 'other' });
  await c.checkEditedGuide();
  assert.deepEqual(f.calls, []);
  c.noteGuideEdit({ trackId: 'song', offset: 500 });
  c.noteGuideEdit({ trackId: 'song', lyrics: 'new' });
  assert.deepEqual(f.calls, []);
  f.reply(200, edited);
  await c.checkEditedGuide();
  assert.equal(f.ui.status.textContent, 'practice.guideStale');
  assert.equal(f.ui.build.hidden, false);
  await c.checkEditedGuide();
  assert.deepEqual(f.calls, [['/api/practice/guides/song', 'GET']]);
  c.noteGuideEdit({ trackId: 'song' });
  f.reply(200, sameGuide);
  await c.checkEditedGuide();
  assert.equal(f.ui.build.hidden, true);
  assert.equal(c.guideState.status, 'ready');
  assert.deepEqual(f.actions, []);
});

test('a playing, active-input or hidden page does not inspect or replace a guide', async () => {
  const f = editedGuide(), c = f.ctx;
  c.noteGuideEdit({ trackId: 'song' });
  c.snapshot.playing = true;
  await c.checkEditedGuide();
  c.snapshot.playing = false;
  c.detector.mode = 'demo';
  await c.checkEditedGuide();
  c.detector.mode = 'off';
  c.visible = false;
  await c.checkEditedGuide();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.actions, []);
});

test('a late edit check cannot replace the current playback, source, song, view, or a newer edit', async () => {
  for (const interrupt of [
    c => { c.snapshot = { ...c.snapshot, playing: true }; },
    c => { c.detector.sourceRevision = 2; },
    c => { c.trackId = 'b'; c.guideState = { status: 'ready' }; },
    c => { c.visible = false; },
    c => { c.noteGuideEdit({ trackId: 'song', offset: 0 }); },
  ]) {
    const f = editedGuide(), c = f.ctx;
    c.noteGuideEdit({ trackId: 'song' });
    const reply = f.defer(), pending = c.checkEditedGuide();
    assert.equal(f.calls.length, 1);
    interrupt(c);
    reply(edited);
    await pending;
    assert.equal(c.guideState.status, 'ready');
    assert.equal(f.ui.build.hidden, true);
    assert.deepEqual(f.actions, []);
  }
});

test('only a confirmed lyrics change prompts a rebuild; failed checks keep the old guide and allow another check', async () => {
  const f = editedGuide(), c = f.ctx;
  c.noteGuideEdit({ trackId: 'song' });
  for (const [status, body] of [[500, {}], [200, { ...edited, ok: false }], [200, { ...edited, reason: 'other' }], [200, sameGuide]]) {
    f.reply(status, body);
    await c.checkEditedGuide();
    assert.equal(f.ui.build.hidden, true);
  }
  await c.checkEditedGuide();
  assert.equal(f.calls.length, 4);
  assert.deepEqual(f.actions, []);
});

test('live line ratings keep pending click targets and still update text, seek and guide replacement', () => {
  const start = source.indexOf('  function renderStats()');
  const end = source.indexOf('  function renderKey()', start);
  assert.ok(start >= 0 && end > start);
  const make = () => ({
    className: '', value: '', children: [], click: null,
    get textContent() { return this.value; },
    set textContent(text) { this.value = text; this.children = []; },
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.append(node); return node; },
    addEventListener(event, handler) { if (event === 'click') this.click = handler; },
  });
  const list = make(), seek = [];
  let guide = { lines: [{ text: '第一句', start: 1 }, { text: '下一句', start: 8 }] };
  let stats = { tiers: {}, techCount: {}, ratings: [] };
  const ctx = {
    renderedRatingLines: null, ui: { lines: list, tech: make() }, TIER_IDS: {}, $: () => null,
    document: { createElement: make }, renderScore() {},
    engine: { getGuide: () => guide, getStats: () => stats },
    window: { AppShared: { seekPracticeTo(at, opts) { seek.push([at, opts.resume]); } } },
  };
  runInNewContext(source.slice(start, end), ctx);
  ctx.renderStats();
  const [a, b] = list.children;
  stats = { ...stats, techCount: { LONG: 1 }, ratings: [{ line: 0, tag: 'PERFECT' }] };
  ctx.renderStats();
  assert.equal(list.children[0], a);
  assert.equal(list.children[1], b);
  assert.equal(a.children[1].textContent, 'PERFECT');
  assert.equal(a.className, 'is-perfect');
  assert.equal(b.children[1].textContent, '');
  b.click();
  assert.deepEqual(seek, [[7, true]]);
  // Simplified/traditional conversion mutates the line text; a rewind clears offset ratings.
  guide.lines[0].text = '新的文字';
  stats = { ...stats, ratings: [] };
  ctx.renderStats();
  assert.equal(list.children[0], a);
  assert.equal(a.children[0].textContent, '新的文字');
  assert.equal(a.children[1].textContent, '');
  assert.equal(a.className, '');
  // A new guide can use the same visible text but a different start.
  guide = { lines: [{ text: '新的文字', start: 14 }] };
  ctx.renderStats();
  assert.notEqual(list.children[0], a);
  assert.equal(list.children.length, 1);
  list.children[0].click();
  assert.deepEqual(seek, [[7, true], [13, true]]);
  guide = null;
  ctx.renderStats();
  assert.equal(list.children.length, 0);
});
