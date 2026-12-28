/**
 * 音檔遺失補回（面板）。
 *
 * - YouTube 來源：按播放一首遺失的歌 → 自動重新下載（同一個匯入佇列，一次一首），清單那一列顯示
 *   進度、可取消；下載完成且使用者沒有改選別首 → 自動播放。音檔掛回同一筆紀錄（伺服器 audio-restore）。
 * - 直播中：自動接歌輪到遺失的歌 → 不卡住，提示後先跳到下一首可播的；接下來的一兩首在背景先抓回來。
 * - 本機匯入的檔案：顯示「需要重新匯入」，按鈕或把檔案拖到那一列即可掛回同一筆紀錄。
 * - 歌曲庫「音檔遺失」篩選：批次補回全部（有網址的），逐首排隊、可取消、結束列出成功／失敗與原因。
 *
 * 純邏輯在 missing-audio-core.js（node 測試也用）。這裡只負責接面板。
 */
(() => {
  'use strict';
  const Core = window.MissingAudioCore;
  if (!Core || typeof AppShared === 'undefined') return;

  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const tr = (value) => (window.I18n ? window.I18n.translate(value) : value);
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const state = AppShared.state;
  const toast = (message, type) => AppShared.showToast && AppShared.showToast(message, type);

  // ─── 樣式（只有這個功能用到，跟著模組走，不動共用樣式表）───
  const style = document.createElement('style');
  style.textContent = `
    .pi-badge--recovering { position: relative; overflow: hidden; background: color-mix(in srgb, var(--accent, #6b8cff) 18%, transparent); color: inherit; }
    .pi-badge--recovering::after { content: ''; position: absolute; left: 0; bottom: 0; height: 2px; width: var(--ma-progress, 0%); background: var(--accent, #6b8cff); transition: width .3s; }
    .pi-audio-action { font: inherit; font-size: 11px; line-height: 1.4; padding: 1px 7px; border-radius: 999px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; opacity: .85; }
    .pi-audio-action:hover, .pi-audio-action:focus-visible { opacity: 1; }
    .playlist-item.ma-drop-target { outline: 2px dashed var(--accent, #6b8cff); outline-offset: -2px; }
    /* 窄清單的遺失列：狀態區不可被擠到比徽章還窄（否則徽章往左溢出蓋住歌名，2026-11-28 實測），
       長徽章在空白處換行（「音檔遺失 ·／可自動補回」），中文字之間不斷行。 */
    .lslim-queue .playlist-item.audio-missing .pi-extras { min-width: 84px; justify-content: flex-end; }
    .lslim-queue .playlist-item.audio-missing .pi-extras > .pi-badge { white-space: normal; word-break: keep-all; text-align: center; line-height: 1.25; max-width: 84px; }
    /* 滑過清單列時右側會浮出 ✎／× 兩顆按鈕（絕對定位）：有補回按鈕的遺失列要讓開，不然點不到；
       只有文字徽章的列不必讓（不讓的話平常就白白少 60px，歌名被擠掉） */
    .lslim-queue .playlist-item.audio-missing .pi-extras:has(.pi-audio-action) { margin-right: 60px; }
    /* 窄清單只留紅色徽章；補回狀態一定要看得到 */
    .lslim-queue .playlist-item .pi-extras > .pi-badge[data-ma] { display: inline-flex; }
    .lib-audio-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; font-size: 11px; }
    .lib-row .lib-audio-state { font-size: 11px; max-width: 100%; white-space: normal; }
    /* 格狀卡片高度固定（虛擬捲動），狀態疊在封面下緣，不把卡片撐高 */
    .lib-audio-line--cover { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; padding: 5px 6px; background: rgba(11, 11, 10, 0.82); color: #f3efe6; justify-content: space-between; }
    .lib-audio-line--cover .lib-audio-state { background: transparent; border: 0; padding: 0; color: inherit; text-align: left; line-height: 1.3; }
    .lib-missing-batch { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 20px 12px; font-size: 13px; }
    .lib-missing-batch[hidden] { display: none; }
    .lib-missing-batch-progress { flex: 1 1 120px; height: 4px; border-radius: 2px; background: color-mix(in srgb, currentColor 15%, transparent); overflow: hidden; }
    .lib-missing-batch-progress > span { display: block; height: 100%; width: var(--ma-progress, 0%); background: var(--accent, #6b8cff); transition: width .3s; }
    .lib-missing-batch-result { flex-basis: 100%; margin: 0; padding-left: 18px; font-size: 12px; opacity: .85; }
  `;
  document.head.appendChild(style);

  // ─── 失敗原因 → 使用者看得懂的字 ───
  const FAILURE_KEYS = {
    unavailable: 'missingAudio.failure.unavailable',
    auth: 'missingAudio.failure.auth',
    'rate-limited': 'missingAudio.failure.rateLimited',
    'disk-full': 'missingAudio.failure.diskFull',
    'tools-missing': 'missingAudio.failure.toolsMissing',
    'source-timeout': 'missingAudio.failure.sourceTimeout',
    'source-disconnected': 'missingAudio.failure.sourceDisconnected',
    'source-failed': 'missingAudio.failure.sourceFailed',
    offline: 'missingAudio.failure.offline',
    timeout: 'missingAudio.failure.timeout',
    'ytdlp-outdated': 'missingAudio.failure.ytdlpOutdated',
    cancelled: 'missingAudio.failure.cancelled',
    other: 'missingAudio.failure.other',
  };
  function failureText(category, { includeRecovery = true } = {}) {
    if (category === 'target-changed') return tr('原本要補回的歌曲紀錄已移除或更換，未補回音檔。請重新選擇歌曲。');
    if (category === 'shared-repair-ended') return tr('共用的音檔補回已中止，本次操作未完成。需要時請重新提交。');
    // 沿用一般 YouTube 匯入既有的五語診斷，不看可能已翻譯的技術文字。
    const ytDlpStartError = category === 'ytdlp-missing' ? '找不到 yt-dlp，無法開始處理 YouTube 影片。'
      : category === 'ytdlp-unusable' ? 'yt-dlp 驗證未通過或無法執行，未開始處理 YouTube 影片。' : '';
    if (ytDlpStartError) {
      // 格狀媒體庫與準備區的狀態徽章留短原因，通知和詳情才附處理方式。
      if (!includeRecovery) return tr(category === 'ytdlp-missing' ? '找不到 yt-dlp' : ytDlpStartError);
      return `${tr(ytDlpStartError)} ${tr('請到「設定 › 元件與更新」更新 yt-dlp。若仍無法修復，請重新安裝聲嶼後再試。')}`;
    }
    return t(FAILURE_KEYS[category] || FAILURE_KEYS.other);
  }

  function sourceLookupError(code) {
    return Object.assign(new Error(failureText(Core.classifyFailure({ code }))), { code });
  }

  function socketRequest(event, id) {
    return new Promise((resolve, reject) => {
      if (typeof SocketClient === 'undefined') {
        reject(sourceLookupError('AUDIO_SOURCE_LOOKUP_DISCONNECTED'));
        return;
      }
      SocketClient.sendWithCallback(event, id, (response, transportError) => {
        if (transportError?.code === 'TIMEOUT') reject(sourceLookupError('AUDIO_SOURCE_LOOKUP_TIMEOUT'));
        else if (transportError?.code === 'DISCONNECTED') reject(sourceLookupError('AUDIO_SOURCE_LOOKUP_DISCONNECTED'));
        else if (transportError || !response) reject(sourceLookupError('AUDIO_SOURCE_LOOKUP_FAILED'));
        else resolve(response);
      });
    });
  }

  // 背景（預抓／批次）不能跳出「安裝下載工具」視窗打斷直播：先非互動地問一次，沒裝就直接算失敗。
  let toolsCheck = { at: 0, ok: null };
  async function toolsReady(recheckUnavailable = false) {
    if (toolsCheck.ok !== null && (!recheckUnavailable || toolsCheck.ok)
      && Date.now() - toolsCheck.at < 60 * 1000) return toolsCheck.ok;
    try {
      const response = await fetch('/api/system-check', {
        headers: typeof AccessAuth !== 'undefined' ? AccessAuth.headers() : {}, cache: 'no-store',
      });
      const result = response.ok ? await response.json() : null;
      toolsCheck = { at: Date.now(), ok: result?.ffmpeg ? result.ffmpeg.available === true : true };
    } catch (_) {
      toolsCheck = { at: Date.now(), ok: true }; // 檢查本身失敗不擋，交給下載流程回報真正原因
    }
    return toolsCheck.ok;
  }

  async function runJob(item, { signal, progress, reason }) {
    let url = Core.canonicalUrl(item.url);
    if (!url) {
      // 歌曲庫摘要不帶網址；跟伺服器拿這首的來源（音檔其實在的話直接算完成）。
      const resp = await socketRequest('library:reimport', item.id);
      if (resp.track && typeof resp.track === 'object' && !Array.isArray(resp.track)) {
        return { alreadyAvailable: true, track: resp.track };
      }
      url = Core.canonicalUrl(resp.url);
      // 伺服器明確回了「沒有這首／沒有網址」或「有網址但不是 YouTube」都是確定的答案，
      // 重試也一樣，照「沒有下載來源」處理；只有看不懂的回覆才算查詢失敗。
      const definiteAnswer = resp.error === 'not_found' || resp.error === 'no_audio_no_url'
        || (resp.needsDownload === true && typeof resp.url === 'string' && resp.url.trim() !== '');
      if (!url && !definiteAnswer) {
        throw sourceLookupError('AUDIO_SOURCE_LOOKUP_FAILED');
      }
    }
    if (!url) {
      const error = new Error(t('missingAudio.noSourceShort')); error.code = 'NO_SOURCE'; throw error;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const error = new Error(t('missingAudio.failure.offline')); error.online = false; throw error;
    }
    if (reason !== 'play') {
      const owner = reason === 'batch' ? batch : null;
      // 手動開新一批時可能剛裝好工具，第一首需要下載的歌不要沿用上一次的未就緒。
      const ready = await toolsReady(owner?.checkedTools === false);
      if (owner) owner.checkedTools = true;
      if (!ready) {
        const error = new Error(t('missingAudio.failure.toolsMissing')); error.code = 'AUDIO_TOOLS_MISSING'; throw error;
      }
    }
    if (signal.aborted) { const error = new Error('cancelled'); error.code = 'IMPORT_CANCELLED'; throw error; }
    const track = await AppShared.queueYouTubeImport(url, {
      restoreTrackId: String(item.id),
      // 伺服器掛回同一筆並直接更新清單每一列，這裡不再插入新列
      skipPlaylistInsert: true,
      // 背景補回沒人盯著：不跳 Cookie／重複歌曲的詢問視窗，失敗直接回報
      isBatch: reason !== 'play',
      assessment: { warning: false },
      source: '重新下載',
      sourceKey: 'import.job.redownloadSource',
      label: item.title || '',
      silentFailure: true,
      signal,
      onUpdate: (job) => progress(job.percent, job.progressStage || job.stage),
    });
    return { track };
  }

  // 補回完成的那一刻，伺服器的 state:sync 不一定比 HTTP 回應先到：先在本機把那幾列標成可播放。
  function markRestoredLocally(trackId, track) {
    for (const row of state.playlist || []) {
      if (!row || String(row.id) !== String(trackId)) continue;
      if (track?.filename) row.filename = track.filename;
      if (track && Number(track.duration) > 0) row.duration = track.duration;
      delete row.audioMissing;
      delete row.audioRecovery;
    }
  }

  let renderTimer = 0;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      if (typeof AppShared.renderPlaylist === 'function') AppShared.renderPlaylist();
      document.dispatchEvent(new CustomEvent('missing-audio:change'));
    }, 30);
  }

  function updateBadgesInPlace(job) {
    // 進度每幾百毫秒一次：直接改那幾個徽章的字與進度條，不重畫整份清單（最多 2000 列）。
    const id = String(job.id);
    const escapedId = CSS.escape(id);
    const nodes = document.querySelectorAll(`[data-missing-audio-progress="${escapedId}"]`);
    if (!nodes.length) {
      // A library-only batch can progress while its virtual row is offscreen.
      // Keep full redraws for visible rows and all other recovery paths.
      const isTarget = (track) => track && String(track.id) === id;
      if (job.reason !== 'batch' || !Array.isArray(state.playlist) || isTarget(state.currentTrack)
          || state.playlist.some(isTarget) || document.querySelector(`#library-list .lib-row[data-id="${escapedId}"]`)) {
        scheduleRender();
        return;
      }
    }
    nodes.forEach((node) => {
      node.style.setProperty('--ma-progress', `${job.percent || 0}%`);
      node.textContent = progressLabel(job);
    });
    document.dispatchEvent(new CustomEvent('missing-audio:change', { detail: { id: job.id, progress: true } }));
  }

  let lastStatus = new Map();
  function onChange(job) {
    if (!job) { scheduleRender(); return; }
    const previous = lastStatus.get(job.id);
    lastStatus.set(job.id, job.status);
    if (previous === job.status && job.status === 'active') { updateBadgesInPlace(job); return; }
    if (job.status === 'done') {
      lastStatus.delete(job.id);
      markRestoredLocally(job.id, job.result?.track);
      if (job.reason !== 'batch') toast(t('missingAudio.restored', { title: job.item.title || '' }), 'success');
    } else if (job.status === 'failed') {
      // 背景預抓失敗也要講：直播中等一下輪到這首時才知道就太晚了。批次的失敗統一在結束時列出。
      if (job.reason !== 'batch') {
        toast(t('missingAudio.failedToast', { title: job.item.title || '', reason: failureText(job.category) }), job.reason === 'play' ? 'error' : 'warning');
      }
    }
    scheduleRender();
  }

  const queue = Core.createRecoveryQueue({ runJob, onChange });

  function itemFromTrack(track) {
    return { id: String(track.id), title: track.title || '', url: track.url || '', duration: track.duration || 0 };
  }

  function progressLabel(job) {
    if (job.status === 'queued') return t('missingAudio.queued');
    const pct = Number.isFinite(job.percent) && job.percent > 0 ? ` ${job.percent}%` : '';
    return `${t('missingAudio.downloading')}${pct}`;
  }

  // ─── 按播放 ───
  let pendingPlay = null; // { trackId, entryId, autoplay, restoreInStandby, token }
  let playToken = 0;

  function indexOfPending(pending) {
    const list = state.playlist || [];
    // 音檔是同曲共用，補完接播卻只屬於原本那一列。已移除就不改播別人的同曲點歌。
    return list.findIndex((row) => row && String(row.id) === pending.trackId
      && (!pending.entryId || row.entryId === pending.entryId));
  }

  function finishPendingPlay(pending) {
    if (!pendingPlay || pendingPlay.token !== pending.token) return; // 這段時間使用者改選了別首
    pendingPlay = null;
    if (pending.isPlaybackOwner && !pending.isPlaybackOwner()) return;
    const index = indexOfPending(pending);
    if (index < 0) return;
    const playing = !!(AppShared.isPlaying && AppShared.isPlaying());
    // 明確指定待命時，補檔不會把「載入」變成「開始播放」。
    // 只是點一下載入待命、而且另一首正在唱 → 不打斷現場，提示已經可以播了。
    if (pending.autoplay || !playing) {
      AppShared.playTrack(index, pending.autoplay || !pending.restoreInStandby);
    } else {
      toast(t('missingAudio.readyToLoad', { title: (state.playlist[index] || {}).title || '' }), 'info');
    }
  }

  function startPlayRecovery(track, autoplay, restoreInStandby, isPlaybackOwner) {
    const token = ++playToken;
    pendingPlay = { trackId: String(track.id), entryId: track.entryId || null, autoplay: autoplay !== false, restoreInStandby, token, isPlaybackOwner };
    const pending = pendingPlay;
    if (queue.get(track.id) && !queue.isBusy(track.id)) queue.forget(track.id);
    toast(t('missingAudio.redownloadStarted', { title: track.title || '' }), 'info');
    queue.enqueue(itemFromTrack(track), { reason: 'play' }).then((final) => {
      if (final.status === 'done') finishPendingPlay(pending);
      else if (pendingPlay && pendingPlay.token === pending.token) pendingPlay = null;
    });
    scheduleRender();
  }

  /**
   * app-playback.js 的 playTrack() 碰到 audioMissing 時交給這裡。回傳值照 playTrack 慣例：
   * false＝沒有開始載入任何歌。
   */
  function onPlayMissing(index, autoplay, options = {}) {
    const track = state.playlist[index];
    if (!track) return false;
    const kind = Core.recoveryKind(track);
    if (options.auto) {
      // 直播中自動接歌：不卡在這首。能補的在背景補（補好後留在清單裡），先跳到下一首可播的。
      if (kind === 'redownload' && !queue.isBusy(track.id)) {
        if (queue.get(track.id)) queue.forget(track.id);
        queue.enqueue(itemFromTrack(track), { reason: 'prefetch' });
      }
      const next = Core.nextPlayableIndex(state.playlist, index + 1);
      toast(t(next >= 0 ? 'missingAudio.skippedToNext' : 'missingAudio.skippedEnd', { title: track.title || '' }), 'warning');
      scheduleRender();
      if (next >= 0) return AppShared.playTrack(next, autoplay, options);
      return false;
    }
    // 重開面板／重新連線時還原「目前那首」（notifyServer:false）不是使用者要播：不自動下載、不自動播放，
    // 只讓清單顯示「按播放會自動補回」。
    if (options.notifyServer === false) { scheduleRender(); return false; }
    const failed = queue.get(track.id);
    if (kind === 'redownload' && failed && failed.status === 'failed' && failed.retryable === false) {
      // 已經確定補不回來（影片下架等）：再按播放也只會再失敗一次，直接說原因、請他重新匯入。
      toast(t('missingAudio.failedToast', { title: track.title || '', reason: failureText(failed.category) }), 'error');
      scheduleRender();
      return false;
    }
    if (kind === 'redownload') { startPlayRecovery(track, autoplay, options.restoreInStandby === true, options.isPlaybackOwner); return false; }
    toast(t(kind === 'reimport' ? 'missingAudio.needsReimportToast' : 'missingAudio.noSourceToast', { title: track.title || '' }), 'warning');
    AppShared.renderPlaylist();
    return false;
  }

  /** playTrack() 真的載入了某首（音檔在）：使用者改選別首 → 放棄「補完自動播」；順便檢查接下來的歌。 */
  function onTrackLoaded(track) {
    if (pendingPlay && track && !(pendingPlay.entryId ? track.entryId === pendingPlay.entryId : String(track.id) === pendingPlay.trackId)) {
      pendingPlay = null;
      playToken++;
    }
    schedulePrefetch();
  }

  // ─── 預抓：接下來要播的一兩首 ───
  const PREFETCH_COUNT = 2;
  let prefetchTimer = 0;
  function schedulePrefetch() {
    clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(runPrefetch, 1500);
  }

  function prefetchBaseIndex() {
    if (state.currentTrackIndex >= 0) return state.currentTrackIndex;
    if (state.lastPlayedEntryId) {
      const index = (state.playlist || []).findIndex((row) => row && row.entryId === state.lastPlayedEntryId);
      if (index >= 0) return index;
    }
    return -1;
  }

  function runPrefetch() {
    if (!(state.playlist || []).length) return;
    // 只在「已經開始唱」（有載入中的歌或唱過的游標）時預抓：剛打開程式、什麼都還沒播，不主動下載。
    const base = prefetchBaseIndex();
    if (base < 0) return;
    for (const { track } of Core.prefetchTargets(state.playlist, base, PREFETCH_COUNT)) {
      const existing = queue.get(track.id);
      // 失敗過的不自動一直重試（影片下架時會無限打 YouTube）；使用者按「再試一次」才重來。
      if (existing) continue;
      queue.enqueue(itemFromTrack(track), { reason: 'prefetch' });
    }
  }

  // ─── 本機檔案：重新匯入 ───
  const reattaching = new Set();
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.mp3,.flac,.wav,.m4a,.ogg,.aac,.wma,audio/*';
  fileInput.tabIndex = -1;
  fileInput.setAttribute('aria-hidden', 'true');
  fileInput.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;';
  document.body.appendChild(fileInput);
  let fileTarget = null;
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    const target = fileTarget;
    fileInput.value = '';
    fileTarget = null;
    if (file && target) reattach(target, file);
  });

  function pickFile(target) {
    fileTarget = target;
    fileInput.click();
  }

  async function reattach(target, file) {
    const id = String(target.id);
    if (reattaching.has(id)) return null;
    reattaching.add(id);
    scheduleRender();
    async function submit(confirmed = false) {
      const form = new FormData();
      form.append('file', file);
      if (confirmed) form.append('confirmDurationMismatch', '1');
      const response = await PinAuth.fetchWithPin(`/api/library/${encodeURIComponent(id)}/reattach`, { method: 'POST', body: form });
      return { response, data: await response.json().catch(() => ({})) };
    }
    try {
      let { response, data } = await submit();
      if (response.status === 409 && data.code === 'DURATION_MISMATCH') {
        const ok = window.PanelConfirm ? await window.PanelConfirm.request({
          title: t('missingAudio.mismatch.confirmTitle'),
          summary: t('missingAudio.mismatch.confirmSummary', {
            title: target.title || '',
            previous: Core.formatDuration(data.previousDuration),
            current: Core.formatDuration(data.newDuration),
          }),
          impact: t('missingAudio.mismatch.confirmImpact'),
          confirmLabel: t('missingAudio.mismatch.confirmUse'),
          tone: 'neutral',
        }) : false;
        if (!ok) return null;
        // 確認後重傳仍屬於這次操作；直到完成前不開放同一首再匯入。
        ({ response, data } = await submit(true));
      }
      if (response.status === 409 && data.code === 'MEDIA_MIGRATION_RESTART_REQUIRED') {
        toast(t('library.storage.finishRestart'), 'warning');
        return null;
      }
      if (!response.ok || !data.ok) throw new Error(tr(data.error || t('missingAudio.reimportFailedUnknown')));
      markRestoredLocally(id, { filename: data.restore?.filename, duration: data.restore?.newDuration });
      toast(t('missingAudio.reimported', { title: target.title || '' }), 'success');
      document.dispatchEvent(new CustomEvent('missing-audio:restored', { detail: { id } }));
      return data.restore || null;
    } catch (error) {
      toast(t('missingAudio.reimportFailed', { message: error.message }), 'error');
      return null;
    } finally {
      reattaching.delete(id);
      scheduleRender();
    }
  }

  // 伺服器掛回音檔後廣播（不論是哪一台面板觸發的）：長度不同、衍生資料要重做都在這裡講。
  if (typeof SocketClient !== 'undefined') {
    SocketClient.on('audio:restored', (info) => {
      if (!info || !info.trackId) return;
      markRestoredLocally(info.trackId, { filename: info.filename, duration: info.newDuration });
      if (info.durationMismatch) {
        const notes = [t('missingAudio.mismatch.restored', {
          title: info.title || '',
          previous: Core.formatDuration(info.previousDuration),
          current: Core.formatDuration(info.newDuration),
        })];
        if (info.separation === 'reset') notes.push(t('missingAudio.mismatch.separationReset'));
        toast(notes.join(' '), 'warning');
      } else if (info.separation === 'reset') {
        toast(t('missingAudio.separationMissing', { title: info.title || '' }), 'info');
      }
      scheduleRender();
    });
    // 手機遙控器點了一首遺失的歌：伺服器拒絕播放並請面板補回（面板才有匯入佇列）。
    SocketClient.on('audio:recovery-requested', (data) => {
      if (!data || !data.trackId) return;
      const index = data.entryId
        ? state.playlist.findIndex((row) => row && row.entryId === data.entryId)
        : state.playlist.findIndex((row) => row && String(row.id) === String(data.trackId));
      if (index < 0 || !state.playlist[index].audioMissing) return;
      onPlayMissing(index, data.autoplay !== false, {});
    });
    // 程式開著時音檔被刪掉／放回來（伺服器盯著音檔資料夾）：只更新那幾首的狀態，不用重新整理面板。
    SocketClient.on('playlist:audio-status', (data) => {
      const tracks = Array.isArray(data && data.tracks) ? data.tracks : [];
      if (!tracks.length) return;
      const byId = new Map(tracks.map((item) => [String(item.id), item]));
      const apply = (row) => {
        const info = row && byId.get(String(row.id));
        if (!info) return;
        if (info.audioMissing) {
          row.audioMissing = true;
          row.audioAvailable = false;
          if (info.audioRecovery) row.audioRecovery = info.audioRecovery;
        } else {
          delete row.audioMissing;
          delete row.audioRecovery;
          row.audioAvailable = true;
          if (queue.get(row.id) && !queue.isBusy(row.id)) queue.forget(row.id); // 舊的失敗原因不再適用
        }
      };
      (state.playlist || []).forEach(apply);
      if (state.currentTrack) apply(state.currentTrack);
      if (AppShared.renderPlaylist) AppShared.renderPlaylist();
      scheduleRender();
      schedulePrefetch();
    });
    ['state:sync', 'playlist:update'].forEach((event) => SocketClient.on(event, schedulePrefetch));
  }

  // ─── 清單徽章 ───
  function badgeHtml(track, index) {
    if (!track || !track.audioMissing) return '';
    const id = String(track.id);
    const kind = Core.recoveryKind(track);
    const job = queue.get(id);
    const attr = `data-missing-audio-track="${esc(id)}" data-missing-audio-index="${index}"`;
    if (job && (job.status === 'queued' || job.status === 'active')) {
      return `<span class="pi-badge pi-badge--recovering" data-ma data-missing-audio-progress="${esc(id)}" style="--ma-progress:${job.percent || 0}%" title="${esc(t('missingAudio.downloadingTitle'))}">${esc(progressLabel(job))}</span>`
        + `<button type="button" class="pi-audio-action" data-missing-audio-action="cancel" ${attr}>${esc(t('missingAudio.cancel'))}</button>`;
    }
    if (reattaching.has(id)) {
      return `<span class="pi-badge pi-badge--recovering" data-ma>${esc(t('missingAudio.reimporting'))}</span>`;
    }
    if (job && (job.status === 'failed' || job.status === 'cancelled') && kind === 'redownload') {
      const reason = job.status === 'cancelled' ? t('missingAudio.failure.cancelled') : failureText(job.category);
      // 影片下架這類「再試也不會好」的失敗不給「再試一次」，只留重新匯入（訊息本身也是這樣建議）。
      const canRetry = job.status === 'cancelled' || job.retryable !== false;
      return `<span class="pi-badge pi-badge--danger" title="${esc(reason)}">${esc(t(job.status === 'cancelled' ? 'missingAudio.badge.cancelled' : 'missingAudio.badge.failed'))}</span>`
        + (canRetry ? `<button type="button" class="pi-audio-action" data-missing-audio-action="retry" ${attr} title="${esc(reason)}">${esc(t('missingAudio.retry'))}</button>` : '')
        + `<button type="button" class="pi-audio-action" data-missing-audio-action="reimport" ${attr} title="${esc(canRetry ? t('missingAudio.reimportHint') : reason)}">${esc(t('missingAudio.reimport'))}</button>`;
    }
    if (kind === 'redownload') {
      return `<span class="pi-badge pi-badge--warning" data-ma title="${esc(t('missingAudio.badge.redownloadTitle'))}">${esc(t('missingAudio.badge.redownload'))}</span>`;
    }
    const titleKey = kind === 'reimport' ? 'missingAudio.badge.reimportTitle' : 'missingAudio.badge.noSourceTitle';
    const labelKey = kind === 'reimport' ? 'missingAudio.badge.reimport' : 'missingAudio.badge.noSource';
    return `<span class="pi-badge pi-badge--danger" title="${esc(t(titleKey))}">${esc(t(labelKey))}</span>`
      + `<button type="button" class="pi-audio-action" data-missing-audio-action="reimport" ${attr} title="${esc(t('missingAudio.reimportHint'))}">${esc(t('missingAudio.reimport'))}</button>`;
  }

  function cancelRecovery(trackId) {
    const pending = pendingPlay;
    const cancelled = queue.cancel(trackId);
    // 即使下載已來不及撤回，取消後也不要再替使用者切歌。
    if (cancelled && pending?.trackId === String(trackId) && pendingPlay === pending) pendingPlay = null;
    return cancelled;
  }

  function targetFromNode(node) {
    const id = node.dataset.missingAudioTrack;
    const fromPlaylist = (state.playlist || []).find((row) => row && String(row.id) === String(id));
    if (fromPlaylist) return fromPlaylist;
    const lib = window.MediaLibraryItems ? window.MediaLibraryItems.get(id) : null;
    return lib || { id, title: node.dataset.missingAudioTitle || '' };
  }

  // capture：要比清單列本身的「點一下載入」先處理，按鈕不可以順便觸發選歌。
  document.addEventListener('click', (event) => {
    const button = event.target.closest && event.target.closest('[data-missing-audio-action]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const target = targetFromNode(button);
    const action = button.dataset.missingAudioAction;
    if (action === 'cancel') cancelRecovery(target.id);
    else if (action === 'retry' || action === 'redownload') {
      queue.forget(target.id);
      queue.enqueue(itemFromTrack(target), { reason: 'play' });
      scheduleRender();
    } else if (action === 'reimport') pickFile(target);
  }, true);

  // 把檔案拖到遺失的那一列（播放清單或歌曲庫）＝重新匯入那一首；不是拖到別的地方的一般匯入。
  const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');
  const dropRow = (event) => event.target.closest && event.target.closest('.playlist-item.audio-missing, .lib-row.lib-audio-missing');
  let hoverRow = null;
  document.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    const row = dropRow(event);
    if (hoverRow && hoverRow !== row) { hoverRow.classList.remove('ma-drop-target'); hoverRow = null; }
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    row.classList.add('ma-drop-target');
    hoverRow = row;
  }, true);
  document.addEventListener('drop', (event) => {
    if (hoverRow) { hoverRow.classList.remove('ma-drop-target'); hoverRow = null; }
    if (!hasFiles(event)) return;
    const row = dropRow(event);
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    const files = event.dataTransfer.files;
    if (files?.length > 1) {
      toast(t('missingAudio.dropOneFile'), 'warning');
      return;
    }
    const file = files?.[0];
    const node = row.querySelector('[data-missing-audio-track]');
    let target = node ? targetFromNode(node) : null;
    if (!target && row.dataset.index) target = state.playlist[parseInt(row.dataset.index, 10)];
    if (!target && row.dataset.id) target = { id: row.dataset.id, title: row.querySelector('.lib-title')?.textContent || '' };
    if (file && target) reattach(target, file);
  }, true);

  // ─── 狀態文字（直播準備頁、歌曲庫共用，三處說法一致）───
  function statusOf(track) {
    if (!track || !track.audioMissing) return { key: 'ready', text: '' };
    const job = queue.get(track.id);
    if (job && (job.status === 'queued' || job.status === 'active')) return { key: 'working', text: progressLabel(job), tone: 'busy' };
    if (reattaching.has(String(track.id))) return { key: 'working', text: t('missingAudio.reimporting'), tone: 'busy' };
    const kind = Core.recoveryKind(track);
    if (job && job.status === 'failed' && kind === 'redownload') {
      return { key: 'failed', text: t('missingAudio.status.failed', { reason: failureText(job.category, { includeRecovery: false }) }), tone: 'warn', kind, retryable: job.retryable !== false };
    }
    return {
      key: kind,
      kind,
      tone: kind === 'redownload' ? 'warn' : 'warn',
      text: t({ redownload: 'missingAudio.status.redownload', reimport: 'missingAudio.status.reimport', 'no-source': 'missingAudio.status.noSource' }[kind] || 'missingAudio.status.reimport'),
    };
  }

  // ─── 批次（歌曲庫「音檔遺失」篩選）───
  let batch = null; // { cancelled, currentId, checkedTools }
  async function runBatch(items, { onProgress } = {}) {
    if (batch) return null;
    const list = items.filter((item) => item && (item.audioRecovery ? item.audioRecovery === 'redownload' : Core.canonicalUrl(item.url)));
    const current = { cancelled: false, currentId: null, checkedTools: false };
    batch = current;
    const batchQueue = {
      enqueue(item, options) {
        current.currentId = String(item.id);
        return queue.enqueue(item, options);
      },
    };
    try {
      const summary = await Core.runBatch(batchQueue, list.map((item) => ({ id: String(item.id), title: item.title || '', url: item.url || '', duration: item.duration || 0 })), {
        isCancelled: () => current.cancelled,
        onProgress,
      });
      return summary;
    } finally {
      batch = null;
      scheduleRender();
    }
  }
  function cancelBatch() {
    if (!batch || batch.cancelled) return;
    batch.cancelled = true;
    const current = batch.currentId && queue.get(batch.currentId);
    // 批次只取消自己排入且仍屬於批次的歌曲；手動播放或預抓共用的工作讓它繼續。
    if (current?.reason === 'batch') queue.cancel(batch.currentId);
  }

  window.MissingAudio = {
    badgeHtml,
    statusOf,
    onPlayMissing,
    onTrackLoaded,
    recover: (track, { reason = 'play' } = {}) => queue.enqueue(itemFromTrack(track), { reason }),
    cancel: cancelRecovery,
    get: (id) => queue.get(id),
    pickFile,
    reattach,
    runBatch,
    cancelBatch,
    isBatchRunning: () => !!batch,
    failureText,
    schedulePrefetch,
  };
})();
