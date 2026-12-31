/* Ordered filters on the rendered layer, including any clipped children. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const margins = new WeakMap();
  const parameters = ['kind', 'amount', 'color', 'cycle', 'opacity', 'copies', 'dx', 'dy'];
  let serial = 0;

  function set(el, name, value) {
    const text = String(value);
    if (el.getAttribute(name) !== text) el.setAttribute(name, text);
  }
  function add(parent, tag, attrs) {
    const el = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    parent.appendChild(el);
    return el;
  }

  // Unmasked groups have no pixels of their own. Fit their filters to the
  // children's transformed bounds, including text overflow and nested effects.
  // Only use inline styles from the player to avoid a synchronous layout read.
  function bounds(box, w, h) {
    const content = box.firstElementChild;
    let left = 0, top = 0, right = w, bottom = h;
    if (content?.style.overflow === 'visible') {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const child of content.children) {
        const css = child.style;
        if (css.visibility === 'hidden') continue;
        const cw = parseFloat(css.width), ch = parseFloat(css.height);
        if (!(cw > 0 && ch > 0)) continue;
        const rect = bounds(child, cw, ch);
        const m = new DOMMatrixReadOnly(css.transform || undefined);
        const x = (rect.right + rect.left - cw) / 2, y = (rect.bottom + rect.top - ch) / 2;
        const cx = m.e + cw / 2 + m.a * x + m.c * y, cy = m.f + ch / 2 + m.b * x + m.d * y;
        const rx = (Math.abs(m.a) * (rect.right - rect.left) + Math.abs(m.c) * (rect.bottom - rect.top)) / 2;
        const ry = (Math.abs(m.b) * (rect.right - rect.left) + Math.abs(m.d) * (rect.bottom - rect.top)) / 2;
        x0 = Math.min(x0, cx - rx); x1 = Math.max(x1, cx + rx);
        y0 = Math.min(y0, cy - ry); y1 = Math.max(y1, cy + ry);
      }
      if (x1 > x0 && y1 > y0) {
        left = x0; top = y0; right = x1; bottom = y1;
        if (Number(content.nextElementSibling?.style.opacity) > 0) {
          // A component can flash its whole local frame.
          left = Math.min(0,left); top = Math.min(0,top);
          right = Math.max(w,right); bottom = Math.max(h,bottom);
        }
      }
    } else if (content?.tagName === 'CANVAS' && content.style.width.endsWith('px')) {
      const css = content.style, x = parseFloat(css.left) || 0, y = parseFloat(css.top) || 0;
      left = Math.min(left, x); right = Math.max(right, x + parseFloat(css.width));
      top = Math.min(top, y); bottom = Math.max(bottom, y + parseFloat(css.height));
    }
    const pad = margins.get(box);
    // An unstacked image can still use the original 28px glow.
    const glow = !pad && box.style.filter.includes('drop-shadow(') ? 28 * 3 : 0;
    return {
      left: left - (pad?.left ?? glow), top: top - (pad?.top ?? glow),
      right: right + (pad?.right ?? glow), bottom: bottom + (pad?.bottom ?? glow),
    };
  }

  // Sample the path in parent coordinates. SVG offsets happen before CSS scale,
  // skew and rotation, so convert the displacement back to layer coordinates.
  // This reuses the current rendered frame even for animated images and video.
  function path(layer, fx, pos, time, poseAt) {
    const angle = (pos.angle || 0) * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle), skew = Math.tan((pos.skew || 0) * Math.PI / 180);
    const scale = pos.scale ?? 1;
    if (!scale) return [];
    const points = [];
    for (let i = 1; i <= fx.copies; i++) {
      const t = time - i * fx.spacing;
      if (t < (fx.delay || 0)) break;
      const old = poseAt(t);
      if (!old || old.alpha === 0) continue;
      const x = old.x - pos.x + (fx.dx || 0) * i, y = old.y - pos.y + (fx.dy || 0) * i;
      const dy = (y * c - x * s) / (layer.flipY ? -scale : scale);
      const dx = (x * c + y * s) / (layer.flipX ? -scale : scale) - dy * skew;
      if (Math.abs(dx) + Math.abs(dy) < 0.1) continue;
      const alpha = (old.alpha ?? 1) * (1 - (i - 1) / fx.copies);
      points.push({ dx: Math.round(dx * 4) / 4, dy: Math.round(dy * 4) / 4, alpha });
    }
    return points;
  }

  // A subpixel blur can collapse to the source mask in a scaled preview.
  // Use dilation for those thin lines. Parent scales are set inline by the player.
  function thinOutlines(box, stack, pos) {
    if (!stack.some(fx => fx.kind === 'outline')) return 0;
    let scale = (window.devicePixelRatio || 1) * (pos.scale ?? 1);
    for (let el = box.parentElement; el; el = el.parentElement) {
      const parent = el.style.transform.match(/\bscale\(\s*(-?[\d.e+-]+)/);
      if (parent) scale *= Math.abs(Number(parent[1]));
    }
    let thin = 0;
    stack.forEach((fx, i) => { if (fx.kind === 'outline' && fx.amount * scale < 2) thin |= 1 << i; });
    return thin;
  }

  // Each input is the result of all preceding operations, including any trails.
  // Rebuild only when the active sequence changes. Movement updates offsets in place.
  function compile(filter, stack, thin, reuse) {
    if (!reuse) filter.replaceChildren();
    // Animated slot parameters can change on every frame. Retain SVG nodes
    // while the primitive sequence is unchanged, including nested merges.
    const cursors = reuse && new Map();
    function node(parent, tag, attrs) {
      if (!reuse) return add(parent, tag, attrs);
      const index = cursors.get(parent) || 0;
      cursors.set(parent, index+1);
      const el = parent.children[index];
      for (const [name,value] of Object.entries(attrs)) set(el,name,value);
      return el;
    }
    let serial = 0, src = 'SourceGraphic';
    const tick = [], pad = { left: 0, right: 0, top: 0, bottom: 0 };
    function primitive(type, attrs) {
      const result = 's' + ++serial;
      const el = node(filter, type, { ...attrs, result });
      return { result, el };
    }
    function merge(parts) {
      const group = primitive('feMerge', {});
      for (const part of parts) node(group.el, 'feMergeNode', { in: part });
      return group.result;
    }
    function blend(image, opacity) {
      if (opacity === 1) return image;
      return primitive('feComposite', { in: image, in2: src, operator: 'arithmetic', k2: opacity, k3: 1 - opacity }).result;
    }
    function color(fx, mask, opacity, operator = 'in') {
      const fill = primitive('feFlood', { 'flood-color': fx.color, 'flood-opacity': opacity });
      if (fx.cycle) tick.push(hue => set(fill.el, 'flood-color', 'hsl(' + hue + ',100%,62%)'));
      return primitive('feComposite', { in: fill.result, in2: mask, operator }).result;
    }
    function extend(x, y, r) {
      pad.left += Math.max(0, r - x);
      pad.right += Math.max(0, r + x);
      pad.top += Math.max(0, r - y);
      pad.bottom += Math.max(0, r + y);
    }
    for (const [i, fx] of stack.entries()) {
      const { kind, amount, dx = 0, dy = 0 } = fx;
      const opacity = (fx.opacity ?? 100) / 100;
      if (kind === 'wash') {
        const fill = primitive('feFlood', {});
        tick.push((hue, points, grade) => {
          set(fill.el, 'flood-color', grade.wash);
          set(fill.el, 'flood-opacity', grade.mix/100);
        });
        src = primitive('feComposite', { in: fill.result, in2: src, operator: 'atop' }).result;
      } else if (kind === 'outline') {
        // Threshold a soft alpha mask to make a round outer edge. A rectangular
        // dilation is much slower on software renderers and gives square corners.
        const alpha = src === 'SourceGraphic' ? 'SourceAlpha' : src;
        let edge;
        if (thin & (1 << i)) {
          edge = primitive('feMorphology', { in: alpha, operator: 'dilate', radius: amount });
        } else {
          const sigma = amount * (amount > 8 ? 0.56 : 0.5);
          const mask = primitive('feGaussianBlur', { in: alpha, stdDeviation: sigma });
          edge = primitive('feComponentTransfer', { in: mask.result });
          const slope = Math.max(24, amount * 8);
          node(edge.el, 'feFuncA', { type: 'linear', slope, intercept: 0.5 - slope * 0.027 });
        }
        extend(0, 0, amount * 1.7);
        src = merge([color(fx, edge.result, opacity), src]);
      } else if (kind === 'shadow' || kind === 'glow') {
        const shadow = primitive('feDropShadow', { in: src, dx, dy, stdDeviation: amount / 2,
          'flood-color': fx.color, 'flood-opacity': opacity });
        if (fx.cycle) tick.push(hue => set(shadow.el, 'flood-color', 'hsl(' + hue + ',100%,62%)'));
        extend(dx, dy, amount * 1.5);
        src = shadow.result;
      } else if (kind === 'trail') {
        const parts = [];
        const tinted = color(fx, src, 0.4, 'atop');
        for (let i = fx.copies - 1; i >= 0; i--) {
          const move = primitive('feOffset', { in: tinted });
          const alpha = primitive('feComponentTransfer', { in: move.result });
          const a = node(alpha.el, 'feFuncA', { type: 'linear' });
          parts.push(alpha.result);
          tick.push((hue, points) => {
            const p = points[i];
            set(move.el, 'dx', p?.dx || 0);
            set(move.el, 'dy', p?.dy || 0);
            set(a, 'slope', p ? (opacity * p.alpha).toFixed(3) : 0);
          });
        }
        src = merge([...parts, src]);
      } else if (kind === 'blur') {
        src = blend(primitive('feGaussianBlur', { in: src, stdDeviation: amount }).result, opacity);
        extend(0, 0, amount * 3);
      } else if (kind === 'brightness') {
        const v = primitive('feComponentTransfer', { in: src });
        const slope = 1 + opacity * (amount / 100 - 1);
        for (const channel of ['R', 'G', 'B']) node(v.el, 'feFunc' + channel, { type: 'linear', slope });
        src = v.result;
      } else if (kind === 'saturate' || kind === 'hue') {
        const rotate = kind === 'hue';
        const v = primitive('feColorMatrix', { in: src, type: rotate ? 'hueRotate' : 'saturate', values: rotate ? amount : amount / 100 });
        if (rotate && fx.cycle) tick.push(hue => set(v.el, 'values', (amount + hue) % 360));
        src = blend(v.result, opacity);
      } else if (kind === 'split') {
        const channel = (offset, values) => {
          const shifted = primitive('feOffset', { in: src, dx: offset });
          return primitive('feColorMatrix', { in: shifted.result, values }).result;
        };
        const red = channel(amount, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0');
        const cyan = channel(-amount, '0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0');
        src = blend(primitive('feBlend', { in: red, in2: cyan, mode: 'screen' }).result, opacity);
        pad.left += amount;
        pad.right += amount;
      }
    }
    return { tick, pad, thin };
  }

  function correction(g) {
    if (!g) return '';
    const css = [];
    if (g.contrast !== 100) css.push('contrast(' + g.contrast + '%)');
    if (g.mono) css.push('grayscale(' + g.mono + '%)');
    if (g.sepia) css.push('sepia(' + g.sepia + '%)');
    if (g.invert) css.push('invert(' + g.invert + '%)');
    return css.join(' ');
  }

  // Mask the composited layer (including a group) without changing its clipping
  // path, children or canvas. The reverse of intersecting two axes is their union.
  function maskImage(g, w, h) {
    const ink = g.reverse ? 'transparent' : 'black', clear = g.reverse ? 'black' : 'transparent';
    const { centerX, centerY, softness } = g, r = g.size / 2;
    if (!r) return 'linear-gradient(' + clear + ',' + clear + ')';
    if (g.mask === 'linear') {
      const angle = g.angle * Math.PI/180, x = w*Math.cos(angle), y = h*Math.sin(angle);
      const at = r + (r-50)*softness/100 + ((centerX-50)*x + (centerY-50)*y) / Math.max(1, Math.abs(x)+Math.abs(y));
      return 'linear-gradient(' + (g.angle+90) + 'deg,' + ink + ' ' + (at-softness/2) + '%,' + clear + ' ' + (at+softness/2) + '%)';
    }
    if (g.mask === 'ellipse') return 'radial-gradient(ellipse ' + r + '% ' + r + '% at ' + centerX + '% ' + centerY +
      '%,' + ink + ' ' + (100-softness) + '%,' + clear + ' 100%)';
    const inner = r * (1-softness/100);
    const axis = (angle, at) => 'linear-gradient(' + angle + 'deg,' + clear + ' ' + (at-r) + '%,' +
      ink + ' ' + (at-inner) + '%,' + ink + ' ' + (at+inner) + '%,' + clear + ' ' + (at+r) + '%)';
    return axis(90,centerX) + ',' + axis(180,centerY);
  }

  function create(box, source) {
    let layer = source;
    const id = 'ad-stack-' + ++serial;
    const group = layer.shape === 'none' && ['group','frame','component'].includes(layer.effect);
    let svg, filter, spacer, compiled, last = [], stopped = false;
    let base = box.style.filter, applied, pending = false, savedMask, maskKey;
    function mask(g) {
      if (!g || g.mask === 'none') {
        if (savedMask) { Object.assign(box.style, savedMask); savedMask = maskKey = null; }
        return;
      }
      const key = [g.mask,g.size,g.angle,g.centerX,g.centerY,g.softness,g.reverse,layer.w,layer.h].join('/');
      if (key === maskKey) return;
      savedMask ||= { maskImage:box.style.maskImage, maskComposite:box.style.maskComposite };
      maskKey = key;
      box.style.maskImage = maskImage(g, layer.w, layer.h);
      box.style.maskComposite = g.mask === 'box' && !g.reverse ? 'intersect' : 'add';
    }
    function apply(extra) {
      if (box.style.filter !== applied) base = box.style.filter;
      box.style.filter = [base && base !== 'none' ? base : '', extra].filter(Boolean).join(' ');
      applied = box.style.filter;
    }
    function restore() {
      margins.delete(box);
      if (spacer) { spacer.remove(); spacer = null; }
      if (applied && box.style.filter === applied) box.style.filter = base;
      applied = null;
    }
    function region() {
      pending = false;
      if (!margins.has(box)) return;
      const { left, right, top, bottom } = bounds(box, layer.w, layer.h);
      const x = Math.floor(left / 8) * 8, y = Math.floor(top / 8) * 8;
      const w = Math.ceil(right / 8) * 8 - x, h = Math.ceil(bottom / 8) * 8 - y;
      set(filter, 'x', x);
      set(filter, 'y', y);
      set(filter, 'width', w);
      set(filter, 'height', h);
      // Chromium clips a filtered group to child border boxes, even with
      // overflow:visible. Account for child effects beyond those boxes.
      if (group && (spacer || x < 0 || y < 0 || right > layer.w || bottom > layer.h)) {
        if (!spacer) {
          spacer = document.createElement('span');
          spacer.setAttribute('aria-hidden', 'true');
          Object.assign(spacer.style, { position: 'absolute', pointerEvents: 'none', left: '0', top: '0',
            width: '1px', height: '1px', transformOrigin: '0 0' });
          box.appendChild(spacer);
        }
        spacer.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + w + ',' + h + ')';
      }
    }
    function update(pos, t, poseAt) {
      if (stopped) return;
      if (!pos) { mask(); restore(); return; }
      layer = pos.style || source;
      const grade = layer.grade;
      mask(grade);
      const css = correction(grade);
      let points = [];
      const stack = layer.stack || [];
      const active = (stack.length > 32 ? stack.slice(0,32) : stack).filter(fx => {
        if (fx.enabled === false || fx.opacity === 0 || t < fx.delay || (fx.end > 0 && t >= fx.end)) return false;
        if (fx.kind === 'trail') {
          points = path(layer, fx, pos, t, poseAt);
          return points.length > 0;
        }
        if (fx.kind === 'brightness' || fx.kind === 'saturate') return fx.amount !== 100;
        return fx.amount > 0 || fx.kind === 'shadow' || (fx.kind === 'hue' && fx.cycle);
      });
      if (grade?.mix) active.unshift({ kind:'wash' });
      if (!active.length) { restore(); if (css) apply(css); return; }
      if (!filter) {
        svg = add(document.body, 'svg', { width: 0, height: 0, 'aria-hidden': 'true' });
        svg.style.position = 'absolute';
        filter = add(add(svg, 'defs', {}), 'filter', { id, filterUnits: 'userSpaceOnUse',
          primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
      }
      const thin = thinOutlines(box, active, pos);
      if (thin !== compiled?.thin || active.length !== last.length || active.some((fx, i) => parameters.some(k => fx[k] !== last[i][k]))) {
        // Full opacity omits a blend primitive. Crossing that boundary changes
        // the shape of the filter, as do new slots and a change in trail length.
        const reuse = thin === compiled?.thin && active.length === last.length && active.every((fx,i) =>
          fx.kind === last[i].kind && fx.copies === last[i].copies &&
          ((fx.opacity ?? 100) === 100) === ((last[i].opacity ?? 100) === 100));
        last = active.map(fx => ({ ...fx }));
        compiled = compile(filter, active, thin, reuse);
      }
      const hue = Math.round((pos.cycle || 0) * 360);
      for (const fn of compiled.tick) fn(hue, points, grade);
      let left = 0, right = 0, top = 0, bottom = 0;
      for (const p of points) {
        left = Math.max(left, -p.dx); right = Math.max(right, p.dx);
        top = Math.max(top, -p.dy); bottom = Math.max(bottom, p.dy);
      }
      const margin = v => Math.min(2048, v + (layer.glow || 0) * 3);
      const pad = compiled.pad;
      margins.set(box, { left: margin(left + pad.left), right: margin(right + pad.right),
        top: margin(top + pad.top), bottom: margin(bottom + pad.bottom) });
      // Children can be updated after their parent within the same frame.
      if (!group) region();
      else if (!pending) { pending = true; queueMicrotask(region); }
      apply((css ? css + ' ' : '') + 'url(#' + id + ')');
    }
    function stop() {
      stopped = true;
      mask();
      restore();
      svg?.remove();
    }
    return { update, stop };
  }
  window.AlertStack = { create };
})();
