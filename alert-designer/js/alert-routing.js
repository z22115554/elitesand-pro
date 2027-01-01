(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create(require("./alert-events"), require("./alert-convert"));
  else window.AlertRouting = create(window.AlertEvents, window.AlertConvert);
})(function(E, Convert) {
  "use strict";
  const notices = E.inputs.filter((id) => !E.native.includes(id));
  const types = [...notices, ...E.activities];
  const phases = ["begin", "progress", "level", "ending", "lock", "end"];
  const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
  const fail = () => {
    throw Object.assign(new TypeError("INVALID_ROUTING"), { code: "INVALID_ROUTING", status: 400 });
  };
  const field = (v, limit, initial = "") => {
    if (v == null) return initial;
    if (typeof v !== "string" || v.trim().length > limit) fail();
    return E.clean(v, limit);
  };
  const num = (v, lo, hi, initial) => {
    if (v == null) return initial;
    if (!Number.isFinite(v) || v < lo || v > hi) fail();
    return v;
  };
  const flag = (v, d = false) => {
    if (v !== void 0 && typeof v !== "boolean") fail();
    return v ?? d;
  };
  const axes = {
    x: [960, 0, 1920],
    y: [540, 0, 1080],
    scale: [100, 1, 400],
    opacity: [100, 0, 100],
    z: [0, -100, 100]
  };
  function placement(v = {}) {
    if (!isObject(v)) fail();
    const value = {};
    for (const [key, [initial, min, max]] of Object.entries(axes)) {
      value[key] = Math.round(num(v[key], min, max, initial));
    }
    if (v.during !== void 0) value.during = Math.round(num(v.during, 0, 100, 100));
    return value;
  }
  function nextPlacement(occupied, secondary = false) {
    const scale = secondary ? 68 : 88;
    const anchors = secondary ? [[1580, 510], [340, 510], [960, 510], [1580, 230], [340, 230], [960, 230], [1580, 850], [340, 850], [960, 850]] : [[490, 870], [1430, 870], [490, 210], [1430, 210], [490, 540], [1430, 540], [960, 540], [960, 210], [960, 870]];
    const isPlaced = occupied.filter((p) => p && p.opacity !== 0);
    const distance = ([x, y]) => Math.min(...isPlaced.map((p) => {
      const ratio = Math.max(0.25, (scale + p.scale) / 160);
      return Math.hypot((p.x - x) / (secondary ? 510 : 758), (p.y - y) / (secondary ? 440 : 260)) / ratio;
    }));
    const best = anchors.find((point) => distance(point) >= 1) || anchors.reduce((a, b) => distance(a) >= distance(b) ? a : b);
    return placement({ x: best[0], y: best[1], scale, during: 0 });
  }
  function arrange(places, style) {
    if (!places.length || !["row", "column", "grid", "ring"].includes(style)) fail();
    const count = places.length, ring = style === "ring";
    const cols = style === "column" ? 1 : style === "row" ? count : Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    return places.map((original, i) => {
      const angle = i * 2 * Math.PI / count;
      const n = Math.min(cols, count - Math.floor(i / cols) * cols);
      const x = ring ? 960 + 660 * Math.cos(angle) : 960 + (i % cols - (n - 1) / 2) * 1920 / cols;
      const y = ring ? 540 + 355 * Math.sin(angle) : (Math.floor(i / cols) + 0.5) * 1080 / rows;
      const fit = ring ? Math.min(0.32, 1.66 / count) : 1 / Math.max(cols, rows);
      return placement({ ...original, x, y, scale: Math.min(original.scale, Math.floor(fit * 100)) });
    });
  }
  function channel(type, raw = {}) {
    if (!types.includes(type) || !isObject(raw)) fail();
    const enabled = flag(raw.enabled);
    const spec = {
      enabled,
      designId: field(raw.designId, 128),
      key: field(raw.key, 120),
      showNames: flag(raw.showNames, notices.includes(type)),
      showMessage: flag(raw.showMessage),
      cooldownSec: num(raw.cooldownSec, 0, 86400, ["firstChat", "chat"].includes(type) ? 15 : 0)
    };
    if (E.activities.includes(type)) {
      spec.placement = placement(raw.placement);
      spec.cues = {};
      for (const phase of phases) spec.cues[phase] = field(raw.cues?.[phase], 128);
    } else {
      spec.min = num(raw.min, 0, 1e12, 0);
      const routes = raw.routes ?? [];
      if (!Array.isArray(routes) || routes.length > 32) fail();
      const seen = /* @__PURE__ */ new Set();
      spec.routes = routes.map((r) => {
        const key = field(r?.key, 120), designId = field(r?.designId, 128);
        const token = key.toLowerCase();
        if (!key || seen.has(token)) fail();
        seen.add(token);
        return { key, designId };
      });
      if (enabled && type === "chat" && !spec.key && !spec.routes.length) fail();
    }
    return spec;
  }
  function shortcuts(raw = []) {
    if (!Array.isArray(raw) || raw.length > 24) fail();
    const slots = /* @__PURE__ */ new Set();
    return raw.map((r) => {
      const slot = num(r?.slot, 0, 9, 0);
      if (!Number.isInteger(slot) || slot && slots.has(slot)) fail();
      if (slot) slots.add(slot);
      const key = field(r?.key, 120), title = field(r?.title, 80);
      if (!key || !title) fail();
      return { key, title, slot, count: num(r.count, 0, 9999999, 1), name: field(r.name, 60), message: field(r.message, 140) };
    });
  }
  function settings(raw = {}) {
    if (!isObject(raw) || raw.version != null && raw.version !== 1 || raw.channels !== void 0 && !isObject(raw.channels)) fail();
    return {
      version: 1,
      separate: flag(raw.separate),
      channels: Object.fromEntries(types.map((type) => [type, channel(type, raw.channels?.[type])])),
      shortcuts: shortcuts(raw.shortcuts)
    };
  }
  function goalSettings(goal) {
    if (!goal) return null;
    const {
      id,
      title,
      unit,
      target,
      base,
      enabled,
      showNames,
      visible,
      designId,
      celebrationId,
      creditsId,
      creditsSize,
      inputs,
      placement: placement2,
      displays,
      milestones
    } = goal;
    return {
      id,
      title,
      unit,
      target,
      base,
      enabled,
      showNames,
      visible,
      designId,
      celebrationId,
      creditsId,
      creditsSize,
      inputs,
      placement: placement2,
      displays,
      milestones
    };
  }
  function example(examples, type) {
    const keys = [type];
    if (type === "prediction") keys.push("poll");
    if (type === "twitchGoal") keys.push("goal");
    if (notices.includes(type) && E.metrics[type]) keys.push(E.metrics[type] === "amount" ? "superchat" : "bits");
    keys.push("custom");
    for (const key of keys) {
      const found = examples.find((item) => (item.event || item.design?.event) === key);
      if (found) return found;
    }
    return null;
  }
  function refs(spec) {
    return [spec.designId, ...Object.values(spec.cues || {}), ...(spec.routes || []).map((r) => r.designId)].filter(Boolean);
  }
  function matches(type, key, event) {
    if (!key) return true;
    if (type === "chat") return String(event.message || "").toLowerCase().includes(key.toLowerCase());
    return key === event.key || type === "reward" && key === event.title;
  }
  function route(spec, event) {
    if (!spec?.enabled) return null;
    const type = event.type, metric = E.metrics[type];
    const value = type === "superchat" ? event.amountTwd : event[metric] ?? event.amount ?? event.count;
    if (spec.min > 0 && !(value >= spec.min)) return null;
    const match = spec.routes?.find((r) => matches(type, r.key, event));
    if (!match && (!matches(type, spec.key, event) || type === "chat" && !spec.key)) return null;
    return { designId: match?.designId || spec.designId, key: match?.key || spec.key };
  }
  function convert(source, event, title, catalog) {
    if (!source || source.event === event) return source;
    const d = Convert.convert(source, event, {}, catalog);
    if (d.base.visible || d.layers.some((l) => l.brush?.kind === "motif")) {
      const value = E.metrics[event] ? "{" + E.metrics[event] + "}" : "+1";
      d.eventCopy = { title, byline: "{name}", detail: value, ticker: title + " · {name}", badge: value, unit: "" };
    }
    return d;
  }
  function values(row, spec = {}) {
    const data = E.live(row);
    if (!spec.showNames) {
      for (const record of [...data.leaders, ...data.entries]) {
        record.name = "";
        record.anonymous = true;
      }
    }
    return data;
  }
  return { notices, types, phases, axes, placement, nextPlacement, arrange, channel, settings, shortcuts, goalSettings, example, refs, matches, route, convert, values };
});
