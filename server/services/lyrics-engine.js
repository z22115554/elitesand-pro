/**
 * 智慧歌詞引擎 v2 - API 聚合瀑布式搜尋 (Phase 4)
 * 
 * Phase 4 增強：
 * - 自動羅馬化：搜尋到歌詞後，非同步產生羅馬拼音
 * - 每行/每字 phonetic 欄位供前端雙語渲染
 * - 羅馬化不阻擋播放：先回傳原文，算好後透過 Socket 即時更新
 */
const he = require('he');
const OpenCC = require('opencc-js');
const { krcDecode, krcTextToKrc } = require('./krc-decoder');
const { decryptQrc } = require('./qrc-decoder');
const { parseTTML, cleanQuery } = require('./ttml-parser');
const { parseLrc, parseTimestampToMs, msToLrcTime, autoParseLyrics } = require('./lrc-parser');
const { cleanLyrics, normalizeText, isCreditLine, NO_LYRICS_RE } = require('./lyrics-cleaner');
const { annotateSingerParts, parsePrefix: parseSingerPrefix } = require('./singer-parts');
const { fetchWithTimeout: transportFetch } = require('../utils/helpers');
const { AsyncLocalStorage } = require('async_hooks');
const providerTransport = new AsyncLocalStorage();

// 每個來源保留結構化訊號，避免內層 catch 退回 null 後誤記為「查無相符」。
// 只在整次查詢沒有歌詞時採用。多種異常共存時按固定順序取一個，不隨並行完成順序改變。
const ISSUE_PRIORITY = { no_match: 0, other: 1, source_error: 2, network: 3, timeout: 4 };
const NETWORK_CODES = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH',
  'ENETDOWN', 'EPIPE', 'UND_ERR_SOCKET',
]);
function transportIssue(error, fallback = 'source_error') {
  const code = error?.cause?.code || error?.code;
  if (['PROVIDER_TIMEOUT', 'ETIMEDOUT', 'ESOCKETTIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(code) || error?.name === 'TimeoutError') return 'timeout';
  if (NETWORK_CODES.has(code) || error?.type === 'system') return 'network';
  return fallback;
}
function rememberIssue(issue) {
  const context = providerTransport.getStore();
  if (context && ISSUE_PRIORITY[issue] > ISSUE_PRIORITY[context.issue]) context.issue = issue;
}
async function fetchWithTimeout(url, options, timeout, expectedStatus) {
  try {
    const response = await transportFetch(url, options, timeout);
    if (!response.ok && response.status !== 404 && response.status !== expectedStatus) {
      rememberIssue([408, 504].includes(response.status) ? 'timeout' : 'source_error');
    }
    return response;
  } catch (error) {
    rememberIssue(transportIssue(error, 'network'));
    throw error;
  }
}

async function readProviderBody(response, format = 'json') {
  try {
    return await response[format]();
  } catch (error) {
    rememberIssue(transportIssue(error));
    throw error;
  }
}

async function runProvider(fn) {
  const context = { issue: 'no_match' };
  return providerTransport.run(context, async () => {
    let result;
    try {
      result = await fn();
    } catch (error) {
      rememberIssue(transportIssue(error));
    }
    if (!result && context.issue !== 'no_match') {
      // 不把 URL、歌名或原始錯誤傳進遙測或來源健康快照。
      const error = new Error('歌詞來源暫時無法使用');
      error.code = context.issue === 'timeout' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_ERROR';
      error.issue = context.issue;
      throw error;
    }
    return result;
  });
}
const { romanize, addRomanization, needsRomanization } = require('./romanizer');
const { createLogger } = require('../utils/logger');
const { createJsonStore } = require('./json-store');
const { ProviderHealthRegistry } = require('./provider-health');
const { dataDir } = require('../utils/app-paths');
const usageTelemetry = require('./usage-telemetry');
const { appUserAgent } = require('../utils/app-version');
const { LRC_TIMESTAMP_SOURCE } = require('../utils/time-utils');
const { MAX_LYRICS_LENGTH } = require('../utils/track-schema');
const log = createLogger('Lyrics');
const APP_USER_AGENT = appUserAgent('lyrics');
const simplifiedToTraditional = OpenCC.Converter({ from: 'cn', to: 'tw' });

// 查詢候選（「原文＋英文」並列的歌名／歌手拆開再查、日文歌名不簡轉繁）與歌名／歌手比對都在這個模組。
const { lyricQueryVariants, lyricTitleVariants, titleMatches, artistMatches, compareKey } = require('./lyric-query-variants');
const { createLrcRedClient, lrcredTtmlToLyrics, lrcredSongUrl, LRCRED_LABEL } = require('./lrcred-client');
// lrc.red 搜尋對繁體中文常常查不到、簡體查得到：查詢字串多一組簡體寫法（日文假名的不轉）。
const traditionalToSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' });

// ─── 時長驗證閾值（±5 秒）───
const DURATION_TOLERANCE = 5;
const LRCRED_LINE_AGREEMENT_MS = 500;
// 自動抓取與候選列表共用的來源順位。網易保留為最後備援，不搶使用者指定的五個來源。
// lrcred（lrc.red）排最後：自動抓取時只在前面的來源都沒有逐字歌詞時才問它（見 _searchUncached），
// 已經拿得到逐字歌詞的歌結果完全不變；逐字版可升級逐句／純文字；已確認時長的逐句版不被對時不符的結果蓋過。
const LYRICS_SOURCE_PRIORITY = Object.freeze([
  'betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'lrclib', 'netease', 'lrcred',
]);
// 「同一首的別的版本」：scoreMatch 用來扣分，lrc.red 直接剔除（它的搜尋第一筆常是現場版、混音或別人唱的）。
const VERSION_WORD_RE = /\blive\b|\bremix\b|\bdj\b|dj版|現場|现场|伴奏|純音樂|纯音乐|instrumental|片段|鈴聲|铃声|加速版|降調|降调|0\.8x|1\.2x/i;
const COVER_WORD_RE = /\bcovers?\b|翻唱/;
// 伴唱／消音版（resolveAppleMusicMetadata 已經拿這組字當「不是原曲」的標記）
const KARAOKE_WORD_RE = /karaoke|off\s*vocal|backing\s*track|消音|導唱|导唱/i;
// lrc.red 的錄音比這首長太多＝別的版本（延長版、現場）；短一些可以（MV 常有前奏或片尾）。
const LRCRED_MAX_LONGER_SEC = 8;
const LRCRED_MIN_SHORTER_ALLOWANCE_SEC = 45;
// 一次 lrc.red 查詢最多 3 次搜尋＋2 次抓檔、每個請求間隔 1 秒，給它比其他來源長一點的上限。
const LRCRED_STEP_TIMEOUT_MS = 12000;
const QQ_PREFETCH_DELAY_MS = 300;
// 選擇器候選與「還在問哪些來源」顯示的來源名稱
const PICKER_SOURCE_LABELS = Object.freeze({
  betterlyrics: 'BetterLyrics',
  paxsenix: 'Apple Music',
  lrclib: 'LRCLIB',
  netease: '網易雲音樂',
  kugou: '酷狗音樂',
  qqmusic: 'QQ音樂',
  lrcred: LRCRED_LABEL,
});
// v6：v5 版把詞間空白黏在「下一個詞開頭」，跟 lyric-motion-kernel.js 的既有慣例（空白黏
// 前一詞尾）方向相反，導致 v5 動畫模板的 buildSemanticGroups 把整句英文詞誤併成一個
// displayWord（逐字動畫完全失效、整句一起彈出）。改黏前一詞尾後升版強制重新查詢。
// v7：新增合唱聲部（酷狗/網易雲 男：女：文字前綴、Apple TTML ttm:agent）解析，
// parsedLyrics 每行可帶 singer / singerLabel。舊快取沒有這些欄位，升版強制重查。
// v8：QQ／網易雲改抓逐字、多了 AMLL，雙語 LRC 的譯文改收進 translation 欄位（不再是獨立一行），升版強制重查。
// v9（2026-11-13 稽核）：快取裡的 parsedLyrics 帶著羅馬化結果；繁體破音字拼音、日文二人／一人、
// 中文歌夾日文整首被當日文拼、n' 撥音都修了，「男：」獨占行與增強 LRC 的整理規則也變了，升版強制重查。
// v10（同一輪稽核後段）：酷狗 KRC／網易雲 YRC／TTML 的翻譯、增強 LRC 逐字、LRC 空行結束時間、
// 對白不當聲部、各來源的候選比對規則都改了；v9 之後才查過的歌快取裡還是舊結果，再升一次。
// v11（2026-12-05，回報 #33）：酷狗 KRC 夾在詞中間的獨立空白不再丟掉。快取裡存的是解析好的 parsedLyrics，
// 但只有「原文含獨立空白格」的 KRC 會變；其他 v10 快取原樣沿用，不讓全部的歌重查一次。
const LYRICS_CACHE_VERSION = 'v11-krc-spaces';
const PREVIOUS_LYRICS_CACHE_VERSION = 'v10-translations';
// `…<490,0>` 之後緊接一格只有空白的 `" <490,0>"`：文字在前、時間在後的內部 KRC 格式
const KRC_TIMED_SPACE_RE = /\d+>(?:[^\S\r\n]|&(?:#\d+|#x[\da-f]+|nbsp);)+<\d+,\d+>/i;

function restoreCachedLyricsEntries(document) {
  if (document.cacheVersion === LYRICS_CACHE_VERSION) return document.entries;
  if (document.cacheVersion !== PREVIOUS_LYRICS_CACHE_VERSION || !Array.isArray(document.entries)) return [];
  const prefix = PREVIOUS_LYRICS_CACHE_VERSION + ':';
  return document.entries.flatMap((pair) => {
    if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !pair[0].startsWith(prefix)) return [];
    const [key, value] = pair;
    const result = value && value.result;
    if (result && result.type === 'krc' && typeof result.lyrics === 'string' && KRC_TIMED_SPACE_RE.test(result.lyrics)) return [];
    return [[LYRICS_CACHE_VERSION + ':' + key.slice(prefix.length), value]];
  });
}

// ─── 歌詞快取（記憶體 + 磁碟持久化）───
const path = require('path');

const lyricsCache = new Map();
const pendingSearches = new Map();
const readingViews = new WeakMap();
let cacheGeneration = 0;
const _config = require('../utils/load-config');
const CACHE_TTL = (_config.cacheDays || 7) * 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = _config.maxCacheEntries || 500; // 防止快取檔無限膨脹
const CACHE_FILE = path.join(dataDir, 'lyrics-cache.json');

const lyricsCacheDiskStore = createJsonStore({
  file: CACHE_FILE,
  label: '歌詞快取',
  defaultValue: () => [],
  migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, cacheVersion: LYRICS_CACHE_VERSION, entries: legacy })]]),
  serialize: (entries) => ({ cacheVersion: LYRICS_CACHE_VERSION, entries }),
  deserialize: restoreCachedLyricsEntries,
  validate: (document) => typeof document.cacheVersion === 'string' && Array.isArray(document.entries),
  logger: log,
});

let _cacheSaveTimer = null;
const providerHealth = new ProviderHealthRegistry();

function cacheEntryIsFresh(value, now = Date.now()) {
  if (!value || !value.timestamp) return false;
  const ttl = value.negative ? NEGATIVE_CACHE_TTL : CACHE_TTL;
  return now - value.timestamp < ttl;
}

/**
 * 啟動時從磁碟載入歌詞快取
 * 任何錯誤（檔案不存在、JSON 損毀）都靜默忽略，絕不影響啟動
 */
function loadCacheFromDisk() {
  try {
    const entries = lyricsCacheDiskStore.load();
    const now = Date.now();
    let loaded = 0;
    for (const [key, value] of entries) {
      if (cacheEntryIsFresh(value, now)) {
        lyricsCache.set(key, value);
        loaded++;
      }
    }
    log.info(`歌詞快取已載入: ${loaded} 筆 (${CACHE_FILE})`);
  } catch (err) {
    log.warn(`歌詞快取載入失敗（將重新建立）: ${err.message}`);
  }
}

/**
 * 延遲寫入磁碟（5 秒 debounce，避免頻繁 I/O）
 * 羅馬化是非同步完成並就地修改快取物件，延遲寫入也能順帶存到拼音結果
 */
function scheduleCacheSave() {
  if (_cacheSaveTimer) clearTimeout(_cacheSaveTimer);
  _cacheSaveTimer = setTimeout(saveCacheToDisk, 5000);
}

function saveCacheToDisk() {
  _cacheSaveTimer = null;
  try {
    // 超量時依時間淘汰最舊的項目
    let entries = [...lyricsCache.entries()];
    if (entries.length > MAX_CACHE_ENTRIES) {
      entries.sort((a, b) => b[1].timestamp - a[1].timestamp);
      entries = entries.slice(0, MAX_CACHE_ENTRIES);
      lyricsCache.clear();
      for (const [k, v] of entries) lyricsCache.set(k, v);
    }

    lyricsCacheDiskStore.save(entries);
  } catch (err) {
    log.warn(`歌詞快取寫入失敗: ${err.message}`);
  }
}

// 程式結束前盡量把快取落地
require('../utils/exit-hooks').onExit(() => {
  if (_cacheSaveTimer) {
    clearTimeout(_cacheSaveTimer);
    try { saveCacheToDisk(); } catch (e) { /* 靜默 */ }
  }
});

loadCacheFromDisk();

/**
 * 快取的結果有沒有把 lrc.red 考慮進去。逐字結果跟 lrc.red 無關（有逐字就不會問它）；
 * 逐句、純文字、找不到的結果如果是 lrc.red 加進來之前（或它暫停時）存的，重新查一次。
 * lrc.red 正在暫停時照用快取，不為了它把其他來源再問一輪。
 */
function cacheEntryCoversLrcRed(value) {
  if (!value || value.lrcred === true) return true;
  if (value.result && value.result.type === 'krc') return true;
  return lrcredClient.coolingDown();
}

// ─── 製作資訊行過濾 ───
// 許多來源在歌詞開頭/結尾塞「作詞：xxx / 作曲：xxx / Producer: xxx」等非歌詞行，
// 這些不該當成歌詞顯示。只在首尾各 8 行內、且符合製作資訊關鍵字時移除，避免誤砍正文。
// 判定走關鍵字表＋人稱守衛（lyrics-cleaner.js 的 CREDIT_KEYWORDS_RE），不是「有冒號就砍」
// 的泛用正則——後者會把「今天的天氣：真好」這種正文一起吃掉。
// 清洗已集中到 lyrics-cleaner.cleanLyrics（製作資訊 + 純音樂提示 + 重複行 + 空白正規化）。
function stripCreditLines(lines, opts) {
  return cleanLyrics(lines, opts);
}

/**
 * 毫秒轉 mm:ss.xx 標籤（歌詞選擇器預覽用）
 */
function msToLabel(ms) {
  if (typeof ms !== 'number' || ms < 0) return '00:00.00';
  const totalSec = ms / 1000;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

// ─── Apple Music 歌詞中繼 ───
// paxsenix 是第三方中繼，2026-11-10 起連續回 503「同時處理 500 個請求」，每次還要卡 2～35 秒。
// 回 5xx 後 10 分鐘內直接跳過它，改問 LyricsPlus（同樣是 Apple Music 的逐字歌詞，回應裡 source=qApple）。
// LyricsPlus 鏡像清單與端點格式對齊 metrolist（GPL-3.0）的 LyricsPlusProvider，只沿用 API 互通性事實，不抄程式碼。
const PAXSENIX_COOLDOWN_MS = 10 * 60 * 1000;
let paxsenixDownUntil = 0;
const LYRICS_PLUS_SERVERS = Object.freeze([
  'https://lyricsplus.binimum.org',
  'https://lyricsplus.prjktla.my.id',
]);
let lyricsPlusLastWorking = null;
// 網易雲搜尋結果與逐字查詢結果的短期記憶（存 Promise，同時發生的相同請求也只打一次）。
// 自動抓取時網易雲那一格先問逐字、最後再問逐句，兩次相隔不到一分鐘；兩分鐘足夠涵蓋一次搜尋。
const BRIEF_MEMO_TTL_MS = 2 * 60 * 1000;
const BRIEF_MEMO_MAX = 300;
const briefMemo = new Map();
async function rememberBriefly(key, fn) {
  const now = Date.now();
  let entry = briefMemo.get(key);
  if (!entry || now - entry.at >= BRIEF_MEMO_TTL_MS) {
    // 共用 Promise 的每位等待者都要看得到錯誤；異常的空回覆不能進下一輪快取。
    const context = { issue: 'no_match' };
    const promise = providerTransport.run(context, () => Promise.resolve().then(fn));
    entry = { at: now, promise, context };
    briefMemo.set(key, entry);
    while (briefMemo.size > BRIEF_MEMO_MAX) briefMemo.delete(briefMemo.keys().next().value);
  }
  let completed = false;
  try {
    const value = await entry.promise;
    completed = true;
    return value;
  } finally {
    rememberIssue(entry.context.issue);
    if ((!completed || entry.context.issue !== 'no_match') && briefMemo.get(key) === entry) briefMemo.delete(key);
  }
}
// 換歌詞選擇器：同一組搜尋字兩分鐘內再問一次（例如面板重新整理後再開），直接一次交出上次的候選。
// 只記全部來源都正常回答（命中或沒有）的那次；有來源逾時或出錯就不記，下次照常重問。
const pickerMemo = new Map();
const PICKER_MEMO_MAX = 50;
const lrcredClient = createLrcRedClient({
  fetch: (...args) => fetchWithTimeout(...args),
  memo: rememberBriefly,
  warn: (message) => log.warn(message),
});
const AMLL_TTML_BASE = 'https://raw.githubusercontent.com/Steve-xmh/amll-ttml-db/main';
const AMLL_TTML_MAX_CHARS = 2 * 1024 * 1024;

/**
 * 把一行逐字資料（時間都是整首歌的絕對毫秒）組成我們的 KRC 行：[mm:ss.xx]<行長>字<相對起點,長度>…
 * 字裡的 < [ ] 是 KRC 的語法字元，換成全形避免把後面的解析弄壞。
 */
// 舊版存檔把 TTML 聲部代號外面的 \x01 洗掉了，只剩「a好啊」「both有空」。只有整首看起來就是
// 這種格式時才剝：至少兩種代號、九成以上的逐字行都以代號開頭（實測 75 首都是 100%，
// 其餘歌曲連 50% 都沒有）。代號後面緊接小寫英文字母的不算（dance、about、better）。
const BARE_SINGER_CODE_RE = /^(both|[a-d])(?=[^a-z])/;
function hasBareSingerCodes(lines) {
  let total = 0;
  const codes = [];
  for (const line of lines) {
    const m = line.match(/^\[[^\]]+\]<\d+>(.*)$/);
    if (!m) continue;
    total++;
    if (m[1].startsWith('\x01')) return false;
    const code = m[1].match(BARE_SINGER_CODE_RE);
    if (code) codes.push(code[1]);
  }
  return total > 0 && codes.length >= total * 0.9 && new Set(codes).size >= 2;
}

function buildKrcLine(lineStart, lineDuration, words) {
  if (!Number.isFinite(lineStart) || lineStart < 0) return null;
  const clean = (words || [])
    .map((w) => ({
      text: String(w.text || '').replace(/</g, '＜').replace(/\[/g, '［').replace(/\]/g, '］'),
      start: Math.max(0, Math.round(w.start - lineStart)),
      duration: Math.max(0, Math.round(w.duration) || 0),
    }))
    .filter((w) => w.text && Number.isFinite(w.start));
  if (!clean.some((w) => w.text.trim())) return null;
  const last = clean[clean.length - 1];
  const duration = Math.max(Math.round(lineDuration) || 0, last.start + last.duration);
  if (duration <= 0) return null;
  return `[${msToLrcTime(lineStart)}]<${duration}>` + clean.map((w) => `${w.text}<${w.start},${w.duration}>`).join('');
}

// ─── Apple Music Token 快取 ───
let appleMusicToken = null;
let appleMusicTokenExpiry = 0;
let appleMusicTokenRefresh = null;

// ─── Socket.io 實例（供羅馬化完成後推播用）───
let _io = null;

/**
 * 設定 Socket.io 實例（由 server/index.js 呼叫）
 */
function setIo(io) {
  _io = io;
}

class LyricsEngine {
  /**
   * 主搜尋入口 - 瀑布式搜尋
   * @param {string} artist
   * @param {string} title
   * @param {number} duration
   * @param {boolean} autoRomanize - 是否自動產生羅馬拼音（預設 true）
   * @returns {Promise<Object|null>} { lyrics, type, source, romanizedLyrics? }
   */
  static async search(artist, title, duration = 0, autoRomanize = true) {
    // 驗證 artist 和 title 為字串
    if (typeof artist !== 'string') {
      log.warn(`search 收到非字串的 artist: ${typeof artist}`);
      artist = String(artist || '');
    }
    if (typeof title !== 'string') {
      log.warn(`search 收到非字串的 title: ${typeof title}`);
      title = String(title || '');
    }

    const query = artist ? artist + ' - ' + title : title;
    // 來源比對只由查詢本身決定；要不要在回傳後補讀音，不能再發一輪來源請求。
    // 分開編碼歌手、歌名與時長，避免寫法相同的「歌手 - 歌名」拿到另一筆歌詞。
    const cacheKey = LYRICS_CACHE_VERSION + ':' + JSON.stringify([artist, title, String(duration)]);
    const generation = cacheGeneration;
    const reusable = (entry) => cacheEntryIsFresh(entry) && cacheEntryCoversLrcRed(entry);
    let entry = lyricsCache.get(cacheKey);
    if (!reusable(entry) && !artist.includes(' - ') && !title.includes(' - ')) {
      // 舊鍵只沿用原本模式；顯示用的「歌手 - 歌名」不能證明不同模式當初查的是同一組欄位。
      const legacyKey = LYRICS_CACHE_VERSION + ':' + query + ':' + duration + ':' + autoRomanize;
      const legacy = lyricsCache.get(legacyKey);
      if (reusable(legacy)) {
        log.info('✓ 使用快取: "' + query + '"');
        return legacy.result;
      }
    }
    if (reusable(entry)) {
      log.info('✓ 使用快取: "' + query + '"');
    } else {
      let pending = pendingSearches.get(cacheKey);
      if (!pending) {
        pending = this._searchUncached(artist, title, duration, query, cacheKey, generation).catch((error) => {
          // 合併中的查詢只結算一次，既有呼叫端仍能處理非預期的解析例外。
          usageTelemetry.recordOutcome('lyrics', false, 'other');
          throw error;
        }).finally(() => {
          if (pendingSearches.get(cacheKey) === pending) pendingSearches.delete(cacheKey);
        });
        pendingSearches.set(cacheKey, pending);
      }
      entry = await pending;
    }
    return autoRomanize ? this._withReadings(entry, query) : entry.result;
  }

  static _parseSearchResult(result) {
    // 純文字也要能顯示，不能一律當成 LRC 解析。
    const parsedLyrics = this.parseByType(result.lyrics, result.type);
    const parsedResult = { ...result, parsedLyrics };
    if (parsedLyrics._lrcOffset !== undefined) {
      parsedResult.lrcOffset = parsedLyrics._lrcOffset;
      delete parsedLyrics._lrcOffset;
    }
    return parsedResult;
  }

  static _withReadings(entry, query) {
    if (!entry.result) return null;
    if (readingViews.has(entry)) return readingViews.get(entry);

    const result = entry.result;
    const cachedReadings = entry.romanized;
    if (!cachedReadings && !needsRomanization(result.parsedLyrics)) {
      readingViews.set(entry, result);
      return result;
    }
    const lines = cachedReadings || result.parsedLyrics.map((line) => ({
      ...line,
      ...(line.words ? { words: line.words.map((word) => ({ ...word })) } : {}),
    }));
    const view = { ...result, parsedLyrics: lines };
    readingViews.set(entry, view);
    if (!cachedReadings) {
      entry.romanized = lines;
      this._asyncRomanize(lines, result.type, query);
    }
    return view;
  }

  static async _searchUncached(artist, title, duration, query, cacheKey, generation) {
    const searchStart = Date.now();
    log.info(`開始搜尋: "${query}" (時長: ${duration}s)`);

    // 使用者指定品質優先：BetterLyrics → Apple Music → 酷狗 → QQ → （網易雲／AMLL 逐字）→ LRCLIB；網易逐句最後備援。
    const queryVariants = lyricQueryVariants(artist, title);
    const sourceFns = {
      betterlyrics: (variant) => this.searchBetterLyrics(variant.artist, variant.title, duration),
      paxsenix: (variant) => this.searchPaxsenix(variant.artist, variant.title, duration),
      kugou: (variant) => this.searchKugou(variant.artist, variant.title, duration),
      qqmusic: (variant) => this.searchQQMusic(variant.artist, variant.title, duration),
      lrclib: (variant) => this.searchLrclib(variant.artist, variant.title, duration),
      netease: (variant) => this.searchNetease(variant.artist, variant.title, duration),
    };
    // lrc.red 不在下面的逐輪瀑布裡：整次搜尋只問一次（所有查詢組合一起、共用一份請求額度），
    // 而且只在瀑布沒拿到逐字歌詞時才問（見迴圈後面）。
    const lrcredStep = {
      name: 'lrcred', timeoutMs: LRCRED_STEP_TIMEOUT_MS,
      skip: () => lrcredClient.coolingDown(),
      fn: () => this.lookupLrcRed(queryVariants, duration),
    };
    // 逐句的 LRCLIB 之前，先問一次網易雲這一格的逐字版（YRC／AMLL）：前面的逐字來源都沒中時，
    // 還有機會拿到逐字，而不是直接落到逐句。網易雲的逐句版不受影響，仍排在最後。
    const sources = queryVariants.flatMap((variant) => LYRICS_SOURCE_PRIORITY.filter((name) => name !== 'lrcred').flatMap((name) => {
      const step = { name, variant, fn: () => sourceFns[name](variant) };
      if (name !== 'lrclib') return [step];
      return [
        { name: 'netease', variant, fn: () => this.searchNetease(variant.artist, variant.title, duration, { wordOnly: true }) },
        step,
      ];
    }));

    let failure = 'no_match';
    const noteIssue = (issue) => {
      if (ISSUE_PRIORITY[issue] > ISSUE_PRIORITY[failure]) failure = issue;
    };
    const noteOutcome = (outcome) => {
      if (outcome.status === 'timeout') noteIssue('timeout');
      else if (outcome.status === 'skipped') noteIssue('source_error');
      else if (outcome.status === 'failure') noteIssue(outcome.error?.issue || 'source_error');
    };
    // 每個來源在這次搜尋內只記一次最終結果，不逐個 title variant 重複記——
    // 同一來源可能因為多個 title variant 被試好幾次，command 命中率若逐次記錄
    // 會被灌水。'skipped'（circuit breaker 冷卻中）不算真的試過，不記。
    // Map 的 last-write-wins 在這裡剛好正確：一旦某來源命中，迴圈立刻 return，
    // 不會再有更晚的嘗試把它覆寫掉。
    const sourceVerdicts = new Map();
    // 只有純文字（沒有時間軸）的結果先記著、繼續往下問：LRCLIB 只有 plainLyrics 時，排在後面的
    // 網易雲逐句版常常有時間軸。全部問完都沒有才用這份純文字。
    let plainFallback = null;
    // 瀑布拿到的是逐句歌詞時先記著（原本會直接用它、不再往下問），問過 lrc.red 有沒有逐字版再決定。
    let heldLineResult = null;
    // 這次搜尋的結果有沒有把 lrc.red 考慮進去（它暫停中、逾時就沒有）：沒有的逐句／找不到結果不長期快取。
    let lrcredSettled = false;
    const finish = (result) => {
      const entry = { result: this._parseSearchResult(result), timestamp: Date.now(), ...(lrcredSettled ? { lrcred: true } : {}) };
      if (generation === cacheGeneration) {
        lyricsCache.set(cacheKey, entry);
        scheduleCacheSave();
      }
      for (const [name, hit] of sourceVerdicts) usageTelemetry.recordLyricSource(name, hit, true);
      usageTelemetry.recordOutcome('lyrics', true);
      return entry;
    };
    let activeSources = 0;
    const runSource = (source) => (source.skip && source.skip()
      ? Promise.resolve({ status: 'skipped', result: null, durationMs: 0 })
      : providerHealth.execute(source.name, async () => {
        activeSources++;
        try {
          return await runProvider(source.fn);
        } finally {
          activeSources--;
        }
      }, source.timeoutMs ? { timeoutMs: source.timeoutMs } : undefined)).catch((error) => ({ status: 'failure', error, durationMs: 0 }));
    // BetterLyrics 只回它已快取的歌，其他一律要 API key（官方已停發），實測華語／日文歌幾乎全是
    // 「沒有」，每次白等約 0.8 秒。所以問它的同時先把下一格 Apple Music 也問下去：順位不變
    // （BetterLyrics 有結果照樣先用），只是不再排隊等它回「沒有」。
    const prefetched = new Map();
    for (let index = 0; index < sources.length; index++) {
      const source = sources[index];
      const next = sources[index + 1];
      log.info(`嘗試來源: ${source.name}`);
      const current = prefetched.get(index) || runSource(source);
      let prefetchTimer;
      if (next?.variant === source.variant) {
        if (source.name === 'betterlyrics' && next.name === 'paxsenix') {
          prefetched.set(index + 1, runSource(next));
        } else if (source.name === 'kugou' && next.name === 'qqmusic') {
          // 只在酷狗太慢時先問同一組查詢的 QQ，仍由瀑布順位決定採用哪份。
          prefetchTimer = setTimeout(() => {
            // 來源逾時只會結束等待，實際請求可能還沒回來，這時不再多開一路。
            if (activeSources < 2) prefetched.set(index + 1, runSource(next));
          }, QQ_PREFETCH_DELAY_MS);
        }
      }
      const outcome = await current;
      clearTimeout(prefetchTimer);
      noteOutcome(outcome);
      if (outcome.status !== 'skipped') sourceVerdicts.set(source.name, outcome.status === 'success');
      try {
        const result = outcome.result;
        const sourceDuration = outcome.durationMs;
        if (outcome.status === 'success' && result && result.lyrics) {
          if (this.isNoLyricsPlaceholder(result.lyrics, result.type)) {
            // 網易雲等來源對純音樂會回一句「此歌曲为没有填词的纯音乐，请您欣赏」當歌詞；
            // 解析時會被洗掉、OBS 不顯示，但存下來面板就以為這首有歌詞。當成沒找到，繼續問下一個來源。
            log.info(`來源 ${source.name} 只回了「純音樂／無歌詞」佔位文字，當成沒找到`);
            sourceVerdicts.set(source.name, false);
            continue;
          }
          const totalDuration = Date.now() - searchStart;
          log.info(`✓ 找到歌詞 (來源: ${source.name}, 類型: ${result.type})`);
          log.perf(`lyrics-${source.name}`, sourceDuration, { query });
          log.perf('lyrics-total', totalDuration, { query, source: source.name });
          if (result.type === 'txt') {
            if (!plainFallback) plainFallback = result;
            log.info(`來源 ${source.name} 只有純文字歌詞，先記著、繼續找有時間軸的`);
            continue;
          }
          if (result.type !== 'krc') {
            heldLineResult = result;
            break;
          }
          return finish(result);
        } else if (outcome.status === 'miss') {
          log.info(`來源 ${source.name} 未找到結果 (${sourceDuration}ms)`);
        } else if (outcome.status === 'skipped') {
          log.warn(`來源 ${source.name} 暫停中，略過本次搜尋`);
        } else {
          log.warn(`來源 ${source.name} 失敗 (${sourceDuration}ms): ${outcome.error?.message || outcome.status}`);
        }
      } catch (err) {
        sourceVerdicts.set(source.name, false);
        noteIssue('other');
        log.warn(`處理來源 ${source.name} 結果失敗: ${err.message}`);
      }
    }

    // 前面都沒有逐字歌詞：問 lrc.red。它有逐字版就用它；只有逐句時，前面已經有逐句的照舊用前面的。
    const lrcredOutcome = await runSource(lrcredStep);
    noteOutcome(lrcredOutcome);
    if (lrcredOutcome.status !== 'skipped') sourceVerdicts.set('lrcred', lrcredOutcome.status === 'success');
    lrcredSettled = lrcredOutcome.status === 'success' || lrcredOutcome.status === 'miss';
    let lrcredResult = lrcredOutcome.status === 'success' ? lrcredOutcome.result : null;
    if (lrcredResult && this.isNoLyricsPlaceholder(lrcredResult.lyrics, lrcredResult.type)) {
      sourceVerdicts.set('lrcred', false);
      lrcredResult = null;
    }
    if (lrcredResult && lrcredResult.type === 'krc') {
      // MV 片尾較長不等於剪輯不同；但逐字精度本身也不是錄音版本相同的證據。
      if (heldLineResult?.durationVerified === true && lrcredResult.durationVerified === false
          && this.shouldKeepVerifiedLineTiming(heldLineResult, lrcredResult)) {
        return finish(heldLineResult);
      }
      log.info(`✓ 找到歌詞 (來源: lrcred, 類型: krc)${heldLineResult ? `，取代 ${heldLineResult.source || '前面來源'} 的逐句版` : ''}`);
      log.perf('lyrics-lrcred', lrcredOutcome.durationMs, { query });
      return finish(lrcredResult);
    }
    if (heldLineResult) return finish(heldLineResult);
    if (lrcredResult) return finish(lrcredResult);
    if (plainFallback) return finish(plainFallback);

    const totalDuration = Date.now() - searchStart;
    log.info(`✗ 所有來源均未找到歌詞 (${totalDuration}ms)`);
    log.perf('lyrics-total', totalDuration, { query, result: 'not_found' });
    if (generation === cacheGeneration && failure === 'no_match' && sourceVerdicts.size > 0) {
      lyricsCache.set(cacheKey, { result: null, timestamp: Date.now(), negative: true, lrcred: true });
      scheduleCacheSave();
    }
    for (const [name, hit] of sourceVerdicts) usageTelemetry.recordLyricSource(name, hit, true);
    // 全部來源都是 'skipped'（例如剛好都在 circuit breaker 冷卻中）時，
    // sourceVerdicts 會是空的、什麼來源計數都不記——但這次搜尋本身確實嘗試過、
    // 也確實沒拿到結果，family 層的 attempt/fail 一定要記，否則這輪失敗完全
    // 不會反映在任何統計裡。
    usageTelemetry.recordOutcome('lyrics', false, failure);
    return { result: null };
  }

  static shouldKeepVerifiedLineTiming(lineResult, wordResult) {
    const lineParsed = this.parseByType(lineResult.lyrics, lineResult.type);
    const text = (line) => (line.text || '').trim().replace(/\s+/g, ' ');
    const lineLyrics = lineParsed.filter(line => text(line) && Number.isFinite(line.time));
    if (lineLyrics.length < 3) return false;
    const wordParsed = this.parseKrc(wordResult.lyrics);
    const wordLyrics = wordParsed.filter(line => text(line) && Number.isFinite(line.time));
    const lineOffset = lineParsed._lrcOffset ?? lineResult.lrcOffset ?? 0;
    const wordOffset = wordParsed._lrcOffset ?? wordResult.lrcOffset ?? 0;
    // 整份文字及句首均吻合才放行；只吻合前幾句可能是另一個剪輯。
    return wordLyrics.length !== lineLyrics.length || lineLyrics.some((line, i) =>
      text(line) !== text(wordLyrics[i])
      || Math.abs((line.time - lineOffset) - (wordLyrics[i].time - wordOffset)) > LRCRED_LINE_AGREEMENT_MS);
  }

  /**
   * 歌詞選擇器專用：並行查詢所有來源，回傳每個來源的候選結果（不只第一個命中）
   * 給使用者手動挑選用。每筆含：來源名稱、類型（逐句 lrc / 逐字 krc）、
   * 時長、前 3 句預覽（含時間軸）、完整歌詞。
   *
   * 給 options.onUpdate 時改成「邊查邊交」：每個來源一回來就呼叫一次 onUpdate，
   * 不等其他來源（只有手動開「換歌詞」的選擇器會這樣用）。全部回來後回傳的陣列
   * 跟不給 onUpdate 時完全一樣（同樣去重、同樣排序）。
   *
   * @param {string} artist
   * @param {string} title
   * @param {number} duration - 音檔時長（秒），用於標記時長吻合度
   * @param {{ onUpdate?: Function, signal?: AbortSignal }} [options]
   * @returns {Promise<Array>} 候選歌詞陣列，依時長吻合度與類型排序
   */
  static async searchAllSources(artist, title, duration = 0, options = {}) {
    if (typeof artist !== 'string') artist = String(artist || '');
    if (typeof title !== 'string') title = String(title || '');
    if (options && typeof options.onUpdate === 'function') return this._searchAllSourcesProgressive(artist, title, duration, options);

    const sources = this._pickerSources(artist, title, duration);

    // 並行查詢所有來源（互不阻擋，全部跑完才回傳）
    const settled = await Promise.all(
      sources.map(async (source) => ({
        name: source.name,
        queryTitle: source.queryTitle,
        outcome: await providerHealth.execute(source.name, source.fn, source.timeoutMs ? { timeoutMs: source.timeoutMs } : undefined),
      }))
    );

    const candidates = this._collectPickerCandidates(settled, duration);
    log.info(`歌詞選擇器：找到 ${candidates.length} 個候選（${artist} - ${title}）`);
    return candidates;
  }

  /** 選擇器要問的每一格（來源 × 查詢組合；lrc.red 全部組合只問一次）。順序就是自動抓取的順位。 */
  static _pickerSources(artist, title, duration) {
    // 仍並行查詢全部來源，但顯示順序與自動抓取順位一致。
    const queryVariants = lyricQueryVariants(artist, title);
    const sourceFns = {
      betterlyrics: (variant) => this.searchBetterLyrics(variant.artist, variant.title, duration),
      paxsenix: (variant) => this.searchPaxsenix(variant.artist, variant.title, duration),
      kugou: (variant) => this.searchKugou(variant.artist, variant.title, duration),
      qqmusic: (variant) => this.searchQQMusic(variant.artist, variant.title, duration),
      lrclib: (variant) => this.searchLrclib(variant.artist, variant.title, duration),
      netease: (variant) => this.searchNetease(variant.artist, variant.title, duration),
    };
    const sources = queryVariants.flatMap((variant) => LYRICS_SOURCE_PRIORITY.filter((name) => name !== 'lrcred').map((name) => ({
      name,
      queryTitle: variant.title,
      fn: () => sourceFns[name](variant),
    })));
    // lrc.red 只出一個候選：所有查詢組合在同一次查詢裡依序試（共用請求額度），不跟著每個組合各問一次。
    if (!lrcredClient.coolingDown()) {
      sources.push({ name: 'lrcred', queryTitle: title, timeoutMs: LRCRED_STEP_TIMEOUT_MS, fn: () => this.lookupLrcRed(queryVariants, duration) });
    }
    return sources;
  }

  /** 一個來源的查詢結果 → 選擇器候選（沒有可用歌詞就回 null）。 */
  static _pickerCandidate(name, queryTitle, outcome, duration, id) {
    if (outcome.status !== 'success' || !outcome.result || !outcome.result.lyrics) return null;
    const result = outcome.result;

    try {
      const parsed = result.type === 'krc' ? this.parseKrc(result.lyrics) : this.parseLrc(result.lyrics);
      const lines = Array.isArray(parsed) ? parsed : [];
      if (lines.length === 0) return null;

      // 前 3 句預覽（含時間軸，毫秒轉 mm:ss.xx）
      const preview = lines.slice(0, 3).map(l => ({
        time: l.time,
        timeLabel: msToLabel(l.time),
        text: l.text || '',
      }));

      // 時長吻合度：用「最後一句歌詞的時間」對比音檔長度。
      // 注意：末句時間天生會比歌曲短（前奏/間奏/尾奏），不能用 ±5s 硬比，
      // 否則幾乎永遠判定不吻合。改為「末句不超過歌曲長度太多，且落在結尾 45s 內」。
      const lyricDuration = lines.length > 0 ? Math.round(lines[lines.length - 1].time / 1000) : 0;
      const durationDiff = duration > 0 && lyricDuration > 0 ? Math.abs(duration - lyricDuration) : null;
      const durationMatch = duration > 0 && lyricDuration > 0
        && lyricDuration <= duration + 8
        && (duration - lyricDuration) <= 45;

      return {
        id,
        source: name,
        sourceLabel: PICKER_SOURCE_LABELS[name] || name,
        queryTitle,
        type: result.type,                       // 'lrc' | 'krc'
        isWordByWord: result.type === 'krc',      // 逐字
        lineCount: lines.length,
        lyricDuration,
        durationDiff,
        durationMatch,
        preview,
        lyrics: result.lyrics,                    // 完整原始歌詞（供選用時直接套用）
        sourcePriority: LYRICS_SOURCE_PRIORITY.indexOf(name),
        // 來源要求註明出處並連回去的（lrc.red）：這首歌在它網站上的頁面，選擇器的來源名稱做成連結。
        ...(result.sourceUrl ? { sourceUrl: result.sourceUrl } : {}),
      };
    } catch (e) {
      log.warn(`解析 ${name} 候選失敗: ${e.message}`);
      return null;
    }
  }

  static _isDuplicatePickerCandidate(list, candidate) {
    return list.some((other) => other.source === candidate.source && other.type === candidate.type && other.lyrics === candidate.lyrics);
  }

  /** 全部來源的結果 → 去重、排序後的候選（一次全部交出時用；邊查邊交的最後也用這個，順序才跟以前一樣）。 */
  static _collectPickerCandidates(settled, duration) {
    const candidates = [];
    for (const settledSource of settled) {
      const { name, queryTitle, outcome } = settledSource;
      const candidate = this._pickerCandidate(name, queryTitle, outcome, duration, `${name}-${candidates.length}`);
      if (!candidate || this._isDuplicatePickerCandidate(candidates, candidate)) continue;
      candidates.push(candidate);
    }

    // 排序：使用者指定來源順位 → 時長吻合 → 逐字 → 行數。
    candidates.sort((a, b) => {
      if (a.sourcePriority !== b.sourcePriority) return a.sourcePriority - b.sourcePriority;
      if (a.durationMatch !== b.durationMatch) return a.durationMatch ? -1 : 1;
      if (a.isWordByWord !== b.isWordByWord) return a.isWordByWord ? -1 : 1;
      return b.lineCount - a.lineCount;
    });
    return candidates;
  }

  /**
   * 邊查邊交：每個來源各自開始、各自計時（逾時、冷卻、lrc.red 的請求額度與間隔都跟一次交出時相同），
   * 回來一個就 onUpdate({ source, status, candidates, pending }) 一次；pending 是還沒回來的來源（去重、照順位）。
   * 一開始先送一次只有 pending 的更新，畫面才知道要等哪些來源。
   * signal 中止後不再呼叫 onUpdate、也不再等還沒回來的來源（各來源不支援中止，讓它們自己跑完，結果丟掉）。
   */
  static async _searchAllSourcesProgressive(artist, title, duration, { onUpdate, signal } = {}) {
    const memoKey = `${artist}\u0000${title}\u0000${duration}`;
    const remembered = pickerMemo.get(memoKey);
    if (remembered && Date.now() - remembered.at < BRIEF_MEMO_TTL_MS) {
      // 全部已有答案：不送部分結果，由呼叫端一次交出（照原本排序）
      log.info(`歌詞選擇器：使用兩分鐘內的結果（${artist} - ${title}）`);
      return remembered.candidates.map((candidate) => ({ ...candidate, preview: candidate.preview.map((line) => ({ ...line })) }));
    }
    if (remembered) pickerMemo.delete(memoKey);
    const sources = this._pickerSources(artist, title, duration);
    const left = new Map();
    for (const source of sources) left.set(source.name, (left.get(source.name) || 0) + 1);
    const pending = () => LYRICS_SOURCE_PRIORITY
      .filter((name) => left.get(name) > 0)
      .map((name) => ({ name, label: PICKER_SOURCE_LABELS[name] || name }));
    const skipped = lrcredClient.coolingDown() && !left.has('lrcred') ? ['lrcred'] : [];
    const stopped = () => !!(signal && signal.aborted);
    const emit = (update) => {
      if (stopped()) return;
      try { onUpdate(update); } catch (e) { log.warn(`歌詞選擇器：送出部分結果失敗：${e.message}`); }
    };

    emit({ source: null, status: 'start', candidates: [], pending: pending(), skipped });
    const delivered = [];
    const settled = new Array(sources.length);
    const all = Promise.all(sources.map(async (source, index) => {
      const outcome = await providerHealth.execute(source.name, source.fn, source.timeoutMs ? { timeoutMs: source.timeoutMs } : undefined);
      settled[index] = { name: source.name, queryTitle: source.queryTitle, outcome };
      left.set(source.name, left.get(source.name) - 1);
      const candidate = this._pickerCandidate(source.name, source.queryTitle, outcome, duration, `${source.name}-live-${index}`);
      const fresh = candidate && !this._isDuplicatePickerCandidate(delivered, candidate) ? [candidate] : [];
      delivered.push(...fresh);
      emit({ source: source.name, status: outcome.status, candidates: fresh, pending: pending() });
    }));

    if (signal) {
      if (signal.aborted) return [];
      let onAbort;
      const aborted = new Promise((resolve) => { onAbort = () => resolve('aborted'); signal.addEventListener('abort', onAbort, { once: true }); });
      const winner = await Promise.race([all.then(() => 'done'), aborted]);
      signal.removeEventListener('abort', onAbort);
      if (winner === 'aborted') {
        all.catch(() => {});
        log.info(`歌詞選擇器：查詢已取消（${artist} - ${title}）`);
        return [];
      }
    } else {
      await all;
    }

    const candidates = this._collectPickerCandidates(settled, duration);
    log.info(`歌詞選擇器：找到 ${candidates.length} 個候選（${artist} - ${title}，邊查邊交）`);
    if (settled.every((entry) => entry.outcome.status === 'success' || entry.outcome.status === 'miss')) {
      pickerMemo.set(memoKey, { at: Date.now(), candidates: candidates.map((candidate) => ({ ...candidate, preview: candidate.preview.map((line) => ({ ...line })) })) });
      while (pickerMemo.size > PICKER_MEMO_MAX) pickerMemo.delete(pickerMemo.keys().next().value);
    }
    return candidates;
  }

  /**
   * 非同步羅馬化（背景處理，完成後透過 Socket 推播更新）
   * @param {Array} parsedLyrics - 解析後的歌詞行
   * @param {string} type - 'lrc' | 'krc'
   * @param {string} query - 搜尋查詢（用於日誌）
   */
  static async resolveOriginalArtist(title, duration = 0, resolvers = null, timeoutMs = 2800) {
    const clean = String(title || '').trim();
    if (!clean) return null;
    const defaults = [
      async () => {
        const p = new URLSearchParams({ track_name: clean });
        if (duration > 0) p.set('duration', String(Math.round(duration)));
        const r = await fetchWithTimeout(`https://lrclib.net/api/search?${p}`, { headers: { 'User-Agent': APP_USER_AGENT } }, 2400);
        const rows = r.ok ? await r.json() : [];
        const hit = Array.isArray(rows) ? rows.find(x => !duration || !x.duration || Math.abs(x.duration - duration) <= 12) : null;
        return hit?.artistName || '';
      },
      async () => {
        const r = await fetchWithTimeout(`https://music.163.com/api/search/get/web?s=${encodeURIComponent(clean)}&type=1&limit=5`,
          { headers: { Referer: 'https://music.163.com/', 'User-Agent': 'Mozilla/5.0' } }, 2400);
        const rows = r.ok ? (await r.json()).result?.songs : [];
        return rows?.[0]?.artists?.[0]?.name || '';
      },
      async () => {
        const r = await fetchWithTimeout(`https://shc.y.qq.com/soso/fcgi-bin/search_for_qq_cp?w=${encodeURIComponent(clean)}&format=json&p=1&n=5`,
          { headers: { Referer: 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0' } }, 2400);
        const rows = r.ok ? (await r.json()).data?.song?.list : [];
        return rows?.[0]?.singer?.[0]?.name || '';
      },
    ];
    const lookups = (resolvers || defaults).slice(0, 3);
    // Preserve votes recorded before the existing deadline in their original source order.
    const values = lookups.map(() => '');
    const tasks = lookups.map((fn, index) => Promise.resolve().then(fn).catch(() => '').then(value => {
      values[index] = value;
    }));
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); });
    const complete = await Promise.race([Promise.all(tasks).then(() => true), timeout]).finally(() => clearTimeout(timer));
    // 投票前把繁簡當成同一個名字：LRCLIB 常回繁體（周杰倫）、網易雲／QQ 回簡體（周杰伦），
    // 不合併的話三個來源明明都說是同一個人，也湊不到兩票。名字有繁體寫法就用繁體那個。
    const normalize = v => simplifiedToTraditional(String(v || "").normalize("NFKC")).toLowerCase().replace(/[\s._-]+/g, "");
    const groups = new Map();
    for (const value of values) {
      const label = String(value || '').trim(); const key = normalize(label);
      if (!key) continue;
      const group = groups.get(key) || { artist: label, count: 0 }; group.count++;
      if (group.artist !== label && simplifiedToTraditional(group.artist) !== group.artist && simplifiedToTraditional(label) === label) group.artist = label;
      groups.set(key, group);
    }
    const candidates = [...groups.values()].sort((a, b) => b.count - a.count);
    if (candidates[0]?.count >= 2) return { artist: candidates[0].artist, confidence: candidates[0].count === 3 ? 0.95 : 0.82, candidates: candidates.map(x => x.artist) };
    return complete ? { artist: '', confidence: 0, candidates: candidates.map(x => x.artist) } : null;
  }

  /**
   * 非同步羅馬化（背景處理，完成後透過 Socket 推播更新）
   * @param {Array} parsedLyrics - 解析後的歌詞行
   * @param {string} type - 'lrc' | 'krc'
   * @param {string} query - 搜尋查詢（用於日誌）
   */
  static async _asyncRomanize(parsedLyrics, type, query) {
    const romanizeStart = Date.now();
    try {
      log.info(`開始非同步羅馬化: "${query}"`);
      const romanized = await addRomanization(parsedLyrics);

      // 更新 parsedLyrics 中的 phonetic 與 xieyin（諧音）欄位
      for (let i = 0; i < parsedLyrics.length; i++) {
        if (romanized[i]) {
          parsedLyrics[i].phonetic = romanized[i].phonetic;
          parsedLyrics[i].xieyin = romanized[i].xieyin;   // 諧音：之前漏複製，導致諧音永遠不顯示
          parsedLyrics[i].furigana = romanized[i].furigana;
          if (parsedLyrics[i].words && romanized[i].words) {
            for (let j = 0; j < parsedLyrics[i].words.length; j++) {
              if (romanized[i].words[j]) {
                parsedLyrics[i].words[j].phonetic = romanized[i].words[j].phonetic;
                parsedLyrics[i].words[j].xieyin = romanized[i].words[j].xieyin;
              }
            }
          }
        }
      }

      const romanizeDuration = Date.now() - romanizeStart;

      // 透過 Socket 廣播羅馬化更新
      if (_io) {
        // Import/search has no playback identity. Playback/manual handlers
        // already verify the current song before publishing its romanization.
        log.info(`✓ 羅馬化完成: "${query}" (${romanizeDuration}ms)`);
        log.perf('lyrics-romanize', romanizeDuration, { query });
      }

      // 羅馬化結果是就地寫入快取物件的，補一次存檔讓拼音也持久化
      scheduleCacheSave();
    } catch (err) {
      const romanizeDuration = Date.now() - romanizeStart;
      log.warn(`羅馬化失敗: "${query}" (${romanizeDuration}ms): ${err.message}`);
    }
  }

  // ═══════════════════════════════════════════
  // 統一評分函數
  // ═══════════════════════════════════════════

  static scoreMatch({ artist, title, duration, songArtist, songTitle, songDuration, isCover = false }) {
    let score = 0;
    // 簡繁一律轉成繁體再比：QQ／酷狗的歌手名多半是簡體（灭火器），匯入的影片標題多半是繁體（滅火器），
    // 不轉的話歌手永遠對不上，只好挑第一筆——常常是別人的翻唱或同名的另一首。
    const norm = (value) => simplifiedToTraditional(String(value || '')).toLowerCase().trim();
    const nArtist = norm(artist);
    const nTitle = norm(title);
    const nSongArtist = norm(songArtist);
    const nSongTitle = norm(songTitle);

    if (nTitle && nSongTitle) {
      if (nSongTitle.includes(nTitle) || nTitle.includes(nSongTitle)) score += 10;
    }

    if (nArtist && nSongArtist) {
      if (nSongArtist.includes(nArtist) || nArtist.includes(nSongArtist)) {
        score += 8;
      } else {
        // n' 只是羅馬字的撥音分隔（ken'ichi），比對歌手名時不該因為它對不上 Kenichi
        const romanizedArtist = romanize(nArtist).toLowerCase().replace(/'/g, '');
        const romanizedSongArtist = romanize(nSongArtist).toLowerCase().replace(/'/g, '');
        if (romanizedArtist !== nArtist || romanizedSongArtist !== nSongArtist) {
          if (romanizedSongArtist.includes(romanizedArtist) || romanizedArtist.includes(romanizedSongArtist)) {
            score += 6;
          }
        }
        const normalizedA = nArtist.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
        const normalizedB = nSongArtist.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
        if (normalizedB.includes(normalizedA) || normalizedA.includes(normalizedB)) {
          score += 5;
        }
      }
    }

    if (duration > 0 && songDuration > 0) {
      const diff = Math.abs(songDuration - duration);
      if (diff <= 2) score += 15;
      else if (diff <= 5) score += 10;
      else if (diff <= 10) score += 3;
    }

    // cover 要是完整單字（Discovery、Recover 不算），而且歌名本身就含 cover 的歌（Cover Me）
    // 不能因為候選歌名裡也有 cover 就被扣分——那正是要找的那首。
    // 同一首的其他版本（Live、DJ 版、伴奏、Remix、鈴聲片段…）：影片標題沒寫的話扣分，
    // 酷狗／QQ／網易雲同名的版本一大堆，時長又常差不多，不扣分就容易挑到 DJ 版的歌詞時間軸。
    const versionWord = VERSION_WORD_RE;
    if (versionWord.test(nSongTitle) && !versionWord.test(nTitle)) score -= 6;

    const coverWord = COVER_WORD_RE;
    if (isCover) {
      if (coverWord.test(nSongTitle) || coverWord.test(nSongArtist)) {
        score += 5;
      }
    } else if (coverWord.test(nSongTitle) && !coverWord.test(nTitle)) {
      score -= 8;
    }

    return score;
  }

  /**
   * 這筆搜尋結果看起來是不是同一首歌。分數最高不代表對：歌名、歌手都對不上時，
   * 原本會硬挑第一筆，結果常常是同名的另一首、別人的翻唱，甚至是歌名裡剛好有歌手名字的歌。
   * 至少要有兩項證據：歌名＋歌手、歌名＋時長、或歌手＋時長（時長差 3 秒內）；沒給歌手時歌名對上就算。
   */
  static isPlausibleMatch({ artist, title, duration, songArtist, songTitle, songDuration }) {
    const squash = (value) => simplifiedToTraditional(String(value || '')).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
    // 歌名：簡繁／括號／標點不影響；4 字以上差一個字（你／妳）也算；只對上並列的英文名不算；單一個字不拿來包含比對。
    const cleanedTitle = cleanQuery(title) || '';
    const titleMatch = !!(String(songTitle || '').trim() && String(title || '').trim()
      && (titleMatches(title, songTitle) || (cleanedTitle && cleanedTitle !== title && titleMatches(cleanedTitle, songTitle))));
    const a = squash(artist);
    const sa = squash(songArtist);
    let artistMatch = false;
    if (a && sa) {
      // 並列英文名（蔡依林 Jolin Tsai）、合唱（周杰倫 X aMEI 對 周杰伦、张惠妹）各自拆開比
      artistMatch = sa.includes(a) || a.includes(sa) || artistMatches(artist, songArtist);
      if (!artistMatch) {
        const ra = squash(romanize(a));
        const rsa = squash(romanize(sa));
        artistMatch = !!(ra && rsa && (rsa.includes(ra) || ra.includes(rsa)));
      }
    }
    const durationClose = duration > 0 && songDuration > 0 && Math.abs(songDuration - duration) <= 3;
    if (!a) return titleMatch;
    return (titleMatch && artistMatch) || (titleMatch && durationClose) || (artistMatch && durationClose);
  }

  /** 候選歌名是不是同一首的別的版本（現場、混音、伴奏、伴唱…），要找的歌名本身有寫的不算。 */
  static isOtherVersion(expectedTitle, candidateTitle) {
    const norm = (value) => simplifiedToTraditional(String(value || '')).toLowerCase();
    const expected = norm(expectedTitle);
    const candidate = norm(candidateTitle);
    return [VERSION_WORD_RE, KARAOKE_WORD_RE].some((re) => re.test(candidate) && !re.test(expected));
  }

  /**
   * lrc.red 搜尋結果排序：先剔除對不上的（歌名／歌手／時長的證據不夠、別的版本、翻唱、時長差太多），
   * 再依「時長差 5 秒內」→「歌名完全一樣（括號裡的附註不算）」→ 分數排。第一筆不一定是對的版本。
   */
  static rankLrcRedHits(hits, artist, title, duration) {
    if (!Array.isArray(hits)) return [];
    const isCover = this.detectCover(artist, title);
    const wanted = compareKey(cleanQuery(title) || title);
    const ranked = [];
    hits.forEach((hit, index) => {
      if (!hit || typeof hit.isrc !== 'string') return;
      const candidate = {
        songArtist: String(hit.artist || ''),
        songTitle: String(hit.title || ''),
        songDuration: Number(hit.duration) > 0 ? Number(hit.duration) : 0,
      };
      if (!candidate.songTitle.trim()) return;
      if (!this.isPlausibleMatch({ artist, title, duration, ...candidate })) return;
      if (this.isOtherVersion(title, candidate.songTitle)) return;
      if (!isCover && COVER_WORD_RE.test(candidate.songTitle.toLowerCase()) && !COVER_WORD_RE.test(String(title).toLowerCase())) return;
      let diff = null;
      if (duration > 0 && candidate.songDuration > 0) {
        diff = candidate.songDuration - duration;
        if (diff > LRCRED_MAX_LONGER_SEC || -diff > Math.max(LRCRED_MIN_SHORTER_ALLOWANCE_SEC, duration * 0.2)) return;
      }
      ranked.push({
        hit,
        index,
        close: diff !== null && Math.abs(diff) <= DURATION_TOLERANCE,
        exact: !!wanted && compareKey(candidate.songTitle) === wanted,
        score: this.scoreMatch({ artist, title, duration, ...candidate, isCover }),
        durationVerified: diff === null ? undefined : Math.abs(diff) <= DURATION_TOLERANCE,
      });
    });
    ranked.sort((a, b) => (Number(b.close) - Number(a.close)) || (Number(b.exact) - Number(a.exact)) || (b.score - a.score) || (a.index - b.index));
    return ranked;
  }

  /**
   * lrc.red：依序用每組查詢（歌手＋歌名、簡體寫法，最後才只用歌名）搜尋，挑對得上的那首抓 TTML。
   * 一次查詢最多 3 次搜尋、2 次抓檔（lrcred-client 記帳）；時間軸只有「無」的錄音換下一首候選。
   * @param {Array<{artist: string, title: string}>} variants lyricQueryVariants 的結果
   * @returns {Promise<{lyrics, type, source, durationVerified, sourceRef, sourceUrl}|null>}
   */
  static async lookupLrcRed(variants, duration = 0, budget = null) {
    const list = (Array.isArray(variants) ? variants : [variants])
      .filter((variant) => variant && typeof variant.title === 'string' && variant.title.trim());
    if (!list.length || lrcredClient.coolingDown()) return null;
    const quota = budget || lrcredClient.createBudget();
    const queries = [];
    const addQuery = (q, variant) => {
      const text = String(q || '').replace(/\s+/g, ' ').trim();
      if (text && !queries.some((item) => item.q.toLowerCase() === text.toLowerCase())) queries.push({ q: text, variant });
    };
    for (const variant of list) {
      const base = `${cleanQuery(variant.artist)} ${cleanQuery(variant.title)}`.trim();
      addQuery(base, variant);
      if (/\p{Script=Han}/u.test(base) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(base)) addQuery(traditionalToSimplified(base), variant);
    }
    for (const variant of list) if (cleanQuery(variant.artist)) addQuery(cleanQuery(variant.title), variant);

    const tried = new Set();
    for (const { q, variant } of queries) {
      let hits;
      try {
        hits = await lrcredClient.search(q, quota);
      } catch (error) {
        if (error && error.code === 'LRCRED_SKIP' && error.reason === 'budget') continue;
        if (error && error.code === 'LRCRED_SKIP') { rememberIssue('source_error'); return null; }
        throw error;
      }
      for (const entry of this.rankLrcRedHits(hits, variant.artist, variant.title, duration)) {
        const isrc = entry.hit.isrc;
        if (tried.has(isrc)) continue;
        tried.add(isrc);
        let ttml;
        try {
          ttml = await lrcredClient.fetchTtml(isrc, quota);
        } catch (error) {
          if (error && error.code === 'LRCRED_SKIP') {
            if (error.reason !== 'budget') rememberIssue('source_error');
            return null;
          }
          throw error;
        }
        const converted = lrcredTtmlToLyrics(ttml, { parseKrc: (text) => this.parseKrc(text) });
        if (!converted || !converted.lyrics) continue;
        if (!this.hasEnoughLyricLines(this.parseByType(converted.lyrics, converted.type))) continue;
        return {
          lyrics: converted.lyrics,
          type: converted.type,
          source: 'lrcred',
          durationVerified: entry.durationVerified,
          sourceRef: isrc,
          sourceUrl: lrcredSongUrl(isrc),
        };
      }
    }
    return null;
  }

  static detectCover(artist, title) {
    const combined = `${artist} ${title}`.toLowerCase();
    // 舊版沒有詞邊界：Discovery、Recover、Undercover 都被當成翻唱；歌名就叫 Cover Me 的歌也會。
    // 單獨的 cover 只認標題結尾或後面接分隔符／括號（與 audio-processor.detectCover 同規則）。
    return /\bcovered\s+by\b|[（(\[【]\s*cover\s*[)）\]】]|\bcovers?\b(?=\s*(?:$|[|｜/／【\[(（\-–—~～]))|翻唱|\barrangement\b|\barr\./i.test(combined);
  }

  // ═══════════════════════════════════════════
  // 來源 1: BetterLyrics
  // ═══════════════════════════════════════════

  static async searchBetterLyrics(artist, title, duration) {
    const cleanedTitle = cleanQuery(title);
    const cleanedArtist = cleanQuery(artist);

    const params = new URLSearchParams();
    params.set('s', cleanedTitle);
    if (cleanedArtist) params.set('a', cleanedArtist);
    if (duration > 0) params.set('d', Math.round(duration).toString());

    const url = `https://lyrics-api.boidu.dev/getLyrics?${params.toString()}`;
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'application/json',
    };
    // boidu 對「未快取」的歌回 401 並要求 X-API-Key；有設 key 才帶（沒 key 仍可抓已快取的熱門歌）。
    const apiKey = process.env.BETTERLYRICS_API_KEY || _config.betterLyricsApiKey;
    if (apiKey) headers['X-API-Key'] = apiKey;
    const response = await fetchWithTimeout(url, { headers }, 15000, apiKey ? undefined : 401);

    if (!response.ok) return null;
    const data = await readProviderBody(response);
    if (!data.ttml) return null;

    const krcText = parseTTML(data.ttml);
    if (!krcText) return null;

    return { lyrics: krcText, type: 'krc', source: 'betterlyrics' };
  }

  // ═══════════════════════════════════════════
  // 來源 2: Paxsenix / Apple Music
  // ═══════════════════════════════════════════

  /** Apple Music 歌詞：先走 paxsenix，拿不到（或它正在塞車）就改問 LyricsPlus。來源一律記成 paxsenix（同一格 Apple Music）。 */
  static async searchPaxsenix(artist, title, duration) {
    const relay = Date.now() < paxsenixDownUntil ? null : await this.searchPaxsenixRelay(artist, title, duration);
    if (relay) return relay;
    return this.searchLyricsPlus(artist, title, duration);
  }

  static async searchPaxsenixRelay(artist, title, duration) {
    let atRelay = false; // 只有「向 paxsenix 拿歌詞」這一步逾時才算它塞車；Apple 搜尋失敗不算
    try {
      const token = await this.getAppleMusicToken();
      if (!token) { rememberIssue('source_error'); return null; }

      const searchQuery = encodeURIComponent(`${cleanQuery(artist)} ${cleanQuery(title)}`.trim());
      const searchUrl = `https://amp-api.music.apple.com/v1/catalog/us/search?term=${searchQuery}&types=songs&limit=25&l=en-US&platform=web&format[resources]=map&include[songs]=artists&extend=artistUrl`;

      const searchRes = await fetchWithTimeout(searchUrl, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Origin': 'https://music.apple.com',
          'Referer': 'https://music.apple.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:95.0) Gecko/20100101 Firefox/95.0',
          'Accept': 'application/json',
          'Accept-Language': 'en-US,en;q=0.5',
        },
      }, 12000);

      if (!searchRes.ok) return null;

      const searchData = await readProviderBody(searchRes);
      const songs = searchData.results?.songs?.data;
      if (!songs || songs.length === 0) return null;

      const matchedSong = this.findAppleMusicMatch(searchData, artist, title, duration);
      if (!matchedSong) return null;
      const matchedAttrs = searchData.resources?.songs?.[matchedSong.id]?.attributes || {};
      const matchedDuration = matchedAttrs.durationInMillis ? matchedAttrs.durationInMillis / 1000 : 0;
      const durationVerified = duration > 0 && matchedDuration > 0
        ? Math.abs(matchedDuration - duration) <= DURATION_TOLERANCE
        : undefined;

      const lyricsUrl = `https://lyrics.paxsenix.org/apple-music/lyrics?id=${matchedSong.id}`;
      atRelay = true;
      const lyricsRes = await fetchWithTimeout(lyricsUrl, {
        headers: { 'User-Agent': APP_USER_AGENT },
      }, 12000);

      if (!lyricsRes.ok) {
        if (lyricsRes.status >= 500) {
          paxsenixDownUntil = Date.now() + PAXSENIX_COOLDOWN_MS;
          log.warn(`paxsenix 回 ${lyricsRes.status}，10 分鐘內改用 LyricsPlus`);
        }
        return null;
      }
      const lyricsData = await readProviderBody(lyricsRes);

      if (lyricsData.ttmlContent) {
        const krcText = parseTTML(lyricsData.ttmlContent);
        if (krcText) return { lyrics: krcText, type: 'krc', source: 'paxsenix', durationVerified };
      }

      // elrc 是增強 LRC（每個字前面有 <mm:ss.xx>）：當一般 LRC 交出去的話逐字時間全丟，只剩逐句。
      for (const elrc of [lyricsData.elrc, lyricsData.elrcMultiPerson]) {
        if (!elrc) continue;
        const krcText = this.enhancedLrcToKrc(elrc);
        if (krcText) return { lyrics: krcText, type: 'krc', source: 'paxsenix', durationVerified };
        // 每句只有一個時間標記時轉不成逐字，退回一般 LRC：逐字標記由 parseLrc 剝掉，
        // 多人版行首的「v1:」「v2:」聲部標記要在這裡拿掉，否則會直接顯示在歌詞上。
        return { lyrics: this.stripElrcVoiceTags(elrc), type: 'lrc', source: 'paxsenix', durationVerified };
      }

      if (lyricsData.content && Array.isArray(lyricsData.content) && lyricsData.content.length > 0) {
        const krcText = this.paxsenixContentToKrc(lyricsData.content);
        if (krcText) return { lyrics: krcText, type: 'krc', source: 'paxsenix', durationVerified };
      }

      if (lyricsData.plain) return { lyrics: lyricsData.plain, type: 'txt', source: 'paxsenix', durationVerified };

      return null;
    } catch (e) {
      if (atRelay) paxsenixDownUntil = Date.now() + PAXSENIX_COOLDOWN_MS;
      log.warn('Paxsenix 搜尋失敗: ' + e.message + (atRelay ? '（10 分鐘內改用 LyricsPlus）' : ''));
      return null;
    }
  }

  // ═══════════════════════════════════════════
  // 來源 3: LRCLIB
  // ═══════════════════════════════════════════

  static async searchLrclib(artist, title, duration) {
    const cleanedTitle = cleanQuery(title);
    const cleanedArtist = cleanQuery(artist);

    const strategies = [];

    const exactParams = new URLSearchParams();
    if (cleanedArtist) exactParams.set('artist_name', cleanedArtist);
    exactParams.set('track_name', cleanedTitle);
    if (duration > 0) exactParams.set('duration', Math.round(duration).toString());
    strategies.push(`https://lrclib.net/api/search?${exactParams.toString()}`);

    const nameParams = new URLSearchParams();
    if (cleanedArtist) nameParams.set('artist_name', cleanedArtist);
    nameParams.set('track_name', cleanedTitle);
    strategies.push(`https://lrclib.net/api/search?${nameParams.toString()}`);

    strategies.push(`https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanedArtist} ${cleanedTitle}`.trim())}`);
    strategies.push(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanedTitle)}`);

    for (const url of new Set(strategies)) {
      try {
        const response = await fetchWithTimeout(url, {
          headers: { 'User-Agent': APP_USER_AGENT },
          keepTimeoutThroughJson: true,
        }, 12000);
        if (!response.ok) {
          // This branch does not consume the rejected response body.
          response.body?.destroy?.();
          continue;
        }

        const raw = await readProviderBody(response);
        if (!Array.isArray(raw)) { rememberIssue('source_error'); continue; }
        if (raw.length === 0) continue;
        // 跟其他來源一樣先過「看起來是同一首」：最後兩種查法（整串關鍵字、只用歌名）會回一堆同名的別首歌，
        // 舊版沒過濾，時長也對不上時就直接拿第一筆有時間軸的，常常是別的歌手的同名歌。
        // 同樣合格的再依分數排（歌手、歌名、時長、Live／DJ 版扣分）。
        const results = raw
          // 沒有歌名欄位的結果沒辦法判斷，照舊保留（實際的 LRCLIB 回應都有 trackName／artistName）。
          .filter((r) => r && (!(r.trackName || r.name) || this.isPlausibleMatch({
            artist, title, duration,
            songArtist: r.artistName || '', songTitle: r.trackName || r.name || '', songDuration: r.duration || 0,
          })))
          .map((r) => ({ r, score: this.scoreMatch({ artist, title, duration, songArtist: r.artistName || '', songTitle: r.trackName || r.name || '', songDuration: r.duration || 0 }) }))
          .sort((x, y) => y.score - x.score)
          .map((entry) => entry.r);
        if (results.length === 0) continue;

        // 上面已經過濾並依分數排好（main 的 #64 原本在這裡再過濾一次，合併後重複）。
        let filtered = results;
        let durationVerified;
        if (duration > 0) {
          const withDuration = filtered.filter(r => r.duration && Math.abs(r.duration - duration) <= DURATION_TOLERANCE);
          durationVerified = withDuration.length > 0;
          if (durationVerified) filtered = withDuration;
        }

        const synced = filtered.find(r => r.syncedLyrics);
        if (synced?.syncedLyrics) return { lyrics: synced.syncedLyrics, type: 'lrc', source: 'lrclib', durationVerified };

        const plain = filtered.find(r => r.plainLyrics);
        if (plain?.plainLyrics) return { lyrics: plain.plainLyrics, type: 'txt', source: 'lrclib', durationVerified };
      } catch { continue; }
    }

    return null;
  }

  // ═══════════════════════════════════════════
  // 來源 4: 網易雲音樂
  // ═══════════════════════════════════════════

  /**
   * @param {{wordOnly?: boolean}} [options] wordOnly：只要逐字版（網易雲 YRC 或 AMLL），沒有就回 null、不退回逐句。
   *   自動抓取時用它在 LRCLIB 之前先試一次逐字，逐句版仍留在最後備援的位置。
   */
  static async searchNetease(artist, title, duration, options = {}) {
    const isCover = this.detectCover(artist, title);
    // 搜尋字串先正規化（去括號/feat/官方影片字樣），命中率更高
    const q = `${cleanQuery(artist)} ${cleanQuery(title)}`.trim() || `${artist} ${title}`.trim();

    for (const endpoint of [
      `https://music.163.com/api/search/get/web?s=${encodeURIComponent(q)}&type=1&offset=0&limit=10`,
      `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(q)}&type=1&offset=0&limit=10`,
    ]) {
      try {
        const data = await rememberBriefly(`ncm-search:${endpoint}`, async () => {
          const response = await fetchWithTimeout(endpoint, {
            headers: { 'Referer': 'https://music.163.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          }, 10000);
          return response.ok ? readProviderBody(response) : null;
        });
        if (!data || !data.result?.songs?.length) continue;

        const matchedSong = this.findBestMatch(data.result.songs, artist, title, duration, isCover);
        if (!matchedSong) continue;
        const matchedDuration = (matchedSong.duration || matchedSong.dt || 0) / 1000;
        const durationVerified = duration > 0 && matchedDuration > 0
          ? Math.abs(matchedDuration - duration) <= DURATION_TOLERANCE
          : undefined;

        // 逐字版（YRC）優先；這首沒有逐字、或新端點失敗，才走下面原本的逐句 LRC
        const yrc = await rememberBriefly(`ncm-yrc:${matchedSong.id}`, () => this.fetchNeteaseYrc(matchedSong.id));
        if (yrc) return { lyrics: yrc, type: 'krc', source: 'netease', durationVerified };

        // 最後一道逐字保險：AMLL 社群逐字歌詞庫（以網易雲歌曲編號為檔名）
        const amll = await rememberBriefly(`amll:${matchedSong.id}`, () => this.fetchAmllTtml(matchedSong.id));
        if (amll) return { lyrics: amll, type: 'krc', source: 'netease', durationVerified };
        if (options.wordOnly) return null;

        const lyricUrl = `https://music.163.com/api/song/lyric?id=${matchedSong.id}&lv=1&tv=1`;
        const lyricRes = await fetchWithTimeout(lyricUrl, {
          headers: { 'Referer': 'https://music.163.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        }, 10000);
        if (!lyricRes.ok) continue;

        const lyricData = await readProviderBody(lyricRes);
        let lrcText = lyricData.lrc?.lyric || '';
        if (!lrcText) continue;

        const tlyric = lyricData.tlyric?.lyric || '';
        if (tlyric) lrcText = this.mergeBilingualLrc(lrcText, tlyric);

        return { lyrics: lrcText, type: 'lrc', source: 'netease', durationVerified };
      } catch { continue; }
    }

    return null;
  }

  // ═══════════════════════════════════════════
  // 來源 5: Kugou
  // ═══════════════════════════════════════════

  static async searchKugou(artist, title, duration) {
    const q = `${cleanQuery(artist)} ${cleanQuery(title)}`.trim() || `${artist} ${title}`.trim();
    const searchQuery = encodeURIComponent(q);
    let hash = null;

    try {
      const mobileUrl = `https://mobileservice.kugou.com/api/v3/search/song?keyword=${searchQuery}&page=1&pagesize=10`;
      const mobileRes = await fetchWithTimeout(mobileUrl, {}, 10000);
      if (mobileRes.ok) {
        const mobileData = await readProviderBody(mobileRes);
        const plausible = (mobileData.data?.info || []).filter((song) => this.isPlausibleMatch({
          artist, title, duration,
          songArtist: song.singername || '',
          songTitle: song.songname || '',
          songDuration: song.duration || 0,
        // 先比歌手對不對，再比整體分數（歌名、時長、Live／DJ 版扣分）：只按歌手排序時，同歌手的 DJ 版
        // 排在前面又剛好在時長容差內，就會拿到 DJ 版的歌詞時間軸。
        })).map((song) => ({
          song,
          artistHit: Number(artistMatches(artist, song.singername)),
          score: this.scoreMatch({ artist, title, duration, songArtist: song.singername || '', songTitle: song.songname || '', songDuration: song.duration || 0 }),
        })).sort((x, y) => (y.artistHit - x.artistHit) || (y.score - x.score)).map((entry) => entry.song);
        if (plausible.length > 0) {
          for (const song of plausible) {
            if (duration > 0 && song.duration && Math.abs(song.duration - duration) <= DURATION_TOLERANCE) {
              hash = song.hash;
              break;
            }
          }
          if (!hash) hash = plausible[0].hash;
        }
      }
    } catch (e) {
      log.warn('Kugou mobile search 失敗: ' + e.message);
    }

    let candidates = null;

    if (hash) {
      try {
        const krcsUrl = `https://krcs.kugou.com/search?ver=1&man=yes&client=pc&hash=${hash}&album_audio_id=0`;
        const krcsRes = await fetchWithTimeout(krcsUrl, {}, 10000);
        if (krcsRes.ok) {
          const krcsData = await readProviderBody(krcsRes);
          if (krcsData.candidates?.length > 0) candidates = krcsData.candidates;
        }
      } catch (e) {
        log.warn('Kugou krcs search 失敗: ' + e.message);
      }
    }

    if (!candidates) {
      try {
        const searchUrl = `https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${searchQuery}&duration=${duration > 0 ? Math.round(duration * 1000) : 0}`;
        const searchRes = await fetchWithTimeout(searchUrl, {}, 10000);
        if (searchRes.ok) {
          const searchData = await readProviderBody(searchRes);
          const plausible = (searchData.candidates || []).filter((c) => this.isPlausibleMatch({
            artist, title, duration,
            songArtist: c.singer || '',
            songTitle: c.song || '',
            songDuration: c.duration ? c.duration / 1000 : 0,
          }));
          if (plausible.length > 0) candidates = plausible;
        }
      } catch (e) {
        log.warn('Kugou lyrics search 失敗: ' + e.message);
      }
    }

    if (!candidates?.length) return null;

    let matched = candidates.find(c => c.productFrom === '官方推荐歌词') || candidates[0];
    let durationVerified;
    if (duration > 0) {
      const durationMatch = candidates.find(c => {
        const cDuration = c.duration ? c.duration / 1000 : 0;
        return cDuration > 0 && Math.abs(cDuration - duration) <= DURATION_TOLERANCE;
      });
      if (durationMatch) matched = durationMatch;
      durationVerified = !!durationMatch;
    }

    const lrcUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${matched.id}&accesskey=${matched.accesskey}&fmt=krc&lrcid=${matched.lrcid || 0}`;
    const lrcRes = await fetchWithTimeout(lrcUrl, {}, 10000);
    if (!lrcRes.ok) return null;

    const lrcData = await readProviderBody(lrcRes);
    if (!lrcData.content) return null;

    try {
      const krcContent = Buffer.from(lrcData.content, 'base64');
      const decoded = krcDecode(krcContent);
      // 酷狗對沒有歌詞的歌，有時回一行「酷狗音乐 就是歌多」之類的佔位文字；當成沒有歌詞，讓後面的來源接手
      if (decoded && this.hasEnoughLyricLines(this.parseKrc(decoded))) return { lyrics: decoded, type: 'krc', source: 'kugou', durationVerified };
    } catch (e) {
      log.warn('KRC 解碼失敗，嘗試 LRC 降級: ' + e.message);
    }

    if (lrcData.lrccontent) {
      const lrc = Buffer.from(lrcData.lrccontent, 'base64').toString('utf-8');
      if (this.hasEnoughLyricLines(this.parseLrc(lrc))) return { lyrics: lrc, type: 'lrc', source: 'kugou', durationVerified };
    }

    return null;
  }

  // ═══════════════════════════════════════════
  // 來源 6: QQ音樂
  // ═══════════════════════════════════════════

  static async searchQQMusic(artist, title, duration) {
    const isCover = this.detectCover(artist, title);

    try {
      const q = `${cleanQuery(artist)} ${cleanQuery(title)}`.trim() || `${artist} ${title}`.trim();
      const searchQuery = encodeURIComponent(q);
      const searchUrl = `https://shc.y.qq.com/soso/fcgi-bin/search_for_qq_cp?w=${searchQuery}&format=json&p=1&n=10`;

      const searchRes = await fetchWithTimeout(searchUrl, {
        headers: { 'Referer': 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      }, 10000);
      if (!searchRes.ok) return null;

      const searchData = await readProviderBody(searchRes);
      const songs = (searchData.data?.song?.list || []).filter((song) => this.isPlausibleMatch({
        artist, title, duration,
        songArtist: (song.singer || []).map((x) => x.name).join(' '),
        songTitle: song.songname || '',
        songDuration: song.interval || 0,
      }));
      if (!songs.length) return null;

      let matchedSong = null;
      let bestScore = -1;

      for (const song of songs) {
        const songArtist = (song.singer?.[0]?.name || '').toLowerCase().trim();
        const songTitle = (song.songname || '').toLowerCase().trim();
        const songDuration = song.interval || 0;

        const score = this.scoreMatch({
          artist, title, duration,
          songArtist, songTitle,
          songDuration,
          isCover,
        });

        if (score > bestScore) {
          bestScore = score;
          matchedSong = song;
        }
      }

      if (!matchedSong?.songmid) return null;
      const matchedDuration = matchedSong.interval || 0;
      const durationVerified = duration > 0 && matchedDuration > 0
        ? Math.abs(matchedDuration - duration) <= DURATION_TOLERANCE
        : undefined;

      // 逐字版（QRC）優先；沒有或解不開才退回下面的逐句 LRC（含翻譯合併）
      const qrc = await this.fetchQqQrc(matchedSong.songid);
      if (qrc) return { lyrics: qrc, type: 'krc', source: 'qqmusic', durationVerified };

      const lyricUrl = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${matchedSong.songmid}&g_tk=5381&format=json&inCharset=utf8&outCharset=utf-8&nobase64=1`;
      const lyricRes = await fetchWithTimeout(lyricUrl, {
        headers: { 'Referer': 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      }, 10000);
      if (!lyricRes.ok) return null;

      const lyricData = await readProviderBody(lyricRes);
      const hasError = (lyricData.retcode !== undefined && lyricData.retcode !== 0) ||
                       (lyricData.code !== undefined && lyricData.code !== 0);
      if (hasError && !lyricData.lyric) { rememberIssue('source_error'); return null; }

      let lrcText = lyricData.lyric || '';
      if (!lrcText) return null;

      const trans = lyricData.trans || '';
      if (trans) lrcText = this.mergeBilingualLrc(lrcText, trans);

      return { lyrics: lrcText, type: 'lrc', source: 'qqmusic', durationVerified };
    } catch (e) {
      log.warn('QQ音樂搜尋失敗: ' + e.message);
      return null;
    }
  }

  // ═══════════════════════════════════════════
  // 輔助方法
  // ═══════════════════════════════════════════

  static findBestMatch(songs, artist, title, duration, isCover = false) {
    if (!songs?.length) return null;
    songs = songs.filter((song) => this.isPlausibleMatch({
      artist, title, duration,
      songArtist: song.artists?.[0]?.name || song.ar?.[0]?.name || song.artistName || '',
      songTitle: song.name || song.title || '',
      songDuration: (song.duration || song.dt || 0) / 1000,
    }));
    if (!songs.length) return null;

    let bestMatch = null;
    let bestScore = -1;

    for (const song of songs) {
      // 網易雲 cloudsearch 的歌手欄位叫 ar（上面的 isPlausibleMatch 有認，這裡原本漏了）：
      // 漏掉就完全沒有歌手分數，同名的翻唱只要時長比較近就會被選中。
      const songArtist = (song.artists?.[0]?.name || song.ar?.[0]?.name || song.artistName || '').toLowerCase().trim();
      const songTitle = (song.name || song.title || '').toLowerCase().trim();
      const songDuration = (song.duration || song.dt || 0) / 1000;

      const score = this.scoreMatch({
        artist, title, duration,
        songArtist, songTitle,
        songDuration,
        isCover,
      });

      if (score > bestScore) {
        bestScore = score;
        bestMatch = song;
      }
    }

    return bestMatch;
  }

  static findAppleMusicMatch(searchData, artist, title, duration) {
    const songs = searchData.results?.songs?.data;
    if (!songs?.length) return null;

    const resources = searchData.resources?.songs || {};
    const isCover = this.detectCover(artist, title);

    let bestMatch = null;
    let bestScore = -1;

    for (const song of songs) {
      const songResource = resources[song.id];
      if (!songResource) continue;

      const attrs = songResource.attributes || {};
      const candidate = {
        songArtist: (attrs.artistName || '').toLowerCase().trim(),
        songTitle: (attrs.name || '').toLowerCase().trim(),
        songDuration: attrs.durationInMillis ? attrs.durationInMillis / 1000 : 0,
      };
      // 跟網易雲／QQ／酷狗一樣先確認「看起來是同一首」：Apple 目錄搜不到時會回一堆不相干的熱門歌，
      // 舊版照樣挑分數最高的那首（分數 0 也收），冷門歌就拿到別首歌的逐字歌詞。
      if (!this.isPlausibleMatch({ artist, title, duration, ...candidate })) continue;
      const score = this.scoreMatch({ artist, title, duration, ...candidate, isCover });

      if (score > bestScore) {
        bestScore = score;
        bestMatch = song;
      }
    }

    return bestMatch;
  }

  /**
   * 只供 YouTube 低信心標題校正，及不分信心高低的官方時長查詢。歌名必須實際出現在輸入內容，
   * 不能只靠歌手或時長猜測，避免「楊丞琳 如願」被目錄中另一首楊丞琳歌曲覆蓋。
   * 走 providerHealth 斷路器：Apple 目錄連續失敗/逾時會自動暫停一段時間直接跳過查詢，
   * 讓匯入照常完成、只是拿不到時長驗證，不會卡住或拖慢正常歌詞輸出。
   */
  static async resolveAppleMusicMetadata(params) {
    const outcome = await providerHealth.execute(
      'apple-catalog',
      () => this._resolveAppleMusicMetadataInner(params),
      { isSuccess: (result) => !!result },
    );
    return outcome.status === 'success' || outcome.status === 'miss' ? outcome.result : null;
  }

  static async _resolveAppleMusicMetadataInner({ artist = '', title = '', rawTitle = '', duration = 0 } = {}) {
    const token = await this.getAppleMusicToken();
    if (!token || !title) return null;

    const normalize = (value) => String(value || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/official|musicvideo|lyrics?|karaoke|instrumental|offvocal|backingtrack/gi, '')
      .replace(/官方|完整版|動態歌詞|动态歌词|伴奏|純伴奏|纯伴奏|消音|導唱|导唱|主題曲|主题曲|片尾曲|片頭曲|片头曲/gi, '')
      .replace(/[^\p{L}\p{N}]+/gu, '');
    const inputTitle = normalize(title);
    const inputArtist = normalize(artist);
    const inputAll = normalize(`${rawTitle} ${artist} ${title}`);
    if (inputTitle.length < 2) return null;

    const term = cleanQuery(`${artist} ${title}`.trim()).slice(0, 120);
    const url = `https://amp-api.music.apple.com/v1/catalog/tw/search?term=${encodeURIComponent(term)}&types=songs&limit=20&l=zh-Hant-TW&platform=web&format[resources]=map&include[songs]=artists`;
    const response = await fetchWithTimeout(url, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Origin': 'https://music.apple.com',
        'Referer': 'https://music.apple.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
    }, 12000);
    if (!response.ok) return null;

    const data = await readProviderBody(response);
    const songs = data.results?.songs?.data || [];
    const resources = data.resources?.songs || {};
    let best = null;
    let bestScore = 0;

    for (const song of songs) {
      const attrs = song.attributes || resources[song.id]?.attributes || {};
      const songTitle = normalize(attrs.name);
      const songArtist = normalize(attrs.artistName);
      if (songTitle.length < 2) continue;

      // 強制 title evidence：目錄歌名必須包含於原輸入，或輸入歌名明確包含目錄歌名。
      const titleContained = inputAll.includes(songTitle) || inputTitle.includes(songTitle) || songTitle.includes(inputTitle);
      if (!titleContained) continue;

      let score = songTitle === inputTitle ? 80 : 58;
      if (inputArtist && (songArtist.includes(inputArtist) || inputArtist.includes(songArtist))) score += 28;
      else if (songArtist && inputAll.includes(songArtist)) score += 22;
      if (duration > 0 && attrs.durationInMillis > 0) {
        const diff = Math.abs(attrs.durationInMillis / 1000 - duration);
        if (diff <= 5) score += 10;
        else if (diff <= 15) score += 5;
      }
      if (score > bestScore) {
        bestScore = score;
        best = {
          artist: attrs.artistName || artist,
          title: attrs.name || title,
          confidence: Math.min(0.98, score / 100),
          durationSec: attrs.durationInMillis > 0 ? attrs.durationInMillis / 1000 : null,
        };
      }
    }

    return bestScore >= 58 ? best : null;
  }

  static async getAppleMusicToken() {
    if (appleMusicToken && Date.now() < appleMusicTokenExpiry - 300000) {
      return appleMusicToken;
    }

    if (appleMusicTokenRefresh) return appleMusicTokenRefresh;
    const pending = this._refreshAppleMusicToken();
    appleMusicTokenRefresh = pending;
    try {
      return await pending;
    } finally {
      if (appleMusicTokenRefresh === pending) appleMusicTokenRefresh = null;
    }
  }

  static async _refreshAppleMusicToken() {
    const tokenStart = Date.now();
    try {
      const pageRes = await fetchWithTimeout('https://beta.music.apple.com', {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      }, 10000);
      if (!pageRes.ok) return null;

      const pageHtml = await readProviderBody(pageRes, 'text');
      const jsMatch = pageHtml.match(/src="([^"]*index~[^"]*\.js)"/);
      if (!jsMatch) return null;

      const jsUrl = jsMatch[1].startsWith('http') ? jsMatch[1] : `https://beta.music.apple.com${jsMatch[1]}`;
      const jsRes = await fetchWithTimeout(jsUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      }, 10000);
      if (!jsRes.ok) return null;

      const jsText = await readProviderBody(jsRes, 'text');
      // 完整 JWT 三段式（header.payload.signature），比舊版 /eyJh([^"]*)/ 穩，避免抓到截斷或非 token 字串
      const tokenMatch = jsText.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
      if (!tokenMatch) return null;

      appleMusicToken = tokenMatch[0];
      appleMusicTokenExpiry = Date.now() + 50 * 60 * 1000;
      const tokenDuration = Date.now() - tokenStart;
      log.info('✓ 取得 Apple Music Token (' + tokenDuration + 'ms)');
      log.perf('apple-music-token', tokenDuration);
      return appleMusicToken;
    } catch (e) {
      const tokenDuration = Date.now() - tokenStart;
      log.warn('Apple Music Token 取得失敗 (' + tokenDuration + 'ms): ' + e.message);
      return null;
    }
  }

  /** QQ 音樂逐字歌詞：拿加密的 QRC、解開、轉成我們的 KRC。任何一步失敗都回 null，呼叫端退回逐句。 */
  static async fetchQqQrc(songId) {
    const id = Number(songId);
    if (!Number.isInteger(id) || id <= 0) return null;
    try {
      const res = await fetchWithTimeout('https://u.y.qq.com/cgi-bin/musicu.fcg', {
        method: 'POST',
        headers: { Referer: 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comm: { ct: 11, cv: '1003006', v: '1003006' },
          req: {
            module: 'music.musichallSong.PlayLyricInfo',
            method: 'GetPlayLyricInfo',
            param: { songID: id, crypt: 1, qrc: 1, qrc_t: 0, roma: 0, roma_t: 0, trans: 1, trans_t: 0, type: 0, ct: 19, cv: 2111 },
          },
        }),
      }, 10000);
      if (!res.ok) return null;
      const data = await readProviderBody(res);
      const info = data && data.req && data.req.data;
      // qrc_t 是 0 代表這首只有逐句，回來的內容不是 QRC
      if (!info || !info.lyric || !info.qrc_t) return null;
      const krc = this.qrcToKrc(decryptQrc(info.lyric));
      if (!krc) return null;
      // 翻譯解不開或沒有就算了，逐字歌詞本身照樣用
      const translation = info.trans ? decryptQrc(info.trans) : null;
      return translation ? this.appendTranslationLines(krc, translation) : krc;
    } catch (e) {
      log.warn('QQ音樂逐字歌詞失敗: ' + e.message);
      return null;
    }
  }

  /** QRC（[行起點,行長]字(起點,長度)字(起點,長度)…，毫秒、絕對時間）→ 我們的 KRC。 */
  static qrcToKrc(xml) {
    if (typeof xml !== 'string') return null;
    const content = xml.match(/LyricContent="([\s\S]*?)"\s*\/>/);
    if (!content) return null;
    const out = [];
    for (const raw of content[1].split(/\r?\n/)) {
      const head = raw.match(/^\[(\d+),(\d+)\]/);
      if (!head) continue;
      const words = [];
      const wordRe = /([\s\S]*?)\((\d+),(\d+)\)/g;
      const body = raw.slice(head[0].length);
      let m;
      while ((m = wordRe.exec(body)) !== null) {
        words.push({ text: m[1], start: Number(m[2]), duration: Number(m[3]) });
      }
      const line = buildKrcLine(Number(head[1]), Number(head[2]), words);
      if (line) out.push(line);
    }
    return out.length ? out.join('\n') : null;
  }

  /** 網易雲逐字歌詞（YRC）。這首沒有逐字時回 null。 */
  static async fetchNeteaseYrc(songId) {
    const id = Number(songId);
    if (!Number.isInteger(id) || id <= 0) return null;
    try {
      const res = await fetchWithTimeout(`https://music.163.com/api/song/lyric/v1?id=${id}&cp=false&lv=0&kv=0&tv=0&rv=0&yv=0&ytv=0&yrv=0`, {
        headers: { Referer: 'https://music.163.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      }, 10000);
      if (!res.ok) return null;
      const data = await readProviderBody(res);
      const krc = this.yrcToKrc(data && data.yrc && data.yrc.lyric);
      if (!krc) return null;
      // 同一個回應裡就有翻譯（ytlrc 對齊逐字時間、tlyric 對齊逐句時間）：跟 QQ 逐字一樣接上，
      // 不然網易雲逐字的日文／英文歌沒有中文翻譯，逐句版反而有。
      const translation = (data.ytlrc && data.ytlrc.lyric) || (data.tlyric && data.tlyric.lyric) || '';
      return translation ? this.appendTranslationLines(krc, translation) : krc;
    } catch (e) {
      log.warn('網易雲逐字歌詞失敗: ' + e.message);
      return null;
    }
  }

  /**
   * AMLL TTML DB：社群手工對時的逐字歌詞（CC0），放在 GitHub 上的靜態檔，檔名是網易雲歌曲編號。
   * 收錄量不大（熱門歌為主），但不依賴任何第三方中繼服務，所以排在所有逐字來源的最後當保險。
   * 格式跟 Apple Music 的 TTML 相同，直接用既有的 parseTTML；沒收錄（404）或任何失敗都回 null。
   */
  static async fetchAmllTtml(songId) {
    const id = Number(songId);
    if (!Number.isInteger(id) || id <= 0) return null;
    try {
      const res = await fetchWithTimeout(`${AMLL_TTML_BASE}/ncm-lyrics/${id}.ttml`, {
        headers: { 'User-Agent': APP_USER_AGENT, Accept: 'text/plain, application/xml' },
      }, 8000);
      if (!res.ok) return null;
      const ttml = await readProviderBody(res, 'text');
      // 正常一首歌幾十 KB；異常大的回應不解析
      if (!ttml || ttml.length > AMLL_TTML_MAX_CHARS) return null;
      return parseTTML(ttml);
    } catch (e) {
      log.warn('AMLL 逐字歌詞失敗: ' + e.message);
      return null;
    }
  }

  /** YRC（[行起點,行長](起點,長度,0)字(起點,長度,0)字…，毫秒、絕對時間）→ 我們的 KRC。開頭的 JSON 製作名單行會被略過。 */
  static yrcToKrc(yrc) {
    if (typeof yrc !== 'string' || !yrc) return null;
    const out = [];
    for (const raw of yrc.split(/\r?\n/)) {
      const head = raw.match(/^\[(\d+),(\d+)\]/);
      if (!head) continue;
      const words = [];
      const wordRe = /\((\d+),(\d+),-?\d+\)((?:(?!\(\d+,\d+,-?\d+\))[\s\S])*)/g;
      const body = raw.slice(head[0].length);
      let m;
      while ((m = wordRe.exec(body)) !== null) {
        words.push({ text: m[3], start: Number(m[1]), duration: Number(m[2]) });
      }
      const line = buildKrcLine(Number(head[1]), Number(head[2]), words);
      if (line) out.push(line);
    }
    return out.length ? out.join('\n') : null;
  }

  /** LyricsPlus（/v2/lyrics/get）：依序試鏡像，上次成功的排第一。 */
  static async searchLyricsPlus(artist, title, duration) {
    const cleanTitle = cleanQuery(title);
    const cleanArtist = cleanQuery(artist);
    if (!cleanTitle || !cleanArtist) return null;
    const servers = lyricsPlusLastWorking
      ? [lyricsPlusLastWorking, ...LYRICS_PLUS_SERVERS.filter((x) => x !== lyricsPlusLastWorking)]
      : [...LYRICS_PLUS_SERVERS];
    for (const base of servers) {
      try {
        const params = new URLSearchParams({ title: cleanTitle, artist: cleanArtist });
        if (duration > 0) params.set('duration', String(Math.round(duration)));
        const res = await fetchWithTimeout(`${base}/v2/lyrics/get?${params}`, {
          headers: { 'User-Agent': APP_USER_AGENT, Accept: 'application/json' },
        }, 10000);
        if (res.status === 404) return null; // 鏡像都查同一批來源，一台說沒有就是沒有
        if (!res.ok) continue;
        const data = await readProviderBody(res);
        const converted = this.lyricsPlusToLyrics(data && data.lyrics);
        if (!converted) continue;
        lyricsPlusLastWorking = base;
        return { ...converted, source: 'paxsenix' };
      } catch (e) {
        log.warn(`LyricsPlus ${base} 失敗: ${e.message}`);
      }
    }
    return null;
  }

  /** LyricsPlus 的 lyrics 陣列（毫秒、syllabus 逐字）→ 我們的 KRC；沒有逐字資料時退成一般 LRC。和聲（isBackground）不併進主行。 */
  static lyricsPlusToLyrics(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return null;
    const hasWords = lines.some((line) => Array.isArray(line.syllabus) && line.syllabus.some((w) => !w.isBackground && w.text));
    const out = [];
    for (const line of lines) {
      const start = Number(line.time);
      if (!Number.isFinite(start) || start < 0) continue;
      if (hasWords) {
        const words = (Array.isArray(line.syllabus) ? line.syllabus : [])
          .filter((w) => w && !w.isBackground && typeof w.text === 'string' && w.text)
          .map((w) => ({ text: w.text, start: Math.max(0, Math.round(Number(w.time) - start)), duration: Math.max(0, Math.round(Number(w.duration) || 0)) }));
        const text = typeof line.text === 'string' ? line.text : '';
        if (!words.length) {
          if (!text.trim()) continue;
          words.push({ text, start: 0, duration: Math.max(0, Math.round(Number(line.duration) || 0)) });
        }
        const last = words[words.length - 1];
        const lineDuration = Math.max(Math.round(Number(line.duration) || 0), last.start + last.duration);
        if (lineDuration <= 0) continue;
        out.push(`[${msToLrcTime(start)}]<${lineDuration}>` + words.map((w) => `${w.text}<${w.start},${w.duration}>`).join(''));
      } else if (typeof line.text === 'string' && line.text.trim()) {
        out.push(`[${msToLrcTime(start)}]${line.text}`);
      }
    }
    if (!out.length) return null;
    return { lyrics: out.join('\n'), type: hasWords ? 'krc' : 'lrc' };
  }

  /**
   * 增強 LRC（A2：「[00:01.00]<00:01.00>Hel<00:01.50>lo <00:02.00>」）→ KRC 逐字。
   * 最後一個字沒有結尾時間時，用下一行開頭（再不然給 500ms）。沒有任何一行帶逐字時間就回 null。
   */
  /** 拿掉 elrc 多人版行首的聲部標記（[00:01.00]v1: 歌詞 → [00:01.00]歌詞），其餘原樣保留。 */
  static stripElrcVoiceTags(text) {
    return String(text || '').replace(/^(\s*(?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)\s*v\d+:\s*/gim, '$1');
  }

  static enhancedLrcToKrc(text) {
    const TAG = /<(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)>/g;
    const rows = [];
    let hasWords = false;
    let expanded = false;
    let remaining = MAX_LYRICS_LENGTH;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const head = raw.match(/^\s*\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]/);
      if (!head) continue;
      const lineStart = parseTimestampToMs(head[1]);
      // 多人版行首的「v1:」「v2:」聲部標記不是歌詞
      const body = raw.slice(head[0].length).replace(/^\s*v\d+:\s*/i, '');
      const marks = [];
      let m;
      TAG.lastIndex = 0;
      while ((m = TAG.exec(body)) !== null) marks.push({ at: m.index, end: TAG.lastIndex, ms: parseTimestampToMs(m[1]) });
      // 混合檔裡的逐句副歌可用 [時間一][時間二]正文 共用一行。只展開沒有逐字標記的行，
      // 不猜有絕對字點的重唱時序；空行也是結束標記。額外複製的正文不超過歌詞長度上限。
      if (!marks.length && raw[head[0].length] === '[') {
        const stamp = /\[(\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?)\]/y;
        const starts = new Set([lineStart]);
        let end = 0;
        while ((m = stamp.exec(body))) {
          starts.add(parseTimestampToMs(m[1]));
          end = stamp.lastIndex;
        }
        const text = body.slice(end).replace(/^\s*v\d+:\s*/i, '').trim();
        const extra = (starts.size - 1) * text.length;
        if (end && extra <= remaining) {
          remaining -= extra;
          for (const ms of starts) rows.push({ lineStart: ms, words: text ? [{ text, ms }] : [] });
          expanded = true;
          continue;
        }
      }
      const words = [];
      if (marks.length) {
        const lead = body.slice(0, marks[0].at);
        if (lead.trim()) words.push({ text: lead, ms: lineStart });
        let pendingSpace = false;
        marks.forEach((mark, i) => {
          const wordText = body.slice(mark.end, i + 1 < marks.length ? marks[i + 1].at : body.length);
          const trimmed = wordText.trimStart();
          if (!trimmed) {
            if (wordText && words.length) pendingSpace = true;
            return;
          }
          // 只保留來源明寫的詞間空白；把前置／獨立空白接到前一詞尾，不讓空白成為新時碼。
          const previous = words[words.length - 1];
          if (previous && (pendingSpace || trimmed !== wordText) && !/\s$/.test(previous.text)) previous.text += ' ';
          pendingSpace = false;
          words.push({ text: trimmed, ms: mark.ms, endMs: i + 1 < marks.length ? marks[i + 1].ms : null });
        });
      } else if (body.trim()) {
        words.push({ text: body.trim(), ms: lineStart });
      }
      if (words.length > 1 || marks.length > 1) hasWords = true;
      rows.push({ lineStart, words });
    }
    if (!hasWords) return null;
    if (expanded) rows.sort((a, b) => a.lineStart - b.lineStart);
    const out = [];
    rows.forEach((row, index) => {
      if (!row.words.length) return;
      const nextStart = rows[index + 1] ? rows[index + 1].lineStart : null;
      const words = row.words.map((w, i) => {
        const next = row.words[i + 1];
        let end = w.endMs != null ? w.endMs : (next ? next.ms : null);
        if (end == null || end < w.ms) end = nextStart != null && nextStart > w.ms ? nextStart : w.ms + 500;
        return { text: w.text, start: w.ms, duration: Math.max(0, end - w.ms) };
      });
      // 字與字之間的空白黏在前一個字的結尾（跟 ttml-parser 同一套約定），行尾空白拿掉
      words[words.length - 1].text = words[words.length - 1].text.replace(/\s+$/, '');
      words.forEach((w) => { w.text = w.text.replace(/^\s+/, ''); });
      const krcLine = buildKrcLine(row.lineStart, 0, words.filter((w) => w.text));
      if (krcLine) out.push(krcLine);
    });
    return out.length ? out.join('\n') : null;
  }

  static paxsenixContentToKrc(content) {
    if (!Array.isArray(content) || content.length === 0) return null;

    const lines = [];
    for (const line of content) {
      if (line.timestamp == null) continue;

      const lineStartMs = line.timestamp;
      const lineDurationMs = line.duration || (line.endtime ? line.endtime - line.timestamp : 0);
      if (lineDurationMs <= 0) continue;

      const words = [];
      let fullText = '';

      if (Array.isArray(line.text)) {
        for (const word of line.text) {
          if (!word.text) continue;
          fullText += word.text;
          words.push({
            text: word.text,
            start: Math.max(0, word.timestamp - lineStartMs),
            duration: Math.max(0, word.duration || 0),
          });
        }
      }

      if (fullText.trim() && words.length > 0) {
        const timeTag = msToLrcTime(lineStartMs);
        let krcLine = `[${timeTag}]<${lineDurationMs}>`;
        for (const word of words) {
          krcLine += `${word.text}<${word.start},${word.duration}>`;
        }
        lines.push(krcLine);
      }
    }

    return lines.length > 0 ? lines.join('\n') : null;
  }

  /**
   * 把一份 LRC 翻譯接在逐字 KRC 後面：每行翻譯寫成「[時間]譯文」的純文字行（沒有 <長度>，
   * parseKrc 不會把它當成要唱的那一行），parseKrc 再依時間收進對應那一行的 translation 欄位。
   * 「//」是來源用來表示「這行沒有翻譯」的佔位，跟空行一起略過。
   */
  static appendTranslationLines(krc, translationLrc) {
    if (typeof krc !== 'string' || !krc || typeof translationLrc !== 'string') return krc;
    const extra = [];
    for (const raw of translationLrc.split(/\r?\n/)) {
      const m = raw.match(/^\[(\d{2}:\d{2}\.\d{2,3})\](.*)$/);
      if (!m) continue;
      const text = m[2].trim();
      if (!text || text === '//') continue;
      extra.push(`[${m[1]}]${text.replace(/</g, '＜')}`);
    }
    return extra.length ? `${krc}\n${extra.join('\n')}` : krc;
  }

  /**
   * 雙語 LRC 的慣例是「原文一行、同一個時間戳再一行譯文」。顯示端以時間決定目前唱到哪一行，
   * 兩行同時間時第二行會立刻取代第一行——結果畫面上只看得到譯文、原文一閃而過。
   * 這裡把同時間、緊接在後的那一行收進前一行的 translation 欄位，原文才是要唱的那一行。
   */
  static foldTranslationLines(lines) {
    if (!Array.isArray(lines) || lines.length < 2) return lines;
    // 同一時間戳的兩行不一定是「原文＋翻譯」：合唱歌詞常是「男：」獨占一行、下一行才是歌詞
    // （兩行同一個時間）。併成翻譯的話，真正的歌詞會變成看不到的翻譯、畫面只剩「男：」，
    // 聲部標記也認不出來。（男女同一秒各唱一句的情況維持併行：顯示端一個時間點只能顯示一行，
    // 拆成兩行反而會讓第一句永遠被跳過。）
    const isSingerPair = (prevText) => {
      const prevTag = parseSingerPrefix(prevText);
      return !!(prevTag && prevTag.rest === '');
    };
    const squash = (value) => String(value || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
    const latinOnly = (value) => /\p{L}/u.test(value) && !/[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(value);
    const out = [];
    for (const line of lines) {
      const prev = out[out.length - 1];
      const sameTime = prev && line && typeof line.time === 'number' && line.time === prev.time
        && typeof line.text === 'string' && line.text.trim() && !isSingerPair(prev.text);
      if (sameTime && !prev.translation) {
        // 同一句重複貼兩次（社群 LRC 常見）：不是翻譯，丟掉，不然跟唱視圖會把同一句顯示兩遍。
        if (squash(line.text) !== squash(prev.text)) prev.translation = line.text;
        continue;
      }
      if (sameTime) {
        // 「原文／羅馬拼音／翻譯」三行同一時間：第二行是羅馬拼音（原文不是拉丁字母）時，改用
        // 第三行當翻譯（拼音本程式會自己產生）。不能把翻譯推成獨立一行——顯示端一個時間點只
        // 顯示一行，原文會被翻譯擠掉。其餘第三行維持原本「保留成獨立一行」的行為。
        if (latinOnly(prev.translation) && !latinOnly(prev.text) && !latinOnly(line.text)
          && squash(line.text) !== squash(prev.text)) {
          prev.translation = line.text;
          continue;
        }
        if (squash(line.text) === squash(prev.text) || squash(line.text) === squash(prev.translation)) continue;
      }
      out.push(line);
    }
    if (lines._lrcOffset !== undefined) out._lrcOffset = lines._lrcOffset;
    return out;
  }

  /**
   * 來源只回了「純音樂／暫無歌詞」佔位文字：原文裡有這種提示行，而且清洗後一行正文都不剩。
   * 兩個條件都要成立，解析不出來的怪格式不會被誤判成佔位文字。
   */
  static isNoLyricsPlaceholder(raw, type) {
    const rawTexts = String(raw || '').split(/\r?\n/)
      .map((line) => line.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim())
      .filter(Boolean);
    if (!rawTexts.some((text) => NO_LYRICS_RE.test(text))) return false;
    // 網易雲常在佔位文字前面掛「作词 : 无／作曲 : 某人」，行數太少清洗不會砍，名單行也不算正文
    return !this.parseByType(raw, type).some((line, index) => {
      const text = String((line && line.text) || '').trim();
      return text && !NO_LYRICS_RE.test(text) && !isCreditLine(line, index);
    });
  }

  /** 真的歌詞至少要有幾行有字；只有一兩行的多半是來源的佔位文字（例如「酷狗音乐 就是歌多」「纯音乐，请欣赏」）。 */
  static hasEnoughLyricLines(lines) {
    if (!Array.isArray(lines)) return false;
    return lines.filter((line) => line && typeof line.text === 'string' && line.text.trim()).length >= 3;
  }

  static mergeBilingualLrc(original, translation) {
    const origLines = original.split('\n');
    const transMap = new Map();
    // 用毫秒對，不用時間字串對：網易雲／QQ 的原文跟譯文常一個寫 [00:12.34]、一個寫 [00:12.340]，
    // 字串比對整首都對不上，譯文全部消失。
    const key = (stamp) => Math.round(parseTimestampToMs(stamp) / 10);

    translation.split('\n').forEach((line) => {
      const match = line.match(/^\[(\d{2}:\d{2}\.\d{2,3})\](.*)/);
      if (match && match[2].trim() && match[2].trim() !== '//') transMap.set(key(match[1]), match[2].trim());
    });

    return origLines.map((line) => {
      const match = line.match(/^\[(\d{2}:\d{2}\.\d{2,3})\](.*)/);
      const text = match && transMap.get(key(match[1]));
      if (text && match[2].trim()) {
        return `${line}\n[${match[1]}]${text}`;
      }
      return line;
    }).join('\n');
  }

  /**
   * 依歌詞格式把原始文字解析成行：krc 走逐字、srt／vtt／txt 走自動偵測（它們沒有 [mm:ss] 標籤，
   * 交給 parseLrc 只會得到空陣列），其餘當 LRC。給「手上只有原始歌詞、沒有 parsedLyrics」的補救路徑用。
   */
  /**
   * 匯入（上傳檔案／貼上）的逐字歌詞統一轉成內部 KRC 格式，讓它保留逐字時間，而不是被當成 LRC：
   * - 酷狗原始 .krc 檔（krc1/krc2 加密）
   * - 已解密的酷狗 KRC 文字（[1200,3000]<0,300,0>字 或舊版 XML）
   * - 內部 KRC 格式（[00:01.20]<1800>字<0,300>…，前面有沒有 [ti:] 這類資訊都可以）
   * - 增強 LRC（每個字前面有 <mm:ss.xx>）
   * 都不是逐字格式時回傳 null，交給 autoParseLyrics 照舊處理 LRC／SRT／VTT／純文字。
   * @param {string} text 已解碼的文字
   * @param {Buffer} [buffer] 上傳檔案的原始位元組（判斷加密 .krc 用）
   * @returns {{ content: string, type: 'krc', offset: number, lines: Array } | { error: string } | null}
   */
  static normalizeImportedLyrics(text, buffer) {
    const asKrc = (content, offset = 0) => {
      const lines = content ? this.parseKrc(content) : [];
      return lines.length ? { content, type: 'krc', offset, lines } : null;
    };
    if (Buffer.isBuffer(buffer) && buffer.length >= 4) {
      const header = buffer.toString('ascii', 0, 4);
      if (header === 'krc1' || header === 'krc2') return asKrc(krcDecode(buffer)) || { error: 'KRC_DECODE_FAILED' };
    }
    const source = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!source.trim()) return null;
    if (new RegExp(`^\\s*\\[${LRC_TIMESTAMP_SOURCE}\\]<\\d+>`, 'm').test(source)) return asKrc(source);
    if (/^\s*\[\d+,\d+\]/m.test(source) || /<line\s+start="\d+"\s+duration="\d+">/.test(source)) return asKrc(krcTextToKrc(source));
    if (new RegExp(`^\\s*\\[${LRC_TIMESTAMP_SOURCE}\\][^\\n]*<\\d{1,3}:\\d{2}(?:[.:]\\d{1,3})?>`, 'm').test(source)) {
      const offsetMatch = source.match(/^\[offset:\s*([+-]?\d+)\s*\]/mi);
      return asKrc(this.enhancedLrcToKrc(source), offsetMatch ? parseInt(offsetMatch[1], 10) : 0);
    }
    return null;
  }

  static parseByType(raw, type) {
    if (!raw) return [];
    if (type === 'krc') return this.parseKrc(raw);
    // 字幕格式一樣要解 HTML entity（SRT 的 &amp; 原樣顯示），跟 LRC／KRC 路徑一致。
    if (type === 'srt' || type === 'vtt' || type === 'txt') return autoParseLyrics(raw).lines.map((line) => ({ ...line, text: he.decode(String(line.text || '')) }));
    return this.parseLrc(raw);
  }

  static parseLrc(lrcText) {
    const { lines, offset } = parseLrc(lrcText);
    let decoded = lines.map(p => ({ ...p, text: he.decode(p.text) }));
    decoded = annotateSingerParts(stripCreditLines(this.foldTranslationLines(decoded)));
    // Store offset for this track (caller should check and apply)
    if (offset && offset !== 0 && decoded._lrcOffset === undefined) {
      decoded._lrcOffset = offset;
    }
    return decoded;
  }

  static parseKrc(krcText) {
    if (!krcText) return [];

    const lines = krcText.split('\n');
    const parsed = [];
    const bareSingerCodes = hasBareSingerCodes(lines);
    // appendTranslationLines 接在後面的「[時間]譯文」純文字行
    const translations = [];

    for (const line of lines) {
      const lineMatch = line.match(new RegExp(`^\\[(${LRC_TIMESTAMP_SOURCE})\\]<(\\d+)>`));
      if (!lineMatch) {
        const plain = line.match(new RegExp(`^\\[(${LRC_TIMESTAMP_SOURCE})\\]([^<].*)$`));
        if (plain && plain[2].trim()) translations.push({ time: parseTimestampToMs(plain[1]), text: he.decode(plain[2].trim()) });
        continue;
      }

      const lineTime = parseTimestampToMs(lineMatch[1]);
      const lineDuration = parseInt(lineMatch[2], 10);
      let remaining = line.substring(line.indexOf('>') + 1);

      // ttml-parser 對含 <ttm:agent> 的逐字歌詞，會在行首時間標記後夾一段 代號
      // （a/b/c/d 或 both）標示聲部。這裡剝掉並轉成結構化 line.singer。
      let lineSinger = null;
      const singerMark = remaining.match(/^([a-d]|both)/);
      if (singerMark) {
        lineSinger = singerMark[1];
        remaining = remaining.slice(singerMark[0].length);
      } else if (bareSingerCodes) {
        const bare = remaining.match(BARE_SINGER_CODE_RE);
        if (bare) {
          lineSinger = bare[1];
          remaining = remaining.slice(bare[1].length);
        }
      }

      const words = [];
      const wordRegex = /([^<]+)(?:<(\d+),(\d+)>)/g;
      let wordMatch;
      let fullText = '';

      // 酷狗的英文逐字把詞間空白做成獨立一格（`I'll<0,490> <490,0>wish<490,460>`）。以前整格丟掉，
      // 整句就黏成「I'llwishto…」（回報 #33）。夾在兩個詞中間的空白接到前一個詞尾，跟 QQ／網易雲
      // 「詞尾自帶空白」同一種形狀——各模板、練唱、羅馬化都已經認得這種形狀；行首、行尾的空白仍丟掉。
      let pendingSpace = '';
      while ((wordMatch = wordRegex.exec(remaining)) !== null) {
        let wordText = he.decode(wordMatch[1]);
        if (!wordText.trim()) {
          if (words.length > 0) pendingSpace = wordText.replace(/[ \t]+/g, ' ');
          continue;
        }
        if (pendingSpace) {
          const prev = words[words.length - 1];
          if (!/\s$/.test(prev.text) && !/^\s/.test(wordText)) {
            prev.text += pendingSpace;
            fullText += pendingSpace;
          }
          pendingSpace = '';
        }
        fullText += wordText;
        words.push({
          text: wordText,
          start: parseInt(wordMatch[2], 10),
          duration: parseInt(wordMatch[3], 10),
          phonetic: '',
        });
      }

      if (words.length > 0) {
        const entry = { time: lineTime, duration: lineDuration, text: fullText, words, phonetic: '' };
        // TTML ttm:agent 只有代號、沒有聲部字 → 只設 singer（供上色），不設 singerLabel
        // （不標「男：/女：」）。明確寫了聲部字的歌走文字前綴那條，由 annotateSingerParts 設 label。
        if (lineSinger) entry.singer = lineSinger;
        parsed.push(entry);
      }
    }

    parsed.sort((a, b) => a.time - b.time);
    // 翻譯的時間戳只到百分之一秒，逐字行的起點是毫秒：取 20ms 內最近的一行
    for (const tr of translations) {
      let best = null;
      for (const entry of parsed) {
        const gap = Math.abs(entry.time - tr.time);
        if (gap <= 20 && (!best || gap < best.gap)) best = { entry, gap };
      }
      if (best && !best.entry.translation) { best.entry.translation = tr.text; tr.used = true; }
    }
    // 第二輪：譯文是對著「逐句版」的時間做的（網易雲只有 tlyric、沒有 ytlrc 時），跟逐字行起點常差
    // 一兩百毫秒，20ms 對不上整首就沒有翻譯。剩下的譯文接到「離它最近的那一行」，最多差 700ms，
    // 而且那一行還沒有譯文。
    // 譯文裡的製作資訊（「作詞：x」）不參加；同一行有好幾句候選時，最近的那句先拿。
    const pairs = [];
    for (const tr of translations) {
      if (tr.used || isCreditLine({ text: tr.text }, 0)) continue;
      let nearest = null;
      for (const entry of parsed) {
        const gap = Math.abs(entry.time - tr.time);
        if (!nearest || gap < nearest.gap) nearest = { entry, gap };
      }
      if (nearest && nearest.gap <= 700 && nearest.entry.text !== tr.text) pairs.push({ tr, ...nearest });
    }
    pairs.sort((a, b) => a.gap - b.gap);
    for (const pair of pairs) {
      if (!pair.entry.translation) pair.entry.translation = pair.tr.text;
    }
    // 只採信 KRC 內的明示聲部。舊裸碼來自推測；若還有文字前綴，保留原本的判讀順序。
    const keepSingerReplies = !bareSingerCodes && parsed.some((l) => l.singer)
      && !parsed.some((l) => /[:：]/.test(l.text) && parseSingerPrefix(normalizeText(l.text)));
    return annotateSingerParts(stripCreditLines(parsed, { keepSingerReplies }));
  }

  static clearCache() {
    lyricsCache.clear();
    briefMemo.clear();
    pickerMemo.clear();
    pendingSearches.clear();
    cacheGeneration += 1;
  }

  static getProviderHealth() {
    return providerHealth.snapshot(LYRICS_SOURCE_PRIORITY);
  }

  static resetProviderHealth() {
    providerHealth.reset();
  }
}

module.exports = { LyricsEngine, setIo, LYRICS_SOURCE_PRIORITY, cacheEntryIsFresh, DURATION_TOLERANCE, lyricTitleVariants, restoreCachedLyricsEntries, lrcredClient };
