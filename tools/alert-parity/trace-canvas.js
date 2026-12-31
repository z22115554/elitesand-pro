/* Loaded only by trace.js, in a fresh stage realm before the engine starts. */
(function () {
  'use strict';
  const made = new WeakMap(), contexts = new WeakMap(), objects = new WeakMap();
  const bootImages = new WeakSet(), bootPixels = new WeakMap();
  const readPixels = CanvasRenderingContext2D.prototype.getImageData;
  const create = document.createElement;
  // Give trimmed portraits, silhouettes and static atlases identities even
  // when two preloaded canvases happen to have the same dimensions.
  document.createElement = function (tag, ...args) {
    const el = create.call(this, tag, ...args);
    if (el instanceof HTMLCanvasElement) bootImages.add(el);
    return el;
  };

  window.installTrace = function (candidate) {
    document.createElement = create;
    const screen = document.getElementById('c'), proto = CanvasRenderingContext2D.prototype;
    const words = new Uint32Array(2), number = new Float64Array(words.buffer);
    const strings = new Map();
    let serial = 0, frame, detail, operations = 0, nativeCalls = 0, reads = 0, clears = 0;
    const totals = {};
    const original = window.draw;
    if (typeof original !== 'function') throw Error('Missing native draw');
    window.draw = function (...args) {
      nativeCalls++;
      if (candidate) throw Error('Candidate called native draw');
      return original.apply(this, args);
    };
    // Two independent 32-bit streaming checksums. Finite numeric arguments
    // use their actual IEEE-754 bits. Canvas treats -0 and +0 as equivalent.
    function digest() { return { a: 0x811c9dc5 | 0, b: 0x6a09e667 }; }
    function put(d, x) {
      d.a = Math.imul(d.a ^ x, 16777619);
      d.b = Math.imul(d.b + x | 0, 0x9e3779b1);
      d.b = d.b >>> 17 | d.b << 15;
    }
    function pair(d, x) { put(d, x.a); put(d, x.b); }
    function num(d, x) {
      number[0] = x === 0 ? 0 : x;
      put(d, words[0]); put(d, words[1]);
    }
    function string(d, x) {
      let key = strings.get(x);
      if (!key) {
        key = digest();
        put(key, x.length);
        for (let i = 0; i < x.length; i++) put(key, x.charCodeAt(i));
        if (strings.size > 16000) strings.clear();
        strings.set(x, key);
      }
      pair(d, key);
    }
    function canvasId(el) {
      if (el === screen) return 0;
      let id = made.get(el);
      if (!id) made.set(el, id = ++serial);
      // Concurrent boot image requests can finish out of order. Compare
      // preloaded canvases by content on first use instead of allocation ID.
      if (bootImages.has(el) && !bootPixels.has(el) && el.width && el.height) {
        const data = readPixels.call(el.getContext('2d'), 0, 0, el.width, el.height);
        const pixels = digest();
        for (const v of new Uint32Array(data.data.buffer)) put(pixels, v);
        bootPixels.set(el, pixels);
      }
      return id;
    }
    function url(img) { return new URL(img.currentSrc || img.src).pathname.replace(/^\/(ref|local)\//, '/'); }
    function value(d, x) {
      if (typeof x === 'number') num(d, x);
      else if (typeof x === 'string') { put(d, 11); string(d, x); }
      else if (typeof x === 'boolean') put(d, x ? 12 : 13);
      else if (x == null) put(d, x === null ? 14 : 15);
      else if (objects.has(x)) { put(d, 16); pair(d, objects.get(x)); }
      else if (Array.isArray(x)) { put(d, 17); values(d, x); }
      else if (x instanceof HTMLCanvasElement) {
        put(d, 18); put(d, canvasId(x)); put(d, x.width); put(d, x.height);
        if (bootPixels.has(x)) pair(d, bootPixels.get(x));
      } else if (x instanceof HTMLImageElement) {
        put(d, 19); string(d, url(x)); put(d, x.naturalWidth); put(d, x.naturalHeight);
      } else if (x instanceof ImageData) {
        put(d, 20); put(d, x.width); put(d, x.height);
        for (const pixel of new Uint32Array(x.data.buffer, x.data.byteOffset, x.data.length / 4)) put(d, pixel);
      } else throw Error('Unsupported paint value ' + Object.prototype.toString.call(x));
    }
    function values(d, args) {
      put(d, args.length);
      for (let i = 0; i < args.length; i++) value(d, args[i]);
    }
    function describe(x) {
      if (objects.has(x)) return objects.get(x);
      if (x instanceof HTMLCanvasElement) return ['surface', canvasId(x), x.width, x.height, bootPixels.get(x)];
      if (x instanceof HTMLImageElement) return url(x);
      if (x instanceof ImageData) return ['pixels', x.width, x.height];
      return x;
    }
    function watch(type, method, mix) {
      const raw = type[method];
      if (!raw) throw Error('Missing Canvas method ' + method);
      type[method] = function (...args) { return mix(this, args, raw); };
    }
    for (const method of ['createLinearGradient', 'createRadialGradient', 'createConicGradient', 'createPattern']) {
      watch(proto, method, (ctx, args, raw) => {
        const out = raw.apply(ctx, args);
        const key = digest();
        string(key, method); values(key, args);
        objects.set(out, key);
        return out;
      });
    }
    watch(CanvasGradient.prototype, 'addColorStop', (g, args, raw) => {
      values(objects.get(g), args);
      return raw.apply(g, args);
    });

    function state(ctx) {
      let s = contexts.get(ctx);
      if (s) return s;
      const el = ctx.canvas;
      // Bitmap sampling is part of the geometry of some scenes (e.g. text
      // particles). Rasterize those small input masks and fail on unexpected
      // reads. Avoid rasterizing the 1080p stage and effect surfaces.
      const raster = ctx.getContextAttributes().willReadFrequently || el.width === 1400 && el.height === 420;
      s = { el, raster, path: digest(), clip: digest(), stack: [], matrix: null };
      contexts.set(ctx, s);
      return s;
    }
    function matrix(ctx, s) {
      if (s.matrix) return s.matrix;
      const m = ctx.getTransform(), key = digest();
      num(key, m.a); num(key, m.b); num(key, m.c); num(key, m.d); num(key, m.e); num(key, m.f);
      return s.matrix = key;
    }
    watch(proto, 'getImageData', (ctx, args, raw) => {
      if (!state(ctx).raster) throw Error('Read on a non-rasterized canvas ' + args);
      reads++;
      return raw.apply(ctx, args);
    });
    for (const method of ['translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform']) {
      watch(proto, method, (ctx, args, raw) => {
        state(ctx).matrix = null;
        return raw.apply(ctx, args);
      });
    }
    watch(proto, 'save', (ctx, args, raw) => {
      const s = state(ctx);
      s.stack.push(s.clip);
      raw.call(ctx);
    });
    watch(proto, 'restore', (ctx, args, raw) => {
      const s = state(ctx);
      s.matrix = null;
      s.clip = s.stack.pop() || s.clip;
      raw.call(ctx);
    });
    watch(proto, 'beginPath', (ctx, args, raw) => {
      const s = state(ctx);
      s.path = digest();
      if (s.raster) raw.call(ctx);
    });
    watch(proto, 'clip', (ctx, args, raw) => {
      const s = state(ctx), key = digest();
      pair(key, s.clip);
      if (!(args[0] instanceof Path2D)) pair(key, s.path);
      pair(key, matrix(ctx, s)); values(key, args);
      s.clip = key;
      if (s.raster) raw.apply(ctx, args);
    });
    const pathOps = ['moveTo', 'lineTo', 'arc', 'arcTo', 'bezierCurveTo', 'quadraticCurveTo', 'rect', 'roundRect', 'ellipse', 'closePath'];
    pathOps.forEach((method, id) => {
      watch(proto, method, (ctx, args, raw) => {
        const s = state(ctx);
        put(s.path, id); pair(s.path, matrix(ctx, s)); values(s.path, args);
        if (s.raster) raw.apply(ctx, args);
      });
      watch(Path2D.prototype, method, (path, args, raw) => {
        if (!objects.has(path)) objects.set(path, digest());
        const key = objects.get(path);
        put(key, id); values(key, args);
        raw.apply(path, args);
      });
    });

    const paintOps = ['clearRect', 'drawImage', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'putImageData'];
    paintOps.forEach((method, id) => {
      const stroke = method.startsWith('stroke'), text = method.endsWith('Text');
      const path = method === 'fill' || method === 'stroke', clear = method === 'clearRect';
      totals[method] = 0;
      watch(proto, method, (ctx, args, raw) => {
        if (!frame) return raw.apply(ctx, args);
        const s = state(ctx), d = frame;
        put(d, id); value(d, s.el);
        values(d, args);
        if (method !== 'putImageData') {
          pair(d, matrix(ctx, s));
          pair(d, s.clip);
          if (path && !(args[0] instanceof Path2D)) pair(d, s.path);
          if (!clear) {
            num(d, ctx.globalAlpha); string(d, ctx.globalCompositeOperation);
            string(d, ctx.filter); string(d, ctx.shadowColor);
            num(d, ctx.shadowBlur); num(d, ctx.shadowOffsetX); num(d, ctx.shadowOffsetY);
            if (method === 'drawImage') {
              put(d, +ctx.imageSmoothingEnabled);
              string(d, ctx.imageSmoothingQuality);
            } else value(d, stroke ? ctx.strokeStyle : ctx.fillStyle);
            if (stroke) {
              num(d, ctx.lineWidth); string(d, ctx.lineJoin); string(d, ctx.lineCap);
              num(d, ctx.miterLimit); num(d, ctx.lineDashOffset); values(d, ctx.getLineDash());
            }
            if (text) {
              string(d, ctx.font); string(d, ctx.textAlign); string(d, ctx.textBaseline);
              string(d, ctx.direction); string(d, ctx.fontKerning); string(d, ctx.letterSpacing);
              string(d, ctx.wordSpacing); string(d, ctx.textRendering);
            }
          }
        }
        if (clear && s.el === screen) clears++;
        if (detail) {
          const m = ctx.getTransform();
          detail.push({ op: method, surface: describe(s.el), args: args.map(describe),
            sum: [d.a, d.b], matrix: [m.a, m.b, m.c, m.d, m.e, m.f],
            clip: s.clip, path: path ? { ...s.path } : null, alpha: ctx.globalAlpha,
            composite: ctx.globalCompositeOperation, style: describe(stroke ? ctx.strokeStyle : ctx.fillStyle),
            font: text ? ctx.font : null });
        }
        operations++; totals[method]++;
        if (s.raster) raw.apply(ctx, args);
      });
    });

    return {
      start(debug) {
        frame = digest();
        operations = 0;
        clears = 0;
        detail = debug ? [] : null;
      },
      finish() {
        if (!clears) throw Error('Stage screen was never cleared');
        const sample = [operations, frame.a, frame.b];
        frame = null;
        return { sample, detail };
      },
      stats: () => ({ nativeCalls, reads, totals })
    };
  };
})();
