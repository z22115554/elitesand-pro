/**
 * 換機備份與還原（設定 › 元件與更新 › 換機備份與還原）
 *
 * - 匯出：收集安全白名單內的本機瀏覽器偏好，呼叫 POST /api/backup/export 下載單一 .zip。
 * - 還原：先選檔呼叫 POST /api/backup/inspect 預覽內容與注意事項，
 *         再透過 DangerConfirm（輸入「還原」）確認，呼叫 POST /api/backup/stage-restore 排程；
 *         實際還原在下次啟動前自動執行（不於執行中覆寫任何檔案）。
 * - 啟動後若偵測到待套用的瀏覽器偏好（pendingClientPrefs），僅套用白名單鍵並呼叫 ack。
 * - 所有受保護請求一律走 PinAuth.fetchWithPin（鐵則 16）；介面文字不使用任何 emoji。
 */
(function () {
  'use strict';

  // 與 server/services/backup-archive.js 同步的嚴格 localStorage 白名單（絕不含 PIN／權杖／密碼／音訊裝置）
  const CLIENT_PREFS_WHITELIST = [
    'vk-theme',
    'elitesand-ui-locale',
    'elitesand-hotkeys-v1',
    'elitesand.quickTemplates.v1',
    'elitesand.templateMemory.v1',
    'elitesand.importPrefs',
    'elitesand-practice-prefs',
    'es-prompter-appearance',
    'elitesand.prompter.notesOpen',
    'elitesand.templatePreviews',
    'vk-preview-bg',
    'vk-continuous',
    'vk-per-song-volume',
    'vk-volume',
    'vk-normalization',
    'vk-separation-vocals-volume',
    'elitesand.player.volume',
    'elite-library-view-mode',
    'sls-custom-styles',
    'elitesand:obs-live-backdrop',
    'elitesand-season-theme',
    'elitesand.vocal.profiles.1', // 人聲混音：自訂音色（不含裝置）
    'elitesand.vocal.scenes.1', // 人聲混音：講話／唱歌／單曲的音色指派
  ];
  const CLIENT_PREFS_SET = new Set(CLIENT_PREFS_WHITELIST);
  const TEMPLATE_PREFS = new Set(['elitesand.quickTemplates.v1', 'elitesand.templateMemory.v1']);
  const TEMPLATE_RESTORE_MARKER_PREFIX = 'elitesand.backupAppliedTemplatePrefs.';

  const $ = (id) => document.getElementById(id);
  const card = $('machine-backup-card');
  const summaryEl = $('backup-current-summary');
  let summaryWasVisible = false;
  const canObserveSummary = !!card && typeof card.getClientRects === 'function' && typeof ResizeObserver === 'function';
  const summaryIsVisible = () => !canObserveSummary || card.getClientRects().length > 0;
  const exportBtn = $('backup-export-btn');
  const restorePickBtn = $('backup-restore-pick-btn');
  const restoreInput = $('backup-restore-input');
  const statusEl = $('backup-status-msg');

  const previewBox = $('backup-preview-box');
  const previewMeta = $('backup-preview-meta');
  const previewCounts = $('backup-preview-counts');
  const previewWarnings = $('backup-preview-warnings');
  const previewStageBtn = $('backup-preview-stage-btn');
  const previewCancelBtn = $('backup-preview-cancel-btn');

  const pendingBox = $('backup-pending-box');
  const pendingText = $('backup-pending-text');
  const restartBtn = $('backup-restart-btn');
  const cancelPendingBtn = $('backup-cancel-pending-btn');

  const lastResultBox = $('backup-last-result-box');
  const lastResultText = $('backup-last-result-text');
  const dismissResultBtn = $('backup-dismiss-result-btn');

  let previewGeneration = 0;
  let stagedCandidateBuffer = null;
  let stagedCandidatePreview = null;
  let lastRestoreToastedAt = null;
  let dismissedRemoteRestoreAt = null;
  let isLoopbackClient = true;
  let statusRequest = 0;
  let cancelWarning = null;
  let restoreCompletionBlocked = false;
  let restartInFlight = false;
  let stageRestartCheck = null;
  let displayedSummary = null;
  let displayedPending = null;
  let displayedResult = null;
  const tr = text => window.I18n?.translate?.(text) || text;

  function fetchApi(url, opts) {
    return typeof PinAuth !== 'undefined' ? PinAuth.fetchWithPin(url, opts) : fetch(url, opts);
  }

  function showToast(msg, type) {
    if (window.AppShared && typeof window.AppShared.showToast === 'function') {
      window.AppShared.showToast(window.I18n?.translate?.(msg) || msg, type || 'info');
    }
  }

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message || '';
    statusEl.hidden = !message;
    statusEl.classList.toggle('is-error', !!isError);
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleString(window.I18n?.current?.());
    } catch (_) { return iso; }
  }

  function filenameFromDisposition(value) {
    const match = /filename="?([^";]+)"?/i.exec(value || '');
    return match ? match[1] : 'elitesand-backup.zip';
  }

  function collectWhitelistedClientPrefs() {
    const prefs = {};
    for (const key of CLIENT_PREFS_WHITELIST) {
      try {
        const val = localStorage.getItem(key);
        if (typeof val === 'string') prefs[key] = val;
      } catch (_) { /* 無痕或儲存停用時略過 */ }
    }
    return prefs;
  }

  async function applyPendingClientPrefsIfAny(pending, receipt) {
    if (!pending || !pending.prefs || typeof pending.prefs !== 'object') return false;
    let appliedCount = 0;
    let templateWriteFailed = false;
    const templateKeys = [];
    for (const [key, val] of Object.entries(pending.prefs)) {
      if (!CLIENT_PREFS_SET.has(key) || typeof val !== 'string') continue;
      const isTemplate = TEMPLATE_PREFS.has(key);
      const marker = isTemplate && typeof pending.appliedAt === 'string' && pending.appliedAt
        ? TEMPLATE_RESTORE_MARKER_PREFIX + key : null;
      try {
        // ACK 逾時或另一個面板收到同一次還原，不可把這之後的槽位編輯蓋掉。
        if (!marker || localStorage.getItem(marker) !== pending.appliedAt) {
          if (marker) localStorage.setItem(marker, pending.appliedAt);
          try { localStorage.setItem(key, val); } catch (error) {
            if (marker) localStorage.removeItem(marker);
            throw error;
          }
          appliedCount++;
        }
        if (isTemplate) templateKeys.push(key);
      } catch (_) {
        if (isTemplate) templateWriteFailed = true;
      }
    }
    // storage 事件不會送回寫入它的面板，先更新同頁的模組，再通知伺服器。
    if (templateKeys.length) window.dispatchEvent(new CustomEvent('backup:client-prefs-applied', { detail: { keys: templateKeys } }));
    if (!templateWriteFailed) {
      try {
        await fetchApi('/api/backup/ack-client-prefs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ receipt }),
        });
      } catch (_) { /* 下次載入再試 */ }
    }
    if (appliedCount > 0) {
      // 若主題或語言在還原中變更，即時同步介面主題
      try {
        const theme = localStorage.getItem('vk-theme');
        if (theme === 'light' || theme === 'dark') {
          document.documentElement.setAttribute('data-theme', theme);
        }
      } catch (_) { /* ignore */ }
    }
    return appliedCount > 0;
  }

  function inventoryParts(songs = 0, lyrics = 0, lists = 0, templates = 0) {
    const parts = [backupStatusText('backup.inventory',
      `歌曲 ${songs} 首 · 歌詞 ${lyrics} 份 · 收藏歌單 ${lists} 個`, { songs, lyrics, lists })];
    if (templates > 0) parts.push(backupStatusText('backup.templates', `客製模板 ${templates} 個`, { n: templates }));
    return parts;
  }

  function renderSummary(summary) {
    if (!summaryEl || !summary) return;
    displayedSummary = summary;
    const parts = inventoryParts(summary.songCount, summary.lyricCount, summary.savedPlaylistsCount, summary.customTemplatesCount);
    const size = formatBytes(summary.estimatedBytes);
    parts.push(backupStatusText('backup.approxSize', `約 ${size}`, { size }));
    summaryEl.removeAttribute?.('data-i18n');
    summaryEl.textContent = parts.join(' · ');
  }

  function clearPreview() {
    previewGeneration++;
    stagedCandidateBuffer = null;
    stagedCandidatePreview = null;
    if (previewBox) previewBox.hidden = true;
    if (restoreInput) restoreInput.value = '';
  }

  function renderPreview(preview) {
    if (!previewBox || !preview) return;
    const c = preview.counts || {};
    if (previewMeta) {
      previewMeta.textContent = tr(`來源版本 v${preview.appVersion || '?'} · 建立時間 ${formatTime(preview.createdAt)}`);
    }
    if (previewCounts) {
      const items = inventoryParts(c.songs, c.lyrics, c.savedPlaylists, c.customTemplates);
      if (c.assetFiles > 0) items.push(backupStatusText('backup.assets', `圖片素材 ${c.assetFiles} 個`, { n:c.assetFiles }));
      if (preview.hasClientPrefs) items.push(backupStatusText('backup.prefsIncluded', '含介面偏好'));
      previewCounts.textContent = items.join(' · ');
    }
    if (previewWarnings) {
      previewWarnings.textContent = '';
      const list = Array.isArray(preview.warnings) ? preview.warnings : [];
      list.forEach((w) => {
        const li = document.createElement('li');
        if (w.code === 'CUSTOM_FONTS' && Array.isArray(w.fonts)) {
          const fonts = w.fonts.slice(0, 5).join(', ') + (w.fonts.length > 5 ? '…' : '');
          li.textContent = backupStatusText('backup.fontWarning', w.message || '', { n:w.fonts.length, fonts });
        } else {
          li.textContent = tr(w.message || '');
        }
        previewWarnings.appendChild(li);
      });
      previewWarnings.hidden = list.length === 0;
    }
    previewBox.hidden = false;
  }

  function canDesktopRestart() {
    return !!(window.ElitesandShell && typeof window.ElitesandShell.restartAfterMediaMigration === 'function');
  }

  function cancelWarningText() {
    const key = 'backup.cancelUnconfirmed';
    const text = window.I18n?.t?.(key);
    return text && text !== key ? text : '目前無法確認已取消。重新啟動前，請先排除檔案占用或權限問題，再按一次取消。';
  }

  function backupStatusText(key, fallback, vars) {
    const text = window.I18n?.t?.(key, vars);
    return text && text !== key ? text : fallback;
  }

  function completionWarningText() {
    return backupStatusText('backup.restoreCompletionUnverified',
      '無法確認換機還原狀態，本次不會套用。請檢查資料夾的檔案占用與讀取權限，再重新開啟此區確認。');
  }

  function renderPending(pendingRestore) {
    if (!pendingBox) return;
    displayedPending = pendingRestore;
    // 權限不足也可能讓 status 回傳空排程；等本頁確認取消，或重新排程成功才解除警示。
    if (cancelWarning) {
      if (pendingText) pendingText.textContent = cancelWarningText();
      if (restartBtn) restartBtn.hidden = true;
      pendingBox.hidden = false;
      return;
    }
    if (restoreCompletionBlocked) {
      if (pendingText) pendingText.textContent = completionWarningText();
      if (restartBtn) restartBtn.hidden = true;
      pendingBox.hidden = false;
      return;
    }
    if (!pendingRestore) {
      pendingBox.hidden = true;
      return;
    }
    const desktopRestart = canDesktopRestart();
    const version = pendingRestore.sourceAppVersion ? `v${pendingRestore.sourceAppVersion}` : '';
    if (pendingText) {
      const source = version ? backupStatusText('backup.restoreSource', `（來源 ${version}）`, { version }) : '';
      pendingText.textContent = desktopRestart
        ? backupStatusText('backup.pendingDesktop', `已排程換機還原${source}。套用前會自動保留目前資料的回滾備份，按下重新啟動即可套用。`, { source })
        : backupStatusText('backup.pendingWeb', `已排程換機還原${source}。請關閉並重新啟動 Elitesand Pro，系統會在伺服器載入前自動套用還原。`, { source });
    }
    if (restartBtn) restartBtn.hidden = !desktopRestart;
    pendingBox.hidden = false;
  }

  function renderLastResult(result) {
    if (!lastResultBox) return;
    displayedResult = result;
    if (!result) {
      lastResultBox.hidden = true;
      return;
    }
    const key = result.appliedAt || 'shown';
    if (!isLoopbackClient && key === dismissedRemoteRestoreAt) {
      lastResultBox.hidden = true;
      return;
    }
    if (result.ok) {
      const c = result.counts || {};
      const time = formatTime(result.appliedAt);
      const parts = [backupStatusText('backup.lastDone',
        `上次換機還原已完成（${time}）：歌曲 ${c.songs || 0} 首、歌詞 ${c.lyrics || 0} 份。`,
        { time, songs:c.songs || 0, lyrics:c.lyrics || 0 })];
      if (result.localOnlyCount > 0) {
        parts.push(backupStatusText('backup.reimportAudio', `另有 ${result.localOnlyCount} 首本機音檔歌曲需重新匯入音檔。`, { n:result.localOnlyCount }));
      }
      if (Array.isArray(result.fonts) && result.fonts.length > 0) {
        const fonts = result.fonts.slice(0, 5).join(', ');
        parts.push(backupStatusText('backup.checkFonts', `若畫面字型不同，請確認已安裝：${fonts}。`, { fonts }));
      }
      if (lastResultText) lastResultText.textContent = parts.join(' ');
      lastResultBox.classList.remove('is-error');
      lastResultBox.hidden = false;
      if (lastRestoreToastedAt !== key) {
        lastRestoreToastedAt = key;
        showToast(`已完成換機備份還原（歌曲 ${c.songs || 0} 首、歌詞 ${c.lyrics || 0} 份）`, 'success');
      }
    } else {
      const msg = result.error === 'BACKUP_RESTORE_PREFLIGHT_INCOMPLETE'
        ? (window.I18n?.t?.('backup.restorePreflightIncomplete')
          || '無法確認原資料已完整備份，已在覆寫前中止還原。請檢查磁碟空間與檔案權限後重新匯入。')
        : result.error === 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE'
        ? (window.I18n?.t?.('backup.restoreRollbackIncomplete')
          || '上次換機還原失敗，原本資料未能完整回復。請保留還原前備份，檢查磁碟空間與檔案權限；確認資料前不要再次匯入。')
        : backupStatusText(result.rolledBack === true ? 'backup.rolledBack' : 'backup.restoreFailed',
          `上次排程的備份還原未完成${result.rolledBack === true ? '（已自動回復原本資料）' : ''}：${result.error || '未知錯誤'}`,
          { error: tr(result.error || '未知錯誤') });
      if (lastResultText) lastResultText.textContent = msg;
      lastResultBox.classList.add('is-error');
      lastResultBox.hidden = false;
      if (lastRestoreToastedAt !== key) {
        lastRestoreToastedAt = key;
        showToast(msg, 'warning');
      }
    }
  }

  function showSummaryUnavailable(request) {
    if (request !== statusRequest || !summaryEl || !summaryIsVisible()) return;
    displayedSummary = null;
    const key = 'backup.summaryUnavailable';
    summaryEl.setAttribute?.('data-i18n', key);
    summaryEl.textContent = window.I18n?.t?.(key) || '無法讀取備份摘要。請重新開啟此區塊重試。';
  }

  async function refreshStatus() {
    // Load/auth and the reply after staging or cancelling can overlap.
    const request = ++statusRequest;
    const settledStage = stageRestartCheck?.settled ? stageRestartCheck : null;
    const includeSummary = summaryIsVisible();
    if (includeSummary && !summaryWasVisible && summaryEl) {
      displayedSummary = null;
      summaryEl.removeAttribute?.('data-i18n');
      summaryEl.textContent = window.I18n?.translate?.('讀取中…') || '讀取中…';
    }
    summaryWasVisible = includeSummary;
    try {
      // Still restore client prefs and update pending/last-result when the card is hidden.
      const url = includeSummary ? '/api/backup/status' : '/api/backup/status?summary=0';
      const options = { cache: 'no-store' };
      if (includeSummary && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        options.signal = AbortSignal.timeout(10000);
      }
      const res = await fetchApi(url, options);
      if (!res.ok) throw new Error('BACKUP_STATUS_UNAVAILABLE');
      const data = await res.json();
      if (request !== statusRequest) return;
      if (!data?.ok) throw new Error('BACKUP_STATUS_UNAVAILABLE');
      isLoopbackClient = data.isLoopback !== false;
      if (restorePickBtn) restorePickBtn.disabled = !isLoopbackClient;
      if (data.summary) renderSummary(data.summary);
      else if (includeSummary) showSummaryUnavailable(request);
      restoreCompletionBlocked = data.pendingRestoreBlocked === true;
      renderPending(data.pendingRestore);
      // A status read started before the stage response may still report the old plan.
      const plan = data.pendingRestore;
      if (data.ok === true && settledStage && stageRestartCheck === settledStage
        && (plan === null || (plan && typeof plan === 'object' && !Array.isArray(plan)))) {
        stageRestartCheck = null;
        syncRestoreRestartButton();
      }
      if (isLoopbackClient && data.pendingClientPrefs) {
        await applyPendingClientPrefsIfAny(data.pendingClientPrefs, data.pendingClientPrefsReceipt);
      }
      if (request === statusRequest) renderLastResult(data.lastRestoreResult);
    } catch (_) {
      // Keep hidden background reads quiet; only the newest visible request owns the message.
      if (includeSummary) showSummaryUnavailable(request);
    }
  }

  async function handleExport() {
    if (!exportBtn || exportBtn.disabled) return;
    const original = exportBtn.textContent;
    const originalLocale = window.I18n?.current?.();
    exportBtn.disabled = true;
    exportBtn.setAttribute?.('data-i18n', 'backup.creating');
    exportBtn.textContent = window.I18n?.t?.('backup.creating') || '正在建立備份檔…';
    setStatus('', false);
    let url = null;
    let link = null;
    try {
      const clientPrefs = collectWhitelistedClientPrefs();
      const res = await fetchApi('/api/backup/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientPrefs }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (err.code === 'BACKUP_EXPORT_BGM_SAVE_FAILED' && typeof window.I18n?.t === 'function') {
          throw new Error(window.I18n.t('backup.bgmSaveFailed'));
        }
        if (err.code === 'BACKUP_EXPORT_NOTES_READ_FAILED' && typeof window.I18n?.t === 'function') {
          throw new Error(window.I18n.t('backup.songNotesReadFailed'));
        }
        if (err.code === 'BACKUP_EXPORT_STATE_READ_FAILED' && typeof window.I18n?.t === 'function') {
          throw new Error(window.I18n.t('backup.stateReadFailed'));
        }
        if (err.code === 'BACKUP_EXPORT_PLAYER_MODE_READ_FAILED' && typeof window.I18n?.t === 'function') {
          throw new Error(window.I18n.t('backup.playerModeReadFailed'));
        }
        const failureKey = err.code === 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED' ? 'backup.librarySaveFailed'
          : err.code === 'BACKUP_EXPORT_LIBRARY_READ_FAILED' ? 'backup.libraryReadFailed'
          : err.code === 'BACKUP_EXPORT_LYRICS_READ_FAILED' ? 'backup.libraryLyricsReadFailed' : '';
        const message = failureKey && typeof window.I18n?.t === 'function'
          ? window.I18n.t(failureKey) : err.error;
        if (err.code === 'BACKUP_EXPORT_PLAYLIST_READ_FAILED' && typeof window.I18n?.t === 'function') {
          throw new Error(window.I18n.t('backup.playlistReadFailed'));
        }
        throw new Error(message || '匯出備份檔失敗，請稍後再試。');
      }
      const blob = await res.blob();
      if (blob.size < 22) throw new Error('產生的備份檔不完整，請再試一次。');
      url = URL.createObjectURL(blob);
      link = document.createElement('a');
      link.href = url;
      link.download = filenameFromDisposition(res.headers.get('content-disposition'));
      document.body.appendChild(link);
      link.click();
      setStatus(`已開始下載備份檔（${formatBytes(blob.size)}）。此檔案不含帳號登入、PIN 與音檔本體。`, false);
      showToast('已匯出換機備份檔 (.zip)', 'success');
    } catch (err) {
      const msg = err?.message || '匯出備份檔失敗。';
      setStatus(msg, true);
      showToast(msg, 'error');
    } finally {
      link?.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
      exportBtn.disabled = false;
      exportBtn.setAttribute?.('data-i18n', 'backup.export');
      exportBtn.textContent = originalLocale === window.I18n?.current?.() ? original : window.I18n.t('backup.export');
    }
  }

  async function handleFileSelected(file) {
    if (!file) return;
    clearPreview();
    const generation = previewGeneration;
    setStatus('正在檢查備份檔內容…', false);
    try {
      const buffer = await file.arrayBuffer();
      if (generation !== previewGeneration) return;
      const res = await fetchApi('/api/backup/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: buffer,
      });
      const data = await res.json().catch(() => ({}));
      if (generation !== previewGeneration) return;
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '這個檔案不是有效的聲嶼備份檔。');
      }
      stagedCandidateBuffer = buffer;
      stagedCandidatePreview = data.preview;
      setStatus('', false);
      renderPreview(data.preview);
    } catch (err) {
      if (generation !== previewGeneration) return;
      const msg = err?.message || '備份檔檢查失敗。';
      setStatus(msg, true);
      showToast(msg, 'error');
      if (restoreInput) restoreInput.value = '';
    }
  }

  async function handleStageRestore() {
    if (!stagedCandidateBuffer || !stagedCandidatePreview || previewStageBtn?.disabled) return;
    const generation = previewGeneration;
    const candidateBuffer = stagedCandidateBuffer;
    const candidatePreview = stagedCandidatePreview;
    const c = candidatePreview.counts || {};
    const confirmApi = window.DangerConfirm;
    const accepted = confirmApi && typeof confirmApi.request === 'function'
      ? await confirmApi.request({
        title: '確認排程還原換機備份',
        summary: `將排程還原來源 v${candidatePreview.appVersion || '?'} 的備份（歌曲 ${c.songs || 0} 首、歌詞 ${c.lyrics || 0} 份、收藏歌單 ${c.savedPlaylists || 0} 個）。`,
        impact: '下次啟動時會自動備份現有資料並以這份備份覆寫歌單、歌曲庫、歌詞與外觀設定；本機登入狀態、PIN 與音訊裝置設定不會被覆寫。',
        phrase: backupStatusText('backup.restorePhrase', '還原'),
        confirmLabel: '排程還原',
      })
      : false;
    if (!accepted || generation !== previewGeneration || previewStageBtn?.disabled) return;

    const warningAtSubmit = cancelWarning;
    const restartCheck = { settled: false };
    stageRestartCheck = restartCheck;
    syncRestoreRestartButton();
    if (previewStageBtn) previewStageBtn.disabled = true;
    setStatus('正在驗證並暫存備份檔…', false);
    try {
      const res = await fetchApi('/api/backup/stage-restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: candidateBuffer,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        const unverified = data.code === 'BACKUP_RESTORE_COMPLETION_UNVERIFIED';
        if (unverified) { restoreCompletionBlocked = true; renderPending(); }
        const msg = unverified ? completionWarningText() : data.code === 'stop_playback_first'
          ? '目前正在播放歌曲，請先停止播放再排程還原。'
          : (data.error || '排程還原失敗，請稍後再試。');
        if (generation === previewGeneration) setStatus(msg, true);
        showToast(msg, 'warning');
        return;
      }
      if (generation === previewGeneration) {
        clearPreview();
        setStatus('', false);
      }
      if (cancelWarning === warningAtSubmit) cancelWarning = null;
      showToast('已排程換機還原，重新啟動後生效', 'success');
      restartCheck.settled = true;
      await refreshStatus();
    } catch (err) {
      const msg = err?.message || '排程還原失敗。';
      if (generation === previewGeneration) setStatus(msg, true);
      showToast(msg, 'error');
    } finally {
      restartCheck.settled = true;
      if (previewStageBtn) previewStageBtn.disabled = false;
    }
  }

  function syncRestoreRestartButton() {
    if (restartBtn) restartBtn.disabled = restartInFlight || stageRestartCheck !== null || cancelPendingBtn?.disabled === true;
  }

  async function handleCancelPending() {
    if (cancelPendingBtn?.disabled) return;
    if (cancelPendingBtn) cancelPendingBtn.disabled = true;
    syncRestoreRestartButton();
    try {
      const res = await fetchApi('/api/backup/cancel-restore', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.code === 'BACKUP_CANCEL_FAILED') {
          cancelWarning = data;
          renderPending();
          throw new Error(cancelWarningText());
        }
        throw new Error(data.error || '無法取消排程。');
      }
      cancelWarning = null;
      restoreCompletionBlocked = false;
      renderPending(null);
      showToast('已取消排程中的換機還原', 'info');
      await refreshStatus();
    } catch (err) {
      showToast(err?.message || '無法取消排程。', 'error');
    } finally {
      if (cancelPendingBtn) cancelPendingBtn.disabled = false;
      syncRestoreRestartButton();
    }
  }

  async function handleRestartNow() {
    // The cancellation request and the desktop restart use separate channels.
    if (restoreCompletionBlocked || !canDesktopRestart() || !pendingBox || pendingBox.hidden || !restartBtn || restartBtn.hidden || restartBtn.disabled) return;
    restartInFlight = true;
    syncRestoreRestartButton();
    try {
      if (await window.ElitesandShell.restartAfterMediaMigration()) return;
    } catch (_) { /* Keep the existing manual-restart fallback. */ }
    showToast('無法自動重新啟動，請手動關閉並重新開啟 Elitesand Pro。', 'warning');
    restartInFlight = false;
    syncRestoreRestartButton();
  }

  async function handleDismissLastResult() {
    if (!isLoopbackClient) {
      // 區網面板只收起自己的提示，不移除本機面板尚未看過的還原結果。
      dismissedRemoteRestoreAt = lastRestoreToastedAt;
      if (lastResultBox) lastResultBox.hidden = true;
      return;
    }
    const noticeAtClick = lastRestoreToastedAt;
    try {
      const res = await fetchApi('/api/backup/ack-client-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dismissLastResult: true, preservePending: true }),
      });
      const result = await res.json();
      if (!res.ok || result?.ok !== true) throw new Error('BACKUP_RESTORE_DISMISS_FAILED');
      if (lastResultBox && noticeAtClick === lastRestoreToastedAt) lastResultBox.hidden = true;
    } catch (_) {
      showToast(backupStatusText('backup.restoreDismissUnconfirmed',
        '目前無法關閉還原結果。請檢查資料夾的檔案占用與讀取權限後重試。'), 'warning');
    }
  }

  window.addEventListener?.('i18n:change', () => { if (cancelWarning || restoreCompletionBlocked) renderPending(); });

  if (card) {
    exportBtn?.addEventListener('click', handleExport);
    restorePickBtn?.addEventListener('click', () => {
      if (!isLoopbackClient) {
        showToast('備份還原只能在這台電腦上的 Elitesand Pro 面板操作。', 'warning');
        return;
      }
      restoreInput?.click();
    });
    restoreInput?.addEventListener('change', (e) => {
      const file = e.target?.files?.[0];
      if (file) handleFileSelected(file);
    });
    previewStageBtn?.addEventListener('click', handleStageRestore);
    previewCancelBtn?.addEventListener('click', () => {
      clearPreview();
      setStatus('', false);
    });
    cancelPendingBtn?.addEventListener('click', handleCancelPending);
    restartBtn?.addEventListener('click', handleRestartNow);
    dismissResultBtn?.addEventListener('click', handleDismissLastResult);
  }

  // Repaint already loaded data only. A language change must never restage a restore.
  window.addEventListener?.('i18n:change', () => {
    if (displayedSummary) renderSummary(displayedSummary);
    if (stagedCandidatePreview && previewBox && !previewBox.hidden) renderPreview(stagedCandidatePreview);
    if (pendingBox && !pendingBox.hidden) renderPending(displayedPending);
    if (lastResultBox && !lastResultBox.hidden) renderLastResult(displayedResult);
  });

  if (canObserveSummary) {
    // Settings categories and search both toggle this card's rendered size.
    // Only a hidden-to-visible edge needs a fresh inventory.
    new ResizeObserver(() => {
      const visible = summaryIsVisible();
      if (!visible) summaryWasVisible = false;
      else if (!summaryWasVisible) void refreshStatus();
    }).observe(card);
  }

  if (typeof SocketClient !== 'undefined') {
    SocketClient.on('auth:ok', refreshStatus);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', refreshStatus);
  } else {
    refreshStatus();
  }
})();
