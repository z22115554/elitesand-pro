(function() {
  "use strict";
  const D = window.AlertDesign;
  function expand(design, values, cues) {
    const list = design.layers.slice(), scopes = /* @__PURE__ */ new Map(), instances = /* @__PURE__ */ new Map(), containers = /* @__PURE__ */ new Map(), groups = /* @__PURE__ */ new Map();
    let id = D.maxLayers;
    for (const host of design.layers) {
      if (D.isFrame(host)) groups.set(host.group, host);
      if (host.effect !== "component" || !host.visible) continue;
      const comp = design.components.find((c) => c.id === host.component);
      const scope = { host, comp, cues: D.resolveCues(comp, values), time: -1 };
      const wrapper = { ...D.layer({ type: "effect", effect: "group", enter: "none", exit: "none", x: 960, y: 540 }), group: ++id };
      const hostId = ++id;
      containers.set(host, hostId);
      groups.set(hostId, host);
      wrapper.inside = hostId;
      groups.set(wrapper.group, wrapper);
      const remap = /* @__PURE__ */ new Map([[0, wrapper.group]]);
      for (const l of comp.layers) if (D.isFrame(l)) remap.set(l.group, ++id);
      scope.wrapper = wrapper;
      instances.set(host, scope);
      list.push(wrapper);
      scopes.set(wrapper, scope);
      for (const src of comp.layers) {
        const child = { ...src, inside: remap.get(src.inside || 0) };
        if (D.isFrame(src)) {
          child.group = remap.get(src.group);
          groups.set(child.group, child);
        }
        scopes.set(child, scope);
        list.push(child);
      }
    }
    function time(l, t) {
      const scope = scopes.get(l);
      if (!scope) return t;
      if (scope.time !== t) {
        const { host, comp } = scope, p = sample(host, t);
        const raw = p && p.elapsed * (p.style || host).speed + host.offset;
        scope.time = t;
        scope.at = p && (host.loop || raw < comp.duration * host.repeat) ? raw % comp.duration : -1;
      }
      return scope.at;
    }
    function local(l, t) {
      const scope = scopes.get(l);
      if (!scope) return D.poseAt(l, t, design.duration, cues);
      if (t < 0) return null;
      if (l !== scope.wrapper) return D.poseAt(l, t, scope.comp.duration, scope.cues);
      const p = D.wholeAt(scope.comp, t, scope.cues);
      if (p) {
        p.x += 960;
        p.y += 540;
      }
      return p;
    }
    const cache = /* @__PURE__ */ new Map();
    let last = -1;
    function sample(l, t) {
      if (t !== last) {
        cache.clear();
        last = t;
      }
      if (!cache.has(l)) cache.set(l, local(l, time(l, t)));
      return cache.get(l);
    }
    function reset() {
      cache.clear();
      for (const l of containers.keys()) {
        const scope = instances.get(l);
        scope.time = -1;
      }
    }
    return { list, groups, containers, time, local, sample, scopes, reset };
  }
  function soundtrack({ design, message, defaultSound, media, fail, onStop, still }) {
    const tracks = [];
    if (!still && !message.muted && message.volume > 0) for (const s of [design.sound, ...design.audio || []]) {
      if (!s.enabled || !s.volume && !s.envelope?.length) continue;
      const el = new Audio();
      const [tier, ix] = s.source.split(":");
      const stock = window.VARS?.[tier]?.[ix] && window.__alertStage?.sfxBase(tier, Number(ix));
      el.preload = "auto";
      el.onerror = () => fail(new Error("MEDIA"));
      el.loop = !!s.loop;
      el.src = s.asset ? media(s.asset) : stock ? stock + ".ogg" : defaultSound;
      tracks.push({ s, el });
      onStop(() => {
        el.onerror = null;
        el.pause();
        el.removeAttribute("src");
        el.load();
      });
    }
    return (t, original) => {
      for (const track of tracks) {
        const { s, el } = track;
        if (t < s.delay || track.done) continue;
        if (s.end > s.delay && t >= s.end || el.ended) {
          el.pause();
          track.done = true;
          continue;
        }
        if (!track.started) {
          track.started = true;
          if (!s.asset && !s.source) el.playbackRate = Math.max(0.25, Math.min(4, original / design.duration));
          if (s.offset) el.currentTime = s.offset;
          el.play().catch(fail);
        }
        const left = !el.loop && Number.isFinite(el.duration) ? (el.duration - el.currentTime) / el.playbackRate : Infinity;
        const gain = window.AlertMotion.gainAt(s, t, Math.min(left, design.duration - t), D.ease);
        el.volume = Math.min(1, Math.max(0, message.volume * gain));
      }
    };
  }
  function batches(design) {
    const map = /* @__PURE__ */ new Map();
    if (design.layers.length < 24 || design.code.enabled && design.code.draw) return map;
    const ok = (l) => l.visible && l.effect === "shape" && !l.inside && l.w <= 256 && l.h <= 256 && !l.tracks && !l.stack?.length && !l.grade && !l.link?.track && (!l.blend || l.blend === "normal") && !l.hue && l.brightness === 100 && l.saturation === 100 && l.colorFx === "none" && ![l.enter, l.exit].some((k) => k === "glitch" || k === "smear") && l.frames.every((k) => !k.shift && k.colorFx === "none");
    let run = [], count = 0;
    function end() {
      if (run.length >= 24 && count < 4) {
        map.set(run[0], run);
        for (let i = 1; i < run.length; i++) map.set(run[i], null);
        count++;
      }
      run = [];
    }
    for (const l of design.layers) {
      if (!ok(l)) {
        end();
        continue;
      }
      if (run.length && run[0].behind !== l.behind) end();
      run.push(l);
    }
    end();
    return map;
  }
  function sprites(items, world, sample) {
    const atlas = document.createElement("canvas");
    const sheet = document.createElement("canvas");
    let x = 0, y = 0, row = 0;
    const cells = items.map((l) => {
      const w = Math.ceil(l.w), h = Math.ceil(l.h);
      if (x + w + 2 > 2048) {
        x = 0;
        y += row;
        row = 0;
      }
      const cell = { l, x: x + 1, y: y + 1, w, h };
      row = Math.max(row, h + 2);
      x += w + 2;
      return cell;
    });
    if (y + row > 2048) return null;
    atlas.width = 2048;
    atlas.height = y + row;
    const a = atlas.getContext("2d");
    for (const cell of cells) {
      const { l, x: x2, y: y2 } = cell;
      a.setTransform(1, 0, 0, 1, x2, y2);
      window.AlertGraphics.paint(a, l);
    }
    Object.assign(sheet.style, { position: "absolute", inset: "0", width: "100%", height: "100%", visibility: "visible" });
    if (items[0].behind) sheet.style.zIndex = "-1";
    world.appendChild(sheet);
    const ctx = sheet.getContext("2d");
    return (time, resolution) => {
      const w = Math.ceil(1920 * resolution), h = Math.ceil(1080 * resolution);
      if (sheet.width !== w || sheet.height !== h) {
        sheet.width = w;
        sheet.height = h;
      } else {
        ctx.resetTransform();
        ctx.clearRect(0, 0, w, h);
      }
      for (const cell of cells) {
        const { l, x: x2, y: y2 } = cell, p = sample(l, time);
        if (!p || p.alpha <= 0 || p.scale <= 0) continue;
        const angle = p.angle * Math.PI / 180, c = Math.cos(angle) * p.scale, s = Math.sin(angle) * p.scale;
        const sx = l.flipX ? -1 : 1, sy = l.flipY ? -1 : 1;
        ctx.setTransform(c * sx * w / 1920, s * sx * h / 1080, -s * sy * w / 1920, c * sy * h / 1080, p.x * w / 1920, p.y * h / 1080);
        ctx.globalAlpha = Math.min(p.alpha, 1);
        ctx.drawImage(atlas, x2, y2, cell.w, cell.h, -l.w / 2, -l.h / 2, l.w, l.h);
      }
    };
  }
  window.AlertComposition = { expand, soundtrack, batches, sprites };
})();
