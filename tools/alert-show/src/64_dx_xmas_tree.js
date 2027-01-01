
// ======================= donation d1 / d2 / d3, theme 9: tree lighting (same theme as 61_d4_xmas_tree.js) =======================
// Each tier is "something dark lights up", growing with the amount:
//   d1 (5 s)   bottom-left corner: a snowy fir branch slides in with a gift tag on two cords. One bell (0.55 s): the bulbs on
//              the branch and the tag light up; name on the ribbon, message types in, amount pops on the tag (2.34 s).
//   d2 (6.5 s) bottom third: a string of lights with the message card and a red amount tag is pulled in from the left
//              (cards swing as it stops). A spark runs along the wire lighting the bulbs one by one (1.2 -> 2.8 s);
//              climax on 2.8 s: every bulb flares, the amount tag lights. Then the lights chase while viewers read.
//   d3 (8 s)   stream dimmed, a half-size tree on the right is lit ring by ring (1.0 / 1.6 / 2.2 / 2.8 s), the light runs
//              up to the star, which ignites on 3.4 s (small flash, rays, sparks); title 3.5 s, amount bell 3.8 s.
// Audio: tools/alert-show/synthesize-xmas-tiers-9.py (O Tannenbaum), cue times are the same numbers as below.
// Comments stay ASCII (every non-ASCII character in src/ is checked against the stage font subset).
// Self-contained: every top-level name starts with xt9t_ / XT9T_; the illustrations are the xmas9_* assets of the d4.
const XT9T_T = {
  d1: { dur: 5.0, ring: 0.55, type0: 0.75, type1: 2.2, amt: 2.34, beat: 0.36, end: 3.42 },
  d2: { dur: 6.5, pull: 1.05, light0: 1.2, top: 2.8, type0: 1.6, type1: 2.75, beat: 0.4 },
  d3: { dur: 8.0, card: 0.45, cues: [1.0, 1.6, 2.2, 2.8], charge: 2.85, boom: 3.4, title: 3.5, amount: 3.8, type0: 1.05, type1: 3.0, beat: 0.4 },
};
const XT9T_COLS = ['#ffd36e', '#ff7486', '#fff0cc', '#9cf0c8', '#ffab5e'];
const xt9t_img = {};
let xt9t_imgN = 0;
for (const k of ['tree', 'topstar', 'bauble', 'gingerbread', 'snowflake', 'stocking', 'star', 'gift']) load(`assets/xmas9_${k}.webp`).then((im) => { if (im) { xt9t_img[k] = im; xt9t_imgN++; } });

// ---------- shared pieces ----------
function xt9t_holly(x, hx, hy, s, flip) {   // two leaves and three berries
  for (const [a, l] of [[-0.5, 1], [0.55, 0.9]]) {
    x.save(); x.translate(hx, hy); x.scale(flip ? -s : s, s); x.rotate(a); x.scale(l, l);
    const lg = x.createLinearGradient(0, -14, 0, 14); lg.addColorStop(0, '#5fae6e'); lg.addColorStop(1, '#22603e'); x.fillStyle = lg;
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(14, -16, 34, -14, 52, -4); x.lineTo(46, 2); x.bezierCurveTo(34, 12, 14, 12, 0, 0); x.fill();
    x.strokeStyle = 'rgba(220,255,210,0.55)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(4, 0); x.quadraticCurveTo(26, -3, 46, -2); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [8, -4], [0, 6]]) { const bg = x.createRadialGradient(hx + bx * s - 2, hy + by * s - 3, 1, hx + bx * s, hy + by * s, 8 * s); bg.addColorStop(0, '#ff9aa0'); bg.addColorStop(0.5, '#d8283e'); bg.addColorStop(1, '#7a0e22'); x.fillStyle = bg; x.beginPath(); x.arc(hx + bx * s, hy + by * s, 7 * s, 0, 7); x.fill(); }
}
function xt9t_darken(src, col) {   // night copy of a cached layer
  const c = mk(src.width, src.height), x = c.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c;
}
const xt9t_cards = new Map();
function xt9t_card(w, h) {   // gift-tag paper with frame, holly, two eyelets and a red ribbon across the top (text goes on per frame)
  const key = w + 'x' + h; if (xt9t_cards.has(key)) return xt9t_cards.get(key);
  const pad = 60, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d');
  x.translate(pad + w / 2, pad + h / 2);
  x.save(); x.shadowColor = 'rgba(16,4,18,0.55)'; x.shadowBlur = 26; x.shadowOffsetY = 14; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 22); x.fillStyle = '#efd9b4'; x.fill(); x.restore();
  const pg = x.createLinearGradient(0, -h / 2, 0, h / 2); pg.addColorStop(0, '#fffaf0'); pg.addColorStop(0.6, '#fbefd8'); pg.addColorStop(1, '#f1dcb8');
  x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 22); x.fillStyle = pg; x.fill();
  x.save(); x.clip(); for (let i = 0; i < w * h / 300; i++) { x.fillStyle = i % 2 ? 'rgba(150,110,60,0.06)' : 'rgba(255,255,255,0.25)'; x.fillRect(-w / 2 + R(i, 1961) * w, -h / 2 + R(i, 1962) * h, 1.5, 1.5); } x.restore();
  x.strokeStyle = '#d6a75a'; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 16); x.stroke();
  x.strokeStyle = 'rgba(214,167,90,0.55)'; x.lineWidth = 1.5; x.setLineDash([6, 6]); x.beginPath(); x.roundRect(-w / 2 + 21, -h / 2 + 21, w - 42, h - 42, 11); x.stroke(); x.setLineDash([]);
  xt9t_holly(x, -w / 2 + 40, h / 2 - 36, 0.8, false); xt9t_holly(x, w / 2 - 40, h / 2 - 36, 0.8, true);
  for (const d of [-1, 1]) { x.fillStyle = '#c79744'; x.beginPath(); x.arc(d * (w / 2 - 34), -h / 2 + 34, 11, 0, 7); x.fill(); x.fillStyle = '#5a3a24'; x.beginPath(); x.arc(d * (w / 2 - 34), -h / 2 + 34, 5, 0, 7); x.fill(); }
  const ry = -h / 2 + 4, rw = Math.min(w - 170, 720);
  for (const d of [-1, 1]) { x.fillStyle = '#7e1a2e'; x.beginPath(); x.moveTo(d * (rw / 2 - 26), ry - 26); x.lineTo(d * (rw / 2 + 50), ry - 22); x.lineTo(d * (rw / 2 + 31), ry + 4); x.lineTo(d * (rw / 2 + 50), ry + 31); x.lineTo(d * (rw / 2 - 26), ry + 28); x.fill(); }
  const rg = x.createLinearGradient(0, ry - 33, 0, ry + 33); rg.addColorStop(0, '#f2566a'); rg.addColorStop(0.5, '#cc2a44'); rg.addColorStop(1, '#9a1830');
  x.save(); x.shadowColor = 'rgba(60,0,20,0.45)'; x.shadowBlur = 9; x.shadowOffsetY = 4; x.beginPath(); x.roundRect(-rw / 2, ry - 33, rw, 66, 11); x.fillStyle = rg; x.fill(); x.restore();
  x.strokeStyle = '#ffd98e'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-rw / 2 + 9, ry - 25); x.lineTo(rw / 2 - 9, ry - 25); x.moveTo(-rw / 2 + 9, ry + 25); x.lineTo(rw / 2 - 9, ry + 25); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(-rw / 2 + 6, ry - 29, rw - 12, 14);
  const out = { c, dark: xt9t_darken(c, 'rgba(14,20,52,0.78)'), pad, w, h, rw };
  xt9t_cards.set(key, out); return out;
}
// card text: name on the ribbon, message in the middle, optional amount at the bottom; lit = 0..1 fades text in
function xt9t_plate(ctx, C, bg, lit, piece = 'plate') {
  alertPiece(ctx, piece, 0, 0, C.w, C.h, () => {
    const x = -C.w / 2 - bg.pad, y = -C.h / 2 - bg.pad;
    if (lit < 1) ctx.drawImage(bg.dark, x, y);
    if (lit > 0) { ctx.save(); ctx.globalAlpha *= lit; ctx.drawImage(bg.c, x, y); ctx.restore(); }
  });
}
function xt9t_cardText(ctx, t, C, o) {
  const { w, h } = C, done = o.done, n = msgLen();
  alertPiece(ctx, 'byline', 0, -h / 2 + 4, C.rw - 60, o.nameF * 1.2, () => nwFitDraw(ctx, P.name, P.name, 0, -h / 2 + 4, C.rw - 60, nwFont(o.nameF), '#fff8ea', 'center', done ? 'name' : null));
  const fam = nwFont(10).split('px ')[1], rev = n ? n * lin(t, o.type0, o.type1) : undefined;
  alertPiece(ctx, 'message', 0, o.my, o.mw, o.mh, () => {
    if (P.msg) drawMsg(ctx, P.msg, 0, o.my, o.mw, o.mh, { max: o.max, min: o.min, fill: '#4b2230', fam, reveal: rev, box: done && rev >= n });
    else { ctx.save(); ctx.globalAlpha *= lin(t, o.type0, o.type0 + 0.3); nwFitDraw(ctx, LX('thanks'), LX('thanks'), 0, o.my, o.mw - 40, nwFont(o.max + 8), '#4b2230', 'center', done ? 'msg' : null); ctx.restore(); }
  });
}
const xt9t_amts = new Map();
function xt9t_amtImg(font, mw) {   // gold amount text with a warm glow, drawn once per text/size
  const key = [curLang(), P.amountText, font, mw].join('|'); if (xt9t_amts.has(key)) return xt9t_amts.get(key);
  const px = parseFloat(font.match(/(\d+)px/)[1]), c = mk(mw + px * 1.2, px * 2), x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  x.save(); x.shadowColor = 'rgba(255,170,60,0.9)'; x.shadowBlur = px * 0.25; fitText(x, P.amountText, 0, 0, mw, font, '#4a1006', '#4a1006', px * 0.22, 'center'); x.restore();
  fitText(x, P.amountText, 0, 0, mw, font, '#fff', '#fff', px * 0.1, 'center');
  const gg = x.createLinearGradient(0, -px * 0.44, 0, px * 0.44); gg.addColorStop(0, '#fffdf0'); gg.addColorStop(0.42, '#ffe07a'); gg.addColorStop(0.58, '#ffb22e'); gg.addColorStop(1, '#ff8a1e');
  fitText(x, P.amountText, 0, 0, mw, font, gg, null, 0, 'center');
  x.font = font; const out = { c, w: Math.min(mw, x.measureText(P.amountText).width), px };
  if (xt9t_amts.size > 12) xt9t_amts.clear(); xt9t_amts.set(key, out); return out;
}
function xt9t_amount(ctx, x, y, font, mw, k, done, rot = 0) {
  if (k <= 0 || !P.amountText) return; const A = xt9t_amtImg(font, mw), s = k < 1 ? eback(k, 2.6) : 1;
  alertPiece(ctx, 'amount', x, y, Math.max(1, A.w * s), A.px * s, () => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.drawImage(A.c, -A.c.width / 2, -A.c.height / 2); ctx.restore();
    if (done) dbgBoxC(ctx, 'text', 'amount', x, y, A.w, A.px, rot);
  });
}
function xt9t_pill(ctx, x, y, k, o = {}) {   // small title on a red ribbon with holly (d1, d2)
  if (k <= 0) return; const s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1), font = titleFont(CFG.title).replace('200px', (o.px ?? 58) + 'px');
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.04); ctx.scale(s, s);
  ctx.font = font; const tw = Math.min(o.maxW ?? 600, ctx.measureText(CFG.title).width), hh = (o.px ?? 58) * 0.72;
  alertPiece(ctx, 'badge', tw / 2 + 13, 0, tw + 70, hh * 2, () => {
    const rg = ctx.createLinearGradient(0, -hh, 0, hh); rg.addColorStop(0, '#f04a60'); rg.addColorStop(0.55, '#c8223e'); rg.addColorStop(1, '#8e1430');
    ctx.save(); ctx.shadowColor = 'rgba(30,0,10,0.5)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; ctx.beginPath(); ctx.roundRect(-22, -hh, tw + 70, hh * 2, 18); ctx.fillStyle = rg; ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#ffd98e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(-22, -hh, tw + 70, hh * 2, 18); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,217,142,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.roundRect(-14, -hh + 8, tw + 54, hh * 2 - 16, 12); ctx.stroke(); ctx.setLineDash([]);
    xt9t_holly(ctx, tw + 44, -hh + 2, 0.62, true);
  });
  alertPiece(ctx, 'heading', 4 + tw / 2, 3, Math.max(1, tw), hh * 1.5, () => {
    fitText(ctx, CFG.title, 4, 3, o.maxW ?? 600, font, '#fff7e2', '#5a0418', 9, 'left');
    if (k >= 1) dbgBox(ctx, 'text', 'title', -22, -hh, tw + 48, hh);
  });
  ctx.restore();
}
function xt9t_bulb(ctx, x, y, col, a, r) {   // one lit bulb: halo + core (call inside a 'lighter' block)
  if (a <= 0) return;
  ctx.globalAlpha = clamp(a * 0.55); ctx.drawImage(tintDot(col), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = clamp(a); ctx.drawImage(tintDot(col), x - 9, y - 9, 18, 18); ctx.drawImage(glowDot(), x - 6, y - 6, 12, 12);
}
function xt9t_glass(x, px, py, s = 1) {   // unlit bulb (baked into the cached layers)
  x.fillStyle = 'rgba(70,70,60,0.85)'; x.fillRect(px - 2.5 * s, py - 9 * s, 5 * s, 5 * s); x.fillStyle = 'rgba(210,220,200,0.8)'; x.beginPath(); x.ellipse(px, py, 4.6 * s, 6.2 * s, 0, 0, 7); x.fill();
}
function xt9t_snow(ctx, t, n, seed, x0, y0, w, h, size, sp, a, col) {
  alertPiece(ctx, 'snow', x0 + w / 2, y0 + h / 2, w, h, () => {
    ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = a; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = x0 + (((R(i, seed) * w + Math.sin(t * 0.9 + i) * 20 + t * 14) % w) + w) % w, y = y0 + (R(i, seed + 1) * h + t * sp * (0.7 + R(i, seed + 2) * 0.6)) % h, r = size * (0.6 + R(i, seed + 3) * 0.8);
      ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
    }
    ctx.fill(); ctx.restore();
  });
}
function xt9t_sparks(ctx, x, y, d, n, seed, v0, v1, size, dur = 0.9, sq = 0.7) {   // star sparks thrown out from a point
  if (d < 0 || d > dur) return; const q = d / dur;
  alertPiece(ctx, 'confetti', x, y, v1 * 2, v1 * 2 * sq, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < n; k++) { const ang = R(k, seed) * Math.PI * 2, v = v0 + R(k, seed + 1) * (v1 - v0);
      star4(ctx, x + Math.cos(ang) * v * eo(q), y + Math.sin(ang) * v * eo(q) * sq + 40 * q * q, size * (0.5 + R(k, seed + 2)) * (1 - q), k % 3 ? '#fff4c8' : '#ffd36e', 1 - q); }
    ctx.restore();
  });
}
// damped pendulum driven by the sideways acceleration of its hanging point; returns phi(t) from a cached table
const xt9t_swings = new Map();
function xt9t_swing(key, dur, posX, w0, damp, gain) {
  let tb = xt9t_swings.get(key);
  if (!tb) {
    tb = []; const dt = 1 / 240; let ph = 0, v = 0;
    const acc = (t) => t < 0.02 ? 0 : (posX(t + dt) - 2 * posX(t) + posX(t - dt)) / (dt * dt);
    for (let i = 0; i <= dur * 240 + 2; i++) { const t = i * dt; tb.push(ph); const a = -w0 * w0 * Math.sin(ph) - damp * v - gain * acc(t) * Math.cos(ph); v += a * dt; ph += v * dt; }
    xt9t_swings.set(key, tb);
  }
  return (t) => tb[Math.max(0, Math.min(tb.length - 1, Math.round(t * 240)))];
}

function xt9t_needles(x, pts) {   // fir needles in five layers (dark back -> light front tips), one path per layer
  const layers = [['#14352a', 1.15, 3.6], ['#1f4d37', 1.0, 3.2], ['#2f6e4a', 0.82, 2.8], ['#4e9466', 0.6, 2.4], ['#86c494', 0.3, 2]];
  x.lineCap = 'round';
  layers.forEach(([col, lk, lw], li) => {
    x.strokeStyle = col; x.lineWidth = lw; x.beginPath();
    for (const [px, py, ang, size, under, seed] of pts) for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
      const down = Math.sin(ang + side * 1.0) > 0.35, a = ang + side * (0.7 + k * 0.38 + (R(seed + k * 5 + side, 1971 + li) - 0.5) * 0.3);
      let l = size * lk * (0.75 + R(seed + k + side * 3, 1972 + li) * 0.5); if (down && !under) l *= 0.5;
      const o = li >= 3 ? l * 0.55 : 0;
      x.moveTo(px + Math.cos(a) * o, py + Math.sin(a) * o); x.lineTo(px + Math.cos(a) * (o + l), py + Math.sin(a) * (o + l));
    }
    x.stroke();
  });
}

// =============== d1: branch + gift tag (bottom-left corner) ===============
const XT9T_D1 = { bx: -30, by: 520, card: { x: 384, y: 880, w: 640, h: 320 }, title: [56, 552] };
const XT9T_D1BULB = [0.1, 0.23, 0.36, 0.5, 0.63, 0.77, 0.9];
function xt9t_stem(u) {   // branch stem in branch-local coords (canvas 880 x 330), u = 0 at the left edge
  const ax = 0, ay = 150, cx = 430, cy = 114, bx = 840, by = 176, x = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * cx + u * u * bx, y = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * cy + u * u * by;
  const tx = 2 * (1 - u) * (cx - ax) + 2 * u * (bx - cx), ty = 2 * (1 - u) * (cy - ay) + 2 * u * (by - cy), l = Math.hypot(tx, ty);
  return [x, y, tx / l, ty / l];
}
let xt9t_brC = null;
function xt9t_branch() {   // snowy fir branch with unlit bulbs and a bauble, plus its night copy
  if (xt9t_brC && xt9t_brC.n === xt9t_imgN) return xt9t_brC;
  const c = mk(880, 330), x = c.getContext('2d');
  x.lineCap = 'round';
  // a fir branch: woody stem, side twigs, then layers of needles (dark back, mid, light front tips); needles under the
  // stem stay short so they do not cover the ribbon of the tag hanging below
  const twigs = [[0.12, -1, 120], [0.3, -1, 150], [0.47, -1, 120], [0.64, -1, 140], [0.8, -1, 110], [0.93, 1, 80], [0.38, 1, 60], [0.72, 1, 55]];
  const runs = [];   // [x, y, dx, dy, len, size, under]
  for (const [u, side, len] of twigs) { const [sx, sy, tx, ty] = xt9t_stem(u), a = Math.atan2(ty, tx) + side * 0.6; runs.push([sx, sy, Math.cos(a), Math.sin(a), len, 34, side > 0]); }
  x.strokeStyle = '#4a3020'; x.lineWidth = 10; x.beginPath(); for (let i = 0; i <= 30; i++) { const [sx, sy] = xt9t_stem(i / 30); if (i) x.lineTo(sx, sy); else x.moveTo(sx, sy); } x.stroke();
  for (const [sx, sy, dx, dy, len] of runs) { x.lineWidth = 5; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + dx * len, sy + dy * len); x.stroke(); }
  const pts = [];   // needle fans: [x, y, direction, size, allow long needles downwards, seed]
  for (let i = 0; i < 150; i++) { const u = i / 149, [sx, sy, tx, ty] = xt9t_stem(u); pts.push([sx, sy, Math.atan2(ty, tx), 46 * (1 - u * 0.35), false, i * 3]); }
  runs.forEach(([sx, sy, dx, dy, len, size, under], r) => { const n = Math.round(len / 7), ang = Math.atan2(dy, dx); for (let i = 0; i < n; i++) { const u = i / (n - 1); pts.push([sx + dx * len * u, sy + dy * len * u, ang, size * (1 - u * 0.5), under, 500 + r * 40 + i]); } });
  xt9t_needles(x, pts);
  // a few clumps of snow resting on top
  for (const [u, r] of [[0.06, 20], [0.2, 26], [0.36, 22], [0.53, 28], [0.69, 22], [0.84, 18]]) {
    const [sx, sy, tx, ty] = xt9t_stem(u), cy = sy - 18, sg = x.createLinearGradient(0, cy - r * 0.7, 0, cy + r * 0.5);
    sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.6, '#eef3ff'); sg.addColorStop(1, '#b9c8ea'); x.fillStyle = sg;
    x.save(); x.translate(sx, cy); x.rotate(Math.atan2(ty, tx)); x.beginPath(); x.ellipse(0, 0, r * 1.5, r * 0.55, 0, 0, 7); x.ellipse(-r * 0.8, 3, r * 0.8, r * 0.42, 0, 0, 7); x.ellipse(r * 0.9, 2, r * 0.75, r * 0.4, 0, 0, 7); x.fill(); x.restore();
  }
  // wire + unlit bulbs hanging just under the stem
  x.strokeStyle = 'rgba(40,40,30,0.75)'; x.lineWidth = 2.4; x.beginPath();
  for (let i = 0; i <= 40; i++) { const u = 0.04 + 0.92 * i / 40, [sx, sy] = xt9t_stem(u); const yy = sy + 16 + 6 * Math.sin(u * Math.PI * 6.5); if (i) x.lineTo(sx, yy); else x.moveTo(sx, yy); }
  x.stroke();
  const bulbs = XT9T_D1BULB.map((u) => { const [sx, sy] = xt9t_stem(u); return [sx, sy + 26 + 6 * Math.sin(u * Math.PI * 6.5)]; });
  for (const [px, py] of bulbs) xt9t_glass(x, px, py, 1.5);
  const bb = xt9t_img.bauble; if (bb) { const [sx, sy] = xt9t_stem(0.97); x.strokeStyle = '#c79744'; x.lineWidth = 2; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx, sy + 70); x.stroke(); drawImg(x, bb, sx, sy + 112, 92, 0.05); }
  return (xt9t_brC = { n: xt9t_imgN, c, dark: xt9t_darken(c, 'rgba(12,18,48,0.7)'), bulbs });
}
function xt9t_d1(ctx, t) {
  const T = XT9T_T.d1, D = T.dur, inK = eback(lin(t, 0, 0.42), 1.25), out = ei(lin(t, D - 0.5, D - 0.05)), ring = T.ring, lit = eo(lin(t, ring, ring + 0.28));
  const pk = decay(t, [[ring, 1], [T.amt, 0.6]], 9), bt = t > T.end ? 0 : beatK(t, 0.9, T.beat * 3);
  const L = XT9T_D1, C = L.card, B = xt9t_branch();
  ctx.save(); ctx.translate(-(1 - inK) * 860 - out * 860, 0);
  // soft shade in the corner so the tag reads on any stream; warm glow once lit
  alertPiece(ctx, 'backdrop', 430, 800, 860, 560, () => {
    ctx.save(); const sh = ctx.createRadialGradient(360, 900, 60, 360, 900, 720); sh.addColorStop(0, 'rgba(8,10,30,0.55)'); sh.addColorStop(1, 'rgba(8,10,30,0)'); ctx.fillStyle = sh; ctx.fillRect(-200, 360, 1300, 800); ctx.restore();
  });
  if (lit > 0) alertPiece(ctx, 'effect', C.x, C.y, C.w * 1.5, C.h * 1.5, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32 * lit + 0.25 * pk; ctx.drawImage(tintDot('#ffb860'), C.x - 520, C.y - 360, 1040, 680); ctx.restore();
  });
  ringBurst(ctx, C.x, C.y - 120, t - ring, { r0: 60, r1: 520, sq: 0.45, w: 22, dur: 0.6, rot: 0, col: 'rgba(255,214,140,0.85)' });
  // tag on two cords (drawn before the branch so the knots hide in the needles)
  const sw = t - 0.38, swing = sw > 0 ? 0.045 * Math.exp(-sw * 2.2) * Math.sin(sw * 7.5) : 0, bump = decay(t, [[ring, 1]], 7) * Math.sin((t - ring) * 22) * 0.015;
  const rot = swing + bump + 0.008 * Math.sin(t * 1.3), CC = xt9t_card(C.w, C.h), top = C.y - C.h / 2;
  ctx.save(); ctx.translate(C.x, top); ctx.rotate(rot);
  alertPiece(ctx, 'ribbon', 0, -25, C.w - 60, 120, () => {
    ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const d of [-1, 1]) { const ex = d * (C.w / 2 - 34), ey = 34, [sx, sy] = xt9t_stem(d < 0 ? 0.13 : 0.86), ax = L.bx + sx - C.x, ay = L.by + sy - top; ctx.save(); ctx.rotate(-rot); ctx.beginPath(); ctx.moveTo(Math.cos(rot) * ex - Math.sin(rot) * ey, Math.sin(rot) * ex + Math.cos(rot) * ey); ctx.lineTo(ax, ay); ctx.stroke(); ctx.restore(); }
  });
  ctx.translate(0, C.h / 2); const s = 1 + pk * 0.02 + bt * 0.006; ctx.scale(s, s);
  xt9t_plate(ctx, C, CC, lit);
  if (lit > 0) { ctx.save(); ctx.globalAlpha *= lit;
    const done = inK >= 1 && out <= 0 && t > T.amt + 0.3;
    xt9t_cardText(ctx, t, CC, { nameF: 40, type0: T.type0, type1: T.type1, my: -28, mw: C.w - 110, mh: C.h - 150, max: 40, min: 19, done });
    xt9t_amount(ctx, 0, C.h / 2 - 50, "62px 'Dela Gothic One', 'Noto Sans TC'", C.w - 230, lin(t, T.amt - 0.04, T.amt + 0.22), done, -0.02);
    ctx.restore(); }
  ctx.restore();
  // branch: night copy, then the lit copy on the bell
  ctx.save(); ctx.translate(L.bx, L.by + bt * 2);
  alertPiece(ctx, 'tree', B.c.width / 2, B.c.height / 2, B.c.width, B.c.height, () => {
    if (lit < 1) ctx.drawImage(B.dark, 0, 0);
    if (lit > 0) { ctx.save(); ctx.globalAlpha *= lit; ctx.drawImage(B.c, 0, 0); ctx.restore(); }
    if (lit > 0) alertPiece(ctx, 'lights', B.c.width / 2, B.c.height / 2, B.c.width, B.c.height, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      B.bulbs.forEach(([bx, by], i) => { const d = t - ring - i * 0.03; if (d < 0) return; const pop = Math.exp(-d * 5), tw = 0.8 + 0.2 * Math.sin(t * 3.4 + i * 1.9);
        xt9t_bulb(ctx, bx, by, XT9T_COLS[i % 5], clamp(d / 0.05) * Math.min(1.5, tw + pop), 46 + pop * 34); });
      ctx.restore();
    });
  });
  for (let i = 0; i < B.bulbs.length; i += 2) xt9t_sparks(ctx, B.bulbs[i][0], B.bulbs[i][1], t - ring, 7, 1980 + i * 11, 40, 150, 11, 0.8);
  ctx.restore();
  // amount sparkle, title, falling snow in the corner
  if (t > T.amt) xt9t_sparks(ctx, C.x, C.y + C.h / 2 - 50, t - T.amt, 18, 1990, 120, 330, 14, 1.0, 0.45);
  xt9t_pill(ctx, L.title[0], L.title[1], lin(t, ring - 0.05, ring + 0.17), { maxW: 520, s: 1 + bt * 0.02 });
  if (lit > 0) { sparkleField(ctx, t * 0.8, 5, 40, 560, 800, 690, 0.6 * lit, ['#fff', '#ffe6a8']); sparkleField(ctx, t * 0.8 + 0.5, 3, 716, 700, 860, 1040, 0.6 * lit, ['#fff', '#ffe6a8']); }
  xt9t_snow(ctx, t, 26, 2001, -20, 460, 820, 640, 2.4, 50, 0.7, '#f2f5ff');
  ctx.restore();
}

// =============== d2: a string of lights pulled in from the left ===============
const XT9T_D2 = { y: 640, hang: [-2350, -1890, -1430, -970, -510, -50, 410, 830, 1250, 1600, 1990], card: { x: 830, y: 862, w: 1000, h: 296, l: 72 }, tag: { x: 1600, y: 790, w: 410, h: 150, l: 50 }, title: [338, 574] };
const xt9t_d2off = (t) => (1 - eo(lin(t, 0, XT9T_T.d2.pull))) * 2400;
function xt9t_wy(x) {
  const H_ = XT9T_D2.hang; let i = 0; while (i < H_.length - 2 && x > H_[i + 1]) i++;
  const a = H_[i], b = H_[i + 1], u = clamp((x - a) / (b - a)); return XT9T_D2.y + 0.085 * (b - a) * 4 * u * (1 - u) - (i % 2 ? 6 : 0) * Math.sin(u * Math.PI);
}
let xt9t_wireC = null;
function xt9t_wire() {   // the whole wire (x from -2400 to 2000) with unlit bulbs, cached, plus bulb list
  if (xt9t_wireC) return xt9t_wireC;
  const x0 = -2420, c = mk(4440, 140), x = c.getContext('2d'), oy = XT9T_D2.y - 50, bulbs = [];
  x.lineCap = 'round';
  for (const [col, lw] of [['rgba(30,34,26,0.85)', 4], ['rgba(120,130,90,0.55)', 1.6]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); for (let px = -2400; px <= 2010; px += 10) { const py = xt9t_wy(px) - oy; if (px === -2400) x.moveTo(px - x0, py); else x.lineTo(px - x0, py); } x.stroke(); }
  const pts = []; for (let px = -2400; px <= 2010; px += 7) { const a = Math.atan2(xt9t_wy(px + 4) - xt9t_wy(px - 4), 8) + (px % 14 ? 0 : Math.PI); pts.push([px - x0, xt9t_wy(px) - oy, a, 20, true, px]); }
  xt9t_needles(x, pts);
  let i = 0; for (let px = -2380; px <= 1980; px += 46) { const py = xt9t_wy(px) + 16; bulbs.push([px, py, XT9T_COLS[i % 5], i]); xt9t_glass(x, px - x0, py - oy, 1.5); i++; }
  return (xt9t_wireC = { c, x0, oy, bulbs });
}
let xt9t_tagC = null;
function xt9t_tag() {   // red velvet amount tag
  if (xt9t_tagC) return xt9t_tagC; const { w, h } = XT9T_D2.tag, pad = 40, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d'); x.translate(pad + w / 2, pad + h / 2);
  const shape = () => { x.beginPath(); x.moveTo(-w / 2 + 40, -h / 2); x.lineTo(w / 2 - 40, -h / 2); x.lineTo(w / 2, -h / 2 + 40); x.lineTo(w / 2, h / 2 - 16); x.quadraticCurveTo(w / 2, h / 2, w / 2 - 16, h / 2); x.lineTo(-w / 2 + 16, h / 2); x.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - 16); x.lineTo(-w / 2, -h / 2 + 40); x.closePath(); };
  x.save(); x.shadowColor = 'rgba(20,0,8,0.55)'; x.shadowBlur = 20; x.shadowOffsetY = 10; shape(); const g2 = x.createLinearGradient(0, -h / 2, 0, h / 2); g2.addColorStop(0, '#e03c52'); g2.addColorStop(0.6, '#b01c36'); g2.addColorStop(1, '#7c0e26'); x.fillStyle = g2; x.fill(); x.restore();
  x.strokeStyle = '#ffd98e'; x.lineWidth = 4; shape(); x.stroke();
  x.save(); x.translate(0, 0); x.scale((w - 22) / w, (h - 22) / h); x.strokeStyle = 'rgba(255,217,142,0.5)'; x.lineWidth = 1.6; x.setLineDash([5, 5]); shape(); x.stroke(); x.restore();
  x.fillStyle = '#c79744'; x.beginPath(); x.arc(0, -h / 2 + 22, 10, 0, 7); x.fill(); x.fillStyle = '#3a0a14'; x.beginPath(); x.arc(0, -h / 2 + 22, 4.5, 0, 7); x.fill();
  xt9t_holly(x, -w / 2 + 34, -h / 2 + 30, 0.6, false);
  return (xt9t_tagC = { c, dark: xt9t_darken(c, 'rgba(14,20,52,0.78)'), pad });
}
function xt9t_d2(ctx, t) {
  const T = XT9T_T.d2, D = T.dur, L = XT9T_D2, off = xt9t_d2off(t), up = 1 - eo5(lin(t, 0, 0.35)), out = ei(lin(t, D - 0.5, D - 0.05));
  const top = T.top, spark = t < T.light0 ? -1e9 : mixv(-40, 1990, lin(t, T.light0, top)), onAt = (px) => T.light0 + (top - T.light0) * (px + 40) / 2030;
  const pk = decay(t, [[top, 1], [top + 0.4, 0.3]], 8), bt = t > top ? beatK(t, top, T.beat * 3) : 0, ch = t > top + 0.2;
  const phiC = xt9t_swing('d2c', D, (q) => -xt9t_d2off(q), 6.2, 2.4, 0.0009)(t), phiT = xt9t_swing('d2t', D, (q) => -xt9t_d2off(q), 7.6, 2.6, 0.001)(t);
  ctx.save(); ctx.translate(0, (up + out) * 560);
  // lower-third shade; warm wash after the climax
  alertPiece(ctx, 'backdrop', CX, 790, W, 580, () => {
    const hz = ctx.createLinearGradient(0, 500, 0, H); hz.addColorStop(0, 'rgba(8,10,34,0)'); hz.addColorStop(0.35, 'rgba(8,10,34,0.5)'); hz.addColorStop(1, 'rgba(8,10,34,0.8)'); ctx.fillStyle = hz; ctx.fillRect(-80, 500, W + 160, H - 420);
  });
  const warm = t > T.light0 ? 0.25 * lin(t, T.light0, top) + 0.25 * lin(t, top, top + 0.3) + 0.25 * pk : 0;
  if (warm > 0) alertPiece(ctx, 'effect', CX, L.y, W, 500, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(warm); ctx.translate(960, 860); ctx.scale(1, 0.32); ctx.drawImage(tintDot('#ffb05a'), -1100, -1100, 2200, 2200); ctx.restore();
  });
  if (t > top) ringBurst(ctx, 960, L.y + 20, t - top, { r0: 100, r1: 1200, sq: 0.12, w: 14, dur: 0.6, rot: 0, col: 'rgba(255,220,150,0.5)' });
  ctx.save(); ctx.translate(-off, 0);
  const Wr = xt9t_wire(), lit = (px) => (t >= onAt(px) ? 1 : 0);
  // cords + card + tag hang under the wire
  const cardLit = eo(lin(t, onAt(L.card.x - L.card.w / 2 + 80), onAt(L.card.x - L.card.w / 2 + 80) + 0.3)), tagLit = eo(lin(t, top, top + 0.22));
  const C = L.card, CC = xt9t_card(C.w, C.h), dx = Math.sin(phiC) * C.l, dy = (1 - Math.cos(phiC)) * C.l, cx = C.x + dx, cy = C.y + dy;
  const G = L.tag, TG = xt9t_tag();
  alertPiece(ctx, 'ribbon', (cx + G.x) / 2 - C.w / 4, L.y + 40, G.x - cx + C.w / 2, 160, () => {
    ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const d of [-1, 1]) { const ex = cx + d * (C.w / 2 - 34), ey = cy - C.h / 2 + 34, hx = C.x + d * (C.w / 2 - 34); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(hx, xt9t_wy(hx) + 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(G.x, xt9t_wy(G.x) + 2); ctx.lineTo(G.x + Math.sin(phiT) * (G.l + 22), xt9t_wy(G.x) + Math.cos(phiT) * (G.l + 22)); ctx.stroke();
  });
  alertPiece(ctx, 'accent', CX + off, Wr.oy + Wr.c.height / 2, W, Wr.c.height, () => ctx.drawImage(Wr.c, Wr.x0, Wr.oy));
  // card
  ctx.save(); ctx.translate(cx, cy); const s = 1 + pk * 0.015 + bt * 0.006; ctx.scale(s, s);
  xt9t_plate(ctx, C, CC, cardLit);
  if (cardLit > 0) { ctx.save(); ctx.globalAlpha *= cardLit;
    xt9t_cardText(ctx, t, CC, { nameF: 44, type0: T.type0, type1: T.type1, my: 14, mw: C.w - 200, mh: C.h - 106, max: 44, min: 20, done: off < 1 && out <= 0 && t > top + 0.3 && Math.abs(phiC) < 0.05 });
    ctx.restore(); }
  ctx.restore();
  // amount tag (pivots on its cord)
  ctx.save(); ctx.translate(G.x, xt9t_wy(G.x) + 2); ctx.rotate(-phiT); ctx.translate(0, G.l + G.h / 2); const ts = 1 + 0.08 * decay(t, [[top, 1]], 6); ctx.scale(ts, ts);
  xt9t_plate(ctx, G, TG, tagLit, 'item');
  if (tagLit > 0) {
    xt9t_amount(ctx, 0, 12, "70px 'Dela Gothic One', 'Noto Sans TC'", G.w - 70, lin(t, top - 0.02, top + 0.22), off < 1 && out <= 0 && t > top + 0.3 && Math.abs(phiT) < 0.05); }
  ctx.restore();
  // bulbs
  if (t >= T.light0) alertPiece(ctx, 'lights', CX + off, L.y, W, 130, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [px, py, col, i] of Wr.bulbs) {
      const sx = px - off; if (sx < -60 || sx > W + 60) continue;
      const d = t - onAt(px); if (d < 0) continue;
      const pop = Math.exp(-d * 5), chase = ch ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5 - i * 0.7), 2) : 0.85 + 0.15 * Math.sin(t * 3.1 + i * 1.7);
      xt9t_bulb(ctx, px, py, col, clamp(d / 0.05) * Math.min(1.6, chase + pop * 0.8 + pk * 0.7), 40 + pop * 30 + pk * 24);
    }
    // the spark running along the wire
    if (spark > -100 && t < top + 0.05) { const sy = xt9t_wy(spark) + 4, fl = 1 + 0.2 * Math.sin(t * 40);
      for (let k = 10; k >= 1; k--) { const px = spark - k * 18; ctx.globalAlpha = 0.35 * (1 - k / 11); ctx.drawImage(tintDot('#ffd36e'), px - 18, xt9t_wy(px) - 14, 36, 36); }
      ctx.globalAlpha = 0.9; ctx.drawImage(tintDot('#ffe2a0'), spark - 60 * fl, sy - 60 * fl, 120 * fl, 120 * fl); ctx.globalAlpha = 1; star4(ctx, spark, sy, 24 * fl, '#ffffff', 0.95); }
    ctx.restore();
  });
  if (t > T.light0 && t < top + 0.6) for (let k = 0; k < 14; k++) { const px = -40 + (2030 * k) / 13, d = t - onAt(px); if (d > 0 && d < 0.6) xt9t_sparks(ctx, px, xt9t_wy(px) + 12, d, 5, 2010 + k * 7, 30, 110, 9, 0.6); }
  if (t > top) for (let k = 0; k < 6; k++) xt9t_sparks(ctx, 160 + k * 320, xt9t_wy(160 + k * 320) + 12, t - top - k * 0.03, 10, 2050 + k * 13, 80, 260, 14, 1.0);
  ctx.restore();
  // title, snow, floating sparkles
  xt9t_pill(ctx, L.title[0], L.title[1], lin(t, T.pull - 0.1, T.pull + 0.12), { maxW: 640, s: 1 + bt * 0.03 + pk * 0.04 });
  if (t > top) for (const [i, a, b, c, d] of [[0, 20, 560, 320, 1040], [1, 1340, 860, 1900, 1040], [2, 340, 520, 1900, 640]]) sparkleField(ctx, t * 0.8 + i * 0.37, 4 + i, a, b, c, d, 0.55, ['#fff', '#ffe6a8']);
  xt9t_snow(ctx, t, 40, 2101, -20, 480, W + 40, 600, 2.2, 46, 0.6, '#f2f5ff');
  ctx.restore();
}

// =============== d3: half-size tree on the right, lit ring by ring ===============
const XT9T_D3 = { tx: 1400, ty: 262, s: 0.8, ringY: [772, 590, 410, 252], card: { x: 600, y: 470, w: 820, h: 392 }, amt: [600, 770], title: [600, 938] };
const XT9T_ORN = [['bauble', 168, 712, 84, -0.06], ['gingerbread', 418, 700, 86, 0.05], ['stocking', 236, 584, 80, 0.04], ['gift', 378, 566, 72, -0.05],
  ['snowflake', 262, 444, 74, 0.03], ['bauble', 352, 448, 64, 0.06], ['star', 302, 300, 62, -0.04], ['gingerbread', 104, 808, 70, -0.08], ['bauble', 494, 810, 72, 0.07]];
const xt9t_hw = (iy) => clamp((iy - 12) / 815) * 292;
let xt9t_ringsC = null;
function xt9t_rings() {   // garlands in tree-image coords (x relative to the trunk centre)
  if (xt9t_ringsC) return xt9t_ringsC;
  return (xt9t_ringsC = XT9T_D3.ringY.map((yc, i) => {
    const hw = xt9t_hw(yc) * 0.9, sag = hw * 0.17, tilt = hw * 0.1 * (i % 2 ? -1 : 1), n = Math.max(6, Math.round(hw * 1.84 / 24)), pts = [], curve = [];
    const at = (u) => [u * hw, yc + sag * (1 - u * u) + tilt * u];
    for (let j = 0; j < n; j++) pts.push(at(-0.94 + 1.88 * j / (n - 1)));
    for (let j = 0; j <= 24; j++) curve.push(at(-1 + 2 * j / 24));
    return { pts, curve, cy: yc + sag * 0.55, top: yc - sag * 0.3, hw, dir: i % 2 ? -1 : 1 };
  }));
}
let xt9t_treeC = null;
function xt9t_tree() {   // decorated tree, night and lit versions, star crops (same look as the d4)
  if (!xt9t_img.tree) return null;
  if (xt9t_treeC && xt9t_treeC.n === xt9t_imgN) return xt9t_treeC;
  const pad = 40, w = 680, h = 980, deco = mk(w, h), d = deco.getContext('2d');
  d.translate(pad, pad); d.drawImage(xt9t_img.tree, 0, 0); d.lineCap = 'round';
  for (const rg of xt9t_rings()) { d.beginPath(); rg.curve.forEach(([lx, ly], j) => { if (j) d.lineTo(lx + 300, ly); else d.moveTo(lx + 300, ly); }); d.strokeStyle = 'rgba(40,40,30,0.55)'; d.lineWidth = 3.2; d.stroke(); d.strokeStyle = 'rgba(120,110,70,0.6)'; d.lineWidth = 1.4; d.stroke(); }
  for (const [k, ix, iy, oh, rot] of XT9T_ORN) { const im = xt9t_img[k]; if (im) { d.save(); d.shadowColor = 'rgba(20,30,20,0.35)'; d.shadowBlur = 8; d.shadowOffsetY = 5; drawImg(d, im, ix, iy, oh, rot); d.restore(); } }
  for (const rg of xt9t_rings()) for (const [lx, ly] of rg.pts) xt9t_glass(d, lx + 300, ly);
  const dark = mk(w, h), x = dark.getContext('2d');
  x.drawImage(deco, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(9,14,42,0.88)'; x.fillRect(0, 0, w, h);
  const rim = silhouette(deco, '#9fb6ff'), rx = rim.getContext('2d'); rx.globalCompositeOperation = 'destination-out'; rx.drawImage(deco, -5, 4);
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.5; x.drawImage(rim, 0, 0); x.globalAlpha = 1;
  const lit = mk(w, h), y = lit.getContext('2d');
  y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#7a9f6c'; y.fillRect(0, 0, w, h);
  y.globalCompositeOperation = 'destination-in'; y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'source-atop';
  const sh = y.createLinearGradient(pad, 0, pad + 600, 0); sh.addColorStop(0, 'rgba(40,20,50,0.38)'); sh.addColorStop(0.35, 'rgba(40,20,50,0)'); sh.addColorStop(0.7, 'rgba(40,20,50,0)'); sh.addColorStop(1, 'rgba(40,20,50,0.42)');
  y.fillStyle = sh; y.fillRect(0, 0, w, h);
  const wm = y.createRadialGradient(pad + 300, pad + 640, 40, pad + 300, pad + 520, 640); wm.addColorStop(0, 'rgba(255,196,110,0.22)'); wm.addColorStop(1, 'rgba(255,160,110,0.04)'); y.fillStyle = wm; y.fillRect(0, 0, w, h);
  const rim2 = silhouette(deco, '#ffe3a8'), r2 = rim2.getContext('2d'); r2.globalCompositeOperation = 'destination-out'; r2.drawImage(deco, 4, 3);
  y.globalCompositeOperation = 'source-over'; y.globalAlpha = 0.85; y.drawImage(rim2, 0, 0); y.globalAlpha = 1;
  const star = xt9t_img.topstar, sc = star ? mk(star.width, star.height - 30) : null; let starDark = null;
  if (star) { sc.getContext('2d').drawImage(star, 0, -30); starDark = xt9t_darken(sc, 'rgba(10,14,40,0.8)'); }
  return (xt9t_treeC = { n: xt9t_imgN, dark, lit, scratch: mk(w, h), ox: -300 - pad, oy: -pad, w, h, star: sc, starDark });
}
let xt9t_raysC = null;
function xt9t_rays() {
  if (xt9t_raysC) return xt9t_raysC;
  const c = mk(512, 512), x = c.getContext('2d'), fade = x.createRadialGradient(256, 256, 0, 256, 256, 256);
  fade.addColorStop(0, 'rgba(255,246,214,1)'); fade.addColorStop(0.35, 'rgba(255,220,150,0.5)'); fade.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = fade; x.beginPath();
  for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2 + R(i, 2151) * 0.12, sp = 0.012 + R(i, 2152) * (i % 2 ? 0.02 : 0.04); x.moveTo(256, 256); x.lineTo(256 + 256 * Math.cos(a - sp), 256 + 256 * Math.sin(a - sp)); x.lineTo(256 + 256 * Math.cos(a + sp), 256 + 256 * Math.sin(a + sp)); x.closePath(); }
  x.fill(); return (xt9t_raysC = c);
}
function xt9t_level(t) {   // tree-image y above which the tree is still dark
  const T = XT9T_T.d3, rg = xt9t_rings(); let L = 940;
  T.cues.forEach((q, i) => { L = mixv(L, rg[i].top - 40, eo(lin(t, q, q + 0.45))); });
  return mixv(L, -80, eio(lin(t, T.charge, T.boom)));
}
function xt9t_onAt(i, j, n) { return XT9T_T.d3.cues[i] + (xt9t_rings()[i].dir > 0 ? j : n - 1 - j) * 0.26 / (n - 1); }
function xt9t_treeDraw(ctx, t) {   // inside the tree transform (tree-image coords, x centred)
  const T = XT9T_T.d3, B = T.boom, C = xt9t_tree(); if (!C) return; const lv = xt9t_level(t), litAll = t >= B;
  alertPiece(ctx, 'tree', 0, 450, 600, 900, () => {
    if (!litAll || lv > -20) ctx.drawImage(C.dark, C.ox, C.oy);
    if (lv < C.h) {
      if (lv <= -20 || litAll) ctx.drawImage(C.lit, C.ox, C.oy);
      else { const x = C.scratch.getContext('2d'), ly = lv - C.oy; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, C.w, C.h); x.drawImage(C.lit, 0, 0);
        const gr = x.createLinearGradient(0, ly - 110, 0, ly + 20); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-in'; x.fillStyle = gr; x.fillRect(0, 0, C.w, C.h);
        ctx.drawImage(C.scratch, C.ox, C.oy); }
    }
    if (t >= B) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 * Math.exp(-(t - B) * 2.5); ctx.drawImage(C.lit, C.ox, C.oy); ctx.restore(); }
    // ring glow, bulbs, ring halo + sparks
    if (t >= T.cues[0] - 0.05) alertPiece(ctx, 'lights', 0, 450, 600, 900, () => {
      const drain = t >= T.charge && t < B ? 1 - 0.5 * eo(lin(t, T.charge, B - 0.05)) : 1, post = t >= B ? Math.exp(-(t - B) * 3) : 0;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      xt9t_rings().forEach((rg, i) => {
        const f = eo(lin(t, T.cues[i], T.cues[i] + 0.4)); if (f > 0) { ctx.globalAlpha = 0.3 * f * drain; ctx.drawImage(tintDot('#ffc070'), -rg.hw * 1.35, rg.cy - rg.hw * 0.42 - 10, rg.hw * 2.7, rg.hw * 0.84 + 20); }
        const n = rg.pts.length;
        rg.pts.forEach(([x, y], j) => { const d = t - xt9t_onAt(i, j, n); if (d < 0) return; const ord = rg.dir > 0 ? j : n - 1 - j, pop = Math.exp(-d * 5);
          const chase = t >= B ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.2 - ord * 0.75 + i * 1.3), 2) : 0.8 + 0.2 * Math.sin(t * 3.1 + j * 1.7 + i * 2.3);
          xt9t_bulb(ctx, x, y, XT9T_COLS[(j + i * 2) % 5], clamp(d / 0.05) * Math.min(1.6, chase * drain + pop * 0.9 + post * 0.6), 30 + pop * 34 + post * 14); });
        const d = t - T.cues[i]; if (d > -0.05 && d < 1) { ctx.save(); ctx.globalAlpha = 0.5 * Math.exp(-Math.max(0, d) * 3.2) * clamp((d + 0.05) / 0.08); ctx.translate(0, rg.cy); ctx.scale(1, 0.32); ctx.drawImage(tintDot('#ffd28a'), -rg.hw * 2.3, -rg.hw * 2.3, rg.hw * 4.6, rg.hw * 4.6); ctx.restore(); }
      });
      ctx.restore();
    });
    xt9t_rings().forEach((rg, i) => { const d = t - T.cues[i];
      ringBurst(ctx, 0, rg.cy, d, { r0: rg.hw * 0.6, r1: rg.hw * 1.8 + 200, sq: 0.24, dur: 0.75, w: 14, rot: 0, col: 'rgba(255,206,120,0.75)' });
      if (d > 0 && d < 0.8) alertPiece(ctx, 'confetti', 0, rg.cy, rg.hw * 2, 240, () => {
        for (let k = 0; k < 10; k++) { const p = rg.pts[(k * 3) % rg.pts.length], q = d / 0.8, ang = R(k + i * 31, 2171) * Math.PI * 2, v = 50 + R(k + i * 31, 2172) * 110;
          star4(ctx, p[0] + Math.cos(ang) * v * eo(q), p[1] + Math.sin(ang) * v * eo(q) * 0.7 - 26 * q, (6 + R(k, 2173) * 9) * (1 - q), k % 3 ? '#fff4c8' : '#ffd36e', 1 - q); }
      });
    });
  });
}
function xt9t_orbPos(t) {   // guide light: runs along each ring, hops to the next, then climbs to the star
  const T = XT9T_T.d3, rg = xt9t_rings(), st = (i) => rg[i].pts[rg[i].dir > 0 ? 0 : rg[i].pts.length - 1], en = (i) => rg[i].pts[rg[i].dir > 0 ? rg[i].pts.length - 1 : 0];
  const bez = (a, c, b, k) => [mixv(mixv(a[0], c[0], k), mixv(c[0], b[0], k), k), mixv(mixv(a[1], c[1], k), mixv(c[1], b[1], k), k)];
  if (t < 0.55) return null;
  if (t < T.cues[0]) { const s = st(0); return bez([380, 1060], [300, 860], s, eio(lin(t, 0.55, T.cues[0]))); }
  for (let i = 0; i < 4; i++) {
    const a = T.cues[i], e = a + 0.26, nx = i < 3 ? T.cues[i + 1] : T.charge;
    if (t < e) { const P_ = rg[i].pts, n = P_.length, f = lin(t, a, e) * (n - 1), j = Math.min(n - 2, Math.floor(f)), ii = rg[i].dir > 0 ? j : n - 1 - j, jj = rg[i].dir > 0 ? j + 1 : n - 2 - j;
      return [mixv(P_[ii][0], P_[jj][0], f - j), mixv(P_[ii][1], P_[jj][1], f - j)]; }
    if (t < nx) { const A = en(i), Bp = i < 3 ? st(i + 1) : [0, 30]; return bez(A, [A[0] + rg[i].dir * 90, mixv(A[1], Bp[1], 0.5)], Bp, eio(lin(t, e, nx))); }
  }
  if (t < T.boom) return [0, mixv(30, -40, eo(lin(t, T.charge, T.boom - 0.05)))];
  return null;
}
function xt9t_orb(ctx, t) {
  if (t < 0.55 || t >= XT9T_T.d3.boom) return;
  const p = xt9t_orbPos(t); if (!p) return;
  alertPiece(ctx, 'item', p[0], p[1], 120, 120, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 20; k >= 0; k--) { const p = xt9t_orbPos(t - k * 0.012); if (!p) continue; const s = 1 - k / 21, r = 5 + 20 * s; ctx.globalAlpha = 0.42 * s; ctx.drawImage(tintDot(k % 2 ? '#ffd36e' : '#fff4d0'), p[0] - r, p[1] - r, r * 2, r * 2); }
    const fl = 1 + 0.15 * Math.sin(t * 40); ctx.globalAlpha = 0.85; ctx.drawImage(tintDot('#ffe2a0'), p[0] - 60 * fl, p[1] - 60 * fl, 120 * fl, 120 * fl); ctx.globalAlpha = 1; ctx.drawImage(glowDot(), p[0] - 16, p[1] - 16, 32, 32); star4(ctx, p[0], p[1], 22 * fl, '#ffffff', 0.9);
    ctx.restore();
  });
}
function xt9t_star(ctx, t) {   // tree coords; the star sits at (0, -38)
  const C = xt9t_tree(), T = XT9T_T.d3, B = T.boom, sx = 0, sy = -38; if (!C || !C.star) return;
  const ch = eo(lin(t, T.charge, B)), lit = t >= B, pk = lit ? Math.exp(-(t - B) * 4) : 0, sh = 160 * (1 + 0.14 * pk + 0.03 * ch + (lit ? 0.02 * Math.sin(t * 3) : 0));
  alertPiece(ctx, 'star', sx, sy + 6, sh, sh, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const ga = lit ? 0.7 + 0.15 * Math.sin(t * 2.4) + 0.5 * pk : 0.12 + 0.55 * ch;
    ctx.globalAlpha = clamp(ga * 0.65); ctx.drawImage(tintDot('#ffcf78'), sx - 300, sy - 300, 600, 600);
    ctx.globalAlpha = clamp(ga); ctx.drawImage(tintDot('#fff2c8'), sx - 140, sy - 140, 280, 280); ctx.restore();
    const w = C.star.width * sh / C.star.height;
    ctx.drawImage(lit ? C.star : C.starDark, sx - w / 2, sy - sh / 2 + 6, w, sh);
    if (!lit && ch > 0) { ctx.save(); ctx.globalAlpha *= ch; ctx.drawImage(C.star, sx - w / 2, sy - sh / 2 + 6, w, sh); ctx.restore(); }
    if (lit || ch > 0) { const c = lit ? 0.5 + 0.25 * Math.sin(t * 5) + pk : ch; ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, sx, sy + 8, 80 * c + 26, '#ffffff', clamp(c)); ctx.translate(sx, sy + 8); ctx.rotate(Math.PI / 4); star4(ctx, 0, 0, 44 * c + 12, '#fff4c8', clamp(c * 0.8)); ctx.restore(); }
  });
}
function xt9t_gather(ctx, t) {   // 2.85 whoosh: light pulled in to the star (tree coords)
  const T = XT9T_T.d3; if (t < T.charge - 0.05 || t >= T.boom) return;
  alertPiece(ctx, 'confetti', 0, -38, 1300, 980, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 44; i++) { const k = lin(t, T.charge + R(i, 2191) * 0.15, T.boom - 0.02); if (k <= 0 || k >= 1) continue;
      const a0 = R(i, 2192) * Math.PI * 2 + k * 2.2, r = (300 + R(i, 2193) * 520) * (1 - ei(k)), x = Math.cos(a0) * r, y = -38 + Math.sin(a0) * r * 0.8;
      ctx.globalAlpha = Math.sin(k * Math.PI); ctx.drawImage(tintDot(i % 3 ? '#ffe0a0' : '#ffffff'), x - 13, y - 13, 26, 26); }
    ctx.restore();
  });
}
function xt9t_d3Scene(ctx, t) {
  const T = XT9T_T.d3, B = T.boom, L = XT9T_D3, app = eo(lin(t, 0, 0.35)), bk = eo(lin(t, B, B + 0.6)), lit4 = T.cues.reduce((s, q) => s + eo(lin(t, q, q + 0.4)), 0) / 4;
  const hits = [[B, 1.0], [T.title, 0.5], [T.amount, 0.45]]; for (let b = T.amount + 1.2; b < T.dur; b += 1.2) hits.push([b, 0.1]);
  const pk = decay(t, hits, 9);
  ctx.save(); ctx.globalAlpha = app;
  // dim the stream: cool blue before, warm after the star
  dimBG(ctx, 1, [L.tx, 620, 1000, `rgba(40,60,150,${0.4 * (1 - bk)})`]);
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => {
    ctx.save(); ctx.fillStyle = 'rgba(4,6,22,0.22)'; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore();
  });
  if (bk > 0 || lit4 > 0) alertPiece(ctx, 'effect', L.tx, 620, 1100, 900, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.25 * lit4 + 0.45 * bk + 0.08 * Math.sin(t * 1.7) * bk); ctx.drawImage(tintDot('#ffae5e'), L.tx - 700, 80, 1400, 1100); ctx.restore();
  });
  ctx.save(); camV2(ctx, CX, CY, 1 + pk * 0.012); shakeAt(ctx, t, pk * 10);
  // snowy ground under the tree
  alertPiece(ctx, 'backdrop', L.tx, L.ty + 900 * L.s + 38, 1100, 210, () => {
    const gy = L.ty + 900 * L.s + 8, gg = ctx.createRadialGradient(L.tx, gy + 30, 20, L.tx, gy + 30, 520);
    gg.addColorStop(0, bk > 0 ? 'rgba(255,236,214,0.75)' : 'rgba(200,214,255,0.55)'); gg.addColorStop(1, 'rgba(200,214,255,0)');
    ctx.save(); ctx.translate(L.tx, gy + 30); ctx.scale(1, 0.18); ctx.translate(-L.tx, -gy - 30); ctx.fillStyle = gg; ctx.fillRect(L.tx - 560, gy - 500, 1120, 1100); ctx.restore();
  });
  xt9t_snow(ctx, t, 70, 2201, -20, -40, W + 40, H + 80, 1.8, 46, 0.55, bk > 0 ? '#fff0dc' : '#d6e0ff');
  // rays behind the tree after the star ignites
  const d = t - B;
  if (d >= 0) alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.16 + 0.34 * Math.exp(-d * 2.6)); ctx.translate(L.tx, L.ty - 38 * L.s); ctx.rotate(t * 0.12); const rs = 560 + 260 * eo(clamp(d / 0.5)); ctx.drawImage(xt9t_rays(), -rs, -rs, rs * 2, rs * 2); ctx.restore();
  });
  ctx.save(); ctx.translate(L.tx, L.ty); ctx.scale(L.s, L.s);
  xt9t_treeDraw(ctx, t); xt9t_star(ctx, t); xt9t_gather(ctx, t); xt9t_orb(ctx, t);
  ctx.restore();
  const [sx, sy] = [L.tx, L.ty - 38 * L.s];
  ringBurst(ctx, sx, sy, d, { r0: 50, r1: 1100, sq: 0.9, w: 26, dur: 0.7, col: 'rgba(255,230,160,0.75)' });
  if (d >= 0 && d < 1.8) xt9t_sparks(ctx, sx, sy, d, 70, 2211, 300, 900, 20, 1.6, 0.85);
  if (d >= 0) sparkleField(ctx, t * 0.8, 12, L.tx - 300, 240, L.tx + 300, 980, 0.55, ['#fff', '#ffe6a8'], 'confetti');
  if (bk > 0) {   // warm bokeh drifting up once the tree is lit
    alertPiece(ctx, 'accent', CX, CY, W, H, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) { const x = R(i, 2241) * W + Math.sin(t * 0.3 + i) * 40, y = ((R(i, 2242) * (H + 300) - t * (20 + R(i, 2243) * 26)) % (H + 300) + H + 300) % (H + 300) - 150, r = 36 + R(i, 2244) * 60;
        ctx.globalAlpha = bk * (0.08 + 0.08 * Math.sin(t * 1.3 + i * 2)); ctx.drawImage(tintDot(['#ffd28a', '#ff9a8a', '#fff0c8'][i % 3]), x - r, y - r, r * 2, r * 2); }
      ctx.restore();
    });
  }
  // gift tag hung from the top edge on two gold cords
  const C = L.card, CC = xt9t_card(C.w, C.h), k = lin(t, T.card, T.card + 0.5);
  if (k > 0) {
    const dropY = (1 - eback(k, 1.3)) * -720, sw = t - T.card - 0.5, rot = (sw > 0 ? 0.04 * Math.exp(-sw * 2) * Math.sin(sw * 6.5) : 0) + 0.006 * Math.sin(t * 1.25), top = C.y - C.h / 2 + dropY;
    const cardLit = eo(lin(t, T.cues[0] - 0.05, T.cues[0] + 0.3));
    ctx.save(); ctx.translate(C.x, top); ctx.rotate(rot);
    alertPiece(ctx, 'ribbon', 0, (34 - top) / 2, C.w - 60, Math.abs(top) + 34, () => {
      ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const dd of [-1, 1]) { const ex = dd * (C.w / 2 - 34), ey = 34; ctx.save(); ctx.rotate(-rot); ctx.beginPath(); ctx.moveTo(Math.cos(rot) * ex - Math.sin(rot) * ey, Math.sin(rot) * ex + Math.cos(rot) * ey); ctx.lineTo(dd * (C.w / 2 - 70), -top - 40); ctx.stroke(); ctx.restore(); }
    });
    ctx.translate(0, C.h / 2);
    xt9t_plate(ctx, C, CC, cardLit);
    if (cardLit > 0) { ctx.save(); ctx.globalAlpha *= cardLit;
      xt9t_cardText(ctx, t, CC, { nameF: 46, type0: T.type0, type1: T.type1, my: 8, mw: C.w - 190, mh: C.h - 118, max: 46, min: 21, done: k >= 1 && Math.abs(rot) < 0.03 && t > T.amount + 0.3 });
      ctx.restore(); }
    ctx.restore();
  }
  // title and amount
  if (t >= T.title) ringBurst(ctx, L.title[0], L.title[1], t - T.title, { r1: 900, col: 'rgba(255,236,190,0.9)' });
  heroTitle(ctx, t, L.title[0], L.title[1] + Math.sin(t * 2) * 3, lin(t, T.title, T.title + 0.18), { maxW: 900, rot: -0.03, pk: pk + 0.04 * Math.sin(t * 3), depth: 14, s: 0.74 });
  const ak = lin(t, T.amount - 0.04, T.amount + 0.22);
  if (ak > 0) { ringBurst(ctx, L.amt[0], L.amt[1], t - T.amount, { r0: 50, r1: 520, sq: 0.3, w: 22, dur: 0.55, rot: 0, col: 'rgba(255,220,130,0.95)' });
    alertPiece(ctx, 'effect', L.amt[0], L.amt[1], 840, 280, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.4 * ak; ctx.translate(L.amt[0], L.amt[1] + 4); ctx.scale(1, 0.34); ctx.drawImage(tintDot('#ffb04a'), -420, -420, 840, 840); ctx.restore();
    });
    xt9t_amount(ctx, L.amt[0], L.amt[1], "104px 'Dela Gothic One', 'Noto Sans TC'", 720, ak, t > T.amount + 0.3, -0.03);
    xt9t_sparks(ctx, L.amt[0], L.amt[1], t - T.amount, 22, 2231, 180, 360, 14, 1.1, 0.5); }
  ctx.restore();
  ctx.restore();
  if (d >= 0 && d < 0.22) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - d / 0.22) * 0.38, '#fffaf0'));
  if (t >= T.charge && t < B) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, ei(lin(t, T.charge, B)) * 0.12, '#ffe6b0'));
}
function xt9t_d3(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xt9t_d3Scene }); }

// ---------- registration, titles (six languages; DON_L10N[l].donTitle is the same object as L10N[l].donTitle) ----------
const XT9T_TITLES = {
  'zh-TW': ['亮晶晶!', '燈串亮起!', '滿樹星光!!'], 'zh-CN': ['亮晶晶!', '亮起来!', '星星亮了!!'], ja: ['ピカッ!', '光をありがとう!', 'ツリーが光った!!'],
  es: ['¡DESTELLOS!', '¡LUCES ENCENDIDAS!', '¡BRILLA EL ÁRBOL!'],
  ko: ['등불 고마워!', '감사의 등불!', '크리스마스 등불!!'], en: ['TWINKLE!', 'LIGHTS ON!', 'TREE LIGHTS UP!!'],
};
for (const l of Object.keys(XT9T_TITLES)) ['d1', 'd2', 'd3'].forEach((id, i) => { DON_L10N[l].donTitle[id][9] = XT9T_TITLES[l][i]; });
DON_PAL.d1[9] = 'gold'; DON_PAL.d2[9] = 'red'; DON_PAL.d3[9] = 'red';
VARS.d1[9] = { name: '\u8056\u8a95\u540a\u724c', fn: xt9t_d1, dur: XT9T_T.d1.dur };   // tag on a branch
VARS.d2[9] = { name: '\u8056\u8a95\u71c8\u4e32', fn: xt9t_d2, dur: XT9T_T.d2.dur };   // string of lights
VARS.d3[9] = { name: '\u8056\u8a95\u5c0f\u6a39', fn: xt9t_d3, dur: XT9T_T.d3.dur };   // small tree
