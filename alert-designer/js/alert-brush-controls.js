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
