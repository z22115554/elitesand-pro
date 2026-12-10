// 雪花水晶球：用同一時間值推算下墜、回彈、雪流和球外的雪花。
const GLOBE_T = { drop: 0.17, hit: 0.98, shake: 1.62, card: 3.48, cast: 6.51, amount: 7.46, boom: 6.4, dur: 13 };
const GLOBE = { x: 460, y: 464, r: 385 };
let globeBackdrop, globeTown, globeGlass, globeFlake;
function xmasGlobeBackdrop() {
  if (globeBackdrop) return globeBackdrop;
  const c = mk(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = xmasGradient(ctx, 0, 0, W, H, '#10163b', '#61416f'); ctx.fillRect(0, 0, W, H);
  xmasGlow(ctx, 898, 492, 970, '#60c3d8', 0.81);
  for (let i = 0; i < 44; i++) {
    const x = R(i, 661) * W, y = R(i, 662) * 770;
    xmasGlow(ctx, x, y, 20 + R(i, 663) * 69, i % 4 ? '#d4e0ff' : '#f9cda3', 0.18);
  }
  ctx.fillStyle = xmasGradient(ctx, 0, 796, 0, 1080, '#9893ab', '#47475e');
  ctx.beginPath(); ctx.moveTo(0, 850); ctx.bezierCurveTo(510, 723, 1350, 771, W, 895);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  return (globeBackdrop = c);
}
function xmasGlobeTown() {
  if (globeTown) return globeTown;
  const c = mk(GLOBE.r * 2, GLOBE.r * 2), ctx = c.getContext('2d'), r = GLOBE.r;
  ctx.translate(r, r);
  xmasDisc(ctx, 0, 0, r, xmasGradient(ctx, 0, -r, 0, r, '#15264f', '#6fa7bf'));
  xmasGlow(ctx, -132, -157, 146, '#f6daa6', 0.55); xmasDisc(ctx, -132, -157, 48, XMAS.cream);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ['#617497', '#8194b0', '#c8d8e9'][i];
    ctx.beginPath(); ctx.moveTo(-r, 60 + i * 52);
    ctx.bezierCurveTo(-110, -165 + i * 104, 53, 134 + i * 28, r, -31 + i * 72);
    ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.fill();
  }
  for (let i = 0; i < 7; i++) {
    const x = -239 + i * 69, y = 73 + Math.sin(i * 1.5) * 26, w = 53 + R(i, 665) * 26;
    const h = 40 + R(i, 666) * 46;
    xmasPanel(ctx, x, y - h, w, h, 4, ['#ac6c72', '#84738e', '#487376'][i % 3]);
    ctx.fillStyle = '#e6eafa'; ctx.beginPath(); ctx.moveTo(x - 10, y - h + 4);
    ctx.lineTo(x + w / 2, y - h - 46); ctx.lineTo(x + w + 10, y - h + 4);
    ctx.quadraticCurveTo(x + w / 2, y - h - 4, x - 10, y - h + 4); ctx.fill();
    for (let j = 0; j < 2; j++) {
      const wx = x + 11 + j * (w - 39), wy = y - h + 15;
      xmasGlow(ctx, wx + 8, wy + 10, 26, '#ffca86', 0.5);
      xmasPanel(ctx, wx, wy, 16, 22, 4, XMAS.gold);
      ctx.fillStyle = '#bc8e6b'; ctx.fillRect(wx + 7, wy, 2, 22);
    }
  }
  for (let i = 0; i < 17; i++) {
    const x = (i - 8) * 45, y = 112 + R(i, 669) * 62, h = 50 + R(i, 668) * 115;
    if (Math.abs(x) < 235) continue;
    for (let tier = 0; tier < 3; tier++) {
      const w = h * (0.25 - tier * 0.05), tip = y - h * (0.51 + tier * 0.23);
      ctx.fillStyle = ['#2f616c', '#458e91', '#a1d8da'][tier];
      ctx.beginPath(); ctx.moveTo(x, tip); ctx.lineTo(x + w, tip + h * 0.56);
      ctx.quadraticCurveTo(x, tip + h * 0.67, x - w, tip + h * 0.56); ctx.fill();
    }
  }
  ctx.fillStyle = '#e1e8f1'; ctx.beginPath(); ctx.moveTo(-r, 124);
  ctx.quadraticCurveTo(10, 63, r, 153); ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.fill();
  return (globeTown = c);
}
function xmasGlobeGlass() {
  if (globeGlass) return globeGlass;
  const r = GLOBE.r, c = mk(r * 2 + 12, r * 2 + 12), ctx = c.getContext('2d');
  ctx.translate(r + 6, r + 6);
  const edge = ctx.createRadialGradient(-32, -64, r * 0.64, 0, 0, r);
  edge.addColorStop(0, '#cbeaff00'); edge.addColorStop(0.78, '#cbeaff18'); edge.addColorStop(1, '#e2f1ffc7');
  xmasDisc(ctx, 0, 0, r, edge);
  ctx.strokeStyle = '#e9f2f9b8'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  ctx.lineCap = 'round'; ctx.lineWidth = 14; ctx.beginPath();
  ctx.arc(0, 0, r - 24, 3.43, 4.14); ctx.stroke();
  ctx.strokeStyle = '#e9f2f966'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, r - 25, 0.31, 0.76); ctx.stroke();
  return (globeGlass = c);
}
function xmasGlobeSwirl(ctx, t, power) {
  ctx.fillStyle = '#f2f8ff'; ctx.beginPath();
  for (let i = 0; i < 278; i++) {
    const depth = 0.35 + R(i, 670) * 0.72, speed = 19 + 58 * depth;
    const a = R(i, 671) * 7 + (t - GLOBE_T.shake) * (1.25 + power * 5);
    const x = (R(i, 672) - 0.5) * 820 + Math.cos(a) * power * 245;
    const y = ((R(i, 673) * 780 + t * speed) % 780) - 390 + Math.sin(a) * power * 174;
    const r = 1.5 + 3.3 * depth;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}
function xmasGlobeCrystals(ctx, t, x, y) {
  if (!globeFlake) {
    globeFlake = mk(100, 100);
    const c = globeFlake.getContext('2d');
    c.translate(50, 50); c.strokeStyle = '#e9faff'; c.lineWidth = 3.4; c.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -43);
      for (const d of [-1, 1]) {
        c.moveTo(0, -19); c.lineTo(d * 13, -31);
        c.moveTo(0, -31); c.lineTo(d * 8, -39);
      }
      c.stroke();
    }
  }
  const d = t - GLOBE_T.boom;
  if (d <= 0 || d >= 3.8) return;
  for (let i = 0; i < 83; i++) {
    const angle = R(i, 681) * Math.PI * 2, drift = R(i, 682);
    const radius = (255 + drift * 1710) * eo(lin(d, 0, 2.3));
    const px = x + Math.cos(angle) * radius + d * (drift - 0.5) * 70;
    const py = y + Math.sin(angle) * radius * 0.65 + d * d * 29;
    const size = (24 + R(i, 684) * 92) * (0.55 + lin(d, 0, 0.8) * 0.45);
    if (px < -size || px > W + size || py < -size || py > H + size) continue;
    ctx.save(); ctx.globalAlpha *= (1 - lin(d, 0.95, 3.8)) * 0.91;
    ctx.translate(px, py); ctx.rotate(angle + d * (drift - 0.5) * 5);
    ctx.drawImage(globeFlake, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
}
function xmasGlobeScene(ctx, t) {
  const T = GLOBE_T, B = T.boom, { y, r } = GLOBE;
  const x = GLOBE.x + 330 * (1 - eo(lin(t, 2.82, 4.22)));
  ctx.save(); ctx.globalAlpha *= eo(lin(t, 0, 0.31));
  xmasCamera(ctx, t, B);
  ctx.drawImage(xmasGlobeBackdrop(), 0, 0);
  xmasSnow(ctx, t, 0, 0, W, H, 124, 72);
  const fall = lin(t, T.drop, T.hit), after = Math.max(0, t - T.hit);
  const bounce = Math.abs(Math.sin(after * 9.5)) * 191 * Math.exp(-after * 3.5);
  const swing = eo(lin(t, T.shake, T.shake + 0.34)) * (1 - 0.86 * eo(lin(t, 3.52, 4.9)));
  const pressure = 0.88 * eo(lin(t, 5.22, B)) * (1 - eo(lin(t, B, B + 0.68)));
  const k = eo5(lin(t, T.card, T.card + 0.7)), dy = mixv(-930, 0, fall * fall) - bounce;
  const dx = Math.sin(t * 17) * swing * 33;
  if (t < B) xmasRayFan(ctx, x, y, t, '#b7eeff', 0.06 + pressure * 0.15);
  sparkleField(ctx, t, 36, 40, 20, W - 65, 830, 0.42 * ctx.globalAlpha, ['#ddfaff', '#ffd1a2']);
  const angle = Math.sin(t * 13.6) * (swing + pressure * 0.38) * 0.13;
  const squash = Math.exp(-after * 20) * lin(t, T.hit, T.hit + 0.035) * 0.16;
  shakeAt(ctx, t, t < T.hit ? 0 : Math.exp(-after * 11) * 31);
  xmasGlow(ctx, x, 940, 410, '#212038', fall * 0.95);
  ringBurst(ctx, x, 929, t - T.hit, { r0: 220, r1: 730, sq: 0.27, dur: 0.67, col: '#d5f3ff' });
  ctx.save(); ctx.translate(x + dx, y + dy + squash * 380); ctx.rotate(angle);
  ctx.scale(1 + squash * 0.42, 1 - squash);
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
  ctx.drawImage(xmasGlobeTown(), -r, -r);
  xmasGlobeSwirl(ctx, t, swing + pressure + 0.37 * (1 - lin(t, T.hit, T.hit + 0.5)) * fall);
  ctx.restore();
  const glass = xmasGlobeGlass();
  ctx.drawImage(glass, -glass.width / 2, -glass.height / 2);
  xmasGlow(ctx, -170, -240, 152, '#c7f6ff', 0.32 + 0.28 * Math.sin(t * 3.2) + pressure * 0.45);
  ctx.restore();
  ctx.save(); ctx.translate(x + dx, dy);
  const wood = xmasGradient(ctx, 0, 777, 0, 982, '#f7aa69', '#512744');
  xmasPanel(ctx, -365, 794, 730, 176, 59, wood, '#ffe3a7');
  xmasPanel(ctx, -386, 914, 772, 68, 26, '#7b3850', '#e8b37a');
  xmasPanel(ctx, -312, 804, 624, 92, 36, '#783f4d', '#c18a64');
  for (let i = -3; i <= 3; i++) {
    star4(ctx, i * 78, 850, i ? 16 : 29, XMAS.gold, ctx.globalAlpha);
  }
  ctx.restore();
  xmasImpact(ctx, t, B, x, y, '#b7eeff', 675);
  xmasGlobeCrystals(ctx, t, x, y);
  if (k > 0) {
    ctx.save(); ctx.translate(1052, mixv(872, 736, k)); ctx.scale(k, k);
    xmasMessage(ctx, 0, 0, 765, 344, '#d9ab82', '#fff5e6');
    xmasRibbon(ctx, 0, -194, 620);
    ctx.restore();
  }
  xmasCast(ctx, t, T.cast, '#a8e3ff');
  xmasTitle(ctx, t, B + 0.14, 1046, 185, 1136);
  xmasAmount(ctx, t, B + 0.28, T.amount, 1044, 415, 144, 740, ['#d5faff', '#a3d5ff'],
    (i) => [x + (R(i, 678) - 0.15) * 1450, y + (R(i, 679) - 0.5) * 820]);
  xmasFinaleAir(ctx, t, B, '#d7f4ff');
  ctx.restore();
}
VARS.d5[10] = { name: '雪花水晶球', dur: GLOBE_T.dur, fn: (ctx, t) => xmasD5(ctx, t, xmasGlobeScene) };
