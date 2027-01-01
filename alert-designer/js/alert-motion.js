(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertMotion = factory();
})(function() {
  "use strict";
  const limits = Object.freeze({
    layers: 512,
    frames: 500,
    stack: 32,
    cues: 512,
    duration: 300,
    tracks: 128,
    audio: 24,
    components: 64,
    expanded: 2048
  });
  const modes = [
    "normal",
    "multiply",
    "screen",
    "overlay",
    "soft-light",
    "hard-light",
    "lighten",
    "darken",
    "color-dodge",
    "color-burn",
    "difference",
    "exclusion",
    "hue",
    "saturation",
    "color",
    "luminosity",
    "plus-lighter"
  ];
  const fields = /* @__PURE__ */ new Map();
  const register = (prefix, spec) => {
    for (const [name, range] of Object.entries(spec)) fields.set(prefix + name, range);
  };
  const pct = [0, 100], turn = [-1080, 1080], rgb = "rgb", xy = [-3840, 3840], sec = [0, 300];
  register("", {
    distance: [-100, 100],
    x: xy,
    y: xy,
    angle: turn,
    opacity: pct,
    hue: [-360, 360],
    brightness: [0, 300],
    saturation: [0, 300],
    anchorX: [-200, 300],
    anchorY: [-200, 300],
    groupScale: [1, 400],
    shake: [0, 180],
    size: [1, 640],
    color: rgb,
    color2: rgb,
    stroke: rgb,
    edge: rgb,
    ink: rgb,
    accent: rgb,
    nameSize: [1, 400],
    outline: [0, 64],
    spacing: [-30, 130],
    depth: [0, 60],
    shadow: [0, 80],
    rim: [0, 40],
    leading: [0.5, 3],
    glow: [0, 60],
    glowColor: rgb,
    rate: [0.01, 10],
    intensity: pct,
    slant: [-45, 45],
    slantRight: [-45, 45],
    fillOpacity: pct,
    border: [0, 120],
    focusX: pct,
    focusY: pct,
    softness: pct,
    count: [0, 240],
    period: [0.1, 60],
    speed: [0.1, 6],
    grow: sec
  });
  register("surface.", {
    dx: xy,
    dy: xy,
    width: [1, 500],
    height: [1, 500],
    diameter: [1, 500],
    angle: turn,
    radius: [0, 50],
    slant: [-90, 90],
    inner: [1, 99],
    tail: [0, 100],
    tailSize: [4, 60],
    color: rgb,
    color2: rgb,
    stroke: rgb,
    strokeWidth: [0, 120],
    gradientAngle: turn,
    fillOpacity: pct,
    imageOpacity: pct,
    imageScale: [1, 500],
    imageX: xy,
    imageY: xy,
    imageAngle: turn
  });
  register("warp.", { strength: [0, 100], speed: [-12, 12], cycles: [0.1, 10], phase: [-360, 360] });
  register("particles.", {
    originX: pct,
    originY: pct,
    spreadX: pct,
    spreadY: pct,
    direction: turn,
    cone: [0, 360],
    velocity: [0, 3600],
    gravity: [-4e3, 4e3],
    wind: [-4e3, 4e3],
    size: [1, 480],
    sizeEnd: [0, 480],
    spin: [-1440, 1440],
    life: [0.05, 30],
    fade: pct,
    vary: pct
  });
  register("letters.", {
    progress: pct,
    start: sec,
    duration: [0.01, 60],
    stagger: [0, 2],
    fromX: xy,
    fromY: xy,
    spin: turn,
    zoom: [0, 400],
    alpha: pct,
    wave: [0, 600],
    frequency: [-12, 12],
    phase: turn,
    bend: xy
  });
  register("gradient.", { angle: turn });
  register("grade.", {
    contrast: [0, 300],
    mono: pct,
    sepia: pct,
    invert: pct,
    mix: pct,
    wash: rgb,
    angle: turn,
    centerX: [-100, 200],
    centerY: [-100, 200],
    size: [0, 200],
    softness: pct
  });
  register("field.", {
    focusX: [-100, 200],
    focusY: [-100, 200],
    pull: [-9600, 9600],
    vortex: [-9600, 9600],
    drag: [0, 12],
    radius: [0, 4e3],
    bounce: pct,
    trail: [0, 2],
    tail: pct
  });
  for (let i = 0; i < limits.stack; i++) register("stack." + i + ".", { amount: [0, 400], opacity: pct, dx: xy, dy: xy, color: rgb, spacing: [0.01, 0.5] });
  for (let i = 0; i < 8; i++) register("gradient.stops." + i + ".", { color: rgb, at: pct });
  function check(ok) {
    if (!ok) throw new TypeError("INVALID_DESIGN");
  }
  const numeric = (n, lo, hi, d = lo) => Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
  function get(obj, path) {
    if (!fields.has(path)) return;
    for (const k of path.split(".")) {
      if (obj == null || !Object.hasOwn(obj, k)) return;
      obj = obj[k];
    }
    return obj;
  }
  function tracks(raw, duration, curves, bezier) {
    check(raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).length <= limits.tracks);
    const result = {};
    for (const [k, list] of Object.entries(raw)) {
      check(fields.has(k) && Array.isArray(list) && list.length <= limits.frames);
      const range = fields.get(k);
      const frames = /* @__PURE__ */ new Map();
      for (const f of list) {
        check(f && Number.isFinite(f.at));
        const at = Math.round(numeric(f.at, 0, duration) * 100) / 100;
        const curve = curves.includes(f.curve) ? f.curve : "linear";
        check(range === rgb ? typeof f.value === "string" && /^#[0-9a-f]{6}$/i.test(f.value) : Number.isFinite(f.value));
        frames.set(at, {
          at,
          curve,
          value: range === rgb ? f.value : numeric(f.value, ...range),
          ...curve === "bezier" ? { handles: bezier(f.handles) } : {}
        });
      }
      if (frames.size) result[k] = [...frames.values()].sort((a, b) => a.at - b.at);
    }
    return result;
  }
  function interval(list, t) {
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const m = lo + hi >>> 1;
      if (list[m].at <= t) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  function sample(list, t, ease) {
    const i = interval(list, t);
    const a = list[Math.max(0, i - 1)], b = list[i];
    if (!b || !i || a.at === t || a.curve === "hold") return a.value;
    const u = ease(a.curve, (t - a.at) / (b.at - a.at), a.handles);
    if (typeof a.value === "number") return a.value + (b.value - a.value) * u;
    return "#" + [1, 3, 5].map((j) => {
      const v = parseInt(a.value.slice(j, j + 2), 16);
      return Math.round(numeric(v + (parseInt(b.value.slice(j, j + 2), 16) - v) * u, 0, 255)).toString(16).padStart(2, "0");
    }).join("");
  }
  function styleAt(l, t, ease) {
    if (!l.tracks) return l;
    const out = { ...l };
    for (const [path, list] of Object.entries(l.tracks)) {
      if (!list.length || get(l, path) == null) continue;
      const parts = path.split("."), key = parts.pop();
      let dest = out, src = l;
      for (const k of parts) {
        if (dest[k] === src[k]) dest[k] = Array.isArray(src[k]) ? src[k].slice() : { ...src[k] };
        dest = dest[k];
        src = src[k];
      }
      const range = fields.get(path);
      let v = sample(list, t, ease);
      if (range !== rgb) v = numeric(v, ...range);
      dest[key] = path === "count" ? Math.round(v) : v;
    }
    return out;
  }
  function pathAt(path, t, ease) {
    const k = ease(path.curve, numeric((t - path.start) / path.span, 0, 1));
    const [a, b, c, d] = path.points;
    const u = 1 - k;
    return a.map((v, i) => v * u * u * u + 3 * b[i] * k * u * u + 3 * c[i] * u * k * k + d[i] * k * k * k);
  }
  function params(raw) {
    check(raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).length <= 64);
    const out = {};
    for (const [key, value] of Object.entries(raw)) {
      check(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key) && !(key in Object.prototype) && key !== "prototype");
      check(Number.isFinite(value) || typeof value === "boolean" || typeof value === "string" && value.length <= 500);
      out[key] = value;
    }
    return out;
  }
  function extend(out, v, duration, curves, bezier) {
    if (v.tracks) out.tracks = tracks(v.tracks, duration, curves, bezier);
    if (v.path) {
      const { points, start, span, curve, orient } = v.path;
      check(Array.isArray(points) && points.length === 4 && points.every((a) => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite)));
      out.path = {
        start: numeric(start, 0, duration),
        span: numeric(span, 0.01, limits.duration, 1),
        points: points.map((a) => a.map((v2) => numeric(v2, ...xy))),
        orient: !!orient,
        curve: curves.includes(curve) && !["bezier", "hold"].includes(curve) ? curve : "linear"
      };
    }
    if (v.anchorX != null || v.anchorY != null || out.tracks?.anchorX || out.tracks?.anchorY) {
      out.anchorX = numeric(v.anchorX, -200, 300, 50);
      out.anchorY = numeric(v.anchorY, -200, 300, 50);
    }
    if (modes.includes(v.blend)) out.blend = v.blend;
    if (v.pinned) out.pinned = true;
    if (v.tag) out.tag = numeric(Math.round(v.tag), 0, 7);
    if (v.folded) out.folded = true;
    return out;
  }
  function transform(p, l, t, ease) {
    if (l.path) {
      const [x, y] = pathAt(l.path, t, ease);
      p.x += x;
      p.y += y;
      if (l.path.orient) {
        const a = pathAt(l.path, t - 2e-3, ease), b = pathAt(l.path, t + 2e-3, ease);
        p.angle += Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      }
    }
    if (l.anchorX != null) {
      const x = (l.anchorX - 50) * l.w / 100, y = (l.anchorY - 50) * l.h / 100;
      const dx = x * p.scale * (l.flipX ? -1 : 1), dy = y * p.scale * (l.flipY ? -1 : 1), a = p.angle * Math.PI / 180;
      p.x += x - dx * Math.cos(a) + dy * Math.sin(a);
      p.y += y - dx * Math.sin(a) - dy * Math.cos(a);
    }
    return p;
  }
  function gainAt(sound, t, remaining, ease) {
    const elapsed = t - sound.delay;
    if (!sound.enabled || elapsed < 0 || sound.end > sound.delay && t >= sound.end) return 0;
    const tail = sound.end > sound.delay ? Math.min(remaining, sound.end - t) : remaining;
    const gain = sound.envelope?.length ? sample(sound.envelope, t, ease) : sound.volume;
    return numeric(gain / 100, 0, 1) * Math.min(
      sound.fadeIn ? numeric(elapsed / sound.fadeIn, 0, 1) : 1,
      sound.fadeOut ? numeric(tail / sound.fadeOut, 0, 1) : 1
    );
  }
  function audio(a, duration, asset, curves, bezier) {
    check(a && typeof a === "object" && !Array.isArray(a));
    const out = {
      enabled: a.enabled !== false,
      asset: asset(a.asset, "audio"),
      volume: numeric(a.volume, 0, 100, 100),
      source: typeof a.source === "string" && /^(sub|[grd]\d{1,3}):\d{1,2}$/.test(a.source) ? a.source : "",
      delay: numeric(a.delay, 0, duration),
      fadeIn: numeric(a.fadeIn, 0, 20),
      fadeOut: numeric(a.fadeOut, 0, 20)
    };
    if (a.end != null) out.end = numeric(a.end, 0, duration);
    if (a.offset != null) out.offset = numeric(a.offset, 0, limits.duration);
    if (a.label) out.label = String(a.label).slice(0, 36);
    if (a.loop) out.loop = true;
    if (a.envelope) out.envelope = tracks({ opacity: a.envelope }, duration, curves, bezier).opacity || [];
    return out;
  }
  return { limits, modes, fields, get, tracks, styleAt, sample, pathAt, params, extend, interval, transform, audio, gainAt };
});
