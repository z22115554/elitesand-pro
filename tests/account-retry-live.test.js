'use strict';

// 登入 YouTube Music 之後：直播的匯入、讀私人歌單，匿名「需要登入」失敗時用帳號重試一次。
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

test('直播匯入：匿名因為要登入失敗、又登入著 → 同一次匯入裡用帳號重試一次', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  const seen = [];
  await withStub('_processYouTube', async (url, options) => {
    seen.push(options.sessionCookieArgs || null);
    if (!options.sessionCookieArgs) throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' });
    return { id: 'ok', title: 'done' };
  }, async () => {
    const track = await AudioProcessor.processYouTube(nextUrl(), {});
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
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), {}), /需要登入/);
  });
  assert.equal(p.calls.sessions, 1);
  assert.equal(p.calls.checks, 1);
});

test('直播匯入：帳號那次因為別的原因失敗 → 丟回匿名那次的「要登入」（面板才會照舊提供借用瀏覽器登入狀態）；取消照實往上', async () => {
  const p = provider();
  sources.setAccountProvider(p.value);
  await withStub('_processYouTube', async (url, options) => {
    if (!options.sessionCookieArgs) throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' });
    throw Object.assign(new Error('格式不支援'), { code: 'FORMAT_UNAVAILABLE' });
  }, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), {}), (error) => error.code === 'YOUTUBE_AUTH_REQUIRED');
  });
  assert.equal(p.calls.checks, 0, '不是要登入，不必確認工作階段');
  await withStub('_processYouTube', async (url, options) => {
    if (!options.sessionCookieArgs) throw Object.assign(new Error('需要登入'), { code: 'YOUTUBE_AUTH_REQUIRED' });
    throw Object.assign(new Error('匯入已取消'), { code: 'IMPORT_CANCELLED' });
  }, async () => {
    await assert.rejects(AudioProcessor.processYouTube(nextUrl(), {}), (error) => error.code === 'IMPORT_CANCELLED');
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
    const assessment = await AudioProcessor.inspectYouTube(nextUrl(), {});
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
    const entries = await AudioProcessor.getPlaylistEntries('https://www.youtube.com/playlist?list=PLprivate', 300, { accountRetry: true });
    assert.equal(entries.length, 2);
    assert.deepEqual(seen, [null, SESSION]);
    seen.length = 0;
    await assert.rejects(AudioProcessor.getPlaylistEntries('https://www.youtube.com/playlist?list=PLprivate'));
    assert.deepEqual(seen, [null]);
  });
});

test('原始碼：播放模式讀帳號歌單把 PLAYLIST_NEEDS_ACCOUNT 當成要用帳號；觀眾點歌的檢查不用帳號；歌單匯入路由會用帳號重讀', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.match(read('server/services/player-mode.js'), /error\?\.code === 'PLAYLIST_NEEDS_ACCOUNT'/);
  assert.match(read('server/services/twitch-service/requests.js'), /inspectYouTube\(url, \{ accountRetry: false \}\)/);
  assert.match(read('server/routes/api.js'), /getPlaylistEntries\(url, 300, \{ accountRetry: true \}\)/);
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
