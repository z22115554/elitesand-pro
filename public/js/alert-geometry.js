/* 分鏡與群組共用的百分比輪廓及座標換算。 */
(function (factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else window.AlertGeometry = factory();
})(function () {
  'use strict';
  const EPS = 1e-8;

  function points(l) {
    if (l.shape === 'poly' && Array.isArray(l.points) && l.points.length >= 3 && l.points.length <= 20 &&
        l.points.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) {
      return l.points.map(([x, y]) => [x, y]);
    }
    if (l.shape === 'panel' || l.shape === 'slant') {
      // 兩側各自以「下端 x 減上端 x」表示斜度，所有端點留在框內。
      const a = l.slant || 0, b = l.slantRight || 0;
      return [[Math.max(0, -a), 0], [100 - Math.max(0, b), 0],
        [100 + Math.min(0, b), 100], [Math.max(0, a), 100]];
    }
    return [[0, 0], [100, 0], [100, 100], [0, 100]];
  }

  function clip(l) {
    if (l.shape === 'none') return 'none';
    if (l.shape === 'ellipse') return 'ellipse(50% 50% at 50% 50%)';
    if (l.shape === 'scope') return 'circle(closest-side at 50% 50%)';
    if (l.shape === 'panel' || l.shape === 'slant' || l.shape === 'poly') {
      const rule = l.shape === 'poly' ? 'evenodd, ' : '';
      return 'polygon(' + rule + points(l).map(([x, y]) => x + '% ' + y + '%').join(', ') + ')';
    }
    return 'inset(0)';
  }

  // u、v 是相對中心、已還原旋轉和翻轉的座標。自交輪廓與 CSS、Canvas 一律採奇偶規則。
  function contains(l, u, v) {
    const { w, h } = l;
    if (!(w > 0 && h > 0 && Math.abs(u) <= w / 2 + EPS && Math.abs(v) <= h / 2 + EPS)) return false;
    if (l.shape === 'scope') return Math.hypot(u, v) <= Math.min(w, h) / 2 + EPS;
    if (l.shape === 'ellipse') return Math.hypot(u / w, v / h) <= 0.5 + EPS;
    if (l.shape !== 'panel' && l.shape !== 'slant' && l.shape !== 'poly') return true;
    const x = (u / w + 0.5) * 100, y = (v / h + 0.5) * 100;
    const vertices = points(l);
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [ax, ay] = vertices[j], [bx, by] = vertices[i];
      const dx = bx - ax, dy = by - ay;
      // 邊線與控制點本身也可點選。射線只計入一端，避免穿越頂點時重複計數。
      if (Math.abs((x - ax) * dy - (y - ay) * dx) <= EPS * Math.hypot(dx, dy) &&
          x >= Math.min(ax, bx) - EPS && x <= Math.max(ax, bx) + EPS &&
          y >= Math.min(ay, by) - EPS && y <= Math.max(ay, by) + EPS) return true;
      if ((ay > y) !== (by > y) && x < ax + dx * (y - ay) / dy) inside = !inside;
    }
    return inside;
  }

  // 父層中心在舞台座標，子層中心在父層左上起算的未縮放座標。
  function axes(parent) {
    const a = (parent.angle || 0) * Math.PI / 180;
    return { c: Math.cos(a), s: Math.sin(a), scale: parent.scale ?? 1,
      fx: parent.flipX ? -1 : 1, fy: parent.flipY ? -1 : 1 };
  }

  function world(box, parent) {
    if (!parent) return { ...box };
    const { c, s, scale, fx, fy } = axes(parent);
    const dx = (box.x - parent.w / 2) * scale * fx, dy = (box.y - parent.h / 2) * scale * fy;
    // 單軸鏡射會反轉後續旋轉方向。父子同軸翻轉相互抵消。
    return { ...box, x: parent.x + dx * c - dy * s, y: parent.y + dx * s + dy * c,
      w: box.w * scale, h: box.h * scale, angle: (parent.angle || 0) + fx * fy * (box.angle || 0),
      flipX: !!box.flipX !== !!parent.flipX, flipY: !!box.flipY !== !!parent.flipY };
  }

  function vector(dx, dy, parent) {
    if (!parent) return { x: dx, y: dy };
    const { c, s, scale, fx, fy } = axes(parent);
    if (!scale) return { x: 0, y: 0 };
    return { x: (dx * c + dy * s) * fx / scale, y: (dy * c - dx * s) * fy / scale };
  }

  function inverse(x, y, parent) {
    if (!parent) return { x, y };
    const shift = vector(x - parent.x, y - parent.y, parent);
    return { x: shift.x + parent.w / 2, y: shift.y + parent.h / 2 };
  }

  return { points, clip, contains, world, inverse, vector };
});
