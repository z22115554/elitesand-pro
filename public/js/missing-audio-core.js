/**
 * 音檔遺失補回：不碰 DOM 的純邏輯（面板 missing-audio-recovery.js 與 node 測試共用）。
 *
 * - recoveryKind()：這首遺失的歌能怎麼補回（伺服器 audioStatus 已給 audioRecovery，舊客戶端資料再推一次）。
 * - classifyFailure()：把 /api/youtube 的錯誤（code＋技術細節）分成使用者能處理的幾類。
 * - nextPlayableIndex()／prefetchTargets()：直播中自動接歌與預抓要看的位置。
 * - createRecoveryQueue()：一次只補一首的佇列（播放要求插到最前面、預抓與批次排後面），可取消。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MissingAudioCore = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const YOUTUBE_ID = /(?:[?&]v=|youtu\.be\/|\/(?:shorts|live|embed|v)\/)([A-Za-z0-9_-]{6,18})/;

  function videoIdFromUrl(url) {
    const match = typeof url === 'string' ? url.match(YOUTUBE_ID) : null;
    return match ? match[1] : '';
  }

  /** 重新下載一律用乾淨的單支影片網址（不帶 list=／t= 這類參數，避免被當成播放清單）。 */
  function canonicalUrl(url) {
    const id = videoIdFromUrl(url);
    return id ? `https://www.youtube.com/watch?v=${id}` : '';
  }

  function recoveryKind(track) {
    if (!track || !track.audioMissing) return 'none';
    if (track.audioRecovery === 'redownload' || track.audioRecovery === 'reimport' || track.audioRecovery === 'no-source') {
      // 伺服器說可以重新下載、但清單這份剛好沒帶網址（理論上不會），就當成沒有來源。
      if (track.audioRecovery === 'redownload' && !canonicalUrl(track.url)) return track.id ? 'redownload' : 'no-source';
      return track.audioRecovery;
    }
    if (canonicalUrl(track.url)) return 'redownload';
    return track.source === 'youtube' ? 'no-source' : 'reimport';
  }

  const FAILURE_PATTERNS = [
    ['cancelled', /IMPORT_CANCELLED|IMPORT_SKIPPED_BY_USER/],
    ['unavailable', /VIDEO_UNAVAILABLE|REGION_RESTRICTED|YOUTUBE_MUSIC_PREMIUM|video unavailable|private video|has been removed|not available in your (?:country|region)|geo.?restrict|account (?:associated|terminated)|copyright/i],
    ['auth', /YOUTUBE_AUTH_REQUIRED|sign in to confirm your age|members[- ]?only/i],
    ['rate-limited', /YOUTUBE_RATE_LIMITED|\b429\b|too many requests/i],
    ['disk-full', /DISK_FULL|ENOSPC|no space left/i],
    ['tools-missing', /FFMPEG_MISSING|AUDIO_TOOLS_MISSING|找不到 ffmpeg|yt-?dlp.*(?:not found|ENOENT|找不到)|ENOENT.*yt-?dlp|audioSetup/i],
    ['offline', /NETWORK_OFFLINE|getaddrinfo|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|network is unreachable|failed to resolve|temporary failure in name resolution|name or service not known/i],
    ['timeout', /\b(?:ETIMEDOUT|timeout|timed\s*out)\b/i],
    ['offline', /unable to download (?:webpage|api page)|Failed to fetch|NetworkError/i],
    ['ytdlp-outdated', /YTDLP_OUTDATED|nsig|signature (?:extraction|function)|unable to extract|player response|requested format is not available|no video formats|po token|sabr|HTTP Error 403|\b403\b|update yt-?dlp|please (?:report|update)/i],
  ];

  /**
   * @param {{ code?: string, message?: string, details?: string, online?: boolean }} error
   * @returns {'cancelled'|'unavailable'|'auth'|'rate-limited'|'disk-full'|'tools-missing'|'offline'|'timeout'|'source-timeout'|'source-disconnected'|'source-failed'|'target-changed'|'shared-repair-ended'|'ytdlp-missing'|'ytdlp-unusable'|'ytdlp-outdated'|'other'}
   */
  function classifyFailure(error) {
    if (!error) return 'other';
    if (error.online === false) return 'offline';
    const code = String(error.code || '');
    if (code === 'IMPORT_CANCELLED') return 'cancelled';
    if (code === 'IMPORT_TIMEOUT') return 'timeout';
    if (code === 'NETWORK_OFFLINE' || code === 'YOUTUBE_UNREACHABLE') return 'offline';
    if (code === 'AUDIO_SOURCE_LOOKUP_TIMEOUT') return 'source-timeout';
    if (code === 'AUDIO_SOURCE_LOOKUP_DISCONNECTED') return 'source-disconnected';
    if (code === 'AUDIO_SOURCE_LOOKUP_FAILED') return 'source-failed';
    if (code === 'RESTORE_TARGET_CHANGED') return 'target-changed';
    if (code === 'SHARED_AUDIO_REPAIR_ENDED') return 'shared-repair-ended';
    if (code === 'YTDLP_MISSING') return 'ytdlp-missing';
    if (code === 'YTDLP_UNUSABLE') return 'ytdlp-unusable';
    const text = [code, error.message, error.details].filter(Boolean).join(' \n ');
    for (const [category, pattern] of FAILURE_PATTERNS) {
      if (pattern.test(text)) return category;
    }
    return 'other';
  }

  /** 這類失敗再試一次有沒有機會成功（影片下架就沒有；網路、工具、更新後可以）。 */
  function isRetryable(category) {
    return !['unavailable'].includes(category);
  }

  function isMissing(track) {
    return !!(track && track.audioMissing);
  }

  /** 從 fromIndex 往後找第一首音檔在的歌（不繞回開頭）；找不到回 -1。 */
  function nextPlayableIndex(playlist, fromIndex) {
    const list = Array.isArray(playlist) ? playlist : [];
    for (let i = Math.max(0, Number(fromIndex) || 0); i < list.length; i++) {
      if (list[i] && !isMissing(list[i])) return i;
    }
    return -1;
  }

  /** 接下來要播的 count 首裡，音檔遺失但可以自動重新下載的那些（依播放順序）。 */
  function prefetchTargets(playlist, baseIndex, count = 2) {
    const list = Array.isArray(playlist) ? playlist : [];
    const out = [];
    const start = Number.isInteger(baseIndex) ? baseIndex + 1 : 0;
    for (let i = Math.max(0, start); i < list.length && i < start + count; i++) {
      const track = list[i];
      if (track && recoveryKind(track) === 'redownload') out.push({ index: i, track });
    }
    return out;
  }

  function formatDuration(seconds) {
    const value = Math.max(0, Math.round(Number(seconds) || 0));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  }

  const PRIORITY = { play: 0, prefetch: 1, batch: 2 };

  /**
   * 一次只補一首的佇列。runJob(item, { signal, progress }) 回傳 Promise（成功 resolve 結果）。
   * 狀態：queued → active → (done | failed | cancelled)。done 的項目會從狀態表移除（音檔已經在了）。
   */
  function createRecoveryQueue({ runJob, onChange = () => {}, now = () => Date.now() } = {}) {
    if (typeof runJob !== 'function') throw new Error('runJob is required');
    const states = new Map(); // id -> state
    const waiting = [];       // queued states
    let active = null;
    let seq = 0;

    function emit(state) {
      try { onChange(state ? { ...state } : null, snapshot()); } catch (_) { /* UI 錯誤不影響佇列 */ }
    }

    function snapshot() {
      return Array.from(states.values()).map((state) => ({ ...state }));
    }

    function sortWaiting() {
      waiting.sort((a, b) => (PRIORITY[a.reason] - PRIORITY[b.reason]) || (a.seq - b.seq));
    }

    function settle(state, patch) {
      Object.assign(state, patch, { updatedAt: now() });
      if (state.status === 'done') states.delete(state.id);
      emit(state);
      const callbacks = state.callbacks.splice(0);
      for (const cb of callbacks) cb(state);
    }

    function pump() {
      if (active || !waiting.length) return;
      sortWaiting();
      const state = waiting.shift();
      active = state;
      state.controller = typeof AbortController === 'function' ? new AbortController() : { signal: { aborted: false }, abort() { this.signal.aborted = true; } };
      Object.assign(state, { status: 'active', percent: 0, updatedAt: now() });
      emit(state);
      let finished = false;
      const progress = (percent, stage) => {
        if (finished || active !== state) return;
        if (Number.isFinite(percent)) state.percent = Math.max(0, Math.min(100, Math.round(percent)));
        if (stage) state.stage = stage;
        state.updatedAt = now();
        emit(state);
      };
      Promise.resolve()
        .then(() => runJob(state.item, { signal: state.controller.signal, progress, reason: state.reason }))
        .then((result) => {
          finished = true;
          settle(state, { status: 'done', percent: 100, result });
        }, (error) => {
          finished = true;
          const category = state.controller.signal.aborted ? 'cancelled' : classifyFailure(error);
          settle(state, {
            status: category === 'cancelled' ? 'cancelled' : 'failed',
            category,
            error: error && error.message ? error.message : String(error || ''),
            retryable: isRetryable(category),
          });
        })
        .finally(() => {
          if (active === state) active = null;
          pump();
        });
    }

    /**
     * 排進佇列。同一首已經在排或在跑就沿用（播放要求會把它提到最前面）。
     * @returns {Promise<object>} 結束時的狀態（status=done/failed/cancelled）
     */
    function enqueue(item, { reason = 'play' } = {}) {
      const id = String(item && item.id || '');
      if (!id) return Promise.reject(new Error('missing id'));
      let state = states.get(id);
      if (state && (state.status === 'queued' || state.status === 'active')) {
        if (PRIORITY[reason] < PRIORITY[state.reason]) { state.reason = reason; sortWaiting(); emit(state); }
        state.item = { ...state.item, ...item };
      } else {
        state = { id, item, reason, status: 'queued', percent: 0, stage: '', seq: ++seq, callbacks: [], updatedAt: now() };
        states.set(id, state);
        waiting.push(state);
        emit(state);
      }
      const promise = new Promise((resolve) => state.callbacks.push((final) => resolve({ ...final })));
      pump();
      return promise;
    }

    function cancel(id) {
      const state = states.get(String(id));
      if (!state) return false;
      if (state.status === 'queued') {
        const index = waiting.indexOf(state);
        if (index >= 0) waiting.splice(index, 1);
        settle(state, { status: 'cancelled', category: 'cancelled', error: '', retryable: true });
        return true;
      }
      if (state.status === 'active') {
        try { state.controller.abort(); } catch (_) { /* ignore */ }
        return true;
      }
      return false;
    }

    function get(id) {
      const state = states.get(String(id));
      return state ? { ...state } : null;
    }

    /** 失敗／取消的狀態留著給 UI 顯示原因；重試或音檔已恢復時清掉。 */
    function forget(id) {
      const state = states.get(String(id));
      if (!state || state.status === 'queued' || state.status === 'active') return false;
      states.delete(String(id));
      emit(null);
      return true;
    }

    function isBusy(id) {
      const state = states.get(String(id));
      return !!state && (state.status === 'queued' || state.status === 'active');
    }

    return { enqueue, cancel, get, forget, isBusy, snapshot, get activeId() { return active ? active.id : null; } };
  }

  /**
   * 批次補回：逐首 enqueue（reason=batch），等每一首結束才送下一首，讓使用者的一般匯入
   * 與播放要求可以插隊。onProgress({ done, total, ok, failed }) 每結束一首呼叫一次。
   */
  async function runBatch(queue, items, { onProgress = () => {}, isCancelled = () => false } = {}) {
    const list = (Array.isArray(items) ? items : []).filter((item) => item && item.id);
    const summary = { total: list.length, done: 0, ok: 0, failed: [], cancelled: 0 };
    for (const item of list) {
      if (isCancelled()) { summary.cancelled += list.length - summary.done; break; }
      const final = await queue.enqueue(item, { reason: 'batch' });
      summary.done += 1;
      if (final.status === 'done') summary.ok += 1;
      else if (final.status === 'cancelled') summary.cancelled += 1;
      else summary.failed.push({ id: item.id, title: item.title || '', category: final.category || 'other', error: final.error || '' });
      try { onProgress({ ...summary, failed: summary.failed.slice() }); } catch (_) { /* ignore */ }
    }
    return summary;
  }

  return {
    videoIdFromUrl,
    canonicalUrl,
    recoveryKind,
    classifyFailure,
    isRetryable,
    nextPlayableIndex,
    prefetchTargets,
    formatDuration,
    createRecoveryQueue,
    runBatch,
  };
}));
