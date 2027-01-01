
// ======================= 斗內 d4・主題 3「緊急快報」（2026-11-26） =======================
// 直播畫面被「插播」：訊號撕裂 → 雪花跳台（彩條、藍畫面）→ 垂直同步沒鎖好捲上來的新聞片頭 → 白斜條轉場進新聞棚。
// 新聞棚是原創節目（不是任何真實電視台）：主播（角色）在左，右邊上「觀眾留言」卡、下「斗內指數」股價面板，
// 下方速報條放名字、最底跑馬燈。金額像股價一樣一位一位跳動定格、線圖一路往上；
// 爆開：線圖衝破面板、號外滿天飛、紅色警示燈轉起來、標題砸下。最後映像管關機。
const NW_T = { snow: 0.42, flips: [0.62, 0.84, 1.06], open: 1.28, wipe0: 2.16, wipe1: 2.44, studio: 2.3, head0: 2.62, head1: 3.0, card: 3.15, type0: 3.4, type1: 5.55,
  stock: 5.7, roll0: 5.9, roll1: 7.1, boom: 7.5, dur: 13.0 };
const NW_CARD = { x: 1000, y: 196, w: 860, h: 336 }, NW_STOCK = { x: 1000, y: 556, w: 860, h: 222 };
function nwFont(px) { const l = curLang(); return `900 ${px}px ${l === 'zh-CN' ? "'Noto Sans SC'" : l === 'ja' ? "'Noto Sans JP'" : l === 'ko' ? "'Noto Sans KR'" : "'Noto Sans TC'"}`; }
function nwHead() {
  const head = LX('sub1Don', P.name);
  if (curLang() === 'es') return '¡' + head + '!';
  return head + (curLang() === 'en' ? '!' : '！');
}
function nwUpCol() { return ['en', 'es'].includes(curLang()) ? '#33f08a' : '#ff4b5c'; }   // 股價「漲」的顏色：en／es 用綠，其他語言用紅
// 先照全文量好縮放，再畫目前打出來的部分（打字時字不會一直變大變小）
function nwFitDraw(ctx, full, shown, x, y, maxW, font, fill, align = 'left', box = null) {
  ctx.save(); ctx.font = font; const fw = ctx.measureText(full).width, s = Math.min(1, maxW / Math.max(1, fw)), px = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.translate(x, y); ctx.scale(s, s); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = fill; ctx.fillText(shown, 0, px * 0.04);
  if (box) { const x0 = align === 'left' ? 0 : align === 'right' ? -fw : -fw / 2; dbgBox(ctx, 'text', box, x0, -px * 0.55, x0 + fw, px * 0.55); }
  ctx.restore(); return fw * s;
}

// ---------- 訊號：撕裂、雪花、彩條、頻道顯示、掃描線 ----------
let _nwSnow = null;
function nwSnowFrames() {
  if (_nwSnow) return _nwSnow; _nwSnow = [];
  for (let f = 0; f < 4; f++) {
    const c = mk(384, 216), x = c.getContext('2d'), im = x.createImageData(384, 216), d = im.data;
    for (let i = 0; i < 384 * 216; i++) { const v = Math.floor(R(i, f * 7 + 3) * 235) + 10; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); _nwSnow.push(c);
  }
  return _nwSnow;
}
function nwSnow(ctx, t, a) {
  ctx.save(); ctx.globalAlpha *= a; ctx.imageSmoothingEnabled = false; ctx.drawImage(nwSnowFrames()[Math.floor(t * 30) % 4], 0, 0, W, H);
  const by = (t * 760) % (H + 240) - 120; ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(0, by, W, 110); ctx.restore();
}
function nwTear(ctx, t, k) {   // 訊號撕裂：橫向錯位的色條＋方塊殘片（只畫自己的圖層，不動直播畫面）
  if (k <= 0) return; const f = Math.floor(t * 30); ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${0.3 * k})`; ctx.fillRect(0, 0, W, H);
  const n = Math.round(3 + k * 16), cols = ['255,40,110', '40,230,255', '255,255,255', '20,10,40', '255,230,60'];
  for (let i = 0; i < n; i++) { const r = f * 31 + i, y = R(r, 1) * H, h = 4 + R(r, 2) * (14 + 70 * k), x = (R(r, 3) - 0.5) * 300 * k;
    ctx.fillStyle = `rgba(${cols[Math.floor(R(r, 4) * 5)]},${0.25 + 0.55 * k * R(r, 5)})`; ctx.fillRect(x, y, W, h); }
  for (let i = 0; i < Math.round(k * 22); i++) { const r = f * 17 + i;
    ctx.fillStyle = ['rgba(255,0,90,0.6)', 'rgba(0,255,220,0.55)', 'rgba(255,255,255,0.7)', 'rgba(0,0,0,0.8)'][i % 4]; ctx.fillRect(R(r, 6) * W, R(r, 7) * H, 30 + R(r, 8) * 220, 10 + R(r, 9) * 50); }
  ctx.restore();
}
function nwBars(ctx) {   // 測試彩條
  const cols = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'], c2 = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'], bw = W / 7;
  for (let i = 0; i < 7; i++) { ctx.fillStyle = cols[i]; ctx.fillRect(i * bw, 0, bw + 1, H * 0.68); ctx.fillStyle = c2[i]; ctx.fillRect(i * bw, H * 0.68, bw + 1, H * 0.08); }
  ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, H * 0.76, W, H * 0.24); ctx.fillStyle = '#f2f2f2'; ctx.fillRect(W * 0.18, H * 0.76, W * 0.16, H * 0.24);
}
function nwOSD(ctx, txt, a) {   // 映像管電視的綠色頻道數字
  if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.font = "110px 'Dela Gothic One'"; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(txt, W - 62, 64); ctx.fillStyle = '#5dff7a'; ctx.fillText(txt, W - 70, 56); ctx.restore();
}
let _nwScan = null;
function nwScanlines(ctx, a) {   // 掃描線＋暗角（電視的質感）
  if (a <= 0) return; if (!_nwScan) { _nwScan = mk(4, 4); const x = _nwScan.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(0, 2, 4, 2); }
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = ctx.createPattern(_nwScan, 'repeat'); ctx.fillRect(0, 0, W, H);
  const vg = ctx.createRadialGradient(CX, CY, H * 0.5, CX, CY, H * 1.08); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); ctx.restore();
}
function nwIntro(ctx, t) {
  const T = NW_T;
  if (t < T.snow) { const k = eio(lin(t, 0, T.snow)); nwTear(ctx, t, k); nwScanlines(ctx, k * 0.5); return; }
  const ch = T.flips.filter((x) => t >= x).length, flip = T.flips.some((x) => t >= x && t < x + 0.13);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (flip && ch === 1) nwBars(ctx);
  else if (flip && ch === 2) { ctx.fillStyle = '#1636c8'; ctx.fillRect(0, 0, W, H); ctx.font = "90px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('NO SIGNAL', CX, CY); }
  else nwSnow(ctx, t, 1);
  nwTear(ctx, t, flip ? 0.2 : 0.4);
  nwOSD(ctx, 'CH ' + String(2 + ch).padStart(2, '0'), 1);
  nwScanlines(ctx, 0.7);
}

// ---------- 片頭：紅底、轉圈、白色帶子上的「速報」 ----------
function nwOpenerFrame(ctx, t) {
  const T = NW_T, q = t - T.open, bk = eo5(lin(q, 0.1, 0.42));
  const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#c8001e'); bg.addColorStop(1, '#5a000c'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = '#fff'; ctx.translate(CX, CY); ctx.rotate(-0.45);
  for (let i = -16; i < 16; i++) ctx.fillRect(i * 150 + (q * 260) % 150, -1400, 64, 2800); ctx.restore();
  ctx.save(); ctx.translate(CX, CY); ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.rotate(q * (0.8 + i * 0.5) * (i % 2 ? -1 : 1)); ctx.lineWidth = 10 - i * 3; ctx.setLineDash([120 - i * 30, 40 + i * 20]); ctx.beginPath(); ctx.arc(0, 0, 330 + i * 140, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  ctx.restore();
  // 白色帶子從左邊滑進來
  ctx.save(); ctx.translate(-(1 - bk) * W, 0);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, CY - 130, W, 230); ctx.fillStyle = '#0b1d48'; ctx.fillRect(0, CY + 100, W, 74);
  nwFitDraw(ctx, LX('nwFlash'), LX('nwFlash'), CX, CY - 14, 1500, nwFont(168), '#d0001c', 'center');
  nwFitDraw(ctx, LX('nwShow'), LX('nwShow'), CX, CY + 138, 1200, nwFont(46), '#ffffff', 'center');
  const sx = -400 + ((q * 1500) % (W + 800)); const sg = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = sg; ctx.fillRect(sx - 160, CY - 130, 320, 304);
  ctx.restore();
}
function nwOpener(ctx, t) {
  const roll = (1 - eo5(lin(t, NW_T.open, NW_T.open + 0.4))) * H * 0.55;   // 垂直同步沒鎖好：畫面從下面捲上來
  ctx.save(); ctx.translate(0, roll); nwOpenerFrame(ctx, t); ctx.restore();
  if (roll > 1) { ctx.save(); ctx.translate(0, roll - H - 40); nwOpenerFrame(ctx, t); ctx.restore(); ctx.fillStyle = '#000'; ctx.fillRect(0, roll - 40, W, 40); }
  nwOSD(ctx, 'CH 05', 1 - lin(t, NW_T.open + 0.5, NW_T.open + 0.8));
  nwTear(ctx, t, 0.25 * (1 - lin(t, NW_T.open, NW_T.open + 0.3)));
  nwScanlines(ctx, 0.35);
}
function nwWipe(ctx, x) {   // 白色斜條轉場（帶一條紅邊）
  ctx.save(); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x - 260, 0); ctx.lineTo(x + 140, 0); ctx.lineTo(x - 60, H); ctx.lineTo(x - 460, H); ctx.fill();
  ctx.fillStyle = '#d80c2a'; ctx.beginPath(); ctx.moveTo(x + 140, 0); ctx.lineTo(x + 230, 0); ctx.lineTo(x + 30, H); ctx.lineTo(x - 60, H); ctx.fill(); ctx.restore();
}

// ---------- 新聞棚 ----------
function nwGlobe(ctx, cx, cy, r, rot, a) {   // 線框地球（慢慢轉）
  ctx.save(); ctx.globalAlpha *= a; ctx.strokeStyle = '#7fb2ff'; ctx.lineWidth = 3; ctx.translate(cx, cy);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = -3; i <= 3; i++) { const la = i * Math.PI / 8, y = -r * Math.sin(la), rx = r * Math.cos(la); ctx.beginPath(); ctx.ellipse(0, y, rx, rx * 0.16, 0, 0, Math.PI * 2); ctx.stroke(); }
  for (let i = 0; i < 8; i++) { const lo = rot + i * Math.PI / 8, rx = Math.abs(r * Math.cos(lo)); ctx.beginPath(); ctx.ellipse(0, 0, rx, r, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}
function nwLogo(ctx, t, k) {   // 左上角：LIVE＋節目名
  if (k <= 0) return; ctx.save(); ctx.globalAlpha *= k; ctx.translate(-(1 - eo5(k)) * 500, 0);
  ctx.fillStyle = '#d80c2a'; ctx.fillRect(56, 40, 150, 64);
  ctx.fillStyle = Math.floor(t * 2) % 2 ? '#ffffff' : 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(82, 72, 10, 0, Math.PI * 2); ctx.fill();
  nwFitDraw(ctx, 'LIVE', 'LIVE', 102, 72, 96, "40px 'Dela Gothic One'", '#ffffff', 'left');
  ctx.font = nwFont(38); const lw = Math.min(440, ctx.measureText(LX('nwShow')).width) + 44;
  ctx.fillStyle = 'rgba(8,22,60,0.92)'; ctx.fillRect(206, 40, lw, 64); ctx.fillStyle = '#ffcf1a'; ctx.fillRect(206, 100, lw, 4);
  nwFitDraw(ctx, LX('nwShow'), LX('nwShow'), 228, 72, 440, nwFont(38), '#ffffff', 'left', k >= 1 ? 'logo' : null);
  ctx.restore();
}
function nwCard(ctx, t, k, rev) {   // 觀眾留言卡（白底深字，新聞的投稿畫面）
  if (k <= 0) return; const C = NW_CARD, cx = C.x + C.w / 2, cy = C.y + C.h / 2, s = k < 1 ? eback(k, 1.6) : 1;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); ctx.globalAlpha *= clamp(k * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(C.x + 10, C.y + 12, C.w, C.h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(C.x, C.y, C.w, C.h); ctx.fillStyle = '#0b1d48'; ctx.fillRect(C.x, C.y, C.w, 58); ctx.fillStyle = '#d80c2a'; ctx.fillRect(C.x, C.y + 58, C.w, 5);
  const ok = k >= 1;
  nwFitDraw(ctx, LX('nwMsg'), LX('nwMsg'), C.x + 24, C.y + 30, 330, nwFont(32), '#ffcf1a', 'left', ok ? 'card-label' : null);
  nwFitDraw(ctx, LX('from', P.name), LX('from', P.name), C.x + C.w - 24, C.y + 30, 420, nwFont(30), '#ffffff', 'right', ok ? 'card-from' : null);
  const my = C.y + 63 + (C.h - 63) / 2;
  if (P.msg) drawMsg(ctx, P.msg, cx, my, C.w - 70, C.h - 63 - 44, { max: 48, min: 22, fill: '#0b1d48', reveal: rev, box: ok });
  else { const tk = clamp(rev / 6); ctx.globalAlpha *= tk; nwFitDraw(ctx, LX('thanks'), LX('thanks'), cx, my, C.w - 100, nwFont(60), '#0b1d48', 'center', ok && tk >= 1 ? 'msg' : null); }
  ctx.restore();
}
function nwOdo(ctx, t, x, y, maxW, px, fill, box) {   // 金額像股價跳動：每一位數字亂跳，由左到右一位一位定住
  const T = NW_T, full = String(P.amountText || ''), ch = Array.from(full), dig = []; ch.forEach((c, i) => { if (c >= '0' && c <= '9') dig.push(i); });
  const shown = ch.map((c, i) => { const j = dig.indexOf(i); if (j < 0 || t >= T.roll0 + (T.roll1 - T.roll0) * (j + 1) / dig.length) return c; return String(Math.floor(R(Math.floor(t * 26), i + 3) * 10)); }).join('');
  ctx.save(); ctx.shadowColor = fill; ctx.shadowBlur = 18; nwFitDraw(ctx, full, shown, x, y, maxW, `${px}px 'Dela Gothic One'`, fill, 'left', box); ctx.restore();
}
function nwChartPts() { const pts = []; for (let i = 0; i < 28; i++) pts.push(0.08 + i / 27 * 0.72 + (R(i, 5) - 0.5) * 0.2 * (1 - i / 40)); return pts; }
const NW_PTS = nwChartPts();
function nwStock(ctx, t, k, pk) {   // 斗內指數面板：金額＋漲的箭頭＋一路往上的線圖
  if (k <= 0) return; const T = NW_T, S = NW_STOCK, up = nwUpCol();
  ctx.save(); ctx.translate((1 - eo5(k)) * 960, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(S.x + 10, S.y + 12, S.w, S.h);
  ctx.fillStyle = '#041026'; ctx.fillRect(S.x, S.y, S.w, S.h); ctx.strokeStyle = '#1d4fa8'; ctx.lineWidth = 4; ctx.strokeRect(S.x, S.y, S.w, S.h);
  ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = '#1d4fa8'; ctx.lineWidth = 1.5; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(S.x + 580, S.y + i * S.h / 4); ctx.lineTo(S.x + S.w - 20, S.y + i * S.h / 4); ctx.stroke(); } ctx.restore();
  nwFitDraw(ctx, LX('nwIndex'), LX('nwIndex'), S.x + 28, S.y + 40, 380, nwFont(30), '#8fb4ff', 'left', k >= 1 ? 'idx' : null);
  // 漲的三角形（閃）
  const on = t < T.roll0 || Math.floor(t * 3) % 2 === 0; ctx.fillStyle = up; ctx.globalAlpha *= on ? 1 : 0.35;
  ctx.beginPath(); ctx.moveTo(S.x + 470, S.y + 22); ctx.lineTo(S.x + 494, S.y + 58); ctx.lineTo(S.x + 446, S.y + 58); ctx.closePath(); ctx.fill(); ctx.globalAlpha /= on ? 1 : 0.35;
  if (t >= T.roll0) nwOdo(ctx, t, S.x + 28, S.y + 140, 530, 96, up, t >= T.roll1 && k >= 1 ? 'amount' : null);
  // 線圖
  const gx0 = S.x + 590, gx1 = S.x + S.w - 24, gy0 = S.y + 24, gy1 = S.y + S.h - 20, n = Math.max(2, Math.floor(NW_PTS.length * lin(t, T.roll0, T.roll1)));
  const P_ = (i) => [gx0 + (gx1 - gx0) * i / (NW_PTS.length - 1), gy1 - (gy1 - gy0) * NW_PTS[i]];
  if (t >= T.roll0) {
    ctx.save(); ctx.beginPath(); ctx.moveTo(gx0, gy1); for (let i = 0; i < n; i++) ctx.lineTo(...P_(i)); ctx.lineTo(P_(n - 1)[0], gy1); ctx.closePath();
    const fg = ctx.createLinearGradient(0, gy0, 0, gy1); fg.addColorStop(0, up + '88'); fg.addColorStop(1, up + '00'); ctx.fillStyle = fg; ctx.fill();
    ctx.beginPath(); for (let i = 0; i < n; i++) ctx[i ? 'lineTo' : 'moveTo'](...P_(i)); ctx.strokeStyle = up; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.shadowColor = up; ctx.shadowBlur = 12; ctx.stroke();
    const [ex, ey] = P_(n - 1); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, ey, 7 + pk * 6, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.restore();
}
function nwSpike(ctx, t) {   // 爆開：線圖衝出面板、往右上飛出畫面
  const T = NW_T, q = lin(t, T.boom, T.boom + 0.32); if (q <= 0) return; const S = NW_STOCK, up = nwUpCol();
  const x0 = S.x + S.w - 24, y0 = S.y + S.h - 20 - (S.h - 44) * NW_PTS[NW_PTS.length - 1], x1 = mixv(x0, W + 60, eo5(q)), y1 = mixv(y0, -80, eo5(q));
  ctx.save(); ctx.strokeStyle = up; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.shadowColor = up; ctx.shadowBlur = 30; ctx.globalAlpha *= 1 - lin(t, T.boom + 1.6, T.boom + 2.4);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
}
function nwLower(ctx, t, k, hk) {   // 速報條：紅色「速報」＋白底大字名字
  if (k <= 0) return; const y0 = 800, h = 130, ex = 60 + 1800 * eo5(k);
  ctx.save(); ctx.beginPath(); ctx.rect(56, y0 - 12, ex - 56, h + 24); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(70, y0 + 10, 1800, h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(60, y0, 1800, h); ctx.fillStyle = '#d80c2a'; ctx.fillRect(60, y0, 250, h);
  ctx.fillStyle = Math.floor(t * 3) % 2 ? '#ffcf1a' : '#ffffff'; ctx.fillRect(60, y0, 250, 8);
  nwFitDraw(ctx, LX('nwFlash'), LX('nwFlash'), 185, y0 + h / 2, 216, nwFont(66), '#ffffff', 'center', k >= 1 ? 'flash' : null);
  const head = nwHead(), c = Array.from(head), shown = c.slice(0, Math.ceil(c.length * hk)).join('');
  nwFitDraw(ctx, head, shown, 340, y0 + h / 2, 1490, nwFont(74), '#0b1d48', 'left', hk >= 1 && k >= 1 ? 'headline' : null);
  ctx.restore();
}
function nwTicker(ctx, t, k) {   // 跑馬燈（裝飾：名字和留言都已經完整出現在上面）
  if (k <= 0) return; const y0 = 944, h = 64; ctx.save(); ctx.globalAlpha *= k;
  ctx.fillStyle = '#0a1d4a'; ctx.fillRect(0, y0, W, h); ctx.fillStyle = '#ffcf1a'; ctx.fillRect(0, y0, W, 4); ctx.fillRect(0, y0, 190, h);
  nwFitDraw(ctx, 'LIVE', 'LIVE', 95, y0 + h / 2 + 2, 150, "40px 'Dela Gothic One'", '#0a1d4a', 'center');
  ctx.beginPath(); ctx.rect(190, y0, W - 190, h); ctx.clip();
  const sep = '　・　', s = P.amountText + sep + nwHead() + (P.msg ? sep + P.msg : '') + sep; ctx.font = nwFont(36); ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
  const tw = Math.max(400, ctx.measureText(s).width), off = ((t - NW_T.studio) * 260) % tw;
  for (let x = 210 - off; x < W; x += tw) ctx.fillText(s, x, y0 + h / 2 + 3);
  ctx.restore();
}
let _nwPaper = {};
function nwPaper() {   // 號外（每種語言一張）
  const l = curLang(); if (_nwPaper[l]) return _nwPaper[l];
  const c = mk(200, 270), x = c.getContext('2d');
  x.fillStyle = '#f4efe2'; x.fillRect(0, 0, 200, 270); x.strokeStyle = '#cfc6ae'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, 197, 267);
  x.fillStyle = '#c4001c'; x.font = nwFont(78); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(LX('nwExtra'), 100, 66, 178);
  x.fillStyle = '#c4001c'; x.fillRect(12, 112, 176, 6);
  x.fillStyle = '#b5ac94'; x.fillRect(14, 132, 78, 64);
  for (let i = 0; i < 8; i++) { x.fillStyle = '#8f8772'; x.fillRect(i < 4 ? 102 : 14, 134 + (i < 4 ? i * 16 : 70 + (i - 4) * 16), i < 4 ? 84 : (i % 3 === 2 ? 110 : 172), 8); }
  return (_nwPaper[l] = c);
}
function nwPapers(ctx, q) {   // 爆開時號外從中間往外噴出畫面（1 秒內大多飛出去、2 秒內全部淡掉，不一直蓋住留言和金額）
  if (q < 0 || q > 2.0) return; const img = nwPaper();
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI / 2 + (R(i, 41) - 0.5) * 3.4, v = 2600 + R(i, 42) * 2200, f = (1 - Math.exp(-1.6 * q)) / 1.6, sc = 0.7 + R(i, 46) * 0.55;
    const x = 960 + Math.cos(a) * v * f, y = 560 + Math.sin(a) * v * f + 320 * q * q, fl = Math.cos(q * (4 + R(i, 44) * 6) + i);
    if (y > H + 200 || x < -200 || x > W + 200) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate((R(i, 43) - 0.5) * 10 * q + R(i, 45) * 6); ctx.scale(Math.max(0.06, Math.abs(fl)) * sc, sc); ctx.globalAlpha *= 1 - lin(q, 1.3, 2.0);
    ctx.drawImage(img, -100, -135); if (fl < 0) { ctx.fillStyle = 'rgba(80,70,50,0.25)'; ctx.fillRect(-100, -135, 200, 270); } ctx.restore();
  }
}
function nwStudio(ctx, t) {
  const T = NW_T, B = T.boom, hits = [[B, 1.0], [B + 0.15, 0.8]]; for (let b = B + 0.8; b < T.dur; b += 0.6) hits.push([b, 0.18]);
  const pk = decay(t, hits, 11), after = t >= B, sk = eo5(lin(t, T.studio, T.studio + 0.4));
  ctx.save(); camV2(ctx, CX, CY, 1.0 + pk * 0.03); shakeAt(ctx, t, pk * 16);
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#071433'); bg.addColorStop(0.6, '#0c2a62'); bg.addColorStop(1, '#06102a'); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.drawImage(tintDot('#2f6cff'), 450 - 760, 470 - 760, 1520, 1520); ctx.restore();
  nwGlobe(ctx, 1440, 470, 560, t * 0.3, 0.16 + pk * 0.25);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { const y = 150 + i * 170, x = ((t * (240 + i * 90) + i * 500) % (W + 900)) - 450, gl = ctx.createLinearGradient(x - 450, 0, x + 450, 0);
    gl.addColorStop(0, 'rgba(90,150,255,0)'); gl.addColorStop(0.5, 'rgba(90,150,255,0.22)'); gl.addColorStop(1, 'rgba(90,150,255,0)'); ctx.fillStyle = gl; ctx.fillRect(x - 450, y, 900, 3); } ctx.restore();
  if (after) {   // 紅色警示燈從上方兩角掃過來
    const wa = 0.4 * lin(t, B, B + 0.2);
    for (const [sx, ph] of [[120, 0], [1800, 1.7]]) { const ang = Math.sin(t * 3.2 + ph) * 0.9; ccBeam(ctx, sx, -40, sx + Math.sin(ang) * 900, -40 + Math.cos(ang) * 900, 30, 300, wa, '255,40,60'); }
    for (let i = 0; i < 10; i++) {   // 記者的閃光燈（畫在主播後面）
      const tt = B + 0.35 + i * 0.36 + R(i, 51) * 0.2, q = t - tt; if (q < 0 || q > 0.2) continue;
      const fx = 80 + R(i, 52) * 860, fy = 160 + R(i, 53) * 520, s = 260 * (1 - q / 0.2 * 0.5);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - q / 0.2; ctx.drawImage(glowDot(), fx - s / 2, fy - s / 2, s, s); ctx.fillStyle = '#fff'; ctx.fillRect(fx - s * 0.6, fy - 2, s * 1.2, 4); ctx.fillRect(fx - 2, fy - s * 0.6, 4, s * 1.2); ctx.restore();
    }
  }
  if (GIRL) { const gh = 1350 * (1 + pk * 0.02), gy = 140 + gh / 2 + Math.sin(t * 2.1) * 5 - pk * 10; girlV2(ctx, 450 - (1 - sk) * 760, gy, gh, t, { rot: -0.012 }); }
  nwLogo(ctx, t, lin(t, T.studio + 0.1, T.studio + 0.45));
  nwCard(ctx, t, lin(t, T.card, T.card + 0.3), (msgLen() || 6) * lin(t, T.type0, T.type1));
  nwStock(ctx, t, lin(t, T.stock, T.stock + 0.35), pk);
  nwLower(ctx, t, lin(t, T.studio + 0.15, T.studio + 0.5), lin(t, T.head0, T.head1));
  nwTicker(ctx, t, lin(t, T.studio + 0.3, T.studio + 0.6));
  nwSpike(ctx, t);
  if (after) {
    nwPapers(ctx, t - B);
    confetti(ctx, t, B + 0.1, 80, ['#ffcf1a', '#ffffff', '#ff4b5c', '#7fb2ff'], 6);
    if (t >= B + 0.15) slamFx(ctx, 1430, 112, t - B - 0.15);
    heroTitle(ctx, t, 1430, 112, lin(t, B + 0.15, B + 0.33), { maxW: 820, rot: -0.03, pk, depth: 14, s: 0.62 });
    ctx.save(); ctx.strokeStyle = '#ff2a40'; ctx.lineWidth = 14; ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(t * 5)); ctx.strokeRect(7, 7, W - 14, H - 14); ctx.restore();
  }
  ctx.restore();
  // 平常偶爾跳一下訊號；爆開前訊號越來越亂
  const gl = (t > 4.4 && t < 4.48 ? 0.3 : 0) + (t > 6.35 && t < 6.42 ? 0.25 : 0) + (t > B - 0.28 && t < B ? 0.6 * lin(t, B - 0.28, B) : 0); nwTear(ctx, t, gl);
  nwScanlines(ctx, 0.22);
  if (after && t < B + 0.12) flash(ctx, (1 - (t - B) / 0.12) * 0.45, '#ffe0e0');
}
function v2NwScene(ctx, t) {
  const T = NW_T;
  if (t < T.open) { nwIntro(ctx, t); return; }
  if (t < T.wipe1) nwOpener(ctx, t);
  if (t >= T.wipe0) {
    if (t < T.wipe1) { const x = -400 + (W + 900) * eio(lin(t, T.wipe0, T.wipe1)); ctx.save(); ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(x - 260, 0); ctx.lineTo(x - 460, H); ctx.lineTo(-10, H); ctx.clip(); nwStudio(ctx, t); ctx.restore(); nwWipe(ctx, x); }
    else nwStudio(ctx, t);
  }
}
function v2NwD4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'crt', pre: v2NwScene }); }
VARS.d4[3] = { name: '緊急快報', fn: v2NwD4, dur: NW_T.dur };
