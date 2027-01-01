(function() {
  "use strict";
  const B = window.AlertBrush, Studio = window.AlertStudio;
  const key = (cat, name) => "alertDesign.brush." + cat + "." + name;
  const core = (name) => key("core", name);
  const label = (kind, k = kind) => I18n.t(key(B.tools.get(kind).category, k));
  const events = window.AlertDesign?.Events;
  const variables = [.../* @__PURE__ */ new Set(["current", "target", "progress", "total", "level", "remaining", "bits", "points", "viewers", "count", "months", "amount", ...events?.numeric || []])];
  const sections = /* @__PURE__ */ new WeakMap();
  function nodePad(api, parent, large = false) {
    const view = api.text(parent, "canvas", "", "ad-emitter");
    view.id = large ? "ad-br-drawing" : "ad-br-path-editor";
    const w = large ? 880 : 320, h = w * 9 / 16;
    view.width = 2 * w;
    view.height = 2 * h;
    view.tabIndex = 0;
    view.setAttribute("aria-label", label(api.l.brush.kind, "nodes"));
    const c = view.getContext("2d");
    c.scale(2, 2);
    const style = getComputedStyle(view);
    const ink = (k) => style.getPropertyValue("--" + k).trim();
    const point = (e) => {
      const r = view.getBoundingClientRect();
      return [(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height];
    };
    const nearest = (list, x, y, e) => {
      const [a, b] = point(e);
      const dist = list.map(({ u, v }) => Math.hypot(x(u) - a, y(v) - b));
      const closest = Math.min(...dist);
      return closest > 16 ? -1 : dist.indexOf(closest);
    };
    return { view, c, ink, w, h, point, nearest };
  }
  function pathEditor(api, parent, list, closed) {
    const { view, c, ink, point, nearest } = nodePad(api, parent);
    const x = (n) => 12 + 2.96 * n, y = (n) => 12 + 1.56 * n;
    let grip = -1;
    function paint() {
      c.clearRect(0, 0, 320, 180);
      c.strokeStyle = ink("border-strong");
      c.strokeRect(12, 12, 296, 156);
      c.beginPath();
      list.forEach(({ u, v }, i) => i ? c.lineTo(x(u), y(v)) : c.moveTo(x(u), y(v)));
      if (closed) {
        c.closePath();
        c.fillStyle = ink("accent-soft");
        c.fill("evenodd");
      }
      c.strokeStyle = ink("accent");
      c.stroke();
      list.forEach(({ u, v }, i) => {
        c.beginPath();
        c.arc(x(u), y(v), i === grip ? 7 : 5, 0, 2 * Math.PI);
        c.fillStyle = ink(i === grip ? "accent" : "bg-raised");
        c.fill();
        c.stroke();
      });
    }
    view.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      grip = nearest(list, x, y, e);
      if (grip < 0) return;
      view.focus({ preventScroll: true });
      view.setPointerCapture(e.pointerId);
      paint();
    };
    view.onpointermove = (e) => {
      if (grip < 0 || !view.hasPointerCapture(e.pointerId)) return;
      const [a, b] = point(e);
      for (const [k, n] of [["u", (a - 12) / 2.96], ["v", (b - 12) / 1.56]]) {
        const v = Math.round(Math.max(0, Math.min(100, n)) * 10) / 10;
        list[grip][k] = v;
        parent.querySelector("#ad-br-nodes-" + grip + "-" + k).value = v;
      }
      paint();
      api.changed();
    };
    view.onlostpointercapture = () => {
      grip = -1;
      paint();
    };
    return paint;
  }
  function illustration(api, parent, p, editor) {
    const Ink = window.AlertBrushInk, { view, c, ink, w, h, point, nearest } = nodePad(api, parent, !!editor);
    const limit = Ink.specs.illustration.params.nodes.max;
    const pct = (v) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100;
    let scale, x, y, grip = -1, drag, stroke;
    function position(e) {
      const [u, v] = point(e);
      return { u: pct((u - x(0)) * 100 / (p.areaWidth * scale)), v: pct((v - y(0)) * 100 / (p.areaHeight * scale)) };
    }
    function paint() {
      const pencil = editor?.mode === "pencil";
      scale = Math.min((w - 24) / p.areaWidth, (h - 24) / p.areaHeight);
      x = (v) => w / 2 + (v / 100 - 0.5) * p.areaWidth * scale;
      y = (v) => h / 2 + (v / 100 - 0.5) * p.areaHeight * scale;
      c.clearRect(0, 0, w, h);
      c.strokeStyle = ink("border-strong");
      c.strokeRect(x(0), y(0), x(100) - x(0), y(100) - y(0));
      const shape = drag || Ink.geometry(p);
      if (shape.nodes.length) {
        c.save();
        c.translate(w / 2, h / 2);
        c.scale(scale, scale);
        Ink.draw(c, "illustration", { ...p, ...shape, shape: "path", progress: 100 }, { x: 0, y: 0, m: 0 });
        c.restore();
      }
      if (stroke) {
        c.save();
        c.beginPath();
        c.lineJoin = c.lineCap = "round";
        c.strokeStyle = p.stroke;
        c.lineWidth = Math.max(1, p.lineWidth * scale);
        stroke.forEach(({ u, v }, i) => i ? c.lineTo(x(u), y(v)) : c.moveTo(x(u), y(v)));
        c.stroke();
        c.restore();
      }
      if (pencil) return;
      const active = grip >= 0 ? grip : editor?.index;
      const dot = (i, current) => {
        const { u, v, lift } = shape.nodes[i];
        c.beginPath();
        if (lift) c.rect(x(u) - 4, y(v) - 4, 8, 8);
        else c.arc(x(u), y(v), current ? 6 : shape.nodes.length > 24 ? 3 : 4, 0, 2 * Math.PI);
        c.lineWidth = current ? 2 : 1;
        c.strokeStyle = ink(current ? "bg-inset" : "accent");
        c.fillStyle = ink(current ? "accent" : "bg-raised");
        c.fill();
        c.stroke();
      };
      shape.nodes.forEach((_, i) => {
        if (i !== active) dot(i, false);
      });
      if (shape.nodes[active]) dot(active, true);
      c.lineWidth = 1;
    }
    view.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      const shape = Ink.geometry(p);
      if (editor?.mode === "pencil") {
        if (shape.nodes.length > limit - 2) return;
        stroke = [position(e)];
      } else {
        grip = nearest(shape.nodes, x, y, e);
        if (grip < 0) return;
        if (editor) {
          editor.index = grip;
          editor.sync();
        }
      }
      view.focus({ preventScroll: true });
      view.setPointerCapture(e.pointerId);
      paint();
    };
    view.onpointermove = (e) => {
      if (!view.hasPointerCapture(e.pointerId)) return;
      const pos = position(e);
      if (stroke) {
        const last = stroke[stroke.length - 1];
        if (Math.hypot(x(last.u) - x(pos.u), y(last.v) - y(pos.v)) < 0.75) return;
        if (stroke.length >= 2048) stroke = stroke.filter((_, i) => !(i % 2));
        stroke.push(pos);
      } else if (grip >= 0) {
        if (!drag) {
          const shape = Ink.geometry(p);
          drag = { ...shape, nodes: shape.nodes.slice() };
        }
        drag.nodes[grip] = { ...drag.nodes[grip], ...pos };
      }
      paint();
    };
    const release = () => {
      grip = -1;
      drag = stroke = null;
      paint();
    };
    view.onlostpointercapture = release;
    view.onpointerup = (e) => {
      if (!view.hasPointerCapture(e.pointerId)) return;
      if (stroke) {
        const points = Ink.simplify(stroke, p, limit - p.nodes.length);
        if (points.length) {
          editor.remember();
          points[0].lift = p.nodes.length > 0;
          p.nodes.push(...points);
          editor.index = p.nodes.length - 1;
        }
      } else if (drag) {
        editor?.remember();
        Object.assign(p, drag, { shape: "path" });
        if (!editor) api.changed(true);
      }
      release();
      editor?.sync();
    };
    paint();
    return paint;
  }
  function drawingDialog(api, params, mode) {
    const { text, input } = api, Ink = window.AlertBrushInk;
    const name = (k) => key("ink", k), t = (k) => api.t(name(k));
    const dialog = text(api.pane.closest("dialog"), "dialog", "", "ad-confirm ad-motifs");
    dialog.id = "ad-br-ink";
    dialog.setAttribute("aria-label", t("illustration"));
    const bar = text(dialog, "div", "", "ad-row ad-vars");
    text(bar, "h3", t("illustration"));
    const tools = text(bar, "div", "", "ad-vars");
    const shape = Ink.geometry(params);
    const clone = (nodes) => nodes.map((n) => ({ ...n }));
    const p = { ...params, ...shape, shape: "path", nodes: clone(shape.nodes) };
    const history = [], limit = Ink.specs.illustration.params.nodes.max;
    const state = { index: 0, mode, sync, remember };
    function remember() {
      history.push({ nodes: clone(p.nodes), index: state.index, closed: p.closed, smooth: p.smooth });
      if (history.length > 40) history.shift();
    }
    const button = (el, k, fn, primary) => {
      const b = api.button(el, name(k), fn, primary);
      b.id = "ad-br-ink-" + k;
      return b;
    };
    const edit = button(tools, "editor", () => {
      state.mode = "editor";
      sync();
    });
    const pen = button(tools, "pencil", () => {
      state.mode = "pencil";
      sync();
    });
    const redraw = button(tools, "redraw", () => {
      remember();
      p.nodes = [];
      p.closed = false;
      p.smooth = true;
      state.index = 0;
      state.mode = "pencil";
      sync();
    });
    const undo = button(tools, "undo", () => {
      if (!history.length) return;
      const { index, ...saved } = history.pop();
      Object.assign(p, saved);
      state.index = index;
      sync();
    });
    const board = text(dialog, "div");
    board.style.cssText = "max-width:92vh;margin-inline:auto";
    const paint = illustration(api, board, p, state);
    const controls2 = text(dialog, "div", "", "ad-vars");
    const addInput = (root, k, type = "number") => {
      const wrap = text(root, "label", "", "ad-row");
      text(wrap, "span", t(k));
      const n = input(wrap, type, "", t(k));
      n.id = "ad-br-ink-" + k;
      return n;
    };
    const selected = addInput(controls2, "nodes");
    selected.min = 1;
    selected.step = 1;
    selected.onchange = () => {
      state.index = Math.max(0, Math.min(p.nodes.length - 1, Math.round(Number(selected.value)) - 1));
      sync();
    };
    const update = (n, fn) => {
      n.onchange = () => {
        if (n.type === "checkbox" || n.value !== "") {
          const v2 = n.type === "checkbox" ? n.checked : Math.max(+n.min, Math.min(+n.max, n.valueAsNumber));
          remember();
          fn(v2);
        }
        sync();
      };
    };
    const u = addInput(controls2, "u"), v = addInput(controls2, "v"), lift = addInput(controls2, "lift", "checkbox");
    for (const [k, n] of [["u", u], ["v", v], ["lift", lift]]) {
      if (k !== "lift") Object.assign(n, { min: 0, max: 100, step: 0.01 });
      update(n, (v2) => {
        p.nodes[state.index][k] = v2;
      });
    }
    const insert = button(controls2, "insert", () => {
      const i = state.index, a = p.nodes[i], b = p.nodes[i + 1];
      let first = i;
      while (first > 0 && !p.nodes[first].lift) first--;
      const next = p.closed ? p.nodes[first] : { u: a.u > 90 ? a.u - 10 : a.u + 10, v: a.v };
      const end = b && !b.lift ? b : next;
      remember();
      p.nodes.splice(i + 1, 0, { u: (a.u + end.u) / 2, v: (a.v + end.v) / 2, lift: false });
      state.index++;
      sync();
    });
    const remove = button(controls2, "delete", () => {
      remember();
      const i = state.index, removed = p.nodes.splice(i, 1)[0];
      if (p.nodes[i] && removed.lift) p.nodes[i].lift = true;
      p.nodes[0].lift = false;
      state.index = Math.min(i, p.nodes.length - 1);
      sync();
    });
    const pencil = text(dialog, "div", "", "ad-vars");
    const simplify = addInput(pencil, "simplify");
    Object.assign(simplify, { min: 0.1, max: 12, step: 0.1, value: p.simplify });
    simplify.onchange = () => {
      simplify.value = p.simplify = Math.min(12, Math.max(0.1, +simplify.value || 1.5));
    };
    const style = text(dialog, "div", "", "ad-row ad-vars");
    const settings = text(style, "div", "", "ad-vars");
    const smooth = addInput(settings, "smooth", "checkbox"), closed = addInput(settings, "closed", "checkbox");
    update(smooth, (v2) => {
      p.smooth = v2;
    });
    update(closed, (v2) => {
      p.closed = v2;
    });
    const count = text(style, "output");
    const foot = text(dialog, "div", "", "ad-row");
    const hint = text(foot, "span"), actions = text(foot, "div", "", "ad-vars");
    button(actions, "cancel", () => dialog.close());
    const apply = button(actions, "apply", () => {
      const edited = shape.closed !== p.closed || shape.smooth !== p.smooth || shape.nodes.length !== p.nodes.length || p.nodes.some((pt, i) => {
        const initial = shape.nodes[i];
        return pt.u !== initial.u || pt.v !== initial.v || pt.lift !== initial.lift;
      });
      dialog.close();
      if (!edited && params.simplify === p.simplify) return;
      if (edited) Object.assign(params, { shape: "path", nodes: p.nodes, closed: p.closed, smooth: p.smooth });
      params.simplify = p.simplify;
      api.changed(true);
    }, true);
    function sync() {
      if (!p.nodes.length) state.mode = "pencil";
      const n = p.nodes.length, node = p.nodes[state.index], isPen = state.mode === "pencil";
      for (const [button2, on] of [[edit, !isPen], [pen, isPen]]) {
        button2.classList.toggle("btn-primary", on);
        button2.classList.toggle("btn-ghost", !on);
        button2.setAttribute("aria-pressed", String(on));
      }
      edit.disabled = !n;
      redraw.disabled = !n;
      undo.disabled = !history.length;
      apply.disabled = !p.nodes.some((node2, i) => i > 0 && !node2.lift);
      controls2.hidden = isPen || !n;
      pencil.hidden = !isPen;
      selected.max = n;
      selected.value = state.index + 1;
      if (node) {
        u.value = node.u;
        v.value = node.v;
        lift.checked = node.lift;
      }
      lift.disabled = !state.index;
      insert.disabled = n >= limit;
      remove.disabled = n <= 2;
      smooth.checked = p.smooth;
      closed.checked = p.closed;
      count.textContent = t("nodes") + " · " + n + " / " + limit;
      hint.textContent = t(isPen ? n > limit - 2 ? "full" : "penHint" : "nodeHint");
      paint();
    }
    dialog.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && e.target.tagName !== "INPUT") {
        e.preventDefault();
        undo.click();
      }
    };
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
    sync();
  }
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
    const data = spec.category === "data", ink = spec.category === "ink";
    const isMeta = ["beat", "transition"].includes(kind);
    if (spec.group) api.members();
    const name = (k) => label(kind, k);
    const tokenLabel = (k) => events?.variables.includes(k) ? t(events.variableKey(k, design)) : name(k);
    heading(key(spec.category, kind));
    if (kind !== "transition") {
      const timing = text(pane, "div", "", "ad-matrix");
      num(b, "origin", 0, design.duration, 0.01, timing, t(core("origin")), false);
      if (!isMeta && kind !== "motif") num(b, "beat", 0, 32, 1, timing, t(core("beatId")), false);
    }
    function field(container, obj, k, s, id, captionKey = k) {
      const top = obj === params, title = name(kind === "motif" && k === "color" ? "fill" : captionKey);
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
        api.options(n, s.map((v) => [v, name(v)]), s.includes(obj[k]) ? obj[k] : s[0]);
        n.onchange = () => {
          if (data && k === "source" && obj[k] === "entries" && ["choices", "leaders"].includes(n.value) && params.overflow === "latest") {
            params.overflow = "first";
          }
          obj[k] = n.value;
          if (k === "icon" && n.value !== "custom") l.asset = "";
          if (k === "font") l.fontAsset = l.systemFont = l.systemFontId = params.family = "";
          changed(data || ink || k === "icon" || k === "font");
        };
      } else if (typeof s === "boolean") {
        n = input(row, "checkbox", "", title);
        n.checked = obj[k];
        n.onchange = () => {
          obj[k] = n.checked;
          changed(data || ink);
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
      if (data && top && (k === "variable" || k === "targetKey")) {
        const list = text(container, "datalist", "");
        list.id = n.id + "-options";
        n.setAttribute("list", list.id);
        n.placeholder = name("variableHint");
        for (const id2 of variables) list.appendChild(new Option(tokenLabel(id2), id2));
      }
      if (data && top && k === "text") {
        const tokens = kind === "collection" ? ["name", "value", "percent", "rank", "index", "type"] : ["value", "percent", "from", "to", "name"];
        const pick = text(container, "select", "", "input");
        pick.id = "ad-br-token";
        pick.setAttribute("aria-label", t("vars"));
        const fields = [.../* @__PURE__ */ new Set([...tokens, ...variables, ...events?.text || []])];
        api.options(pick, [["", t("vars")], ...fields.map((k2) => [k2, tokenLabel(k2) + " · {" + k2 + "}"])], "");
        pick.onchange = () => {
          if (!pick.value) return;
          const token = "{" + pick.value + "}";
          pick.value = "";
          if (n.value.length - n.selectionEnd + n.selectionStart + token.length > 1e3) return;
          n.setRangeText(token, n.selectionStart, n.selectionEnd, "end");
          n.oninput();
          n.focus();
        };
      } else if (top && (k === "text" || k === "target")) {
        const choices = text(pane, "div", "", "ad-vars");
        for (const variable of api.variables()) {
          const b2 = text(choices, "button", t(events?.variableKey(variable, design) || variable), "btn btn-sm btn-ghost");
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
    function table(k, s, parent = pane) {
      const list = params[k];
      const redraw = data && k === "nodes" ? pathEditor(api, parent, list, kind === "gauge" || params.closed) : null;
      const box = text(parent, "div", "", "ad-br-list");
      if (redraw) box.addEventListener("input", redraw);
      function display() {
        box.replaceChildren();
        if (redraw) redraw();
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
          const line = text(box, "div", "", k === "hits" || k === "vertices" || k === "nodes" ? "ad-br-pair" : "ad-br-row");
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
    function fontControl(section) {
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
    }
    function drawingTools() {
      const state = sections.get(l) || /* @__PURE__ */ new Set();
      sections.set(l, state);
      const p = params, items = kind === "collection", bars = items && p.layout === "bars";
      function section(id) {
        const box = text(pane, "details", "", "ad-members");
        box.id = "ad-br-section-" + id;
        text(box, "summary", name(id));
        box.open = state.has(id);
        box.ontoggle = () => {
          if (box.isConnected) box.open ? state.add(id) : state.delete(id);
        };
        return box;
      }
      function show(parent, ...keys) {
        for (const k of keys) {
          const format2 = spec.params[k];
          if (format2.rows) table(k, format2, parent);
          else field(parent, p, k, format2, k);
        }
      }
      function image(parent) {
        assetControl(l, "asset", "replace", api.accept, ["image"], parent);
      }
      if (ink) {
        show(pane, "shape");
        if (["polygon", "star"].includes(p.shape)) show(pane, "sides");
        if (p.shape === "star") show(pane, "inner");
        const board = illustration(api, pane, p);
        const actions = text(pane, "div", "", "ad-actions");
        for (const mode of ["editor", "pencil"]) {
          api.button(actions, key("ink", mode), () => drawingDialog(api, p, mode)).id = "ad-br-" + mode;
        }
        if (p.shape === "path") show(pane, "closed", "smooth");
        show(pane, "progress", "stroke", "lineWidth", "fill");
        const style = section("style");
        show(style, "cap", "dash", "gap", "dashOffset");
        if (p.fill !== "none") {
          show(style, "color");
          if (p.fill === "gradient") show(style, "endColor", "gradientAngle");
          show(style, "fillOpacity");
        }
        const texture = section("texture");
        show(texture, "jitter", "flicker");
        if (p.fill !== "none") show(texture, "grain");
        show(texture, "seed");
        const canvas = section("canvas");
        show(canvas, "areaWidth", "areaHeight");
        if (l.inside) show(canvas, "relative");
        for (const el of pane.querySelectorAll(".ad-br-field input")) el.addEventListener("input", board);
        return;
      }
      if (items) {
        show(pane, "source");
        if (p.source === "fixed") show(pane, "count");
        if (p.source === "variable") show(pane, "variable", "unit");
        show(pane, "layout");
        if (bars) {
          show(pane, "compare");
          if (p.compare === "fixedMax") show(pane, "maxValue");
        }
        const filter = section("selection");
        show(filter, "limit", "overflow");
        if (p.overflow === "pages") show(filter, "pageSeconds");
        if (["entries", "leaders"].includes(p.source)) show(filter, "typeFilter");
        if (["entries", "leaders"].includes(p.source)) show(filter, "audience");
        show(filter, "low", "high", "firstRank", "lastRank", "stride");
        const arrange = section("arrangement");
        show(arrange, "areaWidth", "areaHeight");
        if (["grid", "pile"].includes(p.layout)) show(arrange, "columns");
        if (p.layout === "grid") show(arrange, "compact");
        if (p.layout === "circle") show(arrange, "startAngle", "sweep");
        if (["circle", "path"].includes(p.layout)) show(arrange, "travel");
        if (p.layout === "path") show(arrange, "closed", "nodes");
        if (bars) show(arrange, "gap");
        if (l.inside) show(arrange, "relative");
        const style = section("style");
        show(style, "icon");
        image(style);
        if (p.icon !== "none") show(style, "size");
        show(style, "color", "outline", "stroke");
        if (bars) show(style, "trackColor", "trackOpacity");
        show(style, "thresholds");
      } else {
        const ring = p.shape === "ring", imageFill = p.shape === "image";
        show(pane, "variable", "from", "to", "targetKey", "shape");
        if (imageFill) {
          image(pane);
          show(pane, "fit");
        }
        const shape = section("geometry");
        if (ring) show(shape, "diameter", "thickness", "startAngle", "sweep");
        else if (imageFill || p.shape === "customShape") {
          show(shape, "areaWidth", "areaHeight", "verticalFill");
          if (!imageFill) show(shape, "nodes");
        } else {
          field(shape, p, "areaWidth", spec.params.areaWidth, "areaWidth", "barLength");
          field(shape, p, "areaHeight", spec.params.areaHeight, "areaHeight", "barThickness");
          show(shape, "radius");
        }
        show(shape, "reverse", "segments", "gap");
        if (l.inside) show(shape, "relative");
        const style = section("style");
        if (!imageFill) show(style, "color", "endColor", "trackColor", "outline", "stroke");
        show(style, "trackOpacity");
        const manualParent = pane.querySelector("#ad-br-variable").parentNode;
        field(pane, p, "manual", spec.params.manual, "manual");
        const manual = pane.lastElementChild;
        manualParent.after(manual);
        const sync = () => {
          manual.hidden = !!p.variable.trim();
        };
        manualParent.addEventListener("input", sync);
        sync();
      }
      const labels = section("caption");
      show(labels, "text", "decimals", "fontSize", "ink", "weight");
      if (items && !bars) {
        show(labels, "placement", "labelWidth", "nameplate");
        if (p.nameplate) show(labels, "plateColor", "plateOpacity");
      }
      show(labels, "offsetX", "offsetY");
      fontControl(labels);
      if (items) {
        const animate = section("animation");
        if (!bars) {
          show(animate, "motion");
          if (p.motion !== "still") show(animate, "amplitude", "period");
          show(animate, "spin", "seed", "kick");
        }
        show(animate, "stagger", "appear");
      }
    }
    const motif = kind === "motif";
    if (motif) window.AlertMotifControls.fields(api);
    let format, operations;
    function details(name2) {
      const el = text(pane, "details", "", "ad-members");
      text(el, "summary", t(core(name2)));
      return el;
    }
    if (data || ink) drawingTools();
    else for (const [k, s] of Object.entries(spec.params)) {
      let section = pane;
      if (motif) {
        if (["pattern", "slot", "icon"].includes(k)) continue;
        if (k === "exitMode" || k === "exitSpan") {
          if (params.slot !== "exit") continue;
        } else if (params.slot === "exit" && k !== "shift") continue;
        if (["family", "size", "weight", "outline", "stroke"].includes(k)) section = format ||= details("replacement");
        if (["ink", "firstInk", "lastInk"].includes(k)) section = operations ||= details("operations");
      }
      if (k === "family") fontControl(section);
      else if (s.rows) table(k, s);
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
      const tags = { "zh-TW": "繁體中文", en: "English", ja: "日本語", ko: "한국어", "zh-CN": "简体中文", es: "Español" };
      const pick = text(translations, "select", "", "input");
      pick.id = "ad-br-language";
      pick.setAttribute("aria-label", t(core("languages")));
      api.options(pick, B.languages.map((tag) => [tag, tags[tag]]), I18n.current());
      const area = text(translations, "div");
      pick.onchange = translate;
      translate();
    }
    if (isMeta) return;
    if (!data && "icon" in params) assetControl(l, "asset", "replace", api.accept, ["image"]);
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
