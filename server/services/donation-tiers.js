'use strict';

/**
 * 斗內演出：金額換算、分級、設定清洗。
 *
 * 聲嶼只做「演出」，不碰金流：斗內從各來源（手動觸發、NekoLive……）進來後統一成一筆 DonationEvent，
 * 依「約當新台幣」落在 d1～d4 哪一級，排進 overlay-show 的同一條演出佇列（kind: donation）。
 * 畫面由 /display 的演出層負責；這裡只決定演哪一級、演多久、帶哪些文字。
 *
 * 佇列送到顯示端的 payload（顯示端只用 textContent，不吃 HTML）：
 *   tier        'd1'～'d4'：要演的畫面那一級。還沒有畫面的級數暫用最近一個有畫面的級數
 *   level       'd1'～'d4'：金額實際落在哪一級（畫面補齊後兩者相同）
 *   variant     主題編號（catalog 的 variants[].index；在主播沒取消勾選的主題裡隨機，連續兩次不重複）
 *   name        斗內者名字（匿名或沒填時是空字串，畫面自己顯示各語言的「匿名」）
 *   anonymous   true／false
 *   amount      數字（原幣別）
 *   currency    'TWD'、'USD'、'JPY'……（大寫三碼）
 *   amountText  已排好的金額字串，例如 'NT$1,000'、'US$5'、'¥500'
 *   message     留言（設定關掉「顯示留言」時是空字串）
 *   holdSec     最後一幕延長秒數（主題不支援時為 0）
 *   titleOverride 實況主替這個主題填的自訂標題（沒填就不帶這個欄位，畫面用預設標題）
 *   source      'manual'｜'nekolive'
 *   volume      0～100（沿用全畫面演出的音量）
 */

const DONATION_STEPS = Object.freeze(['d2', 'd3', 'd4']); // d1 是「達到最低金額」
const DONATION_TIERS = Object.freeze(['d1', ...DONATION_STEPS]);
const DONATION_SOURCES = Object.freeze(['manual', 'nekolive']);

// 主題：catalog.json 的 donation[].variants[].index（0 演唱會、1 夜市、2 柏青哥，之後陸續加）。
// 有哪些主題以 catalog 為準；這組只在 catalog 還沒有斗內畫面時備用。
const DONATION_THEMES = Object.freeze([0, 1, 2]);
const MAX_THEMES = 32;

// 可以自訂標題的主題：目前看得到的聖誕三主題（雪橇、聖誕樹、水晶球）。自訂標題也會用在借用這些主題的訂閱／贈訂／揪團演出。
const TITLE_THEMES = Object.freeze(['8', '9', '10']);
const TITLE_MAX_CHARS = 16;

// 演多久以 catalog.json 的畫面長度為準；這組只在整個 catalog 都還沒有斗內畫面時備用。
const TIER_DURATION_MS = Object.freeze({ d1: 6000, d2: 7000, d3: 8500, d4: 13000 });

// 約當新台幣的粗略匯率，只用來決定「演哪一級」，不是記帳。換不到的幣別當成新台幣。
const TWD_RATE = Object.freeze({
  TWD: 1, USD: 32, EUR: 35, GBP: 41, JPY: 0.21, KRW: 0.023, HKD: 4.1, CNY: 4.4,
  SGD: 24, MYR: 7.2, THB: 0.92, PHP: 0.55, IDR: 0.002, VND: 0.0013, AUD: 21, CAD: 23,
});

const CURRENCY_PREFIX = Object.freeze({
  TWD: 'NT$', USD: 'US$', HKD: 'HK$', SGD: 'S$', AUD: 'A$', CAD: 'C$',
  JPY: '¥', CNY: 'CN¥', KRW: '₩', EUR: '€', GBP: '£', THB: '฿', PHP: '₱',
});

const DEFAULT_DONATIONS = Object.freeze({
  enabled: false,
  showMessage: true,
  holdExtraSec: 0,
  minTwd: 1,
  steps: Object.freeze({ d2: 100, d3: 500, d4: 2000 }),
  // 記「取消勾選的主題」而不是「勾選的」：之後新增的主題預設就會加入隨機
  themesOff: Object.freeze([]),
  // 每個主題一個自訂標題，空字串＝用預設標題（依類型、依語言）
  themeTitles: Object.freeze(Object.fromEntries(TITLE_THEMES.map((key) => [key, '']))),
});

const LIMITS = Object.freeze({ minTwdMax: 100000, stepMax: 10000000, amountMax: 100000000, holdExtraSecMax: 20 });

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeCurrency(value) {
  const code = String(value == null ? '' : value).trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : 'TWD';
}

/** 換成約當新台幣；不認得的幣別照原數字算（多半就是新台幣）。 */
function toTwd(amount, currency) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const rate = TWD_RATE[normalizeCurrency(currency)];
  return n * (rate == null ? 1 : rate);
}

function formatAmount(amount, currency) {
  const code = normalizeCurrency(currency);
  const n = Number(amount);
  if (!Number.isFinite(n)) return '';
  const zeroDecimal = code === 'TWD' || code === 'JPY' || code === 'KRW' || code === 'IDR' || code === 'VND';
  const text = n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: zeroDecimal ? 0 : 2,
  });
  const prefix = CURRENCY_PREFIX[code];
  return prefix ? `${prefix}${text}` : `${text} ${code}`;
}

/** 門檻：後一級不能比前一級低（填反了就往上推），可以相同（同時達到用大的那一級）。 */
function normalizeSteps(input, current, floor) {
  const src = migrateDonationSteps(input);
  const cur = migrateDonationSteps(current);
  const out = {};
  let min = floor;
  for (const id of DONATION_STEPS) {
    const value = clampInt(src[id], clampInt(cur[id], DEFAULT_DONATIONS.steps[id], 1, LIMITS.stepMax), 1, LIMITS.stepMax);
    out[id] = Math.max(min, value);
    min = out[id];
  }
  return out;
}

/** 舊設定的最高級沿用原門檻，舊第四級的門檻隨演出移除。 */
function migrateDonationSteps(steps) {
  if (!steps || typeof steps !== 'object') return {};
  if (!Object.prototype.hasOwnProperty.call(steps, 'd5')) return steps;
  const { d2, d3, d5 } = steps;
  return { d2, d3, d4: d5 };
}

function normalizeDonationSettings(input, current) {
  const src = input && typeof input === 'object' ? input : {};
  const cur = current && typeof current === 'object' ? { ...DEFAULT_DONATIONS, ...current } : DEFAULT_DONATIONS;
  const minTwd = clampInt(src.minTwd, clampInt(cur.minTwd, 1, 1, LIMITS.minTwdMax), 1, LIMITS.minTwdMax);
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : !!cur.enabled,
    showMessage: typeof src.showMessage === 'boolean' ? src.showMessage : cur.showMessage !== false,
    holdExtraSec: clampInt(src.holdExtraSec ?? cur.holdExtraSec, DEFAULT_DONATIONS.holdExtraSec, 0, LIMITS.holdExtraSecMax),
    minTwd,
    steps: normalizeSteps(src.steps, cur.steps, minTwd),
    themesOff: normalizeThemesOff(src.themesOff, cur.themesOff),
    themeTitles: normalizeThemeTitles(src.themeTitles, cur.themeTitles),
  };
}

/** 自訂標題：去掉控制字元、換行與方向控制字元，頭尾去空白，最多 16 個字（照 Array.from 算，emoji 也算字）。 */
function cleanThemeTitle(value) {
  const text = String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
  return Array.from(text).slice(0, TITLE_MAX_CHARS).join('').trim();
}

/** 只收 TITLE_THEMES 的 key，其他丟掉；這次沒帶到的 key 沿用目前的值，舊設定沒有這欄就補空字串。 */
function normalizeThemeTitles(input, current) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const cur = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  return Object.fromEntries(TITLE_THEMES.map((key) => [key, cleanThemeTitle(has(src, key) ? src[key] : cur[key])]));
}

/** 「至少留一個」要看 catalog 有哪些主題，在 overlay-show 挑主題時處理（全關就演第一個）。 */
function normalizeThemesOff(input, current) {
  const list = Array.isArray(input) ? input : (Array.isArray(current) ? current : []);
  return [...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < MAX_THEMES))].sort((a, b) => a - b);
}

function tierForTwd(twd, steps) {
  let best = 'd1';
  for (const id of DONATION_STEPS) if (twd >= steps[id]) best = id;
  return best;
}

/**
 * 各來源先轉成這個樣子再交給 overlay-show.handleDonation。
 * eventId 要在同一來源內唯一（重送、輪詢重疊時去重用）。
 */
function toDonationEvent({ eventId = '', source = '', name = '', anonymous = false, amount = 0, currency = 'TWD', message = '' } = {}) {
  const src = DONATION_SOURCES.includes(source) ? source : 'manual';
  const value = Number(amount);
  return {
    eventId: eventId ? `${src}:${String(eventId).slice(0, 120)}` : '',
    source: src,
    name: anonymous ? '' : String(name == null ? '' : name),
    anonymous: !!anonymous,
    amount: Number.isFinite(value) ? Math.max(0, Math.min(LIMITS.amountMax, value)) : 0,
    currency: normalizeCurrency(currency),
    message: String(message == null ? '' : message),
  };
}

module.exports = {
  DONATION_STEPS, DONATION_TIERS, DONATION_SOURCES, DONATION_THEMES, TIER_DURATION_MS, DEFAULT_DONATIONS, LIMITS,
  TITLE_THEMES, TITLE_MAX_CHARS, cleanThemeTitle,
  TWD_RATE, normalizeCurrency, toTwd, formatAmount, normalizeDonationSettings, tierForTwd, toDonationEvent,
};
