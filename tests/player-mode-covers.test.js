'use strict';

// 播放模式的真封面（Phase 2 C）：縮圖跟音檔在同一個佇列工作裡抓、存在播放暫存、算進大小上限、
// 跟音檔一起被清掉；面板只拿得到本機的封面網址。不連網：網路請求換成假的。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-covers-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });

const { createPlayerCache } = require('../server/services/player-mode-cache');
const { createPlayerMode } = require('../server/services/player-mode');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');

test.after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

let counter = 0;
const freshDir = (name) => { const dir = path.join(ROOT, `${name}-${++counter}`); fs.mkdirSync(dir, { recursive: true }); return dir; };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);

function writeTrack(dir, id, { thumb = true, audioBytes = 4000 } = {}) {
  fs.writeFileSync(path.join(dir, `${id}.mp3`), Buffer.alloc(audioBytes, 1));
  if (thumb) fs.writeFileSync(path.join(dir, `${id}.thumb.jpg`), JPEG);
  return { filename: `${id}.mp3`, title: `歌 ${id}`, artist: '虛構', cover: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, ...(thumb ? { thumbnailFile: `${id}.thumb.jpg` } : {}) };
}

test('暫存：縮圖跟著那首存、算進總大小；被清掉時一起刪；重開後還在；別首的縮圖檔名不收', () => {
  const dir = freshDir('cache');
  const cache = createPlayerCache({ dir, capBytes: 9000 });
  cache.load();
  cache.add('vidAAAAAAA1', writeTrack(dir, 'vidAAAAAAA1'));
  assert.equal(cache.usage().bytes, 4000 + JPEG.length, '縮圖算進大小');
  assert.equal(path.basename(cache.thumbPath('vidAAAAAAA1')), 'vidAAAAAAA1.thumb.jpg');
  // 別首的縮圖冒充：不收
  fs.writeFileSync(path.join(dir, 'vidBBBBBBB2.mp3'), Buffer.alloc(100, 1));
  cache.add('vidBBBBBBB2', { filename: 'vidBBBBBBB2.mp3', thumbnailFile: 'vidAAAAAAA1.thumb.jpg' });
  assert.equal(cache.thumbPath('vidBBBBBBB2'), null);
  // 重開
  const again = createPlayerCache({ dir, capBytes: 9000 });
  again.load();
  assert.ok(again.thumbPath('vidAAAAAAA1'));
  // 超過上限：最久沒播的那首連縮圖一起刪
  again.add('vidCCCCCCC3', writeTrack(dir, 'vidCCCCCCC3'));
  again.touch('vidCCCCCCC3');
  const evicted = again.evict({ protect: new Set(['vidCCCCCCC3']) });
  assert.ok(evicted.includes('vidAAAAAAA1'));
  assert.equal(fs.existsSync(path.join(dir, 'vidAAAAAAA1.thumb.jpg')), false, '縮圖跟音檔一起刪');
  assert.equal(fs.existsSync(path.join(dir, 'vidAAAAAAA1.mp3')), false);
  // 清除暫存：縮圖也刪
  again.clear();
  assert.equal(fs.readdirSync(dir).filter((n) => n.includes('.thumb.')).length, 0);
});

test('暫存：沒登記的孤兒縮圖（下載到一半關程式）在載入時清掉', () => {
  const dir = freshDir('orphan');
  fs.writeFileSync(path.join(dir, 'vidDDDDDDD4.thumb.jpg'), JPEG);
  const cache = createPlayerCache({ dir });
  cache.load();
  assert.equal(fs.existsSync(path.join(dir, 'vidDDDDDDD4.thumb.jpg')), false);
});

function makePlayer({ fetchForPlayer }) {
  const io = { emit() {}, to() { return { emit() {} }; } };
  const ctx = { playState: { isPlaying: false, playlist: [], twitchRequestSettings: TwitchRequestSettings.getDefaults() }, trackOffsets: new Map(), manualLyricsCache: new Map(), persistState() {}, broadcastState() {}, emitSetlist() {} };
  const library = new Map([['lib1', { id: 'lib1', title: '庫裡的歌', filename: 'x.mp3', cover: '/api/cover/abc.jpg' }], ['lib2', { id: 'lib2', title: '遠端封面', filename: 'y.mp3', cover: 'https://i.ytimg.com/vi/zzz/hqdefault.jpg' }]]);
  return createPlayerMode({
    io, ctx, dataDir: freshDir('pm'), downloadsDir: process.env.ELITESAND_DOWNLOADS_DIR,
    libraryStore: { getEntry: (id) => library.get(id) || null, getLibrary: () => [], audioExists: () => false, deriveYouTubeVideoId: () => '' },
    getAudioProcessor: () => ({
      fetchForPlayer,
      getPlaylistDetails: async () => ({ title: '清單', entries: [{ id: 'vidEEEEEEE5', title: 'a', channel: 'b' }, { id: 'vidFFFFFFF6', title: 'c', channel: 'd' }] }),
    }),
    getLyricsEngine: () => ({ parseByType: () => [] }),
    getRomanizer: () => ({ needsRomanization: () => false }),
    saveDebounceMs: 1,
  });
}

test('面板拿到的封面只有本機網址：還沒抓到縮圖前沒有封面（用穩定底色）；抓到後是受保護的本機路由；歌單用第一首有縮圖的歌', async () => {
  const fetchForPlayer = async (url, { cacheDir }) => {
    const id = new URL(url).searchParams.get('v');
    fs.mkdirSync(cacheDir, { recursive: true });
    return writeTrack(cacheDir, id, { thumb: id === 'vidFFFFFFF6' });
  };
  const player = makePlayer({ fetchForPlayer });
  const added = await player.addPlaylist('https://www.youtube.com/playlist?list=PLcovers0001');
  assert.equal(added.ok, true);
  player.playItems([{ key: 'yt:vidEEEEEEE5' }, { key: 'yt:vidFFFFFFF6' }], 'yt:vidEEEEEEE5');
  let items = player.panelState().queue.items;
  assert.ok(items.every((item) => !item.cover), '還沒下載：沒有封面');
  assert.equal(player.panelState().playlists[0].cover, undefined);
  await player.fetchToCache('yt:vidEEEEEEE5');
  await player.fetchToCache('yt:vidFFFFFFF6');
  items = player.panelState().queue.items;
  assert.equal(items[0].cover, undefined, '沒抓到縮圖：不退回網路上的圖');
  assert.match(items[1].cover, /^\/api\/player\/cover\/yt%3AvidFFFFFFF6\?v=\d+$/);
  assert.equal(player.panelState().playlists[0].cover, items[1].cover, '歌單封面＝第一首有縮圖的');
  assert.equal(path.basename(player.coverPathFor('yt:vidFFFFFFF6')), 'vidFFFFFFF6.thumb.jpg');
  assert.equal(player.coverPathFor('yt:vidEEEEEEE5'), null);
  // 歌曲庫：只給本機的封面檔，遠端的不給
  const annotated = player.annotate([{ key: 'lib:lib1', title: 'x' }, { key: 'lib:lib2', title: 'y' }, { key: 'yt:vidGGGGGGG7', title: 'z', cover: 'https://i.ytimg.com/vi/vidGGGGGGG7/hqdefault.jpg' }]);
  assert.equal(annotated[0].cover, '/api/cover/abc.jpg');
  assert.equal(annotated[1].cover, undefined);
  assert.equal(annotated[2].cover, undefined, '搜尋結果的網路縮圖不傳給面板');
});

test('封面路由：只回暫存裡的縮圖；沒有就 404；跟音檔同一套媒體存取規則', async () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'server', 'index.js'), 'utf8');
  assert.ok(index.includes("'/api/player/cover'"), '掛在 requireMediaAccess 那一組');
  const router = require('../server/routes/api/player-mode');
  const layer = router.stack.find((l) => l.route && l.route.path === '/player/cover/:key');
  assert.ok(layer);
  const handler = layer.route.stack[0].handle;
  const playerModule = require('../server/services/player-mode');
  const dir = freshDir('route');
  fs.writeFileSync(path.join(dir, 'a.thumb.jpg'), JPEG);
  playerModule.setActive({ coverPathFor: (key) => (key === 'yt:vidAAAAAAA1' ? path.join(dir, 'a.thumb.jpg') : null) });
  const call = (key) => new Promise((resolve) => {
    const res = {
      headers: {}, statusCode: 200,
      set(k, v) { this.headers[k] = v; return this; },
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); },
      sendFile(file) { resolve({ status: 200, file, headers: this.headers }); },
    };
    handler({ params: { key } }, res);
  });
  const ok = await call('yt:vidAAAAAAA1');
  assert.equal(path.basename(ok.file), 'a.thumb.jpg');
  assert.equal(ok.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal((await call('yt:other')).status, 404);
  playerModule.setActive(null);
});

test('縮圖下載：只抓 YouTube 縮圖主機上由影片 id 組出的那張；不是圖片、太大、失敗都當沒有（不丟錯）', async () => {
  const audioPath = require.resolve('../server/services/audio-processor');
  const AudioProcessor = require(audioPath);
  const dir = freshDir('thumbs');
  const urls = [];
  const ok = await AudioProcessor.fetchPlayerThumbnail('vidHHHHHHH8', dir, null, {
    fetchImpl: async (url) => { urls.push(url); return { ok: true, headers: { get: () => String(JPEG.length) }, arrayBuffer: async () => JPEG }; },
  });
  assert.equal(ok, 'vidHHHHHHH8.thumb.jpg');
  assert.deepEqual(urls, ['https://i.ytimg.com/vi/vidHHHHHHH8/mqdefault.jpg']);
  const html = await AudioProcessor.fetchPlayerThumbnail('vidHHHHHHH9', dir, null, {
    fetchImpl: async () => ({ ok: true, headers: { get: () => null }, arrayBuffer: async () => Buffer.from('<html>nope</html>') }),
  });
  assert.equal(html, null);
  const huge = await AudioProcessor.fetchPlayerThumbnail('vidHHHHHH10', dir, null, {
    fetchImpl: async () => ({ ok: true, headers: { get: () => String(5 * 1024 * 1024) }, arrayBuffer: async () => JPEG }),
  });
  assert.equal(huge, null);
  assert.equal(await AudioProcessor.fetchPlayerThumbnail('vidHHHHHH11', dir, null, { fetchImpl: async () => { throw new Error('offline'); } }), null);
  assert.equal(await AudioProcessor.fetchPlayerThumbnail('../../etc', dir, null, { fetchImpl: async () => { throw new Error('no'); } }), null);
});

test('縮圖跟音檔在同一個佇列工作裡：fetchForPlayer 等音檔完成後才抓縮圖，回傳帶縮圖檔名', async () => {
  const AudioProcessor = require('../server/services/audio-processor');
  const dir = freshDir('queued');
  const order = [];
  const originalProcess = AudioProcessor._processYouTube;
  const originalFetch = globalThis.fetch;
  AudioProcessor._processYouTube = async () => { order.push('audio'); await new Promise((r) => setTimeout(r, 20)); order.push('audio-done'); return { filename: 'vidJJJJJJJ1.mp3', title: 'x' }; };
  globalThis.fetch = async () => { order.push('thumb'); return { ok: true, headers: { get: () => null }, arrayBuffer: async () => JPEG }; };
  try {
    const track = await AudioProcessor.fetchForPlayer('https://www.youtube.com/watch?v=vidJJJJJJJ1', { cacheDir: dir });
    assert.equal(track.thumbnailFile, 'vidJJJJJJJ1.thumb.jpg');
    assert.deepEqual(order, ['audio', 'audio-done', 'thumb']);
  } finally {
    AudioProcessor._processYouTube = originalProcess;
    globalThis.fetch = originalFetch;
  }
});
