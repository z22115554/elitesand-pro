
// ======================= 斗內 d5・主題 5「必殺一擊」（2026-11-26） =======================
// 少年漫畫的三格分鏡（原創畫面，不模仿任何作品）：
//   A 格（左上大格）蓄力：黑白網點的角色、集中線、「轟轟轟」，左邊對話泡泡＝留言
//   B 格（右上）斬擊：斜向速度線、一道刀光、「斬！」，下方旁白框＝「某某的必殺斗內！」
//   C 格（下方長條）眼神特寫：眼睛一閃
// 爆開：分格裂開碎掉 → 滿版集中線＋超大擬聲字，金額像傷害數字爆出來（會心一擊），角色換成彩色衝進來，標題砸下。
const MG_T = { pA: 0.3, bub: 0.7, type0: 0.95, type1: 3.5, pB: 1.7, slash: 3.55, pC: 4.0, glint: 4.95, crack: 5.75, boom: 6.2, dur: 13.0 };
const MG_A = { x: 40, y: 40, w: 1140, h: 580 }, MG_B = { x: 1200, y: 40, w: 680, h: 580 }, MG_C = { x: 40, y: 640, w: 1840, h: 400 };
let _mgTone = null;
function mgTone() { if (_mgTone) return _mgTone; const c = mk(12, 12), x = c.getContext('2d'); x.fillStyle = '#000'; x.beginPath(); x.arc(6, 6, 2.6, 0, Math.PI * 2); x.fill(); return (_mgTone = c); }
function mgToneFill(ctx, x, y, w, h, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = ctx.createPattern(mgTone(), 'repeat'); ctx.fillRect(x, y, w, h); ctx.restore(); }
function mgFocus(ctx, cx, cy, n, r0, t, col = '#000', seed = 1, a = 1) {   // 集中線：從外往中心的黑色細長三角形（每 1/12 秒換一次）
  const f = Math.floor(t * 12); ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = col;
  for (let i = 0; i < n; i++) { const ang = (i + R(i + f * 7, seed) * 0.8) / n * Math.PI * 2, w = 0.004 + R(i + f * 3, seed + 1) * 0.012, rr = r0 * (0.75 + R(i + f * 5, seed + 2) * 0.6);
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); ctx.lineTo(cx + Math.cos(ang - w) * 2600, cy + Math.sin(ang - w) * 2600); ctx.lineTo(cx + Math.cos(ang + w) * 2600, cy + Math.sin(ang + w) * 2600); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function mgSpeed(ctx, x, y, w, h, ang, t, col = '#000', n = 40, seed = 3) {   // 平行速度線
  const f = Math.floor(t * 12); ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(ang); ctx.fillStyle = col; const L = Math.hypot(w, h);
  for (let i = 0; i < n; i++) { const yy = (R(i, seed) - 0.5) * L, len = L * (0.3 + R(i + f, seed + 1) * 0.7), xx = (R(i + f * 9, seed + 2) - 0.5) * L; ctx.fillRect(xx - len / 2, yy, len, 1.5 + R(i, seed + 3) * 5); }
  ctx.restore();
}
function mgSfx(ctx, txt, x, y, px, rot, k, o = {}) {   // 擬聲字：黑邊＋白邊＋填色，砸進來（筆畫多的字描邊要細，不然字裡的空隙會被塗滿，看不出是什麼字）
  if (k <= 0) return; const s = slamK(k, o.big ?? 2.2) * (o.s ?? 1); ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.globalAlpha *= clamp(k * 3);
  ctx.font = nwFont(px); const fw = ctx.measureText(txt).width, fs = Math.min(1, (o.maxW ?? 1e9) / fw); ctx.scale(fs, fs);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000'; ctx.lineWidth = px * (o.bk ?? 0.2); ctx.strokeText(txt, 0, 0); if ((o.wh ?? 0.08) > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = px * (o.wh ?? 0.08); ctx.strokeText(txt, 0, 0); }
  if (o.grad) { const gg = ctx.createLinearGradient(0, -px / 2, 0, px / 2); gg.addColorStop(0, o.grad[0]); gg.addColorStop(1, o.grad[1]); ctx.fillStyle = gg; } else ctx.fillStyle = o.fill || '#000';
  ctx.fillText(txt, 0, 0); ctx.restore();
}
function mgGirl(ctx, img, gx, gy, gh, rot = 0) {   // 畫角色並登記臉（給版面檢查用）
  drawImg(ctx, img, gx, gy, gh, rot);
  if (DBG.on && GIRL) { const w = GIRL.width * gh / GIRL.height, fx = gx - w / 2 + FACE.x * w, fy = gy - gh / 2 + FACE.y * gh, r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
}
function mgPanel(ctx, P_, k, draw) {   // 一格：白底、內容裁在格子裡、黑框
  if (k <= 0) return; const s = 1 + (1 - eo5(k)) * 0.06;
  ctx.save(); ctx.translate(P_.x + P_.w / 2, P_.y + P_.h / 2); ctx.scale(s, s); ctx.translate(-(P_.x + P_.w / 2), -(P_.y + P_.h / 2)); ctx.globalAlpha *= clamp(k * 2.5);
  ctx.save(); ctx.beginPath(); ctx.rect(P_.x, P_.y, P_.w, P_.h); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(P_.x, P_.y, P_.w, P_.h); draw(); ctx.restore();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 9; ctx.strokeRect(P_.x, P_.y, P_.w, P_.h); ctx.restore();
}
function mgBubble(ctx, x, y, w, h, tx, ty, k) {   // 對話泡泡（圓角＋尖角）
  if (k <= 0) return; const s = k < 1 ? eback(k, 1.8) : 1; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.translate(-x, -y); ctx.globalAlpha *= clamp(k * 3);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w * 0.24, y + h * 0.3); ctx.lineTo(tx, ty); ctx.lineTo(x + w * 0.36, y + h * 0.18); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, y, w / 2 - 4, h / 2 - 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function mgNarr(ctx, txt, x, y, maxW, px, k, box) {   // 旁白框（白底黑框方塊）
  if (k <= 0) return; ctx.save(); ctx.globalAlpha *= clamp(k * 3); ctx.font = nwFont(px); const fw = ctx.measureText(txt).width, s = Math.min(1, maxW / fw), w = fw * s + 50, h = px * s + 34;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.fillRect(x - w / 2, y - h / 2, w, h); ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  nwFitDraw(ctx, txt, txt, x, y, maxW, nwFont(px), '#000', 'center', k >= 1 ? box : null); ctx.restore();
}
function mgMsg(ctx, x, y, w, h, rev, ok) {   // 泡泡裡的留言（黑字）
  if (P.msg) drawMsg(ctx, P.msg, x, y, w, h, { max: 46, min: 20, fill: '#000', reveal: rev, box: ok });
  else { const tk = clamp(rev / 6); ctx.save(); ctx.globalAlpha *= tk; nwFitDraw(ctx, LX('thanks'), LX('thanks'), x, y, w, nwFont(56), '#000', 'center', ok && tk >= 1 ? 'msg' : null); ctx.restore(); }
}
function mgShards(ctx, q) {   // 分格碎片往外飛
  if (q < 0 || q > 1.0) return; ctx.save(); ctx.globalAlpha *= 1 - lin(q, 0.5, 1.0);
  for (let i = 0; i < 26; i++) { const sx = R(i, 111) * W, sy = R(i, 112) * H, a = Math.atan2(sy - CY, sx - CX), v = 900 + R(i, 113) * 1400, x = sx + Math.cos(a) * v * q, y = sy + Math.sin(a) * v * q + 600 * q * q, s = 60 + R(i, 114) * 140;
    ctx.save(); ctx.translate(x, y); ctx.rotate(R(i, 115) * 6 + q * (R(i, 116) - 0.5) * 12); ctx.fillStyle = i % 3 ? '#fff' : '#111'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-s / 2, -s * 0.3); ctx.lineTo(s * 0.5, -s * 0.45); ctx.lineTo(s * 0.2, s * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ctx.restore();
}
function v2MgPre(ctx, t) {
  const T = MG_T, pk = decay(t, [[T.pA, 0.3], [T.slash, 0.8], [T.pC, 0.3], [T.glint, 0.4]], 11), crack = lin(t, T.crack, T.boom), n = msgLen() || 6;
  ctx.save(); ctx.fillStyle = '#f4f1e8'; ctx.fillRect(-80, -80, W + 160, H + 160);   // 漫畫紙
  camV2(ctx, CX, CY, 1 + pk * 0.02 + crack * 0.03); shakeAt(ctx, t, pk * 14 + crack * 18);
  // A 格：蓄力
  mgPanel(ctx, MG_A, lin(t, T.pA, T.pA + 0.3), () => {
    mgToneFill(ctx, MG_A.x, MG_A.y, MG_A.w, MG_A.h, 0.35);
    if (GIRL) { const gh = 1500, gx = 940, gy = MG_A.y + 70 + gh / 2 + Math.sin(t * 30) * 2 * lin(t, 2.0, T.crack); const [fx, fy] = facePos(gx, gy, gh);
      mgFocus(ctx, fx, fy, 90, 250, t, '#000', 5, 0.9); mgGirl(ctx, GIRL_BW, gx, gy, gh, -0.02); }
    const sf = Array.from(LX('mgSfx1')), spx = Math.min(104, 420 / sf.length);   // 直排，一個字一個字蹦出來（字多就縮小）
    for (let i = 0; i < sf.length; i++) mgSfx(ctx, sf[i], 1085 - i * 8 * spx / 104, 150 + i * spx * 1.25, spx, 0.12, lin(t, 1.3 + i * 0.75 / sf.length, 1.5 + i * 0.75 / sf.length), { fill: '#000', bk: 0.12, wh: 0.07 });
  });
  // A 格的對話泡泡（留言）—— 畫在格子外層，尖角指向角色
  mgBubble(ctx, 400, 330, 660, 450, 700, 470, lin(t, T.bub, T.bub + 0.25));
  if (t >= T.bub) mgMsg(ctx, 400, 330, 470, 290, n * lin(t, T.type0, T.type1), t >= T.bub + 0.25);
  // B 格：斬擊
  mgPanel(ctx, MG_B, lin(t, T.pB, T.pB + 0.3), () => {
    ctx.fillStyle = '#111'; ctx.fillRect(MG_B.x, MG_B.y, MG_B.w, MG_B.h); mgSpeed(ctx, MG_B.x, MG_B.y, MG_B.w, MG_B.h, -0.6, t, '#fff', 46, 7);
    const q = lin(t, T.slash - 0.08, T.slash + 0.12); if (q > 0) {   // 刀光：一道白色彎弧掃過
      ctx.save(); ctx.translate(MG_B.x + MG_B.w / 2, MG_B.y + MG_B.h / 2 - 30); ctx.rotate(-0.55); const a1 = -Math.PI * 0.95 + Math.PI * 0.9 * eo(q);
      ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.shadowColor = '#9fd8ff'; ctx.shadowBlur = 30; ctx.lineWidth = 28 * (1 - lin(t, T.slash + 0.3, T.slash + 1.2) * 0.7); ctx.beginPath(); ctx.arc(0, 160, 420, -Math.PI * 0.95, a1); ctx.stroke(); ctx.restore(); }
    mgSfx(ctx, LX('mgSfx2'), MG_B.x + MG_B.w / 2 + 20, MG_B.y + 230, 170, -0.12, lin(t, T.slash + 0.02, T.slash + 0.18), { fill: '#fff', maxW: MG_B.w - 80, bk: 0.05, wh: 0 });
  });
  mgNarr(ctx, LX('mgAtk', P.name), MG_B.x + MG_B.w / 2, MG_B.y + MG_B.h - 70, MG_B.w - 90, 46, lin(t, T.slash + 0.3, T.slash + 0.5), 'atk');
  // C 格：眼神特寫
  mgPanel(ctx, MG_C, lin(t, T.pC, T.pC + 0.3), () => {
    ctx.fillStyle = '#222'; ctx.fillRect(MG_C.x, MG_C.y, MG_C.w, MG_C.h); mgSpeed(ctx, MG_C.x, MG_C.y, MG_C.w, MG_C.h, 0, t, 'rgba(255,255,255,0.5)', 36, 9);
    if (GIRL) { const gh = 5200, w = GIRL.width * gh / GIRL.height, ex = FACE.x * w - w / 2, ey = (FACE.y - 0.014) * gh - gh / 2, zx = 1 + lin(t, T.pC, T.boom) * 0.08;
      ctx.save(); ctx.translate(960, MG_C.y + MG_C.h / 2); ctx.scale(zx, zx); drawImg(ctx, GIRL_BW, -ex, -ey, gh, 0); ctx.restore(); }
    const g = lin(t, T.glint, T.glint + 0.35); if (g > 0 && g < 1) { const s = Math.sin(g * Math.PI) * 220; ctx.save(); ctx.translate(1060, MG_C.y + 170); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#fff'; ctx.drawImage(glowDot(), -s, -s, s * 2, s * 2); ctx.fillRect(-s * 1.4, -3, s * 2.8, 6); ctx.fillRect(-3, -s, 6, s * 2); ctx.restore(); }
  });
  // 爆開前：分格裂開
  if (crack > 0) { ctx.save(); ctx.strokeStyle = '#000'; ctx.lineWidth = 5; for (let i = 0; i < 9; i++) { const k = lin(crack, i / 12, i / 12 + 0.4); if (k <= 0) continue; let x = R(i, 121) * W, y = R(i, 122) * H; ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 6 * k; j++) { x += (R(i * 9 + j, 123) - 0.5) * 220; y += (R(i * 9 + j, 124) - 0.5) * 220; ctx.lineTo(x, y); } ctx.stroke(); } ctx.restore(); }
  ctx.restore();
}
function v2MgFin(ctx, m, t) {
  const hits = [[0, 1.0], [0.18, 0.8], [0.45, 0.6]]; for (let b = 0.9; b < 7; b += 0.5) hits.push([b, 0.15]);
  const pk = decay(m, hits, 11);
  ctx.save(); camV2(ctx, CX, CY, 1.01 + pk * 0.04); shakeAt(ctx, t, 2 + pk * 26);
  ctx.fillStyle = '#fff8ec'; ctx.fillRect(-80, -80, W + 160, H + 160);
  const hg = ctx.createRadialGradient(1250, 430, 50, 1250, 430, 1100); hg.addColorStop(0, 'rgba(255,220,60,0.9)'); hg.addColorStop(0.45, 'rgba(255,90,40,0.55)'); hg.addColorStop(1, 'rgba(255,90,40,0)'); ctx.fillStyle = hg; ctx.fillRect(-80, -80, W + 160, H + 160);
  mgToneFill(ctx, -80, -80, W + 160, H + 160, 0.18);
  mgFocus(ctx, 1250, 430, 120, 380, t, '#000', 13, 0.85);
  // 滿版擬聲字：一開始蓋滿畫面，0.8 秒後退成背景
  const bgk = lin(m, 0.6, 1.1); ctx.save(); ctx.globalAlpha *= 1 - bgk * 0.78; mgSfx(ctx, LX('mgSfx3'), 1060 - bgk * 0, 520, 420, -0.1, lin(m, 0, 0.12), { grad: ['#ffe14a', '#ff3b1a'], bk: 0.07, wh: 0.035, maxW: 1900, s: 1.1 - bgk * 0.1, big: 1.6 }); ctx.restore();
  // 角色（彩色）從左衝進來，帶殘影
  const gk = lin(m, 0.3, 0.6); if (gk > 0 && GIRL) { const e = eo5(gk), gh = 1260 * (1 + pk * 0.02), gx = 440 - (1 - e) * 900, gy = 150 + gh / 2 + Math.sin(t * 2.2) * 6;
    if (gk < 1) for (let i = 1; i <= 4; i++) drawImg(ctx, silC(GIRL_SIL, '#ff7a1a'), gx - i * 90 * (1 - gk), gy, gh, -0.04, 0.3);
    girlV2(ctx, gx, gy, gh, t, { rot: -0.04 }); }
  // 會心一擊＋傷害數字（金額）
  const ck = lin(m, 0.45, 0.6); if (ck > 0) mgSfx(ctx, LX('mgCrit'), 1250, 395, 64, -0.06, ck, { grad: ['#ffffff', '#ffe14a'], maxW: 700, bk: 0.14, wh: 0.06 });
  const ak = lin(m, 0.18, 0.36); if (ak > 0) { const jit = (1 - lin(m, 0.36, 0.9)) * 10; ctx.save(); ctx.translate((R(Math.floor(t * 30), 131) - 0.5) * jit, (R(Math.floor(t * 30), 132) - 0.5) * jit);
    mgSfx(ctx, P.amountText, 1250, 520, 170, -0.06, ak, { grad: ['#fff36a', '#ff2a1a'], maxW: 860, big: 2.8 }); ctx.restore();
    if (ak >= 1) { ctx.save(); ctx.font = nwFont(170); const fw = Math.min(860, ctx.measureText(P.amountText).width); ctx.restore(); dbgBoxC(ctx, 'text', 'amount', 1250, 520, fw, 150, -0.06); } }
  for (let i = 0; i < 8; i++) { const q = m - 0.25 - i * 0.06; if (q < 0 || q > 1.2) continue; const a = -Math.PI / 2 + (R(i, 141) - 0.5) * 2.4, d = 300 * eo(lin(q, 0, 0.6)); ctx.save(); ctx.globalAlpha *= 1 - lin(q, 0.6, 1.2);
    mgSfx(ctx, Array.from(P.amountText.replace(/[^0-9]/g, '') || '9')[i % Math.max(1, P.amountText.replace(/[^0-9]/g, '').length)], 1250 + Math.cos(a) * d * 1.6, 520 + Math.sin(a) * d, 70, (R(i, 142) - 0.5) * 0.8, 1, { grad: ['#fff36a', '#ff6a1a'] }); ctx.restore(); }
  if (m >= 0.18) slamFx(ctx, 1250, 520, m - 0.18);
  mgNarr(ctx, LX('mgAtk', P.name), 1250, 682, 820, 46, lin(m, 0.6, 0.75), 'atk');
  mgBubble(ctx, 1330, 890, 900, 250, 1000, 760, lin(m, 0.75, 0.95));
  if (m >= 0.75) mgMsg(ctx, 1330, 890, 690, 160, 999, m >= 0.95);
  if (m >= 0.0) heroTitle(ctx, t, 1250, 150, lin(m, 0.0, 0.2), { maxW: 1000, rot: -0.04, pk, depth: 16, s: 0.72 });
  ctx.restore();
  mgShards(ctx, m);
}
function v2MgD5(ctx, t) { runV2(ctx, t, { T: MG_T.boom, cutA: 0.9, exit: 0.55, exitKind: 'slice', pre: v2MgPre, fin: v2MgFin }); }
VARS.d5[5] = { name: '必殺一擊', fn: v2MgD5, dur: MG_T.dur };
