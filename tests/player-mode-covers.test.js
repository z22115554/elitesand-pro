'use strict';

// 播放模式的封面使用本機暫存，和音檔一起計入容量及清除。網路請求使用替身。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('node:vm');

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

function makePlayer({ fetchForPlayer, fetchPlayerThumbnailAsset, emit = () => {} }) {
  const io = { emit, to() { return { emit }; } };
  const ctx = { playState: { isPlaying: false, playlist: [], twitchRequestSettings: TwitchRequestSettings.getDefaults() }, trackOffsets: new Map(), manualLyricsCache: new Map(), persistState() {}, broadcastState() {}, emitSetlist() {} };
  const library = new Map([['lib1', { id: 'lib1', title: '庫裡的歌', filename: 'x.mp3', cover: '/api/cover/abc.jpg' }], ['lib2', { id: 'lib2', title: '遠端封面', filename: 'y.mp3', cover: 'https://i.ytimg.com/vi/zzz/hqdefault.jpg' }]]);
  return createPlayerMode({
    io, ctx, dataDir: freshDir('pm'), downloadsDir: process.env.ELITESAND_DOWNLOADS_DIR,
    libraryStore: { getEntry: (id) => library.get(id) || null, getLibrary: () => [], audioExists: () => false, deriveYouTubeVideoId: () => '' },
    getAudioProcessor: () => ({
      fetchForPlayer,
      fetchPlayerThumbnailAsset,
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

const turn = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('播放模式在同一張縮圖未返回時即允許起播並釋放匯入佇列', async (t) => {
  const AudioProcessor = require('../server/services/audio-processor');
  const id = 'vidSlowArt1';
  const key = 'yt:' + id;
  const audio = deferred(), fetchStarted = deferred(), picture = deferred(), published = deferred();
  const events = [];
  let downloads = 0, requests = 0;
  t.mock.method(AudioProcessor, '_processYouTube', async (_url, options) => {
    downloads++;
    await audio.promise;
    fs.mkdirSync(options.playerCacheDir, { recursive: true });
    return writeTrack(options.playerCacheDir, id, { thumb: false });
  });
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    fetchStarted.resolve();
    await picture.promise;
    return { ok: true, headers: { get: () => null }, arrayBuffer: async () => JPEG };
  });
  const player = makePlayer({
    fetchForPlayer: AudioProcessor.fetchForPlayer.bind(AudioProcessor),
    fetchPlayerThumbnailAsset: AudioProcessor.fetchPlayerThumbnailAsset.bind(AudioProcessor),
    emit(event, payload) {
      events.push(event);
      if (event === 'player:cover:update') published.resolve(payload);
    },
  });
  player.setMode('player');
  player.setAutoplay(false);
  player.playItems([{ key }], key);
  let settled = false;
  const completed = Promise.all([player.fetchToCache(key), player.fetchToCache(key)]).then(() => { settled = true; });
  try {
    audio.resolve();
    await fetchStarted.promise;
    await turn();
    assert.equal(settled, true);
    assert.equal(downloads, 1);
    assert.equal(requests, 1);
    const audioPath = player.audioPathFor(key);
    assert.ok(audioPath);
    assert.equal(player.coverPathFor(key), null);
    assert.equal(player.start(key, 'fixture-panel').ok, true);
    assert.equal(player.isPlaying(), true);

    let jobsStarted = 0;
    const probes = [1, 2].map(() => AudioProcessor._runQueuedForTest(() => { jobsStarted++; }, 'interactive'));
    await turn();
    assert.equal(jobsStarted, 2);
    await Promise.all(probes);

    const nowCount = events.filter(event => event === 'player:now').length;
    picture.resolve();
    const update = await published.promise;
    assert.equal(update.key, key);
    assert.match(update.cover, /\/api\/player\/cover\//);
    assert.equal(update.cache.bytes, 4000 + JPEG.length);
    assert.equal(path.basename(player.coverPathFor(key)), id + '.thumb.jpg');
    assert.equal(events.filter(event => event === 'player:now').length, nowCount);
    assert.equal(player.audioPathFor(key), audioPath);
    assert.equal(player.isPlaying(), true);
  } finally {
    audio.resolve();
    picture.resolve();
    await Promise.allSettled([completed]);
    player.setMode('live');
  }
});

test('清除暫存會取消正在抓的封面，也會撤下還沒開始的封面請求', async () => {
  const dir = freshDir('cleared');
  const cache = createPlayerCache({ dir });
  const first = cache.add('vidClear001', writeTrack(dir, 'vidClear001', { thumb: false }));
  const queued = cache.add('vidClear002', writeTrack(dir, 'vidClear002', { thumb: false }));
  const started = deferred(), asset = deferred();
  const finished = [];
  let signal, queuedRequests = 0;
  cache.queueThumbnail(first, (value) => {
    signal = value;
    started.resolve();
    return asset.promise;
  }, () => finished.push(first.videoId));
  cache.queueThumbnail(queued, () => { queuedRequests++; }, () => finished.push(queued.videoId));
  await started.promise;
  assert.deepEqual(cache.clear(), [first.videoId, queued.videoId]);
  assert.equal(signal.aborted, true);
  asset.resolve({ filename: first.videoId + '.thumb.jpg', buffer: JPEG });
  await turn();
  assert.equal(queuedRequests, 0);
  assert.deepEqual(finished, []);
  assert.equal(fs.existsSync(path.join(dir, first.videoId + '.thumb.jpg')), false);
});

test('替換同影片暫存時，舊封面完成也不會污染新項目', async () => {
  const dir = freshDir('replaced');
  const cache = createPlayerCache({ dir });
  const id = 'vidReplace1';
  const filename = id + '.thumb.jpg';
  const old = cache.add(id, writeTrack(dir, id, { thumb: false }));
  const oldStarted = deferred(), oldAsset = deferred(), newStarted = deferred(), newAsset = deferred(), stored = deferred();
  let oldSignal;
  const events = [];
  cache.queueThumbnail(old, (signal) => { oldSignal = signal; oldStarted.resolve(); return oldAsset.promise; }, () => events.push('old'));
  await oldStarted.promise;
  const replacement = cache.add(id, writeTrack(dir, id, { thumb: false }));
  cache.queueThumbnail(replacement, () => { newStarted.resolve(); return newAsset.promise; }, () => { events.push('new'); stored.resolve(); });
  assert.equal(oldSignal.aborted, true);
  oldAsset.resolve({ filename, buffer: JPEG });
  await newStarted.promise;
  assert.equal(fs.existsSync(path.join(dir, filename)), false);
  const fresh = Buffer.concat([JPEG, Buffer.from([29])]);
  newAsset.resolve({ filename, buffer: fresh });
  await stored.promise;
  assert.deepEqual(events, ['new']);
  assert.equal(cache.get(id), replacement);
  assert.deepEqual(fs.readFileSync(cache.thumbPath(id)), fresh);
});

test('縮圖晚到時剩餘容量不足，保留音檔並略過縮圖', async () => {
  const dir = freshDir('cap');
  const cache = createPlayerCache({ dir, capBytes: 8000 });
  const id = 'vidCapArt01';
  const entry = cache.add(id, writeTrack(dir, id, { thumb: false }));
  const started = deferred(), asset = deferred();
  let notified = false;
  cache.queueThumbnail(entry, () => { started.resolve(); return asset.promise; }, () => { notified = true; });
  await started.promise;
  cache.setCap(5000);
  asset.resolve({ filename: id + '.thumb.jpg', buffer: JPEG });
  await turn();
  assert.equal(notified, false);
  assert.equal(cache.thumbPath(id), null);
  assert.equal(cache.usage().bytes, 4000);
  assert.ok(fs.existsSync(cache.filePath(id)));
});

test('縮圖事件只更新所屬曲目的封面，換歌後不重開音訊或更新歌詞預覽', () => {
  const file = fs.readFileSync(path.join(__dirname, '..', 'public/js/player-mode.js'), 'utf8');
  const start = file.indexOf("  SocketClient.on('player:cover:update',");
  const end = file.indexOf("  SocketClient.on('player:state',", start);
  assert.ok(end > start && start >= 0);
  const first = { key: 'yt:first' };
  const next = { key: 'yt:next', parsedLyrics: [{ text: '目前這首' }] };
  const updates = [];
  let receive;
  const context = {
    state: { queue: { items: [first, next], currentKey: next.key }, playlists: [{ id: 'playlist' }] },
    known: new Map([[first.key, first], [next.key, next]]), now: next, mode: 'player',
    Motion: { sameOrigin: url => url.startsWith('/') },
    SocketClient: { on(_event, listener) { receive = listener; } },
    updatePlaylistCovers() { updates.push('sources'); },
    renderCacheUsage() { updates.push('usage'); },
    renderNowCover() { updates.push('now'); },
    renderList() { assert.fail('cover does not rebuild the song list'); },
    renderOutput() { assert.fail('cover does not affect playback output'); },
    renderPreview() { assert.fail('cover does not rebuild lyrics'); },
    reconcile() { assert.fail('cover does not take transport actions'); },
  };
  vm.runInNewContext(file.slice(start, end), context);
  receive({ key: first.key, cover: '/old.jpg', playlistCovers: [['playlist', '/old.jpg']], cache: { bytes: 4000 } });
  assert.equal(context.known.get(first.key).cover, '/old.jpg');
  assert.equal(context.state.playlists[0].cover, '/old.jpg');
  assert.equal(context.now, next);
  assert.deepEqual(updates, ['sources', 'usage']);
  receive({ key: next.key, cover: '/current.jpg', playlistCovers: [], cache: { bytes: 5000 } });
  assert.equal(context.now.cover, '/current.jpg');
  assert.equal(context.state.queue.currentKey, next.key);
  assert.equal(context.now.parsedLyrics, next.parsedLyrics);
  assert.equal(updates.at(-1), 'now');
});
