/* 通知編輯器、舞台與本機模板庫共用的檔案格式。所有座標是 1920×1080 的中心點，時間一律秒。 */
(function (factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('../alert-show/catalog.json'));
  else window.AlertDesign = factory();
})(function (catalog) {
  'use strict';
  const events = ['sub', 'resub', 'gift', 'follow', 'raid', 'donation'];
  const effects = ['none', 'fade', 'slide', 'bounce', 'zoom', 'float', 'rise'];
  const fonts = ['Noto Sans TC', 'LXGW WenKai TC', 'Dela Gothic One', 'Noto Sans JP', 'Noto Sans KR', 'Arial', 'Georgia', 'monospace'];
  const vars = ['name', 'months', 'count', 'amount', 'message', 'viewers', 'event'];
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
  function motion(v, duration) {
    return {
      delay: num(v.delay, 0, duration, 0), end: num(v.end, 0, duration, 0),
      enter: pick(v.enter, effects), exit: pick(v.exit, effects),
      speed: num(v.speed, 0.2, 4, 1), repeat: Math.round(num(v.repeat, 1, 30, 1)), loop: v.loop === true,
    };
  }
  function layer(v, duration = 60) {
    check(obj(v) && ['text', 'image', 'video'].includes(v.type));
    const text = v.type === 'text';
    const out = { type: v.type, ...layout(v, text ? 1120 : 460, text ? 180 : 460), ...motion(v, duration) };
    if (!text) {
      out.asset = asset(v.asset, v.type);
      check(out.asset);
      return out;
    }
    return Object.assign(out, {
      text: str(v.text, 500), font: pick(v.font, fonts), fontAsset: asset(v.fontAsset, 'font'),
      size: num(v.size, 8, 320, 78), weight: pick(v.weight, [400, 500, 600, 700, 800, 900], 900),
      color: color(v.color, '#ffffff'), accent: color(v.accent, '#ffcc65'), nameSize: num(v.nameSize, 50, 200, 100),
      outline: num(v.outline, 0, 30, 6), stroke: color(v.stroke, '#211929'), shadow: num(v.shadow, 0, 60, 8),
      align: pick(v.align, ['center', 'left', 'right']), wrap: v.wrap === true,
      spacing: num(v.spacing, -10, 60, 0), leading: num(v.leading, 0.8, 2.5, 1.2),
    });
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
    check(Array.isArray(input.layers) && input.layers.length <= 20);
    const duration = num(input.duration, 1, 60, match?.dur || 4);
    const b = input.base || {}, a = input.sound || {}, c = input.code || {};
    const part = (key, x, y, w, h) => ({
      ...layout(input[key] || {}, w, h, x, y),
      ...motion(input[key] || {}, duration),
    });
    return {
      version: 1, event, tier, variant, duration,
      base: { ...layout(b, 1920, 1080), ...motion(b, duration) },
      // 卡片的元件在固定位置交給原動畫繪製，儲存相對於原稿的移動和縮放。
      faceBox: part('faceBox', 200, 820, 236, 236), titleBox: part('titleBox', 620, 842, 540, 96),
      lineBox: part('lineBox', 625, 912, 545, 48),
      title: str(input.title, 90), caption: str(input.caption, 160),
      portrait: asset(input.portrait, 'image'), mascot: asset(input.mascot, 'image'),
      layers: input.layers.map(v => layer(v, duration)),
      sound: { enabled: a.enabled !== false, asset: asset(a.asset, 'audio'), volume: num(a.volume, 0, 100, 100),
        delay: num(a.delay, 0, duration, 0), fadeIn: num(a.fadeIn, 0, 20, 0), fadeOut: num(a.fadeOut, 0, 20, 0) },
      code: { enabled: c.enabled === true, html: str(c.html, 8000), css: str(c.css, 8000), js: str(c.js, 4000) },
    };
  }
  function assets(design) {
    return [...new Set([design.portrait, design.mascot, design.sound?.asset, ...design.layers.map(l => l.asset || l.fontAsset)].filter(Boolean))];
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
  return { normalize, choices, layer, assets, values, expand, events, effects, fonts, vars };
});
