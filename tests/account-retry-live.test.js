'use strict';

// 直播的匯入、下載前檢查和私人歌單：登入不代表同意，使用者明確選擇才借帳號一次。
// 不連網、不跑 yt-dlp：把 AudioProcessor 裡實際跑 yt-dlp 的那層換成假的。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const AudioProcessor = require('../server/services/audio-processor');
const sources = require('../server/services/player-mode-sources');

const SESSION = ['--cookies', 'C:/tmp/session-cookies.txt'];

function provider({ available = true } = {}) {
  const calls = { sessions: 0, checks: 0 };
  return {
    calls,
    value: {
      available: () => available,
      listPlaylists: async () => [],
      withSession: async (run) => { calls.sessions += 1; return run([...SESSION]); },
      checkSession: () => { calls.checks += 1; },
    },
  };
}

function withStub(name, impl, fn) {
  const original = AudioProcessor[name];
  AudioProcessor[name] = impl;
  return Promise.resolve().then(fn).finally(() => { AudioProcessor[name] = original; });
}

test.afterEach(() => sources.setAccountProvider(null));

// 每個測試用不同的影片 id：processYouTube 會合併同一支影片進行中的請求。
let vid = 0;
const nextUrl = () => `https://www.youtube.com/watch?v=acctRetry${String(++vid).padStart(2, '0')}`;

test('yt-dlp 的話在 error.stderr（訊息只剩 exited with code）：照樣認得出「要登入」與「私人歌單」', () => {
  const auth = Object.assign(new Error('yt-dlp exited with code 1'), { stderr: 'ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users.' });
  assert.equal(AudioProcessor.isYouTubeAuthRequiredError(auth), true);
  assert.equal(AudioProcessor.isYouTubeAuthRequiredError(new Error('yt-dlp exited with code 1')), false);
  const privateList = Object.assign(new Error('yt-dlp exited with code 1'), { stderr: 'ERROR: [youtube:tab] PLx: YouTube said: The playlist does not exist.' });
  assert.equal(AudioProcessor._isPlaylistAccountNeededErrorForTest(privateList), true);
  assert.equal(AudioProcessor._isPlaylistAccountNeededErrorForTest(Object.assign(new Error('yt-dlp exited with code 1'), { stderr: 'ERROR: HTTP Error 500' })), false);
});

test('直播匯入：登入著也只跑匿名，使用者選擇備援後直接以帳號處理一次', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const seen = [];
  await withStub('_processYouTube', async (url, options) => {
    seen.push(options.sessionCookieArgs || null);
    if (!options.sessionCookieArgs) throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' });
    return { id: 'ok', title: 'done' };
  }, async () => {
    const url = nextUrl();
    await assert.rejects(AudioProcessor.processYouTube(url), { code: 'YOUTUBE_AUTH_REQUIRED' });
    assert.equal(p.calls.sessions, 0);
    const track = await AudioProcessor.processYouTube(url, { useAccount: true });
    assert.equal(track.id, 'ok');
  });
  assert.deepEqual(seen, [null, SESSION]);
  assert.equal(p.calls.sessions, 1);
});

test('直播匯入：不是「要登入」的失敗、沒登入、選了瀏覽器登入狀態、或明說不用帳號 → 都不碰帳號', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  let runs = 0;
  const failing = async () => { runs += 1; throw Object.assign(new Error('影片不可用'), { code: 'VIDEO_UNAVAILABLE' }); };
  await withStub('_processYouTube', failing, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), {}), /影片不可用/);
  });
  assert.equal(p.calls.sessions, 0);

  const authFail = async () => { runs += 1; throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' }); };
  await withStub('_processYouTube', authFail, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), { cookieBrowser: 'edge' }), /需要登入/);
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), { accountRetry: false }), /需要登入/);
  });
  assert.equal(p.calls.sessions, 0);

  sources.setAccountProvider(provider({ available: false }).value);
  runs = 0;
  await withStub('_processYouTube', authFail, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), {}), /需要登入/);
  });
  assert.equal(runs, 1, '沒登入：只跑匿名那一次');
});

test('直播匯入：帳號重試也要登入 → 錯誤照常往上，並請帳號背後確認工作階段', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  await withStub('_processYouTube', async () => { throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' }); }, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), { useAccount: true }), /需要登入/);
  });
  assert.equal(p.calls.sessions, 1);
  assert.equal(p.calls.checks, 1);
});

test('帳號重試回傳本次失敗的真正原因；取消照實往上', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  await withStub('_processYouTube', async (url, options) => {
    if (!options.sessionCookieArgs) throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' });
    throw Object.assign(new Error('格式不支援'), { code: 'FORMAT_UNAVAILABLE' });
  }, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), { useAccount: true }), { code: 'FORMAT_UNAVAILABLE' });
  });
  assert.equal(p.calls.checks, 0, '不是要登入，不必確認工作階段');
  await withStub('_processYouTube', async (url, options) => {
    if (!options.sessionCookieArgs) throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' });
    throw Object.assign(new Error('匯入已取消'), { code: 'IMPORT_CANCELLED' });
  }, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), { useAccount: true }), { code: 'IMPORT_CANCELLED' });
  });
});

test('下載前檢查：要登入時用帳號再讀一次影片資訊；觀眾點歌（accountRetry:false）不用帳號', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const seen = [];
  const info = { id: 'abc', title: '歌', duration: 200, channel: '頻道', categories: ['Music'] };
  await withStub('getVideoInfo', async (url, signal, options) => {
    seen.push(options.sessionCookieArgs || null);
    if (!options.sessionCookieArgs) throw Object.assign(new Error('yt-dlp exited with code 1'), { stderr: 'ERROR: Sign in to confirm your age' });
    return info;
  }, async () => {
    const url = nextUrl();
    await assert.rejects(AudioProcessor.inspectYouTube(url));
    assert.equal(p.calls.sessions, 0);
    const assessment = await AudioProcessor.inspectYouTube(url, { useAccount: true });
    assert.ok(assessment);
    assert.deepEqual(seen, [null, SESSION]);
    seen.length = 0;
    await assert.rejects(AudioProcessor.inspectYouTube(nextUrl(), { accountRetry: false }));
    assert.deepEqual(seen, [null]);
  });
  assert.equal(p.calls.sessions, 1);
});

test('貼上的歌單：私人歌單匿名讀不到 → 用帳號重讀；沒要求時照舊只讀匿名', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const seen = [];
  await withStub('getPlaylistDetails', async (url, limit, cookieArgs = []) => {
    seen.push(cookieArgs.length ? cookieArgs : null);
    if (!cookieArgs.length) throw Object.assign(new Error('無法取得播放清單內容'), { code: 'PLAYLIST_NEEDS_ACCOUNT' });
    return { title: '私人', entries: [{ id: 'v1' }, { id: 'v2' }] };
  }, async () => {
    const url = 'https://www.youtube.com/playlist?list=PLprivate';
    await assert.rejects(AudioProcessor.getPlaylistEntries(url), { code: 'PLAYLIST_NEEDS_ACCOUNT' });
    assert.equal(p.calls.sessions, 0);
    const entries = await AudioProcessor.getPlaylistEntries(url, 300, { useAccount: true });
    assert.equal(entries.length, 2);
    assert.deepEqual(seen, [null, SESSION]);
    seen.length = 0;
    await assert.rejects(AudioProcessor.getPlaylistEntries('https://www.youtube.com/playlist?list=PLprivate'));
    assert.deepEqual(seen, [null]);
  });
});

test('原始碼：播放模式讀帳號歌單把 PLAYLIST_NEEDS_ACCOUNT 當成要用帳號；觀眾點歌的檢查不用帳號', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.match(read('server/services/player-mode.js'), /error\?\.code === 'PLAYLIST_NEEDS_ACCOUNT'/);
  assert.match(read('server/services/twitch-service/requests.js'), /inspectYouTube\(url, \{[\s\S]*?accountRetry: false\b/);
  const processor = read('server/services/audio-processor.js');
  assert.match(processor, /error\.code = 'PLAYLIST_NEEDS_ACCOUNT'/);
});


test('inspection passes one-time metadata to the matching download until its exact expiry', async (t) => {
  let now = Date.UTC(2026, 0, 1);
  t.mock.method(Date, 'now', () => now);
  const fixtureBoundary = 600_000;
  const stoppedAtDownload = new Error('fixture stops at the download boundary');
  const seen = [];
  const provided = new Map();
  t.mock.method(AudioProcessor, 'getVideoInfo', async (url) => {
    const id = AudioProcessor.extractVideoId(url);
    const info = { id, title: 'Fixture ' + id, duration: 60 };
    provided.set(id, info);
    return info;
  });
  t.mock.method(AudioProcessor, 'downloadWithMetadata', (url, _progress, prefetched) => {
    seen.push({ id: AudioProcessor.extractVideoId(url), prefetched });
    throw stoppedAtDownload;
  });

  for (const elapsed of [0, 1, fixtureBoundary - 1, fixtureBoundary, fixtureBoundary + 1, 2 * fixtureBoundary]) {
    const watched = nextUrl();
    const id = AudioProcessor.extractVideoId(watched);
    const shorter = 'https://youtu.be/' + id;
    const other = nextUrl();
    const otherId = AudioProcessor.extractVideoId(other);
    await AudioProcessor.inspectYouTube(watched, { accountRetry: false });
    now += elapsed;

    for (const url of [other, shorter, watched]) {
      await assert.rejects(AudioProcessor.processYouTube(url, { accountRetry: false }), error => error === stoppedAtDownload);
    }
    const expected = elapsed < fixtureBoundary ? provided.get(id) : null;
    assert.deepEqual(seen.splice(0), [
      { id: otherId, prefetched: null },
      { id, prefetched: expected },
      { id, prefetched: null },
    ], 'metadata lookup after ' + elapsed + ' ms');
  }
});

test('備援必須明確選用、登入有效、不是批次或瀏覽器；一律不可退回匿名', async (t) => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const methods = ['processYouTube', 'inspectYouTube', 'getPlaylistEntries'];
  const attempts = (options) => methods.map((name) => name === 'getPlaylistEntries'
    ? AudioProcessor.getPlaylistEntries('https://www.youtube.com/playlist?list=PLprivate', 300, options)
    : AudioProcessor[name](nextUrl(), options));
  let count = 0;
  for (const name of ['_processYouTube', 'getVideoInfo', 'getPlaylistDetails']) {
    t.mock.method(AudioProcessor, name, async () => { count++; throw new Error('不應執行'); });
  }
  for (const flags of [{ cookieBrowser: 'edge' }, { isBatch: true }, { accountRetry: false }]) {
    await Promise.all(attempts({ useAccount: true, ...flags }).map((work) => assert.rejects(work, { code: 'INVALID_YOUTUBE_AUTH' })));
  }
  assert.equal(p.calls.sessions, 0);
  for (const login of [provider({ available: false }).value, { ...p.value, withSession: run => run([]) }]) {
    sources.setAccountProvider(login);
    await Promise.all(attempts({ useAccount: true }).map((work) => assert.rejects(work, { code: 'NOT_SIGNED_IN' })));
  }
  assert.equal(count, 0);
});

test('帳號、瀏覽器、匿名的預檢資料互不通用，切換帳號與工作也不重用', async (t) => {
  const p = provider();
  let generation = 0;
  sources.setAccountProvider({ ...p.value, sessionGeneration: () => generation });
  const stop = new Error('停在下載前');
  const seen = [];
  const info = { title: '本次檢查', duration: 30 };
  t.mock.method(AudioProcessor, 'getVideoInfo', async () => info);
  t.mock.method(AudioProcessor, 'downloadWithMetadata', (url, progress, cached) => {
    seen.push(cached);
    throw stop;
  });
  const modes = [{}, { useAccount: true }, { cookieBrowser: 'edge' }, { cookieBrowser: 'chrome' }];
  for (const inspect of modes) {
    for (const download of modes) {
      const url = nextUrl();
      await AudioProcessor.inspectYouTube(url, inspect);
      await assert.rejects(AudioProcessor.processYouTube(url, download), error => error === stop);
      assert.equal(seen.shift(), inspect === download ? info : null);
    }
  }
  const options = { useAccount: true, requestId: 'job' };
  const url = nextUrl();
  await AudioProcessor.inspectYouTube(url, options);
  await assert.rejects(AudioProcessor.processYouTube(url, { ...options, requestId: 'other' }), error => error === stop);
  generation++;
  await assert.rejects(AudioProcessor.processYouTube(url, options), error => error === stop);
  assert.deepEqual(seen, [null, null]);
});

test('同影片只能合併同來源的工作，不借用帳號結果或同時寫入相同檔案', async (t) => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const url = nextUrl();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const run = t.mock.method(AudioProcessor, '_processYouTube', () => gate);
  const first = AudioProcessor.processYouTube(url, { useAccount: true });
  const second = AudioProcessor.processYouTube(url, { useAccount: true });
  try {
    for (const options of [{}, { cookieBrowser: 'edge' }, { isBatch: true }, { useAccount: true, requestId: 'other' }]) {
      await assert.rejects(AudioProcessor.processYouTube(url, options), { code: 'IMPORT_BUSY' });
    }
    assert.equal(run.mock.callCount(), 1);
  } finally { release('ok'); }
  assert.deepEqual(await Promise.all([first, second]), ['ok', 'ok']);
  assert.equal(p.calls.sessions, 1);
});

test('在佇列中切換帳號、取消工作，排到後不讀取新的登入狀態', async (t) => {
  const p = provider();
  let generation = 0;
  sources.setAccountProvider({ ...p.value, sessionGeneration: () => generation });
  const run = t.mock.method(AudioProcessor, '_processYouTube', async () => 'unexpected');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const slots = [1, 2].map(() => AudioProcessor._runQueuedForTest(() => gate));
  const switched = AudioProcessor.processYouTube(nextUrl(), { useAccount: true });
  const aborted = AudioProcessor.processYouTube(nextUrl(), { useAccount: true, requestId: 'cancel-me' });
  generation++;
  try {
    AudioProcessor.cancelImport('cancel-me');
    await assert.rejects(aborted, { code: 'IMPORT_CANCELLED' });
  } finally { release(); }
  await Promise.all(slots);
  await assert.rejects(switched, { code: 'NOT_SIGNED_IN' });
  assert.equal(run.mock.callCount(), 0);
  assert.equal(p.calls.sessions, 0);
});

test('備援下載若在收到 metadata 前失敗，不可再借帳號或把 429 轉成登入錯誤', async (t) => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const wrong = t.mock.method(AudioProcessor, 'getVideoInfo', async () => null);
  const failure = Object.assign(new Error('HTTP Error 429'), { code: 'YOUTUBE_RATE_LIMITED' });
  const task = t.mock.method(AudioProcessor, 'downloadWithMetadata', () => ({
    metadata: Promise.reject(Object.assign(new Error('no metadata'), { code: 'YTDLP_METADATA' })),
    completed: Promise.reject(failure),
  }));
  await assert.rejects(AudioProcessor.processYouTube(nextUrl(), { useAccount: true }), error => error === failure);
  assert.equal(task.mock.callCount(), 1);
  assert.equal(wrong.mock.callCount(), 0);
  assert.equal(p.calls.sessions, 1);
  assert.equal(p.calls.checks, 0);
});

test('明確允許時預檢可取同影片的本機音軌，其他情形仍照常檢查', async (t) => {
  const api = require('../server/routes/api');
  const library = require('../server/services/library-store');
  const { downloadsDir } = require('../server/utils/app-paths');
  const route = api.stack.find(item => item.route?.path === '/youtube/inspect').route;
  assert.equal(route.stack[0].handle, require('../server/middleware/require-pin'));
  const id = 'localReady1', url = 'https://www.youtube.com/watch?v=' + id;
  const filename = 'local-ready-' + process.pid + '.mp3';
  const file = path.join(downloadsDir, filename);
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.writeFileSync(file, Buffer.alloc(2048, 1), { flag: 'wx' });
  t.after(() => fs.unlinkSync(file));
  const stored = { id, url, title: '模擬歌曲', filename, source: 'youtube', videoId: id, duration: 180 };
  let meta = stored;
  const calls = t.mock.method(AudioProcessor, 'inspectYouTube', async () => ({ warning: false, remote: true }));
  t.mock.method(library, 'peekEntry', () => meta);
  t.mock.method(library, 'getEntry', () => ({ ...meta, lyrics: '[00:01.00]手動校正', privateField: 'omit' }));
  const post = async (extra = {}) => {
    const res = { status() { return this; }, json(value) { this.data = value; } };
    await route.stack.at(-1).handle({ body: { url, allowLibraryHit: true, ...extra }, socket: { remoteAddress: '127.0.0.1' } }, res);
    return res.data;
  };
  const hit = await post();
  assert.equal(hit.cachedTrack?.id, id);
  assert.equal(hit.cachedTrack.lyrics, '[00:01.00]手動校正');
  assert.equal(hit.cachedTrack.privateField, undefined);
  assert.equal(calls.mock.callCount(), 0);
  for (const extra of [{ allowLibraryHit: undefined }, { allowLibraryHit: 'true' }, { useAccount: true },
    { cookieBrowser: 'edge' }, { restoreTrackId: id }, { forceReplace: true }, { isBatch: true }, { twitchRequestId: 't' }]) {
    assert.equal((await post(extra)).assessment?.remote, true, JSON.stringify(extra));
  }
  for (const override of [{ source: 'local' }, { id: 'other' }, { videoId: 'other' }, { url: url + '0' },
    { duration: 12 }, { duration: 0 }, { originalName: 'podcast 演示' }, { filename: filename + '.missing' }]) {
    meta = { ...stored, ...override };
    assert.equal((await post()).assessment?.remote, true, JSON.stringify(override));
  }
  meta = stored;
  fs.truncateSync(file);
  assert.equal((await post()).assessment?.remote, true, '零長度檔案無法播放');
});

test('自動製作只沿用同一支影片的完整配對，缺檔、混版、替換中仍需重做', async (t) => {
  const api = require('../server/routes/api');
  const library = require('../server/services/library-store');
  const audio = require('../server/services/webgpu-audio-admission');
  const { downloadsDir } = require('../server/utils/app-paths');
  const route = api.stack.find(item => item.route?.path === '/youtube/inspect').route;
  const id = 'localStems1', url = 'https://www.youtube.com/watch?v=' + id;
  const stem = 'pair-' + process.pid;
  const filename = stem + '.mp3', vocalsFile = stem + '_(vocals)_vocals_mel_band_roformer.mp3';
  const instrumentalFile = stem + '_(other)_vocals_mel_band_roformer.mp3';
  const saved = { id, url, source: 'youtube', title: '模擬歌曲', duration: 180, filename,
    vocalsFile, instrumentalFile, separationStatus: 'done' };
  const wav = { vocalsFile: stem + '.webgpu-100.vocals.wav', instrumentalFile: stem + '.webgpu-100.instrumental.wav' };
  const other = stem + '.webgpu-101.instrumental.wav';
  fs.mkdirSync(downloadsDir, { recursive: true });
  for (const name of [filename, vocalsFile, instrumentalFile, other, ...Object.values(wav)]) {
    const file = path.join(downloadsDir, name);
    fs.writeFileSync(file, Buffer.alloc(64, 1), { flag: 'wx' });
    t.after(() => fs.unlinkSync(file));
  }
  let current = saved, duration = 180, change;
  t.mock.method(library, 'peekEntry', () => current);
  t.mock.method(library, 'getEntry', () => ({ ...current }));
  t.mock.method(AudioProcessor, 'inspectYouTube', async () => ({ remote: true }));
  const reads = t.mock.method(audio, 'readAudioSeconds', async (file) => {
    change?.();
    return path.basename(file) === instrumentalFile ? duration : 180;
  });
  async function inspect(autoSeparate = true) {
    const res = { json(data) { this.data = data; } };
    await route.stack.at(-1).handle({ body: { url, allowLibraryHit: true, autoSeparate },
      socket: { remoteAddress: '127.0.0.1' } }, res);
    return res.data;
  }
  assert.equal((await inspect(false)).separationReady, undefined);
  assert.equal(reads.mock.callCount(), 0);
  assert.equal((await inspect()).separationReady, true);
  for (const seconds of [undefined, 120, 180.5]) {
    duration = seconds;
    assert.equal((await inspect()).separationReady, undefined);
  }
  duration = 180;
  current = { ...saved, ...wav };
  assert.equal((await inspect()).separationReady, true);
  for (const patch of [{ ...wav, instrumentalFile: other }, { vocalsFile: instrumentalFile },
    { vocalsFile: 'missing.mp3' }, { separationStatus: 'failed' }, { separationStatus: 'processing' }]) {
    current = { ...saved, ...patch };
    const result = await inspect();
    assert.equal(result.cachedTrack.id, id);
    assert.equal(result.separationReady, undefined);
  }
  current = { ...saved, videoId: 'anotherSong' };
  assert.equal((await inspect()).assessment.remote, true);
  current = saved;
  change = () => { current = { ...saved, separationStatus: 'processing' }; };
  const changed = await inspect();
  assert.equal(changed.separationReady, undefined);
  assert.equal(changed.cachedTrack.separationStatus, 'processing');
  current = saved;
  change = null;
  fs.utimesSync(path.join(downloadsDir, vocalsFile), 1, 1);
  assert.equal((await inspect()).separationReady, undefined);
  fs.truncateSync(path.join(downloadsDir, vocalsFile), 12);
  assert.equal((await inspect()).separationReady, undefined);
  fs.truncateSync(path.join(downloadsDir, vocalsFile));
  assert.equal((await inspect()).separationReady, undefined);
});

test('三條 API 都要 PIN、本機、明確布林、單一來源；匿名失敗才回傳備援選項', async (t) => {
  const api = require('../server/routes/api');
  const pin = require('../server/middleware/require-pin');
  const p = provider();
  sources.setAccountProvider(p.value);
  const generation = 12345;
  p.value.sessionGeneration = () => generation;
  sources.setAccountProvider(p.value);
  const fakePath = 'test-private-session.txt';
  const auth = Object.assign(new Error(fakePath), { code: 'YOUTUBE_AUTH_REQUIRED' });
  const playlist = Object.assign(new Error(fakePath), { code: 'PLAYLIST_NEEDS_ACCOUNT' });
  t.mock.method(AudioProcessor, '_processYouTube', async () => { throw auth; });
  t.mock.method(AudioProcessor, 'getVideoInfo', async () => { throw auth; });
  t.mock.method(AudioProcessor, 'getPlaylistDetails', async () => { throw playlist; });
  for (const path of ['/youtube', '/youtube/inspect', '/youtube/playlist']) {
    const isPlaylist = path.endsWith('/playlist');
    const url = isPlaylist ? 'https://www.youtube.com/playlist?list=PLprivate' : nextUrl();
    const route = api.stack.find(item => item.route?.path === path).route;
    assert.equal(route.stack[0].handle, pin);
    const post = async (body, remoteAddress = '::ffff:127.0.0.1') => {
      const res = {
        status(n) { this.statusCode = n; return this; },
        json(value) { this.data = value; },
      };
      await route.stack.at(-1).handle({ body: { url, ...body }, socket: { remoteAddress }, headers: { 'x-forwarded-for': '127.0.0.1' } }, res);
      return res;
    };
    const before = p.calls.sessions;
    for (const useAccount of [1, 'true', [], {}, null]) {
      assert.equal((await post({ useAccount })).statusCode, 400);
    }
    for (const flags of [{ cookieBrowser: 'edge' }, { isBatch: true }, { twitchRequestId: 'twitch' }, { requestedBy: 'viewer' }]) {
      assert.equal((await post({ useAccount: true, ...flags })).statusCode, 400);
    }
    assert.equal((await post({ useAccount: true }, '192.168.1.7')).statusCode, 403);
    const anon = await post({ accountRetry: true, sessionCookieArgs: SESSION });
    assert.equal(anon.data.code, isPlaylist ? 'PLAYLIST_NEEDS_ACCOUNT' : 'YOUTUBE_AUTH_REQUIRED');
    assert.equal(anon.data.accountFallback, true);
    assert.equal((await post({}, '192.168.1.7')).data.accountFallback, false);
    for (const context of [{ isBatch: true }, { twitchRequestId: 'viewer' }, { requestedBy: 'viewer' }]) {
      assert.equal((await post(context)).data.accountFallback, false);
    }
    assert.equal(p.calls.sessions, before);
    for (const accountGeneration of [null, generation - 1, String(generation), false]) {
      const stale = await post({ useAccount: true, accountGeneration });
      assert.equal(stale.statusCode, 422);
      assert.equal(stale.data.code, 'YOUTUBE_ACCOUNT_REQUIRED');
      assert.equal(p.calls.sessions, before, '確認視窗之後換了帳號，連一次也不能借');
    }
    const retry = await post({ useAccount: true, accountGeneration: generation }, '::1');
    assert.equal(retry.data.code, anon.data.code);
    assert.equal(retry.data.accountFallback, false);
    assert.ok(!retry.data.browserCookieFallback);
    assert.ok(!JSON.stringify(retry.data).includes(fakePath));
    assert.equal(p.calls.sessions, before + 1);
    sources.setAccountProvider(null);
    const expired = await post({ useAccount: true });
    assert.equal(expired.data.code, 'YOUTUBE_ACCOUNT_REQUIRED');
    assert.equal(expired.data.accountFallback, false);
    sources.setAccountProvider(p.value);
  }
});

test('登入、登出、重新登入後，舊面板的預檢和下載不能沿用先前的授權', async (t) => {
  const { createPlayerAccount } = require('../server/services/player-account');
  let signedIn = false;
  const service = createPlayerAccount({
    secureStorage: { probe: async () => false },
    createAccount: () => ({
      async signIn() { signedIn = true; return { ok: true }; },
      async signOut() { signedIn = false; return { ok: true }; },
      async status() { return { signedIn }; },
      async listMyPlaylists() { return { ok: true, playlists: [] }; },
      async cookieArgsFor(run) { return run(SESSION, { signedIn }); },
    }),
  });
  sources.setAccountProvider(service.provider);
  t.mock.method(AudioProcessor, 'getVideoInfo', async () => ({ title: 'test', duration: 10 }));
  const run = t.mock.method(AudioProcessor, '_processYouTube', async () => 'unexpected');
  const url = nextUrl();
  assert.equal(service.publicStatus().sessionGeneration, null);
  await service.signIn();
  await service._waitForSignIn();
  const accountGeneration = service.publicStatus().sessionGeneration;
  assert.ok(Number.isSafeInteger(accountGeneration));
  const options = { useAccount: true, accountGeneration, requestId: 'checked' };
  await AudioProcessor.inspectYouTube(url, options);
  await service.signOut();
  assert.equal(service.publicStatus().sessionGeneration, null);
  await service.signIn();
  await service._waitForSignIn();
  assert.notEqual(service.publicStatus().sessionGeneration, accountGeneration);
  await assert.rejects(AudioProcessor.processYouTube(url, options), { code: 'NOT_SIGNED_IN' });
  assert.equal(run.mock.callCount(), 0);
});

test('yt-dlp 使用 --cookies 遇到 429、DNS、逾時時保留真正原因，不再要求登入', async (t) => {
  // 只替換子程序邊界，走正式的影片／歌單參數與 stderr 解析，不連線、不讀取任何帳號。
  const { promisify } = require('node:util');
  const { execFile } = require('../server/utils/owned-process');
  const { classifyImportError } = require('../server/utils/import-error');
  const capabilities = require('../server/utils/ytdlp-capabilities');
  t.mock.method(capabilities, 'ensure', async () => ({}));
  let stderr;
  const calls = [];
  t.mock.method(execFile, promisify.custom, async (file, args) => {
    calls.push(args);
    throw Object.assign(new Error('yt-dlp exited with code 1'), { stderr });
  });
  const file = require.resolve('../server/services/audio-processor');
  const old = require.cache[file];
  delete require.cache[file];
  let processor;
  try { processor = require(file); } finally { require.cache[file] = old; }
  const p = provider();
  sources.setAccountProvider(p.value);
  const options = { useAccount: true };
  for (const [reason, expected] of [
    ['HTTP Error 429: Too Many Requests', 'YOUTUBE_RATE_LIMITED'],
    ['getaddrinfo failed', 'YOUTUBE_UNREACHABLE'],
    ['connection timed out', 'YOUTUBE_UNREACHABLE'],
  ]) {
    stderr = 'ERROR: ' + reason + ' --cookies ' + SESSION[1];
    for (const run of [
      () => processor.inspectYouTube(nextUrl(), options),
      () => processor.getPlaylistEntries('https://www.youtube.com/playlist?list=PLprivate', 300, options),
    ]) {
      await assert.rejects(run(), error => {
        const result = classifyImportError(error, options);
        assert.equal(result.code, expected);
        assert.equal(result.technical, '');
        assert.equal(result.browserCookieFallback, false);
        return true;
      });
      assert.equal(calls.length, 1);
      assert.ok(calls.pop().includes('--cookies'));
    }
  }
  assert.equal(p.calls.checks, 0);
  for (const reason of ['Could not copy Chrome cookie database', 'Failed to decrypt with DPAPI']) {
    const result = classifyImportError(new Error(reason), { cookieBrowser: 'chrome' });
    assert.equal(result.code, 'YOUTUBE_COOKIES_UNAVAILABLE');
    assert.equal(result.browserCookieFallback, false);
  }
  for (const [reason, expected] of [
    ['exit 1', 'IMPORT_FAILED'],
    ['Sign in to confirm your age', 'YOUTUBE_AUTH_REQUIRED'],
    ['HTTP Error 429', 'YOUTUBE_RATE_LIMITED'],
    ['getaddrinfo failed', 'NETWORK_OFFLINE'],
    ['connection timed out', 'IMPORT_TIMEOUT'],
  ]) {
    const error = Object.assign(new Error('yt-dlp --socket-timeout 8 --cookies "D:/private login/cookies.txt"'), { stderr: reason });
    assert.equal(classifyImportError(error).code, expected);
  }
});
