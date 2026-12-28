'use strict';

/**
 * 公開點歌頁中繼客戶端。
 *
 * 本機 Elitesand Pro 只建立「向外」的 WebSocket 連線到 Cloudflare Worker + Durable Object
 * （docs/PUBLIC-SONG-REQUEST-PLAN.md）；本機從不開放任何入站 port 給公開觀眾。連線後：
 * - 推送目前公開的歌單快照（只含 id/title/artist/duration，不含檔名、路徑或 YouTube 網址）。
 * - 接收觀眾送出的點歌請求，放進本機 pendingRequests，交給控制面板人工核准。
 * - 核准／拒絕都只是本機決定；不會把結果回報給觀眾（比照 Twitch 聊天室單向確認模型，
 *   觀眾頁面只會看到「已送出，等待主播確認」）。
 *
 * 未啟用（config.songRequestRelayEnabled === false 或面板沒開啟）時完全零外連，
 * 比照 twitch-service.js「未填 clientId 時閒置」的既有精神。
 */
const crypto = require('crypto');
const fetch = require('node-fetch');
const QRCode = require('qrcode');
const { createLogger } = require('../utils/logger');
const defaultStore = require('./song-request-relay-store');
const defaultSavedPlaylists = require('./saved-playlists');
const defaultLibraryStore = require('./library-store');
const defaultBgmPlaylist = require('./bgm-playlist');
const { reconnectDelay, websocketCtor } = require('../utils/ws-reconnect');

const log = createLogger('SongRequestRelay');

const CONNECT_WATCHDOG_MS = 15000;
const REGISTER_TIMEOUT_MS = 10000;
const MAX_PENDING_REQUESTS = 20;
const MAX_CATALOG_TRACKS = 2000; // 對齊 MAX_PLAYLIST_SIZE / saved-playlists 的既有上限
const CATALOG_PUSH_DEBOUNCE_MS = 2000;
const ALL_CATALOG_PLAYLIST_ID = '__all-library__';
// 跟 cloud/song-request-relay/src/worker.js 的 SLUG_PATTERN 保持一致：格式錯誤先在本機擋掉，
// 不用等一趟網路才知道。
const CUSTOM_SLUG_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
// 2026-09-17：自訂網址沒有帳號系統可以事後收回（見 memory: commercial-direction-pivot），
// 使用者手滑改來改去會永久佔用一堆沒人用的字串。一輩子（這台安裝）只給 3 次機會，
// 逼使用者慎選，而不是無限重試。
const MAX_CUSTOM_SLUG_ATTEMPTS = 3;

function wsUrlFromHttp(httpUrl) {
  return String(httpUrl || '').replace(/^http/i, 'ws').replace(/\/+$/, '');
}

function relayEnabledByConfig(config) {
  return config?.songRequestRelayEnabled === true
    && typeof config?.songRequestRelayUrl === 'string'
    && /^https:\/\//i.test(config.songRequestRelayUrl);
}

function relayConfigError(config) {
  if (!config || typeof config.songRequestRelayUrl !== 'string' || !/^https:\/\//i.test(config.songRequestRelayUrl)) {
    return '公開點歌頁尚未設定中繼網址（server/config.js 的 songRequestRelayUrl）';
  }
  if (config.songRequestRelayEnabled !== true) {
    return '公開點歌頁已在 server/config.js 中停用（songRequestRelayEnabled）';
  }
  return '';
}

function sanitizeCatalogTrack(entry) {
  return {
    id: String(entry.id),
    title: String(entry.title || '').slice(0, 200),
    artist: String(entry.artist || '').slice(0, 200),
    duration: Number.isFinite(entry.duration) ? Math.max(0, Math.round(entry.duration)) : 0,
  };
}

function newRequestId() {
  return crypto.randomBytes(8).toString('hex');
}

class SongRequestRelayService {
  constructor({
    config,
    store = defaultStore,
    savedPlaylists = defaultSavedPlaylists,
    libraryStore = defaultLibraryStore,
    bgmPlaylist = defaultBgmPlaylist,
    buildTrackFromEntry,
    fetchImpl = fetch,
    onSongRequest = () => {},
    onStatusChange = () => {},
    onPendingRequestsChanged = () => {},
    onQueueFull = () => {},
    onPendingStorageFailure = () => {},
    timers = globalThis,
    random = Math.random,
    createWebSocket = websocketCtor,
  } = {}) {
    this.config = config;
    this.store = store;
    this.savedPlaylists = savedPlaylists;
    this.libraryStore = libraryStore;
    this.bgmPlaylist = bgmPlaylist;
    this.buildTrackFromEntry = buildTrackFromEntry;
    this.fetchImpl = fetchImpl;
    this.onSongRequest = onSongRequest;
    this.onStatusChange = onStatusChange;
    this.onPendingRequestsChanged = onPendingRequestsChanged;
    this.onQueueFull = onQueueFull;
    this.onPendingStorageFailure = onPendingStorageFailure;
    this.pendingStorageFailureReported = false;
    this.timers = timers;
    this.random = random;
    this.createWebSocket = createWebSocket;

    this.state = store.load();
    // code review 2026-09-15：原本永遠是空陣列，重開程式（更新、當機、手動重啟）會讓
    // 所有還沒核准的觀眾請求悄悄消失，主播跟觀眾都不知道——跟 Twitch 那邊的待確認
    // 點歌（有落地到 twitch-requests.json）不一致。用 typeof 判斷是因為現有測試傳的
    // 假 store 只實作 load/save，沒有這兩個新方法，維持「沒提供就當沒有持久化」。
    this.pendingRequests = typeof store.loadPending === 'function' ? store.loadPending() : [];
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.reconnectAttempt = 0;
    this.reconnectSuppressed = false;
    this.reconnectTimer = null;
    this.connectWatchdog = null;
    this.catalogPushTimer = null;
    this.catalogRestores = null;
    this.started = false;
    this.stopped = true;
    this._qrDataUrl = '';
    this._qrForSlug = '';
    this._registerInFlight = null;
  }

  // ─── 生命週期 ───

  start() {
    this.started = true;
    this.stopped = false;
    this.reconnectSuppressed = false;
    // 公開點歌是直播主每次開台前的明確選擇，不把上次的啟用狀態帶進新程序。
    // 分享網址、密鑰與公開歌單仍保留，直播主只需要手動重新打開開關即可。
    if (this.state.enabled) {
      this.state.enabled = false;
      this._persist();
    }
    this._emitStatus();
  }

  stop({ retryUnsavedPending = false } = {}) {
    this.stopped = true;
    this.started = false;
    this._clearReconnectTimer();
    this._clearConnectWatchdog();
    if (this.ws) {
      try { this.ws.close(); } catch (_) { /* best effort */ }
      this.ws = null;
    }
    this.connected = false;
    this.connecting = false;
    // Only application shutdown retries a known failed write. Use the
    // current queue, never the snapshot from the failed decision.
    if (retryUnsavedPending && this.pendingStorageFailureReported) this._persistPending();
    this._emitStatus();
  }

  // ─── 面板操作 ───

  async enable() {
    if (!relayEnabledByConfig(this.config)) {
      return { ok: false, error: relayConfigError(this.config) };
    }
    if (!this.state.publicSlug || !this.state.secret) {
      // code review 2026-09-15：兩個幾乎同時抵達的 enable()（雙擊、兩個面板分頁）
      // 原本會各自呼叫 _register()，各自向中繼要一組全新 slug/secret，兩個房間都建了、
      // 最後存檔的那組贏，另一組變成沒人知道的孤兒房間。让並行呼叫共用同一個
      // 進行中的 _register() promise，只真的註冊一次。
      this._registerInFlight = this._registerInFlight || this._register(undefined, { initialEnable: true }).finally(() => { this._registerInFlight = null; });
      const registered = await this._registerInFlight;
      if (!registered.ok) return registered;
    }
    this.state.enabled = true;
    this.reconnectSuppressed = false;
    this._persist();
    this._connect();
    await this._refreshQr();
    return { ok: true, ...this.getStatus() };
  }

  disable() {
    this.state.enabled = false;
    this.reconnectSuppressed = false;
    this._persist();
    this._clearReconnectTimer();
    this._clearConnectWatchdog();
    if (this.ws) {
      try { this.ws.close(); } catch (_) { /* best effort */ }
      this.ws = null;
    }
    this.connected = false;
    this.connecting = false;
    this._emitStatus();
    return { ok: true, ...this.getStatus() };
  }

  async rotateLink(preferredSlug) {
    if (!relayEnabledByConfig(this.config)) {
      return { ok: false, error: relayConfigError(this.config) };
    }
    const trimmedSlug = typeof preferredSlug === 'string' ? preferredSlug.trim() : '';
    if (trimmedSlug) {
      if ((this.state.customSlugAttempts || 0) >= MAX_CUSTOM_SLUG_ATTEMPTS) {
        return { ok: false, error: `自訂網址機會已用完（最多 ${MAX_CUSTOM_SLUG_ATTEMPTS} 次），無法再變更` };
      }
      if (!CUSTOM_SLUG_PATTERN.test(trimmedSlug)) {
        return { ok: false, error: '網址只能是英文字母、數字、- 或 _，長度 8～64 個字元' };
      }
    }
    const wasEnabled = this.state.enabled;
    this.reconnectSuppressed = false;
    if (this.ws) {
      try { this.ws.close(); } catch (_) { /* best effort */ }
      this.ws = null;
    }
    this.connected = false;
    this._clearReconnectTimer();
    const registered = await this._register(trimmedSlug);
    if (!registered.ok) return registered;
    this.state.enabled = wasEnabled;
    this._persist();
    if (wasEnabled) this._connect();
    await this._refreshQr();
    return { ok: true, ...this.getStatus() };
  }

  /** slug 變動時（enable/rotateLink 之後）重算 QR；沿用既有 qrcode 依賴，跟 device-access.js 同一套。 */
  async _refreshQr() {
    const status = this.getStatus();
    if (!status.shareUrl) { this._qrDataUrl = ''; this._qrForSlug = ''; return; }
    if (this._qrForSlug === status.shareUrl && this._qrDataUrl) return;
    try {
      this._qrDataUrl = await QRCode.toDataURL(status.shareUrl, { margin: 1, width: 240 });
      this._qrForSlug = status.shareUrl;
      this._emitStatus();
    } catch (err) {
      log.warn(`公開點歌頁 QR Code 產生失敗：${err.message}`);
    }
  }

  setCatalogPlaylistId(playlistId) {
    const id = String(playlistId || '');
    if (id && id !== ALL_CATALOG_PLAYLIST_ID && !this.savedPlaylists.get(id)) {
      return { ok: false, error: '找不到這份歌單' };
    }
    this.state.publishedPlaylistId = id;
    this._persist();
    this._scheduleCatalogPush();
    this._emitStatus();
    return { ok: true, ...this.getStatus() };
  }

  // 僅補回已公開收藏內真正缺失的音檔；既有整庫、重掛與重新下載流程不在此列。
  notifyLocalAudioRestored({ trackId, filename, previousFilename }) {
    const id = this.state.publishedPlaylistId;
    if (!this.connected || !this.ws || !this.state.enabled || !id || id === ALL_CATALOG_PLAYLIST_ID) return;
    if (!this.savedPlaylists.get(id)?.trackIds?.includes(trackId)) return;
    if (previousFilename && this.libraryStore.audioExists(previousFilename)) return;
    this._scheduleCatalogPush({ trackId, filename });
  }

  /** 歌單／媒體庫內容變動時呼叫，debounce 後重推快照。 */
  notifyCatalogMayHaveChanged() {
    if (this.state.publishedPlaylistId) this._scheduleCatalogPush();
  }

  getStatus() {
    const base = this.config?.songRequestRelayUrl ? String(this.config.songRequestRelayUrl).replace(/\/+$/, '') : '';
    return {
      configured: relayEnabledByConfig(this.config),
      enabled: this.state.enabled,
      connected: this.connected,
      connecting: this.connecting,
      reconnectSuppressed: this.reconnectSuppressed,
      publicSlug: this.state.publicSlug,
      shareUrl: this.state.publicSlug && base ? `${base}/r/${this.state.publicSlug}` : '',
      publishedPlaylistId: this.state.publishedPlaylistId,
      qrDataUrl: this._qrDataUrl || '',
      isCustomSlug: this.state.isCustomSlug === true,
      customSlugAttemptsRemaining: Math.max(0, MAX_CUSTOM_SLUG_ATTEMPTS - (this.state.customSlugAttempts || 0)),
    };
  }

  getPendingRequests() {
    return this.pendingRequests.map((item) => ({ ...item }));
  }

  /**
   * 核准一筆待處理請求：只負責把它從佇列移除、解析回本機媒體庫的完整 track；
   * 真正寫入 playState.playlist 的動作留給呼叫端（public-request.js），用既有的
   * playlist:add／playlist:insert-next 語義（見 handlers/playlist.js 的
   * insertTracksIntoPlaylist），這裡不建立第二條播放清單寫入路徑。
   */
  approve(requestId) {
    const index = this.pendingRequests.findIndex((item) => item.requestId === requestId);
    if (index === -1) return { ok: false, code: 'PUBLIC_REQUEST_NOT_PENDING', error: '這筆點歌請求已不存在（可能已逾時或被處理過）' };
    const request = this.pendingRequests[index];
    const entry = this.libraryStore.getEntry(request.catalogTrackId);
    if (!entry) return { ok: false, code: 'PUBLIC_REQUEST_TRACK_MISSING', error: '這首歌已不在媒體庫裡，無法加入播放清單' };
    // code review 2026-09-15：_buildCatalog() 公開曲目時會多驗一次音檔還在本機
    // （entry.filename && exists(entry.filename)），這裡原本只查媒體庫紀錄還在，
    // 沒有重驗音檔——請求送出後、核准前這段等待時間裡音檔被清掉（例如「清除未用
    // 音檔」），會核准一首播放清單裡放不出聲音的歌。
    // 核准是一次明確操作，只核對這首的即時檔案；公開目錄仍用批次快照。
    if (!entry.filename || !this.libraryStore.audioExists(entry.filename)) return { ok: false, code: 'PUBLIC_REQUEST_AUDIO_MISSING', error: '這首歌的音檔已不在本機，無法加入播放清單' };
    const track = this.buildTrackFromEntry(entry);
    this.pendingRequests.splice(index, 1);
    this._persistPending();
    this.onPendingRequestsChanged();
    return { ok: true, track, request };
  }

  /** 播放清單容量或其他最後一步驗證失敗時，把核准中的請求安全放回佇列。 */
  restorePendingRequest(request) {
    if (!request || typeof request.requestId !== 'string' || !request.requestId) return false;
    if (this.pendingRequests.some((item) => item.requestId === request.requestId)) return true;
    if (this.pendingRequests.length >= MAX_PENDING_REQUESTS) return false;
    this.pendingRequests.push({ ...request });
    this._persistPending();
    this.onPendingRequestsChanged();
    return true;
  }

  reject(requestId) {
    const index = this.pendingRequests.findIndex((item) => item.requestId === requestId);
    if (index === -1) return { ok: false, error: '這筆點歌請求已不存在' };
    this.pendingRequests.splice(index, 1);
    this._persistPending();
    this.onPendingRequestsChanged();
    return { ok: true };
  }

  // ─── 內部：註冊 ───

  async _register(preferredSlug, { initialEnable = false } = {}) {
    try {
      // code review 2026-09-15：原本沒有 timeout，Worker／網路卡住（非明確錯誤）時
      // 這個 await 永遠不會解開，enable()／rotateLink() 的 socket ack 就永遠不會回，
      // 面板的開關會卡在 disabled 直到重開程式。做法比照 twitch-service.js 對外連線
      // 一律加 timeout 的既有慣例，但透過 this.fetchImpl（不直接用 fetchWithTimeout）
      // 才不會繞過既有測試注入的假 fetchImpl。
      const controller = new AbortController();
      const timer = this.timers.setTimeout(() => controller.abort(), REGISTER_TIMEOUT_MS);
      if (typeof timer.unref === 'function') timer.unref();
      let response;
      let data;
      try {
        response = await this.fetchImpl(`${String(this.config.songRequestRelayUrl).replace(/\/+$/, '')}/api/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(preferredSlug ? { preferredSlug } : {}),
          signal: controller.signal,
        });
        // 首次啟用共用同一筆註冊；收到 200 標頭後，還要在同一期限內讀完 JSON。
        // 逾時並不表示中繼沒有分配網址；不自動重發，也不動換址的確認流程。
        if (initialEnable && response.ok) {
          try { data = await response.json(); } catch (err) {
            if (!controller.signal.aborted) throw err;
          }
          if (controller.signal.aborted) {
            log.warn('公開點歌頁註冊：讀取回應內容逾時');
            return { ok: false, error: '讀取公開點歌頁回應逾時，無法確認網址是否已建立' };
          }
        }
      } finally {
        this.timers.clearTimeout(timer);
      }
      if (!response.ok) {
        // 2026-09-17：自訂網址（vanity slug）先搶先贏，沒有帳號系統可以判斷「誰能用」，
        // 產品決定全部開放（memory: commercial-direction-pivot）。這裡只需要把「已被別人用掉」
        // 轉成看得懂的訊息，不做任何身份或權限檢查。
        if (response.status === 409) return { ok: false, error: '這個網址已經被使用，換一個試試' };
        if (response.status === 400) return { ok: false, error: '網址只能是英文字母、數字、- 或 _，長度 8～64 個字元' };
        return { ok: false, error: `中繼註冊失敗（HTTP ${response.status}）` };
      }
      if (!initialEnable) data = await response.json();
      if (!data || typeof data.publicSlug !== 'string' || typeof data.secret !== 'string' || !data.publicSlug || !data.secret) {
        return { ok: false, error: '中繼回應格式無效' };
      }
      this.state.publicSlug = data.publicSlug;
      this.state.secret = data.secret;
      if (preferredSlug) {
        this.state.isCustomSlug = true;
        this.state.customSlugAttempts = (this.state.customSlugAttempts || 0) + 1;
      } else {
        this.state.isCustomSlug = false;
      }
      this._persist();
      return { ok: true };
    } catch (err) {
      log.warn(`公開點歌頁註冊失敗：${err.message}`);
      return { ok: false, error: err.name === 'AbortError' ? '公開點歌頁中繼服務逾時未回應' : '無法連線到公開點歌頁中繼服務' };
    }
  }

  _persist() {
    try { this.store.save(this.state); } catch (err) { log.warn(`公開點歌頁設定寫入失敗：${err.message}`); }
  }

  _persistPending() {
    if (typeof this.store.savePending !== 'function') return;
    let saved;
    try { saved = this.store.savePending(this.pendingRequests); }
    catch (_) { saved = false; }
    if (saved === true) this.pendingStorageFailureReported = false;
    if (saved !== false || this.pendingStorageFailureReported) return;
    this.pendingStorageFailureReported = true;
    log.warn('[PUBLIC_REQUEST_PENDING_SAVE_FAILED] 待處理點歌變更尚未寫入磁碟');
    try { this.onPendingStorageFailure(); } catch (_) { /* A notice must not interrupt the live queue. */ }
  }

  // ─── 內部：連線 ───

  _connect() {
    if (this.stopped || !this.state.enabled || !relayEnabledByConfig(this.config)) return;
    if (!this.state.publicSlug || !this.state.secret) return;
    if (this.connecting || this.connected) return;
    this.connecting = true;
    this._emitStatus();

    let socket;
    try {
      const WebSocketCtor = this.createWebSocket();
      // 憑證不可放 URL：query string 可能被 Cloudflare／proxy／錯誤追蹤記錄。
      // Upgrade 成功後以第一個 WebSocket frame 認證，Worker 回 auth-ok 前不視為已連線。
      // v2 是首包認證協定；舊版桌面端仍可暫時走 /api/relay，避免 Worker 部署瞬間
      // 讓已發佈版本全部斷線。新版本不再把 secret 放進 URL。
      const url = `${wsUrlFromHttp(this.config.songRequestRelayUrl)}/api/relay-v2/${this.state.publicSlug}`;
      socket = new WebSocketCtor(url);
    } catch (err) {
      log.warn(`公開點歌頁連線建立失敗：${err.message}`);
      this.connecting = false;
      this._scheduleReconnect();
      return;
    }
    this.ws = socket;

    this.connectWatchdog = this.timers.setTimeout(() => {
      if (socket !== this.ws) return;
      log.warn('公開點歌頁連線逾時，改用退避重試');
      this._teardownSocket();
      this._scheduleReconnect();
    }, CONNECT_WATCHDOG_MS);
    if (typeof this.connectWatchdog.unref === 'function') this.connectWatchdog.unref();

    socket.onopen = () => {
      if (socket !== this.ws) { try { socket.close(); } catch (_) {} return; }
      try {
        socket.send(JSON.stringify({ type: 'auth', secret: this.state.secret }));
      } catch (err) {
        log.warn(`公開點歌頁認證送出失敗：${err.message}`);
        this._teardownSocket();
        this._scheduleReconnect();
      }
    };

    socket.onmessage = (event) => {
      if (socket !== this.ws) return;
      let payload;
      try { payload = JSON.parse(String(event?.data ?? '')); } catch (_) { return; }
      if (payload?.type === 'auth-ok') {
        if (socket !== this.ws || this.connected) return;
        this._clearConnectWatchdog();
        this.connecting = false;
        this.connected = true;
        this.reconnectAttempt = 0;
        this._emitStatus();
        this._pushCatalogNow();
        log.info(`公開點歌頁中繼已完成認證（${this.state.publicSlug}）`);
        return;
      }
      // 未完成握手前不處理任何應用訊息。
      if (!this.connected) return;
      this._handleMessage(payload);
    };

    socket.onerror = () => { /* onclose 會接著觸發，統一在那裡處理重連 */ };

    socket.onclose = (event) => {
      if (socket !== this.ws) return;
      this._clearConnectWatchdog();
      const wasConnected = this.connected;
      this.connected = false;
      this.connecting = false;
      this.ws = null;
      this._emitStatus();
      const code = Number.isFinite(event?.code) ? event.code : 0;
      const reason = String(event?.reason || '').replace(/[\r\n]/g, ' ').slice(0, 120);
      if (wasConnected) log.info(`公開點歌頁中繼連線已中斷（${code}${reason ? `，${reason}` : ''}）`);
      if (code === 4001 || reason === 'replaced by new connection') {
        // 同一房間只允許一個桌面端；另一個程序接手時停止互踢重連，
        // 直到直播主手動重新開啟此程序的公開點歌開關。
        this.reconnectSuppressed = true;
        log.warn('公開點歌頁中繼已被另一個桌面端接手，停止自動重連');
        this._emitStatus();
        return;
      }
      this._scheduleReconnect();
    };
  }

  _teardownSocket() {
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try { socket.close(); } catch (_) { /* best effort */ }
    }
    this.connecting = false;
    this.connected = false;
  }

  _scheduleReconnect() {
    if (this.stopped || !this.state.enabled || this.reconnectSuppressed) return;
    this._clearReconnectTimer();
    this.reconnectAttempt += 1;
    const delay = reconnectDelay(this.reconnectAttempt, this.random);
    this.reconnectTimer = this.timers.setTimeout(() => { this.reconnectTimer = null; this._connect(); }, delay);
    if (typeof this.reconnectTimer.unref === 'function') this.reconnectTimer.unref();
  }

  _clearReconnectTimer() {
    if (this.reconnectTimer) { this.timers.clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }

  _clearConnectWatchdog() {
    if (this.connectWatchdog) { this.timers.clearTimeout(this.connectWatchdog); this.connectWatchdog = null; }
  }

  _emitStatus() {
    try { this.onStatusChange(this.getStatus()); } catch (err) { log.warn(`狀態回報失敗：${err.message}`); }
  }

  // ─── 內部：訊息處理 ───

  _handleMessage(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'song-request') this._acceptIncomingRequest(payload.request);
  }

  _acceptIncomingRequest(raw) {
    const catalogTrackId = typeof raw?.catalogTrackId === 'string' ? raw.catalogTrackId.slice(0, 128) : '';
    if (!catalogTrackId) return;
    if (this.pendingRequests.length >= MAX_PENDING_REQUESTS) {
      // code review 2026-09-15：房間端（room-do.js）在轉發訊息前就已經回 {ok:true}
      // 給觀眾了（刻意不等桌面端結果），所以這裡丟棄前只能記 log、無法讓觀眾知道；
      // 至少讓主播在面板上看到警告，而不是完全無聲地憑空消失一筆請求。
      log.warn('公開點歌頁待處理請求已達上限，忽略新請求');
      this.onQueueFull();
      return;
    }
    // 中繼理論上已經比對過它快取的歌單快照，但那份快照可能落後（debounce、重新連線後
    // 還沒重推）或中繼本身被入侵；這裡是最後一道防線，只信任「這台桌面現在真的公開的
    // 目錄」，不是「媒體庫裡曾經存在過的任何一首歌」——否則被入侵的中繼可以點媒體庫裡
    // 任何一首歌，不只是主播選擇公開的那些。
    if (!this._buildCatalog().some((track) => track.id === catalogTrackId)) {
      log.warn('公開點歌頁收到不在目前公開歌單裡的曲目 id，已忽略');
      return;
    }
    // code review 2026-09-15：中繼轉發過來的訊息不帶任何觀眾識別（room-do.js 刻意
    // 不把 client/IP 雜湊送到桌面端），沒辦法分辨「同一人重複點」跟「不同觀眾點同一
    // 首歌」；但至少同一首歌已經有一筆待處理時，沒必要再排第二筆佔掉待處理佇列的
    // 名額——一首歌核准一次就好，主播想再排第二次可以直接從播放清單重複加入。
    if (this.pendingRequests.some((item) => item.catalogTrackId === catalogTrackId)) {
      log.info('公開點歌頁：這首歌已經有一筆待處理請求，忽略重複點歌');
      return;
    }
    const entry = this._peekEntry(catalogTrackId);
    const request = {
      requestId: newRequestId(),
      catalogTrackId,
      title: entry?.title || String(raw?.title || '').slice(0, 200) || '（未知曲目）',
      artist: entry?.artist || String(raw?.artist || '').slice(0, 200) || '',
      displayName: String(raw?.displayName || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60),
      note: String(raw?.note || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140),
      createdAt: Date.now(),
    };
    this.pendingRequests.push(request);
    this._persistPending();
    this.onPendingRequestsChanged();
    this.onSongRequest(request);
  }

  // ─── 內部：歌單快照 ───

  // 目錄／點歌紀錄只用得到標題、歌手、長度、檔名；peekEntry 不讀歌詞檔，
  // 公開整個媒體庫（最多數千首）時不會為了建目錄把每首歌詞都讀進來。
  _peekEntry(id) {
    return typeof this.libraryStore.peekEntry === 'function'
      ? this.libraryStore.peekEntry(id)
      : this.libraryStore.getEntry(id);
  }

  _buildCatalog() {
    const allLibrary = this.state.publishedPlaylistId === ALL_CATALOG_PLAYLIST_ID;
    const playlist = !allLibrary && this.state.publishedPlaylistId
      ? this.savedPlaylists.get(this.state.publishedPlaylistId)
      : null;
    const source = allLibrary
      ? (typeof this.libraryStore.getLibrary === 'function' ? this.libraryStore.getLibrary() : [])
      : (playlist ? playlist.trackIds : []);
    if (!Array.isArray(source)) return [];
    const exists = this.libraryStore.getAudioExistsLookup ? this.libraryStore.getAudioExistsLookup() : () => true;
    // BGM 待機音樂跟一般歌曲共用同一份媒體庫，但觀眾點歌絕對不該點到「主播開台前放的
    // 背景音樂」——那不是可以唱的歌，被觀眾點到只會讓主播在直播中手忙腳亂處理一筆
    // 莫名其妙的請求。用 Set 排除，不管來源是整個媒體庫還是特定收藏歌單都套用同一條規則
    // （BGM 清單本身也可能被人手動加進某份收藏歌單，不能只靠「來源是全部媒體庫」判斷）。
    const bgmIds = new Set(
      typeof this.bgmPlaylist?.list === 'function' ? this.bgmPlaylist.list().map((id) => String(id)) : [],
    );
    const tracks = [];
    for (const item of source) {
      if (tracks.length >= MAX_CATALOG_TRACKS) break;
      const entry = allLibrary ? item : this._peekEntry(item);
      if (!entry) continue;
      if (bgmIds.has(String(entry.id))) continue;
      // 只公開音檔還在本機、真的能立即排進佇列的歌，避免觀眾點到還要重新下載的項目。
      if (!entry.filename || !exists(entry.filename)) continue;
      tracks.push(sanitizeCatalogTrack(entry));
    }
    return tracks;
  }

  _scheduleCatalogPush(restore = null) {
    // 一般更新（含改選歌單）仍優先。只因補檔排程時，合併同一批，送出前再核對可公開項目。
    if (!restore) this.catalogRestores = null;
    else {
      if (!this.catalogPushTimer) this.catalogRestores = new Map();
      this.catalogRestores?.set(restore.trackId, { filename: restore.filename, ws: this.ws });
    }
    if (this.catalogPushTimer) return;
    this.catalogPushTimer = this.timers.setTimeout(() => {
      this.catalogPushTimer = null;
      const restores = this.catalogRestores;
      this.catalogRestores = null;
      this._pushCatalogNow(restores);
    }, CATALOG_PUSH_DEBOUNCE_MS);
    if (typeof this.catalogPushTimer.unref === 'function') this.catalogPushTimer.unref();
  }

  _pushCatalogNow(restores = null) {
    if (!this.connected || !this.ws) return;
    const tracks = this._buildCatalog();
    if (restores && !tracks.some(({ id }) => {
      const restored = restores.get(id);
      return restored && restored.ws === this.ws && this._peekEntry(id)?.filename === restored.filename
        && this.libraryStore.audioExists(restored.filename);
    })) return;
    try {
      this.ws.send(JSON.stringify({ type: 'catalog', tracks, updatedAt: Date.now() }));
    } catch (err) {
      log.warn(`歌單快照推送失敗：${err.message}`);
    }
  }
}

module.exports = {
  SongRequestRelayService,
  reconnectDelay,
  websocketCtor,
  relayEnabledByConfig,
  ALL_CATALOG_PLAYLIST_ID,
};
