'use strict';

// 播放模式的觀眾點歌（Phase 2 B）：用真的 TwitchService 與真的播放模式服務，Twitch API、聊天室回覆、
// 影片資料讀取在模組邊界換成假的。不連網。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-requests-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });

// twitch-service 會載入 audio-processor（真的那支會找 yt-dlp）：換成空殼。
const audioPath = require.resolve('../server/services/audio-processor');
require.cache[audioPath] = { id: audioPath, filename: audioPath, loaded: true, exports: {} };
const { TwitchService } = require('../server/services/twitch-service');
delete require.cache[audioPath];

const { createPlayerMode } = require('../server/services/player-mode');
const { createPlayerRequests } = require('../server/services/player-mode-requests');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');

const services = [];
test.after(() => {
  for (const service of services) service.stop();
  fs.rmSync(ROOT, { recursive: true, force: true });
});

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
    sockets: { sockets: new Map() },
  };
}

const fakeLibrary = {
  getEntry: () => null, getLibrary: () => [], getLibrarySummary: () => [], audioExists: () => false,
  findByIdentity: () => null, rememberImport() {}, deriveYouTubeVideoId: () => '',
};

const VIDEOS = {
  live0000001: { title: '直播那邊的歌', author: '頻道甲' },
  aaaaaaaaaa1: { title: '海邊的歌', author: '虛構頻道' },
  bbbbbbbbbb2: { title: '山上的歌', author: '虛構頻道' },
  ccccccccccc: { title: '城市的歌', author: '虛構頻道' },
  xxxxxxxxxx1: { title: '點歌一', author: '觀眾頻道' },
  yyyyyyyyyy2: { title: '點歌二', author: '觀眾頻道' },
  zzzzzzzzzz3: { title: '點歌三', author: '觀眾頻道' },
  strike00001: { title: '會被檢舉的虛構歌 (Official)', author: '虛構唱片' },
  chanblock01: { title: '普通的歌', author: '被擋的頻道' },
};

/** 一整套：直播狀態（ctx）、播放模式、點歌分流、TwitchService（Twitch API 與回覆都是假的）。 */
function setup({ settings = {}, requestMode = 'review' } = {}) {
  const io = fakeIo();
  const ctx = {
    playState: {
      isPlaying: false,
      playbackRate: 1,
      currentTrack: { id: 'live0000001', title: '直播那邊的歌', artist: '歌手甲' },
      playlist: [{ id: 'live0000001', entryId: 'e1', title: '直播那邊的歌' }, { id: 'live0000002', entryId: 'e2', title: '直播第二首' }],
      twitchRequestSettings: TwitchRequestSettings.normalizeSettings({ ...TwitchRequestSettings.getDefaults(), ...settings }),
    },
    session: { active: true, startedAt: 1000, songs: [{ id: 'live0000001', title: '直播那邊的歌' }] },
    trackOffsets: new Map(),
    manualLyricsCache: new Map(),
    persistState() {},
    broadcastState() {},
    emitSetlist() {},
  };
  const dataDir = freshDir('data');
  let twitch = null;
  const player = createPlayerMode({
    io, ctx, dataDir, downloadsDir: process.env.ELITESAND_DOWNLOADS_DIR,
    libraryStore: fakeLibrary,
    getAudioProcessor: () => ({ resolveTrackIdentity: ({ title }) => ({ title, artist: '' }) }),
    getLyricsEngine: () => ({ parseByType: () => [] }),
    getRomanizer: () => ({ needsRomanization: () => false }),
    saveRequestSettings: async (nextSettings) => {
      ctx.playState.twitchRequestSettings = nextSettings;
      if (twitch) twitch.setRequestSettings(nextSettings);
      player.recheckBlacklist();
    },
    saveDebounceMs: 1,
  });
  const panelEvents = [];
  const requests = createPlayerRequests({
    getPlayerMode: () => player,
    getTwitchService: () => twitch,
    emitToControl: (event, payload) => panelEvents.push({ event, payload }),
  });
  ctx.playerRequests = requests;
  const liveDispatched = [];
  const panelActions = [];
  let saved = [];
  twitch = new TwitchService({
    config: {},
    pendingStore: { load: () => structuredClone(saved), save: (value) => { saved = structuredClone(value); return true; } },
    refundStore: { load: () => [], save: () => true },
    sessionStore: { load: () => null, save: () => true },
    historyStore: { load: () => [], save: () => true },
    authStore: { load: () => ({ userId: 'broadcaster', accessToken: 'fake-token' }) },
    onSongRequest: (request) => { liveDispatched.push(request); return true; },
    onPanelAction: (action) => { panelActions.push(action); return 'socket-1'; },
    onPendingRequestsChanged: () => requests.broadcast(),
    onHistoryChanged: () => {},
    getPlaybackSnapshot: () => ({ playlist: ctx.playState.playlist, currentTrack: ctx.playState.currentTrack, session: ctx.session }),
  });
  services.push(twitch);
  twitch.setRequestSettings(ctx.playState.twitchRequestSettings);
  twitch.setRequestRouter(() => requests.route());
  const replies = [];
  const redemptions = [];
  twitch.sendConfiguredReply = async (_event, key, values = {}) => { replies.push({ key, values }); return { sent: true }; };
  twitch.updateRewardRedemptionStatus = async (redemption, status) => { redemptions.push({ id: redemption.id, status }); return { status, confirmed: true }; };
  twitch.requireRedemptionAuthorization = async () => {};
  twitch.fetchYouTubeMetadata = async (url) => {
    const id = new URL(url).searchParams.get('v') || url.split('/').pop();
    const video = VIDEOS[id] || { title: `歌 ${id}`, author: '虛構頻道' };
    return { title: video.title, author: video.author, channelId: '', thumbnail: '', duration: 200, metadataAvailable: true, assessment: null };
  };
  if (requestMode) player.setRequestMode(requestMode);
  return { io, ctx, dataDir, player, requests, twitch, replies, redemptions, liveDispatched, panelActions, panelEvents, saved: () => saved };
}

let messageCounter = 0;
function chat(f, videoId, { user = 'viewer1', moderator = false } = {}) {
  const event = {
    chatter_user_id: user, chatter_user_login: user, chatter_user_name: user,
    message_id: `msg-${++messageCounter}`, badges: moderator ? [{ set_id: 'moderator' }] : [],
  };
  return f.twitch.handleSongRequestInput({ event, requestId: event.message_id, url: `https://www.youtube.com/watch?v=${videoId}`, command: '!點歌', source: 'chat' });
}
function points(f, videoId, { user = 'viewer2' } = {}) {
  const id = `red-${++messageCounter}`;
  const event = { chatter_user_id: user, chatter_user_login: user, chatter_user_name: user, message_id: '' };
  return f.twitch.handleSongRequestInput({
    event, requestId: `reward:${id}`, url: `https://youtu.be/${videoId}`, command: '點歌', source: 'channel-points',
    redemption: { id, rewardId: 'reward-1', cost: 300 },
  });
}

function liveSnapshot(f) {
  return JSON.stringify({ playState: f.ctx.playState.playlist, current: f.ctx.playState.currentTrack, session: f.ctx.session, inbox: f.twitch.getPendingRequests() });
}

function queueKeys(f) { return f.player.panelState().queue.items.map((item) => item.key); }
function startQueue(f, ids) {
  f.player.playItems(ids.map((id) => ({ key: `yt:${id}`, title: VIDEOS[id].title, channel: VIDEOS[id].author })), `yt:${ids[0]}`);
}
function blacklist(f, rules) {
  const next = TwitchRequestSettings.normalizeSettings({ ...f.ctx.playState.twitchRequestSettings, blacklist: rules });
  f.ctx.playState.twitchRequestSettings = next;
  f.twitch.setRequestSettings(next);
}
const rule = (id, type, value, extra = {}) => ({ id, enabled: true, type, value, reason: `測試規則 ${id}`, expiresAt: null, moderatorExempt: false, ...extra });

// ════════════════════════ 分流 ════════════════════════

test('分流：直播模式照舊送直播待確認區；播放模式改進播放模式的待確認區，直播面板收不到、直播待確認區看不到', async () => {
  const f = setup();
  assert.equal(await chat(f, 'aaaaaaaaaa1'), true);
  assert.equal(f.liveDispatched.length, 1, '直播模式：送到直播面板');
  assert.equal(f.twitch.getPendingRequests().length, 1);
  assert.equal(f.twitch.getPlayerPendingRequests().length, 0);

  f.player.setMode('player');
  assert.equal(await chat(f, 'bbbbbbbbbb2', { user: 'viewer9' }), true);
  assert.equal(f.liveDispatched.length, 1, '播放模式：不送直播面板');
  assert.deepEqual(f.twitch.getPendingRequests().map((r) => r.videoId), ['aaaaaaaaaa1'], '直播待確認區只有原本那筆');
  assert.deepEqual(f.twitch.getPlayerPendingRequests().map((r) => r.videoId), ['bbbbbbbbbb2']);
  assert.deepEqual(f.replies.map((r) => r.key), ['received', 'received'], '我來決定：照樣回「收到」');
  const listed = f.requests.list()[0];
  assert.equal(listed.requester, 'viewer9');
  assert.equal(listed.source, 'chat');
  assert.ok(f.panelEvents.some((e) => e.event === 'player:requests' && e.payload.items.length === 1));
  // 存檔讀回：還是播放模式那一區
  assert.equal(f.saved().find((r) => r.videoId === 'bbbbbbbbbb2').lane, 'player');
  assert.equal(f.saved().find((r) => r.videoId === 'aaaaaaaaaa1').lane, undefined);
});

test('直播待確認區在播放模式來回一趟完全不動；播放模式的點歌、接受、拒絕都不碰直播清單／已唱／session', async () => {
  const f = setup();
  await chat(f, 'aaaaaaaaaa1', { user: 'liveviewer' });
  await points(f, 'ccccccccccc', { user: 'livepoints' });
  const before = liveSnapshot(f);
  const liveRequestsBefore = JSON.stringify(f.twitch.getPendingRequests());

  f.player.setMode('player');
  startQueue(f, ['bbbbbbbbbb2']);
  await chat(f, 'xxxxxxxxxx1', { user: 'p1' });
  await points(f, 'yyyyyyyyyy2', { user: 'p2' });
  await chat(f, 'zzzzzzzzzz3', { user: 'p3' });
  const [a, b, c] = f.requests.list();
  assert.equal((await f.requests.place(a.requestId, 'next')).ok, true);
  assert.equal((await f.requests.place(b.requestId, 'end')).ok, true);
  assert.equal((await f.requests.reject(c.requestId)).ok, true);
  assert.equal(JSON.stringify(f.twitch.getPendingRequests()), liveRequestsBefore, '播放模式中直播待確認區一筆都沒動');
  f.player.setMode('live');

  assert.equal(liveSnapshot(f), before, '切回直播：清單／目前歌曲／已唱／待確認區逐字相同');
  assert.equal(f.liveDispatched.length, 2, '播放模式期間沒有任何點歌送到直播面板');
  assert.equal(f.redemptions.filter((r) => r.status !== 'FULFILLED' && r.status !== 'CANCELED').length, 0);
  // 直播那兩筆沒有被結算
  assert.deepEqual(f.redemptions.map((r) => r.status), ['FULFILLED']);
});

// ════════════════════════ 直接插歌 ════════════════════════

test('直接插歌：插在目前這首後面、照點歌順序；不先回「收到」，結算回覆跟直播「加到下一首」一樣；點數標成完成', async () => {
  const f = setup({ requestMode: 'auto' });
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'ccccccccccc']);
  await chat(f, 'xxxxxxxxxx1', { user: 'u1' });
  await points(f, 'yyyyyyyyyy2', { user: 'u2' });
  await chat(f, 'zzzzzzzzzz3', { user: 'u3' });
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:xxxxxxxxxx1', 'yt:yyyyyyyyyy2', 'yt:zzzzzzzzzz3', 'yt:bbbbbbbbbb2', 'yt:ccccccccccc']);
  assert.deepEqual(f.replies.map((r) => r.key), ['importSuccess', 'rewardFulfilled', 'importSuccess']);
  assert.equal(f.replies[0].values.position, '下一首');
  assert.deepEqual(f.replies.map((r) => r.values.queue), [1, 2, 3], '回覆裡的位置照點歌順序');
  assert.deepEqual(f.redemptions, [{ id: f.redemptions[0].id, status: 'FULFILLED' }]);
  assert.equal(f.twitch.getPlayerPendingRequests().length, 0, '放進去就結案');
  const rows = f.player.panelState().queue.items;
  assert.deepEqual(rows[1].requestedBy, { name: 'u1', source: 'chat' });
  assert.deepEqual(rows[2].requestedBy, { name: 'u2', source: 'channel-points' });
  assert.equal(rows[0].requestedBy, undefined);
  const notices = f.panelEvents.filter((e) => e.event === 'player:request:notice').map((e) => e.payload.kind);
  assert.deepEqual(notices, ['auto', 'auto', 'auto']);
});

for (const source of ['chat', 'channel-points']) {
  test('直接插歌：佇列已滿的 ' + source + ' 點歌回覆收到並保留待確認，清出位置後可核准', async () => {
    const f = setup({ requestMode: 'auto' });
    f.player.setAutoplay(false);
    f.player.setMode('player');
    const items = Array.from({ length: 2000 }, (_, i) => ({
      key: 'lib:fixture-' + i, title: '測試歌曲 ' + i,
    }));
    assert.ok(f.player.playItems(items, items[0].key).ok);
    const originalKeys = queueKeys(f);
    const before = liveSnapshot(f);
    const videoId = 'xxxxxxxxxx1';
    if (source === 'chat') {
      await f.twitch.handleChatMessage({
        message_id: 'full-queue-chat', chatter_user_id: 'viewer1', chatter_user_login: 'viewer1',
        chatter_user_name: 'viewer1', message: { text: '!點歌 https://www.youtube.com/watch?v=' + videoId },
      });
    } else {
      f.twitch.setRewardSettings({ enabled: true, rewardId: 'test-reward', cost: 300 });
      await f.twitch.handleRewardRedemption({
        id: 'full-queue-points', user_id: 'viewer2', user_login: 'viewer2', user_name: 'viewer2',
        status: 'unfulfilled', user_input: 'https://youtu.be/' + videoId, reward: { id: 'test-reward', cost: 300 },
      });
    }
    const pending = f.requests.list();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].placed, false);
    assert.equal(pending[0].busy, false);
    assert.deepEqual(queueKeys(f), originalKeys);
    assert.deepEqual(f.redemptions, []);
    assert.equal(f.saved()[0].requestId, pending[0].requestId);
    assert.equal(f.saved()[0].lane, 'player');
    assert.equal(liveSnapshot(f), before);
    assert.deepEqual(f.replies.map(reply => reply.key),
      [source === 'chat' ? 'received' : 'rewardReceived']);
    assert.equal(f.replies[0].values.requestId, pending[0].shortId);
    assert.equal(f.replies[0].values.title, VIDEOS[videoId].title);
    if (source === 'channel-points') assert.equal(f.replies[0].values.cost, 300);
    // The pending row can be placed normally after the host frees one slot.
    assert.ok(f.player.removeFromQueue(items.at(-1).key).ok);
    assert.ok((await f.requests.place(pending[0].requestId, 'next')).ok);
    assert.equal(f.requests.list().length, 0);
    assert.equal(queueKeys(f).filter(k => k === 'yt:' + videoId).length, 1);
    assert.equal(f.replies.length, 2);
    assert.equal(f.replies[1].key, source === 'chat' ? 'importSuccess' : 'rewardFulfilled');
    assert.deepEqual(f.redemptions, source === 'chat' ? []
      : [{ id: 'full-queue-points', status: 'FULFILLED' }]);
    assert.equal(liveSnapshot(f), before);
  });
}

// Exercise the production chat sender with a held network/authorization step.
for (const [source, step] of [
  ['chat', 'token'], ['channel-points', 'token'],
  ['chat', 'thread-fallback'], ['chat', 'refresh'], ['channel-points', 'retry'],
]) {
  test('直接插歌：滿佇列待確認通知於 ' + source + '/' + step + ' 等候中已結案，不重送過時通知', async () => {
    const f = setup({ requestMode: 'auto' });
    f.player.setAutoplay(false);
    f.player.setMode('player');
    const items = Array.from({ length: 2000 }, (_, i) => ({
      key: 'lib:waiting-' + i, title: '合成曲目 ' + i,
    }));
    assert.ok(f.player.playItems(items, items[0].key).ok);
    delete f.twitch.sendConfiguredReply;
    let entered, release;
    const waiting = new Promise(resolve => { entered = resolve; });
    const resumed = new Promise(resolve => { release = resolve; });
    const hold = async () => { entered(); await resumed; };
    let tokenCalls = 0;
    f.twitch.ensureToken = async () => {
      tokenCalls++;
      if ((step === 'token' && tokenCalls === 1) || (step === 'thread-fallback' && tokenCalls === 2)) {
        await hold();
      }
      return true;
    };
    f.twitch.refreshToken = async () => hold();
    const sent = [];
    let receiptAttempts = 0;
    f.twitch.helix = async (url, options) => {
      assert.equal(url, '/chat/messages');
      const message = options.body.message;
      if (message.includes('等待主播確認') && receiptAttempts++ === 0) {
        if (step === 'thread-fallback') return { ok: false, status: 400, json: async () => ({ message: 'fixture' }) };
        if (step === 'refresh') return { ok: false, status: 401, json: async () => ({ message: 'fixture' }) };
        if (step === 'retry') {
          await hold();
          return { ok: false, status: 429, json: async () => ({ message: 'fixture' }) };
        }
      }
      sent.push(message);
      return { ok: true, status: 200, json: async () => ({ data: [{ is_sent: true }] }) };
    };
    const videoId = 'xxxxxxxxxx1';
    let incoming;
    if (source === 'chat') {
      incoming = f.twitch.handleChatMessage({
        message_id: 'late-receipt-chat', chatter_user_id: 'viewer1', chatter_user_login: 'viewer1',
        chatter_user_name: 'viewer1', message: { text: '!點歌 https://www.youtube.com/watch?v=' + videoId },
      });
    } else {
      f.twitch.setRewardSettings({ enabled: true, rewardId: 'test-reward', cost: 300 });
      incoming = f.twitch.handleRewardRedemption({
        id: 'late-receipt-points', user_id: 'viewer2', user_login: 'viewer2', user_name: 'viewer2',
        status: 'unfulfilled', user_input: 'https://youtu.be/' + videoId, reward: { id: 'test-reward', cost: 300 },
      });
    }
    // A real moderator decision may finish while the pending reply waits.
    await Promise.race([waiting, incoming.then(() => assert.fail('未進入預期的通知等候階段'))]);
    try {
      const row = f.requests.list()[0];
      assert.ok(row);
      if (source === 'chat') {
        assert.ok(f.player.removeFromQueue(items.at(-1).key).ok);
        assert.ok((await f.requests.place(row.requestId, 'next')).ok);
      } else {
        assert.ok((await f.requests.reject(row.requestId)).ok);
      }
    } finally { release(); }
    await incoming;
    assert.equal(f.requests.list().length, 0);
    assert.equal(sent.length, 1);
    assert.match(sent[0], source === 'chat' ? /點歌成功/ : /已退還 300 點/);
    assert.doesNotMatch(sent[0], /等待主播確認/);
    assert.deepEqual(f.redemptions, source === 'chat' ? []
      : [{ id: 'late-receipt-points', status: 'CANCELED' }]);
  });
}

test('點的是目前這首：只記點歌人、不承諾下一首或尾端；不同影片仍可正常排入', async () => {
  const f = setup({ requestMode: 'auto' });
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1', 'bbbbbbbbbb2']);
  const filename = 'aaaaaaaaaa1.mp3';
  fs.writeFileSync(path.join(f.dataDir, 'player-cache', filename), Buffer.from('fixture'));
  f.player._cache.add('aaaaaaaaaa1', { filename, title: VIDEOS.aaaaaaaaaa1.title });
  assert.ok(f.player.start('yt:aaaaaaaaaa1').ok);
  await chat(f, 'aaaaaaaaaa1');
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:bbbbbbbbbb2']);
  assert.equal(f.player.panelState().queue.items[0].requestedBy.name, 'viewer1');
  assert.equal(f.replies.length, 1);
  assert.equal(f.replies[0].values.position, '確認時正在播放，已記下點歌人，未重複加入');
  assert.equal(f.replies[0].values.queue, '未重複加入');
  assert.ok(f.panelEvents.some(({ event, payload }) => event === 'player:request:notice' && payload.kind === 'auto' && payload.currentOnly));
  await chat(f, 'xxxxxxxxxx1', { user: 'other' });
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:xxxxxxxxxx1', 'yt:bbbbbbbbbb2']);
  assert.equal(f.replies[1].values.position, '下一首');
  assert.equal(f.replies[1].values.queue, 1);
});

test('待命曲點數核准、結算重試：不誤報已起播、未再次加入，回覆與面板確認相符', async () => {
  const f = setup();
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1', 'bbbbbbbbbb2']);
  await points(f, 'aaaaaaaaaa1');
  const [{ requestId }] = f.requests.list();
  const settle = f.twitch.updateRewardRedemptionStatus;
  f.twitch.updateRewardRedemptionStatus = async () => { throw new Error('retry on purpose'); };
  assert.equal((await f.requests.place(requestId, 'end')).code, 'SETTLEMENT_FAILED');
  f.twitch.updateRewardRedemptionStatus = settle;
  f.player.playKey('yt:bbbbbbbbbb2');
  const result = await f.requests.place(requestId, 'next');
  assert.ok(result.ok && result.currentOnly);
  assert.equal(f.redemptions.length, 1);
  assert.equal(f.redemptions[0].status, 'FULFILLED');
  assert.deepEqual(f.replies.map(r => r.key), ['rewardReceived', 'rewardFulfilled']);
  assert.equal(f.replies[1].values.position, '確認時是目前這首，已記下點歌人，未重複加入');
  assert.equal(f.replies[1].values.queue, '未重複加入');
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:bbbbbbbbbb2']);
  assert.equal(f.player.panelState().queue.currentKey, 'yt:bbbbbbbbbb2');
});

test('直接插歌：下一首換上來之後，新的點歌接在「現在這首」後面；沒在播時排在最前面', async () => {
  const f = setup({ requestMode: 'auto' });
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1', 'bbbbbbbbbb2']);
  await chat(f, 'xxxxxxxxxx1');
  f.player.next({ auto: false }); // 現在是 xxxxxxxxxx1
  await chat(f, 'yyyyyyyyyy2', { user: 'other' });
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:xxxxxxxxxx1', 'yt:yyyyyyyyyy2', 'yt:bbbbbbbbbb2']);
});

// ════════════════════════ 我來決定 ════════════════════════

test('我來決定：「下一首播」插在目前這首後面、「排到最後」放最後、「不放」走直播「略過」的回覆與退款', async () => {
  const f = setup({ requestMode: 'review' });
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1', 'bbbbbbbbbb2']);
  await chat(f, 'xxxxxxxxxx1', { user: 'u1' });
  await points(f, 'yyyyyyyyyy2', { user: 'u2' });
  await points(f, 'zzzzzzzzzz3', { user: 'u3' });
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:bbbbbbbbbb2'], '還沒決定前不進佇列');
  const [x, y, z] = f.requests.list();
  assert.deepEqual([x.source, y.source, y.cost], ['chat', 'channel-points', 300]);
  await f.requests.place(y.requestId, 'end');
  await f.requests.place(x.requestId, 'next');
  await f.requests.reject(z.requestId);
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1', 'yt:xxxxxxxxxx1', 'yt:bbbbbbbbbb2', 'yt:yyyyyyyyyy2']);
  const keys = f.replies.map((r) => r.key);
  assert.deepEqual(keys, ['received', 'rewardReceived', 'rewardReceived', 'rewardFulfilled', 'importSuccess', 'rewardRefunded']);
  assert.equal(f.replies[3].values.position, '歌單尾端');
  assert.deepEqual(f.redemptions.map((r) => r.status), ['FULFILLED', 'CANCELED']);
  assert.equal(f.requests.list().length, 0);
});

test('關閉（不收點歌）：照既有「暫停點歌」回覆；忠誠點數退款；哪個待確認區都不進', async () => {
  const f = setup({ requestMode: 'off' });
  f.player.setMode('player');
  assert.equal(await chat(f, 'xxxxxxxxxx1'), false);
  assert.equal(await points(f, 'yyyyyyyyyy2'), false);
  assert.deepEqual(f.replies.map((r) => r.key), ['requestDisabled', 'rewardRefunded']);
  assert.deepEqual(f.redemptions.map((r) => r.status), ['CANCELED']);
  assert.equal(f.twitch.getPendingRequests().length + f.twitch.getPlayerPendingRequests().length, 0);
  assert.equal(f.liveDispatched.length, 0);
});

// ════════════════════════ 絕對不播 ════════════════════════

for (const requestMode of ['off', 'review', 'auto']) {
  test(`絕對不播（${requestMode}）：黑名單的點歌自動拒絕，走既有回覆／退款；不進待確認區、不進佇列`, async () => {
    const f = setup({ requestMode });
    blacklist(f, [rule('v1', 'video', 'strike00001')]);
    f.player.setMode('player');
    startQueue(f, ['aaaaaaaaaa1']);
    assert.equal(await chat(f, 'strike00001'), false);
    assert.equal(await points(f, 'strike00001'), false);
    assert.deepEqual(f.replies.map((r) => r.key), ['blockedRequest', 'rewardRefunded']);
    assert.deepEqual(f.redemptions.map((r) => r.status), ['CANCELED']);
    assert.equal(f.twitch.getPlayerPendingRequests().length, 0);
    assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1']);
    assert.equal(f.panelEvents.filter((e) => e.event === 'player:request:notice' && e.payload.kind === 'blocked').length, 2, '面板看得到自動拒絕');
  });
}

test('絕對不播：標題／頻道規則（讀完影片資料才知道）也擋；管理員豁免在播放模式不算數', async () => {
  for (const requestMode of ['review', 'auto']) {
    const f = setup({ requestMode });
    blacklist(f, [
      rule('t1', 'title', '會被檢舉', { moderatorExempt: true }),
      rule('c1', 'channel', '被擋的頻道', { moderatorExempt: true }),
    ]);
    f.player.setMode('player');
    startQueue(f, ['aaaaaaaaaa1']);
    assert.equal(await chat(f, 'strike00001', { user: 'mod', moderator: true }), false, `${requestMode}：管理員點也擋`);
    assert.equal(await chat(f, 'chanblock01', { user: 'mod2', moderator: true }), false);
    assert.deepEqual(f.replies.map((r) => r.key), ['blockedRequest', 'blockedRequest']);
    assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1']);
  }
});

test('絕對不播：點歌後才加進黑名單的，按「下一首播」也放不進去（不能硬放）；黑名單一改，待確認區裡命中的自動拒絕', async () => {
  const f = setup({ requestMode: 'review' });
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1']);
  await points(f, 'strike00001', { user: 'u1' });
  await chat(f, 'chanblock01', { user: 'u2' });
  const [first] = f.requests.list();
  blacklist(f, [rule('v1', 'video', 'strike00001')]);
  const result = await f.requests.place(first.requestId, 'next');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'PLAYER_BLOCKED');
  assert.deepEqual(queueKeys(f), ['yt:aaaaaaaaaa1']);
  assert.deepEqual(f.redemptions.map((r) => r.status), ['CANCELED'], '退款');

  blacklist(f, [rule('v1', 'video', 'strike00001'), rule('c1', 'channel', '被擋的頻道')]);
  f.player.recheckBlacklist();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(f.requests.list().length, 0, '黑名單改了：待確認區裡命中的自動拒絕');
  assert.ok(f.replies.some((r) => r.key === 'hostRejected'));
});

// ════════════════════════ 上限 ════════════════════════

test('上限：待確認總數、每人待確認照既有規則，在播放模式的待確認區裡算（直播那區原本的不佔名額）；重複看播放模式的佇列', async () => {
  const f = setup({ settings: { maxPending: 2, perUserPending: 1, duplicateScope: 'playlist' } });
  await chat(f, 'ccccccccccc', { user: 'l1' });
  await chat(f, 'bbbbbbbbbb2', { user: 'l2' });
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1']);
  assert.equal(await chat(f, 'xxxxxxxxxx1', { user: 'p1' }), true, '直播那區滿了，播放模式這區還是收');
  assert.equal(await chat(f, 'yyyyyyyyyy2', { user: 'p1' }), false, '每人待確認上限');
  assert.equal(f.replies.at(-1).key, 'userLimitReached');
  assert.equal(await chat(f, 'aaaaaaaaaa1', { user: 'p2' }), false, '已經在播放模式佇列裡＝重複');
  assert.equal(f.replies.at(-1).key, 'duplicatePending');
  assert.equal(await chat(f, 'live0000001', { user: 'p3' }), true, '直播清單裡有的歌，在播放模式不算重複');
  assert.equal(await chat(f, 'zzzzzzzzzz3', { user: 'p4' }), false, '待確認總上限');
  assert.equal(f.replies.at(-1).key, 'queueFull');
  assert.equal(f.twitch.getPendingRequests().length, 2);
});

test('上限：冷卻時間照既有規則（聊天指令）', async () => {
  const f = setup();
  const settings = TwitchRequestSettings.normalizeSettings({
    ...f.ctx.playState.twitchRequestSettings,
    commands: { ...f.ctx.playState.twitchRequestSettings.commands, request: { ...f.ctx.playState.twitchRequestSettings.commands.request, userCooldownSeconds: 60 } },
  });
  f.twitch.setRequestSettings(settings);
  f.player.setMode('player');
  const send = (id) => f.twitch.handleChatMessage({
    chatter_user_id: 'cool', chatter_user_login: 'cool', chatter_user_name: 'cool', message_id: `m-${id}`, badges: [],
    message: { text: `${settings.commands.request.command} https://youtu.be/${id}` },
  });
  await send('xxxxxxxxxx1');
  await send('yyyyyyyyyy2');
  assert.deepEqual(f.replies.map((r) => r.key), ['received', 'cooldownActive']);
  assert.equal(f.requests.list().length, 1);
});

// ════════════════════════ 不變量與其他 ════════════════════════

test('不變量：點歌一路進來（含自動插歌、略過指令、現在播什麼）都不碰直播清單／目前歌曲／已唱／session', async () => {
  const f = setup({ requestMode: 'auto' });
  const before = liveSnapshot(f);
  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1', 'bbbbbbbbbb2']);
  f.player.start('yt:aaaaaaaaaa1');
  for (const id of ['xxxxxxxxxx1', 'yyyyyyyyyy2', 'zzzzzzzzzz3']) await chat(f, id, { user: `u-${id}` });
  // 管理員 !跳過：跳的是播放模式的歌，不叫直播面板換歌
  await f.twitch.requestPanelSkip({ chatter_user_name: 'mod' });
  assert.equal(f.panelActions.length, 0);
  assert.equal(f.player.panelState().queue.currentKey, 'yt:xxxxxxxxxx1');
  assert.equal(f.replies.at(-1).key, 'adminSkipped');
  // !目前歌曲／!下一首：看播放模式
  const summary = f.twitch.playbackSummary();
  assert.equal(summary.next.id, 'xxxxxxxxxx1', '換上來、還沒開始播的這首');
  assert.ok(summary.playlist.every((row) => !String(row.id).startsWith('live')), '不是直播清單');
  f.player.setMode('live');
  assert.equal(liveSnapshot(f), before);
  assert.equal(f.liveDispatched.length, 0);
  // 切回直播後新點歌照舊進直播
  await chat(f, 'ccccccccccc', { user: 'after' });
  assert.equal(f.liveDispatched.length, 1);
  assert.equal(f.twitch.getPendingRequests().length, 1);
});

test('播放模式收的點歌，切回直播後留在播放模式那一區（直播面板看不到）；逾時照既有規則退款回覆', async () => {
  const f = setup({ requestMode: 'review' });
  f.player.setMode('player');
  await points(f, 'xxxxxxxxxx1', { user: 'u1' });
  f.player.setMode('live');
  assert.equal(f.twitch.getPendingRequests().length, 0);
  assert.equal(f.twitch.getPlayerPendingRequests().length, 1);
  const [request] = f.requests.list();
  await f.twitch.expireRequest(request.requestId);
  assert.deepEqual(f.redemptions.map((r) => r.status), ['CANCELED']);
  assert.equal(f.replies.at(-1).key, 'rewardRefunded');
});

test('收歌方式記住：重開後還是同一個；不認得的值不收', () => {
  const f = setup({ requestMode: 'auto' });
  assert.equal(f.player.requestMode(), 'auto');
  assert.equal(f.player.setRequestMode('everything').ok, false);
  f.player.saveNow();
  const document = JSON.parse(fs.readFileSync(path.join(f.dataDir, 'player-mode.json'), 'utf8'));
  assert.equal(document.requestMode, 'auto');
});

// ════════════════════════ 拒絕並加入黑名單（不再播放） ════════════════════════

test('不再播放（block）：加入影片黑名單、拒絕並退款，同時清掉待確認區裡同影片的其他點歌，且不影響別首歌與直播', async () => {
  const f = setup({ requestMode: 'review', settings: { duplicateScope: 'allow' } });
  await chat(f, 'live0000001', { user: 'liveViewer' });
  const liveBefore = liveSnapshot(f);

  f.player.setMode('player');
  startQueue(f, ['aaaaaaaaaa1']);
  await points(f, 'strike00001', { user: 'u1' });
  await points(f, 'strike00001', { user: 'u2' });
  await chat(f, 'bbbbbbbbbb2', { user: 'u3' });
  assert.equal(f.requests.list().length, 3);

  const [firstStrike] = f.requests.list().filter((item) => item.videoId === 'strike00001');
  const result = await f.requests.block(firstStrike.requestId);
  assert.equal(result.ok, true);
  assert.equal(result.synced, true);
  assert.equal(result.exists, false);

  // 黑名單已加入該影片規則（帶歌名、管理員不豁免）
  const addedRule = f.ctx.playState.twitchRequestSettings.blacklist.find((r) => r.type === 'video' && r.value === 'strike00001');
  assert.ok(addedRule, '應新增影片黑名單規則');
  assert.equal(addedRule.reason, VIDEOS.strike00001.title);
  assert.equal(addedRule.moderatorExempt, false);

  // 兩筆同影片的點歌都被拒絕並退款，另一首無關點歌留下
  assert.deepEqual(f.requests.list().map((item) => item.videoId), ['bbbbbbbbbb2']);
  assert.deepEqual(f.redemptions.map((r) => r.status), ['CANCELED', 'CANCELED']);
  const blockedNotices = f.panelEvents.filter((e) => e.event === 'player:request:notice' && e.payload.kind === 'blocked');
  assert.equal(blockedNotices.length, 2, '兩筆被黑名單拒絕的點歌各發一次通知');

  // 之後再點同一首直接被黑名單擋掉
  assert.equal(await chat(f, 'strike00001', { user: 'u4' }), false);
  assert.equal(f.replies.at(-1).key, 'blockedRequest');

  // 直播清單與直播待確認區完全不動
  f.player.setMode('live');
  assert.equal(liveSnapshot(f), liveBefore);
});

test('不再播放（block）：找不到、非播放模式、已放進佇列、缺少影片 ID 或無效參數都安全回錯不拋例外', async () => {
  const f = setup({ requestMode: 'review' });
  // 直播模式的點歌：不能用播放模式的 block 動到
  await chat(f, 'aaaaaaaaaa1', { user: 'liveViewer' });
  const liveReq = f.twitch.getPendingRequests()[0];

  assert.deepEqual(await f.requests.block(''), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(await f.requests.block(null), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(await f.requests.block('missing-id'), { ok: false, code: 'NOT_FOUND' });
  assert.deepEqual(await f.requests.block(liveReq.requestId), { ok: false, code: 'NOT_FOUND' });

  f.player.setMode('player');
  await chat(f, 'xxxxxxxxxx1', { user: 'u1' });
  const [req] = f.requests.list();
  // 模擬已放進佇列（只剩結算重試）
  const raw = f.twitch.pendingRequests.get(req.requestId);
  raw.importResult = { success: true };
  assert.deepEqual(await f.requests.block(req.requestId), { ok: false, code: 'ALREADY_PLACED' });

  // 模擬缺少 videoId
  raw.importResult = null;
  raw.videoId = '';
  assert.deepEqual(await f.requests.block(req.requestId), { ok: false, code: 'NO_VIDEO_ID' });
  assert.equal(f.ctx.playState.twitchRequestSettings.blacklist.length, 0);
});

test('!下一首：播放模式指定末首等待起播，不把清單第一首當下一首', async () => {
  const f = setup();
  const ids = ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'ccccccccccc'];
  f.player.setMode('player');
  f.player.setAutoplay(false);
  startQueue(f, ids);
  f.player.playKey('yt:' + ids[2]);
  const snapshot = f.player.requestSnapshot();
  assert.equal(snapshot.currentTrack, null);
  assert.deepEqual(snapshot.playlist.map(row => row.id), ids);
  await f.twitch.handleChatMessage({ message_id: 'ask-last', chatter_user_id: 'viewer1', chatter_user_name: 'viewer1', message: { text: '!下一首' } });
  assert.deepEqual(f.replies.map(r => [r.key, r.values.nextTitle]), [['nextSong', VIDEOS[ids[2]].title]]);
  f.player.toggle(false);
  assert.equal(f.twitch.playbackSummary().next, null, '起播已取消，不能再把保留的末首當待播');
  assert.equal(f.player.next().code, 'END');
  f.player.playKey('yt:' + ids[1]);
  f.player.toggle(false);
  assert.equal(f.twitch.playbackSummary().next.id, ids[2]);
  assert.ok(f.player.next().ok);
  assert.equal(f.player.panelState().queue.currentKey, 'yt:' + ids[2]);
});

test('!下一首：單曲循環和只有一首的全部循環，都回報將重播的歌', async () => {
  for (const repeat of ['one', 'all']) {
    const f = setup();
    const id = 'aaaaaaaaaa1';
    f.player.setMode('player');
    startQueue(f, repeat === 'one' ? [id, 'bbbbbbbbbb2'] : [id]);
    f.player.setRepeat(repeat);
    const filename = id + '.mp3';
    fs.writeFileSync(path.join(f.dataDir, 'player-cache', filename), Buffer.alloc(40, 1));
    f.player._cache.add(id, { filename, title: VIDEOS[id].title });
    assert.ok(f.player.start('yt:' + id).ok);
    await f.twitch.handleChatMessage({ message_id: 'ask-' + repeat, chatter_user_id: 'viewer1', chatter_user_name: 'viewer1', message: { text: '!下一首' } });
    assert.deepEqual(f.replies.map(r => [r.key, r.values.nextTitle]), [['nextSong', VIDEOS[id].title]]);
    f.player.ended('yt:' + id);
    assert.equal(f.player.panelState().queue.currentKey, 'yt:' + id);
  }
});

test('!下一首：隨機播放走完，不把後面的實體列當成還沒播的歌', async () => {
  const f = setup();
  const ids = ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'ccccccccccc'];
  f.player.setMode('player');
  f.player.setAutoplay(false);
  startQueue(f, ids);
  // 從實體末首打亂，走兩步必定回到前兩列之一，此時播放順序已到尾。
  f.player.playKey('yt:' + ids[2]);
  f.player.setShuffle(true);
  assert.ok(f.player.next().ok);
  assert.ok(f.player.next().ok);
  const key = f.player.panelState().queue.currentKey;
  assert.notEqual(key, 'yt:' + ids[2]);
  const id = key.slice(3), filename = id + '.mp3';
  fs.writeFileSync(path.join(f.dataDir, 'player-cache', filename), Buffer.alloc(40, 1));
  f.player._cache.add(id, { filename, title: VIDEOS[id].title });
  assert.ok(f.player.start(key).ok);
  await f.twitch.handleChatMessage({ message_id: 'ask-end', chatter_user_id: 'viewer1', chatter_user_name: 'viewer1', message: { text: '!下一首' } });
  assert.deepEqual(f.replies.map(r => r.key), ['noNextSong']);
  assert.equal(f.player.next().code, 'END');
});
