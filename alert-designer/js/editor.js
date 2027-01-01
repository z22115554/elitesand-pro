// js/alert-convert.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./alert-design"));
  else window.AlertConvert = factory(window.AlertDesign);
})(function(D) {
  "use strict";
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const E = D.Events, fields = E.variables;
  const fieldKey = E.variableKey;
  function used(design) {
    const found = /* @__PURE__ */ new Set();
    const original = design.visualEvent || design.event;
    if (design.base?.visible !== false || design.layers.some((l) => l.brush?.kind === "motif")) {
      for (const k of D.eventFields[original]) found.add(k);
    }
    const visit = (v) => {
      if (typeof v === "string") {
        for (const m of v.matchAll(/\{([a-zA-Z]+)\}/g)) if (fields.includes(m[1])) found.add(m[1]);
      } else if (v && typeof v === "object") {
        if (v.brush?.params) for (const k of ["variable", "targetKey"]) found.add(v.brush.params[k]);
        for (const rule of v.gate?.rules || []) found.add(rule.field);
        if (Array.isArray(v.drivers)) for (const d of v.drivers) found.add(d.source);
        for (const a of Object.values(v)) visit(a);
      }
    };
    const { eventCopy, eventMap, ...source } = design;
    visit(source);
    if (design.code?.js || design.code?.draw || design.code?.html) {
      const source2 = [design.code.js, design.code.draw, design.code.html].join("\n");
      for (const k of fields) if (new RegExp("\\b" + k + "\\b").test(source2)) found.add(k);
    }
    for (const key of Object.keys(eventMap || {})) found.add(key);
    return fields.filter((k) => found.has(k));
  }
  function choices(design, target) {
    const available = D.eventFields[target];
    return used(design).filter((k) => !available.includes(k));
  }
  function suggest(key, target) {
    if (E.text.includes(key) && key !== "amount") return { value: "" };
    const field = D.metric[target];
    return field ? { field } : { value: "1" };
  }
  function convert(design, event, overrides = {}, catalog) {
    if (!D.events.includes(event)) throw TypeError("INVALID_DESIGN");
    design = D.normalize(design, catalog);
    const visualEvent = design.visualEvent || design.event;
    const eventMap = {};
    for (const k of event === visualEvent ? [] : choices(design, event)) {
      const prior = design.eventMap?.[k];
      const available = prior && (own(prior, "value") || prior.field === "name" || D.eventFields[event].includes(prior.field));
      eventMap[k] = own(overrides, k) ? overrides[k] : available && design.event === event ? prior : suggest(k, event);
    }
    for (const k of Object.keys(overrides)) {
      if (!fields.includes(k) || D.eventFields[event].includes(k)) throw TypeError("INVALID_DESIGN");
      eventMap[k] = overrides[k];
    }
    const out = { ...design, event, visualEvent, eventMap };
    if (event === visualEvent) delete out.eventCopy;
    return D.normalize(out, catalog);
  }
  function layered(event, v, kit, catalog) {
    if (!kit || kit.sound !== v.tier + ":" + v.index) throw TypeError("INVALID_DESIGN");
    const layers = kit.slots.map((slot) => ({
      type: "effect",
      effect: "paint",
      brush: { kind: "motif", params: { pattern: kit.id, slot } }
    }));
    return D.normalize({
      version: 1,
      event,
      tier: v.tier,
      variant: v.index,
      duration: v.dur,
      base: { visible: false },
      sound: { enabled: true, source: kit.sound },
      layers
    }, catalog);
  }
  function captions(d) {
    const entries = /* @__PURE__ */ new Map();
    function visit(v, lang = "", role = "") {
      if (!v || typeof v !== "object") return;
      const kind = v.brush?.kind || v.effect || role;
      for (const [key, value] of Object.entries(v)) {
        if (typeof value === "string" && value.trim() && ["text", "prefix", "suffix", "caption"].includes(key)) {
          if (!entries.has(value)) entries.set(value, []);
          entries.get(value).push({ v, key, lang, kind });
        } else if (key === "translations") {
          for (const [locale, strings] of Object.entries(value)) visit(strings, locale, kind);
        } else if (!["code", "draw", "author", "eventCopy", "eventMap", "points", "tracks"].includes(key)) visit(value, lang, kind);
      }
    }
    visit(d);
    if (d.title) entries.set(d.title, [...entries.get(d.title) || [], { v: d, key: "title" }]);
    return entries;
  }
  const terms = {
    raid: /raid(?:ers?|ing)?|揪團|揪团|突[襲袭]|空降|レイド|레이드|[夥伙]伴|帶著|带着/i,
    follow: /follow(?:ers?|ing|ed)?|seguidor(?:es|as|a)?|seguir|sigue|追[隨随]|[關关]注|フォロー|팔로우/i,
    gift: /gift(?:ed|s|ing)?|regal(?:os?|ad[oa]s?|ar|ó)|[贈赠][訂订]|[送份].*[訂订][閱阅]|サブ(?:スク)?ギフ(?:ト)?|구독선물/i,
    donation: /donat(?:ion|ed?)|donaci(?:ón|ones)|donativ[oa]s?|donar|aportaci(?:ón|ones)|tips?|斗[內内]|[贊赞]助|打[賞赏]|投げ銭|후원/i,
    sub: /subs?(?:cri(?:bed?|ption|ber))?|suscrip(?:ci(?:ón|ones)|tor(?:es|as|a)?)|suscrib(?:ió|ir)|[訂订][閱阅]|サブスク|구독/i,
    resub: /resub(?:scribe)?|renov(?:aci(?:ón|ones)|ó|ar)|resuscripci(?:ón|ones)|[續续][訂订]|継続|재구독/i
  };
  const tags = { ...Object.fromEntries(E.events.map((id) => [id, id.toUpperCase()])), sub: "SUB", resub: "RESUB", gift: "GIFT", follow: "FOLLOW", raid: "RAID", donation: "TIP" };
  function wording(value, from, to, title, tag) {
    if (from === to) return value;
    const compact = value.replace(/\s/g, "");
    if (!terms[from]?.test(compact)) return value;
    if (/\{name\}/.test(value)) return "{name}";
    if (/[★•·|]/.test(value)) return tags[to] + " ★ " + title + " ★ ";
    if (/^[A-Z ]+$/.test(value)) return tags[to];
    if (/\{[a-z]+\}/.test(value)) return value;
    return tag ? tags[to] : title;
  }
  function editableText(d) {
    const sections = [];
    for (const [value, refs] of captions(d)) {
      const groups = /* @__PURE__ */ new Map();
      for (const ref of refs) {
        const key = ref.lang || "";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(ref);
      }
      for (const [lang, matches] of groups) sections.push({ lang, value, matches });
    }
    return sections;
  }
  function open({ dialog, design, catalog, name, t, button, text, input, options, eventLabels, commit }) {
    const key = (s) => "alertDesign.convert." + s;
    const T = (s) => t(key(s));
    const label = (event) => t(eventLabels[event]);
    const visual = design.visualEvent || design.event;
    const modal = text(dialog, "dialog", "", "ad-confirm ad-convert");
    modal.oncancel = (e) => e.stopPropagation();
    modal.onclose = () => modal.remove();
    text(modal, "h3", T("open") + " · " + label(design.event));
    text(modal, "p", T("hint"));
    function row(parent, caption) {
      const block = text(parent, "label", "", "ad-row");
      text(block, "span", caption);
      return block;
    }
    const menu = text(row(modal, T("target")), "select", "", "input");
    menu.id = "ad-convert-event";
    const events = D.events.filter((e) => e !== design.event || design.visualEvent);
    options(menu, events.map((e) => [e, label(e)]), events.find((e) => e !== design.event));
    const scroll = text(modal, "div", "", "ad-scroll");
    const fieldsArea = text(scroll, "div");
    const review = text(scroll, "details");
    const draft = D.normalize(design, catalog);
    const groups = editableText(draft);
    const suggestRow = text(scroll, "label", "", "ad-switch");
    scroll.insertBefore(suggestRow, review);
    const adapt = input(suggestRow, "checkbox", "", T("adapt"));
    adapt.id = "ad-convert-adapt";
    const adaptLabel = text(suggestRow, "span", T("adapt"));
    review.hidden = !groups.length;
    text(review, "summary", T("review") + " · " + groups.length);
    const find = text(review, "div", "", "ad-row ad-find");
    const query = input(find, "text", "", T("find")), replacement = input(find, "text", "", T("replace"));
    query.placeholder = T("find");
    replacement.placeholder = T("replace");
    query.maxLength = replacement.maxLength = 160;
    const edits = [];
    button(find, key("all"), () => {
      if (query.value) for (const edit of edits) {
        const { box } = edit;
        if (!box.value.includes(query.value)) continue;
        box.value = box.value.split(query.value).join(replacement.value);
        edit.manual = true;
      }
    });
    for (const edit of groups) {
      const { value, lang } = edit;
      const box = text(row(review, lang ? lang + " · " + value : value), "textarea", null, "input");
      box.rows = value.includes("\n") ? 2 : 1;
      box.value = value;
      box.oninput = () => {
        edit.manual = box.value !== value;
      };
      edits.push(Object.assign(edit, { box }));
    }
    function suggestWords() {
      const locale = window.I18n.current();
      const dict = window.I18n.catalogs || window.AlertDemoCatalogs;
      const to = menu.value, from = design.event;
      const titleKey = to === "follow" ? "alertShow.followTitle" : eventLabels[to];
      let n = 0;
      for (const { lang, value, box, matches, manual } of edits) {
        const title = dict?.[lang || locale]?.[titleKey.includes(".") ? titleKey : "alertDesign." + titleKey] || t(titleKey);
        const next = wording(value, from, to, title, matches.every((m) => ["seal", "badge"].includes(m.kind)));
        if (next !== value) n++;
        if (!manual) box.value = adapt.checked ? next : value;
        box.parentNode.classList.toggle("ad-adapted", box.value !== value);
      }
      suggestRow.hidden = !n;
      adaptLabel.textContent = T("adapt") + " · " + n;
    }
    adapt.onchange = () => {
      suggestWords();
      if (adapt.checked) review.open = true;
    };
    if (draft.code?.js || draft.code?.draw || draft.code?.html) text(scroll, "p", T("code"));
    const message = text(scroll, "p", "", "ad-error");
    message.setAttribute("role", "alert");
    const foot = text(modal, "div", "", "ad-row");
    button(foot, "common.close", () => modal.close());
    const submit = button(foot, key("apply"), apply, true);
    submit.id = "ad-convert-apply";
    let bindings, copy, automatic;
    function refresh() {
      const event = menu.value;
      fieldsArea.replaceChildren();
      suggestWords();
      message.textContent = "";
      bindings = {};
      copy = {};
      automatic = null;
      const maps = convert(design, event, {}, catalog).eventMap || {};
      if (Object.keys(maps).length) text(fieldsArea, "p", T("mapping"));
      for (const [id, map] of Object.entries(maps)) {
        const line = text(fieldsArea, "div", "", "ad-row");
        const title = t(fieldKey(id, visual));
        text(line, "span", title);
        const pick = text(line, "select", "", "input");
        pick.setAttribute("aria-label", title);
        pick.id = "ad-convert-" + id;
        const numeric = !E.text.includes(id);
        const sources = numeric ? D.eventFields[event].filter((k) => E.numeric.includes(k) || k === "amount") : ["name", ...D.eventFields[event]];
        options(pick, [...sources.map((f) => [f, t(fieldKey(f, event))]), ["fixed", T("fixed")]], map.field || "fixed");
        const box = input(line, numeric ? "number" : "text", map.value ?? (id === "message" ? "" : "1"), T("fixed") + " · " + title);
        box.classList.add("ad-constant");
        box.id = pick.id + "-value";
        if (numeric) {
          box.min = 0;
          box.max = 1e12;
          box.step = 1;
          box.required = true;
        } else box.maxLength = 160;
        pick.onchange = () => {
          box.disabled = box.hidden = pick.value !== "fixed";
        };
        pick.onchange();
        bindings[id] = { pick, box };
      }
      if (event !== visual && (design.base.visible || design.layers.some((l) => l.brush?.kind === "motif"))) {
        const line = text(fieldsArea, "label", "", "ad-switch");
        automatic = input(line, "checkbox", "", T("copy"));
        automatic.checked = design.event !== event || !!design.eventCopy;
        text(line, "span", T("copy"));
        const editor = text(fieldsArea, "details");
        text(editor, "summary", T("edit"));
        automatic.onchange = () => {
          editor.hidden = !automatic.checked;
        };
        automatic.onchange();
        const title = event === "follow" ? t("alertShow.followTitle") : label(event);
        const note = D.metric[event] ? "{" + D.metric[event] + "}" : "+1";
        const defaults = event === design.event && design.eventCopy || { title, byline: "{name}", detail: note, ticker: title + " · {name}", badge: note };
        const labels = { title: "titleBox", byline: "caption", detail: "piece.amount", ticker: "piece.ticker", badge: "piece.badge" };
        if (["raid", "gift"].includes(visual)) labels.unit = "convert.unit";
        for (const [id, s] of Object.entries(labels)) {
          const title2 = t(s.includes(".") ? "alertDesign." + s : s);
          const box = input(row(editor, title2), "text", defaults[id] ?? (E.native.includes(event) ? T("unit." + event) : ""), title2);
          box.id = "ad-convert-copy-" + id;
          box.maxLength = id === "unit" ? 80 : 160;
          copy[id] = box;
        }
      }
    }
    function apply() {
      const overrides = {};
      for (const [k, { pick, box }] of Object.entries(bindings)) {
        if (!box.disabled && !box.reportValidity()) return;
        overrides[k] = pick.value === "fixed" ? { value: box.value } : { field: pick.value };
      }
      try {
        for (const { box, matches } of edits) for (const { v, key: key2 } of matches) v[key2] = box.value;
        const next = convert(draft, menu.value, overrides, catalog);
        delete next.eventCopy;
        if (automatic?.checked) next.eventCopy = Object.fromEntries(Object.entries(copy).map(([k, v]) => [k, v.value]));
        const suffix = " · " + label(menu.value);
        const end = " · " + label(design.event);
        const base = design.visualEvent && name.endsWith(end) ? name.slice(0, -end.length) : name;
        const prefix = label(design.event) + " · ";
        const nextName = base.startsWith(prefix) ? label(menu.value) + " · " + base.slice(prefix.length) : base.slice(0, 80 - suffix.length) + suffix;
        commit({ name: nextName.slice(0, 80), design: D.normalize(next, catalog) });
        modal.close();
      } catch {
        message.textContent = t("fileError");
      }
    }
    menu.onchange = refresh;
    refresh();
    modal.showModal();
  }
  return { used, choices, suggest, convert, layered, captions, wording, open };
});

;
// js/alert-routing.js
(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create(require("./alert-events"), require("./alert-convert"));
  else window.AlertRouting = create(window.AlertEvents, window.AlertConvert);
})(function(E, Convert) {
  "use strict";
  const notices = E.inputs.filter((id) => !E.native.includes(id));
  const types = [...notices, ...E.activities];
  const phases = ["begin", "progress", "level", "ending", "lock", "end"];
  const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
  const fail = () => {
    throw Object.assign(new TypeError("INVALID_ROUTING"), { code: "INVALID_ROUTING", status: 400 });
  };
  const field = (v, limit, initial = "") => {
    if (v == null) return initial;
    if (typeof v !== "string" || v.trim().length > limit) fail();
    return E.clean(v, limit);
  };
  const num = (v, lo, hi, initial) => {
    if (v == null) return initial;
    if (!Number.isFinite(v) || v < lo || v > hi) fail();
    return v;
  };
  const flag = (v, d = false) => {
    if (v !== void 0 && typeof v !== "boolean") fail();
    return v ?? d;
  };
  const axes = {
    x: [960, 0, 1920],
    y: [540, 0, 1080],
    scale: [100, 1, 400],
    opacity: [100, 0, 100],
    z: [0, -100, 100]
  };
  function placement(v = {}) {
    if (!isObject(v)) fail();
    const value = {};
    for (const [key, [initial, min, max]] of Object.entries(axes)) {
      value[key] = Math.round(num(v[key], min, max, initial));
    }
    if (v.during !== void 0) value.during = Math.round(num(v.during, 0, 100, 100));
    return value;
  }
  function nextPlacement(occupied, secondary = false) {
    const scale = secondary ? 68 : 88;
    const anchors = secondary ? [[1580, 510], [340, 510], [960, 510], [1580, 230], [340, 230], [960, 230], [1580, 850], [340, 850], [960, 850]] : [[490, 870], [1430, 870], [490, 210], [1430, 210], [490, 540], [1430, 540], [960, 540], [960, 210], [960, 870]];
    const isPlaced = occupied.filter((p) => p && p.opacity !== 0);
    const distance = ([x, y]) => Math.min(...isPlaced.map((p) => {
      const ratio = Math.max(0.25, (scale + p.scale) / 160);
      return Math.hypot((p.x - x) / (secondary ? 510 : 758), (p.y - y) / (secondary ? 440 : 260)) / ratio;
    }));
    const best = anchors.find((point) => distance(point) >= 1) || anchors.reduce((a, b) => distance(a) >= distance(b) ? a : b);
    return placement({ x: best[0], y: best[1], scale, during: 0 });
  }
  function arrange(places, style) {
    if (!places.length || !["row", "column", "grid", "ring"].includes(style)) fail();
    const count = places.length, ring = style === "ring";
    const cols = style === "column" ? 1 : style === "row" ? count : Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    return places.map((original, i) => {
      const angle = i * 2 * Math.PI / count;
      const n = Math.min(cols, count - Math.floor(i / cols) * cols);
      const x = ring ? 960 + 660 * Math.cos(angle) : 960 + (i % cols - (n - 1) / 2) * 1920 / cols;
      const y = ring ? 540 + 355 * Math.sin(angle) : (Math.floor(i / cols) + 0.5) * 1080 / rows;
      const fit = ring ? Math.min(0.32, 1.66 / count) : 1 / Math.max(cols, rows);
      return placement({ ...original, x, y, scale: Math.min(original.scale, Math.floor(fit * 100)) });
    });
  }
  function channel(type, raw = {}) {
    if (!types.includes(type) || !isObject(raw)) fail();
    const enabled = flag(raw.enabled);
    const spec = {
      enabled,
      designId: field(raw.designId, 128),
      key: field(raw.key, 120),
      showNames: flag(raw.showNames, notices.includes(type)),
      showMessage: flag(raw.showMessage),
      cooldownSec: num(raw.cooldownSec, 0, 86400, ["firstChat", "chat"].includes(type) ? 15 : 0)
    };
    if (E.activities.includes(type)) {
      spec.placement = placement(raw.placement);
      spec.cues = {};
      for (const phase of phases) spec.cues[phase] = field(raw.cues?.[phase], 128);
    } else {
      spec.min = num(raw.min, 0, 1e12, 0);
      const routes = raw.routes ?? [];
      if (!Array.isArray(routes) || routes.length > 32) fail();
      const seen = /* @__PURE__ */ new Set();
      spec.routes = routes.map((r) => {
        const key = field(r?.key, 120), designId = field(r?.designId, 128);
        const token = key.toLowerCase();
        if (!key || seen.has(token)) fail();
        seen.add(token);
        return { key, designId };
      });
      if (enabled && type === "chat" && !spec.key && !spec.routes.length) fail();
    }
    return spec;
  }
  function shortcuts(raw = []) {
    if (!Array.isArray(raw) || raw.length > 24) fail();
    const slots = /* @__PURE__ */ new Set();
    return raw.map((r) => {
      const slot = num(r?.slot, 0, 9, 0);
      if (!Number.isInteger(slot) || slot && slots.has(slot)) fail();
      if (slot) slots.add(slot);
      const key = field(r?.key, 120), title = field(r?.title, 80);
      if (!key || !title) fail();
      return { key, title, slot, count: num(r.count, 0, 9999999, 1), name: field(r.name, 60), message: field(r.message, 140) };
    });
  }
  function settings(raw = {}) {
    if (!isObject(raw) || raw.version != null && raw.version !== 1 || raw.channels !== void 0 && !isObject(raw.channels)) fail();
    return {
      version: 1,
      separate: flag(raw.separate),
      channels: Object.fromEntries(types.map((type) => [type, channel(type, raw.channels?.[type])])),
      shortcuts: shortcuts(raw.shortcuts)
    };
  }
  function goalSettings(goal) {
    if (!goal) return null;
    const {
      id,
      title,
      unit,
      target,
      base,
      enabled,
      showNames,
      visible,
      designId,
      celebrationId,
      creditsId,
      creditsSize,
      inputs,
      placement: placement2,
      displays,
      milestones
    } = goal;
    return {
      id,
      title,
      unit,
      target,
      base,
      enabled,
      showNames,
      visible,
      designId,
      celebrationId,
      creditsId,
      creditsSize,
      inputs,
      placement: placement2,
      displays,
      milestones
    };
  }
  function example(examples, type) {
    const keys = [type];
    if (type === "prediction") keys.push("poll");
    if (type === "twitchGoal") keys.push("goal");
    if (notices.includes(type) && E.metrics[type]) keys.push(E.metrics[type] === "amount" ? "superchat" : "bits");
    keys.push("custom");
    for (const key of keys) {
      const found = examples.find((item) => (item.event || item.design?.event) === key);
      if (found) return found;
    }
    return null;
  }
  function refs(spec) {
    return [spec.designId, ...Object.values(spec.cues || {}), ...(spec.routes || []).map((r) => r.designId)].filter(Boolean);
  }
  function matches(type, key, event) {
    if (!key) return true;
    if (type === "chat") return String(event.message || "").toLowerCase().includes(key.toLowerCase());
    return key === event.key || type === "reward" && key === event.title;
  }
  function route(spec, event) {
    if (!spec?.enabled) return null;
    const type = event.type, metric = E.metrics[type];
    const value = type === "superchat" ? event.amountTwd : event[metric] ?? event.amount ?? event.count;
    if (spec.min > 0 && !(value >= spec.min)) return null;
    const match = spec.routes?.find((r) => matches(type, r.key, event));
    if (!match && (!matches(type, spec.key, event) || type === "chat" && !spec.key)) return null;
    return { designId: match?.designId || spec.designId, key: match?.key || spec.key };
  }
  function convert(source, event, title, catalog) {
    if (!source || source.event === event) return source;
    const d = Convert.convert(source, event, {}, catalog);
    if (d.base.visible || d.layers.some((l) => l.brush?.kind === "motif")) {
      const value = E.metrics[event] ? "{" + E.metrics[event] + "}" : "+1";
      d.eventCopy = { title, byline: "{name}", detail: value, ticker: title + " · {name}", badge: value, unit: "" };
    }
    return d;
  }
  function values(row, spec = {}) {
    const data = E.live(row);
    if (!spec.showNames) {
      for (const record of [...data.leaders, ...data.entries]) {
        record.name = "";
        record.anonymous = true;
      }
    }
    return data;
  }
  return { notices, types, phases, axes, placement, nextPlacement, arrange, channel, settings, shortcuts, goalSettings, example, refs, matches, route, convert, values };
});

;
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
// js/alert-rules.js
(function(factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./alert-design"));
  else window.AlertRules = factory(window.AlertDesign);
})(function(D) {
  "use strict";
  const MAX_RULES = 24;
  const metrics = { ...D.Events.metrics, donation: "amountTwd", superchat: "amountTwd" };
  const decimal = (event) => ["donation", "superchat", "goal", "milestone", "twitchGoal"].includes(event);
  const check = (ok) => {
    if (!ok) throw Error("INVALID_RULE");
  };
  const identity = (value) => String(value || "").trim().normalize("NFKC").replace(/^@/, "").toLowerCase();
  function day(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }
  function calendar(s) {
    if (s == null || s === "") return "";
    check(typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && s.slice(0, 4) >= "0001");
    const d = /* @__PURE__ */ new Date(s + "T00:00:00Z");
    check(Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s);
    return s;
  }
  function number(v, max, integer = true) {
    if (v == null || v === "") return null;
    check(Number.isFinite(v) && v >= 0 && v <= max && (!integer || Number.isInteger(v)));
    return v;
  }
  function normalize(input, items) {
    check(Array.isArray(input) && input.length <= MAX_RULES * D.events.length);
    const ids = new Map(items.map((i) => [i.id, i.design.event]));
    const seen = /* @__PURE__ */ new Set(), counts = /* @__PURE__ */ new Map();
    return input.map((r) => {
      check(r && typeof r === "object" && D.events.includes(r.event));
      const { event, id } = r;
      check(typeof id === "string" && /^[a-z0-9_-]{1,64}$/i.test(id) && !seen.has(id));
      seen.add(id);
      counts.set(event, (counts.get(event) || 0) + 1);
      check(counts.get(event) <= MAX_RULES);
      check(Array.isArray(r.targets) && r.targets.length > 0 && r.targets.length <= 64 && new Set(r.targets).size === r.targets.length && r.targets.every((t) => ids.get(t) === event));
      for (const field of ["enabled", "yearly", "anniversary"]) {
        check(r[field] === void 0 || typeof r[field] === "boolean");
      }
      const viewer = r.viewer ?? "";
      check(typeof viewer === "string" && viewer.length <= 60 && !/[\u0000-\u001f\u007f-\u009f]/.test(viewer));
      check(!viewer.trim() || identity(viewer));
      const start = calendar(r.start), end = calendar(r.end);
      check(r.yearly || !start || !end || start <= end);
      check(!r.anniversary || event === "resub");
      const maxValue = decimal(event) ? 1e12 : event === "resub" ? 1200 : 9999999;
      const min = number(r.min, maxValue, !decimal(event));
      const max = number(r.max, maxValue, !decimal(event));
      check(min == null && max == null || metrics[event]);
      check(min == null || max == null || min <= max);
      return {
        id,
        event,
        enabled: r.enabled !== false,
        targets: r.targets.slice(),
        min,
        max,
        viewer: viewer.trim(),
        start,
        end,
        yearly: !!r.yearly,
        anniversary: !!r.anniversary,
        cooldownSec: number(r.cooldownSec, 86400) || 0,
        mergeSec: number(r.mergeSec, 60) || 0
      };
    });
  }
  function replace(current, event, rules, items) {
    check(D.events.includes(event) && Array.isArray(rules) && rules.length <= MAX_RULES && rules.every((r) => r?.event === event));
    const others = current.filter((r) => r.event !== event);
    const next = normalize([...others, ...rules], items);
    return [...others, ...next.slice(others.length)];
  }
  function prune(rules, items) {
    const ids = new Map(items.map((i) => [i.id, i.design.event]));
    return rules.flatMap((r) => {
      const targets = r.targets.filter((id) => ids.get(id) === r.event);
      return targets.length === r.targets.length ? [r] : targets.length ? [{ ...r, targets }] : [];
    });
  }
  function matches(r, sample, date = day(/* @__PURE__ */ new Date())) {
    if (!r.enabled || r.event !== sample.event) return false;
    if (r.viewer && (sample.anonymous || identity(sample.name) !== identity(r.viewer))) return false;
    const n = sample[metrics[r.event]];
    if ((r.min != null || r.max != null) && !Number.isFinite(n)) return false;
    if (r.min != null && n < r.min || r.max != null && n > r.max) return false;
    if (r.anniversary && !(sample.months > 0 && sample.months % 12 === 0)) return false;
    const key = (d) => r.yearly ? d.slice(5) : d;
    const a = key(r.start), b = key(r.end), t = key(date);
    return a && b && a > b ? t >= a || t <= b : (!a || t >= a) && (!b || t <= b);
  }
  function choose(rule, previous, random = Math.random) {
    const ids = rule.targets.length === 1 ? rule.targets : rule.targets.filter((id) => id !== previous);
    return ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
  }
  function select(list, sample, { at, date = day(new Date(at)), previous, pending, random }) {
    for (const rule of list) {
      if (!matches(rule, sample, date)) continue;
      const open2 = rule.mergeSec && pending(rule);
      if (open2) return { rule, open: open2 };
      const last = previous(rule);
      if (last && at - last.at < rule.cooldownSec * 1e3) continue;
      return { rule, id: choose(rule, last?.id, random) };
    }
    return null;
  }
  function open({ dialog, data, design, request, work, status, update }) {
    const t = (key) => I18n.t(key.includes(".") ? key : "alertDesign.rules." + key);
    const event = design.event, metric = metrics[event];
    const labels = D.Events.labels;
    const metricKey = metric === "amountTwd" ? event === "superchat" ? "paymentTwd" : metric : metric && D.Events.variableKey(metric, event);
    const label = metricKey ? t(metricKey) : "";
    const templates = data.items.filter((item) => item.design.event === event);
    const rows = (data.rules || []).filter((r) => r.event === event).map((r) => ({ ...r, targets: r.targets.slice() }));
    const name = (id) => templates.find((item) => item.id === id)?.name || "";
    const test = { name: "Mika", date: day(/* @__PURE__ */ new Date()), value: event === "resub" ? 12 : 1 };
    const history = /* @__PURE__ */ new Map();
    let selected = 0, saving = false;
    function node(parent, tag, cls, text) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      parent.appendChild(el);
      return el;
    }
    function button(parent, key, action, primary) {
      const b = node(parent, "button", "btn btn-sm " + (primary ? "btn-primary" : "btn-ghost"), t(key));
      b.type = "button";
      b.dataset.ruleAction = key;
      b.onclick = action;
      return b;
    }
    const modal = node(dialog, "dialog", "ad-confirm ad-rule-modal");
    const header = node(modal, "div", "adr-head");
    const title = node(header, "h3", "", t("title") + " · " + t(labels[event]));
    title.id = "ad-rules-title";
    modal.setAttribute("aria-labelledby", title.id);
    const add = button(header, "add", () => {
      const id = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("-");
      const target = data.active[event] || templates[0].id;
      clearTest();
      rows.push({ id, event, targets: [target], enabled: true, cooldownSec: 0, mergeSec: 0 });
      selected = rows.length - 1;
      render();
    });
    const layout = node(modal, "div", "adr-layout");
    const side = node(layout, "div", "adr-side");
    node(side, "small", "", t("priority"));
    const list = node(side, "div", "adr-list");
    const body = node(layout, "div", "adr-fields");
    const trial = node(modal, "div", "adr-try");
    const footer = node(modal, "div", "adr-head");
    const result = node(footer, "output");
    result.setAttribute("aria-live", "polite");
    button(footer, "common.cancel", () => modal.close());
    const save = button(footer, "alertDesign.save", () => {
      const clean = validate();
      if (!clean) return;
      work(async () => {
        modal.inert = saving = true;
        try {
          const next = await request("/rules", "POST", { event, rules: clean });
          update(next);
          status(t("saved"));
          modal.close();
        } catch (e) {
          notify(t(e.message === "INVALID_RULE" ? "invalid" : "alertDesign.error"), true);
          status(result.textContent, true);
        } finally {
          modal.inert = saving = false;
        }
      });
    }, true);
    function notify(text, error = false) {
      result.textContent = text;
      result.classList.toggle("ad-error", error);
    }
    function clearTest() {
      history.clear();
      reset.hidden = true;
      notify("");
    }
    function field(parent, obj, key, label2, type, opts = {}) {
      const wrap = node(parent, "label", type === "checkbox" ? "adr-check" : "adr-field");
      if (type !== "checkbox") node(wrap, "span", "", label2);
      const input = node(wrap, "input", type === "checkbox" ? "" : "input");
      input.type = type;
      input.dataset.ruleField = key;
      if (type === "checkbox") {
        input.checked = !!obj[key];
        node(wrap, "span", "", label2);
      } else {
        input.value = obj[key] ?? "";
        input.placeholder = t("any");
        if (type === "number") {
          input.min = "0";
          input.step = opts.step || "1";
        }
        if (type === "text") input.maxLength = 60;
      }
      Object.assign(input, opts);
      input.oninput = () => {
        obj[key] = type === "checkbox" ? input.checked : type === "number" ? input.value === "" ? null : input.valueAsNumber : input.value;
        if (obj !== test) {
          clearTest();
          renderList(false);
        } else if (key === "date") clearTest();
        else notify("");
      };
      return input;
    }
    function validate() {
      const missing = rows.findIndex((r) => !r.targets.length);
      if (missing !== -1) {
        selected = missing;
        render();
        notify(t("choose"), true);
        return null;
      }
      if (![...body.querySelectorAll("input")].every((input) => input.reportValidity())) return null;
      try {
        return normalize(rows, templates);
      } catch (_) {
        selected = Math.max(0, rows.findIndex((r) => {
          try {
            normalize([r], templates);
            return false;
          } catch (_2) {
            return true;
          }
        }));
        render();
        notify(t("invalid"), true);
        return null;
      }
    }
    function renderList(scroll = true) {
      list.replaceChildren();
      rows.forEach((r, i) => {
        const text = [r.enabled ? "" : t("off"), r.targets.map(name).join(" / ") || t("choose")].filter(Boolean).join(" · ");
        const b = node(list, "button", "adr-rule", i + 1 + ". " + text);
        const conditions = [
          r.viewer,
          r.min != null || r.max != null ? [r.min ?? "0", r.max ?? "∞"].join(" – ") : "",
          r.anniversary ? t("anniversary") : "",
          [r.start, r.end].filter(Boolean).join(" – ")
        ].filter(Boolean).join(" · ");
        if (conditions) node(b, "small", "", conditions);
        b.type = "button";
        b.title = [text, conditions].filter(Boolean).join("\n");
        b.setAttribute("aria-pressed", String(selected === i));
        b.onclick = () => {
          selected = i;
          render();
        };
      });
      if (scroll) list.children[selected]?.scrollIntoView({ block: "nearest" });
    }
    function move(delta) {
      clearTest();
      const next = selected + delta;
      [rows[selected], rows[next]] = [rows[next], rows[selected]];
      selected = next;
      render();
    }
    function render() {
      notify("");
      renderList();
      body.replaceChildren();
      add.disabled = !templates.length || rows.length >= MAX_RULES;
      save.disabled = !templates.length;
      const row = rows[selected];
      if (!row) {
        node(body, "p", "adr-empty", t(templates.length ? "empty" : "needTemplate"));
        return;
      }
      const tools = node(body, "div", "adr-head");
      field(tools, row, "enabled", t("enabled"), "checkbox");
      button(tools, "up", () => move(-1)).disabled = selected === 0;
      button(tools, "down", () => move(1)).disabled = selected === rows.length - 1;
      button(tools, "common.delete", () => {
        clearTest();
        rows.splice(selected, 1);
        selected = Math.max(0, selected - 1);
        render();
      });
      node(body, "strong", "", t("target"));
      const pool = node(body, "div", "adr-targets");
      for (const item of templates) {
        const label2 = node(pool, "label", "adr-check");
        const toggle = node(label2, "input");
        toggle.type = "checkbox";
        toggle.checked = row.targets.includes(item.id);
        toggle.onchange = () => {
          row.targets = toggle.checked ? [...row.targets, item.id] : row.targets.filter((id) => id !== item.id);
          renderList(false);
          clearTest();
        };
        node(label2, "span", "", item.name);
      }
      if (templates.length > 1) node(body, "small", "", t("pool"));
      if (metric) {
        const range = node(body, "div", "adr-grid");
        const opts = decimal(event) ? { step: "any" } : {};
        field(range, row, "min", label + " · " + t("min"), "number", opts);
        field(range, row, "max", label + " · " + t("max"), "number", opts);
      }
      const viewer = node(body, "div", "adr-grid");
      field(viewer, row, "viewer", t("viewer"), "text");
      if (event === "resub") field(viewer, row, "anniversary", t("anniversary"), "checkbox");
      const dates = node(body, "div", "adr-dates");
      field(dates, row, "start", t("from"), "date");
      field(dates, row, "end", t("until"), "date");
      field(dates, row, "yearly", t("annual"), "checkbox");
      const timing = node(body, "div", "adr-grid");
      field(timing, row, "cooldownSec", t("cooldown"), "number", { max: 86400 });
      field(timing, row, "mergeSec", t("merge"), "number", { max: 60 });
      node(body, "small", "", t("hint"));
    }
    field(trial, test, "name", t("alertDesign.name"), "text");
    if (metric) field(trial, test, "value", label, "number", { step: decimal(event) ? "any" : "1", required: true });
    field(trial, test, "date", t("date"), "date", { required: true });
    const reset = button(trial, "reset", clearTest);
    reset.hidden = true;
    button(trial, "trial", () => {
      if (![...trial.querySelectorAll("input")].every((input) => input.reportValidity())) return;
      const clean = validate();
      if (!clean) return;
      const at = Date.now(), viewer = identity(test.name);
      const previous = (r) => history.get(r.id);
      const match = select(clean, { event, name: test.name, [metric]: test.value }, {
        previous,
        at,
        date: test.date,
        pending: (r) => {
          const item = previous(r);
          return item && item.viewer === viewer && at - item.at < r.mergeSec * 1e3 && item;
        }
      });
      if (!match) notify([t("miss"), name(data.active[event])].filter(Boolean).join(" · "));
      else {
        const { rule, id, open: open2 } = match;
        if (!open2) history.set(rule.id, { id, at, viewer });
        reset.hidden = false;
        selected = clean.indexOf(rule);
        render();
        notify(selected + 1 + ". " + name(open2 ? open2.id : id) + (open2 ? " · " + t("merged") : ""));
      }
    }).title = t("trialHint");
    modal.oncancel = (e) => {
      e.stopPropagation();
      if (saving) e.preventDefault();
    };
    modal.onclose = () => modal.remove();
    render();
    modal.showModal();
  }
  return { normalize, replace, prune, matches, choose, select, day, open };
});

;
// js/alert-bindings.js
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

;
// js/alert-edits.js
(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./alert-design"));
  else window.AlertEdits = factory(window.AlertDesign);
})(function(D) {
  "use strict";
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const round = (n) => Math.round(n * 1e3) / 1e3;
  const unique = (list, max = 99999) => {
    const used = new Set(list);
    let id = 0;
    return () => {
      do {
        id++;
      } while (used.has(id));
      if (id > max) throw Error("LIMIT_EXCEEDED");
      return id;
    };
  };
  function collect(design, keys) {
    const index = new Set(keys), parents = /* @__PURE__ */ new Map();
    for (const [i, l] of design.layers.entries()) if (l.group) parents.set(l.group, i);
    const roots = [], descendants = [];
    for (const [i, l] of design.layers.entries()) {
      let p = l;
      while (p?.inside && !index.has(parents.get(p.inside))) p = design.layers[parents.get(p.inside)];
      if (p?.inside) descendants.push(i);
      else if (index.has(i)) roots.push(i);
    }
    return { roots, all: roots.concat(descendants).sort((a, b) => a - b) };
  }
  function copy(design, keys, detach) {
    const { all } = collect(design, keys);
    const layers = all.map((i) => design.layers[i]);
    const groups = new Set(layers.map((l) => l.group)), refs = new Set(layers.map((l) => l.component));
    const sources = new Set(layers.map((l) => l.uid).filter(Boolean));
    const tracks = new Set(layers.map((l) => l.link?.track).filter(Boolean));
    const clips = {};
    for (const l of layers) for (const d of l.drivers || []) if (d.source === "audio")
      clips[d.index] = d.index ? design.audio?.[d.index - 1] : design.sound;
    return structuredClone({
      dials: design.dials,
      clips,
      original: design.tier + ":" + design.variant,
      layers: layers.map((l) => {
        if (!l.inside || groups.has(l.inside)) return l;
        const root = structuredClone(l);
        if (detach) detach(root, null, true);
        root.inside = 0;
        return root;
      }),
      components: (design.components || []).filter((c) => refs.has(c.id)),
      cues: design.cues.filter((c) => c.trigger === "time" ? tracks.has(c.track) : sources.has(c.source))
    });
  }
  function paste(design, payload, catalog, offset = 0) {
    const { layers, components, cues } = structuredClone(payload);
    if (design.layers.length + layers.length > D.maxLayers) throw Error("LIMIT_EXCEEDED");
    const dials = structuredClone(design.dials || []), audio = [design.sound, ...design.audio || []];
    const reserved = new Set(design.layers.flatMap((l) => (l.drivers || []).filter((d) => d.source === "dial").map((d) => d.index)));
    dials.forEach((d, i) => {
      if (d.name || d.value !== 50) reserved.add(i);
    });
    const slots = /* @__PURE__ */ new Map();
    for (const l of layers) for (const d of l.drivers || []) {
      const key = d.source + ":" + d.index;
      if (slots.has(key)) {
        d.index = slots.get(key);
        continue;
      }
      if (d.source === "dial") {
        const knob = payload.dials?.[d.index] || { name: "", value: 50 };
        const same = (i2) => dials[i2]?.name === knob.name && dials[i2]?.value === knob.value;
        let i = d.index;
        if (reserved.has(i) && !same(i)) {
          i = dials.findIndex((_, n) => same(n) && knob.name);
          if (i < 0) {
            i = 0;
            while (reserved.has(i)) i++;
          }
        }
        if (i >= 8) throw Error("LIMIT_EXCEEDED");
        while (dials.length <= i) dials.push({ name: "", value: 50 });
        dials[i] = { ...knob };
        reserved.add(i);
        slots.set(key, i);
        d.index = i;
      } else if (d.source === "audio") {
        const clip = structuredClone(payload.clips?.[d.index]);
        if (!clip) throw Error("MISSING_CLIP");
        if (!clip.asset && !clip.source && payload.original !== design.tier + ":" + design.variant) clip.source = payload.original;
        const same = (s) => s && JSON.stringify(clip) === JSON.stringify(s);
        let i = same(audio[d.index]) ? d.index : audio.findIndex(same);
        if (i < 0) {
          if (audio.length >= D.limits.audio) throw Error("LIMIT_EXCEEDED");
          i = audio.push(clip) - 1;
        }
        slots.set(key, i);
        d.index = i;
      }
    }
    const groupId = unique(design.layers.map((l) => l.group), D.maxLayers);
    const uid = unique(design.layers.map((l) => l.uid)), componentId = unique((design.components || []).map((c) => c.id));
    const groups = /* @__PURE__ */ new Map(), uids = /* @__PURE__ */ new Map(), refs = /* @__PURE__ */ new Map(), library = [...design.components || []];
    for (const c of components) {
      const same = library.find((x) => x.id === c.id && JSON.stringify(x) === JSON.stringify(c));
      if (same) refs.set(c.id, same.id);
      else {
        const id = componentId();
        refs.set(c.id, id);
        c.id = id;
        library.push(c);
      }
    }
    for (const l of layers) {
      if (l.group) groups.set(l.group, groupId());
      if (l.uid) uids.set(l.uid, uid());
    }
    for (const l of layers) {
      if (l.uid) l.uid = uids.get(l.uid);
      if (l.follow) {
        const source = uids.get(l.follow.source);
        if (source) l.follow.source = source;
        else delete l.follow;
      }
      if (l.group) l.group = groups.get(l.group);
      if (l.component) l.component = refs.get(l.component);
      if (l.inside) l.inside = groups.get(l.inside) || 0;
      if (!l.inside && offset) translate(l, l, offset, offset);
    }
    const events = [...design.cues];
    if (payload.includeAudio) for (const [index, item] of Object.entries(payload.clips)) {
      if (slots.has("audio:" + index)) continue;
      const clip = structuredClone(item);
      if (!clip.asset && !clip.source && payload.original !== design.tier + ":" + design.variant) clip.source = payload.original;
      if (audio.some((s) => JSON.stringify(s) === JSON.stringify(clip))) continue;
      if (audio.length >= D.limits.audio) throw Error("LIMIT_EXCEEDED");
      audio.push(clip);
    }
    for (const c of cues) {
      if (c.source) c.source = uids.get(c.source) || 0;
      if (!events.some((k) => JSON.stringify(k) === JSON.stringify(c))) events.push(c);
    }
    return D.normalize({
      ...design,
      layers: design.layers.concat(layers),
      components: library,
      cues: events,
      ...dials.length ? { dials } : {},
      ...audio.length > 1 ? { audio: audio.slice(1) } : {}
    }, catalog);
  }
  function removeClip(design, index) {
    if (!design.audio?.length || index < 0 || index > design.audio.length) return;
    if (index) design.audio.splice(index - 1, 1);
    else design.sound = design.audio.shift();
    for (const l of design.layers) if (l.drivers) {
      l.drivers = l.drivers.filter((d) => d.source !== "audio" || d.index !== index);
      for (const d of l.drivers) if (d.source === "audio" && d.index > index) d.index--;
      if (!l.drivers.length) delete l.drivers;
    }
  }
  function adjust(l, start, key, fn) {
    l[key] = fn(start[key]);
    if (start.tracks?.[key]) l.tracks[key] = start.tracks[key].map((k) => ({ ...k, value: fn(k.value) }));
  }
  function translate(l, start, dx, dy) {
    for (const [k, limit, d] of [["x", 1920, dx], ["y", 1080, dy]]) {
      if (!d && l === start) continue;
      const [lo, hi] = l.effect === "paint" ? [-8e3, 8e3] : l.inside ? [-limit, limit * 2] : [0, limit];
      adjust(l, start, k, (v) => round(clamp(v + d, lo, hi)));
    }
  }
  function scale(l, start, factor) {
    adjust(l, start, "groupScale", (v) => round(clamp((v ?? 100) * factor, 1, 400)));
  }
  function recolor(l, color) {
    const p = l.brush?.params;
    if (p && typeof p.color === "string") {
      p.color = color;
      if ("tint" in p) p.tint = true;
      if (l.tracks?.["brush.params.color"]) for (const k of l.tracks["brush.params.color"]) k.value = color;
    } else if (typeof l.color === "string") adjust(l, l, "color", () => color);
    else {
      l.tone = color;
      l.colorFx = "tint";
    }
  }
  function shift(layers, seconds, duration) {
    const lists = (l) => [l.frames, l.mask?.frames, ...Object.values(l.tracks || {})];
    let low = -duration, high = duration;
    for (const l of layers) {
      low = Math.max(low, -l.delay);
      high = Math.min(high, duration - (l.end > l.delay ? l.end : l.delay + 0.01));
      if (l.path) {
        low = Math.max(low, -l.path.start);
        high = Math.min(high, duration - l.path.start);
      }
      for (const keys of lists(l)) if (keys?.length) {
        low = Math.max(low, -keys[0].at);
        high = Math.min(high, duration - keys[keys.length - 1].at);
      }
    }
    const delta = clamp(seconds, low, Math.max(low, high));
    const move = (v) => round(v + delta);
    for (const l of layers) {
      if (l.end > l.delay) l.end = move(l.end);
      l.delay = move(l.delay);
      if (l.path) l.path.start = move(l.path.start);
      for (const keys of lists(l)) for (const k of keys || []) k.at = move(k.at);
      if (l.brush) l.brush.origin = clamp(move(l.brush.origin || 0), 0, duration);
    }
    return round(delta);
  }
  return { collect, copy, paste, removeClip, adjust, translate, scale, recolor, shift };
});

;
// js/alert-recovery.js
(function() {
  "use strict";
  const key = (k) => "alertDesign.work." + k;
  const tr = (k) => I18n.t(key(k));
  const maxRows = 36, maxBytes = 24 * 1024 * 1024;
  const database = "es-alert-recovery-v1:" + (window.AlertEditorHost?.standalone || /^\/(?:panel|alert-editor)(?:\.html)?$/.test(location.pathname) ? "/" : location.pathname.replace(/index\.html$/, ""));
  let pending, timer, idle, burst, latest, last = "", lastWrite = Promise.resolve();
  let connection, opening;
  async function db() {
    if (connection) return connection;
    if (!opening) opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(database, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("history", { keyPath: "id", autoIncrement: true });
      req.onsuccess = () => {
        const active = connection = req.result;
        const reset = () => {
          active.close();
          if (connection === active) connection = null;
        };
        active.onversionchange = active.onclose = reset;
        resolve(active);
      };
      req.onerror = () => reject(req.error);
    }).finally(() => {
      opening = null;
    });
    return opening;
  }
  async function run(mode, fn) {
    const active = connection || await db();
    return new Promise((resolve, reject) => {
      const tx = active.transaction("history", mode);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      fn(tx.objectStore("history"));
    });
  }
  function scan(store, items) {
    const seen = /* @__PURE__ */ new Set();
    let count = 0, bytes = 0;
    const req = store.openCursor(null, "prev");
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const row = cursor.value;
      const size = typeof row.data === "string" ? row.data.length * 2 : 0;
      if (!size || row.group && seen.has(row.group) || count >= maxRows || count && bytes + size > maxBytes) {
        cursor.delete();
      } else {
        if (row.group) seen.add(row.group);
        count++;
        bytes += size;
        items?.push(row);
      }
      cursor.continue();
    };
    return () => bytes;
  }
  async function list() {
    const items = [];
    await run("readwrite", (store) => scan(store, items));
    return items;
  }
  function write() {
    clearTimeout(timer);
    timer = null;
    const entry = pending;
    if (!entry) return lastWrite;
    pending = null;
    if (entry.data === last && !entry.saved && !entry.burst.id && !entry.resume) {
      latest = null;
      return lastWrite;
    }
    const row = { time: Date.now(), saved: entry.saved, data: entry.data, group: entry.burst.group };
    let nextId, bytes = 0, scanned;
    lastWrite = run("readwrite", (store) => {
      const add = store.add(row);
      add.onsuccess = () => {
        nextId = add.result;
        const previous = entry.burst.id;
        if (previous) store.delete(previous);
        if (previous && nextId === previous + 1) {
          bytes = entry.burst.bytes + (row.data.length - entry.burst.length) * 2;
          if (bytes <= maxBytes) return;
        }
        scanned = scan(store);
      };
    }).then(() => {
      Object.assign(entry.burst, { id: nextId, bytes: scanned ? scanned() : bytes, length: row.data.length });
      last = entry.data;
      if (latest === entry) {
        latest = null;
        if (entry.burst.backup) try {
          localStorage.removeItem(entry.burst.backup);
        } catch {
        }
      }
      entry.report?.(false);
    }, () => {
      if (latest === entry) pending = entry;
      entry.report?.(true);
    });
    return lastWrite;
  }
  function flush() {
    clearTimeout(idle);
    burst = null;
    return write();
  }
  function record(data, report, saved = false) {
    clearTimeout(idle);
    if (!connection && !opening) db().catch(() => {
    });
    if (saved) burst = null;
    burst ||= { group: Date.now() + "-" + Math.random() };
    latest = pending = { data, report, saved, burst };
    if (saved) return flush();
    idle = setTimeout(flush, 1050);
    if (data.length <= 32768) return write();
    if (!timer) timer = setTimeout(write, data.length > 256 * 1024 ? 700 : 120);
  }
  const handoff = database + ":pending:";
  async function start(report) {
    if (!connection && !opening) db().catch(() => {
    });
    let keys;
    try {
      keys = Object.keys(localStorage).filter((key2) => key2.startsWith(handoff)).sort();
    } catch {
      return;
    }
    for (const key2 of keys) {
      let row;
      try {
        row = JSON.parse(localStorage.getItem(key2));
      } catch {
        continue;
      }
      if (typeof row?.data !== "string" || !row.group || key2 !== handoff + row.group) continue;
      latest = pending = { data: row.data, saved: !!row.saved, burst: { group: row.group, backup: key2 }, resume: true, report };
      await flush();
    }
  }
  function leave() {
    if (latest) try {
      const { data, saved, burst: burst2 } = latest;
      const key2 = handoff + burst2.group;
      localStorage.setItem(key2, JSON.stringify({ group: burst2.group, data, saved }));
      burst2.backup = key2;
    } catch {
    }
    flush();
  }
  window.addEventListener("beforeunload", leave);
  window.addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  async function show({ dialog, text, button, t, status, restore, media }) {
    await flush();
    let rows;
    try {
      rows = await list();
    } catch {
      return status(tr("storageError"), true);
    }
    if (!dialog.open) return;
    const modal = text(dialog, "dialog", "", "ad-confirm ad-collection ad-history");
    const header = text(modal, "div", "", "ad-row");
    text(header, "h3", tr("history"));
    button(header, "common.close", () => modal.close());
    text(modal, "p", tr("restoreHint"), "ad-note");
    const body = text(modal, "div", "", "ad-version-list");
    if (!rows.length) text(body, "p", tr("noDrafts"), "ad-note");
    const fmt = new Intl.DateTimeFormat(I18n.current(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const assets = new Set(media.map((x) => x.asset));
    for (const item of rows) {
      let entry;
      try {
        entry = JSON.parse(item.data);
        if (typeof entry.name !== "string" || !entry.design?.layers) continue;
        const row = text(body, "div", "", "ad-row");
        const label = text(row, "div", "", "ad-version-name");
        text(label, "strong", entry.name || tr("draft"));
        text(label, "small", fmt.format(item.time) + " · " + (item.saved ? t("saved") : tr("draft")) + " · " + entry.design.layers.length + " " + t("layers"));
        const missing = window.AlertDesign.assets(entry.design).some((x) => !assets.has(x));
        const b = button(row, key(missing ? "missing" : "recover"), async () => {
          if (await restore(entry)) modal.close();
        });
        b.disabled = missing;
      } catch {
        continue;
      }
    }
    modal.oncancel = (e) => e.stopPropagation();
    modal.onclose = () => modal.remove();
    modal.showModal();
  }
  window.AlertRecovery = { show, record, flush, start };
})();

;
// js/alert-canvas.js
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

;
// js/alert-workspace.js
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

;
// js/alert-controls.js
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
    for (const name of ["particles", "letters", "field", "grade", "gradient", "warp", "surface"]) {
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
    if (p === "distance" || p === "groupScale") return captions.get(l)?.get(p) || I18n.t("alertDesign.signal." + p);
    if (p.startsWith("surface.")) {
      const key2 = "alertDesign.surface." + p.slice(8);
      return captions.get(l)?.get(p) || (I18n.t(key2) === key2 ? I18n.t("alertDesign." + p.slice(8)) : I18n.t(key2));
    }
    if (p.startsWith("warp.")) return ["warp", p.slice(5)].map((k2) => I18n.t("alertDesign.dynamics." + k2)).join(" · ");
    if (p.startsWith("brush.params.")) {
      const { kind, params } = l.brush;
      const { label } = window.AlertBrushControls;
      let field = p.slice(13);
      if (kind === "gauge" && ["horizontal", "vertical"].includes(params.shape)) {
        if (field === "areaWidth") field = "barLength";
        if (field === "areaHeight") field = "barThickness";
      }
      return label(kind) + " · " + label(kind, field);
    }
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
      curve(k, "curve", "curve", list, range);
    }
    if (list.length > 1) button(pane, "clearKeys", async () => {
      if (await api.ask("clearKeys")) commit([]);
    });
  }
  function animate(api) {
    const { l, pane, options, row, text, t, changed, selectTrack, num, button, heading, check, design, playhead, note } = api;
    const names = [...M.fields.keys()].filter((k) => M.get(l, k) != null || k === "anchorX" || k === "anchorY" || k === "groupScale" || k === "distance" && typeof api.selected === "number").filter((k) => k !== "surface.diameter" || l.surface?.shape === "circle" || l.tracks?.[k]).filter((k) => !l.effect || !["color", "color2", "size", "ink", "edge", "fillOpacity", "slant", "slantRight", "border", "grow", "count", "rate", "intensity", "glow", "glowColor"].includes(k) || l.tracks?.[k] || captions.get(l)?.has(k));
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
    editor(api, list, M.fields.get(name), M.get(l, name) ?? (name === "distance" ? 0 : name === "groupScale" ? 100 : 50), (next) => {
      if (next.length) {
        if (name === "distance") l.distance ??= 0;
        if (name === "groupScale") l.groupScale ??= 100;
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
      window.AlertEdits.removeClip(design, soundIndex);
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
    labelOf,
    setTrack: (name) => {
      path = name;
    },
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

;
// js/alert-brush-controls.js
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
  const live = `var rows = event.choices.slice(0, 5);
var total = 0;
for (var i = 0; i < event.choices.length; i++) {
  total += event.choices[i].value;
}
if (!rows.length) {
  rows = [{title: event.unit || event.name, value: event.current}];
  total = event.target;
}
var tint = params.tint || "#ffba41";
var x = 448, y = 528 - 45 * rows.length;
beginPath();
roundRect(x - 48, y - 106, 1120, 154 + 90 * rows.length, 36);
fill("#17171de8");
paint();
fill("#ffffff");
text(event.title || event.type, x, y - 48, 48, 828, "left");
fill(tint);
text(event.remaining ? event.remaining + " s" : event.winner, x + 1024, y - 48, 36, 180, "right");
for (var j = 0; j < rows.length; j++) {
  var row = rows[j], bar = total > 0 ? Math.min(1, row.value / total) : 0;
  fill(row.won ? tint : "#ffffff");
  text(row.title, x, y + 36, 34, 262, "left");
  text(row.value, x + 1024, y + 36, 34, 146, "right");
  fill("#393944");
  fillRect(x + 285, y + 22, 570, 28);
  fill(tint);
  fillRect(x + 285, y + 22, 570 * bar, 28);
  if (bar > 0) {
    fill("#ffffff");
    circle(x + 285 + 570 * bar, y + 36, 6 + 2 * Math.sin(t * 4));
  }
  y += 90;
}`;
  function inspector(api) {
    const { pane, design, text, t, heading, input, options, button, stringField, changed, status, ask, layerName } = api;
    const tr = (name2) => t(key(name2));
    const code = design.code;
    heading(key("title"));
    const bar = text(pane, "div", "", "ad-row");
    const samples = text(bar, "select", "", "input");
    samples.id = "ad-draw-example";
    samples.setAttribute("aria-label", tr("sample"));
    options(samples, [["badge", tr("badge")], ["comet", tr("comet")], ["live", tr("liveSample")]], example);
    samples.onchange = () => {
      example = samples.value;
    };
    button(bar, key("apply"), async () => {
      const values = example === "badge" ? { speed: 60, tint: "#ffba41", icon: "ship", unit: tr("unit") } : example === "live" ? { tint: "#ffba41" } : { speed: 2.5, tint: "#5bd9ff", radius: 460, shake: false };
      const params = { ...code.params, ...values };
      if (Object.keys(params).length > 64) return status(tr("full"), true);
      if ((code.draw?.trim() || Object.keys(values).some((k) => Object.hasOwn(code.params || {}, k))) && !await ask(key("replace"))) return;
      Object.assign(code, { enabled: true, draw: { badge, comet, live }[example], params });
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
      pane.querySelector("#ad-draw-param-value-" + id)?.focus();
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
      field.id = "ad-draw-param-value-" + id;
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
    group("liveData", [
      "event.bits · event.points · event.title · event.key · event.source · event.unit",
      "event.current · event.target · event.progress · event.total · event.delta · event.milestone",
      "event.level · event.remaining · event.phase · event.winner · event.clockOrigin",
      "event.entries[i] → {name, anonymous, value, at, type} × 100",
      "event.choices[i] → {title, value, won} × 25",
      "event.leaders[i] → {name, anonymous, value} × 10",
      "if (event.choices.length) text(event.choices[0].title, 960, 540);"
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
// js/alert-activities.js
(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create(require("./alert-events"));
  else window.AlertActivities = create(window.AlertEvents);
})(function(E) {
  "use strict";
  const phases = ["begin", "progress", "lock", "end"];
  const warning = 1e4, grace = 1e4, thanks = 8e3;
  const maxRows = 32, maxRetired = 256;
  const stamp = (n, fallback = 0) => Number.isFinite(n) && n >= 0 ? Math.floor(E.number(n, 1e14)) : fallback;
  const { isVote, totalOf } = E;
  const clone = (rows) => rows.map((r) => ({ ...r }));
  const active = (row) => row.phase === "begin" || row.phase === "progress";
  function project(row, clock) {
    const { expiresAt, startedAt, current, target } = row;
    const left = active(row) && expiresAt ? Math.max(0, expiresAt - clock) : 0;
    let progress = row.progress;
    if (target > 0) progress = current / target * 100;
    else if (isVote(row.type) && expiresAt > startedAt) progress = 100 * (1 - left / (expiresAt - startedAt));
    return {
      ...row,
      progress: Math.round(E.number(progress, 100) * 100) / 100,
      remaining: Math.ceil(left / 1e3),
      clockOrigin: clock,
      choices: clone(row.choices),
      leaders: clone(row.leaders)
    };
  }
  function winners(row) {
    if (!isVote(row.type) || row.phase !== "end") return;
    if (["canceled", "terminated", "archived", "invalid"].includes(row.key)) {
      row.winner = "";
      for (const c of row.choices) c.won = false;
      return;
    }
    if (!row.choices.some((c) => c.won)) {
      if (row.winner) {
        for (const c of row.choices) c.won = row.winner === c.title;
      } else if (row.type === "poll") {
        const top = Math.max(0, ...row.choices.map((c) => c.value));
        for (const c of row.choices) c.won = top > 0 && c.value === top;
      }
    }
    if (!row.winner) row.winner = E.clean(row.choices.filter((c) => c.won).map((c) => c.title).join(" / "), 160);
  }
  function read(input, old, at, id) {
    const { type, phase } = input;
    const combined = { ...old, ...input };
    if (old && phase === "end") {
      if (!input.choices?.length) combined.choices = old.choices;
      if (!input.leaders?.length) combined.leaders = old.leaders;
    }
    const live = E.live(combined);
    const voting = isVote(type);
    const total = voting && live.choices.length ? totalOf(live.choices) : live.total;
    const current = voting ? total : live.current;
    const metric = type === "hype" && input.total != null ? "total" : "current";
    const delta = !old || input.recovery === true ? 0 : (metric === "total" ? total : current) - old[metric];
    const row = {
      type,
      activityId: id,
      source: live.source || "twitch",
      key: live.key,
      phase,
      at,
      startedAt: stamp(input.startedAt, old?.startedAt ?? at),
      expiresAt: stamp(input.expiresAt, old?.expiresAt),
      endedAt: phase === "end" ? old?.phase === "end" ? old.endedAt : stamp(input.endedAt, at) : 0,
      current,
      target: live.target,
      progress: live.progress,
      total,
      delta,
      level: live.level,
      title: live.title,
      unit: live.unit,
      winner: live.winner,
      choices: live.choices,
      leaders: live.leaders,
      recovery: input.recovery === true
    };
    winners(row);
    return row;
  }
  function signature(row) {
    const { at, recovery, delta, ...visible } = row;
    return JSON.stringify(visible);
  }
  function create({ now = Date.now } = {}) {
    const states = /* @__PURE__ */ new Map(), retired = /* @__PURE__ */ new Set();
    const clock = () => stamp(now());
    function visible(entry, t) {
      const value = project(entry.row, t);
      if (active(value)) {
        if (entry.levelUntil > t) value.visualPhase = "level";
        else if (value.expiresAt && value.expiresAt - t <= warning) value.visualPhase = "ending";
      }
      return value;
    }
    const result = (entry, t, cues = [], changed = true) => ({
      changed,
      row: entry ? visible(entry, t) : null,
      cues
    });
    function retire(key) {
      states.delete(key);
      retired.add(key);
      if (retired.size > maxRetired) retired.delete(retired.values().next().value);
    }
    function admit(row) {
      if (row.type !== "twitchGoal") {
        for (const [key, other] of states) {
          if (other.row.type !== row.type) continue;
          if (row.startedAt < other.row.startedAt || row.at < other.at) return false;
          retire(key);
        }
      }
      if (states.size >= maxRows) {
        const all = [...states];
        const victim = all.find(([, entry]) => entry.row.phase === "end") || all.find(([, entry]) => entry.row.type === "twitchGoal");
        retire((victim || all[0])[0]);
      }
      return true;
    }
    function ending(entry, t, cues, silent) {
      const { row } = entry;
      const left = row.expiresAt - t;
      if (!entry.warned && active(row) && left > 0 && left <= warning) {
        entry.warned = true;
        if (!silent) cues.push("ending");
      }
    }
    function ingest(input) {
      const t = clock();
      const id = E.clean(input?.activityId, 128);
      if (!id || !E.activities.includes(input.type) || !phases.includes(input.phase) || input.phase === "lock" && !isVote(input.type)) return result(null, t, [], false);
      const key = input.type + ":" + id;
      const old = states.get(key);
      const row = old?.row;
      const at = stamp(input.at, t);
      const eventId = E.clean(input.eventId, 200);
      const skip = () => result(old, t, [], false);
      if (retired.has(key) || !old && input.phase === "end" && input.recovery === true) return skip();
      if (old) {
        if (eventId && old.seen.has(eventId) || at < old.at || phases.indexOf(input.phase) < phases.indexOf(row.phase) || input.phase === "begin") return skip();
      }
      const next = read(input, row, at, id);
      const expired = active(next) && next.expiresAt > 0 && t >= next.expiresAt;
      if (expired && next.type === "prediction") next.phase = "lock";
      if (!old && expired && next.type !== "prediction" && t >= next.expiresAt + grace) return skip();
      if (!old && !admit(next)) return skip();
      const entry = old || { seen: /* @__PURE__ */ new Set(), warned: false };
      if (eventId) {
        entry.seen.add(eventId);
        if (entry.seen.size > 64) entry.seen.delete(entry.seen.values().next().value);
      }
      entry.at = at;
      const sig = signature(next);
      if (old && old.signature === sig) {
        if (next.recovery) ending(entry, t, [], true);
        return skip();
      }
      entry.row = next;
      entry.signature = sig;
      if (next.phase === "end" && row?.phase !== "end") entry.removeAt = t + thanks;
      if (next.phase === "lock" && next.type === "poll") entry.removeAt = Math.max(t, next.expiresAt) + grace;
      states.set(key, entry);
      const cues = [];
      const silent = next.recovery || expired && next.phase !== "lock";
      if (!silent) {
        if (next.phase === "progress") {
          const previousLevel = row?.level ?? E.number(input.previousLevel);
          const levelUp = next.type === "hype" && previousLevel > 0 && next.level > previousLevel;
          if (levelUp) entry.levelUntil = t + 2500;
          cues.push(levelUp ? "level" : "progress");
        } else if (next.phase !== row?.phase) cues.push(next.phase);
      }
      ending(entry, t, cues, silent);
      return result(entry, t, cues);
    }
    function tick() {
      const t = clock(), results = [];
      for (const [key, entry] of states) {
        const row = entry.row, expiry = row.expiresAt;
        if (entry.removeAt) {
          if (t < entry.removeAt) continue;
        } else if (row.type === "prediction" && expiry && t >= expiry) {
          if (row.phase === "lock") continue;
          entry.row = { ...row, phase: "lock", at: t, delta: 0, recovery: false };
          entry.signature = signature(entry.row);
          results.push(result(entry, t, ["lock"]));
          continue;
        } else if (!expiry || t < expiry + grace) {
          const cues = [];
          const levelEnded = entry.levelUntil && t >= entry.levelUntil;
          if (levelEnded) delete entry.levelUntil;
          ending(entry, t, cues, false);
          if (cues.length || levelEnded && active(row)) {
            entry.row = { ...row, at: t, delta: 0, recovery: false };
            results.push(result(entry, t, cues));
          }
          continue;
        }
        retire(key);
        results.push({ ...result(entry, t), removed: true });
      }
      return results;
    }
    function snapshot() {
      const t = clock();
      return [...states.values()].map((entry) => visible(entry, t));
    }
    function clear(type) {
      if (type === void 0) {
        states.clear();
        retired.clear();
      } else if (E.activities.includes(type)) {
        for (const [key, entry] of states) if (entry.row.type === type) states.delete(key);
        for (const key of retired) if (key.startsWith(type + ":")) retired.delete(key);
      }
    }
    return { ingest, snapshot, tick, clear };
  }
  function sample(type, phase = "progress", options = {}) {
    if (!options || typeof options !== "object") options = {};
    const index = ["begin", "progress", "level", "ending", "lock", "end"].indexOf(phase);
    if (!E.activities.includes(type) || index < 0 || phase === "lock" && !isVote(type) || phase === "level" && type !== "hype") return null;
    const at = stamp(options.at, stamp(typeof options.now === "function" ? options.now() : options.now, Date.now()));
    const id = E.clean(options.activityId, 128) || "sample-" + type;
    const current = [100, 650, 120, 890, 980, 1e3][index];
    const target = 1e3;
    const voting = isVote(type);
    const choices = E.sample().choices.map((c, i) => ({
      title: c.title,
      value: index === 0 ? 0 : c.value * index,
      won: phase === "end" && i === 0
    }));
    const titles = { hype: "Hype Train", twitchGoal: "1,000", poll: "Luna / Mika / Aki", prediction: "Luna / Mika / Aki" };
    const voteStatus = phase === "end" ? type === "poll" ? "completed" : "resolved" : phase === "lock" ? "locked" : "active";
    const keys = { hype: "regular", twitchGoal: "follow", poll: voteStatus, prediction: voteStatus };
    const ends = phase === "end" || phase === "lock";
    const seconds = [120, 80, 60, 9, 0, 0][index];
    const sample2 = {
      type,
      activityId: id,
      source: "sample",
      at,
      phase: ["level", "ending"].includes(phase) ? "progress" : phase,
      key: keys[type],
      title: titles[type],
      startedAt: Math.max(0, at - (120 - seconds) * 1e3),
      expiresAt: type === "twitchGoal" && phase !== "ending" && !ends ? 0 : at + seconds * 1e3,
      level: type === "hype" ? index < 2 ? 1 : 2 : 0,
      current: voting ? totalOf(choices) : current,
      target: voting ? 0 : target,
      total: voting ? totalOf(choices) : current + (type === "hype" && index >= 2 ? target : 0),
      choices: voting ? choices : [],
      leaders: type === "hype" ? E.sample().leaders : [],
      winner: voting && phase === "end" ? choices[0].title : ""
    };
    const clean = E.live({ ...sample2, ...options });
    for (const k of ["title", "key", "source", "unit", "current", "target", "total", "level", "choices", "leaders", "winner"]) sample2[k] = clean[k];
    sample2.startedAt = stamp(options.startedAt, sample2.startedAt);
    sample2.expiresAt = stamp(options.expiresAt, sample2.expiresAt);
    sample2.eventId = E.clean(options.eventId, 200) || [id, phase, at, sample2.current, sample2.level].join(":");
    if (phase === "level") sample2.previousLevel = Math.max(0, sample2.level - 1);
    if (options.recovery === true) sample2.recovery = true;
    return sample2;
  }
  return { create, sample };
});

;
// js/alert-conditions.js
(function() {
  "use strict";
  const E = window.AlertEvents;
  const label = (id) => "alertDesign.gate." + id;
  function select(api, host, key, list, value, change, translate = (k) => api.t(label(k))) {
    const field = api.text(host, "select", "", "input");
    field.setAttribute("aria-label", api.t(label(key)));
    api.options(field, list.map((id) => [id, translate(id)]), value);
    field.onchange = () => change(field.value);
    return field;
  }
  function controls(api) {
    const { pane, design, l, t, text, input, button, changed, scrub } = api;
    const panel = text(pane, "details", "", "ad-depth-panel ad-conditions");
    text(panel, "summary", t(label("title")));
    const body = text(panel, "div");
    const main = ["name", ...E.fields[design.event], ...Object.keys(design.eventMap || {}), "event", "source"];
    const fields = [.../* @__PURE__ */ new Set([...main, ...E.gateFields])];
    const initial = (field) => E.numeric.includes(field) ? { field, op: "gte", value: 1 } : { field, op: "filled", value: "" };
    function render() {
      body.replaceChildren();
      const { gate } = l;
      const commit = () => {
        changed();
        render();
      };
      if (gate) {
        if (gate.rules.length > 1) select(api, body, "mode", ["all", "any"], gate.mode, (next) => {
          gate.mode = next;
          changed();
        });
        gate.rules.forEach((rule, index) => {
          const pair = text(body, "div", "", "ad-condition");
          select(api, pair, "field", fields, rule.field, (field) => {
            gate.rules[index] = initial(field);
            commit();
          }, (id) => t(E.variableKey(id, design)));
          select(api, pair, "operator", E.operators(rule.field), rule.op, (op) => {
            rule.op = op;
            if (op === "range") rule.max = rule.max ?? 100;
            commit();
          });
          const del = button(pair, label("remove"), () => {
            gate.rules.splice(index, 1);
            if (!gate.rules.length) delete l.gate;
            commit();
          });
          del.title = t(label("remove"));
          if (["empty", "filled"].includes(rule.op)) return;
          const values = text(body, "div", "", "ad-condition-values");
          for (const key of rule.op === "range" ? ["value", "max"] : ["value"]) {
            const number = E.numeric.includes(rule.field);
            const edit = (next) => {
              rule[key] = next;
              changed();
            };
            if (rule.field === "phase") {
              const phases = ["begin", "progress", "level", "ending", "complete", "lock", "end", "milestone", "credits"];
              select(api, values, "value", ["", ...phases], rule.value, edit, (id) => id ? t("alertDesign.phase." + id) : "—");
            } else if (rule.field === "event") {
              select(api, values, "value", ["", ...E.events], rule.value, edit, (id) => id ? t(E.labels[id]) : "—");
            } else {
              const box = input(values, number ? "number" : "text", rule[key], t(label(key)));
              if (number) {
                box.step = "0.01";
                box.min = -1e12;
                box.max = 1e12;
                scrub(box);
              } else box.maxLength = 120;
              box.oninput = () => {
                if (!number || Number.isFinite(box.valueAsNumber)) edit(number ? box.valueAsNumber : box.value);
              };
            }
          }
        });
      }
      if ((gate?.rules.length || 0) < 12) button(body, label("add"), () => {
        l.gate ||= { mode: "all", rules: [] };
        l.gate.rules.push(initial(E.metrics[design.event] || "name"));
        commit();
      });
    }
    panel.open = !!l.gate;
    render();
  }
  function test(api, sample, redrawSample) {
    const { pane, t, design, text, button, changed, input, scrub } = api;
    const type = design.event;
    if (E.activities.includes(type) || type === "goal" || type === "milestone" || type === "credits") {
      const events = E.activities.includes(type);
      const strip = text(pane, "div", "", "ad-actions ad-live-phases");
      const phases = events ? window.AlertRouting.phases : type === "goal" ? ["progress", "complete"] : [type];
      for (const phase of phases) {
        const event = events && window.AlertActivities.sample(type, phase);
        if (events && !event) continue;
        button(strip, "alertDesign.phase." + phase, () => {
          if (event) {
            const row = window.AlertActivities.create({ now: () => event.at }).ingest(event).row;
            if (row) Object.assign(sample, E.live(row), { phase });
          } else {
            const current = phase === "milestone" ? sample.milestone : Math.round(sample.target * (phase === "complete" ? 1 : 0.65));
            Object.assign(sample, { current, progress: Math.round(current / Math.max(1, sample.target) * 100), phase });
          }
          api.redraw();
          redrawSample();
        });
      }
    }
    if (api.editing) return;
    const panel = text(pane, "details", "", "ad-depth-panel ad-live-loop");
    text(panel, "summary", t(label("live")));
    const body = text(panel, "div");
    function render() {
      body.replaceChildren();
      const config = design.livePlayback;
      const picker = select(api, body, "live", ["default", "loop", "pingpong", "hold"], config?.mode || "default", (mode) => {
        if (mode === "default") delete design.livePlayback;
        else design.livePlayback = { from: config?.from || 0, to: config?.to || design.duration, mode };
        changed();
        render();
      });
      picker.id = "ad-live-mode";
      if (!config) return;
      const range = text(body, "div", "", "ad-condition-values");
      for (const key of config.mode === "hold" ? ["to"] : ["from", "to"]) {
        const host = text(range, "label", t(label(key)));
        const box = input(host, "number", config[key], t(label(key)));
        box.id = "ad-live-" + key;
        box.min = key === "from" ? 0 : 0.01;
        box.max = design.duration;
        box.step = 0.01;
        box.oninput = () => {
          if (!Number.isFinite(box.valueAsNumber)) return;
          config[key] = Math.min(
            key === "from" ? config.to - 0.01 : design.duration,
            Math.max(key === "to" ? config.from + 0.01 : 0, box.valueAsNumber)
          );
          changed();
        };
        box.onchange = () => {
          box.value = config[key];
        };
        scrub(box);
      }
    }
    panel.open = !!design.livePlayback;
    render();
  }
  window.AlertConditions = { controls, test };
})();

;
// js/alert-publication.js
(function(create) {
  if (typeof module === "object" && module.exports) module.exports = create();
  else window.AlertPublication = create();
})(function() {
  "use strict";
  function linked(state, external = []) {
    return /* @__PURE__ */ new Set([...Object.values(state.active), ...state.rules.filter((r) => r.enabled).flatMap((r) => r.targets), ...external]);
  }
  function validate(state, raw, normalize, check) {
    if (!raw) return;
    check(Array.isArray(raw) && raw.length <= state.items.length);
    const ids = /* @__PURE__ */ new Set();
    state.published = raw.map((row) => {
      const item = state.items.find((i) => i.id === row.id);
      check(item && !ids.has(row.id) && item.design.event === row.design?.event);
      ids.add(row.id);
      return { id: row.id, design: normalize(row.design) };
    });
  }
  function update(state, item, body, isLinked, check) {
    const previous = state.items.find((i) => i.id === item.id);
    if (body.expectedRevision != null) check(body.expectedRevision === (previous?.revision || ""), "CONFLICT");
    const saved = state.published?.find((row) => row.id === item.id);
    const rest = (state.published || []).filter((row) => row.id !== item.id);
    if (body.isolate && previous && isLinked && body.apply !== true) {
      check(item.design.event === previous.design.event, "DESIGN_IN_USE");
      const design = saved?.design || previous.design;
      if (JSON.stringify(item.design) !== JSON.stringify(design)) rest.push({ id: item.id, design });
    }
    return rest;
  }
  function status(state, external = []) {
    const staged = (state.published || []).map((row) => row.id);
    const refs = [...linked(state, external)];
    return { ...staged.length ? { staged } : {}, ...refs.length ? { linked: refs } : {} };
  }
  return { validate, linked, update, status };
});

;
// js/alert-shortcuts.js
(function() {
  "use strict";
  const storageKey = "es-alert-studio-shortcuts-v1";
  const tr = (id) => I18n.t("alertDesign.studioWindow." + id);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const groups = {
    edits: [
      ["undo", "undo", "Mod+Z"],
      ["redo", "redo", "Mod+Shift+Z", "Mod+Y"],
      ["cut", "work.cut", "Mod+X"],
      ["copy", "work.copy", "Mod+C"],
      ["paste", "work.paste", "Mod+V"],
      ["clone", "work.clone", "Mod+D"],
      ["all", "work.all", "Mod+A"],
      ["remove", "work.remove", "Delete", "Backspace"],
      ["save", "save", "Mod+S"],
      ["saveAs", "saveAs", "Mod+Shift+S"],
      ["add", "studioWindow.add", "Mod+Alt+N"]
    ],
    timeline: [
      ["play", "studioWindow.togglePlay", "Space", "Numpad0"],
      ["workIn", "time.workIn", "B"],
      ["workOut", "time.workOut", "N"],
      ["marker", "time.marker", "M"],
      ["zoomIn", "time.zoomIn", "Equal"],
      ["zoomOut", "time.zoomOut", "Minus"],
      ["palette", "layersUI.palette", "Mod+K"],
      ["group", "layersUI.group", "Mod+G"],
      ["home", "studioWindow.start", "Home"],
      ["end", "studioWindow.finish", "End"],
      ["previous", "studioWindow.previous", "PageUp", "Mod+ArrowLeft", "Comma"],
      ["next", "studioWindow.next", "PageDown", "Mod+ArrowRight", "Period"],
      ["previousTen", "studioWindow.previousTen", "Shift+PageUp", "Mod+Shift+ArrowLeft"],
      ["nextTen", "studioWindow.nextTen", "Shift+PageDown", "Mod+Shift+ArrowRight"],
      ["prevKey", "studioWindow.prevKey", "J"],
      ["nextKey", "studioWindow.nextKey", "K"],
      ["in", "studioWindow.goIn", "I"],
      ["out", "studioWindow.goOut", "O"],
      ["moveIn", "studioWindow.moveIn", "BracketLeft"],
      ["moveOut", "studioWindow.moveOut", "BracketRight"],
      ["trimIn", "studioWindow.trimIn", "Alt+BracketLeft"],
      ["trimOut", "studioWindow.trimOut", "Alt+BracketRight"]
    ],
    canvas: [
      ["position", "studioWindow.location", "P"],
      ["rotation", "angle", "R"],
      ["opacity", "opacity", "T"],
      ...["Left", "Right", "Up", "Down"].flatMap((dir) => [
        ["move" + dir, "studioWindow.nudge", "Arrow" + dir],
        ["move" + dir + "Ten", "studioWindow.nudgeTen", "Shift+Arrow" + dir]
      ]),
      ["focus", "studioWindow.focus", "F"],
      ["clean", "studioWindow.clean", "H"],
      ["shortcuts", "studioWindow.shortcuts", "Shift+Slash"]
    ]
  };
  const commands = Object.values(groups).flat();
  const defaults = Object.fromEntries(commands.map(([id, , ...keys]) => [id, keys]));
  const names = {
    Mod: mac ? "⌘" : "Ctrl",
    Alt: mac ? "Option" : "Alt",
    PageUp: "PgUp",
    PageDown: "PgDn",
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    Comma: ",",
    Period: ".",
    Slash: "/",
    BracketLeft: "[",
    BracketRight: "]",
    Minus: "-",
    Equal: "=",
    Backslash: "\\",
    Backquote: "`",
    Quote: "'",
    Semicolon: ";"
  };
  function display(binding) {
    return binding.split("+").map((k) => names[k] || k.replace(/^Numpad/, "Num ").replace(/^Digit/, "")).join("+");
  }
  function label(id) {
    const [, name, primary] = commands.find((row) => row[0] === id);
    return I18n.t("alertDesign." + name) + (name.includes(".nudge") ? "  " + display(primary.split("+").at(-1)) : "");
  }
  const valid = /^(Mod\+)?(Alt\+)?(Shift\+)?([A-Z]|Digit\d|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal)|F([1-9]|1\d|2[0-4])|Space|Arrow(Left|Right|Up|Down)|Home|End|PageUp|PageDown|Delete|Backspace|Insert|BracketLeft|BracketRight|Comma|Period|Slash|Minus|Equal|Backslash|Backquote|Quote|Semicolon)$/;
  const reserved = /* @__PURE__ */ new Set([
    "Alt+F4",
    "Alt+ArrowLeft",
    "Alt+ArrowRight",
    "Mod+W",
    "Mod+Shift+W",
    "Mod+T",
    "Mod+Shift+T",
    "Mod+N",
    "Mod+Shift+N",
    "Mod+L",
    "Mod+R",
    "Mod+Shift+R",
    "Mod+Q",
    "F5",
    "F11",
    "F12"
  ]);
  const allowed = (k) => typeof k === "string" && valid.test(k) && !reserved.has(k);
  function chord(e) {
    if (e.isComposing || e.keyCode === 229 || e.getModifierState?.("AltGraph")) return "";
    let code = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : (e.code || e.key).replace(/^Key/, "");
    if (e.key === "?") code = "Slash";
    const k = (e.metaKey || e.ctrlKey ? "Mod+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey || e.key === "?" ? "Shift+" : "") + code;
    return allowed(k) ? k : "";
  }
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      const bindings = {}, seen = /* @__PURE__ */ new Set();
      const added = ["workIn", "workOut", "marker", "zoomIn", "zoomOut", "palette", "group"];
      const taken = new Set(Object.entries(saved || {}).filter(([id, row]) => Object.hasOwn(defaults, id) && Array.isArray(row)).flatMap(([, row]) => row));
      for (const [id, keys] of Object.entries(defaults)) {
        const row = saved?.[id] ?? (added.includes(id) ? keys.filter((k) => !taken.has(k)) : keys);
        if (!Array.isArray(row) || row.length > 3) return defaults;
        for (const k of row) {
          if (!allowed(k) || seen.has(k)) return defaults;
          seen.add(k);
        }
        bindings[id] = row;
      }
      return bindings;
    } catch {
      return defaults;
    }
  }
  const owner = (bindings, k) => Object.keys(bindings).find((id) => bindings[id].includes(k));
  function create({ dialog, text, button }, refresh) {
    let bindings = read();
    const change = (e) => {
      if (e.key === storageKey || e.key === null) {
        bindings = read();
        refresh();
      }
    };
    window.addEventListener("storage", change);
    const lookup = (e) => {
      const key = chord(e);
      return key ? owner(bindings, key) : void 0;
    };
    function show() {
      const modal = text(dialog, "dialog", null, "ad-confirm ad-keys");
      const title = text(modal, "h3", tr("shortcuts"));
      title.id = "ad-keys-title";
      modal.setAttribute("aria-labelledby", title.id);
      const tabs = text(modal, "div", "", "ad-row ad-keys-tabs");
      const list = text(modal, "div", "", "ad-keys-list");
      const hint = text(modal, "div", "", "ad-keys-hint");
      const feedback = text(hint, "p", "", "ad-note");
      const clear = button(hint, "common.delete", () => {
        if (!capture) return;
        const { id, index } = capture;
        draft[id].splice(index, 1);
        render(id);
      });
      clear.hidden = true;
      clear.onpointerdown = (e) => e.preventDefault();
      feedback.setAttribute("role", "status");
      const footer = text(modal, "div", "", "ad-row");
      const draft = structuredClone(bindings);
      let group = "edits", capture;
      function note(message, error = false) {
        feedback.textContent = message;
        feedback.classList.toggle("ad-error", error);
      }
      function cancel() {
        if (capture) {
          capture.btn.classList.remove("listening");
          capture.btn.textContent = display(draft[capture.id][capture.index] || "+");
        }
        capture = null;
        clear.hidden = true;
        note(tr("keyHint"));
      }
      function record(id, index, btn) {
        cancel();
        capture = { id, index, btn };
        clear.hidden = !draft[id][index];
        btn.classList.add("listening");
        btn.textContent = tr("listen");
        note(tr("listeningHint"));
      }
      function conflict(k, id) {
        const target = owner(draft, k);
        if (!target || target === id) return false;
        note(display(k) + " · " + tr("taken") + " " + label(target), true);
        return true;
      }
      function render(focusId) {
        cancel();
        list.replaceChildren();
        for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.dataset.group === group));
        for (const [id] of groups[group]) {
          const row = text(list, "div", "", "ad-keys-row");
          row.dataset.command = id;
          const name = label(id);
          text(row, "span", name);
          const choices = text(row, "div", "", "ad-key-choices");
          const keys = draft[id];
          const add = (k, index) => {
            const key = text(choices, "button", k ? display(k) : "+", "ad-keycap");
            key.type = "button";
            key.title = key.ariaLabel = name + " · " + (k ? display(k) : tr("addKey"));
            key.onclick = () => record(id, index, key);
            key.onblur = () => {
              if (capture?.btn === key) cancel();
            };
          };
          keys.forEach(add);
          if (keys.length < 3) add("", keys.length);
          const reset = button(row, "common.reset", () => {
            cancel();
            if (defaults[id].some((k) => conflict(k, id))) return;
            draft[id] = [...defaults[id]];
            render(id);
          });
          reset.disabled = String(keys) === String(defaults[id]);
          if (id === focusId) choices.firstChild.focus({ preventScroll: true });
        }
      }
      for (const name of Object.keys(groups)) {
        const tab = button(tabs, "alertDesign.studioWindow." + name, () => {
          group = name;
          list.scrollTop = 0;
          render();
        });
        tab.dataset.group = name;
      }
      button(footer, "alertDesign.studioWindow.resetKeys", () => {
        Object.assign(draft, structuredClone(defaults));
        render();
      });
      button(footer, "common.cancel", () => modal.close());
      button(footer, "save", () => {
        const diff = Object.entries(draft).filter(([id, row]) => String(row) !== String(defaults[id]));
        try {
          localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(diff)));
        } catch {
          note(tr("keysFailed"), true);
          return;
        }
        bindings = draft;
        refresh();
        modal.close();
      }, true);
      modal.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (!capture) {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") e.preventDefault();
          return;
        }
        if (e.key === "Tab") {
          cancel();
          return;
        }
        e.preventDefault();
        if (e.repeat || e.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape") {
          cancel();
          return;
        }
        if (["Control", "Meta", "Shift", "Alt", "AltGraph"].includes(e.key)) return;
        const { id, index } = capture;
        const k = chord(e);
        if (!k) {
          note(tr("unavailable"), true);
          return;
        }
        if (conflict(k, id)) return;
        if (draft[id][index] === k) {
          cancel();
          return;
        }
        if (draft[id].includes(k)) {
          note(tr("unavailable"), true);
          return;
        }
        draft[id][index] = k;
        render(id);
      });
      list.addEventListener("keydown", (e) => {
        if (!capture && !e.repeat && (e.key === "Delete" || e.key === "Backspace") && e.target.matches(".ad-keycap")) {
          e.preventDefault();
          e.stopPropagation();
          const id = e.target.closest("[data-command]").dataset.command;
          draft[id].splice([...e.target.parentElement.children].indexOf(e.target), 1);
          render(id);
        }
      });
      modal.addEventListener("cancel", (e) => e.stopPropagation());
      modal.onclose = () => modal.remove();
      render();
      modal.showModal();
    }
    return {
      show,
      lookup,
      hint: (id) => bindings[id].map(display).join(" / "),
      destroy: () => window.removeEventListener("storage", change)
    };
  }
  window.AlertShortcuts = { create };
})();

;
// js/alert-creation.js
(function(factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./alert-design"), require("./alert-edits"), require("./alert-motion"), require("./alert-signals"));
  else window.AlertCreation = factory(window.AlertDesign, window.AlertEdits, window.AlertMotion, window.AlertSignals);
})(function(D, E, M, S) {
  "use strict";
  const check = (ok, code = "invalid") => {
    if (!ok) throw Error(code);
  };
  const round = (v) => Math.round(v * 100) / 100;
  const pick = (rows, keys) => Object.fromEntries(keys.filter((k) => Object.hasOwn(rows, k)).map((k) => [k, structuredClone(rows[k])]));
  const maxDuration = D.limits.duration;
  const motionKeys = [
    "frames",
    "tracks",
    "path",
    "anchorX",
    "anchorY",
    "enter",
    "exit",
    "repeat",
    "loop",
    "speed",
    "shake",
    "colorFx",
    "period",
    "tone",
    "mask",
    "letters",
    "countUp",
    "countCurve",
    "stages"
  ];
  function extend(draft, end) {
    check(end <= maxDuration, "duration");
    draft.duration = Math.max(draft.duration, end);
  }
  function bind(draft, ids, { index, name, value, target, min, max, unlink = false }) {
    check(Number.isInteger(index) && index >= 0 && index < 8);
    if (!unlink) {
      draft.dials ??= [];
      while (draft.dials.length <= index) draft.dials.push({ name: "", value: 50 });
      draft.dials[index] = { name, value };
    }
    if (!target) return;
    for (const i of ids) {
      const l = draft.layers[i];
      check(S.fields(l).includes(target));
      const keep = (l.drivers || []).filter((d) => d.target !== target || unlink && (d.source !== "dial" || d.index !== index));
      if (!unlink) {
        check(keep.length < 16, "limit");
        keep.push({ target, source: "dial", index, min, max, full: 100 });
        if (target === "groupScale") l.groupScale ??= 100;
        if (target === "distance") l.distance ??= 0;
      }
      if (keep.length) l.drivers = keep;
      else delete l.drivers;
    }
  }
  function motion(layer, duration) {
    return { ...pick(layer, motionKeys), delay: layer.delay, end: layer.end, x: layer.x, y: layer.y, duration };
  }
  function applyMotion(draft, ids, source) {
    for (const id of ids) {
      const l = draft.layers[id], delta = l.delay - source.delay;
      const take = pick(source, motionKeys);
      for (const key of ["path", "tracks", "anchorX", "anchorY", "stages"]) delete l[key];
      if (l.type !== "text") for (const key of ["letters", "countUp", "countCurve"]) delete take[key];
      const at = (t) => round(Math.max(0, t + delta));
      for (const k of take.frames || []) k.at = at(k.at);
      for (const k of take.mask?.frames || []) k.at = at(k.at);
      if (take.path) take.path.start = at(take.path.start);
      for (const [key, list] of Object.entries(take.tracks || {})) {
        if (!M.fields.has(key) || M.get(l, key) == null && !["groupScale", "distance", "anchorX", "anchorY"].includes(key)) {
          delete take.tracks[key];
          continue;
        }
        if (key === "groupScale") l.groupScale ??= 100;
        if (key === "distance") l.distance ??= 0;
        for (const k of list) {
          k.at = at(k.at);
          if (key === "x" || key === "y") k.value += l[key] - source[key];
        }
      }
      extend(draft, at(source.end || source.duration));
      Object.assign(l, take, { end: source.end ? at(source.end) : 0 });
    }
  }
  function stagger(draft, keys, step, order) {
    const layers = draft.layers, ids = E.collect(draft, keys).roots;
    check(ids.length > 1, "many");
    if (order === "reverse") ids.reverse();
    if (order === "left") ids.sort((a, b) => layers[a].x - layers[b].x);
    if (order === "top") ids.sort((a, b) => layers[a].y - layers[b].y);
    if (order === "center") {
      const rank = new Map(ids.map((id, i) => [id, Math.abs(i - (ids.length - 1) / 2)]));
      ids.sort((a, b) => rank.get(a) - rank.get(b));
    }
    const original = draft.duration;
    ids.forEach((id, index) => {
      const list = E.collect(draft, [id]).all.map((key) => layers[key]);
      const shift = round(step * index);
      if (!shift) return;
      for (const l of list) {
        check(!l.pinned, "locked");
        const latest = Math.max(
          l.end || l.delay + 0.01,
          l.path ? l.path.start + l.path.span : 0,
          l.brush?.origin || 0,
          ...[l.frames, l.mask?.frames, ...Object.values(l.tracks || {})].map((v) => v?.at(-1)?.at || 0)
        );
        extend(draft, round(Math.min(original, latest) + shift));
      }
      check(E.shift(list, shift, draft.duration) === shift, "duration");
    });
  }
  function follow(draft, ids, index, options) {
    const source = draft.layers[index];
    if (index < 0) {
      for (const id of ids) delete draft.layers[id].follow;
      return;
    }
    check(source && ids.length && !ids.includes(index));
    if (!source.uid) {
      const used = new Set(draft.layers.map((l) => l.uid).concat(draft.cues.map((c) => c.source)));
      let uid = 1;
      while (used.has(uid)) uid++;
      source.uid = uid;
    }
    for (const id of ids) {
      const l = draft.layers[id];
      check(S.followable(l, source));
      l.follow = { mode: "offset", lag: 0, weight: 100, dx: 0, dy: 0, ...options, source: source.uid };
    }
    try {
      S.validateLinks(draft.layers);
    } catch {
      throw Error("cycle");
    }
  }
  function arrange(draft, ids, { axis, gap, align }) {
    const list = E.collect(draft, ids).roots.map((i) => draft.layers[i]);
    check(list.length > 1, "many");
    check(list.every((l) => l.inside === list[0].inside), "siblings");
    const horizontal = axis === "x", cross = horizontal ? "y" : "x", main = horizontal ? "w" : "h", other = horizontal ? "h" : "w";
    const size = (l, key) => l[key] * (l.groupScale ?? 100) / 100;
    const middle = (key) => list.reduce((sum, l) => sum + l[key], 0) / list.length;
    const center = middle(cross), widest = Math.max(...list.map((l) => size(l, other)));
    let start = middle(axis) - (list.reduce((sum, l) => sum + size(l, main), 0) + gap * (list.length - 1)) / 2;
    for (const l of list) {
      const width = size(l, main), delta = start + width / 2 - l[axis];
      const lateral = center - l[cross] + align * (widest - size(l, other)) / 2;
      const dx = horizontal ? delta : lateral, dy = horizontal ? lateral : delta;
      const x = l.x, y = l.y;
      E.translate(l, l, dx, dy);
      check(Math.abs(l.x - x - dx) < 0.01 && Math.abs(l.y - y - dy) < 0.01, "space");
      start += width + gap;
    }
  }
  function capture(design, ids, mount, includeAudio = false) {
    check(ids.length, "choose");
    const payload = E.copy(design, ids, mount);
    const all = payload.layers.length === design.layers.length;
    if (all) payload.cues = structuredClone(design.cues);
    if (includeAudio) {
      [design.sound, ...design.audio || []].forEach((clip, i) => {
        if (clip.enabled || clip.asset || clip.source) payload.clips[i] = structuredClone(clip);
      });
      payload.includeAudio = true;
    }
    return { ...payload, duration: design.duration, ...all ? pick(design, ["whole", "camera", "lens", "markers"]) : {} };
  }
  function insert(draft, clip, catalog, asComponent, name) {
    const src = structuredClone(clip);
    check(Array.isArray(src.layers) && src.layers.length && src.layers.length <= D.maxLayers);
    check(Number.isFinite(src.duration) && src.duration > 0);
    extend(draft, src.duration);
    if (asComponent) {
      check(!src.components?.length && !Object.keys(src.clips || {}).length, "flat");
      const library = draft.components ??= [];
      let id = 1;
      while (library.some((c) => c.id === id)) id++;
      library.push({ ...pick(src, ["layers", "duration", "cues", "camera", "whole", "dials", "lens", "markers"]), id, name });
      draft.layers.push({ type: "effect", effect: "component", component: id, x: 960, y: 540 });
      return D.normalize(draft, catalog);
    }
    if (!draft.layers.length && !draft.base.visible && !draft.code.enabled && src.camera && src.whole) {
      const blank = D.normalize({ ...pick(draft, ["version", "event", "visualEvent", "tier", "variant", "duration"]), layers: [] }, catalog);
      if (!draft.lens && JSON.stringify(draft.camera) === JSON.stringify(blank.camera) && JSON.stringify(draft.whole) === JSON.stringify(blank.whole)) {
        Object.assign(draft, pick(src, ["camera", "whole", "lens"]));
      }
      if (src.includeAudio && src.clips?.[0] && !draft.audio?.length && !draft.sound.enabled && !draft.sound.source && !draft.sound.asset) {
        const clip2 = src.clips[0];
        if (!clip2.asset && !clip2.source && src.original !== draft.tier + ":" + draft.variant) clip2.source = src.original;
        draft.sound = structuredClone(clip2);
      }
    }
    if (src.markers?.length) draft.markers = [...draft.markers || [], ...src.markers];
    return E.paste(draft, src, catalog);
  }
  let db;
  function shelf(action, id, record) {
    db ??= new Promise((resolve, reject) => {
      const open = indexedDB.open("es-animation-shelf", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("items", { autoIncrement: true, keyPath: "id" });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    return db.then((base) => new Promise((resolve, reject) => {
      const tx = base.transaction("items", action === "list" ? "readonly" : "readwrite");
      const items = tx.objectStore("items");
      const q = action === "list" ? items.getAll() : action === "remove" ? items.delete(id) : items.add(record);
      tx.oncomplete = () => resolve(q.result);
      tx.onabort = tx.onerror = () => reject(Error("storage"));
    }));
  }
  const signature = "Elitesand animation";
  function packet(kind, name, data) {
    return { format: signature, version: 1, kind, name, data };
  }
  function parse(raw, kind) {
    check(raw?.format === signature && raw.version === 1 && raw.kind === kind && typeof raw.name === "string" && raw.data);
    const d = raw.data;
    check(Number.isFinite(d.duration) && d.duration > 0 && d.duration <= maxDuration);
    if (kind === "motion") {
      check(Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.delay));
      const layer = D.layer({ type: "text", ...pick(d, [...motionKeys, "x", "y", "delay", "end"]) }, d.duration);
      return packet(kind, raw.name.slice(0, 60), motion(layer, d.duration));
    }
    check(Array.isArray(d.layers) && d.layers.length && d.layers.length <= D.maxLayers && Array.isArray(d.components) && d.components.length <= D.limits.components && Array.isArray(d.cues) && d.cues.length <= D.limits.cues && d.clips && typeof d.clips === "object" && !Array.isArray(d.clips) && Object.keys(d.clips).length <= D.limits.audio);
    return packet(kind, raw.name.slice(0, 60), d);
  }
  function create(api) {
    const { dialog, text, input, options, button, read, t } = api;
    const key = (id) => "alertDesign.creation." + id, tr = (id) => t(key(id));
    const modal = text(dialog, "dialog", null, "ad-confirm");
    modal.id = "ad-creation";
    modal.setAttribute("aria-labelledby", "ac-title");
    modal.addEventListener("keydown", (e) => e.stopPropagation());
    const tabs = ["dial", "motion", "stagger", "follow", "stages", "fit", "clip"];
    let section = "dial", chosen, doc, list, form, footer, message, items = [], clock = 0;
    const number = (n, lo, hi, step = 0.01) => ({ type: "number", value: n, min: lo, max: hi, step });
    const tick = (value) => ({ type: "checkbox", value });
    const entries = (ids2) => ids2.map((id) => [id, tr(id)]);
    function field(box, id, title, data) {
      const row = text(box, "label", null, "ac-field");
      text(row, "span", title);
      let el;
      if (data.list) {
        el = text(row, "select", null, "input");
        options(el, data.list, data.value);
      } else {
        el = input(row, data.type || "text", data.type === "checkbox" ? "" : data.value, title);
        if (data.type === "checkbox") el.checked = !!data.value;
        else if (data.type === "number") Object.assign(el, { min: data.min, max: data.max, step: data.step });
        else el.maxLength = 60;
      }
      el.id = "ac-" + id;
      el.setAttribute("aria-label", title);
      return el;
    }
    const control = (id, data, box = form) => field(box, id, tr(id), data);
    const pickOne = (id, ids2, value, box = form) => control(id, { list: entries(ids2), value }, box);
    const note = (id) => text(form, "p", tr(id), "ad-note");
    const pair = () => text(form, "div", null, "ac-pair");
    const ids = () => [...chosen].sort((a, b) => a - b);
    const head = () => chosen.has(read().selected) ? read().selected : ids()[0];
    function info(value = "", error = false) {
      message.textContent = value;
      message.classList.toggle("ad-error", error);
    }
    function problem(err) {
      const name = ["many", "siblings", "cycle", "invalid", "locked", "space", "choose", "duration", "flat", "storage", "limit"].includes(err?.message) ? err.message : err?.message === "LIMIT_EXCEEDED" ? "limit" : "invalid";
      info(tr(name), true);
    }
    function submit(run, action = "apply", allowEmpty = false) {
      const b = button(footer, key(action), async () => {
        b.disabled = true;
        try {
          if (!allowEmpty) check(chosen.size, "choose");
          const draft = structuredClone(doc);
          const result = await run(draft, ids());
          if (result === false || read().design !== doc || !modal.open) return;
          api.commit(result?.draft || draft, result?.ids || ids());
          modal.close();
        } catch (err) {
          problem(err);
        } finally {
          b.disabled = false;
        }
      }, action !== "detach");
      b.id = "ac-" + action;
      b.disabled = !allowEmpty && !chosen.size;
      return b;
    }
    function dial() {
      const layers = ids().map((i) => doc.layers[i]);
      const existing = doc.layers[head()]?.drivers?.find((d) => d.source === "dial");
      const choices = Array.from({ length: 8 }, (_, i) => [i, i + 1 + " · " + (doc.dials?.[i]?.name || tr("dial"))]);
      const index = control("channel", { list: choices, value: existing?.index || 0 });
      const shared = layers.length ? window.AlertBindings.targets(layers[0]).filter((k) => layers.every((l) => S.fields(l).includes(k))) : [];
      const name = control("name", { value: "" });
      name.maxLength = 36;
      const bar = text(form, "div", null, "ac-slider");
      const range = input(bar, "range", 50, tr("value")), value = control("value", number(50, 0, 100, 1), bar);
      range.id = "ac-slider";
      range.oninput = () => {
        value.value = range.value;
      };
      value.oninput = () => {
        range.value = value.value;
      };
      const count = text(form, "small", "", "ad-note");
      const target = control("target", { list: [["", tr("valueOnly")], ...shared.map((k) => [k, window.AlertBindings.label(layers[0], k, t)])], value: "" });
      const row = pair();
      const min = control("min", number(0, -8e3, 8e3), row), max = control("max", number(100, -8e3, 8e3), row);
      function interval() {
        const path = target.value;
        row.hidden = !path;
        if (!path) return;
        const [lo, hi] = M.fields.get(path);
        const old = layers[0].drivers?.find((d) => d.target === path && d.source === "dial" && d.index === +index.value);
        for (const f of [min, max]) Object.assign(f, { min: lo, max: hi });
        const from = path === "groupScale" ? 50 : path === "opacity" ? 0 : M.get(layers[0], path) || 0;
        min.value = old?.min ?? from;
        max.value = old?.max ?? Math.min(hi, from + 100);
      }
      index.onchange = () => {
        const knob = doc.dials?.[+index.value];
        name.value = knob?.name || "";
        value.value = range.value = knob?.value ?? 50;
        count.textContent = tr("bound") + " · " + doc.layers.filter((l) => l.drivers?.some((d2) => d2.source === "dial" && d2.index === +index.value)).length;
        const d = layers[0]?.drivers?.find((d2) => d2.source === "dial" && d2.index === +index.value);
        target.value = shared.includes(d?.target) ? d.target : shared.includes("groupScale") ? "groupScale" : shared[0] || "";
        interval();
      };
      target.onchange = interval;
      index.onchange();
      note("dialHint");
      const apply = (unlink) => (draft, ids2) => bind(draft, ids2, {
        index: +index.value,
        name: name.value,
        value: +value.value,
        target: target.value,
        min: +min.value,
        max: +max.value,
        unlink
      });
      submit(apply(true), "detach");
      submit(apply(false), "apply", true);
    }
    function staggerPane() {
      const step = control("step", number(0.12, 0.01, 60));
      const order = pickOne("order", ["forward", "reverse", "center", "left", "top"], "forward");
      const result = text(form, "p", "", "ad-note");
      step.oninput = () => {
        result.textContent = tr("spread") + " · " + round(Math.max(0, E.collect(doc, ids()).roots.length - 1) * +step.value) + " s";
      };
      step.oninput();
      submit((draft, ids2) => stagger(draft, ids2, +step.value, order.value));
    }
    function follower() {
      const chosenLayers = ids().map((i) => doc.layers[i]);
      const f = chosenLayers[0]?.follow;
      const targets = doc.layers.map((l, i) => [i, l]).filter(([i, l]) => !chosen.has(i) && chosenLayers.every((v) => S.followable(v, l)));
      submit((draft, ids2) => follow(draft, ids2, -1), "detach");
      if (!targets.length) {
        note("siblings");
        return;
      }
      const target = control("parent", {
        list: targets.map(([i]) => [i, api.layerLabel(i)]),
        value: targets.find(([, l]) => f && l.uid === f.source)?.[0] ?? targets[0][0]
      });
      const mode = pickOne("followMode", S.followModes, f?.mode || "offset");
      const timing = pair(), offsets = pair(), switches = pair();
      const lag = control("lag", number(f?.lag || 0, 0, 300), timing), weight = control("strength", number(f?.weight ?? 100, 0, 100, 1), timing);
      const dx = control("dx", number(f?.dx || 0, -8e3, 8e3), offsets), dy = control("dy", number(f?.dy || 0, -8e3, 8e3), offsets);
      const toggles = ["rotate", "scale", "opacity", "hide"].map((k) => [k, control(k, tick(f?.[k]), switches)]);
      mode.onchange = () => {
        toggles[0][1].disabled = mode.value === "aim";
      };
      mode.onchange();
      submit((draft, ids2) => follow(draft, ids2, +target.value, {
        mode: mode.value,
        lag: +lag.value,
        weight: +weight.value,
        dx: +dx.value,
        dy: +dy.value,
        ...Object.fromEntries(toggles.map(([k, field2]) => [k, field2.checked]))
      }));
    }
    function stages() {
      const layer = doc.layers[head()], s = layer?.stages;
      const fields = [.../* @__PURE__ */ new Set([...D.eventFields[doc.event], ...Object.keys(doc.eventMap || {}), ...S.stageSources])].filter((k) => S.stageSources.includes(k));
      const field2 = control("source", { list: fields.map((k) => [k, t(D.Events.variableKey(k, doc))]), value: s?.field || fields[0] });
      const duration = Math.max(0.02, round((layer?.end || doc.duration) - (layer?.delay || 0)));
      const steps = structuredClone(s?.steps || [
        { min: 0, from: 0, to: round(duration / 2), mode: "hold" },
        { min: 10, from: round(duration / 2), to: duration, mode: "loop" }
      ]);
      note("stageHint");
      const table = text(form, "div", null, "ac-table");
      const add = button(form, key("addStep"), () => {
        const prev = steps.at(-1);
        steps.push({ ...prev, min: prev.min + 1 });
        render2();
      });
      add.id = "ac-add-step";
      function render2() {
        table.replaceChildren();
        steps.forEach((step, i) => {
          const row = text(table, "div", null, "ac-steps");
          for (const k of ["min", "from", "to"]) {
            const f = fieldFor(row, k, i, step[k]);
            f.oninput = () => {
              step[k] = +f.value;
            };
          }
          const mode = control("behavior", { list: entries(["hold", "loop", "pingpong"]), value: step.mode }, row);
          mode.id = "ac-mode-" + i;
          mode.onchange = () => {
            step.mode = mode.value;
          };
          const del = button(row, "common.delete", () => {
            steps.splice(i, 1);
            render2();
          });
          del.disabled = steps.length === 1;
        });
        add.disabled = steps.length >= 16;
      }
      function fieldFor(row, key2, index, value) {
        const el = control(key2, number(value, key2 === "min" ? -1e12 : 0, key2 === "min" ? 1e12 : 300), row);
        el.id = "ac-" + key2 + "-" + index;
        return el;
      }
      render2();
      submit((d, ids2) => {
        for (const i of ids2) delete d.layers[i].stages;
      }, "detach");
      submit((d, ids2) => {
        check(steps.every((r) => r.from >= 0 && r.to > r.from && r.to <= duration));
        for (const i of ids2) d.layers[i].stages = { field: field2.value, steps };
      });
    }
    function fit() {
      const layers = ids().map((i) => doc.layers[i]);
      const isText = (l) => l.type === "text", isArt = (l) => ["image", "video"].includes(l.type) || l.effect === "art";
      const type = layers.find(isText), art = layers.find(isArt);
      let txt, media;
      if (type) {
        const line = pair(), opts = pair();
        const min = control("minSize", number(type.fitRule?.minSize || 18, 1, 320, 1), line);
        const lines = control("lines", number(type.fitRule?.lines || 2, 1, 32, 1), line);
        const wrap = control("wrap", tick(type.fitRule ? type.wrap : true), opts), dots = control("ellipsis", tick(type.fitRule?.ellipsis !== false), opts);
        txt = (l) => Object.assign(l, { autoFit: true, wrap: wrap.checked, fitRule: { minSize: +min.value, lines: +lines.value, ellipsis: dots.checked } });
      }
      if (art) {
        const mode = pickOne("crop", ["contain", "cover", "fill"], art.fitRule?.mode || "contain");
        const row = pair(), x = control("focusX", number(art.fitRule?.x ?? 50, 0, 100, 1), row), y = control("focusY", number(art.fitRule?.y ?? 50, 0, 100, 1), row);
        media = (l) => {
          l.fitRule = { mode: mode.value, x: +x.value, y: +y.value };
        };
      }
      if (layers.length > 1) {
        const row = pair();
        const axis = pickOne("arrange", ["keep", "horizontal", "vertical"], "keep", row);
        const gap = control("gap", number(24, -1920, 1920), row);
        const align = pickOne("align", ["start", "middle", "end"], "middle");
        submit((d, ids2) => {
          if (axis.value !== "keep") arrange(d, ids2, { axis: axis.value === "horizontal" ? "x" : "y", gap: +gap.value, align: align.selectedIndex - 1 });
          apply(d, ids2);
        });
      } else if (txt || media) submit(apply);
      else note("fitHint");
      function apply(d, ids2) {
        for (const i of ids2) {
          const l = d.layers[i];
          if (isText(l)) txt(l);
          else if (isArt(l)) media(l);
        }
      }
      if (txt || media) submit((d, ids2) => {
        for (const i of ids2) delete d.layers[i].fitRule;
      }, "detach");
    }
    function library(kind) {
      const isClip = kind === "clip";
      const own = items.filter((x) => x.kind === kind).reverse();
      const select = control("library", { list: own.map((v) => [v.id, v.name]), value: own[0]?.id });
      const get = () => own.find((v) => v.id === +select.value);
      const details = text(form, "small", "", "ad-note");
      select.onchange = () => {
        const v = get()?.data;
        const count = isClip ? v?.layers.length : v?.frames?.length || 0;
        const unit = isClip ? count === 1 ? "layerOne" : "layers" : count === 1 ? "keyOne" : "keys";
        details.textContent = v ? count + " " + tr(unit) + " · " + v.duration + " s" : tr("empty");
      };
      select.onchange();
      select.disabled = !own.length;
      const line = text(form, "div", null, "ad-row");
      const save = button(line, key("export"), () => {
        const item = get();
        if (!item) return;
        const a = document.createElement("a");
        const file = packet(kind, item.name, item.data);
        const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: "application/json" }));
        a.href = url;
        a.download = "animation-" + item.id + ".esanim";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1e3);
      });
      save.id = "ac-export";
      save.disabled = !own.length;
      const upload = input(line, "file", "", tr("import"));
      upload.id = "ac-file";
      upload.accept = ".esanim,application/json";
      upload.hidden = true;
      button(line, key("import"), () => upload.click()).id = "ac-import";
      async function put(entry) {
        try {
          check(items.length < 96, "limit");
          check(JSON.stringify(entry).length < 12 * 1024 * 1024, "limit");
          const id = await shelf("add", null, entry);
          items.push({ ...entry, id });
          render();
          info(tr("stored"));
        } catch (err) {
          problem(err);
        }
      }
      upload.onchange = async () => {
        try {
          const f = upload.files[0];
          if (!f) return;
          check(f.size <= 12 * 1024 * 1024, "limit");
          await put(parse(JSON.parse(await f.text()), kind));
        } catch (err) {
          problem(err);
        } finally {
          upload.value = "";
        }
      };
      const remove = button(line, "common.delete", async () => {
        const item = get();
        if (!item || !await api.ask(key("confirm"))) return;
        try {
          await shelf("remove", item.id);
          items = items.filter((v) => v.id !== item.id);
          render();
        } catch (err) {
          problem(err);
        }
      });
      remove.id = "ac-remove";
      remove.disabled = !own.length;
      const comp = isClip && control("component", tick(false));
      const apply = submit(async (d, selected) => {
        const item = get();
        check(item);
        if (!isClip) {
          applyMotion(d, selected, item.data);
          return;
        }
        const count = d.layers.length;
        if (read().editing) check(!comp.checked && !item.data.components?.length && !Object.keys(item.data.clips).length, "flat");
        let draft = insert(d, item.data, read().catalog, comp.checked, item.name);
        const media = read().media;
        const missing = D.assets(draft).filter((id) => !media.some((m) => m.asset === id));
        if (missing.length) {
          draft = await api.relink(draft, missing);
          if (!draft) return false;
        }
        return { draft, ids: draft.layers.slice(count).map((_, i) => count + i) };
      }, isClip ? "insert" : "apply", isClip);
      apply.disabled ||= !own.length;
      const record = text(form, "section", null, "ac-record");
      const name = control("name", { value: chosen.size ? api.layerLabel(head()) : "" }, record);
      const include = isClip && control("audio", tick(false), record);
      text(record, "p", tr(isClip ? "clipHint" : "motionHint"), "ad-note");
      const store = button(record, key("store"), () => {
        try {
          check(name.value.trim() && chosen.size, "choose");
          const value = isClip ? capture(doc, ids(), api.mount, include.checked) : motion(doc.layers[head()], doc.duration);
          put(packet(kind, name.value.trim().slice(0, 60), value));
        } catch (err) {
          problem(err);
        }
      });
      store.id = "ac-store";
      store.disabled = !chosen.size;
    }
    function render() {
      info();
      form.replaceChildren();
      footer.replaceChildren();
      for (const b of modal.querySelectorAll("[data-ac-tab]")) b.setAttribute("aria-pressed", b.dataset.acTab === section);
      modal.querySelector("#ac-count").textContent = tr("selection") + " · " + chosen.size;
      if (!chosen.size && !["dial", "clip", "motion"].includes(section)) {
        note("choose");
        return;
      }
      if (section === "dial") dial();
      else if (section === "stagger") staggerPane();
      else if (section === "follow") follower();
      else if (section === "stages") stages();
      else if (section === "fit") fit();
      else library(section);
    }
    function open() {
      if (modal.open || read().busy) return;
      doc = read().design;
      if (!doc) return;
      api.pause?.();
      chosen = new Set(api.workspace.keys().filter((i) => doc.layers[i] && !api.locked(doc.layers[i])));
      modal.replaceChildren();
      const title = text(modal, "header");
      text(title, "h3", tr("title")).id = "ac-title";
      button(title, "common.close", () => modal.close()).id = "ac-close";
      const nav = text(modal, "nav");
      for (const id of tabs) {
        const btn = button(nav, key(id), () => {
          section = id;
          render();
        });
        btn.id = "ac-tab-" + id;
        btn.dataset.acTab = id;
      }
      const body = text(modal, "div", null, "ac-body");
      const side = text(body, "aside");
      const controls = text(side, "div", null, "ac-actions");
      text(controls, "strong", "").id = "ac-count";
      for (const all of [true, false]) button(controls, key(all ? "all" : "none"), () => {
        chosen.clear();
        for (const box of list.querySelectorAll("input")) if (!box.disabled) {
          box.checked = all;
          if (all) chosen.add(+box.value);
        }
        render();
      }).id = all ? "ac-all" : "ac-none";
      list = text(side, "div", null, "ac-list");
      doc.layers.forEach((l, i) => {
        const row = text(list, "label");
        const box = input(row, "checkbox", i, api.layerLabel(i));
        box.checked = chosen.has(i);
        box.disabled = api.locked(l);
        text(row, "span", i + 1 + " · " + api.layerLabel(i));
        box.onchange = () => {
          if (box.checked) chosen.add(i);
          else chosen.delete(i);
          render();
        };
      });
      if (!doc.layers.length) text(list, "p", tr("choose"), "ad-note");
      form = text(body, "section", null, "ac-form");
      const bottom = text(modal, "footer");
      message = text(bottom, "span", null, "ad-note");
      message.setAttribute("role", "status");
      footer = text(bottom, "div", null, "ad-row");
      modal.showModal();
      render();
      const mine = ++clock;
      shelf("list").then((rows) => {
        if (clock !== mine || !modal.open) return;
        items = rows;
        if (["motion", "clip"].includes(section)) render();
      }).catch(() => info(tr("storage"), true));
    }
    return { open, destroy() {
      clock++;
      modal.remove();
    } };
  }
  return { create, bind, motion, applyMotion, stagger, follow, arrange, capture, insert, parse, packet };
});

;
// js/alert-preflight.js
(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory(require("./alert-design"), require("./alert-motion"), require("./alert-geometry"));
  } else window.AlertPreflight = factory(window.AlertDesign, window.AlertMotion, window.AlertGeometry);
})(function(D, Motion, Geometry) {
  "use strict";
  const sizes = [[1920, 1080], [1280, 720], [3840, 2160], [1080, 1920]];
  const tag = (size) => size.join(" × ");
  const cases = ["sample", "long", "anonymous", "large"];
  const key = (name) => "alertDesign.preflight." + name;
  const clamp = (t, duration) => Math.min(duration - 1e-3, Math.max(0, t));
  const end = (l, duration) => l.end > l.delay ? Math.min(duration, l.end) : duration;
  function scenarios(design, input = {}) {
    const event = design.event;
    const basic = { ...D.Events.message(event, D.Events.sample(event)), ...input };
    const long = "WW觀眾之星".repeat(10);
    function stress(name, overrides = {}) {
      const out = { ...basic, name, anonymous: !name, ...overrides };
      if (basic.live) {
        const live = out.live = { ...basic.live, ...overrides.live };
        for (const list of ["leaders", "entries"]) {
          live[list] = (basic.live[list] || []).map((v) => ({ ...v, name, anonymous: !name }));
        }
      }
      return out;
    }
    return {
      sample: basic,
      long: stress(long),
      anonymous: stress("", { message: "" }),
      large: stress("Mika", {
        n: 9999999,
        months: 9999,
        amountText: "US$100,000,000.00",
        ...basic.live && { live: { current: 1e12, target: 1e12, total: 1e12, progress: 100, points: 1e12, bits: 1e12, milestone: 1e12 } }
      })
    };
  }
  function times(design, playhead = 0) {
    const d = design.duration, candidates = /* @__PURE__ */ new Set();
    const add = (t) => candidates.add(clamp(Math.round(t * 1e3) / 1e3, d));
    for (const l of [design.whole, design.camera, ...design.layers]) {
      if (!l?.visible) continue;
      const stop = end(l, d);
      if (stop > l.delay) add((stop + l.delay) / 2);
      if (l.type === "text" || l.effect === "paint" || l.effect === "component") {
        for (const f of l.frames) add(f.at);
        for (const track of Object.values(l.tracks || {})) {
          if (track.length) {
            add(track[0].at);
            add(track.at(-1).at);
          }
        }
      }
    }
    for (const c of design.cues) add(c.at);
    const sorted = [...candidates].filter(Number.isFinite).sort((a, b) => a - b);
    const result = /* @__PURE__ */ new Set([clamp(playhead, d), ...[0.08, 0.25, 0.5, 0.75, 0.92].map((n) => d * n)]);
    const step = Math.max(1, (sorted.length - 1) / 7);
    for (let i = 0; i < sorted.length; i += step) result.add(sorted[Math.min(sorted.length - 1, Math.round(i))]);
    return [...result].sort((a, b) => a - b);
  }
  function resources(d) {
    const out = [];
    function visit(l, k, at = l.delay || 0) {
      const ref = { key: k, at };
      if (l.asset) out.push({ ...ref, kind: l.type === "video" ? "video" : "image", asset: l.asset });
      if (l.surface?.asset) out.push({ ...ref, kind: "image", asset: l.surface.asset });
      if (l.fontAsset) out.push({ ...ref, kind: "font", asset: l.fontAsset });
      else if (l.systemFont) out.push({ ...ref, kind: "system", font: l.systemFont, fontId: l.systemFontId });
      else if (l.font && l.font !== "monospace") out.push({ ...ref, kind: "face", font: l.font });
    }
    for (const field of ["portrait", "mascot"]) if (d[field]) {
      out.push({ key: "base", at: d.base.delay, kind: "image", asset: d[field] });
    }
    for (const k of ["base", "faceBox", "titleBox", "lineBox"]) visit(d[k], k);
    for (const [k, l] of Object.entries(d.pieces)) visit(l, k);
    d.layers.forEach((l, i) => {
      visit(l, i);
      if (l.effect === "component") {
        const c = d.components.find((v) => v.id === l.component);
        for (const part of c.layers) visit(part, i, l.delay + Math.max(0, part.delay - l.offset) / l.speed);
      }
    });
    [d.sound, ...d.audio || []].forEach((s, track) => {
      if (s.enabled || s.asset) out.push({
        key: "base",
        at: s.delay,
        tab: "audio",
        track,
        kind: "audio",
        asset: s.asset,
        source: s.source || d.tier + ":" + d.variant
      });
    });
    return out;
  }
  function mix(d, lengths = [], master = 100, original = d.duration) {
    const tracks = [d.sound, ...d.audio || []], samples = /* @__PURE__ */ new Set();
    const spans = tracks.map((s, i) => {
      const rate = s.source || s.asset ? 1 : Math.max(0.25, Math.min(4, original / d.duration));
      const remaining = lengths[i] == null || s.loop ? Infinity : (lengths[i] - (s.offset || 0)) / rate;
      const stop = Math.min(end(s, d.duration), s.delay + remaining);
      if (s.enabled && stop > s.delay) {
        for (const at of [
          s.delay,
          stop - 1e-3,
          (s.delay + stop) / 2,
          s.delay + s.fadeIn,
          stop - s.fadeOut,
          ...(s.envelope || []).map((p) => p.at)
        ]) if (at >= s.delay && at < stop) samples.add(at);
      }
      return stop;
    });
    for (let i = 0; i < d.duration * 20; i++) samples.add(i / 20);
    let peak = null, overlap = null;
    for (const at of [...samples].sort((a, b) => a - b)) {
      let sum = 0;
      const ids = [];
      for (let i = 0; i < tracks.length; i++) {
        if (at >= spans[i]) continue;
        const gain = Motion.gainAt(tracks[i], at, spans[i] - at, D.ease) * master / 100;
        if (gain > 1e-3) {
          sum += gain;
          ids.push(i);
        }
      }
      if (ids.length && (!peak || sum > peak.sum)) peak = { at, sum, ids };
      if (ids.length > 1 && (!overlap || sum > overlap.sum)) overlap = { at, sum, ids };
    }
    return { peak, overlap };
  }
  function textBounds({ l, layout, depth, dx, inset, width }) {
    let left = Infinity, right = -Infinity, size = Infinity, overflow = false;
    for (const row of layout.rows) {
      if (!row.runs.length || row.width <= 0) continue;
      const x = row.runs[0].x;
      left = Math.min(left, x - inset);
      right = Math.max(right, x + row.width + dx + inset);
      overflow ||= row.width > width + 0.5;
      for (const run of row.runs) if (run.text.trim()) size = Math.min(size, run.height);
    }
    if (!Number.isFinite(size) || right <= left) return null;
    const h = layout.h + depth + 2 * inset;
    return { left, top: (l.h - h) / 2, w: right - left, h, size, overflow: overflow || h > l.h + 0.5, truncated: !!layout.truncated };
  }
  function transform([x, y], l, p) {
    const r = p.angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const dy = y - l.h / 2, dx = x - l.w / 2 + dy * Math.tan((p.skew || 0) * Math.PI / 180);
    const u = dx * p.scale * (l.flipX ? -1 : 1), v = dy * p.scale * (l.flipY ? -1 : 1);
    return [p.x + u * c - v * s, p.y + u * s + v * c];
  }
  function boundary(points) {
    const x = points.map((v) => v[0]), y = points.map((v) => v[1]);
    const left = Math.min(...x), top = Math.min(...y);
    return { left, top, w: Math.max(...x) - left, h: Math.max(...y) - top };
  }
  function project(box, chain, whole, [width, height]) {
    const { left: x, top: y, w, h } = box;
    let points = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    let clipped = false, scale = 1;
    for (const { l, p } of chain) {
      if (!p || p.alpha < 0.25 || p.scale <= 0) return null;
      if (l.shape && l.shape !== "none" && D.isFrame(l) && points.some(([x2, y2]) => !Geometry.contains(l, x2 - l.w / 2, y2 - l.h / 2))) clipped = true;
      points = points.map((point) => transform(point, l, p));
      scale *= p.scale;
    }
    if (!whole || whole.alpha < 0.25) return null;
    const screenScale = Math.min(width / 1920, height / 1080);
    const pos = { ...whole, x: width / 2 + whole.x * width / 1920, y: height / 2 + whole.y * height / 1080, scale: whole.scale * screenScale };
    const outside = points.some(([x2, y2]) => x2 < -0.5 || y2 < -0.5 || x2 > 1920.5 || y2 > 1080.5);
    points = points.map((point) => transform(point, { w: 1920, h: 1080 }, pos));
    return {
      ...boundary(points),
      clipped,
      size: box.size * scale * pos.scale,
      outside: outside || points.some(([x2, y2]) => x2 < -0.5 || y2 < -0.5 || x2 > width + 0.5 || y2 > height + 0.5)
    };
  }
  function intersection(a, b) {
    const w = Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left);
    const h = Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h / Math.min(a.w * a.h, b.w * b.h) : 0;
  }
  function issues() {
    const rows = /* @__PURE__ */ new Map();
    function add(kind, location2, detail = "", severity = 1) {
      const { key: key2 = "base", at = 0, tab = "style", track, test, size, other } = location2;
      const id = [kind, key2, track, other].join("/");
      const previous = rows.get(id);
      if (!previous || severity > previous.severity || severity === previous.severity && test === previous.test && at < previous.at) {
        rows.set(id, { kind, key: key2, at, tab, track, test, size, detail, severity });
      }
    }
    return { add, list: () => [...rows.values()].sort((a, b) => b.severity - a.severity || a.at - b.at) };
  }
  function probe(report, costs, size, test) {
    const labels = /* @__PURE__ */ new Map(), keys = /* @__PURE__ */ new Map();
    const raw = [];
    let player, at;
    const id = (l) => keys.get(player.comp.scopes.get(l)?.host || l);
    function attach(p) {
      player = p;
      p.design.layers.forEach((l, i) => keys.set(l, i));
      for (const k of ["base", "faceBox", "titleBox", "lineBox"]) keys.set(p.design[k], k);
      for (const [k, l] of Object.entries(p.design.pieces)) keys.set(l, k);
    }
    function cost(l, ms, group) {
      const key2 = id(l);
      if (key2 == null || at == null || !(ms > 0)) return;
      const prior = costs.get(key2) || { key: key2, sum: 0, max: 0 };
      prior.sum += ms;
      if (ms > prior.max) Object.assign(prior, { max: ms, at, size, test, group: group || player.comp.scopes.has(l) });
      costs.set(key2, prior);
    }
    function capture(l, c, render) {
      const fill = c.fillText, own = Object.hasOwn(c, "fillText");
      c.fillText = function(value, x, y, limit) {
        if (raw.length < 512 && value && c.globalAlpha > 0.25) {
          const m = c.getTransform(), metrics = c.measureText(value);
          const scale = limit > 0 && metrics.width > limit ? limit / metrics.width : 1;
          const left = x - metrics.actualBoundingBoxLeft * scale, right = x + metrics.actualBoundingBoxRight * scale;
          const top = y - metrics.actualBoundingBoxAscent, bottom = y + metrics.actualBoundingBoxDescent;
          const sx = (l === player.design.base ? l.w : 1920) / c.canvas.width;
          const sy = (l === player.design.base ? l.h : 1080) / c.canvas.height;
          const point = (u, v) => [(u * m.a + v * m.c + m.e) * sx, (u * m.b + v * m.d + m.f) * sy];
          const box = boundary([point(left, top), point(right, top), point(left, bottom), point(right, bottom)]);
          if (box.w > 0 && box.h > 0) raw.push({ l, box });
        }
        return fill.apply(this, arguments);
      };
      try {
        render();
      } finally {
        if (own) c.fillText = fill;
        else delete c.fillText;
      }
    }
    function check() {
      const { design, comp, cues } = player;
      const whole = D.wholeAt(design, at, cues);
      const visible = [], images = [];
      if (!whole) return;
      for (const { l, box } of raw.splice(0)) {
        const chain = l === design.base ? [{ l, p: comp.sample(l, at) }] : [];
        const rect = project(box, chain, whole, size);
        if (rect?.outside && id(l) != null) report.add("crop", { key: id(l), at, test, size }, "", 2);
      }
      function geometry(l, bounds) {
        const chain = [];
        for (let layer = l; layer; layer = comp.groups.get(layer.inside)) {
          const p = comp.sample(layer, at);
          if (!p || p.alpha < 0.25) return null;
          chain.push({ l: p.style || layer, p });
        }
        if (typeof id(l) === "string") {
          const p = comp.sample(design.base, at);
          if (!p) return null;
          chain.push({ l: design.base, p });
        }
        return project(bounds, chain, whole, size);
      }
      for (const [l, read] of labels) {
        const key2 = id(l), box = textBounds(read());
        if (key2 == null || !box) continue;
        const rect = geometry(l, box);
        if (!rect) continue;
        const where = { key: key2, at, test, size };
        if (box.truncated) report.add("truncated", where);
        else if (box.overflow) report.add("overflow", where, Math.round(box.w) + " × " + Math.round(box.h) + " px", 2);
        if (rect.outside) report.add("crop", where, "", 2);
        if (rect.clipped) report.add("mask", where);
        if (rect.size < 12) report.add("tiny", where, Math.round(rect.size) + " px");
        visible.push({ l, rect, where });
      }
      if (!visible.length) return;
      for (const [i, l] of design.layers.entries()) {
        if (l.behind || !(l.type === "image" || l.type === "video" || l.effect === "art" || l.effect === "shape")) continue;
        const pose = comp.sample(l, at);
        if (!pose || pose.alpha < 0.7 || l.effect === "shape" && l.fillOpacity < 70) continue;
        const rect = geometry(l, { left: 0, top: 0, w: l.w, h: l.h });
        if (rect) images.push({ l, rect, where: { key: i } });
      }
      const boxes = [...visible, ...images];
      for (let i = 0; i < visible.length; i++) {
        const { rect, where, l } = visible[i];
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j];
          if (where.key === b.where.key || l.inside !== b.l.inside) continue;
          if (j >= visible.length && (!Number.isInteger(where.key) || b.where.key < where.key)) continue;
          if (intersection(rect, b.rect) >= 0.3) {
            report.add("overlap", { ...where, other: b.where.key });
            break;
          }
        }
      }
    }
    return {
      attach,
      cost,
      capture,
      text: (layer, read) => labels.set(layer, read),
      captured(t) {
        this.capture = null;
        at = t;
        check();
      },
      draw(t) {
        if (!player) throw new Error("STAGE");
        at = t;
        return player.draw(t);
      },
      check
    };
  }
  function wait(signal, ms, register) {
    return new Promise((resolve, reject) => {
      let cleanup;
      const finish = (fn, value) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        cleanup?.();
        fn(value);
      };
      const abort = () => finish(reject, new Error("CANCELLED"));
      const timer = setTimeout(() => finish(reject, new Error("TIMEOUT")), ms);
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      try {
        cleanup = register((v) => finish(resolve, v), (e) => finish(reject, e));
      } catch (e) {
        finish(reject, e);
      }
    });
  }
  function deadline(signal, job, ms = 4500) {
    return wait(signal, ms, (ok, fail) => {
      Promise.resolve(job).then(ok, fail);
    });
  }
  function stageEvent(run, id, issue) {
    return wait(run.signal, 18e3, (ok, fail) => {
      function receive(event) {
        if (event.origin !== location.origin || event.source !== run.frame.contentWindow) return;
        const m = event.data;
        if (m?.source !== "alert-show-stage" || id && m.id !== id) return;
        if (m.type === "error") fail(new Error("STAGE"));
        else if (m.type === "design-warning") issue?.(m.error);
        else if (m.type === (id ? "frame" : "ready")) ok(m);
      }
      window.addEventListener("message", receive);
      return () => window.removeEventListener("message", receive);
    });
  }
  async function inspectFile(run, ref) {
    const win = run.frame.contentWindow;
    if (ref.font) {
      const fonts = win.document.fonts;
      if (ref.kind === "face" && Array.from(fonts).some((f) => f.family.replace(/["']/g, "") === ref.font)) {
        const faces = await deadline(run.signal, fonts.load("900 32px " + JSON.stringify(ref.font), "A名"));
        if (faces.length) return true;
      }
      if (ref.kind === "system" && win.ElitesandFontAssets?.isAssetId(ref.fontId)) {
        try {
          if (await deadline(run.signal, win.ElitesandFontAssets.load(ref.fontId))) return true;
        } catch (_) {
        }
      }
      return deadline(run.signal, new win.FontFace("inspection", "local(" + JSON.stringify(ref.font) + ")").load());
    }
    let src;
    if (ref.asset) src = run.host.media(ref.asset);
    else {
      const [tier, ix] = ref.source.split(":");
      if (!win.VARS?.[tier]?.[ix]) throw new Error("SOUND");
      src = new URL(win.__alertStage.sfxBase(tier, Number(ix)) + ".ogg", win.location.href).href;
    }
    const url = src && new URL(src, location.href);
    if (!url || url.origin !== location.origin) throw new Error("MEDIA");
    if (ref.kind === "font") return deadline(run.signal, new win.FontFace("inspection", "url(" + JSON.stringify(url.href) + ")").load());
    return wait(run.signal, 4500, (ok, fail) => {
      const el = win.document.createElement(ref.kind === "image" ? "img" : ref.kind);
      if (ref.kind === "image") el.onload = () => ok(true);
      else {
        el.muted = true;
        el.volume = 0;
        el.preload = "metadata";
        el.onloadedmetadata = () => ok(Number.isFinite(el.duration) ? el.duration : null);
      }
      el.onerror = () => fail(new Error("MEDIA"));
      el.src = url.href;
      return () => {
        el.onload = el.onerror = el.onloadedmetadata = null;
        el.removeAttribute("src");
        if (ref.kind !== "image") el.load();
      };
    });
  }
  async function inspectAssets(run) {
    const { design, report } = run;
    const cache = /* @__PURE__ */ new Map(), lengths = [];
    const jobs = resources(design);
    async function worker() {
      while (jobs.length && !run.signal.aborted) {
        const ref = jobs.shift();
        const id = [ref.kind, ref.asset || ref.source || ref.font, ref.fontId].join("/");
        if (!cache.has(id)) cache.set(id, inspectFile(run, ref));
        try {
          const data = await cache.get(id);
          if (ref.kind === "audio") lengths[ref.track] = data;
        } catch (e) {
          if (run.signal.aborted) return;
          const kind = ref.font || ref.kind === "font" ? "font" : ref.kind === "audio" ? "soundMissing" : "media";
          report.add(kind, ref, ref.font || ref.asset?.slice(0, 12) || ref.source, 3);
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
    const original = run.frame.contentWindow?.VARS?.[design.tier]?.[design.variant]?.dur;
    const { peak, overlap } = mix(design, lengths, run.volume, original);
    if (overlap) report.add("sounds", { key: "base", tab: "audio", track: overlap.ids.at(-1), at: overlap.at }, overlap.ids.map((n) => "#" + (n + 1)).join(" + "));
    if (peak && peak.sum >= 0.999) report.add("loud", { key: "base", tab: "audio", track: peak.ids[0], at: peak.at }, Math.round(peak.sum * 100) + "%", 2);
    run.peak = peak;
  }
  async function play(run, size, test, at, profile) {
    const win = run.frame.contentWindow;
    if (run.signal.aborted || !win?.__alertStage) throw new Error("STAGE");
    const d = run.design, id = "check-" + ++run.sequence;
    run.resize(size);
    const result = stageEvent(run, id, (e) => {
      if (e !== "MEDIA") run.report.add("render", { key: "base", at, size, test }, "", 3);
      else run.warnings = true;
    });
    win.__alertStage.play({
      ...run.inputs[test],
      id,
      tier: d.tier,
      variant: d.variant,
      eventType: d.event,
      design: d,
      lang: run.lang,
      titleOverride: run.title,
      frameAt: at,
      muted: true,
      volume: 0,
      preflight: profile
    });
    return result;
  }
  async function runCheck(run, progress) {
    const { signal, design, primary, head } = run;
    const frames = times(design, head), costs = /* @__PURE__ */ new Map(), summary = [];
    const plans = [...cases.map((test) => [primary, test]), ...sizes.filter((v) => v !== primary).map((v) => [v, "long"])];
    const total = 1 + plans.length + 3;
    let index = 0;
    const update = (label, size) => progress(++index, total, label, size);
    update("files");
    await inspectAssets(run);
    for (const [size, test] of plans) {
      if (signal.aborted) return;
      update(test, size);
      const probeApi = probe(run.report, costs, size, test);
      await play(run, size, test, head, probeApi);
      probeApi.captured(head);
      const row = { size, test, frames: 0, ms: 0, peak: 0 };
      const base = summary[0];
      const slow = base && base.ms / base.frames > 60;
      const sample = slow ? [.../* @__PURE__ */ new Set([design.duration * 0.25, design.duration * 0.75, base.at])].sort((a, b) => a - b) : frames;
      for (const t of sample) {
        if (signal.aborted) return;
        const before = performance.now();
        const done = probeApi.draw(t);
        if (done?.then) await deadline(signal, done);
        const elapsed = performance.now() - before;
        row.ms += elapsed;
        row.frames++;
        if (elapsed > row.peak) {
          row.peak = elapsed;
          row.at = t;
        }
        probeApi.check();
        if (performance.now() - run.yielded > 45) {
          await wait(signal, 6e3, (ok) => {
            const task = setTimeout(ok, 0);
            return () => clearTimeout(task);
          });
          run.yielded = performance.now();
        }
      }
      summary.push(row);
    }
    const burstStart = performance.now();
    for (const test of ["long", "anonymous", "large"]) {
      if (signal.aborted) return;
      update("burst", primary);
      await play(run, primary, test, head);
    }
    const burst = performance.now() - burstStart;
    const hot = [...costs.values()].sort((a, b) => b.sum - a.sum);
    if (run.warnings && !run.report.list().some((v) => ["media", "font", "soundMissing"].includes(v.kind))) {
      run.report.add("media", { key: "base", at: head }, "", 3);
    }
    return { summary, hot, burst };
  }
  function create(api) {
    const { dialog, text, button, t } = api;
    const tr = (v) => t(key(v));
    let modal, run;
    function stop() {
      if (!run) return;
      run.controller.abort();
      run.observer?.disconnect();
      run.frame.contentWindow?.__alertStage?.stop();
      run.frame.remove();
      run = null;
    }
    function destroy() {
      stop();
      if (!modal) return;
      modal.onclose = null;
      if (modal.open) modal.close();
      modal.remove();
      modal = null;
    }
    function open() {
      if (modal?.open) return;
      const state = api.read();
      if (!state.design || state.busy || state.drag) return;
      api.pause();
      const panel = modal = text(dialog, "dialog", "", "ad-confirm ad-preflight");
      panel.id = "ad-preflight";
      panel.setAttribute("aria-labelledby", "ad-pf-title");
      panel.oncancel = (e) => e.stopPropagation();
      panel.onkeydown = (e) => e.stopPropagation();
      panel.onclose = () => {
        if (modal === panel) destroy();
      };
      const top = text(panel, "div", "", "ad-pf-top");
      text(top, "strong", tr("title")).id = "ad-pf-title";
      text(top, "span", tr("silent"));
      const close = button(top, key("close"), destroy);
      close.id = "ad-pf-close";
      const grid = text(panel, "div", "", "ad-pf-grid");
      const preview = text(grid, "div", "", "ad-pf-left");
      const view = text(preview, "div", "", "ad-pf-view");
      const bar = text(preview, "div", "", "ad-pf-bar");
      function dropdown(id, label, list) {
        const select = text(bar, "select", "", "input");
        select.id = "ad-pf-" + id;
        select.setAttribute("aria-label", tr(label));
        for (const [i, name] of list.entries()) select.add(new Option(name, String(i)));
        return select;
      }
      const resolution = dropdown("resolution", "resolution", sizes.map(tag));
      const scenario = dropdown("scenario", "cases", cases.map(tr));
      const time = text(preview, "input", "", "ad-pf-time");
      time.id = "ad-pf-time";
      time.type = "range";
      time.min = 0;
      time.step = 0.01;
      time.setAttribute("aria-label", tr("previewTime"));
      const stats = text(preview, "div", "", "ad-pf-stats");
      const results = text(grid, "div", "", "ad-pf-results");
      results.id = "ad-pf-results";
      const footer = text(panel, "div", "", "ad-pf-footer");
      const status = text(footer, "span");
      status.id = "ad-pf-status";
      status.setAttribute("role", "status");
      const progress = text(footer, "progress");
      const again = button(footer, key("again"), start, true);
      again.id = "ad-pf-run";
      function busy(value) {
        resolution.disabled = scenario.disabled = time.disabled = again.disabled = value;
        panel.setAttribute("aria-busy", String(value));
        progress.hidden = !value;
      }
      const ms = (n) => (n < 0.1 ? "< 0.1" : n.toFixed(1)) + " ms";
      function jump(item) {
        destroy();
        api.show(item.key, item.tab || "style", item.at, item.track);
      }
      function link(container, item, headline, details) {
        const b = text(container, "button", "", "ad-pf-jump");
        b.type = "button";
        b.dataset.kind = item.kind || "cost";
        b.dataset.key = item.key;
        b.dataset.at = item.at;
        const label = item.track == null ? api.layerLabel(item.key) : tr("track") + " " + (item.track + 1);
        text(b, "strong", headline);
        text(b, "small", [label, item.at.toFixed(2) + " s", details].filter(Boolean).join(" · "));
        b.title = tr("jump") + " · " + label;
        b.onclick = () => jump(item);
      }
      function summary(r, { summary: summary2, hot, burst }) {
        const total = summary2.reduce((n, v) => n + v.frames, 0);
        const sum = summary2.reduce((n, v) => n + v.ms, 0);
        const worst = summary2.reduce((a, b) => a.peak > b.peak ? a : b);
        if (sum / total > 1e3 / 60) r.report.add("slow", hot[0] || worst, ms(sum / total), 2);
        const list = r.report.list();
        results.replaceChildren();
        text(results, "h4", list.length ? tr("review") + " · " + list.length : tr("clear"));
        const rows = text(results, "div", "", "ad-pf-rows");
        let index = 0;
        function more() {
          for (const item of list.slice(index, index + 30)) {
            const why = [
              item.detail,
              item.other == null ? "" : api.layerLabel(item.other),
              item.test ? tr(item.test) : "",
              item.size ? tag(item.size) : ""
            ].filter(Boolean);
            link(rows, item, tr(item.kind), why.join(" · "));
          }
          index += 30;
          if (index < list.length) {
            const next = button(rows, key("more"), () => {
              next.remove();
              more();
            });
          }
        }
        more();
        text(results, "h4", tr("cost"));
        for (const item of hot.slice(0, 3)) {
          link(
            results,
            item,
            (item.group ? tr("batch") + " · " : "") + ms(item.sum) + " " + tr("total"),
            tr("max") + " " + ms(item.max) + " · " + tr(item.test)
          );
        }
        if (!hot.length) text(results, "small", tr("fast"));
        text(results, "small", tr("scope"));
        stats.replaceChildren();
        function metric(title, value) {
          const row = text(stats, "div");
          text(row, "span", tr(title));
          text(row, "strong", value);
        }
        metric("time", ms(sum / total) + " / " + ms(worst.peak));
        metric("burst", ms(burst));
        metric("queue", (3 * r.design.duration).toFixed(1) + " s");
        metric("gain", r.peak ? Math.round(r.peak.sum * 100) + "%" : "0%");
        const details = text(stats, "details");
        text(details, "summary", tr("measurements"));
        for (const row of summary2) {
          text(details, "small", tag(row.size) + " · " + tr(row.test) + " · " + ms(row.ms / row.frames) + " × " + row.frames);
        }
        status.textContent = total + " " + tr("frames") + " · " + tr("jump");
      }
      async function previewSample() {
        const r = run;
        if (!r || again.disabled) return;
        busy(true);
        progress.hidden = true;
        try {
          await play(r, sizes[resolution.selectedIndex], cases[scenario.selectedIndex], Number(time.value));
        } catch (_) {
          if (run === r) status.textContent = tr("failed");
        } finally {
          if (run === r) busy(false);
        }
      }
      resolution.onchange = scenario.onchange = time.onchange = previewSample;
      async function start() {
        stop();
        panel.dataset.state = "running";
        busy(true);
        stats.replaceChildren();
        results.replaceChildren();
        text(results, "h4", tr("scanning"));
        text(results, "small", tr("scope"));
        status.textContent = tr("loading");
        progress.removeAttribute("value");
        const controller = new AbortController();
        const frame = text(view, "iframe");
        frame.id = "ad-pf-stage";
        frame.setAttribute("allow", "autoplay 'none'");
        frame.setAttribute("title", tr("silent"));
        frame.tabIndex = -1;
        const r = run = { controller, signal: controller.signal, frame, host: api.host, sequence: 0, report: issues() };
        try {
          const data = api.read();
          const d = D.normalize(data.design, data.catalog);
          const primary = sizes[resolution.selectedIndex];
          const head = clamp(data.playhead > 0.05 ? data.playhead : d.duration / 2, d.duration);
          Object.assign(r, {
            design: d,
            primary,
            head,
            inputs: scenarios(d, api.testValues()),
            volume: data.volume ?? 100,
            lang: window.I18n?.current?.() || "zh-TW",
            title: d.event === "follow" && !d.eventCopy ? t("alertShow.followTitle") : "",
            yielded: performance.now()
          });
          time.max = d.duration - 1e-3;
          time.value = head;
          let current;
          r.resize = ([w, h]) => {
            current = [w, h];
            frame.style.width = w + "px";
            frame.style.height = h + "px";
            frame.style.transform = "translate(-50%, -50%) scale(" + Math.min(view.clientWidth / w, view.clientHeight / h) + ")";
            void frame.offsetWidth;
          };
          r.resize(primary);
          r.observer = new ResizeObserver(() => r.resize(current));
          r.observer.observe(view);
          const url = new URL(api.el("frame").src, document.baseURI);
          if (url.origin !== location.origin) throw new Error("ORIGIN");
          url.search = "?mute=1&boards=child";
          const ready = stageEvent(r);
          frame.src = url.href;
          await ready;
          frame.contentDocument.documentElement.style.colorScheme = "normal";
          if (data.character) await frame.contentWindow.__alertStage.applyCharacter(data.character);
          const outcome = await runCheck(r, (n, count, label, size) => {
            progress.max = count;
            progress.value = n;
            status.textContent = [tr(label), size ? tag(size) : "", n + " / " + count].filter(Boolean).join(" · ");
          });
          if (r !== run) return;
          await play(r, primary, cases[scenario.selectedIndex], head);
          if (r !== run) return;
          summary(r, outcome);
          panel.dataset.state = "done";
        } catch (_) {
          if (r !== run) return;
          stop();
          results.replaceChildren();
          text(results, "h4", tr("failed"));
          status.textContent = tr("retry");
          panel.dataset.state = "failed";
        } finally {
          if (panel === modal && (!run || run === r)) busy(false);
        }
      }
      panel.showModal();
      start();
    }
    return { open, destroy };
  }
  return { create, scenarios, times, resources, mix, project, textBounds, intersection, issues };
});

;
// js/alert-timeline.js
(function() {
  "use strict";
  const D = window.AlertDesign, S = window.AlertStudio, M = window.AlertMotion, Signals = window.AlertSignals;
  const key = (k) => "alertDesign.time." + k, tr = (k) => I18n.t(key(k));
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), round = (n) => Math.round(n * 100) / 100;
  function create(api) {
    const { el, text, input, button, read, tracks, seek, dialog, changed, status, locked, desk } = api;
    const bar = el("timebar"), list = el("tracks"), doc = () => read().design, len = () => doc().duration;
    let zoom = 1, lo = 0, hi = null, snap = true, board, axis, selected = /* @__PURE__ */ new Set(), expanded = /* @__PURE__ */ new Set(), dots = [], clipboard, points = [], pendingX = 0, pendingTop = 0;
    const cache = /* @__PURE__ */ new Map();
    const range = () => [clamp(lo, 0, len() - 0.01), clamp(hi ?? len(), Math.min(len(), lo + 0.01), len())];
    const pct = (t) => 100 * t / len() + "%";
    const label = (b, k) => {
      b.title = tr(k);
      b.setAttribute("aria-label", tr(k));
      return b;
    };
    function tool(k, icon, action) {
      const b = button(bar, key(k), action);
      b.id = "ad-time-" + k;
      if (icon) b.textContent = icon;
      label(b, k);
      bar.insertBefore(b, el("meter"));
      return b;
    }
    function panel(k) {
      const modal = text(dialog, "dialog", "", "ad-confirm ad-time-menu");
      modal.onclose = () => modal.remove();
      text(modal, "h4", tr(k));
      modal.onkeydown = (e) => e.stopPropagation();
      modal.showModal();
      return modal;
    }
    function number(parent, k, value, max) {
      const row2 = text(parent, "label", "", "ad-row");
      text(row2, "span", tr(k));
      const n = input(row2, "number", value, tr(k));
      Object.assign(n, { step: 0.01, min: 0, max, required: true });
      return n;
    }
    function warning(parent) {
      const note = text(parent, "p", "", "ad-note ad-error");
      note.hidden = true;
      note.setAttribute("role", "alert");
      return (msg) => {
        note.textContent = msg;
        note.hidden = !msg;
      };
    }
    function work() {
      const m = panel("range"), [a, b] = range();
      const start = number(m, "workIn", a, len()), end = number(m, "workOut", b, len());
      start.id = "ad-range-in";
      end.id = "ad-range-out";
      const warn = warning(m);
      m.oninput = () => warn("");
      const actions = text(m, "div", "", "ad-actions");
      button(actions, key("reset"), () => {
        lo = 0;
        hi = null;
        tracks();
        m.close();
      });
      button(actions, "common.cancel", () => m.close());
      button(actions, "common.confirm", () => {
        if (!start.reportValidity() || !end.reportValidity()) return;
        if (+end.value <= +start.value) {
          warn(tr("invalidRange"));
          end.focus();
          return;
        }
        lo = +start.value;
        hi = +end.value;
        tracks();
        seek(lo);
        m.close();
      }, true);
    }
    function marker(mark) {
      const m = panel("marker");
      const at = number(m, "at", round(mark?.at ?? read().playhead), len());
      const name = input(m, "text", mark?.label || "", tr("marker"));
      name.id = "ad-marker-label";
      name.placeholder = tr("marker");
      name.maxLength = 48;
      const warn = warning(m);
      const actions = text(m, "div", "", "ad-actions");
      const save = (remove) => {
        if (!remove && !at.reportValidity()) return;
        const next = (doc().markers || []).filter((x) => x !== mark);
        if (!remove) {
          if (next.length >= D.maxMarkers) return warn(I18n.t(key("markerLimit"), { max: D.maxMarkers }));
          next.push({ at: +at.value, label: name.value.trim() });
        }
        if (next.length) doc().markers = next.sort((a, b) => a.at - b.at);
        else delete doc().markers;
        m.close();
        changed(true);
      };
      if (mark) button(actions, "common.delete", () => save(true));
      button(actions, "common.cancel", () => m.close());
      button(actions, "common.confirm", () => save(false), true);
      name.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          save(false);
        }
      };
      name.focus();
    }
    function magnify(n, x) {
      if (!board) return;
      const at = x ?? read().playhead / len() * axis.clientWidth - list.scrollLeft;
      const pin = clamp(at, 0, list.clientWidth * 0.65);
      const t = x == null ? read().playhead / len() : (list.scrollLeft + x) / Math.max(1, axis.clientWidth);
      zoom = clamp(n, 1, 128);
      size();
      list.scrollLeft = t * axis.clientWidth - pin;
    }
    const minus = tool("zoomOut", "−", () => magnify(zoom / 2));
    const fit = tool("fit", "1×", () => magnify(1));
    const plus = tool("zoomIn", "+", () => magnify(zoom * 2));
    const workButton = tool("range", "", work);
    tool("marker", "+ " + tr("marker"), () => marker());
    const snapButton = tool("snap", "", () => {
      snap = !snap;
      snapButton.setAttribute("aria-pressed", String(snap));
    });
    snapButton.setAttribute("aria-pressed", "true");
    const retime = tool("retime", "", editKeys);
    retime.hidden = true;
    function size() {
      if (!board || !list.clientWidth || !doc()) return;
      const label2 = clamp(list.clientWidth * 0.22, 96, 174), width = Math.max(50, list.clientWidth - label2 - 16);
      board.style.setProperty("--ad-label", label2 + "px");
      board.style.width = label2 + 16 + Math.round(width * zoom) + "px";
      minus.disabled = zoom === 1;
      plus.disabled = zoom === 128;
      fit.textContent = zoom + "×";
      axis.replaceChildren();
      const pixels = width * zoom / len();
      const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((v) => v * pixels >= 56) || 300;
      const left = Math.max(0, Math.floor(list.scrollLeft / pixels / step) - 1);
      const right = Math.ceil((list.scrollLeft + list.clientWidth) / pixels / step) + 1;
      for (let i = left; i < right && i * step <= len(); i++) {
        const tick = text(axis, "span", round(i * step) + "s");
        tick.style.left = pct(i * step);
      }
      const [a, b] = range();
      workButton.setAttribute("aria-pressed", String(a > 0 || b < len()));
      workButton.title = tr("range") + "  " + a + " – " + b + " s";
      board.style.setProperty("--ad-lo", pct(a));
      board.style.setProperty("--ad-hi", pct(b));
      for (const m of doc().markers || []) {
        const pin = text(axis, "button", m.label || "◆", "ad-marker");
        pin.type = "button";
        pin.style.left = pct(m.at);
        pin.title = m.label + " " + m.at + "s · " + tr("editMarker");
        pin.onclick = () => seek(m.at);
        pin.ondblclick = () => marker(m);
        pin.oncontextmenu = (e) => {
          e.preventDefault();
          marker(m);
        };
        pin.onkeydown = (e) => {
          if (e.key === "Enter") marker(m);
        };
      }
    }
    let lastX = 0;
    const scrolled = () => {
      if (board && lastX !== list.scrollLeft) {
        lastX = list.scrollLeft;
        size();
      }
    };
    const wheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        magnify(zoom * (e.deltaY > 0 ? 0.5 : 2), e.clientX - axis.getBoundingClientRect().left - list.scrollLeft);
      }
    };
    list.addEventListener("scroll", scrolled);
    list.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(() => size());
    resize.observe(list);
    function magnet(t, e, omit) {
      if (snap && !e?.altKey) {
        let distance = 6 * len() / Math.max(1, axis.clientWidth), best;
        for (const group of [range(), [read().playhead], points]) for (const p of group) {
          const v = typeof p === "number" ? p : p.at;
          if (omit?.has(p) || Math.abs(t - v) >= distance) continue;
          distance = Math.abs(t - v);
          best = v;
        }
        t = best ?? Math.round(t * desk.fps()) / desk.fps();
      }
      return round(clamp(t, 0, len()));
    }
    let header;
    const toggles = /* @__PURE__ */ new Map();
    let stripColor;
    function begin(container) {
      stripColor = null;
      board = container;
      dots = [];
      points = [...doc().markers || []];
      const ruler = text(board, "div", "", "ad-track ad-axis-head");
      const head = text(ruler, "button", tr("tracks"));
      header = head;
      toggles.clear();
      head.type = "button";
      head.title = tr("expand");
      head.onclick = () => {
        const close = [...toggles.values()].some(Boolean);
        for (const id of toggles.keys()) {
          if (close) {
            expanded.delete(id);
            collapsed.add(id);
          } else {
            expanded.add(id);
            collapsed.delete(id);
          }
        }
        tracks();
      };
      axis = text(ruler, "div", "", "ad-axis");
      axis.onpointerdown = (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        axis.setPointerCapture(e.pointerId);
        const box = axis.getBoundingClientRect();
        const scrub = (ev) => seek(magnet((ev.clientX - box.left) * len() / box.width, ev));
        axis.onpointermove = scrub;
        axis.onlostpointercapture = () => {
          axis.onpointermove = null;
        };
        scrub(e);
      };
      size();
      if (pendingX != null) {
        list.scrollLeft = pendingX;
        pendingX = null;
      }
    }
    function finish(top) {
      header.disabled = !toggles.size;
      header.setAttribute("aria-expanded", String([...toggles.values()].some(Boolean)));
      const live = new Set(dots.map((d) => d.k));
      selected = new Set([...selected].filter((k) => live.has(k)));
      paint();
      list.scrollTop = pendingTop ?? top;
      pendingTop = null;
    }
    function paint() {
      for (const d of dots) d.dot.classList.toggle("ad-key-picked", selected.has(d.k));
      retime.hidden = !selected.size;
      retime.textContent = selected.size + " · " + tr("retime");
    }
    function clear() {
      if (selected.size) {
        selected.clear();
        paint();
      }
    }
    function outside(e) {
      if (!list.contains(e.target) && !bar.contains(e.target) && !e.target.closest("dialog.ad-confirm,#ad-player,#ad-props")) clear();
    }
    dialog.addEventListener("pointerdown", outside, true);
    function marquee(e) {
      if (e.button !== 0 || !e.isPrimary || e.target.closest(".ad-key,.ad-track-name")) return;
      const lane = e.target.closest(".ad-track")?.querySelector(".ad-lane");
      if (!lane || e.clientX < lane.getBoundingClientRect().left) return;
      if (e.target.closest(".ad-bar") && !e.shiftKey) return;
      e.preventDefault();
      const prev = e.shiftKey ? new Set(selected) : /* @__PURE__ */ new Set();
      let rect, items;
      const move = (m) => {
        if (!rect && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
        if (!rect) {
          rect = text(dialog, "div", "", "ad-key-box");
          items = dots.filter((d) => !d.dot.closest("[hidden]") && !locked(d.item)).map((d) => [d, d.dot.getBoundingClientRect()]);
        }
        const x = Math.min(m.clientX, e.clientX), y = Math.min(m.clientY, e.clientY), w = Math.abs(m.clientX - e.clientX), h = Math.abs(m.clientY - e.clientY);
        Object.assign(rect.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
        selected = new Set(prev);
        for (const [d, r] of items) if (r.left <= x + w && r.right >= x && r.top <= y + h && r.bottom >= y) selected.add(d.k);
        paint();
      };
      lane.setPointerCapture(e.pointerId);
      lane.onpointermove = move;
      lane.onlostpointercapture = () => {
        lane.onpointermove = null;
        if (rect) {
          rect.remove();
          lane.addEventListener("click", (ev) => ev.stopImmediatePropagation(), { capture: true, once: true });
          setTimeout(() => {
            if (lane.isConnected) tracks();
          }, 0);
        } else if (!e.shiftKey) clear();
      };
      if (e.shiftKey) e.stopPropagation();
    }
    list.addEventListener("pointerdown", marquee, true);
    const picks = () => dots.filter((d) => selected.has(d.k) && !locked(d.item));
    function shift(entries, delta, scale = 1, pivot = Math.min(...entries.map((d) => d.k.at)), apply = true) {
      const map = /* @__PURE__ */ new Map(), taken = /* @__PURE__ */ new Map();
      for (const d of entries) {
        const at = round(pivot + (d.k.at - pivot) * scale + delta);
        if (at < 0 || at > len() || !Number.isFinite(at) || scale <= 0) return false;
        if (!taken.has(d.frames)) taken.set(d.frames, new Set(d.frames.filter((f) => !selected.has(f)).map((k) => round(k.at))));
        const times = taken.get(d.frames);
        if (times.has(at)) return false;
        times.add(at);
        map.set(d, at);
      }
      if (apply) {
        for (const [d, t] of map) d.k.at = t;
        for (const frames of taken.keys()) frames.sort((a, b) => a.at - b.at);
        changed(true);
      } else for (const [d, t] of map) {
        d.dot.style.left = pct(t);
        d.dot.dataset.time = t.toFixed(2);
      }
      return true;
    }
    function editKeys() {
      const list2 = picks();
      if (!list2.length) return;
      const m = panel("retime"), first = Math.min(...list2.map((d) => d.k.at));
      const time = number(m, "at", first, len()), scale = number(m, "scale", 100, 1e4);
      scale.min = 1;
      scale.id = "ad-key-scale";
      scale.disabled = list2.length === 1;
      const note = text(m, "p", tr("hint"), "ad-note");
      const commands = text(m, "div", "", "ad-actions");
      for (const k of ["copy", "cut", "paste", "remove"]) {
        const action = button(commands, key(k), () => {
          m.close();
          shortcut(k);
        });
        action.disabled = k === "paste" && !clipboard;
      }
      button(commands, "common.cancel", () => m.close());
      button(commands, "common.confirm", () => {
        if (!time.reportValidity() || !scale.reportValidity()) return;
        if (shift(list2, +time.value - first, +scale.value / 100, first)) m.close();
        else note.textContent = tr("collision");
      }, true);
    }
    function paste() {
      const { selected: target, playhead, design, tab } = read(), copy = structuredClone(design);
      const single = new Set(clipboard.map((d) => d.key)).size === 1;
      const first = Math.min(...clipboard.map((d) => d.k.at));
      const from = clipboard[0].key;
      for (const d of clipboard) {
        const sound = String(d.key).startsWith("sound");
        const id = single && Number.isInteger(target) && Number.isInteger(from) ? target : d.key;
        const layer = sound ? S.audio(copy)[single && tab === "audio" ? S.sound() : +String(id).slice(5) || 0] : Number.isInteger(id) ? copy.layers[id] : copy[id] || copy.pieces[id];
        if (!layer || locked(layer) || d.path && M.get(layer, d.path) == null && !["anchorX", "anchorY", "distance", "groupScale"].includes(d.path)) return false;
        const frames = d.path ? (layer.tracks ||= {})[d.path] ||= [] : sound ? layer.envelope ||= [] : layer.frames;
        const at = round(playhead + d.k.at - first);
        if (!frames || at > len() || frames.length >= D.maxFrames || frames.some((k) => round(k.at) === at)) return false;
        frames.push({ ...structuredClone(d.k), at });
        frames.sort((a, b) => a.at - b.at);
      }
      try {
        api.commit(copy);
      } catch {
        return false;
      }
      clear();
      return true;
    }
    function shortcut(cmd) {
      const at = round(read().playhead);
      if (cmd === "workIn") {
        lo = Math.min(len() - 0.01, at);
        if (hi != null && hi <= lo) hi = null;
        tracks();
        return true;
      }
      if (cmd === "workOut") {
        hi = Math.max(0.01, at);
        if (lo >= hi) lo = 0;
        tracks();
        return true;
      }
      if (cmd === "marker") {
        marker();
        return true;
      }
      if (cmd === "zoomIn" || cmd === "zoomOut") {
        magnify(zoom * (cmd === "zoomIn" ? 2 : 0.5));
        return true;
      }
      if (cmd === "escape") clipboard = null;
      if (cmd === "paste" && clipboard) {
        if (!paste()) status(tr("collision"), true);
        return true;
      }
      if (!selected.size) return false;
      if (cmd === "escape") {
        clear();
        return true;
      }
      if (!["remove", "copy", "cut", "all", "clone"].includes(cmd)) return false;
      const chosen = picks();
      if (cmd === "all") {
        for (const d of dots) if (!locked(d.item) && !d.dot.closest("[hidden]")) selected.add(d.k);
        paint();
        return true;
      }
      if (!chosen.length) return true;
      if (cmd !== "remove") clipboard = chosen.map((d) => ({ key: d.key, path: d.path, k: structuredClone(d.k) }));
      if (cmd === "clone" && !paste()) status(tr("collision"), true);
      if (cmd === "remove" || cmd === "cut") {
        for (const d of chosen) {
          d.frames.splice(d.frames.indexOf(d.k), 1);
          if (!d.frames.length && d.path) delete d.item.tracks[d.path];
        }
        clear();
        changed(true);
      }
      return true;
    }
    function draw(lane, frames, item, id, path, title, choose, dense) {
      points.push(...frames);
      if (dense && frames.length) {
        const strip = text(lane, "canvas", "", "ad-key-strip");
        strip.width = 600;
        strip.height = 10;
        const ctx = strip.getContext("2d");
        stripColor ??= getComputedStyle(board).getPropertyValue("--text-dim");
        ctx.fillStyle = stripColor;
        for (const k of frames) ctx.fillRect(k.at * 600 / len(), 3, 2, 4);
        return;
      }
      for (const k of frames) {
        const dot = text(lane, "button", "", "ad-key");
        dot.type = "button";
        dot.title = title + " · " + k.at.toFixed(2) + " s";
        dot.setAttribute("aria-label", dot.title);
        dot.style.left = pct(k.at);
        const d = { dot, k, frames, item, key: id, path };
        dots.push(d);
        let dragged = false;
        dot.onclick = (e) => {
          e.stopPropagation();
          if (dragged) {
            dragged = false;
            return;
          }
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            if (selected.has(k)) selected.delete(k);
            else if (!locked(item)) selected.add(k);
            paint();
            return;
          }
          selected = new Set(locked(item) ? [] : [k]);
          choose();
          seek(k.at);
          paint();
        };
        dot.onpointerdown = (e) => {
          if (e.button !== 0 || locked(item) || !e.isPrimary) return;
          dragged = false;
          dot.setPointerCapture(e.pointerId);
          let group, delta = 0, scale = 1, pivot, ok = false;
          const width = lane.getBoundingClientRect().width;
          dot.onpointermove = (m) => {
            if (!dragged && Math.abs(m.clientX - e.clientX) < 3) return;
            if (!dragged) {
              dragged = true;
              if (!selected.has(k)) {
                if (!e.shiftKey) selected.clear();
                selected.add(k);
              }
              group = picks();
              paint();
              const times = group.map((d2) => d2.k.at), min = Math.min(...times), max = Math.max(...times);
              pivot = k.at === min ? max : min;
            }
            const target = magnet(k.at + (m.clientX - e.clientX) * len() / width, m, selected);
            if (e.altKey && pivot !== k.at) scale = (target - pivot) / (k.at - pivot);
            else delta = target - k.at;
            ok = shift(group, delta, scale, pivot, false);
            dot.classList.toggle("ad-collision", !ok);
          };
          dot.onpointercancel = () => {
            dragged = false;
            tracks();
          };
          dot.onlostpointercapture = () => {
            dot.onpointermove = null;
            if (!dragged) return;
            if (ok) {
              const at = round(pivot + (k.at - pivot) * scale + delta);
              shift(group, delta, scale, pivot);
              seek(at);
            } else {
              tracks();
              status(tr("collision"), true);
            }
          };
        };
      }
    }
    function row({ r, lane, item, frames, id, label: label2, choose, dense, audio, props }) {
      points.push(item.delay || 0, item.end || len());
      if (audio && item.enabled) waveform(lane, item);
      draw(lane, frames, item, id, null, label2.textContent, choose, dense);
      if (!props) return;
      const side = text(r, "div", "", "ad-track-name");
      r.prepend(side);
      const open = expanded.has(id) || read().tab === "animate" && read().selected === id && !collapsed.has(id);
      toggles.set(id, open);
      const toggle = text(side, "button", open ? "▾" : "▸");
      toggle.type = "button";
      toggle.className = "ad-expand";
      label2.title = label2.textContent;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.title = tr("expand");
      toggle.setAttribute("aria-label", tr("expand") + " · " + label2.textContent);
      side.append(label2);
      toggle.onclick = () => {
        if (open) {
          expanded.delete(id);
          collapsed.add(id);
        } else {
          expanded.add(id);
          collapsed.delete(id);
        }
        tracks();
      };
      if (!open) return;
      const names = /* @__PURE__ */ new Set([...Object.keys(item.tracks || {}), "x", "y", "groupScale", "angle", "opacity"]);
      if (read().selected === id && read().tab === "animate") names.add(S.track());
      for (const path of names) {
        const list2 = item.tracks?.[path] || [];
        const title = path === "groupScale" ? api.t("alertDesign.signal.groupScale") : S.labelOf(item, path);
        const track = text(board, "div", "", "ad-track ad-subtrack");
        if (Number.isInteger(id)) track.dataset.custom = id;
        track.dataset.path = path;
        const name = text(track, "button", (list2.length ? "◆ " : "＋ ") + title);
        name.title = title;
        name.type = "button";
        const pick = () => {
          expanded.add(id);
          S.setTrack(path);
          api.property(id);
        };
        name.onclick = pick;
        const sub = text(track, "div", "", "ad-lane");
        sub.classList.toggle("current", read().selected === id && read().tab === "animate" && path === S.track());
        sub.onclick = (e) => {
          const box = sub.getBoundingClientRect();
          const at = magnet((e.clientX - box.left) / box.width * len(), e);
          clear();
          pick();
          seek(at);
        };
        draw(sub, list2, item, id, path, title, pick, dense && read().selected !== id);
      }
    }
    const collapsed = /* @__PURE__ */ new Set();
    async function waveform(lane, sound) {
      const id = Signals.inputId(doc(), sound), canvas = text(lane, "canvas", "", "ad-audio-wave");
      const duration = len(), frame = el("frame");
      const preset = frame.contentWindow?.VARS?.[doc().tier]?.[doc().variant];
      const rate = !sound.asset && !sound.source ? clamp((preset?.dur || duration) / duration, 0.25, 4) : 1;
      let wave = sound.wave?.id === id ? sound.wave : null;
      try {
        if (!wave) {
          if (!cache.has(id)) {
            const [tier, ix] = id.split(":");
            if (!sound.asset && !frame.contentWindow?.__alertStage) return;
            const url = sound.asset ? api.host.media(sound.asset) : new URL(frame.contentWindow.__alertStage.sfxBase(tier, +ix) + ".ogg", frame.src).href;
            if (cache.size >= 24) cache.delete(cache.keys().next().value);
            cache.set(id, fetch(url).then(async (res) => {
              if (!res.ok) return;
              const bytes = await res.arrayBuffer();
              if (bytes.byteLength > 32 * 1024 * 1024) return;
              return Signals.envelope(await new OfflineAudioContext(1, 1, 16e3).decodeAudioData(bytes));
            }).catch(() => null));
          }
          wave = await cache.get(id);
        }
        if (!canvas.isConnected || !wave) return;
        const ctx = canvas.getContext("2d");
        canvas.width = 1600;
        canvas.height = 24;
        ctx.fillStyle = getComputedStyle(canvas).color;
        for (let i = 0; i < canvas.width; i++) {
          const t = i * duration / canvas.width, local = (t - sound.delay) * rate + (sound.offset || 0);
          if (t < sound.delay || sound.end > sound.delay && t >= sound.end || !sound.loop && local >= wave.seconds) continue;
          const h = wave.data[Math.floor(local % wave.seconds * Signals.fps)] / 255 * 22;
          ctx.fillRect(i, 12 - h / 2, 1, h);
        }
      } catch {
        canvas.remove();
      }
    }
    function reset(view = {}) {
      selected.clear();
      collapsed.clear();
      expanded = new Set(view?.expanded || []);
      for (const id of view?.collapsed || []) collapsed.add(id);
      zoom = view?.zoom || 1;
      lo = view?.lo || 0;
      hi = view?.hi ?? null;
      pendingX = view?.scroll || 0;
      pendingTop = view?.top || 0;
      clipboard = null;
    }
    function capture() {
      return { zoom, lo, hi, expanded: [...expanded], collapsed: [...collapsed], scroll: list.scrollLeft, top: list.scrollTop };
    }
    function follow(time) {
      if (zoom === 1 || !axis) return;
      const x = axis.clientWidth * time / len(), w = list.clientWidth - axis.offsetLeft - 8;
      if (x < list.scrollLeft || x > list.scrollLeft + w) list.scrollLeft = Math.max(0, x - w * 0.15);
    }
    function destroy() {
      resize.disconnect();
      cache.clear();
      dialog.removeEventListener("pointerdown", outside, true);
      list.removeEventListener("pointerdown", marquee, true);
      list.removeEventListener("wheel", wheel);
      list.removeEventListener("scroll", scrolled);
    }
    return { begin, finish, range, magnet, row, clear, shortcut, reset, capture, destroy, follow, dropClipboard: () => {
      clipboard = null;
    } };
  }
  window.AlertTimeline = { create };
})();

;
// js/alert-layer-tools.js
(function() {
  "use strict";
  const D = window.AlertDesign, key = (k) => "alertDesign.layersUI." + k, tr = (k) => I18n.t(key(k));
  const formats = { image: ["png", "webp", "gif", "jpg"], video: ["webm"], audio: ["mp3", "wav", "ogg"], font: ["ttf", "woff2"] };
  const kind = (id) => Object.keys(formats).find((k) => formats[k].includes(id.split(".").pop()));
  function create(api) {
    const { el, read, dialog, text, button, input, workspace, changed, status, filterLayers, point, locked } = api;
    let dragging = null, mode = "", collapsed = /* @__PURE__ */ new Set(), lastFolder;
    const menu = el("batch"), previousChange = menu.onchange;
    const ids = () => workspace.keys().filter((i) => !locked(point(i)));
    const folders = () => [...new Set(read().design.layers.map((l) => l.folder).filter(Boolean))];
    const invalid = () => status(tr("incompatible"), true);
    function modal(k) {
      const m = text(dialog, "dialog", "", "ad-confirm ad-layer-dialog");
      m.onclose = () => m.remove();
      m.onkeydown = (e) => e.stopPropagation();
      const head = text(m, "div", "", "ad-row");
      text(head, "h3", tr(k));
      button(head, "common.close", () => m.close());
      m.showModal();
      return m;
    }
    function nameDialog(k, initial, go) {
      const m = modal(k);
      const field = input(m, "text", initial, tr(k));
      field.maxLength = 36;
      field.id = "ad-layer-new-name";
      if (k === "rename" || k === "folder") text(m, "small", tr(k === "folder" ? "folderHint" : "hint"), "ad-note");
      if (k === "folder" && folders().length) {
        const names = text(m, "select", "", "input");
        api.options(names, [["", tr("existing")], ...folders().map((f) => [f, f])], "");
        names.onchange = () => {
          field.value = names.value;
        };
      }
      const submit = () => {
        m.close();
        go(field.value.trim());
      };
      field.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submit();
        }
      };
      button(m, "common.confirm", submit, true);
      field.focus();
      field.select();
    }
    function rename() {
      const keys = ids().reverse();
      if (!keys.length) return invalid();
      nameDialog("rename", keys.length === 1 ? api.layerLabel(keys[0]) : tr("default") + " ##", (name) => {
        keys.forEach((i, j) => {
          const prev = api.layerLabel(i);
          const value = name.replace(/#+/g, (s) => String(j + 1).padStart(s.length, "0")).replaceAll("{old}", () => prev);
          point(i).label = (value + (keys.length > 1 && name && !name.includes("#") && !name.includes("{old}") ? " " + (j + 1) : "")).slice(0, 36);
        });
        changed(true);
      });
    }
    function folder() {
      const keys = ids();
      if (!keys.length) return invalid();
      nameDialog("folder", point(keys[0]).folder || "", (name) => {
        for (const i of keys) {
          if (name) point(i).folder = name;
          else delete point(i).folder;
        }
        collapsed.delete(name);
        mode = "";
        changed(true);
      });
    }
    function group() {
      const { design } = read(), layers = design.layers, root = window.AlertEdits.collect(design, ids()).roots;
      if (!root.length || layers.length >= D.maxLayers) return invalid();
      const front = layers[root.at(-1)], paint = front.effect === "paint";
      if (!root.every((i) => layers[i].inside === front.inside && layers[i].behind === front.behind && layers[i].effect === "paint" === paint)) return invalid();
      const parent = api.owner(front);
      const frame = D.layer({
        type: "effect",
        effect: paint ? "paint" : "group",
        brush: paint ? { kind: "group" } : void 0,
        label: tr("defaultGroup"),
        group: api.nextGroup(),
        behind: front.behind,
        inside: front.inside,
        x: paint ? 0 : 960,
        y: paint ? 0 : 540,
        w: 1920,
        h: 1080,
        enter: "none",
        exit: "none"
      }, design.duration);
      if (!D.isFrame(frame) || parent && !api.canContain(parent, frame) || !root.every((i) => api.canContain(frame, layers[i]))) return invalid();
      const draft = structuredClone(design);
      for (const i of root) draft.layers[i].inside = frame.group;
      const index = root.at(-1) + 1;
      draft.layers.splice(index, 0, frame);
      try {
        api.commit(draft, [index]);
      } catch {
        invalid();
      }
    }
    function ungroup() {
      const { design, selected } = read(), frame = point(selected);
      if (!D.isFrame(frame) || locked(frame)) return invalid();
      const children = design.layers.filter((l) => l.inside === frame.group);
      if (children.some(locked)) return invalid();
      for (const child of children) api.mount(child, api.owner(frame), true);
      design.layers.splice(selected, 1);
      if (frame.uid) design.cues = design.cues.filter((c) => c.source !== frame.uid);
      for (const l of design.layers) if (l.follow && l.follow.source === frame.uid) delete l.follow;
      workspace.reset();
      api.select(children.length ? design.layers.indexOf(children[0]) : "base", false);
      changed(true);
    }
    function filter(value) {
      mode = value;
      menu.value = value;
      menu.classList.toggle("ad-filter-on", !!value);
      filterLayers();
    }
    function clear() {
      mode = "";
      collapsed.clear();
      menu.value = "";
      menu.classList.remove("ad-filter-on");
    }
    function hidden(l, i, query) {
      if (!query && collapsed.has(l.folder)) return true;
      if (mode === "animated") return !(l.frames.length || l.tracks && Object.keys(l.tracks).length || l.enter !== "none" || l.exit !== "none" || l.drivers?.length || l.follow || l.path || l.mask?.frames?.length || l.stack?.length || l.brush || l.type === "video");
      if (mode === "selected") return !(read().selected === i || workspace.chosen(i));
      if (mode.startsWith("folder:")) return l.folder !== mode.slice(7);
      return false;
    }
    function begin() {
      lastFolder = "";
      const group2 = menu.querySelector("optgroup");
      group2?.remove();
      const names = folders();
      if (names.length) {
        const list = text(menu, "optgroup");
        list.label = tr("folder");
        for (const name of names) list.append(new Option(name, "folder:" + name));
      }
      if (mode.startsWith("folder:") && !names.includes(mode.slice(7))) mode = "";
      menu.value = mode;
      menu.classList.toggle("ad-filter-on", !!mode);
    }
    function drop(i, above) {
      if (!dragging || dragging.includes(i) || locked(point(i))) return;
      const { design } = read(), ref = point(i), layers = design.layers;
      if (dragging.some((k) => point(k).inside !== ref.inside || !ref.inside && point(k).behind !== ref.behind || locked(point(k)))) return invalid();
      const moving = dragging.map(point);
      const rest = layers.filter((l) => !moving.includes(l));
      const dest = rest.indexOf(ref) + (above ? 1 : 0);
      rest.splice(dest, 0, ...moving);
      design.layers = rest;
      workspace.choose(moving.map((l) => rest.indexOf(l)));
      changed(true);
    }
    function attach(r, i, name) {
      const l = point(i);
      if (l.folder && l.folder !== lastFolder) {
        const row = text(r.parentElement, "div", "", "ad-folder");
        r.before(row);
        row.dataset.folder = l.folder;
        const toggle = text(row, "button", (collapsed.has(l.folder) ? "▸ " : "▾ ") + l.folder);
        toggle.type = "button";
        toggle.title = tr("fold");
        toggle.onclick = () => {
          if (collapsed.has(l.folder)) collapsed.delete(l.folder);
          else collapsed.add(l.folder);
          api.renderLayers();
        };
        const select = button(row, key("all"), () => {
          collapsed.delete(l.folder);
          workspace.choose(read().design.layers.flatMap((v, j) => v.folder === l.folder ? [j] : []));
        });
        select.title = l.folder;
      }
      lastFolder = l.folder;
      if (locked(l)) return;
      name.draggable = true;
      name.ondragstart = (e) => {
        dragging = workspace.chosen(i) ? ids() : [i];
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-alert-layer", String(i));
      };
      name.ondragend = () => {
        dragging = null;
      };
      r.ondragover = (e) => {
        if (!dragging) return;
        e.preventDefault();
        const box = r.getBoundingClientRect();
        r.dataset.drop = e.clientY < box.top + box.height / 2 ? "above" : "below";
      };
      r.ondragleave = () => {
        delete r.dataset.drop;
      };
      r.ondrop = (e) => {
        e.preventDefault();
        const above = r.dataset.drop === "above";
        delete r.dataset.drop;
        drop(i, above);
        dragging = null;
      };
    }
    function paginate(list) {
      const rows = [...list.children].filter((r) => r.matches(".ad-folder,.ad-layer,.ad-track:not(.ad-axis-head)"));
      if (rows.length < 96) return;
      let page;
      rows.forEach((r, i) => {
        if (i % 24 === 0) page = text(list, "div", "", "ad-list-page");
        page.append(r);
      });
    }
    function done() {
      for (const page of dialog.querySelectorAll(".ad-list-page")) {
        let height = 0;
        for (const row of page.children) if (!row.hidden) height += row.classList.contains("ad-layer") ? 36 : row.classList.contains("ad-subtrack") ? 22 : 29;
        if (height !== page.estimate) {
          page.estimate = height;
          page.style.containIntrinsicBlockSize = height + "px";
          page.hidden = !height;
        }
      }
      const query = el("search").value.toLowerCase().trim();
      for (const head of el("layers").querySelectorAll(".ad-folder")) {
        const f = head.dataset.folder;
        head.hidden = mode.startsWith("folder:") && mode !== "folder:" + f || !!query && !f.toLowerCase().includes(query) || (mode === "selected" || mode === "animated") && !read().design.layers.some((l, i) => l.folder === f && !hidden(l, i, true));
      }
    }
    const commands = { group, ungroup, folder, rename, palette };
    for (const id of ["reset", "animated", "selected", ...Object.keys(commands)]) menu.add(new Option(tr(id), id));
    menu.onchange = () => {
      const id = menu.value;
      if (["animated", "selected", "reset"].includes(id) || id.startsWith("folder:")) return filter(id === "reset" ? "" : id);
      if (commands[id]) commands[id]();
      else previousChange();
      menu.value = mode;
    };
    function palette() {
      const m = modal("palette");
      m.id = "ad-command-palette";
      const search = input(m, "search", "", tr("palette"));
      search.placeholder = tr("find");
      const list = text(m, "div", "", "ad-command-results");
      const choices = [
        ...Object.keys(commands).filter((id) => id !== "palette").map((id) => [tr(id), commands[id]]),
        ...["animated", "selected", "reset"].map((id) => [tr(id), () => filter(id === "reset" ? "" : id)]),
        ...[...el("editor").querySelectorAll("button[data-action]")].filter((b) => !b.disabled && b.textContent.trim() && !b.closest("#ad-layers,#ad-props,.ad-template-fold[hidden]") && !b.hidden).map((b) => [b.getAttribute("aria-label") || b.textContent.trim(), () => b.click()]),
        ...[...el("insert")?.options || []].filter((o) => o.value).map((o) => [o.text, () => {
          el("insert").value = o.value;
          el("insert").dispatchEvent(new Event("change"));
        }]),
        ...api.listKeys().map((i) => [tr("jump") + " · " + api.layerLabel(i), () => api.show(i)])
      ];
      let index = 0;
      const choose = () => {
        list.children[index]?.click();
      };
      function render() {
        list.replaceChildren();
        index = 0;
        const q = search.value.trim().toLowerCase(), seen = /* @__PURE__ */ new Set();
        for (const [label, fn] of choices) {
          if (!label.toLowerCase().includes(q) || seen.has(label) && !label.startsWith(tr("jump"))) continue;
          seen.add(label);
          const b = text(list, "button", label);
          b.type = "button";
          b.onclick = () => {
            m.close();
            fn();
          };
          if (list.childElementCount >= 100) break;
        }
        list.firstChild?.classList.add("current");
      }
      search.oninput = render;
      search.onkeydown = (e) => {
        if (e.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          choose();
        }
        if (["ArrowUp", "ArrowDown"].includes(e.key) && list.childElementCount) {
          e.preventDefault();
          list.children[index].classList.remove("current");
          index = (index + (e.key === "ArrowDown" ? 1 : -1) + list.childElementCount) % list.childElementCount;
          list.children[index].classList.add("current");
          list.children[index].scrollIntoView({ block: "nearest" });
        }
      };
      render();
      search.focus();
    }
    function shortcut(cmd) {
      if (!["group", "palette"].includes(cmd)) return false;
      commands[cmd]();
      return true;
    }
    function references(design) {
      const map = /* @__PURE__ */ new Map();
      const remember = (o, k, label, jump) => {
        const id = o?.[k];
        if (!id) return;
        if (!map.has(id)) map.set(id, []);
        map.get(id).push({ o, k, label, jump });
      };
      const layer = (l, title, go) => {
        remember(l, "asset", title, go);
        remember(l, "fontAsset", title, go);
        remember(l?.surface, "asset", title, go);
      };
      design.layers.forEach((l, i) => layer(l, point(i) ? api.layerLabel(i) : l.label || tr("default"), () => api.show(i)));
      for (const c of design.components || []) for (const l of c.layers) layer(l, c.name, () => api.component(c.id));
      for (const k of ["titleBox", "lineBox", "faceBox", ...Object.keys(design.pieces || {})])
        layer(design[k] || design.pieces[k], api.layerLabel(k), () => api.show(k));
      for (const k of ["portrait", "mascot"]) remember(design, k, api.t(k), () => api.show("base"));
      [design.sound, ...design.audio || []].forEach((s, i) => remember(s, "asset", api.t("audio") + " " + (i + 1), () => api.show("base", "audio", s.delay, i)));
      return map;
    }
    function relink(payload, missing) {
      const draft = structuredClone(payload), refs = references(draft);
      if (!missing.length) return Promise.resolve(draft);
      const m = modal("relink");
      m.id = "ad-relink";
      const list = text(m, "div", "", "ad-relink-list"), replace = /* @__PURE__ */ new Map();
      const apply = button(m, "common.confirm", () => {
      }, true);
      apply.disabled = true;
      for (const id of missing) {
        let fill = function() {
          const items = read().media.filter((f) => f.kind === type && f.asset !== id);
          api.options(choice, [["", tr("existing")], ...items.map((f) => [f.asset, f.asset.slice(0, 10) + " · " + Math.round(f.bytes / 1024) + " KB"])], replace.get(id) || "");
          apply.disabled = missing.some((i) => !replace.get(i));
        };
        const type = kind(id), line = text(list, "div", "", "ad-row");
        text(line, "span", id.slice(0, 7) + " · " + id.split(".").pop());
        const choice = text(line, "select", "", "input");
        choice.setAttribute("aria-label", id);
        choice.onchange = () => {
          replace.set(id, choice.value);
          fill();
        };
        fill();
        button(line, "upload", () => api.upload(formats[type].map((ext) => "." + ext).join(","), (file) => {
          replace.set(id, file.asset);
          fill();
          if (file.asset === id) {
            choice.add(new Option(tr("restored"), id));
            choice.value = id;
          }
        }));
      }
      return new Promise((resolve) => {
        apply.onclick = () => {
          for (const [id, next] of replace) for (const { o, k } of refs.get(id) || []) o[k] = next;
          resolve(draft);
          m.close();
        };
        m.addEventListener("close", () => resolve(null), { once: true });
      });
    }
    function library(m, body) {
      const { design, media } = read(), refs = references(design);
      const missing = [...refs.keys()].filter((id) => !media.some((f) => f.asset === id));
      async function replace(ids2) {
        const result = await relink(design, ids2);
        if (!result || read().design !== design) return;
        m.close();
        api.commit(result);
        api.library();
      }
      if (missing.length) {
        const note = text(m, "div", "", "ad-row");
        body.before(note);
        text(note, "strong", tr("missing") + " · " + missing.length);
        button(note, key("relink"), () => replace(missing), true);
      }
      return (card, id) => {
        const used = refs.get(id) || [];
        const label = tr("uses") + " · " + used.length;
        if (!used.length) {
          text(card, "small", label);
          return;
        }
        const choices = text(card, "select", "", "input ad-usage");
        choices.setAttribute("aria-label", label);
        api.options(choices, [["", label], ...used.map((ref, i) => [i, ref.label])], "");
        choices.onchange = () => {
          if (choices.value !== "") {
            m.close();
            used[+choices.value].jump();
          }
        };
        button(card, key("replace"), () => replace([id]));
      };
    }
    return { clear, hidden, begin, done, paginate, attach, group, shortcut, library, relink, palette };
  }
  window.AlertLayerTools = { create };
})();

;
// js/alert-desk.js
(function() {
  "use strict";
  const storageKey = "es-alert-studio-layout-v1";
  const key = (id) => "alertDesign.studioWindow." + id;
  const tr = (id) => I18n.t(key(id));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  function preferences(initial) {
    let saved = initial || {};
    if (!initial) try {
      saved = JSON.parse(localStorage.getItem(storageKey)) || {};
    } catch {
    }
    const prefs = { fps: [24, 25, 30, 50, 60].includes(saved.fps) ? saved.fps : 30 };
    prefs.layout = typeof saved.layout === "string" ? saved.layout : "animation";
    prefs.project = typeof saved.project === "boolean" ? saved.project : innerHeight > 820;
    for (const k of ["left", "right", "bottom"]) {
      prefs[k] = saved[k] !== false;
      const n = saved[k + "Size"];
      if (Number.isFinite(n)) prefs[k + "Size"] = clamp(n, 50, 700);
    }
    for (const k of ["grid", "center", "safe"]) prefs[k] = saved[k] === true;
    return prefs;
  }
  function create(api) {
    const { dialog, el, text, button, read, load, ask, seek, allowed, status } = api;
    const editor = el("editor"), grid = editor.querySelector(".ad-grid");
    const center = editor.querySelector(".ad-center");
    const stage = text(center, "div", "", "ad-stage-fit");
    el("viewport").before(stage);
    stage.append(el("viewport"));
    const guides = text(el("surface"), "div", "", "ad-guides");
    guides.setAttribute("aria-hidden", "true");
    for (const k of ["grid", "center", "safe"]) text(guides, "i", "", "ad-guide-" + k);
    let prefs = preferences(), focus = false, loop = false, clean = false;
    const popup = text(el("actions"), "details", "", "ad-window-options");
    el("actions").prepend(popup);
    const summary = text(popup, "summary", tr("view"), "btn btn-sm btn-ghost");
    summary.id = "ad-view";
    const pane = text(popup, "div", "", "ad-window-menu");
    const checks = {};
    const fullscreen = button(pane, key("fullscreen"), async () => {
      popup.open = false;
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        dialog.classList.toggle("ad-maximized");
      }
    });
    fullscreen.id = "ad-fullscreen";
    const syncFullscreen = () => {
      const full = !!document.fullscreenElement;
      dialog.classList.toggle("ad-full", full);
      fullscreen.textContent = tr(full ? "exit" : "fullscreen");
    };
    if (document.fullscreenEnabled === false) fullscreen.hidden = true;
    document.addEventListener("fullscreenchange", syncFullscreen);
    syncFullscreen();
    for (const id of ["focus", "clean", "left", "right", "bottom", "grid", "center", "safe"]) {
      const row = text(pane, "label", "", "ad-window-choice");
      const field = text(row, "input");
      field.type = "checkbox";
      field.id = "ad-view-" + id;
      checks[id] = field;
      text(row, "span", tr(id));
      field.onchange = () => {
        if (id === "focus") focus = field.checked;
        else if (id === "clean") clean = field.checked;
        else {
          prefs[id] = field.checked;
          if (["left", "right", "bottom"].includes(id)) focus = false;
        }
        update();
      };
    }
    const rate = text(pane, "label", "", "ad-window-choice");
    text(rate, "span", tr("fps"));
    const fps = text(rate, "select", "", "input");
    fps.id = "ad-fps";
    for (const n of [24, 25, 30, 50, 60]) fps.add(new Option(n + " fps", n));
    fps.onchange = () => {
      prefs.fps = Number(fps.value);
      update();
    };
    button(pane, key("reset"), () => {
      prefs = preferences({});
      applyLayout("animation");
    });
    function shortcuts() {
      popup.open = false;
      summary.focus();
      bindings.show();
    }
    const bindings = window.AlertShortcuts.create(api, hints);
    function hints() {
      if (el("palette")) el("palette").title = bindings.hint("palette");
      for (const id of ["clean", "focus"]) {
        const keys = bindings.hint(id);
        checks[id].nextElementSibling.textContent = tr(id) + (keys ? " (" + keys + ")" : "");
      }
      for (const [id, cmd] of Object.entries({ play: "play", clone: "clone", remove: "remove", shortcuts: "shortcuts" })) {
        if (el(id)) el(id).title = bindings.hint(cmd);
      }
    }
    button(pane, key("shortcuts"), shortcuts).id = "ad-shortcuts";
    function outside(e) {
      if (!popup.contains(e.target)) popup.open = false;
    }
    editor.addEventListener("pointerdown", outside);
    editor.addEventListener("focusin", outside);
    function update(persist = true) {
      fps.value = String(prefs.fps);
      checks.focus.checked = focus;
      checks.clean.checked = clean;
      editor.classList.toggle("ad-clean", clean);
      for (const id of ["left", "right", "bottom"]) {
        const visible = !focus && prefs[id];
        const size = prefs[id + "Size"];
        checks[id].checked = visible;
        editor.classList.toggle("ad-no-" + id, !visible);
        if (size) editor.style.setProperty("--desk-" + id, size + "px");
        else editor.style.removeProperty("--desk-" + id);
      }
      for (const id of ["grid", "center", "safe"]) {
        checks[id].checked = !!prefs[id];
        guides.classList.toggle(id, !!prefs[id]);
      }
      if (persist) try {
        localStorage.setItem(storageKey, JSON.stringify(prefs));
      } catch {
      }
    }
    el("surface").addEventListener("pointerdown", () => {
      if (clean) {
        clean = false;
        update(false);
      }
    }, true);
    const resizers = [];
    for (const id of ["left", "right", "bottom"]) {
      const bottom = id === "bottom";
      const panel = bottom ? el("tracks") : id === "left" ? el("left") : editor.querySelector(".ad-right");
      const handle = text(bottom ? center : grid, "div", "", "ad-divider ad-divider-" + id);
      if (bottom) el("timebar").before(handle);
      else if (id === "left") panel.after(handle);
      else panel.before(handle);
      handle.tabIndex = 0;
      handle.setAttribute("role", "separator");
      handle.setAttribute("aria-orientation", bottom ? "horizontal" : "vertical");
      handle.setAttribute("aria-label", tr(id));
      handle.title = tr("resize");
      const direction = id === "left" ? 1 : -1;
      const size = () => bottom ? panel.offsetHeight : panel.offsetWidth;
      const resize = (n, save2) => {
        const max = bottom ? center.clientHeight * 0.5 : grid.clientWidth * 0.38;
        prefs[id + "Size"] = Math.round(clamp(n, bottom ? 44 : id === "left" ? 207 : 278, max));
        update(save2);
      };
      handle.onpointerdown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const field = bottom ? "clientY" : "clientX", start = e[field], n = size();
        handle.setPointerCapture(e.pointerId);
        handle.onpointermove = (event) => resize(n + (event[field] - start) * direction, false);
        handle.onlostpointercapture = () => {
          handle.onpointermove = null;
          update();
        };
      };
      handle.onkeydown = (e) => {
        if (!(bottom ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"]).includes(e.key)) return;
        e.stopPropagation();
        e.preventDefault();
        resize(size() + direction * (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -10 : 10), true);
      };
      handle.ondblclick = () => {
        delete prefs[id + "Size"];
        update();
      };
      resizers.push(handle);
    }
    update(false);
    function step(direction) {
      const at = read().playhead;
      const frame = direction > 0 ? Math.floor(at * prefs.fps + 1e-6) + direction : Math.ceil(at * prefs.fps - 1e-6) + direction;
      seek(frame / prefs.fps);
    }
    for (const [id, icon, fn] of [
      ["previous", "M5 4v16M19 4 8 12l11 8Z", () => step(-1)],
      ["next", "M19 4v16M5 4l11 8-11 8Z", () => step(1)],
      ["loop", "M19 8H8a5 5 0 0 0-5 5v2m3 2h10a5 5 0 0 0 5-5v-2M15 4l4 4-4 4M9 13l-4 4 4 4", () => {
        loop = !loop;
        el("loop").setAttribute("aria-pressed", String(loop));
      }]
    ]) {
      const b = button(el("player"), key(id), fn);
      b.title = tr(id);
      b.setAttribute("aria-label", tr(id));
      b.id = "ad-" + id;
      b.classList.add("ad-frame-command");
      b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + icon + '"/></svg>';
      el("seek").before(b);
    }
    el("loop").setAttribute("aria-pressed", "false");
    const bar = text(editor, "div", "", "ad-projects");
    grid.before(bar);
    bar.setAttribute("aria-label", tr("projects"));
    const list = text(bar, "div", "", "ad-project-list");
    const tabs = [null];
    let current = 0;
    function suspend() {
      tabs[current] = api.capture();
    }
    function switchTo(index) {
      if (current === index || !allowed()) return;
      suspend();
      current = index;
      api.resume(tabs[current]);
      tabs[current] = null;
      render();
    }
    function add(params) {
      if (!allowed()) return;
      if (params?.item && !params.pick) {
        const same = (doc) => doc?.itemId === params.item && (!params.event || doc.event === params.event);
        if (same(read())) return;
        const index = tabs.findIndex(same);
        if (index >= 0) return switchTo(index);
      }
      if (tabs.length >= 12) return status(tr("limit"), true);
      suspend();
      current = tabs.length;
      tabs.push(null);
      load(params || { event: read().event, blank: true });
      render();
    }
    async function remove(index) {
      if (!allowed() || tabs.length === 1) return;
      if ((index === current ? read().dirty : tabs[index].dirty) && !await ask("discard")) return;
      tabs.splice(index, 1);
      if (index === current) {
        current = Math.min(current, tabs.length - 1);
        api.resume(tabs[current]);
        tabs[current] = null;
      } else if (index < current) current--;
      render();
    }
    function render() {
      const live = read();
      bar.hidden = !!live.editing;
      list.replaceChildren();
      tabs.forEach((state, i) => {
        const doc = i === current ? live : state;
        const tab = text(list, "div", "", "ad-project-tab");
        tab.classList.toggle("current", i === current);
        const b = text(tab, "button", (doc.dirty ? "• " : "") + (doc.name || tr("projects")));
        b.type = "button";
        b.title = doc.name;
        b.setAttribute("aria-current", String(i === current));
        b.onclick = () => switchTo(i);
        if (tabs.length > 1) {
          const close = text(tab, "button", "×");
          close.type = "button";
          close.title = tr("close");
          close.setAttribute("aria-label", tr("close") + " · " + doc.name);
          close.onclick = () => remove(i);
        }
      });
      const selected = list.querySelector(".current");
      if (selected.offsetLeft < list.scrollLeft || selected.offsetLeft + selected.offsetWidth > list.clientWidth + list.scrollLeft)
        list.scrollLeft = selected.offsetLeft;
    }
    const plus = button(bar, key("add"), () => add());
    plus.id = "ad-new-tab";
    plus.title = tr("add");
    plus.setAttribute("aria-label", tr("add"));
    plus.textContent = "+";
    const presets = ["quick", "animation", "professional"];
    const storage = "es-alert-layout-library-v1";
    let layouts = [];
    try {
      const list2 = JSON.parse(localStorage.getItem(storage) || "[]");
      if (Array.isArray(list2)) layouts = list2.filter((s) => s && typeof s.name === "string" && s.settings && typeof s.settings === "object").slice(0, 24);
    } catch {
    }
    const project = editor.querySelector(".ad-template-fold");
    const layout = text(bar, "select", "", "input");
    layout.id = "ad-layout";
    layout.setAttribute("aria-label", tr("layout"));
    const commands = button(bar, "alertDesign.layersUI.palette", () => api.palette());
    commands.id = "ad-palette";
    commands.title = bindings.hint("palette");
    const save = button(pane, key("saveLayout"), saveLayout);
    save.id = "ad-save-layout";
    const removeLayout = button(pane, key("removeLayout"), () => {
      layouts = layouts.filter((v) => "custom:" + v.name !== layout.value);
      prefs.layout = "animation";
      storeLayouts();
      update();
      refreshChoices();
    });
    removeLayout.id = "ad-remove-layout";
    function refreshChoices() {
      layout.replaceChildren();
      for (const k of presets) layout.add(new Option(tr(k), k));
      for (const entry of layouts) layout.add(new Option(entry.name, "custom:" + entry.name));
      layout.value = prefs.layout;
      if (!layout.value) layout.value = "animation";
      removeLayout.hidden = !layout.value.startsWith("custom:");
      editor.dataset.layout = layout.value;
    }
    function storeLayouts() {
      try {
        localStorage.setItem(storage, JSON.stringify(layouts));
      } catch {
        status(I18n.t("alertDesign.work.storageError"), true);
      }
    }
    function saveLayout() {
      popup.open = false;
      const m = text(dialog, "dialog", "", "ad-confirm ad-layer-dialog");
      text(m, "h3", tr("saveLayout"));
      const name = text(m, "input", "", "input");
      name.id = "ad-layout-name";
      name.maxLength = 36;
      name.placeholder = tr("layoutName");
      name.setAttribute("aria-label", tr("layoutName"));
      const controls = text(m, "div", "", "ad-actions");
      button(controls, "common.cancel", () => m.close());
      const submit = () => {
        const label = name.value.trim();
        if (!label || layouts.some((v) => v.name === label) || layouts.length >= 24) {
          name.setCustomValidity(tr("uniqueName"));
          name.reportValidity();
          return;
        }
        prefs.layout = "custom:" + label;
        layouts.push({ name: label, settings: { ...prefs, project: project.open } });
        storeLayouts();
        refreshChoices();
        update();
        m.close();
      };
      button(controls, "save", submit, true);
      name.oninput = () => name.setCustomValidity("");
      name.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submit();
        }
      };
      m.onclose = () => m.remove();
      m.showModal();
      name.focus();
    }
    function applyLayout(id) {
      const custom = layouts.find((v) => "custom:" + v.name === id);
      const base = {
        ...prefs,
        layout: id,
        left: true,
        right: true,
        bottom: id !== "quick",
        project: id === "quick",
        leftSize: void 0,
        rightSize: void 0,
        bottomSize: void 0
      };
      if (id === "professional") Object.assign(base, { leftSize: Math.min(300, Math.round(innerWidth * 0.19)), rightSize: Math.min(396, Math.round(innerWidth * 0.25)), bottomSize: Math.min(340, Math.round(innerHeight * 0.28)) });
      if (id === "quick") base.rightSize = Math.min(420, Math.round(innerWidth * 0.29));
      prefs = custom ? preferences(custom.settings) : base;
      project.open = prefs.project;
      focus = false;
      clean = false;
      refreshChoices();
      update();
    }
    project.open = prefs.project;
    project.ontoggle = () => {
      if (prefs.project !== project.open) {
        prefs.project = project.open;
        update();
      }
    };
    layout.onchange = () => applyLayout(layout.value);
    refreshChoices();
    const pending = () => tabs.some((state) => state?.dirty);
    hints();
    function shortcut(cmd) {
      if (cmd === "escape" && popup.open) {
        popup.open = false;
        summary.focus();
        return true;
      }
      const direction = { previous: -1, next: 1, previousTen: -10, nextTen: 10 }[cmd];
      if (direction) {
        step(direction);
        return true;
      }
      switch (cmd) {
        case "add":
          add();
          break;
        case "shortcuts":
          shortcuts();
          break;
        case "home":
          seek(0);
          break;
        case "end":
          seek(read().duration);
          break;
        case "focus":
          focus = !focus;
          update();
          break;
        case "clean":
          clean = !clean;
          update(false);
          break;
        default:
          return false;
      }
      return true;
    }
    function destroy() {
      bindings.destroy();
      document.removeEventListener("fullscreenchange", syncFullscreen);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {
      });
    }
    return {
      render,
      add,
      pending,
      shortcut,
      lookup: bindings.lookup,
      fps: () => prefs.fps,
      destroy,
      looping: () => loop,
      inspector() {
        focus = false;
        prefs.right = true;
        update(false);
      }
    };
  }
  function scrub(field, reset, css = "ad-scrub") {
    field.classList.add(css);
    field.title = I18n.t("alertDesign.scrub");
    field.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary || field.disabled) return;
      const start = Number(field.value), x = e.clientX;
      let moved = false;
      const move = (event) => {
        if (event.pointerId !== e.pointerId || !field.isConnected) return;
        const dx = event.clientX - x;
        if (!moved && Math.abs(dx) < 4) return;
        if (!moved) {
          moved = true;
          field.focus({ preventScroll: true });
          field.classList.add("dragging");
          field.setPointerCapture(event.pointerId);
          reset?.();
        }
        event.preventDefault();
        const step = Number(field.step) || 1;
        const units = Math.round(dx * (event.shiftKey ? 10 : event.altKey ? 0.1 : 1));
        field.value = +Math.min(+field.max, Math.max(+field.min, start + step * units)).toFixed(3);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("blur", stop);
        if (moved) {
          reset?.();
          field.classList.remove("dragging");
          field.blur();
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("blur", stop);
    });
  }
  window.AlertDesk = { create, scrub };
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
    ask: ["讀取本機字型", "List local fonts", "端末のフォントを読み込む", "설치된 글꼴 찾기", "读取本机字体", "Ver fuentes locales"],
    refresh: ["重新整理", "Refresh", "更新", "새로 고침", "刷新", "Actualizar"],
    hint: [
      "只讀取名稱，系統字型檔會留在你的裝置。",
      "Only names are listed. System font files stay on this device.",
      "読み取るのはフォント名だけです。フォントファイルは端末の外に送信されません。",
      "글꼴 이름만 불러옵니다. 시스템 글꼴 파일은 기기 밖으로 전송되지 않습니다.",
      "仅读取名称，系统字体文件保留在你的设备上。",
      "Solo se muestran los nombres. Los archivos de las fuentes del sistema se quedan en este equipo."
    ],
    unsupported: [
      "此瀏覽器無法列出本機字型。可使用內建字型或選取 TTF、WOFF2 檔。",
      "This browser cannot list local fonts. Use a built-in font or choose a TTF or WOFF2 file.",
      "このブラウザーでは端末のフォントを一覧表示できません。内蔵フォントか TTF・WOFF2 ファイルを選んでください。",
      "이 브라우저에서는 설치된 글꼴 목록을 불러올 수 없습니다. 내장 글꼴이나 TTF 또는 WOFF2 파일을 선택하세요.",
      "此浏览器不支持读取本机字体列表。可使用内置字体或选择 TTF、WOFF2 文件。",
      "Este navegador no permite listar las fuentes locales. Usa una fuente incluida o elige un archivo TTF o WOFF2."
    ],
    blocked: [
      "瀏覽器封鎖了本機字型。請在新分頁以 HTTPS 開啟，或直接選取字型檔。",
      "Local fonts are blocked. Open this page in a new HTTPS tab or choose a font file.",
      "端末のフォントへのアクセスが制限されています。新しいタブで HTTPS ページを開くか、フォントファイルを選んでください。",
      "설치된 글꼴에 대한 접근이 차단되었습니다. 새 탭에서 HTTPS 주소로 열거나 글꼴 파일을 선택하세요.",
      "浏览器已阻止访问本机字体。请在新标签页中通过 HTTPS 打开此页面，或直接选择字体文件。",
      "El acceso a las fuentes locales está bloqueado. Abre esta página en una pestaña HTTPS nueva o elige un archivo de fuente."
    ],
    denied: [
      "未取得本機字型權限。可在網站設定允許後重試，或直接選取字型檔。",
      "Font access was denied. Allow local fonts in site settings and retry, or choose a font file.",
      "フォントの読み取りが許可されていません。サイト設定で許可して再試行するか、フォントファイルを選んでください。",
      "글꼴 접근 권한이 없습니다. 사이트 설정에서 접근을 허용한 뒤 다시 시도하거나 글꼴 파일을 선택하세요.",
      "没有读取本机字体的权限。请在网站设置中授权后重试，或直接选择字体文件。",
      "Acceso a las fuentes denegado. Permite las fuentes locales en la configuración del sitio y vuelve a intentarlo o elige un archivo de fuente."
    ],
    none: [
      "找不到可用的本機字型。請確認權限，或使用內建字型或字型檔。",
      "No local fonts were found. Check permissions, use a built-in font or choose a font file.",
      "この端末で使えるフォントが見つかりません。アクセス権を確認するか、内蔵フォントまたはフォントファイルを選んでください。",
      "사용할 수 있는 글꼴이 없습니다. 접근 권한을 확인하거나 내장 글꼴 또는 글꼴 파일을 선택하세요.",
      "找不到可用的本机字体。请确认权限，或使用内置字体或字体文件。",
      "No se encontraron fuentes locales. Revisa los permisos, usa una fuente incluida o elige un archivo de fuente."
    ],
    failed: [
      "無法讀取字型清單。請在此分頁重試，或直接選取字型檔。",
      "Could not read the font list. Retry in this tab or choose a font file.",
      "フォント一覧を読み取れません。このタブで再試行するか、フォントファイルを選んでください。",
      "글꼴 목록을 불러올 수 없습니다. 이 탭에서 다시 시도하거나 글꼴 파일을 선택하세요.",
      "无法读取字体列表。请在此标签页重试，或直接选择字体文件。",
      "No se pudo leer la lista de fuentes. Inténtalo de nuevo en esta pestaña o elige un archivo de fuente."
    ]
  };
  function message(key) {
    const lang = window.I18n?.current() || document.documentElement.lang;
    const i = ["zh-TW", "en", "ja", "ko", "zh-CN", "es"].indexOf(lang);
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
  function cleanItem({ id, name, design, revision } = {}) {
    const label = typeof name === "string" ? name.replace(/[\0-\x1f\x7f]/g, "").trim() : "";
    check(label && label.length <= 80 && window.AlertDesign.events.includes(design?.event));
    let normalized;
    try {
      normalized = window.AlertDesign.normalize(design, catalog);
    } catch (_) {
      throw new StoreError("INVALID_DESIGN");
    }
    const item = { id, name: label, design: normalized };
    if (revision != null) {
      check(typeof revision === "string" && /^[a-f0-9-]{36}$/.test(revision));
      item.revision = revision;
    }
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
    if (raw === void 0) return { version: 1, items: [], active: {}, rules: [] };
    try {
      const { version, items, active, rules = [] } = raw;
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
      const restored = window.AlertRules.normalize(rules, records);
      if (restored.length) state.rules = restored;
      window.AlertPublication.validate(state, raw.published, (d) => window.AlertDesign.normalize(d, catalog), check);
      json(state, MAX_LIBRARY);
      state.rules = restored;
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
          if (!state.rules.length) delete state.rules;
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
  function list(state, files) {
    const { items, active, rules } = state;
    const used = new Set([...items, ...state.published || []].flatMap((item) => refs(item.design)));
    const media = Array.from(files, ([asset, file]) => ({ ...describe(asset, file), used: used.has(asset) }));
    return { items, active, media, rules, ...window.AlertPublication.status(state) };
  }
  function save(state, files, body) {
    const { items, active } = state;
    const id = body?.id || crypto.randomUUID();
    const index = items.findIndex((item2) => item2.id === id);
    if (body?.id) check(index >= 0, "NOT_FOUND");
    if (index < 0) check(items.length < MAX_ITEMS, LIMIT);
    const item = cleanItem({ id, name: body?.name, design: body?.design, revision: crypto.randomUUID() });
    const pub = window.AlertPublication;
    const live = pub.update(state, item, body, pub.linked(state).has(id), check);
    if (live.length) state.published = live;
    else delete state.published;
    requireFiles(item.design, files);
    const old = items[index]?.design.event;
    if (old && old !== item.design.event && active[old] === id) delete active[old];
    items[index < 0 ? items.length : index] = item;
    state.rules = window.AlertRules.prune(state.rules, items);
    if (body.apply === true && !body.publishOnly) active[item.design.event] = id;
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
      if (path === "/rules") {
        state.rules = window.AlertRules.replace(state.rules, body.event, body.rules, items);
        const ids = new Set(state.rules.filter((r) => r.enabled && r.event === body.event).flatMap((r) => r.targets));
        for (const item of items) if (ids.has(item.id)) requireFiles(item.design, files);
        return list(state, files);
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
          if (state.published) state.published = state.published.filter((row) => row.id !== id);
        }
        return list(state, files);
      }
    }
    if (method === "DELETE" && path.startsWith("/")) {
      if (path.startsWith("/asset/")) {
        const asset = path.slice(7);
        check(files.has(asset), "NOT_FOUND");
        check(![...items, ...state.published || []].some((item) => refs(item.design).includes(asset)), "ASSET_IN_USE");
        files.delete(asset);
      } else {
        const id = path.slice(1);
        const index = items.findIndex((entry) => entry.id === id);
        check(index >= 0, "NOT_FOUND");
        items.splice(index, 1);
        if (state.published) state.published = state.published.filter((row) => row.id !== id);
        state.rules = window.AlertRules.prune(state.rules, items);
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
// js/editor-host.js
window.AlertEditorHost = {
  localPreview: true,
  request: window.AlertDemoStore.request,
  settings: (done) => done({ settings: { alerts: { volume: 70, character: {} } } }),
  trial({ design, sample, name }) {
    window.AlertDemo.preview(design, sample, name);
  },
  media: (asset) => window.AlertDemoMedia(asset),
  initial() {
    const params = new URLSearchParams(location.search);
    return { event: window.AlertDemo.event(), template: params.get("template"), blank: params.get("blank") === "1" };
  }
};

;
// js/app-alert-designer.js
(function() {
  "use strict";
  const open = document.getElementById("alert-design-open");
  const D = window.AlertDesign, G = window.AlertGeometry;
  const pro = (key) => "alertDesign.edit." + key;
  const Studio = window.AlertStudio, sk = Studio.key, tr = Studio.tr;
  const Paint = window.AlertBrushControls;
  let inkBoxes = {}, authorPreview = null, workspace;
  const recovery = window.AlertRecovery;
  let recoveryFailed = false;
  function recoveryStatus(failed) {
    if (failed === recoveryFailed) return;
    recoveryFailed = failed;
    if (!dialog.open || !design) return;
    const message = t("alertDesign.work.storageError");
    if (failed) status(message, true);
    else if (el("status").textContent === message) showState();
  }
  function draft(saved2 = false) {
    if (checkpoint) recovery.record(checkpoint, recoveryStatus, saved2);
  }
  function historyDialog() {
    if (editing || busy) return;
    recovery.show({ dialog, text, button, t, status, media: data.media, restore: async (entry) => {
      if (dirty && !await ask("discard")) return false;
      try {
        const copy = D.normalize(entry.design, catalog);
        copy.code.enabled = false;
        load({ name: entry.name.slice(0, 73) + " (2)", design: copy });
        saved = null;
        dirty = true;
        showState();
        status(t("alertDesign.work.recovered"));
        return true;
      } catch {
        status(t("fileError"), true);
        return false;
      }
    } });
  }
  function openAuthor() {
    if (editing || busy) return;
    window.AlertAuthor.open({
      dialog,
      design,
      selected,
      catalog,
      t,
      upload,
      media: () => data.media,
      layerName: layerLabel,
      preview: (draft2) => {
        authorPreview = draft2;
        schedule();
      },
      commit: (draft2) => {
        authorPreview = null;
        design = D.normalize(draft2, catalog);
        playhead = Math.min(playhead, design.duration - 1e-3);
        changed(true);
      },
      status
    });
  }
  function openConvert() {
    if (editing || busy) return;
    window.AlertConvert.open({
      dialog,
      design,
      catalog,
      name: el("name").value.trim(),
      t,
      button,
      text,
      input,
      options,
      eventLabels,
      commit: (item) => {
        if (dirty) {
          draft();
          recovery.flush();
        }
        const view = { selected, tab, playhead, scroll: el("props").scrollTop, now: el("now").checked };
        load({ ...item, preset: presetId }, item.design.event, view);
        saved = null;
        dirty = true;
        showState();
        draft();
        status(t("alertDesign.convert.created"));
      }
    });
  }
  function openRules() {
    if (editing || busy) return;
    window.AlertRules.open({ dialog, data, design, request, work, status, update: (result) => {
      data = result;
      renderSelectors();
      showState();
    } });
  }
  let official = [], solo = null, editing = null, presetId = "";
  const locked = (l) => !!l?.pinned || l?.inside && chain(l).some((p) => p.pinned);
  let resolved = [];
  function updateSignals() {
    resolved = D.resolveCues(design, D.values({ ...testValues(), eventType: design.event, design }));
    if (catalog && (design.sound.wave || design.audio?.some((s) => s.wave))) {
      const stock = D.choices(design.visualEvent || design.event, catalog).find((v) => v.tier === design.tier && v.index === design.variant);
      if (stock) resolved.context.original = stock.dur;
    }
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
  const t = (key, vars) => I18n.t(key.includes(".") ? key : "alertDesign." + key, vars);
  const toolLabel = (key) => t("alertDesign.tool." + key);
  const owner = (l) => l.inside ? design.layers.find((f) => f.group === l.inside) : null;
  const nextGroup = () => Array.from({ length: D.maxLayers }, (_, i) => i + 1).find((id) => !design.layers.some((l) => l.group === id));
  const E = D.Events, eventLabels = E.labels;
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
  let checkpoint, checkpointKey, saved, lastField, lastEdit;
  const sample = E.sample();
  const host = window.AlertEditorHost;
  let creation, preflight, layerTools, timeline;
  let desk, revision, selection, opening = false;
  const pendingOpens = [];
  const picking = () => selection && selection.event === design?.event && !editing && !data.linked?.includes(itemId);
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
  function ask(key, vars, confirmKey = "common.confirm", subject = "") {
    return new Promise((resolve) => {
      const d = text(dialog, "dialog", null, "ad-confirm");
      if (subject) text(d, "h3", subject);
      text(d, subject ? "p" : "h3", t(key, vars));
      const r = text(d, "div", "", "ad-row");
      button(r, "common.close", () => d.close()).textContent = t("common.cancel");
      button(r, "common.confirm", () => d.close("yes"), true).textContent = t(confirmKey);
      d.addEventListener("cancel", (event) => event.stopPropagation());
      d.onclose = () => {
        d.remove();
        resolve(d.returnValue === "yes");
      };
      d.showModal();
    });
  }
  const request = host.request;
  async function work(fn) {
    if (busy) return;
    busy = true;
    el("editor").inert = true;
    status(t("working"));
    try {
      await fn();
    } catch (err) {
      const key = err.message === "AUTH" ? "alertDesign.studioWindow.locked" : err.message === "CONFLICT" ? "alertDesign.studioWindow.conflict" : err.message === "DESIGN_IN_USE" ? "alertDesign.studioWindow.inUse" : err.message === "UPDATE_SERVER" ? "updateServer" : err.message === "LIMIT_EXCEEDED" ? "full" : ["BAD_ASSET", "BAD_PACKAGE", "INVALID_DESIGN", "MISSING_ASSET"].includes(err.message) ? "fileError" : "error";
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
      if (pendingOpens.length) queueMicrotask(openPending);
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
      showState();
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
  function load(item, event = "sub", view = null, savedSample = null) {
    recovery.flush();
    workspace.home();
    selection = null;
    timeline?.reset(view?.timeline);
    layerTools?.clear();
    allMotion = false;
    if (!view) {
      window.AlertControls.reset();
      Studio.reset();
    }
    solo = null;
    el("search").value = "";
    presetId = item?.preset || "";
    itemId = item?.id || "";
    revision = item?.revision || "";
    const previousEvent = design?.event;
    design = item ? D.normalize(item.design, catalog) : defaultDesign(event);
    if (savedSample || previousEvent !== design.event) Object.assign(sample, savedSample || E.sample(design.event));
    boxKey = "";
    syncScene();
    playhead = view?.playhead ?? restTime();
    el("now").checked = view?.now ?? (!design.base.visible && design.layers.length > 12);
    selected = view?.selected ?? initialSelection();
    tab = view?.tab || "style";
    dirty = false;
    el("name").value = item?.name || t(eventLabels[design.event]) + " · " + templateName(D.choices(design.event, catalog)[0]);
    undo.length = redo.length = 0;
    saved = checkpoint = snapshot();
    checkpointKey = selected;
    lastField = null;
    refresh();
    el("props").scrollTop = view?.scroll || 0;
  }
  function loadActive(event, fresh = false) {
    const active = !fresh && data.items.find((i) => i.id === data.active[event]);
    if (!active && !E.native.includes(event)) {
      const first = window.AlertRouting.example(official, event);
      if (first) return load({
        ...first,
        id: "",
        preset: "studio:" + first.id,
        design: window.AlertRouting.convert(first.design, event, t(eventLabels[event]), catalog)
      });
      const draft2 = defaultDesign(event);
      draft2.base.visible = draft2.sound.enabled = false;
      return load({ name: t(eventLabels[event]) + " · " + t("newBlank"), design: draft2 });
    }
    load(active, event);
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
    return design.base.visible && isCard() && design.lineBox.visible ? "lineBox" : "base";
  }
  function showState() {
    el("undo").disabled = !undo.length;
    el("redo").disabled = !redo.length;
    const current = itemId && data.active[design.event] === itemId;
    const pending = itemId && data.staged?.includes(itemId);
    const linked = itemId && data.linked?.includes(itemId);
    el("apply").textContent = t(picking() ? "alertDesign.studioWindow.pick" : linked && !current ? "alertDesign.studioWindow.publish" : "apply");
    desk?.render();
    el("unbind").hidden = !data.active[design.event];
    el("trial").disabled = el("export").disabled = !itemId || dirty;
    el("trial").title = el("export").title = dirty || !itemId ? t("needsSave") : "";
    el("delete").disabled = !itemId;
    el("restore").textContent = t(itemId ? "resetSaved" : "restore");
    el("restore").disabled = !saved || !dirty;
    el("convert").hidden = el("history").hidden = el("author").hidden = el("rules").hidden = !!editing;
    el("author").textContent = t(design.author?.fields.length ? "alertDesign.author.quick" : "alertDesign.author.title");
    el("copy").disabled = !itemId;
    el("badge").textContent = dirty ? t("dirty") : pending ? t("alertDesign.studioWindow.pending") : current ? t("active") : "";
    if (recoveryFailed) return status(t("alertDesign.work.storageError"), true);
    status(editing ? tr("editing") : t(picking() ? "alertDesign.studioWindow.pickHint" : linked ? current ? "activeEdit" : "alertDesign.studioWindow.linkedHint" : "applyHint"));
  }
  function save(apply, copy) {
    const name = el("name").value.trim();
    if (!name) {
      status(t("needName"), true);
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
      const pick = apply && picking() ? selection.pick : "";
      const publishOnly = !!(id && data.linked?.includes(id) && data.active[design.event] !== id);
      data = await request("", "POST", {
        ...id ? {
          id,
          expectedRevision: revision,
          isolate: true,
          publishOnly
        } : {},
        name: copy ? name.slice(0, 73) + " (2)" : name,
        design: D.normalize(design, catalog),
        apply: apply && !pick
      });
      itemId = data.item.id;
      revision = data.item.revision || "";
      design = data.item.design;
      solo = null;
      presetId = "";
      defaults = {};
      el("name").value = data.item.name;
      dirty = false;
      saved = checkpoint = snapshot();
      draft(true);
      lastField = null;
      refresh();
      const returned = pick && host.returnProject(pick, itemId);
      status(t(returned ? "alertDesign.studioWindow.returned" : apply && !pick ? publishOnly ? "alertDesign.studioWindow.linkedUpdated" : "active" : "saved") + " · " + data.item.name);
    });
  }
  function snapshot() {
    return JSON.stringify({ name: el("name").value, design });
  }
  function stepHistory(from, to) {
    if (!from.length || drag || busy) return;
    to.push({ json: checkpoint, selected });
    const entry = from.pop();
    checkpoint = entry.json;
    selected = entry.selected;
    const state = JSON.parse(checkpoint);
    design = state.design;
    solo = null;
    el("name").value = state.name;
    defaults = {};
    syncScene();
    if (!listKeys().includes(selected)) selected = "base";
    checkpointKey = selected;
    playhead = Math.min(playhead, design.duration - 1e-3);
    dirty = checkpoint !== saved;
    draft();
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
      undo.push({ json: checkpoint, selected: checkpointKey });
      let bytes = undo.reduce((n, v) => n + v.json.length, 0);
      while (undo.length > 1 && (undo.length > 60 || bytes > 12e6)) bytes -= undo.shift().json.length;
    }
    lastField = field;
    lastEdit = now;
    redo.length = 0;
    checkpoint = next;
    checkpointKey = selected;
    dirty = next !== saved;
    showState();
    draft();
  }
  function post(command) {
    if (ready && dialog.open) el("frame").contentWindow.postMessage({ ...command, target: "alert-show-stage" }, location.origin);
  }
  function testValues() {
    return E.message(design.event, sample);
  }
  async function trial() {
    if (!itemId || dirty) return;
    if (!host.localPreview) {
      const target = itemId;
      const subject = t(eventLabels[design.event]) + " · " + el("name").value;
      if (!await ask("alertShow.confirmBroadcast", {}, "alertShow.obsTest", subject) || target !== itemId || dirty) return;
    }
    const values = testValues();
    const submitted = design;
    if (!host.localPreview) el("trial").disabled = true;
    host.trial({ id: itemId, design, name: el("name").value, sample: values }, (result) => {
      if (!dialog.open || design !== submitted || dirty) return;
      el("trial").disabled = false;
      const success = result?.queued === true ? "alertShow.obsTestQueued" : "alertShow.obsTestSent";
      const failure = result?.code === "OVERLAY_TEST_HIDDEN" ? "overlayShow.testHidden" : "overlayShow.testFailed";
      status(t(result?.ok ? success : failure), !result?.ok);
    });
  }
  let stageTimer;
  function stageState(state) {
    clearTimeout(stageTimer);
    const note = el("stage-note");
    const loading = state === "loading";
    note.hidden = state === "ready";
    el("frame").setAttribute("aria-busy", String(loading));
    if (note.hidden) return;
    note.querySelector("span").textContent = t(loading ? "preparingPreview" : "loadError");
    note.querySelector("button").hidden = loading;
    if (loading) stageTimer = setTimeout(stageFailed, 15e3);
  }
  function loadStage() {
    ready = false;
    stageState("loading");
    el("frame").src = "alert-show/stage.html?mute=1";
  }
  function stageFailed() {
    if (!dialog.open || ready) return;
    preview(false);
    stageState("failed");
  }
  let stillReady = false;
  function reuseStill() {
    return stillReady && ready && msgId && !playing && !warning && !drag && !authorPreview && !design.code.enabled && !design.base.visible;
  }
  function cancelPreview() {
    stillReady = false;
    clearTimeout(timer);
    timer = null;
    cancelAnimationFrame(raf);
    raf = 0;
    msgId = "";
    playing = false;
  }
  let minDensity = 100, minQuality = 100;
  function meter(perf) {
    const node = el("meter");
    const slow = perf && (perf.fps < 28 || perf.slowFrames > Math.max(2, perf.frames * 0.05));
    node.classList.toggle("ad-pressure", !!slow || minDensity < 100 || minQuality < 100);
    if (!perf) {
      node.title = tr("meter");
      node.classList.remove("ad-pressure");
      node.textContent = design.layers.length + " / " + D.maxLayers;
      return;
    }
    const stats = [perf.fps + " fps", minQuality + "%"];
    if (minDensity < 100) stats.push(tr("density") + " " + minDensity + "%");
    node.textContent = stats.join(" · ");
    const details = [tr("meter"), stats.join(" · ")];
    if (perf.worstGapMs != null) details.push(tr("worst") + " " + perf.worstGapMs + " ms", tr("slow") + " " + perf.slowFrames);
    if (slow) details.push(tr("reduce"));
    node.title = details.join("\n");
  }
  let previewFrom = 0, previewTo = 0;
  function preview(play = false, from) {
    cancelPreview();
    if (!design || !dialog.open) return;
    playing = play;
    el("play").textContent = t(play ? "stop" : "play");
    el("surface").classList.toggle("is-playing", play);
    if (play) {
      const [lo, hi] = timeline.range();
      previewFrom = from ?? (playhead < lo || playhead >= hi - 0.01 ? lo : playhead);
      previewTo = hi;
    }
    if (!ready) return;
    warning = false;
    msgId = "edit-" + performance.now();
    if (play) {
      minDensity = minQuality = 100;
      meter();
      playhead = previewFrom;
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
      titleOverride: design.event === "follow" && !design.eventCopy ? t("alertShow.followTitle") : "",
      design: previewDesign(),
      meter: true,
      ...testValues(),
      volume: (settings?.alerts?.volume ?? 70) / 100,
      ...play ? { previewStart: previewFrom, previewEnd: previewTo } : { frameAt: playhead, muted: true }
    });
  }
  let lastClock = 0;
  function updateTime(now) {
    if (!now || now - lastClock >= 1e3 / 15) {
      lastClock = now || 0;
      if (!now) el("seek").max = design.duration;
      el("seek").value = playhead;
      el("clock").textContent = playhead.toFixed(2) + " / " + design.duration.toFixed(2) + " s";
    }
    const cursor = el("cursor");
    if (playing) timeline?.follow(playhead);
    if (cursor) cursor.style.transform = "translateX(" + playhead / design.duration * 100 + "%)";
  }
  function tick(now) {
    if (!playing) return;
    const before = Math.floor(playhead * 10);
    playhead = Math.min(previewTo, Math.max(0, (now - start) / 1e3));
    if (Math.floor(playhead * 10) !== before && design.layers.length >= 5 && playhead >= nextFilter) filterLayers();
    updateTime(now);
    if (playhead < previewTo) raf = requestAnimationFrame(tick);
  }
  window.addEventListener("message", (e) => {
    if (!dialog.open || e.origin !== location.origin || e.source !== el("frame").contentWindow || e.data?.source !== "alert-show-stage") return;
    const m = e.data;
    if (!ready && m.type === "error") return stageFailed();
    if (m.type === "ready") {
      if (ready) return;
      ready = true;
      stageState("ready");
      if (settings?.alerts?.character) post({ type: "character", character: settings.alerts.character });
      if (design && Studio.audio(design).some((s) => s.enabled)) tracks();
      preview(playing, previewFrom);
      return;
    }
    if (!msgId || m.id !== msgId) return;
    if (m.type === "design-meter" && playing) {
      minDensity = Math.min(minDensity, m.density ?? 100);
      minQuality = Math.min(minQuality, m.quality ?? 100);
      meter(m);
    }
    if (m.type === "frame") {
      stillReady = true;
      inkBoxes = m.inkBoxes || {};
      discover(m);
      if (point(selected)?.effect === "paint") bounds();
    }
    if (m.type === "started" && playing) {
      start = performance.now() - previewFrom * 1e3;
      raf = requestAnimationFrame(tick);
    }
    if (m.type === "ended" && playing && m.reason === "finished") {
      if (m.perf) meter(m.perf);
      if (desk?.looping()) return preview(true, timeline.range()[0]);
      playhead = timeline.range()[0];
      filterLayers();
      if (["motion", "animate", "audio"].includes(tab) || point(selected).tracks || point(selected).mask) inspector();
      updateTime();
      preview();
    }
    if (m.type === "error" || m.type === "design-warning") {
      warning = true;
      status(t(["CSS", "HTML", "SCRIPT"].includes(m.error) || m.error?.startsWith("DRAW_") ? "codeError" : "loadError"), true);
    } else if (m.type === "frame" && !warning && [t("loadError"), t("codeError")].includes(el("status").textContent)) showState();
  });
  function schedule() {
    if (timer) return;
    cancelPreview();
    timer = setTimeout(() => preview(), 65);
  }
  function renderSelectors() {
    el("event").value = design.event;
    options(el("library"), [["", t("new")], ["blank", t("new") + " · " + t("newBlank")], ...data.items.filter((i) => i.design.event === design.event).map((i) => {
      const state = data.staged?.includes(i.id) ? "alertDesign.studioWindow.pending" : data.active[design.event] === i.id ? "current" : "";
      return [i.id, (state ? t(state) + " · " : "") + i.name];
    })], itemId);
    const presets = E.native.includes(design.event) ? D.choices(design.event, catalog) : [];
    const examples = official.filter((p) => p.design.event === design.event);
    const menu = el("preset");
    options(menu, [["blank", t("newBlank")], ...examples.map((p) => ["studio:" + p.id, tr("official") + " · " + p.name])], "blank");
    const id = design.tier + ":" + design.variant;
    if (design.visualEvent && design.base.visible && !presets.some((v) => v.tier + ":" + v.index === id)) {
      const v = D.choices(design.visualEvent, catalog).find((v2) => v2.tier + ":" + v2.index === id);
      if (v) menu.add(new Option(t("alertDesign.convert.source") + " · " + templateName(v), id));
    }
    const group = (key, prefix) => {
      const g = text(menu, "optgroup");
      g.label = t("alertDesign.convert." + key);
      for (const v of presets) g.append(new Option(templateName(v), prefix + v.tier + ":" + v.index));
    };
    if (presets.length) {
      group("layered", "layers:");
      group("legacy", "");
    }
    const source = design.visualEvent || design.event;
    let match = presetId;
    if (!match && !design.base.visible && design.layers.length) {
      const kit = window.AlertMotifData.find((k) => k.sound === id);
      if (kit) {
        const slots = new Set(design.layers.filter((l) => l.brush?.params.pattern === kit.id).map((l) => l.brush.params.slot));
        if (kit.slots.every((k) => slots.has(k))) match = "layers:" + id;
      }
    }
    if (match && ![...menu.options].some((o) => o.value === match)) {
      const v = D.choices(source, catalog).find((v2) => v2.tier + ":" + v2.index === id);
      const project = official.find((p) => "studio:" + p.id === match);
      const label = project?.name || v && templateName(v);
      if (label) {
        const sourceOption = new Option(t("alertDesign.convert.source") + " · " + label, match);
        sourceOption.disabled = true;
        menu.add(sourceOption);
      }
    }
    const custom = !design.base.visible && (design.layers.length || design.audio?.length || design.code.enabled || design.sound.enabled);
    if (!match && custom) {
      const current = new Option(t("noBase"), "custom");
      current.disabled = true;
      menu.add(current);
    }
    if (!match && design.base.visible && design.layers.length) menu.add(new Option(t("hideBase"), "hideBase"));
    menu.value = match || (design.base.visible ? id : custom ? "custom" : "blank");
    compositionMenu();
    el("duration").value = design.duration;
  }
  function layerLabel(key) {
    const l = point(key);
    if (typeof key === "number" && l.label) return l.label;
    if (l.brush?.kind === "motif") {
      const { slot, pattern } = l.brush.params;
      return window.AlertMotifControls.label(slot, window.AlertMotifData.find((k) => k.id === pattern));
    }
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
  function select(key, jump = true, keep = false) {
    if (!keep) workspace.reset();
    else tab = "style";
    selected = key;
    if (!keep) checkpointKey = selected;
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
    if (tab !== "motion" && tab !== "stack" && !(tab === "animate" && (typeof key === "number" || native(key) || parts.includes(key)))) tab = "style";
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
    const matches = (l) => [l.label, l.folder, l.text, tags[l.tag], l.effect || l.type, l.brush?.params.text].join(" ").toLowerCase().includes(query);
    for (const r of el("layers").querySelectorAll(".ad-layer:not([data-custom])")) {
      r.hidden = !!query && !layerLabel(r.dataset.layer).toLowerCase().includes(query);
    }
    for (const r of dialog.querySelectorAll("[data-custom]")) {
      const key = +r.dataset.custom, active = inRange(point(key));
      const l = point(key), ancestors = chain(l);
      const hide = layerTools.hidden(l, key, query) || (query ? !(matches(l) || ancestors.some(matches) || layerLabel(key).toLowerCase().includes(query)) : ancestors.some((p) => p.folded) || now.checked && design.layers.length >= 5 && !active && selected !== key);
      if (r.hidden !== hide) r.hidden = hide;
      r.classList.toggle("ad-inactive", !active);
    }
    layerTools.done();
  }
  function renderLayers() {
    workspace.sync();
    layerTools.begin();
    const list = el("layers");
    list.replaceChildren();
    for (const key of listKeys()) {
      const l = point(key);
      const r = text(list, "div", "", "ad-layer" + (selected === key || workspace.chosen(key) ? " chosen" : "") + (parts.includes(key) ? " ad-part" : ""));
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
      if (Number.isInteger(key)) layerTools.attach(r, key, name);
      name.onclick = (e) => {
        if (!workspace.extend(key, e)) select(key);
      };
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
    layerTools.paginate(list);
    const editable = typeof selected === "number" && !locked(point(selected));
    for (const id of ["front", "back", "clone", "remove"]) el(id).disabled = !editable;
    if (editable) {
      el("front").disabled = sibling(1) < 0;
      el("back").disabled = sibling(-1) < 0;
    }
    if (workspace.active()) el("front").disabled = el("back").disabled = true;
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
    const host2 = D.layer({ ...instance(id), behind: root.behind }, design.duration);
    root.behind = false;
    design.components = [...lib, { id, name, duration: design.duration, layers }];
    design.layers = design.layers.filter((l) => !layers.includes(l) || l === root);
    selected = design.layers.indexOf(root);
    design.layers[selected] = host2;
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
      revision,
      saved,
      checkpoint,
      undo: undo.slice(),
      redo: redo.slice(),
      name: el("name").value,
      timeline: timeline.capture(),
      presetId,
      playhead,
      solo,
      id,
      fresh,
      filter: el("search").value,
      now: el("now").checked
    };
    const draft2 = defaultDesign(design.visualEvent || design.event);
    for (const key of ["event", "visualEvent", "eventMap", "eventCopy", "tier", "variant"]) draft2[key] = design[key];
    draft2.base.visible = false;
    draft2.sound.enabled = false;
    draft2.duration = design.duration;
    if (component) Object.assign(draft2, component);
    load({ name: component?.name || tr("component") + " " + id, design: draft2 });
  }
  function finishComposition(accept) {
    const parent = editing;
    let result = parent.design;
    if (accept) {
      const { layers, duration, whole, camera, cues } = design;
      const component = { id: parent.id, name: el("name").value.trim(), layers, duration, whole, camera, cues, dials: design.dials, lens: design.lens, markers: design.markers };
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
    if (pendingOpens.length) queueMicrotask(openPending);
    timeline.reset(parent.timeline);
    layerTools.clear();
    design = result;
    ({ itemId, revision, dirty, saved, checkpoint, playhead, presetId, selected } = parent);
    solo = accept ? null : parent.solo;
    if (accept && parent.fresh) selected = result.layers.length - 1;
    el("name").value = parent.name;
    el("search").value = parent.filter;
    el("now").checked = parent.now;
    checkpointKey = parent.selected;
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
    if (authorPreview) return authorPreview;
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
      const metric = D.metric[design.event] || D.metric[design.visualEvent];
      return metric ? "{" + metric + "}" : "{name}";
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
    workspace.bounds();
    el("resize").hidden = workspace.active() || point(selected).effect === "component" || !!locked(point(selected));
    border.hidden = !isolated(selected) || !box.visible || native(selected) && !visibleBoxes[selected] || selected === "base" && box.w === 1920 && box.h === 1080 && box.x === 960 && box.y === 540;
    Object.assign(border.style, {
      width: box.w / 19.2 + "%",
      height: box.h / 10.8 + "%",
      left: box.x / 19.2 + "%",
      top: box.y / 10.8 + "%",
      transform: "translate(-50%,-50%) rotate(" + box.angle + "deg)"
    });
    workspace.canvas?.sync(box);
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
    if (event.ctrlKey && /Mac/.test(navigator.platform)) return;
    if (workspace.canvas?.start(event)) {
      drag = { canvas: true };
      return;
    }
    const r = el("surface").getBoundingClientRect();
    const x = (event.clientX - r.left) * 1920 / r.width, y = (event.clientY - r.top) * 1080 / r.height;
    const sizing = event.target === el("resize");
    if (sizing && (locked(point(selected)) || point(selected).effect === "component")) return;
    if (!sizing) {
      const hits = listKeys().filter((key) => !locked(point(key)) && isolated(key) && hit(key, x, y));
      const rank = pickRank;
      hits.sort((k, v) => rank(k) - rank(v) || (rank(k) === 2 ? boxOf(k).w * boxOf(k).h - boxOf(v).w * boxOf(v).h : 0));
      const found = event.altKey ? hits[(hits.indexOf(selected) + 1) % hits.length] : hits.includes(selected) && selected !== "base" && rank(selected) <= rank(hits[0]) && boxOf(selected).w * boxOf(selected).h <= boxOf(hits[0]).w * boxOf(hits[0]).h * 1.05 ? selected : hits[0];
      if (workspace.down(event, found, x, y, r) || found == null) return;
      select(found, false);
    }
    const item = point(selected);
    drag = { r, x: event.clientX, y: event.clientY, initial: { ...window.AlertMotion.styleAt(item, playhead, D.ease) }, sizing };
    if (!sizing) drag.snap = workspace.canvas?.beginSnap(r, boxOf(selected));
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
  function localMove(l, x, y) {
    const group = scenePose() || { scale: 1, angle: 0 };
    const angle = -group.angle * Math.PI / 180;
    const mx = x / group.scale, my = y / group.scale;
    let dx = mx * Math.cos(angle) - my * Math.sin(angle);
    let dy = mx * Math.sin(angle) + my * Math.cos(angle);
    if (parts.includes(selected) || native(selected)) {
      const b = shownBox(design.base), a = -b.angle * Math.PI / 180;
      const x2 = dx * Math.cos(a) - dy * Math.sin(a);
      dy = (dx * Math.sin(a) + dy * Math.cos(a)) * 1080 / b.h;
      dx = x2 * 1920 / b.w;
    }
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
    return Number.isFinite(dx) && Number.isFinite(dy) ? { dx, dy } : null;
  }
  function alignLayer(parent) {
    const key = "alertDesign.surface.alignLayer";
    const list = text(row(parent, key), "select", "", "input");
    list.id = "ad-surface-align-layer";
    function targets() {
      const available = listKeys().filter((k) => k !== selected && k !== "base" && (!native(k) || visibleBoxes[k]) && boxOf(k).visible);
      options(list, [["", t("alertDesign.surface.pickLayer")], ...available.map((k) => [k, layerLabel(k)])], "");
    }
    targets();
    list.onfocus = targets;
    list.onchange = () => {
      if (!list.value) return;
      const target = /^\d+$/.test(list.value) ? +list.value : list.value;
      const here = boxOf(selected), there = boxOf(target), l = point(selected);
      if (!here.visible || !there.visible || locked(l)) return;
      const delta = localMove(l, there.x - here.x, there.y - here.y);
      if (!delta) return;
      for (const k of ["x", "y"]) {
        const dest = Studio.binding(l, l, k, playhead, status);
        const min = l.effect === "paint" ? -8e3 : owner(l) ? k === "x" ? -1920 : -1080 : 0;
        const max = l.effect === "paint" ? 8e3 : k === "x" ? 3840 : 2160;
        dest[k] = bound(Math.round(dest[k] + delta["d" + k]), min, max);
      }
      changed(true);
    };
  }
  function onMove(event) {
    if (drag?.canvas) return workspace.canvas.move(event);
    if (workspace.move(event) || !drag) return;
    remember(selected);
    const l = point(selected), v = drag.initial, frame = owner(l);
    let move2 = { x: (event.clientX - drag.x) * 1920 / drag.r.width, y: (event.clientY - drag.y) * 1080 / drag.r.height };
    if (workspace.canvas && !drag.sizing) move2 = workspace.canvas.guide(event, drag.snap, move2);
    const delta = localMove(l, move2.x, move2.y);
    if (!delta) return;
    const { dx, dy } = delta;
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
      const sx = !workspace.canvas && Math.abs(x - cx) < 14, sy = !workspace.canvas && Math.abs(y - cy) < 14;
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
    if (drag?.canvas) {
      drag = null;
      if (workspace.canvas.end()) preview();
      if (pendingOpens.length) queueMicrotask(openPending);
      return;
    }
    if (workspace.up() || !drag) return;
    const moved = drag.moved;
    drag = null;
    if (pendingOpens.length) queueMicrotask(openPending);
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
    const top = list.scrollTop;
    list.replaceChildren();
    const container = text(list, "div", "", "ad-track-list");
    const cursor = text(container, "div", "", "ad-cursor-track");
    text(cursor, "i", "").id = "ad-cursor";
    timeline.begin(container);
    const keys = listKeys().filter((key) => Number.isInteger(key) || design.base.visible && (key === "base" || selected === key || point(key).delay || point(key).end || point(key).frames.length || Object.keys(point(key).tracks || {}).length || point(key).enter !== "none" || point(key).exit !== "none"));
    if (allMotion === true || design.whole.frames.length || design.whole.enter !== "none" || design.whole.exit !== "none") keys.unshift("whole");
    if (design.camera.frames.length || allMotion === "camera") keys.unshift("camera");
    if (design.cues.length || allMotion === "cues") keys.unshift("cues");
    const audio = Studio.audio(design);
    if (!editing) keys.push(...audio.map((_, i) => i ? "sound" + i : "sound"));
    meter();
    const dense = design.layers.reduce((n, l) => n + l.frames.length + Object.values(l.tracks || {}).reduce((count, frames) => count + frames.length, 0), 0) > 1500;
    keys.forEach((key) => {
      const special = key === "camera" || key === "cues";
      const isAudio = String(key).startsWith("sound");
      const index = isAudio ? +key.slice(5) || 0 : 0;
      const item = isAudio ? audio[index] : key === "cues" ? { delay: 0, frames: resolved } : point(key);
      const frames = (isAudio ? item.envelope : item.frames) || [];
      const r = text(container, "div", "", "ad-track");
      if (typeof key === "number") r.dataset.custom = key;
      const chooseTrack = (e) => {
        if (workspace.extend(key, e)) return;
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
      bar.classList.toggle("chosen", tab === "audio" ? isAudio && Studio.sound() === index : tab === "motion" && allMotion ? key === (allMotion === true ? "whole" : allMotion) : selected === key || workspace.chosen(key));
      bar.classList.toggle("off", isAudio ? !item.enabled : item.visible === false);
      const pct = (time) => Math.min(100, 100 * time / design.duration) + "%";
      bar.style.left = pct(item.delay);
      bar.style.right = item.end > item.delay ? 100 - parseFloat(pct(item.end)) + "%" : "0";
      bar.title = item.delay + " s – " + (item.end || design.duration) + " s";
      lane.onclick = (e) => {
        const rect = lane.getBoundingClientRect();
        if (e.target === bar) {
          timeline.clear();
          chooseTrack(e);
          if (!e.detail) return;
        }
        seek((e.clientX - rect.left) / rect.width * design.duration);
      };
      if (key !== "cues") timeline.row({
        r,
        lane,
        item,
        frames,
        id: key,
        label,
        choose: chooseTrack,
        dense: dense && Number.isInteger(key) && key !== selected,
        audio: isAudio,
        props: Number.isInteger(key) || native(key) || parts.includes(key)
      });
      else for (const k of frames) {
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
          if (k.trigger !== "time") return;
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
            at = +Math.min(max, Math.max(min, timeline.magnet(origin + dx / width * design.duration, move2))).toFixed(2);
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
            tab = isAudio ? "audio" : "motion";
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
        if (workspace.timeline(e, key, lane)) return;
        const x = e.clientX, delay = item.delay, stop = item.end;
        const rect = lane.getBoundingClientRect();
        bar.setPointerCapture(e.pointerId);
        let moved = false;
        bar.onpointermove = (next) => {
          if (Math.abs(next.clientX - x) < 2) return;
          moved = true;
          remember(key);
          const max = design.duration - (stop > delay ? stop - delay : 0.05);
          item.delay = Math.min(max, timeline.magnet(delay + (next.clientX - x) / rect.width * design.duration, next));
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
              for (const list2 of [...Object.values(l.tracks || {}), l.envelope, l.mask?.frames]) {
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
    layerTools.paginate(container);
    filterLayers();
    timeline.finish(top);
    updateTime();
  }
  function seek(time, reuse = false) {
    playhead = Math.max(0, Math.min(design.duration - 1e-3, time));
    filterLayers();
    if (["motion", "animate", "audio"].includes(tab) || point(selected).tracks || point(selected).mask) inspector();
    updateTime();
    if (reuse && reuseStill()) post({ type: "seek", id: msgId, frameAt: playhead });
    else preview();
  }
  function scrub(field) {
    window.AlertDesk.scrub(field, () => {
      lastField = null;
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
      media: () => data.media,
      surfaceChanged: changed,
      alignLayer,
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
      editing: !!editing,
      current: () => dialog.open && api.design === design,
      audioUrl: (s) => {
        if (s.asset) return host.media(s.asset);
        const [tier, ix] = (s.source || sceneKey()).split(":");
        const frame = el("frame");
        return new URL(frame.contentWindow.__alertStage.sfxBase(tier, Number(ix)) + ".ogg", frame.src).href;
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
    const animatable = custom || native(selected) || isPart;
    const isLocked = custom && locked(l);
    const shortcut = (parent, obj, k, label) => {
      if (animatable && ["style", "stack", "motion"].includes(tab)) Studio.shortcut(api, parent, obj, k, label);
    };
    window.AlertMask.clear?.();
    pane.replaceChildren();
    el("tabs").querySelectorAll("button").forEach((b) => {
      b.hidden = b.dataset.action === "animate" && !animatable || !!editing && ["audio", "code"].includes(b.dataset.action);
      b.classList.toggle("active", b.dataset.action === tab);
      b.setAttribute("aria-pressed", String(b.dataset.action === tab));
    });
    if (tab === "style" && workspace.batchPane(pane)) return;
    if (tab === "style" && selected === "base" && !design.base.visible && !design.layers.length) {
      const start2 = text(pane, "div", "", "ad-blank-start");
      text(start2, "h4", t("newBlank"));
      for (const key of ["addText", "addImage"]) button(start2, key, () => el("left").querySelector("[data-action=" + key + "]").click(), key === "addText");
      button(start2, "alertDesign.time.shape", () => add({ type: "effect", effect: "shape", enter: "zoom", exit: "fade" }));
      button(start2, "media", library);
      return;
    }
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
      const displayed = () => key === "end" && !obj.end ? design.duration : key === "distance" ? live[key] ?? 0 : live[key];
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
            if (["target", "current"].includes(key)) {
              sample.progress = sample.target > 0 ? Math.min(100, Math.round(sample.current / sample.target * 1e4) / 100) : 0;
              if (el("prop-progress")) el("prop-progress").value = sample.progress;
            }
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
      options(presets, ["choosePreset", ...D.motionPresets, ...list.length ? ["clearKeys"] : []].map((k) => [k, t(k)]), "choosePreset");
      presets.onchange = async () => {
        if (presets.value === "choosePreset") return;
        if (list.length && !await ask(presets.value === "clearKeys" ? "clearKeys" : "replaceFrames")) {
          presets.value = "choosePreset";
          return;
        }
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
        if (presets.value === "fleetColors" && target === l && style && !l.type) style.type = "text";
        target.frames = presets.value === "clearKeys" ? [] : D.presetFrames(presets.value, start2, end, design.duration);
        if (target.frames.length) playhead = (target.frames[1] || target.frames[0]).at;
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
      extra.curve(current, "curve", "curve", list);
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
          const b = button(hints, E.variableKey(variable, design), () => {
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
      const audio = mediaKinds.includes("audio");
      button(r, title, () => upload(accept, (file) => {
        if (audio) {
          obj.source = "";
          obj.enabled = true;
          delete obj.wave;
        }
        obj[key] = file.asset;
        if (key === "asset" && obj.effect === "paint") obj.brush.params.icon = "custom";
        else if (key === "asset" && !audio) obj.type = file.kind;
        changed(true);
      }));
      const stock = data.media.filter((m) => mediaKinds.includes(m.kind));
      if (stock.length) {
        const select2 = text(r, "select", "", "input");
        select2.setAttribute("aria-label", t("media"));
        const fallback = audio && obj.source && !obj.asset ? "noUploadedSound" : "original";
        options(select2, [
          ...obj === l && l.type !== "text" && l.effect !== "paint" ? [] : [["", t(fallback)]],
          ...stock.map((m, i) => [m.asset, i + 1 + " · " + m.asset.slice(-5).replace(/^.\./, ".") + " · " + formatSize(m.bytes)])
        ], obj[key]);
        select2.onchange = () => {
          if (audio) {
            obj.source = "";
            obj.enabled = true;
            delete obj.wave;
          }
          obj[key] = select2.value;
          if (key === "asset" && obj.effect === "paint") obj.brush.params.icon = select2.value ? "custom" : "actor";
          else if (key === "asset" && !audio) obj.type = stock.find((f) => f.asset === obj[key])?.kind || obj.type;
          changed(true);
        };
      }
      const formats = mediaKinds.includes("image") ? "PNG / JPG / GIF / WebP" + (mediaKinds.includes("video") ? " / WebM" : "") : accept.replaceAll(",", " / ");
      text(container, "p", formats + (mediaKinds.includes("font") ? " · 4 MB" : " · 12 MB"), "ad-note");
    }
    function variables() {
      return ["name", ...D.eventFields[design.event], ...Object.keys(design.eventMap || {})];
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
      if (k === "particles") {
        if (!editing) check(design, "fullParticles");
        window.AlertDynamics.particles(api);
        return extra.particleControls();
      }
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
      if (l.groupScale != null && l.effect !== "paint" && l.effect !== "component" && !D.isFrame(l)) num(l, "groupScale", 1, 400, 1, pane, tr("scale"));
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
        const credit = originalText("amount");
        const value = {
          heading: design.title || t(eventLabels[design.event]),
          byline: design.caption || "{name}",
          amount: credit,
          message: D.eventFields[design.event].includes("message") ? "{message}" : "{name}"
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
    if (tab === "animate" && animatable) {
      if (custom) window.AlertBindings.controls(api);
      return Studio.animate(api);
    }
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
      if (allMotion === "camera") {
        window.AlertBindings.lens(api);
        return keyControls(design.camera);
      }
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
      const exitNames = { leftIn: "leftOut", rightIn: "rightOut", topIn: "topOut" };
      combo(target, "exit", D.effects, D.effects.map((effect) => t(exitNames[effect] || effect)));
      num(target, "speed", 0.2, 4, 0.1);
      num(target, "shake", 0, 80, 1, pane, toolLabel("shake"));
      num(target, "repeat", 1, 30);
      check(target, "loop");
    } else if (tab === "audio") {
      const a = Studio.audioPicker(api);
      check(a, "enabled", "enableSound");
      const stock = [...new Map(D.events.flatMap((e) => D.choices(e, catalog)).map((v) => [v.tier + ":" + v.index, v])).values()];
      const source = combo(
        a,
        "source",
        ["", ...stock.map((v) => v.tier + ":" + v.index)],
        [t("original"), ...stock.map(templateName)],
        "alertDesign.tool.track"
      );
      if (a.asset) {
        const current = new Option(t("uploadedSound"), "uploaded");
        current.disabled = true;
        source.add(current);
        source.value = current.value;
      }
      source.onchange = () => {
        a.source = source.value;
        a.asset = "";
        delete a.wave;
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
      const redrawSample = () => {
        updateSignals();
        tracks();
        schedule();
      };
      const buttons = text(pane, "div", "", "ad-actions");
      button(buttons, "play", () => preview(true, 0), true);
      button(buttons, "alertDesign.preflight.title", () => preflight.open());
      button(buttons, "alertDesign.live.reset", () => {
        Object.assign(sample, E.sample(design.event));
        inspector();
        redrawSample();
      });
      window.AlertConditions.test(api, sample, redrawSample);
      for (const key of ["name", ...E.fields[design.event]]) {
        const label = E.variableKey(key, design);
        if (E.numeric.includes(key)) {
          const min = key === "delta" ? -1e12 : 0;
          num(sample, key, min, key === "progress" ? 100 : 1e12, 1, pane, t(label), false);
        } else stringField(sample, key, key === "message" ? 140 : key === "amount" ? 24 : 80, label, key === "message");
      }
      if (!E.native.includes(design.event)) {
        note("alertDesign.live.sampleHint");
        for (const kind of ["entries", "choices", "leaders"]) {
          const group = text(pane, "details", "", "ad-sample-list");
          text(group, "summary", t("alertDesign.live." + kind));
          const field = text(group, "textarea", "", "input");
          field.id = "ad-sample-" + kind;
          field.setAttribute("aria-label", group.firstElementChild.textContent);
          field.maxLength = 12e3;
          field.value = sample[kind].map((row2) => (row2.name || row2.title || "") + ", " + row2.value).join("\n");
          field.oninput = () => {
            const rows = field.value.split("\n").filter((line) => line.trim()).map((line) => {
              const at = Math.max(line.lastIndexOf(","), line.lastIndexOf("，"));
              const name = (at === -1 ? line : line.slice(0, at)).trim();
              return { name, title: name, value: at === -1 ? 1 : Number(line.slice(at + 1)) || 0, type: "custom" };
            });
            sample[kind] = E.rows(rows, kind, kind === "entries" ? 100 : kind === "leaders" ? 10 : 25);
            if (kind === "choices" && E.isVote(design.event)) {
              const votes = E.totalOf(sample.choices);
              for (const key of ["current", "total"]) {
                sample[key] = votes;
                const field2 = el("prop-" + key);
                if (field2) field2.value = votes;
              }
            }
            redrawSample();
          };
        }
      }
    } else if (tab === "code") {
      const c = design.code;
      button(pane, "editSource", editSource);
      check(c, "enabled", "customCode");
      note("sandbox");
      window.AlertDrawControls.inspector(api);
      const r = text(pane, "div", "", "ad-row");
      button(r, "source", async () => {
        if ((c.html || c.css || c.js) && !await ask("overwriteCode")) return;
        Object.assign(c, {
          enabled: true,
          html: '<div class="note">{result}</div>',
          css: ".note { position:absolute; top:12%; width:100%; text-align:center; font:bold 72px sans-serif; color:#ffda82; text-shadow:0 4px 10px #101018; animation:in .45s both; }\n@keyframes in { from { opacity:0; transform:translateY(-32px); } }",
          js: "return " + JSON.stringify(t("sampleText").split("{name}")[0]) + " + event.name + " + JSON.stringify(t("sampleText").split("{name}")[1] || "") + ";"
        });
        changed(true);
      });
      button(r, "common.reset", async () => {
        if (!await ask("overwriteCode", {}, "resetCode")) return;
        design.code = saved ? JSON.parse(saved).design.code : defaultDesign(design.event).code;
        changed(true);
      }).textContent = t("resetCode");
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
      window.AlertConditions.controls(api);
      if (native(selected) && !style) pieceOptions();
      if (typeof selected === "number") {
        layerOptions();
        window.AlertMask.controls(api);
        const depthWrap = text(pane, "details", "", "ad-depth-panel");
        text(depthWrap, "summary", t("alertDesign.signal.space"));
        depthWrap.open = !!l.distance || !!l.tracks?.distance;
        num(l, "distance", -100, 100, 1, depthWrap, t("alertDesign.signal.distance"));
        window.AlertBindings.lens({ ...api, pane: depthWrap });
      }
      const hasSurface = l.effect === "paint" ? ["plate", "rectangle"].includes(l.brush.kind) || l.brush.kind === "motif" && l.brush.params.slot !== "exit" : !["component", "group", "frame"].includes(l.effect);
      if (selected !== "base" && hasSurface) {
        window.AlertSurface.controls(api, l, {
          layers: typeof selected !== "number" || l.effect === "paint",
          decor: selected === "plate" || l.brush?.params.slot?.split(".").pop() === "plate"
        });
      }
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
        combo(style, "weight", D.weights, D.weights);
        color("color", style);
        color("accent", style);
        num(style, "nameSize", 25, 300);
        syncNameOptions(el("prop-text"));
        combo(style, "finish", D.finishes, D.finishes.map(toolLabel), "alertDesign.tool.finish");
        num(style, "depth", 0, 40, 1, pane, toolLabel("depth"));
        num(style, "rim", 0, 24, 1, pane, toolLabel("rim"));
        if (style.countUp || [...D.eventFields[design.event], ...Object.keys(design.eventMap || {})].some((k) => E.counterFields.includes(k))) {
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
          if (l.type === "image" || l.effect === "art") window.AlertDynamics.controls(api);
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
    async function closeEditor() {
      if (raw.value === initial || await ask("discard")) modal.close();
    }
    button(header, "common.close", closeEditor);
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
      run.disabled = raw.readOnly = reset.disabled = apply.disabled = false;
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
        run.disabled = raw.readOnly = reset.disabled = apply.disabled = true;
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
    const initial = JSON.stringify(design, null, 2);
    raw.value = initial;
    raw.maxLength = 16777216;
    raw.spellcheck = false;
    const actions = text(modal, "div", "", "ad-row");
    const reset = button(actions, "common.reset", async () => {
      if (worker || raw.value !== initial && !await ask("overwriteCode")) return;
      raw.value = initial;
      error.textContent = report.textContent = "";
    });
    const error = text(actions, "span", "", "ad-error");
    const apply = button(actions, "useSource", () => {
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
    modal.oncancel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeEditor();
    };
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
    const usage = layerTools.library(modal, body);
    const audio = Studio.audio(design);
    const track = Math.min(Studio.sound(), audio.length - 1);
    for (const file of data.media) {
      const card = text(body, "div", "", "ad-file");
      if (file.kind === "image" || file.kind === "video") {
        const media = text(card, file.kind === "video" ? "video" : "img");
        media.src = host.media(file.asset);
        media.muted = true;
        media.preload = "metadata";
      } else text(card, "strong", file.asset.split(".").pop().toUpperCase());
      text(card, "small", formatSize(file.bytes) + " · " + file.asset.slice(0, 7));
      const bar = text(card, "div", "", "ad-row");
      const label = file.kind === "audio" ? "audio" : file.kind === "font" ? "font" : "add";
      const btn = button(bar, label, () => {
        modal.close();
        if (file.kind === "audio") {
          const clip = audio[track];
          clip.asset = file.asset;
          clip.source = "";
          clip.enabled = true;
          delete clip.wave;
          Studio.setSound(track);
          tab = "audio";
          changed(true);
        } else if (file.kind === "font") {
          point(selected).fontAsset = file.asset;
          tab = "style";
          changed(true);
        } else add({ type: file.kind, asset: file.asset, enter: "zoom" });
      });
      if (file.kind === "audio") btn.textContent = t("useOnTrack", { n: track + 1 });
      if (file.kind === "font") btn.textContent = t("applyFont");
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
      usage(card, file.asset);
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
    dialog.innerHTML = '<div id="ad-editor"><header class="ad-head"><h2 id="ad-title"></h2><input id="ad-name" class="input" maxlength="80"><span id="ad-badge"></span><div id="ad-actions"></div></header><div class="ad-grid"><aside class="ad-sidebar" id="ad-left"></aside><main class="ad-center"><div id="ad-previewbar" class="ad-row"></div><div id="ad-viewport"><div id="ad-surface"><iframe id="ad-frame" tabindex="-1" allow="autoplay"></iframe><div id="ad-selection" hidden><i id="ad-resize"></i></div></div></div><div id="ad-player" class="ad-row"></div><div id="ad-timebar" class="ad-row"></div><div id="ad-tracks"></div></main><aside class="ad-sidebar ad-right"><select id="ad-insert" class="input"></select><div id="ad-tabs"></div><div id="ad-props"></div></aside></div></div><footer class="ad-foot"><span id="ad-status" role="status"></span><div id="ad-foot-actions"></div></footer>';
    el("title").textContent = t("title");
    insertMenu();
    el("name").setAttribute("aria-label", t("templateName"));
    el("name").oninput = setDirty;
    const act = el("actions");
    button(act, "alertDesign.work.history", historyDialog).id = "ad-history";
    button(act, "save", () => save(false));
    button(act, "saveAs", () => save(false, true)).id = "ad-copy";
    button(act, "apply", () => save(true), true).id = "ad-apply";
    button(act, "common.close", close);
    const foot = el("foot-actions");
    foot.inert = true;
    button(foot, "alertDesign.author.title", openAuthor).id = "ad-author";
    button(foot, "alertDesign.rules.title", openRules).id = "ad-rules";
    button(foot, "unassign", async () => {
      const event = design.event;
      const id = data.active[event];
      const item = data.items.find((i) => i.id === id);
      if (!id || !await ask("confirmUnassign", { event: t(eventLabels[event]), name: item?.name || t("current") }, "unassign")) return;
      if (data.active[event] !== id) return status(t("alertDesign.studioWindow.conflict"), true);
      work(async () => {
        data = await request("/activate", "POST", { id: "", event });
        renderSelectors();
        showState();
      });
    }).id = "ad-unbind";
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
    const heading = text(left, "div", "", "ad-row ad-event-heading");
    events.parentNode.before(heading);
    const caption = events.previousElementSibling;
    caption.id = "ad-event-label";
    events.setAttribute("aria-labelledby", caption.id);
    heading.append(caption);
    button(heading, "alertDesign.convert.open", openConvert).id = "ad-convert";
    selectField("library", async () => {
      const blank = el("library").value === "blank";
      const item = data.items.find((i) => i.id === el("library").value);
      if (dirty && !await ask("discard")) {
        renderSelectors();
        return;
      }
      if (blank) {
        const draft2 = defaultDesign(design.event);
        draft2.base.visible = draft2.sound.enabled = false;
        load({ design: draft2, name: t(eventLabels[draft2.event]) + " · " + t("newBlank") });
      } else if (item) load(item);
      else loadActive(design.event, true);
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
      const name = data.items.find((i) => i.id === itemId)?.name || el("name").value;
      const referenced = data.active[design.event] === itemId || data.rules?.some((r) => r.targets.includes(itemId));
      if (!await ask(referenced ? "confirmDeleteLinked" : "confirmDelete", { name }, "common.delete")) return;
      work(async () => {
        data = await request("/" + itemId, "DELETE");
        loadActive(design.event);
      });
    }).id = "ad-delete";
    selectField("preset", async () => {
      const which = el("preset").value;
      if (which === presetId || which === "custom") return;
      if (which === "blank") {
        if (dirty && !await ask("discard")) {
          renderSelectors();
          return;
        }
        return openDocument({ event: design.event, blank: true });
      }
      if (which.startsWith("layers:")) {
        if (dirty && !await ask("discard")) {
          renderSelectors();
          return;
        }
        const id = which.slice(7);
        const v = D.choices(design.event, catalog).find((v2) => v2.tier + ":" + v2.index === id);
        if (!v) {
          renderSelectors();
          return;
        }
        const kit = window.AlertMotifData.find((p) => p.sound === id);
        const draft2 = window.AlertConvert.layered(design.event, v, kit, catalog);
        load({ design: draft2, name: t(eventLabels[design.event]) + " · " + templateName(v), preset: which });
        return;
      }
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
        const draft2 = defaultDesign(design.event, variant);
        if (variant) return load({ design: draft2, name: t(eventLabels[draft2.event]) + " · " + templateName(variant) });
        draft2.base.visible = draft2.sound.enabled = false;
        return load({ design: draft2, name: t(eventLabels[draft2.event]) + " · " + t("newBlank") });
      }
      presetId = "";
      if (which === "hideBase") {
        design.base.visible = false;
        design.sound.enabled = false;
        selected = initialSelection();
      } else {
        const variant = D.choices(design.event, catalog).find((v) => v.tier + ":" + v.index === which);
        const previous = design;
        design = defaultDesign(previous.event, variant);
        Object.assign(design, { layers: previous.layers, markers: previous.markers, components: previous.components, cues: previous.cues, camera: previous.camera, whole: previous.whole, audio: previous.audio, code: previous.code, portrait: previous.portrait, mascot: previous.mascot });
        if (previous.sound.asset) design.sound = previous.sound;
        if (!itemId) el("name").value = t(eventLabels[design.event]) + " · " + templateName(variant);
        selected = initialSelection();
      }
      tab = "style";
      playhead = Math.min(3, design.duration * 0.53);
      changed(true);
    }).title = t("switchBack");
    const project = document.createElement("details");
    project.className = "ad-template-fold";
    project.open = true;
    const summary = text(project, "summary", t("alertDesign.studioWindow.projects"));
    summary.id = "ad-project-controls";
    project.append(...left.children);
    left.append(project);
    const header = text(left, "div", "", "ad-row ad-section");
    header.id = "ad-layer-head";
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
      if (workspace.active()) return workspace.action("clone");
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
      if (workspace.active()) return workspace.action("remove");
      const l = point(selected);
      if (D.isFrame(l)) {
        for (const child of design.layers) if (child.inside === l.group) mount(child, owner(l), true);
      }
      design.layers.splice(selected, 1);
      selected = design.layers.length ? design.layers.length - 1 : "base";
      changed(true);
    }).id = "ad-remove";
    button(left, "restore", async () => {
      if (!saved || !dirty) return;
      const original = JSON.parse(saved);
      if (!await ask("confirmRestore", { name: original.name }, itemId ? "resetSaved" : "restore")) return;
      design = original.design;
      el("name").value = original.name;
      solo = null;
      selected = initialSelection();
      tab = "style";
      changed(true);
    }).id = "ad-restore";
    for (const key of ["style", "motion", "animate", "stack", "audio", "sample", "code"]) {
      const b = button(el("tabs"), key === "stack" ? pro(key) : key === "animate" ? sk(key) : key, () => {
        const affectsTracks = (value) => value === "audio" || value === "animate" || value === "motion" && allMotion;
        const redraw = affectsTracks(tab) || affectsTracks(key);
        tab = key;
        inspector();
        if (redraw) tracks();
        el("props").scrollTop = 0;
      });
      b.dataset.action = key;
      if (["motion", "animate"].includes(key)) b.title = t("alertDesign.studioWindow." + key + "Tip");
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
    Object.assign(seekInput, { id: "ad-seek", step: 0.01, min: 0, oninput: () => seek(+seekInput.value, true) });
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
    workspace = window.AlertWorkspace.create({
      dialog,
      el,
      text,
      button,
      input,
      point,
      boxOf,
      inRange,
      locked,
      chain,
      changed,
      status,
      t,
      select,
      isolated,
      mount,
      owner,
      listKeys,
      remember,
      textSettings,
      selectedFrame,
      layerPose,
      layerLabel,
      native,
      parts,
      syncNameOptions,
      hit,
      group: () => layerTools.group(),
      creation: () => creation.open(),
      layerClipboard: () => timeline.dropClipboard(),
      snapTime: (at, event) => timeline.magnet(at, event),
      read: () => ({ design, catalog, selected, media: data.media, editing, playing, playhead, busy, tab, inkBoxes }),
      togglePlay: () => {
        if (!busy && !drag && design && !dialog.querySelector("dialog[open]")) el("play").click();
      },
      unSolo: () => {
        solo = null;
      },
      reveal: revealSelection,
      afterRemove: () => {
        selected = design.layers.length ? design.layers.length - 1 : "base";
        tab = "style";
      },
      scenePose,
      parentPose,
      matrix: (i) => inkBoxes[i]?.inverse,
      bounds,
      post: (items) => post({ type: "layout", id: msgId, items, frameAt: playhead })
    });
    desk = window.AlertDesk.create({
      dialog,
      el,
      text,
      button,
      ask,
      seek: (time) => seek(time, true),
      status,
      read: () => ({ name: el("name").value, dirty, editing, playhead, duration: design?.duration, itemId, event: design?.event }),
      allowed: () => !!design && !busy && !drag && !editing && !dialog.querySelector("dialog[open]"),
      load: openDocument,
      capture,
      resume,
      palette: () => layerTools.palette()
    });
    const api = {
      dialog,
      el,
      text,
      button,
      input,
      options,
      t,
      ask,
      point,
      boxOf,
      inRange,
      locked,
      chain,
      changed,
      status,
      select,
      isolated,
      mount,
      owner,
      scenePose,
      parentPose,
      layerPose,
      bounds,
      remember,
      refresh,
      inspector,
      schedule,
      layerLabel,
      seek,
      canContain,
      nextGroup,
      textSettings,
      hit,
      listKeys,
      workspace,
      desk,
      testValues,
      host,
      upload,
      tracks,
      renderLayers,
      filterLayers,
      library,
      add,
      read: () => ({ design, catalog, selected, media: data.media, editing, playing, playhead, tab, dirty, busy, drag, sample, resolved, solo, inkBoxes, character: settings?.alerts?.character, volume: settings?.alerts?.volume ?? 70 }),
      show: (index, panel = "style", at, audioIndex) => {
        solo = null;
        el("search").value = "";
        el("now").checked = false;
        layerTools?.clear();
        const l = point(index);
        if (!l) return;
        for (const p of chain(l)) p.folded = false;
        desk.inspector();
        if (Number.isInteger(audioIndex)) Studio.setSound(audioIndex);
        select(index, at == null);
        tab = panel;
        if (Number.isFinite(at)) seek(at);
        inspector();
        tracks();
        revealSelection();
      },
      component: beginComposition,
      property: (index) => {
        desk.inspector();
        tab = "animate";
        select(index, false);
      },
      pause: () => {
        if (playing) seek(playhead);
      },
      commit: (draft2, indices = []) => {
        const next = D.normalize(draft2, catalog);
        design = next;
        solo = null;
        workspace.reset();
        if (indices.length) workspace.choose(indices);
        else if (!point(selected)) selected = initialSelection();
        changed(true);
      },
      relink: (payload, missing = D.assets(payload).filter((id) => !data.media.some((f) => f.asset === id))) => layerTools.relink(payload, missing),
      creation: () => creation.open(),
      preflight: () => preflight.open()
    };
    layerTools = window.AlertLayerTools?.create(api);
    timeline = window.AlertTimeline?.create(api);
    creation = window.AlertCreation?.create(api);
    preflight = window.AlertPreflight?.create(api);
    button(el("foot-actions"), "alertDesign.preflight.title", () => preflight.open()).id = "ad-check-show";
    button(header, "alertDesign.creation.title", () => creation.open()).id = "ad-creation-open";
    surface.onpointerdown = onPointer;
    surface.onpointermove = onMove;
    surface.onlostpointercapture = endDrag;
    el("frame").title = t("title");
    const note = text(el("viewport"), "div");
    note.id = "ad-stage-note";
    note.setAttribute("role", "status");
    text(note, "span");
    button(note, "retryPreview", loadStage);
    loadStage();
  }
  function capture() {
    recovery.flush();
    return {
      itemId,
      revision,
      selection,
      event: design.event,
      dirty,
      saved,
      checkpoint,
      presetId,
      name: el("name").value,
      view: { selected, tab, playhead, timeline: timeline.capture(), scroll: el("props").scrollTop, now: el("now").checked },
      undo: undo.slice(),
      redo: redo.slice(),
      sample: structuredClone(sample),
      search: el("search").value,
      viewport: workspace.viewport(),
      filter: el("layers").scrollTop,
      left: el("left").scrollTop
    };
  }
  function resume(doc) {
    const item = JSON.parse(doc.checkpoint);
    load({ ...item, id: doc.itemId, revision: doc.revision, preset: doc.presetId }, item.design.event, doc.view, doc.sample);
    selection = doc.selection;
    saved = doc.saved;
    dirty = doc.dirty;
    checkpoint = doc.checkpoint;
    undo.push(...doc.undo);
    redo.push(...doc.redo);
    el("search").value = doc.search;
    filterLayers();
    el("layers").scrollTop = doc.filter;
    el("left").scrollTop = doc.left;
    workspace.restore(doc.viewport);
    showState();
  }
  function openDocument(params) {
    const event = D.events.includes(params.event) ? params.event : "sub";
    const item = params.item && data.items.find((record) => record.id === params.item);
    const original = params.template && official.find((record) => record.id === params.template);
    Object.assign(sample, E.sample(params.event ? event : item?.design.event || original?.design.event || event));
    if (item) {
      if (params.event && event !== item.design.event) {
        load({ name: item.name, design: window.AlertRouting.convert(item.design, event, t(eventLabels[event]), catalog) });
      } else load(item);
    } else if (params.preset) {
      const [, source, tier, index] = String(params.preset).split(":");
      const match = E.native.includes(source) && D.choices(source, catalog).find((v) => v.tier === tier && String(v.index) === index);
      if (!match) return loadActive(event);
      const draft2 = defaultDesign(source, match);
      load({ name: templateName(match), design: window.AlertRouting.convert(draft2, event, t(eventLabels[event]), catalog) });
    } else if (original) {
      const project = params.event && event !== original.design.event ? window.AlertRouting.convert(original.design, event, t(eventLabels[event]), catalog) : original.design;
      load({ ...original, design: project, id: "", preset: "studio:" + original.id });
    } else if (params.blank) {
      const draft2 = defaultDesign(event);
      draft2.base.visible = draft2.sound.enabled = false;
      load({ design: draft2, name: t(eventLabels[event]) + " · " + t("newBlank") });
    } else loadActive(event);
    if (params.pick && host.returnProject) {
      selection = { pick: String(params.pick).slice(0, 100), event };
      showState();
    }
    if (params.media) library();
    if (params.fallback) status(t("alertDesign.studioWindow.fallback"));
  }
  window.addEventListener("alert-bindings", (e) => {
    if (!dialog.open || !design || !data || !e.detail) return;
    const { active, linked, staged } = e.detail;
    if (!active || !Array.isArray(linked) || !Array.isArray(staged)) return;
    Object.assign(data, { active, linked, staged });
    if (!busy && itemId) showState();
  });
  async function openPending() {
    if (!pendingOpens.length || opening || !dialog.open || !design || busy || drag || editing || dialog.querySelector("dialog[open]")) return;
    const params = pendingOpens.shift();
    opening = true;
    let loaded = false;
    try {
      await work(async () => {
        data = await request("");
        loaded = true;
      });
      if (loaded) desk?.add(params);
    } finally {
      opening = false;
      if (pendingOpens.length) queueMicrotask(openPending);
    }
  }
  window.addEventListener("alert-open-project", (e) => {
    if (!host.standalone || !e.detail) return;
    pendingOpens.push(e.detail);
    openPending();
  });
  dialog.addEventListener("close", () => queueMicrotask(openPending), true);
  window.addEventListener("beforeunload", (event) => {
    if (dialog.open && (dirty || editing?.dirty || desk?.pending())) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  async function close() {
    if (busy || (dirty || !editing && desk?.pending()) && !await ask(!editing && desk?.pending() ? "alertDesign.studioWindow.leave" : "discard")) return;
    if (editing) return finishComposition(false);
    recovery.flush();
    cancelPreview();
    post({ type: "stop" });
    clearTimeout(stageTimer);
    ready = false;
    drag = null;
    design = null;
    creation?.destroy?.();
    preflight?.destroy?.();
    layerTools?.destroy?.();
    timeline?.destroy?.();
    workspace?.destroy();
    desk?.destroy();
    desk = null;
    dialog.close();
    dialog.replaceChildren();
    pendingOpens.length = 0;
    if (host.standalone && window.opener) window.close();
    open.focus();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (!host.standalone || editing) close();
  };
  function layerShortcut(key) {
    if (["in", "out", "prevKey", "nextKey"].includes(key)) {
      const layers = workspace.active() ? workspace.keys().map(point) : [point(selected)];
      if (key === "in") seek(Math.min(...layers.map((l) => l.delay || 0)));
      else if (key === "out") seek(Math.max(...layers.map((l) => l.end > l.delay ? l.end : design.duration)) - 1e-3);
      else {
        const dir = key === "nextKey" ? 1 : -1;
        let nearest = Infinity;
        for (const l of layers) {
          for (const list of [l.frames, l.mask?.frames, ...Object.values(l.tracks || {})]) {
            for (const k of list || []) {
              const delta = (k.at - playhead) * dir;
              if (delta > 5e-4 && delta < nearest) nearest = delta;
            }
          }
        }
        if (Number.isFinite(nearest)) seek(playhead + dir * nearest);
      }
      return true;
    }
    const name = { position: "x", rotation: "angle", opacity: "opacity" }[key];
    if (!name || locked(point(selected))) return false;
    desk.inspector();
    if (tab !== "style") {
      tab = "style";
      inspector();
    }
    const field = el(workspace.active() ? "many-" + (key === "opacity" ? "alpha" : name) : "prop-" + name);
    if (field) {
      field.focus();
      field.select();
      field.scrollIntoView({ block: "nearest" });
    }
    return !!field;
  }
  function editorKey(e) {
    e.stopPropagation();
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || !design || busy || drag || dialog.querySelector("dialog[open]")) return;
    const cmd = e.key === "Escape" ? "escape" : desk?.lookup(e);
    if (!cmd) return;
    const field = e.target.closest("input,textarea,select,[contenteditable]") || e.target.isContentEditable;
    if (field && !((cmd === "save" || cmd === "saveAs") && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s")) return;
    if (cmd !== "escape") e.preventDefault();
    const nudge = /^move(Left|Right|Up|Down)(Ten)?$/.exec(cmd);
    if (e.repeat && !nudge && !["previous", "next", "previousTen", "nextTen", "undo", "redo"].includes(cmd)) return;
    if (timeline.shortcut(cmd) || layerTools?.shortcut(cmd) || desk.shortcut(cmd) || workspace.shortcut(cmd, e)) {
      e.preventDefault();
      return;
    }
    if (cmd === "save" || cmd === "saveAs") return save(false, cmd === "saveAs");
    if (cmd === "redo") return stepHistory(redo, undo);
    if (cmd === "undo") return stepHistory(undo, redo);
    if (!nudge) {
      layerShortcut(cmd);
      return;
    }
    if (playing || locked(point(selected))) return;
    const direction = nudge[1];
    const step = nudge[2] ? 10 : 1;
    const horizontal = direction === "Left" || direction === "Right";
    const delta = direction === "Left" || direction === "Up" ? -step : step;
    if (workspace.active()) workspace.nudge(horizontal ? delta : 0, horizontal ? 0 : delta);
    else {
      const l = point(selected), frame = selectedFrame();
      const axis = (frame ? "d" : "") + (horizontal ? "x" : "y");
      const limit = horizontal ? 1920 : 1080;
      const target = frame || Studio.binding(l, l, axis, playhead, status);
      const [min, max] = frame ? [-limit, limit] : l.effect === "paint" ? [-8e3, 8e3] : l.inside ? [-limit, limit * 2] : [0, limit];
      target[axis] = Math.max(min, Math.min(max, target[axis] + delta));
      syncBoxes();
    }
    updateSignals();
    remember(selected);
    setDirty();
    bounds();
    if (reuseStill() && !workspace.active() && Number.isInteger(selected) && !point(selected).tracks) {
      const { x, y, w, h } = point(selected);
      post({
        type: "layout",
        id: msgId,
        key: selected,
        box: { x, y, w, h, frame: selectedFrame() },
        frameAt: playhead,
        reportFrame: point(selected).effect === "paint"
      });
    } else schedule();
  }
  dialog.addEventListener("keydown", editorKey);
  document.addEventListener("keydown", (e) => {
    if (dialog.open && e.target === document.body && !dialog.querySelector("dialog[open]")) {
      el("surface")?.focus({ preventScroll: true });
      editorKey(e);
    }
  });
  let openingEditor = false;
  open.addEventListener("click", async () => {
    if (dialog.open || openingEditor) return;
    openingEditor = true;
    try {
      await recovery.start(recoveryStatus);
    } finally {
      openingEditor = false;
    }
    build();
    dialog.showModal();
    host.settings((result) => {
      if (!dialog.open || !result?.settings) return;
      settings = result.settings;
      post({ type: "character", character: settings.alerts.character });
    });
    work(async () => {
      [data, catalog, official] = await Promise.all([request(""), ...["catalog", "official"].map((id) => fetch("alert-show/" + id + ".json").then((r) => r.json()))]);
      if (!data.studio) throw new Error("UPDATE_SERVER");
      official = official.map((item) => D.localizeExample(item, window.I18n.catalogs, window.I18n.current()));
      openDocument(host.initial());
    });
  });
})();
