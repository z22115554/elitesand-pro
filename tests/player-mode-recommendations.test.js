'use strict';

// 播放模式：佇列搜尋、佇列底部的推薦歌曲、佇列播完自動接推薦。不連網：推薦來源換成假的。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// 必須在載入任何 server 模組前把資料夾指到測試暫存區。
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-recs-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });

const { createPlayerMode } = require('../server/services/player-mode');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');

let dirCounter = 0;
function freshDir(name) {
  const dir = path.join(ROOT, `${name}-${++dirCounter}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function fakeIo() {
  const sent = [];
  return {
    sent,
    emit(event, payload) { sent.push({ room: '*', event, payload }); },
    to(room) { return { emit(event, payload) { sent.push({ room, event, payload }); } }; },
  };
}

function fakeCtx(settings = TwitchRequestSettings.getDefaults()) {
  return {
    playState: { isPlaying: false, playlist: [], playbackRate: 1, twitchRequestSettings: settings },
    trackOffsets: new Map(),
    manualLyricsCache: new Map(),
    persistState() {},
    broadcastState() {},
    emitSetlist() {},
  };
}

const fakeLibrary = { getEntry: () => null, getLibrary: () => [], audioExists: () => false, deriveYouTubeVideoId: () => '' };

const entry = (id, extra = {}) => ({ id, title: `推薦 ${id}`, channel: '虛構頻道', duration: 180, ...extra });

/** 假的推薦來源：mixes[種子影片 id] = entries 陣列、Error（讀失敗）或 { promise }（測試自己決定何時回）。 */
function fakeProcessor(mixes = {}) {
  const calls = [];
  return {
    calls,
    async getPlaylistDetails(url, max, cookieArgs) {
      const parsed = new URL(url);
      const seed = parsed.searchParams.get('v');
      calls.push({ url, max, cookieArgs, seed, list: parsed.searchParams.get('list') });
      const mix = mixes[seed];
      if (!mix) throw new Error('讀不到');
      if (mix instanceof Error) throw mix;
      if (mix.promise) return mix.promise;
      return { title: 'Mix', entries: mix };
    },
  };
}

function makePlayer({ mixes = {}, ctx = fakeCtx(), dataDir = freshDir('data'), processor = fakeProcessor(mixes), mode = 'player' } = {}) {
  const io = fakeIo();
  const player = createPlayerMode({
    io, ctx, dataDir, downloadsDir: process.env.ELITESAND_DOWNLOADS_DIR,
    libraryStore: fakeLibrary,
    getAudioProcessor: () => processor,
    getLyricsEngine: () => ({ parseByType: () => [] }),
    getRomanizer: () => ({ needsRomanization: () => false }),
    saveRequestSettings: async (settings) => { ctx.playState.twitchRequestSettings = settings; },
    saveDebounceMs: 1,
    recommendDelayMs: 5,
    recommendTimeoutMs: 200,
  });
  if (mode === 'player') player.setMode('player');
  return { player, io, processor, ctx, dataDir };
}

const yt = (id) => ({ key: `yt:${id}`, title: `歌 ${id}`, channel: '虛構頻道', duration: 200 });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ids = (n, prefix) => Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(9, '0')}`);

function settingsWithRules(rules) {
  const settings = TwitchRequestSettings.getDefaults();
  settings.blacklist = rules.map((rule, i) => ({ id: `r${i}`, enabled: true, reason: '', expiresAt: null, moderatorExempt: true, ...rule }));
  return TwitchRequestSettings.validateSettings(settings).settings;
}

// ════════════════════════ 推薦清單 ════════════════════════

test('推薦歌曲：種子是佇列最後一首；去掉種子本身、佇列裡已有的、黑名單、失敗過的，最多 10 首；匿名讀、同一個種子 30 分鐘內不重抓', async () => {
  const ctx = fakeCtx(settingsWithRules([{ type: 'title', value: '禁歌' }]));
  const extra = ids(14, 'zz');
  const mixes = {
    seedAAAAAAA: [
      entry('seedAAAAAAA'),                      // 種子本身
      entry('firstBBBBBB'),                      // 已在佇列
      entry('blockCCCCCC', { title: '一首禁歌' }), // 黑名單（標題關鍵字）
      entry('failDDDDDDD'),                      // 之前失敗過
      ...extra.map((id) => entry(id)),
    ],
  };
  const { player, processor } = makePlayer({ mixes, ctx });
  player.playItems([yt('firstBBBBBB'), yt('seedAAAAAAA')], 'yt:firstBBBBBB');
  player.failed('yt:failDDDDDDD', '影片無法使用');
  await wait(40);
  assert.equal(processor.calls.length, 1, '種子換了停一下才抓，而且只抓一次');
  assert.equal(processor.calls[0].list, 'RDAMVMseedAAAAAAA');
  assert.match(processor.calls[0].url, /^https:\/\/music\.youtube\.com\/watch\?v=seedAAAAAAA&list=RDAMVMseedAAAAAAA$/);
  assert.equal(processor.calls[0].max, 25);
  assert.deepEqual(processor.calls[0].cookieArgs, [], '推薦一律匿名讀，不帶帳號');
  const recs = player.panelState().recommendations;
  assert.equal(recs.seedKey, 'yt:seedAAAAAAA');
  assert.equal(recs.loading, false);
  assert.equal(recs.error, null);
  assert.deepEqual(recs.items.map((it) => it.key), extra.slice(0, 10).map((id) => `yt:${id}`));
  assert.ok(recs.items.every((it) => it.canBlacklist && it.channel === '虛構頻道'), '帶原始頻道，按播放時黑名單照樣比得到');
  assert.equal(player.panelState().autoplay, true, '自動播放預設開著');
  // 加一首推薦進佇列：只重新過濾、不重抓
  player.enqueue({ key: `yt:${extra[0]}`, title: 'x' });
  await wait(40);
  // 種子變成剛加的那首（佇列最後一首）：要抓它的推薦
  assert.equal(processor.calls.length, 2);
  assert.equal(processor.calls[1].seed, extra[0]);
  // 換回原本的種子：30 分鐘內用記住的，不再打網路
  player.playItems([yt('firstBBBBBB'), yt('seedAAAAAAA')], 'yt:firstBBBBBB');
  await wait(40);
  assert.equal(processor.calls.length, 2, '同一個種子用記住的');
  assert.equal(player.panelState().recommendations.items.length, 10);
});

test('推薦歌曲：加入黑名單的推薦歌馬上從清單消失；讀失敗只記一個錯誤，不丟例外', async () => {
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE'), entry('recFFFFFFFF')], seedBBBBBBB: new Error('網路斷了') };
  const { player } = makePlayer({ mixes });
  player.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  await player._loadRecommendations('seedAAAAAAA');
  assert.equal((await player.addToBlacklist('yt:recEEEEEEEE')).ok, true);
  assert.deepEqual(player.panelState().recommendations.items.map((it) => it.key), ['yt:recFFFFFFFF']);
  player.playItems([yt('seedBBBBBBB')], 'yt:seedBBBBBBB');
  await wait(40);
  const recs = player.panelState().recommendations;
  assert.equal(recs.loading, false);
  assert.equal(recs.error, 'FETCH_FAILED');
  assert.deepEqual(recs.items, []);
});

test('推薦歌曲：直播模式絕不打網路（加歌、播完都一樣）', async () => {
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE')] };
  const { player, processor } = makePlayer({ mixes, mode: 'live' });
  player.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  player.enqueue(yt('otherCCCCCC'));
  player.ended('yt:otherCCCCCC');
  player.playKey('yt:otherCCCCCC');
  assert.equal(player.ended('yt:otherCCCCCC').ok, false);
  await wait(40);
  assert.equal(processor.calls.length, 0);
  assert.equal(player.panelState().recommendations.loading, false);
  // 切到播放模式才開始抓
  player.setMode('player');
  await wait(40);
  assert.equal(processor.calls.length, 1);
});

test('推薦歌曲：重開程式時還在播放模式，面板一連上（player:get）就抓；直播模式的 player:get 不抓', async () => {
  const registerPlayerModeHandlers = require('../server/routes/handlers/player-mode');
  const getVia = (player) => {
    const handlers = new Map();
    registerPlayerModeHandlers(fakeIo(), { clientType: 'controller', on: (event, fn) => handlers.set(event, fn), use() {} }, { getPlayerMode: () => player });
    let reply = null;
    handlers.get('player:get')((value) => { reply = value; });
    return reply;
  };
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE')] };
  const dataDir = freshDir('data');
  const { player } = makePlayer({ mixes, dataDir, processor: fakeProcessor({}) });
  player.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  player.saveNow();
  const processor = fakeProcessor(mixes);
  const { player: reopened } = makePlayer({ mixes, dataDir, processor, mode: 'keep' });
  assert.equal(reopened.mode(), 'player');
  assert.equal(processor.calls.length, 0, '開程式時不抓（面板還沒開）');
  assert.equal(getVia(reopened).state.recommendations.loading, true);
  await wait(40);
  assert.equal(processor.calls.length, 1);
  assert.deepEqual(reopened.panelState().recommendations.items.map((it) => it.key), ['yt:recEEEEEEEE']);
  assert.equal(reopened.panelState().recommendations.loading, false);

  const liveProcessor = fakeProcessor(mixes);
  const { player: live } = makePlayer({ mixes, processor: liveProcessor, mode: 'live' });
  live.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  assert.equal(getVia(live).state.recommendations.loading, false);
  await wait(40);
  assert.equal(liveProcessor.calls.length, 0);
});

// ════════════════════════ 播完自動接推薦 ════════════════════════

test('自動播放：佇列自然播完 → 第一首推薦加到佇列最後並開始播（記住的推薦馬上接）', async () => {
  const mixes = { seedAAAAAAA: [entry('seedAAAAAAA'), entry('recEEEEEEEE'), entry('recFFFFFFFF')] };
  const { player, io } = makePlayer({ mixes });
  player.playItems([yt('firstBBBBBB'), yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  await player._loadRecommendations('seedAAAAAAA');
  const result = player.ended('yt:seedAAAAAAA');
  assert.equal(result.ok, true);
  assert.equal(result.recommended, true);
  assert.equal(player._queue.current().key, 'yt:recEEEEEEEE');
  assert.deepEqual(player._queue.items().map((it) => it.key), ['yt:firstBBBBBB', 'yt:seedAAAAAAA', 'yt:recEEEEEEEE']);
  assert.equal(player.panelState().playback.wantPlay, true, '接上的歌會自動開始（下載好就播）');
  assert.equal(player._queue.items()[2].channel, '虛構頻道', '用推薦清單的完整資料');
  assert.ok(io.sent.some((m) => m.event === 'player:now' && m.payload?.key === 'yt:recEEEEEEEE'));
});

test('自動播放：還沒抓過推薦 → 先停在最後一首（OBS 清掉歌詞），抓到再接；手動按下一首也一樣接推薦', async () => {
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE')], recEEEEEEEE: [entry('recGGGGGGGG')] };
  const { player, processor } = makePlayer({ mixes });
  player.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  const result = player.ended('yt:seedAAAAAAA');
  assert.deepEqual(result, { ok: true, pending: true });
  assert.equal(player.panelState().playback.wantPlay, false, '等推薦時先停');
  await player._pendingAutoContinue();
  assert.equal(processor.calls.length, 1);
  assert.equal(player._queue.current().key, 'yt:recEEEEEEEE');
  // 手動按下一首（佇列最後一首、開著自動播放）：接下一首推薦
  await player._loadRecommendations('recEEEEEEEE');
  assert.equal(player.next({ auto: false }).recommended, true);
  assert.equal(player._queue.current().key, 'yt:recGGGGGGGG');
});

test('自動播放關掉：播完照原本停下，不抓推薦；開關存檔，重開還在', async () => {
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE')] };
  const dataDir = freshDir('data');
  const { player, processor } = makePlayer({ mixes, dataDir });
  assert.equal(player.setAutoplay(false).autoplay, false);
  player.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  const result = player.ended('yt:seedAAAAAAA');
  assert.equal(result.code, 'END');
  assert.equal(player._queue.current(), null, '停下來');
  assert.deepEqual(player._queue.items().map((it) => it.key), ['yt:seedAAAAAAA'], '沒有加歌');
  assert.equal(player.next({ auto: false }).ok, true, '停下後按下一首照舊從頭開始');
  player.saveNow();
  const { player: reopened } = makePlayer({ mixes, dataDir, processor });
  assert.equal(reopened.panelState().autoplay, false);
  assert.equal(reopened.setAutoplay(true).autoplay, true);
});

test('自動播放：循環全部／單曲循環照原本的規則，不接推薦', async () => {
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE')] };
  const { player } = makePlayer({ mixes });
  player.playItems([yt('firstBBBBBB'), yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  await player._loadRecommendations('seedAAAAAAA');
  player.setRepeat('all');
  player.ended('yt:seedAAAAAAA');
  assert.equal(player._queue.current().key, 'yt:firstBBBBBB', '循環全部回到第一首');
  player.setRepeat('one');
  player.ended('yt:firstBBBBBB');
  assert.equal(player._queue.current().key, 'yt:firstBBBBBB', '單曲循環重播同一首');
  assert.equal(player._queue.size(), 2, '沒有加推薦的歌');
});

test('自動播放：等推薦期間使用者換了歌（或加了歌）→ 放棄自動接，照使用者的操作', async () => {
  let release;
  const mixes = { seedAAAAAAA: { promise: new Promise((resolve) => { release = resolve; }) } };
  const { player } = makePlayer({ mixes });
  player.playItems([yt('firstBBBBBB'), yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  assert.equal(player.ended('yt:seedAAAAAAA').pending, true);
  const pending = player._pendingAutoContinue();
  player.playKey('yt:firstBBBBBB'); // 使用者自己點了一首
  release({ title: 'Mix', entries: [entry('recEEEEEEEE')] });
  await pending;
  assert.equal(player._queue.current().key, 'yt:firstBBBBBB');
  assert.equal(player._queue.has('yt:recEEEEEEEE'), false, '沒有偷偷加歌');

  // 加歌也算動過
  let release2;
  const mixes2 = { seedCCCCCCC: { promise: new Promise((resolve) => { release2 = resolve; }) } };
  const { player: other } = makePlayer({ mixes: mixes2 });
  other.playItems([yt('seedCCCCCCC')], 'yt:seedCCCCCCC');
  other.ended('yt:seedCCCCCCC');
  const pending2 = other._pendingAutoContinue();
  other.enqueue(yt('addedDDDDDD'));
  release2({ title: 'Mix', entries: [entry('recFFFFFFFF')] });
  await pending2;
  assert.equal(other._queue.has('yt:recFFFFFFFF'), false);
  assert.equal(other._queue.current().key, 'yt:seedCCCCCCC', '停在原地，等使用者');
});

test('手動按下一首等推薦時，拖回原曲會取消切歌，正常進度同步則不會', async () => {
  for (const seek of [true, false]) {
    let release;
    const mixes = { seedAAAAAAA: { promise: new Promise(resolve => { release = resolve; }) } };
    const { player, dataDir } = makePlayer({ mixes });
    const id = 'seedAAAAAAA';
    const key = 'yt:' + id;
    const filename = id + '.mp3';
    fs.writeFileSync(path.join(dataDir, 'player-cache', filename), Buffer.alloc(40, 1));
    player._cache.add(id, { filename, title: id });
    player.playItems([yt(id)], key);
    assert.ok(player.start(key).ok);
    assert.equal(player.next().pending, true);
    const pending = player._pendingAutoContinue();
    if (seek) player.seek(key, 15);
    player.sync(key, { currentTime: 15, duration: 100 });
    release({ title: 'Mix', entries: [entry('recEEEEEEEE')] });
    await pending;
    assert.equal(player._queue.current().key, seek ? key : 'yt:recEEEEEEEE');
  }
});

test('自動播放：推薦抓不到（失敗、逾時、全被濾掉）→ 照原本停下', async () => {
  const { player } = makePlayer({ mixes: { seedAAAAAAA: new Error('網路斷了') } });
  player.playItems([yt('seedAAAAAAA')], 'yt:seedAAAAAAA');
  assert.equal(player.ended('yt:seedAAAAAAA').pending, true);
  await player._pendingAutoContinue();
  assert.equal(player._queue.current(), null);
  assert.equal(player._queue.size(), 1);

  const { player: slow } = makePlayer({ mixes: { seedBBBBBBB: { promise: new Promise(() => {}) } } });
  slow.playItems([yt('seedBBBBBBB')], 'yt:seedBBBBBBB');
  slow.ended('yt:seedBBBBBBB');
  // 逾時計時器設成不擋程式結束（unref）；推薦又永遠不回來時，事件迴圈會先空掉、測試框架提早判失敗。等待期間自己撐著。
  const keepAlive = setInterval(() => {}, 50);
  try { await slow._pendingAutoContinue(); } finally { clearInterval(keepAlive); }
  assert.equal(slow._queue.current(), null, '逾時就停');

  const { player: filtered } = makePlayer({ mixes: { seedCCCCCCC: [entry('seedCCCCCCC')] } });
  filtered.playItems([yt('seedCCCCCCC')], 'yt:seedCCCCCCC');
  await filtered._loadRecommendations('seedCCCCCCC');
  assert.equal(filtered.ended('yt:seedCCCCCCC').code, 'END');
  assert.equal(filtered._queue.current(), null);
});

test('自動播放：隨機播放時接上的推薦播完，再接下一首推薦（不會跳回佇列前面）', async () => {
  const mixes = { seedAAAAAAA: [entry('recEEEEEEEE')], recEEEEEEEE: [entry('recGGGGGGGG')] };
  const { player } = makePlayer({ mixes });
  player.playItems([yt('firstBBBBBB'), yt('otherCCCCCC'), yt('seedAAAAAAA')], 'yt:firstBBBBBB');
  player.setShuffle(true);
  await player._loadRecommendations('seedAAAAAAA');
  await player._loadRecommendations('recEEEEEEEE');
  // 照打亂後的順序一首一首播完；三首都播過才接推薦
  const played = new Set();
  let result = null;
  for (let i = 0; i < 5; i++) {
    const key = player._queue.current().key;
    played.add(key);
    result = player.ended(key);
    if (result.recommended) break;
  }
  assert.equal(result.recommended, true);
  assert.equal(played.size, 3, '佇列裡每首都播過才接推薦');
  assert.equal(player._queue.current().key, 'yt:recEEEEEEEE');
  player.ended('yt:recEEEEEEEE');
  assert.equal(player._queue.current().key, 'yt:recGGGGGGGG');
});

test('socket：player:autoplay 跟其他播放模式操作一樣只給桌面面板', () => {
  const registerPlayerModeHandlers = require('../server/routes/handlers/player-mode');
  const { player } = makePlayer();
  const handlers = new Map();
  const socket = { clientType: 'controller', on: (event, fn) => handlers.set(event, fn), use() {} };
  registerPlayerModeHandlers(fakeIo(), socket, { getPlayerMode: () => player });
  let reply = null;
  handlers.get('player:autoplay')({ value: false }, (value) => { reply = value; });
  assert.deepEqual(reply, { ok: true, autoplay: false });
  assert.equal(player.panelState().autoplay, false);
  const remote = new Map();
  registerPlayerModeHandlers(fakeIo(), { clientType: 'remote', on: (event, fn) => remote.set(event, fn), use() {} }, { getPlayerMode: () => player });
  assert.equal(remote.has('player:autoplay'), false, '手機遙控不能改');
});

// ════════════════════════ 面板（靜態） ════════════════════════

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('面板：佇列搜尋框、推薦歌曲區塊、自動播放開關都在；篩選後保留原本的佇列號碼', () => {
  const html = read('public/index.html');
  const screen = html.slice(html.indexOf('id="player-mode-screen"'), html.indexOf('<!-- /player-mode-screen -->'));
  assert.match(screen, /id="pm-queue-filter-input"[^>]*data-i18n-placeholder="playerMode\.queueFilter\.placeholder"/);
  assert.match(screen, /id="pm-queue-filter-clear"/);
  assert.match(screen, /<section id="pm-recs"[^>]*hidden/);
  assert.match(screen, /id="pm-autoplay"[^>]*role="switch"[^>]*aria-checked=/);
  assert.match(screen, /data-i18n="playerMode\.recs\.title">推薦歌曲</);
  assert.match(screen, /data-i18n="playerMode\.recs\.hint">依佇列最後一首推薦</);
  const panel = read('public/js/player-mode.js');
  // 篩選時每一列帶著原本的位置，不重新編號
  assert.match(panel, /let rows = all\.map\(\(item, index\) => \(\{ item, index \}\)\)/);
  assert.match(panel, /rows\.forEach\(\(\{ item, index \}\) => els\.list\.append\(renderRow\(item, index,/);
  // 簡繁：兩邊都用同一個 fold 比
  assert.match(panel, /lyricS2T/);
  assert.match(panel, /conv\.fold\(/);
  // 比對歌名、歌手、點歌人
  assert.match(panel, /\[item\.title, item\.artist, item\.requestedBy\?\.name\]/);
  // Esc 清字；離開佇列就清掉
  assert.match(panel, /event\.key !== 'Escape'[\s\S]{0,160}clearQueueFilter\(\)/);
  assert.match(panel, /if \(view\.kind !== 'queue' && queueFilter\) clearQueueFilter/);
  // 推薦列：點了＝立刻播放，有「加到佇列最後」
  assert.match(panel, /fromRec \? send\('player:play-now', \{ item \}\)/);
  assert.match(panel, /\(fromRec \|\| view\.kind !== 'queue'\) && info\.status !== 'blocked'/);
  assert.match(panel, /send\('player:autoplay', \{ value \}\)/);
  assert.ok(!screen.slice(0, screen.indexOf('</section>')).includes('data-new-feature'));
});

test('面板：新的字串五語都有；佇列搜尋與推薦寫進更新說明', () => {
  const i18n = require('../public/js/i18n.js');
  const keys = ['playerMode.queueFilter.placeholder', 'playerMode.queueFilter.clear', 'playerMode.queueFilter.empty', 'playerMode.queueFilter.count',
    'playerMode.recs.title', 'playerMode.recs.hint', 'playerMode.recs.autoplay', 'playerMode.recs.autoplayHint', 'playerMode.recs.loading', 'playerMode.recs.empty'];
  for (const locale of i18n.LOCALES) for (const key of keys) assert.ok(i18n.catalogs[locale][key], `${locale} 缺少 ${key}`);
  // 發版後說明會從 UNRELEASED 搬進 RELEASES，兩邊都找
  const notes = require('../public/js/whats-new-data.js');
  const item = [...notes.UNRELEASED, ...notes.RELEASES.flatMap((release) => release.items)].find((entry) => entry.feature === 'player-mode');
  assert.match(item.desc[0], /佇列底部會列出推薦歌曲/);
  assert.match(item.desc[1], /recommended songs/);
});

test.after(() => { try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ } });
