
// ======================= 斗內 d5・主題 7「傳說寶箱」（2026-11-26） =======================
// 像素風冒險地圖（原創，不模仿任何遊戲）：世界畫在 320×180 的小畫布上、放大 6 倍不平滑，就是一格一格的像素。
// 角色縮成像素小人走到寶箱旁；對話框打字機：「某某發現了傳說寶箱！」→ 角色說的話＝留言；
// 寶箱發光震動、稀有度光柱一路升級（白→綠→藍→紫→金）→ 打開：光柱衝天、金幣寶石噴出、金額浮在寶箱上、
// 對話框「某某獲得了 NT$5,000！」、右上道具說明視窗放留言、左上像素標題。
const PX_T = { walk0: 0.35, walk1: 1.9, p1: 0.55, p1e: 1.45, p2: 1.95, p2t0: 2.1, p2t1: 4.6, shake: 4.85, boom: 6.4, p3t0: 6.75, p3t1: 7.6, item: 7.0, dur: 13.0 };
const PX_S = 6, PX_LW = 320, PX_LH = 180, PX_CHEST = [160, 96], PX_HERO = [[34, 168], [130, 100]];
const PX_RARE = ['#d6dde4', '#4ade80', '#4aa8ff', '#c07aff', '#ffd23a'];
let _pxMap = null, _pxLo = null, _pxHero = null, _pxHeroSrc = null;   // 換角色圖時像素小人要重做
const _pxTxt = new Map();
function pxMap() {   // 靜態地圖（草地、小路、池塘、樹、花）只畫一次
  if (_pxMap) return _pxMap; const c = mk(PX_LW, PX_LH), x = c.getContext('2d');
  for (let ty = 0; ty < PX_LH; ty += 8) for (let tx = 0; tx < PX_LW; tx += 8) { x.fillStyle = R(tx * 7 + ty, 221) < 0.5 ? '#5ab544' : '#50aa3c'; x.fillRect(tx, ty, 8, 8); }
  for (let i = 0; i < 420; i++) { x.fillStyle = i % 3 ? '#3f9030' : '#6cc456'; x.fillRect(Math.floor(R(i, 222) * PX_LW), Math.floor(R(i, 223) * PX_LH), 1, i % 3 ? 2 : 1); }
  x.lineCap = 'round'; x.strokeStyle = '#b8955a'; x.lineWidth = 17; x.beginPath(); x.moveTo(-10, 178); x.quadraticCurveTo(70, 160, 150, 104); x.lineTo(200, 96); x.stroke();
  x.strokeStyle = '#d8b878'; x.lineWidth = 13; x.stroke();
  for (let i = 0; i < 60; i++) { x.fillStyle = '#c4a165'; const u = R(i, 224); x.fillRect(Math.floor(-10 + u * 200 + (R(i, 225) - 0.5) * 8), Math.floor(178 - u * 80 + (R(i, 226) - 0.5) * 6), 1, 1); }
  x.fillStyle = '#7ab8ff'; x.beginPath(); x.ellipse(272, 34, 52, 28, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#3a7ad8'; x.beginPath(); x.ellipse(272, 36, 47, 23, 0, 0, Math.PI * 2); x.fill();
  const tree = (tx, ty, s) => { x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.ellipse(tx, ty + s * 0.9, s * 0.8, s * 0.3, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#6a3a1a'; x.fillRect(tx - 2, ty, 4, s * 0.8);
    x.fillStyle = '#2e7a2a'; x.beginPath(); x.arc(tx, ty - s * 0.2, s * 0.75, 0, Math.PI * 2); x.fill(); x.fillStyle = '#4ea83e'; x.beginPath(); x.arc(tx - s * 0.2, ty - s * 0.4, s * 0.38, 0, Math.PI * 2); x.fill(); };
  [[18, 30, 16], [52, 16, 14], [92, 26, 12], [16, 92, 14], [232, 120, 15], [300, 104, 14], [270, 156, 16], [205, 30, 12], [118, 150, 10], [312, 170, 12]].forEach(([a, b, s]) => tree(a, b, s));
  for (let i = 0; i < 70; i++) { x.fillStyle = ['#ffffff', '#ffe14a', '#ff7ab0'][i % 3]; x.fillRect(Math.floor(R(i, 227) * PX_LW), Math.floor(R(i, 228) * PX_LH), 1, 1); }
  return (_pxMap = c);
}
function pxHero() {   // 角色縮成像素小人（邊緣不留半透明，外圈描一圈深色）
  if (!GIRL) return null; if (_pxHero && _pxHeroSrc === GIRL) return _pxHero; _pxHeroSrc = GIRL; const h = 52, w = Math.max(8, Math.round(GIRL.width * h / GIRL.height)), c = mk(w + 2, h + 2), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(GIRL, 1, 1, w, h); const im = x.getImageData(0, 0, w + 2, h + 2), d = im.data, a0 = new Uint8Array((w + 2) * (h + 2));
  for (let i = 0; i < a0.length; i++) a0[i] = d[i * 4 + 3] > 110 ? 1 : 0;
  for (let y = 0; y < h + 2; y++) for (let xx = 0; xx < w + 2; xx++) { const i = y * (w + 2) + xx;
    if (a0[i]) { d[i * 4 + 3] = 255; continue; } const nb = (xx > 0 && a0[i - 1]) || (xx < w + 1 && a0[i + 1]) || (y > 0 && a0[i - w - 2]) || (y < h + 1 && a0[i + w + 2]);
    if (nb) { d[i * 4] = 30; d[i * 4 + 1] = 20; d[i * 4 + 2] = 40; d[i * 4 + 3] = 255; } else d[i * 4 + 3] = 0; }
  x.putImageData(im, 0, 0); return (_pxHero = c);
}
function pxChest(x, cx, cy, open, glow) {   // 寶箱（低解析度座標）
  const L = cx - 13, T = cy - 4;
  if (glow) { x.fillStyle = glow; x.globalAlpha = 0.35; x.fillRect(L - 3, T - 13, 32, 23); x.globalAlpha = 1; }
  x.fillStyle = '#3a1a08'; x.fillRect(L - 1, T - 1, 28, 16); x.fillStyle = '#8a4a1a'; x.fillRect(L, T, 26, 14); x.fillStyle = '#6a3410'; x.fillRect(L, T + 11, 26, 3);
  x.fillStyle = '#ffd23a'; x.fillRect(L + 4, T, 3, 14); x.fillRect(L + 19, T, 3, 14);
  if (!open) { x.fillStyle = '#3a1a08'; x.fillRect(L - 1, T - 10, 28, 10); x.fillStyle = '#a85a22'; x.fillRect(L, T - 9, 26, 9); x.fillStyle = '#c06a2a'; x.fillRect(L + 1, T - 9, 24, 2);
    x.fillStyle = '#ffd23a'; x.fillRect(L + 4, T - 9, 3, 9); x.fillRect(L + 19, T - 9, 3, 9); x.fillStyle = '#fff3a0'; x.fillRect(L + 11, T - 3, 4, 5); x.fillStyle = '#3a1a08'; x.fillRect(L + 12, T - 1, 2, 2); }
  else { x.fillStyle = '#3a1a08'; x.fillRect(L - 1, T - 18, 28, 8); x.fillStyle = '#7a3a14'; x.fillRect(L, T - 17, 26, 6); x.fillStyle = '#ffd23a'; x.fillRect(L + 4, T - 17, 3, 6); x.fillRect(L + 19, T - 17, 3, 6);
    x.fillStyle = '#fff6c0'; x.fillRect(L + 2, T - 2, 22, 3); }
}
function pxText(ctx, txt, x, y, px, col, o = {}) {   // 像素字：先用 1/f 大小畫到小畫布，再不平滑放大（字小就不壓）
  if (!txt) return 0; const f = o.f ?? (px >= 34 ? 2 : 1), key = [curLang(), txt, px, col, f, o.font || '', o.edge || ''].join('|'); let c = _pxTxt.get(key);
  if (!c) { const fs = px / f, m = mk(8, 8).getContext('2d'), font = (o.font || nwFont)(fs); m.font = font; const w = Math.ceil(m.measureText(txt).width) + 6, h = Math.ceil(fs * 1.5) + 6;
    c = mk(w, h); const x = c.getContext('2d'); x.font = font; x.textBaseline = 'middle'; x.textAlign = 'left';
    if (o.edge) { x.strokeStyle = o.edge; x.lineWidth = Math.max(2, fs * 0.16); x.lineJoin = 'round'; x.strokeText(txt, 3, h / 2); }
    x.fillStyle = col; x.fillText(txt, 3, h / 2); c.f = f; if (_pxTxt.size > 240) _pxTxt.clear(); _pxTxt.set(key, c); }
  const W_ = c.width * c.f, H_ = c.height * c.f, ax = o.align === 'center' ? x - W_ / 2 : o.align === 'right' ? x - W_ : x;
  ctx.save(); ctx.imageSmoothingEnabled = false;
  if (o.reveal !== undefined && o.reveal < 1) { ctx.beginPath(); ctx.rect(ax, y - H_, W_ * o.reveal, H_ * 2); ctx.clip(); }
  ctx.drawImage(c, ax, y - H_ / 2, W_, H_); ctx.restore(); return W_;
}
function pxBox(ctx, x, y, w, h) {   // 像素風對話框外框
  ctx.fillStyle = 'rgba(8,8,40,0.94)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 6, y + 6, w - 12, 6); ctx.fillRect(x + 6, y + h - 12, w - 12, 6); ctx.fillRect(x + 6, y + 6, 6, h - 12); ctx.fillRect(x + w - 12, y + 6, 6, h - 12);
  ctx.fillStyle = '#8fa0ff'; ctx.fillRect(x + 18, y + 18, w - 36, 3); ctx.fillRect(x + 18, y + h - 21, w - 36, 3); ctx.fillRect(x + 18, y + 18, 3, h - 36); ctx.fillRect(x + w - 21, y + 18, 3, h - 36);
}
function pxLines(ctx, text, cx, cy, w, h, rev, o = {}) {   // 多行像素字（照全文排版，打字時一行一行露出來）
  const L = layoutMsg(text, w, h, { max: o.max ?? 48, min: o.min ?? 22, fam: "'Noto Sans TC'", weight: 900, gap: 1.4 }), n = L.lines.length, top = cy - (n * L.lh) / 2 + L.lh / 2;
  let left = rev, maxW = 0; g.save(); g.font = `900 ${L.size}px 'Noto Sans TC'`;
  for (let i = 0; i < n; i++) { const ch = Array.from(L.lines[i]), lw = g.measureText(L.lines[i]).width; maxW = Math.max(maxW, lw);
    if (left > 0) { const k = left >= ch.length ? 1 : g.measureText(ch.slice(0, Math.floor(left)).join('')).width / Math.max(1, lw), x0 = o.align === 'left' ? cx - w / 2 : cx - lw / 2;
      pxText(ctx, L.lines[i], x0, top + i * L.lh, L.size, o.col || '#fff', { reveal: k, f: L.size >= 34 ? 2 : 1 }); }
    left -= ch.length; }
  g.restore();
  if (rev >= Array.from(text).length && o.box) { const x0 = o.align === 'left' ? cx - w / 2 : cx - maxW / 2; dbgBox(ctx, 'text', o.box, x0, top - L.lh / 2, x0 + maxW, top + (n - 0.5) * L.lh); }
}
function pxCursor(ctx, t, x, y) { if (Math.floor(t * 3) % 2) return; ctx.fillStyle = '#fff'; for (let i = 0; i < 4; i++) ctx.fillRect(x - 15 + i * 6, y + i * 6, 30 - i * 12, 6); }
function v2PxScene(ctx, t) {
  const T = PX_T, B = T.boom, hits = [[B, 1.0], [B + 0.2, 0.4]]; for (let b = B + 0.8; b < T.dur; b += 0.6) hits.push([b, 0.12]);
  const pk = decay(t, hits, 11), shakeK = lin(t, T.shake, B), opened = t >= B;
  // ---- 低解析度世界 ----
  if (!_pxLo) _pxLo = mk(PX_LW, PX_LH); const x = _pxLo.getContext('2d'); x.imageSmoothingEnabled = false; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.drawImage(pxMap(), 0, 0);
  const f = Math.floor(t * 8); for (let i = 0; i < 18; i++) if ((i + f) % 3 === 0) { x.fillStyle = '#bfe0ff'; x.fillRect(Math.floor(240 + R(i, 231) * 64), Math.floor(22 + R(i, 232) * 26), 3, 1); }
  // 稀有度光柱（震動時一級一級升，打開時衝天）
  const rare = opened ? 4 : Math.min(4, Math.floor(lin(t, T.shake, B - 0.05) * 5)), rc = PX_RARE[rare], [CXl, CYl] = PX_CHEST;
  if (t >= T.shake) { const ph = opened ? 200 : 30 + shakeK * 70, pw = opened ? 22 + Math.round(Math.sin(t * 10) * 2) : 8 + rare * 2;
    x.globalAlpha = opened ? 0.55 : 0.35 + 0.25 * (f % 2); x.fillStyle = rc; x.fillRect(CXl - pw / 2, CYl - ph, pw, ph); x.globalAlpha = 0.9; x.fillStyle = '#ffffff'; x.fillRect(CXl - Math.floor(pw / 6), CYl - ph, Math.max(2, Math.floor(pw / 3)), ph); x.globalAlpha = 1;
    for (let i = 0; i < (opened ? 26 : 8); i++) { const q = (t * (opened ? 1.2 : 0.8) + R(i, 233)) % 1, sx = CXl + (R(i, 234) - 0.5) * (pw + 16), sy = CYl - q * (opened ? 170 : 60); x.fillStyle = i % 2 ? '#ffffff' : rc; x.fillRect(Math.floor(sx), Math.floor(sy), 2, 2); } }
  // 角色走過來
  const hero = pxHero(), wk = lin(t, T.walk0, T.walk1), hx = mixv(PX_HERO[0][0], PX_HERO[1][0], wk), hy = mixv(PX_HERO[0][1], PX_HERO[1][1], wk), bob = wk > 0 && wk < 1 ? (f % 2) : opened ? (Math.floor(t * 4) % 2) : 0;
  if (hero) { x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(Math.floor(hx - 8), Math.floor(hy + 24), 16, 3); x.drawImage(hero, Math.floor(hx - hero.width / 2), Math.floor(hy - hero.height / 2 - bob)); }
  const sh = shakeK > 0 && !opened ? ((f % 2) ? 1 : -1) * (shakeK > 0.6 ? 2 : 1) : 0;
  pxChest(x, CXl + sh, CYl, opened, t >= T.shake ? rc : null);
  if (opened) for (let i = 0; i < 30; i++) {   // 金幣、寶石噴出來
    const q = t - B - R(i, 241) * 0.3; if (q < 0 || q > 1.6) continue; const a = -Math.PI / 2 + (R(i, 242) - 0.5) * 2.6, v = 60 + R(i, 243) * 70;
    x.fillStyle = ['#ffd23a', '#ffffff', '#4aa8ff', '#ff5a8a', '#4ade80'][i % 5]; x.fillRect(Math.floor(CXl + Math.cos(a) * v * q), Math.floor(CYl - 10 + Math.sin(a) * v * q + 60 * q * q), i % 5 ? 2 : 3, i % 5 ? 2 : 3); }
  // ---- 放大到畫面 ----
  ctx.save(); const sx_ = Math.round((R(Math.floor(t * 30), 251) - 0.5) * pk * 4) * PX_S, sy_ = Math.round((R(Math.floor(t * 30), 252) - 0.5) * pk * 4) * PX_S;
  const dk = lin(t, 0, 0.5);   // 像素方塊一格一格出現
  if (dk < 1) { ctx.beginPath(); for (let i = 0; i < 144; i++) if (R(i, 261) < dk) ctx.rect((i % 16) * 120, Math.floor(i / 16) * 120, 120, 120); ctx.clip(); }
  ctx.imageSmoothingEnabled = false; ctx.drawImage(_pxLo, sx_, sy_, W, H);
  if (opened && t < B + 0.12) flash(ctx, (1 - (t - B) / 0.12) * 0.6, '#fffbe0');
  // 寶箱上方的金額（像素大字）
  if (opened) { const ak = lin(t, B + 0.1, B + 0.35), s = ak < 1 ? eback(ak, 2) : 1, ay = 330 - Math.sin(t * 3) * 6;
    if (ak > 0) { ctx.save(); ctx.translate(960, ay); ctx.scale(s, s); ctx.font = nwFont(120); const fw = ctx.measureText(P.amountText).width, fs = Math.min(1, 470 / fw); ctx.scale(fs, fs);
      pxText(ctx, P.amountText, 0, 0, 120, '#ffe14a', { f: 4, align: 'center', edge: '#5a2a00' }); ctx.restore();
      if (ak >= 1) { ctx.save(); ctx.font = nwFont(120); const w2 = Math.min(470, ctx.measureText(P.amountText).width); ctx.restore(); dbgBox(ctx, 'text', 'amount', 960 - w2 / 2, ay - 70, 960 + w2 / 2, ay + 70); } } }
  // 左上像素標題
  if (t >= B + 0.2) { const tk = lin(t, B + 0.2, B + 0.4), s = slamK(tk, 2.2); ctx.save(); ctx.translate(540, 122); ctx.scale(s, s); ctx.rotate(-0.03); ctx.font = nwFont(150); const fw = ctx.measureText(CFG.title).width, fs = Math.min(1, 880 / fw); ctx.scale(fs, fs);
    pxText(ctx, CFG.title, 8, 10, 150, '#2a1040', { f: 5, align: 'center' }); pxText(ctx, CFG.title, 0, 0, 150, '#ffd23a', { f: 5, align: 'center', edge: '#7a2a00' }); ctx.restore();
    if (tk >= 1) { ctx.save(); ctx.font = nwFont(150); const w2 = Math.min(880, ctx.measureText(CFG.title).width); ctx.restore(); dbgBox(ctx, 'text', 'title', 540 - w2 / 2, 122 - 80, 540 + w2 / 2, 122 + 80); } }
  // 右上：道具說明視窗（留言）
  if (t >= T.item) { const ik = lin(t, T.item, T.item + 0.25), X0 = 1210, Y0 = 70, IW = 650, IH = 470; ctx.save(); ctx.translate(0, (1 - eo5(ik)) * -600);
    pxBox(ctx, X0, Y0, IW, IH); pxText(ctx, LX('pxItem'), X0 + 40, Y0 + 62, 40, '#ffffff', { f: 2 }); pxText(ctx, '★ ' + LX('pxRare'), X0 + IW - 40, Y0 + 62, 40, '#ffd23a', { f: 2, align: 'right' });
    ctx.fillStyle = '#8fa0ff'; ctx.fillRect(X0 + 30, Y0 + 98, IW - 60, 3);
    if (ik >= 1) { dbgBox(ctx, 'text', 'item-h', X0 + 40, Y0 + 40, X0 + IW - 40, Y0 + 84); }
    pxLines(ctx, P.msg || LX('thanks'), X0 + IW / 2, Y0 + 98 + (IH - 98) / 2, IW - 90, IH - 150, ik >= 1 ? 999 : 0, { max: 40, min: 22, box: ik >= 1 ? 'item-msg' : null });
    ctx.restore(); }
  // 下方對話框
  const DX = 60, DY = 770, DW = 1800, DH = 270;
  if (t >= T.p1 - 0.15) { ctx.save(); ctx.globalAlpha *= lin(t, T.p1 - 0.15, T.p1); pxBox(ctx, DX, DY, DW, DH); ctx.restore();
    const page = t < T.p2 ? 1 : t < B + 0.2 ? 2 : 3;
    if (page === 1) { const s1 = LX('pxFound', P.name), r1 = Array.from(s1).length * lin(t, T.p1, T.p1e); pxLines(ctx, s1, DX + DW / 2, DY + DH / 2, DW - 120, DH - 80, r1, { max: 54, min: 30, align: 'left' }); if (r1 >= Array.from(s1).length) pxCursor(ctx, t, DX + DW - 60, DY + DH - 60); }
    if (page === 2) { const n = msgLen() || 6; ctx.font = nwFont(38); const nw = ctx.measureText(P.name).width, ns = Math.min(1, 820 / Math.max(1, nw));   // 名字標籤跟著名字長度，太長就縮字
      pxBox(ctx, DX + 30, DY - 70, Math.max(300, nw * ns + 74), 80); ctx.save(); ctx.translate(DX + 62, DY - 30); ctx.scale(ns, ns); pxText(ctx, P.name, 0, 0, 38, '#ffd23a', { f: 2 }); ctx.restore(); dbgBox(ctx, 'text', 'speaker', DX + 62, DY - 54, DX + 62 + nw * ns, DY - 6);
      pxLines(ctx, P.msg || LX('thanks'), DX + DW / 2, DY + DH / 2 + 4, DW - 120, DH - 80, n * lin(t, T.p2t0, T.p2t1), { max: 50, min: 26, align: 'left', box: t >= T.p2t1 ? 'msg' : null });
      if (t >= T.p2t1) pxCursor(ctx, t, DX + DW - 60, DY + DH - 60); }
    if (page === 3) { const s3 = LX('pxGot', P.name, P.amountText), r3 = Array.from(s3).length * lin(t, T.p3t0, T.p3t1); pxLines(ctx, s3, DX + DW / 2, DY + DH / 2, DW - 120, DH - 80, r3, { max: 56, min: 30, align: 'left', col: '#fff6b0', box: 'got' }); if (r3 >= Array.from(s3).length) pxCursor(ctx, t, DX + DW - 60, DY + DH - 60); }
  }
  ctx.restore();
}
function v2PxD5(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'slice', pre: v2PxScene }); }
VARS.d5[7] = { name: '傳說寶箱', fn: v2PxD5, dur: PX_T.dur };
