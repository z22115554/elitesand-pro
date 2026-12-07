/**
 * 直播頁／遙控頁「變調」旁的調性顯示。
 *
 * - 原調由伺服器背景分析（server/services/song-key-service.js），載入歌曲時伺服器就會排程；
 *   這裡只查詢 GET /api/song-keys/:trackId，並聽 'song-key:update' 推播。
 * - 目前的調 = 原調 + 變調半音（song-key-format.js 推導），所以變調數字一變就重畫。
 *   變調數字由好幾個地方更新（滑桿、重置、遙控同步、狀態還原），這裡只看數字本身，不去攔每個入口。
 * - 判斷不確定時照實顯示（「C／Am」、「可能轉調」），分析不出來顯示「無法判定」。
 *
 * 用法：SongKeyDisplay.attach({ root, valueEl, getTrackId?, onTrackChange? })
 *   root    ：整個調性區塊（沒有曲目時隱藏）
 *   valueEl ：顯示變調數字的元素（textContent 像 "+2"／"0"／"-3"）
 */
(function () {
  'use strict';

  const POLL_MS = 5000;
  const POLL_LIMIT = 36; // 最多等 3 分鐘；之後只靠推播

  function tr(key, vars, fallback) {
    if (window.I18n && typeof window.I18n.t === 'function') {
      const text = window.I18n.t(key, vars);
      if (text && text !== key) return text;
    }
    return fallback;
  }

  function attach({ root, valueEl, showOriginal = true }) {
    const Format = window.SongKeyFormat;
    if (!root || !Format) return null;
    const keyEl = root.querySelector('[data-song-key="value"]');
    const noteEl = root.querySelector('[data-song-key="note"]');
    let trackId = null;
    let state = null;
    let token = 0;
    let pollTimer = 0;
    let polls = 0;
    let requested = false;

    const shift = () => {
      if (!valueEl) return 0;
      const value = parseInt(String(valueEl.textContent || '').replace(/[^\d+-]/g, ''), 10);
      return Number.isFinite(value) ? Math.max(-12, Math.min(12, value)) : 0;
    };

    function render() {
      root.hidden = !trackId;
      if (!trackId) return;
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
        text = tr('home.songKeyUnknown', null, '無法判定');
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
      if (keyEl) keyEl.textContent = text;
      if (noteEl) { noteEl.textContent = note; noteEl.hidden = !note; }
      if (tips.length) root.title = tips.join('、'); else root.removeAttribute('title');
    }

    function schedulePoll() {
      clearTimeout(pollTimer);
      const pending = !state || ['queued', 'processing', 'not_analyzed'].includes(state.status);
      if (!trackId || !pending || polls >= POLL_LIMIT) return;
      polls += 1;
      pollTimer = setTimeout(() => fetchState(token), POLL_MS);
    }

    async function fetchState(myToken) {
      const id = trackId;
      if (!id) return;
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

    function setTrack(id) {
      const next = typeof id === 'string' && id ? id : (id != null && id !== '' ? String(id) : null);
      if (next === trackId) return;
      token += 1;
      trackId = next;
      state = null;
      polls = 0;
      requested = false;
      clearTimeout(pollTimer);
      render();
      if (trackId) fetchState(token);
    }

    if (typeof SocketClient !== 'undefined' && SocketClient.on) {
      SocketClient.on('song-key:update', (update) => {
        if (!update || update.trackId !== trackId) return;
        state = { status: update.status, result: update.result || null };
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
    const live = attach({ root: liveRoot, valueEl: document.getElementById('pitch-value') });
    if (live) {
      window.addEventListener('track:loaded', (event) => {
        const track = event && event.detail && event.detail.track;
        live.setTrack(track && track.id);
      });
      window.addEventListener('track:unloaded', () => live.setTrack(null));
    }
  }

  // 手機遙控頁：controller.js 在換歌與狀態同步時發 song-key:track。
  const ctrlRoot = document.getElementById('ctrl-song-key');
  if (ctrlRoot) {
    const ctrl = attach({ root: ctrlRoot, valueEl: document.getElementById('ctrl-pitch-value') });
    if (ctrl) {
      window.addEventListener('song-key:track', (event) => ctrl.setTrack(event && event.detail && event.detail.id));
    }
  }
})();
