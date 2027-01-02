'use strict';
require('./audit-imports.test');
require('./import-process-tree.test');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { mapConcurrent } = require('../server/utils/map-concurrent');
const silentLog = new Proxy({}, { get: () => () => {} });
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
// Production loads the lyrics engine once. Reuse only its read-only OpenCC
// converters across fixture VMs, keeping each search cache and provider local.
const converterCache = new Map();
const openCC = {
  Converter(options) {
    const key = JSON.stringify(options);
    if (!converterCache.has(key)) converterCache.set(key, require('opencc-js').Converter(options));
    return converterCache.get(key);
  },
};
function loadModule(relative, overrides = {}) {
  if (relative === 'server/services/lyrics-engine.js') overrides = { 'opencc-js': openCC, ...overrides };
  const filename = path.resolve(__dirname, '..', relative);
  const realRequire = createRequire(filename);
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, exports: module.exports,
    require: id => Object.hasOwn(overrides, id) ? overrides[id] : realRequire(id),
    __dirname: path.dirname(filename), __filename: filename,
    Buffer, URL, URLSearchParams, AbortController, console,
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout,
    process: { env: process.env, platform: process.platform, cwd: () => process.cwd(), on() {} },
  }, { filename });
  return module.exports;
}
function lyricsFixture(fetch = async () => { throw new Error('unexpected network call'); }, keep = [], options = {}) {
  const events = [];
  const { LyricsEngine: engine, lrcredClient } = loadModule('server/services/lyrics-engine.js', {
    '../utils/helpers': { fetchWithTimeout: fetch },
    '../utils/logger': { createLogger: () => silentLog },
    './json-store': { createJsonStore: () => ({ load: () => options.stored || [], save() {} }) },
    './romanizer': options.romanizer || { needsRomanization: () => false },
    '../utils/load-config': {},
    './usage-telemetry': { recordLyricSource: (...args) => events.push(args), recordOutcome: (...args) => events.push(args) },
  });
  for (const method of ['searchBetterLyrics', 'searchPaxsenix', 'searchKugou', 'searchQQMusic', 'searchLrclib', 'searchNetease', 'lookupLrcRed']) {
    if (!keep.includes(method)) engine[method] = async () => null;
  }
  return { engine, events, lrcredClient };
}
const hit = (text = 'hello') => ({ lyrics: `[00:01.00]${text}`, type: 'lrc', source: 'betterlyrics' });

const outcomes = events => events.filter(([family]) => family === 'lyrics');
test('歌詞失敗分類：空結果與來源異常分開，HTTP、DNS、逾時、壞回應不洩漏原始錯誤', async () => {
  for (const [reason, fetch] of [
    ['no_match', async () => ({ ok: false, status: 404 })],
    ['no_match', async () => ({ ok: true, json: async () => [] })],
    ['source_error', async () => ({ ok: false, status: 429 })],
    ['source_error', async () => ({ ok: false, status: 503 })],
    ['source_error', async () => ({ ok: true, json: async () => { throw new SyntaxError('secret'); } })],
    ['source_error', async () => ({ ok: true, json: async () => ({ error: 'secret' }) })],
    ['timeout', async () => ({ ok: false, status: 504 })],
    ['timeout', async () => { throw Object.assign(new Error('secret'), { code: 'ETIMEDOUT' }); }],
    ['network', async () => { throw Object.assign(new Error('secret'), { cause: { code: 'ENOTFOUND' } }); }],
  ]) {
    const { engine, events } = lyricsFixture(fetch, ['searchLrclib']);
    const run = () => engine.search('Artist', 'secret', 120, false);
    await Promise.all([run(), run(), run()]);
    assert.deepEqual(outcomes(events), [['lyrics', false, reason]]);
    assert.doesNotMatch(JSON.stringify([events, engine.getProviderHealth()]), /secret/);
    await run();
    assert.equal(outcomes(events).length, reason === 'no_match' ? 1 : 2);
  }
});

test('歌詞失敗分類：只有 BetterLyrics 未設金鑰的 401 是一般未命中', async () => {
  const original = process.env.BETTERLYRICS_API_KEY;
  try {
    for (const [key, reason] of [['', 'no_match'], ['fixture', 'source_error']]) {
      process.env.BETTERLYRICS_API_KEY = key;
      const { engine, events } = lyricsFixture(async () => ({ ok: false, status: 401 }), ['searchBetterLyrics']);
      await engine.search('A', 'B', 180, false);
      assert.deepEqual(outcomes(events), [['lyrics', false, reason]]);
    }
  } finally {
    if (original === undefined) delete process.env.BETTERLYRICS_API_KEY;
    else process.env.BETTERLYRICS_API_KEY = original;
  }
});

test('歌詞失敗分類：後續命中仍成功，多種異常固定採逾時、網路、來源的順序', async () => {
  const { engine, events } = lyricsFixture();
  engine.searchBetterLyrics = async () => { throw new Error('bad response'); };
  engine.searchPaxsenix = async () => { throw Object.assign(new Error(), { code: 'ECONNRESET' }); };
  engine.searchKugou = async () => { throw Object.assign(new Error(), { code: 'PROVIDER_TIMEOUT' }); };
  engine.searchQQMusic = async () => hit();
  await engine.search('Artist', 'First', 120, false);
  engine.searchQQMusic = async () => null;
  await engine.search('Artist', 'Second', 120, false);
  engine.searchKugou = async () => null;
  await engine.search('Artist', 'Third', 120, false);
  assert.deepEqual(outcomes(events), [['lyrics', true], ['lyrics', false, 'timeout'], ['lyrics', false, 'network']]);
});

test('歌詞失敗分類：來源全部冷卻時不記來源 miss，也不寫負快取', async () => {
  const { engine, events } = lyricsFixture();
  for (const key of ['searchBetterLyrics','searchPaxsenix','searchKugou','searchQQMusic','searchLrclib','searchNetease','lookupLrcRed']) {
    engine[key] = async () => { throw new Error('offline'); };
  }
  for (let i = 0; i < 3; i++) await engine.search('Artist', 'Pause ' + i, 120, false);
  events.length = 0;
  await engine.search('Artist', 'Paused', 120, false);
  assert.deepEqual(events, [['lyrics', false, 'source_error']]);
  engine.resetProviderHealth();
  engine.searchBetterLyrics = async () => hit();
  assert.ok(await engine.search('Artist', 'Paused', 120, false));
});

test('歌詞失敗分類：網易雲異常的空回應不可重用成正常未命中', async () => {
  let calls = 0;
  const { engine, events } = lyricsFixture(async () => { calls++; return { ok: false, status: 503 }; }, ['searchNetease']);
  await engine.search('Artist', 'Retry', 120, false);
  const before = calls;
  await engine.search('Artist', 'Retry', 120, false);
  assert.ok(before > 0 && calls > before);
  assert.deepEqual(outcomes(events), [['lyrics', false, 'source_error'], ['lyrics', false, 'source_error']]);
});

test('歌詞失敗分類：lrc.red 忙碌與正常用完請求額度分開', async () => {
  for (const [reason, expected] of [['busy', 'source_error'], ['cooldown', 'source_error'], ['budget', 'no_match']]) {
    const { engine, events, lrcredClient } = lyricsFixture(undefined, ['lookupLrcRed']);
    lrcredClient.search = async () => { throw Object.assign(new Error(), { code: 'LRCRED_SKIP', reason }); };
    await engine.search('Artist', 'Song', 120, false);
    assert.deepEqual(outcomes(events), [['lyrics', false, expected]]);
  }
});

test('歌詞失敗分類：合併中的非預期解析例外只記一筆 other 並傳回錯誤', async () => {
  const { engine, events } = lyricsFixture();
  engine.searchBetterLyrics = async () => hit();
  engine.parseByType = () => { throw new Error('parse failed'); };
  await Promise.all([1, 2].map(() => assert.rejects(engine.search('A', 'B', 150, false), /parse failed/)));
  assert.deepEqual(outcomes(events), [['lyrics', false, 'other']]);
});

test('concurrent identical lyric searches share requests, parsing and telemetry; completed hits stay cached', async () => {
  const { engine, events } = lyricsFixture();
  const gate = deferred(); let calls = 0, parses = 0;
  const parse = engine.parseLrc;
  engine.parseLrc = (...args) => { parses++; return parse.call(engine, ...args); };
  engine.searchBetterLyrics = async () => { calls++; await gate.promise; return hit(); };
  const jobs = Array.from({ length: 6 }, () => engine.search('Artist', 'Song', 120, false));
  await tick(); assert.equal(calls, 1); gate.resolve();
  const results = await Promise.all(jobs);
  assert.ok(results.every(result => result === results[0]));
  // 命中的是逐句歌詞，所以還會問一次 lrc.red 有沒有逐字版（沒有）：betterlyrics 命中、lrcred 未命中、整體結果各記一筆。
  assert.equal(parses, 1); assert.equal(events.length, 3);
  assert.equal(await engine.search('Artist', 'Song', 120, false), results[0]);
  assert.equal(calls, 1);
});

test('concurrent misses run the quality-first waterfall once and retain the negative cache', async () => {
  const { engine } = lyricsFixture(); const order = [];
  for (const [method, label] of [['searchBetterLyrics','betterlyrics'], ['searchPaxsenix','paxsenix'], ['searchKugou','kugou'], ['searchQQMusic','qqmusic'], ['searchLrclib','lrclib'], ['searchNetease','netease']]) {
    engine[method] = async () => { order.push(label); return null; };
  }
  await Promise.all(Array.from({ length: 6 }, () => engine.search('Artist', 'Song', 120, false)));
  // 網易雲這一格會被問兩次：LRCLIB 之前先問逐字版（YRC／AMLL），最後再問一次逐句版。
  assert.deepEqual(order, ['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'netease', 'lrclib', 'netease']);
  assert.equal(await engine.search('Artist', 'Song', 120, false), null);
  assert.equal(order.length, 7);
});

test('same-duration requests share provider work without sharing generated readings', async () => {
  const lyrics = '[00:01.00]<500>かな<0,500>';
  const conversion = deferred();
  let calls = 0, conversions = 0;
  const { engine, events } = lyricsFixture(undefined, [], { romanizer: {
    needsRomanization: () => true,
    async addRomanization(lines) {
      conversions++;
      await conversion.promise;
      return lines.map((line) => ({
        ...line, phonetic: 'kana', xieyin: 'generated', words: line.words.map((word) => ({
          ...word, phonetic: 'kana', xieyin: 'generated',
        })),
      }));
    },
  } });
  engine.searchBetterLyrics = async () => { calls++; await tick(); return { lyrics, type: 'krc', source: 'betterlyrics' }; };
  const [raw, otherRecording, enriched, simultaneous] = await Promise.all([
    engine.search('A', 'S', 100, false), engine.search('A', 'S', 101, false),
    engine.search('A', 'S', 100, true), engine.search('A', 'S', 100, true),
  ]);
  assert.equal(calls, 2);
  assert.equal(conversions, 1);
  assert.deepEqual(outcomes(events), [['lyrics', true], ['lyrics', true]]);
  assert.equal(enriched, simultaneous);
  assert.notEqual(raw.parsedLyrics, enriched.parsedLyrics);
  assert.notEqual(raw.parsedLyrics[0].words[0], enriched.parsedLyrics[0].words[0]);
  assert.equal(enriched.parsedLyrics[0].phonetic, '');
  conversion.resolve();
  await tick();
  assert.equal(enriched.parsedLyrics[0].phonetic, 'kana');
  assert.equal(enriched.parsedLyrics[0].words[0].xieyin, 'generated');
  assert.equal(raw.parsedLyrics[0].phonetic, '');
  assert.equal(raw.parsedLyrics[0].words[0].xieyin, undefined);
  assert.equal(otherRecording.parsedLyrics[0].phonetic, '');
  assert.equal(await engine.search('A', 'S', 100, true), enriched);
  assert.equal(await engine.search('A', 'S', 100, false), raw);
  assert.equal(calls, 2);
});

test('both reading modes reuse a completed match and a definitive no-match', async () => {
  const { engine } = lyricsFixture();
  let calls = 0;
  engine.searchBetterLyrics = async (_artist, title) => {
    calls++;
    return title.startsWith('Hit') ? hit(title) : null;
  };
  for (const [first, second] of [[true, false], [false, true]]) {
    const title = 'Hit ' + first;
    assert.ok(await engine.search('Artist', title, 180, first));
    assert.ok(await engine.search('Artist', title, 180, second));
  }
  assert.equal(calls, 2);
  assert.equal(await engine.search('Artist', 'Miss', 180, false), null);
  assert.equal(await engine.search('Artist', 'Miss', 180, true), null);
  assert.equal(calls, 3);
});

test('the old combined cache key is reused only in its original reading mode', async () => {
  const lyrics = '[00:01.00]<500>かな<0,500>';
  const cached = {
    result: {
      lyrics, type: 'krc', source: 'betterlyrics',
      parsedLyrics: [{ time: 1000, text: 'かな', phonetic: 'kana', words: [{ text: 'かな', xieyin: 'legacy reading' }] }],
    },
    timestamp: Date.now(),
  };
  const { engine, events } = lyricsFixture(undefined, [], { stored: [['v11-krc-spaces:Artist - Song:180:true', cached]] });
  let calls = 0;
  engine.searchBetterLyrics = async () => {
    calls++;
    return { lyrics, type: 'krc', source: 'betterlyrics' };
  };
  assert.equal((await engine.search('Artist', 'Song', 180, true)).parsedLyrics[0].words[0].xieyin, 'legacy reading');
  assert.equal(calls, 0);
  assert.deepEqual(events, []);
  assert.equal((await engine.search('Artist', 'Song', 180, false)).parsedLyrics[0].words[0].xieyin, undefined);
  assert.equal((await engine.search('Artist', 'Song', 180, true)).parsedLyrics[0].words[0].xieyin, undefined);
  assert.equal(calls, 1);
});

test('ambiguous display labels cannot share results across different artist and title pairs', async () => {
  const { engine } = lyricsFixture();
  let calls = 0;
  engine.searchBetterLyrics = async (artist) => { calls++; return hit(artist); };
  const first = await engine.search('Ada - Bea', 'Cleo', 180, false);
  const second = await engine.search('Ada', 'Bea - Cleo', 180, false);
  assert.equal(calls, 2);
  assert.notEqual(first.lyrics, second.lyrics);
});

test('transient provider errors are not negatively cached and can be retried', async () => {
  const { engine } = lyricsFixture(); let calls = 0;
  engine.searchBetterLyrics = async () => { if (++calls === 1) throw new Error('temporary'); return hit(); };
  assert.equal(await engine.search('A', 'S', 100, false), null);
  assert.ok(await engine.search('A', 'S', 100, false)); assert.equal(calls, 2);
});

test('clearing the cache isolates old in-flight searches without removing a newer search', async () => {
  const { engine } = lyricsFixture(); const old = deferred(), fresh = deferred(); let calls = 0;
  engine.searchBetterLyrics = async () => (++calls === 1 ? old.promise : fresh.promise);
  const first = engine.search('A', 'S', 100, false); await tick(); engine.clearCache();
  const second = engine.search('A', 'S', 100, false); await tick();
  old.resolve(hit('old')); await first;
  const third = engine.search('A', 'S', 100, false); await tick(); assert.equal(calls, 2);
  fresh.resolve(hit('fresh')); const result = await second;
  assert.equal(await third, result); assert.equal(await engine.search('A', 'S', 100, false), result);
  assert.match(result.lyrics, /fresh/);
});

function tokenFixture(fetch) {
  return loadModule('server/services/lyrics-engine.js', {
    '../utils/helpers': { fetchWithTimeout: fetch }, '../utils/logger': { createLogger: () => silentLog },
    './json-store': { createJsonStore: () => ({ load: () => [], save() {} }) },
    './romanizer': { needsRomanization: () => false }, '../utils/load-config': {},
    './usage-telemetry': { recordLyricSource() {}, recordOutcome() {} },
  }).LyricsEngine;
}

test('ESP-020: LRCLIB ignores unrelated songs with matching durations', async () => {
  const engine = tokenFixture(async () => ({ ok: true, status: 200, json: async () => [{ artistName: 'Wrong Artist', trackName: 'Unrelated Song', duration: 120, syncedLyrics: '[00:01.00]wrong' }] }));
  assert.equal(await engine.searchLrclib('Correct Artist', 'Target Song', 120), null);
});

test('ESP-039: swallowed HTTP failures are retried rather than cached as no lyrics', async () => {
  let calls = 0;
  const engine = tokenFixture(async () => { calls++; return { ok: false, status: 503, json: async () => ({}) }; });
  for (const method of ['searchBetterLyrics', 'searchPaxsenix', 'searchKugou', 'searchQQMusic', 'searchNetease']) engine[method] = async () => null;
  await engine.search('Correct Artist', 'Target Song', 120, false);
  const first = calls; assert.ok(first > 0);
  await engine.search('Correct Artist', 'Target Song', 120, false);
  assert.ok(calls > first);
});

test('ESP-021: background romanization does not broadcast to an unrelated current song', async () => {
  const events = [];
  const mod = loadModule('server/services/lyrics-engine.js', {
    '../utils/logger': { createLogger: () => silentLog },
    './json-store': { createJsonStore: () => ({ load: () => [], save() {} }) },
    './romanizer': { addRomanization: async lines => lines.map(line => ({ ...line, phonetic: 'reading' })) },
  });
  mod.setIo({ emit: (...args) => events.push(args) });
  const lines = [{ time: 1000, text: 'new import' }];
  await mod.LyricsEngine._asyncRomanize(lines, 'lrc', 'other song');
  assert.equal(lines[0].phonetic, 'reading'); assert.deepEqual(events, []);
});
const jwt = 'eyJheader.payload.signature';
test('cold concurrent Apple token requests fetch one HTML/JS pair and reuse the token', async () => {
  let calls = 0; const gate = deferred();
  const engine = tokenFixture(async url => {
    calls++; await gate.promise;
    return { ok: true, text: async () => url.endsWith('.js') ? jwt : '<script src="/index~one.js"></script>' };
  });
  const jobs = Array.from({ length: 5 }, () => engine.getAppleMusicToken());
  await tick(); assert.equal(calls, 1); gate.resolve();
  assert.ok((await Promise.all(jobs)).every(value => value === jwt));
  assert.equal(calls, 2); assert.equal(await engine.getAppleMusicToken(), jwt); assert.equal(calls, 2);
});

test('failed Apple token refresh is shared only while pending and the next request retries', async () => {
  let calls = 0;
  const engine = tokenFixture(async url => {
    const number = ++calls; await tick();
    return { ok: number !== 1, text: async () => url.endsWith('.js') ? jwt : '<script src="/index~one.js"></script>' };
  });
  assert.deepEqual(await Promise.all([engine.getAppleMusicToken(), engine.getAppleMusicToken()]), [null, null]);
  assert.equal(calls, 1); assert.equal(await engine.getAppleMusicToken(), jwt); assert.equal(calls, 3);
});

test('LRCLIB avoids duplicate URLs while preserving fallback order and duration verification', async () => {
  const urls = [];
  const engine = tokenFixture(async url => { urls.push(url); return { ok: true, json: async () => [] }; });
  assert.equal(await engine.searchLrclib('', 'Song', 0), null);
  assert.deepEqual(urls, ['https://lrclib.net/api/search?track_name=Song', 'https://lrclib.net/api/search?q=Song']);
  urls.length = 0;
  assert.equal(await engine.searchLrclib('Artist', 'Song', 120), null); assert.equal(urls.length, 4);
  const matched = tokenFixture(async () => ({ ok: true, json: async () => [{ artistName: 'Artist', trackName: 'Song', duration: 122, syncedLyrics: '[00:01.00]hello' }] }));
  const result = await matched.searchLrclib('Artist', 'Song', 120);
  assert.equal(result.durationVerified, true); assert.equal(result.type, 'lrc');
});

test('bounded mapping preserves input order and never exceeds two active jobs', async () => {
  const gates = [deferred(), deferred(), deferred()]; let active = 0, peak = 0; const started = [];
  const pending = mapConcurrent([0, 1, 2], 2, async i => { started.push(i); peak = Math.max(peak, ++active); await gates[i].promise; active--; return i; });
  await tick(); assert.deepEqual(started, [0, 1]); gates[1].resolve(); await tick(); assert.deepEqual(started, [0, 1, 2]);
  gates[2].resolve(); gates[0].resolve(); assert.deepEqual(await pending, [0, 1, 2]); assert.equal(peak, 2);
});

test('bounded mapping stops scheduling on failure and drains already started jobs before rejecting', async () => {
  const gate = deferred(), failure = new Error('bad metadata'); const started = []; let settled = false;
  const pending = mapConcurrent([0, 1, 2, 3], 2, async i => { started.push(i); if (i === 0) throw failure; await gate.promise; });
  const checked = assert.rejects(pending, error => error === failure).then(() => { settled = true; });
  await tick(); assert.deepEqual(started, [0, 1]); assert.equal(settled, false);
  gate.resolve(); await checked; assert.deepEqual(started, [0, 1]);
});

function audioFixture(identity = { artist: 'Artist', title: 'Song', confidence: 0.95 }, cover = false) {
  const catalog = deferred(), lyric = deferred(), download = deferred(), loudness = deferred();
  const calls = [], saved = [];
  const lyrics = {
    resolveAppleMusicMetadata: async () => { calls.push('catalog'); return catalog.promise; },
    search: async (artist, title) => { calls.push(['lyrics', artist, title]); return lyric.promise; },
    resolveOriginalArtist: async () => { calls.push('original-artist'); return { artist: 'Original', confidence: 0.9, candidates: [] }; },
  };
  const audio = loadModule('server/services/audio-processor.js', {
    './lyrics-engine': { LyricsEngine: lyrics, DURATION_TOLERANCE: 5 },
    '../utils/logger': { createLogger: () => silentLog }, './ffmpeg-provider': {}, './import-temp-registry': {}, './ytdlp-updater': {},
    './library-store': { getEntry: () => null, findByIdentity: () => null, rememberImport: track => saved.push(track) },
  });
  audio.downloadWithMetadata = () => {
    calls.push('download');
    return { metadata: Promise.resolve({ id: 'video123456', title: 'Artist - Song', duration: 120 }), completed: download.promise, completeTempImport: () => calls.push('complete') };
  };
  audio.resolveTrackIdentity = () => ({ ...identity }); audio.detectCover = () => cover;
  audio.shouldResolveAppleMetadata = () => !cover;
  const measureLoudnessQueued = audio.measureLoudnessQueued;
  audio.measureLoudnessQueued = async (filePath, signal) => { calls.push(['loudness', filePath, signal]); return loudness.promise; };
  audio.renameToReadableFilename = () => { calls.push('rename'); return 'Artist - Song.m4a'; };
  audio.requireDownloadedAudio = () => {};
  return { audio, catalog, lyric, download, loudness, calls, saved, measureLoudnessQueued };
}
const downloaded = { filePath: '/tmp/video123456.m4a', outputDir: '/tmp' };

test('confident YouTube imports overlap catalog/lyrics/loudness and rename only after FFmpeg exits', async () => {
  const f = audioFixture(); const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456');
  await tick(); assert.ok(f.calls.includes('catalog')); assert.ok(f.calls.some(c => c[0] === 'lyrics'));
  f.download.resolve(downloaded); await tick(); assert.ok(f.calls.some(c => c[0] === 'loudness')); assert.ok(!f.calls.includes('rename'));
  f.catalog.resolve({ artist: 'Other', title: 'Other', durationSec: 130 }); f.lyric.resolve(hit()); await tick();
  assert.ok(!f.calls.includes('rename')); f.loudness.resolve(-18);
  const track = await pending; assert.equal(track.artist, 'Artist'); assert.equal(track.title, 'Song'); assert.equal(track.loudnessLufs, -18);
  assert.equal(track.lyricsDurationVerified, false); assert.equal(f.saved.length, 1);
  assert.ok(f.calls.indexOf('rename') < f.calls.indexOf('complete'));
});

test('uncertain YouTube identities are corrected before lyrics, with loudness still overlapping catalog', async () => {
  const f = audioFixture({ artist: 'Unknown', title: 'Maybe', confidence: 0.5 });
  const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456'); await tick();
  assert.ok(!f.calls.some(c => c[0] === 'lyrics')); f.download.resolve(downloaded); await tick();
  assert.ok(f.calls.some(c => c[0] === 'loudness'));
  f.catalog.resolve({ artist: 'Correct', title: 'Correct Song', confidence: 0.9, durationSec: 120 }); await tick();
  assert.ok(f.calls.some(c => c[0] === 'lyrics' && c[1] === 'Correct' && c[2] === 'Correct Song'));
  f.lyric.resolve(hit()); f.loudness.resolve(null); const track = await pending;
  assert.equal(track.artist, 'Correct'); assert.equal(track.lyricsDurationVerified, true); assert.equal(track.loudnessLufs, null);
});

test('cover imports retain performer and search the song without treating the performer as original artist', async () => {
  const f = audioFixture(undefined, true); const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456'); await tick();
  assert.ok(!f.calls.includes('catalog')); assert.ok(f.calls.some(c => c[0] === 'lyrics' && c[1] === ''));
  f.download.resolve(downloaded); f.lyric.resolve(null); f.loudness.resolve(-20);
  const track = await pending; assert.equal(track.artist, 'Original'); assert.equal(track.performer, 'Artist'); assert.equal(track.isCover, true);
});

test('cancelling while loudness runs never renames or saves a track', async () => {
  const f = audioFixture(); const controller = new AbortController();
  const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456', { signal: controller.signal });
  const checked = assert.rejects(pending, /取消/); await tick(); f.download.resolve(downloaded); await tick();
  controller.abort(); f.catalog.resolve(null); f.lyric.resolve(null); f.loudness.resolve(-20); await checked;
  assert.ok(!f.calls.includes('rename')); assert.equal(f.saved.length, 0);
});

test('acknowledged import cancel during catalog lookup skips new artist and lyrics work', async () => {
  const f = audioFixture({ artist: '', title: 'Maybe', confidence: 0.1 });
  const pending = f.audio.processYouTube('https://youtube.com/watch?v=video123456', { requestId: 'catalog-cancel' });
  let settled = false;
  const checked = assert.rejects(pending, { code: 'IMPORT_CANCELLED' }).then(() => { settled = true; });
  await tick();
  assert.ok(f.calls.includes('catalog'));
  f.download.resolve(downloaded); f.loudness.resolve(-18); await tick();
  assert.equal(f.audio.cancelImport('catalog-cancel').code, 'CANCEL_REQUESTED');
  f.catalog.resolve(null); await tick();
  const before = { settled, artist: f.calls.includes('original-artist'), lyrics: f.calls.some(c => c[0] === 'lyrics') };
  f.lyric.resolve(null); await checked;
  assert.deepEqual(before, { settled: true, artist: false, lyrics: false });
  assert.ok(!f.calls.includes('rename'));
  assert.equal(f.saved.length, 0);
});

test('catalog cancellation keeps active audio and confident lyrics ownership until their work settles', async () => {
  const f = audioFixture();
  const url = 'https://youtube.com/watch?v=video123456';
  const pending = f.audio.processYouTube(url, { requestId: 'old-import' });
  let settled = false;
  const checked = assert.rejects(pending, { code: 'IMPORT_CANCELLED' }).then(() => { settled = true; });
  await tick();
  assert.equal(f.calls.filter(c => c[0] === 'lyrics').length, 1);
  f.download.resolve(downloaded); await tick();
  assert.ok(f.calls.some(c => c[0] === 'loudness'));
  assert.equal(f.audio.cancelImport('old-import').code, 'CANCEL_REQUESTED');
  f.catalog.resolve(null); await tick();
  assert.equal(settled, false);
  // The already-started scan still owns the audio; same-video work joins it.
  const joined = assert.rejects(f.audio.processYouTube(url, { requestId: 'joined-import' }), { code: 'IMPORT_CANCELLED' });
  await tick();
  assert.equal(f.calls.filter(c => c === 'download').length, 1);
  f.loudness.resolve(-18); await tick();
  assert.equal(settled, false, 'the already-started lyrics lookup keeps its existing lifetime');
  f.lyric.resolve(null); await Promise.all([checked, joined]);
  assert.equal(f.calls.filter(c => c[0] === 'lyrics').length, 1);
  assert.ok(!f.calls.includes('rename'));
  assert.equal(f.saved.length, 0);
});

test('already returned playback audio gets null late details on a cancelled catalog lookup', async () => {
  const f = audioFixture({ artist: '', title: 'Maybe', confidence: 0.1 });
  const controller = new AbortController();
  const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456', {
    playerCacheDir: '/tmp', deferLyrics: true, signal: controller.signal,
  });
  await tick(); assert.ok(f.calls.includes('catalog'));
  f.download.resolve(downloaded); f.loudness.resolve(-18);
  const track = await pending;
  assert.equal(track.loudnessLufs, -18);
  controller.abort(); f.catalog.resolve(null); await tick();
  const launchedNewLookup = f.calls.includes('original-artist') || f.calls.some(c => c[0] === 'lyrics');
  f.lyric.resolve(null);
  assert.equal(await track.lateDetails, null);
  assert.equal(launchedNewLookup, false);
  assert.equal(f.saved.length, 0);
});

test('early download rejection is consumed and propagates without renaming', async () => {
  const f = audioFixture(); const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456');
  const checked = assert.rejects(pending, /download failed/); await tick();
  f.download.reject(new Error('download failed')); await tick(); f.catalog.resolve(null); f.lyric.resolve(null); await checked;
  assert.ok(!f.calls.includes('rename')); assert.equal(f.saved.length, 0);
});

test('early loudness rejection is consumed while catalog runs and never finalizes the audio file', async () => {
  const f = audioFixture(); const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456');
  const checked = assert.rejects(pending, /cancelled scan/); await tick(); f.download.resolve(downloaded); await tick();
  f.loudness.reject(new Error('cancelled scan')); await tick();
  f.catalog.resolve(null); f.lyric.resolve(null); await checked;
  assert.ok(!f.calls.includes('rename')); assert.ok(!f.calls.includes('complete')); assert.equal(f.saved.length, 0);
});

test('overlapping imports retain the global single FFmpeg scan lock', async () => {
  const f = audioFixture(); const gates = [deferred(), deferred()]; let active = 0, peak = 0; const started = [];
  f.audio.measureLoudness = async filename => {
    const i = Number(filename); started.push(i); peak = Math.max(peak, ++active);
    await gates[i].promise; active--; return -18 - i;
  };
  const first = f.measureLoudnessQueued.call(f.audio, '0');
  const second = f.measureLoudnessQueued.call(f.audio, '1');
  await tick(); assert.deepEqual(started, [0]); gates[0].resolve(); await tick(); assert.deepEqual(started, [0, 1]);
  gates[1].resolve(); assert.deepEqual(await Promise.all([first, second]), [-18, -19]); assert.equal(peak, 1);
});

function uploadHandler(dependencies) {
  const filename = path.resolve(__dirname, '../server/routes/api.js');
  const source = fs.readFileSync(filename, 'utf8');
  const start = source.indexOf("router.post('/upload',");
  const end = source.indexOf('\n// ─── YouTube 連結處理', start);
  const handler = source.slice(start, end).match(/async \(req, res\) => ([\s\S]*)\);\s*$/);
  assert.ok(handler, 'upload route handler is available');
  const run = vm.runInNewContext(`(async (req, res) => ${handler[1]})`, { macBetaDiagnostics: { milestone() { return false; } }, ...dependencies, Buffer, path, mapConcurrent, log: silentLog }, { filename });
  return (req, res) => run({ releaseLocalAudioUpload() {}, ...req }, res);
}
function responseFixture() {
  return { code: 200, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
}

test('actual upload route overlaps loudness/lyrics for two tracks and returns ordered warnings and metadata', async () => {
  const lyricGates = [deferred(), deferred(), deferred()], loudnessGates = [deferred(), deferred(), deferred()];
  const calls = [], covers = [], remembered = [];
  const handler = uploadHandler({
    parseMusicFile: async file => { const i = Number(path.basename(file, '.m4a')); calls.push(['metadata', i]); return { common: { title: `Song${i}`, artist: 'Artist', picture: [{ format: 'image/png', data: Buffer.from('cover') }] }, format: { duration: 120 } }; },
    AudioProcessor: { measureLoudnessQueued: file => { const i = Number(path.basename(file, '.m4a')); calls.push(['loudness', i]); return loudnessGates[i].promise; }, parseVideoTitle: name => ({ title: name }), isKnownArtistName: () => false },
    LyricsEngine: { search: (artist, title) => { const i = Number(title.slice(4)); calls.push(['lyrics', i]); return lyricGates[i].promise; } },
    libraryStore: { rememberImport: track => remembered.push(track) },
    fs: { writeFileSync: file => covers.push(file) }, downloadsDir: '/tmp', parseOffset: () => 75, sanitizeTrack: track => track,
  });
  const files = [0, 1, 2].map(i => ({ path: `/tmp/${i}.m4a`, originalname: Buffer.from(`歌曲${i}.m4a`).toString('latin1') }));
  const res = responseFixture(); const pending = handler({ files }, res); await tick();
  assert.deepEqual(calls.map(c => c.join(':')).sort(), ['metadata:0', 'metadata:1', 'loudness:0', 'loudness:1', 'lyrics:0', 'lyrics:1'].sort());
  lyricGates[1].reject(new Error('offline')); loudnessGates[1].resolve(-19); await tick();
  assert.ok(calls.some(c => c[0] === 'metadata' && c[1] === 2));
  lyricGates[2].resolve({ ...hit(), parsedLyrics: [{ time: 1, text: 'hello' }] }); loudnessGates[2].resolve(-18);
  lyricGates[0].reject(new Error('offline')); loudnessGates[0].reject(new Error('ffmpeg unavailable')); await pending;
  assert.equal(res.code, 200); assert.deepEqual(Array.from(res.body.tracks, t => t.title), ['Song0', 'Song1', 'Song2']);
  assert.deepEqual(Array.from(res.body.warnings), ['Song0：音訊已匯入，但自動歌詞搜尋失敗', 'Song1：音訊已匯入，但自動歌詞搜尋失敗']);
  assert.deepEqual(remembered, Array.from(res.body.tracks), 'all uploads are available to library/BGM without being played');
  assert.equal(res.body.tracks[0].loudnessLufs, null); assert.equal(res.body.tracks[1].loudnessLufs, -19);
  assert.equal(res.body.tracks[2].lrcOffset, 75); assert.equal(res.body.tracks[2].lyricsSource, 'betterlyrics');
  assert.equal(res.body.tracks[2].originalName, '歌曲2.m4a'); assert.equal(covers.length, 3); assert.ok(covers.every(p => p.endsWith('.png')));
});

test('a failed file leaves no audio or artwork and does not stop the rest of a local upload', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-upload-failure-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = ['unreadable', 'first', 'cover-failure', 'library-failure', 'last'].map(name => ({
    path: path.join(dir, `${name}.wav`), originalname: `${name}.wav`,
  }));
  for (const file of files) fs.writeFileSync(file.path, 'fixture audio');
  const unrelated = path.join(dir, 'existing-cover.png');
  fs.writeFileSync(unrelated, 'existing artwork');

  const remembered = [];
  const handler = uploadHandler({
    parseMusicFile: async (file) => {
      if (file === files[0].path) throw new Error('metadata unreadable');
      return { common: { picture: [{ format: 'image/png', data: Buffer.from('fixture artwork') }] }, format: {} };
    },
    AudioProcessor: { parseVideoTitle: title => ({ title }), measureLoudnessQueued: async () => null },
    LyricsEngine: { search: async () => null },
    libraryStore: {
      rememberImport(track) {
        if (track.title === 'library-failure') throw new Error('library registration failed');
        remembered.push(track);
      },
      peekEntry: () => null,
    },
    fs: {
      promises: fs.promises,
      writeFileSync(file, data) {
        fs.writeFileSync(file, data);
        if (path.basename(file) === 'cover-failure-cover.png') throw new Error('artwork write interrupted');
      },
    },
    downloadsDir: dir, sanitizeTrack: track => track,
  });
  const response = responseFixture();
  await handler({ files }, response);

  assert.equal(response.code, 200);
  assert.equal(response.body.success, true);
  assert.deepEqual(Array.from(response.body.tracks, track => track.title), ['first', 'last']);
  assert.deepEqual(Array.from(response.body.failedFiles), ['unreadable.wav', 'cover-failure.wav', 'library-failure.wav']);
  assert.deepEqual(remembered.map(track => track.title), ['first', 'last']);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['existing-cover.png', 'first-cover.png', 'first.wav', 'last-cover.png', 'last.wav']);
  assert.equal(fs.readFileSync(unrelated, 'utf8'), 'existing artwork');

  fs.writeFileSync(files[0].path, 'fixture audio');
  const allFailed = responseFixture();
  await handler({ files: [files[0]] }, allFailed);
  assert.equal(allFailed.code, 500);
  assert.deepEqual(Array.from(allFailed.body.failedFiles), ['unreadable.wav']);
  assert.equal(fs.existsSync(files[0].path), false);
});

test('media metadata and YouTube structured fields correct reversed artist/title only when one field is a known artist', async () => {
  const AudioProcessor = require('../server/services/audio-processor');
  const songs = [
    ['張宇', '傘下'], ['A Lin', '未寄出的紙船'], ['王菲', '窗外的潮聲'],
    ['珂拉琪 Collage', '沿著堤防'], ['米津玄師', '夜裡的雜音'],
  ];
  const files = Array.from({ length: 20 }, (_, i) => ({ path: '/tmp/' + i + '.mp3', originalname: 'upload-' + i + '.mp3' }));
  const metadata = (i) => {
    const [artist, title] = songs[i % songs.length];
    return i % 2 ? { title, artist } : { title: artist, artist: title };
  };
  const seen = [];
  const remembered = [];
  const handler = uploadHandler({
    parseMusicFile: async (filename) => ({ common: metadata(Number(path.basename(filename, '.mp3'))), format: {} }),
    AudioProcessor: {
      measureLoudnessQueued: async () => -17,
      parseVideoTitle: AudioProcessor.parseVideoTitle.bind(AudioProcessor),
      isKnownArtistName: AudioProcessor.isKnownArtistName.bind(AudioProcessor),
    },
    LyricsEngine: { search: async (artist, title) => { seen.push([artist, title]); return null; } },
    libraryStore: { rememberImport: (track) => remembered.push(track) },
    fs, downloadsDir: '/tmp', parseOffset: () => 0, sanitizeTrack: (track) => track,
  });
  const res = responseFixture();
  await handler({ files }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.tracks.length, files.length);
  for (const [i, file] of files.entries()) {
    const expected = songs[i % songs.length];
    const viaUpload = res.body.tracks[i];
    assert.deepEqual([viaUpload.artist, viaUpload.title], expected, file.path);
    assert.ok(seen.some(([artist, title]) => artist === expected[0] && title === expected[1]));
    const tags = metadata(i);
    const viaVideo = AudioProcessor.resolveTrackIdentity({ artist: tags.artist, track: tags.title, title: 'Preview' });
    assert.deepEqual([viaVideo.artist, viaVideo.title], expected);
  }
  assert.equal(remembered.length, files.length);
});

test('transient failures in any subset of lyric sources never permanently cache a no-lyrics result', async () => {
  const methods = ['searchBetterLyrics', 'searchPaxsenix', 'searchKugou', 'searchQQMusic', 'searchLrclib', 'searchNetease'];
  for (let trial = 1; trial <= 24; trial++) {
    const { engine } = lyricsFixture();
    const used = [];
    let round = 0;
    for (const [i, name] of methods.entries()) {
      engine[name] = async () => {
        used.push([round, name]);
        if (round === 0 && (trial & (1 << i))) throw new Error('transient source failure');
        if (round === 1 && name === methods[(trial + 1) % methods.length]) {
          return { ...hit('Recovered ' + trial), source: name };
        }
        return null;
      };
    }
    assert.equal(await engine.search('Artist', 'Retry ' + trial, 180, false), null);
    round++;
    const found = await engine.search('Artist', 'Retry ' + trial, 180, false);
    assert.equal(found?.parsedLyrics[0].text, 'Recovered ' + trial);
    assert.ok(used.some(([attempt]) => attempt === 1));
    const checkpoint = used.length;
    await engine.search('Artist', 'Retry ' + trial, 180, false);
    assert.equal(used.length, checkpoint);
  }
});

test('YouTube catalog duration takes priority without changing a confident identity across generated outcomes', async () => {
  for (let trial = 0; trial < 18; trial++) {
    const confident = trial % 2 === 0;
    const officialDuration = [null, 115, 125, 126, 114, 120][trial % 6];
    const providerDuration = trial % 3 !== 1;
    const first = { artist: 'Fixture Band', title: 'Paper boats', confidence: confident ? 0.95 : 0.5 };
    const suggested = officialDuration === null ? null : { artist: 'Catalog Artist', title: 'Catalog Song', durationSec: officialDuration };
    const f = audioFixture(first);
    const pending = f.audio._processYouTube('https://youtube.com/watch?v=video123456');
    await tick();
    assert.equal(f.calls.some((call) => call[0] === 'lyrics'), confident);
    f.download.resolve(downloaded);
    f.catalog.resolve(suggested);
    f.lyric.resolve({ ...hit(), durationVerified: providerDuration });
    f.loudness.resolve(-18);
    const result = await pending;
    const expected = confident || !suggested ? first : suggested;
    assert.equal(result.artist, expected.artist);
    assert.equal(result.title, expected.title);
    assert.equal(result.lyricsDurationVerified, officialDuration === null ? providerDuration : Math.abs(officialDuration - 120) <= 5);
    assert.deepEqual(f.calls.find((call) => call[0] === 'lyrics'), ['lyrics', expected.artist, expected.title]);
    assert.equal(f.saved.length, 1);
  }
});

test('Unicode lyric upload encodings recover the same timing and text across UI locale hints', () => {
  const iconv = require('iconv-lite');
  const { decodeUploadedText } = require('../server/utils/decode-text');
  const { LyricsEngine } = require('../server/services/lyrics-engine');
  const encodings = ['utf8', 'utf16-le', 'utf16-be'];
  const locales = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'];
  for (let i = 0; i < 25; i++) {
    const lyric = ['春の遠い声', '聲音一直在這裡', '오늘 밤 바다', 'Holds the last note'][i % 4];
    const seconds = String(10 + i).padStart(2, '0');
    const fraction = String(105 + i * 2).padStart(3, '0');
    const offset = i % 2 ? -50 - i : 100 + i;
    const raw = '[ti:demo]\r\n[offset:' + offset + ']\r\n[00:' + seconds + '.' + fraction + ']' + lyric;
    for (const encoding of encodings) {
      const bytes = iconv.encode(raw, encoding, { addBOM: (i % 2 === 0) });
      const decoded = decodeUploadedText(bytes, locales[i % locales.length]);
      assert.equal(decoded, raw);
      const lines = LyricsEngine.parseLrc(decoded);
      assert.equal(lines[0].text, lyric);
      assert.equal(lines[0].time, (10 + i) * 1000 + 105 + i * 2);
      assert.equal(lines._lrcOffset, offset);
    }
  }
});

test('parallel background import romanizations update only their own lyrics without playback events', async () => {
  const events = [];
  const waits = new Map();
  const mod = loadModule('server/services/lyrics-engine.js', {
    '../utils/logger': { createLogger: () => silentLog },
    './json-store': { createJsonStore: () => ({ load: () => [], save() {} }) },
    './romanizer': { addRomanization: (lines) => waits.get(lines[0].text).promise },
  });
  mod.setIo({ emit: (...args) => events.push(args) });
  for (let trial = 0; trial < 16; trial++) {
    const imported = Array.from({ length: 2 + trial % 4 }, (_, i) => {
      const text = 'Imported ' + trial + '-' + i;
      const lines = [{ time: i + 1000, text, words: [{ text, start: 0, duration: 310 }] }];
      const gate = deferred();
      waits.set(text, gate);
      return { lines, text, gate, finished: mod.LyricsEngine._asyncRomanize(lines, 'krc', text) };
    });
    const order = trial % 2 ? imported.slice().reverse() : [...imported.slice(1), imported[0]];
    for (const { lines, text, gate, finished } of order) {
      gate.resolve([{ ...lines[0], phonetic: text + ' line', words: [{ ...lines[0].words[0], phonetic: text + ' word' }] }]);
      await finished;
      assert.equal(lines[0].phonetic, text + ' line');
      assert.equal(lines[0].words[0].phonetic, text + ' word');
      assert.deepEqual(events, []);
      waits.delete(text);
    }
  }
});

test('批次沿用同名舊錄音時帶回它已存的逐字歌詞，不套用新上傳的詞', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-duplicate-lyrics-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const run = async () => {
    const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
    const library = require('./server/services/library-store');
    const audio = require('./server/services/audio-processor');
    const { LyricsEngine } = require('./server/services/lyrics-engine');
    const media = process.env.ELITESAND_DOWNLOADS_DIR;
    fs.mkdirSync(media, { recursive: true });
    const first = 'AAAAAAAAAAA', next = 'BBBBBBBBBBB', artist = '歌手', title = '曲名';
    const raw = '[00:01.00]舊詞';
    const words = [{ time:1000, text:'舊詞', words:[{text:'舊',start:0,duration:250,xieyin:'手改音',xieyinManual:true}, {text:'詞',start:250,duration:350}] }];
    const old = { id:first, artist, title, filename:'old.mp3', url:'https://youtu.be/'+first,
      source:'youtube', lyrics:raw, lyricsType:'lrc', parsedLyrics:words, lyricsSource:'manual', lrcOffset:-180 };
    fs.writeFileSync(path.join(media,old.filename), 'kept');
    library.rememberImport(old);
    library.saveNow();
    assert.equal(library.peekEntry(first).lyrics, undefined, '歌詞已從中繼資料移出');
    assert.equal(library.getEntry(first).lyrics, raw, '原來的分檔可以單獨讀回');
    let searches = 0;
    LyricsEngine.search = async () => { searches++; return { lyrics:'[00:01.00]新上傳', type:'lrc' }; };
    audio.measureLoudnessQueued = async () => -12;
    audio.downloadWithMetadata = () => {
      const filePath = path.join(media, next+'.mp3');
      fs.writeFileSync(filePath, 'other audio');
      return { metadata:Promise.resolve({ id:next, artist, track:title, title:artist+' - '+title, duration:3 }),
        completed:Promise.resolve({ filePath, outputDir:media }) };
    };
    const result = await audio.processYouTube('https://youtu.be/'+next, { isBatch:true });
    assert.equal(result.id, first);
    assert.equal(result.filename, old.filename);
    assert.equal(result.lyrics, raw);
    assert.deepEqual(result.parsedLyrics, library.getEntry(first).parsedLyrics);
    assert.equal(result.parsedLyrics[0].words[0].xieyin, '手改音');
    assert.equal(result.parsedLyrics[0].words[0].xieyinManual, true);
    assert.equal(result.parsedLyrics[0].words[1].duration, 350);
    assert.equal(result.lyricsSource, 'manual');
    assert.equal(result.lrcOffset, -180);
    assert.equal(searches, 1, '不為既有音檔重查遠端歌詞');
    assert.equal(library.getEntry(next), null);
  };
  require('node:child_process').execFileSync(process.execPath, ['-e', '('+run.toString()+')().catch(error=>{console.error(error);process.exitCode=1;})'], {
    cwd:path.join(__dirname,'..'), env:{ ...process.env, ELITESAND_DATA_DIR:path.join(root,'data'),
      ELITESAND_DOWNLOADS_DIR:path.join(root,'media'), ELITESAND_LOGS_DIR:path.join(root,'logs') },
  });
});
