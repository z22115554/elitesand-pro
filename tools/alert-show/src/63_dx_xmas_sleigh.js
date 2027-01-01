// ======================= Donation d1-d3, theme 8: Christmas sleigh (2026-12-10) =======================
// Same world as d4:8 (60_d4_xmas_sleigh.js): moonlit night, full moon, the reindeer team silhouette with a moonlight rim, gold stardust,
// gift boxes, the cream card with the red name ribbon. That file is still being reworked, so every drawing helper used here is a copy
// under the xs8t_ prefix; nothing calls into it.
//   d1 parachute gift (5 s): a small gift box floats down to the lower left under a parachute, lands, the lid pops and a small card
//      springs out of the box (name ribbon, message, amount).
//   d2 moonlit sleigh (6.5 s): a moon rises on the right, a small sleigh silhouette crosses in front of it and glides down to the left;
//      the stardust it drops falls onto the bottom third and weaves a starry banner (name, message, amount).
//   d3 gift shower (8 s): night closes over the screen (the stream still shows through), the sleigh sweeps across from the lower left
//      past the moon raining gifts; the biggest gift lands and opens into the message card; the sleigh turns back and its stardust
//      gathers into the amount (4.3 climax), the title slams in, then it holds for reading (snow, stars, a tiny sleigh circling the moon).
// Audio: public/alert-show/sfx/d1_8.ogg, d2_8.ogg, d3_8.ogg from tools/alert-show/synthesize-xmas-tiers-8.py (Jingle Bells), cued to the
// times below. Perf: moon, sky, land, every gallop frame of the team, the card and the banner are cached; per frame we only blit.
const XS8T_1 = { dur: 5, chute: 0.12, land: 1.1, pop: 1.3, type0: 1.7, type1: 2.85, amt: 3.1, out: 4.45 };
const XS8T_2 = { dur: 6.5, pass: 0.6, done: 1.85, type0: 2.05, type1: 3.1, amt: 3.24, back: 4.85, hey: 5.55, out: 6.0 };
const XS8T_3 = { dur: 8, sweep0: 0.2, moon: 1.5, sweep1: 2.15, card: 1.78, type0: 2.1, type1: 3.55, back: 3.45, boom: 4.3, title: 4.5, orbit: 4.9 };
const XS8T_IMG = {}, XS8T_C = {};
function xs8t_cv(key, w, h, paint) { let c = XS8T_C[key]; if (!c) { c = mk(Math.ceil(w), Math.ceil(h)); paint(c.getContext('2d'), c); XS8T_C[key] = c; } return c; }
function xs8t_drop(re) { for (const k of Object.keys(XS8T_C)) if (re.test(k)) delete XS8T_C[k]; }
load('../assets/xmas8_gift.png').then((im) => { XS8T_IMG.gift = im; xs8t_drop(/^gift/); });
load('../assets/xmas8_tree.png').then((im) => { XS8T_IMG.tree = im; xs8t_drop(/^(tree|land)/); });
load('../assets/xmas8_ornament.png').then((im) => { XS8T_IMG.orn = im; xs8t_drop(/^card/); });
load('../assets/xmas8_celebration.png').then((im) => { XS8T_IMG.cele = im; });

// ---------- titles in five languages and palettes for theme 8 (50_donation_core.js stays untouched) ----------
const XS8T_TITLE = {
  'zh-TW': ['驚喜送到!', '滿天星光!', '禮物雨!!'],
  'zh-CN': ['心意送到!', '雪夜星光!', '宝物雨!!'],
  ja: ['贈り物到着!', '星降る夜!', '空から贈り物!!'],
  ko: ['선물 도착!', '메리 크리스마스!', '선물 가득!!'],
  es: ['¡ENTREGA ESPECIAL!', '¡TRINEO BAJO LA LUNA!', '¡LLUVIA DE REGALOS!'],
  en: ['SPECIAL DELIVERY!', 'MOONLIT SLEIGH!', 'GIFT SHOWER!!'],
};
for (const [l, list] of Object.entries(XS8T_TITLE)) {
  for (const book of [DON_L10N[l], L10N[l]]) {   // 50 merges with Object.assign so donTitle is shared; set both to be safe
    if (!book) continue; if (!book.donTitle) book.donTitle = {};
    ['d1', 'd2', 'd3'].forEach((id, k) => { if (!book.donTitle[id]) book.donTitle[id] = []; book.donTitle[id][8] = list[k]; });
  }
}
DON_PAL.d1[8] = 'red'; DON_PAL.d2[8] = 'red'; DON_PAL.d3[8] = 'red';

// ---------- helpers ----------
function xs8t_font(px) { const l = curLang(); return `900 ${px}px ${l === 'zh-CN' ? "'Noto Sans SC'" : l === 'ja' ? "'Noto Sans JP'" : l === 'ko' ? "'Noto Sans KR'" : "'Noto Sans TC'"}`; }
function xs8t_fit(ctx, full, x, y, maxW, font, fill, align = 'center', box = null) {   // measure the full text, shrink to fit, draw
  ctx.save(); ctx.font = font; const fw = ctx.measureText(full).width, s = Math.min(1, maxW / Math.max(1, fw)), px = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.translate(x, y); ctx.scale(s, s); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = fill; ctx.fillText(full, 0, px * 0.04);
  if (box) { const x0 = align === 'left' ? 0 : align === 'right' ? -fw : -fw / 2; dbgBox(ctx, 'text', box, x0, -px * 0.55, x0 + fw, px * 0.55); }
  ctx.restore(); return fw * s;
}
const XS8T_GOLD = ['#fffdf0', '#ffe589', '#ffb52e', '#e27a12'];
function xs8t_gold(ctx) { const g = ctx.createLinearGradient(0, -72, 0, 72); g.addColorStop(0, XS8T_GOLD[0]); g.addColorStop(0.42, XS8T_GOLD[1]); g.addColorStop(0.72, XS8T_GOLD[2]); g.addColorStop(1, XS8T_GOLD[3]); return g; }
function xs8t_glow(ctx, col, x, y, w, h, a) { if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= a; ctx.drawImage(tintDot(col), x - w / 2, y - h / 2, w, h); ctx.restore(); }

// ---------- moon (same as d4: warm white disc, faint maria, glow and halo ring) ----------
function xs8t_moon(r) {
  const S = Math.ceil(r * 9.4), c0 = S / 2;
  return xs8t_cv('moon' + r, S, S, (x) => {
    let gr = x.createRadialGradient(c0, c0, r * 0.8, c0, c0, c0);
    gr.addColorStop(0, 'rgba(255,240,214,0.5)'); gr.addColorStop(0.1, 'rgba(255,228,200,0.26)'); gr.addColorStop(0.3, 'rgba(176,170,255,0.11)'); gr.addColorStop(0.62, 'rgba(110,110,220,0.04)'); gr.addColorStop(1, 'rgba(90,90,200,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    gr = x.createRadialGradient(c0, c0, r * 2.35, c0, c0, r * 3.05);
    gr.addColorStop(0, 'rgba(210,220,255,0)'); gr.addColorStop(0.5, 'rgba(225,232,255,0.075)'); gr.addColorStop(1, 'rgba(210,220,255,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r * 3.05, 0, 7); x.fill();
    x.save(); x.shadowColor = 'rgba(255,246,222,0.95)'; x.shadowBlur = r * 0.47;
    gr = x.createRadialGradient(c0 - r * 0.3, c0 - r * 0.35, r * 0.1, c0, c0, r);
    gr.addColorStop(0, '#fffef9'); gr.addColorStop(0.55, '#fff6e2'); gr.addColorStop(0.88, '#f5e6c8'); gr.addColorStop(1, '#ecd8b2');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r, 0, 7); x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(c0, c0, r, 0, 7); x.clip(); x.filter = `blur(${Math.max(3, r * 0.047)}px)`;
    for (const [dx, dy, rx, ry, a] of [[-0.35, -0.2, 0.34, 0.24, 0.2], [0.12, -0.4, 0.26, 0.17, 0.15], [0.32, 0.06, 0.3, 0.36, 0.16], [-0.1, 0.34, 0.36, 0.2, 0.13], [-0.56, 0.26, 0.16, 0.22, 0.12]]) {
      x.fillStyle = `rgba(196,174,148,${a})`; x.beginPath(); x.ellipse(c0 + dx * r, c0 + dy * r, rx * r, ry * r, dx, 0, 7); x.fill();
    }
    x.filter = 'none';
    for (let i = 0; i < 14; i++) {
      const a = R(i, 831) * 6.283, d = Math.sqrt(R(i, 832)) * r * 0.84, cr = (3 + R(i, 833) * 9) * r / 150, px = c0 + Math.cos(a) * d, py = c0 + Math.sin(a) * d;
      x.fillStyle = 'rgba(190,166,140,0.2)'; x.beginPath(); x.arc(px, py, cr, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,252,240,0.4)'; x.lineWidth = 1.2; x.beginPath(); x.arc(px - 0.6, py - 0.8, cr, 3.6, 5.8); x.stroke();
    }
    gr = x.createRadialGradient(c0 - r * 0.2, c0 - r * 0.25, r * 0.6, c0, c0, r * 1.02); gr.addColorStop(0, 'rgba(170,140,110,0)'); gr.addColorStop(1, 'rgba(170,140,110,0.26)');
    x.fillStyle = gr; x.fillRect(c0 - r, c0 - r, r * 2, r * 2);
    x.restore();
  });
}
function xs8t_moonAt(ctx, M, k, pulse) {   // k: entrance 0..1 (grows and fades in)
  if (k <= 0) return; const c = xs8t_moon(M.r), s = 0.86 + 0.14 * eo(k);
  ctx.save(); ctx.globalAlpha *= clamp(k * 1.4); ctx.translate(M.x, M.y); ctx.scale(s, s); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
  xs8t_glow(ctx, '#fff0d0', M.x, M.y, M.r * 5.6, M.r * 5.6, clamp(0.12 + pulse * 0.4) * k);
}

// ---------- reindeer team (side silhouette, origin at the sleigh, flying right; 10 gallop frames cached) ----------
const XS8T_TK = 1.25, XS8T_TP = 22, XS8T_TB = { x0: -150, y0: -205, x1: 580, y1: 92 }, XS8T_TA = { x: 215, y: -45 };
function xs8t_taper(x, ax, ay, bx, by, wa, wb) {
  const d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d;
  x.beginPath(); x.moveTo(ax + nx * wa / 2, ay + ny * wa / 2); x.lineTo(bx + nx * wb / 2, by + ny * wb / 2); x.lineTo(bx - nx * wb / 2, by - ny * wb / 2); x.lineTo(ax - nx * wa / 2, ay - ny * wa / 2); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(ax + wa / 2, ay); x.arc(ax, ay, wa / 2, 0, 7); x.moveTo(bx + wb / 2, by); x.arc(bx, by, wb / 2, 0, 7); x.fill();
}
function xs8t_limb(x, ax, ay, a1, l1, a2, l2, w0, w1, w2, e) {
  const kx = ax + Math.cos(a1) * l1, ky = ay + Math.sin(a1) * l1, hx = kx + Math.cos(a2) * l2, hy = ky + Math.sin(a2) * l2;
  xs8t_taper(x, ax, ay, kx, ky, w0 + e, w1 + e); xs8t_taper(x, kx, ky, hx, hy, w1 + e, w2 + e);
  x.beginPath(); x.ellipse(hx + Math.cos(a2) * 2.5, hy + Math.sin(a2) * 2.5, (w2 + 4 + e) / 2, (w2 + 1.5 + e) / 2, a2, 0, 7); x.fill();
}
function xs8t_legs(x, A, e, front, hind) {   // flying gallop: front legs reach and tuck, hind legs kick back
  const fa = 0.55 + 0.45 * Math.sin(A), ha = 2.05 + 0.3 * Math.sin(A + Math.PI);
  xs8t_limb(x, front[0], front[1], fa, 24, fa + 1.3 + 0.5 * Math.cos(A), 24, 15, 8, 6, e);
  xs8t_limb(x, hind[0], hind[1], ha, 27, ha + 0.5 + 0.25 * Math.cos(A + Math.PI), 31, 22, 9, 6.5, e);
}
function xs8t_antler(x, bx, by, k, w, e) {
  x.lineWidth = w + e; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(bx, by); x.bezierCurveTo(bx - 10 * k, by - 22 * k, bx - 22 * k, by - 40 * k, bx - 18 * k, by - 58 * k); x.bezierCurveTo(bx - 16 * k, by - 70 * k, bx - 6 * k, by - 78 * k, bx + 6 * k, by - 82 * k); x.stroke();
  x.lineWidth = w * 0.72 + e; x.beginPath();
  for (const [a, b, c, d] of [[-2, -6, 16, -13], [-5, -15, 14, -24], [-14, -33, 2, -46], [-19, -50, -5, -66], [-17, -62, -31, -73]]) { x.moveTo(bx + a * k, by + b * k); x.quadraticCurveTo(bx + (a + c) * 0.5 * k, by + Math.min(b, d) * k, bx + c * k, by + d * k); }
  x.stroke();
}
function xs8t_deer(x, ph, e, col, far, nose) {
  const A = ph * 6.2832;
  x.fillStyle = far; x.strokeStyle = far;
  xs8t_legs(x, A + 0.8, e, [28, 4], [-46, 2]);
  xs8t_antler(x, 57, -64, 0.94, 4.2, e);
  x.fillStyle = col; x.strokeStyle = col;
  x.beginPath(); x.moveTo(-50, -16);
  x.bezierCurveTo(-32, -25, 4, -21, 26, -25); x.bezierCurveTo(36, -30, 46, -46, 56, -60); x.bezierCurveTo(60, -68, 70, -70, 78, -64);
  x.bezierCurveTo(86, -58, 94, -52, 100, -47); x.bezierCurveTo(105, -43, 102, -37, 96, -38); x.bezierCurveTo(88, -38, 78, -41, 70, -42);
  x.bezierCurveTo(64, -38, 58, -30, 55, -22); x.lineTo(60, -16); x.lineTo(54, -13); x.lineTo(57, -7); x.lineTo(51, -4);
  x.bezierCurveTo(50, 8, 42, 18, 28, 20); x.bezierCurveTo(8, 23, -22, 22, -38, 17); x.bezierCurveTo(-54, 14, -63, 2, -60, -7); x.bezierCurveTo(-59, -12, -55, -15, -50, -16);
  x.closePath(); x.fill(); if (e) { x.lineWidth = e; x.lineJoin = 'round'; x.stroke(); }
  x.beginPath(); x.moveTo(64, -62); x.quadraticCurveTo(52, -75, 45, -73); x.quadraticCurveTo(51, -64, 59, -58); x.fill(); if (e) x.stroke();
  x.beginPath(); x.moveTo(-52, -15); x.quadraticCurveTo(-64, -27, -62, -31); x.quadraticCurveTo(-55, -25, -47, -17); x.fill(); if (e) x.stroke();
  xs8t_legs(x, A, e, [36, 8], [-42, 6]);
  xs8t_antler(x, 62, -66, 1, 4.6, e);
  if (nose === undefined) return;
  x.strokeStyle = '#a82a44'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(44, -40); x.quadraticCurveTo(50, -28, 56, -20); x.stroke();
  x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(54, -14, 3.6, 0, 7); x.fill(); x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(53, -15.2, 1.3, 0, 7); x.fill();
  if (nose) {
    x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ff4a40'), 100 - 16, -41 - 16, 32, 32); x.restore();
    x.fillStyle = '#ff6a5a'; x.beginPath(); x.arc(101, -41.5, 3.6, 0, 7); x.fill();
  }
}
function xs8t_sleigh(x, e, body, dark, detail) {
  x.strokeStyle = body; x.lineCap = 'round'; x.lineJoin = 'round';
  const runner = () => { x.beginPath(); x.moveTo(-124, 44); x.bezierCurveTo(-138, 50, -130, 62, -112, 62); x.bezierCurveTo(-60, 66, 20, 66, 72, 60); x.bezierCurveTo(98, 56, 114, 40, 110, 22); x.bezierCurveTo(107, 10, 94, 10, 94, 20); x.bezierCurveTo(94, 27, 102, 28, 103, 22); };
  x.lineWidth = 5 + e; runner(); x.stroke();
  x.lineWidth = 4 + e; x.beginPath(); for (const sx of [-84, -24, 36]) { x.moveTo(sx, 38); x.lineTo(sx + 2, 62); } x.stroke();
  const shell = () => { x.beginPath(); x.moveTo(-100, 42); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.bezierCurveTo(-88, -36, -80, -26, -66, -24); x.lineTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.bezierCurveTo(84, -38, 72, -40, 74, -30); x.bezierCurveTo(76, -6, 64, 28, 40, 42); x.closePath(); };
  x.fillStyle = dark; x.strokeStyle = dark; x.lineWidth = e;
  x.save(); x.translate(-96, -82); x.rotate(-0.35); x.fillRect(-11 - e / 2, -11 - e / 2, 22 + e, 20 + e); x.restore();
  x.beginPath(); x.ellipse(-76, -50, 34 + e / 2, 30 + e / 2, -0.2, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-72, -76); x.lineTo(-60, -93); x.lineTo(-52, -87); x.lineTo(-62, -73); x.closePath(); x.fill(); if (e) x.stroke();
  x.beginPath(); x.ellipse(-34, -40, 26 + e / 2, 25 + e / 2, 0, 0, 7); x.fill();
  x.beginPath(); x.arc(-22, -72, 12 + e / 2, 0, 7); x.fill();
  x.beginPath(); x.ellipse(-13, -63, 9 + e / 2, 13 + e / 2, 0.3, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-10, -78); x.bezierCurveTo(-12, -94, -24, -102, -36, -98); x.bezierCurveTo(-42, -96, -46, -90, -48, -86); x.lineTo(-40, -86); x.bezierCurveTo(-38, -84, -36, -80, -35, -77); x.closePath(); x.fill(); if (e) x.stroke();
  x.beginPath(); x.arc(-48, -86, 5.5 + e / 2, 0, 7); x.fill();
  x.lineWidth = 9 + e; x.beginPath(); x.moveTo(-24, -50); x.lineTo(2, -46); x.stroke();
  x.fillStyle = body; x.strokeStyle = body; shell(); x.fill(); if (e) { x.lineWidth = e; x.stroke(); }
  if (!detail) return;
  x.save(); shell(); x.clip(); const gr = x.createLinearGradient(0, -60, 0, 44); gr.addColorStop(0, 'rgba(120,30,58,0.55)'); gr.addColorStop(1, 'rgba(40,10,30,0)'); x.fillStyle = gr; x.fillRect(-130, -70, 230, 120); x.restore();
  x.strokeStyle = '#e8c070'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(-100, 40); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.moveTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.stroke();
  x.lineWidth = 1.6; x.beginPath(); x.moveTo(-96, 30); x.bezierCurveTo(-40, 34, 20, 32, 52, 24); x.stroke();
  star4(x, -30, 8, 10, '#ffd884', 0.95);
  x.strokeStyle = '#e2b866'; x.lineWidth = 3; runner(); x.stroke(); x.strokeStyle = 'rgba(255,244,210,0.8)'; x.lineWidth = 1; runner(); x.stroke();
  x.fillStyle = '#aeb6d8'; x.beginPath(); x.ellipse(-22, -78, 13, 3.5, 0, 0, 7); x.fill(); x.beginPath(); x.arc(-48, -86, 5, 0, 7); x.fill();
  x.fillStyle = 'rgba(174,182,216,0.75)'; x.beginPath(); x.ellipse(-12, -61, 7, 10, 0.3, 0, 7); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ffc764'), 92 - 22, -36 - 22, 44, 44); x.restore();
  x.strokeStyle = '#7a5a30'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(86, -48); x.lineTo(92, -40); x.stroke();
  x.fillStyle = '#fff0c0'; x.beginPath(); x.arc(92, -36, 3.4, 0, 7); x.fill();
}
const XS8T_DEER = [[430, -26, 0.0, true], [250, -10, 0.37, false]];
function xs8t_team(x, ph, e, rim) {
  const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: '#0e1130', farLeg: '#0a0c26', near: '#171c3c', nearLeg: '#10142f', body: '#231a3a', dark: '#2a1a34' };
  const bob = (o) => Math.sin((ph + o) * 6.2832) * 3;
  for (const [dx, dy, o] of XS8T_DEER) { x.save(); x.translate(dx + 16, dy - 9 + bob(o + 0.3)); x.scale(0.94, 0.94); xs8t_deer(x, ph + o + 0.27, e, C.far, C.farLeg); x.restore(); }
  if (!rim) {
    x.strokeStyle = '#d7ad62'; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(74, -18); x.lineTo(222, -6 + bob(0.37)); x.lineTo(296, -18 + bob(0.37)); x.lineTo(402, -22 + bob(0)); x.lineTo(476, -34 + bob(0)); x.stroke();
    x.lineWidth = 1.3; x.beginPath(); x.moveTo(2, -46); x.quadraticCurveTo(160, -30, 318, -52 + bob(0.37)); x.lineTo(500, -70 + bob(0)); x.stroke();
    for (const [bx, by] of [[110, -15], [150, -12], [190, -9], [350, -20], [384, -21]]) { x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(bx, by + 2, 3, 0, 7); x.fill(); x.fillStyle = '#fff8e0'; x.beginPath(); x.arc(bx - 0.8, by + 1, 1.1, 0, 7); x.fill(); }
  }
  xs8t_sleigh(x, e, C.body, C.dark, !rim);
  for (const [dx, dy, o, lead] of [XS8T_DEER[1], XS8T_DEER[0]]) { x.save(); x.translate(dx, dy + bob(o)); xs8t_deer(x, ph + o, e, C.near, C.nearLeg, rim ? undefined : lead); x.restore(); }
}
function xs8t_teamFrame(f) {
  const B = XS8T_TB, K = XS8T_TK, p = XS8T_TP, w = (B.x1 - B.x0 + p * 2) * K, h = (B.y1 - B.y0 + p * 2) * K;
  return xs8t_cv('team' + f, w, h, (x, c) => {
    const ph = f / 10, place = (q) => { q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K); };
    const rim = mk(c.width, c.height), r = rim.getContext('2d'); place(r); xs8t_team(r, ph, 3.4, '#e2e8ff');
    x.filter = 'blur(6px)'; x.globalAlpha = 0.85; x.drawImage(rim, 0, 0); x.filter = 'none'; x.globalAlpha = 1; x.drawImage(rim, 0, 0);
    place(x); xs8t_team(x, ph, 0, null);
  });
}
function xs8t_teamAt(ctx, S, a = 1) {   // S: { x, y, s, face, rot, ph }
  const f = ((Math.floor(S.ph * 10) % 10) + 10) % 10, c = xs8t_teamFrame(f), K = XS8T_TK, B = XS8T_TB, p = XS8T_TP;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(S.x, S.y); ctx.rotate(S.rot); ctx.scale(S.face * S.s / K, S.s / K);
  const x = -(p - B.x0 + XS8T_TA.x) * K, y = -(p - B.y0 + XS8T_TA.y) * K;
  alertPiece(ctx, 'sleigh', x + c.width / 2, y + c.height / 2, c.width, c.height, () => ctx.drawImage(c, x, y));
  ctx.restore();
}
function xs8t_aim(raw, t) {   // heading from the path velocity (clamped to +-0.3) and gallop phase
  const S = raw(t); if (!S) return null;
  const a = raw(t - 0.02) || S, b = raw(t + 0.02) || S, vx = b.x - a.x, vy = b.y - a.y;
  S.rot = vx || vy ? clamp(S.face > 0 ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx), -0.3, 0.3) : 0; S.ph = t * 2.4; return S;
}
function xs8t_off(S, lx, ly) { const c = Math.cos(S.rot), s = Math.sin(S.rot), X = lx * S.face * S.s, Y = ly * S.s; return [S.x + X * c - Y * s, S.y + X * s + Y * c]; }
// gold stardust: one grain every dt seconds from the tail, drifting down, shrinking, fading (at(te) gives the team at that time)
function xs8t_dust(ctx, t, at, t0, t1, o = {}) {
  const dt = o.dt ?? 0.016, n = o.n ?? 80, life = o.life ?? 1.3, base = Math.floor(t / dt), A = o.a ?? 1;
  if (t >= t0 && t <= t1 + life) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < n; k++) {
      const id = base - k, te = id * dt, age = t - te; if (te < t0 || te > t1 || age > life || age < 0) continue;
      const S = at(te); if (!S) continue;
      const [ex, ey] = xs8t_off(S, -300 + R(id, 902) * 60, 96 + R(id, 903) * 18), sp = S.s * 2, q = age / life;
      const x = ex + (R(id, 904) - 0.5) * 40 * sp + Math.sin(age * 3 + id) * 14 * age, y = ey + age * (22 + R(id, 905) * 46) + (R(id, 906) - 0.5) * 30 * sp;
      const a = Math.pow(1 - q, 1.5) * A, sz = (4 + R(id, 907) * 11) * (0.5 + sp) * (1 - q * 0.6);
      ctx.globalAlpha = a; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - sz, y - sz, sz * 2, sz * 2);
      if (id % 7 === 0) star4(ctx, x, y, sz * 1.5, '#fff3c4', a * 0.9);
      if (id % 4 === 0 && q < 0.5) { const gg = sz * 4; ctx.globalAlpha = a * 0.12; ctx.drawImage(tintDot('#ffb860'), x - gg, y - gg, gg * 2, gg * 2); }
    }
    ctx.restore();
  });
}

// ---------- gift box, card, ribbon, holly, snow crystal ----------
const XS8T_LID = 101 / 206;   // gift picture: the lid (with the bow) is this top fraction
function xs8t_gift(v) {   // three colours: original mint, red box with green bow, blue box with gold bow
  const im = XS8T_IMG.gift; if (!im) return null;
  return xs8t_cv('gift' + v, im.width, im.height, (x) => { x.filter = ['none', 'hue-rotate(205deg) saturate(1.3)', 'hue-rotate(60deg) saturate(1.1)'][v]; x.drawImage(im, 0, 0); });
}
function xs8t_holly(x, px, py, rot, s) {
  x.save(); x.translate(px, py); x.rotate(rot); x.scale(s, s);
  for (const a of [-0.55, 0.5, 1.6]) {
    x.save(); x.rotate(a); const L = 62, Wd = 19, n = 4;
    x.beginPath(); x.moveTo(0, 0);
    for (let i = 1; i <= n; i++) { const u = i / n, um = (i - 0.5) / n; x.quadraticCurveTo(L * um, -Wd * 0.55 * Math.sin(Math.PI * um), L * u, -Wd * Math.sin(Math.PI * u) - (i < n ? 4 : 0)); }
    for (let i = n - 1; i >= 0; i--) { const u = i / n, um = (i + 0.5) / n; x.quadraticCurveTo(L * um, Wd * 0.55 * Math.sin(Math.PI * um), L * u, Wd * Math.sin(Math.PI * u) + (i > 0 ? 4 : 0)); }
    const gr = x.createLinearGradient(0, -Wd, 0, Wd); gr.addColorStop(0, '#4f9a58'); gr.addColorStop(1, '#1f5a34'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(200,240,190,0.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(4, 0); x.lineTo(L - 6, 0); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [9, -3], [-1, 8]]) { const gr = x.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9); gr.addColorStop(0, '#ff8a8a'); gr.addColorStop(0.6, '#d8283e'); gr.addColorStop(1, '#8a1024'); x.fillStyle = gr; x.beginPath(); x.arc(bx, by, 9, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.arc(bx - 3, by - 3.5, 2.2, 0, 7); x.fill(); }
  x.restore();
}
function xs8t_cardBg(key, w, h, hs) {   // cream card: gold edge, faint snowflakes, dotted inner frame, holly and ornament in the corners (hs: decoration scale)
  const pad = 90;
  return xs8t_cv('card' + key, w + pad * 2, h + pad * 2, (x) => {
    x.translate(pad, pad);
    x.save(); x.shadowColor = 'rgba(6,4,30,0.62)'; x.shadowBlur = 46; x.shadowOffsetY = 16;
    let gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.3, '#e3ae58'); gr.addColorStop(0.55, '#fff0c6'); gr.addColorStop(0.8, '#d69c48'); gr.addColorStop(1, '#f6d58e');
    const rr = 38 * hs;
    x.fillStyle = gr; x.beginPath(); x.roundRect(0, 0, w, h, rr); x.fill(); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fffcf4'); gr.addColorStop(1, '#f6e8d0');
    x.fillStyle = gr; x.beginPath(); x.roundRect(10 * hs, 10 * hs, w - 20 * hs, h - 20 * hs, rr - 8); x.fill();
    x.save(); x.beginPath(); x.roundRect(10 * hs, 10 * hs, w - 20 * hs, h - 20 * hs, rr - 8); x.clip();
    x.strokeStyle = 'rgba(214,186,150,0.2)'; x.lineWidth = 2; x.lineCap = 'round';
    for (let i = 0; i < Math.round(28 * w * h / 472000); i++) { const px = 40 + R(i, 921) * (w - 80), py = 40 + R(i, 922) * (h - 80), r = (9 + R(i, 923) * 15) * hs; x.beginPath(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + R(i, 924); x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r); x.lineTo(px - Math.cos(a) * r, py - Math.sin(a) * r); } x.stroke(); }
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.16, 'rgba(255,255,255,0)'); gr.addColorStop(0.84, 'rgba(150,100,60,0)'); gr.addColorStop(1, 'rgba(150,100,60,0.14)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.restore();
    x.strokeStyle = 'rgba(196,64,86,0.55)'; x.lineWidth = 3; x.lineCap = 'round'; x.setLineDash([1, 10]); x.beginPath(); x.roundRect(26 * hs, 26 * hs, w - 52 * hs, h - 52 * hs, rr - 16); x.stroke(); x.setLineDash([]);
    xs8t_holly(x, w - 46 * hs, h - 40 * hs, -0.4, 0.95 * hs); xs8t_holly(x, 44 * hs, h - 38 * hs, 0.2, 0.75 * hs);
    if (XS8T_IMG.orn) { x.save(); x.translate(w - 30 * hs, 20 * hs); x.rotate(0.22); x.scale(hs, hs); x.drawImage(XS8T_IMG.orn, -62, -70, 124, 141); x.restore(); }
  });
}
function xs8t_ribbon(ctx, cx, cy, s, maxW, ok) {   // red name ribbon (length follows the name, shrinks if too long); s: scale, maxW: widest band before scaling
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.font = xs8t_font(56); const nw = ctx.measureText(P.name).width, bw = clamp(nw + 150, Math.min(460, maxW), maxW), bh = 82;
  alertPiece(ctx, 'ribbon', 0, 0, bw + 140, bh, () => {
    for (const d of [-1, 1]) {
      const ex = d * bw / 2;
      ctx.fillStyle = '#8e1b36'; ctx.beginPath(); ctx.moveTo(ex - d * 30, -26); ctx.lineTo(ex + d * 70, -18); ctx.lineTo(ex + d * 46, 10); ctx.lineTo(ex + d * 70, 40); ctx.lineTo(ex - d * 30, 36); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5c0e22'; ctx.beginPath(); ctx.moveTo(ex - d * 2, bh / 2 - 6); ctx.lineTo(ex - d * 26, bh / 2 - 6); ctx.lineTo(ex - d * 26, 40); ctx.closePath(); ctx.fill();
    }
    const x0 = -bw / 2, band = () => { ctx.beginPath(); ctx.moveTo(x0, -bh / 2 + 5); ctx.quadraticCurveTo(0, -bh / 2 - 7, x0 + bw, -bh / 2 + 5); ctx.lineTo(x0 + bw, bh / 2 + 3); ctx.quadraticCurveTo(0, bh / 2 - 9, x0, bh / 2 + 3); ctx.closePath(); };
    let gr = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2); gr.addColorStop(0, '#f6697f'); gr.addColorStop(0.45, '#d23656'); gr.addColorStop(1, '#a11f3f');
    ctx.save(); ctx.shadowColor = 'rgba(40,0,20,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; band(); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
    ctx.save(); band(); ctx.clip(); gr = ctx.createLinearGradient(0, -bh / 2, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0, -bh / 2 - 10, bw, bh / 2 + 10); ctx.restore();
    ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0 + 4, -bh / 2 + 12); ctx.quadraticCurveTo(0, -bh / 2, x0 + bw - 4, -bh / 2 + 12); ctx.moveTo(x0 + 4, bh / 2 - 4); ctx.quadraticCurveTo(0, bh / 2 - 16, x0 + bw - 4, bh / 2 - 4); ctx.stroke();
  });
  alertPiece(ctx, 'byline', 0, 0, bw - 120, 64, () => {
    ctx.shadowColor = 'rgba(90,0,24,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    xs8t_fit(ctx, P.name, 0, 0, bw - 120, xs8t_font(56), '#fff8ea', 'center', ok ? 'name' : null);
  });
  ctx.restore();
}
function xs8t_crystal() {
  return xs8t_cv('crys', 100, 100, (x) => {
    x.translate(50, 50); x.strokeStyle = '#ffffff'; x.lineCap = 'round'; x.shadowColor = 'rgba(190,220,255,0.95)'; x.shadowBlur = 8; x.lineWidth = 3.4; x.beginPath();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); x.moveTo(0, 0); x.lineTo(c * 38, s * 38); for (const [d, l] of [[15, 11], [26, 8]]) for (const sg of [-1, 1]) { const b = a + sg * 0.8; x.moveTo(c * d, s * d); x.lineTo(c * d + Math.cos(b) * l, s * d + Math.sin(b) * l); } }
    x.stroke(); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 0, 5, 0, 7); x.fill();
  });
}
// message (or the thanks line when empty); laid out from the full text so typing does not reflow
function xs8t_msg(ctx, cx, cy, w, h, rev, ok, o) {
  const fam = xs8t_font(24).split('px ')[1];
  if (P.msg) { drawMsg(ctx, P.msg, cx, cy, w, h, Object.assign({ fill: '#4a2232', fam, reveal: rev, box: ok }, o)); return; }
  ctx.save(); ctx.globalAlpha *= clamp(rev / 6); xs8t_fit(ctx, LX('thanks'), cx, cy, w - 40, xs8t_font(o.max + 8), '#4a2232', 'center', ok && rev >= 6 ? 'msg' : null); ctx.restore();
}
function xs8t_caret(ctx, t, rev, x, y, h) { if (P.msg && rev > 0 && rev < msgLen() && Math.floor(t * 4) % 2) { ctx.fillStyle = 'rgba(74,34,50,0.6)'; ctx.fillRect(x, y - h / 2, h * 0.5, h); } }
// amount: gold 3D word (wordV2 like d4) with a ring and shards when it lands
function xs8t_amount(ctx, t, x, y, t0, o) {
  const k = lin(t, t0, t0 + 0.16); if (k <= 0) return;
  alertPiece(ctx, 'effect', x, y, o.gw, o.gh, () => xs8t_glow(ctx, '#ffc85a', x, y, o.gw, o.gh, 0.32 + 0.08 * Math.sin(t * 2.6) + 0.5 * Math.exp(-(t - t0) * 3)));
  wordV2(ctx, P.amountText, x, y, k, { piece: 'amount', s: o.s, maxW: o.maxW, rot: o.rot ?? -0.03, fill: xs8t_gold(ctx), stroke: '#3c0d1e', depth: o.depth ?? 8, big: o.big ?? 2.2, beat: o.beat ?? 0 });
  ringBurst(ctx, x, y, t - t0, { r0: 40 * o.s / 0.9, r1: o.ring, sq: 0.36, w: 26, dur: 0.5, col: '#ffe9a8' });
  shardsV2(ctx, x, y, t - t0 - 0.02, o.shards ?? 22);
}
// small title tag (d1, d2): red band with gold trim and a gold star; shrinks to o.maxW
function xs8t_tag(ctx, t, x, y, k, o = {}) {
  if (k <= 0) return; const px = o.px ?? 56, font = titleFont(CFG.title).replace('200px', `${px}px`), s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.04); ctx.scale(s, s);
  ctx.font = font; const tw0 = ctx.measureText(CFG.title).width, f = Math.min(1, (o.maxW ?? 600) / tw0), tw = tw0 * f, h = px * 1.5, x0 = -28, x1 = tw + 92;
  alertPiece(ctx, 'badge', (x0 + x1) / 2, 0, x1 - x0, h, () => {
    const band = () => { ctx.beginPath(); ctx.moveTo(x0, -h / 2); ctx.lineTo(x1, -h / 2); ctx.lineTo(x1 - 16, 0); ctx.lineTo(x1, h / 2); ctx.lineTo(x0, h / 2); ctx.quadraticCurveTo(x0 - 14, 0, x0, -h / 2); ctx.closePath(); };
    ctx.save(); ctx.shadowColor = 'rgba(30,0,16,0.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    let gr = ctx.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, '#f05a74'); gr.addColorStop(0.5, '#c42a4c'); gr.addColorStop(1, '#8a1634'); band(); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
    ctx.save(); band(); ctx.clip(); gr = ctx.createLinearGradient(0, -h / 2, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0 - 20, -h / 2, x1 - x0 + 40, h / 2); ctx.restore();
    band(); ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 4; ctx.stroke();
    ctx.setLineDash([1, 8]); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,236,190,0.75)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0 + 8, -h / 2 + 9); ctx.lineTo(x1 - 8, -h / 2 + 9); ctx.moveTo(x0 + 8, h / 2 - 9); ctx.lineTo(x1 - 8, h / 2 - 9); ctx.stroke(); ctx.setLineDash([]);
    const sp = 0.75 + 0.25 * Math.sin(t * 5); star4(ctx, 12, 0, 22 * sp + 6, '#ffe7a0', 1); xs8t_glow(ctx, '#ffd890', 12, 0, 70, 70, 0.5);
  });
  alertPiece(ctx, 'heading', 46 + tw / 2, 2, Math.max(1, tw), px * f, () => {
    ctx.save(); ctx.translate(46, 2); ctx.scale(f, f); ctx.font = font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#5a0a22'; ctx.lineWidth = 9; ctx.strokeText(CFG.title, 0, 0);
    const gr = ctx.createLinearGradient(0, -px / 2, 0, px / 2); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.55, '#fff0c8'); gr.addColorStop(1, '#ffd27a'); ctx.fillStyle = gr; ctx.fillText(CFG.title, 0, 0);
    ctx.restore();
    if (k >= 1) dbgBox(ctx, 'text', 'title', x0, -h / 2, x1, h / 2);
  });
  ctx.restore();
}
// local snow (d1, d2 only snow around their own area, not over the whole stream)
function xs8t_snowIn(ctx, t, n, x0, y0, x1, y1, a, seed = 0) {
  if (a <= 0) return; const w = x1 - x0, h = y1 - y0;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const v = 40 + R(i, 1101 + seed) * 50, x = x0 + ((R(i, 1102 + seed) * w + Math.sin(t * 1.1 + i) * 22 + t * 12) % w), q = ((R(i, 1103 + seed) * h + t * v) % h) / h, y = y0 + q * h, s = 3 + R(i, 1104 + seed) * 6;
    ctx.globalAlpha = a * Math.sin(q * Math.PI) * (0.5 + R(i, 1105 + seed) * 0.4); ctx.drawImage(tintDot('#f4f7ff'), x - s, y - s, s * 2, s * 2);
  }
  ctx.restore();
}
function xs8t_twinkleIn(ctx, t, n, x0, y0, x1, y1, a, seed = 0) {
  for (let i = 0; i < n; i++) { const ph = (t * (0.35 + R(i, 941 + seed) * 0.5) + R(i, 942 + seed)) % 1, s = Math.sin(ph * Math.PI); if (s < 0.08) continue; star4(ctx, x0 + R(i, 943 + seed) * (x1 - x0), y0 + R(i, 944 + seed) * (y1 - y0), 4 + s * (5 + R(i, 945 + seed) * 10), i % 4 ? '#ffffff' : '#ffe7b0', s * 0.85 * a); }
}
function xs8t_puff(ctx, x, y, tb, n, size, a = 1) {   // snow puff on landing
  if (tb < 0 || tb > 0.8) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const an = Math.PI + R(i, 975) * Math.PI, d = (0.4 + R(i, 976)) * size * eo(tb / 0.8), s = (6 + R(i, 977) * 12) * size / 70;
    ctx.globalAlpha = (1 - tb / 0.8) * 0.75 * a; ctx.drawImage(tintDot('#f2f5ff'), x + Math.cos(an) * d * 1.4 - s, y + Math.sin(an) * d * 0.45 - s + tb * tb * 60, s * 2, s * 2); }
  ctx.restore();
}

// ======================= d1 parachute gift =======================
const XS8T_C1 = { x: 450, y: 868, w: 680, h: 292 };   // card: 110-790 x 722-1014
const XS8T_B1 = { x: 882, y: 1044, h: 150 };            // gift box when landed: bottom centre, height
function xs8t_chute() {   // parachute: red and cream gores, lit from the top, moonlight rim, scalloped hem
  return xs8t_cv('chute', 320, 200, (x) => {
    x.translate(160, 170); const R0 = 140, H0 = 128, n = 6;
    const dome = () => { x.beginPath(); x.moveTo(-R0, 0); x.bezierCurveTo(-R0, -H0 * 1.08, R0, -H0 * 1.08, R0, 0); for (let i = n - 1; i >= 0; i--) { const a = -R0 + (i + 1) * 2 * R0 / n, b = -R0 + i * 2 * R0 / n; x.quadraticCurveTo((a + b) / 2, 22, b, 0); } x.closePath(); };
    x.save(); dome(); x.clip();
    for (let i = 0; i < n; i++) {
      const a = -R0 + i * 2 * R0 / n, b = a + 2 * R0 / n;
      x.fillStyle = i % 2 ? '#fff4e2' : '#d8304e'; x.beginPath(); x.moveTo(0, -H0 * 0.95); x.quadraticCurveTo(a * 0.75, -H0 * 0.5, a, 24); x.lineTo(b, 24); x.quadraticCurveTo(b * 0.75, -H0 * 0.5, 0, -H0 * 0.95); x.closePath(); x.fill();
    }
    let gr = x.createRadialGradient(-50, -100, 10, 0, -30, 220); gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(40,10,60,0.45)');
    x.fillStyle = gr; x.fillRect(-R0 - 10, -H0 - 20, R0 * 2 + 20, H0 + 60);
    gr = x.createLinearGradient(0, -20, 0, 24); gr.addColorStop(0, 'rgba(60,10,40,0)'); gr.addColorStop(1, 'rgba(60,10,40,0.35)'); x.fillStyle = gr; x.fillRect(-R0, -20, R0 * 2, 44);
    x.restore();
    x.save(); dome(); x.strokeStyle = 'rgba(226,232,255,0.85)'; x.lineWidth = 3; x.stroke(); x.restore();
    x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(0, -H0 * 0.86, 6, 0, 7); x.fill();
  });
}
function xs8t_d1box(t) {   // box bottom centre, rotation, squash
  const T = XS8T_1, B = XS8T_B1, u = lin(t, 0, T.land), fall = 1 - u;
  const x = B.x + 150 * Math.pow(fall, 1.4) + Math.sin(t * 4.2) * 34 * fall, y = B.y - (B.y + 170) * Math.pow(fall, 2.3);
  const rot = t < T.land ? Math.sin(t * 4.2 + 1.2) * 0.2 * fall : 0, tb = t - T.land, sq = tb >= 0 ? 1 - 0.16 * Math.exp(-tb * 12) * Math.cos(tb * 30) : 1;
  return { x, y, rot, sq };
}
function v2Xs8tD1(ctx, t) {
  const T = XS8T_1, C = XS8T_C1, B = XS8T_B1, n = msgLen() || 6, out = ei(lin(t, T.out, T.dur - 0.05)), img = xs8t_gift(0);
  const bh = B.h, bw = img ? bh * img.width / img.height : bh * 0.89, bx = xs8t_d1box(t), tb = t - T.land, lq = t - T.pop;
  ctx.save(); ctx.translate(-out * 140, out * 520); ctx.rotate(out * -0.06);
  // ground shadow, local snow
  alertPiece(ctx, 'snow', 530, 815, 940, 510, () => xs8t_snowIn(ctx, t, 26, 60, 560, 1000, 1070, lin(t, 0.3, 1.0), 0));
  const near = lin(t, T.land - 0.4, T.land);
  if (near > 0) alertPiece(ctx, 'effect', B.x, B.y, bw * 1.5, 40, () => {
    ctx.save(); ctx.globalAlpha *= 0.35 * near; ctx.fillStyle = '#0c0a26'; ctx.beginPath(); ctx.ellipse(B.x, B.y + 4, bw * 0.62, bh * 0.08, 0, 0, 7); ctx.fill(); ctx.restore();
  });
  // parachute opens at 0.12; after landing the canopy drifts right, collapses and fades
  const ok = lin(t, T.chute, T.chute + 0.3), dq = lin(t, T.land, T.land + 0.75);
  if (ok > 0 && dq < 1) {
    const ch = xs8t_chute(), sx = (0.25 + 0.75 * eback(ok, 2.4)) * (1 - dq * 0.45), sy = (0.4 + 0.6 * eo(ok)) * (1 - dq * 0.7);
    const top = [bx.x + Math.sin(bx.rot) * bh, bx.y - Math.cos(bx.rot) * bh];
    const cx = top[0] + Math.sin(bx.rot * 0.5) * bh * 0.9 + eo(dq) * 150, cy = top[1] - bh * 1.2 + dq * dq * 170 - (1 - eo(ok)) * 30, crot = bx.rot * 0.6 + dq * 0.7 + Math.sin(t * 3.1) * 0.05;
    alertPiece(ctx, 'item', cx, cy - 32, 240 * sx, 200 * sy, () => {
      ctx.save(); ctx.globalAlpha *= 1 - dq;
      ctx.strokeStyle = 'rgba(240,232,214,0.9)'; ctx.lineWidth = 2; ctx.beginPath();   // lines from four points on the hem to the top of the box
      for (const f of [-0.95, -0.35, 0.35, 0.95]) { const rx = cx + Math.cos(crot) * f * 140 * sx * 0.8, ry = cy + Math.sin(crot) * f * 140 * sx * 0.8; ctx.moveTo(rx, ry); ctx.quadraticCurveTo((rx + top[0]) / 2 + dq * 30, (ry + top[1]) / 2 + dq * 40, top[0] + f * bw * 0.22, top[1] + bh * 0.06); }
      ctx.stroke();
      ctx.translate(cx, cy); ctx.rotate(crot); ctx.scale(sx * 0.8, sy * 0.8); ctx.drawImage(ch, -160, -170); ctx.restore();
    });
  }
  if (t < T.land + 0.3) {   // a short trail of gold sparkles behind the falling box
    alertPiece(ctx, 'confetti', bx.x, bx.y - bh, 220, 260, () => {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let k = 1; k <= 7; k++) { const p = xs8t_d1box(t - k * 0.045); if (t - k * 0.045 < 0) break; const s = (12 - k) * 1.4, a = (1 - k / 8) * 0.55 * (1 - lin(t, T.land, T.land + 0.3)); ctx.globalAlpha = a; ctx.drawImage(tintDot(k % 2 ? '#ffd88a' : '#ffffff'), p.x + Math.sin(k * 2.1) * 14 - s, p.y - bh * 0.5 - s, s * 2, s * 2); if (k % 3 === 1) star4(ctx, p.x + Math.sin(k * 2.1) * 14, p.y - bh * 0.5, s * 1.4, '#fff3c4', a); }
      ctx.restore();
    });
  }
  // gift box: bounces on landing; the lid pops at 1.3
  if (img) {
    alertPiece(ctx, 'gift', bx.x, bx.y - bh / 2, bw * 1.4, bh, () => {
      const lidH = img.height * XS8T_LID;
      ctx.save(); ctx.translate(bx.x, bx.y); ctx.rotate(bx.rot); ctx.scale(1 / bx.sq, bx.sq);
      ctx.drawImage(img, 0, lidH, img.width, img.height - lidH, -bw / 2, -bh * (1 - XS8T_LID), bw, bh * (1 - XS8T_LID));
      if (lq < 0) ctx.drawImage(img, 0, 0, img.width, lidH, -bw / 2, -bh, bw, bh * XS8T_LID);
      ctx.restore();
      xs8t_glow(ctx, '#ffd890', bx.x, bx.y - bh * 0.5, bh * 1.9, bh * 1.9, (0.22 + 0.08 * Math.sin(t * 3)) * lin(t, 0.2, 0.8));
      if (lq >= 0) {   // the lid flies up to the right, turns and lands leaning against the box
        const lh2 = bh * XS8T_LID, k = Math.min(1, lq / 0.55), lx = bx.x + bw * 0.8 * eo(k), ly = mixv(bx.y - bh + lh2 / 2, B.y - lh2 * 0.62, k * k) - 190 * Math.sin(Math.PI * Math.min(1, k * 1.15)), lr = 0.5 * eo(k) + Math.sin(k * Math.PI) * 1.4;
        ctx.save(); ctx.translate(lx, Math.min(ly, B.y - lh2 * 0.62)); ctx.rotate(lr); ctx.drawImage(img, 0, 0, img.width, lidH, -bw / 2, -lh2 / 2, bw, lh2); ctx.restore();
        if (lq < 0.9) { const k = lq / 0.9; star4(ctx, bx.x, bx.y - bh * 0.82, 40 + 120 * eo(k), '#fff8e0', Math.sin(Math.PI * k)); ringBurst(ctx, bx.x, bx.y - bh * 0.8, lq, { r0: 20, r1: 260, sq: 0.5, w: 16, dur: 0.45, col: '#ffe6b0' }); }
        xs8t_glow(ctx, '#ffcf70', bx.x, bx.y - bh * 1.0, bh * 1.5, bh * 2.4, 0.55 * Math.exp(-lq * 2.2) + 0.18);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';   // gold sparkles keep rising out of the box
        for (let i = 0; i < 14; i++) { const ph = (lq * (0.6 + R(i, 1201) * 0.5) + R(i, 1202)) % 1, s = 3 + R(i, 1203) * 6; ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.8; ctx.drawImage(tintDot(i % 3 ? '#ffd88a' : '#ffffff'), bx.x + (R(i, 1204) - 0.5) * bw * 0.7 + Math.sin(ph * 6 + i) * 10 - s, bx.y - bh * 0.6 - ph * 170 - s, s * 2, s * 2); }
        ctx.restore();
      }
    });
  }
  if (tb >= 0 && tb <= 0.8) alertPiece(ctx, 'confetti', B.x, B.y, 280, 140, () => xs8t_puff(ctx, B.x, B.y, tb, 16, 80));
  // card: springs out of the box, straightens and grows into place on the left
  const ck = lin(t, T.pop + 0.05, T.pop + 0.5);
  if (ck > 0) {
    const e = eo(ck), s = 0.1 + 0.9 * eback(ck, 1.5), px = mixv(B.x - 10, C.x, e), py = mixv(B.y - bh * 0.8, C.y, e) - Math.sin(Math.PI * ck) * 60, bg = xs8t_cardBg('1', C.w, C.h, 0.72), ok2 = ck >= 1 && t >= T.type1;
    ctx.save(); ctx.translate(px, py); ctx.rotate((1 - e) * 0.32 - 0.012); ctx.scale(s, s); ctx.translate(-C.x, -C.y);
    alertPiece(ctx, 'plate', C.x, C.y, C.w, C.h, () => ctx.drawImage(bg, C.x - bg.width / 2, C.y - bg.height / 2));
    const rev = n * lin(t, T.type0, T.type1);
    alertPiece(ctx, 'message', C.x, C.y - 14, C.w - 96, 156, () => {
      xs8t_msg(ctx, C.x, C.y - 14, C.w - 96, 156, rev, ok2, { max: 40, min: 19 });
      xs8t_caret(ctx, t, rev, C.x + C.w / 2 - 66, C.y + 58, 24);
    });
    xs8t_ribbon(ctx, C.x, C.y - C.h / 2 + 4, 0.74, 820, ck >= 1);
    alertPiece(ctx, 'accent', C.x, C.y, C.w, C.h, () => {
      for (let i = 0; i < 4; i++) { const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI); star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 6 + sp * 12, '#fff6d0', sp * ctx.globalAlpha); }
    });
    ctx.restore();
  }
  xs8t_amount(ctx, t, C.x, C.y + C.h / 2 - 46, T.amt, { s: 0.36, maxW: 560, gw: 560, gh: 150, ring: 420, shards: 18, depth: 6 });
  xs8t_tag(ctx, t, 92, 652, lin(t, T.pop + 0.3, T.pop + 0.5), { px: 46, maxW: 470 });
  ctx.restore();
}

// ======================= d2 moonlit sleigh =======================
const XS8T_M2 = { x: 1500, y: 398, r: 92 };
const XS8T_BN = { x: 960, y: 862, w: 1300, h: 252 };   // banner: 310-1610 x 736-988
function xs8t_haze() {   // a patch of night around the moon (not a full cover) with a few stars
  return xs8t_cv('haze', 1200, 1000, (x) => {
    const gr = x.createRadialGradient(600, 500, 30, 600, 500, 560); gr.addColorStop(0, 'rgba(14,20,64,0.72)'); gr.addColorStop(0.55, 'rgba(12,16,56,0.42)'); gr.addColorStop(1, 'rgba(10,12,48,0)');
    x.fillStyle = gr; x.save(); x.translate(600, 500); x.scale(1, 0.84); x.translate(-600, -500); x.fillRect(0, 0, 1200, 1000); x.restore();
    for (let i = 0; i < 90; i++) { const a = R(i, 1301) * 6.283, d = Math.sqrt(R(i, 1302)) * 470, s = R(i, 1303); x.globalAlpha = (0.25 + s * 0.6) * (1 - d / 520); x.fillStyle = s > 0.9 ? '#fff1d0' : '#ffffff'; x.beginPath(); x.arc(600 + Math.cos(a) * d, 500 + Math.sin(a) * d * 0.8, 0.7 + s * s * 1.6, 0, 7); x.fill(); }
  });
}
function xs8t_banner() {   // starry banner: deep blue, gold frame, stars, snow along the top edge, holly in the corners
  const B = XS8T_BN, pad = 80;
  return xs8t_cv('banner', B.w + pad * 2, B.h + pad * 2, (x) => {
    x.translate(pad, pad); const w = B.w, h = B.h, rr = 30;
    x.save(); x.shadowColor = 'rgba(4,4,24,0.6)'; x.shadowBlur = 40; x.shadowOffsetY = 14;
    let gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.3, '#e3ae58'); gr.addColorStop(0.55, '#fff0c6'); gr.addColorStop(0.8, '#d69c48'); gr.addColorStop(1, '#f6d58e');
    x.fillStyle = gr; x.beginPath(); x.roundRect(0, 0, w, h, rr); x.fill(); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1c2668'); gr.addColorStop(0.6, '#141c52'); gr.addColorStop(1, '#0e143e');
    x.fillStyle = gr; x.beginPath(); x.roundRect(9, 9, w - 18, h - 18, rr - 7); x.fill();
    x.save(); x.beginPath(); x.roundRect(9, 9, w - 18, h - 18, rr - 7); x.clip();
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { const s = 160 + R(i, 1311) * 200; x.globalAlpha = 0.07; x.drawImage(tintDot(i % 2 ? '#8f9cff' : '#d9b8ff'), R(i, 1312) * w - s, R(i, 1313) * h - s * 0.5, s * 2, s); }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 150; i++) { const s = R(i, 1321); x.globalAlpha = 0.18 + s * 0.5; x.fillStyle = s > 0.9 ? '#ffe9b8' : '#ffffff'; x.beginPath(); x.arc(14 + R(i, 1322) * (w - 28), 14 + R(i, 1323) * (h - 28), 0.6 + s * s * 1.5, 0, 7); x.fill(); }
    x.globalAlpha = 1; gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(0.2, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.restore();
    x.strokeStyle = 'rgba(255,216,140,0.7)'; x.lineWidth = 2.5; x.lineCap = 'round'; x.setLineDash([1, 9]); x.beginPath(); x.roundRect(24, 24, w - 48, h - 48, rr - 14); x.stroke(); x.setLineDash([]);
    // snow on the top edge: soft lumps lit from the upper right
    for (let i = 0; i < 58; i++) {
      const px = 6 + i * (w - 12) / 57 + (R(i, 1331) - 0.5) * 10, r = 9 + R(i, 1332) * 10 + 6 * Math.sin(i * 0.37) ** 2, py = 4 + (R(i, 1333) - 0.5) * 4;
      const g2 = x.createRadialGradient(px + r * 0.3, py - r * 0.4, 1, px, py, r); g2.addColorStop(0, '#ffffff'); g2.addColorStop(0.7, '#eef1ff'); g2.addColorStop(1, '#bcc4ea');
      x.fillStyle = g2; x.beginPath(); x.arc(px, py, r, Math.PI, 0); x.quadraticCurveTo(px + r * 0.6, py + r * 0.5, px, py + r * 0.45); x.quadraticCurveTo(px - r * 0.6, py + r * 0.5, px - r, py); x.fill();
    }
    xs8t_holly(x, 30, h - 30, 0.3, 0.8); xs8t_holly(x, w - 34, h - 32, -0.5, 0.9);
  });
}
function xs8t_d2raw(t) {   // team flies left: in front of the moon at 0.6, glides down to the left, then climbs out
  const M = XS8T_M2; if (t < 0.18 || t > 1.75) return null;
  const x = M.x - 1600 * (t - 0.6), y = M.y + 6 + 196 * Math.sin(Math.PI * clamp((t - 0.6) / 1.15)) - 300 * Math.pow(Math.max(0, t - 1.4), 1.3);
  return { x, y, s: 0.3 + 0.08 * clamp((t - 0.6) / 0.6), face: -1 };
}
function xs8t_d2back(t) {   // on the "hey": a tiny far sleigh flies back right across the moon
  const M = XS8T_M2, T = XS8T_2; if (t < T.back || t > T.back + 1.3) return null;
  return { x: M.x + 900 * (t - T.hey), y: M.y + 30 - 40 * (t - T.hey), s: 0.13, face: 1 };
}
const XS8T_FALL = 0.45;   // time for the stardust to fall onto the banner top (the banner is woven leftwards with this lag)
function xs8t_d2front(t) {   // how far the banner is woven (x, grows to the left)
  const S = xs8t_d2raw(t - XS8T_FALL); if (!S) return t < 1 ? 99999 : -99999;
  return S.x + 300 * S.s;
}
function xs8t_d2rain(ctx, t) {   // stardust falling from the team; it glints and settles when it reaches the banner top
  const dt = 0.012, base = Math.floor(t / dt), top = XS8T_BN.y - XS8T_BN.h / 2, L = XS8T_BN.x - XS8T_BN.w / 2, Rr = XS8T_BN.x + XS8T_BN.w / 2;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 120; k++) {
    const id = base - k, te = id * dt, age = t - te; if (age < 0 || age > 1.2) continue;
    const S0 = xs8t_d2raw(te); if (!S0) continue; const S = xs8t_aim(xs8t_d2raw, te);
    const [ex, ey] = xs8t_off(S, -300 + R(id, 1341) * 60, 90 + R(id, 1342) * 16); if (ex < L - 20 || ex > Rr + 20) continue;
    const fall = (top - ey) / XS8T_FALL, x = ex + (R(id, 1343) - 0.5) * 50 + Math.sin(age * 5 + id) * 8, y0 = ey + fall * age, sz = 4 + R(id, 1344) * 9;
    if (y0 < top) { ctx.globalAlpha = 0.85; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - sz, y0 - sz, sz * 2, sz * 2); if (id % 6 === 0) star4(ctx, x, y0, sz * 1.6, '#fff3c4', 0.9); continue; }
    const q = (age - XS8T_FALL) / 0.6; if (q > 1) continue;   // settled on the banner: a glint, then fades
    ctx.globalAlpha = (1 - q) * 0.9; ctx.drawImage(tintDot('#ffe3a0'), x - sz * 1.4, top - sz * 1.4 + q * 6, sz * 2.8, sz * 2.8);
    if (id % 3 === 0) star4(ctx, x, top + q * 6, sz * 2 * (1 - q), '#ffffff', 1 - q);
  }
  ctx.restore();
}
function v2Xs8tD2(ctx, t) {
  const T = XS8T_2, M = XS8T_M2, B = XS8T_BN, n = msgLen() || 6, out = ei(lin(t, T.out, T.dur - 0.05)), app = eo(lin(t, 0, 0.4));
  ctx.save(); ctx.translate(0, out * 1200);
  // faint night over the bottom third to lift the banner off the stream; a patch of night sky round the moon
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => {
    ctx.save(); ctx.globalAlpha *= app;
    const hz = ctx.createLinearGradient(0, 600, 0, H); hz.addColorStop(0, 'rgba(12,14,50,0)'); hz.addColorStop(1, 'rgba(12,14,50,0.72)'); ctx.fillStyle = hz; ctx.fillRect(-80, 600, W + 160, H - 520);
    const hc = xs8t_haze(); ctx.drawImage(hc, M.x - 600, M.y - 500);
    ctx.restore();
  });
  alertPiece(ctx, 'star', M.x, M.y, 860, 560, () => xs8t_twinkleIn(ctx, t, 14, M.x - 460, M.y - 300, M.x + 400, M.y + 260, app, 7));
  const pulse = decay(t, [[T.pass, 0.8], [T.amt, 0.4], [T.hey, 0.6]], 3) + 0.08 * Math.sin(t * 1.7);
  alertPiece(ctx, 'item', M.x, M.y, M.r * 2, M.r * 2, () => {
    xs8t_moonAt(ctx, M, lin(t, 0, 0.45), pulse);
    if (t >= T.pass - 0.05 && t < T.pass + 0.8) { const q = lin(t, T.pass - 0.05, T.pass + 0.8); star4(ctx, M.x - 30, M.y - 8, 40 + 110 * eo(q), '#fffaf0', Math.sin(q * Math.PI) * 0.9); }
  });
  // the tiny sleigh flying back (in front of the moon)
  const Sb = xs8t_aim(xs8t_d2back, t);
  if (Sb) { xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d2back, te), T.back, T.back + 1.3, { n: 30, dt: 0.03, life: 0.8 }); xs8t_teamAt(ctx, Sb, clamp(Math.min(t - T.back, T.back + 1.3 - t) * 4)); }
  if (t >= T.hey - 0.05 && t < T.hey + 0.6) alertPiece(ctx, 'effect', M.x, M.y, M.r * 2, M.r * 2, () => {
    const q = lin(t, T.hey - 0.05, T.hey + 0.6); star4(ctx, M.x + 20, M.y + 20, 30 + 80 * eo(q), '#fff6dc', Math.sin(q * Math.PI));
  });
  alertPiece(ctx, 'snow', CX, 800, W, 560, () => xs8t_snowIn(ctx, t, 34, 0, 520, W, 1080, app * 0.9, 20));
  // banner: woven right to left behind the falling stardust; gifts pop onto the corners once done
  const front = xs8t_d2front(t), L = B.x - B.w / 2 - 80, Rr = B.x + B.w / 2 + 80, bk = decay(t, [[T.done, 1], [T.amt, 0.7]], 9), bn = xs8t_banner();
  if (front < Rr) {
    ctx.save(); const s = 1 + bk * 0.012; ctx.translate(B.x, B.y); ctx.scale(s, s); ctx.translate(-B.x, -B.y);
    alertPiece(ctx, 'plate', B.x, B.y, B.w, B.h, () => {
      ctx.save(); ctx.beginPath(); ctx.rect(Math.max(L, front), B.y - B.h, Rr - Math.max(L, front), B.h * 2); ctx.clip(); ctx.drawImage(bn, B.x - bn.width / 2, B.y - bn.height / 2); ctx.restore();
      if (front > L && front < Rr) xs8t_glow(ctx, '#ffd890', front, B.y, 140, B.h * 1.5, 0.9);
    });
    const ok = t >= T.type1, rev = n * lin(t, T.type0, T.type1);
    if (t >= T.done) {
      alertPiece(ctx, 'message', B.x - 40, B.y + 24, B.w - 220, B.h - 92, () => xs8t_msg(ctx, B.x - 40, B.y + 24, B.w - 220, B.h - 92, rev, ok, { max: 42, min: 20, fill: '#fdf6e6', glow: 'rgba(150,170,255,0.55)', glowB: 10 }));
      xs8t_ribbon(ctx, 800, B.y - B.h / 2 + 2, 0.7 * (t < T.done + 0.3 ? eback(lin(t, T.done, T.done + 0.3), 1.8) : 1), 880, t > T.done + 0.3);
    }
    ctx.restore();
    if (t >= T.done) for (const [gx, gy, gh, v, d] of [[B.x - B.w / 2 + 34, B.y + B.h / 2 + 10, 96, 1, 0], [B.x + B.w / 2 - 28, B.y + B.h / 2 + 12, 112, 2, 0.08]]) {
      const img = xs8t_gift(v), k = lin(t, T.done + d, T.done + d + 0.35); if (!img || k <= 0) continue; const s = eback(k, 2.4), w = gh * img.width / img.height, hop = Math.abs(Math.sin((t - T.done) * 3 + d * 9)) * 4 * lin(t, T.amt, T.amt + 0.3);
      alertPiece(ctx, 'gift', gx, gy - hop - gh * s / 2, w * s, gh * s, () => {
        xs8t_glow(ctx, '#ffd890', gx, gy - gh * 0.5, gh * 1.6, gh * 1.6, 0.3);
        ctx.save(); ctx.translate(gx, gy - hop); ctx.rotate((d ? 0.1 : -0.12)); ctx.scale(s, s); ctx.drawImage(img, -w / 2, -gh, w, gh); ctx.restore();
      });
    }
    if (t >= T.done && t < T.done + 0.6) {   // a sheen sweeps across the finished banner
      alertPiece(ctx, 'accent', B.x, B.y, B.w, B.h, () => {
        const q = eio(lin(t, T.done, T.done + 0.6)), sx = mixv(B.x - B.w / 2 - 200, B.x + B.w / 2 + 200, q);
        ctx.save(); ctx.beginPath(); ctx.roundRect(B.x - B.w / 2 + 9, B.y - B.h / 2 + 9, B.w - 18, B.h - 18, 23); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0); gr.addColorStop(0, 'rgba(255,230,170,0)'); gr.addColorStop(0.5, 'rgba(255,236,190,0.38)'); gr.addColorStop(1, 'rgba(255,230,170,0)');
        ctx.fillStyle = gr; ctx.transform(1, 0, -0.35, 1, 0.35 * B.y, 0); ctx.fillRect(sx - 160, B.y - B.h, 320, B.h * 2); ctx.restore();
      });
    }
  }
  // team gliding down-left with its stardust rain
  if (t >= 0.18 && t <= 1.75 + 1.2) alertPiece(ctx, 'confetti', CX, 520, W, 820, () => xs8t_d2rain(ctx, t));
  const S = xs8t_aim(xs8t_d2raw, t);
  if (S) { xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d2raw, te), 0.2, 1.75, { n: 50, life: 0.7, a: 0.6 }); xs8t_teamAt(ctx, S, 1); }
  xs8t_tag(ctx, t, 330, 666, lin(t, T.done + 0.1, T.done + 0.3), { px: 50, maxW: 420 });
  xs8t_amount(ctx, t, 1400, B.y - B.h / 2 + 4, T.amt, { s: 0.5, maxW: 430, gw: 640, gh: 180, ring: 380, shards: 24, depth: 7, beat: bk * 0.03 });
  if (t >= T.amt && t <= T.amt + 1.4) alertPiece(ctx, 'flakes', 1400, B.y - B.h / 2 + 4, 560, 240, () => {
    ctx.save(); const q = t - T.amt, cr = xs8t_crystal(); for (let i = 0; i < 10; i++) { const a = R(i, 1351) * 6.283, v = 300 + R(i, 1352) * 400, k = (1 - Math.exp(-q * 3)) / 3, s = (20 + R(i, 1353) * 22) * (1 - q / 1.6); ctx.globalAlpha = Math.pow(1 - q / 1.4, 1.2); ctx.save(); ctx.translate(1400 + Math.cos(a) * v * k * 1.4, B.y - B.h / 2 + Math.sin(a) * v * k * 0.7 + q * q * 60); ctx.rotate(q * 3 * (i % 2 ? 1 : -1)); ctx.drawImage(cr, -s / 2, -s / 2, s, s); ctx.restore(); } ctx.restore();
  });
  ctx.restore();
}

// ======================= d3 gift shower =======================
const XS8T_M3 = { x: 1490, y: 236, r: 122 };
const XS8T_C3 = { x: 960, y: 716, w: 1120, h: 316 };   // 400-1520 x 558-874
const XS8T_TT3 = { x: 712, y: 150 }, XS8T_AM3 = { x: 712, y: 338 };
const XS8T_LX = -100, XS8T_DY = 80;   // left edge of the land cache; how far the land sits lower than in d4
function xs8t_sky() {   // translucent night sky: the stream still shows through faintly
  return xs8t_cv('sky3', W, H, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, H);
    [[0, 'rgba(5,8,34,0.93)'], [0.4, 'rgba(14,21,68,0.88)'], [0.7, 'rgba(34,42,102,0.86)'], [1, 'rgba(61,58,124,0.86)']].forEach(([p, c]) => gr.addColorStop(p, c));
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) { const u = R(i, 801), px = -200 + u * 2300, py = 520 - u * 600 + (R(i, 802) - 0.5) * 220, s = 80 + R(i, 805) * 160; x.globalAlpha = 0.04 + R(i, 804) * 0.05; x.drawImage(tintDot(i % 3 ? '#8f9cff' : '#d9b8ff'), px - s, py - s * 0.6, s * 2, s * 1.2); }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 380; i++) { const px = R(i, 811) * W, py = Math.pow(R(i, 812), 1.3) * 760, s = R(i, 813); x.globalAlpha = 0.22 + s * 0.65; x.fillStyle = s > 0.93 ? '#fff1d0' : s > 0.8 ? '#cfe0ff' : '#ffffff'; x.beginPath(); x.arc(px, py, 0.6 + s * s * 1.7, 0, 7); x.fill(); }
  });
}
function xs8t_ridge(X) { return 700 - 95 * Math.pow(Math.max(0, Math.sin(X / 330 + 0.4)), 1.7) - 55 * Math.pow(Math.max(0, Math.sin(X / 160 + 2.2)), 2.2) - 16 * Math.sin(X / 57 + 1) - 7 * Math.sin(X / 21 + 0.3); }
function xs8t_hillY(X) { return 792 - 26 * Math.sin(X / 270 + 1.1) - 16 * Math.sin(X / 120 + 2.6) - 6 * Math.sin(X / 47); }
function xs8t_pine(x, px, by, h, body, snow, mx) {
  const lit = px < mx ? 1 : -1;
  x.fillStyle = body; x.fillRect(px - h * 0.03, by - h * 0.14, h * 0.06, h * 0.16);
  for (let k = 0; k < 4; k++) {
    const top = by - h + k * h * 0.19, th = h * 0.36, w = h * (0.2 + k * 0.1);
    x.fillStyle = body; x.beginPath(); x.moveTo(px, top);
    x.quadraticCurveTo(px - w * 0.18, top + th * 0.55, px - w / 2, top + th); x.quadraticCurveTo(px - w * 0.2, top + th * 0.84, px, top + th * 0.92);
    x.quadraticCurveTo(px + w * 0.2, top + th * 0.84, px + w / 2, top + th); x.quadraticCurveTo(px + w * 0.18, top + th * 0.55, px, top); x.fill();
    x.strokeStyle = snow; x.lineWidth = Math.max(1, h * 0.03); x.beginPath(); x.moveTo(px, top + 1); x.quadraticCurveTo(px + lit * w * 0.16, top + th * 0.5, px + lit * w * 0.45, top + th * 0.92); x.stroke();
  }
}
const XS8T_HOUSES = [0, 1, 2, 3, 4].map((i) => { const X = 1580 + i * 62 + R(i, 881) * 18; return { x: X, y: xs8t_hillY(X) + 12 + (i % 2) * 8 + XS8T_DY, s: 0.8 + R(i, 882) * 0.4 }; });
function xs8t_house(x, h) {
  const { x: px, y: by, s } = h, w = 46 * s, hh = 30 * s, rh = 22 * s;
  x.fillStyle = '#262a5c'; x.fillRect(px - w / 2, by - hh, w, hh);
  x.fillStyle = '#1d2050'; x.fillRect(px + w * 0.18, by - hh - rh - 6 * s, 7 * s, 16 * s);
  x.fillStyle = '#e2e6ff'; x.beginPath(); x.moveTo(px - w / 2 - 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w / 2 + 6 * s, by - hh + 3); x.closePath(); x.fill();
  x.fillStyle = '#9aa2dc'; x.beginPath(); x.moveTo(px + w / 2 + 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w * 0.12, by - hh + 3); x.closePath(); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(tintDot('#ffb350'), px - 44 * s, by - hh * 0.6 - 30 * s, 88 * s, 60 * s); x.restore();
  x.fillStyle = '#ffd27a'; x.fillRect(px - w * 0.32, by - hh * 0.72, 9 * s, 10 * s); x.fillRect(px + w * 0.08, by - hh * 0.72, 9 * s, 10 * s);
}
function xs8t_treeImg(v) {   // illustrated tree in night colours: 0 near (dark, rim light top right), 1 mid (hazy blue)
  const im = XS8T_IMG.tree; if (!im) return null;
  return xs8t_cv('tree' + v, im.width, im.height, (x, c) => {
    x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop';
    const gr = x.createLinearGradient(0, 0, 0, c.height);
    if (v === 0) { gr.addColorStop(0, 'rgba(36,54,112,0.6)'); gr.addColorStop(1, 'rgba(10,14,40,0.88)'); } else { gr.addColorStop(0, 'rgba(96,104,176,0.7)'); gr.addColorStop(1, 'rgba(74,78,146,0.84)'); }
    x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height);
    const rim = mk(c.width, c.height), r = rim.getContext('2d');
    r.drawImage(im, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = '#e6ebff'; r.fillRect(0, 0, c.width, c.height);
    r.globalCompositeOperation = 'destination-out'; r.drawImage(im, -7, 6);
    x.globalAlpha = v === 0 ? 0.55 : 0.3; x.drawImage(rim, 0, 0);
  });
}
function xs8t_land() {   // far mountains (snow caps lit towards the moon), hills with a village and pines, the near snow field with drifts and the moon path, two mid trees: one image
  const Y0 = 520;
  return xs8t_cv('land' + (XS8T_IMG.tree ? 1 : 0), W, H - Y0, (x) => {
    x.translate(0, -Y0);
    const MX = XS8T_M3.x, LX = XS8T_LX, LW = W - LX * 2, DY = XS8T_DY;
    x.save(); x.translate(0, DY);
    const shape = () => { x.beginPath(); x.moveTo(LX, 940); for (let X = LX; X <= LX + LW; X += 4) x.lineTo(X, xs8t_ridge(X)); x.lineTo(LX + LW, 940); x.closePath(); };
    let gr = x.createLinearGradient(0, 560, 0, 820); gr.addColorStop(0, '#5a60a4'); gr.addColorStop(1, '#363a78');
    shape(); x.fillStyle = gr; x.fill();
    const cap = mk(LW, 460), cx = cap.getContext('2d'); cx.translate(-LX, -480); cx.fillStyle = '#d6dbff';
    for (let X = LX; X <= LX + LW; X += 3) {
      const y = xs8t_ridge(X), sl = xs8t_ridge(X + 3) - y, face = (X < MX ? 1 : -1) * sl, lit = clamp(0.3 + face * 0.45), dep = (16 + 54 * clamp((700 - y) / 150)) * (0.55 + 0.45 * R(Math.floor(X / 9), 861));
      cx.globalAlpha = 0.12 + 0.6 * lit; cx.fillRect(X, y - 1, 3.4, dep);
    }
    x.save(); shape(); x.clip(); x.filter = 'blur(2.5px)'; x.drawImage(cap, LX, 480); x.filter = 'none';
    gr = x.createLinearGradient(0, 640, 0, 900); gr.addColorStop(0, 'rgba(126,122,204,0)'); gr.addColorStop(1, 'rgba(126,122,204,0.6)'); x.fillStyle = gr; x.fillRect(LX, 480, LW, 460);
    x.restore();
    x.beginPath(); x.moveTo(LX, 1060); for (let X = LX; X <= LX + LW; X += 6) x.lineTo(X, xs8t_hillY(X)); x.lineTo(LX + LW, 1060); x.closePath();
    gr = x.createLinearGradient(0, 740, 0, 900); gr.addColorStop(0, '#4b5198'); gr.addColorStop(1, '#2c2f68'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(205,212,255,0.6)'; x.lineWidth = 2; x.beginPath(); for (let X = LX; X <= LX + LW; X += 6) x.lineTo(X, xs8t_hillY(X) + 1); x.stroke();
    x.restore();
    for (let i = 0; i < 60; i++) { const X = LX + 40 + R(i, 871) * (LW - 80); if (X > 1550 && X < 1900) continue; xs8t_pine(x, X, xs8t_hillY(X) + DY + 8 + R(i, 873) * 16, 34 + R(i, 872) * 72, '#1f2354', 'rgba(205,214,255,0.75)', MX); }
    for (const h of XS8T_HOUSES) xs8t_house(x, h);
    x.save(); x.translate(0, DY);
    gr = x.createLinearGradient(0, 800, 0, 1100); gr.addColorStop(0, '#6f78bd'); gr.addColorStop(0.4, '#8d97d4'); gr.addColorStop(1, '#bfc8f0');
    x.beginPath(); x.moveTo(LX, 840); for (let X = LX; X <= LX + LW; X += 8) x.lineTo(X, 832 - 13 * Math.sin(X / 260 + 1) - 6 * Math.sin(X / 110)); x.lineTo(LX + LW, 1260); x.lineTo(LX, 1260); x.closePath(); x.fillStyle = gr; x.fill();
    const top = ['#a8b1e3', '#b5beeb', '#c3cbf1', '#d1d8f7'], mid = ['#9099d6', '#9ea8e0', '#aeb7e8', '#bcc5ef'], bot = ['#7a84c5', '#8690ce', '#959fd8', '#a5afe2'];
    for (let k = 0; k < 4; k++) {
      const y0 = 852 + k * 44, amp = 11 + k * 7, ph = R(k, 891) * 6, yy = (X) => y0 - amp * Math.sin(X / (260 + k * 70) + ph) - amp * 0.5 * Math.sin(X / (110 + k * 30) + ph * 2);
      x.beginPath(); x.moveTo(LX, 1260); for (let X = LX; X <= LX + LW; X += 8) x.lineTo(X, yy(X)); x.lineTo(LX + LW, 1260); x.closePath();
      const g2 = x.createLinearGradient(0, y0 - amp * 1.5, 0, y0 + 90); g2.addColorStop(0, top[k]); g2.addColorStop(0.25, mid[k]); g2.addColorStop(1, bot[k]);
      x.fillStyle = g2; x.fill();
      x.strokeStyle = 'rgba(246,248,255,0.75)'; x.lineWidth = 2 + k * 0.6; x.beginPath(); for (let X = LX; X <= LX + LW; X += 8) x.lineTo(X, yy(X) + 1); x.stroke();
    }
    x.save(); x.globalCompositeOperation = 'lighter'; x.translate(MX, 920); x.scale(0.36, 1);
    gr = x.createRadialGradient(0, 0, 0, 0, 0, 440); gr.addColorStop(0, 'rgba(255,238,212,0.42)'); gr.addColorStop(0.4, 'rgba(226,214,255,0.15)'); gr.addColorStop(1, 'rgba(200,200,255,0)');
    x.fillStyle = gr; x.fillRect(-440, -440, 880, 880); x.restore();
    x.restore();
    const t1 = xs8t_treeImg(1); if (t1) for (const [tx, ty, th] of [[300, 1060, 330], [1640, 1056, 300]]) x.drawImage(t1, tx - th / 3, ty - th, th * 2 / 3, th);
  });
}
// the sweep: lower left (near, big), climbing to the right, in front of the moon at 1.5, out at the top right
const XS8T_P3 = (() => {
  const M = XS8T_M3, um = lin(XS8T_3.moon, XS8T_3.sweep0, XS8T_3.sweep1), P0 = [-640, 900], P1 = [420, 770], P3 = [2400, 40], tgt = [M.x - 130, M.y + 34];
  const a = (1 - um) ** 3, b = 3 * (1 - um) ** 2 * um, c = 3 * (1 - um) * um * um, d = um ** 3;
  return [P0, P1, [0, 1].map((i) => (tgt[i] - a * P0[i] - b * P1[i] - d * P3[i]) / c), P3];   // solve the third control point so the team is in front of the moon at exactly 1.5 s
})();
function xs8t_d3raw(t) {
  const T = XS8T_3; if (t < T.sweep0 || t > T.sweep1) return null;
  const u = lin(t, T.sweep0, T.sweep1), [P0, P1, P2, P3] = XS8T_P3, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
  const um = lin(T.moon, T.sweep0, T.sweep1);
  return { x: a * P0[0] + b * P1[0] + c * P2[0] + d * P3[0], y: a * P0[1] + b * P1[1] + c * P2[1] + d * P3[1], s: u < um ? mixv(1.4, 0.44, eio(u / um)) : mixv(0.44, 0.34, (u - um) / (1 - um)), face: 1 };
}
function xs8t_d3back(t) {   // the return: from the right up to the left over the amount spot, leaving its stardust there
  const T = XS8T_3; if (t < T.back || t > T.back + 1.3) return null; const q = t - T.back;
  return { x: 2080 - 1580 * q, y: 520 - 330 * Math.pow(q, 1.25), s: 0.3, face: -1 };
}
const XS8T_GIFTS3 = (() => {   // drop time, landing x, landing y (bottom), height, colour; the biggest lands right under the card
  const out = [{ i: 0, td: 0.95, tl: XS8T_3.card - 0.1, lx: 960, ly: 1012, h: 190, v: 0, hero: true }];
  for (let i = 1; i < 15; i++) { const z = Math.pow(R(i, 1401), 1.2), td = 0.55 + i * 0.075, side = i % 2 ? -1 : 1, lx = 960 + side * (470 + R(i, 1402) * 420); out.push({ i, td, tl: Math.min(3.0, td + 0.95 + R(i, 1403) * 0.5), lx, ly: 938 + z * 118, h: 36 + z * 62, v: i % 3, spin: (R(i, 1404) - 0.5) * 2 }); }
  return out.sort((a, b) => a.ly - b.ly);
})();
function xs8t_d3giftAt(G, t) {
  const q = lin(t, G.td, G.tl), S = xs8t_aim(xs8t_d3raw, G.td), [dx, dy] = S ? xs8t_off(S, -76, -50) : [960, 300];
  const x = mixv(dx, G.lx, eio(q)) + Math.sin(q * 7 + G.i) * 24 * (1 - q), y = mixv(dy, G.ly, Math.pow(q, 1.35));
  const h = G.hero ? mixv(26, G.h, q * q) : mixv(G.h * 0.45, G.h, q), rot = G.hero ? Math.sin(q * 5) * 0.4 * (1 - q) : G.spin * (1 - q) * Math.sin(q * 6 + G.i);
  return [x, y, h, rot];
}
function xs8t_d3gifts(ctx, t) {
  const T = XS8T_3;
  for (const G of XS8T_GIFTS3) {
    if (t < G.td) continue; const img = xs8t_gift(G.v); if (!img) continue;
    if (G.hero && t > T.card + 0.22) continue;
    const landed = t >= G.tl, [x, y, h, rot] = xs8t_d3giftAt(G, t), tb = t - G.tl, w = h * img.width / img.height;
    alertPiece(ctx, 'gift', x, y - h / 2, w, h, () => {
      if (!landed) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let k = 1; k <= 4; k++) { const [px, py, ph] = xs8t_d3giftAt(G, t - k * 0.05), s = ph * 0.5 * (1 - k / 5); ctx.globalAlpha = 0.45 * (1 - k / 5); ctx.drawImage(tintDot('#ffe1a0'), px - s, py - ph / 2 - s, s * 2, s * 2); } ctx.restore(); }
      const hop = landed ? Math.abs(Math.sin(tb * 10)) * Math.exp(-tb * 6) * h * 0.18 : 0, sq = landed ? 1 - 0.14 * Math.exp(-tb * 14) : 1;
      let a = 1, sc = 1; if (G.hero && t > T.card) { const k = lin(t, T.card, T.card + 0.22); a = 1 - k; sc = 1 + k * 0.25; }
      const near = landed ? 1 : lin(lin(t, G.td, G.tl), 0.8, 1);
      if (near > 0) { ctx.save(); ctx.globalAlpha *= 0.35 * near * a; ctx.fillStyle = '#20245e'; ctx.beginPath(); ctx.ellipse(x, y, w * 0.55, h * 0.09, 0, 0, 7); ctx.fill(); ctx.restore(); }
      xs8t_glow(ctx, '#ffd890', x, y - h * 0.5, h * 1.8, h * 1.8, (0.28 + 0.1 * Math.sin(t * 3 + G.i)) * a + (G.hero && t > T.card - 0.08 ? 0.6 * Math.sin(Math.PI * lin(t, T.card - 0.08, T.card + 0.22)) : 0));
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y - hop); ctx.rotate(rot); ctx.scale(sc / sq, sc * sq); ctx.drawImage(img, -w / 2, -h, w, h); ctx.restore();
      if (landed) xs8t_puff(ctx, x, y, tb, G.hero ? 30 : 8, h * (G.hero ? 2 : 0.9));
    });
  }
  const hero = XS8T_GIFTS3.find((G) => G.hero); if (t >= hero.tl) ringBurst(ctx, hero.lx, hero.ly, t - hero.tl, { r0: 60, r1: 560, sq: 0.18, w: 24, dur: 0.6, col: '#f6f2ff' });
}
function xs8t_d3card(ctx, t, k, rev, ok) {
  const C = XS8T_C3, bg = xs8t_cardBg('3', C.w, C.h, 1), s = k < 1 ? 0.15 + 0.85 * eback(k, 1.5) : 1, y = mixv(960, C.y, eo(k));
  ctx.save(); ctx.translate(C.x, y); ctx.rotate((1 - eo(k)) * -0.14); ctx.scale(s, s); ctx.translate(-C.x, -C.y);
  alertPiece(ctx, 'plate', C.x, C.y, C.w, C.h, () => ctx.drawImage(bg, C.x - bg.width / 2, C.y - bg.height / 2));
  alertPiece(ctx, 'message', C.x, C.y + 30, C.w - 130, C.h - 120, () => {
    xs8t_msg(ctx, C.x, C.y + 30, C.w - 130, C.h - 120, rev, ok, { max: 54, min: 24 });
    xs8t_caret(ctx, t, rev, C.x + C.w / 2 - 84, C.y + C.h / 2 - 52, 32);
  });
  xs8t_ribbon(ctx, C.x, C.y - C.h / 2 + 4, 0.94, 940, ok);
  alertPiece(ctx, 'accent', C.x, C.y, C.w, C.h, () => {
    for (let i = 0; i < 4; i++) { const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI); star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 8 + sp * 16, '#fff6d0', sp * ctx.globalAlpha); }
  });
  ctx.restore();
}
function xs8t_d3gather(ctx, t) {   // before the amount: stardust spirals into the amount spot
  const q = lin(t, 3.62, XS8T_3.boom); if (q <= 0 || q >= 1) return; const A = XS8T_AM3;
  alertPiece(ctx, 'confetti', A.x, A.y, 980, 440, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 64; i++) { const st = R(i, 1001) * 0.35, k = clamp((q - st) / (1 - st)); if (k <= 0) continue; const e = eio(k), an = R(i, 1002) * 6.283 + e * 3.4, r = (1 - e) * (300 + R(i, 1003) * 380), s = 5 + R(i, 1004) * 10;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 + 0.1; ctx.drawImage(tintDot(i % 3 ? '#ffd877' : '#ffffff'), A.x + Math.cos(an) * r * 1.4 - s, A.y + Math.sin(an) * r * 0.55 - s, s * 2, s * 2); }
    ctx.globalAlpha = q * 0.55; ctx.drawImage(tintDot('#ffcf66'), A.x - 300 * q, A.y - 110 * q, 600 * q, 220 * q);
    ctx.restore();
  });
}
function xs8t_d3boom(ctx, t) {   // climax: stardust burst, snow crystals, the celebration picture (about half of d4)
  const q = t - XS8T_3.boom; if (q < 0 || q > 3) return; const { x: cx, y: cy } = XS8T_AM3;
  if (XS8T_IMG.cele && q < 1.1) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    const k = eo(lin(q, 0, 1.05)), s = 0.7 + 1.6 * k, im = XS8T_IMG.cele; ctx.save(); ctx.globalAlpha *= 0.8 * (1 - lin(q, 0.2, 1.05)); ctx.translate(cx, cy + 20); ctx.rotate(k * 0.2); ctx.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); ctx.restore();
  });
  ringBurst(ctx, cx, cy, q, { r0: 70, r1: 1200, sq: 0.55, w: 40, dur: 0.55, col: '#fff1c8' }); ringBurst(ctx, cx, cy, q - 0.1, { r0: 50, r1: 900, sq: 0.58, w: 18, dur: 0.65, col: '#cfe2ff' });
  alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 90; i++) {
      const life = 1.3 + R(i, 963) * 1.5; if (q > life) continue;
      const a = R(i, 961) * 6.283, v = 450 + R(i, 962) * 1200, k = (1 - Math.exp(-q * 3.2)) / 3.2, x = cx + Math.cos(a) * v * k * 1.3 + Math.sin(q * 2 + i) * 14 * q, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 70;
      const al = Math.pow(1 - q / life, 1.3), s = (6 + R(i, 964) * 14) * (1 - q / life * 0.5);
      ctx.globalAlpha = al; ctx.drawImage(tintDot(['#ffe6a0', '#ffffff', '#cfe3ff', '#ffc070'][i % 4]), x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  });
  if (q < 2.8) alertPiece(ctx, 'flakes', CX, CY, W, H, () => {
    const cr = xs8t_crystal();
    for (let i = 0; i < 14; i++) {
      const life = 1.6 + R(i, 1041) * 1.2; if (q > life) continue;
      const a = R(i, 1042) * 6.283, v = 600 + R(i, 1043) * 1000, k = (1 - Math.exp(-q * 2.6)) / 2.6, x = cx + Math.cos(a) * v * k * 1.25, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 50, s = (24 + R(i, 1044) * 40) * (1 - q / life * 0.3);
      ctx.save(); ctx.globalAlpha *= Math.pow(1 - q / life, 1.2) * 0.95; ctx.translate(x, y); ctx.rotate(q * (2 + R(i, 1045) * 3) * (i % 2 ? 1 : -1)); ctx.drawImage(cr, -s / 2, -s / 2, s, s); ctx.restore();
    }
  });
}
function xs8t_d3orbit(ctx, t, behind) {   // hold: tiny sleigh circling the moon (upper half of the orbit behind it)
  const T = XS8T_3, M = XS8T_M3; if (t < T.orbit) return;
  const th0 = (t - T.orbit) * 1.2 + 2.6, sn = Math.sin(th0); if ((sn < 0) !== behind) return;
  const at = (tt) => { const th = (tt - T.orbit) * 1.2 + 2.6, s2 = Math.sin(th); return { x: M.x + Math.cos(th) * 220, y: M.y + 20 + s2 * 52, s: 0.11 + 0.025 * s2, face: s2 > 0 ? -1 : 1, rot: -0.12 * Math.cos(th) * (s2 > 0 ? -1 : 1), ph: tt * 2.4 }; };
  const a = lin(t, T.orbit, T.orbit + 0.6) * (behind ? 0.7 : 1), S = at(t), turn = clamp(Math.abs(sn) * 5);
  xs8t_dust(ctx, t, at, T.orbit, 99, { n: 26, dt: 0.03, life: 0.8 });
  ctx.save(); ctx.translate(S.x, S.y); ctx.scale(Math.max(0.12, turn), 1); ctx.translate(-S.x, -S.y); xs8t_teamAt(ctx, S, a); ctx.restore();
}
function xs8t_d3snow(ctx, t, A) {
  ctx.save(); ctx.fillStyle = '#f2f5ff'; ctx.globalAlpha = 0.7 * A; ctx.beginPath();
  for (let i = 0; i < 110; i++) { const v = 28 + R(i, 1021) * 34, x = ((R(i, 1022) * 2040 + Math.sin(t * 0.9 + i) * 18 + t * 14) % 2040) - 60, y = ((R(i, 1023) * 1140 + t * v) % 1140) - 30, r = 1 + R(i, 1024) * 1.6; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  ctx.fill(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 44; i++) { const v = 70 + R(i, 1031) * 60, x = ((R(i, 1032) * 2080 + Math.sin(t * 1.2 + i) * 30 + t * 24) % 2080) - 80, y = ((R(i, 1033) * 1180 + t * v) % 1180) - 50, s = 4 + R(i, 1034) * 5; ctx.globalAlpha = (0.5 + R(i, 1035) * 0.4) * A; ctx.drawImage(tintDot('#f4f7ff'), x - s, y - s, s * 2, s * 2); }
  for (let i = 0; i < 8; i++) { const v = 150 + R(i, 1011) * 90, x = ((R(i, 1012) * 2200 + Math.sin(t * 0.6 + i) * 60 + t * 40) % 2200) - 140, y = ((R(i, 1013) * 1400 + t * v) % 1400) - 160, s = 18 + R(i, 1014) * 22; ctx.globalAlpha = (0.14 + R(i, 1015) * 0.14) * A; ctx.drawImage(tintDot('#eef3ff'), x - s, y - s, s * 2, s * 2); }
  ctx.restore();
}
function xs8t_d3scene(ctx, t) {
  const T = XS8T_3, M = XS8T_M3, B = T.boom, n = msgLen() || 6, A = eo(lin(t, 0, 0.4));
  const pk = decay(t, [[B, 1], [T.title, 0.6]], 8), cardHit = t >= T.card ? Math.exp(-(t - T.card) * 9) : 0;
  ctx.save(); ctx.globalAlpha = A;
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => ctx.drawImage(xs8t_sky(), 0, 0));
  ctx.save(); shakeAt(ctx, t, cardHit * 10 + pk * 20);
  alertPiece(ctx, 'star', CX, 300, W, 600, () => xs8t_twinkleIn(ctx, t, 22, 0, 0, W, 600, A, 31));
  xs8t_d3orbit(ctx, t, true);
  const pulse = decay(t, [[T.moon, 0.8], [B, 1]], 3) + 0.08 * Math.sin(t * 1.7);
  alertPiece(ctx, 'item', M.x, M.y, M.r * 2, M.r * 2, () => {
    xs8t_moonAt(ctx, M, lin(t, 0.05, 0.5), pulse);
    if (t >= T.moon - 0.05 && t < T.moon + 0.8) { const q = lin(t, T.moon - 0.05, T.moon + 0.8); star4(ctx, M.x - 30, M.y - 10, 50 + 140 * eo(q), '#fffaf0', Math.sin(q * Math.PI) * 0.9); }
  });
  xs8t_d3orbit(ctx, t, false);
  alertPiece(ctx, 'backdrop', CX, 800, W, 560, () => ctx.drawImage(xs8t_land(), 0, 520));
  alertPiece(ctx, 'lights', CX, 810, W, 320, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [i, h] of XS8T_HOUSES.entries()) { ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * (2 + i) + i * 2)) * A; ctx.drawImage(tintDot('#ffb860'), h.x - 34 * h.s, h.y - 46 * h.s, 68 * h.s, 52 * h.s); } ctx.restore();
  });
  alertPiece(ctx, 'accent', CX, 930, W, 300, () => {
    for (let i = 0; i < 30; i++) { const ph = (t * (0.45 + R(i, 981) * 0.6) + R(i, 982)) % 1, s = Math.sin(ph * Math.PI) - 0.3; if (s <= 0) continue; star4(ctx, M.x + (R(i, 983) - 0.5) * (i % 3 ? 640 : 2100), 930 + R(i, 984) * 140, 3 + s * 13, '#ffffff', s * 1.3 * A); }
  });
  xs8t_d3gifts(ctx, t);
  const t0 = xs8t_treeImg(0); if (t0) for (const [x, y, h] of [[30, 1150, 700], [1900, 1160, 740]]) alertPiece(ctx, 'tree', x, y - h / 2, h * 2 / 3, h, () => ctx.drawImage(t0, x - h / 3, y - h, h * 2 / 3, h));
  // first pass: the wide sweep, close to the camera (in front of the near trees)
  const S = xs8t_aim(xs8t_d3raw, t);
  xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d3raw, te), T.sweep0, T.sweep1, { n: 90, dt: 0.014, life: 1.2 });
  if (S) xs8t_teamAt(ctx, S, 1);
  ctx.restore();
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xs8t_d3snow(ctx, t, A));
  // screen layer: climax burst (behind the card), card, the returning team and gathering stardust, amount, title
  xs8t_d3boom(ctx, t);
  const ck = lin(t, T.card, T.card + 0.46);
  if (ck > 0) { ctx.save(); const s = 1 + pk * 0.012; ctx.translate(XS8T_C3.x, XS8T_C3.y); ctx.scale(s, s); ctx.translate(-XS8T_C3.x, -XS8T_C3.y); xs8t_d3card(ctx, t, ck, n * lin(t, T.type0, T.type1), ck >= 1 && t >= T.type1); ctx.restore(); }
  const Sb = xs8t_aim(xs8t_d3back, t);
  xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d3back, te), T.back, T.back + 1.3, { n: 70, dt: 0.014, life: 1.0 });
  if (Sb) xs8t_teamAt(ctx, Sb, clamp((t - T.back) * 5));
  xs8t_d3gather(ctx, t);
  if (t >= T.title - 0.05) alertPiece(ctx, 'effect', XS8T_TT3.x, XS8T_TT3.y, 1100, 300, () => xs8t_glow(ctx, '#ff8aa0', XS8T_TT3.x, XS8T_TT3.y, 1100, 300, (0.28 + 0.08 * Math.sin(t * 3)) / 0.9));
  xs8t_amount(ctx, t, XS8T_AM3.x, XS8T_AM3.y, B, { s: 0.84, maxW: 960, gw: 980, gh: 280, ring: 850, shards: 30, depth: 9, big: 2.5, beat: pk * 0.04 });
  heroTitle(ctx, t, XS8T_TT3.x, XS8T_TT3.y, lin(t, T.title, T.title + 0.2), { maxW: 1020, s: 0.86, rot: -0.035, depth: 14, pk: pk + 0.1 + 0.1 * Math.sin(t * 3.1), ext: ['#5a1020', '#7c1a30'] });
  if (t >= T.title) ringBurst(ctx, XS8T_TT3.x, XS8T_TT3.y, t - T.title - 0.08, { r0: 90, r1: 950, sq: 0.4, w: 30, dur: 0.5, col: '#ffd6de' });
  ctx.restore();
  if (t >= B && t < B + 0.45) alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    flash(ctx, (1 - lin(t, B, B + 0.13)) * 0.75, '#fffaf0'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; flash(ctx, (1 - lin(t, B, B + 0.45)) * 0.2, '#ffd9a0'); ctx.restore();
  });
  if (t >= T.card && t < T.card + 0.12) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - lin(t, T.card, T.card + 0.12)) * 0.15, '#fff3c8'));
}
function v2Xs8tD3(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xs8t_d3scene }); }

VARS.d1[8] = { name: '降落\u5098禮物', fn: v2Xs8tD1, dur: XS8T_1.dur };
VARS.d2[8] = { name: '\u6708夜雪\u6a47', fn: v2Xs8tD2, dur: XS8T_2.dur };
VARS.d3[8] = { name: '禮物雨', fn: v2Xs8tD3, dur: XS8T_3.dur };
