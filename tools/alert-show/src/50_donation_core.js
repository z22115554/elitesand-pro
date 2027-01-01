
// ======================= 斗內演出：共用層（2026-11-25） =======================
// 斗內跟訂閱不同的地方：多了「金額」和「留言」，名字可能是匿名。三種主題（演唱會／夜市／柏青哥）共用這一層：
//   ・等級 d1～d4，第幾種＝第幾個主題：0 演唱會、1 夜市、2 柏青哥。
//   ・外層用 setDonation({ name, anonymous, amountText, message }) 帶資料；金額字串由伺服器排好（NT$1,000、US$40、¥500）。
//   ・留言最多 140 字，只能用 canvas 畫字（不當 HTML）；layoutMsg() 會量字自動換行、縮字，放不下才截斷加「…」。
const DON_TIERS = {   // 秒數以各演出的 VARS 登記為準，這裡只是預設
  d1: { label: '斗內 d1', kind: 'card', dur: 5, pal: 'sky', title: '', n: 0, power: 0.4 },
  d2: { label: '斗內 d2', kind: 'card', dur: 6.5, pal: 'blue', title: '', n: 0, power: 0.6 },
  d3: { label: '斗內 d3', kind: 'card', dur: 8, pal: 'red', title: '', n: 0, power: 0.8 },
  d4: { label: '斗內 d4', kind: 'card', dur: 13, pal: 'rainbow', title: '', n: 0, power: 1.15, hi: true },
};
for (const [id, d] of Object.entries(DON_TIERS)) TIERS[id] = Object.assign({ coins: 120 }, d);
VARS.d1 = []; VARS.d2 = []; VARS.d3 = []; VARS.d4 = [];
window.DON_TIERS = DON_TIERS;
// Donation themes kept in the engine but hidden for now: catalog.json leaves them out, so the server never picks them and the
// panel never lists them (the code and art stay; setTier still plays them for testing). To bring them back, empty this array.
const DON_HELD_THEMES = [0, 1, 2, 3, 4, 5, 6, 7];
window.DON_HELD_THEMES = DON_HELD_THEMES;
const DON_PAL = { d1: ['sky', 'gold', 'blue'], d2: ['blue', 'gold', 'green'], d3: ['red', 'gold', 'red'], d4: ['rainbow', 'gold', 'premium', 'red', 'sky', 'red', 'premium', 'gold', 'red', 'green', 'sky'] };   // 標題配色：每個主題不同（演唱會彩虹／夜市金色／柏青哥頂級）
const isDon = () => !!DON_TIERS[CFG.id];

// ---------- 六語：只放斗內用到的字 ----------
const DON_L10N = {
  'zh-TW': { anon: '匿名', sub1Don: (n) => `${n} 斗內了`, from: (n) => `來自 ${n}`, thanks: '謝謝你的斗內！', mkPrize: '頭獎',
    donTitle: { d1: ['應援收到!', '參加獎!', '斗內感謝!'], d2: ['全場應援!', '四獎!', '熱斗內!'], d3: ['大螢幕感謝!!', '三獎!!', '激熱!!'], d4: ['全場起立!!', '夜市大獎!!', '激熱斗內!!', '緊急快報!!', '謝謝你!!', '必殺斗內!!', '花火斗內!!', '傳說寶箱!!', '雪夜大禮!!', '點燈!!', '水晶球驚喜!!'] },
    nwShow: '斗內快報', nwFlash: '速報', nwMsg: '觀眾留言', nwExtra: '號外', nwIndex: '斗內指數', cyStamp: '感謝',
    mgSfx1: '轟轟轟', mgSfx2: '斬！', mgSfx3: '轟！！', mgAtk: (n) => `${n} 的必殺斗內！`, mgCrit: '會心一擊！',
    pxFound: (n) => `${n} 發現了傳說寶箱！`, pxGot: (n, a) => `${n} 獲得了 ${a}！`, pxRare: '傳說', pxItem: '物品說明' },
  'zh-CN': { anon: '匿名', sub1Don: (n) => `${n} 打赏了`, from: (n) => `来自 ${n}`, thanks: '谢谢你的打赏！',  mkPrize: '头奖',
    donTitle: { d1: ['应援收到!', '参加奖!', '打赏感谢!'], d2: ['全场应援!', '四奖!', '热打赏!'], d3: ['大屏幕感谢!!', '三奖!!', '激热!!'], d4: ['全场起立!!', '夜市大奖!!', '激热打赏!!', '紧急快报!!', '谢谢你!!', '必杀打赏!!', '花火打赏!!', '传说宝箱!!', '雪夜大奖!!', '星光!!', '水晶球之光!!'] },
    nwShow: '打赏快报', nwFlash: '速报', nwMsg: '观众留言', nwExtra: '号外', nwIndex: '打赏指数', cyStamp: '感谢',
    mgSfx1: '轰轰轰', mgSfx2: '斩！', mgSfx3: '轰！！', mgAtk: (n) => `${n} 的必杀打赏！`, mgCrit: '会心一击！',
    pxFound: (n) => `${n} 发现了传说宝箱！`, pxGot: (n, a) => `${n} 获得了 ${a}！`, pxRare: '传说', pxItem: '物品说明' },
  ja: { anon: '匿名さん', sub1Don: (n) => `${n} さんから`, from: (n) => `${n} さんより`, thanks: '投げ銭ありがとう！', mkPrize: '一等賞',
    donTitle: { d1: ['応援ありがとう!', '参加賞!', '投げ銭感謝!'], d2: ['みんなで応援!', '四等賞!', 'アツい投げ銭!'], d3: ['大型ビジョン感謝!!', '三等賞!!', '激アツ!!'], d4: ['総立ち!!', '屋台大当たり!!', '激アツ投げ銭!!', '緊急速報!!', 'ありがとう!!', '必殺投げ銭!!', '打ち上げ花火!!', '伝説の宝箱!!', '雪の贈り物!!', 'ツリーに光を!!', '雪の世界!!'] },
    nwShow: '投げ銭ニュース', nwFlash: '速報', nwMsg: '視聴者コメント', nwExtra: '号外', nwIndex: '投げ銭指数', cyStamp: '感謝',
    mgSfx1: 'ゴゴゴ', mgSfx2: 'ズバッ！', mgSfx3: 'ドォン！！', mgAtk: (n) => `${n} の必殺投げ銭！`, mgCrit: 'クリティカル！',
    pxFound: (n) => `${n} は 伝説の宝箱を 見つけた！`, pxGot: (n, a) => `${n} は ${a} を 手に入れた！`, pxRare: 'レジェンド', pxItem: 'アイテム説明' },
  ko: { anon: '익명', sub1Don: (n) => `${n} 님의 후원`, from: (n) => `${n} 님으로부터`, thanks: '후원 감사합니다!', mkPrize: '1등',
    donTitle: { d1: ['응원 고마워!', '참가상!', '후원 감사!'], d2: ['다 함께 응원!', '4등!', '뜨거운 후원!'], d3: ['전광판 감사!!', '3등!!', '대박!!'], d4: ['기립박수!!', '야시장 대박!!', '잭팟 후원!!', '긴급 속보!!', '고마워!!', '필살 후원!!', '불꽃 후원!!', '전설의 보물상자!!', '크리스마스 선물!!', '등불이 가득!!', '선물이 가득!!'] },
    nwShow: '후원 뉴스', nwFlash: '속보', nwMsg: '시청자 메시지', nwExtra: '호외', nwIndex: '후원 지수', cyStamp: '감사',
    mgSfx1: '쿠구구', mgSfx2: '촤악!', mgSfx3: '쾅!!', mgAtk: (n) => `${n} 님의 필살 후원!`, mgCrit: '크리티컬!',
    pxFound: (n) => `${n} 님이 전설의 보물상자를 발견했다!`, pxGot: (n, a) => `${n} 님이 ${a} 을(를) 획득했다!`, pxRare: '전설', pxItem: '아이템 설명' },
  es: { anon: 'Anónimo', sub1Don: (n) => `${n} donó`, from: (n) => `De ${n}`, thanks: '¡GRACIAS!', mkPrize: '1.er PREMIO',
    donTitle: { d1: ['¡GRACIAS POR EL APOYO!', '¡BUEN INTENTO!', '¡GRACIAS POR DONAR!'], d2: ['¡TODOS A ANIMAR!', '¡4.º PREMIO!', '¡QUÉ DONACIÓN!'], d3: ['¡EN PANTALLA GIGANTE!', '¡3.er PREMIO!', '¡QUÉ ACIERTO!'], d4: ['¡OVACIÓN DE PIE!', '¡GRAN PREMIO!', '¡PREMIO MAYOR!', '¡ÚLTIMA HORA!', '¡GRACIAS!', '¡GOLPE FINAL!', '¡FUEGOS ARTIFICIALES!', '¡BOTÍN LEGENDARIO!', '¡ENTREGA NAVIDEÑA!', '¡ENCIENDE EL ÁRBOL!', '¡BOLA DE NIEVE MÁGICA!'] },
    nwShow: 'DONACIONES AL DÍA', nwFlash: 'URGENTE', nwMsg: 'MENSAJE DEL CHAT', nwExtra: 'EXTRA', nwIndex: 'ÍNDICE DE DONACIONES', cyStamp: 'GRACIAS',
    mgSfx1: 'GRRR', mgSfx2: '¡ZAS!', mgSfx3: '¡BUM!', mgAtk: (n) => `¡DONACIÓN FINAL DE ${n}!`, mgCrit: '¡GOLPE CRÍTICO!',
    pxFound: (n) => `¡${n} encontró un cofre legendario!`, pxGot: (n, a) => `¡${n} obtuvo ${a}!`, pxRare: 'LEGENDARIO', pxItem: 'DETALLES' },
  en: { anon: 'Anonymous', sub1Don: (n) => `${n} tipped`, from: (n) => `from ${n}`, thanks: 'THANK YOU!', mkPrize: '1ST PRIZE',
    donTitle: { d1: ['THANKS FOR THE CHEER!', 'NICE TRY!', 'THANKS FOR THE TIP!'], d2: ['EVERYONE CHEER!', '4TH PRIZE!', 'HOT TIP!'], d3: ['ON THE BIG SCREEN!!', '3RD PRIZE!!', 'BIG HIT!!'], d4: ['STANDING OVATION!!', 'GRAND PRIZE!!', 'JACKPOT TIP!!', 'BREAKING NEWS!!', 'THANK YOU!!', 'FINISHING BLOW!!', 'FIREWORKS!!', 'LEGENDARY LOOT!!', 'CHRISTMAS DELIVERY!!', 'LIGHT THE TREE!!', 'SNOW GLOBE MAGIC!!'] },
    nwShow: 'TIP NEWS', nwFlash: 'BREAKING', nwMsg: 'VIEWER MESSAGE', nwExtra: 'EXTRA', nwIndex: 'TIP INDEX', cyStamp: 'THANKS',
    mgSfx1: 'RUMBLE', mgSfx2: 'SLASH!', mgSfx3: 'BOOM!!', mgAtk: (n) => `${n}'s FINISHING TIP!`, mgCrit: 'CRITICAL!',
    pxFound: (n) => `${n} found a legendary chest!`, pxGot: (n, a) => `${n} obtained ${a}!`, pxRare: 'LEGENDARY', pxItem: 'ITEM INFO' },
};
for (const l of Object.keys(DON_L10N)) Object.assign(L10N[l], DON_L10N[l]);

// ---------- 資料 ----------
const DON_DEMO_MSG = '第一次斗內！每次聽你唱歌，一整天的疲勞都不見了。今天的歌回也超讚，繼續加油喔～';
function cleanMsg(s) {   // 伺服器已經清過；這裡再保險一次：去控制字元、換行變空白、最多 140 字
  const out = Array.from(String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim());
  return out.slice(0, 140).join('');
}
if (P.amountText === undefined) P.amountText = 'NT$5,000';
P.msg = P.msg === undefined ? DON_DEMO_MSG : cleanMsg(P.msg);
function donorName() {
  const raw = String(P.dName ?? P.name ?? '').trim(), anon = P.dAnon === true || P.dAnon === '1';
  return anon || !raw ? LX('anon') : raw;
}
const FONT_DON = [];   // 留言用的字型（Noto 900）已經在 FONT_FAMS 裡
function fontsForDon() { for (const f of FONT_FAMS.concat(FONT_DON)) { try { document.fonts.load(f, P.name + P.msg + P.amountText); } catch (e) {} } }
// Hold the last scene: the donation settings can keep the final scene (name, amount, message on screen) up for 0-20 more seconds.
// Only themes registered with hold: true get longer: the snapped hold is added to CFG.dur and DUR, and runV2's exit follows CFG.dur.
// Ambient motion (snow, stars, the character's idle moves) keeps using the real t; one-off cues before the exit use donEndT(t).
function cleanHold(v) {
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : 0;
  return Number.isNaN(n) ? 0 : Math.min(20, Math.max(0, n));
}
// The hold snaps to whole phrases of the theme's music (holdAudio.unit beats), so the music returns to the ending on a
// phrase line: round to the nearest phrase, at least one, never past 20 s. catalog.json carries the phrase as holdStep and the
// server snaps the same way (server/services/overlay-show.js snapHoldSec), so its timer matches the stage.
function donHoldStep(V) {
  const a = V && V.holdAudio, s = a ? Math.round(Number(a.beat) * Number(a.unit) * 1000) / 1000 : 0;
  return s > 0 ? s : 0;
}
function donSnapHold(sec, step) {
  if (!(sec > 0)) return 0;
  if (!(step > 0)) return sec;
  const n = Math.min(Math.floor(20 / step + 1e-9), Math.max(1, Math.round(sec / step)));
  return Math.round(n * step * 1000) / 1000;
}
P.holdSec = 0;
function donEndT(t, at = 12.45) { const h = CFG.holdSec || 0; return t <= at ? t : Math.max(at, t - h); }   // stays at `at` during the hold, then carries on
window.setDonation = function (o = {}) {
  P.dName = String(o.name ?? ''); P.dAnon = !!o.anonymous; P.amountText = String(o.amountText ?? '').slice(0, 24); P.msg = cleanMsg(o.message);
  P.holdSec = cleanHold(o.holdSec);
  setTier(CFG.id, CFG.v); fontsForDon();
};
const _setTierDon = window.setTier;
window.setTier = function (id, v) {
  const don = !!DON_TIERS[id];
  if (don) P.name = donorName();
  const d = _setTierDon(id, v);
  if (don) {
    const list = (L10N[curLang()].donTitle || {})[id] || L10N['zh-TW'].donTitle[id] || [];
    CFG.title = list[CFG.v] || list[0] || ''; CFG.n = 0; CFG.pal = (DON_PAL[id] || [])[CFG.v] || CFG.pal;
    CFG.sub1 = LX('sub1Don', P.name); CFG.sub2 = P.amountText; CFG.medalText = P.amountText; CFG.ticker = `JACKPOT ★ ${CFG.title.replace(/^¡|!+$/g, '')} ★ ${P.amountText} ★`;
    const V = (VARS[id] || [])[CFG.v];
    CFG.holdSec = V && V.hold ? donSnapHold(P.holdSec || 0, donHoldStep(V)) : 0;
    if (CFG.holdSec) { CFG.dur += CFG.holdSec; window.DUR = CFG.dur; return window.DUR; }
  }
  return d;
};

// ---------- 留言排版：量字換行，放不下就縮字，縮到最小還放不下才截斷 ----------
const CJK_RE = /[\u2E80-\u9FFF\uAC00-\uD7AF\u3040-\u30FF\uF900-\uFAFF\uFF00-\uFFEF]/;
const CLOSE_RE = /^[，。、！？：；」』）】〉》,.!?:;)\]}…～ー]/;   // 不放在行首的標點：掛在上一行尾巴
const TOK_RE = /[\u2E80-\u9FFF\uAC00-\uD7AF\u3040-\u30FF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uAC00-\uD7AF\u3040-\u30FF\uF900-\uFAFF\uFF00-\uFFEF]+|\s+/gu;
function wrapLines(ctx, text, maxW) {
  const toks = text.match(TOK_RE) || [], lines = []; let cur = '';
  const fits = (s) => ctx.measureText(s.trimEnd()).width <= maxW;
  const pushLong = (tok) => {   // 一個字串就比一行寬（長網址、一長串英文）：拆成單字元
    for (const ch of Array.from(tok)) { if (fits(cur + ch)) cur += ch; else { if (cur.trim()) lines.push(cur.trimEnd()); cur = ch; } }
  };
  for (const tok of toks) {
    if (/^\s+$/.test(tok)) { if (cur) cur += ' '; continue; }
    if (fits(cur + tok)) { cur += tok; continue; }
    if (CLOSE_RE.test(tok) && Array.from(tok).length <= 2 && cur.trim()) { cur += tok; continue; }   // 標點不換到下一行開頭
    if (!cur.trim()) { cur = ''; pushLong(tok); continue; }
    lines.push(cur.trimEnd()); cur = '';
    if (fits(tok)) cur = tok; else pushLong(tok);
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}
const _msgLay = new Map();
// 回傳 { size, lines, lh }：o.max／o.min 字級、o.gap 行距倍數、o.weight、o.fam
function layoutMsg(text, maxW, maxH, o = {}) {
  const fam = o.fam || "'Noto Sans TC'", wt = o.weight || 900, gap = o.gap || 1.32, max = o.max || 64, min = o.min || 26;
  const key = [curLang(), text, maxW, maxH, fam, wt, gap, max, min].join('|'); const hit = _msgLay.get(key); if (hit) return hit;
  g.save(); let size = max, lines = [];
  for (;;) {
    g.font = `${wt} ${size}px ${fam}`; lines = wrapLines(g, text, maxW);
    if (lines.length * size * gap <= maxH || size <= min) break;
    size = Math.max(min, Math.floor(size * 0.93));
  }
  const cap = Math.max(1, Math.floor(maxH / (size * gap)));
  if (lines.length > cap) {   // 最小字級還放不下：留前面幾行，最後一行截斷加「…」
    lines = lines.slice(0, cap); let last = lines[cap - 1];
    while (Array.from(last).length > 1 && g.measureText(last + '…').width > maxW) last = Array.from(last).slice(0, -1).join('');
    lines[cap - 1] = last.trimEnd() + '…';
  }
  g.restore();
  const out = { size, lines, lh: size * gap, fam, wt };
  if (_msgLay.size > 200) _msgLay.clear(); _msgLay.set(key, out); return out;
}
// 在 (x, y) 為中心的 w×h 框裡畫留言；o.reveal＝顯示前幾個字（打字效果，版面先照全文排好不會跳）
function drawMsg(ctx, text, x, y, w, h, o = {}) {
  if (!text) return null;
  const L = layoutMsg(text, w, h, o), n = L.lines.length, top = y - (n * L.lh) / 2 + L.lh / 2, align = o.align || 'center';
  const ax = align === 'left' ? x - w / 2 : align === 'right' ? x + w / 2 : x;
  ctx.save(); ctx.font = `${L.wt} ${L.size}px ${L.fam}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  let left = o.reveal ?? Infinity, maxLW = 0;
  for (let i = 0; i < n && left > 0; i++) {
    const chars = Array.from(L.lines[i]), s = left >= chars.length ? L.lines[i] : chars.slice(0, Math.floor(left)).join(''); left -= chars.length;
    const ly = top + i * L.lh;
    if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.lw ?? L.size * 0.22; ctx.strokeText(s, ax, ly); }
    if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = o.glowB ?? 18; }
    ctx.fillStyle = o.fill || '#fff'; ctx.fillText(s, ax, ly); ctx.shadowBlur = 0;
    maxLW = Math.max(maxLW, ctx.measureText(L.lines[i]).width);
  }
  if (o.box !== false && (o.reveal ?? Infinity) >= Array.from(text).length) {
    const bx = align === 'left' ? ax : align === 'right' ? ax - maxLW : ax - maxLW / 2;
    dbgBox(ctx, 'text', 'msg', bx, top - L.lh / 2, bx + maxLW, top + (n - 0.5) * L.lh);
  }
  ctx.restore(); return L;
}
const msgLen = () => Array.from(P.msg || '').length;

// ---------- 共用小元件 ----------
let _glowDot = null;
function glowDot() {   // 螢光點（手機燈、螢光棒的光點）：先畫好一張柔光小圖，貼上去不用每顆都模糊
  if (_glowDot) return _glowDot; const c = mk(64, 64), x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return (_glowDot = c);
}
const _tintDots = new Map();
function tintDot(col) { let c = _tintDots.get(col); if (c) return c; c = mk(64, 64); const x = c.getContext('2d'); x.drawImage(glowDot(), 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, 64, 64); x.globalCompositeOperation = 'destination-over'; _tintDots.set(col, c); return c; }
// 銀色紙帶炮：o.from [[x, y, 方向角]...]、t0 發射時間；紙帶往上噴、在空中翻轉、慢慢飄落
const TAPE_SILVER = Array.from({ length: 8 }, (_, i) => `hsl(215,${10 + i / 7 * 18}%,${48 + i / 7 * 48}%)`);   // 顏色字串先排好，每格不用重組
const TAPE_GOLD = Array.from({ length: 8 }, (_, i) => `hsl(44,${70 + i / 7 * 30}%,${42 + i / 7 * 46}%)`);
function silverTapes(ctx, t, t0, o = {}) {
  const l = t - t0; if (l < 0) return; const n = o.n ?? 140, from = o.from || [[300, 1100, -1.75], [760, 1100, -1.62], [1160, 1100, -1.52], [1620, 1100, -1.4]];
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [fx, fy, dir] = from[i % from.length], st = R(i, 61) * 0.18, q = l - st; if (q < 0) continue;
    const ang = dir + (R(i, 62) - 0.5) * 0.7, v = 2300 + R(i, 63) * 1100, k = 1 - Math.exp(-q * 3.2);   // 很快減速：像被空氣擋住
    let x = fx + Math.cos(ang) * v * k / 3.2 + Math.sin(q * 1.6 + i) * 40 * Math.min(1, q), y = fy + Math.sin(ang) * v * k / 3.2 + Math.max(0, q - 0.35) * (150 + R(i, 64) * 90);
    if (y > H + 200 && q > 1) continue;
    const len = 90 + R(i, 65) * 90, tw = q * (5 + R(i, 66) * 6) + i, seg = 4, a0 = ang + Math.PI + Math.sin(tw * 0.7) * 0.8, ca = Math.cos(a0), sa = Math.sin(a0), pal = o.gold && i % 4 === 0 ? TAPE_GOLD : TAPE_SILVER;
    for (let s = 0; s < seg; s++) {   // 一條紙帶分成幾段，每段照翻轉角度給不同亮度＝金屬反光
      const u0 = s / seg, u1 = (s + 1) / seg, w0 = Math.sin(tw + u0 * 3.2) * 26, w1 = Math.sin(tw + u1 * 3.2) * 26;
      const lit = 0.5 + 0.5 * Math.cos(tw + s * 1.3);
      ctx.strokeStyle = pal[Math.round(lit * 7)]; ctx.lineWidth = 9 + 5 * Math.abs(Math.cos(tw + s * 0.7));
      ctx.beginPath(); ctx.moveTo(x + ca * len * u0 + w0, y + sa * len * u0 * 0.4 + len * u0 * 0.9); ctx.lineTo(x + ca * len * u1 + w1, y + sa * len * u1 * 0.4 + len * u1 * 0.9); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- 熱鬧感：跟著配樂的拍子動 ----------
// beatK：t0 起每 P 秒一拍，拍點上是 1，之後很快衰減（鏡頭彈一下、人跳一下用）
function beatK(t, t0, P, t1 = 1e9) { if (t < t0 || t > t1) return 0; return Math.exp(-(((t - t0) % P) / P) * 6); }
const beatN = (t, t0, P) => Math.floor((t - t0) / P);
// 往上飄的愛心、音符、星星（o: x0, x1, y0 出生高度, rise 飄多高, n, cols, size, sp 速度, a 透明度）
function joyFloat(ctx, t, t0, o = {}) {
  if (t < t0) return; const n = o.n ?? 24, cols = o.cols || ['#ff5aa5', '#ffd24a', '#5ad8ff', '#ffffff', '#b07aff'], rise = o.rise ?? 520, sz = o.size ?? 26;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const q = ((t - t0) * (o.sp ?? 0.45) * (0.7 + R(i, 81) * 0.6) + R(i, 82)) % 1, born = t - t0 > R(i, 82) * 0.3; if (!born) continue;
    const x = o.x0 + R(i, 83) * (o.x1 - o.x0) + Math.sin(q * 7 + i) * 26, y = o.y0 - q * rise, a = Math.sin(q * Math.PI) * (o.a ?? 1), s = sz * (0.7 + R(i, 84) * 0.7) * (0.8 + 0.4 * Math.sin(q * Math.PI)), col = cols[i % cols.length], kind = i % 3;
    ctx.globalAlpha = a; ctx.fillStyle = col;
    if (kind === 0) { heartPath(ctx, x, y, s * 0.55); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); }
    else if (kind === 1) { ctx.font = `900 ${Math.round(s * 1.6)}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,10,40,0.6)'; ctx.strokeText('♪', x, y); ctx.fillText('♪', x, y); }
    else star4(ctx, x, y, s * 0.9, col, a);
  }
  ctx.restore();
}
// 上升的氣球（o: x0, x1, n, cols, t1 什麼時候開始放）
function balloons(ctx, t, t0, o = {}) {
  if (t < t0) return; const n = o.n ?? 12, cols = o.cols || ['#ff4a6a', '#ffd24a', '#5ad8ff', '#ff8ab0', '#8a5aff', '#5aff8a'];
  ctx.save();
  for (let i = 0; i < n; i++) {
    const st = R(i, 91) * 1.2, l = t - t0 - st; if (l < 0) continue;
    const x = o.x0 + R(i, 92) * (o.x1 - o.x0) + Math.sin(l * 1.3 + i) * 30, y = H + 120 - l * (240 + R(i, 93) * 160), r = 46 + R(i, 94) * 22; if (y < -200) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + r * 1.15); ctx.quadraticCurveTo(x + 14, y + r * 1.8, x - 6, y + r * 2.6); ctx.stroke();
    const gr = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, cols[i % cols.length]); gr.addColorStop(1, cols[i % cols.length]);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y, r * 0.86, r, Math.sin(l + i) * 0.1, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 8, y + r * 0.98); ctx.lineTo(x + 8, y + r * 0.98); ctx.lineTo(x, y + r * 1.15); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
