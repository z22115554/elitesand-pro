
// ======================= d4 theme 9: tree lighting (rewritten 2026-12-10) =======================
// A dark, snowy night in a small plaza. The big illustrated tree is only a cold silhouette until a little guide light
// rises out of the snow and lights the garlands ring by ring from the bottom (bells at 1.22 / 2.26 / 3.30 / 4.34 / 5.38 s).
// The gift tag with the donor's name and message drops onto a branch on the third bell. 5.75 s whoosh: the light drains
// into the top; 6.25 s the star ignites: white flash, rays, and the whole plaza turns warm. Title, character in a Santa
// hat, and the amount on the 7.40 s bell; then lights chase, snow falls and bokeh drifts while viewers read.
// Comments here stay ASCII: every non-ASCII character in src/ is checked against the stage font subset.
// Self-contained on purpose: nothing from the other Christmas files is used, every top-level name starts with xt9_.
const XT9_T = { cues: [1.22, 2.26, 3.3, 4.34, 5.38], charge: 5.75, boom: 6.25, card: 2.92, girl: 6.3, title: 6.4, amount: 7.4, mascot: 7.75, dur: 13 };
const XT9_TX = 960, XT9_TY = 188;                 // stage position of tree-image point (300, 0); drawn 1:1 (600x900)
const XT9_STAR = [960, 150];
const XT9_RINGY = [772, 638, 504, 370, 236];      // garland heights in tree-image px, bottom -> top
const XT9_COLS = ['#ffd36e', '#ff7486', '#fff0cc', '#9cf0c8', '#ffab5e'];
const XT9_ORN = [['bauble', 168, 712, 84, -0.06], ['gingerbread', 418, 700, 86, 0.05], ['stocking', 236, 584, 80, 0.04], ['gift', 378, 566, 72, -0.05],
  ['snowflake', 262, 444, 74, 0.03], ['bauble', 352, 448, 64, 0.06], ['star', 302, 300, 62, -0.04], ['gingerbread', 104, 808, 70, -0.08], ['bauble', 494, 810, 72, 0.07]];
const XT9_CARD = { x: 400, y: 704, w: 680, h: 424 }, XT9_TITLE = [452, 160], XT9_AMT = [452, 364], XT9_GIRL = { x: 1622, h: 930 };
const xt9_img = {};
let xt9_imgN = 0, xt9_defGirl = '';
for (const k of ['tree', 'topstar', 'bauble', 'gingerbread', 'snowflake', 'stocking', 'star', 'gift', 'celebration']) load(`assets/xmas9_${k}.webp`).then((im) => { if (im) { xt9_img[k] = im; xt9_imgN++; } });
load('assets/girl.webp').then((im) => { if (im) { const tr = trimmed(im); xt9_defGirl = tr.width + 'x' + tr.height; } });   // fingerprint of the built-in character (hat fits it)

const xt9_x = (ix) => XT9_TX + ix - 300, xt9_y = (iy) => XT9_TY + iy;
const xt9_hw = (iy) => clamp((iy - 12) / 815) * 292;   // half width of the tree silhouette at image row iy
function xt9_pal(pal, fn) { const p0 = CFG.pal; CFG.pal = pal; try { fn(); } finally { CFG.pal = p0; } }

// ---------- garlands: bulb positions (stage coords) ----------
let xt9_ringsC = null;
function xt9_rings() {
  if (xt9_ringsC) return xt9_ringsC;
  xt9_ringsC = XT9_RINGY.map((yc, i) => {
    const hw = xt9_hw(yc) * 0.9, sag = hw * 0.17, tilt = hw * 0.1 * (i % 2 ? -1 : 1), n = Math.max(6, Math.round(hw * 1.84 / 22)), pts = [];
    const at = (u) => [xt9_x(300 + u * hw), xt9_y(yc + sag * (1 - u * u) + tilt * u)];
    for (let j = 0; j < n; j++) pts.push(at(-0.94 + 1.88 * j / (n - 1)));
    const curve = []; for (let j = 0; j <= 24; j++) curve.push(at(-1 + 2 * j / 24));
    return { pts, curve, cy: xt9_y(yc + sag * 0.55), top: xt9_y(yc - sag * 0.3), hw, dir: i % 2 ? -1 : 1 };
  });
  return xt9_ringsC;
}
// bulb j of ring i switches on at this time (each ring runs left->right or right->left, zig-zagging up the tree)
function xt9_onAt(i, j, n) { return XT9_T.cues[i] + (xt9_rings()[i].dir > 0 ? j : n - 1 - j) * 0.3 / (n - 1); }

// ---------- cached layers ----------
let xt9_bgC = null, xt9_treeC = null, xt9_raysC = null, xt9_cardC = null;
function xt9_pine(x, px, py, h, body, snow) {   // stylised fir silhouette with snow on each tier
  for (let k = 0; k < 4; k++) {
    const ty = py - h * (0.12 + k * 0.22), tw = h * (0.36 - k * 0.07), th = h * 0.36;
    x.fillStyle = body; x.beginPath(); x.moveTo(px, ty - th); x.quadraticCurveTo(px - tw * 0.35, ty - th * 0.35, px - tw, ty); x.quadraticCurveTo(px, ty + th * 0.12, px + tw, ty); x.quadraticCurveTo(px + tw * 0.35, ty - th * 0.35, px, ty - th); x.fill();
    x.strokeStyle = snow; x.lineWidth = Math.max(2, h * 0.025); x.beginPath(); x.moveTo(px - tw * 0.82, ty - th * 0.06); x.quadraticCurveTo(px, ty + th * 0.08, px + tw * 0.82, ty - th * 0.06); x.stroke();
  }
  x.fillStyle = body; x.fillRect(px - h * 0.03, py - h * 0.14, h * 0.06, h * 0.16);
}
function xt9_paintBg(x, lit) {
  const sky = x.createLinearGradient(0, 0, 0, 900);
  (lit ? [[0, '#0b0c2c'], [0.45, '#22194c'], [0.78, '#58325f'], [1, '#a65c58']] : [[0, '#02051a'], [0.5, '#0a1132'], [0.85, '#151f4f'], [1, '#1d295b']]).forEach(([o, c]) => sky.addColorStop(o, c));
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  if (lit) { const hz = x.createRadialGradient(960, 860, 40, 960, 860, 980); hz.addColorStop(0, 'rgba(255,190,120,0.6)'); hz.addColorStop(0.45, 'rgba(255,140,100,0.2)'); hz.addColorStop(1, 'rgba(255,120,100,0)'); x.fillStyle = hz; x.fillRect(0, 0, W, H); }
  for (let i = 0; i < 170; i++) { const r = 0.6 + R(i, 903) * 1.7; x.globalAlpha = (lit ? 0.35 : 0.9) * (0.25 + 0.75 * R(i, 904)); x.fillStyle = i % 7 ? '#ffffff' : '#ffe9b0'; x.beginPath(); x.arc(R(i, 901) * W, R(i, 902) * 660, r, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  // moon (top-left; the title covers it once the tree is lit)
  x.globalAlpha = lit ? 0.25 : 0.5; x.drawImage(tintDot('#b9c8ff'), 250 - 300, 150 - 300, 600, 600); x.globalAlpha = 1;
  const mg = x.createRadialGradient(236, 136, 6, 250, 150, 50); mg.addColorStop(0, '#fffdf2'); mg.addColorStop(0.8, '#f1e5c4'); mg.addColorStop(1, '#d9c9a4');
  x.globalAlpha = lit ? 0.55 : 1; x.fillStyle = mg; x.beginPath(); x.arc(250, 150, 48, 0, 7); x.fill(); x.globalAlpha = 1;
  // far hills
  x.fillStyle = lit ? '#3b2448' : '#0c1336'; x.beginPath(); x.moveTo(0, 900);
  for (let px = 0; px <= W; px += 30) x.lineTo(px, 772 - 46 * Math.sin(px / 310 + 0.6) - 22 * Math.sin(px / 117)); x.lineTo(W, 900); x.fill();
  x.strokeStyle = lit ? 'rgba(255,214,190,0.35)' : 'rgba(110,130,200,0.35)'; x.lineWidth = 3; x.beginPath();
  for (let px = 0; px <= W; px += 30) x.lineTo(px, 772 - 46 * Math.sin(px / 310 + 0.6) - 22 * Math.sin(px / 117)); x.stroke();
  // far pines
  for (let i = 0; i < 24; i++) { const px = 30 + i * 82 + (R(i, 911) - 0.5) * 40, h = 120 + R(i, 912) * 120; xt9_pine(x, px, 850 + R(i, 913) * 14, h, lit ? '#2c1c3a' : '#080d2a', lit ? 'rgba(255,222,200,0.55)' : 'rgba(120,140,205,0.45)'); }
  // cottages with snowy roofs; windows only glow in the lit version
  const houses = [[90, 150, 120], [250, 130, 100], [430, 170, 130], [1440, 160, 118], [1630, 140, 104], [1810, 170, 132]];
  houses.forEach(([hx, hw, hh], i) => {
    const by = 878 + (i % 2) * 10;
    x.fillStyle = lit ? '#4b2f42' : '#121a3e'; x.fillRect(hx - hw / 2, by - hh, hw, hh);
    x.fillStyle = lit ? '#3a2233' : '#0b1130'; x.beginPath(); x.moveTo(hx - hw / 2 - 16, by - hh + 4); x.lineTo(hx, by - hh - hw * 0.42); x.lineTo(hx + hw / 2 + 16, by - hh + 4); x.fill();
    x.fillStyle = lit ? '#ffe7d4' : '#5b6ca6'; x.beginPath(); x.moveTo(hx - hw / 2 - 18, by - hh + 6); x.lineTo(hx, by - hh - hw * 0.42 - 6); x.lineTo(hx + hw / 2 + 18, by - hh + 6); x.lineTo(hx + hw / 2 + 10, by - hh + 16); x.quadraticCurveTo(hx, by - hh - hw * 0.3, hx - hw / 2 - 10, by - hh + 16); x.fill();
    for (let k = 0; k < 2; k++) {
      const wx = hx + (k ? hw * 0.2 : -hw * 0.2) - 13, wy = by - hh * 0.62;
      if (lit) { x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(tintDot('#ffa048'), wx - 40, wy - 34, 110, 100); x.restore(); }
      const wg = x.createLinearGradient(0, wy, 0, wy + 30); wg.addColorStop(0, lit ? '#fff0b8' : '#1e2752'); wg.addColorStop(1, lit ? '#ffb455' : '#18204a');
      x.fillStyle = wg; x.fillRect(wx, wy, 26, 30); x.fillStyle = lit ? '#7a4630' : '#0b1130'; x.fillRect(wx + 12, wy, 2, 30); x.fillRect(wx, wy + 14, 26, 2);
    }
  });
  // snow field
  const gr = x.createLinearGradient(0, 850, 0, H);
  (lit ? [[0, '#5a3856'], [0.45, '#8e6078'], [1, '#c08a80']] : [[0, '#1a2352'], [0.5, '#25306a'], [1, '#34427e']]).forEach(([o, c]) => gr.addColorStop(o, c));
  x.fillStyle = gr; x.beginPath(); x.moveTo(0, H);
  for (let px = 0; px <= W; px += 24) x.lineTo(px, 872 + 10 * Math.sin(px / 140) + 8 * Math.sin(px / 53 + 1)); x.lineTo(W, H); x.fill();
  for (let i = 0; i < 9; i++) {   // soft drifts
    const dx = R(i, 921) * W, dy = 930 + R(i, 922) * 130, rw = 180 + R(i, 923) * 260, dg = x.createRadialGradient(dx, dy - 20, 10, dx, dy, rw);
    dg.addColorStop(0, lit ? 'rgba(255,236,214,0.35)' : 'rgba(150,170,235,0.18)'); dg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = dg; x.save(); x.translate(dx, dy); x.scale(1, 0.25); x.translate(-dx, -dy); x.fillRect(dx - rw, dy - rw, rw * 2, rw * 2); x.restore();
  }
  if (lit) {
    x.save(); x.globalCompositeOperation = 'lighter';
    x.globalAlpha = 0.55; x.translate(960, 1010); x.scale(1, 0.24); x.drawImage(tintDot('#ffcf8a'), -1000, -1000, 2000, 2000); x.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 44; i++) { const bx = R(i, 931) * W, by = 640 + R(i, 932) * 260, br = 18 + R(i, 933) * 46; x.globalAlpha = 0.12 + R(i, 934) * 0.2; x.drawImage(tintDot(['#ffc46a', '#ff8a7a', '#ffe7b0'][i % 3]), bx - br, by - br, br * 2, br * 2); }
    x.globalAlpha = 1; x.restore();
    for (let i = 0; i < 60; i++) star4(x, R(i, 941) * W, 900 + R(i, 942) * 170, 2 + R(i, 943) * 5, '#fff6e0', 0.5);
  }
  const vg = x.createRadialGradient(960, 560, 380, 960, 560, 1250); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, lit ? 'rgba(30,8,30,0.45)' : 'rgba(0,2,14,0.7)');
  x.fillStyle = vg; x.fillRect(0, 0, W, H);
}
function xt9_bg() {
  if (xt9_bgC) return xt9_bgC;
  const dark = mk(), lit = mk(); xt9_paintBg(dark.getContext('2d'), false); xt9_paintBg(lit.getContext('2d'), true);
  return (xt9_bgC = { dark, lit });
}
function xt9_tree() {   // decorated tree in two light states (+ a scratch canvas for the ring-by-ring reveal)
  if (!xt9_img.tree) return null;
  if (xt9_treeC && xt9_treeC.n === xt9_imgN) return xt9_treeC;
  const pad = 40, w = 600 + pad * 2, h = 900 + pad * 2, deco = mk(w, h), d = deco.getContext('2d');
  d.translate(pad, pad); d.drawImage(xt9_img.tree, 0, 0);
  // garland wires
  d.lineCap = 'round';
  xt9_rings().forEach((rg) => {
    d.beginPath(); rg.curve.forEach(([sx, sy], j) => { const lx = sx - XT9_TX + 300, ly = sy - XT9_TY; if (j) d.lineTo(lx, ly); else d.moveTo(lx, ly); });
    d.strokeStyle = 'rgba(40,40,30,0.55)'; d.lineWidth = 3.2; d.stroke(); d.strokeStyle = 'rgba(120,110,70,0.6)'; d.lineWidth = 1.4; d.stroke();
  });
  for (const [k, ix, iy, oh, rot] of XT9_ORN) { const im = xt9_img[k]; if (im) { d.save(); d.shadowColor = 'rgba(20,30,20,0.35)'; d.shadowBlur = 8; d.shadowOffsetY = 5; drawImg(d, im, ix, iy, oh, rot); d.restore(); } }
  // unlit glass bulbs (they get their colour per frame)
  xt9_rings().forEach((rg) => rg.pts.forEach(([sx, sy]) => { const lx = sx - XT9_TX + 300, ly = sy - XT9_TY; d.fillStyle = 'rgba(70,70,60,0.8)'; d.fillRect(lx - 2.5, ly - 8, 5, 5); d.fillStyle = 'rgba(210,220,200,0.75)'; d.beginPath(); d.ellipse(lx, ly, 4.6, 6, 0, 0, 7); d.fill(); }));
  // night version: deep blue body, cool rim light on the upper-left edges (moon side)
  const dark = mk(w, h), x = dark.getContext('2d');
  x.drawImage(deco, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(9,14,42,0.84)'; x.fillRect(0, 0, w, h);
  const rim = silhouette(deco, '#9fb6ff'), rx = rim.getContext('2d'); rx.globalCompositeOperation = 'destination-out'; rx.drawImage(deco, 5, 4);
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.7; x.drawImage(rim, 0, 0); x.globalAlpha = 1;
  // lit version: original colours warmed by the bulbs, darker towards the outer edge so the tree keeps its volume
  const lit = mk(w, h), y = lit.getContext('2d');
  y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#9cc489'; y.fillRect(0, 0, w, h);
  y.globalCompositeOperation = 'destination-in'; y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'source-atop';
  const sh = y.createLinearGradient(pad, 0, pad + 600, 0); sh.addColorStop(0, 'rgba(40,20,50,0.38)'); sh.addColorStop(0.35, 'rgba(40,20,50,0)'); sh.addColorStop(0.7, 'rgba(40,20,50,0)'); sh.addColorStop(1, 'rgba(40,20,50,0.42)');
  y.fillStyle = sh; y.fillRect(0, 0, w, h);
  const wm = y.createRadialGradient(pad + 300, pad + 640, 40, pad + 300, pad + 520, 640); wm.addColorStop(0, 'rgba(255,196,110,0.22)'); wm.addColorStop(1, 'rgba(255,160,110,0.04)');
  y.globalCompositeOperation = 'source-atop'; y.fillStyle = wm; y.fillRect(0, 0, w, h);
  const rim2 = silhouette(deco, '#ffe3a8'), r2 = rim2.getContext('2d'); r2.globalCompositeOperation = 'destination-out'; r2.drawImage(deco, -4, 3);
  y.globalCompositeOperation = 'source-over'; y.globalAlpha = 0.85; y.drawImage(rim2, 0, 0); y.globalAlpha = 1;
  const star = xt9_img.topstar, sc = star ? mk(star.width, star.height - 30) : null;
  let starDark = null;
  if (star) { sc.getContext('2d').drawImage(star, 0, -30); starDark = mk(sc.width, sc.height); const s2 = starDark.getContext('2d'); s2.drawImage(sc, 0, 0); s2.globalCompositeOperation = 'source-atop'; s2.fillStyle = 'rgba(10,14,40,0.8)'; s2.fillRect(0, 0, sc.width, sc.height); }
  return (xt9_treeC = { n: xt9_imgN, dark, lit, scratch: mk(w, h), ox: XT9_TX - 300 - pad, oy: XT9_TY - pad, w, h, star: sc, starDark });
}
function xt9_rays() {
  if (xt9_raysC) return xt9_raysC;
  const c = mk(1024, 1024), x = c.getContext('2d'), fade = x.createRadialGradient(512, 512, 0, 512, 512, 512);
  fade.addColorStop(0, 'rgba(255,246,214,1)'); fade.addColorStop(0.35, 'rgba(255,220,150,0.55)'); fade.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = fade; x.beginPath();
  for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2 + R(i, 951) * 0.12, sp = 0.01 + R(i, 952) * (i % 2 ? 0.02 : 0.045); x.moveTo(512, 512); x.lineTo(512 + 512 * Math.cos(a - sp), 512 + 512 * Math.sin(a - sp)); x.lineTo(512 + 512 * Math.cos(a + sp), 512 + 512 * Math.sin(a + sp)); x.closePath(); }
  x.fill();
  return (xt9_raysC = c);
}
function xt9_holly(x, hx, hy, s, flip) {   // two leaves and three berries
  for (const [a, l] of [[-0.5, 1], [0.55, 0.9]]) {
    x.save(); x.translate(hx, hy); x.scale(flip ? -s : s, s); x.rotate(a); x.scale(l, l);
    const lg = x.createLinearGradient(0, -14, 0, 14); lg.addColorStop(0, '#5fae6e'); lg.addColorStop(1, '#22603e'); x.fillStyle = lg;
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(14, -16, 34, -14, 52, -4); x.lineTo(46, 2); x.bezierCurveTo(34, 12, 14, 12, 0, 0); x.fill();
    x.strokeStyle = 'rgba(220,255,210,0.55)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(4, 0); x.quadraticCurveTo(26, -3, 46, -2); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [8, -4], [0, 6]]) { const bg = x.createRadialGradient(hx + bx * s - 2, hy + by * s - 3, 1, hx + bx * s, hy + by * s, 8 * s); bg.addColorStop(0, '#ff9aa0'); bg.addColorStop(0.5, '#d8283e'); bg.addColorStop(1, '#7a0e22'); x.fillStyle = bg; x.beginPath(); x.arc(hx + bx * s, hy + by * s, 7 * s, 0, 7); x.fill(); }
}
function xt9_card() {   // the tag's paper, frame, holly and ribbon (text goes on per frame)
  if (xt9_cardC) return xt9_cardC;
  const { w, h } = XT9_CARD, pad = 60, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d');
  x.translate(pad + w / 2, pad + h / 2);
  x.save(); x.shadowColor = 'rgba(16,4,18,0.6)'; x.shadowBlur = 30; x.shadowOffsetY = 16; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 26); x.fillStyle = '#efd9b4'; x.fill(); x.restore();
  const pg = x.createLinearGradient(0, -h / 2, 0, h / 2); pg.addColorStop(0, '#fffaf0'); pg.addColorStop(0.6, '#fbefd8'); pg.addColorStop(1, '#f1dcb8');
  x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 26); x.fillStyle = pg; x.fill();
  x.save(); x.clip(); for (let i = 0; i < 900; i++) { x.fillStyle = i % 2 ? 'rgba(150,110,60,0.06)' : 'rgba(255,255,255,0.25)'; x.fillRect(-w / 2 + R(i, 961) * w, -h / 2 + R(i, 962) * h, 1.5, 1.5); } x.restore();
  x.strokeStyle = '#d6a75a'; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, 18); x.stroke();
  x.strokeStyle = 'rgba(214,167,90,0.55)'; x.lineWidth = 1.5; x.setLineDash([6, 6]); x.beginPath(); x.roundRect(-w / 2 + 24, -h / 2 + 24, w - 48, h - 48, 12); x.stroke(); x.setLineDash([]);
  xt9_holly(x, -w / 2 + 44, h / 2 - 40, 0.9, false); xt9_holly(x, w / 2 - 44, h / 2 - 40, 0.9, true);
  // eyelet at the top-right where the cord is tied
  x.fillStyle = '#c79744'; x.beginPath(); x.arc(w / 2 - 46, -h / 2 + 64, 13, 0, 7); x.fill(); x.fillStyle = '#5a3a24'; x.beginPath(); x.arc(w / 2 - 46, -h / 2 + 64, 6, 0, 7); x.fill();
  // ribbon across the top (tails fold behind the card edges)
  const ry = -h / 2 + 4, rw = w - 150;
  for (const d of [-1, 1]) { x.fillStyle = '#7e1a2e'; x.beginPath(); x.moveTo(d * (rw / 2 - 30), ry - 30); x.lineTo(d * (rw / 2 + 58), ry - 26); x.lineTo(d * (rw / 2 + 36), ry + 4); x.lineTo(d * (rw / 2 + 58), ry + 36); x.lineTo(d * (rw / 2 - 30), ry + 32); x.fill(); }
  const rg = x.createLinearGradient(0, ry - 38, 0, ry + 38); rg.addColorStop(0, '#f2566a'); rg.addColorStop(0.5, '#cc2a44'); rg.addColorStop(1, '#9a1830');
  x.save(); x.shadowColor = 'rgba(60,0,20,0.45)'; x.shadowBlur = 10; x.shadowOffsetY = 5; x.beginPath(); x.roundRect(-rw / 2, ry - 38, rw, 76, 12); x.fillStyle = rg; x.fill(); x.restore();
  x.strokeStyle = '#ffd98e'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(-rw / 2 + 10, ry - 29); x.lineTo(rw / 2 - 10, ry - 29); x.moveTo(-rw / 2 + 10, ry + 29); x.lineTo(rw / 2 - 10, ry + 29); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(-rw / 2 + 6, ry - 34, rw - 12, 16);
  return (xt9_cardC = { c, pad });
}

// ---------- character in a Santa hat (portrait with outline is cached) ----------
let xt9_gc = null;
function xt9_hatOk() { return (GIRL && GIRL.width + 'x' + GIRL.height === xt9_defGirl) || FACE.x !== 0.49 || FACE.y !== 0.15 || FACE.s !== 0.12; }
function xt9_hat(x, fx, fy, fw) {   // fw = face width; brim sits on the top of the head, tip flops to the right
  x.save(); x.translate(fx + fw * 0.04, fy - fw * 0.74); x.rotate(-0.16); x.scale(fw / 108, fw / 108);
  x.fillStyle = 'rgba(40,10,20,0.25)'; x.beginPath(); x.ellipse(0, 22, 78, 16, 0, 0, 7); x.fill();
  const cg = x.createLinearGradient(-60, -120, 70, 20); cg.addColorStop(0, '#ff7680'); cg.addColorStop(0.45, '#d62c44'); cg.addColorStop(1, '#7c1028');
  x.fillStyle = cg; x.beginPath(); x.moveTo(-70, 6); x.bezierCurveTo(-66, -70, -24, -118, 30, -116); x.bezierCurveTo(78, -112, 108, -82, 124, -34);
  x.bezierCurveTo(100, -62, 74, -70, 54, -60); x.bezierCurveTo(60, -36, 66, -14, 70, 6); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(255,214,160,0.7)'; x.lineWidth = 4; x.beginPath(); x.moveTo(-62, -20); x.bezierCurveTo(-56, -72, -20, -108, 26, -110); x.stroke();
  x.strokeStyle = 'rgba(60,0,20,0.5)'; x.lineWidth = 3; x.beginPath(); x.moveTo(-70, 6); x.bezierCurveTo(-66, -70, -24, -118, 30, -116); x.bezierCurveTo(78, -112, 108, -82, 124, -34); x.stroke();
  // fur brim: soft bumps
  const bg = x.createLinearGradient(0, -12, 0, 30); bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.6, '#f4ece4'); bg.addColorStop(1, '#cdbcb4');
  x.fillStyle = bg; x.beginPath(); x.roundRect(-84, -10, 168, 38, 19); x.fill();
  for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(-76 + i * 19, -8 + (i % 2) * 3, 9, 0, 7); x.arc(-76 + i * 19, 26 - (i % 2) * 3, 9, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(120,90,90,0.35)'; x.lineWidth = 2; x.beginPath(); x.roundRect(-84, -10, 168, 38, 19); x.stroke();
  const pg = x.createRadialGradient(120, -42, 3, 126, -34, 24); pg.addColorStop(0, '#ffffff'); pg.addColorStop(0.7, '#f1e8e0'); pg.addColorStop(1, '#c8b6ae');
  x.fillStyle = pg; x.beginPath(); x.arc(126, -34, 22, 0, 7); x.fill();
  x.restore();
}
function xt9_girl() {
  if (!GIRL) return null; const key = [FACE.x, FACE.y, FACE.s, xt9_defGirl].join(',');
  if (xt9_gc && xt9_gc.src === GIRL && xt9_gc.key === key) return xt9_gc;
  const h = XT9_GIRL.h, w = GIRL.width * h / GIRL.height, top = 170, pad = 30, c = mk(Math.ceil(w + pad * 2 + 160), Math.ceil(h + pad + top)), x = c.getContext('2d'), cx = c.width / 2, cy = top + h / 2;
  outlineV2(x, GIRL_SIL, cx, cy, h, 0, '#ffb21a', 8); outlineV2(x, GIRL_SIL, cx, cy, h, 0, '#fff', 4, 10);
  drawImg(x, GIRL, cx, cy, h, 0);
  if (xt9_hatOk()) { const [fx, fy] = facePos(cx, cy, h), fw = FACE.s * h; x.save(); x.shadowColor = '#fff'; x.shadowBlur = 0; xt9_hat(x, fx, fy, fw); x.restore(); }
  return (xt9_gc = { src: GIRL, key, c, cx, cy, h });
}
let xt9_mc = null;
function xt9_mascot(ctx, t, k, x, y, h) {   // same motion as mascotV2, but the outlined sprite is drawn once
  if (!MASCOT || k <= 0) return;
  if (!xt9_mc || xt9_mc.src !== MASCOT) { const w = MASCOT.width * h / MASCOT.height, c = mk(Math.ceil(w + 40), Math.ceil(h + 40)), m = c.getContext('2d');
    outlineV2(m, MASCOT, c.width / 2, c.height / 2, h, 0, '#ffb21a', 9); outlineV2(m, MASCOT, c.width / 2, c.height / 2, h, 0, '#fff', 4, 10); drawImg(m, MASCOT, c.width / 2, c.height / 2, h, 0); xt9_mc = { src: MASCOT, c, h }; }
  const s = popK(k, 2.6), bob = Math.abs(Math.sin(t * 9)) * -22, mr = -0.1 + Math.sin(t * 9) * 0.07, c = xt9_mc.c;
  alertPiece(ctx, 'pet', x, y + bob, c.width * s * h / xt9_mc.h, c.height * s * h / xt9_mc.h, () => drawImg(ctx, c, x, y + bob, c.height * s * h / xt9_mc.h, mr, ctx.globalAlpha));
}
function xt9_drawGirl(ctx, t, gx, gy, gh, rot) {
  const G = xt9_girl(); if (!G) return; const s = gh / G.h;
  alertPiece(ctx, 'figure', gx, gy, gh * GIRL.width / GIRL.height, gh, () => {
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(rot); ctx.scale(s, s); ctx.drawImage(G.c, -G.cx, -G.cy); ctx.restore();
    if (DBG.on) { const [fx, fy] = facePos(gx, gy, gh), r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
  });
}

// ---------- per-frame pieces ----------
function xt9_level(t) {   // stage y above which the tree is still dark
  const T = XT9_T, rg = xt9_rings(); let L = XT9_TY + 920;
  T.cues.forEach((q, i) => { L = mixv(L, rg[i].top - 40, eo(lin(t, q, q + 0.5))); });
  return mixv(L, XT9_TY - 60, eio(lin(t, T.charge, T.boom)));
}
function xt9_drawTree(ctx, t, litA) {
  const C = xt9_tree(); if (!C) return;
  const lv = xt9_level(t);
  if (litA < 1 || lv > C.oy - 40) ctx.drawImage(C.dark, C.ox, C.oy);
  if (litA > 0 && lv < C.oy + C.h) {
    ctx.save(); ctx.globalAlpha *= litA;
    if (lv <= C.oy - 40) ctx.drawImage(C.lit, C.ox, C.oy);
    else {
      const x = C.scratch.getContext('2d'), ly = lv - C.oy;
      x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, C.w, C.h); x.drawImage(C.lit, 0, 0);
      const gr = x.createLinearGradient(0, ly - 120, 0, ly + 20); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
      x.globalCompositeOperation = 'destination-in'; x.fillStyle = gr; x.fillRect(0, 0, C.w, C.h);
      ctx.drawImage(C.scratch, C.ox, C.oy);
    }
    ctx.restore();
  }
}
function xt9_bulbs(ctx, t) {
  const T = XT9_T, B = T.boom, drain = t >= T.charge && t < B ? 1 - 0.55 * eo(lin(t, T.charge, B - 0.05)) : 1, post = t >= B ? Math.exp(-(t - B) * 3) : 0;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  xt9_rings().forEach((rg, i) => {
    const n = rg.pts.length;
    rg.pts.forEach(([x, y], j) => {
      const d = t - xt9_onAt(i, j, n); if (d < 0) return;
      const ord = rg.dir > 0 ? j : n - 1 - j, col = XT9_COLS[(j + i * 2) % XT9_COLS.length], pop = Math.exp(-d * 5);
      const chase = t >= B ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.2 - ord * 0.75 + i * 1.3), 2) : 0.78 + 0.22 * Math.sin(t * 3.1 + j * 1.7 + i * 2.3);
      const a = clamp(d / 0.05) * Math.min(1.6, chase * drain + pop * 0.9 + post * 0.6), r = 30 + pop * 36 + post * 16;
      ctx.globalAlpha = clamp(a * 0.6); ctx.drawImage(tintDot(col), x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = clamp(a); ctx.drawImage(tintDot(col), x - 9, y - 9, 18, 18); ctx.drawImage(glowDot(), x - 6, y - 6, 12, 12);
    });
  });
  ctx.restore();
}
function xt9_ringGlow(ctx, t) {
  const T = XT9_T, drain = t >= T.charge && t < T.boom ? 1 - 0.5 * eo(lin(t, T.charge, T.boom - 0.05)) : 1;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  xt9_rings().forEach((rg, i) => { const f = eo(lin(t, T.cues[i], T.cues[i] + 0.4)); if (f <= 0) return;
    ctx.globalAlpha = 0.3 * f * drain * (t >= T.boom ? 0.85 + 0.15 * Math.sin(t * 2.6 + i) : 1); ctx.drawImage(tintDot('#ffc070'), XT9_TX - rg.hw * 1.35, rg.cy - rg.hw * 0.42 - 10, rg.hw * 2.7, rg.hw * 0.84 + 20); });
  ctx.restore();
}
function xt9_ringFx(ctx, t) {   // halo that spreads out from each ring when it lights
  xt9_rings().forEach((rg, i) => {
    const d = t - XT9_T.cues[i]; if (d < -0.05 || d > 1.1) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const a = Math.exp(-Math.max(0, d) * 3.2) * clamp((d + 0.05) / 0.08);
    ctx.globalAlpha = 0.55 * a; ctx.translate(XT9_TX, rg.cy); ctx.scale(1, 0.32); ctx.drawImage(tintDot('#ffd28a'), -rg.hw * 2.4, -rg.hw * 2.4, rg.hw * 4.8, rg.hw * 4.8);
    ctx.restore();
    ringBurst(ctx, XT9_TX, rg.cy, d, { r0: rg.hw * 0.6, r1: rg.hw * 2.2 + 260, sq: 0.24, dur: 0.8, w: 16, rot: 0, col: 'rgba(255,206,120,0.75)' });
    ringBurst(ctx, XT9_TX, rg.cy, d - 0.1, { r0: rg.hw * 0.4, r1: rg.hw * 1.6 + 160, sq: 0.24, dur: 0.6, w: 7, rot: 0, col: 'rgba(255,246,214,0.7)' });
    if (d > 0 && d < 0.9) for (let k = 0; k < 16; k++) {   // sparks thrown off the garland
      const p = rg.pts[k % rg.pts.length], q = d / 0.9, ang = R(k + i * 31, 971) * Math.PI * 2, v = 60 + R(k + i * 31, 972) * 140;
      star4(ctx, p[0] + Math.cos(ang) * v * eo(q), p[1] + Math.sin(ang) * v * eo(q) * 0.7 - 30 * q, (6 + R(k, 973) * 10) * (1 - q), k % 3 ? '#fff4c8' : '#ffd36e', 1 - q);
    }
  });
}
function xt9_orbPos(t) {   // the guide light: rises from the snow, runs along each garland, hops to the next one, then shoots to the top
  const T = XT9_T, rg = xt9_rings(), q0 = T.cues[0], st = (i) => rg[i].pts[rg[i].dir > 0 ? 0 : rg[i].pts.length - 1], en = (i) => rg[i].pts[rg[i].dir > 0 ? rg[i].pts.length - 1 : 0];
  const bez = (a, c, b, k) => [mixv(mixv(a[0], c[0], k), mixv(c[0], b[0], k), k), mixv(mixv(a[1], c[1], k), mixv(c[1], b[1], k), k)];
  if (t < 0.3) return null;
  if (t < q0) { const s = st(0); return bez([1420, 1140], [1240, 640], s, eio(lin(t, 0.3, q0))); }
  for (let i = 0; i < 5; i++) {
    const a = T.cues[i], e = a + 0.3, nx = i < 4 ? T.cues[i + 1] : T.charge;
    if (t < e) { const P_ = rg[i].pts, n = P_.length, f = lin(t, a, e) * (n - 1), j = Math.min(n - 2, Math.floor(f)), ii = rg[i].dir > 0 ? j : n - 1 - j, jj = rg[i].dir > 0 ? j + 1 : n - 2 - j;
      return [mixv(P_[ii][0], P_[jj][0], f - j), mixv(P_[ii][1], P_[jj][1], f - j)]; }
    if (t < nx) { const A = en(i), Bp = i < 4 ? st(i + 1) : [XT9_STAR[0], XT9_STAR[1] + 60], side = rg[i].dir; return bez(A, [A[0] + side * 110, mixv(A[1], Bp[1], 0.5)], Bp, eio(lin(t, e, nx))); }
  }
  if (t < T.boom) { const A = [XT9_STAR[0], XT9_STAR[1] + 60]; return [A[0], mixv(A[1], XT9_STAR[1], eo(lin(t, T.charge, T.boom - 0.05)))]; }
  return null;
}
function xt9_orb(ctx, t) {
  if (t < 0.3 || t >= XT9_T.boom) return;
  const p = xt9_orbPos(t); if (!p) return;
  alertPiece(ctx, 'item', p[0], p[1], 120, 120, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 26; k >= 0; k--) { const p = xt9_orbPos(t - k * 0.012); if (!p) continue; const s = (1 - k / 27), r = 5 + 24 * s; ctx.globalAlpha = 0.42 * s; ctx.drawImage(tintDot(k % 2 ? '#ffd36e' : '#fff4d0'), p[0] - r, p[1] - r, r * 2, r * 2); }
    const fl = 1 + 0.15 * Math.sin(t * 40); ctx.globalAlpha = 0.85; ctx.drawImage(tintDot('#ffe2a0'), p[0] - 70 * fl, p[1] - 70 * fl, 140 * fl, 140 * fl); ctx.globalAlpha = 1; ctx.drawImage(glowDot(), p[0] - 18, p[1] - 18, 36, 36); star4(ctx, p[0], p[1], 26 * fl, '#ffffff', 0.9);
    for (let k = 0; k < 10; k++) { const age = (t * 3 + R(k, 981)) % 1, p2 = xt9_orbPos(t - age * 0.35); if (p2) star4(ctx, p2[0] + (R(k, 982) - 0.5) * 40, p2[1] + age * 50, 7 * (1 - age), '#fff1c0', 1 - age); }
    ctx.restore();
  });
}
function xt9_star(ctx, t) {
  const C = xt9_tree(), T = XT9_T, B = T.boom, [sx, sy] = XT9_STAR; if (!C || !C.star) return;
  const ch = eo(lin(t, T.charge, B)), lit = t >= B, pk = lit ? Math.exp(-(t - B) * 4) : 0, sh = 160 * (1 + 0.16 * pk + 0.03 * ch + (lit ? 0.02 * Math.sin(t * 3) : 0));
  alertPiece(ctx, 'star', sx, sy + 6, sh, sh, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const ga = lit ? 0.75 + 0.15 * Math.sin(t * 2.4) + 0.6 * pk : 0.12 + 0.6 * ch;
    ctx.globalAlpha = clamp(ga * 0.7); ctx.drawImage(tintDot('#ffcf78'), sx - 330, sy - 330, 660, 660);
    ctx.globalAlpha = clamp(ga); ctx.drawImage(tintDot('#fff2c8'), sx - 150, sy - 150, 300, 300);
    ctx.restore();
    const w = C.star.width * sh / C.star.height;
    ctx.drawImage(lit ? C.star : C.starDark, sx - w / 2, sy - sh / 2 + 6, w, sh);
    if (!lit && ch > 0) { ctx.save(); ctx.globalAlpha = ch; ctx.drawImage(C.star, sx - w / 2, sy - sh / 2 + 6, w, sh); ctx.restore(); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (lit || ch > 0) { const c = lit ? 0.55 + 0.25 * Math.sin(t * 5) + pk : ch; star4(ctx, sx, sy + 8, 90 * c + 30, '#ffffff', clamp(c)); ctx.save(); ctx.translate(sx, sy + 8); ctx.rotate(Math.PI / 4); star4(ctx, 0, 0, 50 * c + 14, '#fff4c8', clamp(c * 0.8)); ctx.restore(); }
    ctx.restore();
  });
}
function xt9_gather(ctx, t) {   // 5.75 whoosh: light pulled in from all around the plaza to the star
  const T = XT9_T; if (t < T.charge - 0.05 || t >= T.boom) return; const [sx, sy] = XT9_STAR;
  alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      const k = lin(t, T.charge + R(i, 991) * 0.18, T.boom - 0.02); if (k <= 0 || k >= 1) continue;
      const a0 = R(i, 992) * Math.PI * 2 + k * 2.2, r = (420 + R(i, 993) * 700) * (1 - ei(k)), x = sx + Math.cos(a0) * r, y = sy + Math.sin(a0) * r * 0.8;
      ctx.globalAlpha = Math.sin(k * Math.PI); ctx.drawImage(tintDot(i % 3 ? '#ffe0a0' : '#ffffff'), x - 14, y - 14, 28, 28);
      const x2 = sx + Math.cos(a0 - 0.15) * r * 1.12, y2 = sy + Math.sin(a0 - 0.15) * r * 0.9; ctx.strokeStyle = 'rgba(255,226,160,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.restore();
  });
}
function xt9_boomBack(ctx, t) {   // behind the tree: rotating god rays from the star, ribbons thrown out by the ignition
  const B = XT9_T.boom, d = t - B; if (d < 0) return; const [sx, sy] = XT9_STAR, pk = Math.exp(-d * 2.6);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.3 + 0.7 * pk + 0.06 * Math.sin(t * 2)); ctx.translate(sx, sy); ctx.rotate(t * 0.12);
  const rs = 1500 + 900 * eo(clamp(d / 0.5)); ctx.drawImage(xt9_rays(), -rs, -rs, rs * 2, rs * 2);
  ctx.restore();
  const cel = xt9_img.celebration;
  if (cel && d < 1.5) { const k = eo(clamp(d / 1.0)), a = 1 - lin(d, 0.6, 1.5); ctx.save(); ctx.globalAlpha *= a; drawImg(ctx, cel, sx, sy + 150 + d * 70, 380 + 560 * k, 0); ctx.restore(); }
}
function xt9_boomFx(ctx, t) {   // in front: shockwaves and sparks
  const B = XT9_T.boom, d = t - B; if (d < 0) return; const [sx, sy] = XT9_STAR;
  ringBurst(ctx, sx, sy, d, { r0: 60, r1: 1900, sq: 0.9, w: 56, dur: 0.8, col: 'rgba(255,230,160,0.95)' });
  ringBurst(ctx, sx, sy, d - 0.12, { r0: 40, r1: 1400, sq: 0.9, w: 22, dur: 0.85, col: 'rgba(255,255,240,0.9)' });
  if (d < 2.4) {
    alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 130; i++) {
        const q = d - R(i, 1001) * 0.12; if (q < 0) continue; const life = 1.4 + R(i, 1002) * 1.0; if (q > life) continue;
        const ang = R(i, 1003) * Math.PI * 2, v = 500 + R(i, 1004) * 1300, k = 1 - Math.exp(-q * 2.6), x = sx + Math.cos(ang) * v * k / 2.6, y = sy + Math.sin(ang) * v * k / 2.6 * 0.85 + 180 * q * q;
        star4(ctx, x, y, (8 + R(i, 1005) * 18) * (1 - q / life), ['#fff6d0', '#ffd36e', '#ff9aa8', '#b8f5d8'][i % 4], 1 - q / life);
      }
      ctx.restore();
    });
  }
}
function xt9_snow(ctx, t, n, seed, size, sp, a, col, skip) {
  ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = a; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = ((R(i, seed) * (W + 200) + Math.sin(t * 0.9 + i) * 26 + t * 22) % (W + 200)) - 100, y = ((R(i, seed + 1) * (H + 120) + t * sp * (0.7 + R(i, seed + 2) * 0.6)) % (H + 120)) - 60, r = size * (0.6 + R(i, seed + 3) * 0.8);
    if (skip && skip(x, y)) continue;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
  }
  ctx.fill(); ctx.restore();
}
function xt9_bokeh(ctx, t, a) {
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const x = (R(i, 1011) * W + Math.sin(t * 0.3 + i) * 50), y = ((R(i, 1012) * (H + 300) - t * (20 + R(i, 1013) * 30)) % (H + 300) + H + 300) % (H + 300) - 150, r = 40 + R(i, 1014) * 70;
    ctx.globalAlpha = a * (0.1 + 0.1 * Math.sin(t * 1.3 + i * 2)); ctx.drawImage(tintDot(['#ffd28a', '#ff9a8a', '#fff0c8'][i % 3]), x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}
function xt9_drawCard(ctx, t, ax, ay) {   // gift tag tied to a branch; (ax, ay) = branch anchor on stage
  const T = XT9_T, k = lin(t, T.card, T.card + 0.5); if (k <= 0) return; const { x: CXc, y: CYc, w, h } = XT9_CARD, C = xt9_card();
  const dropY = (1 - eback(k, 1.4)) * -760, sw = t - T.card - 0.5, rot = (sw > 0 ? 0.07 * Math.exp(-sw * 1.8) * Math.sin(sw * 6.5) : -0.05 * (1 - k)) + 0.012 * Math.sin(t * 1.25) - 0.02;
  const px = CXc, py = CYc - h / 2 + dropY;   // pivot: top centre
  // cord from the eyelet to the branch (drawn first: it tucks behind the card)
  const ex = px + Math.cos(rot) * (w / 2 - 46) - Math.sin(rot) * 64, ey = py + Math.sin(rot) * (w / 2 - 46) + Math.cos(rot) * 64;
  alertPiece(ctx, 'ribbon', (ex + ax) / 2, (ey + ay) / 2, Math.abs(ex - ax) + 8, Math.abs(ey - ay) + 12, () => {
    ctx.save(); ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.quadraticCurveTo((ex + ax) / 2, Math.max(ey, ay) + 46, ax, ay); ctx.stroke();
    ctx.strokeStyle = '#ffe1a0'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  });
  ctx.save(); ctx.translate(px, py); ctx.rotate(rot); ctx.translate(0, h / 2);
  alertPiece(ctx, 'plate', 0, 0, w, h, () => ctx.drawImage(C.c, -w / 2 - C.pad, -h / 2 - C.pad));
  const done = k >= 1 && Math.abs(rot) < 0.2;
  alertPiece(ctx, 'byline', 0, -h / 2 + 4, w - 210, 58, () => nwFitDraw(ctx, P.name, P.name, 0, -h / 2 + 4, w - 210, nwFont(50), '#fff8ea', 'center', done ? 'name' : null));
  const n = msgLen(), rev = n ? n * lin(t, T.card + 0.45, T.card + 0.45 + Math.min(2.2, 0.4 + n * 0.035)) : undefined;
  const fam = nwFont(10).split('px ')[1];
  alertPiece(ctx, 'message', 0, 22, w - 120, h - 174, () => {
    if (P.msg) drawMsg(ctx, P.msg, 0, 22, w - 120, h - 174, { max: 50, min: 22, fill: '#4b2230', fam, reveal: rev, box: done && rev >= n });
    else nwFitDraw(ctx, LX('thanks'), LX('thanks'), 0, 26, w - 140, nwFont(64), '#4b2230', 'center', done ? 'msg' : null);
  });
  ctx.restore();
}
let xt9_ac = null;
function xt9_amtImg(font, mw) {
  const key = [curLang(), P.amountText, font, mw].join('|'); if (xt9_ac && xt9_ac.key === key) return xt9_ac;
  const c = mk(mw + 140, 240), x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  x.save(); x.shadowColor = 'rgba(255,170,60,0.9)'; x.shadowBlur = 30; fitText(x, P.amountText, 0, 0, mw, font, '#4a1006', '#4a1006', 26, 'center'); x.restore();
  fitText(x, P.amountText, 0, 0, mw, font, '#fff', '#fff', 12, 'center');
  const gg = x.createLinearGradient(0, -52, 0, 52); gg.addColorStop(0, '#fffdf0'); gg.addColorStop(0.42, '#ffe07a'); gg.addColorStop(0.58, '#ffb22e'); gg.addColorStop(1, '#ff8a1e');
  fitText(x, P.amountText, 0, 0, mw, font, gg, null, 0, 'center');
  return (xt9_ac = { key, c, s: mk(c.width, c.height) });
}
function xt9_amount(ctx, t, pk) {
  const T = XT9_T, k = lin(t, T.amount - 0.04, T.amount + 0.24); if (k <= 0 || !P.amountText) return; const [x, y] = XT9_AMT, d = t - T.amount;
  ringBurst(ctx, x, y, d, { r0: 60, r1: 620, sq: 0.3, w: 26, dur: 0.55, rot: 0, col: 'rgba(255,220,130,0.95)' });
  alertPiece(ctx, 'amount', x, y, 760, 150, () => {
    ctx.save(); ctx.translate(x, y); const s = (k < 1 ? eback(k, 2.6) : 1) * (1 + 0.06 * Math.exp(-Math.max(0, d) * 6) + pk * 0.02); ctx.scale(s, s); ctx.rotate(-0.03);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.translate(0, 4); ctx.scale(1, 0.34); ctx.drawImage(tintDot('#ffb04a'), -460, -460, 920, 920); ctx.restore();
    const font = "118px 'Dela Gothic One', 'Noto Sans TC'", mw = 760, A = xt9_amtImg(font, mw), sw = ((t - T.amount) * 0.7) % 2.2;
    let img = A.c;
    if (sw > 0 && sw < 1) {   // light sweep across the digits (on a scratch copy, so the cached text stays clean)
      const x2 = A.s.getContext('2d'); x2.globalCompositeOperation = 'source-over'; x2.clearRect(0, 0, A.s.width, A.s.height); x2.drawImage(A.c, 0, 0);
      const gx = sw * A.s.width, gr = x2.createLinearGradient(gx - 90, 0, gx + 90, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x2.globalCompositeOperation = 'source-atop'; x2.fillStyle = gr; x2.fillRect(0, 0, A.s.width, A.s.height); img = A.s;
    }
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
    if (k >= 1) { ctx.save(); ctx.font = font; const aw = Math.min(mw, ctx.measureText(P.amountText).width); ctx.restore(); dbgBoxC(ctx, 'text', 'amount', x, y, aw, 120, -0.03); }
  });
  if (d > 0 && d < 1.2) alertPiece(ctx, 'confetti', x, y, 1160, 580, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 26; i++) { const q = d / 1.2, a = R(i, 1021) * Math.PI * 2, v = 200 + R(i, 1022) * 380; star4(ctx, x + Math.cos(a) * v * eo(q), y + Math.sin(a) * v * eo(q) * 0.5, (8 + R(i, 1023) * 14) * (1 - q), i % 2 ? '#fff4c8' : '#ffd36e', 1 - q); } ctx.restore();
  });
}

// ---------- the show ----------
function xt9_scene(ctx, t) {
  const T = XT9_T, B = T.boom, lit5 = T.cues.reduce((s, q) => s + eo(lin(t, q, q + 0.45)), 0) / 5, bk = eo(lin(t, B, B + 0.7));
  const hits = [[B, 1.0], [T.title, 0.6], [T.amount, 0.5]]; for (let b = T.amount + 0.95; b < T.dur; b += 0.95) hits.push([b, 0.1]);
  const pk = decay(t, hits, 9), app = eo(lin(t, 0, 0.45));
  ctx.save(); ctx.globalAlpha = app;
  // world camera: starts close on the dark tree, drifts up with the lights, looks up at the star on the whoosh, snaps wide on the boom
  let z, fy;
  if (t < B) { const u = eio(lin(t, 0, T.charge)), c = eo(lin(t, T.charge, B)); z = mixv(1.16, 1.05, u) + 0.05 * c; fy = mixv(mixv(760, 600, u), 430, c); }
  else { z = 1.0 + 0.01 * Math.sin(t * 0.7) + pk * 0.025 + lin(t, B, T.dur) * 0.015; fy = CY; }
  const wx = (px) => CX + (px - CX) * z + (t < XT9_T.boom ? 90 * eio(lin(t, 2.6, 3.5)) : 0), wy = (py) => fy + (py - fy) * z;
  const shx = t < B ? 90 * eio(lin(t, 2.6, 3.5)) : 0;
  ctx.save(); camV2(ctx, CX, fy, z); ctx.translate(shx / z, 0); shakeAt(ctx, t, pk * 16 + (t > T.charge && t < B ? 3 * lin(t, T.charge, B) : 0));
  const BG = xt9_bg(), bgA = Math.max(0.22 * lit5, bk);
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => {
    if (bgA < 1) ctx.drawImage(BG.dark, 0, 0);
    if (bgA > 0) { ctx.save(); ctx.globalAlpha *= bgA; ctx.drawImage(BG.lit, 0, 0); ctx.restore(); }
  });
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xt9_snow(ctx, t, 90, 1031, 1.6, 40, 0.55, t >= B ? '#fff0dc' : '#cdd8ff'));
  // warm light thrown on the snow and behind the tree
  alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(0.45 * lit5 + 0.35 * bk); ctx.translate(XT9_TX, 1010); ctx.scale(1, 0.3); ctx.drawImage(tintDot('#ffbf70'), -800, -800, 1600, 1600);
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.25 * lit5 + 0.35 * bk + 0.1 * Math.sin(t * 1.7) * bk); ctx.drawImage(tintDot('#ffb56a'), XT9_TX - 620, 140, 1240, 1000); ctx.restore();
  });
  if (t >= B) alertPiece(ctx, 'effect', CX, CY, W, H, () => xt9_boomBack(ctx, t));
  alertPiece(ctx, 'tree', XT9_TX, XT9_TY + 450, 600, 900, () => {
    xt9_drawTree(ctx, t, t >= B ? 1 : 0.92);
    if (t >= T.cues[0] - 0.05) alertPiece(ctx, 'lights', XT9_TX, XT9_TY + 450, 600, 900, () => {
      xt9_ringGlow(ctx, t);
      if (t >= B) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * Math.exp(-(t - B) * 2.5); const C = xt9_tree(); if (C) ctx.drawImage(C.lit, C.ox, C.oy); ctx.restore(); }
      xt9_bulbs(ctx, t);
      xt9_ringFx(ctx, t);
    });
  });
  xt9_boomFx(ctx, t);
  xt9_star(ctx, t);
  xt9_gather(ctx, t);
  xt9_orb(ctx, t);
  if (t >= B) sparkleField(ctx, t * 0.8, 14, XT9_TX - 330, 260, XT9_TX + 330, 1000, 0.55, ['#fff', '#ffe6a8'], 'confetti');
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xt9_snow(ctx, t, 60, 1041, 3.2, 70, 0.75, t >= B ? '#fff6ea' : '#e2e9ff'));
  ctx.restore();
  if (t > T.charge && t < B) alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    ctx.save(); const k = eio(lin(t, T.charge, B - 0.04)), vg = ctx.createRadialGradient(XT9_STAR[0], 300, 120, XT9_STAR[0], 300, 1300); vg.addColorStop(0, 'rgba(4,4,20,0)'); vg.addColorStop(1, `rgba(4,4,20,${0.55 * k})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); ctx.restore();
  });
  // ---- stage-space layer (text and characters stay put while the world camera moves) ----
  ctx.save(); camV2(ctx, CX, CY, 1 + pk * 0.012); shakeAt(ctx, t, pk * 8);
  if (bk > 0) alertPiece(ctx, 'accent', CX, CY, W, H, () => xt9_bokeh(ctx, t, bk));
  const gk = lin(t, T.girl, T.girl + 0.5);
  if (gk > 0 && GIRL) { const gh = XT9_GIRL.h * (1 + pk * 0.012), gy = H - gh / 2 + 24 + (1 - eo5(gk)) * 980 + Math.sin(t * 2.1) * 6 - Math.abs(Math.sin(t * 3.2)) * 8 * lin(t, T.amount, T.amount + 0.5); xt9_drawGirl(ctx, t, XT9_GIRL.x, gy, gh, 0.02 + Math.sin(t * 1.6) * 0.012); }
  xt9_mascot(ctx, t, lin(t, T.mascot, T.mascot + 0.3), 1236, 984, 214);
  xt9_drawCard(ctx, t, wx(842), wy(568));
  if (t >= T.title) { ringBurst(ctx, XT9_TITLE[0], XT9_TITLE[1], t - T.title, { r1: 1300, col: 'rgba(255,236,190,0.9)' }); }
  xt9_pal('red', () => heroTitle(ctx, t, XT9_TITLE[0], XT9_TITLE[1] + Math.sin(t * 2) * 3, lin(t, T.title, T.title + 0.18), { maxW: 820, rot: -0.04, pk: pk + 0.05 * Math.sin(t * 3), depth: 16, s: 1.0 }));
  xt9_amount(ctx, t, pk);
  // big soft foreground flakes, kept out of the reading column
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xt9_snow(ctx, t, 16, 1051, 7, 110, 0.5, '#ffffff', (x, y) => x < 860 && y > 40 && y < 920));
  ctx.restore();
  ctx.restore();
  if (t >= B && t < B + 0.35) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - lin(t, B, B + 0.35)) * 0.92, '#fffaf0'));
  if (t >= T.charge && t < B) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, ei(lin(t, T.charge, B)) * 0.18, '#ffe6b0'));
}
function xt9_d4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xt9_scene }); }
VARS.d4[9] = { name: '\u8056誕樹點燈', dur: XT9_T.dur, fn: xt9_d4, hold: true, holdAudio: { cut: 7.663, beat: 0.397, loopAt: 7.543, unit: 13 } };   // holdAudio: see tools/alert-show/synthesize-xmas.py HOLD
