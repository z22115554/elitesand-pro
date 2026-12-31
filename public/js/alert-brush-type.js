/* Independent text and sign brushes. The application supplies a layer clock
   and a beat signal. Only the stage invokes the engine drawing primitives. */
(function (factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else window.AlertBrushType = factory();
})(function () {
  'use strict';

  const ink = { finish: ['solid', 'rainbow', 'gold'], color: '#ffffff', stroke: '#1a0838' };
  const typography = { family: '', weight: [0, 0, 900, 1] };
  const type = {
    font: ['auto', 'display', 'heavy', 'dela'], ...typography, size: [150, 8, 320, 1],
    scale: [1, 0.01, 12, 0.01], angle: [0, -360, 360, 0.01],
    depth: [8, 0, 36, 1], maxWidth: [0, 0, 3840, 1],
  };
  const enter = { span: [0.18, 0, 60, 0.01], big: [2.2, 0, 8, 0.01] };
  const slide = { span: [0, 0, 60, 0.01], offsetX: [0, -3840, 3840, 1], offsetY: [0, -2160, 2160, 1], angle: type.angle };
  const beat = { perBeat: [0, -2, 2, 0.01], pulse: [0, 0, 1, 0.01] };
  const specs = {
    word: {
      w: 640, h: 200,
      params: {
        text: '{name}', ...type, ...ink, entry: ['pop', 'onBeat', 'sweep', 'still'], ...enter,
        fromPct: [0, 0, 100, 1], toPct: [100, 0, 100, 1],
        perBeat: beat.perBeat, swing: [0, 0, 0.5, 0.01], frequency: [6, 0, 80, 0.1], build: false,
        steps: { rows: { text: '', ...ink }, max: 32 },
      },
    },
    counter: {
      w: 580, h: 220,
      params: {
        target: '{count}', prefix: '', suffix: '', startValue: [0, -99999999, 99999999, 1],
        minimum: [0, -99999999, 99999999, 1], span: [1, 0, 60, 0.01],
        curve: ['linear', 'powerIn', 'powerOut', 'smooth'], power: [2, 0.1, 10, 0.1],
        ...type, ...ink, padding: [60, 0, 600, 1], ...beat, countingScale: [1, 0, 4, 0.01],
        bounce: [0, 0, 4, 0.01], settle: [0, 0, 4, 0.01], decay: [8, 0, 60, 0.1],
        steps: { rows: ink, max: 32 },
      },
    },
    label: {
      w: 700, h: 120,
      params: {
        text: '{name}', kind: ['fit', 'ink'], font: ['heavy', 'display', 'dela'], ...typography,
        size: [64, 8, 320, 1], maxWidth: [700, 0, 3840, 1], color: ink.color, stroke: ink.stroke,
        lineWidth: [0, 0, 80, 0.1], ...slide,
      },
    },
    plate: {
      w: 800, h: 100,
      params: {
        width: [800, 1, 3840, 1], height: [100, 1, 2160, 1],
        color: '#1a0838', accent: '#ffe14a', thickness: [6, 0, 80, 0.1], ...slide,
      },
    },
    headline: {
      w: 940, h: 255,
      params: {
        text: '{name}', ...typography, palette: ['gold', 'rainbow', 'red', 'blue', 'sky', 'green', 'premium'],
        maxWidth: [980, 1, 3840, 1], scale: type.scale, angle: type.angle, depth: type.depth,
        ...enter, pulse: beat.pulse,
      },
    },
    seal: {
      w: 388, h: 140,
      params: {
        part: ['both', 'rim', 'letters'], text: '{name}', ...typography, size: [70, 8, 240, 1],
        finish: ink.finish, color: '#ffffff', background: '#1a0838', edge: '#ffffff',
        scale: type.scale, angle: type.angle, tilt: [0, 0, 180, 0.01], frequency: [4, 0, 80, 0.1],
        ...enter, pulse: beat.pulse,
      },
    },
  };
  const defaults = {};
  for (const [id, spec] of Object.entries(specs)) {
    defaults[id] = Object.fromEntries(Object.entries(spec.params).map(([key, field]) =>
      [key, Array.isArray(field) ? field[0] : field.rows ? [] : field]));
  }

  const rad = angle => angle * Math.PI / 180;
  // The highlight, outline width and cached stroke surface used by wordV2
  // are calibrated to this size. Scale the complete glyph to keep them aligned.
  const wordSize = 150;
  const progress = (m, span) => span > 0 ? lin(m, 0, span) : m < 0 ? 0 : 1;
  // Show the initial scale on the first active frame. The title primitive
  // otherwise treats exactly zero as a request to hide the entire layer.
  const popProgress = (m, span) => m < 0 ? 0 : Math.max(Number.EPSILON, progress(m, span));

  function expanded(env, template) {
    const text = env.expand(template);
    return text.length > 1000 ? text.slice(0, 1000).replace(/[\uD800-\uDBFF]$/, '') : text;
  }

  function customFont(name, resolved) {
    // AlertFonts.family returns a quoted CSS font stack for an uploaded
    // or resolved system font. A name entered in the GUI is one family.
    if (resolved && /^(?:["']|monospace$|sans-serif$|serif$)/.test(resolved)) return resolved;
    const family = (resolved || name || '').trim();
    if (!family || family === 'monospace') return family;
    return '"' + family.replace(/[\x00-\x1f\x7f]/g, '').replace(/["\\]/g, '\\$&') + '"';
  }

  function builtin(kind, size, text) {
    if (kind === 'headline') return titleFont(text);
    if (kind === 'auto') kind = curLang() === 'zh-TW' && DELA_MISSING.test(text) ? 'heavy' : 'display';
    if (kind === 'heavy') return "900 " + size + "px 'Noto Sans TC'";
    return size + "px 'Dela Gothic One'" + (kind === 'dela' ? '' : ", 'Noto Sans TC'");
  }

  // Brush weights are independent of the layer's own type controls and can be
  // animated. Resolve the registered faces once, not once per weight or frame.
  const ranges = new Map(), outlines = new Map();
  let fontCount = -1;
  function invalidateFonts() {
    ranges.clear();
    outlines.clear();
    fontCount = document.fonts?.size;
  }
  if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', invalidateFonts);

  function weightRanges(stack) {
    if (fontCount !== document.fonts?.size) invalidateFonts();
    const first = stack.match(/^(?:"((?:\\.|[^"\\])*)"|'([^']*)'|([^,]*))/);
    const name = (first[1] || first[2] || first[3] || '').replace(/\\(.)/g, '$1').trim().toLowerCase();
    if (ranges.has(name)) return ranges.get(name);
    const loaded = [...(document.fonts || [])].filter(f =>
      f.status !== 'error' && f.family.replace(/^["']|["']$/g, '').toLowerCase() === name);
    const normal = loaded.filter(f => f.style === 'normal');
    const options = (normal.length ? normal : loaded).map(f => {
      const [lo, hi = lo] = f.weight.split(' ').map(v => v === 'bold' ? 700 : Number(v) || 400);
      return [lo, hi];
    });
    if (ranges.size >= 128) ranges.clear();
    ranges.set(name, options);
    return options;
  }

  function lettering(p, text, size, kind = p.font) {
    const face = p.family ? size + 'px ' + p.family : builtin(kind, size, text);
    if (!p.weight) return { face, bold: 0 };
    const css = canvasFontStack(face), stack = css.slice(css.indexOf('px ') + 3);
    const available = weightRanges(stack);
    // System-only fonts aren't enumerated by document.fonts. Use their
    // normal/bold faces as anchors, as in AlertFonts.embolden.
    const weights = available.map(([lo, hi]) => Math.max(lo, Math.min(hi, p.weight)));
    if (!weights.length) weights.push(400, 700);
    const lighter = weights.filter(w => w <= p.weight);
    const actual = lighter.length ? Math.max(...lighter) : Math.min(...weights);
    const fixedBold = actual > 400 && available.length && available.every(([lo, hi]) => lo === actual && hi === lo);
    const bold = fixedBold ? Math.max(0, p.weight - 400) * size * 0.00007 : Math.max(0, p.weight - actual) * size * 0.00012;
    return { face: actual + ' ' + size + 'px ' + face.slice(face.indexOf('px ') + 3), bold };
  }

  function reinforce(ctx, text, bold, paint, y = 0) {
    if (!bold) return;
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = paint;
    ctx.lineWidth = bold;
    ctx.strokeText(text, 0, y);
  }

  function impactText(ctx, text, env, k, { face, bold }, opts) {
    if (!bold) return wordV2(ctx, text, env.x, env.y, k, { ...opts, font: face, box: false });
    // Enlarge both outlines by the same amount as the ink so the white
    // rim remains legible, including on white lettering.
    ctx.font = face;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const width = ctx.measureText(text).width + bold;
    const fit = opts.maxW ? Math.min(1, opts.maxW / ((width + 50) * opts.s)) : 1;
    const pop = opts.pop === false ? 1 : slamK(k, opts.big, 1.6);
    const s = opts.s * fit * pop * (1 + (opts.beat || 0));
    ctx.translate(env.x, env.y);
    ctx.rotate(opts.rot);
    ctx.scale(s, s);
    function outline(c) {
      c.font = face;
      c.lineWidth = 40 + bold;
      c.strokeStyle = opts.stroke;
      for (let i = Math.floor(opts.depth); i >= 0; i--) c.strokeText(text, i * 1.3, i * 2);
      reinforce(c, text, 12 + bold, '#fff');
    }
    // strokeLayer skips the first occurrence of a changing number.
    const ratio = Math.min(3, Math.max(1, opts.s * fit)) * 1.1;
    const key = JSON.stringify(['brush', curLang(), text, face, bold, opts.stroke, opts.depth, ratio.toFixed(2)]);
    const layer = width * ratio < 3600 && strokeLayer(key, width + 200, 410, ratio, outline);
    if (layer) strokeLayerDraw(ctx, layer);
    else outline(ctx);
    reinforce(ctx, text, bold, opts.fill);
    ctx.fillStyle = opts.fill;
    ctx.fillText(text, 0, 0);
    ctx.beginPath();
    ctx.rect(-2000, -95, 4000, 80);
    ctx.clip();
    ctx.globalAlpha *= 0.3;
    ctx.fillStyle = '#fff';
    ctx.fillText(text, 0, 0);
  }

  function fill(ctx, p, t, half) {
    if (p.finish === 'gold') return goldFill(ctx);
    if (p.finish === 'rainbow') return rainbowFill(ctx, -half, half, t);
    return p.color;
  }

  function step(p, level) {
    if (level < 1 || !p.steps.length) return p;
    const row = p.steps[Math.min(level, p.steps.length) - 1];
    return { ...p, ...row, text: row.text || p.text };
  }

  function word(ctx, p, env) {
    const { t, m, level, last } = env;
    let k = progress(m, p.span);
    if (p.entry === 'still') k = 1;
    if (p.entry === 'onBeat') k = level > 0 ? progress(t - last, p.span) : 0;
    if (p.entry === 'sweep') {
      const a = p.fromPct / 100, b = p.toPct / 100;
      k = a < b ? lin(eio(k), a, b) : Number(eio(k) >= a);
    }
    if (k <= 0) return;
    const style = step(p, level), text = expanded(env, style.text);
    const scale = (p.scale + level * p.perBeat) * (p.size / wordSize);
    const beat = Math.sin(t * p.frequency) * p.swing * (p.build ? level : 1);
    if (!text || scale <= 0 || beat <= -1) return;
    impactText(ctx, text, env, k, lettering(p, text, wordSize), {
      maxW: p.maxWidth, s: scale,
      fill: fill(ctx, style, t, 70), stroke: style.stroke, depth: p.depth, rot: rad(p.angle),
      beat, big: p.big,
    });
  }

  function counter(ctx, p, env) {
    const { t, m, pk, level, last } = env;
    if (m < 0) return;
    const target = expanded(env, p.target).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    const total = Math.round(Math.max(-99999999, Math.min(99999999, target ? Number(target[0]) : 0)));
    let k = progress(m, p.span);
    if (p.curve === 'powerIn') k = Math.pow(k, p.power);
    if (p.curve === 'powerOut') k = 1 - Math.pow(1 - k, p.power);
    if (p.curve === 'smooth') k = eio(k);
    const value = Math.max(p.minimum, Math.round(p.startValue + (total - p.startValue) * k));
    const before = expanded(env, p.prefix), after = expanded(env, p.suffix);
    const text = before + value + after, letters = lettering(p, text, wordSize);
    const style = step(p, level);
    let scale = p.scale + level * p.perBeat;
    if (level) scale += Math.exp(-(t - last) * p.decay) * p.bounce;
    scale *= p.size / wordSize;
    if (p.maxWidth) {
      // Reserve room for the final string, so crossing a digit boundary
      // never changes the scale of a running counter.
      ctx.save();
      ctx.font = letters.face;
      const width = ctx.measureText(before + total + after).width + p.padding + letters.bold;
      ctx.restore();
      scale = Math.min(scale, p.maxWidth / width);
    }
    // Subtracting the origin can place an exact keyframe a fraction early.
    const age = Math.abs(m - p.span) < 1e-9 ? 0 : m - p.span;
    scale *= age < 0 ? p.countingScale : 1 + Math.exp(-age * p.decay) * p.settle + pk * p.pulse;
    if (scale <= 0) return;
    impactText(ctx, text, env, 1, letters, {
      pop: false, s: scale, fill: fill(ctx, style, t, 70),
      stroke: style.stroke, rot: rad(p.angle), depth: p.depth,
    });
  }

  function slideIn(ctx, p, env) {
    const a = eo(progress(env.m, p.span));
    if (a <= 0) return false;
    ctx.globalAlpha *= a;
    ctx.translate(env.x + (1 - a) * p.offsetX, env.y + (1 - a) * p.offsetY);
    ctx.rotate(rad(p.angle));
    return true;
  }

  function label(ctx, p, env) {
    const text = expanded(env, p.text);
    if (!text || !slideIn(ctx, p, env)) return;
    const { face, bold } = lettering(p, text, p.size);
    if (p.kind === 'ink' && !p.family && !p.weight && !p.lineWidth) {
      if (p.maxWidth) {
        ctx.font = face;
        const s = Math.min(1, p.maxWidth / ctx.measureText(text).width);
        ctx.scale(s, s);
      }
      const heavy = p.font === 'heavy';
      inkText(ctx, text, 0, 0, p.size, p.color, p.stroke, heavy ? 'Noto Sans TC' : 'Dela Gothic One', heavy ? 900 : 400);
    } else {
      const line = p.lineWidth || (p.kind === 'ink' ? p.size * 0.22 : 0);
      fitText(ctx, text, 0, 0, p.maxWidth || Infinity, face, p.color, line ? p.stroke : null, line + bold, 'center');
      if (bold) {
        ctx.font = face;
        const s = p.maxWidth ? Math.min(1, p.maxWidth / ctx.measureText(text).width) : 1;
        ctx.scale(s, s);
        reinforce(ctx, text, bold, p.color);
      }
    }
  }

  function plate(ctx, p, env) {
    if (!slideIn(ctx, p, env)) return;
    // A slanted strip, in local artwork coordinates around its anchor.
    ctx.scale(p.width / 880, p.height / 104);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(-430, -44);
    ctx.lineTo(440, -52);
    ctx.lineTo(424, 46);
    ctx.lineTo(-446, 52);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.fillRect(-438, 44, 860, p.thickness);
  }

  // A separate, size-bounded stamp for custom lettering. Neither its
  // measurements nor its outlines ever enter the engine's title caches.
  function titleStamp(p, text, face, bold, metrics) {
    if (fontCount !== document.fonts?.size) invalidateFonts();
    const key = JSON.stringify([curLang(), text, face, bold, metrics.width, p.palette, p.depth]);
    const cached = outlines.get(key);
    if (cached) return cached;
    const pad = 122 + p.depth * 2.2 + bold;
    const w = 2 * (pad + Math.max(metrics.width / 2, metrics.actualBoundingBoxLeft || 0, metrics.actualBoundingBoxRight || 0));
    const h = 2 * (pad + Math.max(120, metrics.actualBoundingBoxAscent || 0, metrics.actualBoundingBoxDescent || 0));
    const ratio = Math.min(1.25, 3200 / w, 960 / h, Math.sqrt(1600000 / (w * h)));
    const sheet = mk(Math.ceil(w * ratio), Math.ceil(h * ratio)), pen = sheet.getContext('2d');
    pen.setTransform(ratio, 0, 0, ratio, sheet.width / 2, sheet.height / 2);
    pen.font = face;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    function trace(width, color, step = 0) {
      pen.strokeStyle = color;
      pen.lineWidth = width + bold;
      pen.strokeText(text, step * 1.4, step * 2.2);
    }
    const edges = EXT[p.palette];
    for (let i = Math.floor(p.depth); i >= 1; i--) trace(56, edges[i % 2], i);
    pen.shadowColor = PAL[p.palette].glow;
    pen.shadowBlur = 40 * ratio;
    trace(56, '#1a0838');
    pen.shadowBlur = 0;
    const trim = pen.createLinearGradient(0, -110, 0, 110);
    trim.addColorStop(0, '#fff6c0');
    trim.addColorStop(0.45, '#ffb21a');
    trim.addColorStop(0.55, '#c76a00');
    trim.addColorStop(1, '#ffe27a');
    trace(34, trim);
    trace(10, '#fff');
    const stamp = { sheet, w: sheet.width / ratio, h: sheet.height / ratio };
    if (outlines.size >= 4) outlines.delete(outlines.keys().next().value);
    outlines.set(key, stamp);
    return stamp;
  }

  function customHeadline(ctx, p, env, text, k) {
    const { face, bold } = lettering(p, text, 200, 'headline');
    ctx.font = face;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const metrics = ctx.measureText(text), width = metrics.width + bold;
    const fit = Math.min(p.scale, p.maxWidth / (width + 70));
    const s = fit * slamK(k, p.big) * (1 + env.pk * p.pulse);
    ctx.translate(env.x, env.y);
    ctx.rotate(rad(p.angle));
    ctx.scale(s, s);
    if (width <= 4600) {
      const { sheet, w, h } = titleStamp(p, text, face, bold, metrics);
      ctx.drawImage(sheet, -w / 2, -h / 2, w, h);
    }
    ctx.fillStyle = palFill(ctx, -95, 95, env.t, PAL[p.palette]);
    reinforce(ctx, text, bold, ctx.fillStyle);
    ctx.fillText(text, 0, 0);
    if (width > 4600) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-width / 2 - 80, -120, width + 160, 95);
    ctx.clip();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = '#fff';
    ctx.fillText(text, 0, 0);
    ctx.restore();
    const phase = (env.elapsed * 0.9) % 1.6;
    if (phase > 0 && phase < 1) {
      const x = (phase - 0.5) * (width + 240);
      const shine = ctx.createLinearGradient(x - 120, 0, x + 120, 0);
      shine.addColorStop(0, '#ffffff00');
      shine.addColorStop(0.5, '#ffffffd9');
      shine.addColorStop(1, '#ffffff00');
      ctx.fillStyle = shine;
      ctx.fillText(text, 0, 0);
    }
  }

  function headline(ctx, p, env) {
    const k = popProgress(env.m, p.span);
    if (!k) return;
    const text = expanded(env, p.text);
    if (!text) return;
    if (p.family || p.weight) return customHeadline(ctx, p, env, text, k);
    // The engine's title cache keys the current lettering and palette.
    // Temporarily supply those two fields only, never the active scene ID.
    const previous = CFG, fit = _titleNoFit;
    CFG = { title: text, pal: p.palette };
    try {
      const width = titleW(text);
      if (width > 4600) {
        // Avoid allocating a giant offscreen outline for pasted paragraphs.
        ctx.translate(env.x, env.y);
        ctx.rotate(rad(p.angle));
        const s = Math.min(p.scale, p.maxWidth / (width + 70)) * slamK(k, p.big) * (1 + env.pk * p.pulse);
        ctx.scale(s, s);
        fitText(ctx, text, 0, 0, width, titleFont(text), palFill(ctx, -95, 95, env.t, PAL[p.palette]), null, 0, 'center');
      } else {
        heroTitle(ctx, env.t, env.x, env.y, k, {
          maxW: p.maxWidth, s: p.scale, rot: rad(p.angle), depth: p.depth, big: p.big,
          pk: env.pk * p.pulse / 0.06,
        });
      }
    } finally {
      CFG = previous;
      _titleNoFit = fit;
    }
  }

  function seal(ctx, p, env) {
    const k = popProgress(env.m, p.span);
    if (!k) return;
    const s = p.scale * slamK(k, p.big, 1.6) * (1 + env.pk * p.pulse);
    ctx.translate(env.x, env.y);
    ctx.rotate(rad(p.angle) + Math.sin(env.t * p.frequency) * rad(p.tilt));
    ctx.scale(s, s);
    if (p.part !== 'letters') {
      const gold = ctx.createLinearGradient(0, -70, 0, 70);
      gold.addColorStop(0, '#fff6c0');
      gold.addColorStop(0.5, '#ffb21a');
      gold.addColorStop(1, '#a86400');
      ctx.shadowColor = '#ffdc64';
      ctx.shadowBlur = 40;
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.roundRect(-190, -66, 380, 132, 30);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 8;
      ctx.strokeStyle = p.edge;
      ctx.stroke();
      ctx.fillStyle = p.background;
      ctx.beginPath();
      ctx.roundRect(-166, -44, 332, 88, 20);
      ctx.fill();
    }
    if (p.part !== 'rim') {
      const text = expanded(env, p.text);
      const { face, bold } = lettering(p, text, p.size, 'dela');
      ctx.font = face;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fill(ctx, p, env.t, 30);
      const width = ctx.measureText(text).width + bold;
      if (width > 320) ctx.scale(320 / width, 1);
      reinforce(ctx, text, bold, ctx.fillStyle, 4);
      ctx.fillText(text, 0, 4);
    }
  }

  const tools = { word, counter, label, plate, headline, seal };
  function draw(ctx, id, params, env) {
    if (!Object.hasOwn(tools, id)) return;
    const p = { ...defaults[id], ...params };
    if ('family' in p) p.family = customFont(p.family, env.family);
    ctx.save();
    try { tools[id](ctx, p, env); }
    finally { ctx.restore(); }
  }
  return { specs, draw };
});
