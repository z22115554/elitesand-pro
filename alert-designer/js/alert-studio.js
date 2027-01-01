(function() {
  "use strict";
  const M = window.AlertMotion, D = window.AlertDesign;
  const key = (k) => "alertDesign.studio." + k;
  const tr = (k) => I18n.t(key(k));
  const captions = /* @__PURE__ */ new WeakMap();
  let path = "opacity", soundIndex = 0;
  function locate(l, obj, k) {
    if (obj === l) return k;
    if (l.brush?.params === obj) return "brush.params." + k;
    for (const name of ["particles", "letters", "field", "grade", "gradient", "warp", "surface"]) {
      if (l[name] === obj) return name + "." + k;
    }
    const i = l.stack?.indexOf(obj);
    if (i >= 0) return "stack." + i + "." + k;
    const j = l.gradient?.stops?.indexOf(obj);
    if (j >= 0) return "gradient.stops." + j + "." + k;
  }
  function binding(l, obj, k, time, status) {
    const name = locate(l, obj, k);
    const list = k === "volume" ? obj.envelope : l.tracks?.[name];
    if (!list?.length || !Number.isFinite(time)) return obj;
    const at = +time.toFixed(2);
    return {
      get [k]() {
        const value = M.sample(list, at, D.ease);
        return typeof value === "number" ? +value.toFixed(3) : value;
      },
      set [k](value) {
        const current = list.find((f) => f.at === at);
        if (current) current.value = value;
        else if (list.length >= D.maxFrames) status(tr("limit"), true);
        else {
          const i = M.interval(list, at);
          const prev = list[i - 1];
          list.splice(i, 0, { at, value, curve: prev?.curve || "linear", ...prev?.handles ? { handles: prev.handles.slice() } : {} });
        }
      }
    };
  }
  function shortcut(api, parent, obj, k, label) {
    const { l, text, activate } = api;
    const name = locate(l, obj, k);
    if (!M.fields.has(name)) return;
    if (!captions.has(l)) captions.set(l, /* @__PURE__ */ new Map());
    captions.get(l).set(name, label);
    const b = text(parent, "button", l.tracks?.[name] ? "◆" : "◇", "ad-k-control");
    b.type = "button";
    b.title = tr("animate") + " · " + label;
    b.setAttribute("aria-label", b.title);
    b.onclick = (e) => {
      e.preventDefault();
      path = name;
      activate();
    };
  }
  function labelOf(l, p) {
    if (p === "distance" || p === "groupScale") return captions.get(l)?.get(p) || I18n.t("alertDesign.signal." + p);
    if (p.startsWith("surface.")) {
      const key2 = "alertDesign.surface." + p.slice(8);
      return captions.get(l)?.get(p) || (I18n.t(key2) === key2 ? I18n.t("alertDesign." + p.slice(8)) : I18n.t(key2));
    }
    if (p.startsWith("warp.")) return ["warp", p.slice(5)].map((k2) => I18n.t("alertDesign.dynamics." + k2)).join(" · ");
    if (p.startsWith("brush.params.")) {
      const { kind, params } = l.brush;
      const { label } = window.AlertBrushControls;
      let field = p.slice(13);
      if (kind === "gauge" && ["horizontal", "vertical"].includes(params.shape)) {
        if (field === "areaWidth") field = "barLength";
        if (field === "areaHeight") field = "barThickness";
      }
      return label(kind) + " · " + label(kind, field);
    }
    const parts = p.split("."), k = parts.pop();
    const prefix = parts.map((id) => isNaN(+id) ? id : +id + 1).map((id) => {
      if (typeof id === "number") return id;
      if (id === "stops") return I18n.t("alertDesign.look.stop");
      if (id === "particles") return I18n.t("alertDesign.tool.particles");
      if (id === "stack") return I18n.t("alertDesign.edit.stack");
      return I18n.t("alertDesign.look." + id);
    });
    const keys = ["look.", "studio.", "", "tool.", "edit."].map((n) => "alertDesign." + n + k);
    const best = keys.find((n) => I18n.t(n) !== n);
    return [...prefix, captions.get(l)?.get(p) || (best ? I18n.t(best) : k.toUpperCase())].join(" · ");
  }
  function editor(api, list, range, initial, commit) {
    const { text, pane, input, playhead, design, changed, seek, options, scrub, button, num, color, t, row, curve, status } = api;
    const at = +playhead.toFixed(2);
    const k = list.find((f) => f.at === at);
    const nav = text(pane, "div", "", "ad-row ad-prop-keys");
    const time = input(nav, "number", at, tr("at"));
    Object.assign(time, { id: "ad-key-at", min: 0, max: design.duration, step: 0.01 });
    time.onchange = () => seek(+time.value);
    const menu = text(nav, "select", "", "input");
    menu.setAttribute("aria-label", t("keyframes"));
    options(menu, [["", t("keyframes") + " · " + list.length], ...list.map((f) => [f.at, f.at.toFixed(2) + " s  ·  " + f.value])], k ? k.at : "");
    menu.onchange = () => {
      if (menu.value !== "") seek(+menu.value);
    };
    if (!k) {
      const fresh = button(nav, "addFrame", () => {
        const v = list.length ? M.sample(list, at, D.ease) : initial;
        commit([...list, { at, value: typeof v === "number" ? +Math.max(range[0], Math.min(range[1], v)).toFixed(3) : v, curve: "linear" }].sort((a, b) => a.at - b.at));
      }, true);
      fresh.disabled = list.length >= D.maxFrames;
      const sampleValue = list.length ? M.sample(list, at, D.ease) : initial;
      text(pane, "p", tr("value") + "  " + (typeof sampleValue === "number" ? +sampleValue.toFixed(3) : sampleValue), "ad-note");
    } else {
      button(nav, "deleteFrame", () => commit(list.filter((f) => f !== k)));
      if (range === "rgb") color("value", k, key("value"));
      else num(k, "value", ...range, range[1] <= 30 ? 0.01 : 0.1, pane, tr("value"));
      curve(k, "curve", "curve", list, range);
    }
    if (list.length > 1) button(pane, "clearKeys", async () => {
      if (await api.ask("clearKeys")) commit([]);
    });
  }
  function animate(api) {
    const { l, pane, options, row, text, t, changed, selectTrack, num, button, heading, check, design, playhead, note } = api;
    const names = [...M.fields.keys()].filter((k) => M.get(l, k) != null || k === "anchorX" || k === "anchorY" || k === "groupScale" || k === "distance" && typeof api.selected === "number").filter((k) => k !== "surface.diameter" || l.surface?.shape === "circle" || l.tracks?.[k]).filter((k) => !l.effect || !["color", "color2", "size", "ink", "edge", "fillOpacity", "slant", "slantRight", "border", "grow", "count", "rate", "intensity", "glow", "glowColor"].includes(k) || l.tracks?.[k] || captions.get(l)?.has(k));
    names.sort((a, b) => Number(!!l.tracks?.[b]) - Number(!!l.tracks?.[a]));
    if (!names.includes(path)) path = names[0];
    const picker = text(row(pane, key("property")), "select", "", "input");
    picker.id = "ad-track-field";
    options(picker, names.map((n) => [n, (l.tracks?.[n] ? "◆ " : "") + labelOf(l, n)]), path);
    picker.onchange = () => {
      path = picker.value;
      selectTrack();
    };
    const name = path;
    const list = l.tracks?.[name] || [];
    editor(api, list, M.fields.get(name), M.get(l, name) ?? (name === "distance" ? 0 : name === "groupScale" ? 100 : 50), (next) => {
      if (next.length) {
        if (name === "distance") l.distance ??= 0;
        if (name === "groupScale") l.groupScale ??= 100;
        l.tracks ||= {};
        if (!list.length && Object.keys(l.tracks).length >= M.limits.tracks) return api.status(tr("limit"), true);
        l.tracks[name] = next;
        if (name.startsWith("anchor")) {
          l.anchorX ??= 50;
          l.anchorY ??= 50;
        }
      } else delete l.tracks[name];
      changed(true);
    });
    if (!list.length) note(key("trackHint"));
    heading(key("anchor"));
    const pair = text(pane, "div", "", "ad-matrix");
    const anchor = new Proxy(l, { get: (o, k) => o[k] ?? 50 });
    for (const k of ["anchorX", "anchorY"]) num(anchor, k, -200, 300, 0.1, pair, tr(k), false);
    heading(key("path"));
    if (!l.path) {
      button(pane, key("addPath"), () => {
        l.path = {
          start: l.delay,
          span: Math.max(0.01, Math.min(2, design.duration - l.delay)),
          curve: "linear",
          orient: false,
          points: [[0, 0], [140, -240], [340, -240], [480, 0]]
        };
        changed(true);
      });
      return;
    }
    graph(api, l.path);
    num(l.path, "start", 0, design.duration, 0.01, pane, tr("at"));
    num(l.path, "span", 0.01, D.limits.duration, 0.01, pane, t("duration"));
    const curves = D.curves.filter((n) => !["bezier", "hold"].includes(n));
    api.combo(l.path, "curve", curves, curves.map((n) => ["smooth", "linear"].includes(n) ? t(n) : t("alertDesign.edit." + n)));
    check(l.path, "orient", key("orient"));
    button(pane, key("removePath"), () => {
      delete l.path;
      changed(true);
    });
  }
  function graph(api, path2) {
    const { pane, l, playhead, text, num, changed } = api;
    const canvas = text(pane, "canvas", "", "ad-path");
    canvas.width = 576;
    canvas.height = 324;
    const ctx = canvas.getContext("2d"), s = getComputedStyle(pane);
    const points = path2.points;
    const w = l.inside ? api.parent.w : 1920, h = l.inside ? api.parent.h : 1080;
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const left = Math.min(-l.x, ...xs), right = Math.max(w - l.x, ...xs);
    const top = Math.min(-l.y, ...ys), bottom = Math.max(h - l.y, ...ys);
    const scale = Math.min(536 / (right - left), 284 / (bottom - top));
    const x = 288 - (left + right) * scale / 2, y = 162 - (top + bottom) * scale / 2;
    const pixel = ([u, v]) => [x + u * scale, y + v * scale];
    function paint() {
      ctx.clearRect(0, 0, 576, 324);
      ctx.lineWidth = 2;
      ctx.strokeStyle = s.getPropertyValue("--border-strong");
      ctx.strokeRect(x - l.x * scale, y - l.y * scale, w * scale, h * scale);
      const [a, b, c, d] = points.map(pixel);
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.moveTo(...c);
      ctx.lineTo(...d);
      ctx.stroke();
      ctx.strokeStyle = s.getPropertyValue("--accent");
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.bezierCurveTo(...b, ...c, ...d);
      ctx.stroke();
      const marker = pixel(M.pathAt(path2, playhead, D.ease));
      for (const [i, point] of [a, b, c, d, marker].entries()) {
        ctx.beginPath();
        ctx.arc(...point, i === 4 ? 6 : 10, 0, Math.PI * 2);
        ctx.fillStyle = s.getPropertyValue(i === 4 ? "--text" : i === 1 || i === 2 ? "--text-dim" : "--accent");
        ctx.fill();
      }
    }
    const fields = points.map((pair, i) => {
      const line = text(pane, "div", "", "ad-matrix");
      for (const [k, label] of ["X", "Y"].entries()) {
        num(pair, String(k), -3840, 3840, 1, line, i + 1 + " · " + label, false);
        const field = line.lastChild.querySelector("input");
        field.id = "ad-path-" + i + "-" + k;
        field.previousSibling.htmlFor = field.id;
        field.addEventListener("input", paint);
      }
      return line.querySelectorAll("input");
    });
    const cursor = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * 576 / r.width, (e.clientY - r.top) * 324 / r.height];
    };
    canvas.onpointerdown = (e) => {
      const [u, v] = cursor(e);
      const i = points.map(pixel).findIndex(([a, b]) => Math.hypot(a - u, b - v) < 32);
      if (i < 0) return;
      canvas.setPointerCapture(e.pointerId);
      canvas.onpointermove = (m) => {
        const [a, b] = cursor(m);
        [(a - x) / scale, (b - y) / scale].forEach((val, k) => {
          fields[i][k].value = points[i][k] = Math.max(-3840, Math.min(3840, Math.round(val)));
        });
        paint();
        api.schedule();
      };
      canvas.onlostpointercapture = () => {
        canvas.onpointermove = null;
        changed(true);
      };
    };
    paint();
  }
  const audio = (design) => [design.sound, ...design.audio || []];
  function audioPicker(api) {
    const { design, changed, pane, text, row, options, button } = api;
    const list = audio(design);
    soundIndex = Math.min(soundIndex, list.length - 1);
    const s = list[soundIndex];
    const menu = text(row(pane, key("sound")), "select", "", "input");
    menu.id = "ad-clip";
    options(menu, list.map((c, i) => [i, i + 1 + " · " + (c.label || c.asset || c.source || api.t("original"))]), soundIndex);
    menu.onchange = () => {
      soundIndex = menu.selectedIndex;
      api.selectTrack();
    };
    const line = text(pane, "div", "", "ad-actions");
    button(line, key("addSound"), () => {
      (design.audio ||= []).push({ ...design.sound, label: "", enabled: true, delay: +api.playhead.toFixed(2), offset: 0, end: 0, loop: false, envelope: [] });
      soundIndex = list.length;
      changed(true);
    }).disabled = list.length >= D.limits.audio;
    button(line, "copy", () => {
      (design.audio ||= []).push(structuredClone(s));
      soundIndex = list.length;
      changed(true);
    }).disabled = list.length >= D.limits.audio;
    button(line, "common.delete", () => {
      window.AlertEdits.removeClip(design, soundIndex);
      soundIndex = Math.max(0, soundIndex - 1);
      changed(true);
    }).disabled = list.length === 1;
    return s;
  }
  function envelope(api, s) {
    const { num, check, design, changed, pane, heading } = api;
    num(s, "end", 0, design.duration, 0.01);
    const audio2 = new Proxy(s, { get: (o, k) => o[k] ?? 0 });
    num(audio2, "offset", 0, D.limits.duration, 0.01, pane, tr("offset"));
    check(s, "loop");
    heading(key("envelope"));
    editor(api, s.envelope || [], [0, 100], s.volume, (keys) => {
      s.envelope = keys;
      changed(true);
    });
  }
  function appearance(api) {
    const { l, combo, changed } = api;
    const blend = combo(l, "blend", M.modes, tr("modes").split("/"), key("blend"));
    blend.value = l.blend || "normal";
    const tag = combo(l, "tag", [0, 1, 2, 3, 4, 5, 6, 7], tr("tags").split("/"), key("tag"));
    tag.value = l.tag || 0;
    tag.onchange = () => {
      l.tag = +tag.value;
      changed(true);
    };
  }
  window.AlertStudio = {
    key,
    tr,
    animate,
    binding,
    shortcut,
    audioPicker,
    envelope,
    appearance,
    audio,
    labelOf,
    setTrack: (name) => {
      path = name;
    },
    track: () => path,
    sound: () => soundIndex,
    setSound: (i) => {
      soundIndex = i;
    },
    reset: () => {
      path = "opacity";
      soundIndex = 0;
    }
  };
})();
