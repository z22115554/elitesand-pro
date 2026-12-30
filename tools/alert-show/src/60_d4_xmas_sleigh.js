// ======================= 斗內 d4・主題 8 (Christmas sleigh, 2026-12-10 重寫) =======================
// Script (synced to d4_8.ogg):
//   0-1.3   Snowy field under a full moon, camera close on the moon. 0.17 whoosh: the reindeer sleigh silhouette flies in from
//           the right and crosses right in front of the moon on the 1.33 bell, trailing gold stardust and dropping gifts.
//   1.3-4   Camera pulls back to the whole field, gifts land one by one; at 4.05 (thud) the biggest one lands near the camera
//           and opens into the message card (name ribbon + typed message).
//   5.15    Long whoosh: the sleigh comes back in front of the moon and dives at the camera; 6.26 it grazes the lens (climax:
//           stardust and snow crystals burst), the title slams in, the character enters wearing a Santa hat.
//   7.32    Bell: stardust gathers under the title and the amount lands. Then it holds for reading while snow falls,
//           stars twinkle, a tiny sleigh circles the moon and the snow glitters.
// Perf: sky, stars, moon, mountains, field, trees, every gallop frame of the sleigh and the card base are cached; per frame we only blit.
const XS8_T = { enter: 0.17, bell: 1.33, land: 4.05, card: 4.14, type0: 4.55, type1: 5.7, ret: 3.25, back: 5.15, boom: 6.26, girl: 6.3, title: 6.36, amt: 7.32, orbit: 7.6, dur: 13 };
const XS8_MOON = { x: 1130, y: 262, r: 150 };
const XS8_CARD = { x: 700, y: 742, w: 1180, h: 400 };
const XS8_TITLE = { x: 640, y: 152 }, XS8_AMT = { x: 640, y: 346 }, XS8_GIRL = { x: 1610, h: 960 };
const XS8_LX = -400, XS8_SX = -400, XS8_SY = -300;   // 地景、星空快取的左上角（世界座標）
const XS8_IMG = {}, XS8_C = {};
let xs8_A = 1, xs8_defW = 0, xs8_defH = 0;
function xs8_cv(key, w, h, paint) { let c = XS8_C[key]; if (!c) { c = mk(Math.ceil(w), Math.ceil(h)); paint(c.getContext('2d'), c); XS8_C[key] = c; } return c; }
load('../assets/xmas8_gift.png').then((im) => { XS8_IMG.gift = im; for (const k of ['gift0', 'gift1', 'gift2']) delete XS8_C[k]; });
load('../assets/xmas8_tree.png').then((im) => { XS8_IMG.tree = im; delete XS8_C.tree0; delete XS8_C.tree1; });
load('../assets/xmas8_celebration.png').then((im) => { XS8_IMG.cele = im; });
load('../assets/xmas8_ornament.png').then((im) => { XS8_IMG.orn = im; delete XS8_C.card; });
const xs8_lva = window.loadVarAssets;
window.loadVarAssets = async function () {   // remember the built-in character size: only the built-in one gets the Santa hat (a custom head may be elsewhere)
  if (!P.girl && GIRL) { xs8_defW = GIRL.width; xs8_defH = GIRL.height; }
  if (xs8_lva) await xs8_lva();
};

// ---------- camera: close on the moon first, pull back to the whole field after 3 s ----------
function xs8_cam(t) {
  const k = eio(lin(t, 2.85, 4.15));
  return { z: mixv(1.5 + 0.05 * lin(t, 0, 2.85), 1 + 0.02 * lin(t, 4.15, 12.5 + (CFG.holdSec || 0)), k), fx: mixv(1090, 960, k), fy: mixv(318, 540, k), sx: 960, sy: mixv(520, 540, k) };
}
function xs8_camOn(ctx, c, par = 1) {   // par < 1: far layers move less (parallax)
  const z = 1 + (c.z - 1) * par;
  ctx.translate(c.sx, c.sy); ctx.scale(z, z); ctx.translate(-mixv(c.sx, c.fx, par), -mixv(c.sy, c.fy, par));
}

// ---------- 背景快取 ----------
function xs8_sky() {
  return xs8_cv('sky', W, H, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, H);
    [[0, '#050822'], [0.36, '#0e1544'], [0.64, '#222a66'], [0.85, '#3d3a7c'], [1, '#544888']].forEach(([p, c]) => gr.addColorStop(p, c));
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
  });
}
function xs8_stars() {
  return xs8_cv('stars', 2720, 1060, (x) => {
    x.translate(-XS8_SX, -XS8_SY);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 110; i++) {   // milky way band
      const u = R(i, 801), px = -300 + u * 2600, py = 560 - u * 700 + (R(i, 802) - 0.5) * 240 * (0.4 + R(i, 803)), s = 80 + R(i, 805) * 170;
      x.globalAlpha = 0.045 + R(i, 804) * 0.06; x.drawImage(tintDot(i % 3 ? '#8f9cff' : '#d9b8ff'), px - s, py - s * 0.6, s * 2, s * 1.2);
    }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 560; i++) {
      const px = XS8_SX + R(i, 811) * 2720, py = XS8_SY + Math.pow(R(i, 812), 1.3) * 1000, s = R(i, 813);
      x.globalAlpha = 0.22 + s * 0.65; x.fillStyle = s > 0.93 ? '#fff1d0' : s > 0.8 ? '#cfe0ff' : '#ffffff';
      x.beginPath(); x.arc(px, py, 0.6 + s * s * 1.7, 0, 7); x.fill();
    }
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 42; i++) { const px = XS8_SX + R(i, 821) * 2720, py = XS8_SY + R(i, 822) * 820, s = 8 + R(i, 823) * 14; x.globalAlpha = 0.5; x.drawImage(tintDot(i % 4 ? '#dfe8ff' : '#ffe6b8'), px - s, py - s, s * 2, s * 2); }
  });
}
function xs8_moon() {
  const S = 1400, c0 = S / 2, r = XS8_MOON.r;
  return xs8_cv('moon', S, S, (x) => {
    let gr = x.createRadialGradient(c0, c0, r * 0.8, c0, c0, c0);
    gr.addColorStop(0, 'rgba(255,240,214,0.5)'); gr.addColorStop(0.1, 'rgba(255,228,200,0.26)'); gr.addColorStop(0.3, 'rgba(176,170,255,0.11)'); gr.addColorStop(0.62, 'rgba(110,110,220,0.04)'); gr.addColorStop(1, 'rgba(90,90,200,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    gr = x.createRadialGradient(c0, c0, r * 2.35, c0, c0, r * 3.05);   // faint lunar halo ring
    gr.addColorStop(0, 'rgba(210,220,255,0)'); gr.addColorStop(0.5, 'rgba(225,232,255,0.075)'); gr.addColorStop(1, 'rgba(210,220,255,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r * 3.05, 0, 7); x.fill();
    x.save(); x.shadowColor = 'rgba(255,246,222,0.95)'; x.shadowBlur = 70;
    gr = x.createRadialGradient(c0 - r * 0.3, c0 - r * 0.35, r * 0.1, c0, c0, r);
    gr.addColorStop(0, '#fffef9'); gr.addColorStop(0.55, '#fff6e2'); gr.addColorStop(0.88, '#f5e6c8'); gr.addColorStop(1, '#ecd8b2');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r, 0, 7); x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(c0, c0, r, 0, 7); x.clip(); x.filter = 'blur(7px)';
    for (const [dx, dy, rx, ry, a] of [[-0.35, -0.2, 0.34, 0.24, 0.2], [0.12, -0.4, 0.26, 0.17, 0.15], [0.32, 0.06, 0.3, 0.36, 0.16], [-0.1, 0.34, 0.36, 0.2, 0.13], [-0.56, 0.26, 0.16, 0.22, 0.12]]) {
      x.fillStyle = `rgba(196,174,148,${a})`; x.beginPath(); x.ellipse(c0 + dx * r, c0 + dy * r, rx * r, ry * r, dx, 0, 7); x.fill();
    }
    x.filter = 'none';
    for (let i = 0; i < 14; i++) {
      const a = R(i, 831) * 6.283, d = Math.sqrt(R(i, 832)) * r * 0.84, cr = 3 + R(i, 833) * 9, px = c0 + Math.cos(a) * d, py = c0 + Math.sin(a) * d;
      x.fillStyle = 'rgba(190,166,140,0.2)'; x.beginPath(); x.arc(px, py, cr, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,252,240,0.4)'; x.lineWidth = 1.2; x.beginPath(); x.arc(px - 0.6, py - 0.8, cr, 3.6, 5.8); x.stroke();
    }
    gr = x.createRadialGradient(c0 - r * 0.2, c0 - r * 0.25, r * 0.6, c0, c0, r * 1.02); gr.addColorStop(0, 'rgba(170,140,110,0)'); gr.addColorStop(1, 'rgba(170,140,110,0.26)');
    x.fillStyle = gr; x.fillRect(c0 - r, c0 - r, r * 2, r * 2);
    x.restore();
  });
}
function xs8_cloud(v) {   // thin moonlit clouds
  return xs8_cv('cloud' + v, 1100, 240, (x) => {
    for (let i = 0; i < 46; i++) {
      const u = R(i, 841 + v), px = 80 + u * 940, py = 120 + (R(i, 842 + v) - 0.5) * 70 * Math.sin(u * Math.PI), s = (50 + R(i, 843 + v) * 90) * (0.5 + Math.sin(u * Math.PI) * 0.6);
      x.globalAlpha = 0.15; x.drawImage(tintDot('#7d82c4'), px - s * 1.6, py - s * 0.55, s * 3.2, s * 1.1);
    }
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i++) { const u = R(i, 851 + v), px = 120 + u * 860, py = 100 + (R(i, 852 + v) - 0.5) * 40, s = 30 + R(i, 853 + v) * 60; x.globalAlpha = 0.08; x.drawImage(tintDot('#e8e6ff'), px - s * 1.8, py - s * 0.4, s * 3.6, s * 0.8); }
  });
}
function xs8_ridge(X) { return 700 - 95 * Math.pow(Math.max(0, Math.sin(X / 330 + 0.4)), 1.7) - 55 * Math.pow(Math.max(0, Math.sin(X / 160 + 2.2)), 2.2) - 16 * Math.sin(X / 57 + 1) - 7 * Math.sin(X / 21 + 0.3); }
function xs8_mount() {   // far mountains: snow caps, slopes facing the moon lit, haze at the base
  return xs8_cv('mount', 2720, 460, (x) => {
    x.translate(-XS8_LX, -480);
    const shape = () => { x.beginPath(); x.moveTo(XS8_LX, 940); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 4) x.lineTo(X, xs8_ridge(X)); x.lineTo(XS8_LX + 2720, 940); x.closePath(); };
    let gr = x.createLinearGradient(0, 560, 0, 820); gr.addColorStop(0, '#5a60a4'); gr.addColorStop(1, '#363a78');
    shape(); x.fillStyle = gr; x.fill();
    const cap = mk(2720, 460), cx = cap.getContext('2d'); cx.translate(-XS8_LX, -480); cx.fillStyle = '#d6dbff';
    for (let X = XS8_LX; X <= XS8_LX + 2720; X += 3) {
      const y = xs8_ridge(X), sl = xs8_ridge(X + 3) - y, face = (X < XS8_MOON.x ? 1 : -1) * sl, lit = clamp(0.3 + face * 0.45), dep = (16 + 54 * clamp((700 - y) / 150)) * (0.55 + 0.45 * R(Math.floor(X / 9), 861));
      cx.globalAlpha = 0.12 + 0.6 * lit; cx.fillRect(X, y - 1, 3.4, dep);
    }
    x.save(); shape(); x.clip(); x.filter = 'blur(2.5px)'; x.drawImage(cap, XS8_LX, 480); x.filter = 'none';
    gr = x.createLinearGradient(0, 640, 0, 900); gr.addColorStop(0, 'rgba(126,122,204,0)'); gr.addColorStop(1, 'rgba(126,122,204,0.6)'); x.fillStyle = gr; x.fillRect(XS8_LX, 480, 2720, 460);
    x.restore();
  });
}
function xs8_hillY(X) { return 792 - 26 * Math.sin(X / 270 + 1.1) - 16 * Math.sin(X / 120 + 2.6) - 6 * Math.sin(X / 47); }
function xs8_pine(x, px, by, h, body, snow) {   // small pine: drooping tiers, snow on the lit side
  const lit = px < XS8_MOON.x ? 1 : -1;
  x.fillStyle = body; x.fillRect(px - h * 0.03, by - h * 0.14, h * 0.06, h * 0.16);
  for (let k = 0; k < 4; k++) {
    const top = by - h + k * h * 0.19, th = h * 0.36, w = h * (0.2 + k * 0.1);
    x.fillStyle = body; x.beginPath(); x.moveTo(px, top);
    x.quadraticCurveTo(px - w * 0.18, top + th * 0.55, px - w / 2, top + th); x.quadraticCurveTo(px - w * 0.2, top + th * 0.84, px, top + th * 0.92);
    x.quadraticCurveTo(px + w * 0.2, top + th * 0.84, px + w / 2, top + th); x.quadraticCurveTo(px + w * 0.18, top + th * 0.55, px, top); x.fill();
    x.strokeStyle = snow; x.lineWidth = Math.max(1, h * 0.03); x.beginPath(); x.moveTo(px, top + 1); x.quadraticCurveTo(px + lit * w * 0.16, top + th * 0.5, px + lit * w * 0.45, top + th * 0.92); x.stroke();
  }
}
const XS8_HOUSES = [0, 1, 2, 3, 4, 5].map((i) => { const X = 1270 + i * 66 + R(i, 881) * 20; return { x: X, y: xs8_hillY(X) + 12 + (i % 2) * 8, s: 0.8 + R(i, 882) * 0.4 }; });
function xs8_house(x, h) {
  const { x: px, y: by, s } = h, w = 46 * s, hh = 30 * s, rh = 22 * s;
  x.fillStyle = '#262a5c'; x.fillRect(px - w / 2, by - hh, w, hh);
  x.fillStyle = '#1d2050'; x.fillRect(px + w * 0.18, by - hh - rh - 6 * s, 7 * s, 16 * s);
  x.fillStyle = '#e2e6ff'; x.beginPath(); x.moveTo(px - w / 2 - 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w / 2 + 6 * s, by - hh + 3); x.closePath(); x.fill();
  x.fillStyle = '#9aa2dc'; x.beginPath(); x.moveTo(px + w / 2 + 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w * 0.12, by - hh + 3); x.closePath(); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(tintDot('#ffb350'), px - 44 * s, by - hh * 0.6 - 30 * s, 88 * s, 60 * s); x.restore();
  x.fillStyle = '#ffd27a'; x.fillRect(px - w * 0.32, by - hh * 0.72, 9 * s, 10 * s); x.fillRect(px + w * 0.08, by - hh * 0.72, 9 * s, 10 * s);
}
function xs8_hills() {   // mid ground: rolling hills, pines, a small village with warm windows
  return xs8_cv('hills', 2720, 380, (x) => {
    x.translate(-XS8_LX, -680);
    x.beginPath(); x.moveTo(XS8_LX, 1060); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 6) x.lineTo(X, xs8_hillY(X)); x.lineTo(XS8_LX + 2720, 1060); x.closePath();
    const gr = x.createLinearGradient(0, 740, 0, 900); gr.addColorStop(0, '#4b5198'); gr.addColorStop(1, '#2c2f68'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(205,212,255,0.6)'; x.lineWidth = 2; x.beginPath(); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 6) x.lineTo(X, xs8_hillY(X) + 1); x.stroke();
    for (let i = 0; i < 80; i++) {
      const X = XS8_LX + 40 + R(i, 871) * 2640; if (X > 1240 && X < 1680) continue;
      xs8_pine(x, X, xs8_hillY(X) + 8 + R(i, 873) * 16, 34 + R(i, 872) * 72, '#1f2354', 'rgba(205,214,255,0.75)');
    }
    for (const h of XS8_HOUSES) xs8_house(x, h);
  });
}
function xs8_field() {   // near snow field: layered drifts, brighter towards the camera; moonlight reflection path
  return xs8_cv('field', 2720, 460, (x) => {
    x.translate(-XS8_LX, -800);
    let gr = x.createLinearGradient(0, 800, 0, 1100); gr.addColorStop(0, '#6f78bd'); gr.addColorStop(0.4, '#8d97d4'); gr.addColorStop(1, '#bfc8f0');
    x.fillStyle = gr; x.fillRect(XS8_LX, 800, 2720, 460);
    const top = ['#a8b1e3', '#b5beeb', '#c3cbf1', '#d1d8f7', '#dee4fb'], mid = ['#9099d6', '#9ea8e0', '#aeb7e8', '#bcc5ef', '#cad1f4'], bot = ['#7a84c5', '#8690ce', '#959fd8', '#a5afe2', '#b3bce9'];
    for (let k = 0; k < 5; k++) {
      const y0 = 832 + k * 52, amp = 13 + k * 8, ph = R(k, 891) * 6, yy = (X) => y0 - amp * Math.sin(X / (260 + k * 70) + ph) - amp * 0.5 * Math.sin(X / (110 + k * 30) + ph * 2);
      x.beginPath(); x.moveTo(XS8_LX, 1260); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 8) x.lineTo(X, yy(X)); x.lineTo(XS8_LX + 2720, 1260); x.closePath();
      const g2 = x.createLinearGradient(0, y0 - amp * 1.5, 0, y0 + 90); g2.addColorStop(0, top[k]); g2.addColorStop(0.25, mid[k]); g2.addColorStop(1, bot[k]);
      x.fillStyle = g2; x.fill();
      x.strokeStyle = 'rgba(246,248,255,0.75)'; x.lineWidth = 2 + k * 0.6; x.beginPath(); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 8) x.lineTo(X, yy(X) + 1); x.stroke();
    }
    x.save(); x.globalCompositeOperation = 'lighter'; x.translate(XS8_MOON.x, 900); x.scale(0.36, 1);
    gr = x.createRadialGradient(0, 0, 0, 0, 0, 440); gr.addColorStop(0, 'rgba(255,238,212,0.42)'); gr.addColorStop(0.4, 'rgba(226,214,255,0.15)'); gr.addColorStop(1, 'rgba(200,200,255,0)');
    x.fillStyle = gr; x.fillRect(-440, -440, 880, 880); x.restore();
  });
}
function xs8_tree(v) {   // illustrated tree in night colours: 0 near (dark, rim light top right), 1 mid (hazy blue)
  const im = XS8_IMG.tree; if (!im) return null;
  return xs8_cv('tree' + v, im.width, im.height, (x, c) => {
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

// ---------- reindeer sleigh (side silhouette), origin at the sleigh, flying right; 10 gallop frames cached ----------
const XS8_TK = 1.25, XS8_TP = 22, XS8_TB = { x0: -150, y0: -205, x1: 580, y1: 92 }, XS8_TA = { x: 215, y: -45 };
function xs8_taper(x, ax, ay, bx, by, wa, wb) {
  const d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d;
  x.beginPath(); x.moveTo(ax + nx * wa / 2, ay + ny * wa / 2); x.lineTo(bx + nx * wb / 2, by + ny * wb / 2); x.lineTo(bx - nx * wb / 2, by - ny * wb / 2); x.lineTo(ax - nx * wa / 2, ay - ny * wa / 2); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(ax + wa / 2, ay); x.arc(ax, ay, wa / 2, 0, 7); x.moveTo(bx + wb / 2, by); x.arc(bx, by, wb / 2, 0, 7); x.fill();
}
function xs8_limb(x, ax, ay, a1, l1, a2, l2, w0, w1, w2, e) {   // two-segment leg + hoof
  const kx = ax + Math.cos(a1) * l1, ky = ay + Math.sin(a1) * l1, hx = kx + Math.cos(a2) * l2, hy = ky + Math.sin(a2) * l2;
  xs8_taper(x, ax, ay, kx, ky, w0 + e, w1 + e); xs8_taper(x, kx, ky, hx, hy, w1 + e, w2 + e);
  x.beginPath(); x.ellipse(hx + Math.cos(a2) * 2.5, hy + Math.sin(a2) * 2.5, (w2 + 4 + e) / 2, (w2 + 1.5 + e) / 2, a2, 0, 7); x.fill();
}
function xs8_legs(x, A, e, front, hind) {   // flying gallop: front legs reach and tuck, hind legs kick straight back
  const fa = 0.55 + 0.45 * Math.sin(A), ha = 2.05 + 0.3 * Math.sin(A + Math.PI);
  xs8_limb(x, front[0], front[1], fa, 24, fa + 1.3 + 0.5 * Math.cos(A), 24, 15, 8, 6, e);
  xs8_limb(x, hind[0], hind[1], ha, 27, ha + 0.5 + 0.25 * Math.cos(A + Math.PI), 31, 22, 9, 6.5, e);
}
function xs8_antler(x, bx, by, k, w, e) {   // antler: main beam sweeps back and up, tip turns forward, tines point forward
  x.lineWidth = w + e; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(bx, by); x.bezierCurveTo(bx - 10 * k, by - 22 * k, bx - 22 * k, by - 40 * k, bx - 18 * k, by - 58 * k); x.bezierCurveTo(bx - 16 * k, by - 70 * k, bx - 6 * k, by - 78 * k, bx + 6 * k, by - 82 * k); x.stroke();
  x.lineWidth = w * 0.72 + e; x.beginPath();
  for (const [a, b, c, d] of [[-2, -6, 16, -13], [-5, -15, 14, -24], [-14, -33, 2, -46], [-19, -50, -5, -66], [-17, -62, -31, -73]]) { x.moveTo(bx + a * k, by + b * k); x.quadraticCurveTo(bx + (a + c) * 0.5 * k, by + Math.min(b, d) * k, bx + c * k, by + d * k); }
  x.stroke();
}
function xs8_deer(x, ph, e, col, far, nose) {
  const A = ph * 6.2832;
  x.fillStyle = far; x.strokeStyle = far;
  xs8_legs(x, A + 0.8, e, [28, 4], [-46, 2]);   // far-side legs (darker, behind the body)
  xs8_antler(x, 57, -64, 0.94, 4.2, e);
  x.fillStyle = col; x.strokeStyle = col;
  x.beginPath(); x.moveTo(-50, -16);
  x.bezierCurveTo(-32, -25, 4, -21, 26, -25); x.bezierCurveTo(36, -30, 46, -46, 56, -60); x.bezierCurveTo(60, -68, 70, -70, 78, -64);
  x.bezierCurveTo(86, -58, 94, -52, 100, -47); x.bezierCurveTo(105, -43, 102, -37, 96, -38); x.bezierCurveTo(88, -38, 78, -41, 70, -42);
  x.bezierCurveTo(64, -38, 58, -30, 55, -22); x.lineTo(60, -16); x.lineTo(54, -13); x.lineTo(57, -7); x.lineTo(51, -4);
  x.bezierCurveTo(50, 8, 42, 18, 28, 20); x.bezierCurveTo(8, 23, -22, 22, -38, 17); x.bezierCurveTo(-54, 14, -63, 2, -60, -7); x.bezierCurveTo(-59, -12, -55, -15, -50, -16);
  x.closePath(); x.fill(); if (e) { x.lineWidth = e; x.lineJoin = 'round'; x.stroke(); }
  x.beginPath(); x.moveTo(64, -62); x.quadraticCurveTo(52, -75, 45, -73); x.quadraticCurveTo(51, -64, 59, -58); x.fill(); if (e) x.stroke();   // ear
  x.beginPath(); x.moveTo(-52, -15); x.quadraticCurveTo(-64, -27, -62, -31); x.quadraticCurveTo(-55, -25, -47, -17); x.fill(); if (e) x.stroke();   // 短尾巴
  xs8_legs(x, A, e, [36, 8], [-42, 6]);
  xs8_antler(x, 62, -66, 1, 4.6, e);
  if (nose === undefined) return;
  // moonlit details so the close-up reads as a reindeer: back and neck highlight, pale throat ruff, long muzzle, eye, antler shine
  x.lineCap = 'round'; x.lineJoin = 'round';
  x.strokeStyle = 'rgba(132,148,214,0.5)'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-44, -19); x.bezierCurveTo(-28, -26, 4, -22, 25, -26); x.bezierCurveTo(35, -31, 45, -46, 55, -60); x.stroke();
  x.strokeStyle = 'rgba(170,182,232,0.62)'; x.lineWidth = 2.4; x.beginPath();
  for (const [a, b, c, d] of [[63, -36, 55, -25], [60, -28, 52, -15], [57, -20, 50, -7], [53, -12, 46, 1]]) { x.moveTo(a, b); x.quadraticCurveTo((a + c) / 2 - 3, (b + d) / 2, c, d); }
  x.stroke();
  x.fillStyle = '#273064'; x.beginPath(); x.moveTo(66, -62); x.bezierCurveTo(76, -66, 88, -56, 99, -47); x.bezierCurveTo(102, -43, 99, -39, 94, -40); x.bezierCurveTo(86, -41, 76, -44, 70, -45); x.bezierCurveTo(66, -50, 64, -57, 66, -62); x.fill();   // face plate
  x.fillStyle = '#343e7a'; x.beginPath(); x.ellipse(95, -43.5, 6.5, 4.4, 0.45, 0, 7); x.fill();   // muzzle
  x.strokeStyle = '#090b22'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(97, -38.5); x.quadraticCurveTo(92, -38, 88, -40); x.stroke();   // mouth
  x.fillStyle = '#eef1ff'; x.beginPath(); x.ellipse(77.5, -56.5, 2.6, 2, 0.4, 0, 7); x.fill(); x.fillStyle = '#0a0c24'; x.beginPath(); x.arc(78.2, -56.2, 1.2, 0, 7); x.fill();   // eye
  x.strokeStyle = 'rgba(206,214,255,0.7)'; x.lineWidth = 1.3; x.beginPath(); x.moveTo(62, -66); x.bezierCurveTo(52, -88, 40, -104, 44, -124); x.bezierCurveTo(46, -136, 56, -144, 68, -148); x.stroke();   // antler shine (follows the near antler's main beam)
  x.strokeStyle = '#a82a44'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(44, -40); x.quadraticCurveTo(50, -28, 56, -20); x.stroke();   // collar + bell
  x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(54, -14, 3.6, 0, 7); x.fill(); x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(53, -15.2, 1.3, 0, 7); x.fill();
  if (nose) {   // lead reindeer: glowing red nose
    x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ff4a40'), 100 - 16, -41 - 16, 32, 32); x.restore();
    x.fillStyle = '#ff6a5a'; x.beginPath(); x.arc(101, -41.5, 3.6, 0, 7); x.fill();
  }
}
function xs8_sleigh(x, e, body, dark, detail) {
  x.strokeStyle = body; x.lineCap = 'round'; x.lineJoin = 'round';
  const runner = () => { x.beginPath(); x.moveTo(-124, 44); x.bezierCurveTo(-138, 50, -130, 62, -112, 62); x.bezierCurveTo(-60, 66, 20, 66, 72, 60); x.bezierCurveTo(98, 56, 114, 40, 110, 22); x.bezierCurveTo(107, 10, 94, 10, 94, 20); x.bezierCurveTo(94, 27, 102, 28, 103, 22); };
  x.lineWidth = 5 + e; runner(); x.stroke();
  x.lineWidth = 4 + e; x.beginPath(); for (const sx of [-84, -24, 36]) { x.moveTo(sx, 38); x.lineTo(sx + 2, 62); } x.stroke();
  const shell = () => { x.beginPath(); x.moveTo(-100, 42); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.bezierCurveTo(-88, -36, -80, -26, -66, -24); x.lineTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.bezierCurveTo(84, -38, 72, -40, 74, -30); x.bezierCurveTo(76, -6, 64, 28, 40, 42); x.closePath(); };
  // gift sack and Santa (inside the body, drawn first)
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
  x.fillStyle = '#aeb6d8'; x.beginPath(); x.ellipse(-22, -78, 13, 3.5, 0, 0, 7); x.fill(); x.beginPath(); x.arc(-48, -86, 5, 0, 7); x.fill();   // hat trim, pompom, beard (moonlit white)
  x.fillStyle = 'rgba(174,182,216,0.75)'; x.beginPath(); x.ellipse(-12, -61, 7, 10, 0.3, 0, 7); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ffc764'), 92 - 22, -36 - 22, 44, 44); x.restore();   // small lantern at the front
  x.strokeStyle = '#7a5a30'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(86, -48); x.lineTo(92, -40); x.stroke();
  x.fillStyle = '#fff0c0'; x.beginPath(); x.arc(92, -36, 3.4, 0, 7); x.fill();
}
const XS8_DEER = [[430, -26, 0.0, true], [250, -10, 0.37, false]];   // [x, y, 動作錯開, 帶頭]
function xs8_team(x, ph, e, rim) {
  const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: '#0e1130', farLeg: '#0a0c26', near: '#171c3c', nearLeg: '#10142f', body: '#231a3a', dark: '#2a1a34' };
  const bob = (o) => Math.sin((ph + o) * 6.2832) * 3;
  for (const [dx, dy, o] of XS8_DEER) { x.save(); x.translate(dx + 16, dy - 9 + bob(o + 0.3)); x.scale(0.94, 0.94); xs8_deer(x, ph + o + 0.27, e, C.far, C.farLeg); x.restore(); }
  if (!rim) {   // reins, harness bells
    x.strokeStyle = '#d7ad62'; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(74, -18); x.lineTo(222, -6 + bob(0.37)); x.lineTo(296, -18 + bob(0.37)); x.lineTo(402, -22 + bob(0)); x.lineTo(476, -34 + bob(0)); x.stroke();
    x.lineWidth = 1.3; x.beginPath(); x.moveTo(2, -46); x.quadraticCurveTo(160, -30, 318, -52 + bob(0.37)); x.lineTo(500, -70 + bob(0)); x.stroke();
    for (const [bx, by] of [[110, -15], [150, -12], [190, -9], [350, -20], [384, -21]]) { x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(bx, by + 2, 3, 0, 7); x.fill(); x.fillStyle = '#fff8e0'; x.beginPath(); x.arc(bx - 0.8, by + 1, 1.1, 0, 7); x.fill(); }
  }
  xs8_sleigh(x, e, C.body, C.dark, !rim);
  for (const [dx, dy, o, lead] of [XS8_DEER[1], XS8_DEER[0]]) { x.save(); x.translate(dx, dy + bob(o)); xs8_deer(x, ph + o, e, C.near, C.nearLeg, rim ? undefined : lead); x.restore(); }
}
function xs8_teamFrame(f) {
  const B = XS8_TB, K = XS8_TK, p = XS8_TP, w = (B.x1 - B.x0 + p * 2) * K, h = (B.y1 - B.y0 + p * 2) * K;
  return xs8_cv('team' + f, w, h, (x, c) => {
    const ph = f / 10, place = (q) => { q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K); };
    const rim = mk(c.width, c.height), r = rim.getContext('2d'); place(r); xs8_team(r, ph, 3.4, '#e2e8ff');
    x.filter = 'blur(6px)'; x.globalAlpha = 0.85; x.drawImage(rim, 0, 0); x.filter = 'none'; x.globalAlpha = 1; x.drawImage(rim, 0, 0);   // moonlight rim + glow
    place(x); xs8_team(x, ph, 0, null);
  });
}
function xs8_teamAt(ctx, S, a = 1) {   // S：{ x, y, s, face, rot, ph }
  const f = ((Math.floor(S.ph * 10) % 10) + 10) % 10, c = xs8_teamFrame(f), K = XS8_TK, B = XS8_TB, p = XS8_TP;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(S.x, S.y); ctx.rotate(S.rot); ctx.scale(S.face * S.s / K, S.s / K);
  const x = -(p - B.x0 + XS8_TA.x) * K, y = -(p - B.y0 + XS8_TA.y) * K;
  alertPiece(ctx, 'sleigh', x + c.width / 2, y + c.height / 2, c.width, c.height, () => ctx.drawImage(c, x, y));
  ctx.restore();
}
function xs8_raw(t) {   // main sleigh route (world coords): right-to-left across the moon, then climb back up to it (the dive is xs8_dive)
  const T = XS8_T, M = XS8_MOON;
  if (t >= T.enter - 0.05 && t < 2.95) { const u = t - T.bell; return { x: M.x - 470 * u - 212 * u * Math.abs(u), y: M.y - 48 * u + 10 * Math.sin(u * 3), s: 0.55, face: -1 }; }
  if (t >= T.ret && t < T.back) { const u = lin(t, T.ret, T.back); return { x: mixv(420, M.x, eio(u)), y: mixv(640, M.y + 6, u) - Math.sin(u * Math.PI) * 120, s: mixv(0.11, 0.2, u), face: 1 }; }
  return null;
}
function xs8_at(t) {
  const S = xs8_raw(t); if (!S) return null;
  const a = xs8_raw(t - 0.02) || S, b = xs8_raw(t + 0.02) || S, vx = b.x - a.x, vy = b.y - a.y;
  S.rot = vx || vy ? clamp(S.face > 0 ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx), -0.3, 0.3) : 0; S.ph = t * 2.4; return S;
}
function xs8_off(S, lx, ly) { const c = Math.cos(S.rot), s = Math.sin(S.rot), X = lx * S.face * S.s, Y = ly * S.s; return [S.x + X * c - Y * s, S.y + X * s + Y * c]; }
// ---------- dive (5.15 to 6.4): the team turns towards the camera and grazes past it on the right ----------
// Camera space: eye at the origin looking down +Z, screen = centre + XS8_F * (X, Y) / Z. The team is a rigid body
// (sleigh, second pair, lead pair) along its heading; every part is a side silhouette drawn at its own depth, turned to
// its projected heading and squeezed along the body by the foreshortening, so the lead pair is nearest and largest.
const XS8_F = 1000, XS8_PARTS = [['s', 0, 0, 0], ['p', 250, -10, 2], ['l', 430, -26, 0]];   // [kind, along the body, up, frame offset]
const XS8_PB = { s: { x0: -146, y0: -112, x1: 120, y1: 74 }, p: { x0: -72, y0: -108, x1: 128, y1: 72 } }, XS8_PK = 2.2, XS8_PP = 14;
function xs8_part(kind, f) {   // one part as a cached silhouette with the moonlight rim (6 gallop frames for the pairs)
  const B = XS8_PB[kind === 's' ? 's' : 'p'], K = XS8_PK, p = XS8_PP;
  return xs8_cv('pt' + kind + f, (B.x1 - B.x0 + p * 2) * K, (B.y1 - B.y0 + p * 2) * K, (x, c) => {
    const place = (q) => q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K);
    const paint = (q, e, rim) => {
      const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: '#0e1130', farLeg: '#0a0c26', near: '#171c3c', nearLeg: '#10142f', body: '#231a3a', dark: '#2a1a34' };
      if (kind === 's') { xs8_sleigh(q, e, C.body, C.dark, !rim); return; }
      const ph = f / 6; q.save(); q.translate(16, -9); q.scale(0.94, 0.94); xs8_deer(q, ph + 0.27, e, C.far, C.farLeg); q.restore();
      xs8_deer(q, ph, e, C.near, C.nearLeg, rim ? undefined : kind === 'l');
    };
    const rim = mk(c.width, c.height), r = rim.getContext('2d'); place(r); paint(r, 3.4, '#e2e8ff');
    x.filter = 'blur(6px)'; x.globalAlpha = 0.85; x.drawImage(rim, 0, 0); x.filter = 'none'; x.globalAlpha = 1; x.drawImage(rim, 0, 0);
    place(x); paint(x, 0, null);
  });
}
let xs8_D0 = null;
function xs8_dive0() {   // where the climb ends (5.15) in camera space; the dive starts from there
  if (xs8_D0) return xs8_D0;
  const c = xs8_cam(XS8_T.back), S = xs8_at(XS8_T.back - 0.001), [wx, wy] = xs8_off(S, -XS8_TA.x, -XS8_TA.y), s0 = S.s * c.z;
  const X0 = c.z * (wx - c.fx) / s0, Y0 = (c.sy + c.z * (wy - c.fy) - 540) / s0, Z0 = XS8_F / s0, P = { x: 150, y: 70, z: XS8_F / 3 };   // P: sleigh at the climax (6.26)
  const d = [P.x - X0, P.y - Y0, P.z - Z0];
  return (xs8_D0 = { X0, Y0, Z0, P, sx0: X0 * s0, sy0: Y0 * s0, sx1: 480, sy1: 130, vp: [960 + XS8_F * d[0] / d[2], 540 + XS8_F * d[1] / d[2]] });
}
function xs8_divePos(u) {   // sleigh origin in camera space at dive progress u (0 at 5.15, 1 at the climax, past 1 it shoots by the camera)
  // Depth closes at a steady ratio per second, so the team visibly grows from the moment it turns at the moon instead of
  // all at once at the end.
  const D = xs8_dive0(), q = clamp(u);
  const Z = u <= 1 ? D.Z0 * Math.pow(D.P.z / D.Z0, Math.pow(q, 1.12)) : D.P.z * Math.max(0.04, 1 - (u - 1) * 6);
  const over = Math.max(0, u - 1);   // x eases out and y eases in: it leaves the moon still heading right, then curves down at the camera
  const sx = mixv(D.sx0, D.sx1, 1 - (1 - q) * (1 - q)) + over * 1900, sy = mixv(D.sy0, D.sy1, Math.pow(q, 1.7)) + over * 900;
  return [sx * Z / XS8_F, sy * Z / XS8_F, Z];
}
function xs8_dive3(t) {   // sleigh origin + heading in camera space (null before the dive)
  const u = (t - XS8_T.back) / (XS8_T.boom - XS8_T.back); if (u < 0) return null;
  const [X, Y, Z] = xs8_divePos(u), a = xs8_divePos(Math.max(0, u - 0.02)), b = xs8_divePos(u + 0.02);
  const h = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...h) || 1;
  const side = 1 - eio(lin(u, 0, 0.18));   // still facing right as the turn starts
  const hh = [h[0] / n + side * 2, h[1] / n, h[2] / n], m = Math.hypot(...hh);
  return { X, Y, Z, h: hh.map((v) => v / m), u };
}
function xs8_proj(X, Y, Z) { const s = XS8_F / Z; return [960 + X * s, 540 + Y * s, s]; }
function xs8_diveParts(t) {   // parts far to near: { kind, x, y, s, rot, fk, f }
  const R3 = xs8_dive3(t); if (!R3) return [];
  const out = [], [hx, hy, hz] = R3.h, fr = Math.floor(t * 2.6 * 6);
  for (const [kind, ox, oy, fo] of XS8_PARTS) {
    const X = R3.X + hx * ox, Y = R3.Y + hy * ox + oy, Z = R3.Z + hz * ox; if (Z < 70) continue;
    const [x, y, s0] = xs8_proj(X, Y, Z), Z2 = Z + hz * 40; if (Z2 < 60) continue;
    const s = s0 > 3.3 ? 3.3 + (s0 - 3.3) * 0.3 : s0;   // past this size a part sweeps out of frame instead of swallowing it, so the close-up stays a whole reindeer
    const [x2, y2] = xs8_proj(X + hx * 40, Y + hy * 40, Z2), L = Math.hypot(x2 - x, y2 - y);
    out.push({ kind, x, y, s, Z, a: 1 - lin(s0, 4.6, 6.4), rot: clamp(Math.atan2(y2 - y, x2 - x), -0.25, 0.8), fk: clamp(L / (40 * s0), kind === 'l' ? 0.78 : kind === 'p' ? 0.62 : 0.5, 1), f: (fr + fo) % 6 });   // the lead pair keeps most of its profile: head, muzzle and antlers stay readable up close
  }
  return out.sort((a, b) => b.Z - a.Z);
}
function xs8_drawPart(ctx, q, a) {
  const B = XS8_PB[q.kind === 's' ? 's' : 'p'], K = XS8_PK, p = XS8_PP, c = xs8_part(q.kind === 's' ? 's' : q.kind, q.kind === 's' ? 0 : q.f);
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.scale(q.s * q.fk / K, q.s / K); ctx.drawImage(c, -(p - B.x0) * K, -(p - B.y0) * K); ctx.restore();
}
function xs8_diveTrail(ctx, t) {   // stardust and snow crystals left behind in space: they stay where they were dropped, so they stream back to the moon
  const T = XS8_T, dt = 0.011, base = Math.floor(t / dt), cr = xs8_crystal();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 110; k++) {
    const id = base - k, te = id * dt, age = t - te; if (te < T.back || te > T.boom + 0.06 || age < 0 || age > 1.1) continue;
    const R3 = xs8_dive3(te); if (!R3 || R3.Z < 120) continue;
    const [hx, hy, hz] = R3.h, bx = R3.X - hx * 130, by = R3.Y - hy * 130 + 46, bz = R3.Z - hz * 130; if (bz < 90) continue;
    const [x0, y0, s] = xs8_proj(bx, by, bz), q = age / 1.1, an = R(id, 911) * 6.283, spr = (26 + R(id, 912) * 70) * age * Math.max(0.4, s);
    const x = x0 + Math.cos(an) * spr, y = y0 + Math.sin(an) * spr * 0.7 + age * age * 60 * Math.max(0.4, s), a = Math.pow(1 - q, 1.4);
    if (id % 4 === 0) { const z = (14 + R(id, 913) * 22) * Math.max(0.35, s) * (1 - q * 0.4); ctx.globalAlpha = a * 0.9; ctx.save(); ctx.translate(x, y); ctx.rotate(age * 4 * (id % 8 ? 1 : -1)); ctx.drawImage(cr, -z / 2, -z / 2, z, z); ctx.restore(); continue; }
    const z = (5 + R(id, 914) * 12) * Math.max(0.4, s * 1.4) * (1 - q * 0.5);
    ctx.globalAlpha = a; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - z, y - z, z * 2, z * 2);
    if (id % 6 === 1) star4(ctx, x, y, z * 1.6, '#fff3c4', a * 0.9);
  }
  ctx.restore();
}
function xs8_dive(ctx, t) {
  const T = XS8_T; if (t < T.back || t > T.boom + 0.16) return;
  const D = xs8_dive0(), R3 = xs8_dive3(t), u = R3 ? R3.u : 1;
  alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    xs8_streaks(ctx, t, D.vp[0], D.vp[1], lin(t, 5.55, 5.95) * (1 - lin(t, T.boom, T.boom + 0.12)) * (0.6 + 0.4 * u));
    xs8_diveTrail(ctx, t);
    if (t < T.back + 0.35) { const [x, y] = xs8_proj(R3.X, R3.Y, R3.Z), q = lin(t, T.back, T.back + 0.35); star4(ctx, x + 60, y - 10, 30 + 90 * eo(q), '#fff6dc', Math.sin(q * Math.PI)); }   // the turn: a glint on the long whoosh
  });
  const parts = xs8_diveParts(t);
  const front = (q, lx, ly) => { const c = Math.cos(q.rot), s = Math.sin(q.rot), X = lx * q.s * q.fk, Y = ly * q.s; return [q.x + X * c - Y * s, q.y + X * s + Y * c]; };
  // The team changes shape in perspective. Keep a single selectable box even while
  // its parts pass the camera one by one and only the afterimages remain.
  let left = 0, right = W, top = 0, bottom = H;
  if (window.alertPiecePainter) {
    const visible = parts.length ? parts : xs8_diveParts(t - 3 * 0.028);
    if (!visible.length) return;
    left = top = Infinity; right = bottom = -Infinity;
    for (const q of visible) {
      const box = XS8_PB[q.kind === 's' ? 's' : 'p'];
      for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) {
        const [px, py] = front(q, x, y);
        left = Math.min(left, px); right = Math.max(right, px);
        top = Math.min(top, py); bottom = Math.max(bottom, py);
      }
    }
  }
  alertPiece(ctx, 'sleigh', (left + right) / 2, (top + bottom) / 2, right - left, bottom - top, () => {
    if (u > 0.55) for (const k of [3, 2, 1]) for (const q of xs8_diveParts(t - k * 0.028)) xs8_drawPart(ctx, q, 0.13 * lin(u, 0.55, 0.8));   // afterimages
    const sl = parts.find((q) => q.kind === 's'), pr = parts.filter((q) => q.kind !== 's');
    if (sl && pr.length) {   // reins from the sleigh to each pair, on the far side of the near parts
      ctx.save(); ctx.strokeStyle = '#d7ad62'; ctx.lineCap = 'round'; ctx.globalAlpha *= 0.9;
      let [ax, ay] = front(sl, 76, -20);
      for (const q of pr.slice().sort((a, b) => b.Z - a.Z)) { const [bx, by] = front(q, 44, -24); ctx.globalAlpha = 0.9 * Math.min(sl.a, q.a); ctx.lineWidth = Math.max(1.5, 2.2 * Math.min(sl.s, q.s)); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); [ax, ay] = front(q, 50, -20); }
      ctx.restore();
    }
    for (const q of parts) xs8_drawPart(ctx, q, q.a);   // a part leaving the frame fades on its way out
  });
}
function xs8_dust(ctx, t, t0, t1, o = {}) {   // gold stardust: one grain every dt seconds from the sleigh tail, drifting down, shrinking, fading
  const dt = o.dt ?? 0.016, n = o.n ?? 80, life = o.life ?? 1.3, base = Math.floor(t / dt);
  if (t >= t0 && t <= t1 + life) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < n; k++) {
      const id = base - k, te = id * dt, age = t - te; if (te < t0 || te > t1 || age > life || age < 0) continue;
      const S = o.at ? o.at(te) : xs8_at(te); if (!S) continue;
      const [ex, ey] = xs8_off(S, -300 + R(id, 902) * 60, 96 + R(id, 903) * 18), sp = S.s * 2, q = age / life;
      const x = ex + (R(id, 904) - 0.5) * 40 * sp + Math.sin(age * 3 + id) * 14 * age, y = ey + age * (22 + R(id, 905) * 46) + (R(id, 906) - 0.5) * 30 * sp;
      const a = Math.pow(1 - q, 1.5) * xs8_A, sz = (4 + R(id, 907) * 11) * (0.5 + sp) * (1 - q * 0.6);
      ctx.globalAlpha = a; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - sz, y - sz, sz * 2, sz * 2);
      if (id % 7 === 0) star4(ctx, x, y, sz * 1.5, '#fff3c4', a * 0.9);
      if (id % 4 === 0 && q < 0.5) { const g = sz * 4; ctx.globalAlpha = a * 0.12; ctx.drawImage(tintDot('#ffb860'), x - g, y - g, g * 2, g * 2); }
    }
    ctx.restore();
  });
}

// ---------- 禮物雨 ----------
const XS8_GIFTS = (() => {
  const out = [{ i: 0, td: 1.42, tl: XS8_T.land, lx: 700, ly: 1012, h: 230, v: 1, spin: 0, hero: true }];
  for (let i = 1; i < 18; i++) { const z = Math.pow(R(i, 971), 1.3), td = 1.36 + i * 0.055; out.push({ i, td, tl: Math.min(3.95, td + 1.15 + R(i, 972) * 0.75), lx: 360 + R(i, 973) * 1560, ly: 822 + z * 136, h: 24 + z * 46, v: i % 3, spin: (R(i, 974) - 0.5) * 2 }); }
  return out.sort((a, b) => a.ly - b.ly);
})();
function xs8_gift(v) {   // three colours: original mint, red box with green bow, blue box with gold bow
  const im = XS8_IMG.gift; if (!im) return null;
  return xs8_cv('gift' + v, im.width, im.height, (x) => { x.filter = ['none', 'hue-rotate(205deg) saturate(1.3)', 'hue-rotate(60deg) saturate(1.1)'][v]; x.drawImage(im, 0, 0); });
}
function xs8_giftAt(G, t) {   // 回傳 [x, 底部 y, 高, 旋轉]
  const q = lin(t, G.td, G.tl), S = xs8_at(G.td), [dx, dy] = S ? xs8_off(S, -291, -5) : [XS8_MOON.x, XS8_MOON.y];
  const x = mixv(dx, G.lx, eio(q)) + Math.sin(q * 7 + G.i) * 26 * (1 - q), y = mixv(dy, G.ly, Math.pow(q, 1.3));
  const h = G.hero ? mixv(18, G.h, q * q * q) : mixv(G.h * 0.35, G.h, q), rot = G.hero ? Math.sin(q * 5) * 0.4 * (1 - q) : G.spin * (1 - q) * Math.sin(q * 6 + G.i);
  return [x, y, h, rot];
}
function xs8_gifts(ctx, t) {
  const T = XS8_T;
  for (const G of XS8_GIFTS) {
    if (t < G.td) continue;
    const img = xs8_gift(G.v); if (!img) continue;
    if (G.hero && t > T.card + 0.22) continue;
    const landed = t >= G.tl, [x, y, h, rot] = xs8_giftAt(G, t), tb = t - G.tl, w = h * img.width / img.height;
    alertPiece(ctx, 'gift', x, y - h / 2, w, h, () => {
      if (!landed) {   // 落下中：後面拖一點星光
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (let k = 1; k <= 4; k++) { const [px, py, ph] = xs8_giftAt(G, t - k * 0.05); const s = ph * 0.5 * (1 - k / 5); ctx.globalAlpha = 0.45 * (1 - k / 5) * xs8_A; ctx.drawImage(tintDot('#ffe1a0'), px - s, py - ph / 2 - s, s * 2, s * 2); }
        ctx.restore();
      }
      const hop = landed ? Math.abs(Math.sin(tb * 10)) * Math.exp(-tb * 6) * h * 0.18 : 0, sq = landed ? 1 - 0.14 * Math.exp(-tb * 14) : 1;
      let a = 1, sc = 1;
      if (G.hero && t > T.card) { const k = lin(t, T.card, T.card + 0.22); a = 1 - k; sc = 1 + k * 0.25; }
      const near = landed ? 1 : lin(lin(t, G.td, G.tl), 0.8, 1);
      if (near > 0) { ctx.save(); ctx.globalAlpha *= 0.35 * near * a; ctx.fillStyle = '#20245e'; ctx.beginPath(); ctx.ellipse(x, y, w * 0.55, h * 0.09, 0, 0, 7); ctx.fill(); ctx.restore(); }
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= (0.28 + 0.1 * Math.sin(t * 3 + G.i)) * a + (G.hero && t > T.card - 0.08 ? 0.6 * Math.sin(Math.PI * lin(t, T.card - 0.08, T.card + 0.22)) : 0);
      ctx.drawImage(tintDot('#ffd890'), x - h * 0.9, y - h * 0.5 - h * 0.9, h * 1.8, h * 1.8); ctx.restore();
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y - hop); ctx.rotate(rot); ctx.scale(sc / sq, sc * sq); ctx.drawImage(img, -w / 2, -h, w, h); ctx.restore();
      if (landed && tb < 0.8) {   // snow puff on landing
        const n = G.hero ? 34 : 9, big = G.hero ? 2.4 : 1;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < n; i++) { const an = Math.PI + R(i + G.i * 50, 975) * Math.PI, d = (0.4 + R(i, 976)) * h * 0.9 * big * eo(tb / 0.8), s = (6 + R(i, 977) * 12) * (h / 60) * (G.hero ? 0.7 : 1);
          ctx.globalAlpha = (1 - tb / 0.8) * 0.75 * xs8_A; ctx.drawImage(tintDot('#f2f5ff'), x + Math.cos(an) * d * 1.4 - s, y + Math.sin(an) * d * 0.45 - s + tb * tb * 60, s * 2, s * 2); }
        ctx.restore();
      }
    });
  }
  if (t >= T.land) ringBurst(ctx, 700, 1012, t - T.land, { r0: 60, r1: 620, sq: 0.18, w: 26, dur: 0.6, col: '#f6f2ff' });
}

// ---------- 留言卡（禮物打開變成的卡片） ----------
function xs8_holly(x, px, py, rot, s) {   // holly leaves + berries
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
function xs8_cardBg() {
  const C = XS8_CARD, pad = 90;
  return xs8_cv('card', C.w + pad * 2, C.h + pad * 2, (x) => {
    x.translate(pad, pad); const w = C.w, h = C.h;
    x.save(); x.shadowColor = 'rgba(6,4,30,0.62)'; x.shadowBlur = 46; x.shadowOffsetY = 16;
    let gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.3, '#e3ae58'); gr.addColorStop(0.55, '#fff0c6'); gr.addColorStop(0.8, '#d69c48'); gr.addColorStop(1, '#f6d58e');
    x.fillStyle = gr; x.beginPath(); x.roundRect(0, 0, w, h, 38); x.fill(); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fffcf4'); gr.addColorStop(1, '#f6e8d0');
    x.fillStyle = gr; x.beginPath(); x.roundRect(10, 10, w - 20, h - 20, 30); x.fill();
    x.save(); x.beginPath(); x.roundRect(10, 10, w - 20, h - 20, 30); x.clip();
    x.strokeStyle = 'rgba(214,186,150,0.2)'; x.lineWidth = 2; x.lineCap = 'round';
    for (let i = 0; i < 28; i++) { const px = 40 + R(i, 921) * (w - 80), py = 40 + R(i, 922) * (h - 80), r = 9 + R(i, 923) * 15; x.beginPath(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + R(i, 924); x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r); x.lineTo(px - Math.cos(a) * r, py - Math.sin(a) * r); } x.stroke(); }
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.16, 'rgba(255,255,255,0)'); gr.addColorStop(0.84, 'rgba(150,100,60,0)'); gr.addColorStop(1, 'rgba(150,100,60,0.14)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.restore();
    x.strokeStyle = 'rgba(196,64,86,0.55)'; x.lineWidth = 3; x.lineCap = 'round'; x.setLineDash([1, 10]); x.beginPath(); x.roundRect(26, 26, w - 52, h - 52, 22); x.stroke(); x.setLineDash([]);
    xs8_holly(x, w - 46, h - 40, -0.4, 0.95); xs8_holly(x, 44, h - 38, 0.2, 0.75);
    if (XS8_IMG.orn) { x.save(); x.translate(w - 30, 20); x.rotate(0.22); x.drawImage(XS8_IMG.orn, -62, -70, 124, 141); x.restore(); }
  });
}
function xs8_ribbon(ctx, cx, cy, ok) {   // 名字緞帶：長度跟著名字，太長就縮字
  ctx.save(); ctx.font = nwFont(56); const nw = ctx.measureText(P.name).width, bw = clamp(nw + 150, 460, 940), bh = 82;
  alertPiece(ctx, 'ribbon', cx, cy, bw + 140, bh, () => {
    for (const d of [-1, 1]) {
      const ex = cx + d * bw / 2;
      ctx.fillStyle = '#8e1b36'; ctx.beginPath(); ctx.moveTo(ex - d * 30, cy - 26); ctx.lineTo(ex + d * 70, cy - 18); ctx.lineTo(ex + d * 46, cy + 10); ctx.lineTo(ex + d * 70, cy + 40); ctx.lineTo(ex - d * 30, cy + 36); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5c0e22'; ctx.beginPath(); ctx.moveTo(ex - d * 2, cy + bh / 2 - 6); ctx.lineTo(ex - d * 26, cy + bh / 2 - 6); ctx.lineTo(ex - d * 26, cy + 40); ctx.closePath(); ctx.fill();
    }
    const x0 = cx - bw / 2, band = () => { ctx.beginPath(); ctx.moveTo(x0, cy - bh / 2 + 5); ctx.quadraticCurveTo(cx, cy - bh / 2 - 7, x0 + bw, cy - bh / 2 + 5); ctx.lineTo(x0 + bw, cy + bh / 2 + 3); ctx.quadraticCurveTo(cx, cy + bh / 2 - 9, x0, cy + bh / 2 + 3); ctx.closePath(); };
    let gr = ctx.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2); gr.addColorStop(0, '#f6697f'); gr.addColorStop(0.45, '#d23656'); gr.addColorStop(1, '#a11f3f');
    ctx.save(); ctx.shadowColor = 'rgba(40,0,20,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; band(); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
    ctx.save(); band(); ctx.clip(); gr = ctx.createLinearGradient(0, cy - bh / 2, 0, cy); gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0, cy - bh / 2 - 10, bw, bh / 2 + 10); ctx.restore();
    ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0 + 4, cy - bh / 2 + 12); ctx.quadraticCurveTo(cx, cy - bh / 2, x0 + bw - 4, cy - bh / 2 + 12); ctx.moveTo(x0 + 4, cy + bh / 2 - 4); ctx.quadraticCurveTo(cx, cy + bh / 2 - 16, x0 + bw - 4, cy + bh / 2 - 4); ctx.stroke();
  });
  alertPiece(ctx, 'byline', cx, cy, bw - 120, 64, () => {
    ctx.shadowColor = 'rgba(90,0,24,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    nwFitDraw(ctx, P.name, P.name, cx, cy, bw - 120, nwFont(56), '#fff8ea', 'center', ok ? 'name' : null);
  });
  ctx.restore();
}
function xs8_card(ctx, t, k, rev, ok) {
  const C = XS8_CARD, bg = xs8_cardBg(), s = k < 1 ? 0.15 + 0.85 * eback(k, 1.5) : 1, y = mixv(900, C.y, eo(k));
  ctx.save(); ctx.translate(C.x, y); ctx.rotate((1 - eo(k)) * -0.14); ctx.scale(s, s); ctx.translate(-C.x, -C.y);
  alertPiece(ctx, 'plate', C.x, C.y, C.w, C.h, () => ctx.drawImage(bg, C.x - bg.width / 2, C.y - bg.height / 2));
  const fam = nwFont(24).split('px ')[1];
  alertPiece(ctx, 'message', C.x, C.y + 32, C.w - 130, C.h - 124, () => {
    if (P.msg) drawMsg(ctx, P.msg, C.x, C.y + 32, C.w - 130, C.h - 124, { max: 58, min: 26, fill: '#4a2232', fam, reveal: rev, box: ok });
    else { ctx.save(); ctx.globalAlpha *= clamp(rev / 6); nwFitDraw(ctx, LX('thanks'), LX('thanks'), C.x, C.y + 26, C.w - 200, nwFont(78), '#4a2232', 'center', ok && rev >= 6 ? 'msg' : null); ctx.restore(); }
    if (P.msg && rev < msgLen() && Math.floor(t * 4) % 2) { ctx.fillStyle = 'rgba(74,34,50,0.6)'; ctx.fillRect(C.x + C.w / 2 - 84, C.y + C.h / 2 - 70, 18, 34); }
  });
  xs8_ribbon(ctx, C.x, C.y - C.h / 2 + 4, ok);
  alertPiece(ctx, 'accent', C.x, C.y, C.w, C.h, () => {
    for (let i = 0; i < 4; i++) { const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI); star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 8 + sp * 16, '#fff6d0', sp * ctx.globalAlpha); }
  });
  ctx.restore();
}

// ---------- Santa hat for the character ----------
function xs8_hat() {   // 以角色高 1000 為準畫好，貼的時候縮放；白色外框跟角色描邊一致
  return xs8_cv('hat', 330, 230, (x) => {
    x.translate(132, 156);
    const cone = () => { x.beginPath(); x.moveTo(-80, -4); x.bezierCurveTo(-78, -66, -34, -116, 24, -122); x.bezierCurveTo(70, -126, 110, -100, 128, -56); x.bezierCurveTo(116, -62, 98, -76, 80, -80); x.bezierCurveTo(70, -56, 76, -28, 80, -4); x.closePath(); };
    const fur = (pad) => { for (let i = 0; i < 11; i++) { const bx = -84 + i * 16.8, by = Math.sin(i * 1.7) * 3, r = 17 + R(i, 931) * 5 + pad; x.moveTo(bx + r, by); x.arc(bx, by, r, 0, 7); } };
    x.fillStyle = '#ffffff'; x.strokeStyle = '#ffffff'; x.lineWidth = 12; x.lineJoin = 'round';
    cone(); x.fill(); x.stroke(); x.beginPath(); fur(6); x.fill(); x.beginPath(); x.arc(128, -54, 30, 0, 7); x.fill();
    let gr = x.createLinearGradient(-70, -120, 90, 0); gr.addColorStop(0, '#ff8c95'); gr.addColorStop(0.38, '#ea3a52'); gr.addColorStop(1, '#8e122d');
    cone(); x.fillStyle = gr; x.fill();
    x.save(); cone(); x.clip(); x.filter = 'blur(4px)'; x.globalAlpha = 0.5; x.strokeStyle = '#ffd6dc'; x.lineWidth = 9; x.beginPath(); x.moveTo(-66, -10); x.bezierCurveTo(-62, -60, -30, -98, 18, -108); x.stroke();
    x.globalAlpha = 0.45; x.fillStyle = '#5a0a1e'; x.beginPath(); x.ellipse(0, 4, 96, 22, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(96, -70, 24, 30, 0.6, 0, 7); x.fill(); x.restore();
    gr = x.createLinearGradient(0, -24, 0, 24); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#f1f2fa'); gr.addColorStop(1, '#c4c9e2');
    for (let i = 0; i < 11; i++) { const bx = -84 + i * 16.8, by = Math.sin(i * 1.7) * 3, r = 17 + R(i, 931) * 5, g2 = x.createRadialGradient(bx - r * 0.3, by - r * 0.45, 1, bx, by, r); g2.addColorStop(0, '#ffffff'); g2.addColorStop(0.65, '#f2f3fa'); g2.addColorStop(1, '#c9cee6'); x.fillStyle = g2; x.beginPath(); x.arc(bx, by, r, 0, 7); x.fill(); }
    gr = x.createRadialGradient(119, -64, 3, 128, -54, 26); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#eef0f8'); gr.addColorStop(1, '#c3c8e0'); x.fillStyle = gr; x.beginPath(); x.arc(128, -54, 24, 0, 7); x.fill();
  });
}
function xs8_hatOn(x, gx, gy, gh, rot) {   // put the hat above the face
  const [fx, fy] = facePos(gx, gy, gh), hx = fx + 0.004 * gh - gx, hy = fy - 0.094 * gh - gy, c = Math.cos(rot), s = Math.sin(rot), sc = gh / 1000;
  x.save(); x.translate(gx + hx * c - hy * s, gy + hx * s + hy * c); x.rotate(rot - 0.14); x.scale(sc, sc); x.drawImage(xs8_hat(), -132, -156); x.restore();
}
let xs8_gs = null;
function xs8_girlSprite() {   // outline + character + hat baked into one sprite; the outline alone is 26 full-size draws per frame
  const pal = PAL[CFG.pal] || PAL.gold, col = pal.edge[1], hat = GIRL.width === xs8_defW && GIRL.height === xs8_defH;
  if (xs8_gs && xs8_gs.img === GIRL && xs8_gs.col === col && xs8_gs.hat === hat) return xs8_gs;
  const gh = XS8_GIRL.h, w = GIRL.width * gh / GIRL.height, px = 70, top = 180, c = mk(Math.ceil(w + px * 2), Math.ceil(gh + top + 24)), x = c.getContext('2d'), cx = px + w / 2, cy = top + gh / 2;
  outlineV2(x, GIRL_SIL, cx, cy, gh, 0, col, Math.max(8, gh * 0.008)); outlineV2(x, GIRL_SIL, cx, cy, gh, 0, '#fff', Math.max(4, gh * 0.0035), 10);
  drawImg(x, GIRL, cx, cy, gh, 0);
  if (hat) xs8_hatOn(x, cx, cy, gh, 0);
  xs8_gs = { img: GIRL, col, hat, c, cx, cy, gh };
  return xs8_gs;
}
function xs8_girl(ctx, t, k, pk) {
  if (k <= 0 || !GIRL) return;
  const e = eo5(k), gh = XS8_GIRL.h * (1 + pk * 0.012), gx = XS8_GIRL.x + (1 - e) * 720 + Math.sin(t * 1.3) * 5, gy = H - gh / 2 + 70 + (1 - e) * 160 + Math.sin(t * 2.2) * 7, rot = 0.03 + Math.sin(t * 1.6) * 0.012 + (1 - e) * 0.12;
  alertPiece(ctx, 'figure', gx, gy, gh * GIRL.width / GIRL.height, gh, () => {
    if (k < 1) for (let i = 2; i >= 1; i--) drawImg(ctx, GIRL, gx + i * 90 * (1 - e), gy + i * 20 * (1 - e), gh, rot, 0.18 * (1 - k));
    if ((PAL[CFG.pal] || PAL.gold).rainbow || !GIRL_SIL) {   // 彩虹描邊會動，不能快取
      girlV2(ctx, gx, gy, gh, t, { rot, piece: false }); if (GIRL.width === xs8_defW && GIRL.height === xs8_defH) xs8_hatOn(ctx, gx, gy, gh, rot); return;
    }
    const S = xs8_girlSprite(), sc = gh / S.gh;
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(rot); ctx.scale(sc, sc); ctx.drawImage(S.c, -S.cx, -S.cy); ctx.restore();
    if (DBG.on) { const [fx, fy] = facePos(gx, gy, gh), r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
  });
}

// ---------- 特效 ----------
function xs8_rays() {
  return xs8_cv('rays', 1024, 1024, (x) => {
    x.translate(512, 512);
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * Math.PI * 2 + R(i, 951) * 0.1, w = 0.018 + R(i, 952) * 0.045, L = 360 + R(i, 953) * 150, gr = x.createRadialGradient(0, 0, 0, 0, 0, L);
      gr.addColorStop(0, 'rgba(255,238,196,0.9)'); gr.addColorStop(0.4, 'rgba(255,222,166,0.32)'); gr.addColorStop(1, 'rgba(255,210,150,0)');
      x.fillStyle = gr; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); x.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); x.closePath(); x.fill();
    }
  });
}
function xs8_crystal() {   // snow crystal (six arms with side branches)
  return xs8_cv('crys', 100, 100, (x) => {
    x.translate(50, 50); x.strokeStyle = '#ffffff'; x.lineCap = 'round'; x.shadowColor = 'rgba(190,220,255,0.95)'; x.shadowBlur = 8; x.lineWidth = 3.4; x.beginPath();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); x.moveTo(0, 0); x.lineTo(c * 38, s * 38); for (const [d, l] of [[15, 11], [26, 8]]) for (const sg of [-1, 1]) { const b = a + sg * 0.8; x.moveTo(c * d, s * d); x.lineTo(c * d + Math.cos(b) * l, s * d + Math.sin(b) * l); } }
    x.stroke(); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 0, 5, 0, 7); x.fill();
  });
}
function xs8_snow(ctx, t, near) {   // 飄雪：遠的小點、近的柔光雪片；near＝最前面的大片散景
  if (near) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) { const v = 150 + R(i, 1011) * 90, x = ((R(i, 1012) * 2200 + Math.sin(t * 0.6 + i) * 60 + t * 40) % 2200) - 140, y = ((R(i, 1013) * 1400 + t * v) % 1400) - 160, s = 18 + R(i, 1014) * 22; ctx.globalAlpha = (0.16 + R(i, 1015) * 0.16) * xs8_A; ctx.drawImage(tintDot('#eef3ff'), x - s, y - s, s * 2, s * 2); }
    ctx.restore(); return;
  }
  ctx.save(); ctx.fillStyle = '#f2f5ff'; ctx.globalAlpha = 0.75 * xs8_A; ctx.beginPath();
  for (let i = 0; i < 140; i++) { const v = 28 + R(i, 1021) * 34, x = ((R(i, 1022) * 2040 + Math.sin(t * 0.9 + i) * 18 + t * 14) % 2040) - 60, y = ((R(i, 1023) * 1140 + t * v) % 1140) - 30, r = 1 + R(i, 1024) * 1.6; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  ctx.fill(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) { const v = 70 + R(i, 1031) * 60, x = ((R(i, 1032) * 2080 + Math.sin(t * 1.2 + i) * 30 + t * 24) % 2080) - 80, y = ((R(i, 1033) * 1180 + t * v) % 1180) - 50, s = 4 + R(i, 1034) * 5; ctx.globalAlpha = (0.5 + R(i, 1035) * 0.4) * xs8_A; ctx.drawImage(tintDot('#f4f7ff'), x - s, y - s, s * 2, s * 2); }
  ctx.restore();
}
function xs8_twinkle(ctx, t) {   // 星空裡閃的星、偶爾一顆流星
  for (let i = 0; i < 26; i++) { const ph = (t * (0.35 + R(i, 941) * 0.5) + R(i, 942)) % 1, s = Math.sin(ph * Math.PI); if (s < 0.08) continue; star4(ctx, -200 + R(i, 943) * 2300, -180 + R(i, 944) * 760, 5 + s * (6 + R(i, 945) * 12), i % 4 ? '#ffffff' : '#ffe7b0', s * 0.85 * xs8_A); }
  for (let k = 0, t0 = 8.7; t0 < CFG.dur - 0.9; k++, t0 = 8.7 + k * 2.1 + R(k, 948) * 0.6) {   // a shooting star every couple of seconds while the last scene holds
    const x0 = 120 + R(k, 946) * 620, y0 = -20 + R(k, 947) * 80;
    const q = lin(t, t0, t0 + 0.75); if (q <= 0 || q >= 1) continue; const x = x0 + eo(q) * 560, y = y0 + eo(q) * 210, a = Math.sin(q * Math.PI);
    const gr = ctx.createLinearGradient(x - 220, y - 82, x, y); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, `rgba(255,250,232,${0.9 * a})`);
    ctx.save(); ctx.strokeStyle = gr; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 220, y - 82); ctx.lineTo(x, y); ctx.stroke(); ctx.restore(); star4(ctx, x, y, 12, '#ffffff', a);
  }
}
function xs8_glints(ctx, t) {   // glitter on the snow (mostly in the moonlight path)
  for (let i = 0; i < 40; i++) { const ph = (t * (0.45 + R(i, 981) * 0.6) + R(i, 982)) % 1, s = Math.sin(ph * Math.PI) - 0.3; if (s <= 0) continue; star4(ctx, XS8_MOON.x + (R(i, 983) - 0.5) * (i % 3 ? 640 : 2100), 840 + R(i, 984) * 230, 3 + s * 13, '#ffffff', s * 1.3 * xs8_A); }
}
function xs8_orbit(ctx, t, behind) {   // hold: tiny sleigh circling the moon (upper half of the orbit is behind it)
  const T = XS8_T; if (t < T.orbit) return;
  const th0 = (t - T.orbit) * 1.2 + 2.6, sn = Math.sin(th0); if ((sn < 0) !== behind) return;
  const at = (tt) => { const th = (tt - T.orbit) * 1.2 + 2.6, s2 = Math.sin(th); return { x: XS8_MOON.x + Math.cos(th) * 250, y: XS8_MOON.y + 24 + s2 * 60, s: 0.13 + 0.03 * s2, face: s2 > 0 ? -1 : 1, rot: -0.12 * Math.cos(th) * (s2 > 0 ? -1 : 1), ph: tt * 2.4 }; };
  const a = lin(t, T.orbit, T.orbit + 0.6) * (behind ? 0.7 : 1), S = at(t), turn = clamp(Math.abs(sn) * 5);
  xs8_dust(ctx, t, T.orbit, 99, { n: 30, dt: 0.03, life: 0.9, at });
  ctx.save(); ctx.translate(S.x, S.y); ctx.scale(Math.max(0.12, turn), 1); ctx.translate(-S.x, -S.y); xs8_teamAt(ctx, S, a); ctx.restore();
}
function xs8_streaks(ctx, t, cx, cy, a) {   // speed lines out of the moon during the dive
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const an = R(i, 991) * 6.283, d0 = 160 + ((R(i, 992) * 900 + t * 2400) % 1300), len = 60 + R(i, 993) * 220; ctx.globalAlpha = a * (0.25 + R(i, 994) * 0.5); ctx.strokeStyle = i % 3 ? '#fff4d8' : '#ffd88a'; ctx.lineWidth = 1.5 + R(i, 995) * 3; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * d0, cy + Math.sin(an) * d0 * 0.8); ctx.lineTo(cx + Math.cos(an) * (d0 + len), cy + Math.sin(an) * (d0 + len) * 0.8); ctx.stroke(); }
  ctx.restore();
}
function xs8_boom(ctx, t) {   // 高潮：星塵大爆發＋雪花結晶飛散＋彩帶插圖炸開
  const q = t - XS8_T.boom; if (q < 0 || q > 3.4) return;
  const cx = 1100, cy = 450;
  if (XS8_IMG.cele && q < 1.25) alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    const k = eo(lin(q, 0, 1.2)), s = 0.9 + 2.1 * k, im = XS8_IMG.cele; ctx.save(); ctx.globalAlpha *= 0.85 * (1 - lin(q, 0.2, 1.2)); ctx.translate(cx - 60, cy + 20); ctx.rotate(k * 0.2); ctx.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); ctx.restore();
  });
  ringBurst(ctx, cx, cy, q, { r0: 80, r1: 1500, sq: 0.6, w: 46, dur: 0.6, col: '#fff1c8' }); ringBurst(ctx, cx, cy, q - 0.12, { r0: 60, r1: 1200, sq: 0.62, w: 20, dur: 0.7, col: '#cfe2ff' });
  alertPiece(ctx, 'confetti', CX, CY, W, H, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 160; i++) {
      const life = 1.5 + R(i, 963) * 1.9; if (q > life) continue;
      const a = R(i, 961) * 6.283, v = 500 + R(i, 962) * 1500, k = (1 - Math.exp(-q * 3.2)) / 3.2, x = cx + Math.cos(a) * v * k * 1.3 + Math.sin(q * 2 + i) * 14 * q, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 70;
      const al = Math.pow(1 - q / life, 1.3), s = (6 + R(i, 964) * 16) * (1 - q / life * 0.5);
      ctx.globalAlpha = al; ctx.drawImage(tintDot(['#ffe6a0', '#ffffff', '#cfe3ff', '#ffc070'][i % 4]), x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  });
  if (q < 3.2) alertPiece(ctx, 'flakes', CX, CY, W, H, () => {
    const cr = xs8_crystal();
    for (let i = 0; i < 26; i++) {
      const life = 1.8 + R(i, 1041) * 1.4; if (q > life) continue;
      const a = R(i, 1042) * 6.283, v = 700 + R(i, 1043) * 1300, k = (1 - Math.exp(-q * 2.6)) / 2.6, x = cx + Math.cos(a) * v * k * 1.25, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 50, s = (26 + R(i, 1044) * 46) * (1 - q / life * 0.3);
      ctx.save(); ctx.globalAlpha *= Math.pow(1 - q / life, 1.2) * 0.95; ctx.translate(x, y); ctx.rotate(q * (2 + R(i, 1045) * 3) * (i % 2 ? 1 : -1)); ctx.drawImage(cr, -s / 2, -s / 2, s, s); ctx.restore();
    }
  });
}
function xs8_gather(ctx, t) {   // before the amount: stardust spirals into the amount position
  const q = lin(t, 6.5, XS8_T.amt); if (q <= 0 || q >= 1) return; const A = XS8_AMT;
  alertPiece(ctx, 'confetti', A.x, A.y, 980, 440, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) { const st = R(i, 1001) * 0.35, k = clamp((q - st) / (1 - st)); if (k <= 0) continue; const e = eio(k), an = R(i, 1002) * 6.283 + e * 3.4, r = (1 - e) * (360 + R(i, 1003) * 420), s = 5 + R(i, 1004) * 10;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 + 0.1; ctx.drawImage(tintDot(i % 3 ? '#ffd877' : '#ffffff'), A.x + Math.cos(an) * r * 1.4 - s, A.y + Math.sin(an) * r * 0.55 - s, s * 2, s * 2); }
    ctx.globalAlpha = q * 0.55; ctx.drawImage(tintDot('#ffcf66'), A.x - 340 * q, A.y - 130 * q, 680 * q, 260 * q);
    ctx.restore();
  });
}
function xs8_amount(ctx, t, pk) {
  const T = XS8_T, k = lin(t, T.amt, T.amt + 0.16); if (k <= 0) return; const A = XS8_AMT;
  alertPiece(ctx, 'effect', A.x, A.y, 1040, 300, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.35 + 0.08 * Math.sin(t * 2.6) + 0.5 * Math.exp(-(t - T.amt) * 3); ctx.drawImage(tintDot('#ffc85a'), A.x - 520, A.y - 150, 1040, 300); ctx.restore();
  });
  const gold = ctx.createLinearGradient(0, -72, 0, 72); gold.addColorStop(0, '#fffdf0'); gold.addColorStop(0.42, '#ffe589'); gold.addColorStop(0.72, '#ffb52e'); gold.addColorStop(1, '#e27a12');
  wordV2(ctx, P.amountText, A.x, A.y, k, { piece: 'amount', s: 0.92, maxW: 1080, rot: -0.03, fill: gold, stroke: '#3c0d1e', depth: 9, big: 2.5, beat: pk * 0.04 });
  ringBurst(ctx, A.x, A.y, t - T.amt, { r0: 60, r1: 900, sq: 0.36, w: 30, dur: 0.55, col: '#ffe9a8' });
  shardsV2(ctx, A.x, A.y, t - T.amt - 0.02, 30);
}

// ---------- 整支演出 ----------
function xs8_scene(ctx, t) {
  const T = XS8_T, B = T.boom, M = XS8_MOON, n = msgLen() || 6;
  xs8_A = eo(lin(t, 0, 0.35));
  if (t > 2.9 && t < 6.2 && GIRL && GIRL_SIL && !(PAL[CFG.pal] || PAL.gold).rainbow) xs8_girlSprite();   // build it in a calm stretch, not on the climax frame
  const pk = decay(t, [[B, 1], [T.amt, 0.5]], 8), land = t >= T.land ? Math.exp(-(t - T.land) * 9) : 0, cam = xs8_cam(t);
  ctx.save(); ctx.globalAlpha = xs8_A;
  alertPiece(ctx, 'backdrop', CX, CY, W, H, () => ctx.drawImage(xs8_sky(), 0, 0));
  ctx.save(); shakeAt(ctx, t, land * 20 + pk * 28 + (t < T.boom ? 9 * Math.pow(lin(t, 5.7, T.boom), 2) : 0));
  // world: stars (parallax), moon, clouds, mountains, hills + village, field, gifts, sleigh, near trees
  alertPiece(ctx, 'star', CX, CY, W, H, () => {
    ctx.save(); xs8_camOn(ctx, cam, 0.55); ctx.drawImage(xs8_stars(), XS8_SX, XS8_SY); xs8_twinkle(ctx, t); ctx.restore();
  });
  ctx.save(); xs8_camOn(ctx, cam, 1);
  xs8_orbit(ctx, t, true);
  alertPiece(ctx, 'item', M.x, M.y, M.r * 2, M.r * 2, () => {
    ctx.drawImage(xs8_moon(), M.x - 700, M.y - 700);
    const mp = decay(t, [[T.bell, 0.8], [T.back, 0.5], [B, 1]], 3) + 0.08 * Math.sin(t * 1.7);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= clamp(0.12 + mp * 0.4); ctx.drawImage(tintDot('#fff0d0'), M.x - 420, M.y - 420, 840, 840);
    const ra = (t >= B ? 0.7 * Math.exp(-(t - B) * 1.4) + 0.13 : 0.3 * lin(t, 5.6, B)) * xs8_A;
    if (ra > 0) { ctx.globalAlpha = ra; ctx.translate(M.x, M.y); ctx.rotate(t * 0.06); ctx.drawImage(xs8_rays(), -1330, -1330, 2660, 2660); }
    ctx.restore();
    if (t >= T.bell - 0.05 && t < T.bell + 0.9) { const q = lin(t, T.bell - 0.05, T.bell + 0.9), a = Math.sin(q * Math.PI) * xs8_A; star4(ctx, M.x - 40, M.y - 10, 60 + 160 * eo(q), '#fffaf0', a * 0.9); }
  });
  alertPiece(ctx, 'backdrop', CX, 270, W, 400, () => {
    for (const [v, y, sp, x0] of [[0, 330, 14, 380], [1, 175, -9, 1180]]) { ctx.save(); ctx.globalAlpha *= 0.9; ctx.drawImage(xs8_cloud(v), x0 + t * sp, y - 120); ctx.restore(); }
  });
  xs8_orbit(ctx, t, false);
  alertPiece(ctx, 'backdrop', CX, 780, W, 600, () => {
    ctx.drawImage(xs8_mount(), XS8_LX, 480); ctx.drawImage(xs8_hills(), XS8_LX, 680);
  });
  alertPiece(ctx, 'lights', CX, 810, W, 320, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [i, h] of XS8_HOUSES.entries()) { ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * (2 + i) + i * 2)) * xs8_A; ctx.drawImage(tintDot('#ffb860'), h.x - 34 * h.s, h.y - 46 * h.s, 68 * h.s, 52 * h.s); } ctx.restore();
  });
  alertPiece(ctx, 'backdrop', CX, 940, W, 280, () => ctx.drawImage(xs8_field(), XS8_LX, 800));
  alertPiece(ctx, 'effect', CX, 940, W, 280, () => xs8_glints(ctx, t));
  const t1 = xs8_tree(1); if (t1) { for (const [x, y, h] of [[250, 1046, 430], [1700, 1040, 400]]) alertPiece(ctx, 'tree', x, y - h / 2, h * 2 / 3, h, () => ctx.drawImage(t1, x - h / 3, y - h, h * 2 / 3, h)); }
  xs8_gifts(ctx, t);
  if (t < T.back) { xs8_dust(ctx, t, T.enter, T.back); const S = xs8_at(t); if (S) xs8_teamAt(ctx, S, t < T.ret + 0.2 && t > T.ret ? lin(t, T.ret, T.ret + 0.2) : 1); }
  const t0 = xs8_tree(0); if (t0) { for (const [x, y, h] of [[40, 1130, 800], [1890, 1140, 860]]) alertPiece(ctx, 'tree', x, y - h / 2, h * 2 / 3, h, () => ctx.drawImage(t0, x - h / 3, y - h, h * 2 / 3, h)); }
  ctx.restore();
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xs8_snow(ctx, t, false));
  // screen layer: climax burst (behind the card), card, diving sleigh, title, amount, character
  xs8_boom(ctx, t);
  const ck = lin(t, T.card, T.card + 0.46);
  if (ck > 0) { ctx.save(); const s = 1 + pk * 0.015; ctx.translate(XS8_CARD.x, XS8_CARD.y); ctx.scale(s, s); ctx.translate(-XS8_CARD.x, -XS8_CARD.y); xs8_card(ctx, t, ck, n * lin(t, T.type0, T.type1), ck >= 1 && t >= T.type1); ctx.restore(); }
  if (t >= T.back) { ctx.save(); xs8_camOn(ctx, cam, 1); xs8_dust(ctx, t, T.enter, T.back); ctx.restore(); }   // the climb's dust fading out
  xs8_dive(ctx, t);
  if (t >= T.title - 0.05) alertPiece(ctx, 'effect', XS8_TITLE.x, XS8_TITLE.y, 1060, 210, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.3 + 0.08 * Math.sin(t * 3); ctx.drawImage(tintDot('#ff8aa0'), XS8_TITLE.x - 600, XS8_TITLE.y - 170, 1200, 340); ctx.restore();
  });
  heroTitle(ctx, t, XS8_TITLE.x, XS8_TITLE.y, lin(t, T.title, T.title + 0.2), { maxW: 1060, s: 1.02, rot: -0.035, depth: 16, pk: pk + 0.12 + 0.12 * Math.sin(t * 3.1), ext: ['#5a1020', '#7c1a30'] });
  if (t >= T.title) ringBurst(ctx, XS8_TITLE.x, XS8_TITLE.y, t - T.title - 0.1, { r0: 100, r1: 1100, sq: 0.4, w: 34, dur: 0.5, col: '#ffd6de' });
  xs8_gather(ctx, t); xs8_amount(ctx, t, pk);
  xs8_girl(ctx, t, lin(t, T.girl, T.girl + 0.55), pk);
  alertPiece(ctx, 'snow', CX, CY, W, H, () => xs8_snow(ctx, t, true));
  ctx.restore();
  if (t >= B && t < B + 0.5) alertPiece(ctx, 'effect', CX, CY, W, H, () => {
    flash(ctx, (1 - lin(t, B, B + 0.14)) * 0.9, '#fffaf0'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; flash(ctx, (1 - lin(t, B, B + 0.5)) * 0.25, '#ffd9a0'); ctx.restore();
  });
  if (t >= T.amt && t < T.amt + 0.15) alertPiece(ctx, 'effect', CX, CY, W, H, () => flash(ctx, (1 - lin(t, T.amt, T.amt + 0.15)) * 0.2, '#fff3c8'));
  ctx.restore();
}
function xs8_d4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xs8_scene }); }
VARS.d4[8] = { name: '\u8056誕雪\u6a47', fn: xs8_d4, dur: XS8_T.dur, hold: true, holdAudio: { cut: 7.68, beat: 0.378, loopAt: 7.56, unit: 16 } };   // holdAudio: see tools/alert-show/synthesize-xmas.py HOLD
