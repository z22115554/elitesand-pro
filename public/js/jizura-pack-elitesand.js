/* JIZURA pack: elitesand — 聲嶼 Elitesand Pro 原創部件（第一批＋第二批主秀部件）
 *
 * 寫法照上游 docs/EXPRESSION_PACKS.md：一個檔、只呼叫 J.register，不改引擎（public/vendor/jizura/）。
 * 在 jizura-engine.js 之後、lyric-template-jizura.js 之前載入。上游的部件組旗標（11q_sets）在引擎載入時就跑完了，
 * 這裡註冊的部件不帶 extra／x2／set 標記，是否進入隨機挑選完全由轉接層的 enabled 清單決定
 * （「聲嶼原創部件」開關關著時一個都不會被選到，見 lyric-template-jizura-original.js）。
 *
 * key 一律 es 前綴（避免跟上游之後的新部件撞名）。美學規範同上游：文字是主角，只用線、數字、字組；
 * 顏色只取當下 scheme（fg sub accent dim ink…）；停留動作含蓄；每句最多一個裝飾。
 *
 * 上游的時間模型只到「行」。這批部件多用了三種轉接層才有的資料（都是可選的，沒有就退回合理的樣子）：
 *   - cut.__esTl = { chars, s, e }：這句每個字（去空白、保留字元換成全形）的實際起音／收音時刻（秒）
 *     cut.__esOff：這個 cut 的字在 chars 裡從第幾個開始。沒有時「跟著唱」的部件退成整個 cut 均速。
 *   - 下一句／同一句第幾次出現：直接讀 plan.lines（上游 plan 本來就有），不需要額外資料。
 *   - 間奏卡改用 esBeatGrid 時由轉接層換 layout（special，不進隨機池）。
 */
(() => {
'use strict';
const E = J.E;
const PK = 'elitesand';
const reg = (g, k, d) => J.register(g, k, d, PK);
const clamp = J.clamp, lerp = J.lerp, DEG = J.DEG;

/* ------------------------------------------------------------------ 共用小工具 */
const U = env => Math.min(env.W, env.H) / 1080;
const isSp = c => c === ' ' || c === '　';
const isWs = c => /\s/.test(c);
const monoF = env => (env.st.fonts.mono && env.st.fonts.mono[0]) || 'mono';
const bodyF = env => (env.st.fonts.body && env.st.fonts.body[0]) || 'gothic_med';
const outE = env => 1 - E.inCubic(env.pOut);
const inE = (env, d = 0.4, delay = 0) => E.outExpo(clamp((env.lt - delay) / d));
const ctr = (a, b) => J.contrast(a, b);
const accentOn = sc => (ctr(sc.accent, sc.bg) >= 1.8 ? sc.accent : sc.fg);
const subOn = sc => (ctr(sc.sub, sc.bg) >= 1.6 ? sc.sub : J.mix(sc.bg, sc.fg, 0.6));
// 跟字色有差別的強調色：優先用使用者設定的強調色（白字配黃色強調只有約 1.3:1，但色相不同、看得出來）
// 字本身已經是強調色（有些版面用強調色寫歌詞）時改用字色（通常是白）
const accentFor = (sc, col) => {
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  if (sc.accent && !same(sc.accent, col) && ctr(sc.accent, sc.bg) >= 1.5 && (ctr(sc.accent, col) >= 1.1 || J.lum(col) < 0.8)) return sc.accent;
  if (sc.fg && !same(sc.fg, col) && ctr(sc.fg, col) >= 1.1) return sc.fg;
  for (const c of [sc.accent2, sc.ghostA, sc.ghostB]) if (c && ctr(c, col) >= 1.6 && ctr(c, sc.bg) >= 1.5) return c;
  return J.fitContrast(sc.accent, col, 1.9);
};
const HIDE = { hide: true };
const addPost = (it, f) => { const p = it.post; it.post = p ? (e, i, b) => { p(e, i, b); f(e, i, b); } : f; };
const alive = (it, amin = 0.9) => it.fill !== false && (it.alpha ?? 1) >= amin && !!it.text && it.size > 1;
const tracing = i => i.dash != null && i.dash < 1;
const bare = (i, extra) => Object.assign({}, i, { pre: null, post: null, echo: null, streak: null, shadow: null, extrude: null, pattern: null, patternBg: null, gradient: null,
  pieceFn: null, strokeDash: null, strokeUnder: false, wipeBar: null, cursorAt: null, bands: null, vbands: null, clip: null, clipY: null, clipFn: null, blend: null, _lay: null }, extra || {});
/* 跟 J.drawFx 一樣的 clip／bands 底下執行（進場的擦除、切片時，額外畫的東西才不會露出來） */
const withFx = (env, it, fn, local) => {
  const ctx = env.ctx, W = env.W, H = env.H;
  ctx.save();
  if (it.clip) { ctx.beginPath(); ctx.rect(it.clip[0], -H, it.clip[1] - it.clip[0], H * 3); ctx.clip(); }
  if (it.clipY) { ctx.beginPath(); ctx.rect(-W, it.clipY[0], W * 3, it.clipY[1] - it.clipY[0]); ctx.clip(); }
  if (it.clipFn) { ctx.beginPath(); it.clipFn(ctx, env, it); ctx.clip(); }
  const run = () => {
    if (!local) { fn(); return; }
    ctx.save(); ctx.translate(it.x, it.y);
    if (it.rot) ctx.rotate(it.rot * DEG);
    if (it.skew) ctx.transform(1, 0, Math.tan(it.skew * DEG), 1, 0, 0);
    fn(); ctx.restore();
  };
  try {
    if (it.vbands && it.vbands.length) {
      for (const [x0, x1, dy] of it.vbands) { ctx.save(); ctx.beginPath(); ctx.rect(x0, -H * 2, x1 - x0, H * 5); ctx.clip(); ctx.translate(0, dy); run(); ctx.restore(); }
    } else if (it.bands && it.bands.length) {
      for (const [y0, y1, dx] of it.bands) { ctx.save(); ctx.beginPath(); ctx.rect(-W * 2, y0, W * 5, y1 - y0); ctx.clip(); ctx.translate(dx, 0); run(); ctx.restore(); }
    } else run();
  } finally { ctx.restore(); }
};
/* 裝飾：記住這個 cut 最後一個真的 bbox（進場前字還沒出現時，裝飾不會亂跳） */
const BBC = new WeakMap();
const getBB = (env, bb) => {
  if (bb && isFinite(bb.x0 + bb.x1 + bb.y0 + bb.y1) && bb.x1 > bb.x0 && bb.y1 > bb.y0) {
    const b = { x0: Math.max(bb.x0, -env.W * 0.1), x1: Math.min(bb.x1, env.W * 1.1), y0: Math.max(bb.y0, -env.H * 0.1), y1: Math.min(bb.y1, env.H * 1.1), boxes: bb.boxes || [], cx: bb.cx, cy: bb.cy };
    if (env.cut) BBC.set(env.cut, b);
    return b;
  }
  const c = env.cut && BBC.get(env.cut);
  return c || Object.assign({ boxes: [] }, J.centerBB(env, null));
};
const label = (env, text, x, y, o = {}) => env.draw({ text: String(text), font: o.font || monoF(env), size: o.size, x, y, align: o.align || 'left',
  track: o.track ?? 0.1, color: o.color || env.sc.sub, alpha: o.alpha ?? 1, ghost: false, plain: true, vertical: !!o.vertical, rot: o.rot || 0 });
/* 小菱形節點（裝飾的端點、角點） */
const dia = (env, x, y, r, col, a) => { if (r > 0.4 && a > 0.01) env.poly([[x, y - r * 1.3], [x + r, y], [x, y + r * 1.3], [x - r, y]], col, a, false); };
/* 兩側模式：轉接層（上游 splitCut）把每句拆兩半，右半是 companion === true 的附屬 cut */
const isTwin = env => env.cut && env.cut.companion === true;
const zoneSide = env => (env.plan && env.plan.centerFree && env.cut && env.cut.zone ? env.cut.zone.side : null);
const glyphsOf = t => [...String(t || '')].filter(c => c !== '\n');
const isLatinT = t => /[A-Za-z]/.test(t) && !/[぀-ヿ㐀-鿿가-힯]/.test(t);

/* ------------------------------------------------------------------ 逐字時間（可選資料） */
const FULL = { '/': '／', '|': '｜', '*': '＊', '!': '！', '#': '＃', '[': '［' };
const canonSeq = t => [...String(t || '')].filter(c => !isWs(c)).map(c => FULL[c] || c);
function findSeq(hay, needle, from, to) {
  const end = Math.min(hay.length, to == null ? hay.length : to);
  outer: for (let i = Math.max(0, from | 0); i + needle.length <= end; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
const cursors = new WeakMap();   // env → 下一個 item 從第幾個字開始找（同一個 pass 內 item 照閱讀順序畫）
/* 一個 item 每個字（layoutText 的字序，含空白）的起音 S 與收音 E（秒，絕對時間）。
   real=false：沒有逐字時間，照 span（[t0,t1]）把整個 cut 的字均分。 */
function itemTimes(env, it, mode) {
  const key = 'k' + mode;
  if (it.__esT && it.__esT[key] && it.__esT.text === it.text) return it.__esT[key];
  const gl = glyphsOf(it.text), n = gl.length, idx = [], seq = [];
  gl.forEach((ch, i) => { if (!isWs(ch)) { idx.push(i); seq.push(FULL[ch] || ch); } });
  const S = new Array(n).fill(NaN), Eo = new Array(n).fill(NaN), cut = env.cut;
  let real = false;
  const tl = cut && cut.__esTl;
  if (tl && seq.length) {
    const off = Math.max(0, cut.__esOff | 0), len = canonSeq(cut.text).length;
    const cur = cursors.has(env) ? cursors.get(env) : off;
    let at = it.__esK0 != null && it.__esK0 + seq.length <= len ? off + it.__esK0 : findSeq(tl.chars, seq, cur, off + len);   // 第二批版面自己標了位置
    if (at < 0) at = findSeq(tl.chars, seq, off, off + len);
    if (at < 0) at = findSeq(tl.chars, seq, 0);
    if (at >= 0) {
      real = true;
      seq.forEach((_, k) => { S[idx[k]] = tl.s[at + k]; Eo[idx[k]] = tl.e[at + k]; });
      cursors.set(env, at + seq.length);
    }
  }
  if (!real && cut) {
    const cs = canonSeq(cut.text), N = Math.max(1, cs.length);
    let at = it.__esK0 != null ? it.__esK0 : seq.length ? findSeq(cs, seq, 0) : 0; if (at < 0) at = 0;
    const span = mode === 'enter'
      ? [cut.start + 0.04, cut.start + Math.max(0.12, (cut.inDur || 0.3) - 0.22)]
      : [cut.start + Math.min((cut.inDur || 0.3) * 0.6, cut.dur * 0.2), cut.end - (cut.outDur || 0) - 0.12];
    const per = Math.max(0.02, span[1] - span[0]) / N;
    seq.forEach((_, k) => { S[idx[k]] = span[0] + (at + k) * per; Eo[idx[k]] = span[0] + (at + k + 1) * per; });
  }
  const r = { S, E: Eo, real };
  if (!it.__esT || it.__esT.text !== it.text) it.__esT = { text: it.text };
  it.__esT[key] = r;
  return r;
}
/* 整個 cut 的字（給裝飾用）：起音／收音，與是否為真實時間 */
function cutTimes(env) {
  const cut = env.cut, cs = canonSeq(cut.text), n = cs.length, tl = cut.__esTl;
  if (tl && n) {
    const off = Math.max(0, cut.__esOff | 0);
    let at = findSeq(tl.chars, cs, off, off + n); if (at < 0) at = findSeq(tl.chars, cs, 0);
    if (at >= 0) return { chars: cs, s: tl.s.slice(at, at + n), e: tl.e.slice(at, at + n), w: tl.w ? tl.w.slice(at, at + n) : cs.map((_, k) => k), real: true };
  }
  // 沒有逐字時間：拉丁文／韓文以空白分詞，其他一個字一個詞
  const wv = []; let wn = 0, prevSp = false; const latin = /[A-Za-z\uac00-\ud7af]/.test(cut.text);
  for (const ch of String(cut.text || '')) { if (isWs(ch)) { prevSp = true; continue; } if (wv.length && (!latin || prevSp)) wn++; wv.push(wn); prevSp = false; }
  const t0 = cut.start + Math.min((cut.inDur || 0.3) * 0.6, cut.dur * 0.2), t1 = cut.end - (cut.outDur || 0) - 0.12, per = Math.max(0.02, t1 - t0) / Math.max(1, n);
  return { chars: cs, s: cs.map((_, k) => t0 + k * per), e: cs.map((_, k) => t0 + (k + 1) * per), w: wv.length === n ? wv : cs.map((_, k) => k), real: false };
}

/* =================================================================== 1 esSungFill — 真唱填色（treat）
   顏色照實際唱到的字推進：每個字從起音到收音由前往後填滿強調色（直書由上往下）。長音的字慢慢填，
   空拍不動、快的字一下就滿——跟上游 karaoke（整個 cut 均速掃過）的差別在時間來源與「一字一字」的填法。 */
/* 還沒唱的字的顏色：從字色往底色或往字色（scheme 的 fg）挪，挑「跟填色至少差 2.6:1、跟底色至少 2.6:1（讀得到）」最穩的那個；
   兩個條件怎樣都達不到時回 null（呼叫端改用外框變體） */
function unsungColor(sc, col, hot) {
  let best = null, bv = -1;
  for (const toward of [sc.bg, sc.fg]) {
    if (!toward) continue;
    for (let k = 0; k <= 15; k++) {
      const c = J.mix(col, toward, k * 0.05);
      const v = Math.min(ctr(c, hot) / 2.6, ctr(c, sc.bg) / 2.6) - k * 0.002;
      if (v > bv) { bv = v; best = c; }
    }
  }
  return bv >= 0.97 ? best : null;
}
reg('treat', 'esSungFill', { name: '真唱填色', en: 'Sung Fill', tags: ['calm', 'emotional', 'editorial', 'pop'], w: 1,
  plan: rng => ({ dim: rng.chance(0.5) }),
  apply(env, it, P) {
    if (!alive(it, 0.5)) return;
    const sc = env.sc, col = it.color || sc.fg;
    if (ctr(col, sc.bg) < 1.5) return;                       // 字在版面自己的色板上：不改色
    // 填色本身也要讀得到（深紫強調色疊在透明底上幾乎看不見）：跟底色不到 2.2:1 就往亮處推到 2.6:1
    const hot0 = accentFor(sc, col), hot = ctr(hot0, sc.bg) < 2.2 ? J.fitContrast(hot0, sc.bg, 2.6) : hot0;
    // 唱過／還沒唱一定要分得出來（白字配淺色強調色時兩者亮度幾乎一樣）：兩個變體都讓還沒唱的字換成
    // unsungColor（跟填色至少 2.6:1、跟底色至少 2.6:1）（兩個變體目前一樣；plan 的 dim 參數保留，plan 才跟以前一位元不差）。
    // 怎麼調都拉不開時，大字改成「還沒唱只剩細外框、唱到填實心」。顏色只從 scheme（字色、強調色、底色）推出來。
    // （外框不當成一般變體：字型沒載到時瀏覽器的假粗體套在描邊上會糊成一團）
    const un = unsungColor(sc, col, hot);
    const big = it.size * (env.scale || 1) >= 40 && !(it.stroke > 0);
    // 配色怎麼調都拉不開（例如強調色太接近底色）時，大字一律改外框變體
    const outlineV = big && !un;
    if (env.pass === 'main') {
      // 外框用讀得到的顏色（字色本身太接近底色時往 fg 挪）
      if (outlineV) Object.assign(it, { fill: false, stroke: Math.max(1.2, it.size * 0.02), strokeColor: ctr(col, sc.bg) >= 2.6 ? col : J.fitContrast(col, sc.bg, 2.6) });
      else if (un) it.color = un;
      else it.color = J.mix(col, sc.bg, 0.45);
    }
    addPost(it, (e, i) => {
      if (e.pass !== 'main' || tracing(i) || (i.alpha ?? 1) < 0.3) return;
      const T = itemTimes(e, i, 'treat'), t = e.t, base = i.charFn;
      let any = false;
      const fn = (gi, g, n) => {
        const s = T.S[gi], en = T.E[gi];
        if (!(s <= t)) return HIDE;
        const q = en > s ? clamp((t - s) / (en - s)) : 1;
        const b = base ? base(gi, g, n) : null;
        if (b && (b.hide || b.outline)) return HIDE;
        any = true;
        const o = b ? Object.assign({}, b) : {};
        delete o.color;
        if (q < 1) {
          const hi = lerp(-0.52, 0.52, q);
          if (i.vertical && !g.r90) o.clipY = o.clipY ? [Math.max(o.clipY[0], -0.7), Math.min(o.clipY[1], hi)] : [-0.7, hi];
          else o.clipX = o.clipX ? [Math.max(o.clipX[0], -0.7), Math.min(o.clipX[1], hi)] : [-0.7, hi];
        }
        return o;
      };
      // 先掃一次，沒有任何字開唱就不畫
      const lay = J.layoutText(i);
      for (const g of lay) { if (!isSp(g.ch) && T.S[g.i] <= t) { any = true; break; } }
      if (!any) return;
      const solid = outlineV ? { fill: true, stroke: 0 } : {};
      withFx(e, i, () => J.drawItem(e, bare(i, Object.assign({ color: hot, strokeColor: i.stroke > 0 ? hot : i.strokeColor, charFn: fn, alpha: i.alpha ?? 1 }, solid))), false);
    });
  },
});

/* =================================================================== 2 esSungLand — 唱到才落地（enter）
   整句先以細外框佔位；每個字在唱到的瞬間變實心、從上方一小段落下定位。進場長度由轉接層拉到
   「這個 cut 最後一個字開唱」為止（沒有逐字時間時在進場時間內均分）。 */
reg('enter', 'esSungLand', { name: '唱到才落地', en: 'Land When Sung', tags: ['calm', 'emotional', 'editorial'], w: 1, ae: 'type', minDur: 0.8,
  inDur: (dur) => clamp(dur * 0.7, 0.35, Math.max(0.35, dur * 0.8)),
  apply(env, it, p) {
    const T = itemTimes(env, it, 'enter'), t = env.t, sz = it.size;
    const intro = E.outCubic(clamp((env.t - env.cut.start) / 0.25));
    const dropK = 0.3 * clamp(0.6 + (env.fx.motion ?? 0.7) * 0.5, 0.6, 1.1);
    it.charFns.push((i) => {
      const s = T.S[i];
      if (!(s > -1e9)) return null;
      const u = (t - s) / 0.26;
      if (u >= 1) return null;
      if (u < 0) return { outline: true, a: 0.6 * intro };
      const e = E.outCubic(clamp(u));
      return { dy: -(1 - e) * sz * dropK, a: clamp(0.35 + u * 2), s: lerp(1.06, 1, e) };
    });
    if (!(it.stroke > 0)) it.stroke = Math.max(1, sz * 0.018);
  },
});

/* =================================================================== 3 esSustainTail — 長音拉絲（hold）
   拖長音（≥0.55 秒）的字，唱的當下從字腳往閱讀方向拉出一條細延音線（像樂譜上歌詞的延長線），帶一點顫音的起伏；
   唱完很快收回。沒有逐字時間時什麼都不加（不猜哪個字是長音）。 */
reg('hold', 'esSustainTail', { name: '長音拉絲', en: 'Sustain Tail', tags: ['calm', 'emotional'], w: 1.6, ae: 'still',
  apply(env, it, amt) {
    if (amt < 0.02 || !alive(it, 0.5)) return;
    const T = itemTimes(env, it, 'hold');
    if (!T.real) return;
    const t = env.t;
    const active = [];
    for (let i = 0; i < T.S.length; i++) {
      const s = T.S[i], e = T.E[i];
      if (!(e - s >= 0.55) || t < s || t > e + 0.32) continue;
      const grow = E.outCubic(clamp((t - s) / Math.max(0.3, e - s)));
      const back = 1 - E.inCubic(clamp((t - e) / 0.32));
      active.push({ i, k: grow * back, s, e });
    }
    if (!active.length) return;
    const mot = clamp(env.fx.motion ?? 0.7, 0.3, 1);
    addPost(it, (env2, i2) => {
      if (env2.pass !== 'main') return;
      const lay = J.layoutText(i2), sx = i2.sx || 1, sy = i2.sy || 1, sz = i2.size, acc = accentFor(env2.sc, i2.color || env2.sc.fg);
      const byI = new Map(lay.map(g => [g.i, g]));
      withFx(env2, i2, () => {
        const ctx = env2.ctx;
        for (const a of active) {
          const g = byI.get(a.i); if (!g) continue;
          const c = i2.charFn ? i2.charFn(g.i, g, lay.N) : null;
          if (c && c.hide) continue;
          const gx = g.x * sx + g.vx * sx + ((c && c.dx) || 0), gy = g.y * sy + g.vy * sy + ((c && c.dy) || 0);
          const vert = i2.vertical && !g.r90;
          const L = sz * (1.3 + Math.min(3.2, (a.e - a.s) * 1.3)) * a.k;
          if (L < 2) continue;
          const lw = Math.max(2, sz * 0.05), amp = sz * 0.05 * mot, ph = env2.t * 22;
          const pts = [];
          const N = Math.max(6, Math.min(40, Math.round(L / (sz * 0.12))));
          for (let k = 0; k <= N; k++) {
            const u = k / N, along = u * L, wob = Math.sin(ph - u * 9) * amp * Math.sin(Math.PI * u);
            pts.push(vert ? [gx + g.w * sx * 0.62 + wob, gy - g.h * sy * 0.15 + along] : [gx - g.w * sx * 0.15 + along, gy + g.h * sy * 0.6 + wob]);
          }
          ctx.save();
          ctx.globalAlpha = (i2.alpha ?? 1) * clamp(amt) * 0.95;
          ctx.strokeStyle = acc; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath(); pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
          // 旁邊一條反相的細副線（像兩股絲）、每四分之一一顆小節點，線頭是菱形＋外圈
          ctx.globalAlpha = (i2.alpha ?? 1) * clamp(amt) * 0.45; ctx.lineWidth = Math.max(1, lw * 0.4);
          ctx.beginPath(); pts.forEach((p, k) => { const w2 = -2 * Math.sin(ph - (k / N) * 9) * amp * Math.sin(Math.PI * k / N); const q2 = vert ? [p[0] + w2 + lw * 1.6, p[1]] : [p[0], p[1] + w2 + lw * 1.6]; if (k) ctx.lineTo(q2[0], q2[1]); else ctx.moveTo(q2[0], q2[1]); }); ctx.stroke();
          ctx.globalAlpha = (i2.alpha ?? 1) * clamp(amt) * 0.95; ctx.fillStyle = acc;
          for (let k = 1; k < 4; k++) { const p = pts[Math.round(N * k / 4)]; if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], lw * 0.75, 0, J.TAU); ctx.fill(); } }
          const tip = pts[pts.length - 1], tr = lw * 1.8;
          ctx.beginPath(); ctx.moveTo(tip[0], tip[1] - tr * 1.3); ctx.lineTo(tip[0] + tr, tip[1]); ctx.lineTo(tip[0], tip[1] + tr * 1.3); ctx.lineTo(tip[0] - tr, tip[1]); ctx.closePath(); ctx.fill();
          ctx.lineWidth = Math.max(1, lw * 0.4); ctx.beginPath(); ctx.arc(tip[0], tip[1], tr * 2, 0, J.TAU); ctx.stroke();
          ctx.restore();
        }
      }, true);
    });
  },
});

/* =================================================================== 4 esOnsetRuler — 時間刻度尺（decor）
   歌詞下方一把尺：刻度落在每個字的實際起音時間（不是等距），刻度長短看那個字唱多久；
   游標隨播放滑過，正在唱的那一格亮起。兩端標秒數。沒有逐字時間時刻度等距。
   雙線尺身＋菱形端點、半秒中刻度／0.1 秒小刻度兩層、唱過的那段疊強調色進度線、游標帶髮絲線與跟著走的時間讀數。 */
reg('decor', 'esOnsetRuler', { name: '時間刻度尺', en: 'Onset Ruler', tags: ['editorial', 'calm', 'graphic'], w: 1, ae: 'bars', layer: 'front',
  draw(env, bb0, P) {
    const bb = getBB(env, bb0), { W, H, sc } = env, u = U(env), o = outE(env) * E.outCubic(clamp(env.lt / 0.3));
    if (o <= 0.01) return;
    const T = cutTimes(env), n = T.chars.length; if (!n) return;
    const tS = T.s[0], tE = Math.max(T.e[n - 1], tS + 0.3), span = tE - tS;
    const horiz = (bb.x1 - bb.x0) >= (bb.y1 - bb.y0) * 0.8;
    // 全畫面放大一級（第二批回饋：原本在直播畫面上太小）；兩側模式維持原大小
    const BIG = env.plan && env.plan.centerFree ? 1 : 1.6;
    const m = W * 0.04, fs = Math.max(14, 22 * u * BIG), lw = Math.max(1.6, 2.6 * u * BIG), acc = accentOn(sc), sub = subOn(sc);
    const gap = Math.max(30 * u, Math.min((bb.y1 - bb.y0) * 0.42, 70 * u));
    let a0, a1, c, side;
    if (horiz) {
      a0 = clamp(bb.x0, m, W - m); a1 = clamp(bb.x1, m, W - m);
      if (a1 - a0 < W * 0.18) { const mid = (a0 + a1) / 2; a0 = clamp(mid - W * 0.09, m, W - m); a1 = clamp(mid + W * 0.09, m, W - m); }
      side = 1; c = bb.y1 + gap;
      if (c > H - m - fs * 2.2) { side = -1; c = bb.y0 - gap; }
      if (c < m * 0.6 || c > H - m * 0.6) return;
    } else {
      a0 = clamp(bb.y0, m, H - m); a1 = clamp(bb.y1, m, H - m);
      side = P.right === false ? -1 : 1; c = side > 0 ? bb.x1 + 26 * u : bb.x0 - 26 * u;
      if (c > W - m - fs * 3 || c < m + fs * 3) { side = -side; c = side > 0 ? bb.x1 + 26 * u : bb.x0 - 26 * u; }
      if (c < m * 0.5 || c > W - m * 0.5) return;
    }
    const pt = (a, b) => (horiz ? [a, b] : [b, a]);
    const at = tt => lerp(a0, a1, clamp((tt - tS) / span));
    const e = E.outExpo(clamp(env.lt / 0.55));
    const aE = lerp(a0, a1, e);
    env.line([pt(a0, c), pt(aE, c)], sc.fg, lw, 0.6 * o, false);
    // 雙線：刻度另一側一條細副線（像量尺的邊）＋兩端菱形端點
    const c2 = c - side * Math.max(3, lw * 2.6);
    env.line([pt(a0, c2), pt(aE, c2)], sub, Math.max(1, lw * 0.5), 0.5 * o, false);
    const now = env.t;
    const dr = Math.max(2.5, lw * 2.2);
    const dm = (x, y, r, col, al) => { const [px, py] = pt(x, y); env.poly([[px, py - r * 1.3], [px + r, py], [px, py + r * 1.3], [px - r, py]], col, al, false); };
    dm(a0, c, dr, acc, 0.95 * o);
    if (e > 0.98) dm(a1, c, dr, acc, 0.95 * o);
    // 已經唱過的那一段：尺上疊一條強調色的粗線（進度）
    const nowX = Math.min(aE, lerp(a0, a1, clamp((now - tS) / span)));
    if (nowX > a0 + 1) env.line([pt(a0, c), pt(nowX, c)], acc, lw * 2, 0.85 * o, false);
    // 一個詞一格：刻度在詞的起音、長短看這個詞唱多久，刻度旁寫小小的那個詞
    const words = [];
    for (let k = 0; k < n; k++) { const last = words[words.length - 1]; if (last && last.w === T.w[k]) { last.e = T.e[k]; last.t += T.chars[k]; } else words.push({ w: T.w[k], s: T.s[k], e: T.e[k], t: T.chars[k] }); }
    const wfs = Math.max(14, 24 * u * BIG), showTxt = words.length <= 24 && (a1 - a0) / Math.max(1, words.length) > wfs * 0.8;
    for (const wd of words) {
      const x = at(wd.s); if (x > aE + 0.5) break;
      const d = wd.e - wd.s, len = (14 + Math.min(40, d * 30)) * u * BIG, on = now >= wd.s && now < wd.e + 0.05;
      const past = now >= wd.s;
      env.line([pt(x, c), pt(x, c + side * len)], on ? acc : past ? sc.fg : sub, on ? lw * 2.2 : lw, (past ? 0.95 : 0.6) * o, false);
      if (on && d >= 0.45) env.line([pt(x, c + side * len * 0.5), pt(at(wd.e), c + side * len * 0.5)], acc, lw * 1.4, 0.8 * o, false);
      if (showTxt) {
        const ta = (past ? 0.9 : 0.45) * o * E.outCubic(clamp((env.lt - 0.15) / 0.3));
        if (horiz) label(env, wd.t, x + 3 * u, c + side * (len + wfs * 0.7), { size: wfs, alpha: ta, color: on ? acc : sc.fg, align: 'left', font: bodyF(env), track: 0 });
        else label(env, wd.t, c + side * (len + wfs * 0.4), x, { size: wfs, alpha: ta, color: on ? acc : sc.fg, align: side > 0 ? 'left' : 'right', font: bodyF(env), track: 0 });
      }
    }
    // 0.1 秒的小格（只在尺夠長時）
    if (span < 12 && (a1 - a0) / (span * 10) >= 6 * u) for (let q = Math.ceil(tS * 10); q <= tE * 10; q++) {
      const x = at(q / 10); if (x > aE) break;
      const mid = q % 5 === 0;   // 半秒一個中刻度，大小刻度有層次
      env.line([pt(x, c2), pt(x, c2 - side * (mid ? 7 : 3) * u * BIG)], sub, lw * (mid ? 0.9 : 0.7), (mid ? 0.6 : 0.35) * o, false);
    }
    // 游標
    const cx = at(now), cq = clamp((now - tS + 0.25) / 0.25) * (1 - clamp((now - tE) / 0.4));
    if (cq > 0.01) {
      const h = 10 * u * BIG;
      const tri = horiz ? [[cx - h, c - side * h * 1.6], [cx + h, c - side * h * 1.6], [cx, c - side * 2 * u]] : [[c - side * h * 1.6, cx - h], [c - side * h * 1.6, cx + h], [c - side * 2 * u, cx]];
      env.poly(tri, acc, cq * o, false);
      // 游標的髮絲線穿過整把尺＋跟著走的時間讀數
      env.line([pt(cx, c - side * h * 1.6), pt(cx, c + side * h * 2.6)], acc, Math.max(1, lw * 0.6), 0.8 * cq * o, false);
      const rd = (Math.round(now * 100) / 100).toFixed(2), rs = fs * 0.85;
      if (horiz) label(env, rd, cx, c - side * (h * 1.6 + rs * 0.9), { size: rs, alpha: 0.95 * cq * o, color: acc, align: 'center', track: 0.04 });
      else label(env, rd, c - side * (h * 1.6 + rs * 0.4), cx, { size: rs, alpha: 0.95 * cq * o, color: acc, align: side > 0 ? 'right' : 'left', track: 0.04 });
    }
    const la = E.outCubic(clamp((env.lt - 0.2) / 0.3)) * o;
    if (la > 0.01) {
      const fmt = v => (Math.round(v * 100) / 100).toFixed(2);
      if (horiz) {
        label(env, fmt(tS), a0, c - side * fs * 1.1, { size: fs, alpha: la * 0.7, align: 'left' });
        label(env, fmt(tE), a1, c - side * fs * 1.1, { size: fs, alpha: la * 0.7, align: 'right' });
      } else {
        label(env, fmt(tS), c + side * fs * 0.9, a0, { size: fs, alpha: la * 0.8, align: side > 0 ? 'left' : 'right' });
        label(env, fmt(tE), c + side * fs * 0.9, a1, { size: fs, alpha: la * 0.8, align: side > 0 ? 'left' : 'right' });
      }
    }
  },
});

/* =================================================================== 5 esEdgeFall — 窄欄瀑布（layout）
   單欄直書貼著畫面左或右邊緣：這一句從欄頂落下，上一句變淡、繼續往下流出畫面，像一道沿著邊緣的瀑布接力。
   拉丁文改成一個字一列、靠邊對齊。兩側模式下兩半各自貼外側邊緣。 */
function prevText(env) {
  const cut = env.cut, plan = env.plan;
  if (!plan || !plan.cuts || !(cut.index > 0)) return '';
  for (let k = cut.index - 1; k >= 0 && k >= cut.index - 3; k--) {
    const c = plan.cuts[k];
    if (!c || c.line < 0 || c.layout === 'interlude' || c.layout === 'esBeatGrid' || c.recap) continue;
    if (isTwin(env)) return c.companion && typeof c.companion === 'object' ? String(c.companion.text || '') : '';
    return String(c.text || '');
  }
  return '';
}
reg('layout', 'esEdgeFall', { name: '窄欄瀑布', en: 'Edge Waterfall', tags: ['calm', 'editorial', 'emotional'], w: 1, ae: 'vcols', portrait: 0.6, fits: n => n >= 1 && n <= 30,
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['display', 'serif'])), side: rng.pick(['L', 'R']), rule: rng.chance(0.8), prev: rng.chance(0.85) }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env);
    const zs = zoneSide(env);
    const side = zs ? (zs === 'left' ? 'L' : 'R') : Pm.side;
    const txt = String(cut.text || '').trim(); if (!txt) return null;
    const latin = isLatinT(txt);
    const edge = Math.max(W * 0.03, 22 * u), out = outE(env);
    const fall = E.outCubic(clamp(env.lt / Math.max(0.3, (cut.inDur || 0.3) * 1.4)));
    let it, colW;
    if (latin) {
      const rows = txt.split(/\s+/).join('\n');
      const size = Math.min(J.fitSize(rows, Pm.font, W * 0.24, H * 0.6, { lead: 1.1, track: 0.02 }), H * 0.085);
      const m = J.measure({ text: rows, font: Pm.font, size, lead: 1.1, track: 0.02 });
      colW = m.w;
      const x = side === 'L' ? edge : W - edge;
      it = { text: rows, font: Pm.font, size, lead: 1.1, track: 0.02, align: side === 'L' ? 'left' : 'right', x, y: H * 0.07 + m.h / 2, color: sc.fg };
    } else {
      const t1 = txt.replace(/\s+/g, '　');
      const size = Math.min(J.fitSize(t1, Pm.font, W * 0.2, H * 0.62, { vertical: true, track: 0.06 }), H * 0.085, W * 0.09);
      const m = J.measure({ text: t1, font: Pm.font, size, vertical: true, track: 0.06 });
      colW = size;
      const x = side === 'L' ? edge + size * 0.55 : W - edge - size * 0.55;
      it = { text: t1, font: Pm.font, size, vertical: true, track: 0.06, x, y: H * 0.07 + m.h / 2, color: sc.fg };
    }
    const mh = J.measure(it).h;
    it.y -= (1 - fall) * H * 0.08;
    // 上一句：在這一句下面，變淡、慢慢往下流出畫面
    const prev = Pm.prev ? prevText(env).trim() : '';
    if (prev && prev !== txt) {
      const pr = latin ? prev.split(/\s+/).join('\n') : prev.replace(/\s+/g, '　');
      const pit = Object.assign({}, it, { text: pr, color: subOn(sc), _lay: null, _m: null });
      const ph = J.measure(pit).h;
      const y0 = it.y + mh / 2 + it.size * 0.9 + ph / 2;
      const drift = (env.ltb || 0) * H * 0.05 + (1 - fall) * -H * 0.03;
      const a = 0.42 * (1 - E.inCubic(clamp(env.lt / Math.max(0.8, cut.dur * 0.9)))) * out;
      if (a > 0.01) {
        const ctx = env.ctx; ctx.save(); ctx.beginPath(); ctx.rect(-W, it.y + mh / 2 + it.size * 0.35, W * 3, H * 2); ctx.clip();
        env.draw(Object.assign(pit, { y: y0 + drift, alpha: a, ghost: false, plain: true }));
        ctx.restore();
      }
    }
    if (Pm.rule) {
      const rx = side === 'L' ? edge * 0.45 : W - edge * 0.45, e = E.inOutCubic(clamp(env.lt / 0.7)) * out;
      if (e > 0.01) {
        env.line([[rx, H * 0.05], [rx, lerp(H * 0.05, H * 0.95, e)]], subOn(sc), Math.max(1, 1.3 * u), 0.55, false);
        const ty = clamp(it.y - mh / 2, H * 0.05, H * 0.95);
        env.line([[rx, ty], [rx + (side === 'L' ? 1 : -1) * colW * 0.35, ty]], accentOn(sc), Math.max(1.5, 2 * u), 0.9 * e, false);
      }
    }
    return J.mainDraw(env, it);
  },
});

/* =================================================================== 6 esCornerL — L 字轉角（layout）
   整句沿著畫面一側邊緣往下、到底轉彎沿下緣走（└）；或沿上緣走到底轉彎往下（┐）。這個 cut 唱的那一段是實心字，
   同一句其他部分淡淡地留在路徑上（一句被拆成幾個 cut 時，看得出唱到轉角的哪裡）。兩側模式下左半是 └、右半是 ┐，
   一左下一右上把中間的人框起來。轉角一個小方塊，外側一條細線沿路徑描出來。 */
// 這一句（兩側模式是這一半）每個字、哪些字屬於這個 cut
function lineCtx(env) {
  const cut = env.cut;
  let line = String(cut.lineText || cut.text || '').trim();
  const chunk = canonSeq(cut.text);
  let lc = canonSeq(line);
  let at = chunk.length ? findSeq(lc, chunk, 0) : -1;
  if (at < 0) { line = String(cut.text || '').trim(); lc = canonSeq(line); at = 0; }
  const glyphs = [...line];
  let k = 0;
  const idx = glyphs.map(ch => (isWs(ch) ? -1 : k++));
  return { line, glyphs, idx, a: at, b: at + chunk.length, n: lc.length };
}
// 1 個字一個 item 的進退場：mi 用字序（stagger 跟著閱讀順序走）
reg('layout', 'esCornerL', { name: 'L字轉角', en: 'Corner L', tags: ['graphic', 'editorial', 'calm'], w: 1, ae: 'vcols', portrait: 0.8, fits: n => n >= 1 && n <= 30,
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['display', 'serif'])), shape: rng.pick(['bl', 'bl', 'tr']), mark: rng.chance(0.85), ctx: rng.chance(0.85) }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env), out = outE(env);
    const zs = zoneSide(env);
    const shape = zs ? (zs === 'left' ? 'bl' : 'tr') : Pm.shape;
    const L = lineCtx(env);
    if (!L.n) return null;
    const ctxOn = Pm.ctx !== false;
    const mx = Math.max(W * 0.05, 30 * u), my = H * 0.07;
    const Lv = H - my * 2, Lh = W - mx * 2;
    // 每個字沿路徑的前進量（size = 1 時）
    const advOf = (ch, size) => (isSp(ch) ? size * 0.4 : /[A-Za-z0-9]/.test(ch) ? J.measure({ text: ch, font: Pm.font, size }).w + size * 0.06 : size * 1.06);
    const shown = L.glyphs.map((ch, i) => ctxOn || (L.idx[i] >= L.a && L.idx[i] < L.b) || L.idx[i] < 0);
    let tot1 = 0; L.glyphs.forEach((ch, i) => { if (shown[i]) tot1 += advOf(ch, 1); });
    // 全畫面時字可以很大（短句也撐得出 L 形）；兩側模式維持原上限
    const size = Math.max(8 * u, Math.min(zs ? H * 0.085 : H * 0.17, (Lv + Lh - H * 0.1) * (zs ? 0.9 : 0.82) / Math.max(1, tot1 + 0.6)));
    const firstLen = shape === 'bl' ? Lv : Lh;                    // 轉角之前那一段路徑的長度
    // 轉角落在整句的比例位置；字不能超出兩段路徑
    const total = tot1 * size + size * 0.6;
    let d = clamp(firstLen - total * (firstLen / (Lv + Lh)), size * 0.2, Math.max(size * 0.2, Lv + Lh - total));
    const cxV = shape === 'bl' ? mx + size * 0.5 : W - mx - size * 0.5;   // 直的那一段的 x
    const cyH = shape === 'bl' ? H - my - size * 0.5 : my + size * 0.5;   // 橫的那一段的 y
    let turned = false, bb = null;
    const sub = subOn(sc), acc = accentOn(sc), lw = Math.max(1, (zs ? 1.3 : 3.2) * u);
    const ctxA = 0.32 * out * E.outCubic(clamp(env.lt / 0.4));
    // 拉丁字母連成的詞不在轉角斷開：整個詞放不下就先轉彎
    const wordLen = new Array(L.glyphs.length).fill(0);
    for (let i = 0; i < L.glyphs.length; i++) {
      if (!/[A-Za-z0-9'’]/.test(L.glyphs[i]) || (i > 0 && /[A-Za-z0-9'’]/.test(L.glyphs[i - 1]))) continue;
      let w = 0; for (let j = i; j < L.glyphs.length && /[A-Za-z0-9'’]/.test(L.glyphs[j]); j++) if (shown[j]) w += advOf(L.glyphs[j], size);
      wordLen[i] = w;
    }
    L.glyphs.forEach((ch, i) => {
      if (!shown[i]) return;
      const adv = advOf(ch, size);
      if (!turned && (wordLen[i] ? d + Math.min(wordLen[i], firstLen * 0.5) > firstLen : d + adv * 0.5 > firstLen)) { d = firstLen + size * 0.62; turned = true; }
      const c = d + adv / 2; d += adv;
      if (isSp(ch)) return;
      let x, y, vert;
      if (shape === 'bl') {
        if (!turned) { x = cxV; y = my + c; vert = true; } else { x = cxV + (c - firstLen); y = cyH; vert = false; }
      } else if (!turned) { x = mx + c; y = cyH; vert = false; } else { x = cxV; y = my + (c - firstLen); vert = true; }
      const latin = /[A-Za-z0-9]/.test(ch);
      const it = { text: ch, font: Pm.font, size, x, y, rot: vert && latin ? 90 : 0, color: sc.fg };
      const mine = L.idx[i] >= L.a && L.idx[i] < L.b;
      if (mine) bb = J.unionBB(bb, J.mainDraw(env, Object.assign(it, { mi: (L.idx[i] - L.a) * 0.6 })));
      else if (ctxA > 0.01) env.draw(Object.assign(it, { color: sub, alpha: ctxA, ghost: false, plain: true }));
    });
    const e = E.inOutCubic(clamp(env.lt / 0.8)) * out, g = mx * 0.45;
    // 路徑：主線＋往內一點的細副線、沿路的小刻度、兩端菱形；轉角一個實心方塊外加兩圈方框
    const path = shape === 'bl' ? [[g, my * 0.6], [g, H - g], [W - mx * 0.6, H - g]] : [[mx * 0.6, g], [W - g, g], [W - g, H - my * 0.6]];
    const d2 = Math.max(3, lw * 3) * (shape === 'bl' ? 1 : -1);
    const path2 = shape === 'bl' ? [[g + d2, my * 0.6], [g + d2, H - g - d2], [W - mx * 0.6, H - g - d2]] : [[mx * 0.6, g - d2], [W - g + d2, g - d2], [W - g + d2, H - my * 0.6]];
    if (e > 0.01) {
      env.polyPartial(path, e, sub, lw, zs ? 0.5 : 0.8, false);
      env.polyPartial(path2, clamp(e * 1.1 - 0.1), sub, Math.max(1, lw * 0.5), zs ? 0.35 : 0.65, false);
      const step = Math.max(24 * u, H * 0.055), tick = Math.max(4, lw * (zs ? 2.2 : 4));
      const Ls = [Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]), Math.hypot(path[2][0] - path[1][0], path[2][1] - path[1][1])], Lt = Ls[0] + Ls[1];
      for (const [si, p0, p1] of [[0, path[0], path[1]], [1, path[1], path[2]]]) {
        const L = Ls[si], nx = (p1[1] - p0[1]) / L, ny = -(p1[0] - p0[0]) / L;
        for (let dd = step; dd < L - step * 0.5; dd += step) {
          const k = dd / L, x = lerp(p0[0], p1[0], k), y = lerp(p0[1], p1[1], k);
          const big = Math.round(dd / step) % 4 === 0;
          if ((si ? Ls[0] : 0) + dd > e * Lt) break;
          env.line([[x, y], [x + nx * tick * (big ? 2 : 1) * Math.sign(d2), y + ny * tick * (big ? 2 : 1) * Math.sign(d2)]], sub, Math.max(1, lw * 0.6), (big ? 0.7 : 0.45) * out, false);
        }
      }
      if (e > 0.98) for (const pp of [path[0], path[2]]) { const r = Math.max(3, lw * 2.4); env.poly([[pp[0], pp[1] - r * 1.3], [pp[0] + r, pp[1]], [pp[0], pp[1] + r * 1.3], [pp[0] - r, pp[1]]], acc, 0.95 * out, false); }
    }
    if (Pm.mark) {
      const q = E.outBack(clamp((env.lt - 0.15) / 0.3), 2) * out, s2 = size * 0.22 * q;
      const kx = shape === 'bl' ? g : W - g, ky = shape === 'bl' ? H - g : g;
      if (s2 > 0.5) {
        env.rect(kx - s2 / 2, ky - s2 / 2, s2, s2, acc, 1, false);
        env.rrect(kx - s2, ky - s2, s2 * 2, s2 * 2, 0, null, 0.8, false, acc, Math.max(1, lw * 0.6));
        env.rrect(kx - s2 * 1.6, ky - s2 * 1.6, s2 * 3.2, s2 * 3.2, 0, null, 0.45, false, sub, Math.max(1, lw * 0.45));
      }
    }
    return bb;
  },
});

/* =================================================================== 7 esNextLine — 下一句預告（decor）
   下一句以很淡的小字先出現在畫面下緣（兩側模式在左側帶的下緣），方便觀眾跟唱。最後一句沒有下一句，就不畫。 */
const nextCache = new WeakMap();
function nextLineText(env) {
  const plan = env.plan, cut = env.cut;
  if (!plan || !Array.isArray(plan.lines) || !(cut.line >= 0)) return '';
  let m = nextCache.get(plan);
  if (!m) { m = new Map(); nextCache.set(plan, m); }
  if (m.has(cut.line)) return m.get(cut.line);
  let txt = '';
  for (let k = cut.line + 1; k < plan.lines.length; k++) { const l = plan.lines[k]; if (l && !l.interlude && String(l.text || '').trim()) { txt = String(l.text).trim(); break; } }
  m.set(cut.line, txt);
  return txt;
}
reg('decor', 'esNextLine', { name: '下一句預告', en: 'Next Line', tags: ['calm', 'editorial', 'emotional'], w: 1, ae: 'leaders', layer: 'front', subtle: true,
  draw(env, bb0, P) {
    if (isTwin(env)) return;                                 // 兩側模式只畫一份（左側帶）
    const txt = nextLineText(env); if (!txt) return;
    const { W, H, sc } = env, u = U(env), bb = getBB(env, bb0);
    const a = E.outCubic(clamp((env.lt - 0.35) / 0.5)) * outE(env);
    if (a <= 0.01) return;
    const font = bodyF(env), fs = zoneSide(env) ? clamp(H * 0.038, 16 * u, 40 * u) : clamp(H * 0.05, 18 * u, 56 * u), maxW = Math.min(W * 0.86, Math.max(W * 0.3, 620 * u)) - fs * 3.6;   // 留給 NEXT 標籤與箭頭
    let s = Math.min(fs, J.fitSize(txt, font, maxW, fs * 2, { track: 0.06 }));
    let show = txt;
    if (s < fs * 0.62) { s = fs * 0.62; const arr = [...txt]; while (arr.length > 2 && J.measure({ text: arr.join('') + '…', font, size: s, track: 0.06 }).w > maxW) arr.pop(); show = arr.join('') + '…'; }
    const m = J.measure({ text: show, font, size: s, track: 0.06 });
    const y = H - Math.max(H * 0.055, 34 * u);
    if (bb.y1 > y - s) { /* 歌詞本身壓在下緣：預告改放上緣 */ }
    const yy = bb.y1 > y - s * 1.2 && bb.y0 > H * 0.2 ? Math.max(H * 0.055, 34 * u) : y;
    const zs = zoneSide(env);
    // 前面一個 NEXT 小標籤（強調色細框）＋箭頭，文字下一條細線、尾端一顆菱形
    const mono = monoF(env), ls = s * 0.5, lm = J.measure({ text: 'NEXT', font: mono, size: ls, track: 0.2 });
    const pw = lm.w + ls * 1.2, ph = ls * 1.7, gapP = s * 0.45, arrowW = s * 1.05, tot = pw + gapP + arrowW + m.w;
    const x0 = zs ? clamp(W * 0.06, 0, W) : clamp((bb.x0 + bb.x1) / 2 - tot / 2, W * 0.03, Math.max(W * 0.03, W * 0.97 - tot));
    const acc = accentOn(sc), e2 = E.outCubic(clamp((env.lt - 0.45) / 0.5));
    env.rrect(x0, yy - ph / 2, pw, ph, ph / 2, null, 0.85 * a, false, acc, Math.max(1, s * 0.06));
    env.draw({ text: 'NEXT', font: mono, size: ls, x: x0 + pw / 2, y: yy, track: 0.2, color: acc, alpha: 0.9 * a, ghost: false, plain: true });
    const xa = x0 + pw + gapP;
    label(env, '›', xa, yy, { size: s * 1.1, alpha: 0.75 * a, color: acc, font, track: 0 });
    env.draw({ text: show, font, size: s, x: xa + arrowW, y: yy, align: 'left', track: 0.06, color: sc.fg, alpha: 0.55 * a, ghost: false, plain: true });
    if (e2 > 0.01) {
      const ly = yy + s * 0.72, lx0 = xa + arrowW, lx1 = lx0 + m.w * e2;
      env.line([[lx0, ly], [lx1, ly]], subOn(sc), Math.max(1, s * 0.05), 0.6 * a, false);
      const r = s * 0.12; env.poly([[lx1, ly - r * 1.3], [lx1 + r, ly], [lx1, ly + r * 1.3], [lx1 - r, ly]], acc, 0.9 * a, false);
    }
    void P;
  },
});

/* =================================================================== 8 esChunlian — 春聯（layout）
   句子拆成上下聯，直書在左右兩條長框裡（上聯在右、下聯在左；拉丁文上聯在左），橫批在上方寫歌名（2–8 字時）。
   長框上下各一條回紋帶收邊、四角角花；橫批做成匾額（內框、角飾、吊繩）。
   只用細的雙線框，不鋪紅底。兩側模式下兩半各一條，橫批省略（上緣中央在保留區內）。 */
// 把一句拆成兩段：拉丁文／韓文的詞不從中間切開，只在詞與詞、或中日文字與字之間切
function armSplit(txt, ratio) {
  const t = txt.trim();
  const toks = t.match(/[A-Za-z0-9'’\-À-ɏ가-힯]+|\s+|./gu) || [];
  const len = x => (/^\s+$/.test(x) ? 0 : [...x].length);
  const tot = toks.reduce((a, x) => a + len(x), 0);
  if (toks.filter(x => len(x)).length < 2) return [t, ''];
  let acc = 0, best = -1, bd = 1e9;
  for (let k = 1; k < toks.length; k++) {
    acc += len(toks[k - 1]);
    if (!len(toks[k]) || acc === 0 || acc === tot) continue;
    const d = Math.abs(acc / tot - ratio) - (/^\s+$/.test(toks[k - 1]) ? 0.08 : 0);
    if (d < bd) { bd = d; best = k; }
  }
  if (best < 0) return [t, ''];
  return [toks.slice(0, best).join('').trim(), toks.slice(best).join('').trim()];
}
function halves(txt) {
  const t = txt.trim();
  if (isLatinT(t) && /\s/.test(t)) return armSplit(t, 0.5);
  const words = J.chunkText ? J.chunkText(t).map(String) : [t];
  if (words.length >= 2) {
    const L = w => [...w.replace(/\s+/g, '')].length, tot = words.reduce((a, w) => a + L(w), 0);
    let acc = 0, best = 1, bd = 1e9;
    for (let k = 1; k < words.length; k++) { acc += L(words[k - 1]); const d = Math.abs(acc - tot / 2); if (d < bd) { bd = d; best = k; } }
    const sep = /[A-Za-z]/.test(t) ? ' ' : '';
    return [words.slice(0, best).join(sep).trim(), words.slice(best).join(sep).trim()];
  }
  return armSplit(t, 0.5);
}
function strip(env, x, y0, y1, w, e, sc, lw) {
  if (e <= 0.01) return;
  const yE = lerp(y0, y1, e);
  const sub = subOn(sc), acc = accentOn(sc);
  env.polyPartial([[x - w / 2, y0], [x - w / 2, y1]], e, acc, lw, 0.9, false);
  env.polyPartial([[x + w / 2, y0], [x + w / 2, y1]], e, acc, lw, 0.9, false);
  env.line([[x - w / 2, y0], [x + w / 2, y0]], acc, lw, 0.9 * Math.min(1, e * 4), false);
  if (e > 0.98) env.line([[x - w / 2, y1], [x + w / 2, y1]], acc, lw, 0.9, false);
  const g = w * 0.09;
  env.line([[x - w / 2 + g, y0 + g], [x - w / 2 + g, Math.max(y0 + g, yE - g)]], sub, lw * 0.7, 0.55, false);
  env.line([[x + w / 2 - g, y0 + g], [x + w / 2 - g, Math.max(y0 + g, yE - g)]], sub, lw * 0.7, 0.55, false);
  // 上下收邊的回紋帶＋四角角花（框描完才長出來）
  const f = clamp((e - 0.55) / 0.45);
  if (f > 0.01) {
    const h = w * 0.16;
    keyBand(env, x - w / 2 + g * 1.6, x + w / 2 - g * 1.6, y0 + g * 1.5, h, f, acc, Math.max(1, lw * 0.75), 0.85);
    keyBand(env, x - w / 2 + g * 1.6, x + w / 2 - g * 1.6, y1 - g * 1.5 - h, h, f, acc, Math.max(1, lw * 0.75), 0.85);
    const r = w * 0.07 * E.outBack(f, 2);
    for (const [cx, cy, dx, dy] of [[x - w / 2, y0, 1, 1], [x + w / 2, y0, -1, 1], [x - w / 2, y1, 1, -1], [x + w / 2, y1, -1, -1]]) cornerFlower(env, cx, cy, dx, dy, r, acc, sub, lw);
  }
}
/* 回紋帶：寬 x0..x1、高 h，一格一個「回」字形，連續不斷頭；e 0..1 由左往右描出 */
function keyBand(env, x0, x1, y, h, e, col, lw, a) {
  const n = Math.max(1, Math.floor((x1 - x0) / (h * 1.15))), cw = (x1 - x0) / n, pts = [[x0, y + h]];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * cw, k = cw * 0.86;
    pts.push([x, y], [x + k, y], [x + k, y + h * 0.7], [x + k * 0.36, y + h * 0.7], [x + k * 0.36, y + h * 0.36], [x + k * 0.64, y + h * 0.36], [x + k * 0.64, y + h], [x + cw, y + h]);
  }
  env.polyPartial(pts, e, col, lw, a, false);
}
/* 角花：一顆菱形＋兩道往兩邊捲的小弧（dx, dy＝往框內的方向） */
function cornerFlower(env, cx, cy, dx, dy, r, col, sub, lw) {
  if (r < 0.6) return;
  env.poly([[cx, cy - r * 1.3], [cx + r, cy], [cx, cy + r * 1.3], [cx - r, cy]], col, 0.95, false);
  const arc = (ox, oy, a0, a1) => { const p = []; for (let k = 0; k <= 8; k++) { const a = (a0 + (a1 - a0) * k / 8) * DEG; p.push([ox + Math.cos(a) * r * 1.4, oy + Math.sin(a) * r * 1.4]); } return p; };
  const ax = dx > 0 ? 0 : 180, ay = dy > 0 ? 90 : 270;
  env.line(arc(cx + dx * r * 2.2, cy, ax + 180 - 60 * dx * dy, ax + 180 + 120 * dx * dy), sub, Math.max(1, lw * 0.6), 0.75, false);
  env.line(arc(cx, cy + dy * r * 2.2, ay + 180 - 60 * dx * dy, ay + 180 + 120 * dx * dy), sub, Math.max(1, lw * 0.6), 0.75, false);
}
function stripText(env, txt, font, x, y0, y1, w, mi, color) {
  const chars = [...txt.replace(/\s+/g, '')];
  const n = chars.length; if (!n) return null;
  if (isLatinT(txt)) {
    const size = Math.min(w * 0.62, J.fitSize(txt, font, (y1 - y0) * 0.9, w * 0.7, { track: 0.04 }));
    return J.mainDraw(env, { text: txt, font, size, x, y: (y0 + y1) / 2, rot: 90, track: 0.04, color, mi });
  }
  const H = y1 - y0, size = Math.min(w * 0.66, H / n * 0.82);
  // 春聯的字在長框裡上下均分（字少時字距拉開）
  const track = Math.max(0.04, Math.min(1.2, (H * 0.9 / n - size) / size));
  return J.mainDraw(env, { text: chars.join(''), font, size, x, y: (y0 + y1) / 2, vertical: true, track, color, mi });
}
reg('layout', 'esChunlian', { name: '春聯', en: 'Spring Couplet', tags: ['calm', 'editorial', 'emotional'], w: 1, ae: 'vcols', treat: 'safe', portrait: 0.5, fits: n => n >= 2 && n <= 24,
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['serif', 'display', 'serif'])), banner: rng.chance(0.85) }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env), out = outE(env);
    const txt = String(cut.text || '').trim(); if (!txt) return null;
    const lw = Math.max(1, 1.4 * u), e = E.inOutCubic(clamp(env.lt / 0.7)) * out;
    const zs = zoneSide(env);
    const y0 = H * 0.17, y1 = H * 0.93;
    let bb = null;
    if (zs) {
      const w = Math.min(env.W * 0.32, H * 0.1), x = zs === 'left' ? W * 0.3 : W * 0.7;
      strip(env, x, y0, y1, w, e, sc, lw);
      return stripText(env, txt, Pm.font, x, y0 + w * 0.25, y1 - w * 0.25, w, 0, sc.fg);
    }
    const [h1, h2] = halves(txt);
    const latin = isLatinT(txt);
    const w = Math.min(W * 0.075, H * 0.11);
    const xR = W - Math.max(W * 0.07, w * 0.9), xL = Math.max(W * 0.07, w * 0.9);
    const first = latin ? xL : xR, second = latin ? xR : xL;
    strip(env, first, y0, y1, w, e, sc, lw);
    strip(env, second, y0, y1, w, E.inOutCubic(clamp((env.lt - 0.12) / 0.7)) * out, sc, lw);
    bb = J.unionBB(bb, stripText(env, h1, Pm.font, first, y0 + w * 0.25, y1 - w * 0.25, w, 0, sc.fg));
    if (h2) bb = J.unionBB(bb, stripText(env, h2, Pm.font, second, y0 + w * 0.25, y1 - w * 0.25, w, 3, sc.fg));
    // 橫批：歌名（2–8 個字才寫，不然只留框）
    const title = env.plan && env.plan.title ? String(env.plan.title).trim() : '';
    const tn = J.glyphCount(title);
    if (Pm.banner && title && tn >= 2 && tn <= 8) {
      const bw = Math.min(W * 0.3, tn * H * 0.06 + H * 0.06), bh = w * 0.8, by = H * 0.075, bx = W / 2;
      const eb = E.inOutCubic(clamp((env.lt - 0.25) / 0.6)) * out;
      if (eb > 0.01) {
        const acc = accentOn(sc);
        env.polyPartial([[bx - bw / 2, by - bh / 2], [bx + bw / 2, by - bh / 2], [bx + bw / 2, by + bh / 2], [bx - bw / 2, by + bh / 2], [bx - bw / 2, by - bh / 2]], eb, acc, lw, 0.9, false);
        // 匾額：內框副線、四角菱形、上方吊繩三角（像掛起來的一塊匾）
        const g2 = bh * 0.14, f2 = clamp((eb - 0.5) / 0.5);
        if (f2 > 0.01) {
          env.rrect(bx - bw / 2 + g2, by - bh / 2 + g2, bw - g2 * 2, bh - g2 * 2, 0, null, 0.6 * f2, false, subOn(sc), Math.max(1, lw * 0.6));
          for (const [cx, cy] of [[bx - bw / 2, by - bh / 2], [bx + bw / 2, by - bh / 2], [bx - bw / 2, by + bh / 2], [bx + bw / 2, by + bh / 2]]) { const r = bh * 0.09 * E.outBack(f2, 2); env.poly([[cx, cy - r * 1.3], [cx + r, cy], [cx, cy + r * 1.3], [cx - r, cy]], acc, 0.95, false); }
          const hy = Math.max(4, by - bh / 2 - bh * 0.42);
          env.polyPartial([[bx - bw * 0.3, by - bh / 2], [bx, hy], [bx + bw * 0.3, by - bh / 2]], f2, subOn(sc), Math.max(1, lw * 0.7), 0.7, false);
          env.circle(bx, hy, Math.max(1.5, bh * 0.06), acc, null, 0, 0.95 * f2, false);
        }
        const ts = Math.min(bh * 0.62, J.fitSize(title, Pm.font, bw * 0.86, bh * 0.7, { track: 0.3 }));
        env.draw({ text: title, font: Pm.font, size: ts, x: bx, y: by, track: 0.3, color: sc.fg, alpha: eb * 0.9, ghost: false, plain: true });
      }
    }
    return bb;
  },
});

/* =================================================================== 9 esWindowGrille — 鐵窗花角飾（decor）
   台式鐵窗花當角落裝飾：雙線外框沿邊延伸一段菱形花邊，角內是六種窗花母題之一（扇形、梅花、菱格、回紋、銅錢、捲草），
   主線描完描副線、最後點上節點，停留時一點流光沿外框走，退場沿原路收回。放在歌詞外框相對的兩個角外側。 */
/* 窗花圖樣：以外角為原點、往 (+x, +y) 展開（之後依角落翻轉），單位 px。
   回傳 { main: 主線（強調色、粗）, fine: 副線（副色、細）, nodes: [[x, y, 'd'|'o'|'p', 大小倍率]] }。
   外框是雙線的 L，沿兩邊再延伸一段花邊（菱形節點一路排過去、尾端一顆釘頭）；角內放一種台式鐵窗花母題：
   v0 扇形（三圈同心扇＋輻條＋外圈花瓣）、v1 梅花、v2 菱格、v3 回紋（不斷頭的方迴紋）、v4 銅錢、v5 捲草。
   同一組 (v, s) 只算一次（模組層快取），每幀只畫。 */
const GRC = new Map();
function grillePaths(v, s) {
  const key = v + '|' + Math.round(s);
  const hit = GRC.get(key); if (hit) return hit;
  const main = [], fine = [], nodes = [];
  const g = s * 0.085, B = s * 1.85;                               // 雙線間距、花邊延伸到多遠
  main.push([[0, B], [0, 0], [B, 0]]);                               // 外框 L
  fine.push([[g, B], [g, g], [B, g]]);                               // 內側副線
  // 花邊：兩條線之間一路排菱形，尾端釘頭
  for (let x = s * 1.08; x < B - g; x += s * 0.17) { nodes.push([x, g / 2, 'd', 0.55]); nodes.push([g / 2, x, 'd', 0.55]); }
  nodes.push([B, g / 2, 'p', 1], [g / 2, B, 'p', 1]);
  // 角內的方框（一片窗花的邊）
  const q = s * 0.96;
  fine.push([[g * 2, q], [q, q], [q, g * 2]]);
  const arc = (cx, cy, r, a0, a1, n = 16) => { const p = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return p; };
  const o = g * 2, Q = Math.PI / 2;
  if (v === 0) {
    const r1 = s * 0.84, r2 = s * 0.6, r3 = s * 0.3;
    main.push(arc(o, o, r1, 0, Q, 18)); fine.push(arc(o, o, r2, 0, Q, 14), arc(o, o, r3, 0, Q, 10));
    const K = 6;
    for (let k = 1; k < K; k++) { const a = k / K * Q; fine.push([[o + Math.cos(a) * r3, o + Math.sin(a) * r3], [o + Math.cos(a) * r1, o + Math.sin(a) * r1]]); nodes.push([o + Math.cos(a) * r1, o + Math.sin(a) * r1, 'o', 0.8]); }
    // 花瓣：相鄰輻條之間往外鼓一小圈
    for (let k = 0; k < K; k++) { const a0 = k / K * Q, a1 = (k + 1) / K * Q, am = (a0 + a1) / 2; const pc = [o + Math.cos(am) * r2 * 1.12, o + Math.sin(am) * r2 * 1.12]; fine.push(arc(pc[0], pc[1], s * 0.07, 0, Math.PI * 2, 12)); }
    nodes.push([o, o, 'd', 1.4]);
  } else if (v === 1) {
    const cx = s * 0.52, cy = s * 0.52, R = s * 0.17, pr = s * 0.11;
    for (let k = 0; k < 5; k++) { const a = -Q + k / 5 * Math.PI * 2; fine.push(arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, pr, 0, Math.PI * 2, 14)); }
    main.push(arc(cx, cy, s * 0.36, Math.PI * 0.9, Math.PI * 2.1, 20));
    fine.push([[o, o], [cx - s * 0.2, cy - s * 0.2]], [[s * 0.9, o], [cx + s * 0.18, cy - s * 0.12]], [[o, s * 0.9], [cx - s * 0.12, cy + s * 0.18]]);
    nodes.push([cx, cy, 'o', 1.5]);
    for (let k = 0; k < 5; k++) { const a = -Q + (k + 0.5) / 5 * Math.PI * 2; nodes.push([cx + Math.cos(a) * s * 0.29, cy + Math.sin(a) * s * 0.29, 'o', 0.5]); }
  } else if (v === 2) {
    const n = 4, st = (q - o) / n;
    for (let k = 1; k <= n * 2 - 1; k++) {
      const d = k * st;
      fine.push([[o + Math.max(0, d - (q - o)), o + Math.min(d, q - o)], [o + Math.min(d, q - o), o + Math.max(0, d - (q - o))]]);
    }
    main.push([[o, o + (q - o) / 2], [o + (q - o) / 2, o], [q, o + (q - o) / 2], [o + (q - o) / 2, q], [o, o + (q - o) / 2]]);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) if ((i + j) % 2 === 0 && i + j > 0) nodes.push([o + i * st, o + j * st, 'd', 0.6]);
    nodes.push([o + (q - o) / 2, o + (q - o) / 2, 'o', 1.3]);
  } else if (v === 3) {
    // 回紋：從角往內繞的方迴紋，兩組沿兩邊排開（不斷頭）
    const m = (x0, y0, w, dir) => {
      const p = [[x0, y0]], c = w / 5;
      const steps = dir ? [[w, 0], [0, w], [-w + c, 0], [0, -w + 2 * c], [w - 3 * c, 0], [0, w - 4 * c]] : [[0, w], [w, 0], [0, -w + c], [-w + 2 * c, 0], [0, w - 3 * c], [w - 4 * c, 0]];
      let x = x0, y = y0; for (const [dx, dy] of steps) { x += dx; y += dy; p.push([x, y]); } return p;
    };
    const w = (q - o) * 0.46;
    main.push(m(o, o, w, true)); fine.push(m(o + w * 1.08, o, w, true), m(o, o + w * 1.08, w, false), m(o + w * 1.08, o + w * 1.08, w * 0.9, true));
    nodes.push([o + w * 1.04, o + w * 1.04, 'd', 1.2]);
  } else if (v === 4) {
    const cx = s * 0.52, cy = s * 0.52, R = s * 0.3, h = s * 0.1;
    main.push(arc(cx, cy, R, 0, Math.PI * 2, 28)); fine.push(arc(cx, cy, R * 0.8, 0, Math.PI * 2, 24));
    fine.push([[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h], [cx - h, cy - h]]);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; nodes.push([cx + Math.cos(a) * R * 1.18, cy + Math.sin(a) * R * 1.18, k % 2 ? 'o' : 'd', 0.6]); }
    fine.push([[o, o], [cx - R * 0.7, cy - R * 0.7]], [[q, o + s * 0.1], [cx + R * 0.72, cy - R * 0.68]], [[o + s * 0.1, q], [cx - R * 0.68, cy + R * 0.72]]);
  } else {
    fine.push([[s * 0.18, s * 0.18], [s * 0.62, s * 0.18], [s * 0.62, s * 0.62], [s * 0.18, s * 0.62], [s * 0.18, s * 0.18]]);
    for (const [ox, oy, d] of [[s * 0.62, s * 0.4, 1], [s * 0.4, s * 0.62, -1]]) {
      const sp = [];
      for (let k = 0; k <= 26; k++) { const a = k / 26 * Math.PI * 1.8, r = s * 0.22 * (1 - k / 34); sp.push(d > 0 ? [ox + Math.sin(a) * r + r * 0.2, oy - Math.cos(a) * r + r] : [ox - Math.cos(a) * r + r, oy + Math.sin(a) * r + r * 0.2]); }
      main.push(sp);
    }
    fine.push([[s * 0.18, s * 0.4], [s * 0.62, s * 0.4]], [[s * 0.4, s * 0.18], [s * 0.4, s * 0.62]]);
    nodes.push([s * 0.4, s * 0.4, 'd', 1.2], [s * 0.18, s * 0.18, 'o', 0.7], [s * 0.62, s * 0.62, 'o', 0.7]);
  }
  const r = { main, fine, nodes };
  if (GRC.size > 64) GRC.clear();
  GRC.set(key, r);
  return r;
}
/* 節點：菱形 d、圓點 o、釘頭 p（圓點外加一圈） */
function ornNode(env, x, y, kind, r, col, a) {
  if (r < 0.4 || a <= 0.01) return;
  if (kind === 'd') env.poly([[x, y - r * 1.25], [x + r, y], [x, y + r * 1.25], [x - r, y]], col, a, false);
  else if (kind === 'p') { env.circle(x, y, r * 0.75, col, null, 0, a, false); env.circle(x, y, r * 1.5, null, col, Math.max(1, r * 0.35), a * 0.8, false); }
  else env.circle(x, y, r, col, null, 0, a, false);
}
/* 沿折線取第 u（0..1）段落的位置（流光用） */
function polyAt(pts, u) {
  let L = 0; const seg = [];
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
  let rem = L * clamp(u);
  for (let i = 1; i < pts.length; i++) { if (rem <= seg[i - 1]) { const k = seg[i - 1] ? rem / seg[i - 1] : 0; return [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]; } rem -= seg[i - 1]; }
  return pts[pts.length - 1];
}
reg('decor', 'esWindowGrille', { name: '鐵窗花', en: 'Window Grille Corners', tags: ['graphic', 'editorial', 'calm'], w: 1, ae: 'brackets', layer: 'front',
  draw(env, bb0, P) {
    const bb = getBB(env, bb0), { W, H, sc } = env, u = U(env), o = outE(env);
    if (o <= 0.01) return;
    const bh = bb.y1 - bb.y0, bwid = bb.x1 - bb.x0;
    const full = !(env.plan && env.plan.centerFree);
    const s = full ? clamp(Math.min(bh, bwid) * 1.1, 150 * u, 300 * u) : clamp(Math.min(bh, bwid) * 0.7, 64 * u, 150 * u), pad = 16 * u;
    const lw = Math.max(1.2, (full ? 3.4 : 1.8) * u), sub = subOn(sc), acc = accentOn(sc), fg = sc.fg;
    const v = (P.v | 0) % 6;
    const G = grillePaths(v, s), B = s * 1.85;
    // 退場時線條沿原路收回（不是整片淡出）
    const back = E.inOutCubic(clamp(env.pOut * 1.15));
    const corners = P.corner ? [[-1, -1], [1, 1]] : [[1, -1], [-1, 1]];
    corners.forEach(([sx, sy], ci) => {
      let ox = sx < 0 ? bb.x0 - pad : bb.x1 + pad, oy = sy < 0 ? bb.y0 - pad : bb.y1 + pad;
      ox = clamp(ox, s * (sx < 0 ? 1 : 0) + 4 * u, W - s * (sx > 0 ? 1 : 0) - 4 * u);
      oy = clamp(oy, s * (sy < 0 ? 1 : 0) + 4 * u, H - s * (sy > 0 ? 1 : 0) - 4 * u);
      const Cx = ox + sx * s, Cy = oy + sy * s;
      const map = ([x, y]) => [Cx - sx * x, Cy - sy * y];
      // 花邊不能伸出畫面：按畫面裁短
      const lim = Math.max(s, Math.min(B, sx > 0 ? Cx - 4 * u : W - 4 * u - Cx, sy > 0 ? Cy - 4 * u : H - 4 * u - Cy));
      const cut = (p) => p.map(([x, y]) => [Math.min(x, lim), Math.min(y, lim)]);
      const t0 = 0.06 + ci * 0.14;
      // 1 外框主線先描、2 副線與母題依序、3 節點最後點上
      G.main.forEach((path, k) => {
        const e = E.outCubic(clamp((env.lt - t0 - k * 0.07) / 0.45)) * (1 - back);
        if (e > 0.01) env.polyPartial(cut(path).map(map), e, acc, k === 0 ? lw * 1.35 : lw * 1.1, 0.95 * o, false);
      });
      G.fine.forEach((path, k) => {
        const e = E.outCubic(clamp((env.lt - t0 - 0.12 - k * 0.04) / 0.4)) * (1 - back);
        if (e > 0.01) env.polyPartial(cut(path).map(map), e, sub, Math.max(1, lw * 0.55), 0.75 * o, false);
      });
      const nr = Math.max(1.6, s * 0.028);
      G.nodes.forEach(([x, y, kind, k2], k) => {
        if (x > lim + 0.5 || y > lim + 0.5) return;
        const q = E.outBack(clamp((env.lt - t0 - 0.5 - k * 0.012) / 0.22), 2.4) * (1 - back);
        if (q <= 0.01) return;
        const [px, py] = map([x, y]);
        ornNode(env, px, py, kind, nr * k2 * q, kind === 'd' && k2 > 1 ? fg : acc, o);
      });
      // 停留：一點流光沿外框慢慢走（很輕，不閃）
      const hold = clamp((env.lt - t0 - 0.9) / 0.4) * (1 - back);
      if (hold > 0.01) {
        const frame = cut(G.main[0]).map(map), uu = ((env.ltb || env.lt) * 0.18 + ci * 0.5) % 1;
        const tail = 0.06;
        const pts = []; for (let k = 0; k <= 6; k++) pts.push(polyAt(frame, clamp(uu - tail + tail * k / 6)));
        env.line(pts, fg, lw * 1.6, 0.55 * hold * o, false);
        const hp = polyAt(frame, uu); env.circle(hp[0], hp[1], lw * 1.3, fg, null, 0, 0.8 * hold * o, false);
      }
    });
  },
});

/* =================================================================== 10 esBeatGrid — 間奏數拍格（special layout，只給間奏卡用）
   一排小方格逐格填滿，最後一格剛好在下一句開唱時填上。全畫面時在下緣；兩側模式拆在左右兩條帶的下緣，中央不畫。 */
reg('layout', 'esBeatGrid', { name: '数拍格', en: 'Beat Grid', special: true, fits: () => false, tags: ['calm'], ae: 'center',
  plan: () => ({ variant: 'grid' }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, u = U(env);
    const beat = cut.params && cut.params.beat > 0.2 ? cut.params.beat : 0;
    const D = Math.max(0.6, cut.dur - 0.05);
    let n, per;
    if (beat) { const k = Math.max(1, Math.round(0.55 / beat)); per = beat * k; n = clamp(Math.round(D / per), 2, 24); per = D / n; }
    else { n = clamp(Math.round(D / 0.6), 3, 16); per = D / n; }
    const lt = env.lt, filled = Math.floor(clamp(lt / per, 0, n) + 1e-6);
    const a = E.outCubic(clamp(lt / 0.3)) * (1 - E.inCubic(clamp((lt - D + 0.12) / 0.17)));
    if (a <= 0.01) return { x0: W * 0.4, x1: W * 0.6, y0: H * 0.85, y1: H * 0.9, cx: W / 2, cy: H * 0.87, boxes: [] };
    const sides = !!(env.plan && env.plan.centerFree);
    const acc = accentOn(sc), sub = subOn(sc), lw = Math.max(1, 1.4 * u);
    const y = H * 0.87;
    const bands = sides ? [[W * 0.05, W * 0.31], [W * 0.69, W * 0.95]] : [[W * 0.3, W * 0.7]];
    const perBand = sides ? [Math.ceil(n / 2), n - Math.ceil(n / 2)] : [n];
    const cell = Math.min(H * (sides ? 0.042 : 0.058), ...bands.map(([x0, x1], k) => (x1 - x0) / Math.max(1, perBand[k] * 1.5)));
    const gap = cell * 0.5;
    let idx = 0, bb = null;
    bands.forEach(([x0, x1], k) => {
      const m = perBand[k]; if (!m) return;
      const tot = m * cell + (m - 1) * gap;
      const sx = sides ? (k === 0 ? x1 - tot : x0) : (x0 + x1) / 2 - tot / 2;
      env.line([[sx - gap, y + cell * 0.95], [sx + tot + gap, y + cell * 0.95]], sub, lw, 0.45 * a, false);
      // 譜線式的層次：上方一條細副線、兩端菱形端點、每 4 格一條小節線
      env.line([[sx - gap, y - cell * 0.95], [sx + tot + gap, y - cell * 0.95]], sub, Math.max(1, lw * 0.6), 0.3 * a, false);
      for (const ex of [sx - gap, sx + tot + gap]) { const r = cell * 0.13; env.poly([[ex, y + cell * 0.95 - r * 1.3], [ex + r, y + cell * 0.95], [ex, y + cell * 0.95 + r * 1.3], [ex - r, y + cell * 0.95]], acc, a, false); }
      for (let j = 4; j < m; j += 4) { const bx = sx + j * (cell + gap) - gap / 2; env.line([[bx, y - cell * 0.95], [bx, y + cell * 0.95]], sub, Math.max(1, lw * 0.9), 0.6 * a, false); }
      for (let j = 0; j < m; j++, idx++) {
        const x = sx + j * (cell + gap);
        const on = idx < filled, next = idx === filled;
        env.rrect(x, y - cell / 2, cell, cell, cell * 0.12, null, a * (on ? 0.95 : 0.6), false, on ? acc : sub, lw);
        if (on) {
          const tIn = (idx + 1) * per, q = E.outBack(clamp((lt - tIn + per) / Math.min(0.18, per * 0.6)), 1.8);
          const f = cell * 0.62 * Math.min(1, q);
          env.rect(x + cell / 2 - f / 2, y - f / 2, f, f, acc, a, false);
        } else if (next) {
          // 正在數的那一格：由下往上慢慢灌滿（淡），格下標出這是小節裡的第幾拍
          const q = clamp((lt % per) / per);
          env.rect(x + cell * 0.14, y + cell * 0.36 - (cell * 0.72) * q, cell * 0.72, (cell * 0.72) * q, acc, a * 0.28, false);
          env.rect(x + cell * 0.18, y + cell * 0.32, (cell * 0.64) * q, Math.max(1, cell * 0.08), acc, a * 0.8, false);
          env.draw({ text: String((idx % 4) + 1), font: monoF(env), size: Math.max(8, cell * 0.55), x: x + cell / 2, y: y + cell * 1.45, color: acc, alpha: a * 0.9, ghost: false, plain: true });
        }
        bb = J.unionBB(bb, { x0: x, x1: x + cell, y0: y - cell / 2, y1: y + cell / 2, boxes: [] });
      }
    });
    return bb || { x0: W * 0.4, x1: W * 0.6, y0: H * 0.85, y1: H * 0.9, cx: W / 2, cy: H * 0.87, boxes: [] };
  },
});

/* =================================================================== 11 esRepeatMark — 重複計數印（decor）
   同一句歌詞第 2、3… 次出現時，在歌詞外框的一角蓋一個圓形戳記「×2」「×3」（齒邊外圈、內圈、REPEAT 小字）。次數直接從 plan.lines 算
   （跟上游 unify 判斷重複句一樣，去掉空白與標點再比）。第一次出現不畫。 */
const repCache = new WeakMap();
const normLine = t => String(t || '').replace(/[\s、。，．,.!！?？…・「」『』（）()"'“”‘’~〜ー―-]/g, '');
function repeatCount(env) {
  const plan = env.plan, li = env.cut.line;
  if (!plan || !Array.isArray(plan.lines) || !(li >= 0)) return 1;
  let arr = repCache.get(plan);
  if (!arr) {
    const seen = new Map();
    arr = plan.lines.map(l => { const k = normLine(l && l.text); if (!k || k.length < 2 || (l && l.interlude)) return 1; const c = (seen.get(k) || 0) + 1; seen.set(k, c); return c; });
    repCache.set(plan, arr);
  }
  return arr[li] || 1;
}
reg('decor', 'esRepeatMark', { name: '重複計數印', en: 'Repeat Stamp', tags: ['pop', 'editorial', 'graphic'], w: 1, ae: 'counter', layer: 'front', subtle: true,
  draw(env, bb0, P) {
    if (isTwin(env)) return;
    const k = repeatCount(env); if (k < 2) return;
    const bb = getBB(env, bb0), { W, H, sc } = env, u = U(env);
    const q = E.outBack(clamp((env.lt - 0.12) / 0.32), 2.2), o = outE(env);
    if (q <= 0.01 || o <= 0.01) return;
    const full = !(env.plan && env.plan.centerFree);
    // 圓形戳記：齒邊外圈（印泥不均的缺口）＋細內圈＋上方小字 REPEAT＋中央 ×N＋下方三顆菱形；蓋下去時壓過頭再回彈，落下那一刻外擴一圈印痕
    const txt = '×' + k, font = monoF(env), fs = full ? clamp(H * 0.085, 30 * u, 96 * u) : clamp(H * 0.036, 16 * u, 40 * u);
    const R = fs * (full ? 1.3 : 0.9), pad = 10 * u, seed = (P.seed | 0) + k;
    let cx = P.right === false ? bb.x0 - pad - R : bb.x1 + pad + R, cy = bb.y0 - pad * 0.4;
    if (cx + R > W - 8 * u || cx - R < 8 * u) cx = P.right === false ? bb.x1 + pad + R : bb.x0 - pad - R;
    cx = clamp(cx, R * 1.15 + 8 * u, W - R * 1.15 - 8 * u); cy = clamp(cy, R * 1.15 + 8 * u, H - R * 1.15 - 8 * u);
    const qc = clamp(q), sc2 = lerp(1.9, 1, qc), rot = -10 + (1 - qc) * -12;
    const ctx = env.ctx, acc = accentOn(sc), a = o * Math.min(1, q * 1.4), lw = Math.max(1.4, R * 0.085);
    // 印痕：落下後 0.35 秒內外擴一圈（一次，不閃）
    const land = env.lt - 0.12 - 0.32 * 0.55;
    if (land > 0 && land < 0.35) env.circle(cx, cy, R * (1.05 + land * 1.6), null, acc, Math.max(1, lw * 0.5), (1 - land / 0.35) * 0.5 * o, false);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot * DEG); ctx.scale(sc2, sc2);
    // 外圈：分成幾段、段與段之間留印泥沒沾到的小缺口
    const segs = 7;
    for (let i = 0; i < segs; i++) {
      const g0 = J.r(seed, i, 3) * 7, a0 = i / segs * 360 + g0, a1 = (i + 1) / segs * 360 - 2 - J.r(seed, i, 5) * 5;
      env.arc(0, 0, R, a0, a1, acc, lw, a, false);
    }
    // 齒邊
    const N = full ? 40 : 28;
    for (let i = 0; i < N; i++) { const an = i / N * J.TAU, c = Math.cos(an), s2 = Math.sin(an); env.line([[c * R * 1.06, s2 * R * 1.06], [c * R * 1.15, s2 * R * 1.15]], acc, Math.max(1, lw * 0.45), a * 0.85, false); }
    env.circle(0, 0, R * 0.8, null, acc, Math.max(1, lw * 0.35), a * 0.8, false);
    env.draw({ text: txt, font, size: R * 0.62, x: 0, y: R * 0.06, track: 0.02, color: acc, alpha: a, ghost: false, plain: true });
    env.draw({ text: 'REPEAT', font, size: Math.max(7, R * 0.15), x: 0, y: -R * 0.5, track: 0.22, color: acc, alpha: a * 0.9, ghost: false, plain: true });
    for (let i = -1; i <= 1; i++) { const x = i * R * 0.2, y = R * 0.52, r = Math.max(1.2, R * (i ? 0.045 : 0.065)); env.poly([[x, y - r * 1.3], [x + r, y], [x, y + r * 1.3], [x - r, y]], acc, a, false); }
    ctx.restore();
  },
});

/* =================================================================== 12 esEyeChart — 視力表（layout）
   整句排成視力檢查表：第 1 排 1 個字、第 2 排 2 個…，一排比一排小、字距拉開；左邊標小數視力（0.1、0.2…）。
   這個 cut 唱的那一段是實心字，同一句其他部分淡淡地排在表上；一個小指標停在「正在唱的那一排」
   （有逐字時間時照實際唱到的字，沒有時在這個 cut 裡均分）。 */
const ACUITY = ['0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.8', '1.0'];
function chartUnits(L) {
  // 拉丁文／韓文以詞為單位，其他一個字一個單位；每個單位記它的字（含原本的空白位置）與 canon 範圍
  const units = []; let cur = null;
  const wordy = /[A-Za-z]/.test(L.line) && /\s/.test(L.line) || /[가-힯]/.test(L.line) && /\s/.test(L.line);
  L.glyphs.forEach((ch, i) => {
    if (isWs(ch)) { cur = null; return; }
    if (wordy && cur) { cur.text += ch; cur.k1 = L.idx[i] + 1; return; }
    cur = { text: ch, k0: L.idx[i], k1: L.idx[i] + 1 };
    units.push(cur);
    if (!wordy) cur = null;
  });
  return { units, wordy };
}
reg('layout', 'esEyeChart', { name: '視力表', en: 'Eye Chart', tags: ['graphic', 'editorial', 'pop'], w: 1, ae: 'mixed', fits: n => n >= 2 && n <= 30,
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['display', 'display', 'serif'])), ratio: rng.range(0.7, 0.8), labels: rng.chance(0.9) }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env), out = outE(env);
    const L = lineCtx(env);
    const { units, wordy } = chartUnits(L);
    if (!units.length) return null;
    const rows = []; let i = 0, k = 1;
    while (i < units.length) { const take = rows.length >= 5 ? units.length - i : Math.min(k, units.length - i); rows.push(units.slice(i, i + take)); i += take; k++; }
    const R = rows.length, f = (Pm.ratio || 0.75) * (R <= 3 ? 0.84 : 1), track = wordy ? 0.1 : 0.55, lead = 1.34;
    const sep = wordy ? ' ' : '';
    const segsOf = row => {   // 連續同屬（這個 cut／不是）的單位併成一段
      const out2 = [];
      for (const un of row) {
        const mine = un.k0 >= L.a && un.k1 <= L.b;
        const last = out2[out2.length - 1];
        if (last && last.mine === mine) last.text += sep + un.text; else out2.push({ text: un.text, mine, k0: un.k0 });
      }
      return out2;
    };
    const segRows = rows.map(segsOf);
    const wOf = (t, sz) => J.measure({ text: t, font: Pm.font, size: sz, track }).w;
    const rowW = (r, sz) => segRows[r].reduce((a2, sg) => a2 + wOf(sg.text, sz), 0) + (segRows[r].length - 1) * sz * (track + (wordy ? 0.3 : 0));
    let tot = 0; for (let r = 0; r < R; r++) tot += Math.pow(f, r) * lead;
    const labs = Pm.labels && W > 600 * u;
    let s0 = Math.min(H * 0.2, H * 0.82 / tot);
    for (let r = 0; r < R; r++) s0 = Math.min(s0, (W * (labs ? 0.72 : 0.86)) / Math.max(0.2, rowW(r, 1)) / Math.pow(f, r));
    // 正在唱的 canon 位置
    const now = env.t;
    let sungK = -1;
    const tl = cut.__esTl, lineOff = tl ? findSeq(tl.chars, canonSeq(L.line), 0) : -1;
    if (tl && lineOff >= 0) { for (let q = 0; q < L.n; q++) if (tl.s[lineOff + q] <= now) sungK = q; }
    else { const T = cutTimes(env); for (let q = 0; q < T.s.length; q++) if (T.s[q] <= now) sungK = L.a + q; }
    let y = H / 2 - (tot * s0) / 2, bb = null;
    let maxRow = 0; for (let r = 0; r < R; r++) maxRow = Math.max(maxRow, rowW(r, s0 * Math.pow(f, r)));
    const lx = Math.max(W * 0.03, W / 2 - maxRow / 2 - s0 * 0.7 - 70 * u);
    const acc = accentOn(sc), sub = subOn(sc), ctxA = 0.34 * out * E.outCubic(clamp(env.lt / 0.4));
    let sungRow = -1;
    for (let r = 0; r < R; r++) if (rows[r].some(un => un.k0 <= sungK)) sungRow = r;
    for (let r = 0; r < R; r++) {
      const sz = s0 * Math.pow(f, r), cy = y + sz * lead / 2;
      let x = W / 2 - rowW(r, sz) / 2;
      for (const sg of segRows[r]) {
        const w = wOf(sg.text, sz);
        const it = { text: sg.text, font: Pm.font, size: sz, x, y: cy, track, align: 'left', color: sc.fg };
        if (sg.mine) bb = J.unionBB(bb, J.mainDraw(env, Object.assign(it, { mi: r * 1.5 + (sg.k0 - L.a) * 0.2 })));
        else if (ctxA > 0.01) env.draw(Object.assign(it, { color: sub, alpha: ctxA, ghost: false, plain: true }));
        x += w + sz * (track + (wordy ? 0.3 : 0));
      }
      if (labs) {
        const la = E.outCubic(clamp((env.lt - 0.1 - r * 0.06) / 0.3)) * out;
        const ls = clamp(sz * 0.36, 20 * u, 34 * u), on = r === sungRow;
        if (la > 0.01) label(env, ACUITY[Math.min(ACUITY.length - 1, r)], lx, cy, { size: ls, alpha: la * (on ? 1 : 0.65), color: on ? acc : sub, align: 'left' });
        if (on && la > 0.01) { const ax = lx + ls * 2.4, h = ls * 0.42; env.poly([[ax, cy - h], [ax + h * 1.6, cy], [ax, cy + h]], acc, la, false); }
      }
      y += sz * lead;
    }
    if (labs && bb) {
      const e = E.inOutCubic(clamp(env.lt / 0.6)) * out;
      const y0 = H / 2 - (tot * s0) / 2, y1 = y0 + tot * s0;
      if (e > 0.01) env.line([[lx - 10 * u, y0], [lx - 10 * u, lerp(y0, y1, e)]], sub, Math.max(1, 1.4 * u), 0.55, false);
    }
    return bb;
  },
});

/* ###################################################################################################
   第二批：主秀部件（2026-11）
   上游的動態文字是「整個 cut 均速播放」；這批多用兩樣上游沒有的資料：
     1. 真實的逐字／逐詞時間（cut.__esTl，同第一批）：每個詞踩在歌手唱的那一刻出現，長音真的拉長。
     2. 主角詞：共用斷詞模組 LyricPhrases（public/js/lyric-phrases.js，display.html 在引擎前載入）挑出的每句最重要的詞，
        做有主次的構圖。沒有 LyricPhrases（或它走退路：舊版 OBS 沒有 Intl.Segmenter）時，用引擎的 J.chunkText 切、
        主角詞改用「字數＋唱的長度＋句尾」自己打分。
   「詞組」（unit）＝把斷詞結果併成 1–5 段：單一個漢字、英文虛詞（≤3 個字母）黏到旁邊，太多段時併最短的相鄰兩段。
   每段帶 canon 範圍、起音 s／收音 e（秒，絕對時間；沒有逐字時間時在 cut 前段均分）、是否主角詞。
   ################################################################################################### */
const LPx = () => (typeof LyricPhrases !== 'undefined' ? LyricPhrases : null);
const HAN = /[㐀-鿿豈-﫿]/;
const PHC = new WeakMap();
/* 這個 cut 的詞組模型（cut 級快取；maxU 不同時重算） */
function phraseModel(env, maxU) {
  const cut = env.cut; if (!cut) return null;
  maxU = maxU || 5;
  const key = String(cut.text) + '|' + maxU + '|' + (cut.__esOff | 0) + '|' + (cut.__esTl ? 1 : 0);
  const old = PHC.get(cut);
  if (old && old.key === key) return old;
  const text = String(cut.text || ''), cs = canonSeq(text), N = cs.length;
  if (!N) { const m0 = { key, units: [], hero: -1, real: false, N: 0, k2u: [] }; PHC.set(cut, m0); return m0; }
  let raw = null, heroRaw = -1;
  const LP = LPx();
  if (LP) {
    try {
      const a = LP.analyze(text);
      // 退路切分時中文是一字一段，主角詞也只會是一個字：改走下面 chunkText 的路
      if (!(a.method === 'fallback' && HAN.test(text))) {
        raw = a.phrases.map((p) => ({ t: p.text, n: canonSeq(p.text).length }));
        if (a.heroes && a.heroes[0]) heroRaw = a.heroes[0].index;
      }
    } catch (_) { raw = null; }
  }
  if (!raw) {
    raw = [];
    const ch = J.chunkText ? J.chunkText(text).map(String) : text.split(/\s+/);
    for (const c of ch) {
      const n = canonSeq(c).length;
      if (n >= 5 && !/\s/.test(c.trim()) && !isLatinT(c)) {     // 長的中日文塊對半切
        const parts = J.splitLines(c.trim(), Math.ceil(n / 2)).split('\n');
        parts.forEach((p) => raw.push({ t: p, n: canonSeq(p).length }));
      } else raw.push({ t: c, n });
    }
    // chunkText 去掉了空白：canon 總數對不上時退回一字一段
    if (raw.reduce((a, r) => a + r.n, 0) !== N) raw = cs.map((c) => ({ t: c, n: 1 }));
  }
  // 併成詞組
  let units = [];
  raw.forEach((r, i) => {
    if (!r.n) { if (units.length) units[units.length - 1].t += r.t; return; }
    units.push({ t: r.t, n: r.n, hero: i === heroRaw });
  });
  const join = (i) => { const a = units[i], b = units[i + 1]; units.splice(i, 2, { t: a.t + b.t, n: a.n + b.n, hero: a.hero || b.hero }); };
  const small = (u) => !u.hero && ((u.n === 1 && HAN.test(u.t)) || (isLatinT(u.t) && u.t.trim().length <= 3));
  for (let g = 0; g < 40 && units.length > 2; g++) {
    const i = units.findIndex(small); if (i < 0) break;
    if (i === units.length - 1) join(i - 1);
    else if (i === 0) join(0);
    else if (isLatinT(units[i].t)) join(i);                    // 英文虛詞往後黏（the same、in the rain）
    else if (units[i - 1].n <= units[i + 1].n) join(i - 1); else join(i);
  }
  while (units.length > maxU) {
    let bi = 0, bv = 1e9;
    for (let i = 0; i < units.length - 1; i++) { const v = units[i].n + units[i + 1].n; if (v < bv) { bv = v; bi = i; } }
    join(bi);
  }
  // canon 範圍與時間
  const T = cutTimes(env);
  let k = 0;
  const k2u = new Array(N).fill(-1);
  units.forEach((u, ui) => { u.k0 = k; u.k1 = Math.min(N, k + u.n); for (let q = u.k0; q < u.k1; q++) k2u[q] = ui; k = u.k1; u.text = u.t.trim(); });
  const nU = units.length;
  if (T.real) units.forEach((u) => { u.s = T.s[u.k0]; u.e = T.e[u.k1 - 1]; });
  else {
    // 沒有逐字時間：在 cut 前段均分（像上游的語單位時鐘），最後一段唱到 cut 結束前
    const t0 = cut.start + 0.04, span = Math.min(cut.dur * 0.5, (nU - 1) * 0.42), last = cut.end - (cut.outDur || 0) - 0.1;
    units.forEach((u, i) => { u.s = t0 + (nU > 1 ? span * i / (nU - 1) : 0); u.e = i < nU - 1 ? t0 + span * (i + 1) / (nU - 1) : Math.max(u.s + 0.3, last); });
  }
  units.forEach((u) => { u.d = Math.max(0.02, u.e - u.s); });
  // 主角詞：斷詞模組挑的；沒有時自己打分（字數封頂 3＋句尾＋唱得長）
  let hero = units.findIndex((u) => u.hero);
  if (hero < 0) {
    const mean = units.reduce((a, u) => a + u.d, 0) / Math.max(1, nU);
    let bv = -1;
    units.forEach((u, i) => {
      const len = isLatinT(u.text) ? Math.min(3, u.text.replace(/[^A-Za-z]/g, '').length / 3) : Math.min(3, u.n);
      const v = len + (i === nU - 1 ? 0.8 : 0) + (T.real ? clamp(u.d / Math.max(0.05, mean) - 1, 0, 1.5) : 0);
      if (v >= bv) { bv = v; hero = i; }
    });
  }
  units.forEach((u, i) => { u.hero = i === hero; });
  const m = { key, units, hero, real: !!T.real, N, k2u, cs };
  PHC.set(cut, m);
  return m;
}
/* 一個 item 每個字（layoutText 的 g.i）對到這個 cut 的第幾個 canon 字。版面自己知道就設 it.__esK0（這個 item 的第一個字）。
   沒有時照閱讀順序找（跟第一批 itemTimes 同一套游標）；結果掛在 item 上，同一幀的進場／停留／加工／退場共用。 */
const kcur = new WeakMap();
function itemK(env, it) {
  if (it.__esK && it.__esK.text === it.text) return it.__esK.k;
  const gl = glyphsOf(it.text), n = gl.length, idx = [], seq = [];
  gl.forEach((ch, i) => { if (!isWs(ch)) { idx.push(i); seq.push(FULL[ch] || ch); } });
  const K = new Array(n).fill(-1), cs = canonSeq(env.cut && env.cut.text);
  let at = -1;
  if (it.__esK0 != null && seq.length) at = it.__esK0;
  else if (seq.length) {
    const cur = kcur.has(env) ? kcur.get(env) : 0;
    at = findSeq(cs, seq, cur); if (at < 0) at = findSeq(cs, seq, 0);
    if (at >= 0) kcur.set(env, at + seq.length);
  }
  if (at >= 0) seq.forEach((_, q) => { if (at + q < cs.length) K[idx[q]] = at + q; });
  it.__esK = { text: it.text, k: K };
  return K;
}
/* item 內每個詞組的幾何（item 本地座標，未旋轉）：中心、範圍、是否有字 */
function unitGeom(env, it, M) {
  const K = itemK(env, it), lay = J.layoutText(it), sx = it.sx || 1, sy = it.sy || 1;
  const ub = new Map(), gu = new Array(K.length).fill(-1), gpos = new Array(K.length);
  for (const g of lay) {
    const k = K[g.i]; if (k == null || k < 0) continue;
    const u = M.k2u[k]; if (u == null || u < 0) continue;
    gu[g.i] = u;
    const x = g.x * sx + g.vx * sx, y = g.y * sy + g.vy * sy, hw = g.w * sx / 2, hh = g.h * sy / 2;
    gpos[g.i] = [x, y];
    const b = ub.get(u) || { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, n: 0 };
    b.x0 = Math.min(b.x0, x - hw); b.x1 = Math.max(b.x1, x + hw); b.y0 = Math.min(b.y0, y - hh); b.y1 = Math.max(b.y1, y + hh); b.n++;
    ub.set(u, b);
  }
  for (const b of ub.values()) { b.cx = (b.x0 + b.x1) / 2; b.cy = (b.y0 + b.y1) / 2; }
  return { K, lay, gu, gpos, ub };
}
/* 讓 J.mainDraw 在 cut 的第 tl 秒才開始這個 item 的進場（上游 kinetic 的 miAt 做法；stagger 是 0 時暫時借用） */
function drawAt(env, it, tl) {
  const c = env.cut, st = c.stagger || 0;
  if (it.seed == null) it.seed = J.h(c.seed | 0, 77, Math.round(tl * 100));
  if (st >= 0.005) { it.mi = Math.max(0, Math.round(tl / st)); return J.mainDraw(env, it); }
  c.stagger = Math.max(0, tl); it.mi = 1;
  try { return J.mainDraw(env, it); } finally { c.stagger = st; }
}
const sprg = (t, k = 7, f = 18) => (t <= 0 ? 1 : Math.exp(-k * t) * Math.cos(f * t));
// 跟色塊有對比的字色（色塊上的反白字）
const onPlate = (sc, fill) => {
  let best = null, bv = 0;
  for (const c of [sc.bg, sc.ink, sc.fg, sc.sub]) { if (!c || c === fill) continue; const k = ctr(c, fill); if (k > bv) { bv = k; best = c; } }
  return bv >= 2.6 ? best : (J.lum(fill) > 0.5 ? '#111111' : '#FFFFFF');
};
const isPortrait = env => env.H > env.W * 1.05;
const joinUnits = (us) => us.map((u) => u.t).join('').trim();
/* 一串詞組在 maxW 內折行（小字旁白用）：回傳每個詞組的相對位置（左上原點）與總寬高 */
function flowSmall(units, font, size, maxW, lead) {
  const pos = []; let x = 0, y = 0, w = 0, lineH = size * (lead || 1.35);
  units.forEach((u, i) => {
    const txt = u.text, uw = J.measure({ text: txt, font, size, track: 0.04 }).w;
    const gap = i && (isLatinT(txt) || isLatinT(units[i - 1].text) || /\s$/.test(units[i - 1].t)) ? size * 0.32 : size * 0.04;
    if (x > 0 && x + gap + uw > maxW) { x = 0; y += lineH; }
    else if (x > 0) x += gap;
    pos.push({ x, y, w: uw });
    x += uw; w = Math.max(w, x);
  });
  return { pos, w, h: y + lineH };
}

/* =================================================================== 13 esHeroClose — 主角詞特寫（layout）
   主角詞放到極大、佔據畫面一側（或縱長畫面的上半）；整句以一兩行小字放在旁邊當旁白，主角詞在旁白裡用強調色。
   每個詞組在自己唱到的那一刻出現：旁白一個詞一個詞長出來，主角詞唱到時才砸進來（帶一下自己的回彈，不晃整個畫面）。
   主角詞是中日文且 ≤4 字時可直書（另一種構圖）。 */
reg('layout', 'esHeroClose', { name: '主角詞特寫', en: 'Hero Close-up', tags: ['pop', 'graphic', 'emotional', 'editorial'], w: 1, ae: 'huge', emph: 1.4,
  fits: n => n >= 2 && n <= 22, enterBias: { cut: 1.6, pop: 1.3, zoom: 1.2 },
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['display'])), nfont: rng.pick(J.fontsOf(st, ['body', 'serif'])), side: rng.pick(['L', 'R']), vert: rng.chance(0.45), rule: rng.chance(0.85), comp: rng.chance(0.6) ? 'above' : 'beside' }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env), out = outE(env);
    const M = phraseModel(env, 6); if (!M || !M.units.length) return null;
    const hu = M.units[M.hero], htxt = hu.text, lat = isLatinT(htxt);
    const zs = zoneSide(env), port = isPortrait(env);
    const side = zs ? (zs === 'left' ? 'L' : 'R') : Pm.side;
    const acc = accentOn(sc), now = env.t, lead = 0.06;
    const hn = J.glyphCount(htxt);
    const vert = !lat && Pm.vert && hn <= 2 && !port;
    const above = !port && !vert && Pm.comp === 'above';
    let bb = null;
    // 主角詞
    const hit = { text: htxt, font: Pm.font, color: sc.fg, track: lat ? 0.0 : 0.02, __esK0: hu.k0 };
    let areaN;   // 旁白可用的區域 {x0,x1,y0,y1}
    if (port) {
      hit.size = Math.min(J.fitSize(htxt, Pm.font, W * 0.9, H * 0.34, { track: hit.track }), H * 0.26, W * 0.9 / Math.max(1, Math.min(hn, 4)) * 1.05);
      hit.x = W / 2; hit.y = H * 0.4;
      const hm = J.measure(hit);
      areaN = { x0: W * 0.07, x1: W * 0.93, y0: hit.y + hm.h / 2 + H * 0.04, y1: H * 0.9 };
    } else if (vert) {
      hit.vertical = true;
      hit.size = Math.min(J.fitSize(htxt, Pm.font, W * 0.34, H * 0.9, { vertical: true, track: 0.02 }), H * 0.46);
      const cx = side === 'L' ? W * 0.07 + hit.size * 0.55 : W * 0.93 - hit.size * 0.55;
      hit.x = cx; hit.y = H / 2;
      areaN = side === 'L' ? { x0: cx + hit.size * 0.75, x1: Math.min(W * 0.9, cx + hit.size * 0.75 + W * 0.36), y0: H * 0.3, y1: H * 0.82 }
        : { x0: Math.max(W * 0.1, cx - hit.size * 0.75 - W * 0.36), x1: cx - hit.size * 0.75, y0: H * 0.3, y1: H * 0.82 };
    } else if (above) {
      // 小字旁白在上、主角詞橫跨畫面壓在下半（全畫面放開做：可以大到畫面高度的六成）
      hit.size = Math.min(J.fitSize(htxt, Pm.font, W * 0.9, H * 0.6, { track: hit.track }), H * 0.6);
      hit.align = side === 'L' ? 'left' : 'right';
      hit.x = side === 'L' ? W * 0.05 : W * 0.95;
      const hm = J.measure(hit);
      hit.y = H * 0.93 - hm.h / 2;
      areaN = side === 'L' ? { x0: W * 0.055, x1: W * 0.9, y0: H * 0.08, y1: hit.y - hm.h / 2 - H * 0.02 } : { x0: W * 0.1, x1: W * 0.945, y0: H * 0.08, y1: hit.y - hm.h / 2 - H * 0.02 };
    } else {
      hit.size = Math.min(J.fitSize(htxt, Pm.font, W * 0.64, H * 0.66, { track: hit.track }), H * 0.62);
      hit.align = side === 'L' ? 'left' : 'right';
      hit.x = side === 'L' ? W * 0.06 : W * 0.94; hit.y = H * 0.46;
      const hm = J.measure(hit);
      areaN = side === 'L' ? { x0: W * 0.06 + hm.w + W * 0.03, x1: W * 0.95, y0: H * 0.22, y1: H * 0.86 }
        : { x0: W * 0.05, x1: W * 0.94 - hm.w - W * 0.03, y0: H * 0.22, y1: H * 0.86 };
      if (areaN.x1 - areaN.x0 < W * 0.2) areaN = { x0: W * 0.08, x1: W * 0.92, y0: hit.y + hm.h / 2 + H * 0.03, y1: H * 0.93 };
    }
    // 主角詞唱到的瞬間自己回彈一下（版面層的小衝擊；進場動作另外疊上）
    const dtH = now - (hu.s - lead);
    if (dtH >= 0) hit.size *= 1 + 0.16 * sprg(dtH, 9, 16) * (dtH < 1.2 ? 1 : 0);
    bb = J.unionBB(bb, drawAt(env, hit, Math.max(0, hu.s - lead - cut.start)));
    // 旁白：整句小字，主角詞用強調色
    const others = M.units.length > 1 ? M.units : [];
    const nfs0 = clamp(Math.min(W, H) * (port ? 0.06 : 0.068), 16 * u, 74 * u);
    const aw = Math.max(40, areaN.x1 - areaN.x0);
    let nfs = nfs0, F = flowSmall(others, Pm.nfont, nfs, aw);
    for (let g = 0; g < 6 && (F.h > (areaN.y1 - areaN.y0) || F.w > aw); g++) { nfs *= 0.86; F = flowSmall(others, Pm.nfont, nfs, aw); }
    const rightAl = !port && !vert && side === 'R' || vert && side === 'R';
    const ox = port ? W / 2 - F.w / 2 : rightAl ? areaN.x1 - F.w : areaN.x0;
    const oy = port ? areaN.y0 + nfs * 0.6 : above ? Math.max(areaN.y0, areaN.y1 - F.h) + nfs * 0.6 : clamp(hit.y + (vert ? 0 : J.measure(hit).h * 0.22) - F.h / 2, areaN.y0, Math.max(areaN.y0, areaN.y1 - F.h)) + nfs * 0.6;
    others.forEach((un, i) => {
      const p = F.pos[i];
      const it = { text: un.text, font: Pm.nfont, size: nfs, x: ox + p.x, y: oy + p.y, align: 'left', track: 0.04, color: un.hero ? acc : sc.fg, __esK0: un.k0, ghost: false };
      bb = J.unionBB(bb, drawAt(env, it, Math.max(0, un.s - 0.1 - cut.start)));
    });
    if (Pm.rule) {
      const e = E.outExpo(clamp((env.lt - 0.1) / 0.5)) * out, lw = Math.max(2, 3 * u);
      if (e > 0.01) {
        if (port) env.line([[W / 2 - F.w * 0.25 * e, oy - nfs * 1.05], [W / 2 + F.w * 0.25 * e, oy - nfs * 1.05]], acc, lw, 0.9, false);
        else if (above) { const x0 = rightAl ? ox + F.w : ox, d = rightAl ? -1 : 1, y = oy + F.h - nfs * 0.35, x1 = x0 + d * Math.min(W * 0.3, F.w) * e; env.line([[x0, y], [x1, y]], acc, lw, 0.9, false); env.line([[x0, y + lw * 2.6], [x0 + (x1 - x0) * 0.55, y + lw * 2.6]], subOn(sc), Math.max(1, lw * 0.4), 0.7, false); dia(env, x1, y, lw * 1.6, acc, 0.95); }
        else {
          const x = rightAl ? ox + F.w + nfs * 0.5 : ox - nfs * 0.5, y0 = oy - nfs * 0.6, y1 = y0 + (F.h + nfs * 0.2) * e, d = rightAl ? 1 : -1;
          env.line([[x, y0], [x, y1]], acc, lw, 0.9, false);
          env.line([[x + d * lw * 2.6, y0 + nfs * 0.3], [x + d * lw * 2.6, y0 + (y1 - y0) * 0.6]], subOn(sc), Math.max(1, lw * 0.4), 0.7, false);
          dia(env, x, y0, lw * 1.5, acc, 0.95 * e); dia(env, x, y1, lw * 1.5, acc, 0.95 * e);
        }
      }
    }
    return bb;
  },
});

/* =================================================================== 14 esWordStory — 詞級分鏡（layout）
   一句拆成 2–5 個詞組，每個詞組在自己被唱到的時刻出現在不同位置、不同大小（主角詞最大、唱得長的次大），
   左右交錯堆成一個構圖，像快速剪接：新出現的那格帶一下衝擊與取景角框，先到的幾格暫時退暗；唱完最後一格整張亮起、
   主角詞底下拉出一條強調線，成為完整的一張構圖。 */
reg('layout', 'esWordStory', { name: '詞級分鏡', en: 'Word Storyboard', tags: ['pop', 'graphic', 'editorial'], w: 1, ae: 'mixed', emph: 1.2,
  fits: n => n >= 3 && n <= 20, enterBias: { cut: 2, pop: 1.3, zoom: 1.1 },
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['display'])), fontB: rng.pick(J.fontsOf(st, ['display', 'serif'])), start: rng.pick(['L', 'R']), tilt: rng.chance(0.35) ? rng.pick([-4, 4]) : 0, frames: rng.chance(0.85) }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env), out = outE(env);
    const M = phraseModel(env, isPortrait(env) ? 4 : 5); if (!M || !M.units.length) return null;
    const us = M.units, n = us.length, now = env.t;
    if (n === 1) {
      const it = { text: us[0].text, font: Pm.font, size: Math.min(J.fitSize(us[0].text, Pm.font, W * 0.84, H * 0.5), H * 0.4), x: W / 2, y: H / 2, color: sc.fg, __esK0: us[0].k0 };
      return drawAt(env, it, Math.max(0, us[0].s - 0.06 - cut.start));
    }
    const maxD = Math.max(...us.map((x) => x.d));
    // 主角詞極大，其他詞組只有它的三到五成（唱得長的大一點）：主次要一眼看得出來
    const fOf = (x) => (x.hero ? 1 : 0.32 + 0.2 * clamp(x.d / Math.max(0.05, maxD)));
    const fonts = us.map((x) => (x.hero ? Pm.font : Pm.fontB));
    const w1 = us.map((x, i) => J.measure({ text: x.text, font: fonts[i], size: 1, track: 0.02 }).w);
    const mx = W * (isPortrait(env) ? 0.06 : 0.06), avail = W - mx * 2;
    const gapK = 0.3;
    // 非主角詞組依序併成一行（放得下就同一行），主角詞自己一行
    const rowsFor = (SH) => {
      const rows = []; let cur = null;
      us.forEach((x, i) => {
        const w = w1[i] * fOf(x) * SH, sz = fOf(x) * SH;
        if (x.hero) { rows.push({ items: [i], w, h: sz * 1.02, hero: true }); cur = null; return; }
        // 一行最多兩格、不超過可用寬度的 3/4，構圖才有錯落
        if (cur && cur.items.length < 2 && cur.w + sz * gapK + w <= avail * 0.75) { cur.items.push(i); cur.w += sz * gapK + w; cur.h = Math.max(cur.h, sz * 1.1); return; }
        cur = { items: [i], w, h: sz * 1.1 }; rows.push(cur);
      });
      return rows;
    };
    const hi = us.findIndex((x) => x.hero);
    let SH = Math.min(H * 0.58, avail / Math.max(0.3, w1[hi]));
    let rows = rowsFor(SH);
    for (let g = 0; g < 30; g++) {
      const tot = rows.reduce((a, r) => a + r.h, 0);
      if (tot <= H * 0.88 && rows.every((r) => r.w <= avail * 1.001)) break;
      SH *= 0.92; rows = rowsFor(SH);
    }
    const totH = rows.reduce((a, r) => a + r.h, 0);
    let y = H / 2 - totH / 2;
    const L0 = Pm.start === 'L';
    let bb = null;
    const lastS = us[n - 1].s, fin = now >= lastS + 0.35;
    let newest = -1; us.forEach((x, i) => { if (now >= x.s - 0.06) newest = i; });
    const acc = accentOn(sc);
    let side = 0;
    rows.forEach((r) => {
      const cy = y + r.h / 2; y += r.h;
      const al = r.hero ? 'C' : ((side++ % 2 === 0) === L0 ? 'L' : 'R');
      let x0 = al === 'C' ? W / 2 - r.w / 2 : al === 'L' ? mx : W - mx - r.w;
      r.items.forEach((i) => {
        const x = us[i], f = fOf(x), size = SH * f, w = w1[i] * size;
        const dt = now - (x.s - 0.06);
        const punch = dt >= 0 ? 1 + (x.hero ? 0.2 : 0.14) * Math.exp(-dt * 10) : 1;
        const dim = !fin && i !== newest && dt >= 0 ? 0.45 : 1;
        const it = { text: x.text, font: fonts[i], size: size * punch, x: x0 + w / 2, y: cy + (r.hero ? 0 : (r.h - size * 1.1) / 2), align: 'center', track: 0.02,
          color: x.hero ? sc.fg : subOn(sc), alpha: dim, rot: Pm.tilt && !x.hero ? Pm.tilt : 0, __esK0: x.k0 };
        x0 += w + size * gapK;
        const b = drawAt(env, it, Math.max(0, x.s - 0.06 - cut.start));
        bb = J.unionBB(bb, b);
        // 取景角框：新出現的那格，0.45 秒內收緊後消失
        if (Pm.frames && b && dt >= 0 && dt < 0.45 && !fin) {
          const e = E.outExpo(clamp(dt / 0.18)), fa = (1 - clamp((dt - 0.25) / 0.2)) * out;
          const pw = (b.x1 - b.x0) / 2 + size * (0.3 - 0.14 * e), ph = (b.y1 - b.y0) / 2 + size * (0.26 - 0.1 * e), L = size * 0.26, lw = Math.max(2, (x.hero ? 4 : 2.6) * u);
          const ccx = (b.x0 + b.x1) / 2, ccy = (b.y0 + b.y1) / 2;
          if (fa > 0.01) [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => { const px = ccx + a * pw, py = ccy + c * ph; env.line([[px - a * L, py], [px, py], [px, py - c * L]], acc, lw, fa, false); env.circle(px, py, lw * 1.3, acc, null, 0, fa, false); });
          // 取景框上緣一個小小的格號（像分鏡表的 cut 編號）
          if (fa > 0.01) env.draw({ text: String(i + 1).padStart(2, '0'), font: monoF(env), size: Math.max(10, size * 0.16), x: ccx - pw, y: ccy - ph - size * 0.12, align: 'left', track: 0.1, color: acc, alpha: fa, ghost: false, plain: true });
        }
        // 主角詞底線：整張構圖完成時拉出
        if (x.hero && b && fin) {
          const e = E.outExpo(clamp((now - lastS - 0.35) / 0.4)) * out, lw = Math.max(3, size * 0.04);
          if (e > 0.01) {
            const xe = b.x0 + (b.x1 - b.x0) * e, yb = b.y1 + size * 0.02;
            env.rect(b.x0, yb, xe - b.x0, lw, acc, 1, false);
            env.line([[b.x0, yb + lw * 2.6], [b.x0 + (xe - b.x0) * 0.6, yb + lw * 2.6]], subOn(sc), Math.max(1, lw * 0.35), 0.7, false);
            dia(env, xe + lw * 1.5, yb + lw / 2, lw * 1.4, acc, 1);
          }
        }
      });
    });
    return bb;
  },
});

/* =================================================================== 15 esStepStack — 階梯疊字（layout）
   詞組沿斜線一階一階往下（或往上）排，每一階的字級看那個詞唱多久：長音大、快的小；主角詞再大一級。
   每一階唱到時才出現，底下一條細線把階梯一段一段描出來（踏面＋豎板）。跟上游「階段」（等大的字沿斜線）的差別：
   字級來自實際唱的長短、以詞組為一階、跟著唱一階一階長出來。 */
reg('layout', 'esStepStack', { name: '階梯疊字', en: 'Step Stack', tags: ['graphic', 'editorial', 'pop'], w: 1, ae: 'diag', portrait: 0.7,
  fits: n => n >= 3 && n <= 18,
  plan: (rng, cut, st) => ({ font: rng.pick(J.fontsOf(st, ['display', 'display', 'serif'])), dir: rng.pick(['down', 'down', 'up']), line: rng.chance(0.9) }),
  render(env) {
    const { W, H, sc } = env, cut = env.cut, Pm = cut.params, u = U(env), out = outE(env);
    const M = phraseModel(env, isPortrait(env) ? 4 : 5); if (!M || !M.units.length) return null;
    const us = M.units, n = us.length, now = env.t;
    const ds = us.map((x) => x.d), dMin = Math.min(...ds), dMax = Math.max(...ds);
    const fOf = (x) => (0.34 + 0.66 * (dMax - dMin > 0.08 ? (x.d - dMin) / (dMax - dMin) : 0.5)) * (x.hero ? 1.5 : 1);
    const STEP = 0.62;   // 下一階往旁邊錯開上一階寬度的這個比例（階梯陡一點，字才放得大）
    const w1 = us.map((x) => J.measure({ text: x.text, font: Pm.font, size: 1, track: 0.02 }).w);
    const sumW = us.reduce((a, x, i) => a + w1[i] * fOf(x) * (i < us.length - 1 ? STEP : 1), 0), sumH = us.reduce((a, x) => a + fOf(x) * 1.02, 0);
    const mx = W * 0.07, my = H * 0.08;
    // 階梯的對角：全寬／全高都要放得下；縱長畫面每階往下，水平方向只錯開一點（放不下全寬時）
    const S = Math.min((W - mx * 2) / Math.max(0.3, sumW), (H - my * 2) / Math.max(0.5, sumH), H * 0.5);
    const totW = sumW * S, totH = sumH * S;
    let x = W / 2 - totW / 2, y = Pm.dir === 'up' ? H / 2 + totH / 2 : H / 2 - totH / 2;
    const sub = subOn(sc), acc = accentOn(sc), lw = Math.max(2, 3 * u);
    let bb = null; const pts = [];
    us.forEach((un, i) => {
      const size = S * fOf(un), w = w1[i] * size, h = size * 1.02;
      const cy = Pm.dir === 'up' ? y - h / 2 : y + h / 2;
      const it = { text: un.text, font: Pm.font, size, x, y: cy, align: 'left', track: 0.02, color: un.hero ? sc.fg : sc.fg, __esK0: un.k0 };
      bb = J.unionBB(bb, drawAt(env, it, Math.max(0, un.s - 0.06 - cut.start)));
      // 踏面（字腳下）：唱到時描出來
      const base = Pm.dir === 'up' ? y : y + h;
      const q = E.outCubic(clamp((now - un.s + 0.06) / 0.3)) * out;
      if (Pm.line && q > 0.01) {
        const by = cy + size * 0.56;
        env.line([[x, by], [x + w * q, by]], un.hero ? acc : sub, un.hero ? lw * 1.8 : lw, 0.85, false);
        // 豎板：往下一階的那一段（下一階唱到時描出來）
        if (i < n - 1) {
          const nx = us[i + 1], q2 = E.outCubic(clamp((now - nx.s + 0.1) / 0.18)) * out;
          const ry1 = by + (Pm.dir === 'up' ? -1 : 1) * S * fOf(nx) * 1.02;
          if (q2 > 0.01) env.line([[x + w * STEP, by], [x + w * STEP, lerp(by, ry1, q2)]], sub, lw, 0.85, false);
        }
      }
      void base;
      x += w * STEP; y = Pm.dir === 'up' ? y - h : y + h;
    });
    return bb;
  },
});

/* =================================================================== 16 esWordSlam — 逐詞砸入（enter）
   每個詞組在唱到的瞬間從大尺寸砸進定位：加速縮小、撞到定位時壓過頭一點再彈回；主角詞砸得更大。
   撞上的那一刻，那個詞自己的四周噴出幾道短線（只在那個詞旁邊，不晃整個畫面）。
   跟上游「語ごとスラム」的差別：時間是實際起音（不是均分）、主角詞有主次、衝擊線只屬於那個詞。 */
const SLAM_LEAD = 0.05, SLAM_D = 0.3;
reg('enter', 'esWordSlam', { name: '逐詞砸入', en: 'Sung Word Slam', tags: ['pop', 'graphic'], w: 1, ae: 'pop', minDur: 0.6,
  inDur: (dur) => clamp(dur * 0.6, 0.4, Math.max(0.4, dur * 0.8)),
  apply(env, it) {
    const M = phraseModel(env); if (!M || !M.units.length) return;
    const G = unitGeom(env, it, M), t = env.t, mot = clamp(0.7 + (env.fx.motion ?? 0.7) * 0.4, 0.75, 1.1);
    const sOf = (un) => (un.hero ? 3.4 : 2.4) * mot;
    it.charFns.push((i) => {
      const ui = G.gu[i]; if (ui == null || ui < 0) return null;
      const un = M.units[ui], b = G.ub.get(ui), p = G.gpos[i];
      const dt = t - (un.s - SLAM_LEAD);
      if (dt < 0) return HIDE;
      const q = dt / SLAM_D;
      if (q >= 1.6) return null;
      let s;
      if (q < 0.42) s = lerp(sOf(un), 0.9, E.inQuad(q / 0.42));
      else s = 1 - 0.1 * Math.exp(-(q - 0.42) * 7) * Math.cos((q - 0.42) * 14);
      return { s, dx: (p[0] - b.cx) * (s - 1), dy: (p[1] - b.cy) * (s - 1), a: clamp(dt / 0.07), rot: q < 0.42 ? (1 - q / 0.42) * (ui % 2 ? 6 : -6) : 0 };
    });
    // 衝擊線
    addPost(it, (e, i2) => {
      if (e.pass !== 'main') return;
      const acc = accentFor(e.sc, i2.color || e.sc.fg);
      withFx(e, i2, () => {
        for (const [ui, b] of G.ub) {
          const un = M.units[ui], dt = t - (un.s - SLAM_LEAD) - SLAM_D * 0.42;
          if (dt < 0 || dt > 0.32) continue;
          const k = dt / 0.32, a = (1 - k) * (i2.alpha ?? 1), rays = un.hero ? 10 : 6;
          const rx = (b.x1 - b.x0) / 2, ry = (b.y1 - b.y0) / 2, sz = Math.max(ry, 8);
          for (let r = 0; r < rays; r++) {
            const ang = (r / rays) * J.TAU + (ui * 0.7), ca = Math.cos(ang), sa = Math.sin(ang);
            // 長短交錯的衝擊線，長的尾端帶一顆小點
            const long = r % 2 === 0, r0 = 1.05 + k * 0.35, r1 = r0 + (long ? 0.24 : 0.12) + 0.22 * (1 - k);
            const ex = b.cx + ca * (rx + sz * 0.2) * r1, ey = b.cy + sa * (ry + sz * 0.2) * r1;
            e.line([[b.cx + ca * (rx + sz * 0.2) * r0, b.cy + sa * (ry + sz * 0.2) * r0], [ex, ey]], acc, Math.max(2, sz * (long ? 0.06 : 0.035) * (1 - k * 0.5)), a, false);
            if (long) e.circle(ex + ca * sz * 0.08, ey + sa * sz * 0.08, Math.max(1.5, sz * 0.035), acc, null, 0, a, false);
          }
        }
      }, true);
    });
  },
});

/* =================================================================== 17 esGatherIn — 提前聚攏（enter）
   字在唱到之前就從散開的位置往定位靠（散開時淡淡地浮著、帶一點旋轉），唱到那一刻剛好到位、定住
   （到位時輕輕一頓）。每個字各自照自己的起音時間；長句子裡後面的字比較晚才開始靠攏。 */
const GATHER_L = 0.6;
reg('enter', 'esGatherIn', { name: '提前聚攏', en: 'Gather Before Sung', tags: ['calm', 'emotional', 'graphic'], w: 1, ae: 'assemble', minDur: 0.8,
  inDur: (dur) => clamp(dur * 0.6, 0.5, Math.max(0.5, dur * 0.8)),
  apply(env, it) {
    const T = itemTimes(env, it, 'enter'), t = env.t, sz = it.size, seed = (env.cut.seed | 0) + 13;
    const vert = !!it.vertical, mot = clamp(0.6 + (env.fx.motion ?? 0.7) * 0.5, 0.6, 1.05);
    const intro = E.outCubic(clamp((t - env.cut.start) / 0.35));
    it.charFns.push((i) => {
      const s = T.S[i], k = i; if (!(s > -1e9)) return null;
      const L = Math.min(GATHER_L, Math.max(0.25, s - env.cut.start + 0.1));
      const q = (t - (s - L)) / L;
      if (q >= 1.35) return null;
      const ang = J.r(seed, k, 3) * J.TAU, R = sz * (1.4 + J.r(seed, k, 5) * 1.6) * mot;
      const rot0 = J.rs(seed, k, 7) * 35;
      if (q < 0) {
        const fl = Math.sin(t * 2.2 + k) * sz * 0.06;
        return { dx: Math.cos(ang) * R + fl, dy: Math.sin(ang) * R * (vert ? 1 : 0.75) - fl, rot: rot0, a: 0.16 * intro, s: 0.85 };
      }
      if (q < 1) {
        const e = E.inOutCubic(q);
        return { dx: Math.cos(ang) * R * (1 - e), dy: Math.sin(ang) * R * (vert ? 1 : 0.75) * (1 - e), rot: rot0 * (1 - e), a: lerp(0.16, 1, E.outCubic(q)), s: lerp(0.85, 1, e) };
      }
      // 到位的一頓：縱向壓一下再回來
      const k2 = (q - 1) / 0.35;
      return { sy: 1 - 0.1 * Math.sin(Math.PI * k2) * (1 - k2), sx: 1 + 0.05 * Math.sin(Math.PI * k2) * (1 - k2) };
    });
  },
});

/* =================================================================== 18 esInkBloom — 墨染顯影（enter，和風）
   每個字在唱到時被墨染出來：從字身裡一點，墨以不規則的毛邊往外暈開、把字顯出來；長音的字暈得慢。
   剛染上時是濕墨色（字色與強調色之間），乾了沉回字色；旁邊濺兩三點小墨滴。只用裁切路徑，不用模糊濾鏡或逐像素運算。
   跟上游「にじみ」（整句均速模糊淡入）的差別：逐字照起音、毛邊形狀的顯影、濕→乾的顏色。 */
function blobPath(ctx, cx, cy, r, seed, ph) {
  const N = 22;
  for (let j = 0; j <= N; j++) {
    const a = (j % N) / N * J.TAU;
    const n1 = J.noise1(j * 0.9 + ph * 0.6, seed), n2 = J.r(seed, j, 11);
    const rr = r * (0.78 + 0.32 * n1 + 0.12 * n2);
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
reg('enter', 'esInkBloom', { name: '墨染顯影', en: 'Ink Bloom', tags: ['calm', 'emotional', 'editorial'], w: 1, ae: 'blur', minDur: 0.7,
  inDur: (dur) => clamp(dur * 0.6, 0.5, Math.max(0.5, dur * 0.8)),
  apply(env, it) {
    const T = itemTimes(env, it, 'enter'), t = env.t, seed = (env.cut.seed | 0) + 29;
    const K = T.S.map((v, i) => (v > -1e9 ? i : -1));   // 以 item 內的字序當 key（時間陣列也是）
    const col = it.color || env.sc.fg, wet = J.mix(col, accentFor(env.sc, col), 0.55);
    const dOf = (k) => clamp((T.E[k] - T.S[k]) * 0.8, 0.28, 0.75);
    if (it.rot || it.skew || it.vbands || it.bands) {        // 旋轉的字：退成逐字淡入（照起音）
      it.charFns.push((i) => { const k = K[i]; if (k == null || k < 0) return null; const q = (t - T.S[k] + 0.05) / dOf(k); return q >= 1 ? null : q <= 0 ? HIDE : { a: E.outCubic(q), color: wet }; });
      return;
    }
    const lay = J.layoutText(it), sx = it.sx || 1, sy = it.sy || 1;
    let pending = false;
    it.charFns.push((i) => {
      const k = K[i]; if (k == null || k < 0) return null;
      const dt = t - T.S[k] + 0.05;
      if (dt <= 0) return HIDE;
      const D = dOf(k);
      if (dt < D + 0.6) { pending = true; return { color: J.mix(wet, col, E.inOutSine(clamp((dt - D * 0.6) / 0.7))) }; }
      return null;
    });
    it.clipFn = (ctx) => {
      for (const g of lay) {
        if (isSp(g.ch)) continue;
        const k = K[g.i]; if (k == null || k < 0) { ctx.rect(it.x + (g.x + g.vx) * sx - g.w * sx, it.y + (g.y + g.vy) * sy - g.h * sy, g.w * sx * 2, g.h * sy * 2); continue; }
        const dt = t - T.S[k] + 0.05, D = dOf(k);
        if (dt <= 0) continue;
        const gx = it.x + (g.x + g.vx) * sx, gy = it.y + (g.y + g.vy) * sy, R = Math.max(g.w * sx, g.h * sy);
        if (dt >= D) { ctx.rect(gx - R, gy - R, R * 2, R * 2); continue; }
        const q = E.outCubic(dt / D);
        const ox = J.rs(seed, k, 2) * R * 0.18, oy = J.rs(seed, k, 3) * R * 0.18;
        blobPath(ctx, gx + ox, gy + oy, R * (0.08 + 0.92 * q), seed + k * 7, dt * 3);
      }
    };
    // 墨滴
    addPost(it, (e, i2) => {
      if (e.pass !== 'main' || !pending) return;
      for (const g of lay) {
        const k = K[g.i]; if (k == null || k < 0 || isSp(g.ch)) continue;
        const dt = t - T.S[k] + 0.05; if (dt <= 0 || dt > 0.8) continue;
        const gx = i2.x + (g.x + g.vx) * sx, gy = i2.y + (g.y + g.vy) * sy, R = Math.max(g.w * sx, g.h * sy);
        const a = (1 - dt / 0.8) * 0.7 * (i2.alpha ?? 1);
        for (let d = 0; d < 3; d++) {
          if (J.r(seed, k, 20 + d) < 0.35) continue;
          const ang = J.r(seed, k, 30 + d) * J.TAU, rr = R * (0.62 + 0.3 * J.r(seed, k, 40 + d)) * (0.9 + 0.2 * E.outCubic(clamp(dt / 0.3)));
          e.circle(gx + Math.cos(ang) * rr, gy + Math.sin(ang) * rr, Math.max(1.2, R * 0.035 * (1 + J.r(seed, k, 50 + d))), wet, null, 0, a, false);
        }
      }
    });
  },
});

/* =================================================================== 19 esLongSwell — 長音放大（hold）
   拖長音（≥0.55 秒）的詞組，在那個音持續的期間慢慢放大、拉寬（同一行的其他字被推開讓位），唱完彈回原大小
   （帶一下過衝）。主角詞放得更多。沒有逐字時間時不做（不猜哪裡是長音）。 */
reg('hold', 'esLongSwell', { name: '長音放大', en: 'Long-note Swell', tags: ['emotional', 'pop', 'calm'], w: 1, ae: 'breathe',
  apply(env, it, amt) {
    if (amt < 0.02 || !alive(it, 0.5)) return;
    const M = phraseModel(env); if (!M || !M.real) return;
    const t = env.t, sides = !!(env.plan && env.plan.centerFree);
    const mot = clamp(0.55 + (env.fx.motion ?? 0.7) * 0.6, 0.55, 1.1);
    const act = [];
    for (let ui = 0; ui < M.units.length; ui++) {
      const un = M.units[ui];
      if (un.d < 0.55 || t < un.s || t > un.e + 0.9) continue;
      const A = (un.hero ? 0.75 : 0.5) * mot * (sides ? 0.45 : 1);   // 誇張：主角詞的長音可以放到 1.7 倍以上
      let g, sxk;
      if (t <= un.e) { const q = E.inOutSine(clamp((t - un.s - 0.08) / Math.max(0.2, un.d - 0.08))); g = 1 + A * q; sxk = 1 + 0.28 * mot * q * (sides ? 0.5 : 1); }
      else { const k = sprg(t - un.e, 6, 15); g = 1 + A * k; sxk = 1 + 0.28 * mot * Math.max(0, k) * (sides ? 0.5 : 1); }
      const heat = t <= un.e ? E.outCubic(clamp((t - un.s) / 0.4)) : 1 - clamp((t - un.e) / 0.35);
      act.push({ ui, g: 1 + (g - 1) * amt, sx: 1 + (sxk - 1) * amt, heat: heat * amt });
    }
    if (!act.length) return;
    const G = unitGeom(env, it, M);
    const vert = !!it.vertical, base = it.color || env.sc.fg, hot = accentFor(env.sc, base);
    const live = act.filter((a) => G.ub.has(a.ui));
    if (!live.length) return;
    // 放大＋推開後整行不能超出畫面（全畫面時大字常常已經接近兩側）：超出就把這次的放大量縮回來
    if (!vert && !it.rot) {
      for (const a of live) {
        const b = G.ub.get(a.ui);
        let r0 = 1e9, r1 = -1e9;
        G.gpos.forEach((p, i) => { if (p && Math.abs(p[1] - b.cy) < (b.y1 - b.y0) * 0.6) { const hw = (G.lay.find((g) => g.i === i) || { w: 0 }).w * (it.sx || 1) / 2; r0 = Math.min(r0, p[0] - hw); r1 = Math.max(r1, p[0] + hw); } });
        const room = Math.min(it.x + r0 - env.W * 0.02, env.W * 0.98 - (it.x + r1));
        const ext = (b.x1 - b.x0) * (a.g * a.sx - 1) / 2;
        if (ext > 0 && room < ext) { const k = Math.max(0, room) / ext; a.g = 1 + (a.g - 1) * k; a.sx = 1 + (a.sx - 1) * k; }
      }
    }
    it.charFns.push((i) => {
      const p = G.gpos[i]; if (!p) return null;
      const ui = G.gu[i];
      let dx = 0, dy = 0, s = 1, sx = 1;
      for (const a of live) {
        const b = G.ub.get(a.ui);
        const same = vert ? Math.abs(p[0] - b.cx) < (b.x1 - b.x0) * 0.6 : Math.abs(p[1] - b.cy) < (b.y1 - b.y0) * 0.6;
        if (ui === a.ui) { s = a.g; sx = a.sx; dx += (p[0] - b.cx) * (vert ? s - 1 : s * sx - 1); dy += (p[1] - b.cy) * (vert ? s * sx - 1 : s - 1); }
        else if (same) {
          const ext = vert ? (b.y1 - b.y0) * (a.g * a.sx - 1) / 2 : (b.x1 - b.x0) * (a.g * a.sx - 1) / 2;
          if (vert) dy += p[1] > b.cy ? ext : -ext; else dx += p[0] > b.cx ? ext : -ext;
        }
      }
      if (s === 1 && !dx && !dy) return null;
      const a0 = live.find((a) => a.ui === ui);
      const col = a0 && a0.heat > 0.02 ? J.mix(base, hot, a0.heat) : undefined;
      return vert ? { s, sy: sx, dx, dy, color: col } : { s, sx, dx, dy, color: col };
    });
  },
});

/* =================================================================== 20 esHeroBlock — 重點詞色塊（treat）
   主角詞唱到時，一塊強調色的色塊從左往右掃過那個詞，詞變成色塊上的反白字；其他詞維持原樣。色塊留著直到退場。 */
reg('treat', 'esHeroBlock', { name: '重點詞色塊', en: 'Hero Block', tags: ['pop', 'graphic', 'editorial'], w: 1,
  plan: rng => ({ skew: rng.chance(0.4) ? -10 : 0, pad: rng.range(0.12, 0.2) }),
  apply(env, it, P) {
    if (!alive(it, 0.5)) return;
    const M = phraseModel(env); if (!M || M.hero < 0) return;
    if (M.units.length < 2 && (M.N > 6 || isLatinT(M.units[0].text) && M.units[0].text.length <= 3)) return;   // 單獨一個英文虛詞（the、in）不上色塊
    const sc = env.sc, col = it.color || sc.fg;
    if (ctr(col, sc.bg) < 1.5) return;
    const hu = M.units[M.hero];
    addPost(it, (e, i) => {
      if (e.pass !== 'main' || tracing(i) || (i.alpha ?? 1) < 0.3) return;
      const t = e.t, q = E.outExpo(clamp((t - hu.s + 0.04) / 0.22));
      if (q <= 0) return;
      const G = unitGeom(e, i, M), b = G.ub.get(M.hero);
      if (!b) return;
      const blk = accentFor(sc, col), txt = onPlate(sc, blk), padX = i.size * (P.pad || 0.15), padY = i.size * 0.08;
      const base = i.charFn;
      // 兩側模式：色塊只蓋下半（螢光筆式，字上下兩色），面積減半，不讓窄帶被一大塊實色佔滿
      const half = !!(e.plan && e.plan.centerFree) && !i.vertical;
      const x0 = b.x0 - padX, x1 = b.x1 + padX, y0 = half ? lerp(b.y0, b.y1, 0.48) : b.y0 - padY, y1 = b.y1 + padY;
      withFx(e, i, () => {
        const ctx = e.ctx;
        ctx.save();
        if (P.skew) ctx.transform(1, 0, Math.tan(P.skew * DEG), 1, 0, 0);
        const xe = i.vertical ? x1 : lerp(x0, x1, q), ye = i.vertical ? lerp(y0, y1, q) : y1;
        ctx.globalAlpha = i.alpha ?? 1; ctx.fillStyle = blk; ctx.fillRect(x0, y0, xe - x0, ye - y0);
        ctx.beginPath(); ctx.rect(x0, y0, xe - x0, ye - y0); ctx.clip();
        if (P.skew) ctx.transform(1, 0, -Math.tan(P.skew * DEG), 1, 0, 0);
        J.drawItem(e, bare(i, { x: 0, y: 0, rot: 0, skew: 0, color: txt, stroke: 0, alpha: i.alpha ?? 1,
          charFn: (gi, g, n) => { if (G.gu[gi] !== M.hero) return HIDE; const o = base ? base(gi, g, n) : null; if (o && o.hide) return HIDE; const r = o ? Object.assign({}, o) : {}; delete r.color; return r; } }));
        ctx.restore();
      }, true);
    });
  },
});

/* =================================================================== 21 esTailHold — 句尾定格（exit）
   其他詞先往下沉、淡出離場，最後一個詞留在原地多停一下（停多久看尾音有多長），四角浮出細角框像定格，
   尾音結束才放大淡出。沒有逐字時間時停在退場時間的後半。 */
reg('exit', 'esTailHold', { name: '句尾定格', en: 'Tail Hold', tags: ['emotional', 'calm', 'editorial'], w: 1, ae: 'drift', minDur: 1,
  outDur: (dur) => clamp(dur * 0.4, 0.5, 1.6),
  apply(env, it, p, cx) {
    const M = phraseModel(env); if (!M || !M.units.length) return;
    const last = M.units.length - 1, lu = M.units[last];
    const G = unitGeom(env, it, M), cut = env.cut;
    const outAbs = cut.start + cut.dur - cx.outDur, D = Math.max(0.2, cx.outDur);
    // 最後一個詞在 ph（0..1）開始離場：尾音唱完那一刻，限制在退場時間的 55%–88%
    const ph = M.real ? clamp((lu.e - outAbs) / D, 0.55, 0.88) : 0.72;
    const sz = it.size, single = last === 0;
    it.charFns.push((i) => {
      const ui = G.gu[i]; if (ui == null || ui < 0) return null;
      if (ui !== last || single && false) {
        const q = E.inCubic(clamp(p / 0.4 - ui * 0.06));
        return q <= 0 ? null : q >= 1 ? HIDE : { a: 1 - q, dy: q * sz * 0.35, s: 1 - q * 0.08 };
      }
      const q = clamp((p - ph) / (1 - ph));
      if (q <= 0) return null;
      if (q >= 1) return HIDE;
      return { a: 1 - E.inCubic(q), s: 1 + 0.14 * E.outCubic(q) };
    });
    const hasLast = G.ub.has(last);
    if (!hasLast) return;
    addPost(it, (e, i2) => {
      if (e.pass !== 'main') return;
      const b = G.ub.get(last), k = clamp((p - 0.3) / 0.15) * (1 - clamp((p - ph) / Math.max(0.05, (1 - ph) * 0.6)));
      if (k <= 0.01) return;
      const acc = accentFor(e.sc, i2.color || e.sc.fg), m = sz * (0.32 - 0.1 * E.outCubic(k)), L = sz * 0.3, lw = Math.max(2, sz * 0.035);
      withFx(e, i2, () => {
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => {
          const px = (a < 0 ? b.x0 : b.x1) + a * m, py = (c < 0 ? b.y0 : b.y1) + c * m * 0.7;
          e.line([[px - a * L, py], [px, py], [px, py - c * L]], acc, lw, k * (i2.alpha ?? 1), false);
          // 角點菱形＋內側一道細角框（雙層的定格框）
          dia(e, px, py, lw * 1.6, acc, k * (i2.alpha ?? 1));
          const ix = px - a * lw * 3, iy = py - c * lw * 3;
          e.line([[ix - a * L * 0.55, iy], [ix, iy], [ix, iy - c * L * 0.55]], e.sc.fg, Math.max(1, lw * 0.4), 0.6 * k * (i2.alpha ?? 1), false);
        });
      }, true);
    });
  },
});

/* ###################################################################################################
   後景字（depth 部件）：畫在 OBS 的後景來源（主播角色下面）的歌詞字。契約在 lyric-template-jizura.js「後景字」一節：
   J.register('decor', key, { depth: true, special: true, layer: 'back', back(env, glyphs, bb, P), plan?, fits?, rate? })。
   special＝不進 DECOR_ORDER（規劃器抽不到、cut.decor 裡不會出現）；由轉接層在規劃後另外指定，前景頁那句照畫。
   ################################################################################################### */
const DEPTH_PUNCT = /[\s、。，．,.!！?？…・「」『』（）()"'“”‘’~〜ー―\-:：;；]/g;
/* 這個 cut（兩側模式含另一半）的主角詞：背後大字、bigChar、watermarkKanji 共用（2026-11-28 第四輪改規則）。
   候選＝LyricPhrases 的全部主角詞候選。每個候選的「實字」：中文＝去掉 WEAK_ZH（虛字：助詞、介詞、方位、數詞、量詞、代詞、
   否定／副詞／能願、補語）後剩下、且連在一起的字；日文（詞裡有假名）＝去掉句尾助詞後，詞頭那一串漢字（全假名不收）。
   沒有實字、或實字不連在一起的候選不收。調整分數＝原分數＋1.5（整個詞都是實字）＋1（前一節是／結尾是「的／の」）
   ＋再 1.5（那個「的」後面的詞剛好是整句最後一節：句尾的中心名詞，「不會睡的燈」→燈）。分數最高的勝，同分照原順序；
   字面＝實字（1–2 個），3 個以上換下一個候選；都不行＝這個 cut 沒有主角詞。
   沒有斷詞模組（舊版 OBS 沒有 Intl.Segmenter）時退回句尾 1–2 個字（背後大字才用；heroOnly 不猜）。英文不用。
   s／e＝起音與收音（秒；沒有逐字時間時 null） */
const CJK1 = /^[㐀-鿿豈-﫿぀-ヿ]$/;
const KANA = /[぀-ヿ]/;
const WEAK_ZH = new Set(Array.from(
  '的了嗎呢吧啊呀啦喔哦嘛' +                 // 語氣助詞
  '在把被給讓以從向往為和跟與而但卻於及' +     // 介詞、連詞
  '前後裡里內外上下中間邊另' +               // 方位、時間
  '一二兩三四五六七八九十百千萬幾零' +        // 數詞
  '個首艘盞次些點張片顆朵條隻雙場段句聲' +   // 量詞
  '這那哪我你妳他她它們誰咱' +                // 代詞、指示
  '不沒有無還就都也很太又再才會能要想可' +     // 否定、副詞、能願
  '過到進出來去起著得地是成'));               // 補語、助詞性動詞
const JA_TAIL_PARTICLE = /[がのをにへとではもやねよかな]+$/;
function heroStrong(word) {
  const w = String(word || '').replace(DEPTH_PUNCT, '');
  if (!w) return null;
  if (KANA.test(w)) {
    const stem = w.replace(JA_TAIL_PARTICLE, '');
    const m = stem.match(/^[㐀-鿿豈-﫿]+/);
    return m ? { text: m[0], all: m[0] === stem } : null;
  }
  const ch = [...w];
  if (!ch.every((c) => HAN.test(c))) return null;
  const keep = ch.map((c) => !WEAK_ZH.has(c));
  const first = keep.indexOf(true), last = keep.lastIndexOf(true);
  if (first < 0 || keep.slice(first, last + 1).some((k) => !k)) return null;   // 沒有實字、或實字不連在一起
  return { text: ch.slice(first, last + 1).join(''), all: first === 0 && last === ch.length - 1 };
}
function heroPick(a) {
  const phrases = (a.phrases || []).map((p) => String(typeof p === 'string' ? p : (p && (p.text || p.phrase)) || ''));
  const realIdx = phrases.map((t, i) => (t.replace(DEPTH_PUNCT, '') ? i : -1)).filter((i) => i >= 0);
  const lastIdx = realIdx.length ? realIdx[realIdx.length - 1] : -1;
  const cands = [];
  (a.heroes || []).forEach((h, order) => {
    const st = heroStrong(h && h.phrase);
    if (!st) return;
    let score = Number(h.score) || 0;
    if (st.all) score += 1.5;
    const i = Number.isInteger(h.index) ? h.index : -1;
    const prev = i > 0 ? phrases[i - 1].replace(DEPTH_PUNCT, '') : '';
    if (prev && /[的の]$/.test(prev)) { score += 1; if (i === lastIdx) score += 1.5; }
    cands.push({ text: st.text, score, order });
  });
  cands.sort((x, y) => y.score - x.score || x.order - y.order);
  const hit = cands.find((c) => [...c.text].length <= 2);
  return hit ? hit.text : null;
}
function depthHero(cut, ctx) {
  const text = String(ctx.text || ''), cs = canonSeq(text);
  const clean = t => String(t || '').replace(DEPTH_PUNCT, '');
  const ok = t => { const a = [...t]; return a.length >= 1 && a.length <= 2 && a.every(ch => CJK1.test(ch)); };
  const tl = ctx.timeline && ctx.off >= 0 ? ctx.timeline : null;
  const mainN = canonSeq(cut.text).length;
  const kOf = at => (at < mainN ? ctx.off + at : (ctx.twinOff >= 0 ? ctx.twinOff + (at - mainN) : -1));
  const timeOf = (t) => {
    const seq = canonSeq(t), at = findSeq(cs, seq, 0);
    if (!tl || at < 0) return { s: null, e: null };
    const k0 = kOf(at), k1 = kOf(at + seq.length - 1);
    return { s: k0 >= 0 && tl.s[k0] != null ? tl.s[k0] : null, e: k1 >= 0 && tl.e[k1] != null ? tl.e[k1] : null };
  };
  const LP = LPx();
  let analysed = false;
  if (LP) {
    try {
      const a = LP.analyze(text);
      if (!(a.method === 'fallback' && HAN.test(text)) && a.heroes && a.heroes.length) {
        analysed = true;
        const t = heroPick(a);
        if (t && ok(t)) return Object.assign({ text: t }, timeOf(t));
      }
    } catch (_) { /* 斷詞失敗走下面 */ }
  }
  // heroOnly：上游巨大字部件（bigChar／watermarkKanji）用；沒有斷詞結果就不猜，讓它們照上游原本的選法
  if (analysed || ctx.heroOnly) return null;
  const chars = [...clean(text)];
  if (!chars.length || !CJK1.test(chars[chars.length - 1])) return null;
  const n = chars.length >= 2 && HAN.test(chars[chars.length - 1]) && HAN.test(chars[chars.length - 2]) ? 2 : 1;
  const t = chars.slice(-n).join('');
  return Object.assign({ text: t }, timeOf(t));
}
const BIGW = { cv: null };   // 後景大字的離屏畫布（只建一次，跟著畫布大小調整）
/* 大字的構圖（設計座標）：角色站在字與字「中間」，不是把字吞掉。
   2 個字：角色區域左右各一個，同一條基線、在角色區域中上段，每個字靠角色那一邊壓進角色區域 15% 字寬（看得出被擋、不會整字被擋）。
   1 個字：中心對準角色、在頭和肩膀後面，字寬約角色區域的 1.6 倍（兩側和頭頂都露出來，像名牌掛在人物後面；畫面高度不夠時縮）。
   兩側模式：字還要跟左右兩條歌詞欄（停留時的前景字範圍）至少隔 4% 畫面寬；一路縮到字高 34% 還放不下就不用。 */
function bigWordLayout(info) {
  const { W, H, P } = info, A = info.avatar || { x: W * 0.33, y: H * 0.2, w: W * 0.34, h: H * 0.8, cx: W * 0.5 };
  const chars = [...String(P.text || '')], n = chars.length;
  if (n < 1 || n > 2) return null;
  const rest = info.rest && info.rest.glyphs ? info.rest.glyphs : [];
  // 兩側模式：左右歌詞欄的範圍（停留時的前景字）
  const cols = [];
  if (info.sides) {
    for (const side of [-1, 1]) {
      const gs = rest.filter(g => (g.x < W / 2) === (side < 0) && g.size > 2);
      if (!gs.length) continue;
      cols.push({ x0: Math.min(...gs.map(g => g.x - g.size / 2)), x1: Math.max(...gs.map(g => g.x + g.size / 2)), y0: Math.min(...gs.map(g => g.y - g.size / 2)), y1: Math.max(...gs.map(g => g.y + g.size / 2)) });
    }
  }
  const gap = W * 0.04, m = Math.min(W, H) * 0.015;
  const place = (size) => {
    let items;
    if (n === 2) {
      const ov = size * 0.15, cy = A.y + A.h * 0.36;
      items = [{ ch: chars[0], x: A.x + ov - size / 2, y: cy }, { ch: chars[1], x: A.x + A.w - ov + size / 2, y: cy }];
    } else {
      const top = Math.max(H * 0.02, A.y - H * 0.08);
      items = [{ ch: chars[0], x: A.cx, y: top + size / 2 }];
    }
    const boxes = items.map(it => ({ x0: it.x - size / 2, x1: it.x + size / 2, y0: it.y - size / 2, y1: it.y + size / 2 }));
    if (boxes.some(b => b.x0 < m || b.x1 > W - m || b.y0 < m || b.y1 > H - m)) return null;
    for (const b of boxes) for (const c of cols) {
      if (b.x0 < c.x1 + gap && b.x1 > c.x0 - gap && b.y0 < c.y1 + gap && b.y1 > c.y0 - gap) return null;
    }
    return { items, size, box: { x0: Math.min(...boxes.map(b => b.x0)), x1: Math.max(...boxes.map(b => b.x1)), y0: Math.min(...boxes.map(b => b.y0)), y1: Math.max(...boxes.map(b => b.y1)) } };
  };
  // 想要的字高：2 個字＝畫面高 58%（50–65%）；1 個字＝角色寬 1.6 倍、但不超過畫面能放的高度
  const want = n === 2 ? H * 0.58 : Math.min(A.w * 1.6, H * 0.97 - Math.max(H * 0.02, A.y - H * 0.08));
  const floor = info.sides ? H * 0.34 : (n === 2 ? H * 0.5 : A.w * 1.2);
  for (let size = want; size >= floor - 1e-6; size -= H * 0.02) {
    const r = place(size);
    if (r) return r;
  }
  return null;
}
/* =================================================================== D1 esBackBigWord — 背後大字（depth）
   這句的主角詞（1–2 個字）放得很大畫在後景層，主播角色站在字與字中間（或站在單字前面）。
   高潮段（__jzLoud）是強調色同色相的上下漸層實心字，安靜段是粗外框（字高 2.2%、不透明）；
   進退場靠縮放（約 0.5 秒 outExpo 落定、退場往內收），半透明的時間很短（0.12 秒）；跟著 0.6 秒平均音量 ±3% 呼吸，不閃。
   前景那句照常畫在角色上面，前景字的位置在大字上鏤空一圈。前景整片蓋住時（共用規則）、兩側模式跟歌詞欄擠在一起時不用。 */
reg('decor', 'esBackBigWord', { name: '背後大字', en: 'Big Word Behind', tags: ['pop', 'graphic', 'emotional'], w: 1, ae: 'counter',
  layer: 'back', depth: true, special: true,
  rate: { quiet: 0.2, build: 0.3, loud: 0.45 },
  fits: (cut, ctx) => !!depthHero(cut, ctx),
  plan(rng, cut, ctx) {
    const h = depthHero(cut, ctx);
    if (!h) return null;
    const outAt = cut.end - 0.35;
    const t0 = clamp(Math.min(h.s != null ? h.s - 0.2 : cut.start + 0.1, cut.start + cut.dur * 0.45), cut.start, Math.max(cut.start, outAt - 0.9));
    return { text: h.text, t0, solid: !!ctx.loud, sides: !!ctx.sides };
  },
  layout: bigWordLayout,
  draw() {},
  back(env, glyphs, bb, P) {
    const cut = env.cut, L = env.depth && env.depth.layout;
    if (!cut || !P || !P.text || !L || !L.items) return;
    const t = env.t;
    if (t < P.t0 || t > cut.end) return;
    const sc = env.sc;
    // 進場：0.5 秒縮放落定、前 0.12 秒淡入；退場：最後 0.35 秒往內收、最後 0.12 秒淡出
    const settle = E.outExpo(clamp((t - P.t0) / 0.5)), outK = E.inCubic(clamp((t - (cut.end - 0.35)) / 0.35));
    const alpha = Math.min(clamp((t - P.t0) / 0.12), clamp((cut.end - t) / 0.12));
    if (alpha <= 0.01) return;
    const en = env.depth.energyAt ? env.depth.energyAt(t, 0.6) : null;
    const k = (1.12 - 0.12 * settle) * (1 - 0.14 * outK) * (en == null ? 1 : 1 + 0.03 * clamp((en - 0.5) * 2, -1, 1));
    const font = (env.st.fonts.display && env.st.fonts.display[0]) || 'gothic_black';
    let lineFont = font;
    try { const f = J.faceOf ? J.faceOf(font) : null; if (!f || !(f.weight <= 500)) lineFont = 'gothic_med'; } catch (_) { lineFont = 'gothic_med'; }
    // 顏色只用 scheme：實心＝強調色往 ink（版面色板色，沒有時用底色）混 30% 的同色相上下漸層，兩端都跟前景字色拉開 3:1；
    // 外框＝強調色（不夠亮就用字色）
    const fg = sc.fg || '#ffffff';
    const c1 = J.fitContrast(sc.accent || fg, fg, 3), c2 = J.fitContrast(J.mix(sc.accent || fg, sc.ink || sc.bg, 0.3), fg, 3);
    const line = ctr(sc.accent || fg, sc.bg) >= 1.8 ? sc.accent : fg;
    const size = L.size;
    const ctx = env.ctx, dev = ctx.canvas;
    if (!BIGW.cv) BIGW.cv = document.createElement('canvas');
    const cv = BIGW.cv;
    if (cv.width !== dev.width || cv.height !== dev.height) { cv.width = dev.width; cv.height = dev.height; }
    const x = cv.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
    x.clearRect(0, 0, cv.width, cv.height);
    x.setTransform(ctx.getTransform());
    const benv = Object.assign({}, env, { ctx: x });
    benv.draw = it => J.drawItem(benv, it);
    // 每個字各自以自己的中心縮放（兩個字分在角色兩側，不會一起往中間擠）
    for (const it of L.items) {
      x.save();
      x.translate(it.x, it.y); x.scale(k, k); x.translate(-it.x, -it.y);
      // 細的底色描邊（scheme 的 bg，深色）墊在下面：疊在淺色場景上時字的邊緣仍然清楚，疊在深色場景上看不出來
      if (P.solid) benv.draw({ text: it.ch, font, size, x: it.x, y: it.y, color: c1, gradient: [c1, c2], stroke: Math.max(2, size * 0.016), strokeColor: sc.bg, strokeUnder: true, alpha: 1, ghost: false, plain: true, noWeight: true });
      else {
        benv.draw({ text: it.ch, font: lineFont, size, x: it.x, y: it.y, color: sc.bg, fill: false, stroke: Math.max(5, size * 0.04), strokeColor: sc.bg, alpha: 0.55, ghost: false, plain: true, noWeight: true });
        benv.draw({ text: it.ch, font: lineFont, size, x: it.x, y: it.y, color: line, fill: false, stroke: Math.max(3, size * 0.022), strokeColor: line, alpha: 1, ghost: false, plain: true, noWeight: true });
      }
      x.restore();
    }
    // 前景字底下鏤空（圓角方框，比字大一圈）：字還沒出現或很淡時不挖
    x.globalCompositeOperation = 'destination-out';
    for (const g of glyphs || []) {
      if (!(g.a > 0.25) || !(g.size > 2)) continue;
      const r = g.size * 0.64, rr = g.size * 0.18;
      x.globalAlpha = Math.min(1, g.a * 1.1);
      x.beginPath();
      if (typeof x.roundRect === 'function') x.roundRect(g.x - r, g.y - r, r * 2, r * 2, rr); else x.rect(g.x - r, g.y - r, r * 2, r * 2);
      x.fill();
    }
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(cv, 0, 0);
    ctx.restore();
  },
});

/* 給轉接層／測試讀的清單：group、key、中文名 */
J.ES_PACK = {
  parts: [
    ['treat', 'esSungFill', '真唱填色'], ['enter', 'esSungLand', '唱到才落地'], ['hold', 'esSustainTail', '長音拉絲'], ['decor', 'esOnsetRuler', '時間刻度尺'],
    ['layout', 'esEdgeFall', '窄欄瀑布'], ['layout', 'esCornerL', 'L字轉角'], ['decor', 'esNextLine', '下一句預告'], ['layout', 'esChunlian', '春聯'],
    ['decor', 'esWindowGrille', '鐵窗花'], ['layout', 'esBeatGrid', '間奏數拍格'], ['decor', 'esRepeatMark', '重複計數印'], ['layout', 'esEyeChart', '視力表'],
  ],
  // 第二批（主秀）：分級與標記在 lyric-template-jizura-original.js 的 ORIGINAL_PARTS2
  parts2: [
    ['layout', 'esHeroClose', '主角詞特寫'], ['layout', 'esWordStory', '詞級分鏡'], ['layout', 'esStepStack', '階梯疊字'],
    ['enter', 'esWordSlam', '逐詞砸入'], ['enter', 'esGatherIn', '提前聚攏'], ['enter', 'esInkBloom', '墨染顯影'],
    ['hold', 'esLongSwell', '長音放大'], ['treat', 'esHeroBlock', '重點詞色塊'], ['exit', 'esTailHold', '句尾定格'],
  ],
  // 後景字（depth）：不進隨機池，由轉接層在規劃後指定（lyric-template-jizura.js planDepth）
  depth: [['decor', 'esBackBigWord', '背後大字']],
  bigWordLayout, depthHero, heroStrong, WEAK_ZH,
  phraseModel,
};
})();
