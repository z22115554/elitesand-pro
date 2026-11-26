
// ======================= 斗內 d5・夜市「夜市大獎」（射氣球攤） =======================
// 2026-11-26 使用者不喜歡第一版（招牌牆＋收據），整支重做成夜市最熱鬧的「射氣球」攤：
//   開場：攤位上一整面彩色氣球牆，準星跟著配樂節拍一顆一顆射破，破掉的洞後面露出藏著的大字（頭獎）
//   高潮：最後瞄準中間的金色大氣球 → 停住 → 「砰」→ 整面氣球從中間連鎖爆開，大字整個亮出來
//   中段：「頭獎兌換券」滑進來，斗內者的名字、留言（一個字一個字打出來）、金額
//   結尾：攤位的條紋遮雨棚，招牌上是標題；剩下的氣球全飛上天、煙火；中間角色，左邊兌換券，右邊獎章緞帶
const MK_T = { P: 60 / 140, b0: 0.219, aim: 3.3, bang: 4.076, ticket: 4.6, type0: 4.95, type1: 5.95, boom: 6.648, dur: 13.0 };   // P：配樂一拍（140 BPM），b0：配樂第一拍
const MK_POPS = Array.from({ length: 12 }, (_, k) => MK_T.b0 + MK_T.P * (1.5 + k * 0.5));   // 前 12 槍：每半拍一槍，對著配樂
const MK_BOARD = { x0: 230, x1: 1690, y0: 210, y1: 900 };
const MK_COLS = ['#ff4a6a', '#ffd24a', '#5ad8ff', '#ff8ab0', '#8a5aff', '#5aff8a', '#ff9a3a'];
let _mkBalloons = null;
function mkBalloonsLayout() {   // 9×4 的氣球，中間兩格換成一顆金色大氣球
  if (_mkBalloons) return _mkBalloons; const out = [], cx = 960, cy = 512;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) {
    if (c === 4 && (r === 1 || r === 2)) continue;
    const x = 311 + c * 162 + (r % 2 ? 18 : -18), y = 285 + r * 152;
    out.push({ x, y, r: 60 + R(c * 7 + r, 3) * 8, col: MK_COLS[(c * 3 + r * 2) % MK_COLS.length], ph: R(c, r + 5) * 6.28, d: Math.hypot(x - cx, y - cy) });
  }
  const order = [3, 30, 11, 22, 6, 27, 15, 1, 33, 19, 9, 25];   // 前 12 槍射哪幾顆（左右上下輪流，不連著打同一區）
  order.forEach((idx, k) => { out[idx].pop = MK_POPS[k]; });
  for (const b of out) if (b.pop === undefined) b.pop = MK_T.bang + 0.06 + b.d / 1900;   // 其餘在大氣球破掉後從中間往外連鎖爆
  _mkBalloons = { list: out, gold: { x: cx, y: cy, r: 118, pop: MK_T.bang } };
  return _mkBalloons;
}
function mkBalloon(ctx, x, y, r, col, t, ph, gold = false) {   // 一顆氣球（亮面＋高光＋綁口＋線）
  const sw = Math.sin(t * 2.2 + ph) * 0.05, by = y + Math.sin(t * 1.8 + ph) * 4;
  ctx.save(); ctx.translate(x, by); ctx.rotate(sw);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, r * 1.12); ctx.quadraticCurveTo(10, r * 1.5, 0, r * 1.95); ctx.stroke();
  const gr = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.08, 0, 0, r * 1.15);
  if (gold) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#fff2a0'); gr.addColorStop(0.6, '#ffc21a'); gr.addColorStop(1, '#b06a00'); }
  else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.22, col); gr.addColorStop(1, col); }
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.86, r, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-9, r * 0.98); ctx.lineTo(9, r * 0.98); ctx.lineTo(0, r * 1.14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.16, r * 0.26, -0.5, 0, 7); ctx.fill();
  ctx.restore();
}
function mkPopFx(ctx, x, y, r, col, l, big = false) {   // 氣球破掉：橡皮碎片往外噴＋閃光＋小彩紙＋「POP!」
  if (l < 0 || l > 0.7) return; const p = l / 0.7;
  ctx.save();
  if (l < 0.12) { ctx.globalCompositeOperation = 'lighter'; star4(ctx, x, y, r * (big ? 3.2 : 1.8) * (1 - l / 0.12), '#ffffff', 1 - l / 0.12); ctx.globalCompositeOperation = 'source-over'; }
  const n = big ? 26 : 12;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + R(i, 7), v = (big ? 900 : 520) * (0.6 + R(i, 8) * 0.6), px = x + Math.cos(a) * v * l, py = y + Math.sin(a) * v * l + 900 * l * l;
    ctx.globalAlpha = 1 - p; ctx.fillStyle = i % 3 ? col : MK_COLS[i % MK_COLS.length]; ctx.save(); ctx.translate(px, py); ctx.rotate(l * 12 + i); ctx.fillRect(-9, -5, 18, 10); ctx.restore(); }
  if (!big && l < 0.45) { ctx.globalAlpha = 1 - l / 0.45; fitText(ctx, 'POP!', x + 30, y - r - 20 - l * 60, 180, "54px 'Dela Gothic One'", '#ffffff', '#3a0a20', 12, 'center'); }
  ctx.restore();
}
function mkCross(ctx, x, y, t, lock = 0) {   // 射擊攤的準星（紅色圓圈＋十字；瞄準時縮小、變亮）
  const s = 1 - lock * 0.3, a = 0.9 + 0.1 * Math.sin(t * 20);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha *= a; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(20,0,10,0.6)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(0, 0, 70, 0, 7); ctx.stroke();
  ctx.strokeStyle = lock > 0.5 ? '#ffe14a' : '#ff2a4a'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 70, 0, 7);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(dx * 40, dy * 40); ctx.lineTo(dx * 100, dy * 100); } ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill();
  ctx.restore();
}
function mkBulbs(ctx, t, y0, sag, on, x0 = -80, x1 = W + 80, n = 26, chase = -1) {   // 一串燈泡（電線下垂；chase＝跟著拍子跑）
  ctx.save(); ctx.strokeStyle = '#1a1210'; ctx.lineWidth = 3; ctx.beginPath();
  for (let i = 0; i <= 40; i++) { const u = i / 40, x = x0 + (x1 - x0) * u, y = y0 + sag * 4 * u * (1 - u); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke();
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = x0 + (x1 - x0) * u, y = y0 + sag * 4 * u * (1 - u) + 14, col = ['#ffd27a', '#ff8a5a', '#fff2c0', '#7ae0ff'][i % 4];
    ctx.fillStyle = on > 0 ? col : '#3a3028'; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill();
    if (on > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = on * (chase >= 0 ? (((i + chase) % 3) === 0 ? 1 : 0.45) : 0.75 + 0.25 * Math.sin(t * 6 + i)); ctx.drawImage(tintDot(col), x - 30, y - 30, 60, 60); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } }
  ctx.restore();
}
function mkAwning(ctx, t, y1 = 150) {   // 攤位的條紋遮雨棚（下緣波浪）
  const sw = 120;
  for (let k = -1; k < W / sw + 1; k++) { ctx.fillStyle = k % 2 ? '#fff4e0' : '#e8283a'; ctx.beginPath(); ctx.moveTo(k * sw, -80); ctx.lineTo((k + 1) * sw, -80); ctx.lineTo((k + 1) * sw, y1); ctx.arc(k * sw + sw / 2, y1, sw / 2, 0, Math.PI); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-80, y1 - 26, W + 160, 10);
}
function mkStall(ctx, t, o = {}) {   // 射氣球攤：夜空、柱子、氣球牆（含藏著的大字）、遮雨棚、燈泡
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#1a0c3a'); sky.addColorStop(0.6, '#5a1a4a'); sky.addColorStop(1, '#a8402a'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 24; i++) { const c = ['#ff8a4a', '#ffd27a', '#ff4a6a', '#7ae0ff'][i % 4], s = 90 + R(i, 5) * 150; ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 2 + i); ctx.drawImage(tintDot(c), R(i, 6) * W - s / 2, 760 + R(i, 7) * 320 - s / 2, s, s); } ctx.restore();
  for (const x of [80, 1780]) { ctx.fillStyle = '#5a2a14'; ctx.fillRect(x, 100, 60, H); ctx.fillStyle = '#7a3e1e'; ctx.fillRect(x + 8, 100, 14, H); }
  // 氣球牆
  const B = MK_BOARD; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.fillStyle = '#123a4a'; ctx.beginPath(); ctx.roundRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0, 20); ctx.fill(); ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.04)'; for (let x = B.x0 + 30; x < B.x1; x += 60) ctx.fillRect(x, B.y0, 3, B.y1 - B.y0);   // 布紋
  // 藏在氣球後面的大字（頭獎）：洞越多露越多；全破之後發光
  const rv = o.reveal ?? 0, L0 = mkBalloonsLayout(), tt0 = o.tb ?? t;
  ctx.save(); ctx.beginPath(); ctx.roundRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0, 20); ctx.clip();
  if (rv <= 0) {   // 還沒全破：大字只從「被射破的洞」露出來（洞在破的瞬間張開）
    ctx.beginPath(); let any = false;
    for (const b of L0.list) { const l = tt0 - b.pop; if (l > 0) { const rr = b.r * 1.25 * eo5(Math.min(1, l / 0.15)); ctx.moveTo(b.x + rr, b.y); ctx.arc(b.x, b.y, rr, 0, 7); any = true; } }
    if (!any) ctx.rect(0, 0, 0, 0); ctx.clip();
  }
  if (rv > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = rv; godRays(ctx, 960, 540, 16, 'rgba(255,220,120,0.35)', t * 0.5, 1200, 0.45, 12); ctx.restore(); }
  const pg = ctx.createLinearGradient(0, -170, 0, 170); pg.addColorStop(0, '#fff6c0'); pg.addColorStop(0.5, '#ffc21a'); pg.addColorStop(1, '#ff7a00');
  ctx.save(); ctx.translate(960, 555); const sc = 1 + rv * 0.06 + (o.pk || 0) * 0.05; ctx.scale(sc, sc);
  fitText(ctx, LX('mkPrize'), 0, 0, 1180, "900 330px 'Noto Sans TC'", pg, '#4a1a00', 26, 'center');
  ctx.restore();
  if (rv > 0 && o.box) dbgBoxC(ctx, 'text', 'prize', 960, 555, 1180, 330);
  ctx.restore();
  ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0, 20); ctx.stroke();
  // 氣球
  const L = mkBalloonsLayout(), tt = o.tb ?? t;
  for (const b of L.list) { if (tt < b.pop) mkBalloon(ctx, b.x, b.y, b.r, b.col, t, b.ph); }
  if (tt < L.gold.pop) mkBalloon(ctx, L.gold.x, L.gold.y, L.gold.r * (1 + (o.goldPulse || 0) * 0.05), null, t, 0, true);
  if (o.fx !== false) { for (const b of L.list) mkPopFx(ctx, b.x, b.y, b.r, b.col, tt - b.pop); mkPopFx(ctx, L.gold.x, L.gold.y, L.gold.r, '#ffc21a', tt - L.gold.pop, true); }
  mkAwning(ctx, t, 150); mkBulbs(ctx, t, 168, 30, 1, -80, W + 80, 30, o.bn ?? -1);
}
// ---------- 頭獎兌換券（名字、留言、金額） ----------
function mkTicket(ctx, t, x, y, w, h, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0);
  const shape = () => { ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, -30); ctx.arc(w / 2, 0, 30, -Math.PI / 2, Math.PI / 2, true); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.lineTo(-w / 2, 30); ctx.arc(-w / 2, 0, 30, Math.PI / 2, -Math.PI / 2, true); ctx.closePath(); };
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12; const gb = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gb.addColorStop(0, '#fff2a0'); gb.addColorStop(0.5, '#ffb21a'); gb.addColorStop(1, '#ffe27a'); ctx.fillStyle = gb; shape(); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, 16); ctx.fill();
  ctx.strokeStyle = '#e8283a'; ctx.lineWidth = 4; ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.roundRect(-w / 2 + 36, -h / 2 + 36, w - 72, h - 72, 12); ctx.stroke(); ctx.setLineDash([]);
  // 上：標頭與「頭獎」章
  const top = -h / 2 + 36, hh = 92;
  ctx.fillStyle = '#e8283a'; ctx.beginPath(); ctx.roundRect(-w / 2 + 36, top, w - 72, hh, [12, 12, 0, 0]); ctx.fill();
  fitText(ctx, '★ PRIZE TICKET ★', -w / 2 + 70, top + hh / 2, w * 0.5, "44px 'Dela Gothic One'", '#fff6c0', null, 0, 'left');
  fitText(ctx, LX('mkPrize'), w / 2 - 70, top + hh / 2 + 2, w * 0.3, "900 62px 'Noto Sans TC'", '#ffe14a', '#5a0010', 10, 'right');
  // 名字
  const ny = top + hh + 56; fitText(ctx, 'FROM', -w / 2 + 70, ny, 140, "34px 'Dela Gothic One'", '#e8283a', null, 0, 'left'); fitText(ctx, P.name, -w / 2 + 200, ny, w - 290, "900 52px 'Noto Sans TC'", '#2a1a10', null, 0, 'left');
  if (o.box !== false) dbgBox(ctx, 'text', 'tk-name', -w / 2 + 200, ny - 30, w / 2 - 90, ny + 30);
  // 金額（下）
  const ay = h / 2 - 36 - 58; ctx.fillStyle = 'rgba(232,40,58,0.08)'; ctx.fillRect(-w / 2 + 36, ay - 50, w - 72, 100);
  fitText(ctx, 'TOTAL', -w / 2 + 70, ay, 160, "34px 'Dela Gothic One'", '#e8283a', null, 0, 'left');
  fitText(ctx, P.amountText, w / 2 - 70, ay, w - 330, "80px 'Dela Gothic One'", '#1a1008', null, 0, 'right');
  if (o.box !== false) dbgBox(ctx, 'text', 'amount', -w / 2 + 250, ay - 44, w / 2 - 70, ay + 44);
  // 中：留言
  const my0 = ny + 44, my1 = ay - 60, mh = my1 - my0;
  if (P.msg) drawMsg(ctx, P.msg, 0, my0 + mh / 2, w - 160, mh, { max: o.max ?? 62, min: 22, weight: 900, fill: '#2a1a10', reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, my0 + mh / 2, w - 200, "900 64px 'Noto Sans TC'", '#2a1a10', null, 0, 'center'); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, my0 + mh / 2, w - 200, 70); }
  ctx.restore();
}
function mkRosette(ctx, t, x, y, s, k) {   // 獎章緞帶（頭獎）
  if (k <= 0) return; const sc = s * (k < 1 ? eback(k, 2) : 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.6) * 0.05); ctx.scale(sc, sc);
  for (const sd of [-1, 1]) { ctx.fillStyle = sd < 0 ? '#c8182a' : '#e8283a'; ctx.beginPath(); ctx.moveTo(sd * 30, 60); ctx.lineTo(sd * 110, 330); ctx.lineTo(sd * 70, 300); ctx.lineTo(sd * 40, 345); ctx.lineTo(sd * -30, 80); ctx.closePath(); ctx.fill(); }
  ctx.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, r = i % 2 ? 150 : 172; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = '#e8283a'; ctx.fill();
  const gg = ctx.createRadialGradient(-30, -30, 10, 0, 0, 130); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.6, '#ffc21a'); gg.addColorStop(1, '#c87800'); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, 126, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 108, 0, 7); ctx.stroke();
  fitText(ctx, LX('mkPrize'), 0, 4, 190, "900 96px 'Noto Sans TC'", '#e8283a', '#ffffff', 10, 'center');
  ctx.restore();
}
function v2MkPre(ctx, t) {
  const T = MK_T, app = eo(lin(t, 0, 0.45)), L = mkBalloonsLayout(), bt = beatK(t, T.b0, T.P), bn = Math.max(0, beatN(t, T.b0, T.P));
  const hits = MK_POPS.map((p) => [p, 0.22]).concat([[T.bang, 1.2]]), pk = decay(t, hits, 12), hs = hitStop(t, [T.bang], 0.08);
  ctx.save(); ctx.globalAlpha = app;
  if (t < T.ticket) {
    // 射氣球：準星在氣球之間跳（每一槍前移到下一顆）
    const lock = lin(t, T.aim, T.bang - 0.3), z = 1.03 + pk * 0.03 + bt * 0.01 + 0.1 * eio(lock) * (t < T.bang ? 1 : 0);
    ctx.save(); camV2(ctx, 960, 540, z); shakeAt(ctx, hs, pk * 16);
    mkStall(ctx, t, { reveal: lin(t, T.bang, T.bang + 0.3), pk, goldPulse: t > T.aim ? Math.abs(Math.sin(t * 9)) : 0, bn, tb: hs });
    let cx = 960, cy = 980;
    const order = L.list.filter((b) => b.pop < T.bang).sort((a, b) => a.pop - b.pop);
    if (t < MK_POPS[0]) { const k = eo5(lin(t, 0.45, MK_POPS[0])); cx = mixv(960, order[0].x, k); cy = mixv(1000, order[0].y, k); }
    else if (t < T.aim) { let i = order.findIndex((b) => b.pop > t); if (i < 0) i = order.length; const a = order[Math.max(0, i - 1)], b = order[Math.min(order.length - 1, i)], k = i >= order.length ? 1 : eo5(lin(t, a.pop + 0.02, Math.max(a.pop + 0.03, b.pop - 0.04))); cx = mixv(a.x, b.x, k); cy = mixv(a.y, b.y, k); }
    else { const last = order[order.length - 1], k = eio(lin(t, T.aim, T.bang - 0.35)), tw = t > T.bang - 0.2 && t < T.bang ? Math.sin((t - T.bang) * 70) * 4 : 0; cx = mixv(last.x, L.gold.x, k) + tw; cy = mixv(last.y, L.gold.y, k); }   // 慢慢瞄準金色大氣球，停住，抖一下
    if (t < T.bang + 0.05) mkCross(ctx, cx, cy, t, lock);
    ctx.restore();
    const hit = MK_POPS.filter((p) => t >= p).length + (t >= T.bang ? 1 : 0);   // 命中數
    if (t > MK_POPS[0] - 0.2 && t < T.bang + 0.4) { ctx.save(); ctx.globalAlpha *= lin(t, MK_POPS[0] - 0.2, MK_POPS[0]); fitText(ctx, `HIT ×${hit}`, 1860, 1010, 400, "64px 'Dela Gothic One'", '#ffe14a', '#3a0a20', 14, 'right'); ctx.restore(); }
    if (t > T.aim && t < T.bang) pcWord(ctx, 'LAST!!', 960, 985, lin(t, T.aim, T.aim + 0.12), { s: 0.75, fill: ['#ffffff', '#ffe14a', '#ff8a00'], stroke: '#3a0a20', rot: -0.03, beat: Math.sin(t * 18) * 0.03 });
    if (t >= T.bang) joyFloat(ctx, t, T.bang, { x0: 100, x1: 1820, y0: 1080, rise: 600, n: 18 });
    if (t >= T.bang && t < T.bang + 0.12) flash(ctx, (1 - (t - T.bang) / 0.12) * 0.55, '#fff6d0');
  } else {
    // 兌換券：氣球牆（全破、頭獎發光）壓暗，券從下面彈上來
    ctx.save(); camV2(ctx, 960, 540, 1.04 + bt * 0.01); mkStall(ctx, t, { reveal: 1, bn, fx: false, tb: 99 }); ctx.restore();
    ctx.fillStyle = 'rgba(20,6,26,0.55)'; ctx.fillRect(-80, -80, W + 160, H + 160);
    joyFloat(ctx, t, T.bang, { x0: 40, x1: 360, y0: 1080, rise: 640, n: 10 }); joyFloat(ctx, t + 0.5, T.bang, { x0: 1560, x1: 1880, y0: 1080, rise: 640, n: 10 });
    const k = eback(lin(t, T.ticket, T.ticket + 0.35), 1.6), n = msgLen() || 6;
    mkTicket(ctx, t, 960, 560 + (1 - k) * 900, 1280, 640, { rot: -0.02 * k, reveal: n * lin(t, T.type0, T.type1), box: k >= 1 && t > T.ticket + 0.4 });
    mascotV2(ctx, t, lin(t, T.ticket + 0.2, T.ticket + 0.5), 230, 860 - bt * 30, 280);
  }
  ctx.restore();
}
function v2MkFin(ctx, m, t) {
  const T0 = 0.5, hits = [[0, 1.0], [T0, 0.9], [0.8, 0.5]]; for (let b = 1.2; b < 5.4; b += 0.5) hits.push([b, 0.2]);
  const pk = decay(m, hits, 12), bt = beatK(m, 0, MK_T.P), bn = beatN(m, 0, MK_T.P);
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.04 + Math.min(m, 5.5) * 0.004 + bt * 0.012); shakeAt(ctx, t, 2 + pk * 22);
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#2a0c4a'); sky.addColorStop(0.55, '#8a2a5a'); sky.addColorStop(1, '#ff8a4a'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [ts, x, y, hue, sd] of [[0.1, 640, 330, 30, 1], [0.45, 1300, 300, 340, 2], [0.9, 860, 260, 50, 3], [1.4, 1460, 380, 190, 4], [2.0, 520, 420, 10, 5], [2.7, 1240, 280, 300, 6], [3.4, 960, 360, 45, 7]]) fwBurst(ctx, x, y, m - ts, 1.4, 72, 300, hue, sd, 5); ctx.restore();
  balloons(ctx, m, 0.0, { x0: 160, x1: 1760, n: 26 });   // 剩下的氣球全飛上天
  for (const x of [80, 1780]) { ctx.fillStyle = '#5a2a14'; ctx.fillRect(x, 100, 60, H); ctx.fillStyle = '#7a3e1e'; ctx.fillRect(x + 8, 100, 14, H); }
  // 中間：角色
  const gk = lin(m, 0.08, 0.44);
  if (gk > 0 && GIRL) { const e = eo5(gk), gh = 1600 * (1 + pk * 0.016), gy = 260 + gh / 2 + (1 - e) * 900 + Math.sin(t * 2.1) * 6 - bt * 16; girlV2(ctx, 1090, gy, gh, t, { rot: 0, col: '#ff6a3a' }); }
  // 右：獎章緞帶；左：兌換券
  mkRosette(ctx, t, 1650, 560, 0.9 * (1 + pk * 0.04), lin(m, T0 + 0.45, T0 + 0.7));
  const tk = eo5(lin(m, 0.05, 0.42)); mkTicket(ctx, t, 470 - (1 - tk) * 900, 650, 820, 640, { rot: -0.03, max: 40, box: tk >= 1 });
  mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), 1640, 925, 240, true);
  joyFloat(ctx, m, 0.5, { x0: 1380, x1: 1900, y0: 1080, rise: 700, n: 14, size: 30 });
  confetti(ctx, m, 0.05, 90, ['#ffd27a', '#ff5a3a', '#ffffff', '#ff8ab0', '#7ae0ff'], 7);
  // 上：遮雨棚＋燈泡＋標題
  mkAwning(ctx, t, 120); mkBulbs(ctx, t, 140, 26, 1, -80, W + 80, 30, bn);
  if (m >= T0) slamFx(ctx, 960, 132, m - T0);
  heroTitle(ctx, t, 960, 132, lin(m, T0, T0 + 0.18), { maxW: 1200, rot: -0.02, pk, depth: 14, s: 0.76 });
  ctx.restore();
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.3, '#fff0d0');
}
function v2Market5(ctx, t) { runV2(ctx, t, { T: MK_T.boom, cutA: 0.8, cutCol: '#fff4e0', exit: 0.55, exitKind: 'slice', pre: v2MkPre, fin: v2MkFin }); }
VARS.d5[1] = { name: '夜市大獎', fn: v2Market5, dur: MK_T.dur };
