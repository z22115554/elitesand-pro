(function() {
  "use strict";
  const D = window.AlertDesign;
  const media = (key) => window.parent.AlertDemoMedia(key);
  const staticImages = /* @__PURE__ */ new Map();
  function singleFrame(header) {
    const view = new DataView(header);
    if (view.byteLength < 26) return false;
    if (view.getUint32(0) === 1380533830 && view.getUint32(8) === 1464156752) {
      return view.getUint32(12) !== 1448097880 || !(view.getUint8(20) & 2);
    }
    if (view.getUint32(0) !== 2303741511) return false;
    for (let i = 8; i + 8 <= view.byteLength; i += view.getUint32(i) + 12) {
      const type = view.getUint32(i + 4);
      if (type === 1633899596) return false;
      if (type === 1229209940) return true;
    }
    return false;
  }
  const clamp = (n) => Math.min(1, Math.max(0, n));
  function node(tag, parent, css) {
    const el = document.createElement(tag);
    if (css) Object.assign(el.style, css);
    if (parent) parent.appendChild(el);
    return el;
  }
  const F = window.AlertFonts;
  const textLayers = /* @__PURE__ */ new WeakMap();
  function textLayer(box, l, values) {
    const plate = l.surface && box.querySelector(".ad-plate-sheet");
    const art = window.AlertPieces.sprite(l, values);
    textLayers.set(box, art.attach(box));
    if (plate) box.prepend(plate);
  }
  const positionAt = D.poseAt;
  const filters = window.AlertPieces.filters;
  function colorFilter(l, pos) {
    const base = filters(l, pos);
    if (!pos.tear) return base;
    if (pos.smear) return base + " url(#ad-smear)";
    return base + " url(#ad-split)" + (pos.skew > 0 ? " hue-rotate(-12deg)" : "");
  }
  function smear(t) {
    let filter = document.getElementById("ad-smear");
    if (!filter) {
      const source = document.getElementById("ad-split");
      filter = source.cloneNode(true);
      filter.id = "ad-smear";
      const merge = filter.querySelector("feMerge");
      for (const tag of filter.querySelectorAll("feOffset[data-y],feMergeNode:not(:first-child)")) tag.remove();
      for (let i2 = 0; i2 < 23; i2++) {
        const slice = document.createElementNS(filter.namespaceURI, "feOffset");
        slice.setAttribute("in", "rgb");
        slice.setAttribute("height", String(7e-3 + i2 * 29 % 19 * 18e-4));
        slice.setAttribute("result", "line" + i2);
        filter.insertBefore(slice, merge);
        const combine = document.createElementNS(filter.namespaceURI, "feMergeNode");
        combine.setAttribute("in", "line" + i2);
        merge.append(combine);
      }
      source.after(filter);
    }
    const beat = Math.floor(t * 50);
    let i = 0;
    for (const band of filter.querySelectorAll("feOffset[result]")) {
      band.setAttribute("y", String((i + 0.4 + 0.4 * Math.sin(beat * 7 + i * 17)) / 23));
      band.setAttribute("dx", String(0.17 * Math.sin(beat * 17 + i * 3.1)));
      i++;
    }
  }
  function mediaStyle(l) {
    const fit = l.fitRule;
    return {
      width: "100%",
      height: "100%",
      objectFit: fit?.mode || (l.lock ? "contain" : "fill"),
      ...fit ? { objectPosition: fit.x + "% " + fit.y + "%" } : {}
    };
  }
  function pose(el, l, t, duration, cues, pos = positionAt(l, t, duration, cues)) {
    el.style.visibility = pos ? "visible" : "hidden";
    if (!pos) return false;
    l = pos.style || l;
    const { x, y, scale, alpha } = pos;
    el.style.transform = "translate(" + (x - l.w / 2) + "px," + (y - l.h / 2) + "px) rotate(" + pos.angle + "deg) scale(" + (l.flipX ? -scale : scale) + "," + (l.flipY ? -scale : scale) + ")";
    el.style.opacity = String(alpha);
    if (pos.smear) smear(t);
    if (pos.skew) el.style.transform += " skewX(" + pos.skew + "deg)";
    el.style.filter = colorFilter(l, pos);
    if (l.type === "text") textLayers.get(el)?.draw(pos);
    return pos;
  }
  function create(message, canvas, defaultSound, mount) {
    const design = D.normalize(message.design);
    const values = {};
    const copy = design.eventCopy;
    const eventCopy = copy ? {} : null;
    const metric = D.metric[design.visualEvent] || D.metric[design.event];
    function project(input) {
      const raw = D.values({ ...input, design: null, eventType: design.event });
      if ((!raw.name || input.anonymous) && (!message.persistent || D.Events.inputs.includes(design.event))) {
        raw.name = design.event === "donation" ? { "zh-TW": "匿名", en: "Anonymous", ja: "匿名", ko: "익명", "zh-CN": "匿名", es: "Anónimo" }[message.lang] || "Anonymous" : { "zh-TW": "觀眾", en: "Viewer", ja: "視聴者", ko: "시청자", "zh-CN": "观众", es: "Espectador" }[message.lang] || "Viewer";
      }
      Object.assign(values, D.mapped(design, raw));
      if (copy) for (const [key, template] of Object.entries({
        title: copy.title,
        sub1: copy.byline,
        sub2: copy.detail,
        ticker: copy.ticker,
        medalText: copy.badge,
        unit: copy.unit ?? copy.title
      })) eventCopy[key] = D.expand(template, values);
    }
    project(message);
    Object.defineProperty(values, "generation", { value: 0, writable: true });
    const cues = D.resolveCues(design, values);
    const still = typeof message.frameAt === "number";
    const probe = still && message.muted && typeof message.preflight?.attach === "function" ? message.preflight : null;
    if (probe) Object.defineProperty(values, "__preflight", { value: probe });
    const surfaces = /* @__PURE__ */ new Map();
    const pieces = window.AlertPieces.create(design, values, (l, t, duration) => positionAt(l, t, duration, cues), still, surfaces);
    const world = node("div", mount || document.body, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: "1920px",
      height: "1080px",
      overflow: "hidden",
      visibility: "hidden",
      pointerEvents: "none"
    });
    if (mount) world.dataset.liveBoard = message.id;
    else world.id = "design-stage";
    const light = node("div", world, { position: "absolute", inset: "-50%", zIndex: 1, opacity: 0, visibility: "hidden" });
    let wholeScale = 1, wholeAngle = 0, wholeSkew = 0;
    const resize = () => {
      world.style.transform = "translate(-50%, -50%) rotate(" + wholeAngle + "deg) scale(" + Math.min(innerWidth / 1920, innerHeight / 1080) * wholeScale + ") skewX(" + wholeSkew + "deg)";
    };
    window.addEventListener("resize", resize);
    resize();
    const cleanup = [], layers = [], animations = [], masks = /* @__PURE__ */ new Map();
    const comp = window.AlertComposition.expand(design, values, cues);
    let flat = window.AlertComposition.flatRuns(design, (key) => !key.endsWith(".gif") && staticImages.get(key) !== false);
    const flatExtents = /* @__PURE__ */ new Map();
    const needsGlow = (l) => l.glow || l.tracks?.glow?.length;
    function pixelArea() {
      const scene = comp.list.filter((l) => !flat.has(l) && l.effect !== "paint" && l.effect !== "component" && !(D.isFrame(l) && l.shape === "none") && l.type === "effect" && l.visible && (l.effect !== "art" || needsGlow(l)));
      return scene.reduce((sum, l) => sum + l.w * l.h * (D.isFrame(l) ? 2 : 1), 0) + comp.list.reduce((sum, l) => sum + (l.visible && l.warp ? l.w * l.h * (needsGlow(l) ? 4 : 2) : 0), 0);
    }
    const sheetCount = comp.list.filter((l) => l.visible && l.surface && l.effect !== "paint").length;
    const sheetBudget = 38e6 / Math.max(1, sheetCount);
    const emitters = [];
    let ticks = 0, meterStart = 0, workMs = 0, last = 0, stalls = 0, fast = 0, step = 1, overdraw = false;
    let initial = 1, resolution = 1;
    function surface(box) {
      const sheet = node("canvas", box, { position: "absolute", inset: "0", width: "100%", height: "100%" });
      sheet.width = sheet.height = 1;
      return sheet;
    }
    function plate(layer, pos) {
      const sheet = layer.plate, l = pos?.style || layer.l, s = l.surface;
      if (!pos) {
        if (sheet.width !== 1 || sheet.height !== 1) sheet.width = sheet.height = 1;
        return;
      }
      if (!s) return;
      const box = { x: l.w / 2, y: l.h / 2, w: l.w, h: l.h };
      const b = window.AlertSurface.bounds(s, box);
      const margin = s.strokeWidth + 2, w = Math.ceil(b.w + 2 * margin), h = Math.ceil(b.h + 2 * margin);
      const scale = Math.min(resolution, 3840 / w, 2160 / h, Math.sqrt(sheetBudget / (w * h)));
      const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
      const dirty = sheet.width !== width || sheet.height !== height;
      if (!dirty && !pos.style && !s.asset) return;
      if (dirty) {
        sheet.width = width;
        sheet.height = height;
      }
      const x = b.x - w / 2, y = b.y - h / 2;
      Object.assign(sheet.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto", width: w + "px", height: h + "px" });
      const ctx = sheet.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(width / w, 0, 0, height / h, -x * width / w, -y * height / h);
      window.AlertSurface.draw(ctx, s, box, surfaces.get(layer.l));
    }
    function paint(layer, pos) {
      const { sheet, rim, clip, image } = layer;
      const l = pos?.style || layer.l;
      if (!pos) {
        if (sheet.width > 1) sheet.width = sheet.height = 1;
        if (rim && rim.width > 1) rim.width = rim.height = 1;
        return;
      }
      const w = Math.ceil(l.w * resolution), h = Math.ceil(l.h * resolution);
      const dirty = sheet.width !== w || sheet.height !== h;
      if (l.effect === "art") {
        if (l.glowCycle) sheet.style.filter = "hue-rotate(" + Math.round(pos.cycle * 360) + "deg)";
        const stampKey = l.glow + " " + l.glowColor;
        if (!dirty && layer.stampKey === stampKey || !image) return;
        layer.stampKey = stampKey;
        sheet.width = w;
        sheet.height = h;
        window.AlertGraphics.sticker(sheet, l, image);
        return;
      }
      const graphics = D.isFrame(l) || ["shape", "ticker", "badge"].includes(l.effect);
      if (!dirty && !pos.style && (clip || l.effect === "shape")) return;
      function start(target) {
        if (dirty) {
          target.width = w;
          target.height = h;
        }
        const ctx2 = target.getContext("2d");
        ctx2.setTransform(w / l.w, 0, 0, h / l.h, 0, 0);
        ctx2.clearRect(0, 0, l.w, l.h);
        return ctx2;
      }
      if (clip) {
        clip.style.overflow = l.shape === "none" ? "visible" : "hidden";
        clip.style.clipPath = window.AlertGraphics.clip(l);
        window.AlertGraphics.rim(start(rim), l);
      }
      const ctx = start(sheet);
      ctx.save();
      try {
        const painter = graphics ? window.AlertGraphics : window.AlertEffects;
        painter.paint(ctx, l, values, pos.elapsed, pos, image, step);
      } finally {
        ctx.restore();
      }
    }
    let ink, closed = false, draw = window.draw, soundtrack, drawing, textCode, portrait = null, nativeDuration;
    const onStop = (fn) => cleanup.push(fn);
    const fail = (error) => {
      if (!closed && window.parent !== window) window.parent.postMessage({
        source: "alert-show-stage",
        type: "design-warning",
        id: message.id,
        error: error.name === "NotAllowedError" ? "AUTOPLAY" : error.message || "MEDIA"
      }, location.origin);
    };
    function mediaReady(el, src) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => done(false), 1800);
        function done(ok) {
          clearTimeout(timer);
          el.onload = el.onerror = el.onloadeddata = null;
          if (ok) resolve(el);
          else reject(new Error("MEDIA"));
        }
        onStop(() => done(false));
        el.onload = el.onloadeddata = () => done(true);
        el.onerror = () => done(false);
        el.src = window.AlertDemoArt?.[src] || src;
      });
    }
    async function drawingImage(asset, motion, img = new Image()) {
      const src = media(asset);
      const type = asset.endsWith(".gif") ? "image/gif" : asset.endsWith(".webp") ? "image/webp" : "";
      if (!type || still || !window.ImageDecoder) return mediaReady(img, src);
      const controller = new AbortController();
      onStop(() => controller.abort());
      const timer = setTimeout(() => controller.abort(), 1800);
      try {
        const response = await fetch(src, { signal: controller.signal });
        if (!response.ok) throw new Error("MEDIA");
        const data = await response.arrayBuffer();
        if (closed) return;
        if (type === "image/gif" || new Uint8Array(data)[15] === 88 && new Uint8Array(data)[20] & 2) {
          const animation = await window.AlertPieces.animation(data, type, motion, onStop, fail).catch(fail);
          if (closed) return;
          if (animation) {
            animations.push(animation);
            return animation.canvas;
          }
        }
        const url = URL.createObjectURL(new Blob([data], { type }));
        onStop(() => URL.revokeObjectURL(url));
        return mediaReady(img, url);
      } finally {
        clearTimeout(timer);
      }
    }
    async function prepareImages(images, jobs) {
      const sources = /* @__PURE__ */ new Map();
      const assets = () => new Set([...flat.keys()].filter((l) => l.type === "image").map((l) => l.asset));
      const inspect = [...assets()].filter((key) => !key.endsWith(".jpg") && !staticImages.has(key));
      if (inspect.length) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1800);
        onStop(() => controller.abort());
        await Promise.all(inspect.map(async (key) => {
          try {
            const response = await fetch(media(key), { signal: controller.signal });
            if (!response.ok) return;
            const blob = await response.blob();
            const single = singleFrame(await blob.slice(0, 65536).arrayBuffer());
            if (closed) return;
            if (staticImages.size >= 1024) staticImages.delete(staticImages.keys().next().value);
            staticImages.set(key, single);
            if (single) sources.set(key, blob);
          } catch {
          }
        }));
        clearTimeout(timeout);
        if (closed) return;
        flat = window.AlertComposition.flatRuns(design, (key) => key.endsWith(".jpg") || staticImages.get(key) === true);
      }
      initial = resolution = Math.min(1, Math.max(0.5, innerWidth / 1920), Math.sqrt(38e6 / Math.max(1, pixelArea())));
      for (const key of assets()) {
        const url = sources.has(key) ? URL.createObjectURL(sources.get(key)) : null;
        jobs.push(mediaReady(new Image(), url || media(key)).then((img) => images.set(key, img)).finally(() => {
          if (url) URL.revokeObjectURL(url);
        }));
      }
    }
    async function prepare() {
      const jobs = [], images = /* @__PURE__ */ new Map();
      await prepareImages(images, jobs);
      if (closed) return;
      function loadText(l) {
        const ready = F.load(l, values, onStop);
        jobs.push(Promise.race([ready, new Promise((resolve) => setTimeout(resolve, l.fontAsset || l.systemFont ? 1500 : 400))]));
      }
      const { code } = design;
      let mascot;
      if (design.base.visible) {
        if (design.portrait) jobs.push(drawingImage(design.portrait, design.variant === 0 && ["sub", "g1"].includes(design.tier) ? design.faceBox : design.base).then((img) => {
          portrait = img;
        }));
        if (design.mascot) jobs.push(drawingImage(design.mascot, design.base).then((img) => {
          mascot = img;
        }));
      }
      soundtrack = window.AlertComposition.soundtrack({ design, message, defaultSound, media, fail, onStop, still });
      const native = [...Object.values(design.pieces), design.titleBox, design.lineBox];
      const batches = window.AlertComposition.batches(design, flat);
      probe?.attach({ design, values, comp, cues, flat, batches, info, draw: (t) => frame(t, nativeDuration) });
      const boardScale = mount ? () => Math.min(1, Math.max(0.25, Math.ceil(
        Math.min(innerWidth / 1920, innerHeight / 1080) * (window.devicePixelRatio || 1) * (Number(mount.dataset.scale) || 1) * 8
      ) / 8)) : null;
      ink = window.AlertBrushRenderer.create({ comp, design, values, world, canvas, surfaces, media, mediaReady, jobs, still, onStop, lang: message.lang, boardScale, flat });
      for (const l of [...comp.list, ...native, design.faceBox]) {
        if (l.visible && l.surface?.asset) {
          jobs.push(drawingImage(l.surface.asset, l).then((source) => surfaces.set(l, source)));
        }
      }
      for (const l of [...comp.list, ...native]) {
        if (flat.has(l)) {
          if (l.type === "text") loadText(l);
          const group = flat.get(l);
          if (group) layers.push(window.AlertComposition.composite(group, world, comp, values, ink, still, flatExtents, flat.size, images));
          continue;
        }
        if (l.effect === "paint") {
          if (l.fontAsset || l.brush.params.family && (l.systemFont || l.font === l.brush.params.family)) jobs.push(F.load(l, values, onStop));
          const part = ink.make(l);
          if (part) layers.push(part);
          continue;
        }
        if (batches.has(l)) {
          const group = batches.get(l);
          if (!group) continue;
          const batch = window.AlertComposition.sprites(group, world, comp.sample);
          if (batch) {
            layers.push({ l, batch });
            continue;
          }
          for (const item of group) batches.delete(item);
        }
        if (!l.visible || !l.type) continue;
        let parent = l;
        while (parent.inside && parent.visible) parent = comp.groups.get(parent.inside);
        if (!parent.visible) continue;
        const piece = native.includes(l);
        const box = node("div", world, { position: "absolute", top: 0, left: 0, width: l.w + "px", height: l.h + "px", display: "flex", alignItems: "center", visibility: "hidden" });
        const layer = { el: box, l, piece };
        if (l.blend && l.blend !== "normal") box.style.mixBlendMode = l.blend;
        else if (l.particles?.blend === "add") box.style.mixBlendMode = "plus-lighter";
        if (piece) box.hidden = true;
        else if (l.behind && (!l.inside || comp.scopes.get(l)?.wrapper.group === l.inside)) box.style.zIndex = "-1";
        layers.push(layer);
        if (!piece && l.surface) {
          layer.plate = surface(box);
          layer.plate.className = "ad-plate-sheet";
          layer.plate.style.zIndex = "-1";
          if (l.effect === "shape") continue;
        }
        if (l.type === "effect") {
          const group = D.isFrame(l) || l.effect === "component";
          if ((!group || l.effect !== "component" && l.shape !== "none") && (l.effect !== "art" || needsGlow(l) && l.icon !== "custom")) layer.sheet = surface(box);
          if (group) {
            layer.clip = node("div", box, { position: "absolute", inset: "0", overflow: l.shape === "none" ? "visible" : "hidden" });
            if (layer.sheet) layer.rim = surface(box);
            masks.set(comp.containers.get(l) || l.group, layer);
            if (comp.scopes.get(l)?.wrapper === l) layer.light = node("div", box, { position: "absolute", inset: "0", opacity: 0, pointerEvents: "none" });
          }
          if (l.icon && !(l.icon === "ship" && ["fleet", "wave"].includes(l.effect))) {
            const img = node("img", l.effect === "art" ? box : null, mediaStyle(l));
            if (layer.sheet && l.effect === "art") img.style.position = "relative";
            const src = l.icon === "custom" ? media(l.asset) : "assets/" + l.icon + ".webp";
            jobs.push(mediaReady(img, src).then((result) => {
              layer.image = result;
            }));
          }
        } else if (l.type === "text") {
          loadText(l);
        } else {
          const visual = node(l.type === "video" ? "video" : "img", box, mediaStyle(l));
          if (l.type === "video") {
            layer.video = visual;
            visual.muted = true;
            visual.playsInline = true;
            visual.loop = l.loop;
            visual.playbackRate = l.speed;
            onStop(() => {
              visual.pause();
              visual.removeAttribute("src");
              visual.load();
            });
          }
          const ready = piece && l.type === "image" ? drawingImage(l.asset, l, visual) : mediaReady(visual, media(l.asset));
          jobs.push(ready.then((source) => {
            if (piece && !closed) pieces.set(l, source);
          }).catch((e) => {
            visual.remove();
            throw e;
          }));
        }
      }
      for (const layer of layers) if (layer.l.inside && !layer.piece) {
        layer.parent = masks.get(layer.l.inside);
        if (layer.parent) layer.parent.clip.appendChild(layer.el);
      }
      if (code.enabled) {
        jobs.push(window.AlertDrawing.createText({ world, code, values, onStop, fail }).then((result) => {
          textCode = result;
        }));
      }
      await Promise.all(jobs.map((job) => job.catch(fail)));
      if (closed) return;
      if ((portrait || mascot) && !(["sub", "g1"].includes(design.tier) && design.variant === 0)) {
        draw = window.prepareAlertPortrait(portrait, mascot);
      }
      for (const { el, l, piece, batch } of layers) if (!batch && l.type === "text") {
        if (piece) pieces.text(l);
        else textLayer(el, l, values);
      }
      for (const layer of layers) {
        const { l, el } = layer;
        if (layer.batch) {
          layer.prepare?.();
          if (layer.emitters) emitters.push(...layer.emitters);
          continue;
        }
        if (l.effect === "particles") emitters.push(l);
        if (!layer.piece && l.warp) layer.warp = window.AlertDynamics.attach(el, l);
        if (!layer.piece && (l.stack?.length || l.grade)) {
          layer.stack = window.AlertStack.create(el, layer.ink ? { ...l, w: 1920, h: 1080 } : l);
          layer.sample = (time) => comp.local(l, time);
          onStop(() => layer.stack.stop());
        }
        layer.parents = [];
        for (let parent = layer.parent; parent; parent = parent.parent) layer.parents.push(parent.l);
      }
      if (code.enabled && code.draw?.trim()) {
        try {
          drawing = await window.AlertDrawing.create({ world, design, values, onStop, fail, still, media, layers, frameAt: message.frameAt });
        } catch (e) {
          fail(e);
        }
        if (closed) return;
      }
      if (!mount) {
        window.alertPortrait = portrait;
        window.alertCard = {};
        window.alertCardStyle = design.card;
        window.alertCaption = D.expand(design.caption, values) || eventCopy?.sub1 || "";
      }
      world.prepend(canvas);
      Object.assign(canvas.style, { position: "absolute", left: 0, top: 0, width: (ink?.direct ? 1920 : design.base.w) + "px", height: (ink?.direct ? 1080 : design.base.h) + "px", objectFit: "fill" });
    }
    function update(next) {
      if (closed) return;
      project(next);
      values.generation++;
      if (!mount) window.alertCaption = D.expand(design.caption, values) || eventCopy?.sub1 || "";
      if (design.cues.length) cues.splice(0, cues.length, ...D.resolveCues(design, values));
      for (const scope of new Set(comp.scopes.values())) {
        if (scope.comp.cues?.length) scope.cues.splice(0, scope.cues.length, ...D.resolveCues(scope.comp, values));
      }
      for (const job of [drawing?.update(values), textCode?.update(values)]) job?.catch(fail);
    }
    function syncVideo(layer, pos, t, original) {
      const { video, l } = layer;
      if (!pos) {
        layer.started = false;
        if (!video.paused) video.pause();
        return;
      }
      const duration = video.duration;
      if (!(duration > 0 && Number.isFinite(duration))) return;
      const speed = (pos.style || l).speed, seconds = Math.max(0, pos.elapsed * speed);
      const target = l.loop ? seconds % duration : Math.min(seconds, Math.max(0, duration - 1e-3));
      const start = !layer.started || layer.restartAt !== pos.restartAt;
      const step2 = t - layer.videoAt, delta = seconds - layer.videoSeconds;
      const moving = !still && (l.loop || seconds < duration) && (start || step2 < 0 || delta > 0);
      layer.started = true;
      layer.restartAt = pos.restartAt;
      layer.videoAt = t;
      layer.videoSeconds = seconds;
      if (!moving && !video.paused) video.pause();
      const jump = step2 < 0 || Math.abs(delta - step2 * video.playbackRate) > 0.04;
      const tolerance = still || start || !delta || jump ? 1e-3 : moving ? 0.12 : 1 / 30;
      if (Math.abs(video.currentTime - target) > tolerance && (still || start || !video.seeking)) {
        video.currentTime = target;
        if (still && layer.piece) video.onseeked = () => {
          video.onseeked = null;
          if (!closed && layer.videoAt === t) frame(t, original);
        };
      }
      if (!moving) return;
      const rate = !start && step2 > 0 ? delta / step2 : speed;
      const usable = rate >= 0.0625 && rate <= 16 ? rate : speed;
      if (Math.abs(video.playbackRate - usable) > 1e-3) video.playbackRate = usable;
      if (video.paused && !layer.blocked) video.play().catch((e) => {
        if (!closed && e.name !== "AbortError") {
          layer.blocked = true;
          fail(e);
        }
      });
    }
    function frame(t, original) {
      if (closed) return;
      const begin = still ? 0 : performance.now();
      nativeDuration = original;
      if (cues.context) cues.context.original = original;
      comp.reset();
      const b = design.base, duration = design.duration;
      ink?.reset();
      const whole = D.wholeAt(design, t, cues);
      light.style.visibility = whole?.flash > 0 ? "visible" : "hidden";
      if (whole?.flash > 0) {
        light.style.backgroundColor = whole.flashColor;
        light.style.opacity = whole.flash / 100;
      }
      world.style.opacity = whole ? whole.alpha : 0;
      if (whole) {
        if (whole.smear) smear(t);
        else if (whole.tear) {
          const split = document.getElementById("ad-split");
          const beat = Math.floor(t * 36);
          for (const strip of split.querySelectorAll("feOffset")) {
            const dx = Number(strip.dataset.dx);
            strip.setAttribute("dx", dx * whole.tear * (beat % 2 ? -1 : 1));
            if (strip.dataset.y) strip.setAttribute("y", Number(strip.dataset.y) + 0.055 * Math.sin(beat * 7 + dx * 500));
          }
        }
        world.style.left = 50 + whole.x / 19.2 + "%";
        world.style.top = 50 + whole.y / 10.8 + "%";
        world.style.filter = colorFilter(design.whole, whole);
        if (wholeScale !== whole.scale || wholeAngle !== whole.angle || wholeSkew !== whole.skew) {
          wholeScale = whole.scale;
          wholeAngle = whole.angle;
          wholeSkew = whole.skew;
          resize();
        }
      }
      for (const animation of animations) animation.tick(t);
      const baseStart = probe && performance.now();
      if (pose(canvas, b, t, duration, cues)) {
        if ((design.tier === "sub" || design.tier === "g1") && design.variant === 0) {
          for (const key of ["faceBox", "titleBox", "lineBox"]) {
            const l = design[key], pos = positionAt(l, t, duration, cues);
            window.alertCard[key] = pos ? {
              x: pos.x,
              y: pos.y,
              angle: pos.angle,
              pos,
              filter: filters(l, pos),
              paint: pieces.card(l),
              w: l.w * pos.scale,
              h: l.h * pos.scale,
              opacity: pos.alpha * 100
            } : { visible: false };
          }
        }
        const end = b.end > b.delay ? b.end : duration;
        const phase = clamp((t - b.delay) / Math.max(0.01, end - b.delay));
        if (probe?.capture) probe.capture(b, canvas.getContext("2d"), () => pieces.render(draw, t, phase, original, message.inspectParts));
        else pieces.render(draw, t, phase, original, message.inspectParts);
        probe?.cost(b, performance.now() - baseStart);
      }
      for (const layer of layers) {
        const start = probe && performance.now();
        if (layer.ink) {
          if (layer.parents.every((p) => comp.sample(p, t))) layer.ink(t);
          else layer.el.style.visibility = "hidden";
          if (layer.stack) {
            const pos = comp.sample(layer.l, t);
            layer.stack.update(pos, pos?.sampleTime ?? comp.time(layer.l, t), layer.sample);
          }
          continue;
        }
        if (layer.batch) {
          layer.batch(t, resolution, step, overdraw);
          if (!flat.has(layer.l)) probe?.cost(layer.l, performance.now() - start, "batch");
          continue;
        }
        const { el, l, video } = layer;
        const active = layer.parents.every((p) => comp.sample(p, t));
        const visible = active && (layer.piece ? positionAt(l, t, duration, cues) : pose(el, l, t, duration, cues, comp.sample(l, t)));
        if (layer.light) {
          layer.light.style.opacity = (visible?.flash || 0) / 100;
          if (visible?.flash) layer.light.style.backgroundColor = visible.flashColor;
        }
        if (!active) el.style.visibility = "hidden";
        if (layer.plate) plate(layer, visible);
        if (layer.sheet) paint(layer, visible);
        layer.warp?.draw(visible || null, resolution);
        if (layer.stack) layer.stack.update(visible || null, visible?.sampleTime ?? comp.time(l, t), layer.sample);
        if (visible && l.mask) window.AlertMask.apply(el, l.mask, visible.sampleTime ?? comp.time(l, t));
        if (video) syncVideo(layer, visible, t, original);
        if (visible) probe?.cost(l, performance.now() - start);
      }
      world.style.visibility = "visible";
      soundtrack(t, original);
      if (!still) {
        const now = performance.now();
        if (last) {
          if (begin - last > 45) stalls++;
          ticks++;
          workMs += now - begin;
        } else meterStart = begin;
        last = begin;
        const span = begin - meterStart;
        if (span >= 450 && ticks >= 3) {
          const fps = Math.round(ticks * 1e3 / span);
          const slow = fps < 22 || fps < 30 && (stalls >= 2 || workMs / ticks > 22);
          const cost = workMs / ticks;
          let count = 0;
          if (emitters.length > 6) {
            for (const l of emitters) {
              const p = comp.sample(l, t);
              if (p?.alpha > 0) count += (p.style || l).count;
            }
          }
          if (count < 1500) step = 1;
          if (slow) {
            fast = 0;
            if (count >= 1500 && fps < 16) overdraw = true;
            if (!design.fullParticles && count >= 1500 && (cost > 12 || overdraw) && step < 8) {
              step = Math.min(8, step * (cost > 34 || fps < 16 ? 4 : 2));
            } else resolution = Math.max(initial * 0.4, resolution * (fps < 16 ? 0.55 : 0.8));
          } else if (fps >= 48 && !stalls) {
            if (++fast >= 4) {
              if (step > 1 && cost < 8) step /= 2;
              else resolution = Math.min(initial, resolution * 1.1);
              fast = 0;
            }
          } else fast = 0;
          if (message.meter) window.parent.postMessage({
            source: "alert-show-stage",
            type: "design-meter",
            id: message.id,
            fps,
            quality: Math.round(resolution * 100),
            density: Math.round(100 / step)
          }, location.origin);
          meterStart = begin;
          ticks = 0;
          workMs = 0;
          stalls = 0;
        }
      }
      return drawing?.frame(t);
    }
    function repositionMany(items, t) {
      if (closed || !still || !nativeDuration || !Number.isFinite(t) || items.length > D.maxLayers) return;
      for (const item of items) if (Number.isInteger(item?.key) || typeof item?.key === "string") reposition(item.key, item.box, t, item.ref, true);
      frame(t, nativeDuration);
    }
    function reposition(key, box, t, ref, batch = false) {
      if (closed || !still || !nativeDuration || !box) return;
      if (D.pieceKeys.includes(key) && !design.pieces[key] && ref) design.pieces[key] = D.piece(ref, design.duration);
      const item = Number.isInteger(key) ? design.layers[key] : ["base", "faceBox", "titleBox", "lineBox"].includes(key) ? design[key] : D.pieceKeys.includes(key) ? design.pieces[key] : null;
      if (!item || ![box.x, box.y, box.w, box.h, t].every(Number.isFinite)) return;
      const resized = item.w !== box.w || item.h !== box.h;
      Object.assign(item, { x: box.x, y: box.y, w: box.w, h: box.h });
      if (box.tracks && item.tracks) {
        try {
          item.tracks = window.AlertMotion.tracks(box.tracks, design.duration, D.curves, D.bezier);
        } catch {
          return;
        }
      }
      const frameKey = box.frame && item.frames.find((k) => k.at === box.frame.at);
      if (frameKey && [box.frame.dx, box.frame.dy, box.frame.zoom].every(Number.isFinite)) {
        const { dx, dy, zoom } = box.frame;
        Object.assign(frameKey, { dx, dy, zoom });
      }
      for (const k of ["angle", "anchorX", "anchorY", "groupScale"]) if (Number.isFinite(box[k])) item[k] = box[k];
      if (frameKey && Number.isFinite(box.frame.turn)) frameKey.turn = box.frame.turn;
      if (resized && item.effect !== "paint") {
        const el = key === "base" ? canvas : layers.find((layer) => !layer.batch && layer.l === item)?.el;
        if (el) {
          Object.assign(el.style, { width: item.w + "px", height: item.h + "px" });
          if (item.type === "text") {
            if (item.ref || key === "titleBox" || key === "lineBox") pieces.text(item);
            else textLayer(el, item, values);
          }
        }
      }
      if (!batch) frame(t, nativeDuration);
    }
    function stop() {
      if (closed) return;
      closed = true;
      window.removeEventListener("resize", resize);
      cleanup.forEach((fn) => fn());
      if (!mount && world.contains(canvas)) {
        document.body.prepend(canvas);
        canvas.removeAttribute("style");
      }
      world.remove();
      if (!mount) window.alertPortrait = window.alertCard = window.alertCaption = window.alertCardStyle = null;
    }
    function info() {
      const extents = {};
      for (const [l, size] of flatExtents) extents[design.layers.indexOf(l)] = size;
      for (const [key, l] of Object.entries({ ...design.pieces, titleBox: design.titleBox, lineBox: design.lineBox })) {
        const size = pieces.extent(l);
        if (size) extents[key] = size;
      }
      for (const { l, el, piece } of layers) {
        const art = !piece && textLayers.get(el);
        if (art && !comp.scopes.has(l)) extents[design.layers.indexOf(l)] = art.extent;
      }
      return { ...pieces.info(), extents, inkBoxes: ink?.boxes };
    }
    return {
      prepare,
      frame,
      update,
      reposition,
      repositionMany,
      stop,
      info,
      values,
      eventCopy,
      get quantity() {
        return metric && design.visualEvent ? D.quantity(values[metric]) : null;
      },
      duration: design.duration,
      playback: design.livePlayback,
      get title() {
        return D.expand(design.title, values);
      }
    };
  }
  window.AlertDesignPlayer = { create };
})();
