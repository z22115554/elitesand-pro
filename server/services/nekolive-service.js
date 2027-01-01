'use strict';

/**
 * NekoLive 斗內來源。
 *
 * 聲嶼只讀斗內紀錄來播演出，不碰金流：錢直接進主播自己在 NekoLive 綁的金流帳戶。
 * 授權用 OAuth2 公開用戶端＋PKCE（沒有 client secret）。NekoLive 要求回呼網址固定且是 https，
 * 所以 redirect_uri 填聲嶼的回呼中繼 Worker（cloudflare/oauth-relay-worker），state 寫成
 * 「<port>.<隨機碼>」；中繼照 port 把主播的瀏覽器轉回 http://localhost:<port>/auth/nekolive/callback。
 * 經過中繼的只有一次性授權碼，換 token 要用只存在本機的 PKCE 驗證碼。
 * 收斗內用輪詢 GET /me/orders（向外連線，不需要公開網址；webhook 才需要）。
 *
 * 不可弄錯的地方：
 *  - refresh token 每換一次舊的就作廢：刷新同時只跑一個，新 token 先寫檔再拿來用。
 *  - token 只存在 data/nekolive-auth.json（Windows 桌面版加密成 nekolive-auth.sealed），不經 socket／API 回傳。
 *  - 清單的 since 比的是「建立時間」，但只列付款成功的：超商／ATM 晚付款的單建立得早、付得晚，
 *    所以另外每幾分鐘往回看幾天，用 order_id 去重；看過的單存檔，重開程式不重演。
 *  - 程式沒開時付款的單不補演（開台前一次播一長串會很突兀）：只演「付款時間在這次開程式之後」的單。
 *  - 後台補登的站外斗內（is_test、沒有付款時間）也演，用建立時間判斷。
 */

const crypto = require('crypto');
const path = require('path');

const CLIENT_ID = 'nkapp_pg8zFcPeakDvcc8iwxPtb0M_';
const AUTHORIZE_URL = 'https://streamer.nekolive.net/oauth/authorize';
const API_BASE = 'https://platform-api.nekolive.net';
const TOKEN_URL = `${API_BASE}/oauth/token`;
const REVOKE_URL = `${API_BASE}/oauth/revoke`;
const SCOPES = 'orders:read';
const CALLBACK_PATH = '/auth/nekolive/callback';
// NekoLive 後台登記的回呼網址（必須一字不差）：固定的 https 中繼，任何 port 都能用。
const RELAY_REDIRECT_URI = 'https://elitesand-pro-oauth-relay.elitesand.workers.dev/nekolive/callback';

const AUTH_STATE_TTL_MS = 10 * 60 * 1000;   // 授權頁要在 10 分鐘內按完
const FAST_POLL_MS = 15 * 1000;             // 一般刷卡：每 15 秒看最近 30 分鐘
const FAST_LOOKBACK_MS = 30 * 60 * 1000;
const SLOW_POLL_MS = 5 * 60 * 1000;          // 超商／ATM：每 5 分鐘往回看 3 天
const SLOW_LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000;
const SLOW_MAX_PAGES = 5;
const PAGE_LIMIT = 100;
const STARTUP_GRACE_MS = 2 * 60 * 1000;      // 開程式前 2 分鐘內付的還是演
const REFRESH_SKEW_MS = 2 * 60 * 1000;       // 快過期 2 分鐘就先換
const SEEN_KEEP_MS = 4 * 24 * 60 * 60 * 1000;
const SEEN_MAX = 3000;
const REQUEST_TIMEOUT_MS = 15 * 1000;

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseTime(value) {
  if (typeof value !== 'string') return NaN;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : NaN;
}

/** 訂單的時間：付款時間；補登的單沒有付款時間，改用建立時間。 */
function orderTime(order) {
  // 補登的付款欄是空值。付款時間受損的單先保留，等下次取得正確資料再處理。
  return parseTime(order.paid_at == null || order.paid_at === '' ? order.created_at : order.paid_at);
}

/** 訂單 → 斗內事件（donation-tiers.toDonationEvent 的輸入）。欄位以 NekoLive API 文件的 Order 為準。 */
function orderToDonation(order) {
  if (!order || typeof order !== 'object') return null;
  const anonymous = ![undefined, null, false, 0, '0', 'false'].includes(order.is_anonymous);
  const name = anonymous ? '' : String(order.nickname || order.user_name || '');
  const at = orderTime(order);
  return {
    eventId: String(order.order_id || '').trim(),
    ...(Number.isFinite(at) ? { at } : {}),
    source: 'nekolive',
    name,
    anonymous,
    amount: Number(order.amount),
    currency: typeof order.currency === 'string' ? order.currency.trim().toUpperCase() : 'TWD',
    message: typeof order.message === 'string' ? order.message : '',
  };
}

function createDiskStores() {
  const { createJsonStore } = require('./json-store');
  const { dataDir } = require('../utils/app-paths');
  const { createLogger } = require('../utils/logger');
  const logger = createLogger('NekoLive');
  return {
    // 登入（token）的檔案由 nekolive-auth-store 統一管理（含加密保存），整個伺服器只有一份。
    auth: require('./nekolive-auth-store').getNekoliveAuthStore(),
    state: createJsonStore({
      file: path.join(dataDir, 'nekolive-state.json'),
      label: 'NekoLive 輪詢進度',
      defaultValue: () => ({ seen: [] }),
      serialize: (state) => ({ state }),
      deserialize: (document) => document.state,
      validate: (document) => !!document && typeof document.state === 'object',
      logger,
    }),
    logger,
  };
}

/**
 * @param {object} deps
 * @param {(event:object)=>object} deps.onDonation 收到新斗內時呼叫（overlay-show.handleDonation）
 * @param {(event:object)=>void} [deps.onRecoverDonation] 常駐目標補帳，使用原訂單時間與識別碼，不重播演出
 * @param {(event:object)=>void} [deps.onCampaignDonation] 活動記帳回呼，自行保存訂單去重紀錄
 * @param {()=>boolean} [deps.isEnabled] 斗內演出、常駐目標或限時活動可用時才輪詢
 * @param {(status:object)=>void} [deps.onStatus] 狀態變了通知面板
 */
function createNekoliveService({
  onDonation,
  onRecoverDonation = null,
  onCampaignDonation = null,
  isEnabled = () => true,
  onStatus = null,
  fetchImpl = globalThis.fetch,
  stores = null,
  timers = globalThis,
  now = Date.now,
  logger = null,
} = {}) {
  const disk = stores || createDiskStores();
  const log = logger || disk.logger || console;
  const startedAt = now();

  let credentials = null;
  try { credentials = disk.auth.load() || null; } catch (_) { credentials = null; }
  let state = { seen: [] };
  try { state = { seen: [], ...(disk.state.load() || {}) }; } catch (_) { state = { seen: [] }; }
  const seen = new Map();
  for (const item of Array.isArray(state.seen) ? state.seen : []) {
    if (item?.id) seen.set(String(item.id).trim(), Number(item.at) || 0);
  }
  // 此次執行已交給目標的訂單。重開後由帳本自己的持久去重紀錄確認；
  // 舊版輪詢進度只有「演出看過」，不能拿來判斷是否已入帳。
  const accounted = new Set();

  const pendingAuth = new Map(); // state -> { verifier, redirectUri, expiresAt }
  let refreshing = null;
  let fastTimer = null;
  let nextLookback = 0;
  let retryAt = 0;
  let showSince = startedAt - STARTUP_GRACE_MS;
  let paused = false;
  let polling = false;
  let authAttempt = 0;
  let orderPollGeneration = 0;
  let unlinking = 0;
  let lastPollAt = 0;
  let lastError = '';

  function status() {
    return {
      connected: !!credentials?.refreshToken,
      account: credentials?.account ? { name: credentials.account.name || '', uuid: credentials.account.uuid || '' } : null,
      polling: fastTimer != null,
      lastPollAt,
      lastError,
      needsReauth: !!credentials?.needsReauth,
      // 之前保存的登入這次打不開時是 'unreadable'，否則 null；只有這個代號，沒有任何內容。
      savedLogin: !credentials && typeof disk.auth.notice === 'function' && disk.auth.notice() === 'unreadable' ? 'unreadable' : null,
    };
  }

  function notify() {
    if (typeof onStatus === 'function') {
      try { onStatus(status()); } catch (_) { /* 面板通知失敗不影響輪詢 */ }
    }
  }

  function saveCredentials(next) {
    credentials = next;
    disk.auth.save(next); // 先寫檔：refresh token 一換舊的就作廢，沒存到下次就要重新授權
  }

  function saveSeen() {
    const cutoff = now() - SEEN_KEEP_MS;
    for (const [id, at] of seen) if (at < cutoff) seen.delete(id);
    while (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value);
    for (const id of accounted) if (!seen.has(id)) accounted.delete(id);
    try {
      disk.state.save({ seen: [...seen].map(([id, at]) => ({ id, at })), connectedAt: credentials?.connectedAt || 0 });
    } catch (error) { log.warn?.(`NekoLive 輪詢進度存檔失敗：${error.message}`); }
  }

  async function request(url, options = {}) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = timers.setTimeout(() => {
        controller.abort();
        reject(Object.assign(new Error('NekoLive 連線逾時'), { code: 'timeout' }));
      }, REQUEST_TIMEOUT_MS);
    });
    // 讀完回應才解除逾時，否則只收到標頭的斷線會讓輪詢永久卡住。
    async function read() {
      let response;
      try { response = await fetchImpl(url, { ...options, signal: controller.signal, redirect: 'error' }); }
      catch { throw Object.assign(new Error('NekoLive 連線失敗'), { code: 'network' }); }
      let data = null;
      if (url !== REVOKE_URL) {
        try { data = await response.json(); } catch (_) { /* 由呼叫端判斷狀態 */ }
        if (response.status === 429) {
          const after = response.headers?.get?.('retry-after');
          const wait = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - now();
          const retryAt = now() + (Number.isSafeInteger(wait) && wait > 0 ? wait : 2 * FAST_POLL_MS);
          throw Object.assign(new Error('NekoLive 請求太頻繁，稍後再試'), { code: 'rate_limited', retryAt });
        }
      }
      return { response, data };
    }
    try {
      return await Promise.race([timeout, read()]);
    } finally {
      timers.clearTimeout(timer);
    }
  }

  async function tokenRequest(params) {
    const body = new URLSearchParams({ client_id: CLIENT_ID, ...params }).toString();
    const { response, data } = await request(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body,
    });
    if (!response.ok || !data || !data.access_token) {
      const error = new Error(`NekoLive 授權失敗（HTTP ${response.status}）`);
      error.code = data?.error === 'invalid_grant' ? 'invalid_grant' : `http_${response.status}`;
      throw error;
    }
    return data;
  }

  function credentialsFrom(data, previous = {}) {
    return {
      ...previous,
      accessToken: String(data.access_token),
      refreshToken: String(data.refresh_token || previous.refreshToken || ''),
      expiresAt: now() + Math.max(60, Number(data.expires_in) || 3600) * 1000,
      scope: String(data.scope || previous.scope || SCOPES),
      needsReauth: false,
    };
  }

  /** 換新 token：同時只跑一個，大家等同一個結果。 */
  function refresh() {
    const current = credentials;
    if (refreshing?.owner === current) return refreshing.promise;
    if (!current?.refreshToken) return Promise.reject(new Error('還沒連結 NekoLive'));
    const promise = tokenRequest({ grant_type: 'refresh_token', refresh_token: current.refreshToken })
      .then((data) => {
        if (unlinking || current !== credentials) throw new Error('NekoLive 連線已變更');
        saveCredentials(credentialsFrom(data, current));
        return credentials.accessToken;
      })
      .catch((error) => {
        if (error.code === 'invalid_grant' && !unlinking && current === credentials) {
          // refresh token 失效（被撤銷、過期、或被別處換掉）：只能請主播重新連結
          saveCredentials({ ...current, accessToken: '', needsReauth: true });
          stopPolling();
        }
        throw error;
      })
      .finally(() => {
        if (refreshing?.owner === current) refreshing = null;
        notify();
      });
    refreshing = { owner: current, promise };
    return promise;
  }

  async function accessToken() {
    if (!credentials?.refreshToken || credentials.needsReauth) throw new Error('需要重新連結 NekoLive');
    if (credentials.accessToken && credentials.expiresAt - REFRESH_SKEW_MS > now()) return credentials.accessToken;
    return refresh();
  }

  async function apiGet(pathname) {
    const generation = orderPollGeneration;
    let token = await accessToken();
    function fetchData() {
      if (generation !== orderPollGeneration || unlinking) throw new Error('NekoLive 連線已變更');
      return request(`${API_BASE}${pathname}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    }
    let { response, data } = await fetchData();
    if (response.status === 401) {
      if (generation !== orderPollGeneration || unlinking) throw new Error('NekoLive 連線已變更');
      token = await refresh();
      ({ response, data } = await fetchData());
    }
    if (!response.ok || data?.success === false) {
      const error = new Error(`NekoLive 回應 HTTP ${response.status}`);
      error.code = `http_${response.status}`;
      throw error;
    }
    return data;
  }

  // ─── 授權 ───

  /** 產生授權網址。state 開頭帶 port，回呼中繼照它轉回這台電腦的聲嶼。 */
  function beginAuthorization(port) {
    const p = Number(port);
    if (!Number.isInteger(p) || p < 1024 || p > 65535) {
      const error = new Error(`聲嶼目前的連接埠（${port}）無法用來接收授權，請重開聲嶼再試一次。`);
      error.code = 'port_not_registered';
      throw error;
    }
    for (const [key, entry] of pendingAuth) if (entry.expiresAt < now()) pendingAuth.delete(key);
    const verifier = base64url(crypto.randomBytes(48));
    const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
    const stateKey = `${p}.${base64url(crypto.randomBytes(24))}`;
    const redirectUri = RELAY_REDIRECT_URI;
    pendingAuth.set(stateKey, { verifier, redirectUri, expiresAt: now() + AUTH_STATE_TTL_MS });
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
      scope: SCOPES,
      state: stateKey,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();
    return { url: url.toString() };
  }

  /** 回呼：比對 state（一次性、10 分鐘內）→ 用 code＋verifier 換 token → 查帳號 → 開始輪詢。 */
  async function completeAuthorization({ code, state: stateKey, error: oauthError } = {}) {
    const entry = pendingAuth.get(String(stateKey || ''));
    pendingAuth.delete(String(stateKey || ''));
    if (unlinking || !entry || entry.expiresAt < now()) throw Object.assign(new Error('授權逾時或來源不明，請回聲嶼重新按「連結 NekoLive」'), { code: 'bad_state' });
    if (oauthError) throw Object.assign(new Error('你在 NekoLive 取消了授權'), { code: 'access_denied' });
    if (!code) throw Object.assign(new Error('NekoLive 沒有帶回授權碼'), { code: 'no_code' });
    const attempt = ++authAttempt;
    const data = await tokenRequest({
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: entry.redirectUri,
      code_verifier: entry.verifier,
    });
    if (attempt !== authAttempt) throw new Error('NekoLive 連線已變更');
    orderPollGeneration++;
    stopPolling();
    lastPollAt = retryAt = 0;
    accounted.clear();
    saveCredentials({ ...credentialsFrom(data), connectedAt: now(), account: null });
    try {
      const info = await apiGet('/me/account');
      if (attempt !== authAttempt) return status();
      const acc = info && (info.data || info);
      saveCredentials({
        ...credentials,
        account: { uuid: String(acc?.uuid || ''), name: String(acc?.display_name || acc?.name || acc?.nickname || acc?.login || '') },
      });
    } catch (error) {
      log.warn?.(`NekoLive 帳號資料讀取失敗（不影響收斗內）：${error.message}`);
    }
    if (attempt !== authAttempt) return status();
    lastError = '';
    syncPolling();
    notify();
    return status();
  }

  async function disconnect() {
    const current = credentials;
    // 不等遠端撤銷完成才停止採用訂單；已發出的舊輪詢可能在等待期間回來。
    orderPollGeneration++;
    authAttempt++;
    pendingAuth.clear();
    lastPollAt = retryAt = 0;
    accounted.clear();
    unlinking++;
    stopPolling();
    try {
      if (current?.refreshToken) {
        try {
          await request(REVOKE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: current.refreshToken, client_id: CLIENT_ID }).toString(),
          });
        } catch (error) { log.warn?.(`NekoLive 撤銷授權失敗（本機已清除）：${error.message}`); }
      }
      saveCredentials(null);
      lastError = '';
      notify();
      return status();
    } finally {
      unlinking--;
    }
  }

  // ─── 輪詢 ───

  /**
   * 依付款時間從舊到新排序，跨頁重複的有效訂單只處理一次。
   * is_test 的單也演：實測只有主播在 NekoLive 後台「補登站外斗內」會出現在清單裡且標 is_test
   * （純「模擬通知」根本不會出現在清單），主播手動補登通常就是想讓它算進來（2026-11-25 使用者決定）。
   */
  function orderedDonations(orders) {
    const unique = new Map();
    for (const order of orders) {
      if (typeof order?.order_id !== 'string' && !Number.isSafeInteger(order?.order_id)) continue;
      if (typeof order.amount !== 'number' &&
        !(typeof order.amount === 'string' && /^\d+(?:\.\d+)?$/.test(order.amount.trim()))) continue;
      if (order.currency != null && (typeof order.currency !== 'string' || !/^[a-z]{3}$/i.test(order.currency.trim()))) continue;
      const event = orderToDonation(order);
      // toDonationEvent 會取前 120 字，不能讓截斷後同名的兩張單共用一筆。
      if (!event?.eventId || event.eventId.length > 120 || !Number.isFinite(event.at) ||
        !Number.isFinite(event.amount) || event.amount <= 0 || event.amount > Number.MAX_SAFE_INTEGER) continue;
      // 新訂單可能在取多頁的間隙插到第一頁，造成相鄰頁尾、頁首重疊。
      if (!unique.has(event.eventId)) unique.set(event.eventId, event);
    }
    return Array.from(unique.values()).sort((a, b) => a.at - b.at ||
      Number(seen.has(b.eventId)) - Number(seen.has(a.eventId)));
  }

  async function fetchOrders(sinceMs, maxPages, generation) {
    const out = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const query = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT), since: new Date(sinceMs).toISOString() });
      const data = await apiGet(`/me/orders?${query}`);
      if (generation !== orderPollGeneration) return [];
      const orders = data?.data?.orders;
      if (!Array.isArray(orders)) throw Object.assign(new Error('NekoLive 訂單格式不正確'), { code: 'invalid' });
      out.push(...orders);
      const totalPages = Number(data?.data?.pagination?.totalPages) || 1;
      // 分頁已明確告知還有下一頁時，即使本頁沒有成功付款的訂單，也要繼續讀取。
      if (page >= totalPages) break;
    }
    return out;
  }

  async function poll({ slow = false } = {}) {
    if (unlinking || polling || !credentials?.refreshToken || credentials.needsReauth) return { ok: false, reason: 'idle' };
    const startAt = now();
    if (startAt < retryAt) return { ok: false, reason: 'rate_limited' };
    const generation = orderPollGeneration;
    polling = true;
    try {
      const lookback = slow ? SLOW_LOOKBACK_MS : FAST_LOOKBACK_MS;
      const orders = await fetchOrders(startAt - lookback, slow ? SLOW_MAX_PAGES : 1, generation);
      if (generation !== orderPollGeneration) return { ok: false, reason: 'idle' };
      const events = orderedDonations(orders);
      const watermark = Math.max(Number(credentials?.connectedAt) || 0, showSince);
      const cutoff = now() - SLOW_LOOKBACK_MS;
      let shown = 0, recoveryFailed = false;
      for (const event of events) {
        if (generation !== orderPollGeneration) return { ok: false, reason: 'idle' };
        const id = event.eventId;
        const fresh = !seen.has(id);
        if (fresh) seen.set(id, now());
        // 舊進度先入帳，跨門檻的新單才會正常慶祝。同一輪的新單不走補帳。
        if (fresh && event.at >= watermark && onDonation) {
          try {
            const result = onDonation({ ...event });
            const outcome = typeof result?.then === 'function' ? await result : result;
            if (generation !== orderPollGeneration) return { ok: false, reason: 'idle' };
            shown++;
            // 演出和入帳分開判定。演出回傳 ok 卻未入帳時，下輪可重試補帳。
            if (onRecoverDonation && (outcome?.credited || outcome?.ok === undefined)) accounted.add(id);
          } catch (error) { log.warn?.('NekoLive 斗內排入演出失敗：' + error.message); }
        } else if (onRecoverDonation && event.at >= cutoff && !accounted.has(id)) {
          try {
            const result = onRecoverDonation({ ...event });
            if (typeof result?.then === 'function') await result;
            if (generation !== orderPollGeneration) return { ok: false, reason: 'idle' };
            accounted.add(id);
          } catch (_) { recoveryFailed = true; }
        }
      }
      if (generation !== orderPollGeneration) return { ok: false, reason: 'idle' };
      saveSeen();
      // 活動使用自己的永久去重紀錄，寫入失敗在下次輪詢重試，互動演出照常處理。
      let campaignError = null;
      if (onCampaignDonation) {
        for (const event of events) {
          if (event.at < watermark) continue;
          try { onCampaignDonation(event); }
          catch (error) { campaignError = error; }
        }
      }
      if (campaignError) throw campaignError;
      if (recoveryFailed) throw Object.assign(new Error('NekoLive 目標補帳失敗，將於下次輪詢重試'), { code: 'recovery_failed' });
      if (slow) nextLookback = startAt + SLOW_POLL_MS;
      lastPollAt = now();
      if (lastError) { lastError = ''; notify(); }
      return { ok: true, fetched: orders.length, shown };
    } catch (error) {
      if (generation !== orderPollGeneration) return { ok: false, reason: 'idle' };
      if (error.code === 'rate_limited') retryAt = error.retryAt;
      const message = error.message || String(error);
      if (message !== lastError) { lastError = message; notify(); }
      return { ok: false, reason: error.code || 'error', error: message };
    } finally {
      polling = false;
    }
  }

  function stopPolling() {
    if (fastTimer != null) { timers.clearInterval(fastTimer); fastTimer = null; }
  }

  /** 連結且有演出、目標或活動可用時才輪詢；設定一改就呼叫一次。 */
  function syncPolling() {
    const want = !unlinking && !!credentials?.refreshToken && !credentials.needsReauth && !!isEnabled();
    if (!want) {
      // 也包含啟動時就停用、開台一段時間才打開的情況。恢復後只補帳，不補演。
      if (!unlinking && credentials?.refreshToken && !credentials.needsReauth) paused = true;
      if (fastTimer != null) {
        orderPollGeneration++;
        stopPolling();
        notify();
      }
      return;
    }
    if (fastTimer != null) return;
    if (paused) { showSince = now(); paused = false; }
    // 同一計時器決定回查範圍。快慢輪詢同時到期或上一輪還沒結束時，
    // 不會因為慢輪詢一直遇到 busy 而漏掉超商、ATM 跨日付款。
    nextLookback = 0;
    fastTimer = timers.setInterval(() => { void poll({ slow: now() >= nextLookback }); }, FAST_POLL_MS);
    fastTimer.unref?.();
    void poll({ slow: true });
    notify();
  }

  // 啟動時桌面殼還沒空解開保存的登入（例如正停在一個對話框上）：服務先以「沒連結」開始，
  // 等登入晚一點讀到時，走跟剛完成連結一樣的路（開始輪詢、通知面板）。這段期間使用者已經
  // 重新連結的話，晚到的舊登入不會蓋掉新的（存檔那一層已經擋掉，這裡再確認一次）。
  let stopWatchingSavedLogin = null;
  function applySavedLogin({ value } = {}) {
    if (!stopWatchingSavedLogin) return; // 已經停止
    if (value && typeof value === 'object' && !credentials) {
      credentials = value;
      lastError = '';
      syncPolling();
    }
    notify();
  }
  if (typeof disk.auth.onChange === 'function') stopWatchingSavedLogin = disk.auth.onChange(applySavedLogin);

  function start() { syncPolling(); }
  function stop() {
    orderPollGeneration++;
    authAttempt++;
    pendingAuth.clear();
    if (fastTimer != null) paused = true;
    stopPolling();
    if (stopWatchingSavedLogin) { stopWatchingSavedLogin(); stopWatchingSavedLogin = null; }
  }

  return { status, beginAuthorization, completeAuthorization, disconnect, poll, syncPolling, start, stop };
}

module.exports = {
  createNekoliveService, orderToDonation,
  CLIENT_ID, RELAY_REDIRECT_URI, CALLBACK_PATH, AUTHORIZE_URL, API_BASE,
};
