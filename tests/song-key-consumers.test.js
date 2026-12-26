'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-song-key-consumers-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(async () => {
  await require('../server/utils/logger').shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});

const { TwitchService } = require('../server/services/twitch-service');
const replySettings = require('../public/js/twitch-reply-settings');
const { createAppState } = require('../server/state/app-state');
const registerPlaybackHandlers = require('../server/routes/handlers/playback');
const { createPlayerMode } = require('../server/services/player-mode');
const { READ_ONLY_ROOM, CONTROL_ROOM } = require('../server/utils/socket-broadcast');

const ready = { status: 'ready', result: { tonicPc: 0, mode: 'major', confidence: 'high' } };
const ambiguous = { status: 'ready', result: { ...ready.result, confidence: 'low', relativeAmbiguous: true } };
const unknown = { status: 'ready', result: { ...ready.result, confidence: 'none' } };

function twitchFixture(t, { current = { id: 'live', title: '歌名' }, pitchShift = 0, state = ready, playerSnapshot } = {}) {
  const lookedUp = [];
  const queued = [];
  const replies = [];
  const service = new TwitchService({
    config: {},
    getPlaybackSnapshot: () => ({ currentTrack: current, pitchShift }),
    songKeys: {
      getCached(id) { lookedUp.push(id); return state; },
      ensure(id) { queued.push(id); return { status: 'queued' }; },
    },
  });
  t.after(() => service.stop());
  if (playerSnapshot) service.setRequestRouter(() => ({ lane: 'player', mode: 'off', snapshot: () => playerSnapshot }));
  service.sendConfiguredReply = async (_event, reply, values) => {
    const { template } = replySettings.getDefaults().replies[reply];
    replies.push({ reply, text: replySettings.renderTemplate(template, values) });
  };
  return {
    service,
    ask: () => service.handleChatMessage({ message_id: 'key-query', chatter_user_id: 'viewer', message: { text: '!調性' } }),
    lookedUp,
    queued,
    replies,
  };
}

for (const [name, options, reply, text, lookedUp, queued] of [
  ['就緒且有關係調', { state: ambiguous }, 'songKey', '目前這首 歌名 是 C／Am 調', ['live'], []],
  ['升調', { pitchShift: 2 }, 'songKeyShifted', '目前這首 歌名 是 D 調（原調 C，主播移了 +2）', ['live'], []],
  ['降調', { pitchShift: -3, state: ambiguous }, 'songKeyShifted', '目前這首 歌名 是 A／F#m 調（原調 C，主播移了 -3）', ['live'], []],
  ['尚未分析', { state: { status: 'not_analyzed' } }, 'songKeyPending', '這首的調還在分析中，等一下再問一次', ['live'], ['live']],
  ['已排程', { state: { status: 'queued' } }, 'songKeyPending', '這首的調還在分析中，等一下再問一次', ['live'], []],
  ['分析中', { state: { status: 'processing' } }, 'songKeyPending', '這首的調還在分析中，等一下再問一次', ['live'], []],
  ['無法判定', { state: unknown }, 'songKeyUnknown', '這首判斷不出調', ['live'], []],
  ['分析失敗', { state: { status: 'failed' } }, 'songKeyUnknown', '這首判斷不出調', ['live'], []],
  ['沒有目前歌曲', { current: null }, 'noCurrentSong', '目前沒有載入或播放中的歌曲。', [], []],
  ['播放模式使用曲庫識別碼與原調', {
    pitchShift: 3,
    playerSnapshot: { currentTrack: { id: 'video', libraryId: 'local', title: '播放歌曲' }, pitchShift: 5 },
  }, 'songKey', '目前這首 播放歌曲 是 C 調', ['local'], []],
  ['播放模式的線上歌曲無曲庫識別碼', {
    playerSnapshot: { currentTrack: { id: 'video', title: '線上歌曲' } },
  }, 'songKeyUnknown', '這首判斷不出調', [], []],
]) {
  test(`!調性：${name}`, async (t) => {
    const fixture = twitchFixture(t, options);
    await fixture.ask();
    assert.deepEqual(fixture.replies, [{ reply, text }]);
    assert.deepEqual(fixture.lookedUp, lookedUp);
    assert.deepEqual(fixture.queued, queued);
  });
}

test('!調性的自訂回覆可編輯及停用', async (t) => {
  const { service, ask } = twitchFixture(t);
  service.sendConfiguredReply = TwitchService.prototype.sendConfiguredReply;
  const sent = [];
  service.sendChatReply = async (_event, text) => sent.push(text);
  const settings = replySettings.getDefaults();
  settings.replies.songKey.template = '{currentTitle}／{key}';
  service.setReplySettings(settings);
  await ask();
  assert.deepEqual(sent, ['歌名／C']);
  settings.replies.songKey.enabled = false;
  service.setReplySettings(settings);
  const commandSettings = service.requestSettings;
  commandSettings.commands.songKey.userCooldownSeconds = 0;
  commandSettings.commands.songKey.globalCooldownSeconds = 0;
  service.setRequestSettings(commandSettings);
  await ask();
  assert.deepEqual(sent, ['歌名／C']);
});

function setlistFixture() {
  const states = new Map();
  const broadcasts = [];
  const record = (room) => (event, payload) => {
    if (event === 'setlist:update') broadcasts.push({ room, payload });
  };
  const io = { emit: record('all'), to: (room) => ({ emit: record(room) }) };
  const ctx = createAppState(io, { songKeys: { getCached: (id) => states.get(id) } });
  Object.assign(ctx.playState, {
    currentTrack: { id: 'live', title: '直播歌曲' },
    currentTrackStarted: true,
    playlist: [{ id: 'live', title: '直播歌曲' }, { id: 'next', title: '下一首' }],
  });
  ctx.session.songs = [{ id: 'past', title: '已唱歌曲' }];
  const handlers = new Map();
  registerPlaybackHandlers(io, { on: (name, handler) => handlers.set(name, handler) }, { ...ctx, persistState() {} });
  return { io, ctx, states, broadcasts, pitch: handlers.get('pitch:change') };
}

test('直播歌單的調性只出現在有結果的目前歌曲', () => {
  const { ctx, states } = setlistFixture();
  for (const state of [{ status: 'not_analyzed' }, { status: 'processing' }, { status: 'failed' }, unknown]) {
    states.set('live', state);
    assert.equal(Object.hasOwn(ctx.setlistPayload().current, 'songKey'), false);
  }
  for (const id of ['live', 'next', 'past']) states.set(id, ambiguous);
  const payload = ctx.setlistPayload();
  assert.deepEqual(payload.current.songKey, { label: 'C／Am', original: 'C', shift: 0, ambiguous: true });
  assert.ok([...payload.songs, ...payload.upcoming].every((item) => !Object.hasOwn(item, 'songKey')));
  ctx.playState.currentTrack = null;
  assert.equal(ctx.setlistPayload().current, null);
});

test('直播歌單在目前歌曲完成分析或變調改變調名時重送', () => {
  const { ctx, broadcasts, states, pitch } = setlistFixture();
  states.set('live', { status: 'processing' });
  ctx.emitSetlist();
  broadcasts.length = 0;
  pitch(-2);
  states.set('live', ready);
  ctx.onSongKeyUpdate({ trackId: 'next', ...ready });
  assert.equal(broadcasts.length, 0);
  ctx.onSongKeyUpdate({ trackId: 'live', ...ready });
  ctx.onSongKeyUpdate({ trackId: 'live', ...ready });
  assert.equal(broadcasts.length, 1);
  assert.deepEqual(broadcasts[0].payload.current.songKey, { label: 'Bb', original: 'C', shift: -2, ambiguous: false });
  pitch(10);
  assert.equal(broadcasts.length, 1, '相差八度時調名相同');
  pitch(2);
  assert.equal(broadcasts.length, 2);
  assert.deepEqual(broadcasts[1].payload.current.songKey, { label: 'D', original: 'C', shift: 2, ambiguous: false });
});

test('播放模式唯讀歌單使用原調，分析完成後只重送受影響的歌單', () => {
  const { io, ctx, states, broadcasts, pitch } = setlistFixture();
  const player = createPlayerMode({
    io,
    ctx,
    dataDir: root,
    libraryStore: {
      getEntry: (id) => ({ id, filename: id + '.mp3' }),
      getLibrary: () => [],
      audioExists: () => true,
      deriveYouTubeVideoId: () => '',
    },
  });
  states.set('live', ready);
  assert.equal(player.setMode('player').ok, true);
  player.playItems([{ key: 'lib:local', title: '播放歌曲' }], 'lib:local');
  assert.equal(player.start('lib:local').ok, true);
  assert.equal(Object.hasOwn(ctx.getReadOnlySetlistPayload().current, 'songKey'), false);
  broadcasts.length = 0;
  states.set('local', ready);
  ctx.onSongKeyUpdate({ trackId: 'local', ...ready });
  ctx.onSongKeyUpdate({ trackId: 'local', ...ready });
  pitch(2);
  assert.deepEqual(broadcasts.map(({ room, payload }) => [room, payload.current.songKey]), [
    [READ_ONLY_ROOM, { label: 'C', original: 'C', shift: 0, ambiguous: false }],
    [CONTROL_ROOM, { label: 'D', original: 'C', shift: 2, ambiguous: false }],
  ]);
  assert.equal(ctx.getReadOnlySetlistPayload().current.songKey.shift, 0);
  player.saveNow();
});

function panelKeyFixture() {
  const { runInNewContext } = require('node:vm');
  const req = [], timers = new Map(), listeners = new Map();
  const value = { textContent: '' };
  const root = {
    hidden: false, classList: { add() {}, remove() {} },
    querySelector: selector => selector.includes('"value"') ? value : null,
    removeAttribute() {},
  };
  const window = { SongKeyFormat: require('../public/js/song-key-format'), addEventListener() {} };
  const scripts = ['pin-auth.js', 'app-song-key.js'].map(file => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'));
  runInNewContext(scripts.join('\n;\n'), {
    window, document: { getElementById: () => null, addEventListener() {}, readyState: 'loading' },
    localStorage: { getItem: key => (key === 'es-pin' ? '2468' : null) },
    SocketClient: { on: (event, cb) => listeners.set(event, cb) },
    fetch: (url, options) => new Promise(resolve => req.push({
      url, options, resolve(body) { resolve({ ok: true, json: async () => body }); },
    })),
    setTimeout: fn => { const timer = Symbol(); timers.set(timer, fn); return timer; },
    clearTimeout: timer => timers.delete(timer),
  });
  const controller = window.SongKeyDisplay.attach({ root });
  return { value, req, timers, controller, push: update => listeners.get('song-key:update')(update) };
}

const flushKeyPanel = () => new Promise(resolve => setImmediate(resolve));

test('直播面板與遙控已有新調性推播時，晚到的 GET 不覆蓋結果或再次請求分析', async () => {
  for (const oldStatus of ['failed', 'queued', 'not_analyzed']) {
    const f = panelKeyFixture();
    f.controller.setTrack('live');
    f.push({ trackId: 'live', ...ready });
    assert.equal(f.value.textContent, 'C');
    f.req[0].resolve({ status: oldStatus });
    await flushKeyPanel();
    assert.equal(f.value.textContent, 'C', oldStatus);
    assert.equal(f.req.length, 1, oldStatus);
    assert.equal(f.timers.size, 0, oldStatus);
  }
});

test('送出調性分析後，舊 POST 回覆不得把已完成的調性改回分析中', async () => {
  const f = panelKeyFixture();
  f.controller.setTrack('live');
  f.req[0].resolve({ status: 'not_analyzed' });
  await flushKeyPanel();
  assert.equal(f.req[1].options.method, 'POST');
  assert.equal(f.req[1].options.headers['X-Pin'], '2468', '開了 PIN 時背景分析要帶 PIN，不然會被自己的伺服器擋掉');
  f.push({ trackId: 'live', ...ready });
  f.req[1].resolve({ status: 'queued' });
  await flushKeyPanel();
  assert.equal(f.value.textContent, 'C');
  assert.equal(f.timers.size, 0);
});

test('切到別首仍採用當前查詢，且失敗推播不擋後續有效的查詢結果', async () => {
  const f = panelKeyFixture();
  f.controller.setTrack('live');
  f.controller.setTrack('next');
  f.push({ trackId: 'live', ...ready });
  f.req[0].resolve(ready);
  f.push({ trackId: 'next', status: 'failed' });
  f.req[1].resolve({ ...ready, result: { ...ready.result, tonicPc: 2 } });
  await flushKeyPanel();
  assert.equal(f.value.textContent, 'D');
});
