'use strict';

// 音檔遺失補回：網址有沒有存、舊資料補網址、遺失分類、重新下載／重新匯入掛回同一筆、
// 長度不符、衍生資料一致性、失敗分類、預抓與「輪到時先跳下一首」、批次補回。
// 下載一律用假的（不連 YouTube）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-missing-audio-'));
const DATA = path.join(root, 'data');
const DL = path.join(root, 'downloads');
process.env.ELITESAND_DATA_DIR = DATA;
process.env.ELITESAND_DOWNLOADS_DIR = DL;
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(DL, { recursive: true });

// ─── 舊版媒體庫（載入前就寫好，模擬升級前的資料）───
const LEGACY = {
  // YouTube 匯入、id 就是影片 id，但早期版本沒存網址
  aaaaaaaaaa1: { id: 'aaaaaaaaaa1', title: '舊歌一', source: 'youtube', filename: 'old1.mp3', duration: 200, playCount: 3 },
  // 沒有 source，但封面是 YouTube 縮圖
  'legacy-cover': { id: 'legacy-cover', title: '舊歌二', cover: 'https://i.ytimg.com/vi/bbbbbbbbbb2/hqdefault.jpg', filename: 'old2.mp3' },
  // 改名失敗留下 yt-dlp 暫存檔名
  'legacy-tmpfile': { id: 'legacy-tmpfile', title: '舊歌三', filename: 'cccccccccc3.mp3' },
  // id 像影片 id、封面卻是另一支：線索互相矛盾就不猜
  dddddddddd4: { id: 'dddddddddd4', title: '矛盾', cover: 'https://i.ytimg.com/vi/eeeeeeeeee5/hqdefault.jpg', filename: 'x.mp3' },
  // 本機匯入：即使檔名剛好長得像影片 id 也不推
  ffffffffff6: { id: 'ffffffffff6', title: '本機', source: 'local', filename: 'gggggggggg7.mp3' },
  // YouTube 來源但什麼線索都沒有
  'yt-no-clue': { id: 'yt-no-clue', title: '沒線索', source: 'youtube', filename: 'gone.mp3' },
  // 本來就有網址：不動
  hhhhhhhhhh8: { id: 'hhhhhhhhhh8', title: '有網址', source: 'youtube', url: 'https://youtu.be/hhhhhhhhhh8?t=3', filename: 'h.mp3' },
};
fs.writeFileSync(path.join(DATA, 'library.json'), JSON.stringify({ schemaVersion: 2, entries: LEGACY }));

const libraryStore = require('../server/services/library-store');
const audioRestore = require('../server/services/audio-restore');
const Core = require('../public/js/missing-audio-core');

test.after(() => { try { libraryStore.saveNow(); } catch (_) { /* ignore */ } fs.rmSync(root, { recursive: true, force: true }); });

function touch(name, bytes = 16) { fs.writeFileSync(path.join(DL, name), Buffer.alloc(bytes, 1)); libraryStore.resetAudioStatusCache(); }
function remove(name) { try { fs.unlinkSync(path.join(DL, name)); } catch (_) { /* gone */ } libraryStore.resetAudioStatusCache(); }

// ═══ 1. 網址有沒有存下來 ═══

test('舊資料補網址：id／封面縮圖／暫存檔名三種線索可以可靠推回，矛盾或本機的一律不推', () => {
  assert.equal(libraryStore.peekEntry('aaaaaaaaaa1').url, 'https://www.youtube.com/watch?v=aaaaaaaaaa1');
  assert.equal(libraryStore.peekEntry('aaaaaaaaaa1').videoId, 'aaaaaaaaaa1');
  assert.equal(libraryStore.peekEntry('legacy-cover').url, 'https://www.youtube.com/watch?v=bbbbbbbbbb2');
  assert.equal(libraryStore.peekEntry('legacy-cover').source, 'youtube');
  assert.equal(libraryStore.peekEntry('legacy-tmpfile').url, 'https://www.youtube.com/watch?v=cccccccccc3');
  assert.equal(libraryStore.peekEntry('dddddddddd4').url, undefined, 'id 與封面指向不同影片時不猜');
  assert.equal(libraryStore.peekEntry('ffffffffff6').url, undefined, '本機匯入不推網址');
  assert.equal(libraryStore.peekEntry('yt-no-clue').url, undefined);
  assert.equal(libraryStore.peekEntry('hhhhhhhhhh8').url, 'https://youtu.be/hhhhhhhhhh8?t=3', '已有網址不改');
  // 其他欄位不被動到
  assert.equal(libraryStore.peekEntry('aaaaaaaaaa1').playCount, 3);
  assert.equal(libraryStore.peekEntry('aaaaaaaaaa1').filename, 'old1.mp3');
});

test('本機上傳明確標 source=local；YouTube 匯入的 track 帶 url 與 videoId', () => {
  const { readApiRoutesSource } = require('./api-routes-source');
  assert.match(readApiRoutesSource(), /source: 'local',/);
  const { sanitizeTrack } = require('../server/utils/track-schema');
  const clean = sanitizeTrack({ id: 'x', title: 't', url: 'https://www.youtube.com/watch?v=abcdefghijk', videoId: 'abcdefghijk' });
  assert.equal(clean.videoId, 'abcdefghijk');
  assert.equal(sanitizeTrack({ id: 'x', title: 't', videoId: '../../etc' }).videoId, undefined, '形狀不對的 id 不收');
  assert.equal(Object.hasOwn(sanitizeTrack({ id: 'x', title: 't' }), 'videoId'), false, '沒有就不多一個欄位');
});

function importFixture({ previous = null, restoreTrackId = '', duplicate = null } = {}) {
  const { createRequire } = require('module');
  const filename = path.resolve(__dirname, '..', 'server/services/audio-processor.js');
  const realRequire = createRequire(filename);
  const saved = [];
  const restores = [];
  const searches = [];
  const silent = new Proxy({}, { get: () => () => {} });
  const overrides = {
    './lyrics-engine': {
      LyricsEngine: {
        resolveAppleMusicMetadata: async () => { searches.push('apple'); return null; },
        search: async () => { searches.push('lyrics'); return { lyrics: '[00:01.00]網路上找到的', type: 'lrc', parsedLyrics: [] }; },
        resolveOriginalArtist: async () => null,
      },
      DURATION_TOLERANCE: 5,
    },
    '../utils/logger': { createLogger: () => silent }, './ffmpeg-provider': {}, './import-temp-registry': {}, './ytdlp-updater': {},
    './library-store': {
      findByIdentity: () => duplicate,
      getEntry: (id) => (previous && id === previous.id ? previous : null),
      rememberImport: (track) => saved.push(track),
      getLibrary: () => [], collectMediaFilenames: () => new Set(), remove: () => true,
    },
    './audio-restore': {
      snapshotEntry: (id) => (previous && id === previous.id ? { ...previous } : null),
      applyRestoredAudio: (id, audio) => { restores.push({ id, ...audio }); return { trackId: id, durationMismatch: false }; },
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, exports: module.exports,
    require: (id) => (Object.hasOwn(overrides, id) ? overrides[id] : realRequire(id)),
    __dirname: path.dirname(filename), __filename: filename,
    Buffer, URL, URLSearchParams, AbortController, console,
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout,
    process: { env: process.env, platform: process.platform, cwd: () => process.cwd(), on() {} },
  }, { filename });
  const audio = module.exports;
  audio.downloadWithMetadata = () => ({
    metadata: Promise.resolve({ id: 'abcdefghijk', title: '自編 - 新抓的', duration: 181 }),
    completed: Promise.resolve({ filePath: '/tmp/abcdefghijk.m4a', outputDir: '/tmp' }),
    completeTempImport: () => {},
  });
  audio.resolveTrackIdentity = () => ({ artist: '自編', title: '新抓的', confidence: 0.95 });
  audio.detectCover = () => false;
  audio.shouldResolveAppleMetadata = () => true;
  audio.measureLoudnessQueued = async () => -12;
  audio.renameToReadableFilename = () => '自編 - 新抓的.mp3';
  audio.requireDownloadedAudio = () => {};
  return { audio, saved, restores, searches, run: () => audio._processYouTube('https://www.youtube.com/watch?v=abcdefghijk&list=PL123', restoreTrackId ? { restoreTrackId, restoreTargetCurrent: () => true } : {}) };
}

test('YouTube 匯入（貼網址／搜尋／播放清單／Twitch／BGM／歌曲庫加歌都走這裡）把網址與影片 id 存進媒體庫', async () => {
  const f = importFixture();
  await f.run();
  assert.equal(f.saved.length, 1);
  assert.equal(f.saved[0].source, 'youtube');
  assert.match(f.saved[0].url, /abcdefghijk/);
  assert.equal(f.saved[0].videoId, 'abcdefghijk');
});

test('所有會從 YouTube 取得音檔的面板入口都只走同一個匯入佇列（/api/youtube），沒有另外下載的路徑', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'public/js', file), 'utf8');
  // 貼網址／歌名搜尋／播放清單匯入都在 app-youtube-import.js；Twitch、BGM、歌曲庫加歌各自呼叫同一個佇列
  for (const file of ['app-twitch.js', 'app-bgm.js', 'library-add.js', 'media-library.js']) {
    assert.match(read(file), /queueYouTubeImport|importYouTubeUrl/, `${file} 應走匯入佇列`);
  }
  assert.equal((read('app-youtube-import.js').match(/fetchWithPin\('\/api\/youtube',/g) || []).length, 3, '只有同一個 /api/youtube 下載呼叫（含 Cookie 重試與取代重送）');
  // 伺服器端只有 /api/youtube（processYouTube）與 /api/upload 會新增媒體庫紀錄
  const serverFiles = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.js') && serverFiles.push(path.join(dir, d.name))));
  walk(path.join(__dirname, '..', 'server'));
  const writers = serverFiles.filter((file) => /\.rememberImport\(/.test(fs.readFileSync(file, 'utf8'))).map((file) => path.relative(path.join(__dirname, '..'), file).replace(/\\/g, '/')).sort();
  // 播放模式的「加進歌曲庫」（使用者明確按下）把播放暫存裡已下載好的歌複製進歌曲庫，不另外下載。
  assert.deepEqual(writers, ['server/routes/api.js', 'server/services/audio-processor.js', 'server/services/player-mode.js']);
  // 觀眾點歌頁、手機遙控、收藏歌單只會從媒體庫組 track：網址與影片 id 要跟著走
  const { buildTrackFromEntry } = require('../server/routes/handlers/library');
  const built = buildTrackFromEntry({ id: 'v', title: 't', url: 'https://www.youtube.com/watch?v=abcdefghijk', videoId: 'abcdefghijk', filename: 'v.mp3' });
  assert.equal(built.url, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.equal(built.videoId, 'abcdefghijk');
});

test('重新下載（restoreTrackId）：掛回同一筆、沿用舊歌詞與歌名、不搜歌詞、不做重複判定', async () => {
  const previous = { id: 'song-1', title: '我改過的歌名', artist: '我改過的歌手', lyrics: '[00:01.00]手動貼的', lyricsType: 'lrc', lyricsSource: 'manual', parsedLyrics: [{ time: 1000, text: '手動貼的' }], lrcOffset: 250, duration: 180, url: 'https://www.youtube.com/watch?v=abcdefghijk' };
  const f = importFixture({ previous, restoreTrackId: 'song-1', duplicate: { id: 'other', artist: '我改過的歌手', title: '我改過的歌名' } });
  const result = await f.run();
  assert.equal(f.saved[0].id, 'song-1', 'yt-dlp 回報的 id 不同也掛回原本那筆');
  assert.equal(f.saved[0].title, '我改過的歌名');
  assert.equal(f.saved[0].lyrics, '[00:01.00]手動貼的');
  assert.equal(f.saved[0].lyricsSource, 'manual');
  assert.equal(f.saved[0].lrcOffset, 250);
  assert.deepEqual(f.searches, [], '舊紀錄有歌詞：不搜歌詞、不查官方時長');
  assert.equal(f.restores.length, 1);
  assert.equal(f.restores[0].id, 'song-1');
  assert.equal(f.restores[0].duration, 181);
  assert.equal(f.restores[0].previous.duration, 180);
  assert.ok(result.restore);
});

test('/api/youtube 的 restoreTrackId 只接受同一支影片', () => {
  const route = require('../server/routes/api/audio-restore');
  libraryStore.rememberImport({ id: 'abcdefghij1', title: '同一支', url: 'https://www.youtube.com/watch?v=abcdefghij1', source: 'youtube', filename: 'gone-1.mp3' });
  assert.equal(route.validateRestoreTarget('abcdefghij1', 'https://youtu.be/abcdefghij1').ok, true);
  assert.equal(route.validateRestoreTarget('abcdefghij1', 'https://youtu.be/zzzzzzzzzz9').code, 'RESTORE_URL_MISMATCH');
  assert.equal(route.validateRestoreTarget('no-such', 'https://youtu.be/abcdefghij1').code, 'RESTORE_TARGET_MISSING');
  // 舊資料補回的網址一樣可以用
  assert.equal(route.validateRestoreTarget('legacy-cover', 'https://www.youtube.com/watch?v=bbbbbbbbbb2').ok, true);
});

// ═══ 2. 遺失時的狀態分類 ═══

test('遺失分類：YouTube 有網址＝可自動補回、本機＝需重新匯入、YouTube 沒網址＝沒有來源', () => {
  const missing = () => false;
  assert.deepEqual(libraryStore.audioStatus({ id: 'x', filename: 'a.mp3', url: 'https://youtu.be/abcdefghijk' }, missing), { audioAvailable: false, audioMissing: true, audioRecovery: 'redownload' });
  assert.equal(libraryStore.audioStatus({ id: 'ffffffffff6', filename: 'a.mp3' }, missing).audioRecovery, 'reimport');
  assert.equal(libraryStore.audioStatus({ id: 'yt-no-clue', filename: 'a.mp3' }, missing).audioRecovery, 'no-source');
  // 清單那份沒存網址，但媒體庫那筆（含舊資料補回的）有
  assert.equal(libraryStore.audioStatus({ id: 'aaaaaaaaaa1', filename: 'old1.mp3' }, missing).audioRecovery, 'redownload');
  assert.equal(libraryStore.recoveryUrlFor({ id: 'aaaaaaaaaa1' }), 'https://www.youtube.com/watch?v=aaaaaaaaaa1');
  // 音檔在就不帶分類
  assert.deepEqual(libraryStore.audioStatus({ id: 'x', filename: 'a.mp3' }, () => true), { audioAvailable: true, audioMissing: false });
  // 面板端（舊伺服器沒給分類時）推出同樣的結果
  assert.equal(Core.recoveryKind({ audioMissing: true, url: 'https://www.youtube.com/watch?v=abcdefghijk' }), 'redownload');
  assert.equal(Core.recoveryKind({ audioMissing: true, source: 'local' }), 'reimport');
  assert.equal(Core.recoveryKind({ audioMissing: true, source: 'youtube' }), 'no-source');
  assert.equal(Core.recoveryKind({ audioMissing: false, url: 'https://youtu.be/abcdefghijk' }), 'none');
  assert.equal(Core.canonicalUrl('https://www.youtube.com/watch?v=abcdefghijk&list=PLx&t=30'), 'https://www.youtube.com/watch?v=abcdefghijk');
});

test('歌曲庫摘要帶遺失分類（「音檔遺失」篩選與批次補回用），不帶網址', () => {
  libraryStore.resetAudioStatusCache();
  const summary = libraryStore.getLibrarySummary();
  const one = summary.find((item) => item.id === 'aaaaaaaaaa1');
  assert.equal(one.audioMissing, true);
  assert.equal(one.audioRecovery, 'redownload');
  assert.equal(Object.hasOwn(one, 'url'), false);
  assert.equal(summary.find((item) => item.id === 'ffffffffff6').audioRecovery, 'reimport');
});

// ═══ 3. 掛回同一筆、長度、衍生資料 ═══

function wireFake() {
  const emitted = [];
  const playState = {
    playlist: [
      { id: 'keep-1', entryId: 'e1', title: '保留測試', filename: 'keep-old.mp3', audioMissing: true },
      { id: 'other', entryId: 'e2', title: '別首', filename: 'other.mp3' },
      { id: 'keep-1', entryId: 'e3', title: '保留測試', filename: 'keep-old.mp3' },
    ],
    currentTrack: { id: 'keep-1', entryId: 'e1', title: '保留測試', filename: 'keep-old.mp3' },
  };
  const calls = { persist: 0, broadcast: 0 };
  const trackSyncConfirmed = new Set(['keep-1']);
  const io = { to: () => ({ emit: (event, payload) => emitted.push({ event, payload }) }), emit: (event, payload) => emitted.push({ event, payload }) };
  audioRestore.wireDependencies({ io, playState, persistState: () => calls.persist++, broadcastState: () => calls.broadcast++, trackSyncConfirmed });
  return { playState, emitted, calls, trackSyncConfirmed };
}

function seedKeep(extra = {}) {
  libraryStore.rememberImport({
    id: 'keep-1', title: '保留測試', artist: '自編', source: 'youtube', url: 'https://www.youtube.com/watch?v=keep1keep1x',
    filename: 'keep-old.mp3', duration: 200, lyrics: '[00:01.00]自己寫的第一句', lyricsType: 'lrc', lyricsSource: 'manual',
    parsedLyrics: [{ time: 1000, text: '自己寫的第一句' }], lrcOffset: 300, pitchShift: 2, playbackRate: 1.1,
    vocalsFile: 'keep_vocals.mp3', instrumentalFile: 'keep_inst.mp3', separationStatus: 'done',
    lyricsDurationVerified: true, ...extra,
  });
  libraryStore.updateMeta('keep-1', { playCount: 7 });
}

test('重新下載成功：掛回同一筆，歌詞／偏移／變調／播放次數都保留；長度相同時分離也保留', () => {
  const fake = wireFake();
  seedKeep();
  touch('keep_vocals.mp3'); touch('keep_inst.mp3'); touch('keep-new.mp3');
  const result = audioRestore.applyRestoredAudio('keep-1', { filename: 'keep-new.mp3', duration: 201, loudnessLufs: -11, via: 'redownload' });
  const entry = libraryStore.getEntry('keep-1');
  assert.equal(entry.filename, 'keep-new.mp3');
  assert.equal(entry.lyrics, '[00:01.00]自己寫的第一句');
  assert.equal(entry.lyricsSource, 'manual');
  assert.equal(entry.lrcOffset, 300);
  assert.equal(entry.pitchShift, 2);
  assert.equal(entry.playbackRate, 1.1);
  assert.equal(entry.playCount, 7);
  assert.equal(entry.loudnessLufs, -11);
  assert.equal(entry.separationStatus, 'done');
  assert.equal(entry.vocalsFile, 'keep_vocals.mp3');
  assert.equal(entry.lyricsDurationVerified, true);
  assert.equal(result.durationMismatch, false);
  assert.equal(result.separation, 'kept');
  assert.equal(result.playlistRows, 2, '清單裡重複出現的每一列都要改');
  for (const row of fake.playState.playlist.filter((t) => t.id === 'keep-1')) {
    assert.equal(row.filename, 'keep-new.mp3');
    assert.equal(row.audioMissing, undefined);
  }
  assert.equal(fake.playState.currentTrack.filename, 'keep-new.mp3');
  assert.ok(fake.trackSyncConfirmed.has('keep-1'), '長度沒變：已對時仍成立');
  assert.ok(fake.calls.persist >= 1 && fake.calls.broadcast >= 1);
  assert.ok(fake.emitted.some((e) => e.event === 'audio:restored' && e.payload.trackId === 'keep-1'));
  assert.equal(libraryStore.audioStatus(entry).audioMissing, false);
});

test('長度差超過 2 秒：照樣掛回，但標「時長未驗證」、取消已對時、分離要重做（失效的分離檔刪掉）', () => {
  const fake = wireFake();
  seedKeep({ filename: 'keep-old.mp3' });
  touch('keep_vocals.mp3'); touch('keep_inst.mp3'); touch('keep-cut.mp3');
  const result = audioRestore.applyRestoredAudio('keep-1', { filename: 'keep-cut.mp3', duration: 215, via: 'redownload' });
  assert.equal(result.durationMismatch, true);
  assert.equal(result.previousDuration, 200);
  assert.equal(result.newDuration, 215);
  assert.equal(result.separation, 'reset');
  const entry = libraryStore.getEntry('keep-1');
  assert.equal(entry.lyricsDurationVerified, false);
  assert.equal(entry.separationStatus, 'none');
  assert.equal(entry.vocalsFile, null);
  assert.equal(entry.duration, 215);
  assert.equal(entry.lyrics, '[00:01.00]自己寫的第一句', '歌詞本身不動，只提示可能對不上');
  assert.equal(fs.existsSync(path.join(DL, 'keep_vocals.mp3')), false, '對不上的人聲檔不留著誤導');
  assert.equal(fake.trackSyncConfirmed.has('keep-1'), false);
  assert.equal(fake.playState.playlist[0].separationStatus, 'none');
  assert.equal(audioRestore.compareDuration(200, 202).mismatch, false);
  assert.equal(audioRestore.compareDuration(200, 202.5).mismatch, true);
  assert.equal(audioRestore.compareDuration(0, 202).mismatch, false, '舊紀錄沒有長度：無從比對，不算不符');
});

test('衍生資料一致性：長度相同但分離檔其實不在了 → 不能繼續顯示「已分離」', () => {
  wireFake();
  seedKeep();
  remove('keep_vocals.mp3'); remove('keep_inst.mp3'); touch('keep-again.mp3');
  const result = audioRestore.applyRestoredAudio('keep-1', { filename: 'keep-again.mp3', duration: 200 });
  assert.equal(result.separation, 'reset');
  const entry = libraryStore.getEntry('keep-1');
  assert.equal(entry.separationStatus, 'none');
  assert.equal(entry.instrumentalFile, null);
  // 純函式：處理中的工作不動
  const { patch, effects } = audioRestore.restoreDerivedPatch({ separationStatus: 'processing' }, { mismatch: true }, { exists: () => false });
  assert.equal(effects.separation, 'processing');
  assert.equal(Object.hasOwn(patch, 'separationStatus'), false);
});

// ═══ 4. 本機檔重新匯入（HTTP，含 PIN）═══

function wav(seconds) {
  const rate = 8000;
  const data = Buffer.alloc(rate * 2 * seconds);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

async function withServer(fn) {
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api', require('../server/routes/api/audio-restore'));
  const server = http.createServer(app);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((ok) => server.close(ok)); }
}

async function postFile(base, id, seconds, extra = {}, headers = {}) {
  const form = new FormData();
  form.append('file', new Blob([wav(seconds)], { type: 'audio/wav' }), 'self-recorded.wav');
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  const res = await fetch(`${base}/api/library/${encodeURIComponent(id)}/reattach`, { method: 'POST', body: form, headers });
  return { status: res.status, body: await res.json() };
}

test('重新匯入本機檔：掛回同一筆；長度不符先回 409 讓使用者確認，確認後才掛回；音檔還在就拒絕', async () => {
  const AudioProcessor = require('../server/services/audio-processor');
  const originalMeasure = AudioProcessor.measureLoudnessQueued;
  AudioProcessor.measureLoudnessQueued = async () => -15;
  wireFake();
  libraryStore.rememberImport({ id: 'local-1', title: '月光練習', source: 'local', filename: 'local-gone.wav', duration: 3, lyrics: '[00:01.00]自編歌詞', lyricsType: 'lrc' });
  libraryStore.updateMeta('local-1', { playCount: 4 });
  remove('local-gone.wav');
  try {
    await withServer(async (base) => {
      const before = fs.readdirSync(DL).length;
      const wrong = await postFile(base, 'local-1', 9);
      assert.equal(wrong.status, 409);
      assert.equal(wrong.body.code, 'DURATION_MISMATCH');
      assert.equal(wrong.body.previousDuration, 3);
      assert.equal(Math.round(wrong.body.newDuration), 9);
      assert.equal(fs.readdirSync(DL).length, before, '沒確認前不留下檔案');

      const ok = await postFile(base, 'local-1', 3);
      assert.equal(ok.status, 200);
      assert.equal(ok.body.restore.via, 'reimport');
      assert.equal(ok.body.restore.durationMismatch, false);
      const entry = libraryStore.getEntry('local-1');
      assert.match(entry.filename, /self-recorded\.wav$/);
      assert.equal(entry.lyrics, '[00:01.00]自編歌詞');
      assert.equal(entry.playCount, 4);
      assert.equal(entry.loudnessLufs, -15);
      assert.ok(fs.existsSync(path.join(DL, entry.filename)));

      const again = await postFile(base, 'local-1', 3);
      assert.equal(again.body.code, 'AUDIO_NOT_MISSING');

      // 選錯檔但使用者確認要用：照樣掛回並標長度不同
      remove(entry.filename);
      const confirmed = await postFile(base, 'local-1', 9, { confirmDurationMismatch: '1' });
      assert.equal(confirmed.status, 200);
      assert.equal(confirmed.body.restore.durationMismatch, true);
      assert.equal(libraryStore.getEntry('local-1').lyricsDurationVerified, false);

      const missing = await postFile(base, 'no-such-song', 3);
      assert.equal(missing.status, 404);
    });
  } finally {
    AudioProcessor.measureLoudnessQueued = originalMeasure;
  }
});

test('重新匯入空檔或只剩 data 標頭的 WAV：不能報成功，保留缺檔並可立即重選', async () => {
  const AudioProcessor = require('../server/services/audio-processor');
  const measure = AudioProcessor.measureLoudnessQueued;
  let measured = 0;
  AudioProcessor.measureLoudnessQueued = async () => { measured++; return null; };
  const fake = wireFake();
  const id = 'local-empty', filename = 'local-empty-gone.wav';
  libraryStore.rememberImport({ id, title: '未完成錄音', source: 'local', filename, duration: 1, lyrics: '[00:00.00]保留' });
  libraryStore.resetAudioStatusCache();
  const row = { id, entryId: 'local-row', filename, audioMissing: true };
  fake.playState.playlist = [row];
  fake.playState.currentTrack = { ...row };
  try {
    await withServer(async (base) => {
      const send = async (name, bytes) => {
        const form = new FormData();
        form.append('file', new Blob([bytes]), name);
        form.append('confirmDurationMismatch', '1');
        const res = await fetch(base + '/api/library/' + id + '/reattach', { method: 'POST', body: form });
        return [res.status, (await res.json()).code];
      };
      for (const ext of ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'aac', 'wma']) {
        assert.deepEqual(await send('empty.' + ext, Buffer.alloc(0)), [400, 'UNREADABLE_AUDIO']);
      }
      // 包含額外奇數長度的 JUNK 區塊，data 的位置不是固定 36。
      const header = wav(0);
      const junk = Buffer.alloc(10);
      junk.write('JUNK'); junk.writeUInt32LE(1, 4);
      const padded = Buffer.concat([header.subarray(0, 36), junk, header.subarray(36)]);
      padded.writeUInt32LE(padded.length - 8, 4);
      for (const bytes of [header, padded, wav(1).subarray(0, 44)]) {
        assert.deepEqual(await send('short.wav', bytes), [400, 'UNREADABLE_AUDIO']);
      }
      assert.equal(measured, 0);
      assert.equal(fake.calls.persist + fake.calls.broadcast, 0);
      assert.equal(row.filename, filename);
      assert.equal(fake.playState.currentTrack.filename, filename);
      assert.equal(libraryStore.getEntry(id).filename, filename);
      assert.equal(libraryStore.getLibrarySummary().find(item => item.id === id).audioMissing, true);

      // 串流錄音若沒回填 RIFF/data 大小，實際有取樣就不攔。
      const stream = wav(1);
      stream.writeUInt32LE(0, 4); stream.writeUInt32LE(0, 40);
      assert.deepEqual(await send('stream.wav', stream), [200, undefined]);
      assert.equal(measured, 1);
      assert.notEqual(row.filename, filename);
      assert.equal(libraryStore.getEntry(id).lyrics, '[00:00.00]保留');
      assert.deepEqual(await send('empty.mp3', Buffer.alloc(0)), [409, 'AUDIO_NOT_MISSING']);
      assert.equal(libraryStore.getEntry(id).filename, row.filename);
    });
  } finally {
    AudioProcessor.measureLoudnessQueued = measure;
  }
});

test('重新匯入走 PIN 存取控制：設了 PIN 沒帶就擋', async () => {
  const authStore = require('../server/services/auth-store');
  assert.equal(authStore.setPin('2468', undefined).ok, true);
  try {
    await withServer(async (base) => {
      const denied = await postFile(base, 'local-1', 3);
      assert.equal(denied.status, 401);
      assert.equal(denied.body.code, 'PIN_REQUIRED');
      const allowed = await postFile(base, 'local-1', 3, {}, { 'X-Pin': '2468' });
      assert.notEqual(allowed.status, 401);
    });
  } finally {
    authStore.clearPin('2468');
  }
  const source = require('./api-routes-source').readApiRoutesSource();
  assert.match(source, /router\.post\('\/library\/:id\/reattach', requirePin/);
});

test('重新匯入已公開收藏裡的缺檔：成功才合併刷新；推送時以當下可公開的歌曲為準', async () => {
  const { SongRequestRelayService } = require('../server/services/song-request-relay-service');
  const ids = ['revive-a', 'revive-b', 'revive-c'];
  const jobs = [], sent = [];
  const relay = new SongRequestRelayService({
    store: { load: () => ({ enabled: true, publishedPlaylistId: 'chosen' }) },
    savedPlaylists: { get: (id) => id === 'chosen' ? { trackIds: ids.slice(0, 2) } : null },
    bgmPlaylist: { list: () => [ids[1]] },
    timers: { setTimeout(fn, ms) { assert.equal(ms, 2000); jobs.push(fn); return {}; } },
  });
  relay.connected = true;
  relay.ws = { send: (raw) => sent.push(JSON.parse(raw)) };
  audioRestore.wireDependencies({ onLocalAudioRestored: (event) => relay.notifyLocalAudioRestored(event) });
  const AudioProcessor = require('../server/services/audio-processor');
  const measure = AudioProcessor.measureLoudnessQueued;
  AudioProcessor.measureLoudnessQueued = async () => -15;
  try {
    for (const id of ids) libraryStore.rememberImport({ id, title: id, source: 'local', filename: id + '.wav', duration: 3 });
    await withServer(async (base) => {
      assert.equal((await postFile(base, ids[0], 10)).body.code, 'DURATION_MISMATCH');
      assert.equal((await postFile(base, ids[2], 3)).status, 200);
      assert.equal(jobs.length, 0, '未確認或不在已公開收藏不排程');
      assert.equal((await postFile(base, ids[1], 3)).status, 200);
      assert.equal((await postFile(base, ids[0], 3)).status, 200);
      assert.equal(jobs.length, 1);
      jobs.shift()();
      assert.equal(sent.length, 1);
      assert.deepEqual(sent[0].tracks, [{ id: ids[0], title: ids[0], artist: '', duration: 3 }]);
      assert.equal((await postFile(base, ids[0], 3)).body.code, 'AUDIO_NOT_MISSING');
      assert.equal(jobs.length, 0);
      remove(libraryStore.peekEntry(ids[0]).filename);
      assert.equal((await postFile(base, ids[0], 3)).status, 200);
      remove(libraryStore.peekEntry(ids[0]).filename);
      jobs.shift()();
      assert.equal(sent.length, 1, '送出前又遺失，不多送');
      remove(libraryStore.peekEntry(ids[1]).filename);
      assert.equal((await postFile(base, ids[1], 3)).status, 200);
      jobs.shift()();
      assert.equal(sent.length, 1, '只補回待機音樂不重送');
      for (const first of [true, false]) {
        remove(libraryStore.peekEntry(ids[1]).filename);
        if (first) relay.notifyCatalogMayHaveChanged();
        assert.equal((await postFile(base, ids[1], 3)).status, 200);
        if (!first) relay.notifyCatalogMayHaveChanged();
        assert.equal(jobs.length, 1);
        jobs.shift()();
      }
      assert.deepEqual(sent.slice(1).map((event) => event.tracks), [[], []], '真正的歌單更新不被補檔條件吞掉');
    });
  } finally {
    AudioProcessor.measureLoudnessQueued = measure;
    audioRestore.wireDependencies(null);
  }
});

// ═══ 5. 失敗分類 ═══

test('失敗原因分開處理：影片下架／私人／地區、沒有網路、yt-dlp 要更新、工具沒裝、登入、限流、取消', () => {
  const cases = [
    [{ code: 'VIDEO_UNAVAILABLE', message: '影片已下架、設為私人或目前不可用。' }, 'unavailable'],
    [{ code: 'REGION_RESTRICTED' }, 'unavailable'],
    [{ code: 'IMPORT_FAILED', details: 'ERROR: [youtube] x: Private video. Sign in if you\'ve been granted access' }, 'unavailable'],
    [{ code: 'IMPORT_FAILED', details: 'ERROR: [youtube] x: Unable to download webpage: <urlopen error [Errno -3] Temporary failure in name resolution>' }, 'offline'],
    [{ message: 'Failed to fetch' }, 'offline'],
    [{ online: false, code: 'IMPORT_FAILED' }, 'offline'],
    [{ code: 'IMPORT_TIMEOUT' }, 'timeout'],
    [{ code: 'IMPORT_FAILED', details: 'ERROR: [youtube] x: Unable to extract nsig function code; please report this issue' }, 'ytdlp-outdated'],
    [{ code: 'IMPORT_FAILED', details: 'ERROR: unable to download video data: HTTP Error 403: Forbidden' }, 'ytdlp-outdated'],
    [{ code: 'FFMPEG_MISSING' }, 'tools-missing'],
    [{ code: 'AUDIO_TOOLS_MISSING' }, 'tools-missing'],
    [{ code: 'YOUTUBE_AUTH_REQUIRED' }, 'auth'],
    [{ code: 'YOUTUBE_RATE_LIMITED' }, 'rate-limited'],
    [{ code: 'DISK_FULL' }, 'disk-full'],
    [{ code: 'IMPORT_CANCELLED' }, 'cancelled'],
    [{ code: 'IMPORT_FAILED', message: '奇怪的錯誤' }, 'other'],
  ];
  for (const [error, expected] of cases) assert.equal(Core.classifyFailure(error), expected, JSON.stringify(error));
  assert.equal(Core.isRetryable('unavailable'), false);
  assert.equal(Core.isRetryable('offline'), true);
  // 伺服器實際的分類器輸出也對得上（假下載器的錯誤字樣）
  const { classifyImportError } = require('../server/utils/import-error');
  const removed = classifyImportError(new Error('ERROR: [youtube] x: Video unavailable. This video has been removed by the uploader'));
  assert.equal(Core.classifyFailure({ code: removed.code, details: removed.technical }), 'unavailable');
  const ffmpeg = classifyImportError(new Error('找不到 ffmpeg'));
  assert.equal(Core.classifyFailure({ code: ffmpeg.code, details: ffmpeg.technical }), 'tools-missing');
});

// ═══ 6. 佇列、預抓、跳下一首、批次 ═══

function deferred() { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }

test('補回佇列一次只跑一首；播放要求插到預抓與批次前面；可取消排隊中與進行中的', async () => {
  const running = [];
  const gates = new Map();
  const queue = Core.createRecoveryQueue({
    runJob: (item, { signal }) => {
      running.push(item.id);
      const gate = deferred();
      gates.set(item.id, gate);
      signal.addEventListener?.('abort', () => { const e = new Error('cancelled'); e.code = 'IMPORT_CANCELLED'; gate.reject(e); });
      return gate.promise;
    },
  });
  const pA = queue.enqueue({ id: 'A' }, { reason: 'prefetch' });
  const pB = queue.enqueue({ id: 'B' }, { reason: 'batch' });
  const pC = queue.enqueue({ id: 'C' }, { reason: 'prefetch' });
  const pD = queue.enqueue({ id: 'D' }, { reason: 'play' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(running, ['A'], '一次一首');
  assert.equal(queue.cancel('C'), true);
  assert.equal((await pC).status, 'cancelled');
  gates.get('A').resolve({ ok: true });
  assert.equal((await pA).status, 'done');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(running, ['A', 'D'], '播放要求先於批次');
  queue.cancel('D');
  const dFinal = await pD;
  assert.equal(dFinal.status, 'cancelled');
  await new Promise((r) => setImmediate(r));
  const e = new Error('x'); e.code = 'VIDEO_UNAVAILABLE';
  gates.get('B').reject(e);
  const bFinal = await pB;
  assert.equal(bFinal.status, 'failed');
  assert.equal(bFinal.category, 'unavailable');
  assert.equal(queue.get('B').status, 'failed', '失敗原因留著給介面顯示');
  assert.equal(queue.get('A'), null, '成功的不留狀態');
});

test('批次補回：逐首排隊、回報進度、結束列出成功與失敗原因；中途取消後面不再跑', async () => {
  const queue = Core.createRecoveryQueue({
    runJob: async (item) => {
      if (item.id === 'bad') { const e = new Error('removed'); e.code = 'VIDEO_UNAVAILABLE'; throw e; }
      if (item.id === 'net') { const e = new Error('x'); e.details = 'getaddrinfo ENOTFOUND www.youtube.com'; throw e; }
      return { ok: true };
    },
  });
  const progress = [];
  const summary = await Core.runBatch(queue, [{ id: 'a', title: '一' }, { id: 'bad', title: '下架的' }, { id: 'b' }, { id: 'net', title: '沒網路' }], { onProgress: (p) => progress.push(p.done) });
  assert.deepEqual(progress, [1, 2, 3, 4]);
  assert.equal(summary.ok, 2);
  assert.deepEqual(summary.failed.map((f) => [f.title, f.category]), [['下架的', 'unavailable'], ['沒網路', 'offline']]);
  let stop = false;
  const partial = await Core.runBatch(queue, [{ id: 'x1' }, { id: 'x2' }, { id: 'x3' }], { onProgress: (p) => { if (p.done === 1) stop = true; }, isCancelled: () => stop });
  assert.equal(partial.ok, 1);
  assert.equal(partial.cancelled, 2);
});

test('預抓目標＝接下來一兩首裡可自動補回的；輪到時跳到下一首可播的', () => {
  const yt = (id) => ({ id, audioMissing: true, audioRecovery: 'redownload', url: `https://www.youtube.com/watch?v=${id}` });
  const ok = (id) => ({ id });
  const local = (id) => ({ id, audioMissing: true, audioRecovery: 'reimport' });
  const list = [ok('now'), yt('aaaaaaaaaa1'), local('L'), yt('bbbbbbbbbb2'), ok('later')];
  assert.deepEqual(Core.prefetchTargets(list, 0, 2).map((t) => t.index), [1]);
  assert.deepEqual(Core.prefetchTargets(list, 1, 2).map((t) => t.index), [3]);
  assert.equal(Core.nextPlayableIndex(list, 1), 4);
  assert.equal(Core.nextPlayableIndex(list, 5), -1);
});

// ═══ 7. 面板模組：按播放、直播中自動接歌、使用者改選、預抓 ═══

function loadPanelModule({ playlist, currentTrackIndex = -1, importImpl, reattachImpl, confirmReattach } = {}) {
  const listeners = { doc: {}, socket: {} };
  const node = () => ({ style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, appendChild() {}, click() {}, dataset: {} });
  const document = {
    head: { appendChild() {} }, body: { appendChild() {} },
    createElement: () => node(), querySelectorAll: () => [],
    addEventListener: (type, fn) => { (listeners.doc[type] ||= []).push(fn); },
    dispatchEvent() {},
  };
  const played = [];
  const toasts = [];
  const imports = [];
  const state = { playlist, currentTrackIndex, lastPlayedEntryId: null };
  let playing = false;
  const AppShared = {
    state,
    showToast: (message, type) => toasts.push({ message, type }),
    renderPlaylist() {},
    isPlaying: () => playing,
    playTrack: (index, autoplay, options) => {
      const track = state.playlist[index];
      if (track && track.audioMissing) return context.window.MissingAudio.onPlayMissing(index, autoplay, options || {});
      played.push({ index, autoplay, auto: !!(options && options.auto) });
      state.currentTrackIndex = index;
      context.window.MissingAudio.onTrackLoaded(track);
      return undefined;
    },
    queueYouTubeImport: (url, options) => { imports.push({ url, options }); return importImpl(url, options); },
  };
  const timers = [];
  const context = {
    window: {}, document, AppShared, console,
    CSS: { escape: (s) => s },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    SocketClient: { on: (event, fn) => { (listeners.socket[event] ||= []).push(fn); }, sendWithCallback: (event, data, cb) => cb(null) },
    PinAuth: { fetchWithPin: reattachImpl }, FormData: class extends Map { append(key, value) { this.set(key, value); } }, AbortController,
    fetch: async () => ({ ok: true, json: async () => ({ ffmpeg: { available: true } }) }),
    navigator: { onLine: true },
    setTimeout: (fn, ms) => { timers.push(fn); return timers.length; }, clearTimeout() {},
  };
  context.window.I18n = { t: (key, vars) => (vars && vars.title ? `${key}:${vars.title}` : key), translate: (v) => v };
  context.window.MissingAudioCore = Core;
  if (confirmReattach) context.window.PanelConfirm = { request: confirmReattach };
  context.window.window = context.window;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public/js/missing-audio-recovery.js'), 'utf8'), context);
  const flushTimers = () => { while (timers.length) timers.shift()(); };
  return { api: context.window.MissingAudio, played, toasts, imports, state, flushTimers, setPlaying: (v) => { playing = v; }, socket: listeners.socket };
}

const tick = () => new Promise((r) => setImmediate(r));
const ytTrack = (id, title, entryId) => ({ id, entryId, title, audioMissing: true, audioRecovery: 'redownload', url: `https://www.youtube.com/watch?v=${id}` });

test('按播放遺失的 YouTube 歌：自動重新下載（掛回同一筆、不插新列），完成後若沒改選別首就自動播放', async () => {
  const gate = deferred();
  const m = loadPanelModule({ playlist: [ytTrack('aaaaaaaaaa1', '雲端', 'e1'), { id: 'ok', entryId: 'e2', title: '好的' }], importImpl: () => gate.promise });
  assert.equal(m.api.onPlayMissing(0, false, {}), false);
  await tick(); await tick();
  assert.equal(m.imports.length, 1);
  assert.equal(m.imports[0].url, 'https://www.youtube.com/watch?v=aaaaaaaaaa1');
  assert.equal(m.imports[0].options.restoreTrackId, 'aaaaaaaaaa1');
  assert.equal(m.imports[0].options.skipPlaylistInsert, true);
  assert.equal(m.api.get('aaaaaaaaaa1').status, 'active');
  assert.match(m.api.badgeHtml(m.state.playlist[0], 0), /data-missing-audio-action="cancel"/, '列上有取消');
  gate.resolve({ id: 'aaaaaaaaaa1', filename: '雲端.mp3', duration: 30 });
  await tick(); await tick(); await tick();
  assert.deepEqual(m.played, [{ index: 0, autoplay: true, auto: false }]);
  assert.equal(m.state.playlist[0].audioMissing, undefined, '本機那幾列先標成可播放');
});

test('補回同曲的音檔會更新各列，但接播只認原點歌列；舊資料沒列號才按歌曲找', async () => {
  for (const action of ['remove', 'reorder', 'legacy', 'replace']) {
    const first = ytTrack('aaaaaaaaaa1', '同曲', 'e1');
    const selected = ytTrack(first.id, '同曲', action === 'legacy' ? undefined : 'e2');
    const gate = deferred();
    const m = loadPanelModule({ playlist: [first, selected], importImpl: () => gate.promise });
    m.api.onPlayMissing(1, false, {});
    await tick();
    if (action === 'reorder') m.state.playlist.reverse();
    else if (action === 'replace') m.state.playlist[1] = { id: 'other', entryId: 'e2', title: '別首' };
    else m.state.playlist.pop();
    gate.resolve({ id: first.id, filename: 'restored.mp3', duration: 30 });
    await tick(); await tick();
    assert.equal(first.filename, 'restored.mp3', action);
    const play = action === 'reorder' || action === 'legacy';
    assert.deepEqual(m.played, play ? [{ index: 0, autoplay: true, auto: false }] : [], action);
  }
});

test('補回途中使用者改播別首：補完不搶播；另一首正在唱、只是點一下載入的：不打斷現場', async () => {
  const gate = deferred();
  const m = loadPanelModule({ playlist: [ytTrack('aaaaaaaaaa1', '雲端', 'e1'), { id: 'ok', entryId: 'e2', title: '好的' }], importImpl: () => gate.promise });
  m.api.onPlayMissing(0, true, {});
  await tick();
  m.state.playlist[1] && m.api.onTrackLoaded(m.state.playlist[1]);
  gate.resolve({ filename: 'x.mp3' });
  await tick(); await tick(); await tick();
  assert.deepEqual(m.played, []);

  const gate2 = deferred();
  const m2 = loadPanelModule({ playlist: [ytTrack('aaaaaaaaaa1', '雲端', 'e1')], importImpl: () => gate2.promise });
  m2.setPlaying(true);
  m2.api.onPlayMissing(0, false, {});
  gate2.resolve({ filename: 'x.mp3' });
  await tick(); await tick(); await tick();
  assert.deepEqual(m2.played, []);
  assert.ok(m2.toasts.some((t) => /readyToLoad/.test(t.message)));
});

test('取消列的補回後，保留已落盤的音檔但不接播晚到的成功', async () => {
  const gate = deferred();
  const track = ytTrack('aaaaaaaaaa1', '雲端', 'e1');
  const m = loadPanelModule({ playlist: [track], importImpl: () => gate.promise });
  m.api.onPlayMissing(0, true, {});
  await tick();
  assert.equal(m.api.cancel(track.id), true);
  assert.equal(m.imports[0].options.signal.aborted, true);
  gate.resolve({ id: track.id, filename: 'restored.mp3' });
  await tick(); await tick();

  assert.deepEqual(m.played, []);
  assert.equal(m.state.playlist[0].audioMissing, undefined);
  assert.equal(m.state.playlist[0].filename, 'restored.mp3');
});

test('取消其他列的補檔不清除還在等的點播', async () => {
  const gate = deferred();
  const requested = ytTrack('aaaaaaaaaa1', '待播', 'first');
  const other = ytTrack('bbbbbbbbbb2', '只下載', 'second');
  const m = loadPanelModule({ playlist: [requested, other], importImpl: () => gate.promise });
  m.api.onPlayMissing(0, true, {});
  await tick();
  const background = m.api.recover(other, { reason: 'prefetch' });
  assert.equal(m.api.cancel(other.id), true);
  assert.equal((await background).status, 'cancelled');
  assert.equal(m.imports[0].options.signal.aborted, false);
  gate.resolve({ filename: 'restored.mp3' });
  await tick(); await tick();
  assert.deepEqual(m.played, [{ index: 0, autoplay: true, auto: false }]);
});

test('直播中自動接歌輪到遺失的歌：不卡住，先跳到下一首可播的，並在背景補回（補好後留在清單）', async () => {
  const gate = deferred();
  const m = loadPanelModule({
    playlist: [{ id: 'now', entryId: 'e0', title: '現在' }, ytTrack('aaaaaaaaaa1', '遺失', 'e1'), { id: 'local', entryId: 'e2', title: '本機', audioMissing: true, audioRecovery: 'reimport' }, { id: 'next', entryId: 'e3', title: '下一首' }],
    currentTrackIndex: 0,
    importImpl: () => gate.promise,
  });
  const result = m.api.onPlayMissing(1, true, { auto: true });
  assert.notEqual(result, false);
  assert.deepEqual(m.played, [{ index: 3, autoplay: true, auto: true }], '本機遺失的也跳過');
  assert.ok(m.toasts.some((t) => /skippedToNext/.test(t.message)));
  await tick();
  assert.equal(m.imports.length, 1, '背景補回遺失的那首');
  assert.equal(m.imports[0].options.isBatch, true, '背景補回不跳詢問視窗');
  gate.resolve({ filename: 'x.mp3' });
  await tick(); await tick();
  assert.equal(m.played.length, 1, '補好後不搶播，只是留在清單裡');
  assert.equal(m.state.playlist[1].audioMissing, undefined);
  // 後面都不能播：回 false 讓播放端照「播完」收尾
  const m2 = loadPanelModule({ playlist: [{ id: 'now', title: '現在' }, { id: 'l', title: '本機', audioMissing: true, audioRecovery: 'reimport' }], importImpl: () => deferred().promise });
  assert.equal(m2.api.onPlayMissing(1, true, { auto: true }), false);
});

test('預抓：開唱後檢查接下來兩首，遺失且有網址的背景先抓（一次一首）；剛打開、還沒播不抓；失敗過的不自動重試', async () => {
  const gates = [];
  const playlist = [{ id: 'now', entryId: 'e0', title: '現在' }, ytTrack('aaaaaaaaaa1', '一', 'e1'), ytTrack('bbbbbbbbbb2', '二', 'e2'), ytTrack('cccccccccc3', '三', 'e3')];
  const m = loadPanelModule({ playlist, currentTrackIndex: -1, importImpl: () => { const g = deferred(); gates.push(g); return g.promise; } });
  m.api.schedulePrefetch();
  m.flushTimers();
  await tick();
  assert.equal(m.imports.length, 0, '還沒開唱不主動下載');
  m.state.currentTrackIndex = 0;
  m.api.onTrackLoaded(playlist[0]);
  m.flushTimers();
  await tick(); await tick();
  assert.equal(m.imports.length, 1, '一次一首');
  assert.equal(m.imports[0].options.restoreTrackId, 'aaaaaaaaaa1');
  const e = new Error('removed'); e.code = 'VIDEO_UNAVAILABLE';
  gates[0].reject(e);
  await tick(); await tick(); await tick();
  assert.equal(m.imports.length, 2);
  assert.equal(m.imports[1].options.restoreTrackId, 'bbbbbbbbbb2', '第三首不在「接下來兩首」裡');
  assert.ok(m.toasts.some((t) => /failedToast/.test(t.message) && t.type === 'warning'), '背景預抓失敗也要提醒');
  gates[1].resolve({ filename: 'b.mp3' });
  await tick(); await tick();
  m.api.schedulePrefetch();
  m.flushTimers();
  await tick();
  assert.equal(m.imports.length, 2, '失敗過的那首不自動重試');
  // 影片下架：再試也不會好，不給「再試一次」，只給「重新匯入」
  assert.doesNotMatch(m.api.badgeHtml(playlist[1], 1), /data-missing-audio-action="retry"/);
  assert.match(m.api.badgeHtml(playlist[1], 1), /data-missing-audio-action="reimport"/);
});

test('本機匯入的歌遺失：徽章與提示說「重新匯入」，不出現「重新下載」字樣', () => {
  const m = loadPanelModule({ playlist: [], importImpl: () => deferred().promise });
  const local = { id: 'l', title: '本機', audioMissing: true, audioRecovery: 'reimport' };
  const html = m.api.badgeHtml(local, 0);
  assert.match(html, /missingAudio\.badge\.reimport/);
  assert.match(html, /data-missing-audio-action="reimport"/);
  assert.doesNotMatch(html, /redownload/i);
  assert.equal(m.api.statusOf(local).text, 'missingAudio.status.reimport');
  const i18n = require('../public/js/i18n');
  for (const key of ['missingAudio.badge.reimport', 'missingAudio.badge.reimportTitle', 'missingAudio.status.reimport', 'missingAudio.needsReimportToast']) {
    assert.doesNotMatch(i18n.t(key, { title: 'x' }), /重新下載/, key);
  }
  m.state.playlist.push(local);
  assert.equal(m.api.onPlayMissing(0, true, {}), false);
  assert.equal(m.imports.length, 0);
  assert.ok(m.toasts.some((t) => /needsReimportToast/.test(t.message)));
});

test('新字串六語齊全、變數一致', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/missing-audio-recovery.js'), 'utf8')
    + fs.readFileSync(path.join(__dirname, '..', 'public/js/media-library.js'), 'utf8');
  const keys = new Set([...src.matchAll(/\b(?:t|tx)\(\s*'(missingAudio\.[A-Za-z.]+)'/g)].map((m) => m[1]));
  for (const m of src.matchAll(/'(missingAudio\.(?:failure|badge|status)\.[A-Za-z]+)'/g)) keys.add(m[1]);
  const i18n = require('../public/js/i18n');
  assert.ok(keys.size > 30);
  for (const key of keys) {
    const values = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].map((locale) => { i18n.setLocale(locale, { persist: false, updateQuery: false }); return i18n.t(key); });
    i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
    assert.ok(values.every((v) => v && v !== key), `${key} 缺翻譯`);
    const vars = values.map((v) => [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join());
    assert.ok(vars.every((v) => v === vars[0]), `${key} 變數不一致`);
  }
});

// ═══ 8. 2026-11-28 實測修正 ═══

test('連不上網路要分成獨立一類（下載策略看到就停）；被 YouTube 擋（403）不算', () => {
  const { classifyImportError, isNetworkOfflineError, toImportTelemetryCode } = require('../server/utils/import-error');
  const offline = [
    "ERROR: [youtube] abc: Unable to download API page: ('Unable to connect to proxy', NewConnectionError(\"HTTPSConnection(host='127.0.0.1', port=9): Failed to establish a new connection: [WinError 10061]\"))",
    'ERROR: [youtube] abc: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>',
    'Temporary failure in name resolution',
    'connect ENETUNREACH 142.250.0.1:443',
  ];
  for (const message of offline) {
    assert.equal(isNetworkOfflineError(new Error(message)), true, message);
    const c = classifyImportError(new Error(message));
    assert.equal(c.code, 'NETWORK_OFFLINE', message);
    assert.equal(c.retryable, true);
    assert.equal(Core.classifyFailure({ code: c.code, message: c.message, details: c.technical }), 'offline');
  }
  assert.equal(toImportTelemetryCode('NETWORK_OFFLINE'), 'network');
  for (const message of ['ERROR: [youtube] abc: Unable to download API page: HTTP Error 403: Forbidden', 'ERROR: [youtube] abc: This video is unavailable']) {
    assert.equal(isNetworkOfflineError(new Error(message)), false, message);
    assert.notEqual(classifyImportError(new Error(message)).code, 'NETWORK_OFFLINE', message);
  }
});

test('下載流程：離線、YouTube 限流或工具缺檔時不再跑降級查詢', async (t) => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server/services/audio-processor.js'), 'utf8');
  assert.match(src, /\['DISK_FULL', 'REGION_RESTRICTED', 'NETWORK_OFFLINE'\]\.includes\(classified\.code\)/);
  // 實際走進匯入流程，避免斷言綁死在條件排列順序。
  const processor = require('../server/services/audio-processor');
  const metadata = t.mock.method(processor, 'getVideoInfo', async () => null);
  const oembed = t.mock.method(processor, 'getVideoInfoOembed', async () => null);
  let failure;
  const download = t.mock.method(processor, 'downloadWithMetadata', () => ({
    metadata: Promise.reject(failure), completed: Promise.reject(failure),
  }));
  for (const [i, cause] of [
    new Error('getaddrinfo failed'),
    Object.assign(new Error('HTTP Error 429'), { code: 'YOUTUBE_RATE_LIMITED' }),
    Object.assign(new Error('tool missing'), { code: 'YTDLP_MISSING' }),
  ].entries()) {
    failure = cause;
    await assert.rejects(processor.processYouTube('https://youtu.be/qaFailure0' + i), err => err === cause);
    assert.equal(download.mock.callCount(), i + 1);
    assert.equal(metadata.mock.callCount(), 0);
    assert.equal(oembed.mock.callCount(), 0);
  }
  // 實際檢查匿名 metadata 遇到離線是否只試一次；不連到 YouTube。
  const { execFile } = require('../server/utils/owned-process');
  const { promisify } = require('node:util');
  t.mock.method(require('../server/utils/ytdlp-capabilities'), 'ensure', async () => ({}));
  const offline = t.mock.method(execFile, promisify.custom, async () => {
    throw Object.assign(new Error('yt-dlp exited with code 1'), { stderr: 'getaddrinfo failed' });
  });
  const file = require.resolve('../server/services/audio-processor');
  const original = require.cache[file];
  delete require.cache[file];
  let isolated;
  try { isolated = require(file); } finally { require.cache[file] = original; }
  const fallback = t.mock.method(isolated, 'getVideoInfoOembed', async () => null);
  await assert.rejects(isolated.inspectYouTube('https://youtu.be/qaOffline01'),
    err => require('../server/utils/import-error').classifyImportError(err).code === 'YOUTUBE_UNREACHABLE');
  assert.equal(offline.mock.callCount(), 1);
  assert.equal(fallback.mock.callCount(), 0);
});

test('補回缺檔沿用 yt-dlp 缺失或無法啟動的明確診斷和處理方式', async () => {
  const { classifyImportError } = require('../server/utils/import-error');
  for (const [code, category] of [['YTDLP_MISSING', 'ytdlp-missing'], ['YTDLP_UNUSABLE', 'ytdlp-unusable']]) {
    const failure = classifyImportError({ code, message: 'failure without private diagnostics' });
    const row = ytTrack('aaaaaaaaaa1', '雲端', 'e1');
    const m = loadPanelModule({
      playlist: [row],
      importImpl: () => Promise.reject(Object.assign(new Error('Localized message'), { code: failure.code })),
    });
    m.api.onPlayMissing(0, true, {});
    await tick(); await tick();
    const status = m.api.get(row.id);
    assert.equal(status.status, 'failed');
    assert.equal(status.category, category);
    assert.equal(status.retryable, true);
    assert.deepEqual(m.played, []);
    const badge = m.api.badgeHtml(row, 0);
    assert.ok(badge.includes(failure.message));
    assert.ok(badge.includes(failure.recovery));
    assert.match(badge, /data-missing-audio-action="retry"/);
  }
});

test('影片下架這類補不回來的失敗：不給「再試一次」、按播放不再重下一次；網路失敗仍可再試', async () => {
  const fail = (code) => () => { const e = new Error(code); e.code = code; return Promise.reject(e); };
  const m = loadPanelModule({ playlist: [ytTrack('aaaaaaaaaa1', '下架', 'e1')], importImpl: fail('VIDEO_UNAVAILABLE') });
  m.api.onPlayMissing(0, true, {});
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(m.api.get('aaaaaaaaaa1').status, 'failed');
  const html = m.api.badgeHtml(m.state.playlist[0], 0);
  assert.doesNotMatch(html, /data-missing-audio-action="retry"/);
  assert.match(html, /data-missing-audio-action="reimport"/);
  assert.equal(m.api.statusOf(m.state.playlist[0]).retryable, false);
  const before = m.imports.length;
  m.toasts.length = 0;
  assert.equal(m.api.onPlayMissing(0, true, {}), false);
  await tick(); await tick();
  assert.equal(m.imports.length, before, '已確定補不回來，按播放不再下載一次');
  assert.ok(m.toasts.some((t) => /failedToast/.test(t.message) && t.type === 'error'));

  const n = loadPanelModule({ playlist: [ytTrack('bbbbbbbbbb2', '斷網', 'e1')], importImpl: fail('NETWORK_OFFLINE') });
  n.api.onPlayMissing(0, true, {});
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(n.api.get('bbbbbbbbbb2').category, 'offline');
  assert.match(n.api.badgeHtml(n.state.playlist[0], 0), /data-missing-audio-action="retry"/);
  assert.equal(n.api.statusOf(n.state.playlist[0]).retryable, true);
});

test('歌曲庫卡片：下架失敗給「重新匯入」，其他失敗給「再試一次」', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/media-library.js'), 'utf8');
  assert.match(src, /kind === 'redownload' && !\(status\.key === 'failed' && status\.retryable === false\)/);
});

test('補回失敗不在「下載與排隊中」另留一張通用失敗卡（那首歌自己那一列會顯示）', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/app-youtube-import.js'), 'utf8');
  assert.match(src, /job\.silentFailure && \['cancelled', 'failed'\]\.includes\(job\.status\)/);
});

test('程式開著時音檔被刪／放回：伺服器只回報變了的那幾首；面板收到後更新那幾列', () => {
  touch('presence-a.mp3');
  touch('presence-b.mp3');
  const playState = { playlist: [
    { id: 'presence-a', title: 'A', filename: 'presence-a.mp3', source: 'local' },
    { id: 'presence-b', title: 'B', filename: 'presence-b.mp3', url: 'https://www.youtube.com/watch?v=presenceBBB', source: 'youtube' },
    { id: 'presence-a', title: 'A（重複）', filename: 'presence-a.mp3', source: 'local' },
  ] };
  audioRestore.wireDependencies({ playState });
  try {
    assert.deepEqual(audioRestore.collectPresenceChanges(), [], '第一次只記基準');
    remove('presence-a.mp3');
    assert.deepEqual(audioRestore.collectPresenceChanges(), [{ id: 'presence-a', audioMissing: true, audioRecovery: 'reimport' }], '重複的列只報一次');
    assert.deepEqual(audioRestore.collectPresenceChanges(), [], '沒變就不報');
    touch('presence-a.mp3');
    remove('presence-b.mp3');
    assert.deepEqual(audioRestore.collectPresenceChanges(), [
      { id: 'presence-a', audioMissing: false },
      { id: 'presence-b', audioMissing: true, audioRecovery: 'redownload' },
    ]);
  } finally {
    audioRestore.wireDependencies(null);
  }
  const src = fs.readFileSync(path.join(__dirname, '..', 'server/services/audio-restore.js'), 'utf8');
  const check = src.slice(src.indexOf('function checkPresence'), src.indexOf('function startPresenceWatch'));
  assert.doesNotMatch(check, /broadcastState/, '不可整包 state:sync（OBS 會重跑入場動畫）');

  const m = loadPanelModule({ playlist: [{ id: 'x', title: 'X' }, ytTrack('y', 'Y'), { id: 'x', title: 'X2' }], importImpl: () => deferred().promise });
  m.socket['playlist:audio-status'].forEach((fn) => fn({ tracks: [{ id: 'x', audioMissing: true, audioRecovery: 'reimport' }, { id: 'y', audioMissing: false }] }));
  assert.equal(m.state.playlist[0].audioMissing, true);
  assert.equal(m.state.playlist[0].audioRecovery, 'reimport');
  assert.equal(m.state.playlist[2].audioMissing, true, '同一首的每一列都要更新');
  assert.equal(m.state.playlist[1].audioMissing, undefined);
});

// Drive the real presence watcher and lookup with a real temporary directory,
// but deliver watch events/timers deterministically and inject directory I/O errors only.
function presenceReadFaultFixture(t, playlist) {
  const media = fs.mkdtempSync(path.join(root, 'presence-read-'));
  t.after(() => fs.rmSync(media, { recursive: true, force: true }));
  const playState = { playlist };
  let watch, scanError, reads = 0, nextTimer = 0;
  const timers = new Map(), events = [], warnings = [];
  const fsImpl = {
    ...fs,
    readdirSync(dir, ...args) {
      if (dir !== media) return fs.readdirSync(dir, ...args);
      reads++;
      if (scanError) throw Object.assign(new Error('synthetic private local path ' + media), { code: scanError });
      return fs.readdirSync(dir, ...args);
    },
    watch(dir, options, onChange) {
      assert.equal(dir, media);
      assert.equal(options.persistent, false);
      watch = onChange;
      return { on() {}, close() { watch = null; } };
    },
  };
  const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  const cut = (src, start, end) => {
    const i = src.indexOf(start), j = src.indexOf(end, i + start.length);
    assert.ok(i >= 0 && j > i);
    return src.slice(i, j);
  };
  const libSrc = read('server/services/library-store.js');
  const localLookup = vm.runInNewContext([
    libSrc.match(/^const AUDIO_SNAPSHOT_TTL_MS = .*;$/m)[0],
    libSrc.match(/^let _audioSnapshot = .*;$/m)[0],
    cut(libSrc, 'function getAudioExistsLookup(', '/** 判斷某本機音檔是否仍存在'),
    '({ getAudioExistsLookup, resetAudioStatusCache })',
  ].join('\n'), { fs: fsImpl, DOWNLOADS_DIR: media });
  const watcher = vm.runInNewContext([
    cut(read('server/services/audio-restore.js'), 'const PRESENCE_DEBOUNCE_MS', 'module.exports ='),
    '({ startPresenceWatch, stopPresenceWatch })',
  ].join('\n'), {
    fs: fsImpl, downloadsDir: media,
    libraryStore: { ...localLookup, audioStatus: libraryStore.audioStatus, getLibrarySummary: () => ['inert summary'] },
    deps: { io: {}, playState }, log: { warn: (s) => warnings.push(s), info() {} },
    emitToControlClients: (_io, event, payload) => events.push([event, JSON.parse(JSON.stringify(payload))]),
    setTimeout(fn, duration) { assert.equal(duration, 800); timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
  });
  t.after(() => watcher.stopPresenceWatch());
  return {
    media, events, warnings, playState, watcher,
    put: (file) => fs.writeFileSync(path.join(media, file), 'fixture only'),
    remove: (file) => fs.unlinkSync(path.join(media, file)),
    fault: (code = null) => { scanError = code; },
    fire(event = 'change', filename = null) {
      const before = reads;
      watch(event, filename);
      assert.equal(timers.size, 1);
      while (timers.size) {
        const [id, fn] = timers.entries().next().value;
        timers.delete(id); fn();
      }
      assert.equal(reads - before, 1, 'exactly one directory read per existing watcher check');
    },
    take: () => events.splice(0),
  };
}

for (const code of ['EIO', 'EACCES', 'EBUSY']) {
  test('音檔目錄暫時讀不到不觸發直播缺檔或重抓：' + code, async (t) => {
    const A = { ...ytTrack('aaaaaaaaaa1', 'A', 'entry-A'), filename: 'a.wav' };
    const B = { ...ytTrack('bbbbbbbbbb2', 'B', 'entry-B'), filename: 'b.wav' };
    delete A.audioMissing; delete B.audioMissing;
    const f = presenceReadFaultFixture(t, [A, B, { ...A, entryId: 'encore-A' }]);
    f.put(A.filename); f.put(B.filename);
    f.watcher.startPresenceWatch();

    const panel = loadPanelModule({ playlist: [A, B].map((row) => ({ ...row })), importImpl: () => deferred().promise });
    f.fault(code);
    f.fire('rename', 'ordinary unrelated change.wav');
    f.fire('change', 'second ordinary change.wav');
    for (const [event, payload] of f.events) {
      if (event === 'playlist:audio-status') panel.socket[event].forEach((fn) => fn(payload));
    }
    // Mirrors the real playTrack guard; if falsely marked missing it sends the
    // next-song attempt through the real missing-audio auto recovery flow.
    if (panel.state.playlist[0].audioMissing) panel.api.onPlayMissing(0, true, { auto: true });
    await tick();
    assert.equal(panel.imports.length, 0, 'a still readable song must not enter the auto restore queue');
    assert.deepEqual(f.take(), [], 'neither playlist nor Library gets a false missing update');
    assert.equal(f.warnings.length, 1);
    assert.match(f.warnings[0], /AUDIO_PRESENCE_READ_FAILED/);
    assert.ok(!f.warnings[0].includes(f.media));
    assert.equal(fs.readFileSync(path.join(f.media, 'a.wav'), 'utf8'), 'fixture only');

    f.fault();
    f.fire();
    assert.deepEqual(f.take(), [], 'recovered read is not a phantom restore');
    f.remove('a.wav');
    f.fire('rename', 'a.wav');
    assert.deepEqual(f.take(), [
      ['playlist:audio-status', { tracks: [{ id: A.id, audioMissing: true, audioRecovery: 'redownload' }] }],
      ['library:list', ['inert summary']],
    ]);
    f.put('a.wav');
    f.fire('rename', 'a.wav');
    assert.deepEqual(f.take()[0], ['playlist:audio-status', { tracks: [{ id: A.id, audioMissing: false }] }]);

    f.fault(code);
    f.fire();
    assert.equal(f.warnings.length, 2, 'a new intermittent failure after recovery can be logged once');
  });
}

test('目錄確實消失仍報遺失，重掛與新排入歌曲仍會得到正確狀態', (t) => {
  const A = { id: 'local-watch-a', filename: 'a.wav', source: 'local' };
  const B = { id: 'local-watch-b', filename: 'b.wav', source: 'local' };
  const f = presenceReadFaultFixture(t, [A]);
  f.put(A.filename);
  f.watcher.startPresenceWatch();
  const offline = f.media + '-offline';
  fs.renameSync(f.media, offline);
  try {
    f.fire('rename', null); // actual native ENOENT from real temporary path
    assert.deepEqual(f.take(), [
      ['playlist:audio-status', { tracks: [{ id: A.id, audioMissing: true, audioRecovery: 'reimport' }] }],
      ['library:list', ['inert summary']],
    ]);
    assert.deepEqual(f.warnings, []);
  } finally { fs.renameSync(offline, f.media); }

  f.put(B.filename);
  f.playState.playlist.push(B);
  f.fire('rename', 'b.wav');
  assert.deepEqual(f.take()[0], ['playlist:audio-status', { tracks: [{ id: A.id, audioMissing: false }] }]);
  f.remove('b.wav');
  f.fire('rename', 'b.wav');
  assert.deepEqual(f.take()[0], ['playlist:audio-status', { tracks: [{ id: B.id, audioMissing: true, audioRecovery: 'reimport' }] }]);
});

test('沒有線索的舊歌也會走「重新匯入」：提示不可以斷定「是你自己匯入的」', () => {
  const i18n = require('../public/js/i18n');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    for (const key of ['missingAudio.badge.reimportTitle', 'missingAudio.needsReimportToast']) {
      assert.doesNotMatch(i18n.t(key, { title: 'x' }), /自己匯入|自己导入|imported yourself|自分で取り込|직접 가져온/, `${locale} ${key}`);
    }
  }
  i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
});

const reattachMismatch = () => ({
  status: 409, ok: false, json: async () => ({ code: 'DURATION_MISMATCH', previousDuration: 30, newDuration: 45, error: 'duration mismatch' }),
});
const reattachSuccess = (filename) => ({
  status: 200, ok: true, json: async () => ({ ok: true, restore: { filename, newDuration: 45 } }),
});
const missingLocalTrack = (id) => ({ id, title: id, audioMissing: true, audioRecovery: 'reimport' });

test('確認重傳期間仍鎖住同一首；其他歌曲可以重新掛回', async () => {
  const confirmed = deferred();
  const calls = [];
  const a = missingLocalTrack('first');
  const b = missingLocalTrack('other');
  const m = loadPanelModule({
    playlist: [a, b], confirmReattach: async () => true,
    reattachImpl: async (url, { body }) => {
      calls.push([url, body.get('file'), body.get('confirmDurationMismatch')]);
      if (url.includes('/other/')) return reattachSuccess('other.wav');
      if (body.has('confirmDurationMismatch')) return confirmed.promise;
      return body.get('file') === 'first.wav' ? reattachMismatch() : reattachSuccess('wrong.wav');
    },
  });
  const restoring = m.api.reattach(a, 'first.wav');
  await tick();
  assert.equal(m.api.statusOf(a).key, 'working');
  assert.equal(await m.api.reattach(a, 'different.wav'), null);
  assert.equal((await m.api.reattach(b, 'other.wav')).filename, 'other.wav');
  confirmed.resolve(reattachSuccess('first.wav'));
  assert.equal((await restoring).filename, 'first.wav');
  assert.deepEqual(calls.map(([, file, approved]) => [file, approved]), [
    ['first.wav', undefined], ['first.wav', '1'], ['other.wav', undefined],
  ]);
  assert.equal(a.filename, 'first.wav');
});

test('伺服器第二次拒絕長度時不再彈同一個確認，之後仍可改選檔案', async () => {
  let prompts = 0;
  const files = [];
  const a = missingLocalTrack('first');
  const m = loadPanelModule({
    playlist: [a], confirmReattach: async () => ++prompts === 1,
    reattachImpl: async (_url, { body }) => {
      files.push(body.get('file'));
      return body.get('file') === 'again.wav' ? reattachSuccess('again.wav') : reattachMismatch();
    },
  });
  assert.equal(await m.api.reattach(a, 'first.wav'), null);
  assert.equal(prompts, 1);
  assert.equal(m.api.statusOf(a).key, 'reimport');
  assert.ok(m.toasts.some((toast) => toast.type === 'error'));
  assert.equal((await m.api.reattach(a, 'again.wav')).filename, 'again.wav');
  assert.deepEqual(files, ['first.wav', 'first.wav', 'again.wav']);
});

test('搬完尚未重開時的手動補回顯示重啟說明，維持缺檔及下次手動操作', async () => {
  for (const afterConfirmation of [false, true]) {
    const track = missingLocalTrack('restore-after-move');
    const attempts = [];
    let prompts = 0;
    const panel = loadPanelModule({
      playlist: [track], confirmReattach: async () => { prompts++; return true; },
      reattachImpl: async (_url, { body }) => {
        attempts.push(body.has('confirmDurationMismatch'));
        if (afterConfirmation && attempts.length === 1) return reattachMismatch();
        if (body.get('file') === 'after-restart.wav') return reattachSuccess('after-restart.wav');
        return { status: 409, ok: false, json: async () => ({
          ok: false, code: 'MEDIA_MIGRATION_RESTART_REQUIRED', error: 'server fallback',
        }) };
      },
    });
    assert.equal(await panel.api.reattach(track, 'before-restart.wav'), null);
    assert.equal(track.audioMissing, true);
    assert.equal(panel.api.statusOf(track).key, 'reimport');
    assert.equal(prompts, afterConfirmation ? 1 : 0);
    assert.deepEqual(panel.toasts, [{ message: 'library.storage.finishRestart', type: 'warning' }]);
    assert.deepEqual(attempts, afterConfirmation ? [false, true] : [false]);
    assert.equal((await panel.api.reattach(track, 'after-restart.wav')).filename, 'after-restart.wav');
  }
});

test('取消檔案長度確認不重傳，隨後同一首仍可選正確檔案', async () => {
  const files = [];
  const a = missingLocalTrack('first');
  const m = loadPanelModule({
    playlist: [a], confirmReattach: async () => false,
    reattachImpl: async (_url, { body }) => {
      files.push(body.get('file'));
      return body.get('file') === 'correct.wav' ? reattachSuccess('correct.wav') : reattachMismatch();
    },
  });
  assert.equal(await m.api.reattach(a, 'first.wav'), null);
  assert.equal(m.api.statusOf(a).key, 'reimport');
  assert.deepEqual(files, ['first.wav']);
  assert.equal((await m.api.reattach(a, 'correct.wav')).filename, 'correct.wav');
});
