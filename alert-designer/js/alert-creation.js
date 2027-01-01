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
