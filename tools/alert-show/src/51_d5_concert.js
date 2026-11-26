
// ======================= 斗內 d5・演唱會「全場起立」 =======================
// 劇本：巨蛋暗場、手機燈點點 → 中央大螢幕通電，打出斗內者的留言（鏡頭慢慢推近，讓觀眾讀得到）
//       → 觀眾席的螢光棒由左到右換成金色（人浪）→ 全場再暗、四盞追光一盞一盞打到舞台中央、停住
//       → 紙帶炮＋火柱炸開，角色從舞台下升起；結尾是「大螢幕構圖」：左邊大螢幕放留言與金額，右邊角色，標題在下方。
// 跟贈訂的「演唱會轉播」分開：那支是轉播鏡頭（字幕條結尾），這支是現場的大螢幕＋紙帶炮，留言才是主角。
const CC_T = { on: 1.55, type0: 2.05, type1: 4.95, wave0: 3.0, wave1: 4.6, dark: 5.75, spots: [5.95, 6.15, 6.35, 6.5], boom: 6.85, dur: 13.0, P: 60 / 170 };   // P：配樂一拍（170 BPM，配樂第一拍對在 on 與 boom）
const CC_JUMBO = { w: 1000, h: 540 };   // 大螢幕內容的座標系（畫的時候再縮放）
let _ccDots = null;
function ccDots() {   // 觀眾席的光點：左右看台＋場地，位置固定（照透視排成一排一排）
  if (_ccDots) return _ccDots; const out = [];
  const stand = (side) => { for (let r = 0; r < 14; r++) { const v = r / 13, y = 430 + v * 470, x0 = side < 0 ? -60 : 1980, x1 = side < 0 ? 560 - v * 160 : 1360 + v * 160, n = 22 + r * 3;
    for (let i = 0; i < n; i++) { const u = (i + R(r * 97 + i, side + 5) * 0.8) / n; out.push({ x: x0 + (x1 - x0) * u, y: y + (R(i, r + 9) - 0.5) * 10 - (side < 0 ? 1 - u : u) * 60 * (1 - v), s: 0.55 + v * 0.9, ph: R(i * 7 + r, 3) * 6.28, h: R(i, r * 3 + side) }); } } };
  stand(-1); stand(1);
  for (let r = 0; r < 9; r++) { const v = r / 8, y = 790 + v * 150, n = 40 + r * 6; for (let i = 0; i < n; i++) { const u = (i + R(i, r + 40) * 0.9) / n; out.push({ x: 380 - v * 420 + u * (1160 + v * 840), y: y + (R(i, r + 41) - 0.5) * 12, s: 0.8 + v * 0.8, ph: R(i, r + 42) * 6.28, h: R(i, r + 43) }); } }
  return (_ccDots = out);
}
const CC_HUES = ['#ff5ab0', '#5ad8ff', '#b07aff', '#ffffff'];
function ccPenlights(ctx, t, o = {}) {   // o.phone 0..1 手機白燈、o.wave 人浪進度（-1 沒有）、o.gold 全金色
  const dots = ccDots(), wx = (o.wave ?? -1) * 2400 - 240;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0, st = o.step || 1; i < dots.length; i += st) {
    const d = dots[i], gold = o.gold || (o.wave >= 0 && d.x < wx), lift = o.wave >= 0 ? Math.exp(-Math.pow((d.x - wx) / 160, 2)) : 0;
    const sw = Math.sin(t * (gold ? 6 : 3.4) + d.ph), col = (o.phone ?? 0) > 0.5 ? '#f4f6ff' : gold ? '#ffd24a' : CC_HUES[Math.floor(d.h * 4)];
    const sz = (o.phone > 0.5 ? 9 : 15) * d.s * (1 + lift * 0.9), a = (o.phone > 0.5 ? 0.5 + 0.5 * Math.sin(t * 5 + d.ph * 3) : 0.75) * (o.a ?? 1);
    ctx.globalAlpha = clamp(a); ctx.drawImage(tintDot(col), d.x + sw * 6 * d.s - sz, d.y - lift * 34 * d.s - sz - (gold ? Math.abs(sw) * 8 * d.s : 0), sz * 2, sz * 2);
  }
  ctx.restore();
}
function ccCrowd(ctx, t, y0, sc, hueFn, jump) {   // 前排觀眾剪影＋螢光棒（顏色可指定）
  for (let rw = 1; rw >= 0; rw--) { const n = Math.round(30 / sc) + rw * 3;
    for (let i = 0; i < n; i++) { const x = (i + 0.5 + (rw % 2) * 0.5) * W / n + (R(i, 1 + rw) - 0.5) * 30, y = y0 - rw * 90 * sc + R(i, 2 + rw) * 50 * sc - (jump ? jump(i, rw) : 0), hr = (42 + R(i, 3) * 10) * sc, wave = Math.sin(t * 7 + i * 0.6 + rw) * 0.5;
      const sp = stickSprite(hueFn(i, rw, x), sc);
      ctx.save(); ctx.translate(x + 44 * sc, y + 10 * sc); ctx.rotate(wave); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(sp.c, -8 * sc - sp.pad, -150 * sc - sp.pad); ctx.restore();
      ctx.fillStyle = rw ? '#140a26' : '#07030f'; ctx.beginPath(); ctx.arc(x, y + hr, hr, 0, 7); ctx.fill(); ctx.fillRect(x - hr * 1.3, y + hr * 1.6, hr * 2.6, 400); } }
}
function ccTruss(ctx, t, y, on) {   // 天花板的燈架＋一排電腦燈
  ctx.save(); ctx.fillStyle = '#1c1830'; ctx.fillRect(-80, y - 16, W + 160, 32); ctx.strokeStyle = '#3a3456'; ctx.lineWidth = 3; ctx.beginPath();
  for (let x = -80; x < W + 80; x += 40) { ctx.moveTo(x, y - 16); ctx.lineTo(x + 20, y + 16); ctx.lineTo(x + 40, y - 16); } ctx.stroke();
  for (let i = 0; i < 12; i++) { const x = 90 + i * 158; ctx.fillStyle = '#0c0a18'; ctx.fillRect(x - 22, y + 14, 44, 30); if (on > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = on * (0.6 + 0.4 * Math.sin(t * 9 + i)); ctx.drawImage(tintDot(i % 2 ? '#ffd9a0' : '#c9b8ff'), x - 26, y + 18, 52, 52); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } }
  ctx.restore();
}
function ccBeam(ctx, x0, y0, x1, y1, w0, w1, a, col = '255,244,214') {   // 追光：上窄下寬，兩側柔邊（不用模糊濾鏡）
  if (a <= 0) return; const ang = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
  ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang - Math.PI / 2); ctx.globalCompositeOperation = 'lighter';
  for (const [k, al] of [[1.6, 0.18], [1.0, 0.45], [0.55, 0.6]]) { const gr = ctx.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(${col},${a * al})`); gr.addColorStop(1, `rgba(${col},${a * al * 0.35})`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-w0 * k / 2, 0); ctx.lineTo(w0 * k / 2, 0); ctx.lineTo(w1 * k / 2, len); ctx.lineTo(-w1 * k / 2, len); ctx.fill(); }
  ctx.restore();
}
function ccPool(ctx, x, y, r, a) {   // 追光打在舞台上的光圈
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(1, 0.26); ctx.drawImage(tintDot('#fff3d6'), -r, -r, r * 2, r * 2); ctx.restore();
}
const CC_WASH = ['255,90,176', '90,216,255', '255,210,74', '176,122,255', '120,255,160', '255,140,60'];
function ccWash(ctx, t, a, n0) {   // 天花板的彩色搖頭燈：六道光一直掃，每一拍換一次顏色
  if (a <= 0) return;
  for (let i = 0; i < 6; i++) { const x = 160 + i * 320, sw = Math.sin(t * 1.6 + i * 1.3) * 520, col = CC_WASH[(i + n0) % CC_WASH.length];
    ccBeam(ctx, x, 60, x + sw, 1000, 26, 300, a * 0.5, col); }
}
let _ccGrid = null;
function ccGrid() {   // 大螢幕的 LED 點陣（一次畫好）
  if (_ccGrid) return _ccGrid; const c = mk(CC_JUMBO.w, CC_JUMBO.h), x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.32)';
  for (let i = 0; i < CC_JUMBO.w; i += 5) x.fillRect(i, 0, 1.4, CC_JUMBO.h); for (let j = 0; j < CC_JUMBO.h; j += 5) x.fillRect(0, j, CC_JUMBO.w, 1.4);
  const v = x.createRadialGradient(500, 270, 200, 500, 270, 620); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)'); x.fillStyle = v; x.fillRect(0, 0, CC_JUMBO.w, CC_JUMBO.h);
  return (_ccGrid = c);
}
// 大螢幕：(cx, cy) 中心、w 寬（高照比例）。o.open 通電進度 0..1、o.reveal 留言打到第幾個字、o.amt 金額出現 0..1、o.dim 暗掉、o.pk 拍點
function ccJumbo(ctx, t, cx, cy, w, o = {}) {
  const s = w / CC_JUMBO.w, JW = CC_JUMBO.w, JH = CC_JUMBO.h, open = o.open ?? 1; if (open <= 0 && !o.off) return;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.fillStyle = '#05040c'; ctx.fillRect(-JW / 2 - 22, -JH / 2 - 22, JW + 44, JH + 44); ctx.strokeStyle = '#4a4466'; ctx.lineWidth = 6; ctx.strokeRect(-JW / 2 - 22, -JH / 2 - 22, JW + 44, JH + 44);
  if (o.chase) {   // 外框一圈跑馬燈（跟著拍子跑）
    const per = 2 * (JW + JH + 88), nb = 64; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < nb; i++) { let d = i / nb * per, px, py; const w2 = JW + 44, h2 = JH + 44; if (d < w2) { px = -w2 / 2 + d; py = -h2 / 2; } else if ((d -= w2) < h2) { px = w2 / 2; py = -h2 / 2 + d; } else if ((d -= h2) < w2) { px = w2 / 2 - d; py = h2 / 2; } else { d -= w2; px = -w2 / 2; py = h2 / 2 - d; }
      const on = ((i + o.chase) % 4) < 2; ctx.globalAlpha = on ? 0.95 : 0.25; ctx.drawImage(tintDot(['#ff5ab0', '#5ad8ff', '#ffd24a', '#b07aff', '#78ffa0', '#ff8c3c'][i % 6]), px - 16, py - 16, 32, 32); }
    ctx.restore();
  }
  if (open <= 0) {   // 還沒通電：深色玻璃＋一道反光，看得出那裡有一面大螢幕
    const gl = ctx.createLinearGradient(-JW / 2, -JH / 2, JW / 2, JH / 2); gl.addColorStop(0, '#0c0a1c'); gl.addColorStop(0.48, '#141030'); gl.addColorStop(0.5, '#221c46'); gl.addColorStop(0.52, '#141030'); gl.addColorStop(1, '#08060f');
    ctx.fillStyle = gl; ctx.fillRect(-JW / 2, -JH / 2, JW, JH); ctx.globalAlpha *= 0.6; ctx.drawImage(ccGrid(), -JW / 2, -JH / 2); ctx.restore(); return;
  }
  ctx.save(); const oy = open < 1 ? Math.max(0.006, eo(open)) : 1; ctx.beginPath(); ctx.rect(-JW / 2, -JH / 2 * oy, JW, JH * oy); ctx.clip();
  const bg = ctx.createLinearGradient(0, -JH / 2, 0, JH / 2); bg.addColorStop(0, '#120a34'); bg.addColorStop(1, '#2a0a3e'); ctx.fillStyle = bg; ctx.fillRect(-JW / 2, -JH / 2, JW, JH);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35;   // 背景緩慢流動的色光
  for (let i = 0; i < 3; i++) { const bx = Math.sin(t * 0.7 + i * 2.1) * 360, by = Math.cos(t * 0.5 + i * 1.7) * 160; ctx.drawImage(tintDot(['#ff4aa0', '#3a8cff', '#ffb43a'][i]), bx - 420, by - 420, 840, 840); }
  ctx.restore();
  ctx.drawImage(ccGrid(), -JW / 2, -JH / 2);   // LED 點陣只蓋在底色上，字要清楚
  const msg = P.msg, yTop = -JH / 2;
  // 上方：MESSAGE 標籤＋斗內者
  ctx.fillStyle = '#ff3d8b'; ctx.beginPath(); ctx.roundRect(-JW / 2 + 34, yTop + 26, 214, 58, 29); ctx.fill();
  fitText(ctx, 'MESSAGE', -JW / 2 + 141, yTop + 56, 180, "34px 'Dela Gothic One'", '#ffffff', null, 0, 'center');
  fitText(ctx, LX('from', P.name), JW / 2 - 36, yTop + 56, 640, "900 40px 'Noto Sans TC'", '#ffe9a8', null, 0, 'right');
  if (o.amt !== 0 && o.box !== false) dbgBox(ctx, 'text', 'jumbo-name', JW / 2 - 676, yTop + 30, JW / 2 - 36, yTop + 82);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-JW / 2 + 34, yTop + 104, JW - 68, 3);
  // 中間：留言（沒有留言就放大大的謝謝）
  if (msg) drawMsg(ctx, msg, 0, 8, JW - 110, 268, { max: 62, min: 24, fill: '#ffffff', glow: 'rgba(160,200,255,0.6)', glowB: 14, reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.save(); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, 6, JW - 140, "900 96px 'Noto Sans TC'", '#ffffff', null, 0, 'center'); ctx.restore(); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, 6, JW - 140, 110); }
  // 打字游標
  if (o.reveal !== undefined && o.reveal < Array.from(msg).length && Math.floor(t * 4) % 2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(JW / 2 - 80, 120, 22, 40); }
  // 下方：金額
  const ak = o.amt ?? 1;
  if (ak > 0) { ctx.save(); ctx.translate(0, JH / 2 - 76); const sc = (ak < 1 ? eback(ak, 2.2) : 1) * (1 + (o.pk || 0) * 0.08); ctx.scale(sc, sc);
    const gg = ctx.createLinearGradient(0, -46, 0, 46); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.5, '#ffd21a'); gg.addColorStop(1, '#ff9a00');
    ctx.save(); ctx.shadowColor = 'rgba(255,190,40,0.85)'; ctx.shadowBlur = 34; fitText(ctx, P.amountText, 0, 0, JW - 160, "92px 'Dela Gothic One'", '#3a1400', '#3a1400', 18, 'center'); ctx.restore();   // 先畫一層發光的深色底
    fitText(ctx, P.amountText, 0, 0, JW - 160, "92px 'Dela Gothic One'", gg, '#3a1400', 14, 'center'); ctx.restore();
    if (ak >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'amount', 0, JH / 2 - 76, Math.min(JW - 160, 760), 100); }
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(-JW / 2, ((t * 260) % (JH + 200)) - JH / 2 - 100, JW, 60);   // 掃描亮帶
  if (o.dim) { ctx.fillStyle = `rgba(0,0,0,${o.dim})`; ctx.fillRect(-JW / 2, -JH / 2, JW, JH); }
  ctx.restore();
  if (open < 1) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - open)})`; ctx.fillRect(-JW / 2, -3 - JH / 2 * eo(open), JW, 6 + JH * eo(open)); }
  ctx.restore();
}
function ccArena(ctx, t, o = {}) {   // 全景：天花板燈架、看台、舞台、大螢幕。o.house 場燈亮度、o.jumbo 交給 ccJumbo 的參數
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#05030e'); sky.addColorStop(0.55, '#140a2c'); sky.addColorStop(1, '#0a0418'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ccTruss(ctx, t, 70, o.truss ?? 0);
  ctx.fillStyle = '#0b0718'; ctx.beginPath(); ctx.moveTo(-80, 400); ctx.lineTo(600, 600); ctx.lineTo(600, 780); ctx.lineTo(-80, 1000); ctx.fill(); ctx.beginPath(); ctx.moveTo(W + 80, 400); ctx.lineTo(1320, 600); ctx.lineTo(1320, 780); ctx.lineTo(W + 80, 1000); ctx.fill();
  const hl = o.house ?? 0;
  if (hl > 0) {   // 場燈：開演前暖黃色的場內照明，暗轉時一口氣熄掉
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = hl;
    for (let i = 0; i < 9; i++) { const x = 120 + i * 210; ctx.drawImage(tintDot('#ffd9a0'), x - 60, 120, 120, 120); }
    const wash = ctx.createLinearGradient(0, 150, 0, 1000); wash.addColorStop(0, 'rgba(255,200,140,0.22)'); wash.addColorStop(1, 'rgba(255,170,110,0.08)'); ctx.fillStyle = wash; ctx.fillRect(-80, 150, W + 160, 930);
    ctx.restore();
  }
  ccPenlights(ctx, t, o.lights || {});
  // 舞台與兩側音箱塔
  ctx.fillStyle = '#100a1e'; ctx.fillRect(330, 140, 120, 600); ctx.fillRect(1470, 140, 120, 600);
  ctx.fillStyle = '#1a1030'; ctx.beginPath(); ctx.moveTo(470, 690); ctx.lineTo(1450, 690); ctx.lineTo(1540, 770); ctx.lineTo(380, 770); ctx.fill();
  ctx.fillStyle = `rgba(255,90,176,${0.55 + 0.45 * (o.edge ?? 0)})`; ctx.fillRect(380, 766, 1160, 6);
  if (o.wash > 0) { ccWash(ctx, t, o.wash, o.washN || 0); lasersV2(ctx, t, 7, 0.28 * o.wash); }   // 搖頭燈與雷射在大螢幕後面，不掃過留言
  ccJumbo(ctx, t, 960, 380, 900, o.jumbo || { open: 0, off: true });
}
function v2CcPre(ctx, t) {
  const T = CC_T, app = eo(lin(t, 0, 0.45)), push = eio(lin(t, T.type0 - 0.2, T.dark - 0.1)), zoom = 1.0 + 0.04 * lin(t, 0, T.on) + 0.7 * push;
  const dark = lin(t, T.dark, T.dark + 0.22), n = msgLen() || 6, rev = n * lin(t, T.type0, T.type1), house = 1 - lin(t, 0.72, 0.9);
  const pk = decay(t, [[0.72, 0.4], [T.on, 0.5], ...T.spots.map((s) => [s, 0.35])], 10);
  ctx.save(); ctx.globalAlpha = app;
  // 鏡頭：推近大螢幕，同時把大螢幕移到畫面正中間（推到底大螢幕約 1570 寬，四邊都留得住）
  const P = T.P, bt = beatK(t, T.on, P * 2, T.dark), bn = Math.max(0, beatN(t, T.on, P));
  ctx.save(); ctx.translate(960, 380 + 160 * push); ctx.scale(zoom + pk * 0.02 + bt * 0.012, zoom + pk * 0.02 + bt * 0.012); ctx.translate(-960, -380); shakeAt(ctx, t, pk * 8);
  ccArena(ctx, t, { truss: lin(t, T.on, T.on + 0.4) * (1 - dark), edge: lin(t, T.on, T.on + 0.3), house, wash: t >= T.on ? lin(t, T.on, T.on + 0.4) * (1 - dark) : 0, washN: bn,
    lights: { phone: t < T.on ? 1 : 0, wave: t > T.wave0 && t < T.dark ? lin(t, T.wave0, T.wave1) : -1, gold: t >= T.wave1, a: (1 - dark * 0.75) * (t < 0.9 ? lin(t, 0.8, 0.9) : 1) },
    jumbo: t >= T.on ? { open: lin(t, T.on, T.on + 0.3), reveal: rev, amt: lin(t, T.type1 + 0.1, T.type1 + 0.4), dim: dark * 0.55, pk, chase: t < T.dark ? bn : 0 } : null });
  ctx.restore();
  // 前排觀眾：鏡頭推近時往下沉，不擋大螢幕下緣的金額
  if (t < T.dark + 0.4) { ctx.save(); camV2(ctx, 960, 1080, 1 + 0.06 * push); ctx.translate(0, push * 300); ccCrowd(ctx, t, 930, 1, (i, rw, x) => (t < T.on ? 220 : (t > T.wave0 && x < lin(t, T.wave0, T.wave1) * 2400 - 240) || t >= T.wave1 ? 46 : [330, 200, 280][(i + rw) % 3]), (i) => (t >= T.on ? beatK(t + (i % 2) * P, T.on, P * 2, T.dark) * 26 : 0)); ctx.restore(); }
  if (t > T.on + 0.3 && t < T.dark) { joyFloat(ctx, t, T.on + 0.3, { x0: 20, x1: 250, y0: 1060, rise: 700, n: 10, a: 1 - dark }); joyFloat(ctx, t + 0.7, T.on + 1.0, { x0: 1670, x1: 1900, y0: 1060, rise: 700, n: 10, a: 1 - dark }); }
  // 再暗場：整個場子壓暗，四盞追光一盞一盞打到舞台中央
  if (dark > 0) {
    ctx.fillStyle = `rgba(2,1,8,${0.72 * dark})`; ctx.fillRect(-80, -80, W + 160, H + 160);
    const tx = 960, ty = 900;
    T.spots.forEach((st, i) => { const a = lin(t, st, st + 0.05), sx = [260, 700, 1220, 1660][i]; ccBeam(ctx, sx, -40, mixv(sx, tx, eo5(lin(t, st, st + 0.18))), ty, 40, 300, a * 0.9); });
    const all = lin(t, T.spots[3], T.spots[3] + 0.08); ccPool(ctx, 960, ty, 330 + 60 * all, 0.5 * lin(t, T.spots[0], T.spots[0] + 0.1) + 0.5 * all);
    if (t > T.spots[3]) { sparkleField(ctx, t, 26, 700, 380, 1220, 900, 0.6 * all); }   // 光束裡的灰塵
  }
  ctx.restore();
  if (t >= T.on && t < T.on + 0.12) flash(ctx, (1 - (t - T.on) / 0.12) * 0.25, '#e8ecff');
}
function v2CcFin(ctx, m, t) {
  const T0 = 0.55, hits = [[0, 1.1], [T0, 0.9], [0.85, 0.55], [2.4, 0.5]]; for (let b = 1.25; b < 5.4; b += 0.45) hits.push([b, 0.22]);
  const pk = decay(m, hits, 12), pal = PAL.rainbow, JX = 590, JY = 455, P = CC_T.P, bt = beatK(m, 0, P * 2), bn = beatN(m, 0, P);
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.04 + Math.min(m, 5.5) * 0.005 + bt * 0.014); shakeAt(ctx, t, 2 + pk * 26);
  // 背景：場內、燈架、看台光點（全金）、雷射
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#0a0420'); sky.addColorStop(0.6, '#2a0c48'); sky.addColorStop(1, '#14061e'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalAlpha = 0.5; rainbowBG2(ctx, t * 2.2, 1500, 340); ctx.restore();
  ccTruss(ctx, t, 40, 1);
  lasersV2(ctx, t, 9, 0.42);
  ccWash(ctx, t, 0.8, bn);
  ccPenlights(ctx, t, { gold: true, a: 0.85, step: 2 });
  balloons(ctx, m, 0.2, { x0: 1120, x1: 1880, n: 14 });   // 結尾大半被大螢幕和角色擋住：光點減半
  fwBurst(ctx, 1240, 150, m - 1.0, 1.3, 70, 300, 40, 3); fwBurst(ctx, 1780, 230, m - 1.45, 1.3, 70, 280, 320, 5); fwBurst(ctx, 1180, 330, m - 2.1, 1.3, 64, 260, 190, 7); fwBurst(ctx, 1700, 120, m - 2.8, 1.3, 70, 300, 50, 9);
  // 角色後面的追光＋光柱
  for (let i = 0; i < 4; i++) { const sx = [980, 1240, 1760, 2000][i]; ccBeam(ctx, sx, -40, 1520 + Math.sin(t * 1.4 + i) * 60, 900, 36, 260, 0.6 * lin(m, 0, 0.2)); }
  lightPillar(ctx, 1520, 1080, 480, 0.85 * Math.exp(-Math.max(0, m - 0.5) * 0.9) + 0.25);
  // 左邊三門紙帶炮畫在大螢幕後面：只從螢幕上方和四周露出來，不擋留言
  silverTapes(ctx, m, 0, { gold: true, n: 55, from: [[120, 1100, -1.62], [520, 1100, -1.5], [930, 1100, -1.42]] });
  confetti(ctx, m, 0.1, 110, ['#ffe27a', '#fff6c0', '#ffffff', '#ff5aa5', '#5ad8ff'], 5);   // 彩紙也在大螢幕後面
  // 大螢幕（左）
  const jk = eo5(lin(m, 0, 0.32)); ccJumbo(ctx, t, JX - (1 - jk) * 80, JY, 1000 * mixv(0.94, 1, jk), { amt: lin(m, 0.85, 1.05), pk, chase: bn + 8 });
  // 角色從舞台下升上來
  const gk = lin(m, 0.08, 0.5);
  if (gk > 0 && GIRL) { const gh = 1640 * (1 + pk * 0.016), gy = 100 + gh / 2 + (1 - eo5(gk)) * 980 + Math.sin(t * 2.1) * 6 - bt * 18; girlV2(ctx, 1530, gy, gh, t, { rot: 0.015 }); }
  fireJets(ctx, [110, 1010, 1180, 1880], 1090, Math.max(0, Math.sin(Math.PI * lin(m, 0.02, 1.05))) + Math.max(0, Math.sin(Math.PI * lin(m, 2.4, 3.3))) * 0.8);
  ccCrowd(ctx, t, 968, 0.95, (i, rw) => (Math.floor(t * 2.2 + i * 0.25) % 2 ? 46 : 330), (i) => beatK(m + (i % 2) * P, 0, P * 2) * 30);
  joyFloat(ctx, m, 0.5, { x0: 1180, x1: 1900, y0: 1060, rise: 760, n: 18, size: 30 });
  mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), 1300, 905, 240);
  silverTapes(ctx, m, 0, { gold: true, n: 75, from: [[1250, 1100, -1.48], [1580, 1100, -1.38], [1890, 1100, -1.72]] });   // 右邊三門往右上噴，不飄進大螢幕
  // 標題（下方）
  if (m >= T0) { slamFx(ctx, 640, 890, m - T0); }
  heroTitle(ctx, t, 640, 890, lin(m, T0, T0 + 0.18), { maxW: 1120, rot: -0.04, pk, depth: 18 });
  ctx.restore();
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.3, '#fff6d0');
}
function v2Concert5(ctx, t) { runV2(ctx, t, { T: CC_T.boom, cutA: 0.85, exit: 0.55, exitKind: 'crt', pre: v2CcPre, fin: v2CcFin }); }
VARS.d5[0] = { name: '全場起立', fn: v2Concert5, dur: CC_T.dur };
