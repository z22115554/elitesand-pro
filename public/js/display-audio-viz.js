/**
 * 音波背景：歌詞後景頁（/display?layer=back、Spout 後景、面板的後景預覽）畫的頻譜圖形。
 *
 * - 跟歌詞模板無關：任何模板都能開，畫在後景頁最底下的一張 canvas（文字PV 的後景畫在它上面）。
 * - 歌詞頁沒有聲音，資料來自伺服器預先算好的頻譜（/spectrum/:id，格式見 server/services/spectrum-analysis.js），
 *   照 display.js 的播放時間取用；所以暫停、跳轉、變速都自然跟上，前景頁完全不受影響。
 * - 三種樣式：ring 圓環（低音在上方，左右對稱，一圈細圓加放射狀的音波線）、wave 底部波浪（三層）、
 *   mirror 左右鏡射長條（低音在畫面中線，往兩側是高音）。
 * - 發光用漸層與「縮小畫布模糊後放大」做，不用 shadowBlur（1080p 的軟體繪製會掉幀）。
 * - 緊急隱藏時整張 canvas 隱藏（只動自己的元素，鐵則 11）。面板預覽沒有歌在播時畫一段示意的假頻譜，方便調外觀。
 */
(function () {
  'use strict';

  const Settings = window.AudioVizSettings;
  const HEADER_BYTES = 32;
  const TAU = Math.PI * 2;
  let host = null;            // display.js 給的 { getTimeMs, isPlaying, isPreview }
  let canvas = null, ctx = null;
  let settings = Settings ? Settings.sanitize(null) : null;
  let lyricColor = '#febc6c';
  let hidden = false;
  let trackId = '';
  const cache = new Map();    // trackId → { status: 'loading'|'ok'|'none'|'retryable', bands, rate, frames, data }
  let rafId = 0;
  let lastWall = 0;
  let visibility = 0;         // 整體淡入淡出（0–1）
  let levels = new Float32Array(48);   // 平滑後的各頻帶（0–1）
  let peaks = new Float32Array(48);    // 鏡射長條的頂點（慢慢落下）
  let echo = new Float32Array(48);     // 圓環的殘影（比 levels 慢）
  let bass = 0, level = 0;
  let width = 0, height = 0;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  // ─── 顏色 ───
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
  }
  function parseColor(value) {
    const hex = hexToRgb(value);
    if (hex) return hex;
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(String(value || ''));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  function rgbToHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : (max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return [h / 6, s, l];
  }
  function hslToRgb([h, s, l]) {
    const f = (n) => {
      const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [f(0), f(8), f(4)];
  }
  // 「跟著歌詞顏色」：主色用歌詞強調色（太暗或太灰就提亮、加飽和），副色把色相往回轉 45°（鄰近色，橘配粉紅、藍配青），兩色才拉得出漸層
  function palette() {
    if (settings.colorMode === 'custom') return [hexToRgb(settings.color1) || [255, 184, 107], hexToRgb(settings.color2) || [138, 125, 255]];
    const base = rgbToHsl(parseColor(lyricColor) || [254, 188, 108]);
    const main = [base[0], Math.max(base[1], 0.55), Math.min(0.72, Math.max(base[2], 0.58))];
    return [hslToRgb(main), hslToRgb([(main[0] + 1 - 45 / 360) % 1, Math.min(1, main[1] + 0.1), 0.68])];
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
  const lighten = (c, t) => mix(c, [255, 255, 255], t);

  // ─── 頻譜資料 ───
  function parseSpectrum(buffer) {
    if (!buffer || buffer.byteLength < HEADER_BYTES) return null;
    const view = new DataView(buffer);
    if (String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) !== 'ESP1') return null;
    const bands = view.getUint16(4, true), rate = view.getUint16(6, true), frames = view.getUint32(8, true);
    if (!bands || !rate || buffer.byteLength !== HEADER_BYTES + frames * bands) return null;
    return { bands, rate, frames, data: new Uint8Array(buffer, HEADER_BYTES) };
  }
  function requestSpectrum(id, retryTransient = false) {
    if (!id || typeof fetch !== 'function') return;
    const cached = cache.get(id);
    if (cached && !(retryTransient && cached.status === 'retryable')) return;
    if (/^(preview|sample|demo)/.test(id)) { cache.set(id, { status: 'none' }); return; }
    if (cached) cache.delete(id); // 重新嘗試的歌曲留在最近使用的一端。
    const entry = { status: 'loading' };
    cache.set(id, entry);
    // 只留最近幾首，長時間直播不會一直累積
    while (cache.size > 4) cache.delete(cache.keys().next().value);
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), 30000);
    let src = '';
    try { src = new URLSearchParams(window.location.search).get('source') || ''; } catch (e) { src = ''; }
    fetch('/spectrum/' + encodeURIComponent(id) + (src ? '?source=' + encodeURIComponent(src) : ''),
      { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(async (r) => {
        if (!r.ok) {
          entry.status = r.status === 408 || r.status === 429 || r.status >= 500 ? 'retryable' : 'none';
          return;
        }
        const parsed = parseSpectrum(await r.arrayBuffer());
        Object.assign(entry, parsed || {}, { status: parsed ? 'ok' : 'none' });
      })
      .catch(() => { entry.status = 'retryable'; }) // 包含既有計時器中止的請求。
      .finally(() => { clearTimeout(timer); wake(); });
  }
  /** 把某個時間點的頻譜寫進 out（0–1），相鄰兩格線性內插；回傳有沒有資料 */
  function sampleSpectrum(entry, timeSec, out) {
    if (!entry || entry.status !== 'ok') return false;
    const pos = timeSec * entry.rate;
    if (!(pos >= 0) || pos > entry.frames - 1) { out.fill(0); return true; }
    const f0 = Math.floor(pos), f1 = Math.min(entry.frames - 1, f0 + 1), t = pos - f0;
    const a = f0 * entry.bands, b = f1 * entry.bands, n = Math.min(out.length, entry.bands);
    for (let i = 0; i < n; i++) out[i] = (entry.data[a + i] * (1 - t) + entry.data[b + i] * t) / 255;
    return true;
  }
  // 面板預覽沒有歌在播時的示意頻譜：低頻有拍點、往高頻遞減，各頻帶用不同速度的正弦疊出起伏
  function demoSpectrum(wallSec, out) {
    const beat = Math.pow(1 - ((wallSec * 2) % 1), 3);
    for (let i = 0; i < out.length; i++) {
      const x = i / (out.length - 1);
      const wobble = 0.5 + 0.5 * Math.sin(wallSec * (1.7 + (i * 7 % 5) * 0.6) + i * 1.3);
      const slow = 0.5 + 0.5 * Math.sin(wallSec * 0.6 + i * 0.35);
      out[i] = clamp01((0.34 + 0.4 * wobble * slow) * (1 - 0.45 * x) + beat * 0.55 * Math.max(0, 1 - x * 3.2));
    }
  }

  // ─── 畫布 ───
  function ensureCanvas() {
    if (canvas) return true;
    const root = document.getElementById('karaoke-display');
    if (!root) return false;
    canvas = document.createElement('canvas');
    canvas.id = 'audio-viz-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const anchor = document.getElementById('display-background');
    if (anchor && anchor.parentNode === root) anchor.insertAdjacentElement('afterend', canvas);
    else root.insertBefore(canvas, root.firstChild);
    ctx = canvas.getContext('2d');
    window.addEventListener('resize', resize);
    if (host?.isPreview) canvas.addEventListener?.('contextrestored', wake);
    resize();
    return !!ctx;
  }
  function resize() {
    if (!canvas) return;
    width = Math.max(1, Math.round(window.innerWidth));
    height = Math.max(1, Math.round(window.innerHeight));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    wake();
  }
  function applyVisibility() {
    if (!canvas) return;
    canvas.style.opacity = String(settings.opacity / 100);
    canvas.style.visibility = hidden || !settings.on ? 'hidden' : 'visible';
  }

  // 圓環光暈用的縮小畫布
  const GLOW_SCALE = 6;
  let glowCanvas = null, glowCtx2d = null;
  function glowLayer() {
    if (!glowCanvas) {
      glowCanvas = document.createElement('canvas');
      glowCtx2d = glowCanvas.getContext('2d');
    }
    const w = Math.max(1, Math.ceil(width / GLOW_SCALE)), h = Math.max(1, Math.ceil(height / GLOW_SCALE));
    if (glowCanvas.width !== w) glowCanvas.width = w;
    if (glowCanvas.height !== h) glowCanvas.height = h;
    return glowCtx2d;
  }

  /** 通過所有點的平滑閉合／開放曲線（相鄰點的中點當端點、原本的點當控制點） */
  function smoothPath(points, closed) {
    const n = points.length;
    ctx.beginPath();
    if (closed) {
      const mx = (points[n - 1][0] + points[0][0]) / 2, my = (points[n - 1][1] + points[0][1]) / 2;
      ctx.moveTo(mx, my);
      for (let i = 0; i < n; i++) {
        const p = points[i], q = points[(i + 1) % n];
        ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      ctx.closePath();
    } else {
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < n - 1; i++) {
        const p = points[i], q = points[i + 1];
        ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      ctx.lineTo(points[n - 1][0], points[n - 1][1]);
    }
  }

  // ─── 圓環 ───
  // 一圈細圓加上往外放射的一條一條音波線。低音在正上方、往下是高音，左右對稱：
  // 角色擋住圓環下半時，動得最大的地方剛好在頭的周圍。
  const RING_BANDS = 40; // 最高的幾個頻帶幾乎不動，不排進圓環
  const RING_LINES = 180; // 整圈的線數（左右各一半）
  function ringValue(values, pos) {
    const i = Math.floor(pos), t = pos - i;
    return values[i] * (1 - t) + values[Math.min(RING_BANDS - 1, i + 1)] * t;
  }
  /** 把整圈的放射線加進目前路徑：每條從 radius + gap 往外長，長度跟著該角度的頻帶 */
  function ringLines(target, values, cx, cy, radius, gap, minLen, amp) {
    const halfCount = RING_LINES / 2;
    target.beginPath();
    for (let k = 0; k < RING_LINES; k++) {
      const j = k < halfCount ? k : RING_LINES - 1 - k;
      const v = ringValue(values, (j + 0.5) / halfCount * (RING_BANDS - 1));
      const len = minLen + Math.pow(v, 1.35) * amp;
      const angle = -Math.PI / 2 + ((k + 0.5) / RING_LINES) * TAU;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const r0 = radius + gap;
      target.moveTo(cx + cos * r0, cy + sin * r0);
      target.lineTo(cx + cos * (r0 + len), cy + sin * (r0 + len));
    }
  }
  function drawRing(unit, colors, vis) {
    const cx = width * settings.ringX / 100, cy = height * settings.ringY / 100;
    const radius = 230 * unit * (1 + bass * 0.06);
    const amp = 190 * unit;
    const gap = 9 * unit, minLen = 3 * unit;
    const lineW = Math.max(1.5, TAU * radius / RING_LINES * 0.5);
    const [c1, c2] = colors;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const gradient = ctx.createLinearGradient(cx, cy - radius - amp, cx, cy + radius + amp * 0.4);
    gradient.addColorStop(0, rgba(lighten(c1, 0.12), 1));
    gradient.addColorStop(1, rgba(c2, 1));
    // 環內側的光：往圓心淡出，音量越大越亮
    const inner = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius);
    inner.addColorStop(0, rgba(c1, 0));
    inner.addColorStop(1, rgba(c2, (0.1 + level * 0.18) * vis));
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.fill();
    // 光暈：在縮小的畫布上畫粗一點的線、模糊後放大貼回來（面積只有原本的 1/36，比 shadowBlur 便宜很多）
    const glowCtx = glowLayer();
    if (glowCtx) {
      const k = 1 / GLOW_SCALE;
      glowCtx.setTransform(1, 0, 0, 1, 0, 0);
      glowCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height);
      glowCtx.setTransform(k, 0, 0, k, 0, 0);
      glowCtx.filter = `blur(${Math.max(1.5, 3.5 * unit)}px)`;
      glowCtx.lineCap = 'round';
      glowCtx.strokeStyle = gradient;
      ringLines(glowCtx, levels, cx, cy, radius, gap, minLen, amp);
      glowCtx.globalAlpha = 1;
      glowCtx.lineWidth = lineW * 3.2;
      glowCtx.stroke();
      glowCtx.beginPath();
      glowCtx.arc(cx, cy, radius, 0, TAU);
      glowCtx.lineWidth = 22 * unit;
      glowCtx.stroke();
      ctx.globalAlpha = Math.min(1, 0.55 + level * 0.5) * vis;
      ctx.drawImage(glowCanvas, 0, 0, glowCanvas.width * GLOW_SCALE, glowCanvas.height * GLOW_SCALE);
    }
    // 殘影：慢半拍、長一點的淡線
    ctx.strokeStyle = gradient;
    ringLines(ctx, echo, cx, cy, radius, gap, minLen, amp * 1.18);
    ctx.globalAlpha = 0.22 * vis;
    ctx.lineWidth = lineW;
    ctx.stroke();
    // 主線
    ringLines(ctx, levels, cx, cy, radius, gap, minLen, amp);
    ctx.globalAlpha = 0.95 * vis;
    ctx.lineWidth = lineW;
    ctx.stroke();
    // 中間那一圈細圓：有顏色的線上疊一條接近白色的細線
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.globalAlpha = 0.85 * vis;
    ctx.lineWidth = 4.5 * unit;
    ctx.stroke();
    ctx.strokeStyle = rgba(lighten(c1, 0.78), 1);
    ctx.globalAlpha = 0.9 * vis;
    ctx.lineWidth = 1.6 * unit;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
    ctx.globalCompositeOperation = 'source-over';
  }

  // ─── 底部波浪 ───
  // 三層：後面兩層各自把頻譜排成不同方向（低音在左、低音在右），最前面一層低音在中間；
  // 每層再加一點隨歌曲時間漂移的正弦，安靜的段落也有緩慢起伏。
  const WAVE_LAYERS = [
    { order: 'ltr', height: 300, base: 46, alpha: 0.3, drift: 0.55, mixT: 1 },
    { order: 'rtl', height: 235, base: 34, alpha: 0.38, drift: -0.8, mixT: 0.5 },
    { order: 'center', height: 170, base: 22, alpha: 0.55, drift: 1.1, mixT: 0 },
  ];
  const WAVE_POINTS = 28;
  function waveValue(order, x) {
    // x：0–1 的橫向位置 → 取樣頻帶（只用前 36 個頻帶，最高頻的幾個太安靜）
    const span = 35;
    const pos = order === 'ltr' ? x * span : (order === 'rtl' ? (1 - x) * span : Math.abs(x - 0.5) * 2 * span);
    const i = Math.floor(pos), t = pos - i;
    return levels[i] * (1 - t) + levels[Math.min(span, i + 1)] * t;
  }
  function drawWave(unit, colors, vis, timeSec) {
    const [c1, c2] = colors;
    WAVE_LAYERS.forEach((layer, index) => {
      const color = mix(c1, c2, layer.mixT);
      const points = [];
      for (let k = 0; k <= WAVE_POINTS; k++) {
        const x = k / WAVE_POINTS;
        const swell = Math.sin(x * 5.2 + timeSec * layer.drift + index * 2.1) * 0.5 + 0.5;
        const h = (layer.base + swell * 26 + Math.pow(waveValue(layer.order, x), 1.3) * layer.height) * unit;
        points.push([x * width, height - h]);
      }
      const top = Math.min(...points.map((p) => p[1]));
      smoothPath(points, false);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, top, 0, height);
      fill.addColorStop(0, rgba(color, layer.alpha * vis));
      fill.addColorStop(1, rgba(color, layer.alpha * 0.18 * vis));
      ctx.fillStyle = fill;
      ctx.fill();
      // 浪頂的亮線
      smoothPath(points, false);
      ctx.strokeStyle = rgba(lighten(color, 0.45), (0.35 + index * 0.2) * vis);
      ctx.lineWidth = (1.5 + index * 0.6) * unit;
      ctx.stroke();
    });
  }

  // ─── 左右鏡射長條 ───
  const MIRROR_BANDS = 44;
  function drawMirror(unit, colors, vis) {
    const [c1, c2] = colors;
    const total = MIRROR_BANDS * 2;
    const span = width * 0.94, slot = span / total, barW = Math.max(2, slot * 0.58);
    const left = (width - span) / 2;
    const baseY = height - 26 * unit;
    const maxH = 330 * unit, minH = barW;
    // 底下一片跟著音量的微光，長條才不會像貼在畫面上
    const glowH = (120 + level * 160) * unit;
    const glow = ctx.createLinearGradient(0, height - glowH, 0, height);
    glow.addColorStop(0, rgba(c1, 0));
    glow.addColorStop(1, rgba(c1, (0.1 + bass * 0.22) * vis));
    ctx.fillStyle = glow;
    ctx.fillRect(0, height - glowH, width, glowH);
    const gradient = ctx.createLinearGradient(0, baseY, 0, baseY - maxH);
    gradient.addColorStop(0, rgba(c1, 0.95 * vis));
    gradient.addColorStop(1, rgba(c2, 0.95 * vis));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    for (let k = 0; k < total; k++) {
      const band = k < MIRROR_BANDS ? MIRROR_BANDS - 1 - k : k - MIRROR_BANDS;
      const h = minH + Math.pow(levels[band], 1.25) * maxH;
      const x = left + k * slot + (slot - barW) / 2;
      roundedBar(x, baseY - h, barW, h);
    }
    ctx.fill();
    // 頂點：停在最高處一下再落下來
    ctx.fillStyle = rgba(lighten(c2, 0.55), 0.9 * vis);
    ctx.beginPath();
    for (let k = 0; k < total; k++) {
      const band = k < MIRROR_BANDS ? MIRROR_BANDS - 1 - k : k - MIRROR_BANDS;
      const h = minH + Math.pow(peaks[band], 1.25) * maxH + 7 * unit;
      const x = left + k * slot + (slot - barW) / 2;
      ctx.rect(x, baseY - h - 2.5 * unit, barW, 2.5 * unit);
    }
    ctx.fill();
  }
  function roundedBar(x, y, w, h) {
    const r = Math.min(w / 2, h / 2);
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  // ─── 每一幀 ───
  const target = new Float32Array(48);
  let idleFrames = 0;
  let heldPreviewTime = null;
  function frame() {
    rafId = 0;
    if (!settings.on || hidden || !host || !ctx) return;
    const now = performance.now();
    const dt = Math.min(0.1, lastWall ? (now - lastWall) / 1000 : 0.016);
    lastWall = now;
    const playing = !!host.isPlaying();
    const timeSec = host.getTimeMs() / 1000;
    const entry = trackId ? cache.get(trackId) : null;
    let show = false;
    if (entry && entry.status === 'ok') {
      show = true;
      if (playing) sampleSpectrum(entry, timeSec, target); else target.fill(0);
    } else if (host.isPreview) {
      // 預覽：沒有歌、或這首歌拿不到頻譜時畫示意
      show = true;
      demoSpectrum(now / 1000, target);
    } else {
      target.fill(0);
    }
    const up = 1 - Math.exp(-dt / 0.035), down = 1 - Math.exp(-dt / 0.16), slow = 1 - Math.exp(-dt / 0.3);
    let moving = 0, bassSum = 0, sum = 0;
    for (let i = 0; i < levels.length; i++) {
      const before = levels[i];
      levels[i] += (target[i] - levels[i]) * (target[i] > levels[i] ? up : down);
      echo[i] += (levels[i] - echo[i]) * slow;
      peaks[i] = Math.max(levels[i], peaks[i] - dt * 0.42);
      moving += Math.abs(levels[i] - before) + Math.abs(peaks[i] - levels[i]) + Math.abs(echo[i] - levels[i]);
      if (i < 8) bassSum += levels[i];
      sum += levels[i];
    }
    bass = bassSum / 8;
    level = sum / levels.length;
    const visBefore = visibility;
    visibility += ((show ? 1 : 0) - visibility) * (1 - Math.exp(-dt / 0.25));
    if (visibility < 0.004 && !show) visibility = 0;
    // 暫停或沒歌、畫面已經靜止：不重畫，等播放或設定變動再醒來
    const active = show && (playing || host.isPreview);
    const settled = moving < 0.002 && Math.abs(visibility - visBefore) < 0.0005;
    idleFrames = settled && !active ? idleFrames + 1 : 0;
    // 面板已有真頻譜且暫停後完全靜止：保留 RAF 偵測續播或跳轉，不重畫同一幀。
    // 沒歌或取不到頻譜時仍須播放示意動畫。
    const still = host.isPreview && !playing && entry?.status === 'ok' && moving < Number.EPSILON && visibility === visBefore;
    if (idleFrames < 3 && (!still || heldPreviewTime !== timeSec)) draw(timeSec);
    heldPreviewTime = still ? timeSec : null;
    if (idleFrames < 3 || active) rafId = requestAnimationFrame(frame);
    else timerWake();
  }
  function draw(timeSec) {
    ctx.clearRect(0, 0, width, height);
    if (visibility <= 0) return;
    const unit = Math.min(width / 1920, height / 1080) * settings.size / 100;
    const colors = palette();
    if (settings.style === 'wave') drawWave(unit, colors, visibility, timeSec);
    else if (settings.style === 'mirror') drawMirror(unit, colors, visibility);
    else drawRing(unit, colors, visibility);
  }
  // 靜止時每 250ms 看一次要不要醒來（開始播放不一定會經過 setTrack／applySettings）
  let idleTimer = 0;
  function timerWake() {
    if (idleTimer) return;
    idleTimer = setTimeout(() => { idleTimer = 0; wake(); }, 250);
  }
  function wake() {
    idleFrames = 0;
    heldPreviewTime = null;
    if (!rafId && settings && settings.on && !hidden && host && ensureCanvas()) {
      lastWall = 0;
      rafId = requestAnimationFrame(frame);
    }
  }

  // ─── 對 display.js 的介面 ───
  function attach(options) {
    if (!Settings || !options || typeof options.getTimeMs !== 'function') return;
    host = { getTimeMs: options.getTimeMs, isPlaying: options.isPlaying || (() => false), isPreview: !!options.isPreview };
    if (settings.on) { ensureCanvas(); applyVisibility(); if (trackId) requestSpectrum(trackId); wake(); }
  }
  /** 歌詞設定（整包或只有 audioViz）：沒帶 audioViz 的更新不動音波設定，只更新歌詞強調色 */
  function applySettings(s) {
    if (!Settings || !s || typeof s !== 'object') return;
    if (typeof s.activeColor === 'string' && s.activeColor) lyricColor = s.activeColor;
    const wasOn = settings.on;
    if (s.audioViz !== undefined) settings = Settings.sanitize(s.audioViz);
    if (!host) return;
    if (settings.on) {
      if (!ensureCanvas()) return;
      applyVisibility();
      // 同一份 ON 設定可能被反覆推播，只有重新開啟才允許重試。
      if (trackId) requestSpectrum(trackId, !wasOn);
      wake();
    } else if (canvas) {
      applyVisibility();
      ctx.clearRect(0, 0, width, height);
      visibility = 0;
    }
  }
  function setTrack(track) {
    const id = track && track.id != null ? String(track.id) : '';
    if (id === trackId) return;
    trackId = id;
    if (id && host && settings.on) requestSpectrum(id, true);
    wake();
  }
  function setHidden(next) {
    hidden = !!next;
    applyVisibility();
    if (!hidden) wake();
  }

  window.DisplayAudioViz = {
    attach, applySettings, setTrack, setHidden,
    // 測試與除錯用
    _state: () => ({ settings, trackId, visibility, bass, level, hasCanvas: !!canvas, cache: [...cache.entries()].map(([id, e]) => [id, e.status]) }),
    _parseSpectrum: parseSpectrum,
    _sampleSpectrum: sampleSpectrum,
  };
})();
