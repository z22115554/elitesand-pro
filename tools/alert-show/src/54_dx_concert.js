
// ======================= 斗內 d1～d4・演唱會 =======================
// 同一個主題一路升級上去（金額越小越短、越輕、越不擋畫面）：
//   d1 小螢幕（5 秒）：左下角一台小 LED 螢幕彈出來，打出留言與金額，飄幾顆愛心。只佔角落。
//   d2 應援橫幅（6.5 秒）：下方三分之一升起一排觀眾螢光棒＋一條 LED 應援橫幅，左右光柱、小紙帶炮。
//   d3 大螢幕（8 秒）：直播畫面只壓暗（不全蓋），中央大螢幕升起打出留言；紙帶炮、追光、觀眾。還沒有角色。
//   d4 安可舞台（10 秒）：全場暗轉 → 大螢幕通電打字 → 火柱＋紙帶炮，角色登場。結尾左角色、右大螢幕、標題在上（跟 d5 左右相反）。
//   d5 全場起立（13 秒，51_d5_concert.js）：追光收束、全場起立，只有它有。
// 配樂一樣是 170 BPM（CC_T.P），各級的第一拍時間寫在常數裡，音效對同一個時間。
const CX_T = {
  d1: { dur: 5.0, in: 0.0, on: 0.35, type0: 0.65, type1: 2.2, amt: 2.3, beat: 0.6 },
  d2: { dur: 6.5, up: 0.0, tape: 0.55, type0: 0.85, type1: 2.9, amt: 3.0, beat: 0.55 },
  d3: { dur: 8.0, lift: 0.3, on: 0.9, type0: 1.25, type1: 3.5, amt: 3.6, boom: 4.0, beat: 0.9 },
  d4: { dur: 10.0, house: 0.5, on: 1.0, type0: 1.35, type1: 3.3, amt: 3.4, boom: 4.6, beat: 1.0 },
};
function cxTitlePill(ctx, x, y, k, o = {}) {   // 小標題（d1、d2 用）：粉紅底帶＋白字，跳出來
  if (k <= 0) return; const s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.04); ctx.scale(s, s);
  ctx.font = titleFont(CFG.title).replace('200px', '64px'); const tw = Math.min(o.maxW ?? 640, ctx.measureText(CFG.title).width);
  ctx.fillStyle = '#ff3d8b'; ctx.beginPath(); ctx.roundRect(-20, -46, tw + 40, 92, 20); ctx.fill(); ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 4; ctx.stroke();
  fitText(ctx, CFG.title, 0, 2, o.maxW ?? 640, titleFont(CFG.title).replace('200px', '64px'), '#ffffff', '#5a0030', 10, 'left');
  if (k >= 1) dbgBox(ctx, 'text', 'title', -20, -46, tw + 20, 46);
  ctx.restore();
}
// ---------------- d1 小螢幕 ----------------
function v2CxD1(ctx, t) {
  const T = CX_T.d1, D = T.dur, P = CC_T.P, inK = eback(lin(t, T.in, T.in + 0.4), 1.4), out = ei(lin(t, D - 0.5, D - 0.05)), n = msgLen() || 6, bt = beatK(t, T.beat, P * 2);
  ctx.save(); ctx.translate(-(1 - inK) * 820 - out * 820, 0);
  const JX = 400, JY = 862, JW = 660, sc = 1 + bt * 0.012;
  ctx.save(); ctx.translate(JX, JY); ctx.scale(sc, sc); ctx.translate(-JX, -JY);
  ccJumbo(ctx, t, JX, JY, JW, { open: lin(t, T.on, T.on + 0.25), reveal: n * lin(t, T.type0, T.type1), amt: lin(t, T.amt, T.amt + 0.25), chase: Math.max(0, beatN(t, T.beat, P)), box: true });
  ctx.restore();
  cxTitlePill(ctx, 76, 640, lin(t, 0.25, 0.45), { maxW: 600 });
  if (t > 0.9) joyFloat(ctx, t, 0.9, { x0: 80, x1: 720, y0: 680, rise: 280, n: 8, size: 22 });
  ctx.restore();
}
// ---------------- d2 應援橫幅 ----------------
function cxBanner(ctx, t, cx, cy, w, h, o = {}) {   // 寬版 LED 橫幅：上排標籤＋名字＋金額，下排留言
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = '#05040c'; ctx.fillRect(-w / 2 - 16, -h / 2 - 16, w + 32, h + 32); ctx.strokeStyle = '#4a4466'; ctx.lineWidth = 5; ctx.strokeRect(-w / 2 - 16, -h / 2 - 16, w + 32, h + 32);
  const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, '#160a3a'); bg.addColorStop(1, '#2a0a3e'); ctx.fillStyle = bg; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3; for (let i = 0; i < 3; i++) ctx.drawImage(tintDot(['#ff4aa0', '#3a8cff', '#ffb43a'][i]), Math.sin(t * 0.8 + i * 2) * w * 0.35 - 300, -300, 600, 600); ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.6; ctx.drawImage(ccGrid(), -w / 2, -h / 2, w, h); ctx.restore();
  // 跑馬燈外框
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const nb = 44; for (let i = 0; i < nb; i++) { const u = i / nb, on = ((i + (o.chase || 0)) % 4) < 2; ctx.globalAlpha = on ? 0.9 : 0.25; const col = ['#ff5ab0', '#5ad8ff', '#ffd24a', '#b07aff'][i % 4]; ctx.drawImage(tintDot(col), -w / 2 - 16 + u * (w + 32) - 12, -h / 2 - 28, 24, 24); ctx.drawImage(tintDot(col), w / 2 + 16 - u * (w + 32) - 12, h / 2 + 4, 24, 24); } ctx.restore();
  const top = -h / 2 + 40;
  fitText(ctx, LX('from', P.name), -w / 2 + 30, top, w * 0.55, "900 40px 'Noto Sans TC'", '#ffe9a8', null, 0, 'left');
  if (o.box !== false) dbgBox(ctx, 'text', 'bn-name', -w / 2 + 30, top - 24, -w / 2 + 30 + w * 0.55, top + 24);
  const ak = o.amt ?? 1; if (ak > 0) { ctx.save(); ctx.translate(w / 2 - 30, top + 2); const s2 = ak < 1 ? eback(ak, 2.2) : 1; ctx.scale(s2, s2); const gg = ctx.createLinearGradient(0, -36, 0, 36); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.5, '#ffd21a'); gg.addColorStop(1, '#ff9a00'); fitText(ctx, P.amountText, 0, 0, w * 0.38, "64px 'Dela Gothic One'", gg, '#3a1400', 12, 'right'); ctx.restore(); if (ak >= 1 && o.box !== false) dbgBox(ctx, 'text', 'amount', w / 2 - 30 - w * 0.38, top - 34, w / 2 - 30, top + 34); }
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(-w / 2 + 30, top + 40, w - 60, 3);
  const my = (top + 48 + h / 2 - 14) / 2, mh = h / 2 - 14 - (top + 48);
  if (P.msg) drawMsg(ctx, P.msg, 0, my, w - 80, mh, { max: 46, min: 20, fill: '#ffffff', glow: 'rgba(160,200,255,0.6)', glowB: 10, reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, my, w - 120, "900 56px 'Noto Sans TC'", '#ffffff', null, 0, 'center'); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, my, w - 120, 60); }
  ctx.restore();
}
function v2CxD2(ctx, t) {
  const T = CX_T.d2, D = T.dur, P = CC_T.P, up = 1 - eo5(lin(t, T.up, T.up + 0.5)), out = ei(lin(t, D - 0.5, D - 0.05)), n = msgLen() || 6, bt = beatK(t, T.beat, P * 2), bn = Math.max(0, beatN(t, T.beat, P));
  ctx.save(); ctx.translate(0, (up + out) * 520);
  // 下方一層淡淡的舞台光，讓橫幅跟直播畫面分開（只在下半部）
  const hz = ctx.createLinearGradient(0, 560, 0, H); hz.addColorStop(0, 'rgba(40,10,70,0)'); hz.addColorStop(1, 'rgba(40,10,70,0.75)'); ctx.fillStyle = hz; ctx.fillRect(-80, 560, W + 160, H - 480);
  for (const [x, a0] of [[120, -0.35], [1800, 0.35]]) ccBeam(ctx, x, 1100, x + Math.sin(t * 1.5 + a0 * 6) * 260 + a0 * -900, 420, 30, 220, 0.5, a0 < 0 ? '255,90,176' : '90,216,255');
  silverTapes(ctx, t, T.tape, { n: 40, gold: true, from: [[60, 1100, -1.25], [1860, 1100, -1.9]] });
  ccCrowd(ctx, t, 985, 0.85, (i) => [330, 200, 46, 280][(i + bn) % 4], (i) => beatK(t + (i % 2) * P, T.beat, P * 2) * 22);
  const by = 830, bk = eback(lin(t, 0.2, 0.55), 1.3);
  ctx.save(); ctx.translate(960, by); ctx.scale(1, bk); ctx.translate(-960, -by);
  cxBanner(ctx, t, 960, by, 1260, 250, { reveal: n * lin(t, T.type0, T.type1), amt: lin(t, T.amt, T.amt + 0.25), chase: bn, box: bk >= 1 && t > 0.6 });
  ctx.restore();
  cxTitlePill(ctx, 350, 640, lin(t, 0.45, 0.65), { maxW: 760, s: 1 + bt * 0.03 });
  if (t > 1.0) { joyFloat(ctx, t, 1.0, { x0: 40, x1: 300, y0: 980, rise: 400, n: 7 }); joyFloat(ctx, t + 0.4, 1.0, { x0: 1620, x1: 1880, y0: 980, rise: 400, n: 7 }); }
  ctx.restore();
}
// ---------------- d3 大螢幕 ----------------
function v2CxD3Scene(ctx, t) {
  const T = CX_T.d3, P = CC_T.P, n = msgLen() || 6, bt = beatK(t, T.beat, P * 2), bn = Math.max(0, beatN(t, T.beat, P)), app = eo(lin(t, 0, 0.35));
  const pk = decay(t, [[T.on, 0.4], [T.boom, 1.0], [T.boom + 0.5, 0.4]], 11);
  ctx.save(); ctx.globalAlpha = app;
  // 直播畫面只壓暗＋一團紫光（中量：不整個蓋掉）
  dimBG(ctx, 1, [960, 460, 1100, 'rgba(120,40,200,0.45)']);
  ctx.save(); camV2(ctx, 960, 540, 1.01 + pk * 0.03 + bt * 0.01); shakeAt(ctx, t, pk * 14);
  ccWash(ctx, t, 0.7 * lin(t, T.on, T.on + 0.4), bn); lasersV2(ctx, t, 7, 0.25 * lin(t, T.boom, T.boom + 0.3));
  if (t > T.boom) for (const [sx, tx] of [[300, 760], [1620, 1160]]) ccBeam(ctx, sx, -40, tx, 640, 36, 320, 0.55 * lin(t, T.boom, T.boom + 0.15));
  silverTapes(ctx, t, T.boom, { gold: true, n: 60, from: [[200, 1100, -1.45], [700, 1100, -1.6], [1220, 1100, -1.55], [1720, 1100, -1.7]] });
  const lift = 1 - eo5(lin(t, T.lift, T.lift + 0.55));
  ccJumbo(ctx, t, 960, 420 + lift * 700, 1000, { open: lin(t, T.on, T.on + 0.3), reveal: n * lin(t, T.type0, T.type1), amt: lin(t, T.amt, T.amt + 0.25), pk, chase: bn, box: lift <= 0 });
  ccCrowd(ctx, t, 985, 0.9, (i) => (t > T.boom ? (Math.floor(t * 2.2 + i * 0.25) % 2 ? 46 : 330) : [330, 200, 280][i % 3]), (i) => beatK(t + (i % 2) * P, T.beat, P * 2) * 24);
  if (t >= T.boom + 0.15) slamFx(ctx, 960, 862, t - T.boom - 0.15);
  heroTitle(ctx, t, 960, 862, lin(t, T.boom + 0.15, T.boom + 0.33), { maxW: 1100, rot: -0.03, pk, depth: 14, s: 0.74 });
  ctx.restore();
  if (t > T.boom) { joyFloat(ctx, t, T.boom, { x0: 20, x1: 330, y0: 1060, rise: 620, n: 10 }); joyFloat(ctx, t + 0.6, T.boom, { x0: 1590, x1: 1900, y0: 1060, rise: 620, n: 10 }); }
  ctx.restore();
  if (t >= T.boom && t < T.boom + 0.1) flash(ctx, (1 - (t - T.boom) / 0.1) * 0.35, '#fff6d0');
}
function v2CxD3(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'crt', pre: v2CxD3Scene }); }
// ---------------- d4 安可舞台 ----------------
function v2CxD4Pre(ctx, t) {
  const T = CX_T.d4, P = CC_T.P, app = eo(lin(t, 0, 0.4)), push = eio(lin(t, T.type0 - 0.2, T.boom - 0.2)), zoom = 1.0 + 0.55 * push, n = msgLen() || 6, rev = n * lin(t, T.type0, T.type1), house = 1 - lin(t, T.house, T.house + 0.18);
  const bt = beatK(t, T.beat, P * 2, T.boom), bn = Math.max(0, beatN(t, T.beat, P)), pk = decay(t, [[T.house, 0.4], [T.on, 0.5]], 10), strobe = t > T.boom - 0.45 ? (Math.floor(t * 12) % 2) : 0;
  ctx.save(); ctx.globalAlpha = app;
  ctx.save(); ctx.translate(960, 380 + 140 * push); ctx.scale(zoom + pk * 0.02 + bt * 0.012, zoom + pk * 0.02 + bt * 0.012); ctx.translate(-960, -380);
  ccArena(ctx, t, { truss: lin(t, T.on, T.on + 0.4), edge: lin(t, T.on, T.on + 0.3), house, wash: t >= T.on ? lin(t, T.on, T.on + 0.4) : 0, washN: bn,
    lights: { phone: t < T.on ? 1 : 0, gold: t > T.amt, a: t < T.house + 0.2 ? lin(t, T.house + 0.1, T.house + 0.2) : 1 },
    jumbo: t >= T.on ? { open: lin(t, T.on, T.on + 0.3), reveal: rev, amt: lin(t, T.amt, T.amt + 0.25), pk, chase: bn } : null });
  ctx.restore();
  ctx.save(); camV2(ctx, 960, 1080, 1 + 0.06 * push); ctx.translate(0, push * 300); ccCrowd(ctx, t, 930, 1, (i) => (t < T.on ? 220 : [330, 200, 46, 280][(i + bn) % 4]), (i) => (t >= T.on ? beatK(t + (i % 2) * P, T.beat, P * 2) * 26 : 0)); ctx.restore();
  if (strobe) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,240,220,0.12)'; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore(); }   // 爆開前的舞台頻閃（只打亮一點點，不全白閃）
  ctx.restore();
}
function v2CxD4Fin(ctx, m, t) {
  const T0 = 0.45, hits = [[0, 1.0], [T0, 0.9], [0.75, 0.5]]; for (let b = 1.1; b < 4.4; b += 0.45) hits.push([b, 0.2]);
  const pk = decay(m, hits, 12), P = CC_T.P, bt = beatK(m, 0, P * 2), bn = beatN(m, 0, P), JX = 1385, JY = 492;
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.04 + Math.min(m, 4.5) * 0.004 + bt * 0.012); shakeAt(ctx, t, 2 + pk * 22);
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#0a0420'); sky.addColorStop(0.6, '#2a0c48'); sky.addColorStop(1, '#14061e'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalAlpha = 0.45; rainbowBG2(ctx, t * 2.2, 480, 340); ctx.restore();
  ccTruss(ctx, t, 40, 1); lasersV2(ctx, t, 9, 0.38); ccWash(ctx, t, 0.75, bn); ccPenlights(ctx, t, { gold: true, a: 0.8, step: 2 });
  fwBurst(ctx, 700, 160, m - 0.9, 1.3, 64, 280, 40, 3); fwBurst(ctx, 1050, 120, m - 1.6, 1.3, 64, 260, 320, 5);
  silverTapes(ctx, m, 0, { gold: true, n: 50, from: [[1000, 1100, -1.5], [1450, 1100, -1.6], [1880, 1100, -1.72]] });   // 右邊三門在大螢幕後面
  const jk = eo5(lin(m, 0, 0.32)); ccJumbo(ctx, t, JX + (1 - jk) * 80, JY, 900 * mixv(0.94, 1, jk), { amt: lin(m, 0.75, 0.95), pk, chase: bn + 8 });
  lightPillar(ctx, 400, 1080, 430, 0.8 * Math.exp(-Math.max(0, m - 0.5) * 0.9) + 0.2);
  const gk = lin(m, 0.08, 0.5);
  if (gk > 0 && GIRL) { const gh = 1460 * (1 + pk * 0.016), gy = 150 + gh / 2 + (1 - eo5(gk)) * 980 + Math.sin(t * 2.1) * 6 - bt * 16; girlV2(ctx, 390, gy, gh, t, { rot: -0.015 }); }
  fireJets(ctx, [60, 800], 1090, Math.max(0, Math.sin(Math.PI * lin(m, 0.02, 1.0))));
  ccCrowd(ctx, t, 968, 0.95, (i) => (Math.floor(t * 2.2 + i * 0.25) % 2 ? 46 : 330), (i) => beatK(m + (i % 2) * P, 0, P * 2) * 28);
  silverTapes(ctx, m, 0, { gold: true, n: 60, from: [[60, 1100, -1.4], [420, 1100, -1.55], [780, 1100, -1.7]] });   // 左邊三門在角色前面（不飄到大螢幕）
  mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), 830, 910, 230, true);
  if (m >= T0) slamFx(ctx, 1385, 910, m - T0);
  heroTitle(ctx, t, 1385, 915, lin(m, T0, T0 + 0.18), { maxW: 900, rot: -0.04, pk, depth: 16, s: 0.95 });
  ctx.restore();
  joyFloat(ctx, m, 0.4, { x0: 20, x1: 260, y0: 1060, rise: 700, n: 10 });
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.3, '#fff6d0');
}
function v2CxD4(ctx, t) { runV2(ctx, t, { T: CX_T.d4.boom, cutA: 0.75, exit: 0.55, exitKind: 'whipL', pre: v2CxD4Pre, fin: v2CxD4Fin }); }
VARS.d1[0] = { name: '小螢幕', fn: v2CxD1, dur: CX_T.d1.dur };
VARS.d2[0] = { name: '應援橫幅', fn: v2CxD2, dur: CX_T.d2.dur };
VARS.d3[0] = { name: '大螢幕', fn: v2CxD3, dur: CX_T.d3.dur };
VARS.d4[0] = { name: '安可舞台', fn: v2CxD4, dur: CX_T.d4.dur };
