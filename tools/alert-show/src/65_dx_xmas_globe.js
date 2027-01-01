// ======================= 斗內 d1～d3・主題 10「雪花水晶球」（2026-12-10） =======================
// 跟 d4（62_d4_xmas_globe.js）同一顆水晶球，金額越小越短、越輕、越不擋畫面。配樂是 We Wish You a Merry Christmas 的短版，以音樂盒為主：
//   d1（5 秒）：很小的水晶球從左下角一跳一跳地進來、輕輕搖一下，旁邊一張小卡片（名字、金額、留言）。只佔左下角。
//   d2（6.5 秒）：中型水晶球從上面落下、彈一次，被搖出大風雪；留言卡從球後面滑出來。3.2 小高潮：球發光、雪花噴出來。
//   d3（8 秒）：雪夜原野、大水晶球落下，名牌刻上名字、搖晃；蓄力後 4.0 玻璃發光、雪花噴出半個畫面（不碎裂），標題與金額。
// 球的玻璃、小世界、底座、卡片花樣都用 d4 那個檔裡的快取畫布（同一個主題，畫法一致）；這裡只畫各級自己的動作。
// 頂層名稱一律用 xg10t_ 開頭。時間點與 tools/alert-show/synthesize-xmas-tiers-10.py 的節拍一致。
const XG10T = {
  d1: { dur: 5.0, land: 0.5, hop: 0.74, sh0: 0.8, sh1: 1.7, card0: 0.3, type0: 0.75, type1: 2.2, amt: 2.3, end: 3.2, out: 4.45 },
  d2: { dur: 6.5, fall: 0.08, land: 0.5, hop: 0.76, sh0: 0.85, sh1: 2.25, card0: 1.0, type0: 1.35, type1: 3.0, pop: 3.2, end: 5.0, out: 6.0 },
  d3: { dur: 8.0, fall: 0.12, land: 0.62, hop: 0.88, name0: 0.95, name1: 1.6, sh0: 1.05, sh1: 2.45, card0: 1.5, type0: 1.9, type1: 3.3, charge: 3.0, boom: 4.0, title: 4.1, amt0: 4.38, amt1: 4.75 },
};
const XG10T_G = { d1: { x: 182, gy: 1042, r: 112 }, d2: { x: 330, gy: 1042, r: 185 }, d3: { x: 600, gy: 1012, r: 300 } };   // 球：gy 是底座落地的那條線，r 是玻璃半徑
const XG10T_C = { d1: { x: 640, y: 878, w: 640, h: 290 }, d2: { x: 1060, y: 872, w: 1060, h: 290 }, d3: { x: 1350, y: 668, w: 780, h: 400 } };   // 留言卡
const XG10T_AMT3 = { x: 1350, y: 372, w: 700 }, XG10T_TITLE3 = { x: 1310, y: 168, maxW: 880 };

// ---------- 標題六語與配色（不改 50_donation_core.js，在這裡補上第 10 個主題） ----------
const XG10T_TITLES = {
  'zh-TW': ['雪花小禮物!', '搖一搖!', '水晶球發光!!'],
  'zh-CN': ['雪花寄心意!', '晃一晃!', '水晶球发光!!'],
  ja: ['雪のドーム!', 'シャカシャカ!', '光の雪!!'],
  ko: ['선물이야!', '메리 크리스마스!', '대박 선물!!'],
  es: ['¡BOLA DE NIEVE!', '¡AGÍTALA!', '¡EXPLOSIÓN DE NIEVE!'],
  en: ['SNOW GLOBE!', 'SHAKE IT UP!', 'SNOW BURST!!'],
};
for (const l of Object.keys(XG10T_TITLES)) {
  for (const book of [DON_L10N[l], L10N[l]]) {   // 兩邊通常是同一個物件；不是的話兩邊都要有
    if (!book) continue; book.donTitle = book.donTitle || {};
    ['d1', 'd2', 'd3'].forEach((id, i) => { (book.donTitle[id] = book.donTitle[id] || [])[10] = XG10T_TITLES[l][i]; });
  }
}
for (const id of ['d1', 'd2', 'd3']) DON_PAL[id][10] = 'sky';

// ---------- 球裡的雪：搖動強度（各級自己的時間表）與加起來的量（先算表，每格查表＝純函式） ----------
const xg10t_env = (t, a, b, fi = 0.15, fo = 0.45) => lin(t, a, a + fi) * (1 - eio(lin(t, b - fo * 0.6, b + fo * 0.4)));
const xg10t_after = (t, t0, a, k) => (t >= t0 ? a * Math.exp(-(t - t0) * k) : 0);
const XG10T_P = {
  d1: (t) => { const T = XG10T.d1; return 0.06 + xg10t_after(t, T.land, 0.35, 3) + 0.95 * xg10t_env(t, T.sh0, T.sh1) + xg10t_after(t, T.end, 0.3, 2.5); },
  d2: (t) => { const T = XG10T.d2; return 0.06 + xg10t_after(t, T.land, 0.45, 3) + xg10t_env(t, T.sh0, T.sh1) + xg10t_after(t, T.pop, 0.75, 2) + xg10t_after(t, T.end, 0.25, 2.5); },
  d3: (t) => { const T = XG10T.d3; let p = 0.06 + xg10t_after(t, T.land, 0.5, 3) + xg10t_env(t, T.sh0, T.sh1, 0.3, 0.6);
    return p + (t < T.boom ? 1.2 * ei(lin(t, T.charge, T.boom)) : 0.6 * Math.exp(-(t - T.boom) * 2.2)); },
};
const xg10t_Et = {};
function xg10t_E(id, t) {
  const D = XG10T[id].dur; let tb = xg10t_Et[id];
  if (!tb) { const n = Math.ceil(D * 120) + 2; tb = xg10t_Et[id] = new Float32Array(n); for (let i = 1; i < n; i++) tb[i] = tb[i - 1] + XG10T_P[id](i / 120) / 120; }
  const f = clamp(t, 0, D) * 120, i = Math.floor(f), j = Math.min(i + 1, tb.length - 1); return tb[i] + (tb[j] - tb[i]) * (f - i);
}
const xg10t_squash = (t, list) => { let s = 0; for (const [h, a] of list) if (t >= h) s += a * Math.exp(-(t - h) * 12) * Math.cos((t - h) * 30); return s; };

// ---------- 畫一顆球（含底座）：o = x, gy, r, dy, sx, sy, rot, glow, lit, p, E, nk（名牌刻字進度；沒有就畫一顆星） ----------
function xg10t_snow(ctx, t, r, p, E) {   // 球裡的雪（已經裁成圓、在球的座標裡）
  const a = sstep(clamp(p * 1.15)), vort = clamp(p - 1), dot = glowDot(), k = r / XG10_CR, sc = Math.min(1, r / 260), n0 = Math.round(50 + 80 * sc), n = n0 + Math.round(170 * sc * a);
  for (let i = 0; i < n; i++) {
    const d = R(i, 851), v = 0.03 + d * 0.05, bx = (R(i, 852) * 2 - 1) * 0.88 + Math.sin(t * 0.7 + i) * 0.02, by = -0.95 + ((R(i, 853) * 1.55 + t * v) % 1.55);
    const ang = R(i, 854) * 6.283 + E * (1.5 + R(i, 855) * 2.3), rad = (0.18 + R(i, 856) * 0.68) * (1 - vort * 0.45), sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a;
    const x = mixv(bx, sx, a), y = mixv(by, sy, a); if (x * x + y * y > 0.88) continue;
    let al = (i >= n0 ? a : 1) * (0.55 + d * 0.45); if (a < 0.5) al *= clamp((0.6 - by) / 0.25) * clamp((by + 0.95) / 0.12);
    if (al <= 0.02) continue; const s = Math.max(1.6, (2.4 + d * 5 + (i % 9 === 0 ? 5 * a : 0)) * k * (1 + vort * 0.4 + a * 0.7) * (1.6 - 0.6 * sc));
    ctx.globalAlpha = al; ctx.drawImage(dot, x * r - s, y * r - s, s * 2, s * 2);
    if (a > 0.3 && i % 2 === 0) { const a2 = ang - 0.16, x2 = mixv(bx, Math.cos(a2) * rad, a), y2 = mixv(by, Math.sin(a2) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a, a), s2 = s * 0.8; ctx.globalAlpha = al * 0.45 * a; ctx.drawImage(dot, x2 * r - s2, y2 * r - s2, s2 * 2, s2 * 2); }   // 轉得快：拖一點尾巴
  }
  ctx.globalAlpha = 1;
}
function xg10t_globe(ctx, t, o) {
  const r = o.r, cs = r / XG10_CR, cy = -XG10_BASE * r, glow = o.glow || 0;
  ctx.save(); ctx.translate(o.x, o.gy + (o.dy || 0)); ctx.rotate(o.rot || 0); ctx.scale(o.sx ?? 1, o.sy ?? 1);
  const Pl = XG10_PLATE, py = cy + Pl.y * r;
  alertPiece(ctx, 'globe', 0, (cy - r) / 2, r * 2, r - cy, () => {
    ctx.save(); ctx.translate(0, cy);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
    const sc = xg10_innerScene(), m = 1.05; ctx.drawImage(sc, -r * m, -r * m * 0.98, r * 2 * m, r * 2 * m);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.arc(0, 0, r * 0.84, 0, 7, true); ctx.clip(); ctx.globalAlpha = 0.9; ctx.drawImage(sc, -r * 0.94, -r * 0.9, r * 1.88, r * 1.88); ctx.restore();   // 邊緣：透過水被壓小
    alertPiece(ctx, 'lights', 0, 0, r * 2, r * 2, () => {
      const lights = 0.65 + 0.35 * Math.sin(t * 2.3);   // 樹上的燈
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.scale(cs * m, cs * m);
      XG10_LIGHTS.forEach(([lx, ly], i) => { const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.6 + R(i, 861) * 2.2) + i)); ctx.globalAlpha = tw * lights; ctx.drawImage(tintDot(['#ffd98a', '#ff9aa8', '#fff4d0', '#a8e4ff'][i % 4]), lx - 13, ly - 13 + 4, 26, 26); });
      ctx.restore();
    });
    alertPiece(ctx, 'globeSnow', 0, 0, r * 2, r * 2, () => {
      xg10t_snow(ctx, t, r, o.p, o.E);
      const sa = sstep(clamp(o.p - 0.15)); if (sa > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * sa; ctx.rotate(o.E * 0.8); ctx.drawImage(glowDot(), -r * 0.9, -r * 0.75, r * 1.8, r * 1.5); ctx.restore(); }   // 大風雪：一片白
    });
    if (glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(0, r * 0.1, 0, 0, 0, r); gr.addColorStop(0, `rgba(235,250,255,${0.9 * glow})`); gr.addColorStop(0.5, `rgba(170,225,255,${0.45 * glow})`); gr.addColorStop(1, `rgba(140,200,255,${0.25 * glow})`); ctx.fillStyle = gr; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore(); }
    if (o.lit > 0) { const ph = (t * 0.28 + (o.ph || 0)) % 1, bx = -1.6 * r + ph * 3.2 * r, bd = xg10_band(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * o.lit; ctx.rotate(0.55); ctx.drawImage(bd, bx - 120 * cs * 1.4, -450 * cs * 1.2, 240 * cs * 1.4, 900 * cs * 1.2); ctx.restore(); }   // 流動的高光
    const cg = ctx.createLinearGradient(0, r * 0.2, 0, r); cg.addColorStop(0, 'rgba(40,70,140,0)'); cg.addColorStop(1, 'rgba(40,70,140,0.35)'); ctx.fillStyle = cg; ctx.fillRect(-r, 0, r * 2, r);
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const cu = xg10_caustic(); ctx.globalAlpha = clamp(0.55 + 0.25 * Math.sin(t * 3.1) + glow * 0.4); ctx.drawImage(cu, -r * 0.62, r * 0.47, r * 1.24, r * 0.33); ctx.restore();
    const gl = xg10_glass(), gp = 30 * cs; ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
    if (glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(glow); ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2); ctx.restore(); }
    ctx.restore();
    const bs = xg10_base(); ctx.drawImage(bs, -bs.ox * cs, cy - bs.oy * cs, bs.width * cs, bs.height * cs);
    if (o.nk === undefined) { star4(ctx, 0, py, r * 0.11, '#6a3c10', 0.85); star4(ctx, 0, py - r * 0.008, r * 0.09, '#fff2c0', 0.5); }   // 名牌太小：只刻一顆星
  });
  if (o.nk > 0) {
    const s = r / XG10_A.r, pw = Pl.w * XG10_A.r - 44, ph = Pl.h * XG10_A.r - 26, fam = nwFont(10).replace(/^900 10px /, '');
    alertPiece(ctx, 'byline', 0, py, pw * s, ph * s, () => {
      ctx.save(); ctx.translate(0, py); ctx.scale(s, s);
      if (o.nk < 1) { ctx.beginPath(); ctx.rect(-pw / 2 - 10, -ph, (pw + 20) * o.nk, ph * 2); ctx.clip(); }
      ctx.font = `900 52px ${fam}`; const nw1 = ctx.measureText(P.name).width, npx = Math.min(52, Math.floor(52 * pw / Math.max(1, nw1)));
      if (npx >= 28) { ctx.font = `900 ${npx}px ${fam}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,250,225,0.75)'; ctx.fillText(P.name, 0, 4); ctx.fillStyle = '#4a2a0c'; ctx.fillText(P.name, 0, 2); }
      else { drawMsg(ctx, P.name, 0, 2, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: 'rgba(255,250,225,0.75)', box: false }); drawMsg(ctx, P.name, 0, 0, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: '#4a2a0c', box: false }); }
      if (o.nk >= 1 && o.box !== false) dbgBox(ctx, 'text', 'name', -pw / 2, -ph / 2, pw / 2, ph / 2);
      ctx.restore();
      if (o.nk < 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const hx = (-pw / 2 + pw * o.nk) * s; ctx.drawImage(tintDot('#fff2c0'), hx - 40, py - 40, 80, 80); star4(ctx, hx, py, 34 * s, '#ffffff', 0.9); ctx.restore(); }
    });
  }
  ctx.restore();
}
function xg10t_shadow(ctx, x, gy, r, lift, a = 1) {
  alertPiece(ctx, 'effect', x, gy, r * 2.5, r * 0.3, () => {
    const k = clamp(1 - lift / 1400), w = r * 1.25 * (0.4 + 0.6 * k); ctx.save(); ctx.translate(x, gy - 4); ctx.scale(1, 0.13); ctx.globalAlpha = a * (0.25 + 0.75 * k);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, w); gr.addColorStop(0, 'rgba(20,20,60,0.7)'); gr.addColorStop(0.6, 'rgba(30,30,80,0.3)'); gr.addColorStop(1, 'rgba(30,30,80,0)'); ctx.fillStyle = gr; ctx.fillRect(-w, -w, w * 2, w * 2); ctx.restore();
  });
}
function xg10t_puffs(ctx, t, x, gy, r, hits) {   // 落地時噴起來的雪
  const dot = glowDot(); ctx.save();
  hits.forEach(([h, amp], j) => { const q = (t - h) / 0.7; if (q < 0 || q > 1) return;
    ringBurst(ctx, x, gy - 4, t - h, { r0: r * 0.8, r1: r * 2.4 * amp, sq: 0.14, dur: 0.45, col: 'rgba(225,240,255,0.85)', w: 18 * amp, rot: 0 });
    alertPiece(ctx, 'confetti', x, gy, r * 4, r * 1.5, () => {
      for (let i = 0; i < 20; i++) { const s = i % 2 ? 1 : -1, d = (r * 0.72 + R(i + j * 40, 871) * r * 0.9 * amp) * eo(q), py = gy - 8 - Math.sin(Math.min(1, q * 1.3) * Math.PI) * (12 + R(i, 872) * r * 0.5) * amp, sz = (8 + R(i, 873) * r * 0.2) * (0.6 + amp * 0.5);
        ctx.globalAlpha = (1 - q) * 0.75; ctx.drawImage(dot, x + s * d - sz, py - sz, sz * 2, sz * 2); }
    });
  });
  ctx.restore();
}
function xg10t_flakes(ctx, t, t0, cx, cy, o) {   // 從球裡噴出來的雪花：先往外，之後慢慢往下飄。o: n, d0, d1, s0, s1, up（只往上半邊）, life, layer（1 只畫小的、2 只畫大的模糊雪花）
  const q = t - t0; if (q < 0) return; const life = o.life ?? 1e9, fade = clamp((life - q) / 0.6);
  if (fade <= 0) return;
  alertPiece(ctx, 'flakes', cx, cy, o.d1 * 2.4, o.d1 * 2, () => {
    for (let i = 0; i < o.n; i++) {
      const big = i % 5 === 0; if ((o.layer === 1 && big) || (o.layer === 2 && !big)) continue;
      const a = o.up ? -Math.PI * (0.06 + 0.88 * R(i, 881)) : R(i, 881) * Math.PI * 2, D = o.d0 + R(i, 882) * (o.d1 - o.d0), out = D * (1 - Math.exp(-q * 3.2)), sp = 30 + R(i, 883) * 60;
      const x = cx + Math.cos(a) * out * 1.2 + Math.sin(q * 0.9 + i) * 24 * Math.min(1, q), y = cy + Math.sin(a) * out * 0.85 + Math.max(0, q - 0.4) * sp;
      const s = (big ? o.s1 : o.s0 + R(i, 885) * (o.s1 - o.s0) * 0.5) * (0.4 + 0.6 * eo(Math.min(1, q * 3))), v = big && o.blur !== false ? 3 : i % 3;
      ctx.save(); ctx.globalAlpha = (big ? 0.6 : 0.92) * Math.min(1, q * 6) * fade; ctx.translate(x, y); ctx.rotate(R(i, 886) * 6 + q * (R(i, 887) - 0.5) * 2.4); ctx.drawImage(xg10_flake(v), -s / 2, -s / 2, s, s); ctx.restore();
    }
  });
}
function xg10t_sparks(ctx, t, t0, cx, cy, n, v0, v1, dur) {   // 細碎的光粒
  const q = t - t0; if (q < 0 || q > dur) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#dff4ff');
  alertPiece(ctx, 'confetti', cx, cy, v1 * 2, v1 * 2, () => {
    for (let i = 0; i < n; i++) { const a = R(i, 891) * 6.283, v = v0 + R(i, 892) * (v1 - v0), d = v * (1 - Math.exp(-q * 2.6)) / 2.6, s = (5 + R(i, 893) * 12) * (1 - q / dur); ctx.globalAlpha = 1 - q / dur; ctx.drawImage(dot, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d * 0.8 + q * q * 60 - s, s * 2, s * 2); }
  });
  ctx.restore();
}
function xg10t_twinkle(ctx, t, t0, cx, cy, r, n) {   // 球四周一閃一閃的星
  const q = t - t0; if (q < 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
  alertPiece(ctx, 'star', cx, cy, r * 3, r * 3, () => {
    for (let i = 0; i < n; i++) { const ph = (q * (0.8 + R(i, 961) * 0.6) + R(i, 962)) % 1, sa = Math.sin(ph * Math.PI) * Math.min(1, q * 4), a = R(i, 963) * 6.283, d = r * (1.05 + R(i, 964) * 0.35); star4(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, (6 + sa * 16) * r / 150, i % 2 ? '#ffffff' : '#fff2b0', sa * 0.9); }
  });
  ctx.restore();
}
function xg10t_snowLocal(ctx, t, x0, y0, x1, y1, n, a) {   // 只在一塊地方飄的雪（d1、d2 不蓋滿畫面）
  if (a <= 0) return; const dot = glowDot(), hh = y1 - y0; ctx.save();
  alertPiece(ctx, 'snow', (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, hh, () => {
    for (let i = 0; i < n; i++) { const d = R(i, 971), sp = 28 + d * 50, q = (t * sp + R(i, 972) * hh) % hh, y = y0 + q, x = x0 + R(i, 973) * (x1 - x0) + Math.sin(t * (0.6 + d) + i) * 16, s = 3 + d * d * 9;
      ctx.globalAlpha = a * (0.4 + 0.5 * d) * Math.min(1, q / 60, (hh - q) / 60); ctx.drawImage(dot, x - s, y - s, s * 2, s * 2); }
  });
  ctx.restore();
}

// ---------- 快取：留言卡（跟 d4 同樣的紙、緞帶、金框，大小各級不同） ----------
const xg10t_cardCs = new Map();
function xg10t_card(w, h) {
  const key = w + 'x' + h; let c = xg10t_cardCs.get(key); if (c) return c;
  const pad = 60, rr = 20, k = clamp(h / 400, 0.68, 1); c = mk(w + pad * 2, h + pad * 2); const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  x.save(); x.shadowColor = 'rgba(8,10,40,0.5)'; x.shadowBlur = 34; x.shadowOffsetY = 14; x.fillStyle = '#fff7ea'; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill(); x.restore();
  const pg = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); pg.addColorStop(0, '#fffdf6'); pg.addColorStop(0.6, '#fbf1e0'); pg.addColorStop(1, '#f1e2c8'); x.fillStyle = pg; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill();
  x.save(); x.clip();
  for (let i = 0; i < Math.round(w * h / 500); i++) { x.fillStyle = `rgba(160,120,80,${0.03 + R(i, 831) * 0.05})`; x.fillRect((R(i, 832) - 0.5) * w, (R(i, 833) - 0.5) * h, 1.5, 1.5); }   // 紙的小點
  x.save(); x.translate(w / 2 - 40 * k, -h / 2 + 40 * k); x.rotate(Math.PI / 4); const bw = 34 * k;   // 右上角斜綁的緞帶
  const rb = x.createLinearGradient(0, -bw / 2, 0, bw / 2); rb.addColorStop(0, '#e86a7a'); rb.addColorStop(0.45, '#c8354e'); rb.addColorStop(1, '#8a1e36'); x.fillStyle = rb; x.fillRect(-200, -bw / 2, 400, bw);
  x.fillStyle = '#f2cf7a'; x.fillRect(-200, -bw / 2 - 2, 400, 3); x.fillRect(-200, bw / 2 - 1, 400, 3); x.restore();
  x.restore();
  const gold = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gold.addColorStop(0, '#f6dc8e'); gold.addColorStop(0.35, '#c9933a'); gold.addColorStop(0.65, '#f3d27a'); gold.addColorStop(1, '#a8752a');
  x.strokeStyle = gold; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, rr - 8); x.stroke();
  x.lineWidth = 1.5; x.beginPath(); x.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, rr - 12); x.stroke();
  for (const sx of [-1, 1]) star4(x, sx * (w / 2 - 22), h / 2 - 22, 12, '#d9a64a');
  const cf = XG10_IMG.cflake; if (cf) { const fh = 150 * k, fw = cf.width * fh / cf.height; x.save(); x.translate(-w / 2 + 30 * k, -h / 2 + 24 * k); x.rotate(-0.22); x.shadowColor = 'rgba(40,20,10,0.35)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.drawImage(cf, -fw / 2, -fh / 2, fw, fh); x.restore(); }
  if (xg10t_cardCs.size > 6) xg10t_cardCs.clear(); xg10t_cardCs.set(key, c); return c;
}
const XG10T_INK = '#4a2638', XG10T_HAND = "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'";
function xg10t_cardBody(ctx, t, C, o) {   // d1、d2：上排「來自 名字」＋金額，下面是留言。o: reveal, tk（沒有留言時謝詞出現的進度）, amt（金額跳出的進度）, box, tag（金額改成右下角的吊牌）
  const w = C.w, h = C.h, top = -h / 2 + 50, lx = -w / 2 + 92, nameW = o.tag ? w - 140 : w * 0.5 - 70;
  alertPiece(ctx, 'byline', lx + nameW / 2, top, nameW, 44, () => {
    fitText(ctx, LX('from', P.name), lx, top, nameW, nwFont(34), '#6a2a40', null, 0, 'left');
    if (o.box) dbgBox(ctx, 'text', 'name', lx, top - 22, lx + nameW, top + 22);
  });
  const ak = o.amt ?? 1;
  if (ak > 0 && !o.tag) alertPiece(ctx, 'amount', w / 2 - 46 - w * 0.18, top + 2, w * 0.36, 56, () => {
    ctx.save(); ctx.translate(w / 2 - 46, top + 2); const s = ak < 1 ? eback(ak, 2.4) : 1; ctx.scale(s, s);
    const gg = ctx.createLinearGradient(0, -26, 0, 26); gg.addColorStop(0, '#fff6c8'); gg.addColorStop(0.45, '#ffd44a'); gg.addColorStop(1, '#e89418');
    fitText(ctx, P.amountText, 0, 0, w * 0.36, "50px 'Dela Gothic One', 'Noto Sans TC'", gg, '#5a2a06', 10, 'right'); ctx.restore();
    if (ak >= 1 && o.box) dbgBox(ctx, 'text', 'amount', w / 2 - 46 - w * 0.36, top - 28, w / 2 - 46, top + 28);
  });
  alertPiece(ctx, 'rim', 0, top + 36, w - 80, 8, () => {
    ctx.save(); ctx.strokeStyle = 'rgba(190,140,60,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 7]); ctx.beginPath(); ctx.moveTo(-w / 2 + 40, top + 36); ctx.lineTo(w / 2 - 40, top + 36); ctx.stroke(); ctx.restore();
  });
  const my0 = top + 44, my1 = h / 2 - (o.tag ? 50 : 28), my = (my0 + my1) / 2, mh = my1 - my0, mw = w - 96;
  alertPiece(ctx, 'message', 0, my, mw, mh, () => {
    if (P.msg) drawMsg(ctx, P.msg, 0, my, mw, mh, { max: o.max ?? 40, min: 17, weight: 700, fam: XG10T_HAND, fill: XG10T_INK, reveal: o.reveal, box: o.box });
    else { const a = clamp(o.tk ?? 1); ctx.save(); ctx.globalAlpha *= a; fitText(ctx, LX('thanks'), 0, my, mw, cyFont(Math.min(56, mh * 0.6)), XG10T_INK, null, 0, 'center'); ctx.restore(); if (o.box && a >= 1) dbgBoxC(ctx, 'text', 'msg', 0, my, mw, Math.min(56, mh * 0.6) * 1.2); }
  });
}
function xg10t_pill(ctx, x, y, k, maxW) {   // d1、d2 的小標題：深藍底帶＋金邊＋白字，左邊一顆雪花
  if (k <= 0) return; const s = k < 1 ? eback(k, 2.2) : 1, font = titleFont(CFG.title).replace('200px', '54px');
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.035); ctx.scale(s, s);
  ctx.font = font; const tw = Math.min(maxW, ctx.measureText(CFG.title).width), w = tw + 96, h = 76;
  alertPiece(ctx, 'badge', w / 2, 0, w, h, () => {
    const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, '#2a4ea8'); bg.addColorStop(1, '#122a6a');
    ctx.save(); ctx.shadowColor = 'rgba(10,20,60,0.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6; ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(0, -h / 2, w, h, h / 2); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#f3d27a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(0, -h / 2, w, h, h / 2); ctx.stroke();
    ctx.save(); ctx.translate(40, 0); ctx.rotate(t0Spin(k)); ctx.drawImage(xg10_flake(0), -26, -26, 52, 52); ctx.restore();
  });
  alertPiece(ctx, 'heading', 72 + tw / 2, 3, Math.max(1, tw), h * 0.7, () => {
    fitText(ctx, CFG.title, 72, 3, maxW, font, '#ffffff', '#0a1a4a', 8, 'left');
    if (k >= 1) dbgBox(ctx, 'text', 'title', 0, -h / 2, w, h / 2);
  });
  ctx.restore();
}
function xg10t_tag(ctx, t, x, y, k, box) {   // d1 的金額吊牌：紅底金邊，掛在卡片右下角（x 是右緣）
  if (k <= 0) return; const font = "52px 'Dela Gothic One', 'Noto Sans TC'"; ctx.save(); ctx.font = font; const tw0 = ctx.measureText(P.amountText).width, f = Math.min(1, 300 / tw0), tw = tw0 * f, w = tw + 56, h = 70;
  const s = k < 1 ? eback(k, 2.4) : 1; ctx.translate(x - w / 2, y); ctx.rotate(-0.04 + Math.sin(t * 2) * 0.01); ctx.scale(s, s);
  alertPiece(ctx, 'item', 0, 0, w, h, () => {
    ctx.save(); ctx.shadowColor = 'rgba(40,0,10,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, '#e2485e'); bg.addColorStop(1, '#9a1a34'); ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 16); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#f3d27a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 12); ctx.stroke();
  });
  alertPiece(ctx, 'amount', 0, 2, Math.max(1, tw), h, () => {
    const gg = ctx.createLinearGradient(0, -26, 0, 26); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.5, '#ffd84a'); gg.addColorStop(1, '#ffb21a');
    fitText(ctx, P.amountText, 0, 2, 300, font, gg, '#4a0a14', 10, 'center');
    if (k >= 1 && box) dbgBox(ctx, 'text', 'amount', -tw / 2, -h / 2, tw / 2, h / 2);
  });
  ctx.restore();
}
const t0Spin = (k) => (1 - eo(clamp(k))) * -2.4;

// ---------------- d1：小水晶球（左下角） ----------------
function xg10t_pose1(t) {
  const T = XG10T.d1, G = XG10T_G.d1, k = lin(t, 0, T.land), u = Math.min(1.999, k * 2), f = u % 1;
  let x = mixv(-230, G.x, eo(k)), dy = 0, rot = 0;
  if (t < T.land) { dy = -(Math.floor(u) ? 34 : 70) * 4 * f * (1 - f); rot = -0.3 * (1 - eo(k)) + 0.12 * Math.sin(f * Math.PI) * (Math.floor(u) ? 0.5 : 1); }   // 一跳一跳地進來
  else if (t < T.hop) { const v = lin(t, T.land, T.hop); dy = -16 * 4 * v * (1 - v); }
  const sq = xg10t_squash(t, [[T.land / 2, 0.06], [T.land, 0.12], [T.hop, 0.05]]), env = xg10t_env(t, T.sh0, T.sh1, 0.12, 0.4);
  rot += env * 0.11 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.6) + 0.04 * Math.exp(-Math.max(0, t - T.land) * 5) * Math.sin((t - T.land) * 20) * (t > T.land ? 1 : 0);
  x += env * 5 * Math.sin((t - T.sh0) * Math.PI * 2 * 5.2);
  return { x, gy: G.gy, r: G.r, dy, sx: 1 + sq * 0.7, sy: 1 - sq, rot, cy: G.gy + dy - XG10_BASE * G.r };
}
function xg10t_d1(ctx, t) {
  const T = XG10T.d1, G = XG10T_G.d1, C = XG10T_C.d1, D = T.dur, out = ei(lin(t, T.out, D - 0.05)), po = xg10t_pose1(t);
  const glow = 0.55 * xg10t_after(t, T.end, 1, 2.2) + 0.3 * xg10t_after(t, T.amt, 1, 3) + 0.05 + 0.04 * Math.sin(t * 2.6);
  ctx.save(); ctx.translate(-out * 1080, 0);
  // 底下一層淡淡的藍光，讓小卡和直播畫面分開
  alertPiece(ctx, 'backdrop', 500, 1010, 1280, 460, () => {
    ctx.save(); ctx.globalAlpha = eo(lin(t, 0, 0.4)); ctx.translate(500, 1010); ctx.scale(1, 0.36); ctx.drawImage(tintDot('#2a3a8a'), -640, -640, 1280, 1280); ctx.restore();
  });
  xg10t_snowLocal(ctx, t, 20, 660, 980, 1075, 16, eo(lin(t, 0.2, 0.8)));
  // 卡片
  const ck = lin(t, T.card0, T.card0 + 0.42);
  if (ck > 0) { const cc = xg10t_card(C.w, C.h), e = ck < 1 ? eback(ck, 1.5) : 1;
    ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 3); ctx.translate(C.x - (1 - eo5(ck)) * 120, C.y + Math.sin(t * 1.4) * 3); ctx.rotate(-0.015 + (1 - e) * 0.12); ctx.scale(0.85 + 0.15 * e, 0.85 + 0.15 * e);
    alertPiece(ctx, 'plate', 0, 0, C.w, C.h, () => ctx.drawImage(cc, -cc.width / 2, -cc.height / 2));
    xg10t_cardBody(ctx, t, C, { reveal: msgLen() * lin(t, T.type0, T.type1), tk: lin(t, T.type0, T.type0 + 0.5), box: ck >= 1 && t >= T.type1 && out <= 0, max: 36, tag: true });
    xg10t_tag(ctx, t, C.w / 2 - 26, C.h / 2 - 6, lin(t, T.amt, T.amt + 0.3), ck >= 1 && out <= 0);
    ctx.restore();
    const q = t - T.amt; if (q >= 0 && q < 0.45) { const ax = C.x + C.w / 2 - 150, ay = C.y + C.h / 2 - 6; ringBurst(ctx, ax, ay, q, { r0: 40, r1: 200, sq: 0.45, dur: 0.4, col: 'rgba(255,236,170,0.9)', w: 14, rot: 0 }); xg10t_sparks(ctx, t, T.amt, ax, ay, 18, 200, 520, 0.6); }
  }
  xg10t_pill(ctx, C.x - C.w / 2 + 6, C.y - C.h / 2 - 30, lin(t, 0.45, 0.68), 520);
  // 小水晶球
  xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy, Math.min(1, t * 4));
  xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d1(t), E: xg10t_E('d1', t), ph: 0.4 });
  xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 0.8], [T.hop, 0.35]]);
  xg10t_flakes(ctx, t, T.end, po.x, po.cy - po.r * 0.6, { n: 9, d0: 90, d1: 230, s0: 18, s1: 40, up: true, life: 1.3, blur: false });
  xg10t_twinkle(ctx, t, T.amt, po.x, po.cy, po.r, 6);
  ctx.restore();
}

// ---------------- d2：中型水晶球（下方三分之一） ----------------
let xg10t_bankC = null;
function xg10t_bank() {   // 下方的雪堆（快取）
  if (xg10t_bankC) return xg10t_bankC; const c = mk(W, 260), x = c.getContext('2d');
  const layer = (y0, amp, f, ph, c0, c1) => { const gr = x.createLinearGradient(0, y0 - amp, 0, 260); gr.addColorStop(0, c0); gr.addColorStop(1, c1); x.fillStyle = gr; x.beginPath(); x.moveTo(0, 260);
    for (let i = 0; i <= 64; i++) { const u = i / 64; x.lineTo(u * W, y0 - amp * (0.5 + 0.5 * Math.sin(u * f + ph)) - amp * 0.4 * Math.sin(u * f * 2.3 + ph * 2)); } x.lineTo(W, 260); x.fill(); };
  x.filter = 'blur(2px)'; layer(120, 60, 7, 1, 'rgba(170,190,240,0.75)', 'rgba(90,110,180,0.9)'); layer(170, 50, 9, 3, 'rgba(225,235,255,0.95)', 'rgba(150,170,225,1)'); x.filter = 'none';
  for (let i = 0; i < 90; i++) { x.globalAlpha = 0.4 + R(i, 981) * 0.5; star4(x, R(i, 982) * W, 150 + R(i, 983) * 100, 2 + R(i, 984) * 5, '#ffffff'); }
  return (xg10t_bankC = c);
}
function xg10t_pose2(t) {
  const T = XG10T.d2, G = XG10T_G.d2; let dy = 0;
  if (t < T.land) { const k = lin(t, T.fall, T.land); dy = -980 * (1 - k * k); }
  else if (t < T.hop) { const v = lin(t, T.land, T.hop); dy = -46 * 4 * v * (1 - v); }
  const sq = xg10t_squash(t, [[T.land, 0.14], [T.hop, 0.06]]), env = xg10t_env(t, T.sh0, T.sh1, 0.15, 0.45);
  let rot = env * 0.085 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.4), x = G.x + env * 8 * Math.sin((t - T.sh0) * Math.PI * 2 * 4.8 + 1);
  rot += 0.022 * xg10t_after(t, T.pop, 1, 3) * Math.sin((t - T.pop) * 22);
  const fk = t < T.land ? lin(t, T.fall, T.land) : 1;
  return { x, gy: G.gy, r: G.r, dy, sx: (1 + sq * 0.7) * (1 - 0.03 * fk * fk * (t < T.land ? 1 : 0)), sy: (1 - sq) * (1 + 0.06 * fk * fk * (t < T.land ? 1 : 0)), rot, cy: G.gy + dy - XG10_BASE * G.r };
}
function xg10t_d2(ctx, t) {
  const T = XG10T.d2, C = XG10T_C.d2, D = T.dur, app = eo(lin(t, 0, 0.35)), out = ei(lin(t, T.out, D - 0.05)), po = xg10t_pose2(t);
  const pk = decay(t, [[T.land, 1], [T.hop, 0.35], [T.pop, 0.8]], 10), glow = 0.85 * xg10t_after(t, T.pop, 1, 1.8) + 0.4 * xg10t_after(t, T.end, 1, 2.2) + (t > T.pop ? 0.12 + 0.05 * Math.sin(t * 2.4) : 0);
  ctx.save(); ctx.globalAlpha = 1 - out * 0.6; ctx.translate(0, out * 600);
  ctx.save(); shakeAt(ctx, t, pk * 9);
  // 下方三分之一：夜色漸層＋雪堆
  alertPiece(ctx, 'backdrop', CX, 800, W, 560, () => {
    ctx.save(); ctx.globalAlpha *= app; const hz = ctx.createLinearGradient(0, 520, 0, H); hz.addColorStop(0, 'rgba(12,18,60,0)'); hz.addColorStop(0.55, 'rgba(14,22,72,0.55)'); hz.addColorStop(1, 'rgba(10,14,50,0.82)'); ctx.fillStyle = hz; ctx.fillRect(-80, 520, W + 160, H - 440);
    ctx.drawImage(xg10t_bank(), 0, H - 200 + (1 - app) * 80, W, 260); ctx.restore();
  });
  xg10t_snowLocal(ctx, t, -20, 470, W + 20, 1080, 38, app);
  // 卡片：從球後面滑出來
  const ck = lin(t, T.card0, T.card0 + 0.5);
  if (ck > 0) { const cc = xg10t_card(C.w, C.h), e = eo5(ck), cx = mixv(po.x + 60, C.x, e), sc = mixv(0.3, 1, e);
    ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 4); ctx.translate(cx, C.y + Math.sin(t * 1.3) * 3); ctx.rotate(-0.012 + (1 - e) * 0.1); ctx.scale(sc, sc);
    alertPiece(ctx, 'plate', 0, 0, C.w, C.h, () => ctx.drawImage(cc, -cc.width / 2, -cc.height / 2));
    xg10t_cardBody(ctx, t, C, { reveal: msgLen() * lin(t, T.type0, T.type1), tk: lin(t, T.type0, T.type0 + 0.5), amt: lin(t, T.pop, T.pop + 0.3), box: ck >= 1 && t >= T.type1 && out <= 0, max: 40 });
    ctx.restore();
    const q = t - T.pop; if (q >= 0 && q < 0.5) { const ax = C.x + C.w / 2 - 46 - C.w * 0.1, ay = C.y - C.h / 2 + 52; alertPiece(ctx, 'effect', ax, ay, 520, 160, () => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - q / 0.5; ctx.drawImage(tintDot('#fff6d0'), ax - 260, ay - 80, 520, 160); ctx.restore(); }); ringBurst(ctx, ax, ay, q, { r0: 60, r1: 300, sq: 0.4, dur: 0.45, col: 'rgba(255,236,170,0.9)', w: 18, rot: 0 }); }
  }
  xg10t_pill(ctx, C.x - C.w / 2 + 8, C.y - C.h / 2 - 34, lin(t, T.card0 + 0.3, T.card0 + 0.5), 640);
  // 水晶球
  if (t >= T.fall) {
    xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy);
    alertPiece(ctx, 'effect', po.x, po.cy, po.r * 3, po.r * 3, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 + glow * 0.45; ctx.translate(po.x, po.gy + 12); ctx.scale(1, 0.2); ctx.drawImage(tintDot('#cfeeff'), -po.r * 1.5, -po.r * 1.5, po.r * 3, po.r * 3); ctx.restore();   // 地上的光
    });
    alertPiece(ctx, 'effect', po.x, po.cy, po.r * 3, po.r * 3, () => {
      if (t > T.pop - 0.1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * xg10t_after(t, T.pop, 1, 1.2) + 0.15; ctx.translate(po.x, po.cy); ctx.rotate(t * 0.2); const rc = xg10_rays(), rs = po.r / 300 * 0.85; ctx.drawImage(rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs); ctx.restore(); }   // 小高潮後球後面的光芒
    });
    if (t < T.land) alertPiece(ctx, 'intro', po.x, po.cy, po.r * 2.2, po.r * 3, () => {
      const v = lin(t, T.fall, T.land); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';   // 落下的速度線
        for (let i = 0; i < 10; i++) { const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.1, len = 100 + R(i, 952) * 200, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.8) - ((t * 2200 + R(i, 954) * 700) % 700); ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.3); ctx.strokeStyle = '#d8ecff'; ctx.lineWidth = 2 + R(i, 956) * 3; ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0 - len); ctx.stroke(); }
        ctx.restore();
    });
    xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d2(t), E: xg10t_E('d2', t), ph: 0.7 });
    xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 1], [T.hop, 0.45]]);
  }
  // 小高潮：雪花從球裡噴出來
  if (t >= T.pop) { ringBurst(ctx, po.x, po.cy, t - T.pop, { r0: po.r * 0.95, r1: 520, sq: 0.8, dur: 0.5, col: 'rgba(210,240,255,0.95)', w: 30, rot: 0 }); xg10t_sparks(ctx, t, T.pop, po.x, po.cy, 40, 300, 900, 1.1); }
  xg10t_flakes(ctx, t, T.pop, po.x, po.cy - po.r * 0.3, { n: 20, d0: 220, d1: 560, s0: 26, s1: 90, up: true, life: 2.6 });
  xg10t_twinkle(ctx, t, T.end, po.x, po.cy, po.r, 8);
  ctx.restore();
  if (t >= T.pop && t < T.pop + 0.12) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - (t - T.pop) / 0.12) * 0.12, '#eef8ff'));
  ctx.restore();
}

// ---------------- d3：大水晶球（接近全螢幕） ----------------
function xg10t_pose3(t) {
  const T = XG10T.d3, G = XG10T_G.d3; let dy = 0, sx = 1, sy = 1;
  if (t < T.land) { const k = lin(t, T.fall, T.land); dy = -1100 * (1 - k * k); sy = 1 + 0.06 * k * k; sx = 1 - 0.03 * k * k; }
  else if (t < T.hop) { const v = lin(t, T.land, T.hop); dy = -70 * 4 * v * (1 - v); }
  const sq = xg10t_squash(t, [[T.land, 0.15], [T.hop, 0.07]]); sx *= 1 + sq * 0.7; sy *= 1 - sq;
  const env = xg10t_env(t, T.sh0, T.sh1, 0.18, 0.55);
  let rot = env * 0.075 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.4), jx = env * 10 * Math.sin((t - T.sh0) * Math.PI * 2 * 4.8 + 1);
  if (t > T.charge && t < T.boom) { const c = lin(t, T.charge, T.boom); jx += (R(Math.floor(t * 40), 991) - 0.5) * 8 * c * c; }   // 蓄力：抖
  if (t >= T.boom) rot += 0.025 * Math.exp(-(t - T.boom) * 3) * Math.sin((t - T.boom) * 22);
  return { x: G.x + jx, gy: G.gy, r: G.r, dy, sx, sy, rot, cy: G.gy + dy - XG10_BASE * G.r };
}
function xg10t_d3Scene(ctx, t) {
  const T = XG10T.d3, C = XG10T_C.d3, B = T.boom, po = xg10t_pose3(t), ck = lin(t, T.charge, B), cke = ei(ck), after = t >= B, qa = t - B, app = eo(lin(t, 0, 0.35));
  const pk = decay(t, [[T.land, 1], [T.hop, 0.4], [B, 1.4], [T.title, 0.4], [T.amt1, 0.3]], 9), gcx = po.x, gcy = po.cy;
  const glow = after ? 0.2 + 0.85 * Math.exp(-qa * 2.2) + 0.07 * Math.sin(t * 2.4) : 0.85 * cke;
  ctx.save(); ctx.globalAlpha = app;
  dimBG(ctx, 1, [600, 500, 1000, 'rgba(90,140,255,0.35)']);
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => {
    ctx.save(); ctx.globalAlpha *= 0.9; ctx.drawImage(xg10_bg(), -60, -40, W + 120, H + 80); ctx.restore();
  });
  ctx.save(); camV2(ctx, gcx, XG10T_G.d3.gy - XG10_BASE * XG10T_G.d3.r, 1 + 0.06 * (after ? Math.exp(-qa * 5) : cke) + pk * 0.01); shakeAt(ctx, t, pk * 16 + (t < B ? cke * 6 : 0));
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xg10_snowBg(ctx, t, 1, 0, 50));
  if (ck > 0 && t < B + 0.2) alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    ctx.fillStyle = `rgba(4,6,24,${0.45 * eo(ck) * (after ? 1 - qa / 0.2 : 1)})`; ctx.fillRect(-100, -100, W + 200, H + 200);
  });
  const ra = t < B ? 0.8 * cke : 0.28 + 0.6 * Math.exp(-qa * 1.6);   // 球後面的光芒
  if (ra > 0) alertPiece(ctx, 'effect', gcx, gcy, po.r * 3, po.r * 3, () => {
    const rc = xg10_rays(), rs = (t < B ? 0.75 + 0.25 * cke : 1.05 + 0.15 * Math.exp(-qa * 2)) * po.r / 300; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = ra; ctx.translate(gcx, gcy); ctx.rotate(t * 0.16); ctx.drawImage(rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs); ctx.restore();
  });
  xg10t_flakes(ctx, t, B, gcx, gcy - po.r * 0.2, { n: 40, d0: 260, d1: 950, s0: 30, s1: 150, layer: 2 });   // 大的模糊雪花在球後面，不擋名牌
  if (t >= T.fall) {
    xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy);
    alertPiece(ctx, 'effect', gcx, gcy, po.r * 3, po.r * 3, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32 + glow * 0.4; ctx.translate(po.x, po.gy + 16); ctx.scale(1, 0.18); ctx.drawImage(tintDot('#cfeeff'), -po.r * 1.4, -po.r * 1.4, po.r * 2.8, po.r * 2.8); ctx.restore();
    });
    if (t < T.land) alertPiece(ctx, 'intro', gcx, gcy, po.r * 2.3, po.r * 3, () => {
      const v = lin(t, T.fall, T.land); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        for (let i = 0; i < 14; i++) { const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.15, len = 140 + R(i, 952) * 280, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.9) - ((t * 2500 + R(i, 954) * 850) % 850); ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.35); ctx.strokeStyle = '#d8ecff'; ctx.lineWidth = 2 + R(i, 956) * 4; ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0 - len); ctx.stroke(); }
        ctx.restore();
    });
    xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d3(t), E: xg10t_E('d3', t), nk: lin(t, T.name0, T.name1) });
    xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 1], [T.hop, 0.45]]);
    const sw = ((t - T.name1) / 2.4) % 1;   // 名牌刻好之後偶爾閃一道光
    if (t > T.name1 && sw < 0.35) alertPiece(ctx, 'accent', po.x, gcy + XG10_PLATE.y * po.r, XG10_PLATE.w * po.r, 48, () => {
      const q = sw / 0.35, hx = po.x + (-0.5 + q) * XG10_PLATE.w * po.r, hy = po.cy + XG10_PLATE.y * po.r; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.sin(q * Math.PI) * 0.7; ctx.drawImage(tintDot('#fff0c0'), hx - 26, hy - 26, 52, 52); ctx.restore();
    });
  }
  // 蓄力：光被吸進球裡
  if (ck > 0 && t < B) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; const dot = tintDot('#d6f2ff');
    for (let i = 0; i < 44; i++) { const q = ((t - T.charge) * (0.8 + R(i, 921) * 0.9) * (1 + ck) + R(i, 922)) % 1, a = R(i, 923) * 6.283, d = po.r * 1.02 + (450 + R(i, 924) * 550) * Math.pow(1 - q, 1.6), d2 = d + 30 + 130 * (1 - q), s = 6 + R(i, 925) * 10, al = Math.sin(q * Math.PI) * Math.min(1, ck * 2.5);
      const ca = Math.cos(a), sa = Math.sin(a) * 0.85; ctx.globalAlpha = al * 0.5; ctx.strokeStyle = '#bfe8ff'; ctx.lineWidth = s * 0.5; ctx.beginPath(); ctx.moveTo(gcx + ca * d, gcy + sa * d); ctx.lineTo(gcx + ca * d2, gcy + sa * d2); ctx.stroke();
      ctx.globalAlpha = al; ctx.drawImage(dot, gcx + ca * d - s, gcy + sa * d - s, s * 2, s * 2); }
    ctx.restore();
  });
  // 爆點：衝擊波、雪花噴出半個畫面（不碎裂）
  if (after && qa < 0.8) { ringBurst(ctx, gcx, gcy, qa, { r0: po.r * 0.9, r1: 1000, sq: 0.8, dur: 0.55, col: 'rgba(210,240,255,0.95)', w: 44, rot: 0 }); ringBurst(ctx, gcx, gcy, qa - 0.12, { r0: po.r, r1: 760, sq: 0.8, dur: 0.55, col: 'rgba(255,255,255,0.8)', w: 20, rot: 0 }); }
  xg10t_sparks(ctx, t, B, gcx, gcy, 70, 400, 1300, 1.3);
  xg10t_flakes(ctx, t, B, gcx, gcy - po.r * 0.2, { n: 40, d0: 260, d1: 950, s0: 30, s1: 150, layer: 1 });
  // 卡片（留言）
  const k = lin(t, T.card0, T.card0 + 0.5);
  if (k > 0) { const cc = xg10t_card(C.w, C.h), e = k < 1 ? eback(k, 1.4) : 1;
    ctx.save(); ctx.translate(C.x + (1 - eo5(k)) * 900, C.y + Math.sin(t * 1.3) * 4); ctx.rotate(-0.022 + (1 - e) * 0.3 + Math.sin(t * 1.1) * 0.004);
    alertPiece(ctx, 'plate', 0, 0, C.w, C.h, () => ctx.drawImage(cc, -cc.width / 2, -cc.height / 2));
    const ok = t >= T.type1 && k >= 1, tw = C.w - 150, th = C.h - 110;
    alertPiece(ctx, 'message', -4, 10, tw, th, () => {
      if (P.msg) drawMsg(ctx, P.msg, -4, 10, tw, th, { max: 48, min: 22, weight: 700, fam: XG10T_HAND, fill: XG10T_INK, reveal: msgLen() * lin(t, T.type0, T.type1), box: ok });
      else { const a = lin(t, T.type0, T.type0 + 0.5); ctx.globalAlpha *= a; fitText(ctx, LX('thanks'), 0, 8, tw, cyFont(72), XG10T_INK, null, 0, 'center'); if (ok && a >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 8, tw, 86); }
    });
    ctx.restore(); }
  if (MASCOT && t >= T.amt1 - 0.2) mascotV2(ctx, t, lin(t, T.amt1 - 0.2, T.amt1 + 0.15), 1800, 975, 170, true);
  // 金額（用 d4 的金色大字快取，縮小一點）
  const ak = lin(t, T.amt0, T.amt1);
  if (ak > 0) { const c = xg10_amt(P.amountText), A = XG10T_AMT3, fit = Math.min(0.82, A.w / c.tw), s = fit * (ak < 1 ? eback(ak, 2.4) : 1) * (1 + pk * 0.05 + 0.015 * Math.sin(t * 3)), y = A.y + Math.sin(t * 1.8) * 4;
    alertPiece(ctx, 'amount', A.x, y, Math.max(1, c.tw * fit), c.th * fit * 1.1, () => {
      ctx.save(); ctx.globalAlpha *= Math.min(1, ak * 3); ctx.translate(A.x, y); ctx.scale(s, s); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
      if (ak >= 1) { dbgBoxC(ctx, 'text', 'amount', A.x, y, c.tw * fit, c.th * fit * 1.1); ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 6; i++) { const ph = (t * 0.7 + R(i, 901)) % 1, sa = Math.sin(ph * Math.PI); star4(ctx, A.x + (R(i, 902) - 0.5) * c.tw * fit, y + (R(i, 903) - 0.5) * c.th * fit * 0.9, 8 + sa * 18, i % 2 ? '#ffffff' : '#fff2b0', sa * 0.9); } ctx.restore(); }
    });
    const q = t - T.amt1; if (q >= 0 && q < 0.45) ringBurst(ctx, A.x, y, q, { r0: 140, r1: 440, sq: 0.36, dur: 0.42, col: 'rgba(255,240,200,0.9)', rot: 0 }); }
  if (t >= T.title) { ringBurst(ctx, XG10T_TITLE3.x, XG10T_TITLE3.y, t - T.title, { r1: 900, sq: 0.4, col: 'rgba(220,240,255,0.9)' }); shardsV2(ctx, XG10T_TITLE3.x, XG10T_TITLE3.y, t - T.title, 20, ['#ffffff', '#d6f2ff', '#fff2b0']); }
  heroTitle(ctx, t, XG10T_TITLE3.x, XG10T_TITLE3.y, lin(t, T.title, T.title + 0.2), { maxW: XG10T_TITLE3.maxW, rot: -0.035, pk: pk * 0.6 + 0.04 * Math.sin(t * 2.6), depth: 14, s: 0.82 });
  if (after) alertPiece(ctx, 'snow', CX, CY, W, H, () => xg10_snowBg(ctx, t * 1.1 + 3, 0.7 * lin(t, B, B + 0.6), 70, 80));
  ctx.restore(); ctx.restore();
  if (t >= T.land && t < T.land + 0.1) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - (t - T.land) / 0.1) * 0.12, '#eaf4ff'));
  if (after && qa < 0.26) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, Math.pow(1 - qa / 0.26, 2) * 0.6, '#eef8ff'));
}
function xg10t_d3(ctx, t) {
  const keep = exitV2.center, po = xg10t_pose3(Math.min(t, XG10T.d3.dur - 0.6)); exitV2.center = [po.x, po.cy];
  try { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xg10t_d3Scene }); } finally { exitV2.center = keep; }
}
VARS.d1[10] = { name: '小水晶球', fn: xg10t_d1, dur: XG10T.d1.dur };
VARS.d2[10] = { name: '搖一搖水晶球', fn: xg10t_d2, dur: XG10T.d2.dur };
VARS.d3[10] = { name: '水晶球發光', fn: xg10t_d3, dur: XG10T.d3.dur };
