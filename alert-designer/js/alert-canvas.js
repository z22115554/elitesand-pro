(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create(require("./alert-edits"), require("./alert-geometry"));
  else window.AlertCanvas = create(window.AlertEdits, window.AlertGeometry);
})(function(Edits, G) {
  "use strict";
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const round = (x) => Math.round(x * 1e3) / 1e3;
  const rad = Math.PI / 180, axes = ["x", "y"];
  const sizes = { x: 1920, y: 1080 };
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  const turn = (a) => ((a + 180) % 360 + 360) % 360 - 180;
  function rotateTracks(l, start, delta) {
    l.angle = round(turn((start.angle || 0) + delta));
    if (start.tracks?.angle) {
      l.tracks.angle = start.tracks.angle.map((f) => ({ ...f, value: round(clamp(f.value + delta, -1080, 1080)) }));
    }
  }
  function rotate(p, degrees) {
    const c = Math.cos(degrees * rad), s = Math.sin(degrees * rad);
    return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
  }
  function scaled(p, x, y = x) {
    return { x: p.x * x, y: p.y * y };
  }
  function envelope(box) {
    const c = Math.abs(Math.cos((box.angle || 0) * rad)), s = Math.abs(Math.sin((box.angle || 0) * rad));
    const w = box.w * c + box.h * s, h = box.h * c + box.w * s;
    return { x: box.x, y: box.y, w, h, angle: 0, left: box.x - w / 2, right: box.x + w / 2, top: box.y - h / 2, bottom: box.y + h / 2 };
  }
  function union(list) {
    if (!list.length) return null;
    const a = list.map(envelope);
    const lo = (k) => Math.min(...a.map((b2) => b2[k])), hi = (k) => Math.max(...a.map((b2) => b2[k]));
    const l = lo("left"), r = hi("right"), t = lo("top"), b = hi("bottom");
    return envelope({ x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t });
  }
  const sides = { x: ["left", "x", "right"], y: ["top", "y", "bottom"] };
  function arrange(boxes, cmd) {
    const group = union(boxes), list = boxes.map(envelope);
    const axis = ["spaceX", "left", "cx", "right"].includes(cmd) ? "x" : "y";
    const [a, , b] = sides[axis], result = boxes.map(() => ({ x: 0, y: 0 }));
    if (list.length < 2) return result;
    if (!cmd.startsWith("space")) {
      const prop = cmd === "cx" || cmd === "cy" ? axis : cmd;
      list.forEach((v, i) => {
        result[i][axis] = group[prop] - v[prop];
      });
      return result;
    }
    if (list.length < 3) return result;
    const order = list.map((_, i) => i).sort((i, j) => list[i][axis] - list[j][axis]);
    const size = list.reduce((n, v) => n + v[b] - v[a], 0);
    const gap = (list[order.at(-1)][b] - list[order[0]][a] - size) / (list.length - 1);
    let start = list[order[0]][b] + gap;
    for (const i of order.slice(1, -1)) {
      result[i][axis] = start - list[i][a];
      start += list[i][b] - list[i][a] + gap;
    }
    return result;
  }
  function snap(box, targets, delta, tolerance) {
    const move = { ...delta }, lines = {};
    for (const axis of axes) {
      let distance = tolerance;
      for (const target of targets[axis]) {
        for (const k of sides[axis]) {
          const shift = target - box[k];
          const error = Math.abs(shift - delta[axis]);
          if (error < distance) {
            distance = error;
            move[axis] = shift;
            lines[axis] = target;
          }
        }
      }
    }
    return { move, lines };
  }
  function mapping(local) {
    const a = local(1, 0), b = local(0, 1), det = a.x * b.y - a.y * b.x;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-10) return null;
    return {
      sign: Math.sign(det),
      local: (p) => ({ x: p.x * a.x + p.y * b.x, y: p.x * a.y + p.y * b.y }),
      world: (p) => ({ x: (p.x * b.y - p.y * b.x) / det, y: (p.y * a.x - p.x * a.y) / det })
    };
  }
  function pivot(l, pose) {
    const a = { x: (l.anchorX ?? 50) - 50, y: (l.anchorY ?? 50) - 50 };
    const raw = scaled(a, l.w / 100, l.h / 100);
    const sx = pose.scale * (l.flipX ? -1 : 1), sy = pose.scale * (l.flipY ? -1 : 1);
    return { raw, offset: rotate(scaled(raw, sx, sy), pose.angle), sx, sy };
  }
  function shiftPivot(l, pose, delta) {
    const p = pivot(l, pose);
    if (!p.sx || !p.sy) return null;
    const diff = rotate(delta, -pose.angle);
    const next = {
      anchorX: round(clamp((l.anchorX ?? 50) + 100 * diff.x / p.sx / l.w, -200, 300)),
      anchorY: round(clamp((l.anchorY ?? 50) + 100 * diff.y / p.sy / l.h, -200, 300))
    };
    const q = pivot({ ...l, ...next }, pose);
    return { ...next, move: sub(sub(q.offset, p.offset), sub(q.raw, p.raw)) };
  }
  function distanceScale(origin, start, delta) {
    const v = sub(start, origin);
    return Math.max(1e-3, 1 + (delta.x * v.x + delta.y * v.y) / Math.max(1, v.x * v.x + v.y * v.y));
  }
  const key = (name) => "alertDesign.canvas." + name;
  const tr = (name) => I18n.t(key(name));
  const position = (e, r) => ({ x: (e.clientX - r.left) * 1920 / r.width, y: (e.clientY - r.top) * 1080 / r.height });
  const valid = (box) => box?.visible !== false && box?.w > 0 && box?.h > 0;
  function line(parent, axis, value) {
    const item = document.createElement("i");
    item.dataset.axis = axis;
    item.style[axis === "x" ? "left" : "top"] = value / sizes[axis] * 100 + "%";
    parent.appendChild(item);
    return item;
  }
  function guides(api) {
    const { el, text, dialog } = api;
    const surface = el("surface"), port = el("viewport");
    const holders = text(surface, "div", "", "ad-user-guides");
    const marks = text(surface, "div", "", "ad-canvas-lines");
    const readout = text(port, "output");
    readout.id = "ad-guide-value";
    readout.hidden = true;
    let list = [], rulers = false, enabled = true, clear, paintId;
    function drag(e, axis, existing) {
      if (e.button !== 0 || api.read().playing) return;
      e.stopPropagation();
      e.preventDefault();
      const sender = e.currentTarget, rect = surface.getBoundingClientRect(), p = port.getBoundingClientRect();
      const item = existing || line(holders, axis, 0);
      item.classList.add("dragging");
      let value, remove = false;
      sender.setPointerCapture(e.pointerId);
      sender.onpointermove = (event) => {
        const a = event.clientX - p.x, b = event.clientY - p.y;
        value = Math.round(position(event, rect)[axis]);
        remove = value < 0 || value > sizes[axis] || (axis === "x" ? a : b) < 17;
        item.hidden = remove;
        item.style[axis === "x" ? "left" : "top"] = value / sizes[axis] * 100 + "%";
        readout.hidden = remove;
        readout.textContent = axis.toUpperCase() + " " + value;
        readout.style.left = clamp(a + 12, 0, p.width - 70) + "px";
        readout.style.top = clamp(b + 12, 0, p.height - 24) + "px";
      };
      sender.onpointercancel = () => {
        value = void 0;
      };
      sender.onlostpointercapture = () => {
        sender.onpointermove = sender.onlostpointercapture = sender.onpointercancel = null;
        readout.hidden = true;
        item.classList.remove("dragging");
        if (value === void 0 && !existing) {
          item.remove();
          return;
        }
        if (value === void 0) {
          item.hidden = false;
          item.style[axis === "x" ? "left" : "top"] = existing.guide.value / sizes[axis] * 100 + "%";
          return;
        }
        if (existing) list = list.filter((g) => g !== existing.guide);
        if (!remove && !list.some((g) => g.axis === axis && g.value === value)) list.push({ axis, value });
        rebuild();
      };
    }
    function rebuild() {
      holders.replaceChildren();
      holders.hidden = !rulers;
      if (clear) clear.disabled = !list.length;
      for (const guide2 of list) {
        const item = line(holders, guide2.axis, guide2.value);
        item.guide = guide2;
        item.title = guide2.axis.toUpperCase() + " " + guide2.value;
        item.onpointerdown = (e) => drag(e, guide2.axis, item);
        item.ondblclick = (e) => {
          e.stopPropagation();
          list = list.filter((g) => g !== guide2);
          rebuild();
        };
      }
    }
    const strips = axes.map((axis) => {
      const node = text(port, "canvas", "", "ad-ruler");
      node.id = "ad-ruler-" + axis;
      node.title = tr("guideTip");
      node.hidden = true;
      node.onpointerdown = (e) => drag(e, axis === "x" ? "y" : "x");
      return node;
    });
    function paint() {
      if (!rulers) return;
      cancelAnimationFrame(paintId);
      paintId = requestAnimationFrame(() => {
        const r = surface.getBoundingClientRect(), p = port.getBoundingClientRect();
        if (!r.width) return;
        const style = getComputedStyle(port);
        for (const [i, canvas] of strips.entries()) {
          const size = sizes[axes[i]], z = (i ? r.height : r.width) / size;
          const first = i ? r.y - p.y : r.x - p.x;
          const length = i ? p.height : p.width;
          canvas.width = 2 * (i ? 17 : length);
          canvas.height = 2 * (i ? length : 17);
          const c = canvas.getContext("2d");
          c.scale(2, 2);
          c.fillStyle = style.getPropertyValue("--text-dim");
          c.font = "10px system-ui";
          const step = [10, 20, 25, 50, 100, 200, 500, 1e3].find((n) => n * z > 48) || 1e3;
          for (let k = 0; k <= size * 5 / step; k++) {
            const v = k * step / 5, x = Math.round(first + z * v);
            if (x < 17 || x > length) continue;
            const depth = k % 5 ? 4 : 8;
            if (i) c.fillRect(17 - depth, x, depth, 1);
            else c.fillRect(x, 17 - depth, 1, depth);
            if (k % 5 === 0) {
              c.save();
              if (i) {
                c.translate(10, x - 3);
                c.rotate(-Math.PI / 2);
              } else c.translate(x + 3, 11);
              c.fillText(String(v), 0, 0);
              c.restore();
            }
          }
        }
      });
    }
    const observer = new ResizeObserver(paint);
    observer.observe(port);
    queueMicrotask(() => {
      const menu = dialog.querySelector(".ad-window-menu");
      if (!menu || !surface.isConnected) return;
      function check(k, value, hint, change) {
        const label = text(menu, "label", "", "ad-window-choice");
        const n = text(label, "input");
        n.type = "checkbox";
        n.checked = value;
        n.id = "ad-view-" + k;
        text(label, "span", tr(k));
        label.title = tr(hint);
        n.onchange = () => change(n.checked);
        return n;
      }
      check("snap", enabled, "snapTip", (value) => {
        enabled = value;
      });
      check("rulers", rulers, "guideTip", (value) => {
        rulers = value;
        for (const node of strips) node.hidden = !value;
        rebuild();
        paint();
      });
      clear = api.button(menu, key("clearGuides"), () => {
        list = [];
        rebuild();
      });
      clear.id = "ad-clear-guides";
      clear.disabled = !list.length;
    });
    function begin(exclude, box, rect) {
      if (!enabled || !valid(box)) return;
      const targets = { x: [], y: [] };
      if (rulers) for (const g of list) targets[g.axis].push(g.value);
      for (const axis of axes) targets[axis].push(sizes[axis] / 2, 0, sizes[axis]);
      for (const id of api.listKeys()) {
        if (id === "base" || exclude.has(id) || !api.isolated(id)) continue;
        const layer = api.point(id);
        if (!layer?.visible || !api.inRange(layer) || api.chain(layer).some((l) => !l.visible)) continue;
        const b = api.boxOf(id);
        if (!valid(b) || api.native(id) && !api.hit(id, b.x, b.y)) continue;
        const projected = envelope(b);
        for (const axis of axes) for (const k of sides[axis]) targets[axis].push(projected[k]);
      }
      return { targets, box: envelope(box), tolerance: 5 * 1920 / rect.width };
    }
    function guide(e, state, delta) {
      marks.replaceChildren();
      if (!state || e.altKey || !enabled) return delta;
      const { move, lines } = snap(state.box, state.targets, delta, state.tolerance);
      for (const [axis, v] of Object.entries(lines)) line(marks, axis, v);
      return move;
    }
    return {
      begin,
      guide,
      paint,
      end: () => marks.replaceChildren(),
      get: () => list.map((g) => ({ ...g })),
      restore(values) {
        list = (values || []).map((g) => ({ ...g }));
        rebuild();
        paint();
      },
      destroy() {
        cancelAnimationFrame(paintId);
        observer.disconnect();
      }
    };
  }
  function create(api, selection) {
    const { el, text, read, point, dialog, locked, changed, boxOf, layerPose } = api;
    const surface = el("surface"), port = el("viewport"), border = el("selection");
    const D = window.AlertDesign, Studio = window.AlertStudio;
    const grid = guides(api), handles = {};
    const corners = { nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1] };
    function handle(parent, k, node) {
      const h = node || text(parent, "i");
      h.id = "ad-" + (corners[k] ? k === "se" ? "resize" : "resize-" + k : k);
      h.classList.add("ad-canvas-handle");
      h.dataset.handle = k;
      h.title = tr(corners[k] ? "resize" : k === "anchor" ? "pivot" : k);
      h.setAttribute("aria-label", h.title);
      handles[k] = h;
      return h;
    }
    for (const [k, [u, v]] of Object.entries(corners)) {
      const h = handle(border, k, k === "se" ? el("resize") : null);
      Object.assign(h.style, { left: u > 0 ? "100%" : "0", top: v > 0 ? "100%" : "0", cursor: u === v ? "nwse-resize" : "nesw-resize" });
    }
    const rotateHandle = handle(border, "rotate");
    rotateHandle.style.left = "50%";
    const anchor = text(border, "i", "", "ad-canvas-pivot");
    handle(anchor, "anchor");
    let gesture, multiPivot, shown, context;
    function inverse(k) {
      const scene = api.scenePose() || { scale: 1, angle: 0 };
      const l = point(k), brush = l.effect === "paint", m = brush && api.matrix(k);
      const parents = brush ? [] : api.chain(l).reverse().map(api.parentPose);
      const base = (api.native(k) || api.parts.includes(k)) && read().design.base;
      const p = base && layerPose(base);
      return mapping((x, y) => {
        let d = scaled(rotate({ x, y }, -scene.angle), 1 / scene.scale);
        if (p) d = scaled(rotate(d, -p.angle), 1920 / (p.scale * base.w), 1080 / (p.scale * base.h));
        if (m) d = { x: d.x * m[0] + d.y * m[2], y: d.x * m[1] + d.y * m[3] };
        for (const parent of parents) d = G.vector(d.x, d.y, parent);
        return d;
      });
    }
    function visible(k) {
      const l = point(k);
      return l?.visible && api.inRange(l) && api.isolated(k) && valid(boxOf(k)) && !api.chain(l).some((p) => !p.visible);
    }
    const roots = () => selection.active() ? selection.roots().roots : [read().selected];
    function entry(k, copy = true) {
      const l = point(k), map = inverse(k);
      if (!map) return;
      const pose = layerPose(l) || { scale: 1, angle: l.angle };
      const start2 = copy ? structuredClone(l) : l;
      const style = window.AlertMotion.styleAt(start2, read().playhead, D.ease);
      const box = boxOf(k), center = boxOf(k, false);
      const origin = add(center, map.world(pivot(style, pose).offset));
      return { k, l, start: start2, style, pose, map, box, origin };
    }
    function sync(box) {
      const { design, selected, playing } = read();
      if (!design || !box) return;
      if (playing) {
        closeMenu();
        return;
      }
      const multi = selection.active();
      if (multi) {
        box = union(roots().filter(visible).map((k) => boxOf(k)));
        border.hidden = !box;
        if (!box) return;
        Object.assign(border.style, {
          left: box.x / 19.2 + "%",
          top: box.y / 10.8 + "%",
          width: box.w / 19.2 + "%",
          height: box.h / 10.8 + "%",
          transform: "translate(-50%,-50%)"
        });
      } else multiPivot = null;
      const disabled = border.hidden || !valid(box) || locked(point(selected));
      for (const node of Object.values(handles)) node.hidden = !!disabled;
      anchor.hidden = !!disabled || selected === "base";
      if (disabled) return;
      const origin = multi ? multiPivot || box : entry(selected, false)?.origin || box;
      shown = { box, origin, multi };
      const loc = rotate(sub(origin, box), -box.angle);
      anchor.style.left = 50 + loc.x * 100 / box.w + "%";
      anchor.style.top = 50 + loc.y * 100 / box.h + "%";
      const inset = box.y - Math.cos(box.angle * rad) * box.h / 2 < 76;
      rotateHandle.classList.toggle("inset", inset);
      rotateHandle.style.top = inset ? "18px" : "calc(-22 * var(--ad-pixel,1px))";
    }
    function beginSnap(rect, box) {
      const multi = selection.active();
      const ignore = new Set(multi ? selection.roots().all : [read().selected]);
      if (!multi && Number.isInteger(read().selected)) {
        for (const i of selection.roots().all) ignore.add(i);
      }
      const b = multi ? union(roots().filter(visible).map((k) => boxOf(k))) : box;
      return grid.begin(ignore, b, rect);
    }
    function assign(item, k, value) {
      const binding = Studio.binding(item.l, item.l, k, read().playhead, api.status);
      binding[k] = round(value);
    }
    function translate(item, d, multi, frame) {
      const v = item.map.local(d);
      if (multi) return Edits.translate(item.l, item.start, v.x, v.y);
      const { l, style } = item;
      for (const k of axes) {
        if (frame) frame.raw["d" + k] = round(clamp(frame.start["d" + k] + v[k], -sizes[k], sizes[k]));
        else {
          const range = l.effect === "paint" ? [-8e3, 8e3] : l.inside ? [-sizes[k], 2 * sizes[k]] : [0, sizes[k]];
          assign(item, k, clamp(style[k] + v[k], ...range));
        }
      }
    }
    function movePivot(item, d) {
      const shift = shiftPivot(item.style, item.pose, item.map.local(d));
      if (!shift) return;
      assign(item, "anchorX", shift.anchorX);
      assign(item, "anchorY", shift.anchorY);
      translate(item, item.map.world(shift.move), false);
    }
    function rotateAll(items, origin, by, multi, frame) {
      for (const item of items) {
        const angle = by * item.map.sign;
        if (multi) {
          rotateTracks(item.l, item.start, angle);
          const offset = sub(item.origin, origin);
          translate(item, sub(rotate(offset, by), offset), true);
        } else if (frame) frame.raw.turn = round(clamp(frame.start.turn + angle, -720, 720));
        else assign(item, "angle", item.l.tracks?.angle?.length ? clamp(item.style.angle + angle, -1080, 1080) : turn(item.style.angle + angle));
      }
    }
    function scaleAll(items, origin, factor, multi, frame) {
      let minimum = 0, maximum = Infinity;
      for (const item of items) {
        const v = frame ? frame.start.zoom : item.style.groupScale || 100;
        minimum = Math.max(minimum, 1 / v);
        maximum = Math.min(maximum, 400 / v);
      }
      const ratio = clamp(factor, minimum, maximum);
      for (const item of items) {
        if (multi) Edits.scale(item.l, item.start, ratio);
        else if (frame) frame.raw.zoom = round(frame.start.zoom * ratio);
        else assign(item, "groupScale", (item.style.groupScale || 100) * ratio);
        translate(item, scaled(sub(item.origin, origin), ratio - 1), multi, frame);
      }
    }
    function resize(item, g, delta, fixed, ratio, uniform) {
      const { style, l, origin, map } = item, { box } = g;
      const [ix, iy] = corners[g.kind];
      const d = rotate(delta, -box.angle);
      const anchor2 = rotate(sub(g.corner, fixed), -box.angle);
      const sx = uniform ? ratio : 1 + d.x / (Math.abs(anchor2.x) > 1 ? anchor2.x : box.w * ix);
      const sy = uniform ? ratio : 1 + d.y / (Math.abs(anchor2.y) > 1 ? anchor2.y : box.h * iy);
      const s = clamp(ratio, Math.max(12 / style.w, 12 / style.h), Math.min(3840 / style.w, 2160 / style.h));
      l.w = round(clamp(style.w * (uniform ? s : sx), 12, 3840));
      l.h = round(clamp(style.h * (uniform ? s : sy), 12, 2160));
      const relative = rotate(sub(origin, fixed), -box.angle);
      const movement = rotate(scaled(relative, l.w / style.w - 1, l.h / style.h - 1), box.angle);
      const adjust = sub(pivot({ ...style, w: l.w, h: l.h }, item.pose).raw, pivot(style, item.pose).raw);
      translate(item, sub(movement, map.world(adjust)), false);
    }
    function start(e) {
      const kind = e.target.dataset.handle;
      if (!kind || !shown || e.target.hidden || read().busy || read().playing) return false;
      const { box, origin, multi } = shown;
      const items = roots().filter((k) => !locked(point(k))).map((k) => entry(k)).filter(Boolean);
      if (!items.length) return false;
      const rect = surface.getBoundingClientRect(), at = position(e, rect);
      const raw = !multi && api.selectedFrame();
      const g = gesture = {
        kind,
        items,
        box,
        origin,
        rect,
        at,
        multi,
        id: e.pointerId,
        oldPivot: multiPivot,
        frame: raw && { raw, start: { ...raw } }
      };
      if (corners[kind]) {
        const [x, y] = corners[kind], half = rotate({ x: x * box.w / 2, y: y * box.h / 2 }, box.angle);
        g.corner = add(box, half);
        g.opposite = sub(box, half);
      }
      surface.focus({ preventScroll: true });
      surface.setPointerCapture(e.pointerId);
      e.preventDefault();
      return true;
    }
    function move(e) {
      const g = gesture;
      if (!g || g.cancelled || g.id !== e.pointerId) return;
      const { kind, items, origin, multi, frame } = g;
      const mouse = position(e, g.rect), d = sub(mouse, g.at);
      if (!g.moved && Math.hypot(d.x, d.y) < 0.1) return;
      const item = items[0];
      if (!g.moved && !multi) {
        g.newPiece = api.native(item.k) && !read().design.pieces[item.k];
        api.remember(item.k);
      }
      g.moved = true;
      if (kind === "anchor") {
        if (multi) multiPivot = add(origin, d);
        else movePivot(item, d);
      } else if (kind === "rotate") {
        const a = sub(g.at, origin), b = sub(mouse, origin);
        let by = turn((Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x)) / rad);
        if (e.shiftKey) {
          const base = multi ? 0 : g.box.angle;
          by = Math.round((base + by) / 15) * 15 - base;
        }
        rotateAll(items, origin, by, multi, frame);
      } else {
        const fixed = e.altKey ? origin : g.opposite;
        const ratio = distanceScale(fixed, g.corner, d);
        const { l, k } = item;
        const free = l.effect !== "component" && (l.effect !== "paint" || l.brush.kind === "rectangle") && !l.lock;
        if (!multi && !frame && (!Number.isInteger(k) || free)) resize(item, g, d, fixed, ratio, l.lock || e.shiftKey);
        else scaleAll(items, fixed, ratio, multi, frame);
        if (multi && g.oldPivot) multiPivot = add(fixed, scaled(sub(g.oldPivot, fixed), ratio));
      }
      if (!g.raf) g.raf = requestAnimationFrame(() => {
        g.raf = 0;
        if (g !== gesture) return;
        if (!multi || kind !== "anchor") api.post(items.map(({ k, l }) => {
          const { x, y, w, h, angle, anchorX, anchorY, groupScale, tracks } = l;
          return { key: k, ref: l.ref, box: { x, y, w, h, angle, anchorX, anchorY, groupScale, tracks, frame: frame?.raw } };
        }));
        api.bounds();
      });
    }
    function end() {
      const g = gesture;
      if (!g) return;
      gesture = null;
      cancelAnimationFrame(g.raf);
      if (g.cancelled) {
        api.bounds();
        return true;
      }
      if (g.moved) {
        if (g.multi && g.kind === "anchor") api.bounds();
        else changed(true);
      }
    }
    function cancel() {
      if (!gesture) return;
      const g = gesture;
      g.cancelled = true;
      cancelAnimationFrame(g.raf);
      for (const { l, start: start2 } of g.items) {
        for (const k of ["x", "y", "w", "h", "angle", "anchorX", "anchorY", "groupScale", "tracks"]) {
          if (Object.hasOwn(start2, k)) l[k] = start2[k];
          else delete l[k];
        }
      }
      if (g.frame) Object.assign(g.frame.raw, g.frame.start);
      if (g.newPiece) delete read().design.pieces[g.items[0].k];
      multiPivot = g.oldPivot;
      api.bounds();
      if (surface.hasPointerCapture(g.id)) surface.releasePointerCapture(g.id);
    }
    function batch(pane, top) {
      const wrap = text(pane, "div", "", "ad-row");
      text(wrap, "h4", tr("selection"));
      const select = text(pane, "select", "", "input");
      select.id = "ad-canvas-align";
      select.setAttribute("aria-label", tr("align"));
      select.add(new Option(tr("align"), ""));
      const commands = ["left", "cx", "right", "top", "cy", "bottom", "spaceX", "spaceY"];
      for (const k of commands) {
        const option = new Option(tr(k), k);
        option.disabled = top.length < (k.startsWith("space") ? 3 : 2);
        select.add(option);
      }
      select.onchange = () => {
        const cmd = select.value;
        select.value = "";
        if (!cmd) return;
        const items = top.map((k) => entry(k)).filter(Boolean);
        const moves = arrange(items.map((item) => item.box), cmd);
        items.forEach((item, i) => translate(item, moves[i], true));
        multiPivot = null;
        changed(true);
      };
    }
    function transform(cmd, value) {
      const items = roots().map((k) => entry(k)).filter(Boolean);
      const origin = multiPivot || union(items.map((v) => v.box));
      if (!origin) return;
      if (cmd === "scale") scaleAll(items, origin, value / 100, true);
      if (cmd === "rotate") rotateAll(items, origin, value, true);
    }
    function lettering(k) {
      const l = point(k);
      if (!l || locked(l)) return;
      const frame = api.selectedFrame();
      if (frame?.caption) return { target: frame, prop: "caption", max: 500 };
      const p = l.brush?.params;
      if (typeof p?.text === "string") {
        const map = l.brush.translations?.[I18n.current()];
        return { target: map && Object.hasOwn(map, "text") ? map : p, prop: "text", max: 1e3 };
      }
      if (["ticker", "badge"].includes(l.effect)) return { target: l, prop: "text", max: 180 };
      const target = api.textSettings(k, l);
      if (target) return { target, prop: "text", max: 500, original: true };
    }
    function fit(node, x, y, r) {
      const box = node.getBoundingClientRect();
      node.style.left = clamp(x, r.left + 4, r.right - box.width - 4) + "px";
      node.style.top = clamp(y, r.top + 4, r.bottom - box.height - 4) + "px";
    }
    function edit(k) {
      const info = lettering(k);
      if (!info) return;
      const { target, prop, max } = info, box = boxOf(k), r = surface.getBoundingClientRect(), clip = port.getBoundingClientRect();
      const modal = text(dialog, "dialog", "", "ad-confirm");
      modal.id = "ad-canvas-dialog";
      modal.setAttribute("aria-label", tr("editText"));
      const area = text(modal, "textarea", "", "input");
      area.id = "ad-canvas-text";
      area.rows = 2;
      area.maxLength = max;
      area.value = target[prop] || "";
      area.setAttribute("aria-label", tr("editText"));
      const actions = text(modal, "div", "", "ad-vars");
      function finish() {
        modal.close();
        if (area.value === target[prop] || point(k) == null) return;
        api.remember(k);
        target[prop] = area.value;
        if (info.original) target.originalText = false;
        changed(true);
      }
      api.button(actions, key("cancel"), () => modal.close());
      api.button(actions, key("finish"), finish, true);
      modal.oncancel = (e) => e.stopPropagation();
      modal.onclose = () => modal.remove();
      modal.onkeydown = (e) => {
        e.stopPropagation();
        if (e.target === area && e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          finish();
        }
      };
      modal.onpointerdown = (e) => {
        if (e.target !== modal) return;
        const b = modal.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) finish();
      };
      const width = clamp(box.w * r.width / 1920 + 24, Math.min(245, clip.width - 8), Math.min(640, clip.width - 8));
      modal.style.width = width + "px";
      modal.showModal();
      fit(modal, r.x + box.x * r.width / 1920 - width / 2, r.y + box.y * r.height / 1080 - 30, clip);
      area.focus({ preventScroll: true });
      area.select();
    }
    function closeMenu() {
      context?.remove();
      context = null;
    }
    function menu(e) {
      if (!read().design || read().playing || read().busy || gesture) return;
      e.preventDefault();
      closeMenu();
      const { x, y } = position(e, surface.getBoundingClientRect());
      const hits = api.listKeys().filter((k2) => k2 !== "base" && !locked(point(k2)) && api.isolated(k2) && api.hit(k2, x, y));
      const target = hits.find((k2) => selection.chosen(k2)) ?? (hits.includes(read().selected) ? read().selected : hits[0]);
      if (target != null && !selection.chosen(target) && target !== read().selected) api.select(target, false);
      const k = read().selected;
      context = text(dialog, "div", "", "ad-window-menu");
      context.id = "ad-canvas-menu";
      context.setAttribute("role", "menu");
      context.setAttribute("aria-label", tr("menu"));
      const multi = selection.active();
      function option(id, action, disabled = false, work = false) {
        const b = api.button(context, work ? "alertDesign.work." + id : key(id), () => {
          closeMenu();
          surface.focus({ preventScroll: true });
          action();
        });
        b.setAttribute("role", "menuitem");
        b.disabled = disabled;
      }
      if (target != null) {
        if (!multi && lettering(k)) option("editText", () => edit(k));
        if (Number.isInteger(k)) {
          for (const cmd of ["copy", "cut", "clone"]) option(cmd, () => selection.action(cmd), false, true);
          const creation = api.button(context, "alertDesign.creation.title", () => {
            closeMenu();
            api.creation();
          });
          creation.setAttribute("role", "menuitem");
          if (multi && api.group) option("group", api.group);
          else for (const cmd of ["front", "back"]) option(cmd, () => el(cmd).click(), el(cmd).disabled);
        }
        if (!multi && (point(k).anchorX != null || point(k).anchorY != null)) option("origin", () => {
          const item = entry(k);
          if (item) {
            api.remember(k);
            movePivot(item, scaled(item.map.world(pivot(item.style, item.pose).offset), -1));
            changed(true);
          }
        });
        if (Number.isInteger(k)) {
          text(context, "hr");
          for (const id of ["pin", "hide"]) option(id, () => {
            for (const index of selection.keys()) {
              if (id === "pin") point(index).pinned = true;
              else point(index).visible = false;
            }
            changed(true);
          });
          option("remove", () => el("remove").click(), false, true);
        }
        text(context, "hr");
      }
      option("paste", () => selection.action("paste"), !selection.hasClipboard(), true);
      option("addText", () => dialog.querySelector('[data-action="addText"]').click());
      fit(context, e.clientX, e.clientY, dialog.getBoundingClientRect());
      context.querySelector("button:enabled")?.focus({ preventScroll: true });
    }
    function dismiss(e) {
      if (context && !context.contains(e.target)) closeMenu();
    }
    function keyboard(e) {
      if (gesture && e.key === "Escape") {
        e.preventDefault();
        cancel();
        return;
      }
      if (!context) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
        surface.focus({ preventScroll: true });
      } else if (["ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        const options = [...context.querySelectorAll("button:enabled")], n = options.length;
        options[(options.indexOf(document.activeElement) + (e.key === "ArrowUp" ? -1 : 1) + n) % n]?.focus();
      }
    }
    surface.addEventListener("dblclick", (e) => {
      if (!read().design || read().playing || read().busy || e.target !== surface) return;
      const p = position(e, surface.getBoundingClientRect());
      if (selection.active()) {
        const found = api.listKeys().find((k) => selection.chosen(k) && api.hit(k, p.x, p.y));
        if (found == null) return;
        api.select(found, false);
      }
      const id = read().selected;
      if (api.hit(id, p.x, p.y) && !selection.active()) edit(id);
    });
    surface.addEventListener("pointercancel", cancel);
    surface.addEventListener("contextmenu", menu);
    dialog.addEventListener("pointerdown", dismiss, true);
    dialog.addEventListener("focusin", dismiss, true);
    dialog.addEventListener("keydown", keyboard, true);
    return {
      start,
      move,
      end,
      sync,
      batch,
      transform,
      beginSnap,
      guide: grid.guide,
      clear: grid.end,
      translatePivot: (d) => {
        if (multiPivot) multiPivot = add(multiPivot, d);
      },
      viewport: grid.get,
      restore: grid.restore,
      paint: grid.paint,
      reset: () => {
        multiPivot = null;
        closeMenu();
      },
      destroy() {
        grid.destroy();
        closeMenu();
        dialog.removeEventListener("pointerdown", dismiss, true);
        dialog.removeEventListener("focusin", dismiss, true);
        dialog.removeEventListener("keydown", keyboard, true);
      }
    };
  }
  return { create, envelope, union, arrange, snap, mapping, pivot, shiftPivot, distanceScale, turn, rotateTracks };
});
