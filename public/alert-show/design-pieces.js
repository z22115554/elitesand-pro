/* 可編輯的內建元件。以原本的 canvas 變換矩陣得到當下座標，保留進出場與鏡頭運動。 */
(function () {
  'use strict';
  const D = window.AlertDesign;
  // A replacement text sprite is laid out once, not measured for every frame of a live alert.
  function sprite(l, values) {
    const out = document.createElement('canvas');
    const scale = Math.min(1, 2048 / l.w, 1024 / l.h);
    out.width = Math.ceil(l.w * scale);
    out.height = Math.ceil(l.h * scale);
    const c = out.getContext('2d');
    c.scale(scale, scale);
    const family = l.fontAsset ? 'design-' + l.fontAsset.slice(0, 16) : l.font;
    const tokens = l.text.split(/(\{name\})/g).flatMap(part => {
      const name = part === '{name}';
      const s = name ? values.name : D.expand(part, values);
      return (l.wrap ? Array.from(s) : s.split(/(\n)/)).map(text => ({ name, text }));
    });
    const inset = l.outline / 2 + 1;
    const width = Math.max(1, l.w - inset * 2);
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = l.outline;
    c.strokeStyle = l.stroke;
    c.letterSpacing = l.spacing + 'px';
    function measure(size) {
      const rows = [];
      function row() { rows.push({ runs: [], width: 0, height: size }); }
      row();
      for (const { text, name } of tokens) {
        if (text === '\n') { row(); continue; }
        const height = size * (name ? l.nameSize / 100 : 1);
        const font = l.weight + ' ' + height + 'px "' + family + '",sans-serif';
        c.font = font;
        const advance = c.measureText(text).width;
        const last = rows.at(-1);
        if (l.wrap && last.width && last.width + advance > width) row();
        const line = rows.at(-1);
        line.runs.push({ text, font, name, advance });
        line.width += advance;
        line.height = Math.max(line.height, height);
      }
      const h = rows.reduce((sum, line) => sum + line.height * l.leading, 0);
      return { rows, h, fits: h <= l.h - inset * 2 && rows.every(line => line.width <= width) };
    }
    let lo = 1, hi = Math.round(l.size);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measure(mid).fits) lo = mid; else hi = mid - 1;
    }
    const { rows, h } = measure(lo);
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
        c.fillStyle = run.name ? l.accent : l.color;
        c.fillText(run.text, x, cy);
        x += run.advance;
      }
      y += line.height * l.leading;
    }
    return out;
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
    let time, measuring, boxes, references;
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
      const changed = part.angle || pos.x !== ref.x || pos.y !== ref.y || part.w !== ref.w || part.h !== ref.h ||
        pos.alpha !== 1 || pos.scale !== 1 || part.flipX || part.flipY || part.hue || part.brightness !== 100 || part.saturation !== 100;
      if (!image && !changed) return paint();
      const m = ctx.getTransform();
      ctx.save();
      seen.add(key);
      try {
        ctx.setTransform(1, 0, 0, 1, pos.x, pos.y);
        ctx.rotate(part.angle * Math.PI / 180);
        ctx.scale((part.flipX ? -1 : 1) * pos.scale * part.w / ref.w, (part.flipY ? -1 : 1) * pos.scale * part.h / ref.h);
        ctx.translate(-ref.x, -ref.y);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        const filters = [];
        if (pos.alpha < 1) filters.push('opacity(' + pos.alpha + ')');
        if (part.hue) filters.push('hue-rotate(' + part.hue + 'deg)');
        if (part.brightness !== 100) filters.push('brightness(' + part.brightness + '%)');
        if (part.saturation !== 100) filters.push('saturate(' + part.saturation + '%)');
        if (filters.length) ctx.filter = (ctx.filter === 'none' ? '' : ctx.filter + ' ') + filters.join(' ');
        if (!image) return paint();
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
    painter.changed = key => !!design.pieces[key];
    painter.replaced = key => art.has(design.pieces[key]);
    painter.measuring = () => measuring;
    // Inspect just the first editor still for this template. OBS never draws these samples.
    function render(draw, t, phase, original, inspect) {
      time = t;
      boxes = {};
      const prev = window.alertPiecePainter;
      if (still || Object.keys(design.pieces).length) window.alertPiecePainter = painter;
      try {
        if (still && inspect && !references) {
          references = {};
          measuring = true;
          for (const at of [0.8, 0.6, 0.36, 0.18, 0.91, 0.24, 0.51, 0.06]) {
            boxes = {};
            draw(at * original);
            for (const [key, box] of Object.entries(bounds(boxes))) {
              if (!references[key]) references[key] = { ...box, at };
            }
          }
          measuring = false;
          boxes = {};
        }
        draw(Math.min(original - 0.001, phase * original));
      } finally {
        measuring = false;
        window.alertPiecePainter = prev;
      }
    }
    return {
      render, set: (part, element) => art.set(part, element),
      text: part => art.set(part, sprite(part, values)),
      info: () => ({ boxes: bounds(boxes || {}), references }),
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
  window.AlertPieces = { create, animation };
})();
