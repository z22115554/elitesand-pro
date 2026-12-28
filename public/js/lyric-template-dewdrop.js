/**
 * Elitesand Pro 排版模板：露珠匯流（Dewdrop）。字是水滴，句子是匯成的一灘。水的顏色＝唱中色。
 *
 * 一個詞在眼前鼓成一顆水珠，長音唱多久就吹多大。下一個詞要來時它拉長、掉下去、濺起水花，
 * 字沉進水裡再浮上來，排進句子。留在原處的一小滴鼓起來，就是下一個詞。
 * 換句時，新的一滴從舊的那灘水裡跳出來，越過去開始下一句。
 *
 * 水面是真的融合：所有水珠寫進同一張距離場（平滑聯集），再用 marching squares 描出輪廓。
 */
(function () {
  'use strict';
  if (typeof LyricTemplates === 'undefined' || !window.LyricWordStage) return;
  const K = window.LyricWordStage, { clamp, lerp, smooth, inOut, outCubic, hash, mix } = K;
  const FALL = 0.24, SHRINK = 0.34, LEAP = 0.46, READ = 0.6;
  const outBack = (p, k = 1.7) => { p = clamp(p) - 1; return 1 + (k + 1) * p * p * p + k * p * p; };

  /** 依序把詞分成 k 排，讓最寬的一排盡量窄：避免最後只剩一個字吊在底下 */
  function balance(words, max) {
    const pw = words.map((w) => w.pw), n = pw.length, total = pw.reduce((a, b) => a + b, 0), k = clamp(Math.ceil(total / max - 0.12), 1, n);
    if (k === 1) return { worst: total, rows: [words.slice()] };
    if (k === n) return { worst: Math.max(...pw), rows: words.map((w) => [w]) };
    // Each row sum uses the original left-to-right addition order (rather
    // than subtracting prefix sums, which can change ties through rounding).
    const sums = Array.from({ length: n }, (_, from) => {
      const row = new Float64Array(n + 1); let sum = 0;
      for (let i = from; i < n; i++) { sum += pw[i]; row[i + 1] = sum; }
      return row;
    });
    const dp = Array.from({ length: k + 1 }, () => new Float64Array(n + 1).fill(Infinity));
    dp[0][n] = 0;
    for (let left = 1; left <= k; left++) for (let from = n - left; from >= 0; from--) {
      for (let i = from + 1; i <= n - left + 1; i++) {
        const v = Math.max(sums[from][i], dp[left - 1][i]);
        if (v < dp[left][from]) dp[left][from] = v;
      }
    }
    // First feasible cut under the global optimum, not a greedy suffix
    // optimum: preserve the exhaustive search's first partition on ties.
    const worst = dp[k][0], rows = []; let from = 0;
    for (let left = k; left > 1; left--) {
      let i = from + 1;
      while (i <= n - left + 1 && (sums[from][i] > worst || dp[left - 1][i] > worst)) i++;
      rows.push(words.slice(from, i)); from = i;
    }
    rows.push(words.slice(from));
    return { worst, rows };
  }
  /**
   * 同一個位置一次只容得下一灘水。和聲、對唱這種同時在唱的句子，以及快到上一句的尾字還來不及看清楚、
   * 下一句第一個詞就要落下的句子，收進同一灘，各佔自己的排；
   * 左右分散時兩句本來就在不同邊，不用併。不改 S.lines：換設定會重跑 build。
   */
  const landing = (L) => (L.words[1] ? L.words[1].t - 0.16 : L.words[0].chars[L.words[0].chars.length - 1].t + 0.2);
  function together(lines, split) {
    const acts = [];
    lines.forEach((L) => {
      L.words.forEach((w, i) => { w.i = i; });
      // 有些歌詞把和聲寫在同一行、時間往回跳：登場照時間，排版照原本的順序
      if (L.words.some((w, i) => i && w.t < L.words[i - 1].t)) L = { ...L, parts: [L], words: L.words.slice().sort((a, b) => a.t - b.t) };
      const A = acts[acts.length - 1], end = L.chars.reduce((a, c) => Math.max(a, c.e), -Infinity);
      if (split || !A || (A.parts || [A]).length > 2 || !(L.t < A.until - 0.3 || landing(L) - A.chars.reduce((a, c) => Math.max(a, c.t), -Infinity) < READ)) { L.until = end; acts.push(L); return; }
      const parts = [...(A.parts || [A]), L], words = parts.flatMap((p) => p.words).sort((a, b) => a.t - b.t);
      const until = Math.max(A.until, end);
      acts[acts.length - 1] = { parts, words, chars: parts.flatMap((p) => p.chars), t: Math.min(A.t, L.t), end: until, until };
    });
    acts.forEach((A) => { if (A.parts) A.words.forEach((w, i) => { w.i = i; }); });
    return acts;
  }
  function build(S) {
    const { W, H, opt } = S, split = opt.place === 'split', acts = S.acts = together(S.lines, split);
    // Late timed glyphs may surface in the settled word rather than keeping its
    // old bubble over the next word. Only do this within an independent act:
    // any overlap with an earlier/later act keeps the existing transition.
    const timing = acts.map((L) => {
      let start = Infinity, end = -Infinity, overlap = false, valid = true;
      for (const c of L.chars) {
        if (!Number.isFinite(c.t) || !Number.isFinite(c.e) || c.e < c.t) { valid = false; continue; }
        if (c.t + 1e-6 < end) overlap = true;
        start = Math.min(start, c.t); end = Math.max(end, c.e);
      }
      // Unknown intervals cannot prove that any neighboring act is disjoint.
      return valid ? { start, end, overlap, crossLine: false }
        : { start: -Infinity, end: Infinity, overlap: false, crossLine: true };
    });
    let earlierEnd = -Infinity, laterStart = Infinity;
    for (const range of timing) {
      if (range.start < earlierEnd) range.crossLine = true;
      earlierEnd = Math.max(earlierEnd, range.end);
    }
    for (let i = timing.length - 1; i >= 0; i--) {
      const range = timing[i];
      if (range.end > laterStart) range.crossLine = true;
      laterStart = Math.min(laterStart, range.start);
    }
    acts.forEach((L, li) => {
      const where = opt.place === 'split' ? (li % 2 ? 'right' : 'left') : opt.place, mid = where === 'center';
      const col = (mid ? 0.62 : 0.31) * opt.maxWidth * Math.min(opt.size, mid ? 1.5 : 1.7), edge = 0.04 + col / 2;   // 句子可用的寬度（佔畫面寬）；側邊版位貼著外緣，字放大時往內長
      L.cx = W * (mid ? 0.5 : where === 'left' ? edge : 1 - edge); L.fy = H * (mid ? 0.655 : 0.3); L.py = H * (mid ? 0.87 : 0.71);
      L.bubbleW = W * col * 1.03;
      const f = H * 0.104 * opt.size, max = W * col / f;
      L.words.forEach((w) => {
        const wide = w.chars.reduce((s, c) => s + c.w, 0); w.wide = wide; w.size = Math.min(H * (mid ? 0.125 : 0.18) * opt.size, W * col * (mid ? 0.65 : 0.84) / wide);
        let x = -wide / 2; w.chars.forEach((c) => { c.fx = x + c.w / 2; x += c.w; });       // 在水珠裡的位置（em）
        w.lead = w.i && w.chars[0].gap ? 0.26 : 0; let p = w.lead;
        w.chars.forEach((c) => { c.k = 0.9 + 0.36 * clamp((c.e - c.t) / 1.5); c.px = p + c.w * c.k * 0.52; p += c.w * c.k * 1.04; }); w.pw = p;   // 唱得久的字在句子裡也比較大
      });
      const sets = (L.parts || [L]).map((p) => balance(p.words, max)), b = { worst: Math.max(...sets.map((x) => x.worst)), rows: sets.flatMap((x) => x.rows) };
      L.rows = b.rows; L.rows.forEach((r, i) => r.forEach((w) => { w.row = i; }));
      L.f = Math.min(f, max * f / b.worst, H * (mid ? (L.parts ? 0.2 : 0.235) : 0.5) / (L.rows.length * 1.24));
    });
    acts.forEach((L, i) => {
      const n = acts[i + 1], same = acts[i + (split ? 2 : 1)], m = L.words.length;
      L.words.forEach((w, k) => { const nx = L.words[k + 1], q = w.chars[w.chars.length - 1]; w.join = nx ? nx.t - 0.16 : Math.max(q.t + 0.2, n ? Math.min(q.e + 0.04, n.t - LEAP - 0.2) : q.e + 0.04);
        if (same) w.join = Math.min(w.join, same.t - 0.16);   // 下一句就在同一個位置登場：跟句內換詞一樣先讓開
        w.hit = w.join + FALL; });
      L.latePool = !!L.parts || (timing[i].overlap && !timing[i].crossLine);
      L.done = L.latePool
        ? L.chars.reduce((latest, c) => Math.max(latest, c.t + 0.05), L.words.reduce((latest, w) => Math.max(latest, w.hit), -Infinity))
        : L.words[m - 1].hit;
    });
    acts.forEach((L, i) => {
      const n = acts[i + 1], p = acts[i - 1], same = acts[i + (split ? 2 : 1)];
      L.l1 = L.t - 0.02; L.l0 = Math.max(L.l1 - LEAP, p ? Math.min(p.done, L.l1 - 0.14) : -1e9);
      const end = L.latePool ? timing[i].end : L.end;
      L.shrink = Math.max(L.done + 0.3, n ? Math.min(Math.max(end + 1, L.done + 0.8), n.words[0].join + 0.05) : end + 1.6);
      if (same) L.shrink = Math.min(L.shrink, same.words[0].join + FALL * 0.75 - 0.02);   // 同一個位置的新詞浮上來以前，舊句要收完
    });
  }
  /** 詞在水灘裡的位置：每加入一個詞，同排往兩邊讓；開新的一排時整灘往上讓 */
  function pool(L, w, t) {
    let left = 0, all = 0, rows = 0, before = true; const joined = (o) => outCubic((t - o.join - FALL * 0.55) / 0.3);
    L.rows[w.row].forEach((o, j) => { const k = j ? joined(o) : 1; if (o === w) before = false; if (before) left += o.pw; all += o.pw * k; });
    L.rows.forEach((r, j) => { if (j) rows += joined(r[0]); });
    return [L.cx + (left - all / 2) * L.f, L.py + (w.row - rows / 2) * L.f * 1.24, L.py - rows / 2 * L.f * 1.24];
  }
  function contour(balls, k, cell) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    balls.forEach((b) => { const r = b.r + k * 4; x0 = Math.min(x0, b.x - r); x1 = Math.max(x1, b.x + r); y0 = Math.min(y0, b.y - r); y1 = Math.max(y1, b.y + r); });
    const w = Math.ceil((x1 - x0) / cell) + 3, h = Math.ceil((y1 - y0) / cell) + 3, F = new Float32Array(w * h); x0 -= cell; y0 -= cell;
    balls.forEach((b) => {
      const R = b.r + k * 5, ax = Math.max(0, Math.floor((b.x - R - x0) / cell)), bx = Math.min(w - 1, Math.ceil((b.x + R - x0) / cell)), ay = Math.max(0, Math.floor((b.y - R - y0) / cell)), by = Math.min(h - 1, Math.ceil((b.y + R - y0) / cell));
      for (let j = ay; j <= by; j++) for (let i = ax; i <= bx; i++) { const d = Math.hypot(x0 + i * cell - b.x, y0 + j * cell - b.y) - b.r; F[j * w + i] += Math.exp(Math.min(30, -d / k)); }
    });
    // log(F) is positive exactly when F > 1. Only interpolation at crossed
    // edges needs the logarithm; retain the former Float32 rounding there.
    const value = (i) => { const v = F[i]; return Math.fround(v > 1e-6 ? Math.max(-6, Math.log(v)) : -6); }, link = new Map(), pt = new Map();
    // 每個格子的交點用「邊」編號，接起來就是封閉輪廓
    const edge = (i, j, dir) => { const id = (j * w + i) * 2 + dir; if (!pt.has(id)) { const a = value(j * w + i), b = dir ? value((j + 1) * w + i) : value(j * w + i + 1), q = a / (a - b); pt.set(id, dir ? [x0 + i * cell, y0 + (j + q) * cell] : [x0 + (i + q) * cell, y0 + j * cell]); } return id; };
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
      const c = (F[j * w + i] > 1 ? 1 : 0) | (F[j * w + i + 1] > 1 ? 2 : 0) | (F[(j + 1) * w + i + 1] > 1 ? 4 : 0) | (F[(j + 1) * w + i] > 1 ? 8 : 0);
      if (!c || c === 15) continue;
      const T = () => edge(i, j, 0), B = () => edge(i, j + 1, 0), Lf = () => edge(i, j, 1), R = () => edge(i + 1, j, 1), add = (a, b) => link.set(a, b);   // 水在行進方向的同一側
      if (c === 1) add(T(), Lf()); else if (c === 2) add(R(), T()); else if (c === 3) add(R(), Lf()); else if (c === 4) add(B(), R()); else if (c === 5) { add(T(), Lf()); add(B(), R()); }
      else if (c === 6) add(B(), T()); else if (c === 7) add(B(), Lf()); else if (c === 8) add(Lf(), B()); else if (c === 9) add(T(), B()); else if (c === 10) { add(R(), T()); add(Lf(), B()); }
      else if (c === 11) add(R(), B()); else if (c === 12) add(Lf(), R()); else if (c === 13) add(T(), R()); else if (c === 14) add(Lf(), T());
    }
    const path = new Path2D();
    while (link.size) {
      const start = link.keys().next().value, loop = []; let e = start;
      while (link.has(e)) { const n = link.get(e); link.delete(e); loop.push(pt.get(e)); e = n; }
      if (loop.length < 4) continue;
      loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (i) path.quadraticCurveTo(p[0], p[1], m[0], m[1]); else path.moveTo(m[0], m[1]); });
      const p = loop[0], q = loop[1]; path.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); path.closePath();
    }
    return path;
  }
  function draw(S, t) {
    const { g, H, opt, style } = S, balls = [], texts = [], shine = [], idle = H * 0.05, bob = Math.sin(t * 2.1) * H * 0.006;
    const ball = (x, y, r) => { if (r > 1) balls.push({ x, y, r }); };
    S.acts.forEach((L, li) => {
      const prev = S.acts[li - 1], next = S.acts[li + 1], { cx, fy, py } = L, first = L.words[0];
      // 開場的第一滴，或上一句縮成的一滴：在原地等
      const wait = prev ? prev.shrink + SHRINK : L.t - 1.5, ax = prev ? prev.cx : cx, ay = prev ? prev.py : py;
      if (t >= wait && t < L.l0) { const r = idle * (prev ? 1 : outBack((t - wait) / 0.45)), y = ay + bob; ball(ax, y, r); ball(ax + Math.sin(t * 3) * r * 0.3, y + Math.cos(t * 2.3) * r * 0.26, r * 0.78); shine.push([ax, y, r]); }
      // 跳過去：從胸口以下的高度橫越，最後才往上，不從臉前面飛過
      if (t >= L.l0 && t < L.l1) {
        const at = (p) => [lerp(ax, cx, smooth(p)), lerp(ay, fy, Math.pow(p, 2.6)) - Math.sin(Math.min(1, p * 1.6) * Math.PI) * H * 0.03], p = (t - L.l0) / (L.l1 - L.l0), r = lerp(idle, first.size * 0.5, p);
        for (let e = 0; e < 4; e++) { const q = clamp(p - e * 0.055); const [x, y] = at(q); ball(x, y, r * [1, 0.8, 0.55, 0.32][e]); if (!e) shine.push([x, y, r]); }
      }
      if (t < L.l1 || t > L.shrink + SHRINK) return;
      const c0 = inOut((t - L.shrink) / SHRINK), rest = next && L.shrink + SHRINK <= next.l0 ? idle : 0, fade = 1 - clamp((t - L.shrink + 0.13) / 0.15);
      L.words.forEach((w, i) => {
        const born = i ? w.t - 0.13 : L.l1; if (t < born) return;
        const grow = i ? lerp(0.16, 1, outBack((t - born) / 0.24, 1.3)) : lerp(0.66, 1, outBack((t - born) / 0.2, 2.2));
        const fp = clamp((t - w.join) / FALL), e = fp * fp, [px, ly, topY] = pool(L, w, t), sink = 1 - clamp((t - w.hit) / 0.1);
        // ── 眼前的水珠 ──
        if (sink > 0) {
          const mid = opt.place === 'center', room = Math.max(1, Math.min(L.bubbleW / ((w.wide + 0.55) * w.size), H * (mid ? 0.145 : 0.3) / (w.size * 0.8)));   // 再大就會碰到主播的臉
          const seen = (c, k) => (k ? outBack((t - c.t + 0.08) / 0.17, 1.2) : 1), spread = lerp(1, Math.max(0.6, L.f / w.size), e);
          // 每個字各自脹縮，位置要照脹大後的寬度往外排，不然長音的字會壓到隔壁
          const cells = w.chars.map((c, k) => {
            const s = t - c.t, held = clamp(s, 0, c.e - c.t), live = s < 0 ? 0 : t < c.e ? 1 : Math.exp(-(t - c.e) / 0.2);
            return { s, sn: seen(c, k), held, live, big: Math.min(1 + 0.4 * opt.power * Math.pow(held, 0.85) * live * (1 - e), room) };
          });
          let left = -w.chars.reduce((a, c, k) => a + clamp(cells[k].sn) * c.w * cells[k].big, 0) / 2;
          w.chars.forEach((c, k) => {
            const { s, sn, held, live, big } = cells[k]; if (sn <= 0) return;
            const long = smooth((held - 0.35) / 0.5) * live, at = left + c.w * big / 2; left += c.w * big;
            const x = cx + at * w.size * spread, y = lerp(fy + bob, topY - L.f * 0.25, e), r = lerp(w.size * 0.76 * big, L.f * 0.72, e) * clamp(0.62 + c.w * 0.38, 0.75, 1) * grow * clamp(sn) * sink;
            // 長音時水面發顫
            const shake = long * Math.sin(t * 31 + k) * r * 0.025;
            ball(x + shake, y, r);
            const wob = (0.09 + 0.1 * live) * r; ball(x + Math.sin(t * 6.3 + k * 2) * wob, y + Math.cos(t * 5.2 + k) * wob, r * 0.95);
            if (fp > 0 && fp < 1) { const v = fp * L.f * 1.5; ball(x, y - v * 0.75, r * 0.62); ball(lerp(x, cx, 0.5), y - v * 1.4, r * 0.34); }   // 掉下去時拉出尾巴
            if (!k && fp < 0.35) shine.push([x, y, r]);
            if (s >= 0) texts.push({ c: c.c, x: x + shake, y, s: lerp(w.size, L.f, e) * big * (1 + 0.5 * Math.exp(-s / 0.055)), a: clamp(s / 0.025) * (1 - clamp((fp - 0.42) / 0.34)) });
          });
        }
        // ── 沉進水裡，再浮上來排進句子 ──
        w.chars.forEach((c, k) => {
          const poolTime = t - w.hit + FALL * 0.25 - k * 0.035;
          const up = L.latePool ? Math.min(poolTime, t - c.t + 0.05) : poolTime; if (up <= 0) return;
          let x = px + c.px * L.f, y = ly, r = L.f * c.k * 0.86 * clamp(0.62 + c.w * 0.38, 0.75, 1) * outBack(up / 0.22, 1.4);
          L.words.forEach((o) => { const q = t - o.hit; if (q > 0 && q < 1) { const d = Math.abs(x - cx) / L.f, v = Math.exp(-q / 0.24) * Math.sin(q * 20 - d * 1.25) * smooth(q * 20 - d * 1.25 > 0 ? 1 : 0) * H * 0.013 * opt.power / (1 + d * 0.25); y += v; r += v * 0.4; } });
          const breathe = Math.sin(t * 1.9 + x * 0.013) * H * 0.0022; y += breathe;
          texts.push({ c: c.c, x, y, s: L.f * c.k * lerp(0.45, 1, outBack((up - 0.05) / 0.22, 2)), a: clamp((up - 0.05) / 0.08) * fade });
          x = lerp(x, cx, c0); y = lerp(y, py + bob, c0); r = lerp(r, rest, c0); ball(x, y, r);
        });
        // ── 水花 ──
        const q = t - w.hit; if (q > 0 && q < 0.55) for (let k = 0; k < 6; k++) {
          const h1 = hash(w.t * 9 + k, 1), h2 = hash(w.t * 9 + k, 2), dir = (k % 2 ? 1 : -1) * lerp(0.05, 0.26, h1) * H, vy = lerp(0.55, 1.05, h2) * H;
          ball(cx + dir * (0.35 + q * 2.4), topY - L.f * 0.55 - vy * q + 2.5 * H * q * q, H * lerp(0.009, 0.019, h2) * (1 - smooth((q - 0.25) / 0.3)));
        }
      });
    });
    if (!balls.length) return;
    // 字跟水太接近就換深色或白色
    const lum = (c) => { const [r, q, b] = K.rgb(c); return r * 0.3 + q * 0.59 + b * 0.11; }, body = style.active, ink = Math.abs(lum(style.color) - lum(body)) > 70 ? style.color : lum(body) > 128 ? '#2a1830' : '#ffffff';
    const path = contour(balls, H * 0.021, Math.max(4, H / 135)), u = H * 0.01;
    g.save(); g.shadowColor = 'rgba(20,14,30,.4)'; g.shadowBlur = H * 0.024 * S.dpr; g.shadowOffsetY = H * 0.01 * S.dpr; g.fillStyle = mix(body, '#1a1030', 0.34); g.fill(path); g.restore();
    g.save(); g.clip(path); g.lineJoin = 'round';
    g.save(); g.translate(0, -u * 1.1); g.fillStyle = body; g.fill(path); g.restore();
    g.save(); g.translate(0, -u * 1.5); g.strokeStyle = mix(body, '#ffffff', 0.3, 0.55); g.lineWidth = u * 0.7; g.stroke(path); g.restore();        // 底緣的反光
    g.save(); g.translate(0, u * 0.35); g.strokeStyle = mix(body, '#ffffff', 0.62, 0.8); g.lineWidth = u * 0.9; g.stroke(path); g.restore();         // 上緣的亮邊
    g.restore();
    g.fillStyle = g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineCap = 'round';
    shine.forEach(([x, y, r]) => {
      if (r < H * 0.024) return; g.lineWidth = r * 0.085;
      g.beginPath(); g.arc(x, y, r * 0.86, Math.PI * 1.13, Math.PI * 1.33); g.stroke(); g.beginPath(); g.arc(x + Math.cos(Math.PI * 1.41) * r * 0.86, y + Math.sin(Math.PI * 1.41) * r * 0.86, r * 0.045, 0, 7); g.fill();
    });
    texts.forEach((q) => K.drawChar(g, q.c, q.x, q.y - H * 0.004, q.s, { weight: opt.weight, family: opt.family, fill: ink, alpha: q.a, outline: 0 }));
  }
  K.define({
    id: 'dewdrop', label: '露珠匯流', build, draw,
    color: '#ffffff', active: '#f0386b', fontSize: 56, weight: 400, family: "'Huninn', 'Noto Sans SC', 'Noto Sans JP', 'Noto Sans KR', sans-serif",
    webFont: { name: 'Huninn', href: 'https://fonts.googleapis.com/css2?family=Huninn&display=swap' },
  });
}());
