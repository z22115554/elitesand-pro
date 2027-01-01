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
