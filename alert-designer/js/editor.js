// js/alert-geometry.js
(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertGeometry = factory();
})(function() {
  "use strict";
  const EPS = 1e-8;
  function points(l) {
    if (l.shape === "poly" && Array.isArray(l.points) && l.points.length >= 3 && l.points.length <= 20 && l.points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) {
      return l.points.map(([x, y]) => [x, y]);
    }
    if (l.shape === "panel" || l.shape === "slant") {
      const a = l.slant || 0, b = l.slantRight || 0;
      return [
        [Math.max(0, -a), 0],
        [100 - Math.max(0, b), 0],
        [100 + Math.min(0, b), 100],
        [Math.max(0, a), 100]
      ];
    }
    return [[0, 0], [100, 0], [100, 100], [0, 100]];
  }
  function clip(l) {
    if (l.shape === "none") return "none";
    if (l.shape === "ellipse") return "ellipse(50% 50% at 50% 50%)";
    if (l.shape === "scope") return "circle(closest-side at 50% 50%)";
    if (l.shape === "panel" || l.shape === "slant" || l.shape === "poly") {
      const rule = l.shape === "poly" ? "evenodd, " : "";
      return "polygon(" + rule + points(l).map(([x, y]) => x + "% " + y + "%").join(", ") + ")";
    }
    return "inset(0)";
  }
  function contains(l, u, v) {
    const { w, h } = l;
    if (!(w > 0 && h > 0 && Math.abs(u) <= w / 2 + EPS && Math.abs(v) <= h / 2 + EPS)) return false;
    if (l.shape === "scope") return Math.hypot(u, v) <= Math.min(w, h) / 2 + EPS;
    if (l.shape === "ellipse") return Math.hypot(u / w, v / h) <= 0.5 + EPS;
    if (l.shape !== "panel" && l.shape !== "slant" && l.shape !== "poly") return true;
    const x = (u / w + 0.5) * 100, y = (v / h + 0.5) * 100;
    const vertices = points(l);
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [ax, ay] = vertices[j], [bx, by] = vertices[i];
      const dx = bx - ax, dy = by - ay;
      if (Math.abs((x - ax) * dy - (y - ay) * dx) <= EPS * Math.hypot(dx, dy) && x >= Math.min(ax, bx) - EPS && x <= Math.max(ax, bx) + EPS && y >= Math.min(ay, by) - EPS && y <= Math.max(ay, by) + EPS) return true;
      if (ay > y !== by > y && x < ax + dx * (y - ay) / dy) inside = !inside;
    }
    return inside;
  }
  function axes(parent) {
    const a = (parent.angle || 0) * Math.PI / 180;
    return {
      c: Math.cos(a),
      s: Math.sin(a),
      scale: parent.scale ?? 1,
      fx: parent.flipX ? -1 : 1,
      fy: parent.flipY ? -1 : 1
    };
  }
  function world(box, parent) {
    if (!parent) return { ...box };
    const { c, s, scale, fx, fy } = axes(parent);
    const dx = (box.x - parent.w / 2) * scale * fx, dy = (box.y - parent.h / 2) * scale * fy;
    return {
      ...box,
      x: parent.x + dx * c - dy * s,
      y: parent.y + dx * s + dy * c,
      w: box.w * scale,
      h: box.h * scale,
      angle: (parent.angle || 0) + fx * fy * (box.angle || 0),
      flipX: !!box.flipX !== !!parent.flipX,
      flipY: !!box.flipY !== !!parent.flipY
    };
  }
  function vector(dx, dy, parent) {
    if (!parent) return { x: dx, y: dy };
    const { c, s, scale, fx, fy } = axes(parent);
    if (!scale) return { x: 0, y: 0 };
    return { x: (dx * c + dy * s) * fx / scale, y: (dy * c - dx * s) * fy / scale };
  }
  function inverse(x, y, parent) {
    if (!parent) return { x, y };
    const shift = vector(x - parent.x, y - parent.y, parent);
    return { x: shift.x + parent.w / 2, y: shift.y + parent.h / 2 };
  }
  return { points, clip, contains, world, inverse, vector };
});

;
// js/alert-controls.js
(function() {
  "use strict";
  const D = window.AlertDesign;
  const key = (name) => "alertDesign.edit." + name;
  const tracks = Array.from({ length: 8 }, (_, i) => i + 1);
  const cap = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  let slotIndex = 0, cueIndex = 0;
  function inspector(api) {
    const {
      pane,
      l,
      design,
      text,
      t,
      input,
      options,
      row,
      check,
      button,
      num,
      combo,
      color,
      stringField,
      changed,
      seek,
      playhead,
      label,
      setTime,
      scrub,
      upload,
      accept,
      layerName,
      mount,
      canContain,
      resolve,
      redraw,
      style,
      toolLabel,
      select
    } = api;
    const tr = (k) => t(key(k));
    const heading = (k) => text(pane, "h4", tr(k));
    const note = (k) => text(pane, "p", tr(k), "ad-note");
    const dial = (obj, k, lo, hi, step = 1, title = k) => num(obj, k, lo, hi, step, pane, tr(title));
    const menu = (obj, k, list, title = k) => combo(obj, k, list, list.map(tr), key(title));
    function switchMenu(control, obj, prop, fn) {
      control.onchange = () => {
        obj[prop] = control.value;
        if (fn) fn(control.value);
        changed(true);
      };
    }
    function action(parent, name, fn, active = false) {
      const b = button(parent, key(name), fn, active);
      b.dataset.action = name;
      return b;
    }
    function choose(parent, id, title, items, fn) {
      const s = text(parent, "select", "", "input");
      s.setAttribute("aria-label", tr(title));
      s.id = "ad-" + id;
      options(s, [["", tr(title)], ...items], "");
      s.onchange = () => {
        if (s.value) fn(s.value);
      };
      return s;
    }
    function graph(id, title) {
      const canvas = text(pane, "canvas", "", "ad-graph");
      canvas.id = "ad-" + id;
      canvas.width = 560;
      canvas.height = 268;
      canvas.setAttribute("aria-label", tr(title));
      const ctx = canvas.getContext("2d");
      const css = getComputedStyle(pane);
      const ink = css.getPropertyValue("--accent").trim() || "#efb744";
      const line = css.getPropertyValue("--border-strong").trim() || "#756b5c";
      ctx.scale(2, 2);
      function clear() {
        ctx.clearRect(0, 0, 280, 134);
        ctx.lineWidth = 1;
        ctx.strokeStyle = line;
        ctx.beginPath();
        for (let i = 0; i <= 4; i++) {
          ctx.moveTo(12 + i * 64, 12);
          ctx.lineTo(12 + i * 64, 122);
          ctx.moveTo(12, 12 + i * 27.5);
          ctx.lineTo(268, 12 + i * 27.5);
        }
        ctx.stroke();
      }
      function dot(x, y, r = 5) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = ink;
        ctx.fill();
      }
      function cursor(e) {
        const b = canvas.getBoundingClientRect();
        return [(e.clientX - b.left) * 280 / b.width, (e.clientY - b.top) * 134 / b.height];
      }
      return { canvas, ctx, ink, line, clear, dot, cursor };
    }
    function pair(parent, id, title, values, index, lo, hi, step, paint) {
      const r = text(parent, "label", "", "ad-row ad-number");
      text(r, "span", title);
      const n = input(r, "number", values[index], title);
      Object.assign(n, { id: "ad-" + id, min: lo, max: hi, step });
      scrub(n);
      n.oninput = () => {
        if (n.value === "") return;
        values[index] = cap(+n.value, lo, hi);
        paint();
        changed();
      };
      n.onchange = () => {
        n.value = values[index];
      };
      return n;
    }
    function curve(o, prop = "curve", title = "curve") {
      const list = prop === "curve" ? D.curves : D.curves.filter((v) => v !== "bezier" && v !== "hold");
      const choices = list.map((k) => ["linear", "hold", "smooth"].includes(k) ? t(k) : tr(k));
      const s = combo(o, prop, list, choices, title === "curve" ? "curve" : key(title));
      if (prop !== "curve") return;
      switchMenu(s, o, prop, (k) => {
        if (k === "bezier") o.handles = D.bezier(o.handles);
      });
      if (o.curve !== "bezier") return;
      const h = o.handles, { canvas, ctx, ink, clear, dot, cursor } = graph("curve", "bezier");
      const height = Math.max(1.65, Math.abs(h[1] - 0.5) * 2, Math.abs(h[3] - 0.5) * 2);
      const y = (v) => 67 + (0.5 - v) * 110 / height;
      const points = () => [[12 + 256 * h[0], y(h[1])], [12 + 256 * h[2], y(h[3])]];
      function paint() {
        clear();
        const [a, b] = points();
        ctx.beginPath();
        ctx.moveTo(12, y(0));
        ctx.lineTo(...a);
        ctx.moveTo(268, y(1));
        ctx.lineTo(...b);
        ctx.lineWidth = 1;
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(12, y(0));
        ctx.bezierCurveTo(...a, ...b, 268, y(1));
        ctx.stroke();
        dot(...a);
        dot(...b);
      }
      const matrix = text(pane, "div", "", "ad-matrix");
      const fields = ["X1", "Y1", "X2", "Y2"].map((label2, i) => pair(matrix, "curve-" + i, label2, h, i, i % 2 ? -2 : 0, i % 2 ? 3 : 1, 0.01, paint));
      paint();
      canvas.onpointerdown = (e) => {
        const [x0, y0] = cursor(e), [a, b] = points();
        const dist = (q) => Math.hypot(q[0] - x0, q[1] - y0);
        const i = dist(a) < dist(b) ? 0 : 2;
        canvas.setPointerCapture(e.pointerId);
        canvas.onpointermove = (event) => {
          const [x, v] = cursor(event);
          h[i] = +cap((x - 12) / 256, 0, 1).toFixed(2);
          h[i + 1] = +cap(0.5 + (67 - v) * height / 110, -2, 3).toFixed(2);
          fields.forEach((field, k) => field.value = h[k]);
          paint();
          changed();
        };
      };
      canvas.onlostpointercapture = () => {
        canvas.onpointermove = null;
      };
    }
    function polygon() {
      const vertices = l.points;
      const { canvas, ctx, ink, clear, dot, cursor } = graph("path", "mask");
      let index = 0;
      const coords = () => vertices.map(([x, y]) => [12 + x * 2.56, 12 + y * 1.1]);
      const bar = text(pane, "div", "", "ad-row ad-polybar");
      const indexMenu = text(bar, "select", "", "input");
      indexMenu.setAttribute("aria-label", tr("vertex"));
      indexMenu.onchange = () => {
        index = +indexMenu.value;
        redrawPoints();
      };
      const insert = action(bar, "insertPoint", () => {
        const a = vertices[index], b = vertices[(index + 1) % vertices.length];
        vertices.splice(++index, 0, a.map((v, k) => +((v + b[k]) / 2).toFixed(2)));
        redrawPoints();
        changed();
      });
      const remove = action(bar, "removePoint", () => {
        vertices.splice(index, 1);
        index = Math.max(0, index - 1);
        redrawPoints();
        changed();
      });
      const matrix = text(pane, "div", "", "ad-matrix");
      let fields = [];
      function paint() {
        clear();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const pts = coords();
        pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = ink;
        ctx.fill("evenodd");
        ctx.globalAlpha = 1;
        ctx.stroke();
        pts.forEach(([x, y], i) => dot(x, y, i === index ? 6 : 3.5));
      }
      function redrawPoints() {
        options(indexMenu, vertices.map((v, i) => [i, tr("vertex") + " " + (i + 1)]), index);
        matrix.replaceChildren();
        fields = ["X %", "Y %"].map((name, i) => pair(matrix, "vertex-" + i, name, vertices[index], i, 0, 100, 0.1, paint));
        remove.disabled = vertices.length <= 3;
        insert.disabled = vertices.length >= 20;
        paint();
      }
      canvas.onpointerdown = (e) => {
        const [x, y] = cursor(e);
        let distance = Infinity;
        coords().forEach(([a, b], i) => {
          const d = Math.hypot(a - x, b - y);
          if (d < distance) {
            index = i;
            distance = d;
          }
        });
        redrawPoints();
        canvas.setPointerCapture(e.pointerId);
        canvas.onpointermove = (event) => {
          const [u, v] = cursor(event);
          const point = vertices[index];
          point[0] = +cap((u - 12) / 2.56, 0, 100).toFixed(1);
          point[1] = +cap((v - 12) / 1.1, 0, 100).toFixed(1);
          fields.forEach((f, i) => f.value = point[i]);
          paint();
          changed();
        };
      };
      canvas.onlostpointercapture = () => {
        canvas.onpointermove = null;
      };
      redrawPoints();
    }
    function members() {
      dial(l, "groupScale", 1, 400);
      const entries = design.layers.map((child, index) => ({ child, index })).filter(({ child }) => child.inside === l.group || child.inside === l.inside && canContain(l, child));
      const body = text(pane, "details", "", "ad-members");
      text(body, "summary", tr("members") + " · " + entries.filter(({ child }) => child.inside === l.group).length);
      for (const { child, index } of entries.reverse()) {
        const title = layerName(index);
        const r = text(body, "label", "", "ad-member");
        const toggle = input(r, "checkbox", "", title);
        toggle.checked = child.inside === l.group;
        toggle.dataset.member = index;
        text(r, "span", title);
        toggle.onchange = () => {
          mount(child, toggle.checked ? l : design.layers.find((v) => v.group === l.inside) || null, true);
          changed(true);
          const next = pane.querySelector(".ad-members");
          if (next) next.open = true;
        };
      }
    }
    function particleControls() {
      const p = l.particles;
      switchMenu(menu(p, "kind", D.particleKinds, "grain"), p, "kind", (kind) => {
        if (kind === "image") l.icon = "xmas10_star";
        else {
          l.icon = "";
          l.asset = "";
        }
      });
      if (p.kind === "image") {
        const icons = l.icon === "custom" ? ["custom", ...D.icons] : D.icons;
        switchMenu(combo(l, "icon", icons, icons.map(toolLabel), "alertDesign.tool.icon"), l, "icon", () => {
          if (l.icon !== "custom") l.asset = "";
        });
        button(pane, "swapArt", () => upload(accept, (file) => {
          l.asset = file.asset;
          l.icon = "custom";
          changed(true);
        }));
      }
      switchMenu(menu(p, "mode", ["continuous", "burst"], "emit"), p, "mode");
      dial(l, "count", 1, 240, 1, "quantity");
      dial(p, "life", 0.05, 30, 0.05, "lifetime");
      if (p.mode === "burst") dial(p, "interval", 0, 30, 0.05);
      num(l, "rate", 0.1, 5, 0.1, pane, toolLabel("rate"));
      if (p.kind !== "image") {
        check(l, "multi", "alertDesign.tool.multi", true);
        if (!l.multi) {
          color("color", l, key("startTint"));
          color("color2", l, key("endTint"));
        }
      }
      menu(p, "blend", ["normal", "add"], "mix").id = "ad-prop-particle-blend";
      heading("origin");
      for (const k of ["originX", "originY", "spreadX", "spreadY"]) dial(p, k, 0, 100, 0.1);
      for (const [k, lo, hi] of [
        ["direction", -360, 360],
        ["cone", 0, 360],
        ["velocity", 0, 3600],
        ["gravity", -4e3, 4e3],
        ["wind", -4e3, 4e3],
        ["spin", -1440, 1440],
        ["size", 1, 480],
        ["sizeEnd", 0, 480],
        ["vary", 0, 100],
        ["fade", 0, 100],
        ["seed", 1, 9999]
      ]) {
        dial(p, k, lo, hi);
      }
    }
    function stack() {
      if (typeof api.selected !== "number") return note("pickLayer");
      text(pane, "h4", label());
      const list = l.stack || [];
      const available = D.stackKinds.filter((kind2) => kind2 !== "trail" || !list.some((s) => s.kind === "trail"));
      const plus = choose(pane, "stack-add", "stackAdd", available.map((k) => [k, tr(k)]), (kind2) => {
        l.stack = list;
        slotIndex = list.push(D.effectSlot({ kind: kind2 })) - 1;
        changed(true);
      });
      plus.disabled = list.length >= D.limits.stack;
      if (!list.length) return note("stackHint");
      slotIndex = cap(slotIndex, 0, list.length - 1);
      const bar = text(pane, "div", "", "ad-stack-list");
      list.forEach((s, i) => {
        const b = text(bar, "button", i + 1 + "　" + tr(s.kind), "btn btn-sm " + (slotIndex === i ? "btn-primary" : "btn-ghost"));
        b.type = "button";
        b.dataset.slot = i;
        b.style.opacity = s.enabled ? 1 : 0.58;
        b.onclick = () => {
          slotIndex = i;
          redraw();
        };
      });
      const slot = list[slotIndex];
      const actions = text(pane, "div", "", "ad-actions");
      const remap = (convert) => {
        if (!l.tracks) return;
        const next = {};
        for (const [name, keys] of Object.entries(l.tracks)) {
          const [group, index, prop] = name.split(".");
          if (group !== "stack") next[name] = keys;
          else {
            const id = convert(+index);
            if (id !== null) next["stack." + id + "." + prop] = keys;
          }
        }
        l.tracks = next;
      };
      const shift = (d) => {
        const other = slotIndex + d;
        remap((i) => i === slotIndex ? other : i === other ? slotIndex : i);
        [list[slotIndex], list[other]] = [list[other], slot];
        slotIndex = other;
        changed(true);
      };
      button(actions, "front", () => shift(-1)).disabled = slotIndex === 0;
      button(actions, "back", () => shift(1)).disabled = slotIndex === list.length - 1;
      button(actions, "common.delete", () => {
        remap((i) => i === slotIndex ? null : i > slotIndex ? i - 1 : i);
        list.splice(slotIndex, 1);
        changed(true);
      });
      check(slot, "enabled", key("enabled"));
      const kind = slot.kind;
      if (["outline", "glow", "shadow", "trail", "hue"].includes(kind)) {
        check(slot, "cycle", key("cycle"), true);
        if (slot.cycle) num(l, "period", 0.5, 12, 0.1);
        else if (kind !== "hue") color("color", slot);
      }
      if (kind !== "trail") {
        const limit = { outline: 32, glow: 60, shadow: 60, blur: 40, split: 120, hue: 360 }[kind] || 400;
        dial(slot, "amount", 0, limit, 1, kind);
      }
      if (kind === "trail") {
        dial(slot, "copies", 1, 8);
        dial(slot, "spacing", 0.01, 0.5, 0.01, "trailGap");
      }
      if (kind === "trail" || kind === "shadow") {
        num(slot, "dx", -600, 600);
        num(slot, "dy", -600, 600);
      }
      num(slot, "opacity", 0, 100);
      num(slot, "delay", 0, design.duration, 0.01);
      num(slot, "end", 0, design.duration, 0.01);
    }
    function channel(obj, allowOff = false) {
      const ids = allowOff ? [0, ...tracks] : tracks;
      const choices = ids.map((i) => i ? tr("channel") + " " + i : t("none"));
      const control = combo(obj, "track", ids, choices, key("link"));
      control.onchange = () => {
        obj.track = +control.value;
        if (allowOff) l.link = obj.track ? obj : void 0;
        changed(true);
      };
    }
    function links() {
      const sync = l.link || D.link({});
      channel(sync, true);
      if (!sync.track) return;
      if (l.type === "text" || ["badge", "ticker"].includes(l.effect)) check(sync, "lettering", key("followText"));
      check(sync, "paint", key("followColor"), true);
      if (sync.paint && design.cues.some((c) => c.track === sync.track && ["rainbow", "cycle", "pulse"].includes(c.colorFx))) {
        num(l, "period", 0.5, 12, 0.1);
      }
      check(sync, "bounce", key("popWith"));
      check(sync, "restart", key("replay"));
      if (!design.cues.some((c) => c.track === sync.track)) note("noCues");
    }
    function impact(o) {
      dial(o, "kick", 0, 180);
      dial(o, "push", -60, 180);
      dial(o, "flash", 0, 100);
      color("flashColor", o, key("flashColor"));
      dial(o, "life", 0.04, 6, 0.01, "impactLife");
    }
    function camera(frame) {
      const matrix = text(pane, "div", "", "ad-matrix");
      for (const [name, min, max] of [["dx", -1920, 1920], ["dy", -1080, 1080], ["zoom", 1, 400], ["turn", -720, 720]]) {
        num(frame, name, min, max, 1, matrix, t(name), false);
      }
      dial(frame, "shake", 0, 80, 1, "shake");
      dial(frame, "frequency", 1, 60);
      heading("impact");
      impact(frame);
    }
    function cues() {
      const list = design.cues;
      const panel = text(pane, "div", "", "ad-row ad-key-head");
      const at = input(panel, "number", playhead.toFixed(2), t("cursor"));
      Object.assign(at, { id: "ad-cue-at", step: 0.01, min: 0, max: design.duration });
      const add = action(panel, "addCue", () => {
        const time = cap(+at.value || 0, 0, design.duration);
        const track = list[cueIndex]?.track || l.link?.track || 1;
        cueIndex = list.push(D.cue({ at: time, track }, design.duration)) - 1;
        setTime(time);
        changed(true);
      });
      add.disabled = list.length >= D.limits.cues;
      if (!list.length) return note("cueHelp");
      cueIndex = cap(cueIndex, 0, list.length - 1);
      const buttons = text(pane, "div", "", "ad-vars ad-key-list");
      buttons.id = "ad-cue-list";
      const times = resolve();
      const when = (c2) => times.find((v) => v.item === c2)?.at;
      for (const [i, c2] of [...list.entries()].sort((a, b) => a[1].at - b[1].at)) {
        const mark = when(c2);
        const time = c2.trigger === "time" ? c2.at.toFixed(2) : String(c2.value) + (c2.trigger === "percent" ? "%" : "");
        const n = text(buttons, "button", c2.track + " · " + (c2.label || time), "btn btn-sm btn-ghost");
        n.type = "button";
        n.title = c2.label + " " + time;
        n.dataset.cue = i;
        n.classList.toggle("ad-key-current", cueIndex === i);
        n.onclick = () => {
          cueIndex = i;
          seek(mark ?? c2.at);
        };
      }
      const c = list[cueIndex];
      const bar = text(pane, "div", "", "ad-actions");
      action(bar, "jump", () => seek(when(c) ?? c.at));
      button(bar, "copy", () => {
        cueIndex = list.push({ ...c, at: cap(+(c.at + 0.25).toFixed(2), 0, design.duration) }) - 1;
        setTime(list[cueIndex].at);
        changed(true);
      }).disabled = list.length >= D.limits.cues;
      button(bar, "common.delete", () => {
        list.splice(cueIndex, 1);
        changed(true);
      });
      stringField(c, "label", 36, key("cueName"));
      channel(c);
      const numeric = design.layers.filter((layer) => layer.type === "text" && layer.countUp && /\{(count|viewers|months)\}/.test(layer.text));
      const use = (layer) => {
        if (!layer) return;
        if (!layer.uid) {
          let id = 1;
          while (design.layers.some((v) => v.uid === id) || design.cues.some((v) => v.source === id)) id++;
          layer.uid = id;
        }
        c.source = layer.uid;
      };
      switchMenu(menu(c, "trigger", ["time", "value", "percent"], "trigger"), c, "trigger", (v) => {
        if (v !== "time" && !numeric.some((layer) => layer.uid === c.source)) use(numeric[0]);
      });
      if (c.trigger === "time") {
        dial(c, "at", 0, design.duration, 0.01, "second");
        const time = pane.querySelector("#ad-prop-at");
        const update = time.oninput;
        time.oninput = () => {
          setTime(cap(+time.value, 0, design.duration));
          update();
        };
      } else {
        const source = text(row(pane, key("counterLayer")), "select", "", "input");
        source.id = "ad-prop-source";
        const values = numeric.map((layer) => [design.layers.indexOf(layer), layerName(design.layers.indexOf(layer))]);
        const index = design.layers.findIndex((v) => v.uid && v.uid === c.source);
        options(source, [["", tr("pickCounter")], ...values], index < 0 ? "" : index);
        source.onchange = () => {
          if (source.value === "") c.source = 0;
          else use(design.layers[+source.value]);
          changed(true);
        };
        if (!numeric.length) note("needCount");
        dial(c, "value", 0, c.trigger === "percent" ? 100 : 9999999, 1, "threshold");
        const pos = when(c);
        const info = text(pane, "p", pos == null ? tr("notReached") : pos.toFixed(2) + " s", "ad-note");
        const display = () => {
          const mark = resolve().find((v) => v.item === c)?.at;
          info.textContent = mark == null ? tr("notReached") : mark.toFixed(2) + " s";
          if (mark != null) seek(mark);
        };
        pane.querySelector("#ad-prop-value").addEventListener("change", display);
      }
      stringField(c, "caption", 160, "alertDesign.tool.keyText", false, true);
      combo(c, "face", ["", ...D.finishes], [t("original"), ...D.finishes.map(toolLabel)], "alertDesign.tool.finish");
      switchMenu(combo(c, "colorFx", D.colorFx), c, "colorFx");
      if (c.colorFx === "tint") color("tone", c);
      dial(c, "pop", -90, 300);
      heading("impact");
      impact(c);
      note("cueHelp");
    }
    return { curve, polygon, members, particleControls, stack, camera, links, cues, dial, menu };
  }
  window.AlertControls = { inspector, selectCue(index) {
    cueIndex = index;
  }, reset() {
    slotIndex = cueIndex = 0;
  } };
})();

;
// js/alert-studio.js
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
    for (const name of ["particles", "letters", "field", "grade", "gradient"]) {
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
    if (p.startsWith("brush.params.")) return window.AlertBrushControls.label(l.brush.kind, p.slice(13));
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
      curve(k);
    }
    if (list.length > 1) button(pane, "clearKeys", async () => {
      if (await api.ask("clearKeys")) commit([]);
    });
  }
  function animate(api) {
    const { l, pane, options, row, text, t, changed, selectTrack, num, button, heading, check, design, playhead, note } = api;
    const names = [...M.fields.keys()].filter((k) => M.get(l, k) != null || k === "anchorX" || k === "anchorY").filter((k) => !l.effect || !["color", "color2", "size", "ink", "edge", "fillOpacity", "slant", "slantRight", "border", "grow", "count", "rate", "intensity", "glow", "glowColor"].includes(k) || l.tracks?.[k] || captions.get(l)?.has(k));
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
    editor(api, list, M.fields.get(name), M.get(l, name) ?? 50, (next) => {
      if (next.length) {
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
      if (soundIndex) design.audio.splice(soundIndex - 1, 1);
      else design.sound = design.audio.shift();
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

;
// js/alert-motif-controls.js
(function() {
  "use strict";
  const kits = window.AlertMotifData;
  const key = (k) => "alertDesign.brush.core." + k;
  const tr = (k) => I18n.t(key(k));
  const label = (slot) => {
    const name = slot.split(".").pop();
    const part = I18n.t("alertDesign." + (name.endsWith("Box") ? "" : "piece.") + name);
    return (slot.startsWith("in.") ? I18n.t("alertDesign.piece.intro") + " · " : "") + part;
  };
  function title(k) {
    const [tier, index] = k.sound.split(":");
    const key2 = (tier[0] === "d" ? "donation.v." : "alertShow.v.") + tier + "." + index;
    const name = I18n.t(key2);
    return (tier === "sub" ? "" : tier.toUpperCase() + " · ") + (name === key2 ? k.name : name);
  }
  function patterns(menu, id) {
    for (const k of kits) menu.add(new Option(title(k), k.id));
    menu.value = id;
    menu.setAttribute("aria-label", tr("pattern"));
  }
  function open({ dialog, text, button, design }, apply) {
    const modal = text(dialog, "dialog", "", "ad-confirm ad-collection ad-motifs");
    const head = text(modal, "div", "", "ad-row");
    text(head, "h3", tr("motifs"));
    button(head, "common.close", () => modal.close());
    const menu = text(modal, "select", "", "input");
    menu.id = "ad-motif-kit";
    const current = kits.find((k) => k.sound === design.tier + ":" + design.variant) || kits[0];
    patterns(menu, current.id);
    const list = text(modal, "div", "", "ad-motif-grid");
    const footer = text(modal, "div", "", "ad-row");
    const all = button(footer, key("selectAll"), () => {
      const checks = list.querySelectorAll("input");
      const value = Array.from(checks).some((box) => !box.checked);
      for (const box of checks) box.checked = value;
      refresh();
    });
    const add = button(footer, "add", () => {
      const items = selected().map((slot) => ({
        type: "effect",
        effect: "paint",
        brush: { kind: "motif", params: { pattern: menu.value, slot } }
      }));
      if (items.length && apply(items)) modal.close();
    }, true);
    add.id = "ad-motif-add";
    const selected = () => Array.from(list.querySelectorAll("input:checked"), (box) => box.value);
    function refresh() {
      const n = selected().length;
      add.disabled = !n;
      add.textContent = I18n.t("alertDesign.add") + " · " + n;
      all.textContent = tr(n === list.children.length ? "selectNone" : "selectAll");
    }
    function show() {
      list.replaceChildren();
      for (const slot of kits.find((k) => k.id === menu.value).slots) {
        const row = text(list, "label", "", "ad-motif-option");
        const box = text(row, "input");
        box.type = "checkbox";
        box.value = slot;
        box.onchange = refresh;
        text(row, "span", label(slot));
      }
      refresh();
    }
    menu.onchange = show;
    show();
    modal.onclose = () => modal.remove();
    modal.addEventListener("cancel", (e) => e.stopPropagation());
    modal.showModal();
  }
  function fields({ l, pane, text, changed }) {
    const p = l.brush.params;
    function choice(id) {
      const row = text(pane, "div", "", "ad-row");
      const name = text(row, "label", tr(id));
      const select = text(row, "select", "", "input");
      select.id = name.htmlFor = "ad-br-" + id;
      return select;
    }
    const pattern = choice("pattern"), slot = choice("slot");
    patterns(pattern, p.pattern);
    for (const id of kits.find((k) => k.id === p.pattern).slots) slot.add(new Option(label(id), id));
    slot.value = p.slot;
    pattern.onchange = () => {
      const kit = kits.find((k) => k.id === pattern.value);
      p.pattern = kit.id;
      if (!kit.slots.includes(p.slot)) p.slot = kit.slots[0];
      changed(true);
    };
    slot.onchange = () => {
      p.slot = slot.value;
      changed(true);
    };
  }
  window.AlertMotifControls = { label, open, fields };
})();

;
// js/alert-brush-controls.js
(function() {
  "use strict";
  const B = window.AlertBrush, Studio = window.AlertStudio;
  const key = (cat, name) => "alertDesign.brush." + cat + "." + name;
  const core = (name) => key("core", name);
  const label = (kind, k = kind) => I18n.t(key(B.tools.get(kind).category, k));
  function menu(el) {
    const groups = {};
    for (const [id, { category }] of B.tools) {
      if (id === "motif") continue;
      if (!groups[category]) {
        const group = document.createElement("optgroup");
        group.label = I18n.t(core("group" + category));
        groups[category] = group;
        el.appendChild(group);
      }
      groups[category].appendChild(new Option(label(id), "paint:" + id));
    }
  }
  function controls(api) {
    const { l, pane, text, input, changed, heading, check, num, t, scrub, design, layout, assetControl } = api;
    const b = l.brush, { kind, params } = b, spec = B.tools.get(kind);
    const isMeta = ["beat", "transition"].includes(kind);
    if (spec.group) api.members();
    const name = (k) => label(kind, k);
    heading(key(spec.category, kind));
    if (kind !== "transition") {
      const timing = text(pane, "div", "", "ad-matrix");
      num(b, "origin", 0, design.duration, 0.01, timing, t(core("origin")), false);
      if (!isMeta && kind !== "motif") num(b, "beat", 0, 32, 1, timing, t(core("beatId")), false);
    }
    function field(container, obj, k, s, id) {
      const top = obj === params, title = name(kind === "motif" && k === "color" ? "fill" : k);
      const active = b.translations?.[I18n.current()];
      const localized = top && active && Object.hasOwn(active, k);
      const live = localized ? active : top ? Studio.binding(l, obj, k, api.playhead, api.status) : obj;
      const row = text(container, "div", "", "ad-row ad-br-field");
      const caption = text(row, "label", localized ? title + " · " + I18n.current() : title);
      const numeric = Array.isArray(s) && typeof s[0] === "number";
      let n;
      if (numeric) {
        const [, min, max, step = 1] = s;
        row.classList.add("ad-number");
        n = input(row, "number", live[k], title);
        Object.assign(n, { min, max, step });
        scrub(n);
        n.oninput = () => {
          if (n.value === "") return;
          const v = Math.max(min, Math.min(max, n.valueAsNumber));
          live[k] = step === 1 ? Math.round(v) : v;
          changed();
        };
        n.onchange = () => {
          n.value = live[k];
        };
      } else if (Array.isArray(s)) {
        n = text(row, "select", "", "input");
        api.options(n, s.map((v) => [v, name(v)]), obj[k]);
        n.onchange = () => {
          obj[k] = n.value;
          if (k === "icon" && n.value !== "custom") l.asset = "";
          if (k === "font") l.fontAsset = l.systemFont = l.systemFontId = params.family = "";
          changed(k === "icon" || k === "font");
        };
      } else if (typeof s === "boolean") {
        n = input(row, "checkbox", "", title);
        n.checked = obj[k];
        n.onchange = () => {
          obj[k] = n.checked;
          changed();
        };
      } else {
        const paint = /^#[a-f\d]{6}$/i.test(s);
        n = input(row, paint ? "color" : "text", live[k], title);
        n.maxLength = 1e3;
        n.oninput = () => {
          const tag = I18n.current(), map = b.translations?.[tag];
          if (top && map && Object.hasOwn(map, k)) map[k] = n.value;
          else live[k] = n.value;
          if (top && tag === document.getElementById("ad-br-language")?.value) {
            const field2 = document.getElementById("ad-br-i18n-" + k);
            if (field2) field2.value = n.value;
          }
          changed();
        };
      }
      n.id = "ad-br-" + id;
      caption.htmlFor = n.id;
      if (top) Studio.shortcut(api, caption, obj, k, title);
      if (top && (k === "text" || k === "target")) {
        const choices = text(pane, "div", "", "ad-vars");
        for (const variable of api.variables()) {
          const b2 = text(choices, "button", t(variable), "btn btn-sm btn-ghost");
          b2.type = "button";
          b2.onclick = () => {
            const token = "{" + variable + "}";
            if (k === "target") n.value = token;
            else n.setRangeText(token, n.selectionStart, n.selectionEnd, "end");
            n.oninput();
            n.focus();
          };
        }
      }
    }
    function table(k, s) {
      const list = params[k], box = text(pane, "div", "", "ad-br-list");
      function display() {
        box.replaceChildren();
        const title = text(box, "div", "", "ad-row");
        text(title, "strong", name(k) + " · " + list.length);
        const add = api.button(title, core("more"), () => {
          list.push(B.fields(s.rows));
          display();
          changed();
          box.lastElementChild.querySelector("input,select")?.focus();
        });
        add.id = "ad-br-" + k + "-add";
        add.disabled = list.length >= (s.max || 32);
        list.forEach((obj, i) => {
          const line = text(box, "div", "", k === "hits" || k === "vertices" ? "ad-br-pair" : "ad-br-row");
          const cols = text(line, "div", "", "ad-br-cols");
          for (const [col, format2] of Object.entries(s.rows)) field(cols, obj, col, format2, k + "-" + i + "-" + col);
          const remove = api.button(line, core("remove"), () => {
            list.splice(i, 1);
            display();
            changed();
          });
          remove.disabled = list.length <= (s.min || 0);
          remove.title = t(core("remove")) + " " + (i + 1);
          remove.setAttribute("aria-label", remove.title);
          remove.textContent = "×";
        });
      }
      display();
    }
    const motif = kind === "motif";
    if (motif) window.AlertMotifControls.fields(api);
    let format, operations;
    function details(name2) {
      const el = text(pane, "details", "", "ad-members");
      text(el, "summary", t(core(name2)));
      return el;
    }
    for (const [k, s] of Object.entries(spec.params)) {
      let section = pane;
      if (motif) {
        if (["pattern", "slot", "icon"].includes(k)) continue;
        if (k === "exitMode" || k === "exitSpan") {
          if (params.slot !== "exit") continue;
        } else if (params.slot === "exit" && k !== "shift") continue;
        if (["family", "size", "weight", "outline", "stroke"].includes(k)) section = format ||= details("replacement");
        if (["ink", "firstInk", "lastInk"].includes(k)) section = operations ||= details("operations");
      }
      if (k === "family") {
        window.AlertFonts.picker(section, l, () => {
          params.family = l.systemFont || l.font;
          changed(true);
        }, name("family"), t("fontFile"));
        assetControl(l, "fontAsset", "fontFile", ".woff2,.ttf", ["font"], section);
        if (params.family || l.fontAsset) api.button(section, "original", () => {
          params.family = l.fontAsset = l.systemFont = l.systemFontId = "";
          l.font = window.AlertDesign.fonts[0];
          changed(true);
        });
      } else if (s.rows) table(k, s);
      else field(section, params, k, s, k);
    }
    if (motif && params.slot === "exit") return;
    const strings = B.captions(params);
    if (strings.length) {
      let translate = function() {
        area.replaceChildren();
        const tag = pick.value;
        for (const k of strings) {
          const line = api.row(area, key(spec.category, k));
          const value = input(line, "text", b.translations?.[tag]?.[k] ?? params[k], name(k));
          value.id = "ad-br-i18n-" + k;
          value.maxLength = 1e3;
          value.oninput = () => {
            const map = b.translations ||= {};
            (map[tag] ||= {})[k] = value.value;
            if (tag === I18n.current()) document.getElementById("ad-br-" + k).value = value.value;
            translations.querySelector("summary").textContent = t(core("languages")) + " · " + Object.keys(map).length;
            changed();
          };
        }
        api.button(area, "common.reset", () => {
          if (b.translations) {
            delete b.translations[tag];
            changed(true);
          }
        });
      };
      const translations = text(pane, "details", "", "ad-members ad-br-languages");
      text(translations, "summary", t(core("languages")) + " · " + Object.keys(b.translations || {}).length);
      const tags = { "zh-TW": "繁體中文", en: "English", ja: "日本語", ko: "한국어", "zh-CN": "简体中文" };
      const pick = text(translations, "select", "", "input");
      pick.id = "ad-br-language";
      pick.setAttribute("aria-label", t(core("languages")));
      api.options(pick, B.languages.map((tag) => [tag, tags[tag]]), I18n.current());
      const area = text(translations, "div");
      pick.onchange = translate;
      translate();
    }
    if (isMeta) return;
    if ("icon" in params) assetControl(l, "asset", "replace", api.accept, ["image"]);
    layout();
    if (!spec.group) num(l, "groupScale", 1, 400, 1, pane, Studio.tr("scale"));
    if (!l.inside) check(l, "behind", "behind", true);
    check(l, "flipX");
    check(l, "flipY");
    num(l, "hue", -180, 180);
    num(l, "saturation", 0, 250);
    num(l, "brightness", 0, 200);
    Studio.appearance(api);
    if (!l.inside) window.AlertLook.controls(api);
  }
  window.AlertBrushControls = { menu, label, controls };
})();

;
// js/alert-draw-controls.js
(function() {
  "use strict";
  const key = (name) => "alertDesign.draw." + name;
  const badge = `var x = width / 2, y = height / 2;
var speed = typeof params.speed === "number" ? params.speed : 60;
var tint = params.tint || "#ffba41";
var pulse = Math.exp(-5 * t) * Math.sin(15 * t);
save();
translate(x, y);
scale(1 + 0.18 * pulse);
radial("halo", 0, 0, 120, 0, 0, 415);
stop("halo", 0, "#562f8a");
stop("halo", 1, "#22113a00");
fill("halo");
circle(0, 0, 415);
save();
rotate(t * speed);
for (var i = 0; i < 32; i++) {
  rotate(360 / 32);
  fill(i % 2 ? "#fff5bb" : tint);
  circle(305, 0, 5 + rand(i) * 9);
}
restore();
image(params.icon || "ship", 0, -84, 170, 183, 6 * Math.sin(t * 4));
linear("stripe", -230, 0, 230, 0);
stop("stripe", 0, "#522e87");
stop("stripe", 1, "#251641");
beginPath();
roundRect(-235, 28, 470, 120, 36);
fill("stripe");
paint();
stroke(tint, 6);
outline();
fill("#ffffff");
text(event.name, 0, 86, 60, 410);
if (event.viewers > 0) {
  var line = Math.round(event.viewers * Math.min(1, t)) + " " + (params.unit || "");
  stroke("#22113a", 8);
  strokeText(line, 0, 195, 48, 300);
  fill(tint);
  text(line, 0, 195, 48, 300);
}
restore();`;
  const comet = `var cx = width / 2, cy = height / 2;
var a = t * (typeof params.speed === "number" ? params.speed : 2.5);
var radius = typeof params.radius === "number" ? params.radius : 460;
var tint = params.tint || "#5bd9ff";
if (params.shake) {
  camera(5 * Math.sin(t * 18), 3 * Math.cos(t * 23), 1.02);
}
layer(1, 0, 18 * Math.sin(a), 1, 3 * Math.cos(a));
save();
translate(cx, cy);
beginPath();
for (var j = 0; j <= 96; j++) {
  var angle = j / 48 * Math.PI;
  lineTo(radius * Math.cos(angle), radius * Math.sin(angle * 2) * 0.46);
}
closePath();
stroke("#19203b99", 8);
outline();
stroke(tint, 3);
outline();
for (var i = 36; i >= 0; i--) {
  var u = a - i * 0.055;
  var p = 1 - i / 37;
  alpha(p * p);
  fill(tint);
  var x = radius * Math.cos(u);
  var y = radius * Math.sin(u * 2) * 0.46;
  circle(x, y, 6 + p * 28);
  fill("#ffffff");
  circle(x, y + (rand(i) - 0.5) * 140, 2 + p * 4);
}
radial("head", x, y, 14, x, y, 96);
stop("head", 0, "#ffffff");
stop("head", 1, "#ffffff00");
fill("head");
circle(x, y, 96);
restore();
stroke("#172341", 14);
strokeText(event.name, cx, cy + radius * 0.68, 68, 840);
fill("#ffffff");
text(event.name, cx, cy + radius * 0.68, 68, 840);`;
  let example = "badge";
  function inspector(api) {
    const { pane, design, text, t, heading, input, options, button, stringField, changed, status, ask, layerName } = api;
    const tr = (name2) => t(key(name2));
    const code = design.code;
    heading(key("title"));
    const bar = text(pane, "div", "", "ad-row");
    const samples = text(bar, "select", "", "input");
    samples.id = "ad-draw-example";
    samples.setAttribute("aria-label", tr("sample"));
    options(samples, [["badge", tr("badge")], ["comet", tr("comet")]], example);
    samples.onchange = () => {
      example = samples.value;
    };
    button(bar, key("apply"), async () => {
      const values = example === "badge" ? { speed: 60, tint: "#ffba41", icon: "ship", unit: tr("unit") } : { speed: 2.5, tint: "#5bd9ff", radius: 460, shake: false };
      const params = { ...code.params, ...values };
      if (Object.keys(params).length > 64) return status(tr("full"), true);
      if ((code.draw?.trim() || Object.keys(values).some((k) => Object.hasOwn(code.params || {}, k))) && !await ask(key("replace"))) return;
      Object.assign(code, { enabled: true, draw: example === "badge" ? badge : comet, params });
      changed(true);
      status(tr("applied"));
    });
    const source = stringField(code, "draw", 64e3, key("source"), true);
    source.value = code.draw || "";
    source.placeholder = tr("placeholder");
    source.classList.add("ad-source");
    source.style.height = "clamp(150px, 22vh, 260px)";
    source.spellcheck = false;
    source.wrap = "off";
    source.setAttribute("autocapitalize", "off");
    source.setAttribute("autocorrect", "off");
    function section(name2, open = false) {
      const details = text(pane, "details", "", "ad-members");
      details.open = open;
      text(details, "summary", tr(name2));
      return details;
    }
    const names = Object.keys(code.params || {});
    const editor = section("params", names.length > 0);
    const create = text(editor, "div", "", "ad-row");
    const name = input(create, "text", "", tr("name"));
    name.id = "ad-draw-param-name";
    name.style.flex = "1 1 0";
    name.maxLength = 40;
    name.placeholder = tr("name");
    name.spellcheck = false;
    const type = text(create, "select", "", "input");
    type.id = "ad-draw-param-type";
    type.setAttribute("aria-label", tr("kind"));
    type.style.width = "34%";
    const initial = { number: 1, string: "", boolean: true, color: "#ffba41" };
    options(type, Object.keys(initial).map((id) => [id, tr(id)]), "number");
    function add() {
      const id = name.value.trim();
      if (names.length >= 64) return status(tr("full"), true);
      if (Object.hasOwn(code.params || {}, id)) return status(tr("taken"), true);
      try {
        code.params = window.AlertMotion.params({ ...code.params, [id]: initial[type.value] });
      } catch (_) {
        name.focus();
        return status(tr("invalid"), true);
      }
      changed(true);
      pane.querySelector("#ad-draw-param-" + id)?.focus();
    }
    button(create, key("add"), add);
    name.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        add();
      }
    };
    text(editor, "p", tr("readParam"), "ad-note");
    for (const id of names) {
      const value = code.params[id];
      const r = text(editor, "div", "", "ad-row");
      const label = text(r, "label", id);
      label.style.maxWidth = "38%";
      label.style.overflowWrap = "anywhere";
      const set = (v) => {
        code.params = { ...code.params, [id]: v };
        changed();
      };
      let field;
      if (id === "icon" && window.AlertDesign.icons.includes(value)) {
        field = text(r, "select", "", "input");
        options(field, window.AlertDesign.icons.map((icon) => [icon, icon]), value);
        field.onchange = () => set(field.value);
      } else if (typeof value === "boolean") {
        field = input(r, "checkbox", "", id);
        field.checked = value;
        field.onchange = () => set(field.checked);
      } else if (typeof value === "number") {
        field = input(r, "number", value, id);
        field.step = "any";
        field.oninput = () => {
          if (Number.isFinite(field.valueAsNumber)) set(field.valueAsNumber);
        };
        field.onchange = () => {
          field.value = code.params[id];
        };
      } else {
        const color = /^#[0-9a-f]{6}$/i.test(value);
        field = input(r, color ? "color" : "text", value, id);
        if (!color) field.maxLength = 500;
        field.oninput = () => set(field.value);
      }
      field.id = "ad-draw-param-" + id;
      label.htmlFor = field.id;
      const remove = button(r, "common.delete", () => {
        const next = { ...code.params };
        delete next[id];
        code.params = next;
        changed(true);
      });
      remove.setAttribute("aria-label", t("common.delete") + " " + id);
    }
    const help = section("reference");
    const search = input(help, "search", "", tr("search"));
    search.id = "ad-draw-search";
    search.placeholder = tr("search");
    search.style.width = "100%";
    const entries = [];
    function group(name2, lines) {
      const block = text(help, "div");
      text(block, "p", tr(name2), "ad-note");
      for (const line of lines) text(block, "code", line, "ad-help");
      entries.push([block, block.textContent.toLowerCase()]);
    }
    group("data", [
      "t · time · duration · width · height",
      "params.key · rand(seed)",
      "event.name · event.message · event.type · event.months · event.count · event.viewers · event.amount · event.amountValue"
    ]);
    group("transform", ["save() · restore() · translate(x,y)", "rotate(deg) · scale(x,y) · alpha(0…1)"]);
    group("paint", [
      "fill(color) · stroke(color,px) · lineWidth(px)",
      "fillRect(x,y,w,h) · strokeRect(x,y,w,h) · circle(x,y,r)"
    ]);
    group("path", [
      "beginPath() · moveTo(x,y) · lineTo(x,y)",
      "rect(x,y,w,h) · roundRect(x,y,w,h,r)",
      "arc(x,y,r,start,end,ccw)",
      "quadraticCurveTo(cx,cy,x,y)",
      "bezierCurveTo(ax,ay,bx,by,x,y)",
      "closePath() · paint() · outline() · clip()"
    ]);
    group("gradient", [
      "linear(id,x1,y1,x2,y2)",
      "radial(id,x1,y1,r1,x2,y2,r2)",
      "stop(id,0…1,color) · fill(id) · stroke(id,px)"
    ]);
    group("text", [
      "text(value,x,y,size,maxWidth,align,font,weight)",
      "strokeText(value,x,y,size,maxWidth,align,font,weight)",
      "left · center · right",
      window.AlertDesign.fonts.join(" · ")
    ]);
    group("image", ["image(id,x,y,w,h,deg)", window.AlertDesign.icons.join(" · ")]);
    group("motion", [
      "layer(id,dx,dy,scale,deg)",
      "camera(dx,dy,scale,deg)",
      ...design.layers.map((_, i) => i + 1 + " · " + layerName(i))
    ]);
    group("limits", []);
    const empty = text(help, "p", tr("empty"), "ad-note");
    empty.hidden = true;
    search.oninput = () => {
      const query = search.value.trim().toLowerCase();
      for (const [block, content] of entries) block.hidden = !content.includes(query);
      empty.hidden = entries.every(([block]) => block.hidden);
    };
  }
  window.AlertDrawControls = { inspector };
})();

;
// js/font-picker.js
(function() {
  "use strict";
  let catalog;
  const t = (key, params) => window.I18n?.t(`fonts.${key}`, params) || key;
  function normalizeName(value) {
    return value.normalize("NFC").toLocaleLowerCase();
  }
  function matchesFontName(name, query, aliases = catalog?.aliases) {
    return normalizeName(name).includes(query) || (aliases?.[name] || []).some((alias) => normalizeName(alias).includes(query));
  }
  function attach(select, placeholderKey, onRefresh, onOpen) {
    const ROW = 40, OVERSCAN = 3;
    let names = [], matches = [], active = 0, open = false, lastStart = -1;
    let listNotice = null;
    let loadVersion = 0;
    const wrapper = document.createElement("div");
    wrapper.className = "font-picker flex-grow";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "input font-picker-trigger";
    trigger.id = `${select.id}-trigger`;
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    const popup = document.createElement("div");
    popup.className = "font-picker-popup";
    popup.hidden = true;
    popup.setAttribute("role", "dialog");
    const toolbar = document.createElement("div");
    toolbar.className = "font-picker-toolbar";
    const search = document.createElement("input");
    search.type = "search";
    search.className = "input";
    search.setAttribute("role", "combobox");
    search.setAttribute("aria-autocomplete", "list");
    search.setAttribute("aria-expanded", "false");
    const refreshButton = document.createElement("button");
    refreshButton.type = "button";
    refreshButton.className = "btn btn-sm";
    const viewport = document.createElement("div");
    viewport.className = "font-picker-list";
    viewport.id = `${select.id}-list`;
    viewport.setAttribute("role", "listbox");
    search.setAttribute("aria-controls", viewport.id);
    const space = document.createElement("div");
    space.className = "font-picker-space";
    const status = document.createElement("div");
    status.className = "font-picker-status";
    status.setAttribute("role", "status");
    toolbar.append(search, refreshButton);
    viewport.append(space);
    popup.append(toolbar, viewport, status);
    wrapper.append(trigger, popup);
    select.after(wrapper);
    select.hidden = true;
    const label = document.querySelector(`label[for="${select.id}"]`);
    if (label) label.htmlFor = trigger.id;
    function sync(value = select.value) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value || t(placeholderKey);
      select.replaceChildren(option);
      select.value = value;
      trigger.textContent = value || t(placeholderKey);
    }
    function choose(index) {
      const value = matches[index];
      if (value === void 0) return;
      sync(value);
      close();
      trigger.focus();
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function render(force = false) {
      const start = Math.max(0, Math.floor(viewport.scrollTop / ROW) - OVERSCAN);
      if (!force && start === lastStart) return;
      lastStart = start;
      const count = Math.ceil((viewport.clientHeight || 240) / ROW) + 2 * OVERSCAN;
      const fragment = document.createDocumentFragment();
      for (let i = start; i < Math.min(matches.length, start + count); i++) {
        const family = matches[i];
        const option = document.createElement("div");
        option.className = "font-picker-option";
        option.id = `${select.id}-option-${i}`;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(i === active));
        option.setAttribute("aria-posinset", String(i + 1));
        option.setAttribute("aria-setsize", String(matches.length));
        option.dataset.index = i;
        option.style.top = `${i * ROW}px`;
        option.textContent = family || t(placeholderKey);
        option.setAttribute("data-i18n-skip", "");
        if (family) option.style.fontFamily = `"${family.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
        fragment.append(option);
      }
      space.replaceChildren(fragment);
      const activeId = `${select.id}-option-${active}`;
      if (document.getElementById(activeId)) search.setAttribute("aria-activedescendant", activeId);
      else search.removeAttribute("aria-activedescendant");
    }
    function renderListStatus(query = normalizeName(search.value.trim())) {
      if (listNotice === "loading") status.textContent = t("loading");
      else if (listNotice === "failed") status.textContent = t(names.length ? "refreshFailedCached" : "loadFailedNoList");
      else status.textContent = matches.length ? t("count", { count: query ? matches.length : names.length }) : t("empty");
    }
    function revealActiveOption() {
      if (!matches.length) return;
      const height = viewport.clientHeight || 240;
      const top = active * ROW;
      if (top < viewport.scrollTop) viewport.scrollTop = top;
      else if (top + ROW > viewport.scrollTop + height) viewport.scrollTop = top + ROW - height;
    }
    function filter() {
      const query = normalizeName(search.value.trim());
      matches = query ? names.filter((name) => matchesFontName(name, query)) : ["", ...names];
      active = Math.max(0, matches.indexOf(select.value));
      space.style.height = `${matches.length * ROW}px`;
      viewport.scrollTop = 0;
      lastStart = -1;
      revealActiveOption();
      renderListStatus(query);
      render(true);
    }
    function show() {
      if (open) {
        search.focus();
        return;
      }
      open = true;
      popup.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      search.setAttribute("aria-expanded", "true");
      search.value = "";
      if (onOpen && !names.length && !refreshButton.disabled) listNotice = "loading";
      filter();
      search.focus();
      if (!onOpen || refreshButton.disabled) return;
      const version = ++loadVersion;
      onOpen().then(() => {
        if (version !== loadVersion) return;
        if (listNotice === "loading") listNotice = null;
        if (open) filter();
      }).catch(() => {
        if (version !== loadVersion) return;
        listNotice = "failed";
        if (open) renderListStatus();
      });
    }
    function close() {
      open = false;
      popup.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      search.setAttribute("aria-expanded", "false");
    }
    trigger.addEventListener("click", () => open ? close() : show());
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        show();
      }
    });
    search.addEventListener("input", filter);
    search.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        choose(active);
        return;
      }
      const delta = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[event.key];
      if (delta === void 0 && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      active = Math.max(0, Math.min(matches.length - 1, event.key === "Home" ? 0 : event.key === "End" ? matches.length - 1 : active + delta));
      revealActiveOption();
      render(true);
    });
    popup.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        trigger.focus();
      }
    });
    viewport.addEventListener("scroll", () => render(), { passive: true });
    viewport.addEventListener("pointerdown", (event) => {
      if (event.target.closest("[data-index]")) event.preventDefault();
    });
    viewport.addEventListener("click", (event) => {
      const option = event.target.closest("[data-index]");
      if (option) choose(Number(option.dataset.index));
    });
    document.addEventListener("pointerdown", (event) => {
      if (open && !wrapper.contains(event.target)) close();
    });
    wrapper.addEventListener("focusout", (event) => {
      if (wrapper.contains(event.relatedTarget)) return;
      setTimeout(() => {
        if (!wrapper.contains(document.activeElement)) close();
      }, 0);
    });
    refreshButton.addEventListener("click", async () => {
      search.focus();
      ++loadVersion;
      refreshButton.disabled = true;
      listNotice = "loading";
      renderListStatus();
      try {
        await onRefresh();
        listNotice = null;
        if (open) filter();
      } catch (_) {
        listNotice = "failed";
        if (open) renderListStatus();
      } finally {
        refreshButton.disabled = false;
      }
    });
    function translate() {
      search.placeholder = t("search");
      search.setAttribute("aria-label", t("search"));
      popup.setAttribute("aria-label", t("browse"));
      refreshButton.textContent = t("refresh");
      sync();
      if (open) filter();
    }
    window.addEventListener("i18n:change", translate);
    translate();
    return { show, sync, setFonts(next) {
      if (names === next) return;
      names = next;
      if (!refreshButton.disabled) listNotice = null;
      if (open) filter();
    } };
  }
  window.ElitesandFontPicker = { attach };
})();

;
// js/fonts.js
(function() {
  "use strict";
  const empty = () => ({ fonts: [], aliases: /* @__PURE__ */ Object.create(null), assets: /* @__PURE__ */ Object.create(null) });
  let catalog = empty();
  function local(name) {
    if (window.parent !== window) {
      try {
        if (parent.location.origin === location.origin && parent.AlertDemoFonts) {
          return parent.AlertDemoFonts.local(name);
        }
      } catch (_) {
      }
    }
    return { names: [name, ...catalog.aliases[name] || []] };
  }
  window.AlertDemoFonts = { local };
  const picker = window.ElitesandFontPicker;
  if (!picker) return;
  const strings = {
    ask: ["讀取本機字型", "List local fonts", "端末のフォント", "기기 글꼴 찾기", "读取本机字体"],
    refresh: ["重新整理", "Refresh", "更新", "새로 고침", "刷新"],
    hint: [
      "只讀取名稱，系統字型檔會留在你的裝置。",
      "Only names are listed. System font files stay on this device.",
      "読み取るのは名前のみです。フォントファイルは端末に残ります。",
      "이름만 불러옵니다. 시스템 글꼴 파일은 기기에 남습니다.",
      "仅读取名称，系统字体文件保留在你的设备上。"
    ],
    unsupported: [
      "此瀏覽器無法列出本機字型。可使用內建字型或選取 TTF、WOFF2 檔。",
      "This browser cannot list local fonts. Use a built-in font or choose a TTF or WOFF2 file.",
      "このブラウザーでは端末のフォントを一覧表示できません。内蔵フォントか TTF・WOFF2 ファイルを選んでください。",
      "이 브라우저에서는 기기 글꼴을 나열할 수 없습니다. 내장 글꼴이나 TTF, WOFF2 파일을 선택하세요.",
      "此浏览器无法列出本机字体。可使用内置字体或选择 TTF、WOFF2 文件。"
    ],
    blocked: [
      "瀏覽器封鎖了本機字型。請在新分頁以 HTTPS 開啟，或直接選取字型檔。",
      "Local fonts are blocked. Open this page in a new HTTPS tab or choose a font file.",
      "端末のフォントへのアクセスが制限されています。新しいタブで HTTPS ページを開くか、フォントファイルを選んでください。",
      "기기 글꼴이 차단되었습니다. 새 탭에서 HTTPS로 열거나 글꼴 파일을 선택하세요.",
      "浏览器已阻止读取本机字体。请在新标签页中使用 HTTPS 打开，或直接选择字体文件。"
    ],
    denied: [
      "未取得本機字型權限。可在網站設定允許後重試，或直接選取字型檔。",
      "Font access was denied. Allow local fonts in site settings and retry, or choose a font file.",
      "フォントの読み取りが許可されていません。サイト設定で許可して再試行するか、フォントファイルを選んでください。",
      "글꼴 접근 권한이 없습니다. 사이트 설정에서 허용 후 다시 시도하거나 글꼴 파일을 선택하세요.",
      "未获得本机字体权限。可在网站设置中允许后重试，或直接选择字体文件。"
    ],
    none: [
      "找不到可用的本機字型。請確認權限，或使用內建字型或字型檔。",
      "No local fonts were found. Check permissions, use a built-in font or choose a font file.",
      "端末に使えるフォントが見つかりません。権限を確認するか、内蔵フォントやファイルを選んでください。",
      "사용 가능한 기기 글꼴이 없습니다. 권한을 확인하거나 내장 글꼴 또는 글꼴 파일을 선택하세요.",
      "找不到可用的本机字体。请确认权限，或使用内置字体或字体文件。"
    ],
    failed: [
      "無法讀取字型清單。請在此分頁重試，或直接選取字型檔。",
      "Could not read the font list. Retry in this tab or choose a font file.",
      "フォント一覧を読み取れません。このタブで再試行するか、フォントファイルを選んでください。",
      "글꼴 목록을 불러올 수 없습니다. 이 탭에서 다시 시도하거나 글꼴 파일을 선택하세요.",
      "无法读取字体列表。请在此标签页重试，或直接选择字体文件。"
    ]
  };
  function message(key) {
    const lang = window.I18n?.current() || document.documentElement.lang;
    const i = ["zh-TW", "en", "ja", "ko", "zh-CN"].indexOf(lang);
    return strings[key][i < 0 ? 0 : i];
  }
  function clean(value) {
    return typeof value === "string" && value.length <= 256 && !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : "";
  }
  function collect(rows) {
    const next = empty();
    for (const row of rows) {
      const name = clean(row.family);
      if (!name) continue;
      if (!next.aliases[name]) {
        if (next.fonts.length >= 2e4) break;
        next.fonts.push(name);
        next.aliases[name] = [];
      }
      const aliases = next.aliases[name];
      for (const value of [row.fullName, row.postscriptName]) {
        const alias = clean(value);
        if (!alias || alias === name || aliases.includes(alias)) continue;
        if (/^(regular|normal|book)$/i.test(row.style)) aliases.unshift(alias);
        else aliases.push(alias);
        if (aliases.length > 16) aliases.pop();
      }
    }
    next.fonts.sort(new Intl.Collator(void 0, { sensitivity: "base", numeric: true }).compare);
    return next;
  }
  const listeners = /* @__PURE__ */ new Set(), attach = picker.attach;
  picker.get = picker.refresh = async () => catalog;
  picker.subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  picker.attach = function(select, placeholder, onRefresh, onOpen) {
    const unavailable = !window.isSecureContext ? "blocked" : typeof window.queryLocalFonts !== "function" ? "unsupported" : "";
    let trusted = false, notice = unavailable || "hint";
    const menu = attach(select, placeholder, async () => {
      if (!trusted || unavailable) return;
      trusted = false;
      notice = "";
      translate();
      try {
        catalog = collect(await window.queryLocalFonts());
        if (!catalog.fonts.length) notice = "none";
      } catch (error) {
        catalog = empty();
        notice = error?.name === "NotAllowedError" ? "denied" : error?.name === "SecurityError" ? "blocked" : "failed";
      }
      translate();
      for (const listener of listeners) listener(catalog);
      await onRefresh?.();
    }, onOpen);
    const popup = select.nextElementSibling.querySelector(".font-picker-popup");
    const button = popup.querySelector(".font-picker-toolbar button");
    const note = document.createElement("div");
    note.className = "font-picker-status";
    note.id = select.id + "-local-font-notice";
    note.setAttribute("role", "status");
    note.setAttribute("data-i18n-skip", "");
    popup.append(note);
    button.hidden = Boolean(unavailable);
    button.setAttribute("aria-describedby", note.id);
    button.setAttribute("data-i18n-skip", "");
    button.addEventListener("click", (event) => {
      trusted = event.isTrusted;
    }, true);
    function translate() {
      button.textContent = message(catalog.fonts.length ? "refresh" : "ask");
      button.title = message("hint");
      note.hidden = !notice;
      note.textContent = notice ? message(notice) : "";
    }
    window.addEventListener("i18n:change", translate);
    translate();
    return menu;
  };
})();

;
// js/storage.js
(function() {
  "use strict";
  function mediaTools() {
    class Buffer extends Uint8Array {
      static isBuffer(bytes) {
        return bytes instanceof Buffer;
      }
      get view() {
        return this._view ||= new DataView(this.buffer, this.byteOffset, this.byteLength);
      }
      readUInt16BE(pos) {
        return this.view.getUint16(pos);
      }
      readUInt16LE(pos) {
        return this.view.getUint16(pos, true);
      }
      readUInt32BE(pos) {
        return this.view.getUint32(pos);
      }
      readUInt32LE(pos) {
        return this.view.getUint32(pos, true);
      }
      readInt16BE(pos) {
        return this.view.getInt16(pos);
      }
      readFloatBE(pos) {
        return this.view.getFloat32(pos);
      }
      readDoubleBE(pos) {
        return this.view.getFloat64(pos);
      }
      readUIntLE(pos, size) {
        let result = 0;
        while (size) result = result * 256 + this[pos + --size];
        return result;
      }
      toString(encoding, start, end) {
        if (end - start > 64) return "";
        let value = "";
        const mask = encoding === "ascii" ? 127 : 255;
        for (let i = start; i < Math.min(this.length, end); i++) value += String.fromCharCode(this[i] & mask);
        return value;
      }
      indexOf(value, start = 0) {
        if (typeof value === "number") return super.indexOf(value, start);
        const pattern = Uint8Array.from(value, (c) => c.charCodeAt(0));
        next: for (let i = start; i <= this.length - pattern.length; i++) {
          for (let j = 0; j < pattern.length; j++) if (this[i + j] !== pattern[j]) continue next;
          return i;
        }
        return -1;
      }
      lastIndexOf(pattern) {
        next: for (let i = this.length - pattern.length; i >= 0; i--) {
          for (let j = 0; j < pattern.length; j++) if (this[i + j] !== pattern[j]) continue next;
          return i;
        }
        return -1;
      }
    }
    const MAX_WEBM_SECONDS = 30;
    const NS_PER_SECOND = 1e9;
    const MAX_ELEMENTS = 65536;
    const EBML = 440786851;
    const SEGMENT = 408125543;
    const CLUSTER = 524531317;
    function invalid() {
      throw new RangeError("Invalid template WebM");
    }
    function readVint(bytes, start, end, isId = false) {
      const first = bytes[start];
      if (start >= end || !first) invalid();
      const width = Math.clz32(first) - 23;
      if (start + width > end || isId && width > 4) invalid();
      const mask = 255 >>> width;
      let value = isId ? first : first & mask;
      let unknown = !isId && value === mask;
      for (let i = 1; i < width; i++) {
        value = value * 256 + bytes[start + i];
        unknown = unknown && bytes[start + i] === 255;
      }
      if (!unknown && !Number.isSafeInteger(value)) invalid();
      return { value: unknown ? -1 : value, width };
    }
    function field(elements, id, required = false) {
      let match;
      for (const element of elements) {
        if (element.id !== id) continue;
        if (match) invalid();
        match = element;
      }
      if (!match && required) invalid();
      return match;
    }
    function isSupportedTemplateWebm(bytes, { maxSide = Infinity } = {}) {
      if (!Buffer.isBuffer(bytes) || !bytes.length) return false;
      let count = 0;
      function children(parent) {
        const result = [];
        for (let offset = parent.start; offset < parent.end; ) {
          if (++count > MAX_ELEMENTS) invalid();
          const id = readVint(bytes, offset, parent.end, true);
          const size = readVint(bytes, offset + id.width, parent.end);
          const start = offset + id.width + size.width;
          if (size.value < 0 && id.value !== SEGMENT) invalid();
          const end = size.value < 0 ? parent.end : start + size.value;
          if (end > parent.end) invalid();
          result.push({ id: id.value, start, end });
          offset = end;
        }
        return result;
      }
      function uint(element) {
        const length = element.end - element.start;
        if (length < 1 || length > 8) invalid();
        let value = 0;
        for (let i = element.start; i < element.end; i++) value = value * 256 + bytes[i];
        if (!Number.isSafeInteger(value)) invalid();
        return value;
      }
      function decimal(element) {
        const length = element.end - element.start;
        if (length === 4) return bytes.readFloatBE(element.start);
        if (length === 8) return bytes.readDoubleBE(element.start);
        invalid();
      }
      function string(element) {
        return bytes.toString("latin1", element.start, element.end);
      }
      try {
        const root = children({ start: 0, end: bytes.length });
        if (root[0]?.id !== EBML || root.some(({ id }) => ![EBML, SEGMENT, 236, 191].includes(id))) return false;
        const header = children(field(root, EBML, true));
        if (string(field(header, 17026, true)) !== "webm") return false;
        const segment = children(field(root, SEGMENT, true));
        const info = children(field(segment, 357149030, true));
        const scaleField = field(info, 2807729);
        const nsPerTick = scaleField ? uint(scaleField) : 1e6;
        if (nsPerTick <= 0) return false;
        const durationField = field(info, 17545);
        const duration = durationField ? decimal(durationField) * nsPerTick : void 0;
        const limit = MAX_WEBM_SECONDS * NS_PER_SECOND;
        if (durationField && !(duration > 0 && duration <= limit)) return false;
        const tracks = children(field(segment, 374648427, true));
        const track = children(field(tracks, 174, true));
        const trackNumber = uint(field(track, 215, true));
        const codec = string(field(track, 134, true));
        if (!trackNumber || uint(field(track, 131, true)) !== 1 || !["V_VP8", "V_VP9"].includes(codec)) return false;
        if (field(track, 225) || field(track, 28032)) return false;
        const trackScale = field(track, 2306383);
        if (trackScale && decimal(trackScale) !== 1) return false;
        const video = children(field(track, 224, true));
        const width = uint(field(video, 176, true)), height = uint(field(video, 186, true));
        if (!width || !height || width > maxSide || height > maxSide) return false;
        const defaultField = field(track, 2352003);
        const frameDuration = defaultField ? uint(defaultField) : 0;
        let latestStart = -1;
        let latestKnownEnd = -1;
        let latestUnknownStart = -1;
        for (const item of segment) {
          if (item.id !== CLUSTER) continue;
          const cluster = children(item);
          const clusterTicks = uint(field(cluster, 231, true));
          for (const entry of cluster) {
            let block = entry;
            let blockDuration;
            if (entry.id === 160) {
              const group = children(entry);
              block = field(group, 161, true);
              const explicit = field(group, 155);
              if (explicit) blockDuration = uint(explicit) * nsPerTick;
            } else if (entry.id !== 163) continue;
            const number = readVint(bytes, block.start, block.end);
            const pos = block.start + number.width;
            if (number.value !== trackNumber || pos + 3 >= block.end) return false;
            const time = (clusterTicks + bytes.readInt16BE(pos)) * nsPerTick;
            if (time < 0 || time >= limit) return false;
            latestStart = Math.max(latestStart, time);
            const lacing = bytes[pos + 2] & 6;
            if (lacing && pos + 4 >= block.end) return false;
            const frames = lacing ? bytes[pos + 3] + 1 : 1;
            const span = blockDuration ?? frameDuration * frames;
            if (span) latestKnownEnd = Math.max(latestKnownEnd, time + span);
            else latestUnknownStart = Math.max(latestUnknownStart, time);
          }
        }
        if (latestStart < 0) return false;
        if (!durationField && latestUnknownStart === latestStart) return false;
        const rounding = Math.min(nsPerTick / 2, 1e6);
        return latestStart < (duration ?? limit) && latestKnownEnd <= (duration ?? limit) + rounding;
      } catch (error) {
        if (error instanceof RangeError) return false;
        throw error;
      }
    }
    const MAX_FILE2 = 12 * 1024 * 1024;
    const MAX_SIDE = 4096;
    const TYPES = {
      png: "image/png",
      webp: "image/webp",
      gif: "image/gif",
      jpg: "image/jpeg",
      webm: "video/webm",
      ogg: "audio/ogg",
      mp3: "audio/mpeg",
      wav: "audio/wav",
      woff2: "font/woff2",
      ttf: "font/ttf"
    };
    function mediaType2(asset) {
      const match = typeof asset === "string" && /^[a-f0-9]{64}\.([a-z0-9]+)$/.exec(asset);
      return match && Object.hasOwn(TYPES, match[1]) ? TYPES[match[1]] : null;
    }
    function sniffImage(buffer) {
      if (!Buffer.isBuffer(buffer) || buffer.length < 32) return null;
      if (buffer.readUInt32BE(0) === 2303741511 && buffer.readUInt32BE(4) === 218765834 && buffer.toString("ascii", 12, 16) === "IHDR") {
        return { ext: ".png", width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
      }
      if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
        const chunk = buffer.toString("ascii", 12, 16);
        if (chunk === "VP8X") return { ext: ".webp", width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
        if (chunk === "VP8L" && buffer[20] === 47) {
          const bits = buffer.readUInt32LE(21);
          return { ext: ".webp", width: 1 + (bits & 16383), height: 1 + (bits >> 14 & 16383) };
        }
        if (chunk === "VP8 " && buffer.length >= 30) {
          return { ext: ".webp", width: buffer.readUInt16LE(26) & 16383, height: buffer.readUInt16LE(28) & 16383 };
        }
      }
      return null;
    }
    function jpegSize(data) {
      let i = 2;
      while (i + 9 < data.length && data[i] === 255) {
        while (data[i] === 255) i++;
        const marker = data[i++];
        if (i + 2 > data.length || marker === 218) break;
        const size = data.readUInt16BE(i);
        if (size < 2 || i + size > data.length) break;
        if (marker >= 192 && marker <= 195 && size >= 8) {
          return { ext: ".jpg", width: data.readUInt16BE(i + 5), height: data.readUInt16BE(i + 3) };
        }
        i += size;
      }
      return null;
    }
    function isMp3(data) {
      let offset = 0;
      if (data.toString("latin1", 0, 3) === "ID3") {
        for (const n of data.subarray(6, 10)) {
          if (n > 127) return false;
          offset = offset * 128 + n;
        }
        offset += 10;
      }
      if (offset + 4 >= data.length) return false;
      const header = data.readUInt32BE(offset);
      return header >>> 21 === 2047 && (header >>> 19 & 3) !== 1 && (header >>> 17 & 3) === 1 && (header >>> 12 & 15) !== 15 && (header >>> 10 & 3) !== 3;
    }
    function sniffFormat(data) {
      if (!Buffer.isBuffer(data) || data.length < 24 || data.length > MAX_FILE2) return null;
      const signature = data.toString("latin1", 0, 4);
      let image = sniffImage(data);
      if (image?.ext === ".png" && (data.readUInt32BE(8) !== 13 || data.indexOf("IDAT", 33) < 0 || data.indexOf("IEND", 41) < 0)) return null;
      if (image?.ext === ".webp" && data.readUInt32LE(4) + 8 !== data.length) return null;
      if (data.readUInt16BE(0) === 65496 && data.lastIndexOf(Buffer.from([255, 217])) > 8) image = jpegSize(data);
      if (/^GIF8[79]a$/.test(data.toString("latin1", 0, 6)) && data.indexOf(44, 13) >= 0 && data.includes(59, 23)) {
        image = { ext: ".gif", width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
      }
      if (image) return image.width > 0 && image.width <= MAX_SIDE && image.height > 0 && image.height <= MAX_SIDE ? image.ext.slice(1) : null;
      if (data.readUInt32BE(0) === 440786851 && isSupportedTemplateWebm(data, { maxSide: MAX_SIDE })) return "webm";
      if (signature === "RIFF" && data.toString("latin1", 8, 12) === "WAVE" && data.length > 44 && data.indexOf("fmt ", 12) >= 0 && data.indexOf("data", 20) >= 0) return "wav";
      if (signature === "OggS" && data[4] === 0 && data[26] > 0) {
        const start = 27 + data[26];
        if (/^(?:OpusHead|\x01vorbis)/.test(data.toString("latin1", start, start + 8))) return "ogg";
      }
      if (isMp3(data)) return "mp3";
      if (data.length > 4 * 1024 * 1024) return null;
      if (signature === "wOF2" && data.length > 48 && data.readUInt32BE(8) === data.length && data.readUInt16BE(12) && data.readUInt32BE(16) <= 32 * 1024 * 1024) return "woff2";
      if (data.readUInt32BE(0) === 65536 || signature === "true") {
        const count = data.readUInt16BE(4);
        if (!count || count > 256 || 12 + 16 * count > data.length) return null;
        for (let i = 0; i < count; i++) {
          const p = 12 + i * 16;
          if (data.readUInt32BE(p + 8) + data.readUInt32BE(p + 12) > data.length) return null;
        }
        return "ttf";
      }
      return null;
    }
    return { MAX_FILE: MAX_FILE2, mediaType: mediaType2, detect: (bytes) => sniffFormat(new Buffer(bytes.buffer, bytes.byteOffset, bytes.byteLength)) };
  }
  const { MAX_FILE, mediaType, detect } = mediaTools();
  const MiB = 1024 * 1024;
  const MAX_JSON = 4 * MiB;
  const MAX_LIBRARY = 16 * MiB;
  const MAX_MEDIA = 48 * MiB;
  const MAX_ARCHIVE = MAX_MEDIA + MAX_JSON + MiB;
  const MAX_ITEMS = 64;
  const MAX_ASSETS = 1024;
  const MAX_DISK = 512 * MiB;
  const LIMIT = "LIMIT_EXCEEDED", PACKAGE = "BAD_PACKAGE", UNAVAILABLE = "STORE_UNAVAILABLE";
  const encoder = new TextEncoder();
  const urls = /* @__PURE__ */ new Map();
  let catalog, db, opening;
  class StoreError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }
  function check(ok, code = "INVALID_DESIGN") {
    if (!ok) throw new StoreError(code);
  }
  function failure(error) {
    if (error instanceof StoreError) return error;
    return new StoreError(error?.name === "QuotaExceededError" ? LIMIT : UNAVAILABLE);
  }
  function json(value, limit) {
    const text = JSON.stringify(value);
    check(typeof text === "string");
    check(text.length <= limit && encoder.encode(text).length <= limit, LIMIT);
    return text;
  }
  function cleanItem({ id, name, design } = {}) {
    const label = typeof name === "string" ? name.replace(/[\0-\x1f\x7f]/g, "").trim() : "";
    check(label && label.length <= 80 && window.AlertDesign.events.includes(design?.event));
    let normalized;
    try {
      normalized = window.AlertDesign.normalize(design, catalog);
    } catch (_) {
      throw new StoreError("INVALID_DESIGN");
    }
    const item = { id, name: label, design: normalized };
    json(item, MAX_JSON);
    return item;
  }
  function refs(design) {
    const assets = [...new Set(window.AlertDesign.assets(design))];
    check(assets.length <= MAX_ASSETS, LIMIT);
    check(assets.every(mediaType), "BAD_ASSET");
    return assets;
  }
  function requireFiles(design, files) {
    const assets = refs(design);
    let total = 0;
    for (const asset of assets) {
      const file = files.get(asset);
      check(file, "MISSING_ASSET");
      total += file.size;
    }
    check(total <= MAX_MEDIA, LIMIT);
    return assets;
  }
  function describe(asset, file) {
    return { asset, kind: mediaType(asset).split("/")[0], bytes: file.size };
  }
  async function identify(bytes) {
    check(bytes.length <= MAX_FILE, LIMIT);
    const format = detect(bytes);
    check(format, "BAD_ASSET");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") + "." + format;
  }
  async function upload(body, archive2) {
    const code = archive2 ? PACKAGE : "BAD_ASSET";
    check(body instanceof FormData && [...body.keys()].length === 1, code);
    const file = body.get("file");
    check(file instanceof Blob && file.size, code);
    check(file.size <= (archive2 ? MAX_ARCHIVE : MAX_FILE), LIMIT);
    return new Uint8Array(await file.arrayBuffer());
  }
  function directory(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.length);
    const u16 = (i) => view.getUint16(i, true), u32 = (i) => view.getUint32(i, true);
    const nameAt = (pos, n) => {
      check(n > 0 && n <= 80 && pos + n <= data.length, PACKAGE);
      return String.fromCharCode(...data.subarray(pos, pos + n));
    };
    const start = Math.max(0, data.length - 22 - 65535);
    let end = data.length - 22;
    while (end >= start && (u32(end) !== 101010256 || end + 22 + u16(end + 20) !== data.length)) end--;
    check(end >= start && u32(end + 4) === 0, PACKAGE);
    const count = u16(end + 10), offset = u32(end + 16);
    check(count && count <= MAX_ASSETS + 1 && count === u16(end + 8) && offset + u32(end + 12) === end, PACKAGE);
    let cursor = offset, total = 0;
    const entries = [], names = /* @__PURE__ */ new Set();
    for (let i = 0; i < count; i++) {
      check(cursor + 46 <= end && u32(cursor) === 33639248 && !u16(cursor + 34), PACKAGE);
      const flags = u16(cursor + 8), method = u16(cursor + 10), crc = u32(cursor + 16);
      const compressed = u32(cursor + 20), size = u32(cursor + 24);
      const name = nameAt(cursor + 46, u16(cursor + 28)), manifest = name === "design.json";
      const attributes = u32(cursor + 38), local = u32(cursor + 42);
      check((manifest || mediaType(name)) && !names.has(name) && !(attributes & 16) && attributes >>> 28 !== 10 && !(flags & ~2062) && (method === 0 || method === 8), PACKAGE);
      names.add(name);
      if (!manifest) total += size;
      check(size && size <= (manifest ? MAX_JSON : MAX_FILE) && total <= MAX_MEDIA, LIMIT);
      check(local + 30 <= offset && u32(local) === 67324752 && u16(local + 6) === flags && u16(local + 8) === method && nameAt(local + 30, u16(local + 26)) === name, PACKAGE);
      const from = local + 30 + name.length + u16(local + 28);
      const to = from + compressed;
      check(compressed && to <= offset && (method || compressed === size), PACKAGE);
      let header = local + 14;
      if (flags & 8) header = to + (u32(to) === 134695760 ? 4 : 0);
      check(header + 12 <= offset && u32(header) === crc && u32(header + 4) === compressed && u32(header + 8) === size, PACKAGE);
      entries.push({ name, local, from, to, next: flags & 8 ? header + 12 : to, size, crc, method });
      cursor += 46 + name.length + u16(cursor + 30) + u16(cursor + 32);
    }
    check(cursor === end && names.has("design.json"), PACKAGE);
    entries.sort((a, b) => a.local - b.local);
    for (let i = 1; i < entries.length; i++) check(entries[i].local >= entries[i - 1].next, PACKAGE);
    return entries;
  }
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n >>> 1 ^ (n & 1 ? 3988292384 : 0);
    return n;
  });
  function extract(data, { from, to, method, size, crc }) {
    let bytes = data.subarray(from, to);
    if (method === 8) {
      bytes = new Uint8Array(size);
      let used = 0, stalled = 0;
      const inflater = new window.fflate.Inflate((chunk) => {
        check(used + chunk.length <= size, LIMIT);
        bytes.set(chunk, used);
        used += chunk.length;
      });
      for (let p = from; p < to; p += 4096) {
        const end = Math.min(to, p + 4096), before = used;
        inflater.push(data.subarray(p, end), end === to);
        stalled = used === before ? stalled + end - p : 0;
        check(stalled <= 131072, PACKAGE);
      }
      check(used === size, PACKAGE);
    }
    let sum = -1;
    for (let i = 0; i < bytes.length; i++) sum = sum >>> 8 ^ crcTable[(sum ^ bytes[i]) & 255];
    check(~sum >>> 0 === crc, PACKAGE);
    return bytes;
  }
  async function unpack(data) {
    try {
      const entries = directory(data);
      const manifest = entries.find((entry) => entry.name === "design.json");
      const doc = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(extract(data, manifest)));
      check(doc.version === 1, PACKAGE);
      const item = cleanItem({ name: doc.name, design: doc.design });
      const expected = new Set(refs(item.design));
      check(expected.size + 1 === entries.length, PACKAGE);
      const files = /* @__PURE__ */ new Map();
      for (const entry of entries) {
        if (entry === manifest) continue;
        check(expected.has(entry.name), PACKAGE);
        const bytes = extract(data, entry);
        check(await identify(bytes) === entry.name, PACKAGE);
        files.set(entry.name, new Blob([bytes], { type: mediaType(entry.name) }));
      }
      if (item.design.code) item.design.code.enabled = false;
      return { item, files };
    } catch (error) {
      if (error instanceof StoreError && error.code === LIMIT) throw error;
      throw new StoreError(PACKAGE);
    }
  }
  async function archive(item, files) {
    check(item, "NOT_FOUND");
    const manifest = json({ version: 1, name: item.name, design: item.design }, MAX_JSON);
    const entries = { "design.json": [encoder.encode(manifest), { level: 6 }] };
    for (const asset of requireFiles(item.design, files)) {
      const bytes2 = new Uint8Array(await files.get(asset).arrayBuffer());
      check(await identify(bytes2) === asset, "MISSING_ASSET");
      entries[asset] = bytes2;
    }
    const bytes = window.fflate.zipSync(entries, { level: 0 });
    check(bytes.length <= MAX_ARCHIVE, LIMIT);
    return new Blob([bytes], { type: "application/zip" });
  }
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request2 = indexedDB.open("elitesand-alert-demo-v1", 1);
      request2.onupgradeneeded = () => {
        request2.result.createObjectStore("library");
        request2.result.createObjectStore("media", { keyPath: "asset" });
      };
      request2.onerror = () => reject(request2.error);
      request2.onsuccess = () => {
        const handle = request2.result;
        handle.onversionchange = () => {
          handle.close();
          if (db === handle) {
            db = null;
            opening = null;
          }
        };
        resolve(handle);
      };
    });
  }
  function restore(raw) {
    if (raw === void 0) return { version: 1, items: [], active: {} };
    try {
      const { version, items, active } = raw;
      check(version === 1 && Array.isArray(items) && items.length <= MAX_ITEMS);
      check(active && typeof active === "object" && !Array.isArray(active));
      const records = items.map(cleanItem);
      const ids = /* @__PURE__ */ new Map();
      for (const { id, design } of records) {
        check(typeof id === "string" && /^[a-f0-9-]{36}$/.test(id) && !ids.has(id));
        ids.set(id, design.event);
      }
      for (const [event, id] of Object.entries(active)) check(ids.get(id) === event);
      const state = { version, items: records, active };
      json(state, MAX_LIBRARY);
      return state;
    } catch (_) {
      throw new StoreError(UNAVAILABLE);
    }
  }
  function capacity(files) {
    let total = 0;
    for (const [asset, file] of files) {
      check(file instanceof Blob && file.type === mediaType(asset) && file.size && file.size <= MAX_FILE, UNAVAILABLE);
      total += file.size;
    }
    check(files.size <= MAX_ASSETS && total <= MAX_DISK, LIMIT);
  }
  function transaction(write, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["library", "media"], write ? "readwrite" : "readonly");
      const index = tx.objectStore("library"), media = tx.objectStore("media");
      const raw = index.get("index"), rows = media.getAll();
      let error, value, files;
      tx.onabort = () => reject(error || tx.error);
      tx.oncomplete = () => resolve({ value, files });
      rows.onsuccess = () => {
        try {
          const state = restore(raw.result);
          files = new Map(rows.result.map((row) => [row.asset, row.file]));
          capacity(files);
          value = action(state, files);
          if (!write) return;
          json(state, MAX_LIBRARY);
          capacity(files);
          const previous = new Set(rows.result.map((row) => row.asset));
          for (const asset of previous) if (!files.has(asset)) media.delete(asset);
          for (const [asset, file] of files) if (!previous.has(asset)) media.add({ asset, file });
          index.put(state, "index");
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
    });
  }
  function list({ items, active }, files) {
    const used = new Set(items.flatMap((item) => refs(item.design)));
    const media = Array.from(files, ([asset, file]) => ({ ...describe(asset, file), used: used.has(asset) }));
    return { items, active, media };
  }
  function save(state, files, body) {
    const { items, active } = state;
    const id = body?.id || crypto.randomUUID();
    const index = items.findIndex((item2) => item2.id === id);
    if (body?.id) check(index >= 0, "NOT_FOUND");
    if (index < 0) check(items.length < MAX_ITEMS, LIMIT);
    const item = cleanItem({ id, name: body?.name, design: body?.design });
    requireFiles(item.design, files);
    const old = items[index]?.design.event;
    if (old && old !== item.design.event && active[old] === id) delete active[old];
    items[index < 0 ? items.length : index] = item;
    if (body.apply === true) active[item.design.event] = id;
    return { item, ...list(state, files) };
  }
  function edit(path, method, state, files, body) {
    const { items, active } = state;
    if (method === "POST") {
      if (path === "") return save(state, files, body);
      if (path === "/asset") {
        if (!files.has(body.asset)) files.set(body.asset, body.file);
        return describe(body.asset, body.file);
      }
      if (path === "/import") {
        for (const [asset, file] of body.files) if (!files.has(asset)) files.set(asset, file);
        return save(state, files, body.item);
      }
      if (path === "/activate") {
        const { event, id } = body;
        check(window.AlertDesign.events.includes(event) && typeof id === "string");
        if (id === "") delete active[event];
        else {
          const item = items.find((entry) => entry.id === id);
          check(item, "NOT_FOUND");
          check(item.design.event === event);
          requireFiles(item.design, files);
          active[event] = id;
        }
        return list(state, files);
      }
    }
    if (method === "DELETE" && path.startsWith("/")) {
      if (path.startsWith("/asset/")) {
        const asset = path.slice(7);
        check(files.has(asset), "NOT_FOUND");
        check(!items.some((item) => refs(item.design).includes(asset)), "ASSET_IN_USE");
        files.delete(asset);
      } else {
        const id = path.slice(1);
        const index = items.findIndex((entry) => entry.id === id);
        check(index >= 0, "NOT_FOUND");
        items.splice(index, 1);
        for (const event of Object.keys(active)) if (active[event] === id) delete active[event];
      }
      return list(state, files);
    }
    throw new StoreError("NOT_FOUND");
  }
  async function reconcile(files, fresh) {
    for (const [asset, data] of urls) {
      if (files.has(asset)) continue;
      URL.revokeObjectURL(data.url);
      urls.delete(asset);
    }
    for (const [asset, file] of files) {
      if (urls.has(asset)) continue;
      if (fresh?.get(asset) !== file) {
        check(await identify(new Uint8Array(await file.arrayBuffer())) === asset, "BAD_ASSET");
      }
      urls.set(asset, { file, url: URL.createObjectURL(file) });
    }
  }
  async function initialize() {
    try {
      const response = await fetch("alert-show/catalog.json");
      check(response.ok, UNAVAILABLE);
      catalog = await response.json();
      check(catalog && Array.isArray(catalog.tiers) && Array.isArray(catalog.donation), UNAVAILABLE);
      db = await openDatabase();
      const { files } = await transaction(false, () => {
      });
      await reconcile(files);
    } catch (error) {
      db?.close();
      db = null;
      opening = null;
      throw failure(error);
    }
  }
  function ready() {
    return opening ||= initialize();
  }
  async function dispatch(path, method, body, binary) {
    await ready();
    if (method === "GET" && path === "") {
      const { value: value2, files: files2 } = await transaction(false, list);
      await reconcile(files2);
      return { ...value2, pieceEditing: true, keyframes: true, composition: true, animationTools: true, studio: true };
    }
    if (method === "GET" && (binary || path.endsWith("/export"))) {
      const match = /^\/([a-f0-9-]{36})\/export$/.exec(path);
      check(match, "NOT_FOUND");
      const { value: value2, files: files2 } = await transaction(false, (state) => state.items.find((item) => item.id === match[1]));
      return archive(value2, files2);
    }
    let fresh;
    if (method === "POST") {
      if (path === "/asset") {
        const bytes = await upload(body, false);
        const asset = await identify(bytes);
        body = { asset, file: new Blob([bytes], { type: mediaType(asset) }) };
        fresh = /* @__PURE__ */ new Map([[asset, body.file]]);
      } else if (path === "/import") {
        body = await unpack(await upload(body, true));
        fresh = body.files;
      } else {
        body = JSON.parse(json(body, MAX_JSON + 1024));
        check(body && typeof body === "object");
      }
    }
    const { value, files } = await transaction(true, (state, files2) => edit(path, method, state, files2, body));
    await reconcile(files, fresh);
    return value;
  }
  let queue = Promise.resolve(), pending = 0;
  async function request(path, method = "GET", body, binary = false) {
    check(pending < 2, "BUSY");
    pending++;
    const result = queue.then(() => dispatch(path, method, body, binary));
    queue = result.catch(() => {
    });
    try {
      return await result;
    } catch (error) {
      throw failure(error);
    } finally {
      pending--;
    }
  }
  async function blob(asset) {
    if (!mediaType(asset)) return null;
    await ready();
    return urls.get(asset)?.file || null;
  }
  function url(asset) {
    return urls.get(asset)?.url || "";
  }
  window.AlertDemoStore = { ready, request, blob, url };
})();

;
// js/app-alert-designer.js
(function() {
  "use strict";
  const open = document.getElementById("alert-design-open");
  const D = window.AlertDesign, G = window.AlertGeometry;
  const pro = (key) => "alertDesign.edit." + key;
  const Studio = window.AlertStudio, sk = Studio.key, tr = Studio.tr;
  const Paint = window.AlertBrushControls;
  let inkBoxes = {};
  let official = [], solo = null, editing = null, presetId = "";
  const locked = (l) => !!l?.pinned || l?.inside && chain(l).some((p) => p.pinned);
  let resolved = [];
  function updateSignals() {
    resolved = D.resolveCues(design, D.values({ ...testValues(), eventType: design.event }));
  }
  function chain(l) {
    const parents = [];
    for (let parent = owner(l); parent; parent = owner(parent)) parents.push(parent);
    return parents;
  }
  function canContain(parent, layer) {
    if (!D.isFrame(parent) || parent === layer) return false;
    if (parent.effect === "paint" !== (layer.effect === "paint") || ["beat", "transition"].includes(layer.brush?.kind)) return false;
    const ancestors = chain(parent);
    if (ancestors.includes(layer)) return false;
    if (!D.isFrame(layer)) return ancestors.length < 8;
    return design.layers.every((child) => {
      const lineage = chain(child);
      return lineage.includes(layer) ? ancestors.length + lineage.indexOf(layer) + 2 <= 8 : ancestors.length < 8;
    });
  }
  function layerPose(l) {
    return D.poseAt(l, playhead, design.duration, resolved);
  }
  function scenePose() {
    return D.wholeAt(design, playhead, resolved);
  }
  function parentPose(l) {
    const p = layerPose(l);
    return p && { ...p, w: l.w, h: l.h, flipX: l.flipX, flipY: l.flipY };
  }
  if (!open || !D) return;
  const t = (key) => I18n.t(key.includes(".") ? key : "alertDesign." + key);
  const toolLabel = (key) => t("alertDesign.tool." + key);
  const owner = (l) => l.inside ? design.layers.find((f) => f.group === l.inside) : null;
  const nextGroup = () => Array.from({ length: D.maxLayers }, (_, i) => i + 1).find((id) => !design.layers.some((l) => l.group === id));
  const eventLabels = { sub: "alertShow.simSub", resub: "alertShow.simResub", gift: "alertShow.simGift", follow: "alertShow.simFollow", raid: "alertShow.simRaid", donation: "donation" };
  const parts = ["faceBox", "titleBox", "lineBox"];
  const words = [
    "titleBox",
    "lineBox",
    "heading",
    "byline",
    "message",
    "amount",
    "openingTitle",
    "openingCount",
    "middleTitle",
    "middleCount",
    "middleName",
    "middleLabel",
    "reaction",
    "cue"
  ];
  let labels = {}, extents = {};
  const images = "image/png,image/jpeg,image/gif,image/webp";
  const dialog = document.createElement("dialog");
  dialog.id = "alert-designer";
  dialog.setAttribute("aria-labelledby", "ad-title");
  dialog.setAttribute("data-i18n-skip", "");
  document.body.appendChild(dialog);
  const el = (id) => dialog.querySelector("#ad-" + id);
  const native = (key) => D.pieceKeys.includes(key);
  const finalCaption = (key) => key === "accent" && design.tier === "r4" && design.variant === 0;
  const textPart = (key) => words.includes(key) || finalCaption(key);
  const catalogBoxes = /* @__PURE__ */ new Map();
  let visibleBoxes = {}, boxKey = "", defaults = {};
  const sceneKey = () => design.tier + ":" + design.variant;
  const anchors = () => catalogBoxes.get(sceneKey()) || {};
  const point = (key) => typeof key === "number" ? design.layers[key] : native(key) ? design.pieces[key] || (defaults[key] ||= D.piece(anchors()[key] || {}, design.duration)) : design[key];
  function remember(key) {
    if (native(key) && !design.pieces[key]) design.pieces[key] = point(key);
  }
  function syncScene() {
    if (boxKey === sceneKey()) return;
    boxKey = sceneKey();
    visibleBoxes = {};
    labels = {};
    extents = {};
    defaults = {};
  }
  function discover(m) {
    if (!design || !m.boxes) return;
    const refs = anchors();
    const before = Object.keys(refs).length;
    const at = playhead / design.duration;
    const prev = Object.keys(visibleBoxes).join();
    visibleBoxes = m.boxes;
    Object.assign(labels, m.labels);
    extents = m.extents || {};
    const field = el("prop-text");
    if (field && !point(selected).type && textPart(selected) && field !== document.activeElement) {
      field.value = originalText(selected);
      syncNameOptions(field);
    }
    for (const [key, box] of Object.entries({ ...m.boxes, ...m.references })) {
      if (native(key) && !refs[key]) refs[key] = { at, ...box };
    }
    catalogBoxes.set(sceneKey(), refs);
    if (!drag && (before !== Object.keys(refs).length || prev !== Object.keys(visibleBoxes).join())) renderLayers();
    else if (!drag) bounds();
  }
  const isCard = () => design.variant === 0 && ["sub", "g1"].includes(design.tier);
  const fleetOrder = [
    "openingTitle",
    "openingCount",
    "middleTitle",
    "middleName",
    "middleLabel",
    "middleCount",
    "reaction",
    "cue",
    "heading",
    "byline",
    "amount",
    "accent",
    "vehicle",
    "scopeRim",
    "panelRim",
    "rays",
    "glints"
  ];
  const snowOrder = ["heading", "byline", "amount", "flakes", "snow", "globeSnow", "lights", "confetti", "globe"];
  function entries() {
    if (!design.base.visible) return editing ? [] : ["base"];
    const refs = anchors();
    const order = design.tier === "r4" && design.variant < 2 ? fleetOrder : refs.flakes || refs.globeSnow ? snowOrder : [];
    const keys = /* @__PURE__ */ new Set([...order, ...D.pieceKeys]);
    return [...isCard() ? parts : [], ...[...keys].filter((k) => refs[k] || design.pieces[k]), "base"];
  }
  let data, catalog, design, itemId, selected, tab, settings;
  let dirty = false, ready = false, playing = false, busy = false, msgId = "", timer, raf;
  let playhead = 1.5, bg = "grid", customBg = "#38535c", drag, start, warning;
  let allMotion = false;
  const undo = [], redo = [];
  let checkpoint, saved, lastField, lastEdit;
  const sample = { name: "Mika", months: 6, count: 5, viewers: 23, amount: "NT$ 500", message: "" };
  window.addEventListener("beforeunload", (event) => {
    if (dialog.open && dirty) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  const text = (parent, tag, value, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value != null) n.textContent = value;
    parent.appendChild(n);
    return n;
  };
  function button(parent, key, click, primary = false) {
    const b = text(parent, "button", t(key), "btn btn-sm" + (primary ? " btn-primary" : " btn-ghost"));
    b.type = "button";
    b.dataset.action = key;
    b.addEventListener("click", click);
    return b;
  }
  function input(parent, type, value, label) {
    const n = text(parent, "input", null, "input");
    n.type = type;
    n.value = value;
    n.setAttribute("aria-label", label);
    return n;
  }
  function options(select2, choices, value) {
    select2.replaceChildren();
    for (const [id, label] of choices) select2.add(new Option(label, id));
    select2.value = value;
  }
  function row(parent, key) {
    const label = text(parent, "label", "", "ad-row");
    text(label, "span", t(key));
    return label;
  }
  function status(s, error = false) {
    if (!el("status")) return;
    el("status").textContent = s;
    el("status").classList.toggle("ad-error", error);
  }
  function ask(key) {
    return new Promise((resolve) => {
      const d = text(dialog, "dialog", null, "ad-confirm");
      text(d, "h3", t(key));
      const r = text(d, "div", "", "ad-row");
      button(r, "common.close", () => d.close());
      button(r, "common.confirm", () => d.close("yes"), true);
      d.addEventListener("cancel", (event) => event.stopPropagation());
      d.onclose = () => {
        d.remove();
        resolve(d.returnValue === "yes");
      };
      d.showModal();
    });
  }
  const request = window.AlertDemoStore.request;
  async function work(fn) {
    if (busy) return;
    busy = true;
    el("editor").inert = true;
    status(t("working"));
    try {
      await fn();
    } catch (err) {
      const key = err.message === "UPDATE_SERVER" ? "updateServer" : err.message === "LIMIT_EXCEEDED" ? "full" : ["BAD_ASSET", "BAD_PACKAGE", "INVALID_DESIGN", "MISSING_ASSET"].includes(err.message) ? "fileError" : "error";
      status(t(key), true);
    } finally {
      busy = false;
      el("editor").inert = false;
      if (!design) {
        el("editor").querySelectorAll('input, select, button:not([data-action="common.close"])').forEach((control) => {
          control.disabled = true;
        });
      }
      el("foot-actions").inert = !design;
    }
  }
  function choose(accept, fn) {
    const file = document.createElement("input");
    file.type = "file";
    file.accept = accept;
    file.onchange = () => {
      if (!file.files[0] || !dialog.open) return;
      const body = new FormData();
      body.append("file", file.files[0]);
      work(() => fn(body));
    };
    file.click();
  }
  function upload(accept, callback) {
    choose(accept, async (body) => {
      const file = await request("/asset", "POST", body);
      data = await request("");
      const ext = file.asset.split(".").pop();
      if (!accept.split(",").some((kind) => kind === "." + ext || kind.endsWith("/" + (ext === "jpg" ? "jpeg" : ext)))) {
        throw new Error("BAD_ASSET");
      }
      callback(file);
    });
  }
  function templateName(v) {
    const key = (v.tier[0] === "d" ? "donation.v." : "alertShow.v.") + v.tier + "." + v.index;
    const val = t(key);
    const name = val === key ? v.name : val;
    return (["r", "g", "d"].includes(v.tier[0]) ? v.tier.toUpperCase() + " · " : "") + name;
  }
  function defaultDesign(event, template) {
    const v = template || D.choices(event, catalog)[0];
    return D.normalize({ version: 1, event, variant: v.index, tier: v.tier, duration: v.dur, layers: [] }, catalog);
  }
  function load(item, event = "sub") {
    allMotion = false;
    window.AlertControls.reset();
    Studio.reset();
    solo = null;
    el("search").value = "";
    presetId = item?.preset || "";
    itemId = item?.id || "";
    design = item ? D.normalize(item.design, catalog) : defaultDesign(event);
    boxKey = "";
    syncScene();
    playhead = restTime();
    el("now").checked = !design.base.visible && design.layers.length > 12;
    selected = initialSelection();
    tab = "style";
    dirty = false;
    el("name").value = item?.name || t(eventLabels[design.event]) + " · " + templateName(D.choices(design.event, catalog)[0]);
    undo.length = redo.length = 0;
    saved = checkpoint = snapshot();
    lastField = null;
    refresh();
  }
  function loadActive(event) {
    load(data.items.find((i) => i.id === data.active[event]), event);
  }
  function restTime() {
    return !design.base.visible && design.layers.length > 12 ? +(design.duration * 0.68).toFixed(2) : Math.min(3, design.duration * 0.53);
  }
  function initialSelection() {
    if (!design.base.visible && design.layers.length) {
      const active = (l) => l.visible && (!l.inside || owner(l)?.visible) && inRange(l);
      const text2 = design.layers.findIndex((l) => (l.type === "text" || ["word", "label", "headline", "counter"].includes(l.brush?.kind)) && active(l));
      const index = text2 < 0 ? design.layers.findIndex(active) : text2;
      return index < 0 ? design.layers.length - 1 : index;
    }
    return isCard() && design.lineBox.visible ? "lineBox" : "base";
  }
  function showState() {
    el("undo").disabled = !undo.length;
    el("redo").disabled = !redo.length;
    const current = itemId && data.active[design.event] === itemId;
    el("unbind").hidden = !data.active[design.event];
    el("trial").disabled = el("export").disabled = !itemId || dirty;
    el("trial").title = el("export").title = dirty || !itemId ? t("needsSave") : "";
    el("delete").disabled = !itemId;
    el("copy").disabled = !itemId;
    el("badge").textContent = dirty ? t("dirty") : current ? t("active") : "";
    status(editing ? tr("editing") : t(current ? "activeEdit" : "applyHint"));
  }
  function save(apply, copy) {
    const name = el("name").value.trim();
    if (!name) {
      el("name").focus();
      return;
    }
    if (editing) return finishComposition(true);
    if (!design.base.visible && !design.audio?.some((s) => s.enabled) && !design.layers.some((l) => l.visible && !["beat", "transition"].includes(l.brush?.kind)) && !design.code.enabled && !design.sound.enabled) {
      status(t("blank"), true);
      return;
    }
    work(async () => {
      const id = copy ? "" : itemId;
      data = await request("", "POST", {
        ...id ? { id } : {},
        name: copy ? name.slice(0, 73) + " (2)" : name,
        design: D.normalize(design, catalog),
        apply
      });
      itemId = data.item.id;
      design = data.item.design;
      solo = null;
      presetId = "";
      defaults = {};
      el("name").value = data.item.name;
      dirty = false;
      saved = checkpoint = snapshot();
      lastField = null;
      refresh();
      status(t(apply ? "active" : "saved") + " · " + data.item.name);
    });
  }
  function snapshot() {
    return JSON.stringify({ name: el("name").value, design });
  }
  function stepHistory(from, to) {
    if (!from.length || drag || busy) return;
    to.push(checkpoint);
    checkpoint = from.pop();
    const state = JSON.parse(checkpoint);
    design = state.design;
    solo = null;
    el("name").value = state.name;
    defaults = {};
    syncScene();
    if (!listKeys().includes(selected)) selected = "base";
    playhead = Math.min(playhead, design.duration - 1e-3);
    dirty = checkpoint !== saved;
    lastField = null;
    refresh();
  }
  function setDirty() {
    if (drag) {
      drag.moved = true;
      return;
    }
    const next = snapshot();
    if (next === checkpoint) return;
    const field = document.activeElement;
    const now = performance.now();
    if (!field?.matches("input:not([type=checkbox]),textarea") || field !== lastField || now - lastEdit > 750) {
      undo.push(checkpoint);
      let bytes = undo.reduce((n, v) => n + v.length, 0);
      while (undo.length > 1 && (undo.length > 60 || bytes > 12e6)) bytes -= undo.shift().length;
    }
    lastField = field;
    lastEdit = now;
    redo.length = 0;
    checkpoint = next;
    dirty = next !== saved;
    showState();
  }
  function post(command) {
    if (ready && dialog.open) el("frame").contentWindow.postMessage({ ...command, target: "alert-show-stage" }, location.origin);
  }
  function testValues() {
    return {
      name: sample.name,
      n: design.event === "raid" ? sample.viewers : design.event === "gift" ? sample.count : 0,
      months: design.event === "resub" ? sample.months : 0,
      message: ["resub", "donation"].includes(design.event) ? sample.message : "",
      amountText: design.event === "donation" ? sample.amount : ""
    };
  }
  function trial() {
    if (!itemId || dirty) return;
    window.AlertDemo.preview(design, testValues(), el("name").value);
  }
  function cancelPreview() {
    clearTimeout(timer);
    timer = null;
    cancelAnimationFrame(raf);
    raf = 0;
    msgId = "";
    playing = false;
  }
  function preview(play = false) {
    cancelPreview();
    if (!design || !dialog.open) return;
    playing = play;
    el("play").textContent = t(play ? "stop" : "play");
    el("surface").classList.toggle("is-playing", play);
    if (!ready) return;
    warning = false;
    msgId = "edit-" + performance.now();
    if (play) {
      playhead = 0;
      filterLayers();
      updateTime();
    }
    const lang = I18n.current();
    post({
      type: "play",
      id: msgId,
      lang,
      tier: design.tier,
      variant: design.variant,
      eventType: design.event,
      inspectParts: !play && !catalogBoxes.has(sceneKey()) && design.base.visible,
      titleOverride: design.event === "follow" ? t("alertShow.followTitle") : "",
      design: previewDesign(),
      meter: true,
      ...testValues(),
      volume: (settings?.alerts?.volume ?? 70) / 100,
      ...play ? {} : { frameAt: playhead, muted: true }
    });
  }
  function updateTime() {
    el("seek").max = design.duration;
    el("seek").value = playhead;
    el("clock").textContent = playhead.toFixed(2) + " / " + design.duration.toFixed(2) + " s";
    const cursor = el("cursor");
    if (cursor) cursor.style.transform = "translateX(" + playhead / design.duration * 100 + "%)";
  }
  function tick(now) {
    if (!playing) return;
    const before = Math.floor(playhead * 10);
    playhead = Math.min(design.duration, Math.max(0, (now - start) / 1e3));
    if (Math.floor(playhead * 10) !== before && design.layers.length >= 5 && playhead >= nextFilter) filterLayers();
    updateTime();
    if (playhead < design.duration) raf = requestAnimationFrame(tick);
  }
  window.addEventListener("message", (e) => {
    if (!dialog.open || e.origin !== location.origin || e.source !== el("frame").contentWindow || e.data?.source !== "alert-show-stage") return;
    const m = e.data;
    if (m.type === "ready") {
      ready = true;
      if (settings?.alerts?.character) post({ type: "character", character: settings.alerts.character });
      preview();
      return;
    }
    if (!msgId || m.id !== msgId) return;
    if (m.type === "design-meter") el("meter").textContent = m.fps + " fps · " + m.quality + "%";
    if (m.type === "frame") {
      inkBoxes = m.inkBoxes || {};
      discover(m);
      if (point(selected)?.effect === "paint") bounds();
    }
    if (m.type === "started" && playing) {
      start = performance.now();
      raf = requestAnimationFrame(tick);
    }
    if (m.type === "ended" && playing && m.reason === "finished") {
      playhead = restTime();
      filterLayers();
      if (["motion", "animate", "audio"].includes(tab) || point(selected).tracks) inspector();
      updateTime();
      preview();
    }
    if (m.type === "error" || m.type === "design-warning") {
      warning = true;
      status(t(["CSS", "HTML", "SCRIPT"].includes(m.error) || m.error?.startsWith("DRAW_") ? "codeError" : "loadError"), true);
    } else if (m.type === "frame" && !warning && el("status").classList.contains("ad-error")) showState();
  });
  function schedule() {
    if (timer) return;
    cancelPreview();
    timer = setTimeout(() => preview(), 65);
  }
  function renderSelectors() {
    el("event").value = design.event;
    options(el("library"), [["", t("new")], ["blank", t("new") + " · " + t("newBlank")], ...data.items.filter((i) => i.design.event === design.event).map((i) => [i.id, (data.active[design.event] === i.id ? t("current") + " · " : "") + i.name])], itemId);
    const presets = D.choices(design.event, catalog);
    const examples = official.filter((p) => p.design.event === design.event);
    options(
      el("preset"),
      [["blank", t("newBlank")], ...examples.map((p) => ["studio:" + p.id, tr("official") + " · " + p.name]), ...presets.map((v) => [v.tier + ":" + v.index, templateName(v)])],
      presetId || (!design.base.visible ? "blank" : design.tier + ":" + design.variant)
    );
    compositionMenu();
    el("duration").value = design.duration;
  }
  function layerLabel(key) {
    const l = point(key);
    if (typeof key === "number" && l.label) return l.label;
    if (l.brush?.kind === "motif") return window.AlertMotifControls.label(l.brush.params.slot);
    if (l.effect === "paint") return Paint.label(l.brush.kind) + " " + (key + 1);
    if (l.effect === "component") return design.components.find((c) => c.id === l.component)?.name || tr("component");
    if (l.type === "effect") return toolLabel(l.effect === "art" ? l.icon : l.effect) + " " + (key + 1);
    if (finalCaption(key)) return t("alertDesign.piece.finalCaption");
    if (design.tier === "r4" && design.variant < 2 && ["heading", "amount", "byline"].includes(key)) {
      return t("alertDesign.piece.final" + key);
    }
    const theme = design.variant - (design.tier[0] === "d" ? 8 : design.tier[0] === "r" ? 2 : 5);
    if (theme === 2 && key === "lights") return t("alertDesign.piece.globeLights");
    if (theme === 2 && key === "confetti") return t("alertDesign.piece.burst");
    if (theme >= 0 && key === "snow") return t("alertDesign.piece.dots");
    if (native(key)) return t("alertDesign.piece." + key);
    if (key === "base") return t("base");
    if (typeof key !== "number") return t(key);
    return l.type === "text" ? l.text.slice(0, 32) || t("text") : t(l.type) + " " + (key + 1);
  }
  function select(key, jump = true) {
    selected = key;
    allMotion = false;
    if (jump && native(key) && !visibleBoxes[key] && anchors()[key]) {
      const b = design.base;
      seek(b.delay + anchors()[key].at * ((b.end > b.delay ? b.end : design.duration) - b.delay));
    }
    if (jump && typeof key === "number") {
      const l = point(key), family = [l, ...chain(l)];
      const start2 = Math.max(...family.map((v) => v.delay));
      const end = Math.min(...family.map((v) => v.end > v.delay ? v.end : design.duration));
      if (playhead < start2 || playhead >= end) seek(start2 + Math.min(0.7, (end - start2) / 2));
    }
    if (tab !== "motion" && tab !== "stack" && !(tab === "animate" && typeof key === "number")) tab = "style";
    renderLayers();
    inspector();
    el("props").scrollTop = 0;
    revealSelection();
  }
  function revealSelection() {
    if (typeof selected !== "number") return;
    for (const id of ["layers", "tracks"]) {
      const list = el(id), row2 = list.querySelector('[data-custom="' + selected + '"]');
      if (!row2 || row2.hidden) continue;
      const view = list.getBoundingClientRect(), r = row2.getBoundingClientRect();
      if (r.top < view.top) list.scrollTop += r.top - view.top;
      else if (r.bottom > view.bottom) list.scrollTop += r.bottom - view.bottom;
    }
  }
  function listKeys() {
    const custom = [...design.layers.keys()].reverse();
    const top = custom.filter((i) => !point(i).inside);
    const group = (i) => D.isFrame(point(i)) ? [...custom.filter((j) => point(j).inside === point(i).group).flatMap(group), i] : [i];
    return [...top.filter((i) => !point(i).behind).flatMap(group), ...entries(), ...top.filter((i) => point(i).behind).flatMap(group)];
  }
  function inRange(l) {
    return playhead >= l.delay && (l.end <= l.delay || playhead < l.end) && (!l.inside || inRange(owner(l)));
  }
  let nextFilter = 0;
  function filterLayers() {
    nextFilter = Infinity;
    for (const l of design.layers) {
      if (l.delay > playhead) nextFilter = Math.min(nextFilter, l.delay);
      if (l.end > playhead) nextFilter = Math.min(nextFilter, l.end);
    }
    const now = el("now");
    if (!now) return;
    now.parentElement.hidden = design.layers.length < 5;
    const query = el("search").value.trim().toLowerCase();
    const tags = tr("tags").split("/");
    const matches = (l) => ((l.label || "") + " " + (l.text || "") + " " + (tags[l.tag] || "") + " " + (l.effect || l.type)).toLowerCase().includes(query);
    for (const r of dialog.querySelectorAll("[data-custom]")) {
      const key = +r.dataset.custom, active = inRange(point(key));
      const l = point(key), ancestors = chain(l);
      const hide = query ? !(matches(l) || ancestors.some(matches) || layerLabel(key).toLowerCase().includes(query)) : ancestors.some((p) => p.folded) || now.checked && design.layers.length >= 5 && !active && selected !== key;
      if (r.hidden !== hide) r.hidden = hide;
      r.classList.toggle("ad-inactive", !active);
    }
  }
  function renderLayers() {
    const list = el("layers");
    list.replaceChildren();
    for (const key of listKeys()) {
      const l = point(key);
      const r = text(list, "div", "", "ad-layer" + (selected === key ? " chosen" : "") + (parts.includes(key) ? " ad-part" : ""));
      r.dataset.layer = key;
      if (typeof key === "number") {
        r.dataset.custom = key;
        const chip = (label, title, fn, on = false) => {
          const b = text(r, "button", label, "ad-layer-tool" + (on ? " on" : ""));
          b.type = "button";
          b.title = tr(title);
          b.setAttribute("aria-label", b.title + " · " + layerLabel(key));
          b.onclick = fn;
          return b;
        };
        if (l.tag) r.dataset.tag = l.tag;
        if (D.isFrame(l)) chip(l.folded ? "▸" : "▾", "fold", () => {
          l.folded = !l.folded;
          changed(true);
        }, true);
        chip("S", "solo", () => {
          solo = solo === l ? null : l;
          renderLayers();
          preview();
        }, solo === l);
        chip("L", l.pinned ? "unlock" : "pin", () => {
          l.pinned = !l.pinned;
          changed(true);
        }, !!l.pinned);
        if (l.inside) {
          r.classList.add("ad-child");
          r.style.setProperty("--ad-depth", chain(l).length);
        }
      }
      if (native(key)) r.classList.add("ad-piece");
      if (native(key) && !visibleBoxes[key]) {
        r.classList.add("ad-inactive");
        const at = anchors()[key]?.at;
        if (at != null) r.title = t("jumpTo") + " " + (at * design.duration).toFixed(2) + " s";
      }
      const name = text(r, "button", layerLabel(key), "ad-layer-label");
      name.type = "button";
      name.title = name.textContent;
      name.onclick = () => select(key);
      if (l.component) name.ondblclick = () => beginComposition(l.component);
      if (typeof key === "number" && (l.delay || l.end)) {
        text(r, "small", l.delay.toFixed(2) + " s");
        name.title += " · " + l.delay + " – " + (l.end || design.duration) + " s";
      }
      if (native(key) && !visibleBoxes[key] && anchors()[key]) {
        text(r, "small", (anchors()[key].at * design.duration).toFixed(1) + " s");
      }
      const toggle = text(r, "button", l.visible ? "−" : "+", "ad-icon");
      toggle.type = "button";
      toggle.title = (l.visible ? t("hide") : t("visible")) + " · " + name.textContent;
      toggle.setAttribute("aria-label", toggle.title);
      toggle.disabled = !!locked(l) || !!editing && key === "base";
      toggle.onclick = () => {
        remember(key);
        l.visible = !l.visible;
        if (!design.base.visible && (parts.includes(selected) || native(selected))) selected = "base";
        changed(true);
      };
      r.classList.toggle("off", !l.visible);
    }
    const editable = typeof selected === "number" && !locked(point(selected));
    for (const id of ["front", "back", "clone", "remove"]) el(id).disabled = !editable;
    if (editable) {
      el("front").disabled = sibling(1) < 0;
      el("back").disabled = sibling(-1) < 0;
    }
    bounds();
    tracks();
  }
  function changed(full = false) {
    updateSignals();
    syncScene();
    remember(selected);
    setDirty();
    playhead = Math.min(playhead, design.duration - 1e-3);
    if (full) {
      renderSelectors();
      renderLayers();
      inspector();
    } else {
      bounds();
      tracks();
    }
    schedule();
  }
  function refresh() {
    updateSignals();
    syncScene();
    renderSelectors();
    renderLayers();
    inspector();
    revealSelection();
    showState();
    preview();
  }
  function add(l) {
    if (design.layers.length >= D.maxLayers) return status(t("limit"), true);
    if (countScene({ ...design, layers: [...design.layers, l] }) > D.limits.expanded) return status(tr("limit"), true);
    el("search").value = "";
    solo = null;
    if (D.isFrame(l)) l.group = nextGroup();
    if (l.uid) delete l.uid;
    selected = design.layers.push(D.layer(l, design.duration)) - 1;
    allMotion = false;
    tab = "style";
    changed(true);
    el("props").scrollTop = 0;
    revealSelection();
  }
  function compositionMenu() {
    const menu = el("components");
    menu.hidden = !!editing;
    for (const k of ["event", "library", "preset"]) el(k).parentElement.hidden = !!editing;
    el("export").parentElement.hidden = !!editing;
    el("left").querySelector('[data-action="restore"]').hidden = !!editing;
    el("foot-actions").hidden = !!editing;
    for (const b of el("actions").children) {
      b.hidden = !!editing && ["saveAs", "apply"].includes(b.dataset.action);
      if (b.dataset.action === "save") b.textContent = editing ? tr("finish") : t("save");
    }
    el("title").textContent = editing ? tr("component") : t("title");
    el("name").maxLength = editing ? 60 : 80;
    if (editing) return;
    options(menu, [["", tr("library") + " · " + (design.components?.length || 0)], ["create", tr("create")], ["capture", tr("capture")]], "");
    for (const c of design.components || []) {
      menu.add(new Option(tr("use") + " · " + c.name, "use:" + c.id));
      menu.add(new Option(tr("edit") + " · " + c.name, "edit:" + c.id));
      if (!design.layers.some((l) => l.component === c.id)) menu.add(new Option(tr("remove") + " · " + c.name, "remove:" + c.id));
    }
    for (const item of data.items) if (item.id !== itemId) for (const c of item.design.components || []) {
      menu.add(new Option(tr("reuse") + " · " + item.name + " / " + c.name, "copy:" + item.id + ":" + c.id));
    }
  }
  const instance = (id) => ({ type: "effect", effect: "component", component: id, x: 960, y: 540 });
  const countScene = (d) => d.layers.reduce((n, l) => n + 1 + (l.component ? (d.components?.find((c) => c.id === l.component)?.layers.length || 0) + 1 : 0), 0);
  async function chooseComposition(value) {
    if (editing || !value) return;
    const [action, ref, other] = value.split(":"), lib = design.components || [];
    if (action === "edit") return beginComposition(+ref);
    if (action === "remove") {
      if (!await ask(sk("remove"))) return;
      design.components = lib.filter((c) => c.id !== +ref);
      return changed(true);
    }
    if (action === "use") return add(instance(+ref));
    if (lib.length >= D.limits.components || action !== "capture" && design.layers.length >= D.maxLayers) return status(tr("limit"), true);
    let id = 1;
    while (lib.some((c) => c.id === id)) id++;
    if (action === "create") return beginComposition(id, true);
    if (action === "copy") {
      const component = data.items.find((v) => v.id === ref)?.design.components?.find((c) => c.id === +other);
      if (!component) return;
      if (countScene(design) + component.layers.length + 2 > D.limits.expanded) return status(tr("limit"), true);
      design.components = [...lib, { ...structuredClone(component), id }];
      return add(instance(id));
    }
    const root = point(selected), layers = design.layers.filter((l) => l === root || chain(l).includes(root));
    const coupled = layers.some((l) => l.link?.track || l.component || l.pinned || l.uid && design.cues.some((c) => c.source === l.uid && c.trigger !== "time"));
    if (root.inside || !layers.length || coupled) return status(tr("captureHint"), true);
    if (countScene(design) + 2 > D.limits.expanded) return status(tr("limit"), true);
    const name = layerLabel(selected);
    const host = D.layer({ ...instance(id), behind: root.behind }, design.duration);
    root.behind = false;
    design.components = [...lib, { id, name, duration: design.duration, layers }];
    design.layers = design.layers.filter((l) => !layers.includes(l) || l === root);
    selected = design.layers.indexOf(root);
    design.layers[selected] = host;
    solo = null;
    tab = "style";
    changed(true);
  }
  function beginComposition(id, fresh = false) {
    const component = design.components?.find((c) => c.id === id);
    if (editing || !fresh && !component) return;
    editing = {
      design,
      selected,
      dirty,
      itemId,
      saved,
      checkpoint,
      undo: undo.slice(),
      redo: redo.slice(),
      name: el("name").value,
      presetId,
      playhead,
      solo,
      id,
      fresh,
      filter: el("search").value,
      now: el("now").checked
    };
    const draft = defaultDesign(design.event);
    draft.base.visible = false;
    draft.sound.enabled = false;
    draft.duration = design.duration;
    if (component) Object.assign(draft, component);
    load({ name: component?.name || tr("component") + " " + id, design: draft });
  }
  function finishComposition(accept) {
    const parent = editing;
    let result = parent.design;
    if (accept) {
      const { layers, duration, whole, camera, cues } = design;
      const component = { id: parent.id, name: el("name").value.trim(), layers, duration, whole, camera, cues };
      const components = parent.design.components?.slice() || [];
      const list = parent.design.layers.slice();
      if (parent.fresh) {
        components.push(component);
        list.push(instance(parent.id));
      } else components[components.findIndex((c) => c.id === parent.id)] = component;
      try {
        result = D.normalize({ ...parent.design, layers: list, components }, catalog);
      } catch {
        return status(tr("limit"), true);
      }
    }
    editing = null;
    design = result;
    ({ itemId, dirty, saved, checkpoint, playhead, presetId, selected } = parent);
    solo = accept ? null : parent.solo;
    if (accept && parent.fresh) selected = result.layers.length - 1;
    el("name").value = parent.name;
    el("search").value = parent.filter;
    el("now").checked = parent.now;
    undo.splice(0, undo.length, ...parent.undo);
    redo.splice(0, redo.length, ...parent.redo);
    tab = "style";
    lastField = null;
    allMotion = false;
    if (accept) setDirty();
    refresh();
  }
  let styleBuffer;
  function effectPresets({ pane, l }) {
    const line = text(pane, "div", "", "ad-actions");
    button(line, sk("copyStyle"), () => {
      styleBuffer = structuredClone({
        stack: l.stack,
        grade: l.grade,
        blend: l.blend,
        keys: Object.entries(l.tracks || {}).filter(([k]) => /^(stack|grade)\./.test(k))
      });
      inspector();
    });
    button(line, sk("pasteStyle"), () => {
      const { stack, grade, blend, keys } = structuredClone(styleBuffer);
      const tracks2 = Object.fromEntries([...Object.entries(l.tracks || {}).filter(([k]) => !/^(stack|grade)\./.test(k)), ...keys]);
      if (Object.keys(tracks2).length > D.limits.tracks) return status(tr("limit"), true);
      Object.assign(l, { stack, grade, blend, tracks: D.layer({ ...l, tracks: tracks2 }, design.duration).tracks });
      changed(true);
    }).disabled = !styleBuffer;
  }
  function isolated(key) {
    if (!solo || !design.layers.includes(solo)) return true;
    if (typeof key !== "number") return false;
    const l = point(key);
    return l.brush?.kind === "beat" || l === solo || chain(l).includes(solo) || chain(solo).includes(l);
  }
  function previewDesign() {
    if (solo && !design.layers.includes(solo)) solo = null;
    if (!solo) return design;
    return {
      ...design,
      base: { ...design.base, visible: false },
      code: { ...design.code, enabled: false },
      layers: design.layers.map((l, i) => isolated(i) ? l : { ...l, visible: false })
    };
  }
  function insertMenu() {
    const menu = el("insert");
    menu.setAttribute("aria-label", toolLabel("insert"));
    menu.add(new Option(toolLabel("insert"), ""));
    for (const [group, choices] of [
      ["layers", ["text", "uploadArt", "group", "frame", "shape", "art", "ticker", "badge"]],
      ["scenery", ["clouds", "ocean", "fleet", "wave"]],
      ["lighting", ["rays", "lines", "burst", "flash", "led"]],
      ["particles", ["particles", "confetti", "coins", "fireworks"]]
    ]) {
      const section = text(menu, "optgroup");
      section.label = group === "layers" ? t(group) : toolLabel(group);
      for (const key of choices) section.append(new Option(key === "text" ? t(key) : key === "particles" ? t(pro("emitter")) : toolLabel(key), key));
    }
    menu.add(new Option(t("alertDesign.brush.core.motifs"), "motifs"));
    Paint.menu(menu);
    menu.onchange = () => {
      const effect = menu.value;
      menu.value = "";
      if (!effect) return;
      if (effect === "text" || effect === "uploadArt") {
        return dialog.querySelector('[data-action="' + (effect === "text" ? "addText" : "addImage") + '"]').click();
      }
      if (effect === "motifs") return window.AlertMotifControls.open({ dialog, text, button, templateName, design }, (items) => {
        if (design.layers.length + items.length > D.maxLayers || countScene(design) + items.length > D.limits.expanded) {
          status(tr("limit"), true);
          return false;
        }
        el("search").value = "";
        solo = null;
        selected = design.layers.push(...items.map((item2) => D.layer(item2, design.duration))) - 1;
        allMotion = false;
        tab = "style";
        changed(true);
        el("props").scrollTop = 0;
        revealSelection();
        return true;
      });
      if (effect.startsWith("paint:")) return add({ type: "effect", effect: "paint", brush: { kind: effect.slice(6) } });
      const item = { type: "effect", effect };
      if (effect === "ticker" || effect === "badge") item.text = design.event === "raid" ? "RAID" : t(eventLabels[design.event]);
      add(item);
    };
  }
  function mount(l, mask, keep = false) {
    if (owner(l) === mask || mask && !canContain(mask, l)) return;
    if (l.effect === "paint") {
      l.inside = mask?.group || 0;
      return;
    }
    if (!mask || keep || mask.effect === "group") {
      const pose = (frame) => parentPose(frame) || { ...frame, scale: frame.groupScale / 100 };
      let center = { ...l };
      for (const frame of chain(l)) center = G.world(center, pose(frame));
      if (mask) for (const frame of [...chain(mask).reverse(), mask]) center = G.inverse(center.x, center.y, pose(frame));
      l.inside = mask?.group || 0;
      l.x = bound(center.x, mask ? -1920 : 0, mask ? 3840 : 1920);
      l.y = bound(center.y, mask ? -1080 : 0, mask ? 2160 : 1080);
      return;
    }
    l.inside = mask.group;
    l.x = mask.w / 2;
    l.y = mask.h / 2;
    l.delay = mask.delay;
    l.end = mask.end;
    if (["rays", "lines", "burst", "flash", "led", "shape", "particles"].includes(l.effect)) {
      l.w = mask.w;
      l.h = mask.h;
    }
  }
  function sibling(step) {
    const l = point(selected);
    for (let i = selected + step; design.layers[i]; i += step) {
      const other = design.layers[i];
      if (other.inside === l.inside && (l.inside || l.behind === other.behind)) return i;
    }
    return -1;
  }
  function originalText(key) {
    const name = sample.name;
    if (key === "lineBox" && design.caption) return design.caption;
    if (key === "titleBox" && design.title) return design.title;
    if (["amount", "middleCount", "openingCount"].includes(key)) {
      if (design.event === "donation") return "{amount}";
      if (design.event === "raid") return "{viewers}";
      return design.event === "resub" ? "{months}" : "{count}";
    }
    if (key === "message") return "{message}";
    if (key === "middleName") return "{name}";
    if (labels[key]) return name ? labels[key].replace(name, "{name}") : labels[key];
    if (["lineBox", "byline"].includes(key)) return design.caption || "{name}";
    return design.title || (design.event === "follow" ? t("alertShow.followTitle") : t(eventLabels[design.event]));
  }
  function syncNameOptions(field) {
    for (const key of ["accent", "nameSize"]) {
      const row2 = el("prop-" + key)?.closest(".ad-row");
      if (row2) row2.hidden = !field.value.includes("{name}");
    }
  }
  function textSettings(key, l) {
    if (l.type === "text") return l;
    if (l.type || !textPart(key)) return null;
    const card = parts.includes(key);
    const value = D.layer({
      type: "text",
      text: originalText(key),
      originalText: !(key === "lineBox" && design.caption || key === "titleBox" && design.title),
      size: key === "lineBox" ? 40 : key === "titleBox" ? 84 : Math.min(160, Math.round(l.h * 0.72)),
      align: card ? "left" : "center",
      wrap: key === "message",
      outline: key === "lineBox" ? 0 : 5,
      shadow: key === "lineBox" ? 0 : 6,
      accent: "#ffffff"
    });
    for (const prop of Object.keys(l)) delete value[prop];
    return new Proxy(value, {
      set(obj, prop, v) {
        if (!l.type && prop !== "text") obj.text = originalText(key);
        obj[prop] = v;
        if (!l.type) Object.assign(l, obj);
        l[prop] = v;
        return true;
      }
    });
  }
  function replaceArt(key, file) {
    design.pieces[key] = D.piece({ ...point(key), type: file.kind, asset: file.asset, visible: true }, design.duration);
    tab = "style";
    changed(true);
  }
  function move(step) {
    const a = design.layers;
    const target = sibling(step);
    if (!a[target]) return;
    [a[selected], a[target]] = [a[target], a[selected]];
    selected = target;
    changed(true);
  }
  function shownBox(l) {
    const p = layerPose(l);
    return p ? { ...l, x: p.x, y: p.y, angle: p.angle, w: l.w * p.scale, h: l.h * p.scale } : { ...l, visible: false };
  }
  function boxOf(key, includeOverflow = true) {
    let box = sceneBox(key);
    const l = point(key);
    if (l.effect === "paint" && (!inkBoxes[key] || ["beat", "transition"].includes(l.brush.kind))) return { ...box, visible: false };
    const overflow = includeOverflow && l.type === "text" && !l.autoFit && extents[key];
    if (overflow) {
      const extra = Math.max(0, overflow.w / l.w - 1) * box.w;
      const offset = (l.align === "left" ? 1 : l.align === "right" ? -1 : 0) * extra / 2;
      box.x += offset * Math.cos(box.angle * Math.PI / 180);
      box.y += offset * Math.sin(box.angle * Math.PI / 180);
      box.w += extra;
      box.h *= Math.max(1, overflow.h / l.h);
    }
    if (l.effect === "paint" && inkBoxes[key]) Object.assign(box, inkBoxes[key]);
    for (const frame of l.effect === "paint" ? [] : chain(l)) {
      const parent = parentPose(frame);
      if (!parent) return { ...box, visible: false };
      box = G.world(box, parent);
    }
    const group = scenePose();
    if (!group) return { ...box, visible: false };
    const a = group.angle * Math.PI / 180;
    const x = (box.x - 960) * group.scale, y = (box.y - 540) * group.scale;
    return {
      ...box,
      x: 960 + group.x + x * Math.cos(a) - y * Math.sin(a),
      y: 540 + group.y + x * Math.sin(a) + y * Math.cos(a),
      angle: box.angle + group.angle,
      w: box.w * group.scale,
      h: box.h * group.scale
    };
  }
  function sceneBox(key, includeMotion = true) {
    const p = includeMotion ? shownBox(point(key)) : point(key);
    if (!parts.includes(key) && !native(key)) return p;
    const b = shownBox(design.base);
    const ref = p.ref, box = visibleBoxes[key] || ref;
    const scale = !ref && design.tier === "g1" ? 1.15 : 1;
    const def = ref || defaultDesign(design.event)[key];
    const ox = ref ? (box.x - ref.x) * p.w / ref.w : (scale - 1) * (def.x - 60);
    const oy = ref ? (box.y - ref.y) * p.h / ref.h : (scale - 1) * (def.y - 860);
    const a = p.angle * Math.PI / 180;
    const dx = (p.x + ox * Math.cos(a) - oy * Math.sin(a) - 960) * b.w / 1920;
    const dy = (p.y + oy * Math.cos(a) + ox * Math.sin(a) - 540) * b.h / 1080;
    const r = b.angle * Math.PI / 180;
    return {
      x: b.x + dx * Math.cos(r) - dy * Math.sin(r),
      y: b.y + dy * Math.cos(r) + dx * Math.sin(r),
      w: p.w * (ref ? box.w / ref.w : scale) * b.w / 1920,
      h: p.h * (ref ? box.h / ref.h : scale) * b.h / 1080,
      angle: p.angle + b.angle,
      visible: p.visible && b.visible
    };
  }
  function bounds() {
    const box = boxOf(selected);
    const border = el("selection");
    el("resize").hidden = point(selected).effect === "component" || !!locked(point(selected));
    border.hidden = !isolated(selected) || !box.visible || native(selected) && !visibleBoxes[selected] || selected === "base" && box.w === 1920 && box.h === 1080 && box.x === 960 && box.y === 540;
    Object.assign(border.style, {
      width: box.w / 19.2 + "%",
      height: box.h / 10.8 + "%",
      left: box.x / 19.2 + "%",
      top: box.y / 10.8 + "%",
      transform: "translate(-50%,-50%) rotate(" + box.angle + "deg)"
    });
  }
  function selectedFrame() {
    return tab === "motion" && !allMotion && point(selected).frames.find((k) => k.at === +playhead.toFixed(2));
  }
  function hit(key, x, y) {
    if (native(key) && !visibleBoxes[key]) return false;
    const l = point(key);
    if (!l.visible || !inRange(l)) return false;
    const b = boxOf(key);
    if (!b.visible || !b.w || !b.h) return false;
    const a = -b.angle * Math.PI / 180, dx = x - b.x, dy = y - b.y;
    const u = (dx * Math.cos(a) - dy * Math.sin(a)) * (b.flipX ? -1 : 1);
    const v = (dx * Math.sin(a) + dy * Math.cos(a)) * (b.flipY ? -1 : 1);
    for (const frame of chain(l)) {
      if (frame.shape !== "none" && !hit(design.layers.indexOf(frame), x, y)) return false;
      if (frame.shape !== "none") break;
    }
    if (D.isFrame(l) || l.effect === "shape") return G.contains({ ...l, w: b.w, h: b.h }, u, v);
    return Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.h / 2;
  }
  function pickRank(key) {
    if (key === "base") return 4;
    if (typeof key !== "number") return 2;
    const l = point(key);
    if ((owner(l) || l).behind) return 5;
    if (l.effect === "paint") {
      const kind = l.brush.kind;
      if (["word", "counter", "label", "headline", "seal"].includes(kind)) return 0;
      if (["sprite", "cloud", "array", "plate"].includes(kind)) return 1;
      return window.AlertBrush.isGroup(l) ? 2 : 3;
    }
    if (["led", "lines", "rays", "fireworks", "coins", "confetti", "burst", "flash"].includes(l.effect)) return 3;
    if (D.isFrame(l) || l.effect === "shape" && l.w >= 1920 && l.h >= 1080) return 2;
    return l.type === "text" ? 0 : 1;
  }
  function onPointer(event) {
    if (playing || event.button !== 0 || !design) return;
    const r = el("surface").getBoundingClientRect();
    const x = (event.clientX - r.left) * 1920 / r.width, y = (event.clientY - r.top) * 1080 / r.height;
    const sizing = event.target === el("resize");
    if (sizing && (locked(point(selected)) || point(selected).effect === "component")) return;
    if (!sizing) {
      const hits = listKeys().filter((key) => !locked(point(key)) && isolated(key) && hit(key, x, y));
      const rank = pickRank;
      hits.sort((k, v) => rank(k) - rank(v) || (rank(k) === 2 ? boxOf(k).w * boxOf(k).h - boxOf(v).w * boxOf(v).h : 0));
      const found = event.altKey ? hits[(hits.indexOf(selected) + 1) % hits.length] : hits.includes(selected) && selected !== "base" && rank(selected) <= rank(hits[0]) && boxOf(selected).w * boxOf(selected).h <= boxOf(hits[0]).w * boxOf(hits[0]).h * 1.05 ? selected : hits[0];
      if (found == null) return;
      select(found, false);
    }
    const item = point(selected);
    drag = { r, x: event.clientX, y: event.clientY, initial: { ...window.AlertMotion.styleAt(item, playhead, D.ease) }, sizing };
    const frame = selectedFrame();
    if (frame || sizing && item.effect === "paint" && item.brush.kind !== "rectangle") {
      drag.frame = frame;
      drag.startFrame = { ...frame };
      const box = boxOf(selected);
      drag.radius = (u, v) => Math.hypot(u - box.x, v - box.y);
      drag.startRadius = Math.max(1, drag.radius(x, y));
    }
    el("surface").focus({ preventScroll: true });
    el("surface").setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  const bound = (v, min, max) => Math.max(min, Math.min(max, Math.round(v)));
  function resizeBox(l, key, value, startBox = l) {
    const w = key === "w";
    let next = bound(value, 12, w ? 3840 : 2160);
    if (l.lock) {
      const ratio = startBox.w / startBox.h;
      if (w) {
        next = Math.min(next, 2160 * ratio);
        l.h = bound(next / ratio, 12, 2160);
      } else {
        next = Math.min(next, 3840 / ratio);
        l.w = bound(next * ratio, 12, 3840);
      }
    }
    l[key] = Math.round(next);
  }
  function onMove(event) {
    if (!drag) return;
    remember(selected);
    const l = point(selected), v = drag.initial;
    const group = scenePose() || { scale: 1, angle: 0 };
    const angle = -group.angle * Math.PI / 180;
    const mx = (event.clientX - drag.x) * 1920 / drag.r.width / group.scale;
    const my = (event.clientY - drag.y) * 1080 / drag.r.height / group.scale;
    let dx = mx * Math.cos(angle) - my * Math.sin(angle);
    let dy = mx * Math.sin(angle) + my * Math.cos(angle);
    if (parts.includes(selected) || native(selected)) {
      const b = shownBox(design.base), a = -b.angle * Math.PI / 180;
      const x = dx * Math.cos(a) - dy * Math.sin(a);
      dy = (dx * Math.sin(a) + dy * Math.cos(a)) * 1080 / b.h;
      dx = x * 1920 / b.w;
    }
    const frame = owner(l);
    const inverse = l.effect === "paint" && inkBoxes[selected]?.inverse;
    if (inverse) {
      const [a, b, c, d] = inverse;
      [dx, dy] = [dx * a + dy * c, dx * b + dy * d];
    }
    for (const ancestor of l.effect === "paint" ? [] : chain(l).reverse()) {
      const parent = parentPose(ancestor);
      if (!parent) return;
      const offset = G.vector(dx, dy, parent);
      dx = offset.x;
      dy = offset.y;
    }
    if (drag.frame) {
      const { frame: frame2, startFrame } = drag;
      if (drag.sizing) {
        const x = (event.clientX - drag.r.left) * 1920 / drag.r.width;
        const y = (event.clientY - drag.r.top) * 1080 / drag.r.height;
        frame2.zoom = bound(startFrame.zoom * drag.radius(x, y) / drag.startRadius, 1, 400);
      } else {
        frame2.dx = bound(startFrame.dx + dx, -1920, 1920);
        frame2.dy = bound(startFrame.dy + dy, -1080, 1080);
      }
    } else if (drag.sizing && l.effect === "paint" && l.brush.kind !== "rectangle") {
      const x = (event.clientX - drag.r.left) * 1920 / drag.r.width, y = (event.clientY - drag.r.top) * 1080 / drag.r.height;
      Studio.binding(l, l, "groupScale", playhead, status).groupScale = bound(v.groupScale * drag.radius(x, y) / drag.startRadius, 1, 400);
      if (el("prop-groupScale")) el("prop-groupScale").value = l.groupScale;
    } else if (drag.sizing) {
      const a = -l.angle * Math.PI / 180;
      const w = dx * Math.cos(a) - dy * Math.sin(a), h = dx * Math.sin(a) + dy * Math.cos(a);
      resizeBox(l, "w", v.w + 2 * w, v);
      if (!l.lock) resizeBox(l, "h", v.h + 2 * h, v);
    } else {
      const x = l.effect === "paint" ? bound(v.x + dx, -8e3, 8e3) : bound(v.x + dx, frame ? -1920 : 0, frame ? 3840 : 1920);
      const y = l.effect === "paint" ? bound(v.y + dy, -8e3, 8e3) : bound(v.y + dy, frame ? -1080 : 0, frame ? 2160 : 1080);
      const cx = frame && l.effect !== "paint" ? frame.w / 2 : 960, cy = frame && l.effect !== "paint" ? frame.h / 2 : 540;
      const sx = Math.abs(x - cx) < 14, sy = Math.abs(y - cy) < 14;
      Studio.binding(l, l, "x", playhead, status).x = sx ? cx : x;
      Studio.binding(l, l, "y", playhead, status).y = sy ? cy : y;
      el("surface").classList.toggle("snapX", sx && !frame);
      el("surface").classList.toggle("snapY", sy && !frame);
    }
    syncBoxes();
    setDirty();
    bounds();
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      if (!drag || !msgId) return;
      const { x, y, w, h } = point(selected);
      post({
        type: "layout",
        id: msgId,
        key: selected,
        ref: point(selected).ref,
        box: { x, y, w, h, groupScale: l.groupScale, frame: drag.frame, tracks: point(selected).tracks },
        frameAt: playhead
      });
    });
  }
  function endDrag() {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (moved) {
      setDirty();
      if (point(selected).tracks) {
        tracks();
        inspector();
      }
    }
    el("surface").classList.remove("snapX", "snapY");
    preview();
  }
  function syncBoxes() {
    const frame = selectedFrame();
    for (const key of frame ? ["dx", "dy", "zoom"] : ["x", "y", "w", "h"]) {
      const control = el("prop-" + key);
      const l = point(selected);
      if (control) control.value = (frame || Studio.binding(l, l, key, playhead, status))[key];
    }
  }
  function tracks() {
    const list = el("tracks");
    list.replaceChildren();
    const container = text(list, "div", "", "ad-track-list");
    const cursor = text(container, "div", "", "ad-cursor-track");
    text(cursor, "i", "").id = "ad-cursor";
    const keys = allMotion === true || design.whole.frames.length || design.whole.enter !== "none" || design.whole.exit !== "none" ? ["whole", "base"] : ["base"];
    if (!design.base.visible && selected !== "base") keys.pop();
    if (design.base.visible) {
      keys.push(...entries().filter((key) => key !== "base" && (selected === key || point(key).delay || point(key).end || point(key).frames.length || point(key).enter !== "none" || point(key).exit !== "none")));
    }
    if (design.camera.frames.length || allMotion === "camera") keys.unshift("camera");
    if (design.cues.length || allMotion === "cues") keys.unshift("cues");
    const audio = Studio.audio(design);
    keys.push(...design.layers.keys());
    if (!editing) keys.push(...audio.map((_, i) => i ? "sound" + i : "sound"));
    el("meter").textContent = design.layers.length + " / " + D.maxLayers;
    const dense = design.layers.reduce((n, l) => n + l.frames.length, 0) > 1500;
    keys.forEach((key) => {
      const special = key === "camera" || key === "cues";
      const isAudio = String(key).startsWith("sound");
      const index = isAudio ? +key.slice(5) || 0 : 0;
      const item = isAudio ? audio[index] : key === "cues" ? { delay: 0, frames: resolved } : point(key);
      const prop = typeof key === "number" && tab === "animate" && selected === key;
      const frames = (prop ? item.tracks?.[Studio.track()] : isAudio ? item.envelope : item.frames) || [];
      const r = text(container, "div", "", "ad-track");
      if (typeof key === "number") r.dataset.custom = key;
      const chooseTrack = () => {
        if (key === "whole" || special) {
          tab = "motion";
          allMotion = special ? key : true;
          inspector();
          tracks();
        } else if (isAudio) {
          Studio.setSound(index);
          tab = "audio";
          inspector();
          tracks();
        } else if (prop) {
          inspector();
          tracks();
        } else {
          tab = "motion";
          select(key);
        }
      };
      const label = text(r, "button", isAudio ? t("audio") + " " + (index + 1) : special ? t(pro(key)) : layerLabel(key));
      label.type = "button";
      label.onclick = chooseTrack;
      const lane = text(r, "div", "", "ad-lane");
      const bar = text(lane, "button", "", "ad-bar");
      bar.type = "button";
      bar.setAttribute("aria-label", label.textContent);
      bar.classList.toggle("chosen", tab === "audio" ? isAudio && Studio.sound() === index : tab === "motion" && allMotion ? key === (allMotion === true ? "whole" : allMotion) : selected === key);
      bar.classList.toggle("off", isAudio ? !item.enabled : item.visible === false);
      const pct = (time) => Math.min(100, 100 * time / design.duration) + "%";
      bar.style.left = pct(item.delay);
      bar.style.right = item.end > item.delay ? 100 - parseFloat(pct(item.end)) + "%" : "0";
      bar.title = item.delay + " s – " + (item.end || design.duration) + " s";
      lane.onclick = (e) => {
        const rect = lane.getBoundingClientRect();
        if (e.target === bar) {
          chooseTrack();
          if (!e.detail) return;
        }
        seek((e.clientX - rect.left) / rect.width * design.duration);
      };
      if (dense && typeof key === "number" && key !== selected && frames.length) {
        const strip = text(lane, "canvas", "", "ad-key-strip");
        strip.width = 600;
        strip.height = 10;
        const ctx = strip.getContext("2d");
        ctx.fillStyle = getComputedStyle(container).getPropertyValue("--text-dim");
        for (const k of frames) ctx.fillRect(k.at * 600 / design.duration, 3, 2, 4);
      } else for (const k of frames) {
        const dot = text(lane, "button", "", "ad-key");
        dot.type = "button";
        dot.title = label.textContent + " · " + k.at.toFixed(2) + " s";
        dot.setAttribute("aria-label", dot.title);
        dot.style.left = pct(k.at);
        dot.onclick = (event) => {
          event.stopPropagation();
          if (key === "cues") window.AlertControls.selectCue(design.cues.indexOf(k.item));
          chooseTrack();
          seek(k.at);
        };
        dot.onpointerdown = (e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          if (key === "cues" && k.trigger !== "time") return;
          if (locked(item)) return;
          const i = frames.indexOf(k);
          const min = i ? frames[i - 1].at + 0.01 : 0;
          const max = frames[i + 1] ? frames[i + 1].at - 0.01 : design.duration;
          const width = lane.getBoundingClientRect().width;
          const origin = k.at;
          let at = origin;
          dot.setPointerCapture(e.pointerId);
          dot.onpointermove = (move2) => {
            const dx = move2.clientX - e.clientX;
            if (at === origin && Math.abs(dx) < 3) return;
            at = +Math.min(max, Math.max(min, origin + dx / width * design.duration)).toFixed(2);
            dot.style.left = pct(at);
            dot.dataset.time = at.toFixed(2);
          };
          dot.onlostpointercapture = () => {
            dot.onpointermove = null;
            delete dot.dataset.time;
            if (at === origin) return;
            if (key === "cues") {
              k.item.at = at;
              window.AlertControls.selectCue(design.cues.indexOf(k.item));
            }
            k.at = playhead = at;
            tab = isAudio ? "audio" : prop ? "animate" : "motion";
            allMotion = special ? key : key === "whole";
            if (isAudio) Studio.setSound(index);
            else if (!allMotion) selected = key;
            changed(true);
          };
          dot.onpointercancel = () => {
            at = origin;
            dot.style.left = pct(at);
          };
        };
      }
      if (special || locked(item)) return;
      bar.onpointerdown = (e) => {
        if (e.button !== 0) return;
        const x = e.clientX, delay = item.delay, stop = item.end;
        const rect = lane.getBoundingClientRect();
        bar.setPointerCapture(e.pointerId);
        let moved = false;
        bar.onpointermove = (next) => {
          if (Math.abs(next.clientX - x) < 2) return;
          moved = true;
          remember(key);
          const max = design.duration - (stop > delay ? stop - delay : 0.05);
          item.delay = +Math.max(0, Math.min(max, delay + (next.clientX - x) / rect.width * design.duration)).toFixed(2);
          bar.style.left = pct(item.delay);
          if (stop > delay) {
            item.end = +(stop - delay + item.delay).toFixed(2);
            bar.style.right = 100 - parseFloat(pct(item.end)) + "%";
          }
        };
        bar.onlostpointercapture = () => {
          bar.onpointermove = null;
          if (moved) {
            const delta = item.delay - delay;
            const shift = (t2) => +Math.max(0, Math.min(design.duration, t2 + delta)).toFixed(2);
            const moveKeys = (l) => {
              if (l.path) l.path.start = shift(l.path.start);
              for (const list2 of [...Object.values(l.tracks || {}), l.envelope]) {
                if (!list2) continue;
                for (const k of list2) k.at = shift(k.at);
                const unique = new Map(list2.map((k) => [k.at, k]));
                list2.splice(0, list2.length, ...unique.values());
              }
              if (!l.frames?.length) return;
              const times = /* @__PURE__ */ new Map();
              for (const k of l.frames) {
                if (k.at >= delay) k.at = shift(k.at);
                times.set(k.at, k);
              }
              l.frames = [...times.values()].sort((a, b) => a.at - b.at);
            };
            moveKeys(item);
            if (D.isFrame(item)) for (const child of design.layers) {
              if (!chain(child).includes(item)) continue;
              child.delay = shift(child.delay);
              if (child.end) child.end = shift(child.end);
              moveKeys(child);
            }
            playhead = Math.min(design.duration - 0.01, item.delay + (stop > delay ? Math.min(0.5, (stop - delay) / 2) : 0.5));
            changed(true);
          }
        };
      };
    });
    filterLayers();
    updateTime();
  }
  function seek(time) {
    playhead = Math.max(0, Math.min(design.duration - 1e-3, time));
    filterLayers();
    if (["motion", "animate", "audio"].includes(tab) || point(selected).tracks) inspector();
    updateTime();
    preview();
  }
  function scrub(field) {
    field.classList.add("ad-scrub");
    field.title = t("scrub");
    field.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary || field.disabled) return;
      const start2 = Number(field.value), x = e.clientX;
      let moved = false;
      const move2 = (event) => {
        const dx = event.clientX - x;
        if (!moved && Math.abs(dx) < 4) return;
        if (!moved) {
          moved = true;
          field.focus({ preventScroll: true });
          field.classList.add("dragging");
          field.setPointerCapture(event.pointerId);
          lastField = null;
        }
        event.preventDefault();
        const step = Number(field.step) || 1;
        const units = Math.round(dx * (event.shiftKey ? 10 : event.altKey ? 0.1 : 1));
        field.value = +Math.min(+field.max, Math.max(+field.min, start2 + step * units)).toFixed(3);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const stop = () => {
        window.removeEventListener("pointermove", move2);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("blur", stop);
        if (moved) {
          lastField = null;
          field.classList.remove("dragging");
          field.blur();
        }
      };
      window.addEventListener("pointermove", move2);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("blur", stop);
    });
  }
  function inspector() {
    const pane = el("props");
    const l = point(selected);
    const style = textSettings(selected, l);
    const isPart = parts.includes(selected);
    const api = {
      pane,
      l,
      selected,
      design,
      playhead,
      style,
      toolLabel,
      t,
      input,
      options,
      row,
      check,
      button,
      num,
      combo,
      color,
      text,
      stringField,
      changed,
      seek,
      scrub,
      upload,
      accept: images,
      layerName: layerLabel,
      mount,
      canContain,
      label: () => layerLabel(selected),
      setTime: (n) => {
        playhead = n;
      },
      resolve: () => resolved,
      redraw: inspector,
      heading,
      note,
      status,
      ask,
      schedule,
      parent: owner(l),
      selectTrack: () => {
        inspector();
        tracks();
      },
      activate: () => {
        tab = "animate";
        inspector();
        tracks();
        pane.scrollTop = 0;
      }
    };
    const extra = window.AlertControls.inspector(api);
    api.curve = extra.curve;
    const custom = typeof selected === "number";
    const isLocked = custom && locked(l);
    const shortcut = (parent, obj, k, label) => {
      if (custom && ["style", "stack", "motion"].includes(tab)) Studio.shortcut(api, parent, obj, k, label);
    };
    pane.replaceChildren();
    el("tabs").querySelectorAll("button").forEach((b) => {
      b.hidden = b.dataset.action === "animate" && !custom || !!editing && ["audio", "code"].includes(b.dataset.action);
      b.classList.toggle("active", b.dataset.action === tab);
      b.setAttribute("aria-pressed", String(b.dataset.action === tab));
    });
    function heading(key) {
      text(pane, "h4", t(key));
    }
    function note(key) {
      text(pane, "p", t(key), "ad-note");
    }
    function check(obj, key, title = key, full = false) {
      const r = row(pane, title);
      const n = input(r, "checkbox", "", t(title));
      n.checked = obj[key];
      n.id = "ad-check-" + key;
      n.onchange = () => {
        obj[key] = n.checked;
        changed(full);
      };
      return n;
    }
    function num(obj, key, min, max, step = 1, parent = pane, label = t(key), slide = true) {
      const r = text(parent, "div", "", "ad-row ad-number");
      const lab = text(r, "label", label);
      const live = Studio.binding(l, obj, key, playhead, status);
      const range = slide && input(r, "range", live[key], label);
      const displayed = () => key === "end" && !obj.end ? design.duration : live[key];
      const n = input(r, "number", displayed(), label);
      if (range) range.value = displayed();
      n.id = "ad-prop-" + key;
      lab.htmlFor = n.id;
      shortcut(lab, obj, key, label);
      if (obj !== sample) scrub(n);
      for (const field of [n, range].filter(Boolean)) {
        Object.assign(field, { min, max, step });
        field.oninput = () => {
          if (field.value === "") return;
          const v = Math.max(min, Math.min(max, +field.value));
          if (key === "w" || key === "h") {
            resizeBox(obj, key, v);
          } else live[key] = v;
          if ((key === "delay" || key === "end") && obj === l && typeof selected === "number" && !inRange(l)) {
            const end = l.end > l.delay ? l.end : design.duration;
            playhead = Math.min(end - 1e-3, l.delay + Math.min(0.7, (end - l.delay) / 2));
          }
          if (field === range) n.value = v;
          else if (range) range.value = v;
          if (key === "w" || key === "h") el("prop-" + (key === "w" ? "h" : "w")).value = obj[key === "w" ? "h" : "w"];
          if (obj === sample) {
            updateSignals();
            tracks();
            schedule();
          } else changed();
        };
        field.onchange = () => {
          n.value = displayed();
          if (range) range.value = displayed();
          if (["delay", "end"].includes(key) && obj === l) renderLayers();
        };
      }
    }
    function combo(obj, key, values, labels2 = values.map(t), title = key) {
      const select2 = text(row(pane, title), "select", "", "input");
      select2.id = "ad-prop-" + key;
      options(select2, values.map((id, i) => [id, labels2[i]]), obj[key]);
      select2.onchange = () => {
        obj[key] = values[select2.selectedIndex];
        changed();
      };
      return select2;
    }
    function color(key, obj = l, title = key) {
      const live = Studio.binding(l, obj, key, playhead, status);
      const n = input(row(pane, title), "color", live[key], t(title));
      n.id = "ad-prop-" + key;
      shortcut(n.parentElement.firstChild, obj, key, t(title));
      n.oninput = () => {
        live[key] = n.value;
        changed();
      };
    }
    function colorEffects(target, key = target) {
      if (key === target && target.frames.length) {
        button(pane, "editKeys", () => {
          tab = "motion";
          allMotion = false;
          inspector();
          tracks();
          pane.scrollTop = 0;
        });
        return;
      }
      const select2 = combo(key, "colorFx", D.colorFx);
      select2.onchange = () => {
        key.colorFx = select2.value;
        if (target === l && style && !l.type && ["rainbow", "tint"].includes(key.colorFx)) style.type = "text";
        changed(true);
      };
      if (key.colorFx === "tint") color("tone", key);
      if (["cycle", "rainbow", "pulse"].includes(key.colorFx) && !el("prop-period")) num(target, "period", 0.5, 12, 0.1);
    }
    function keyControls(target) {
      let at = +playhead.toFixed(2);
      const list = target.frames;
      let current = list.find((k) => k.at === at);
      const camera = target === design.camera;
      const presets = text(row(pane, "keyPreset"), "select", "", "input");
      if (camera) presets.parentElement.hidden = true;
      presets.id = "ad-fx-preset";
      options(presets, ["choosePreset", "fleetColors", "popIn", "slideThrough", ...list.length ? ["clearKeys"] : []].map((k) => [k, t(k)]), "choosePreset");
      presets.onchange = () => {
        if (presets.value === "choosePreset") return;
        const nativeRange = design.tier === "r4" && design.variant < 2 && target === l && {
          openingTitle: design.variant ? [0.55, 1.73] : [0.95, 2.58],
          openingCount: [0.8, 2.58],
          middleTitle: design.variant ? [3.5, 4.14] : [4.01, 4.49],
          middleCount: [1.75, 4.14],
          middleLabel: [3.25, 4.48],
          middleName: [3.25, 4.48],
          heading: [design.variant ? 4.5 : 5.12, 8.6],
          amount: [design.variant ? 4.6 : 5.24, 8.6],
          byline: [design.variant ? 4.65 : 5.4, 8.6],
          accent: design.variant ? null : [5.62, 8.6]
        }[selected];
        const scale = design.duration / (design.variant ? 9.4 : 9.6);
        const start2 = Math.max(target.delay, nativeRange ? nativeRange[0] * scale : 0);
        const end = Math.min(target.end > target.delay ? target.end : design.duration, nativeRange ? nativeRange[1] * scale : design.duration);
        const frame = (fraction, v) => D.keyframe({ at: start2 + (end - start2) * fraction, curve: "smooth", ...v }, design.duration);
        if (presets.value === "clearKeys") target.frames = [];
        else if (presets.value === "fleetColors") {
          if (target === l && style && !l.type) style.type = "text";
          target.frames = ["#70dfff", "#52ef90", "#ff5260", "#ffe458", "#fff098"].map((tone, i) => frame([0, 0.24, 0.44, 0.62, 0.78][i], { colorFx: i === 4 ? "rainbow" : "tint", tone, curve: "hold" }));
        } else if (presets.value === "popIn") {
          target.frames = [frame(0, { zoom: 40, alpha: 0 }), frame(0.16, { zoom: 125 }), frame(0.28, {})];
        } else {
          target.frames = [frame(0, { dx: -420, alpha: 0 }), frame(0.22, {}), frame(0.8, {}), frame(1, { dx: 420, alpha: 0 })];
        }
        if (target.frames.length) playhead = target.frames[1].at;
        changed(true);
      };
      const top = text(pane, "div", "", "ad-row ad-key-head");
      text(top, "strong", t("keyframes"));
      const time = input(top, "number", at, t("cursor"));
      Object.assign(time, { id: "ad-at", step: 0.01, min: 0, max: design.duration });
      time.onchange = () => {
        if (time.value !== "") seek(+time.value);
      };
      const toggle = button(top, current ? "deleteFrame" : "addFrame", () => {
        playhead = at;
        if (current) list.splice(list.indexOf(current), 1);
        else {
          const k = D.keyframe({
            ...D.frameAt(target, at) || target,
            at,
            ...camera ? { camera: true, kick: 0, push: 0, flash: 0 } : {}
          }, design.duration);
          if (!list.length && at > 0) list.push({ ...k, at: 0, curve: "hold" });
          list.push(k);
          list.sort((a, b) => a.at - b.at);
        }
        changed(true);
      });
      toggle.disabled = !current && list.length >= D.maxFrames;
      toggle.onpointerdown = (e) => {
        if (document.activeElement === time) e.preventDefault();
      };
      time.oninput = () => {
        if (!time.value) return;
        at = +Math.min(design.duration, Math.max(0, +time.value)).toFixed(2);
        current = list.find((k) => k.at === at);
        toggle.dataset.action = current ? "deleteFrame" : "addFrame";
        toggle.textContent = t(toggle.dataset.action);
        toggle.disabled = !current && list.length >= D.maxFrames;
      };
      if (list.length) {
        const keys = text(pane, "div", "", "ad-vars ad-key-list");
        for (const k of list) {
          const b = text(keys, "button", k.at.toFixed(2), "btn btn-sm btn-ghost");
          b.type = "button";
          b.classList.toggle("ad-key-current", k === current);
          b.onclick = () => seek(k.at);
        }
      }
      if (!current) {
        note("keyHint");
        if (!list.length && !camera) colorEffects(target);
        return;
      }
      extra.curve(current);
      if (camera) return extra.camera(current);
      if (target === l && style?.countUp > 0) {
        const r = row(pane, pro("keyCount")), enabled = input(r, "checkbox", "", t(pro("keyCount")));
        enabled.id = "ad-check-counter";
        enabled.checked = Number.isFinite(current.counter);
        enabled.onchange = () => {
          if (enabled.checked) current.counter = +Math.max(0, Math.min(100, (current.at - l.delay) / style.countUp * 100)).toFixed(2);
          else delete current.counter;
          changed(true);
        };
        if (enabled.checked) extra.dial(current, "counter", 0, 100, 0.1);
      }
      if (target === l && (style || ["ticker", "badge"].includes(l.effect))) {
        const value = stringField(current, "caption", 160, "alertDesign.tool.keyText", false, true);
        value.placeholder = t("original");
        const update = value.oninput;
        value.oninput = () => {
          if (style && !l.type) style.type = "text";
          update();
        };
      }
      if (target === l && style) {
        const face = combo(current, "face", ["", ...D.finishes], [t("original"), ...D.finishes.map(toolLabel)], "alertDesign.tool.finish");
        const apply = face.onchange;
        face.onchange = () => {
          if (!l.type) style.type = "text";
          apply();
        };
      }
      colorEffects(target, current);
      const matrix = text(pane, "div", "", "ad-matrix");
      for (const [k, min, max] of [["dx", -1920, 1920], ["dy", -1080, 1080], ["zoom", 1, 400], ["turn", -720, 720]]) {
        num(current, k, min, max, 1, matrix, t(k), false);
      }
      num(current, "alpha", 0, 100);
      num(current, "shift", -720, 720);
    }
    function stringField(obj, key, len, label = key, multi = false, vars = false) {
      const r = text(pane, "div", "", "ad-field");
      const lab = text(r, "label", t(label));
      const n = multi ? text(r, "textarea", "", "input") : input(r, "text", "", t(label));
      n.id = "ad-prop-" + key;
      n.value = obj[key];
      n.maxLength = len;
      lab.htmlFor = n.id;
      if (vars) {
        const hints = text(r, "div", "", "ad-vars");
        hints.setAttribute("aria-label", t("vars"));
        for (const variable of variables()) {
          const b = button(hints, variable, () => {
            const tag = "{" + variable + "}";
            if (n.value.length - n.selectionEnd + n.selectionStart + tag.length > len) return;
            n.setRangeText(tag, n.selectionStart, n.selectionEnd, "end");
            n.focus();
            n.oninput();
          });
          b.title = "{" + variable + "}";
        }
      }
      n.oninput = () => {
        obj[key] = n.value;
        if (obj === sample) {
          updateSignals();
          return schedule();
        }
        if (key === "label") renderLayers();
        if (key === "text") {
          obj.originalText = false;
          syncNameOptions(n);
          renderLayers();
        }
        changed();
      };
      return n;
    }
    function assetControl(obj, key, title, accept, mediaKinds, container = pane) {
      const r = text(container, "div", "", "ad-media");
      button(r, title, () => upload(accept, (file) => {
        if (obj === design.sound) {
          obj.source = "";
          if (!obj.asset) obj.enabled = true;
        }
        obj[key] = file.asset;
        if (key === "asset" && obj.effect === "paint") obj.brush.params.icon = "custom";
        else if (key === "asset" && obj !== design.sound) obj.type = file.kind;
        changed(true);
      }));
      const stock = data.media.filter((m) => mediaKinds.includes(m.kind));
      if (stock.length) {
        const select2 = text(r, "select", "", "input");
        select2.setAttribute("aria-label", t("media"));
        options(select2, [
          ...obj === l && l.type !== "text" && l.effect !== "paint" ? [] : [["", t("original")]],
          ...stock.map((m, i) => [m.asset, i + 1 + " · " + m.asset.slice(-5).replace(/^.\./, ".") + " · " + formatSize(m.bytes)])
        ], obj[key]);
        select2.onchange = () => {
          if (obj === design.sound && select2.value) {
            obj.source = "";
            if (!obj.asset) obj.enabled = true;
          }
          obj[key] = select2.value;
          if (key === "asset" && obj.effect === "paint") obj.brush.params.icon = select2.value ? "custom" : "actor";
          else if (key === "asset" && obj !== design.sound) obj.type = stock.find((f) => f.asset === obj[key]).kind;
          changed(true);
        };
      }
      const formats = mediaKinds.includes("image") ? "PNG / JPG / GIF / WebP" + (mediaKinds.includes("video") ? " / WebM" : "") : accept.replaceAll(",", " / ");
      text(container, "p", formats + (mediaKinds.includes("font") ? " · 4 MB" : " · 12 MB"), "ad-note");
    }
    function variables() {
      return ["name", ...{ sub: [], follow: [], resub: ["months", "message"], gift: ["count"], raid: ["viewers"], donation: ["amount", "message"] }[design.event]];
    }
    function layerOptions() {
      const title = stringField(l, "label", 36, "alertDesign.tool.label");
      title.placeholder = layerLabel(selected);
      const frames = design.layers.filter((f) => canContain(f, l));
      if (frames.length) {
        const parent = combo(
          l,
          "inside",
          [0, ...frames.map((f) => f.group)],
          [toolLabel("canvas"), ...frames.map((f) => layerLabel(design.layers.indexOf(f)))],
          "alertDesign.tool.inside"
        );
        parent.onchange = () => {
          const target = frames.find((f) => f.group === +parent.value);
          mount(l, target);
          if (target && !inRange(l)) playhead = target.delay + Math.min(0.65, ((target.end || design.duration) - target.delay) / 2);
          changed(true);
        };
      }
      const line = text(pane, "div", "", "ad-matrix");
      for (const key of ["delay", "end"]) {
        num(l, key, 0, design.duration, 0.01, line, toolLabel(key), false);
      }
      el("prop-end").title = t("durationHint");
    }
    function effectOptions() {
      const k = l.effect, prefix = "alertDesign.tool.";
      const dial = (key, min, max, step = 1) => num(l, key, min, max, step, pane, toolLabel(key));
      const swatch = (key) => color(key, l, prefix + key);
      heading(prefix + k);
      if (k === "particles") return extra.particleControls();
      if (["frame", "group", "shape"].includes(k)) {
        if (D.isFrame(l)) extra.members();
        const shape = combo(l, "shape", D.shapes, D.shapes.map(toolLabel), prefix + "geometry");
        shape.onchange = () => {
          l.shape = shape.value;
          if (l.shape === "poly") l.points = D.polygon(l.points);
          if (l.shape === "panel" && !l.slant && !l.slantRight) l.slantRight = -15;
          changed(true);
        };
        if (l.shape === "none") return;
        if (l.shape === "poly") extra.polygon();
        if (["slant", "panel"].includes(l.shape)) {
          num(l, "slant", -45, 45, 0.1, pane, toolLabel("leftSlope"));
          dial("slantRight", -45, 45, 0.1);
        }
        dial("fillOpacity", 0, 100);
      }
      if (["ticker", "badge"].includes(k)) {
        stringField(l, "text", 180, "text", true, true);
        num(l, "size", 8, 320);
        check(l, "multi", prefix + "multi", true);
        if (!l.multi) swatch("ink");
        if (k === "ticker") {
          dial("rate", 0.1, 5, 0.1);
          check(l, "reverse", prefix + "reverse");
        }
      }
      if (["frame", "group", "shape", "ticker", "badge"].includes(k)) {
        swatch("color");
        swatch("color2");
        swatch("edge");
        dial("border", 0, 60);
        return;
      }
      if (["art", "wave", "fleet"].includes(k)) {
        const icons = l.icon === "custom" ? ["custom", ...D.icons] : D.icons;
        const pick = combo(l, "icon", icons, icons.map(toolLabel), prefix + "icon");
        pick.onchange = () => {
          l.icon = pick.value;
          if (l.icon !== "custom") l.asset = "";
          changed(true);
        };
        button(pane, "swapArt", () => upload(images, (file) => {
          l.icon = "custom";
          l.asset = file.asset;
          changed(true);
        }));
        if (k === "art") return;
        if (l.icon === "ship") dial("crew", 0, 2);
      }
      const counts = {
        ocean: 6,
        fleet: 60,
        wave: 16,
        clouds: 30,
        rays: 96,
        lines: 240,
        confetti: 240,
        coins: 240,
        fireworks: 18,
        led: 240,
        burst: 6
      };
      if (counts[k]) dial("count", k === "wave" ? 0 : k === "led" ? 8 : 1, counts[k]);
      if (k === "fleet") {
        dial("rows", 1, 6);
        extra.menu(l, "order", ["default", "near", "far"]);
        extra.curve(l, "curveGrow", "curveGrow");
      }
      if (k === "rays") for (const key of ["softness", "focusX", "focusY"]) extra.dial(l, key, 0, 100);
      if (["fleet", "wave", "burst", "flash"].includes(k)) dial("grow", 0, design.duration, 0.01);
      if (!["burst", "flash"].includes(k)) dial("rate", 0.1, 5, 0.1);
      dial("intensity", 0, 100);
      if (["rays", "lines", "confetti", "fireworks", "led", "burst"].includes(k)) {
        check(l, "multi", prefix + "multi", true);
        if (!l.multi) {
          swatch("color");
          if (k === "confetti") swatch("color2");
        }
      }
      if (["ocean", "wave"].includes(k)) {
        swatch("color");
        swatch("color2");
      }
      if (k === "flash") swatch("color");
    }
    function layout() {
      heading("layout");
      const matrix = text(pane, "div", "", "ad-matrix");
      const parent = owner(l);
      for (const [key, max, label] of [["x", 1920, "X"], ["y", 1080, "Y"], ["w", 3840, t("width")], ["h", 2160, t("height")]]) {
        if (l.effect === "paint") {
          if (key === "x" || key === "y") {
            num(l, key, -8e3, 8e3, 0.01, matrix, label, false);
            continue;
          }
          if (l.brush.kind !== "rectangle") continue;
        }
        if (l.effect === "component" && (key === "w" || key === "h")) continue;
        const local = parent && (key === "x" || key === "y");
        num(l, key, local ? -max : ["w", "h"].includes(key) ? 12 : 0, local ? 2 * max : max, 1, matrix, label, false);
      }
      if (l.effect !== "component" && (l.effect !== "paint" || l.brush.kind === "rectangle")) check(l, "lock");
      button(pane, "center", () => {
        l.x = parent && l.effect !== "paint" ? parent.w / 2 : 960;
        l.y = parent && l.effect !== "paint" ? parent.h / 2 : 540;
        changed(true);
      });
      num(l, "angle", -180, 180);
      num(l, "opacity", 0, 100);
    }
    function resetPart() {
      if (native(selected)) {
        delete defaults[selected];
        delete design.pieces[selected];
        if (isCard() && (selected === "plate" || selected === "rim")) {
          const c = defaultDesign(design.event).card;
          const keys = selected === "plate" ? ["top", "bottom", "glow", "slant", "radius"] : ["edge", "highlight", "thickness"];
          for (const key of keys) design.card[key] = c[key];
          if (["top", "bottom", "glow", "slant", "radius", "edge", "highlight", "thickness"].every((k) => design.card[k] === c[k])) {
            design.card.custom = false;
          }
        }
        if (!anchors()[selected]) selected = "base";
        remember(selected);
      } else if (isPart) {
        design[selected] = defaultDesign(design.event)[selected];
        if (selected === "faceBox") {
          design.portrait = "";
          Object.assign(design.card, { crop: "circle", border: 10 });
        } else design[selected === "titleBox" ? "title" : "caption"] = "";
      }
      changed(true);
    }
    function cardOptions() {
      const c = design.card;
      heading("cardStyle");
      check(c, "custom", "changeStyle", true);
      if (!c.custom) return;
      for (const key of ["top", "bottom", "edge", "highlight"]) color(key, c);
      num(c, "radius", 0, 92);
      num(c, "slant", -90, 90);
      num(c, "thickness", 0, 24);
      num(c, "glow", 0, 72);
    }
    function pieceOptions() {
      const key = selected;
      const bar = text(pane, "div", "", "ad-actions ad-swap");
      if (native(key) && (!l.type || l.type === "text")) {
        button(bar, "swapArt", () => upload(images + ",video/webm", (f) => replaceArt(key, f)));
      }
      if (!style) button(bar, "swapText", () => {
        const credit = design.event === "donation" ? "{amount}" : design.event === "raid" ? "{viewers}" : design.event === "resub" ? "{months}" : design.event === "gift" ? "{count}" : "{name}";
        const value = {
          heading: design.title || t(eventLabels[design.event]),
          byline: design.caption || "{name}",
          amount: credit,
          message: ["donation", "resub"].includes(design.event) ? "{message}" : "{name}"
        }[key];
        design.pieces[key] = D.piece({
          ...l,
          visible: true,
          type: "text",
          text: value || "{name}",
          size: Math.round(l.h * 0.73),
          wrap: key === "message"
        }, design.duration);
        changed(true);
      });
      if (l.type || style) {
        button(bar, "detach", () => {
          if (design.layers.length >= D.maxLayers) return status(t("limit"), true);
          const copy = { ...l, ...style, ...sceneBox(key, false), originalText: false, visible: true };
          if (!l.type && style) copy.text = originalText(key);
          remember(key);
          l.visible = false;
          add(copy);
        }).title = t("detachHint");
      }
    }
    if (isLocked && ["style", "motion", "stack", "animate"].includes(tab)) {
      note(sk("locked"));
      return button(pane, sk("unlock"), () => {
        (chain(l).reverse().find((p) => p.pinned) || l).pinned = false;
        changed(true);
      });
    }
    if (tab === "animate" && custom) return Studio.animate(api);
    if (tab === "stack") {
      if (custom) effectPresets(api);
      return extra.stack();
    }
    if (tab === "motion") {
      const scope = text(pane, "div", "", "ad-actions ad-motion-mode");
      for (const [id, all] of [["onePart", false], ["whole", true], [pro("camera"), "camera"], [pro("cues"), "cues"]]) {
        const b = button(scope, id, () => {
          allMotion = all;
          inspector();
          tracks();
          pane.scrollTop = 0;
        }, allMotion === all);
        if (typeof all === "string") b.dataset.action = all;
      }
      if (allMotion === "cues") return extra.cues();
      if (allMotion === "camera") return keyControls(design.camera);
      if (!allMotion && typeof selected === "number") extra.links();
      if (!allMotion && (isPart || native(selected))) note("timingNote");
      const target = allMotion ? design.whole : l;
      text(pane, "h4", allMotion ? t("whole") : layerLabel(selected));
      keyControls(target);
      heading("motion");
      num(target, "delay", 0, design.duration, 0.05);
      num(target, "end", 0, design.duration, 0.05);
      note("durationHint");
      combo(target, "enter", D.effects);
      combo(target, "exit", D.effects);
      num(target, "speed", 0.2, 4, 0.1);
      num(target, "shake", 0, 80, 1, pane, toolLabel("shake"));
      num(target, "repeat", 1, 30);
      check(target, "loop");
    } else if (tab === "audio") {
      const a = Studio.audioPicker(api);
      check(a, "enabled", "enableSound");
      const stock = D.choices(design.event, catalog);
      const source = combo(
        a,
        "source",
        ["", ...stock.map((v) => v.tier + ":" + v.index)],
        [a.asset ? t("replace") : t("original"), ...stock.map(templateName)],
        "alertDesign.tool.track"
      );
      source.onchange = () => {
        a.source = source.value;
        a.asset = "";
        a.enabled = true;
        changed(true);
      };
      assetControl(a, "asset", "replace", ".mp3,.ogg,.wav", ["audio"]);
      num(a, "volume", 0, 100);
      note("audioHint");
      num(a, "delay", 0, design.duration, 0.05);
      num(a, "fadeIn", 0, 20, 0.1);
      num(a, "fadeOut", 0, 20, 0.1);
      Studio.envelope(api, a);
    } else if (tab === "sample") {
      heading("local");
      for (const key of variables()) {
        if (["count", "months", "viewers"].includes(key)) num(sample, key, 1, 9999, 1, pane, t(key), false);
        else stringField(sample, key, key === "message" ? 140 : key === "amount" ? 24 : 40, key, key === "message");
      }
      button(pane, "play", () => preview(true), true);
    } else if (tab === "code") {
      const c = design.code;
      button(pane, "editSource", editSource);
      check(c, "enabled", "customCode");
      note("sandbox");
      window.AlertDrawControls.inspector(api);
      const r = text(pane, "div", "", "ad-row");
      button(r, "source", () => {
        Object.assign(c, {
          enabled: true,
          html: '<div class="note">{result}</div>',
          css: ".note { position:absolute; top:12%; width:100%; text-align:center; font:bold 72px sans-serif; color:#ffda82; text-shadow:0 4px 10px #101018; animation:in .45s both; }\n@keyframes in { from { opacity:0; transform:translateY(-32px); } }",
          js: "return " + JSON.stringify(t("sampleText").split("{name}")[0]) + " + event.name + " + JSON.stringify(t("sampleText").split("{name}")[1] || "") + ";"
        });
        changed(true);
      });
      button(r, "common.reset", () => {
        design.code = itemId ? { ...data.items.find((i) => i.id === itemId).design.code } : defaultDesign(design.event).code;
        changed(true);
      });
      note("syntax");
      text(pane, "code", variables().map((key) => "{" + key + "}").join(" "), "ad-help");
      for (const key of ["html", "css", "js"]) {
        const f = stringField(c, key, key === "js" ? 4e3 : 8e3, "code", true);
        f.previousSibling.textContent = key === "js" ? "JavaScript · ES5" : key.toUpperCase();
        f.classList.add("ad-source");
        f.spellcheck = false;
      }
    } else {
      if (native(selected) || isPart) {
        const info = text(pane, "div", "", "ad-row ad-current");
        text(info, "strong", layerLabel(selected));
        button(info, "resetPart", resetPart);
      }
      if (editing && selected === "base") return note("alertDesign.tool.start");
      check(l, "visible", "visible", true);
      if (selected === "base" && !l.visible) {
        note("alertDesign.tool.start");
        return;
      }
      if (native(selected) && !style) pieceOptions();
      if (typeof selected === "number") layerOptions();
      if (l.effect === "paint") return Paint.controls({ ...api, assetControl, layout, members: extra.members, variables });
      if (selected === "faceBox") {
        combo(design.card, "crop", ["circle", "round", "square", "free"], ["circle", "round", "square", "unframed"].map(t));
        num(design.card, "border", 0, 20);
      }
      if (isCard() && ["plate", "rim"].includes(selected)) cardOptions();
      if (selected === "base" || selected === "faceBox") assetControl(design, "portrait", "portrait", images, ["image"]);
      if (selected === "base" && design.tier !== "sub" && !isCard()) assetControl(design, "mascot", "mascot", images, ["image"]);
      if (selected === "base" && !design.titleBox.type && !(design.tier === "sub" && design.variant === 4)) {
        stringField(design, "title", 16, "titleBox", false, true).placeholder = t("original");
      }
      if (selected === "base" && !design.lineBox.type && (design.tier[0] === "g" || design.tier === "sub")) {
        stringField(design, "caption", 160, "caption", false, true).placeholder = t("original");
      }
      if (style) {
        stringField(style, "text", 500, "text", true, true).placeholder = t("original");
        window.AlertFonts.picker(pane, style, changed, t("font"), t("fontFile"));
        num(style, "size", 8, 320);
        combo(style, "weight", [400, 500, 600, 700, 800, 900], [400, 500, 600, 700, 800, 900]);
        color("color", style);
        color("accent", style);
        num(style, "nameSize", 25, 300);
        syncNameOptions(el("prop-text"));
        combo(style, "finish", D.finishes, D.finishes.map(toolLabel), "alertDesign.tool.finish");
        num(style, "depth", 0, 40, 1, pane, toolLabel("depth"));
        num(style, "rim", 0, 24, 1, pane, toolLabel("rim"));
        if (["raid", "gift", "resub"].includes(design.event)) {
          num(style, "countUp", 0, design.duration, 0.01, pane, toolLabel("countUp"));
          extra.curve(style, "countCurve", "countCurve");
        }
        combo(style, "align", ["left", "center", "right"]);
        check(style, "wrap");
        check(style, "autoFit");
        colorEffects(l);
        layout();
        num(style, "outline", 0, 30);
        color("stroke", style);
        num(style, "shadow", 0, 60);
        num(style, "spacing", -10, 60, 0.5);
        num(style, "leading", 0.8, 2.5, 0.1);
        assetControl(style, "fontAsset", "fontFile", ".woff2,.ttf", ["font"]);
        if (native(selected) || isPart) pieceOptions();
      } else {
        colorEffects(l);
        if (l.effect === "component") {
          button(pane, sk("edit"), () => beginComposition(l.component));
          num(l, "groupScale", 1, 400, 1, pane, tr("scale"));
          num(l, "offset", 0, D.limits.duration, 0.01, pane, tr("offset"));
          num(l, "speed", 0.2, 4, 0.05);
          check(l, "loop");
        } else if (l.type === "effect") effectOptions();
        else if (l.type) assetControl(l, "asset", "replace", images + ",video/webm", ["image", "video"]);
        if (l.effect === "art" || l.type === "image" || l.type === "video") {
          num(l, "glow", 0, 28, 1, pane, toolLabel("outline"));
          check(l, "glowCycle", "alertDesign.tool.outlineCycle", true);
          if (!l.glowCycle) color("glowColor", l, "alertDesign.tool.edge");
          else if (!el("prop-period")) num(l, "period", 0.5, 12, 0.1);
        }
        layout();
      }
      if (native(selected) || typeof selected === "number") {
        if (typeof selected === "number" && !l.inside) check(l, "behind", "behind", true);
        check(l, "flipX");
        check(l, "flipY");
        num(l, "hue", -180, 180);
        num(l, "saturation", 0, 250);
        num(l, "brightness", 0, 200);
      }
      if (custom) {
        Studio.appearance(api);
        window.AlertLook.controls(api);
      }
      if (isCard() && selected === "base") cardOptions();
    }
  }
  let generatorSource = [
    "for (var i = 0; i < 12; i++) {",
    "  var a = Math.PI * i / 6;",
    "  project.layers.push({",
    '    type: "text", text: "✦", size: 76, color: "#ffce73",',
    "    x: 960 + 360 * Math.cos(a), y: 540 + 360 * Math.sin(a),",
    '    delay: i * 0.06, enter: "bounce", exit: "fade",',
    "    tracks: {angle:[{at:0, value:0},{at:3, value:180}]}",
    "  });",
    "}",
    "return project;"
  ].join("\n");
  function editSource() {
    const modal = text(dialog, "dialog", "", "ad-confirm ad-collection");
    const header = text(modal, "div", "", "ad-row");
    text(header, "h3", t("editSource"));
    button(header, "common.close", () => modal.close());
    const generator = text(modal, "details", "", "ad-generator");
    text(generator, "summary", tr("generate"));
    text(generator, "p", tr("generateHint"), "ad-note");
    const source = text(generator, "textarea", "", "input ad-source");
    source.id = "ad-generator";
    source.setAttribute("aria-label", tr("generate"));
    source.spellcheck = false;
    source.maxLength = 64e3;
    source.value = generatorSource;
    source.oninput = () => {
      generatorSource = source.value;
    };
    const line = text(generator, "div", "", "ad-row");
    const report = text(line, "span", "");
    let worker, timeout;
    function halt() {
      clearTimeout(timeout);
      worker?.terminate();
      worker = null;
      run.disabled = raw.readOnly = false;
    }
    function reject() {
      halt();
      report.textContent = tr("generateError");
      report.className = "ad-error";
    }
    function parse(value) {
      const parsed = D.normalize(JSON.parse(value), catalog);
      if (parsed.event !== design.event || !D.assets(parsed).every((asset) => data.media.some((f) => f.asset === asset))) throw Error("INVALID_DESIGN");
      return parsed;
    }
    const run = button(line, sk("run"), () => {
      report.textContent = "";
      try {
        const input2 = JSON.stringify(parse(raw.value));
        worker = new Worker("alert-show/design-generate.js");
        run.disabled = raw.readOnly = true;
        worker.onerror = reject;
        timeout = setTimeout(reject, 5e3);
        worker.onmessage = ({ data: data2 }) => {
          try {
            const result = parse(data2.result);
            raw.value = JSON.stringify(result, null, 2);
            report.className = "";
            report.textContent = tr("ready") + " · " + result.layers.length;
            halt();
          } catch {
            reject();
          }
        };
        worker.postMessage({ raw: input2, source: source.value });
      } catch {
        reject();
      }
    });
    const raw = text(modal, "textarea", "", "input ad-source");
    raw.id = "ad-json";
    raw.setAttribute("aria-label", t("editSource"));
    raw.value = JSON.stringify(design, null, 2);
    raw.maxLength = 16777216;
    raw.spellcheck = false;
    const actions = text(modal, "div", "", "ad-row");
    button(actions, "common.reset", () => {
      raw.value = JSON.stringify(design, null, 2);
    });
    const error = text(actions, "span", "", "ad-error");
    button(actions, "useSource", () => {
      if (worker) return;
      try {
        design = parse(raw.value);
        solo = null;
        selected = initialSelection();
        modal.close();
        changed(true);
      } catch (_) {
        error.textContent = t("invalidSource");
      }
    }, true);
    modal.oncancel = (e) => e.stopPropagation();
    modal.onclose = () => {
      halt();
      modal.remove();
    };
    modal.showModal();
    raw.focus();
  }
  function formatSize(bytes) {
    return bytes < 1048576 ? Math.ceil(bytes / 1024) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
  }
  function library() {
    const modal = text(dialog, "dialog", "", "ad-confirm ad-collection");
    const header = text(modal, "div", "", "ad-row");
    text(header, "h3", t("media"));
    button(header, "common.close", () => modal.close());
    const body = text(modal, "div", "", "ad-files");
    for (const file of data.media) {
      const card = text(body, "div", "", "ad-file");
      if (file.kind === "image" || file.kind === "video") {
        const media = text(card, file.kind === "video" ? "video" : "img");
        media.src = window.AlertDemoMedia(file.asset);
        media.muted = true;
        media.preload = "metadata";
      } else text(card, "strong", file.asset.split(".").pop().toUpperCase());
      text(card, "small", formatSize(file.bytes) + " · " + file.asset.slice(0, 7));
      const bar = text(card, "div", "", "ad-row");
      const label = file.kind === "audio" ? "audio" : file.kind === "font" ? "font" : "add";
      const btn = button(bar, label, () => {
        modal.close();
        if (file.kind === "audio") {
          design.sound.asset = file.asset;
          design.sound.source = "";
          design.sound.enabled = true;
          tab = "audio";
          changed(true);
        } else if (file.kind === "font") {
          point(selected).fontAsset = file.asset;
          tab = "style";
          changed(true);
        } else add({ type: file.kind, asset: file.asset, enter: "zoom" });
      });
      btn.disabled = file.kind === "font" && point(selected).type !== "text" && point(selected).brush?.params.family == null;
      if (file.kind === "image" && point(selected).brush?.params.icon) {
        button(bar, "replace", () => {
          const layer = point(selected);
          modal.close();
          layer.asset = file.asset;
          layer.brush.params.icon = "custom";
          changed(true);
        }).title = layerLabel(selected);
      }
      if (native(selected) && ["image", "video"].includes(file.kind)) {
        button(bar, "replace", () => {
          modal.close();
          replaceArt(selected, file);
        }).title = layerLabel(selected);
      }
      if (!file.used && !D.assets(design).includes(file.asset)) {
        button(bar, "common.delete", async () => {
          if (!await ask("removeAsset")) return;
          modal.close();
          work(async () => {
            data = await request("/asset/" + file.asset, "DELETE");
            inspector();
            showState();
            library();
          });
        });
      }
    }
    button(modal, "upload", () => {
      modal.close();
      upload(images + ",video/webm,.mp3,.ogg,.wav,.woff2,.ttf", () => {
        inspector();
        showState();
        library();
      });
    });
    modal.oncancel = (event) => event.stopPropagation();
    modal.onclose = () => modal.remove();
    modal.showModal();
  }
  function build() {
    dialog.innerHTML = '<div id="ad-editor"><header class="ad-head"><h2 id="ad-title"></h2><input id="ad-name" class="input" maxlength="80"><span id="ad-badge"></span><div id="ad-actions"></div></header><div class="ad-grid"><aside class="ad-sidebar" id="ad-left"></aside><main class="ad-center"><div id="ad-previewbar" class="ad-row"></div><div id="ad-surface"><iframe id="ad-frame" tabindex="-1" allow="autoplay"></iframe><div id="ad-selection" hidden><i id="ad-resize"></i></div></div><div id="ad-player" class="ad-row"></div><div id="ad-timebar" class="ad-row"></div><div id="ad-tracks"></div></main><aside class="ad-sidebar ad-right"><select id="ad-insert" class="input"></select><div id="ad-tabs"></div><div id="ad-props"></div></aside></div></div><footer class="ad-foot"><span id="ad-status" role="status"></span><div id="ad-foot-actions"></div></footer>';
    el("title").textContent = t("title");
    insertMenu();
    el("name").setAttribute("aria-label", t("templateName"));
    el("name").oninput = setDirty;
    const act = el("actions");
    button(act, "save", () => save(false));
    button(act, "saveAs", () => save(false, true)).id = "ad-copy";
    button(act, "apply", () => save(true), true);
    button(act, "common.close", close);
    const foot = el("foot-actions");
    foot.inert = true;
    button(foot, "unassign", () => work(async () => {
      data = await request("/activate", "POST", { id: "", event: design.event });
      renderSelectors();
      showState();
    })).id = "ad-unbind";
    button(foot, "alertShow.obsTest", trial).id = "ad-trial";
    const left = el("left");
    function selectField(key, fn) {
      const lab = text(left, "label", "", "ad-field");
      text(lab, "span", t(key));
      const select2 = text(lab, "select", "", "input");
      select2.id = "ad-" + key;
      select2.onchange = fn;
      return select2;
    }
    const events = selectField("event", async () => {
      const next = events.value;
      if (dirty && !await ask("discard")) {
        renderSelectors();
        return;
      }
      loadActive(next);
    });
    options(events, D.events.map((e) => [e, t(eventLabels[e])]), "sub");
    selectField("library", async () => {
      const blank = el("library").value === "blank";
      const item = data.items.find((i) => i.id === el("library").value);
      if (dirty && !await ask("discard")) {
        renderSelectors();
        return;
      }
      if (blank) {
        const draft = defaultDesign(design.event);
        draft.base.visible = draft.sound.enabled = false;
        load({ design: draft, name: t(eventLabels[draft.event]) + " · " + t("newBlank") });
      } else load(item, design.event);
    });
    const file = text(left, "div", "", "ad-actions");
    button(file, "import", async () => {
      if (dirty && !await ask("discard")) return;
      choose(".esalert", async (body) => {
        data = await request("/import", "POST", body);
        load(data.item);
        status(t("imported"));
      });
    });
    button(file, "export", () => work(async () => {
      const blob = await request("/" + itemId + "/export", "GET", null, true);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = el("name").value.replace(/[\\/:*?"<>|]/g, "-") + ".esalert";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 15e3);
      showState();
    })).id = "ad-export";
    button(file, "common.delete", async () => {
      if (!await ask("confirmDelete")) return;
      work(async () => {
        data = await request("/" + itemId, "DELETE");
        loadActive(design.event);
      });
    }).id = "ad-delete";
    selectField("preset", async () => {
      const which = el("preset").value;
      if (which.startsWith("studio:")) {
        const p = official.find((p2) => "studio:" + p2.id === which);
        if (dirty && !await ask("discard")) {
          renderSelectors();
          return;
        }
        load({ ...p, id: "", preset: which });
        return;
      }
      if (presetId) {
        if (dirty && !await ask("discard")) {
          renderSelectors();
          return;
        }
        const variant = D.choices(design.event, catalog).find((v) => v.tier + ":" + v.index === which);
        const draft = defaultDesign(design.event, variant);
        if (variant) return load({ design: draft, name: t(eventLabels[draft.event]) + " · " + templateName(variant) });
        draft.base.visible = draft.sound.enabled = false;
        return load({ design: draft, name: t(eventLabels[draft.event]) + " · " + t("newBlank") });
      }
      presetId = "";
      if (which === "blank") {
        design.base.visible = false;
        design.sound.enabled = false;
        if (!itemId) el("name").value = t(eventLabels[design.event]) + " · " + t("newBlank");
        selected = design.layers.length ? initialSelection() : "base";
      } else {
        const variant = D.choices(design.event, catalog).find((v) => v.tier + ":" + v.index === which);
        const previous = design;
        design = defaultDesign(previous.event, variant);
        Object.assign(design, { layers: previous.layers, components: previous.components, cues: previous.cues, camera: previous.camera, whole: previous.whole, audio: previous.audio, code: previous.code, portrait: previous.portrait, mascot: previous.mascot });
        if (previous.sound.asset) design.sound = previous.sound;
        if (!itemId) el("name").value = t(eventLabels[design.event]) + " · " + templateName(variant);
        selected = initialSelection();
      }
      tab = "style";
      playhead = Math.min(3, design.duration * 0.53);
      changed(true);
    }).title = t("switchBack");
    const header = text(left, "div", "", "ad-row ad-section");
    text(header, "h4", t("layers"));
    button(header, "media", library);
    const comp = text(left, "select", "", "input");
    comp.id = "ad-components";
    comp.setAttribute("aria-label", tr("library"));
    comp.onchange = () => {
      const v = comp.value;
      comp.value = "";
      chooseComposition(v);
    };
    const addBar = text(left, "div", "", "ad-actions");
    button(addBar, "addText", () => add({ type: "text", text: t("sampleText"), enter: "bounce", exit: "fade" }));
    button(addBar, "addImage", () => upload(images + ",video/webm", (f) => add({ type: f.kind, asset: f.asset, enter: "zoom", exit: "fade" }))).title = t("format");
    const now = row(left, "alertDesign.tool.now");
    now.classList.add("ad-now");
    const only = input(now, "checkbox", "", toolLabel("now"));
    only.id = "ad-now";
    only.onchange = filterLayers;
    const search = input(left, "search", "", tr("search"));
    search.id = "ad-search";
    search.placeholder = tr("search");
    search.oninput = filterLayers;
    text(left, "div").id = "ad-layers";
    const tools = text(left, "div", "", "ad-actions ad-tools");
    button(tools, "front", () => move(1)).id = "ad-front";
    button(tools, "back", () => move(-1)).id = "ad-back";
    button(tools, "copy", () => {
      const l = point(selected);
      if (D.isFrame(l)) {
        const children = design.layers.filter((child) => chain(child).includes(l));
        if (design.layers.length + children.length >= D.maxLayers) return status(t("limit"), true);
        if (countScene({ ...design, layers: [...design.layers, l, ...children] }) > D.limits.expanded) return status(tr("limit"), true);
        const ids = /* @__PURE__ */ new Map();
        const spare = Array.from({ length: D.maxLayers }, (_, i) => i + 1).filter((id) => !design.layers.some((v) => v.group === id));
        for (const child of [l, ...children].filter(D.isFrame)) ids.set(child.group, spare.shift());
        selected = design.layers.length;
        for (const child of [l, ...children]) {
          const copy = D.layer({ ...child, group: ids.get(child.group), inside: ids.get(child.inside) || child.inside, uid: 0 }, design.duration);
          if (child === l) {
            copy.x += 32;
            copy.y += 32;
          }
          design.layers.push(copy);
        }
        return changed(true);
      }
      add({ ...l, x: Math.min(l.x + 32, 1920), y: Math.min(l.y + 32, 1080) });
    }).id = "ad-clone";
    button(tools, "common.delete", () => {
      const l = point(selected);
      if (D.isFrame(l)) {
        for (const child of design.layers) if (child.inside === l.group) mount(child, owner(l), true);
      }
      design.layers.splice(selected, 1);
      selected = design.layers.length ? design.layers.length - 1 : "base";
      changed(true);
    }).id = "ad-remove";
    button(left, "restore", async () => {
      if (!await ask("restore")) return;
      const original = official.find((p) => "studio:" + p.id === presetId);
      if (original) return load({ ...original, id: "", preset: presetId });
      const variant = D.choices(design.event, catalog).find((v) => v.tier === design.tier && v.index === design.variant);
      design = defaultDesign(design.event, variant);
      presetId = "";
      solo = null;
      selected = "base";
      tab = "style";
      changed(true);
    });
    for (const key of ["style", "motion", "animate", "stack", "audio", "sample", "code"]) {
      const b = button(el("tabs"), key === "stack" ? pro(key) : key === "animate" ? sk(key) : key, () => {
        tab = key;
        inspector();
        tracks();
        el("props").scrollTop = 0;
      });
      b.dataset.action = key;
    }
    const toolbar = el("previewbar");
    text(toolbar, "strong", t("local"));
    text(toolbar, "span", t("selectHint"), "ad-select-hint");
    button(toolbar, "undo", () => stepHistory(undo, redo)).id = "ad-undo";
    button(toolbar, "redo", () => stepHistory(redo, undo)).id = "ad-redo";
    el("surface").tabIndex = 0;
    el("surface").setAttribute("aria-label", t("selectHint"));
    const custom = input(toolbar, "color", customBg, t("custom"));
    const backgrounds = text(toolbar, "select", "", "input");
    backgrounds.setAttribute("aria-label", t("background"));
    options(backgrounds, ["grid", "dark", "light", "custom"].map((id) => [id, t(id)]), bg);
    function setBg() {
      bg = backgrounds.value;
      custom.hidden = bg !== "custom";
      customBg = custom.value;
      el("surface").style.backgroundColor = { dark: "#121212", light: "#ffffff", custom: customBg }[bg] || "";
      el("surface").classList.toggle("grid", bg === "grid");
    }
    custom.oninput = backgrounds.onchange = setBg;
    setBg();
    const player = el("player");
    button(player, "play", () => playing ? seek(playhead) : preview(true)).id = "ad-play";
    const seekInput = input(player, "range", playhead, t("position"));
    Object.assign(seekInput, { id: "ad-seek", step: 0.01, min: 0, oninput: () => seek(+seekInput.value) });
    text(player, "output").id = "ad-clock";
    const timebar = el("timebar");
    text(timebar, "h4", t("timeline"));
    text(timebar, "small", "", "ad-meter").id = "ad-meter";
    el("meter").title = tr("meter");
    const label = text(timebar, "label", t("duration"));
    label.htmlFor = "ad-duration";
    const seconds = input(timebar, "number", 4, t("duration"));
    Object.assign(seconds, { min: 1, max: D.limits.duration, step: 0.1, id: "ad-duration" });
    seconds.onchange = () => {
      design.duration = Math.max(1, Math.min(D.limits.duration, +seconds.value));
      design = D.normalize(design, catalog);
      changed(true);
    };
    const surface = el("surface");
    surface.onpointerdown = onPointer;
    surface.onpointermove = onMove;
    surface.onlostpointercapture = endDrag;
    el("frame").title = t("title");
    el("frame").src = "alert-show/stage.html?mute=1";
  }
  async function close() {
    if (busy || dirty && !await ask("discard")) return;
    if (editing) return finishComposition(false);
    cancelPreview();
    post({ type: "stop" });
    ready = false;
    drag = null;
    design = null;
    dialog.close();
    dialog.replaceChildren();
    open.focus();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  dialog.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.isComposing || !design || busy || drag || dialog.querySelector("dialog[open]")) return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && key === "s") {
      e.preventDefault();
      save(false);
    } else if (mod && (key === "z" || key === "y") && !e.target.matches("input[type=text],textarea")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) stepHistory(redo, undo);
      else stepHistory(undo, redo);
    } else if (!mod && !playing && key.startsWith("arrow") && !e.target.matches("input,textarea,select")) {
      e.preventDefault();
      const l = point(selected);
      if (locked(l)) return;
      const step = e.shiftKey ? 10 : 1;
      const frame = selectedFrame();
      const horizontal = key === "arrowleft" || key === "arrowright";
      const axis = (frame ? "d" : "") + (horizontal ? "x" : "y");
      const limit = horizontal ? 1920 : 1080;
      const delta = key === "arrowleft" || key === "arrowup" ? -step : step;
      const target = frame || Studio.binding(l, l, axis, playhead, status);
      target[axis] = bound(target[axis] + delta, frame ? -limit : 0, limit);
      syncBoxes();
      changed();
    }
  });
  open.addEventListener("click", () => {
    if (dialog.open) return;
    build();
    dialog.showModal();
    settings = { alerts: { volume: 70, character: {} } };
    work(async () => {
      [data, catalog, official] = await Promise.all([request(""), ...["catalog", "official"].map((id) => fetch("alert-show/" + id + ".json").then((r) => r.json()))]);
      if (!data.studio) throw new Error("UPDATE_SERVER");
      const initial = window.AlertDemo.initial(official);
      if (initial) load(initial);
      else loadActive(window.AlertDemo.event());
    });
  });
})();
