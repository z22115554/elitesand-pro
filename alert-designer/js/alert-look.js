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
