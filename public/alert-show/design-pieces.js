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
    if (p.defocus) list.push('blur('+p.defocus+'px)');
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
  let segmenter;
  function graphemes(s) {
    if (typeof Intl.Segmenter !== 'function') return Array.from(s);
    segmenter ||= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(s), item => item.segment);
  }
  function sprite(layer, values, text = layer.text, pixelLimit = Infinity) {
    const out = document.createElement('canvas');
    const c = out.getContext('2d');
    let l = layer, family, depth, dx, rim, stroke, inset, width, layoutKey, boxKey, glyphCount;
    const extent = { w: l.w, h: l.h };
    let source, layout, previous, attached, counters, x0, y0, rw, rh, pad, tokens, tokenKey;

    function metrics() {
      return [l.w,l.h,Math.round(l.size),l.nameSize,l.weight,l.spacing,l.leading,l.align,l.autoFit,l.wrap,
        l.outline,l.rim,l.depth,l.font,l.systemFont,l.systemFontId,l.fontAsset,!!l.letters,l.countUp>0].join('/');
    }
    function tokenize(template) {
      const pattern = l.countUp > 0 ? D.Events.counterParts : /(\{name\})/g;
      return template.split(pattern).flatMap(part => {
        const name = part === '{name}';
        const key = l.countUp > 0 && D.Events.counters.test(part) ? part.slice(1, -1) : '';
        const sequence = key && D.Events.counter(values[key]);
        if (sequence) return [{ key, text: sequence.text, sequence, name:false }];
        const s = name ? values.name || '' : D.expand(part, values);
        const chunks = l.letters || l.wrap ? graphemes(s) : s.split(/(\n)/);
        const parts=chunks.map(text => ({ name, text }));
        if(l.wrap){
          // Prefer spaces in Latin and Korean captions. Keep the individual
          // glyphs for letter animation and for words wider than the frame.
          for(let i=0;i<parts.length;){
            if(/\s/u.test(parts[i].text)){i++;continue;}
            const start=i;
            while(i<parts.length&&!/\s/u.test(parts[i].text))i++;
            if(i-start>1){
              const word=chunks.slice(start,i).join('');
              if(/[\p{Script=Latin}\p{Script=Hangul}]/u.test(word)&&
                  !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)){
                parts[start].word=chunks.slice(start,i);
              }
            }
          }
        }
        return parts;
      });
    }

    function typeset(template) {
      const signature = [l.wrap,!!l.letters,l.countUp>0].join('/');
      if (template !== source || tokenKey !== signature) {
        tokenKey = signature;
        tokens = tokenize(template);
      }
      source = template;
      layoutKey = metrics();
      // Font loading stores resolved local faces against the original layer.
      family = F.family(layer);
      depth = l.depth || 0; dx = depth * 0.65; rim = l.rim || 0;
      stroke = l.outline + rim * 2; inset = stroke / 2 + 1;
      width = Math.max(1, l.w - inset * 2 - dx);
      c.letterSpacing = l.spacing + 'px';
      function measure(size) {
        const rows = [];
        const widths = l.letters || l.wrap ? new Map() : null;
        function advanceOf(text,name){
          const id=widths && (name?'n':'g')+text;
          let value=widths?.get(id);
          if(value===undefined){value=c.measureText(text).width;widths?.set(id,value);}
          return value;
        }
        let digits, lastFont;
        function row() { rows.push({ runs: [], width: 0, limit: 0, height: size }); }
        row();
        for (const { text, name, key, sequence, word } of tokens) {
          if (text === '\n') { row(); continue; }
          const height = size * (name ? l.nameSize / 100 : 1);
          const font = F.weight(layer) + ' ' + height + 'px ' + family;
          if (lastFont !== font) { c.font = font; lastFont = font; }
          const advance=advanceOf(text,name);
          if (key && !digits) digits = Array.from('0123456789', ch => c.measureText(ch).width);
          let limit = advance;
          if (key) {
            const widest = Math.max(...digits);
            let reserved = 0;
            for (const ch of text) {
              if (digits[ch] == null) digits[ch] = c.measureText(ch).width;
              reserved += /[0-9]/.test(ch) ? widest : digits[ch];
            }
            limit = Math.max(advance,reserved);
          }
          const last = rows.at(-1);
          if(l.wrap && last.limit){
            const span=word ? word.reduce((sum,ch)=>sum+advanceOf(ch,name),0) : limit;
            if(last.limit+(span>width?limit:span)>width){
              if(/^\s+$/u.test(text))continue;
              const tail=last.runs.at(-1);
              if(tail && /^\s+$/u.test(tail.text)){
                last.limit-=tail.advance;
                last.width-=tail.advance;
                tail.advance=0;
              }
              row();
            }
          }
          const line = rows.at(-1);
          line.runs.push({ text, font, name, advance, height, key, sequence, full: advance });
          line.width += advance;
          line.limit += limit;
          line.height = Math.max(line.height, height);
        }
        const h = rows.reduce((sum, line) => sum + line.height * l.leading, 0);
        return { rows, h, digits, fits: (!l.fitRule || rows.length<=l.fitRule.lines) &&
          h + depth <= l.h - inset * 2 && rows.every(line => line.limit <= width) };
      }
      let lo = l.autoFit ? 1 : Math.round(l.size), hi = Math.round(l.size);
      if(l.fitRule&&l.autoFit)lo=Math.min(hi,Math.round(l.fitRule.minSize));
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(mid).fits) lo = mid; else hi = mid - 1;
      }
      layout = measure(lo);
      if(l.fitRule&&!layout.fits)trimLines(lo);
      counters = [];
      for (const line of layout.rows) for (const run of line.runs) {
        run.bold = F.embolden(layer, run.height);
        if (run.key) counters.push({ line, run });
      }
      layout.em = lo * Math.max(1, l.nameSize / 100);
      surface(true);
    }

    // Keep shaped graphemes and counters intact. Only the rendered lines are
    // shortened, so the next live value always starts from the full template.
    function trimLines(size) {
      const rows=layout.rows;
      let dropped=false;
      while(rows.length>1&&(rows.length>l.fitRule.lines||layout.h+depth>l.h-inset*2)){
        layout.h-=rows.pop().height*l.leading;
        dropped=true;
      }
      for(const line of rows){
        if(line.limit<=width&&(!dropped||line!==rows.at(-1)))continue;
        layout.truncated=true;
        const font=F.weight(layer)+' '+size+'px '+family;
        c.font=font;
        const mark=l.fitRule.ellipsis?'…':'',advance=mark?c.measureText(mark).width:0;
        while(line.runs.length&&line.width+advance>width){
          const run=line.runs.pop();
          line.width-=run.advance;
          if(run.key||!run.text||line.width+advance>=width)continue;
          const chars=graphemes(run.text);
          c.font=run.font;
          let low=0,high=Math.max(0,chars.length-1);
          while(low<high){
            const mid=Math.ceil((low+high)/2);
            if(c.measureText(chars.slice(0,mid).join('')).width+line.width+advance<=width)low=mid;
            else high=mid-1;
          }
          if(low){
            run.text=chars.slice(0,low).join('');
            run.advance=c.measureText(run.text).width;
            line.runs.push(run);
            line.width+=run.advance;
          }
        }
        if(mark&&advance<=width){
          line.runs.push({text:mark,font,name:false,height:size,advance});
          line.width+=advance;
        }
        line.limit=line.width;
      }
    }

    // Reserve motion bounds once. Changing a progress key or a wave's phase
    // moves the glyphs without resizing or measuring the text again.
    function surface(force) {
      const a = l.letters;
      const extraSize = a ? layout.em * (Math.max(1, a.zoom/100) - 1 + (a.spin || a.bend ? 0.65 : 0)) : 0;
      const px = a ? Math.ceil((Math.abs(a.fromX) + extraSize)/32)*32 : 0;
      const py = a ? Math.ceil((Math.abs(a.fromY) + a.wave + Math.abs(a.bend) + extraSize)/32)*32 : 0;
      const key = [px,py,l.shadow].join('/');
      if (!force && key === boxKey) return;
      boxKey = key;
      const total = layout.h + depth + rim * 2;
      extent.h = Math.max(l.h, total);
      pad = Math.ceil(inset + l.shadow * 2 + layout.em * 0.23 + 6);
      const extra = Math.max(0, ...layout.rows.map(row => row.limit - width));
      x0 = -pad - px - (l.align === 'right' ? extra : l.align === 'center' ? extra / 2 : 0);
      y0 = -pad - py - Math.max(0, total - l.h) / 2;
      rw = l.w + extra + (pad + px) * 2;
      rh = extent.h + 2 * (pad + py);
      // Large projects can contain hundreds of wide alignment boxes around short
      // labels. Crop only unused margins, keeping the original layout coordinates.
      if (Number.isFinite(pixelLimit) && !a && !l.countUp && l.colorFx==='none') {
        const used = Math.max(...layout.rows.map(row=>row.limit),0) + dx + inset*2;
        const trim = Math.floor(Math.max(0,l.w-used-layout.em)/2);
        const top = Math.floor(Math.max(0,l.h-total-layout.em)/2);
        x0 += l.align==='left' ? 0 : l.align==='right' ? 2*trim : trim;
        y0 += top;
        rw -= 2*trim;
        rh -= 2*top;
      }
      const scale = Math.min(1, 3072 / rw, 1536 / rh, Math.sqrt(pixelLimit/(rw*rh)));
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
        const n = run.sequence.at(progress);
        if (run.n !== n) {
          run.n = n;
          run.text = String(n);
          const advance = n === run.sequence.text ? run.full : Array.from(run.text).reduce((w, d) => w + layout.digits[d], 0);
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
      out.textContent = layout.truncated ? layout.rows.map(line=>line.runs.map(run=>run.text).join('')).join('\n')
        : D.expand(source, vars || values);
      extent.w = l.w + Math.max(0, ...layout.rows.map(row => row.width - width));
      let y = (l.h - depth - layout.h) / 2;
      glyphCount = 0;
      for (const line of layout.rows) {
        let x = l.align === 'left' ? inset : l.align === 'right' ? l.w - dx - inset - line.width : (l.w - dx - line.width) / 2;
        const left = x;
        for (const run of line.runs) { run.x = x; x += run.advance; }
        line.cy = y + line.height * l.leading / 2;
        if (l.letters) {
          line.glyphs = [];
          for (const run of line.runs) {
            if (!run.text.trim()) continue;
            if (!run.key) line.glyphs.push(run);
            else {
              let at = run.x;
              for (const digit of run.text) {
                const advance = layout.digits[digit];
                line.glyphs.push({ ...run, text: digit, advance, x: at });
                at += advance;
              }
            }
          }
          for (const g of line.glyphs) {
            g.index = glyphCount++;
            g.cx = g.x + g.advance/2;
            g.u = Math.min(1, Math.max(-1, 2*(g.cx-left)/Math.max(1,line.width) - 1));
          }
        }
        y += line.height * l.leading;
      }
      return true;
    }

    function transform(run, cy) {
      const m = run.motion;
      if (!m.opacity || !m.scale) return false;
      c.save();
      c.globalAlpha *= m.opacity;
      c.translate(run.cx + m.x, cy + m.y);
      if (m.angle) c.rotate(m.angle);
      c.scale(m.scale, m.scale);
      c.translate(-run.cx, -cy);
      return true;
    }

    // Draw each border behind the entire line, including adjacent wrapped glyphs.
    function edge(offset, width, color) {
      c.strokeStyle = color;
      for (const line of layout.rows) for (const run of line.glyphs || line.runs) {
        if (run.motion && !transform(run, line.cy)) continue;
        c.font = run.font;
        // Synthetic bold extends past the glyph path. Leave the full white rim outside it.
        c.lineWidth = width + (rim ? run.bold : 0);
        c.strokeText(run.text, run.x + offset * 0.65, line.cy + offset);
        if (run.motion) c.restore();
      }
      c.shadowColor = 'transparent';
    }

    let generation = values.generation;
    function draw(p = {}, base = text) {
      if (generation !== values.generation) {
        source = null;
        generation = values.generation;
      }
      l = p.style || layer;
      const template = p.caption || base;
      const changed = source !== template || metrics() !== layoutKey;
      if (changed) typeset(template);
      else surface(false);
      const color = p.fx === 'tint' ? p.tone || l.tone || l.color : p.fx === 'rainbow' ? Math.round((p.cycle || 0) * 90) : '';
      const finish = p.face || l.finish;
      const refresh = updateText(p, changed);
      const a = l.letters, time = p.elapsed || 0;
      const moving = a && ((a.wave && a.frequency) || (a.progress < 0 &&
        time < a.start + a.duration + a.stagger * Math.max(0, glyphCount-1)));
      const paintKey = [finish,color,l.color,l.accent,l.stroke,moving ? time : '',
        a && JSON.stringify(a),l.gradient && JSON.stringify(l.gradient)].join(':');
      if (!refresh && previous === paintKey) return;
      previous = paintKey;
      if (a) for (const line of layout.rows) for (const run of line.glyphs) {
        run.motion = window.AlertLook.letter(a, time, run.index, glyphCount, run.u, line.width, D.ease);
      }
      c.clearRect(x0, y0, rw + 1, rh + 1);
      let gradient;
      if (p.fx === 'rainbow' && finish !== 'prism') {
        const start = a ? (l.w - extent.w) / 2 : x0 + pad;
        gradient = c.createLinearGradient(start, 0, a ? start + extent.w : x0 + rw - pad, 0);
        for (let i = 0; i <= 10; i++) gradient.addColorStop(i / 10, 'hsl(' + (i * 36 + color * 4) + ',96%,67%)');
      } else if (l.gradient && p.fx !== 'tint' && p.fx !== 'rainbow' && (!p.face || p.face === l.finish)) {
        const left = l.align === 'left' ? 0 : l.align === 'right' ? l.w-extent.w : (l.w-extent.w)/2;
        gradient = window.AlertLook.gradient(c, l.gradient, left, (l.h-layout.h)/2, extent.w, layout.h);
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
        for (const run of line.glyphs || line.runs) {
          if (run.motion && !transform(run, cy)) continue;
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
          if (run.motion) c.restore();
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
    values.__preflight?.text(layer, () => ({ l, layout, depth, dx, inset, width, extent }));
    paint.extent = extent;
    paint.snapshot = () => {
      draw();
      return {source:out,left:x0-l.w/2,top:y0-l.h/2,w:rw,h:rh};
    };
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

  // One plate can be assembled from a backing, an inset, a frame and
  // edge strips. Match their actual local rectangles, including inherited
  // motion, so a replacement never leaves the old rectangular shell behind.
  // A separate, explicitly edited channel always wins.
  function surfaceGroup() {
    const anchors = [];
    return (ctx, key, box, surface, edited, phase = '', place) => {
      if (key !== 'plate' && (edited || !['backdrop', 'rim', 'wave', 'effect', 'lights', 'ticker', 'ribbon'].includes(key))) return;
      const m = ctx.getTransform();
      for (const a of anchors) {
        if (a.ctx !== ctx || a.phase !== phase) continue;
        const r = a.inverse.multiply(m);
        const dx = r.a * box.x + r.c * box.y + r.e - a.box.x;
        const dy = r.b * box.x + r.d * box.y + r.f - a.box.y;
        const w = Math.abs(r.a * box.w) + Math.abs(r.c * box.h);
        const h = Math.abs(r.b * box.w) + Math.abs(r.d * box.h);
        const W = a.box.w, H = a.box.h;
        const across = Math.abs(dx) < W * .03 && Math.abs(w - W) < W * .05;
        const inset = Math.abs(dx) + w / 2 <= W * .54 && Math.abs(dy) + h / 2 <= H * .54;
        let attached;
        if (key === 'plate') attached = inset && w * h < W * H * .96;
        else if (key === 'ticker' || key === 'ribbon') {
          attached = inset && (Math.abs(dx) + w / 2 >= W * .47 || Math.abs(dy) + h / 2 >= H * .47);
        } else if (key === 'wave') attached = across && h < H && Math.abs(dy + h / 2 - H / 2) < H * .05;
        else attached = across && Math.abs(dy) < H * .03 && Math.abs(h - H) < H * .05;
        if (!attached) continue;
        // An opaque backing is part of the plate itself. Keep trim and
        // highlights inside its new contour when requested.
        if (!a.surface.keepDecor || key === 'backdrop') return false;
        return draw => {
          ctx.save();
          try {
            ctx.setTransform(a.matrix);
            window.AlertSurface.clip(ctx, a.surface, a.box);
            ctx.setTransform(a.moved ? a.matrix.multiply(r) : m);
            return draw();
          } finally { ctx.restore(); }
        };
      }
      if (key === 'plate' && surface && box.w > 0 && box.h > 0 && m.a * m.d !== m.b * m.c) {
        // Identify neighbours in the untouched artwork. Apply the user's
        // layer transform only when clipping and painting the retained trim.
        const moved = surface.keepDecor && !!place;
        let matrix = m;
        if (moved) {
          ctx.save();
          try {
            ctx.setTransform(1,0,0,1,0,0);
            place(ctx);
            matrix = ctx.getTransform().multiply(m);
          } finally { ctx.restore(); }
        }
        anchors.push({ ctx, box, surface, phase, matrix, moved, inverse: m.inverse() });
      }
    };
  }

  function placePart(ctx, part, pos) {
    const { ref } = part;
    ctx.setTransform(1, 0, 0, 1, pos.x, pos.y);
    ctx.rotate((pos.angle || 0) * Math.PI / 180);
    ctx.scale((part.flipX ? -1 : 1) * pos.scale * part.w / ref.w, (part.flipY ? -1 : 1) * pos.scale * part.h / ref.h);
    ctx.translate(-ref.x, -ref.y);
  }

  function create(design, values, positionAt, still, surfaces = new Map()) {
    const art = new Map();
    let time, measuring, boxes, references, decor, labels = {};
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
      const part = design.pieces[key];
      const active = !measuring && part && !seen.has(key);
      const pos = active && positionAt(part, time, design.duration);
      const surface = pos && (pos.style?.surface || part.surface);
      const replaces = surface && window.AlertSurface.replaces(surface, key, art.has(part));
      const attached = decor?.(ctx, key, {x,y,w,h}, (replaces || art.has(part)) && surface, !!part,
        '', surface?.keepDecor ? c => placePart(c, part, pos) : null);
      if (still) {
        const area = replaces && attached === undefined ? window.AlertSurface.bounds(surface, {x,y,w,h}) : null;
        const b = area ? rect(ctx, area.x, area.y, area.w, area.h) : rect(ctx, x, y, w, h);
        if (b && !(key === 'plate' && attached !== undefined)) boxes[key] = union(boxes[key], b);
      }
      if (attached === false) return;
      if (attached) return attached(paint);
      if (!active) return paint();
      if (!pos) return;
      const { ref } = part, image = art.get(part);
      const filter = filters(part, pos);
      const changed = pos.angle || pos.x !== ref.x || pos.y !== ref.y || part.w !== ref.w || part.h !== ref.h ||
        pos.alpha !== 1 || pos.scale !== 1 || part.flipX || part.flipY || filter;
      if (!surface && !image && !changed) return paint();
      const m = ctx.getTransform();
      ctx.save();
      seen.add(key);
      try {
        placePart(ctx, part, pos);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        const fx = (pos.alpha < 1 ? 'opacity(' + pos.alpha + ') ' : '') + filter;
        if (fx) ctx.filter = (ctx.filter === 'none' ? '' : ctx.filter + ' ') + fx;
        if (surface) {
          window.AlertSurface.draw(ctx, surface, {x,y,w,h}, surfaces.get(part));
          if (replaces) return;
        }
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
    painter.replaced = key => {
      const part = design.pieces[key];
      return art.has(part) || !!part?.surface && window.AlertSurface.replaces(part.surface, key, false);
    };
    painter.measuring = () => measuring;
    // Inspect just the first editor still for this template. OBS never draws these samples.
    function render(draw, t, phase, original, inspect) {
      time = t;
      decor = null;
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
        if (design.pieces.plate?.surface) decor = surfaceGroup();
        draw(Math.min(original - 0.001, phase * original));
      } finally {
        measuring = false;
        window.alertPiecePainter = prev;
      }
    }
    return {
      render, set: (part, element) => art.set(part, element),
      text: part => art.set(part, textArt(part)),
      card(part) {
        const custom = art.get(part);
        if (!part.surface) return custom;
        const key = part === design.faceBox ? 'faceBox' : part === design.titleBox ? 'titleBox' : 'lineBox';
        return (ctx, x, y, w, h, pos, original) => {
          const surface = pos?.style?.surface || part.surface;
          window.AlertSurface.draw(ctx, surface, {x,y,w,h}, surfaces.get(part));
          if (window.AlertSurface.replaces(surface, key, !!custom)) return true;
          if (!custom) return false; // Ask the card to paint its original subject.
          custom(ctx, x, y, w, h, pos, original);
          return true;
        };
      },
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
  window.AlertPieces = { create, animation, filters, sprite, surfaceGroup };
})();
