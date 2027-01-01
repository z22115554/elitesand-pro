(function() {
  "use strict";
  const D = window.AlertDesign;
  const key = (name) => "alertDesign.edit." + name;
  const tracks = Array.from({ length: 8 }, (_, i) => i + 1);
  const cap = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  let slotIndex = 0, cueIndex = 0;
  let speedCurve = false;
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
    function curve(o, prop = "curve", title = "curve", frames = [], limits) {
      const list = prop === "curve" ? D.curves : D.curves.filter((v) => v !== "bezier" && v !== "hold");
      const choices = list.map((k) => ["linear", "hold", "smooth"].includes(k) ? t(k) : tr(k));
      const s = combo(o, prop, list, choices, title === "curve" ? "curve" : key(title));
      if (prop !== "curve") return;
      switchMenu(s, o, prop, (k) => {
        if (k === "bezier") o.handles = D.bezier(o.handles);
      });
      const name = (k) => "alertDesign.curves." + k;
      const word = (k) => t(name(k));
      const i = frames.indexOf(o), next = frames[i + 1], span = next ? next.at - o.at : 1;
      const shared = !("value" in o);
      const numeric = next ? ["value", "dx", "dy", "zoom", "turn", "alpha", "shift", "counter", "shake", "frequency"].filter((k) => Number.isFinite(o[k]) && Number.isFinite(next[k])) : [];
      const preset = {
        standard: [0.25, 0.1, 0.25, 1],
        slow: [0.6, 0, 0.85, 0.65],
        quick: [0.15, 0.7, 0.25, 1],
        symmetric: [0.42, 0, 0.58, 1],
        spring: [0.28, 1.5, 0.54, 1]
      };
      const convert = {
        smooth: [1 / 3, 0, 2 / 3, 1],
        linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3],
        in: [1 / 3, 0, 2 / 3, 0],
        out: [1 / 3, 1, 2 / 3, 1],
        inOut: [0.645, 0.045, 0.355, 1],
        back: preset.spring
      };
      const editable = o.curve === "bezier";
      const h = editable ? o.handles : D.bezier(convert[o.curve]);
      const editor = text(pane, "div", "", "ad-segment");
      const head = text(editor, "div", "", "ad-segment-head");
      const seconds = (f) => f.at.toFixed(2) + " s";
      text(head, "small", next ? seconds(o) + " → " + seconds(next) : word("last")).title = word("segment");
      if (!next && i > 0) button(head, name("previous"), () => seek(frames[i - 1].at));
      const bar = text(editor, "div", "", "ad-segment-bar");
      const field = text(bar, "select", "", "input");
      field.id = "ad-curve-field";
      field.setAttribute("aria-label", shared ? word("shared") : word("value"));
      const labels = (k) => k === "progress" || k === "value" ? word(k) : ["shake", "frequency", "counter"].includes(k) ? tr(k) : t(k);
      const initial = numeric.find((k) => o[k] !== next[k]) || "progress";
      options(field, [...numeric, "progress"].map((k) => [k, labels(k)]), initial);
      const modes = ["value", "velocity"].map((k, j) => {
        const b = button(bar, name(k), () => {
          speedCurve = !!j;
          paint();
        });
        b.id = "ad-curve-" + k;
        return b;
      });
      const { canvas, ctx, ink, clear, cursor } = graph("curve", "bezier");
      editor.appendChild(canvas);
      canvas.title = word("readout");
      const read = text(editor, "output", "", "ad-segment-read");
      const actions = text(editor, "div", "", "ad-segment-actions");
      const presets = text(actions, "select", "", "input");
      presets.id = "ad-curve-presets";
      presets.setAttribute("aria-label", word("presets"));
      options(presets, [["", word("presets")], ...Object.keys(preset).map((k) => [k, word(k)])], "");
      function use(coords) {
        o.curve = "bezier";
        o.handles = D.bezier(coords);
        changed(true);
      }
      presets.onchange = () => {
        if (presets.value) use(preset[presets.value]);
      };
      button(actions, name(editable ? "reset" : "custom"), () => use(editable ? preset.standard : h));
      let fields = [], bounds, knobs = [], drag = -1, point = 0.5;
      const dim = getComputedStyle(pane).getPropertyValue("--text-dim").trim();
      const pretty = (x) => Number(x.toFixed(2)).toLocaleString(I18n.current(), { maximumFractionDigits: 2 });
      function paint() {
        modes.forEach((b2, i2) => b2.setAttribute("aria-pressed", speedCurve === !!i2 ? "true" : "false"));
        const key2 = field.value;
        const a = key2 === "progress" ? 0 : o[key2], b = key2 === "progress" ? 100 : next[key2];
        const k = b - a;
        const range = key2 === "alpha" ? [0, 100] : key2 === "zoom" ? [1, Infinity] : key2 === "value" && Array.isArray(limits) ? limits : null;
        const val = (x2) => {
          const v = a + k * D.ease(o.curve, x2, h);
          return range ? cap(v, ...range) : v;
        };
        function velocity(x2) {
          if (o.curve === "hold") return 0;
          const u = Math.max(0, x2 - 2e-3), v = Math.min(1, x2 + 2e-3);
          return (val(v) - val(u)) / ((v - u) * span);
        }
        const sample = speedCurve ? velocity : val;
        const data = Array.from({ length: 129 }, (_, n) => sample(n / 128));
        const slope = (x2, y2) => k / span * y2 / Math.max(5e-3, x2);
        const handles = speedCurve ? [slope(h[0], h[1]), slope(1 - h[2], 1 - h[3])] : [a + k * h[1], a + k * h[3]];
        if (drag < 0) {
          const all = editable ? [...data, ...handles] : data;
          const lo2 = Math.min(...all, speedCurve ? 0 : a), hi2 = Math.max(...all, speedCurve ? 0 : b);
          const pad = (hi2 - lo2 || 1) * 0.12;
          bounds = [lo2 - pad, hi2 + pad];
        }
        const [lo, hi] = bounds, y = (v) => 122 - (v - lo) / (hi - lo) * 110;
        const x = (v) => 12 + v * 256;
        const from = [12, y(data[0])], to = [268, y(data[128])];
        knobs = [[x(h[0]), y(handles[0])], [x(h[2]), y(handles[1])]];
        clear();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 280, 134);
        ctx.clip();
        const stroke = (a2, b2, color2) => {
          ctx.beginPath();
          ctx.moveTo(...a2);
          ctx.lineTo(...b2);
          ctx.strokeStyle = color2;
          ctx.lineWidth = 1;
          ctx.stroke();
        };
        if (lo < 0 && hi > 0) stroke([12, y(0)], [268, y(0)], dim);
        if (editable && k) {
          ctx.setLineDash([3, 2]);
          stroke(from, knobs[0], dim);
          stroke(to, knobs[1], dim);
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(...from);
        if (o.curve === "hold" && !speedCurve) ctx.lineTo(268, y(a));
        else data.forEach((n, i2) => ctx.lineTo(x(i2 / 128), y(n)));
        ctx.lineTo(...to);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.stroke();
        const dot = (px, py, r, ring) => {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = ring ? dim : ink;
          ctx.fill();
          if (ring) {
            ctx.strokeStyle = ink;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        };
        if (editable && k) for (const q of knobs) dot(...q, 5, true);
        stroke([x(point), 12], [x(point), 122], dim);
        dot(x(point), y(sample(point)), 3, false);
        ctx.restore();
        const unit = key2 === "progress" ? "%" : "";
        read.textContent = (o.at + point * span).toFixed(2) + " s  ·  " + pretty(val(point)) + unit + "  ·  " + pretty(velocity(point)) + unit + "/s";
        canvas.style.cursor = editable && k ? "grab" : "crosshair";
      }
      if (editable) {
        const matrix = text(editor, "div", "", "ad-matrix");
        fields = ["X1", "Y1", "X2", "Y2"].map((label2, i2) => pair(matrix, "curve-" + i2, label2, h, i2, i2 % 2 ? -2 : 0, i2 % 2 ? 3 : 1, 0.01, paint));
      }
      field.onchange = paint;
      queueMicrotask(() => {
        if (!canvas.isConnected) return;
        for (const key2 of numeric) {
          const row2 = pane.querySelector("#ad-prop-" + key2)?.parentElement;
          row2?.addEventListener("input", paint);
        }
      });
      paint();
      canvas.onpointerdown = (e) => {
        const [u, v] = cursor(e);
        const dist = (q) => Math.hypot(q[0] - u, q[1] - v);
        const n = dist(knobs[0]) < dist(knobs[1]) ? 0 : 1;
        if (editable && dist(knobs[n]) <= 18 && (field.value === "progress" || next[field.value] !== o[field.value])) {
          drag = n;
          canvas.setPointerCapture(e.pointerId);
        }
      };
      canvas.onpointermove = (e) => {
        const [x, y] = cursor(e);
        point = cap((x - 12) / 256, 0, 1);
        if (drag >= 0) {
          const [lo, hi] = bounds;
          const v = hi - (y - 12) / 110 * (hi - lo);
          const a = field.value === "progress" ? 0 : o[field.value];
          const b = field.value === "progress" ? 100 : next[field.value];
          const i2 = drag * 2;
          h[i2] = +point.toFixed(3);
          const slope = v * span / (b - a);
          const val = speedCurve ? drag ? 1 - slope * (1 - h[i2]) : slope * h[i2] : (v - a) / (b - a);
          h[i2 + 1] = +cap(val, -2, 3).toFixed(3);
          fields.forEach((f, j) => f.value = h[j]);
          api.schedule();
        }
        paint();
      };
      canvas.onlostpointercapture = () => {
        if (drag >= 0) {
          drag = -1;
          paint();
          changed();
        }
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
      const numeric = design.layers.filter((layer) => layer.type === "text" && layer.countUp && D.Events.counters.test(layer.text));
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
