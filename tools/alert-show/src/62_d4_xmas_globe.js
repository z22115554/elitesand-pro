// ======================= 斗內 d4・主題 10「雪花水晶球」（2026-12-10 重製） =======================
// 劇本（對音效 d4_10.ogg）：雪夜的原野，一顆大水晶球從天上落下（0.98 重重落地、1.31／1.64 彈兩下，有擠壓和影子）
//   → 1.62～3.6 被搖晃，球裡下起大風雪；底座的金色名牌慢慢刻出斗內者的名字
//   → 3.9 音樂盒換成大合唱：球退到左邊，右邊飛進一張節日卡片（留言）
//   → 5.22 蓄力：球裡的雪轉成一圈一圈、四周的光被吸進去、鏡頭推近 → 6.40 玻璃發光、結晶裂紋、雪花衝出球外飄滿畫面
//   → 標題砸下、角色（頭上有紅色尖頂的節日頭飾）從右下升起、7.3 金額定格；之後雪一直飄、球裡的雪慢慢落、玻璃高光流動。
// 畫法：背景、球裡的小世界、玻璃、底座、卡片、雪花、光芒、裂紋都先畫進快取畫布，每格只是貼圖＋少量粒子。
const XG10_T = { fall: 0.17, hits: [0.98, 1.31, 1.64], sh0: 1.62, sh1: 3.6, name0: 2.05, name1: 2.95, band: 3.9, card0: 4.02, type0: 4.45, type1: 5.4, charge: 5.22, boom: 6.4, title: 6.52, girl: 6.46, amt0: 6.86, amt1: 7.3, dur: 13 };
const XG10_A = { x: 960, gy: 1004, r: 378 }, XG10_B = { x: 545, gy: 992, r: 345 };   // 球的位置：gy 是底座落地的那條線，r 是玻璃半徑
const XG10_CR = 400, XG10_BASE = 1.42;   // 快取畫布裡的玻璃半徑；底座底部在球心下方 1.42r
const XG10_CARD = { x: 1168, y: 650, w: 690, h: 430 }, XG10_AMT = { x: 1150, y: 338, px: 128, w: 660 }, XG10_TITLE = { x: 1130, y: 148, maxW: 900 }, XG10_GIRL = { x: 1712, h: 930 };
const XG10_IMG = {};
let xg10_defGirl = null, xg10_inner = null, xg10_cardC = null;
const xg10_lva = window.loadVarAssets;
window.loadVarAssets = async function () {
  if (xg10_lva) await xg10_lva();
  xg10_defGirl = P.girl ? null : GIRL;   // 節日頭飾只加在內建角色頭上（自訂角色的頭型不一定對得上）
  const setG = window.setGirl;
  if (setG && !setG.xg10) { window.setGirl = function (gi) { setG(gi); xg10_defGirl = gi && /\/assets\/girl\.webp(\?|$)/.test(gi.src || '') ? GIRL : null; }; window.setGirl.xg10 = true; }
  const list = [['tree', '../assets/xmas10_tree.png'], ['gift', '../assets/xmas10_gift.png'], ['ginger', '../assets/xmas10_ginger.png'], ['star', '../assets/xmas10_star.png'], ['cflake', '../assets/xmas10_cflake.png']];
  for (const [k, f] of list) XG10_IMG[k] = await load(f);
  xg10_inner = null; xg10_cardC = null;
};

// ---------- 時間軸上的數值 ----------
function xg10_storm(t) {   // 球裡的雪被搖動的強度：0.06 靜靜飄、1 大風雪、超過 1 是蓄力時往中心轉
  const T = XG10_T; let p = 0.06;
  if (t >= T.hits[0]) p += 0.5 * Math.exp(-(t - T.hits[0]) * 3);
  p += lin(t, T.sh0, T.sh0 + 0.3) * (1 - eio(lin(t, T.sh1 - 0.5, T.band + 0.2)));
  if (t < T.boom) p += 0.12 * lin(t, T.band, T.band + 0.4) + 1.3 * ei(lin(t, T.charge, T.boom));
  else p += 0.6 * Math.exp(-(t - T.boom) * 2.2);
  return p;
}
let xg10_Et = null;
function xg10_E(t) {   // 搖動強度加起來的量（雪轉了多少圈）：先算好一張表，每格查表＝純函式
  if (!xg10_Et) { const n = Math.ceil(XG10_T.dur * 120) + 2; xg10_Et = new Float32Array(n); for (let i = 1; i < n; i++) xg10_Et[i] = xg10_Et[i - 1] + xg10_storm(i / 120) / 120; }
  const f = clamp(t, 0, XG10_T.dur) * 120, i = Math.floor(f), j = Math.min(i + 1, xg10_Et.length - 1); return xg10_Et[i] + (xg10_Et[j] - xg10_Et[i]) * (f - i);
}
function xg10_pose(t) {   // 球的位置、大小、落下／彈跳、擠壓、搖晃
  const T = XG10_T, A = XG10_A, B = XG10_B, mv = eio(lin(t, T.band, T.band + 0.75));
  const x = mixv(A.x, B.x, mv), gy = mixv(A.gy, B.gy, mv), r = mixv(A.r, B.r, mv);
  let dy = 0, sx = 1, sy = 1;
  if (t < T.hits[0]) { const k = lin(t, T.fall, T.hits[0]); dy = -1180 * (1 - k * k); sy = 1 + 0.07 * k * k; sx = 1 - 0.035 * k * k; }
  else if (t < T.hits[1]) { const u = lin(t, T.hits[0], T.hits[1]); dy = -120 * 4 * u * (1 - u); }
  else if (t < T.hits[2]) { const u = lin(t, T.hits[1], T.hits[2]); dy = -44 * 4 * u * (1 - u); }
  let sq = 0; [[T.hits[0], 0.15], [T.hits[1], 0.08], [T.hits[2], 0.045]].forEach(([h, a]) => { if (t >= h) sq += a * Math.exp(-(t - h) * 12) * Math.cos((t - h) * 30); });
  sx *= 1 + sq * 0.7; sy *= 1 - sq;
  const env = lin(t, T.sh0, T.sh0 + 0.18) * (1 - eio(lin(t, T.sh1 - 0.45, T.sh1 + 0.1)));
  let rot = env * 0.075 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.4), jx = env * 10 * Math.sin((t - T.sh0) * Math.PI * 2 * 4.8 + 1);
  if (t >= T.boom) rot += 0.025 * Math.exp(-(t - T.boom) * 3) * Math.sin((t - T.boom) * 22);
  return { x: x + jx, gy, r, dy, sx, sy, rot, cy: gy + dy - XG10_BASE * r };
}

// ---------- 快取：背景（雪夜原野） ----------
let xg10_bgC = null;
function xg10_bg() {
  if (xg10_bgC) return xg10_bgC; const c = mk(W, H), x = c.getContext('2d');
  const sk = x.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, '#080d2a'); sk.addColorStop(0.42, '#18245a'); sk.addColorStop(0.7, '#36407e'); sk.addColorStop(0.78, '#5a5a92'); sk.addColorStop(1, '#2a2a5c'); x.fillStyle = sk; x.fillRect(0, 0, W, H);
  const glow = (gx, gy, r, col, a) => { const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); x.fillStyle = gr; x.fillRect(gx - r, gy - r, r * 2, r * 2); };
  glow(230, 150, 700, 'rgba(150,170,255,A)', 0.22); glow(230, 150, 160, 'rgba(255,246,220,A)', 0.55);   // 夜光
  x.fillStyle = '#fff6e0'; x.beginPath(); x.arc(230, 150, 44, 0, 7); x.fill(); x.fillStyle = 'rgba(220,210,190,0.35)'; x.beginPath(); x.arc(216, 140, 10, 0, 7); x.arc(244, 166, 7, 0, 7); x.fill();
  glow(700, 760, 900, 'rgba(110,160,255,A)', 0.16); glow(260, 880, 520, 'rgba(255,190,130,A)', 0.14); glow(1700, 900, 560, 'rgba(255,140,170,A)', 0.1);
  for (let i = 0; i < 160; i++) { const sx = R(i, 701) * W, sy = R(i, 702) * 620, s = 0.6 + R(i, 703) * 1.8; x.globalAlpha = 0.25 + R(i, 704) * 0.6; x.fillStyle = '#fff'; x.beginPath(); x.arc(sx, sy, s, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  for (let i = 0; i < 26; i++) {   // 散景光斑：邊緣稍亮，像鏡頭模糊的光
    const bx = R(i, 711) * W, by = 120 + R(i, 712) * 640, br = 26 + R(i, 713) * 90, col = ['255,214,160', '255,170,190', '180,220,255', '255,240,210'][i % 4], a = 0.05 + R(i, 714) * 0.09;
    const gr = x.createRadialGradient(bx, by, 0, bx, by, br); gr.addColorStop(0, `rgba(${col},${a * 0.7})`); gr.addColorStop(0.82, `rgba(${col},${a})`); gr.addColorStop(0.92, `rgba(${col},${a * 1.4})`); gr.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = gr; x.beginPath(); x.arc(bx, by, br, 0, 7); x.fill();
  }
  const hill = (y0, amp, f, ph, top, bot, hz = 220) => {   // 遠山：上緣亮（夜光照到的雪），往下變深
    x.beginPath(); x.moveTo(-10, H); for (let xx = -10; xx <= W + 10; xx += 20) x.lineTo(xx, y0 - amp * Math.sin(xx / f + ph) - amp * 0.4 * Math.sin(xx / (f * 0.37) + ph * 2)); x.lineTo(W + 10, H); x.closePath();
    const gr = x.createLinearGradient(0, y0 - amp * 1.4, 0, y0 + hz); gr.addColorStop(0, top); gr.addColorStop(1, bot); x.fillStyle = gr; x.fill();
  };
  hill(720, 46, 300, 0.4, '#8f97cc', '#3e4580'); hill(770, 34, 210, 2.1, '#a9b0dc', '#4d5590');
  for (let i = 0; i < 46; i++) {   // 遠處的小樹（遠景）
    const px = R(i, 721) * W, base = 790 + R(i, 722) * 30, h = 40 + R(i, 723) * 70; if (px > 700 && px < 1220 && R(i, 724) < 0.6) continue;
    const gr = x.createLinearGradient(0, base - h, 0, base); gr.addColorStop(0, '#5c6aa8'); gr.addColorStop(1, '#2e3870'); x.fillStyle = gr;
    for (let k = 0; k < 3; k++) { const w = h * (0.34 - k * 0.07), ty = base - h + k * h * 0.22; x.beginPath(); x.moveTo(px, ty); x.quadraticCurveTo(px + w * 0.4, ty + h * 0.3, px + w, ty + h * 0.48); x.quadraticCurveTo(px, ty + h * 0.42, px - w, ty + h * 0.48); x.quadraticCurveTo(px - w * 0.4, ty + h * 0.3, px, ty); x.fill(); }
    x.fillStyle = 'rgba(235,240,255,0.55)'; x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + h * 0.1, base - h * 0.8); x.lineTo(px - h * 0.1, base - h * 0.8); x.fill();
  }
  const mist = x.createLinearGradient(0, 700, 0, 850); mist.addColorStop(0, 'rgba(170,180,230,0)'); mist.addColorStop(0.6, 'rgba(170,180,230,0.32)'); mist.addColorStop(1, 'rgba(200,210,245,0.1)'); x.fillStyle = mist; x.fillRect(0, 700, W, 150);   // 遠景上的一層白色光
  for (let i = 0; i < 18; i++) { const lx = 60 + R(i, 731) * (W - 120), ly = 800 + R(i, 732) * 26; if (lx > 640 && lx < 1280) continue; glow(lx, ly, 18 + R(i, 733) * 16, 'rgba(255,200,120,A)', 0.7); }   // 遠方小屋的窗光
  // 近景雪原：上緣照到光、往前變藍，有幾道雪丘的陰影
  x.beginPath(); x.moveTo(-10, H); x.lineTo(-10, 840); for (let xx = 0; xx <= W + 10; xx += 24) x.lineTo(xx, 830 - 16 * Math.sin(xx / 380 + 0.5) - 8 * Math.sin(xx / 140)); x.lineTo(W + 10, H); x.closePath();
  const sg = x.createLinearGradient(0, 810, 0, H); sg.addColorStop(0, '#e6ecff'); sg.addColorStop(0.18, '#c3cdf2'); sg.addColorStop(0.6, '#8d97d2'); sg.addColorStop(1, '#5d64a8'); x.fillStyle = sg; x.fill();
  x.save(); x.clip(); x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 6; i++) { const cx0 = R(i, 741) * W, cy0 = 900 + R(i, 742) * 160; x.save(); x.translate(cx0, cy0); x.scale(1, 0.16); const gr = x.createRadialGradient(0, 0, 0, 0, 0, 500); gr.addColorStop(0, 'rgba(120,130,200,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(-500, -500, 1000, 1000); x.restore(); }
  x.restore();
  x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 90; i++) { x.globalAlpha = 0.25 + R(i, 751) * 0.5; x.drawImage(glowDot(), R(i, 752) * W - 4, 850 + R(i, 753) * 220 - 4, 8, 8); }   // 雪面的閃光
  return (xg10_bgC = c);
}

// ---------- 快取：球裡的小世界（節日的樹、禮物、小人偶、雪地） ----------
const XG10_BAUBLES = [[-40, -150, '#e8506a'], [52, -118, '#f2c25a'], [-78, -60, '#f2c25a'], [20, -40, '#e8506a'], [96, -18, '#8fd8ff'], [-110, 40, '#e8506a'], [-20, 60, '#8fd8ff'], [70, 76, '#f2c25a'], [-62, 122, '#f2c25a'], [128, 128, '#e8506a'], [10, -200, '#8fd8ff']];
const XG10_LIGHTS = Array.from({ length: 26 }, (_, i) => { const v = (i + 0.5) / 26, y = -235 + v * 400, w = 22 + v * 128, s = (i * 7) % 26 / 26; return [(s * 2 - 1) * w * 0.86, y + (R(i, 761) - 0.5) * 18]; });
function xg10_innerScene() {
  if (xg10_inner) return xg10_inner; const S = XG10_CR * 2, c = mk(S, S), x = c.getContext('2d'); x.translate(XG10_CR, XG10_CR);
  const sk = x.createLinearGradient(0, -400, 0, 200); sk.addColorStop(0, '#0f1f52'); sk.addColorStop(0.45, '#26468a'); sk.addColorStop(0.8, '#6f97cc'); sk.addColorStop(1, '#b9d2ee'); x.fillStyle = sk; x.fillRect(-400, -400, 800, 800);
  const glow = (gx, gy, r, col, a) => { const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); x.fillStyle = gr; x.fillRect(gx - r, gy - r, r * 2, r * 2); };
  for (let i = 0; i < 60; i++) { x.globalAlpha = 0.3 + R(i, 771) * 0.6; x.fillStyle = '#fff'; x.beginPath(); x.arc((R(i, 772) * 2 - 1) * 380, -380 + R(i, 773) * 360, 0.8 + R(i, 774) * 1.6, 0, 7); x.fill(); }
  x.globalAlpha = 1; glow(-200, -215, 130, 'rgba(255,240,210,A)', 0.5); x.fillStyle = '#fff4dc'; x.beginPath(); x.arc(-200, -215, 30, 0, 7); x.fill();
  const hill = (y0, amp, f, ph, top, bot) => { x.beginPath(); x.moveTo(-410, 420); for (let xx = -410; xx <= 410; xx += 10) x.lineTo(xx, y0 - amp * Math.sin(xx / f + ph)); x.lineTo(410, 420); x.closePath(); const gr = x.createLinearGradient(0, y0 - amp, 0, y0 + 160); gr.addColorStop(0, top); gr.addColorStop(1, bot); x.fillStyle = gr; x.fill(); };
  hill(70, 40, 120, 0.7, '#c9d4f2', '#7f8fc6');
  for (let i = 0; i < 16; i++) { const px = -360 + i * 48 + (R(i, 775) - 0.5) * 20, h = 50 + R(i, 776) * 50, base = 110 - 20 * Math.sin(px / 120 + 0.7) + 30; if (Math.abs(px) < 170) continue; const gr = x.createLinearGradient(0, base - h, 0, base); gr.addColorStop(0, '#4f7a9a'); gr.addColorStop(1, '#2d4c70'); x.fillStyle = gr; x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + h * 0.3, base); x.lineTo(px - h * 0.3, base); x.fill(); x.fillStyle = 'rgba(240,248,255,0.8)'; x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + h * 0.1, base - h * 0.7); x.lineTo(px - h * 0.1, base - h * 0.72); x.fill(); }
  hill(150, 22, 160, 2.2, '#f4f8ff', '#b8c8ea');
  glow(0, 40, 300, 'rgba(255,214,150,A)', 0.55);   // 樹的暖光
  const shadow = (sx, sy, w) => { x.save(); x.translate(sx, sy); x.scale(1, 0.22); const gr = x.createRadialGradient(0, 0, 0, 0, 0, w); gr.addColorStop(0, 'rgba(60,80,150,0.45)'); gr.addColorStop(1, 'rgba(60,80,150,0)'); x.fillStyle = gr; x.fillRect(-w, -w, w * 2, w * 2); x.restore(); };
  const img = (im, cx, by, h, rot = 0, flip = false) => { if (!im) return; const w = im.width * h / im.height; x.save(); x.translate(cx, by); x.rotate(rot); if (flip) x.scale(-1, 1); x.drawImage(im, -w / 2, -h, w, h); x.restore(); };
  shadow(0, 196, 200); img(XG10_IMG.tree, 0, 200, 450);
  if (!XG10_IMG.tree) { x.fillStyle = '#7fa880'; x.beginPath(); x.moveTo(0, -250); x.lineTo(150, 190); x.lineTo(-150, 190); x.fill(); }
  for (const [bx, by, col] of XG10_BAUBLES) {   // 樹上的小彩球：有高光、底部反光
    const br = 11, gr = x.createRadialGradient(bx - br * 0.35, by - br * 0.4, 1, bx, by, br); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, 'rgba(40,20,40,0.9)');
    x.fillStyle = gr; x.beginPath(); x.arc(bx, by, br, 0, 7); x.fill(); x.fillStyle = 'rgba(255,240,200,0.5)'; x.fillRect(bx - 3, by - br - 4, 6, 5);
  }
  img(XG10_IMG.star, 0, -232, 78);
  shadow(-150, 214, 80); img(XG10_IMG.gift, -150, 218, 104, -0.04); shadow(-78, 226, 56); img(XG10_IMG.gift, -84, 230, 66, 0.06, true);
  shadow(150, 214, 70); img(XG10_IMG.ginger, 148, 216, 118, 0.08); shadow(228, 230, 46); img(XG10_IMG.gift, 222, 234, 58, -0.08);
  // 前景的雪堆（蓋住物件的底部）
  x.beginPath(); x.moveTo(-410, 420); x.lineTo(-410, 246); for (let xx = -410; xx <= 410; xx += 10) x.lineTo(xx, 236 - 14 * Math.sin(xx / 70 + 1) - 6 * Math.sin(xx / 23)); x.lineTo(410, 420); x.closePath();
  const fg = x.createLinearGradient(0, 220, 0, 320); fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.4, '#dfe8fa'); fg.addColorStop(1, '#a8b8e2'); x.fillStyle = fg; x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2; x.stroke();
  x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 40; i++) { x.globalAlpha = 0.3 + R(i, 781) * 0.5; x.drawImage(glowDot(), (R(i, 782) * 2 - 1) * 330 - 3, 236 + R(i, 783) * 70 - 3, 6, 6); }
  return (xg10_inner = c);
}

// ---------- 快取：玻璃（邊緣亮邊、弧形高光、窗形反光、底部聚光） ----------
let xg10_glassC = null, xg10_causC = null, xg10_bandC = null;
function xg10_glass() {
  if (xg10_glassC) return xg10_glassC; const r = XG10_CR, P_ = 30, c = mk(r * 2 + P_ * 2, r * 2 + P_ * 2), x = c.getContext('2d'); x.translate(r + P_, r + P_);
  const fr = x.createRadialGradient(-r * 0.1, -r * 0.12, r * 0.2, 0, 0, r); fr.addColorStop(0, 'rgba(200,230,255,0)'); fr.addColorStop(0.7, 'rgba(200,230,255,0.04)'); fr.addColorStop(0.88, 'rgba(205,232,255,0.14)'); fr.addColorStop(0.96, 'rgba(225,242,255,0.36)'); fr.addColorStop(1, 'rgba(255,255,255,0.7)');
  x.fillStyle = fr; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
  x.strokeStyle = 'rgba(20,30,80,0.28)'; x.lineWidth = 10; x.beginPath(); x.arc(0, 0, r - 9, 0, 7); x.stroke();   // 水和玻璃讓內緣變暗的一圈
  x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2.5; x.beginPath(); x.arc(0, 0, r - 1.5, 0, 7); x.stroke();
  x.save(); x.filter = 'blur(7px)';   // 左上的大弧形高光（兩個圓相減的弧形）
  x.beginPath(); x.arc(0, 0, r * 0.93, 0, 7); x.arc(r * 0.07, r * 0.09, r * 0.9, 0, 7, true);
  const hl = x.createLinearGradient(-r * 0.8, -r * 0.8, r * 0.2, r * 0.2); hl.addColorStop(0, 'rgba(255,255,255,0.85)'); hl.addColorStop(0.45, 'rgba(255,255,255,0.35)'); hl.addColorStop(0.7, 'rgba(255,255,255,0)'); x.fillStyle = hl; x.fill('evenodd');
  x.filter = 'blur(5px)'; x.save(); x.translate(-r * 0.42, -r * 0.5); x.rotate(-0.72); x.fillStyle = 'rgba(255,255,255,0.6)'; x.beginPath(); x.ellipse(0, 0, r * 0.2, r * 0.065, 0, 0, 7); x.fill(); x.restore();   // 窗形反光
  x.save(); x.translate(-r * 0.25, -r * 0.66); x.rotate(-0.36); x.fillStyle = 'rgba(255,255,255,0.42)'; x.beginPath(); x.ellipse(0, 0, r * 0.11, r * 0.04, 0, 0, 7); x.fill(); x.restore();
  x.filter = 'blur(2px)'; x.strokeStyle = 'rgba(255,255,255,0.45)'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, r * 0.9, 0.25, 0.95); x.stroke();   // 右下的第二道反光
  x.strokeStyle = 'rgba(255,214,170,0.55)'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, r * 0.965, -0.55, 0.15); x.stroke();   // 右側暖色輪廓光
  x.strokeStyle = 'rgba(160,210,255,0.5)'; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, r * 0.965, 2.3, 3.2); x.stroke();
  x.restore();
  x.fillStyle = '#ffffff'; x.globalAlpha = 0.95; x.beginPath(); x.arc(-r * 0.53, -r * 0.47, 5, 0, 7); x.fill(); x.globalAlpha = 1;   // 尖尖的小亮點
  star4(x, -r * 0.53, -r * 0.47, 26, 'rgba(255,255,255,0.9)', 0.9);
  return (xg10_glassC = c);
}
function xg10_caustic() {   // 聚光：光透過球、聚在底部的亮紋
  if (xg10_causC) return xg10_causC; const c = mk(520, 140), x = c.getContext('2d'); x.translate(260, 70);
  x.save(); x.scale(1, 0.26); const gr = x.createRadialGradient(0, 0, 0, 0, 0, 250); gr.addColorStop(0, 'rgba(255,250,225,0.75)'); gr.addColorStop(0.5, 'rgba(190,235,255,0.32)'); gr.addColorStop(1, 'rgba(160,220,255,0)'); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 250, 0, 7); x.fill(); x.restore();
  x.filter = 'blur(1.5px)'; x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2.4;
  for (let i = 0; i < 14; i++) { const a0 = R(i, 791) * 6.28, rx = 60 + R(i, 792) * 170; x.beginPath(); for (let k = 0; k <= 16; k++) { const a = a0 + k * 0.16, px = Math.cos(a) * rx * (0.8 + 0.2 * Math.sin(k * 1.7 + i)), py = Math.sin(a) * rx * 0.24 * (0.8 + 0.25 * Math.cos(k * 1.3)); k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
  return (xg10_causC = c);
}
function xg10_band() {   // 流動的高光帶（斜的柔光條）
  if (xg10_bandC) return xg10_bandC; const c = mk(240, 900), x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 240, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.42, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.58, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 240, 900);
  x.globalCompositeOperation = 'destination-in'; const v = x.createLinearGradient(0, 0, 0, 900); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.3, '#000'); v.addColorStop(0.7, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = v; x.fillRect(0, 0, 240, 900);
  return (xg10_bandC = c);
}

// ---------- 快取：底座（金屬環、紋路、金色名牌） ----------
let xg10_baseC = null;
const XG10_PLATE = { y: 0.98, w: 1.22, h: 0.3 };   // 名牌：中心在球心下方 0.98r，寬 1.22r、高 0.3r
function xg10_base() {
  if (xg10_baseC) return xg10_baseC; const u = XG10_CR, pad = 40, top = 0.6 * u, c = mk(Math.ceil(1.9 * u + pad * 2), Math.ceil((XG10_BASE - 0.6) * u + pad * 2)), x = c.getContext('2d');
  x.translate(c.width / 2, pad - top);   // 座標原點＝球心
  const metal = (y0, y1, dark) => { const g2 = x.createLinearGradient(0, y0, 0, y1); g2.addColorStop(0, '#fff3c8'); g2.addColorStop(0.22, '#f1c868'); g2.addColorStop(0.5, dark ? '#7a4c14' : '#9a6420'); g2.addColorStop(0.72, '#e9b85a'); g2.addColorStop(1, '#6a4012'); return g2; };
  const cyl = (w, a) => { const g2 = x.createLinearGradient(-w, 0, w, 0); g2.addColorStop(0, `rgba(10,4,20,${a})`); g2.addColorStop(0.3, 'rgba(10,4,20,0)'); g2.addColorStop(0.42, 'rgba(255,240,220,0.1)'); g2.addColorStop(0.7, 'rgba(10,4,20,0)'); g2.addColorStop(1, `rgba(10,4,20,${a})`); return g2; };
  // 底座本體（轉出來的弧形輪廓）
  const body = new Path2D(); body.moveTo(-0.77 * u, 0.7 * u); body.bezierCurveTo(-0.86 * u, 0.86 * u, -0.86 * u, 1.08 * u, -0.79 * u, 1.22 * u); body.lineTo(0.79 * u, 1.22 * u); body.bezierCurveTo(0.86 * u, 1.08 * u, 0.86 * u, 0.86 * u, 0.77 * u, 0.7 * u); body.closePath();
  const wd = x.createLinearGradient(-0.86 * u, 0, 0.86 * u, 0); wd.addColorStop(0, '#2a120a'); wd.addColorStop(0.16, '#61331c'); wd.addColorStop(0.34, '#a8653a'); wd.addColorStop(0.46, '#8e522e'); wd.addColorStop(0.72, '#5a2f1a'); wd.addColorStop(1, '#22100a');
  x.fillStyle = wd; x.fill(body);
  x.save(); x.clip(body);
  for (let i = 0; i < 70; i++) {   // 紋路
    const y0 = 0.7 * u + R(i, 801) * 0.55 * u, amp = 3 + R(i, 802) * 7, f = 40 + R(i, 803) * 90, ph = R(i, 804) * 6;
    x.strokeStyle = i % 3 ? `rgba(40,14,4,${0.1 + R(i, 805) * 0.16})` : `rgba(255,200,150,${0.05 + R(i, 805) * 0.06})`; x.lineWidth = 0.6 + R(i, 806) * 2;
    x.beginPath(); for (let xx = -0.9 * u; xx <= 0.9 * u; xx += 8) { const yy = y0 + amp * Math.sin(xx / f + ph) + 4 * Math.sin(xx / 17 + i); xx > -0.9 * u ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.stroke();
  }
  for (let i = 0; i < 3; i++) { const kx = (R(i, 807) * 2 - 1) * 0.6 * u, ky = 0.8 * u + R(i, 808) * 0.35 * u; x.strokeStyle = 'rgba(40,14,4,0.35)'; x.lineWidth = 1.5; for (let k = 1; k < 4; k++) { x.beginPath(); x.ellipse(kx, ky, k * 7, k * 3, 0, 0, 7); x.stroke(); } }
  const vs = x.createLinearGradient(0, 0.68 * u, 0, 1.22 * u); vs.addColorStop(0, 'rgba(0,0,0,0.55)'); vs.addColorStop(0.18, 'rgba(0,0,0,0)'); vs.addColorStop(0.5, 'rgba(255,220,180,0.06)'); vs.addColorStop(1, 'rgba(0,0,0,0.35)'); x.fillStyle = vs; x.fillRect(-u, 0.6 * u, 2 * u, 0.7 * u);
  x.filter = 'blur(10px)'; x.fillStyle = 'rgba(255,230,200,0.22)'; x.fillRect(-0.42 * u, 0.72 * u, 0.12 * u, 0.48 * u); x.filter = 'none';   // 亮面的直條反光
  x.restore();
  // 金屬環：球卡進去的地方
  x.save(); x.beginPath(); x.moveTo(-0.79 * u, 0.64 * u); x.quadraticCurveTo(0, 0.6 * u, 0.79 * u, 0.64 * u); x.lineTo(0.8 * u, 0.74 * u); x.quadraticCurveTo(0, 0.79 * u, -0.8 * u, 0.74 * u); x.closePath();
  x.fillStyle = metal(0.6 * u, 0.79 * u); x.fill(); x.fillStyle = cyl(0.8 * u, 0.55); x.fill(); x.strokeStyle = 'rgba(70,40,10,0.8)'; x.lineWidth = 2; x.stroke(); x.restore();
  for (let i = 0; i <= 22; i++) { const v = i / 22 * 2 - 1, bx = v * 0.74 * u, by = 0.69 * u + 0.03 * u * (1 - v * v); const gr = x.createRadialGradient(bx - 2, by - 2, 0.5, bx, by, 6); gr.addColorStop(0, '#fffbe6'); gr.addColorStop(0.5, '#e2b050'); gr.addColorStop(1, '#6a4012'); x.fillStyle = gr; x.beginPath(); x.arc(bx, by, 5.5, 0, 7); x.fill(); }   // 一圈金色珠飾
  // 金色中線＋台座
  x.fillStyle = metal(1.2 * u, 1.26 * u, true); x.beginPath(); x.roundRect(-0.83 * u, 1.2 * u, 1.66 * u, 0.06 * u, 4); x.fill(); x.fillStyle = cyl(0.83 * u, 0.5); x.fill();
  const pl = x.createLinearGradient(0, 1.26 * u, 0, XG10_BASE * u); pl.addColorStop(0, '#6e3a20'); pl.addColorStop(0.4, '#4a2414'); pl.addColorStop(1, '#2a120a'); x.fillStyle = pl; x.beginPath(); x.roundRect(-0.9 * u, 1.26 * u, 1.8 * u, (XG10_BASE - 1.26) * u, [2, 2, 10, 10]); x.fill(); x.fillStyle = cyl(0.9 * u, 0.6); x.fill();
  x.fillStyle = 'rgba(255,210,160,0.35)'; x.fillRect(-0.88 * u, 1.265 * u, 1.76 * u, 2);
  // 金色名牌（字每格另外刻上去）
  const P2 = XG10_PLATE, pw = P2.w * u, ph = P2.h * u, py = P2.y * u;
  x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.fillStyle = metal(py - ph / 2, py + ph / 2); x.beginPath(); x.roundRect(-pw / 2, py - ph / 2, pw, ph, 12); x.fill(); x.restore();
  x.fillStyle = cyl(pw / 2, 0.35); x.beginPath(); x.roundRect(-pw / 2, py - ph / 2, pw, ph, 12); x.fill();
  x.strokeStyle = '#5a3610'; x.lineWidth = 2; x.stroke();
  const inner = x.createLinearGradient(0, py - ph / 2, 0, py + ph / 2); inner.addColorStop(0, '#c99a44'); inner.addColorStop(0.5, '#e8c06a'); inner.addColorStop(1, '#f7dc94'); x.fillStyle = inner; x.beginPath(); x.roundRect(-pw / 2 + 12, py - ph / 2 + 10, pw - 24, ph - 20, 7); x.fill();
  x.strokeStyle = 'rgba(90,54,16,0.7)'; x.lineWidth = 1.5; x.stroke(); x.strokeStyle = 'rgba(255,248,220,0.6)'; x.beginPath(); x.moveTo(-pw / 2 + 18, py + ph / 2 - 9); x.lineTo(pw / 2 - 18, py + ph / 2 - 9); x.stroke();
  for (const [sx2, sy2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = sx2 * (pw / 2 - 6.5), qy = py + sy2 * (ph / 2 - 6.5); x.fillStyle = '#6a4012'; x.beginPath(); x.arc(px, qy, 3.2, 0, 7); x.fill(); x.fillStyle = '#fff2c0'; x.beginPath(); x.arc(px - 0.8, qy - 0.8, 1.2, 0, 7); x.fill(); }
  // 台座上的雪
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const bx = s * (0.86 * u - i * 13), by = 1.26 * u - 3 + i * 0.6, br = 15 - i * 2; const gr = x.createRadialGradient(bx - 3, by - 5, 1, bx, by, br); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#e2eaff'); gr.addColorStop(1, 'rgba(170,185,230,0.9)'); x.fillStyle = gr; x.beginPath(); x.ellipse(bx, by, br * 1.4, br * 0.7, 0, Math.PI, 0); x.fill(); }
  c.ox = c.width / 2; c.oy = pad - top; return (xg10_baseC = c);
}

// ---------- 快取：光芒、裂紋、雪花 ----------
let xg10_raysC = null, xg10_crackC = null; const xg10_flakeC = [];
function xg10_rays() {
  if (xg10_raysC) return xg10_raysC; const S = 1600, c = mk(S, S), x = c.getContext('2d'); x.translate(S / 2, S / 2); x.filter = 'blur(6px)';
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + R(i, 811) * 0.08, w = 0.03 + R(i, 812) * 0.05, L = 560 + R(i, 813) * 220, gr = x.createRadialGradient(0, 0, 0, 0, 0, L);
    gr.addColorStop(0, 'rgba(235,248,255,0.9)'); gr.addColorStop(0.35, 'rgba(180,225,255,0.4)'); gr.addColorStop(1, 'rgba(160,210,255,0)'); x.fillStyle = gr;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); x.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); x.closePath(); x.fill(); }
  return (xg10_raysC = c);
}
function xg10_crack() {   // 結晶裂紋：從玻璃邊緣往外的直線裂紋＋一圈一圈的連線（像玻璃碎裂）＋六角形的小分支
  if (xg10_crackC) return xg10_crackC; const S = 1600, c = mk(S, S), x = c.getContext('2d'); x.translate(S / 2, S / 2); x.lineCap = 'round'; x.lineJoin = 'miter';
  const segs = [], N = 13, rays = [];
  for (let i = 0; i < N; i++) {
    let a = i / N * Math.PI * 2 + (R(i, 821) - 0.5) * 0.3, rr = 330; const L = 520 + R(i, 822) * 260, pts = [[Math.cos(a) * rr, Math.sin(a) * rr, rr]];
    while (rr < L) { rr += 70 + R(i * 9 + pts.length, 823) * 90; a += (R(i * 9 + pts.length, 824) - 0.5) * 0.16; pts.push([Math.cos(a) * rr, Math.sin(a) * rr, rr]); }
    for (let k = 1; k < pts.length; k++) segs.push([pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], 4.5 - k * 0.6]);
    rays.push(pts);
    for (let k = 1; k < pts.length - 1; k++) for (const sd of [-1, 1]) { if (R(i * 31 + k, 825 + sd) < 0.45) continue; const ang = Math.atan2(pts[k][1], pts[k][0]) + sd * Math.PI / 3, l = 22 + R(i + k, 827) * 36; segs.push([pts[k][0], pts[k][1], pts[k][0] + Math.cos(ang) * l, pts[k][1] + Math.sin(ang) * l, 2]); }
  }
  for (const ring of [400, 500, 620]) for (let i = 0; i < N; i++) {
    if (R(i, ring) < 0.35) continue; const A = rays[i], B = rays[(i + 1) % N], pa = A.find((q) => q[2] >= ring), pb = B.find((q) => q[2] >= ring); if (!pa || !pb) continue;
    const mx = (pa[0] + pb[0]) / 2 * 0.94, my = (pa[1] + pb[1]) / 2 * 0.94; segs.push([pa[0], pa[1], mx, my, 2.4]); segs.push([mx, my, pb[0], pb[1], 2.4]);
  }
  x.shadowColor = 'rgba(140,210,255,1)'; x.shadowBlur = 16; x.strokeStyle = 'rgba(170,225,255,0.75)';
  for (const [a, b, cc, d, w] of segs) { x.lineWidth = w * 2.4; x.beginPath(); x.moveTo(a, b); x.lineTo(cc, d); x.stroke(); }
  x.shadowBlur = 0; x.strokeStyle = '#ffffff'; for (const [a, b, cc, d, w] of segs) { x.lineWidth = Math.max(1.2, w * 0.7); x.beginPath(); x.moveTo(a, b); x.lineTo(cc, d); x.stroke(); }
  return (xg10_crackC = c);
}
function xg10_flake(v) {   // 雪花結晶（三種樣子；第 3 種是模糊的大雪花）
  if (xg10_flakeC[v]) return xg10_flakeC[v]; const S = 160, c = mk(S, S), x = c.getContext('2d'); x.translate(S / 2, S / 2); x.lineCap = 'round';
  if (v === 3) x.filter = 'blur(5px)';
  const arms = (lw, col) => { x.strokeStyle = col; x.lineWidth = lw;
    for (let i = 0; i < 6; i++) { x.save(); x.rotate(i * Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -62);
      const br = v === 1 ? [[0.3, 20], [0.55, 16], [0.78, 10]] : v === 2 ? [[0.42, 26], [0.7, 12]] : [[0.35, 18], [0.62, 14], [0.84, 7]];
      for (const [p, l] of br) { x.moveTo(0, -62 * p); x.lineTo(-l * 0.8, -62 * p - l); x.moveTo(0, -62 * p); x.lineTo(l * 0.8, -62 * p - l); }
      x.stroke(); x.restore(); } };
  x.shadowColor = 'rgba(150,215,255,0.95)'; x.shadowBlur = 12; arms(9, 'rgba(190,230,255,0.9)'); x.shadowBlur = 0; arms(4, '#ffffff');
  x.fillStyle = '#ffffff'; x.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; x.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); } x.fill();
  return (xg10_flakeC[v] = c);
}

// ---------- 快取：節日卡片（留言） ----------
function xg10_card() {
  if (xg10_cardC) return xg10_cardC; const C = XG10_CARD, pad = 70, c = mk(C.w + pad * 2, C.h + pad * 2), x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  const w = C.w, h = C.h, rr = 22;
  x.save(); x.shadowColor = 'rgba(8,10,40,0.55)'; x.shadowBlur = 40; x.shadowOffsetY = 16; x.fillStyle = '#fff7ea'; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill(); x.restore();
  const pg = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); pg.addColorStop(0, '#fffdf6'); pg.addColorStop(0.6, '#fbf1e0'); pg.addColorStop(1, '#f1e2c8'); x.fillStyle = pg; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill();
  x.save(); x.clip();
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(160,120,80,${0.03 + R(i, 831) * 0.05})`; x.fillRect((R(i, 832) - 0.5) * w, (R(i, 833) - 0.5) * h, 1.5, 1.5); }   // 紙的小點
  x.save(); x.translate(w / 2 - 44, -h / 2 + 44); x.rotate(Math.PI / 4);   // 右上角斜綁的緞帶
  const rb = x.createLinearGradient(0, -26, 0, 26); rb.addColorStop(0, '#e86a7a'); rb.addColorStop(0.45, '#c8354e'); rb.addColorStop(1, '#8a1e36'); x.fillStyle = rb; x.fillRect(-200, -19, 400, 38);
  x.fillStyle = '#f2cf7a'; x.fillRect(-200, -21, 400, 3); x.fillRect(-200, 18, 400, 3); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(-200, -14, 400, 5); x.restore();
  x.restore();
  const gold = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gold.addColorStop(0, '#f6dc8e'); gold.addColorStop(0.35, '#c9933a'); gold.addColorStop(0.65, '#f3d27a'); gold.addColorStop(1, '#a8752a');
  x.strokeStyle = gold; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 16, -h / 2 + 16, w - 32, h - 32, rr - 8); x.stroke();
  x.lineWidth = 1.5; x.beginPath(); x.roundRect(-w / 2 + 25, -h / 2 + 25, w - 50, h - 50, rr - 12); x.stroke();
  for (const [sx, sy] of [[-1, 1], [1, 1]]) star4(x, sx * (w / 2 - 25), sy * (h / 2 - 25), 14, '#d9a64a');
  const cf = XG10_IMG.cflake; if (cf) { const fh = 150, fw = cf.width * fh / cf.height; x.save(); x.translate(-w / 2 + 34, -h / 2 + 28); x.rotate(-0.22); x.shadowColor = 'rgba(40,20,10,0.35)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.drawImage(cf, -fw / 2, -fh / 2, fw, fh); x.restore(); }
  return (xg10_cardC = c);
}

// ---------- 快取：角色（描邊）＋節日頭飾、金額 ----------
let xg10_por = null, xg10_porSrc = null, xg10_hatC = null; const xg10_amtC = new Map();
function xg10_portrait() {
  if (!GIRL) return null; if (xg10_por && xg10_porSrc === GIRL) return xg10_por; xg10_porSrc = GIRL;
  const h = XG10_GIRL.h, w = Math.ceil(GIRL.width * h / GIRL.height), pad = 16, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d');
  outlineV2(x, GIRL_SIL || GIRL, c.width / 2, c.height / 2, h, 0, '#8fd8ff', 9); outlineV2(x, GIRL_SIL || GIRL, c.width / 2, c.height / 2, h, 0, '#ffffff', 4, 10); drawImg(x, GIRL, c.width / 2, c.height / 2, h, 0);
  c.k = c.height / h; return (xg10_por = c);
}
function xg10_hat() {   // 節日頭飾：紅色布面（往右垂）、白色毛邊、毛球
  if (xg10_hatC) return xg10_hatC; const c = mk(340, 300), x = c.getContext('2d'); x.translate(150, 215);   // 原點＝毛邊中心
  const cone = new Path2D(); cone.moveTo(-104, 4); cone.bezierCurveTo(-98, -96, -30, -176, 64, -166); cone.bezierCurveTo(112, -160, 140, -122, 142, -74); cone.bezierCurveTo(118, -110, 84, -112, 70, -84); cone.bezierCurveTo(84, -50, 98, -18, 104, 4); cone.closePath();
  const rg = x.createRadialGradient(-30, -110, 10, 0, -60, 190); rg.addColorStop(0, '#ff7c86'); rg.addColorStop(0.45, '#d9304a'); rg.addColorStop(1, '#7a1028'); x.fillStyle = rg; x.fill(cone);
  x.save(); x.clip(cone); x.filter = 'blur(8px)'; x.strokeStyle = 'rgba(90,0,20,0.55)'; x.lineWidth = 16; x.beginPath(); x.moveTo(-10, 0); x.bezierCurveTo(0, -60, 40, -110, 100, -120); x.stroke();
  x.strokeStyle = 'rgba(255,200,200,0.5)'; x.lineWidth = 10; x.beginPath(); x.moveTo(-88, -10); x.bezierCurveTo(-80, -90, -30, -150, 50, -156); x.stroke(); x.restore();
  const fluff = (fx, fy, fr) => { const gr = x.createRadialGradient(fx - fr * 0.3, fy - fr * 0.4, 1, fx, fy, fr); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#eef2fb'); gr.addColorStop(1, '#b4c0da'); x.fillStyle = gr; x.beginPath(); x.arc(fx, fy, fr, 0, 7); x.fill(); };
  x.save(); x.shadowColor = 'rgba(40,20,60,0.35)'; x.shadowBlur = 10; x.shadowOffsetY = 5; x.fillStyle = '#e8edf8'; x.beginPath(); x.roundRect(-122, -18, 244, 46, 23); x.fill(); x.restore();
  for (let i = 0; i < 30; i++) { const v = R(i, 931), fx = -110 + v * 220, fy = 6 + Math.sin(v * Math.PI) * -4 + (R(i, 932) - 0.5) * 18; fluff(fx, fy, 13 + R(i, 933) * 11); }
  for (let i = 0; i < 14; i++) { const v = i / 13, fx = -106 + v * 212, fy = 0 + (R(i, 934) - 0.5) * 10; fluff(fx, fy, 15 + R(i, 935) * 6); }
  x.save(); x.shadowColor = 'rgba(40,20,60,0.35)'; x.shadowBlur = 8; x.shadowOffsetY = 4; fluff(140, -72, 30); x.restore();
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; fluff(140 + Math.cos(a) * 14, -72 + Math.sin(a) * 14, 15); } fluff(136, -78, 16);
  c.ox = 150; c.oy = 215; return (xg10_hatC = c);
}
function xg10_amt(txt) {
  let c = xg10_amtC.get(txt); if (c) return c;
  const px = XG10_AMT.px, m = mk(8, 8).getContext('2d'), font = `${px}px 'Dela Gothic One', 'Noto Sans TC'`; m.font = font;
  const tw = Math.ceil(m.measureText(txt).width), pad = 60; c = mk(tw + pad * 2, Math.ceil(px * 1.5) + pad * 2); const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.save(); x.shadowColor = 'rgba(150,215,255,0.95)'; x.shadowBlur = 40; x.strokeStyle = '#121a4a'; x.lineWidth = 30; x.strokeText(txt, 0, 4); x.restore();
  for (let i = 8; i >= 1; i--) { x.strokeStyle = i % 2 ? '#1c2a6a' : '#142058'; x.lineWidth = 24; x.strokeText(txt, i * 0.9, i * 1.6); }
  x.strokeStyle = '#ffffff'; x.lineWidth = 11; x.strokeText(txt, 0, 0);
  const gg = x.createLinearGradient(0, -px * 0.5, 0, px * 0.5); gg.addColorStop(0, '#fffbe6'); gg.addColorStop(0.42, '#ffe08a'); gg.addColorStop(0.55, '#f2b632'); gg.addColorStop(1, '#ffcf5a'); x.fillStyle = gg; x.fillText(txt, 0, 0);
  x.save(); x.beginPath(); x.rect(-c.width, -px * 0.62, c.width * 2, px * 0.5); x.clip(); x.globalAlpha = 0.4; x.fillStyle = '#fff'; x.fillText(txt, 0, 0); x.restore();
  c.tw = tw; c.th = px; if (xg10_amtC.size > 12) xg10_amtC.clear(); xg10_amtC.set(txt, c); return c;
}

// ---------- 每格畫的部分 ----------
function xg10_snowBg(ctx, t, a, n0, n1) {   // 背景的雪（遠的小、近的大而模糊）
  if (a <= 0) return; ctx.save(); const dot = glowDot();
  for (let i = n0; i < n1; i++) {
    const d = R(i, 841), sp = 30 + d * 90, life = (H + 160) / sp, q = (t + R(i, 842) * life) % life, y = -80 + q * sp, x = (R(i, 843) * (W + 200) - 100 + Math.sin(t * (0.5 + d) + i) * (14 + d * 30) + t * 12) % (W + 100), s = 3 + d * d * 16;
    ctx.globalAlpha = a * (0.35 + 0.55 * (1 - d * 0.5)); ctx.drawImage(dot, x - s, y - s, s * 2, s * 2);
  }
  ctx.restore();
}
function xg10_innerSnow(ctx, t, r) {   // 球裡的雪（在球的座標裡，已經裁成圓）
  const p = xg10_storm(t), E = xg10_E(t), a = sstep(clamp(p * 1.15)), vort = clamp(p - 1), dot = glowDot(), k = r / XG10_CR, n = 130 + Math.round(190 * a);
  for (let i = 0; i < n; i++) {
    const d = R(i, 851), v = 0.03 + d * 0.05, bx = (R(i, 852) * 2 - 1) * 0.88 + Math.sin(t * 0.7 + i) * 0.02, by = -0.95 + ((R(i, 853) * 1.55 + t * v) % 1.55);
    const ang = R(i, 854) * 6.283 + E * (1.5 + R(i, 855) * 2.3), rad = (0.18 + R(i, 856) * 0.68) * (1 - vort * 0.45), sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a;
    const x = mixv(bx, sx, a), y = mixv(by, sy, a); if (x * x + y * y > 0.88) continue;
    let al = (i >= 130 ? a : 1) * (0.55 + d * 0.45); if (a < 0.5) al *= clamp((0.6 - by) / 0.25) * clamp((by + 0.95) / 0.12);
    if (al <= 0.02) continue; const s = (2.4 + d * 5 + (i % 9 === 0 ? 5 * a : 0)) * k * (1 + vort * 0.4 + a * 0.7);
    ctx.globalAlpha = al; ctx.drawImage(dot, x * r - s, y * r - s, s * 2, s * 2);
    if (a > 0.3 && i % 2 === 0) { const a2 = ang - 0.16, x2 = mixv(bx, Math.cos(a2) * rad, a), y2 = mixv(by, Math.sin(a2) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a, a), s2 = s * 0.8; ctx.globalAlpha = al * 0.45 * a; ctx.drawImage(dot, x2 * r - s2, y2 * r - s2, s2 * 2, s2 * 2); }   // 拖一點尾巴＝轉得很快
  }
  ctx.globalAlpha = 1;
}
function xg10_drawGlobe(ctx, t, o) {   // 畫整顆球（含底座）。o: x, gy, r, dy, sx, sy, rot, glow 發光、lit 高光流動、nk 名字刻好的程度
  const r = o.r, cs = r / XG10_CR, cy = -XG10_BASE * r;
  ctx.save(); ctx.translate(o.x, o.gy + o.dy); ctx.rotate(o.rot); ctx.scale(o.sx, o.sy);
  // 玻璃與裡面的小世界
  alertPiece(ctx, 'globe', 0, (cy - r) / 2, r * 2, r - cy, () => {
    ctx.save(); ctx.translate(0, cy);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
    const sc = xg10_innerScene(), m = 1.05; ctx.drawImage(sc, -r * m, -r * m * 0.98, r * 2 * m, r * 2 * m);   // 中間被水放大一點
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.arc(0, 0, r * 0.84, 0, 7, true); ctx.clip();   // 邊緣一圈：透過水看到被壓小的影像
    ctx.globalAlpha = 0.9; ctx.drawImage(sc, -r * 0.94, -r * 0.9, r * 1.88, r * 1.88); ctx.restore();
    alertPiece(ctx, 'lights', 0, 0, r * 2, r * 2, () => {
      const lights = 0.65 + 0.35 * Math.sin(t * 2.3);   // 樹上的燈一閃一閃
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.scale(cs * m, cs * m);
      XG10_LIGHTS.forEach(([lx, ly], i) => { const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.6 + R(i, 861) * 2.2) + i)); ctx.globalAlpha = tw * lights; ctx.drawImage(tintDot(['#ffd98a', '#ff9aa8', '#fff4d0', '#a8e4ff'][i % 4]), lx - 13, ly - 13 + 4, 26, 26); });
      ctx.restore();
    });
    alertPiece(ctx, 'globeSnow', 0, 0, r * 2, r * 2, () => {
      xg10_innerSnow(ctx, t, r);
      const sa = sstep(clamp(xg10_storm(t) - 0.15)); if (sa > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * sa; ctx.rotate(xg10_E(t) * 0.8); ctx.drawImage(glowDot(), -r * 0.9, -r * 0.75, r * 1.8, r * 1.5); ctx.restore(); }   // 大風雪時球裡一片白
    });
    if (o.glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(0, r * 0.1, 0, 0, 0, r); gr.addColorStop(0, `rgba(235,250,255,${0.9 * o.glow})`); gr.addColorStop(0.5, `rgba(170,225,255,${0.45 * o.glow})`); gr.addColorStop(1, `rgba(140,200,255,${0.25 * o.glow})`); ctx.fillStyle = gr; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore(); }
    if (o.lit > 0) {   // 流動的高光
      const ph = (t * 0.28) % 1, bx = -1.6 * r + ph * 3.2 * r, bd = xg10_band(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * o.lit; ctx.rotate(0.55); ctx.drawImage(bd, bx - 120 * cs * 1.4, -450 * cs * 1.2, 240 * cs * 1.4, 900 * cs * 1.2); ctx.restore();
    }
    const cg = ctx.createLinearGradient(0, r * 0.2, 0, r); cg.addColorStop(0, 'rgba(40,70,140,0)'); cg.addColorStop(1, 'rgba(40,70,140,0.35)'); ctx.fillStyle = cg; ctx.fillRect(-r, 0, r * 2, r);   // 水的藍色
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const cu = xg10_caustic(); ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3.1) + (o.glow || 0) * 0.4; ctx.drawImage(cu, -r * 0.62, r * 0.47, r * 1.24, r * 0.33);
    ctx.globalAlpha = 0.3 + 0.2 * Math.sin(t * 2.3 + 1); ctx.save(); ctx.scale(-1, 1); ctx.drawImage(cu, -r * 0.55, r * 0.5, r * 1.1, r * 0.29); ctx.restore(); ctx.restore();
    const gl = xg10_glass(), gp = 30 * cs; ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
    if (o.glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(o.glow); ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2); ctx.restore(); }
    ctx.restore();
    // 底座
    const bs = xg10_base(); ctx.drawImage(bs, -bs.ox * cs, cy - bs.oy * cs, bs.width * cs, bs.height * cs);
  });
  // 名牌上的字
  const nk = o.nk ?? 1;
  if (nk > 0) {
    const s = r / XG10_A.r, Pl = XG10_PLATE, pw = Pl.w * XG10_A.r - 44, ph = Pl.h * XG10_A.r - 26;
    alertPiece(ctx, 'byline', 0, cy + Pl.y * r, pw * s, ph * s, () => {
      ctx.save(); ctx.translate(0, cy + Pl.y * r); ctx.scale(s, s);
      const fam = nwFont(10).replace(/^900 10px /, '');
      if (nk < 1) { ctx.beginPath(); ctx.rect(-pw / 2 - 10, -ph, (pw + 20) * nk, ph * 2); ctx.clip(); }
      ctx.font = `900 52px ${fam}`; const nw1 = ctx.measureText(P.name).width, npx = Math.min(52, Math.floor(52 * pw / Math.max(1, nw1)));
      if (npx >= 28) {   // 一行放得下就用一行
        ctx.font = `900 ${npx}px ${fam}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,250,225,0.75)'; ctx.fillText(P.name, 0, 4); ctx.fillStyle = '#4a2a0c'; ctx.fillText(P.name, 0, 2);
      } else {
        drawMsg(ctx, P.name, 0, 2, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: 'rgba(255,250,225,0.75)', box: false });
        drawMsg(ctx, P.name, 0, 0, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: '#4a2a0c', box: false });
      }
      if (nk >= 1) dbgBox(ctx, 'text', 'name', -pw / 2, -ph / 2, pw / 2, ph / 2);
      ctx.restore();
      if (nk < 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const hx = (-pw / 2 + pw * nk) * s, hy = cy + Pl.y * r; ctx.drawImage(tintDot('#fff2c0'), hx - 40, hy - 40, 80, 80); star4(ctx, hx, hy, 34, '#ffffff', 0.9); ctx.restore(); }
      const sw = ((t - XG10_T.name1) / 2.6) % 1;   // 刻好之後偶爾閃一道光
      if (t > XG10_T.name1 && sw < 0.35) { const q = sw / 0.35, hx = (-0.5 + q) * Pl.w * r; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.sin(q * Math.PI) * 0.7; ctx.drawImage(tintDot('#fff0c0'), hx - 30, cy + Pl.y * r - 30, 60, 60); ctx.restore(); }
    });
  }
  ctx.restore();
}
function xg10_shadow(ctx, x, gy, r, lift, a) {
  const k = clamp(1 - lift / 1500), w = r * 1.25 * (0.4 + 0.6 * k); ctx.save(); ctx.translate(x, gy - 4); ctx.scale(1, 0.13); ctx.globalAlpha = a * (0.25 + 0.75 * k);
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, w); gr.addColorStop(0, 'rgba(20,20,60,0.75)'); gr.addColorStop(0.6, 'rgba(30,30,80,0.35)'); gr.addColorStop(1, 'rgba(30,30,80,0)'); ctx.fillStyle = gr; ctx.fillRect(-w, -w, w * 2, w * 2); ctx.restore();
}
function xg10_puffs(ctx, t, x, gy, r) {   // 落地時噴起來的雪
  const dot = glowDot(); ctx.save();
  XG10_T.hits.forEach((h, j) => { const q = (t - h) / 0.75; if (q < 0 || q > 1) return; const amp = [1, 0.55, 0.3][j];
    ringBurst(ctx, x, gy - 6, t - h, { r0: r * 0.8, r1: 420 * amp, sq: 0.14, dur: 0.5, col: 'rgba(225,240,255,0.85)', w: 26 * amp, rot: 0 });
    alertPiece(ctx, 'confetti', x, gy, r * 4, r * 1.5, () => {
      for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, d = (r * 0.75 + R(i + j * 50, 871) * r * 0.9 * amp) * eo(q), px = x + s * d, py = gy - 10 - Math.sin(Math.min(1, q * 1.3) * Math.PI) * (20 + R(i, 872) * 110) * amp - q * 10, sz = (16 + R(i, 873) * 40) * (0.6 + amp * 0.5);
        ctx.globalAlpha = (1 - q) * 0.8; ctx.drawImage(dot, px - sz, py - sz, sz * 2, sz * 2); }
    });
  });
  ctx.restore();
}
function xg10_burst(ctx, t, cx, cy, front) {   // 6.40 衝出球外的雪花：先往外噴，之後一直往下飄（到底再回到上面）
  const q = t - XG10_T.boom; if (q < 0) return;
  // Keep both depth passes in their original order. The crystals keep falling after the sparks fade.
  alertPiece(ctx, 'flakes', CX, CY, W, H, () => {
    for (let i = 0; i < 64; i++) {
      const big = i % 5 === 0; if (front !== (i % 7 === 3)) continue;
      const a = R(i, 881) * Math.PI * 2, D = 300 + R(i, 882) * 1200, out = D * (1 - Math.exp(-q * 3.2)), sp = 45 + R(i, 883) * 70;
      let x = cx + Math.cos(a) * out * 1.25 + Math.sin(q * 0.9 + i) * 30 * Math.min(1, q), y = cy + Math.sin(a) * out * 0.85 + Math.max(0, q - 0.4) * sp;
      if (y > H + 120) y = ((y - H - 120) % (H + 240)) - 120;
      const s = (big ? 120 + R(i, 884) * 80 : 30 + R(i, 885) * 64) * (0.4 + 0.6 * eo(Math.min(1, q * 3))), v = big ? 3 : i % 3;
      ctx.save(); ctx.globalAlpha = (big ? 0.55 : 0.92) * Math.min(1, q * 6); ctx.translate(x, y); ctx.rotate(R(i, 886) * 6 + q * (R(i, 887) - 0.5) * 2.4); ctx.drawImage(xg10_flake(v), -s / 2, -s / 2, s, s); ctx.restore();
    }
  });
  // At 60% of the 13 s show the sparks have faded. Avoid measuring a zero-alpha frame after rounding.
  if (q < 1.4 - 1e-9) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#dff4ff');
    for (let i = 0; i < 110; i++) { const a = R(i, 891) * 6.283, v = 500 + R(i, 892) * 1500, d = v * (1 - Math.exp(-q * 2.6)) / 2.6, s = (6 + R(i, 893) * 14) * (1 - q / 1.4); ctx.globalAlpha = 1 - q / 1.4; ctx.drawImage(dot, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d * 0.8 + q * q * 80 - s, s * 2, s * 2); }
    ctx.restore();
  });
}
function xg10_girl(ctx, t, k, pk) {
  const por = xg10_portrait(); if (!por || k <= 0) return;
  const h = XG10_GIRL.h, e = eo5(k), x = XG10_GIRL.x, y = H + 70 - h / 2 + (1 - e) * 820 + Math.sin(t * 2.2) * 7 - pk * 10, rot = 0.02 + Math.sin(t * 1.7) * 0.012;
  alertPiece(ctx, 'figure', x, y, GIRL.width * h / GIRL.height, h, () => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); const hh = h * por.k, ww = por.width * hh / por.height; ctx.drawImage(por, -ww / 2, -hh / 2, ww, hh);
    const w0 = GIRL.width * h / GIRL.height, fx = -w0 / 2 + FACE.x * w0, fy = -h / 2 + FACE.y * h, fr = FACE.s * h * 0.5;
    if (GIRL === xg10_defGirl) { const hat = xg10_hat(), hs = FACE.s * h * 2.1 / 244; ctx.save(); ctx.translate(fx + fr * 0.05, fy - fr * 1.72); ctx.rotate(-0.16 + Math.sin(t * 2.2) * 0.015); ctx.scale(hs, hs); ctx.drawImage(hat, -hat.ox, -hat.oy); ctx.restore(); }
    dbgBox(ctx, 'face', 'girl', fx - fr, fy - fr * 0.85, fx + fr, fy + fr * 1.05);
    ctx.restore();
  });
}
function xg10_cardDraw(ctx, t) {
  const T = XG10_T, k = lin(t, T.card0, T.card0 + 0.5); if (k <= 0) return; const C = XG10_CARD, cc = xg10_card(), e = k < 1 ? eback(k, 1.4) : 1;
  ctx.save(); ctx.translate(C.x + (1 - eo5(k)) * 900, C.y + Math.sin(t * 1.3) * 4); ctx.rotate(-0.025 + (1 - e) * 0.35 + Math.sin(t * 1.1) * 0.004);
  alertPiece(ctx, 'plate', 0, 0, C.w, C.h, () => ctx.drawImage(cc, -cc.width / 2, -cc.height / 2));
  const n = msgLen(), ok = t >= T.type1 && k >= 1, tw = C.w - 150, th = C.h - 110;
  alertPiece(ctx, 'message', -4, 10, tw, th, () => {
    if (P.msg) drawMsg(ctx, P.msg, -4, 10, tw, th, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: '#4a2638', reveal: n * lin(t, T.type0, T.type1), box: ok });
    else { const a = lin(t, T.type0, T.type0 + 0.5); ctx.globalAlpha *= a; fitText(ctx, LX('thanks'), 0, 8, tw, cyFont(76), '#4a2638', null, 0, 'center'); if (ok && a >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 8, tw, 90); }
  });
  ctx.restore();
}
function xg10_amtDraw(ctx, t, pk) {
  const T = XG10_T, k = lin(t, T.amt0, T.amt1); if (k <= 0) return; const c = xg10_amt(P.amountText), A = XG10_AMT, fit = Math.min(1, A.w / c.tw);
  const s = fit * (k < 1 ? eback(k, 2.4) : 1) * (1 + pk * 0.05 + 0.015 * Math.sin(t * 3)), y = A.y + Math.sin(t * 1.8) * 5;
  alertPiece(ctx, 'amount', A.x, y, Math.max(1, c.tw * fit), c.th * fit * 1.1, () => {
    ctx.save(); ctx.globalAlpha *= Math.min(1, k * 3); ctx.translate(A.x, y); ctx.scale(s, s); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
    if (k >= 1) { dbgBoxC(ctx, 'text', 'amount', A.x, y, c.tw * fit, c.th * fit * 1.1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 7; i++) { const ph = (t * 0.7 + R(i, 901)) % 1, sa = Math.sin(ph * Math.PI); star4(ctx, A.x + (R(i, 902) - 0.5) * c.tw * fit * 1.05, y + (R(i, 903) - 0.5) * c.th * fit * 0.9, 8 + sa * 22, i % 2 ? '#ffffff' : '#fff2b0', sa * 0.9); } ctx.restore(); }
    const q = t - T.amt1; if (q >= 0 && q < 0.5) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - q / 0.5; ctx.drawImage(tintDot('#fff6d0'), A.x - 420, y - 130, 840, 260); ctx.restore(); ringBurst(ctx, A.x, y, q, { r0: 160, r1: 520, sq: 0.36, dur: 0.45, col: 'rgba(255,240,200,0.9)', rot: 0 }); }
  });
}

function xg10_scene(ctx, t) {
  const T = XG10_T, B = T.boom, po = xg10_pose(t), ck = lin(t, T.charge, B), cke = ei(ck), after = t >= B, qa = t - B;
  const hits = [[T.hits[0], 1], [T.hits[1], 0.5], [T.hits[2], 0.3], [B, 1.5], [T.title, 0.5], [T.amt1, 0.35]]; const pk = decay(t, hits, 9);
  const gcx = po.x, gcy = po.cy, glow = after ? 0.22 + 0.9 * Math.exp(-qa * 2.2) + 0.08 * Math.sin(t * 2.4) : 0.9 * cke;
  ctx.save(); ctx.globalAlpha = eo(lin(t, 0, 0.3));
  const z = 1 + 0.012 * lin(t, 0, T.band) + 0.075 * (after ? Math.exp(-qa * 5) : cke) + pk * 0.012 + (after ? 0.01 * lin(t, B, T.dur) : 0);
  camV2(ctx, after || t > T.charge ? XG10_B.x : CX, after || t > T.charge ? XG10_B.gy - XG10_BASE * XG10_B.r : CY, z); shakeAt(ctx, t, pk * 18 + (t < B ? cke * 7 : 0));
  // 背景
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => ctx.drawImage(xg10_bg(), -60, -40, W + 120, H + 80));
  alertPiece(ctx, 'accent', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';   // 慢慢飄的大光斑（合唱後變亮）
    const bk = 0.5 + 0.5 * lin(t, T.band, T.band + 0.6);
    for (let i = 0; i < 9; i++) { const bx = (R(i, 911) * W + t * (8 + R(i, 912) * 14)) % (W + 300) - 150, by = 140 + R(i, 913) * 560 + Math.sin(t * 0.6 + i) * 20, br = 60 + R(i, 914) * 110; ctx.globalAlpha = bk * (0.1 + 0.1 * Math.sin(t * 1.3 + i * 2)); ctx.drawImage(tintDot(['#ffd8a0', '#ffb0c4', '#b8dcff'][i % 3]), bx - br, by - br, br * 2, br * 2); }
    ctx.restore();
  });
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xg10_snowBg(ctx, t, 1, 0, 70));
  if (ck > 0 && t < B + 0.2) alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    ctx.fillStyle = `rgba(4,6,24,${0.6 * eo(ck) * (after ? 1 - qa / 0.2 : 1)})`; ctx.fillRect(-100, -100, W + 200, H + 200);
  });
  // 球後面的光芒（蓄力時出現，高潮後留一層慢慢轉）
  const ra = t < B ? 0.25 * eo(ck) + 0.75 * cke : 0.3 + 0.7 * Math.exp(-qa * 1.6);
  if (ra > 0) alertPiece(ctx, 'effect', gcx, gcy, po.r * 3, po.r * 3, () => {
    const rc = xg10_rays(), rs = (t < B ? 0.75 + 0.25 * cke : 1.15 + 0.2 * Math.exp(-qa * 2)) * po.r / 300; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = ra; ctx.translate(gcx, gcy); ctx.rotate(t * 0.16); ctx.drawImage(rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs); ctx.rotate(-t * 0.37); ctx.globalAlpha = ra * 0.5; ctx.drawImage(rc, -650 * rs, -650 * rs, 1300 * rs, 1300 * rs); ctx.restore();
  });
  if (t < T.hits[0] + 0.5) {   // 開場：天上打下一道光，球順著光掉下來
    alertPiece(ctx, 'intro', po.x, po.gy / 2, 760, po.gy, () => {
      const la = lin(t, 0.02, 0.3) * (1 - lin(t, T.hits[0], T.hits[0] + 0.5)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = la * 0.55;
      const lg = ctx.createLinearGradient(po.x - 300, 0, po.x + 300, 0); lg.addColorStop(0, 'rgba(180,215,255,0)'); lg.addColorStop(0.5, 'rgba(210,232,255,0.55)'); lg.addColorStop(1, 'rgba(180,215,255,0)'); ctx.fillStyle = lg;
      ctx.beginPath(); ctx.moveTo(po.x - 150, -60); ctx.lineTo(po.x + 150, -60); ctx.lineTo(po.x + 330, po.gy); ctx.lineTo(po.x - 330, po.gy); ctx.fill();
      ctx.globalAlpha = la; ctx.translate(po.x, po.gy); ctx.scale(1, 0.16); ctx.drawImage(tintDot('#e6f2ff'), -420, -420, 840, 840); ctx.restore();
      if (t > T.fall && t < T.hits[0]) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#dff2ff');
        for (let i = 0; i < 26; i++) { const lag = R(i, 941) * 0.25, tt = Math.max(T.fall, t - lag), k = lin(tt, T.fall, T.hits[0]), yy = po.gy - 1180 * (1 - k * k) - XG10_BASE * po.r * R(i, 942) * 1.9, xx = po.x + (R(i, 943) - 0.5) * po.r * 1.7, s = 8 + R(i, 944) * 16; ctx.globalAlpha = 0.8 * (1 - lag / 0.25); ctx.drawImage(dot, xx - s, yy - s, s * 2, s * 2); }
        ctx.restore(); }
    });
  }
  if (t >= T.fall) {
    alertPiece(ctx, 'effect', gcx, gcy, po.r * 3, po.r * 3, () => {
      xg10_shadow(ctx, po.x, po.gy, po.r, -po.dy, 1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35 + glow * 0.4; ctx.translate(po.x, po.gy + 18); ctx.scale(1, 0.18); ctx.drawImage(tintDot('#cfeeff'), -po.r * 1.4, -po.r * 1.4, po.r * 2.8, po.r * 2.8); ctx.restore();   // 地上的光
    });
    if (t < T.hits[0] + 0.05) alertPiece(ctx, 'intro', gcx, gcy, po.r * 2.5, po.r * 3, () => {
      const v = lin(t, T.fall, T.hits[0]) * (1 - lin(t, T.hits[0], T.hits[0] + 0.05)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';   // 掉很快：球兩側和上方的速度線
      for (let i = 0; i < 18; i++) { const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.15, len = 160 + R(i, 952) * 320, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.9) - ((t * 2600 + R(i, 954) * 900) % 900); ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.35); ctx.strokeStyle = '#d8ecff'; ctx.lineWidth = 2 + R(i, 956) * 4; ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0 - len); ctx.stroke(); }
      ctx.restore();
    });
    xg10_drawGlobe(ctx, t, { ...po, glow, lit: lin(t, T.band, T.band + 1), nk: lin(t, T.name0, T.name1) });
    xg10_puffs(ctx, t, po.x, po.gy, po.r);
  }
  // 蓄力：光被吸進球裡
  if (ck > 0 && t < B) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#d6f2ff');
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) { const q = ((t - T.charge) * (0.8 + R(i, 921) * 0.9) * (1 + ck) + R(i, 922)) % 1, a = R(i, 923) * 6.283, d = po.r * 1.02 + (600 + R(i, 924) * 700) * Math.pow(1 - q, 1.6), d2 = d + 40 + 160 * (1 - q), s = 7 + R(i, 925) * 12, al = Math.sin(q * Math.PI) * Math.min(1, ck * 2.5);
      const ca = Math.cos(a), sa = Math.sin(a) * 0.85; ctx.globalAlpha = al * 0.55; ctx.strokeStyle = '#bfe8ff'; ctx.lineWidth = s * 0.5; ctx.beginPath(); ctx.moveTo(gcx + ca * d, gcy + sa * d); ctx.lineTo(gcx + ca * d2, gcy + sa * d2); ctx.stroke();
      ctx.globalAlpha = al; ctx.drawImage(dot, gcx + ca * d - s, gcy + sa * d - s, s * 2, s * 2); }
    ctx.restore();
  });
  // 高潮：衝擊波＋結晶裂紋
  if (after && qa < 0.95) {
    ringBurst(ctx, gcx, gcy, qa, { r0: po.r * 0.9, r1: 1300, sq: 0.8, dur: 0.6, col: 'rgba(210,240,255,0.95)', w: 50, rot: 0 }); ringBurst(ctx, gcx, gcy, qa - 0.12, { r0: po.r, r1: 1000, sq: 0.8, dur: 0.6, col: 'rgba(255,255,255,0.8)', w: 24, rot: 0 });
    alertPiece(ctx, 'effect', gcx, gcy, po.r * 2, po.r * 2, () => {
      const cr = xg10_crack(), cs2 = po.r / 345 * (0.94 + 0.1 * eo(lin(qa, 0, 0.3))); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - lin(qa, 0.18, 0.9); ctx.translate(gcx, gcy); ctx.rotate(0.3); ctx.beginPath(); ctx.arc(0, 0, mixv(po.r, 1100, eo(lin(qa, 0, 0.16))), 0, 7); ctx.clip(); ctx.drawImage(cr, -800 * cs2, -800 * cs2, 1600 * cs2, 1600 * cs2); ctx.restore();
    });
  }
  if (after) xg10_burst(ctx, t, gcx, gcy, false);
  // 卡片、角色、金額、標題
  xg10_girl(ctx, t, lin(t, T.girl, T.girl + 0.45), pk);
  xg10_cardDraw(ctx, t);
  if (MASCOT && t >= T.amt1 - 0.2) mascotV2(ctx, t, lin(t, T.amt1 - 0.2, T.amt1 + 0.15), 1385, 975, 190, true);
  xg10_amtDraw(ctx, t, pk);
  if (t >= T.title) { ringBurst(ctx, XG10_TITLE.x, XG10_TITLE.y, t - T.title, { r1: 1100, sq: 0.4, col: 'rgba(220,240,255,0.9)' }); shardsV2(ctx, XG10_TITLE.x, XG10_TITLE.y, t - T.title, 24, ['#ffffff', '#d6f2ff', '#fff2b0']); }
  heroTitle(ctx, t, XG10_TITLE.x, XG10_TITLE.y, lin(t, T.title, T.title + 0.2), { maxW: XG10_TITLE.maxW, rot: -0.035, pk: pk * 0.6 + 0.04 * Math.sin(t * 2.6), depth: 14, s: 0.9 });
  if (after) xg10_burst(ctx, t, gcx, gcy, true);
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xg10_snowBg(ctx, t * 1.1 + 3, 0.8, 70, 84));
  ctx.restore();
  // 閃光
  if (t >= T.hits[0] && t < T.hits[0] + 0.1) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - (t - T.hits[0]) / 0.1) * 0.18, '#eaf4ff'));
  if (after && qa < 0.28) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, Math.pow(1 - qa / 0.28, 2) * 0.8, '#eef8ff'));
}
function xg10_d4(ctx, t) {
  const keep = exitV2.center, po = xg10_pose(Math.min(t, XG10_T.dur - 0.6)); exitV2.center = [po.x, po.cy];
  try { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xg10_scene }); } finally { exitV2.center = keep; }
}
VARS.d4[10] = { name: '雪花水晶球', fn: xg10_d4, dur: XG10_T.dur, hold: true, holdAudio: { cut: 8.385, beat: 0.435, loopAt: 7.83, unit: 12 } };   // holdAudio: see tools/alert-show/synthesize-xmas.py HOLD
