'use strict';

// 播放模式「先播」：音檔好了就交出去（不轉 mp3、不等歌詞），歌名校正與歌詞在背景找完由 lateDetails 補上。
// 一般匯入（歌曲庫）照舊等歌詞一起完成。不連網：下載、響度、歌詞查詢都換成假的。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-instant-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });

const AudioProcessor = require('../server/services/audio-processor');
const { LyricsEngine } = require('../server/services/lyrics-engine');

test.after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

let counter = 0;
const freshDir = (name) => { const dir = path.join(ROOT, `${name}-${++counter}`); fs.mkdirSync(dir, { recursive: true }); return dir; };
const LRC = '[00:01.00]第一句\n[00:03.00]第二句';

/** 換掉下載、響度與歌詞查詢；歌詞查詢要等 release() 才回來。 */
function stubPipeline(t, { videoId, dir, ext = '.webm' }) {
  const file = path.join(dir, `${videoId}${ext}`);
  fs.writeFileSync(file, Buffer.alloc(2048, 1));
  const info = { id: videoId, title: '虛構歌手 - 虛構的歌', duration: 200, artist: '虛構歌手', track: '虛構的歌', channel: '虛構頻道', uploader: '虛構頻道' };
  let release;
  const searched = [];
  t.mock.method(AudioProcessor, 'downloadWithMetadata', (url, onProgress, prefetched, signal, options) => {
    assert.equal(options.keepOriginalAudio, true, '播放模式要求留原本的音訊');
    return { metadata: Promise.resolve(info), completed: Promise.resolve({ filePath: file, outputDir: dir }), completeTempImport() {} };
  });
  t.mock.method(AudioProcessor, 'measureLoudnessQueued', async () => -14);
  t.mock.method(LyricsEngine, 'search', (artist, title) => {
    searched.push([artist, title]);
    return new Promise((resolve) => { release = resolve; });
  });
  t.mock.method(LyricsEngine, 'resolveAppleMusicMetadata', async () => null);
  t.mock.method(LyricsEngine, 'resolveOriginalArtist', async () => null);
  return { file, searched, release: (value) => release(value) };
}

test('播放模式：音檔好了就回傳（歌詞還沒找到），lateDetails 晚一點給歌詞', async (t) => {
  const dir = freshDir('defer');
  const stub = stubPipeline(t, { videoId: 'vidAAAAAAA1', dir });
  const track = await AudioProcessor._processYouTube('https://www.youtube.com/watch?v=vidAAAAAAA1', { playerCacheDir: dir, deferLyrics: true });
  assert.equal(track.filename, 'vidAAAAAAA1.webm', '不轉 mp3，用 YouTube 原本的檔');
  assert.equal(track.lyrics, null);
  assert.equal(track.title, '虛構的歌');
  assert.equal(track.loudnessLufs, -14);
  assert.ok(track.lateDetails && typeof track.lateDetails.then === 'function');
  assert.equal(stub.searched.length, 1, '歌詞已經在背景找');
  stub.release({ lyrics: LRC, type: 'lrc', parsedLyrics: [{ time: 1000, text: '第一句' }], source: 'lrclib' });
  const late = await track.lateDetails;
  assert.equal(late.lyrics, LRC);
  assert.equal(late.lyricsType, 'lrc');
  assert.equal(late.lyricsSource, 'lrclib');
  assert.equal(late.title, '虛構的歌');
  assert.equal(late.artist, '虛構歌手');
});

test('沒有要求先播時照舊：等歌詞找到才回傳，也沒有 lateDetails', async (t) => {
  const dir = freshDir('wait');
  const stub = stubPipeline(t, { videoId: 'vidBBBBBBB1', dir, ext: '.mp3' });
  let done = false;
  const pending = AudioProcessor._processYouTube('https://www.youtube.com/watch?v=vidBBBBBBB1', { playerCacheDir: dir }).then((value) => { done = true; return value; });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(done, false, '歌詞還沒回來就不算完成');
  stub.release({ lyrics: LRC, type: 'lrc', parsedLyrics: null, source: 'kugou' });
  const track = await pending;
  assert.equal(track.lyrics, LRC);
  assert.equal(track.lyricsSource, 'kugou');
  assert.equal(track.lateDetails, undefined);
});

test('背景找歌詞時被取消：lateDetails 給 null，不會變成沒人接的錯誤', async (t) => {
  const dir = freshDir('cancel');
  const stub = stubPipeline(t, { videoId: 'vidCCCCCCC1', dir });
  const controller = new AbortController();
  const unhandled = [];
  const onUnhandled = (error) => unhandled.push(error);
  process.on('unhandledRejection', onUnhandled);
  try {
    const track = await AudioProcessor._processYouTube('https://www.youtube.com/watch?v=vidCCCCCCC1', { playerCacheDir: dir, deferLyrics: true, signal: controller.signal });
    assert.equal(track.filename, 'vidCCCCCCC1.webm');
    controller.abort();
    stub.release({ lyrics: LRC, type: 'lrc', parsedLyrics: null, source: 'lrclib' });
    assert.equal(await track.lateDetails, null);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

/** 影片資訊要等 releaseInfo() 才回來；每次歌詞查詢各自等 calls[i].resolve()。 */
function stubEarlyLyrics(t, { videoId, dir }) {
  const file = path.join(dir, `${videoId}.webm`);
  fs.writeFileSync(file, Buffer.alloc(2048, 1));
  const info = { id: videoId, title: '虛構歌手 - 虛構的歌', duration: 200, artist: '虛構歌手', track: '虛構的歌', channel: '虛構頻道', uploader: '虛構頻道' };
  let releaseInfo;
  const metadata = new Promise((resolve) => { releaseInfo = () => resolve(info); });
  const calls = [];
  t.mock.method(AudioProcessor, 'downloadWithMetadata', () => ({ metadata, completed: metadata.then(() => ({ filePath: file, outputDir: dir })), completeTempImport() {} }));
  t.mock.method(AudioProcessor, 'measureLoudnessQueued', async () => -14);
  t.mock.method(LyricsEngine, 'search', (artist, title, duration) => {
    const call = { artist, title, duration };
    call.promise = new Promise((resolve) => { call.resolve = resolve; });
    calls.push(call);
    return call.promise;
  });
  t.mock.method(LyricsEngine, 'resolveAppleMusicMetadata', async () => null);
  t.mock.method(LyricsEngine, 'resolveOriginalArtist', async () => null);
  return { calls, releaseInfo };
}

test('先搜歌詞：點下去就用清單上的歌名搜，不等影片資訊；解析出來是同一首就直接用，不搜第二次', async (t) => {
  const dir = freshDir('early-hit');
  const stub = stubEarlyLyrics(t, { videoId: 'vidDDDDDDD1', dir });
  const running = AudioProcessor._processYouTube('https://www.youtube.com/watch?v=vidDDDDDDD1', {
    playerCacheDir: dir, deferLyrics: true, lyricsHint: { artist: '虛構歌手', title: '虛構的歌', duration: 200 },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(stub.calls.length, 1, '影片資訊還沒回來就已經在搜');
  assert.deepEqual([stub.calls[0].artist, stub.calls[0].title, stub.calls[0].duration], ['虛構歌手', '虛構的歌', 200]);
  stub.calls[0].resolve({ lyrics: LRC, type: 'lrc', parsedLyrics: null, source: 'lrclib' });
  stub.releaseInfo();
  const track = await running;
  const late = await track.lateDetails;
  assert.equal(stub.calls.length, 1, '同一首不重搜');
  assert.equal(late.lyrics, LRC);
  assert.equal(late.lyricsSource, 'lrclib');
});

test('先搜歌詞：歌名和歌手相同但時長不同，短版與未知時長不能蓋掉完整版', async (t) => {
  for (const duration of [120, 0]) {
    const dir = freshDir('early-version-' + duration);
    const stub = stubEarlyLyrics(t, { videoId: 'vidVersion1', dir });
    const running = AudioProcessor._processYouTube('https://www.youtube.com/watch?v=vidVersion1', {
      playerCacheDir: dir, deferLyrics: true, lyricsHint: { artist: '虛構歌手', title: '虛構的歌', duration },
    });
    await new Promise((r) => setImmediate(r));
    stub.calls[0].resolve({ lyrics: '[00:01.00]短版', type: 'lrc', source: 'kugou' });
    stub.releaseInfo();
    const track = await running;
    assert.deepEqual(stub.calls.map((call) => call.duration), [duration, 200]);
    stub.calls[1].resolve({ lyrics: LRC, type: 'lrc', source: 'lrclib' });
    assert.equal((await track.lateDetails).lyrics, LRC);
    t.mock.restoreAll();
  }
});

test('先搜歌詞：解析出來的歌名跟清單上不同，就丟掉先搜的結果、用解析的再搜', async (t) => {
  const dir = freshDir('early-miss');
  const stub = stubEarlyLyrics(t, { videoId: 'vidEEEEEEE1', dir });
  const running = AudioProcessor._processYouTube('https://www.youtube.com/watch?v=vidEEEEEEE1', {
    playerCacheDir: dir, deferLyrics: true, lyricsHint: { artist: '虛構歌手', title: 'Kyokou no Uta', duration: 200 },
  });
  await new Promise((r) => setImmediate(r));
  stub.calls[0].resolve({ lyrics: '[00:01.00]別首', type: 'lrc', parsedLyrics: null, source: 'kugou' });
  stub.releaseInfo();
  const track = await running;
  assert.equal(stub.calls.length, 2, '用解析出的歌名重搜');
  assert.deepEqual([stub.calls[1].artist, stub.calls[1].title], ['虛構歌手', '虛構的歌']);
  stub.calls[1].resolve({ lyrics: LRC, type: 'lrc', parsedLyrics: null, source: 'lrclib' });
  const late = await track.lateDetails;
  assert.equal(late.lyrics, LRC, '不採用先搜到、可能是別首的歌詞');
  assert.equal(late.lyricsSource, 'lrclib');
});
