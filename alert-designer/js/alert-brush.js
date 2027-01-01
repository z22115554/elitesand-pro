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
