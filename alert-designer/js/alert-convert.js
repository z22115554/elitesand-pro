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
