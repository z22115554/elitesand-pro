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
