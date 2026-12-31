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
