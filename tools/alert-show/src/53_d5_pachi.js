
// ======================= 斗內 d5・柏青哥「激熱斗內」 =======================
// 用的是贈訂那 43 種還沒用過的機台手法：
//   ・ステップアップ予告：青→綠→赤→金→麒麟紋，一段比一段高（STEP 1～5）
//   ・セリフ予告：角色特寫切進來，斗內留言當成台詞一個字一個字打出來（台詞框是彩虹＝最高期待度）
//   ・金額轉輪：金額的每一位數是一個轉輪，由左到右停；最後一位慢慢爬、停在半格、抖一下才落定（リーチ）
//   結尾是「機台液晶」構圖：麒麟紋＋彩虹背景、左邊角色特寫，右邊由上到下是標題、台詞框（留言）、金額轉輪；外框跑馬燈＋上下跑馬燈帶。
const PC_T = { bang: 0.12, step0: 0.7, stepGap: 0.46, serif: 3.1, type0: 3.35, type1: 5.0, drum: 5.85, stop0: 6.25, stop1: 7.1, crawl: 7.3, hold: 7.72, land: 8.05, kaku: 8.12, boom: 8.3, dur: 13.0 };
const PC_STOPS = [6.25, 6.53, 6.82, 7.1];   // 前面幾個轉輪停下的時間點（對音效）
const PC_STEPS = [   // 每一段的顏色和字（日文效果字是柏青哥的風格，五個語言都不翻）
  { col: ['#bfe8ff', '#2a8cff', '#062a7a'], word: 'チャンス?', fill: ['#ffffff', '#bff0ff', '#5ab8ff'], stroke: '#06205a' },
  { col: ['#d8ffc0', '#22c25a', '#06401a'], word: 'チャンス!', fill: ['#ffffff', '#e0ffb0', '#7aff5a'], stroke: '#043214' },
  { col: ['#ffd8c0', '#ff2a3a', '#5a0010'], word: '激アツ!!', fill: ['#fffbe0', '#ffe14a', '#ffa000'], stroke: '#3a000c' },
  { col: ['#fff6c0', '#ffb000', '#5a3000'], word: '超激アツ!!', fill: ['#ffffff', '#ff8a3a', '#e0101a'], stroke: '#3a0c00', plate: '#3a1200' },
  { kirin: true, word: 'キリン柄!!', fill: 'rainbow', stroke: '#2a0a00', plate: '#1a0800' },
];
// ---------- 麒麟紋：金底＋不規則的咖啡色斑塊（柏青哥最高期待度的花紋），一次畫好一張，之後平移 ----------
let _kirin = null;
function kirinTex() {
  if (_kirin) return _kirin; const TW = 960, TH = 720, c = mk(TW, TH), x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, TW, TH); bg.addColorStop(0, '#ffe680'); bg.addColorStop(0.5, '#ffc21a'); bg.addColorStop(1, '#ffdc5a'); x.fillStyle = bg; x.fillRect(0, 0, TW, TH);
  const cs = 120;
  for (let gy = -1; gy <= TH / cs; gy++) for (let gx = -1; gx <= TW / cs; gx++) {
    const id = gy * 31 + gx, cx = gx * cs + cs / 2 + (R(id, 1) - 0.5) * 40 + (gy % 2) * 30, cy = gy * cs + cs / 2 + (R(id, 2) - 0.5) * 40, n = 7;
    for (const [ox, oy] of [[0, 0], [TW, 0], [0, TH], [TW, TH], [-TW, 0], [0, -TH]]) {   // 四邊接得起來（可以無縫平鋪）
      x.beginPath(); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + R(id, 3) * 0.6, r = 44 + R(id * 7 + k, 4) * 12; const px = cx + ox + Math.cos(a) * r, py = cy + oy + Math.sin(a) * r * 0.92; if (k) x.lineTo(px, py); else x.moveTo(px, py); } x.closePath();
      const sp = x.createRadialGradient(cx + ox - 12, cy + oy - 12, 6, cx + ox, cy + oy, 58); sp.addColorStop(0, '#b05a14'); sp.addColorStop(1, '#6a2a06'); x.fillStyle = sp; x.fill(); }
  }
  return (_kirin = c);
}
function kirinBG(ctx, t, a = 1) {   // 麒麟紋鋪滿＋往右下慢慢流動＋一道掃光
  const tex = kirinTex(), ox = (t * 60) % tex.width, oy = (t * 36) % tex.height;
  ctx.save(); ctx.globalAlpha *= a;
  for (let y = -oy - tex.height; y < H + 80; y += tex.height) for (let x = -ox - tex.width; x < W + 80; x += tex.width) ctx.drawImage(tex, x, y);
  const sw = ((t * 0.8) % 1.4) / 1.4 * (W + 1200) - 600, gr = ctx.createLinearGradient(sw - 260, 0, sw + 260, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.restore();
}
function pcStepBG(ctx, t, S, cx = 960, cy = 520) {
  if (S.kirin) { kirinBG(ctx, t); ctx.save(); ctx.globalAlpha = 0.35; rainbowBG2(ctx, t * 2.2, cx, cy); ctx.restore(); return; }
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1300); bg.addColorStop(0, S.col[0]); bg.addColorStop(0.4, S.col[1]); bg.addColorStop(1, S.col[2]); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
  speedLines(ctx, cx, cy, 80, 380, 'rgba(255,255,255,0.45)', Math.floor(t * 30), 0, 1);
}
function pcMeter(ctx, t, lv, y = 960) {   // 期待度表：五格，亮到第幾格
  const cols = ['#3aa8ff', '#3ad86a', '#ff3a4a', '#ffc21a', null];
  ctx.save(); ctx.translate(960, y);
  for (let i = 0; i < 5; i++) { const x = (i - 2) * 190, on = i < lv;
    ctx.fillStyle = 'rgba(10,6,20,0.8)'; ctx.beginPath(); ctx.roundRect(x - 85, -32, 170, 64, 14); ctx.fill();
    if (on) { if (cols[i]) ctx.fillStyle = cols[i]; else { const gg = ctx.createLinearGradient(x - 80, 0, x + 80, 0); for (let k = 0; k < 6; k++) gg.addColorStop(k / 5, `hsl(${(k * 60 + t * 400) % 360},100%,60%)`); ctx.fillStyle = gg; } ctx.beginPath(); ctx.roundRect(x - 78, -25, 156, 50, 10); ctx.fill(); }
    ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x - 85, -32, 170, 64, 14); ctx.stroke(); }
  ctx.restore();
}
// ---------- 台詞框（セリフ）：彩虹框＝最高期待度 ----------
function pcSerif(ctx, t, x, y, w, h, o = {}) {   // (x, y) 中心；o.reveal 打字
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(12,6,26,0.92)'; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 26); ctx.fill();
  const rb = ctx.createLinearGradient(-w / 2, 0, w / 2, 0); for (let k = 0; k < 7; k++) rb.addColorStop(k / 6, `hsl(${(k * 55 + t * 300) % 360},100%,62%)`);
  ctx.strokeStyle = rb; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 26); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 18); ctx.stroke();
  // 名字的頁籤
  ctx.font = "900 40px 'Noto Sans TC'"; const nw = Math.min(w - 120, ctx.measureText(P.name).width + 60);
  ctx.fillStyle = '#ff2a6a'; ctx.beginPath(); ctx.roundRect(-w / 2 + 30, -h / 2 - 34, nw, 62, 14); ctx.fill(); ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 3; ctx.stroke();
  fitText(ctx, P.name, -w / 2 + 30 + nw / 2, -h / 2 - 3, nw - 40, "900 40px 'Noto Sans TC'", '#ffffff', null, 0, 'center');
  if (o.box !== false) dbgBox(ctx, 'text', 'pc-name', -w / 2 + 30, -h / 2 - 34, -w / 2 + 30 + nw, -h / 2 + 28);
  if (P.msg) drawMsg(ctx, P.msg, 0, 14, w - 90, h - 80, { max: o.max ?? 56, min: 22, fill: '#ffffff', stroke: '#2a0a4a', lw: 7, reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, 14, w - 120, "900 72px 'Noto Sans TC'", '#ffffff', '#2a0a4a', 10, 'center'); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, 14, w - 120, 80); }
  ctx.restore();
}
// ---------- 金額轉輪 ----------
function pcDrumParts() { return Array.from(P.amountText || '0'); }
function pcDigitIdx() { const out = []; pcDrumParts().forEach((ch, i) => { if (/[0-9]/.test(ch)) out.push(i); }); return out; }
// 第 j 個數字轉輪在時間 t 的「偏移」（0＝停在正確數字；正數＝還差幾格）
function pcReelOff(j, nd, t) {
  const T = PC_T, last = j === nd - 1;
  if (!last) { const e = nd - 1, st = PC_STOPS[e <= 1 ? 3 : Math.round(j * 3 / (e - 1))];   /* 停的時間固定四個點（音效是先算好的）：位數多就幾個一起停 */ if (t >= st) { const b = t - st; return b < 0.18 ? -Math.sin(b / 0.18 * Math.PI) * 0.12 : 0; } return (st - t) * 14 + 0.0001; }
  if (t < T.crawl) return (T.crawl - t) * 14 + 2.2;
  if (t < T.hold) return 2.2 - 1.75 * eo(lin(t, T.crawl, T.hold));   // 慢慢爬
  if (t < T.land) { const tw = t > T.land - 0.14 ? Math.sin((t - T.land + 0.14) / 0.14 * Math.PI * 3) * 0.06 : 0; return 0.45 + tw; }   // 停在半格，最後抖一下
  const b = t - T.land; return b < 0.2 ? -Math.sin(b / 0.2 * Math.PI) * 0.16 : 0;
}
function pcDrums(ctx, t, x, y, maxW, o = {}) {   // (x, y) 中心；o.tt 轉輪用的時間（結尾固定停好）
  const parts = pcDrumParts(), digits = pcDigitIdx(), nd = digits.length, RW = 130, RH = 190, GAP = 12, tt = o.tt ?? t;
  ctx.save(); ctx.font = "150px 'Dela Gothic One'";
  const ws = parts.map((ch) => (/[0-9]/.test(ch) ? RW : Math.max(40, ctx.measureText(ch).width * 0.82))), tw = ws.reduce((a, b) => a + b + GAP, -GAP), sc = Math.min(o.sc ?? 1, maxW / tw);
  ctx.translate(x, y); ctx.scale(sc, sc);
  let cx = -tw / 2;
  parts.forEach((ch, i) => {
    const w = ws[i], mid = cx + w / 2; cx += w + GAP;
    if (!/[0-9]/.test(ch)) { ctx.save(); ctx.font = "120px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#3a0010'; ctx.lineWidth = 16; ctx.strokeText(ch, mid, 6); ctx.fillStyle = '#fff6c0'; ctx.fillText(ch, mid, 6); ctx.restore(); return; }
    const j = digits.indexOf(i), target = Number(ch), off = pcReelOff(j, nd, tt), v = target + off, fl = Math.floor(v), stopped = Math.abs(off) < 0.2 && tt > (j === nd - 1 ? PC_T.land : PC_T.stop0);
    ctx.save(); ctx.beginPath(); ctx.roundRect(mid - w / 2, -RH / 2, w, RH, 18); const bg = ctx.createLinearGradient(0, -RH / 2, 0, RH / 2); bg.addColorStop(0, '#2a0010'); bg.addColorStop(0.5, '#7a0020'); bg.addColorStop(1, '#2a0010'); ctx.fillStyle = bg; ctx.fill(); ctx.clip();
    ctx.font = "150px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const blur = Math.abs(off) > 3;   // 高速轉的時候字拉長、變淡（假的動態模糊）
    for (let k = fl - 1; k <= fl + 2; k++) { const yy = (v - k) * RH + 8, d = ((k % 10) + 10) % 10, gg = ctx.createLinearGradient(0, yy - 70, 0, yy + 70); gg.addColorStop(0, '#ffffff'); gg.addColorStop(0.5, '#fff2a0'); gg.addColorStop(1, '#ffb000');
      ctx.save(); ctx.translate(mid, yy); if (blur) { ctx.scale(1, 1.6); ctx.globalAlpha = 0.55; } ctx.fillStyle = gg; ctx.fillText(String(d), 0, 0); ctx.restore(); }
    const sh = ctx.createLinearGradient(0, -RH / 2, 0, RH / 2); sh.addColorStop(0, 'rgba(0,0,0,0.7)'); sh.addColorStop(0.28, 'rgba(0,0,0,0)'); sh.addColorStop(0.72, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.7)'); ctx.fillStyle = sh; ctx.fillRect(mid - w / 2, -RH / 2, w, RH); ctx.restore();
    ctx.save(); ctx.lineWidth = 8; const reach = o.reach && j === nd - 1 && !stopped; ctx.strokeStyle = stopped ? '#ffe14a' : reach ? `hsl(${(t * 900) % 360},100%,62%)` : '#6a3a4a'; if (stopped || reach) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 24; }
    ctx.beginPath(); ctx.roundRect(mid - w / 2, -RH / 2, w, RH, 18); ctx.stroke(); ctx.restore();
  });
  if (o.box !== false) dbgBox(ctx, 'text', 'amount', -tw / 2, -RH / 2, tw / 2, RH / 2);
  ctx.restore();
  return tw * sc;
}
function v2PcPre(ctx, t) {
  const T = PC_T;
  // 0～0.7：整個畫面突然暗掉，「！」閃兩下
  if (t < T.step0) {
    const a = eo(lin(t, 0, 0.12)); ctx.fillStyle = `rgba(4,2,10,${0.92 * a})`; ctx.fillRect(-80, -80, W + 160, H + 160);
    if (t > T.bang) { const k = lin(t, T.bang, T.bang + 0.1), on = t < 0.4 || t > 0.5; if (on) wordV2(ctx, '!', 960, 520, k, { s: 2.4, big: 3, fill: '#ff2a4a', stroke: '#2a0008', rot: 0 }); }
    return;
  }
  // 0.7～3.1：ステップアップ（每 0.46 秒升一段，新的一段從右邊斜斜切進來）
  if (t < T.serif) {
    const si = Math.min(4, Math.floor((t - T.step0) / T.stepGap)), l = t - T.step0 - si * T.stepGap, S = PC_STEPS[si], pk = decay(l, [[0, 1]], 9), hs = hitStop(l, [0.08], 0.06);
    ctx.save(); camV2(ctx, 960, 520, 1.02 + pk * 0.05 + (si === 4 ? 0.04 * lin(t, T.step0 + 4 * T.stepGap, T.serif) : 0)); shakeAt(ctx, hs + t, pk * (8 + si * 5));
    if (si > 0 && l < 0.12) { pcStepBG(ctx, t, PC_STEPS[si - 1]); ctx.save(); const k = eo5(l / 0.12); ctx.beginPath(); ctx.moveTo(W + 200 - k * (W + 700), -80); ctx.lineTo(W + 200, -80); ctx.lineTo(W + 200, H + 80); ctx.lineTo(W + 200 - k * (W + 700) - 400, H + 80); ctx.closePath(); ctx.clip(); pcStepBG(ctx, t, S); ctx.restore(); }
    else pcStepBG(ctx, t, S);
    ctx.save(); ctx.globalAlpha = 0.9; fitText(ctx, `STEP ${si + 1}`, 120, 170, 420, "86px 'Dela Gothic One'", '#ffffff', '#1a0838', 16, 'left'); ctx.restore();
    pcWord(ctx, S.word, 960, 470, lin(l, 0.02, 0.14), { s: 1.35 + si * 0.08, big: 2.4, fill: S.fill, stroke: S.stroke, plate: S.plate, rot: -0.05, maxW: 1700, t });
    pcMeter(ctx, t, si + 1, 900);
    ctx.restore();
    if (l < 0.07) flash(ctx, (1 - l / 0.07) * (0.25 + si * 0.08), '#ffffff');
    return;
  }
  // 3.1～5.85：セリフ予告（角色特寫從左邊切進來，留言打在彩虹台詞框裡）
  if (t < T.drum) {
    const l = t - T.serif, k = eo5(lin(l, 0, 0.3)), pk = decay(l, [[0, 0.8]], 10), n = msgLen() || 6;
    ctx.save(); camV2(ctx, 960, 540, 1.02 + pk * 0.04 + 0.03 * lin(t, T.serif, T.drum)); shakeAt(ctx, t, pk * 14);
    rainbowBG2(ctx, t * 2.2, 560, 380); ctx.fillStyle = 'rgba(20,6,40,0.25)'; ctx.fillRect(-80, -80, W + 160, H + 160);
    if (GIRL) { const gh = 2100, [fx, fy] = facePos(0, 0, gh); girlV2(ctx, 520 - fx - (1 - k) * 900, 300 - fy + gh / 2 - gh / 2 + Math.sin(t * 2.1) * 6, gh, t, { rot: 0 }); }
    fitText(ctx, 'MESSAGE', 1880, 110, 420, "70px 'Dela Gothic One'", '#ffffff', '#1a0838', 14, 'right');
    const sk = eo5(lin(l, 0.12, 0.38)); ctx.save(); ctx.translate(0, (1 - sk) * 500); pcSerif(ctx, t, 1060, 790, 1480, 400, { max: 70, reveal: n * lin(t, T.type0, T.type1), box: sk >= 1 }); ctx.restore();
    ctx.restore();
    if (l < 0.08) flash(ctx, (1 - l / 0.08) * 0.5, '#ffffff');
    return;
  }
  // 5.85～8.3：金額轉輪（リーチ → 最後一位停在半格 → 抖一下落定 → 確定）
  const l = t - T.drum, pk = decay(t, [[T.drum, 0.6], [T.crawl, 0.4], [T.land, 1.2], [T.kaku, 0.8]], 10), hs = hitStop(t, [T.land], 0.08), tense = lin(t, T.crawl, T.hold);
  ctx.save(); camV2(ctx, 960, 540, 1.02 + pk * 0.05 + 0.1 * eio(tense) * (t < T.land ? 1 : 0)); shakeAt(ctx, hs, pk * 24);
  if (t < T.land) { const bg = ctx.createRadialGradient(960, 540, 0, 960, 540, 1300); bg.addColorStop(0, '#5a0a30'); bg.addColorStop(1, '#08020e'); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
    speedLines(ctx, 960, 540, 70, 420, `rgba(255,${Math.round(120 + 120 * tense)},120,${0.3 + 0.3 * tense})`, Math.floor(t * 30), 0, 1); }
  else { kirinBG(ctx, t); ctx.save(); ctx.globalAlpha = 0.4; rainbowBG2(ctx, t * 2.2, 960, 540); ctx.restore(); }
  pcDrums(ctx, t, 960, 540, 1500, { reach: t > T.crawl - 0.1, box: false, sc: 1.25 });
  pcSerif(ctx, t, 960, 880, 1560, 250, { max: 46 });   // 台詞框縮小留在下方：留言從 3.1 秒一路看得到（不然轉輪這段留言會消失三秒）
  if (t > T.crawl - 0.1 && t < T.land) pcWord(ctx, 'リーチ!!', 960, 220, lin(t, T.crawl - 0.1, T.crawl + 0.02), { s: 1.15, fill: '#ff3a6a', stroke: '#2a0010', rot: -0.04, beat: Math.sin(t * 18) * 0.03, box: false });
  if (t >= T.kaku) pcWord(ctx, '確定!!', 960, 220, lin(t, T.kaku, T.kaku + 0.1), { s: 1.3, big: 3, fill: 'rainbow', stroke: '#2a0a00', plate: '#1a0800', rot: -0.04, t });
  ctx.restore();
  if (t >= T.land && t < T.land + 0.1) flash(ctx, (1 - (t - T.land) / 0.1) * 0.6, '#fff6c0');
}
function v2PcFin(ctx, m, t) {
  const T0 = 0.45, hits = [[0, 1.1], [T0, 0.9], [0.95, 0.6]]; for (let b = 1.3; b < 4.5; b += 0.4) hits.push([b, 0.3]);
  const pk = decay(m, hits, 12), RXc = 1390;
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.045 + Math.min(m, 4) * 0.004); shakeAt(ctx, t, 3 + pk * 28);
  kirinBG(ctx, t); ctx.save(); ctx.globalAlpha = 0.55; rainbowBG2(ctx, t * 2.2, 560, 420); ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 560, 420, 18, 'rgba(255,255,255,0.18)', t * 0.4, 2100, 0.4, 16); ctx.restore();
  coinFountain(ctx, m, 0.05, 3.4, 160);
  // 左：角色特寫（臉在左上三分之一）
  const gk = lin(m, 0.06, 0.4);
  if (gk > 0 && GIRL) { const e = eo5(gk), gh = 1900 * (1 + pk * 0.016), [fx, fy] = facePos(0, 0, gh); girlV2(ctx, 520 - fx - (1 - e) * 1000, 400 - fy + Math.sin(t * 2.1) * 6, gh, t, { rot: -0.01 }); }
  // 右：標題 → 台詞框 → 金額轉輪
  if (m >= T0) slamFx(ctx, RXc, 270, m - T0);
  heroTitle(ctx, t, RXc, 270, lin(m, T0, T0 + 0.18), { maxW: 860, rot: -0.05, pk, depth: 16, s: 0.9 });
  const sk = eo5(lin(m, T0 + 0.25, T0 + 0.5)); ctx.save(); ctx.translate((1 - sk) * 1100, 0); pcSerif(ctx, t, RXc, 560, 860, 290, { max: 46, box: sk >= 1 }); ctx.restore();
  const dk = eo5(lin(m, T0 + 0.5, T0 + 0.72)); if (dk > 0) { ctx.save(); ctx.translate(RXc, 830); ctx.scale(mixv(1.8, 1, dk) * (1 + pk * 0.04), mixv(1.8, 1, dk) * (1 + pk * 0.04)); ctx.globalAlpha *= dk; pcDrums(ctx, t, 0, 0, 860, { tt: 99, sc: 0.85, box: dk >= 1 }); ctx.restore(); }
  mascotV2(ctx, t, lin(m, T0 + 0.75, T0 + 1.05), 830, 845, 240);
  ctx.restore();
  confetti(ctx, m, 0.05, 180, ['#ffe27a', '#fff6c0', '#ffffff', '#ff5aa5', '#5ad8ff'], 9);
  const e = 1 - eo5(lin(m, T0 + 0.2, T0 + 0.45)); if (m > T0 + 0.2) { tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  ctx.save(); ctx.globalAlpha = lin(m, 0, 0.25); ledFrame(ctx, t); ctx.restore();
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.32, '#fff6d0');
}
function v2Pachi5(ctx, t) { runV2(ctx, t, { T: PC_T.boom, cutA: 0.85, exit: 0.55, exitKind: 'whipR', pre: v2PcPre, fin: v2PcFin }); }
VARS.d5[2] = { name: '激熱斗內', fn: v2Pachi5, dur: PC_T.dur };

// ---------- 柏青哥的大字（取代 wordV2）：筆畫多的字（超、激、柄、確）描邊太粗會把字裡的空隙填死，看起來一團白 ----------
// 做法：立體厚度用「填色」往右下疊（不用描邊）、外框細、白邊更細；字面一律用漸層色，不用白字配白邊；o.plate 在字後面墊深色底（背景太花時）
function pcWord(ctx, txt, x, y, k, o = {}) {
  if (k <= 0) return; const s = (o.s ?? 1) * slamK(k, o.big ?? 2.2, 1.6) * (1 + (o.beat ?? 0));
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.05); ctx.scale(s, s);
  ctx.font = "150px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const tw = ctx.measureText(txt).width; if (o.maxW) { const f = Math.min(1, o.maxW / ((tw + 60) * (o.s ?? 1))); ctx.scale(f, f); }
  if (o.plate) { ctx.save(); ctx.globalAlpha *= 0.82; ctx.fillStyle = o.plate; ctx.beginPath(); ctx.roundRect(-tw / 2 - 50, -112, tw + 100, 224, 40); ctx.fill(); ctx.restore(); }
  const dark = o.stroke || '#2a0a10';
  ctx.fillStyle = dark; for (let i = 10; i >= 1; i--) ctx.fillText(txt, i * 1.2, i * 1.8);   // 立體厚度
  ctx.strokeStyle = dark; ctx.lineWidth = 14; ctx.strokeText(txt, 0, 0);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.strokeText(txt, 0, 0);
  let fill = o.fill; if (Array.isArray(fill)) { const gr = ctx.createLinearGradient(0, -70, 0, 70); fill.forEach((c, i) => gr.addColorStop(i / (fill.length - 1), c)); fill = gr; }
  else if (fill === 'rainbow') { const gr = ctx.createLinearGradient(-tw / 2, 0, tw / 2, 0); for (let i = 0; i < 7; i++) gr.addColorStop(i / 6, `hsl(${(i * 52 + (o.t || 0) * 260) % 360},100%,60%)`); fill = gr; }
  ctx.fillStyle = fill || '#ffe14a'; ctx.fillText(txt, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -95, 4000, 70); ctx.clip(); ctx.globalAlpha *= 0.35; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();   // 上半部高光
  ctx.restore();
}
