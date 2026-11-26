
// ======================= 斗內 d5・主題 6「天燈花火」（2026-11-26） =======================
// 夏夜祭典：夜空、遠方山稜和攤位屋頂、一串紅燈籠。左邊升起一盞大天燈，留言寫在燈上；
// 螢火蟲從下面飄上來聚成名字；一發煙火衝上天炸開，火花在空中拼成金額；之後滿天煙火、角色在右下歡呼、標題。
// 光點拼字：先把字畫到小畫布、每隔幾像素取一個點當目標；點拼好以後改貼一張預先畫好的點陣圖（省效能），只留少數點閃爍。
const FW_T = { lan0: 0.45, lan1: 2.3, type0: 1.6, type1: 4.6, ffly0: 3.2, ffly1: 4.7, girl: 4.9, launch: 5.35, boom: 6.0, form: 0.9, title: 6.75, dur: 13.0 };
const FW_LAN = { x: 430, y: 560, w: 560, h: 660 }, FW_AMT = { x: 1110, y: 300, px: 190, w: 800 }, FW_NAME = { x: 1110, y: 520, px: 96, w: 780 }, FW_GIRL = { x: 1790, h: 760 };
const _fwPts = new Map();
function fwPts(txt, px, maxW, step) {   // 字的點陣（相對字中心的座標）
  const key = [curLang(), txt, px, maxW, step].join('|'); if (_fwPts.has(key)) return _fwPts.get(key);
  const m = mk(8, 8).getContext('2d'); m.font = nwFont(px); const fw = Math.max(1, m.measureText(txt).width), s = Math.min(1, maxW / fw);
  const cw = Math.ceil(fw * s) + 20, ch = Math.ceil(px * s * 1.4) + 10, c = mk(cw, ch), x = c.getContext('2d', { willReadFrequently: true });
  x.font = nwFont(px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.translate(cw / 2, ch / 2); x.scale(s, s); x.fillStyle = '#fff'; x.fillText(txt, 0, px * 0.04);
  const d = x.getImageData(0, 0, cw, ch).data, pts = [];
  for (let y = 0; y < ch; y += step) for (let xx = 0; xx < cw; xx += step) if (d[(y * cw + xx) * 4 + 3] > 140) { const i = pts.length; pts.push([xx - cw / 2 + (R(i, 151) - 0.5) * step * 0.5, y - ch / 2 + (R(i, 152) - 0.5) * step * 0.5]); }
  const out = { pts, w: fw * s, h: px * s, s, dots: new Map() }; if (_fwPts.size > 30) _fwPts.clear(); _fwPts.set(key, out); return out;
}
function fwDotImg(P_, cols, size) {   // 拼好之後的點陣圖（一次畫好）
  const key = cols.join(',') + size; if (P_.dots.has(key)) return P_.dots.get(key);
  const pad = size, c = mk(Math.ceil(P_.w) + pad * 2 + 40, Math.ceil(P_.h * 1.4) + pad * 2 + 20), x = c.getContext('2d'); x.globalCompositeOperation = 'lighter';
  P_.pts.forEach(([px, py], i) => x.drawImage(tintDot(cols[i % cols.length]), c.width / 2 + px - size / 2, c.height / 2 + py - size / 2, size, size));
  P_.dots.set(key, c); return c;
}
function fwDots(ctx, t, P_, cx, cy, k, start, cols, size, under, box) {   // k：聚攏進度；start(i)：每個點的起點
  if (k <= 0) return;
  if (k >= 1) {
    if (under) { ctx.save(); ctx.globalAlpha *= 0.5; ctx.shadowColor = under.fill; ctx.shadowBlur = 24; nwFitDraw(ctx, under.txt, under.txt, cx, cy, under.w, nwFont(under.px), under.fill, 'center'); ctx.restore(); }
    const img = fwDotImg(P_, cols, size); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(img, cx - img.width / 2, cy - img.height / 2);
    const f = Math.floor(t * 10); for (let j = 0; j < 40; j++) { const i = Math.floor(R(j + f * 41, 161) * P_.pts.length), [px, py] = P_.pts[i] || [0, 0], s = size * (1.6 + R(j + f, 162)); ctx.drawImage(tintDot('#ffffff'), cx + px - s / 2, cy + py - s / 2, s, s); }
    ctx.restore(); if (box) dbgBox(ctx, 'text', box, cx - P_.w / 2, cy - P_.h * 0.55, cx + P_.w / 2, cy + P_.h * 0.55); return;
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  P_.pts.forEach(([px, py], i) => { const [sx, sy] = start(i), kk = eio(clamp((k - R(i, 163) * 0.25) / 0.75)), x = mixv(sx, cx + px, kk), y = mixv(sy, cy + py, kk), s = size * (1 + (1 - kk) * 0.6);
    ctx.drawImage(tintDot(cols[i % cols.length]), x - s / 2, y - s / 2, s, s); });
  ctx.restore();
}
function fwLantern(ctx, x, y, w, h, t, glow, sway, seed = 0) {   // 天燈（紙罩＋竹骨＋底下的火）
  ctx.save(); ctx.translate(x, y); ctx.rotate(sway);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.55 * glow; ctx.drawImage(tintDot('#ff9a3a'), -w * 1.4, -h * 1.15, w * 2.8, h * 2.3); ctx.restore();
  ctx.beginPath(); ctx.moveTo(-w * 0.4, -h / 2); ctx.quadraticCurveTo(0, -h / 2 - h * 0.07, w * 0.4, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.quadraticCurveTo(0, h / 2 + h * 0.05, -w / 2, h / 2); ctx.closePath();
  const fl = 0.92 + 0.08 * Math.sin(t * 13 + seed) * Math.sin(t * 7.3 + seed * 2), gr = ctx.createRadialGradient(0, h * 0.28, w * 0.05, 0, h * 0.1, h * 0.75);
  gr.addColorStop(0, '#fff6d8'); gr.addColorStop(0.45 * fl, '#ffc878'); gr.addColorStop(1, '#d9662a'); ctx.fillStyle = gr; ctx.fill();
  ctx.strokeStyle = 'rgba(140,60,20,0.35)'; ctx.lineWidth = Math.max(1, w * 0.006);
  for (let i = 1; i < 5; i++) { const u = i / 5 - 0.5; ctx.beginPath(); ctx.moveTo(u * w * 0.8, -h / 2); ctx.lineTo(u * w, h / 2); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(120,50,10,0.6)'; ctx.lineWidth = Math.max(1.5, w * 0.012); ctx.beginPath(); ctx.moveTo(-w / 2, h / 2); ctx.quadraticCurveTo(0, h / 2 + h * 0.05, w / 2, h / 2); ctx.stroke();
  const fh = h * 0.09 * fl; ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.moveTo(-w * 0.05, h / 2 + h * 0.06); ctx.quadraticCurveTo(0, h / 2 + h * 0.06 - fh * 2, w * 0.05, h / 2 + h * 0.06); ctx.quadraticCurveTo(0, h / 2 + h * 0.09, -w * 0.05, h / 2 + h * 0.06); ctx.fill();
  ctx.restore();
}
function fwSky(ctx, t) {   // 夜空、星星、遠山、攤位屋頂、一串紅燈籠
  const sk = ctx.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, '#040822'); sk.addColorStop(0.55, '#1a1244'); sk.addColorStop(0.85, '#4a1c4e'); sk.addColorStop(1, '#2a0f2a'); ctx.fillStyle = sk; ctx.fillRect(-80, -80, W + 160, H + 160);
  for (let i = 0; i < 140; i++) { const a = 0.35 + 0.65 * Math.abs(Math.sin(t * (1 + R(i, 171) * 2) + i)); ctx.fillStyle = `rgba(255,255,255,${a * (0.3 + R(i, 172) * 0.6)})`; ctx.fillRect(R(i, 173) * W, R(i, 174) * H * 0.7, 2 + R(i, 175) * 2, 2 + R(i, 175) * 2); }
  ctx.fillStyle = '#120a2c'; ctx.beginPath(); ctx.moveTo(-80, 930); for (let x = -80; x <= W + 80; x += 40) ctx.lineTo(x, 900 - 60 * Math.sin(x / 260) - 30 * Math.sin(x / 97 + 1)); ctx.lineTo(W + 80, H + 80); ctx.lineTo(-80, H + 80); ctx.fill();
  ctx.fillStyle = '#0a0618'; for (let i = 0; i < 9; i++) { const x0 = -40 + i * 230, w = 200, y0 = 960 + (i % 2) * 18; ctx.beginPath(); ctx.moveTo(x0, y0 + 30); ctx.lineTo(x0 + w / 2, y0 - 26); ctx.lineTo(x0 + w, y0 + 30); ctx.lineTo(x0 + w, H + 80); ctx.lineTo(x0, H + 80); ctx.fill(); }
  for (let i = 0; i < 24; i++) { const u = i / 23, x = -20 + u * (W + 40), y = 952 + Math.sin(u * Math.PI) * -6 + Math.sin(u * Math.PI * 6) * 16, gl = 0.75 + 0.25 * Math.sin(t * 3 + i);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * gl; ctx.drawImage(tintDot('#ff4a3a'), x - 40, y - 40, 80, 80); ctx.restore(); ctx.fillStyle = '#e8402a'; ctx.beginPath(); ctx.ellipse(x, y, 13, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffd36a'; ctx.fillRect(x - 6, y - 18, 12, 4); }
}
function fwSmall(ctx, t) {   // 遠處慢慢升起的小天燈
  for (let i = 0; i < 14; i++) { const sp = 40 + R(i, 181) * 50, life = (H + 300) / sp, q = ((t + R(i, 182) * life) % life), y = H + 100 - q * sp, x = 80 + R(i, 183) * (W - 160) + Math.sin(t * 0.6 + i) * 20, s = 26 + R(i, 184) * 40;
    if (x > 120 && x < 760) continue; fwLantern(ctx, x, y, s, s * 1.2, t, 0.8, Math.sin(t + i) * 0.06, i); }
}
function fwRocket(ctx, t) {   // 衝上天的那一發：光點拖著火花尾巴
  const T = FW_T, q = lin(t, T.launch, T.boom); if (q <= 0 || q >= 1) return; const y = mixv(1050, FW_AMT.y, eo(q)), x = FW_AMT.x + Math.sin(q * 20) * 6;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) { const yy = y + i * 22, a = 1 - i / 18; ctx.globalAlpha = a; ctx.drawImage(tintDot('#ffd06a'), x + (R(i + Math.floor(t * 30), 191) - 0.5) * 14 - 12, yy - 12, 24, 24); }
  ctx.globalAlpha = 1; ctx.drawImage(tintDot('#ffffff'), x - 26, y - 26, 52, 52); ctx.restore();
}
function v2FwScene(ctx, t) {
  const T = FW_T, B = T.boom, hits = [[B, 1.0], [B + 0.75, 0.5]]; for (let b = B + 1.2; b < T.dur; b += 0.7) hits.push([b, 0.2]);
  const pk = decay(t, hits, 10), app = eo(lin(t, 0, 0.45)), n = msgLen() || 6;
  ctx.save(); ctx.globalAlpha = app; camV2(ctx, CX, CY, 1.0 + pk * 0.015 + lin(t, 0, T.dur) * 0.03); shakeAt(ctx, t, pk * 8);
  fwSky(ctx, t); fwSmall(ctx, t);
  // 滿天煙火（避開中間的字）
  if (t >= B) { const fx = [[300, 180, 40], [1650, 160, 320], [820, 120, 190], [1560, 420, 50], [250, 300, 280], [1850, 300, 120], [700, 200, 330], [1620, 120, 200]];
    fx.forEach(([x, y, hue], i) => { const t0 = B + 0.55 + i * 0.75; fwBurst(ctx, x, y, t - t0, 1.5, 56, 200 + (i % 3) * 40, hue, 11 + i, 3.5); }); }
  if (t >= B) fwBurst(ctx, FW_AMT.x, FW_AMT.y, t - B, 1.4, 90, 560, 45, 7, 5);
  fwRocket(ctx, t);
  // 大天燈：從下面升上來，之後輕輕擺
  const lk = eo(lin(t, T.lan0, T.lan1)), ly = mixv(1500, FW_LAN.y, lk) + Math.sin(t * 1.3) * 10, sway = Math.sin(t * 0.9) * 0.035;
  if (lk > 0) {
    fwLantern(ctx, FW_LAN.x, ly, FW_LAN.w, FW_LAN.h, t, 1, sway);
    ctx.save(); ctx.translate(FW_LAN.x, ly); ctx.rotate(sway); const ok = lk >= 1 && t >= T.type1;
    if (P.msg) drawMsg(ctx, P.msg, 0, 10, FW_LAN.w * 0.66, FW_LAN.h * 0.6, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: '#5a1a08', reveal: n * lin(t, T.type0, T.type1), box: ok });
    else { const tk = lin(t, T.type0, T.type0 + 0.6); ctx.globalAlpha *= tk; ctx.font = cyFont(64); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5a1a08'; ctx.fillText(LX('thanks'), 0, 10, FW_LAN.w * 0.62); if (ok && tk >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 10, Math.min(FW_LAN.w * 0.62, ctx.measureText(LX('thanks')).width), 70); }
    ctx.restore();
  }
  // 螢火蟲聚成名字
  const NP = fwPts(P.name, FW_NAME.px, FW_NAME.w, 6), nk = lin(t, T.ffly0, T.ffly1);
  if (t >= T.ffly0 - 0.8) {
    if (nk <= 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 40; i++) { const a = lin(t, T.ffly0 - 0.8, T.ffly0) * (0.5 + 0.5 * Math.sin(t * 5 + i)), x = 800 + R(i, 201) * 900 + Math.sin(t * 1.5 + i) * 30, y = 1000 - R(i, 202) * 300 - (t - T.ffly0 + 0.8) * 60; ctx.globalAlpha = a; ctx.drawImage(tintDot('#e8ff8a'), x - 9, y - 9, 18, 18); } ctx.restore(); }
    fwDots(ctx, t, NP, FW_NAME.x, FW_NAME.y, nk, (i) => [800 + R(i, 201) * 900 + Math.sin(t * 1.5 + i) * 30, 1000 - R(i, 202) * 300], ['#f4ff9a', '#fff2b0', '#c8ff7a'], 12, { txt: P.name, w: FW_NAME.w, px: FW_NAME.px, fill: '#fff6c0' }, 'name');
  }
  // 煙火拼成金額
  const AP = fwPts(P.amountText, FW_AMT.px, FW_AMT.w, 8), ak = lin(t, B + 0.12, B + T.form);
  fwDots(ctx, t, AP, FW_AMT.x, FW_AMT.y, ak, (i) => { const a = R(i, 211) * Math.PI * 2, d = (260 + R(i, 212) * 420) * eo(clamp((t - B) / 0.25)); return [FW_AMT.x + Math.cos(a) * d * 1.3, FW_AMT.y + Math.sin(a) * d]; }, ['#ffd24a', '#ff8ad8', '#ffffff', '#ffb04a'], 15, { txt: P.amountText, w: FW_AMT.w, px: FW_AMT.px, fill: '#ffe9a0' }, 'amount');
  // 角色在右下歡呼
  const gk = lin(t, T.girl, T.girl + 0.4); if (gk > 0 && GIRL) { const gh = FW_GIRL.h * (1 + pk * 0.015), gy = H - gh / 2 + 60 + (1 - eo5(gk)) * 700 - Math.abs(Math.sin(t * 4)) * 10 * lin(t, B, B + 0.5); girlV2(ctx, FW_GIRL.x, gy, gh, t, { rot: 0.02 }); }
  if (t >= T.title) heroTitle(ctx, t, 1110, 770, lin(t, T.title, T.title + 0.18), { maxW: 820, rot: -0.03, pk, depth: 14, s: 0.68 });
  ctx.restore();
  if (t >= B && t < B + 0.12) flash(ctx, (1 - (t - B) / 0.12) * 0.3, '#fff2d0');
}
function v2FwD5(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: v2FwScene }); }
VARS.d5[6] = { name: '天燈花火', fn: v2FwD5, dur: FW_T.dur };
