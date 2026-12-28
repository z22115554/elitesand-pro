/**
 * Elitesand Pro：「詞先登場、句子後來才排成」的歌詞模板共用底層（露珠匯流、撞拍積木）。
 *
 * 負責：逐字時間 → 詞 → 幕、畫布、通用外觀（CSS 變數）、網路字型、緩動與畫字。模板只要給 build／draw。
 * 畫面只由 timeMs 算出，倒帶、大跳轉、暫停重建都不需要特別處理。
 *
 * 通用設定全部沿用面板既有的：字型／字重／字級（當倍率，預設字級＝1 倍）、文字色、唱中色、
 * 歌詞位置（置中／偏左／偏右／左右分散）、最大寬度、X/Y 微調、動畫強度。
 */
(function (root) {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (p) => { p = clamp(p); return p * p * (3 - 2 * p); };
  const outCubic = (p) => 1 - Math.pow(1 - clamp(p), 3);
  const inOut = (p) => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
  const hash = (n, s = 0) => { const v = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null;
  const graphemes = (s) => (segmenter ? Array.from(segmenter.segment(String(s || '')), (x) => x.segment) : Array.from(String(s || '')));

  // ─── 顏色：任何 CSS 色 → [r,g,b]，給漸變用 ───
  const colorCache = new Map();
  let probe = null;
  function rgb(color) {
    if (colorCache.has(color)) return colorCache.get(color);
    if (!probe) { const c = document.createElement('canvas'); c.width = c.height = 1; probe = c.getContext('2d', { willReadFrequently: true }); }
    probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#fff'; probe.fillStyle = color; probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data, out = [d[0], d[1], d[2]];
    if (colorCache.size > 200) colorCache.clear();
    colorCache.set(color, out);
    return out;
  }
  function mix(a, b, k, alpha = 1) {
    const A = rgb(a), B = rgb(b);
    return `rgba(${Math.round(lerp(A[0], B[0], k))},${Math.round(lerp(A[1], B[1], k))},${Math.round(lerp(A[2], B[2], k))},${alpha})`;
  }

  // ─── 歌詞 → 秒為單位的逐字時間 ───
  function lineEnd(src, i) {
    const L = src[i], next = src[i + 1];
    if (L.endTime > L.time) return L.endTime;
    if (L.duration > 0) return L.time + L.duration;
    const est = L.time + Math.max(700, graphemes(L.text).length * 300);
    return next && next.time > L.time ? Math.min(next.time, est) : est;
  }
  // Timing records need not end at a displayed grapheme boundary. Join the
  // literal timed fragments before extracting words, without losing the
  // covered time interval or splitting a combining mark into its own glyph.
  function joinTimedGraphemes(chars) {
    const units = graphemes(chars.map((c) => c.c).join(''));
    if (units.length === chars.length && units.every((c, i) => c === chars[i].c)) return chars;
    let i = 0, offset = 0;
    return units.map((c) => {
      let t = chars[i].t, e = chars[i].e, remaining = c.length;
      while (remaining) {
        const source = chars[i];
        t = Math.min(t, source.t); e = Math.max(e, source.e);
        const used = Math.min(remaining, source.c.length - offset);
        remaining -= used; offset += used;
        if (offset === source.c.length) { i++; offset = 0; }
      }
      return { c, t, e };
    });
  }
  function buildLines(raw, kernel) {
    const src = (raw || []).filter((l) => l && typeof l.time === 'number' && String(l.text || '').trim());
    const lines = src.map((L, i) => {
      const chars = [];
      const push = (text, s, e) => {
        const gs = graphemes(text), per = (e - s) / Math.max(1, gs.length);
        gs.forEach((c, k) => chars.push({ c, t: (s + per * k) / 1000, e: (s + per * (k + 1)) / 1000 }));
      };
      if (Array.isArray(L.words) && L.words.length) {
        const words = kernel && kernel.ensureWordTimings ? kernel.ensureWordTimings(L, src, i)
          : L.words.map((w) => ({ text: w.text, startMs: L.time + (w.start || 0), endMs: L.time + (w.start || 0) + (w.duration || 0) }));
        words.forEach((w) => push(w.text, w.startMs, Math.max(w.startMs + 60, w.endMs)));
      }
      if (!chars.some((c) => /\S/.test(c.c))) { chars.length = 0; push(L.text, L.time, lineEnd(src, i)); }
      // 空白不佔時間：唱的長度併給前一個字
      const joined = joinTimedGraphemes(chars);
      const solid = joined.filter((c, k) => { if (/\S/.test(c.c)) { c.gap = k > 0 && !/\S/.test(joined[k - 1].c); return true; } return false; });
      return { i, chars: solid, t: solid[0].t, end: solid[solid.length - 1].e };
    });
    // 太長的句子拆成幾幕，各自登場、各自排成一句（英文字母窄，折半計）
    const acts = lines.flatMap((L) => {
      const words = wordsOf(L), len = (w) => w.chars.length * (w.latin ? 0.45 : 1), total = words.reduce((s, w) => s + len(w), 0), k = Math.ceil(total / 12.5);
      const cuts = Array.from({ length: k }, () => []); let acc = 0;
      words.forEach((w) => { cuts[Math.min(k - 1, Math.floor((acc + len(w) / 2) / total * k))].push(w); acc += len(w); });
      return cuts.filter((c) => c.length).map((c) => { const chars = c.flatMap((w) => w.chars); chars[0].gap = false; c.forEach((w, i) => { w.i = i; }); return { chars, words: c, t: chars[0].t, end: chars[chars.length - 1].e }; });
    });
    lines.length = 0; lines.push(...acts);
    lines.forEach((L, i) => { L.i = i; L.next = lines[i + 1] ? lines[i + 1].t : Infinity; L.prevEnd = i ? lines[i - 1].end : -Infinity; });
    return lines;
  }
  /**
   * 一句切成「詞」：唱的時候一次登場一個詞，句子是後來才排出來的。斷詞用共用的 LyricPhrases；
   * 太短的單字詞（讓、會、る）併給隔壁，唱得夠長的單字保留它自己的登場。
   */
  function wordsOf(L) {
    const raw = L.chars.map((c, i) => (c.gap && i ? ' ' : '') + c.c).join(''), out = [];
    const parts = typeof LyricPhrases !== 'undefined' ? LyricPhrases.analyze(raw).phrases.map((p) => p.text) : raw.split(/(?<=\s)/);
    // Phrase boundaries are UTF-16 text offsets, not necessarily grapheme
    // boundaries. Consume complete timed glyphs, never split or drop one.
    let i = 0, consumed = 0, end = 0;
    parts.forEach((p) => {
      end += p.replace(/\s/g, '').length;
      const start = i;
      while (i < L.chars.length && consumed < end) consumed += L.chars[i++].c.replace(/\s/g, '').length;
      if (i > start) out.push(L.chars.slice(start, i));
    });
    if (i < L.chars.length) out.push(L.chars.slice(i));
    const long = (w) => w[w.length - 1].e - w[w.length - 1].t > 0.8, latin = (w) => /\p{Script=Latin}/u.test(w[0].c);
    for (let k = 0; k < out.length; k++) {
      const w = out[k], next = out[k + 1], prev = out[k - 1];
      if (w.length > 1 || latin(w) || long(w)) continue;
      if (next && next.length < 3 && !latin(next) && !(next.length === 1 && long(next))) { out.splice(k, 2, w.concat(next)); k--; }
      else if (prev && !latin(prev) && prev.length < 4) { out.splice(k - 1, 2, prev.concat(w)); k--; }
    }
    return out.map((chars, k) => ({ chars, i: k, t: chars[0].t, e: chars[chars.length - 1].e, latin: latin(chars) }));
  }
  /** 最後一個 list[k].t <= t 的位置（沒有就 -1） */
  function indexAt(list, t) {
    let lo = 0, hi = list.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  }

  // ─── 通用外觀：面板設定經 display.js 寫進 CSS 變數，這裡讀回來 ───
  const INTENSITY = { calm: 0.5, normal: 1, chaotic: 1.6 };
  function readOptions(el, spec, settings) {
    const cs = getComputedStyle(el), v = (n, fb) => (cs.getPropertyValue(n) || '').trim() || fb, num = (n, fb) => { const x = parseFloat(v(n, '')); return Number.isFinite(x) ? x : fb; };
    return {
      style: { color: v('--lyric-color', spec.color), active: v('--lyric-color-active', spec.active) },
      opt: {
        family: v('--display-font-family', spec.family), weight: v('--display-font-weight', String(spec.weight)),
        size: clamp(num('--display-font-size', spec.fontSize) / spec.fontSize, 0.5, 1.75),
        maxWidth: clamp(num('--lyric-max-width', 100) / 100, 0.3, 1),
        place: ['left', 'right', 'center', 'split'].includes(settings.lyricPosition) ? settings.lyricPosition : 'split',
        power: INTENSITY[settings.animationIntensity] || 1,
      },
    };
  }

  // 模板預設用的網路字型：第一次用到這個模板才載入；離線時由字型堆疊後面的字型接手。
  function loadWebFont(name, href, done) {
    let link = document.querySelector(`link[data-lyric-font="${name}"]`);
    if (!link) {
      link = document.createElement('link'); link.rel = 'stylesheet'; link.dataset.lyricFont = name; link.href = href;
      document.head.appendChild(link);
    }
    if (link.sheet) done(); else link.addEventListener('load', done, { once: true });
  }

  /**
   * 建一個模板：spec = { id, label, 預設外觀（color/active/family/weight/fontSize）, webFont, build(S), draw(S, t) }。
   * S（實例狀態）：{ g, W, H, dpr, lines, style, opt }；畫面尺寸、設定或歌詞變了才重新 build。
   */
  function createTemplate(spec) {
    const S = { g: null, lines: [], W: 0, H: 0, dpr: 1, style: null, opt: null };
    let rootEl = null, canvas = null, ro = null, rawRef = null, lastT = 0, dirty = true, settings = {}, fontKey = '';
    function resize() {
      if (!rootEl) return;
      const w = rootEl.clientWidth, h = rootEl.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!w || !h) return;
      if (w === S.W && h === S.H && dpr === S.dpr && canvas.width) return;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      S.W = w; S.H = h; S.dpr = dpr; dirty = true; render(lastT);
    }
    function render(t, paletteMayReuse = false) {
      lastT = t;
      if (!rootEl || !S.W) return;
      if (dirty) {
        const beforeOpt = S.opt, beforeStyle = S.style;
        const next = readOptions(rootEl, spec, settings);
        Object.assign(S, next);
        const widthsChanged = measure(S);
        // The two built-in word-stage palettes are read by draw, not build.
        // Keep font measurement and reload even on a palette edit; a late font
        // or any layout option change still needs its original rebuild.
        const paletteOnly = paletteMayReuse && !widthsChanged && beforeOpt && beforeStyle
          && (spec.id === 'dewdrop' || spec.id === 'beatblocks')
          && (beforeStyle.color !== next.style.color || beforeStyle.active !== next.style.active)
          && Object.keys(next.opt).every((key) => beforeOpt[key] === next.opt[key]);
        if (!paletteOnly) spec.build(S);
        dirty = false; loadFonts();
      }
      const g = S.g;
      g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      g.clearRect(0, 0, S.W, S.H);
      if (S.lines.length) spec.draw(S, t);
    }
    // 畫布不會自己觸發字型下載：歌詞或字型換了就把會用到的字先載好，到了再重排一次
    function loadFonts(force) {
      const text = Array.from(new Set(S.lines.flatMap((L) => L.chars.map((c) => c.c)))).join(''), font = `${S.opt.weight} 40px ${S.opt.family}`, key = font + text;
      if (!text || (key === fontKey && !force) || !document.fonts || !document.fonts.load) return;
      fontKey = key;
      if (spec.webFont && S.opt.family.includes(spec.webFont.name)) loadWebFont(spec.webFont.name, spec.webFont.href, () => { if (rootEl && fontKey === key) fetchGlyphs(font, text, key); });
      fetchGlyphs(font, text, key);
    }
    function fetchGlyphs(font, text, key) {
      document.fonts.load(font, text).then((faces) => { if (faces.length && rootEl && fontKey === key) { dirty = true; render(lastT); } }).catch(() => {});
    }
    // 用 getLyrics() 的原始陣列判斷有沒有換歌詞，不可每幀重算整首歌
    function sync(ctx, force) {
      const raw = ctx && ctx.getLyrics ? ctx.getLyrics() : null;
      if (raw === rawRef && !force) return;
      rawRef = raw; S.lines = buildLines(raw, ctx && ctx.kernel); dirty = true;
    }
    return {
      id: spec.id, label: spec.label,
      mount(container, ctx) {
        rootEl = document.createElement('div');
        rootEl.id = `${spec.id}-root`;
        rootEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
        canvas = document.createElement('canvas');
        canvas.className = 'word-stage-canvas';
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;transform:translate(var(--lyric-offset-x,0px),var(--lyric-offset-y,0px))';
        S.g = canvas.getContext('2d'); S.W = 0; fontKey = ''; dirty = true;
        rootEl.appendChild(canvas); container.appendChild(rootEl);
        if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(rootEl); }
        sync(ctx, true); resize();
        // 只有可見尺寸已完成建置且有內容時，回傳這次載入的原始陣列身分。
        if (!dirty && S.W && S.H && S.lines.length) return { wordStageLyrics: rawRef };
      },
      destroy() { if (ro) ro.disconnect(); if (rootEl) rootEl.remove(); rootEl = canvas = ro = rawRef = null; S.g = null; S.lines = []; S.W = 0; },
      onLyricsLoaded(_, ctx) { sync(ctx, true); render(lastT); },
      onFrame(ms, ctx) { sync(ctx); render(ms / 1000); },
      onSeek(ms, ctx) { sync(ctx); render(ms / 1000); },
      onSettings(next, ctx) {
        if (next && typeof next === 'object') settings = next;
        const paletteMayReuse = !dirty;
        dirty = true; render(ctx && ctx.getCurrentTimeMs ? ctx.getCurrentTimeMs() / 1000 : lastT, paletteMayReuse);
      },
    };
  }
  /** 以 (x, y) 為中心畫一個字；底下墊一圈深色，任何直播畫面上都讀得到 */
  function drawChar(g, c, x, y, size, o) {
    if (o.alpha < 0.01 || size < 1) return;
    g.save(); g.translate(x, y); if (o.rot) g.rotate(o.rot); const k = size / 100; g.scale(k * (o.sx || 1), k * (o.sy || 1));
    g.font = `${o.weight} 100px ${o.family}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.globalAlpha = clamp(o.alpha);
    if (o.outline !== 0) { g.lineWidth = 100 * (o.outline || 0.11); g.strokeStyle = 'rgba(22,16,30,.82)'; g.strokeText(c, 0, 4); }
    g.fillStyle = o.fill; g.fillText(c, 0, 4);
    g.restore();
  }
  /** 量每個字的寬（em） */
  function measure(S) {
    let changed = false;
    S.g.save(); S.g.font = `${S.opt.weight} 100px ${S.opt.family}`;
    S.lines.forEach((L) => L.chars.forEach((c) => {
      const width = /[\p{Script=Latin}0-9'’.,!?]/u.test(c.c) ? S.g.measureText(c.c).width / 100 + 0.03 : 1;
      if (c.w !== width) changed = true;
      c.w = width;
    }));
    S.g.restore();
    return changed;
  }
  function define(spec) { if (typeof LyricTemplates !== 'undefined') LyricTemplates.register(createTemplate(spec)); }

  root.LyricWordStage = { define, clamp, lerp, smooth, outCubic, inOut, hash, mix, rgb, indexAt, buildLines, drawChar };
}(typeof window === 'undefined' ? globalThis : window));
