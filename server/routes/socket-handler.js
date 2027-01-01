/**
 * Socket.io 即時通訊 — 組裝器
 *
 * 實現跨裝置同步：控制面板 ↔ OBS 顯示 ↔ 手機遙控器 ↔ Setlist 疊加頁。
 *
 * 職責分工（拆分自原 1200+ 行單一 closure）：
 * - state/app-state.js          狀態容器＋持久化＋廣播/payload 輔助（單一事實來源）
 * - handlers/playback.js        播放/風格/緊急隱藏/變調變速/歌詞同步管線
 * - handlers/lyrics.js          offset/歌詞外觀設定/手動歌詞
 * - handlers/playlist.js        播放清單 CRUD＋匯出入
 * - handlers/library.js         媒體庫
 * - handlers/setlist.js         直播 session＋歌單疊加
 * - deck-commands.js            Stream Deck HTTP 指令（共用同一份 ctx）
 *
 * 這裡只負責：連線/斷線追蹤、客戶端類型識別（client:type）、狀態恢復（state:request）、
 * 以及把每個連線交給各 handler 註冊事件。
 */

const { isDeepStrictEqual } = require('node:util');
const { createLogger } = require('../utils/logger');
const { sanitizeParsedLyrics } = require('../utils/track-schema');
const { createAppState } = require('../state/app-state');
const path = require('path');
const { projectRoot, dataDir, downloadsDir } = require('../utils/app-paths');
const { createLoudnessBackfill, createInstrumentalLoudness } = require('../services/loudness-backfill');
const { getDisplayRuntimeBuild } = require('../services/display-runtime-build');
const { createDeckCommands } = require('./deck-commands');
const registerPlaybackHandlers = require('./handlers/playback');
const registerLyricsHandlers = require('./handlers/lyrics');
const registerPlaylistHandlers = require('./handlers/playlist');
const registerLibraryHandlers = require('./handlers/library');
const registerSongNotesHandlers = require('./handlers/song-notes');
const registerSetlistHandlers = require('./handlers/setlist');
const registerObsLocaleHandlers = require('./handlers/obs-locale');
const obsLocaleUtil = require('../utils/obs-locale');
const registerTwitchHandlers = require('./handlers/twitch');
const registerPublicRequestHandlers = require('./handlers/public-request');
const registerBgmHandlers = require('./handlers/bgm');
const registerPlayerModeHandlers = require('./handlers/player-mode');
const playerModeService = require('../services/player-mode');
const { createPlayerRequests } = require('../services/player-mode-requests');
const playerAccountService = require('../services/player-account');
const { createPlayerAccount } = playerAccountService;
const { setAccountProvider: setPlayerAccountProvider } = require('../services/player-mode-sources');
const registerOverlayShowHandlers = require('./handlers/overlay-show');
const { AUDIENCE_CLIENT_TYPE } = registerOverlayShowHandlers;
const { registerMoonEventHandlers, registerHalloweenEventHandlers, moonEvent, halloweenEvent } = require('../services/retired-seasonal-events');
// 限時節慶活動疊加層：clientType 同時是 socket 事件前綴（moon:update、halloween:update…）。
const SEASONAL_OVERLAYS = new Map([['moon', moonEvent], ['halloween', halloweenEvent]]);
const TwitchRequestSettings = require('../../public/js/twitch-request-settings');
const authStore = require('../services/auth-store');
const authRateLimiter = require('../services/auth-rate-limiter');
const deviceAccess = require('../services/device-access-store');
const { isLoopbackAddress } = require('../utils/pin-setup-policy');
const stateStore = require('../services/state-store');
const defaultRuntimeEvidence = require('../services/runtime-evidence');
const defaultUsageTelemetry = require('../services/usage-telemetry');
const telemetryFields = require('../services/telemetry-fields');
const macBetaDiagnostics = require('../services/mac-beta-diagnostics');
const { CONTROL_ROOM, READ_ONLY_ROOM, emitToControlClients } = require('../utils/socket-broadcast');
const { createPracticeOverlay } = require('../services/practice-overlay');
const { registerPracticeCards, attachShows } = require('./practice-cards');

const log = createLogger('Socket');

// OBS 疊加層一律豁免 PIN：那是唯讀畫面，斷線＝畫面直接消失在直播上，
// 風險比「同網路的人連上控制」還大，不能因為 PIN 錯誤就把它擋在外面。
// display-preview / setlist-preview = 控制面板內嵌的預覽 iframe（?preview=1）：
// 資料照餵、豁免 PIN（iframe 拿不到面板的 PIN），但不計入「OBS 已連線」數。
// webgpu-engine：Electron 主程序開的隱藏 BrowserWindow（docs/AI-SEPARATION-PLAN.md §13
// musetric 路線），永遠是本機 loopback 連線、沒有使用者能輸入 PIN 的介面，比照 OBS
// 疊加層豁免 PIN；但它不是「畫面唯讀」而是「引擎回報結果」，允許送的事件見下面
// READ_ONLY_EVENTS 的 webgpu:job:* 那幾個，且每個 handler 都會再驗證真的是這個 socket。
// practice-overlay：練唱 OBS 疊加層（音軌、評等、結算），同樣唯讀、豁免 PIN（鐵則 14）。
// display-back：文字PV 的後景來源（/display?layer=back，放在主播角色下面），同樣唯讀、豁免 PIN；
// 不算進「OBS 歌詞來源已連線」，另外計數（後景來源數、已在畫的數量），前景頁靠它決定要不要把後景裝飾交出去。
// display-spout-back：桌面版 Spout 的後景輸出（/display?output=spout&layer=back），同樣唯讀、豁免 PIN。
// 它只跟 Spout 前景（display-spout）成對：OBS 的前景只看 display-back、Spout 的前景只看它，兩對互不影響。
const PIN_EXEMPT_CLIENT_TYPES = new Set(['display', 'display-spout', 'display-back', 'display-spout-back', 'setlist', 'display-preview', 'setlist-preview', 'webgpu-engine', 'practice-overlay', AUDIENCE_CLIENT_TYPE, 'christmas', ...SEASONAL_OVERLAYS.keys()]);
// prompter（跟唱視圖）給主播自己看，不是唯讀的 OBS 疊加層——跟 remote 一樣要 PIN、也能送播放指令。
const CLIENT_TYPES = new Set(['controller', 'remote', 'prompter', ...PIN_EXEMPT_CLIENT_TYPES]);
const READ_ONLY_EVENTS = new Set([
  'client:type', 'client:build', 'state:request', 'setlist:get',
  'webgpu:job:progress', 'webgpu:job:error', 'webgpu:job:device-lost',
  // OBS 顯示端的字型解析探針回報：純診斷轉送給面板，不寫 state、不持久化、不 broadcast。
  'font-probe:report',
  // 文字PV 後景頁回報「模板已掛好、正在畫」：只改記憶體裡的一個布林、廣播小小的狀態，不寫 state。
  'back-layer:ready',
  // 歌詞頁的客製模板轉接層回報「模板出錯、已退回經典疊層」：只轉送給控制端顯示提示。
  'custom-template:fault',
]);
// font-probe:report 每個 socket 的最小間隔（防 PIN-exempt 的 display 灌事件）。
const FONT_PROBE_REPORT_MIN_INTERVAL_MS = 5000;
// Recovery payload 可接近 Socket.IO 的 1 MiB 上限；每個連線最多每秒取一次，
// 正常重連不受影響，也避免壞 client 在 event loop 上反覆序列化 2000 首歌。
const STATE_REQUEST_MIN_INTERVAL_MS = 1000;
const CORE_USAGE_EVENTS = new Set([
  'play:track', 'play:toggle', 'play:seek', 'play:prev', 'play:next', 'play:stop',
  'playlist:update', 'playlist:add', 'playlist:insert-next', 'playlist:remove', 'playlist:remove-row', 'playlist:rename-row', 'playlist:import',
  'lyrics:manual', 'lyric-settings:update', 'offset:adjust', 'offset:set', 'offset:reset',
  'style:change', 'style:override', 'pitch:change', 'speed:change',
  'session:start', 'session:stop', 'session:reset', 'session:remove-song',
  'playlist:mark-unplayed',
  'setlist:theme', 'setlist:layout', 'setlist:style',
  'library:reimport', 'library:storage:migrate',
]);
// CORE_USAGE_EVENTS 裡，有些事件同時也是特定選用功能有沒有被用到的訊號。
// 其餘事件（play:*／playlist:*／lyrics:manual／style:*／session:* 等）屬於
// 基礎操作，只算進 markCoreUsed()，不對應任何一個 telemetry-fields.js 的 FEATURES。
const CORE_USAGE_FEATURE_BY_EVENT = Object.freeze({
  'pitch:change': 'pitch_shift',
  'speed:change': 'tempo_shift',
  'library:reimport': 'media_library',
  'library:storage:migrate': 'media_library',
  'offset:adjust': 'lyrics_offset_edit',
  'offset:set': 'lyrics_offset_edit',
  'offset:reset': 'lyrics_offset_edit',
});
// 這幾種頁面連上本身就是功能被用到（EULA §7.9(b)，2.4.0 起）
const CONNECTED_CLIENT_FEATURES = Object.freeze({
  prompter: 'prompter',
  'display-spout': 'spout_output',
  'audience-overlay': 'audience_overlay',
  christmas: 'christmas_event',
});
// 歌詞真的在 OBS 顯示的判斷：開始播放後等面板把「這首記住的模板」套上去再看（quick-templates.js
// 收到 track:loaded 才切模板），所以延後幾秒；之後每次換模板也再記一次。
const TEMPLATE_SHOWN_DELAY_MS = 4000;
const LYRIC_OUTPUT_CLIENT_TYPES = new Set(['display', 'display-spout']);
const DISPLAY_BUILD_REPORT_GRACE_MS = 3500;
// Socket.IO 斷線原因中，非使用者／非伺服器主動結束連線的那幾種——用來判斷
// OBS 疊加層斷線是否算「意外事故」該計入遙測。'client namespace disconnect'
// （頁面正常關閉/切換）與 'server namespace disconnect'／'server shutting down'
// （伺服器主動踢除）刻意不算。詳細取捨見呼叫端 socket.on('disconnect', ...) 的註解。
const UNEXPECTED_DISCONNECT_REASONS = new Set(['transport close', 'ping timeout', 'transport error', 'parse error']);

module.exports = function socketHandler(io, {
  runtimeEvidence = defaultRuntimeEvidence,
  getDisplayBuild = () => getDisplayRuntimeBuild(path.join(projectRoot, 'public')).build,
  usageTelemetry = defaultUsageTelemetry,
  createLiveSafety = null,
  onTrackPlayback,
  songKeys,
  christmasEvent,
  getPracticeCleanupClaims,
} = {}) {
  // ─── 全域狀態（單一事實來源，含 state.json 還原）───
  let restoredLive = false;
  const CHRISTMAS_CANDLE_ENABLED = false;
  let christmasCandle = null;
  const cardService = christmasEvent && require('../services/christmas-cards');
  let cardShows;
  const ctx = createAppState(io, {
    onPlaybackState: () => cardShows?.tick(),
    onChristmasSong: cardService && ((track) => christmasCards.active() ? { christmasLine: cardService.backupLine(track).slice(0, 1000) } : {}),
    songKeys,
    onRestoreLiveSession: (active) => { restoredLive = active; },
    onPlaybackIdle: () => christmasCandle?.cancel(),
  });
  ctx.onTrackPlayback = onTrackPlayback;
  ctx.liveSafety = createLiveSafety?.(restoredLive) ?? null;
  const practiceOverlay = createPracticeOverlay({
    onResult: () => cardShows?.result(),
    onPlayingFrame: () => cardShows?.practiceFramePlaying?.(),
    onReset: () => cardShows?.stopLayoutPreview?.(),
  });
  const seasonalOverlays = new Map(SEASONAL_OVERLAYS);
  let christmasReward = null;
  const publishChristmas = (event, payload) => {
    if (typeof io.to === 'function') io.to([CONTROL_ROOM, 'seasonal:christmas']).emit(event, payload);
    else io.emit(event, payload);
  };
  const christmasCards = cardService && cardService.createChristmasCards({
    publish: (event, payload) => {
      if (typeof io.to === 'function') io.to('seasonal:christmas').emit(event, payload);
      else io.emit(event, payload);
    },
  });
  christmasCandle = (CHRISTMAS_CANDLE_ENABLED && christmasEvent)
    ? require('../services/christmas-candle').createChristmasCandle({
      isActive: christmasEvent.isActive,
      isPlaying: () => !!ctx.playState.currentTrack && ctx.playState.isPlaying && clients.controllers.size > 0,
      settings: () => christmasReward.snapshot(),
      publish: (state) => publishChristmas('christmas:candle', state),
    })
    : null;
  const registerChristmas = christmasEvent && require('./handlers/seasonal-event').createSeasonalEventHandlers({
    prefix: 'christmas', service: christmasEvent, endedError: '聖誕活動已結束',
    publish: (_io, ...args) => publishChristmas(...args),
  });
  if (christmasEvent) seasonalOverlays.set('christmas', christmasEvent);
  ctx.onChristmasPlaybackChange = () => christmasCandle?.cancel();

  // ─── 匿名統計：歌詞真的在 OBS 顯示時用的是哪個模板（EULA §7.9(j)，2.4.0 起）───
  // 條件：正在播放、這首有歌詞、正式歌詞輸出（OBS 歌詞來源或 Spout）有連上。面板預覽不算。
  // 一律排到計時器裡做，不在播放事件的處理路徑上多花任何時間。
  let templateShownTimer = null;
  function lyricOutputConnected() {
    for (const client of io.sockets?.sockets?.values?.() || []) {
      if (client && client.connected && LYRIC_OUTPUT_CLIENT_TYPES.has(client.clientType)) return true;
    }
    return false;
  }
  function noteTemplateShown() {
    try {
      const { playState } = ctx;
      const track = playState.currentTrack;
      const hasLyrics = !!track && ((Array.isArray(track.parsedLyrics) && track.parsedLyrics.length > 0)
        || (typeof track.lyrics === 'string' && track.lyrics.trim() !== ''));
      if (!playState.isPlaying || !hasLyrics || !lyricOutputConnected()) return;
      usageTelemetry.recordLyricTemplateShown?.(playState.lyricSettings);
    } catch (_) { /* 統計不影響播放 */ }
  }
  function scheduleTemplateShown() {
    if (templateShownTimer) clearTimeout(templateShownTimer);
    templateShownTimer = setTimeout(() => { templateShownTimer = null; noteTemplateShown(); }, TEMPLATE_SHOWN_DELAY_MS);
    if (typeof templateShownTimer?.unref === 'function') templateShownTimer.unref();
  }
  if (typeof ctx.markTrackPlayed === 'function') {
    const baseMarkTrackPlayed = ctx.markTrackPlayed;
    ctx.markTrackPlayed = (track) => {
      const result = baseMarkTrackPlayed(track);
      scheduleTemplateShown();
      return result;
    };
  }
  // 問題回報只需要「有沒有載入歌、有沒有在播」兩個布林值，不帶歌名。
  runtimeEvidence.setPlaybackProbe?.(() => ({
    trackLoaded: !!ctx.playState.currentTrack,
    playing: !!ctx.playState.isPlaying,
  }));

  // ─── 統一音量：啟動後回填既有歌曲的響度（測試的隔離 downloads 為空 → 自動 no-op）───
  const libraryStore = require('../services/library-store');
  const AudioProcessorService = require('../services/audio-processor');
  const measure = (filename) => AudioProcessorService.measureLoudnessQueued(path.join(downloadsDir, filename));
  const instrumentals = createInstrumentalLoudness({
    downloadsDir, measure, peekEntry: libraryStore.peekEntry, updateMeta: libraryStore.updateMeta,
  });
  function saveSeparation(id, patch) {
    libraryStore.updateMeta(id, patch);
    if (patch.separationStatus === 'done') void instrumentals.lookup(id);
  }
  createLoudnessBackfill({
    playState: ctx.playState,
    persistState: ctx.persistState,
    broadcastState: ctx.broadcastState,
    measure, instrumentals,
    audioExists: libraryStore.audioExists,
    readLibraryFilename: (id) => libraryStore.peekEntry(id)?.filename,
    updateLibraryMeta: libraryStore.updateMeta,
  }).start();

  // ─── AI 人聲分離（實驗性）：job 完成/失敗時寫回 playState.playlist（鐵則 17）───
  require('../services/ai-separation-jobs').wireDependencies({
    io,
    playState: ctx.playState,
    persistState: ctx.persistState,
    broadcastState: ctx.broadcastState,
    updateLibraryMeta: saveSeparation,
  });

  // ─── 音檔遺失後掛回同一筆紀錄（YouTube 重新下載／本機重新匯入），同樣寫回 playState（鐵則 17）───
  require('../services/audio-restore').wireDependencies({
    io,
    onLocalAudioRestored: (restore) => songRequestRelayService?.notifyLocalAudioRestored?.(restore),
    playState: ctx.playState,
    persistState: ctx.persistState,
    broadcastState: ctx.broadcastState,
    trackSyncConfirmed: ctx.trackSyncConfirmed,
  });
  // 程式開著時音檔被刪掉／放回來，面板不用重新整理就會更新「音檔遺失」狀態。
  require('../services/audio-restore').startPresenceWatch();

  // ─── WebGPU 人聲分離（實驗性，§13 musetric 路線）：跟上面 CUDA 路徑平行的另一個引擎，
  // 由 Electron 隱藏視窗以 webgpu-engine client 的身分連進來（見下面 io.on('connection')）。
  const webgpuSeparationJobs = require('../services/webgpu-separation-jobs');
  webgpuSeparationJobs.wireDependencies({
    io,
    playState: ctx.playState,
    persistState: ctx.persistState,
    broadcastState: ctx.broadcastState,
    updateLibraryMeta: saveSeparation,
  });

  // ─── 讓 LyricsEngine 能主動推播（羅馬化完成等後台事件）───
  const { setIo } = require('../services/lyrics-engine');
  setIo(io);

  // ─── 播放模式（server/services/player-mode.js）：自己的佇列與暫存，跟直播清單分開。
  // 開著時 OBS 唯讀端看的是它的投影；黑名單直接用 Twitch 點歌設定那份（存檔走同一條路）。───
  const playerMode = playerModeService.createPlayerMode({
    io,
    ctx,
    dataDir,
    downloadsDir,
    saveRequestSettings: (settings) => persistTwitchRequestSettingsFromService(settings),
  });
  ctx.playerMode = playerMode;
  cardShows = attachShows(io, ctx);
  playerModeService.setActive(playerMode);
  // 播放模式的觀眾點歌：Twitch 點歌那一套的分流（server/services/player-mode-requests.js）。
  const playerRequests = createPlayerRequests({
    getPlayerMode: () => playerMode,
    getTwitchService: () => twitchService,
    // 跟 Twitch 待確認區一樣只送桌面面板（觀眾名字、點歌內容不送手機遙控）。
    emitToControl: (event, payload) => emitToDesktopControllers(event, payload),
  });
  function emitToDesktopControllers(event, payload) {
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit(event, payload);
    }
  }
  ctx.playerRequests = playerRequests;
  // 播放模式的「登入 YouTube Music」（server/services/player-account.js）：狀態變了就重送播放模式狀態。
  // 只送狀態與代碼，cookie 從不離開登入模組。
  const playerAccount = createPlayerAccount({ dataDir, emit: () => ctx.onPlayerAccountChange?.() });
  ctx.playerAccount = playerAccount;
  playerAccountService.setActive(playerAccount);
  setPlayerAccountProvider(playerAccount.provider);
  playerAccount.refreshStatus().catch(() => {});

  // ─── PIN 驗證（握手階段，client 透過 io({ auth: { clientType, pin } }) 傳入）───
  // 未設定 PIN 時完全不擋，跟加這個功能前行為一致。
  io.use((socket, next) => {
    const auth = socket.handshake.auth || {};
    if (!CLIENT_TYPES.has(auth.clientType)) return next(new Error('INVALID_CLIENT_TYPE'));
    socket.clientType = auth.clientType;
    socket.readOnly = PIN_EXEMPT_CLIENT_TYPES.has(auth.clientType);
    const loopback = isLoopbackAddress(socket.handshake.address);
    if (socket.readOnly) {
      const preview = auth.clientType === 'display-preview' || auth.clientType === 'setlist-preview';
      if (loopback || (!preview && deviceAccess.verifySourceToken(auth.sourceToken))) return next();
      return next(new Error('SOURCE_TOKEN_REQUIRED'));
    }
    if (!loopback && !deviceAccess.verifyControllerToken(auth.controllerToken)) return next(new Error('CONTROLLER_PAIRING_REQUIRED'));
    if (!authStore.hasPinFor({ loopback })) return next();
    const key = authRateLimiter.keyForAddress(socket.handshake.address);
    const limit = authRateLimiter.status(key);
    if (!limit.allowed) return next(new Error('PIN_RATE_LIMITED'));
    if (authStore.verifyPin(auth.pin)) {
      authRateLimiter.reset(key);
      return next();
    }
    authRateLimiter.recordFailure(key);
    const err = new Error('PIN_REQUIRED');
    next(err);
  });

  // 改了 PIN（或第一次設定）之後，用舊 PIN（或沒 PIN 時）連進來的遠端控制端不能繼續留著：
  // 改 PIN 多半就是發現不該連進來的人在亂操作。踢掉後它們會用記住的舊 PIN 重連而被擋下。
  // 本機（loopback）的面板與唯讀的 OBS 顯示來源不受影響。
  if (typeof authStore.onPinChanged === 'function') {
    authStore.onPinChanged((kind) => {
      if (kind !== 'set') return;
      const sockets = io.sockets && io.sockets.sockets;
      if (!sockets || typeof sockets.values !== 'function') return;
      for (const socket of sockets.values()) {
        if (socket.readOnly || isLoopbackAddress(socket.handshake && socket.handshake.address)) continue;
        try { socket.disconnect(true); } catch (_) { /* 已斷線 */ }
      }
    });
  }

  // ─── 連線狀態追蹤 ───
  const clients = {
    controllers: new Set(),
    displays: new Set(),
    remotes: new Set(),
    setlists: new Set(),
    prompters: new Set(),
    backLayers: new Set(),
    spoutBackLayers: new Set(),
  };
  // 已回報「在畫了」的後景來源（clients.backLayers 的子集合）；Spout 後景另外一組（spoutBackLayers 的子集合）
  const backLayersReady = new Set();
  const spoutBackLayersReady = new Set();
  function backLayerStatus() {
    return { connected: clients.backLayers.size, ready: backLayersReady.size,
      spoutConnected: clients.spoutBackLayers.size, spoutReady: spoutBackLayersReady.size };
  }
  function emitBackLayerStatus() {
    io.emit('back-layer:status', backLayerStatus());
  }
  const displayBuildReports = new Map();
  const displayConnectedAt = new Map();
  const displayReportTimers = new Map();
  // Twitch 整合在 index.js 建立（需要這裡的 session/控制面板 bridge），建立後再注入。
  // 保持 Twitch service 不依賴 Socket.io 的細節，方便離線時完全不啟動它。
  let twitchService = null;
  let lastTwitchStreamEventId = null;
  // 公開點歌頁中繼服務同樣在 index.js 建立（需要這裡的控制面板 bridge），建立後注入。
  let songRequestRelayService = null;
  // 萬聖節觀眾互動（!trick／!treat、搗蛋獎勵、抽獎）同樣在 index.js 建立後注入。
  let halloweenInteractions = null;
  let halloweenCauldron = null;
  // OBS 互動演出（點歌明信片、揪團感謝）同樣在 index.js 建立後注入。
  let overlayShow = null;

  function getClientCounts() {
    // /display 的指紋必須隨目前 public/ 內容重算；固定 server 啟動當下的值會讓
    // 已重整到新資產的 OBS 被誤判成舊快取。
    const expectedDisplayBuild = getDisplayBuild();
    const now = Date.now();
    let current = 0;
    let stale = 0;
    let pending = 0;
    let unreported = 0;
    for (const id of clients.displays) {
      const report = displayBuildReports.get(id);
      if (report) {
        if (report === expectedDisplayBuild) current++;
        else stale++;
      } else if (now - (displayConnectedAt.get(id) || now) < DISPLAY_BUILD_REPORT_GRACE_MS) {
        pending++;
      } else {
        // 舊版 display.js 尚不會回報 client:build；超過短暫連線等待後才視為需要刷新。
        unreported++;
      }
    }
    return {
      controllers: clients.controllers.size,
      displays: clients.displays.size,
      remotes: clients.remotes.size,
      setlists: clients.setlists.size,
      prompters: clients.prompters.size,
      backLayers: backLayerStatus(),
      total: clients.controllers.size + clients.displays.size + clients.remotes.size + clients.setlists.size + clients.prompters.size,
      displayRuntime: { expectedBuild: expectedDisplayBuild, current, stale, pending, unreported },
      runtimeEvidence: runtimeEvidence.getSnapshot(),
    };
  }

  function emitClientCounts() {
    io.emit('client:counts', getClientCounts());
  }

  function rememberDisplayConnection(socketId) {
    if (displayConnectedAt.has(socketId)) return;
    displayConnectedAt.set(socketId, Date.now());
    const timer = setTimeout(() => {
      displayReportTimers.delete(socketId);
      if (clients.displays.has(socketId) && !displayBuildReports.has(socketId)) emitClientCounts();
    }, DISPLAY_BUILD_REPORT_GRACE_MS);
    // 不讓單純的診斷等待計時器延後程式正常結束或自動更新重啟。
    if (typeof timer.unref === 'function') timer.unref();
    displayReportTimers.set(socketId, timer);
  }

  function forgetDisplayConnection(socketId) {
    displayBuildReports.delete(socketId);
    displayConnectedAt.delete(socketId);
    const timer = displayReportTimers.get(socketId);
    if (timer) clearTimeout(timer);
    displayReportTimers.delete(socketId);
  }

  function startTwitchSession({ startedAt, eventId } = {}) {
    // EventSub 會重送通知；相同 message id 只能重設歌單一次。
    if (eventId && eventId === lastTwitchStreamEventId) return;
    const resolvedStartedAt = Number.isFinite(startedAt) ? startedAt : Date.now();
    ctx.liveSafety?.observeSession({ active: true, source: 'twitch' });
    // 播放模式開著：Twitch 開台不開直播 Session（同一則通知記下來，切回直播後重送也不會補開）。
    if (ctx.playerMode?.isActive?.()) {
      if (eventId) lastTwitchStreamEventId = eventId;
      log.info('播放模式中，Twitch 開台事件不開直播 Session');
      return;
    }
    // 已經在「同一場」Twitch session 裡就不要重設——否則 EventSub 每次重連、
    // 或 refreshLiveState() 的權威對帳（都會走到這裡，且沒有 message id）都會把
    // 已唱歌單清空。Twitch 的 started_at 對同一場直播是固定值，給 60 秒容差即可。
    // 不限 source：同時連 OBS 時，Session 可能是 OBS 先開的（source='obs'），同一場直播的
    // Twitch 開台事件不可把它當成新的一場清空已唱歌單（OBS 那邊的對應判斷見 handlers/setlist.js）。
    const sameStream = ctx.session.startedAt && Math.abs(ctx.session.startedAt - resolvedStartedAt) < 60000;
    if (ctx.session.active && sameStream) {
      if (eventId) lastTwitchStreamEventId = eventId;
      return;
    }
    lastTwitchStreamEventId = eventId || null;
    // 目前這場 Session 比 Twitch 的開台時間還晚開始（直播中途才手動開台）：是同一場直播，
    // 改用 Twitch 的開台時間、已唱歌曲的時間點一起挪，不清空（同 handlers/setlist.js 的 OBS 判斷）。
    if (ctx.session.active && ctx.session.startedAt && resolvedStartedAt < ctx.session.startedAt) {
      const shift = ctx.session.startedAt - resolvedStartedAt;
      ctx.session.songs = ctx.session.songs.map((song) => (song && Number.isFinite(song.offset) ? { ...song, offset: song.offset + shift } : song));
      ctx.session.startedAt = resolvedStartedAt;
      ctx.session.source = 'twitch';
      ctx.emitSetlist();
      ctx.broadcastState();
      ctx.persistState();
      log.info('Twitch 開台時間比目前的 session 更早：沿用同一場、改用 Twitch 的開台時間');
      return;
    }
    // 同一場直播先被收台（漏收、短暫斷線）又回報開台：接回原本的 Session，不清空已唱歌單。
    if (sameStream) {
      ctx.session.active = true;
      ctx.session.source = 'twitch';
      if (ctx.playState.isPlaying && ctx.playState.currentTrack) ctx.recordSessionSong();
      ctx.emitSetlist();
      ctx.broadcastState();
      ctx.persistState();
      log.info('Twitch 開台事件：同一場直播的 session 已接回（保留已唱歌單）');
      return;
    }
    ctx.session.active = true;
    ctx.session.startedAt = resolvedStartedAt;
    ctx.session.source = 'twitch';
    ctx.session.songs = [];
    registerSetlistHandlers.resetPlayedHistory(ctx, { preserveCurrent: true });
    if (ctx.playState.isPlaying && ctx.playState.currentTrack) ctx.recordSessionSong();
    ctx.emitSetlist();
    ctx.broadcastState();
    ctx.persistState();
    log.info(`Twitch 開台事件：session 開始 (${new Date(ctx.session.startedAt).toISOString()})`);
  }

  function stopTwitchSession({ eventId } = {}) {
    if (eventId && eventId === lastTwitchStreamEventId) return;
    lastTwitchStreamEventId = eventId || null;
    ctx.liveSafety?.reportOffline('twitch');
    // 使用者手動停止 session 後又收到延遲的 offline，維持原本狀態即可。
    if (!ctx.session.active || (ctx.session.source && ctx.session.source !== 'twitch')) return;
    ctx.session.active = false;
    ctx.session.source = null;
    ctx.emitSetlist();
    ctx.broadcastState();
    ctx.persistState();
    log.info('Twitch 下播事件：session 結束');
  }

  function dispatchTwitchSongRequest(request) {
    // 觀眾點歌指令實際觸發到這裡，就是這個功能被用到了——不論當下有沒有
    // 控制面板在線接收；沒面板接收是另一個問題，不代表觀眾沒有點歌。
    usageTelemetry.recordFeature('twitch_request');
    // 只交給桌面控制面板：那裡才有既有的 queueYouTubeImport()，可保證 yt-dlp 單工。
    for (const id of [...clients.controllers].reverse()) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) {
        target.emit('twitch:song-request', request);
        return true;
      }
    }
    return false;
  }

  // code review 2026-09-15：原本比照 dispatchTwitchSongRequest 只交給「一個」控制面板
  // ——那是因為 Twitch 匯入要保證只有一份 yt-dlp 佇列在處理，交給多個面板會重工。
  // 公開點歌沒有這個限制（approve/reject 只是操作記憶體陣列），只交給一個面板反而讓
  // 開了第二個分頁/視窗的主播漏掉新請求通知；跟同樣是「本場全部 controller 都要看到」
  // 的 broadcastPublicRequests()／broadcastPublicRequestStatus() 對齊，一律廣播。
  function dispatchPublicSongRequest(request) {
    // 觀眾真的從公開點歌頁送出點歌（EULA §7.9(b)，2.4.0 起）
    usageTelemetry.recordFeature('song_request_page');
    let delivered = false;
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) {
        target.emit('public-request:new', request);
        delivered = true;
      }
    }
    return delivered;
  }

  function syncPublicRequests(socket) {
    if (socket && socket.clientType === 'controller' && songRequestRelayService) {
      socket.emit('public-request:list', songRequestRelayService.getPendingRequests());
      socket.emit('public-request:status', songRequestRelayService.getStatus());
    }
  }

  function broadcastPublicRequests() {
    if (!songRequestRelayService) return;
    const requests = songRequestRelayService.getPendingRequests();
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('public-request:list', requests);
    }
  }

  function broadcastPublicRequestStatus(status) {
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('public-request:status', status);
    }
  }

  // BGM 開關/狀態要讓手機遙控器也看得到（使用者明確要求，跟 Twitch/公開點歌只給桌面
  // controller 不同），所以不比照上面兩個函式限 clientType === 'controller'。
  function syncBgmSettings(socket) {
    if (socket && (socket.clientType === 'controller' || socket.clientType === 'remote')) {
      socket.emit('bgm:settings:update', { ...ctx.playState.bgmSettings });
    }
  }

  function syncTwitchRequests(socket) {
    if (socket && socket.clientType === 'controller' && twitchService) {
      socket.emit('twitch:requests', twitchService.getPendingRequests());
      socket.emit('twitch:history', twitchService.getRequestHistory(80));
      socket.emit('twitch:reply-settings:update', ctx.playState.twitchReplySettings);
      socket.emit('twitch:request-settings:update', ctx.playState.twitchRequestSettings);
      socket.emit('twitch:reward-settings:update', ctx.playState.twitchRewardSettings);
    }
  }

  function broadcastTwitchRequests() {
    if (!twitchService) return;
    const requests = twitchService.getPendingRequests();
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('twitch:requests', requests);
    }
    // 播放模式的待確認區另外送（直播的待確認區不含播放模式收的點歌）。
    playerRequests.broadcast();
  }

  function broadcastTwitchHistory(entries = null) {
    if (!twitchService) return;
    const history = Array.isArray(entries) ? entries : twitchService.getRequestHistory(80);
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('twitch:history', history);
    }
  }

  function dispatchTwitchAdminAction(action) {
    for (const id of [...clients.controllers].reverse()) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) {
        target.emit('twitch:admin-action', action);
        return target.id;
      }
    }
    return null;
  }

  function persistTwitchRequestSettingsFromService(settings) {
    const validation = TwitchRequestSettings.validateSettings(settings);
    if (!validation.ok) return Promise.reject(new Error(validation.errors[0]?.message || 'Twitch 點歌設定格式無效'));
    ctx.playState.twitchRequestSettings = validation.settings;
    if (twitchService && typeof twitchService.setRequestSettings === 'function') twitchService.setRequestSettings(validation.settings);
    io.emit('twitch:request-settings:update', validation.settings);
    // 黑名單也是播放模式的「絕對不播」：正在播的歌被加進去就立刻停。
    ctx.playerMode?.recheckBlacklist();
    return new Promise((resolve, reject) => {
      ctx.persistState((result) => {
        if (result?.ok === false) reject(new Error(result.error || 'Twitch 點歌設定保存失敗'));
        else resolve(validation.settings);
      });
    });
  }

  function expireTwitchSongRequest(requestId) {
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('twitch:song-request:expired', { requestId });
    }
  }

  function closeTwitchSongRequestExternally(payload) {
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('twitch:song-request:closed-externally', payload);
    }
  }

  function cancelTwitchSongRequest(requestId) {
    for (const id of clients.controllers) {
      const target = io.sockets.sockets.get(id);
      if (target && target.connected) target.emit('twitch:song-request:canceled', { requestId });
    }
  }

  io.on('connection', (socket) => {
    if (!socket.readOnly && !isLoopbackAddress(socket.handshake.address)) {
      const disconnectRevoked = () => socket.disconnect(true);
      const unsubscribe = deviceAccess.onControllersRevoked(disconnectRevoked);
      socket.once('disconnect', unsubscribe);
      // Also close the handshake-to-connection window and reject queued packets
      // or tokens evicted by the paired-device limit.
      const stillAuthorized = () => deviceAccess.verifyControllerToken(socket.handshake.auth?.controllerToken);
      if (!stillAuthorized()) { unsubscribe(); disconnectRevoked(); return; }
      socket.use((_packet, next) => {
        if (!stillAuthorized()) { disconnectRevoked(); return; }
        next();
      });
    }
    const counts = getClientCounts();
    log.info(`新連線: ${socket.id} (當前連線: ${counts.total})`);
    let lastStateRequestAt = 0;

    // 疊加層可匿名收資料，但永遠只讀。即使攻擊者冒充 display，也無法呼叫任何寫入事件。
    if (socket.readOnly && typeof socket.use === 'function') {
      socket.use(([event], next) => {
        if (READ_ONLY_EVENTS.has(event)) return next();
        log.warn(`拒絕唯讀客戶端事件: ${socket.clientType}/${event}`);
        next(new Error('READ_ONLY_CLIENT'));
      });
    }

    // ─── 客戶端類型識別（握手時已固定；此事件只保留相容性）──
    socket.on('client:type', (type) => {
      if (type !== socket.clientType) {
        log.warn(`拒絕連線後變更 clientType: ${socket.clientType} -> ${type}`);
        return;
      }
      // 預覽 iframe（display-preview / setlist-preview）刻意不加進任何計數集合：
      // 面板一開就內嵌 3 個歌詞預覽＋2 個歌單預覽，計進去的話連線燈永遠亮、數字永遠不準。
      if (type === 'controller') clients.controllers.add(socket.id);
      else if (type === 'display') {
        clients.displays.add(socket.id);
        rememberDisplayConnection(socket.id);
      }
      else if (type === 'remote') clients.remotes.add(socket.id);
      else if (type === 'setlist') clients.setlists.add(socket.id);
      else if (type === 'prompter') clients.prompters.add(socket.id);
      else if (type === 'display-back') clients.backLayers.add(socket.id);
      else if (type === 'display-spout-back') clients.spoutBackLayers.add(socket.id);
      else if (type === 'webgpu-engine') webgpuSeparationJobs.handleEngineConnected(socket);
      // Room membership is assigned only after the handshake-fixed type is confirmed.
      // All state/media broadcasts below can therefore choose the least-privilege payload.
      if (typeof socket.join === 'function') {
        socket.join(socket.readOnly ? READ_ONLY_ROOM : CONTROL_ROOM);
        registerOverlayShowHandlers.joinOutputRoom(socket);
        if (type === 'christmas') socket.join('seasonal:christmas');
      }
      runtimeEvidence.recordSocketConnected({ socketId: socket.id, clientType: type });
      // 正式 OBS 輸出連線本身就是核心功能使用；面板內預覽不計入。
      if (type === 'display' || type === 'setlist') {
        usageTelemetry.markCoreUsed().catch((error) => log.warn(`匿名使用統計標記失敗：${error.message}`));
        usageTelemetry.recordFeature(type === 'display' ? 'obs_display' : 'obs_setlist');
        if (type === 'setlist' && ctx.effSetlistStore(ctx.playState.setlistLayout)?.displayMode === 'single') {
          usageTelemetry.recordFeature('setlist_single_mode');
        }
      }
      // 手機遙控連上（PIN 已驗證過才能連到這裡）本身就是使用了這個功能，
      // 不需要等它送出第一個指令才算——跟上面 display/setlist 的判斷邏輯一致。
      if (type === 'remote') usageTelemetry.recordFeature('remote_control');
      // 2.4.0 起（EULA §7.9(b)）：跟唱視圖、Spout 歌詞輸出、OBS 觀眾演出來源連上就是在用。
      // 面板內的預覽不算（它們是 *-preview 類型，不會走到這裡）。
      const connectedFeature = CONNECTED_CLIENT_FEATURES[type];
      if (connectedFeature) usageTelemetry.recordFeature(connectedFeature);

      // 疊加層一連上就先告訴它該用哪個語言：頁面自己只能解析 ?lang=／自己的
      // localStorage，而 OBS 是另一個瀏覽器 profile，讀不到面板選的語言。
      // 面板內的預覽 iframe 也要收，預覽才會跟正式來源顯示同一種語言。
      // controller 也收：面板要用 mode 還原「OBS 顯示語言」選單的選項（不會動面板自己的語言）。
      if (type === 'controller' || type === 'display' || type === 'display-spout' || type === 'display-preview' || type === 'display-back'
        || type === 'display-spout-back' || type === 'setlist' || type === 'setlist-preview' || type === 'practice-overlay' || type === AUDIENCE_CLIENT_TYPE || seasonalOverlays.has(type)) {
        socket.emit('obs-locale:update', {
          mode: ctx.playState.obsLocale,
          panelLocale: ctx.playState.panelLocale,
          locale: obsLocaleUtil.effectiveLocale(ctx.playState.obsLocale, ctx.playState.panelLocale),
        });
      }
      // 顯示端發送完整恢復狀態（含歌詞），而非基本狀態；預覽 iframe 吃跟正式來源一樣的資料
      if (type === 'display' || type === 'display-spout' || type === 'display-preview' || type === 'display-back' || type === 'display-spout-back') {
        socket.emit('state:recovery', ctx.getReadOnlyState());
      } else if (type === 'setlist' || type === 'setlist-preview') {
        socket.emit('setlist:update', ctx.getReadOnlySetlistPayload());
        // 歌單頁也需要 lyricSettings（簡轉繁等）：setlist:update 只有清單資料沒有這塊，
        // 過去只能等某個無關操作觸發 broadcastState() 才會補到，OBS 剛載入來源時吃不到設定。
        socket.emit('state:sync', ctx.getReadOnlyState());
      } else if (seasonalOverlays.has(type)) {
        const seasonal = seasonalOverlays.get(type);
        socket.emit(ctx.playState.emergencyHide ? 'emergency:hide' : 'emergency:show');
        if (seasonal.isActive()) {
          // 謝幕名單的「糖果王」要用到排行，必須比 update 先到：?autoplay=1 收到第一份 update 就開始捲。
          if (type === 'halloween' && halloweenInteractions) socket.emit('halloween:board', halloweenInteractions.board());
          socket.emit(`${type}:update`, seasonal.snapshot());
          if (type === 'christmas') {
            if (christmasCandle) socket.emit('christmas:candle', christmasCandle.snapshot());
            socket.emit('christmas:cards:overlay', christmasCards.overlay());
          }
        } else socket.emit(`${type}:ended`);
      } else if (type === 'practice-overlay') {
        // 練唱疊加層不需要整份 state：只要目前的練唱歌曲、外觀與時鐘
        practiceOverlay.greet(socket);
        // Sync the gate before the source can receive its first card.
        socket.emit(ctx.playState.emergencyHide ? 'emergency:hide' : 'emergency:show');
        cardShows.connect(socket);
      } else if (type !== 'webgpu-engine' && type !== AUDIENCE_CLIENT_TYPE) {
        // webgpu-engine 不需要完整 state（歌詞、播放清單等）——它只回應伺服器主動
        // 派發的 webgpu:job:start，不需要自己知道目前播放狀態，省一份無用的大 payload。
        socket.emit('state:sync', ctx.getPublicState());
      }
      // 啟動時的 state.json 恢復發生在任何瀏覽器連線之前；延遲到第一個桌面面板完成
      // client:type 註冊後再提示，避免 io.emit 太早而靜默遺失。OBS 疊加層不顯示管理警告。
      if (type === 'controller') {
        const startupAlert = stateStore.consumeStartupAlert();
        if (startupAlert) socket.emit('server:alert', startupAlert);
      }
      // 手機遙控一連上就知道桌面是不是在播放模式（是的話它只顯示提示、不送直播操作）。
      if (type === 'remote') socket.emit('player:mode', { mode: playerMode.mode() });
      syncTwitchRequests(socket);
      syncPublicRequests(socket);
      syncBgmSettings(socket);
      // 前景頁（歌詞來源、Spout 輸出）與面板一連上就要知道目前有沒有後景頁在畫
      if (type === 'display' || type === 'display-spout' || type === 'controller') socket.emit('back-layer:status', backLayerStatus());
      if (type === 'display-back' || type === 'display-spout-back') emitBackLayerStatus();
      const c = getClientCounts();
      emitClientCounts();
      log.info(`${socket.id} 註冊為 ${type} (controllers: ${c.controllers}, displays: ${c.displays}, remotes: ${c.remotes}, setlists: ${c.setlists})`);
    });

    // 只有正式 OBS 歌詞來源納入診斷；面板內的 display-preview 不應讓連線燈或警告變化。
    socket.on('client:build', (data) => {
      if (socket.clientType !== 'display' && socket.clientType !== 'display-spout') return;
      const build = typeof data?.displayBuild === 'string' ? data.displayBuild.toLowerCase() : '';
      if (!/^[a-f0-9]{12,64}$/.test(build)) return;
      displayBuildReports.set(socket.id, build);
      const timer = displayReportTimers.get(socket.id);
      if (timer) clearTimeout(timer);
      displayReportTimers.delete(socket.id);
      emitClientCounts();
    });

    // 文字PV 後景頁：模板掛好（ready:true）／卸下（false）。只接受後景來源本身送的（OBS 後景與 Spout 後景各記各的）。
    socket.on('back-layer:ready', (data) => {
      const spout = socket.clientType === 'display-spout-back';
      const members = spout ? clients.spoutBackLayers : clients.backLayers;
      const readySet = spout ? spoutBackLayersReady : backLayersReady;
      if ((socket.clientType !== 'display-back' && !spout) || !members.has(socket.id)) return;
      const ready = !!(data && data.ready === true);
      if (ready === readySet.has(socket.id)) return;
      if (ready) readySet.add(socket.id); else readySet.delete(socket.id);
      emitBackLayerStatus();
      emitClientCounts();
    });

    // Setlist 外觀與清單改為按需取得：控制面板在連線完成後請求，
    // 避免初始 state:sync 後緊接大型第二包造成其他角色的握手壅塞。
    socket.on('setlist:get', (_data, ack) => {
      const data = socket.readOnly ? ctx.getReadOnlySetlistPayload() : ctx.setlistPayload();
      if (typeof ack === 'function') ack(data);
      else socket.emit('setlist:update', data);
    });

    // ─── OBS 顯示頁面狀態恢復請求 ───
    socket.on('state:request', () => {
      const now = Date.now();
      if (now - lastStateRequestAt < STATE_REQUEST_MIN_INTERVAL_MS) {
        log.warn(`狀態恢復請求過於頻繁，已忽略: ${socket.id}`);
        return;
      }
      lastStateRequestAt = now;
      log.info(`狀態恢復請求: ${socket.id}`);
      socket.emit('state:recovery', socket.readOnly ? ctx.getReadOnlyState() : ctx.getFullRecoveryState());
    });

    // ─── WebGPU 分離引擎回報（見上方 wireDependencies 註解）───
    // 每個 handler 內部都會再驗證真的是目前認定的 engine socket、jobId 對得上，
    // 這裡不用另外擋——READ_ONLY_EVENTS 只決定「能不能送這個事件名稱」，
    // 不代表送的內容會被信任。
    // webgpu:job:result 已經改成 HTTP multipart 上傳（見 api.js 的
    // POST /webgpu-separation/result/:jobId 與 webgpu-separation-jobs.js 的
    // finishJobWithResult 註解），不再是 socket 事件。
    socket.on('webgpu:job:progress', (payload) => webgpuSeparationJobs.handleProgress(socket, payload));
    socket.on('webgpu:job:error', (payload) => webgpuSeparationJobs.handleError(socket, payload));
    socket.on('webgpu:job:device-lost', (payload) => webgpuSeparationJobs.handleDeviceLost(socket, payload));

    // ─── OBS 顯示端字型解析探針回報（診斷用，heuristic）───
    // display 端量測「設定的字型名稱有沒有被系統解析到」，探不到就送這個事件。
    // 這裡只做：驗 payload 形狀 → per-socket rate limit → 原樣轉送給控制端顯示提示。
    // 不寫 state、不持久化、不呼叫 broadcastState()、不接任何控制 handler。
    socket.on('font-probe:report', (payload) => {
      if (socket.clientType !== 'display') return; // preview / spout / setlist 不回報
      if (!payload || typeof payload !== 'object') return;
      const now = Date.now();
      if (now - (socket._fontProbeReportAt || 0) < FONT_PROBE_REPORT_MIN_INTERVAL_MS) return;
      socket._fontProbeReportAt = now;
      const name = typeof payload.name === 'string' ? payload.name.slice(0, 80) : '';
      emitToControlClients(io, 'font-probe:warning', { name, ts: now });
    });

    // ─── 客製歌詞模板出錯回報（診斷用）───
    // 歌詞頁已經自己退回經典疊層；這裡只驗形狀、限流、轉送給控制端，不改 state。
    socket.on('custom-template:fault', (payload) => {
      if (!['display', 'display-spout', 'display-preview'].includes(socket.clientType)) return;
      if (!payload || typeof payload !== 'object') return;
      const now = Date.now();
      if (now - (socket._customTemplateFaultAt || 0) < 2000) return;
      socket._customTemplateFaultAt = now;
      const id = typeof payload.id === 'string' && /^x-[a-z0-9-]{1,46}$/.test(payload.id) ? payload.id : '';
      if (!id) return;
      const phase = ['load', 'api-version', 'mount', 'lifecycle', 'slow'].includes(payload.phase) ? payload.phase : 'lifecycle';
      const message = typeof payload.message === 'string' ? payload.message.replace(/[\u0000-\u001f]+/g, ' ').slice(0, 200) : '';
      log.warn(`客製模板出錯已退回經典疊層: ${id} (${phase}) ${message}`);
      emitToControlClients(io, 'custom-template:fault', { id, phase, message, source: socket.clientType, ts: now });
    });

    // OBS 顯示端（唯讀）：連上就給觀眾演出的設定，有開全畫面演出時先把舞台載好。只送設定，不掛事件。
    registerOverlayShowHandlers.sendSettingsToDisplay(socket, overlayShow);

    // ─── 各領域事件：只有通過控制權限的 controller/remote 才掛寫入 handler ───
    // 只看事件名稱，不讀取歌曲、歌詞或其他 payload；同一 UTC 日最多嘗試傳送一次。
    if (!socket.readOnly && typeof socket.onAny === 'function') {
      socket.onAny((event) => {
        if (!CORE_USAGE_EVENTS.has(event)) return;
        if (event === 'play:track') macBetaDiagnostics.milestone('playback_start');
        // 播放中換了模板或設定：等它套上去再看一次用的是哪個（2.4.0 起）
        if (event === 'lyric-settings:update' && ctx.playState.isPlaying) scheduleTemplateShown();
        usageTelemetry.markCoreUsed().catch((error) => log.warn(`匿名使用統計標記失敗：${error.message}`));
        const feature = CORE_USAGE_FEATURE_BY_EVENT[event];
        if (feature) usageTelemetry.recordFeature(feature);
      });
    }
    if (!socket.readOnly) {
      registerPlaybackHandlers(io, socket, ctx);
      socket.on('play:instrumental-loudness', async (id, ack) => {
        if (typeof ack !== 'function') return;
        if (socket.clientType !== 'controller' || typeof id !== 'string') return ack(null);
        ack(await instrumentals.lookup(id));
      });
      // 播放模式的事件，以及它的 socket.use 守門（中介層在任何事件處理之前跑，跟註冊順序無關）。
      registerPlayerModeHandlers(io, socket, { getPlayerMode: () => playerMode, getPlayerRequests: () => playerRequests });
      registerLyricsHandlers(io, socket, ctx);
      registerPlaylistHandlers(io, socket, ctx, {
        onPlaylistChanged: () => songRequestRelayService?.notifyCatalogMayHaveChanged(),
      });
      registerLibraryHandlers(io, socket, ctx, {
        onSavedPlaylistsChanged: () => songRequestRelayService?.notifyCatalogMayHaveChanged(),
        onLibraryChanged: () => songRequestRelayService?.notifyCatalogMayHaveChanged(),
        isPlayerModePlaying: () => playerMode.isPlaying(),
        getPracticeCleanupClaims,
      });
      registerSongNotesHandlers(io, socket);
      registerSetlistHandlers(io, socket, ctx);
      registerObsLocaleHandlers(io, socket, ctx, cardShows.refreshDefaults);
      registerTwitchHandlers(io, socket, ctx, { getTwitchService: () => twitchService, cardShows });
      registerPublicRequestHandlers(io, socket, ctx, { getRelayService: () => songRequestRelayService });
      registerBgmHandlers(io, socket, ctx, {
        onMembershipChanged: () => songRequestRelayService?.notifyCatalogMayHaveChanged(),
      });
      registerOverlayShowHandlers(io, socket, { getOverlayShow: () => overlayShow });
      registerMoonEventHandlers(io, socket);
      registerChristmas?.(io, socket);
      if (!christmasEvent && socket.clientType === 'controller') {
        // 聖誕活動暫緩：面板問的時候直接回「沒開」，入口維持隱藏，也不會因為等不到回覆而跳錯誤
        socket.on('christmas:get', (_data, ack) => { if (typeof ack === 'function') ack({ ok: false, held: true }); });
      }
      if (christmasCards) require('./handlers/christmas-cards').registerChristmasCards(socket, ctx, christmasCards);
      if (CHRISTMAS_CANDLE_ENABLED && socket.clientType === 'controller' && christmasEvent?.isActive()) {
        socket.on('christmas:candle:get', (_data, ack) => {
          if (typeof ack === 'function') ack(christmasReward.snapshot());
        });
        socket.on('christmas:candle:config', async (data, ack) => {
          const result = await christmasReward.configure(data);
          if (typeof ack === 'function') ack(result);
        });
        socket.on('christmas:candle:trigger', (_data, ack) => {
          const result = christmasCandle.trigger();
          if (typeof ack === 'function') ack(result);
        });
        socket.on('christmas:candle:cancel', (data) => {
          if (data?.id === christmasCandle.snapshot()?.id) christmasCandle.cancel();
        });
      }
      // 練唱 OBS 疊加層：只有桌面面板能送；伺服器驗證後只轉給 practice-overlay 房間（不廣播給 /display）
      if (socket.clientType === 'controller') {
        socket.on('practice:overlay', (message) => practiceOverlay.handle(io, socket, message));
        registerPracticeCards(io, socket, undefined, cardShows);
        socket.on('practice:style:get', (_data, ack) => { if (typeof ack === 'function') ack({ ok: true, style: practiceOverlay.getStyle() }); });
        // 練唱結算 → 匿名每日統計的分數區間（EULA §7.9(g)）。只取三個欄位，其餘一律忽略；
        // 是否收、收哪一格由 usage-telemetry 判斷（關閉統計或尚未同意 2.1.0 時什麼都不記）。
        socket.on('practice:scored', (data) => {
          if (!data || typeof data !== 'object' || Array.isArray(data)) return;
          usageTelemetry.recordPracticeScore({ source: data.source, score: data.score, seconds: data.seconds, scoreMode: data.scoreMode });
        });
        socket.on('practice:verdict', (data) => {
          if (!data || typeof data !== 'object' || Array.isArray(data)) return;
          usageTelemetry.recordPracticeVerdict({ verdict: data.verdict, scoreMode: data.scoreMode });
        });
        // 只有面板自己知道有沒有發生的功能（雙路音訊、練唱、直播預檢、快捷模板），由面板
        // 回報名字。只收 telemetry-fields.js 的 PANEL_REPORTED_FEATURES，其他一律忽略。
        socket.on('usage:feature', (data) => {
          const name = data && typeof data === 'object' ? data.name : null;
          if (!telemetryFields.PANEL_REPORTED_FEATURES.includes(name)) return;
          usageTelemetry.recordFeature(name);
        });
        // Live Stage 與混音的成敗、事故、舞台：每個值都由 recordPanelReport 對封閉清單，其餘丟掉。
        socket.on('usage:report', (data) => { usageTelemetry.recordPanelReport(data); });
      }
      registerHalloweenEventHandlers(io, socket, { getInteractions: () => halloweenInteractions, getCauldron: () => halloweenCauldron });
    }

    // ─── 斷線處理 ───
    // OBS 重整或卸載歌單時，瀏覽器會送 WebSocket 1001。Engine.IO 轉成 transport close
    // 時會丟掉代碼，必須在它的 close 監聽器之前辨識。沒有代碼時仍按原本的斷線原因判斷。
    let setlistClosedNormally = false;
    if (socket.clientType === 'setlist') {
      const watchClose = (transport) => {
        if (transport?.name !== 'websocket') return;
        transport.socket?.prependOnceListener?.('close', (code) => {
          setlistClosedNormally = code === 1000 || code === 1001;
        });
      };
      watchClose(socket.conn?.transport);
      if (socket.conn?.transport?.name === 'polling') socket.conn.once?.('upgrade', watchClose);
    }
    socket.on('disconnect', (reason) => {
      runtimeEvidence.recordSocketDisconnected({ socketId: socket.id });
      if (clients.controllers.delete(socket.id) && !clients.controllers.size) christmasCandle?.cancel();
      clients.displays.delete(socket.id);
      clients.remotes.delete(socket.id);
      clients.setlists.delete(socket.id);
      clients.prompters.delete(socket.id);
      const hadBackLayer = clients.backLayers.delete(socket.id) || clients.spoutBackLayers.delete(socket.id);
      backLayersReady.delete(socket.id);
      spoutBackLayersReady.delete(socket.id);
      if (hadBackLayer) emitBackLayerStatus();
      forgetDisplayConnection(socket.id);
      webgpuSeparationJobs.handleEngineDisconnected(socket.id);
      practiceOverlay.disconnect(io, socket.id);
      cardShows.disconnect(socket);
      const c = getClientCounts();
      emitClientCounts();
      log.info(`斷線: ${socket.id} (${socket.clientType || 'unknown'}, 原因: ${reason}) (剩餘連線: ${c.total})`);

      // 正常關閉只排除歌單的 transport close。逾時、傳輸錯誤及解析錯誤仍是事故。
      if (UNEXPECTED_DISCONNECT_REASONS.has(reason) && !(reason === 'transport close' && setlistClosedNormally)) {
        if (socket.clientType === 'display') usageTelemetry.recordIncident('obs_display_disconnect');
        else if (socket.clientType === 'setlist') usageTelemetry.recordIncident('obs_setlist_disconnect');
      }
    });
  });

  return {
    liveSafety: ctx.liveSafety,
    pauseAfterRendererLoss() {
      const { playState } = ctx;
      christmasCandle?.cancel();
      playState.rendererRecoveryPending = true;
      playState.isPlaying = false;
      playState.bgmSettings.playing = false;
      playState.lastStateUpdateTimestamp = Date.now();
      ctx.overlayShow?.setSongState?.(false, 'pause');
      io.emit('play:toggle', { playing: false, _originSocketId: null, _originClientType: null });
      if (ctx.playerMode?.isActive()) ctx.playerMode.toggle(false);
      ctx.emitSetlist();
      ctx.broadcastState();
      return { paused: true };
    },
    releaseRendererRecovery() {
      ctx.playState.rendererRecoveryPending = false;
      ctx.broadcastState();
      return { released: true };
    },
    command: createDeckCommands(io, ctx),
    playerMode,
    isPlaybackActive: () => !!ctx.playState.isPlaying || !!playerMode?.isPlaying?.(),
    getState: ctx.getPublicState,
    getPanelLocale: () => ctx.playState.panelLocale,
    getFeedbackDisplaySummary: () => ({
      lyricTemplate: ctx.playState.style || '',
      setlistLayout: ctx.playState.setlistLayout || '',
      setlistDisplayMode: ctx.effSetlistStore(ctx.playState.setlistLayout)?.displayMode === 'single' ? 'single' : 'full',
    }),
    triggerChristmasCandle: (name) => (christmasCandle ? christmasCandle.trigger(name) : { ok: false, reason: 'disabled' }),
    setChristmasReward(service) { christmasReward = service; },
    addChristmasDonation(event) {
      const result = christmasEvent.addOrder(event);
      if (result.ok) {
        usageTelemetry.recordFeature('christmas_event');
        publishChristmas('christmas:update', result.state);
      }
    },
    onSongKeyUpdate: ctx.onSongKeyUpdate,
    // 歌曲庫背景重洗歌詞後，播放清單／目前歌曲裡同一首的副本一起換掉（鐵則 17：
    // 不同步的話下次存檔或廣播會用舊快照蓋回去）。不廣播：避免 OBS 重跑入場動畫，
    // 下一次正常同步就會帶到。匯入歌單可能保留同一首歌的不同版本，只同步真正改過的那份。
    replaceTrackParsedLyrics(trackId, parsedLyrics, previous) {
      if (typeof previous?.lyrics !== 'string' || !Array.isArray(previous.parsedLyrics)) return 0;
      const { playState } = ctx;
      let touched = 0;
      let previousLines;
      const tracks = [playState.currentTrack, ...(Array.isArray(playState.playlist) ? playState.playlist : [])];
      for (const t of new Set(tracks)) {
        if (!t || t.id !== trackId || t.lyrics !== previous.lyrics || t.lyricsType !== previous.lyricsType
          || (t.lyricsSource || null) !== (previous.source || null)) continue;
        const currentLines = t.parsedLyrics;
        if (!Array.isArray(currentLines) || currentLines.length !== previous.parsedLyrics.length) continue;
        // Socket/import copies normalize empty fields. Preserve edited lyrics/timing/phonetics
        // even when the source and original text still match.
        if (currentLines !== previous.parsedLyrics) {
          previousLines ??= sanitizeParsedLyrics(previous.parsedLyrics);
          if (previousLines.length !== currentLines.length
            || !isDeepStrictEqual(sanitizeParsedLyrics(currentLines), previousLines)) continue;
        }
        t.parsedLyrics = parsedLyrics.map((line) => ({ ...line }));
        touched++;
      }
      if (touched) ctx.persistState();
      return touched;
    },
    // 歌詞選擇器／換來源選的歌詞另存在 state 的 manualLyricsCache，播放時優先於歌曲庫，
    // 還會在播放時寫回歌曲庫。重洗只洗歌曲庫的話，第一次播放就被這份舊的蓋回去。
    listManualLyrics() {
      return [...ctx.manualLyricsCache].map(([id, entry]) => ({ id, ...entry }));
    },
    replaceManualParsedLyrics(trackId, parsedLyrics, expected) {
      const entry = ctx.manualLyricsCache.get(trackId);
      // 分批重洗讓出事件迴圈後，保留期間選定的新歌詞或剛完成的羅馬化。
      if (!entry || entry.lyrics !== expected.lyrics || entry.lyricsType !== expected.lyricsType
        || entry.source !== expected.source || entry.edited !== expected.edited
        || entry.parsedLyrics !== expected.parsedLyrics) return false;
      ctx.manualLyricsCache.set(trackId, { ...entry, parsedLyrics: parsedLyrics.map((line) => ({ ...line })) });
      ctx.persistState();
      return true;
    },
    // 練唱音高分析用：畫面上顯示的那份歌詞（手動覆蓋優先）＋這首歌的歌詞偏移。
    getPracticeLyrics(trackId) {
      const manual = ctx.getEffectiveLyrics(trackId);
      const entry = manual ? null : require('../services/library-store').getEntry(trackId);
      const lines = (manual && Array.isArray(manual.parsedLyrics) && manual.parsedLyrics)
        || (entry && Array.isArray(entry.parsedLyrics) && entry.parsedLyrics) || [];
      return { lines, offsetMs: ctx.trackOffsets.get(trackId) || 0 };
    },
    startTwitchSession,
    stopTwitchSession,
    dispatchTwitchSongRequest,
    dispatchTwitchAdminAction,
    expireTwitchSongRequest,
    cancelTwitchSongRequest,
    closeTwitchSongRequestExternally,
    broadcastTwitchRequests,
    broadcastTwitchHistory,
    persistTwitchRequestSettingsFromService,
    // 客製模板更新後：如果它正在使用，依新版的設定宣告重新整理「模板自己的設定」並廣播。
    refreshCustomTemplateSettings(id) {
      const ls = ctx.playState.lyricSettings;
      if (!ls || ls.template !== id) return false;
      require('../services/custom-template-store').getCustomTemplateStore().finalizeLyricSettings(ls);
      io.emit('lyric-settings:update', ls);
      ctx.persistState();
      return true;
    },
    // 客製模板被移除：正在使用就退回經典疊層（換成經典的快照），並丟掉它的設定快照。
    dropCustomTemplate(id) {
      const ls = ctx.playState.lyricSettings;
      if (!ls) return false;
      let changed = false;
      if (ls.lyricTemplateSettings && ls.lyricTemplateSettings[id]) {
        delete ls.lyricTemplateSettings[id];
        changed = true;
      }
      if (ls.template === id) {
        const classic = (ls.lyricTemplateSettings && ls.lyricTemplateSettings.classic) || {};
        Object.assign(ls, classic, { template: 'classic' });
        delete ls.customOptions;
        changed = true;
      }
      if (!changed) return false;
      io.emit('lyric-settings:update', ls);
      ctx.persistState();
      return true;
    },
    setHalloweenInteractions(service) {
      halloweenInteractions = service;
    },
    setHalloweenCauldron(service) {
      halloweenCauldron = service;
    },
    setOverlayShow(service) {
      overlayShow = service;
      ctx.overlayShow = service;
    },
    setTwitchService(service) {
      twitchService = service;
      if (service && typeof service.setRequestRouter === 'function') service.setRequestRouter(() => playerRequests.route());
      if (service && typeof service.setReplySettings === 'function') service.setReplySettings(ctx.playState.twitchReplySettings);
      if (service && typeof service.setRequestSettings === 'function') service.setRequestSettings(ctx.playState.twitchRequestSettings);
      if (service && typeof service.setRewardSettings === 'function') service.setRewardSettings(ctx.playState.twitchRewardSettings);
      if (service && typeof service.status === 'function') runtimeEvidence.recordTwitchStatus(service.status());
    },
    recordTwitchStatus(status) {
      runtimeEvidence.recordTwitchStatus(status);
      emitClientCounts();
    },
    dispatchPublicSongRequest,
    broadcastPublicRequests,
    setSongRequestRelayService(service) {
      songRequestRelayService = service;
    },
    recordPublicRequestStatus(status) {
      broadcastPublicRequestStatus(status);
    },
  };
};
