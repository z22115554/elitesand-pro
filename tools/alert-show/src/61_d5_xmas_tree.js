// The spiral lights the ornaments from the bottom up before reaching the star.
const TREE_T = { intro: 0.42, tag: 3.45, cast: 6.42, boom: 6.25, amount: 7.4, dur: 13 };
const TREE_CUES = [1.22, 2.26, 3.3, 4.34, 5.38];
const TREE_TOP = { x: 544, y: 180 };
const TREE_ORN = [[398, 767], [674, 746], [518, 659], [752, 630], [383, 568], [629, 500], [488, 439], [580, 366], [532, 294]];
const TREE_LAMPS = Array.from({ length: 110 }, (_, i) => {
  const u = i / 109, theta = u * Math.PI * 10;
  return [TREE_TOP.x + Math.cos(theta) * (310 - u * 290), 817 - u * 598 + Math.sin(theta) * 29 * (1 - u)];
});
let treeRoom;
function xmasTreeRoom() {
  if (treeRoom) return treeRoom;
  const c = mk(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = xmasGradient(ctx, 0, 0, W, 930, '#211226', '#944844'); ctx.fillRect(0, 0, W, H);
  xmasGlow(ctx, 690, 550, 910, '#e39b6a', 0.48);
  for (let i = 0; i < 19; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff07' : '#301e3b34'; ctx.fillRect(24 + i * 110, 0, 13, 925);
  }
  xmasPanel(ctx, 1010, 82, 720, 750, 135, '#825766', '#b98478');
  xmasPanel(ctx, 1035, 105, 670, 704, 124, xmasGradient(ctx, 0, 107, 0, 830, '#17243e', '#455374'));
  ctx.fillStyle = '#8292ac'; ctx.beginPath(); ctx.moveTo(1037, 733); ctx.quadraticCurveTo(1320, 608, 1703, 735);
  ctx.lineTo(1703, 767); ctx.quadraticCurveTo(1670, 807, 1600, 807);
  ctx.lineTo(1140, 807); ctx.quadraticCurveTo(1070, 807, 1037, 767); ctx.fill();
  ctx.fillStyle = xmasGradient(ctx, 0, 900, 0, H, '#603f49', '#34273b'); ctx.fillRect(0, 900, W, 180);
  ctx.fillStyle = '#9f6d66'; ctx.fillRect(0, 897, W, 9);
  ctx.fillStyle = '#aa7764'; ctx.beginPath(); ctx.ellipse(548, 952, 430, 71, 0, 0, 7); ctx.fill();
  xmasPanel(ctx, 492, 752, 104, 177, 18, '#70453f', '#ba8b6a');
  for (let i = 0; i < 5; i++) {
    const y = 819 - i * 140, w = 371 - i * 69, height = 282 - i * 50;
    ctx.fillStyle = xmasGradient(ctx, 310, y - height, 790, y + 65, '#358870', '#072d35');
    ctx.beginPath(); ctx.moveTo(544, y - height);
    ctx.bezierCurveTo(544 - w * 0.18, y - 128, 544 - w * 0.64, y - 42, 544 - w, y);
    ctx.bezierCurveTo(544 - w * 0.54, y + 65, 544 + w * 0.51, y + 67, 544 + w, y);
    ctx.bezierCurveTo(544 + w * 0.58, y - 49, 544 + w * 0.27, y - 127, 544, y - height);
    ctx.fill();
    ctx.strokeStyle = '#c8e4aa85'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(544 - w * 0.88, y + 5); ctx.quadraticCurveTo(544, y + 64, 544 + w * 0.86, y + 5); ctx.stroke();
  }
  for (let i = 0; i < 1350; i++) {
    const y = 220 + R(i, 648) * 623, w = (y - 160) * 0.49;
    const x = 544 + (R(i, 649) * 2 - 1) * w;
    ctx.strokeStyle = i % 3 ? '#94caa06b' : '#102c30';
    ctx.lineWidth = 1 + R(i, 650) * 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + (x - 544) * 0.082, y + 4 + R(i, 651) * 15); ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const y = 771 - i * 141, w = 297 - i * 64;
    ctx.strokeStyle = '#9f592f'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(544 - w, y - 26); ctx.bezierCurveTo(544 - w * 0.3, y + 98, 544 + w * 0.48, y + 43, 544 + w, y - 4);
    ctx.stroke(); ctx.strokeStyle = '#ffcf7b'; ctx.lineWidth = 6; ctx.stroke();
  }
  ctx.strokeStyle = '#c59655'; ctx.lineWidth = 4; ctx.beginPath();
  TREE_LAMPS.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
  ctx.stroke();
  return (treeRoom = c);
}
function xmasTreeStar(ctx, glow) {
  const { x, y } = TREE_TOP;
  xmasGlow(ctx, x, y, 212, '#ffefba', glow);
  ctx.fillStyle = glow > 0 ? XMAS.cream : '#a67d61'; ctx.strokeStyle = '#f0c586'; ctx.lineWidth = 3; ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 5 - 0.5) * Math.PI, r = i % 2 ? 25 : 56;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  if (glow > 0) {
    ctx.strokeStyle = '#fff1ab'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * 0.4 - 0.5) * Math.PI;
      ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 52, y + Math.sin(a) * 52);
    }
    ctx.stroke();
  }
}
function xmasTreeScene(ctx, t) {
  const T = TREE_T, B = T.boom;
  ctx.save(); ctx.globalAlpha *= eo(lin(t, 0, T.intro));
  xmasCamera(ctx, t, B);
  ctx.fillStyle = '#3d2331'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(-181, -113); ctx.scale(1.15, 1.17);
  ctx.drawImage(xmasTreeRoom(), 0, 0);
  ctx.save(); ctx.beginPath(); ctx.roundRect(1035, 105, 670, 704, 124); ctx.clip();
  xmasSnow(ctx, t, 1036, 106, 668, 685, 74, 96);
  ctx.restore();
  ctx.fillStyle = '#a16e6c'; ctx.fillRect(1361, 107, 15, 703); ctx.fillRect(1035, 369, 670, 12);
  for (let i = 0; i < TREE_LAMPS.length; i++) {
    const [x, y] = TREE_LAMPS[i], cue = TREE_CUES[Math.floor(i / 22)];
    const dt = t - cue - (i % 22) * 0.017;
    const col = ['#ffd778', '#ff8a8b', '#afffd0', '#fff6df'][i % 4];
    const flicker = dt < 0 ? 0 : 0.6 + Math.sin(t * 5.3 + i * 0.48) * 0.24 + 0.55 * Math.exp(-dt * 7);
    if (flicker > 0) xmasGlow(ctx, x, y, 31 + 13 * flicker, col, flicker);
    xmasDisc(ctx, x, y, 3.4 + flicker * 2.2, flicker ? col : '#769384');
  }
  TREE_ORN.forEach(([x, y], i) => {
    const cue = TREE_CUES[Math.floor(i / 2)], k = eo(lin(t, cue, cue + 0.34));
    if (k > 0) xmasGlow(ctx, x, y, 75, '#ffc08f', k * (0.67 + Math.sin(t * 4 + i) * 0.23));
    ctx.save(); ctx.globalAlpha *= 0.55 + k * 0.45;
    if (xmasBauble) drawImg(ctx, xmasBauble, x, y, 90 + Math.sin(t * 2 + i) * 3, Math.sin(t * 2.3 + i) * 0.22, ctx.globalAlpha);
    else xmasDisc(ctx, x, y, 27, XMAS.red);
    ctx.restore();
  });
  for (let i = 0; i < 9; i++) if (xmasGift) {
    drawImg(ctx, xmasGift, 198 + i * 82, 926 + Math.sin(i * 0.76) * 27, 81 + R(i, 685) * 56, Math.sin(i) * 0.18, ctx.globalAlpha);
  }
  const charge = 0.36 * eo(lin(t, 5.86, B));
  const star = t >= B ? 0.67 + Math.sin(t * 3.5) * 0.17 + 0.25 * Math.exp(-(t - B) * 4) : charge;
  xmasTreeStar(ctx, star);
  ctx.restore();
  const sx = TREE_TOP.x * 1.15 - 181, sy = TREE_TOP.y * 1.17 - 113;
  xmasImpact(ctx, t, B, sx, sy, '#ffdf91', 652);
  for (let i = 0; i < TREE_CUES.length; i++) {
    const [x, y] = TREE_LAMPS[i * 22 + 10];
    const d = t - TREE_CUES[i];
    ringBurst(ctx, x * 1.15 - 181, y * 1.17 - 113, d, { r0: 25, r1: 230, sq: 0.48, dur: 0.55, w: 12, col: XMAS.gold });
  }
  const tag = eo5(lin(t, T.tag, T.tag + 0.64));
  if (tag > 0) {
    const y = mixv(555, 741, tag);
    ctx.strokeStyle = '#ecc480'; ctx.lineWidth = 7; ctx.beginPath();
    ctx.moveTo(704, 492); ctx.quadraticCurveTo(775, 487, 826, y - 137); ctx.stroke();
    ctx.save(); ctx.translate(1055, y); ctx.rotate((1 - tag) * -0.13); ctx.scale(tag, tag);
    xmasMessage(ctx, 0, 0, 768, 342, '#d7aa66');
    xmasRibbon(ctx, 0, -192, 621); ctx.restore();
  }
  xmasCast(ctx, t, T.cast, '#ffe0a1');
  xmasTitle(ctx, t, B + 0.13, 1040, 181, 1080);
  xmasAmount(ctx, t, B + 0.27, T.amount, 1041, 406, 143, 730, ['#fff4b8', '#ffba5e'],
    (i) => [sx + (R(i, 653) - 0.15) * 1550, sy + R(i, 654) * 990]);
  xmasFinaleAir(ctx, t, B, '#ffe6a6');
  ctx.restore();
}
VARS.d5[9] = { name: '\u8056誕樹點燈', dur: TREE_T.dur, fn: (ctx, t) => xmasD5(ctx, t, xmasTreeScene) };
