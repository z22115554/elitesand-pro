/**
 * 播放模式的動態（public/js/player-mode.js 用）。
 *
 * 1. 模式切換：body[data-pm-phase] 依序是 entering → player → leaving → （拿掉＝直播）。
 *    圓心是「直播｜播放」切換鈕的中心，半徑算到畫面最遠的角；直播畫面往切換鈕方向退一點、變暗。
 *    - 連點：每一下都從「現在畫到哪」接著往新方向走（CSS 轉場本來就會從目前的值改道），最後一下為準；
 *      收尾只認最新那一下（generation）。
 *    - 播放模式蓋著的時候直播畫面是 inert（點不到、Tab 不進去）；收回一開始就把直播還回來、播放畫面設 inert。
 *    - 焦點：原本在被蓋住（或被收起）那邊的，移到切換鈕上目前模式那顆。
 *    - 聲音不等動畫：player-mode.js 先做 modeEffects 再叫這裡。
 *    - 一開 App 就在播放模式：不播轉場（instant）。系統要求減少動態：CSS 改成短短的淡入淡出。
 *    - will-change 只在動畫進行中（body.pm-animating）。
 * 2. 背景顏色：從目前這首歌的封面取兩個顏色。封面是同源（例如歌曲庫的本機封面）才讀像素（縮成 12×12 取左右兩半的平均）；
 *    YouTube 的遠端縮圖讀不到像素（跨來源），也不為了這個另外下載圖，改用影片 id 算出一組固定的顏色。
 *    再依晨／夜調成柔和的粉彩，兩層交叉淡入（約 1.5 秒）。
 * 3. 換歌：封面兩層交叉淡入（略微縮放）、歌名與歌手上下換位。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlayerModeMotion = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENTER_MS = 720;
  const LEAVE_MS = 500;
  const REDUCED_MS = 200;

  // ═══════════════════════ 顏色（純函式，Node 測試可直接用） ═══════════════════════

  function hashString(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /** 沒有讀得到的封面時：用影片 id 算出兩個色相（同一首永遠一樣）。 */
  function huesFromId(id) {
    const h = hashString(String(id || ''));
    const a = h % 360;
    const b = (a + 40 + ((h >>> 9) % 70)) % 360;
    return [{ h: a, s: 0.6 }, { h: b, s: 0.6 }];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: h * 60, s, l };
  }

  function hslToHex(h, s, l) {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const hex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
    return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
  }

  /**
   * 粉彩化：保留色相，飽和度與亮度固定在晨／夜各自的範圍，所以再暗再豔的封面也不會吃掉字的對比。
   * 幾乎沒有顏色的封面（黑白）給低飽和。
   */
  function pastel(base, look) {
    const grey = base.s < 0.12;
    if (look === 'day') return hslToHex(base.h, grey ? 0.14 : 0.6, 0.88);
    return hslToHex(base.h, grey ? 0.1 : 0.45, 0.3);
  }

  function washColors(bases, look) {
    return bases.map((base) => pastel(base, look === 'day' ? 'day' : 'night'));
  }

  // ═══════════════════════ 以下需要瀏覽器 ═══════════════════════

  function sameOrigin(url) {
    if (!url || typeof location === 'undefined') return false;
    try { return new URL(url, location.href).origin === location.origin; } catch (_) { return false; }
  }

  const sampleCache = new Map();
  /** 同源封面：縮成 12×12 讀像素，左右兩半各取平均。讀不到就回 null（改用 id 算）。 */
  function sampleCover(url) {
    if (sampleCache.has(url)) return sampleCache.get(url);
    const job = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const size = 12;
          const canvas = document.createElement('canvas');
          canvas.width = size; canvas.height = size;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size).data;
          const halves = [[0, 0, 0, 0], [0, 0, 0, 0]];
          for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
              const i = (y * size + x) * 4;
              const half = halves[x < size / 2 ? 0 : 1];
              half[0] += data[i]; half[1] += data[i + 1]; half[2] += data[i + 2]; half[3] += 1;
            }
          }
          resolve(halves.map(([r, g, b, n]) => rgbToHsl(r / n, g / n, b / n)));
        } catch (_) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    sampleCache.set(url, job);
    if (sampleCache.size > 60) sampleCache.delete(sampleCache.keys().next().value);
    return job;
  }

  const reducedQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!reducedQuery?.matches;
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  /**
   * @param {object} o
   * @param {HTMLElement} o.screen  #player-mode-screen
   * @param {HTMLElement} o.switchEl #pm-mode-switch
   * @param {HTMLElement[]} o.live   蓋住時要 inert 的直播區塊
   */
  function createTransition({ screen, switchEl, live }) {
    const body = document.body;
    const main = document.querySelector('.app > .main');
    const thumb = switchEl.querySelector('.pm-mode-thumb');
    let gen = 0;
    let target = 'live';
    let timer = null;

    function setPhase(phase) {
      if (phase === 'live') delete body.dataset.pmPhase;
      else body.dataset.pmPhase = phase;
    }
    const phase = () => body.dataset.pmPhase || 'live';

    function measure() {
      const sRect = screen.getBoundingClientRect();
      const tRect = switchEl.getBoundingClientRect();
      const ox = tRect.left + tRect.width / 2 - sRect.left;
      const oy = tRect.top + tRect.height / 2 - sRect.top;
      const r = Math.ceil(Math.hypot(Math.max(ox, sRect.width - ox), Math.max(oy, sRect.height - oy))) + 2;
      screen.style.setProperty('--pm-ox', `${ox}px`);
      screen.style.setProperty('--pm-oy', `${oy}px`);
      screen.style.setProperty('--pm-r', `${r}px`);
      if (main) {
        const mRect = main.getBoundingClientRect();
        main.style.setProperty('--pm-mox', `${tRect.left + tRect.width / 2 - mRect.left}px`);
        main.style.setProperty('--pm-moy', `${tRect.top + tRect.height / 2 - mRect.top}px`);
      }
      if (thumb) {
        const th = thumb.getBoundingClientRect();
        for (const button of switchEl.querySelectorAll('[data-pm-mode]')) {
          const b = button.getBoundingClientRect();
          const name = button.dataset.pmMode === 'player' ? 'player' : 'live';
          switchEl.style.setProperty(`--pm-thumb-${name}-l`, `${Math.max(0, b.left - th.left)}px`);
          switchEl.style.setProperty(`--pm-thumb-${name}-r`, `${Math.max(0, th.right - b.right)}px`);
        }
      }
    }

    function setInert(toPlayer) {
      for (const node of live) if (node) node.inert = toPlayer;
      screen.inert = !toPlayer;
      screen.setAttribute('aria-hidden', toPlayer ? 'false' : 'true');
    }

    function placeFocus(mode) {
      const active = document.activeElement;
      if (active && switchEl.contains(active)) return; // 剛按切換鈕：焦點留在切換鈕上
      const awayFrom = mode === 'player' ? !screen.contains(active) : screen.contains(active);
      if (!active || active === document.body || awayFrom) {
        switchEl.querySelector(`[data-pm-mode="${mode}"]`)?.focus({ preventScroll: true });
      }
    }

    function finish(id) {
      if (id !== gen) return;
      clearTimeout(timer);
      timer = null;
      body.classList.remove('pm-animating');
      if (target !== 'player' && phase() !== 'live') {
        // 回到直播的那一格不要有任何轉場（切換鈕的琥珀底色直接接手滑塊），之後才還原
        body.classList.add('pm-instant');
        nextFrame().then(nextFrame).then(() => { if (id === gen) body.classList.remove('pm-instant'); });
      }
      setPhase(target === 'player' ? 'player' : 'live');
      screen.classList.toggle('is-visible', target === 'player' && !document.hidden);
    }

    screen.addEventListener('transitionend', (event) => {
      if (event.target !== screen) return;
      if (event.propertyName !== 'clip-path' && event.propertyName !== 'opacity') return;
      finish(gen);
    });

    /** 換到某個模式。instant：不播轉場（開 App 時、或要立刻到位）。 */
    function go(mode, { instant = false } = {}) {
      const to = mode === 'player' ? 'player' : 'live';
      const id = ++gen;
      target = to;
      clearTimeout(timer);
      setInert(to === 'player');
      const current = phase();
      const atRest = (to === 'player' && current === 'player') || (to === 'live' && current === 'live');
      if (atRest) { finish(id); placeFocus(to); return; }
      measure();
      if (instant) {
        body.classList.add('pm-instant');
        body.classList.remove('pm-animating', 'pm-from-full');
        setPhase(to === 'player' ? 'player' : 'live');
        void screen.offsetWidth;
        screen.classList.toggle('is-visible', to === 'player' && !document.hidden);
        nextFrame().then(nextFrame).then(() => { if (id === gen) body.classList.remove('pm-instant'); });
        placeFocus(to);
        return;
      }
      body.classList.remove('pm-instant');
      body.classList.add('pm-animating');
      screen.classList.add('is-visible');
      if (to === 'player') {
        // 從直播出發：先讓起點（半徑 0、在切換鈕上、滑塊在直播那格）生效，再換到展開
        if (current === 'live') { void getComputedStyle(screen).clipPath; void (thumb && getComputedStyle(thumb).clipPath); }
        setPhase('entering');
      } else if (current === 'player') {
        // 停在播放模式時沒有裁切：先放一格滿圓當起點，再收
        body.classList.add('pm-from-full');
        setPhase('leaving');
        void getComputedStyle(screen).clipPath;
        body.classList.remove('pm-from-full');
      } else {
        setPhase('leaving'); // 展開到一半又按回直播：從現在的大小直接收回
      }
      const ms = reduced() ? REDUCED_MS : (to === 'player' ? ENTER_MS : LEAVE_MS);
      timer = setTimeout(() => finish(id), ms + 180);
      placeFocus(to);
    }

    document.addEventListener('visibilitychange', () => {
      screen.classList.toggle('is-visible', phase() !== 'live' && !document.hidden);
    });
    window.addEventListener('resize', () => { if (phase() !== 'live') measure(); });

    return { go, phase, target: () => target };
  }

  /** 背景兩團光＋封面底色。 */
  function createAmbient({ screen, cover }) {
    const washes = [...screen.querySelectorAll('.pm-wash')];
    let bases = null;
    let token = 0;
    const look = () => (document.documentElement.dataset.theme === 'light' ? 'day' : 'night');

    function paint(colors) {
      washes.forEach((wash, i) => {
        const tones = wash.querySelectorAll('.pm-wash-tone');
        const on = [...tones].findIndex((tone) => tone.classList.contains('is-on'));
        const next = tones[on === 0 ? 1 : 0];
        next.style.setProperty('--pm-tone', colors[i]);
        void next.offsetWidth;
        tones[on === 0 ? 0 : 1]?.classList.remove('is-on');
        next.classList.add('is-on');
      });
      cover?.style.setProperty('--pm-c1', colors[0]);
      cover?.style.setProperty('--pm-c2', colors[1]);
    }

    function clear() {
      bases = null;
      washes.forEach((wash) => wash.querySelectorAll('.pm-wash-tone').forEach((tone, i) => {
        tone.style.removeProperty('--pm-tone');
        tone.classList.toggle('is-on', i === 0);
      }));
      cover?.style.removeProperty('--pm-c1');
      cover?.style.removeProperty('--pm-c2');
    }

    async function setTrack(item) {
      const id = ++token;
      if (!item) { clear(); return; }
      let next = null;
      if (item.cover && sameOrigin(item.cover)) next = await sampleCover(item.cover);
      if (id !== token) return;
      bases = next || huesFromId(item.key || item.id || item.title || '');
      paint(washColors(bases, look()));
    }

    new MutationObserver(() => { if (bases) paint(washColors(bases, look())); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    return { setTrack };
  }

  /** 文字上下換位（歌名、歌手）。 */
  function swapText(node, text) {
    const value = String(text ?? '');
    if (node.textContent === value && !node._pmPending) return;
    const wrap = node.parentElement;
    const id = (node._pmSwap = (node._pmSwap || 0) + 1);
    if (reduced() || !wrap?.classList.contains('pm-swap') || document.body.dataset.pmPhase !== 'player' || !node.textContent) {
      wrap?.classList.remove('is-leaving', 'is-entering');
      node._pmPending = false;
      node.textContent = value;
      return;
    }
    node._pmPending = true;
    wrap.classList.remove('is-entering');
    wrap.classList.add('is-leaving');
    setTimeout(() => {
      if (id !== node._pmSwap) return;
      node.textContent = value;
      node._pmPending = false;
      wrap.classList.remove('is-leaving');
      wrap.classList.add('is-entering');
      void node.offsetWidth;
      wrap.classList.remove('is-entering');
    }, 230);
  }

  /** 封面兩層交叉淡入。url 為空＝只顯示底色。 */
  function swapCover(art, url) {
    const layers = art.querySelectorAll('.pm-cover-layer');
    if (layers.length < 2) return;
    const onIndex = layers[0].classList.contains('is-on') ? 0 : 1;
    const current = layers[onIndex];
    if ((current.dataset.src || '') === (url || '')) return;
    const next = layers[1 - onIndex];
    next.replaceChildren();
    next.dataset.src = url || '';
    const id = (art._pmSwap = (art._pmSwap || 0) + 1);
    const show = () => {
      if (id !== art._pmSwap) return;
      current.classList.remove('is-on');
      next.classList.add('is-on');
    };
    if (!url) { show(); return; }
    const img = document.createElement('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    let done = false;
    const once = () => { if (!done) { done = true; show(); } };
    img.addEventListener('load', once);
    img.addEventListener('error', () => { img.remove(); once(); });
    setTimeout(once, 700);
    img.src = url;
    next.append(img);
  }

  return { createTransition, createAmbient, swapText, swapCover, huesFromId, washColors, pastel, rgbToHsl, hslToHex, sameOrigin };
}));
