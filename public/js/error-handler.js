/**
 * Elitesand Pro 前端統一錯誤處理與通知系統
 * 
 * 功能：
 * - 全域錯誤捕獲 (window.onerror, unhandledrejection)
 * - 增強版 Toast 通知（支援 info/success/warning/error 四種類型）
 * - 連線狀態變更通知
 * - 音訊錯誤通知
 * - 輸入驗證工具函數
 * - 防呆檢查
 */
const ErrorHandler = (() => {
  const { escapeHtml } = SharedUtils;
  const fallbackCatalog = Object.freeze({ ...(window.I18n?.catalogs?.['zh-TW'] || {}) });
  const fallbackT = (key, vars = {}) => {
    const template = fallbackCatalog[key];
    return typeof template === 'string'
      ? template.replace(/\{([^}]+)\}/g, (token, name) => Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : token)
      : '';
  };
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : fallbackT(key, vars);
  const currentLocale = () => window.I18n?.current?.() || 'zh-TW';
  const formatNumber = (value, options) => new Intl.NumberFormat(currentLocale(), options).format(value);
  const formatMegabytes = (bytes) => formatNumber(bytes / 1024 / 1024, { maximumFractionDigits: 1 });
  const historySourceKeys = Object.freeze({
    'operation-error': 'errorHistory.source.operation',
    '操作錯誤': 'errorHistory.source.operation',
    warning: 'errorHistory.source.warning',
    '警告': 'errorHistory.source.warning',
  });
  const localizeHistorySource = (source) => historySourceKeys[source] ? t(historySourceKeys[source]) : source;

  // Toast 佇列（支援多條同時顯示）
  let toastContainer = null;
  let toastQueue = [];
  const MAX_TOASTS = 5;
  const TOAST_DURATION = 4000;
  const HISTORY_KEY = 'elite-error-history-v1';
  const MAX_HISTORY = 30;
  let initialized = false;
  let errorHistory = loadHistory();

  // 錯誤計數器（防止錯誤訊息洗版）
  let errorCounts = {};
  const MAX_SAME_ERROR = 3; // 同一錯誤最多顯示 3 次
  const ERROR_COOLDOWN = 10000; // 10 秒冷卻

  /**
   * 初始化錯誤處理系統
   */
  function init() {
    if (initialized) return;
    initialized = true;
    // 建立 Toast 容器
    toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'toast-container';
      toastContainer.className = 'toast-container';
      document.body.appendChild(toastContainer);
    }

    // 全域錯誤捕獲
    window.addEventListener('error', (event) => {
      logError('Global', event.message, {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      });
      // 不阻止預設行為，讓開發者工具也能看到
    });

    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      logError('Promise', reason?.message || String(reason), {
        stack: reason?.stack,
      });
    });

    bindHistoryUI();
    renderHistory();
    window.addEventListener('i18n:change', renderHistory);

    console.log('[ErrorHandler] 已初始化');
  }

  /**
   * 顯示 Toast 通知
   */
  function showToast(message, type = 'info', duration = TOAST_DURATION, action = null) {
    if (!toastContainer) init();

    // 防洗版：同一訊息冷卻
    const key = `${type}:${message}`;
    const now = Date.now();
    if (errorCounts[key]) {
      if (errorCounts[key].count >= MAX_SAME_ERROR && now - errorCounts[key].lastTime < ERROR_COOLDOWN) {
        return; // 冷卻中，不顯示
      }
      errorCounts[key].count++;
      errorCounts[key].lastTime = now;
    } else {
      errorCounts[key] = { count: 1, lastTime: now };
    }

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${type}`;
    const closeLabel = typeof window !== 'undefined' && window.I18n
      ? window.I18n.t('common.close')
      : '關閉';

    toast.innerHTML = `
      <span class="toast-dot"></span>
      <span class="toast-message">${escapeHtml(message)}</span>
      <button class="toast-close" data-i18n-title="common.close" data-i18n-aria-label="common.close" title="${escapeHtml(closeLabel)}" aria-label="${escapeHtml(closeLabel)}">&times;</button>
    `;

    // 關閉按鈕
    toast.querySelector('.toast-close').addEventListener('click', () => {
      removeToast(toast);
    });

    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-sm btn-ghost';
      button.textContent = action.label;
      button.addEventListener('click', () => { removeToast(toast); action.run(); });
      toast.insertBefore(button, toast.querySelector('.toast-close'));
    }

    toastContainer.appendChild(toast);
    toastQueue.push(toast);

    // 限制同時顯示數量
    while (toastQueue.length > MAX_TOASTS) {
      // Remove overflow synchronously so the queue shrinks during this loop.
      removeToast(toastQueue[0], { immediate: true });
    }

    // 入場動畫
    requestAnimationFrame(() => {
      toast.classList.add('toast-visible');
    });

    // 自動消失
    if (duration > 0) {
      toast._timeout = setTimeout(() => {
        removeToast(toast);
      }, duration);
    }

    // 同時記錄到 console
    const consoleFn = type === 'error' ? console.error : type === 'warning' ? console.warn : console.log;
    consoleFn(`[${type.toUpperCase()}] ${message}`);
    if (type === 'error' || type === 'warning') recordError(type === 'error' ? 'operation-error' : 'warning', message);
  }

  function removeToast(toast, { immediate = false } = {}) {
    if (!toast || toast._toastClosing) return;
    toast._toastClosing = true;
    clearTimeout(toast._timeout);

    // The queue must change before an exit animation starts.
    toastQueue = toastQueue.filter(t => t !== toast);
    if (!toast.parentNode) return;

    if (immediate) {
      toast.parentNode.removeChild(toast);
      return;
    }

    toast.classList.remove('toast-visible');
    toast.classList.add('toast-exit');
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 300);
  }

  /**
   * 記錄錯誤到 console（結構化格式）
   */
  function logError(source, message, extra = {}) {
    const timestamp = new Date().toISOString();
    const logEntry = { timestamp, source, message, ...extra };
    console.error(`[ErrorHandler][${source}] ${message}`, logEntry);
    recordError(source, message);
  }

  function redact(value) {
    return String(value || '')
      .replace(/\b(Bearer|OAuth)\s+[A-Za-z0-9._~-]+/gi, '$1 [redacted]')
      .replace(/("(?:access|refresh)_?token"\s*:\s*")[^"]+/gi, '$1[redacted]')
      .replace(/\bPIN\s*[:=]\s*\d+/gi, 'PIN: [redacted]')
      .slice(0, 1000);
  }

  function loadHistory() {
    try {
      const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(value) ? value.slice(0, MAX_HISTORY) : [];
    } catch (_) { return []; }
  }

  function saveHistory() {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(errorHistory)); } catch (_) { /* 儲存額滿不影響主流程 */ }
  }

  function recordError(source, message) {
    const entry = { timestamp: new Date().toISOString(), source: redact(source), message: redact(message) };
    const latest = errorHistory[0];
    if (latest && latest.source === entry.source && latest.message === entry.message
      && Date.now() - Date.parse(latest.timestamp) < 1000) return;
    errorHistory.unshift(entry);
    errorHistory = errorHistory.slice(0, MAX_HISTORY);
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    const list = document.getElementById('error-history-list');
    const count = document.getElementById('error-history-count');
    if (count) count.textContent = formatNumber(errorHistory.length);
    if (!list) return;
    list.textContent = '';
    if (!errorHistory.length) {
      const empty = document.createElement('div');
      empty.className = 'error-history-empty';
      empty.textContent = t('errorHistory.empty');
      list.appendChild(empty);
      return;
    }
    for (const entry of errorHistory) {
      const item = document.createElement('div');
      item.className = 'error-history-item';
      const head = document.createElement('div');
      head.className = 'error-history-item-head';
      const source = document.createElement('span');
      source.textContent = localizeHistorySource(entry.source);
      const time = document.createElement('time');
      time.textContent = new Intl.DateTimeFormat(currentLocale(), {
        dateStyle: 'short', timeStyle: 'medium',
      }).format(new Date(entry.timestamp));
      const message = document.createElement('div');
      message.className = 'error-history-item-message';
      message.textContent = entry.message;
      head.append(source, time);
      item.append(head, message);
      list.appendChild(item);
    }
  }

  function historyText() {
    return errorHistory.map(entry => `[${entry.timestamp}] [${entry.source}] ${entry.message}`).join('\n');
  }

  function bindHistoryUI() {
    const copy = document.getElementById('error-history-copy');
    const clear = document.getElementById('error-history-clear');
    if (copy) copy.addEventListener('click', async () => {
      if (!errorHistory.length) return showToast(t('errorHistory.empty'), 'info');
      try {
        await navigator.clipboard.writeText(historyText());
        showToast(t('errorHistory.copied'), 'success');
      } catch (_) { showToast(t('errorHistory.clipboardUnavailable'), 'error'); }
    });
    if (clear) clear.addEventListener('click', () => {
      errorHistory = [];
      saveHistory();
      renderHistory();
      showToast(t('errorHistory.cleared'), 'info');
    });
  }

  // ═══════════════════════════════════════════
  // 輸入驗證工具（防呆）
  // ═══════════════════════════════════════════

  // 與 server/utils/youtube-url.js 的 parseYouTubeUrl 同一套規則。面板若比伺服器嚴格，
  // 使用者貼上 m.youtube.com、v= 不在第一個參數（?si=…&v=）、/live/ 歌枠存檔或沒打 https://
  // 的連結時，會在送出前就被擋下，而伺服器其實接受這些連結。
  const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'music.youtube.com', 'm.youtube.com', 'youtu.be'];
  // 同伺服器：網址後面直接接的標點（「…youtu.be/xxxx。」）先剝掉。
  const YOUTUBE_TRAILING_JUNK = /[\s\u3000-\u303f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65\u2026\u2027\u00b7.,!?;:)\]}'"]+$/u;
  function youtubeVideoIdFromUrl(value) {
    value = String(value || '').trim().replace(YOUTUBE_TRAILING_JUNK, '');
    let url;
    try { url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`); } catch (_) { return ''; }
    const host = url.hostname.toLowerCase();
    if (!YOUTUBE_HOSTS.includes(host)) return '';
    let videoId = '';
    if (host === 'youtu.be') videoId = url.pathname.split('/').filter(Boolean)[0] || '';
    else if (url.pathname === '/watch') videoId = url.searchParams.get('v') || '';
    else {
      const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{6,18})/);
      videoId = match ? match[1] : '';
    }
    return /^[A-Za-z0-9_-]{6,18}$/.test(videoId) ? videoId : '';
  }

  /**
   * 驗證 YouTube URL 格式
   */
  function validateYouTubeUrl(url) {
    if (!url || typeof url !== 'string') {
      return { valid: false, message: t('validation.youtubeRequired') };
    }
    const trimmed = url.trim().replace(YOUTUBE_TRAILING_JUNK, '');
    if (!trimmed) {
      return { valid: false, message: t('validation.youtubeRequired') };
    }
    if (!youtubeVideoIdFromUrl(trimmed)) {
      return { valid: false, message: t('validation.youtubeInvalid') };
    }
    return { valid: true, url: trimmed };
  }

  /**
   * 驗證音訊檔案
   */
  function validateAudioFile(file, { sizeOnly = false } = {}) {
    if (!file) {
      return { valid: false, message: t('validation.fileMissing') };
    }
    if (!sizeOnly) {
      const allowed = ['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac', '.wma'];
      const ext = '.' + (file.name || '').split('.').pop().toLowerCase();
      if (!allowed.includes(ext)) {
        return { valid: false, message: t('validation.unsupportedFormat', { ext, formats: allowed.join(', ') }) };
      }
    }
    const limit = 200; // MiB, same limit as the local audio import endpoint.
    if (file.size > limit * 1024 * 1024) {
      if (sizeOnly) return { valid: false, limit };
      return { valid: false, message: t('validation.audioFileTooLarge', { size: formatMegabytes(file.size), limit: formatNumber(limit) }) };
    }
    return { valid: true };
  }

  // Other pickers only apply the size preflight; leave their format rules to the server.
  function filterOversizeAudioUploads(files) {
    const accepted = [], skippedNames = [];
    let limit = 0;
    for (const file of Array.from(files)) {
      const size = validateAudioFile(file, { sizeOnly: true });
      if (!size.limit) accepted.push(file);
      else { skippedNames.push(file.name); limit = size.limit; }
    }
    const warning = skippedNames.length ? [
      t('import.failedAudioFiles', { files: skippedNames.join(', ') }),
      t('import.audioUploadTooLarge', { limit }),
    ].join(' ') : '';
    return { files: accepted, warning };
  }

  /**
   * 驗證歌詞檔案
   */
  function validateLyricsFile(file) {
    if (!file) {
      return { valid: false, message: t('validation.lyricsFileMissing') };
    }
    const allowed = ['.lrc', '.srt', '.vtt', '.txt', '.krc'];
    const ext = '.' + (file.name || '').split('.').pop().toLowerCase();
    if (!allowed.includes(ext)) {
      return { valid: false, message: t('validation.unsupportedFormat', { ext, formats: allowed.join(', ') }) };
    }
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      return { valid: false, message: t('validation.lyricsFileTooLarge', { size: formatMegabytes(file.size), limit: formatNumber(5) }) };
    }
    return { valid: true };
  }

  /**
   * 驗證歌詞文字內容
   */
  function validateLyricsContent(content) {
    if (!content || typeof content !== 'string') {
      return { valid: false, message: t('validation.lyricsRequired') };
    }
    const trimmed = content.trim();
    if (!trimmed) {
      return { valid: false, message: t('validation.lyricsEmpty') };
    }
    if (trimmed.length > 1000000) { // 1MB 文字上限
      return { valid: false, message: t('validation.lyricsTooLong', { limit: formatNumber(1000000) }) };
    }
    return { valid: true, content: trimmed };
  }

  /**
   * 限制數值範圍
   */
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  /**
   * 防抖函數
   */
  function debounce(fn, delay = 300) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  /**
   * 安全的 JSON 解析
   */
  function safeJsonParse(str, fallback = null) {
    try {
      return JSON.parse(str);
    } catch (e) {
      return fallback;
    }
  }

  /**
   * 安全的 fetch 封裝（含超時和錯誤處理）
   */
  async function safeFetch(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let errorMsg = t('network.requestFailed', { status: formatNumber(response.status) });
        try {
          const data = JSON.parse(text);
          errorMsg = data.error || data.details || errorMsg;
        } catch (e) {
          // 非 JSON 回應
        }
        throw new Error(errorMsg);
      }

      return await response.json();
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        throw new Error(t('network.requestTimedOut'));
      }
      throw err;
    }
  }

  return {
    init,
    showToast,
    logError,
    validateYouTubeUrl,
    validateAudioFile,
    filterOversizeAudioUploads,
    validateLyricsFile,
    validateLyricsContent,
    clamp,
    debounce,
    safeJsonParse,
    safeFetch,
    getHistory: () => errorHistory.map(entry => ({ ...entry })),
    clearHistory: () => { errorHistory = []; saveHistory(); renderHistory(); },
  };
})();
