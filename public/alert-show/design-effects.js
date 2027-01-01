/* Reusable stage layers. The engine supplies drawing primitives and a seeded R().
   Derive every frame from the layer clock, including editor seeks and replay. */
(function () {
  'use strict';

  const tau = 2 * Math.PI;
  const count = (l, fallback, max, min = 1) => clamp(Math.round(l.count ?? fallback), min, max);
  const rainbow = (i, n, time) => 'hsl(' + (i * 360 / n + time * 130) + ',100%,68%)';
  const foam = '#8fd6ff', water = '#1f74e0';

  function ocean(ctx, l, time, power) {
    // Use a consistent wavelength, including in a shallow foreground strip.
    const n = count(l, 3, 6), sy = Math.min(l.w / W, l.h / 220), h = l.h / sy;
    ctx.scale(l.w / W, sy);
    const crest = l.color || foam, deep = l.color2 || water;
    const step = Math.min(42, (h - 90) / n);
    for (let i = 0; i < n; i++) {
      const z = i / Math.max(1, n - 1);
      const col = ctx.createLinearGradient(0, 0, 0, 32 + i * step + 90);
      col.addColorStop(0, crest);
      col.addColorStop(1, deep);
      seaLayer(ctx, time, 30 + i * step, {
        col, col2: deep, amp: (11 + 9 * z) * power, wl: 238 - 67 * z, sp: 1.1 + z,
        ph: (n - i) * 1.1, bottom: h + 12, lw: 4 + 3 * z, band: 50,
      });
    }
    ctx.fillStyle = '#ffffff';
    const alpha = ctx.globalAlpha * power;
    for (let i = 0; i < 44; i++) {
      const x = R(i, 4) * W + Math.sin(i + time * 2) * 30;
      const y = 60 + R(i, 3) * (h - 60);
      ctx.globalAlpha = alpha * (0.19 + 0.13 * Math.sin(time * 3 + i));
      ctx.beginPath();
      ctx.ellipse(x, y, 9 + 55 * R(i, 2), 1.5 + R(i, 5) * 2, 0, 0, tau);
      ctx.fill();
    }
  }

  // The bundled ship has deck coordinates for crew. Other artwork keeps
  // its own aspect ratio, with no assumptions about a waterline or a deck.
  function sprite(l, image) {
    const useShip = l.effect === 'particles' ? l.icon === 'ship' && !image : !l.icon || l.icon === 'ship';
    const native = useShip && typeof SHIP !== 'undefined' && SHIP;
    const img = native || image;
    if (!img || img.complete === false) return null;
    const w = img.naturalWidth ?? img.videoWidth ?? img.width;
    const h = img.naturalHeight ?? img.videoHeight ?? img.height;
    if (!(w > 0 && h > 0)) return null;
    return { img, aspect: w / h, crew: native ? clamp(Math.round(l.crew ?? 0), 0, 2) : 0, native };
  }

  function floatArt(ctx, art, x, y, h, time, phase, power, front, tilt = 0) {
    const roll = Math.sin(time * 1.7 + phase) * 0.035;
    const bob = Math.sin(time * 2.2 + phase) * h * 0.018;
    if (art.native) {
      // shipV2 already contributes one unit of bob and roll.
      shipV2(ctx, x, y + h * (SHIP_GEO.water - 0.5) + bob * (power - 1), h, time, {
        ph: phase, rot: tilt + roll * (power - 1), crew: front ? art.crew : 0,
      });
    } else {
      const w = art.aspect * h;
      ctx.save();
      ctx.translate(x, y + bob * power);
      ctx.rotate(tilt + roll * power);
      ctx.drawImage(art.img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  // Ship crews include ten outline passes per mascot. For repeated small
  // ships, paint that deck just once per frame, then bob each hull separately.
  const decks = new Map();
  function crewArt(ctx, art, time, h, seats) {
    if (!art.crew || seats < 2 || !MASCOT) return art;
    const m = ctx.getTransform(), pixels = h * Math.hypot(m.c, m.d);
    if (pixels > 512) return art;
    const size = pixels <= 110 ? 128 : pixels <= 220 ? 256 : 512;
    let tile = decks.get(size);
    if (!tile) {
      tile = document.createElement('canvas');
      tile.width = Math.round(size * art.aspect);
      tile.height = size;
      decks.set(size, tile);
    }
    const c = tile.getContext('2d');
    c.clearRect(0, 0, tile.width, size);
    shipV2(c, tile.width / 2, size * (SHIP_GEO.water - Math.sin(time * 2.2) * 0.018), size, time, {
      crew: art.crew, rot: -Math.sin(time * 1.7) * 0.035,
    });
    return { img: tile, aspect: art.aspect };
  }

  function fleet(ctx, l, time, power, t, image) {
    const art = sprite(l, image);
    if (!art) return;
    const n = count(l, 18, 60), rows = clamp(Math.round(l.rows ?? 3), 1, Math.min(n, 6));
    const grow = l.grow ?? 1.6;
    const fade = l.order === 'near' || l.order === 'far';
    const ramp = fade ? Math.min(grow * 0.35, Math.max(0.2, grow * 1.6 / n)) : Math.min(grow * 0.35, 0.18);
    const k = grow > 0 ? clamp(t / grow) : 1;
    const clock = grow && l.curveGrow && l.curveGrow !== 'linear'
      ? grow * clamp(window.AlertDesign?.ease?.(l.curveGrow, k) ?? k) : t;
    // Distribute extra seats to the back rows. Reserve every seat from frame
    // one so that existing ships never jump when the next ship appears.
    let near = Math.min(l.h / (1.04 + 0.5 * (rows - 1)), l.w * rows / (n * art.aspect) * (rows > 1 ? 1.24 : 0.95));
    const layout = [];
    let left = n;
    for (let row = 0; row < rows; row++) {
      const z = rows === 1 ? 1 : row / (rows - 1);
      const weight = 1.8 - z * 0.8;
      const seats = clamp(Math.round(left * weight * 2 / ((1 + weight) * (rows - row))), 1, left - (rows - row - 1));
      left -= seats;
      const cell = l.w / seats, depth = fade ? 0.48 + z * 0.52 : 0.56 + z * 0.44;
      if (fade) near = Math.min(near, cell * 0.97 / (art.aspect * depth));
      layout.push({ z, seats, left, cell, depth });
    }
    const y0 = rows === 1 ? l.h / 2 : near * 0.31 + l.h * 0.02;
    const y1 = l.h * 0.97 - near / 2;
    const alpha = ctx.globalAlpha;
    for (const { z, seats, left, cell, depth } of layout) {
      const size = Math.min(near * depth, cell * 0.97 / art.aspect);
      const y = y0 + (y1 - y0) * z;
      const front = z === 1;
      let boat = front ? crewArt(ctx, art, time, size, seats) : art;
      if (fade && seats > 1 && (!front || !art.crew)) {
        const img = smallImage(ctx, art, size * Math.max(1, art.aspect));
        if (img !== art.img) boat = { img, aspect: art.aspect };
      }
      for (let i = 0; i < seats; i++) {
        // Keep paint order and motion independent of the reveal direction.
        const d = i * 2 + 1 - seats, rank = Math.abs(d) - (d < 0 ? 1 : 0);
        const index = left + rank;
        const place = l.order === 'far' ? n - left - seats + rank : index;
        const start = (grow - ramp) * place / Math.max(1, n - 1);
        if (grow && place && clock <= start) continue;
        const progress = grow && place ? clamp((clock - start) / ramp) : 1;
        if (fade) ctx.globalAlpha = alpha * progress;
        const h = size * (fade ? 0.76 + 0.24 * eo(progress) : eback(progress, 1.6));
        const drift = Math.sin(time * 1.3 + index) * Math.min(cell * 0.013, h * 0.04) * power;
        floatArt(ctx, boat, cell * (i + 0.5) + drift, y + (size - h) * 0.43, h, time, index * 1.79, power, front);
      }
    }
  }

  function wave(ctx, l, time, power, t, image) {
    const grow = l.grow ?? 0.85, k = grow > 0 ? clamp(t / grow) : 1;
    const w = l.w * H / l.h, edge = w + 500 - (w + 1200) * (k * k * (3 - 2 * k));
    ctx.scale(l.h / H, l.h / H);
    const crest = l.color || foam, deep = l.color2 || water;
    ctx.save();
    // A quarter-turn puts the crests on the left edge of the advancing water.
    ctx.translate(edge, 0);
    ctx.transform(0, 1, 1, 0, 0, 0);
    const shared = { x0: -90, x1: H + 90, bottom: w + 850, lw: 12, band: 128 };
    seaLayer(ctx, time, 0, { ...shared, col: crest, col2: deep, amp: 54 * power, wl: 480, sp: 5.2, ph: 1.2 });
    seaLayer(ctx, time, 125, { ...shared, col: deep, col2: 'rgba(0,15,98,0.18)', amp: 65 * power, wl: 420, sp: 6.4 });
    ctx.restore();

    const n = count(l, 5, 16, 0), art = n && sprite(l, image);
    if (art && edge > -650) {
      const slot = H / n;
      const near = Math.min(440, 445 / art.aspect, slot * 1.42);
      const boat = crewArt(ctx, art, time, near, Math.ceil(n / 2));
      for (let i = 0; i < n; i++) {
        const front = i % 2 === 0, h = front ? near : Math.min(near, slot * 1.12);
        floatArt(ctx, front ? boat : art, edge + 100 + (i % 2) * 206, (i + 0.5) * slot, h, time, i * 1.7, power, front, -0.22);
      }
    }
    const alpha = ctx.globalAlpha * power;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 30; i++) {
      const phase = (R(i, 11) + time * (1.2 + R(i, 12))) % 1;
      ctx.globalAlpha = alpha * (1 - phase);
      ctx.beginPath();
      ctx.arc(edge - 20 - phase * 310, R(i, 14) * H, (1 - phase) * 22 + 4, 0, tau);
      ctx.fill();
    }
    const span = w + 720;
    for (let i = 0; i < 28; i++) {
      const x = Math.max(0, edge + 250) + (R(i, 21) * span + time * 2500) % span - 240;
      if (x < edge + 215) continue;
      ctx.globalAlpha = alpha * (0.2 + 0.4 * R(i, 22));
      ctx.beginPath();
      ctx.roundRect(x, H * R(i, 23), 180 + 480 * R(i, 24), 4 + 8 * R(i, 25), 6);
      ctx.fill();
    }
  }

  function clouds(ctx, l, time, power) {
    const n = count(l, 4, 30), size = Math.min(l.w / (355 * Math.sqrt(n)), l.h / (210 * Math.pow(n, 0.36)));
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? 1 : i / (n - 1);
      const scale = size * (0.46 + z * 0.54), pad = scale * 174;
      const phase = ((i + 0.5) / n + time * (0.016 + 0.012 * z)) % 1;
      const x = n === 1 ? l.w / 2 : phase * (l.w + 2 * pad) - pad;
      const y = scale * 110 + (l.h - scale * 198) * (n === 1 ? 0.5 : R(i, 3));
      cloudV2(ctx, x, y + Math.sin(time + i) * 8 * scale, scale, (0.66 + z * 0.34) * power);
    }
  }

  // Cache the soft angular falloff instead of blurring a full stage every frame.
  // The atlas is independent of layer size, clock and canvas position.
  const wheels = new Map();
  function wheel(n, softness, color) {
    const key = n + ':' + softness + ':' + color;
    if (wheels.has(key)) return wheels.get(key);
    const tile = document.createElement('canvas');
    tile.width = tile.height = 768;
    const c = tile.getContext('2d');
    const shift = softness ? (color ? -0.25 : -0.21) * tau / n : 0;
    const g = c.createConicGradient(shift, 384, 384);
    for (let i = 0; i < n; i++) {
      const hue = i * 360 / n;
      if (softness) {
        const opacity = color ? 1 : i % 2 ? 0.93 : 0.57;
        const edge = color ? 0.25 + 0.25 * softness : 0.34 + 0.16 * softness;
        const core = (color ? 0.25 : 0.14) * (1 - softness);
        const band = (x, alpha) => {
          const value = opacity * alpha;
          const col = color ? color + Math.round(value * 255).toString(16).padStart(2, '0')
            : 'hsla(' + hue + ',100%,62%,' + value + ')';
          g.addColorStop((i + 0.5 + x) / n, col);
        };
        // Sample a smooth edge on each side of the shaft.
        for (let j = 4; j >= -4; j--) {
          const u = Math.abs(j) / 4;
          band((j >= 0 ? -1 : 1) * (core + (edge - core) * u), 1 - u * u * (3 - 2 * u));
          if (j === 0 && core) band(core, 1);
        }
        continue;
      }
      const clear = 'hsla(' + hue + ',100%,62%,0)';
      const fill = 'hsla(' + hue + ',100%,62%,' + (i % 2 ? 0.93 : 0.57) + ')';
      g.addColorStop(i / n, clear);
      g.addColorStop((i + 0.15) / n, fill);
      g.addColorStop((i + 0.43) / n, fill);
      g.addColorStop((i + 0.63) / n, clear);
    }
    c.fillStyle = g;
    c.fillRect(0, 0, 768, 768);
    if (softness) {
      const glow = c.createRadialGradient(384, 384, 0, 384, 384, 360);
      glow.addColorStop(0, color || '#fff9d8');
      glow.addColorStop(0.28, color ? color + '40' : '#fffffd40');
      glow.addColorStop(1, 'transparent');
      c.globalAlpha = softness * 0.87;
      c.fillStyle = glow;
      c.fillRect(0, 0, 768, 768);
    }
    if (wheels.size >= 4) wheels.delete(wheels.keys().next().value);
    wheels.set(key, tile);
    return tile;
  }

  let softLight;
  function rays(ctx, l, time, power) {
    // Diffuse light needs no high-frequency detail. Composite at preview
    // resolution before upscaling, leaving the sharp-beam path unchanged.
    if (l.softness > 0 && l.multi && Math.abs(ctx.getTransform().a) > 0.65) {
      if (!softLight) {
        softLight = document.createElement('canvas');
        softLight.width = W / 2;
        softLight.height = H / 2;
      }
      const c = softLight.getContext('2d');
      c.clearRect(0, 0, softLight.width, softLight.height);
      c.save();
      c.scale(0.5, 0.5);
      beams(c, l, time, power);
      c.restore();
      ctx.drawImage(softLight, 0, 0, W, H);
    } else beams(ctx, l, time, power);
  }

  function beams(ctx, l, time, power) {
    const n = count(l, 36, 96), angle = time * 0.73;
    const cx = W * (l.focusX ?? 50) / 100, cy = H * (l.focusY ?? 50) / 100;
    const reach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    const color = l.multi === false ? l.color || '#ffe14a' : '';
    const softness = clamp((l.softness ?? 0) / 100);
    ctx.globalAlpha *= power;
    if (color && !softness) {
      // A single 180-degree beam cannot be drawn as a triangle.
      if (n === 1) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, reach + 1, angle, angle + Math.PI);
        ctx.fill();
      } else {
        const length = Math.max(1200, (reach + 1) / Math.cos(Math.PI / (n * 2)));
        godRays(ctx, cx, cy, n, color, angle, length, 0.5, 0);
      }
      return;
    }
    if (!color) {
      rainbowBaseV2(ctx, cx, cy);
      ctx.globalCompositeOperation = 'overlay';
    }
    const radius = Math.max(1120, reach + 16);
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.drawImage(wheel(n, softness, color), -radius, -radius, radius * 2, radius * 2);
  }

  function lines(ctx, l, time, power) {
    const col = l.multi ? rainbow(0, 1, time) : l.color || '#ffffff';
    ctx.globalAlpha *= power;
    speedLines(ctx, CX, CY, count(l, 90, 240), 500, col, Math.floor(time * 24), 0, 0.4 + power * 0.65);
  }

  // Unit paths share a centre and a one-pixel diameter before scaling.
  const marks = new Map();
  function mark(kind) {
    if (marks.has(kind)) return marks.get(kind);
    const path = new Path2D();
    if (kind === 'heart') {
      path.moveTo(0, 0.47);
      path.bezierCurveTo(-0.16, 0.31, -0.50, 0.10, -0.50, -0.18);
      path.bezierCurveTo(-0.50, -0.51, -0.14, -0.55, 0, -0.32);
      path.bezierCurveTo(0.14, -0.55, 0.50, -0.51, 0.50, -0.18);
      path.bezierCurveTo(0.50, 0.10, 0.16, 0.31, 0, 0.47);
    } else if (kind === 'star' || kind === 'spark') {
      const points = kind === 'star' ? 10 : 8;
      for (let i = 0; i < points; i++) {
        const a = i * tau / points - Math.PI / 2;
        const r = i % 2 ? (kind === 'star' ? 0.23 : 0.086) : 0.5;
        path.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      path.closePath();
    } else if (kind === 'square') {
      path.rect(-0.5, -0.5, 1, 1);
    } else {
      path.arc(0, 0, 0.5, 0, tau);
      if (kind === 'ring') {
        path.moveTo(0.36, 0);
        path.arc(0, 0, 0.36, 0, tau, true);
      }
    }
    marks.set(kind, path);
    return path;
  }

  // Downsample a large still once per target size. Never snapshot live frames.
  const thumbnails = new WeakMap();
  function smallImage(ctx, art, size) {
    const image = art.img;
    if (!art.native && !image.naturalWidth) return image;
    const m = ctx.getTransform();
    const scale = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
    const pixels = 2 ** Math.ceil(Math.log2(Math.max(32, size * scale * 1.2)));
    const longest = Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height);
    if (pixels > 512 || longest <= pixels) return image;
    let sizes = thumbnails.get(image);
    if (!sizes || sizes.src !== image.currentSrc) {
      sizes = { src: image.currentSrc };
      thumbnails.set(image, sizes);
    }
    if (sizes[pixels]) return sizes[pixels];
    const tile = document.createElement('canvas');
    tile.width = Math.max(1, Math.round(pixels * Math.min(1, art.aspect)));
    tile.height = Math.max(1, Math.round(pixels / Math.max(1, art.aspect)));
    const c = tile.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, tile.width, tile.height);
    sizes[pixels] = tile;
    return tile;
  }

  // Integrate from each particle's deterministic birth state. Fixed steps plus
  // a final partial step give identical paths after seeking or changing frame rate.
  // Cap work per live particle and reuse a small trail buffer for the entire pass.
  function fieldPath(l, age, x, y, vx, vy, sizeFactor, trace) {
    const a = l.particles, f = l.field;
    const cx = l.w * f.focusX / 100, cy = l.h * f.focusY / 100;
    const restitution = f.bounce/100;
    const step = Math.max(1/60, a.life/240);
    const n = Math.ceil(age/step), damping = Math.exp(-f.drag*step);
    const keep = f.trail && f.tail ? Math.min(n, Math.ceil(f.trail/step)) : 0;
    const stride = Math.max(1, Math.ceil(keep/16));
    let points = 0;
    for (let j=0; j<n; j++) {
      if (n-j <= keep && (n-j-1) % stride === 0) {
        trace[points++] = x; trace[points++] = y;
      }
      const dt = j === n-1 ? age-j*step : step;
      const drag = j === n-1 ? Math.exp(-f.drag*dt) : damping;
      const dx = x-cx, dy = y-cy, d = Math.sqrt(dx*dx + dy*dy);
      const influence = (f.radius ? Math.max(0,1-d/f.radius) : 1) / Math.max(16,d);
      const ax = a.wind - (dx*f.pull + dy*f.vortex)*influence;
      const ay = a.gravity + (dx*f.vortex - dy*f.pull)*influence;
      x += (vx + ax*dt/2)*dt;
      y += (vy + ay*dt/2)*dt;
      vx = (vx + ax*dt)*drag;
      vy = (vy + ay*dt)*drag;
      if (f.bounds === 'none') continue;
      const radius = (a.size + (a.sizeEnd-a.size)*(j*step+dt)/a.life)*sizeFactor/2;
      const rx = Math.min(radius,l.w/2), ry = Math.min(radius,l.h/2);
      if (f.bounds === 'box') {
        if (x < rx) { x = Math.min(l.w-rx, rx+(rx-x)*restitution); vx = Math.abs(vx)*restitution; }
        else if (x > l.w-rx) { x = Math.max(rx, l.w-rx-(x-l.w+rx)*restitution); vx = -Math.abs(vx)*restitution; }
        if (y < ry) { y = Math.min(l.h-ry, ry+(ry-y)*restitution); vy = Math.abs(vy)*restitution; }
      }
      if (y > l.h-ry) {
        y = l.h-ry-(y-l.h+ry)*restitution;
        if (f.bounds === 'box') y = Math.max(ry,y);
        vy = -Math.abs(vy)*restitution;
      }
    }
    return { x, y, points };
  }

  function drawTail(ctx, trace, state, size, color) {
    if (!state.points || !size) return;
    ctx.save();
    const ink = ctx.createLinearGradient(trace[0], trace[1], state.x, state.y);
    ink.addColorStop(0, 'transparent');
    ink.addColorStop(1, color);
    ctx.globalAlpha *= 0.74;
    ctx.lineWidth = size;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.moveTo(trace[0], trace[1]);
    for (let i=2; i<state.points; i+=2) ctx.lineTo(trace[i],trace[i+1]);
    ctx.lineTo(state.x,state.y);
    ctx.stroke();
    ctx.restore();
  }

  function particles(ctx, l, time, power, image, step=1) {
    const a = l.particles;
    if (!a || !power) return;
    const burst = a.mode === 'burst', n = count(l, 60, 240);
    const life = a.life, interval = burst && a.interval > 0 ? Math.max(a.interval, 0.0001) : 0;
    // Each index has a permanent birth time and random channels. Only visit
    // births that can still be alive, regardless of how far playback seeks.
    let first = 0, end = n, stride = 1;
    if (!burst) {
      end = Math.floor(time * n / life + 1e-9) + 1;
      first = Math.max(0, end - n);
    } else if (interval) {
      first = n * Math.max(0, Math.floor((time - life) / interval + 1e-9) + 1);
      end = n * (Math.floor(time / interval + 1e-9) + 1);
      // At extreme overlap, sample a stable subset of the repeated volleys.
      // Always emit the complete initial burst, even for sub-frame intervals.
      stride = Math.ceil(Math.ceil(life / interval) * n / 480);
      if (first > n) first = n + Math.ceil((first - n) / stride) * stride;
    } else if (time >= life) return;
    if (first >= end) return;

    const seed = a.seed, vary = a.vary / 100, fade = a.fade / 100;
    const ox = l.w * a.originX / 100, oy = l.h * a.originY / 100;
    const sx = l.w * a.spreadX / 100, sy = l.h * a.spreadY / 100;
    const alpha = ctx.globalAlpha * power;
    const from = parseInt((l.color || '#ffdd6a').slice(1), 16), to = parseInt((l.color2 || '#fd3268').slice(1), 16);
    let path, tile, dw, dh;
    if (a.kind === 'image') {
      const art = sprite(l, image);
      if (!art) return;
      tile = smallImage(ctx, art, Math.max(a.size, a.sizeEnd) * (1 + vary));
      dw = Math.min(1, art.aspect);
      dh = 1 / Math.max(1, art.aspect);
    } else path = mark(a.kind);
    if (a.blend === 'add') ctx.globalCompositeOperation = 'lighter';
    const trace = l.field && new Float64Array(32);
    // Keep the original particle IDs and birth times, including after a change
    // of load. Never suppress a small emitter or double-sample overlapping bursts.
    const hop=stride===1?Math.min(n,step):1;
    first=Math.ceil(first/hop)*hop;
    for (let i = first; i < end; i += stride===1?hop:i<n?1:stride) {
      const born = burst ? Math.floor(i / n) * interval : i * life / n;
      const age = Math.max(0, time - born), q = age / life;
      const angle = (a.direction + (R(i, seed) - 0.5) * a.cone) * Math.PI / 180;
      const speed = 1 + (2 * R(i, seed + 1) - 1) * vary;
      const distance = a.velocity * age * speed;
      const x0 = ox + (R(i, seed + 2) - 0.5) * sx, y0 = oy + (R(i, seed + 3) - 0.5) * sy;
      const sizeFactor = 1 + (2 * R(i, seed + 4) - 1) * vary;
      const size = (a.size + (a.sizeEnd - a.size) * q) * sizeFactor;
      if (size < 0.01) continue;
      const state = l.field && fieldPath(l, age, x0, y0, Math.cos(angle)*a.velocity*speed,
        Math.sin(angle)*a.velocity*speed, sizeFactor, trace);
      const x = state ? state.x : x0 + Math.cos(angle) * distance + a.wind * age * age / 2;
      const y = state ? state.y : y0 + Math.sin(angle) * distance + a.gravity * age * age / 2;
      if (!state?.points && (x < -size || x > l.w + size || y < -size || y > l.h + size)) continue;
      ctx.save();
      ctx.globalAlpha = alpha * (fade ? clamp((1 - q) / fade) : 1);
      if (!tile) {
        if (l.multi) ctx.fillStyle = rainbow(R(i, seed + 5), 1, age);
        else {
          const r = Math.round((from >> 16) * (1 - q) + (to >> 16) * q);
          const g = Math.round((from >> 8 & 255) * (1 - q) + (to >> 8 & 255) * q);
          const b = Math.round((from & 255) * (1 - q) + (to & 255) * q);
          ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
        }
      }
      if (state?.points) drawTail(ctx, trace, state, l.field.tail*size/100, tile ? l.color : ctx.fillStyle);
      ctx.translate(x, y);
      if (a.spin) ctx.rotate(a.spin * age * Math.PI / 180);
      if (tile) {
        ctx.drawImage(tile, -size * dw / 2, -size * dh / 2, size * dw, size * dh);
      } else {
        ctx.scale(size, size);
        ctx.fill(path);
      }
      ctx.restore();
    }
  }

  function shower(ctx, l, time, power) {
    const paper = l.effect === 'confetti';
    const n = count(l, paper ? 160 : 72, 240);
    const colors = l.multi === false ? [l.color || '#ffffff', l.color2 || '#ffc762']
      : ['#ffe27a', '#fff4a6', '#ff5a8c', '#ffffff', '#69eaff', '#86f79b'];
    ctx.globalAlpha *= power;
    // The primitives contain a single volley. Only adjacent volleys can
    // still be on screen, so a long layer costs the same as a short one.
    const period = paper ? 2.2 : 1.24, now = time + (paper ? 0.82 : 0.34);
    const current = Math.floor(now / period);
    for (let i = Math.max(0, current - 2); i <= current; i++) {
      const start = i * period;
      if (paper) confetti(ctx, now, start, n, colors, (i % 19) * 6 + 1);
      else coinFountain(ctx, now, start, start + period, n);
    }
  }

  function fireworks(ctx, l, time, power) {
    const n = count(l, 6, 18), interval = Math.min(1.25, 3.2 / n);
    const now = time + 0.08;
    for (let i = Math.max(0, Math.ceil((now - 1.1) / interval)); i <= Math.floor(now / interval); i++) {
      const age = now - i * interval;
      const x = n === 1 ? CX : 260 + ((i * 0.618034 + 0.22) % 1) * (W - 520);
      const y = n === 1 ? CY - 40 : 240 + R(i, 2) * (H - 555);
      const scale = (0.55 + 0.58 * power) * (0.8 + R(i, 3) * 0.45);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      if (l.multi !== false) {
        fireworksAt(ctx, age, [[0, 0, 0, R(i, 4) * 360]]);
      } else {
        const q = age / 1.1, color = l.color || '#ffcf78';
        ctx.globalAlpha *= (1 - q) * power;
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineWidth = 5 - q * 4;
        ctx.beginPath();
        for (let j = 0; j < 54; j++) {
          const angle = (j + R(j, i)) * tau / 54;
          const radius = (220 + 128 * R(j, 6)) * eo(q);
          const dx = Math.cos(angle), dy = Math.sin(angle), tail = 45 * (1 - q);
          ctx.moveTo(dx * radius, dy * radius + q * q * 174);
          ctx.lineTo(dx * (radius - tail), dy * (radius - tail) + q * q * 174);
        }
        ctx.stroke();
        star4(ctx, 0, 0, 133 * (1 - q), color, ctx.globalAlpha);
      }
      const q = age / 1.1;
      for (let j = 0; j < 9; j++) {
        const angle = (j + R(j, i)) * tau / 9;
        const radius = eo(q) * (202 + R(j, 10) * 126);
        const size = (10 + Math.sin(time * 18 + j) * 6) * (1 - q);
        const color = l.multi === false ? l.color || '#ffcf78' : '#fff7c6';
        star4(ctx, Math.cos(angle) * radius, Math.sin(angle) * radius + 174 * q * q, size, color, power * (1 - q));
      }
      ctx.restore();
    }
  }

  function led(ctx, l, time, power) {
    const n = count(l, 96, 240, 8), w = l.w, h = l.h;
    const pad = Math.min(Math.min(w, h) * 0.022, (w + h) / n * 0.57);
    const dx = w - 2 * pad, dy = h - 2 * pad, perimeter = 2 * (dx + dy);
    const alpha = ctx.globalAlpha * power;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(21,6,34,0.85)';
    ctx.lineWidth = 2 * pad;
    ctx.strokeRect(pad, pad, dx, dy);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const d = perimeter * i / n;
      const x = pad + (d < dx ? d : d < dx + dy ? dx : Math.max(0, 2 * dx + dy - d));
      const y = pad + (d < dx ? 0 : d < dx + dy ? d - dx : Math.min(dy, perimeter - d));
      const pulse = Math.max(0, Math.cos((i / n * Math.round(n / 8) - time * 4.5) * tau));
      const color = l.multi === false ? l.color || '#fff199' : rainbow(i, n, time);
      const r = pad * 1.08;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.32, pulse > 0.5 ? '#ffffff' : color);
      g.addColorStop(0.58, color);
      g.addColorStop(1, 'transparent');
      ctx.globalAlpha = alpha * (0.58 + 0.42 * pulse);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  function burst(ctx, l, t, power) {
    const n = count(l, 1, 6), duration = l.grow || 0.45;
    if (t >= duration) return;
    const span = duration / (1 + (n - 1) * 0.32);
    for (let i = 0; i < n; i++) {
      const age = t - i * span * 0.32;
      const col = l.multi ? rainbow(i, n, t) : l.color || '#ffffff';
      ringBurst(ctx, CX, CY, age, { r0: 64, r1: 850, sq: 0.55, dur: span, rot: 0, w: 52 * power, col });
    }
  }

  function paint(ctx, l, values, t, p, image, step) {
    l = p?.style || l;
    if (!ctx || !(l.w > 0 && l.h > 0) || !Number.isFinite(t) || t < 0) return;
    const power = clamp((l.intensity ?? 80) / 100);
    const time = t * clamp(l.rate ?? 1, 0.1, 5);
    ctx.save();
    try {
      // The caller positions, masks and filters the whole local rectangle.
      switch (l.effect) {
        case 'ocean': return ocean(ctx, l, time, power);
        case 'fleet': return fleet(ctx, l, time, power, t, image);
        case 'wave': return wave(ctx, l, time, power, t, image);
        case 'clouds': return clouds(ctx, l, time, power);
        case 'led': return led(ctx, l, time, power);
        case 'particles': return particles(ctx, l, time, power, image, step);
      }
      if (power <= 0) return;
      ctx.scale(l.w / W, l.h / H);
      switch (l.effect) {
        case 'rays': return rays(ctx, l, time, power);
        case 'lines': return lines(ctx, l, time, power);
        case 'confetti':
        case 'coins': return shower(ctx, l, time, power);
        case 'fireworks': return fireworks(ctx, l, time, power);
        case 'burst': return burst(ctx, l, t, power);
        case 'flash': flash(ctx, ctx.globalAlpha * power * (1 - clamp(t / (l.grow || 0.14))), l.color || '#ffffff');
      }
    } finally {
      ctx.restore();
    }
  }

  window.AlertEffects = { paint };
})();
