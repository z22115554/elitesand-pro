// js/alert-events.js
(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create();
  else window.AlertEvents = create();
})(function() {
  "use strict";
  const state = ["title", "unit", "current", "target", "progress", "total", "delta", "level", "remaining", "phase", "winner"];
  const specs = {
    sub: { label: "alertShow.simSub", fields: [] },
    resub: { label: "alertShow.simResub", fields: ["months", "message"], metric: "months" },
    gift: { label: "alertShow.simGift", fields: ["count"], metric: "count" },
    follow: { label: "alertShow.simFollow", fields: [] },
    raid: { label: "alertShow.simRaid", fields: ["viewers"], metric: "viewers" },
    donation: { label: "alertDesign.donation", fields: ["amount", "message"], metric: "amount" },
    bits: { fields: ["bits", "message", "title", "key"], metric: "bits", variants: ["cheer", "power_up", "custom_power_up"] },
    reward: { fields: ["title", "points", "message", "key"], metric: "points" },
    firstChat: { fields: ["message", "title"] },
    chat: { fields: ["message", "key", "title"] },
    custom: { fields: ["title", "count", "message", "key", "amount"], metric: "count" },
    membership: { fields: ["title", "months", "message", "key"], metric: "months", variants: ["newSponsorEvent", "memberMilestoneChatEvent"] },
    superchat: { fields: ["amount", "message", "title", "key"], metric: "amount", variants: ["superChatEvent", "superStickerEvent"] },
    goal: { fields: state, metric: "current", mode: "goal" },
    milestone: { fields: [...state, "milestone"], metric: "milestone", mode: "stage" },
    credits: { fields: [...state, "page", "pages", "people"], metric: "people", mode: "stage" },
    hype: { fields: state, metric: "level", mode: "activity" },
    twitchGoal: { fields: [...state, "key"], metric: "current", mode: "activity" },
    poll: { fields: state, metric: "total", mode: "activity" },
    prediction: { fields: state, metric: "total", mode: "activity" }
  };
  const events = Object.keys(specs);
  const native = events.filter((id) => specs[id].label);
  const activities = events.filter((id) => specs[id].mode === "activity");
  const inputs = events.filter((id) => !specs[id].mode);
  const variants = Object.fromEntries(events.filter((id) => specs[id].variants).map((id) => [id, specs[id].variants]));
  const fields = Object.fromEntries(events.map((id) => [id, specs[id].fields]));
  const labels = Object.fromEntries(events.map((id) => [id, specs[id].label || "alertDesign.events." + id]));
  const metrics = Object.fromEntries(events.filter((id) => specs[id].metric).map((id) => [id, specs[id].metric]));
  const numeric = ["count", "viewers", "months", "bits", "points", "current", "target", "progress", "total", "delta", "level", "remaining", "milestone", "page", "pages", "people"];
  const text = ["message", "amount", "title", "unit", "phase", "winner", "key"];
  const variables = [...numeric, ...text];
  function variableKey(id, context) {
    const event = typeof context === "string" ? context : context?.eventMap?.[id] ? context.visualEvent : context?.event;
    if (id === "months" && event === "membership") return "alertDesign.live.membershipMonths";
    if (id === "amount" && event !== "donation") return "alertDesign.live.amount";
    if (id === "count" && event !== "gift") return "alertDesign.live.count";
    return ["count", "viewers", "months", "amount", "message", "name", "event"].includes(id) ? id : "alertDesign.live." + id;
  }
  const number = (value, max = 1e12, min = 0) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 0;
  const clean = (value, max = 100) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0, max) : "";
  const counterFields = [...numeric, "amount"];
  const counters = new RegExp("\\{(" + counterFields.join("|") + ")\\}");
  const counterParts = new RegExp("(\\{(?:name|" + counterFields.join("|") + ")\\})", "g");
  function counter(value) {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const text2 = String(value);
    const match = /^([^\d]*)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,6}))?([^\d.,]*)$/u.exec(text2);
    if (!match) return null;
    const [, prefix, integer, fraction = "", suffix] = match;
    const scale = 10 ** fraction.length;
    const end = Number(integer.replaceAll(",", "") + fraction);
    if (!Number.isSafeInteger(end) || end < 1) return null;
    const start = fraction ? 0 : 1;
    const grouped = integer.includes(",");
    return {
      text: text2,
      total: end / scale,
      crossing(value2) {
        return end === start ? 0 : Math.max(0, (Math.ceil(value2 * scale - 1e-8) - start) / (end - start));
      },
      at(progress) {
        if (progress >= 1) return text2;
        const step = start + Math.floor((end - start) * Math.max(0, progress));
        const digits = String(Math.floor(step / scale));
        const whole = grouped ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : digits;
        const part = fraction ? "." + String(step % scale).padStart(fraction.length, "0") : "";
        return prefix + whole + part + suffix;
      }
    };
  }
  const gateFields = ["name", "event", "source", ...variables];
  const operators = (field) => numeric.includes(field) ? ["gte", "lte", "gt", "lt", "eq", "ne", "range"] : ["eq", "ne", "contains", "filled", "empty"];
  function gate(raw) {
    const err = () => {
      throw new TypeError("INVALID_DESIGN");
    };
    if (!Array.isArray(raw?.rules) || raw.rules.length < 1 || raw.rules.length > 12) err();
    return { mode: raw.mode === "any" ? "any" : "all", rules: raw.rules.map((rule) => {
      if (!gateFields.includes(rule?.field) || !operators(rule.field).includes(rule.op)) err();
      const { field, op } = rule;
      if (!numeric.includes(field)) return { field, op, value: clean(rule.value, 120) };
      const checked = (value) => {
        if (!Number.isFinite(value)) err();
        return number(value, 1e12, -1e12);
      };
      return { field, op, value: checked(rule.value), ...op === "range" ? { max: checked(rule.max) } : {} };
    }) };
  }
  function allowed(gate2, values) {
    if (!gate2 || !values) return true;
    return gate2.rules[gate2.mode === "any" ? "some" : "every"](({ field, op, value, max }) => {
      const have = values[field] ?? (numeric.includes(field) ? 0 : "");
      switch (op) {
        case "eq":
          return have === value;
        case "ne":
          return have !== value;
        case "gt":
          return have > value;
        case "gte":
          return have >= value;
        case "lt":
          return have < value;
        case "lte":
          return have <= value;
        case "range":
          return have >= value && have <= max;
        case "filled":
          return !!have;
        case "empty":
          return !have;
        case "contains":
          return String(have).toLowerCase().includes(value.toLowerCase());
        default:
          return false;
      }
    });
  }
  function rows(list, type, max) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, max).map((row) => {
      const value = number(row?.value);
      if (type === "choices") return { title: clean(row?.title, 120), value, won: row?.won === true };
      const anonymous = row?.anonymous === true || !row?.name;
      const item = { name: anonymous ? "" : clean(row.name, 60), anonymous, value };
      if (type === "leaders" && row?.type) item.type = clean(row.type, 36);
      if (type === "entries") Object.assign(item, { at: number(row?.at, 1e14), type: clean(row?.type, 36) });
      return item;
    });
  }
  function live(raw = {}) {
    const v = raw && typeof raw === "object" ? raw : {};
    return {
      title: clean(v.title, 160),
      unit: clean(v.unit, 24),
      key: clean(v.key, 120),
      phase: clean(v.phase, 32),
      source: clean(v.source, 32),
      winner: clean(v.winner, 160),
      level: number(v.level),
      current: number(v.current),
      target: number(v.target),
      total: number(v.total),
      progress: number(v.progress, 100),
      delta: number(v.delta, 1e12, -1e12),
      remaining: number(v.remaining),
      page: number(v.page),
      pages: number(v.pages),
      people: number(v.people),
      milestone: number(v.milestone),
      bits: number(v.bits),
      points: number(v.points),
      entries: rows(v.entries, "entries", 100),
      leaders: rows(v.leaders, "leaders", 10),
      choices: rows(v.choices, "choices", 25),
      clockOrigin: number(v.clockOrigin, 1e14)
    };
  }
  const isVote = (event) => event === "poll" || event === "prediction";
  const totalOf = (choices) => number(choices.reduce((sum, row) => sum + number(row.value), 0));
  function sample(event) {
    const choices = [{ title: "Luna", value: 53 }, { title: "Mika", value: 34 }, { title: "Aki", value: 13 }];
    const voting = isVote(event);
    const votes = totalOf(choices);
    return {
      name: "Mika",
      months: 6,
      count: 5,
      viewers: 23,
      amount: "NT$ 500",
      message: "",
      title: "Studio",
      unit: "",
      current: voting ? votes : 650,
      target: voting ? 0 : 1e3,
      progress: 65,
      total: voting ? votes : 12,
      remaining: 90,
      level: 3,
      delta: 50,
      milestone: 500,
      page: 1,
      pages: 3,
      people: 32,
      phase: "progress",
      key: "",
      bits: 250,
      points: 500,
      winner: "Luna",
      source: "sample",
      entries: Array.from({ length: 12 }, (_, i) => ({ name: ["Mika", "Luna", "Rin", "Aki", "Nova", "Sora", "Eve", "Iris", "Noah", "Suki", "Yuri", "Kiko"][i], value: [25, 50, 100, 150, 75][i % 5], type: "custom" })),
      leaders: [{ name: "Luna", value: 300 }, { name: "Mika", value: 200 }, { name: "Aki", value: 150 }],
      choices
    };
  }
  function message(event, values) {
    const has = (field) => fields[event]?.includes(field);
    return {
      name: values.name,
      eventType: event,
      n: event === "raid" ? values.viewers : has("count") ? values.count : 0,
      months: has("months") ? values.months : 0,
      message: has("message") ? values.message : "",
      amountText: has("amount") ? values.amount : "",
      ...!native.includes(event) ? { live: live(values) } : {}
    };
  }
  return {
    events,
    native,
    inputs,
    activities,
    fields,
    variants,
    labels,
    metrics,
    numeric,
    variables,
    text,
    variableKey,
    live,
    rows,
    clean,
    number,
    sample,
    isVote,
    totalOf,
    message,
    counterFields,
    counter,
    counters,
    counterParts,
    gate,
    gateFields,
    operators,
    allowed
  };
});

;
// js/alert-motion.js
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

;
// js/alert-look.js
(function(root, factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.AlertLook = factory();
})(typeof window !== "undefined" ? window : globalThis, function() {
  "use strict";
  const ranges = {
    letters: {
      progress: [-1, 100, -1, 0.1],
      start: [0, 60, 0, 0.01],
      duration: [0.01, 60, 0.45, 0.01],
      stagger: [0, 2, 0.055, 5e-3],
      fromX: [-1200, 1200, 0],
      fromY: [-1200, 1200, 56],
      spin: [-1080, 1080, -12],
      zoom: [0, 400, 65],
      alpha: [0, 100, 0],
      wave: [0, 600, 0],
      frequency: [-12, 12, 1, 0.05],
      phase: [-360, 360, 35],
      bend: [-1200, 1200, 0]
    },
    gradient: { angle: [-360, 360, 90] },
    field: {
      focusX: [-100, 200, 50, 0.1],
      focusY: [-100, 200, 45, 0.1],
      pull: [-9600, 9600, 940],
      vortex: [-9600, 9600, 320],
      drag: [0, 12, 0.7, 0.05],
      radius: [0, 4e3, 0],
      bounce: [0, 100, 70],
      trail: [0, 2, 0.15, 0.01],
      tail: [0, 100, 40]
    },
    grade: {
      contrast: [0, 300, 100],
      mono: [0, 100, 0],
      sepia: [0, 100, 0],
      invert: [0, 100, 0],
      mix: [0, 100, 0],
      angle: [-360, 360, 0],
      centerX: [-100, 200, 50, 0.1],
      centerY: [-100, 200, 50, 0.1],
      size: [0, 200, 100],
      softness: [0, 100, 28]
    }
  };
  const orders = ["forward", "reverse", "center", "edges"];
  const curves = ["out", "linear", "smooth", "in", "inOut", "back", "bounce"];
  const bounds = ["none", "floor", "box"];
  const masks = ["none", "linear", "ellipse", "box"];
  const valid = (value) => {
    if (!value) throw new TypeError("INVALID_DESIGN");
  };
  const object = (value) => valid(value && typeof value === "object" && !Array.isArray(value));
  function pick(value, options) {
    if (value === void 0) return options[0];
    valid(options.includes(value));
    return value;
  }
  function number(value, [lo, hi, initial]) {
    if (value === void 0) return initial;
    valid(Number.isFinite(value));
    return Math.max(lo, Math.min(hi, value));
  }
  function color(value) {
    valid(typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value));
    return value;
  }
  function allowed(l, group) {
    if (group === "letters") return l.type === "text";
    if (group === "gradient") return l.type === "text" || l.type === "effect" && ["shape", "frame", "group", "ticker", "badge"].includes(l.effect);
    if (group === "field") return l.type === "effect" && l.effect === "particles";
    return true;
  }
  function settings(group, v, l) {
    object(v);
    const opt = {};
    for (const [key, range] of Object.entries(ranges[group])) opt[key] = number(v[key], range);
    if (group === "letters") {
      opt.order = pick(v.order, orders);
      opt.curve = pick(v.curve, curves);
      valid(v.tangent === void 0 || typeof v.tangent === "boolean");
      opt.tangent = v.tangent === void 0 || v.tangent === true;
    } else if (group === "gradient") {
      const stops = v.stops === void 0 ? [
        { at: 0, color: l.color || "#ffffff" },
        { at: 100, color: (l.type === "text" ? l.accent : l.color2) || "#ffb931" }
      ] : v.stops;
      valid(Array.isArray(stops) && stops.length >= 2 && stops.length <= 8);
      opt.stops = Array.from(stops, (stop, i) => {
        object(stop);
        return { at: number(stop.at, [0, 100, i * 100 / (stops.length - 1)]), color: color(stop.color) };
      });
    } else if (group === "field") opt.bounds = pick(v.bounds, bounds);
    else {
      opt.mask = pick(v.mask, masks);
      valid(v.reverse === void 0 || typeof v.reverse === "boolean");
      opt.reverse = v.reverse === true;
      opt.wash = color(v.wash === void 0 ? "#ffc85c" : v.wash);
    }
    return opt;
  }
  function normalize(out, v) {
    for (const group of Object.keys(ranges)) {
      if (v[group] === void 0) continue;
      valid(allowed(out, group));
      out[group] = settings(group, v[group], out);
    }
    return out;
  }
  function gradient(ctx, g, x, y, w, h) {
    const a = g.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const r = (Math.abs(w * c) + Math.abs(h * s)) / 2;
    const cx = x + w / 2, cy = y + h / 2;
    const ink = ctx.createLinearGradient(cx - c * r, cy - s * r, cx + c * r, cy + s * r);
    for (const stop of g.stops) ink.addColorStop(stop.at / 100, stop.color);
    return ink;
  }
  function letter(a, elapsed, index, count, u, width, ease) {
    const last = Math.max(0, count - 1);
    const spread = last * a.stagger;
    const t = a.progress < 0 ? elapsed - a.start : a.progress / 100 * (spread + a.duration);
    let rank = index;
    if (a.order === "reverse") rank = last - index;
    if (a.order === "center" || a.order === "edges") {
      const d = Math.abs(index * 2 - last);
      rank = a.order === "center" ? d - last % 2 : last - d;
    }
    const k = ease(a.curve, (t - rank * a.stagger) / a.duration);
    const q = 1 - k;
    const wave = a.wave * Math.sin(Math.PI * (elapsed * a.frequency * 2 - index * a.phase / 180));
    return {
      x: a.fromX * q,
      y: a.fromY * q + wave - a.bend * (1 - u * u),
      angle: a.spin * q * Math.PI / 180 + (a.tangent ? Math.atan(4 * a.bend * u / Math.max(1, width)) : 0),
      scale: Math.max(0, 1 + (a.zoom / 100 - 1) * q),
      opacity: Math.min(1, Math.max(0, 1 + (a.alpha / 100 - 1) * q))
    };
  }
  function controls(api) {
    const { pane, l, changed } = api;
    if (typeof api.selected !== "number" || !l) return;
    const key = (k) => "alertDesign.look." + k;
    const t = (k) => api.t(key(k));
    for (const group of Object.keys(ranges)) {
      let dial = function(k, range = ranges[group][k], title = k) {
        api.num(opt, k, range[0], range[1], range[3] || 1, pane, t(title));
        const row = pane.lastElementChild;
        const n = row.querySelector("input[type=number]");
        n.id = "ad-prop-" + id + "-" + k;
        row.querySelector("label").htmlFor = n.id;
      }, menu = function(k, list, labels = list.map(t)) {
        const control = api.combo(opt, k, list, labels, key(k));
        control.id = "ad-prop-" + id + "-" + k;
        control.onchange = () => {
          opt[k] = control.value;
          changed(true);
        };
      };
      if (!allowed(l, group) || group === "gradient" && l.shape === "none") continue;
      const id = "look-" + group;
      const toggle = api.check({ [id]: !!l[group] }, id, key(group));
      toggle.onchange = () => {
        if (toggle.checked) l[group] = settings(group, {}, l);
        else delete l[group];
        changed(true);
      };
      const opt = l[group];
      if (!opt) continue;
      if (group === "letters") {
        menu("order", orders);
        menu("curve", curves, curves.map((k) => api.t(["linear", "smooth"].includes(k) ? k : "alertDesign.edit." + k)));
        const manual = api.check({ manual: opt.progress >= 0 }, "manual", key("manual"));
        manual.onchange = () => {
          opt.progress = manual.checked ? 50 : -1;
          changed(true);
        };
        if (opt.progress >= 0) dial("progress", [0, 100, 0, 0.1]);
        else dial("start");
        for (const k of ["duration", "stagger", "fromX", "fromY", "spin", "zoom", "alpha", "wave", "frequency", "phase", "bend"]) dial(k);
        api.check(opt, "tangent", key("tangent"));
      } else if (group === "gradient") {
        dial("angle");
        const stops = opt.stops;
        stops.forEach((stop, i) => {
          const label = t("stop") + " " + (i + 1), prop = id + "-stop-" + i;
          const row = api.text(pane, "div", "", "ad-row ad-number");
          const name = api.text(row, "span", label);
          window.AlertStudio?.shortcut(api, name, stop, "color", label);
          const field = (prop2) => window.AlertStudio?.binding(l, stop, prop2, api.playhead, api.status) || stop;
          const swatch = api.input(row, "color", field("color").color, label);
          swatch.id = "ad-prop-" + prop;
          swatch.oninput = () => {
            field("color").color = swatch.value;
            changed();
          };
          window.AlertStudio?.shortcut(api, row, stop, "at", label + " · " + t("position"));
          const position = api.input(row, "number", field("at").at, t("position"));
          Object.assign(position, { min: 0, max: 100, step: 1 });
          api.scrub(position);
          position.oninput = () => {
            if (position.value === "") return;
            field("at").at = Math.max(0, Math.min(100, +position.value));
            changed();
          };
          position.onchange = () => {
            position.value = stop.at;
          };
          if (stops.length > 2) api.button(row, "common.delete", () => {
            stops.splice(i, 1);
            if (l.tracks) for (let n = i; n <= stops.length; n++) for (const prop2 of ["at", "color"]) {
              const key2 = "gradient.stops." + n + "." + prop2;
              const next = l.tracks["gradient.stops." + (n + 1) + "." + prop2];
              if (n < stops.length && next) l.tracks[key2] = next;
              else delete l.tracks[key2];
            }
            changed(true);
          });
        });
        if (stops.length < 8) api.button(pane, key("addStop"), () => {
          const sorted = [...stops].sort((a, b) => a.at - b.at);
          let gap = -1, at = 50;
          for (let i = 1; i < sorted.length; i++) {
            const d = sorted[i].at - sorted[i - 1].at;
            if (d > gap) {
              gap = d;
              at = Math.round(sorted[i].at - d / 2);
            }
          }
          stops.push({ at, color: "#ffffff" });
          changed(true);
        });
      } else if (group === "field") {
        for (const k of ["focusX", "focusY", "pull", "vortex", "radius", "drag"]) dial(k);
        menu("bounds", bounds);
        if (opt.bounds !== "none") dial("bounce");
        dial("trail");
        dial("tail");
      } else {
        for (const k of ["contrast", "mono", "sepia", "invert"]) dial(k);
        api.color("wash", opt, key("wash"));
        dial("mix");
        menu("mask", masks);
        if (opt.mask !== "none") {
          if (opt.mask === "linear") dial("angle");
          dial("centerX");
          dial("centerY");
          dial("size");
          dial("softness");
          api.check(opt, "reverse", key("reverseMask"));
        }
      }
    }
  }
  return { normalize, controls, gradient, letter, ranges };
});

;
// js/alert-brush-scene.js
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

;
// js/alert-brush-type.js
(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushType = factory();
})(function() {
  "use strict";
  const ink = { finish: ["solid", "rainbow", "gold"], color: "#ffffff", stroke: "#1a0838" };
  const typography = { family: "", weight: [0, 0, 900, 1] };
  const type = {
    font: ["auto", "display", "heavy", "dela"],
    ...typography,
    size: [150, 8, 320, 1],
    scale: [1, 0.01, 12, 0.01],
    angle: [0, -360, 360, 0.01],
    depth: [8, 0, 36, 1],
    maxWidth: [0, 0, 3840, 1]
  };
  const enter = { span: [0.18, 0, 60, 0.01], big: [2.2, 0, 8, 0.01] };
  const slide = { span: [0, 0, 60, 0.01], offsetX: [0, -3840, 3840, 1], offsetY: [0, -2160, 2160, 1], angle: type.angle };
  const beat = { perBeat: [0, -2, 2, 0.01], pulse: [0, 0, 1, 0.01] };
  const specs = {
    word: {
      w: 640,
      h: 200,
      params: {
        text: "{name}",
        ...type,
        ...ink,
        entry: ["pop", "onBeat", "sweep", "still"],
        ...enter,
        fromPct: [0, 0, 100, 1],
        toPct: [100, 0, 100, 1],
        perBeat: beat.perBeat,
        swing: [0, 0, 0.5, 0.01],
        frequency: [6, 0, 80, 0.1],
        build: false,
        steps: { rows: { text: "", ...ink }, max: 32 }
      }
    },
    counter: {
      w: 580,
      h: 220,
      params: {
        target: "{count}",
        prefix: "",
        suffix: "",
        startValue: [0, -99999999, 99999999, 1],
        minimum: [0, -99999999, 99999999, 1],
        span: [1, 0, 60, 0.01],
        curve: ["linear", "powerIn", "powerOut", "smooth"],
        power: [2, 0.1, 10, 0.1],
        ...type,
        ...ink,
        padding: [60, 0, 600, 1],
        ...beat,
        countingScale: [1, 0, 4, 0.01],
        bounce: [0, 0, 4, 0.01],
        settle: [0, 0, 4, 0.01],
        decay: [8, 0, 60, 0.1],
        steps: { rows: ink, max: 32 }
      }
    },
    label: {
      w: 700,
      h: 120,
      params: {
        text: "{name}",
        kind: ["fit", "ink"],
        font: ["heavy", "display", "dela"],
        ...typography,
        size: [64, 8, 320, 1],
        maxWidth: [700, 0, 3840, 1],
        color: ink.color,
        stroke: ink.stroke,
        lineWidth: [0, 0, 80, 0.1],
        ...slide
      }
    },
    plate: {
      w: 800,
      h: 100,
      params: {
        width: [800, 1, 3840, 1],
        height: [100, 1, 2160, 1],
        color: "#1a0838",
        accent: "#ffe14a",
        thickness: [6, 0, 80, 0.1],
        ...slide
      }
    },
    headline: {
      w: 940,
      h: 255,
      params: {
        text: "{name}",
        ...typography,
        palette: ["gold", "rainbow", "red", "blue", "sky", "green", "premium"],
        maxWidth: [980, 1, 3840, 1],
        scale: type.scale,
        angle: type.angle,
        depth: type.depth,
        ...enter,
        pulse: beat.pulse
      }
    },
    seal: {
      w: 388,
      h: 140,
      params: {
        part: ["both", "rim", "letters"],
        text: "{name}",
        ...typography,
        size: [70, 8, 240, 1],
        finish: ink.finish,
        color: "#ffffff",
        background: "#1a0838",
        edge: "#ffffff",
        scale: type.scale,
        angle: type.angle,
        tilt: [0, 0, 180, 0.01],
        frequency: [4, 0, 80, 0.1],
        ...enter,
        pulse: beat.pulse
      }
    }
  };
  const defaults = {};
  for (const [id, spec] of Object.entries(specs)) {
    defaults[id] = Object.fromEntries(Object.entries(spec.params).map(([key, field]) => [key, Array.isArray(field) ? field[0] : field.rows ? [] : field]));
  }
  const rad = (angle) => angle * Math.PI / 180;
  const wordSize = 150;
  const progress = (m, span) => span > 0 ? lin(m, 0, span) : m < 0 ? 0 : 1;
  const popProgress = (m, span) => m < 0 ? 0 : Math.max(Number.EPSILON, progress(m, span));
  function expanded(env, template) {
    const text = env.expand(template);
    return text.length > 1e3 ? text.slice(0, 1e3).replace(/[\uD800-\uDBFF]$/, "") : text;
  }
  function customFont(name, resolved) {
    if (resolved && /^(?:["']|monospace$|sans-serif$|serif$)/.test(resolved)) return resolved;
    const family = (resolved || name || "").trim();
    if (!family || family === "monospace") return family;
    return '"' + family.replace(/[\x00-\x1f\x7f]/g, "").replace(/["\\]/g, "\\$&") + '"';
  }
  function builtin(kind, size, text) {
    if (kind === "headline") return titleFont(text);
    if (kind === "auto") kind = curLang() === "zh-TW" && DELA_MISSING.test(text) ? "heavy" : "display";
    if (kind === "heavy") return "900 " + size + "px 'Noto Sans TC'";
    return size + "px 'Dela Gothic One'" + (kind === "dela" ? "" : ", 'Noto Sans TC'");
  }
  const ranges = /* @__PURE__ */ new Map(), outlines = /* @__PURE__ */ new Map();
  let fontCount = -1;
  function invalidateFonts() {
    ranges.clear();
    outlines.clear();
    fontCount = document.fonts?.size;
  }
  if (typeof document !== "undefined") document.fonts?.addEventListener?.("loadingdone", invalidateFonts);
  function weightRanges(stack) {
    if (fontCount !== document.fonts?.size) invalidateFonts();
    const first = stack.match(/^(?:"((?:\\.|[^"\\])*)"|'([^']*)'|([^,]*))/);
    const name = (first[1] || first[2] || first[3] || "").replace(/\\(.)/g, "$1").trim().toLowerCase();
    if (ranges.has(name)) return ranges.get(name);
    const loaded = [...document.fonts || []].filter((f) => f.status !== "error" && f.family.replace(/^["']|["']$/g, "").toLowerCase() === name);
    const normal = loaded.filter((f) => f.style === "normal");
    const options = (normal.length ? normal : loaded).map((f) => {
      const [lo, hi = lo] = f.weight.split(" ").map((v) => v === "bold" ? 700 : Number(v) || 400);
      return [lo, hi];
    });
    if (ranges.size >= 128) ranges.clear();
    ranges.set(name, options);
    return options;
  }
  function lettering(p, text, size, kind = p.font) {
    const face = p.family ? size + "px " + p.family : builtin(kind, size, text);
    if (!p.weight) return { face, bold: 0 };
    const css = canvasFontStack(face), stack = css.slice(css.indexOf("px ") + 3);
    const available = weightRanges(stack);
    const weights = available.map(([lo, hi]) => Math.max(lo, Math.min(hi, p.weight)));
    if (!weights.length) weights.push(400, 700);
    const lighter = weights.filter((w) => w <= p.weight);
    const actual = lighter.length ? Math.max(...lighter) : Math.min(...weights);
    const fixedBold = actual > 400 && available.length && available.every(([lo, hi]) => lo === actual && hi === lo);
    const bold = fixedBold ? Math.max(0, p.weight - 400) * size * 7e-5 : Math.max(0, p.weight - actual) * size * 12e-5;
    return { face: actual + " " + size + "px " + face.slice(face.indexOf("px ") + 3), bold };
  }
  function reinforce(ctx, text, bold, paint, y = 0) {
    if (!bold) return;
    ctx.lineJoin = "round";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = paint;
    ctx.lineWidth = bold;
    ctx.strokeText(text, 0, y);
  }
  function impactText(ctx, text, env, k, { face, bold }, opts) {
    if (!bold) return wordV2(ctx, text, env.x, env.y, k, { ...opts, font: face, box: false });
    ctx.font = face;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const width = ctx.measureText(text).width + bold;
    const fit = opts.maxW ? Math.min(1, opts.maxW / ((width + 50) * opts.s)) : 1;
    const pop = opts.pop === false ? 1 : slamK(k, opts.big, 1.6);
    const s = opts.s * fit * pop * (1 + (opts.beat || 0));
    ctx.translate(env.x, env.y);
    ctx.rotate(opts.rot);
    ctx.scale(s, s);
    function outline(c) {
      c.font = face;
      c.lineWidth = 40 + bold;
      c.strokeStyle = opts.stroke;
      for (let i = Math.floor(opts.depth); i >= 0; i--) c.strokeText(text, i * 1.3, i * 2);
      reinforce(c, text, 12 + bold, "#fff");
    }
    const ratio = Math.min(3, Math.max(1, opts.s * fit)) * 1.1;
    const key = JSON.stringify(["brush", curLang(), text, face, bold, opts.stroke, opts.depth, ratio.toFixed(2)]);
    const layer = width * ratio < 3600 && strokeLayer(key, width + 200, 410, ratio, outline);
    if (layer) strokeLayerDraw(ctx, layer);
    else outline(ctx);
    reinforce(ctx, text, bold, opts.fill);
    ctx.fillStyle = opts.fill;
    ctx.fillText(text, 0, 0);
    ctx.beginPath();
    ctx.rect(-2e3, -95, 4e3, 80);
    ctx.clip();
    ctx.globalAlpha *= 0.3;
    ctx.fillStyle = "#fff";
    ctx.fillText(text, 0, 0);
  }
  function fill(ctx, p, t, half) {
    if (p.finish === "gold") return goldFill(ctx);
    if (p.finish === "rainbow") return rainbowFill(ctx, -half, half, t);
    return p.color;
  }
  function step(p, level) {
    if (level < 1 || !p.steps.length) return p;
    const row = p.steps[Math.min(level, p.steps.length) - 1];
    return { ...p, ...row, text: row.text || p.text };
  }
  function word(ctx, p, env) {
    const { t, m, level, last } = env;
    let k = progress(m, p.span);
    if (p.entry === "still") k = 1;
    if (p.entry === "onBeat") k = level > 0 ? progress(t - last, p.span) : 0;
    if (p.entry === "sweep") {
      const a = p.fromPct / 100, b = p.toPct / 100;
      k = a < b ? lin(eio(k), a, b) : Number(eio(k) >= a);
    }
    if (k <= 0) return;
    const style = step(p, level), text = expanded(env, style.text);
    const scale = (p.scale + level * p.perBeat) * (p.size / wordSize);
    const beat2 = Math.sin(t * p.frequency) * p.swing * (p.build ? level : 1);
    if (!text || scale <= 0 || beat2 <= -1) return;
    impactText(ctx, text, env, k, lettering(p, text, wordSize), {
      maxW: p.maxWidth,
      s: scale,
      fill: fill(ctx, style, t, 70),
      stroke: style.stroke,
      depth: p.depth,
      rot: rad(p.angle),
      beat: beat2,
      big: p.big
    });
  }
  function counter(ctx, p, env) {
    const { t, m, pk, level, last } = env;
    if (m < 0) return;
    const target = expanded(env, p.target).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    const total = Math.round(Math.max(-99999999, Math.min(99999999, target ? Number(target[0]) : 0)));
    let k = progress(m, p.span);
    if (p.curve === "powerIn") k = Math.pow(k, p.power);
    if (p.curve === "powerOut") k = 1 - Math.pow(1 - k, p.power);
    if (p.curve === "smooth") k = eio(k);
    const value = Math.max(p.minimum, Math.round(p.startValue + (total - p.startValue) * k));
    const before = expanded(env, p.prefix), after = expanded(env, p.suffix);
    const text = before + value + after, letters = lettering(p, text, wordSize);
    const style = step(p, level);
    let scale = p.scale + level * p.perBeat;
    if (level) scale += Math.exp(-(t - last) * p.decay) * p.bounce;
    scale *= p.size / wordSize;
    if (p.maxWidth) {
      ctx.save();
      ctx.font = letters.face;
      const width = ctx.measureText(before + total + after).width + p.padding + letters.bold;
      ctx.restore();
      scale = Math.min(scale, p.maxWidth / width);
    }
    const age = Math.abs(m - p.span) < 1e-9 ? 0 : m - p.span;
    scale *= age < 0 ? p.countingScale : 1 + Math.exp(-age * p.decay) * p.settle + pk * p.pulse;
    if (scale <= 0) return;
    impactText(ctx, text, env, 1, letters, {
      pop: false,
      s: scale,
      fill: fill(ctx, style, t, 70),
      stroke: style.stroke,
      rot: rad(p.angle),
      depth: p.depth
    });
  }
  function slideIn(ctx, p, env) {
    const a = eo(progress(env.m, p.span));
    if (a <= 0) return false;
    ctx.globalAlpha *= a;
    ctx.translate(env.x + (1 - a) * p.offsetX, env.y + (1 - a) * p.offsetY);
    ctx.rotate(rad(p.angle));
    return true;
  }
  function label(ctx, p, env) {
    const text = expanded(env, p.text);
    if (!text || !slideIn(ctx, p, env)) return;
    const { face, bold } = lettering(p, text, p.size);
    if (p.kind === "ink" && !p.family && !p.weight && !p.lineWidth) {
      if (p.maxWidth) {
        ctx.font = face;
        const s = Math.min(1, p.maxWidth / ctx.measureText(text).width);
        ctx.scale(s, s);
      }
      const heavy = p.font === "heavy";
      inkText(ctx, text, 0, 0, p.size, p.color, p.stroke, heavy ? "Noto Sans TC" : "Dela Gothic One", heavy ? 900 : 400);
    } else {
      const line = p.lineWidth || (p.kind === "ink" ? p.size * 0.22 : 0);
      fitText(ctx, text, 0, 0, p.maxWidth || Infinity, face, p.color, line ? p.stroke : null, line + bold, "center");
      if (bold) {
        ctx.font = face;
        const s = p.maxWidth ? Math.min(1, p.maxWidth / ctx.measureText(text).width) : 1;
        ctx.scale(s, s);
        reinforce(ctx, text, bold, p.color);
      }
    }
  }
  function plate(ctx, p, env) {
    if (!slideIn(ctx, p, env)) return;
    ctx.scale(p.width / 880, p.height / 104);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(-430, -44);
    ctx.lineTo(440, -52);
    ctx.lineTo(424, 46);
    ctx.lineTo(-446, 52);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.fillRect(-438, 44, 860, p.thickness);
  }
  function titleStamp(p, text, face, bold, metrics) {
    if (fontCount !== document.fonts?.size) invalidateFonts();
    const key = JSON.stringify([curLang(), text, face, bold, metrics.width, p.palette, p.depth]);
    const cached = outlines.get(key);
    if (cached) return cached;
    const pad = 122 + p.depth * 2.2 + bold;
    const w = 2 * (pad + Math.max(metrics.width / 2, metrics.actualBoundingBoxLeft || 0, metrics.actualBoundingBoxRight || 0));
    const h = 2 * (pad + Math.max(120, metrics.actualBoundingBoxAscent || 0, metrics.actualBoundingBoxDescent || 0));
    const ratio = Math.min(1.25, 3200 / w, 960 / h, Math.sqrt(16e5 / (w * h)));
    const sheet = mk(Math.ceil(w * ratio), Math.ceil(h * ratio)), pen = sheet.getContext("2d");
    pen.setTransform(ratio, 0, 0, ratio, sheet.width / 2, sheet.height / 2);
    pen.font = face;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.lineJoin = "round";
    function trace(width, color, step2 = 0) {
      pen.strokeStyle = color;
      pen.lineWidth = width + bold;
      pen.strokeText(text, step2 * 1.4, step2 * 2.2);
    }
    const edges = EXT[p.palette];
    for (let i = Math.floor(p.depth); i >= 1; i--) trace(56, edges[i % 2], i);
    pen.shadowColor = PAL[p.palette].glow;
    pen.shadowBlur = 40 * ratio;
    trace(56, "#1a0838");
    pen.shadowBlur = 0;
    const trim = pen.createLinearGradient(0, -110, 0, 110);
    trim.addColorStop(0, "#fff6c0");
    trim.addColorStop(0.45, "#ffb21a");
    trim.addColorStop(0.55, "#c76a00");
    trim.addColorStop(1, "#ffe27a");
    trace(34, trim);
    trace(10, "#fff");
    const stamp = { sheet, w: sheet.width / ratio, h: sheet.height / ratio };
    if (outlines.size >= 4) outlines.delete(outlines.keys().next().value);
    outlines.set(key, stamp);
    return stamp;
  }
  function customHeadline(ctx, p, env, text, k) {
    const { face, bold } = lettering(p, text, 200, "headline");
    ctx.font = face;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const metrics = ctx.measureText(text), width = metrics.width + bold;
    const fit = Math.min(p.scale, p.maxWidth / (width + 70));
    const s = fit * slamK(k, p.big) * (1 + env.pk * p.pulse);
    ctx.translate(env.x, env.y);
    ctx.rotate(rad(p.angle));
    ctx.scale(s, s);
    if (width <= 4600) {
      const { sheet, w, h } = titleStamp(p, text, face, bold, metrics);
      ctx.drawImage(sheet, -w / 2, -h / 2, w, h);
    }
    ctx.fillStyle = palFill(ctx, -95, 95, env.t, PAL[p.palette]);
    reinforce(ctx, text, bold, ctx.fillStyle);
    ctx.fillText(text, 0, 0);
    if (width > 4600) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-width / 2 - 80, -120, width + 160, 95);
    ctx.clip();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = "#fff";
    ctx.fillText(text, 0, 0);
    ctx.restore();
    const phase = env.elapsed * 0.9 % 1.6;
    if (phase > 0 && phase < 1) {
      const x = (phase - 0.5) * (width + 240);
      const shine = ctx.createLinearGradient(x - 120, 0, x + 120, 0);
      shine.addColorStop(0, "#ffffff00");
      shine.addColorStop(0.5, "#ffffffd9");
      shine.addColorStop(1, "#ffffff00");
      ctx.fillStyle = shine;
      ctx.fillText(text, 0, 0);
    }
  }
  function headline(ctx, p, env) {
    const k = popProgress(env.m, p.span);
    if (!k) return;
    const text = expanded(env, p.text);
    if (!text) return;
    if (p.family || p.weight) return customHeadline(ctx, p, env, text, k);
    const previous = CFG, fit = _titleNoFit;
    CFG = { title: text, pal: p.palette };
    try {
      const width = titleW(text);
      if (width > 4600) {
        ctx.translate(env.x, env.y);
        ctx.rotate(rad(p.angle));
        const s = Math.min(p.scale, p.maxWidth / (width + 70)) * slamK(k, p.big) * (1 + env.pk * p.pulse);
        ctx.scale(s, s);
        fitText(ctx, text, 0, 0, width, titleFont(text), palFill(ctx, -95, 95, env.t, PAL[p.palette]), null, 0, "center");
      } else {
        heroTitle(ctx, env.t, env.x, env.y, k, {
          maxW: p.maxWidth,
          s: p.scale,
          rot: rad(p.angle),
          depth: p.depth,
          big: p.big,
          pk: env.pk * p.pulse / 0.06
        });
      }
    } finally {
      CFG = previous;
      _titleNoFit = fit;
    }
  }
  function seal(ctx, p, env) {
    const k = popProgress(env.m, p.span);
    if (!k) return;
    const s = p.scale * slamK(k, p.big, 1.6) * (1 + env.pk * p.pulse);
    ctx.translate(env.x, env.y);
    ctx.rotate(rad(p.angle) + Math.sin(env.t * p.frequency) * rad(p.tilt));
    ctx.scale(s, s);
    if (p.part !== "letters") {
      const gold = ctx.createLinearGradient(0, -70, 0, 70);
      gold.addColorStop(0, "#fff6c0");
      gold.addColorStop(0.5, "#ffb21a");
      gold.addColorStop(1, "#a86400");
      ctx.shadowColor = "#ffdc64";
      ctx.shadowBlur = 40;
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.roundRect(-190, -66, 380, 132, 30);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 8;
      ctx.strokeStyle = p.edge;
      ctx.stroke();
      ctx.fillStyle = p.background;
      ctx.beginPath();
      ctx.roundRect(-166, -44, 332, 88, 20);
      ctx.fill();
    }
    if (p.part !== "rim") {
      const text = expanded(env, p.text);
      const { face, bold } = lettering(p, text, p.size, "dela");
      ctx.font = face;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = fill(ctx, p, env.t, 30);
      const width = ctx.measureText(text).width + bold;
      if (width > 320) ctx.scale(320 / width, 1);
      reinforce(ctx, text, bold, ctx.fillStyle, 4);
      ctx.fillText(text, 0, 4);
    }
  }
  const tools = { word, counter, label, plate, headline, seal };
  function draw(ctx, id, params, env) {
    if (!Object.hasOwn(tools, id)) return;
    const p = { ...defaults[id], ...params };
    if ("family" in p) p.family = customFont(p.family, env.family);
    ctx.save();
    try {
      tools[id](ctx, p, env);
    } finally {
      ctx.restore();
    }
  }
  return { specs, draw };
});

;
// js/alert-brush-fx.js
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

;
// js/alert-motif-data.js
(function(kits) {
  if (typeof module !== "undefined" && module.exports) module.exports = kits;
  else window.AlertMotifData = kits;
})([
  { "id": "sceneCard-sub", "name": "滑入卡片", "sound": "sub:0", "duration": 3.2, "slots": ["plate", "rim", "faceBox", "titleBox", "star", "effect", "lineBox"], "shape": "sceneCard", "style": { "id": "sub", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "感謝訂閱!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "感谢订阅!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "NEW SUB!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "サブスク感謝!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "구독 감사!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡NUEVA SUB!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "binding": null, "quantity": 0 },
  { "id": "vMemo-sub", "name": "和紙便條", "sound": "sub:1", "duration": 3.4, "slots": ["paper", "accent", "star", "ribbon", "figure", "heading", "byline", "badge"], "shape": "vMemo", "style": { "id": "sub", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "感謝訂閱!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "感谢订阅!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "NEW SUB!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "サブスク感謝!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "구독 감사!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡NUEVA SUB!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 0 },
  { "id": "vBubble-sub", "name": "泡泡", "sound": "sub:2", "duration": 3.4, "slots": ["figure", "bubble", "confetti", "effect", "accent", "plate", "rim", "heading", "byline"], "shape": "vBubble", "style": { "id": "sub", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "感謝訂閱!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "感谢订阅!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "NEW SUB!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "サブスク感謝!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "구독 감사!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡NUEVA SUB!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 0 },
  { "id": "vStamp-sub", "name": "郵票蓋章", "sound": "sub:3", "duration": 3.3, "slots": ["paper", "effect", "stamp", "heading", "badge", "accent", "plate", "rim", "byline"], "shape": "vStamp", "style": { "id": "sub", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "感謝訂閱!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "感谢订阅!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "NEW SUB!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "サブスク感謝!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "구독 감사!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡NUEVA SUB!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 0 },
  { "id": "vSpeech-sub", "name": "對話框", "sound": "sub:4", "duration": 3.6, "slots": ["figure", "effect", "bubble", "byline", "badge"], "shape": "vSpeech", "style": { "id": "sub", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "感謝訂閱!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "感谢订阅!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "NEW SUB!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "サブスク感謝!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "구독 감사!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡NUEVA SUB!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "scale": [1920, 1080, null], "binding": null, "quantity": 0 },
  { "id": "v2Xs8tD1-sub", "name": "聖誕雪橇", "sound": "sub:5", "duration": 5, "slots": ["gift", "confetti", "item", "snow", "effect", "plate", "ribbon", "byline", "accent", "badge", "heading", "message", "amount"], "shape": "v2Xs8tD1", "style": { "id": "sub", "pal": "red", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "歡迎搭上雪橇!!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "欢迎乘坐雪橇!!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "ALL ABOARD!!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "ソリへようこそ!!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "썰매에 탑승!!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡TODOS A BORDO!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "binding": { "kind": "sub", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 0 },
  { "id": "xt9t_d1-sub", "name": "聖誕樹點燈", "sound": "sub:6", "duration": 5, "slots": ["backdrop", "ribbon", "plate", "tree", "snow", "badge", "heading", "effect", "byline", "lights", "confetti", "star", "message", "amount"], "shape": "xt9t_d1", "style": { "id": "sub", "pal": "gold", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "點亮新的星星!!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "点亮新的星星!!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "A NEW STAR!!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "新しい星が灯った!!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "새 별이 빛나요!!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡UNA ESTRELLA MÁS!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "binding": { "kind": "sub", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 0 },
  { "id": "xg10t_d1-sub", "name": "雪花水晶球", "sound": "sub:7", "duration": 5, "slots": ["backdrop", "effect", "globe", "lights", "globeSnow", "snow", "plate", "byline", "rim", "badge", "heading", "confetti", "message", "star", "item", "amount", "flakes"], "shape": "xg10t_d1", "style": { "id": "sub", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "歡迎來到雪花小鎮!!", "ticker": "", "sub1": "{name}", "sub2": "訂閱了!" }, "zh-CN": { "title": "欢迎来到雪花小镇!!", "ticker": "", "sub1": "{name}", "sub2": "订阅了!" }, "en": { "title": "WELCOME TO SNOWTOWN!!", "ticker": "", "sub1": "{name}", "sub2": "subscribed!" }, "ja": { "title": "雪の街へようこそ!!", "ticker": "", "sub1": "{name} さん", "sub2": "サブスク登録!" }, "ko": { "title": "눈의 마을에 어서 와요!!", "ticker": "", "sub1": "{name}님", "sub2": "구독했어요!" }, "es": { "title": "¡BIENVENIDOS A VILLA NIEVE!", "ticker": "", "sub1": "{name}", "sub2": "¡Se suscribió!" } }, "binding": { "kind": "sub", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 0 },
  { "id": "sceneCard-g1", "name": "卡片禮物", "sound": "g1:0", "duration": 3.6, "slots": ["plate", "effect", "rim", "faceBox", "titleBox", "star", "lineBox", "gift", "amount"], "shape": "sceneCard", "style": { "id": "g1", "pal": "blue", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈送訂閱!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠送订阅!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT SUB!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "サブギフ!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "구독 선물!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡SUB DE REGALO!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 1 },
  { "id": "vGift-g1", "name": "禮盒開箱", "sound": "g1:1", "duration": 3.8, "slots": ["backdrop", "gift", "item", "in.surface", "rim", "star", "lights", "effect", "confetti", "ribbon", "figure", "letters", "byline"], "shape": "vGift", "style": { "id": "g1", "pal": "blue", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈送訂閱!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠送订阅!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT SUB!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "サブギフ!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "구독 선물!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡SUB DE REGALO!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 1 },
  { "id": "vGacha-g1", "name": "扭蛋機", "sound": "g1:2", "duration": 4, "slots": ["backdrop", "item", "accent", "plate", "gift", "badge", "lights", "effect", "figure", "star", "letters", "byline"], "shape": "vGacha", "style": { "id": "g1", "pal": "blue", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈送訂閱!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠送订阅!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT SUB!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "サブギフ!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "구독 선물!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡SUB DE REGALO!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 1 },
  { "id": "vPlane-g1", "name": "紙飛機", "sound": "g1:3", "duration": 4, "slots": ["effect", "vehicle", "paper", "accent", "rim", "heading", "figure", "byline"], "shape": "vPlane", "style": { "id": "g1", "pal": "blue", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈送訂閱!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠送订阅!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT SUB!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "サブギフ!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "구독 선물!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡SUB DE REGALO!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 1 },
  { "id": "vNeon-g1", "name": "霓虹招牌", "sound": "g1:4", "duration": 3.6, "slots": ["plate", "accent", "badge", "figure", "heading", "amount", "byline", "star"], "shape": "vNeon", "style": { "id": "g1", "pal": "blue", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈送訂閱!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠送订阅!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT SUB!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "サブギフ!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "구독 선물!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡SUB DE REGALO!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "scale": [0, 1080, 1.32], "binding": null, "quantity": 1 },
  { "id": "v2Xs8tD1-g1", "name": "聖誕雪橇", "sound": "g1:5", "duration": 5, "slots": ["gift", "confetti", "item", "snow", "effect", "plate", "ribbon", "byline", "accent", "badge", "heading", "message", "amount"], "shape": "v2Xs8tD1", "style": { "id": "g1", "pal": "red", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物雨!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT DROP!!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "プレゼントの雨!!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 쏟아져요!!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 1 },
  { "id": "xt9t_d1-g1", "name": "聖誕樹點燈", "sound": "g1:6", "duration": 5, "slots": ["backdrop", "ribbon", "plate", "tree", "snow", "badge", "heading", "effect", "byline", "lights", "confetti", "star", "message", "amount"], "shape": "xt9t_d1", "style": { "id": "g1", "pal": "gold", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物掛滿樹!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物挂满树!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS ON THE TREE!!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ツリーにギフト!!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "트리에 선물 가득!!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALOS EN EL ÁRBOL!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 1 },
  { "id": "xg10t_d1-g1", "name": "雪花水晶球", "sound": "g1:7", "duration": 5, "slots": ["backdrop", "effect", "globe", "lights", "globeSnow", "snow", "plate", "byline", "rim", "badge", "heading", "confetti", "message", "star", "item", "amount", "flakes"], "shape": "xg10t_d1", "style": { "id": "g1", "pal": "sky", "power": 1, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物滿滿!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物满满!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS GALORE!!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフトがいっぱい!!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 가득!!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡MONTONES DE REGALOS!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 1 },
  { "id": "scenePanel-g5", "name": "斜橫帶", "sound": "g5:0", "duration": 4, "slots": ["backdrop", "ribbon", "rim", "surface", "heading", "figure", "plate", "byline", "amount"], "shape": "scenePanel", "style": { "id": "g5", "pal": "green", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 5 },
  { "id": "v2Cards-g5", "name": "抽卡翻牌", "sound": "g5:1", "duration": 4.8, "slots": ["backdrop", "item", "star", "pet", "lights", "effect", "figure", "byline", "confetti", "heading", "plate", "amount", "exit"], "shape": "v2Cards", "style": { "id": "g5", "pal": "green", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 5 },
  { "id": "v2Pinball-g5", "name": "小彈珠台", "sound": "g5:2", "duration": 4.8, "slots": ["backdrop", "item", "lights", "heading", "effect", "star", "confetti", "figure", "plate", "byline", "amount", "exit"], "shape": "v2Pinball", "style": { "id": "g5", "pal": "green", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 5 },
  { "id": "v2Finish-g5", "name": "衝線拍照", "sound": "g5:3", "duration": 4.6, "slots": ["backdrop", "surface", "outline", "bitmap", "heading", "confetti", "star", "lights", "rim", "figure", "byline", "effect", "plate", "amount", "exit"], "shape": "v2Finish", "style": { "id": "g5", "pal": "green", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 5 },
  { "id": "v2Firework-g5", "name": "單發煙火", "sound": "g5:4", "duration": 4.6, "slots": ["backdrop", "item", "lights", "confetti", "star", "effect", "heading", "figure", "plate", "byline", "amount", "exit"], "shape": "v2Firework", "style": { "id": "g5", "pal": "green", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 5 },
  { "id": "v2Xs8tD1-g5", "name": "聖誕雪橇", "sound": "g5:5", "duration": 5, "slots": ["gift", "confetti", "item", "snow", "effect", "plate", "ribbon", "byline", "accent", "badge", "heading", "message", "amount"], "shape": "v2Xs8tD1", "style": { "id": "g5", "pal": "red", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物雨!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT DROP!!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "プレゼントの雨!!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 쏟아져요!!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 5 },
  { "id": "xt9t_d1-g5", "name": "聖誕樹點燈", "sound": "g5:6", "duration": 5, "slots": ["backdrop", "ribbon", "plate", "tree", "snow", "badge", "heading", "effect", "byline", "lights", "confetti", "star", "message", "amount"], "shape": "xt9t_d1", "style": { "id": "g5", "pal": "gold", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物掛滿樹!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物挂满树!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS ON THE TREE!!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ツリーにギフト!!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "트리에 선물 가득!!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALOS EN EL ÁRBOL!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 5 },
  { "id": "xg10t_d1-g5", "name": "雪花水晶球", "sound": "g5:7", "duration": 5, "slots": ["backdrop", "effect", "globe", "lights", "globeSnow", "snow", "plate", "byline", "rim", "badge", "heading", "confetti", "message", "star", "item", "amount", "flakes"], "shape": "xg10t_d1", "style": { "id": "g5", "pal": "sky", "power": 0.4, "coins": 34, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物滿滿!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物满满!!", "ticker": "", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS GALORE!!", "ticker": "", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフトがいっぱい!!", "ticker": "", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 가득!!", "ticker": "", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡MONTONES DE REGALOS!", "ticker": "", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 5 },
  { "id": "sceneTen-g10", "name": "PUSH 按鈕", "sound": "g10:0", "duration": 5.3, "slots": ["surface", "ribbon", "item", "in.letters", "in.outline", "backdrop", "heading", "rim", "lights", "accent", "figure", "plate", "byline", "amount"], "shape": "sceneTen", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 10 },
  { "id": "v2Roulette-g10", "name": "幸運大轉盤", "sound": "g10:1", "duration": 6.1, "slots": ["in.backdrop", "in.item", "in.accent", "in.heading", "in.lights", "in.effect", "in.confetti", "in.amount", "backdrop", "item", "amount", "lights", "confetti", "flash", "figure", "effect", "heading", "plate", "byline", "accent", "exit"], "shape": "v2Roulette", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 10 },
  { "id": "v2Scan-g10", "name": "鎖定掃描", "sound": "g10:2", "duration": 5.4, "slots": ["in.backdrop", "in.figure", "in.letters", "in.surface", "in.lights", "in.outline", "in.item", "backdrop", "effect", "figure", "item", "badge", "rim", "flash", "confetti", "heading", "plate", "byline", "amount", "exit"], "shape": "v2Scan", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 10 },
  { "id": "v2Versus-g10", "name": "VS 對決", "sound": "g10:3", "duration": 5.6, "slots": ["in.surface", "in.figure", "in.pet", "in.outline", "in.plate", "in.letters", "in.byline", "in.effect", "in.heading", "in.ticker", "in.amount", "backdrop", "flash", "plate", "figure", "rim", "accent", "confetti", "effect", "heading", "byline", "amount", "pet", "exit"], "shape": "v2Versus", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 10 },
  { "id": "v2Extra-g10", "name": "號外", "sound": "g10:4", "duration": 5.8, "slots": ["in.backdrop", "in.effect", "in.item", "in.rim", "in.figure", "in.plate", "in.heading", "in.confetti", "in.badge", "in.ribbon", "backdrop", "confetti", "item", "figure", "rim", "plate", "heading", "badge", "ribbon", "accent", "effect", "byline", "amount", "exit"], "shape": "v2Extra", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "贈訂 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "赠订 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフト ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물 ×{quantity}!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALO ×{quantity}!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 10 },
  { "id": "v2Xs8tD2-g10", "name": "聖誕雪橇", "sound": "g10:5", "duration": 6.5, "slots": ["backdrop", "star", "item", "snow", "sleigh", "confetti", "plate", "ribbon", "byline", "gift", "accent", "badge", "heading", "message", "effect", "amount", "flakes"], "shape": "v2Xs8tD2", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物雨!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT DROP!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "プレゼントの雨!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 쏟아져요!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 10 },
  { "id": "xt9t_d2-g10", "name": "聖誕樹點燈", "sound": "g10:6", "duration": 6.5, "slots": ["backdrop", "ribbon", "accent", "plate", "item", "snow", "badge", "heading", "lights", "effect", "confetti", "byline", "message", "amount", "star"], "shape": "xt9t_d2", "style": { "id": "g10", "pal": "red", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物掛滿樹!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物挂满树!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS ON THE TREE!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ツリーにギフト!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "트리에 선물 가득!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALOS EN EL ÁRBOL!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 10 },
  { "id": "xg10t_d2-g10", "name": "雪花水晶球", "sound": "g10:7", "duration": 6.5, "slots": ["backdrop", "snow", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "plate", "byline", "rim", "badge", "heading", "message", "flakes", "amount", "star"], "shape": "xg10t_d2", "style": { "id": "g10", "pal": "sky", "power": 0.6, "coins": 50, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物滿滿!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物满满!!", "ticker": "CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS GALORE!!", "ticker": "CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフトがいっぱい!!", "ticker": "CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 가득!!", "ticker": "CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡MONTONES DE REGALOS!", "ticker": "CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 10 },
  { "id": "sceneGate-g25", "name": "金扉", "sound": "g25:0", "duration": 5.6, "slots": ["surface", "item", "outline", "backdrop", "lights", "rim", "confetti", "figure", "effect", "heading", "plate", "byline", "amount", "pet"], "shape": "sceneGate", "style": { "id": "g25", "pal": "gold", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大量贈訂!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大量赠订!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "MEGA GIFT!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大量ギフト!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "대량 선물!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE SUBS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 25 },
  { "id": "v2Chest-g25", "name": "寶箱", "sound": "g25:1", "duration": 6.6, "slots": ["in.backdrop", "in.gift", "in.confetti", "in.lights", "in.heading", "in.surface", "in.effect", "backdrop", "lights", "confetti", "figure", "gift", "star", "rim", "effect", "heading", "plate", "byline", "amount", "badge", "pet", "exit"], "shape": "v2Chest", "style": { "id": "g25", "pal": "gold", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大量贈訂!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大量赠订!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "MEGA GIFT!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大量ギフト!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "대량 선물!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE SUBS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 25 },
  { "id": "v2Rocket-g25", "name": "火箭", "sound": "g25:2", "duration": 7, "slots": ["in.backdrop", "in.vehicle", "in.heading", "in.confetti", "in.lights", "in.effect", "in.star", "backdrop", "effect", "vehicle", "rim", "flash", "figure", "confetti", "star", "heading", "plate", "badge", "byline", "amount", "pet", "exit"], "shape": "v2Rocket", "style": { "id": "g25", "pal": "gold", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大量贈訂!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大量赠订!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "MEGA GIFT!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大量ギフト!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "대량 선물!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE SUBS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 25 },
  { "id": "v2Curtain-g25", "name": "舞台大幕", "sound": "g25:3", "duration": 6.4, "slots": ["in.backdrop", "in.ribbon", "in.accent", "in.lights", "in.surface", "in.figure", "in.heading", "backdrop", "figure", "ribbon", "accent", "rim", "confetti", "lights", "effect", "heading", "plate", "byline", "amount", "badge", "pet", "exit"], "shape": "v2Curtain", "style": { "id": "g25", "pal": "gold", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大量贈訂!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大量赠订!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "MEGA GIFT!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大量ギフト!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "대량 선물!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE SUBS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 25 },
  { "id": "v2Ten-g25", "name": "十連抽", "sound": "g25:4", "duration": 7.4, "slots": ["in.backdrop", "in.effect", "in.gift", "in.item", "in.surface", "in.pet", "in.lights", "in.heading", "in.figure", "in.byline", "backdrop", "gift", "pet", "item", "figure", "byline", "star", "rim", "confetti", "effect", "heading", "plate", "amount", "badge", "exit"], "shape": "v2Ten", "style": { "id": "g25", "pal": "gold", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大量贈訂!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大量赠订!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "MEGA GIFT!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大量ギフト!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "대량 선물!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE SUBS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 25 },
  { "id": "v2Xs8tD3-g25", "name": "聖誕雪橇", "sound": "g25:5", "duration": 8, "slots": ["backdrop", "star", "lights", "accent", "tree", "snow", "item", "sleigh", "confetti", "gift", "effect", "plate", "ribbon", "byline", "message", "flakes", "amount", "heading", "exit"], "shape": "v2Xs8tD3", "style": { "id": "g25", "pal": "red", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物雨!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT DROP!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "プレゼントの雨!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 쏟아져요!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 25 },
  { "id": "xt9t_d3-g25", "name": "聖誕樹點燈", "sound": "g25:6", "duration": 8, "slots": ["backdrop", "snow", "tree", "star", "ribbon", "plate", "item", "lights", "byline", "effect", "confetti", "message", "accent", "heading", "amount", "exit"], "shape": "xt9t_d3", "style": { "id": "g25", "pal": "red", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物掛滿樹!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物挂满树!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS ON THE TREE!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ツリーにギフト!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "트리에 선물 가득!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALOS EN EL ÁRBOL!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 25 },
  { "id": "xg10t_d3-g25", "name": "雪花水晶球", "sound": "g25:7", "duration": 8, "slots": ["backdrop", "snow", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "accent", "message", "flakes", "heading", "amount", "pet", "exit"], "shape": "xg10t_d3", "style": { "id": "g25", "pal": "sky", "power": 0.85, "coins": 80, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物滿滿!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物满满!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS GALORE!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフトがいっぱい!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 가득!!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡MONTONES DE REGALOS!", "ticker": "GOLDEN ★ BIG CHANCE ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 25 },
  { "id": "sceneSlot-g50", "name": "拉霸 777", "sound": "g50:0", "duration": 9.25, "slots": ["surface", "item", "letters", "backdrop", "accent", "effect", "confetti", "lights", "figure", "heading", "plate", "byline", "amount", "badge", "ticker", "pet"], "shape": "sceneSlot", "style": { "id": "g50", "pal": "rainbow", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大佬降临!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "LEGENDARY!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "큰손 강림!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡DE LEYENDA!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 50 },
  { "id": "v2Gimmick-g50", "name": "保留變化＋機關合體", "sound": "g50:1", "duration": 7.6, "slots": ["in.backdrop", "in.accent", "in.lights", "in.item", "in.effect", "in.surface", "in.heading", "backdrop", "lights", "effect", "item", "confetti", "rim", "flash", "figure", "heading", "ticker", "plate", "byline", "amount", "badge", "pet", "exit"], "shape": "v2Gimmick", "style": { "id": "g50", "pal": "rainbow", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大佬降临!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "LEGENDARY!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "큰손 강림!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡DE LEYENDA!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 50 },
  { "id": "v2Dice-g50", "name": "擲骰ゾロ目", "sound": "g50:2", "duration": 7.6, "slots": ["in.backdrop", "in.item", "in.star", "in.heading", "in.effect", "in.confetti", "backdrop", "confetti", "rim", "flash", "figure", "effect", "heading", "amount", "ticker", "plate", "byline", "item", "accent", "exit"], "shape": "v2Dice", "style": { "id": "g50", "pal": "rainbow", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大佬降临!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "LEGENDARY!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "큰손 강림!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡DE LEYENDA!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 50 },
  { "id": "v2Meteor-g50", "name": "流星墜落", "sound": "g50:3", "duration": 7.2, "slots": ["in.backdrop", "in.star", "in.surface", "in.heading", "in.effect", "in.lights", "backdrop", "confetti", "star", "lights", "rim", "flash", "figure", "effect", "heading", "ticker", "plate", "byline", "amount", "badge", "pet", "exit"], "shape": "v2Meteor", "style": { "id": "g50", "pal": "rainbow", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大佬降临!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "LEGENDARY!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "큰손 강림!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡DE LEYENDA!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 50 },
  { "id": "v2Concert-g50", "name": "演唱會轉播", "sound": "g50:4", "duration": 7.4, "slots": ["in.backdrop", "in.lights", "in.item", "in.figure", "in.plate", "in.accent", "in.rim", "in.heading", "in.byline", "in.effect", "in.surface", "in.outline", "backdrop", "lights", "accent", "rim", "flash", "confetti", "figure", "star", "effect", "heading", "plate", "badge", "byline", "amount", "pet", "exit"], "shape": "v2Concert", "style": { "id": "g50", "pal": "rainbow", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "大佬降临!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "LEGENDARY!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "大物降臨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "큰손 강림!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡DE LEYENDA!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 50 },
  { "id": "xs8_d4-g50", "name": "聖誕雪橇", "sound": "g50:5", "duration": 13, "slots": ["backdrop", "star", "item", "lights", "effect", "tree", "snow", "sleigh", "confetti", "gift", "plate", "ribbon", "byline", "accent", "message", "flakes", "figure", "heading", "amount", "exit"], "shape": "xs8_d4", "style": { "id": "g50", "pal": "red", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物雨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT DROP!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "プレゼントの雨!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 쏟아져요!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 50 },
  { "id": "xt9_d4-g50", "name": "聖誕樹點燈", "sound": "g50:6", "duration": 13, "slots": ["backdrop", "snow", "effect", "tree", "star", "item", "lights", "ribbon", "plate", "byline", "message", "confetti", "accent", "figure", "heading", "amount", "pet", "exit"], "shape": "xt9_d4", "style": { "id": "g50", "pal": "green", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物掛滿樹!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物挂满树!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS ON THE TREE!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ツリーにギフト!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "트리에 선물 가득!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALOS EN EL ÁRBOL!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 50 },
  { "id": "xg10_d4-g50", "name": "雪花水晶球", "sound": "g50:7", "duration": 13, "slots": ["backdrop", "accent", "snow", "in.surface", "in.bitmap", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "message", "flakes", "figure", "heading", "amount", "pet", "exit"], "shape": "xg10_d4", "style": { "id": "g50", "pal": "sky", "power": 1, "coins": 90, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物滿滿!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物满满!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS GALORE!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフトがいっぱい!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 가득!!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡MONTONES DE REGALOS!", "ticker": "JACKPOT ★ 777 ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 50 },
  { "id": "sceneGod-g100", "name": "神降臨", "sound": "g100:0", "duration": 11.2, "slots": ["surface", "bitmap", "outline", "lights", "accent", "figure", "snow", "rim", "heading", "confetti", "badge", "ticker", "effect", "plate", "byline", "amount", "pet"], "shape": "sceneGod", "style": { "id": "g100", "pal": "premium", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "神明降临!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GODLIKE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "신 강림!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡NIVEL DIOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 100 },
  { "id": "v2Rewind-g100", "name": "時間逆轉", "sound": "g100:1", "duration": 8.6, "slots": ["in.backdrop", "in.ticker", "in.item", "in.effect", "in.heading", "backdrop", "item", "lights", "rim", "flash", "confetti", "figure", "star", "effect", "heading", "ticker", "plate", "byline", "amount", "badge", "pet", "exit"], "shape": "v2Rewind", "style": { "id": "g100", "pal": "premium", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "神明降临!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GODLIKE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "신 강림!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡NIVEL DIOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 100 },
  { "id": "v2Cosmos-g100", "name": "宇宙創世", "sound": "g100:2", "duration": 9, "slots": ["in.backdrop", "in.star", "in.effect", "in.confetti", "in.letters", "in.item", "backdrop", "confetti", "lights", "rim", "flash", "plate", "figure", "star", "effect", "heading", "ticker", "byline", "amount", "badge", "pet", "exit"], "shape": "v2Cosmos", "style": { "id": "g100", "pal": "premium", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "神明降临!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GODLIKE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "신 강림!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡NIVEL DIOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 100 },
  { "id": "v2Giant-g100", "name": "巨大化", "sound": "g100:3", "duration": 8.2, "slots": ["in.backdrop", "in.star", "in.lights", "in.item", "in.effect", "in.figure", "in.heading", "in.amount", "backdrop", "lights", "figure", "item", "amount", "effect", "rim", "flash", "confetti", "ribbon", "star", "heading", "ticker", "plate", "byline", "badge", "exit"], "shape": "v2Giant", "style": { "id": "g100", "pal": "premium", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "神明降临!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GODLIKE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "신 강림!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡NIVEL DIOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 100 },
  { "id": "v2Zen-g100", "name": "全回轉", "sound": "g100:4", "duration": 9.4, "slots": ["in.backdrop", "in.item", "in.lights", "in.figure", "in.heading", "in.effect", "in.confetti", "backdrop", "item", "lights", "figure", "rim", "flash", "confetti", "star", "effect", "heading", "amount", "ticker", "plate", "byline", "accent", "pet", "badge", "exit"], "shape": "v2Zen", "style": { "id": "g100", "pal": "premium", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "神明降临!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GODLIKE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "神降臨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "신 강림!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡NIVEL DIOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": null, "quantity": 100 },
  { "id": "xs8_d4-g100", "name": "聖誕雪橇", "sound": "g100:5", "duration": 13, "slots": ["backdrop", "star", "item", "lights", "effect", "tree", "snow", "sleigh", "confetti", "gift", "plate", "ribbon", "byline", "accent", "message", "flakes", "figure", "heading", "amount", "exit"], "shape": "xs8_d4", "style": { "id": "g100", "pal": "red", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物雨!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFT DROP!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "プレゼントの雨!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 쏟아져요!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 100 },
  { "id": "xt9_d4-g100", "name": "聖誕樹點燈", "sound": "g100:6", "duration": 13, "slots": ["backdrop", "snow", "effect", "tree", "star", "item", "lights", "ribbon", "plate", "byline", "message", "confetti", "accent", "figure", "heading", "amount", "pet", "exit"], "shape": "xt9_d4", "style": { "id": "g100", "pal": "green", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "禮物掛滿樹!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物挂满树!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS ON THE TREE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ツリーにギフト!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "트리에 선물 가득!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡REGALOS EN EL ÁRBOL!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 100 },
  { "id": "xg10_d4-g100", "name": "雪花水晶球", "sound": "g100:7", "duration": 13, "slots": ["backdrop", "accent", "snow", "in.surface", "in.bitmap", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "message", "flakes", "figure", "heading", "amount", "pet", "exit"], "shape": "xg10_d4", "style": { "id": "g100", "pal": "sky", "power": 1.15, "coins": 120, "led": true, "echo": true, "mascot": true, "slash": true, "flip": true, "teaserHue": true }, "labels": { "zh-TW": { "title": "禮物滿滿!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份訂閱" }, "zh-CN": { "title": "礼物满满!!", "ticker": "PREMIUM ★ 神明降临 ★", "sub1": "{name} 送出了", "sub2": "{quantity} 份订阅" }, "en": { "title": "GIFTS GALORE!!", "ticker": "PREMIUM ★ GODLIKE ★", "sub1": "{name} gifted", "sub2": "{quantity} subs" }, "ja": { "title": "ギフトがいっぱい!!", "ticker": "PREMIUM ★ 神降臨 ★", "sub1": "{name} さんから", "sub2": "{quantity} 件のサブスクギフト" }, "ko": { "title": "선물이 가득!!", "ticker": "PREMIUM ★ 신 강림 ★", "sub1": "{name}님이", "sub2": "구독 {quantity}개 선물" }, "es": { "title": "¡MONTONES DE REGALOS!", "ticker": "PREMIUM ★ NIVEL DIOS ★", "sub1": "{name} regaló", "sub2": "{quantity} subs" } }, "binding": { "kind": "gift", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 100 },
  { "id": "vRaid1-r1", "name": "小船靠港", "sound": "r1:0", "duration": 4.4, "slots": ["plate", "backdrop", "wave", "vehicle", "pet", "rim", "accent", "confetti", "heading", "star", "letters", "badge"], "shape": "vRaid1", "style": { "id": "r1", "pal": "sky", "power": 0.4, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "揪團來了!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "突袭来了!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "RAID!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "レイド来た!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "레이드 도착!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 5 },
  { "id": "vRaid1B-r1", "name": "登船證蓋章", "sound": "r1:1", "duration": 4.2, "slots": ["plate", "ribbon", "item", "ticker", "accent", "amount", "rim", "heading", "letters", "star", "badge", "pet"], "shape": "vRaid1B", "style": { "id": "r1", "pal": "sky", "power": 0.4, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "揪團來了!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "突袭来了!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "RAID!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "レイド来た!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "레이드 도착!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 5 },
  { "id": "v2Xs8tD1-r1", "name": "聖誕雪橇", "sound": "r1:2", "duration": 5, "slots": ["gift", "confetti", "item", "snow", "effect", "plate", "ribbon", "byline", "accent", "badge", "heading", "message", "amount"], "shape": "v2Xs8tD1", "style": { "id": "r1", "pal": "red", "power": 0.4, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "聖誕大揪團!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "圣诞大突袭!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "CHRISTMAS RAID!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "クリスマス大レイド!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "크리스마스 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID NAVIDEÑA!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 5 },
  { "id": "xt9t_d1-r1", "name": "聖誕樹點燈", "sound": "r1:3", "duration": 5, "slots": ["backdrop", "ribbon", "plate", "tree", "snow", "badge", "heading", "effect", "byline", "lights", "confetti", "star", "message", "amount"], "shape": "xt9t_d1", "style": { "id": "r1", "pal": "gold", "power": 0.4, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "大家來點燈!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "一起点灯!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "LIGHT IT UP TOGETHER!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "みんなで点灯!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "다 함께 점등!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡ENCENDAMOS LAS LUCES!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 5 },
  { "id": "xg10t_d1-r1", "name": "雪花水晶球", "sound": "r1:4", "duration": 5, "slots": ["backdrop", "effect", "globe", "lights", "globeSnow", "snow", "plate", "byline", "rim", "badge", "heading", "confetti", "message", "star", "item", "amount", "flakes"], "shape": "xg10t_d1", "style": { "id": "r1", "pal": "sky", "power": 0.4, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "水晶球派對!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "水晶球派对!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "SNOW GLOBE PARTY!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "スノードームに集合!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "스노우볼 파티!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡FIESTA EN LA NIEVE!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 5 },
  { "id": "vRaid2-r2", "name": "船隊進港", "sound": "r2:0", "duration": 5.6, "slots": ["backdrop", "wave", "vehicle", "pet", "accent", "confetti", "effect", "heading", "plate", "byline", "amount", "exit"], "shape": "vRaid2", "style": { "id": "r2", "pal": "blue", "power": 0.6, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "揪團來襲!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "突袭来啦!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "RAID INCOMING!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "レイド襲来!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "레이드가 왔어요!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡LLEGA UNA RAID!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 24 },
  { "id": "vRaid2B-r2", "name": "吉祥物遊行", "sound": "r2:1", "duration": 5.6, "slots": ["backdrop", "plate", "ribbon", "pet", "confetti", "effect", "heading", "byline", "amount", "exit"], "shape": "vRaid2B", "style": { "id": "r2", "pal": "blue", "power": 0.6, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "揪團來襲!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "突袭来啦!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "RAID INCOMING!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "レイド襲来!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "레이드가 왔어요!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡LLEGA UNA RAID!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 24 },
  { "id": "v2Xs8tD2-r2", "name": "聖誕雪橇", "sound": "r2:2", "duration": 6.5, "slots": ["backdrop", "star", "item", "snow", "sleigh", "confetti", "plate", "ribbon", "byline", "gift", "accent", "badge", "heading", "message", "effect", "amount", "flakes"], "shape": "v2Xs8tD2", "style": { "id": "r2", "pal": "red", "power": 0.6, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "聖誕大揪團!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "圣诞大突袭!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "CHRISTMAS RAID!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "クリスマス大レイド!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "크리스마스 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID NAVIDEÑA!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 24 },
  { "id": "xt9t_d2-r2", "name": "聖誕樹點燈", "sound": "r2:3", "duration": 6.5, "slots": ["backdrop", "ribbon", "accent", "plate", "item", "snow", "badge", "heading", "lights", "effect", "confetti", "byline", "message", "amount", "star"], "shape": "xt9t_d2", "style": { "id": "r2", "pal": "red", "power": 0.6, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "大家來點燈!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "一起点灯!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "LIGHT IT UP TOGETHER!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "みんなで点灯!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "다 함께 점등!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡ENCENDAMOS LAS LUCES!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 24 },
  { "id": "xg10t_d2-r2", "name": "雪花水晶球", "sound": "r2:4", "duration": 6.5, "slots": ["backdrop", "snow", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "plate", "byline", "rim", "badge", "heading", "message", "flakes", "amount", "star"], "shape": "xg10t_d2", "style": { "id": "r2", "pal": "sky", "power": 0.6, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "水晶球派對!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "水晶球派对!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "SNOW GLOBE PARTY!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "スノードームに集合!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "스노우볼 파티!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡FIESTA EN LA NIEVE!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 24 },
  { "id": "vRaid3-r3", "name": "警報・雷達・大浪", "sound": "r3:0", "duration": 7.2, "slots": ["in.backdrop", "in.lights", "in.surface", "in.heading", "in.item", "in.letters", "in.amount", "in.effect", "in.wave", "in.vehicle", "in.pet", "backdrop", "wave", "vehicle", "pet", "accent", "rim", "flash", "figure", "confetti", "effect", "heading", "plate", "byline", "amount", "badge", "exit"], "shape": "vRaid3", "style": { "id": "r3", "pal": "blue", "power": 0.9, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "揪團來襲!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "突袭来啦!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "RAID ALERT!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "レイド襲来!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "대규모 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡ALERTA DE RAID!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 120 },
  { "id": "vRaid3B-r3", "name": "擠爆滿員", "sound": "r3:1", "duration": 7.4, "slots": ["in.backdrop", "in.plate", "in.amount", "in.ticker", "in.pet", "in.heading", "in.surface", "in.effect", "backdrop", "pet", "rim", "figure", "confetti", "effect", "heading", "plate", "badge", "byline", "amount", "exit"], "shape": "vRaid3B", "style": { "id": "r3", "pal": "blue", "power": 0.9, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "揪團來襲!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "突袭来啦!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "RAID ALERT!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "レイド襲来!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "대규모 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡ALERTA DE RAID!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 120 },
  { "id": "v2Xs8tD3-r3", "name": "聖誕雪橇", "sound": "r3:2", "duration": 8, "slots": ["backdrop", "star", "lights", "accent", "tree", "snow", "item", "sleigh", "confetti", "gift", "effect", "plate", "ribbon", "byline", "message", "flakes", "amount", "heading", "exit"], "shape": "v2Xs8tD3", "style": { "id": "r3", "pal": "red", "power": 0.9, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "聖誕大揪團!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "圣诞大突袭!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "CHRISTMAS RAID!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "クリスマス大レイド!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "크리스마스 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID NAVIDEÑA!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 120 },
  { "id": "xt9t_d3-r3", "name": "聖誕樹點燈", "sound": "r3:3", "duration": 8, "slots": ["backdrop", "snow", "tree", "star", "ribbon", "plate", "item", "lights", "byline", "effect", "confetti", "message", "accent", "heading", "amount", "exit"], "shape": "xt9t_d3", "style": { "id": "r3", "pal": "red", "power": 0.9, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大家來點燈!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "一起点灯!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "LIGHT IT UP TOGETHER!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "みんなで点灯!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "다 함께 점등!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡ENCENDAMOS LAS LUCES!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 120 },
  { "id": "xg10t_d3-r3", "name": "雪花水晶球", "sound": "r3:4", "duration": 8, "slots": ["backdrop", "snow", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "accent", "message", "flakes", "heading", "amount", "pet", "exit"], "shape": "xg10t_d3", "style": { "id": "r3", "pal": "sky", "power": 0.9, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "水晶球派對!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "水晶球派对!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "SNOW GLOBE PARTY!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "スノードームに集合!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "스노우볼 파티!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡FIESTA EN LA NIEVE!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 120 },
  { "id": "vRaid4-r4", "name": "大艦隊來襲", "sound": "r4:0", "duration": 9.6, "slots": ["in.backdrop", "in.cue", "in.wave", "in.scopeRim", "in.openingCount", "in.vehicle", "in.openingTitle", "in.effect", "in.rays", "in.glints", "in.plate", "in.pet", "in.panelRim", "in.figure", "in.reaction", "in.middleName", "in.middleLabel", "in.lights", "in.confetti", "in.middleTitle", "backdrop", "rays", "glints", "lights", "item", "wave", "vehicle", "pet", "rim", "flash", "confetti", "figure", "star", "effect", "heading", "amount", "ticker", "plate", "byline", "accent", "badge", "exit"], "shape": "vRaid4", "style": { "id": "r4", "pal": "rainbow", "power": 1.15, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "tick": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大揪團來襲!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "超大突袭!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "MEGA RAID!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "大レイド襲来!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "초대형 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID MASIVA!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 500 },
  { "id": "vRaid4B-r4", "name": "傳送門艦隊", "sound": "r4:1", "duration": 9.4, "slots": ["in.backdrop", "in.effect", "in.openingTitle", "in.item", "in.scopeRim", "in.confetti", "in.middleCount", "in.outline", "in.vehicle", "in.pet", "in.middleTitle", "backdrop", "rays", "glints", "rim", "flash", "plate", "figure", "panelRim", "confetti", "effect", "heading", "ticker", "byline", "amount", "badge", "pet", "exit"], "shape": "vRaid4B", "style": { "id": "r4", "pal": "rainbow", "power": 1.15, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "tick": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大揪團來襲!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "超大突袭!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "MEGA RAID!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "大レイド襲来!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "초대형 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID MASIVA!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": null, "quantity": 500 },
  { "id": "xs8_d4-r4", "name": "聖誕雪橇", "sound": "r4:2", "duration": 13, "slots": ["backdrop", "star", "item", "lights", "effect", "tree", "snow", "sleigh", "confetti", "gift", "plate", "ribbon", "byline", "accent", "message", "flakes", "figure", "heading", "amount", "exit"], "shape": "xs8_d4", "style": { "id": "r4", "pal": "red", "power": 1.15, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "tick": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "聖誕大揪團!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "圣诞大突袭!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "CHRISTMAS RAID!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "クリスマス大レイド!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "크리스마스 레이드!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡RAID NAVIDEÑA!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 500 },
  { "id": "xt9_d4-r4", "name": "聖誕樹點燈", "sound": "r4:3", "duration": 13, "slots": ["backdrop", "snow", "effect", "tree", "star", "item", "lights", "ribbon", "plate", "byline", "message", "confetti", "accent", "figure", "heading", "amount", "pet", "exit"], "shape": "xt9_d4", "style": { "id": "r4", "pal": "green", "power": 1.15, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "tick": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "大家來點燈!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "一起点灯!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "LIGHT IT UP TOGETHER!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "みんなで点灯!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "다 함께 점등!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡ENCENDAMOS LAS LUCES!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 500 },
  { "id": "xg10_d4-r4", "name": "雪花水晶球", "sound": "r4:4", "duration": 13, "slots": ["backdrop", "accent", "snow", "in.surface", "in.bitmap", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "message", "flakes", "figure", "heading", "amount", "pet", "exit"], "shape": "xg10_d4", "style": { "id": "r4", "pal": "sky", "power": 1.15, "coins": 90, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "tick": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "水晶球派對!!", "ticker": "RAID ★ 大艦隊來襲 ★", "sub1": "{name} 帶著", "sub2": "{quantity} 位夥伴來了", "medalText": "{quantity}人" }, "zh-CN": { "title": "水晶球派对!!", "ticker": "RAID ★ 大舰队来袭 ★", "sub1": "{name} 带着", "sub2": "{quantity} 位伙伴来了", "medalText": "{quantity}人" }, "en": { "title": "SNOW GLOBE PARTY!!", "ticker": "RAID ★ MEGA RAID ★", "sub1": "{name} is raiding", "sub2": "with {quantity} viewers", "medalText": "×{quantity}" }, "ja": { "title": "スノードームに集合!!", "ticker": "RAID ★ 大艦隊襲来 ★", "sub1": "{name} さんが", "sub2": "{quantity} 人でレイド!", "medalText": "{quantity}人" }, "ko": { "title": "스노우볼 파티!!", "ticker": "RAID ★ 대함대 습격 ★", "sub1": "{name}님이", "sub2": "{quantity}명과 함께 왔어요!", "medalText": "{quantity}명" }, "es": { "title": "¡FIESTA EN LA NIEVE!", "ticker": "RAID ★ RAID MASIVA ★", "sub1": "{name} llega", "sub2": "con {quantity} espectadores", "medalText": "×{quantity}" } }, "binding": { "kind": "raid", "subLine": { "zh-TW": "謝謝你的訂閱！聖誕快樂！", "zh-CN": "谢谢你的订阅！圣诞快乐！", "ja": "サブスクありがとう！メリークリスマス！", "ko": "구독 감사합니다! 메리 크리스마스!", "en": "Thanks for subscribing! Merry Christmas!", "es": "¡Gracias por suscribirte! ¡Feliz Navidad!" } }, "quantity": 500 },
  { "id": "v2Xs8tD1-d1", "name": "降落傘禮物", "sound": "d1:8", "duration": 5, "slots": ["gift", "confetti", "item", "snow", "effect", "plate", "ribbon", "byline", "accent", "badge", "heading", "message", "amount"], "shape": "v2Xs8tD1", "style": { "id": "d1", "pal": "red", "power": 0.4, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "驚喜送到!", "ticker": "JACKPOT ★ 驚喜送到 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "心意送到!", "ticker": "JACKPOT ★ 心意送到 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "SPECIAL DELIVERY!", "ticker": "JACKPOT ★ SPECIAL DELIVERY ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "贈り物到着!", "ticker": "JACKPOT ★ 贈り物到着 ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "선물 도착!", "ticker": "JACKPOT ★ 선물 도착 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡ENTREGA ESPECIAL!", "ticker": "JACKPOT ★ ENTREGA ESPECIAL ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xt9t_d1-d1", "name": "聖誕吊牌", "sound": "d1:9", "duration": 5, "slots": ["backdrop", "ribbon", "plate", "tree", "snow", "badge", "heading", "effect", "byline", "lights", "confetti", "star", "message", "amount"], "shape": "xt9t_d1", "style": { "id": "d1", "pal": "gold", "power": 0.4, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "亮晶晶!", "ticker": "JACKPOT ★ 亮晶晶 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "亮晶晶!", "ticker": "JACKPOT ★ 亮晶晶 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "TWINKLE!", "ticker": "JACKPOT ★ TWINKLE ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "ピカッ!", "ticker": "JACKPOT ★ ピカッ ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "반짝반짝!", "ticker": "JACKPOT ★ 반짝반짝 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡DESTELLOS!", "ticker": "JACKPOT ★ DESTELLOS ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xg10t_d1-d1", "name": "小水晶球", "sound": "d1:10", "duration": 5, "slots": ["backdrop", "effect", "globe", "lights", "globeSnow", "snow", "plate", "byline", "rim", "badge", "heading", "confetti", "message", "star", "item", "amount", "flakes"], "shape": "xg10t_d1", "style": { "id": "d1", "pal": "sky", "power": 0.4, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "雪花小禮物!", "ticker": "JACKPOT ★ 雪花小禮物 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "雪花寄心意!", "ticker": "JACKPOT ★ 雪花寄心意 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "SNOW GLOBE!", "ticker": "JACKPOT ★ SNOW GLOBE ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "雪のドーム!", "ticker": "JACKPOT ★ 雪のドーム ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "선물이야!", "ticker": "JACKPOT ★ 선물이야 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡BOLA DE NIEVE!", "ticker": "JACKPOT ★ BOLA DE NIEVE ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "v2Xs8tD2-d2", "name": "月夜雪橇", "sound": "d2:8", "duration": 6.5, "slots": ["backdrop", "star", "item", "snow", "sleigh", "confetti", "plate", "ribbon", "byline", "gift", "accent", "badge", "heading", "message", "effect", "amount", "flakes"], "shape": "v2Xs8tD2", "style": { "id": "d2", "pal": "red", "power": 0.6, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "滿天星光!", "ticker": "JACKPOT ★ 滿天星光 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "雪夜星光!", "ticker": "JACKPOT ★ 雪夜星光 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "MOONLIT SLEIGH!", "ticker": "JACKPOT ★ MOONLIT SLEIGH ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "星降る夜!", "ticker": "JACKPOT ★ 星降る夜 ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "메리 크리스마스!", "ticker": "JACKPOT ★ 메리 크리스마스 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡TRINEO BAJO LA LUNA!", "ticker": "JACKPOT ★ TRINEO BAJO LA LUNA ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xt9t_d2-d2", "name": "聖誕燈串", "sound": "d2:9", "duration": 6.5, "slots": ["backdrop", "ribbon", "accent", "plate", "item", "snow", "badge", "heading", "lights", "effect", "confetti", "byline", "message", "amount", "star"], "shape": "xt9t_d2", "style": { "id": "d2", "pal": "red", "power": 0.6, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "燈串亮起!", "ticker": "JACKPOT ★ 燈串亮起 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "灯串亮了!", "ticker": "JACKPOT ★ 灯串亮了 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "LIGHTS ON!", "ticker": "JACKPOT ★ LIGHTS ON ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "光をありがとう!", "ticker": "JACKPOT ★ 光をありがとう ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "불이 켜졌어요!", "ticker": "JACKPOT ★ 불이 켜졌어요 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡LUCES ENCENDIDAS!", "ticker": "JACKPOT ★ LUCES ENCENDIDAS ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xg10t_d2-d2", "name": "搖一搖水晶球", "sound": "d2:10", "duration": 6.5, "slots": ["backdrop", "snow", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "plate", "byline", "rim", "badge", "heading", "message", "flakes", "amount", "star"], "shape": "xg10t_d2", "style": { "id": "d2", "pal": "sky", "power": 0.6, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "搖一搖!", "ticker": "JACKPOT ★ 搖一搖 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "晃一晃!", "ticker": "JACKPOT ★ 晃一晃 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "SHAKE IT UP!", "ticker": "JACKPOT ★ SHAKE IT UP ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "シャカシャカ!", "ticker": "JACKPOT ★ シャカシャカ ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "메리 크리스마스!", "ticker": "JACKPOT ★ 메리 크리스마스 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡AGÍTALA!", "ticker": "JACKPOT ★ AGÍTALA ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "v2Xs8tD3-d3", "name": "禮物雨", "sound": "d3:8", "duration": 8, "slots": ["backdrop", "star", "lights", "accent", "tree", "snow", "item", "sleigh", "confetti", "gift", "effect", "plate", "ribbon", "byline", "message", "flakes", "amount", "heading", "exit"], "shape": "v2Xs8tD3", "style": { "id": "d3", "pal": "red", "power": 0.8, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "禮物雨!!", "ticker": "JACKPOT ★ 禮物雨 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "礼物雨!!", "ticker": "JACKPOT ★ 礼物雨 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "GIFT SHOWER!!", "ticker": "JACKPOT ★ GIFT SHOWER ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "空から贈り物!!", "ticker": "JACKPOT ★ 空から贈り物 ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "선물 가득!!", "ticker": "JACKPOT ★ 선물 가득 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡LLUVIA DE REGALOS!", "ticker": "JACKPOT ★ LLUVIA DE REGALOS ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xt9t_d3-d3", "name": "聖誕小樹", "sound": "d3:9", "duration": 8, "slots": ["backdrop", "snow", "tree", "star", "ribbon", "plate", "item", "lights", "byline", "effect", "confetti", "message", "accent", "heading", "amount", "exit"], "shape": "xt9t_d3", "style": { "id": "d3", "pal": "red", "power": 0.8, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "滿樹星光!!", "ticker": "JACKPOT ★ 滿樹星光 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "满树星光!!", "ticker": "JACKPOT ★ 满树星光 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "TREE LIGHTS UP!!", "ticker": "JACKPOT ★ TREE LIGHTS UP ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "ツリーが光った!!", "ticker": "JACKPOT ★ ツリーが光った ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "트리 가득 별빛!!", "ticker": "JACKPOT ★ 트리 가득 별빛 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡BRILLA EL ÁRBOL!", "ticker": "JACKPOT ★ BRILLA EL ÁRBOL ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xg10t_d3-d3", "name": "水晶球發光", "sound": "d3:10", "duration": 8, "slots": ["backdrop", "snow", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "accent", "message", "flakes", "heading", "amount", "pet", "exit"], "shape": "xg10t_d3", "style": { "id": "d3", "pal": "sky", "power": 0.8, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "teaserHue": false }, "labels": { "zh-TW": { "title": "水晶球發光!!", "ticker": "JACKPOT ★ 水晶球發光 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "水晶球发光!!", "ticker": "JACKPOT ★ 水晶球发光 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "SNOW BURST!!", "ticker": "JACKPOT ★ SNOW BURST ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "光の雪!!", "ticker": "JACKPOT ★ 光の雪 ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "대박 선물!!", "ticker": "JACKPOT ★ 대박 선물 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡EXPLOSIÓN DE NIEVE!", "ticker": "JACKPOT ★ EXPLOSIÓN DE NIEVE ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xs8_d4-d4", "name": "聖誕雪橇", "sound": "d4:8", "duration": 13, "slots": ["backdrop", "star", "item", "lights", "effect", "tree", "snow", "sleigh", "confetti", "gift", "plate", "ribbon", "byline", "accent", "message", "flakes", "figure", "heading", "amount", "exit"], "shape": "xs8_d4", "style": { "id": "d4", "pal": "red", "power": 1.15, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "雪夜大禮!!", "ticker": "JACKPOT ★ 雪夜大禮 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "雪夜大奖!!", "ticker": "JACKPOT ★ 雪夜大奖 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "CHRISTMAS DELIVERY!!", "ticker": "JACKPOT ★ CHRISTMAS DELIVERY ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "雪の贈り物!!", "ticker": "JACKPOT ★ 雪の贈り物 ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "크리스마스 선물!!", "ticker": "JACKPOT ★ 크리스마스 선물 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡ENTREGA NAVIDEÑA!", "ticker": "JACKPOT ★ ENTREGA NAVIDEÑA ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xt9_d4-d4", "name": "聖誕樹點燈", "sound": "d4:9", "duration": 13, "slots": ["backdrop", "snow", "effect", "tree", "star", "item", "lights", "ribbon", "plate", "byline", "message", "confetti", "accent", "figure", "heading", "amount", "pet", "exit"], "shape": "xt9_d4", "style": { "id": "d4", "pal": "green", "power": 1.15, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "點燈!!", "ticker": "JACKPOT ★ 點燈 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "星光!!", "ticker": "JACKPOT ★ 星光 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "LIGHT THE TREE!!", "ticker": "JACKPOT ★ LIGHT THE TREE ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "ツリーに光を!!", "ticker": "JACKPOT ★ ツリーに光を ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "등불이 가득!!", "ticker": "JACKPOT ★ 등불이 가득 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡ENCIENDE EL ÁRBOL!", "ticker": "JACKPOT ★ ENCIENDE EL ÁRBOL ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 },
  { "id": "xg10_d4-d4", "name": "雪花水晶球", "sound": "d4:10", "duration": 13, "slots": ["backdrop", "accent", "snow", "in.surface", "in.bitmap", "effect", "in.outline", "globe", "lights", "globeSnow", "confetti", "byline", "plate", "message", "flakes", "figure", "heading", "amount", "pet", "exit"], "shape": "xg10_d4", "style": { "id": "d4", "pal": "sky", "power": 1.15, "coins": 120, "led": false, "echo": false, "mascot": false, "slash": false, "flip": false, "hi": true, "teaserHue": false }, "labels": { "zh-TW": { "title": "水晶球驚喜!!", "ticker": "JACKPOT ★ 水晶球驚喜 ★ {amount} ★", "sub1": "{name} 斗內了", "sub2": "{amount}", "medalText": "{amount}" }, "zh-CN": { "title": "水晶球之光!!", "ticker": "JACKPOT ★ 水晶球之光 ★ {amount} ★", "sub1": "{name} 打赏了", "sub2": "{amount}", "medalText": "{amount}" }, "en": { "title": "SNOW GLOBE MAGIC!!", "ticker": "JACKPOT ★ SNOW GLOBE MAGIC ★ {amount} ★", "sub1": "{name} tipped", "sub2": "{amount}", "medalText": "{amount}" }, "ja": { "title": "雪の世界!!", "ticker": "JACKPOT ★ 雪の世界 ★ {amount} ★", "sub1": "{name} さんから", "sub2": "{amount}", "medalText": "{amount}" }, "ko": { "title": "선물이 가득!!", "ticker": "JACKPOT ★ 선물이 가득 ★ {amount} ★", "sub1": "{name}님의 후원", "sub2": "{amount}", "medalText": "{amount}" }, "es": { "title": "¡BOLA DE NIEVE MÁGICA!", "ticker": "JACKPOT ★ BOLA DE NIEVE MÁGICA ★ {amount} ★", "sub1": "{name} donó", "sub2": "{amount}", "medalText": "{amount}" } }, "binding": null, "quantity": 0 }
]);

;
// js/alert-brush-ink.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushInk = factory();
})(function() {
  "use strict";
  const pct = [50, 0, 100, 0.01];
  const limit = 512;
  const specs = { illustration: { w: 840, h: 480, params: {
    areaWidth: [840, 1, 3840],
    areaHeight: [480, 1, 2160],
    relative: false,
    shape: ["path", "line", "rectangle", "ellipse", "triangle", "polygon", "star"],
    sides: [5, 3, 32],
    inner: [50, 1, 99, 0.1],
    nodes: {
      rows: { u: pct, v: pct, lift: false },
      min: 2,
      max: limit,
      defaults: [{ u: 8, v: 70 }, { u: 34, v: 28 }, { u: 66, v: 72 }, { u: 92, v: 30 }]
    },
    closed: false,
    smooth: true,
    simplify: [1.5, 0.1, 12, 0.1],
    stroke: "#ffcc65",
    lineWidth: [12, 0, 240, 0.1],
    cap: ["round", "butt", "square"],
    dash: [0, 0, 600, 0.1],
    gap: [8, 0, 600, 0.1],
    dashOffset: [0, -3840, 3840, 0.1],
    progress: [100, 0, 100, 0.1],
    fill: ["none", "solid", "gradient"],
    color: "#ffd76e",
    endColor: "#fc6e74",
    fillOpacity: [100, 0, 100],
    gradientAngle: [90, -1080, 1080, 0.1],
    jitter: [0, 0, 80, 0.1],
    flicker: [0, 0, 30, 0.1],
    grain: [0, 0, 100],
    seed: [1, 1, 99999]
  } } };
  const point = (u, v, lift = false) => ({ u: Math.round(100 * u) / 100, v: Math.round(100 * v) / 100, lift });
  function geometry(p) {
    if (p.shape === "path") return { nodes: p.nodes, closed: p.closed, smooth: p.smooth };
    let nodes;
    if (p.shape === "line") nodes = [point(0, 50), point(100, 50)];
    else if (p.shape === "rectangle") nodes = [point(0, 0), point(100, 0), point(100, 100), point(0, 100)];
    else if (p.shape === "triangle") nodes = [point(50, 0), point(100, 100), point(0, 100)];
    else {
      const star = p.shape === "star", n = p.shape === "ellipse" ? 16 : star ? p.sides * 2 : p.sides;
      nodes = Array.from({ length: n }, (_, i) => {
        const a = i * 2 * Math.PI / n, r = star && i % 2 ? p.inner / 2 : 50;
        return point(50 + r * Math.sin(a), 50 - r * Math.cos(a));
      });
    }
    return { nodes, closed: p.shape !== "line", smooth: p.shape === "ellipse" };
  }
  function simplify(points, p, max = limit) {
    if (points.length < 2 || max < 2) return [];
    const x = points.map((o) => o.u * p.areaWidth / 100), y = points.map((o) => o.v * p.areaHeight / 100);
    const end = points.length - 1, keep = new Uint8Array(points.length), stack = [0, end];
    keep[0] = keep[end] = 1;
    while (stack.length) {
      const b = stack.pop(), a = stack.pop(), dx = x[b] - x[a], dy = y[b] - y[a], len = dx * dx + dy * dy;
      let best = p.simplify * p.simplify, pivot = -1;
      for (let j = a + 1; j < b; j++) {
        const u = x[j] - x[a], v = y[j] - y[a], f = len ? Math.max(0, Math.min(1, (u * dx + v * dy) / len)) : 0;
        const d = (u - f * dx) ** 2 + (v - f * dy) ** 2;
        if (d > best) {
          best = d;
          pivot = j;
        }
      }
      if (pivot !== -1) {
        keep[pivot] = 1;
        stack.push(a, pivot, pivot, b);
      }
    }
    const path = points.filter((_, i) => keep[i]).map((o) => point(o.u, o.v));
    if (path.length <= max) return path;
    return Array.from({ length: max }, (_, i) => path[Math.round(i * (path.length - 1) / (max - 1))]);
  }
  function random(seed) {
    let n = (seed ^ 2445648623) >>> 0;
    return () => {
      n ^= n << 13;
      n ^= n >>> 17;
      n ^= n << 5;
      return (n >>> 0) / 4294967296;
    };
  }
  const curve = (a, b, c, d, k) => b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
  function sample(p, tick) {
    const { nodes, closed, smooth } = geometry(p);
    const rand = random(p.seed + Math.imul(tick, 82951117));
    const segments = [], steps = Math.min(64, Math.floor(4096 / nodes.length));
    let length = 0;
    for (let start = 0; start < nodes.length; ) {
      let append = function(u, v, last = false) {
        const prev = path[path.length - 1];
        const noise = () => p.jitter ? (rand() + rand() - 1) * p.jitter : 0;
        const x = last ? path[0].x : (u / 100 - 0.5) * p.areaWidth + noise();
        const y = last ? path[0].y : (v / 100 - 0.5) * p.areaHeight + noise();
        const d = prev ? Math.hypot(x - prev.x, y - prev.y) : 0;
        length += d;
        path.push({ x, y, d });
      };
      let stop = start + 1;
      while (stop < nodes.length && !nodes[stop].lift) stop++;
      const src = nodes.slice(start, stop), count = src.length;
      start = stop;
      if (count < 2) continue;
      const loop = closed && count > 2;
      const at = (i) => src[loop ? (i + count) % count : Math.min(count - 1, Math.max(0, i))];
      const path = [];
      append(src[0].u, src[0].v);
      const n = loop ? count : count - 1;
      for (let i = 0; i < n; i++) {
        const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
        const distance = Math.hypot((c.u - b.u) * p.areaWidth, (c.v - b.v) * p.areaHeight) / 100;
        const bend = smooth && count > 2;
        const cuts = bend || p.jitter ? Math.min(steps, Math.max(bend ? 6 : 1, Math.ceil(distance / (p.jitter ? 12 : 18)))) : 1;
        for (let j = 1; j <= cuts; j++) {
          const t = j / cuts;
          const u = bend ? curve(a.u, b.u, c.u, d.u, t) : b.u + (c.u - b.u) * t;
          const v = bend ? curve(a.v, b.v, c.v, d.v, t) : b.v + (c.v - b.v) * t;
          append(u, v, loop && i === n - 1 && j === cuts);
        }
      }
      segments.push({ path, loop });
    }
    return { segments, length };
  }
  const cache = /* @__PURE__ */ new WeakMap();
  function measure(p, e) {
    const tick = Math.floor(Math.max(0, e.m || 0) * p.flicker);
    const key = e.layer?.brush?.params?.nodes || p.nodes;
    const state = [p.shape, p.sides, p.inner, p.areaWidth, p.areaHeight, p.closed, p.smooth, p.jitter, p.seed, tick];
    const old = cache.get(key);
    if (old && state.every((v, i) => old.state[i] === v) && p.nodes.length === old.nodes.length && p.nodes.every((v, i) => v.u === old.nodes[i].u && v.v === old.nodes[i].v && v.lift === old.nodes[i].lift)) return old.data;
    const data = sample(p, tick);
    cache.set(key, { state, nodes: p.nodes.map((n) => ({ ...n })), data });
    return data;
  }
  function trace(c, segments, left = Infinity) {
    c.beginPath();
    for (const { path, loop } of segments) {
      if (left <= 0) break;
      c.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) {
        const { x, y, d } = path[i];
        if (left < d) {
          const prev = path[i - 1], t = left / d;
          c.lineTo(prev.x + (x - prev.x) * t, prev.y + (y - prev.y) * t);
          return;
        }
        c.lineTo(x, y);
        left -= d;
      }
      if (loop) c.closePath();
    }
  }
  function fill(c, p, segments) {
    c.save();
    c.globalAlpha *= p.fillOpacity / 100;
    if (p.fill === "gradient") {
      const a = p.gradientAngle * Math.PI / 180, u = Math.cos(a), v = Math.sin(a);
      const r = (Math.abs(u) * p.areaWidth + Math.abs(v) * p.areaHeight) / 2;
      const gradient = c.createLinearGradient(-r * u, -r * v, r * u, r * v);
      gradient.addColorStop(0, p.color);
      gradient.addColorStop(1, p.endColor);
      c.fillStyle = gradient;
    } else c.fillStyle = p.color;
    trace(c, segments);
    c.fill("evenodd");
    if (p.grain) {
      c.clip("evenodd");
      const rand = random(p.seed);
      c.lineWidth = 1.25;
      c.globalAlpha *= p.grain / 350;
      for (const tint of ["#ffffff", "#000000"]) {
        c.beginPath();
        c.strokeStyle = tint;
        for (let i = 0; i < 440; i++) {
          const x = p.areaWidth * (rand() - 0.5), y = p.areaHeight * (rand() - 0.5);
          c.moveTo(x, y);
          c.lineTo(x + rand() * 7, y + rand() * 3 - 1.5);
        }
        c.stroke();
      }
    }
    c.restore();
  }
  function draw(c, kind, p, e) {
    const { segments, length } = measure(p, e);
    if (!length) return;
    c.save();
    c.translate(e.x + (p.relative ? e.box?.x || 0 : 0), e.y + (p.relative ? e.box?.y || 0 : 0));
    if (p.fill !== "none" && p.fillOpacity) fill(c, p, segments);
    if (p.lineWidth && p.progress) {
      trace(c, segments, p.progress >= 100 ? Infinity : length * p.progress / 100);
      c.lineWidth = p.lineWidth;
      c.lineJoin = "round";
      c.lineCap = p.cap;
      c.strokeStyle = p.stroke;
      if (p.dash && p.gap) {
        const k = Math.max(1, length / (8192 * (p.dash + p.gap)));
        c.setLineDash([p.dash * k, p.gap * k]);
        c.lineDashOffset = p.dashOffset;
      }
      c.stroke();
    }
    c.restore();
  }
  return { specs, draw, geometry, simplify };
});

;
// js/alert-brush-data.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushData = factory();
})(function() {
  "use strict";
  const max = 1e9, value = [0, -max, max, 0.01], coord = [0, -3840, 3840, 0.1], pct = [50, 0, 100, 0.1];
  const vertices = (min, defaults) => ({
    rows: { u: pct, v: pct },
    min,
    max: 32,
    defaults: defaults.map(([u, v]) => ({ u, v }))
  });
  const angle = [0, -1080, 1080, 0.1];
  const shared = {
    relative: false,
    color: "#ffbf48",
    stroke: "#2c1a34",
    outline: [3, 0, 40, 0.5],
    trackColor: "#342a42",
    trackOpacity: [72, 0, 100],
    family: "",
    weight: [800, 100, 900, 100],
    ink: "#ffffff",
    fontSize: [26, 6, 240, 0.5],
    offsetX: coord,
    offsetY: coord,
    decimals: [0, 0, 3]
  };
  const specs = {
    collection: { w: 1100, h: 660, params: {
      ...shared,
      source: ["entries", "leaders", "choices", "fixed", "variable"],
      variable: "total",
      count: [12, 0, max],
      unit: [1, 0.01, max, 0.01],
      limit: [24, 1, 240],
      overflow: ["latest", "first", "pages"],
      pageSeconds: [5, 0.1, 300, 0.1],
      typeFilter: "",
      audience: ["everyone", "named", "anonymous"],
      low: [0, -max, max, 0.01],
      high: [0, -max, max, 0.01],
      firstRank: [1, 1, max],
      lastRank: [0, 0, max],
      stride: [1, 1, 240],
      layout: ["grid", "circle", "path", "scatter", "pile", "bars"],
      areaWidth: [1100, 1, 3840],
      areaHeight: [660, 1, 2160],
      columns: [6, 1, 64],
      compact: false,
      seed: [1, 1, 99999],
      startAngle: [-90, -1080, 1080, 0.1],
      sweep: [360, 1, 360, 0.1],
      travel: [0, -10, 10, 0.01],
      closed: false,
      nodes: vertices(2, [[8, 80], [50, 16], [92, 80]]),
      compare: ["largest", "sum", "fixedMax"],
      maxValue: [100, 0.01, max, 0.01],
      gap: [10, 0, 300, 0.5],
      icon: ["star", "disc", "square", "diamond", "heart", "none", "gift_body", "rocket", "crest", "xmas10_star", "custom"],
      size: [86, 1, 1080, 0.5],
      thresholds: { rows: { minValue: value, color: "#ff6587", size: [104, 1, 1080, 0.5] }, max: 16 },
      text: "{name}",
      placement: ["below", "above", "center", "right"],
      nameplate: true,
      plateColor: "#231d32",
      plateOpacity: [86, 0, 100],
      labelWidth: [148, 10, 1920],
      motion: ["float", "still", "bounce", "swing", "pulse"],
      amplitude: [12, 0, 600, 0.1],
      period: [3, 0.05, 120, 0.05],
      spin: [0, -1440, 1440, 0.1],
      stagger: [0.025, 0, 10, 5e-3],
      appear: [0.35, 0, 30, 0.01],
      kick: [0, 0, 200, 0.1]
    } },
    gauge: { w: 840, h: 100, params: {
      ...shared,
      variable: "progress",
      manual: [50, -max, max, 0.01],
      from: value,
      to: [100, -max, max, 0.01],
      targetKey: "",
      shape: ["horizontal", "vertical", "ring", "customShape", "image"],
      reverse: false,
      verticalFill: false,
      areaWidth: [840, 1, 3840],
      areaHeight: [100, 1, 2160],
      radius: [24, 0, 1e3, 0.5],
      diameter: [380, 2, 2160],
      thickness: [28, 1, 1080, 0.5],
      startAngle: [-90, -1080, 1080, 0.1],
      sweep: [360, 1, 360, 0.1],
      segments: [1, 1, 160],
      gap: [6, 0, 300, 0.5],
      endColor: "#ff7345",
      icon: ["none", "custom"],
      fit: ["contain", "cover", "stretch"],
      nodes: vertices(3, [[4, 0], [100, 0], [96, 100], [0, 100]]),
      text: "{percent}%",
      fontSize: [36, 6, 240, 0.5]
    } }
  };
  function bounds(kind, p) {
    if (kind === "gauge") {
      if (p.shape === "ring") return { w: p.diameter, h: p.diameter };
      if (p.shape === "vertical") return { w: p.areaHeight, h: p.areaWidth };
    }
    return { w: p.areaWidth, h: p.areaHeight };
  }
  const rad = Math.PI / 180, tau = 2 * Math.PI;
  const cap = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(n, hi));
  const wrap = (n) => n - Math.floor(n);
  const names = { "zh-TW": "匿名", en: "Anonymous", ja: "匿名", ko: "익명", "zh-CN": "匿名", es: "Anónimo" };
  function metric(values, key, fallback = 0) {
    const id = key.trim().replace(/^\{([^{}]+)\}$/, "$1");
    if (!id || !Object.hasOwn(values, id)) return fallback;
    let n = values[id];
    if (typeof n === "string") {
      const text2 = n.trim().replace(/,/g, "");
      n = Number(id === "amount" ? text2.match(/[-+]?(?:\d*\.)?\d+/)?.[0] : text2);
    }
    return Number.isFinite(n) ? n : fallback;
  }
  function reading(p, values) {
    const n = p.variable.trim() ? metric(values, p.variable) : p.manual;
    const end = metric(values, p.targetKey, p.to);
    return { value: n, from: p.from, to: end, fraction: end === p.from ? 0 : cap((n - p.from) / (end - p.from)) };
  }
  function format(template, p, e, row) {
    const fixed = (n) => n.toFixed(p.decimals);
    return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (m, k) => {
      if (k === "percent") return fixed(100 * row.fraction);
      if (k === "value" || k === "from" || k === "to") {
        if (Number.isFinite(row[k])) return fixed(row[k]);
      }
      const v = Object.hasOwn(row, k) ? row[k] : Object.hasOwn(e.values, k) ? e.values[k] : null;
      return typeof v === "string" || typeof v === "number" ? String(v) : m;
    }).slice(0, 500);
  }
  function font(c, p, e) {
    const user = p.family.trim().replace(/[\x00-\x1f\x7f]/g, "").replace(/["\\]/g, "\\$&");
    const family = e.family || (user ? '"' + user + '", ' : "") + '"Noto Sans TC", sans-serif';
    c.font = p.weight + " " + p.fontSize + "px " + family;
    c.textAlign = "center";
    c.textBaseline = "middle";
  }
  function text(c, p, label, x, y, width, outline) {
    if (!label || !(width > 0)) return;
    x += p.offsetX;
    y += p.offsetY;
    if (outline && p.outline) {
      c.lineWidth = Math.min(p.outline * 2, p.fontSize * 0.16);
      c.strokeStyle = p.stroke;
      c.strokeText(label, x, y, width);
    }
    c.fillStyle = p.ink;
    c.fillText(label, x, y, width);
  }
  function rounded(c, x, y, w, h, r) {
    c.beginPath();
    if (r && c.roundRect) c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    else c.rect(x, y, w, h);
  }
  function fill(c, color, opacity = 100) {
    if (!opacity) return;
    const alpha = c.globalAlpha;
    c.globalAlpha *= opacity / 100;
    c.fillStyle = color;
    c.fill();
    c.globalAlpha = alpha;
  }
  function stroke(c, p) {
    if (p.outline > 0) {
      c.lineWidth = p.outline;
      c.strokeStyle = p.stroke;
      c.stroke();
    }
  }
  function fitted(image, w, h, fit = "contain") {
    if (!image) return;
    const iw = image.naturalWidth ?? image.width, ih = image.naturalHeight ?? image.height;
    if (!(iw > 0 && ih > 0)) return;
    if (fit === "stretch") return [w, h];
    const scale = fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    return [iw * scale, ih * scale];
  }
  function random(i, seed) {
    let a = (i | 0) ^ Math.imul(seed, 2654435761);
    a = Math.imul(a ^ a >>> 16, 569420461);
    a = Math.imul(a ^ a >>> 15, 1935289751);
    return ((a ^ a >>> 15) >>> 0) / 4294967296;
  }
  function rows(p, e) {
    const v = e.values;
    const virtual = p.source === "variable" || p.source === "fixed";
    const list = !virtual && Array.isArray(v[p.source]) ? v[p.source] : [];
    const quantity = p.source === "variable" ? cap(Math.floor(metric(v, p.variable) / p.unit + 1e-9), 0, max) : p.count;
    const timed = p.source === "entries" && v.clockOrigin > 0 && Number.isFinite(v.clockOrigin) && Number.isFinite(e.t);
    const cutoff = timed ? v.clockOrigin + e.t * 1e3 : Infinity;
    let first = p.firstRank - 1, end = Math.min(p.lastRank || max, virtual ? quantity : list.length);
    let count = 0, largest = 0, sum = 0;
    const step = p.stride;
    const indices = [];
    if (virtual) {
      first += step * Math.max(0, Math.ceil((Math.ceil(p.low / p.unit) - 1 - first) / step));
      if (p.high) end = Math.min(end, Math.floor(p.high / p.unit));
      count = Math.max(0, Math.ceil((end - first) / step));
      largest = (first + 1 + (count - 1) * step) * p.unit;
      sum = count * ((first + 1) * p.unit + largest) / 2;
    } else {
      const types = p.typeFilter.toLowerCase().split(/[,，\s]+/).filter(Boolean);
      for (let i = first; i < end; i += step) {
        const rec = list[i];
        if (!rec || !Number.isFinite(rec.value) || rec.at > cutoff) continue;
        if ((p.source === "entries" || p.source === "leaders") && types.length && !types.includes(String(rec.type || "").toLowerCase())) continue;
        if (p.source !== "choices" && (p.audience === "named" && rec.anonymous || p.audience === "anonymous" && !rec.anonymous)) continue;
        if (rec.value < p.low || p.high && rec.value > p.high) continue;
        indices.push(i);
        largest = Math.max(largest, rec.value);
        sum += Math.max(0, rec.value);
      }
      count = indices.length;
    }
    if (!count) return [];
    const divisor = p.compare === "sum" ? sum : p.compare === "fixedMax" ? p.maxValue : largest;
    const elapsed = Math.max(0, e.elapsed);
    const pages = p.overflow === "pages" && count > p.limit;
    const offset = pages ? Math.floor(elapsed / p.pageSeconds) % Math.ceil(count / p.limit) * p.limit : p.overflow === "latest" ? Math.max(0, count - p.limit) : 0;
    const visible = Math.min(count - offset, p.limit);
    const result = [];
    for (let i = 0; i < visible; i++) {
      const index = i + offset, source = virtual ? first + index * step : indices[index];
      const rec = virtual ? null : list[source], rank = source + 1;
      const value2 = rec ? rec.value : rank * p.unit;
      const name = !rec ? String(rank) : rec.anonymous ? names[e.lang] || names.en : String(rec.name || rec.title || "");
      let age = (pages ? elapsed % p.pageSeconds : elapsed) - i * p.stagger;
      if (timed && rec.at > 0 && Number.isFinite(rec.at)) {
        age = rec.at < v.clockOrigin ? Infinity : e.t - (rec.at - v.clockOrigin) / 1e3;
      }
      const fraction = divisor > 0 ? cap(value2 / divisor) : 0;
      result.push({ name, ...p.source === "choices" ? { title: name } : {}, rank, index: index + 1, type: rec?.type || "", value: value2, fraction, age });
    }
    return result;
  }
  function pathLookup(p, w, h) {
    const nodes = p.nodes.map((pt) => ({ x: (pt.u / 100 - 0.5) * w, y: (pt.v / 100 - 0.5) * h }));
    if (p.closed) nodes.push({ ...nodes[0] });
    let length = 0;
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i];
      b.start = length;
      length += Math.hypot(b.x - a.x, b.y - a.y);
      b.end = length;
    }
    return (u) => {
      const at = cap(u) * length;
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i];
        if (at > b.end) continue;
        const t = b.end > b.start ? (at - b.start) / (b.end - b.start) : 0;
        return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
      }
      return [nodes[0].x, nodes[0].y];
    };
  }
  function positions(p, items, e) {
    const w = p.areaWidth, h = p.areaHeight, n = items.length;
    const path = p.layout === "path" && pathLookup(p, w, h);
    const advance = p.travel * e.m;
    const capacity = !p.compact && ["entries", "variable"].includes(p.source) ? p.limit : Math.max(1, n);
    const columns = Math.min(p.columns, capacity);
    const rows2 = Math.ceil(capacity / columns);
    return (i, item, size) => {
      const seed = item.rank + p.seed;
      const marginX = Math.max(0, w - size), marginY = Math.max(0, h - size);
      if (p.layout === "circle") {
        const f = i / (p.sweep === 360 ? n : Math.max(1, n - 1));
        const a = (p.startAngle + f * p.sweep) * rad + tau * advance;
        return [Math.cos(a) * marginX / 2, Math.sin(a) * marginY / 2];
      }
      if (path) {
        const u = i / Math.max(1, p.closed ? n : n - 1);
        const v = u + advance;
        return path(!p.travel ? u : p.closed ? wrap(v) : 1 - Math.abs(2 * wrap(v / 2) - 1));
      }
      if (p.layout === "scatter") return [(random(seed, 1) - 0.5) * marginX, (random(seed, 2) - 0.5) * marginY];
      const row = Math.floor(i / columns);
      const empty = p.compact && p.layout === "grid" ? Math.max(0, columns * (row + 1) - n) : 0;
      const x = w * ((i % columns + 0.5 + empty / 2) / columns - 0.5);
      if (p.layout === "pile") {
        const dx = w / columns, dy = Math.min(h / rows2, p.size * 0.9);
        return [x + dx * (row % 2 * 0.3 - 0.15 + (random(seed, 1) - 0.5) * 0.22), h / 2 - (row + 0.5) * dy];
      }
      return [x, h * ((row + 0.5) / rows2 - 0.5)];
    };
  }
  function styleAt(p, n) {
    let selected = p;
    for (const row of p.thresholds) {
      if (n >= row.minValue && (selected === p || row.minValue >= selected.minValue)) selected = row;
    }
    return selected;
  }
  function icon(c, p, style, size, e) {
    if (p.icon === "none" || size <= 0) return;
    if (e.image) {
      const dim = fitted(e.image, size, size);
      if (dim) c.drawImage(e.image, -dim[0] / 2, -dim[1] / 2, ...dim);
      return;
    }
    const r = size / 2;
    c.beginPath();
    if (p.icon === "disc") c.arc(0, 0, r, 0, tau);
    else if (p.icon === "square") c.rect(-r, -r, size, size);
    else if (p.icon === "heart") {
      c.moveTo(0, r * 0.9);
      c.bezierCurveTo(-r * 1.95, -r * 0.38, -r * 0.48, -r * 1.51, 0, -r * 0.56);
      c.bezierCurveTo(r * 0.48, -r * 1.51, r * 1.95, -r * 0.38, 0, r * 0.9);
    } else {
      const n = p.icon === "diamond" ? 4 : 10;
      for (let j = 0; j < n; j++) {
        const d = n === 10 && j % 2 ? 0.48 * r : r;
        const x = Math.sin(j * tau / n) * d, y = -Math.cos(j * tau / n) * d;
        if (j) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
    }
    fill(c, style.color);
    stroke(c, p);
  }
  function bar(c, p, e, item, i, n, style, k, largestIcon) {
    const pitch = p.areaHeight / n;
    const h = Math.max(1, pitch - Math.min(p.gap, pitch * 0.9));
    const box = p.icon === "none" ? 0 : Math.min(largestIcon, h, p.areaWidth * 0.4);
    const size = Math.min(style.size, box);
    const leading = box ? Math.min(box + 10, p.areaWidth * 0.45) : 0;
    const w = p.areaWidth - leading;
    c.translate(-p.areaWidth / 2, pitch * (i + 0.5) - p.areaHeight / 2);
    if (size) {
      c.save();
      c.translate(box / 2, 0);
      icon(c, p, style, size, e);
      c.restore();
    }
    c.translate(leading, 0);
    rounded(c, 0, -h / 2, w, h, Math.min(10, h * 0.2));
    fill(c, p.trackColor, p.trackOpacity);
    c.save();
    c.clip();
    c.fillStyle = style.color;
    c.fillRect(0, -h / 2, w * item.fraction * k, h);
    c.restore();
    stroke(c, p);
    if (!p.text) return;
    c.textAlign = "left";
    const label = format(p.text, p, e, item);
    const scale = Math.min(1, h / (p.fontSize * 1.35));
    c.scale(scale, scale);
    const pad = Math.min(15, w * 0.08);
    text(c, p, label, pad / scale, 0, (w - pad * 2) / scale, true);
  }
  function nameplate(c, p, e, item, size, style) {
    const label = format(p.text, p, e, item);
    if (!label) return;
    const w = p.labelWidth, h = p.fontSize * 1.45;
    let x = 0, y = 0;
    if (size) {
      if (p.placement === "below") y = (size + h) / 2 + 4;
      if (p.placement === "above") y = -(size + h) / 2 - 4;
      if (p.placement === "right") x = (size + w) / 2 + 4;
    }
    if (p.nameplate) {
      rounded(c, x + p.offsetX - w / 2, y + p.offsetY - h / 2, w, h, h * 0.23);
      fill(c, style !== p && (!size || e.image) ? style.color : p.plateColor, p.plateOpacity);
    }
    text(c, p, label, x, y, Math.max(1, w - Math.min(16, w * 0.12)), !p.nameplate);
  }
  function collection(c, p, e) {
    const active = rows(p, e);
    if (!active.length) return;
    const getPosition = positions(p, active, e);
    const largestIcon = p.thresholds.reduce((largest, s) => Math.max(largest, s.size), p.size);
    const kick = 1 + cap((e.pk || 0) * p.kick / 100, 0, 4);
    for (let i = 0; i < active.length; i++) {
      const item = active[i];
      if (item.age < 0) continue;
      const k = p.appear ? 1 - (1 - cap(item.age / p.appear)) ** 3 : 1;
      if (!k) continue;
      const style = styleAt(p, item.value);
      c.save();
      try {
        c.globalAlpha *= k;
        if (p.layout === "bars") {
          bar(c, p, e, item, i, active.length, style, k, largestIcon);
          continue;
        }
        const size = p.icon === "none" ? 0 : style.size;
        const [x, y] = getPosition(i, item, size);
        const wave = Math.sin(tau * (e.m / p.period + random(item.rank, p.seed)));
        const move = p.motion === "float" ? p.amplitude * wave : p.motion === "bounce" ? -p.amplitude * Math.abs(wave) : 0;
        const tilt = p.motion === "swing" ? p.amplitude * wave : 0;
        const scale = kick * k * (p.motion === "pulse" ? cap(1 + p.amplitude * 0.01 * wave, 0.01, 5) : 1);
        c.translate(x, y + move);
        c.scale(scale, scale);
        if (size) {
          c.save();
          c.rotate(rad * (p.spin * e.m + tilt));
          icon(c, p, style, size, e);
          c.restore();
        }
        if (p.text) nameplate(c, p, e, item, size, style);
      } finally {
        c.restore();
      }
    }
  }
  function gradient(c, p, w, h, vertical) {
    if (p.color === p.endColor) return p.color;
    const dir = p.reverse ? -1 : 1;
    const g = vertical ? c.createLinearGradient(0, h / 2 * dir, 0, -h / 2 * dir) : c.createLinearGradient(-w / 2 * dir, 0, w / 2 * dir, 0);
    g.addColorStop(0, p.color);
    g.addColorStop(1, p.endColor);
    return g;
  }
  function slices(c, p, w, h, vertical, start, end) {
    const length = vertical ? h : w;
    const cell = length / p.segments, gap = Math.min(p.gap, cell * 0.95) / 2;
    c.beginPath();
    for (let i = 0; i < p.segments; i++) {
      const a = Math.max(cell * i + (i ? gap : 0), length * start);
      const b = Math.min(cell * (i + 1) - (i + 1 < p.segments ? gap : 0), length * end);
      if (b <= a) continue;
      if (vertical) c.rect(-w / 2, p.reverse ? a - h / 2 : h / 2 - b, w, b - a);
      else c.rect(p.reverse ? w / 2 - b : a - w / 2, -h / 2, b - a, h);
    }
  }
  function strip(c, p, image, w, h, fraction) {
    const picture = p.shape === "image";
    const custom = p.shape === "customShape";
    const vertical = p.shape === "vertical" || (picture || custom) && p.verticalFill;
    const source = picture && fitted(image, w, h, p.fit);
    if (picture && !source) return;
    if (source && p.fit === "contain") [w, h] = source;
    function shape() {
      if (!custom) return rounded(c, -w / 2, -h / 2, w, h, picture ? 0 : p.radius);
      c.beginPath();
      p.nodes.forEach(({ u, v }, i) => {
        const x = (u / 100 - 0.5) * w, y = (v / 100 - 0.5) * h;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.closePath();
    }
    c.save();
    shape();
    c.clip("evenodd");
    for (const active of [false, true]) {
      if (active ? fraction <= 0 : !p.trackOpacity || picture && fraction >= 1) continue;
      slices(c, p, w, h, vertical, active || !picture ? 0 : fraction, active ? fraction : 1);
      if (picture) {
        c.save();
        c.clip();
        if (!active) c.globalAlpha *= p.trackOpacity / 100;
        c.drawImage(image, -source[0] / 2, -source[1] / 2, ...source);
        c.restore();
      } else if (active) fill(c, gradient(c, p, w, h, vertical));
      else fill(c, p.trackColor, p.trackOpacity);
    }
    c.restore();
    if (!picture && p.outline) {
      shape();
      stroke(c, p);
    }
  }
  function ring(c, p, fraction) {
    const outer = p.diameter / 2;
    const thickness = Math.min(p.thickness, outer * 0.99);
    const inner = outer - thickness, center = (outer + inner) / 2;
    const total = p.sweep * rad, dir = p.reverse ? -1 : 1;
    const step = total / p.segments;
    const gap = p.segments === 1 ? 0 : Math.min(step * 0.95, p.gap / center) / 2;
    const start = p.startAngle * rad;
    const color = gradient(c, p, p.diameter, p.diameter, false);
    function segment(a, b) {
      const from = start + dir * a, to = start + dir * b;
      c.beginPath();
      c.arc(0, 0, outer, from, to, p.reverse);
      if (b - a >= tau - 1e-8) c.moveTo(inner * Math.cos(to), inner * Math.sin(to));
      c.arc(0, 0, inner, to, from, !p.reverse);
      c.closePath();
    }
    for (let i = 0; i < p.segments; i++) {
      const a = step * i + gap, b = step * (i + 1) - gap;
      segment(a, b);
      fill(c, p.trackColor, p.trackOpacity);
      if (fraction * total > a) {
        segment(a, Math.min(b, fraction * total));
        fill(c, color);
      }
      if (p.outline) {
        segment(a, b);
        stroke(c, p);
      }
    }
  }
  function gauge(c, p, e) {
    const row = reading(p, e.values), { w, h } = bounds("gauge", p);
    if (p.shape === "ring") ring(c, p, row.fraction);
    else strip(c, p, e.image, w, h, row.fraction);
    if (p.text) {
      const room = p.shape === "ring" ? Math.max(1, p.diameter - 2 * p.thickness) : w;
      text(c, p, format(p.text, p, e, row), 0, 0, room * 0.92, true);
    }
  }
  function draw(c, id, p, e) {
    c.save();
    try {
      c.translate(e.x + (p.relative ? e.box?.x || 0 : 0), e.y + (p.relative ? e.box?.y || 0 : 0));
      c.lineJoin = "round";
      if (p.text) font(c, p, e);
      if (id === "collection") collection(c, p, e);
      else gauge(c, p, e);
    } finally {
      c.restore();
    }
  }
  return { specs, draw, bounds, reading, rows };
});

;
// js/alert-brush.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(
    require("./alert-brush-scene"),
    require("./alert-brush-type"),
    require("./alert-brush-fx"),
    require("./alert-motif-data"),
    require("./alert-brush-data"),
    require("./alert-brush-ink")
  );
  else window.AlertBrush = factory(window.AlertBrushScene, window.AlertBrushType, window.AlertBrushFx, window.AlertMotifData, window.AlertBrushData, window.AlertBrushInk);
})(function(scene, type, fx, kits, data, ink) {
  "use strict";
  kits = kits || [];
  const scalar = [0, -8e3, 8e3, 0.01], sec = [0, 0, 300, 0.01], span = [0.4, 1e-3, 300, 0.01], power = [0, -50, 50, 1e-3];
  const curve = ["linear", "out", "quint", "smooth", "back", "in"];
  const slide = { span, curve, fromX: scalar, fromY: scalar, toX: scalar, toY: scalar };
  const panelPoints = [{ u: 240, v: 160 }, { u: 1680, v: 160 }, { u: 1500, v: 920 }, { u: 120, v: 920 }];
  const motions = new Map(kits.map((k) => [k.id, k]));
  const core = { specs: {
    motif: { params: {
      pattern: kits[0]?.id || "",
      slot: kits[0]?.slots[0] || "",
      shift: [0, -300, 300, 0.01],
      text: "",
      tint: false,
      color: "#ffffff",
      icon: ["actor", "custom"],
      family: "",
      size: [80, 8, 320],
      weight: [900, 100, 900, 100],
      outline: [4, 0, 30],
      stroke: "#211929",
      ink: ["allInk", "fills", "strokes", "images", "glyphs"],
      firstInk: [1, 1, 1e5],
      lastInk: [0, 0, 1e5],
      exitMode: ["inherit", "slice", "smear", "crt", "iris", "whipL", "whipR"],
      exitSpan: [0, 0, 30, 0.01]
    } },
    beat: { params: {
      track: [1, 1, 32],
      falloff: [12, 0, 160, 0.1],
      hits: { rows: { at: sec, power: [1, 0, 100, 0.01] }, max: 512 }
    } },
    camera: { group: true, params: {
      zoom: [1, 1e-3, 12, 1e-3],
      boost: power,
      drift: power,
      driftEnd: [5, 0, 300, 0.01],
      levels: [0, 0, 32],
      grow: power,
      jitter: [0, 0, 600, 0.1],
      kick: [0, 0, 600, 0.1],
      stepKick: [0, 0, 300, 0.1],
      swell: [0, 0, 600, 0.1],
      swellAt: sec,
      swellEnd: [1, 0, 300, 0.01],
      strength: [1, 0, 10, 0.01]
    } },
    travel: { group: true, params: { ...slide, move: true } },
    iris: { group: true, params: {
      radius: [360, 2, 5e3],
      span,
      curve,
      overshoot: [1.9, 0, 10, 0.1],
      swayX: scalar,
      swayY: scalar,
      rateX: power,
      rateY: power,
      border: [0, 0, 300],
      offset: scalar,
      edge: "#222222",
      band: [0, 0, 260],
      top: "#fff2a0",
      endColor: "#c87a00",
      ticks: [0, 0, 400],
      line: [3, 0, 40],
      tickColor: "#140a28",
      tickAlpha: [0.7, 0, 1, 0.01]
    } },
    panel: { group: true, params: {
      ...slide,
      vertices: { rows: { u: scalar, v: scalar }, min: 3, max: 32, defaults: panelPoints },
      border: [12, 0, 300],
      edge: "#111111",
      inner: [5, 0, 300],
      color: "#ffffff"
    } },
    rectangle: { params: {
      fill: "#1c1531",
      mode: ["solid", "gradient", "aperture"],
      endColor: "#ffffff",
      stop: [1, 0, 1, 0.01],
      alpha: [1, 0, 1, 0.01],
      fade: sec,
      relative: false
    } },
    transition: { params: { kind: ["smear", "slice", "crt"], span: [0.5, 0.01, 300, 0.01], tail: [0, 0, 300, 0.01] } }
  } };
  const sources = { core, scene, type, fx, ...data ? { data } : {}, ...ink ? { ink } : {} }, tools = /* @__PURE__ */ new Map();
  for (const [category, source] of Object.entries(sources)) {
    for (const [kind, spec] of Object.entries(source.specs)) {
      if (tools.has(kind)) throw new Error("Duplicate brush " + kind);
      tools.set(kind, { ...spec, category, draw: source.draw });
    }
  }
  function check(v) {
    if (!v) throw new TypeError("INVALID_DESIGN");
  }
  const object = (o) => o && typeof o === "object" && !Array.isArray(o);
  const number = (v, [init, lo, hi]) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : init;
  function fields(schema, raw = {}) {
    check(object(raw));
    const out = {};
    for (const [k, s] of Object.entries(schema)) {
      const v = raw[k];
      if (Array.isArray(s)) {
        if (typeof s[0] === "number") {
          const n = number(v, s);
          out[k] = s[3] == null || s[3] === 1 ? Math.round(n) : n;
        } else out[k] = s.includes(v) ? v : s[0];
      } else if (typeof s === "boolean") out[k] = v == null ? s : v === true;
      else if (typeof s === "string") {
        if (/^#[a-f\d]{6}$/i.test(s)) out[k] = typeof v === "string" && /^#[a-f\d]{6}$/i.test(v) ? v : s;
        else out[k] = typeof v === "string" ? v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").slice(0, 1e3) : s;
      } else {
        const list = v ?? s.defaults ?? [];
        check(Array.isArray(list) && list.length <= (s.max || 32) && list.length >= (s.min || 0));
        out[k] = list.map((row) => fields(s.rows, row));
      }
    }
    return out;
  }
  const languages = ["zh-TW", "en", "ja", "ko", "zh-CN", "es"];
  const captions = (params) => ["text", "prefix", "suffix"].filter((k) => Object.hasOwn(params, k));
  function read(raw, duration) {
    check(object(raw) && tools.has(raw.kind));
    const params = fields(tools.get(raw.kind).params, raw.params);
    if (raw.kind === "motif") check(motions.get(params.pattern)?.slots.includes(params.slot));
    const result = { kind: raw.kind, beat: Math.round(number(raw.beat, [0, 0, 32])), origin: number(raw.origin, [0, 0, duration]), params };
    if (raw.translations != null) {
      check(object(raw.translations));
      for (const tag of languages) {
        const v = raw.translations[tag];
        if (v == null) continue;
        check(object(v));
        for (const k of captions(params)) if (typeof v[k] === "string") {
          const map = result.translations ||= {};
          (map[tag] ||= {})[k] = fields({ [k]: "" }, v)[k];
        }
      }
    }
    return result;
  }
  function isGroup(l) {
    return l?.effect === "paint" && tools.get(l.brush?.kind)?.group === true;
  }
  function signals(layers, time) {
    const beats = /* @__PURE__ */ new Map();
    for (const layer of layers) {
      if (!layer.visible || layer.brush?.kind !== "beat" || time < layer.delay || layer.end > layer.delay && time >= layer.end) continue;
      const { params: p, origin } = layer.brush;
      const m = time - origin;
      const signal = beats.get(p.track) || { pk: 0, level: 0, last: -Infinity };
      beats.set(p.track, signal);
      for (const row of p.hits) if (m >= row.at) {
        signal.level++;
        signal.last = Math.max(signal.last, origin + row.at);
        signal.pk += row.power * Math.exp(-(m - row.at) * p.falloff);
      }
    }
    const empty = { pk: 0, level: 0, last: -Infinity };
    return (id) => beats.get(id) || empty;
  }
  return { tools, read, signals, isGroup, fields, languages, captions };
});

;
// js/alert-signals.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./alert-motion"), require("./alert-events"));
  else window.AlertSignals = factory(window.AlertMotion, window.AlertEvents);
})(function(M, Events) {
  "use strict";
  const fps = 30;
  const limit = (x, lo, hi, fallback = lo) => Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fallback;
  function check(v) {
    if (!v) throw new TypeError("INVALID_DESIGN");
  }
  function inputId(design, s) {
    return s.asset || s.source || design.tier + ":" + design.variant;
  }
  const sources = ["dial", "audio", "amount", ...Events.numeric];
  function fields(l) {
    return [...M.fields.keys()].filter((k) => Array.isArray(M.fields.get(k)) && (k === "groupScale" || k === "distance" || typeof M.get(l, k) === "number"));
  }
  const stageSources = ["amount", ...Events.numeric];
  const followModes = ["offset", "pin", "x", "y", "aim"];
  function relationships(out, raw, duration) {
    const f = raw.follow;
    if (f) {
      check(Number.isInteger(f.source) && f.source > 0 && f.source <= 99999 && followModes.includes(f.mode));
      out.follow = {
        source: f.source,
        mode: f.mode,
        lag: limit(f.lag, 0, M.limits.duration),
        weight: limit(f.weight, 0, 100, 100),
        dx: limit(f.dx, -8e3, 8e3, 0),
        dy: limit(f.dy, -8e3, 8e3, 0),
        rotate: f.rotate === true,
        scale: f.scale === true,
        opacity: f.opacity === true,
        hide: f.hide === true
      };
    }
    const s = raw.stages;
    if (s) {
      check(stageSources.includes(s.field) && Array.isArray(s.steps) && s.steps.length > 0 && s.steps.length <= 16);
      const steps = s.steps.map((row) => {
        check(Number.isFinite(row?.min) && Number.isFinite(row.from) && Number.isFinite(row.to));
        const to = limit(row.to, 0.01, duration);
        return {
          min: limit(row.min, -1e12, 1e12),
          from: limit(row.from, 0, to - 0.01),
          to,
          mode: ["loop", "hold", "pingpong"].includes(row.mode) ? row.mode : "hold"
        };
      }).sort((a, b) => a.min - b.min);
      check(!steps.some((r, i) => i > 0 && steps[i - 1].min === r.min));
      out.stages = { field: s.field, steps };
    }
    const fit = raw.fitRule;
    if (fit) {
      if (out.type === "text") {
        out.fitRule = {
          minSize: limit(fit.minSize, 1, 320, 12),
          lines: Math.round(limit(fit.lines, 1, 32, 2)),
          ellipsis: fit.ellipsis !== false
        };
      } else if (out.type === "image" || out.type === "video" || out.effect === "art") {
        out.fitRule = {
          mode: ["contain", "cover", "fill"].includes(fit.mode) ? fit.mode : "contain",
          x: limit(fit.x, 0, 100, 50),
          y: limit(fit.y, 0, 100, 50)
        };
      }
    }
  }
  function followable(l, source) {
    return !!source && l !== source && (source.inside || 0) === (l.inside || 0) && source.effect === "paint" === (l.effect === "paint");
  }
  function validateLinks(layers) {
    if (!layers.some((l) => l.follow)) return;
    const byId = new Map(layers.filter((l) => l.uid).map((l) => [l.uid, l]));
    for (const l of layers) if (l.follow) {
      const source = byId.get(l.follow.source);
      check(l !== source);
      if (!followable(l, source)) delete l.follow;
    }
    for (const l of layers) {
      let current = l, depth2 = 0;
      while (current.follow) {
        check(++depth2 <= 16);
        current = byId.get(current.follow.source);
      }
    }
  }
  function numeric(values, key) {
    return key === "amount" ? parseFloat(String(values.amount).replace(/,/g, "").replace(/^[^0-9.]*/, "")) : +values[key];
  }
  function stageTime(l, time, ctx) {
    const value = numeric(ctx.values, l.stages.field);
    if (!Number.isFinite(value)) return time;
    const row = l.stages.steps.findLast((r) => value >= r.min);
    if (!row) return time;
    const span = row.to - row.from, elapsed = Math.max(0, time - l.delay);
    let local = elapsed;
    if (row.mode === "loop") local = elapsed % span;
    if (row.mode === "pingpong") local = span - Math.abs(elapsed % (span * 2) - span);
    return Math.min((l.end > l.delay ? l.end : ctx.design.duration) - 1e-3, l.delay + Math.min(row.to - 1e-3, row.from + local));
  }
  function follow(pos, l, t, duration, cues, poseAt, depth2) {
    const ctx = cues.context, f = l.follow;
    if (!ctx || depth2 >= 16) return pos;
    ctx.byId ??= new Map(ctx.design.layers.filter((x2) => x2.uid).map((x2) => [x2.uid, x2]));
    const source = ctx.byId.get(f.source);
    if (!source) return pos;
    const end = source.end > source.delay ? source.end : duration;
    const at = f.hide ? t - f.lag : limit(t - f.lag, source.delay, end - 1e-3);
    const parent = poseAt(source, at, duration, cues, depth2 + 1);
    if (!parent) return f.hide ? null : pos;
    const k = f.weight / 100, x = parent.x + f.dx, y = parent.y + f.dy;
    if (f.mode === "aim") {
      const angle = Math.atan2(y - pos.y, x - pos.x) * 180 / Math.PI;
      pos.angle += k * angle;
    } else {
      const pin = f.mode === "pin";
      if (f.mode !== "y") pos.x += k * (x - (pin ? l.x : source.x));
      if (f.mode !== "x") pos.y += k * (y - (pin ? l.y : source.y));
      if (f.rotate) pos.angle += k * parent.angle;
    }
    if (f.scale) pos.scale *= 1 + k * (parent.scale - 1);
    if (f.opacity) pos.alpha *= 1 + k * (parent.alpha - 1);
    return pos;
  }
  function normalizeLayer(out, raw, duration = M.limits.duration) {
    relationships(out, raw, duration);
    if (raw.distance != null || raw.tracks?.distance) out.distance = limit(raw.distance, -100, 100, 0);
    if (!raw.drivers) return;
    check(Array.isArray(raw.drivers) && raw.drivers.length <= 16);
    const seen = /* @__PURE__ */ new Set();
    const list = [];
    for (const d of raw.drivers) {
      check(d && sources.includes(d.source) && Array.isArray(M.fields.get(d.target)) && !seen.has(d.target));
      const range = M.fields.get(d.target);
      if (d.target === "groupScale") out.groupScale = limit(out.groupScale, ...range, 100);
      if (d.target === "distance") out.distance ??= 0;
      if (typeof M.get(out, d.target) !== "number") continue;
      seen.add(d.target);
      list.push({
        target: d.target,
        source: d.source,
        index: Math.floor(limit(d.index, 0, d.source === "audio" ? M.limits.audio - 1 : 7, 0)),
        min: limit(d.min, ...range, 0),
        max: limit(d.max, ...range, 100),
        full: limit(d.full, 0.01, 1e9, 100)
      });
    }
    if (list.length) out.drivers = list;
  }
  function normalize(out, raw) {
    if (raw.dials != null) {
      check(Array.isArray(raw.dials) && raw.dials.length <= 8);
      out.dials = raw.dials.map((d) => ({ name: typeof d?.name === "string" ? d.name.slice(0, 36) : "", value: limit(d?.value, 0, 100, 50) }));
    }
    if (raw.lens) out.lens = { focus: limit(raw.lens.focus, -100, 100, 0), blur: limit(raw.lens.blur, 0, 30, 0) };
    const clips = [out.sound, ...out.audio || []], original = [raw.sound, ...raw.audio || []];
    clips.forEach((clip, i) => {
      const wave = original[i]?.wave;
      if (!wave || wave.id !== inputId(out, clip)) return;
      check(Array.isArray(wave.data) && wave.data.length <= fps * M.limits.duration && wave.data.length > 0);
      check(Number.isFinite(wave.seconds) && wave.seconds > 0 && wave.seconds <= M.limits.duration);
      check(wave.data.length === Math.ceil(fps * wave.seconds));
      clip.wave = { id: wave.id, seconds: wave.seconds, data: wave.data.map((v) => Math.round(limit(v, 0, 255))) };
    });
  }
  function envelope(buffer) {
    const seconds = Math.min(M.limits.duration, buffer.duration);
    const data = new Array(Math.ceil(seconds * fps)).fill(0);
    let peak = 1e-5;
    for (let j = 0; j < buffer.numberOfChannels; j++) {
      const samples = buffer.getChannelData(j), stride = buffer.sampleRate / fps;
      for (let i = 0; i < data.length; i++) {
        let mean = 0;
        const end = Math.min(samples.length, Math.ceil((i + 1) * stride));
        for (let n = Math.ceil(i * stride); n < end; n++) mean += samples[n] * samples[n];
        data[i] = Math.max(data[i], Math.sqrt(mean / stride));
        peak = Math.max(peak, data[i]);
      }
    }
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      previous = Math.max(previous * 0.68, data[i] / peak);
      data[i] = Math.round(255 * previous);
    }
    return { seconds, data };
  }
  function signal(d, ctx, t, ease) {
    const { design, values } = ctx;
    if (d.source === "dial") return (design.dials?.[d.index]?.value ?? 50) / 100;
    if (d.source !== "audio") {
      const value = d.source === "amount" ? parseFloat(String(values.amount).replace(/,/g, "").replace(/^[^0-9.]*/, "")) : values[d.source];
      return limit(+value / d.full, 0, 1);
    }
    const s = d.index ? design.audio?.[d.index - 1] : design.sound;
    if (!s?.wave || s.wave.id !== inputId(design, s)) return null;
    const { seconds, data } = s.wave;
    const rate = !s.asset && !s.source ? limit((ctx.original || design.duration) / design.duration, 0.25, 4) : 1;
    const local = (t - s.delay) * rate + (s.offset || 0);
    if (local < 0 || !s.loop && local >= seconds) return 0;
    const position = local % seconds * fps, i = Math.floor(position);
    const a = data[i] || 0, b = data[i + 1] ?? a;
    const remain = s.loop ? design.duration - t : Math.min(design.duration - t, (seconds - local) / rate);
    return (a + (b - a) * (position - i)) / 255 * M.gainAt(s, t, remain, ease);
  }
  function driven(l, t, ctx, ease) {
    let out = l;
    for (const d of l.drivers) {
      const input = signal(d, ctx, t, ease);
      if (input == null || !Array.isArray(M.fields.get(d.target))) continue;
      if (out === l) out = { ...l };
      const parts = d.target.split("."), key = parts.pop();
      let dest = out, source = l;
      for (const k of parts) {
        if (!source?.[k]) {
          dest = null;
          break;
        }
        if (dest[k] === source[k]) dest[k] = Array.isArray(source[k]) ? source[k].slice() : { ...source[k] };
        source = source[k];
        dest = dest[k];
      }
      if (!dest) continue;
      const value = d.min + (d.max - d.min) * input;
      dest[key] = key === "count" ? Math.round(value) : value;
    }
    return out;
  }
  function depth(p, l, t, ctx, frameAt) {
    const z = l.distance || 0, lens = ctx.design.lens;
    if (lens?.blur) p.defocus = Math.min(36, Math.abs(z - lens.focus) * lens.blur / 100);
    if (!z) return p;
    if (ctx.at !== t) {
      ctx.at = t;
      ctx.frame = frameAt(ctx.design.camera || {}, t);
    }
    const f = ctx.frame;
    if (!f) return p;
    const zoom = f.zoom / 100, parallax = Math.pow(2, z / 100) - 1;
    const relative = limit(1 + parallax * (1 - 1 / zoom), 0.05, 8, 1);
    const x = parallax * f.dx / zoom, y = parallax * f.dy / zoom, a = -f.turn * Math.PI / 180;
    const cx = l.inside && !l.brush ? l.w / 2 : 960, cy = l.inside && !l.brush ? l.h / 2 : 540;
    p.x = cx + (p.x - cx) * relative + x * Math.cos(a) - y * Math.sin(a);
    p.y = cy + (p.y - cy) * relative + x * Math.sin(a) + y * Math.cos(a);
    p.scale *= relative;
    return p;
  }
  return {
    sources,
    fields,
    normalizeLayer,
    normalize,
    driven,
    depth,
    inputId,
    envelope,
    signal,
    fps,
    stageSources,
    followModes,
    validateLinks,
    followable,
    stageTime,
    follow
  };
});

;
// js/alert-dynamics.js
(function(root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.AlertDynamics = factory();
})(typeof window !== "undefined" ? window : globalThis, function() {
  "use strict";
  const ranges = { strength: [0, 100, 28, 1], speed: [-12, 12, 0.8, 0.05], cycles: [0.1, 10, 1.4, 0.1], phase: [-360, 360, 0, 1] };
  const modes = ["wave", "bend", "jelly"];
  function normalize(out, raw) {
    if (raw.warp == null || !(raw.type === "image" || raw.type === "effect" && raw.effect === "art")) return;
    const v = raw.warp;
    if (!v || typeof v !== "object" || Array.isArray(v) || !modes.includes(v.mode)) throw new TypeError("INVALID_DESIGN");
    const warp = { mode: v.mode, axis: v.axis === "x" ? "x" : "y" };
    for (const [key2, [lo, hi, def]] of Object.entries(ranges)) {
      warp[key2] = Number.isFinite(v[key2]) ? Math.max(lo, Math.min(hi, v[key2])) : def;
    }
    out.warp = warp;
  }
  const key = (k) => "alertDesign.dynamics." + k;
  const tau = 2 * Math.PI;
  function controls(api) {
    const { l, combo, num, pane, t, changed } = api;
    const select = (obj, prop, values) => combo(obj, prop, values, values.map((k) => t(key(k))), key(prop));
    const choice = select({ warp: l.warp?.mode || "off" }, "warp", ["off", ...modes]);
    choice.onchange = () => {
      if (choice.value === "off") delete l.warp;
      else normalize(l, { ...l, warp: { ...l.warp, mode: choice.value } });
      changed(true);
    };
    if (!l.warp) return;
    select(l.warp, "axis", ["y", "x"]);
    for (const [name, [lo, hi, , step]] of Object.entries(ranges)) {
      num(l.warp, name, lo, hi, step, pane, t(key(name)));
    }
  }
  const emitters = {
    snow: {
      mode: "continuous",
      life: 4,
      originX: 50,
      originY: 0,
      spreadX: 100,
      spreadY: 0,
      direction: 90,
      cone: 28,
      velocity: 180,
      gravity: 55,
      wind: 26,
      spin: 60,
      vary: 36
    },
    fountain: {
      mode: "continuous",
      life: 1.6,
      originX: 50,
      originY: 92,
      spreadX: 6,
      spreadY: 0,
      direction: -90,
      cone: 54,
      velocity: 1050,
      gravity: 1020,
      wind: 0,
      spin: 160,
      vary: 24
    },
    burst: {
      mode: "burst",
      interval: 1.6,
      life: 1.5,
      originX: 50,
      originY: 50,
      spreadX: 0,
      spreadY: 0,
      direction: 0,
      cone: 360,
      velocity: 560,
      gravity: 0,
      wind: 0,
      spin: 180,
      vary: 44
    }
  };
  const watchers = /* @__PURE__ */ new WeakMap();
  function particles(api) {
    const { l, pane, t, text, combo, button, upload, accept, playhead, changed, status } = api;
    const p = l.particles;
    const live = (name) => window.AlertStudio.binding(l, p, name, playhead, status);
    const choices = ["", ...Object.keys(emitters)];
    const menu = combo({ emitter: "" }, "emitter", choices, choices.map((k) => t(key(k || "preset"))), key("emitter"));
    menu.onchange = () => {
      if (!menu.value) return;
      const preset = Object.entries(emitters[menu.value]);
      const name = menu.selectedOptions[0].textContent;
      for (const [k, v] of preset) live(k)[k] = v;
      changed(true);
      if (preset.every(([k, v]) => live(k)[k] === v)) status(t(key("applied"), { name }));
    };
    const canvas = text(pane, "canvas", "", "ad-emitter");
    canvas.id = "ad-emitter";
    canvas.width = 640;
    canvas.height = 360;
    canvas.setAttribute("aria-label", t(key("emitter")));
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    const color = getComputedStyle(canvas);
    const ink = (n) => color.getPropertyValue("--" + n).trim();
    const s = Math.min(268 / l.w, 128 / l.h), w = l.w * s, h = l.h * s, left = 160 - w / 2, top = 90 - h / 2;
    let x, y, dx, dy;
    function draw() {
      const value = (k) => live(k)[k];
      x = left + value("originX") * w / 100;
      y = top + value("originY") * h / 100;
      const theta = value("direction") * tau / 360;
      dx = Math.cos(theta) * 24;
      dy = Math.sin(theta) * 24;
      ctx.clearRect(0, 0, 320, 180);
      ctx.save();
      ctx.fillStyle = ink("bg-inset");
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = ink("border-strong");
      ctx.strokeRect(left, top, w, h);
      ctx.beginPath();
      ctx.rect(left, top, w, h);
      ctx.clip();
      const sx = value("spreadX") * w / 100, sy = value("spreadY") * h / 100;
      ctx.fillStyle = ink("accent-soft");
      ctx.fillRect(x - sx / 2, y - sy / 2, Math.max(sx, 2), Math.max(sy, 2));
      const spread = value("cone") * tau / 720;
      const life = value("life"), velocity = value("velocity"), wind = value("wind"), gravity = value("gravity");
      for (const a of spread ? [theta - spread, theta + spread, theta] : [theta]) {
        ctx.strokeStyle = ink(a === theta ? "accent" : "text-faint");
        ctx.setLineDash(a === theta ? [] : [3, 4]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let i = 1; i <= 48; i++) {
          const age = i * life / 48;
          ctx.lineTo(x + s * age * (Math.cos(a) * velocity + wind * age / 2), y + s * age * (Math.sin(a) * velocity + gravity * age / 2));
        }
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(theta);
      ctx.fillStyle = ink("accent");
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, tau);
      ctx.fill();
      ctx.fillRect(0, -1, 19, 2);
      ctx.beginPath();
      ctx.moveTo(25, 0);
      ctx.lineTo(15, 6);
      ctx.lineTo(15, -6);
      ctx.fill();
      ctx.restore();
    }
    const relative = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * 320 / r.width, (e.clientY - r.top) * 180 / r.height];
    };
    let grab;
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || grab) return;
      const [a, b] = relative(e);
      const aim = Math.hypot(a - x - dx * 0.85, b - y - dy * 0.85) < 12;
      grab = { id: e.pointerId, aim };
      canvas.setPointerCapture(e.pointerId);
      if (!aim && Math.hypot(a - x, b - y) > 7) canvas.onpointermove(e);
    };
    canvas.onpointermove = (e) => {
      if (grab?.id !== e.pointerId) return;
      const [a, b] = relative(e);
      const write = (name, value) => {
        const field = live(name);
        field[name] = Math.round(value * 10) / 10;
        const input = pane.querySelector("#ad-prop-" + name);
        if (input) {
          input.value = field[name];
          const slider = input.parentNode.querySelector("input[type=range]");
          if (slider) slider.value = field[name];
        }
      };
      if (grab.aim) write("direction", Math.atan2(b - y, a - x) * 360 / tau);
      else {
        write("originX", Math.max(0, Math.min(100, (a - left) * 100 / w)));
        write("originY", Math.max(0, Math.min(100, (b - top) * 100 / h)));
      }
      draw();
      changed();
    };
    canvas.onlostpointercapture = () => {
      grab = null;
    };
    if (!watchers.has(pane)) pane.addEventListener("input", () => {
      const active = watchers.get(pane);
      if (active?.canvas.isConnected) active.draw();
      else watchers.set(pane, null);
    });
    watchers.set(pane, { canvas, draw });
    draw();
    text(pane, "p", t(key("hint")), "ad-note");
    if (p.kind !== "image") button(pane, key("upload"), () => upload(accept, (file) => {
      l.icon = "custom";
      l.asset = file.asset;
      p.kind = "image";
      changed(true);
    })).id = "ad-emitter-image";
  }
  function surface(el, source, l, sticker) {
    const node = el.ownerDocument.createElement("canvas");
    const ctx = node.getContext("2d");
    node.width = node.height = 1;
    node.style.position = "absolute";
    source.replaceWith(node);
    function draw(pos, resolution = 1) {
      if (!pos) {
        if (node.width !== 1 || node.height !== 1) node.width = node.height = 1;
        return;
      }
      const style = pos.style || l, p = style.warp;
      const sw = sticker ? source.width : source.naturalWidth;
      const sh = sticker ? source.height : source.naturalHeight;
      if (!sw || !sh) return;
      const vertical = p.axis === "y";
      const extra = sticker ? 1 + style.glow : 0;
      const fit = Math.min(l.w / sw, l.h / sh);
      const w = sticker ? l.w + extra * 2 : l.lock ? sw * fit : l.w;
      const h = sticker ? l.h + extra * 2 : l.lock ? sh * fit : l.h;
      const cross = vertical ? l.w : l.h;
      const padding = Math.ceil(cross * 0.25) + 1;
      const width = w + (vertical ? padding * 2 : 0), height = h + (vertical ? 0 : padding * 2);
      const scale = Math.min(1, resolution, Math.sqrt(14e5 / (width * height)), 4096 / Math.max(width, height));
      const W = Math.max(1, Math.round(width * scale)), H = Math.max(1, Math.round(height * scale));
      if (node.width !== W || node.height !== H) {
        node.width = W;
        node.height = H;
      } else ctx.clearRect(0, 0, W, H);
      Object.assign(node.style, { left: (l.w - width) / 2 + "px", top: (l.h - height) / 2 + "px", width: width + "px", height: height + "px" });
      if (sticker) node.style.filter = source.style.filter;
      const depth = p.strength * 0.01;
      const clock = tau * (p.phase / 360 + p.speed * pos.elapsed);
      const extent = vertical ? H : W;
      const center = (vertical ? W : H) / 2;
      const unit = 2 * center / (vertical ? width : height);
      const span = vertical ? h / l.h : w / l.w;
      const size = (vertical ? w : h) * unit;
      const shear = depth && p.mode !== "jelly";
      const count = !depth ? 1 : shear ? Math.min(extent, Math.ceil(32 + 24 * p.cycles)) : Math.min(extent, 448);
      const amplitude = cross * unit * depth;
      const offset = (u) => p.mode === "bend" ? 0.24 * amplitude * Math.min(1, Math.max(0, 0.5 - u)) ** 2 * Math.sin(clock + Math.PI * u * p.cycles * 0.4) : 0.18 * amplitude * Math.sin(clock + tau * p.cycles * u);
      let prev = shear ? offset(-span / 2) : 0;
      for (let i = 0; i < count; i++) {
        const a = Math.round(i * extent / count), b = Math.round((i + 1) * extent / count);
        let stretch = 1;
        if (shear) {
          const next = offset((b / extent - 0.5) * span);
          const slope = (next - prev) / (b - a), start = prev - slope * a;
          if (vertical) ctx.setTransform(1, 0, slope, 1, start, 0);
          else ctx.setTransform(1, slope, 0, 1, 0, start);
          prev = next;
        } else if (depth) {
          const u = ((a + b) * 0.5 / extent - 0.5) * span;
          stretch += 0.3 * depth * Math.sin(clock + tau * p.cycles * u);
        }
        const edge = center - size * stretch * 0.5;
        if (vertical) ctx.drawImage(source, 0, sh * a / H, sw, sh * (b - a) / H, edge, a, size * stretch, b - a);
        else ctx.drawImage(source, sw * a / W, 0, sw * (b - a) / W, sh, a, edge, b - a, size * stretch);
      }
      if (shear) ctx.resetTransform();
    }
    return draw;
  }
  function attach(el, l) {
    const source = el.querySelector("img");
    if (!source?.naturalWidth || !l.warp) return;
    const border = l.effect === "art" && el.querySelector("canvas:not(.ad-plate-sheet)");
    const outline = border && surface(el, border, l, true);
    const image = surface(el, source, l, false);
    return { draw(pos, resolution) {
      if (outline) outline(pos, resolution);
      image(pos, resolution);
    } };
  }
  return { normalize, controls, particles, attach };
});

;
// js/alert-mask.js
(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertMask = factory();
})(function() {
  "use strict";
  const kinds = ["rect", "ellipse", "poly"];
  const curves = ["linear", "smooth", "in", "out", "inOut", "hold", "back", "bounce", "bezier"];
  const cap = (v, low = 0, high = 100) => Math.max(low, Math.min(high, v));
  const round = (n) => +n.toFixed(2);
  const object = (v) => v && typeof v === "object" && !Array.isArray(v);
  function valid(ok) {
    if (!ok) throw new TypeError("INVALID_DESIGN");
  }
  function normalize(v, duration = 300) {
    valid(object(v) && kinds.includes(v.shape));
    function geometry(q) {
      valid(object(q) && Array.isArray(q.points));
      valid(v.shape === "poly" ? q.points.length >= 3 && q.points.length <= 20 : q.points.length === 2);
      const points = q.points.map((p) => {
        valid(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
        return p.map((n) => cap(n));
      });
      return { points, feather: Number.isFinite(q.feather) ? cap(q.feather, 0, 50) : 0 };
    }
    const base = geometry(v);
    valid(v.frames == null || Array.isArray(v.frames) && v.frames.length <= 500);
    const keys = /* @__PURE__ */ new Map();
    for (const f of v.frames || []) {
      const data = geometry(f);
      valid(Number.isFinite(f.at) && data.points.length === base.points.length);
      const at = round(cap(f.at, 0, duration));
      const curve = curves.includes(f.curve) ? f.curve : "linear";
      if (curve === "bezier") {
        valid(Array.isArray(f.handles) && f.handles.length === 4 && f.handles.every(Number.isFinite));
        data.handles = f.handles.map((x, i) => i % 2 ? cap(x, -2, 3) : cap(x, 0, 1));
      }
      keys.set(at, { ...data, at, curve });
    }
    return { ...base, shape: v.shape, invert: v.invert === true, frames: [...keys.values()].sort((a, b) => a.at - b.at) };
  }
  function sample(mask, t, ease) {
    const list = mask.frames;
    if (!list.length) return mask;
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const i = lo + hi >> 1;
      if (list[i].at > t) hi = i;
      else lo = i + 1;
    }
    const a = list[Math.max(0, lo - 1)], b = list[lo];
    if (!b || a === b || a.at === t || a.curve === "hold") return a;
    const u = ease(a.curve, (t - a.at) / (b.at - a.at), a.handles);
    const mix = (x, y) => cap(x + (y - x) * u);
    return {
      points: a.points.map(([x, y], i) => [mix(x, b.points[i][0]), mix(y, b.points[i][1])]),
      feather: cap(mix(a.feather, b.feather), 0, 50)
    };
  }
  function extent(pts) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  function vertices(pts, shape) {
    if (shape === "poly") return pts;
    const [[a, b], [c, d]] = pts;
    return [[a, b], [c, b], [c, d], [a, d]];
  }
  function polygon(pts, shape) {
    if (shape !== "ellipse") return vertices(pts, shape);
    const { x, y, w, h } = extent(pts);
    return Array.from({ length: 12 }, (_, i) => {
      const a = i * Math.PI / 6;
      return [round(x + w / 2 * (1 + Math.cos(a))), round(y + h / 2 * (1 + Math.sin(a)))];
    });
  }
  function path(shape, pts, unit = 1) {
    const scaled = pts.map(([x2, y2]) => [x2 * unit, y2 * unit]);
    if (shape !== "ellipse") return "M" + vertices(scaled, shape).join("L") + "Z";
    const { x, y, w, h } = extent(scaled);
    const arc = "A" + w / 2 + " " + h / 2 + " 0 1 0 ";
    return "M" + x + " " + (y + h / 2) + arc + (x + w) + " " + (y + h / 2) + arc + x + " " + (y + h / 2) + "Z";
  }
  const svgNS = "http://www.w3.org/2000/svg";
  function svg(parent, name, attrs) {
    const el = document.createElementNS(svgNS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  }
  const resources = /* @__PURE__ */ new WeakMap();
  let serial = 0;
  function resource(el) {
    const root = el.closest("#design-stage") || el.parentNode;
    const id = "ad-cut-" + ++serial;
    const node = svg(root, "svg", { width: 0, height: 0, "aria-hidden": true });
    node.style.position = "absolute";
    const defs = svg(node, "defs", {});
    const clip = svg(defs, "mask", {
      id,
      maskUnits: "objectBoundingBox",
      maskContentUnits: "objectBoundingBox",
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      "mask-type": "alpha"
    });
    const line = svg(clip, "path", { fill: "white", "fill-rule": "evenodd" });
    const blur = svg(defs, "filter", {
      id: id + "-blur",
      filterUnits: "userSpaceOnUse",
      x: -1,
      y: -1,
      width: 3,
      height: 3
    });
    const soft = svg(blur, "feGaussianBlur", { stdDeviation: 0 });
    const result = { node, id, line, soft };
    resources.set(el, result);
    return result;
  }
  function apply(el, mask, t) {
    const r = resources.get(el) || resource(el);
    const value = sample(mask, t, window.AlertDesign.ease);
    if (r.value !== value) {
      r.value = value;
      const outer = mask.invert ? "M-1 -1H2V2H-1Z" : "";
      r.line.setAttribute("d", outer + path(mask.shape, value.points, 0.01));
      if (value.feather) {
        r.soft.setAttribute("stdDeviation", value.feather / 200);
        r.line.setAttribute("filter", "url(#" + r.id + "-blur)");
      } else r.line.removeAttribute("filter");
    }
    const current = el.style.maskImage;
    if (current === r.applied) return;
    const prior = current && current !== "none";
    const composite = el.style.maskComposite;
    el.style.maskImage = 'url("#' + r.id + '")' + (prior ? ", " + current : "");
    el.style.maskComposite = prior ? "intersect, " + (composite || "add") : "add";
    r.applied = el.style.maskImage;
  }
  function paint(ctx, mask, t, box) {
    const { points, feather } = sample(mask, t, window.AlertDesign.ease);
    const { x, y, w, h, matrix } = box;
    if (!(w > 0 && h > 0)) return;
    ctx.save();
    try {
      ctx.setTransform(matrix);
      ctx.translate(x - w / 2, y - h / 2);
      ctx.scale(w / 100, h / 100);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = mask.invert ? "destination-out" : "destination-in";
      const px = Math.min(w, h) * Math.hypot(matrix.a, matrix.b) * feather / 200;
      ctx.filter = px ? "blur(" + Math.min(px, 180) + "px)" : "none";
      ctx.fillStyle = "#fff";
      ctx.fill(new Path2D(path(mask.shape, points)), "evenodd");
    } finally {
      ctx.restore();
    }
  }
  const expanded = /* @__PURE__ */ new WeakSet(), selectedPoint = /* @__PURE__ */ new WeakMap();
  const key = (id) => "alertDesign.mask." + id;
  function clear() {
    document.getElementById("ad-mask-outline")?.remove();
  }
  function controls(api) {
    const { l, design, pane, playhead, t, text, input, button, options, seek, changed, scrub } = api;
    if (["beat", "transition"].includes(l.brush?.kind)) return;
    const D = window.AlertDesign, mask = l.mask;
    const word = (id) => t(key(id));
    const group = text(pane, "details", "", "ad-cut");
    text(group, "summary", word("title") + (mask ? " · " + word(mask.shape) : ""));
    group.open = expanded.has(l);
    const row = () => text(group, "div", "", "ad-row");
    const line = row();
    const shapes = text(line, "select", "", "input");
    shapes.id = "ad-mask-kind";
    shapes.setAttribute("aria-label", word("shape"));
    options(shapes, ["none", ...kinds].map((id) => [id, word(id)]), mask?.shape || "none");
    const initial = [[10, 10], [90, 90]];
    shapes.onchange = () => {
      expanded.add(l);
      const shape = shapes.value;
      if (shape === "none") delete l.mask;
      else if (!mask) {
        l.mask = normalize({ shape, points: shape === "poly" ? vertices(initial, "rect") : initial }, design.duration);
      } else {
        for (const f of [mask, ...mask.frames]) {
          if (shape === "poly") f.points = polygon(f.points, mask.shape);
          else if (mask.shape === "poly") {
            const { x, y, w, h } = extent(f.points);
            f.points = [[x, y], [x + w, y + h]];
          }
        }
        mask.shape = shape;
        selectedPoint.delete(l);
      }
      changed(true);
    };
    if (!mask) return;
    const at = round(playhead);
    const frames = mask.frames;
    const current = frames.find((f) => f.at === at);
    let value = sample(mask, at, D.ease);
    const count = () => vertices(value.points, mask.shape).length;
    let index = Math.min(selectedPoint.get(l) || 0, count() - 1);
    const invert = text(line, "label", "", "ad-cut-invert");
    const reverse = input(invert, "checkbox", "", word("invert"));
    reverse.id = "ad-mask-invert";
    reverse.checked = mask.invert;
    text(invert, "span", word("invert"));
    reverse.onchange = () => {
      mask.invert = reverse.checked;
      changed();
    };
    const blur = row();
    text(blur, "span", word("feather"));
    const range = input(blur, "range", value.feather, word("feather"));
    const strength = input(blur, "number", value.feather, word("feather"));
    strength.id = "ad-mask-feather";
    scrub(strength);
    function makeKey() {
      if (frames.length >= D.maxFrames) {
        api.status(t("alertDesign.studio.limit"), true);
        return false;
      }
      const original = frames.filter((k) => k.at < at).at(-1);
      const f = {
        at,
        points: value.points.map((p) => p.slice()),
        feather: value.feather,
        curve: original?.curve || "linear",
        ...original?.handles ? { handles: original.handles.slice() } : {}
      };
      if (!frames.length && at > 0) frames.push({ ...f, at: 0, points: f.points.map((p) => p.slice()) });
      frames.push(f);
      frames.sort((a, b) => a.at - b.at);
      value = f;
      return true;
    }
    function editing() {
      if (!frames.length || value.at === at) return true;
      return makeKey();
    }
    function commit() {
      if (!current && frames.length && value.at === at) changed(true);
    }
    for (const field of [range, strength]) {
      Object.assign(field, { min: 0, max: 50, step: 0.1 });
      field.oninput = () => {
        if (field.value === "" || !editing()) return;
        value.feather = cap(+field.value, 0, 50);
        (field === range ? strength : range).value = value.feather;
        changed();
      };
      field.onchange = () => {
        field.value = value.feather;
        commit();
      };
    }
    const verticesRow = row();
    const picker = text(verticesRow, "select", "", "input");
    picker.id = "ad-mask-point";
    picker.setAttribute("aria-label", word("point"));
    options(picker, Array.from({ length: count() }, (_, i) => [i, word("point") + " " + (i + 1)]), index);
    picker.onchange = () => select(+picker.value);
    if (mask.shape === "poly") {
      button(verticesRow, key("insert"), () => {
        for (const f of [mask, ...frames]) {
          const a = f.points[index], b = f.points[(index + 1) % f.points.length];
          f.points.splice(index + 1, 0, a.map((n, j) => round((n + b[j]) / 2)));
        }
        selectedPoint.set(l, index + 1);
        changed(true);
      }).disabled = count() >= 20;
      button(verticesRow, key("remove"), () => {
        for (const f of [mask, ...frames]) f.points.splice(index, 1);
        changed(true);
      }).disabled = count() <= 3;
    }
    const coords = text(group, "div", "", "ad-matrix");
    const numbers = ["X", "Y"].map((axis, i) => {
      const item = text(coords, "label", "", "ad-row ad-number");
      text(item, "span", axis + " %");
      const f = input(item, "number", 0, axis);
      Object.assign(f, { id: "ad-mask-" + axis.toLowerCase(), min: 0, max: 100, step: 0.1 });
      scrub(f);
      f.oninput = () => {
        if (f.value === "" || !editing()) return;
        write(index, i, +f.value);
        refresh(false);
        changed();
      };
      f.onchange = () => {
        refresh();
        commit();
      };
      return f;
    });
    function write(vertex, axis, n) {
      const j = mask.shape === "poly" ? vertex : (axis ? [0, 0, 1, 1] : [0, 1, 1, 0])[vertex];
      value.points[j][axis] = round(cap(n));
    }
    const timing = row();
    const time = input(timing, "number", at, word("time"));
    Object.assign(time, { id: "ad-mask-time", min: 0, max: design.duration, step: 0.01 });
    time.onchange = () => {
      if (time.value !== "") seek(+time.value);
    };
    const toggle = button(timing, key(current ? "delete" : "add"), () => {
      if (current) {
        frames.splice(frames.indexOf(current), 1);
        if (!frames.length) {
          mask.points = current.points;
          mask.feather = current.feather;
        }
      } else if (!makeKey()) return;
      changed(true);
    });
    toggle.id = "ad-mask-key";
    toggle.disabled = !current && frames.length >= D.maxFrames;
    if (frames.length) {
      const strip = text(group, "div", "", "ad-vars ad-key-list");
      for (const f of frames) {
        const b = text(strip, "button", f.at.toFixed(2), "btn btn-sm btn-ghost");
        b.type = "button";
        b.classList.toggle("ad-key-current", current === f);
        b.onclick = () => seek(f.at);
      }
      shapes.title = word("warning");
      if (current && current !== frames.at(-1)) {
        api.curve(current, "curve", "curve", frames);
        while (group.nextElementSibling) group.appendChild(group.nextElementSibling);
      }
    }
    text(group, "p", word("hint"), "ad-note");
    let outline, diagram, trace, knots = [];
    function select(i) {
      index = i;
      selectedPoint.set(l, index);
      picker.value = index;
      refresh();
    }
    function refresh(sync = true) {
      const pts = vertices(value.points, mask.shape);
      if (sync) numbers.forEach((n, i) => n.value = round(pts[index][i]));
      if (!outline?.isConnected) return;
      trace.setAttribute("d", path(mask.shape, value.points));
      const { x, y, w, h } = extent(pts);
      [...pts, [x + w / 2, y + h / 2]].forEach(([x2, y2], i) => {
        const node = knots[i];
        node.style.left = x2 + "%";
        node.style.top = y2 + "%";
        node.classList.toggle("current", i === index);
      });
    }
    function attach() {
      clear();
      if (!group.open || !group.isConnected) return;
      const selection = document.getElementById("ad-selection");
      if (!selection) return;
      outline = text(selection, "div", "", "ad-cut-outline");
      outline.id = "ad-mask-outline";
      outline.style.transform = "scale(" + (l.flipX ? -1 : 1) + "," + (l.flipY ? -1 : 1) + ")";
      diagram = svg(outline, "svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": true });
      trace = svg(diagram, "path", { "vector-effect": "non-scaling-stroke", "fill-rule": "evenodd" });
      knots = [];
      const n = count();
      for (let i = 0; i <= n; i++) {
        let local = function(e) {
          return new DOMPoint(e.clientX, e.clientY).matrixTransform(diagram.getScreenCTM().inverse());
        }, move = function(start, dx, dy) {
          if (!editing()) return;
          if (center) {
            const { x, y, w, h } = extent(start);
            dx = cap(dx, -x, 100 - x - w);
            dy = cap(dy, -y, 100 - y - h);
            value.points = start.map(([a, b]) => [round(a + dx), round(b + dy)]);
          } else {
            write(i, 0, start[i][0] + dx);
            write(i, 1, start[i][1] + dy);
          }
          refresh();
          api.schedule();
        };
        const center = i === n;
        const btn = text(outline, "button", "", "ad-cut-knot" + (center ? " center" : ""));
        btn.type = "button";
        btn.title = center ? word("move") : word("point") + " " + (i + 1);
        btn.setAttribute("aria-label", btn.title);
        knots.push(btn);
        const copy = () => (center ? value.points : vertices(value.points, mask.shape)).map((p) => p.slice());
        btn.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          if (!center) select(i);
          const from = local(e), start = copy();
          btn.setPointerCapture(e.pointerId);
          btn.onpointermove = (event) => {
            const to = local(event);
            move(start, to.x - from.x, to.y - from.y);
          };
          btn.onlostpointercapture = () => {
            btn.onpointermove = null;
            changed();
            commit();
          };
        };
        btn.onkeydown = (e) => {
          const arrow = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
          if (!arrow) return;
          e.preventDefault();
          e.stopPropagation();
          if (!center) select(i);
          move(copy(), ...arrow.map((n2) => n2 * (e.shiftKey ? 5 : 1)));
          changed();
          commit();
        };
      }
      refresh();
    }
    group.ontoggle = () => {
      if (!group.isConnected) return;
      if (group.open) expanded.add(l);
      else expanded.delete(l);
      attach();
    };
    attach();
    refresh();
  }
  return { normalize, sample, apply, paint, controls, clear };
});

;
// js/alert-author.js
(function(root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./alert-brush"), require("./alert-motion"));
  else root.AlertAuthor = factory(root.AlertBrush, root.AlertMotion);
})(typeof window !== "undefined" ? window : globalThis, function(Brush, Motion) {
  "use strict";
  const kinds = ["text", "image", "character", "font", "color", "number", "sound", "duration"];
  const maxFields = 48, maxTargets = 2048;
  const record = (v) => v && typeof v === "object" && !Array.isArray(v);
  const validId = (id) => Number.isInteger(id) && id >= 0 && id <= 99999;
  const check = (ok) => {
    if (!ok) throw new TypeError("INVALID_DESIGN");
  };
  const sameType = (type, slot) => type === slot.type || type === "character" && slot.type === "image";
  const media = {
    image: /^[a-f0-9]{64}\.(png|jpg|webp|gif)$/,
    font: /^[a-f0-9]{64}\.(ttf|woff2)$/,
    sound: /^[a-f0-9]{64}\.(mp3|wav|ogg)$/
  };
  const numberRanges = {
    size: [8, 320],
    opacity: [0, 100],
    nameSize: [25, 300],
    count: [1, 240],
    outline: [0, 30],
    groupScale: [1, 400],
    intensity: [0, 100],
    glow: [0, 28]
  };
  const colorKeys = ["color", "accent", "stroke", "color2", "edge", "ink", "glowColor"];
  const keyOf = (target) => target.uid + "/" + target.key;
  function intersection(a, [lo, hi, step = 1]) {
    const whole = a?.[2] === 1 || step === 1;
    const low = Math.max(a?.[0] ?? lo, lo), high = Math.min(a?.[1] ?? hi, hi);
    return whole ? [Math.ceil(low), Math.floor(high), 1] : [low, high, "any"];
  }
  function properties(d, l) {
    const list = [];
    function add(type, obj, prop, key = prop, range, limit = 500) {
      list.push({ type, obj, prop, key, range, limit, layer: l });
    }
    if (!l) {
      add("duration", d, "duration", "duration", [1, 300, 0.01]);
      add("sound", d.sound, "source", "sound");
      add("number", d.sound, "volume", "volume", [0, 100]);
      add("image", d, "portrait");
      add("image", d, "mascot");
      add("text", d, "title", "heading", null, 90);
      add("text", d, "caption", "caption", null, 160);
      if (d.variant === 0 && ["sub", "g1"].includes(d.tier)) {
        for (const key of ["top", "bottom", "edge", "highlight"]) add("color", d.card, key);
      }
      return list;
    }
    if (l.surface) {
      add("image", l.surface, "asset", "surface.asset");
      for (const prop of ["color", "color2", "stroke"]) add("color", l.surface, prop, "surface." + prop);
      for (const prop of ["width", "height", "diameter", "dx", "dy", "angle", "strokeWidth", "imageScale", "imageOpacity"]) {
        add("number", l.surface, prop, "surface." + prop, Motion.fields.get("surface." + prop));
      }
    }
    const brush = l.brush, params = brush?.params;
    if (l.type === "image" || ["fleet", "wave", "art", "particles"].includes(l.effect) || params && "icon" in params) {
      add("image", l, "asset");
    }
    if (l.type === "text" || params && "family" in params) add("font", l, "font");
    if (params) {
      const spec = Brush.tools.get(brush.kind);
      for (const name of Brush.captions(params)) add("text", params, name, "brush.params." + name, null, 1e3);
      for (const [name, field] of Object.entries(spec.params)) {
        const key = "brush.params." + name;
        if (Array.isArray(field) && typeof field[0] === "number") add("number", params, name, key, field.slice(1));
        if (typeof field === "string" && /^#[0-9a-f]{6}$/i.test(field)) add("color", params, name, key);
      }
    } else {
      if (l.type === "text") add("text", l, "text");
      if (["badge", "ticker"].includes(l.effect)) add("text", l, "text", "text", null, 180);
      for (const key of colorKeys) {
        if (l.effect === "art" && key !== "glowColor") continue;
        if (key === "ink" && !["badge", "ticker"].includes(l.effect)) continue;
        if (key === "edge" && !["group", "frame", "shape", "badge", "ticker"].includes(l.effect)) continue;
        if (l[key]) add("color", l, key);
      }
    }
    for (const [key, range] of Object.entries(numberRanges)) {
      if (key === "size" && l.type !== "text" && !["badge", "ticker"].includes(l.effect)) continue;
      if (key === "count" && !["ocean", "fleet", "wave", "clouds", "rays", "lines", "confetti", "coins", "fireworks", "led", "burst", "particles"].includes(l.effect)) continue;
      if (key === "intensity" && ["art", "badge", "shape", "ticker", "frame", "group"].includes(l.effect)) continue;
      if (Number.isFinite(l[key])) add("number", l, key, key, range);
    }
    for (const group of ["particles", "warp"]) {
      for (const [name, value] of Object.entries(l[group] || {})) {
        const key = group + "." + name;
        const range = Motion.fields.get(key);
        if (Number.isFinite(value) && Array.isArray(range)) {
          add("number", l[group], name, key, name === "direction" ? [-360, 360, 0.1] : [...range, 0.01]);
        }
      }
    }
    return list;
  }
  function index(d) {
    const layers = new Map(d.layers.filter((l) => l.uid).map((l) => [l.uid, l]));
    const cache = /* @__PURE__ */ new Map();
    return (target, type) => {
      const { uid, key } = target;
      if (uid && !layers.has(uid)) return;
      if (!cache.has(uid)) cache.set(uid, properties(d, layers.get(uid)));
      return cache.get(uid).find((p) => p.key === key && sameType(type, p));
    };
  }
  function normalize(out, author) {
    if (author == null) return;
    check(record(author) && Array.isArray(author.fields) && author.fields.length <= maxFields);
    const fields = [], used = /* @__PURE__ */ new Set(), find = index(out);
    let count = 0;
    for (const f of author.fields) {
      check(record(f) && kinds.includes(f.type) && typeof f.label === "string" && Array.isArray(f.targets));
      const label = f.label.replace(/[\x00-\x1f\x7f]/g, "").trim();
      check(label && label.length <= 48 && (count += f.targets.length) <= maxTargets);
      const targets = [];
      let range;
      for (const target of f.targets) {
        check(record(target) && validId(target.uid) && typeof target.key === "string" && /^(?:(?:brush\.params|particles|warp)\.)?[a-zA-Z][a-zA-Z0-9]{0,48}$/.test(target.key) && !["constructor", "prototype"].includes(target.key));
        const slot = find(target, f.type);
        if (!slot) continue;
        if (f.type === "number") {
          range = intersection(range, slot.range);
          check(range[0] <= range[1]);
        }
        const key = keyOf(target);
        check(!used.has(key));
        used.add(key);
        targets.push({ uid: target.uid, key: target.key });
      }
      if (targets.length) fields.push({ type: f.type, label, targets });
    }
    if (fields.length) out.author = { fields };
    else delete out.author;
  }
  function retime(d, seconds) {
    check(Number.isFinite(seconds) && seconds >= 1 && seconds <= 300);
    const ratio = seconds / d.duration;
    if (ratio === 1) return;
    const scale = (obj, names) => {
      if (obj) {
        for (const key of names) if (Number.isFinite(obj[key])) obj[key] *= ratio;
      }
    };
    for (const l of [
      d.base,
      d.camera,
      d.whole,
      d.faceBox,
      d.titleBox,
      d.lineBox,
      ...d.layers,
      ...Object.values(d.pieces || {}),
      d.sound,
      ...d.audio || []
    ]) {
      if (!l) continue;
      scale(l, ["delay", "end", "countUp", "fadeIn", "fadeOut"]);
      scale(l.path, ["start", "span"]);
      scale(l.letters, ["start", "duration", "stagger"]);
      scale(l.brush, ["origin"]);
      for (const hit of l.brush?.params.hits || []) scale(hit, ["at"]);
      for (const fx of l.stack || []) scale(fx, ["delay", "end"]);
      for (const keys of [l.frames, l.mask?.frames, l.envelope, ...Object.values(l.tracks || {})]) {
        for (const key of keys || []) scale(key, ["at"]);
      }
      if (l.brush?.kind === "motif" || l.effect === "component") l.speed = Math.min(4, Math.max(0.2, l.speed / ratio));
    }
    for (const cue of d.cues) scale(cue, ["at"]);
    d.duration = seconds;
  }
  function current(slot, lang) {
    const { obj, prop, layer: l, type } = slot;
    if (type === "font") return l.fontAsset || l.systemFont || l.font;
    if (type === "sound") return obj.enabled ? obj.asset || obj.source || "original" : "mute";
    if (type === "text") return l?.brush?.translations?.[lang]?.[prop] ?? obj[prop];
    return obj[prop];
  }
  const bound = (value, [min, max]) => Math.max(min, Math.min(max, value));
  function update(slot, value, lang) {
    const { type, obj, prop, layer: l, range, key } = slot;
    const params = l?.brush?.params;
    if (type === "duration") return retime(obj, value);
    if (type === "image") {
      check(typeof value === "string" && media.image.test(value));
      if (params) params.icon = "custom";
      else if (l?.effect) {
        l.icon = "custom";
        if (l.effect === "particles") l.particles.kind = "image";
      }
    } else if (type === "font") {
      check(typeof value === "string" && (media.font.test(value) || /^[\p{L}\p{N} ._-]{1,96}$/u.test(value)));
      l.fontAsset = media.font.test(value) ? value : "";
      l.systemFont = l.systemFontId = "";
      if (!l.fontAsset) l.font = value;
      if (params) params.family = l.font;
      return;
    } else if (type === "sound") {
      check(typeof value === "string" && (media.sound.test(value) || /^(?:(?:sub|[grd]\d{1,3}):\d{1,2}|mute|original)$/.test(value)));
      obj.enabled = value !== "mute";
      if (obj.enabled) {
        obj.asset = media.sound.test(value) ? value : "";
        obj.source = obj.asset || value === "original" ? "" : value;
      }
      return;
    } else if (type === "text") {
      check(typeof value === "string" && value.length <= slot.limit);
      const translated = l?.brush?.translations?.[lang];
      if (translated && Object.hasOwn(translated, prop)) translated[prop] = value;
      if (l?.type === "text") l.originalText = false;
    } else if (type === "number") {
      check(Number.isFinite(value) && value >= range[0] && value <= range[1]);
      if ((range[2] ?? 1) === 1) value = Math.round(value);
    } else if (type === "color") {
      check(typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value));
      if (!l) obj.custom = true;
      if (params && l.brush.kind === "motif" && prop === "color") params.tint = true;
    }
    for (const f of l?.tracks?.[key] || []) {
      if (type === "number") f.value = bound(f.value + value - obj[prop], range);
      if (type === "color") {
        const channel = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
        f.value = "#" + [1, 3, 5].map((i) => bound(
          channel(f.value, i) + channel(value, i) - channel(obj[prop], i),
          [0, 255]
        ).toString(16).padStart(2, "0")).join("");
      }
    }
    obj[prop] = value;
  }
  function apply(design, edits, lang) {
    const draft = structuredClone(design);
    const find = index(draft);
    for (const [field, value] of edits) for (const target of field.targets) {
      const slot = find(target, field.type);
      if (slot) update(slot, value, lang);
    }
    return draft;
  }
  function open(api) {
    const { dialog, design, selected, catalog, layerName, preview, commit } = api;
    const D = window.AlertDesign;
    const t = (key) => api.t("alertDesign.author." + key);
    const lang = window.I18n.current();
    const base = structuredClone(design);
    if (base.author) normalize(base, base.author);
    const fields = base.author?.fields || [];
    const edits = /* @__PURE__ */ new Map();
    const allocated = /* @__PURE__ */ new Set(), taken = new Set(base.layers.map((l) => l.uid));
    for (const c of base.cues) taken.add(c.source);
    let serial = 1, chosen = 0, nextType = "text", finished = false;
    function el(parent, tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      parent.append(node);
      return node;
    }
    function button(parent, key, handler, primary = false) {
      const b = el(parent, "button", "btn btn-sm " + (primary ? "btn-primary" : "btn-ghost"), t(key));
      b.type = "button";
      b.id = "ad-author-" + key;
      b.onclick = handler;
      return b;
    }
    function select(parent, key, options, value, changed) {
      const menu = el(parent, "select", "input");
      menu.setAttribute("aria-label", key);
      for (const [id, label] of options) menu.add(new Option(label, id));
      menu.value = value;
      menu.onchange = () => changed(menu.value);
      return menu;
    }
    function input(parent, type, title, value, fn) {
      const n = el(parent, "input", "input");
      n.type = type;
      n.setAttribute("aria-label", title);
      n.value = value;
      n.oninput = () => fn(type === "number" ? n.valueAsNumber : n.value);
      return n;
    }
    const modal = el(dialog, "dialog", "ad-confirm ad-author");
    modal.id = "ad-author-panel";
    modal.setAttribute("aria-label", t("title"));
    const header = el(modal, "header", "ad-row");
    const quickTab = button(header, "quick", () => render(true));
    const editTab = button(header, "publish", () => render(false));
    const body = el(modal, "div", "ad-author-body");
    const warning = el(modal, "div", "ad-error");
    warning.setAttribute("role", "alert");
    const footer = el(modal, "footer", "ad-row");
    button(footer, "cancel", () => modal.close());
    const done = button(footer, "done", () => {
      const draft = updatePreview();
      if (!draft) return;
      try {
        const linked = new Set(fields.flatMap((f) => f.targets.map((target) => target.uid)));
        for (const l of draft.layers) if (allocated.has(l.uid) && !linked.has(l.uid)) delete l.uid;
        commit(draft);
        finished = true;
        modal.close();
      } catch (_) {
        warning.textContent = t("invalid");
      }
    }, true);
    function valid() {
      return fields.every((f) => f.label.trim() && f.targets.length);
    }
    function updatePreview() {
      warning.textContent = "";
      if (!valid()) {
        warning.textContent = t("required");
        return;
      }
      try {
        if (fields.length) base.author = { fields };
        else delete base.author;
        const draft = apply(base, edits, lang);
        preview(draft);
        return draft;
      } catch (_) {
        warning.textContent = t("invalid");
      }
    }
    function slotName(s) {
      if (s.prop === "asset") return t("image");
      if (s.prop === "glowColor") return api.t("alertDesign.tool.edge");
      if (s.key.startsWith("surface.")) return api.t("alertDesign.surface.title") + " · " + api.t("alertDesign.surface." + s.prop);
      if (s.key === "count") return api.t("alertDesign.tool.count");
      if (s.key === "groupScale") return api.t("alertDesign.studio.scale");
      if (s.key.startsWith("particles.")) return api.t("alertDesign.edit." + (s.prop === "life" ? "lifetime" : s.prop));
      if (s.key.startsWith("warp.")) return api.t("alertDesign.dynamics.warp") + " · " + api.t("alertDesign.dynamics." + s.prop);
      if (s.type === "duration" || s.type === "sound") return t(s.type);
      if (s.key === "heading" || s.key === "mascot" || s.key === "portrait") return t(s.key);
      if (s.layer?.brush && s.key.startsWith("brush.params.")) {
        const v = window.AlertBrushControls.label(s.layer.brush.kind, s.prop);
        if (!v.startsWith("alertDesign.")) return v;
      }
      for (const name of [s.prop, "alertDesign.tool." + s.prop]) {
        const v = api.t(name);
        if (!v.startsWith("alertDesign.")) return v;
      }
      return t(s.type);
    }
    function targets(f, parent) {
      const occupied = new Set(fields.filter((other) => other !== f).flatMap((other) => other.targets.map(keyOf)));
      const choices = [];
      function collect(layer, i) {
        const name = layer ? layerName(i) : t("global");
        for (const slot of properties(base, layer)) {
          if (!sameType(f.type, slot)) continue;
          if (!layer && !base.base.visible && !["duration", "volume", "sound"].includes(slot.key)) continue;
          const uid = layer ? layer.uid : 0;
          if (uid != null && occupied.has(keyOf({ uid, key: slot.key }))) continue;
          const linked = f.targets.find((v) => v.uid === uid && v.key === slot.key);
          choices.push({ name, label: slotName(slot), i, slot, linked });
        }
      }
      if (Number.isInteger(selected) && base.layers[selected]) collect(base.layers[selected], selected);
      collect(null, -1);
      base.layers.forEach((l, i) => {
        if (i !== selected) collect(l, i);
      });
      choices.sort((a, b) => !!b.linked - !!a.linked);
      const count = el(parent, "div", "ad-author-count");
      const search = input(parent, "search", t("filter"), "", () => show());
      search.placeholder = t("filter");
      search.id = "ad-author-search";
      search.hidden = choices.length < 6;
      const box = el(parent, "div", "ad-author-targets");
      function compatible() {
        if (f.type !== "number") return;
        let range;
        for (const c of choices) if (c.linked) range = intersection(range, c.slot.range);
        for (const c of choices) if (c.input && !c.linked) {
          const [min, max] = intersection(range, c.slot.range);
          c.input.disabled = min > max;
        }
      }
      function refresh() {
        compatible();
        count.textContent = t("targets") + " · " + f.targets.length;
        done.disabled = !valid();
        warning.textContent = "";
      }
      function show() {
        box.replaceChildren();
        const query = search.value.trim().toLowerCase();
        const matches = choices.filter((c) => (c.name + " " + c.label).toLowerCase().includes(query));
        if (!matches.length) el(box, "p", "ad-note", t("none"));
        let pos = 0;
        function more() {
          for (const c of matches.slice(pos, pos + 80)) {
            const line = el(box, "label", "ad-author-target");
            const n = el(line, "input");
            c.input = n;
            n.type = "checkbox";
            n.checked = !!c.linked;
            n.dataset.key = c.slot.key;
            n.dataset.layer = c.i;
            const heading = (c.i >= 0 ? c.i + 1 + " · " : "") + c.name;
            el(line, "span", "", heading).title = heading;
            el(line, "small", "", c.label);
            n.onchange = () => {
              if (n.checked) {
                const l = c.slot.layer;
                if (l && !l.uid) {
                  while (taken.has(serial)) serial++;
                  l.uid = serial;
                  taken.add(serial);
                  allocated.add(serial);
                }
                c.linked = { uid: l?.uid || 0, key: c.slot.key };
                f.targets.push(c.linked);
              } else {
                f.targets.splice(f.targets.indexOf(c.linked), 1);
                c.linked = null;
              }
              refresh();
              if (edits.has(f)) updatePreview();
            };
          }
          pos += 80;
          compatible();
          if (pos < matches.length) {
            const b = el(box, "button", "btn btn-sm btn-ghost", api.t("alertDesign.brush.core.more"));
            b.type = "button";
            b.onclick = () => {
              b.remove();
              more();
            };
          }
        }
        more();
      }
      show();
      refresh();
    }
    function configure() {
      const line = el(body, "div", "ad-row");
      select(line, t("type"), kinds.map((k) => [k, t(k)]), nextType, (v) => {
        nextType = v;
      }).id = "ad-author-type";
      button(line, "newField", () => {
        const n = fields.filter((f2) => f2.type === nextType).length;
        fields.push({ type: nextType, label: t(nextType) + (n ? " " + (n + 1) : ""), targets: [] });
        chosen = fields.length - 1;
        render(false);
      }).disabled = fields.length >= maxFields;
      const f = fields[chosen];
      if (!f) {
        el(body, "p", "ad-note", t("empty"));
        return;
      }
      const pick = el(body, "div", "ad-row");
      const menu = select(pick, t("select"), fields.map((v, i) => [i, v.label]), chosen, (v) => {
        chosen = +v;
        render(false);
      });
      menu.id = "ad-author-select";
      button(pick, "remove", () => {
        fields.splice(chosen, 1);
        edits.delete(f);
        chosen = Math.max(0, chosen - 1);
        render(false);
        updatePreview();
      });
      const tag = el(body, "label", "ad-field");
      el(tag, "span", "", t("label") + " · " + t(f.type));
      const label = input(tag, "text", t("label"), f.label, (v) => {
        f.label = v;
        menu.options[chosen].textContent = v;
        done.disabled = !valid();
      });
      label.maxLength = 48;
      label.id = "ad-author-label";
      targets(f, body);
    }
    function quick() {
      const find = index(base);
      if (!fields.length) el(body, "p", "ad-note", t("emptyQuick"));
      for (const [i, f] of fields.entries()) {
        const slots = f.targets.map((target) => find(target, f.type)).filter(Boolean);
        if (!slots.length) continue;
        const values = slots.map((slot) => current(slot, lang));
        const v = edits.has(f) ? edits.get(f) : values[0];
        const row = el(body, "div", "ad-field ad-author-value");
        const label = el(row, "label", "", f.label);
        const set = (value) => {
          edits.set(f, value);
          updatePreview();
        };
        let control;
        if (["image", "character", "font", "sound"].includes(f.type)) {
          const type = f.type === "character" ? "image" : f.type;
          const options = [["", t("current")]];
          if (type === "font") options.push(...D.fonts.map((k) => [k, k]));
          if (type === "sound") {
            options.push(["mute", t("mute")], ["original", t("original")]);
            for (const clip of new Map(D.events.flatMap((e) => D.choices(e, catalog)).map((v2) => [v2.tier + ":" + v2.index, v2])).values()) {
              const id = clip.tier + ":" + clip.index;
              const key = (clip.tier.startsWith("d") ? "donation.v." : "alertShow.v.") + clip.tier + "." + clip.index;
              const title = api.t(key);
              options.push([id, id + " · " + (title === key ? clip.name : title)]);
            }
          }
          for (const file of api.media()) if (file.kind === (type === "sound" ? "audio" : type)) {
            options.push([file.asset, file.asset.slice(0, 9) + "…" + file.asset.slice(64)]);
          }
          const line = el(row, "div", "ad-row");
          const thumbnail = type === "image" ? el(line, "img") : null;
          const showImage = (asset) => {
            if (!thumbnail) return;
            thumbnail.alt = "";
            thumbnail.hidden = !media.image.test(asset);
            if (!thumbnail.hidden) thumbnail.src = window.AlertDemoMedia ? window.AlertDemoMedia(asset) : new URL("alert-show/media/" + asset, document.baseURI).href;
          };
          showImage(v);
          control = select(line, f.label, options, v, (value) => {
            if (value) set(value);
            else {
              edits.delete(f);
              updatePreview();
            }
            showImage(value || values[0]);
          });
          if (control.selectedIndex < 0) control.selectedIndex = 0;
          const upload = el(line, "button", "btn btn-sm btn-ghost", t("upload"));
          upload.type = "button";
          upload.onclick = () => api.upload({
            image: "image/png,image/jpeg,image/webp,image/gif",
            font: ".woff2,.ttf",
            sound: ".mp3,.ogg,.wav"
          }[type], (file) => {
            if (!modal.open) return;
            const top = body.scrollTop;
            set(file.asset);
            render(true);
            body.scrollTop = top;
          });
        } else if (f.type === "text") {
          control = input(row, "text", f.label, v, set);
          control.maxLength = Math.min(...slots.map((slot) => slot.limit));
        } else if (f.type === "color") {
          control = input(row, "color", f.label, v, set);
        } else {
          const pair = el(row, "div", "ad-row ad-author-number");
          const slider = input(pair, "range", f.label, v, (value) => {
            control.value = value;
            set(+value);
          });
          control = input(pair, "number", f.label, v, (value) => {
            slider.value = value;
            set(value);
          });
          [control.min, control.max, control.step] = slots.reduce((a, s) => intersection(a, s.range), null);
          Object.assign(slider, { min: control.min, max: control.max, step: control.step === "any" ? 0.01 : 1, value: v });
          if (f.type === "duration") el(row, "small", "ad-note", t("durationHint"));
        }
        control.id = "ad-author-value-" + i;
        label.htmlFor = control.id;
        if (new Set(values).size > 1 && !edits.has(f)) el(row, "small", "ad-note", t("mixed"));
      }
    }
    function render(asQuick) {
      if (asQuick && !valid()) {
        warning.textContent = t("required");
        return;
      }
      body.replaceChildren();
      body.scrollTop = 0;
      warning.textContent = "";
      quickTab.setAttribute("aria-pressed", asQuick);
      editTab.setAttribute("aria-pressed", !asQuick);
      done.disabled = !valid();
      if (asQuick) quick();
      else configure();
    }
    modal.oncancel = (e) => e.stopPropagation();
    modal.onclose = () => {
      if (!finished) preview(null);
      modal.remove();
    };
    render(fields.length > 0);
    modal.showModal();
  }
  return { normalize, properties, apply, open };
});

;
// js/alert-surface.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertSurface = factory();
})(function() {
  "use strict";
  const shapes = ["rect", "slant", "round", "circle", "ellipse", "triangle", "polygon", "star", "pill", "bubble", "custom", "image", "hidden"];
  const modes = ["auto", "behind", "replace"];
  const backgrounds = /* @__PURE__ */ new Set(["plate", "rim", "backdrop", "panelRim", "scopeRim", "bubble", "paper", "ribbon", "surface", "outline", "rectangle"]);
  function replaces(s, key2, custom = false) {
    if (!s) return false;
    if (s.mode === "behind" || s.mode === "replace") return s.mode === "replace";
    return s.shape === "hidden" || !custom && backgrounds.has(String(key2).split(".").pop());
  }
  const fills = ["gradient", "solid", "none"], fits = ["contain", "cover", "stretch"];
  const ranges = {
    width: [1, 500, 100, 0.1],
    height: [1, 500, 100, 0.1],
    dx: [-3840, 3840, 0],
    dy: [-3840, 3840, 0],
    angle: [-1080, 1080, 0, 0.1],
    diameter: [1, 500, 100, 0.1],
    radius: [0, 50, 16],
    slant: [-90, 90, 14],
    sides: [3, 32, 5],
    inner: [1, 99, 48],
    tail: [0, 100, 24],
    tailSize: [4, 60, 20],
    gradientAngle: [-1080, 1080, 90],
    fillOpacity: [0, 100, 100],
    strokeWidth: [0, 120, 3, 0.5],
    imageOpacity: [0, 100, 100],
    imageScale: [1, 500, 100, 0.1],
    imageX: [-3840, 3840, 0],
    imageY: [-3840, 3840, 0],
    imageAngle: [-1080, 1080, 0, 0.1]
  };
  const colors = { color: "#452f61", color2: "#1b1534", stroke: "#ffcf76" };
  const vertices = [[0, 0], [90, 0], [100, 50], [90, 100], [0, 100], [8, 50]];
  const rad = Math.PI / 180;
  const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
  const check = (valid) => {
    if (!valid) throw new TypeError("INVALID_DESIGN");
  };
  function read(v, asset) {
    check(v && typeof v === "object" && !Array.isArray(v) && shapes.includes(v.shape));
    const s = { shape: v.shape, keepDecor: v.keepDecor === true };
    if (v.mode && v.mode !== "auto" && modes.includes(v.mode)) s.mode = v.mode;
    s.fill = fills.includes(v.fill) ? v.fill : "gradient";
    s.fit = fits.includes(v.fit) ? v.fit : s.shape === "image" ? "contain" : "cover";
    s.asset = v.asset == null || v.asset === "" ? "" : asset(v.asset, "image");
    for (const [k, [lo, hi, def]] of Object.entries(ranges)) s[k] = Number.isFinite(v[k]) ? clamp(v[k], lo, hi) : def;
    s.sides = Math.round(s.sides);
    for (const [k, def] of Object.entries(colors)) {
      s[k] = typeof v[k] === "string" && /^#[a-f0-9]{6}$/i.test(v[k]) ? v[k] : def;
    }
    if (v.points != null || v.shape === "custom") {
      const list = v.points ?? vertices;
      check(Array.isArray(list) && list.length >= 3 && list.length <= 32);
      s.points = Array.from(list, (p) => {
        check(Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
        return p.map((n) => clamp(n, 0, 100));
      });
    }
    return s;
  }
  function normalize(out, raw, asset) {
    if (raw.surface != null) out.surface = read(raw.surface, asset);
  }
  function local(s, b) {
    let w = b.w * s.width / 100, h = b.h * s.height / 100;
    if (s.shape === "circle") w = h = Math.min(w, h) * (s.diameter ?? 100) / 100;
    return { x: b.x + s.dx, y: b.y + s.dy, w, h };
  }
  function bounds(s, b) {
    if (!s) return b;
    const { x, y, w, h } = local(s, b);
    const r = rad * s.angle, c = Math.abs(Math.cos(r)), d = Math.abs(Math.sin(r));
    if (s.shape === "circle" || s.shape === "ellipse") return { x, y, w: Math.hypot(c * w, d * h), h: Math.hypot(d * w, c * h) };
    return { x, y, w: c * w + d * h, h: d * w + c * h };
  }
  function outline(s, w, h) {
    const path = new Path2D(), a = w / 2, b = h / 2;
    const polygon = (points) => {
      points.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y));
      path.closePath();
    };
    if (s.shape === "circle" || s.shape === "ellipse") path.ellipse(0, 0, a, b, 0, 0, 2 * Math.PI);
    else if (s.shape === "slant") {
      const offset = s.slant * w / 100, start = Math.max(0, offset), end = Math.max(0, -offset);
      polygon([[-a + start, -b], [a - end, -b], [a - start, b], [-a + end, b]]);
    } else if (s.shape === "triangle") polygon([[0, -b], [a, b], [-a, b]]);
    else if (s.shape === "custom") polygon(s.points.map(([x, y]) => [x * w / 100 - a, y * h / 100 - b]));
    else if (s.shape === "star" || s.shape === "polygon") {
      const star = s.shape === "star", n = s.sides * (star ? 2 : 1);
      const points = [];
      for (let i = 0; i < n; i++) {
        const k = star && i % 2 ? s.inner / 100 : 1, t = 2 * Math.PI * i / n;
        points.push([a * k * Math.sin(t), -b * k * Math.cos(t)]);
      }
      polygon(points);
    } else if (["round", "pill", "bubble"].includes(s.shape)) {
      const bubble = s.shape === "bubble", end = b - (bubble ? h * s.tailSize / 100 : 0);
      const radius = Math.min(w, b + end) * (s.shape === "pill" ? 0.5 : s.radius / 100);
      const r = bubble ? Math.min(radius, w * 0.35) : radius;
      path.moveTo(-a + r, -b);
      path.lineTo(a - r, -b);
      path.arcTo(a, -b, a, -b + r, r);
      path.lineTo(a, end - r);
      path.arcTo(a, end, a - r, end, r);
      if (bubble) {
        const tip = w * s.tail / 100 - a;
        const half = Math.min(w * 0.12, (b - end) * 0.72);
        const center = clamp(tip, -a + r + half, a - r - half);
        path.lineTo(center + half, end);
        path.lineTo(tip, b);
        path.lineTo(center - half, end);
      }
      path.lineTo(-a + r, end);
      path.arcTo(-a, end, -a, end - r, r);
      path.lineTo(-a, -b + r);
      path.arcTo(-a, -b, -a + r, -b, r);
      path.closePath();
    } else path.rect(-a, -b, w, h);
    return path;
  }
  function paint(ctx, s, w, h) {
    if (s.fill === "solid" || s.color === s.color2) return s.color;
    const cos = Math.cos(s.gradientAngle * rad), sin = Math.sin(s.gradientAngle * rad);
    const extent = (Math.abs(cos) * w + Math.abs(sin) * h) / 2;
    const g = ctx.createLinearGradient(-cos * extent, -sin * extent, cos * extent, sin * extent);
    g.addColorStop(0, s.color);
    g.addColorStop(1, s.color2);
    return g;
  }
  function art(ctx, s, w, h, image) {
    const iw = image.naturalWidth ?? image.width, ih = image.naturalHeight ?? image.height;
    if (!(iw > 0 && ih > 0 && s.imageOpacity > 0)) return;
    const scale = s.imageScale / 100;
    const ratio = s.fit === "contain" ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
    const dw = scale * (s.fit === "stretch" ? w : iw * ratio);
    const dh = scale * (s.fit === "stretch" ? h : ih * ratio);
    ctx.globalAlpha *= s.imageOpacity / 100;
    ctx.translate(s.imageX, s.imageY);
    ctx.rotate(s.imageAngle * rad);
    ctx.drawImage(image, -dw / 2, -dh / 2, dw, dh);
  }
  function clip(ctx, s, b) {
    if (!s || s.shape === "hidden" || !(b.w > 0 && b.h > 0)) return false;
    const matrix = ctx.getTransform(), { x, y, w, h } = local(s, b);
    try {
      ctx.translate(x, y);
      ctx.rotate(s.angle * rad);
      ctx.clip(outline(s, w, h), "evenodd");
      return true;
    } finally {
      ctx.setTransform(matrix);
    }
  }
  function draw(ctx, s, b, image) {
    if (!s) return false;
    if (s.shape === "hidden" || !(b.w > 0 && b.h > 0)) return true;
    const { x, y, w, h } = local(s, b), picture = s.shape === "image";
    ctx.save();
    try {
      ctx.translate(x, y);
      ctx.rotate(s.angle * rad);
      const path = outline(s, w, h);
      ctx.clip(path, "evenodd");
      const alpha = ctx.globalAlpha;
      if (!picture && s.fill !== "none" && s.fillOpacity > 0) {
        ctx.fillStyle = paint(ctx, s, w, h);
        ctx.globalAlpha = alpha * s.fillOpacity / 100;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.globalAlpha = alpha;
      }
      if (s.asset && image) {
        ctx.save();
        try {
          art(ctx, s, w, h, image);
        } finally {
          ctx.restore();
        }
      }
      if (!picture && s.strokeWidth > 0) {
        ctx.lineJoin = "round";
        ctx.lineWidth = 2 * s.strokeWidth;
        ctx.strokeStyle = s.stroke;
        ctx.stroke(path);
      }
      return true;
    } finally {
      ctx.restore();
    }
  }
  const key = (k) => "alertDesign.surface." + k;
  const panels = /* @__PURE__ */ new WeakMap();
  function editPoints(api, parent, s, state) {
    const t = (k) => api.t(key(k));
    const { text, button, input, options, changed } = api;
    const list = s.points;
    let index = clamp(state.index || 0, 0, list.length - 1);
    const view = text(parent, "canvas", "");
    view.id = "ad-surface-editor";
    view.width = 640;
    view.height = 320;
    view.tabIndex = 0;
    view.title = t("move");
    view.setAttribute("aria-label", view.title);
    const row = text(parent, "div", "", "ad-row ad-plate-vertices");
    const select = text(row, "select", "", "input");
    select.id = "ad-surface-point";
    select.setAttribute("aria-label", t("point"));
    const coord = ["X", "Y"].map((axis, i) => {
      text(row, "span", axis);
      const f = input(row, "number", 0, t("point") + " " + axis);
      Object.assign(f, { id: "ad-surface-v" + axis, min: 0, max: 100, step: 0.1 });
      f.oninput = () => {
        if (f.value === "") return;
        list[index][i] = clamp(+f.value, 0, 100);
        paintEditor();
        changed();
      };
      f.onchange = () => f.value = list[index][i];
      return f;
    });
    const actions = text(parent, "div", "", "ad-row");
    const add = button(actions, key("insert"), () => {
      const [x, y] = list[index], [u, v] = list[(index + 1) % list.length];
      list.splice(index + 1, 0, [(x + u) / 2, (y + v) / 2]);
      choose(index + 1, true);
      changed();
    });
    const remove = button(actions, key("remove"), () => {
      list.splice(index, 1);
      choose(Math.min(index, list.length - 1), true);
      changed();
    });
    add.id = "ad-surface-insert";
    remove.id = "ad-surface-remove";
    const ctx = view.getContext("2d");
    const px = (x) => 14 + x * 2.92, py = (y) => 14 + y * 1.32;
    function paintEditor() {
      const style = getComputedStyle(view);
      const ink = (id) => style.getPropertyValue("--" + id).trim();
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, 320, 160);
      ctx.strokeStyle = ink("border-strong");
      ctx.strokeRect(14, 14, 292, 132);
      ctx.beginPath();
      list.forEach(([x, y], i) => i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y)));
      ctx.closePath();
      ctx.fillStyle = ink("accent-soft");
      ctx.fill("evenodd");
      ctx.strokeStyle = ink("accent");
      ctx.stroke();
      list.forEach(([x, y], i) => {
        ctx.beginPath();
        ctx.arc(px(x), py(y), i === index ? 7 : 5, 0, 2 * Math.PI);
        ctx.fillStyle = ink(i === index ? "accent" : "bg-raised");
        ctx.fill();
        ctx.stroke();
      });
    }
    function choose(i, refresh) {
      index = state.index = i;
      if (refresh) options(select, list.map((_, n) => [n, n + 1]), index);
      select.value = String(index);
      coord.forEach((f, k) => f.value = +list[index][k].toFixed(2));
      add.disabled = list.length >= 32;
      remove.disabled = list.length <= 3;
      paintEditor();
    }
    select.onchange = () => choose(+select.value);
    function move(x, y) {
      list[index] = [x, y].map((v) => Math.round(clamp(v, 0, 100) * 10) / 10);
      choose(index);
      changed();
    }
    function localPoint(e) {
      const r = view.getBoundingClientRect();
      return [(e.clientX - r.left) * 320 / r.width, (e.clientY - r.top) * 160 / r.height];
    }
    view.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const [x, y] = localPoint(e);
      const dist = list.map(([a, b]) => Math.hypot(px(a) - x, py(b) - y));
      const closest = Math.min(...dist);
      if (closest > 16) return;
      choose(dist.indexOf(closest));
      view.focus({ preventScroll: true });
      view.setPointerCapture(e.pointerId);
    };
    view.onpointermove = (e) => {
      if (!view.hasPointerCapture(e.pointerId)) return;
      const [x, y] = localPoint(e);
      move((x - 14) / 2.92, (y - 14) / 1.32);
    };
    view.onkeydown = (e) => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!delta) return;
      e.preventDefault();
      e.stopPropagation();
      const k = e.shiftKey ? 5 : 1;
      move(list[index][0] + delta[0] * k, list[index][1] + delta[1] * k);
    };
    choose(index, true);
  }
  function controls(api, target = api.l, opt = {}) {
    const { l, pane, text, num, button, options, input, changed } = api;
    const s = target.surface, t = (k) => api.t(key(k));
    const shapeName = (id) => t(id === "slant" ? "slantShape" : id);
    const state = panels.get(target) || {};
    panels.set(target, state);
    function section(parent, name, title, cls) {
      const d = text(parent, "details", "", cls);
      d.id = "ad-surface-" + name;
      text(d, "summary", title);
      d.open = !!state[name];
      d.ontoggle = () => {
        if (d.isConnected) state[name] = d.open;
      };
      return d;
    }
    const body = section(pane, "panel", t("title") + (s ? " · " + shapeName(s.shape) : ""), "ad-cut ad-plate");
    function menu(parent, k, items, current, fn) {
      const row = api.row(parent, key(k));
      const pick = text(row, "select", "", "input");
      pick.id = "ad-surface-" + k;
      options(pick, items.map((id) => [id, k === "shape" ? shapeName(id) : t(id)]), current);
      pick.onchange = () => fn(pick.value);
    }
    function dial(k, parent = body, label = k) {
      const [min, max, , step = 1] = ranges[k];
      num(s, k, min, max, step, parent, t(label));
      const row = parent.lastElementChild, n = row.querySelector('input[type="number"]');
      n.id = "ad-surface-" + k;
      row.querySelector("label").htmlFor = n.id;
    }
    function swatches(...names) {
      const group = text(body, "div", "", "ad-plate-color");
      for (const k of names) {
        api.color(k, s, key(k));
        const label = pane.lastElementChild;
        label.querySelector("input").id = "ad-surface-" + k;
        label.classList.remove("ad-row");
        group.appendChild(label);
      }
    }
    menu(body, "shape", ["original", ...shapes], s?.shape || "original", (shape) => {
      state.panel = true;
      if (shape === "original") delete target.surface;
      else if (!s) target.surface = read({ shape });
      else {
        s.shape = shape;
        if (shape === "custom" && !s.points) s.points = vertices.map((p) => p.slice());
        if (shape === "image" && !s.asset) s.fit = "contain";
      }
      if (!s && api.surfaceChanged) api.surfaceChanged(true);
      else changed(true);
    });
    if (!s) return;
    if (opt.layers) menu(body, "mode", modes, s.mode || "auto", (mode) => {
      if (mode === "auto") delete s.mode;
      else s.mode = mode;
      changed(true);
    });
    if (opt.decor ?? (typeof api.selected !== "number" || ["motif", "plate"].includes(l.brush?.kind))) {
      const label = api.row(body, key("keepDecor"));
      const keep = input(label, "checkbox", "", t("keepDecor"));
      keep.id = "ad-surface-keepDecor";
      keep.checked = s.keepDecor;
      keep.onchange = () => {
        s.keepDecor = keep.checked;
        changed();
      };
    }
    if (s.shape === "hidden") return;
    if (s.shape === "circle") dial("diameter");
    if (opt.layers && api.alignLayer) api.alignLayer(body);
    const picture = s.shape === "image";
    if (s.shape === "custom") editPoints(api, body, s, state);
    if (s.shape === "slant") dial("slant");
    if (s.shape === "round" || s.shape === "bubble") dial("radius");
    if (s.shape === "bubble") {
      dial("tail");
      dial("tailSize");
    }
    if (s.shape === "polygon" || s.shape === "star") dial("sides", body, s.shape === "star" ? "tips" : "sides");
    if (s.shape === "star") dial("inner");
    if (!picture) {
      menu(body, "fill", fills, s.fill, (v) => {
        s.fill = v;
        changed(true);
      });
      if (s.fill !== "none") {
        if (s.fill === "gradient") {
          swatches("color", "color2");
          dial("gradientAngle");
        } else swatches("color");
        dial("fillOpacity");
      }
      swatches("stroke");
      dial("strokeWidth");
    }
    const box = text(body, "div", "", "ad-row");
    const assets = (api.media?.() || []).filter((f) => f.kind === "image");
    if (s.asset) {
      const thumb = text(box, "img", "");
      thumb.alt = "";
      thumb.src = window.AlertDemoMedia ? window.AlertDemoMedia(s.asset) : new URL("alert-show/media/" + s.asset, document.baseURI).href;
    }
    if (assets.length || s.asset) {
      const list = text(box, "select", "", "input");
      list.id = "ad-surface-asset";
      list.setAttribute("aria-label", t("asset"));
      const entries = assets.map((f, i) => [f.asset, i + 1 + " · " + f.asset.slice(0, 7) + "…" + f.asset.slice(64)]);
      if (s.asset && !entries.some(([id]) => id === s.asset)) entries.push([s.asset, s.asset.slice(0, 7) + "…" + s.asset.slice(64)]);
      options(list, [["", t(picture ? "choose" : "clear")], ...entries], s.asset);
      list.onchange = () => {
        s.asset = list.value;
        changed(true);
      };
    } else text(box, "span", t("asset"));
    button(box, key("upload"), () => api.upload(api.accept, (file) => {
      if (target.surface !== s || api.current && !api.current()) return;
      s.asset = file.asset;
      changed(true);
    })).id = "ad-surface-upload";
    if (s.asset) {
      menu(body, "fit", fits, s.fit, (v) => {
        s.fit = v;
        changed();
      });
      dial("imageOpacity");
      const align = section(body, "align", t("asset") + " · " + t("layout"));
      for (const k of ["imageScale", "imageX", "imageY", "imageAngle"]) dial(k, align);
    }
    const layout = section(body, "layout", t("layout"));
    for (const k of ["dx", "dy", "width", "height", "angle"]) {
      if (s.shape === "circle" && ["width", "height"].includes(k) && s[k] === 100 && !l.tracks?.["surface." + k]) continue;
      dial(k, layout);
    }
  }
  return { shapes, normalize, draw, clip, bounds, replaces, box: bounds, controls };
});

;
// js/alert-design.js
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

;
// js/alert-fonts.js
(function() {
  "use strict";
  const D = window.AlertDesign;
  const uploaded = /* @__PURE__ */ new Map(), resolved = /* @__PURE__ */ new WeakMap(), retryAfter = /* @__PURE__ */ new Map();
  let control, fallbackCatalog;
  function quote(name) {
    return '"' + name.replace(/[\x00-\x1f\x7f]/g, "").replace(/["\\]/g, "\\$&") + '"';
  }
  function family(l) {
    const names = [];
    if (l.fontAsset) names.push("design-" + l.fontAsset.slice(0, 16));
    else if (l.systemFont) names.push(...resolved.get(l)?.names || [l.systemFont]);
    const fallback = D.fonts.includes(l.font) ? l.font : D.fonts[0];
    if (fallback !== "monospace") names.push(fallback);
    return [...new Set(names)].map(quote).concat(fallback === "monospace" ? "monospace" : "sans-serif").join(", ");
  }
  function makeControl(parent) {
    const api = window.ElitesandFontPicker;
    const row = document.createElement("div"), label = document.createElement("label"), select = document.createElement("select");
    row.className = "ad-field ad-font-picker";
    select.id = "ad-prop-font";
    label.htmlFor = select.id;
    row.append(label, select);
    parent.append(row);
    let catalog;
    function adopt(next) {
      catalog = next;
      menu.setFonts([.../* @__PURE__ */ new Set([...D.fonts, ...next.fonts])]);
    }
    const menu = api.attach(select, "choose", async () => adopt(await api.refresh(true)), async () => adopt(await api.get()));
    menu.setFonts(D.fonts);
    api.subscribe(adopt);
    const trigger = row.querySelector(".font-picker-trigger");
    row.addEventListener("keydown", (e) => {
      if (e.key.startsWith("Arrow") || e.key === "Escape") e.stopPropagation();
    });
    select.addEventListener("change", () => {
      const l = control.layer, name = select.value || D.fonts[0];
      l.fontAsset = "";
      l.systemFont = D.fonts.includes(name) ? "" : name;
      l.systemFontId = l.systemFont ? catalog?.assets?.[name]?.id || "" : "";
      l.font = l.systemFont ? D.fonts[0] : name;
      control.changed(true);
    });
    return { row, label, menu, trigger };
  }
  function picker(parent, layer, changed, label, fileLabel) {
    if (!control) control = makeControl(parent);
    else parent.append(control.row);
    control.layer = layer;
    control.changed = changed;
    control.label.textContent = label;
    control.menu.sync(layer.fontAsset ? fileLabel || label : layer.systemFont || layer.font);
    control.trigger.style.fontFamily = layer.fontAsset ? "" : family(layer);
    return control.row;
  }
  async function uploadedFace(id, onStop) {
    let entry = uploaded.get(id);
    if (!entry) {
      const face2 = new FontFace("design-" + id.slice(0, 16), 'url("' + window.parent.AlertDemoMedia(id) + '")');
      entry = { face: face2, ready: face2.load(), users: 0 };
      uploaded.set(id, entry);
    }
    entry.users++;
    onStop(() => {
      if (--entry.users) return;
      uploaded.delete(id);
      document.fonts.delete(entry.face);
    });
    const face = await entry.ready;
    if (entry.users) document.fonts.add(face);
    return face;
  }
  async function localFont(l) {
    return window.AlertDemoFonts.local(l.systemFont);
  }
  async function load(l, values, onStop) {
    const info = l.fontAsset ? { faces: [await uploadedFace(l.fontAsset, onStop)] } : l.systemFont ? await localFont(l) : {};
    resolved.set(l, info);
    if (!info.faces && !l.systemFont) {
      info.faces = [...document.fonts].filter((f) => f.family.replace(/^["']|["']$/g, "") === l.font && f.status !== "error");
    }
    if (info.faces?.length) {
      const normal = info.faces.filter((f) => f.style === "normal");
      const weights = (normal.length ? normal : info.faces).map((f) => {
        const [min, max = min] = f.weight.split(" ").map((v) => v === "bold" ? 700 : Number(v) || 400);
        return Math.min(max, Math.max(min, l.weight));
      });
      const lighter = weights.filter((w) => w <= l.weight);
      info.weight = lighter.length ? Math.max(...lighter) : Math.min(...weights);
      info.fixedBold = info.weight > 400 && weights.every((w) => w === info.weight) && info.faces.every((f) => !f.weight.includes(" "));
    } else {
      info.weight = l.weight >= 700 ? 700 : 400;
    }
    const glyphs = D.expand([l.text, ...l.frames.map((k) => k.caption), l.countUp ? "0123456789" : ""].join(""), values);
    await document.fonts.load(weight(l) + " " + l.size + "px " + family(l), glyphs);
  }
  function weight(l) {
    return resolved.get(l)?.weight || l.weight;
  }
  function embolden(l, size = l.size) {
    if (resolved.get(l)?.fixedBold || !l.fontAsset && !l.systemFont && l.font === "Dela Gothic One") return Math.max(0, l.weight - 400) * size * 7e-5;
    return Math.max(0, l.weight - weight(l)) * size * 12e-5;
  }
  window.AlertFonts = { picker, family, load, weight, embolden };
})();
