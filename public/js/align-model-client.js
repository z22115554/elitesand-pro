// 設定 › 下載工具卡的「精準對時」元件列：顯示安裝狀態、下載、安裝進度。
// 下載由伺服器在背景進行（server/services/align-runtime-provider.js），這裡只輪詢狀態。
(function () {
  'use strict';
  const T = (k, v) => (window.I18n ? window.I18n.t(k, v) : k);
  const statusEl = document.getElementById('align-model-status');
  const btn = document.getElementById('align-model-download-btn');
  const hintEl = document.getElementById('align-model-hint');
  if (!statusEl || !btn) return;

  function fmtBytes(b) {
    if (b == null || !Number.isFinite(b)) return '';
    return b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
  }

  const storageEl = document.createElement('p');
  storageEl.className = 'val mt-8 ai-storage-path';
  storageEl.id = 'align-model-storage';
  if (hintEl) hintEl.after(storageEl);
  async function refreshStorage() {
    let info = null;
    try {
      const response = await fetch('/api/ai-storage/preflight?component=align', { cache: 'no-store' });
      if (response.ok) info = await response.json();
    } catch (_) { /* Existing server check remains authoritative. */ }
    storageEl.textContent = info?.mode === 'unsafe-configured' ? T('aiStorage.unavailable') : info?.directory
      ? T('aiStorage.detail', { path: info.directory, free: info.known ? fmtBytes(info.freeBytes) : T('aiStorage.unknown'), required: fmtBytes(info.thresholdBytes) })
      : T('aiStorage.localOnly');
    return info;
  }
  const isMac = (s) => s && s.platform === 'darwin';

  // Mac：說明改成 CPU 版＋照實的大小（Windows 維持 data-i18n 的原文）
  function applyMacHint(s) {
    if (!hintEl || !isMac(s) || s.supported === false) return;
    hintEl.removeAttribute('data-i18n');
    hintEl.textContent = T('alignModel.hintMac', {
      download: fmtBytes(s.expectedDownloadBytes),
      installed: fmtBytes(s.expectedInstalledBytes),
      required: fmtBytes(s.requiredFreeBytes),
    });
  }

  function unsupportedText(reason) {
    if (reason === 'intel') return T('alignModel.unsupportedIntel');
    if (reason === 'macos_old') return T('alignModel.unsupportedOs');
    return T('alignModel.unsupported');
  }

  function errorText(s) {
    if (s.errorCode === 'DISK_FULL') return T('alignModel.diskFull', { required: fmtBytes(s.pack?.requiredFreeBytes || s.requiredFreeBytes) });
    if (s.errorCode === 'MAC_UNSUPPORTED') return unsupportedText(s.unsupportedReason);
    return T('alignModel.failed', { error: s.error });
  }

  let polling = null;
  let wasActive = false;

  function stageText(s) {
    const percent = s.totalBytes > 0 && s.downloadedBytes != null
      ? ` ${Math.floor((s.downloadedBytes / s.totalBytes) * 100)}%` : '';
    if (s.stage === 'sensevoice') return T('alignModel.stageSense') + percent;
    if (s.stage === 'download-model' || s.stage === 'extract-model') return T('alignModel.stageModel') + percent;
    if (s.stage === 'warmup') return T(isMac(s) ? 'alignModel.stageWarmupCpu' : 'alignModel.stageWarmup');
    return T('alignModel.stageRuntime') + percent;
  }

  function ready(s) {
    return s.pack ? s.pack.multilingual : s.available;
  }

  function render(s) {
    statusEl.classList.toggle('ok', !!ready(s));
    applyMacHint(s);
    if (ready(s) && !s.active) {
      if (s.pack) {
        statusEl.textContent = T('alignModel.packReady') + ` · Zipformer (${isMac(s) || s.device !== 'dml' ? 'CPU' : 'GPU'}) · SenseVoice (CPU)`;
        btn.hidden = true;
        return;
      }
      statusEl.textContent = T(isMac(s) ? 'alignModel.installedCpuMac' : (s.device === 'cpu' ? 'alignModel.installedCpu' : 'alignModel.installedGpu'));
      btn.hidden = true;
      return;
    }
    if (s.supported === false) {
      // Windows 以外一律在伺服器判斷；Mac 上不支援的機器（Intel、macOS 14 以前）說明原因
      statusEl.textContent = isMac(s) ? unsupportedText(s.unsupportedReason) : T('alignModel.unsupported');
      btn.hidden = true;
      return;
    }
    if (s.active) {
      statusEl.textContent = stageText(s);
      btn.hidden = true;
      return;
    }
    const partial = !!s.pack?.chinese;
    const msg = s.stage === 'error' && s.error ? errorText(s) : '';
    statusEl.textContent = partial ? [T('alignModel.partial'), msg].filter(Boolean).join(' · ') : msg || T('alignModel.notInstalled');
    btn.hidden = false;
    btn.disabled = false;
    btn.textContent = T(s.stage === 'error' ? 'alignModel.retry' : partial ? 'alignModel.installMore' : 'alignModel.download');
    if (s.pack?.downloadBytes) btn.textContent += ' · ' + fmtBytes(s.pack.downloadBytes);
  }

  let readingStatus = false;
  let recheckAfterDownload = false;
  let startingDownload = false;

  async function refresh(afterDownload = false) {
    if (startingDownload) return;
    if (readingStatus) {
      if (afterDownload) recheckAfterDownload = true;
      return;
    }
    readingStatus = true;
    try {
      const res = await fetch('/api/align-model/runtime-status', { cache: 'no-store' });
      if (!res.ok) return;
      const s = await res.json();
      if (startingDownload || recheckAfterDownload || typeof s?.active !== 'boolean' || typeof s.available !== 'boolean') return;
      render(s);
      if (wasActive && !s.active && ready(s)) AppShared.showToast?.(T('alignModel.installedToast'), 'success');
      wasActive = !!s.active;
      if (s.active && !polling) polling = setInterval(refresh, 1500);
      if (!s.active && polling) { clearInterval(polling); polling = null; }
    } catch (_) { /* 伺服器暫時沒回應：下次再試 */ }
    finally {
      readingStatus = false;
      if (recheckAfterDownload) {
        recheckAfterDownload = false;
        void refresh();
      }
    }
  }

  async function startDownload() {
    if (startingDownload) return;
    startingDownload = true;
    btn.disabled = true;
    try {
      const info = await refreshStorage();
      if (info?.mode === 'unsafe-configured') throw new Error(T('aiStorage.unavailable'));
      if (info?.low) throw new Error(T('aiStorage.insufficient', { path: info.directory, free: fmtBytes(info.freeBytes), required: fmtBytes(info.thresholdBytes) }));
      const res = await PinAuth.fetchWithPin('/api/align-model/runtime/download', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.started) AppShared.showToast?.(T('alignModel.started'), 'info');
      if (!res.ok) {
        AppShared.showToast?.(body.reason === 'MAC_UNSUPPORTED'
          ? unsupportedText(body.unsupportedReason)
          : body.code === 'AI_STORAGE_UNAVAILABLE' || body.reason === 'AI_STORAGE_UNAVAILABLE' ? T('aiStorage.unavailable')
          : T('alignModel.failed', { error: body.reason || `HTTP ${res.status}` }), 'error');
      }
    } catch (err) {
      AppShared.showToast?.(T('alignModel.failed', { error: err.message }), 'error');
    } finally {
      startingDownload = false;
      void refresh(true);
    }
  }
  btn.addEventListener('click', startDownload);

  // The explicit per-song button is the only caller. Never interrupt imports,
  // batch sync or practice jobs, and never let status/network failure block sync.
  const DISMISS_KEY = 'elitesand:align-pack-dismissed';
  function readDismissed() {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(DISMISS_KEY) : null; }
    catch (_) { return null; }
  }
  function saveDismissed(scope) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(DISMISS_KEY, scope); }
    catch (_) { /* ignore private storage errors */ }
  }
  function clearDismissed() {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(DISMISS_KEY); }
    catch (_) { /* ignore private storage errors */ }
  }
  function detectTrackLanguage(track) {
    if (!track || typeof track !== 'object') return null;
    const rawLines = Array.isArray(track.parsedLyrics) && track.parsedLyrics.length
      ? track.parsedLyrics.map((l) => l?.text || '').join(' ')
      : (typeof track.lyrics === 'string' && track.lyrics.trim()
        ? track.lyrics.replace(/\[[^\]]*\]/g, ' ')
        : '');
    if (rawLines.trim()) {
      const text = rawLines.normalize('NFKC');
      const han = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) || []).length;
      const kana = (text.match(/[\u3040-\u30ff]/g) || []).length;
      const hangul = (text.match(/[\uac00-\ud7af]/g) || []).length;
      const latin = (text.match(/[a-z]/gi) || []).length;
      if (han >= 40 && kana <= han * 0.02 && hangul <= han * 0.02) return 'zh';
      if (!kana && !han && latin >= 40 && latin > hangul * 4) return 'en';
      if (kana >= 8 && kana > hangul * 3) return 'ja';
      if (hangul >= 8 && hangul > kana * 3) return 'ko';
      if (han >= 10 && kana === 0 && hangul === 0 && latin < 20) return 'zh';
      return null;
    }
    if (track.ja === true) return 'ja';
    const meta = `${track.title || ''} ${track.artist || ''}`.normalize('NFKC');
    if (/[\u3040-\u30ff]/.test(meta)) return 'ja';
    if (/[\uac00-\ud7af]/.test(meta)) return 'ko';
    if (/[\u3400-\u4dbf\u4e00-\u9fff]/.test(meta)) return 'zh';
    if (/[a-zA-Z]{2,}/.test(meta)) return 'en';
    return null;
  }

  let pendingOffer = null;
  async function offerInstall(track) {
    const dialog = document.getElementById('align-pack-dialog');
    if (!dialog?.showModal || startingDownload || polling) return;
    const dismissed = readDismissed();
    if (dismissed === 'full') return;
    const trackLang = track ? detectTrackLanguage(track) : null;
    const read = async url => {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(1800) });
      return res.ok ? res.json() : null;
    };
    const [status, ai] = await Promise.all([
      read('/api/align-model/runtime-status'),
      read('/api/ai-separation/bundle-status?includeJobs=0'),
    ]);
    const pack = status?.pack;
    if (ai?.available !== true || ai.active || status?.supported !== true || status.active !== false ||
        pack?.multilingual !== false || !pack.downloadBytes || startingDownload) return;
    const scope = pack.chinese ? 'multilingual' : 'full';
    if (dismissed === scope) return;
    // Already have Chinese Zipformer: only offer SenseVoice when the song is non-Chinese (ja/ko/en).
    if (pack.chinese && track && !['ja', 'ko', 'en'].includes(trackLang)) return;
    document.getElementById('align-pack-title').textContent = T(pack.chinese ? 'alignModel.moreTitle' : 'alignModel.promptTitle');
    document.getElementById('align-pack-copy').textContent = T(pack.chinese ? 'alignModel.moreCopy' : 'alignModel.fullCopy');
    document.getElementById('align-pack-size').textContent = T('alignModel.promptSize', { size: fmtBytes(pack.downloadBytes) });
    dialog.returnValue = 'skip';
    const choice = new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
    dialog.showModal();
    if (await choice === 'install') {
      clearDismissed();
      void startDownload();
    } else {
      saveDismissed(scope);
    }
  }

  window.AlignModel = Object.freeze({
    offerInstall(track) {
      if (!pendingOffer) {
        pendingOffer = offerInstall(track).catch(() => {}).finally(() => { pendingOffer = null; });
      }
      return pendingOffer;
    },
  });

  // 狀態文字是程式填的，換語言時要重畫
  window.addEventListener('i18n:change', () => { refresh(); refreshStorage(); });
  document.addEventListener('view:change', (event) => {
    if (event.detail?.view === 'general') { refresh(); refreshStorage(); }
  });
  refresh();
  refreshStorage();
})();
