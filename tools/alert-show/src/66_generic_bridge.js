// ======================= Generic bridge: a donation show played for a sub, gift sub or raid =======================
// A donation show draws four things: the name (P.name), a big line (P.amountText), a small line (P.msg) and the title
// (CFG.title). genRegister() registers a donation theme on the sub / gift / raid tiers; when such an entry plays, the bridge
//   - picks the donation tier whose show to use (GEN_FROM) and takes that show's draw function, length and sound,
//   - sets the title for the kind (sub / gift / raid) from the theme's own six-language titles,
//   - swaps P.amountText and P.msg for the kind's text only while the frame is drawn, so the donation state is never touched
//     and nothing carries over between shows (the next donation still sees its own amount and message).
// Big / small line:  gift  "x N"            / "<name> gifted N subs"      (LX nameGift)
//                    raid  "N people"        / "<name> is here with N"    (LX sub1Raid + sub2Raid)
//                    sub   "<name>"          / the theme's thank-you line (o.subLine), else LX nameSub
// It never holds the last scene (CFG.holdSec = 0). Other donation themes can use it the same way: genRegister(index, {...}).
const GEN_FROM = { sub: 'd1', g1: 'd1', g5: 'd1', g10: 'd2', g25: 'd3', g50: 'd4', g100: 'd4', r1: 'd1', r2: 'd2', r3: 'd3', r4: 'd4' };
const genKind = (id) => (id === 'sub' ? 'sub' : id[0] === 'r' ? 'raid' : 'gift');
const GEN_L10N = {
  'zh-TW': { genRaidBig: (n) => `${n} 人` },
  'zh-CN': { genRaidBig: (n) => `${n} 人` },
  ja: { genRaidBig: (n) => `${n} 人` },
  ko: { genRaidBig: (n) => `${n}명` },
  es: { genRaidBig: (n) => viewersEs(n).toUpperCase() },
  en: { genRaidBig: (n) => Number(n) === 1 ? '1 RAIDER' : `${n} RAIDERS` },
};
const genPick = (byLang) => (byLang ? byLang[curLang()] || byLang['zh-TW'] || '' : '');
for (const l of Object.keys(GEN_L10N)) Object.assign(L10N[l], GEN_L10N[l]);

function genText(G) {
  const copy = window.alertConversion;
  if (copy) return { big: copy.sub2 || P.name, small: copy.sub1 };
  const n = window.alertQuantity ?? (CFG.n || 1), name = P.name;
  if (G.kind === 'gift') return { big: `×${n}`, small: LX('nameGift', name, n) };
  if (G.kind === 'raid') return { big: LX('genRaidBig', n), small: `${LX('sub1Raid', name)} ${LX('sub2Raid', n)}` };
  return { big: name, small: genPick(G.subLine) || LX('nameSub', name) };
}
function genWrap(fn) {
  return (ctx, t) => {
    const G = CFG.gen; if (!G) return fn(ctx, t);
    const keep = [P.amountText, P.msg], txt = genText(G);
    P.amountText = txt.big; P.msg = txt.small;
    try { return fn(ctx, t); } finally { P.amountText = keep[0]; P.msg = keep[1]; }
  };
}
// theme: the donation theme index; o.name: the entry name; o.titles: { sub, gift, raid } each { 'zh-TW': ..., en: ..., ... };
// o.subLine (optional): the small line for a sub, by language.
function genRegister(theme, o) {
  for (const [id, from] of Object.entries(GEN_FROM)) {
    const src = (VARS[from] || [])[theme];
    if (!src || !src.fn) throw new Error(`genRegister: ${from} has no theme ${theme}`);
    VARS[id].push({ name: o.name, fn: genWrap(src.fn), dur: src.dur, sfx: `${from}_${theme}`, gen: { from, theme, kind: genKind(id), titles: o.titles, subLine: o.subLine || null } });
  }
}
const _setTierGen = window.setTier;
window.setTier = function (id, v) {
  const d = _setTierGen(id, v), V = (VARS[id] || [])[CFG.v], G = !DON_TIERS[id] && V && V.gen ? V.gen : null;
  CFG.gen = G;
  if (G) {
    CFG.title = genPick(G.titles[G.kind]) || CFG.title;
    CFG.pal = (DON_PAL[G.from] || [])[G.theme] || DON_TIERS[G.from].pal;
    CFG.holdSec = 0;
    const txt = genText(G);
    for (const f of FONT_FAMS) { try { document.fonts.load(f, P.name + txt.big + txt.small + CFG.title); } catch (e) {} }
  }
  return d;
};
