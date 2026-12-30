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
    if (l.glow && (l.effect !== 'art' || l.icon === 'custom')) {
      const col = l.glowCycle ? 'hsl(' + Math.round(p.cycle * 360) + ',100%,62%)' : l.glowColor;
      const r = l.glow / 2;
      list.push('drop-shadow(' + r + 'px 0 0 ' + col + ')', 'drop-shadow(-' + r + 'px 0 0 ' + col + ')',
        'drop-shadow(0 0 ' + r + 'px ' + col + ')');
    }
    return list.join(' ');
  }
  const finishes = {
    gold: [[0, '#fff5ac'], [.18, '#fffef4'], [.43, '#ffd45d'], [.49, '#fff3a7'],
      [.51, '#d67b13'], [.72, '#ffb429'], [.92, '#ffe875'], [1, '#fff7c0']],
    ice: [[0, '#a4e9ff'], [.22, '#f3fdff'], [.47, '#fff'], [.51, '#9be7ff'],
      [.78, '#43b9ff'], [1, '#c2f6ff']],
    prism: [0, 35, 58, 130, 195, 270, 320].map((h, i) => [i / 6, 'hsl(' + h + ',100%,' + (i === 2 ? 58 : 60) + '%)']),
  };

  // One canvas per layer. Reflow only when the template changes. Counters reserve space
  // for their final digits so a new digit never causes a line break or a smaller font.
  function sprite(l, values, text = l.text) {
    const out = document.createElement('canvas');
    const c = out.getContext('2d');
    const family = F.family(l);
    const depth = l.depth || 0, dx = depth * 0.65, rim = l.rim || 0;
    const stroke = l.outline + rim * 2, inset = stroke / 2 + 1;
    const width = Math.max(1, l.w - inset * 2 - dx);
    const extent = { w: l.w, h: l.h };
    let source, layout, previous, attached, counters, x0, y0, rw, rh, pad;

    function typeset(template) {
      source = template;
      const pattern = l.countUp > 0 ? /(\{(?:name|viewers|count|months)\})/g : /(\{name\})/g;
      const tokens = template.split(pattern).flatMap(part => {
        const name = part === '{name}';
        const key = l.countUp > 0 && /^\{(viewers|count|months)\}$/.test(part) ? part.slice(1, -1) : '';
        if (key && Number.isInteger(values[key]) && values[key] > 1) {
          return [{ key, text: String(values[key]), name: false }];
        }
        const s = name ? values.name || '' : D.expand(part, values);
        return (l.wrap ? Array.from(s) : s.split(/(\n)/)).map(text => ({ name, text }));
      });
      c.letterSpacing = l.spacing + 'px';
      function measure(size) {
        const rows = [];
        let digits;
        function row() { rows.push({ runs: [], width: 0, limit: 0, height: size }); }
        row();
        for (const { text, name, key } of tokens) {
          if (text === '\n') { row(); continue; }
          const height = size * (name ? l.nameSize / 100 : 1);
          const font = F.weight(l) + ' ' + height + 'px ' + family;
          c.font = font;
          const advance = c.measureText(text).width;
          if (key && !digits) digits = Array.from('0123456789', ch => c.measureText(ch).width);
          const limit = key ? Math.max(advance, Math.max(...digits) * text.length) : advance;
          const last = rows.at(-1);
          if (l.wrap && last.limit && last.limit + limit > width) row();
          const line = rows.at(-1);
          line.runs.push({ text, font, name, advance, height, key, full: advance });
          line.width += advance;
          line.limit += limit;
          line.height = Math.max(line.height, height);
        }
        const h = rows.reduce((sum, line) => sum + line.height * l.leading, 0);
        return { rows, h, digits, fits: h + depth <= l.h - inset * 2 && rows.every(line => line.limit <= width) };
      }
      let lo = l.autoFit ? 1 : Math.round(l.size), hi = Math.round(l.size);
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(mid).fits) lo = mid; else hi = mid - 1;
      }
      layout = measure(lo);
      counters = [];
      for (const line of layout.rows) for (const run of line.runs) {
        run.bold = F.embolden(l, run.height);
        if (run.key) counters.push({ line, run });
      }
      const total = layout.h + depth + rim * 2;
      extent.h = Math.max(l.h, total);
      pad = Math.ceil(inset + l.shadow * 2 + lo * Math.max(1, l.nameSize / 100) * 0.23 + 6);
      const extra = Math.max(0, ...layout.rows.map(row => row.limit - width));
      x0 = -pad - (l.align === 'right' ? extra : l.align === 'center' ? extra / 2 : 0);
      y0 = -pad - Math.max(0, total - l.h) / 2;
      rw = l.w + extra + pad * 2;
      rh = extent.h + 2 * pad;
      const scale = Math.min(1, 3072 / rw, 1536 / rh);
      const w = Math.ceil(rw * scale), h = Math.ceil(rh * scale);
      if (out.width !== w) out.width = w;
      if (out.height !== h) out.height = h;
      c.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.letterSpacing = l.spacing + 'px';
      if (attached) positionCanvas();
      previous = null;
    }

    function positionCanvas() {
      Object.assign(out.style, { position: 'absolute', left: x0 + 'px', top: y0 + 'px',
        width: rw + 'px', height: rh + 'px' });
    }

    function updateText(p, changed) {
      let progress = 0;
      if (counters.length) {
        // A keyed percentage already includes the interpolation of the keyframe.
        const keyed = Number.isFinite(p.counter);
        const k = Math.max(0, Math.min(1, keyed ? p.counter / 100 : (p.elapsed || 0) / l.countUp));
        progress = keyed || !l.countCurve || l.countCurve === 'linear' ? k : Math.max(0, Math.min(1, D.ease(l.countCurve, k)));
      }
      let vars;
      for (const { line, run } of counters) {
        const target = values[run.key], n = 1 + Math.floor((target - 1) * progress);
        if (run.n !== n) {
          run.n = n;
          run.text = String(n);
          const advance = n === target ? run.full : Array.from(run.text).reduce((w, d) => w + layout.digits[d], 0);
          line.width += advance - run.advance;
          run.advance = advance;
          changed = true;
        }
      }
      if (!changed) return false;
      if (counters.length) {
        vars = { ...values };
        for (const { run } of counters) vars[run.key] = run.n;
      }
      out.textContent = D.expand(source, vars || values);
      extent.w = l.w + Math.max(0, ...layout.rows.map(row => row.width - width));
      let y = (l.h - depth - layout.h) / 2;
      for (const line of layout.rows) {
        let x = l.align === 'left' ? inset : l.align === 'right' ? l.w - dx - inset - line.width : (l.w - dx - line.width) / 2;
        for (const run of line.runs) { run.x = x; x += run.advance; }
        line.cy = y + line.height * l.leading / 2;
        y += line.height * l.leading;
      }
      return true;
    }

    // Draw each border behind the entire line, including adjacent wrapped glyphs.
    function edge(offset, width, color) {
      c.strokeStyle = color;
      for (const line of layout.rows) for (const run of line.runs) {
        c.font = run.font;
        // Synthetic bold extends past the glyph path. Leave the full white rim outside it.
        c.lineWidth = width + (rim ? run.bold : 0);
        c.strokeText(run.text, run.x + offset * 0.65, line.cy + offset);
      }
      c.shadowColor = 'transparent';
    }

    function draw(p = {}, base = text) {
      const template = p.caption || base;
      const changed = source !== template;
      if (changed) typeset(template);
      const color = p.fx === 'tint' ? p.tone || l.tone || l.color : p.fx === 'rainbow' ? Math.round((p.cycle || 0) * 90) : '';
      const finish = p.face || l.finish;
      const paintKey = finish + ':' + color;
      if (!updateText(p, changed) && previous === paintKey) return;
      previous = paintKey;
      c.clearRect(x0, y0, rw + 1, rh + 1);
      let gradient;
      if (p.fx === 'rainbow' && finish !== 'prism') {
        gradient = c.createLinearGradient(x0 + pad, 0, x0 + rw - pad, 0);
        for (let i = 0; i <= 10; i++) gradient.addColorStop(i / 10, 'hsl(' + (i * 36 + color * 4) + ',96%,67%)');
      }
      const stops = !gradient && p.fx !== 'tint' && finishes[finish];
      const shadow = l.shadow ? 'rgba(0,0,0,.85)' : 'transparent';
      c.shadowColor = shadow;
      c.shadowOffsetY = 4;
      c.shadowBlur = l.shadow;
      const layered = depth > 0 || rim > 0;
      if (layered) {
        const steps = Math.min(16, Math.ceil(depth / Math.max(1, Math.min(4, stroke / 3))));
        for (let i = steps; i > 0; i--) edge(depth * i / steps, Math.max(2 * depth / steps, stroke), l.stroke);
        if (l.outline) edge(0, stroke, l.stroke);
        if (rim) edge(0, rim * 2, '#ffffff');
      } else {
        c.lineWidth = l.outline;
        c.strokeStyle = l.stroke;
      }
      for (const line of layout.rows) {
        const cy = line.cy;
        let face, lastHeight;
        for (const run of line.runs) {
          const x = run.x;
          c.font = run.font;
          if (!layered) {
            c.shadowColor = shadow;
            if (l.outline) { c.strokeText(run.text, x, cy); c.shadowColor = 'transparent'; }
          }
          if (stops && run.height !== lastHeight) {
            lastHeight = run.height;
            face = c.createLinearGradient(0, cy - run.height * 0.44, 0, cy + run.height * 0.44);
            for (const [at, tone] of stops) {
              face.addColorStop(at, p.fx === 'rainbow' ? 'hsl(' + (at * 320 + color * 4) + ',100%,60%)' : tone);
            }
          }
          c.fillStyle = gradient || face || color || (run.name ? l.accent : l.color);
          if (run.bold) {
            c.save(); c.strokeStyle = c.fillStyle; c.lineWidth = run.bold;
            c.strokeText(run.text, x, cy); c.restore(); c.shadowColor = 'transparent';
          }
          c.fillText(run.text, x, cy);
        }
      }
    }
    function paint(ctx, x, y, w, h, p, base) {
      draw(p, base);
      const sx = w / l.w, sy = h / l.h;
      ctx.drawImage(out, x - w / 2 + x0 * sx, y - h / 2 + y0 * sy, rw * sx, rh * sy);
    }
    typeset(text);
    updateText({}, true);
    paint.extent = extent;
    paint.attach = box => {
      attached = true;
      positionCanvas();
      box.replaceChildren(out);
      return { draw, extent };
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
      let draw;
      return (ctx, x, y, w, h, pos, original) => {
        let text = part.originalText && original ? original : part.text;
        if (original && part.originalText && values.name && !text.includes('{name}')) text = text.replace(values.name, '{name}');
        if (!draw) draw = sprite(part, values, pos.caption || text);
        draw(ctx, x, y, w, h, pos, text);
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
