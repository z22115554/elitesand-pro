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
