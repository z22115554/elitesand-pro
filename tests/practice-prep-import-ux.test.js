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
