/**
 * 直播頁／遙控頁「變調」旁的調性顯示。
 *
 * - 原調由伺服器背景分析（server/services/song-key-service.js），載入歌曲時伺服器就會排程；
 *   這裡查詢 GET /api/song-keys/:trackId，並聽 'song-key:update' 推播。
 * - 目前的調 = 原調 + 變調半音（song-key-format.js 推導），所以變調數字一變就重畫。
 *   變調數字由好幾個地方更新（滑桿、重置、遙控同步、狀態還原），這裡只看數字本身，不去攔每個入口。
 * - 判斷不確定時照實顯示（「C／Am」、「可能轉調」），分析不出來顯示「無法判定」。
 *
 * 用法：SongKeyDisplay.attach({ root, valueEl, pitchSlider, pitchReset })
 *   root    ：整個調性區塊（沒有曲目時隱藏）
 *   valueEl ：顯示變調數字的元素（textContent 像 "+2"／"0"／"-3"）
 */
(function () {
  'use strict';

  const POLL_MS = 5000;
  const POLL_LIMIT = 36; // 最多等 3 分鐘；之後只靠推播
  const SHIFT_POLL_LIMIT = 120; // 練唱旋律分析最長可執行約 10 分鐘
  const modeLabel = {
    male: 'home.songKeyShiftMale',
    female: 'home.songKeyShiftFemale',
    mine: 'home.songKeyShiftMine',
  };

  function tr(key, vars, fallback) {
    if (window.I18n && typeof window.I18n.t === 'function') {
      const text = window.I18n.t(key, vars);
      if (text && text !== key) return text;
    }
    return fallback;
  }

  function attach({ root, valueEl, pitchSlider, pitchReset, retryEl, showOriginal = true }) {
    const Format = window.SongKeyFormat;
    if (!root || !Format) return null;
    const keyEl = root.querySelector('[data-song-key="value"]');
    const noteEl = root.querySelector('[data-song-key="note"]');
    let trackId = null;
    let entryId = null;
    let pendingShift = null;
    let shiftTimer = 0;
    let shiftNote = null;
    let state = null;
    let token = 0;
    let pollTimer = 0;
    let polls = 0;
    let requested = false;
    let retry = null;
    let retryFailed = false;

    const shift = () => {
      if (!valueEl) return 0;
      const value = parseInt(String(valueEl.textContent || '').replace(/[^\d+-]/g, ''), 10);
      return Number.isFinite(value) ? Math.max(-12, Math.min(12, value)) : 0;
    };

    function render() {
      root.hidden = !trackId;
      if (!trackId) return;
      if (retryEl) {
        retryEl.hidden = !canRetryKey();
        retryEl.disabled = !!retry;
      }
      root.classList.remove('is-pending', 'is-unknown', 'is-ambiguous');
      let text = '';
      let note = '';
      const tips = [];
      const result = state && state.status === 'ready' ? state.result : null;
      if (!state || state.status === 'queued' || state.status === 'processing' || state.status === 'not_analyzed') {
        root.classList.add('is-pending');
        text = tr('home.songKeyPending', null, '分析中…');
      } else if (!result || result.confidence === 'none') {
        root.classList.add('is-unknown');
        if (state?.status === 'failed' && state.code === 'FFMPEG_MISSING') {
          text = tr('home.songKeyFfmpegMissing', null, 'FFmpeg 無法使用');
          note = tr('home.songKeyFfmpegHint', null, '請到設定 › 總覽檢查或補裝 FFmpeg');
          tips.push(note);
        } else if (state?.status === 'failed' && state.code === 'AUDIO_MISSING') {
          text = tr('home.songKeyAudioMissing', null, '音檔遺失');
          note = tr('home.songKeyAudioHint', null, '請先在歌曲庫補回原音檔');
          tips.push(note);
        } else {
          text = tr('home.songKeyUnknown', null, '無法判定');
        }
      } else {
        const current = shift();
        const described = Format.describe(result, current);
        text = described.label;
        if (described.ambiguous) {
          root.classList.add('is-ambiguous');
          tips.push(tr('home.songKeyAmbiguous', null, '大調或小調不確定'));
        }
        if (showOriginal && current !== 0) {
          const original = Format.keyName(result.tonicPc, result.mode, 0);
          note = tr('home.songKeyOriginal', { key: original }, `原調 ${original}`);
        }
        if (result.modulation) tips.push(tr('home.songKeyModulation', null, '可能有轉調'));
      }
      if (shiftNote?.appliedShift != null && shiftNote.appliedShift !== shift()) shiftNote = null;
      if (shiftNote) note = tr(shiftNote.key, shiftNote.getVars?.(), '');
      if (retryFailed && canRetryKey()) note = tr('home.songKeyRetryFailed', null, '未能重新啟動調性分析，請再試一次。');
      if (keyEl) keyEl.textContent = text;
      if (noteEl) { noteEl.textContent = note; noteEl.hidden = !note; }
      if (tips.length) root.title = tips.join('、'); else root.removeAttribute('title');
    }

    function showShiftNote(key, getVars, appliedShift) {
      shiftNote = { key, getVars, appliedShift };
      render();
    }

    function clearShift() {
      clearTimeout(shiftTimer);
      pendingShift?.controller.abort();
      pendingShift = null;
      shiftNote = null;
    }

    function showPracticeDeficit({ songs, seconds }) {
      const key = songs && seconds ? 'home.songKeyShiftNeedBoth'
        : songs ? 'home.songKeyShiftNeedSongs' : 'home.songKeyShiftNeedTime';
      showShiftNote(key, () => ({
        songs,
        time: seconds >= 60 ? tr('home.songKeyShiftMinutes', { count: Math.round(seconds / 60) }, '')
          : tr('home.songKeyShiftSeconds', { count: seconds }, ''),
      }));
    }

    const canShift = () => Boolean(pitchSlider && trackId && !root.closest('[inert]') && !window.PlayerMode?.isActive());

    async function requestShift(request, start) {
      if (pendingShift !== request || !canShift()) return;
      try {
        const url = '/api/song-keys/' + encodeURIComponent(request.trackId) + '/shift-suggestions?only=' + encodeURIComponent(request.mode);
        const options = { cache: 'no-store', signal: request.controller.signal };
        if (start) Object.assign(options, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: request.mode }),
        });
        const response = await PinAuth.fetchWithPin(url, options);
        if (!response.ok) throw new Error('SHIFT_REQUEST_FAILED');
        const suggestion = (await response.json())[request.mode];
        if (pendingShift !== request || !canShift()) return;

        if (suggestion?.status === 'analyzing' && request.polls < SHIFT_POLL_LIMIT) {
          showShiftNote('home.songKeyShiftAnalyzing');
          request.polls += 1;
          shiftTimer = setTimeout(() => requestShift(request, false), POLL_MS);
          return;
        }

        pendingShift = null;
        if (suggestion?.needMore) {
          showPracticeDeficit(suggestion.needMore);
        } else if (suggestion?.status === 'needs_separation') {
          showShiftNote('home.songKeyShiftSeparation');
        } else if (suggestion?.status === 'analyzing') {
          showShiftNote('home.songKeyShiftWait');
        } else if (suggestion?.status === 'ready' && Number.isInteger(suggestion.shift) && Math.abs(suggestion.shift) <= 6) {
          if (typeof SocketClient === 'undefined' || !SocketClient.connected()) {
            showShiftNote('home.songKeyShiftApplyFailed');
            return;
          }
          // 重用變調滑桿的處理，讓本地播放與既有的 pitch:change 一起更新。
          pitchSlider.value = String(suggestion.shift);
          pitchSlider.dispatchEvent(new Event('input', { bubbles: true }));
          if (suggestion.shift === 0) {
            showShiftNote('home.songKeyShiftOriginal', null, 0);
          } else {
            const sign = suggestion.shift < 0 ? '−' : '+';
            showShiftNote('home.songKeyShiftApplied', () => ({
              mode: tr(modeLabel[request.mode], null, ''), shift: sign + Math.abs(suggestion.shift),
            }), suggestion.shift);
          }
        } else {
          showShiftNote('home.songKeyShiftUnavailable');
        }
      } catch (_) {
        if (pendingShift !== request) return;
        pendingShift = null;
        showShiftNote('home.songKeyShiftApplyFailed');
      }
    }

    function chooseShift(mode) {
      if (!canShift() || !Object.hasOwn(modeLabel, mode)) return;
      clearShift();
      render();
      const request = { trackId, mode, polls: 0, controller: new AbortController() };
      pendingShift = request;
      requestShift(request, true);
    }

    function schedulePoll() {
      clearTimeout(pollTimer);
      const pending = !state || ['queued', 'processing', 'not_analyzed'].includes(state.status);
      if (!trackId || !pending || polls >= POLL_LIMIT) return;
      polls += 1;
      const myToken = token;
      pollTimer = setTimeout(() => fetchState(myToken), POLL_MS);
    }

    async function fetchState(myToken) {
      const id = trackId;
      if (!id || myToken !== token) return;
      try {
        const res = await fetch('/api/song-keys/' + encodeURIComponent(id), {
          headers: typeof AccessAuth !== 'undefined' ? AccessAuth.headers() : {},
          cache: 'no-store',
        });
        let body = await res.json().catch(() => null);
        if (myToken !== token) return;
        // 程式重開後面板只在本地載入歌曲、不會通知伺服器，伺服器就不會自己排分析：由這裡請求一次。
        // 背景動作不跳 PIN 視窗；被擋就維持現狀，等下一次切歌。
        if (body && body.status === 'not_analyzed' && !requested) {
          requested = true;
          const post = await fetch('/api/song-keys/' + encodeURIComponent(id) + '/analyze', {
            method: 'POST',
            headers: typeof AccessAuth !== 'undefined' ? AccessAuth.headers() : {},
            cache: 'no-store',
          }).catch(() => null);
          const posted = post && post.ok ? await post.json().catch(() => null) : null;
          if (myToken !== token) return;
          if (posted && typeof posted.status === 'string') body = posted;
        }
        state = body && typeof body.status === 'string' ? body : { status: 'failed' };
      } catch (_) {
        if (myToken !== token) return;
        // 連不上就保持「分析中」，稍後重查
      }
      render();
      schedulePoll();
    }

    function canRetryKey() {
      return !!retryEl && state?.status === 'failed' && state.code === 'FFMPEG_MISSING';
    }

    retryEl?.addEventListener('click', async () => {
      if (!canRetryKey() || !trackId || retry || typeof PinAuth === 'undefined'
        || root.closest('[inert]') || window.PlayerMode?.isActive?.()) return;
      const request = { token: ++token, controller: new AbortController() };
      retry = request;
      retryFailed = false;
      clearTimeout(pollTimer);
      polls = 0;
      render();
      try {
        const res = await PinAuth.fetchWithPin('/api/song-keys/' + encodeURIComponent(trackId) + '/analyze', {
          method: 'POST',
          cache: 'no-store',
          signal: AbortSignal.any([request.controller.signal, AbortSignal.timeout(8000)]),
        });
        const result = await res.json().catch(() => null);
        if (request.token !== token) return;
        if (!['queued', 'processing', 'ready', 'failed'].includes(result?.status)) { retryFailed = true; return; }
        requested = true;
        state = result;
        schedulePoll();
      } catch (_) {
        if (request.token === token) retryFailed = true;
      } finally {
        if (retry === request) { retry = null; render(); }
      }
    });

    function setTrack(id, itemId, reloaded = false) {
      const next = id != null && id !== '' ? String(id) : null;
      const nextEntry = itemId != null && itemId !== '' ? String(itemId) : null;
      const songChanged = next !== trackId;
      if (!songChanged && nextEntry === entryId && !reloaded) return;
      entryId = nextEntry;
      clearShift();
      if (!songChanged) { render(); return; }
      token += 1;
      retry?.controller.abort();
      retry = null;
      retryFailed = false;
      trackId = next;
      state = null;
      polls = 0;
      requested = false;
      clearTimeout(pollTimer);
      render();
      if (trackId) fetchState(token);
    }

    if (pitchSlider) {
      root.querySelectorAll('[data-song-key-shift]').forEach((button) => {
        button.addEventListener('click', () => chooseShift(button.dataset.songKeyShift));
      });
      const onManualShift = () => { clearShift(); render(); };
      pitchSlider.addEventListener('input', onManualShift);
      pitchReset?.addEventListener('click', onManualShift);
    }
    if (typeof SocketClient !== 'undefined' && SocketClient.on) {
      SocketClient.on('player:mode', (update) => {
        if (update?.mode === 'player') { clearShift(); render(); }
      });
      SocketClient.on('song-key:update', (update) => {
        if (!update || update.trackId !== trackId) return;
        // 已完成的推播比先前送出的查詢新，舊回覆不能把畫面倒回等待或失敗。
        if (update.status === 'ready' || (retry && update.status === 'failed')) token += 1;
        state = { status: update.status, result: update.result || null, code: update.code };
        clearTimeout(pollTimer);
        render();
      });
    }
    if (valueEl && typeof MutationObserver === 'function') {
      new MutationObserver(render).observe(valueEl, { childList: true, characterData: true, subtree: true });
    }
    window.addEventListener('i18n:change', render);
    render();
    return { setTrack, render };
  }

  window.SongKeyDisplay = { attach };

  // 直播頁：跟著面板本地載入／收掉的歌曲走（track:loaded 每次載入都會發，含程式重開後的還原）。
  const liveRoot = document.getElementById('song-key');
  if (liveRoot) {
    const live = attach({
      root: liveRoot, valueEl: document.getElementById('pitch-value'),
      retryEl: document.getElementById('song-key-retry'),
      pitchSlider: document.getElementById('pitch-slider'), pitchReset: document.getElementById('pitch-reset'),
    });
    if (live) {
      window.addEventListener('track:loaded', (event) => {
        const track = event && event.detail && event.detail.track;
        live.setTrack(track?.id, track?.entryId, true);
      });
      window.addEventListener('track:unloaded', () => live.setTrack(null));
      // 清空清單、移除最後一列可能沒有 track:unloaded。只結束已卸載歌曲的調性查詢與建議，
      // 不碰變調滑桿，也不讓遲到的空清單通知取消下一首。
      if (typeof SocketClient !== 'undefined' && SocketClient.on) {
        const clearIfEmpty = (rows) => {
          if (!Array.isArray(rows) || rows.length) return;
          // 本檔先於 app.js 註冊；重連可能只收到一份 state:sync，等它同步完再判斷。
          queueMicrotask(() => {
            const state = window.AppShared?.state;
            if (state?.currentTrackIndex === -1 && state.playlist?.length === 0) live.setTrack(null);
          });
        };
        SocketClient.on('playlist:update', clearIfEmpty);
        SocketClient.on('state:sync', (data) => {
          if (data?.currentTrack === null) clearIfEmpty(data.playlist);
        });
      }
    }
  }

  // 手機遙控頁：controller.js 在換歌與狀態同步時發 song-key:track。
  const ctrlRoot = document.getElementById('ctrl-song-key');
  if (ctrlRoot) {
    const ctrl = attach({
      root: ctrlRoot, valueEl: document.getElementById('ctrl-pitch-value'),
      pitchSlider: document.getElementById('ctrl-pitch-slider'), pitchReset: document.getElementById('ctrl-pitch-reset'),
    });
    if (ctrl) {
      window.addEventListener('song-key:track', (event) => {
        ctrl.setTrack(event.detail?.id, event.detail?.entryId, event.detail?.reloaded);
      });
    }
  }
})();
