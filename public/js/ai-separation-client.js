(() => {
  'use strict';

  const states = new Map();
  const subscribers = new Set();
  let ensurePromise = null;
  // WebGPU 隱藏引擎預熱一次就好：以前每個呼叫端（含每 500ms 的安裝輪詢）都各起一輪
  // 20 次的連線等待，setEnabled() 若卡住就整批堆疊、把 /api/webgpu-separation/settings
  // 打爆，安裝視窗也因為 await 卡在預熱前而永遠關不掉。
  let webgpuWarmInFlight = null;
  // 這台有沒有 CUDA 只探測一次就夠（硬體不會在同一次執行中變動）。true 就完全不預熱
  // WebGPU——CUDA 能用時預熱只是白白讓隱藏視窗（含一整顆 WebGPU 推論 runtime）跟著
  // App 整場閒置待命；沒有 CUDA 才提早暖機，讓真正需要它的人不用乾等冷啟。
  let cudaAvailableCache = null;
  let cudaProbe = null;
  async function isCudaAvailable() {
    if (cudaAvailableCache !== null) return cudaAvailableCache;
    if (cudaProbe) return cudaProbe;
    cudaProbe = probeCuda().finally(() => { cudaProbe = null; });
    return cudaProbe;
  }

  async function probeCuda() {
    try {
      const response = await fetch('/api/ai-separation/cuda-status', {
        cache: 'no-store',
        headers: typeof AccessAuth !== 'undefined' ? AccessAuth.headers() : {},
        signal: AbortSignal.timeout(16000),
      });
      if (!response.ok) return false;
      const data = await response.json();
      cudaAvailableCache = data?.cudaAvailable === true;
    } catch (_) {
      // 探測不到就當作「不確定」，寧可預熱（維持舊行為）也不要讓真的沒有 CUDA
      // 的人因為這支端點打不到而永遠拿不到 WebGPU 暖機。
      return false; // 連線問題不寫入硬體快取，實際製作時可再查。
    }
    return cudaAvailableCache;
  }

  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;

  function normalizePercent(value, stage) {
    if (stage === 'done') return 100;
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.round(Math.max(0, Math.min(100, number <= 1 ? number * 100 : number)));
  }

  function labelKey(stage, error) {
    if (stage === 'queued') return 'aiJob.queued';
    if (stage === 'preparing' || stage === 'load') return 'aiJob.preparing';
    if (stage === 'fallback-webgpu' || stage === 'canary') return 'aiJob.webgpuFallback';
    if (stage === 'fallback-cpu') return 'aiJob.cpuFallback';
    if (stage === 'download-model') return 'aiJob.preparingModel';
    if (stage === 'download-audio' || stage === 'decode') return 'aiJob.preparingAudio';
    if (stage === 'done') return 'aiJob.done';
    // 引擎根本起不來（例如打包版缺了 Python sidecar）跟「這首歌分離失敗」是兩件事，
    // 使用者要能分辨「重試沒有意義、該重裝」。
    if (stage === 'error') {
      if (error === 'ENGINE_INTERRUPTED') return 'aiJob.engineInterrupted';
      return error === 'ENGINE_UNAVAILABLE' ? 'aiJob.engineUnavailable' : 'aiJob.error';
    }
    if (stage === 'cancelled') return 'aiJob.cancelled';
    return 'aiJob.separating';
  }

  const cancelledIdentitySubscribers = new Set();

  function ingestNormalizedProgress(payload) {
    if (!payload || payload.trackId === undefined || payload.trackId === null) return null;
    const trackId = String(payload.trackId);
    // 取消：清掉即時狀態，讓按鈕翻回「製作 AI 伴奏」，並通知訂閱者重畫。
    if (payload.stage === 'cancelled') {
      states.delete(trackId);
      subscribers.forEach((subscriber) => subscriber({ trackId, stage: 'cancelled', percent: 0 }));
      return null;
    }
    const state = {
      trackId,
      jobId: payload.jobId || states.get(trackId)?.jobId || null,
      stage: payload.stage || 'preparing',
      percent: normalizePercent(payload.progress, payload.stage),
      queuePosition: Number(payload.queuePosition) || 0,
      error: payload.error || null,
      errorMessage: payload.errorMessage || null,
      updatedAt: Date.now(),
    };
    state.labelKey = labelKey(state.stage, state.error);
    states.set(trackId, state);
    subscribers.forEach((subscriber) => subscriber(state));
    return state;
  }

  function ingest(payload) {
    const result = ingestNormalizedProgress(payload);
    // Only the live cancellation event can identify an outstanding start request.
    if (payload?.stage === 'cancelled' && payload.trackId != null
        && typeof payload.jobId === 'string' && payload.jobId) {
      const trackId = String(payload.trackId);
      cancelledIdentitySubscribers.forEach((subscriber) => subscriber(trackId, payload.jobId));
    }
    return result;
  }

  SocketClient.on('separation:progress', ingest);

  function subscribe(subscriber, { replay = true } = {}) {
    subscribers.add(subscriber);
    if (replay) states.forEach((state) => subscriber(state));
    return () => subscribers.delete(subscriber);
  }

  function subscribeCancelledIdentity(subscriber) {
    cancelledIdentitySubscribers.add(subscriber);
    return () => cancelledIdentitySubscribers.delete(subscriber);
  }

  async function getBundleStatus({ includeJobs = true } = {}) {
    const url = '/api/ai-separation/bundle-status' + (includeJobs ? '' : '?includeJobs=0');
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(t('aiInstall.statusFailed'));
    const status = await response.json();
    if (includeJobs) (status.jobs || []).forEach(ingestNormalizedProgress);
    return status;
  }

  // 只提前啟動既有的 Python 探測。此時不開安裝視窗、不載入模型、不啟動 WebGPU。
  // 完成匯入後仍由 ensureReady 和伺服器派工流程檢查實際狀態。
  async function warmUpForImport() {
    if (cudaAvailableCache !== null || cudaProbe) return;
    try {
      const status = await getBundleStatus({ includeJobs: false });
      if (status.available && !status.active) await isCudaAvailable();
    } catch (_) { /* 預熱失敗不阻擋匯入 */ }
  }

  function enableWebgpuFallback() {
    if (webgpuWarmInFlight) return webgpuWarmInFlight;
    if (!window.ElitesandShell?.webgpuEngine) return Promise.resolve();
    webgpuWarmInFlight = (async () => {
      try {
        if (await isCudaAvailable()) {
          // CUDA 可用就不預熱：真的分離時如果 CUDA 意外失敗，server 端
          // ai-separation-jobs.js 的 tryStartWebgpu() 會反應式請 Electron 現在才開
          // 隱藏視窗、等它連上（見該檔開頭註解），不會因為沒預熱就直接跳過 WebGPU。
          return;
        }
        await PinAuth.fetchWithPin('/api/webgpu-separation/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: true }),
        });
        // setEnabled() 偶爾會很久才 resolve（隱藏視窗冷啟）；給它硬性上限，別無限等。
        await Promise.race([
          window.ElitesandShell.webgpuEngine.setEnabled(true),
          new Promise((resolve) => setTimeout(resolve, 8000)),
        ]);
        // Socket.io 握手可能還沒完成；短暫等 server 看見引擎（總計 ≤5s），逾時就交給
        // 協調器——它偵測到未連線會安全落到 CPU，不阻擋主要動作。
        for (let attempt = 0; attempt < 10; attempt += 1) {
          const status = await getBundleStatus().catch(() => null);
          if (status && status.webgpuEngineConnected) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } catch (_) {
        // WebGPU 是中間備援；啟動失敗時協調器仍會安全走最後的 CPU。
      } finally {
        webgpuWarmInFlight = null;
      }
    })();
    return webgpuWarmInFlight;
  }

  const PIP_INSTALL_SLOW_MS = 15 * 60 * 1000;

  // 用伺服器回傳的 serverNow 算經過時間（手機等其他裝置的時鐘可能不準）。
  function stepElapsedMs(status) {
    const startedAt = Number(status && status.stepStartedAt);
    const now = Number(status && status.serverNow);
    if (!Number.isFinite(startedAt) || !Number.isFinite(now) || startedAt <= 0) return 0;
    return Math.max(0, now - startedAt);
  }

  function fmtElapsed(ms) {
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function fmtBytes(b) {
    if (b == null || !Number.isFinite(b)) return '';
    return b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
  }

  // 細階段文字：phase（python / primary-model / webgpu-model）+ step + 位元組進度。
  function installStageText(status) {
    const s = status || {};
    const phase = s.phase || (String(s.stage || '').split(':')[0]) || 'preparing';
    const step = s.step || String(s.stage || '').split(':')[1] || '';
    const bytes = (s.totalBytes && s.downloadedBytes != null)
      ? `${fmtBytes(s.downloadedBytes)} / ${fmtBytes(s.totalBytes)}`
      : '';
    const detail = bytes || s.detail || '';

    if (s.cancelling) return t('aiInstall.cancellingStage');
    if (phase === 'done') return t('aiInstall.stageDone');
    if (phase === 'error') return installErrorText({ reason: s.error, code: s.errorCode }) || t('aiInstall.failed');
    if (phase === 'ffmpeg') return t('aiInstall.step.ffmpeg');
    if (phase === 'python') {
      if (step === 'pip-download') return t('aiInstall.step.pipDownload', { detail });
      if (step === 'pip-install') {
        // 解壓安裝 PyTorch 沒有任何進度訊號，Win11＋Defender 即時掃描時可能要十幾分鐘。
        // 顯示實際經過時間，超過平常範圍就明講可以取消（feedback #19：卡在 76% 以為當機）。
        const elapsedMs = stepElapsedMs(s);
        const elapsed = fmtElapsed(elapsedMs);
        return elapsedMs >= PIP_INSTALL_SLOW_MS
          ? t('aiInstall.step.pipInstallSlow', { elapsed })
          : t('aiInstall.step.pipInstall', { elapsed });
      }
      if (step === 'pip-resolve') return t('aiInstall.step.pipResolve');
      if (step === 'download-python') return t('aiInstall.step.downloadPython', { detail });
      if (step === 'extract') return t('aiInstall.step.extract');
      if (step === 'verify-python' || step === 'verify') return t('aiInstall.step.verify');
      if (step === 'bootstrap-pip') return t('aiInstall.step.bootstrapPip');
      return t('aiInstall.step.pythonPrep');
    }
    if (phase === 'primary-model') {
      return step === 'model-verify' ? t('aiInstall.step.verify') : t('aiInstall.step.primaryModel', { detail });
    }
    if (phase === 'webgpu-model') {
      const n = (Number(s.fileIndex) || 0) + 1;
      const c = Number(s.fileCount) || 2;
      return t('aiInstall.step.webgpuModel', { detail, n, c });
    }
    return t('aiInstall.stagePreparing');
  }

  // 伺服器回的錯誤代碼 → 目前語言的訊息；沒有對應的代碼才退回伺服器的原文
  function installErrorText(result) {
    const r = result || {};
    if (r.code === 'MAC_UNSUPPORTED') return t(r.unsupportedReason === 'intel' ? 'aiInstall.macUnsupportedIntel' : 'aiInstall.macUnsupportedOs');
    if (r.code === 'DISK_FULL') return t('aiInstall.diskFull') + (r.reason ? ' — ' + r.reason : '');
    if (r.code === 'FFMPEG_MISSING') return t('aiInstall.ffmpegFailed');
    if (r.code === 'FFMPEG_CONFIG_UNAVAILABLE') return t('aiInstall.ffmpegConfigUnavailable') + ' [FFMPEG_CONFIG_UNAVAILABLE]';
    if (r.code === 'AI_STORAGE_UNAVAILABLE') return t('aiStorage.unavailable');
    return r.reason ? (window.I18n?.translate?.(r.reason) || r.reason) : '';
  }

  // Mac（Apple Silicon）的安裝視窗：照實寫大小，主引擎是 Python＋MPS、退路是 CPU，沒有 WebGPU 那一層
  function applyMacInstallCopy(modal, status) {
    if (!status || status.platform !== 'darwin') return;
    const summary = modal.querySelector('#ai-separation-install-summary');
    if (summary) {
      summary.removeAttribute('data-i18n');
      summary.textContent = t('aiInstall.summaryMac', {
        download: fmtBytes(status.expectedDownloadBytes),
        installed: fmtBytes(status.expectedInstalledBytes),
        required: fmtBytes(status.requiredFreeBytes),
      });
    }
    const rows = modal.querySelectorAll('.ai-install-stack > div');
    rows.forEach((row) => {
      const label = row.querySelector('strong');
      const key = label && label.getAttribute('data-i18n');
      if (key === 'aiInstall.webgpu') row.hidden = true;
      if (key === 'aiInstall.python') { label.removeAttribute('data-i18n'); label.textContent = t('aiInstall.pythonMac'); }
      if (key === 'aiInstall.cpu') { const n = row.querySelector('span'); if (n) n.textContent = '2'; }
    });
    const shared = modal.querySelector('[data-i18n="aiInstall.shared"]');
    if (shared) { shared.removeAttribute('data-i18n'); shared.textContent = t('aiInstall.sharedMac'); }
  }

  // Mac 的預檢：不支援的機器或空間不夠時直接說明，不打開安裝視窗、不開始下載
  function macPrecheckMessage(status) {
    if (!status || status.platform !== 'darwin') return '';
    if (status.supported === false) return t(status.unsupportedReason === 'intel' ? 'aiInstall.macUnsupportedIntel' : 'aiInstall.macUnsupportedOs');
    if (status.diskLow) return t('aiInstall.diskFullMac', { required: fmtBytes(status.requiredFreeBytes) });
    return '';
  }

  const installNotice = document.getElementById('ai-install-notice');
  const noticeButton = document.getElementById('ai-install-notice-button');
  const noticeWarning = document.getElementById('ai-install-notice-warning');
  const installSubscribers = new Set();
  let installStatus = null;
  let installRequest = null;
  let installModal = null;
  let requestError = '';
  let live = false;
  let statusRequest = null;

  function installPercent(status) {
    return Math.max(0, Math.min(100, Math.round(Number(status?.overallPercent ?? status?.percent) || 0)));
  }

  function installingText(status = installStatus) {
    if (!status?.active) return installRequest ? t('aiInstall.downloading') : '';
    const percent = installPercent(status);
    if (status.phase === 'ffmpeg') return `${t('aiInstall.step.ffmpeg')} ${percent}%`;
    return t('aiInstall.installingPercent', { percent });
  }

  function renderInstallNotice() {
    const active = installStatus?.active ? installingText() : '';
    const failed = (!installStatus?.available || installStatus?.errorCode === 'FFMPEG_CONFIG_UNAVAILABLE')
      && (requestError || ['error', 'done'].includes(installStatus?.stage));
    if (installNotice && noticeButton && noticeWarning) {
      installNotice.hidden = !!installModal || !(active || failed);
      noticeButton.textContent = active || t('aiInstall.retry');
      noticeWarning.hidden = !active;
    }
  }

  function installToast(message, type, retry = false) {
    if (typeof ErrorHandler === 'undefined') return;
    ErrorHandler.showToast(message, type, retry ? 10000 : undefined, retry ? {
      label: t('aiInstall.retry'), run: () => { void openProgress(); },
    } : undefined);
  }

  function publishInstallStatus(status) {
    const previous = installStatus;
    installStatus = status;
    if (status.active) requestError = '';
    if (previous && !previous.components?.ffmpeg && status.components?.ffmpeg) {
      window.dispatchEvent(new CustomEvent('elitesand:ffmpeg-invalidated'));
    }
    if (!status.active && status.updatedAt != null && ['done', 'ffmpeg-repaired', 'error'].includes(status.stage)) {
      const key = 'ai-install-last-notice';
      const id = `${status.stage}:${status.updatedAt}`;
      let last = null;
      try { last = sessionStorage.getItem(key); } catch (_) { /* 選用儲存 */ }
      if (last !== id && (previous?.stage !== status.stage || previous.updatedAt !== status.updatedAt)) {
        try { sessionStorage.setItem(key, id); } catch (_) { /* 選用儲存 */ }
        if (['done', 'ffmpeg-repaired'].includes(status.stage) && status.available) {
          installToast(t('aiInstall.stageDone'), 'success');
          if (status.stage === 'done') {
            if (status.webgpuUnavailable) installToast(t('aiInstall.webgpuSkipped'), 'info');
            if (status.platform !== 'darwin') void enableWebgpuFallback();
          }
        } else {
          const customAudioError = status.errorCode === 'FFMPEG_CONFIG_UNAVAILABLE' ? installErrorText({ code: status.errorCode }) : '';
          installToast(customAudioError || (status.stage === 'done' ? t('aiInstall.incomplete') : t('aiInstall.failed')), 'error', true);
        }
      }
    }
    renderInstallNotice();
    if (status.active || !previous || previous.active || previous.stage !== status.stage || previous.updatedAt !== status.updatedAt || previous.available !== status.available) {
      installSubscribers.forEach((listener) => listener(status));
    }
    return status;
  }

  function refreshInstallStatus() {
    if (!statusRequest) {
      statusRequest = getBundleStatus({ includeJobs: false }).then(publishInstallStatus)
        .finally(() => { statusRequest = null; });
    }
    return statusRequest;
  }

  async function watchInstallStatus() {
    try { await refreshInstallStatus(); } catch (_) { /* 稍後重新讀取伺服器狀態 */ }
    setTimeout(watchInstallStatus, installStatus?.active || installRequest ? 750 : 4000);
  }

  function setLiveSession(session) {
    live = session?.active === true && ['obs', 'twitch'].includes(session.source);
    installModal?.renderLive();
  }

  SocketClient.on('state:sync', (state) => setLiveSession(state?.session));
  SocketClient.on('setlist:update', setLiveSession);
  SocketClient.on('connection-change', (connected) => { if (!connected) setLiveSession(null); });
  window.addEventListener('i18n:change', () => {
    renderInstallNotice();
    installModal?.renderLive();
  });
  if (noticeButton) noticeButton.onclick = () => { void openProgress(); };

  async function openProgress() {
    if (installModal) return installModal.promise;
    try {
      const status = await refreshInstallStatus();
      const blocked = !status.active && !status.available && macPrecheckMessage(status);
      if (blocked) { installToast(blocked, 'error'); return false; }
      return openInstallModal(status);
    } catch (_) {
      installToast(t('aiInstall.statusFailed'), 'error', true);
      return false;
    }
  }

  async function startInstall(onResult) {
    if (installRequest) return installRequest;
    requestError = '';
    const previous = installStatus;
    installRequest = (async () => {
      try {
        const response = await PinAuth.fetchWithPin('/api/ai-separation/bundle/download', { method: 'POST' });
        const result = await response.json().catch(() => ({}));
        if (!result.cancelled && (!response.ok || !result.ok)) {
          throw new Error(installErrorText(result) || t('aiInstall.failed'));
        }
        if (response.ok) onResult(result);
      } catch (error) {
        const status = await refreshInstallStatus().catch(() => null);
        if (!status?.active && !status?.available && !(status?.stage === 'error' && status.updatedAt !== previous?.updatedAt)) {
          requestError = status ? error.message : t('aiInstall.statusFailed');
          installToast(requestError, 'error', true);
        }
      }
    })().finally(() => {
      installRequest = null;
      renderInstallNotice();
      installModal?.render(installStatus || {});
      void refreshInstallStatus().catch(() => {});
    });
    return installRequest;
  }

  function openInstallModal(initialStatus) {
    if (installModal) return installModal.promise;
    if (initialStatus?.available && !initialStatus.active && initialStatus.stage !== 'error') return Promise.resolve(true);
    const modal = document.getElementById('ai-separation-install-modal');
    const cancel = document.getElementById('ai-separation-install-cancel');
    const confirm = document.getElementById('ai-separation-install-confirm');
    const background = document.getElementById('ai-separation-install-background');
    const liveWarning = document.getElementById('ai-separation-install-live');
    const progress = document.getElementById('ai-separation-install-progress');
    const stageEl = document.getElementById('ai-separation-install-stage');
    const percentEl = document.getElementById('ai-separation-install-percent');
    const fill = progress?.querySelector('.ai-install-progress-track span');
    if (!modal || !cancel || !confirm || !progress || !stageEl || !percentEl || !fill) return Promise.resolve(false);
    applyMacInstallCopy(modal, initialStatus);
    const audioRepairOnly = !initialStatus?.active && initialStatus?.components?.python && initialStatus?.components?.primaryModel;
    const summary = modal.querySelector('#ai-separation-install-summary');
    const title = modal.querySelector('#ai-separation-install-title');
    for (const [element, key] of [[title, audioRepairOnly ? 'audioSetup.title' : 'aiInstall.title'],
      [summary, audioRepairOnly ? 'aiInstall.ffmpegRepairOnly' : initialStatus?.platform !== 'darwin' ? 'aiInstall.summary' : null]]) {
      if (!element || !key) continue;
      element.setAttribute('data-i18n', key);
      element.textContent = t(key);
    }
    let storage = modal.querySelector('#ai-separation-install-storage');
    if (!storage && summary) {
      storage = document.createElement('p');
      storage.id = 'ai-separation-install-storage';
      storage.className = 'ai-install-summary ai-storage-path';
      storage.setAttribute('aria-live', 'polite');
      summary.after(storage);
    }
    if (storage) storage.hidden = !!audioRepairOnly;
    const refreshStorage = async () => {
      if (audioRepairOnly) return null; // The tools are not installed on the AI model disk.
      let info = null;
      try {
        const response = await fetch('/api/ai-storage/preflight?component=separation', { cache: 'no-store' });
        if (response.ok) info = await response.json();
      } catch (_) { /* Existing server preflight remains authoritative. */ }
      if (installModal !== view) return info;
      if (storage) storage.textContent = info?.directory
        ? t('aiStorage.detail', { path: info.directory, free: info.known ? fmtBytes(info.freeBytes) : t('aiStorage.unknown'), required: fmtBytes(info.thresholdBytes) })
          + (initialStatus?.expectedDownloadBytes == null ? ' — ' + t('aiStorage.downloadUnknown') : '')
          + (info.low ? ' — ' + t('aiInstall.diskFull') : '')
          + (info.mode === 'unsafe-configured' ? ' — ' + t('aiStorage.unavailable') : '')
        : t('aiStorage.localOnly');
      // 第一次下載前可以改位置（只在 Windows 桌面版、一個元件都還沒有時）。
      // 改好位置後鎖住「下載並啟用」：位置要重新啟動才生效，現在按會下載到舊位置。
      if (storage && info?.directory && !installStatus?.active && !installRequest) window.AiStorageFirstLocation?.attach(storage, { onChanged: ({ restartAndDownload, directory }) => {
        if (installModal !== view || installRequest || installStatus?.active) return;
        // 「會下載到」改顯示新位置，免得跟下面「已經改好」那行互相矛盾。
        if (directory) storage.textContent = t('aiStorage.firstLocation.downloadTo', { path: directory });
        // 右下角的主按鈕直接變成「重新啟動並下載」（新位置要重開才生效，原本的下載會下到舊位置）。
        confirm.hidden = false;
        confirm.disabled = false;
        confirm.textContent = t('aiStorage.firstLocation.restartAndDownload');
        const onRestart = async () => {
          if (confirm.disabled) return;
          confirm.disabled = true;
          const restarting = await restartAndDownload();
          if (!restarting && confirm.onclick === onRestart) confirm.disabled = false;
        };
        confirm.onclick = onRestart;
      } });
      return info;
    };
    let resolveModal;
    const promise = new Promise((resolve) => { resolveModal = resolve; });
    let currentStatus = initialStatus;
    let cancelArmed = false;
    let cancelPending = false;
    let cancelTimer;
    let failedAttempt = false;
    let cancellation = null;
    let cancelUnconfirmed = false;
    let cancelSignalAccepted = false;
    let cancelIntentRevision = 0;
    let cancelRetryInFlight = false;
    const cancelDiagnostics = new Set();

    const close = (ready) => {
      clearTimeout(cancelTimer);
      installSubscribers.delete(render);
      modal.hidden = true;
      installModal = null;
      renderInstallNotice();
      if (noticeButton && !installNotice?.hidden) noticeButton.focus();
      resolveModal(ready);
    };

    const renderLive = () => {
      if (liveWarning) liveWarning.hidden = !live || !!currentStatus?.active || !!installRequest;
    };

    const render = (status) => {
      currentStatus = status;
      const cancelled = status.stage === 'cancelled' && !status.active;
      // An accepted abort/cancelling flag does not prove that cleanup finished.
      // Some completed installation snapshots still carry the old cancelling flag.
      const cancelling = !!(status.active && status.cancelling);
      if (cancelling) {
        if (cancellation !== 'awaiting-retry' || cancelRetryInFlight) {
          cancelIntentRevision++;
          cancelRetryInFlight = false;
          cancelUnconfirmed = true;
        }
        cancellation = 'awaiting-retry';
        cancelSignalAccepted = true;
      }
      if (cancelled && cancellation !== 'retry-confirmed') {
        cancellation = 'awaiting-retry';
        cancelUnconfirmed = false;
      }
      const waitingForRetry = cancellation === 'awaiting-retry';
      // A shared ready snapshot cannot resume the action that this modal paused on cancellation.
      if (status.available && !status.active && !installRequest && !cancelPending && !waitingForRetry
          && status.stage !== 'error' && !requestError) {
        close(true);
        return;
      }
      const busy = !!(status.active || installRequest);
      const canCancel = status.active && status.canCancel !== false;
      if (!canCancel && cancelArmed) {
        clearTimeout(cancelTimer);
        cancelArmed = false;
      }
      const error = requestError || (status.stage === 'error' && !status.active ? installErrorText({ reason: status.error, code: status.errorCode }) || t('aiInstall.failed') : '');
      const incomplete = status.stage === 'done' && !status.available;
      failedAttempt ||= !!(error || incomplete || waitingForRetry);
      progress.hidden = !(busy || failedAttempt);
      if (background) background.hidden = !busy;
      cancel.disabled = busy && (!canCancel || cancelPending || cancelling);
      cancel.textContent = cancelling || cancelPending ? t('aiInstall.cancelling')
        : canCancel ? t(cancelArmed ? 'aiInstall.cancelConfirm' : 'aiInstall.cancelInstall')
          : t('common.cancel');
      confirm.disabled = busy || cancelPending;
      const completedAfterCancel = cancelUnconfirmed && !cancelRetryInFlight && !cancelPending &&
        !status.active && status.available && ['done', 'ffmpeg-repaired'].includes(status.stage);
      confirm.textContent = t(busy ? 'aiInstall.downloading' : completedAfterCancel ? 'aiInstall.continue'
        : failedAttempt ? 'aiInstall.retry'
        : audioRepairOnly ? 'guide.ffmpegDownload' : 'aiInstall.confirm');
      const percent = installPercent(status);
      const stageText = busy ? installStageText(status.active ? status : {})
        : error || (incomplete ? t('aiInstall.incomplete') : waitingForRetry ? t('aiInstall.cancelled') : installStageText(status));
      stageEl.textContent = stageText;
      if (cancelUnconfirmed && !cancelRetryInFlight && !cancelling) {
        const key = cancelPending ? 'aiInstall.cancelling'
          : completedAfterCancel ? 'aiInstall.cancelCompleted' : cancelSignalAccepted ? 'aiInstall.cancelAwaiting' : 'aiInstall.cancelUnconfirmed';
        stageEl.textContent = (busy || error ? stageText + ' — ' : '') + t(key);
        const code = cancelPending ? null : completedAfterCancel ? 'AI_INSTALL_CANCEL_COMPLETED_INSTEAD'
          : cancelSignalAccepted ? null : 'AI_INSTALL_CANCEL_UNCONFIRMED';
        if (code && !cancelDiagnostics.has(code)) {
          cancelDiagnostics.add(code);
          console.warn('[AIInstall] ' + code);
        }
      }
      percentEl.textContent = `${percent}%`;
      fill.style.setProperty('--work-progress', `${percent}%`);
      renderLive();
    };

    const onCancel = async () => {
      if (cancel.disabled) return;
      if (!currentStatus?.active) { close(false); return; }
      if (!cancelArmed) {
        cancelArmed = true;
        cancelTimer = setTimeout(() => { cancelArmed = false; render(currentStatus); }, 4000);
        render(currentStatus);
        return;
      }
      clearTimeout(cancelTimer);
      cancelArmed = false;
      // A confirmed click suspends this modal's original action, independently of
      // whether the cancellation reaches the shared installation.
      cancelIntentRevision++;
      cancelRetryInFlight = false;
      cancellation = 'awaiting-retry';
      cancelUnconfirmed = true;
      cancelSignalAccepted = false;
      cancelDiagnostics.clear();
      cancelPending = true;
      render(currentStatus);
      try {
        const response = await PinAuth.fetchWithPin('/api/ai-separation/bundle/cancel', {
          method: 'POST', signal: AbortSignal.timeout(10000),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && result.ok === true) cancelSignalAccepted = true;
      } catch (_) { /* The next status snapshot may still confirm cancellation. */ }
      try { await refreshInstallStatus(); } catch (_) { /* Leave the modal retryable if status cannot be read. */ }
      finally {
        cancelPending = false;
        if (installModal === view) render(currentStatus);
      }
    };

    const view = { promise, render, renderLive };
    installModal = view;
    installSubscribers.add(render);
    const start = () => {
      if (currentStatus?.active || installRequest || cancelPending) return;
      failedAttempt = false;
      const retryingCancelled = cancellation === 'awaiting-retry';
      const intentRevision = cancelIntentRevision;
      cancelRetryInFlight = retryingCancelled;
      void startInstall((result) => {
        if (installModal !== view || intentRevision !== cancelIntentRevision) return;
        if (result.cancelled) cancellation = 'awaiting-retry';
        // An explicitly retried, already-ready bundle can legitimately leave the last status as cancelled.
        else if (result.ok && retryingCancelled) {
          cancellation = 'retry-confirmed';
          cancelUnconfirmed = false;
        }
      }).finally(() => {
        if (installModal !== view || intentRevision !== cancelIntentRevision) return;
        cancelRetryInFlight = false;
        render(currentStatus);
      });
      render(currentStatus);
      background?.focus();
      void refreshInstallStatus().catch(() => {});
    };

    cancel.onclick = onCancel;
    confirm.onclick = start;
    if (background) background.onclick = () => close(false);
    modal.onclick = (event) => { if (event.target === modal) close(false); };
    // 重新開啟時焦點可能在背景按鈕，讓整個視窗都能接到 Escape。
    modal.onkeydown = (event) => { if (event.key === 'Escape' && !modal.hidden) close(false); };
    modal.hidden = false;
    renderInstallNotice();
    render(initialStatus);
    void refreshStorage();
    if (initialStatus?.active || installRequest) {
      background?.focus();
    } else if (autoStartNext) {
      autoStartNext = false;
      start();
    } else {
      confirm.focus();
    }
    return promise;
  }

  async function verifyAudioTools() {
    let result;
    try {
      const response = await fetch('/api/ai-separation/audio-tools', {
        method: 'POST',
        cache: 'no-store',
        headers: typeof AccessAuth !== 'undefined' ? AccessAuth.headers() : {},
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) result = await response.json();
    } catch (_) { /* Report only what could be verified. */ }
    if (result?.ready === true) return true;
    const labels = { missing: 'guide.toolProbeMissing', timeout: 'guide.toolProbeTimeout', error: 'guide.toolProbeError' };
    const failures = (Array.isArray(result?.problems) ? result.problems : []).flatMap((problem) => {
      const { tool, reason } = problem || {};
      if (!['ffmpeg', 'ffprobe'].includes(tool) || !Object.hasOwn(labels, reason)) return [];
      const name = tool === 'ffmpeg' ? 'FFmpeg' : 'FFprobe';
      return [`${t(labels[reason], { tool: name })} [${tool.toUpperCase()}_CHECK_${reason.toUpperCase()}]`];
    });
    window.AppShared?.showToast?.(failures.join(' ') || t('audioSetup.checkFailed'), 'error');
    return false;
  }

  async function ensureReady() {
    if (ensurePromise && !installRequest && !installStatus?.active) return ensurePromise;
    if (ensurePromise) {
      installToast(installingText() || t('aiInstall.downloading'), 'info');
      return false;
    }
    ensurePromise = (async () => {
      const status = await refreshInstallStatus();
      if (!status.available && (status.active || installRequest)) {
        installToast(installingText(status) || t('aiInstall.downloading'), 'info');
        return false;
      }
      const blocked = macPrecheckMessage(status);
      if (blocked && !status.available) {
        window.AppShared?.showToast?.(blocked, 'error');
        try { PinAuth.fetchWithPin('/api/mac-beta-diag/precheck', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ result: status.supported === false ? status.unsupportedReason : 'disk_low' }) }).catch(() => {}); } catch (_) { /* 只是診斷 */ }
        return false;
      }
      const audioRepairFailed = status.stage === 'error' && ['FFMPEG_MISSING', 'FFMPEG_CONFIG_UNAVAILABLE'].includes(status.errorCode);
      if (status.available && !audioRepairFailed) {
        if (!(await verifyAudioTools())) return false;
        // Mac 不使用 WebGPU 備援（主引擎 MPS、退路 CPU）；預熱會把 741MB 的 WebGPU 模型下載下來
        if (status.platform === 'darwin') return true;
        // WebGPU 引擎預熱「不擋」主流程：以前這裡 await，會讓「製作伴奏」按下後乾等
        // 5–10 秒（冷啟隱藏視窗要跑最多 20 次輪詢）才送出分離請求，使用者看到的是
        // 「點了沒反應」。改成背景預熱即可——就算第一首在引擎連上前就需要備援，
        // 協調器的 tryStartWebgpu 偵測到未連線也會安全落到 CPU，不會卡住。
        enableWebgpuFallback().catch(() => {});
        return true;
      }
      return openInstallModal(status);
    })();
    try {
      return await ensurePromise;
    } finally {
      ensurePromise = null;
    }
  }

  // 進行中／排隊中的分離取消。server 會廣播 stage:'cancelled'（ingest 會清狀態、
  // 通知訂閱者重畫）；這裡回傳成功與否讓呼叫端決定要不要提示。
  async function cancel(trackId) {
    const id = String(trackId);
    try {
      const res = await PinAuth.fetchWithPin(
        `/api/library/${encodeURIComponent(id)}/separate/cancel`,
        { method: 'POST' },
      );
      const body = await res.json().catch(() => ({}));
      return !!(res.ok && body.ok);
    } catch (_) {
      return false;
    }
  }

  // 初次載入即把 server 仍在跑的工作灌進同一份快取；畫面晚開或重繪時可立即回放。
  getBundleStatus().catch(() => {});
  if (installNotice) void watchInstallStatus();

  // 「重新啟動並下載」（AI 元件存放位置卡片寫的一次性便條）：面板開起來先把便條刪掉，
  // 再打開首次下載視窗並直接開始下載。超過 10 分鐘的便條視為過期，不會突然自己下載。
  let autoStartNext = false;
  (function resumeDownloadAfterRestart() {
    const KEY = 'vk-ai-download-after-restart';
    let note = null;
    try { note = JSON.parse(localStorage.getItem(KEY) || 'null'); localStorage.removeItem(KEY); } catch (_) { note = null; }
    if (!note || note.component !== 'separation' || !(Date.now() - Number(note.at) < 10 * 60 * 1000)) return;
    if (typeof window.ElitesandShell?.aiStorage !== 'function') return;
    autoStartNext = true;
    setTimeout(() => { ensureReady().catch(() => {}).finally(() => { autoStartNext = false; }); }, 1500);
  })();

  window.AiSeparation = Object.freeze({
    ensureReady,
    warmUpForImport,
    openProgress,
    installingText,
    subscribeInstall(listener) {
      installSubscribers.add(listener);
      if (installStatus) listener(installStatus);
      return () => installSubscribers.delete(listener);
    },
    getBundleStatus,
    subscribe,
    subscribeCancelledIdentity,
    cancel,
    get: (trackId) => states.get(String(trackId)) || null,
    ingest: ingestNormalizedProgress,
    label: (state) => t(state?.labelKey || 'aiJob.preparing', { position: state?.queuePosition || 1 }),
  });
})();
