'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { promisify } = require('node:util');
require('./helpers/isolated-data').isolateThisProcess();
const { prepareAudio, takeAudio } = require('../server/services/youtube-prepared-audio');
const owned = require('../server/utils/owned-process');
const caps = require('../server/utils/ytdlp-capabilities');
const id = 'example1234';
const watch = 'https://www.youtube.com/watch?v=' + id;
const fixture = {
  id, title: '合成測試', duration: 180, channel: 'Fixture', channel_id: 'synthetic',
  categories: ['Education'], extractor: 'youtube', availability: 'public', live_status: 'not_live',
  format_id: '251-19', ext: 'webm', protocol: 'https', vcodec: 'none', acodec: 'opus',
  url: 'https://fixture.googlevideo.com/videoplayback?local-only',
  webpage_url: watch, http_headers: { 'User-Agent': 'fixture', Extra: 'not for download' },
};
const calls = [];
let failPrepared = '';
const mockExec = () => assert.fail('unexpected external command');
mockExec[promisify.custom] = async (_file, args) => {
  calls.push({ args });
  return { stdout: JSON.stringify(fixture) };
};
// The service captures the process functions at module load. No real process
// or external network request is needed for any test in this file.
owned.execFile = mockExec;
owned.spawn = (_file, args, opts) => {
  const record = { args, opts, input: '' };
  calls.push(record);
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough() });
  if (opts.stdio[0] === 'pipe') {
    child.stdin = new PassThrough();
    child.stdin.on('data', data => { record.input += data; });
  }
  setImmediate(() => {
    const error = record.input && failPrepared;
    if (error) child.stderr.write('ERROR: ' + error + '\n');
    else child.stdout.write('__ES_FILE__' + id + '.webm\n');
    child.emit('close', error ? 1 : 0);
  });
  return child;
};
caps.ensure = async () => {};
const Audio = require('../server/services/audio-processor');
test.beforeEach(() => {
  calls.length = 0;
  failPrepared = '';
  Audio._clearYouTubeSearchCacheForTest();
});

async function download(info, options = {}) {
  const task = Audio.downloadWithMetadata(watch, () => {}, info, null, { keepOriginalAudio: true, ...options });
  try {
    assert.equal(await task.metadata, info);
    assert.equal((await task.completed).keptOriginal, true);
  } finally { task.completeTempImport(); }
}

test('public inspection feeds only the chosen anonymous audio through stdin, once', async () => {
  const info = await Audio.getVideoInfo(watch, null, { prepareDownload: true });
  assert.equal(calls[0].args[calls[0].args.indexOf('-f') + 1], 'bestaudio/best');
  assert.ok(!JSON.stringify(info).includes('googlevideo'));
  assert.equal(takeAudio({ ...info }, id), null);
  await download(info);
  const { args, input, opts } = calls[1];
  assert.deepEqual(args.slice(-2), ['--load-info-json', '-']);
  assert.ok(!args.includes(watch) && !args.join(' ').includes('googlevideo'));
  assert.equal(opts.env.PYTHONUTF8, '1');
  const saved = JSON.parse(input);
  assert.equal(saved.webpage_url, undefined);
  assert.equal(saved.formats.length, 1);
  assert.equal(saved.formats[0].format_id, fixture.format_id);
  assert.deepEqual(saved.formats[0].http_headers, { 'User-Agent': 'fixture' });
  await download(info);
  assert.deepEqual(calls[2].args.slice(-2), ['--', watch]);
});

test('expired, wrong-video, restricted and non-direct formats require fresh extraction', t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const info = { id, title: fixture.title, duration: 180 };
  for (const override of [
    { id: 'another1234' }, { is_live: true }, { live_status: 'is_upcoming' },
    { has_drm: true }, { availability: 'private' }, { availability: 'unlisted' },
    { protocol: 'm3u8' }, { vcodec: 'h264' }, { url: 'https://example.invalid/videoplayback' },
  ]) {
    prepareAudio(info, { ...fixture, ...override });
    assert.equal(takeAudio(info, id), null);
  }
  prepareAudio(info, fixture);
  assert.equal(takeAudio(info, 'another1234'), null);
  prepareAudio(info, fixture);
  now += 60_000;
  assert.equal(takeAudio(info, id), null);
});

test('a stale format falls back once to the normal watch URL and preserves bestaudio', async () => {
  const info = await Audio.getVideoInfo(watch, null, { prepareDownload: true });
  failPrepared = 'expired format';
  await download(info);
  assert.equal(calls.length, 3);
  assert.ok(calls[1].input);
  assert.deepEqual(calls[2].args.slice(-2), ['--', watch]);
  assert.ok(calls[2].args.includes('bestaudio/best'));
});

test('public preparation cannot replace a separate explicitly chosen login path', async () => {
  const info = await Audio.getVideoInfo(watch, null, { prepareDownload: true });
  await download(info, { cookieBrowser: 'edge' });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].input, '');
  assert.deepEqual(calls[1].args.slice(-2), ['--', watch]);
  const other = await Audio.getVideoInfo(watch, null, { prepareDownload: true, cookieBrowser: 'edge' });
  assert.equal(takeAudio(other, id), null);
});

function card(n, extras = {}) {
  return { videoRenderer: {
    videoId: String(n).padStart(11, 'v'), title: { runs: [{ text: '影片 ' }, { text: String(n) }] },
    ownerText: { simpleText: 'Channel' }, lengthText: { simpleText: '1:02:03' },
    viewCountText: { simpleText: '1,234 views' }, thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/one.jpg' }] },
    ...extras,
  } };
}
function page(entries) {
  const data = { contents: { twoColumnSearchResultsRenderer: { primaryContents: {
    sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: entries } }] },
  } } } };
  return new Response('<script>var ytInitialData = ' + JSON.stringify(data) + ';</script>', {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
const manual = { limit: 2, preferPublicPage: true, includeMusic: false, onUpdate() {} };

test('desktop cards stream before Music, use anonymous public metadata and leave viewer ranking alone', async t => {
  const query = 'Test & 試';
  const source = t.mock.method(global, 'fetch', async (url, opts) => {
    assert.equal(new URL(url).origin, 'https://www.youtube.com');
    assert.equal(new URL(url).searchParams.get('search_query'), query);
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
    return page([{ channelRenderer: {} }, card(1), card(1), card(2, { upcomingEventData: {} })]);
  });
  const fallback = t.mock.method(Audio, '_readYouTubeSearchLines', async () => [fixture]);
  const frames = [];
  const result = await Audio.searchYouTube(query, { ...manual, onUpdate: frame => frames.push(frame) });
  assert.equal(frames[0].results.length, 1);
  assert.equal(result.results[0].title, '影片 1');
  assert.equal(result.results[0].duration, 3723);
  assert.equal(result.results[0].viewCount, 1234);
  assert.equal(result.results[1].unavailable, true);
  assert.equal(result.nextOffset, 2);
  assert.equal(fallback.mock.callCount(), 0);
  const viewer = await Audio.searchYouTube(query, { ...manual, priority: 'request-search', signal: new AbortController().signal });
  assert.equal(viewer.results[0].videoId, id);
  assert.equal(source.mock.callCount(), 1);
  assert.equal(fallback.mock.callCount(), 1);
});

test('next page reuses remaining cards and joins reordered extractor positions without duplicates', async t => {
  const network = t.mock.method(global, 'fetch', async () => page([1, 2, 3, 4, 5].map(n => card(n))));
  const fallback = t.mock.method(Audio, '_readYouTubeSearchLines', async (_args, _signal, emit) => {
    const rows = [6, 1, 4, 2, 3, 5].map((n, index) => ({ id: card(n).videoRenderer.videoId, title: '影片 ' + n, playlist_index: index + 1 }));
    rows.forEach(emit);
    return rows;
  });
  const sequence = [];
  for (const offset of [0, 2, 4]) {
    const result = await Audio.searchYouTube('page test', { ...manual, offset });
    sequence.push(...result.results.map(row => row.title));
    assert.equal(result.nextOffset, offset + 2);
  }
  assert.deepEqual(sequence, [1, 2, 3, 4, 5, 6].map(n => '影片 ' + n));
  assert.equal(network.mock.callCount(), 1);
  assert.equal(fallback.mock.callCount(), 1);
});

test('unknown layouts, missing durations, oversized responses and timeouts fall back to flat search', async t => {
  const responses = [
    () => page([card(1, { lengthText: undefined }), card(2)]),
    () => new Response('other layout', { headers: { 'Content-Type': 'text/html' } }),
    () => new Response('x'.repeat(3 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'text/html' } }),
    () => { throw new Error('timeout'); },
  ];
  t.mock.method(global, 'fetch', async () => responses.shift()());
  const fallback = t.mock.method(Audio, '_readYouTubeSearchLines', async () => [fixture]);
  for (let i = 0; i < 4; i++) {
    assert.equal((await Audio.searchYouTube('unknown public layout ' + i, manual)).results[0].videoId, id);
  }
  assert.equal(fallback.mock.callCount(), 4);
});

test('cancelling a public search cannot start a fallback process', async t => {
  const controller = new AbortController();
  const fallback = t.mock.method(Audio, '_readYouTubeSearchLines', async () => []);
  t.mock.method(global, 'fetch', async (_url, { signal }) => {
    controller.abort();
    signal.throwIfAborted();
  });
  await assert.rejects(Audio.searchYouTube('cancel public', { ...manual, signal: controller.signal }), { code: 'IMPORT_CANCELLED' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fallback.mock.callCount(), 0);
});

test('rate-limited public search does not repeat the request with the extractor', async t => {
  const fallback = t.mock.method(Audio, '_readYouTubeSearchLines', async () => []);
  t.mock.method(global, 'fetch', async () => new Response('', { status: 429 }));
  await assert.rejects(Audio.searchYouTube('rate limit', manual), { code: 'YOUTUBE_RATE_LIMITED' });
  assert.equal(fallback.mock.callCount(), 0);
});

test('an in-flight Music row can be inspected while its search continues, without exposing a media URL', async t => {
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => []);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => [id]);
  let release, notify;
  const gate = new Promise(resolve => { release = resolve; });
  const ready = new Promise(resolve => { notify = resolve; });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _signal, emit) => {
    emit(fixture);
    notify();
    await gate;
    return [fixture];
  });
  const results = Audio.searchYouTube('inspect while pending', { onUpdate() {} });
  await ready;
  try {
    const risk = await Audio.inspectYouTube(watch);
    assert.deepEqual(risk.warningTypes, ['non-music']);
    assert.ok(!JSON.stringify(risk).includes('googlevideo'));
    assert.equal(calls.length, 0);
  } finally { release(); }
  assert.ok(!JSON.stringify(await results).includes('googlevideo'));
});
