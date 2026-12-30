/* 可編輯的內建元件。以原本的 canvas 變換矩陣得到當下座標，保留進出場與鏡頭運動。 */
(function () {
  'use strict';
  const D = window.AlertDesign;
  const F = window.AlertFonts;
  // A color wash also works on white artwork, where a hue rotation alone has no effect.
  function filters(l, p) {
    const list = [];
    if (p.fx === 'cycle' || (p.fx === 'rainbow' && l.type !== 'text') ||
        (p.fx === 'tint' && l.type !== 'text')) {
      let degrees = p.cycle * 360;
      if (p.fx === 'tint') {
        const [r, g, b] = [1,3,5].map(i => parseInt(p.tone.slice(i, i + 2), 16));
        degrees = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI;
        if (r === g && g === b) list.push('grayscale(1)', 'brightness(' + r / 180 + ')');
      }
      if (!list.length) list.push('brightness(.76)', 'sepia(1)', 'saturate(7)', 'hue-rotate(' + (degrees - 42) + 'deg)');
    }
    if (p.hue) list.push('hue-rotate(' + p.hue + 'deg)');
    if (l.brightness != null && l.brightness !== 100) list.push('brightness(' + l.brightness + '%)');
    if (l.saturation != null && l.saturation !== 100) list.push('saturate(' + l.saturation + '%)');
    return list.join(' ');
  }
  // A replacement text sprite is laid out once, not measured for every frame of a live alert.
  function sprite(l, values, text = l.text) {
    const out = document.createElement('canvas');
    const c = out.getContext('2d');
    const family = F.family(l);
    const tokens = text.split(/(\{name\})/g).flatMap(part => {
      const name = part === '{name}';
      const s = name ? values.name : D.expand(part, values);
      return (l.wrap ? Array.from(s) : s.split(/(\n)/)).map(text => ({ name, text }));
    });
    const inset = l.outline / 2 + 1;
    const width = Math.max(1, l.w - inset * 2);
    c.letterSpacing = l.spacing + 'px';
    function measure(size) {
      const rows = [];
      function row() { rows.push({ runs: [], width: 0, height: size }); }
      row();
      for (const { text, name } of tokens) {
        if (text === '\n') { row(); continue; }
        const height = size * (name ? l.nameSize / 100 : 1);
        const font = F.weight(l) + ' ' + height + 'px ' + family;
        c.font = font;
        const advance = c.measureText(text).width;
        const last = rows.at(-1);
        if (l.wrap && last.width && last.width + advance > width) row();
        const line = rows.at(-1);
        line.runs.push({ text, font, name, advance, height });
        line.width += advance;
        line.height = Math.max(line.height, height);
      }
      const h = rows.reduce((sum, line) => sum + line.height * l.leading, 0);
      return { rows, h, fits: h <= l.h - inset * 2 && rows.every(line => line.width <= width) };
    }
    let lo = l.autoFit ? 1 : Math.round(l.size), hi = Math.round(l.size);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measure(mid).fits) lo = mid; else hi = mid - 1;
    }
    const { rows, h } = measure(lo);
    const pad = Math.ceil(inset + l.shadow * 2 + lo * Math.max(1, l.nameSize / 100) * 0.23 + 6);
    const extra = Math.max(0, ...rows.map(row => row.width - width));
    const x0 = -pad - (l.align === 'right' ? extra : l.align === 'center' ? extra / 2 : 0);
    const y0 = -pad - Math.max(0, h - l.h) / 2;
    const rw = l.w + extra + pad * 2, rh = Math.max(l.h, h) + 2 * pad;
    const scale = Math.min(1, 3072 / rw, 1536 / rh);
    out.width = Math.ceil(rw * scale);
    out.height = Math.ceil(rh * scale);
    c.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = l.outline;
    c.strokeStyle = l.stroke;
    c.letterSpacing = l.spacing + 'px';
    let previous;
    function draw(p) {
      const color = p.fx === 'tint' ? p.tone : p.fx === 'rainbow' ? Math.round(p.cycle * 90) : '';
      if (previous === color) return;
      previous = color;
      c.clearRect(x0, y0, rw + 1, rh + 1);
      let gradient;
      if (p.fx === 'rainbow') {
        gradient = c.createLinearGradient(x0 + pad, 0, x0 + rw - pad, 0);
        for (let i = 0; i <= 10; i++) gradient.addColorStop(i / 10, 'hsl(' + (i * 36 + color * 4) + ',96%,67%)');
      }
      let y = (l.h - h) / 2;
      for (const line of rows) {
        let x = l.align === 'left' ? inset : l.align === 'right' ? l.w - inset - line.width : (l.w - line.width) / 2;
        const cy = y + line.height * l.leading / 2;
        for (const run of line.runs) {
          c.font = run.font;
          c.shadowColor = l.shadow ? 'rgba(0,0,0,.85)' : 'transparent';
          c.shadowOffsetY = 4;
          c.shadowBlur = l.shadow;
          if (l.outline) { c.strokeText(run.text, x, cy); c.shadowColor = 'transparent'; }
          c.fillStyle = gradient || color || (run.name ? l.accent : l.color);
          const extraStroke = F.embolden(l, run.height);
          if (extraStroke) {
            c.save(); c.strokeStyle = c.fillStyle; c.lineWidth = extraStroke;
            c.strokeText(run.text, x, cy); c.restore(); c.shadowColor = 'transparent';
          }
          c.fillText(run.text, x, cy);
          x += run.advance;
        }
        y += line.height * l.leading;
      }
    }
    function paint(ctx, x, y, w, h, p) {
      draw(p);
      const sx = w / l.w, sy = h / l.h;
      ctx.drawImage(out, x - w / 2 + x0 * sx, y - h / 2 + y0 * sy, rw * sx, rh * sy);
    }
    paint.extent = { w: l.w + extra, h: Math.max(l.h, h) };
    // Standalone layers use the very same glyphs, outline and gradient as a built-in title.
    paint.attach = box => {
      Object.assign(out.style, { position: 'absolute', left: x0 + 'px', top: y0 + 'px',
        width: rw + 'px', height: rh + 'px' });
      out.textContent = D.expand(text, values);
      box.replaceChildren(out);
      return { draw, extent: paint.extent };
    };
    return paint;
  }

  function rect(ctx, x, y, w, h) {
    const m = ctx.getTransform();
    const cx = m.a * x + m.c * y + m.e, cy = m.b * x + m.d * y + m.f;
    const rx = (Math.abs(m.a * w) + Math.abs(m.c * h)) / 2;
    const ry = (Math.abs(m.b * w) + Math.abs(m.d * h)) / 2;
    if (!(rx > 1 && ry > 1 && cx + rx > 0 && cx - rx < 1920 && cy + ry > 0 && cy - ry < 1080)) return null;
    return { left: Math.max(0, cx - rx), right: Math.min(1920, cx + rx),
      top: Math.max(0, cy - ry), bottom: Math.min(1080, cy + ry) };
  }
  function union(a, b) {
    if (!a) return b;
    return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
      right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
  }
  function bounds(raw) {
    const out = {};
    for (const [key, b] of Object.entries(raw)) {
      out[key] = { x: Math.round((b.left + b.right) / 2), y: Math.round((b.top + b.bottom) / 2),
        w: Math.max(12, Math.round(b.right - b.left)), h: Math.max(12, Math.round(b.bottom - b.top)) };
    }
    return out;
  }

  function create(design, values, positionAt, still) {
    const art = new Map();
    let time, measuring, boxes, references, labels = {};
    function textArt(part) {
      let last, draw;
      return (ctx, x, y, w, h, pos, original) => {
        let text = part.originalText && original ? original : part.text;
        if (original && part.originalText && values.name && !text.includes('{name}')) text = text.replace(values.name, '{name}');
        if (!draw || text !== last) {
          last = text;
          draw = sprite(part, values, text);
        }
        draw(ctx, x, y, w, h, pos);
        if (still) art.get(part).extent = draw.extent;
      };
    }
    const seen = new Set();
    function painter(ctx, key, x, y, w, h, paint) {
      if (still) {
        const b = rect(ctx, x, y, w, h);
        if (b) boxes[key] = union(boxes[key], b);
      }
      const part = design.pieces[key];
      if (measuring || !part || seen.has(key)) return paint();
      const pos = positionAt(part, time, design.duration);
      if (!pos) return;
      const { ref } = part, image = art.get(part);
      const filter = filters(part, pos);
      const changed = pos.angle || pos.x !== ref.x || pos.y !== ref.y || part.w !== ref.w || part.h !== ref.h ||
        pos.alpha !== 1 || pos.scale !== 1 || part.flipX || part.flipY || filter;
      if (!image && !changed) return paint();
      const m = ctx.getTransform();
      ctx.save();
      seen.add(key);
      try {
        ctx.setTransform(1, 0, 0, 1, pos.x, pos.y);
        ctx.rotate((pos.angle || 0) * Math.PI / 180);
        ctx.scale((part.flipX ? -1 : 1) * pos.scale * part.w / ref.w, (part.flipY ? -1 : 1) * pos.scale * part.h / ref.h);
        ctx.translate(-ref.x, -ref.y);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        const fx = (pos.alpha < 1 ? 'opacity(' + pos.alpha + ') ' : '') + filter;
        if (fx) ctx.filter = (ctx.filter === 'none' ? '' : ctx.filter + ' ') + fx;
        if (!image) return paint();
        if (typeof image === 'function') return image(ctx, x, y, w, h, pos, labels[key]);
        const iw = image.videoWidth || image.naturalWidth || image.width, ih = image.videoHeight || image.naturalHeight || image.height;
        if (!iw || !ih) return;
        if (part.lock && part.type !== 'text') {
          const s = Math.min(w / iw, h / ih);
          w = iw * s; h = ih * s;
        }
        ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
      } finally {
        seen.delete(key);
        ctx.restore();
      }
    }
    painter.label = (key, text) => { labels[key] = String(text); };
    painter.changed = key => !!design.pieces[key];
    painter.replaced = key => art.has(design.pieces[key]);
    painter.measuring = () => measuring;
    // Inspect just the first editor still for this template. OBS never draws these samples.
    function render(draw, t, phase, original, inspect) {
      time = t;
      boxes = {};
      labels = {};
      const prev = window.alertPiecePainter;
      if (still || Object.keys(design.pieces).length) window.alertPiecePainter = painter;
      try {
        if (still && inspect && !references) {
          references = {};
          measuring = true;
          const samples = [0.8, 0.6, 0.36, 0.51, 0.18, 0.91, 0.24, 0.06];
          if (design.tier === 'r4' && design.variant < 2) samples.push(0.03, 0.445, 0.412, 0.115);
          for (const at of samples) {
            boxes = {};
            draw(at * original);
            for (const [key, box] of Object.entries(bounds(boxes))) {
              if (!references[key]) references[key] = { ...box, at };
            }
          }
          measuring = false;
          boxes = {};
          labels = {};
        }
        draw(Math.min(original - 0.001, phase * original));
      } finally {
        measuring = false;
        window.alertPiecePainter = prev;
      }
    }
    return {
      render, set: (part, element) => art.set(part, element),
      text: part => art.set(part, textArt(part)),
      card: part => art.get(part),
      extent: part => art.get(part)?.extent,
      info: () => ({ boxes: bounds(boxes || {}), references, labels }),
    };
  }
  // drawImage(img) only paints an animated image's poster. Keep a single decoded
  // frame ahead of the stage clock instead of retaining every uncompressed frame.
  async function animation(data, type, motion, onStop, fail) {
    const decoder = new ImageDecoder({ data, type, preferAnimation: true });
    let next, stopped = false;
    function stop() {
      if (stopped) return;
      stopped = true;
      next?.close();
      next = null;
      decoder.close();
    }
    onStop(stop);
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      if (!track?.animated || track.frameCount < 2) { stop(); return null; }
      const { frameCount, repetitionCount } = track;
      const { image } = await decoder.decode({ frameIndex: 0 });
      if (stopped) { image.close(); return null; }
      const canvas = document.createElement('canvas');
      canvas.width = image.displayWidth;
      canvas.height = image.displayHeight;
      canvas.alertFrame = 0;
      const ctx = canvas.getContext('2d');
      ctx.globalCompositeOperation = 'copy';
      const cycles = motion.loop ? Infinity : motion.repeat > 1 ? motion.repeat : (repetitionCount || 0) + 1;
      let index = 0, due = 0;
      function paint(frame) {
        try {
          ctx.drawImage(frame, 0, 0);
          canvas.alertFrame++;
          due += Math.max(0.01, (frame.duration || 100000) / 1e6);
        } finally { frame.close(); }
        if (++index >= cycles * frameCount) { stop(); return; }
        decoder.decode({ frameIndex: index % frameCount }).then(({ image }) => {
          if (stopped) image.close(); else next = image;
        }).catch(error => { if (!stopped) { stop(); fail(error); } });
      }
      paint(image);
      return { canvas, tick(t) {
        if (next && (t - motion.delay) * motion.speed >= due) {
          const frame = next;
          next = null;
          paint(frame);
        }
      } };
    } catch (error) { stop(); throw error; }
  }
  window.AlertPieces = { create, animation, filters, sprite };
})();
