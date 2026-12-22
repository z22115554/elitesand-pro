'use strict';
// Dynamic performer input layer + automatic alpha silhouette alignment (feet/head/face).
// Supports: default demo portrait, local transparent PNG/WebM file, Virtual Camera (optional chroma key),
// and local Spout2 RGBA binary WebSocket bridge (ws://127.0.0.1:17420).

(function () {
  const TARGET_HEIGHT_M = 2.01;
  const BASE_PLANE_W = 2.06 * 720 / 1279;
  const BASE_PLANE_H = 2.06;
  const SCAN_SIZE = 96;
  const EDGE_ALPHA = 96;
  const DEADBAND = 0.004;
  const FOLLOW_TAU = 0.20;

  // Measurement only. Keep the original RGBA texture, including any logo,
  // untouched. The HD launcher shares the same test before resizing VTS.
  function createAlignmentMask() {
    let cells = new Uint8Array(0), queue = new Uint32Array(0);
    return function classify(data, width, height, step, threshold) {
      const w = Math.ceil(width / step), h = Math.ceil(height / step);
      const size = w * h;
      if (cells.length < size) {
        cells = new Uint8Array(size);
        queue = new Uint32Array(size);
      }
      let total = 0;
      for (let y = 0, i = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step, i++) {
          cells[i] = data[4 * (y * width + x) + 3] >= threshold ? 1 : 0;
          total += cells[i];
        }
      }
      let ignoredCorners = 0, kept = total, tallest = 0, runnerUp = 0, lowerOverlay = 0, overlayBottom = 0;
      // Eight neighbours keep diagonal strands, shoes and props attached.
      // A tall body is visited before isolated objects along the bottom.
      for (let i = 0; i < size; i++) {
        if (cells[i] !== 1) continue;
        let l = w, r = 0, top = h, bottom = 0, end = 1;
        cells[i] = 2;
        queue[0] = i;
        for (let k = 0; k < end; k++) {
          const a = queue[k], x = a % w, y = (a - x) / w;
          l = Math.min(l, x); r = Math.max(r, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
          for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) {
            const last = j * w + Math.min(w - 1, x + 1);
            for (let n = j * w + Math.max(0, x - 1); n <= last; n++) {
              if (cells[n] !== 1) continue;
              cells[n] = 2;
              queue[end++] = n;
            }
          }
        }
        const corner = (r < w * .40 || l >= w * .60) && (bottom < h * .30 || top >= h * .70);
        const low = tallest >= h * .50 && top >= h * .67 && bottom >= h * .80 &&
          bottom - top + 1 >= h * .09 && bottom - top + 1 <= h * .29 && r - l + 1 <= w * .48 &&
          end >= Math.max(6, kept * .005);
        if (corner || low) {
          if (low && end > lowerOverlay) {
            lowerOverlay = end;
            overlayBottom = (bottom + 1) / h;
          }
          for (let k = 0; k < end; k++) cells[queue[k]] = 0;
          kept -= end;
          ignoredCorners++;
        } else {
          const span = bottom + 1 - top;
          if (span > tallest) { runnerUp = tallest; tallest = span; }
          else runnerUp = Math.max(runnerUp, span);
        }
      }
      const uncertain = total > 0 && (!kept || runnerUp > .48 * h && runnerUp > tallest * .78);
      return { cells, w, h, total, kept, ignoredCorners, uncertain, lowerOverlay, overlayBottom };
    };
  }
  if (typeof window === 'undefined' && typeof module === 'object') {
    module.exports = { createAlignmentMask };
    return;
  }
  const alignmentMask = createAlignmentMask();

  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = SCAN_SIZE;
  scanCanvas.height = SCAN_SIZE;
  const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });

  const workCanvas = document.createElement('canvas');
  workCanvas.width = 1024;
  workCanvas.height = 1024;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });

  const state = {
    mode: 'default', // 'default' | 'image' | 'video' | 'camera' | 'spout'
    label: '預設示範立繪',
    ready: false,
    srcW: 720,
    srcH: 1279,
    chromaKey: false,
    chromaHue: 120,
    chromaThreshold: 0.28,
    spoutUrl: 'ws://127.0.0.1:17420',
    spoutConnected: false,
    spoutFps: 0,
    lastScanAt: -1,
    lastTickAt: -1,
    videoEl: null,
    mediaStream: null,
    ws: null,
    liveTex: null,
    defaultTex: null,
    bounds: {
      found: false,
      footU: 0.5,
      footV: 0.99,
      topV: 0.02,
      faceU: 0.5,
      heightFrac: 0.97
    },
    smooth: {
      valid: false,
      footU: 0.5,
      footV: 0.99,
      topV: 0.02,
      faceU: 0.5
    }
  };

  let spoutFrameCounter = 0;
  let spoutFpsTimer = 0;

  let generation = 0, retryTimer, staleTimer, lastFrameAt = 0;
  let sender = '', spoutStatus = 'idle', alphaStatus = '', received = 0, rejected = 0;
  let lockedHeight = 0, changedAt = 0, wasClipped = false;
  let baseline = null, override = null, anchor = 'auto', dimensions = '';
  let ignoredCorners = 0, uncertain = false, separateFeet = null, heldFeet = false, autoHead = false;
  // Automatic floor calibration never replaces a manual lock. Sample only
  // when a new GPU grid arrives, not once per render of the same frame.
  let plant = null;
  function setStageStability(active, epoch) {
    if (!active || state.mode !== 'spout') {
      if (plant && !override) {
        changedAt = 0;
        lockedHeight = state.bounds?.found ? state.bounds.heightFrac : 0;
      }
      plant = null;
      return;
    }
    if (plant?.epoch === epoch) return;
    plant = { epoch, since: performance.now(), heights: [], height: 0, foot: 0 };
  }
  function sampleFloor(b) {
    if (!plant || override || uncertain || !b?.found || b.placeholder ||
        b.topV < .01 || b.footV > .99 || b.heightFrac < .35 || heldFeet) return;
    if (performance.now() - plant.since < 360) return;
    if (!plant.height) {
      const a = plant.heights;
      a.push(b.heightFrac);
      if (a.length < 5) return;
      if (Math.max(...a) - Math.min(...a) > .045) { a.shift(); return; }
      plant.height = a.sort((x,y) => x-y)[2];
      plant.foot = b.footV;
      changedAt = 0;
    }
    // Preserve the model's own X movement and all expression deformation.
    // The measured contact point is the one mapped to world y=0.
    plant.foot = b.footV;
  }
  function resetAlignment() {
    plant = null;
    baseline = override = separateFeet = null;
    autoHead = heldFeet = false;
    dimensions = '';
    anchor = 'auto';
    ignoredCorners = 0;
    uncertain = false;
    changedAt = lockedHeight = 0;
  }
  function headAnchor() {
    return anchor === 'head' || (anchor === 'auto' && autoHead);
  }
  function alignedBounds(b) {
    if (!override && !headAnchor()) return b;
    const out = { ...b };
    if (override) {
      out.topV = override.topV;
      out.footV = override.footV;
      out.footU = override.centerU;
      out.heightFrac = out.footV - out.topV;
    } else if (headAnchor()) out.footU = out.faceU;
    return out;
  }
  function calibrationState() {
    const s = state.smooth.valid ? state.smooth : state.bounds;
    return { anchor, locked: !!override, usingHead: !override && headAnchor(),
      topV: override?.topV ?? s.topV, footV: override?.footV ?? s.footV,
      centerU: override?.centerU ?? s.footU, ignoredCorners, uncertain, heldFeet, planted: !!plant?.height && !override,
      stabilizing: !!plant, stageHeight: plant?.height || null };
  }
  function setSpoutCalibration(options) {
    if (state.mode !== 'spout' || !state.ready || !baseline) throw Error('請先連接角色');
    const input = options ?? {};
    const next = input.anchor ?? (options == null ? 'auto' : anchor);
    if (!['auto','feet','head'].includes(next)) throw Error('無效的角色定位方式');
    const current = calibrationState();
    let manual = null;
    if (input.locked) {
      const topV = input.topV ?? Math.max(0, current.topV);
      const footV = input.footV ?? current.footV;
      const centerU = input.centerU ?? current.centerU;
      if (![topV, footV, centerU].every(Number.isFinite) || topV < 0 || footV > 1 ||
          footV - topV < .16 - 1e-8 || centerU < 0 || centerU > 1)
        throw Error('請確認頭頂、腳底與中線位置，頭腳間距至少為來源高度的 16%');
      manual = {topV, footV, centerU};
    }
    if (plant && override && !manual) plant = null;
    override = manual;
    anchor = next;
    lockedHeight = changedAt = 0;
    state.bounds = alignedBounds(baseline);
    calibrate(state.bounds, performance.now());
    applyBoundsToPlayer(0, true);
    requestLiveRepaint();
    return calibrationState();
  }
  // A VTS overlay can cross the shins. Keep the last clean foot line
  // only while the lower silhouette gained mass and the torso is stable.
  // The renderer always receives the complete, unmodified texture.
  function trackLowerOverlap(b, mask) {
    if (!mask.lowerOverlay && !separateFeet) return b;
    const now = performance.now();
    const cells = mask.cells;
    let sum = 0, count = 0, low = 0;
    for (let i = 34 * SCAN_SIZE; i < 60 * SCAN_SIZE; i++) {
      if (cells[i]) { sum += i % SCAN_SIZE; count++; }
    }
    for (let i = 65 * SCAN_SIZE; i < SCAN_SIZE * SCAN_SIZE; i++) {
      if (cells[i]) low++;
    }
    if (!count) { separateFeet = null; return b; }
    const core = sum / count;
    if (mask.lowerOverlay) {
      separateFeet = { core, count, low, b, time: now, area: mask.lowerOverlay, bottom: mask.overlayBottom };
      return b;
    }
    const ref = separateFeet;
    // A zoom, new pose or source change must not inherit stale measurements.
    if (now - ref.time > 12000 || Math.abs(core - ref.core) > 1.5 ||
        Math.abs(count - ref.count) > Math.max(6, ref.count * .12) ||
        Math.abs(b.topV - ref.b.topV) > .04 || b.footV < ref.b.footV - .015) {
      separateFeet = null;
      return b;
    }
    // No overlap with the bottom 5% used to measure the feet. In this
    // case follow the real shoes, including the user's distance to camera.
    if (Math.min(b.footV, ref.b.footV) >= ref.bottom + .05) return b;
    if (low - ref.low < Math.max(3, ref.area * .12)) return b;
    heldFeet = true;
    return { ...b, footU: ref.b.footU, footV: ref.b.footV,
      heightFrac: Math.max(.16, ref.b.footV - b.topV) };
  }
  function measureSpout(data, width, height) {
    const key = width + 'x' + height;
    if (dimensions !== key) {
      resetAlignment();
      dimensions = key;
      state.smooth.valid = false;
    }
    const result = alignmentMask(data, SCAN_SIZE, SCAN_SIZE, 1, EDGE_ALPHA);
    heldFeet = false;
    ignoredCorners = result.ignoredCorners;
    uncertain = result.uncertain;
    if (!result.total) return {found:false};
    if (!uncertain) {
      if (baseline?.placeholder && !override) {
        lockedHeight = 0;
        state.smooth.valid = false;
      }
      baseline = trackLowerOverlap(measure(data, result.cells), result);
      sampleFloor(baseline);
      // Avoid switching reference back and forth when face tracking makes
      // the last row of the shoes repeatedly cross the capture boundary.
      if (baseline.footV >= .999) autoHead = true;
      else if (baseline.footV <= .96) autoHead = false;
    }
    // A corner logo alone must never be treated as a very short performer.
    baseline ||= {found:true, placeholder:true, footU:.5, faceU:.5, topV:0, footV:1, heightFrac:1};
    return alignedBounds(baseline);
  }
  function calibrate(b, now) {
    if (plant?.height && !override) return;
    // A long-lived zoom or transition out of a cropped VTS view deserves a new baseline.
    const clipped = b.footV >= 0.999;
    const tolerance = clipped === wasClipped ? lockedHeight * .14 : .04;
    if (!lockedHeight || Math.abs(b.heightFrac - lockedHeight) < tolerance) {
      changedAt = 0;
    } else {
      changedAt ||= now;
      if (now - changedAt > 750) {
        state.smooth.valid = false;
        lockedHeight = changedAt = 0;
      }
    }
    if (!lockedHeight) wasClipped = clipped;
  }
  const sample = new Uint8Array(SCAN_SIZE * SCAN_SIZE * 4);
  function scanPacket(bytes, width, height, fullW=width, fullH=height) {
    if (width === SCAN_SIZE && height === SCAN_SIZE) {
      // Native DX11 has already sampled these exact texels.
      alphaStatus = 'opaque';
      for (let i=3;i<bytes.length;i+=4) {
        if (bytes[i]<32) {alphaStatus='transparent';break}
      }
      return measureSpout(bytes, fullW, fullH);
    }
    let transparent = 0;
    for (let y = 0; y < SCAN_SIZE; y++) {
      const row = Math.floor((y + 0.5) * height / SCAN_SIZE) * width;
      for (let x = 0; x < SCAN_SIZE; x++) {
        const a = bytes[4 * (row + Math.floor((x + 0.5) * width / SCAN_SIZE)) + 3];
        sample[(y * SCAN_SIZE + x) * 4 + 3] = a;
        if (a < 32) transparent++;
      }
    }
    alphaStatus = transparent ? 'transparent' : 'opaque';
    return measureSpout(sample, fullW, fullH);
  }

  function scanAlphaSource(source, srcW, srcH) {
    if (!source || !srcW || !srcH) return null;
    scanCtx.clearRect(0, 0, SCAN_SIZE, SCAN_SIZE);
    try {
      scanCtx.drawImage(source, 0, 0, SCAN_SIZE, SCAN_SIZE);
    } catch {
      return null;
    }
    const data = scanCtx.getImageData(0, 0, SCAN_SIZE, SCAN_SIZE).data;
    return measure(data);
  }

  function measure(data, cells) {
    let top = SCAN_SIZE;
    let bottom = -1;
    for (let y = 0; y < SCAN_SIZE; y++) {
      const rowOff = y * SCAN_SIZE * 4;
      for (let x = 0; x < SCAN_SIZE; x++) {
        if (cells ? cells[y * SCAN_SIZE + x] : data[rowOff + x * 4 + 3] >= EDGE_ALPHA) {
          if (y < top) top = y;
          bottom = y;
          break;
        }
      }
    }
    if (bottom < top) return { found: false };

    const spanRows = bottom - top + 1;
    const footBand = Math.max(2, Math.ceil(spanRows * 0.05));
    const footStart = Math.max(top, bottom - footBand + 1);
    const faceEnd = Math.min(bottom, top + Math.max(2, Math.floor(spanRows * 0.28)));

    const centerOf = (y0, y1) => {
      let sum = 0;
      let weight = 0;
      for (let y = y0; y <= y1; y++) {
        const rowOff = y * SCAN_SIZE * 4;
        for (let x = 0; x < SCAN_SIZE; x++) {
          const a = data[rowOff + x * 4 + 3];
          if (cells ? cells[y * SCAN_SIZE + x] : a >= EDGE_ALPHA) {
            sum += (x + 0.5) * a;
            weight += a;
          }
        }
      }
      return weight > 0 ? (sum / weight) / SCAN_SIZE : 0.5;
    };

    const footU = centerOf(footStart, bottom);
    const faceU = centerOf(top, faceEnd);
    const topV = top / SCAN_SIZE;
    const footV = (bottom + 1) / SCAN_SIZE;
    const heightFrac = Math.max(0.16, footV - topV);
    return { found: true, footU, footV, topV, faceU, heightFrac };
  }

  function applyBoundsToPlayer(dt, immediate = false) {
    if (typeof player === 'undefined' || !player) return;
    const b = state.bounds;
    if (!b.found) return;
    const s = state.smooth;
    if (!s.valid || immediate) {
      s.valid = true;
      s.footU = b.footU;
      s.footV = b.footV;
      s.topV = b.topV;
      s.faceU = b.faceU;
    } else {
      const alpha = 1 - Math.exp(-Math.max(0.016, dt) / FOLLOW_TAU);
      const step = (cur, target) => Math.abs(target - cur) < DEADBAND ? cur : cur + (target - cur) * alpha;
      s.footU = step(s.footU, b.footU);
      s.footV = step(s.footV, b.footV);
      s.topV = step(s.topV, b.topV);
      s.faceU = step(s.faceU, b.faceU);
    }

    // Lock scale to the first live silhouette. Follow resting feet, never pump zoom with a nod.
    if (state.mode === 'spout') {
      lockedHeight ||= Math.max(0.16, s.footV - s.topV);
      if (plant?.height && !override) {
        const ease = 1 - Math.exp(-Math.min(.1, dt) / .10);
        lockedHeight += (plant.height - lockedHeight) * ease;
        // Settle one-cell contour noise quickly. Follow larger steps immediately.
        const delta = plant.foot - s.footV;
        s.footV += Math.abs(delta) > 1.1 / SCAN_SIZE ? delta : delta * (1 - Math.exp(-dt / .04));
      }
      s.topV = s.footV - lockedHeight;
    }
    const heightFrac = Math.max(0.16, s.footV - s.topV);
    const planeH = TARGET_HEIGHT_M / heightFrac;
    const aspect = state.srcW / Math.max(1, state.srcH);
    const planeW = planeH * aspect;
    // Plant feet cleanly at world (0, 0, 0) and top of head at y = TARGET_HEIGHT_M (2.01m)
    const posX = (0.5 - s.footU) * planeW;
    const posY = (s.footV - 0.5) * planeH;
    player.scale.set(planeW / BASE_PLANE_W, planeH / BASE_PLANE_H, 1);
    player.position.set(posX, posY, 0);
  }

  function swapPlayerTexture(tex) {
    if (typeof player === 'undefined' || !player) return;
    if (!state.defaultTex && player.material.map) {
      state.defaultTex = player.material.map;
    }
    if (state.liveTex && state.liveTex !== state.defaultTex && state.liveTex !== tex) {
      state.liveTex.dispose();
    }
    // The polished deck shader retains its own reference to the previous performer.
    if (typeof scenery !== 'undefined' && scenery) scenery.traverse(obj => {
      const face = obj.material?.uniforms?.face;
      if (face?.value === player.material.map) face.value = tex;
    });
    state.liveTex = tex;
    player.material.map = tex;
    player.material.needsUpdate = true;
    if (typeof invalidate === 'function') invalidate();
  }

  function cleanupActiveStream() {
    resetAlignment();
    generation++;
    clearTimeout(retryTimer);
    clearTimeout(staleTimer);
    lockedHeight = lastFrameAt = received = rejected = 0;
    spoutStatus = 'idle';
    sender = alphaStatus = '';
    matte=null;
    state.lastScanAt = -1;
    if (state.ws) {
      try { state.ws.close(); } catch {}
      state.ws = null;
    }
    state.spoutConnected = false;
    state.spoutFps = 0;
    if (state.mediaStream) {
      for (const tr of state.mediaStream.getTracks()) tr.stop();
      state.mediaStream = null;
    }
    if (state.videoEl) {
      try {
        state.videoEl.pause();
        if (state.videoEl.src && state.videoEl.src.startsWith('blob:')) URL.revokeObjectURL(state.videoEl.src);
        state.videoEl.srcObject = null;
        state.videoEl.removeAttribute('src');
      } catch {}
      state.videoEl = null;
    }
  }

  function applyChromaKeyToWorkCanvas(videoEl) {
    const w = videoEl.videoWidth || 1280;
    const h = videoEl.videoHeight || 720;
    if (workCanvas.width !== w || workCanvas.height !== h) {
      workCanvas.width = w;
      workCanvas.height = h;
    }
    workCtx.drawImage(videoEl, 0, 0, w, h);
    if (state.chromaKey) {
      const imgData = workCtx.getImageData(0, 0, w, h);
      const d = imgData.data;
      const thr = state.chromaThreshold;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255;
        const g = d[i + 1] / 255;
        const b = d[i + 2] / 255;
        const maxRB = Math.max(r, b);
        const greenDiff = g - maxRB;
        if (greenDiff > thr * 0.55 && g > 0.25) {
          const k = Math.min(1, (greenDiff - thr * 0.55) / Math.max(0.05, thr));
          d[i + 3] = Math.round((1 - k) * 255);
          // Despill green fringe on semi-transparent hair edges
          if (k > 0.05 && d[i + 3] > 0) d[i + 1] = Math.round(maxRB * 255);
        }
      }
      workCtx.putImageData(imgData, 0, 0);
    }
    return { w, h };
  }

  function bindStaticImage(img, label = '自訂透明立繪', mode = 'image') {
    cleanupActiveStream();
    const srcW = img.naturalWidth || img.width || 720;
    const srcH = img.naturalHeight || img.height || 1279;
    state.mode = mode;
    state.label = label;
    state.srcW = srcW;
    state.srcH = srcH;
    state.ready = true;
    state.smooth.valid = false;
    const tex = typeof texture === 'function' ? texture(img) : new THREE.CanvasTexture(img);
    swapPlayerTexture(tex);
    const scanned = scanAlphaSource(img, srcW, srcH);
    if (scanned && scanned.found) {
      state.bounds = scanned;
      applyBoundsToPlayer(0, true);
    }
    return getState();
  }

  function useDefault() {
    cleanupActiveStream();
    restoreDefault();
    return getState();
  }

  function restoreDefault() {
    state.ready = !!state.defaultTex;
    state.mode = 'default';
    state.label = '預設示範立繪';
    state.srcW = 720;
    state.srcH = 1279;
    state.smooth.valid = false;
    if (state.defaultTex) {
      swapPlayerTexture(state.defaultTex);
      const img = state.defaultTex.image;
      const scanned = scanAlphaSource(img, state.srcW, state.srcH);
      if (scanned && scanned.found) {
        state.bounds = scanned;
        applyBoundsToPlayer(0, true);
      }
    }
    return getState();
  }

  async function useFile(file) {
    if (!file) return getState();
    const request = generation;
    const isVideo = /^video\//i.test(file.type) || /\.(webm|mp4|mov)$/i.test(file.name);
    if (!isVideo) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      try { await img.decode(); } finally { URL.revokeObjectURL(url); }
      if (request !== generation) return getState();
      return bindStaticImage(img, file.name, 'image');
    }
    cleanupActiveStream();
    const token = generation;
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.src = URL.createObjectURL(file);
    await new Promise((resolve, reject) => {
      v.onloadeddata = resolve;
      v.onerror = () => reject(new Error('無法解碼影片檔案'));
    });
    await v.play().catch(() => {});
    if (token !== generation) { v.pause(); URL.revokeObjectURL(v.src); return getState(); }
    state.mode = 'video';
    state.label = file.name;
    state.videoEl = v;
    state.srcW = v.videoWidth || 1080;
    state.srcH = v.videoHeight || 1080;
    state.smooth.valid = false;
    state.ready = true;
    const tex = new THREE.VideoTexture(v);
    tex.colorSpace = THREE.NoColorSpace;
    swapPlayerTexture(tex);
    const scanned = scanAlphaSource(v, state.srcW, state.srcH);
    if (scanned && scanned.found) {
      state.bounds = scanned;
      applyBoundsToPlayer(0, true);
    }
    return getState();
  }

  async function useCamera(options = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('此瀏覽器環境不支援攝影機擷取');
    }
    cleanupActiveStream();
    const token = generation;
    const constraints = {
      audio: false,
      video: options.deviceId
        ? { deviceId: { exact: options.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        : { width: { ideal: 1920 }, height: { ideal: 1080 } }
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = stream;
    try { await v.play(); } catch (err) { stream.getTracks().forEach(t => t.stop()); throw err; }
    if (token !== generation) { stream.getTracks().forEach(t => t.stop()); return getState(); }
    state.mode = 'camera';
    state.label = options.label || '即時攝影機／虛擬攝影機';
    state.mediaStream = stream;
    state.videoEl = v;
    state.chromaKey = options.chromaKey !== false;
    state.srcW = v.videoWidth || 1280;
    state.srcH = v.videoHeight || 720;
    state.smooth.valid = false;
    state.ready = true;
    applyChromaKeyToWorkCanvas(v);
    const tex = typeof texture === 'function' ? texture(workCanvas) : new THREE.CanvasTexture(workCanvas);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    swapPlayerTexture(tex);
    const scanned = scanAlphaSource(workCanvas, state.srcW, state.srcH);
    if (scanned && scanned.found) {
      state.bounds = scanned;
      applyBoundsToPlayer(0, true);
    }
    return getState();
  }

  // Connects to local Spout2 RGBA WebSocket bridge (tools/spout-bridge.py or future Electron native bridge).
  // Binary frame format: [uint32LE width, uint32LE height, raw RGBA8 bytes (width * height * 4)]
  // Read and acknowledge local packets independently of expensive Three.js redraws.
  // At most one transferred packet plus the latest waiting frame. No FIFO of stale poses.
  // VTS can transmit RGB composited against a coloured matte even with zero alpha.
  // Inspect the actual transparent pixels and test whether partials fit that matte.
  // Never use hue as a transparency key. Keep opaque artwork and every alpha byte.
  function recoverVtsRGBA(packet) {
    if (!(packet instanceof ArrayBuffer) || packet.byteLength<12) return null;
    const head=new DataView(packet), w=head.getUint32(0,true), h=head.getUint32(4,true);
    if (!w||!h||w>8192||h>8192||w*h>16777216||packet.byteLength!==8+w*h*4) return null;
    const rgba=new Uint32Array(packet,8);
    let matte=0,votes=0,n=0;
    const stepX=Math.max(1,w>>5),stepY=Math.max(1,h>>5);
    for(let y=0;y<h;y+=stepY)for(let x=0;x<w;x+=stepX){
      const p=rgba[y*w+x];
      if(p>>>24)continue;
      n++;
      if(!votes)matte=p;
      votes+=p===matte?1:-1;
    }
    if(n<12||votes<n*.78)return null;
    const r=matte&255,g=matte>>8&255,b=matte>>16&255;
    const lower=(v,a)=>v*(255-a)/255;
    let checks=0,consistent=0;
    const stride=Math.max(1,Math.floor(rgba.length/80000));
    for(let i=0;i<rgba.length&&checks<192;i+=stride){
      const p=rgba[i],a=p>>>24;
      if(a<4||a>220)continue;
      const cr=(p&255)-lower(r,a),cg=(p>>8&255)-lower(g,a),cb=(p>>16&255)-lower(b,a);
      checks++;
      if(Math.min(cr,cg,cb)>=-4&&Math.max(cr,cg,cb)<=a+4)consistent++;
    }
    if(checks<4 || consistent<checks*.85)return null;
    const channel=(v,m,a)=>Math.min(255,Math.max(0,Math.round(m+(v-m)*255/a)));
    // Extend the recovered foreground by a texel under the zero-alpha fringe so
    // linear filtering at hair tips does not interpolate against a coloured border.
    for(let i=0;i<rgba.length;i++){
      const p=rgba[i],a=p>>>24;
      if(a===255)continue;
      if(!a){
        if(p===matte)rgba[i]=0;
        continue;
      }
      const c=channel(p&255,r,a)|(channel(p>>8&255,g,a)<<8)|(channel(p>>16&255,b,a)<<16);
      rgba[i]=c|(a<<24);
      if(i>=w && !(rgba[i-w]>>>24))rgba[i-w]=c;
      if(i+w<rgba.length && !(rgba[i+w]>>>24))rgba[i+w]=c;
      if(i%w && !(rgba[i-1]>>>24))rgba[i-1]=c;
      if((i+1)%w && !(rgba[i+1]>>>24))rgba[i+1]=c;
    }
    return [r,g,b];
  }
  function isVts(name) { return /^VTubeStudioSpout\d*$/i.test(name); }
  let matte=null;
  function requestLiveRepaint() {
    // Keep the console's round-robin thumbnail refresh. A new pose only needs PGM/PVW.
    if (typeof dirty==='boolean') dirty=true;
    else if (typeof invalidate==='function') invalidate();
  }
  // Independent lossless frames, opted in only after a v1 capability message.
  function expandSpout(packet) {
    if(!(packet instanceof ArrayBuffer)||packet.byteLength<8)return packet;
    const dv=new DataView(packet),flag=dv.getUint32(0,true);
    if(!(flag>>>31))return packet;
    const w=flag&0x7fffffff,h=dv.getUint32(4,true),n=w*h;
    if(!w||!h||w>8192||h>8192||n>16777216||packet.byteLength>8+4*n)return null;
    const decoded=new ArrayBuffer(8+4*n), out=new Uint32Array(decoded,8);
    const head=new DataView(decoded);
    head.setUint32(0,w,true);head.setUint32(4,h,true);
    const data=new Uint8Array(packet);
    let i=8,j=0,prev=0;
    while(i<data.length&&j<n){
      const code=data[i++];
      if(code<125){
        prev=(prev+(code/25|0)-2+(((code/5|0)%5-2)<<8)+((code%5-2)<<16))>>>0;
      }else if(code>=192){
        const d=((code-192)<<8)|data[i++];
        prev=(prev+(d>>9)-16+((((d>>4)&31)-16)<<8)+(((d&15)-8)<<16))>>>0;
      }else if(code>=130){
        const count=code===130?data[i++]|(data[i++]<<8):code-130;
        if(!count||j+count>n)return null;
        if(!prev)j+=count;
        else if(count>24){out.fill(prev,j,j+count);j+=count}
        else for(let k=0;k<count;k++)out[j++]=prev;
        continue;
      }else if(code===128){
        prev=((prev&0xff000000)|data[i++]|(data[i++]<<8)|(data[i++]<<16))>>>0;
      }else if(code===129){
        if(i+4>data.length)return null;
        prev=dv.getUint32(i,true);i+=4;
      }else return null;
      out[j++]=prev;
    }
    return i===data.length&&j===n?decoded:null;
  }
  function receiveWorker() {
    let vts=false;
    let socket, ack = false, busy = false, latest = null, incoming = 0;
    function flush() {
      if (!busy && latest) {
        const bytes=expandSpout(latest);
        latest=null;
        if(!bytes)return;
        busy=true;
        const corrected=vts?recoverVtsRGBA(bytes):null;
        postMessage({kind:'data',bytes,incoming,corrected},[bytes]);
      }
    }
    self.onmessage = ({data}) => {
      if (data === 'consumed') { busy=false;flush();return; }
      socket=new WebSocket(data);
      socket.binaryType='arraybuffer';
      socket.onopen=()=>postMessage({kind:'open'});
      socket.onclose=()=>{postMessage({kind:'close'});self.close()};
      socket.onmessage=({data})=>{
        if (typeof data==='string') {
          try {
            const msg=JSON.parse(data);
            // A queued packet predating this crop no longer matches its metadata.
            if(msg.sourceWidth)latest=null;
            ack=msg.ack===true;
            if(msg.sender)vts=isVts(msg.sender);
            if(msg.pack===1 && vts && socket.readyState===1)socket.send('pack1');
          } catch {}
          postMessage({kind:'data',bytes:data});return;
        }
        latest=data;
        incoming++;
        flush();
        if (ack && socket.readyState===1)socket.send('ack');
      };
    };
  }
  let packets = 0, sourceWidth = 0, sourceLeft = 0, gpuDropped = 0;
  // Electron imports SpoutDX handles into GPU-backed VideoFrames. No pixel buffer crosses IPC.
  function openGpuTransport(){
    // Match one texture to each render. Keep one or two spare frames to absorb
    // timing jitter, discard stale frames and close handles on a source switch.
    const queue=[];
    let surface=document.getElementById('stage');
    let lost=false;
    const drain=()=>{for(const m of queue)m.frame.close();queue.length=0};
    function contextLost(event){
      event.preventDefault();
      lost=true;
      window.StageGpu.receive(false);
      drain();
      // Release the old context's texture before Three rebuilds its state.
      if(state.liveTex?.userData?.stageGPU&&state.defaultTex)swapPlayerTexture(state.defaultTex);
      clearTimeout(staleTimer);
      state.ready=false;
      state.spoutFps=0;
      state.label='GPU 畫面中斷，等候恢復';
      spoutStatus='context-lost';
      gpuBounds=null;
    }
    function contextRestored(){
      if(!lost || pipe.readyState!==1)return;
      lost=false;
      spoutStatus='waiting';
      state.label='GPU 已恢復，等候 VTS 影格';
      window.StageGpu.receive(true);
      requestLiveRepaint();
    }
    function replaceSurface(){
      const next=document.getElementById('stage');
      if(!next||next===surface||pipe.readyState===3)return;
      surface?.removeEventListener('webglcontextlost',contextLost);
      surface?.removeEventListener('webglcontextrestored',contextRestored);
      surface=next;
      surface.addEventListener('webglcontextlost',contextLost);
      surface.addEventListener('webglcontextrestored',contextRestored);
      contextRestored();
    }
    const pipe={readyState:0,send(){},consume(){
      const m=queue.shift();
      if(m)pipe.onmessage({data:m.frame,native:m});
    },close(){
      if(this.readyState===3)return;
      this.readyState=3;
      drain();
      surface?.removeEventListener('webglcontextlost',contextLost);
      surface?.removeEventListener('webglcontextrestored',contextRestored);
      removeEventListener('stage-surface-replaced',replaceSurface);
      removeEventListener('message',onFrame);
      window.StageGpu.receive(false);
    }};
    const onFrame=event=>{
      const m=event.data;
      if(event.source!==window||event.origin!==location.origin||m?.type!=='elitesand-gpu-frame')return;
      if(!m.frame||!(m.frame instanceof VideoFrame))return;
      if(lost||pipe.readyState!==1){m.frame.close();return}
      // A 60 Hz desk can catch up after a single missed interval. Avoid
      // retaining a third large texture or a previous resolution.
      const limit = m.frame.displayWidth*m.frame.displayHeight <= 5000000 ? 3 : 2;
      if(queue.length && (queue[0].frame.displayWidth!==m.frame.displayWidth ||
         queue[0].frame.displayHeight!==m.frame.displayHeight)) drain();
      if(queue.length>=limit){
        gpuDropped++;
        const old=queue.shift();
        if(old.grid&&!queue[0].grid&&old.frame.displayWidth===queue[0].frame.displayWidth&&old.frame.displayHeight===queue[0].frame.displayHeight)
          queue[0].grid=old.grid;
        old.frame.close();
      }
      queue.push(m);
      requestLiveRepaint();
    };
    addEventListener('message',onFrame);
    surface?.addEventListener('webglcontextlost',contextLost);
    surface?.addEventListener('webglcontextrestored',contextRestored);
    addEventListener('stage-surface-replaced',replaceSurface);
    queueMicrotask(()=>{
      if(pipe.readyState===3)return;
      pipe.readyState=1;pipe.onopen();
      pipe.onmessage({data:JSON.stringify({sender:'VTubeStudioSpout'})});
      if(!lost)window.StageGpu.receive(true);
    });
    return pipe;
  }
  let gpuBounds=null, gpuSeq=0;
  function gpuInput(frame,meta){
    const w=frame.displayWidth,h=frame.displayHeight;
    if(!w||!h||w>8192||h>9216||w*h>33554432){frame.close();return null}
    if(meta.grid?.byteLength===SCAN_SIZE*SCAN_SIZE*4){
      const bytes=new Uint8Array(meta.grid.buffer||meta.grid,meta.grid.byteOffset||0,meta.grid.byteLength);
      gpuBounds=scanPacket(bytes,SCAN_SIZE,SCAN_SIZE,w,h);
    }
    if(!gpuBounds?.found){frame.close();return null}
    sourceWidth=w;sourceLeft=0;
    matte=meta.matte?[meta.matte>>16&255,meta.matte>>8&255,meta.matte&255]:null;
    packets++;gpuSeq=meta.seq;
    // This project's Three revision uses width/height to allocate its texture.
    if(!frame.width)Object.defineProperties(frame,{width:{value:w},height:{value:h}});
    if(!state.ready||w!==state.srcW||h!==state.srcH||!state.liveTex?.userData?.stageGPU){
      const tex=new THREE.Texture(frame);
      tex.userData.stageGPU=true;
      tex.colorSpace=THREE.NoColorSpace;
      tex.minFilter=tex.magFilter=THREE.LinearFilter;
      tex.generateMipmaps=false;tex.flipY=true;
      tex.addEventListener('dispose',()=>tex.image?.close());
      state.srcW=w;state.srcH=h;
      swapPlayerTexture(tex);
      lockedHeight=0;state.smooth.valid=false;spoutFpsTimer=performance.now();spoutFrameCounter=0;
    }else{
      const old=state.liveTex.image;state.liveTex.image=frame;old?.close();
    }
    return alignedBounds(baseline);
  }
  function openTransport(url) {
    if(window.StageGpu && url==='ws://127.0.0.1:17420/') {gpuBounds=null;gpuSeq=0;return openGpuTransport()}
    if (typeof Worker === 'undefined' || location.protocol!=='http:' || new URLSearchParams(location.search).has('direct'))
      return new WebSocket(url);
    const blob=URL.createObjectURL(new Blob([expandSpout.toString(),'\n',recoverVtsRGBA.toString(),'\n',isVts.toString(),'\n(',receiveWorker.toString(),')()'],{type:'text/javascript'}));
    const worker=new Worker(blob);
    URL.revokeObjectURL(blob);
    const pipe={
      readyState:0, close(){worker.terminate();this.readyState=3},
      send(){} // Worker acknowledges on receipt.
    };
    worker.onmessage=({data})=>{
      if (data.kind==='open') { pipe.readyState=1;pipe.onopen(); }
      if (data.kind==='close') { pipe.readyState=3;pipe.onclose(); }
      if (data.kind==='data') {
        try {
          if (data.incoming) packets=data.incoming;
          pipe.onmessage({data:data.bytes,corrected:data.corrected});
        } finally { if (data.incoming) worker.postMessage('consumed'); }
      }
    };
    worker.onerror=()=>{pipe.close();pipe.onclose()};
    worker.postMessage(url);
    return pipe;
  }
  function connectSpout(url = 'ws://127.0.0.1:17420') {
    const addr = new URL(url);
    if (addr.protocol !== 'ws:' || !['127.0.0.1','localhost','[::1]'].includes(addr.hostname)
        || addr.username || addr.password || addr.hash) throw Error('Spout2 僅接受本機連線');
    cleanupActiveStream();
    const token = generation;
    let delay = 400;
    function standby(status, label) {
      clearTimeout(staleTimer);
      if (state.liveTex !== state.defaultTex) restoreDefault();
      state.mode = 'spout';
      state.label = label;
      state.ready = false;
      state.spoutFps = 0;
      spoutStatus = status;
      spoutFrameCounter = lockedHeight = 0;
      spoutFpsTimer = performance.now();
      if (typeof invalidate === 'function') invalidate();
    }
    standby('connecting','Spout2 連線中');
    state.spoutUrl = addr.href;
    function open() {
      if (token !== generation) return;
      packets = sourceWidth = sourceLeft = gpuDropped = 0;
      let fullWidth=0, offset=null;
      const ws = state.ws = openTransport(addr.href);
      const current = () => state.ws === ws && token === generation;
      let ack = false;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        if (!current()) return;
        state.spoutConnected = true;
        delay = 400;
        standby('waiting','橋接已連線，等候 VTS 影格');
      };
      ws.onmessage = ({data,corrected,native}) => {
        if (!current()) return;
        if (typeof data === 'string') {
          try {
            const msg = JSON.parse(data);
            if (typeof msg.sender === 'string') sender = msg.sender.slice(0,100);
            if (Number.isInteger(msg.sourceWidth) && msg.sourceWidth>0 && msg.sourceWidth<=8192) {
              fullWidth = msg.sourceWidth;
              offset = Number.isInteger(msg.sourceLeft) && msg.sourceLeft>=0 ? msg.sourceLeft : null;
            }
            ack = msg.ack === true;
          } catch {}
          return;
        }
        try {
          const now = performance.now();
          let b;
          if(native){
            b=gpuInput(data,native);
            if(!b){
              rejected++;
              if(!state.ready&&spoutStatus!=='empty')standby('empty','來源全透明，等候角色');
              return;
            }
          }else{
          if (!(data instanceof ArrayBuffer) || data.byteLength < 12) { rejected++; return; }
          const dv = new DataView(data);
          const w = dv.getUint32(0,true), h = dv.getUint32(4,true);
          if (!w || !h || w > 8192 || h > 8192 || w*h > 16777216 || data.byteLength !== 8+w*h*4) {
            rejected++; return;
          }
          matte=corrected===undefined&&isVts(sender)?recoverVtsRGBA(data):corrected||null;
          const bytes = new Uint8Array(data,8);
          b = scanPacket(bytes,w,h);
          if (!b.found) {
            rejected++;
            if (!state.ready && spoutStatus !== 'empty') standby('empty','來源全透明，等候角色');
            return;
          }
          // Commit crop metadata only with an accepted frame. A legacy
          // cropped stream without a true offset cannot be mapped safely.
          sourceWidth=fullWidth>=w?fullWidth:w;
          sourceLeft=sourceWidth===w?0:offset!==null&&offset+w<=sourceWidth?offset:null;
          if (!state.ready || w !== state.srcW || h !== state.srcH) {
            state.srcW = w; state.srcH = h;
            const tex = new THREE.DataTexture(bytes,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);
            tex.colorSpace = THREE.NoColorSpace;
            tex.minFilter = tex.magFilter = THREE.LinearFilter;
            tex.flipY = true;
            tex.generateMipmaps = false;
            swapPlayerTexture(tex);
            lockedHeight = 0;
            state.smooth.valid = false;
            spoutFpsTimer = now;
            spoutFrameCounter = 0;
          } else state.liveTex.image.data = bytes;
          }
          calibrate(b,now);
          state.bounds = b;
          state.liveTex.needsUpdate = true;
          state.ready = true;
          lastFrameAt = now;
          state.label = (sender || 'Spout2') + (alphaStatus === 'opaque' ? ' · 無透明背景' : b.footV >= 0.999 ? ' · 下緣裁切' : ' · 已收到角色');
          spoutStatus = 'live';
          received++;
          spoutFrameCounter++;
          if (now-spoutFpsTimer >= 1000) {
            state.spoutFps = Math.round(spoutFrameCounter*1000/(now-spoutFpsTimer));
            spoutFrameCounter = 0;
            spoutFpsTimer = now;
          }
          clearTimeout(staleTimer);
          staleTimer = setTimeout(() => {
            if (current()) standby('stalled','影格中斷，等候角色恢復');
          },1500);
          requestLiveRepaint();
        } finally {
          if (ack && ws.readyState === WebSocket.OPEN) ws.send('ack');
        }
      };
      ws.onclose = () => {
        if (!current()) return;
        state.spoutConnected = false;
        standby('retrying','橋接未連線，重試中');
        retryTimer = setTimeout(open,delay);
        delay = Math.min(delay*2,4000);
      };
    }
    open();
    return getState();
  }

  function tick(nowSec) {
    state.ws?.consume?.();
    const dt = state.lastTickAt < 0 ? 0.033 : Math.min(0.2, Math.max(0.001, nowSec - state.lastTickAt));
    state.lastTickAt = nowSec;
    if (state.mode === 'camera' && state.videoEl && state.videoEl.readyState >= 2) {
      const { w, h } = applyChromaKeyToWorkCanvas(state.videoEl);
      state.srcW = w;
      state.srcH = h;
      if (state.liveTex) state.liveTex.needsUpdate = true;
      requestLiveRepaint();
    }
    if (state.mode === 'video' && state.videoEl && state.videoEl.readyState >= 2) {
      requestLiveRepaint();
    }
    // Periodically scan downsampled alpha silhouette (~8Hz) for live moving sources
    const isLive = state.mode === 'video' || state.mode === 'camera';
    if (isLive && (state.lastScanAt < 0 || nowSec - state.lastScanAt >= 0.125)) {
      state.lastScanAt = nowSec;
      const src = state.mode === 'video' ? state.videoEl : workCanvas;
      const scanned = scanAlphaSource(src, state.srcW, state.srcH);
      if (scanned && scanned.found) state.bounds = scanned;
    }
    if (state.ready && state.bounds.found) {
      applyBoundsToPlayer(dt, false);
    }
  }

  function initDefaultFromPlayer() {
    if (typeof player === 'undefined' || !player || !player.material?.map?.image) return;
    state.defaultTex = player.material.map;
    const img = state.defaultTex.image;
    state.srcW = img.naturalWidth || img.width || 720;
    state.srcH = img.naturalHeight || img.height || 1279;
    const scanned = scanAlphaSource(img, state.srcW, state.srcH);
    if (scanned && scanned.found) {
      state.bounds = scanned;
      applyBoundsToPlayer(0, true);
    }
    state.ready = true;
  }

  function getState() {
    return {
      mode: state.mode,
      label: state.label,
      ready: state.ready,
      srcW: state.srcW,
      srcH: state.srcH,
      chromaKey: state.chromaKey,
      spoutConnected: state.spoutConnected,
      spoutFps: state.spoutFps,
      spoutStatus, sender, alphaStatus, received, rejected, packets, gpuSeq:state.liveTex?.userData?.stageGPU?gpuSeq:0, matte:matte?.slice()||null,
      gpuDropped,
      sourceWidth: state.mode === 'spout' && sourceWidth || state.srcW,
      sourceLeft: state.mode === 'spout' && state.ready ? sourceLeft : 0,
      bottomEdge: state.mode === 'spout' && state.ready && state.bounds.footV >= 0.999,
      frameAgeMs: lastFrameAt ? Math.round(performance.now() - lastFrameAt) : null,
      calibration: state.mode === 'spout' ? calibrationState() : null,
      bounds: { ...state.bounds },
      smooth: { ...state.smooth }
    };
  }

  window.PerformerSource = {
    initDefaultFromPlayer,
    useDefault,
    bindStaticImage,
    useFile,
    useCamera,
    connectSpout,
    setSpoutCalibration,
    setStageStability,
    disconnect: useDefault,
    setChromaKey(enabled, threshold) {
      state.chromaKey = Boolean(enabled);
      if (typeof threshold === 'number') state.chromaThreshold = Math.max(0.08, Math.min(0.65, threshold));
    },
    tick,
    getBounds: () => ({ ...state.bounds }),
    getState
  };
})();
