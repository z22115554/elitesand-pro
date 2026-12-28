'use strict';

/**
 * lrc.red 歌詞來源的連線層：只負責「怎麼有禮貌地問」與「回來的 TTML 怎麼轉成我們的格式」，
 * 挑哪一首（歌名／歌手／時長／版本比對）在 lyrics-engine.js 的 lookupLrcRed。
 *
 * 服務條款（https://lrc.red/llms.txt 與 API 說明頁）要求兩件事：
 * 1. 每個請求都帶 User-Agent，寫明程式名稱、連結與聯絡信箱——只送給 lrc.red，其他服務的 UA 不變。
 * 2. 顯示它的資料時要註明並連回 lrc.red（面板的選擇器與準備區，見 lyric-extras.js、live-prep.js）。
 * 另外它有流量限制，所以這裡：
 * - 每次查詢（一首歌）最多 3 次搜尋、2 次抓檔；記在 budget 裡，短期記憶命中的不算。
 * - 每個請求 8 秒逾時、不在迴圈裡重試。
 * - 同一台電腦對它的請求至少間隔 1 秒（匯入整份播放清單時幾首歌同時查，也不會擠在一起）；
 *   排隊要等太久就這次先不問。
 * - 回 429／5xx，或連續兩次逾時：10 分鐘內不再問它（跟 Apple Music 中繼的冷卻同一種做法）；
 *   回應帶 Retry-After 且更長時照它的。
 */

const { APP_VERSION } = require('../utils/app-version');
const { parseTTML } = require('./ttml-parser');

const LRCRED_ORIGIN = 'https://lrc.red';
const LRCRED_HOME_URL = 'https://lrc.red';
const LRCRED_SOURCE = 'lrcred';
const LRCRED_LABEL = 'lrc.red';
const LOOKUP_LIMITS = Object.freeze({ searches: 3, files: 2 });
const REQUEST_TIMEOUT_MS = 8000;
const MIN_SPACING_MS = 1000;
const MAX_QUEUE_WAIT_MS = 4000;
const COOLDOWN_MS = 10 * 60 * 1000;
const MAX_RETRY_AFTER_MS = 60 * 60 * 1000;
const TIMEOUTS_BEFORE_COOLDOWN = 2;
const MAX_TTML_CHARS = 2 * 1024 * 1024;
const ISRC_RE = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

/** 條款要求的自我介紹：程式名稱／版本、專案連結、聯絡信箱。 */
function lrcredUserAgent() {
  return `ElitesandPro/${APP_VERSION} (+https://github.com/z22115554/elitesand-pro; elitesand.pro@gmail.com)`;
}

function isValidIsrc(value) {
  return typeof value === 'string' && ISRC_RE.test(value);
}

/** 這首歌在 lrc.red 的頁面；ISRC 不合格式時退回首頁。 */
function lrcredSongUrl(isrc) {
  return isValidIsrc(isrc) ? `${LRCRED_ORIGIN}/s/${isrc}` : LRCRED_HOME_URL;
}

class LrcRedSkip extends Error {
  constructor(reason) {
    super(`lrc.red 這次先不問（${reason}）`);
    this.code = 'LRCRED_SKIP';
    this.reason = reason;
  }
}

/**
 * TTML → 我們的歌詞格式。根節點的 lrc:timing 決定層級：
 * Word → 逐字 KRC（ttml-parser 處理演唱者代號、和聲剝除、翻譯）；Line → 逐句 LRC；None → 沒有時間軸，回 null。
 */
function lrcredTtmlToLyrics(ttml, { parseKrc } = {}) {
  if (typeof ttml !== 'string' || !ttml || ttml.length > MAX_TTML_CHARS || !/<tt\b/.test(ttml)) return null;
  const declared = (ttml.match(/<tt\b[^>]*\blrc:timing="([^"]+)"/) || [])[1];
  const timing = declared ? declared.toLowerCase()
    : (/<span\b[^>]*\bbegin=/.test(ttml) ? 'word' : (/<p\b[^>]*\bbegin=/.test(ttml) ? 'line' : 'none'));
  if (timing !== 'word' && timing !== 'line') return { timing: 'none', type: null, lyrics: null };
  const prepared = ttml
    // <audio lyricOffset="0.147" role="spatial"/> 是給另一種音訊版本（空間音訊）的位移，單位是秒；
    // ttml-parser 的 lyricOffset 是毫秒整數的慣例，不剝掉的話整數秒會被當成毫秒套上去。
    .replace(/\blyricOffset="[^"]*"/g, '')
    // 行代號寫在 lrc:key；ttml-parser 用 itunes:key 對 <head> 裡的翻譯，換個名字就能沿用同一段。
    .replace(/(<p\b[^>]*?)\blrc:key=/g, '$1itunes:key=');
  const lineTimings = [];
  const krc = parseTTML(prepared, timing === 'line'
    ? (start, end) => lineTimings.push({ start, end }) : undefined);
  if (!krc) return null;
  if (timing === 'word') return { timing, type: 'krc', lyrics: krc };
  const toLines = typeof parseKrc === 'function' ? parseKrc : null;
  if (!toLines) return null;
  // 逐句：每一行只有一個「字」＝整行，轉成一般 LRC；有翻譯的接在同一個時間後面一行（parseLrc 會收成 translation）。
  const lines = toLines(krc).filter((line) => line && Number.isFinite(line.time) && String(line.text || '').trim());
  // A conversion that merged or dropped source rows cannot safely match the original end times.
  lineTimings.sort((a, b) => a.start - b.start);
  const endsMatch = lines.length === lineTimings.length
    && lines.every((line, i) => line.time === lineTimings[i].start);
  const lrc = [];
  const tick = (ms) => Math.floor(ms / 10);
  let earlierEnd = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const stamp = lrcStamp(line.time);
    lrc.push(`[${stamp}]${String(line.text).trim()}`);
    if (line.translation) lrc.push(`[${stamp}]${String(line.translation).trim()}`);
    if (!endsMatch) continue;
    const end = lineTimings[i].end;
    const previous = lines[i - 1];
    const next = lines[i + 1];
    // An empty LRC stamp closes the preceding time group. Only introduce one
    // for a single timed line whose explicit bounds do not overlap another cue.
    if (end != null && earlierEnd <= line.time
      && (!previous || tick(previous.time) < tick(line.time))
      && tick(end) > tick(line.time) && (!next || tick(end) < tick(next.time))) {
      lrc.push(`[${lrcStamp(end)}]`);
    }
    earlierEnd = Math.max(earlierEnd, end ?? 0);
  }
  return lrc.length ? { timing, type: 'lrc', lyrics: lrc.join('\n') } : null;
}

function lrcStamp(ms) {
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const cs = Math.floor((total % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * @param {object} deps
 * @param {(url: string, options: object, timeoutMs: number) => Promise<Response>} deps.fetch 會逾時的 fetch
 * @param {(key: string, fn: () => Promise<any>) => Promise<any>} [deps.memo] 短期記憶（同樣的請求兩分鐘內不重打）
 * @param {() => number} [deps.now]
 * @param {(ms: number) => Promise<void>} [deps.sleep]
 * @param {(message: string) => void} [deps.warn]
 */
function createLrcRedClient(deps) {
  const fetchImpl = deps.fetch;
  const memo = deps.memo || ((key, fn) => fn());
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const warn = deps.warn || (() => {});
  const state = { downUntil: 0, consecutiveTimeouts: 0, nextSlotAt: 0, requests: 0 };

  function coolingDown() { return now() < state.downUntil; }

  function startCooldown(ms, why) {
    state.downUntil = Math.max(state.downUntil, now() + ms);
    warn(`lrc.red ${why}，${Math.round(ms / 60000)} 分鐘內不再查詢`);
  }

  function createBudget() { return { searches: LOOKUP_LIMITS.searches, files: LOOKUP_LIMITS.files }; }

  async function request(path, kind, budget) {
    if (coolingDown()) throw new LrcRedSkip('cooldown');
    if (!budget || budget[kind] <= 0) throw new LrcRedSkip('budget');
    const at = now();
    const wait = Math.max(0, state.nextSlotAt - at);
    if (wait > MAX_QUEUE_WAIT_MS) throw new LrcRedSkip('busy');
    budget[kind] -= 1;
    state.nextSlotAt = Math.max(at, state.nextSlotAt) + MIN_SPACING_MS;
    if (wait > 0) await sleep(wait);
    if (coolingDown()) throw new LrcRedSkip('cooldown');
    const url = LRCRED_ORIGIN + path;
    state.requests += 1;
    let response;
    try {
      response = await fetchImpl(url, {
        headers: { 'User-Agent': lrcredUserAgent(), Accept: kind === 'files' ? 'application/ttml+xml, application/xml' : 'application/json' },
      }, REQUEST_TIMEOUT_MS);
    } catch (error) {
      if (/timeout/i.test(String(error && error.message))) {
        state.consecutiveTimeouts += 1;
        if (state.consecutiveTimeouts >= TIMEOUTS_BEFORE_COOLDOWN) {
          state.consecutiveTimeouts = 0;
          startCooldown(COOLDOWN_MS, '連續逾時');
        }
      }
      throw error;
    }
    state.consecutiveTimeouts = 0;
    if (response.status === 429 || response.status >= 500) {
      const retryAfter = Number(response.headers && typeof response.headers.get === 'function' ? response.headers.get('retry-after') : NaN);
      const ms = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(MAX_RETRY_AFTER_MS, Math.max(COOLDOWN_MS, retryAfter * 1000)) : COOLDOWN_MS;
      startCooldown(ms, `回 ${response.status}`);
      return null;
    }
    return response.ok ? response : null;
  }

  /** 搜尋第一頁的 hits；同一個查詢字串兩分鐘內只真的打一次。 */
  async function search(query, budget) {
    const q = String(query || '').trim().slice(0, 200);
    if (!q) return [];
    return memo(`lrcred-search:${q.toLowerCase()}`, async () => {
      const response = await request(`/search.json?q=${encodeURIComponent(q)}`, 'searches', budget);
      if (!response) return [];
      const data = await response.json();
      return Array.isArray(data && data.hits) ? data.hits.filter((hit) => hit && isValidIsrc(hit.isrc)) : [];
    });
  }

  /** 一首歌的 TTML 原文；沒有（404）或不能用回 null。 */
  async function fetchTtml(isrc, budget) {
    if (!isValidIsrc(isrc)) return null;
    return memo(`lrcred-ttml:${isrc}`, async () => {
      const response = await request(`/s/${isrc}.ttml`, 'files', budget);
      if (!response) return null;
      const text = await response.text();
      return text && text.length <= MAX_TTML_CHARS ? text : null;
    });
  }

  function reset() {
    state.downUntil = 0; state.consecutiveTimeouts = 0; state.nextSlotAt = 0; state.requests = 0;
  }

  return { createBudget, coolingDown, search, fetchTtml, reset, state };
}

module.exports = {
  createLrcRedClient,
  lrcredTtmlToLyrics,
  lrcredUserAgent,
  lrcredSongUrl,
  isValidIsrc,
  LrcRedSkip,
  LRCRED_ORIGIN,
  LRCRED_HOME_URL,
  LRCRED_SOURCE,
  LRCRED_LABEL,
  LOOKUP_LIMITS,
  REQUEST_TIMEOUT_MS,
  MIN_SPACING_MS,
  COOLDOWN_MS,
};
