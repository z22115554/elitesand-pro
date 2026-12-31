(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushScene = factory();
})(function() {
  "use strict";
  const speed = [1, -16, 16, 0.01], offset = [0, -8e3, 8e3, 0.1], alpha = [1, 0, 1, 0.01];
  const motion = { relative: false, driftX: offset, driftY: offset };
  const artwork = {
    icon: ["ship", "actor", "mascot", "anchor", "lamp", "gift_body", "rocket", "crest", "fin_arch", "xmas10_cflake", "xmas10_star", "xmas10_tree", "custom"],
    pivot: ["autoPivot", "center", "face", "waterline", "point"],
    pointX: [50, -100, 200, 0.1],
    pointY: [50, -100, 200, 0.1],
    flip: false,
    tilt: [0, -7, 7, 0.01],
    crew: [0, 0, 2],
    wake: false,
    phase: [0, -60, 60, 0.01],
    speed,
    alpha
  };
  const specs = {
    sea: { w: 1600, h: 300, params: {
      relative: false,
      useRadius: false,
      width: [2e3, 1, 8e3],
      bottom: [1200, -8e3, 8e3],
      color: "#3f9af0",
      shade: "#001e6e",
      shadeAlpha: [0.22, 0, 1, 0.01],
      band: [46, 0, 1200],
      amplitude: [14, 0, 600, 0.1],
      wavelength: [190, 12, 4e3, 0.1],
      speed: [1.6, -60, 60, 0.1],
      phase: [0, -60, 60, 0.01],
      lineWidth: [7, 0.1, 160, 0.1]
    } },
    cloud: { w: 344, h: 182, params: { ...motion, scale: [1, 0.01, 20, 0.01], alpha } },
    sprite: { w: 360, h: 400, params: {
      ...motion,
      ...artwork,
      size: [400, 1, 8e3],
      bob: [0, -1200, 1200, 0.1],
      bobRate: [2, -60, 60, 0.1],
      rock: [0, -7, 7, 0.01],
      rockRate: [1, -60, 60, 0.1],
      pulse: [0, -1, 3, 1e-3],
      enter: ["still", "pop", "slide"],
      start: [0, 0, 300, 0.01],
      duration: [0.5, 0.01, 300, 0.01],
      overshoot: [1.6, 0, 8, 0.1],
      fromX: [-600, -8e3, 8e3],
      fromY: offset,
      outline: ["plain", "singleEdge", "doubleEdge", "neon"],
      edge: "#4d51f3",
      outer: [10, 0, 200, 0.1],
      inner: [4, 0, 200, 0.1],
      shadow: "#260648",
      shadowAlpha: alpha,
      blur: [0, 0, 400],
      shadowX: offset,
      shadowY: offset,
      ghosts: [0, 0, 8],
      ghostX: [-50, -1200, 1200],
      ghostY: offset,
      ghostAlpha: [0.3, 0, 1, 0.01],
      hueStep: [60, -360, 360]
    } },
    array: { w: 1200, h: 480, params: {
      ...motion,
      ...artwork,
      width: [1200, 1, 8e3],
      useRadius: false,
      ratio: [2, 0.01, 20, 0.01],
      rows: {
        rows: { count: [4, 1, 32], size: [160, 1, 4e3], rowX: offset, rowY: offset },
        max: 16,
        defaults: [{ count: 4, size: 160, rowX: 0, rowY: 0 }]
      },
      reverse: false,
      phaseStep: [1, -60, 60, 0.01],
      start: [0, 0, 300, 0.01],
      initial: [0, 0, 512],
      grow: [0, 0, 300, 0.01],
      power: [1, 0.05, 10, 0.05],
      stagger: [0, 0, 10, 1e-3],
      popTime: [0, 0, 60, 0.01],
      overshoot: [2, 0, 8, 0.1]
    } },
    wave: { w: 1920, h: 480, params: {
      relative: false,
      speed,
      angle: [0, -360, 360, 0.1],
      pivotDepth: [0, -8e3, 8e3],
      lift: offset,
      scaleX: [1, 0.01, 20, 0.01],
      scaleY: [1, 0.01, 20, 0.01]
    } },
    streaks: { w: 1400, h: 800, params: {
      relative: false,
      count: [30, 1, 500],
      seed: [1, 0, 99999],
      width: [1600, 1, 8e3],
      height: [800, 1, 8e3],
      velocity: [1200, -16e3, 16e3],
      length: [200, 1, 8e3],
      lengthJitter: [300, 0, 8e3],
      thickness: [6, 0.1, 500, 0.1],
      thicknessJitter: [4, 0, 500, 0.1],
      radius: [4, 0, 500, 0.1],
      color: "#ffffff",
      alpha: [0.4, 0, 1, 0.01],
      alphaJitter: [0.3, 0, 1, 0.01],
      clip: false,
      clipX: offset,
      clipY: offset,
      clipWidth: [1920, 1, 8e3],
      clipHeight: [1080, 1, 8e3]
    } },
    bubbles: { w: 400, h: 900, params: {
      relative: false,
      count: [20, 1, 500],
      seed: [1, 0, 99999],
      height: [900, 1, 8e3],
      deltaX: [-300, -8e3, 8e3],
      deltaY: offset,
      rate: [2, -60, 60, 0.01],
      startRadius: [18, 0, 500, 0.1],
      endRadius: [2, 0, 500, 0.1],
      color: "#ffffff",
      alpha
    } }
  };
  function rgba(hex, opacity) {
    const n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + Math.min(1, opacity) + ")";
  }
  function imageFor(p, env) {
    switch (p.icon) {
      case "actor":
        return GIRL;
      case "mascot":
        return MASCOT;
      case "anchor":
        return ANCHOR;
      case "lamp":
        return LAMP;
      case "ship":
        return SHIP;
      case "custom":
        return env.image || GIRL || MASCOT;
      default:
        return env.image;
    }
  }
  function origin(p, env) {
    const parent = p.relative && env.box;
    return [
      (parent && parent.x || 0) + env.x + (p.driftX || 0) * env.m,
      (parent && parent.y || 0) + env.y + (p.driftY || 0) * env.m
    ];
  }
  const masks = /* @__PURE__ */ new WeakMap();
  function tint(image, color) {
    let mask = masks.get(image);
    if (!mask) {
      mask = document.createElement("canvas");
      const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
      mask.width = Math.max(1, Math.round(image.width * scale));
      mask.height = Math.max(1, Math.round(image.height * scale));
      masks.set(image, mask);
    }
    const c = mask.getContext("2d");
    c.globalCompositeOperation = "copy";
    c.drawImage(image, 0, 0, mask.width, mask.height);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = color;
    c.fillRect(0, 0, mask.width, mask.height);
    return mask;
  }
  function edge(ctx, image, x, y, h, rot, alpha2, color, radius, count) {
    if (!radius) return;
    const ink = tint(image, color);
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2;
      drawImg(ctx, ink, x + Math.cos(a) * radius, y + Math.sin(a) * radius, h, rot, alpha2);
    }
  }
  function stamp(ctx, p, image, x, y, h, time, phase, progress) {
    if (!image?.width || !image.height || !(h > 0) || p.alpha <= 0) return;
    const water = p.pivot === "waterline" || p.pivot === "autoPivot" && p.icon === "ship";
    const rotation = p.tilt + (p.rock ? Math.sin(time * p.rockRate + phase) * p.rock : 0);
    const alpha2 = ctx.globalAlpha * p.alpha;
    const bare = !p.outline || p.outline === "plain";
    if (water && image === SHIP && bare && !p.ghosts) {
      ctx.save();
      if (alpha2 < 1 && p.crew && "filter" in ctx) {
        ctx.globalAlpha = 1;
        ctx.filter = (ctx.filter === "none" ? "" : ctx.filter + " ") + "opacity(" + alpha2 + ")";
      } else ctx.globalAlpha = alpha2;
      shipV2(ctx, x, y, h, time, { ph: phase, crew: p.crew, flip: p.flip, wake: p.wake, rot: rotation });
      ctx.restore();
      return;
    }
    const w = image.width * h / image.height;
    const face = p.pivot === "face", point = p.pivot === "point";
    if (water) {
      y += Math.sin(time * 2.2 + phase) * h * 0.018;
    }
    const rot = rotation + (water ? Math.sin(time * 1.7 + phase) * 0.035 : 0);
    let fx = 0, fy = 0;
    if (face && image === GIRL) [fx, fy] = facePos(0, 0, h);
    else if (face) {
      fx = (FACE.x - 0.5) * w;
      fy = (FACE.y - 0.5) * h;
    } else if (point) {
      fx = (p.pointX / 100 - 0.5) * w;
      fy = (p.pointY / 100 - 0.5) * h;
    } else if (water) fy = (SHIP_GEO.water - 0.5) * h;
    if (p.flip) fx *= -1;
    const cx = x - (fx * Math.cos(rot) - fy * Math.sin(rot)), cy = y - (fx * Math.sin(rot) + fy * Math.cos(rot));
    const trail = () => {
      if (!p.ghosts || progress >= 1) return;
      for (let i = 1; i <= p.ghosts; i++) {
        const color = "hsl(" + i * p.hueStep + ",100%,62%)";
        const mask = tint(image, color);
        drawImg(ctx, mask, cx + p.ghostX * i * (1 - progress), cy + p.ghostY * i * (1 - progress), h, rot, alpha2 * p.ghostAlpha, p.flip);
      }
    };
    if (image === GIRL && !p.flip && p.outline === "neon" && alpha2 === 1) {
      girlV2(ctx, cx, cy, h, time, { rot, neon: true, trail, piece: false });
      return;
    }
    trail();
    ctx.save();
    ctx.globalAlpha = alpha2;
    if (p.flip) {
      ctx.translate(cx, 0);
      ctx.scale(-1, 1);
      ctx.translate(-cx, 0);
    }
    if (!bare) {
      const neon = p.outline === "neon";
      edge(
        ctx,
        image,
        cx,
        cy,
        h,
        p.flip ? -rot : rot,
        alpha2,
        neon ? "hsl(" + time * 500 % 360 + ",100%,60%)" : p.edge,
        neon ? 12 : p.outer,
        neon ? 12 : 16
      );
      if (p.outline !== "singleEdge") edge(ctx, image, cx, cy, h, p.flip ? -rot : rot, alpha2, "#ffffff", neon ? 5 : p.inner, neon ? 8 : 10);
    }
    if (rot || face || point) drawImg(ctx, image, cx, cy, h, p.flip ? -rot : rot, alpha2);
    else ctx.drawImage(image, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
    if (water && (p.crew || p.wake)) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      if (p.flip) ctx.scale(-1, 1);
      if (p.crew && MASCOT) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-w / 2, -h * SHIP_GEO.water, w, h * 0.83);
        ctx.clip();
        for (let i = 0; i < p.crew; i++) {
          const seat = (SHIP_GEO.crew[i] - 0.5) * w;
          const v = (0.83 - SHIP_GEO.water) * h - h * 0.108 - Math.abs(Math.sin(time * 7 + i * 1.3 + phase)) * h * 0.03;
          drawImg(ctx, MASCOT, seat, v, h * 0.3, Math.sin(time * 7 + i) * 0.08, alpha2, p.flip);
        }
        ctx.restore();
      }
      if (p.wake) {
        ctx.fillStyle = rgba("#ffffff", alpha2 * 0.9);
        for (let i = 0; i < 5; i++) {
          const q = (time * 1.6 + i / 5) % 1;
          ctx.beginPath();
          ctx.ellipse(-w * 0.48 - q * h * 0.35, 4, h * 0.05 * (1 - q) + 3, h * 0.022 * (1 - q) + 2, 0, 0, 7);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
  function sprite(ctx, p, env, x, y) {
    const time = env.t * p.speed, image = imageFor(p, env);
    const moving = p.enter !== "still";
    const k = moving ? lin(env.m, p.start, p.start + p.duration) : 1;
    if (k <= 0) return;
    if (p.enter === "slide") {
      const remaining = 1 - eo5(k);
      x += p.fromX * remaining;
      y += p.fromY * remaining;
    }
    const size = p.size * (p.enter === "pop" ? popK(k, p.overshoot) : 1) * (1 + env.pk * p.pulse);
    y += Math.sin(time * p.bobRate + p.phase) * p.bob;
    if (p.blur || p.shadowX || p.shadowY) {
      ctx.shadowColor = rgba(p.shadow, p.shadowAlpha);
      ctx.shadowBlur = p.blur;
      ctx.shadowOffsetX = p.shadowX;
      ctx.shadowOffsetY = p.shadowY;
    }
    stamp(ctx, p, image, x, y, size, time, p.phase, k);
  }
  function array(ctx, p, env, x, y) {
    if (env.m < p.start) return;
    const img = imageFor(p, env), span = p.useRadius && env.box?.r > 0 ? env.box.r * p.ratio : p.width;
    const rows = p.rows.slice(0, 16);
    const offsets = [];
    let total = 0;
    for (const row of rows) {
      offsets.push(total);
      total += Math.round(row.count);
    }
    const k = p.grow ? Math.pow(lin(env.m, p.start, p.start + p.grow), p.power) : 1;
    const visible = Math.round(mixv(Math.min(total, p.initial), total, k));
    for (let n = 0; n < visible; n++) {
      const i = p.reverse ? visible - 1 - n : n;
      let ri = rows.length - 1;
      while (ri > 0 && i < offsets[ri]) ri--;
      const row = rows[ri], cols = Math.round(row.count), col = i - offsets[ri];
      const u = p.popTime ? lin(env.m, p.start + i * p.stagger, p.start + p.popTime + i * p.stagger) : 1;
      if (u <= 0 || !p.popTime && env.m < p.start + i * p.stagger) continue;
      const size = row.size * popK(u, p.overshoot);
      stamp(ctx, p, img, x + (col - (cols - 1) / 2) * (span / cols) + row.rowX, y + row.rowY, size, env.t * p.speed, p.phase + i * p.phaseStep, u);
    }
  }
  function streaks(ctx, p, env, x, y) {
    if (p.clip) {
      ctx.beginPath();
      ctx.rect(x + p.clipX, y + p.clipY, p.clipWidth, p.clipHeight);
      ctx.clip();
    }
    const s = p.seed;
    for (let i = 0; i < p.count; i++) {
      const len = p.length + R(i, s) * p.lengthJitter;
      const travel = (R(i, s + 1) * p.width + env.m * p.velocity) % p.width;
      ctx.fillStyle = rgba(p.color, p.alpha + R(i, s + 2) * p.alphaJitter);
      ctx.beginPath();
      ctx.roundRect(x + (travel < 0 ? travel + p.width : travel), y + R(i, s + 3) * p.height, len, p.thickness + R(i, s + 4) * p.thicknessJitter, p.radius);
      ctx.fill();
    }
  }
  function draw(ctx, id, p, env) {
    const [x, y] = origin(p, env);
    ctx.save();
    try {
      switch (id) {
        case "sea": {
          const half = p.useRadius && env.box?.r > 0 ? env.box.r : p.width / 2;
          seaLayer(ctx, env.t, y, {
            x0: x - half,
            x1: x + half,
            bottom: p.bottom,
            col: p.color,
            col2: rgba(p.shade, p.shadeAlpha),
            amp: p.amplitude,
            wl: p.wavelength,
            sp: p.speed,
            ph: p.phase,
            lw: p.lineWidth,
            band: p.band
          });
          break;
        }
        case "cloud":
          cloudV2(ctx, x, y, p.scale, p.alpha);
          break;
        case "sprite":
          sprite(ctx, p, env, x, y);
          break;
        case "array":
          array(ctx, p, env, x, y);
          break;
        case "wave":
          ctx.translate(x, y);
          ctx.rotate(p.angle * Math.PI / 180);
          ctx.scale(p.scaleX, p.scaleY);
          ctx.translate(0, -p.pivotDepth);
          bigWaveV2(ctx, env.t * p.speed, p.pivotDepth - p.lift);
          break;
        case "streaks":
          streaks(ctx, p, env, x, y);
          break;
        case "bubbles":
          ctx.fillStyle = rgba(p.color, p.alpha);
          for (let i = 0; i < p.count; i++) {
            const phase = (env.m * p.rate + R(i, p.seed)) % 1;
            const q = phase < 0 ? phase + 1 : phase;
            ctx.beginPath();
            ctx.arc(x + q * p.deltaX, y + R(i, p.seed + 1) * p.height + q * p.deltaY, (p.startRadius - p.endRadius) * (1 - q) + p.endRadius, 0, 7);
            ctx.fill();
          }
          break;
      }
    } finally {
      ctx.restore();
    }
  }
  return { specs, draw };
});
