// Generated from practice-cards by studio/build.cjs
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// <stdin>
var stdin_exports = {};
__export(stdin_exports, {
  BACKGROUNDS: () => BACKGROUNDS,
  BADGE_DEFS: () => BADGE_DEFS,
  DETAIL_LABELS: () => DETAIL_LABELS,
  EDITIONS: () => EDITIONS,
  GRADES: () => GRADES,
  LAYOUTS: () => LAYOUTS,
  NEW_SERIES_WEIGHT: () => NEW_SERIES_WEIGHT,
  PALETTES: () => PALETTES,
  PATTERNS: () => PATTERNS,
  PITY_DUPLICATES: () => PITY_DUPLICATES,
  PRACTICE_DETAIL_LABELS: () => PRACTICE_DETAIL_LABELS,
  PRACTICE_DETAIL_SHORT: () => PRACTICE_DETAIL_SHORT,
  PRACTICE_RATE_HINTS: () => PRACTICE_RATE_HINTS,
  SERIES: () => SERIES,
  VERSION: () => VERSION,
  badgesFromPractice: () => badgesFromPractice,
  badgesFromStats: () => badgesFromStats,
  chooseReward: () => chooseReward,
  collectOutcome: () => collectOutcome,
  collectionState: () => collectionState,
  detailsFromTotal: () => detailsFromTotal,
  editionById: () => editionById,
  editionOdds: () => editionOdds,
  floor2: () => floor2,
  gradeFor: () => gradeFor,
  makeSpec: () => makeSpec,
  normaliseScore: () => normaliseScore,
  normalizeSong: () => normalizeSong,
  poolKey: () => poolKey,
  randomLook: () => randomLook,
  serialLabel: () => serialLabel,
  seriesById: () => seriesById,
  statsFromPractice: () => statsFromPractice,
  totalFromDetails: () => totalFromDetails
});
module.exports = __toCommonJS(stdin_exports);

// practice-cards/src/data.js
var VERSION = "4.0";
var GRADES = [
  { id: "N", min: 0, label: "普通", material: "霧面印刷", materialEn: "MATTE", tier: 0, color: "#b4bccb", glow: "#c9d1de" },
  { id: "R", min: 60, label: "稀有", material: "金屬反光", materialEn: "METALLIC", tier: 1, color: "#d6e0ec", glow: "#e8f0fa" },
  { id: "SR", min: 75, label: "珍稀", material: "銀箔", materialEn: "SILVER FOIL", tier: 2, color: "#9fd4ff", glow: "#7cc4ff" },
  { id: "SSR", min: 85, label: "史詩", material: "虹彩碎箔", materialEn: "HOLO SHARDS", tier: 3, color: "#d9adff", glow: "#b77dff" },
  { id: "UR", min: 95, label: "傳說", material: "金箔光軌", materialEn: "GOLD RAILS", tier: 4, color: "#ffd27a", glow: "#ffbf3d" },
  { id: "LR", min: 98, label: "幻彩典藏", material: "稜鏡星芒", materialEn: "PRISM STAR", tier: 5, color: "#fff1c7", glow: "#ffffff" }
];
function floor2(n) {
  return Math.floor(Math.round(n * 1e3) / 10) / 100;
}
function normaliseScore(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return NaN;
  return floor2(Math.min(100, Math.max(0, n)));
}
function gradeFor(score) {
  let g = GRADES[0];
  for (const x of GRADES) if (score >= x.min) g = x;
  return g;
}
var EDITIONS = [
  { id: "ST", name: "經典原版", en: "BASE", cap: 999, min: 0, weight: 37, tint: null, color: "#c9d3e3" },
  { id: "SI", name: "銀箔平行", en: "SILVER", cap: 199, min: 60, weight: 25, tint: "#e6eef8", color: "#e6eef8" },
  { id: "AZ", name: "冰藍折射", en: "ICE REFRACTOR", cap: 99, min: 75, weight: 18, tint: "#7fdcff", color: "#8fe3ff" },
  { id: "RB", name: "紅寶石版", en: "RUBY", cap: 50, min: 85, weight: 10, tint: "#ff5c8a", color: "#ff8fb0" },
  { id: "AU", name: "香檳金箔", en: "GOLD", cap: 20, min: 95, weight: 7, tint: "#ffcf6b", color: "#ffd98a" },
  { id: "PR", name: "稜鏡典藏", en: "PRISM", cap: 5, min: 98, weight: 2.5, tint: "prism", color: "#d4c4ff" },
  { id: "OS", name: "唯一之聲", en: "ONE OF ONE", cap: 1, min: 98, weight: 0.5, tint: "black", color: "#fff1c7" }
];
var editionById = (id) => EDITIONS.find((e) => e.id === id) || EDITIONS[0];
function serialLabel(number, cap) {
  if (!number) return "SAMPLE";
  const digits = String(cap).length;
  const pad = cap >= 10 ? Math.max(2, digits) : 1;
  return String(number).padStart(pad, "0") + "/" + cap;
}
var PALETTES = {
  midnight: { name: "午夜靛藍", deep: "#060a1d", mid: "#16224e", hi: "#3c5ab8", accent: "#93b4ff", accent2: "#e2c8ff", ink: "#f4f6ff" },
  ocean: { name: "冰藍海潮", deep: "#03131f", mid: "#0a3858", hi: "#1f7aa8", accent: "#82e4ff", accent2: "#c6fff2", ink: "#f2fbff" },
  violet: { name: "紫晶暮光", deep: "#0e071d", mid: "#2b1450", hi: "#6c40b4", accent: "#cdaaff", accent2: "#ff9fe0", ink: "#fbf6ff" },
  rose: { name: "玫紅月影", deep: "#180614", mid: "#481236", hi: "#a8336f", accent: "#ffabd0", accent2: "#ffe0a8", ink: "#fff6fa" },
  jade: { name: "翡翠微光", deep: "#03130e", mid: "#0c392c", hi: "#1f7a5c", accent: "#93f2ca", accent2: "#ecffb4", ink: "#f3fff9" },
  sunset: { name: "琥珀落日", deep: "#170805", mid: "#4d1c11", hi: "#c45c2a", accent: "#ffc47c", accent2: "#ff7ea4", ink: "#fff8f0" },
  moonstone: { name: "月石銀灰", deep: "#0a0c11", mid: "#252a35", hi: "#5c667b", accent: "#e4ecf6", accent2: "#b9c9ff", ink: "#ffffff" },
  ruby: { name: "紅寶酒紅", deep: "#130309", mid: "#470a21", hi: "#a5173f", accent: "#ff7ea8", accent2: "#ffd3a2", ink: "#fff5f7" },
  mint: { name: "薄荷晶綠", deep: "#04110f", mid: "#0e3832", hi: "#2a8a78", accent: "#aaffe1", accent2: "#bcd9ff", ink: "#f2fffb" },
  champagne: { name: "香檳鎏金", deep: "#110b05", mid: "#382813", hi: "#8c6831", accent: "#ffe2a3", accent2: "#fff3d4", ink: "#fffaf0" },
  acid: { name: "螢光青檸", deep: "#060b03", mid: "#1c2c0b", hi: "#4f7a14", accent: "#d8ff7c", accent2: "#7cffe2", ink: "#fbfff2" }
};
var BACKGROUNDS = {
  stage: "舞台聚光",
  skyline: "城市夜景",
  cosmos: "星雲宇宙",
  cathedral: "玫瑰花窗",
  glitch: "數位失真",
  petals: "花雨",
  tides: "深海光紋",
  sunburst: "日冕光芒",
  aurora: "極光",
  equalizer: "聲波頻譜",
  vinyl: "黑膠溝紋",
  prism: "晶體切面"
};
var LAYOUTS = {
  idol: "舞台全幅",
  vinyl: "黑膠唱片",
  ticket: "演唱會票根",
  prizm: "斜紋賽卡",
  arch: "聖堂拱窗",
  cover: "雜誌封面",
  hud: "賽博介面",
  crystal: "晶鑽切角",
  polaroid: "拍立得",
  stamp: "紀念郵票",
  poster: "演唱會海報",
  ornate: "金邊典藏"
};
var PATTERNS = {
  pinstripe: "細斜紋",
  checker: "菱格",
  dust: "微光細砂",
  stardust: "星屑",
  mosaic: "碎冰",
  hex: "蜂巢",
  ripple: "漣漪",
  bands: "波光帶"
};
var S = (n, id, name, en, background, frame, pattern, palette) => ({ id: "S01-" + String(n).padStart(3, "0"), name, en, look: { background, frame, pattern, palette } });
var SERIES = [
  S(1, 1, "午夜黑膠", "MIDNIGHT VINYL", "vinyl", "vinyl", "pinstripe", "midnight"),
  S(2, 2, "城市安可", "CITY ENCORE", "skyline", "ticket", "checker", "ocean"),
  S(3, 3, "星穹典藏", "CELESTIAL ARCHIVE", "cosmos", "crystal", "stardust", "violet"),
  S(4, 4, "回聲聖堂", "CHAPEL OF ECHO", "cathedral", "arch", "mosaic", "moonstone"),
  S(5, 5, "失真訊號", "SIGNAL BREAK", "glitch", "hud", "checker", "acid"),
  S(6, 6, "花雨序曲", "PETAL OVERTURE", "petals", "idol", "stardust", "rose"),
  S(7, 7, "深藍樂章", "DEEP BLUE", "tides", "arch", "ripple", "ocean"),
  S(8, 8, "日冕合唱", "SOLAR CHORUS", "sunburst", "prizm", "bands", "sunset"),
  S(9, 9, "霜晶音符", "FROST NOTE", "prism", "crystal", "mosaic", "moonstone"),
  S(10, 10, "絲絨夜曲", "VELVET NOCTURNE", "stage", "cover", "pinstripe", "ruby"),
  S(11, 11, "翡翠花園", "JADE GARDEN", "petals", "cover", "dust", "jade"),
  S(12, 12, "霓虹共振", "NEON RESONANCE", "equalizer", "hud", "hex", "violet"),
  S(13, 13, "金色時分", "GOLDEN HOUR", "skyline", "prizm", "pinstripe", "champagne"),
  S(14, 14, "宇宙花火", "COSMIC BLOOM", "cosmos", "idol", "dust", "violet"),
  S(15, 15, "黑白現場", "MONOCHROME LIVE", "stage", "ticket", "checker", "moonstone"),
  S(16, 16, "王冠終章", "ROYAL FINALE", "cathedral", "crystal", "hex", "champagne"),
  S(17, 17, "像素心跳", "PIXEL HEART", "glitch", "cover", "checker", "rose"),
  S(18, 18, "月光潮汐", "MOON TIDE", "tides", "idol", "ripple", "midnight"),
  S(19, 19, "光譜疾走", "SPECTRUM RUSH", "aurora", "prizm", "bands", "acid"),
  S(20, 20, "緋紅舞台", "CRIMSON STAGE", "equalizer", "ticket", "pinstripe", "ruby"),
  S(21, 21, "星塵華爾滋", "STARDUST WALTZ", "cosmos", "arch", "stardust", "mint"),
  S(22, 22, "銀光穹頂", "SILVER CATHEDRAL", "cathedral", "vinyl", "hex", "moonstone"),
  S(23, 23, "稜光記憶", "PRISM MEMORY", "prism", "hud", "mosaic", "mint"),
  S(24, 24, "最後的安可", "LAST ENCORE", "sunburst", "vinyl", "dust", "champagne"),
  S(25, 25, "拍立得回憶", "INSTANT MEMORY", "petals", "polaroid", "dust", "rose"),
  S(26, 26, "夏夜明信片", "SUMMER POSTCARD", "skyline", "polaroid", "stardust", "ocean"),
  S(27, 27, "星光郵戳", "STARLIGHT POST", "cosmos", "stamp", "stardust", "midnight"),
  S(28, 28, "花信郵票", "BLOSSOM STAMP", "petals", "stamp", "checker", "jade"),
  S(29, 29, "一夜限定", "ONE NIGHT ONLY", "stage", "poster", "bands", "ruby"),
  S(30, 30, "極光巡演", "AURORA TOUR", "aurora", "poster", "ripple", "mint"),
  S(31, 31, "金冠典藏", "CROWN RESERVE", "cathedral", "ornate", "hex", "champagne"),
  S(32, 32, "月下華章", "MOONLIT ANTHEM", "tides", "ornate", "mosaic", "moonstone")
];
var seriesById = (id) => SERIES.find((s) => s.id === id);
var DETAIL_LABELS = ["音準", "節奏", "穩定度"];
function totalFromDetails(stats) {
  return floor2(stats.reduce((a, b) => a + b, 0) / stats.length);
}
function detailsFromTotal(total, seedText = "") {
  total = normaliseScore(total);
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  const r1 = (h >>> 0) % 1e3 / 1e3, r2 = (h >>> 10 >>> 0) % 1e3 / 1e3;
  const room = Math.min(100 - total, total, 4.5);
  const a = Math.round((0.35 + r1 * 0.65) * room * 100);
  const b = Math.round((0.15 + r2 * 0.6) * room * 100);
  const offs = [a - Math.round(b / 2), -a, Math.round(b / 2)];
  offs[2] -= offs.reduce((x, y) => x + y, 0);
  const base = Math.round(total * 100);
  let stats = offs.map((o) => Math.min(1e4, Math.max(0, base + o)) / 100);
  if (Math.round(stats.reduce((x, y) => x + y * 100, 0)) !== base * 3) stats = [total, total, total];
  return stats;
}
var BADGE_DEFS = {
  pitch: { label: "音準精準", icon: "note" },
  pitchX: { label: "絕對音準", icon: "note" },
  rhythm: { label: "節奏穩定", icon: "beat" },
  rhythmX: { label: "節拍完美", icon: "beat" },
  breath: { label: "氣息穩定", icon: "wave" },
  allround: { label: "全面發揮", icon: "star" },
  finish: { label: "完整演唱", icon: "mic" },
  // 練唱引擎真的有的資料：技巧次數、整首沒有 MISS
  vibrato: { label: "顫音", icon: "wave" },
  longtone: { label: "長音", icon: "note" },
  slide: { label: "滑音", icon: "beat" },
  fullcombo: { label: "全連擊", icon: "star" }
};
function badgesFromStats(stats) {
  const [p, r, s] = stats, out = [];
  if (p >= 97) out.push("pitchX");
  else if (p >= 88) out.push("pitch");
  if (r >= 97) out.push("rhythmX");
  else if (r >= 88) out.push("rhythm");
  if (s >= 88) out.push("breath");
  if (Math.min(p, r, s) >= 85 && out.length < 3) out.push("allround");
  if (!out.length) out.push("finish");
  return out.slice(0, 3);
}
var PRACTICE_DETAIL_LABELS = ["完美率", "命中率", "連擊率"];
var PRACTICE_DETAIL_SHORT = ["PFT", "HIT", "CMB"];
var PRACTICE_RATE_HINTS = ["單句達 80 分", "單句達 35 分", "連續達 60 分的最長句數"];
function statsFromPractice(result) {
  const lines = Math.max(0, Math.floor(Number(result && result.lines) || 0));
  const tiers = result && result.tiers || {};
  if (!lines) return [0, 0, 0];
  const pct = (n) => normaliseScore(Math.max(0, Math.min(lines, Number(n) || 0)) / lines * 100);
  return [pct(tiers.PERFECT), pct(lines - (Number(tiers.MISS) || 0)), pct(result.maxCombo)];
}
function badgesFromPractice(result) {
  const tech = result && result.tech || {}, tiers = result && result.tiers || {}, out = [];
  const lines = Number(result?.lines);
  if (lines > 0 && Number(result.maxCombo) === lines && !Number(tiers.MISS) && !Number(tiers.GOOD)) out.push("fullcombo");
  if (tech.VIBRATO > 0) out.push("vibrato");
  if (tech["LONG TONE"] > 0) out.push("longtone");
  if (tech.SLIDE > 0) out.push("slide");
  if (!out.length) out.push("finish");
  return out.slice(0, 3);
}
function editionOdds(score) {
  const eligible = EDITIONS.filter((e) => e.min <= score);
  const total = eligible.reduce((a, e) => a + e.weight, 0);
  return EDITIONS.map((e) => ({ ...e, eligible: e.min <= score, p: e.min <= score ? e.weight / total : 0 }));
}
var normalizeSong = (s) => String(s).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
var poolKey = (song, seriesId, editionId) => JSON.stringify([normalizeSong(song), seriesId, editionId]);
var NEW_SERIES_WEIGHT = 3;
var PITY_DUPLICATES = 5;
var tierOf = (id) => (GRADES.find((g) => g.id === id) || GRADES[0]).tier;
function collectionState(history) {
  const best = /* @__PURE__ */ new Map();
  let dry = 0;
  for (const h of history || []) {
    if (!h || !seriesById(h.seriesId)) continue;
    const prev = best.get(h.seriesId);
    dry = prev ? dry + 1 : 0;
    if (!prev || tierOf(h.grade) > tierOf(prev)) best.set(h.seriesId, GRADES[tierOf(h.grade)].id);
  }
  return { best, dry, pity: dry >= PITY_DUPLICATES && best.size < SERIES.length };
}
function collectOutcome(best, seriesId, grade) {
  const prev = best.get(seriesId);
  if (!prev) return { status: "new", prev: null };
  if (tierOf(grade) > tierOf(prev)) return { status: "upgrade", prev };
  return { status: "dup", prev };
}
function chooseReward(score, song, stock, random = Math.random, opts = {}) {
  const owned = opts.owned && typeof opts.owned.has === "function" ? opts.owned : null;
  let available = EDITIONS.filter((e) => e.min <= score).map((e) => ({ edition: e, series: SERIES.filter((s) => (stock.get(poolKey(song, s.id, e.id)) || 0) < e.cap) })).filter((a) => a.series.length);
  if (!available.length) throw Error("這首歌的可用版本已全部發行完畢。");
  const pity = Boolean(opts.pity && owned);
  if (pity) {
    const fresh = available.map((a) => ({ ...a, series: a.series.filter((s) => !owned.has(s.id)) })).filter((a) => a.series.length);
    if (fresh.length) available = fresh;
  }
  let roll = random() * available.reduce((s, a) => s + a.edition.weight, 0), chosen = available[available.length - 1];
  for (const a of available) {
    roll -= a.edition.weight;
    if (roll < 0) {
      chosen = a;
      break;
    }
  }
  const weightOf = (s) => owned && !owned.has(s.id) ? NEW_SERIES_WEIGHT : 1;
  let pickRoll = random() * chosen.series.reduce((t, s) => t + weightOf(s), 0), series2 = chosen.series[chosen.series.length - 1];
  for (const s of chosen.series) {
    pickRoll -= weightOf(s);
    if (pickRoll < 0) {
      series2 = s;
      break;
    }
  }
  const key = poolKey(song, series2.id, chosen.edition.id);
  return { series: series2, edition: chosen.edition, key, number: (stock.get(key) || 0) + 1, isNew: owned ? !owned.has(series2.id) : null };
}
function makeSpec({ song, singer, key, score, stats, seriesId, look, editionId = "ST", number = 0, seed = 1, mintId = null, achievements = [], createdAt = null, sample = true, badges = null, detailLabels = null, detailShort = null, source = null }) {
  const series2 = seriesById(seriesId) || SERIES[0];
  score = normaliseScore(score);
  return {
    v: VERSION,
    song,
    singer,
    key: key || "",
    score,
    stats: stats.map(normaliseScore),
    grade: gradeFor(score).id,
    badges: Array.isArray(badges) && badges.length ? badges.filter((b) => BADGE_DEFS[b]).slice(0, 3) : badgesFromStats(stats),
    detailLabels: Array.isArray(detailLabels) && detailLabels.length === 3 ? detailLabels.map(String) : DETAIL_LABELS,
    detailShort: Array.isArray(detailShort) && detailShort.length === 3 ? detailShort.map(String) : ["PIT", "RHY", "STB"],
    ...source ? { source } : {},
    seriesId: series2.id,
    look: { ...look || series2.look },
    custom: Boolean(look),
    editionId,
    number,
    cap: editionById(editionId).cap,
    seed: seed >>> 0,
    mintId,
    achievements,
    createdAt,
    sample
  };
}
function randomLook(rng = Math.random) {
  const pick = (o) => {
    const k = Object.keys(o);
    return k[Math.floor(rng() * k.length)];
  };
  return { background: pick(BACKGROUNDS), frame: pick(LAYOUTS), pattern: pick(PATTERNS), palette: pick(PALETTES) };
}

// <stdin>
var cards = [
  { id: "neon", title: "極夜水族館", latin: "MIDNIGHT AQUARIUM", song: "深海回聲", voice: "聲嶼", color: "#56eeff", ink: "#031c35", score: "98.72", foil: "冰海流銀", serial: "03 / 05" },
  { id: "koi", title: "和風花札", latin: "SCARLET BLOSSOM", song: "花時雨", voice: "緋月", color: "#ff7455", ink: "#320708", score: "100.00", foil: "朱金典藏", serial: "01 / 01" },
  { id: "cloud", title: "星軌觀測所", latin: "CELESTIAL ORBIT", song: "星的軌跡", voice: "雲音", color: "#b69aff", ink: "#180d38", score: "99.46", foil: "星芒稜鏡", serial: "02 / 05" }
];
var series = [
  { title: "幻彩典藏", latin: "I  •  LEGENDARY RARE", pigment: [0.043, 0.055, 0.112], cards },
  { title: "琉璃聖歌", latin: "II  •  CANTICLE OF GLASS", pigment: [0.019, 0.157, 0.146], cards: [
    { id: "forest", title: "翡翠蝶庭", latin: "EMERALD GARDEN", song: "青苔上的信", voice: "森語", color: "#66ffba", ink: "#022e29", score: "99.87", foil: "孔雀石金箔", serial: "02 / 03" },
    { id: "ember", title: "薔薇誓約", latin: "VOW OF THE ROSE", song: "獻給黎明", voice: "餘燼", color: "#ff567e", ink: "#43051b", score: "100.00", foil: "石榴紅金箔", serial: "01 / 01" },
    { id: "cloud", title: "霜羽聖堂", latin: "CHAPEL OF FROST", song: "雪的名字", voice: "雲音", color: "#96e3ff", ink: "#123256", score: "99.62", foil: "冰晶白金箔", serial: "01 / 03" }
  ] },
  { title: "霓虹巡演", latin: "III  •  AFTER HOURS LIVE", pigment: [0.14, 0.045, 0.22], cards: [
    { id: "neon", title: "午夜電台", latin: "MIDNIGHT FM", song: "調頻失眠", voice: "聲嶼", color: "#2bfaff", alt: "#8163ff", ink: "#071944", score: "99.18", foil: "電光藍雷射", serial: "02 / 05" },
    { id: "arcade", title: "超頻舞台", latin: "OVERDRIVE", song: "再快一拍", voice: "街機", color: "#ff821b", alt: "#ffe756", ink: "#401004", score: "100.00", foil: "日耀橙雷射", serial: "01 / 01" },
    { id: "koi", title: "櫻色安可", latin: "PINK ENCORE", song: "散場之前", voice: "緋月", color: "#ff71cf", alt: "#ff2a77", ink: "#490931", score: "99.94", foil: "桃紅偏光膜", serial: "01 / 05" }
  ] }
];
var originals = SERIES.slice();
var palettes = ["ocean", "ruby", "violet", "jade", "ruby", "midnight", "ocean", "sunset", "rose"];
var catalogue = series.flatMap((s, b) => s.cards.map((d, i) => {
  const id = "S02-00" + (1 + b * 3 + i);
  SERIES.push({ id, name: d.title, en: d.latin, look: { palette: palettes[b * 3 + i], pattern: ["pinstripe", "mosaic", "bands"][b] } });
  return { ...d, b, i, code: id };
}));
SERIES.unshift(...SERIES.splice(originals.length));
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  BACKGROUNDS,
  BADGE_DEFS,
  DETAIL_LABELS,
  EDITIONS,
  GRADES,
  LAYOUTS,
  NEW_SERIES_WEIGHT,
  PALETTES,
  PATTERNS,
  PITY_DUPLICATES,
  PRACTICE_DETAIL_LABELS,
  PRACTICE_DETAIL_SHORT,
  PRACTICE_RATE_HINTS,
  SERIES,
  VERSION,
  badgesFromPractice,
  badgesFromStats,
  chooseReward,
  collectOutcome,
  collectionState,
  detailsFromTotal,
  editionById,
  editionOdds,
  floor2,
  gradeFor,
  makeSpec,
  normaliseScore,
  normalizeSong,
  poolKey,
  randomLook,
  serialLabel,
  seriesById,
  statsFromPractice,
  totalFromDetails
});
