'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const helper = read('server/utils/helpers.js');
const engine = read('server/services/lyrics-engine.js');
const health = read('server/services/provider-health.js');
const section = (source, start, stop) => {
  const from = source.indexOf(start);
  const to = source.indexOf(stop, from + 1);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
};
const flush = () => new Promise(setImmediate);
const hit = [{ duration: 60, syncedLyrics: '[00:01.00]fixture' }];

function fixture(plans) {
  let now = 0, seq = 0;
  const jobs = new Map(), requests = [], updates = [];
  const timerApi = {
    setTimeout(fn, ms) { jobs.set(++seq, { fn, at: now + ms }); return seq; },
    clearTimeout(id) { jobs.delete(id); },
  };
  async function advance(to) {
    await flush();
    for (;;) {
      const next = [...jobs].filter(([, job]) => job.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      jobs.delete(next[0]); now = next[1].at; next[1].fn(); await flush();
    }
    now = to; await flush();
  }
  const deferred = (request, phase, resolve, reject) => {
    request.phase = phase;
    const abort = () => {
      request.signal.removeEventListener('abort', abort);
      request.phase = 'aborted';
      request.closedAt = now;
      reject(request.signal.reason);
    };
    request.finish = (value) => {
      request.signal.removeEventListener('abort', abort);
      if (request.phase === 'aborted') return;
      request.phase = 'closed'; request.closedAt = now; resolve(value);
    };
    if (request.signal.aborted) abort();
    else request.signal.addEventListener('abort', abort, { once: true });
  };
  async function mockFetch(url, options) {
    assert.match(url, /^https:\/\/lrclib\.net\/api\/search\?/);
    assert.ok(!Object.hasOwn(options, 'keepTimeoutThroughJson'), 'internal option must not be passed to fetch');
    const plan = plans[requests.length];
    assert.ok(plan, 'unexpected request');
    const request = { url, signal: options.signal, startedAt: now, phase: 'headers', reads: 0 };
    requests.push(request);
    if (plan === 'headers-stall') return new Promise((resolve, reject) => deferred(request, 'headers', resolve, reject));
    const status = typeof plan === 'number' ? plan : 200;
    const response = {
      ok: status === 200, status,
      body: { destroy() { request.phase = 'destroyed'; request.closedAt = now; } },
      async json() {
        request.reads++;
        if (plan === 'body-stall' || plan === 'late-headers') return new Promise((resolve, reject) => deferred(request, 'body', resolve, reject));
        request.phase = 'closed'; request.closedAt = now;
        if (plan === 'malformed') throw new SyntaxError('invalid fixture JSON');
        return plan === 'hit' ? hit : [];
      },
    };
    if (plan === 'late-headers') {
      return new Promise((resolve, reject) => {
        deferred(request, 'headers', resolve, reject);
        timerApi.setTimeout(() => request.finish(response), 8000);
      });
    }
    return response;
  }
  const module = { exports: {} };
  vm.runInNewContext(helper, {
    module, ...timerApi, AbortController,
    require(id) { assert.equal(id, 'node-fetch'); return mockFetch; },
  });
  const providerTransport = { current: null, getStore() { return this.current; }, run(context, fn) { this.current = context; return fn(); } };
  const date = { now: () => now };
  const healthModule = { exports: {} };
  vm.runInNewContext(health, { module: healthModule, ...timerApi, Date: date });
  const providerHealth = new healthModule.exports.ProviderHealthRegistry();
  const transport = section(engine, 'const ISSUE_PRIORITY', 'const { romanize');
  const lookup = section(engine, '  static async searchLrclib(', '  // 來源 4: 網易雲音樂');
  const progressive = section(engine, '  static async _searchAllSourcesProgressive(', '  /**\n');
  const sandbox = {
    asProvider: null,
    transportFetch: module.exports.fetchWithTimeout, providerTransport, providerHealth,
    Date: date, URLSearchParams, cleanQuery: (value) => value, APP_USER_AGENT: 'fixture', DURATION_TOLERANCE: 5,
    pickerMemo: new Map(), PICKER_MEMO_MAX: 50, BRIEF_MEMO_TTL_MS: 120000,
    LYRICS_SOURCE_PRIORITY: ['lrclib'], PICKER_SOURCE_LABELS: {}, lrcredClient: { coolingDown: () => false },
    log: { info() {}, warn() {} },
  };
  const lookupClass = vm.runInNewContext(transport + '\nasProvider = runProvider;\n(class LyricsEngine {\n' + lookup + progressive + '\n' +
    "static _pickerSources(...args) { return [{ name: 'lrclib', fn: () => this.searchLrclib(...args) }]; }\n" +
    "static _pickerCandidate(_name, _title, outcome) { return outcome.result; }\n" +
    "static scoreMatch() { return 1; }\n" +
    "static _isDuplicatePickerCandidate() { return false; }\n" +
    "static _collectPickerCandidates(settled) { return settled.flatMap(entry => entry.outcome.result ? [{ ...entry.outcome.result, preview: [] }] : []); }\n" +
    '})', sandbox);
  return {
    advance, providerTransport, updates, requests, jobs,
    fetch: (options) => module.exports.fetchWithTimeout('https://lrclib.net/api/search?q=fixture', options, 12000),
    // 跟正式流程一樣包在 runProvider 裡：沒有歌詞又遇到異常時會丟出帶 issue 的錯誤
    lookup: () => sandbox.asProvider(() => lookupClass.searchLrclib('Fixture Artist', 'Fixture Song', 60)),
    progressive: (signal) => lookupClass._searchAllSourcesProgressive('Fixture Artist', 'Fixture Song', 60, {
      signal, onUpdate: ({ status }) => updates.push([now, status]),
    }),
  };
}

test('LRCLIB JSON closes each stalled body at its original deadline and uses only the existing four lookups', async () => {
  const f = fixture(['body-stall', 'body-stall', 'body-stall', 'body-stall']);
  const pending = f.lookup();
  pending.catch(() => {});
  await f.advance(11999);
  assert.deepEqual(f.requests.map(r => r.phase), ['body']);
  await f.advance(12000);
  assert.deepEqual(f.requests.map(r => r.phase), ['aborted', 'body']);
  await f.advance(48000);
  await assert.rejects(pending, { code: 'PROVIDER_TIMEOUT', issue: 'timeout' });
  assert.deepEqual(f.requests.map(r => r.closedAt), [12000, 24000, 36000, 48000]);
  assert.ok(f.requests.every(r => r.signal.aborted && r.reads === 1));
  assert.equal(new Set(f.requests.map(r => r.url)).size, 4);
  assert.equal(f.jobs.size, 0);
});

test('late headers leave only the remainder of the existing 12s deadline for the body', async () => {
  const f = fixture(['late-headers', 'hit']);
  const pending = f.lookup();
  await f.advance(7999);
  assert.equal(f.requests[0].phase, 'headers');
  await f.advance(8000);
  assert.equal(f.requests[0].phase, 'body');
  await f.advance(11999);
  assert.equal(f.requests[0].phase, 'body');
  await f.advance(12000);
  assert.equal(f.requests[0].phase, 'aborted');
  assert.equal(f.requests[0].closedAt, 12000);
  assert.equal((await pending).source, 'lrclib');
  assert.equal(f.jobs.size, 0);
});

test('LRCLIB 7s partial picker outcome is unchanged and live work still closes at 12s', async () => {
  const f = fixture(['body-stall', 'hit']);
  const delivered = f.progressive();
  await f.advance(7000);
  assert.equal((await delivered).length, 0);
  assert.deepEqual(f.updates, [[0, 'start'], [7000, 'timeout']]);
  assert.equal(f.requests[0].phase, 'body');
  await f.advance(12000);
  assert.equal(f.requests[0].closedAt, 12000);
  assert.equal(f.requests[1].phase, 'closed');
  assert.deepEqual(f.updates, [[0, 'start'], [7000, 'timeout']], 'late result cannot repaint last chooser');
  assert.equal(f.jobs.size, 0);
});

test('closing picker still stops delivery, and does not leave the abandoned body after the original deadline', async () => {
  const f = fixture(['body-stall', 'hit']);
  const controller = new AbortController();
  const delivered = f.progressive(controller.signal);
  await f.advance(100);
  controller.abort();
  assert.equal((await delivered).length, 0);
  assert.equal(f.requests[0].phase, 'body', 'UI cancellation never assumed ownership of producer');
  assert.deepEqual(f.updates, [[0, 'start']]);
  await f.advance(12000);
  assert.equal(f.requests[0].phase, 'aborted');
  assert.equal(f.requests[1].phase, 'closed');
  assert.deepEqual(f.updates, [[0, 'start']]);
});

test('LRCLIB header deadline, correct result and fallback order stay intact', async () => {
  const f = fixture(['headers-stall', 'malformed', 'hit']);
  const pending = f.lookup();
  await f.advance(12000);
  const result = await pending;
  assert.equal(result.lyrics, hit[0].syncedLyrics);
  assert.equal(result.durationVerified, true);
  assert.deepEqual(f.requests.map(r => r.phase), ['aborted', 'closed', 'closed']);
  assert.deepEqual(f.requests.map(r => r.startedAt), [0, 12000, 12000]);
  assert.deepEqual(f.requests.map(r => r.reads), [0, 1, 1]);
  assert.ok(f.requests[0].url.includes('duration=60'));
  assert.ok(f.requests[1].url.includes('track_name=Fixture+Song'));
  assert.ok(!f.requests[1].url.includes('duration='));
  assert.ok(f.requests[2].url.includes('q=Fixture%20Artist%20Fixture%20Song'));
  assert.equal(f.providerTransport.current.issue, 'timeout');
  assert.equal(f.jobs.size, 0);
});

test('failed LRCLIB HTTP bodies are not read, are closed, and preserve 404 versus service failure and healthy fallback', async () => {
  for (const status of [404, 503]) {
    const f = fixture([status, 'hit']);
    assert.equal((await f.lookup()).source, 'lrclib');
    assert.deepEqual(f.requests.map(r => r.phase), ['destroyed', 'closed']);
    assert.deepEqual(f.requests.map(r => r.reads), [0, 1]);
    assert.equal(f.providerTransport.current.issue, status === 503 ? 'source_error' : 'no_match');
    assert.equal(f.jobs.size, 0);
  }
});

test('normal JSON success and malformed body fallback release the deadline without a spurious provider failure', async () => {
  const f = fixture(['malformed', 'hit']);
  assert.equal((await f.lookup()).lyrics, hit[0].syncedLyrics);
  assert.equal(f.jobs.size, 0);
  assert.ok(f.requests.every(r => !r.signal.aborted));
});

test('ordinary helper users still settle at headers, and an opt-in success detaches the external abort listener', async () => {
  const f = fixture(['body-stall', 'hit']);
  const before = await f.fetch({});
  assert.equal(f.jobs.size, 0);
  const unbounded = before.json();
  await f.advance(12000);
  assert.equal(f.requests[0].signal.aborted, false);
  f.requests[0].finish([]);
  await unbounded;
  const c = new AbortController();
  const after = await f.fetch({ keepTimeoutThroughJson: true, signal: c.signal });
  assert.equal(f.jobs.size, 1);
  assert.equal((await after.json())[0].syncedLyrics, hit[0].syncedLyrics);
  assert.equal(f.jobs.size, 0);
  c.abort();
  assert.equal(f.requests[1].signal.aborted, false);
});
