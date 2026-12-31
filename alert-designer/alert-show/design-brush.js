(function() {
  "use strict";
  const B = window.AlertBrush, D = window.AlertDesign;
  const phase = (m, p) => {
    const q = lin(m, 0, p.span);
    switch (p.curve) {
      case "smooth":
        return eio(q);
      case "out":
        return eo(q);
      case "quint":
        return eo5(q);
      case "in":
        return ei(q);
      case "back":
        return eback(q, p.overshoot);
      default:
        return q;
    }
  };
  function camera(c, p, e, children) {
    const { x, y, t, m, pk, signal } = e;
    const level = signal(p.levels).level;
    const q = p.swellEnd > p.swellAt ? eio(lin(m, p.swellAt, p.swellEnd)) : 0;
    const z = p.zoom + pk * p.boost + level * p.grow + Math.min(Math.max(m, 0), p.driftEnd) * p.drift;
    camV2(c, x, y, Math.max(1e-3, z));
    shakeAt(c, t, (p.jitter + pk * p.kick + level * p.stepKick + q * p.swell) * p.strength);
    children(e.box);
  }
  function moving(c, p, e, children) {
    const k = phase(e.m, p);
    const x = (1 - k) * p.fromX + k * p.toX + e.x - 960, y = (1 - k) * p.fromY + k * p.toY + e.y - 540;
    if (p.move) c.translate(x, y);
    children({ x, y, k, r: 0 });
  }
  function iris(c, p, e, children) {
    const k = phase(e.m, p), r = p.radius * k;
    if (r <= 2) return;
    const x = e.x + Math.sin(e.t * p.rateX) * p.swayX, y = e.y + Math.cos(e.t * p.rateY) * p.swayY;
    c.save();
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.clip();
    children({ x, y, r, k });
    c.restore();
    c.beginPath();
    c.arc(x, y, Math.max(0, r + p.offset), 0, 7);
    if (p.border) {
      c.lineWidth = p.border;
      c.strokeStyle = p.edge;
      c.stroke();
    }
    if (p.band) {
      const g = c.createLinearGradient(0, y - r, 0, y + r);
      g.addColorStop(0, p.top);
      g.addColorStop(1, p.endColor);
      c.lineWidth = p.band;
      c.strokeStyle = g;
      c.stroke();
    }
    if (p.ticks && p.line) {
      c.globalAlpha *= p.tickAlpha;
      c.strokeStyle = p.tickColor;
      c.lineWidth = p.line;
      c.beginPath();
      c.moveTo(x - r, y);
      c.lineTo(x - r + p.ticks, y);
      c.moveTo(x + r, y);
      c.lineTo(x + r - p.ticks, y);
      c.moveTo(x, y - r);
      c.lineTo(x, y - r + p.ticks);
      c.moveTo(x, y + r);
      c.lineTo(x, y + r - p.ticks);
      c.stroke();
    }
  }
  function panel(c, p, e, children) {
    moving(c, { ...p, move: true }, e, () => {
      function path() {
        c.beginPath();
        p.vertices.forEach(({ u, v }, i) => i ? c.lineTo(u, v) : c.moveTo(u, v));
        c.closePath();
      }
      c.save();
      path();
      c.clip();
      children(e.box);
      c.restore();
      path();
      c.lineJoin = "miter";
      if (p.border) {
        c.lineWidth = p.border;
        c.strokeStyle = p.edge;
        c.stroke();
      }
      if (p.inner) {
        c.lineWidth = p.inner;
        c.strokeStyle = p.color;
        c.stroke();
      }
    });
  }
  function rectangle(c, p, e) {
    const { layer, box, m } = e;
    const inside = p.mode === "aperture";
    const x = inside ? box.x : e.x + (p.relative ? box.x : 0), y = inside ? box.y : e.y + (p.relative ? box.y : 0);
    const w = inside ? box.r * 2 : layer.w, h = inside ? box.r * 2 : layer.h;
    if (p.mode !== "solid") {
      const g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
      g.addColorStop(0, p.fill);
      g.addColorStop(p.stop, p.endColor);
      c.fillStyle = g;
    } else {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.fill.slice(i, i + 2), 16));
      c.fillStyle = "rgba(" + [r, g, b, p.alpha * (p.fade ? eo(lin(m, 0, p.fade)) : 1)].join(",") + ")";
    }
    if (p.mode !== "solid") c.globalAlpha *= p.alpha * (p.fade ? eo(lin(m, 0, p.fade)) : 1);
    c.fillRect(x - w / 2, y - h / 2, w, h);
  }
  const groups = { iris, panel, travel: moving, camera, rectangle };
  const metadata = (l) => l.brush?.kind === "beat" || l.brush?.kind === "transition";
  const origin = { x: 0, y: 0, r: 0, k: 0 };
  function create({ comp, design, values, world, canvas, media, mediaReady, jobs, still, onStop, lang }) {
    const images = /* @__PURE__ */ new Map(), members = /* @__PURE__ */ new Map(), runs = /* @__PURE__ */ new Map(), roots = [], boxes = {};
    const indices = new Map(design.layers.map((l, i) => [l, i]));
    const brushes = comp.list.filter((l) => l.effect === "paint");
    if (!brushes.length) return null;
    const signals = /* @__PURE__ */ new Map(), exits = /* @__PURE__ */ new Map(), effects = /* @__PURE__ */ new Map(), scratch = [];
    let depth = 0;
    function filtered(c, l, time, box, pos) {
      let data = effects.get(l);
      if (!data) {
        const node = document.createElement("div");
        const layer2 = { ...l, w: 1920, h: 1080 };
        const filter = window.AlertStack.create(node, layer2);
        data = { node, filter, pose: (t) => comp.local(l, t) };
        effects.set(l, data);
        onStop(() => filter.stop());
      }
      const stage = scratch[depth] ||= document.createElement("canvas");
      if (stage.width !== c.canvas.width || stage.height !== c.canvas.height) {
        stage.width = c.canvas.width;
        stage.height = c.canvas.height;
      }
      const layer = stage.getContext("2d");
      layer.resetTransform();
      layer.clearRect(0, 0, stage.width, stage.height);
      layer.setTransform(c.getTransform());
      depth++;
      try {
        paint(layer, l, time, box, true);
      } finally {
        depth--;
      }
      const active = pos.style ? { ...pos, style: { ...pos.style, w: 1920, h: 1080 } } : pos;
      data.filter.update(active, comp.time(l, time), data.pose);
      c.save();
      c.resetTransform();
      if (data.node.style.filter) c.filter = data.node.style.filter;
      if (l.blend && l.blend !== "normal") c.globalCompositeOperation = l.blend === "plus-lighter" ? "lighter" : l.blend;
      c.drawImage(stage, 0, 0);
      c.restore();
    }
    for (const l of brushes) {
      const icon = l.brush.params.icon;
      if (l.visible && icon) {
        const url = icon === "custom" && l.asset ? media(l.asset) : ["gift_body", "rocket", "crest", "fin_arch", "xmas10_cflake", "xmas10_star", "xmas10_tree"].includes(icon) ? "assets/" + icon + ".webp" : "";
        if (url) jobs.push(mediaReady(new Image(), url).then((img) => images.set(l, img)));
      }
      if (metadata(l)) {
        if (l.brush.kind === "transition" && l.visible) exits.set(comp.scopes.get(l), l);
        continue;
      }
      if (comp.groups.get(l.inside)?.effect === "paint") {
        if (!members.has(l.inside)) members.set(l.inside, []);
        members.get(l.inside).push(l);
      }
    }
    let last;
    for (const l of comp.list) {
      if (!l.visible || metadata(l) || comp.groups.get(l.inside)?.effect === "paint") continue;
      if (l.effect !== "paint") {
        last = null;
        continue;
      }
      const isolated = l.stack?.length || l.grade;
      if (!last || isolated || last.behind !== l.behind || last.inside !== l.inside) {
        last = l;
        runs.set(l, []);
        roots.push(l);
      }
      runs.get(last).push(l);
      if (isolated) last = null;
    }
    const direct = !design.base.visible && roots.length === 1 && !roots[0].inside && !design.layers.some((l) => l.visible && l.effect !== "paint");
    const expand = (text) => D.expand(text, values);
    let frameTime;
    function clocks(l, t) {
      if (frameTime !== t) {
        signals.clear();
        frameTime = t;
      }
      const scope = comp.scopes.get(l);
      if (!signals.has(scope)) {
        const at = comp.time(l, t);
        const list = (scope?.comp || design).layers.filter((x) => x.brush?.kind === "beat").map((x) => window.AlertMotion.styleAt(x, at, D.ease));
        signals.set(scope, B.signals(list, at));
      }
      return signals.get(scope);
    }
    let motionSheet;
    function paintList(c, list, time, box) {
      let batch;
      function flush() {
        if (!batch) return;
        const { kit, at, items, transform } = batch;
        const separate = transform || list.length !== items.size || c === bctx || members.has(list[0].inside);
        if (!separate) window.AlertMotifs.render(c, kit, at, items);
        else {
          if (!motionSheet) motionSheet = mk();
          const local = motionSheet.getContext("2d");
          local.setTransform(1, 0, 0, 1, 0, 0);
          local.clearRect(0, 0, 1920, 1080);
          window.AlertMotifs.render(local, kit, at, items);
          c.save();
          if (transform) {
            const { pos, l } = transform;
            c.translate(pos.x, pos.y);
            c.rotate(pos.angle * Math.PI / 180);
            c.scale(pos.scale * (l.flipX ? -1 : 1), pos.scale * (l.flipY ? -1 : 1));
            if (pos.skew) c.transform(1, 0, Math.tan(pos.skew * Math.PI / 180), 1, 0, 0);
            c.translate(-960, -540);
          }
          c.drawImage(motionSheet, 0, 0);
          c.restore();
        }
        batch = null;
      }
      for (const l of list) {
        if (l.brush.kind !== "motif") {
          flush();
          paint(c, l, time, box);
          continue;
        }
        const pos = comp.sample(l, time);
        if (!pos || pos.alpha <= 0) continue;
        const active = pos.style || l, b = active.brush;
        const p = pos.style ? B.fields(B.tools.get("motif").params, b.params) : b.params;
        const at = (comp.time(l, time) - b.origin) * active.speed + p.shift;
        const kit = window.AlertMotifs.patterns.get(p.pattern);
        if (!kit || at < 0 || at >= kit.duration) continue;
        const rank = kit.slots.indexOf(p.slot);
        const move = pos.x !== 960 || pos.y !== 540 || pos.angle || pos.skew || pos.scale !== 1 || l.flipX || l.flipY;
        if (batch && (kit !== batch.kit || at !== batch.at || rank <= batch.rank || move)) flush();
        if (!batch) batch = { kit, at, items: /* @__PURE__ */ new Map(), transform: move ? { pos, l } : null };
        batch.rank = rank;
        const text = expand(pos.caption || b.translations?.[lang]?.text || p.text);
        const item = {
          params: p,
          index: 0,
          text,
          font: text ? window.AlertFonts.family(l) : "",
          image: images.get(l),
          alpha: Math.min(pos.alpha, 1),
          filter: window.AlertPieces.filters(active, pos),
          blend: l.blend === "normal" ? "" : l.blend === "plus-lighter" ? "lighter" : l.blend
        };
        if (still && indices.has(l)) {
          const i = indices.get(l);
          item.bounds = (ctx, x, y, w, h) => {
            const m = ctx.getTransform(), s = Math.hypot(m.a, m.b) * pos.scale;
            boxes[i] = {
              x: m.a * x + m.c * y + m.e + pos.x - 960,
              y: m.b * x + m.d * y + m.f + pos.y - 540,
              w: s * w,
              h: s * h,
              angle: Math.atan2(m.b, m.a) * 180 / Math.PI + pos.angle,
              inverse: [1, 0, 0, 1]
            };
          };
          boxes[i] = { x: pos.x, y: pos.y, w: l.w * pos.scale, h: l.h * pos.scale, angle: pos.angle, inverse: [1, 0, 0, 1] };
        }
        batch.items.set(p.slot, item);
        if (move) flush();
      }
      flush();
    }
    function paint(c, l, time, box, isolated = false) {
      const pos = comp.sample(l, time);
      if (!pos || pos.alpha <= 0) return;
      if (!isolated && comp.groups.get(l.inside)?.effect === "paint" && (l.stack?.length || l.grade))
        return filtered(c, l, time, box, pos);
      const active = pos.style || l;
      const { kind, params, origin: start, beat } = active.brush;
      const schema = B.tools.get(kind), t = comp.time(l, time), signal = clocks(l, time);
      const e = {
        x: pos.x,
        y: pos.y,
        t,
        m: (t - start) * active.speed,
        elapsed: pos.elapsed,
        layer: active,
        box,
        family: l.fontAsset || params.family && (l.systemFont || l.font === params.family) ? window.AlertFonts.family(l) : "",
        image: images.get(l),
        values,
        expand,
        signal,
        pos,
        ...signal(beat)
      };
      const x = pos.x, y = pos.y;
      const parent = still && indices.has(l) ? c.getTransform() : null;
      c.save();
      try {
        if (pos.angle || pos.skew || pos.scale !== 1 || l.flipX || l.flipY) {
          c.translate(x, y);
          if (pos.angle) c.rotate(pos.angle * Math.PI / 180);
          c.scale(pos.scale * (l.flipX ? -1 : 1), pos.scale * (l.flipY ? -1 : 1));
          if (pos.skew) c.transform(1, 0, Math.tan(pos.skew * Math.PI / 180), 1, 0, 0);
          c.translate(-x, -y);
        }
        if (!isolated && l.blend && l.blend !== "normal") c.globalCompositeOperation = l.blend === "plus-lighter" ? "lighter" : l.blend;
        c.globalAlpha *= Math.min(1, pos.alpha);
        const filter = window.AlertPieces.filters(active, pos);
        if (filter) c.filter = filter;
        if (parent) {
          const matrix = c.getTransform();
          let px = x + (params.relative ? box.x : 0), py = y + (params.relative ? box.y : 0), bw = l.w, bh = l.h;
          if (kind === "iris") bw = bh = params.radius * 2 + params.border;
          if (kind === "rectangle" && params.mode === "aperture") {
            px = box.x;
            py = box.y;
            bw = bh = box.r * 2;
          }
          if (kind === "panel") {
            const k = phase(e.m, params);
            const xs = params.vertices.map((v) => v.u), ys = params.vertices.map((v) => v.v);
            bw = Math.max(...xs) - Math.min(...xs);
            bh = Math.max(...ys) - Math.min(...ys);
            px = Math.min(...xs) + bw / 2 + (1 - k) * params.fromX + k * params.toX + x - 960;
            py = Math.min(...ys) + bh / 2 + (1 - k) * params.fromY + k * params.toY + y - 540;
          }
          if (kind === "plate") {
            bw = params.width;
            bh = params.height;
          }
          if (kind === "sprite" || kind === "cloud" || kind === "sea") {
            px += (params.driftX || 0) * e.m;
            py += (params.driftY || 0) * e.m;
            if (kind === "sea") {
              bw = params.useRadius ? box.r * 2 : params.width;
              bh = Math.max(params.band, params.amplitude * 2, 40);
            }
            if (kind === "sprite") {
              bh = params.size;
              bw = bh * l.w / l.h;
              if (params.pivot === "face") {
                bw = Math.min(bw, 650);
                bh = Math.min(bh, 500);
              }
              if (params.enter === "slide") {
                const u = 1 - eo5(lin(e.m, params.start, params.start + params.duration));
                px += u * params.fromX;
                py += u * params.fromY;
              }
            }
          }
          const inv = parent.inverse();
          const h = Math.hypot(matrix.a, matrix.b);
          boxes[indices.get(l)] = {
            x: matrix.a * px + matrix.c * py + matrix.e,
            y: matrix.b * px + matrix.d * py + matrix.f,
            w: bw * h,
            h: bh * h,
            angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
            inverse: [inv.a, inv.b, inv.c, inv.d]
          };
        }
        const children = (next) => paintList(c, members.get(l.group) || [], time, next);
        let p = pos.style ? B.fields(schema.params, params) : params;
        if (active.brush.translations?.[lang]) p = { ...p, ...active.brush.translations[lang] };
        if (pos.caption && "text" in p) p = { ...p, text: pos.caption };
        if (pos.face && "finish" in p && ["rainbow", "gold"].includes(pos.face)) p = { ...p, finish: pos.face };
        if (schema.category === "core") groups[kind](c, p, e, children);
        else schema.draw(c, kind, p, e);
      } finally {
        c.restore();
      }
    }
    function make(l) {
      const run = runs.get(l);
      if (!run) return;
      const sheet = direct ? canvas : document.createElement("canvas");
      const ctx = sheet.getContext("2d");
      if (!direct) {
        sheet.width = sheet.height = 1;
        Object.assign(sheet.style, { position: "absolute", left: 0, top: 0, width: "1920px", height: "1080px" });
        if (l.behind && !l.inside) sheet.style.zIndex = "-1";
        world.appendChild(sheet);
      }
      const resize = Math.min(1, Math.sqrt(8 / Math.max(1, runs.size)));
      const width = Math.round(1920 * resize), height = Math.round(1080 * resize);
      function render(t) {
        if (!direct && !run.some((r) => comp.sample(r, t))) {
          if (sheet.width > 1) sheet.width = sheet.height = 1;
          sheet.style.visibility = "hidden";
          return;
        }
        if (sheet.width !== width || sheet.height !== height) {
          sheet.width = width;
          sheet.height = height;
        }
        sheet.style.visibility = "visible";
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.filter = "none";
        ctx.clearRect(0, 0, width, height);
        const draw = (c) => {
          if (resize !== 1) c.setTransform(width / 1920, 0, 0, height / 1080, 0, 0);
          paintList(c, run, t, origin);
        };
        const scope = comp.scopes.get(l), exit = exits.get(scope), at = comp.time(l, t);
        const end = exit?.end > exit?.delay ? exit.end : (scope?.comp || design).duration;
        const p = exit && window.AlertMotion.styleAt(exit, at, D.ease).brush.params;
        if (exit && at >= end) return;
        if (exit && at >= end - p.span && resize === 1) {
          const k = lin(at, end - p.span, end - Math.min(p.tail, p.span - 1e-3));
          exitV2(ctx, k, Math.floor(at * 60), draw, p.kind);
        } else draw(ctx);
      }
      return { l, el: sheet, ink: render };
    }
    function reset() {
      if (still) for (const key in boxes) delete boxes[key];
    }
    return { make, boxes, direct, reset };
  }
  window.AlertBrushRenderer = { create };
})();
