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

  const F = window.AlertFonts;
  const textLayers = new WeakMap();
  function textLayer(box, l, values) {
    // Text sprites replace their host's children, including on a live edit.
    const plate = l.surface && box.querySelector('.ad-plate-sheet');
    const art = window.AlertPieces.sprite(l, values);
    textLayers.set(box, art.attach(box));
    if (plate) box.prepend(plate);
  }

  const positionAt = D.poseAt;
  const filters = window.AlertPieces.filters;
  function colorFilter(l, pos) {
    const base = filters(l, pos);
    if (!pos.tear) return base;
    // Work on the rendered pixels. Shadows alone disappear inside opaque shots.
    if (pos.smear) return base + ' url(#ad-smear)';
    return base + ' url(#ad-split)' + (pos.skew > 0 ? ' hue-rotate(-12deg)' : '');
  }
  // A single, bounded scan-line filter is shared while the transition runs.
  function smear(t) {
    let filter = document.getElementById('ad-smear');
    if (!filter) {
      const source=document.getElementById('ad-split');
      filter=source.cloneNode(true);
      filter.id='ad-smear';
      const merge=filter.querySelector('feMerge');
      for (const tag of filter.querySelectorAll('feOffset[data-y],feMergeNode:not(:first-child)')) tag.remove();
      for (let i=0;i<23;i++){
        const slice=document.createElementNS(filter.namespaceURI,'feOffset');
        slice.setAttribute('in','rgb');
        slice.setAttribute('height',String(.007+((i*29)%19)*.0018));
        slice.setAttribute('result','line'+i);
        filter.insertBefore(slice,merge);
        const combine=document.createElementNS(filter.namespaceURI,'feMergeNode');
        combine.setAttribute('in','line'+i);merge.append(combine);
      }
      source.after(filter);
    }
    const beat=Math.floor(t*50);
    let i=0;
    for (const band of filter.querySelectorAll('feOffset[result]')) {
      band.setAttribute('y',String((i+.4+.4*Math.sin(beat*7+i*17))/23));
      band.setAttribute('dx',String(.17*Math.sin(beat*17+i*3.1)));
      i++;
    }
  }
  function pose(el, l, t, duration, cues, pos = positionAt(l,t,duration,cues)) {
    el.style.visibility = pos ? 'visible' : 'hidden';
    if (!pos) return false;
    l=pos.style||l;
    const { x, y, scale, alpha } = pos;
    el.style.transform = 'translate(' + (x - l.w / 2) + 'px,' + (y - l.h / 2) + 'px) rotate(' + pos.angle + 'deg) scale(' + (l.flipX ? -scale : scale) + ',' + (l.flipY ? -scale : scale) + ')';
    el.style.opacity = String(alpha);
    if (pos.smear) smear(t);
    if (pos.skew) el.style.transform += ' skewX(' + pos.skew + 'deg)';
    el.style.filter = colorFilter(l, pos);
    if (l.type === 'text') textLayers.get(el)?.draw(pos);
    return pos;
  }

  function create(message, canvas, defaultSound) {
    const design = D.normalize(message.design);
    const raw = D.values({ ...message, design:null, eventType: design.event });
    if (!raw.name || message.anonymous) {
      raw.name = design.event === 'donation'
        ? ({ 'zh-TW': '匿名', en: 'Anonymous', ja: '匿名', ko: '익명', 'zh-CN': '匿名' }[message.lang] || 'Anonymous')
        : ({ 'zh-TW': '觀眾', en: 'Viewer', ja: '視聴者', ko: '시청자', 'zh-CN': '观众' }[message.lang] || 'Viewer');
    }
    const values=D.mapped(design,raw);
    const copy=design.eventCopy;
    const eventCopy=copy?Object.fromEntries(Object.entries({
      title:copy.title,sub1:copy.byline,sub2:copy.detail,ticker:copy.ticker,medalText:copy.badge,unit:copy.unit??copy.title
    }).map(([key,s])=>[key,D.expand(s,values)])):null;
    const metric=D.metric[design.visualEvent]||D.metric[design.event];
    const quantity=metric&&design.visualEvent?D.quantity(values[metric]):null;
    const cues = D.resolveCues(design, values);
    const still = typeof message.frameAt === 'number';
    const surfaces=new Map();
    const pieces = window.AlertPieces.create(design, values, positionAt, still, surfaces);
    const world = node('div', document.body, {
      position: 'absolute', left: '50%', top: '50%', width: '1920px', height: '1080px',
      overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none',
    });
    world.id = 'design-stage';
    const light = node('div', world, { position:'absolute', inset:'-50%', zIndex:1, opacity:0, visibility:'hidden' });
    let wholeScale = 1, wholeAngle = 0, wholeSkew = 0;
    const resize = () => { world.style.transform = 'translate(-50%, -50%) rotate(' + wholeAngle + 'deg) scale(' + Math.min(innerWidth / 1920, innerHeight / 1080) * wholeScale + ') skewX(' + wholeSkew + 'deg)'; };
    window.addEventListener('resize', resize);
    resize();
    const cleanup = [], layers = [], animations = [], masks = new Map();
    const comp=window.AlertComposition.expand(design,values,cues);
    const needsGlow=l=>l.glow||l.tracks?.glow?.length;
    const scene = comp.list.filter(l => l.effect!=='paint' && l.effect!=='component' && !(D.isFrame(l)&&l.shape==='none') && l.type === 'effect' && l.visible && (l.effect !== 'art' || needsGlow(l)));
    // Inactive time spans need no backing store. Bound the pixel budget even for a dense scene.
    const area = scene.reduce((sum, l) => sum + l.w * l.h * (D.isFrame(l) ? 2 : 1), 0)
      + comp.list.reduce((sum,l)=>sum+(l.visible&&l.warp?l.w*l.h*(needsGlow(l)?4:2):0),0);
    const sheetCount=comp.list.filter(l=>l.visible&&l.surface&&l.effect!=='paint').length;
    const sheetBudget=38000000/Math.max(1,sheetCount);
    let ticks=0,meterStart=0;
    let resolution = Math.min(1, Math.max(0.5, innerWidth / 1920), Math.sqrt(38000000 / Math.max(1, area)));
    const initial=resolution;
    function surface(box) {
      const sheet = node('canvas', box, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
      sheet.width = sheet.height = 1;
      return sheet;
    }
    function plate(layer,pos) {
      const sheet=layer.plate,l=pos?.style||layer.l,s=l.surface;
      if(!pos){
        if(sheet.width!==1||sheet.height!==1)sheet.width=sheet.height=1;
        return;
      }
      if(!s)return;
      const box={x:l.w/2,y:l.h/2,w:l.w,h:l.h};
      const b=window.AlertSurface.bounds(s,box);
      const margin=s.strokeWidth+2,w=Math.ceil(b.w+2*margin),h=Math.ceil(b.h+2*margin);
      const scale=Math.min(resolution,3840/w,2160/h,Math.sqrt(sheetBudget/(w*h)));
      const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
      const dirty=sheet.width!==width||sheet.height!==height;
      if(!dirty&&!pos.style&&!s.asset)return;
      if(dirty){sheet.width=width;sheet.height=height;}
      const x=b.x-w/2,y=b.y-h/2;
      Object.assign(sheet.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto',width:w+'px',height:h+'px'});
      const ctx=sheet.getContext('2d');
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);
      ctx.setTransform(width/w,0,0,height/h,-x*width/w,-y*height/h);
      window.AlertSurface.draw(ctx,s,box,surfaces.get(layer.l));
    }
    function paint(layer, pos) {
      const { sheet, rim, clip, image } = layer;
      const l=pos?.style||layer.l;
      if (!pos) {
        if (sheet.width > 1) sheet.width = sheet.height = 1;
        if (rim && rim.width > 1) rim.width = rim.height = 1;
        return;
      }
      const w = Math.ceil(l.w * resolution), h = Math.ceil(l.h * resolution);
      const dirty = sheet.width !== w || sheet.height !== h;
      if (l.effect === 'art') {
        if (l.glowCycle) sheet.style.filter = 'hue-rotate(' + Math.round(pos.cycle * 360) + 'deg)';
        const stampKey=l.glow+' '+l.glowColor;
        if ((!dirty && layer.stampKey===stampKey) || !image) return;
        layer.stampKey=stampKey;
        sheet.width = w;
        sheet.height = h;
        window.AlertGraphics.sticker(sheet, l, image);
        return;
      }
      const graphics = D.isFrame(l) || ['shape','ticker','badge'].includes(l.effect);
      if (!dirty && !pos.style && (clip || l.effect === 'shape')) return;
      function start(target) {
        if (dirty) { target.width = w; target.height = h; }
        const ctx = target.getContext('2d');
        ctx.setTransform(w / l.w, 0, 0, h / l.h, 0, 0);
        ctx.clearRect(0, 0, l.w, l.h);
        return ctx;
      }
      if (clip) {
        clip.style.overflow = l.shape === 'none' ? 'visible' : 'hidden';
        clip.style.clipPath = window.AlertGraphics.clip(l);
        window.AlertGraphics.rim(start(rim), l);
      }
      const ctx = start(sheet);
      ctx.save();
      try {
        const painter = graphics ? window.AlertGraphics : window.AlertEffects;
        painter.paint(ctx, l, values, pos.elapsed, pos, image);
      } finally { ctx.restore(); }
    }
    let ink, closed = false, draw = window.draw, soundtrack, drawing, portrait = null, nativeDuration;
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
      const { code } = design;
      let mascot;
      if (design.base.visible) {
        if (design.portrait) jobs.push(drawingImage(design.portrait, design.variant === 0 && ['sub','g1'].includes(design.tier)
          ? design.faceBox : design.base).then(img => { portrait = img; }));
        if (design.mascot) jobs.push(drawingImage(design.mascot, design.base).then(img => { mascot = img; }));
      }
      soundtrack=window.AlertComposition.soundtrack({design,message,defaultSound,media,fail,onStop,still});
      const native = [...Object.values(design.pieces), design.titleBox, design.lineBox];
      const batches=window.AlertComposition.batches(design);
      ink=window.AlertBrushRenderer.create({comp,design,values,world,canvas,surfaces,media,mediaReady,jobs,still,onStop,lang:message.lang});
      for (const l of [...comp.list,...native,design.faceBox]) {
        if(l.visible&&l.surface?.asset){
          jobs.push(drawingImage(l.surface.asset,l).then(source=>surfaces.set(l,source)));
        }
      }
      for (const l of [...comp.list, ...native]) {
        if(l.effect==='paint'){
          if(l.fontAsset || l.brush.params.family && (l.systemFont || l.font===l.brush.params.family))jobs.push(F.load(l,values,onStop));
          const part=ink.make(l);
          if(part)layers.push(part);
          continue;
        }
        if(batches.has(l)){
          const group=batches.get(l);
          if(!group)continue;
          const batch=window.AlertComposition.sprites(group,world,comp.sample);
          if(batch){layers.push({l,batch});continue;}
          for(const item of group)batches.delete(item);
        }
        if (!l.visible || !l.type) continue;
        let parent = l;
        while (parent.inside && parent.visible) parent = comp.groups.get(parent.inside);
        if (!parent.visible) continue;
        const piece = native.includes(l);
        const box = node('div', world, { position: 'absolute', top: 0, left: 0, width: l.w + 'px', height: l.h + 'px', display: 'flex', alignItems: 'center', visibility: 'hidden' });
        const layer = { el: box, l, piece };
        if(l.blend && l.blend!=='normal') box.style.mixBlendMode=l.blend;
        else if (l.particles?.blend==='add') box.style.mixBlendMode='plus-lighter';
        if (piece) box.hidden = true;
        else if (l.behind && (!l.inside || comp.scopes.get(l)?.wrapper.group===l.inside)) box.style.zIndex = '-1';
        layers.push(layer);
        if(!piece&&l.surface){
          layer.plate=surface(box);
          layer.plate.className='ad-plate-sheet';
          layer.plate.style.zIndex='-1';
          if(l.effect==='shape')continue;
        }
        if (l.type === 'effect') {
          const group=D.isFrame(l)||l.effect==='component';
          if ((!group || (l.effect!=='component' && l.shape !== 'none')) && (l.effect !== 'art' || (needsGlow(l) && l.icon !== 'custom'))) layer.sheet = surface(box);
          if (group) {
            layer.clip = node('div', box, { position: 'absolute', inset: '0', overflow: l.shape === 'none' ? 'visible' : 'hidden' });
            if (layer.sheet) layer.rim = surface(box);
            masks.set(comp.containers.get(l)||l.group, layer);
            if(comp.scopes.get(l)?.wrapper===l) layer.light=node('div',box,{position:'absolute',inset:'0',opacity:0,pointerEvents:'none'});
          }
          if (l.icon && !(l.icon === 'ship' && ['fleet','wave'].includes(l.effect))) {
            const img = node('img', l.effect === 'art' ? box : null, { width: '100%', height: '100%', objectFit: l.lock ? 'contain' : 'fill' });
            if (layer.sheet && l.effect === 'art') img.style.position = 'relative';
            const src = l.icon === 'custom' ? media(l.asset) : 'assets/' + l.icon + '.webp';
            jobs.push(mediaReady(img, src).then(result => { layer.image = result; }));
          }
        } else if (l.type === 'text') {
          const ready = F.load(l, values, onStop);
          jobs.push(Promise.race([ready, new Promise(resolve => setTimeout(resolve, l.fontAsset || l.systemFont ? 1500 : 400))]));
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
      // Keep a panel's children in local pixel coordinates, between its fill and its outline.
      for (const layer of layers) if (layer.l.inside && !layer.piece) {
        layer.parent = masks.get(layer.l.inside);
        if (layer.parent) layer.parent.clip.appendChild(layer.el);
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
      for (const layer of layers) {
        const { l, el } = layer;
        if(!layer.piece&&l.warp)layer.warp=window.AlertDynamics.attach(el,l);
        if (!layer.piece && (l.stack?.length || l.grade)) {
          layer.stack = window.AlertStack.create(el,layer.ink?{...l,w:1920,h:1080}:l);
          layer.sample = time => comp.local(l,time);
          onStop(() => layer.stack.stop());
        }
        layer.parents = [];
        for (let parent = layer.parent; parent; parent = parent.parent) layer.parents.push(parent.l);
      }
      if(code.enabled && code.draw?.trim()){
        try {
          drawing=await window.AlertDrawing.create({world,design,values,onStop,fail,still,media,layers,frameAt:message.frameAt});
        } catch(e){fail(e);}
        if(closed)return;
      }
      window.alertPortrait = portrait;
      window.alertCard = {};
      window.alertCardStyle = design.card;
      window.alertCaption = D.expand(design.caption, values) || eventCopy?.sub1 || '';
      world.prepend(canvas);
      Object.assign(canvas.style, { position: 'absolute', left: 0, top: 0, width: (ink?.direct?1920:design.base.w) + 'px', height: (ink?.direct?1080:design.base.h) + 'px', objectFit: 'fill' });
    }

    function frame(t, original) {
      if (closed) return;
      nativeDuration=original;
      if(cues.context)cues.context.original=original;
      comp.reset();
      const b = design.base, duration = design.duration;
      ink?.reset();
      const whole = D.wholeAt(design,t,cues);
      light.style.visibility = whole?.flash > 0 ? 'visible' : 'hidden';
      if (whole?.flash > 0) {
        light.style.backgroundColor = whole.flashColor;
        light.style.opacity = whole.flash / 100;
      }
      world.style.opacity = whole ? whole.alpha : 0;
      if (whole) {
        if (whole.smear) smear(t);
        else if (whole.tear) {
          const split = document.getElementById('ad-split');
          const beat = Math.floor(t * 36);
          for (const strip of split.querySelectorAll('feOffset')) {
            const dx = Number(strip.dataset.dx);
            strip.setAttribute('dx', dx * whole.tear * (beat % 2 ? -1 : 1));
            if (strip.dataset.y) strip.setAttribute('y', Number(strip.dataset.y) + 0.055 * Math.sin(beat * 7 + dx * 500));
          }
        }
        world.style.left = (50 + whole.x / 19.2) + '%';
        world.style.top = (50 + whole.y / 10.8) + '%';
        world.style.filter = colorFilter(design.whole, whole);
        if (wholeScale !== whole.scale || wholeAngle !== whole.angle || wholeSkew !== whole.skew) {
          wholeScale = whole.scale; wholeAngle = whole.angle; wholeSkew = whole.skew; resize();
        }
      }
      for(const animation of animations)animation.tick(t);
      if (pose(canvas, b, t, duration)) {

        if ((design.tier === 'sub' || design.tier === 'g1') && design.variant === 0) {
          for (const key of ['faceBox', 'titleBox', 'lineBox']) {
            const l = design[key], pos = positionAt(l, t, duration);
            window.alertCard[key] = pos ? {
              x: pos.x, y: pos.y, angle: pos.angle, pos, filter: filters(l, pos), paint: pieces.card(l), w: l.w * pos.scale, h: l.h * pos.scale, opacity: pos.alpha * 100,
            } : { visible: false };
          }
        }
        const end = b.end > b.delay ? b.end : duration;
        const phase = clamp((t - b.delay) / Math.max(0.01, end - b.delay));
        pieces.render(draw, t, phase, original, message.inspectParts);
      }
      for (const layer of layers) {
        if(layer.ink){
          if(layer.parents.every(p=>comp.sample(p,t)))layer.ink(t);
          else layer.el.style.visibility='hidden';
          if(layer.stack)layer.stack.update(comp.sample(layer.l,t),comp.time(layer.l,t),layer.sample);
          continue;
        }
        if(layer.batch){layer.batch(t,resolution);continue;}
        const { el, l, video } = layer;
        const active = layer.parents.every(p => comp.sample(p,t));
        const visible = active && (layer.piece ? positionAt(l, t, duration) : pose(el,l,t,duration,cues,comp.sample(l,t)));
        if(layer.light){
          layer.light.style.opacity=(visible?.flash||0)/100;
          if(visible?.flash)layer.light.style.backgroundColor=visible.flashColor;
        }
        if (!active) el.style.visibility = 'hidden';
        if (layer.plate)plate(layer,visible);
        if (layer.sheet) paint(layer, visible);
        layer.warp?.draw(visible||null,resolution);
        if (layer.stack) layer.stack.update(visible || null,comp.time(l,t),layer.sample);
        if(visible&&l.mask)window.AlertMask.apply(el,l.mask,comp.time(l,t));
        if (video && visible && (!layer.started || layer.restartAt !== visible.restartAt)) {
          layer.started = true;
          layer.restartAt = visible.restartAt;
          if ((still || visible.restartAt != null) && Number.isFinite(video.duration) && video.duration > 0) {
            video.currentTime = (visible.elapsed * l.speed) % video.duration;
            if (layer.piece) video.onseeked = () => { video.onseeked = null; if (!closed) frame(t, original); };
          }
          if (!still) video.play().catch(fail);
        } else if (video && !visible && layer.started) {
          layer.started = false;
          if (!video.paused) video.pause();
        }
      }
      world.style.visibility = 'visible';
      soundtrack(t,original);
      if(!still){
        const now=performance.now();
        if(!meterStart)meterStart=now;
        ticks++;
        if(now-meterStart>=1000){
          const fps=Math.round((ticks-1)*1000/(now-meterStart));
          if(fps<24)resolution=Math.max(initial*.4,resolution*.8);
          else if(fps>=48)resolution=Math.min(initial,resolution*1.04);
          if(message.meter) window.parent.postMessage({source:'alert-show-stage',type:'design-meter',id:message.id,
            fps,quality:Math.round(resolution*100)},location.origin);
          meterStart=now; ticks=1;
        }
      }
      return drawing?.frame(t);
    }

    // Move the existing still frame during a drag. Keep decoded media, fonts and the
    // script result alive until pointer-up, when the editor sends the final draft.
    function repositionMany(items,t){
      if(closed||!still||!nativeDuration||!Number.isFinite(t)||items.length>D.maxLayers)return;
      for(const item of items)if(Number.isInteger(item?.key))reposition(item.key,item.box,t,null,true);
      frame(t,nativeDuration);
    }
    function reposition(key, box, t, ref, batch=false) {
      if (closed || !still || !nativeDuration || !box) return;
      if (D.pieceKeys.includes(key) && !design.pieces[key] && ref) design.pieces[key] = D.piece(ref, design.duration);
      const item = Number.isInteger(key) ? design.layers[key] :
        ['base', 'faceBox', 'titleBox', 'lineBox'].includes(key) ? design[key] : D.pieceKeys.includes(key) ? design.pieces[key] : null;
      if (!item || ![box.x, box.y, box.w, box.h, t].every(Number.isFinite)) return;
      const resized = item.w !== box.w || item.h !== box.h;
      Object.assign(item, { x: box.x, y: box.y, w: box.w, h: box.h });
      if(box.tracks && item.tracks){
        try { item.tracks=window.AlertMotion.tracks(box.tracks,design.duration,D.curves,D.bezier); }
        catch { return; }
      }
      const frameKey = box.frame && item.frames.find(k => k.at === box.frame.at);
      if (frameKey && [box.frame.dx, box.frame.dy, box.frame.zoom].every(Number.isFinite)) {
        const { dx, dy, zoom } = box.frame;
        Object.assign(frameKey, { dx, dy, zoom });
      }
      if(item.effect==='paint' && Number.isFinite(box.groupScale))item.groupScale=box.groupScale;
      if (resized && item.effect!=='paint') {
        const el = key === 'base' ? canvas : layers.find(layer => layer.l === item)?.el;
        if (el) {
          Object.assign(el.style, { width: item.w + 'px', height: item.h + 'px' });
          if (item.type === 'text') {
            if (item.ref || key === 'titleBox' || key === 'lineBox') pieces.text(item); else textLayer(el, item, values);
          }
        }
      }
      if(!batch)frame(t, nativeDuration);
    }

    function stop() {
      if (closed) return;
      closed = true;
      window.removeEventListener('resize', resize);
      cleanup.forEach(fn => fn());
      if (world.contains(canvas)) {
        document.body.prepend(canvas);
        canvas.removeAttribute('style');
      }
      world.remove();
      window.alertPortrait = window.alertCard = window.alertCaption = window.alertCardStyle = null;
    }
    function info() {
      const extents = {};
      for (const [key, l] of Object.entries({ ...design.pieces, titleBox: design.titleBox, lineBox: design.lineBox })) {
        const size = pieces.extent(l);
        if (size) extents[key] = size;
      }
      for (const { l, el, piece } of layers) {
        const art = !piece && textLayers.get(el);
        if (art && !comp.scopes.has(l)) extents[design.layers.indexOf(l)] = art.extent;
      }
      return { ...pieces.info(), extents,inkBoxes:ink?.boxes };
    }
    return { prepare, frame, reposition, repositionMany, stop, info, values, eventCopy, quantity, duration: design.duration, title: D.expand(design.title, values) };
  }
  window.AlertDesignPlayer = { create };
})();
