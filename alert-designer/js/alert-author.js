(function(root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./alert-brush"), require("./alert-motion"));
  else root.AlertAuthor = factory(root.AlertBrush, root.AlertMotion);
})(typeof window !== "undefined" ? window : globalThis, function(Brush, Motion) {
  "use strict";
  const kinds = ["text", "image", "character", "font", "color", "number", "sound", "duration"];
  const maxFields = 48, maxTargets = 2048;
  const record = (v) => v && typeof v === "object" && !Array.isArray(v);
  const validId = (id) => Number.isInteger(id) && id >= 0 && id <= 99999;
  const check = (ok) => {
    if (!ok) throw new TypeError("INVALID_DESIGN");
  };
  const sameType = (type, slot) => type === slot.type || type === "character" && slot.type === "image";
  const media = {
    image: /^[a-f0-9]{64}\.(png|jpg|webp|gif)$/,
    font: /^[a-f0-9]{64}\.(ttf|woff2)$/,
    sound: /^[a-f0-9]{64}\.(mp3|wav|ogg)$/
  };
  const numberRanges = {
    size: [8, 320],
    opacity: [0, 100],
    nameSize: [25, 300],
    count: [1, 240],
    outline: [0, 30],
    groupScale: [1, 400],
    intensity: [0, 100],
    glow: [0, 28]
  };
  const colorKeys = ["color", "accent", "stroke", "color2", "edge", "ink", "glowColor"];
  const keyOf = (target) => target.uid + "/" + target.key;
  function intersection(a, [lo, hi, step = 1]) {
    const whole = a?.[2] === 1 || step === 1;
    const low = Math.max(a?.[0] ?? lo, lo), high = Math.min(a?.[1] ?? hi, hi);
    return whole ? [Math.ceil(low), Math.floor(high), 1] : [low, high, "any"];
  }
  function properties(d, l) {
    const list = [];
    function add(type, obj, prop, key = prop, range, limit = 500) {
      list.push({ type, obj, prop, key, range, limit, layer: l });
    }
    if (!l) {
      add("duration", d, "duration", "duration", [1, 300, 0.01]);
      add("sound", d.sound, "source", "sound");
      add("number", d.sound, "volume", "volume", [0, 100]);
      add("image", d, "portrait");
      add("image", d, "mascot");
      add("text", d, "title", "heading", null, 90);
      add("text", d, "caption", "caption", null, 160);
      if (d.variant === 0 && ["sub", "g1"].includes(d.tier)) {
        for (const key of ["top", "bottom", "edge", "highlight"]) add("color", d.card, key);
      }
      return list;
    }
    if (l.surface) {
      add("image", l.surface, "asset", "surface.asset");
      for (const prop of ["color", "color2", "stroke"]) add("color", l.surface, prop, "surface." + prop);
      for (const prop of ["width", "height", "diameter", "dx", "dy", "angle", "strokeWidth", "imageScale", "imageOpacity"]) {
        add("number", l.surface, prop, "surface." + prop, Motion.fields.get("surface." + prop));
      }
    }
    const brush = l.brush, params = brush?.params;
    if (l.type === "image" || ["fleet", "wave", "art", "particles"].includes(l.effect) || params && "icon" in params) {
      add("image", l, "asset");
    }
    if (l.type === "text" || params && "family" in params) add("font", l, "font");
    if (params) {
      const spec = Brush.tools.get(brush.kind);
      for (const name of Brush.captions(params)) add("text", params, name, "brush.params." + name, null, 1e3);
      for (const [name, field] of Object.entries(spec.params)) {
        const key = "brush.params." + name;
        if (Array.isArray(field) && typeof field[0] === "number") add("number", params, name, key, field.slice(1));
        if (typeof field === "string" && /^#[0-9a-f]{6}$/i.test(field)) add("color", params, name, key);
      }
    } else {
      if (l.type === "text") add("text", l, "text");
      if (["badge", "ticker"].includes(l.effect)) add("text", l, "text", "text", null, 180);
      for (const key of colorKeys) {
        if (l.effect === "art" && key !== "glowColor") continue;
        if (key === "ink" && !["badge", "ticker"].includes(l.effect)) continue;
        if (key === "edge" && !["group", "frame", "shape", "badge", "ticker"].includes(l.effect)) continue;
        if (l[key]) add("color", l, key);
      }
    }
    for (const [key, range] of Object.entries(numberRanges)) {
      if (key === "size" && l.type !== "text" && !["badge", "ticker"].includes(l.effect)) continue;
      if (key === "count" && !["ocean", "fleet", "wave", "clouds", "rays", "lines", "confetti", "coins", "fireworks", "led", "burst", "particles"].includes(l.effect)) continue;
      if (key === "intensity" && ["art", "badge", "shape", "ticker", "frame", "group"].includes(l.effect)) continue;
      if (Number.isFinite(l[key])) add("number", l, key, key, range);
    }
    for (const group of ["particles", "warp"]) {
      for (const [name, value] of Object.entries(l[group] || {})) {
        const key = group + "." + name;
        const range = Motion.fields.get(key);
        if (Number.isFinite(value) && Array.isArray(range)) {
          add("number", l[group], name, key, name === "direction" ? [-360, 360, 0.1] : [...range, 0.01]);
        }
      }
    }
    return list;
  }
  function index(d) {
    const layers = new Map(d.layers.filter((l) => l.uid).map((l) => [l.uid, l]));
    const cache = /* @__PURE__ */ new Map();
    return (target, type) => {
      const { uid, key } = target;
      if (uid && !layers.has(uid)) return;
      if (!cache.has(uid)) cache.set(uid, properties(d, layers.get(uid)));
      return cache.get(uid).find((p) => p.key === key && sameType(type, p));
    };
  }
  function normalize(out, author) {
    if (author == null) return;
    check(record(author) && Array.isArray(author.fields) && author.fields.length <= maxFields);
    const fields = [], used = /* @__PURE__ */ new Set(), find = index(out);
    let count = 0;
    for (const f of author.fields) {
      check(record(f) && kinds.includes(f.type) && typeof f.label === "string" && Array.isArray(f.targets));
      const label = f.label.replace(/[\x00-\x1f\x7f]/g, "").trim();
      check(label && label.length <= 48 && (count += f.targets.length) <= maxTargets);
      const targets = [];
      let range;
      for (const target of f.targets) {
        check(record(target) && validId(target.uid) && typeof target.key === "string" && /^(?:(?:brush\.params|particles|warp)\.)?[a-zA-Z][a-zA-Z0-9]{0,48}$/.test(target.key) && !["constructor", "prototype"].includes(target.key));
        const slot = find(target, f.type);
        if (!slot) continue;
        if (f.type === "number") {
          range = intersection(range, slot.range);
          check(range[0] <= range[1]);
        }
        const key = keyOf(target);
        check(!used.has(key));
        used.add(key);
        targets.push({ uid: target.uid, key: target.key });
      }
      if (targets.length) fields.push({ type: f.type, label, targets });
    }
    if (fields.length) out.author = { fields };
    else delete out.author;
  }
  function retime(d, seconds) {
    check(Number.isFinite(seconds) && seconds >= 1 && seconds <= 300);
    const ratio = seconds / d.duration;
    if (ratio === 1) return;
    const scale = (obj, names) => {
      if (obj) {
        for (const key of names) if (Number.isFinite(obj[key])) obj[key] *= ratio;
      }
    };
    for (const l of [
      d.base,
      d.camera,
      d.whole,
      d.faceBox,
      d.titleBox,
      d.lineBox,
      ...d.layers,
      ...Object.values(d.pieces || {}),
      d.sound,
      ...d.audio || []
    ]) {
      if (!l) continue;
      scale(l, ["delay", "end", "countUp", "fadeIn", "fadeOut"]);
      scale(l.path, ["start", "span"]);
      scale(l.letters, ["start", "duration", "stagger"]);
      scale(l.brush, ["origin"]);
      for (const hit of l.brush?.params.hits || []) scale(hit, ["at"]);
      for (const fx of l.stack || []) scale(fx, ["delay", "end"]);
      for (const keys of [l.frames, l.mask?.frames, l.envelope, ...Object.values(l.tracks || {})]) {
        for (const key of keys || []) scale(key, ["at"]);
      }
      if (l.brush?.kind === "motif" || l.effect === "component") l.speed = Math.min(4, Math.max(0.2, l.speed / ratio));
    }
    for (const cue of d.cues) scale(cue, ["at"]);
    d.duration = seconds;
  }
  function current(slot, lang) {
    const { obj, prop, layer: l, type } = slot;
    if (type === "font") return l.fontAsset || l.systemFont || l.font;
    if (type === "sound") return obj.enabled ? obj.asset || obj.source || "original" : "mute";
    if (type === "text") return l?.brush?.translations?.[lang]?.[prop] ?? obj[prop];
    return obj[prop];
  }
  const bound = (value, [min, max]) => Math.max(min, Math.min(max, value));
  function update(slot, value, lang) {
    const { type, obj, prop, layer: l, range, key } = slot;
    const params = l?.brush?.params;
    if (type === "duration") return retime(obj, value);
    if (type === "image") {
      check(typeof value === "string" && media.image.test(value));
      if (params) params.icon = "custom";
      else if (l?.effect) {
        l.icon = "custom";
        if (l.effect === "particles") l.particles.kind = "image";
      }
    } else if (type === "font") {
      check(typeof value === "string" && (media.font.test(value) || /^[\p{L}\p{N} ._-]{1,96}$/u.test(value)));
      l.fontAsset = media.font.test(value) ? value : "";
      l.systemFont = l.systemFontId = "";
      if (!l.fontAsset) l.font = value;
      if (params) params.family = l.font;
      return;
    } else if (type === "sound") {
      check(typeof value === "string" && (media.sound.test(value) || /^(?:(?:sub|[grd]\d{1,3}):\d{1,2}|mute|original)$/.test(value)));
      obj.enabled = value !== "mute";
      if (obj.enabled) {
        obj.asset = media.sound.test(value) ? value : "";
        obj.source = obj.asset || value === "original" ? "" : value;
      }
      return;
    } else if (type === "text") {
      check(typeof value === "string" && value.length <= slot.limit);
      const translated = l?.brush?.translations?.[lang];
      if (translated && Object.hasOwn(translated, prop)) translated[prop] = value;
      if (l?.type === "text") l.originalText = false;
    } else if (type === "number") {
      check(Number.isFinite(value) && value >= range[0] && value <= range[1]);
      if ((range[2] ?? 1) === 1) value = Math.round(value);
    } else if (type === "color") {
      check(typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value));
      if (!l) obj.custom = true;
      if (params && l.brush.kind === "motif" && prop === "color") params.tint = true;
    }
    for (const f of l?.tracks?.[key] || []) {
      if (type === "number") f.value = bound(f.value + value - obj[prop], range);
      if (type === "color") {
        const channel = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
        f.value = "#" + [1, 3, 5].map((i) => bound(
          channel(f.value, i) + channel(value, i) - channel(obj[prop], i),
          [0, 255]
        ).toString(16).padStart(2, "0")).join("");
      }
    }
    obj[prop] = value;
  }
  function apply(design, edits, lang) {
    const draft = structuredClone(design);
    const find = index(draft);
    for (const [field, value] of edits) for (const target of field.targets) {
      const slot = find(target, field.type);
      if (slot) update(slot, value, lang);
    }
    return draft;
  }
  function open(api) {
    const { dialog, design, selected, catalog, layerName, preview, commit } = api;
    const D = window.AlertDesign;
    const t = (key) => api.t("alertDesign.author." + key);
    const lang = window.I18n.current();
    const base = structuredClone(design);
    if (base.author) normalize(base, base.author);
    const fields = base.author?.fields || [];
    const edits = /* @__PURE__ */ new Map();
    const allocated = /* @__PURE__ */ new Set(), taken = new Set(base.layers.map((l) => l.uid));
    for (const c of base.cues) taken.add(c.source);
    let serial = 1, chosen = 0, nextType = "text", finished = false;
    function el(parent, tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      parent.append(node);
      return node;
    }
    function button(parent, key, handler, primary = false) {
      const b = el(parent, "button", "btn btn-sm " + (primary ? "btn-primary" : "btn-ghost"), t(key));
      b.type = "button";
      b.id = "ad-author-" + key;
      b.onclick = handler;
      return b;
    }
    function select(parent, key, options, value, changed) {
      const menu = el(parent, "select", "input");
      menu.setAttribute("aria-label", key);
      for (const [id, label] of options) menu.add(new Option(label, id));
      menu.value = value;
      menu.onchange = () => changed(menu.value);
      return menu;
    }
    function input(parent, type, title, value, fn) {
      const n = el(parent, "input", "input");
      n.type = type;
      n.setAttribute("aria-label", title);
      n.value = value;
      n.oninput = () => fn(type === "number" ? n.valueAsNumber : n.value);
      return n;
    }
    const modal = el(dialog, "dialog", "ad-confirm ad-author");
    modal.id = "ad-author-panel";
    modal.setAttribute("aria-label", t("title"));
    const header = el(modal, "header", "ad-row");
    const quickTab = button(header, "quick", () => render(true));
    const editTab = button(header, "publish", () => render(false));
    const body = el(modal, "div", "ad-author-body");
    const warning = el(modal, "div", "ad-error");
    warning.setAttribute("role", "alert");
    const footer = el(modal, "footer", "ad-row");
    button(footer, "cancel", () => modal.close());
    const done = button(footer, "done", () => {
      const draft = updatePreview();
      if (!draft) return;
      try {
        const linked = new Set(fields.flatMap((f) => f.targets.map((target) => target.uid)));
        for (const l of draft.layers) if (allocated.has(l.uid) && !linked.has(l.uid)) delete l.uid;
        commit(draft);
        finished = true;
        modal.close();
      } catch (_) {
        warning.textContent = t("invalid");
      }
    }, true);
    function valid() {
      return fields.every((f) => f.label.trim() && f.targets.length);
    }
    function updatePreview() {
      warning.textContent = "";
      if (!valid()) {
        warning.textContent = t("required");
        return;
      }
      try {
        if (fields.length) base.author = { fields };
        else delete base.author;
        const draft = apply(base, edits, lang);
        preview(draft);
        return draft;
      } catch (_) {
        warning.textContent = t("invalid");
      }
    }
    function slotName(s) {
      if (s.prop === "asset") return t("image");
      if (s.prop === "glowColor") return api.t("alertDesign.tool.edge");
      if (s.key.startsWith("surface.")) return api.t("alertDesign.surface.title") + " · " + api.t("alertDesign.surface." + s.prop);
      if (s.key === "count") return api.t("alertDesign.tool.count");
      if (s.key === "groupScale") return api.t("alertDesign.studio.scale");
      if (s.key.startsWith("particles.")) return api.t("alertDesign.edit." + (s.prop === "life" ? "lifetime" : s.prop));
      if (s.key.startsWith("warp.")) return api.t("alertDesign.dynamics.warp") + " · " + api.t("alertDesign.dynamics." + s.prop);
      if (s.type === "duration" || s.type === "sound") return t(s.type);
      if (s.key === "heading" || s.key === "mascot" || s.key === "portrait") return t(s.key);
      if (s.layer?.brush && s.key.startsWith("brush.params.")) {
        const v = window.AlertBrushControls.label(s.layer.brush.kind, s.prop);
        if (!v.startsWith("alertDesign.")) return v;
      }
      for (const name of [s.prop, "alertDesign.tool." + s.prop]) {
        const v = api.t(name);
        if (!v.startsWith("alertDesign.")) return v;
      }
      return t(s.type);
    }
    function targets(f, parent) {
      const occupied = new Set(fields.filter((other) => other !== f).flatMap((other) => other.targets.map(keyOf)));
      const choices = [];
      function collect(layer, i) {
        const name = layer ? layerName(i) : t("global");
        for (const slot of properties(base, layer)) {
          if (!sameType(f.type, slot)) continue;
          if (!layer && !base.base.visible && !["duration", "volume", "sound"].includes(slot.key)) continue;
          const uid = layer ? layer.uid : 0;
          if (uid != null && occupied.has(keyOf({ uid, key: slot.key }))) continue;
          const linked = f.targets.find((v) => v.uid === uid && v.key === slot.key);
          choices.push({ name, label: slotName(slot), i, slot, linked });
        }
      }
      if (Number.isInteger(selected) && base.layers[selected]) collect(base.layers[selected], selected);
      collect(null, -1);
      base.layers.forEach((l, i) => {
        if (i !== selected) collect(l, i);
      });
      choices.sort((a, b) => !!b.linked - !!a.linked);
      const count = el(parent, "div", "ad-author-count");
      const search = input(parent, "search", t("filter"), "", () => show());
      search.placeholder = t("filter");
      search.id = "ad-author-search";
      search.hidden = choices.length < 6;
      const box = el(parent, "div", "ad-author-targets");
      function compatible() {
        if (f.type !== "number") return;
        let range;
        for (const c of choices) if (c.linked) range = intersection(range, c.slot.range);
        for (const c of choices) if (c.input && !c.linked) {
          const [min, max] = intersection(range, c.slot.range);
          c.input.disabled = min > max;
        }
      }
      function refresh() {
        compatible();
        count.textContent = t("targets") + " · " + f.targets.length;
        done.disabled = !valid();
        warning.textContent = "";
      }
      function show() {
        box.replaceChildren();
        const query = search.value.trim().toLowerCase();
        const matches = choices.filter((c) => (c.name + " " + c.label).toLowerCase().includes(query));
        if (!matches.length) el(box, "p", "ad-note", t("none"));
        let pos = 0;
        function more() {
          for (const c of matches.slice(pos, pos + 80)) {
            const line = el(box, "label", "ad-author-target");
            const n = el(line, "input");
            c.input = n;
            n.type = "checkbox";
            n.checked = !!c.linked;
            n.dataset.key = c.slot.key;
            n.dataset.layer = c.i;
            const heading = (c.i >= 0 ? c.i + 1 + " · " : "") + c.name;
            el(line, "span", "", heading).title = heading;
            el(line, "small", "", c.label);
            n.onchange = () => {
              if (n.checked) {
                const l = c.slot.layer;
                if (l && !l.uid) {
                  while (taken.has(serial)) serial++;
                  l.uid = serial;
                  taken.add(serial);
                  allocated.add(serial);
                }
                c.linked = { uid: l?.uid || 0, key: c.slot.key };
                f.targets.push(c.linked);
              } else {
                f.targets.splice(f.targets.indexOf(c.linked), 1);
                c.linked = null;
              }
              refresh();
              if (edits.has(f)) updatePreview();
            };
          }
          pos += 80;
          compatible();
          if (pos < matches.length) {
            const b = el(box, "button", "btn btn-sm btn-ghost", api.t("alertDesign.brush.core.more"));
            b.type = "button";
            b.onclick = () => {
              b.remove();
              more();
            };
          }
        }
        more();
      }
      show();
      refresh();
    }
    function configure() {
      const line = el(body, "div", "ad-row");
      select(line, t("type"), kinds.map((k) => [k, t(k)]), nextType, (v) => {
        nextType = v;
      }).id = "ad-author-type";
      button(line, "newField", () => {
        const n = fields.filter((f2) => f2.type === nextType).length;
        fields.push({ type: nextType, label: t(nextType) + (n ? " " + (n + 1) : ""), targets: [] });
        chosen = fields.length - 1;
        render(false);
      }).disabled = fields.length >= maxFields;
      const f = fields[chosen];
      if (!f) {
        el(body, "p", "ad-note", t("empty"));
        return;
      }
      const pick = el(body, "div", "ad-row");
      const menu = select(pick, t("select"), fields.map((v, i) => [i, v.label]), chosen, (v) => {
        chosen = +v;
        render(false);
      });
      menu.id = "ad-author-select";
      button(pick, "remove", () => {
        fields.splice(chosen, 1);
        edits.delete(f);
        chosen = Math.max(0, chosen - 1);
        render(false);
        updatePreview();
      });
      const tag = el(body, "label", "ad-field");
      el(tag, "span", "", t("label") + " · " + t(f.type));
      const label = input(tag, "text", t("label"), f.label, (v) => {
        f.label = v;
        menu.options[chosen].textContent = v;
        done.disabled = !valid();
      });
      label.maxLength = 48;
      label.id = "ad-author-label";
      targets(f, body);
    }
    function quick() {
      const find = index(base);
      if (!fields.length) el(body, "p", "ad-note", t("emptyQuick"));
      for (const [i, f] of fields.entries()) {
        const slots = f.targets.map((target) => find(target, f.type)).filter(Boolean);
        if (!slots.length) continue;
        const values = slots.map((slot) => current(slot, lang));
        const v = edits.has(f) ? edits.get(f) : values[0];
        const row = el(body, "div", "ad-field ad-author-value");
        const label = el(row, "label", "", f.label);
        const set = (value) => {
          edits.set(f, value);
          updatePreview();
        };
        let control;
        if (["image", "character", "font", "sound"].includes(f.type)) {
          const type = f.type === "character" ? "image" : f.type;
          const options = [["", t("current")]];
          if (type === "font") options.push(...D.fonts.map((k) => [k, k]));
          if (type === "sound") {
            options.push(["mute", t("mute")], ["original", t("original")]);
            for (const clip of new Map(D.events.flatMap((e) => D.choices(e, catalog)).map((v2) => [v2.tier + ":" + v2.index, v2])).values()) {
              const id = clip.tier + ":" + clip.index;
              const key = (clip.tier.startsWith("d") ? "donation.v." : "alertShow.v.") + clip.tier + "." + clip.index;
              const title = api.t(key);
              options.push([id, id + " · " + (title === key ? clip.name : title)]);
            }
          }
          for (const file of api.media()) if (file.kind === (type === "sound" ? "audio" : type)) {
            options.push([file.asset, file.asset.slice(0, 9) + "…" + file.asset.slice(64)]);
          }
          const line = el(row, "div", "ad-row");
          const thumbnail = type === "image" ? el(line, "img") : null;
          const showImage = (asset) => {
            if (!thumbnail) return;
            thumbnail.alt = "";
            thumbnail.hidden = !media.image.test(asset);
            if (!thumbnail.hidden) thumbnail.src = window.AlertDemoMedia ? window.AlertDemoMedia(asset) : new URL("alert-show/media/" + asset, document.baseURI).href;
          };
          showImage(v);
          control = select(line, f.label, options, v, (value) => {
            if (value) set(value);
            else {
              edits.delete(f);
              updatePreview();
            }
            showImage(value || values[0]);
          });
          if (control.selectedIndex < 0) control.selectedIndex = 0;
          const upload = el(line, "button", "btn btn-sm btn-ghost", t("upload"));
          upload.type = "button";
          upload.onclick = () => api.upload({
            image: "image/png,image/jpeg,image/webp,image/gif",
            font: ".woff2,.ttf",
            sound: ".mp3,.ogg,.wav"
          }[type], (file) => {
            if (!modal.open) return;
            const top = body.scrollTop;
            set(file.asset);
            render(true);
            body.scrollTop = top;
          });
        } else if (f.type === "text") {
          control = input(row, "text", f.label, v, set);
          control.maxLength = Math.min(...slots.map((slot) => slot.limit));
        } else if (f.type === "color") {
          control = input(row, "color", f.label, v, set);
        } else {
          const pair = el(row, "div", "ad-row ad-author-number");
          const slider = input(pair, "range", f.label, v, (value) => {
            control.value = value;
            set(+value);
          });
          control = input(pair, "number", f.label, v, (value) => {
            slider.value = value;
            set(value);
          });
          [control.min, control.max, control.step] = slots.reduce((a, s) => intersection(a, s.range), null);
          Object.assign(slider, { min: control.min, max: control.max, step: control.step === "any" ? 0.01 : 1, value: v });
          if (f.type === "duration") el(row, "small", "ad-note", t("durationHint"));
        }
        control.id = "ad-author-value-" + i;
        label.htmlFor = control.id;
        if (new Set(values).size > 1 && !edits.has(f)) el(row, "small", "ad-note", t("mixed"));
      }
    }
    function render(asQuick) {
      if (asQuick && !valid()) {
        warning.textContent = t("required");
        return;
      }
      body.replaceChildren();
      body.scrollTop = 0;
      warning.textContent = "";
      quickTab.setAttribute("aria-pressed", asQuick);
      editTab.setAttribute("aria-pressed", !asQuick);
      done.disabled = !valid();
      if (asQuick) quick();
      else configure();
    }
    modal.oncancel = (e) => e.stopPropagation();
    modal.onclose = () => {
      if (!finished) preview(null);
      modal.remove();
    };
    render(fields.length > 0);
    modal.showModal();
  }
  return { normalize, properties, apply, open };
});
