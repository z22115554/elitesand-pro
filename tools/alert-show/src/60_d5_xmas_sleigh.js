// Christmas d5 共用：柔光、雪、留言載體與已排好的斗內資料。
const XMAS = { cream: '#fff3db', gold: '#ffdc96', red: '#c8455a', ink: '#332137', snow: '#e1efff' };
const XMAS_EXIT = 0.55;
let xmasGift, xmasBauble, xmasDefaultGirl;
const xmasLoadVarAssets = window.loadVarAssets;
window.loadVarAssets = async function () {
  if (!P.girl) xmasDefaultGirl = GIRL;
  await xmasLoadVarAssets();
};
load('assets/xmas_gift.webp').then((img) => { xmasGift = img; });
load('assets/xmas_bauble.webp').then((img) => { xmasBauble = img; });

function xmasDisc(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
function xmasPanel(ctx, x, y, w, h, r, fill, edge) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  if (edge) { ctx.lineWidth = 3; ctx.strokeStyle = edge; ctx.stroke(); }
}
function xmasGradient(ctx, x, y, w, h, a, b) {
  const gr = ctx.createLinearGradient(x, y, w, h);
  gr.addColorStop(0, a); gr.addColorStop(1, b);
  return gr;
}
function xmasGlow(ctx, x, y, r, color, alpha) {
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.drawImage(tintDot(color), x - r, y - r, r * 2, r * 2); ctx.restore();
}
function xmasSnow(ctx, t, x, y, w, h, count, speed) {
  ctx.fillStyle = XMAS.snow;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const r = 1.5 + R(i, 601) * 3;
    const px = x + R(i, 602) * w + Math.sin(t * 1.3 + i) * 15;
    const py = y + (R(i, 603) * h + t * speed * (0.6 + R(i, 604))) % h;
    ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, Math.PI * 2);
  }
  ctx.fill();
}
function xmasBurst(ctx, t, x, y, col, speed, seed) {
  if (t < 0 || t >= 1.6) return;
  ctx.save(); ctx.globalAlpha *= 1 - lin(t, 0.3, 1.6);
  xmasGlow(ctx, x, y, 490, col, Math.exp(-t * 4));
  for (let i = 0; i < 96; i++) {
    const a = R(i, seed) * Math.PI * 2;
    const d = speed * (0.18 + R(i, seed + 1)) * eo(t / 1.6);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.66 + 100 * t * t;
    star4(ctx, px, py, 3 + R(i, seed + 2) * 13, i % 3 ? col : XMAS.gold, ctx.globalAlpha);
  }
  ctx.restore();
}
function xmasRibbon(ctx, x, y, w) {
  ctx.fillStyle = '#803645';
  for (const d of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x + d * (w / 2 - 45), y - 31);
    ctx.lineTo(x + d * (w / 2 + 60), y - 24); ctx.lineTo(x + d * (w / 2 + 37), y + 5);
    ctx.lineTo(x + d * (w / 2 + 60), y + 39); ctx.lineTo(x + d * (w / 2 - 45), y + 33); ctx.fill();
  }
  xmasPanel(ctx, x - w / 2, y - 40, w, 80, 15, XMAS.red, '#fac3a5');
  nwFitDraw(ctx, P.name, P.name, x, y, w - 64, nwFont(54), XMAS.cream, 'center', 'name');
}
function xmasMessage(ctx, x, y, w, h, edge, paper = '#fff8ea') {
  xmasPanel(ctx, x - w / 2 - 9, y - h / 2 + 11, w + 18, h + 8, 29, '#241123');
  xmasPanel(ctx, x - w / 2, y - h / 2, w, h, 24,
    xmasGradient(ctx, x - w / 2, y - h / 2, x + w / 2, y + h / 2, '#fff2b7', '#b36a42'), edge);
  xmasPanel(ctx, x - w / 2 + 13, y - h / 2 + 13, w - 26, h - 26, 15, paper, '#dfb890');
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    star4(ctx, x + dx * (w / 2 - 32), y + dy * (h / 2 - 30), 10, '#b77a52', ctx.globalAlpha);
  }
  if (P.msg) drawMsg(ctx, P.msg, x, y, w - 86, h - 64, { max: 68, min: 27, fill: XMAS.ink, fam: nwFont(24).split('px ')[1] });
  else nwFitDraw(ctx, LX('thanks'), LX('thanks'), x, y, w - 86, nwFont(64), XMAS.ink, 'center', 'msg');
}
function xmasAmount(ctx, t, from, to, x, y, px, w, colors, origin) {
  const k = lin(t, from, to);
  if (k <= 0 || !P.amountText) return;
  const pts = fwPts(P.amountText, px, w - 42, 12);
  if (k < 1) {
    fwDots(ctx, t, pts, x, y, k, origin, colors, 23);
    return;
  }
  const hit = 1 - lin(t, to, to + 0.36);
  ringBurst(ctx, x, y, t - to, { r0: 55, r1: 650, sq: 0.28, col: colors[0] });
  xmasGlow(ctx, x, y, w * 0.63, colors[0], 0.4 + 0.45 * hit);
  const gx = x + (((t - to) * 0.54) % 1.35 - 0.17) * w - w / 2;
  const face = ctx.createLinearGradient(gx - 110, y + 65, gx + 110, y - 55);
  face.addColorStop(0, colors[0]); face.addColorStop(0.49, '#fff');
  face.addColorStop(1, colors[1]);
  wordV2(ctx, P.amountText, x, y, 1, {
    maxW: w, s: px / 150, font: nwFont(150), depth: 6, rot: 0, beat: 0.06 * hit,
    fill: face, stroke: '#41242f',
  });
}
const xmasPortraits = new WeakMap();
function xmasOutlinedPortrait(img, col, h, edge, white) {
  let variants = xmasPortraits.get(img);
  if (!variants) {
    variants = new Map();
    xmasPortraits.set(img, variants);
  }
  if (variants.has(col)) return variants.get(col);
  const pad = Math.ceil(edge) + 2, w = Math.ceil(img.width * h / img.height);
  const canvas = mk(w + pad * 2, h + pad * 2), c = canvas.getContext('2d');
  const x = canvas.width / 2, y = canvas.height / 2;
  outlineV2(c, img, x, y, h, 0, col, edge);
  outlineV2(c, img, x, y, h, 0, '#fff', white, 10);
  drawImg(c, img, x, y, h, 0);
  const portrait = { canvas, heightRatio: canvas.height / h };
  variants.set(col, portrait);
  return portrait;
}
function xmasCast(ctx, t, start, col) {
  const k = lin(t, start, start + 0.72);
  if (k <= 0) return;
  const e = eo5(k), x = 1695 + (1 - e) * 740;
  const y = 632 + (1 - e) * 385 + Math.sin(t * 2.8) * 9;
  const h = 925 + Math.sin(t * 2.2) * 9, rot = 0.035 + Math.sin(t * 2.45) * 0.024;
  xmasGlow(ctx, x, y - 95, 480, col, 0.53 * e);
  if (GIRL && k < 0.9) {
    for (let i = 3; i > 0; i--) drawImg(ctx, GIRL, x + i * 47, y + i * 22, h, rot, 0.15 * (1 - k));
  }
  if (GIRL) {
    const portrait = xmasOutlinedPortrait(GIRL, col, 925, 8, 4);
    drawImg(ctx, portrait.canvas, x, y, h * portrait.heightRatio, rot, ctx.globalAlpha);
    const [fx, fy] = facePos(x, y, h), r = FACE.s * h * 0.5;
    dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05);
  }
  if (GIRL && GIRL === xmasDefaultGirl) {
    const [fx, fy] = facePos(x, y, h);
    ctx.save(); ctx.translate(fx + 13, fy - h * 0.094); ctx.rotate(rot + 0.11);
    ctx.fillStyle = xmasGradient(ctx, -75, -68, 65, 15, '#ff6a70', '#a82547');
    ctx.beginPath(); ctx.moveTo(-69, 11); ctx.quadraticCurveTo(-42, -119, 42, -81);
    ctx.quadraticCurveTo(70, -68, 94, -42); ctx.quadraticCurveTo(44, -71, 61, 11);
    ctx.closePath(); ctx.fill();
    xmasPanel(ctx, -77, -1, 150, 26, 13, '#fff4e2', '#efc69e');
    xmasDisc(ctx, 93, -46, 17, '#fff5df');
    ctx.restore();
  }
  const m = eo(lin(t, start + 0.24, start + 0.88));
  if (MASCOT && m > 0) {
    const bounce = Math.sin(t * 6.75);
    const portrait = xmasOutlinedPortrait(MASCOT, col, 222, 9, 4);
    drawImg(ctx, portrait.canvas, 1484, 968 - Math.abs(bounce) * 22,
      222 * popK(m, 2.6) * portrait.heightRatio, -0.1 + bounce * 0.07, ctx.globalAlpha);
  }
}
function xmasTitle(ctx, t, start, x, y, w) {
  const k = lin(t, start, start + 0.42);
  if (k <= 0) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, 393); ctx.clip();
  ctx.globalAlpha *= eo(lin(k, 0, 0.35));
  heroTitle(ctx, t, x, y - (1 - eo(k)) * 210, k, {
    s: 1.14, maxW: w, rot: -0.036, depth: 14, big: 1.35,
    pk: 0.23 + Math.sin(t * 3.4) * 0.19, ext: ['#692542', '#4b152d'],
  });
  ctx.restore();
}
// Cached rays keep the rotating light inexpensive at full stage resolution.
const xmasRays = new Map();
function xmasRayFan(ctx, x, y, t, color, opacity) {
  let img = xmasRays.get(color);
  if (!img) {
    img = mk(512, 512);
    const c = img.getContext('2d');
    const fade = c.createRadialGradient(256, 256, 0, 256, 256, 256);
    fade.addColorStop(0, color); fade.addColorStop(1, color + '00');
    c.fillStyle = fade;
    c.beginPath();
    for (let i = 0; i < 23; i++) {
      const a = i * Math.PI * 2 / 23, spread = 0.018 + R(i, 688) * 0.067;
      c.moveTo(256, 256);
      for (const d of [-1, 1]) c.lineTo(256 + 256 * Math.cos(a + d * spread), 256 + 256 * Math.sin(a + d * spread));
      c.closePath();
    }
    c.fill();
    xmasRays.set(color, img);
  }
  ctx.save(); ctx.globalAlpha *= opacity; ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y); ctx.rotate(t * 0.11);
  ctx.drawImage(img, -1530, -1530, 3060, 3060);
  ctx.restore();
}
function xmasCamera(ctx, t, beat) {
  const hit = t >= beat ? Math.exp(-(t - beat) * 9) : 0;
  camV2(ctx, 960, 540, 1.013 + lin(t, 0.2, 12.5) * 0.025 + hit * 0.025);
  shakeAt(ctx, t, hit * 34);
}
function xmasImpact(ctx, t, beat, x, y, color, seed) {
  const d = t - beat;
  if (d < 0) return;
  const hit = Math.exp(-d * 3.2);
  xmasRayFan(ctx, x, y, t, color, 0.19 + hit * 0.62);
  ringBurst(ctx, x, y, d, { r0: 80, r1: 1830, sq: 0.63, w: 47, dur: 0.78, col: color });
  ringBurst(ctx, x, y, d - 0.14, { r0: 65, r1: 1470, sq: 0.68, w: 20, dur: 0.84, col: '#fff4c8' });
  xmasBurst(ctx, d, x, y, color, 1680, seed);
  silverTapes(ctx, t, beat, { n: 65, gold: true, from: [[100, 1090, -1.12], [1820, 1090, -2.02]] });
  for (let i = 0; i < 3; i++) {
    const age = d - 2.12 - i * 1.27;
    const px = [171, 1780, 110][i], py = [887, 873, 375][i];
    xmasBurst(ctx, age, px, py, color, 360, seed + 15 + i * 3);
  }
}
function xmasFinaleAir(ctx, t, beat, color) {
  const d = t - beat;
  if (d < 0) return;

  ctx.save();
  ctx.globalAlpha *= eo(lin(d, 0, 0.82));
  sparkleField(ctx, t, 46, 28, 28, W - 28, H - 20, 0.7, [color, XMAS.gold, '#fff']);
  for (let i = 0; i < 42; i++) {
    const x = (R(i, 660) * W + t * (24 + 25 * R(i, 659))) % W;
    const y = (R(i, 658) * H + t * (87 + 76 * R(i, 657))) % H;
    const r = 6 + 10 * R(i, 656), turn = t * 2.6 + i;
    // Keep the dense foreground ribbons outside the reading area.
    if (x > 145 && x < 1420 && y > 235 && y < 950) continue;
    ctx.strokeStyle = i % 3 ? XMAS.gold : color;
    ctx.lineWidth = 3 + 4 * Math.abs(Math.sin(turn));
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.sin(turn) * r, y + r, x + Math.cos(turn) * r, y + r * 2.2);
    ctx.stroke();
  }
  ctx.restore();
  flash(ctx, 0.88 * (1 - lin(d, 0, 0.21)), '#fff8eb');
}
function xmasD5(ctx, t, scene) {
  runV2(ctx, t, { T: Infinity, exit: XMAS_EXIT, exitKind: 'iris', pre: scene });
}

// The sleigh delivers gifts on the first pass and brings stardust back on the return.
const SLEIGH_T = { flight: 0.12, clear: 3.2, drop: 1.33, land: 4.05, card: 4.12, cast: 6.42, back: 5.15, boom: 6.26, amount: 7.32, dur: 13 };
let sleighSky;
function xmasSleighSky() {
  if (sleighSky) return sleighSky;
  const c = mk(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = xmasGradient(ctx, 0, 0, 0, H, '#100f37', '#903e60'); ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 100; i++) {
    const x = R(i, 614) * W, y = R(i, 615) * 680;
    if (i % 12 === 0) star4(ctx, x, y, 9, XMAS.gold, 0.7);
    else xmasDisc(ctx, x, y, 1 + R(i, 616) * 2, '#c8cee7');
  }
  xmasGlow(ctx, 452, 358, 345, '#ffd8a2', 0.5);
  xmasDisc(ctx, 452, 358, 169, xmasGradient(ctx, 405, 150, 550, 456, '#fff9e4', '#edc9a2'));
  ctx.save(); ctx.beginPath(); ctx.arc(452, 358, 169, 0, Math.PI * 2); ctx.clip();
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 13; i++) xmasDisc(ctx, 320 + R(i, 621) * 270, 224 + R(i, 622) * 255, 8 + R(i, 623) * 31, '#d59f8d');
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ['#666e94', '#9eabc9', '#d7e2ef'][i];
    ctx.beginPath(); ctx.moveTo(0, 810 + i * 70);
    ctx.bezierCurveTo(710, 560 + i * 136, 990, 1060 - i * 100, W, 765 + i * 97);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  }
  for (let i = 0; i < 23; i++) {
    const x = i * 94 - 40, y = 945 + 34 * Math.sin(i * 0.64), h = 30 + R(i, 637) * 95;
    ctx.fillStyle = '#231a3c';
    ctx.beginPath(); ctx.moveTo(x - 34, y); ctx.lineTo(x, y - h - 30); ctx.lineTo(x + 38, y);
    ctx.lineTo(x + 33, y + 50); ctx.lineTo(x - 30, y + 50); ctx.fill();
    xmasGlow(ctx, x, y + 9, 36, '#ffc26a', 0.8);
    ctx.fillStyle = '#ffc781'; ctx.fillRect(x - 7, y, 13, 20);
  }
  return (sleighSky = c);
}
function xmasReindeer(ctx, x, stride) {
  ctx.save(); ctx.translate(x, 0);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#52384a'; ctx.lineWidth = 7;
  ctx.beginPath();
  for (const d of [-1, 1]) {
    ctx.moveTo(d * 27, 4); ctx.lineTo(d * 31 + stride * d, 25); ctx.lineTo(d * 44 + stride * d, 37);
    ctx.moveTo(43 + d * 6, -48); ctx.lineTo(34 + d * 17, -79); ctx.lineTo(37 + d * 19, -90);
    ctx.moveTo(34 + d * 17, -79); ctx.lineTo(23 + d * 23, -83);
  }
  ctx.stroke();
  ctx.fillStyle = '#9f6460'; ctx.beginPath(); ctx.ellipse(0, -1, 48, 23, -0.08, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(34, -24, 15, 29, 0.4, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(49, -45, 24, 14, 0.15, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(30, -55, 12, 6, 0.75, 0, 7); ctx.fill();
  xmasDisc(ctx, 55, -48, 3.3, '#392c3b'); xmasDisc(ctx, 72, -42, 5, '#d66a68');
  ctx.strokeStyle = XMAS.gold; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(24, -21); ctx.lineTo(48, -18); ctx.stroke();
  ctx.restore();
}
function xmasSleighVehicle(ctx, x, y, s, facing, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(facing * s, s); ctx.rotate(-0.11);
  ctx.strokeStyle = XMAS.gold; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-83, -35); ctx.quadraticCurveTo(60, 16, 252, -30); ctx.stroke();
  xmasReindeer(ctx, 97, Math.sin(t * 14) * 15);
  xmasReindeer(ctx, 228, Math.sin(t * 14 + 1) * 15);
  if (xmasGift) ctx.drawImage(xmasGift, -266, -127, 112, 112);
  xmasDisc(ctx, -145, -65, 25, '#e4aa8d'); xmasDisc(ctx, -129, -88, 12, XMAS.cream);
  ctx.fillStyle = xmasGradient(ctx, 0, -75, 0, 42, '#ff737b', '#921632'); ctx.beginPath(); ctx.moveTo(-276, -72);
  ctx.bezierCurveTo(-228, -90, -252, 17, -106, -25);
  ctx.quadraticCurveTo(-74, -33, -73, -58); ctx.quadraticCurveTo(-50, 37, -132, 42);
  ctx.lineTo(-226, 42); ctx.quadraticCurveTo(-272, 20, -276, -72); ctx.closePath(); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#ffcc85'; ctx.stroke();
  for (let i = 0; i < 5; i++) star4(ctx, -230 + i * 29, 11 + Math.sin(i) * 8, 8, '#fff2ac', ctx.globalAlpha);
  ctx.strokeStyle = XMAS.gold; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-278, 55); ctx.quadraticCurveTo(-253, 69, -213, 66);
  ctx.lineTo(-116, 66); ctx.quadraticCurveTo(-61, 65, -57, 38); ctx.stroke();
  ctx.restore();
}
function xmasParachute(ctx, x, y, s, sway, opened, canopy) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(sway); ctx.scale(s, s);
  if (!opened) {
    ctx.save(); ctx.globalAlpha *= canopy;
    ctx.strokeStyle = XMAS.gold; ctx.lineWidth = 2.5; ctx.beginPath();
    for (const dx of [-92, 0, 92]) { ctx.moveTo(dx, -165); ctx.lineTo(0, -25); }
    ctx.stroke();
    ctx.fillStyle = XMAS.red; ctx.beginPath(); ctx.moveTo(-96, -165);
    ctx.bezierCurveTo(-76, -263, 76, -263, 96, -165);
    ctx.quadraticCurveTo(65, -186, 32, -165); ctx.quadraticCurveTo(0, -186, -32, -165);
    ctx.quadraticCurveTo(-63, -186, -96, -165); ctx.fill();
    ctx.fillStyle = XMAS.cream; ctx.beginPath(); ctx.moveTo(-32, -165);
    ctx.bezierCurveTo(-35, -264, 35, -264, 32, -165);
    ctx.quadraticCurveTo(0, -186, -32, -165); ctx.fill();
    ctx.restore();
    if (xmasGift) ctx.drawImage(xmasGift, -69, -74, 138, 138);
  } else {
    xmasPanel(ctx, -94, -21, 188, 105, 14, XMAS.red, '#f9c78a');
    xmasPanel(ctx, -12, -21, 24, 105, 4, XMAS.gold);
    ctx.translate(-114, -17 - opened * 42); ctx.rotate(-opened * 0.58);
    xmasPanel(ctx, -95, -15, 190, 33, 8, '#de7482', XMAS.gold);
  }
  ctx.restore();
}
function xmasSleighSpeed(ctx, t, x, y, strength, radial) {
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 80; i++) {
    const a = radial ? R(i, 632) * Math.PI * 2 : Math.PI + (R(i, 632) - 0.5) * 0.34;
    const d = 180 + ((R(i, 638) * 1650 + t * 1500) % 1650);
    const px = radial ? x + Math.cos(a) * d : (R(i, 639) * 2400 - t * 2100 % 2400 + 2400) % 2400;
    const py = radial ? y + Math.sin(a) * d * 0.66 : y + (R(i, 640) - 0.5) * 950;
    const len = 35 + R(i, 641) * 280;
    ctx.globalAlpha = strength * (0.18 + R(i, 642) * 0.66);
    ctx.strokeStyle = i % 3 ? XMAS.gold : '#fff5ed'; ctx.lineWidth = 1 + R(i, 643) * 5;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); ctx.stroke();
  }
  ctx.restore();
}
function xmasSleighHeadOn(ctx, t, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * 125, -46 + Math.sin(t * 14 + side) * 10);
    ctx.strokeStyle = '#f5b983'; ctx.lineCap = 'round'; ctx.lineWidth = 8;
    for (const d of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(d * 33, -31); ctx.quadraticCurveTo(d * 68, -64, d * 57, -109);
      ctx.moveTo(d * 58, -69); ctx.lineTo(d * 84, -91); ctx.stroke();
      ctx.fillStyle = '#ba6e59'; ctx.beginPath();
      ctx.ellipse(d * 49, -24, 27, 12, d * 0.34, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = xmasGradient(ctx, -40, -50, 46, 61, '#f7bc86', '#9b493f');
    ctx.beginPath(); ctx.ellipse(0, 5, 44, 58, 0, 0, Math.PI * 2); ctx.fill();
    xmasDisc(ctx, -18, 0, 5, '#331f37'); xmasDisc(ctx, 18, 0, 5, '#331f37');
    xmasDisc(ctx, 0, 25, 19, '#ff7564'); xmasDisc(ctx, -5, 20, 6, '#ffd9b5');
    ctx.restore();
  }
  xmasDisc(ctx, 3, -84, 24, '#f2bb95');
  xmasDisc(ctx, 12, -63, 26, '#fff6e3');
  ctx.fillStyle = '#cf3149'; ctx.beginPath();
  ctx.moveTo(-26, -92); ctx.quadraticCurveTo(3, -158, 44, -99); ctx.closePath(); ctx.fill();
  xmasPanel(ctx, -28, -101, 67, 12, 6, '#fff4de');
  xmasDisc(ctx, 38, -110, 10, '#fff4de');
  const paint = xmasGradient(ctx, 0, -31, 0, 132, '#fa655f', '#7c123a');
  xmasPanel(ctx, -93, -32, 186, 154, 39, paint, '#ffda8c');
  for (const d of [-1, 1]) {
    ctx.strokeStyle = '#ffcf80'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(d * 89, 120); ctx.quadraticCurveTo(d * 118, 86, d * 104, 39); ctx.stroke();
  }
  star4(ctx, 0, 32, 34, '#fff2a8', ctx.globalAlpha);
  ctx.restore();
}
function xmasSleighScene(ctx, t) {
  const T = SLEIGH_T, B = T.boom;
  ctx.save(); ctx.globalAlpha *= eo(lin(t, 0, 0.31));
  xmasCamera(ctx, t, B);
  ctx.drawImage(xmasSleighSky(), 0, 0);
  xmasSnow(ctx, t, 0, 0, W, H, 144, 128);
  const flight = (tt) => mixv(-390, 2500, lin(tt, T.flight, T.clear));
  const altitude = (tt) => 603 - Math.sin(lin(tt, T.flight, T.clear) * Math.PI) * 205;
  if (t > T.flight && t < T.clear) {
    const x = flight(t), y = altitude(t);
    xmasSleighSpeed(ctx, t, x, y, 0.72, false);
    for (let i = 6; i > 0; i--) {
      ctx.save(); ctx.globalAlpha *= 0.18 * (1 - i / 7);
      xmasSleighVehicle(ctx, flight(t - i * 0.055), altitude(t - i * 0.055), 2.05, 1, t - i * 0.06);
      ctx.restore();
    }
    xmasGlow(ctx, x - 230, y, 530, '#fd885f', 0.72);
    xmasSleighVehicle(ctx, x, y, 2.05, 1, t);
  }
  for (let i = 0; i < 27; i++) {
    const start = T.drop + i * 0.055, end = T.land + (i ? R(i, 646) * 1.9 : 0);
    const q = lin(t, start, end);
    if (q <= 0) continue;
    const sway = Math.sin(q * 13 + i) * (1 - q);
    const x = mixv(flight(start) - 190, i ? 35 + R(i, 644) * 1720 : 610, eo(q)) + sway * 96;
    const y = mixv(altitude(start), i ? 889 + R(i, 645) * 195 : 921, q);
    const open = i ? 0 : eo(lin(t, T.card, T.card + 0.48));
    xmasParachute(ctx, x, y, i ? 0.36 + R(i, 647) * 0.68 : 1.55, sway * 0.24, open, 1 - lin(t, end, end + 0.32));
  }
  const back = lin(t, T.back, B);
  if (back > 0 && back < 1) {
    const x = mixv(2160, 942, eo(back)), y = mixv(240, 548, back);
    xmasSleighSpeed(ctx, t, x, y, back, true);
    xmasGlow(ctx, x, y, 720, '#ffc58b', back);
    for (let i = 6; i >= 0; i--) {
      const q = clamp(back - i * 0.037);
      ctx.save(); ctx.globalAlpha *= i ? 0.12 : 1;
      const sx = mixv(2160, 942, eo(q)), sy = mixv(240, 548, q), s = 0.55 + q ** 3 * 7.75;
      const turn = eo(lin(q, 0.53, 0.82));
      ctx.save(); ctx.globalAlpha *= 1 - turn;
      xmasSleighVehicle(ctx, sx, sy, s, -1, t);
      ctx.restore();
      ctx.globalAlpha *= turn;
      xmasSleighHeadOn(ctx, t, sx, sy, s);
      ctx.restore();
    }
  }
  xmasImpact(ctx, t, B, 920, 464, '#ffd290', 633);
  const card = eo5(lin(t, T.card, T.card + 0.68));
  if (card > 0 && (back < 0.79 || back >= 1)) {
    ctx.save(); ctx.translate(624, mixv(850, 750, card)); ctx.scale(card, card);
    xmasMessage(ctx, 0, 0, 1000, 345, '#f4ac74');
    xmasRibbon(ctx, 0, -193, 728);
    ctx.restore();
  }
  xmasCast(ctx, t, T.cast, '#ff9380');
  xmasTitle(ctx, t, B + 0.13, 865, 175, 1470);
  xmasAmount(ctx, t, B + 0.23, T.amount, 813, 408, 154, 995, [XMAS.gold, '#ffab65'],
    (i) => [R(i, 635) * W, R(i, 636) * 870]);
  xmasFinaleAir(ctx, t, B, '#ffcb97');
  ctx.restore();
}
// Catalog labels are shown by the panel in its own font. Escape glyphs that the stage never draws.
VARS.d5[8] = { name: '\u8056誕雪\u6a47', dur: SLEIGH_T.dur, fn: (ctx, t) => xmasD5(ctx, t, xmasSleighScene) };
