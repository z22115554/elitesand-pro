(function() {
  "use strict";
  const patterns = new Map(window.AlertMotifData.map((k) => [k.id, k]));
  const channels = {
    drawImage: "bitmap",
    putImageData: "bitmap",
    stroke: "outline",
    strokeRect: "outline",
    fillText: "letters",
    strokeText: "letters",
    fill: "surface",
    fillRect: "surface"
  };
  const inks = { bitmap: "images", outline: "strokes", letters: "glyphs", surface: "fills" };
  let state;
  function replace(ctx, item, x, y, w, h, key, measured = false) {
    if (!(w > 0 && h > 0)) return true;
    const replaces = item.surface && window.AlertSurface.replaces(item.surface, key, !!(item.image || item.text));
    ctx.save();
    try {
      ctx.globalAlpha *= item.alpha;
      if (item.filter) ctx.filter = item.filter;
      if (item.blend) ctx.globalCompositeOperation = item.blend;
      if (item.surface) {
        window.AlertSurface.draw(ctx, item.surface, { x, y, w, h }, item.surfaceImage);
        if (replaces || measured) return true;
      }
      if (item.image) {
        const scale = Math.min(w / item.image.width, h / item.image.height);
        const iw = item.image.width * scale, ih = item.image.height * scale;
        ctx.drawImage(item.image, x - iw / 2, y - ih / 2, iw, ih);
      } else if (item.text) {
        const p = item.params;
        ctx.font = Math.round(p.weight / 100) * 100 + " " + p.size + "px " + item.font;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.strokeStyle = p.stroke;
        ctx.fillStyle = p.color;
        if (p.outline) ctx.lineWidth = p.outline * 2;
        const lines = item.text.split("\n");
        lines.forEach((line, i) => {
          const cy = y + (i - (lines.length - 1) / 2) * p.size * 1.2;
          if (p.outline) ctx.strokeText(line, x, cy);
          ctx.fillText(line, x, cy);
        });
      } else return false;
      return true;
    } finally {
      ctx.restore();
    }
  }
  function selected(key) {
    if (state.probe) state.probe.add(key);
    return state.layers.get(key);
  }
  function stroke(ctx, op, ...args) {
    if (ctx !== state.ctx && ctx !== bctx) return ctx[op](...args);
    const slot = state.phase + (state.part || channels[op]);
    const item = selected(slot);
    if (!item || state.replaced === item) return;
    const { params, text, image } = item;
    if (params.ink !== "allInk" && params.ink !== inks[channels[op]]) return;
    const index = ++item.index;
    if (index < params.firstInk || params.lastInk && index > params.lastInk) return;
    if (text && channels[op] === "letters") args[0] = text;
    if (image && op === "drawImage") {
      args[0] = image;
      if (args.length === 9) args.splice(1, 4, 0, 0, image.width, image.height);
    }
    if (!params.tint && !item.filter && !item.blend && item.alpha === 1) return ctx[op](...args);
    ctx.save();
    try {
      ctx.globalAlpha *= item.alpha;
      if (item.filter) ctx.filter = item.filter;
      if (item.blend) ctx.globalCompositeOperation = item.blend;
      if (params.tint) ctx.fillStyle = ctx.strokeStyle = ctx.shadowColor = params.color;
      ctx[op](...args);
    } finally {
      ctx.restore();
    }
  }
  function group(key, draw) {
    const prior = state.part;
    state.part = key;
    try {
      return draw();
    } finally {
      state.part = prior;
    }
  }
  function anchor(c, item, x, y, w, h, key) {
    if (item.surface) {
      item.anchored = true;
      if (!item.bounds) return;
      if (window.AlertSurface.replaces(item.surface, key, !!(item.text || item.image)))
        ({ x, y, w, h } = window.AlertSurface.bounds(item.surface, { x, y, w, h }));
    }
    item.bounds?.(c, x, y, w, h);
  }
  function part(c, key, x, y, w, h, draw) {
    if (key === "intro") return phase("in.", draw);
    const item = state.layers.get(state.phase + key);
    let attached;
    if (state.decor) {
      const custom = item?.text || item?.image;
      const paired = !item && state.plates?.get(state.phase + key);
      const owner = item ? (custom || window.AlertSurface.replaces(item.surface, key)) && item.surface : paired?.surface;
      attached = state.decor(c, key, { x, y, w, h }, owner, item?.edited || item?.surface || custom, state.phase, paired?.place);
    }
    if (!item || state.replaced === item) return group(key, draw);
    if (attached) return attached(() => group(key, draw));
    if (attached !== false || key !== "plate") anchor(c, item, x, y, w, h, key);
    if (attached !== false && !item.surface && !item.text && !item.image) return group(key, draw);
    if (attached !== false && !replace(c, item, x, y, w, h, key)) return group(key, draw);
    const old = state.replaced;
    state.replaced = item;
    try {
      return group(key, draw);
    } finally {
      state.replaced = old;
    }
  }
  function phase(tag, draw) {
    const prior = state.phase;
    state.phase = tag;
    try {
      return draw();
    } finally {
      state.phase = prior;
    }
  }
  function sequence(ctx, t, o) {
    const transition = state.layers.get("exit")?.params;
    const end = CFG.dur - (transition?.exitSpan || (o.exit ?? 0.55));
    const mode = transition && transition.exitMode !== "inherit" ? transition.exitMode : o.exitKind;
    const scene = (c) => {
      if (t < o.T) {
        if (o.fin) phase("in.", () => o.pre(c, t));
        else o.pre(c, t);
      } else {
        o.fin(c, t - o.T, t);
        if (o.cut !== false) {
          const alpha = (1 - lin(t, o.T, o.T + 0.16)) * (o.cutA ?? 0.8);
          if (alpha > 0) group("flash", () => {
            c.save();
            c.globalAlpha = alpha;
            c.fillStyle = o.cutCol || "#fff";
            stroke(c, "fillRect", 0, 0, W, H);
            c.restore();
          });
        }
      }
    };
    if (t >= end && selected("exit")) exitV2(ctx, lin(t, end, CFG.dur - 0.02), Math.floor(t * 60), scene, mode);
    else scene(ctx);
  }
  const shapes = window.AlertGeometryPrograms({ stroke, part, group, sequence });
  function render(ctx, kit, t, layers, probe, plates) {
    const prior = state, old = CFG, amount = P.amountText, msg = P.msg, card = window.alertCard, style = window.alertCardStyle;
    const quantity = kit.quantity ? window.alertQuantity ?? Math.max(1, Math.round(Number(P.n) || kit.quantity)) : 0;
    const data = { quantity, name: P.name, amount };
    state = { ctx, layers, probe, phase: "", part: "", plates };
    if (plates?.size || layers.get("plate")?.surface || layers.get("in.plate")?.surface)
      state.decor = window.AlertPieces.surfaceGroup();
    ctx.save();
    try {
      CFG = { ...kit.style, dur: kit.duration, n: quantity, gen: kit.binding };
      for (const [k, v] of Object.entries(kit.labels[P.lang] || kit.labels["zh-TW"]))
        CFG[k] = v.replace(/\{(name|quantity|amount)\}/g, (_, id) => data[id]);
      if (window.alertConversion) Object.assign(CFG, window.alertConversion);
      if (P.titleOverride) CFG.title = P.titleOverride;
      if (kit.binding) {
        const txt = genText(kit.binding);
        P.amountText = txt.big;
        P.msg = txt.small;
      }
      window.alertCard = {};
      window.alertCardStyle = null;
      for (const name of ["faceBox", "titleBox", "lineBox"]) {
        const item = layers.get(name);
        if (!item || !item.surface && (name === "faceBox" || !item.text && !item.image)) continue;
        window.alertCard[name] = { paint: (c, x, y, w, h) => {
          anchor(c, item, x, y, w, h, name);
          return replace(c, item, x, y, w, h, name);
        }, motionOnly: true };
      }
      if (kit.scale) {
        const [x, y, z] = kit.scale, ratio = z ?? (nameUnits() > 9 ? 1 : 1.18);
        ctx.translate(x, y);
        ctx.scale(ratio, ratio);
        ctx.translate(-x, -y);
      }
      shapes[kit.shape](ctx, t);
    } finally {
      ctx.restore();
      P.amountText = amount;
      P.msg = msg;
      CFG = old;
      state = prior;
      window.alertCard = card;
      window.alertCardStyle = style;
    }
  }
  window.AlertMotifs = { patterns, render, replace };
})();
