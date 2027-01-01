(function() {
  "use strict";
  const E = window.AlertEdits, D = window.AlertDesign, G = window.AlertGeometry;
  const key = (id) => "alertDesign.work." + id;
  const tr = (id) => I18n.t(key(id));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  let clipboard;
  function create(api) {
    const { el, text, button, input, point, boxOf, inRange, locked, chain, changed, status, read, post } = api;
    const entries = () => [...el("layers").querySelectorAll("[data-custom]:not([hidden])")].map((row) => +row.dataset.custom);
    const picks = /* @__PURE__ */ new Set();
    const active = () => picks.size > 1 && picks.has(point(read().selected));
    const chosen = (i) => active() && picks.has(point(i));
    const keys = () => active() ? read().design.layers.map((l, i) => picks.has(l) ? i : -1).filter((i) => i >= 0) : [read().selected].filter(Number.isInteger);
    const reset = () => {
      picks.clear();
      anchor = null;
      canvas?.reset();
    };
    const roots = () => E.collect(read().design, keys());
    let anchor = null, space = false, panned = false, drag = null, zoom = 1, tx = 0, ty = 0;
    const surface = el("surface"), port = el("viewport");
    const highlights = text(surface, "div", "", "ad-multi-bounds");
    const marquee = text(surface, "div", "", "ad-marquee");
    marquee.hidden = true;
    function choose(ids, lead) {
      const list = ids.filter((i) => Number.isInteger(i) && point(i) && !locked(point(i)));
      reset();
      if (!list.length) {
        api.select(read().selected, false);
        return;
      }
      for (const i of list) picks.add(point(i));
      lead = list.includes(lead) ? lead : list.at(-1);
      anchor = lead;
      api.select(lead, false, true);
    }
    function extend(i, e, canvas2 = false) {
      if (!Number.isInteger(i) || !e || !(e.shiftKey || e.ctrlKey || e.metaKey)) return false;
      if (locked(point(i))) return true;
      const from = anchor ?? read().selected, rows = entries();
      if (e.shiftKey && !canvas2 && rows.includes(from) && rows.includes(i)) {
        const a = rows.indexOf(from), b = rows.indexOf(i);
        choose(rows.slice(Math.min(a, b), Math.max(a, b) + 1), i);
        anchor = from;
      } else {
        const next = new Set(keys());
        if (next.has(i) && next.size > 1) next.delete(i);
        else next.add(i);
        choose([...next], i);
      }
      return true;
    }
    function bounds() {
      highlights.replaceChildren();
      if (!active()) return;
      for (const i of keys()) {
        if (!inRange(point(i)) || !api.isolated(i)) continue;
        const b = boxOf(i);
        if (!b.visible) continue;
        const node = text(highlights, "i", "");
        Object.assign(node.style, {
          left: b.x / 19.2 + "%",
          top: b.y / 10.8 + "%",
          width: b.w / 19.2 + "%",
          height: b.h / 10.8 + "%",
          transform: "translate(-50%,-50%) rotate(" + b.angle + "deg)"
        });
      }
    }
    function sync() {
      const { design, selected } = read();
      for (const l of picks) if (!design.layers.includes(l) || locked(l)) picks.delete(l);
      if (!picks.has(point(selected))) reset();
      el("batch").value = "";
      el("batch").options[0].textContent = active() ? tr("selected") + " " + picks.size : tr("select");
      for (const item of el("batch").options) {
        if (item.value === "paste") item.disabled = !clipboard;
        if (item.value === "copy") item.disabled = !Number.isInteger(selected);
        if (item.value === "cut") item.disabled = !Number.isInteger(selected) || !!locked(point(selected));
      }
    }
    function copy() {
      if (!keys().length) return;
      api.layerClipboard();
      clipboard = E.copy(read().design, keys(), api.mount);
      sync();
      status(tr("copied") + " · " + clipboard.layers.length);
    }
    function paste(payload = clipboard, offset = 0) {
      if (!payload) return;
      const { design, catalog, media, editing } = read();
      try {
        if (editing && (payload.components.length || Object.keys(payload.clips).length)) throw Error();
        const updated = E.paste(design, payload, catalog, offset);
        if (D.assets(updated).some((id) => !media.some((m) => m.asset === id))) return status(tr("missing"), true);
        const indices = payload.layers.map((_, i) => design.layers.length + i);
        const fresh = updated.layers.slice(design.layers.length);
        design.layers.push(...fresh);
        design.cues = updated.cues;
        if (updated.components) design.components = updated.components;
        if (updated.dials) design.dials = updated.dials;
        if (updated.audio) design.audio = updated.audio;
        el("now").checked = false;
        el("search").value = "";
        api.unSolo();
        choose(indices);
        changed(true);
        api.reveal();
      } catch {
        status(tr("pasteFail"), true);
      }
    }
    function cut() {
      const { all } = roots();
      if (!all.length) return;
      if (all.some((i) => locked(point(i)))) return status(tr("lockedCut"), true);
      copy();
      remove(all);
      status(tr("cut") + " · " + all.length);
    }
    function remove(indices = keys()) {
      const { design } = read(), ids = new Set(indices), layers = design.layers;
      for (const [i, l] of layers.entries()) if (!ids.has(i) && l.inside) {
        let owner = api.owner(l);
        if (!ids.has(layers.indexOf(owner))) continue;
        while (owner && ids.has(layers.indexOf(owner))) owner = api.owner(owner);
        api.mount(l, owner, true);
      }
      const gone = new Set([...ids].map((i) => layers[i].uid).filter(Boolean));
      design.layers = layers.filter((_, i) => !ids.has(i));
      design.cues = design.cues.filter((c) => !gone.has(c.source));
      for (const l of design.layers) if (l.follow && gone.has(l.follow.source)) delete l.follow;
      reset();
      api.afterRemove();
      changed(true);
    }
    function action(name) {
      if (name === "copy") copy();
      if (name === "cut") cut();
      if (name === "paste") paste();
      if (name === "all") choose(entries());
      if (name === "one") {
        reset();
        api.select(read().selected, false);
      }
      if (name === "clone") paste(E.copy(read().design, keys(), api.mount), 32);
      if (name === "remove") remove();
    }
    function batchPane(pane) {
      if (!active()) return false;
      const { design } = read();
      const { roots: top, all } = roots();
      const layers = top.map(point);
      const heading = text(pane, "div", "", "ad-row");
      text(heading, "h4", tr("selected") + " · " + picks.size);
      button(heading, key("one"), () => action("one"));
      const number = (id, label, start, min, max, step, cb) => {
        const wrap = text(pane, "label", "", "ad-row");
        text(wrap, "span", label);
        const n = input(wrap, "number", start, label);
        Object.assign(n, { id: "ad-many-" + id, min, max, step });
        n.onchange = () => {
          if (n.value !== "") {
            cb(clamp(+n.value, min, max));
            changed(true);
          }
        };
      };
      function delta(axis, v) {
        for (const l of layers) E.translate(l, l, axis === "x" ? v : 0, axis === "y" ? v : 0);
      }
      number("x", tr("offset") + " X", 0, -8e3, 8e3, 1, (v) => delta("x", v));
      number("y", tr("offset") + " Y", 0, -8e3, 8e3, 1, (v) => delta("y", v));
      canvas?.batch(pane, top);
      number("scale", canvas ? api.t("alertDesign.studio.scale") : tr("scale"), 100, 1, 400, 1, (v) => canvas ? canvas.transform("scale", v) : layers.forEach((l) => E.scale(l, l, v / 100)));
      if (canvas) number("angle", api.t("angle"), 0, -180, 180, 1, (v) => canvas.transform("rotate", v));
      number("alpha", api.t("opacity"), layers[0].opacity, 0, 100, 1, (v) => layers.forEach((l) => E.adjust(l, l, "opacity", () => v)));
      number("time", tr("time"), 0, -design.duration, design.duration, 0.05, (v) => E.shift(all.map(point), v, design.duration));
      const color = text(pane, "label", "", "ad-row");
      text(color, "span", tr("recolor"));
      const pick = input(color, "color", layers[0].color || layers[0].tone || "#ffffff", tr("recolor"));
      pick.id = "ad-many-color";
      pick.onchange = () => {
        for (const l of keys().map(point)) E.recolor(l, pick.value);
        changed(true);
      };
      const row = text(pane, "div", "", "ad-actions");
      for (const cmd of ["cut", "copy", "clone", "remove"]) button(row, key(cmd), () => action(cmd));
      text(pane, "p", tr("hint"), "ad-note");
      return true;
    }
    function down(e, hit, x, y, rect) {
      if (hit != null && extend(hit, e, true)) return true;
      const start = { x: e.clientX, y: e.clientY, rect };
      if (hit == null || (e.ctrlKey || e.metaKey || e.shiftKey) && !Number.isInteger(hit)) {
        drag = { ...start, box: true, fromX: x, fromY: y, keep: e.ctrlKey || e.metaKey ? keys() : [] };
      } else if (chosen(hit)) {
        const g = api.scenePose() || { angle: 0, scale: 1 };
        drag = { ...start, g, snap: canvas?.beginSnap(rect), items: roots().roots.map((i) => ({ i, l: point(i), start: structuredClone(point(i)), matrix: api.matrix(i) })) };
      } else return false;
      surface.focus({ preventScroll: true });
      surface.setPointerCapture(e.pointerId);
      e.preventDefault();
      return true;
    }
    function move(e) {
      if (!drag) return false;
      const d = drag, r = d.rect;
      let x = (e.clientX - d.x) * 1920 / r.width, y = (e.clientY - d.y) * 1080 / r.height;
      if (d.box) {
        marquee.hidden = false;
        Object.assign(marquee.style, {
          left: (d.fromX + Math.min(0, x)) / 19.2 + "%",
          top: (d.fromY + Math.min(0, y)) / 10.8 + "%",
          width: Math.abs(x) / 19.2 + "%",
          height: Math.abs(y) / 10.8 + "%"
        });
        d.dx = x;
        d.dy = y;
      } else {
        if (canvas) {
          ({ x, y } = canvas.guide(e, d.snap, { x, y }));
          canvas.translatePivot({ x: x - (d.dx || 0), y: y - (d.dy || 0) });
          d.dx = x;
          d.dy = y;
        }
        const a = -d.g.angle * Math.PI / 180;
        for (const { l, start, matrix } of d.items) {
          let u = (x * Math.cos(a) - y * Math.sin(a)) / d.g.scale, v = (x * Math.sin(a) + y * Math.cos(a)) / d.g.scale;
          if (matrix) [u, v] = [u * matrix[0] + v * matrix[2], u * matrix[1] + v * matrix[3]];
          if (l.effect !== "paint") for (const p of chain(l).reverse()) {
            const parent = api.parentPose(p);
            if (parent) ({ x: u, y: v } = G.vector(u, v, parent));
          }
          E.translate(l, start, u, v);
        }
        if (!d.raf) d.raf = requestAnimationFrame(() => {
          d.raf = 0;
          if (drag !== d) return;
          post(d.items.map(({ i, l }) => ({ key: i, box: { x: l.x, y: l.y, w: l.w, h: l.h, tracks: l.tracks } })));
          api.bounds();
        });
      }
      return true;
    }
    function up() {
      canvas?.clear();
      if (!drag) return false;
      const d = drag;
      drag = null;
      cancelAnimationFrame(d.raf);
      marquee.hidden = true;
      if (!d.box) {
        changed(true);
        return true;
      }
      if (!d.dx && !d.dy) {
        action("one");
        return true;
      }
      const left = d.fromX + Math.min(0, d.dx), top = d.fromY + Math.min(0, d.dy);
      const ids = read().design.layers.flatMap((l, i) => {
        if (!inRange(l) || !api.isolated(i) || !l.visible || locked(l)) return [];
        const b = boxOf(i);
        return b.visible && b.x >= left && b.x <= left + Math.abs(d.dx) && b.y >= top && b.y <= top + Math.abs(d.dy) ? [i] : [];
      });
      choose([...new Set(d.keep.concat(ids))]);
      return true;
    }
    function setZoom(value, cx = 0, cy = 0) {
      const next = clamp(value, 1, 8), rect = port.getBoundingClientRect();
      tx = cx - (cx - tx) * next / zoom;
      ty = cy - (cy - ty) * next / zoom;
      const limit = (n, size) => clamp(n, -(next - 1) * size / 2, (next - 1) * size / 2);
      tx = limit(tx, rect.width);
      ty = limit(ty, rect.height);
      zoom = next;
      surface.style.transform = next === 1 ? "" : "translate(" + tx + "px," + ty + "px) scale(" + zoom + ")";
      surface.style.setProperty("--ad-pixel", 1 / zoom + "px");
      el("zoom").textContent = Math.round(zoom * 100) + "%";
      el("zoom").setAttribute("aria-label", tr("zoom") + " " + el("zoom").textContent);
      port.classList.toggle("zoomed", zoom > 1);
      canvas?.paint();
    }
    function shortcut(cmd, e) {
      if (drag) return true;
      if (cmd === "play") {
        space = e.code || e.key;
        panned = false;
        port.classList.add("panning");
        return true;
      }
      if (read().playing) return false;
      if (["moveIn", "moveOut", "trimIn", "trimOut"].includes(cmd)) {
        const end = cmd.endsWith("Out");
        const { design, playhead } = read(), { all } = roots();
        if (!all.length || all.some((i) => locked(point(i)))) return true;
        const group = all.map(point);
        const at = Math.round(playhead * 1e3) / 1e3;
        const out = (l) => l.end > l.delay ? l.end : design.duration;
        if (cmd.startsWith("trim")) {
          for (const l of group) {
            if (end && at >= l.delay + 0.01) l.end = at;
            if (!end && at <= out(l) - 0.01) l.delay = at;
          }
        } else {
          const delta = at - (end ? Math.max(...group.map(out)) : Math.min(...group.map((l) => l.delay)));
          const implicit = end ? group.filter((l) => l.end <= l.delay) : [];
          const actual = E.shift(group, delta, design.duration);
          if (actual < 0) for (const l of implicit) l.end = design.duration + actual;
        }
        changed(true);
        return true;
      }
      if (["all", "copy", "cut", "paste"].includes(cmd)) action(cmd);
      else if (cmd === "clone" || cmd === "remove") el(cmd).click();
      else if (active() && cmd === "escape") action("one");
      else return false;
      return true;
    }
    function nudge(x, y) {
      for (const l of roots().roots.map(point)) E.translate(l, l, x, y);
    }
    function timeline(e, i, lane) {
      if (!chosen(i) || e.shiftKey || e.ctrlKey || e.metaKey) return false;
      const items = roots().all.map(point), bar = e.currentTarget, rect = lane.getBoundingClientRect();
      const { design } = read();
      const list = [...el("tracks").querySelectorAll("[data-custom]")].filter((r) => chosen(+r.dataset.custom));
      const bars = list.map((row) => row.querySelector(".ad-bar")).filter(Boolean);
      let delta = 0;
      const base = point(i).delay;
      bar.setPointerCapture(e.pointerId);
      bar.onpointermove = (next) => {
        delta = api.snapTime(base + (next.clientX - e.clientX) / rect.width * design.duration, next) - base;
        for (const b of bars) b.style.transform = "translateX(" + delta / design.duration * rect.width + "px)";
      };
      bar.onpointercancel = () => {
        delta = 0;
      };
      bar.onlostpointercapture = () => {
        bar.onpointermove = null;
        for (const b of bars) b.style.transform = "";
        if (Math.abs(delta) > 2e-3) {
          E.shift(items, delta, design.duration);
          changed(true);
        }
      };
      return true;
    }
    const clear = () => {
      space = false;
      port.classList.remove("panning");
    };
    function setup() {
      const menu = text(el("layer-head"), "select", "", "input");
      menu.id = "ad-batch";
      menu.setAttribute("aria-label", tr("select"));
      for (const id of ["", "all", "one", "cut", "copy", "paste"]) menu.add(new Option(tr(id || "select"), id));
      menu.onchange = () => {
        const cmd = menu.value;
        menu.value = "";
        action(cmd);
      };
      menu.title = tr("hint");
      const zoomBar = text(el("player"), "div", "", "ad-zoom");
      for (const [name, label, scale] of [["less", "−", -1], ["zoom", "100%", 0], ["more", "+", 1]]) {
        const btn = button(zoomBar, key(name), () => setZoom(scale ? zoom * (scale > 0 ? 1.25 : 0.8) : 1));
        btn.title = tr(name);
        btn.textContent = label;
        btn.setAttribute("aria-label", tr(name));
        if (!scale) btn.id = "ad-zoom";
      }
      port.addEventListener("wheel", (e) => {
        if (!e.deltaY || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        const r = port.getBoundingClientRect();
        setZoom(zoom * Math.pow(1.2, Math.sign(-e.deltaY)), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
      }, { passive: false });
      api.dialog.onkeyup = (e) => {
        if (!space || space !== (e.code || e.key)) return;
        const play = space && !panned;
        clear();
        if (play) {
          e.preventDefault();
          api.togglePlay();
        }
      };
      window.addEventListener("blur", clear);
      api.dialog.onfocusout = clear;
      port.addEventListener("pointerdown", (e) => {
        if (!(space || e.button === 1)) return;
        if (space) panned = true;
        e.stopPropagation();
        e.preventDefault();
        port.setPointerCapture(e.pointerId);
        const x = tx - e.clientX, y = ty - e.clientY;
        port.onpointermove = (next) => {
          tx = x + next.clientX;
          ty = y + next.clientY;
          setZoom(zoom);
        };
        port.onlostpointercapture = () => {
          port.onpointermove = null;
        };
      }, true);
    }
    setup();
    const canvas = window.AlertCanvas?.create(api, { keys, roots, active, chosen, action, hasClipboard: () => !!clipboard });
    return {
      sync,
      reset,
      keys,
      nudge,
      canvas,
      destroy() {
        canvas?.destroy();
        window.removeEventListener("blur", clear);
      },
      choose,
      extend,
      active,
      chosen,
      bounds,
      down,
      move,
      up,
      shortcut,
      batchPane,
      action,
      timeline,
      viewport: () => ({ zoom, tx, ty, guides: canvas?.viewport() }),
      restore(view) {
        zoom = view.zoom;
        tx = view.tx;
        ty = view.ty;
        canvas?.restore(view.guides);
        setZoom(zoom);
      },
      home() {
        reset();
        canvas?.restore();
        setZoom(1);
      }
    };
  }
  window.AlertWorkspace = { create };
})();
