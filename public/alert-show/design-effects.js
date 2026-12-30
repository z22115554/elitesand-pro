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
    const native = (!l.icon || l.icon === 'ship') && typeof SHIP !== 'undefined' && SHIP;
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
    const ramp = Math.min(grow * 0.35, 0.18);
    // Distribute extra seats to the back rows. Reserve every seat from frame
    // one so that existing ships never jump when the next ship appears.
    const near = Math.min(l.h / (1.04 + 0.5 * (rows - 1)), l.w * rows / (n * art.aspect) * (rows > 1 ? 1.24 : 0.95));
    const y0 = rows === 1 ? l.h / 2 : near * 0.31 + l.h * 0.02;
    const y1 = l.h * 0.97 - near / 2;
    let left = n;
    for (let row = 0; row < rows; row++) {
      const z = rows === 1 ? 1 : row / (rows - 1);
      const weight = 1.8 - z * 0.8;
      const seats = clamp(Math.round(left * weight * 2 / ((1 + weight) * (rows - row))), 1, left - (rows - row - 1));
      left -= seats;
      const cell = l.w / seats, size = Math.min(near * (0.56 + z * 0.44), cell * 0.97 / art.aspect);
      const y = y0 + (y1 - y0) * z;
      const front = row === rows - 1;
      const boat = front ? crewArt(ctx, art, time, size, seats) : art;
      for (let i = 0; i < seats; i++) {
        const d = i * 2 + 1 - seats;
        const index = left + Math.abs(d) - (d < 0 ? 1 : 0);
        const start = (grow - ramp) * index / Math.max(1, n - 1);
        if (grow && index && t <= start) continue;
        const progress = grow && index ? clamp((t - start) / ramp) : 1;
        const h = size * eback(progress, 1.6);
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
  function wheel(n) {
    if (wheels.has(n)) return wheels.get(n);
    const tile = document.createElement('canvas');
    tile.width = tile.height = 768;
    const c = tile.getContext('2d'), g = c.createConicGradient(0, 384, 384);
    for (let i = 0; i < n; i++) {
      const hue = i * 360 / n;
      const clear = 'hsla(' + hue + ',100%,62%,0)';
      const fill = 'hsla(' + hue + ',100%,62%,' + (i % 2 ? 0.93 : 0.57) + ')';
      g.addColorStop(i / n, clear);
      g.addColorStop((i + 0.15) / n, fill);
      g.addColorStop((i + 0.43) / n, fill);
      g.addColorStop((i + 0.63) / n, clear);
    }
    c.fillStyle = g;
    c.fillRect(0, 0, 768, 768);
    if (wheels.size >= 4) wheels.delete(wheels.keys().next().value);
    wheels.set(n, tile);
    return tile;
  }

  function rays(ctx, l, time, power) {
    const n = count(l, 36, 96), angle = time * 0.73;
    ctx.globalAlpha *= power;
    if (l.multi === false) {
      godRays(ctx, CX, CY, n, l.color || '#ffe14a', angle, 1200, 0.5, 0);
      return;
    }
    rainbowBaseV2(ctx, CX, CY);
    ctx.translate(CX, CY);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = 'overlay';
    ctx.drawImage(wheel(n), -1120, -1120, 2240, 2240);
  }

  function lines(ctx, l, time, power) {
    const col = l.multi ? rainbow(0, 1, time) : l.color || '#ffffff';
    ctx.globalAlpha *= power;
    speedLines(ctx, CX, CY, count(l, 90, 240), 500, col, Math.floor(time * 24), 0, 0.4 + power * 0.65);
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

  function paint(ctx, l, values, t, p, image) {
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
