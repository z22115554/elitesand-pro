'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-progressive-search-'));
for (const [key, dir] of Object.entries({ ELITESAND_DATA_DIR: 'data', ELITESAND_DOWNLOADS_DIR: 'downloads', ELITESAND_LOGS_DIR: 'logs' })) process.env[key] = path.join(runtime, dir);
// Real JSON-lines subprocess tests use Node as an isolated fixture producer.
process.env.ELITESAND_YTDLP_PATH = process.execPath;
const Audio = require('../server/services/audio-processor');
const general = { id: 'g0000000001', title: 'General song', duration: 210 };
const music = { id: 'm0000000001', title: 'Music song', duration: 200 };
const defer = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const stall = signal => new Promise((resolve, reject) => {
  if (signal.aborted) reject(new Error('aborted'));
  else signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
});
test.beforeEach(() => Audio._clearYouTubeSearchCacheForTest());

test('first rows arrive immediately and Music completing after 500ms is retained', async (t) => {
  const release = defer(), first = defer(), updates = [];
  let musicSignal;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_query, _count, _signal, onEntry) => { onEntry(general); return [general]; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_query, _count, signal) => { musicSignal = signal; await release.promise; return [music.id]; });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _signal, onEntry) => { onEntry(music); return [music]; });
  const pending = Audio.searchYouTube('test song', { onUpdate: update => { updates.push(update); first.resolve(); } });
  await first.promise;
  assert.deepEqual(updates[0].results.map(row => row.videoId), [general.id]);
  await new Promise(resolve => setTimeout(resolve, 550));
  assert.equal(musicSignal.aborted, false);
  release.resolve();
  assert.deepEqual((await pending).results.map(row => row.videoId), [music.id, general.id]);
});

test('Music can publish before a stalled general source', async (t) => {
  const release = defer(), first = defer();
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, onEntry) => { await release.promise; onEntry(general); return [general]; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => [music.id]);
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _s, onEntry) => { onEntry(music); return [music]; });
  const pending = Audio.searchYouTube('test song', { onUpdate: update => first.resolve(update) });
  assert.equal((await first.promise).results[0].videoId, music.id);
  release.resolve();
  assert.deepEqual((await pending).results.map(row => row.videoId), [music.id, general.id]);
});

test('the total deadline retains partial general rows and stops outstanding sources', async (t) => {
  let signal, calls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, current, onEntry) => {
    signal = current; calls++; onEntry(general);
    if (calls === 1) return stall(current);
    return [general];
  });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  const result = await Audio.searchYouTube('test song', { timeoutMs: 50, onUpdate() {} });
  assert.equal(result.results[0].videoId, general.id);
  assert.equal(result.timedOut, true); assert.equal(result.partial, true);
  assert.equal(result.nextOffset, 1); assert.equal(result.hasMore, true);
  assert.equal(signal.aborted, true);
  await Audio.searchYouTube('test song', { onUpdate() {} });
  assert.equal(calls, 2, 'partial pages must not freeze behind the success cache');
});

test('individual Music metadata is usable even if its remaining records time out', async (t) => {
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => []);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => [music.id, general.id]);
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, signal, onEntry) => { onEntry(music); return stall(signal); });
  const result = await Audio.searchYouTube('test song', { timeoutMs: 50, onUpdate() {} });
  assert.equal(result.results[0].videoId, music.id); assert.equal(result.timedOut, true);
});

test('empty searches stop at the total deadline with a retryable timeout', async (t) => {
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal) => stall(signal));
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, signal) => stall(signal));
  await assert.rejects(Audio.searchYouTube('test song', { timeoutMs: 35, onUpdate() {} }), { code: 'YOUTUBE_SEARCH_TIMEOUT' });
});

test('cancel aborts all sources and late callbacks cannot publish stale rows', async (t) => {
  const first = defer(); let late, sourceSignal, frames = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal, onEntry) => { late = onEntry; sourceSignal = signal; onEntry(general); return stall(signal); });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, signal) => stall(signal));
  const pending = Audio.searchYouTube('test song', { requestId: 'progress-cancel', onUpdate() { frames++; first.resolve(); } });
  await first.promise; assert.equal(Audio.cancelImport('progress-cancel').ok, true);
  await assert.rejects(pending, { code: 'IMPORT_CANCELLED' });
  assert.equal(sourceSignal.aborted, true); const count = frames;
  late(music); assert.equal(frames, count);
});

test('an external abort also cancels requests with a registered request ID', async (t) => {
  const first = defer(), controller = new AbortController();
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal) => { first.resolve(); return stall(signal); });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  const pending = Audio.searchYouTube('test song', { requestId: 'external-cancel', signal: controller.signal, onUpdate() {} });
  await first.promise; controller.abort(); await assert.rejects(pending, { code: 'IMPORT_CANCELLED' });
});

test('late metadata updates one existing row without moving it or duplicating it', async (t) => {
  const emitted = defer();
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, onEntry) => { onEntry(general); emitted.resolve(); return [general]; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => { await emitted.promise; return [general.id]; });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _s, onEntry) => { const enriched = { ...general, title: 'Official metadata' }; onEntry(enriched); return [enriched]; });
  const updates = [];
  const result = await Audio.searchYouTube('test song', { onUpdate: update => updates.push(update) });
  assert.equal(result.results.length, 1); assert.equal(result.results[0].title, 'Official metadata');
  assert.equal(updates[0].results[0].title, 'General song', 'published snapshots must remain independent');
});

test('paging uses the general cursor even with additional Music songs', async (t) => {
  const entries = Array.from({ length: 20 }, (_, i) => ({ id: `g${String(i).padStart(10, '0')}`, title: `Song ${i}` }));
  let musicCalls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, count, _s, onEntry) => { const selected = entries.slice(0, count); selected.forEach(onEntry); return selected; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => { musicCalls++; return [music.id]; });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async () => [music]);
  const first = await Audio.searchYouTube('test song', { onUpdate() {} });
  assert.equal(first.results.length, 11); assert.equal(first.nextOffset, 10);
  const more = await Audio.searchYouTube('test song', { offset: first.nextOffset, includeMusic: false, onUpdate() {} });
  assert.deepEqual(more.results.map(row => row.videoId), entries.slice(10).map(row => row.id));
  assert.equal(more.nextOffset, 20); assert.equal(musicCalls, 1);
});

test('a full progressive cache is isolated from mutable callers and legacy JSON results', async (t) => {
  let calls = 0;
  t.mock.method(Audio, '_runYoutubeSearch', async () => [general]);
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => { calls++; return [general]; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  await Audio.searchYouTube('test song');
  const first = await Audio.searchYouTube('test song', { onUpdate() {} });
  first.results[0].title = 'caller mutation';
  const second = await Audio.searchYouTube('test song', { onUpdate() {} });
  assert.equal(second.results[0].title, general.title); assert.equal(calls, 1);
});

test('the last page stops at the 50-general-result limit', async (t) => {
  const entries = Array.from({ length: 50 }, (_, i) => ({ id: `g${String(i).padStart(10, '0')}`, title: `Song ${i}` }));
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, count, _s, onEntry) => { assert.equal(count, 50); entries.forEach(onEntry); return entries; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => assert.fail('later pages must not restart Music'));
  const result = await Audio.searchYouTube('test song', { offset: 40, onUpdate() {} });
  assert.equal(result.results.length, 10); assert.equal(result.nextOffset, 50); assert.equal(result.hasMore, false);
});

test('waiting for a busy shared queue is covered by the same total deadline', async (t) => {
  const started = defer(); let calls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal) => { if (++calls === 2) started.resolve(); return stall(signal); });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  const a = Audio.searchYouTube('queue one', { requestId: 'queue-a', onUpdate() {} });
  const b = Audio.searchYouTube('queue two', { requestId: 'queue-b', onUpdate() {} });
  await started.promise;
  await assert.rejects(Audio.searchYouTube('queue three', { timeoutMs: 35, onUpdate() {} }), { code: 'YOUTUBE_SEARCH_TIMEOUT' });
  assert.equal(calls, 2);
  Audio.cancelImport('queue-a'); Audio.cancelImport('queue-b');
  await Promise.allSettled([a, b]);
});

test('JSON-line subprocess output preserves split UTF-8 and arrives before process exit', async () => {
  const first = defer(); let finished = false;
  const script = `const a=Buffer.from(JSON.stringify({id:'unicode0001',title:'歌曲🌊'})+'\\n');const cut=a.indexOf(Buffer.from('歌'))+1;process.stdout.write(a.subarray(0,cut));setTimeout(()=>process.stdout.write(a.subarray(cut)),40);setTimeout(()=>process.stdout.write(JSON.stringify({id:'unicode0002',title:'第二首'})+'\\n'),200);`;
  const pending = Audio._readYouTubeSearchLines(['-e', script], new AbortController().signal, entry => first.resolve(entry)).then(entries => { finished = true; return entries; });
  assert.equal((await first.promise).title, '歌曲🌊'); assert.equal(finished, false);
  assert.deepEqual((await pending).map(entry => entry.title), ['歌曲🌊', '第二首']);
});

test('aborting a live JSON-lines subprocess stops it after preserving its first callback', async () => {
  const first = defer(), controller = new AbortController();
  const pending = Audio._readYouTubeSearchLines(['-e', `console.log(JSON.stringify({id:'cancel00001',title:'First'}));setInterval(()=>{},1000);`], controller.signal, entry => first.resolve(entry));
  assert.equal((await first.promise).title, 'First'); controller.abort();
  await assert.rejects(pending, { code: 'IMPORT_CANCELLED' });
});

test('a repeated partial search displays cached rows immediately and still refreshes its sources', async (t) => {
  let calls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal, onEntry) => {
    calls++; if (calls === 1) onEntry(general);
    return stall(signal);
  });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  await Audio.searchYouTube('test song', { timeoutMs: 35, onUpdate() {} });
  const immediate = [];
  const pending = Audio.searchYouTube('test song', { timeoutMs: 35, onUpdate: update => immediate.push(update) });
  assert.equal(immediate[0].results[0].videoId, general.id);
  const result = await pending;
  assert.equal(result.results[0].videoId, general.id); assert.equal(calls, 2);
});

test('Music titles are selectable before metadata extraction finishes and stay first', async (t) => {
  const started = defer(), release = defer(), updates = [];
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, onEntry) => { onEntry(general); return [general]; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, _s, onEntries) => {
    onEntries([{ id: music.id, title: music.title }]); return [music.id];
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, _s, onEntry) => { started.resolve(); await release.promise; onEntry(music); return [music]; });
  const pending = Audio.searchYouTube('test song', { onUpdate: update => updates.push(update) });
  await started.promise;
  const flat = updates.at(-1);
  assert.deepEqual(flat.results.map(row => row.videoId), [music.id, general.id]);
  assert.equal(flat.results[0].source, 'youtube-music');
  assert.equal(flat.results[0].metadataPending, true);
  assert.equal(flat.results[0].unavailable, false);
  assert.equal(flat.musicPending, false);
  release.resolve();
  const final = await pending;
  assert.equal(final.results[0].metadataPending, false);
  assert.equal(final.results[0].duration, music.duration);
  assert.equal(flat.results[0].metadataPending, true, 'published snapshots remain independent');
});

test('Music discovery that times out preserves its titles and the general-source cursor', async (t) => {
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => [general]);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, _s, onEntries) => {
    onEntries([{ id: music.id, title: music.title }]); return [music.id];
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, signal) => stall(signal));
  const final = await Audio.searchYouTube('test song', { timeoutMs: 40, onUpdate() {} });
  assert.equal(final.results[0].videoId, music.id);
  assert.equal(final.results[0].metadataPending, true);
  assert.equal(final.nextOffset, 1);
  assert.equal(final.partial, true); assert.equal(final.timedOut, true);
  assert.equal(final.musicPending, false);
});

test('a duplicate Music title never replaces already available full metadata with placeholders', async (t) => {
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, onEntry) => { onEntry(general); return [general]; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, _s, onEntries) => {
    onEntries([{ id: general.id, title: 'Flat title' }]); return [general.id];
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async () => { throw Error('metadata unavailable'); });
  const final = await Audio.searchYouTube('test song', { onUpdate() {} });
  assert.equal(final.results.length, 1);
  assert.equal(final.results[0].source, 'youtube-music');
  assert.equal(final.results[0].duration, general.duration);
  assert.equal(final.results[0].title, general.title);
  assert.equal(final.results[0].metadataPending, false);
  assert.equal(final.partial, true);
});

test('Music discovery is settled when no songs are found, including discovery errors', async (t) => {
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => [general]);
  const discover = t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => []);
  assert.equal((await Audio.searchYouTube('no music', { onUpdate() {} })).musicPending, false);
  discover.mock.mockImplementation(async () => { throw Error('unavailable'); });
  const failed = await Audio.searchYouTube('music failed', { onUpdate() {} });
  assert.equal(failed.musicPending, false); assert.equal(failed.partial, true);
  assert.equal(failed.results[0].source, 'youtube');
});

test('cancel after Music title discovery rejects and suppresses late enriched rows', async (t) => {
  const started = defer(); let late, frames = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => [general]);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, _s, onEntries) => {
    onEntries([{ id: music.id, title: music.title }]); return [music.id];
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, signal, onEntry) => { late = onEntry; started.resolve(); return stall(signal); });
  const pending = Audio.searchYouTube('test song', { requestId: 'cancel-flat-music', onUpdate() { frames++; } });
  await started.promise;
  Audio.cancelImport('cancel-flat-music');
  await assert.rejects(pending, { code: 'IMPORT_CANCELLED' });
  const before = frames; late(music); assert.equal(frames, before);
});

test('partial-cache retries retain Music priority when the general source repeats that video', async (t) => {
  let calls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, _s, onEntry) => { onEntry(calls === 0 ? general : music); return []; });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, signal, onEntries) => {
    if (calls++) return stall(signal);
    onEntries([{ id: music.id, title: music.title }]); return [music.id];
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (_ids, signal) => stall(signal));
  await Audio.searchYouTube('test song', { timeoutMs: 35, onUpdate() {} });
  const updates = [];
  const result = await Audio.searchYouTube('test song', { timeoutMs: 35, onUpdate: row => updates.push(row) });
  for (const frame of [...updates, result]) {
    assert.equal(frame.results.find(row => row.videoId === music.id).source, 'youtube-music');
    assert.equal(frame.results[0].videoId, music.id);
  }
});

test('a Music search retains ten early songs beyond 15 seconds and stops at 30 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ready = defer(); let musicSignal;
  const songs = Array.from({ length: 10 }, (_, i) => ({ id: `m${String(i).padStart(10, '0')}`, title: `Music ${i}` }));
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => [general]);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, limit, _signal, onEntries) => {
    assert.equal(limit, 10); onEntries(songs); return songs.map(row => row.id);
  });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async (ids, signal) => {
    assert.equal(ids.length, 10); musicSignal = signal; ready.resolve(); return stall(signal);
  });
  const pending = Audio.searchYouTube('ten Music songs', { onUpdate() {} });
  await ready.promise;
  t.mock.timers.tick(16000);
  assert.equal(musicSignal.aborted, false, 'Music must not stop at the old 15-second budget');
  t.mock.timers.tick(14000);
  const final = await pending;
  assert.equal(final.results.filter(row => row.source === 'youtube-music').length, 10);
  assert.equal(final.nextOffset, 1, 'Music rows must not advance the general cursor');
  assert.equal(final.partial, true); assert.equal(final.timedOut, true);
  assert.equal(musicSignal.aborted, true);
});

test('a general-only page keeps its 15-second budget', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ready = defer();
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal, onEntry) => { onEntry(general); ready.resolve(); return stall(signal); });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => assert.fail('Music is disabled'));
  const pending = Audio.searchYouTube('general only', { includeMusic: false, onUpdate() {} });
  await ready.promise; t.mock.timers.tick(15000);
  const final = await pending;
  assert.equal(final.timedOut, true); assert.equal(final.results[0].videoId, general.id);
});

test('the requested Music page size still limits discovery and metadata work', async (t) => {
  const songs = Array.from({ length: 10 }, (_, i) => ({ id: `m${String(i).padStart(10, '0')}`, title: `Music ${i}` }));
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => []);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async (_q, _n, _s, onEntries) => { onEntries(songs); return songs.map(row => row.id); });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async ids => { assert.equal(ids.length, 2); return []; });
  const final = await Audio.searchYouTube('small page', { limit: 2, onUpdate() {} });
  assert.equal(final.results.length, 2);
});

test('unusable flat records, duplicate IDs and missing emitted indices do not hide the rest of YouTube search', async (t) => {
  const entries = Array.from({ length: 22 }, (_, i) => ({
    id: `p${String(i + 1).padStart(10, '0')}`, title: `Song ${i + 1}`, playlist_index: i + 1,
  }));
  entries[5].title = null;
  entries[7].id = entries[2].id;
  const fakeStream = t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, count, _signal, onEntry) => {
    const page = entries.slice(0, count).filter(entry => entry.playlist_index !== 4);
    page.forEach(onEntry);
    return page;
  });
  const search = offset => Audio.searchYouTube('mixed YouTube records', { offset, includeMusic: false, onUpdate() {} });

  const first = await search(0);
  assert.equal(first.results.length, 7);
  assert.equal(first.nextOffset, 10);
  assert.equal(first.hasMore, true);
  const second = await search(first.nextOffset);
  assert.deepEqual(second.results.map(row => row.videoId), entries.slice(10, 20).map(entry => entry.id));
  assert.equal(second.nextOffset, 20);
  assert.equal(second.hasMore, true);
  const final = await search(second.nextOffset);
  assert.deepEqual(final.results.map(row => row.videoId), entries.slice(20).map(entry => entry.id));
  assert.equal(final.nextOffset, 22);
  assert.equal(final.hasMore, false, 'a genuinely short upstream result is exhausted');
  assert.deepEqual(fakeStream.mock.calls.map(call => call.arguments[1]), [10, 20, 30]);
});

test('full pages without usable rows advance exactly once, with or without optional playlist indices', async (t) => {
  const entries = Array.from({ length: 50 }, (_, i) => ({
    id: `s${String(i + 1).padStart(10, '0')}`, title: i >= 10 && i < 30 ? null : `Song ${i + 1}`,
  }));
  const runner = t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, count, _signal, onEntry) => {
    const selected = entries.slice(0, count);
    selected.forEach(onEntry);
    return selected;
  });
  const search = offset => Audio.searchYouTube('blank intervening pages', { offset, includeMusic: false, onUpdate() {} });

  let offset = 0;
  const pages = [];
  for (let page = 0; page < 5; page++) {
    const result = await search(offset);
    assert.equal(result.nextOffset, offset + 10);
    assert.equal(result.hasMore, page < 4);
    offset = result.nextOffset;
    pages.push(result.results.length);
  }
  assert.deepEqual(pages, [10, 0, 0, 10, 10]);
  assert.deepEqual(runner.mock.calls.map(call => call.arguments[1]), [10, 20, 30, 40, 50]);
});

test('missing or conflicting indices after a source gap cannot drop subsequent rows at the next page boundary', async (t) => {
  const entries = Array.from({ length: 23 }, (_, i) => ({
    id: `m${String(i + 1).padStart(10, '0')}`, title: `Song ${i + 1}`, playlist_index: i + 1,
  }));
  delete entries[10].playlist_index;
  entries[11].playlist_index = 10;
  entries[13].playlist_index = 400;

  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, count, _signal, onEntry) => {
    const rows = entries.slice(0, count).filter(entry => entry.playlist_index !== 4);
    rows.forEach(onEntry);
    return rows;
  });
  const search = offset => Audio.searchYouTube('mixed optional indices', { offset, includeMusic: false, onUpdate() {} });
  const first = await search(0);
  assert.equal(first.results.length, 9);
  assert.equal(first.nextOffset, 10);
  const second = await search(first.nextOffset);
  assert.deepEqual(second.results.map(row => row.videoId), entries.slice(10, 20).map(row => row.id));
  assert.equal(second.nextOffset, 20);
  assert.equal(second.hasMore, true);
  const final = await search(second.nextOffset);
  assert.deepEqual(final.results.map(row => row.videoId), entries.slice(20).map(row => row.id));
  assert.equal(final.nextOffset, 23);
  assert.equal(final.hasMore, false);
});

test('matching desktop searches share a queue slot, replay results and cancel independently', async (t) => {
  const firstRow = defer(), finishMusic = defer();
  let sourceSignal, generalCalls = 0, musicCalls = 0, enrichCalls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal, publish) => {
    generalCalls++;
    sourceSignal = signal;
    publish(general);
    return [general];
  });
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => { musicCalls++; return [music.id]; });
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async () => { enrichCalls++; await finishMusic.promise; return [music]; });

  let firstFrames = 0;
  const first = Audio.searchYouTube('test   song', {
    requestId: 'joined-first',
    onUpdate(update) {
      firstFrames++;
      update.results[0].title = 'a caller changed its snapshot';
      firstRow.resolve();
    },
  });
  await firstRow.promise;
  const frames = [];
  const second = Audio.searchYouTube(' test song ', {
    requestId: 'joined-second',
    onUpdate(update) { frames.push(update); },
  });
  let queuedWorkStarted = false;
  const selectedSong = Audio._runQueuedForTest(() => { queuedWorkStarted = true; }, 'single');
  try {
    assert.equal(frames[0]?.results[0].title, general.title);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(queuedWorkStarted, true, 'an unrelated selected song can use the second slot');
    const framesBeforeCancel = firstFrames;
    Audio.cancelImport('joined-first');
    await assert.rejects(first, { code: 'IMPORT_CANCELLED' });
    assert.equal(sourceSignal.aborted, false);
    finishMusic.resolve();
    const result = await second;
    assert.deepEqual(result.results.map(row => row.videoId), [music.id, general.id]);
    assert.deepEqual([generalCalls, musicCalls, enrichCalls], [1, 1, 1]);
    assert.equal(firstFrames, framesBeforeCancel, 'the cancelled subscriber gets no later frames');
    await selectedSong;
  } finally {
    finishMusic.resolve();
    await Promise.allSettled([first, second, selectedSong]);
  }
});

test('cancelling the last matching desktop search aborts its source and permits an immediate retry', async (t) => {
  const firstSource = defer();
  const client = new AbortController();
  let calls = 0, sourceSignal;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal) => {
    if (++calls !== 1) return [general];
    sourceSignal = signal;
    firstSource.resolve();
    return stall(signal);
  });
  const options = { includeMusic: false, onUpdate() {} };
  const first = Audio.searchYouTube('cancel all desktop', { ...options, requestId: 'cancel-a' });
  const second = Audio.searchYouTube('cancel all desktop', { ...options, requestId: 'cancel-b', signal: client.signal });
  await firstSource.promise;
  Audio.cancelImport('cancel-a');
  assert.equal(sourceSignal.aborted, false);
  client.abort();
  assert.equal(sourceSignal.aborted, true);
  const retry = Audio.searchYouTube('cancel all desktop', options);
  await Promise.all([first, second].map(promise => assert.rejects(promise, { code: 'IMPORT_CANCELLED' })));
  assert.equal((await retry).results[0].videoId, general.id);
  assert.equal(calls, 2);
});

test('viewer lookup cannot join a desktop job, and a later partial result cannot replace a complete cache', async (t) => {
  const slowStarted = defer(), viewerStarted = defer();
  let calls = 0;
  t.mock.method(Audio, '_runYoutubeSearchStream', async (_q, _n, signal, publish) => {
    if (++calls === 1) {
      publish({ ...general, title: 'Slow partial' });
      slowStarted.resolve();
      return stall(signal);
    }
    return [general];
  });
  const common = { includeMusic: false, onUpdate() {} };
  const slow = Audio.searchYouTube('same separate priority', { ...common, timeoutMs: 100 });
  await slowStarted.promise;
  const finished = await Audio.searchYouTube('same separate priority', {
    ...common, timeoutMs: 100, priority: 'request-search', signal: new AbortController().signal,
    onStarted: () => viewerStarted.resolve(),
  });
  await viewerStarted.promise;
  assert.equal(finished.results[0].title, general.title);
  assert.equal((await slow).partial, true);
  const cached = await Audio.searchYouTube('same separate priority', common);
  assert.equal(cached.results[0].title, general.title);
  assert.equal(cached.partial, false);
  assert.equal(calls, 2);
});

test('anonymous inspection uses fresh complete metadata for its selected Music video and still warns', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const official = {
    ...music, title: 'Synthetic education clip', duration: 45, channel: 'Tester',
    channel_id: 'fixture-channel', categories: ['Education'], availability: 'public',
  };
  const unexpected = { ...official, id: 'z0000000001' };
  const incomplete = { ...official, id: 'i0000000001', categories: [] };
  const restricted = { ...official, id: 'r0000000001', availability: 'subscriber_only' };
  const regular = { ...official, id: general.id };
  t.mock.method(Audio, '_runYoutubeSearchStream', async () => [regular]);
  t.mock.method(Audio, '_runYouTubeMusicSearchIds', async () => [official.id, incomplete.id, restricted.id]);
  t.mock.method(Audio, '_enrichYouTubeIdsStream', async () => [official, unexpected, incomplete, restricted]);
  const extracted = t.mock.method(Audio, 'getVideoInfo', async () => ({
    title: 'Freshly inspected', channelId: 'fresh-channel', channel: 'Fresh channel', duration: 210, categories: ['Music'],
  }));
  const url = id => 'https://www.youtube.com/watch?v=' + id;
  await Audio.searchYouTube('metadata fixture search', { onUpdate() {} });

  const assessed = await Audio.inspectYouTube(url(official.id));
  assert.equal(assessed.channelId, official.channel_id);
  assert.deepEqual(assessed.warningTypes, ['too-short', 'non-music']);
  assert.equal(extracted.mock.callCount(), 0);
  await Audio.inspectYouTube(url(official.id), { cookieBrowser: 'edge' });
  for (const row of [unexpected, incomplete, restricted, regular]) await Audio.inspectYouTube(url(row.id));
  assert.equal(extracted.mock.callCount(), 5);
  assert.equal(extracted.mock.calls[0].arguments[2].cookieBrowser, 'edge');
  const cancelled = new AbortController();
  cancelled.abort();
  await assert.rejects(Audio.inspectYouTube(url(official.id), {
    requestId: 'cached-inspect-cancel', signal: cancelled.signal,
  }), { code: 'IMPORT_CANCELLED' });
  now += 60_000;
  assert.equal((await Audio.inspectYouTube(url(official.id))).title, 'Freshly inspected');
  assert.equal(extracted.mock.callCount(), 6);
});
