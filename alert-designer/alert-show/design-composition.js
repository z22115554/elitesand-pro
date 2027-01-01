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
          const start = (s.offset || 0) + Math.max(0, (message.previewStart || 0) - s.delay) * el.playbackRate;
          if (start) {
            if (Number.isFinite(el.duration) && el.duration > 0) {
              if (!el.loop && start >= el.duration) {
                track.done = true;
                continue;
              }
              el.currentTime = start % el.duration;
            } else el.currentTime = start;
          }
          el.play().catch(fail);
        }
        const left = !el.loop && Number.isFinite(el.duration) ? (el.duration - el.currentTime) / el.playbackRate : Infinity;
        const gain = window.AlertMotion.gainAt(s, t, Math.min(left, design.duration - t), D.ease);
        el.volume = Math.min(1, Math.max(0, message.volume * gain));
      }
    };
  }
  function batches(design, flat) {
    const map = /* @__PURE__ */ new Map();
    if (design.lens?.blur || design.layers.length < 24 || design.code.enabled && design.code.draw) return map;
    const ok = (l) => l.visible && !l.surface && !l.distance && !l.drivers && !l.mask && l.effect === "shape" && !l.inside && l.w <= 256 && l.h <= 256 && !l.tracks && !l.stack?.length && !l.grade && !l.link?.track && (!l.blend || l.blend === "normal") && !l.hue && l.brightness === 100 && l.saturation === 100 && l.colorFx === "none" && ![l.enter, l.exit].some((k) => k === "glitch" || k === "smear") && l.frames.every((k) => !k.shift && k.colorFx === "none");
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
      if (flat?.has(l) || !ok(l)) {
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
  function flatRuns(design, staticImage = () => false) {
    const map = /* @__PURE__ */ new Map();
    if (design.layers.length < 16 || design.lens?.blur || design.code.enabled && design.code.draw || design.layers.some((l) => l.visible && l.brush?.kind === "transition")) return map;
    const eligible = (l) => {
      if (!l.visible || l.inside || l.brush?.translations || l.group || l.distance || l.surface || l.drivers || l.mask || l.warp || l.grade || l.link?.track || l.blend && l.blend !== "normal" || l.hue || l.saturation !== 100 || l.brightness !== 100 || l.glow || l.colorFx !== "none" || [l.enter, l.exit].some((k) => k === "glitch" || k === "smear") || l.frames.some((k) => k.shift || k.colorFx !== "none") || l.tracks && Object.keys(l.tracks).some((k) => !["x", "y", "angle", "opacity", "groupScale"].includes(k))) return false;
      if (l.stack?.length) {
        const [fx] = l.stack, p = l.brush?.params;
        return l.brush?.kind === "illustration" && l.stack.length === 1 && fx.kind === "glow" && fx.enabled && !fx.cycle && !fx.dx && !fx.dy && !fx.delay && !fx.end && fx.opacity > 0 && fx.amount > 0 && fx.amount <= 36 && p.areaWidth <= 256 && p.areaHeight <= 256 && p.lineWidth <= 24 && !p.jitter && !p.flicker && !p.relative && !l.tracks && (l.groupScale ?? 100) === 100 && !l.frames.some((k) => k.zoom !== 100) && l.opacity === 100 && l.frames.every((f) => f.alpha === 100) && l.enter === "none" && l.exit === "none";
      }
      if (l.type === "image") return !!l.asset && staticImage(l.asset);
      return l.type === "text" || l.brush?.kind === "illustration" || l.effect === "shape" && l.w <= 256 && l.h <= 256 || l.effect === "particles" && l.particles.kind !== "image" && l.particles.blend === "normal" && l.opacity === 100 && !l.tracks && l.frames.every((f) => f.alpha === 100) && l.enter === "none" && l.exit === "none";
    };
    let run = [], count = 0;
    function end() {
      if (run.length >= 16 && count < 4 && (run.some((l) => l.type === "text" || l.type === "image" || l.stack?.length || l.effect === "particles") || run.some((l) => l.effect !== run[0].effect))) {
        map.set(run[0], run);
        for (let i = 1; i < run.length; i++) map.set(run[i], null);
        count++;
      }
      run = [];
    }
    for (const l of design.layers) {
      if (!eligible(l)) {
        end();
        continue;
      }
      if (run.length && run[0].behind !== l.behind) end();
      run.push(l);
    }
    end();
    return map;
  }
  function stamp(l, limit) {
    const sheet = document.createElement("canvas"), ctx = sheet.getContext("2d");
    if (l.effect === "shape") {
      sheet.width = Math.ceil(l.w);
      sheet.height = Math.ceil(l.h);
      window.AlertGraphics.paint(ctx, l);
    } else {
      const p = l.brush.params, fx = l.stack[0];
      const gutter = Math.ceil(2 * fx.amount + p.lineWidth + 3);
      const w = Math.ceil(p.areaWidth * 1.5) + 2 * gutter, h = Math.ceil(p.areaHeight * 1.5) + 2 * gutter;
      const scale = Math.min(1, Math.sqrt(limit / (w * h)));
      sheet.width = Math.ceil(w * scale);
      sheet.height = Math.ceil(h * scale);
      const raw = document.createElement("canvas");
      raw.width = sheet.width;
      raw.height = sheet.height;
      const brush = raw.getContext("2d");
      brush.scale(raw.width / w, raw.height / h);
      window.AlertBrushInk.draw(brush, "illustration", p, { x: w / 2, y: h / 2, layer: l });
      const alpha = Math.round(fx.opacity * 2.55).toString(16).padStart(2, "0");
      ctx.filter = "drop-shadow(0px 0px " + fx.amount * scale / 2 + "px " + fx.color + alpha + ")";
      ctx.drawImage(raw, 0, 0);
      return { sheet, w, h };
    }
    return { sheet, w: l.w, h: l.h };
  }
  function drawImage(ctx, l, image) {
    if (!image) return;
    const { w, h, fitRule: fit } = l;
    const mode = fit?.mode || (l.lock ? "contain" : "fill");
    if (mode === "fill") return ctx.drawImage(image, -w / 2, -h / 2, w, h);
    const x = (fit?.x ?? 50) / 100, y = (fit?.y ?? 50) / 100;
    const iw = image.naturalWidth, ih = image.naturalHeight;
    if (mode === "cover") {
      const scale = Math.max(w / iw, h / ih), sw = w / scale, sh = h / scale;
      ctx.drawImage(image, (iw - sw) * x, (ih - sh) * y, sw, sh, -w / 2, -h / 2, w, h);
    } else {
      const scale = Math.min(w / iw, h / ih), dw = iw * scale, dh = ih * scale;
      ctx.drawImage(image, (w - dw) * x - w / 2, (h - dh) * y - h / 2, dw, dh);
    }
  }
  function composite(items, world, comp, values, ink, still, extents, total, images) {
    const probe = values.__preflight;
    const sheet = document.createElement("canvas"), ctx = sheet.getContext("2d");
    sheet.width = 1920;
    sheet.height = 1080;
    Object.assign(sheet.style, { position: "absolute", inset: "0", width: "100%", height: "100%", visibility: "visible" });
    if (items[0].behind) sheet.style.zIndex = "-1";
    world.appendChild(sheet);
    const cells = items.map((l) => ({ l }));
    const cached = /* @__PURE__ */ new Map();
    function tile(l) {
      const id = l.effect === "shape" ? l : JSON.stringify([l.brush.params, l.stack]);
      if (!cached.has(id)) cached.set(id, stamp(l, pixelLimit));
      return cached.get(id);
    }
    const pixelLimit = Math.floor(24e6 / total);
    const streams = /* @__PURE__ */ new Map();
    for (const cell of cells) {
      const l = cell.l;
      if (l.effect !== "particles" || l.w * l.h > 512 * 512 || l.w % 1 || l.h % 1) continue;
      const key = JSON.stringify([
        l.w,
        l.h,
        l.delay,
        l.count,
        l.multi,
        l.color,
        l.color2,
        l.intensity,
        l.rate,
        l.particles,
        l.field
      ]);
      if (!streams.has(key)) streams.set(key, []);
      streams.get(key).push(cell);
    }
    for (const group of streams.values()) {
      const { l } = group[0];
      if (group.length < 3 || l.w * l.h > pixelLimit * group.length) continue;
      const source = document.createElement("canvas");
      source.width = l.w;
      source.height = l.h;
      const stream = { source, ctx: source.getContext("2d"), w: l.w, h: l.h };
      for (const cell of group) cell.stream = stream;
    }
    let generation;
    function prepare() {
      generation = values.generation;
      let atlas, x = 0, y = 0, row = 0;
      for (const cell of cells) {
        const l = cell.l;
        if (l.type === "text") {
          const art = window.AlertPieces.sprite(l, values, l.text, pixelLimit);
          if (still) extents.set(l, art.extent);
          cell.label = null;
          cell.art = art;
          if (still || l.countUp || l.letters || l.frames.some((f) => f.caption || f.face)) continue;
          const label = art.snapshot();
          const { width: w, height: h } = label.source;
          if (w > 2044 || h > 1020) continue;
          if (x + w + 4 > 2048) {
            x = 0;
            y += row;
            row = 0;
          }
          if (!atlas || y + h + 4 > 1024) {
            atlas = document.createElement("canvas");
            atlas.width = 2048;
            atlas.height = 1024;
            x = y = row = 0;
          }
          atlas.getContext("2d").drawImage(label.source, x + 2, y + 2);
          cell.label = { ...label, source: atlas, x: x + 2, y: y + 2, sw: w, sh: h };
          cell.art = null;
          x += w + 4;
          row = Math.max(row, h + 4);
        } else if (l.effect === "shape" || l.stack?.length) cell.tile = tile(l);
      }
    }
    let fallback = false;
    function render(t, resolution, step, overdraw) {
      if (overdraw) fallback = true;
      if (generation !== values.generation) prepare();
      const scale = still ? 1 : resolution;
      const width = Math.ceil(1920 * scale), height = Math.ceil(1080 * scale);
      if (sheet.width !== width || sheet.height !== height) {
        sheet.width = width;
        sheet.height = height;
      }
      ctx.resetTransform();
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      for (const cell of cells) {
        const { l, art, label } = cell, p = comp.sample(l, t);
        if (!p || p.alpha <= 0 || p.scale <= 0) continue;
        if (l.effect === "paint" && !cell.tile) {
          ctx.setTransform(scale, 0, 0, scale, 0, 0);
          ctx.globalAlpha = 1;
          ink.paintOne(ctx, l, t);
          continue;
        }
        const start = probe && performance.now();
        const angle = p.angle * Math.PI / 180, a = Math.cos(angle) * p.scale * scale, b = Math.sin(angle) * p.scale * scale;
        const sx = l.flipX ? -1 : 1, sy = l.flipY ? -1 : 1;
        ctx.setTransform(a * sx, b * sx, -b * sy, a * sy, p.x * scale, p.y * scale);
        ctx.globalAlpha = Math.min(1, p.alpha);
        if (l.type === "image") drawImage(ctx, l, images.get(l.asset));
        else if (art) art(ctx, 0, 0, l.w, l.h, p);
        else if (label) {
          ctx.drawImage(label.source, label.x, label.y, label.sw, label.sh, label.left, label.top, label.w, label.h);
        } else if (cell.stream && cell.stream.w === l.w && cell.stream.h === l.h && !fallback) {
          const s = cell.stream;
          if (s.time !== p.elapsed || s.scale !== scale) {
            if (s.scale !== scale) {
              s.scale = scale;
              s.source.width = Math.ceil(l.w * scale);
              s.source.height = Math.ceil(l.h * scale);
              s.ctx.setTransform(s.source.width / l.w, 0, 0, s.source.height / l.h, 0, 0);
            }
            s.time = p.elapsed;
            s.ctx.clearRect(0, 0, l.w, l.h);
            window.AlertEffects.paint(s.ctx, l, values, p.elapsed, p);
          }
          ctx.drawImage(s.source, -l.w / 2, -l.h / 2, l.w, l.h);
        } else if (cell.tile) {
          const glow = l.effect === "paint";
          const w = glow ? cell.tile.w : l.w, h = glow ? cell.tile.h : l.h;
          ctx.drawImage(cell.tile.sheet, -w / 2, -h / 2, w, h);
          if (still && glow) ink.bounds(l, p);
        } else {
          ctx.save();
          ctx.translate(-l.w / 2, -l.h / 2);
          ctx.beginPath();
          ctx.rect(0, 0, l.w, l.h);
          ctx.clip();
          window.AlertEffects.paint(ctx, l, values, p.elapsed, p, null, step);
          ctx.restore();
        }
        probe?.cost(l, performance.now() - start);
      }
    }
    return {
      l: items[0],
      el: sheet,
      batch: render,
      prepare,
      emitters: cells.filter((c) => c.l.effect === "particles").map((c) => c.l)
    };
  }
  window.AlertComposition = { expand, soundtrack, batches, sprites, flatRuns, composite };
})();
