/**
 * OBS WebSocket v5 客戶端（瀏覽器端，面板專用）
 *
 * 面板直接連 OBS 內建的 WebSocket 伺服器（預設 ws://127.0.0.1:4455），做兩件事：
 *   1. 一鍵在目前場景建立「歌詞」「歌單」兩個瀏覽器來源，尺寸自動吃 OBS 畫布大小。
 *      文字PV 開了「使用後景層」時另外建「歌詞後景」來源（名稱寫著放在角色下方），新建時放到場景最底層。
 *   2. 讀取推流狀態（是否開台、開台時間），供歌單章節時間戳參考。
 *
 * 刻意走瀏覽器端而非伺服器端：瀏覽器原生有 WebSocket 與 crypto.subtle（做 v5 的
 * SHA256 認證握手），不必給 Node 伺服器加相依、也不影響可攜包打包。密碼只留在本機
 * 面板記憶體/localStorage，不經過我們的伺服器。
 *
 * 協定摘要（op code）：0 Hello → 1 Identify(送) → 2 Identified；6 Request(送) / 7 Response；5 Event。
 * 認證字串 = base64(sha256( base64(sha256(password+salt)) + challenge ))。
 */
const ObsWs = (() => {
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;
  const OBS_OP = { HELLO: 0, IDENTIFY: 1, IDENTIFIED: 2, EVENT: 5, REQUEST: 6, REQUEST_RESPONSE: 7 };
  const DISPLAY_SOURCE = 'Elitesand 歌詞';
  const SETLIST_SOURCE = 'Elitesand 歌單';

  let socket = null;
  let connected = false;
  let reqSeq = 0;
  const pending = new Map();       // requestId -> {resolve, reject}
  const listeners = {};            // 本地事件：status / stream / error
  let reconnectTimer = null;
  let healthTimer = null;
  let retryCount = 0;
  let lastOptions = null;
  let shouldReconnect = false;
  let connecting = null;
  let cancelConnecting = null;
  const HEALTH_CHECK_MS = 15000;

  function emit(evt, data) {
    (listeners[evt] || []).forEach((cb) => { try { cb(data); } catch (e) { /* 靜默 */ } });
  }
  function on(evt, cb) { (listeners[evt] = listeners[evt] || []).push(cb); }

  async function sha256Base64(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    let bin = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  async function buildAuth(password, salt, challenge) {
    const secret = await sha256Base64(password + salt);
    return sha256Base64(secret + challenge);
  }

  function stopHealthCheck() {
    if (healthTimer) clearInterval(healthTimer);
    healthTimer = null;
  }

  function startHealthCheck() {
    stopHealthCheck();
    healthTimer = setInterval(() => {
      if (!connected || !socket) return;
      request('GetVersion').catch(() => {
        // 沒有收到 OBS 回應就關閉這條壞連線，onclose 會接手重連。
        try { socket.close(); } catch (_) { /* 靜默 */ }
      });
    }, HEALTH_CHECK_MS);
  }

  function scheduleReconnect() {
    if (!shouldReconnect || reconnectTimer || !lastOptions) return;
    retryCount = Math.min(retryCount + 1, 6);
    const delay = Math.min(15000, 1000 * (2 ** retryCount));
    emit('status', { connected: false, reconnecting: true, retryInMs: delay });
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect(lastOptions).catch(() => {
        // 失敗後由這裡安排下一次；不讓未捕捉的 rejection 汙染 console。
        scheduleReconnect();
      });
    }, delay);
  }

  function publishStreamStatus() {
    return getStreamStatus().then((stream) => {
      emit('stream', stream);
      return stream;
    });
  }

  /**
   * 連線並完成 Identify 握手。
   * @param {{host?:string, port?:number, password?:string}} opts
   * @returns {Promise<void>} 成功 = 已 Identified；失敗 reject（含認證錯誤/連不上）
   */
  function connect(opts = {}) {
    const host = (opts.host || '127.0.0.1').trim();
    const port = opts.port || 4455;
    const password = opts.password || '';
    lastOptions = { host, port, password };
    shouldReconnect = true;
    if (connecting) return connecting;
    emit('status', { connected: false, connecting: true });
    let cancelThisAttempt = null;
    const attempt = new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      let failTimer = null;
      const rejectAttempt = (error) => {
        if (settled) return;
        settled = true;
        if (failTimer) clearTimeout(failTimer);
        reject(error);
      };
      try { ws = new WebSocket(`ws://${host}:${port}`); socket = ws; }
      catch (e) { reject(new Error(`${tr('無法建立連線：')} ${e.message}`)); return; }

      // 取消不只要清掉下一輪計時器，也要立即結束這個尚在握手的 Promise；否則 UI 會一直
      // 視為 connecting，按鈕雖顯示「停止重連」卻無法真正回到可再次連線的狀態。
      cancelThisAttempt = () => {
        rejectAttempt(new Error('OBS 連線已取消'));
        try { ws.close(); } catch (e) {}
      };
      failTimer = setTimeout(() => {
        if (!settled) { try { ws.close(); } catch (e) {} rejectAttempt(new Error('連線逾時（OBS 沒開，或 WebSocket 伺服器未啟用/埠號不對）')); }
      }, 6000);

      socket.onmessage = async (raw) => {
        if (socket !== ws) return;
        let msg;
        try { msg = JSON.parse(raw.data); } catch (e) { return; }
        const { op, d } = msg;

        if (op === OBS_OP.HELLO) {
          const identify = { rpcVersion: 1, eventSubscriptions: (1 << 6) }; // Outputs 事件（推流狀態）
          if (d.authentication) {
            // 密碼問題重試也不會好：停掉自動重連，不然每 15 秒用同一組錯的密碼敲一次 OBS，
            // 面板還一直顯示「會持續自動重試」。
            if (!password) { clearTimeout(failTimer); settled = true; shouldReconnect = false; try { ws.close(); } catch (e) {} reject(Object.assign(new Error('這個 OBS 有設密碼，請填入 WebSocket 密碼'), { authFailed: true })); emit('status', { connected: false, authFailed: true }); return; }
            identify.authentication = await buildAuth(password, d.authentication.salt, d.authentication.challenge);
          }
          ws.send(JSON.stringify({ op: OBS_OP.IDENTIFY, d: identify }));
        } else if (op === OBS_OP.IDENTIFIED) {
          clearTimeout(failTimer);
          settled = true;
          connected = true;
          retryCount = 0;
          emit('status', { connected: true, monitoring: true });
          startHealthCheck();
          publishStreamStatus();
          resolve();
        } else if (op === OBS_OP.REQUEST_RESPONSE) {
          const p = pending.get(d.requestId);
          if (p) {
            pending.delete(d.requestId);
            if (d.requestStatus && d.requestStatus.result) p.resolve(d.responseData || {});
            else p.reject(Object.assign(new Error((d.requestStatus && d.requestStatus.comment) || 'OBS 請求失敗'), { code: d.requestStatus && d.requestStatus.code }));
          }
        } else if (op === OBS_OP.EVENT) {
          if (d.eventType === 'StreamStateChanged') {
            const eventActive = d.eventData && typeof d.eventData.outputActive === 'boolean' ? d.eventData.outputActive : null;
            getStreamStatus().then((stream) => {
              // 查詢失敗時退回事件本身帶的狀態（事件是 OBS 主動告知的，比「查不到」可信）
              emit('stream', stream.active === null ? { active: eventActive, timecode: null } : stream);
            });
          }
        }
      };

      ws.onerror = () => {
        rejectAttempt(new Error('連線錯誤（確認 OBS 已開、工具→WebSocket 伺服器設定已啟用）'));
        emit('error', {});
      };
      ws.onclose = (ev) => {
        if (socket !== ws) return;
        connected = false;
        socket = null;
        stopHealthCheck();
        pending.forEach((p) => p.reject(new Error('連線已關閉')));
        pending.clear();
        // 握手還沒完成就被關 → OBS 主動拒絕，最常見是密碼錯（v5 用 close code 4009）
        const authFailed = !settled && ev && ev.code === 4009;
        if (authFailed) shouldReconnect = false;
        if (!settled) {
          rejectAttempt(Object.assign(new Error(authFailed ? 'WebSocket 密碼不正確' : '連線被 OBS 關閉（密碼錯誤或版本不相容）'), { authFailed }));
        }
        emit('status', { connected: false, authFailed });
        scheduleReconnect();
      };
    });
    connecting = attempt;
    if (cancelThisAttempt) cancelConnecting = { attempt, cancel: cancelThisAttempt };
    attempt.finally(() => {
      if (connecting === attempt) connecting = null;
      if (cancelConnecting?.attempt === attempt) cancelConnecting = null;
    }).catch(() => {});
    return attempt;
  }

  function disconnect() {
    shouldReconnect = false;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    stopHealthCheck();
    const activeSocket = socket;
    socket = null;
    connected = false;
    pending.forEach((p) => p.reject(new Error('連線已由使用者中斷')));
    pending.clear();
    const cancellation = cancelConnecting;
    cancelConnecting = null;
    if (cancellation) cancellation.cancel();
    if (connecting === cancellation?.attempt) connecting = null;
    if (activeSocket) { try { activeSocket.close(); } catch (e) {} }
    emit('status', { connected: false, manual: true });
  }

  function request(requestType, requestData) {
    return new Promise((resolve, reject) => {
      if (!connected || !socket) { reject(new Error('尚未連線')); return; }
      const requestId = `r${reqSeq += 1}`;
      pending.set(requestId, { resolve, reject });
      socket.send(JSON.stringify({ op: OBS_OP.REQUEST, d: { requestType, requestId, requestData: requestData || {} } }));
      setTimeout(() => { if (pending.has(requestId)) { pending.delete(requestId); reject(new Error('OBS 回應逾時')); } }, 8000);
    });
  }

  // OBS GetSceneItemId 只搜尋這一層；同場景群組內的來源也應留在原地。
  async function findGroupedSceneItem(sceneName, sourceName) {
    const scene = await request('GetSceneItemList', { sceneName }).catch(() => null);
    const matchSource = (items) => {
      if (!Array.isArray(items)) return null;
      const match = items.find((item) => item?.sourceName === sourceName);
      // OBS 的來源名稱是全域唯一，但仍確認這是預期類型，不把同名非瀏覽器圖層當成已安裝。
      return match ? (match.inputKind === 'browser_source' ? true : null) : false;
    };
    const directMatch = matchSource(scene?.sceneItems);
    if (directMatch !== false) return directMatch;

    let complete = true;
    for (const item of scene.sceneItems) {
      if (item?.isGroup !== true) continue;
      const group = typeof item.sourceName === 'string' && item.sourceName
        ? await request('GetGroupSceneItemList', { sceneName: item.sourceName }).catch(() => null) : null;
      const groupMatch = matchSource(group?.sceneItems);
      if (groupMatch === true) return true;
      if (groupMatch === null) complete = false;
    }
    return complete ? false : null;
  }

  /** 建立/更新單一瀏覽器來源（已存在則改成更新 URL/尺寸，讓按鈕可重複按不報錯）。 */
  async function ensureBrowserSource(sceneName, inputName, url, width, height) {
    const inputSettings = { url, width, height };
    try {
      await request('CreateInput', {
        sceneName, inputName, inputKind: 'browser_source', inputSettings, sceneItemEnabled: true,
      });
      return 'created';
    } catch (e) {
      // 601 = ResourceAlreadyExists：改用更新既有來源的設定
      if (e.code === 601 || /already/i.test(e.message)) {
        // OBS 的名稱跨所有來源種類共用。601 不代表那是能沿用的瀏覽器來源。
        const list = await request('GetInputList', { inputKind: 'browser_source' }).catch(() => null);
        const matches = Array.isArray(list?.inputs) ? list.inputs.filter((item) => item?.inputName === inputName) : [];
        if (matches.length !== 1 || matches[0].inputKind !== 'browser_source') {
          throw Object.assign(new Error('OBS_BROWSER_SOURCE_UNVERIFIED'), { unverifiedSource: inputName });
        }
        await request('SetInputSettings', { inputName, inputSettings, overlay: true });
        // 來源是在別的場景建的（換了場景再按一次）：只更新設定的話，目前這個場景裡還是沒有它，
        // 按了像沒反應。不在目前場景時把同一個來源加進來（共用同一個來源，不另外複製一份）。
        try {
          await request('GetSceneItemId', { sceneName, sourceName: inputName });
        } catch (lookupError) {
          if (lookupError.code !== 600 && !/not\s*found/i.test(lookupError.message || '')) throw lookupError;
          const inScene = await findGroupedSceneItem(sceneName, inputName);
          if (inScene === true) return 'updated';
          if (inScene === null) {
            const code = 'OBS_SOURCE_GROUP_MEMBERSHIP_UNCONFIRMED';
            throw Object.assign(new Error(code), { code, sourceName: inputName });
          }
          await request('CreateSceneItem', { sceneName, sourceName: inputName, sceneItemEnabled: true });
          return 'added';
        }
        return 'updated';
      }
      throw e;
    }
  }

  /**
   * 文字PV 後景來源：名稱依面板語言（跟拖放建立的同一套字樣）。已經有任一語言版本的就沿用那一個，
   * 換了面板語言再按也不會多出第二個。新建或剛加進這個場景時移到場景最底層（obs-websocket v5：
   * sceneItemIndex 0 是最下面）；已經在場景裡的不動，尊重使用者自己排好的位置。
   * 最底層可能在不透明的背景圖下面而看不到，所以完成訊息會請使用者把它拉到背景圖之上、角色之下。
   */
  async function ensureBackSource(sceneName, back, width, height) {
    let list;
    try {
      list = await request('GetInputList', { inputKind: 'browser_source' });
    } catch (_) { /* 未確認清單，不能把目前語言的名稱當成新來源。 */ }
    if (!Array.isArray(list?.inputs) || list.inputs.some((input) => typeof input?.inputName !== 'string' || !input.inputName)) {
      const code = 'OBS_BACK_SOURCE_LIST_UNCONFIRMED';
      throw Object.assign(new Error(code), { code });
    }
    const names = new Set(list.inputs.map((i) => i.inputName));
    const inputName = (back.allNames || []).find((n) => names.has(n)) || back.name;
    const result = await ensureBrowserSource(sceneName, inputName, back.url, width, height);
    let bottom = false;
    if (result === 'created' || result === 'added') {
      try {
        const item = await request('GetSceneItemId', { sceneName, sourceName: inputName });
        await request('SetSceneItemIndex', { sceneName, sceneItemId: item.sceneItemId, sceneItemIndex: 0 });
        bottom = true;
      } catch (_) { /* 排序失敗不影響來源本身；訊息會照樣提醒要放在角色下面 */ }
    }
    return { result, name: inputName, bottom };
  }

  /**
   * 一鍵建立歌詞＋歌單瀏覽器來源到目前場景，尺寸吃 OBS 畫布大小。
   * @param {{displayUrl:string, setlistUrl:string, back?:{url:string, name:string, allNames:string[]}}} urls
   * @returns {Promise<{scene:string, width:number, height:number, display:string, setlist:string, back?:object}>}
   */
  async function createBrowserSources(urls) {
    const scene = await request('GetCurrentProgramScene');
    const sceneName = scene.currentProgramSceneName || scene.sceneName;
    const video = await request('GetVideoSettings');
    const width = video.baseWidth || 1920;
    const height = video.baseHeight || 1080;
    const display = await ensureBrowserSource(sceneName, DISPLAY_SOURCE, urls.displayUrl, width, height);
    const setlist = await ensureBrowserSource(sceneName, SETLIST_SOURCE, urls.setlistUrl, width, height);
    const out = { scene: sceneName, width, height, display, setlist };
    if (urls.back && urls.back.url && urls.back.name) out.back = await ensureBackSource(sceneName, urls.back, width, height);
    return out;
  }

  // 查不到（OBS 忙到逾時、剛重連）不等於「沒在推流」：回傳 active:null 讓呼叫端維持現狀。
  // 以前當成 false，會送 session:stop 把直播中的 Session 收掉，之後的歌都記成 0 秒。
  async function getStreamStatus() {
    try {
      const s = await request('GetStreamStatus');
      return {
        active: typeof s.outputActive === 'boolean' && !s.outputReconnecting ? s.outputActive : null,
        timecode: s.outputTimecode || null,
        durationMs: Number.isFinite(s.outputDuration) && s.outputDuration > 0 ? s.outputDuration : null,
      };
    } catch (e) { return { active: null, timecode: null }; }
  }

  return {
    connect, disconnect, request, createBrowserSources, getStreamStatus, refreshStreamStatus: publishStreamStatus,
    on, isConnected: () => connected, isReconnecting: () => !!reconnectTimer || !!connecting,
    DISPLAY_SOURCE, SETLIST_SOURCE,
  };
})();

// ─── 設定頁 OBS 連動卡片接線（本檔在 app-* 之後載入，AppShared 已就緒）───
(function wireObsCard() {
  const card = document.getElementById('obs-ws-card');
  if (!card) return;
  const $ = (id) => document.getElementById(id);
  const hostEl = $('obs-ws-host'); const portEl = $('obs-ws-port'); const pwEl = $('obs-ws-password');
  const statusEl = $('obs-ws-status'); const connectBtn = $('obs-ws-connect');
  const createBtn = $('obs-ws-create'); const msgEl = $('obs-ws-msg');

  // 上次成功的連線設定記在 localStorage（密碼也一併，純本機、不上傳；同 vk-* 慣例）
  let savedOptions = null;
  try {
    const saved = JSON.parse(localStorage.getItem('vk-obs-ws') || '{}');
    if (saved.host) hostEl.value = saved.host;
    if (saved.port) portEl.value = saved.port;
    if (saved.password) pwEl.value = saved.password;
    if (saved.host) savedOptions = saved;
  } catch (e) { /* 靜默 */ }

  // Keep the original names and results so changing language never re-runs an OBS request.
  let formatMessage = null;
  const showMsg = (value) => {
    formatMessage = typeof value === 'function' ? value : null;
    msgEl.toggleAttribute?.('data-i18n-skip', !!formatMessage);
    msgEl.textContent = formatMessage ? formatMessage() : value || '';
    msgEl.hidden = !value;
  };
  window.addEventListener?.('i18n:change', () => {
    if (formatMessage) msgEl.textContent = formatMessage();
  });
  function showAuthFailure(reason, saved) {
    showMsg(() => window.I18n.t(saved ? 'obs.savedAuthFailed' : 'obs.authFailed', {
      reason: window.I18n.translate(reason).replace(/[。.]$/, ''),
    }));
  }
  function sourceWarning(key, vars, fallback) {
    const text = window.I18n?.t?.(key, vars);
    return text && text !== key ? text : fallback;
  }
  function setConnectedUI(state = {}) {
    statusEl.classList.toggle('is-connected', !!state.connected);
    if (state.connected) {
      statusEl.textContent = '已連線 · 持續監測';
      connectBtn.textContent = '中斷';
      connectBtn.disabled = false;
      createBtn.disabled = false;
    } else if (state.reconnecting) {
      const seconds = Math.ceil((state.retryInMs || 0) / 1000);
      statusEl.textContent = `連線中斷 · ${seconds} 秒後重試`;
      connectBtn.textContent = '停止重連';
      connectBtn.disabled = false;
      createBtn.disabled = true;
    } else if (state.connecting) {
      statusEl.textContent = '連線中…';
      connectBtn.textContent = '取消';
      connectBtn.disabled = false;
      createBtn.disabled = true;
    } else {
      statusEl.textContent = '未連線';
      connectBtn.textContent = '連線';
      connectBtn.disabled = false;
      createBtn.disabled = true;
    }
  }

  function parseTimecodeMs(timecode) {
    const parts = String(timecode || '').trim().split(':');
    if (parts.length !== 3) return null;
    const hours = Number(parts[0]); const minutes = Number(parts[1]); const seconds = Number(parts[2]);
    if (![hours, minutes, seconds].every(Number.isFinite)) return null;
    return Math.max(0, Math.round((hours * 3600 + minutes * 60 + seconds) * 1000));
  }

  let observedStreamActive = false;
  function syncSessionWithStream(stream = {}) {
    // 推流狀態不明（查詢逾時）：不開台也不收台，保留目前的直播 Session。
    if (stream.active !== true && stream.active !== false) {
      SocketClient.send('session:observer-unknown');
      return;
    }
    if (stream.active) {
      const parsed = parseTimecodeMs(stream.timecode);
      const elapsed = parsed > 0 ? parsed : stream.durationMs;
      const startedAt = elapsed > 0 ? Date.now() - elapsed : null;
      // 推流中不代表已知開台時間；查詢失敗退回事件時尤其不能拿現在假裝成新場。
      SocketClient.send('session:start', { source: 'obs', startedAt });
      observedStreamActive = true;
      showMsg(startedAt === null ? (window.I18n?.translate?.('OBS 推流中') || 'OBS 推流中')
        : `OBS 正在推流；直播 Session 已自動同步${stream.timecode ? `（已開台 ${stream.timecode}）` : ''}。`);
    } else {
      SocketClient.send('session:stop', { source: 'obs' });
      const hadObservedStream = observedStreamActive;
      observedStreamActive = false;
      showMsg(hadObservedStream ? 'OBS 已停止推流，直播 Session 已自動收台。' : 'OBS 目前未推流，已重新確認直播 Session 狀態。');
    }
  }

  ObsWs.on('status', (state) => {
    setConnectedUI(state);
    if (!state?.connected) SocketClient.send('session:observer-unknown');
  });
  ObsWs.on('stream', syncSessionWithStream);
  // 開機時 OBS 可能比 Socket.io 先連上，初次 session:start / session:stop 會被丟棄；
  // Socket 連線就緒後主動重查一次 OBS 推流狀態並補送，避免按鈕卡在舊場次狀態。
  if (typeof SocketClient !== 'undefined' && typeof SocketClient.on === 'function') {
    SocketClient.on('connection-change', (connected) => {
      if (connected && ObsWs.isConnected()) {
        ObsWs.refreshStreamStatus();
      }
    });
  }

  connectBtn.addEventListener('click', () => {
    if (ObsWs.isConnected() || ObsWs.isReconnecting()) { ObsWs.disconnect(); return; }
    const opts = { host: hostEl.value, port: parseInt(portEl.value, 10) || 4455, password: pwEl.value };
    connectBtn.disabled = true;
    showMsg('');
    ObsWs.connect(opts).then(() => {
      try { localStorage.setItem('vk-obs-ws', JSON.stringify(opts)); } catch (e) { /* 靜默 */ }
      AppShared.showToast('已連上 OBS', 'success');
    }).catch((err) => {
      if (err?.authFailed) showAuthFailure(err.message, false);
      else showMsg(`${err.message || '連線失敗'}；會持續自動重試，按「停止重連」可取消。`);
    }).finally(() => { if (!ObsWs.isReconnecting()) connectBtn.disabled = false; });
  });

  // 重新整理面板、或 OBS 本身重啟後都恢復上次成功設定，持續維持連線。
  if (savedOptions) {
    setTimeout(() => {
      ObsWs.connect(savedOptions).catch((err) => {
        if (err?.authFailed) showAuthFailure(err.message, true);
        else showMsg('正在恢復 OBS 連線；會持續自動重試。');
      });
    }, 100);
  }

  createBtn.addEventListener('click', () => {
    const urls = {
      displayUrl: (typeof AccessAuth !== 'undefined') ? AccessAuth.sourceUrl('/display') : window.location.origin + '/display',
      setlistUrl: (typeof AccessAuth !== 'undefined') ? AccessAuth.sourceUrl('/setlist') : window.location.origin + '/setlist',
    };
    // 文字PV 開了「使用後景層」才一起建後景來源（名稱跟拖放建立的一樣，寫著放在角色下方）
    const backField = document.getElementById('jizura-backlayer-field');
    const backBox = document.getElementById('ls-jizura-back-layer');
    if (backField && !backField.hidden && backBox && backBox.checked && window.ObsLauncherUrls) {
      const allNames = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].map((l) => window.I18n && window.I18n.catalogs?.[l]?.['system.obsLauncherBackSourceName']).filter(Boolean);
      urls.back = { url: window.ObsLauncherUrls.backUrl(), name: window.ObsLauncherUrls.backSourceName(), allNames };
    }
    createBtn.disabled = true;
    showMsg('建立中…');
    const result = ObsWs.createBrowserSources(urls).catch((error) => {
      if (error?.code === 'OBS_BACK_SOURCE_LIST_UNCONFIRMED') {
        showMsg(() => sourceWarning('system.obsBackSourceListUnconfirmed', null,
          '歌詞與歌單來源已設定。無法確認後景來源清單，這次未變更後景。請再按一次「一鍵建立歌詞＋歌單來源」。'));
        AppShared.showToast(msgEl.textContent, 'warning');
        return null;
      }
      if (error?.code !== 'OBS_SOURCE_GROUP_MEMBERSHIP_UNCONFIRMED') throw error;
      const name = error.sourceName;
      const message = () => sourceWarning('system.obsSourceGroupUnconfirmed', { name },
        `OBS 已接受「${name}」的來源設定更新，但無法確認目前場景的群組內已有同名瀏覽器來源。未新增該場景項目，請先在 OBS 檢查來源清單。`);
      showMsg(() => message() + ' (' + error.code + ')');
      console.warn('[OBS] ' + error.code);
      AppShared.showToast(message(), 'warning');
      return null;
    });
    result.then((r) => {
      if (!r) return;
      showMsg(() => {
        const verb = (result) => window.I18n.t('obs.source.' + result);
        const summary = window.I18n.t('obs.sourcesReady', {
          scene: r.scene, width: r.width, height: r.height,
          lyrics: verb(r.display), setlist: verb(r.setlist),
        });
        if (!r.back) return summary;
        return summary + '\n' + window.I18n.t(r.back.bottom ? 'obs.backBottom' : 'obs.backKept', {
          name: r.back.name, action: verb(r.back.result),
        });
      });
      AppShared.showToast('OBS 來源已就緒', 'success');
    }).catch((err) => {
      if (err.unverifiedSource) {
        const name = err.unverifiedSource;
        showMsg(() => sourceWarning('system.obsSourceUnverified', { name },
          `無法確認「${name}」是瀏覽器來源，未變更這個來源。請先在 OBS 檢查來源名稱與類型。`));
      } else {
        showMsg(() => {
          // OBS comments are external diagnostics, not UI strings.
          let reason = err.message || '未知錯誤';
          if (reason === '連線已由使用者中斷') reason = window.I18n.t('obs.disconnected');
          else if (['OBS 請求失敗', '連線已關閉', '尚未連線', 'OBS 回應逾時', '未知錯誤'].includes(reason)) {
            reason = window.I18n.translate(reason);
          }
          return window.I18n.t('obs.sourceFailed', { reason });
        });
      }
      AppShared.showToast('建立來源失敗', 'warning');
    }).finally(() => { createBtn.disabled = !ObsWs.isConnected(); });
  });
})();
