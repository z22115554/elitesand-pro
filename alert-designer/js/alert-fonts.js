(function() {
  "use strict";
  const D = window.AlertDesign;
  const uploaded = /* @__PURE__ */ new Map(), resolved = /* @__PURE__ */ new WeakMap(), retryAfter = /* @__PURE__ */ new Map();
  let control, fallbackCatalog;
  function quote(name) {
    return '"' + name.replace(/[\x00-\x1f\x7f]/g, "").replace(/["\\]/g, "\\$&") + '"';
  }
  function family(l) {
    const names = [];
    if (l.fontAsset) names.push("design-" + l.fontAsset.slice(0, 16));
    else if (l.systemFont) names.push(...resolved.get(l)?.names || [l.systemFont]);
    const fallback = D.fonts.includes(l.font) ? l.font : D.fonts[0];
    if (fallback !== "monospace") names.push(fallback);
    return [...new Set(names)].map(quote).concat(fallback === "monospace" ? "monospace" : "sans-serif").join(", ");
  }
  function makeControl(parent) {
    const api = window.ElitesandFontPicker;
    const row = document.createElement("div"), label = document.createElement("label"), select = document.createElement("select");
    row.className = "ad-field ad-font-picker";
    select.id = "ad-prop-font";
    label.htmlFor = select.id;
    row.append(label, select);
    parent.append(row);
    let catalog;
    function adopt(next) {
      catalog = next;
      menu.setFonts([.../* @__PURE__ */ new Set([...D.fonts, ...next.fonts])]);
    }
    const menu = api.attach(select, "choose", async () => adopt(await api.refresh(true)), async () => adopt(await api.get()));
    menu.setFonts(D.fonts);
    api.subscribe(adopt);
    const trigger = row.querySelector(".font-picker-trigger");
    row.addEventListener("keydown", (e) => {
      if (e.key.startsWith("Arrow") || e.key === "Escape") e.stopPropagation();
    });
    select.addEventListener("change", () => {
      const l = control.layer, name = select.value || D.fonts[0];
      l.fontAsset = "";
      l.systemFont = D.fonts.includes(name) ? "" : name;
      l.systemFontId = l.systemFont ? catalog?.assets?.[name]?.id || "" : "";
      l.font = l.systemFont ? D.fonts[0] : name;
      control.changed(true);
    });
    return { row, label, menu, trigger };
  }
  function picker(parent, layer, changed, label, fileLabel) {
    if (!control) control = makeControl(parent);
    else parent.append(control.row);
    control.layer = layer;
    control.changed = changed;
    control.label.textContent = label;
    control.menu.sync(layer.fontAsset ? fileLabel || label : layer.systemFont || layer.font);
    control.trigger.style.fontFamily = layer.fontAsset ? "" : family(layer);
    return control.row;
  }
  async function uploadedFace(id, onStop) {
    let entry = uploaded.get(id);
    if (!entry) {
      const face2 = new FontFace("design-" + id.slice(0, 16), 'url("' + window.parent.AlertDemoMedia(id) + '")');
      entry = { face: face2, ready: face2.load(), users: 0 };
      uploaded.set(id, entry);
    }
    entry.users++;
    onStop(() => {
      if (--entry.users) return;
      uploaded.delete(id);
      document.fonts.delete(entry.face);
    });
    const face = await entry.ready;
    if (entry.users) document.fonts.add(face);
    return face;
  }
  async function localFont(l) {
    return window.AlertDemoFonts.local(l.systemFont);
  }
  async function load(l, values, onStop) {
    const info = l.fontAsset ? { faces: [await uploadedFace(l.fontAsset, onStop)] } : l.systemFont ? await localFont(l) : {};
    resolved.set(l, info);
    if (!info.faces && !l.systemFont) {
      info.faces = [...document.fonts].filter((f) => f.family.replace(/^["']|["']$/g, "") === l.font && f.status !== "error");
    }
    if (info.faces?.length) {
      const normal = info.faces.filter((f) => f.style === "normal");
      const weights = (normal.length ? normal : info.faces).map((f) => {
        const [min, max = min] = f.weight.split(" ").map((v) => v === "bold" ? 700 : Number(v) || 400);
        return Math.min(max, Math.max(min, l.weight));
      });
      const lighter = weights.filter((w) => w <= l.weight);
      info.weight = lighter.length ? Math.max(...lighter) : Math.min(...weights);
      info.fixedBold = info.weight > 400 && weights.every((w) => w === info.weight) && info.faces.every((f) => !f.weight.includes(" "));
    } else {
      info.weight = l.weight >= 700 ? 700 : 400;
    }
    const glyphs = D.expand([l.text, ...l.frames.map((k) => k.caption), l.countUp ? "0123456789" : ""].join(""), values);
    await document.fonts.load(weight(l) + " " + l.size + "px " + family(l), glyphs);
  }
  function weight(l) {
    return resolved.get(l)?.weight || l.weight;
  }
  function embolden(l, size = l.size) {
    if (resolved.get(l)?.fixedBold || !l.fontAsset && !l.systemFont && l.font === "Dela Gothic One") return Math.max(0, l.weight - 400) * size * 7e-5;
    return Math.max(0, l.weight - weight(l)) * size * 12e-5;
  }
  window.AlertFonts = { picker, family, load, weight, embolden };
})();
