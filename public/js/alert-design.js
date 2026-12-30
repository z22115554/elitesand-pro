/* 通知編輯器、舞台與本機模板庫共用的檔案格式。所有座標是 1920×1080 的中心點，時間一律秒。 */
(function (factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('../alert-show/catalog.json'));
  else window.AlertDesign = factory();
})(function (catalog) {
  'use strict';
  const events = ['sub', 'resub', 'gift', 'follow', 'raid', 'donation'];
  const effects = ['none', 'fade', 'slide', 'bounce', 'zoom', 'float', 'rise', 'leftIn', 'rightIn', 'topIn', 'slam', 'glitch'];
  const maxLayers = 64;
  const icons = ['girl','mascot','ship','anchor','gift_body','lamp','rocket','crest','fin_arch','xmas10_cflake','xmas10_star','xmas10_tree'];
  const shapes = ['rect','ellipse','scope','panel','slant'];
  const finishes = ['plain','gold','ice','prism'];
  // Independent drawing tools. Sizes are in stage pixels, times are local to the layer.
  const tools = {
    frame: { w: 850, h: 850, shape: 'scope', border: 34, edge: '#2b1a3a', color: '#3a8ae8', color2: '#c8f0ff' },
    shape: { w: 900, h: 128, shape: 'slant', slant: -4, slantRight: -4, border: 5,
      edge: '#ffe14a', color: '#251353', color2: '#120836' },
    art: { w: 800, h: 1200, icon: 'girl', lock: true },
    ticker: { w: 1920, h: 88, border: 5, edge: '#ffe14a', color: '#ff2a4a', color2: '#b8001e', ink: '#fff6c0', size: 50 },
    badge: { w: 388, h: 140, border: 8, edge: '#ffffff', color: '#fff6c0', color2: '#a86400', size: 70, multi: true },
    rays: { count: 36, multi: true, color: '#ffe14a', color2: '#7a3cff' },
    lines: { count: 90, intensity: 70 }, clouds: { w: 840, h: 280, count: 4, intensity: 80 },
    ocean: { w: 1920, h: 280, count: 3, intensity: 65, color: '#8fd6ff', color2: '#1f74e0' },
    fleet: { w: 740, h: 245, icon: 'ship', rows: 3, count: 18, grow: 1.6, intensity: 65 },
    wave: { icon: 'ship', count: 5, grow: 0.85, intensity: 85, color: '#8fd6ff', color2: '#1f74e0' },
    fireworks: { count: 6, multi: true, intensity: 90 }, coins: { count: 72, intensity: 100 },
    confetti: { count: 160, multi: true, intensity: 90 }, led: { count: 96, multi: true, intensity: 90 },
    burst: { count: 1, grow: 0.45, intensity: 90 }, flash: { count: 1, grow: 0.14, intensity: 65 },
  };
  const fonts = ['Noto Sans TC', 'LXGW WenKai TC', 'Dela Gothic One', 'Noto Sans JP', 'Noto Sans KR', 'Arial', 'Georgia', 'monospace'];
  const vars = ['name', 'months', 'count', 'amount', 'message', 'viewers', 'event'];
  // Named drawing groups inside the original animations. Store only the groups the user edited.
  const pieceKeys = ['figure','pet','heading','byline','amount','message','plate','rim','effect','backdrop',
    'badge','item','confetti','ticker','accent','intro','sleigh','tree','globe','snow','gift','star','ribbon',
    'lights','vehicle','bubble','stamp','paper','wave','flakes','globeSnow',
    'openingTitle','openingCount','middleTitle','middleCount','middleName','middleLabel','reaction','cue',
    'scopeRim','panelRim','rays','glints'];
  const colorFx = ['none', 'tint', 'rainbow', 'pulse', 'cycle'];
  const maxFrames = 48;
  const kinds = { image: ['png', 'webp', 'gif', 'jpg'], video: ['webm'], audio: ['wav', 'mp3', 'ogg'], font: ['woff2', 'ttf'] };
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const str = (v, n) => typeof v === 'string' ? v.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '').slice(0, n) : '';
  const pick = (v, a, fallback = a[0]) => a.includes(v) ? v : fallback;
  const color = (v, def) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : def;
  function check(ok) { if (!ok) throw new TypeError('INVALID_DESIGN'); }
  function asset(v, kind) {
    if (v == null || v === '') return '';
    check(typeof v === 'string' && /^[0-9a-f]{64}\.[a-z0-9]{3,5}$/.test(v) && kinds[kind].includes(v.slice(65)));
    return v;
  }
  function layout(v, w, h, x = 960, y = 540) {
    return {
      x: num(v.x, 0, 1920, x), y: num(v.y, 0, 1080, y),
      w: num(v.w, 12, 3840, w), h: num(v.h, 12, 2160, h),
      angle: num(v.angle, -180, 180, 0), opacity: num(v.opacity, 0, 100, 100),
      visible: v.visible !== false, lock: v.lock !== false,
    };
  }
  function keyframe(v, duration) {
    check(obj(v));
    return {
      at: Math.round(num(v.at, 0, duration, 0) * 100) / 100,
      dx: num(v.dx, -1920, 1920, 0), dy: num(v.dy, -1080, 1080, 0),
      zoom: num(v.zoom, 1, 400, 100), turn: num(v.turn, -720, 720, 0),
      alpha: num(v.alpha, 0, 100, 100), shift: num(v.shift, -720, 720, 0),
      colorFx: pick(v.colorFx, colorFx), tone: color(v.tone, '#ffc762'),
      curve: pick(v.curve, ['linear', 'smooth', 'hold']),
      caption: str(v.caption, 160), face: pick(v.face, finishes, ''),
    };
  }
  // Every clock uses seconds from the start of the notification, including editor seeks.
  function frameAt(l, t) {
    const keys = l.frames;
    if (!keys?.length) return null;
    let a = keys[0], b;
    for (const k of keys) {
      if (k.at <= t) a = k;
      else { b = k; break; }
    }
    if (!b || a === b || a.curve === 'hold' || a.at === t) return a;
    const s = (t - a.at) / (b.at - a.at);
    const k = a.curve === 'smooth' ? s * s * (3 - 2 * s) : s;
    const v = { ...a };
    for (const key of ['dx','dy','zoom','turn','alpha','shift']) v[key] += (b[key] - a[key]) * k;
    if (a.tone !== b.tone) {
      v.tone = '#' + [1,3,5].map(i => {
        const low = parseInt(a.tone.slice(i, i + 2), 16);
        const high = parseInt(b.tone.slice(i, i + 2), 16);
        return Math.round(low + (high - low) * k).toString(16).padStart(2, '0');
      }).join('');
    }
    return v;
  }
  function motion(v, duration) {
    check(v.frames == null || (Array.isArray(v.frames) && v.frames.length <= maxFrames));
    const frames = (v.frames || []).map(k => keyframe(k, duration)).sort((a,b) => a.at - b.at);
    return {
      frames: frames.filter((k, i) => k.at !== frames[i + 1]?.at), colorFx: pick(v.colorFx, colorFx),
      tone: color(v.tone, '#ffc762'), period: num(v.period, 0.5, 12, 2),
      shake: num(v.shake, 0, 80, 0),
      delay: num(v.delay, 0, duration, 0), end: num(v.end, 0, duration, 0),
      enter: pick(v.enter, effects), exit: pick(v.exit, effects),
      speed: num(v.speed, 0.2, 4, 1), repeat: Math.round(num(v.repeat, 1, 30, 1)), loop: v.loop === true,
    };
  }
  function poseAt(l, t, duration) {
    const until = l.end > l.delay ? l.end : duration;
    if (l.visible === false || t < l.delay || t >= until) return null;
    const f = frameAt(l, t);
    let x = (l.x || 0) + (f?.dx || 0), y = (l.y || 0) + (f?.dy || 0);
    let scale = (f?.zoom ?? 100) / 100, alpha = (l.opacity ?? 100) * (f?.alpha ?? 100) / 10000;
    const elapsed = t - l.delay;
    let skew = 0, tear = 0;
    if (l.shake) {
      const beat = Math.floor(elapsed * 30);
      x += Math.sin(beat * 27.3) * l.shake;
      y += Math.sin(beat * 81.5) * l.shake * 0.7;
    }
    function effect(kind, k, sign) {
      if (kind === 'none') return;
      const q = 1 - k;
      alpha *= Math.min(1, k * (kind === 'fade' ? 1 : 2.5));
      if (kind === 'slide') x -= sign * 450 * q * q;
      if (kind === 'rise') y += sign * 200 * q * q;
      if (kind === 'zoom') scale *= 0.38 + 0.62 * k;
      if (kind === 'bounce') scale *= Math.max(0.01, 1 - Math.cos(10 * k) * q * q);
      if (kind === 'float') y += Math.sin(k * 2 * Math.PI) * 26;
      if (kind === 'leftIn') x -= 2080 * q ** 4;
      if (kind === 'rightIn') x += 2080 * q ** 4;
      if (kind === 'topIn') y -= 1280 * q ** 4;
      if (kind === 'slam') scale *= 1 + 2 * q * q * Math.cos(6 * k);
      if (kind === 'glitch') {
        const beat = Math.floor(t * 36);
        tear = Math.max(tear, q);
        x += q * Math.sin(beat * 12.4) * 180;
        skew = q * Math.sin(beat * 4.1) * 27;
        scale *= 1 + q * 0.22;
      }
    }
    const phase = (t - l.delay) * l.speed / (l.enter === 'float' ? 1.5 : 0.5);
    effect(l.enter, l.loop || phase < l.repeat ? phase % 1 : 1, 1);
    effect(l.exit, Math.min(1, (until - t) * l.speed / 0.45), -1);
    const fx = f?.colorFx ?? l.colorFx, cycle = (t - l.delay) / l.period % 1;
    if (fx === 'pulse') alpha *= 0.7 + Math.cos(cycle * 2 * Math.PI) * 0.3;
    return { x, y, scale, alpha, angle: (l.angle || 0) + (f?.turn || 0),
      elapsed, caption: f?.caption || '', face: f?.face || l.finish, skew, tear, fx, tone: f?.tone || l.tone, cycle, hue: (l.hue || 0) + (f?.shift || 0) };
  }
  function tint(v) {
    return { hue: num(v.hue, -180, 180, 0), saturation: num(v.saturation, 0, 250, 100),
      brightness: num(v.brightness, 0, 200, 100) };
  }
  function isFrame(l) { return l?.type === 'effect' && l.effect === 'frame'; }
  function layer(v, duration = 60) {
    check(obj(v) && ['text', 'image', 'video','effect'].includes(v.type));
    const text = v.type === 'text';
    const tool = v.type === 'effect';
    if (tool) {
      check(typeof v.effect === 'string' && Object.hasOwn(tools, v.effect));
      v = { w: 1920, h: 1080, lock: false, ...tools[v.effect], ...v };
    }
    const out = { type: v.type, ...layout(v, text ? 1120 : 460, text ? 180 : 460), ...motion(v, duration),
      behind: v.behind === true, flipX: v.flipX === true, flipY: v.flipY === true, ...tint(v) };
    out.label = str(v.label, 36);
    if (v.type === 'image' || v.type === 'video' || (tool && v.effect === 'art')) {
      out.glow = num(v.glow, 0, 28, 0);
      out.glowColor = color(v.glowColor, '#ffcc45');
      out.glowCycle = v.glowCycle === true;
    }
    out.inside = isFrame(v) ? 0 : Math.round(num(v.inside, 0, maxLayers, 0));
    if (out.inside) {
      out.x = num(v.x, -1920, 3840, out.x);
      out.y = num(v.y, -1080, 2160, out.y);
    }
    if (tool) {
      const art = ['art','fleet','wave'].includes(v.effect);
      const icon = art ? pick(v.icon, [...icons, 'custom'], tools[v.effect].icon) : '';
      const file = icon === 'custom' ? asset(v.asset, 'image') : '';
      check(icon !== 'custom' || !!file);
      return Object.assign(out, {
        effect: v.effect, icon, asset: file,
        group: isFrame(v) ? Math.round(num(v.group, 1, maxLayers, 1)) : 0,
        shape: pick(v.shape, shapes), slant: num(v.slant, -45, 45, 0), slantRight: num(v.slantRight, -45, 45, 0),
        fillOpacity: num(v.fillOpacity, 0, 100, 100), border: num(v.border, 0, 60, 0), edge: color(v.edge, '#151126'),
        color: color(v.color, '#ffffff'), color2: color(v.color2, '#ffce51'), ink: color(v.ink, '#ffffff'),
        text: str(v.text, 180), size: num(v.size, 8, 320, 64),
        count: Math.round(num(v.count, 0, 240, 1)), rows: Math.round(num(v.rows, 1, 6, 1)),
        crew: Math.round(num(v.crew, 0, 2, 0)), rate: num(v.rate, 0.1, 5, 1),
        intensity: num(v.intensity, 0, 100, 75), grow: num(v.grow, 0, 60, 0),
        multi: v.multi === true, reverse: v.reverse === true,
      });
    }
    if (!text) {
      out.asset = asset(v.asset, v.type);
      check(out.asset);
      return out;
    }
    return Object.assign(out, {
      text: str(v.text, 500), font: pick(v.font, fonts), fontAsset: asset(v.fontAsset, 'font'),
      finish: pick(v.finish, finishes), depth: num(v.depth, 0, 40, 0), rim: num(v.rim, 0, 24, 0),
      countUp: num(v.countUp, 0, 60, 0),
      autoFit: v.autoFit === true, originalText: v.originalText === true,
      systemFont: str(v.systemFont, 256), systemFontId: typeof v.systemFontId === 'string' && /^[A-Za-z0-9_-]{16,32}$/.test(v.systemFontId) ? v.systemFontId : '',
      size: num(v.size, 8, 320, 78), weight: pick(v.weight, [100, 200, 300, 400, 500, 600, 700, 800, 900], 900),
      color: color(v.color, '#ffffff'), accent: color(v.accent, '#ffcc65'), nameSize: num(v.nameSize, 25, 300, 100),
      outline: num(v.outline, 0, 30, 6), stroke: color(v.stroke, '#211929'), shadow: num(v.shadow, 0, 60, 8),
      align: pick(v.align, ['center', 'left', 'right']), wrap: v.wrap === true,
      spacing: num(v.spacing, -10, 60, 0), leading: num(v.leading, 0.8, 2.5, 1.2),
    });
  }
  function piece(v, duration = 60) {
    check(obj(v) && v.type !== 'effect');
    const r = layout(v.ref || v, 360, 200);
    const { x, y, w, h } = r;
    const p = v.type ? layer(v, duration) : { ...layout(v, w, h, x, y), ...motion(v, duration),
      flipX: v.flipX === true, flipY: v.flipY === true, ...tint(v) };
    return { ...p, ref: { x, y, w, h } };
  }
  function choices(event, data = catalog) {
    const group = event === 'resub' || event === 'follow' ? 'sub' : event;
    const rows = group === 'donation' ? data.donation : data.tiers.filter(t => t.group === group);
    return rows.flatMap(t => t.variants.map(v => ({ tier: t.id, ...v })))
      // These five use the editable headline/name line, without a subscription-specific scene.
      .filter(v => event !== 'follow' || v.index < 5);
  }
  function normalize(input, data = catalog) {
    check(obj(input) && input.version === 1 && events.includes(input.event));
    const { tier, variant, event } = input;
    check(typeof tier === 'string' && Number.isInteger(variant));
    const match = data && choices(event, data).find(v => v.tier === tier && v.index === variant);
    check(!data || match);
    check(Array.isArray(input.layers) && input.layers.length <= maxLayers);
    const duration = num(input.duration, 1, 60, match?.dur || 4);
    const layers = input.layers.map(v => layer(v, duration));
    const groups = layers.filter(isFrame).map(l => l.group);
    check(groups.length === new Set(groups).size && layers.every(l => !l.inside || groups.includes(l.inside)));
    const b = input.base || {}, a = input.sound || {}, c = input.code || {};
    const card = input.card || {};
    const pieces = {};
    if (input.pieces != null) {
      check(obj(input.pieces));
      for (const [key, value] of Object.entries(input.pieces)) {
        check(pieceKeys.includes(key));
        pieces[key] = piece(value, duration);
      }
    }
    if (!input.splitParts) {
      const inherit = (key, from) => {
        if (pieces[from] && !pieces[key]) pieces[key] = piece(pieces[from], duration);
      };
      if (tier === 'r4' && variant < 2) {
        for (const key of ['openingTitle','middleTitle','reaction','cue']) inherit(key, 'heading');
        inherit(variant ? 'middleCount' : 'openingCount', 'amount');
        inherit('middleName', 'byline');
        inherit('middleLabel', 'accent');
        inherit('panelRim', 'rim');
        inherit('rays', 'backdrop');
        inherit('glints', 'backdrop');
      }
      const theme = variant - (tier[0] === 'd' ? 8 : tier[0] === 'r' ? 2 : 5);
      if (theme === 2) {
        inherit('globeSnow', 'snow');
        inherit('flakes', ['d4','g50','g100','r4'].includes(tier) ? 'confetti' : 'snow');
      } else if (theme === 0 && !['sub','g1','g5','r1','d1'].includes(tier)) {
        inherit('flakes', ['d2','g10','r2'].includes(tier) ? 'effect' : 'confetti');
      }
    }
    const part = (key, x, y, w, h) => key !== 'faceBox' && input[key]?.type === 'text'
      ? layer(input[key], duration) : ({
      ...layout(input[key] || {}, w, h, x, y),
      ...motion(input[key] || {}, duration),
    });
    return {
      version: 1, splitParts: true, event, tier, variant, duration,
      base: { ...layout(b, 1920, 1080), ...motion(b, duration) },
      pieces, whole: motion(input.whole || {}, duration),
      card: {
        custom: card.custom === true, top: color(card.top, '#22184a'), bottom: color(card.bottom, '#0c0820'),
        edge: color(card.edge, '#ffffff'), highlight: color(card.highlight, '#77dfff'),
        thickness: num(card.thickness, 0, 24, 6), glow: num(card.glow, 0, 72, 30),
        slant: num(card.slant, -90, 90, 34), radius: num(card.radius, 0, 92, 0),
        crop: pick(card.crop, ['circle','round','square','free']), border: num(card.border, 0, 20, 10),
      },
      // 卡片的元件在固定位置交給原動畫繪製，儲存相對於原稿的移動和縮放。
      faceBox: part('faceBox', 200, 820, 236, 236), titleBox: part('titleBox', 620, 842, 540, 96),
      lineBox: part('lineBox', 625, 912, 545, 48),
      title: str(input.title, 90), caption: str(input.caption, 160),
      portrait: asset(input.portrait, 'image'), mascot: asset(input.mascot, 'image'),
      layers,
      sound: { enabled: a.enabled !== false, asset: asset(a.asset, 'audio'), volume: num(a.volume, 0, 100, 100),
        source: typeof a.source === 'string' && /^(sub|[grd]\d{1,3}):\d{1,2}$/.test(a.source) ? a.source : '',
        delay: num(a.delay, 0, duration, 0), fadeIn: num(a.fadeIn, 0, 20, 0), fadeOut: num(a.fadeOut, 0, 20, 0) },
      code: { enabled: c.enabled === true, html: str(c.html, 8000), css: str(c.css, 8000), js: str(c.js, 4000) },
    };
  }
  function assets(design) {
    const layers = [...design.layers, ...Object.values(design.pieces || {}), design.titleBox, design.lineBox].filter(Boolean);
    return [...new Set([design.portrait, design.mascot, design.sound?.asset, ...layers.map(l => l.asset || l.fontAsset)].filter(Boolean))];
  }
  function values(message) {
    return {
      name: str(message.name, 60), months: num(message.months, 0, 9999, 0),
      count: num(message.n, 0, 9999999, 0), amount: str(message.amountText, 40), message: str(message.message, 400),
      viewers: message.eventType === 'raid' ? num(message.n, 0, 9999999, 0) : 0, event: pick(message.eventType, events),
    };
  }
  function expand(text, values) {
    return text.replace(/\{([a-z]+)\}/g, (all, key) => Object.hasOwn(values, key) ? String(values[key]) : all);
  }
  return { normalize, choices, layer, piece, pieceKeys, assets, values, expand, events, effects, fonts, vars,
    keyframe, frameAt, poseAt, maxFrames, colorFx, maxLayers, tools, shapes, icons, finishes, isFrame };
});
