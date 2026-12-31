(function() {
  "use strict";
  const kits = window.AlertMotifData;
  const key = (k) => "alertDesign.brush.core." + k;
  const tr = (k) => I18n.t(key(k));
  const label = (slot) => {
    const name = slot.split(".").pop();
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
  function open({ dialog, text, button, design }, apply) {
    const modal = text(dialog, "dialog", "", "ad-confirm ad-collection ad-motifs");
    const head = text(modal, "div", "", "ad-row");
    text(head, "h3", tr("motifs"));
    button(head, "common.close", () => modal.close());
    const menu = text(modal, "select", "", "input");
    menu.id = "ad-motif-kit";
    const current = kits.find((k) => k.sound === design.tier + ":" + design.variant) || kits[0];
    patterns(menu, current.id);
    const list = text(modal, "div", "", "ad-motif-grid");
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
    function refresh() {
      const n = selected().length;
      add.disabled = !n;
      add.textContent = I18n.t("alertDesign.add") + " · " + n;
      all.textContent = tr(n === list.children.length ? "selectNone" : "selectAll");
    }
    function show() {
      list.replaceChildren();
      for (const slot of kits.find((k) => k.id === menu.value).slots) {
        const row = text(list, "label", "", "ad-motif-option");
        const box = text(row, "input");
        box.type = "checkbox";
        box.value = slot;
        box.onchange = refresh;
        text(row, "span", label(slot));
      }
      refresh();
    }
    menu.onchange = show;
    show();
    modal.onclose = () => modal.remove();
    modal.addEventListener("cancel", (e) => e.stopPropagation());
    modal.showModal();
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
    for (const id of kits.find((k) => k.id === p.pattern).slots) slot.add(new Option(label(id), id));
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
