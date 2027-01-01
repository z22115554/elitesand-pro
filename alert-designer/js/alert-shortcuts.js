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
