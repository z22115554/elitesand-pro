/**
 * 客製歌詞模板轉接層（歌詞頁 /display 與面板預覽用）—— 模板 API v1 的唯一實作。
 *
 * 客製模板程式只依賴這裡交出去的東西：全域 ElitesandTemplates.define()，以及每個生命週期
 * 方法收到的 ctx（v1 的欄位見 tools/custom-template/CUSTOM-TEMPLATE-API.txt）。它不碰
 * karaoke.js 的內部 ctx、LyricMotion、gsap、display.js 的任何東西。之後內部重構時，
 * 只要這支檔案把 v1 的承諾繼續接到新的內部實作上，已發出去的模板就不會壞。
 *
 * 這支同時負責「防呆」：模板載入失敗、宣告的 API 版本不支援、任何生命週期方法丟例外
 * （mount／destroy 一次就算，其他 10 秒內 3 次）、或每幀耗時過長（連續 3 幀 >200ms），
 * 一律把它隔離（拿掉註冊）並讓 karaoke.js 重掛目前模板 → 自然退回經典疊層，再回報給面板。
 * 直播畫面不會空掉、也不會卡在壞掉的模板上。
 *
 * 載入方式跟內建模板一樣：模板程式是同源的 <script>（CSP script-src 'self'），
 * 註冊進同一個 LyricTemplates、走同一套 setTemplate()／生命週期；只是外面多包一層轉接。
 */
(function () {
  'use strict';

  if (typeof LyricTemplates === 'undefined' || typeof KaraokeEngine === 'undefined') return;
  const Schema = window.CustomTemplateSchema;
  if (!Schema) return;

  const SUPPORTED = Schema.SUPPORTED_API_VERSIONS;
  const ERROR_WINDOW_MS = 10000;
  const ERROR_LIMIT = 3;
  const SLOW_FRAME_MS = 200;
  const SLOW_FRAME_LIMIT = 3;
  const DEFINE_TIMEOUT_MS = 6000;
  const isPreview = /[?&]preview=1\b/.test(window.location.search);

  const entries = new Map(); // id → { info, def, state, script, style, errors, slow, faultedRev }
  let rawSettings = null;    // 最新一份歌詞設定（socket 或面板預覽 postMessage）

  function log(...args) { try { console.warn('[CustomTemplate]', ...args); } catch (_) { /* ignore */ } }

  // ─── 設定來源：跟 display.js 收同一份；host 比 display.js 先載入，所以先拿到 ───
  function rememberSettings(s) { if (s && typeof s === 'object') rawSettings = s; }
  if (typeof SocketClient !== 'undefined' && SocketClient.on) {
    SocketClient.on('lyric-settings:update', rememberSettings);
    SocketClient.on('state:sync', (state) => rememberSettings(state && state.lyricSettings));
    SocketClient.on('state:recovery', (state) => rememberSettings(state && state.lyricSettings));
    SocketClient.on('custom-templates:changed', (payload) => applyRuntime(payload && payload.runtime));
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const d = event.data;
    if (d && d.type === 'lyric-settings:preview' && d.settings) rememberSettings(d.settings);
  });

  // ─── 小工具（v1 保證存在、行為不變；刻意不轉接 LyricMotion，內部改寫不影響模板）───
  const util = Object.freeze({
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    smoothstep: (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / ((e1 - e0) || 1))); return t * t * (3 - 2 * t); },
    easeOutCubic: (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3),
    easeInOutSine: (t) => -(Math.cos(Math.PI * Math.min(1, Math.max(0, t))) - 1) / 2,
    easeOutBack: (t) => { const c1 = 1.70158; const c3 = c1 + 1; const x = Math.min(1, Math.max(0, t)); return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    hash: (seed, salt) => {
      let h = (Math.imul(seed | 0, 0x9E3779B1) ^ Math.imul((salt | 0) + 0x85EBCA77, 0xC2B2AE3D)) >>> 0;
      h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D) >>> 0;
      h ^= h >>> 12; h = Math.imul(h, 0x297A4D63) >>> 0;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    },
    graphemes: splitGraphemes,
  });

  let graphemeSegmenter = null;
  function splitGraphemes(text) {
    const s = String(text == null ? '' : text);
    try {
      if (!graphemeSegmenter && typeof Intl !== 'undefined' && Intl.Segmenter) graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      if (graphemeSegmenter) return Array.from(graphemeSegmenter.segment(s), (x) => x.segment);
    } catch (_) { /* fall through */ }
    return Array.from(s);
  }

  // ─── 歌詞：轉成 v1 的穩定形狀（凍結的複本，內部格式改了只改這裡）───
  let lineCacheSource = null;
  let lineCache = Object.freeze([]);
  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
  function apiLines(internalCtx) {
    const raw = internalCtx && typeof internalCtx.getLyrics === 'function' ? internalCtx.getLyrics() : [];
    if (raw === lineCacheSource) return lineCache;
    const list = Array.isArray(raw) ? raw.filter((l) => l && typeof l.time === 'number') : [];
    lineCacheSource = raw;
    lineCache = Object.freeze(list.map((l, i) => {
      const time = num(l.time, 0);
      const next = list[i + 1];
      const endTime = num(l.duration, 0) > 0 ? time + num(l.duration, 0) : (next ? num(next.time, time + 5000) : time + 5000);
      const words = Array.isArray(l.words) ? l.words.filter((w) => w && typeof w.text === 'string').map((w) => {
        const startMs = time + num(w.start, 0);
        return Object.freeze({ text: w.text, startMs, endMs: startMs + Math.max(0, num(w.duration, 0)) });
      }) : [];
      return Object.freeze({
        index: i,
        time,
        endTime: Math.max(endTime, time + 300),
        text: String(l.text || ''),
        words: Object.freeze(words),
        phonetic: typeof l.phonetic === 'string' ? l.phonetic : '',
        xieyin: typeof l.xieyin === 'string' ? l.xieyin : '',
        translation: typeof l.translation === 'string' ? l.translation : '',
        singer: typeof l.singer === 'string' ? l.singer : '',
      });
    }));
    return lineCache;
  }

  // 逐字（逐 grapheme）時間：有逐字歌詞就用，沒有就整句平均分配。
  const wordTimingCache = new WeakMap();
  function wordTimings(line) {
    if (!line) return Object.freeze([]);
    if (wordTimingCache.has(line)) return wordTimingCache.get(line);
    const out = [];
    if (line.words.length) {
      for (const w of line.words) {
        const chars = splitGraphemes(w.text);
        const per = chars.length ? Math.max(0, w.endMs - w.startMs) / chars.length : 0;
        chars.forEach((ch, k) => out.push(Object.freeze({ text: ch, startMs: w.startMs + per * k, endMs: w.startMs + per * (k + 1) })));
      }
    }
    const chars = splitGraphemes(line.text);
    if (out.length !== chars.length) {
      out.length = 0;
      const span = Math.max(300, line.endTime - line.time);
      const per = span / Math.max(1, chars.length);
      chars.forEach((ch, k) => out.push(Object.freeze({ text: ch, startMs: line.time + per * k, endMs: line.time + per * (k + 1) })));
    }
    const frozen = Object.freeze(out);
    wordTimingCache.set(line, frozen);
    return frozen;
  }

  // ─── 設定：只交出模板在 manifest.inherits 宣告的群組，外加 options（它自己的設定）───
  // 左邊是 v1 對模板承諾的鍵名；右邊是目前內部設定的鍵名（現在剛好同名，之後改名只改這張表）。
  const SETTING_SOURCE = Object.freeze({
    fontFamily: 'fontFamily', fontFamilyLatin: 'fontFamilyLatin', fontSize: 'fontSize', fontWeight: 'fontWeight',
    color: 'color', activeColor: 'activeColor',
    verticalPosition: 'verticalPosition', horizontalAlign: 'horizontalAlign', offsetX: 'offsetX', offsetY: 'offsetY',
    paddingX: 'paddingX', paddingY: 'paddingY', maxWidth: 'maxWidth',
    textAlign: 'textAlign', lineHeight: 'lineHeight', letterSpacing: 'letterSpacing',
    shadow: 'shadow',
    strokeWidth: 'strokeWidth', strokeColor: 'strokeColor', glow: 'glow', textBg: 'textBg', textBgPad: 'textBgPad',
    romajiColor: 'romajiColor', romajiSize: 'romajiSize', xieyinColor: 'xieyinColor', xieyinSize: 'xieyinSize',
    animationIntensity: 'animationIntensity',
  });
  function apiSettings(info) {
    const src = rawSettings || {};
    const out = {};
    for (const key of Schema.inheritedKeys(info.inherits)) {
      const v = src[SETTING_SOURCE[key]];
      if (v !== undefined && v !== null) out[key] = v;
    }
    out.options = Object.freeze(Schema.sanitizeOptions(info.options, src.template === info.id ? src.customOptions : null));
    return Object.freeze(out);
  }

  // 容器上的 CSS 變數（v1 保證的名稱）。沒沿用的群組不設，模板要自己給後備值。
  function cssVars(info, s) {
    const g = new Set(info.inherits);
    const px = (v) => (Number.isFinite(Number(v)) ? `${Number(v)}px` : null);
    const vars = {};
    if (g.has('font')) {
      vars['--ct-font-family'] = 'var(--display-font-family)';
      vars['--ct-font-size'] = px(s.fontSize);
      vars['--ct-font-weight'] = s.fontWeight != null ? String(s.fontWeight) : null;
    }
    if (g.has('color')) { vars['--ct-color'] = s.color || null; vars['--ct-active-color'] = s.activeColor || null; }
    if (g.has('typography')) {
      vars['--ct-text-align'] = s.textAlign || null;
      vars['--ct-line-height'] = s.lineHeight != null ? String(s.lineHeight) : null;
      vars['--ct-letter-spacing'] = px(s.letterSpacing);
    }
    if (g.has('shadow')) vars['--ct-shadow'] = s.shadow || 'none';
    if (g.has('effects')) {
      vars['--ct-stroke-width'] = px(s.strokeWidth);
      vars['--ct-stroke-color'] = s.strokeColor || null;
      vars['--ct-glow'] = s.glow && s.glow !== 'none' ? s.glow : 'none';
      vars['--ct-text-bg'] = s.textBg || 'transparent';
      vars['--ct-text-bg-pad'] = s.textBgPad || '0';
    }
    if (g.has('phonetic')) {
      vars['--ct-romaji-color'] = s.romajiColor || null;
      vars['--ct-romaji-size'] = s.romajiSize != null ? `${s.romajiSize}em` : null;
      vars['--ct-xieyin-color'] = s.xieyinColor || null;
      vars['--ct-xieyin-size'] = s.xieyinSize != null ? `${s.xieyinSize}em` : null;
    }
    return vars;
  }
  function applyCssVars(rootEl, info, settings) {
    const vars = cssVars(info, settings);
    for (const [name, value] of Object.entries(vars)) {
      if (value === null || value === undefined || value === '') rootEl.style.removeProperty(name);
      else rootEl.style.setProperty(name, value);
    }
  }

  function currentLocale() {
    try { return (window.I18n && window.I18n.current && window.I18n.current()) || 'zh-TW'; } catch (_) { return 'zh-TW'; }
  }

  // ─── 每個模板一個轉接物件，註冊進 LyricTemplates（跟內建模板同一個註冊表）───
  function makeAdapter(entry) {
    const { info } = entry;
    let rootEl = null;
    let internalCtx = null;
    let lastSettingsKey = '';
    let mounted = false;

    const ctx = Object.freeze({
      apiVersion: 1,
      templateId: info.id,
      get root() { return rootEl; },
      getLines: () => apiLines(internalCtx),
      getLineIndex: () => (internalCtx && typeof internalCtx.getLineIndex === 'function' ? internalCtx.getLineIndex() : -1),
      getTimeMs: () => (internalCtx && typeof internalCtx.getCurrentTimeMs === 'function' ? num(internalCtx.getCurrentTimeMs(), 0) : 0),
      getWordTimings: (index) => wordTimings(apiLines(internalCtx)[index]),
      getSettings: () => apiSettings(info),
      getOption: (key) => apiSettings(info).options[key],
      phonetics: () => Object.freeze({
        romaji: !!(info.supports && info.supports.romaji && internalCtx && internalCtx.showsRomaji && internalCtx.showsRomaji()),
        xieyin: !!(info.supports && info.supports.xieyin && internalCtx && internalCtx.showsXieyin && internalCtx.showsXieyin()),
      }),
      asset: (relPath) => {
        const clean = String(relPath || '').replace(/^\.?\//, '');
        if (!/^assets\/[A-Za-z0-9._/-]+$/.test(clean) || clean.includes('..')) return '';
        return info.assetBase + clean.split('/').map(encodeURIComponent).join('/');
      },
      locale: currentLocale,
      pick: (map) => Schema.pickLocalized(map, currentLocale()),
      track: () => {
        const meta = internalCtx && typeof internalCtx.getTrackMeta === 'function' ? internalCtx.getTrackMeta() : null;
        return meta ? Object.freeze({ title: meta.title || '', artist: meta.artist || '' }) : null;
      },
      isPreview: () => isPreview,
      reducedMotion: () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } },
      util,
      log: (...args) => log(info.id, ...args),
    });

    function call(phase, fnName, args, strict) {
      if (entry.state !== 'ready') return undefined;
      const fn = entry.def && entry.def[fnName];
      if (typeof fn !== 'function') return undefined;
      const started = (fnName === 'onFrame' && typeof performance !== 'undefined') ? performance.now() : 0;
      try {
        const result = fn.apply(entry.def, args);
        if (started) {
          const spent = performance.now() - started;
          entry.slow = spent > SLOW_FRAME_MS ? entry.slow + 1 : 0;
          if (entry.slow >= SLOW_FRAME_LIMIT) fault(entry, 'slow', `每幀耗時 ${Math.round(spent)}ms`);
        }
        return result;
      } catch (e) {
        log(info.id, fnName, e);
        if (strict) { fault(entry, phase, `${fnName}: ${e && e.message ? e.message : e}`); return undefined; }
        const t = Date.now();
        entry.errors = entry.errors.filter((x) => t - x < ERROR_WINDOW_MS);
        entry.errors.push(t);
        if (entry.errors.length >= ERROR_LIMIT) fault(entry, 'lifecycle', `${fnName}: ${e && e.message ? e.message : e}`);
        return undefined;
      }
    }

    function syncSettings(force) {
      if (!rootEl) return;
      const s = rawSettings || {};
      applyCssVars(rootEl, info, s);
      const view = apiSettings(info);
      const key = JSON.stringify(view);
      if (!force && key === lastSettingsKey) return;
      lastSettingsKey = key;
      if (mounted) call('lifecycle', 'onSettings', [view, ctx], false);
    }

    return {
      id: info.id,
      label: Schema.pickLocalized(info.name, 'zh-TW'),
      mount(container, ictx) {
        internalCtx = ictx;
        rootEl = document.createElement('div');
        rootEl.className = 'ct-root';
        rootEl.dataset.ctRoot = info.id;
        if (info.dev) rootEl.dataset.ctDev = '1';
        container.appendChild(rootEl);
        applyCssVars(rootEl, info, rawSettings || {});
        lastSettingsKey = JSON.stringify(apiSettings(info));
        mounted = true;
        call('mount', 'mount', [rootEl, ctx], true);
        if (entry.state === 'ready') call('lifecycle', 'onSettings', [apiSettings(info), ctx], false);
      },
      destroy() {
        if (mounted && entry.state === 'ready') call('mount', 'destroy', [ctx], false);
        mounted = false;
        if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
        rootEl = null;
      },
      onLyricsLoaded(_lines, ictx) {
        internalCtx = ictx || internalCtx;
        call('lifecycle', 'onLyricsLoaded', [apiLines(internalCtx), ctx], false);
      },
      onLineChange(prev, next, ictx) {
        internalCtx = ictx || internalCtx;
        call('lifecycle', 'onLineChange', [prev, next, ctx], false);
      },
      onFrame(timeMs, ictx) {
        internalCtx = ictx || internalCtx;
        call('lifecycle', 'onFrame', [num(timeMs, 0), ctx], false);
      },
      onSeek(timeMs, ictx) {
        internalCtx = ictx || internalCtx;
        call('lifecycle', 'onSeek', [num(timeMs, 0), ctx], false);
      },
      onSettings(settings, ictx) {
        rememberSettings(settings);
        internalCtx = ictx || internalCtx;
        syncSettings(false);
      },
      _forceRoot: () => rootEl,
    };
  }

  // ─── 出錯隔離：退回經典疊層，回報面板 ───
  function fault(entry, phase, message) {
    if (entry.state === 'faulted') return;
    entry.state = 'faulted';
    entry.faultedRev = entry.info.rev;
    const adapter = entry.adapter;
    if (adapter) {
      const root = adapter._forceRoot();
      if (root && root.parentNode) root.parentNode.removeChild(root);
    }
    LyricTemplates.unregister(entry.info.id);
    log(entry.info.id, `已退回經典疊層（${phase}）`, message || '');
    setTimeout(() => {
      if (KaraokeEngine.getRequestedTemplate && KaraokeEngine.getRequestedTemplate() === entry.info.id) KaraokeEngine.refreshTemplate();
    }, 0);
    try {
      if (typeof SocketClient !== 'undefined' && SocketClient.send) {
        SocketClient.send('custom-template:fault', { id: entry.info.id, phase, message: String(message || '').slice(0, 200) });
      }
    } catch (_) { /* 回報失敗不影響退回 */ }
    try { window.dispatchEvent(new CustomEvent('custom-template:fault', { detail: { id: entry.info.id, phase, message } })); } catch (_) { /* ignore */ }
  }

  // ─── 模板程式呼叫的唯一入口 ───
  function define(def) {
    const script = document.currentScript;
    const id = script && script.dataset ? script.dataset.ctId : '';
    const rev = script && script.dataset ? script.dataset.ctRev : '';
    const entry = id ? entries.get(id) : null;
    if (!entry || entry.info.rev !== rev || entry.script !== script) {
      log('忽略來源不明的 define()（只能由已安裝模板自己的 template.js 呼叫）');
      return false;
    }
    if (!def || typeof def !== 'object' || def.id !== id) {
      fault(entry, 'load', 'define() 的 id 與 manifest 不符');
      return false;
    }
    if (!SUPPORTED.includes(def.apiVersion) || def.apiVersion !== entry.info.apiVersion) {
      fault(entry, 'api-version', `不支援的模板 API 版本：${def.apiVersion}`);
      return false;
    }
    clearTimeout(entry.defineTimer);
    entry.def = def;
    entry.state = 'ready';
    entry.errors = [];
    entry.slow = 0;
    entry.adapter = makeAdapter(entry);
    LyricTemplates.register(entry.adapter);
    // 這個模板正是目前要顯示的（例如頁面剛開、或剛更新成新版本）→ 重掛。
    if (KaraokeEngine.getRequestedTemplate && KaraokeEngine.getRequestedTemplate() === id) KaraokeEngine.refreshTemplate();
    return true;
  }

  function removeElements(entry) {
    // 移除節點不保證中止下載。舊程式晚到時，不能再啟動缺少 define 的計時器或把新版判為載入失敗。
    if (entry.script) {
      entry.script.onload = null;
      entry.script.onerror = null;
      if (entry.script.parentNode) entry.script.parentNode.removeChild(entry.script);
    }
    if (entry.style && entry.style.parentNode) entry.style.parentNode.removeChild(entry.style);
    clearTimeout(entry.defineTimer);
  }

  function load(info) {
    const entry = { info, def: null, state: 'loading', script: null, style: null, errors: [], slow: 0, adapter: null, defineTimer: null };
    entries.set(info.id, entry);
    if (info.style) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = info.style;
      link.dataset.ctId = info.id;
      document.head.appendChild(link);
      entry.style = link;
    }
    const script = document.createElement('script');
    script.src = info.main;
    script.async = false;
    script.dataset.ctId = info.id;
    script.dataset.ctRev = info.rev;
    script.onerror = () => fault(entry, 'load', '模板程式無法載入');
    script.onload = () => {
      if (entry.state === 'loading') {
        entry.defineTimer = setTimeout(() => { if (entry.state === 'loading') fault(entry, 'load', '模板程式沒有呼叫 ElitesandTemplates.define()'); }, DEFINE_TIMEOUT_MS);
      }
    };
    entry.script = script;
    (document.body || document.head).appendChild(script);
  }

  function unload(id) {
    const entry = entries.get(id);
    if (!entry) return;
    removeElements(entry);
    entries.delete(id);
    LyricTemplates.unregister(id);
    if (KaraokeEngine.getRequestedTemplate && KaraokeEngine.getRequestedTemplate() === id) KaraokeEngine.refreshTemplate();
  }

  /** 套用伺服器給的清單：新的載入、換版本的重載、不在清單的卸載。不重新整理頁面。 */
  function applyRuntime(list) {
    if (!Array.isArray(list)) return;
    const wanted = new Map();
    for (const info of list) {
      if (!info || !Schema.isCustomTemplateId(info.id) || typeof info.main !== 'string') continue;
      if (!SUPPORTED.includes(info.apiVersion)) continue; // 伺服器已擋，這裡再保險一次
      wanted.set(info.id, info);
    }
    for (const id of Array.from(entries.keys())) {
      const entry = entries.get(id);
      const next = wanted.get(id);
      if (!next) { unload(id); continue; }
      if (next.rev !== entry.info.rev) {
        // 新版本：舊版先留著繼續演（不閃），新版 define() 成功時才換掉並重掛
        removeElements(entry);
        const old = entry.adapter;
        load(next);
        if (old && !LyricTemplates.has(id)) LyricTemplates.register(old);
      }
    }
    for (const [id, info] of wanted) if (!entries.has(id)) load(info);
  }

  window.ElitesandTemplates = Object.freeze({
    apiVersions: SUPPORTED,
    define,
  });
  // 給測試與面板診斷看狀態用（不是模板 API 的一部分）。
  window.ElitesandCustomTemplateHost = Object.freeze({
    status: () => Array.from(entries.values()).map((e) => ({ id: e.info.id, rev: e.info.rev, state: e.state })),
    applyRuntime,
  });

  applyRuntime(window.ElitesandCustomTemplateRuntime || []);
})();
