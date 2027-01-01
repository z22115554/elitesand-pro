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
