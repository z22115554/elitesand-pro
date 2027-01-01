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
