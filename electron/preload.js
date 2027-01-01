'use strict';

const { contextBridge, ipcRenderer } = require('electron');

if (typeof process !== 'undefined' && process.isMainFrame) {
  // Read the normalized DOM locale from the main frame. Do not expose a new bridge method.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('i18n:change', () => {
      const locale = document.documentElement.lang;
      if (locale) ipcRenderer.send('elitesand:panel-locale', locale);
    });
  }

  contextBridge.exposeInMainWorld('electronVocal', Object.freeze({
    invoke(cmd, args = {}) {
      if ((cmd === 'install_obs_plugin' || cmd === 'setup_obs_scene' || cmd === 'restore_obs_scene') && !globalThis.navigator?.userActivation?.isActive)
        return Promise.resolve({ ok:false, error:{ code:'forbidden', message:'請直接點選操作按鈕。' } });
      return ipcRenderer.invoke('elitesand:vocal', cmd, args);
    },
  }));
}

// Keep Electron-specific access deliberately tiny. The control panel retains
// its existing localhost HTTP and Socket.io boundary, including PIN.
contextBridge.exposeInMainWorld('ElitesandShell', Object.freeze({
  liveStageSupported: typeof process !== 'undefined' && process.platform === 'win32' && process.isMainFrame,
  liveStage(action) {
    if (action !== 'state' && (!['open', 'close'].includes(action) || !globalThis.navigator?.userActivation?.isActive)) {
      return Promise.resolve(null);
    }
    return ipcRenderer.invoke('elitesand:live-stage', action);
  },
  onLiveStageStatus(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('elitesand:live-stage-status', listener);
    return () => ipcRenderer.removeListener('elitesand:live-stage-status', listener);
  },
  sendStageClock(packet) {
    ipcRenderer.send('elitesand:live-stage-clock', packet);
  },
  onCloseRequested(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, installing) => callback(installing === true || installing === 'unknown' ? installing : false);
    ipcRenderer.on('elitesand:close-requested', listener);
    return () => ipcRenderer.removeListener('elitesand:close-requested', listener);
  },
  decideClose(action) {
    if (action === 'quit' || action === 'tray' || action === 'cancel') ipcRenderer.send('elitesand:close-decision', action);
  },
  windowControl(action) {
    if (action === 'minimize' || action === 'toggle-maximize' || action === 'close') {
      ipcRenderer.send('elitesand:window-control', action);
    }
  },
  onWindowMaximized(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, isMaximized) => callback(Boolean(isMaximized));
    ipcRenderer.on('elitesand:window-maximized', listener);
    return () => ipcRenderer.removeListener('elitesand:window-maximized', listener);
  },
  aiStorage(action, group) {
    return ipcRenderer.invoke('elitesand:ai-storage', action, group);
  },
  christmasCards(action, data) {
    return ipcRenderer.invoke('elitesand:christmas-cards', action, data);
  },
  chooseMediaLocation() {
    return ipcRenderer.invoke('elitesand:choose-media-location');
  },
  restartAfterMediaMigration() {
    return ipcRenderer.invoke('elitesand:restart-after-media-migration');
  },
  confirmRendererRecovery() { return ipcRenderer.invoke('elitesand:confirm-renderer-recovery'); },
  restartForUpdateCheck() {
    return ipcRenderer.invoke('elitesand:restart-for-update-check');
  },
  openGithubReleasePage(url) {
    return ipcRenderer.invoke('elitesand:open-github-release-page', url);
  },
  cloudflareUpdateCheck() {
    return ipcRenderer.invoke('elitesand:cloudflare-update-check');
  },
  // The plan the cold-start gate already found (and the user deferred), so the
  // running panel can show "an update is available" without a second check.
  pendingUpdate() {
    return ipcRenderer.invoke('elitesand:pending-update');
  },
  onCloudflareUpdateProgress(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('elitesand:cloudflare-update-progress', listener);
    return () => ipcRenderer.removeListener('elitesand:cloudflare-update-progress', listener);
  },
  // A fixed Spout surface only. Do not expose a generic IPC bridge or allow
  // renderer-controlled channels/filesystem access.
  spout: Object.freeze({
    getStatus() { return ipcRenderer.invoke('elitesand:spout-status'); },
    getIssueDiagnostics() { return ipcRenderer.invoke('elitesand:spout-issue-diagnostics'); },
    saveSettings(options) { return ipcRenderer.invoke('elitesand:spout-save-settings', options); },
    saveGpuPreference(preference) { return ipcRenderer.invoke('elitesand:spout-save-gpu', preference); },
    start(options) { return ipcRenderer.invoke('elitesand:spout-start', options); },
    stop() { return ipcRenderer.invoke('elitesand:spout-stop'); },
  }),
  // WebGPU 人聲分離引擎（實驗性）：設定頁開關切換時呼叫，讓隱藏視窗立刻反映新狀態，
  // 不用重啟整個 App。設定本身的持久化走既有 HTTP（/api/webgpu-separation/settings），
  // 這裡只負責讓 Electron 主程序知道「現在要不要讓那個隱藏視窗活著」。
  // OBS 啟動頁拖放：只送固定 kind，路徑由主程序決定。
  // 文字PV 後景（lyrics-back）另帶面板語言，主程序依語言挑檔名（OBS 用檔名當來源名稱）；語言也只認固定值。
  startObsLauncherDrag(kind, locale) {
    if (kind === 'lyrics' || kind === 'setlist') ipcRenderer.send('elitesand:obs-launcher-drag', kind);
    else if (kind === 'lyrics-back' && ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].includes(locale)) ipcRenderer.send('elitesand:obs-launcher-drag', kind, locale);
  },
  onObsLauncherDragFailed(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, code) => {
      if (code === 'OBS_LAUNCHER_FILE_UNAVAILABLE' || code === 'OBS_LAUNCHER_DRAG_FAILED') callback(code);
    };
    ipcRenderer.on('elitesand:obs-launcher-drag-failed', listener);
    return () => ipcRenderer.removeListener('elitesand:obs-launcher-drag-failed', listener);
  },
  // 快捷鍵：讀／存整份設定（全域那份由主程序註冊），以及收到全域快捷鍵時要執行的動作 id。
  hotkeys: Object.freeze({
    get() { return ipcRenderer.invoke('elitesand:hotkeys-get'); },
    set(payload) { return ipcRenderer.invoke('elitesand:hotkeys-set', payload); },
    onTrigger(callback) {
      if (typeof callback !== 'function') return () => {};
      const listener = (_event, action) => { if (typeof action === 'string') callback(action); };
      ipcRenderer.on('elitesand:hotkey', listener);
      return () => ipcRenderer.removeListener('elitesand:hotkey', listener);
    },
  }),
  // 預覽底圖「擷取視窗」：列出視窗／螢幕、選定一個（只對下一次 getDisplayMedia 有效）。
  // 影像串流本身由頁面用標準的 navigator.mediaDevices.getDisplayMedia 取得，這裡不傳任何影像。
  windowCapture: Object.freeze({
    listSources() { return ipcRenderer.invoke('elitesand:capture-sources'); },
    arm(id) { return typeof id === 'string' ? ipcRenderer.invoke('elitesand:capture-arm', id) : Promise.resolve(false); },
  }),
  webgpuEngine: Object.freeze({
    setEnabled(enabled) { return ipcRenderer.invoke('elitesand:webgpu-engine-toggle', !!enabled); },
  }),
}));
