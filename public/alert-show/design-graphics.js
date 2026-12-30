/* 空白通知可獨立加入的圖形。舞台負責位置、動畫與整體透明度。 */
(function () {
  'use strict';
  const D = window.AlertDesign;
  const TAU = 2 * Math.PI;

  // 兩側分別以寬度百分比表示「下端 x 減上端 x」。端點留在圖層內，裁切與描邊共用座標。
  function corners(l) {
    const a = l.slant || 0, b = l.slantRight || 0;
    return [[Math.max(0, -a), 0], [100 - Math.max(0, b), 0],
      [100 + Math.min(0, b), 100], [Math.max(0, a), 100]];
  }
  function clip(l) {
    if (l.shape === 'ellipse') return 'ellipse(50% 50% at 50% 50%)';
    if (l.shape === 'scope') return 'circle(closest-side at 50% 50%)';
    if (l.shape === 'panel' || l.shape === 'slant') {
      return 'polygon(' + corners(l).map(([x, y]) => x + '% ' + y + '%').join(', ') + ')';
    }
    return 'inset(0)';
  }

  function outline(l) {
    const path = new Path2D(), x = l.w / 2, y = l.h / 2;
    if (l.shape === 'ellipse') path.ellipse(x, y, x, y, 0, 0, TAU);
    else if (l.shape === 'scope') path.arc(x, y, Math.min(x, y), 0, TAU);
    else if (l.shape === 'panel' || l.shape === 'slant') {
      corners(l).forEach(([a, b], i) => {
        if (i) path.lineTo(l.w * a / 100, l.h * b / 100);
        else path.moveTo(l.w * a / 100, l.h * b / 100);
      });
      path.closePath();
    } else path.rect(0, 0, l.w, l.h);
    return path;
  }

  function vertical(ctx, height, ...colors) {
    if (colors.every(c => c === colors[0])) return colors[0];
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
    return gradient;
  }

  function clipBounds(ctx, l) {
    const box = new Path2D();
    box.rect(0, 0, l.w, l.h);
    ctx.clip(box);
  }

  // 由外輪廓往內描，斜邊的框寬與垂直邊一致。畫在子圖上方，不需額外預留框外空間。
  function rim(ctx, l, path = outline(l)) {
    const b = Math.min(l.border, l.w / 2, l.h / 2);
    if (!b) return;
    ctx.save();
    clipBounds(ctx, l);
    ctx.clip(path);
    ctx.lineJoin = 'miter';
    function stroke(width, color) {
      ctx.lineWidth = 2 * width;
      ctx.strokeStyle = color;
      ctx.stroke(path);
    }
    stroke(b, l.edge);
    if (l.shape === 'panel') {
      stroke(b * 16 / 22, '#ffffff');
      stroke(b * 6 / 22, l.edge);
    } else if (l.shape === 'scope') {
      const r = Math.min(l.w, l.h) / 2;
      const gold = ctx.createLinearGradient(0, l.h / 2 - r, 0, l.h / 2 + r);
      gold.addColorStop(0, '#fff2a0'); gold.addColorStop(1, '#c87a00');
      stroke(b * 27 / 34, gold);
      stroke(b * 7 / 34, l.edge);
      ctx.translate(l.w / 2, l.h / 2);
      const ticks = new Path2D(), inner = r - b;
      for (let i = 0; i < 4; i++) {
        const x = Math.cos(i * TAU / 4), y = Math.sin(i * TAU / 4);
        ticks.moveTo(inner * x, inner * y);
        ticks.lineTo(inner * x * 0.82, inner * y * 0.82);
      }
      ctx.globalAlpha *= 0.72;
      ctx.lineWidth = Math.max(1, r * 3 / 427);
      ctx.strokeStyle = l.edge;
      ctx.stroke(ticks);
    }
    ctx.restore();
  }

  function ink(ctx, l, t, top, bottom) {
    if (!l.multi) return l.ink;
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    const hues = [0, 35, 58, 130, 195, 270, 320];
    hues.forEach((h, i) => gradient.addColorStop(i / 6, 'hsl(' + ((h + t * 60) % 360) + ',100%,' + (i === 2 ? 58 : 60) + '%)'));
    return gradient;
  }

  function lettering(ctx, l, text, t, height, width) {
    if (!text || height <= 0 || width <= 0) return;
    const size = Math.min(l.size, height);
    ctx.font = size + 'px "Dela Gothic One", "Noto Sans TC", sans-serif';
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent, descent = metrics.actualBoundingBoxDescent;
    const y = (l.h + ascent - descent) / 2;
    ctx.fillStyle = ink(ctx, l, t, y - ascent, y + descent);
    if (l.effect === 'badge') {
      ctx.textAlign = 'center';
      ctx.fillText(text, l.w / 2, y, width);
    } else {
      ctx.textAlign = 'left';
      const stride = metrics.width + size * 1.4;
      const movement = t * 900 * l.rate * (l.reverse ? 1 : -1);
      const offset = ((movement % stride) + stride) % stride;
      for (let x = offset - stride; x < l.w; x += stride) ctx.fillText(text, x, y);
    }
  }

  function ticker(ctx, l, text, t) {
    const b = Math.min(l.border, l.h / 2);
    ctx.save();
    ctx.globalAlpha *= l.fillOpacity / 100;
    ctx.fillStyle = vertical(ctx, l.h, l.color, l.color2, l.color);
    ctx.fillRect(0, 0, l.w, l.h);
    ctx.restore();
    const band = new Path2D();
    band.rect(0, b, l.w, l.h - b * 2);
    ctx.save(); ctx.clip(band);
    lettering(ctx, l, text, t, l.h - b * 2, l.w);
    ctx.restore();
    ctx.fillStyle = l.edge;
    ctx.fillRect(0, 0, l.w, b);
    ctx.fillRect(0, l.h - b, l.w, b);
  }

  // 兩個端色之間加入飽和的金屬反光，換色後不會留下原本的金色。
  function sheen(top, bottom) {
    if (top === bottom) return top;
    const rgb = [1, 3, 5].map(i => 0.425 * parseInt(top.slice(i, i + 2), 16) + 0.575 * parseInt(bottom.slice(i, i + 2), 16));
    const mid = (Math.max(...rgb) + Math.min(...rgb)) / 2;
    return 'rgb(' + rgb.map(c => Math.round(mid + (c - mid) * 2)).join(',') + ')';
  }

  function badge(ctx, l, text, t) {
    const { w, h } = l, u = Math.min(w / 388, h / 140);
    const border = Math.min(l.border, w / 2, h / 2);
    const x = Math.max(28 * u, border), y = Math.max(26 * u, border);
    const plate = new Path2D(), inset = new Path2D();
    plate.roundRect(0, 0, w, h, 34 * u);
    inset.roundRect(x, y, w - 2 * x, h - 2 * y, 20 * u);
    const metal = new Path2D(plate);
    metal.addPath(inset);
    ctx.save();
    ctx.globalAlpha *= l.fillOpacity / 100;
    ctx.fillStyle = vertical(ctx, h, l.color, sheen(l.color, l.color2), l.color2);
    ctx.fill(metal, 'evenodd');
    ctx.fillStyle = '#1a0838';
    ctx.fill(inset);
    ctx.restore();
    if (border) {
      ctx.save(); ctx.clip(plate);
      ctx.strokeStyle = l.edge; ctx.lineWidth = border * 2; ctx.stroke(plate);
      ctx.restore();
    }
    ctx.clip(inset);
    lettering(ctx, l, text, t, h - 2 * y, w - 2 * x - 20 * u);
  }

  // Cache the two sticker edges once for a static icon, then tint only the edge.
  // Animated uploads keep their live silhouette via the image filter instead.
  function sticker(sheet, l, image) {
    const { width: w, height: h } = sheet;
    const pad = l.glow + 1;
    Object.assign(sheet.style, { left: -pad + 'px', top: -pad + 'px',
      width: l.w + 2 * pad + 'px', height: l.h + 2 * pad + 'px' });
    const sx = w / (l.w + 2 * pad), sy = h / (l.h + 2 * pad);
    const stamp = document.createElement('canvas');
    stamp.width = w; stamp.height = h;
    const mask = stamp.getContext('2d'), ctx = sheet.getContext('2d');
    const ratio = Math.min(l.w / image.naturalWidth, l.h / image.naturalHeight);
    const iw = l.lock ? ratio * image.naturalWidth : l.w, ih = l.lock ? ratio * image.naturalHeight : l.h;
    mask.drawImage(image, (w - iw * sx) / 2, (h - ih * sy) / 2, iw * sx, ih * sy);
    mask.globalCompositeOperation = 'source-in';
    for (const [r, color] of [[1, l.glowCycle ? '#ff2480' : l.glowColor], [0.45, '#ffffff']]) {
      mask.fillStyle = color;
      mask.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        const angle = TAU * i / 12;
        ctx.drawImage(stamp, r * sx * l.glow * Math.cos(angle), r * sy * l.glow * Math.sin(angle));
      }
    }
    stamp.width = stamp.height = 1;
  }

  function paint(ctx, l, values, t, p) {
    ctx.save();
    clipBounds(ctx, l);
    if (l.effect === 'ticker' || l.effect === 'badge') {
      const text = D.expand(p?.caption || l.text, values).replace(/\s+/g, ' ').trim();
      if (l.effect === 'ticker') ticker(ctx, l, text, t);
      else badge(ctx, l, text, t);
    } else {
      const path = outline(l);
      ctx.save();
      ctx.globalAlpha *= l.fillOpacity / 100;
      ctx.fillStyle = vertical(ctx, l.h, l.color, l.color2);
      ctx.fill(path);
      ctx.restore();
      if (l.effect !== 'frame') rim(ctx, l, path);
    }
    ctx.restore();
  }
  window.AlertGraphics = { paint, rim, clip, sticker };
})();
