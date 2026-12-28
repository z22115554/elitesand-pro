'use strict';

// 播放模式（Phase 1）的行為測試。不連網：下載、播放清單讀取、歌詞都在模組邊界換成假的。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// 必須在載入任何 server 模組前把資料夾指到測試暫存區（library-store 等模組載入時就會讀檔）。
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-mode-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });

const { createPlayerQueue } = require('../server/services/player-mode-queue');
const { createPlayerCache } = require('../server/services/player-mode-cache');
const { findNeverPlayMatch, withVideoRule } = require('../server/services/player-mode-blacklist');
const { createPlayerMode } = require('../server/services/player-mode');
const registerPlayerModeHandlers = require('../server/routes/handlers/player-mode');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');
const { CONTROL_ROOM, READ_ONLY_ROOM } = require('../server/utils/socket-broadcast');

const LRC = '[00:01.00]第一句\n[00:03.00]第二句\n[00:05.00]第三句';
let dirCounter = 0;
function freshDir(name) {
  const dir = path.join(ROOT, `${name}-${++dirCounter}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function fakeIo() {
  const sent = [];
  const io = {
    sent,
    emit(event, payload) { sent.push({ room: '*', event, payload }); },
    to(room) { return { emit(event, payload) { sent.push({ room, event, payload }); } }; },
    of: () => io,
    sockets: { sockets: new Map() },
  };
  io.last = (room, event) => [...sent].reverse().find((m) => m.room === room && m.event === event);
  io.count = (room, event) => sent.filter((m) => m.room === room && m.event === event).length;
  return io;
}

const silent = { info() {}, warn() {}, error() {}, debug() {} };

/** 假的下載：把一小段假音檔寫進暫存資料夾，回傳跟 fetchForPlayer 一樣形狀的 track。 */
function fakeAudioProcessor({ failIds = new Set(), meta = {}, playlists = {} } = {}) {
  const calls = { fetch: [], playlists: [] };
  return {
    calls,
    async fetchForPlayer(url, { cacheDir }) {
      const videoId = new URL(url).searchParams.get('v');
      calls.fetch.push(videoId);
      if (failIds.has(videoId)) { const error = new Error('影片無法使用'); error.code = 'VIDEO_UNAVAILABLE'; throw error; }
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(path.join(cacheDir, `${videoId}.mp3`), Buffer.alloc(2048, 1));
      return {
        id: videoId, filename: `${videoId}.mp3`, title: meta[videoId]?.title || `歌 ${videoId}`, artist: meta[videoId]?.artist || '虛構歌手',
        originalName: meta[videoId]?.originalName || `虛構歌手 - 歌 ${videoId}`, uploader: meta[videoId]?.uploader || '虛構頻道',
        channelId: meta[videoId]?.channelId || '', duration: 200, lyrics: LRC, lyricsType: 'lrc',
        parsedLyrics: [{ time: 1000, text: '第一句' }, { time: 3000, text: '第二句' }, { time: 5000, text: '第三句' }],
        lyricsSource: 'lrclib', loudnessLufs: -14, url, source: 'youtube', videoId,
      };
    },
    async getPlaylistDetails(url) {
      calls.playlists.push(url);
      const id = new URL(url).searchParams.get('list');
      const pl = playlists[id];
      if (!pl) throw new Error('讀不到');
      return pl;
    },
    renameToReadableFilename(filePath, outputDir, artist, title) {
      const name = `${artist} - ${title}.mp3`;
      fs.renameSync(filePath, path.join(outputDir, name));
      return name;
    },
  };
}

const fakeLyricsEngine = {
  parseByType(text) {
    return String(text).split('\n').map((line) => {
      const m = line.match(/^\[(\d+):(\d+)\.(\d+)\](.*)$/);
      return m ? { time: (Number(m[1]) * 60 + Number(m[2])) * 1000 + Number(m[3]) * 10, text: m[4] } : null;
    }).filter(Boolean);
  },
};

function fakeLibraryStore(initial = []) {
  const library = new Map(initial.map((entry) => [entry.id, { ...entry }]));
  return {
    library,
    getEntry: (id) => (library.has(String(id)) ? { ...library.get(String(id)) } : null),
    getLibrary: () => [...library.values()].map((e) => ({ ...e })),
    getLibrarySummary: () => [...library.values()].map((e) => ({ id: e.id, title: e.title })),
    audioExists: (filename) => !!filename && fs.existsSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, filename)),
    findByIdentity: (artist, title, excludeId) => [...library.values()].find((e) => e.id !== excludeId && e.artist === artist && e.title === title) || null,
    rememberImport: (track) => library.set(String(track.id), { ...track }),
    deriveYouTubeVideoId: (entry) => entry.videoId || '',
  };
}

function fakeCtx(overrides = {}) {
  return {
    playState: { isPlaying: false, playlist: [], playbackRate: 1, twitchRequestSettings: TwitchRequestSettings.getDefaults(), ...overrides.playState },
    trackOffsets: new Map(),
    manualLyricsCache: new Map(),
    persistState() {},
    broadcastState() {},
    emitSetlist() {},
    ...overrides,
  };
}

function makePlayer({ ctx = fakeCtx(), io = fakeIo(), dataDir = freshDir('data'), audio = fakeAudioProcessor(), library = fakeLibraryStore(), saveRequestSettings, downloadsDir = process.env.ELITESAND_DOWNLOADS_DIR, now, random, romanizer = { needsRomanization: () => false, addRomanization: async (pl) => pl } } = {}) {
  const player = createPlayerMode({
    io, ctx, dataDir, downloadsDir, now, random,
    libraryStore: library,
    getAudioProcessor: () => audio,
    getLyricsEngine: () => fakeLyricsEngine,
    getRomanizer: () => romanizer,
    saveRequestSettings: saveRequestSettings || (async (settings) => { ctx.playState.twitchRequestSettings = settings; }),
    saveDebounceMs: 1,
  });
  return { player, io, ctx, dataDir, audio, library };
}

test('播放模式的媒體庫只查到可供清單顯示的 2,000 首，略過前面的缺檔並維持既有順序', () => {
  const entries = Array.from({ length: 10_000 }, (_, i) => ({
    id: String(i), title: `歌曲 ${i}`, filename: `${i}.mp3`,
  }));
  const library = fakeLibraryStore(entries);
  const checked = new Set();
  library.audioExists = (filename) => {
    checked.add(filename);
    return filename !== '0.mp3' && filename !== '500.mp3';
  };
  const { player } = makePlayer({ library });
  const items = player.libraryItems();
  assert.equal(items.length, 2_000);
  assert.deepEqual(items.map((item) => item.key), entries.slice(0, 2_002)
    .filter((entry) => entry.id !== '0' && entry.id !== '500')
    .map((entry) => `lib:${entry.id}`));
  assert.equal(checked.size, 2_002, '不檢查上限後不會顯示的歌曲');
});

test('未達顯示上限時播放模式的媒體庫仍檢查到最後且重開反映檔案異動', () => {
  const dir = freshDir('library-reopen');
  const entries = [
    { id: 'gone', filename: 'gone.mp3' },
    { id: 'later', filename: 'later.mp3' },
    { id: 'last', filename: 'last.mp3' },
  ];
  const library = fakeLibraryStore(entries);
  library.audioExists = (filename) => fs.existsSync(path.join(dir, filename));
  const { player } = makePlayer({ library });
  fs.writeFileSync(path.join(dir, 'gone.mp3'), '');
  fs.writeFileSync(path.join(dir, 'last.mp3'), '');
  assert.deepEqual(player.libraryItems().map((item) => item.key), ['lib:gone', 'lib:last']);
  fs.unlinkSync(path.join(dir, 'gone.mp3'));
  fs.writeFileSync(path.join(dir, 'later.mp3'), '');
  assert.deepEqual(player.libraryItems().map((item) => item.key), ['lib:later', 'lib:last']);
});

const yt = (id, extra = {}) => ({ key: `yt:${id}`, title: `歌 ${id}`, channel: '虛構頻道', duration: 200, ...extra });

// ════════════════════════ 佇列 ════════════════════════

test('佇列：下一首／上一首照順序走，不循環時走到底停下', () => {
  const q = createPlayerQueue();
  q.setItems([{ key: 'a' }, { key: 'b' }, { key: 'c' }], 'a');
  assert.equal(q.next().key, 'b');
  assert.equal(q.next().key, 'c');
  assert.equal(q.next(), null, '最後一首之後沒有下一首');
  assert.equal(q.current().key, 'c', '走不下去時目前歌曲不變');
  assert.equal(q.prev().key, 'b');
  assert.equal(q.prev().key, 'a');
  assert.equal(q.prev(), null);
});

test('佇列：循環全部頭尾相接；單曲循環只影響自動接歌', () => {
  const q = createPlayerQueue();
  q.setItems([{ key: 'a' }, { key: 'b' }], 'b');
  q.setRepeat('all');
  assert.equal(q.next({ auto: true }).key, 'a');
  assert.equal(q.prev().key, 'b');
  q.setRepeat('one');
  assert.equal(q.next({ auto: true }).key, 'b', '單曲循環：播完重播同一首');
  assert.equal(q.upNext().key, 'b');
  assert.equal(q.next().key, 'a', '手動下一首照樣換歌');
  assert.equal(q.next({ auto: true, afterFailure: true }).key, 'b', '失敗時單曲循環也要跳走');
});

test('佇列：隨機播放每首都輪到一次，目前這首排第一', () => {
  let seed = 7;
  const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const q = createPlayerQueue({ random });
  const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
  q.setItems(keys.map((key) => ({ key })), 'c');
  q.setShuffle(true);
  const seen = [q.current().key];
  let item;
  while ((item = q.next())) seen.push(item.key);
  assert.equal(seen[0], 'c');
  assert.deepEqual([...seen].sort(), keys);
  assert.notDeepEqual(seen, ['c', 'd', 'e', 'f'], '順序有打亂');
});

test('佇列：黑名單跳過不算失敗；連續三次失敗就停', () => {
  const q = createPlayerQueue();
  q.setItems(['a', 'b', 'c', 'd', 'e'].map((key) => ({ key })), 'a');
  q.markBlocked('b', '規則');
  assert.equal(q.next({ auto: true }).key, 'c', '黑名單的 b 直接跳過');
  assert.equal(q.failures(), 0);
  assert.equal(q.markFailed('c', 'x').stop, false);
  assert.equal(q.markFailed('d', 'x').stop, false);
  assert.equal(q.markFailed('e', 'x').stop, true, '第三次連續失敗要停');
  q.markStarted('a');
  assert.equal(q.failures(), 0, '成功播出一首就歸零');
  q.markFailed('c', 'x', { count: false });
  assert.equal(q.failures(), 0, '預先下載失敗只做記號，不算進連續失敗');
});

test('播放服務：壞檔跳到下一首時保留待命、取消、暫停或播放意圖', () => {
  const library = fakeLibraryStore([{ id: 'a', filename: 'a.wav' }, { id: 'b', filename: 'b.wav' }]);
  library.audioExists = () => true;
  for (const action of ['restore', 'cancel', 'pause', 'play', 'resume']) {
    const initial = makePlayer({ library });
    initial.player.setMode('player');
    initial.player.playItems([{ key: 'lib:a' }, { key: 'lib:b' }], 'lib:a');
    initial.player.saveNow();
    const { player, io } = makePlayer({ dataDir: initial.dataDir, library });
    if (action !== 'restore') player.toggle(true);
    if (action === 'pause' || action === 'resume') assert.equal(player.start('lib:a', 'panel').ok, true);
    if (action === 'cancel' || action === 'pause' || action === 'resume') player.toggle(false);
    if (action === 'resume') player.toggle(true);
    const count = () => io.count(READ_ONLY_ROOM, 'play:track');
    const before = count();
    player.failed('lib:a', '無法解碼');
    const { queue, playback } = player.panelState();
    assert.equal(queue.currentKey, 'lib:b', action);
    assert.equal(queue.items[0].status, 'failed');
    assert.equal(playback.wantPlay, action === 'play' || action === 'resume', action);
    if (!playback.wantPlay) {
      assert.equal(player.start('lib:b', 'panel').code, 'STALE');
      assert.equal(count(), before);
      player.toggle(true);
    }
    assert.equal(player.start('lib:b', 'panel').ok, true);
    assert.equal(count(), before + 1);
  }
});

test('播放服務：自動接歌碰到失敗的歌會跳過並計次，第三次停下，不會一路試到底', async () => {
  const audio = fakeAudioProcessor({ failIds: new Set(['bbbbbbbb', 'cccccccc', 'dddddddd', 'eeeeeeee']) });
  const { player, io } = makePlayer({ audio });
  player.setMode('player');
  player.playItems(['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd', 'eeeeeeee', 'ffffffff'].map((id) => yt(id)), 'yt:aaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaa');
  assert.equal(player.start('yt:aaaaaaaa').ok, true);
  player.ended('yt:aaaaaaaa');
  assert.equal(player._queue.current().key, 'yt:bbbbbbbb');
  for (const id of ['bbbbbbbb', 'cccccccc', 'dddddddd']) {
    await assert.rejects(player.fetchToCache(`yt:${id}`));
    player.failed(`yt:${id}`, '影片無法使用');
  }
  assert.equal(player._queue.current(), null, '連續三首失敗後停止播放');
  assert.ok(io.sent.some((m) => m.event === 'player:notice' && m.payload.kind === 'stopped'));
  assert.equal(audio.calls.fetch.includes('eeeeeeee'), false, '不會繼續往下試');
});

// ════════════════════════ 絕對不播（黑名單） ════════════════════════

function settingsWithRules(rules) {
  const settings = TwitchRequestSettings.getDefaults();
  settings.blacklist = rules.map((rule, i) => ({ id: `r${i}`, enabled: true, reason: '', expiresAt: null, moderatorExempt: true, ...rule }));
  return TwitchRequestSettings.validateSettings(settings).settings;
}

test('絕對不播：影片、頻道、標題關鍵字都會命中；點歌人規則不適用', () => {
  const settings = settingsWithRules([
    { type: 'video', value: 'https://youtu.be/AAAAAAAAAAA', reason: '版權' },
    { type: 'channel', value: '壞頻道' },
    { type: 'title', value: '禁歌' },
    { type: 'user', value: 'someone' },
  ]);
  assert.equal(findNeverPlayMatch(settings, { videoId: 'AAAAAAAAAAA', title: '普通' }).reason, '版權');
  assert.equal(findNeverPlayMatch(settings, { videoId: 'BBBBBBBBBBB', title: '普通', channel: '壞頻道' }).type, 'channel');
  assert.equal(findNeverPlayMatch(settings, { videoId: 'BBBBBBBBBBB', title: '一首禁歌 MV' }).type, 'title');
  assert.equal(findNeverPlayMatch(settings, { videoId: 'BBBBBBBBBBB', title: '普通', channel: 'someone' }), null);
  assert.equal(findNeverPlayMatch(settings, { videoId: 'BBBBBBBBBBB', title: '普通' }), null);
});

test('絕對不播：黑名單的歌不會被下載、不會開始播，清單標「黑名單」並通知原因（沒連 Twitch 也一樣）', async () => {
  const ctx = fakeCtx({ playState: { twitchRequestSettings: settingsWithRules([{ type: 'video', value: 'bbbbbbbbbbb', reason: '會被警告' }]) } });
  const audio = fakeAudioProcessor();
  const { player, io } = makePlayer({ ctx, audio });
  player.setMode('player');
  player.playItems([yt('aaaaaaaaaaa'), yt('bbbbbbbbbbb'), yt('ccccccccccc')], 'yt:bbbbbbbbbbb');
  assert.equal(player._queue.current().key, 'yt:ccccccccccc', '點了黑名單的歌直接跳到下一首');
  const notice = io.sent.find((m) => m.event === 'player:notice' && m.payload.kind === 'blocked');
  assert.equal(notice.payload.reason, '會被警告');
  const row = player.panelState().queue.items.find((it) => it.key === 'yt:bbbbbbbbbbb');
  assert.equal(row.status, 'blocked');
  const fetched = await player.fetchToCache('yt:bbbbbbbbbbb');
  assert.equal(fetched.code, 'PLAYER_BLOCKED');
  assert.equal(audio.calls.fetch.includes('bbbbbbbbbbb'), false, '黑名單的歌不下載');
  assert.equal(io.sent.some((m) => m.room === READ_ONLY_ROOM && m.event === 'play:track' && m.payload.id === 'bbbbbbbbbbb'), false);
});

test('絕對不播：封鎖目前這首會換歌，只有原先要播放才接著播', async () => {
  for (const action of ['standby', 'pause', 'playing']) {
    const { player, io } = makePlayer();
    const first = yt('aaaaaaaaaaa'), next = yt('bbbbbbbbbbb');
    player.setMode('player');
    player.playItems([first, next], first.key);
    if (action !== 'standby') {
      await player.fetchToCache(first.key);
      assert.equal(player.start(first.key, 'panel').ok, true);
    }
    if (action !== 'playing') player.toggle(false);
    const before = io.count(READ_ONLY_ROOM, 'play:track');
    assert.equal((await player.addToBlacklist(first.key)).ok, true);
    const { queue, playback } = player.panelState();
    assert.equal(queue.items[0].status, 'blocked');
    assert.equal(queue.currentKey, next.key);
    assert.equal(io.last(CONTROL_ROOM, 'player:halt').payload.key, first.key);
    assert.equal(playback.wantPlay, action === 'playing', action);
    await player.fetchToCache(next.key);
    if (action !== 'playing') {
      assert.equal(player.start(next.key, 'panel').code, 'STALE');
      assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), before);
      player.toggle(true);
    }
    assert.equal(player.start(next.key, 'panel').ok, true);
    assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), before + 1);
  }
});

test('絕對不播：下載後才知道的頻道命中也擋；播放中被加進黑名單會立刻停並換下一首', async () => {
  const ctx = fakeCtx();
  const audio = fakeAudioProcessor({ meta: { aaaaaaaaaaa: { uploader: '後來才知道的頻道' } } });
  const { player, io } = makePlayer({ ctx, audio });
  player.setMode('player');
  player.playItems([yt('aaaaaaaaaaa', { channel: '' }), yt('ccccccccccc')], 'yt:aaaaaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaaaaa');
  assert.equal(player.start('yt:aaaaaaaaaaa').ok, true);
  // 使用者在播放中按「加入黑名單」：走點歌設定同一條存檔路徑。
  const result = await player.addToBlacklist('yt:aaaaaaaaaaa');
  assert.equal(result.ok, true);
  assert.ok(ctx.playState.twitchRequestSettings.blacklist.some((rule) => rule.type === 'video' && rule.value === 'aaaaaaaaaaa'));
  assert.ok(io.sent.some((m) => m.event === 'player:halt' && m.payload.key === 'yt:aaaaaaaaaaa'), '面板收到立即停止');
  assert.equal(player._queue.current().key, 'yt:ccccccccccc');
  assert.ok(io.sent.some((m) => m.room === READ_ONLY_ROOM && m.event === 'play:stop'), 'OBS 歌詞同時清掉');
  // 頻道規則：只有下載後才知道頻道。
  ctx.playState.twitchRequestSettings = settingsWithRules([{ type: 'channel', value: '後來才知道的頻道' }]);
  player.playItems([yt('aaaaaaaaaaa', { channel: '' })], 'yt:aaaaaaaaaaa');
  assert.equal(player.start('yt:aaaaaaaaaaa').ok, false, '開始前最後檢查擋下');
});

test('加入黑名單：只新增一條影片規則，用既有設定格式驗證，重複加不會重複', () => {
  const settings = TwitchRequestSettings.getDefaults();
  const first = withVideoRule(settings, { videoId: 'ddddddddddd', title: '虛構的歌' });
  assert.equal(first.ok, true);
  assert.equal(first.settings.blacklist.length, 1);
  assert.equal(first.settings.blacklist[0].moderatorExempt, false);
  assert.equal(TwitchRequestSettings.validateSettings(first.settings).ok, true);
  const again = withVideoRule(first.settings, { videoId: 'ddddddddddd' });
  assert.equal(again.exists, true);
});

// ════════════════════════ 暫存 ════════════════════════

function addFake(cache, dir, id, bytes) {
  fs.writeFileSync(path.join(dir, `${id}.mp3`), Buffer.alloc(bytes));
  return cache.add(id, { filename: `${id}.mp3`, title: id, lyrics: LRC, lyricsType: 'lrc' });
}

test('暫存：超過上限時從最久沒播的開始刪，正在播／下一首不刪', () => {
  const dir = freshDir('cache');
  let clock = 1000;
  const cache = createPlayerCache({ dir, capBytes: 3000, now: () => clock });
  cache.load();
  addFake(cache, dir, 'aaaaaaaa', 1000); clock += 10;
  addFake(cache, dir, 'bbbbbbbb', 1000); clock += 10;
  addFake(cache, dir, 'cccccccc', 1000); clock += 10;
  cache.touch('aaaaaaaa'); clock += 10; // a 最近播過
  addFake(cache, dir, 'dddddddd', 1000);
  const evicted = cache.evict({ protect: new Set(['bbbbbbbb']) });
  assert.deepEqual(evicted, ['cccccccc'], 'b 受保護、a 剛播過：刪 c');
  assert.equal(fs.existsSync(path.join(dir, 'cccccccc.mp3')), false);
  assert.equal(fs.existsSync(path.join(dir, 'cccccccc.lyrics.json')), false);
  assert.equal(cache.usage().bytes, 3000);
});

test('暫存：乾淨重開不寫索引，也不覆蓋上一次可用的索引備份', (t) => {
  const dir = freshDir('cache');
  const cache = createPlayerCache({ dir });
  cache.load();
  addFake(cache, dir, 'aaaaaaaa', 10);
  addFake(cache, dir, 'bbbbbbbb', 20);
  const index = path.join(dir, 'index.json');
  const previous = index + '.last-good';
  const mainBefore = fs.readFileSync(index, 'utf8');
  const backupBefore = fs.readFileSync(previous, 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(backupBefore).entries), ['aaaaaaaa']);
  const orphan = path.join(dir, 'zzzzzzzz.part');
  fs.writeFileSync(orphan, '沒有登記的半成品');
  const rename = fs.renameSync;
  const writes = [];
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === index || to === previous) writes.push(to);
    return rename(from, to);
  });

  const reloaded = createPlayerCache({ dir });
  assert.equal(reloaded.load(), 2);
  assert.deepEqual(reloaded.ids(), ['aaaaaaaa', 'bbbbbbbb']);
  assert.equal(reloaded.usage().bytes, 30);
  assert.equal(reloaded.readLyrics('bbbbbbbb').lyrics, LRC);
  assert.equal(fs.existsSync(orphan), false, '乾淨索引仍照常清掉未登記的半成品');
  assert.equal(writes.length, 0, '未變更的索引與備份都不重寫');
  assert.equal(fs.readFileSync(index, 'utf8'), mainBefore);
  assert.equal(fs.readFileSync(previous, 'utf8'), backupBefore);
});

test('暫存：重開程式後還在；檔案不見的項目與半成品會清掉', () => {
  const dir = freshDir('cache');
  const cache = createPlayerCache({ dir });
  cache.load();
  addFake(cache, dir, 'aaaaaaaa', 10);
  addFake(cache, dir, 'bbbbbbbb', 10);
  fs.unlinkSync(path.join(dir, 'bbbbbbbb.mp3'));
  fs.writeFileSync(path.join(dir, 'zzzzzzzz.webm.part'), 'x');
  fs.writeFileSync(path.join(dir, 'zzzzzzzz.part'), 'x');
  fs.writeFileSync(path.join(dir, 'notes.txt'), '不是我們的檔案');
  const reloaded = createPlayerCache({ dir });
  reloaded.load();
  assert.deepEqual(reloaded.ids(), ['aaaaaaaa']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).entries), ['aaaaaaaa'], '缺檔會修正磁碟索引');
  assert.equal(reloaded.readLyrics('aaaaaaaa').lyrics, LRC);
  assert.equal(fs.existsSync(path.join(dir, 'zzzzzzzz.part')), false);
  assert.equal(fs.existsSync(path.join(dir, 'notes.txt')), true, '不是暫存產生的檔案不碰');
});

test('清除暫存：正在播的那首保留，其他刪掉', async () => {
  const { player } = makePlayer();
  player.setMode('player');
  player.playItems([yt('aaaaaaaa'), yt('bbbbbbbb'), yt('cccccccc')], 'yt:aaaaaaaa');
  for (const id of ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']) await player.fetchToCache(`yt:${id}`);
  player.start('yt:aaaaaaaa');
  const result = player.clearCache();
  assert.equal(player._cache.has('aaaaaaaa'), true);
  assert.equal(player._cache.has('cccccccc'), false);
  assert.ok(result.removed >= 1);
});

for (const ext of ['mp3', 'thumb.jpg', 'lyrics.json']) {
  test('清除暫存：' + ext + ' 被占用要保留重試機會，並繼續清掉其他歌', t => {
    const { player } = makePlayer();
    const cache = player._cache;
    const ids = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd'];
    for (const id of ids) {
      fs.writeFileSync(path.join(cache.dir, id + '.mp3'), Buffer.alloc(100));
      fs.writeFileSync(path.join(cache.dir, id + '.thumb.jpg'), Buffer.alloc(10));
      cache.add(id, { filename: id + '.mp3', thumbnailFile: id + '.thumb.jpg', lyrics: LRC, lyricsType: 'lrc' });
    }
    player.setMode('player');
    player.playItems(ids.map(id => yt(id)), 'yt:aaaaaaaa');
    assert.equal(player.start('yt:aaaaaaaa').ok, true);
    const locked = path.join(cache.dir, 'cccccccc.' + ext);
    let busy = true;
    const unlink = fs.unlinkSync;
    t.mock.method(fs, 'unlinkSync', file => {
      if (busy && file === locked) throw Object.assign(new Error('fixture'), { code: 'EBUSY' });
      return unlink(file);
    });
    const result = player.clearCache();
    assert.equal(result.ok, false);
    assert.equal(result.removed, 1);
    assert.equal(fs.existsSync(locked), true);
    assert.equal(result.usage.bytes, ext === 'thumb.jpg' ? 330 : 320);
    assert.deepEqual(cache.ids(), ids.slice(0, 3));
    for (const id of ids.slice(0, 2)) assert.equal(cache.readLyrics(id).lyrics, LRC);
    assert.equal(fs.existsSync(path.join(cache.dir, 'dddddddd.mp3')), false);
    busy = false;
    const retry = player.clearCache();
    assert.equal(retry.ok, true);
    assert.equal(retry.removed, 1);
    assert.equal(retry.usage.bytes, 220);
    assert.equal(fs.existsSync(locked), false);
    const again = createPlayerCache({ dir: cache.dir });
    assert.equal(again.load(), 2);
    assert.deepEqual(again.ids(), ids.slice(0, 2));
    player.setMode('live');
  });
}

test('清除暫存：音檔原已不在不是失敗；索引存不了要能重試', t => {
  const { player } = makePlayer();
  const cache = player._cache;
  addFake(cache, cache.dir, 'aaaaaaaa', 123);
  fs.unlinkSync(path.join(cache.dir, 'aaaaaaaa.mp3'));
  assert.equal(player.clearCache().ok, true);
  addFake(cache, cache.dir, 'bbbbbbbb', 123);
  const rename = fs.renameSync;
  let denied = true;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (denied && to === path.join(cache.dir, 'index.json')) throw Object.assign(new Error('fixture'), { code: 'EACCES' });
    return rename(from, to);
  });
  assert.equal(player.clearCache().ok, false);
  denied = false;
  assert.equal(player.clearCache().ok, true);
  assert.equal(createPlayerCache({ dir: cache.dir }).load(), 0);
});

test('移除佇列：正在播的那首不能移除；其他照移；不存在的回報找不到', () => {
  const { player } = makePlayer();
  player.setMode('player');
  player.playItems([yt('aaaaaaaa'), yt('bbbbbbbb'), yt('cccccccc')], 'yt:aaaaaaaa');
  assert.deepEqual(player.removeFromQueue('yt:aaaaaaaa'), { ok: false, code: 'IS_CURRENT' });
  assert.deepEqual(player.removeFromQueue('yt:bbbbbbbb'), { ok: true });
  assert.deepEqual(player.removeFromQueue('yt:bbbbbbbb'), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(player.removeFromQueue(''), { ok: false, code: 'NOT_FOUND' });
  assert.equal(player._queue.has('yt:bbbbbbbb'), false);
  assert.equal(player._queue.has('yt:cccccccc'), true);
});

// ════════════════════════ 我的歌單、記憶 ════════════════════════

test('我的歌單：貼上清單連結會存標題與首數，重開後還在；重新讀取、移除（只忘記連結）', async () => {
  const audio = fakeAudioProcessor({ playlists: {
    PLfake1: { title: '深夜虛構歌單', entries: [{ id: 'aaaaaaaa', title: '一', channel: '甲' }, { id: 'bbbbbbbb', title: '二' }] },
  } });
  const dataDir = freshDir('data');
  const { player } = makePlayer({ audio, dataDir });
  const added = await player.addPlaylist('https://music.youtube.com/playlist?list=PLfake1');
  assert.equal(added.ok, true);
  assert.equal(added.playlist.title, '深夜虛構歌單');
  assert.equal(added.playlist.count, 2);
  player.saveNow();
  const { player: reopened } = makePlayer({ audio, dataDir });
  const list = reopened.panelState().playlists;
  assert.equal(list.length, 1);
  assert.equal(list[0].title, '深夜虛構歌單');
  assert.deepEqual(reopened.getPlaylist(list[0].id).items.map((it) => it.key), ['yt:aaaaaaaa', 'yt:bbbbbbbb']);
  audio.calls.playlists.length = 0;
  (await reopened.refreshPlaylist(list[0].id));
  assert.equal(audio.calls.playlists.length, 1);
  assert.equal(reopened.removePlaylist(list[0].id).ok, true);
  assert.equal(reopened.panelState().playlists.length, 0);
});

function deferredPlaylistRead() {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

test('我的歌單：同一連結同時送到本機 API，只讀一次並返回同一份已存歌單', { timeout: 10000 }, async (t) => {
  const express = require('express');
  const { once } = require('node:events');
  const playerModule = require('../server/services/player-mode');
  const readGate = deferredPlaylistRead();
  const requestsEntered = deferredPlaylistRead();
  const audio = fakeAudioProcessor();
  const seen = [];
  audio.getPlaylistDetails = async url => {
    seen.push(url);
    return readGate.promise;
  };
  const { player, dataDir, io } = makePlayer({ audio });
  const original = player.addPlaylist;
  let entered = 0;
  const stateBefore = io.count(CONTROL_ROOM, 'player:state');
  t.mock.method(player, 'addPlaylist', (url) => {
    if (++entered === 4) requestsEntered.resolve();
    return original(url);
  });
  playerModule.setActive(player);
  t.after(() => playerModule.setActive(null));
  const app = express();
  app.use(express.json());
  app.use('/api', require('../server/routes/api/player-mode'));
  const http = app.listen(0, '127.0.0.1');
  await once(http, 'listening');
  t.after(() => { readGate.resolve({ entries: [] }); http.closeAllConnections(); return new Promise(done => http.close(done)); });
  const endpoint = 'http://127.0.0.1:' + http.address().port + '/api/player/playlists';
  const post = async (url) => {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    return { status: res.status, body: await res.json() };
  };
  const requests = ['www.youtube.com', 'music.youtube.com', 'www.youtube.com', 'music.youtube.com']
    .map((host, i) => post('https://' + host + '/playlist?list=PLshared1234&si=' + i));
  await requestsEntered.promise;
  readGate.resolve({ title: '測試歌單', entries: [{ id: 'aaaaaaaa', title: '一' }] });
  const result = await Promise.all(requests);
  assert.equal(seen.length, 1);
  assert.ok(result.every(x => x.status === 200 && x.body.success === true));
  const ids = result.map(x => x.body.playlist.id);
  assert.equal(new Set(ids).size, 1);
  assert.equal(result.filter(x => x.body.existing === false).length, 1);
  assert.equal(result.filter(x => x.body.existing === true).length, 3);
  assert.equal(io.count(CONTROL_ROOM, 'player:state') - stateBefore, 1);
  assert.deepEqual(makePlayer({ audio, dataDir }).player.panelState().playlists.map(x => x.id), [ids[0]]);
});

test('我的歌單：同一連結共用的讀取失敗或為空，下一次仍可重試', async () => {
  const gates = [];
  const audio = fakeAudioProcessor();
  audio.getPlaylistDetails = () => {
    const gate = deferredPlaylistRead();
    gates.push(gate);
    return gate.promise;
  };
  const { player } = makePlayer({ audio });
  const link = 'https://www.youtube.com/playlist?list=PLretry1234';
  const first = [player.addPlaylist(link), player.addPlaylist(link)];
  for (const gate of gates) gate.reject(new Error('fixture network error'));
  const rejected = await Promise.allSettled(first);
  assert.ok(rejected.every(x => x.status === 'rejected'));
  assert.equal(gates.length, 1);
  const empty = player.addPlaylist(link);
  gates[1].resolve({ title: '空歌單', entries: [] });
  assert.deepEqual(await empty, { ok: false, code: 'EMPTY_PLAYLIST' });
  const retry = player.addPlaylist(link);
  gates[2].resolve({ title: '有曲目', entries: [{ id: 'aaaaaaaa', title: '一' }] });
  const result = await retry;
  assert.equal(result.ok, true);
  assert.deepEqual(player.panelState().playlists.map(x => x.id), [result.playlist.id]);
});

test('我的歌單：不同歌單同時讀取，最後一個名額只存先完成的一份', async () => {
  const audio = fakeAudioProcessor();
  const hold = new Map();
  const details = { title: '測試歌單', entries: [{ id: 'aaaaaaaa', title: '一' }] };
  audio.getPlaylistDetails = async (url) => {
    const id = new URL(url).searchParams.get('list');
    if (id.startsWith('PLsaved')) return details;
    const gate = deferredPlaylistRead();
    hold.set(id, gate);
    return gate.promise;
  };
  const { player, dataDir } = makePlayer({ audio });
  const link = id => 'https://www.youtube.com/playlist?list=' + id;
  for (let n = 0; n < 49; n++) assert.equal((await player.addPlaylist(link('PLsaved' + n))).ok, true);
  const slow = player.addPlaylist(link('PLlastSlotA'));
  const fast = player.addPlaylist(link('PLlastSlotB'));
  hold.get('PLlastSlotB').resolve(details);
  const winner = await fast;
  assert.equal(winner.ok, true);
  hold.get('PLlastSlotA').resolve(details);
  assert.deepEqual(await slow, { ok: false, code: 'TOO_MANY_PLAYLISTS' });
  const saved = makePlayer({ audio, dataDir }).player.panelState().playlists;
  assert.equal(saved.length, 50);
  assert.equal(saved.at(-1).id, winner.playlist.id);
});

test('網址判斷：單曲（含清單裡的一首、自動合輯）＝播放；只有 list= 才是歌單', () => {
  const { player } = makePlayer();
  assert.equal(player.classifyUrl('https://www.youtube.com/watch?v=abcdefghijk').kind, 'video');
  assert.equal(player.classifyUrl('https://music.youtube.com/watch?v=abcdefghijk&list=PLx').kind, 'video');
  assert.equal(player.classifyUrl('https://www.youtube.com/playlist?list=PLabc').kind, 'playlist');
  assert.equal(player.classifyUrl('https://music.youtube.com/playlist?list=OLAK5uy_x').kind, 'playlist');
  assert.equal(player.classifyUrl('隨便打的字').kind, 'none');
});

test('手選 LRC 的正負與明確零偏移按原檔生效，保留手調與未標頭的既有優先序', () => {
  const dataDir = freshDir('picked-offset');
  const id = 'offset-live', key = 'lib:' + id, filename = 'picked-offset.wav';
  fs.writeFileSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, filename), Buffer.alloc(80));
  const library = fakeLibraryStore([{
    id, title: '原歌', filename, duration: 12, lrcOffset: -120, lyrics: LRC, lyricsType: 'lrc',
  }]);
  const ctx = fakeCtx();
  ctx.trackOffsets.set(id, -300);
  function open() {
    const { player } = makePlayer({ ctx, library, dataDir });
    player.setMode('player');
    player.playNow({ key, title: '原歌' });
    player.start(key);
    return player;
  }

  let player = open();
  function apply(lyrics, lyricsType = 'lrc') {
    assert.ok(player.setLyrics(key, { lyrics, lyricsType, source: 'lrclib' }).ok);
  }
  const tagged = value => '[offset:' + value + ']\r\n[00:02.00]潮汐';
  assert.equal(player.nowPayload().offsetMs, -300);
  for (const tag of ['+900', '-900', '0']) {
    apply(tagged(tag));
    assert.equal(player.nowPayload().offsetMs, Number(tag));
    player.setOffset(key, 'set', 0);
    assert.equal(player.nowPayload().offsetMs, 0);
    player.saveNow();
    player = open();
    assert.equal(player.nowPayload().offsetMs, 0);
    assert.equal(player.setOffset(key, 'reset').offsetMs, Number(tag));
    player.setOffset(key, 'adjust', 210);
    apply(tagged(tag));
    assert.equal(player.nowPayload().offsetMs, Number(tag), '重新套用保留既有重設語意');
  }
  for (const [lyrics, type] of [
    ['[00:02.00]未標頭', 'lrc'],
    ['[offset:nope]\n[00:02.00]壞標頭', 'lrc'],
    [tagged(900), 'krc'],
  ]) {
    apply(lyrics, type);
    assert.equal(player.nowPayload().offsetMs, -300);
  }
  assert.equal(ctx.trackOffsets.get(id), -300);
  assert.equal(library.getEntry(id).lrcOffset, -120);
});

test('從播放暫存加入歌曲庫時，帶入手選歌詞標頭，而不是原快取歌詞的偏移', async () => {
  const audio = fakeAudioProcessor();
  const fetch = audio.fetchForPlayer.bind(audio);
  audio.fetchForPlayer = async (...args) => ({ ...await fetch(...args), lrcOffset: 420 });
  const { player, library } = makePlayer({ audio });
  const id = 'pickoffset1', key = 'yt:' + id;
  player.setMode('player');
  player.playItems([yt(id)], key);
  await player.fetchToCache(key);
  player.start(key);
  assert.equal(player.nowPayload().offsetMs, 420);
  const original = JSON.stringify(player._cache.readLyrics(id));

  player.setLyrics(key, { lyrics: '[offset:-650]\n[00:02.00]潮汐', lyricsType: 'lrc', source: 'lrclib' });
  assert.equal(player.nowPayload().offsetMs, -650);
  assert.ok((await player.addToLibrary(key)).ok);
  const saved = library.getEntry(id);
  assert.equal(saved.lrcOffset, -650);
  assert.match(saved.lyrics, /潮汐/);
  assert.equal(player._cache.get(id).meta.lrcOffset, 420);
  assert.equal(JSON.stringify(player._cache.readLyrics(id)), original);
  assert.deepEqual(audio.calls.fetch, [id]);
});

test('每首記憶：偏移與手動選的歌詞依影片 id 記住，重開後還在', async () => {
  const dataDir = freshDir('data');
  const { player } = makePlayer({ dataDir });
  player.setMode('player');
  player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaa');
  player.start('yt:aaaaaaaa');
  assert.equal(player.setOffset('yt:aaaaaaaa', 'adjust', 500).offsetMs, 500);
  assert.equal(player.setOffset('yt:aaaaaaaa', 'adjust', -100).offsetMs, 400);
  player.setLyrics('yt:aaaaaaaa', { lyrics: '[00:02.00]手動一\n[00:04.00]手動二', lyricsType: 'lrc', source: 'kugou' });
  player.setOffset('yt:aaaaaaaa', 'set', 300);
  player.saveNow();
  const { player: reopened } = makePlayer({ dataDir });
  reopened.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  // 暫存在另一個資料夾：模擬下載好了
  await reopened.fetchToCache('yt:aaaaaaaa');
  const now = reopened.nowPayload();
  assert.equal(now.offsetMs, 300);
  assert.equal(now.manualLyrics, true);
  assert.equal(now.lyricsSource, 'kugou');
  assert.equal(now.parsedLyrics[0].text, '手動一');
  assert.equal(reopened.setOffset('yt:aaaaaaaa', 'reset').offsetMs, 0, '歸零');
});

test('每首記憶已滿：沒有偏移的歌歸零不淘汰其他歌，明確設為零仍要記住', () => {
  const dataDir = freshDir('offset-reset');
  const old = 'lib:old', key = 'lib:current';
  const memory = { [old]: { offsetMs: 700, lyrics: { lyrics: LRC, lyricsType: 'lrc', source: 'kugou' } } };
  for (let i = 1; i < 3000; i++) memory[`lib:remembered-${i}`] = { offsetMs: 100 };
  const queue = { items: [{ key, title: '目前歌曲' }], currentKey: key };
  fs.writeFileSync(path.join(dataDir, 'player-mode.json'), JSON.stringify({ schemaVersion: 1, memory, queue }));
  const { player, io } = makePlayer({ dataDir });
  assert.deepEqual(player.setOffset(key, 'reset'), { ok: true, offsetMs: 0 });
  assert.deepEqual(io.last(CONTROL_ROOM, 'player:offset').payload, { key, offsetMs: 0 });
  assert.equal(player.saveNow(), true);
  const { player: reopened } = makePlayer({ dataDir });
  assert.equal(reopened._memory.size, 3000);
  assert.deepEqual(reopened._memory.get(old), memory[old]);
  assert.equal(reopened._memory.has(key), false);
  assert.equal(reopened.setOffset(key, 'set', 0).ok, true);
  assert.deepEqual(reopened._memory.get(key), { offsetMs: 0 });
  assert.equal(reopened._memory.has(old), false, '真的新增一筆時才照原規則淘汰最舊的歌');
});

// ════════════════════════ 加進歌曲庫 ════════════════════════

test('加進歌曲庫：音檔、歌詞、偏移、選的歌詞來源都照直播那邊的格式寫進去；已經在庫裡就說一聲、不重複', async () => {
  const downloadsDir = freshDir('downloads');
  const library = fakeLibraryStore();
  library.audioExists = (filename) => fs.existsSync(path.join(downloadsDir, filename));
  const { player, ctx } = makePlayer({ library, downloadsDir });
  player.setMode('player');
  player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaa');
  player.start('yt:aaaaaaaa');
  player.setLyrics('yt:aaaaaaaa', { lyrics: '[00:02.00]選的', lyricsType: 'lrc', source: 'qq' });
  player.setOffset('yt:aaaaaaaa', 'set', 700);
  const result = await player.addToLibrary('yt:aaaaaaaa');
  assert.equal(result.ok, true);
  const entry = library.getEntry('aaaaaaaa');
  assert.equal(entry.title, '歌 aaaaaaaa');
  assert.equal(entry.lyrics, '[00:02.00]選的');
  assert.equal(entry.lyricsSource, 'qq');
  assert.equal(entry.videoId, 'aaaaaaaa');
  assert.ok(fs.existsSync(path.join(downloadsDir, entry.filename)), '音檔複製到歌曲庫資料夾');
  assert.ok(player._cache.has('aaaaaaaa'), '暫存那份還在（複製，不是搬走）');
  assert.equal(ctx.trackOffsets.get('aaaaaaaa'), 700);
  assert.equal(ctx.manualLyricsCache.get('aaaaaaaa').source, 'qq');
  const again = await player.addToLibrary('yt:aaaaaaaa');
  assert.equal(again.code, 'ALREADY_IN_LIBRARY');
  assert.equal(library.library.size, 1);
});

// ════════════════════════ 先播、歌詞晚到（不轉檔） ════════════════════════

/** 假的下載：留 YouTube 原本的 webm，沒有歌詞；歌名校正與歌詞由 lateDetails 晚一點給。 */
function lateAudioProcessor() {
  const pending = new Map();
  const audio = fakeAudioProcessor();
  const ffmpeg = [];
  audio.ffmpeg = ffmpeg;
  audio.resolveLate = (videoId, fields) => pending.get(videoId)(fields);
  audio.fetchOptions = [];
  audio.fetchForPlayer = async (url, options) => {
    const { cacheDir } = options;
    audio.fetchOptions.push(options);
    const videoId = new URL(url).searchParams.get('v');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, `${videoId}.webm`), Buffer.alloc(2048, 2));
    return {
      id: videoId, filename: `${videoId}.webm`, title: `標題解析 ${videoId}`, artist: '', originalName: `原始標題 ${videoId}`,
      uploader: '虛構頻道', duration: 200, lyrics: null, lyricsType: null, parsedLyrics: null, lyricsSource: null,
      loudnessLufs: -14, url, source: 'youtube', videoId,
      lateDetails: new Promise((resolve) => pending.set(videoId, resolve)),
    };
  };
  audio.runFfmpegQueued = (job) => { ffmpeg.push('queued'); return job(); };
  audio.convertToMp3 = async (inputPath) => {
    const out = path.join(path.dirname(inputPath), `${path.basename(inputPath, path.extname(inputPath))}.mp3`);
    fs.writeFileSync(out, Buffer.alloc(1024, 3));
    fs.unlinkSync(inputPath);
    ffmpeg.push('convert');
    return out;
  };
  return audio;
}

test('先播：下載好就能播（不等歌詞），面板看得到「找歌詞中」；歌詞找到後補進暫存、送到 OBS、歌名換成校正後的', async () => {
  const audio = lateAudioProcessor();
  const { player, io } = makePlayer({ audio });
  player.setMode('player');
  player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  const result = await player.fetchToCache('yt:aaaaaaaa');
  assert.equal(result.ok, true);
  assert.equal(player._cache.get('aaaaaaaa').filename, 'aaaaaaaa.webm', '暫存留原本的 webm，不轉 mp3');
  player.start('yt:aaaaaaaa');
  const now = io.last(CONTROL_ROOM, 'player:now').payload;
  assert.equal(now.ready, true);
  assert.equal(now.lyricLevel, 'none');
  assert.equal(now.lyricsPending, true, '還在找歌詞');
  const status = io.last(CONTROL_ROOM, 'player:state').payload.queue.items.find((it) => it.key === 'yt:aaaaaaaa');
  assert.ok(status, '佇列裡有這首');

  audio.resolveLate('aaaaaaaa', { title: '校正後的歌名', artist: '校正後的歌手', lyrics: LRC, lyricsType: 'lrc', parsedLyrics: [{ time: 1000, text: '第一句' }], lyricsSource: 'lrclib' });
  await new Promise((r) => setImmediate(r));
  const updated = io.last(READ_ONLY_ROOM, 'lyrics:updated');
  assert.ok(updated, '正在播這首：歌詞直接補到 OBS');
  assert.equal(updated.payload.trackId, 'aaaaaaaa');
  assert.equal(updated.payload.lyrics, LRC);
  const after = io.last(CONTROL_ROOM, 'player:now').payload;
  assert.equal(after.lyricsPending, undefined, '找完了');
  assert.equal(after.lyricLevel, 'line');
  assert.equal(after.title, '校正後的歌名');
  assert.equal(after.artist, '校正後的歌手');
  assert.equal(player._cache.readLyrics('aaaaaaaa').lyricsSource, 'lrclib', '歌詞寫進暫存，下次播直接有');
});

test('先播：清單上有歌名歌手就交給下載端先搜歌詞；只有影片 id 的不給', async () => {
  const audio = lateAudioProcessor();
  const { player } = makePlayer({ audio });
  player.setMode('player');
  player.playItems([yt('dddddddd', { title: '虛構的歌', artist: '虛構歌手', duration: 181 }), yt('eeeeeeee', { artist: '', channel: '' })], 'yt:dddddddd');
  await player.fetchToCache('yt:dddddddd');
  assert.deepEqual(audio.fetchOptions[0].lyricsHint, { artist: '虛構歌手', title: '虛構的歌', duration: 181 });
  await player.fetchToCache('yt:eeeeeeee');
  assert.equal(audio.fetchOptions[1].lyricsHint, undefined, '沒有歌手就不先搜');
});

test('先播：背景找不到（或失敗給 null）就照沒有歌詞播；手動換過的歌詞不會被晚到的蓋掉', async () => {
  const audio = lateAudioProcessor();
  const { player, io } = makePlayer({ audio });
  player.setMode('player');
  player.playItems([yt('bbbbbbbb')], 'yt:bbbbbbbb');
  await player.fetchToCache('yt:bbbbbbbb');
  player.start('yt:bbbbbbbb');
  audio.resolveLate('bbbbbbbb', null);
  await new Promise((r) => setImmediate(r));
  const now = io.last(CONTROL_ROOM, 'player:now').payload;
  assert.equal(now.lyricsPending, undefined);
  assert.equal(now.lyricLevel, 'none');

  player.playItems([yt('cccccccc')], 'yt:cccccccc');
  await player.fetchToCache('yt:cccccccc');
  player.start('yt:cccccccc');
  player.setLyrics('yt:cccccccc', { lyrics: '[00:02.00]手動選的', lyricsType: 'lrc', source: 'qq' });
  const before = io.count(READ_ONLY_ROOM, 'lyrics:updated');
  audio.resolveLate('cccccccc', { title: '歌', artist: '人', lyrics: LRC, lyricsType: 'lrc', parsedLyrics: [{ time: 1000, text: '第一句' }], lyricsSource: 'lrclib' });
  await new Promise((r) => setImmediate(r));
  assert.equal(io.count(READ_ONLY_ROOM, 'lyrics:updated'), before, '手動選的優先，不再送晚到的那份');
  assert.equal(io.last(CONTROL_ROOM, 'player:now').payload.manualLyrics, true);
});

test('加進歌曲庫：暫存是 webm 時才轉成 mp3（走共用 ffmpeg 佇列），暫存那份保留', async () => {
  const downloadsDir = freshDir('downloads');
  const library = fakeLibraryStore();
  const audio = lateAudioProcessor();
  const { player } = makePlayer({ audio, library, downloadsDir });
  player.setMode('player');
  player.playItems([yt('dddddddd')], 'yt:dddddddd');
  await player.fetchToCache('yt:dddddddd');
  audio.resolveLate('dddddddd', { title: '歌名', artist: '歌手', lyrics: LRC, lyricsType: 'lrc', parsedLyrics: null, lyricsSource: 'lrclib' });
  await new Promise((r) => setImmediate(r));
  const result = await player.addToLibrary('yt:dddddddd');
  assert.equal(result.ok, true);
  assert.deepEqual(audio.ffmpeg, ['queued', 'convert']);
  const entry = library.getEntry('dddddddd');
  assert.match(entry.filename, /\.mp3$/);
  assert.ok(fs.existsSync(path.join(downloadsDir, entry.filename)));
  assert.equal(fs.readdirSync(downloadsDir).some((f) => f.endsWith('.webm')), false, '轉完不留 webm');
  assert.ok(fs.existsSync(path.join(player._cache.filePath('dddddddd'))), '暫存那份還在');
});


async function pauseLibraryConversion() {
  const audio = lateAudioProcessor();
  const downloadsDir = freshDir('downloads');
  const fixture = makePlayer({ audio, downloadsDir });
  const { player } = fixture;
  const id = 'dddddddd', key = 'yt:' + id;
  let enter, unblock;
  const entered = new Promise((done) => { enter = done; });
  const held = new Promise((done) => { unblock = done; });
  const queue = audio.runFfmpegQueued;
  audio.runFfmpegQueued = (work) => queue(async () => { enter(); await held; return work(); });
  player.setMode('player');
  player.playItems([yt(id)], key);
  await player.fetchToCache(key);
  player.start(key);
  return { ...fixture, id, key, downloadsDir, entered, unblock };
}

test('加進歌曲庫：轉檔期間同一暫存補到的歌名與同步歌詞一起保存', async () => {
  const { audio, player, library, io, id, key, entered, unblock } = await pauseLibraryConversion();
  const saving = player.addToLibrary(key);
  await entered;
  const fields = { title: '校正後曲名', artist: '校正後歌手', lyrics: LRC, lyricsType: 'lrc',
    parsedLyrics: [{ time: 1000, text: '第一句' }], lyricsSource: 'lrclib', lrcOffset: 200 };
  audio.resolveLate(id, fields);
  await new Promise((r) => setImmediate(r));
  assert.equal(io.last(CONTROL_ROOM, 'player:now').payload.lyricLevel, 'line');
  assert.equal(io.last(READ_ONLY_ROOM, 'lyrics:updated').payload.lyrics, LRC);
  unblock();
  assert.equal((await saving).title, fields.title);
  const saved = library.getEntry(id);
  assert.equal(saved.artist, fields.artist);
  assert.equal(saved.lyrics, LRC);
  assert.deepEqual(saved.parsedLyrics, fields.parsedLyrics);
  assert.equal(saved.lyricsSource, 'lrclib');
  assert.equal(saved.lrcOffset, 200);
});

test('加進歌曲庫：切到別首也取原曲較新的手選詞，晚到自動詞不會取代手選或偏移', async () => {
  const { audio, player, library, ctx, id, key, entered, unblock } = await pauseLibraryConversion();
  player.setLyrics(key, { lyrics: '[00:02.00]第一次', source: 'old' });
  player.setOffset(key, 'set', -400);
  const saving = player.addToLibrary(key);
  await entered;
  const manual = '[00:01.00]手選二版';
  player.setLyrics(key, { lyrics: manual, source: 'user' });
  player.setOffset(key, 'set', 250);
  audio.resolveLate(id, { title: '原曲', artist: '歌手', lyrics: LRC, lyricsType: 'lrc', lyricsSource: 'auto' });
  const other = 'aaaaaaaa';
  player.playItems([yt(other)], 'yt:' + other);
  await player.fetchToCache('yt:' + other);
  player.setLyrics('yt:' + other, { lyrics: '[00:02.00]另一首' });
  await new Promise((r) => setImmediate(r));
  unblock();
  assert.equal((await saving).ok, true);
  assert.equal(library.getEntry(id).lyrics, manual);
  assert.equal(ctx.manualLyricsCache.get(id).source, 'user');
  assert.equal(ctx.trackOffsets.get(id), 250);
  assert.equal(library.getEntry(other), null);
});

test('加進歌曲庫：同 id 暫存被清除重抓，不把另一世代的詞或偏移配上已複製的舊音檔', async () => {
  const { audio, player, library, ctx, id, key, entered, unblock } = await pauseLibraryConversion();
  const before = '[00:01.00]舊版演出';
  player.setLyrics(key, { lyrics: before });
  player.setOffset(key, 'set', -250);
  const oldEntry = player._cache.get(id);
  const saving = player.addToLibrary(key);
  await entered;
  player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  assert.equal(player.clearCache().ok, true);
  assert.equal(player._cache.has(id), false);
  player.playItems([yt(id)], key);
  await player.fetchToCache(key);
  assert.notEqual(player._cache.get(id), oldEntry);
  player.setLyrics(key, { lyrics: '[00:01.00]重新下載的版本' });
  player.setOffset(key, 'set', 700);
  audio.resolveLate(id, { title: '另外一版', lyrics: LRC, lyricsType: 'lrc' });
  await new Promise((r) => setImmediate(r));
  unblock();
  assert.equal((await saving).ok, true);
  assert.equal(library.getEntry(id).lyrics, before);
  assert.equal(ctx.trackOffsets.get(id), -250);
});

test('加進歌曲庫：不等尚未完成的補詞，完成後也不追寫已保存的歌曲', async () => {
  const { audio, player, library, id, key, entered, unblock } = await pauseLibraryConversion();
  const saving = player.addToLibrary(key);
  await entered;
  unblock();
  assert.equal((await saving).ok, true);
  audio.resolveLate(id, { title: '稍後', lyrics: LRC, lyricsType: 'lrc' });
  await new Promise((r) => setImmediate(r));
  assert.equal(library.getEntry(id).lyrics, null);
});

test('加進歌曲庫：新歌名撞到另一首，或同 id 已另外存進歌曲庫，都不可覆寫或留下多餘音檔', async () => {
  for (const sameId of [false, true]) {
    const { audio, player, library, id, key, entered, unblock, downloadsDir } = await pauseLibraryConversion();
    const other = { id: sameId ? id : 'other', title: sameId ? '庫內版標題' : '潮汐', artist: '原唱', filename: 'existing.mp3', lyrics: '庫內版' };
    const saving = player.addToLibrary(key);
    await entered;
    fs.writeFileSync(path.join(downloadsDir, other.filename), 'unchanged');
    library.rememberImport(other);
    audio.resolveLate(id, { title: '潮汐', artist: '原唱', lyrics: LRC, lyricsType: 'lrc' });
    await new Promise((r) => setImmediate(r));
    unblock();
    assert.equal((await saving).code, 'ALREADY_IN_LIBRARY');
    if (!sameId) assert.equal(library.getEntry(id), null);
    assert.deepEqual(library.getEntry(other.id), other);
    assert.deepEqual(fs.readdirSync(downloadsDir), [other.filename]);
    assert.equal(fs.readFileSync(path.join(downloadsDir, other.filename), 'utf8'), 'unchanged');
    assert.equal(player._cache.has(id), true);
  }
});

test('轉存同 id 的重新下載：前後兩次補詞不論完成順序，只能更新自己的暫存與存檔', async () => {
  const observed = [];
  for (const saveFirst of [true, false]) {
    for (const oldFirst of [true, false]) for (const stale of ['lyrics', 'empty', 'error']) {
      const audio = lateAudioProcessor();
      const original = audio.fetchForPlayer;
      const results = [];
      audio.fetchForPlayer = async (...args) => ({
        ...(await original(...args)),
        lateDetails: new Promise((resolve, reject) => results.push({ resolve, reject })),
      });
      const { player, io, library } = makePlayer({ audio, downloadsDir: freshDir('downloads') });
      const id = 'dddddddd', key = 'yt:' + id;
      const nextTurn = () => new Promise((r) => setImmediate(r));
      const restore = async (which) => {
        if (!which && stale === 'error') results[which].reject(new Error('舊請求終止'));
        else if (!which && stale === 'empty') results[which].resolve(null);
        else results[which].resolve({ title: which ? '重抓版' : '舊版', lyrics: which ? '[00:01.00]第二份' : '[00:01.00]第一份', lyricsType: 'lrc', lyricsSource: 'auto' });
        await nextTurn();
      };
      let enter, unblock;
      const entered = new Promise((r) => { enter = r; });
      const held = new Promise((r) => { unblock = r; });
      audio.runFfmpegQueued = async (work) => { enter(); await held; return work(); };
      player.setMode('player');
      const get = async () => { player.playItems([yt(id)], key); await player.fetchToCache(key); player.start(key); };
      await get();
      let saving;
      if (saveFirst) { saving = player.addToLibrary(key); await entered; }
      player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
      player.clearCache();
      await get();
      // 第二份就緒才按加入，之後舊回覆抵達：若只查 videoId，就會把已確認的第二份換錯。
      if (!oldFirst) await restore(1);
      if (!saveFirst) { saving = player.addToLibrary(key); await entered; }
      await restore(0);
      const afterOld = io.last(CONTROL_ROOM, 'player:now').payload;
      if (oldFirst) await restore(1);
      unblock();
      assert.equal((await saving).ok, true);
      const saved = library.getEntry(id);
      observed.push({ saveFirst, oldFirst, saved, afterOld });
    }
  }
  for (const { saveFirst, oldFirst, saved, afterOld } of observed) {
    assert.equal(saved.lyrics, saveFirst ? null : '[00:01.00]第二份');
    if (oldFirst) assert.equal(afterOld.lyricsPending, true);
    else assert.equal(afterOld.title, '重抓版');
  }
});

for (const late of [true, false]) {
  test(`逐字時間改過後，${late ? '晚到' : '已快取'}的拼音不能把舊字軌帶回來`, async () => {
    const line = { time: 0, text: 'あい', words: [{ start: 0, duration: 500, text: 'あい' }] };
    const library = fakeLibraryStore([{ id: 'jp', filename: 'jp.mp3', lyrics: '原文', lyricsType: 'krc', parsedLyrics: [line] }]);
    library.audioExists = () => true;
    const get = library.getEntry;
    library.getEntry = id => structuredClone(get(id));
    let finish;
    const romanizer = {
      needsRomanization: () => true,
      addRomanization: lines => new Promise(resolve => { finish = () => resolve([{ ...lines[0], phonetic: 'a i' }]); }),
    };
    const { player, io } = makePlayer({ library, romanizer });
    player.setMode('player');
    player.playNow({ key: 'lib:jp' });
    assert.ok(player.start('lib:jp').ok);
    if (!late) { finish(); await new Promise(setImmediate); }
    const before = io.count(READ_ONLY_ROOM, 'lyrics:romanized');
    library.library.get('jp').parsedLyrics = [{ ...line, words: [{ ...line.words[0], duration: 900 }] }];
    if (late) { finish(); await new Promise(setImmediate); }
    assert.equal(player.nowPayload().parsedLyrics[0].words[0].duration, 900);
    assert.equal(io.count(READ_ONLY_ROOM, 'lyrics:romanized'), before);
  });
}

test('歌曲庫的歌補好拼音後，OBS 重新連線也拿得到，而且不寫回歌曲庫', async () => {
  const line = (text) => [{ time: 1000, text }];
  const library = fakeLibraryStore([{ id: 'jp', filename: 'jp.mp3', lyrics: '[00:01.00]あい', lyricsType: 'lrc', parsedLyrics: line('あい') }]);
  library.audioExists = () => true;
  // 真的歌曲庫每次讀檔都是新物件，所以不能靠同一個參考認歌詞。
  const { getEntry } = library;
  library.getEntry = (id) => structuredClone(getEntry(id));
  let finish;
  const romanizer = { needsRomanization: () => true, addRomanization: (pl) => new Promise((resolve) => { finish = () => resolve(pl.map((l) => ({ ...l, phonetic: 'a i' }))); }) };
  let projection;
  const ctx = fakeCtx({ setReadOnlyProjection(next) { projection = next; } });
  const { player, io } = makePlayer({ ctx, library, romanizer });
  const reconnect = () => projection.state({}).currentTrack.parsedLyrics[0].phonetic;
  player.setMode('player');
  player.playItems([{ key: 'lib:jp' }], 'lib:jp');
  player.toggle(true);
  assert.equal(player.start('lib:jp', 'panel').ok, true);
  finish();
  await new Promise(setImmediate);
  assert.equal(io.last(READ_ONLY_ROOM, 'lyrics:romanized').payload.parsedLyrics[0].phonetic, 'a i');
  assert.equal(io.last(CONTROL_ROOM, 'player:now').payload.parsedLyrics[0].phonetic, 'a i');
  assert.equal(reconnect(), 'a i');
  assert.equal(library.library.get('jp').parsedLyrics[0].phonetic, undefined);

  // 歌詞換掉後不可以繼續拿舊的拼音，補拼音補到一半換歌詞也不可以把舊的推出去。
  library.library.get('jp').parsedLyrics = line('うえ');
  assert.equal(reconnect(), undefined);
  player.playItems([{ key: 'lib:jp' }], 'lib:jp');
  player.toggle(true);
  assert.equal(player.start('lib:jp', 'panel').ok, true);
  const before = io.count(READ_ONLY_ROOM, 'lyrics:romanized');
  library.library.get('jp').parsedLyrics = line('おか');
  finish();
  await new Promise(setImmediate);
  assert.equal(io.count(READ_ONLY_ROOM, 'lyrics:romanized'), before);
});

// ════════════════════════ 不變量（真的 app-state） ════════════════════════

function liveFixture() {
  const { createAppState } = require('../server/state/app-state');
  const libraryStore = require('../server/services/library-store');
  const io = fakeIo();
  const ctx = createAppState(io);
  fs.writeFileSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, 'live-a.mp3'), Buffer.alloc(16));
  fs.writeFileSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, 'live-b.mp3'), Buffer.alloc(16));
  libraryStore.rememberImport({ id: 'live-a', title: '直播歌甲', artist: '虛構', filename: 'live-a.mp3', lyrics: LRC, lyricsType: 'lrc', source: 'local' });
  libraryStore.rememberImport({ id: 'live-b', title: '直播歌乙', artist: '虛構', filename: 'live-b.mp3', lyrics: LRC, lyricsType: 'lrc', source: 'local' });
  const a = { id: 'live-a', entryId: 'row-a', title: '直播歌甲', artist: '虛構', filename: 'live-a.mp3', lyrics: LRC, lyricsType: 'lrc' };
  const b = { id: 'live-b', entryId: 'row-b', title: '直播歌乙', artist: '虛構', filename: 'live-b.mp3', lyrics: LRC, lyricsType: 'lrc' };
  ctx.playState.playlist = [a, b];
  ctx.playState.currentTrack = { ...b, autoplay: false };
  ctx.playState.currentTrackStarted = true;
  ctx.playState.isPlaying = true;
  ctx.playState.playedEntryIds.add('row-a');
  ctx.playState.lastPlayedEntryId = 'row-a';
  ctx.session.active = true;
  ctx.session.startedAt = Date.now() - 60000;
  ctx.session.source = 'manual';
  ctx.session.songs.push({ id: 'live-a', entryId: 's1', playlistEntryId: 'row-a', title: '直播歌甲', artist: '虛構', startedAt: 1, offset: 0 });
  ctx.trackOffsets.set('live-b', 250);
  return { ctx, io, libraryStore };
}

function liveSnapshot(ctx, libraryStore) {
  return JSON.stringify({
    playlist: ctx.playState.playlist,
    currentTrack: ctx.playState.currentTrack,
    currentTrackStarted: ctx.playState.currentTrackStarted,
    playedEntryIds: [...ctx.playState.playedEntryIds],
    lastPlayedEntryId: ctx.playState.lastPlayedEntryId,
    session: ctx.session,
    trackOffsets: [...ctx.trackOffsets],
    manualLyrics: [...ctx.manualLyricsCache],
    trackTemplate: [...ctx.trackTemplate],
    library: libraryStore.getLibrary().map((entry) => ({ ...entry })).sort((x, y) => x.id.localeCompare(y.id)),
    publicPlaylist: ctx.getPublicPlaylist(),
  });
}

test('不變量 a＋b：進播放模式、播一輪、調偏移、換歌詞、黑名單、清暫存、播歌曲庫的歌，再切回直播 → 直播清單／已唱／session／目前歌曲／歌曲庫逐位元組相同', async () => {
  const { ctx, io, libraryStore } = liveFixture();
  const before = liveSnapshot(ctx, libraryStore);
  const { player } = makePlayer({ ctx, io, library: libraryStore, saveRequestSettings: async (settings) => { ctx.playState.twitchRequestSettings = settings; } });
  ctx.setReadOnlyProjection && assert.equal(ctx.isReadOnlyProjected(), false);

  assert.equal(player.setMode('player').ok, true);
  assert.equal(ctx.playState.isPlaying, false, '切換模式會停掉直播的聲音');
  player.playItems([yt('aaaaaaaaaaa'), yt('bbbbbbbbbbb'), { key: 'lib:live-a', title: '直播歌甲' }], 'yt:aaaaaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaaaaa');
  await player.fetchToCache('yt:bbbbbbbbbbb');
  player.start('yt:aaaaaaaaaaa');
  player.sync('yt:aaaaaaaaaaa', { currentTime: 12, duration: 200 });
  player.setOffset('yt:aaaaaaaaaaa', 'adjust', 500);
  player.setLyrics('yt:aaaaaaaaaaa', { lyrics: '[00:02.00]換一份', lyricsType: 'lrc', source: 'qq' });
  player.toggle(false); player.toggle(true);
  player.ended('yt:aaaaaaaaaaa');
  player.start('yt:bbbbbbbbbbb');
  assert.equal((await player.addToBlacklist('yt:bbbbbbbbbbb')).ok, true);
  // 歌曲庫的歌在播放模式播：偏移調了只記在播放模式，不改直播／歌曲庫那份。
  assert.equal(player._queue.current().key, 'lib:live-a');
  assert.equal(player.nowPayload().offsetMs, 0, '直播沒調過偏移的歌從 0 開始');
  player.start('lib:live-a');
  player.setOffset('lib:live-a', 'adjust', 900);
  player.setLyrics('lib:live-a', { lyrics: '[00:01.00]只在播放模式', lyricsType: 'lrc', source: 'manual' });
  player.failed('lib:live-a', '模擬播放失敗');
  player.clearCache();
  player.setShuffle(true); player.setRepeat('all');
  assert.equal(liveSnapshot(ctx, libraryStore), before, '播放模式期間直播資料完全沒變');

  assert.equal(player.setMode('live').ok, true);
  const after = JSON.parse(liveSnapshot(ctx, libraryStore));
  const expected = JSON.parse(before);
  assert.deepEqual(after, expected);
  assert.equal(liveSnapshot(ctx, libraryStore), before, '逐位元組相同');
  assert.equal(ctx.isReadOnlyProjected(), false);
});

test('不變量 c：播放模式中 OBS 歌詞頁拿到播放模式的歌與歌詞；歌單頁只剩「正在播放」；面板拿到的直播狀態不變', async () => {
  const { ctx, io, libraryStore } = liveFixture();
  const { player } = makePlayer({ ctx, io, library: libraryStore });
  player.setMode('player');
  const liveControlState = JSON.stringify({ ...ctx.getPublicState(), serverTimestamp: 0, playbackAgeMs: 0 });
  assert.equal(io.last(READ_ONLY_ROOM, 'play:stop') !== undefined, true, 'OBS 先清掉直播那首');
  player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaa');
  player.start('yt:aaaaaaaa');
  const playTrack = io.last(READ_ONLY_ROOM, 'play:track').payload;
  assert.equal(playTrack.id, 'aaaaaaaa');
  assert.equal(playTrack.lyrics, LRC);
  assert.equal(playTrack.url, undefined, 'OBS 拿不到來源網址');
  assert.equal(io.sent.some((m) => m.room === CONTROL_ROOM && m.event === 'play:track'), false, '面板不會以為直播在換歌');

  const roState = ctx.getReadOnlyState();
  assert.equal(roState.currentTrack.id, 'aaaaaaaa');
  assert.equal(roState.currentTrack.title, '歌 aaaaaaaa');
  assert.equal(roState.isPlaying, true);
  assert.equal(roState.playbackRate, 1);
  assert.deepEqual(roState.session.songs, [], '歌單頁不顯示直播的已唱');
  assert.deepEqual(roState.session.upcoming, []);
  assert.equal(roState.session.current.title, '歌 aaaaaaaa');
  const roSetlist = ctx.getReadOnlySetlistPayload();
  assert.deepEqual(roSetlist.songs, []);
  assert.equal(roSetlist.current.title, '歌 aaaaaaaa');
  assert.ok(roSetlist.styles, '歌單外觀照舊');

  player.sync('yt:aaaaaaaa', { currentTime: 3.5, duration: 200 });
  assert.equal(io.last(READ_ONLY_ROOM, 'lyrics:sync').payload.currentTime, 3.5);
  player.setOffset('yt:aaaaaaaa', 'adjust', -500);
  assert.deepEqual(io.last(READ_ONLY_ROOM, 'offset:update').payload, { trackId: 'aaaaaaaa', offset: -500 });

  ctx.broadcastState();
  assert.equal(io.last(READ_ONLY_ROOM, 'state:sync').payload.currentTrack.id, 'aaaaaaaa', '任何直播廣播也只給 OBS 看播放模式');
  assert.equal(io.last(CONTROL_ROOM, 'state:sync').payload.currentTrack.id, 'live-b', '面板拿到的還是直播');
  assert.equal(JSON.stringify({ ...ctx.getPublicState(), serverTimestamp: 0, playbackAgeMs: 0 }), liveControlState, '面板的直播狀態一個位元組都沒變');

  player.setMode('live');
  assert.equal(ctx.getReadOnlyState().currentTrack.id, 'live-b', '切回直播：OBS 回到直播那首');
  assert.equal(ctx.getReadOnlyState().isPlaying, false);
  assert.equal(io.last(READ_ONLY_ROOM, 'state:sync').payload.currentTrack.id, 'live-b');
  assert.equal(ctx.getReadOnlySetlistPayload().songs.length, 1, '歌單頁回到直播的已唱');
});

test('不變量 d：歌詞輸出操作不呼叫 broadcastState；播放模式中直播播放事件被擋（暫停除外）', async () => {
  const { ctx, io, libraryStore } = liveFixture();
  let broadcasts = 0;
  const original = ctx.broadcastState;
  ctx.broadcastState = (...args) => { broadcasts += 1; return original(...args); };
  const { player } = makePlayer({ ctx, io, library: libraryStore });
  player.setMode('player');
  player.playItems([yt('aaaaaaaa')], 'yt:aaaaaaaa');
  await player.fetchToCache('yt:aaaaaaaa');
  player.start('yt:aaaaaaaa');
  broadcasts = 0;
  player.setOffset('yt:aaaaaaaa', 'adjust', 100);
  player.setOffset('yt:aaaaaaaa', 'reset');
  player.setLyrics('yt:aaaaaaaa', { lyrics: '[00:02.00]換', lyricsType: 'lrc' });
  player.sync('yt:aaaaaaaa', { currentTime: 1, duration: 200 });
  assert.equal(broadcasts, 0);

  const handlers = new Map();
  const middlewares = [];
  const socket = { clientType: 'controller', use: (fn) => middlewares.push(fn), on: (event, fn) => handlers.set(event, fn) };
  registerPlayerModeHandlers(io, socket, { getPlayerMode: () => player });
  const passes = (packet) => { let passed = false; middlewares.forEach((mw) => mw(packet, () => { passed = true; })); return passed; };
  assert.equal(passes(['play:track', { id: 'live-a', title: 'x' }]), false);
  assert.equal(passes(['play:toggle', true]), false);
  assert.equal(passes(['play:toggle', false]), true, '暫停永遠可以');
  assert.equal(passes(['lyrics:sync', { currentTime: 1 }]), false);
  assert.equal(passes(['playlist:add', []]), true, '桌面面板自己的清單編輯不在這裡擋（手機遙控另見 C.1b 測試）');
  let acked = null;
  middlewares[0](['play:next', (value) => { acked = value; }], () => {});
  assert.equal(acked.code, 'PLAYER_MODE_ACTIVE');
  player.setMode('live');
  assert.equal(passes(['play:track', { id: 'live-a', title: 'x' }]), true, '回到直播就不擋');
});

test('模式會記住：重開後還是播放模式，OBS 一連上就看播放模式的投影', () => {
  const dataDir = freshDir('data');
  const { ctx, io, libraryStore } = liveFixture();
  const { player } = makePlayer({ ctx, io, library: libraryStore, dataDir });
  player.setMode('player');
  const { ctx: ctx2, io: io2, libraryStore: lib2 } = liveFixture();
  const { player: reopened } = makePlayer({ ctx: ctx2, io: io2, library: lib2, dataDir });
  assert.equal(reopened.mode(), 'player');
  assert.equal(ctx2.isReadOnlyProjected(), true);
  assert.equal(ctx2.getReadOnlyState().currentTrack, null, '重開後不會自己出聲、OBS 不顯示直播那首');
  reopened.setMode('live');
});

// ════════════════════════ Phase 1b：擁有者的決定 ════════════════════════

function setlistFixture(overrides = {}) {
  const registerSetlistHandlers = require('../server/routes/handlers/setlist');
  const events = new Map();
  const observed = [];
  const session = { active: false, startedAt: null, source: null, songs: [{ id: 'old', entryId: 's0', title: '上一場的歌', offset: 0 }] };
  const playState = { isPlaying: false, currentTrack: null, playedEntryIds: new Set(['row-old']), playlist: [] };
  const ctx = {
    playState, session, effSetlistStore: () => ({}), persistState() {}, setlistPayload: () => ({}),
    emitSetlist() {}, recordSessionSong() {}, markTrackPlayed() {}, broadcastState() {},
    liveSafety: { observeSession: (value) => observed.push(value), reportOffline() {}, reportUnknown() {} },
    ...overrides,
  };
  registerSetlistHandlers({ emit() {} }, { on: (event, handler) => events.set(event, handler), clientType: 'controller' }, ctx);
  return { events, session, playState, observed, ctx };
}

test('C.1a：播放模式中 OBS 回報開台不開直播 Session、不清已唱；「直播中」照樣被知道；切回直播不補放，下一次回報才照常', () => {
  let active = true;
  const { events, session, playState, observed } = setlistFixture({ playerMode: { isActive: () => active } });
  const before = JSON.stringify({ session, played: [...playState.playedEntryIds] });
  events.get('session:start')({ source: 'obs', startedAt: Date.now() - 5000 });
  events.get('session:start')({ source: 'twitch', startedAt: Date.now() - 5000 });
  assert.equal(JSON.stringify({ session, played: [...playState.playedEntryIds] }), before, 'Session 與已唱紀錄一個位元組都沒變');
  assert.deepEqual(observed.map((o) => o.active), [true, true], '直播中不自動更新的保護照樣知道在直播');
  active = false;
  assert.equal(session.active, false, '切回直播的那一刻不會補開剛剛被擋的那一次');
  events.get('session:start')({ source: 'obs', startedAt: Date.now() - 4000 });
  assert.equal(session.active, true, '切回直播後的下一次回報照常開台');
  assert.equal(session.source, 'obs');
});

test('C.1a：播放模式中 Twitch 開台事件不開直播 Session；同一則通知切回直播後重送也不補開；之後的回報照常', () => {
  const { spawnSync } = require('child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-pm-twitch-'));
  try {
    const script = `
      const socketHandler = require(${JSON.stringify(path.join(__dirname, '../server/routes/socket-handler'))});
      const io = { on() {}, use() {}, emit() {}, to() { return { emit() {} }; } };
      const api = socketHandler(io);
      const startedAt = Date.now() - 10 * 60 * 1000;
      api.playerMode.setMode('player');
      api.startTwitchSession({ startedAt, eventId: 'online-1' });
      const during = api.getState().session;
      api.playerMode.setMode('live');
      api.startTwitchSession({ startedAt, eventId: 'online-1' });
      const replayed = api.getState().session;
      api.startTwitchSession({ startedAt, eventId: null });
      const after = api.getState().session;
      process.stdout.write(JSON.stringify({ during: during.active, replayed: replayed.active, after: after.active, source: after.source }));
    `;
    const env = { ...process.env, ELITESAND_DATA_DIR: path.join(root, 'data'), ELITESAND_DOWNLOADS_DIR: path.join(root, 'dl'), ELITESAND_LOGS_DIR: path.join(root, 'logs') };
    const run = spawnSync(process.execPath, ['-e', script], { env, encoding: 'utf8', timeout: 30000, windowsHide: true });
    const result = JSON.parse(run.stdout.trim().split('\n').pop());
    assert.equal(result.during, false, '播放模式中不開 Session');
    assert.equal(result.replayed, false, '同一則通知重送不會在切回直播後補開');
    assert.equal(result.after, true, 'Twitch 之後的權威對帳照常開台');
    assert.equal(result.source, 'twitch');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C.1b：播放模式中手機遙控不能改直播清單、不能操作直播播放；被擋時收到 player:mode 好顯示提示；切回直播就恢復', () => {
  const { player, io } = makePlayer();
  const middlewares = [];
  const emitted = [];
  const remote = { clientType: 'remote', use: (fn) => middlewares.push(fn), on() {}, emit: (event, payload) => emitted.push({ event, payload }) };
  registerPlayerModeHandlers(io, remote, { getPlayerMode: () => player });
  const passes = (packet) => { let passed = false; middlewares.forEach((mw) => mw(packet, () => { passed = true; })); return passed; };
  const liveEdits = [
    ['playlist:update', []], ['playlist:add', [{ id: 'x' }]], ['playlist:insert-next', { id: 'x' }], ['playlist:remove', 'row-a'], ['playlist:remove-row', { entryId: 'row-a' }],
    ['playlist:import', []], ['playlist:import-saved', 'id'], ['playlist:export-load', 'name'], ['savedPlaylists:load', { id: 'pl1' }],
    ['play:track', { id: 'live-a' }], ['play:toggle'], ['play:next'], ['play:prev'], ['play:seek', 10], ['play:stop'],
    ['offset:adjust', { trackId: 'live-a', delta: 100 }], ['offset:reset', 'live-a'], ['offset:set', { trackId: 'live-a', offset: 1 }],
    ['lyrics:manual', { trackId: 'live-a', lyrics: 'x' }], ['pitch:change', { value: 1 }], ['speed:change', { value: 1.1 }],
    ['track-volume:set', { trackId: 'live-a' }], ['session:start', { source: 'manual' }],
  ];
  for (const packet of liveEdits) assert.equal(passes(packet), true, `直播模式時 ${packet[0]} 照常`);
  player.setMode('player');
  for (const packet of liveEdits) assert.equal(passes(packet), false, `播放模式時手機遙控的 ${packet[0]} 被擋`);
  assert.equal(passes(['play:toggle', false]), true, '暫停永遠可以');
  assert.equal(passes(['emergency:hide']), true, '緊急隱藏照常可以按');
  assert.equal(passes(['lyric-settings:update', {}]), true, '兩個模式共用的歌詞外觀照常');
  let acked = null;
  middlewares[0](['savedPlaylists:load', { id: 'pl1' }, (value) => { acked = value; }], () => {});
  assert.equal(acked.code, 'PLAYER_MODE_ACTIVE');
  assert.ok(emitted.some((m) => m.event === 'player:mode' && m.payload.mode === 'player'), '被擋時提醒遙控頁桌面在播放模式');
  player.setMode('live');
  for (const packet of liveEdits) assert.equal(passes(packet), true, `切回直播後 ${packet[0]} 恢復`);

  // 遙控頁：一連上就知道模式；被擋的區塊不能按，最上面有五語提示
  const handler = fs.readFileSync(path.join(__dirname, '../server/routes/socket-handler.js'), 'utf8');
  assert.match(handler, /if \(type === 'remote'\) socket\.emit\('player:mode', \{ mode: playerMode\.mode\(\) \}\)/);
  const controllerJs = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');
  assert.match(controllerJs, /SocketClient\.on\('player:mode'/);
  assert.match(controllerJs, /setAttribute\('inert', ''\)/);
  const html = fs.readFileSync(path.join(__dirname, '../public/controller.html'), 'utf8');
  assert.ok(html.includes('id="controller-player-mode-notice"'));
  for (const section of ['ctrl-transport', 'ctrl-playlist-toggle']) assert.ok(new RegExp(`data-live-only[\\s\\S]{0,120}${section}|${section}[^>]*data-live-only`).test(html), `${section} 在播放模式時停用`);
  const i18n = require('../public/js/i18n.js');
  for (const locale of i18n.LOCALES) {
    assert.ok(i18n.catalogs[locale]['controller.playerModeTitle'] && i18n.catalogs[locale]['controller.playerModeBody'], `${locale} 有提示文字`);
  }
});

test('C.1c：播放模式中 Stream Deck 的播放／換歌／偏移鍵不改直播；切回直播恢復', () => {
  const { createDeckCommands } = require('../server/routes/deck-commands');
  const { ctx, io } = liveFixture();
  let active = true;
  ctx.playerMode = { isActive: () => active };
  const before = JSON.stringify({ current: ctx.playState.currentTrack, playing: ctx.playState.isPlaying, offsets: [...ctx.trackOffsets] });
  const run = createDeckCommands(io, ctx);
  for (const action of ['play-toggle', 'prev', 'next', 'offset-plus', 'offset-minus', 'offset-reset']) {
    assert.equal(run(action).ok, false, `${action} 被擋`);
  }
  assert.equal(JSON.stringify({ current: ctx.playState.currentTrack, playing: ctx.playState.isPlaying, offsets: [...ctx.trackOffsets] }), before);
  active = false;
  assert.equal(run('offset-plus').ok, true, '切回直播恢復');
});

test('C.2：切回直播時待機 BGM 照直播「暫停後」的規則恢復；進播放模式時讓路', () => {
  const { modeEffects } = require('../public/js/player-mode-switch.js');
  const calls = [];
  const env = {
    isLivePlaying: () => true,
    pauseLive: () => calls.push('pauseLive'),
    stopPlayerAudio: () => calls.push('stopPlayerAudio'),
    cancelPlayerJobs: () => calls.push('cancelPlayerJobs'),
    bgm: { syncWithPlayback: (...args) => calls.push(`bgm:${args.join(',')}`) },
  };
  modeEffects('live', 'player', env);
  assert.deepEqual(calls, ['pauseLive', 'bgm:true'], '進播放模式：直播停、BGM 讓路');
  calls.length = 0;
  modeEffects('player', 'live', env);
  assert.deepEqual(calls, ['stopPlayerAudio', 'cancelPlayerJobs', 'bgm:false,pause'], '回直播：播放模式的聲音停掉，BGM 照「暫停後」恢復');
  calls.length = 0;
  modeEffects('live', 'live', env);
  assert.deepEqual(calls, [], '沒換模式什麼都不做');
  const panel = fs.readFileSync(path.join(__dirname, '../public/js/player-mode.js'), 'utf8');
  assert.match(panel, /modeEffects\(/, '面板換模式走這一份副作用');
  assert.match(panel, /bgm: window\.AppBgm/, '接的是真的待機 BGM');
});

test('C.3：從播放模式加入黑名單的歌，管理員點歌也擋（不能被繞過），存檔讀回後一樣', async () => {
  const { player, ctx } = makePlayer();
  player.playItems([yt('mmmmmmmmmmm')], 'yt:mmmmmmmmmmm');
  const result = await player.addToBlacklist('yt:mmmmmmmmmmm');
  assert.equal(result.ok, true);
  const rule = ctx.playState.twitchRequestSettings.blacklist.find((r) => r.value === 'mmmmmmmmmmm');
  assert.equal(rule.moderatorExempt, false);
  const reloaded = TwitchRequestSettings.validateSettings(JSON.parse(JSON.stringify(ctx.playState.twitchRequestSettings)));
  assert.equal(reloaded.ok, true);
  for (const badges of [[{ set_id: 'moderator' }], [{ set_id: 'broadcaster' }], [{ set_id: 'vip' }], []]) {
    const event = { chatter_user_id: 'u1', broadcaster_user_id: 'b1', badges };
    for (const phase of ['pre', 'all']) {
      const hit = TwitchRequestSettings.findBlacklistMatch(reloaded.settings, { event, videoId: 'mmmmmmmmmmm', metadata: { title: '歌 mmmmmmmmmmm' }, phase });
      assert.equal(hit?.id, rule.id, `${badges.map((b) => b.set_id).join('') || '一般觀眾'}（${phase}）也被擋`);
    }
  }
});

test('D.1：歌單一到，還沒下載的歌就用匯入同一套規則顯示「歌名／歌手」；身分還是影片 id，黑名單照原始標題比', async () => {
  const AudioProcessor = require('../server/services/audio-processor');
  const audio = fakeAudioProcessor({
    playlists: {
      PLdisplay01: {
        title: '虛構歌單',
        entries: [
          { id: 'dddddd01', title: 'Mira Vale - Paper Lantern', channel: 'Mira Vale Official', duration: 198 },
          { id: 'dddddd02', title: '柊 ゆら - 夜行列車 2:47 (Official Music Video)', channel: '柊 ゆら Official', duration: 271 },
          { id: 'dddddd03', title: 'Low Tide', channel: 'Harbor Lights Trio - Topic', duration: 176 },
        ],
      },
    },
  });
  audio.resolveTrackIdentity = (info) => AudioProcessor.resolveTrackIdentity(info);
  const dataDir = freshDir('data');
  const { player, ctx } = makePlayer({ audio, dataDir });
  const added = await player.addPlaylist('https://www.youtube.com/playlist?list=PLdisplay01');
  const items = player.getPlaylist(added.playlist.id).items;
  assert.deepEqual(items.map((it) => [it.key, it.title, it.artist]), [
    ['yt:dddddd01', 'Paper Lantern', 'Mira Vale'],
    ['yt:dddddd02', '夜行列車 2:47', '柊 ゆら'],
    ['yt:dddddd03', 'Low Tide', 'Harbor Lights Trio'],
  ]);
  // 黑名單用原始影片標題的關鍵字也命中（播放清單送回來的只有顯示欄位）
  ctx.playState.twitchRequestSettings = { ...TwitchRequestSettings.getDefaults(), blacklist: [{ id: 'kw', enabled: true, type: 'title', value: 'official music video', reason: '', expiresAt: null, moderatorExempt: false }] };
  player.playItems(items, 'yt:dddddd01');
  const state = player.panelState();
  assert.equal(state.queue.items.find((it) => it.key === 'yt:dddddd02').status, 'blocked');
  // 重開後還是整理過的樣子，不會整理兩次
  const { player: reopened } = makePlayer({ audio, dataDir });
  assert.equal(reopened.getPlaylist(added.playlist.id).items[1].title, '夜行列車 2:47');
});

test('batch playback keeps metadata precedence across pasted and account playlists, including duplicate and local tracks', async (t) => {
  const sources = require('../server/services/player-mode-sources');
  sources.setAccountProvider({
    available: () => true,
    listPlaylists: async () => [{ id: 'PLbenchMine', title: '帳號測試', kind: 'playlist' }],
  });
  t.after(() => sources.setAccountProvider(null));
  const entry = (id, title) => ({ id, title, channel: '虛構頻道' });
  const dataDir = freshDir('batch-metadata');
  fs.writeFileSync(path.join(dataDir, 'player-mode.json'), JSON.stringify({
    schemaVersion: 1,
    mode: 'live',
    playlists: [
      { id: 'first', url: 'https://www.youtube.com/playlist?list=PLbenchFirst', entries: [entry('bbbbbbbb', '第一份歌單'), entry('bbbbbbbb', '不採用的重複項')] },
      { id: 'second', url: 'https://www.youtube.com/playlist?list=PLbenchSecond', entries: [entry('bbbbbbbb', '第二份歌單')] },
    ],
  }));
  const audio = fakeAudioProcessor({ playlists: {
    PLbenchMine: { title: '帳號測試', entries: [entry('bbbbbbbb', '帳號內的重複歌'), entry('cccccccc', '僅帳號有')] },
  } });
  const { player } = makePlayer({ audio, dataDir });
  assert.equal((await player.openAccountPlaylist('PLbenchMine')).ok, true);
  const items = [
    yt('bbbbbbbb', { title: '較少的面板資料' }),
    { key: 'lib:local-batch', title: '本機曲目' },
    yt('cccccccc', { title: '較少的面板資料' }),
    yt('bbbbbbbb', { title: '重複面板項目' }),
    yt('dddddddd', { title: '僅本次輸入有' }),
  ];
  assert.deepEqual(player.playItems(items, 'yt:cccccccc'), { ok: true, key: 'yt:cccccccc' });
  assert.deepEqual(player.panelState().queue.items.map(x => [x.key, x.title]), [
    ['yt:bbbbbbbb', '第一份歌單'],
    ['lib:local-batch', '本機曲目'],
    ['yt:cccccccc', '僅帳號有'],
    ['yt:dddddddd', '僅本次輸入有'],
  ]);
  assert.deepEqual(audio.calls.fetch, []);
});

test('Phase 2 D.1：搜尋結果也跟歌單一樣先顯示整理過的「歌名／歌手」；原始標題帶著走，黑名單照原始標題比', () => {
  const AudioProcessor = require('../server/services/audio-processor');
  const audio = fakeAudioProcessor();
  audio.resolveTrackIdentity = (info) => AudioProcessor.resolveTrackIdentity(info);
  const { player, ctx } = makePlayer({ audio });
  const annotated = player.annotate([
    { key: 'yt:sssssss01', title: 'Mira Vale - Paper Lantern (Official Music Video)', channel: 'Mira Vale Official', artist: 'Mira Vale Official', duration: 198 },
    { key: 'yt:sssssss02', title: 'Slow Orbit', channel: 'Kite & Anchor - Topic', artist: 'Kite & Anchor - Topic', duration: 207 },
  ]);
  assert.deepEqual(annotated.map((it) => [it.title, it.artist]), [['Paper Lantern', 'Mira Vale'], ['Slow Orbit', 'Kite & Anchor']]);
  assert.equal(annotated[0].originalTitle, 'Mira Vale - Paper Lantern (Official Music Video)');
  // 從搜尋結果按播放：原始標題跟著進佇列，標題關鍵字黑名單照樣命中
  ctx.playState.twitchRequestSettings = { ...TwitchRequestSettings.getDefaults(), blacklist: [{ id: 'kw', enabled: true, type: 'title', value: 'official music video', reason: '', expiresAt: null, moderatorExempt: false }] };
  player.playNow(annotated[0]);
  assert.equal(player.panelState().queue.items.find((it) => it.key === 'yt:sssssss01').status, 'blocked');
  // 再標一次（例如加黑名單後重新整理）不會整理兩次
  assert.equal(player.annotate(annotated)[1].title, 'Slow Orbit');
});

test('快速連點：伺服器依序處理，最後一下為準', () => {
  const { player } = makePlayer();
  for (const mode of ['player', 'live', 'player', 'live', 'player']) player.setMode(mode);
  assert.equal(player.mode(), 'player');
  for (const mode of ['live', 'player', 'live']) player.setMode(mode);
  assert.equal(player.mode(), 'live');
});

test('播放模式歌單保留純漢字日文歌名，換歌詞時只同步已變的語言判斷', () => {
  const { ctx, io, libraryStore } = liveFixture();
  const japanese = '[00:01.00]こっちへおいで';
  const song = {
    id: 'ja-setlist-fixture', title: '国境', filename: 'ja-setlist-fixture.wav',
    parsedLyrics: fakeLyricsEngine.parseByType(japanese), lyrics: japanese, lyricsType: 'lrc', source: 'local',
  };
  fs.writeFileSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, song.filename), '');
  libraryStore.rememberImport(song);
  const { player } = makePlayer({ ctx, io, library: libraryStore });
  player.setMode('player');
  const key = 'lib:' + song.id;
  assert.ok(player.playNow({ key, title: song.title }).ok);
  assert.ok(player.start(key).ok);
  assert.equal(ctx.getReadOnlySetlistPayload().current.ja, true);
  assert.equal(ctx.getReadOnlyState().session.current.ja, true);
  assert.equal(ctx.getReadOnlySetlistPayload().current.title, song.title);
  player.toggle(false);
  assert.equal(ctx.getReadOnlySetlistPayload().current.ja, true, '暫停仍保留判斷');
  const updates = io.count(READ_ONLY_ROOM, 'setlist:update');
  const fullUpdates = io.count(READ_ONLY_ROOM, 'state:sync');
  assert.ok(player.setLyrics(key, { lyrics: LRC, lyricsType: 'lrc' }).ok);
  assert.equal(io.count(READ_ONLY_ROOM, 'setlist:update'), updates + 1);
  assert.equal(io.last(READ_ONLY_ROOM, 'setlist:update').payload.current.ja, undefined);
  assert.ok(player.setLyrics(key, { lyrics: '[00:02.00]第二份中文', lyricsType: 'lrc' }).ok);
  assert.equal(io.count(READ_ONLY_ROOM, 'setlist:update'), updates + 1, '同一語言不重送');
  assert.equal(io.count(READ_ONLY_ROOM, 'state:sync'), fullUpdates);
  assert.equal(ctx.playState.currentTrack.id, 'live-b');
  assert.equal(libraryStore.getEntry(song.id).lyrics, japanese, '播放器選詞不改曲庫');
});

test('播放模式歌單：晚到日文歌詞、歌名未變也要更新 OBS', async () => {
  const { ctx, io, libraryStore } = liveFixture();
  const audio = lateAudioProcessor();
  const id = 'titlelive123', key = 'yt:' + id;
  const { player } = makePlayer({ ctx, io, audio, library: libraryStore });
  player.setMode('player');
  player.playItems([yt(id)], key);
  assert.ok((await player.fetchToCache(key)).ok);
  assert.ok(player.start(key).ok);
  const before = ctx.getReadOnlySetlistPayload().current;
  assert.equal(before.ja, undefined);
  const count = io.count(READ_ONLY_ROOM, 'setlist:update');
  const stateSyncs = io.count(READ_ONLY_ROOM, 'state:sync');
  const japanese = '[00:01.00]さあ、始めよう';
  audio.resolveLate(id, { title: before.title, lyrics: japanese, lyricsType: 'lrc', parsedLyrics: fakeLyricsEngine.parseByType(japanese) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(io.count(READ_ONLY_ROOM, 'setlist:update'), count + 1);
  const after = io.last(READ_ONLY_ROOM, 'setlist:update').payload.current;
  assert.equal(after.id, before.id);
  assert.equal(after.title, before.title);
  assert.equal(after.ja, true);
  assert.equal(io.count(READ_ONLY_ROOM, 'state:sync'), stateSyncs);
});

test.after(() => { try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ } });

test('面板重複整理就緒的暫存歌曲時不重讀歌詞，仍反映歌詞換檔和刪除', async (t) => {
  const dataDir = freshDir('lyric-status');
  const dir = path.join(dataDir, 'player-cache');
  fs.mkdirSync(dir);
  const cache = createPlayerCache({ dir });
  const ids = Array.from({ length: 12 }, (_, i) => 'statussong' + String(i).padStart(2, '0'));
  const line = { lyrics: LRC, lyricsType: 'lrc', parsedLyrics: [{ time: 1000, text: '第一句' }] };
  const word = { lyrics: LRC, lyricsType: 'krc', parsedLyrics: [{ time: 1000, text: '第一句', words: [{ text: '第一' }, { text: '句' }] }] };
  for (const id of ids) {
    const filename = id + '.mp3';
    fs.writeFileSync(path.join(dir, filename), Buffer.alloc(64));
    cache.add(id, { filename, ...line });
  }
  const { player } = makePlayer({ dataDir });
  player.setMode('player');
  await player.playItems(ids.map(id => yt(id)), 'yt:' + ids[0]);
  const sidecar = path.join(dir, ids[2] + '.lyrics.json');
  const levels = () => player.panelState().queue.items.map(r => r.lyricLevel);
  assert.deepEqual(levels(), ids.map(() => 'line'));
  const readFileSync = fs.readFileSync;
  let lyricReads = 0;
  const spy = t.mock.method(fs, 'readFileSync', function (file, ...options) {
    if (typeof file === 'string' && file.startsWith(dir) && file.endsWith('.lyrics.json')) lyricReads++;
    return readFileSync.call(this, file, ...options);
  });
  for (let i = 0; i < 4; i++) assert.deepEqual(levels(), ids.map(() => 'line'));
  const repeatReads = lyricReads;
  fs.writeFileSync(sidecar, JSON.stringify(word));
  assert.equal(levels()[2], 'word');
  fs.unlinkSync(sidecar);
  assert.equal(levels()[2], 'none');
  fs.writeFileSync(sidecar, JSON.stringify(line));
  assert.equal(levels()[2], 'line');
  spy.mock.restore();
  assert.equal(repeatReads, 0, 'unchanged sidecars need no repeat read/parse');
});

test('本機暫存的歌詞徽章跟隨補寫、覆寫、淘汰與重新載入', () => {
  const dir = freshDir('lyric-label-mutations');
  const cache = createPlayerCache({ dir });
  const id = 'statuslyric';
  const filename = id + '.mp3';
  const line = { lyrics: LRC, lyricsType: 'lrc' };
  const word = { lyrics: LRC, lyricsType: 'krc' };
  fs.writeFileSync(path.join(dir, filename), Buffer.alloc(64));
  cache.add(id, { filename, ...line });
  assert.equal(cache.readLyricLevel(id), 'line');
  assert.equal(cache.readLyricLevel(id), 'line');
  cache.applyDetails(id, word);
  assert.equal(cache.readLyricLevel(id), 'word');
  cache.writeLyrics(id, {});
  assert.equal(cache.readLyricLevel(id), 'none');
  cache.load();
  assert.equal(cache.readLyricLevel(id), 'none');
  cache.writeLyrics(id, line);
  assert.equal(cache.readLyricLevel(id), 'line');
  cache.remove(id);
  assert.equal(cache.readLyricLevel(id), 'none');
  fs.writeFileSync(path.join(dir, filename), Buffer.alloc(64));
  cache.add(id, { filename, ...word });
  assert.equal(cache.readLyricLevel(id), 'word');
});

test('我的歌單：本機 API 忽略被較新刷新取代或連結已移除的舊回覆', { timeout: 10000 }, async (t) => {
  const express = require('express');
  const { once } = require('node:events');
  const playerModule = require('../server/services/player-mode');
  const audio = fakeAudioProcessor();
  const details = (title, id) => ({ title, entries: [{ title, id }] });
  const requests = [];
  let onRead;
  audio.getPlaylistDetails = () => new Promise((resolve, reject) => {
    requests.push({ resolve, reject });
    onRead?.();
  });
  const { player, dataDir, io } = makePlayer({ audio });
  const url = 'https://www.youtube.com/playlist?list=PLrefreshRace';
  const adding = player.addPlaylist(url);
  requests.shift().resolve(details('原本', 'aaaaaaaa'));
  const id = (await adding).playlist.id;

  playerModule.setActive(player);
  t.after(() => playerModule.setActive(null));
  const app = express();
  app.use('/api', require('../server/routes/api/player-mode'));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    for (const request of requests.splice(0)) request.resolve({ entries: [] });
    server.closeAllConnections();
    return new Promise(done => server.close(done));
  });
  const root = 'http://127.0.0.1:' + server.address().port + '/api/player/playlists/';
  async function refresh(id) {
    const read = new Promise(resolve => { onRead = resolve; });
    const reply = fetch(root + id + '/refresh', { method: 'POST' }).then(async res => ({ status: res.status, ...await res.json() }));
    await read;
    return { reply, upstream: requests[requests.length - 1] };
  }
  const count = () => io.count(CONTROL_ROOM, 'player:state');
  const before = count();
  const first = await refresh(id);
  const second = await refresh(id);
  second.upstream.resolve(details('較新的清單', 'bbbbbbbb'));
  assert.equal((await second.reply).status, 200);
  first.upstream.resolve(details('晚到的舊清單', 'cccccccc'));
  assert.deepEqual(await first.reply, { status: 400, success: false, code: 'PLAYLIST_REFRESH_SUPERSEDED' });
  assert.equal(count() - before, 1);
  const savedItems = () => makePlayer({ audio, dataDir }).player.getPlaylist(id)?.items.map(item => item.key);
  assert.deepEqual(savedItems(), ['yt:bbbbbbbb']);

  const slow = await refresh(id);
  const empty = await refresh(id);
  empty.upstream.resolve({ entries: [] });
  assert.equal((await empty.reply).code, 'EMPTY_PLAYLIST');
  slow.upstream.reject(new Error('stale fixture failure'));
  assert.equal((await slow.reply).code, 'PLAYLIST_REFRESH_SUPERSEDED');
  assert.deepEqual(savedItems(), ['yt:bbbbbbbb']);

  const failed = await refresh(id);
  failed.upstream.reject(new Error('current fixture failure'));
  assert.equal((await failed.reply).code, 'PLAYLIST_READ_FAILED');
  const retry = await refresh(id);
  retry.upstream.resolve(details('重試成功', 'dddddddd'));
  assert.equal((await retry.reply).status, 200);
  assert.deepEqual(savedItems(), ['yt:dddddddd']);

  const whileRemoved = await refresh(id);
  assert.equal(player.removePlaylist(id).ok, true);
  const afterRemove = count();
  whileRemoved.upstream.resolve(details('已移除的清單', 'eeeeeeee'));
  assert.equal((await whileRemoved.reply).code, 'PLAYLIST_REFRESH_SUPERSEDED');
  assert.equal(count(), afterRemove);
  assert.equal(savedItems(), undefined);
});
test('只有發聲面板能啟播或回報進度；重連依原位置接續，同首單曲循環仍重頭播', async () => {
  const { player, io } = makePlayer();
  const key = 'yt:aaaaaaaa';
  function panel(id) {
    const handlers = {};
    registerPlayerModeHandlers(io, { id, clientType: 'controller', on: (name, fn) => { handlers[name] = fn; } }, { getPlayerMode: () => player });
    return (name, data) => {
      let result;
      handlers[name](data, (value) => { result = value; });
      return result;
    };
  }
  const first = panel('first');
  const second = panel('second');
  player.setMode('player');
  player.playItems([yt('aaaaaaaa')], key);
  await player.fetchToCache(key);
  assert.equal(first('player:start', { key }).ok, true);
  first('player:sync', { key, currentTime: 36, duration: 200 });
  assert.equal(second('player:start', { key }).ok, false);
  assert.equal(first('player:start', { key }).ok, false, '重送開始不能重置');
  second('player:sync', { key, currentTime: 0 });
  second('player:seek', { key, time: 0 });
  second('player:ended', { key });
  second('disconnect');
  assert.equal(player.panelState().playback.currentTime, 36);
  assert.equal(player.panelState().playback.isPlaying, true);
  assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), 1);
  first('disconnect');
  assert.equal(player.panelState().playback.isPlaying, false);
  assert.equal(player.panelState().playback.currentTime, 36);
  assert.equal(second('player:start', { key }).currentTime, 36);
  assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), 1, '同首重連不重送 OBS 開始');
  player.setRepeat('one');
  assert.equal(second('player:ended', { key }).ok, true);
  assert.equal(second('player:start', { key }).ok, true);
  assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), 2);
  assert.equal(player.panelState().playback.currentTime, 0);
});

test('靜音面板不能用 0 秒覆寫歌詞對齊，仍可手動微調及重設', async () => {
  const { player, io } = makePlayer();
  const key = 'yt:aaaaaaaa';
  player.setMode('player');
  player.playItems([yt('aaaaaaaa')], key);
  await player.fetchToCache(key);
  const send = (id, event, data) => {
    const registered = {};
    registerPlayerModeHandlers(io, { id, clientType: 'controller', on: (name, fn) => { registered[name] = fn; } }, { getPlayerMode: () => player });
    let result;
    registered[event](data, (value) => { result = value; });
    return result;
  };
  assert.equal(send('audio', 'player:start', { key }).ok, true);
  player.setOffset(key, 'set', 200);
  const count = () => io.count(READ_ONLY_ROOM, 'offset:update');
  const before = count();
  assert.equal(send('silent', 'player:offset', { key, op: 'set', value: 0 }).code, 'NOT_OUTPUT_PANEL');
  assert.equal(player.nowPayload().offsetMs, 200);
  assert.equal(count(), before);
  assert.equal(send('silent', 'player:offset', { key, op: 'adjust', value: 100 }).offsetMs, 300);
  assert.equal(send('silent', 'player:offset', { key, op: 'reset' }).offsetMs, 0);
  assert.equal(send('audio', 'player:offset', { key, op: 'set', value: -300 }).offsetMs, -300);
  assert.equal(count(), before + 3);
});

async function importBlockFixture({ action = 'playing', phase = 'late', blocked = true, hasNext = true } = {}) {
  const videoId = 'aaaaaaaaaaa', key = 'yt:' + videoId, next = 'yt:bbbbbbbbbbb';
  const ctx = fakeCtx();
  const rule = { id: 'local-test-title', enabled: true, type: 'title', value: 'forbidden corrected title',
    reason: 'Fixture title rule', expiresAt: null, moderatorExempt: false };
  ctx.playState.twitchRequestSettings.blacklist = phase === 'before-fetch' ? [] : [rule];
  const audio = fakeAudioProcessor();
  const original = audio.fetchForPlayer;
  let finish;
  const result = new Promise(resolve => { finish = resolve; });
  audio.fetchForPlayer = async (url, options) => {
    const track = await original.call(audio, url, options);
    if (track.videoId !== videoId) return track;
    if (phase === 'late') return { ...track, lateDetails: result };
    return { ...track, ...(await result) };
  };
  const f = makePlayer({ ctx, audio });
  const { player, io } = f;
  const socketId = 'fixture-output-panel';
  const events = new Map();
  registerPlayerModeHandlers(io, { id: socketId, clientType: 'controller',
    on: (name, handler) => events.set(name, handler) }, { getPlayerMode: () => player });
  const send = (name, data) => new Promise(resolve => events.get('player:' + name)(data, resolve));
  assert.equal((await send('mode:set', { mode: 'player' })).ok, true);
  // Tail tests use the recommendation branch, but fakeAudioProcessor supplies no external source.
  player.setAutoplay(!hasNext);
  assert.equal((await send('play-items', { items: hasNext ? [yt(videoId), yt('bbbbbbbbbbb')] : [yt(videoId)], startKey: key })).ok, true);
  if (hasNext) assert.equal((await player.fetchToCache(next)).ok, true);
  if (phase === 'late') {
    assert.equal((await player.fetchToCache(key)).ok, true);
    // Same service call and owner used by the Socket start command, without
    // exercising the command's unrelated usage-telemetry hook.
    assert.equal(player.start(key, socketId).ok, true);
  }
  const downloading = phase === 'during-fetch' ? player.fetchToCache(key) : null;
  if (action === 'pause') {
    assert.equal((await send('toggle', { playing: false })).ok, true);
    assert.equal(player.panelState().playback.wantPlay, false);
  } else if (action === 'leave') {
    assert.equal((await send('mode:set', { mode: 'live' })).ok, true);
  }
  const displayCount = io.count(READ_ONLY_ROOM, 'play:track');
  if (phase === 'before-fetch') {
    ctx.playState.twitchRequestSettings.blacklist = [{ ...rule, type: 'video', value: videoId }];
    assert.equal((await player.fetchToCache(key)).code, 'PLAYER_BLOCKED');
    assert.ok(!audio.calls.fetch.includes(videoId));
  } else {
    finish({ title: blocked ? 'Forbidden corrected title' : 'Allowed corrected title', artist: 'Fixture artist' });
    if (downloading) await downloading;
    await new Promise(setImmediate);
  }
  return { ...f, send, key, next, socketId, displayCount };
}

test('late import blacklist result advances indexing but cannot autoplay after pause or while outside Player Mode', async () => {
  for (const action of ['pause', 'leave']) {
    const f = await importBlockFixture({ action });
    const { player, io, send, next, socketId, displayCount } = f;
    const paused = player.panelState();
    assert.equal(paused.queue.currentKey, next);
    assert.equal(paused.queue.items.find(item => item.key === f.key).status, 'blocked');
    assert.equal(paused.playback.wantPlay, false);
    assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), displayCount);
    if (action === 'leave') assert.equal((await send('mode:set', { mode: 'player' })).ok, true);
    assert.equal(player.panelState().playback.wantPlay, false);
    assert.equal(player.start(next, socketId).code, 'STALE');
    assert.equal((await send('toggle', { playing: true })).ok, true);
    assert.equal(player.start(next, socketId).ok, true, 'explicit resume starts the ready successor');
    assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), displayCount + 1);
  }
});

test('blacklist discovered when the import begins or finishes keeps a manual pause', async () => {
  for (const phase of ['before-fetch', 'during-fetch']) {
    const { player, io, key, next, displayCount } = await importBlockFixture({ action: 'pause', phase });
    assert.equal(player.panelState().queue.currentKey, next);
    assert.equal(player.panelState().queue.items.find(item => item.key === key).status, 'blocked');
    assert.equal(player.panelState().playback.wantPlay, false);
    assert.equal(io.count(READ_ONLY_ROOM, 'play:track'), displayCount);
  }
});

test('import blacklist transition still follows active play and leaves non-matching corrections alone', async () => {
  const playing = await importBlockFixture();
  assert.equal(playing.player.panelState().queue.currentKey, playing.next);
  assert.equal(playing.player.panelState().playback.wantPlay, true);
  assert.equal(playing.player.start(playing.next, playing.socketId).ok, true);
  const allowed = await importBlockFixture({ action: 'pause', blocked: false });
  assert.equal(allowed.player.panelState().queue.currentKey, allowed.key);
  assert.equal(allowed.player.panelState().playback.wantPlay, false);
  assert.notEqual(allowed.player.panelState().queue.items.find(item => item.key === allowed.key).status, 'blocked');
  const tail = await importBlockFixture({ action: 'pause', hasNext: false });
  assert.equal(tail.player.panelState().queue.currentKey, null);
  assert.equal(tail.player.panelState().playback.wantPlay, false);
  assert.equal(tail.player._pendingAutoContinue(), null, 'do not let the tail recommendation recreate play intent');
});

function playerShutdownFixture() {
  const fileDir = freshDir('player-quit');
  const first = 'lib:synthetic-a', current = 'lib:synthetic-b', added = 'lib:synthetic-c';
  const make = () => createPlayerMode({
    dataDir: fileDir, ctx: fakeCtx(), io: fakeIo(), libraryStore: fakeLibraryStore(),
    getAudioProcessor: () => assert.fail('shutdown must not use a provider'),
  });
  const player = make();
  player.setMode('player');
  player.enqueue({ key: first });
  player.enqueue({ key: current });
  player._queue.jumpTo(current);
  assert.equal(player.saveNow(), true);
  return { player, make, file: path.join(fileDir, 'player-mode.json'), first, current, added };
}

function startPlayerShutdown(player, end = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../server/index.js'), 'utf8');
  const start = source.indexOf('let shutdownPromise = null;');
  const stop = source.indexOf("\napp.set('gracefulShutdown'", start);
  assert.ok(start >= 0 && stop > start);
  const events = [], warnings = [], timers = new Map();
  const modules = {
    './services/session-marker': { markClean: () => events.push('markClean') },
    './services/ai-separation-bundle': { cancelBundle() {} },
    './services/ai-runtime-provider': { stopInstallSteps() {} },
    './services/audio-processor': { shutdownImports: async () => {} },
    './services/credential-vault': { getCredentialVault: () => ({ flush: async () => {} }) },
    './services/practice-card-shows': { getCardShows: () => null },
  };
  for (const name of ['state-store', 'library-store', 'saved-playlists', 'bgm-playlist', 'song-notes']) {
    modules['./services/' + name] = { saveNow: () => events.push(name) };
  }
  const close = kind => cb => { events.push(kind); if (end[kind]) end[kind](cb); else cb(); };
  const value = require('node:vm').runInNewContext(source.slice(start, stop) + '\ngracefulShutdown;', {
    socketApi: { playerMode: player },
    require(name) { assert.ok(Object.hasOwn(modules, name), name); return modules[name]; },
    songRequestRelay: { stop() {} }, practiceGuideService: { dispose() {} },
    christmasReward: { shutdown: async () => {} }, cardTwitch: { shutdown: async () => {} }, twitch: { shutdown: async () => {} },
    io: { close: close('io-close') }, server: { listening: true, close: close('server-close') },
    shutdownLogger: async () => { events.push('logger'); }, finishProtectedShutdown() {},
    log: { info() {}, warn(message) { warnings.push(message); } },
    setTimeout(callback, delay) { timers.set(delay, callback); return { delay, unref() {} }; },
    clearTimeout(timer) { timers.delete(timer.delay); },
    process: { exit: code => events.push('exit:' + code) },
  });
  return { done: value({ reason: 'parent-message' }), events, warnings, timers };
}

test('graceful Quit flushes only the latest pending Player Mode queue and repeat, after transports close', async (t) => {
  const f = playerShutdownFixture();
  const rename = fs.renameSync;
  let quitting;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === f.file) quitting?.events.push('player-save');
    return rename(from, to);
  });
  assert.equal(f.player.removeFromQueue(f.first).ok, true);
  assert.equal(f.player.enqueue({ key: f.added }).ok, true);
  assert.equal(f.player.setRepeat('all').ok, true);
  assert.deepEqual(f.make()._queue.items().map(item => item.key), [f.first, f.current]);
  quitting = startPlayerShutdown(f.player);
  await quitting.done;
  assert.deepEqual(quitting.events.filter((e) => e !== 'song-notes').slice(-5), ['io-close', 'server-close', 'player-save', 'logger', 'exit:0']);
  const reopened = f.make();
  assert.deepEqual(reopened._queue.items().map(item => item.key), [f.current, f.added]);
  assert.equal(reopened._queue.current().key, f.current);
  assert.equal(reopened._queue.repeat(), 'all');
  assert.equal(reopened.panelState().playback.wantPlay, false);
  assert.deepEqual(quitting.warnings, []);
});

test('already-saved Player Mode is not rewritten on graceful Quit', async (t) => {
  const f = playerShutdownFixture();
  const rename = fs.renameSync;
  const writes = [];
  t.mock.method(fs, 'renameSync', (from, to) => { if (to === f.file) writes.push(to); return rename(from, to); });
  await startPlayerShutdown(f.player).done;
  assert.deepEqual(writes, []);
  f.player.setRepeat('all');
  await new Promise(resolve => setTimeout(resolve, 410)); // The usual debounce, not a shutdown save.
  assert.deepEqual(writes, [f.file]);
  await startPlayerShutdown(f.player).done;
  assert.deepEqual(writes, [f.file]);
  assert.equal(f.make()._queue.repeat(), 'all');
});

test('Player Mode final write failure reports only a fixed warning and still exits', async (t) => {
  const f = playerShutdownFixture();
  assert.equal(f.player.removeFromQueue(f.first).ok, true);
  const rename = fs.renameSync;
  let fail = true;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (fail && to === f.file) throw Object.assign(new Error('synthetic confidential path /example/private'), { code: 'EIO' });
    return rename(from, to);
  });
  const quitting = startPlayerShutdown(f.player);
  await quitting.done;
  assert.deepEqual(quitting.warnings, ['[PLAYER_MODE_SHUTDOWN_SAVE_FAILED] 播放模式最後變更未存檔']);
  assert.equal(quitting.events.at(-1), 'exit:0');
  fail = false;
  assert.deepEqual(f.make()._queue.items().map(item => item.key), [f.first, f.current]);
});

test('hard exit is still a nonblocking fallback, not another Player Mode save', async () => {
  const f = playerShutdownFixture();
  let ready;
  const waiting = new Promise(resolve => { ready = resolve; });
  const quitting = startPlayerShutdown(f.player, { 'io-close': cb => ready(cb) });
  const resume = await waiting;
  const hardExit = quitting.timers.get(8000);
  assert.equal(typeof hardExit, 'function');
  f.player.enqueue({ key: f.added });
  hardExit();
  assert.equal(quitting.events.at(-1), 'exit:0');
  assert.equal(f.make()._queue.has(f.added), false, 'forced exit itself does not write or wait');
  resume(); // Release the synthetic close; in production process.exit does not return.
  await quitting.done;
});

const registerTwitchHandlers = require('../server/routes/handlers/twitch');

// Expiry is checked against the existing local rules and synthetic clock. The
// settings handler is the same desktop entry point even when Twitch is offline.
function temporaryBlacklistPlayer({ keys = ['a', 'b', 'c'], repeat = 'off', shuffle = false, otherRule = null } = {}) {
  let time = 2000;
  const library = fakeLibraryStore(keys.map(id => ({
    id, title: id === 'b' ? 'FixtureBlocked' : 'Fixture ' + id, filename: id + '.mp3',
  })));
  library.audioExists = filename => keys.some(id => filename === id + '.mp3');
  const ctx = fakeCtx({ persistState: callback => callback?.({ ok: true }) });
  let rechecks = 0;
  ctx.playerRequests = { rejectBlockedPending() { rechecks++; } };
  const { player, io, audio } = makePlayer({ ctx, library, now: () => time, random: () => 0 });
  ctx.playerMode = player;
  const handlers = new Map();
  registerTwitchHandlers(io, { clientType: 'controller', on: (event, callback) => handlers.set(event, callback) }, ctx, {
    getTwitchService: () => null,
  });
  const applyRules = rules => {
    let ack;
    handlers.get('twitch:request-settings:update')({ ...TwitchRequestSettings.getDefaults(), blacklist: rules }, result => { ack = result; });
    assert.equal(ack?.ok, true);
  };
  const rule = { id: 'fixture', enabled: true, type: 'title', value: 'FixtureBlocked', reason: 'fixture', expiresAt: 5000, moderatorExempt: false };
  assert.equal(player.setMode('player').ok, true);
  player.setAutoplay(false);
  player.playItems(keys.map(id => ({ key: 'lib:' + id, title: id })), 'lib:a');
  player.setRepeat(repeat);
  if (shuffle) player.setShuffle(true);
  assert.equal(player.start('lib:a').ok, true);
  applyRules(otherRule ? [rule, { ...rule, ...otherRule }] : [rule]);
  return { player, io, audio, ctx, applyRules, rule, rechecks: () => rechecks, setTime(value) { time = value; } };
}

test('a local timed blacklist releases the actual next row at the deadline without changing current playback on read', () => {
  const f = temporaryBlacklistPlayer();
  try {
    const { player } = f;
    f.setTime(4999);
    assert.equal(player.panelState().queue.upNextKey, 'lib:c');
    assert.equal(player.panelState().queue.items[1].status, 'blocked');
    f.setTime(5000);
    const before = player._queue.snapshot();
    const mark = player._queue.mark('lib:b');
    const broadcasts = f.io.sent.length;
    const original = JSON.stringify(f.ctx.playState.twitchRequestSettings);
    const shows = player.panelState();
    assert.equal(shows.queue.items[1].status, 'ready');
    assert.equal(shows.queue.upNextKey, 'lib:b');
    assert.equal(player.requestSnapshot().playlist[1].title, 'b');
    assert.equal(player.panelState().queue.currentKey, 'lib:a');
    assert.equal(shows.playback.isPlaying, true);
    assert.equal(player._queue.mark('lib:b'), mark);
    assert.deepEqual(player._queue.snapshot(), before);
    assert.equal(f.io.sent.length, broadcasts);
    assert.equal(f.rechecks(), 1);
    assert.equal(JSON.stringify(f.ctx.playState.twitchRequestSettings), original);
    assert.equal(player.ended('lib:a').ok, true);
    assert.equal(player.panelState().queue.currentKey, 'lib:b');
    assert.equal(player.start('lib:b').ok, true);
    assert.equal(f.audio.calls.fetch.length, 0);
  } finally { f.player.saveNow(); }
});

test('expired marks respect manual Next, Previous, Shuffle and both playback Repeat modes', () => {
  for (const plan of ['next', 'prev', 'shuffle', 'all', 'one', 'before', 'explicit']) {
    const f = temporaryBlacklistPlayer({
      keys: plan === 'all' ? ['a', 'b'] : undefined,
      repeat: plan === 'all' || plan === 'one' ? plan : 'off', shuffle: plan === 'shuffle',
    });
    try {
      const { player } = f;
      if (plan === 'prev') player.playKey('lib:c');
      if (plan !== 'before') f.setTime(5001);
      if (plan === 'one' || plan === 'explicit') {
        assert.equal(player.playKey('lib:b').ok, true);
        assert.equal(player.start('lib:b').ok, true);
      }
      if (plan === 'one') assert.equal(player.ended('lib:b').ok, true);
      else if (plan === 'next' || plan === 'before') assert.equal(player.next().ok, true);
      else if (plan === 'prev') assert.equal(player.prev().ok, true);
      else if (plan !== 'explicit') assert.equal(player.ended('lib:a').ok, true);
      assert.equal(player.panelState().queue.currentKey, plan === 'before' ? 'lib:c' : 'lib:b', plan);
      assert.equal(f.audio.calls.fetch.length, 0);
    } finally { f.player.saveNow(); }
  }
});

test('a different active rule still blocks the row after the first one expires', () => {
  for (const otherExpiry of [5002, null]) {
    const f = temporaryBlacklistPlayer({ otherRule: { id: 'other', value: 'FixtureBlock', expiresAt: otherExpiry } });
    try {
      f.setTime(5001);
      assert.equal(f.player.panelState().queue.items[1].status, 'blocked');
      assert.equal(f.player.panelState().queue.upNextKey, 'lib:c');
      if (otherExpiry != null) f.setTime(otherExpiry);
      assert.equal(f.player.ended('lib:a').ok, true);
      assert.equal(f.player.panelState().queue.currentKey, otherExpiry == null ? 'lib:c' : 'lib:b');
    } finally { f.player.saveNow(); }
  }
});

test('an expired rule seen in a paused preview never starts playback or persists changes', () => {
  const f = temporaryBlacklistPlayer();
  try {
    const { player, io } = f;
    player.toggle(false);
    f.setTime(5001);
    const before = io.sent.length;
    const state = player.panelState();
    player.requestSnapshot();
    assert.equal(state.queue.currentKey, 'lib:a');
    assert.equal(state.queue.upNextKey, 'lib:b');
    assert.equal(state.playback.isPlaying, false);
    assert.equal(state.playback.wantPlay, false);
    assert.equal(player.autoplay(), false);
    assert.equal(io.sent.length, before);
    assert.equal(f.rechecks(), 1);
  } finally { f.player.saveNow(); }
});

test('legacy/permanent marks do not recheck, failures retain their original behavior and the public matcher shape is unchanged', () => {
  let checks = 0;
  const q = createPlayerQueue({ now: () => 5000, isStillBlacklisted: () => { checks++; return false; } });
  q.setItems(['a', 'b', 'c', 'd'].map(key => ({ key })), 'a');
  q.markBlocked('b', 'permanent');
  q.markBlocked('c', 'temporary', 5001);
  q.markFailed('d', 'failed', { count: false });
  assert.equal(q.upNext().key, 'd');
  assert.equal(checks, 0);
  assert.equal(q.mark('d').status, 'failed');

  const f = temporaryBlacklistPlayer();
  try {
    assert.deepEqual(findNeverPlayMatch(f.ctx.playState.twitchRequestSettings, { title: 'FixtureBlocked' }, 4999),
      { ruleId: 'fixture', type: 'title', reason: 'fixture' });
    assert.equal(findNeverPlayMatch(f.ctx.playState.twitchRequestSettings, { title: 'FixtureBlocked' }, 5000), null);
  } finally { f.player.saveNow(); }
});
