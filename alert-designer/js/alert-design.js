(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("../alert-show/catalog.json"), require("./alert-motion"), require("./alert-look"), require("./alert-brush"), require("./alert-author"), require("./alert-mask"), require("./alert-dynamics"), require("./alert-signals"), require("./alert-surface"), require("./alert-events"));
  else window.AlertDesign = factory(null, window.AlertMotion, window.AlertLook, window.AlertBrush, window.AlertAuthor, window.AlertMask, window.AlertDynamics, window.AlertSignals, window.AlertSurface, window.AlertEvents);
})(function(catalog, M, Look, Brush, Author, Mask, Dynamics, Signals, Surface, Events) {
  "use strict";
  for (const spec of Brush.tools.values()) for (const [id, field] of Object.entries(spec.params)) {
    const path = "brush.params." + id, prev = M.fields.get(path);
    if (Array.isArray(field) && typeof field[0] === "number") {
      const [, min, max] = field;
      M.fields.set(path, Array.isArray(prev) ? [Math.min(min, prev[0]), Math.max(max, prev[1])] : [min, max]);
    } else if (typeof field === "string" && /^#[\da-f]{6}$/i.test(field)) M.fields.set(path, "rgb");
  }
  const { events, fields: eventFields, metrics: metric, variables } = Events;
  const weights = Object.freeze([100, 200, 300, 400, 500, 600, 700, 800, 900]);
  const effects = ["none", "fade", "slide", "bounce", "zoom", "float", "rise", "leftIn", "rightIn", "topIn", "slam", "glitch", "smear"];
  const { limits } = M;
  const maxLayers = limits.layers;
  const icons = ["girl", "mascot", "ship", "anchor", "gift_body", "lamp", "rocket", "crest", "fin_arch", "xmas10_cflake", "xmas10_star", "xmas10_tree"];
  const shapes = ["rect", "ellipse", "scope", "panel", "slant", "poly", "none"];
  const finishes = ["plain", "gold", "ice", "prism"];
  const tools = {
    component: { w: 1920, h: 1080, lock: true, shape: "none" },
    particles: { count: 60, color: "#ffdd6a", color2: "#fd3268" },
    group: { w: 1920, h: 1080, shape: "none", fillOpacity: 0, border: 0, edge: "#ffffff", color: "#262136", color2: "#151126" },
    frame: { w: 850, h: 850, shape: "scope", border: 34, edge: "#2b1a3a", color: "#3a8ae8", color2: "#c8f0ff" },
    shape: {
      w: 900,
      h: 128,
      shape: "slant",
      slant: -4,
      slantRight: -4,
      border: 5,
      edge: "#ffe14a",
      color: "#251353",
      color2: "#120836"
    },
    art: { w: 800, h: 1200, icon: "girl", lock: true },
    ticker: { w: 1920, h: 88, border: 5, edge: "#ffe14a", color: "#ff2a4a", color2: "#b8001e", ink: "#fff6c0", size: 50 },
    badge: { w: 388, h: 140, border: 8, edge: "#ffffff", color: "#fff6c0", color2: "#a86400", size: 70, multi: true },
    rays: { count: 36, multi: true, color: "#ffe14a", color2: "#7a3cff" },
    lines: { count: 90, intensity: 70 },
    clouds: { w: 840, h: 280, count: 4, intensity: 80 },
    ocean: { w: 1920, h: 280, count: 3, intensity: 65, color: "#8fd6ff", color2: "#1f74e0" },
    fleet: { w: 740, h: 245, icon: "ship", rows: 3, count: 18, grow: 1.6, intensity: 65 },
    wave: { icon: "ship", count: 5, grow: 0.85, intensity: 85, color: "#8fd6ff", color2: "#1f74e0" },
    fireworks: { count: 6, multi: true, intensity: 90 },
    coins: { count: 72, intensity: 100 },
    confetti: { count: 160, multi: true, intensity: 90 },
    led: { count: 96, multi: true, intensity: 90 },
    burst: { count: 1, grow: 0.45, intensity: 90 },
    flash: { count: 1, grow: 0.14, intensity: 65 }
  };
  const fonts = ["Noto Sans TC", "LXGW WenKai TC", "Dela Gothic One", "Noto Sans JP", "Noto Sans KR", "Arial", "Georgia", "monospace", "Fraunces", "Manrope", "JetBrains Mono"];
  const vars = ["name", "event", ...variables];
  const pieceKeys = [
    "figure",
    "pet",
    "heading",
    "byline",
    "amount",
    "message",
    "plate",
    "rim",
    "effect",
    "backdrop",
    "badge",
    "item",
    "confetti",
    "ticker",
    "accent",
    "intro",
    "sleigh",
    "tree",
    "globe",
    "snow",
    "gift",
    "star",
    "ribbon",
    "lights",
    "vehicle",
    "bubble",
    "stamp",
    "paper",
    "wave",
    "flakes",
    "globeSnow",
    "openingTitle",
    "openingCount",
    "middleTitle",
    "middleCount",
    "middleName",
    "middleLabel",
    "reaction",
    "cue",
    "scopeRim",
    "panelRim",
    "rays",
    "glints"
  ];
  const colorFx = ["none", "tint", "rainbow", "pulse", "cycle"];
  const maxFrames = limits.frames;
  const maxMarkers = 128;
  const kinds = { image: ["png", "webp", "gif", "jpg"], video: ["webm"], audio: ["wav", "mp3", "ogg"], font: ["woff2", "ttf"] };
  const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const str = (v, n) => typeof v === "string" ? v.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, "").slice(0, n) : "";
  const pick = (v, a, fallback = a[0]) => a.includes(v) ? v : fallback;
  const color = (v, def) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : def;
  function check(ok) {
    if (!ok) throw new TypeError("INVALID_DESIGN");
  }
  function asset(v, kind) {
    if (v == null || v === "") return "";
    check(typeof v === "string" && /^[0-9a-f]{64}\.[a-z0-9]{3,5}$/.test(v) && kinds[kind].includes(v.slice(65)));
    return v;
  }
  function layout(v, w, h, x = 960, y = 540) {
    return {
      x: num(v.x, 0, 1920, x),
      y: num(v.y, 0, 1080, y),
      w: num(v.w, 12, 3840, w),
      h: num(v.h, 12, 2160, h),
      angle: num(v.angle, -180, 180, 0),
      opacity: num(v.opacity, 0, 100, 100),
      visible: v.visible !== false,
      lock: v.lock !== false,
      ...v.groupScale == null ? {} : { groupScale: num(v.groupScale, 1, 400, 100) }
    };
  }
  const curves = ["linear", "smooth", "hold", "in", "out", "inOut", "back", "bounce", "bezier"];
  const bezier = (p) => [0.25, 0.1, 0.25, 1].map((fallback, i) => i % 2 ? num(p?.[i], -2, 3, fallback) : num(p?.[i], 0, 1, fallback));
  const stackKinds = ["outline", "glow", "shadow", "trail", "blur", "brightness", "saturate", "hue", "split"];
  const particleKinds = ["disc", "ring", "star", "spark", "square", "heart", "image"];
  function ease(curve, t, handles) {
    if (t <= 0 || t >= 1) return t <= 0 ? 0 : 1;
    switch (curve) {
      case "smooth":
        return t * t * (3 - 2 * t);
      case "hold":
        return 0;
      case "in":
        return t * t * t;
      case "out":
        return 1 - (1 - t) ** 3;
      case "inOut":
        return t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) ** 3;
      case "back":
        return 1 + (t - 1) ** 2 * (2.70158 * (t - 1) + 1.70158);
      case "bounce": {
        let k = t * 2.75;
        if (k < 1) return k * k;
        if (k < 2) return (k - 1.5) ** 2 + 0.75;
        if (k < 2.5) return (k - 2.25) ** 2 + 0.9375;
        return (k - 2.625) ** 2 + 0.984375;
      }
      case "bezier": {
        const [x1, y1, x2, y2] = handles || bezier();
        const cubic = (u, a, b) => 3 * u * (1 - u) * ((1 - u) * a + u * b) + u * u * u;
        let low = 0, high = 1;
        for (let j = 0; j < 16; j++) {
          const mid = (low + high) / 2;
          if (cubic(mid, x1, x2) < t) low = mid;
          else high = mid;
        }
        return cubic((low + high) / 2, y1, y2);
      }
      default:
        return t;
    }
  }
  function particles(v = {}) {
    check(obj(v));
    return {
      kind: pick(v.kind, particleKinds),
      mode: pick(v.mode, ["continuous", "burst"]),
      originX: num(v.originX, 0, 100, 50),
      originY: num(v.originY, 0, 100, 80),
      spreadX: num(v.spreadX, 0, 100, 12),
      spreadY: num(v.spreadY, 0, 100, 0),
      direction: num(v.direction, -360, 360, -90),
      cone: num(v.cone, 0, 360, 70),
      velocity: num(v.velocity, 0, 3600, 880),
      vary: num(v.vary, 0, 100, 36),
      gravity: num(v.gravity, -4e3, 4e3, 960),
      wind: num(v.wind, -4e3, 4e3, 0),
      size: num(v.size, 1, 480, 44),
      sizeEnd: num(v.sizeEnd, 0, 480, 6),
      life: num(v.life, 0.05, 30, 1.6),
      spin: num(v.spin, -1440, 1440, 160),
      fade: num(v.fade, 0, 100, 32),
      seed: Math.round(num(v.seed, 1, 9999, 29)),
      interval: num(v.interval, 0, 30, 0),
      blend: pick(v.blend, ["normal", "add"])
    };
  }
  function effectSlot(v) {
    check(obj(v) && stackKinds.includes(v.kind));
    const kind = v.kind, normal = { outline: 5, glow: 16, shadow: 6, trail: 1, blur: 4, brightness: 120, saturate: 160, hue: 30, split: 12 };
    return {
      kind,
      enabled: v.enabled !== false,
      color: color(v.color, kind === "shadow" ? "#150a26" : kind === "outline" ? "#ffffff" : "#ffb82e"),
      cycle: v.cycle === true,
      amount: num(v.amount, 0, 400, normal[kind]),
      opacity: num(v.opacity, 0, 100, kind === "trail" ? 42 : 100),
      dx: num(v.dx, -600, 600, kind === "shadow" ? 8 : 0),
      dy: num(v.dy, -600, 600, kind === "shadow" ? 12 : 0),
      copies: Math.round(num(v.copies, 1, 8, 4)),
      spacing: num(v.spacing, 0.01, 0.5, 0.05),
      delay: num(v.delay, 0, limits.duration, 0),
      end: num(v.end, 0, limits.duration, 0)
    };
  }
  function impact(v) {
    return {
      kick: num(v.kick, 0, 180, 0),
      push: num(v.push, -60, 180, 0),
      flash: num(v.flash, 0, 100, 0),
      life: num(v.life, 0.04, 6, 0.3),
      flashColor: color(v.flashColor, "#ffffff")
    };
  }
  function cue(v, duration) {
    check(obj(v));
    return {
      at: num(v.at, 0, duration, 0),
      track: Math.round(num(v.track, 1, 8, 1)),
      label: str(v.label, 36),
      trigger: pick(v.trigger, ["time", "value", "percent"]),
      source: Math.round(num(v.source, 0, 99999, 0)),
      value: num(v.value, 0, 9999999, 50),
      colorFx: pick(v.colorFx, colorFx),
      tone: color(v.tone, "#ffbb44"),
      face: pick(v.face, finishes, ""),
      caption: str(v.caption, 160),
      pop: num(v.pop, -90, 300, 20),
      ...impact(v)
    };
  }
  function link(v) {
    check(obj(v));
    return {
      track: Math.round(num(v.track, 0, 8, 0)),
      lettering: v.lettering === true,
      paint: v.paint !== false,
      bounce: v.bounce !== false,
      restart: v.restart === true
    };
  }
  function polygon(points) {
    if (points == null) return [[10, 5], [98, 0], [90, 95], [0, 100]];
    check(Array.isArray(points) && points.length >= 3 && points.length <= 20);
    return points.map((p) => {
      check(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
      return p.map((n) => num(n, 0, 100, 0));
    });
  }
  function keyframe(v, duration) {
    check(obj(v));
    return {
      at: Math.round(num(v.at, 0, duration, 0) * 100) / 100,
      dx: num(v.dx, -1920, 1920, 0),
      dy: num(v.dy, -1080, 1080, 0),
      zoom: num(v.zoom, 1, 400, 100),
      turn: num(v.turn, -720, 720, 0),
      alpha: num(v.alpha, 0, 100, 100),
      shift: num(v.shift, -720, 720, 0),
      colorFx: pick(v.colorFx, colorFx),
      tone: color(v.tone, "#ffc762"),
      curve: pick(v.curve, curves),
      ...v.curve === "bezier" ? { handles: bezier(v.handles) } : {},
      ...Number.isFinite(v.counter) ? { counter: num(v.counter, 0, 100, 0) } : {},
      ...v.camera ? { camera: true, ...impact(v), shake: num(v.shake, 0, 80, 0), frequency: num(v.frequency, 1, 60, 28) } : {},
      caption: str(v.caption, 160),
      face: pick(v.face, finishes, "")
    };
  }
  const oscillations = {
    sway: [1.8, { turn: -8 }, { turn: 8 }],
    floatUpDown: [2.4, { dy: 16 }, { dy: -16 }],
    breathe: [2.6, { zoom: 97 }, { zoom: 104 }],
    twinkle: [1.4, { alpha: 38, zoom: 78 }, { alpha: 100, zoom: 110 }]
  };
  const motionPresets = ["fleetColors", "popIn", "slideThrough", ...Object.keys(oscillations)];
  function presetFrames(id, start, end, duration) {
    check(motionPresets.includes(id));
    const from = num(start, 0, duration, 0), to = num(end, from, duration, duration);
    const frames = /* @__PURE__ */ new Map();
    function put(fraction, values2) {
      const key = keyframe({ at: from + (to - from) * fraction, curve: "smooth", ...values2 }, duration);
      frames.set(key.at, key);
    }
    if (id === "fleetColors") {
      ["#70dfff", "#52ef90", "#ff5260", "#ffe458", "#fff098"].forEach((tone, i) => put([0, 0.24, 0.44, 0.62, 0.78][i], { colorFx: i === 4 ? "rainbow" : "tint", tone, curve: "hold" }));
    } else if (id === "popIn") {
      put(0, { zoom: 40, alpha: 0 });
      put(0.16, { zoom: 125 });
      put(0.28, {});
    } else if (id === "slideThrough") {
      put(0, { dx: -420, alpha: 0 });
      put(0.22, {});
      put(0.8, {});
      put(1, { dx: 420, alpha: 0 });
    } else {
      const [period, low, high] = oscillations[id];
      const cycles = Math.max(1, Math.min(Math.floor((maxFrames - 1) / 2), Math.round((to - from) / period)));
      for (let i = 0; i <= cycles * 2; i++) put(i / (2 * cycles), i % 2 ? high : low);
    }
    return [...frames.values()];
  }
  function frameAt(l, t) {
    const keys = l.frames;
    if (!keys?.length) return null;
    const i = M.interval(keys, t);
    const a = keys[Math.max(0, i - 1)], b = keys[i];
    if (!b || a === b || a.curve === "hold" || a.at === t) return a;
    const s = (t - a.at) / (b.at - a.at);
    const k = ease(a.curve, s, a.handles);
    const v = { ...a };
    for (const key of ["dx", "dy", "zoom", "turn", "alpha", "shift"]) v[key] += (b[key] - a[key]) * k;
    for (const key of ["shake", "frequency", "counter"]) {
      if (Number.isFinite(a[key]) && Number.isFinite(b[key])) v[key] += (b[key] - a[key]) * k;
    }
    v.zoom = Math.max(1, v.zoom);
    v.alpha = num(v.alpha, 0, 100, 100);
    if (a.tone !== b.tone) {
      v.tone = "#" + [1, 3, 5].map((i2) => {
        const low = parseInt(a.tone.slice(i2, i2 + 2), 16);
        const high = parseInt(b.tone.slice(i2, i2 + 2), 16);
        return Math.round(low + (high - low) * num(k, 0, 1, 0)).toString(16).padStart(2, "0");
      }).join("");
    }
    return v;
  }
  function motion(v, duration, camera = false) {
    check(v.frames == null || Array.isArray(v.frames) && v.frames.length <= maxFrames);
    const frames = (v.frames || []).map((k) => keyframe(camera && obj(k) ? { ...k, camera: true } : k, duration)).sort((a, b) => a.at - b.at);
    return {
      ...!camera && v.gate ? { gate: Events.gate(v.gate) } : {},
      frames: frames.filter((k, i) => k.at !== frames[i + 1]?.at),
      colorFx: pick(v.colorFx, colorFx),
      tone: color(v.tone, "#ffc762"),
      period: num(v.period, 0.5, 12, 2),
      shake: num(v.shake, 0, 80, 0),
      delay: num(v.delay, 0, duration, 0),
      end: num(v.end, 0, duration, 0),
      enter: pick(v.enter, effects),
      exit: pick(v.exit, effects),
      speed: num(v.speed, 0.2, 4, 1),
      repeat: Math.round(num(v.repeat, 1, 30, 1)),
      loop: v.loop === true
    };
  }
  function resolveCues(design, values2) {
    const result = [];
    Object.defineProperty(result, "context", { value: { design, values: values2 } });
    for (const c of design.cues || []) {
      let at = c.at;
      if (c.trigger !== "time") {
        const layer2 = design.layers.find((l) => l.uid && l.uid === c.source);
        if (!layer2?.countUp || !layer2.visible) continue;
        const ancestors = [];
        let root = layer2;
        while (root.inside) {
          root = design.layers.find((l) => l.group === root.inside);
          ancestors.push(root);
        }
        if (ancestors.some((v) => !v.visible)) continue;
        const parentStart = Math.max(0, ...ancestors.map((v) => v.delay));
        const restart = (l) => l.link?.restart && l.link.track;
        const first = (l) => restart(l) ? Math.min(...design.cues.filter((v) => v.trigger === "time" && v.at >= l.delay && v.track === l.link.track).map((v) => v.at)) : l.delay;
        const origin = first(layer2);
        const key = layer2.text?.match(Events.counters)?.[1];
        const sequence = Events.counter(values2[key]);
        if (c.trigger === "value" && (!sequence || c.value > sequence.total)) continue;
        const fraction = c.trigger === "percent" ? c.value / 100 : sequence.crossing(c.value);
        if (fraction > 1) continue;
        const stop = Math.min(design.duration, ...[layer2, ...ancestors].map((l) => l.end > l.delay ? l.end : design.duration));
        const earliest = Math.max(origin, parentStart, ...ancestors.map(first));
        if (earliest >= stop) continue;
        const reached = (time) => {
          const pct = frameAt(layer2, time)?.counter;
          const k = Number.isFinite(pct) ? pct / 100 : ease(layer2.countCurve, (time - origin) / layer2.countUp);
          return k >= fraction - 1e-10;
        };
        const end = layer2.frames.some((k) => Number.isFinite(k.counter)) ? stop : Math.max(earliest, Math.min(stop, origin + layer2.countUp));
        let left = earliest, right = left;
        const stops = layer2.frames.map((k) => k.at).filter((t) => t > left && t < end);
        stops.push(end);
        for (const stopAt of stops) {
          const start = right;
          const steps = layer2.frames.length ? 48 : 120;
          for (let i = 1; i <= steps && !reached(right); i++) {
            left = right;
            right = i === steps ? stopAt : start + (stopAt - start) * i / steps;
          }
          if (reached(right)) break;
        }
        if (!reached(right)) continue;
        for (let j = 0; j < 22; j++) {
          const mid = (left + right) / 2;
          if (reached(mid)) right = mid;
          else left = mid;
        }
        at = Math.round(right * 1e6) / 1e6;
        if (at >= stop) continue;
      }
      result.push({ ...c, at, item: c });
    }
    return result.sort((a, b) => a.at - b.at);
  }
  function pulse(c, t) {
    const age = t - c.at;
    return age < 0 || age >= c.life ? 0 : (1 - age / c.life) ** 3;
  }
  function wholeAt(design, t, cues = []) {
    const p = poseAt(design.whole, t, design.duration);
    if (!p) return null;
    const camera = design.camera, f = camera && frameAt(camera, t);
    let amplitude = f?.shake || 0, push = 0, flash = 0;
    const hit = (c) => {
      const q = pulse(c, t);
      if (!q) return;
      push += c.push * q;
      amplitude += c.kick * q;
      if (c.flash * q > flash) {
        flash = c.flash * q;
        p.flashColor = c.flashColor;
      }
    };
    for (const c of cues) hit(c);
    for (const c of camera?.frames || []) hit(c);
    p.flash = flash;
    const beat = Math.floor(t * (f?.frequency || 30));
    p.scale *= Math.max(0.01, ((f?.zoom || 100) + push) / 100);
    p.x += (f?.dx || 0) + Math.sin(beat * 17.73) * amplitude;
    p.y += (f?.dy || 0) + Math.sin(beat * 28.38) * amplitude * 0.72;
    p.angle += f?.turn || 0;
    return p;
  }
  function poseAt(l, t, duration, cues = [], depth = 0) {
    const until = l.end > l.delay ? l.end : duration;
    if (l.visible === false || t < l.delay || t >= until || l.gate && !Events.allowed(l.gate, cues.context?.values)) return null;
    const original = l, clock = t;
    if (l.stages && cues.context) t = Signals.stageTime(l, t, cues.context);
    if (l.tracks) l = M.styleAt(l, t, ease);
    if (l.drivers && cues.context) l = Signals.driven(l, t, cues.context, ease);
    const f = frameAt(l, t);
    let x = (l.x || 0) + (f?.dx || 0), y = (l.y || 0) + (f?.dy || 0);
    let scale = (f?.zoom ?? 100) * (l.groupScale ?? 100) / 1e4, alpha = (l.opacity ?? 100) * (f?.alpha ?? 100) / 1e4;
    let signal;
    const sync = l.link;
    if (sync?.track) {
      for (const c of cues) {
        if (c.at > t) break;
        if (c.track === sync.track && c.at >= l.delay) signal = c;
      }
      if (sync.restart && !signal) return null;
      if (signal && sync.bounce) scale *= 1 + signal.pop * pulse(signal, t) / 100;
    }
    const elapsed = t - (signal && sync.restart ? signal.at : l.delay);
    let skew = 0, tear = 0, smear = false;
    if (l.shake) {
      const beat = Math.floor(elapsed * 30);
      x += Math.sin(beat * 27.3) * l.shake;
      y += Math.sin(beat * 81.5) * l.shake * 0.7;
    }
    function effect(kind, k, sign) {
      if (kind === "none") return;
      const q = 1 - k;
      alpha *= Math.min(1, k * (kind === "fade" ? 1 : 2.5));
      if (kind === "slide") x -= sign * 450 * q * q;
      if (kind === "rise") y += sign * 200 * q * q;
      if (kind === "zoom") scale *= 0.38 + 0.62 * k;
      if (kind === "bounce") scale *= Math.max(0.01, 1 - Math.cos(10 * k) * q * q);
      if (kind === "float") y += Math.sin(k * 2 * Math.PI) * 26;
      if (kind === "leftIn") x -= 2080 * q ** 4;
      if (kind === "rightIn") x += 2080 * q ** 4;
      if (kind === "topIn") y -= 1280 * q ** 4;
      if (kind === "slam") scale *= 1 + 2 * q * q * Math.cos(6 * k);
      if (kind === "smear" && q > 0) {
        smear = true;
        tear = Math.max(tear, q);
        scale *= 1 + q * q * 0.34;
        x += Math.sin(Math.floor(t * 60) * 19) * q * 68;
      }
      if (kind === "glitch") {
        const beat = Math.floor(t * 36);
        tear = Math.max(tear, q);
        x += q * Math.sin(beat * 12.4) * 180;
        skew = q * Math.sin(beat * 4.1) * 27;
        scale *= 1 + q * 0.22;
      }
    }
    const phase = elapsed * l.speed / (l.enter === "float" ? 1.5 : 0.5);
    effect(l.enter, l.loop || phase < l.repeat ? phase % 1 : 1, 1);
    effect(l.exit, Math.min(1, (until - t) * l.speed / 0.45), -1);
    const paint = signal && sync.paint ? signal : null;
    const fx = paint?.colorFx ?? f?.colorFx ?? l.colorFx, cycle = elapsed / l.period % 1;
    if (fx === "pulse") alpha *= 0.7 + Math.cos(cycle * 2 * Math.PI) * 0.3;
    const pos = {
      x,
      y,
      scale,
      alpha,
      angle: (l.angle || 0) + (f?.turn || 0),
      elapsed,
      restartAt: sync?.restart ? signal.at : null,
      caption: signal && sync.lettering && signal.caption || f?.caption || "",
      face: paint?.face || f?.face || l.finish,
      counter: f?.counter,
      skew,
      tear,
      smear,
      fx,
      tone: paint?.tone || f?.tone || l.tone,
      cycle,
      hue: (l.hue || 0) + (f?.shift || 0)
    };
    if (original !== l) pos.style = l;
    M.transform(pos, l, t, ease);
    if (cues.context && (l.distance || cues.context.design.lens?.blur) && l.type) Signals.depth(pos, l, t, cues.context, frameAt);
    if (original.stages) pos.sampleTime = t;
    return original.follow ? Signals.follow(pos, original, clock, duration, cues, poseAt, depth) : pos;
  }
  function tint(v) {
    return {
      hue: num(v.hue, -180, 180, 0),
      saturation: num(v.saturation, 0, 250, 100),
      brightness: num(v.brightness, 0, 200, 100)
    };
  }
  function isFrame(l) {
    return l?.type === "effect" && (l.effect === "frame" || l.effect === "group" || Brush.isGroup(l));
  }
  function layer(v, duration = limits.duration) {
    const out = basicLayer(v, duration);
    if (v.effect === "component") {
      check(v.type === "effect" && Number.isInteger(v.component) && v.component > 0 && v.component <= 99999);
      out.component = v.component;
      out.offset = num(v.offset, 0, limits.duration, 0);
      out.w = 1920;
      out.h = 1080;
      out.lock = true;
      out.groupScale = num(v.groupScale, 1, 400, 100);
    }
    Look.normalize(out, v);
    Dynamics.normalize(out, v);
    if (v.mask) out.mask = Mask.normalize(v.mask, duration);
    Surface.normalize(out, v, asset);
    Signals.normalizeLayer(out, v, duration);
    return M.extend(out, v, duration, curves, bezier);
  }
  function basicLayer(v, duration) {
    check(obj(v) && ["text", "image", "video", "effect"].includes(v.type));
    const text = v.type === "text";
    const tool = v.type === "effect";
    if (tool) {
      check(typeof v.effect === "string" && (v.effect === "paint" || Object.hasOwn(tools, v.effect)));
      if (v.effect === "paint") {
        const spec = Brush.tools.get(v.brush?.kind);
        check(spec);
        v = { w: spec.w || 1920, h: spec.h || 1080, lock: false, ...v };
      } else v = { w: 1920, h: 1080, lock: false, ...tools[v.effect], ...v };
    }
    const out = {
      type: v.type,
      ...layout(v, text ? 1120 : 460, text ? 180 : 460),
      ...motion(v, duration),
      behind: v.behind === true,
      flipX: v.flipX === true,
      flipY: v.flipY === true,
      ...tint(v)
    };
    out.label = str(v.label, 36);
    if (str(v.folder, 36).trim()) out.folder = str(v.folder, 36).trim();
    if (v.type === "image" || v.type === "video" || tool && v.effect === "art") {
      out.glow = num(v.glow, 0, 28, 0);
      out.glowColor = color(v.glowColor, "#ffcc45");
      out.glowCycle = v.glowCycle === true;
    }
    if (v.stack != null) {
      check(Array.isArray(v.stack) && v.stack.length <= limits.stack);
      out.stack = v.stack.map(effectSlot);
      check(out.stack.filter((s) => s.kind === "trail").length <= 1);
    }
    if (v.link) out.link = link(v.link);
    if (v.uid) out.uid = Math.round(num(v.uid, 1, 99999, 1));
    out.inside = Math.round(num(v.inside, 0, maxLayers, 0));
    if (isFrame(v) && out.inside === Math.round(num(v.group, 1, maxLayers, 1))) out.inside = 0;
    if (out.inside) {
      out.x = num(v.x, -1920, 3840, out.x);
      out.y = num(v.y, -1080, 2160, out.y);
    }
    if (tool) {
      if (v.effect === "paint") {
        out.effect = "paint";
        out.brush = Brush.read(v.brush, duration);
        const { params } = out.brush;
        if ("icon" in params) out.asset = asset(v.asset, "image");
        if ("family" in params) {
          out.font = pick(v.font, fonts);
          out.fontAsset = asset(v.fontAsset, "font");
          out.systemFont = str(v.systemFont, 256);
          out.systemFontId = typeof v.systemFontId === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(v.systemFontId) ? v.systemFontId : "";
          out.size = params.size || 80;
          out.weight = 900;
          out.text = params.text || params.target || "";
        }
        out.x = num(v.x, -8e3, 8e3, 960);
        out.y = num(v.y, -8e3, 8e3, 540);
        out.groupScale = num(v.groupScale, 1, 400, 100);
        out.shape = "none";
        out.group = isFrame(v) ? Math.round(num(v.group, 1, maxLayers, 1)) : 0;
        return out;
      }
      if (isFrame(v)) out.groupScale = num(v.groupScale, 1, 400, 100);
      if (v.effect === "particles") out.particles = particles(v.particles);
      if (v.effect === "rays") Object.assign(out, {
        softness: num(v.softness, 0, 100, 0),
        focusX: num(v.focusX, 0, 100, 50),
        focusY: num(v.focusY, 0, 100, 50)
      });
      if (v.effect === "fleet") Object.assign(out, {
        order: pick(v.order, ["default", "near", "far"]),
        curveGrow: pick(v.curveGrow, curves, "linear")
      });
      if (v.shape === "poly") out.points = polygon(v.points);
      const art = ["art", "fleet", "wave"].includes(v.effect) || out.particles?.kind === "image";
      const icon = art ? pick(v.icon, [...icons, "custom"], tools[v.effect].icon || "xmas10_star") : "";
      const file = icon === "custom" ? asset(v.asset, "image") : "";
      check(icon !== "custom" || !!file);
      return Object.assign(out, {
        effect: v.effect,
        icon,
        asset: file,
        group: isFrame(v) ? Math.round(num(v.group, 1, maxLayers, 1)) : 0,
        shape: pick(v.shape, shapes),
        slant: num(v.slant, -45, 45, 0),
        slantRight: num(v.slantRight, -45, 45, 0),
        fillOpacity: num(v.fillOpacity, 0, 100, 100),
        border: num(v.border, 0, 60, 0),
        edge: color(v.edge, "#151126"),
        color: color(v.color, "#ffffff"),
        color2: color(v.color2, "#ffce51"),
        ink: color(v.ink, "#ffffff"),
        text: str(v.text, 180),
        size: num(v.size, 8, 320, 64),
        count: Math.round(num(v.count, 0, 240, 1)),
        rows: Math.round(num(v.rows, 1, 6, 1)),
        crew: Math.round(num(v.crew, 0, 2, 0)),
        rate: num(v.rate, 0.1, 5, 1),
        intensity: num(v.intensity, 0, 100, 75),
        grow: num(v.grow, 0, limits.duration, 0),
        multi: v.multi === true,
        reverse: v.reverse === true
      });
    }
    if (!text) {
      out.asset = asset(v.asset, v.type);
      check(out.asset);
      return out;
    }
    return Object.assign(out, {
      text: str(v.text, 500),
      font: pick(v.font, fonts),
      fontAsset: asset(v.fontAsset, "font"),
      finish: pick(v.finish, finishes),
      depth: num(v.depth, 0, 40, 0),
      rim: num(v.rim, 0, 24, 0),
      countUp: num(v.countUp, 0, limits.duration, 0),
      countCurve: pick(v.countCurve, curves, "linear"),
      autoFit: v.autoFit === true,
      originalText: v.originalText === true,
      systemFont: str(v.systemFont, 256),
      systemFontId: typeof v.systemFontId === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(v.systemFontId) ? v.systemFontId : "",
      size: num(v.size, 8, 320, 78),
      weight: pick(v.weight, weights, 900),
      color: color(v.color, "#ffffff"),
      accent: color(v.accent, "#ffcc65"),
      nameSize: num(v.nameSize, 25, 300, 100),
      outline: num(v.outline, 0, 30, 6),
      stroke: color(v.stroke, "#211929"),
      shadow: num(v.shadow, 0, 60, 8),
      align: pick(v.align, ["center", "left", "right"]),
      wrap: v.wrap === true,
      spacing: num(v.spacing, -10, 60, 0),
      leading: num(v.leading, 0.8, 2.5, 1.2)
    });
  }
  function piece(v, duration = limits.duration) {
    check(obj(v) && v.type !== "effect");
    const r = layout(v.ref || v, 360, 200);
    const { x, y, w, h } = r;
    const p = v.type ? layer({ ...v, inside: 0 }, duration) : {
      ...layout(v, w, h, x, y),
      ...motion(v, duration),
      flipX: v.flipX === true,
      flipY: v.flipY === true,
      ...tint(v)
    };
    if (!v.type) {
      Surface.normalize(p, v, asset);
      M.extend(p, v, duration, curves, bezier);
    }
    return { ...p, ref: { x, y, w, h } };
  }
  function normalizeEvent(out, raw) {
    if (raw.visualEvent != null && raw.visualEvent !== out.event) out.visualEvent = raw.visualEvent;
    if (raw.eventMap != null) {
      const map = {};
      check(obj(raw.eventMap));
      for (const [key, v] of Object.entries(raw.eventMap)) {
        check(variables.includes(key) && !eventFields[out.event].includes(key) && obj(v));
        if (v.field != null) {
          check(v.value == null && (eventFields[out.event].includes(v.field) || v.field === "name"));
          check(Events.text.includes(key) || Events.numeric.includes(v.field) || v.field === "amount");
          map[key] = { field: v.field };
        } else {
          check(typeof v.value === "string" || Number.isFinite(v.value));
          const value = String(v.value);
          if (!Events.text.includes(key)) check(value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1e12);
          map[key] = { value: str(value, 160) };
        }
      }
      if (Object.keys(map).length) out.eventMap = map;
    }
    if (raw.eventCopy) {
      check(obj(raw.eventCopy));
      out.eventCopy = {};
      for (const k of ["title", "byline", "detail", "ticker", "badge"]) out.eventCopy[k] = str(raw.eventCopy[k], 160);
      if (raw.eventCopy.unit != null) out.eventCopy.unit = str(raw.eventCopy.unit, 80);
    }
  }
  function quantity(value) {
    if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.min(1e12, Math.round(value)));
    const clean = String(value ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
    return clean ? quantity(+clean[0]) : 0;
  }
  function mapped(design, raw) {
    if (!design?.eventMap && !design?.visualEvent && !design?.eventCopy) return raw;
    const values2 = { ...raw }, available = eventFields[design.event];
    for (const key of variables) {
      if (available.includes(key)) continue;
      const binding = design.eventMap?.[key];
      const replacement = binding?.field ? raw[binding.field] : binding?.value;
      if (!binding && !Object.hasOwn(raw, key)) continue;
      values2[key] = Events.text.includes(key) ? String(replacement ?? "") : quantity(replacement);
    }
    return values2;
  }
  function choices(event, data = catalog) {
    if (!events.includes(event)) return [];
    const group = event === "resub" || event === "follow" || !Events.native.includes(event) ? "sub" : event;
    const rows = group === "donation" ? data.donation : data.tiers.filter((t) => t.group === group);
    return rows.flatMap((t) => t.variants.map((v) => ({ tier: t.id, ...v }))).filter((v) => Events.native.includes(event) && event !== "follow" || v.index < 5);
  }
  function normalize(input, data = catalog) {
    check(obj(input) && input.version === 1 && events.includes(input.event));
    const { tier, variant, event } = input;
    check(typeof tier === "string" && Number.isInteger(variant));
    const visualEvent = input.visualEvent ?? event;
    check(events.includes(visualEvent));
    const match = data && choices(visualEvent, data).find((v) => v.tier === tier && v.index === variant);
    check(!data || match);
    check(Array.isArray(input.layers) && input.layers.length <= maxLayers);
    const duration = num(input.duration, 1, limits.duration, match?.dur || 4);
    const layers = input.layers.map((v) => layer(v, duration));
    const groups = layers.filter(isFrame).map((l) => l.group);
    check(groups.length === new Set(groups).size && layers.every((l) => !l.inside || groups.includes(l.inside)));
    const uids = layers.map((l) => l.uid).filter(Boolean);
    check(new Set(uids).size === uids.length);
    Signals.validateLinks(layers);
    for (const l of layers) {
      let node = l, depth = 0;
      while (node.inside) {
        check(++depth <= 8);
        node = layers.find((f) => f.group === node.inside);
        check(node.effect === "paint" === (l.effect === "paint"));
      }
    }
    check(input.cues == null || Array.isArray(input.cues) && input.cues.length <= limits.cues);
    const camera = motion(input.camera || {}, duration, true);
    const b = input.base || {}, a = input.sound || {}, c = input.code || {};
    check(input.audio == null || Array.isArray(input.audio) && input.audio.length < limits.audio);
    check(input.components == null || Array.isArray(input.components) && input.components.length <= limits.components);
    const components = (input.components || []).map((v) => {
      check(obj(v) && Number.isInteger(v.id) && v.id > 0 && v.id <= 99999);
      const sub = normalize({ version: 1, event, visualEvent, tier, variant, duration: v.duration, layers: v.layers, cues: v.cues, camera: v.camera, whole: v.whole, dials: v.dials, lens: v.lens, markers: v.markers }, data);
      return {
        id: v.id,
        name: str(v.name, 60),
        duration: sub.duration,
        layers: sub.layers,
        cues: sub.cues,
        camera: sub.camera,
        whole: sub.whole,
        ...sub.markers ? { markers: sub.markers } : {},
        ...sub.lens ? { lens: sub.lens } : {},
        ...sub.dials ? { dials: sub.dials } : {}
      };
    });
    const table = new Map(components.map((v) => [v.id, v]));
    check(components.length === table.size);
    let total = layers.length;
    for (const l of layers) if (l.effect === "component") {
      const comp = table.get(l.component);
      check(comp);
      total += comp.layers.length + 1;
    }
    check(total <= limits.expanded);
    if (c.draw != null) check(typeof c.draw === "string" && c.draw.length <= 64e3);
    const card = input.card || {};
    const pieces = {};
    if (input.pieces != null) {
      check(obj(input.pieces));
      for (const [key, value] of Object.entries(input.pieces)) {
        check(pieceKeys.includes(key));
        pieces[key] = piece(value, duration);
      }
    }
    if (!input.splitParts) {
      const inherit = (key, from) => {
        if (pieces[from] && !pieces[key]) pieces[key] = piece(pieces[from], duration);
      };
      if (tier === "r4" && variant < 2) {
        for (const key of ["openingTitle", "middleTitle", "reaction", "cue"]) inherit(key, "heading");
        inherit(variant ? "middleCount" : "openingCount", "amount");
        inherit("middleName", "byline");
        inherit("middleLabel", "accent");
        inherit("panelRim", "rim");
        inherit("rays", "backdrop");
        inherit("glints", "backdrop");
      }
      const theme = variant - (tier[0] === "d" ? 8 : tier[0] === "r" ? 2 : 5);
      if (theme === 2) {
        inherit("globeSnow", "snow");
        inherit("flakes", ["d4", "g50", "g100", "r4"].includes(tier) ? "confetti" : "snow");
      } else if (theme === 0 && !["sub", "g1", "g5", "r1", "d1"].includes(tier)) {
        inherit("flakes", ["d2", "g10", "r2"].includes(tier) ? "effect" : "confetti");
      }
    }
    const part = (key, x, y, w, h) => key !== "faceBox" && input[key]?.type === "text" ? layer({ ...input[key], inside: 0 }, duration) : {
      ...layout(input[key] || {}, w, h, x, y),
      ...motion(input[key] || {}, duration)
    };
    const out = {
      version: 1,
      splitParts: true,
      event,
      tier,
      variant,
      duration,
      base: { ...layout(b, 1920, 1080), ...motion(b, duration) },
      pieces,
      whole: motion(input.whole || {}, duration),
      camera,
      cues: (input.cues || []).map((v) => cue(v, duration)),
      card: {
        custom: card.custom === true,
        top: color(card.top, "#22184a"),
        bottom: color(card.bottom, "#0c0820"),
        edge: color(card.edge, "#ffffff"),
        highlight: color(card.highlight, "#77dfff"),
        thickness: num(card.thickness, 0, 24, 6),
        glow: num(card.glow, 0, 72, 30),
        slant: num(card.slant, -90, 90, 34),
        radius: num(card.radius, 0, 92, 0),
        crop: pick(card.crop, ["circle", "round", "square", "free"]),
        border: num(card.border, 0, 20, 10)
      },
      // 卡片的元件在固定位置交給原動畫繪製，儲存相對於原稿的移動和縮放。
      faceBox: part("faceBox", 200, 820, 236, 236),
      titleBox: part("titleBox", 620, 842, 540, 96),
      lineBox: part("lineBox", 625, 912, 545, 48),
      title: str(input.title, 90),
      caption: str(input.caption, 160),
      portrait: asset(input.portrait, "image"),
      mascot: asset(input.mascot, "image"),
      layers,
      sound: M.audio(a, duration, asset, curves, bezier),
      ...input.audio ? { audio: input.audio.map((s) => M.audio(s, duration, asset, curves, bezier)) } : {},
      ...components.length ? { components } : {},
      code: {
        enabled: c.enabled === true,
        html: str(c.html, 8e3),
        css: str(c.css, 8e3),
        js: str(c.js, 4e3),
        ...c.draw ? { draw: str(c.draw, 64e3) } : {},
        ...c.params ? { params: M.params(c.params) } : {}
      }
    };
    for (const name of ["faceBox", "titleBox", "lineBox"]) {
      if (!input[name] || out[name].type) continue;
      Surface.normalize(out[name], input[name], asset);
      M.extend(out[name], input[name], duration, curves, bezier);
    }
    if (Array.isArray(input.markers) && input.markers.length) {
      out.markers = input.markers.slice(0, maxMarkers).filter((m) => Number.isFinite(m?.at)).map((m) => ({ at: num(m.at, 0, out.duration, 0), label: str(m.label, 48) })).sort((a2, b2) => a2.at - b2.at);
    }
    if (input.fullParticles === true) out.fullParticles = true;
    if (input.livePlayback) {
      const { mode, from, to } = input.livePlayback;
      const end = num(to, 0.01, duration, duration);
      out.livePlayback = { mode: pick(mode, ["loop", "hold", "pingpong"]), from: num(from, 0, end - 0.01, 0), to: end };
    }
    normalizeEvent(out, input);
    Signals.normalize(out, input);
    if (input.author) Author.normalize(out, input.author);
    return out;
  }
  function assets(design) {
    const layers = [...design.layers, ...(design.components || []).flatMap((c) => c.layers), ...Object.values(design.pieces || {}), design.titleBox, design.lineBox, design.faceBox].filter(Boolean);
    return [...new Set([design.portrait, design.mascot, design.sound?.asset, ...(design.audio || []).map((s) => s.asset), ...layers.flatMap((l) => [l.asset, l.fontAsset, l.surface?.asset])].filter(Boolean))];
  }
  function values(message) {
    return mapped(message.design, {
      ...message.live || !Events.native.includes(message.eventType) ? Events.live(message.live) : {},
      name: message.anonymous ? "" : str(message.name, 60),
      months: num(message.months, 0, 9999, 0),
      count: num(message.n, 0, 9999999, 0),
      amount: str(message.amountText, 40),
      message: str(message.message, 400),
      viewers: message.eventType === "raid" ? num(message.n, 0, 9999999, 0) : 0,
      event: pick(message.eventType, events)
    });
  }
  function expand(text, values2) {
    return text.replace(/\{([a-zA-Z]+)\}/g, (all, key) => Object.hasOwn(values2, key) && ["string", "number"].includes(typeof values2[key]) ? String(values2[key]) : all);
  }
  const exampleDictionaries = /* @__PURE__ */ new WeakMap();
  function localizeExample(item, catalogs, locale) {
    const source = catalogs?.["zh-TW"], target = catalogs?.[locale];
    if (!source || !target || source === target) return item;
    const name = target["alertDesign.example.name." + item.id] || item.name;
    if (!item.design) return { ...item, name };
    let dict = exampleDictionaries.get(target);
    if (!dict) {
      dict = { layer: /* @__PURE__ */ new Map(), copy: /* @__PURE__ */ new Map() };
      for (const key of Object.keys(source)) {
        const group = /^alertDesign\.example\.(layer|copy)\./.exec(key)?.[1];
        if (group && target[key]) dict[group].set(source[key], target[key]);
      }
      exampleDictionaries.set(target, dict);
    }
    const design = JSON.parse(JSON.stringify(item.design));
    const copy = (value) => dict.copy.get(value) || value;
    for (const scope of [design, ...design.components || []]) {
      for (const cue2 of scope.cues || []) cue2.caption = copy(cue2.caption);
      for (const layer2 of scope.layers || []) {
        if (layer2.label) layer2.label = dict.layer.get(layer2.label) || layer2.label;
        const params = layer2.brush?.params;
        if (layer2.text && !layer2.brush?.translations?.[locale]?.text) layer2.text = copy(layer2.text);
        if (params?.text && !layer2.brush.translations?.[locale]?.text) params.text = copy(params.text);
        for (const step of params?.steps || []) if (step.text) step.text = copy(step.text);
      }
    }
    return { ...item, name, design };
  }
  return {
    Events,
    localizeExample,
    normalize,
    choices,
    eventFields,
    metric,
    quantity,
    mapped,
    layer,
    piece,
    pieceKeys,
    assets,
    values,
    expand,
    events,
    effects,
    weights,
    fonts,
    vars,
    curves,
    ease,
    bezier,
    polygon,
    stackKinds,
    effectSlot,
    particleKinds,
    particles,
    link,
    cue,
    resolveCues,
    wholeAt,
    limits,
    keyframe,
    presetFrames,
    motionPresets,
    frameAt,
    poseAt,
    maxFrames,
    maxMarkers,
    colorFx,
    maxLayers,
    tools,
    shapes,
    icons,
    finishes,
    isFrame
  };
});
