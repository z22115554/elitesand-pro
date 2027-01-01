(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushInk = factory();
})(function() {
  "use strict";
  const pct = [50, 0, 100, 0.01];
  const limit = 512;
  const specs = { illustration: { w: 840, h: 480, params: {
    areaWidth: [840, 1, 3840],
    areaHeight: [480, 1, 2160],
    relative: false,
    shape: ["path", "line", "rectangle", "ellipse", "triangle", "polygon", "star"],
    sides: [5, 3, 32],
    inner: [50, 1, 99, 0.1],
    nodes: {
      rows: { u: pct, v: pct, lift: false },
      min: 2,
      max: limit,
      defaults: [{ u: 8, v: 70 }, { u: 34, v: 28 }, { u: 66, v: 72 }, { u: 92, v: 30 }]
    },
    closed: false,
    smooth: true,
    simplify: [1.5, 0.1, 12, 0.1],
    stroke: "#ffcc65",
    lineWidth: [12, 0, 240, 0.1],
    cap: ["round", "butt", "square"],
    dash: [0, 0, 600, 0.1],
    gap: [8, 0, 600, 0.1],
    dashOffset: [0, -3840, 3840, 0.1],
    progress: [100, 0, 100, 0.1],
    fill: ["none", "solid", "gradient"],
    color: "#ffd76e",
    endColor: "#fc6e74",
    fillOpacity: [100, 0, 100],
    gradientAngle: [90, -1080, 1080, 0.1],
    jitter: [0, 0, 80, 0.1],
    flicker: [0, 0, 30, 0.1],
    grain: [0, 0, 100],
    seed: [1, 1, 99999]
  } } };
  const point = (u, v, lift = false) => ({ u: Math.round(100 * u) / 100, v: Math.round(100 * v) / 100, lift });
  function geometry(p) {
    if (p.shape === "path") return { nodes: p.nodes, closed: p.closed, smooth: p.smooth };
    let nodes;
    if (p.shape === "line") nodes = [point(0, 50), point(100, 50)];
    else if (p.shape === "rectangle") nodes = [point(0, 0), point(100, 0), point(100, 100), point(0, 100)];
    else if (p.shape === "triangle") nodes = [point(50, 0), point(100, 100), point(0, 100)];
    else {
      const star = p.shape === "star", n = p.shape === "ellipse" ? 16 : star ? p.sides * 2 : p.sides;
      nodes = Array.from({ length: n }, (_, i) => {
        const a = i * 2 * Math.PI / n, r = star && i % 2 ? p.inner / 2 : 50;
        return point(50 + r * Math.sin(a), 50 - r * Math.cos(a));
      });
    }
    return { nodes, closed: p.shape !== "line", smooth: p.shape === "ellipse" };
  }
  function simplify(points, p, max = limit) {
    if (points.length < 2 || max < 2) return [];
    const x = points.map((o) => o.u * p.areaWidth / 100), y = points.map((o) => o.v * p.areaHeight / 100);
    const end = points.length - 1, keep = new Uint8Array(points.length), stack = [0, end];
    keep[0] = keep[end] = 1;
    while (stack.length) {
      const b = stack.pop(), a = stack.pop(), dx = x[b] - x[a], dy = y[b] - y[a], len = dx * dx + dy * dy;
      let best = p.simplify * p.simplify, pivot = -1;
      for (let j = a + 1; j < b; j++) {
        const u = x[j] - x[a], v = y[j] - y[a], f = len ? Math.max(0, Math.min(1, (u * dx + v * dy) / len)) : 0;
        const d = (u - f * dx) ** 2 + (v - f * dy) ** 2;
        if (d > best) {
          best = d;
          pivot = j;
        }
      }
      if (pivot !== -1) {
        keep[pivot] = 1;
        stack.push(a, pivot, pivot, b);
      }
    }
    const path = points.filter((_, i) => keep[i]).map((o) => point(o.u, o.v));
    if (path.length <= max) return path;
    return Array.from({ length: max }, (_, i) => path[Math.round(i * (path.length - 1) / (max - 1))]);
  }
  function random(seed) {
    let n = (seed ^ 2445648623) >>> 0;
    return () => {
      n ^= n << 13;
      n ^= n >>> 17;
      n ^= n << 5;
      return (n >>> 0) / 4294967296;
    };
  }
  const curve = (a, b, c, d, k) => b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
  function sample(p, tick) {
    const { nodes, closed, smooth } = geometry(p);
    const rand = random(p.seed + Math.imul(tick, 82951117));
    const segments = [], steps = Math.min(64, Math.floor(4096 / nodes.length));
    let length = 0;
    for (let start = 0; start < nodes.length; ) {
      let append = function(u, v, last = false) {
        const prev = path[path.length - 1];
        const noise = () => p.jitter ? (rand() + rand() - 1) * p.jitter : 0;
        const x = last ? path[0].x : (u / 100 - 0.5) * p.areaWidth + noise();
        const y = last ? path[0].y : (v / 100 - 0.5) * p.areaHeight + noise();
        const d = prev ? Math.hypot(x - prev.x, y - prev.y) : 0;
        length += d;
        path.push({ x, y, d });
      };
      let stop = start + 1;
      while (stop < nodes.length && !nodes[stop].lift) stop++;
      const src = nodes.slice(start, stop), count = src.length;
      start = stop;
      if (count < 2) continue;
      const loop = closed && count > 2;
      const at = (i) => src[loop ? (i + count) % count : Math.min(count - 1, Math.max(0, i))];
      const path = [];
      append(src[0].u, src[0].v);
      const n = loop ? count : count - 1;
      for (let i = 0; i < n; i++) {
        const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
        const distance = Math.hypot((c.u - b.u) * p.areaWidth, (c.v - b.v) * p.areaHeight) / 100;
        const bend = smooth && count > 2;
        const cuts = bend || p.jitter ? Math.min(steps, Math.max(bend ? 6 : 1, Math.ceil(distance / (p.jitter ? 12 : 18)))) : 1;
        for (let j = 1; j <= cuts; j++) {
          const t = j / cuts;
          const u = bend ? curve(a.u, b.u, c.u, d.u, t) : b.u + (c.u - b.u) * t;
          const v = bend ? curve(a.v, b.v, c.v, d.v, t) : b.v + (c.v - b.v) * t;
          append(u, v, loop && i === n - 1 && j === cuts);
        }
      }
      segments.push({ path, loop });
    }
    return { segments, length };
  }
  const cache = /* @__PURE__ */ new WeakMap();
  function measure(p, e) {
    const tick = Math.floor(Math.max(0, e.m || 0) * p.flicker);
    const key = e.layer?.brush?.params?.nodes || p.nodes;
    const state = [p.shape, p.sides, p.inner, p.areaWidth, p.areaHeight, p.closed, p.smooth, p.jitter, p.seed, tick];
    const old = cache.get(key);
    if (old && state.every((v, i) => old.state[i] === v) && p.nodes.length === old.nodes.length && p.nodes.every((v, i) => v.u === old.nodes[i].u && v.v === old.nodes[i].v && v.lift === old.nodes[i].lift)) return old.data;
    const data = sample(p, tick);
    cache.set(key, { state, nodes: p.nodes.map((n) => ({ ...n })), data });
    return data;
  }
  function trace(c, segments, left = Infinity) {
    c.beginPath();
    for (const { path, loop } of segments) {
      if (left <= 0) break;
      c.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) {
        const { x, y, d } = path[i];
        if (left < d) {
          const prev = path[i - 1], t = left / d;
          c.lineTo(prev.x + (x - prev.x) * t, prev.y + (y - prev.y) * t);
          return;
        }
        c.lineTo(x, y);
        left -= d;
      }
      if (loop) c.closePath();
    }
  }
  function fill(c, p, segments) {
    c.save();
    c.globalAlpha *= p.fillOpacity / 100;
    if (p.fill === "gradient") {
      const a = p.gradientAngle * Math.PI / 180, u = Math.cos(a), v = Math.sin(a);
      const r = (Math.abs(u) * p.areaWidth + Math.abs(v) * p.areaHeight) / 2;
      const gradient = c.createLinearGradient(-r * u, -r * v, r * u, r * v);
      gradient.addColorStop(0, p.color);
      gradient.addColorStop(1, p.endColor);
      c.fillStyle = gradient;
    } else c.fillStyle = p.color;
    trace(c, segments);
    c.fill("evenodd");
    if (p.grain) {
      c.clip("evenodd");
      const rand = random(p.seed);
      c.lineWidth = 1.25;
      c.globalAlpha *= p.grain / 350;
      for (const tint of ["#ffffff", "#000000"]) {
        c.beginPath();
        c.strokeStyle = tint;
        for (let i = 0; i < 440; i++) {
          const x = p.areaWidth * (rand() - 0.5), y = p.areaHeight * (rand() - 0.5);
          c.moveTo(x, y);
          c.lineTo(x + rand() * 7, y + rand() * 3 - 1.5);
        }
        c.stroke();
      }
    }
    c.restore();
  }
  function draw(c, kind, p, e) {
    const { segments, length } = measure(p, e);
    if (!length) return;
    c.save();
    c.translate(e.x + (p.relative ? e.box?.x || 0 : 0), e.y + (p.relative ? e.box?.y || 0 : 0));
    if (p.fill !== "none" && p.fillOpacity) fill(c, p, segments);
    if (p.lineWidth && p.progress) {
      trace(c, segments, p.progress >= 100 ? Infinity : length * p.progress / 100);
      c.lineWidth = p.lineWidth;
      c.lineJoin = "round";
      c.lineCap = p.cap;
      c.strokeStyle = p.stroke;
      if (p.dash && p.gap) {
        const k = Math.max(1, length / (8192 * (p.dash + p.gap)));
        c.setLineDash([p.dash * k, p.gap * k]);
        c.lineDashOffset = p.dashOffset;
      }
      c.stroke();
    }
    c.restore();
  }
  return { specs, draw, geometry, simplify };
});
