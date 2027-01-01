(function(factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertBrushData = factory();
})(function() {
  "use strict";
  const max = 1e9, value = [0, -max, max, 0.01], coord = [0, -3840, 3840, 0.1], pct = [50, 0, 100, 0.1];
  const vertices = (min, defaults) => ({
    rows: { u: pct, v: pct },
    min,
    max: 32,
    defaults: defaults.map(([u, v]) => ({ u, v }))
  });
  const angle = [0, -1080, 1080, 0.1];
  const shared = {
    relative: false,
    color: "#ffbf48",
    stroke: "#2c1a34",
    outline: [3, 0, 40, 0.5],
    trackColor: "#342a42",
    trackOpacity: [72, 0, 100],
    family: "",
    weight: [800, 100, 900, 100],
    ink: "#ffffff",
    fontSize: [26, 6, 240, 0.5],
    offsetX: coord,
    offsetY: coord,
    decimals: [0, 0, 3]
  };
  const specs = {
    collection: { w: 1100, h: 660, params: {
      ...shared,
      source: ["entries", "leaders", "choices", "fixed", "variable"],
      variable: "total",
      count: [12, 0, max],
      unit: [1, 0.01, max, 0.01],
      limit: [24, 1, 240],
      overflow: ["latest", "first", "pages"],
      pageSeconds: [5, 0.1, 300, 0.1],
      typeFilter: "",
      audience: ["everyone", "named", "anonymous"],
      low: [0, -max, max, 0.01],
      high: [0, -max, max, 0.01],
      firstRank: [1, 1, max],
      lastRank: [0, 0, max],
      stride: [1, 1, 240],
      layout: ["grid", "circle", "path", "scatter", "pile", "bars"],
      areaWidth: [1100, 1, 3840],
      areaHeight: [660, 1, 2160],
      columns: [6, 1, 64],
      compact: false,
      seed: [1, 1, 99999],
      startAngle: [-90, -1080, 1080, 0.1],
      sweep: [360, 1, 360, 0.1],
      travel: [0, -10, 10, 0.01],
      closed: false,
      nodes: vertices(2, [[8, 80], [50, 16], [92, 80]]),
      compare: ["largest", "sum", "fixedMax"],
      maxValue: [100, 0.01, max, 0.01],
      gap: [10, 0, 300, 0.5],
      icon: ["star", "disc", "square", "diamond", "heart", "none", "gift_body", "rocket", "crest", "xmas10_star", "custom"],
      size: [86, 1, 1080, 0.5],
      thresholds: { rows: { minValue: value, color: "#ff6587", size: [104, 1, 1080, 0.5] }, max: 16 },
      text: "{name}",
      placement: ["below", "above", "center", "right"],
      nameplate: true,
      plateColor: "#231d32",
      plateOpacity: [86, 0, 100],
      labelWidth: [148, 10, 1920],
      motion: ["float", "still", "bounce", "swing", "pulse"],
      amplitude: [12, 0, 600, 0.1],
      period: [3, 0.05, 120, 0.05],
      spin: [0, -1440, 1440, 0.1],
      stagger: [0.025, 0, 10, 5e-3],
      appear: [0.35, 0, 30, 0.01],
      kick: [0, 0, 200, 0.1]
    } },
    gauge: { w: 840, h: 100, params: {
      ...shared,
      variable: "progress",
      manual: [50, -max, max, 0.01],
      from: value,
      to: [100, -max, max, 0.01],
      targetKey: "",
      shape: ["horizontal", "vertical", "ring", "customShape", "image"],
      reverse: false,
      verticalFill: false,
      areaWidth: [840, 1, 3840],
      areaHeight: [100, 1, 2160],
      radius: [24, 0, 1e3, 0.5],
      diameter: [380, 2, 2160],
      thickness: [28, 1, 1080, 0.5],
      startAngle: [-90, -1080, 1080, 0.1],
      sweep: [360, 1, 360, 0.1],
      segments: [1, 1, 160],
      gap: [6, 0, 300, 0.5],
      endColor: "#ff7345",
      icon: ["none", "custom"],
      fit: ["contain", "cover", "stretch"],
      nodes: vertices(3, [[4, 0], [100, 0], [96, 100], [0, 100]]),
      text: "{percent}%",
      fontSize: [36, 6, 240, 0.5]
    } }
  };
  function bounds(kind, p) {
    if (kind === "gauge") {
      if (p.shape === "ring") return { w: p.diameter, h: p.diameter };
      if (p.shape === "vertical") return { w: p.areaHeight, h: p.areaWidth };
    }
    return { w: p.areaWidth, h: p.areaHeight };
  }
  const rad = Math.PI / 180, tau = 2 * Math.PI;
  const cap = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(n, hi));
  const wrap = (n) => n - Math.floor(n);
  const names = { "zh-TW": "匿名", en: "Anonymous", ja: "匿名", ko: "익명", "zh-CN": "匿名", es: "Anónimo" };
  function metric(values, key, fallback = 0) {
    const id = key.trim().replace(/^\{([^{}]+)\}$/, "$1");
    if (!id || !Object.hasOwn(values, id)) return fallback;
    let n = values[id];
    if (typeof n === "string") {
      const text2 = n.trim().replace(/,/g, "");
      n = Number(id === "amount" ? text2.match(/[-+]?(?:\d*\.)?\d+/)?.[0] : text2);
    }
    return Number.isFinite(n) ? n : fallback;
  }
  function reading(p, values) {
    const n = p.variable.trim() ? metric(values, p.variable) : p.manual;
    const end = metric(values, p.targetKey, p.to);
    return { value: n, from: p.from, to: end, fraction: end === p.from ? 0 : cap((n - p.from) / (end - p.from)) };
  }
  function format(template, p, e, row) {
    const fixed = (n) => n.toFixed(p.decimals);
    return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (m, k) => {
      if (k === "percent") return fixed(100 * row.fraction);
      if (k === "value" || k === "from" || k === "to") {
        if (Number.isFinite(row[k])) return fixed(row[k]);
      }
      const v = Object.hasOwn(row, k) ? row[k] : Object.hasOwn(e.values, k) ? e.values[k] : null;
      return typeof v === "string" || typeof v === "number" ? String(v) : m;
    }).slice(0, 500);
  }
  function font(c, p, e) {
    const user = p.family.trim().replace(/[\x00-\x1f\x7f]/g, "").replace(/["\\]/g, "\\$&");
    const family = e.family || (user ? '"' + user + '", ' : "") + '"Noto Sans TC", sans-serif';
    c.font = p.weight + " " + p.fontSize + "px " + family;
    c.textAlign = "center";
    c.textBaseline = "middle";
  }
  function text(c, p, label, x, y, width, outline) {
    if (!label || !(width > 0)) return;
    x += p.offsetX;
    y += p.offsetY;
    if (outline && p.outline) {
      c.lineWidth = Math.min(p.outline * 2, p.fontSize * 0.16);
      c.strokeStyle = p.stroke;
      c.strokeText(label, x, y, width);
    }
    c.fillStyle = p.ink;
    c.fillText(label, x, y, width);
  }
  function rounded(c, x, y, w, h, r) {
    c.beginPath();
    if (r && c.roundRect) c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    else c.rect(x, y, w, h);
  }
  function fill(c, color, opacity = 100) {
    if (!opacity) return;
    const alpha = c.globalAlpha;
    c.globalAlpha *= opacity / 100;
    c.fillStyle = color;
    c.fill();
    c.globalAlpha = alpha;
  }
  function stroke(c, p) {
    if (p.outline > 0) {
      c.lineWidth = p.outline;
      c.strokeStyle = p.stroke;
      c.stroke();
    }
  }
  function fitted(image, w, h, fit = "contain") {
    if (!image) return;
    const iw = image.naturalWidth ?? image.width, ih = image.naturalHeight ?? image.height;
    if (!(iw > 0 && ih > 0)) return;
    if (fit === "stretch") return [w, h];
    const scale = fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    return [iw * scale, ih * scale];
  }
  function random(i, seed) {
    let a = (i | 0) ^ Math.imul(seed, 2654435761);
    a = Math.imul(a ^ a >>> 16, 569420461);
    a = Math.imul(a ^ a >>> 15, 1935289751);
    return ((a ^ a >>> 15) >>> 0) / 4294967296;
  }
  function rows(p, e) {
    const v = e.values;
    const virtual = p.source === "variable" || p.source === "fixed";
    const list = !virtual && Array.isArray(v[p.source]) ? v[p.source] : [];
    const quantity = p.source === "variable" ? cap(Math.floor(metric(v, p.variable) / p.unit + 1e-9), 0, max) : p.count;
    const timed = p.source === "entries" && v.clockOrigin > 0 && Number.isFinite(v.clockOrigin) && Number.isFinite(e.t);
    const cutoff = timed ? v.clockOrigin + e.t * 1e3 : Infinity;
    let first = p.firstRank - 1, end = Math.min(p.lastRank || max, virtual ? quantity : list.length);
    let count = 0, largest = 0, sum = 0;
    const step = p.stride;
    const indices = [];
    if (virtual) {
      first += step * Math.max(0, Math.ceil((Math.ceil(p.low / p.unit) - 1 - first) / step));
      if (p.high) end = Math.min(end, Math.floor(p.high / p.unit));
      count = Math.max(0, Math.ceil((end - first) / step));
      largest = (first + 1 + (count - 1) * step) * p.unit;
      sum = count * ((first + 1) * p.unit + largest) / 2;
    } else {
      const types = p.typeFilter.toLowerCase().split(/[,，\s]+/).filter(Boolean);
      for (let i = first; i < end; i += step) {
        const rec = list[i];
        if (!rec || !Number.isFinite(rec.value) || rec.at > cutoff) continue;
        if ((p.source === "entries" || p.source === "leaders") && types.length && !types.includes(String(rec.type || "").toLowerCase())) continue;
        if (p.source !== "choices" && (p.audience === "named" && rec.anonymous || p.audience === "anonymous" && !rec.anonymous)) continue;
        if (rec.value < p.low || p.high && rec.value > p.high) continue;
        indices.push(i);
        largest = Math.max(largest, rec.value);
        sum += Math.max(0, rec.value);
      }
      count = indices.length;
    }
    if (!count) return [];
    const divisor = p.compare === "sum" ? sum : p.compare === "fixedMax" ? p.maxValue : largest;
    const elapsed = Math.max(0, e.elapsed);
    const pages = p.overflow === "pages" && count > p.limit;
    const offset = pages ? Math.floor(elapsed / p.pageSeconds) % Math.ceil(count / p.limit) * p.limit : p.overflow === "latest" ? Math.max(0, count - p.limit) : 0;
    const visible = Math.min(count - offset, p.limit);
    const result = [];
    for (let i = 0; i < visible; i++) {
      const index = i + offset, source = virtual ? first + index * step : indices[index];
      const rec = virtual ? null : list[source], rank = source + 1;
      const value2 = rec ? rec.value : rank * p.unit;
      const name = !rec ? String(rank) : rec.anonymous ? names[e.lang] || names.en : String(rec.name || rec.title || "");
      let age = (pages ? elapsed % p.pageSeconds : elapsed) - i * p.stagger;
      if (timed && rec.at > 0 && Number.isFinite(rec.at)) {
        age = rec.at < v.clockOrigin ? Infinity : e.t - (rec.at - v.clockOrigin) / 1e3;
      }
      const fraction = divisor > 0 ? cap(value2 / divisor) : 0;
      result.push({ name, ...p.source === "choices" ? { title: name } : {}, rank, index: index + 1, type: rec?.type || "", value: value2, fraction, age });
    }
    return result;
  }
  function pathLookup(p, w, h) {
    const nodes = p.nodes.map((pt) => ({ x: (pt.u / 100 - 0.5) * w, y: (pt.v / 100 - 0.5) * h }));
    if (p.closed) nodes.push({ ...nodes[0] });
    let length = 0;
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i];
      b.start = length;
      length += Math.hypot(b.x - a.x, b.y - a.y);
      b.end = length;
    }
    return (u) => {
      const at = cap(u) * length;
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i];
        if (at > b.end) continue;
        const t = b.end > b.start ? (at - b.start) / (b.end - b.start) : 0;
        return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
      }
      return [nodes[0].x, nodes[0].y];
    };
  }
  function positions(p, items, e) {
    const w = p.areaWidth, h = p.areaHeight, n = items.length;
    const path = p.layout === "path" && pathLookup(p, w, h);
    const advance = p.travel * e.m;
    const capacity = !p.compact && ["entries", "variable"].includes(p.source) ? p.limit : Math.max(1, n);
    const columns = Math.min(p.columns, capacity);
    const rows2 = Math.ceil(capacity / columns);
    return (i, item, size) => {
      const seed = item.rank + p.seed;
      const marginX = Math.max(0, w - size), marginY = Math.max(0, h - size);
      if (p.layout === "circle") {
        const f = i / (p.sweep === 360 ? n : Math.max(1, n - 1));
        const a = (p.startAngle + f * p.sweep) * rad + tau * advance;
        return [Math.cos(a) * marginX / 2, Math.sin(a) * marginY / 2];
      }
      if (path) {
        const u = i / Math.max(1, p.closed ? n : n - 1);
        const v = u + advance;
        return path(!p.travel ? u : p.closed ? wrap(v) : 1 - Math.abs(2 * wrap(v / 2) - 1));
      }
      if (p.layout === "scatter") return [(random(seed, 1) - 0.5) * marginX, (random(seed, 2) - 0.5) * marginY];
      const row = Math.floor(i / columns);
      const empty = p.compact && p.layout === "grid" ? Math.max(0, columns * (row + 1) - n) : 0;
      const x = w * ((i % columns + 0.5 + empty / 2) / columns - 0.5);
      if (p.layout === "pile") {
        const dx = w / columns, dy = Math.min(h / rows2, p.size * 0.9);
        return [x + dx * (row % 2 * 0.3 - 0.15 + (random(seed, 1) - 0.5) * 0.22), h / 2 - (row + 0.5) * dy];
      }
      return [x, h * ((row + 0.5) / rows2 - 0.5)];
    };
  }
  function styleAt(p, n) {
    let selected = p;
    for (const row of p.thresholds) {
      if (n >= row.minValue && (selected === p || row.minValue >= selected.minValue)) selected = row;
    }
    return selected;
  }
  function icon(c, p, style, size, e) {
    if (p.icon === "none" || size <= 0) return;
    if (e.image) {
      const dim = fitted(e.image, size, size);
      if (dim) c.drawImage(e.image, -dim[0] / 2, -dim[1] / 2, ...dim);
      return;
    }
    const r = size / 2;
    c.beginPath();
    if (p.icon === "disc") c.arc(0, 0, r, 0, tau);
    else if (p.icon === "square") c.rect(-r, -r, size, size);
    else if (p.icon === "heart") {
      c.moveTo(0, r * 0.9);
      c.bezierCurveTo(-r * 1.95, -r * 0.38, -r * 0.48, -r * 1.51, 0, -r * 0.56);
      c.bezierCurveTo(r * 0.48, -r * 1.51, r * 1.95, -r * 0.38, 0, r * 0.9);
    } else {
      const n = p.icon === "diamond" ? 4 : 10;
      for (let j = 0; j < n; j++) {
        const d = n === 10 && j % 2 ? 0.48 * r : r;
        const x = Math.sin(j * tau / n) * d, y = -Math.cos(j * tau / n) * d;
        if (j) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
    }
    fill(c, style.color);
    stroke(c, p);
  }
  function bar(c, p, e, item, i, n, style, k, largestIcon) {
    const pitch = p.areaHeight / n;
    const h = Math.max(1, pitch - Math.min(p.gap, pitch * 0.9));
    const box = p.icon === "none" ? 0 : Math.min(largestIcon, h, p.areaWidth * 0.4);
    const size = Math.min(style.size, box);
    const leading = box ? Math.min(box + 10, p.areaWidth * 0.45) : 0;
    const w = p.areaWidth - leading;
    c.translate(-p.areaWidth / 2, pitch * (i + 0.5) - p.areaHeight / 2);
    if (size) {
      c.save();
      c.translate(box / 2, 0);
      icon(c, p, style, size, e);
      c.restore();
    }
    c.translate(leading, 0);
    rounded(c, 0, -h / 2, w, h, Math.min(10, h * 0.2));
    fill(c, p.trackColor, p.trackOpacity);
    c.save();
    c.clip();
    c.fillStyle = style.color;
    c.fillRect(0, -h / 2, w * item.fraction * k, h);
    c.restore();
    stroke(c, p);
    if (!p.text) return;
    c.textAlign = "left";
    const label = format(p.text, p, e, item);
    const scale = Math.min(1, h / (p.fontSize * 1.35));
    c.scale(scale, scale);
    const pad = Math.min(15, w * 0.08);
    text(c, p, label, pad / scale, 0, (w - pad * 2) / scale, true);
  }
  function nameplate(c, p, e, item, size, style) {
    const label = format(p.text, p, e, item);
    if (!label) return;
    const w = p.labelWidth, h = p.fontSize * 1.45;
    let x = 0, y = 0;
    if (size) {
      if (p.placement === "below") y = (size + h) / 2 + 4;
      if (p.placement === "above") y = -(size + h) / 2 - 4;
      if (p.placement === "right") x = (size + w) / 2 + 4;
    }
    if (p.nameplate) {
      rounded(c, x + p.offsetX - w / 2, y + p.offsetY - h / 2, w, h, h * 0.23);
      fill(c, style !== p && (!size || e.image) ? style.color : p.plateColor, p.plateOpacity);
    }
    text(c, p, label, x, y, Math.max(1, w - Math.min(16, w * 0.12)), !p.nameplate);
  }
  function collection(c, p, e) {
    const active = rows(p, e);
    if (!active.length) return;
    const getPosition = positions(p, active, e);
    const largestIcon = p.thresholds.reduce((largest, s) => Math.max(largest, s.size), p.size);
    const kick = 1 + cap((e.pk || 0) * p.kick / 100, 0, 4);
    for (let i = 0; i < active.length; i++) {
      const item = active[i];
      if (item.age < 0) continue;
      const k = p.appear ? 1 - (1 - cap(item.age / p.appear)) ** 3 : 1;
      if (!k) continue;
      const style = styleAt(p, item.value);
      c.save();
      try {
        c.globalAlpha *= k;
        if (p.layout === "bars") {
          bar(c, p, e, item, i, active.length, style, k, largestIcon);
          continue;
        }
        const size = p.icon === "none" ? 0 : style.size;
        const [x, y] = getPosition(i, item, size);
        const wave = Math.sin(tau * (e.m / p.period + random(item.rank, p.seed)));
        const move = p.motion === "float" ? p.amplitude * wave : p.motion === "bounce" ? -p.amplitude * Math.abs(wave) : 0;
        const tilt = p.motion === "swing" ? p.amplitude * wave : 0;
        const scale = kick * k * (p.motion === "pulse" ? cap(1 + p.amplitude * 0.01 * wave, 0.01, 5) : 1);
        c.translate(x, y + move);
        c.scale(scale, scale);
        if (size) {
          c.save();
          c.rotate(rad * (p.spin * e.m + tilt));
          icon(c, p, style, size, e);
          c.restore();
        }
        if (p.text) nameplate(c, p, e, item, size, style);
      } finally {
        c.restore();
      }
    }
  }
  function gradient(c, p, w, h, vertical) {
    if (p.color === p.endColor) return p.color;
    const dir = p.reverse ? -1 : 1;
    const g = vertical ? c.createLinearGradient(0, h / 2 * dir, 0, -h / 2 * dir) : c.createLinearGradient(-w / 2 * dir, 0, w / 2 * dir, 0);
    g.addColorStop(0, p.color);
    g.addColorStop(1, p.endColor);
    return g;
  }
  function slices(c, p, w, h, vertical, start, end) {
    const length = vertical ? h : w;
    const cell = length / p.segments, gap = Math.min(p.gap, cell * 0.95) / 2;
    c.beginPath();
    for (let i = 0; i < p.segments; i++) {
      const a = Math.max(cell * i + (i ? gap : 0), length * start);
      const b = Math.min(cell * (i + 1) - (i + 1 < p.segments ? gap : 0), length * end);
      if (b <= a) continue;
      if (vertical) c.rect(-w / 2, p.reverse ? a - h / 2 : h / 2 - b, w, b - a);
      else c.rect(p.reverse ? w / 2 - b : a - w / 2, -h / 2, b - a, h);
    }
  }
  function strip(c, p, image, w, h, fraction) {
    const picture = p.shape === "image";
    const custom = p.shape === "customShape";
    const vertical = p.shape === "vertical" || (picture || custom) && p.verticalFill;
    const source = picture && fitted(image, w, h, p.fit);
    if (picture && !source) return;
    if (source && p.fit === "contain") [w, h] = source;
    function shape() {
      if (!custom) return rounded(c, -w / 2, -h / 2, w, h, picture ? 0 : p.radius);
      c.beginPath();
      p.nodes.forEach(({ u, v }, i) => {
        const x = (u / 100 - 0.5) * w, y = (v / 100 - 0.5) * h;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.closePath();
    }
    c.save();
    shape();
    c.clip("evenodd");
    for (const active of [false, true]) {
      if (active ? fraction <= 0 : !p.trackOpacity || picture && fraction >= 1) continue;
      slices(c, p, w, h, vertical, active || !picture ? 0 : fraction, active ? fraction : 1);
      if (picture) {
        c.save();
        c.clip();
        if (!active) c.globalAlpha *= p.trackOpacity / 100;
        c.drawImage(image, -source[0] / 2, -source[1] / 2, ...source);
        c.restore();
      } else if (active) fill(c, gradient(c, p, w, h, vertical));
      else fill(c, p.trackColor, p.trackOpacity);
    }
    c.restore();
    if (!picture && p.outline) {
      shape();
      stroke(c, p);
    }
  }
  function ring(c, p, fraction) {
    const outer = p.diameter / 2;
    const thickness = Math.min(p.thickness, outer * 0.99);
    const inner = outer - thickness, center = (outer + inner) / 2;
    const total = p.sweep * rad, dir = p.reverse ? -1 : 1;
    const step = total / p.segments;
    const gap = p.segments === 1 ? 0 : Math.min(step * 0.95, p.gap / center) / 2;
    const start = p.startAngle * rad;
    const color = gradient(c, p, p.diameter, p.diameter, false);
    function segment(a, b) {
      const from = start + dir * a, to = start + dir * b;
      c.beginPath();
      c.arc(0, 0, outer, from, to, p.reverse);
      if (b - a >= tau - 1e-8) c.moveTo(inner * Math.cos(to), inner * Math.sin(to));
      c.arc(0, 0, inner, to, from, !p.reverse);
      c.closePath();
    }
    for (let i = 0; i < p.segments; i++) {
      const a = step * i + gap, b = step * (i + 1) - gap;
      segment(a, b);
      fill(c, p.trackColor, p.trackOpacity);
      if (fraction * total > a) {
        segment(a, Math.min(b, fraction * total));
        fill(c, color);
      }
      if (p.outline) {
        segment(a, b);
        stroke(c, p);
      }
    }
  }
  function gauge(c, p, e) {
    const row = reading(p, e.values), { w, h } = bounds("gauge", p);
    if (p.shape === "ring") ring(c, p, row.fraction);
    else strip(c, p, e.image, w, h, row.fraction);
    if (p.text) {
      const room = p.shape === "ring" ? Math.max(1, p.diameter - 2 * p.thickness) : w;
      text(c, p, format(p.text, p, e, row), 0, 0, room * 0.92, true);
    }
  }
  function draw(c, id, p, e) {
    c.save();
    try {
      c.translate(e.x + (p.relative ? e.box?.x || 0 : 0), e.y + (p.relative ? e.box?.y || 0 : 0));
      c.lineJoin = "round";
      if (p.text) font(c, p, e);
      if (id === "collection") collection(c, p, e);
      else gauge(c, p, e);
    } finally {
      c.restore();
    }
  }
  return { specs, draw, bounds, reading, rows };
});
