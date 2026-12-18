/**
 * 預覽底下換成 OBS 的即時畫面（2026-12-01 使用者：一邊在聲嶼對位置、一邊還要看 OBS，很不直觀）
 *
 * 面板已經連上 OBS（obs-websocket.js）時，每隔約半秒向 OBS 要一張「目前直播場景」的截圖
 * （obs-websocket v5 GetSourceScreenshot），再依我們自己那個瀏覽器來源在場景裡的位置與大小
 * （GetSceneItemTransform）裁出同一塊，鋪在預覽 iframe 底下。預覽是透明的，所以看到的就是
 * 「歌詞／歌單疊在真正的直播畫面上」，可以直接看會不會擋到臉、字幕。
 *
 * 成本控制（基準負載是 OBS 推流＋VTube Studio）：
 * - 只在預覽看得到、分頁在前景、OBS 已連線、使用者沒關掉時才抓；一次只有一個請求在路上。
 * - 截圖寬度只要跟預覽一樣大（上限 1280），JPEG 品質 60。
 * 已知限制：正在播歌時 OBS 畫面裡本來就有歌詞，會跟預覽疊成兩層；排版時用示範歌詞就不會（示範只在預覽）。
 */
(function () {
  'use strict';
  if (typeof window.ObsWs === 'undefined' && typeof ObsWs === 'undefined') return;
  const obs = window.ObsWs || ObsWs;
  const T = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);

  const STORE_KEY = 'elitesand:obs-live-backdrop';
  const SHOT_INTERVAL_MS = 500;
  const RECT_INTERVAL_MS = 3000;
  const MAX_SHOT_WIDTH = 1280;
  // 每個預覽對應 OBS 裡哪個來源：先找面板一鍵建立的固定名稱，找不到再看瀏覽器來源的網址
  const TARGETS = [
    { sel: '.obs-preview-wrap', name: obs.DISPLAY_SOURCE, path: '/display', launcher: 'lyrics' },
    { sel: '.setlist-preview-wrap', name: obs.SETLIST_SOURCE, path: '/setlist', launcher: 'setlist' },
    { sel: '.pc-layout-canvas', name: 'Elitesand 練唱', path: '/practice-overlay' },
  ];

  let enabled = true;
  try { enabled = localStorage.getItem(STORE_KEY) !== 'off'; } catch (_) { enabled = true; }

  const state = {
    busy: false,
    timer: 0,
    canvas: { w: 1920, h: 1080 },
    scene: '',
    rects: new Map(),   // path -> { x, y, w, h } | null（場景裡找不到）
    rectsAt: 0,
    format: null,
    retryFormat: null,
  };

  function wraps() {
    return TARGETS.flatMap((target) => Array.from(document.querySelectorAll(target.sel)).map((wrap) => ({ wrap, target })));
  }
  function visible(wrap) {
    if (!wrap.isConnected || !wrap.offsetParent) return false;
    const r = wrap.getBoundingClientRect();
    return r.width > 40 && r.height > 20 && r.bottom > 0 && r.top < window.innerHeight;
  }

  // ── 開關：每個預覽右上角一顆，只有連上 OBS 時出現；全部一起切換並記住 ──
  function ensureControls() {
    wraps().forEach(({ wrap }) => {
      if (wrap.querySelector('.obs-live-toggle')) return;
      const backdrop = document.createElement('div');
      backdrop.className = 'obs-live-backdrop';
      backdrop.setAttribute('aria-hidden', 'true');
      wrap.prepend(backdrop);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'obs-live-toggle';
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        enabled = !enabled;
        try { localStorage.setItem(STORE_KEY, enabled ? 'on' : 'off'); } catch (_) { /* 記不住就算了 */ }
        render();
        schedule(0);
      });
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'obs-live-note';
      note.hidden = true;
      wrap.appendChild(note);
    });
    render();
  }

  function render() {
    const on = obs.isConnected();
    wraps().forEach(({ wrap }) => {
      const btn = wrap.querySelector('.obs-live-toggle');
      if (!btn) return;
      btn.hidden = !on;
      btn.textContent = T('obsLive.toggle');
      btn.title = T(enabled ? 'obsLive.hideTitle' : 'obsLive.showTitle');
      btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      const active = on && enabled;
      wrap.classList.toggle('has-obs-live', active && wrap.classList.contains('obs-live-ready'));
      if (!active) {
        wrap.classList.remove('has-obs-live', 'obs-live-ready');
        const note = wrap.querySelector('.obs-live-note');
        if (note) note.hidden = true;
      }
    });
  }

  // ── 我們的來源在 OBS 場景裡的位置（畫布座標），找不到回 null ──
  function itemRect(transform) {
    const t = transform || {};
    const bounded = t.boundsType && t.boundsType !== 'OBS_BOUNDS_NONE';
    const w = bounded ? Number(t.boundsWidth) : Number(t.width);
    const h = bounded ? Number(t.boundsHeight) : Number(t.height);
    if (!(w > 0 && h > 0)) return null;
    // 旋轉過的來源沒辦法用矩形裁，就當作找不到（改顯示整個畫面）
    if (Math.abs(Number(t.rotation) || 0) > 0.5) return null;
    const align = Number.isFinite(Number(t.alignment)) ? Number(t.alignment) : 5;
    let x = Number(t.positionX) || 0;
    let y = Number(t.positionY) || 0;
    // obs 的對齊旗標：1 左、2 右、4 上、8 下；左右都沒有＝水平置中，上下都沒有＝垂直置中
    if (align & 2) x -= w; else if (!(align & 1)) x -= w / 2;
    if (align & 8) y -= h; else if (!(align & 4)) y -= h / 2;
    // sourceWidth／sourceHeight＝瀏覽器來源自己的寬高（網頁是照這個尺寸排版的，OBS 再縮放到 w×h）
    return { x, y, w, h, sourceW: Number(t.sourceWidth) || w, sourceH: Number(t.sourceHeight) || h };
  }

  function matchesTarget(settings, target) {
    if (settings?.is_local_file === true) {
      const expected = target.launcher ? window.ObsLauncherUrls?.localFile?.(target.launcher) : undefined;
      const actual = settings.local_file;
      if (typeof expected !== 'string' || !expected || typeof actual !== 'string') return false;
      // 本機檔案可能用 Windows 的另一種斜線。只認啟動器的完整路徑，不憑檔名猜。
      if (/^(?:[A-Z]:[\\/]|\\\\)/i.test(expected)) {
        const windowsPath = (file) => file.replace(/\\/g, '/').replace(/^[a-z]:/i, drive => drive.toUpperCase());
        return windowsPath(actual) === windowsPath(expected);
      }
      return actual === expected;
    }
    try {
      const url = new URL(settings?.url || '', location.href);
      if (url.pathname !== target.path) return false;
      // /display?layer=back 只畫角色後方的裝飾；不應用它的位置去對齊前景歌詞。
      if (target.path === '/display' && url.searchParams.get('layer') === 'back') return false;
      return true;
    } catch (_) { return false; }
  }

  function isBackLyricsSource(settings) {
    if (!settings || settings.is_local_file === true) return false;
    try {
      const url = new URL(String(settings.url || ''), location.href);
      return url.pathname === '/display' && url.searchParams.get('layer') === 'back';
    } catch (_) { return false; }
  }

  async function refreshRects() {
    const scene = await obs.request('GetCurrentProgramScene');
    state.scene = scene.currentProgramSceneName || scene.sceneName || '';
    const video = await obs.request('GetVideoSettings');
    state.canvas = { w: video.baseWidth || 1920, h: video.baseHeight || 1080 };
    const list = await obs.request('GetSceneItemList', { sceneName: state.scene });
    const items = (list.sceneItems || []).filter((item) => item.sceneItemEnabled !== false);
    const browserItems = items.filter((item) => item.inputKind === 'browser_source');
    const settingsOf = new Map();
    const backLyrics = new Set();
    for (const item of browserItems) {
      try {
        const settings = await obs.request('GetInputSettings', { inputName: item.sourceName });
        const input = settings.inputSettings || null;
        settingsOf.set(item.sourceName, input);
        if (isBackLyricsSource(input)) backLyrics.add(item.sourceName);
      } catch (_) { settingsOf.set(item.sourceName, null); }
    }
    for (const target of TARGETS) {
      const candidates = target.path === '/display'
        ? browserItems.filter((item) => !backLyrics.has(item.sourceName))
        : browserItems;
      const byName = candidates.find((item) => item.sourceName === target.name);
      const item = byName || candidates.find((item) => matchesTarget(settingsOf.get(item.sourceName), target));
      let rect = null;
      if (item) {
        try {
          const res = await obs.request('GetSceneItemTransform', { sceneName: state.scene, sceneItemId: item.sceneItemId });
          rect = itemRect(res.sceneItemTransform);
        } catch (_) { rect = null; }
      }
      state.rects.set(target.path, rect);
    }
    state.rectsAt = Date.now();
    // 歌單預覽多一個「跟 OBS 一樣」的尺寸（app-setlist-panel.js）
    const setlistRect = state.rects.get('/setlist');
    window.SetlistPreviewSize?.setObs(setlistRect && enabled ? { w: setlistRect.sourceW, h: setlistRect.sourceH } : null);
  }

  async function shoot(width) {
    const ask = (format) => obs.request('GetSourceScreenshot', {
      sourceName: state.scene,
      imageFormat: format,
      imageWidth: Math.max(8, Math.min(4096, Math.round(width))),
      imageCompressionQuality: 60,
    });
    // 兩種格式都失敗可能只是場景被移除。恢復前每輪只試一種，避免一直打兩次。
    const retry = state.retryFormat;
    const format = retry || state.format || 'jpg';
    if (retry) state.retryFormat = format === 'jpg' ? 'png' : 'jpg';
    try {
      const image = (await ask(format)).imageData;
      if (image) {
        if (format === 'jpg') state.format = 'jpg';
        state.retryFormat = null;
      }
      return image;
    } catch (e) {
      if (retry || state.format === 'png') throw e;
      // 曾拿過 JPG 就先重試 JPG；尚未確認支援時，維持下一輪先試 PNG。
      state.retryFormat = state.format || 'png';
      const image = (await ask('png')).imageData;
      if (image) {
        state.format = 'png'; // 有些 OBS 建置不支援 jpg
        state.retryFormat = null;
      }
      return image;
    }
  }

  function paint(wrap, target, imageData) {
    const backdrop = wrap.querySelector('.obs-live-backdrop');
    const note = wrap.querySelector('.obs-live-note');
    if (!backdrop) return;
    const rect = state.rects.get(target.path);
    const { w: cw, h: ch } = state.canvas;
    // 與畫布同寬／高的軸沒有 background-position 的百分比餘量，改平移底圖本身。
    const tx = rect && rect.w === cw ? -rect.x / cw * 100 : 0;
    const ty = rect && rect.h === ch ? -rect.y / ch * 100 : 0;
    backdrop.style.transform = tx || ty ? `translate(${tx}%, ${ty}%)` : '';
    backdrop.style.backgroundImage = `url("${imageData}")`;
    if (rect) {
      // 把整張截圖放大到「我們的來源剛好填滿預覽」，再移到來源的位置
      const sx = (cw / rect.w) * 100;
      const sy = (ch / rect.h) * 100;
      const px = cw === rect.w ? 0 : (rect.x / (cw - rect.w)) * 100;
      const py = ch === rect.h ? 0 : (rect.y / (ch - rect.h)) * 100;
      backdrop.style.backgroundSize = `${sx}% ${sy}%`;
      backdrop.style.backgroundPosition = `${px}% ${py}%`;
      if (note) note.hidden = true;
    } else {
      backdrop.style.backgroundSize = '100% 100%';
      backdrop.style.backgroundPosition = '0 0';
      if (note) {
        note.textContent = T('obsLive.notFound', { scene: state.scene });
        note.hidden = false;
      }
    }
    wrap.classList.add('obs-live-ready', 'has-obs-live');
  }

  async function tick() {
    state.timer = 0;
    if (state.busy) return;
    const live = enabled && obs.isConnected() && document.visibilityState === 'visible'
      ? wraps().filter(({ wrap }) => visible(wrap)) : [];
    if (!live.length) { schedule(SHOT_INTERVAL_MS * 2); return; }
    state.busy = true;
    try {
      if (!state.scene || Date.now() - state.rectsAt > RECT_INTERVAL_MS) await refreshRects();
      // 截圖寬度：讓「我們的來源」那一塊的像素數跟預覽差不多就好
      const need = Math.max(...live.map(({ wrap, target }) => {
        const rect = state.rects.get(target.path);
        const share = rect ? rect.w / state.canvas.w : 1;
        return (wrap.clientWidth * (window.devicePixelRatio || 1)) / Math.max(0.1, share);
      }));
      const imageData = await shoot(Math.min(MAX_SHOT_WIDTH, state.canvas.w, need));
      if (imageData && enabled && obs.isConnected()) live.forEach(({ wrap, target }) => paint(wrap, target, imageData));
    } catch (_) {
      // OBS 忙或剛換場景：下一輪重抓位置就好，不打擾使用者
      state.rectsAt = 0;
    } finally {
      state.busy = false;
      schedule(SHOT_INTERVAL_MS);
    }
  }

  function schedule(ms) {
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(tick, ms);
  }

  obs.on('status', () => { state.rectsAt = 0; state.scene = ''; render(); schedule(0); });
  window.addEventListener('i18n:change', render);
  document.addEventListener('visibilitychange', () => schedule(0));
  document.addEventListener('view:change', () => setTimeout(() => { ensureControls(); schedule(0); }, 60));
  ensureControls();
  schedule(SHOT_INTERVAL_MS);
  window.ObsLiveBackdrop = {
    _itemRect: itemRect,
    refresh() { ensureControls(); render(); schedule(0); },
  };
})();
