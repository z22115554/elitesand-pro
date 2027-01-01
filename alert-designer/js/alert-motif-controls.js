(function() {
  "use strict";
  const kits = window.AlertMotifData;
  const key = (k) => "alertDesign.brush.core." + k;
  const tr = (k) => I18n.t(key(k));
  const label = (slot, kit) => {
    let name = slot.split(".").pop();
    if (kit?.slots.includes("globeSnow")) {
      if (name === "lights") name = "globeLights";
      if (name === "confetti") name = "burst";
    }
    if (kit?.slots.includes("in.middleTitle") && ["heading", "amount", "byline"].includes(slot)) name = "final" + name;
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
  const ui = (k) => "alertDesign.curves." + k;
  const caption = (k) => I18n.t(ui(k));
  function gallery(modal, list, view, legend, pause, progress) {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    const target = view.getContext("2d");
    let stage, ctx, kit, tiles = [], focus, queue = [], later = [], raf, pass = 0, time = 0, last = 0;
    let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const item = () => ({ params: { ink: "allInk", firstInk: 1, lastInk: 0, exitMode: "inherit" }, alpha: 1, index: 0 });
    function draw(slot, at, probe) {
      const map = /* @__PURE__ */ new Map();
      if (slot === "exit") for (const id of kit.slots) map.set(id, item());
      else if (slot) map.set(slot, item());
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, 384, 216);
      if (slot === "exit") {
        const full = stage.document.getElementById("c").getContext("2d");
        full.setTransform(1, 0, 0, 1, 0, 0);
        full.clearRect(0, 0, 1920, 1080);
        stage.AlertMotifs.render(full, kit, at, map, probe);
        ctx.drawImage(full.canvas, 0, 0, 384, 216);
      } else {
        ctx.setTransform(0.2, 0, 0, 0.2, 0, 0);
        stage.AlertMotifs.render(ctx, kit, at, map, probe);
      }
    }
    function thumbnail(tile, at) {
      draw(tile.slot, at);
      const pixels = ctx.getImageData(0, 0, 384, 216).data;
      let x0 = 384, x1 = 0, y0 = 216, y1 = 0;
      for (let y = 0; y < 216; y += 2) for (let x = 0; x < 384; x += 2) {
        if (pixels[(y * 384 + x) * 4 + 3] < 5) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      if (x1 < x0) return;
      const canvas = document.createElement("canvas");
      canvas.width = 192;
      canvas.height = 108;
      const ratio = Math.min(180 / (x1 - x0 + 6), 98 / (y1 - y0 + 6), 1.6);
      const out = canvas.getContext("2d");
      out.translate(96, 54);
      out.scale(ratio, ratio);
      out.drawImage(ctx.canvas, -(x1 + x0) / 2, -(y1 + y0) / 2);
      tile.samples.push({ at, canvas });
      tile.samples.sort((a, b) => a.at - b.at);
      if (tile.samples.length === 1) {
        tile.canvas.removeAttribute("aria-busy");
        show(tile, 0);
      }
    }
    function show(tile, index) {
      const c = tile.canvas.getContext("2d");
      c.clearRect(0, 0, 192, 108);
      c.drawImage(tile.samples[index].canvas, 0, 0);
    }
    function warm() {
      if (!queue.length && (pass < 64 || pass < 128 && tiles.some((tile) => !tile.samples.length))) {
        const at = kit.duration * ((pass * 41 + 48) % 64 + (pass < 64 ? 0.5 : 0.05)) / 64;
        pass++;
        const active = /* @__PURE__ */ new Set();
        draw(null, at, active);
        for (const tile of tiles) {
          if (!active.has(tile.slot)) continue;
          tile.times.push(at);
          tile.times.sort((a, b) => a - b);
          if (!tile.samples.length) queue.push({ tile, at });
          else if (tile.samples.length + tile.queued < 5) {
            tile.queued++;
            later.push({ tile, at });
          }
        }
      }
      if (queue.length || later.length) {
        const { tile, at } = queue.shift() || later.shift();
        thumbnail(tile, at);
      }
      return !!(pass < 64 || queue.length || later.length || pass < 128 && tiles.some((tile) => !tile.samples.length));
    }
    function animate(now) {
      raf = 0;
      if (!stage || !modal.open || !kit || !tiles.length) return;
      try {
        const end = performance.now() + 6;
        let more;
        do {
          more = warm();
        } while (more && performance.now() < end);
        if (list.getAttribute("aria-busy") === "true") {
          progress.value = tiles.filter((tile) => tile.samples.length).length;
          progress.hidden = progress.value === tiles.length || !more;
          if (!more) {
            list.setAttribute("aria-busy", "false");
            for (const tile of tiles) if (!tile.samples.length) {
              tile.canvas.removeAttribute("aria-busy");
              tile.canvas.title = caption("unavailable");
            }
          }
        }
        if (now - last >= 80 || !last) {
          if (!paused) time += Math.min(120, now - last) / 1e3;
          last = now;
          if (!paused) for (const tile of tiles) {
            if (tile.samples.length > 1) show(tile, Math.floor(time * 3) % tile.samples.length);
          }
          if (!focus || !tiles.includes(focus)) focus = tiles[0];
          if (focus.times.length) {
            const span = kit.duration / 64;
            const t = paused && focus.samples.length ? focus.samples[0].at : focus.times[Math.floor(time / span) % focus.times.length];
            draw(focus.slot, t);
            target.clearRect(0, 0, 384, 216);
            target.drawImage(ctx.canvas, 0, 0);
          }
        }
        if (more || !paused) wake();
      } catch (e) {
        list.setAttribute("aria-busy", "false");
        progress.hidden = true;
        for (const tile of tiles) tile.canvas.removeAttribute("aria-busy");
        legend.textContent = caption("unavailable");
        console.warn("Motion preview:", e);
      }
    }
    function wake() {
      if (!raf && stage && modal.open) raf = requestAnimationFrame(animate);
    }
    function point(tile) {
      if (!tile) return;
      focus = tile;
      time = last = 0;
      legend.textContent = label(tile.slot, kit);
      for (const t of tiles) t.row.classList.toggle("ad-part-current", tile === t);
      target.clearRect(0, 0, 384, 216);
      wake();
    }
    function load(event) {
      if (event.source !== frame.contentWindow || event.origin !== location.origin || event.data?.source !== "alert-show-stage" || event.data.type !== "ready") return;
      stage = frame.contentWindow;
      stage.warmDonation = null;
      stage.setLang(I18n.current());
      stage.setName("Mika");
      const sheet = stage.document.createElement("canvas");
      sheet.width = 384;
      sheet.height = 216;
      ctx = sheet.getContext("2d", { willReadFrequently: true });
      wake();
    }
    const toggle = () => {
      pause.textContent = caption(paused ? "play" : "pause");
    };
    pause.onclick = () => {
      paused = !paused;
      toggle();
      wake();
    };
    toggle();
    addEventListener("message", load);
    frame.src = document.getElementById("ad-frame").src;
    modal.appendChild(frame);
    return {
      show(k, items) {
        kit = k;
        tiles = items;
        queue = [];
        later = [];
        pass = 0;
        list.setAttribute("aria-busy", tiles.length ? "true" : "false");
        progress.value = 0;
        progress.max = tiles.length || 1;
        progress.hidden = !tiles.length;
        for (const tile of tiles) {
          tile.row.onpointerenter = tile.box.onfocus = () => point(tile);
        }
        point(tiles[0]);
        wake();
      },
      dispose() {
        removeEventListener("message", load);
        cancelAnimationFrame(raf);
        frame.remove();
      }
    };
  }
  function open({ dialog, text, button, design }, apply) {
    const modal = text(dialog, "dialog", "", "ad-confirm ad-collection ad-motifs");
    const head = text(modal, "div", "", "ad-row");
    text(head, "h3", tr("motifs"));
    button(head, "common.close", () => modal.close());
    const filters = text(modal, "div", "", "ad-part-filters");
    const search = text(filters, "input", "", "input");
    search.id = "ad-motif-search";
    search.type = "search";
    search.placeholder = caption("search");
    search.setAttribute("aria-label", search.placeholder);
    const menu = text(filters, "select", "", "input");
    menu.id = "ad-motif-kit";
    const current = kits.find((k) => k.sound === design.tier + ":" + design.variant) || kits[0];
    patterns(menu, current.id);
    const body = text(modal, "div", "", "ad-part-body");
    const list = text(body, "div", "", "ad-motif-grid");
    const empty = text(body, "p", caption("empty"), "ad-note");
    const preview = text(body, "div", "", "ad-part-preview");
    const view = text(preview, "canvas");
    view.width = 384;
    view.height = 216;
    view.setAttribute("aria-label", caption("preview"));
    const line = text(preview, "div", "", "ad-row");
    const legend = text(line, "strong");
    const pause = button(line, ui("pause"), () => {
    });
    const progress = text(preview, "progress");
    progress.setAttribute("aria-label", caption("preview"));
    const player = gallery(modal, list, view, legend, pause, progress);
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
    const chosen = /* @__PURE__ */ new Map();
    let active;
    function refresh() {
      const n = selected().length;
      add.disabled = !n;
      add.textContent = I18n.t("alertDesign.add") + " · " + n;
      all.disabled = !list.children.length;
      all.textContent = tr(n && n === list.children.length ? "selectNone" : "selectAll");
      if (active) {
        const set = chosen.get(active) || /* @__PURE__ */ new Set();
        for (const box of list.querySelectorAll("input")) box.checked ? set.add(box.value) : set.delete(box.value);
        chosen.set(active, set);
      }
    }
    function matches(k) {
      const query = search.value.trim().toLowerCase();
      return (title(k) + " " + k.name + " " + k.id + " " + k.sound).toLowerCase().includes(query) ? k.slots : k.slots.filter((slot) => (slot + " " + label(slot, k)).toLowerCase().includes(query));
    }
    function show() {
      list.replaceChildren();
      active = menu.value;
      const kit = kits.find((k) => k.id === active);
      const tiles = [];
      for (const slot of kit ? matches(kit) : []) {
        const row = text(list, "label", "", "ad-motif-option");
        const canvas = text(row, "canvas");
        canvas.width = 192;
        canvas.height = 108;
        canvas.setAttribute("aria-busy", "true");
        const box = text(row, "input");
        box.type = "checkbox";
        box.value = slot;
        box.onchange = refresh;
        box.checked = chosen.get(active)?.has(slot) || false;
        text(row, "span", label(slot, kit));
        tiles.push({ row, box, slot, canvas, samples: [], times: [], queued: 0 });
      }
      empty.hidden = !!kit;
      preview.hidden = list.hidden = !kit;
      menu.disabled = !kit;
      player.show(kit, tiles);
      refresh();
    }
    search.oninput = () => {
      menu.replaceChildren();
      for (const k of kits) if (matches(k).length) menu.add(new Option(title(k), k.id));
      if (Array.from(menu.options).some((o) => o.value === active)) menu.value = active;
      show();
    };
    menu.onchange = show;
    modal.onclose = () => {
      player.dispose();
      modal.remove();
    };
    modal.addEventListener("cancel", (e) => e.stopPropagation());
    modal.showModal();
    show();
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
    const current = kits.find((k) => k.id === p.pattern);
    for (const id of current.slots) slot.add(new Option(label(id, current), id));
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
