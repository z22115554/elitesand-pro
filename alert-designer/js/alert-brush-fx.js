(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushFx = factory();
})(function() {
  "use strict";
  const screen = { w: 1920, h: 1080 };
  const alpha = [1, 0, 1, 0.01], start = [0, 0, 300, 0.01], rate = [1, 0.01, 10, 0.01];
  const offset = [0, -8e3, 8e3, 0.01], scale = [1, 0.01, 12, 1e-3];
  const clock = { clock: ["timeline", "originTime"], rate };
  const trigger = { onBeat: false, start };
  const colors = "#ffce51,#fff4a4,#ffffff,#ec60af,#738cff";
  const specs = {
    rainbowBase: { ...screen, params: { alpha, hue: [0, -360, 360, 0.1] } },
    rainbowRays: { ...screen, params: { ...clock, alpha } },
    speed: { ...screen, params: {
      ...clock,
      count: [80, 1, 400],
      inner: [360, 0, 2400, 0.1],
      width: [1, 0.01, 10, 0.01],
      frameRate: [24, 0, 120, 0.1],
      seed: [0, 0, 99999],
      spin: [0, -20, 20, 0.01],
      color: "#ffffff",
      alpha: [0.5, 0, 1, 0.01],
      hueRate: [0, -2160, 2160, 0.1],
      lightness: [70, 0, 100, 0.1]
    } },
    godRays: { ...screen, params: {
      ...clock,
      relative: false,
      count: [16, 1, 160],
      color: "#ffffff",
      alpha: [0.25, 0, 1, 0.01],
      spin: [0.5, -20, 20, 0.01],
      length: [2600, 1, 8e3],
      spread: [0.5, 0.01, 1, 0.01],
      blur: [18, 0, 60, 0.1],
      additive: true
    } },
    focus: { ...screen, params: {
      ...clock,
      palette: ["gold", "sky", "blue", "green", "red"],
      shiftX: offset,
      shiftY: offset,
      scaleX: scale,
      scaleY: scale
    } },
    stars: { ...screen, params: {
      ...clock,
      count: [32, 1, 300],
      spanX: [1920, 1, 8e3],
      spanY: [1080, 1, 8e3],
      alpha,
      colors: "#ffffff,#fff2a8"
    } },
    ring: { w: 960, h: 540, params: {
      ...trigger,
      life: [0.4, 0.01, 300, 0.01],
      radius: [120, 0, 4e3, 0.1],
      grow: [1300, 0, 8e3, 0.1],
      flat: [0.62, 0.01, 4, 0.01],
      tilt: [-0.08, -6.29, 6.29, 0.01],
      width: [40, 0, 400, 0.1],
      color: "#ffffe6",
      alpha: [0.9, 0, 1, 0.01]
    } },
    flash: { ...screen, params: { ...trigger, life: [0.2, 0.01, 300, 0.01], color: "#ffffff", alpha: [0.5, 0, 1, 0.01] } },
    fireworks: { ...screen, params: { rate, sparks: {
      rows: { at: start, x: [960, -8e3, 8e3, 0.01], y: [540, -8e3, 8e3, 0.01], hue: [0, 0, 360, 0.1] },
      defaults: [{ at: 0, x: 960, y: 540, hue: 30 }],
      max: 32
    } } },
    fountain: { ...screen, params: { rate, start, stop: [2, 0, 300, 0.01], count: [120, 1, 600] } },
    confetti: { ...screen, params: { rate, start, count: [140, 1, 600], seed: [1, 0, 99999], colors } },
    ticker: { w: 1920, h: 88, params: {
      ...clock,
      text: "{name} ★",
      reverse: false,
      size: [50, 5, 320, 0.1],
      trim: ["red", "gold"],
      start,
      entryTime: start,
      fromY: offset
    } },
    led: { ...screen, params: { ...clock, fade: start, multi: true, hue: [40, 0, 360, 0.1] } },
    slam: { w: 960, h: 540, params: { ...trigger, rate, count: [90, 0, 400] } }
  };
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
  }
  function palette(raw) {
    const list = raw.split(",").map((s) => s.trim()).filter((s) => /^#[a-f\d]{6}$/i.test(s));
    return list.length ? list : ["#ffffff"];
  }
  function withSettings(fields, paint) {
    const before = CFG;
    CFG = { ...before, ...fields };
    try {
      paint();
    } finally {
      CFG = before;
    }
  }
  function draw(ctx, id, p, env) {
    const { x, y, t, m, box } = env;
    const time = (p.clock === "originTime" ? m : t) * (p.rate ?? 1);
    const age = (p.onBeat ? t - env.last : m) - (p.start ?? 0);
    ctx.save();
    try {
      switch (id) {
        case "rainbowBase":
          ctx.globalAlpha *= p.alpha;
          if (p.hue) ctx.filter = (ctx.filter === "none" ? "" : ctx.filter + " ") + "hue-rotate(" + p.hue + "deg)";
          rainbowBaseV2(ctx, x, y);
          break;
        case "rainbowRays":
          ctx.globalAlpha *= p.alpha;
          rainbowRaysV2(ctx, time, x, y, true);
          break;
        case "speed": {
          const color = p.hueRate ? "hsla(" + time * p.hueRate % 360 + ",100%," + p.lightness + "%," + p.alpha + ")" : rgba(p.color, p.alpha);
          speedLines(ctx, x, y, p.count, p.inner, color, p.seed + Math.floor(time * p.frameRate), time * p.spin, p.width);
          break;
        }
        case "godRays": {
          const cx = p.relative && box ? x + box.x : x;
          const cy = p.relative && box ? y + box.y : y;
          if (p.additive) ctx.globalCompositeOperation = "lighter";
          godRays(ctx, cx, cy, p.count, rgba(p.color, p.alpha), time * p.spin, p.length, p.spread, p.blur);
          break;
        }
        case "focus":
          ctx.translate(p.shiftX, p.shiftY);
          ctx.scale(p.scaleX, p.scaleY);
          palBG(ctx, time, PAL[p.palette], x, y);
          break;
        case "stars":
          sparkleField(
            ctx,
            time,
            p.count,
            x - p.spanX / 2,
            y - p.spanY / 2,
            x + p.spanX / 2,
            y + p.spanY / 2,
            p.alpha * ctx.globalAlpha,
            palette(p.colors)
          );
          break;
        case "ring":
          if (age >= 0 && age <= p.life) ringBurst(ctx, x, y, age, {
            dur: p.life,
            r0: p.radius,
            r1: p.grow,
            sq: p.flat,
            rot: p.tilt,
            w: p.width,
            col: rgba(p.color, (1 - age / p.life) * p.alpha * ctx.globalAlpha)
          });
          break;
        case "flash":
          if (age >= 0 && age < p.life) {
            ctx.translate(x - CX, y - CY);
            v2Flash(ctx, (1 - age / p.life) * p.alpha * ctx.globalAlpha, p.color);
          }
          break;
        case "fireworks":
          ctx.translate(x - CX, y - CY);
          fireworksAt(ctx, m * p.rate, p.sparks.map((s) => [s.at, s.x, s.y, s.hue]));
          break;
        case "fountain":
          ctx.translate(x - CX, y - CY);
          v2CoinFountain(ctx, m * p.rate, p.start, Math.max(p.start, p.stop), p.count);
          break;
        case "confetti":
          ctx.translate(x - CX, y - CY);
          v2Confetti(ctx, m * p.rate, p.start, p.count, palette(p.colors), p.seed);
          break;
        case "ticker": {
          if (age < 0) break;
          const slide = p.entryTime ? 1 - eo5(lin(m, p.start, p.start + p.entryTime)) : 0;
          ctx.translate(x, y + slide * p.fromY);
          ctx.scale(p.size / 50, p.size / 50);
          ctx.translate(-CX, 0);
          withSettings({ ticker: env.expand(p.text), pal: p.trim }, () => tickerBand(ctx, time, 0, p.reverse ? -1 : 1));
          break;
        }
        case "led":
          ctx.translate(x - CX, y - CY);
          if (p.fade) ctx.globalAlpha *= lin(m, 0, p.fade);
          if (p.multi) ledFrame(ctx, time);
          else ledFrameHue(ctx, time, (i) => p.hue + (i * 7 + time * 80) % 20);
          break;
        case "slam":
          if (age >= 0 && Number.isFinite(age)) withSettings({ coins: p.count }, () => slamFx(ctx, x, y, age * p.rate));
          break;
      }
    } finally {
      ctx.restore();
    }
  }
  return { specs, draw };
});
