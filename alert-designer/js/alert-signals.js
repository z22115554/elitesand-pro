(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./alert-motion"), require("./alert-events"));
  else window.AlertSignals = factory(window.AlertMotion, window.AlertEvents);
})(function(M, Events) {
  "use strict";
  const fps = 30;
  const limit = (x, lo, hi, fallback = lo) => Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fallback;
  function check(v) {
    if (!v) throw new TypeError("INVALID_DESIGN");
  }
  function inputId(design, s) {
    return s.asset || s.source || design.tier + ":" + design.variant;
  }
  const sources = ["dial", "audio", "amount", ...Events.numeric];
  function fields(l) {
    return [...M.fields.keys()].filter((k) => Array.isArray(M.fields.get(k)) && (k === "groupScale" || k === "distance" || typeof M.get(l, k) === "number"));
  }
  const stageSources = ["amount", ...Events.numeric];
  const followModes = ["offset", "pin", "x", "y", "aim"];
  function relationships(out, raw, duration) {
    const f = raw.follow;
    if (f) {
      check(Number.isInteger(f.source) && f.source > 0 && f.source <= 99999 && followModes.includes(f.mode));
      out.follow = {
        source: f.source,
        mode: f.mode,
        lag: limit(f.lag, 0, M.limits.duration),
        weight: limit(f.weight, 0, 100, 100),
        dx: limit(f.dx, -8e3, 8e3, 0),
        dy: limit(f.dy, -8e3, 8e3, 0),
        rotate: f.rotate === true,
        scale: f.scale === true,
        opacity: f.opacity === true,
        hide: f.hide === true
      };
    }
    const s = raw.stages;
    if (s) {
      check(stageSources.includes(s.field) && Array.isArray(s.steps) && s.steps.length > 0 && s.steps.length <= 16);
      const steps = s.steps.map((row) => {
        check(Number.isFinite(row?.min) && Number.isFinite(row.from) && Number.isFinite(row.to));
        const to = limit(row.to, 0.01, duration);
        return {
          min: limit(row.min, -1e12, 1e12),
          from: limit(row.from, 0, to - 0.01),
          to,
          mode: ["loop", "hold", "pingpong"].includes(row.mode) ? row.mode : "hold"
        };
      }).sort((a, b) => a.min - b.min);
      check(!steps.some((r, i) => i > 0 && steps[i - 1].min === r.min));
      out.stages = { field: s.field, steps };
    }
    const fit = raw.fitRule;
    if (fit) {
      if (out.type === "text") {
        out.fitRule = {
          minSize: limit(fit.minSize, 1, 320, 12),
          lines: Math.round(limit(fit.lines, 1, 32, 2)),
          ellipsis: fit.ellipsis !== false
        };
      } else if (out.type === "image" || out.type === "video" || out.effect === "art") {
        out.fitRule = {
          mode: ["contain", "cover", "fill"].includes(fit.mode) ? fit.mode : "contain",
          x: limit(fit.x, 0, 100, 50),
          y: limit(fit.y, 0, 100, 50)
        };
      }
    }
  }
  function followable(l, source) {
    return !!source && l !== source && (source.inside || 0) === (l.inside || 0) && source.effect === "paint" === (l.effect === "paint");
  }
  function validateLinks(layers) {
    if (!layers.some((l) => l.follow)) return;
    const byId = new Map(layers.filter((l) => l.uid).map((l) => [l.uid, l]));
    for (const l of layers) if (l.follow) {
      const source = byId.get(l.follow.source);
      check(l !== source);
      if (!followable(l, source)) delete l.follow;
    }
    for (const l of layers) {
      let current = l, depth2 = 0;
      while (current.follow) {
        check(++depth2 <= 16);
        current = byId.get(current.follow.source);
      }
    }
  }
  function numeric(values, key) {
    return key === "amount" ? parseFloat(String(values.amount).replace(/,/g, "").replace(/^[^0-9.]*/, "")) : +values[key];
  }
  function stageTime(l, time, ctx) {
    const value = numeric(ctx.values, l.stages.field);
    if (!Number.isFinite(value)) return time;
    const row = l.stages.steps.findLast((r) => value >= r.min);
    if (!row) return time;
    const span = row.to - row.from, elapsed = Math.max(0, time - l.delay);
    let local = elapsed;
    if (row.mode === "loop") local = elapsed % span;
    if (row.mode === "pingpong") local = span - Math.abs(elapsed % (span * 2) - span);
    return Math.min((l.end > l.delay ? l.end : ctx.design.duration) - 1e-3, l.delay + Math.min(row.to - 1e-3, row.from + local));
  }
  function follow(pos, l, t, duration, cues, poseAt, depth2) {
    const ctx = cues.context, f = l.follow;
    if (!ctx || depth2 >= 16) return pos;
    ctx.byId ??= new Map(ctx.design.layers.filter((x2) => x2.uid).map((x2) => [x2.uid, x2]));
    const source = ctx.byId.get(f.source);
    if (!source) return pos;
    const end = source.end > source.delay ? source.end : duration;
    const at = f.hide ? t - f.lag : limit(t - f.lag, source.delay, end - 1e-3);
    const parent = poseAt(source, at, duration, cues, depth2 + 1);
    if (!parent) return f.hide ? null : pos;
    const k = f.weight / 100, x = parent.x + f.dx, y = parent.y + f.dy;
    if (f.mode === "aim") {
      const angle = Math.atan2(y - pos.y, x - pos.x) * 180 / Math.PI;
      pos.angle += k * angle;
    } else {
      const pin = f.mode === "pin";
      if (f.mode !== "y") pos.x += k * (x - (pin ? l.x : source.x));
      if (f.mode !== "x") pos.y += k * (y - (pin ? l.y : source.y));
      if (f.rotate) pos.angle += k * parent.angle;
    }
    if (f.scale) pos.scale *= 1 + k * (parent.scale - 1);
    if (f.opacity) pos.alpha *= 1 + k * (parent.alpha - 1);
    return pos;
  }
  function normalizeLayer(out, raw, duration = M.limits.duration) {
    relationships(out, raw, duration);
    if (raw.distance != null || raw.tracks?.distance) out.distance = limit(raw.distance, -100, 100, 0);
    if (!raw.drivers) return;
    check(Array.isArray(raw.drivers) && raw.drivers.length <= 16);
    const seen = /* @__PURE__ */ new Set();
    const list = [];
    for (const d of raw.drivers) {
      check(d && sources.includes(d.source) && Array.isArray(M.fields.get(d.target)) && !seen.has(d.target));
      const range = M.fields.get(d.target);
      if (d.target === "groupScale") out.groupScale = limit(out.groupScale, ...range, 100);
      if (d.target === "distance") out.distance ??= 0;
      if (typeof M.get(out, d.target) !== "number") continue;
      seen.add(d.target);
      list.push({
        target: d.target,
        source: d.source,
        index: Math.floor(limit(d.index, 0, d.source === "audio" ? M.limits.audio - 1 : 7, 0)),
        min: limit(d.min, ...range, 0),
        max: limit(d.max, ...range, 100),
        full: limit(d.full, 0.01, 1e9, 100)
      });
    }
    if (list.length) out.drivers = list;
  }
  function normalize(out, raw) {
    if (raw.dials != null) {
      check(Array.isArray(raw.dials) && raw.dials.length <= 8);
      out.dials = raw.dials.map((d) => ({ name: typeof d?.name === "string" ? d.name.slice(0, 36) : "", value: limit(d?.value, 0, 100, 50) }));
    }
    if (raw.lens) out.lens = { focus: limit(raw.lens.focus, -100, 100, 0), blur: limit(raw.lens.blur, 0, 30, 0) };
    const clips = [out.sound, ...out.audio || []], original = [raw.sound, ...raw.audio || []];
    clips.forEach((clip, i) => {
      const wave = original[i]?.wave;
      if (!wave || wave.id !== inputId(out, clip)) return;
      check(Array.isArray(wave.data) && wave.data.length <= fps * M.limits.duration && wave.data.length > 0);
      check(Number.isFinite(wave.seconds) && wave.seconds > 0 && wave.seconds <= M.limits.duration);
      check(wave.data.length === Math.ceil(fps * wave.seconds));
      clip.wave = { id: wave.id, seconds: wave.seconds, data: wave.data.map((v) => Math.round(limit(v, 0, 255))) };
    });
  }
  function envelope(buffer) {
    const seconds = Math.min(M.limits.duration, buffer.duration);
    const data = new Array(Math.ceil(seconds * fps)).fill(0);
    let peak = 1e-5;
    for (let j = 0; j < buffer.numberOfChannels; j++) {
      const samples = buffer.getChannelData(j), stride = buffer.sampleRate / fps;
      for (let i = 0; i < data.length; i++) {
        let mean = 0;
        const end = Math.min(samples.length, Math.ceil((i + 1) * stride));
        for (let n = Math.ceil(i * stride); n < end; n++) mean += samples[n] * samples[n];
        data[i] = Math.max(data[i], Math.sqrt(mean / stride));
        peak = Math.max(peak, data[i]);
      }
    }
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      previous = Math.max(previous * 0.68, data[i] / peak);
      data[i] = Math.round(255 * previous);
    }
    return { seconds, data };
  }
  function signal(d, ctx, t, ease) {
    const { design, values } = ctx;
    if (d.source === "dial") return (design.dials?.[d.index]?.value ?? 50) / 100;
    if (d.source !== "audio") {
      const value = d.source === "amount" ? parseFloat(String(values.amount).replace(/,/g, "").replace(/^[^0-9.]*/, "")) : values[d.source];
      return limit(+value / d.full, 0, 1);
    }
    const s = d.index ? design.audio?.[d.index - 1] : design.sound;
    if (!s?.wave || s.wave.id !== inputId(design, s)) return null;
    const { seconds, data } = s.wave;
    const rate = !s.asset && !s.source ? limit((ctx.original || design.duration) / design.duration, 0.25, 4) : 1;
    const local = (t - s.delay) * rate + (s.offset || 0);
    if (local < 0 || !s.loop && local >= seconds) return 0;
    const position = local % seconds * fps, i = Math.floor(position);
    const a = data[i] || 0, b = data[i + 1] ?? a;
    const remain = s.loop ? design.duration - t : Math.min(design.duration - t, (seconds - local) / rate);
    return (a + (b - a) * (position - i)) / 255 * M.gainAt(s, t, remain, ease);
  }
  function driven(l, t, ctx, ease) {
    let out = l;
    for (const d of l.drivers) {
      const input = signal(d, ctx, t, ease);
      if (input == null || !Array.isArray(M.fields.get(d.target))) continue;
      if (out === l) out = { ...l };
      const parts = d.target.split("."), key = parts.pop();
      let dest = out, source = l;
      for (const k of parts) {
        if (!source?.[k]) {
          dest = null;
          break;
        }
        if (dest[k] === source[k]) dest[k] = Array.isArray(source[k]) ? source[k].slice() : { ...source[k] };
        source = source[k];
        dest = dest[k];
      }
      if (!dest) continue;
      const value = d.min + (d.max - d.min) * input;
      dest[key] = key === "count" ? Math.round(value) : value;
    }
    return out;
  }
  function depth(p, l, t, ctx, frameAt) {
    const z = l.distance || 0, lens = ctx.design.lens;
    if (lens?.blur) p.defocus = Math.min(36, Math.abs(z - lens.focus) * lens.blur / 100);
    if (!z) return p;
    if (ctx.at !== t) {
      ctx.at = t;
      ctx.frame = frameAt(ctx.design.camera || {}, t);
    }
    const f = ctx.frame;
    if (!f) return p;
    const zoom = f.zoom / 100, parallax = Math.pow(2, z / 100) - 1;
    const relative = limit(1 + parallax * (1 - 1 / zoom), 0.05, 8, 1);
    const x = parallax * f.dx / zoom, y = parallax * f.dy / zoom, a = -f.turn * Math.PI / 180;
    const cx = l.inside && !l.brush ? l.w / 2 : 960, cy = l.inside && !l.brush ? l.h / 2 : 540;
    p.x = cx + (p.x - cx) * relative + x * Math.cos(a) - y * Math.sin(a);
    p.y = cy + (p.y - cy) * relative + x * Math.sin(a) + y * Math.cos(a);
    p.scale *= relative;
    return p;
  }
  return {
    sources,
    fields,
    normalizeLayer,
    normalize,
    driven,
    depth,
    inputId,
    envelope,
    signal,
    fps,
    stageSources,
    followModes,
    validateLinks,
    followable,
    stageTime,
    follow
  };
});
