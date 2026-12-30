/* One stage and clock for editor scrubbing, preview, /display and /audience-overlay. */
(function () {
  'use strict';
  const D = window.AlertDesign;
  const media = key => '/alert-show/media/' + key;
  const clamp = n => Math.min(1, Math.max(0, n));
  function node(tag, parent, css) {
    const el = document.createElement(tag);
    if (css) Object.assign(el.style, css);
    if (parent) parent.appendChild(el);
    return el;
  }

  // The script runs in an interpreter on a disposable worker. It can only supply a text variable.
  function scriptResult(values, source, onStop) {
    if (!source.trim()) return Promise.resolve('');
    return new Promise((resolve, reject) => {
      const worker = new Worker('/alert-show/design-script.js');
      const timer = setTimeout(() => finish(), 1000);
      function finish(value) {
        clearTimeout(timer);
        worker.terminate();
        if (typeof value === 'string') resolve(value); else reject(new Error('SCRIPT'));
      }
      onStop(() => finish(''));
      worker.onmessage = e => finish(e.data?.result);
      worker.onerror = () => finish();
      worker.postMessage({ js: source, values });
    });
  }

  // Only typographic elements are allowed. Text interpolation never becomes markup, URLs or CSS.
  function codeLayer(world, code, values) {
    if (code.css.includes('<') || /@import|url\s*\(/i.test(code.css)) throw new Error('CSS');
    const input = document.createElement('template');
    input.innerHTML = code.html;
    const clean = document.createElement('div');
    let limit = 200;
    function copy(src, parent, depth) {
      if (--limit < 0 || depth > 14) throw new Error('HTML');
      if (src.nodeType === Node.TEXT_NODE) {
        parent.appendChild(document.createTextNode(D.expand(src.textContent, values)));
        return;
      }
      if (src.nodeType !== Node.ELEMENT_NODE) return;
      const tag = src.localName;
      if (!['div', 'span', 'p', 'b', 'i', 'em', 'strong', 'br', 'small', 'h1', 'h2', 'h3', 'section', 'aside', 'label', 'ruby', 'rt'].includes(tag)) throw new Error('HTML');
      const dest = node(tag, parent);
      dest.className = src.getAttribute('class') || '';
      dest.id = src.id || '';
      src.childNodes.forEach(child => copy(child, dest, depth + 1));
    }
    input.content.childNodes.forEach(child => copy(child, clean, 0));
    const frame = node('iframe', null, { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, pointerEvents: 'none' });
    frame.setAttribute('sandbox', '');
    frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' +
      '<style>body{margin:0;color:white;font:64px sans-serif;overflow:hidden}' + code.css + '</style>' + clean.innerHTML;
    world.appendChild(frame);
  }

  function textLayer(box, l, values) {
    const content = node('div', box, {
      width: '100%', whiteSpace: l.wrap ? 'pre-wrap' : 'pre', overflowWrap: 'anywhere',
      fontFamily: l.fontAsset ? 'design-' + l.fontAsset.slice(0, 16) : l.font,
      lineHeight: String(l.leading), textAlign: l.align, letterSpacing: l.spacing + 'px', fontWeight: l.weight,
      color: l.color, webkitTextStroke: l.outline + 'px ' + l.stroke, paintOrder: 'stroke fill',
      textShadow: l.shadow ? '0 4px ' + l.shadow + 'px rgba(0,0,0,0.85)' : 'none',
    });
    l.text.split(/(\{name\})/g).forEach(part => {
      if (part === '{name}') {
        node('span', content, { color: l.accent, fontSize: l.nameSize + '%' }).textContent = values.name;
      } else content.appendChild(document.createTextNode(D.expand(part, values)));
    });
    let min = 1, max = Math.round(l.size);
    while (min < max) {
      const mid = Math.ceil((min + max) / 2);
      content.style.fontSize = mid + 'px';
      if (content.scrollWidth <= l.w + 1 && content.scrollHeight <= l.h + 1) min = mid;
      else max = mid - 1;
    }
    content.style.fontSize = min + 'px';
    if (content.scrollWidth > l.w || content.scrollHeight > l.h) {
      content.style.transformOrigin = l.align + ' center';
      content.style.transform = 'scale(' + Math.min(1, l.w / content.scrollWidth, l.h / content.scrollHeight) + ')';
    }
  }

  function positionAt(l, t, duration) {
    const until = l.end > l.delay ? l.end : duration;
    if (!l.visible || t < l.delay || t >= until) return null;
    let x = l.x, y = l.y, scale = 1, alpha = l.opacity / 100;
    function effect(kind, k, sign) {
      if (kind === 'none') return;
      const q = 1 - k;
      alpha *= clamp(k * (kind === 'fade' ? 1 : 2.5));
      if (kind === 'slide') x -= sign * 450 * q * q;
      if (kind === 'rise') y += sign * 200 * q * q;
      if (kind === 'zoom') scale *= 0.38 + 0.62 * k;
      if (kind === 'bounce') scale *= Math.max(0.01, 1 - Math.cos(10 * k) * q * q);
      if (kind === 'float') y += Math.sin(k * 2 * Math.PI) * 26;
    }
    const phase = (t - l.delay) * l.speed / (l.enter === 'float' ? 1.5 : 0.5);
    const k = l.loop || phase < l.repeat ? phase % 1 : 1;
    effect(l.enter, k, 1);
    effect(l.exit, clamp((until - t) * l.speed / 0.45), -1);
    return { x, y, scale, alpha };
  }
  function pose(el, l, t, duration) {
    const pos = positionAt(l, t, duration);
    el.style.visibility = pos ? 'visible' : 'hidden';
    if (!pos) return false;
    const { x, y, scale, alpha } = pos;
    el.style.transform = 'translate(' + (x - l.w / 2) + 'px,' + (y - l.h / 2) + 'px) rotate(' + l.angle + 'deg) scale(' + (l.flipX ? -scale : scale) + ',' + (l.flipY ? -scale : scale) + ')';
    el.style.opacity = String(alpha);
    return true;
  }

  function create(message, canvas, defaultSound) {
    const design = D.normalize(message.design);
    const values = D.values({ ...message, eventType: design.event });
    if (!values.name || message.anonymous) {
      values.name = design.event === 'donation'
        ? ({ 'zh-TW': '匿名', en: 'Anonymous', ja: '匿名', ko: '익명', 'zh-CN': '匿名' }[message.lang] || 'Anonymous')
        : ({ 'zh-TW': '觀眾', en: 'Viewer', ja: '視聴者', ko: '시청자', 'zh-CN': '观众' }[message.lang] || 'Viewer');
    }
    const still = typeof message.frameAt === 'number';
    const pieces = window.AlertPieces.create(design, values, positionAt, still);
    const world = node('div', document.body, {
      position: 'absolute', left: '50%', top: '50%', width: '1920px', height: '1080px',
      overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none',
    });
    world.id = 'design-stage';
    let wholeScale = 1;
    const resize = () => { world.style.transform = 'translate(-50%, -50%) scale(' + Math.min(innerWidth / 1920, innerHeight / 1080) * wholeScale + ')'; };
    window.addEventListener('resize', resize);
    resize();
    const cleanup = [], layers = [], animations = [];
    let closed = false, draw = window.draw, audio, started = false, portrait = null, nativeDuration;
    const onStop = fn => cleanup.push(fn);
    const fail = error => {
      if (!closed && window.parent !== window) window.parent.postMessage({
        source: 'alert-show-stage', type: 'design-warning', id: message.id, error: error.message || 'MEDIA',
      }, location.origin);
    };
    function mediaReady(el, src) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => done(false), 1800);
        function done(ok) {
          clearTimeout(timer);
          el.onload = el.onerror = el.onloadeddata = null;
          if (ok) resolve(el); else reject(new Error('MEDIA'));
        }
        onStop(() => done(false));
        el.onload = el.onloadeddata = () => done(true);
        el.onerror = () => done(false);
        el.src = src;
      });
    }
    async function drawingImage(asset, motion, img = new Image()) {
      const src = media(asset);
      const type = asset.endsWith('.gif') ? 'image/gif' : asset.endsWith('.webp') ? 'image/webp' : '';
      if (!type || still || !window.ImageDecoder) return mediaReady(img, src);
      const controller = new AbortController();
      onStop(() => controller.abort());
      const timer = setTimeout(() => controller.abort(), 1800);
      try {
        const response = await fetch(src, { signal: controller.signal });
        if (!response.ok) throw new Error('MEDIA');
        const data = await response.arrayBuffer();
        if (closed) return;
        // WebP animations have the ANIMATION flag set in a VP8X chunk.
        if (type === 'image/gif' || (new Uint8Array(data)[15] === 88 && (new Uint8Array(data)[20] & 2))) {
          const animation = await window.AlertPieces.animation(data, type, motion, onStop, fail).catch(fail);
          if (closed) return;
          if (animation) { animations.push(animation); return animation.canvas; }
        }
        const url = URL.createObjectURL(new Blob([data], { type }));
        onStop(() => URL.revokeObjectURL(url));
        return mediaReady(img, url);
      } finally { clearTimeout(timer); }
    }
    async function prepare() {
      const jobs = [];
      const faces = new Map();
      const { code, sound } = design;
      let mascot;
      if (design.base.visible) {
        if (design.portrait) jobs.push(drawingImage(design.portrait, design.variant === 0 && ['sub','g1'].includes(design.tier)
          ? design.faceBox : design.base).then(img => { portrait = img; }));
        if (design.mascot) jobs.push(drawingImage(design.mascot, design.base).then(img => { mascot = img; }));
      }
      const gain = Number(message.volume) * sound.volume / 100;
      if (!still && gain > 0 && !message.muted && sound.enabled) {
        audio = new Audio();
        audio.preload = 'auto';
        audio.onerror = () => fail(new Error('MEDIA'));
        audio.src = sound.asset ? media(sound.asset) : defaultSound;
      }
      const native = Object.values(design.pieces);
      for (const l of [...design.layers, ...native]) {
        if (!l.visible || !l.type) continue;
        const piece = native.includes(l);
        const box = node('div', world, { position: 'absolute', top: 0, left: 0, width: l.w + 'px', height: l.h + 'px', display: 'flex', alignItems: 'center', visibility: 'hidden' });
        const layer = { el: box, l, piece };
        if (piece) box.hidden = true;
        else {
          if (l.behind) box.style.zIndex = '-1';
          if (l.hue || l.saturation !== 100 || l.brightness !== 100) {
            box.style.filter = 'hue-rotate(' + l.hue + 'deg) saturate(' + l.saturation + '%) brightness(' + l.brightness + '%)';
          }
        }
        layers.push(layer);
        if (l.type === 'text') {
          if (l.fontAsset && !faces.has(l.fontAsset)) {
            const font = new FontFace('design-' + l.fontAsset.slice(0, 16), 'url("' + media(l.fontAsset) + '")');
            faces.set(l.fontAsset, font);
            const ready = font.load().then(() => {
              if (!closed) { document.fonts.add(font); onStop(() => document.fonts.delete(font)); }
            });
            jobs.push(Promise.race([ready, new Promise(resolve => setTimeout(resolve, 1400))]));
          } else if (!l.fontAsset) {
            const ready = document.fonts.load(l.weight + ' ' + l.size + 'px "' + l.font + '"', D.expand(l.text, values));
            jobs.push(Promise.race([ready, new Promise(resolve => setTimeout(resolve, 400))]));
          }
        } else {
          const visual = node(l.type === 'video' ? 'video' : 'img', box, { width: '100%', height: '100%', objectFit: l.lock ? 'contain' : 'fill' });
          if (l.type === 'video') {
            layer.video = visual;
            visual.muted = true;
            visual.playsInline = true;
            visual.loop = l.loop;
            visual.playbackRate = l.speed;
            onStop(() => { visual.pause(); visual.removeAttribute('src'); visual.load(); });
          }
          const ready = piece && l.type === 'image' ? drawingImage(l.asset, l, visual) : mediaReady(visual, media(l.asset));
          jobs.push(ready.then(source => {
            if (piece && !closed) pieces.set(l, source);
          }).catch(e => { visual.remove(); throw e; }));
        }
      }
      if (code.enabled) {
        jobs.push(scriptResult(values, code.js, onStop).then(result => {
          if (!closed) codeLayer(world, code, { ...values, result });
        }));
      }
      await Promise.all(jobs.map(job => job.catch(fail)));
      if (closed) return;
      if ((portrait || mascot) && !(['sub', 'g1'].includes(design.tier) && design.variant === 0)) {
        draw = window.prepareAlertPortrait(portrait, mascot);
      }
      for (const { el, l, piece } of layers) if (l.type === 'text') {
        if (piece) pieces.text(l); else textLayer(el, l, values);
      }
      window.alertPortrait = portrait;
      window.alertCard = {};
      window.alertCardStyle = design.card;
      window.alertCaption = D.expand(design.caption, values);
      world.prepend(canvas);
      Object.assign(canvas.style, { position: 'absolute', left: 0, top: 0, width: design.base.w + 'px', height: design.base.h + 'px', objectFit: 'fill' });
    }

    function frame(t, original) {
      if (closed) return;
      nativeDuration = original;
      const b = design.base, duration = design.duration;
      const whole = positionAt({ ...design.whole, x: 0, y: 0, opacity: 100, visible: true }, t, duration);
      world.style.opacity = whole ? whole.alpha : 0;
      if (whole) {
        world.style.left = (50 + whole.x / 19.2) + '%';
        world.style.top = (50 + whole.y / 10.8) + '%';
        if (wholeScale !== whole.scale) { wholeScale = whole.scale; resize(); }
      }
      if (pose(canvas, b, t, duration)) {
        for (const animation of animations) animation.tick(t);
        if ((design.tier === 'sub' || design.tier === 'g1') && design.variant === 0) {
          for (const key of ['faceBox', 'titleBox', 'lineBox']) {
            const l = design[key], pos = positionAt(l, t, duration);
            window.alertCard[key] = pos ? {
              x: pos.x, y: pos.y, angle: l.angle, w: l.w * pos.scale, h: l.h * pos.scale, opacity: pos.alpha * 100,
            } : { visible: false };
          }
        }
        const end = b.end > b.delay ? b.end : duration;
        const phase = clamp((t - b.delay) / Math.max(0.01, end - b.delay));
        pieces.render(draw, t, phase, original, message.inspectParts);
      }
      for (const layer of layers) {
        const { el, l, video } = layer;
        const visible = layer.piece ? !!positionAt(l, t, duration) : pose(el, l, t, duration);
        if (video && visible && !layer.started) {
          layer.started = true;
          if (still && Number.isFinite(video.duration) && video.duration > 0) {
            video.currentTime = ((t - l.delay) * l.speed) % video.duration;
            if (layer.piece) video.onseeked = () => { video.onseeked = null; if (!closed) frame(t, original); };
          } else if (!still) video.play().catch(fail);
        } else if (video && !visible && !video.paused) video.pause();
      }
      world.style.visibility = 'visible';
      if (audio && t >= design.sound.delay) {
        const s = design.sound;
        const elapsed = t - s.delay;
        const tail = Math.min(duration - t, Number.isFinite(audio.duration) ? audio.duration - audio.currentTime : duration);
        const env = Math.min(s.fadeIn ? clamp(elapsed / s.fadeIn) : 1, s.fadeOut ? clamp(tail / s.fadeOut) : 1);
        audio.volume = clamp(message.volume * s.volume / 100 * env);
        if (!started) {
          started = true;
          if (!s.asset && duration > 0) audio.playbackRate = Math.max(0.25, Math.min(4, nativeDuration / duration));
          audio.play().catch(fail);
        }
      }
    }

    // Move the existing still frame during a drag. Keep decoded media, fonts and the
    // script result alive until pointer-up, when the editor sends the final draft.
    function reposition(key, box, t, ref) {
      if (closed || !still || !nativeDuration || !box) return;
      if (D.pieceKeys.includes(key) && !design.pieces[key] && ref) design.pieces[key] = D.piece(ref, design.duration);
      const item = Number.isInteger(key) ? design.layers[key] :
        ['base', 'faceBox', 'titleBox', 'lineBox'].includes(key) ? design[key] : D.pieceKeys.includes(key) ? design.pieces[key] : null;
      if (!item || ![box.x, box.y, box.w, box.h, t].every(Number.isFinite)) return;
      const resized = item.w !== box.w || item.h !== box.h;
      Object.assign(item, { x: box.x, y: box.y, w: box.w, h: box.h });
      if (resized) {
        const el = key === 'base' ? canvas : layers.find(layer => layer.l === item)?.el;
        if (el) {
          Object.assign(el.style, { width: item.w + 'px', height: item.h + 'px' });
          if (item.type === 'text') {
            if (item.ref) pieces.text(item); else { el.replaceChildren(); textLayer(el, item, values); }
          }
        }
      }
      frame(t, nativeDuration);
    }

    function stop() {
      if (closed) return;
      closed = true;
      window.removeEventListener('resize', resize);
      if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
      cleanup.forEach(fn => fn());
      if (world.contains(canvas)) {
        document.body.prepend(canvas);
        canvas.removeAttribute('style');
      }
      world.remove();
      window.alertPortrait = window.alertCard = window.alertCaption = window.alertCardStyle = null;
    }
    return { prepare, frame, reposition, stop, info: pieces.info, duration: design.duration, title: D.expand(design.title, values) };
  }
  window.AlertDesignPlayer = { create };
})();
