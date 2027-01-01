(function() {
  "use strict";
  const S = window.AlertSignals, M = window.AlertMotion;
  const key = (id) => "alertDesign.signal." + id;
  const tr = (id) => I18n.t(key(id));
  const label = (l, k, t) => {
    if (k === "x" || k === "y") return k.toUpperCase();
    if (k === "groupScale" || k === "distance") return tr(k);
    if (k.startsWith("brush.params.")) return window.AlertBrushControls.label(l.brush.kind, k.slice(13));
    const direct = t(k);
    return direct.startsWith("alertDesign.") ? t("alertDesign.tool." + k) : direct;
  };
  const visible = ["groupScale", "opacity", "brightness", "saturation", "angle", "hue", "x", "y", "distance", "size", "glow", "count", "intensity", "speed", "rate", "outline", "shake", "spacing", "shadow"];
  function targets(l) {
    const all = S.fields(l);
    return [...visible.filter((k) => all.includes(k)), ...all.filter((k) => k.startsWith("brush.params."))];
  }
  function lens({ design, num, pane, text, button, changed }) {
    if (!design.lens) {
      button(pane, key("lens"), () => {
        design.lens = { focus: 0, blur: 6 };
        changed(true);
      }).id = "ad-lens";
      return;
    }
    const header = text(pane, "div", "", "ad-row");
    text(header, "h4", tr("lens"));
    button(header, "common.delete", () => {
      delete design.lens;
      changed(true);
    });
    num(design.lens, "focus", -100, 100, 1, pane, tr("focus"));
    num(design.lens, "blur", 0, 30, 0.5, pane, tr("blur"));
  }
  async function analyze(api, clip, btn) {
    const { design, changed, status } = api;
    const id = S.inputId(design, clip);
    btn.disabled = true;
    btn.textContent = tr("analyzing");
    try {
      const url = api.audioUrl(clip);
      const r = await fetch(url);
      if (!r.ok) throw Error();
      const data = await r.arrayBuffer();
      if (data.byteLength > 32 * 1024 * 1024) throw Error();
      const ctx = new OfflineAudioContext(1, 1, 16e3);
      const audio = await ctx.decodeAudioData(data);
      if (S.inputId(design, clip) !== id || !api.current()) return;
      clip.wave = { id, ...S.envelope(audio) };
      changed(true);
      status(tr("done"));
    } catch {
      status(tr("failed"), true);
    } finally {
      btn.disabled = false;
      btn.textContent = tr("analyze");
    }
  }
  function wave(api, clip, parent) {
    const { design, button, text } = api;
    const row = text(parent, "div", "", "ad-row");
    const b = button(row, key("analyze"), () => analyze(api, clip, b));
    b.classList.add("ad-analyze");
    if (clip.wave?.id !== S.inputId(design, clip)) {
      text(row, "small", tr("needed"), "ad-note");
      return;
    }
    const c = text(row, "canvas", "", "ad-waveform");
    c.width = 320;
    c.height = 64;
    const ctx = c.getContext("2d"), samples = clip.wave.data;
    ctx.fillStyle = getComputedStyle(c).getPropertyValue("--accent").trim() || getComputedStyle(c).color;
    for (let i = 0; i < c.width; i++) {
      const start = Math.floor(i * samples.length / c.width), end = Math.ceil((i + 1) * samples.length / c.width);
      const height = Math.max(1, Math.max(...samples.slice(start, end)) / 255 * 60);
      ctx.fillRect(i, 32 - height / 2, 1, height);
    }
    c.title = clip.wave.seconds.toFixed(2) + " s";
  }
  function controls(api) {
    const { l, design, t, pane, text, button, changed, input, options, editing } = api;
    if (!l.type) return;
    function select(parent, title, choices, value, fn, cls) {
      const line = text(parent, "label", "", "ad-row");
      text(line, "span", title);
      const menu = text(line, "select", "", "input " + cls);
      menu.setAttribute("aria-label", title);
      options(menu, choices, value);
      menu.onchange = () => {
        fn(menu.value);
        changed(true);
      };
      return menu;
    }
    function number(parent, title, value, low, high, fn, id) {
      const line = text(parent, "label", "", "ad-row");
      text(line, "span", title);
      const n = input(line, "number", value, title);
      n.classList.add(id);
      Object.assign(n, { min: low, max: high, step: "any" });
      api.scrub(n);
      n.oninput = () => {
        if (n.value !== "") {
          fn(Math.max(low, Math.min(high, +n.value)));
          changed();
        }
      };
      n.onchange = () => {
        n.value = Math.max(low, Math.min(high, +n.value));
      };
    }
    const addRow = text(pane, "div", "", "ad-row");
    text(addRow, "h4", tr("bindings"));
    const available = targets(l);
    const defaultRange = (k) => {
      const base = M.get(l, k) ?? (k === "groupScale" ? 100 : 0);
      const [lo, hi] = M.fields.get(k);
      return { min: k === "opacity" ? 0 : base, max: k === "opacity" ? 100 : Math.min(hi, base + Math.max(1, Math.min(100, (hi - lo) / 8))) };
    };
    const list = l.drivers || [];
    const used = new Set(list.map((x) => x.target));
    const next = available.find((k) => !used.has(k));
    const add = button(addRow, key("add"), () => {
      (l.drivers ||= []).push({ target: next, source: "dial", index: 0, full: 100, ...defaultRange(next) });
      if (next === "groupScale") l.groupScale ??= 100;
      if (next === "distance") l.distance ??= 0;
      changed(true);
    });
    add.id = "ad-bind-add";
    add.disabled = !next || list.length >= 16;
    const E = window.AlertEvents;
    const sources = [["dial", tr("dial")]];
    if (!editing) sources.push(["audio", tr("audio")]);
    for (const id of E.fields[design.event]) if (E.numeric.includes(id) || id === "amount") sources.push([id, t(E.variableKey(id, design.event))]);
    for (const [key2, map] of Object.entries(design.eventMap || {})) {
      if (E.numeric.includes(key2) || key2 === "amount") sources.push([key2, t(E.variableKey(key2, design)) + " → " + (map.field ? t(E.variableKey(map.field, design.event)) : map.value)]);
    }
    for (const d of list) {
      const container = text(pane, "section", "", "ad-binding");
      const choices = available.filter((k) => k === d.target || !used.has(k));
      if (!choices.includes(d.target)) choices.unshift(d.target);
      select(container, tr("target"), choices.map((k) => [k, label(l, k, t)]), d.target, (v) => {
        d.target = v;
        Object.assign(d, defaultRange(v));
        if (v === "groupScale") l.groupScale ??= 100;
        if (v === "distance") l.distance ??= 0;
      }, "ad-sig-target");
      const modes = sources.slice();
      if (!modes.some(([id]) => id === d.source)) modes.push([d.source, tr("missing")]);
      select(container, tr("source"), modes, d.source, (v) => {
        d.source = v;
        d.index = 0;
      }, "ad-sig-source");
      if (d.source === "dial") {
        let dial = function() {
          design.dials ||= [];
          while (design.dials.length <= d.index) design.dials.push({ name: "", value: 50 });
          return design.dials[d.index];
        };
        const options2 = Array.from({ length: 8 }, (_, i) => [i, i + 1 + " · " + (design.dials?.[i]?.name || tr("dial"))]);
        select(container, tr("channel"), options2, d.index, (v) => {
          d.index = +v;
        }, "ad-sig-index");
        const name = input(container, "text", design.dials?.[d.index]?.name || "", tr("name"));
        name.placeholder = tr("name");
        name.maxLength = 36;
        name.onchange = () => {
          dial().name = name.value;
          changed(true);
        };
        const row = text(container, "div", "", "ad-row");
        const value = design.dials?.[d.index]?.value ?? 50;
        const slider = input(row, "range", value, tr("dial")), n = input(row, "number", value, tr("dial"));
        for (const field of [slider, n]) {
          Object.assign(field, { min: 0, max: 100, step: 1 });
          field.oninput = () => {
            if (field.value === "") return;
            const val = Math.max(0, Math.min(100, +field.value));
            dial().value = val;
            for (const sibling of pane.querySelectorAll('[data-dial="' + d.index + '"]')) if (sibling !== field) sibling.value = val;
            changed();
          };
          field.dataset.dial = d.index;
          field.onchange = () => {
            field.value = dial().value;
          };
        }
        api.scrub(n);
      } else if (d.source === "audio") {
        const clips = [design.sound, ...design.audio || []];
        select(container, t("audio"), clips.map((s, i) => [i, s.label || t("audio") + " " + (i + 1)]), d.index, (v) => {
          d.index = +v;
        }, "ad-sig-clip");
        if (clips[d.index]) wave(api, clips[d.index], container);
        else text(container, "p", tr("missing"), "ad-note");
      } else number(container, tr("full"), d.full, 0.01, 1e9, (v) => d.full = v, "ad-sig-full");
      const [lo, hi] = M.fields.get(d.target);
      for (const k of ["min", "max"]) number(container, tr(k), d[k], lo, hi, (v) => d[k] = v, "ad-sig-" + k);
      button(container, key("unlink"), () => {
        list.splice(list.indexOf(d), 1);
        if (!list.length) delete l.drivers;
        changed(true);
      });
    }
  }
  window.AlertBindings = { controls, lens, wave, targets, label };
})();
