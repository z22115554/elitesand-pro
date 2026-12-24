/**
 * Elitesand Pro 排版模板：撞拍積木（Beat Blocks）。每個新的詞，都踩著拍子撞上「目前這一整塊」，對齊它的邊長黏住。
 *
 * 第一個詞佔滿視野。下一個詞從下面或右邊撞上來，整塊被撞得一震，鏡頭往後退；再下一個又撞上更大的一塊。
 * 退到最後才看見所有詞咬合成一整塊版面。換句時整塊縮成一球，滾到另一邊，下一句的第一個字把它撞碎。
 *
 * 版面不是寫死的：每句把所有「貼下面／貼右邊」的組合都試一遍，挑最小的字也看得清、不會橫著讀錯的那一種。
 */
(function () {
  'use strict';
  if (typeof LyricTemplates === 'undefined' || !window.LyricWordStage) return;
  const K = window.LyricWordStage, { clamp, lerp, smooth, inOut, outCubic, hash, mix } = K, DARK = '#1b1426', ROLL = 0.5, BURST = 0.38;
  const settle = (p) => (p <= 0 ? 0 : 1 - Math.exp(-p * 5.6) * Math.cos(p * 5.2));   // 帶一點過頭再回來

  /** 照 bits 決定每個詞貼哪一邊；回傳版面與每一步的外框 */
  function compose(words, bits, view, cap) {
    const b = { x0: 0, y0: 0, x1: 0, y1: 0 }, steps = [], put = [], ems = []; let turns = 0, odd = 0, last = null;
    for (let i = 0; i < words.length; i++) {
      const w = words[i], wide = w.chars.reduce((s, c) => s + c.w, 0), n = w.chars.length, side = (bits >> i) & 1 ? 'right' : 'down', bw = b.x1 - b.x0, bh = b.y1 - b.y0;
      const len = side === 'right' && !w.latin ? n : wide, em = !i ? 1 : side === 'down' ? bw / len : bh / len, flow = side === 'down' ? 'h' : w.latin ? 'r' : 'v';
      if (!i && side === 'right' && (w.latin || n === 1)) return null;
      const gap = !i ? 0 : flow === 'r' ? 0.24 * em : Math.min(0.13 * em, 0.07 * Math.min(bw, bh)), x = side === 'right' && i ? b.x1 + gap : b.x0, y = side === 'down' && i ? b.y1 + gap : b.y0;
      // 直排的詞跟旁邊的橫排字一樣大、格子又對得上時，會被橫著連讀
      if (i && side === 'right' && n > 1 && ems.some((e) => em / e > 0.62 && em / e < 1.62)) odd++;
      if (i && side === 'right' && n > 1 && !w.latin) odd += 0.22;   // 直排偶爾出現就好
      if (w.latin && side === 'right') odd += i === words.length - 1 ? 0.3 : 3;
      let d = 0; const list = w.chars.map((c) => {
        const o = flow === 'h' ? { x: x + (d + c.w / 2) * em, y: y + em / 2, rot: 0 } : flow === 'v' ? { x: x + em / 2, y: y + (d + 0.5) * em, rot: /[ー〜～]/.test(c.c) ? Math.PI / 2 : 0 } : { x: x + em / 2, y: y + (d + c.w / 2) * em, rot: Math.PI / 2 };
        d += flow === 'v' ? 1 : c.w; return { ...o, em, side, flow, d };
      });
      const was = { ...b }; if (!i) { b.x1 = flow === 'h' ? wide : 1; b.y1 = flow === 'h' ? 1 : n; } else if (side === 'down') b.y1 = y + em; else b.x1 = x + em;
      if (i > 1 && side !== last) turns++; last = side;
      ems.push(em); put.push(list); steps.push({ was, now: { ...b }, side, em });
    }
    const w = b.x1 - b.x0, h = b.y1 - b.y0, z = Math.min(view.w / w, view.h / h, cap), H = cap / 0.36;
    const small = Math.min(...ems) * z / H, score = Math.min(small, 0.1) * 7 + (w * z * h * z) / (view.w * view.h) * 0.55 + (turns ? 0.09 + turns * 0.03 : 0) - Math.max(0, 0.062 - small) * 14 - odd * 0.28;
    return { put, steps, score };
  }
  function build(S) {
    const { W, H, opt } = S;
    S.lines.forEach((L, li) => {
      const where = opt.place === 'split' ? (li % 2 ? 'right' : 'left') : opt.place, mid = where === 'center';
      const w = Math.min((mid ? 0.6 : 0.32) * opt.size, mid ? 0.94 : 0.5) * opt.maxWidth, h = Math.min((mid ? 0.4 : 0.78) * opt.size, mid ? 0.46 : 0.92), edge = 0.025 + w / 2;   // 側邊版位貼著外緣，放大時往內長
      L.view = { x: W * (mid ? 0.5 : where === 'left' ? edge : 1 - edge), y: H * (mid ? 0.955 - h / 2 : 0.5), w: W * w, h: H * h, cap: H * 0.36 * opt.size };
      L.steps = null;
    });
    S.lines.forEach((L, i) => {
      const n = S.lines[i + 1], fin = L.chars[L.chars.length - 1]; L.roll = !!n && n.t - L.end < 3;
      L.go = L.roll ? Math.max(fin.t + 0.22, n.t + 0.03 - ROLL) : L.end + 1.9; L.dur = L.roll ? Math.max(0.16, n.t + 0.03 - L.go) : 0.5; L.to = n ? n.view : L.view;
    });
  }
  /** 這一句的版面：第一次要畫到才算（試所有貼法，整首歌一次算完會卡一下） */
  function layout(S, L) {
    const { opt } = S;
    let best = null; const m = L.words.length;
    for (let bits = 0; bits < 1 << Math.min(m, 9); bits++) { const c = compose(L.words, bits, L.view, L.view.cap); if (c && (!best || c.score + hash(bits, L.t) * 0.02 > best.score)) best = c; }
    L.steps = best.steps; best.put.forEach((list, i) => list.forEach((o, k) => { const c = L.words[i].chars[k]; Object.assign(c, { x: o.x, y: o.y, turn: o.rot, em: o.em, side: o.side, flow: o.flow, wi: i, first: !k }); }));
    L.steps.forEach((s, i) => { s.t = L.words[i].t; s.tilt = (i ? (hash(L.t * 3 + i, 5) - 0.5) * 0.1 : -0.03) * opt.power; });
    // 第一個詞：鏡頭先只看第一個字，跟著字一個個往後退
    const w0 = L.words[0].chars, v = w0[0].flow === 'v'; let d = 0;
    L.grow = w0.map((c) => { d += v ? 1 : c.w; return { t: c.t, d }; }); L.vert = v;
    L.hero = L.words.reduce((a, w) => (w.e - w.t > a.e - a.t ? w : a), L.words[m - 1]);
  }
  function camera(S, L, t) {
    const b = { ...L.steps[0].now }, V = L.view, p = S.opt.power; let tilt = L.steps[0].tilt, shx = 0, shy = 0;
    const full = L.grow[L.grow.length - 1].d; let len = L.grow[0].d; L.grow.forEach((q, i) => { if (i) len += (q.d - L.grow[i - 1].d) * settle((t - q.t + 0.15) / 0.26); }); b[L.vert ? 'y1' : 'x1'] -= full - len;
    L.steps.forEach((s, i) => {
      const q = t - s.t; if (i) { const k = settle((q + 0.17) / 0.28); for (const e of ['x0', 'y0', 'x1', 'y1']) b[e] += (s.now[e] - s.was[e]) * k; tilt += (s.tilt - L.steps[i - 1].tilt) * k; }
      if (q > 0) { const a = Math.exp(-q / 0.075) * Math.cos(q * 62); if (s.side === 'down') shy -= a; else shx -= a; }
    });
    const w = L.words[Math.max(0, K.indexAt(L.words, t))], c = w.chars[Math.max(0, K.indexAt(w.chars, t))], lean = smooth((clamp(t - c.t, 0, c.e - c.t) - 0.25) / 2) * (t < c.e ? 1 : Math.exp(-(t - c.e) / 0.16));
    const z = Math.min(V.w / (b.x1 - b.x0), V.h / (b.y1 - b.y0), V.cap) * (1 + 0.13 * lean * p) * (1 - 0.012 * Math.min(4, Math.max(0, t - L.end)));
    const buzz = lean * p * S.H * 0.0016;   // 長音：整塊壓著抖
    return { z, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, tilt, dx: shx * S.H * 0.008 * p + Math.sin(t * 83) * buzz, dy: shy * S.H * 0.008 * p + Math.cos(t * 71) * buzz };
  }
  function drawLine(S, L, t) {
    if (!L.steps) layout(S, L);
    const { g, style, opt, H } = S, base = { weight: opt.weight, family: opt.family }, m = camera(S, L, t), V = L.view, N = L.to, p = clamp((t - L.go) / L.dur);
    let vx = V.x, vy = V.y, rot = m.tilt, z = m.z, al = 1, burst = 0;
    if (p > 0 && L.roll) {   // 縮成一球滾過去：貼著下緣走，不經過臉
      const k = inOut(p), dir = Math.sign(N.x - V.x) || 1; vx = lerp(V.x, N.x, k); vy = lerp(V.y, N.y, k) + Math.sin(k * Math.PI) * H * 0.36; rot += dir * k * Math.PI * 2; z *= lerp(1, 0.2, outCubic(p * 1.5)); burst = clamp((t - L.go - L.dur) / BURST); al = 1 - smooth(burst);
    } else if (p > 0) { z *= Math.exp(-p * p * 4); rot += p * p * 0.4; al = 1 - smooth((p - 0.5) / 0.5); }
    if (al <= 0) return;
    const cs = Math.cos(rot), sn = Math.sin(rot), out = [], done = smooth((t - L.end) / 0.25);
    const place = (x, y) => [vx + ((x - m.cx) * cs - (y - m.cy) * sn) * z + m.dx, vy + ((x - m.cx) * sn + (y - m.cy) * cs) * z + m.dy];
    L.chars.forEach((c) => {
      const s = t - c.t + 0.045; if (s < 0) return;   // 提早一點出手，唱到的那一刻剛好撞上
      const k = Math.pow(1 - clamp(s / 0.1), 2), from = c.first ? (c.side === 'right' && c.wi ? [1, 0] : [0, 1]) : c.flow === 'h' ? [1, 0.25] : [0.25, 1];
      let x = c.x + from[0] * k * c.em * 0.5, y = c.y + from[1] * k * c.em * 0.5;
      // 被後來的詞撞到：往反方向讓一下，越外層越明顯
      L.steps.forEach((o, j) => { if (j <= c.wi) return; const q = t - o.t; if (q <= 0 || q > 0.6) return; const a = Math.exp(-q / 0.085) * Math.sin(Math.min(q * 30, Math.PI * 3)) * o.em * 0.09 * opt.power / (1 + (j - c.wi - 1) * 0.35); if (o.side === 'down') y -= a; else x -= a; });
      const live = t < c.e ? (s > 0 ? 1 : 0) : Math.exp(-(t - c.e) / 0.2), keep = L.words.length > 1 && L.words[c.wi] === L.hero ? done : 0, sq = Math.exp(-Math.max(0, s - 0.1) / 0.06) * (s > 0.1 ? 1 : 0) * 0.13 * opt.power;
      let [X, Y] = place(x, y);
      if (burst) { const a = hash(c.t * 7, 3) * Math.PI * 2, d = outCubic(burst) * H * lerp(0.16, 0.3, hash(c.t * 7, 4)); X += Math.cos(a) * d; Y += Math.sin(a) * d * 0.8 + burst * burst * H * 0.1; }   // 被下一句的第一個字撞碎
      const down = c.side === 'down' || !c.first;
      out.push({ c, X, Y, size: c.em * z * (1 + 0.3 * k) * (1 + 1.8 * outCubic(burst)), rot: rot + c.turn + burst * (hash(c.t * 7, 5) - 0.5) * 6, sx: down ? 1 + sq : 1 - sq, sy: down ? 1 - sq : 1 + sq, a: clamp(s / 0.03) * al, fill: mix(style.color, style.active, Math.max(live, keep)) });
    });
    // 先畫整片厚度，再畫字面，字與字之間才不會互相壓到
    out.forEach((q) => { const d = q.size * 0.06; K.drawChar(g, q.c.c, q.X + d, q.Y + d, q.size, { ...base, rot: q.rot, sx: q.sx, sy: q.sy, fill: DARK, alpha: q.a, outline: 0.1 }); });
    out.forEach((q) => K.drawChar(g, q.c.c, q.X, q.Y, q.size, { ...base, rot: q.rot, sx: q.sx, sy: q.sy, fill: q.fill, alpha: q.a, outline: 0.09 }));
    // 撞上的瞬間：接縫兩端迸出短線
    L.steps.forEach((s, i) => {
      const q = t - s.t; if (!i || q < 0 || q > 0.26 || p > 0) return;
      const h = s.side === 'down', a = h ? [s.now.x0, s.was.y1] : [s.was.x1, s.now.y0], b = h ? [s.now.x1, s.was.y1] : [s.was.x1, s.now.y1], k = outCubic(q / 0.26);
      g.save(); g.strokeStyle = style.active; g.lineCap = 'round'; g.lineWidth = H * 0.011 * (1 - k); g.beginPath();
      [[a, -1], [b, 1]].forEach(([pt, d]) => { const [X, Y] = place(pt[0], pt[1]); for (let j = -1; j <= 1; j++) { const an = (h ? (d > 0 ? 0 : Math.PI) : d * Math.PI / 2) + j * 0.55 + rot, r0 = H * (0.022 + 0.045 * k), r1 = H * (0.034 + 0.07 * k); g.moveTo(X + Math.cos(an) * r0, Y + Math.sin(an) * r0); g.lineTo(X + Math.cos(an) * r1, Y + Math.sin(an) * r1); } });
      g.stroke(); g.restore();
    });
  }
  function draw(S, t) { for (const L of S.lines) if (t >= L.t - 0.05 && t <= L.go + L.dur + (L.roll ? BURST : 0)) drawLine(S, L, t); }
  K.define({
    id: 'beatblocks', label: '撞拍積木', build, draw,
    color: '#ffffff', active: '#ff5a3c', fontSize: 56, weight: 900, family: "'Noto Serif TC', 'Noto Serif JP', 'Noto Serif KR', 'Noto Sans SC', serif",
    webFont: { name: 'Noto Serif TC', href: 'https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@900&family=Noto+Serif+KR:wght@900&family=Noto+Serif+TC:wght@900&display=swap' },
  });
}());
