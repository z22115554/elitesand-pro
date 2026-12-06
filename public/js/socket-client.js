/**
 * Socket.io 客戶端通訊模組 v3 (Phase 5)
 * 負責與後端即時雙向通訊
 * 
 * Phase 5 新增事件：
 * - offset:adjust / offset:set / offset:reset / offset:update
 * - lyrics:manual / lyrics:updated
 * - playlist:export / playlist:import / playlist:exported
 * - state:request / state:recovery
 * - audio:error / audio:skip
 */
const SocketClient = (() => {
  let socket = null;
  let isConnected = false;
  const listeners = {};

  let _clientType = null;

  /**
   * 初始化連線
   * @param {string} clientType - 'controller' | 'display' | 'remote' | 'setlist'
   */
  function init(clientType) {
    _clientType = clientType;
    const start = () => {
    // display/setlist（OBS 疊加層）伺服器端永遠豁免 PIN，這裡帶不帶 pin 都無所謂；
    // controller/remote（面板/手機遙控）若伺服器設了 PIN，握手驗證失敗會收到
    // connect_error('PIN_REQUIRED')，交給 pin-auth.js 跳出輸入框後呼叫 reauth() 重試。
    const pin = (typeof PinAuth !== 'undefined') ? PinAuth.get() : '';
    const controllerToken = (typeof AccessAuth !== 'undefined') ? AccessAuth.getControllerToken() : '';
    const sourceToken = (typeof AccessAuth !== 'undefined') ? AccessAuth.sourceToken() : '';
    socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      auth: { clientType, pin, controllerToken, sourceToken },
    });

    socket.on('connect', () => {
      isConnected = true;
      console.log('[Socket] 已連線:', socket.id);
      socket.emit('client:type', clientType);
      emit('connection-change', true);
      emit('auth:ok');
    });

    socket.on('disconnect', (reason) => {
      isConnected = false;
      console.warn('[Socket] 斷線:', reason);
      emit('connection-change', false);
    });

    socket.on('connect_error', (err) => {
      console.error('[Socket] 連線錯誤:', err.message);
      if (err.message === 'PIN_REQUIRED') emit('auth:required');
      if (err.message === 'CONTROLLER_PAIRING_REQUIRED' || err.message === 'SOURCE_TOKEN_REQUIRED') emit('auth:access-required', err.message);
    });

    // 角色、PIN 與唯讀權限都由伺服器端執行；前端不是安全邊界。
    // 泛用轉接是唯一的 server→client relay；新增廣播不必再修改此檔案。
    socket.onAny((event, ...args) => emit(event, ...args));

    // ─── 接收事件註冊 ───

    // 基礎播放控制

    // 歌詞同步

    // Phase 5: 歌詞更新（手動覆蓋後）

    // 風格 / 羅馬拼音

    // 緊急隱藏

    // 播放列表

    // Phase 5: 播放列表匯出結果

    // Phase 5: 時間偏移

    // Phase 5: OBS 狀態恢復

    // Phase 5: 音訊錯誤

    // 媒體庫

    // Setlist
    // 示範資料：純轉播、不落地存檔，讓面板預覽與真實 OBS 來源都能看到同一份假資料
    // Twitch 點歌：只由桌面控制面板消費，處理完成後回傳結果讓 server 回覆聊天室。

    // 歌詞外觀設定：顯示端據此直接套 CSS 變數（不重渲染、不重跑動畫）。
    // 先前漏接此行 → OBS 只能靠 state:sync 拿設定，連帶每次都重渲染當前行＝拖滑桿卡頓。

    // Phase 7: 變調與變速
    };
    if (typeof AccessAuth !== 'undefined' && typeof AccessAuth.ready === 'function') AccessAuth.ready().finally(start);
    else start();
  }

  /**
   * 發送事件
   */
  function send(event, data) {
    if (socket && isConnected) {
      socket.emit(event, data);
    } else {
      console.warn(`[Socket] 無法發送 (未連線): ${event}`);
      emit('operation:error', { event, message: '伺服器未連線，操作沒有送出' });
      return false;
    }
    return true;
  }

  /**
   * 發送事件（帶 callback，用於需要回應的請求）。timeoutMs 給本來就要跑比較久的請求（例如自動對時要搜歌詞來源）。
   */
  function sendWithCallback(event, data, callback, { timeoutMs = 8000, reportTransportError = true, notifyIfDisconnectedAfterSend = false } = {}) {
    if (socket && isConnected) {
      const connection = socket;
      let done = false;
      const finish = () => {
        if (done) return false;
        done = true;
        clearTimeout(timer);
        if (notifyIfDisconnectedAfterSend) connection.off('disconnect', onDisconnect);
        return true;
      };
      const onDisconnect = () => {
        if (finish() && callback) callback(null, { code: 'DISCONNECTED_AFTER_SEND' });
      };
      const timer = setTimeout(() => {
        if (!finish()) return;
        if (reportTransportError) emit('operation:error', { event, message: '伺服器回應逾時，操作可能未完成' });
        if (callback) callback(null, { code: 'TIMEOUT' });
      }, timeoutMs);
      if (notifyIfDisconnectedAfterSend) connection.on('disconnect', onDisconnect);
      connection.emit(event, data, (...args) => {
        if (finish() && callback) callback(...args);
      });
    } else {
      console.warn(`[Socket] 無法發送 (未連線): ${event}`);
      if (reportTransportError) emit('operation:error', { event, message: '伺服器未連線，操作沒有送出' });
      if (callback) callback(null, { code: 'DISCONNECTED' });
    }
  }

  /**
   * 註冊事件監聽
   */
  function on(event, callback) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(callback);
  }

  /**
   * 移除事件監聽
   */
  function off(event, callback) {
    if (!listeners[event]) return;
    if (callback) {
      listeners[event] = listeners[event].filter((cb) => cb !== callback);
    } else {
      delete listeners[event];
    }
  }

  /**
   * 觸發本地事件
   */
  function emit(event, ...args) {
    if (listeners[event]) {
      listeners[event].forEach((cb) => {
        try {
          cb(...args);
        } catch (err) {
          console.error(`[Socket] 事件處理錯誤 (${event}):`, err);
        }
      });
    }
  }

  function connected() {
    return isConnected;
  }

  function getId() {
    return socket ? socket.id : null;
  }

  /**
   * 用新輸入的 PIN 重新連線（PinAuth 的登入 modal 驗證成功後呼叫）。
   */
  function reauth(pin) {
    if (typeof PinAuth !== 'undefined') PinAuth.set(pin);
    if (!socket) return;
    socket.auth = {
      clientType: _clientType,
      pin,
      controllerToken: (typeof AccessAuth !== 'undefined') ? AccessAuth.getControllerToken() : '',
      sourceToken: (typeof AccessAuth !== 'undefined') ? AccessAuth.sourceToken() : '',
    };
    socket.disconnect();
    socket.connect();
  }

  return {
    init,
    send,
    sendWithCallback,
    on,
    off,
    connected,
    getId,
    reauth,
  };
})();
