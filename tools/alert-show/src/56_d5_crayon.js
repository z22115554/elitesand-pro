
// ======================= 斗內 d5・主題 4「蠟筆塗鴉」（2026-11-26） =======================
// 一張筆記本紙滑上來，蠟筆一筆一筆寫出名字、金額（再圈起來），便利貼「啪」地貼上寫著留言，
// 角色變成貼紙貼在右邊，四周長出手繪星星、愛心、箭頭；蠟筆狂畫強調線 → 紅色「感謝」印章砸下、標題用彩色蠟筆寫在上面。
// 蠟筆質感：所有蠟筆筆畫先畫在一張圖層上，再用斜向的細紋「挖掉」一些（蠟筆在紙上的顆粒），
// 線條每 1/8 秒重新抖一次（手繪動畫的線條沸騰感）。
const CY_T = { name0: 0.6, name1: 1.7, amt0: 1.9, amt1: 2.85, circ0: 2.9, circ1: 3.4, note: 3.45, type0: 3.75, type1: 6.0, girl: 5.0, scrib: 6.55, boom: 7.2, dur: 13.0 };
const CY_COL = { blue: '#2f6fe0', red: '#ec3b2e', orange: '#ff8a12', yellow: '#f2b800', green: '#22a457', pink: '#ff4f93', purple: '#8a52e0' };
const CY_NAME = { x: 620, y: 330, w: 940, px: 124 }, CY_AMT = { x: 620, y: 540, w: 800, px: 150 }, CY_NOTE = { x: 600, y: 836, w: 860, h: 292, rot: -0.022 }, CY_STAMP = { x: 1290, y: 826, r: 150 };
const CY_TITLE = { x: 620, y: 150, w: 940, px: 150 }, CY_GIRL = { x: 1480, y: 560, h: 860 };
function cyFont(px) { return `700 ${px}px 'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'`; }
let _cyLayer = null, _cyGrain = null;
function cyGrain() {   // 蠟筆顆粒：斜向細紋（之後用 destination-out 從蠟筆圖層挖掉）
  if (_cyGrain) return _cyGrain; const c = mk(256, 256), x = c.getContext('2d'); x.lineCap = 'round';
  for (let i = 0; i < 1500; i++) { const px = R(i, 61) * 256, py = R(i, 62) * 256, l = 4 + R(i, 63) * 14, a = -0.55 + (R(i, 64) - 0.5) * 0.3;
    x.strokeStyle = `rgba(0,0,0,${0.25 + R(i, 65) * 0.6})`; x.lineWidth = 0.8 + R(i, 66) * 1.8; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  return (_cyGrain = c);
}
function cyLayer(ctx) { if (!_cyLayer) _cyLayer = mk(W, H); const x = _cyLayer.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.setTransform(ctx.getTransform()); return x; }
function cyFlush(ctx, lx, t) {
  lx.save(); lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'destination-out'; const b = Math.floor(t * 8);
  lx.translate((b % 3) * 7, (b % 2) * 5); lx.fillStyle = lx.createPattern(cyGrain(), 'repeat'); lx.fillRect(-20, -20, W + 40, H + 40); lx.restore();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(_cyLayer, 0, 0); ctx.restore();
}
// 蠟筆字：prog＝由左往右寫出來的比例；字邊抖幾份疊起來（蠟邊）
function cyText(lx, txt, x, y, maxW, px, col, prog, t, box) {
  if (prog <= 0 || !txt) return null; lx.save(); lx.font = cyFont(px); const fw = Math.max(1, lx.measureText(txt).width), s = Math.min(1, maxW / fw);
  lx.translate(x, y); lx.scale(s, s);
  if (prog < 1) { lx.beginPath(); lx.rect(-fw / 2 - 30, -px, fw * prog + 30, px * 2); lx.clip(); }
  lx.textAlign = 'center'; lx.textBaseline = 'middle'; lx.fillStyle = col; lx.strokeStyle = col; lx.lineWidth = px * 0.035; lx.lineJoin = 'round'; const b = Math.floor(t * 8);
  for (let k = 0; k < 3; k++) { lx.globalAlpha = k ? 0.45 : 1; const jx = (R(b, 70 + k) - 0.5) * 3.5, jy = (R(b, 80 + k) - 0.5) * 3.5; lx.fillText(txt, jx, jy); lx.strokeText(txt, jx, jy); }
  lx.restore();
  if (box && prog >= 1) dbgBox(lx, 'text', box, x - fw * s / 2, y - px * s * 0.55, x + fw * s / 2, y + px * s * 0.55);
  return { w: fw * s, s };
}
function cyCrayon(ctx, x, y, col, rot) {   // 正在寫字的那支蠟筆（筆尖在 x, y）
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(14, -6, 210, 34);
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(34, -14); ctx.lineTo(34, 14); ctx.closePath(); ctx.fill();
  ctx.fillRect(34, -14, 180, 28); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(70, -14, 120, 28);
  ctx.fillStyle = col; ctx.fillRect(78, -14, 6, 28); ctx.fillRect(176, -14, 6, 28); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(34, -12, 180, 6);
  ctx.restore();
}
// ---------- 手繪圖形（點列，畫的時候照比例畫前面幾點） ----------
function cyEdge(a, b, n, out) { for (let i = 0; i < n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); }
function cyStar(cx, cy, r, rot = 0) { const v = []; for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; v.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } const out = []; for (let i = 0; i < 10; i++) cyEdge(v[i], v[(i + 1) % 10], 5, out); out.push(v[0]); return out; }
function cyHeart(cx, cy, s) { const out = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2; out.push([cx + 16 * Math.pow(Math.sin(a), 3) * s / 16, cy - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * s / 16]); } return out; }
function cyArrow(x0, y0, x1, y1, bend) {
  const mx = (x0 + x1) / 2 - (y1 - y0) * bend, my = (y0 + y1) / 2 + (x1 - x0) * bend, out = [];
  for (let i = 0; i <= 30; i++) { const u = i / 30; out.push([(1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * mx + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * my + u * u * y1]); }
  const a = Math.atan2(y1 - my, x1 - mx), L = 34; cyEdge([x1, y1], [x1 - Math.cos(a - 0.5) * L, y1 - Math.sin(a - 0.5) * L], 4, out); cyEdge([x1 - Math.cos(a - 0.5) * L, y1 - Math.sin(a - 0.5) * L], [x1, y1], 4, out); cyEdge([x1, y1], [x1 - Math.cos(a + 0.5) * L, y1 - Math.sin(a + 0.5) * L], 4, out);
  return out;
}
function cyLoop(cx, cy, rx, ry, turns = 1.18, tilt = -0.06) { const out = []; for (let i = 0; i <= 80; i++) { const a = -2.4 + i / 80 * Math.PI * 2 * turns, k = 1 + 0.06 * Math.sin(i / 80 * 9); out.push([cx + Math.cos(a) * rx * k * Math.cos(tilt) - Math.sin(a) * ry * Math.sin(tilt), cy + Math.cos(a) * rx * Math.sin(tilt) + Math.sin(a) * ry * k]); } return out; }
function cyWave(x0, x1, y, amp) { const out = []; for (let i = 0; i <= 40; i++) { const u = i / 40; out.push([x0 + (x1 - x0) * u, y + Math.sin(u * Math.PI * 5) * amp]); } return out; }
function cySpiral(cx, cy, r) { const out = []; for (let i = 0; i <= 50; i++) { const u = i / 50, a = u * Math.PI * 5; out.push([cx + Math.cos(a) * r * u, cy + Math.sin(a) * r * u]); } return out; }
function cyPath(lx, pts, prog, col, lw, t, seed = 1) {
  if (prog <= 0) return; const n = Math.max(2, Math.ceil(pts.length * Math.min(1, prog))), b = Math.floor(t * 8);
  lx.save(); lx.strokeStyle = col; lx.lineWidth = lw; lx.lineCap = 'round'; lx.lineJoin = 'round'; lx.beginPath();
  for (let i = 0; i < n; i++) { const [x, y] = pts[i], jx = (R(i + b * 101, seed) - 0.5) * 3.2, jy = (R(i + b * 101, seed + 1) - 0.5) * 3.2; if (i) lx.lineTo(x + jx, y + jy); else lx.moveTo(x + jx, y + jy); }
  lx.stroke(); lx.restore();
}
// 平常就有的塗鴉（都在字的外面）；pop＝爆開後才冒出來、會一直跳
const CY_DOODLES = [
  { p: cyStar(1150, 118, 40, 0.2), t0: 1.0, d: 0.35, c: 'yellow', lw: 9 },
  { p: cyHeart(1150, 300, 40), t0: 1.45, d: 0.4, c: 'pink', lw: 9 },
  { p: cyStar(1838, 940, 52, -0.2), t0: 2.3, d: 0.35, c: 'orange', lw: 9 },
  { p: cyHeart(1842, 150, 46), t0: 2.6, d: 0.4, c: 'red', lw: 9 },
  { p: cyArrow(64, 690, 232, 560, -0.25), t0: 3.0, d: 0.35, c: 'green', lw: 9 },
  { p: cyArrow(1150, 690, 1010, 572, 0.25), t0: 3.2, d: 0.35, c: 'purple', lw: 9 },
  { p: cySpiral(96, 1000, 40), t0: 4.2, d: 0.4, c: 'blue', lw: 7 },
  { p: cyStar(1090, 1006, 34, 0.4), t0: 4.6, d: 0.3, c: 'pink', lw: 8 },
  { p: cyWave(1150, 1240, 70, 8), t0: 5.6, d: 0.3, c: 'orange', lw: 7 },
  { p: cyStar(92, 430, 36, 0.1), t0: 5.9, d: 0.3, c: 'blue', lw: 8 },
];
const CY_POPS = [[1170, 230, 'orange'], [70, 250, 'pink'], [1880, 560, 'yellow'], [1160, 470, 'green'], [60, 800, 'purple'], [1880, 760, 'blue']];
let _cyStamp = {};
function cyStampImg() {   // 「感謝」印章（每種語言一張；印泥有斑駁）
  const l = curLang(); if (_cyStamp[l]) return _cyStamp[l]; const S = 340, c = mk(S, S), x = c.getContext('2d'), r = S / 2 - 14;
  x.strokeStyle = '#d8141e'; x.fillStyle = '#d8141e'; x.lineWidth = 16; x.beginPath(); x.arc(S / 2, S / 2, r, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 5; x.beginPath(); x.arc(S / 2, S / 2, r - 22, 0, Math.PI * 2); x.stroke();
  const txt = LX('cyStamp'); x.font = nwFont(Array.from(txt).length > 3 ? 74 : 118); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, S / 2, S / 2 + 6, r * 1.55);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) { x.globalAlpha = 0.3 + R(i, 91) * 0.7; x.beginPath(); x.arc(R(i, 92) * S, R(i, 93) * S, 0.6 + R(i, 94) * 2.6, 0, Math.PI * 2); x.fill(); }
  for (let i = 0; i < 6; i++) { x.globalAlpha = 0.5; x.fillRect(R(i, 95) * S, R(i, 96) * S, 30 + R(i, 97) * 70, 3); }
  return (_cyStamp[l] = c);
}
function cyPage(ctx, t) {   // 筆記本紙（橫線、紅色邊線、活頁孔）
  const x0 = 30, y0 = 24, w = W - 60, h = H - 48;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x0 + 12, y0 + 16, w, h);
  ctx.fillStyle = '#fbf8ef'; ctx.fillRect(x0, y0, w, h);
  ctx.strokeStyle = 'rgba(120,165,225,0.45)'; ctx.lineWidth = 2; for (let y = y0 + 110; y < y0 + h - 16; y += 58) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(235,110,110,0.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0 + 150, y0); ctx.lineTo(x0 + 150, y0 + h); ctx.stroke();
  for (let y = y0 + 100; y < y0 + h - 40; y += 170) { ctx.fillStyle = '#d9d3c4'; ctx.beginPath(); ctx.arc(x0 + 62, y + 3, 19, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#4a4656'; ctx.beginPath(); ctx.arc(x0 + 60, y, 17, 0, Math.PI * 2); ctx.fill(); }
}
function cyNote(ctx, t, k, rev) {   // 便利貼（黃色、上面貼一段膠帶）＋留言
  if (k <= 0) return; const N = CY_NOTE, s = k < 1 ? slamK(k, 1.5, 1.3) : 1, ok = k >= 1;
  ctx.save(); ctx.translate(N.x, N.y); ctx.rotate(N.rot + (1 - eo5(k)) * 0.12); ctx.scale(s, s); ctx.globalAlpha *= clamp(k * 3);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(-N.w / 2 + 12, -N.h / 2 + 14, N.w, N.h);
  const ng = ctx.createLinearGradient(0, -N.h / 2, 0, N.h / 2); ng.addColorStop(0, '#fff3a0'); ng.addColorStop(1, '#ffe46a'); ctx.fillStyle = ng; ctx.fillRect(-N.w / 2, -N.h / 2, N.w, N.h);
  ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(-N.w / 2, -N.h / 2, N.w, 36);
  ctx.save(); ctx.rotate(-0.04); ctx.fillStyle = 'rgba(210,230,255,0.75)'; ctx.fillRect(-90, -N.h / 2 - 26, 180, 50); ctx.restore();
  if (P.msg) drawMsg(ctx, P.msg, 0, 16, N.w - 80, N.h - 84, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: '#3a3226', reveal: rev, box: ok });
  else { const tk = clamp(rev / 6); ctx.globalAlpha *= tk; ctx.font = cyFont(70); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#3a3226'; ctx.fillText(LX('thanks'), 0, 16, N.w - 100); if (ok && tk >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 16, Math.min(N.w - 100, ctx.measureText(LX('thanks')).width), 80); }
  ctx.restore();
}
function cyGirl(ctx, t, k, pk) {   // 角色貼紙（白色厚邊＋淡影子，斜斜貼上去）
  if (k <= 0 || !GIRL) return; const G = CY_GIRL, e = k < 1 ? eback(k, 1.4) : 1, rot = 0.035 - (1 - k) * 0.2, gh = G.h * e * (1 + pk * 0.015), gy = G.y + Math.sin(t * 2.0) * 4;
  ctx.save(); ctx.globalAlpha *= clamp(k * 3);
  drawImg(ctx, silC(GIRL_SIL, 'rgba(60,40,20,0.28)'), G.x + 12, gy + 16, gh, rot);
  outlineV2(ctx, GIRL_SIL, G.x, gy, gh, rot, '#ffffff', 16);
  girlV2(ctx, G.x, gy, gh, t, { rot, outline: false });
  ctx.restore();
}
function cyTitle(lx, t, q) {   // 標題：一個字一種蠟筆顏色，一個一個掉下來彈一下
  if (q <= 0) return; const T = CY_TITLE, txt = CFG.title, ch = Array.from(txt), cols = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];
  lx.save(); lx.font = cyFont(T.px); const fw = lx.measureText(txt).width, s = Math.min(1, T.w / fw); lx.translate(T.x, T.y); lx.scale(s, s); lx.rotate(-0.03);
  lx.textAlign = 'left'; lx.textBaseline = 'middle'; lx.lineJoin = 'round'; lx.lineWidth = T.px * 0.04; let x = -fw / 2; const b = Math.floor(t * 8);
  for (let i = 0; i < ch.length; i++) {
    const cw = lx.measureText(ch[i]).width, kk = lin(q, i * 0.05, i * 0.05 + 0.28); if (kk > 0) {
      const y = -(1 - eback(kk, 2.2)) * 260, col = CY_COL[cols[i % cols.length]], wob = Math.sin(t * 6 + i) * 0.04;
      lx.save(); lx.translate(x + cw / 2, y); lx.rotate(wob); lx.fillStyle = col; lx.strokeStyle = col;
      for (let k = 0; k < 3; k++) { lx.globalAlpha = k ? 0.45 : 1; const jx = (R(b + i, 70 + k) - 0.5) * 4, jy = (R(b + i, 80 + k) - 0.5) * 4; lx.fillText(ch[i], -cw / 2 + jx, jy); lx.strokeText(ch[i], -cw / 2 + jx, jy); }
      lx.restore();
    }
    x += cw;
  }
  if (q >= 0.05 * ch.length + 0.3) dbgBox(lx, 'text', 'title', -fw / 2, -T.px * 0.55, fw / 2, T.px * 0.55);
  lx.restore();
}
function v2CyScene(ctx, t) {
  const T = CY_T, B = T.boom, hits = [[B, 1.0], [B + 0.2, 0.5]]; for (let b = B + 0.7; b < T.dur; b += 0.55) hits.push([b, 0.15]);
  const pk = decay(t, hits, 12), pin = eo5(lin(t, 0, 0.55));
  ctx.save(); dimBG(ctx, 1, [960, 540, 900, 'rgba(255,220,160,0.15)']);
  ctx.translate(0, (1 - pin) * H * 1.05); ctx.translate(CX, CY); ctx.rotate((1 - pin) * 0.08); ctx.translate(-CX, -CY);
  camV2(ctx, CX, CY, 1 + pk * 0.02); shakeAt(ctx, t, pk * 18);
  cyPage(ctx, t);
  cyGirl(ctx, t, lin(t, T.girl, T.girl + 0.35), pk);
  // ---- 蠟筆圖層 ----
  const lx = cyLayer(ctx);
  const np = lin(t, T.name0, T.name1), nm = cyText(lx, P.name, CY_NAME.x, CY_NAME.y, CY_NAME.w, CY_NAME.px, CY_COL.blue, np, t, 'name');
  if (nm && np >= 1) cyPath(lx, cyWave(CY_NAME.x - nm.w / 2, CY_NAME.x + nm.w / 2, CY_NAME.y + CY_NAME.px * nm.s * 0.62, 7), lin(t, T.name1, T.name1 + 0.25), CY_COL.blue, 7, t, 11);
  const ap = lin(t, T.amt0, T.amt1), am = cyText(lx, P.amountText, CY_AMT.x, CY_AMT.y, CY_AMT.w, CY_AMT.px, CY_COL.red, ap, t, 'amount');
  if (am && ap >= 1) cyPath(lx, cyLoop(CY_AMT.x, CY_AMT.y + 4, am.w / 2 + 70, CY_AMT.px * am.s * 0.68), lin(t, T.circ0, T.circ1), CY_COL.orange, 10, t, 21);
  for (const [i, d] of CY_DOODLES.entries()) cyPath(lx, d.p, lin(t, d.t0, d.t0 + d.d), CY_COL[d.c], d.lw, t, 31 + i * 3);
  // 爆開前：蠟筆狂畫強調線（從金額往外放射）
  const sk = lin(t, T.scrib, B - 0.05);
  if (sk > 0 && am) for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.2, r0 = am.w / 2 + 110, r1 = r0 + 70 + (i % 3) * 30, kk = lin(sk, i / 20, i / 20 + 0.3);
    cyPath(lx, [[CY_AMT.x + Math.cos(a) * r0, CY_AMT.y + Math.sin(a) * r0 * 0.5], [CY_AMT.x + Math.cos(a) * r1, CY_AMT.y + Math.sin(a) * r1 * 0.5]], kk, CY_COL[['red', 'orange', 'yellow', 'pink'][i % 4]], 8, t, 51 + i); }
  if (t >= B) {
    for (const [i, [x, y, c]] of CY_POPS.entries()) { const q = t - B - 0.1 - i * 0.07, s = q > 0 ? popK(lin(q, 0, 0.3), 2.4) * (1 + 0.1 * Math.sin(t * 7 + i)) : 0; if (s > 0) cyPath(lx, cyStar(x, y, 40 * s, i), 1, CY_COL[c], 8, t, 71 + i); }
    cyTitle(lx, t, t - B - 0.15);
  }
  cyFlush(ctx, lx, t);
  // 寫字中的蠟筆
  const tip = (m, p0, y, px, col) => { if (!m || p0 <= 0 || p0 >= 1) return; const x = CY_NAME.x - m.w / 2 + m.w * p0; cyCrayon(ctx, x, y + px * m.s * 0.15 + Math.sin(t * 40) * 10, col, -0.75); };
  if (nm) tip(nm, np, CY_NAME.y, CY_NAME.px, CY_COL.blue);
  if (am && ap > 0 && ap < 1) cyCrayon(ctx, CY_AMT.x - am.w / 2 + am.w * ap, CY_AMT.y + CY_AMT.px * am.s * 0.15 + Math.sin(t * 40) * 10, CY_COL.red, -0.75);
  cyNote(ctx, t, lin(t, T.note, T.note + 0.22), (msgLen() || 6) * lin(t, T.type0, T.type1));
  // 印章：從上面砸下來＋墨點
  if (t >= B - 0.12) {
    const q = lin(t, B - 0.12, B), S = CY_STAMP, s = q < 1 ? mixv(2.6, 1, ei(q)) : 1 + pk * 0.03, img = cyStampImg();
    ctx.save(); ctx.translate(S.x, S.y); ctx.rotate(-0.14); ctx.scale(s, s); ctx.globalAlpha *= q < 1 ? 0.5 + q * 0.5 : 0.92; ctx.drawImage(img, -S.r - 20, -S.r - 20, S.r * 2 + 40, S.r * 2 + 40); ctx.restore();
    if (t >= B) for (let i = 0; i < 18; i++) { const a = R(i, 101) * Math.PI * 2, d = S.r + 20 + R(i, 102) * 90 * eo5(lin(t, B, B + 0.15)); ctx.fillStyle = 'rgba(216,20,30,0.8)'; ctx.beginPath(); ctx.arc(S.x + Math.cos(a) * d, S.y + Math.sin(a) * d, 3 + R(i, 103) * 8, 0, Math.PI * 2); ctx.fill(); }
    if (t >= B) dbgBoxC(ctx, 'text', 'stamp', S.x, S.y, S.r * 1.6, S.r * 1.0, -0.14);
  }
  if (t >= B) confetti(ctx, t, B, 70, ['#ff4f93', '#ffb020', '#2f6fe0', '#22a457', '#8a52e0'], 4);
  ctx.restore();
  if (t >= B && t < B + 0.1) flash(ctx, (1 - (t - B) / 0.1) * 0.25, '#fff4dd');
}
function v2CyD5(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'slice', pre: v2CyScene }); }
VARS.d5[4] = { name: '蠟筆塗鴉', fn: v2CyD5, dur: CY_T.dur };
