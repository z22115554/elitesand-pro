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

function musicRow(id, title, type = 'MUSIC_VIDEO_TYPE_ATV', duration = '3:26') {
  const watch = { videoId: id, watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: type } } };
  const column = runs => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs } } });
  return { musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: id },
    flexColumns: [column([{ text: title, navigationEndpoint: { watchEndpoint: watch } }]),
      column(['A', ' & ', 'B', ' • ', 'Album', ' • ', duration].map(text => ({ text })))],
    overlay: { musicItemThumbnailOverlayRenderer: { content: {
      musicPlayButtonRenderer: { playNavigationEndpoint: { watchEndpoint: { ...watch } } },
    } } },
  } };
}
function musicPage(items, title = 'Songs') {
  const shelf = { musicShelfRenderer: { title: { runs: [{ text: title }] }, contents: items } };
  const tab = { tabRenderer: { content: { sectionListRenderer: { contents: [shelf] } } } };
  return Response.json({ contents: { tabbedSearchResultsRenderer: { tabs: [tab] } } });
}

test('desktop Music uses only song metadata, preserves IDs/order and matching, and still enriches choices', async t => {
  const x = 'music000001', y = 'music000002', query = 'Artist Title';
  const service = t.mock.method(global, 'fetch', async () => musicPage([
    musicRow(x, 'Title'), musicRow(x, 'Title'), musicRow(y, 'Title (MV)', 'MUSIC_VIDEO_TYPE_OMV', '3:29'),
    musicRow('music000003', 'Different song'),
  ]));
  const extract = t.mock.method(Audio, '_extractMusicEntries', async () => []);
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => []);
  const enrich = t.mock.method(Audio, '_enrichYouTubeIdsStream', async (ids, signal, emit) => {
    emit({ id: x, title: 'Full metadata', duration: 206, channel: 'Artist' });
    return [];
  });
  const seen = [];
  const result = await Audio.searchYouTube(query, { preferPublicPage: true, onUpdate: f => seen.push(f) });
  assert.equal(service.mock.callCount(), 1);
  const [url, opts] = service.mock.calls[0].arguments;
  assert.equal(url, 'https://music.youtube.com/youtubei/v1/search?alt=json');
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.redirect, 'error');
  assert.deepEqual(opts.headers, { 'Content-Type': 'application/json' });
  const payload = JSON.parse(opts.body);
  assert.equal(payload.query, query);
  assert.equal(payload.context.client.clientName, 'WEB_REMIX');
  assert.deepEqual(Object.keys(payload).sort(), ['context', 'params', 'query']);
  assert.equal(extract.mock.callCount(), 0);
  assert.deepEqual(enrich.mock.calls[0].arguments[0], [x, y]);
  const first = seen.find(v => v.results.length).results[0];
  assert.equal(first.channel, 'A & B');
  assert.equal(first.duration, 206);
  assert.equal(first.metadataPending, true);
  assert.equal(first.source, 'youtube-music');
  assert.equal(first.url, 'https://www.youtube.com/watch?v=' + x);
  assert(!JSON.stringify(first).includes('watchEndpoint'));
  assert.deepEqual(result.results.map(v => v.videoId), [x, y]);
  assert.equal(result.results[0].metadataPending, false);
  assert.equal(result.results[1].duration, 209);
  assert.equal(calls.length, 0);
  await Audio.searchYouTube(query, { preferPublicPage: true, onUpdate() {}, priority: 'request-search', signal: new AbortController().signal });
  assert.equal(service.mock.callCount(), 1, 'viewer searches stay on the original route');
  assert.equal(extract.mock.callCount(), 1);
});

test('unknown, mismatched, truncated or malformed Music responses fall back once, without leaking a partial card', async t => {
  const item = () => musicRow('music000001', 'Song');
  const wrong = item();
  wrong.musicResponsiveListItemRenderer.playlistItemData.videoId = 'other000001';
  const cases = [
    () => musicPage([item()], 'Videos'),
    () => musicPage([item(), wrong]),
    () => musicPage([musicRow('music000001', 'Song', 'MUSIC_VIDEO_TYPE_UGC')]),
    () => musicPage([musicRow('https://bad', 'Song')]),
    () => musicPage([musicRow('music000001', 'Song', undefined, '1:79')]),
    () => musicPage([{ musicResponsiveListItemRenderer: {} }]),
    () => new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    () => new Response('x'.repeat(3 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'application/json' } }),
    () => new Response('<html>'),
    () => { throw new DOMException('Timeout', 'TimeoutError'); },
  ];
  let i;
  t.mock.method(global, 'fetch', async () => cases[i]());
  const fallback = t.mock.method(Audio, '_extractMusicEntries', async () => [{ id, title: 'Song' }]);
  for (i = 0; i < cases.length; ++i) {
    const seen = [];
    const selected = await Audio._runYouTubeMusicSearchIds('Song', 2, new AbortController().signal, rows => seen.push(rows), true);
    assert.deepEqual(selected, [id]);
    assert.equal(fallback.mock.callCount(), i + 1);
    assert.deepEqual(seen, [[{ id, title: 'Song' }]]);
  }
});

test('Music never repeats denied, rate-limited or cancelled requests with the extractor', async t => {
  const controller = new AbortController();
  let status;
  t.mock.method(global, 'fetch', async (url, opts) => {
    if (status) return new Response('', { status });
    controller.abort();
    opts.signal.throwIfAborted();
  });
  const fallback = t.mock.method(Audio, '_extractMusicEntries', async () => []);
  const task = () => Audio._runYouTubeMusicSearchIds('Song', 2, controller.signal, undefined, true);
  for (status of [401, 403, 429]) {
    await assert.rejects(task(), { code: status === 429 ? 'YOUTUBE_RATE_LIMITED' : 'YOUTUBE_SEARCH_FAILED' });
  }
  status = 0;
  await assert.rejects(task(), { code: 'IMPORT_CANCELLED' });
  assert.equal(fallback.mock.callCount(), 0);
});

async function pendingMusic(t) {
  const release = Promise.withResolvers();
  const started = Promise.withResolvers();
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => []);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => [id, 'second00001']);
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (ids, signal, emit) => {
    started.resolve({ signal, emit });
    await release.promise;
    return [];
  });
  const search = Audio.searchYouTube('pending metadata', { preferPublicPage: true, onUpdate() {} });
  t.after(async () => { release.resolve(); await search; });
  return { ...await started.promise, release: release.resolve };
}

test('an early pick shares the first validated Music inspection without consuming the other extractor slot', async t => {
  const { emit } = await pendingMusic(t);
  const attempt = Audio.inspectYouTube(watch);
  const other = await Audio._runQueuedForTest(() => 'free');
  assert.equal(other, 'free');
  assert.equal(calls.length, 0);
  emit(fixture);
  const risk = await attempt;
  assert.deepEqual(risk.warningTypes, ['non-music']);
  assert.equal(calls.length, 0);
  assert(!JSON.stringify(risk).includes('googlevideo'));
});

test('missing, incomplete and different Music details never stand in for a complete inspection', async t => {
  for (const [label, entry] of [
    ['no result', null], ['missing channel', { ...fixture, channel_id: '' }],
    ['private video', { ...fixture, availability: 'private' }], ['live stream', { ...fixture, is_live: true }],
    ['later video', { ...fixture, id: 'second00001' }],
  ]) {
    await t.test(label, async t => {
      const { emit, release } = await pendingMusic(t);
      const inspect = t.mock.method(Audio, 'getVideoInfo', async () => ({ ...fixture, categories: ['Music'] }));
      const attempt = Audio.inspectYouTube(watch);
      if (entry) emit(entry);
      release();
      await attempt;
      assert.equal(inspect.mock.callCount(), 1);
      assert.equal(inspect.mock.calls[0].arguments[0], watch);
    });
  }
});

test('cancelling a pick does not stop the active search or another subscriber', async t => {
  const { emit, signal } = await pendingMusic(t);
  const a = Audio.inspectYouTube(watch, { requestId: 'cancel-only-this-pick' });
  const b = Audio.inspectYouTube(watch, { requestId: 'keep-other-pick' });
  assert.equal(Audio.cancelImport('cancel-only-this-pick').ok, true);
  await assert.rejects(a, { code: 'IMPORT_CANCELLED' });
  assert(!signal.aborted);
  emit(fixture);
  await b;
  assert.equal(calls.length, 0);
});

test('after the grace period a late valid result stops only the redundant inspection', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { emit, signal } = await pendingMusic(t);
  const backup = Promise.withResolvers();
  t.mock.method(Audio, 'getVideoInfo', (url, signal) => new Promise((_resolve, reject) => {
    backup.resolve(signal);
    signal.addEventListener('abort', () => reject(Object.assign(new Error(), { code: 'IMPORT_CANCELLED' })));
  }));
  const pick = Audio.inspectYouTube(watch);
  t.mock.timers.tick(1000);
  const dedicated = await backup.promise;
  assert(!dedicated.aborted);
  emit(fixture);
  const info = await pick;
  assert.deepEqual(info.warningTypes, ['non-music']);
  assert(dedicated.aborted);
  assert(!signal.aborted);
});

test('a stalled enrichment cannot indefinitely delay the normal inspection', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await pendingMusic(t);
  const inspect = t.mock.method(Audio, 'getVideoInfo', async () => fixture);
  const pick = Audio.inspectYouTube(watch);
  t.mock.timers.tick(1000);
  await pick;
  assert.equal(inspect.mock.callCount(), 1);
});

test('never delay a different selection, browser-specific lookup or viewer request', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { emit } = await pendingMusic(t);
  const inspect = t.mock.method(Audio, 'getVideoInfo', async url => ({ ...fixture, id: Audio.extractVideoId(url) }));
  const a = Audio.inspectYouTube(watch, { cookieBrowser: 'edge', requestId: 'browser' });
  const b = Audio.inspectYouTube('https://www.youtube.com/watch?v=second00001');
  const c = Audio.inspectYouTube(watch, { priority: 'request-info', accountRetry: false });
  await Promise.all([a, b, c]);
  assert.equal(inspect.mock.callCount(), 3);
  emit(fixture);
});

test('general duplicates cannot reorder Music in any update or a completed cache hit', async t => {
  const ids = ['album000001', 'album000002', 'video000003'];
  const y = { id: 'other000001', title: 'Title outside Music' };
  const cards = ids.map((id, i) => musicRow(id, 'Title ' + i));
  t.mock.method(global, 'fetch', async () => musicPage(cards));
  const find = t.mock.method(Audio, '_runYoutubeSearchStream', async () => [
    { id: ids[2], title: 'Duplicate A', duration: 123 },
    y,
    { id: ids[1], title: 'Duplicate B', duration: 234 },
  ]);
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _signal, emit) => {
    emit({ id: ids[2], title: 'Full third', duration: 222 });
    return [];
  });
  const updates = [];
  const options = { preferPublicPage: true, onUpdate: snapshot => updates.push(snapshot) };
  const result = await Audio.searchYouTube('Title', options);
  const cached = await Audio.searchYouTube('Title', options);
  assert.equal(find.mock.callCount(), 1);
  const music = updates.filter(s => s.results.some(r => r.source === 'youtube-music'));
  assert.ok(music.length > 0);
  for (const s of [...music, result, cached]) {
    assert.deepEqual(s.results.map(r => r.videoId), [...ids, y.id]);
    assert.equal(s.nextOffset, 3);
  }
  assert.equal(music[0].results[1].duration, 234);
  assert.equal(music[0].results[2].duration, 123);
  assert.equal(result.results[2].duration, 222);
  assert.equal(updates.length, 5, 'two page updates, Music titles, detail and completion');
});


function song(id, name, artist, type) {
  const row = musicRow(id, name, type);
  const details = row.musicResponsiveListItemRenderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text.runs;
  details.splice(0, 3, { text: artist });
  return row;
}

test('only an unambiguous artist and title match can promote a Music audio track above a cover or MV', async t => {
  const rows = [
    song('cover000001', 'BIRDS OF A FEATHER (Live)', 'Other'),
    song('movie000001', 'BIRDS OF A FEATHER', 'Billie Eilish', 'MUSIC_VIDEO_TYPE_OMV'),
    song('album000001', 'BIRDS OF A FEATHER', 'Billie Eilish'),
  ];
  t.mock.method(global, 'fetch', async () => musicPage(rows));
  const { publicSongs } = require('../server/services/youtube-public-search');
  const lookup = async query => (await publicSongs(query, 10)).map(row => row.id);
  const album = ['album000001', 'cover000001', 'movie000001'];
  const original = ['cover000001', 'movie000001', 'album000001'];
  assert.deepEqual(await lookup('Billie Eilish  Birds of a Feather'), album);
  assert.deepEqual(await lookup('ＢＩＲＤＳ of a feather / BILLIE EILISH'), album);
  for (const q of ['Birds of a Feather', 'Billie', 'Billie Eilish Birds of a Feather Live', 'Other BIRDS OF A FEATHER (LIVE)']) {
    assert.deepEqual(await lookup(q), original);
  }
  rows.push(song('album000002', 'BIRDS OF A FEATHER', 'Billie Eilish'));
  assert.deepEqual(await lookup('Billie Eilish Birds of a Feather'), [...original, 'album000002']);
});

test('a verified Music pick can finish while Windows still drains the redundant extractor', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { emit } = await pendingMusic(t);
  const started = Promise.withResolvers();
  const drained = Promise.withResolvers();
  t.mock.method(Audio, 'getVideoInfo', (_url, signal) => {
    started.resolve(signal);
    return drained.promise;
  });
  const pick = Audio.inspectYouTube(watch);
  t.mock.timers.tick(1000);
  const signal = await started.promise;
  try {
    emit(fixture);
    const first = await Promise.race([pick, new Promise(resolve => setImmediate(() => resolve(null)))]);
    assert.deepEqual(first?.warningTypes, ['non-music']);
    assert.ok(signal.aborted);
    let running = false;
    const next = Audio._runQueuedForTest(() => { running = true; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(running, false, 'both real extractor slots are still occupied');
    drained.reject(Object.assign(new Error(), { code: 'IMPORT_CANCELLED' }));
    await next;
  } finally {
    drained.resolve(fixture);
  }
});

test('the full Music shelf can supply the exact track beyond page size without another fetch', async t => {
  const { publicSongs } = require('../server/services/youtube-public-search');
  const rows = [song('track000001', 'Star', 'Other'), song('track000002', 'Star (Live)', 'Singer'),
    song('album000001', 'Star', 'Singer')];
  const request = t.mock.method(global, 'fetch', async () => musicPage(rows));
  const find = async () => (await publicSongs('Singer Star', 2)).map(r => r.id);
  assert.deepEqual(await find(), ['album000001', 'track000001']);
  rows.push(song('album000002', 'Star', 'Singer'));
  assert.deepEqual(await find(), ['track000001', 'track000002'], 'multiple exact tracks are ambiguous');
  rows[2] = {};
  assert.deepEqual(await find(), ['track000001', 'track000002'], 'invalid tail cannot invalidate good visible rows');
  assert.equal(request.mock.callCount(), 3);
});

test('Music may check the opposite word order once for two unrelated artist hits and a cover', async t => {
  const { publicSongs } = require('../server/services/youtube-public-search');
  const page = [song('track000001', 'Other one', 'Nova Sky'), song('track000002', 'Nova', 'Nova Sky'),
    song('cover000001', 'Orbit', 'Other')];
  const exact = song('album000001', 'Orbit', 'Nova Sky');
  const expected = ['track000001', 'track000002', 'cover000001'];
  let calls, followup;
  const frame = async (second, query = 'Nova Sky Orbit', onFirst) => {
    calls = [];
    followup = second;
    const signal = onFirst?.signal;
    return (await publicSongs(query, 3, signal)).map(r => r.id);
  };
  let cancel;
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'https://music.youtube.com/youtubei/v1/search?alt=json');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    calls.push(JSON.parse(options.body).query);
    if (calls.length === 1) { cancel?.abort(); return musicPage(page); }
    if (followup instanceof Error) throw followup;
    return Array.isArray(followup) ? musicPage(followup) : followup;
  });
  assert.deepEqual(await frame([exact]), ['album000001', ...expected.slice(0, 2)]);
  assert.deepEqual(calls, ['Nova Sky Orbit', 'orbit nova sky']);
  assert.deepEqual(await frame([exact], 'Orbit Nova Sky'), ['album000001', ...expected.slice(0, 2)]);
  assert.deepEqual(calls, ['Orbit Nova Sky', 'nova sky orbit']);
  for (const alt of [page, [exact, song('album000002', 'Orbit', 'Nova Sky')],
    [song('album000001', 'Orbit', 'Nova Sky', 'MUSIC_VIDEO_TYPE_OMV')],
    [song('album000001', 'Orbit (Live)', 'Nova Sky')], [song('album000001', 'Orbit', 'Nova')],
    [song('album000001', 'Nova Sky', 'Orbit')], [song('cover000001', 'Orbit', 'Nova Sky')],
    new Response('', { status: 429 }), new Response('', { status: 403 }), new Error('timed out'), [{}]]) {
    assert.deepEqual(await frame(alt), expected, 'preserve the first valid response');
    assert.equal(calls.length, 2);
  }
  for (const q of ['Orbit', 'Nova Sky', 'Nova Sky Orbit Remix', 'Orbit by Nova Sky', 'Someone Orbit']) {
    assert.deepEqual(await frame([exact], q), expected);
    assert.equal(calls.length, 1);
  }
  cancel = new AbortController();
  await frame([exact], 'Nova Sky Orbit', cancel);
  assert.equal(calls.length, 1);
});
