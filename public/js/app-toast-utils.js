/**
 * 通用 UI 小工具 —— toast 通知、連線狀態指示、更新檢查橫幅。
 * 對外暴露 AppShared.showToast，供其他所有模組呼叫。
 */
(function () {
  'use strict';

  const { dom } = AppShared;
  const t = (key) => (
    typeof window !== 'undefined' && window.I18n ? window.I18n.t(key) : key
  );

  // OBS 瀏覽器來源曾經連上、但控制台服務重啟後沒有回來時，OBS 可能還停在
  // 服務離線期間的透明頁面。這只能在同一個控制台工作階段確定，不能把首次
  // 尚未設定 OBS 的人誤判成故障；故只記憶本頁實際看過的正式來源連線。
  const OBS_SOURCE_RECOVERY_DELAY_MS = 5000;
  let latestClientCounts = null;
  let sourcesBeforeServerDisconnect = { display: false, setlist: false };
  let sourceRecoveryPending = false;
  let sourceRecoveryTimer = null;
  let lastSourceRecoveryWarning = null;

  function clearSourceRecoveryTimer() {
    if (sourceRecoveryTimer) clearTimeout(sourceRecoveryTimer);
    sourceRecoveryTimer = null;
  }

  function missingRecoveredSources(counts = latestClientCounts || {}) {
    const missing = [];
    if (sourcesBeforeServerDisconnect.display && !(counts.displays > 0)) missing.push('歌詞');
    if (sourcesBeforeServerDisconnect.setlist && !(counts.setlists > 0)) missing.push('歌單');
    return missing;
  }

  function settleSourceRecoveryHint() {
    clearSourceRecoveryTimer();
    if (!sourceRecoveryPending) return;
    sourceRecoveryTimer = setTimeout(() => {
      sourceRecoveryTimer = null;
      const missing = missingRecoveredSources();
      sourceRecoveryPending = false;
      if (!missing.length) {
        lastSourceRecoveryWarning = null;
        return;
      }
      const warningKey = missing.join(',');
      if (warningKey === lastSourceRecoveryWarning) return;
      lastSourceRecoveryWarning = warningKey;
      showToast(`控制台已重新連線，但 OBS ${missing.join('、')}來源沒有重新連回來。請在 OBS 對該瀏覽器來源按右鍵 → 重新整理快取。`, 'warning');
    }, OBS_SOURCE_RECOVERY_DELAY_MS);
  }

  // ═══════════════════════════════════════════
  // 連線狀態
  // ═══════════════════════════════════════════

  SocketClient.on('connection-change', (connected) => {
    const banner = document.getElementById('connection-banner');
    if (connected) {
      dom.connectionStatus.className = 'status-dot connected';
      dom.connectionText.textContent = t('status.connected');
      if (banner) banner.classList.remove('visible');
      settleSourceRecoveryHint();
    } else {
      // 用本輪最新狀態，不拿已移除的來源當成故障。若上一輪的恢復還沒結束，
      // 則保留仍在等的來源（連線可能在還沒收到完整狀態前又中斷）。
      if (latestClientCounts) {
        sourcesBeforeServerDisconnect = {
          display: latestClientCounts.displays > 0 || (sourceRecoveryPending && sourcesBeforeServerDisconnect.display),
          setlist: latestClientCounts.setlists > 0 || (sourceRecoveryPending && sourcesBeforeServerDisconnect.setlist),
        };
      }
      sourceRecoveryPending = sourcesBeforeServerDisconnect.display || sourcesBeforeServerDisconnect.setlist;
      latestClientCounts = null;
      clearSourceRecoveryTimer();
      dom.connectionStatus.className = 'status-dot disconnected';
      dom.connectionText.textContent = t('status.connecting');
      if (banner) banner.classList.add('visible');
    }
  });
  SocketClient.on('operation:error', (data = {}) => showToast(data.message || '操作失敗', 'error'));
  SocketClient.on('server:alert', (data = {}) => {
    if (data.code === 'PUBLIC_REQUEST_PENDING_SAVE_FAILED') {
      showToast(t('publicRequest.pendingSaveFailed'), 'warning');
      return;
    }
    if (data.code === 'TWITCH_PENDING_SAVE_FAILED') {
      showToast(t('twitch.pendingSaveFailed'), 'warning');
      return;
    }
    showToast(`${data.area || '伺服器'}失敗：${data.message || '請檢查 logs'}`, 'error');
  });

  function setSourceStatus(el, connected, source) {
    if (!el) return;
    el.classList.toggle('connected', connected);
    el.classList.toggle('disconnected', !connected);
    const key = `status.${source}${connected ? 'Connected' : 'Disconnected'}`;
    el.setAttribute('aria-label', t(key));
    el.textContent = t(key);
  }

  let lastDisplayBuildWarning = null;
  function setDisplayRuntimeStatus(counts) {
    const el = dom.displaySourceStatus;
    if (!el) return;
    const connected = (counts.displays || 0) > 0;
    const runtime = counts.displayRuntime;
    if (!connected) {
      lastDisplayBuildWarning = null;
      setSourceStatus(el, false, 'lyrics');
      return;
    }

    const stale = Number(runtime?.stale || 0);
    const unreported = Number(runtime?.unreported || 0);
    const pending = Number(runtime?.pending || 0);
    el.classList.remove('connected', 'disconnected', 'pending', 'stale');
    if (stale || unreported) {
      el.classList.add('stale');
      el.textContent = t('status.lyricsStale');
      el.setAttribute('aria-label', t('status.lyricsStaleAria'));
      const warningKey = `${runtime?.expectedBuild || ''}:${stale}:${unreported}`;
      if (warningKey !== lastDisplayBuildWarning) {
        lastDisplayBuildWarning = warningKey;
        showToast(t('status.lyricsStaleWarning'), 'warning');
      }
      return;
    }
    lastDisplayBuildWarning = null;
    if (pending) {
      el.classList.add('pending');
      el.textContent = t('status.lyricsPending');
      el.setAttribute('aria-label', t('status.lyricsPendingAria'));
      return;
    }
    setSourceStatus(el, true, 'lyrics');
  }

  SocketClient.on('client:counts', (counts = {}) => {
    latestClientCounts = counts;
    setDisplayRuntimeStatus(counts);
    setSourceStatus(dom.setlistSourceStatus, (counts.setlists || 0) > 0, 'setlist');
    const missing = missingRecoveredSources(counts);
    if (!missing.length) {
      lastSourceRecoveryWarning = null;
      if (sourceRecoveryPending) {
        sourceRecoveryPending = false;
        clearSourceRecoveryTimer();
      }
    }
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('i18n:change', () => {
      dom.connectionText.textContent = t(dom.connectionStatus.classList.contains('connected')
        ? 'status.connected' : 'status.connecting');
      if (latestClientCounts) {
        setDisplayRuntimeStatus(latestClientCounts);
        setSourceStatus(dom.setlistSourceStatus, (latestClientCounts.setlists || 0) > 0, 'setlist');
      }
    });
  }

  // ═══════════════════════════════════════════
  // Toast 通知
  // ═══════════════════════════════════════════

  function showToast(message, type = 'info') {
    if (typeof ErrorHandler !== 'undefined') {
      ErrorHandler.showToast(message, type);
    } else {
      // Fallback
      let toastEl = document.getElementById('app-toast');
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.id = 'app-toast';
        toastEl.className = 'toast-notification';
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = message;
      toastEl.className = `toast-notification ${type}`;
      toastEl.classList.add('visible');
      setTimeout(() => { toastEl.classList.remove('visible'); }, 4000);
    }
  }

  // 供其他所有模組呼叫
  AppShared.showToast = showToast;
})();
