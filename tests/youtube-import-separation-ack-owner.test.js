'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const src = (p) => readFileSync(path.join(__dirname, '..', p), 'utf8');
function cut(source, begin, end) {
  const a = source.indexOf(begin);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}
const importer = cut(src('public/js/app-youtube-import.js'),
  '  async function separateImportedTrack(', '  function queueYouTubeImport(');
const progressClient = cut(src('public/js/ai-separation-client.js'),
  '  function normalizePercent(', '  async function getBundleStatus(');
function promisePair() {
  let settle;
  const waiting = new Promise((resolve) => { settle = resolve; });
  return { waiting, settle };
}
async function turn() { for (let i = 0; i < 12; i++) await Promise.resolve(); }

function fixture() {
  const reply = promisePair();
  const requested = [];
  const lookups = [];
  const disposals = [];
  const timers = new Set();
  const handlers = new Map();
  const conn = new Set();
  let connected = true;
  const socket = {
    connected: () => connected,
    on(k, fn) { if (k === 'connection-change') conn.add(fn); else handlers.set(k, fn); },
    off(k, fn) { if (k === 'connection-change') conn.delete(fn); },
  };
  const client = new Function('SocketClient', 't',
    'const states=new Map(), subscribers=new Set();\n' + progressClient
    + '\nreturn { subscribe, size:()=>subscribers.size };')(socket, (key) => key);

  const scope = {
    window: { AiSeparation: {
      ensureReady: async () => true, label: (row) => row.stage, subscribe: client.subscribe,
    } },
    SocketClient: socket,
    PinAuth: { fetchWithPin(url, options) { requested.push([url, options.method]); return reply.waiting; } },
    fetch: async (url) => { lookups.push(url); return { ok: true, json: async () => ({ jobs: [] }) }; },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: (fn) => { timers.add(fn); return fn; },
    clearTimeout: (fn) => { timers.delete(fn); disposals.push('timer'); },
    t: (key) => key, tr: (value) => value, formatNumber: String,
    updateJob: Object.assign, separationStartError: (body) => body.error,
  };
  const start = new Function(...Object.keys(scope), importer + '\nreturn separateImportedTrack;')(...Object.values(scope));
  const job = {};
  const result = { state: 'pending' };
  const completion = start(job, { id: 'song-a' }).then(
    () => { result.state = 'done'; },
    (error) => { result.state = 'failed'; result.message = error.message; result.code = error.code; },
  );
  return {
    result, requested, lookups, completion, job, timers, disposals,
    listeners: () => client.size() + conn.size,
    event(stage, jobId, detail = {}) {
      handlers.get('separation:progress')({ trackId: 'song-a', stage, jobId, progress: 5, ...detail });
    },
    ack(jobId, ok = true) { reply.settle({ ok, json: async () => ok ? { ok: true, jobId } : { ok: false, error: 'ALREADY_PROCESSING' } }); },
    change(value) { connected = value; for (const listener of conn) listener(value); },
  };
}
function cleaned(h) {
  assert.equal(h.listeners(), 0);
  assert.equal(h.timers.size, 0);
  assert.deepEqual(h.disposals, ['timer']);
  assert.deepEqual(h.requested, [['/api/library/song-a/separate', 'POST']]);
}

for (const stage of ['done', 'error']) {
  test('old ' + stage + ' before B ACK cannot finish the new separation of the same song', async () => {
    const h = fixture();
    await turn();
    h.event(stage, 'job-a', { errorMessage: 'old result' });
    h.event('preparing', 'job-b');
    h.ack('job-b');
    await turn();
    assert.equal(h.result.state, 'pending');
    assert.equal(h.listeners(), 2);
    h.event('error', 'job-b', { errorMessage: 'actual new failure' });
    await h.completion;
    assert.equal(h.result.message, 'actual new failure');
    assert.deepEqual(h.lookups, []);
    cleaned(h);
  });
}

test('a genuine B terminal before its ACK still settles B, ahead of any reconnect lookup', async () => {
  const h = fixture();
  await turn();
  h.change(false);
  h.change(true);
  h.event('error', 'job-a', { errorMessage: 'old result' });
  h.event('done', 'job-b');
  h.ack('job-b');
  await h.completion;
  assert.equal(h.result.state, 'done');
  assert.deepEqual(h.lookups, []);
  cleaned(h);
});

test('the accepted B can also fail before its own ACK', async () => {
  const h = fixture();
  await turn();
  h.event('done', 'job-a');
  h.event('error', 'job-b', { errorMessage: 'fast new failure' });
  h.ack('job-b');
  await h.completion;
  assert.equal(h.result.message, 'fast new failure');
  cleaned(h);
});

test('a queued null ACK keeps the original first-terminal convention', async () => {
  const h = fixture();
  await turn();
  h.event('queued', 'queued-job-b');
  assert.equal(h.job.postActionKey, 'import.separation.queued');
  h.event('done', 'queued-job-b');
  h.event('cancelled', 'older-job-a'); // the actual shared client strips identity on cancellation
  h.ack(null);
  await h.completion;
  assert.equal(h.result.state, 'done');
  cleaned(h);
});

test('legacy cancellation without an exposed job identity still settles after acceptance', async () => {
  const h = fixture();
  await turn();
  h.event('cancelled', 'job-b');
  h.ack('job-b');
  await h.completion;
  assert.equal(h.result.code, 'SEPARATION_CANCELLED');
  cleaned(h);
});

test('a rejected POST still wins over a racing terminal and removes listeners', async () => {
  const h = fixture();
  await turn();
  h.event('done', 'job-a');
  h.ack(null, false);
  await h.completion;
  assert.equal(h.result.message, 'ALREADY_PROCESSING');
  cleaned(h);
});

test('an identified old terminal remains ignored after the ACK as before', async () => {
  const h = fixture();
  await turn();
  h.ack('job-b');
  await turn();
  h.event('done', 'job-a');
  await turn();
  assert.equal(h.result.state, 'pending');
  h.event('done', 'job-b');
  await h.completion;
  assert.equal(h.result.state, 'done');
  cleaned(h);
});
