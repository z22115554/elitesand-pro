/**
 * 預覽底圖「擷取視窗」（只有桌面版；2026-12-01）
 *
 * 沒連上 OBS 時的備用方案：讓使用者挑一個視窗或螢幕（建議 OBS 的「預覽投影」），
 * 用即時影像串流鋪在預覽底下，在聲嶼裡直接對位置。連上 OBS 後一律改用 obs-live-backdrop.js
 * （它知道來源在場景裡的位置，裁得準），這裡自動停止。
 *
 * - 擷取一定要使用者按按鈕、從清單挑；不會自己開始，也不會在重新整理後自動恢復。
 * - 影像只在面板裡顯示，不存檔、不送出去。
 * - 自動裁切：每兩秒取一格縮小的畫面，從四邊往內剝掉「整條幾乎同一個顏色」的線（標題列、黑邊），
 *   剩下的區域再取置中的 16:9。
 */
(function () {
  'use strict';
  const shell = window.ElitesandShell;
  if (!shell || !shell.windowCapture || !navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') return;
  const obs = typeof ObsWs !== 'undefined' ? ObsWs : null;
  const T = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const WRAP_SEL = '.obs-preview-wrap, .setlist-preview-wrap';
  const ASPECT = 16 / 9;
  const CROP_EVERY_MS = 2000;
  const SAMPLE_W = 480;

  let stream = null;
  let crop = null;      // { x, y, w, h } 0～1 的比例
  let cropTimer = 0;
  let dialog = null;
  let captureAttempt = null;

  const obsConnected = () => !!(obs && obs.isConnected());

  // ── 裁切：自己判斷哪些邊是「整條同色」的標題列或黑邊 ──
  // 一條線是不是「整條幾乎同色」；dark＝還要夠黑（黑邊）。場景本身常有大片純色（天空、牆），
  // 所以只有黑邊能從四邊剝；非黑的同色線只認視窗最上面一小段（標題列）。
  function lineIsPlain(data, width, coords, dark) {
    let r = 0, g = 0, b = 0;
    coords.forEach(([x, y]) => { const i = (y * width + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; });
    const n = coords.length || 1;
    r /= n; g /= n; b /= n;
    if (dark && Math.max(r, g, b) > 28) return false;
    let near = 0;
    coords.forEach(([x, y]) => {
      const i = (y * width + x) * 4;
      if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) <= 54) near += 1;
    });
    return near / n >= 0.94;
  }
  function contentRect(data, width, height) {
    const row = (y, x0, x1) => { const out = []; for (let x = x0; x < x1; x += 2) out.push([x, y]); return out; };
    const col = (x, y0, y1) => { const out = []; for (let y = y0; y < y1; y += 2) out.push([x, y]); return out; };
    // 上下兩邊只看中間一半寬（標題文字在左、按鈕在右，中間通常是空的）
    const midL = Math.floor(width * 0.25);
    const midR = Math.ceil(width * 0.75);
    // 左右兩邊只看中段高度：視窗上方的工具列／標題列不會讓旁邊的黑邊被誤判成內容。
    // 四邊輪流剝，直到不再變動（剝掉上下後，左右要用新的範圍重看）。
    let top = 0, bottom = height - 1, left = 0, right = width - 1;
    for (let pass = 0; pass < 4; pass += 1) {
      const before = `${top},${bottom},${left},${right}`;
      const midT = Math.floor(top + (bottom - top) * 0.25);
      const midB = Math.ceil(top + (bottom - top) * 0.75);
      while (left < width * 0.4 && lineIsPlain(data, width, col(left, midT, midB), true)) left += 1;
      while (right > width * 0.6 && lineIsPlain(data, width, col(right, midT, midB), true)) right -= 1;
      const midL = Math.floor(left + (right - left) * 0.25);
      const midR = Math.ceil(left + (right - left) * 0.75);
      while (top < height * 0.4 && lineIsPlain(data, width, row(top, midL, midR), top >= height * 0.08)) top += 1;
      while (bottom > height * 0.6 && lineIsPlain(data, width, row(bottom, midL, midR), true)) bottom -= 1;
      if (before === `${top},${bottom},${left},${right}`) break;
    }
    let x = left, y = top, w = right - left + 1, h = bottom - top + 1;
    if (w < width * 0.2 || h < height * 0.2) return { x: 0, y: 0, w: 1, h: 1 };
    // 剩下的區域取 16:9：太寬就置中裁；太高時多出來的通常是上方的標題列或工具列，從上面裁掉
    if (w / h > ASPECT) { const nw = h * ASPECT; x += (w - nw) / 2; w = nw; } else { const nh = w / ASPECT; y += h - nh; h = nh; }
    return { x: x / width, y: y / height, w: w / width, h: h / height };
  }

  const sampler = document.createElement('canvas');
  function measureCrop(video) {
    if (!video || !video.videoWidth) return;
    const w = SAMPLE_W;
    const h = Math.max(2, Math.round((video.videoHeight / video.videoWidth) * w));
    sampler.width = w; sampler.height = h;
    const ctx = sampler.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // A completely black frame contains no evidence of where the borders are.
    // Keep the last crop for this capture until a real frame is available again.
    let hasContent = false;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] || pixels[i + 1] || pixels[i + 2]) { hasContent = true; break; }
    }
    if (!hasContent) return;
    const next = contentRect(pixels, w, h);
    if (!crop || ['x', 'y', 'w', 'h'].some((k) => Math.abs(crop[k] - next[k]) > 0.004)) { crop = next; layoutAll(); }
  }

  function layout(wrap) {
    const video = wrap.querySelector('.capture-backdrop video');
    if (!video) return;
    if (!crop) {
      // Stop/new capture clears the previous source's inline geometry.
      for (const key of ['width', 'height', 'left', 'top']) { if (video.style[key]) video.style.removeProperty(key); }
      return;
    }
    // 讓「裁切後的那一塊」剛好填滿預覽
    video.style.width = `${100 / crop.w}%`;
    video.style.height = `${100 / crop.h}%`;
    video.style.left = `${(-crop.x / crop.w) * 100}%`;
    video.style.top = `${(-crop.y / crop.h) * 100}%`;
  }
  function layoutAll() { document.querySelectorAll(WRAP_SEL).forEach(layout); }

  // ── 每個預覽：一顆按鈕＋一層影像 ──
  function ensureControls() {
    document.querySelectorAll(WRAP_SEL).forEach((wrap) => {
      if (wrap.querySelector('.capture-toggle')) return;
      const layer = document.createElement('div');
      layer.className = 'capture-backdrop';
      layer.setAttribute('aria-hidden', 'true');
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      layer.appendChild(video);
      wrap.prepend(layer);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'capture-toggle';
      btn.addEventListener('click', (event) => { event.preventDefault(); if (stream) stop(); else openPicker(); });
      wrap.appendChild(btn);
    });
    render();
  }
  function render() {
    const on = !!stream;
    document.querySelectorAll(WRAP_SEL).forEach((wrap) => {
      const btn = wrap.querySelector('.capture-toggle');
      if (btn) {
        btn.hidden = obsConnected();
        btn.textContent = T(on ? 'windowCapture.stop' : 'windowCapture.start');
        btn.title = T(on ? 'windowCapture.stopTitle' : 'windowCapture.startTitle');
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      wrap.classList.toggle('has-capture', on);
      const video = wrap.querySelector('.capture-backdrop video');
      if (video && video.srcObject !== stream) {
        video.srcObject = stream;
        if (stream) video.play().catch(() => {});
      }
    });
    layoutAll();
  }

  function stop() {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    crop = null;
    clearInterval(cropTimer);
    cropTimer = 0;
    render();
  }

  function isCurrentCapture(attempt) {
    return captureAttempt === attempt && dialog?.open && !obsConnected();
  }

  async function start(id, attempt) {
    const armed = await shell.windowCapture.arm(id);
    if (!isCurrentCapture(attempt)) return false;
    if (!armed) throw new Error('arm');
    const next = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 12, max: 15 } }, audio: false });
    if (!isCurrentCapture(attempt)) {
      // 關閉／重開選擇器，或期間改由 OBS 接手：不要掛上已過時的預覽。
      next.getTracks().forEach((track) => track.stop());
      return false;
    }
    stop();
    stream = next;
    const track = stream.getVideoTracks()[0];
    if (track) track.addEventListener('ended', () => { stop(); window.AppShared?.showToast?.(T('windowCapture.ended'), 'warning'); });
    render();
    const firstVideo = document.querySelector('.capture-backdrop video');
    const tick = () => measureCrop(document.querySelector('.has-capture .capture-backdrop video') || firstVideo);
    setTimeout(tick, 400);
    cropTimer = setInterval(tick, CROP_EVERY_MS);
    return true;
  }

  // ── 挑視窗的對話框 ──
  function openPicker() {
    captureAttempt = null;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'capture-picker';
      dialog.innerHTML = '<div class="capture-picker-head"><strong class="capture-picker-title"></strong><button type="button" class="btn btn-sm capture-picker-refresh"></button><button type="button" class="btn btn-sm capture-picker-close"></button></div>'
        + '<p class="capture-picker-tip"></p><div class="capture-picker-list" role="list"></div><p class="capture-picker-status" role="status"></p>';
      document.body.appendChild(dialog);
      dialog.querySelector('.capture-picker-close').addEventListener('click', () => dialog.close());
      dialog.querySelector('.capture-picker-refresh').addEventListener('click', () => loadSources());
      dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    }
    dialog.querySelector('.capture-picker-title').textContent = T('windowCapture.pickTitle');
    dialog.querySelector('.capture-picker-refresh').textContent = T('windowCapture.refresh');
    dialog.querySelector('.capture-picker-close').textContent = T('common.cancel');
    dialog.querySelector('.capture-picker-tip').textContent = T('windowCapture.tip');
    dialog.showModal();
    loadSources();
  }
  async function loadSources() {
    const list = dialog.querySelector('.capture-picker-list');
    const status = dialog.querySelector('.capture-picker-status');
    list.textContent = '';
    status.textContent = T('windowCapture.loading');
    let result = null;
    try { result = await shell.windowCapture.listSources(); } catch (_) { result = null; }
    if (!result || !result.ok) { status.textContent = T('windowCapture.listFailed'); return; }
    const sources = result.sources.slice().sort((a, b) => Number(/obs|projector|投影/i.test(b.name)) - Number(/obs|projector|投影/i.test(a.name)));
    status.textContent = sources.length ? '' : T('windowCapture.none');
    sources.forEach((source) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'capture-picker-item';
      item.setAttribute('role', 'listitem');
      const img = document.createElement('img');
      img.src = source.thumb;
      img.alt = '';
      const name = document.createElement('span');
      name.textContent = source.screen ? `${T('windowCapture.screen')}：${source.name}` : source.name;
      item.append(img, name);
      item.addEventListener('click', async () => {
        if (!dialog.open || obsConnected() || captureAttempt) return;
        const attempt = {};
        captureAttempt = attempt;
        status.textContent = T('windowCapture.starting');
        try {
          if (await start(source.id, attempt) && isCurrentCapture(attempt)) dialog.close();
        } catch (_) {
          if (isCurrentCapture(attempt)) status.textContent = T('windowCapture.startFailed');
        } finally {
          if (captureAttempt === attempt) captureAttempt = null;
        }
      });
      list.appendChild(item);
    });
  }

  if (obs) obs.on('status', (info) => {
    if (info?.connected) {
      captureAttempt = null;
      if (dialog?.open) dialog.close();
      stop();
    } else render();
  });
  window.addEventListener('i18n:change', render);
  window.addEventListener('resize', layoutAll);
  document.addEventListener('view:change', () => setTimeout(ensureControls, 60));
  ensureControls();
  window.WindowCaptureBackdrop = { _contentRect: contentRect };
})();
