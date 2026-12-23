'use strict';

/**
 * 歌詞偏移社群回饋 — 跟 usage-telemetry.js 是刻意分開的兩個系統，不要合併。
 *
 * usage-telemetry 對使用者的承諾是「不記錄看了什麼」；這裡的整個目的剛好相反——記住
 * 「這支 YouTube 影片需要多少毫秒的歌詞校正」，換取下次匯入同一支影片時能拿到別人
 * 已經校正過的建議值。兩者必須各自獨立的開關、各自的本機密鑰、各自的狀態檔，使用者
 * 關掉其中一個不該影響另一個。
 *
 * 2026-08-16 改為預設開啟（opt-out，跟 usage-telemetry 同一個預設極性），使用者可隨時
 * 在設定內關閉；同意本版 EULA＝取得揭露後的同意（見 EULA.txt 條款七之 8）。
 *
 * enabled 這一個開關同時控制「送出我的校正」跟「讀取社群建議值」兩個方向——不要拆成
 * 兩個開關，那樣「關掉分享」卻仍偷偷讀取的行為，違反 install-id.js 訂下的「使用者沒
 * 主動觸發就不連外」原則。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');
const config = require('../utils/load-config');
const { dataDir } = require('../utils/app-paths');
const { APP_VERSION, appUserAgent } = require('../utils/app-version');
const eulaStore = require('./eula-store');
const { createLogger } = require('../utils/logger');


const STATE_SCHEMA_VERSION = 1;
const TIMEOUT_MS = 3500;
const UNREADABLE_STATE = Object.freeze({ enabled: false });
// 標準 YouTube 影片 ID 形狀；同時也是「這個 trackId 值得送出去」的過濾條件——
// 本機上傳的歌曲 track.id 是檔名，幾乎不可能剛好符合這個形狀。
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
// 歌詞來源類別：同一支影片，不同來源（尤其逐字 vs 逐句）的時間軸可能差一點，偏移要分開記票。
// 只送「來源:krc|lrc」這種固定代號，不送任何歌詞內容；本機貼上的歌詞（manual）不送。
const LYRICS_KEY_SOURCES = new Set(['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'lrclib', 'netease']);

/** 由 track 的 lyricsSource／lyricsType 算出要送的歌詞來源類別；不明或手動歌詞回 null。 */
function lyricsKeyFor(track) {
  if (!track || !LYRICS_KEY_SOURCES.has(track.lyricsSource)) return null;
  return `${track.lyricsSource}:${track.lyricsType === 'krc' ? 'krc' : 'lrc'}`;
}

function isValidLyricsKey(value) {
  if (typeof value !== 'string') return false;
  const [source, type] = value.split(':');
  return LYRICS_KEY_SOURCES.has(source) && (type === 'krc' || type === 'lrc') && value.split(':').length === 2;
}

function atomicWrite(fsImpl, filename, value) {
  fsImpl.mkdirSync(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.tmp-${process.pid}-${Date.now()}`;
  try {
    fsImpl.writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf8');
    fsImpl.renameSync(temporary, filename);
  } finally {
    try { if (fsImpl.existsSync(temporary)) fsImpl.unlinkSync(temporary); } catch (_) { /* best effort */ }
  }
}

// 跟 usage-telemetry.js 的同名函式刻意保持算法一致（同一套輪替代碼設計），但兩邊
// 各自用各自的 localSecret，衍生出的 id 不會相同、也無法互相關聯。
function utcPeriods(now) {
  const day = now.toISOString().slice(0, 10);
  const first = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const elapsedDays = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - first.getTime()) / 86400000);
  const daysBeforeFirstMonday = (first.getUTCDay() + 6) % 7;
  const weekNumber = Math.floor((elapsedDays + daysBeforeFirstMonday) / 7);
  return {
    day,
    week: `${now.getUTCFullYear()}-W${String(weekNumber).padStart(2, '0')}`,
    month: day.slice(0, 7),
  };
}

function deriveId(secret, scope, period) {
  return crypto.createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(`elitesand-lyric-offset:${scope}:${period}`, 'utf8')
    .digest('base64url');
}

function validEndpoint(endpoint) {
  if (endpoint.startsWith('https://')) return true;
  return /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(endpoint);
}

function isSyncableVideoId(videoId) {
  return typeof videoId === 'string' && VIDEO_ID_PATTERN.test(videoId);
}

function createLyricOffsetSync(options = {}) {
  const dependencies = {
    config: options.config || config,
    dataDir: options.dataDir || dataDir,
    fs: options.fs || fs,
    fetch: options.fetch || fetch,
    now: options.now || (() => new Date()),
    randomBytes: options.randomBytes || crypto.randomBytes,
    appVersion: options.appVersion || APP_VERSION,
    userAgent: options.userAgent || appUserAgent('lyric-offset-sync'),
    // fail-closed，理由同 usage-telemetry.js：`!required` 會把「讀不到 EULA.txt」
    // 誤判成已同意，而這條通道送的是 YouTube 影片 ID，絕不能在無同意時外送。
    eulaAccepted: options.eulaAccepted || (() => eulaStore.isAccepted()),
    log: options.log || createLogger('LyricOffsetSync'),
  };
  const stateFile = path.join(dependencies.dataDir, 'lyric-offset-sync.json');
  let stateCache = null;
  let stateReadFailed = false;

  function newSecret() {
    return dependencies.randomBytes(32).toString('hex');
  }

  function defaultState() {
    return {
      schemaVersion: STATE_SCHEMA_VERSION,
      // `!== false`：跟 usage-telemetry 同一個極性，預設開（opt-out）。使用者的 config.js
      // 要明確寫 false 才會預設關閉。
      enabled: dependencies.config.lyricOffsetSyncEnabled !== false,
      localSecret: null,
      // 只做一次：把「這個功能存在以前」使用者已經在本機存下的偏移記錄回補到社群。
      // 之後新產生的調整一律走 offset:adjust/offset:set 的即時 debounce 送出，不再靠這個。
      backfillDone: false,
    };
  }

  function loadState(retryRead = false) {
    if (stateCache) return stateCache;
    if (stateReadFailed && !retryRead) return UNREADABLE_STATE;

    let raw;
    try {
      raw = dependencies.fs.readFileSync(stateFile, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        // A read error cannot tell us whether the user opted out. Keep the file
        // and pause sharing; only a fresh settings read rechecks the disk.
        if (!stateReadFailed) dependencies.log.warn('無法讀取歌詞偏移分享設定，暫停收送資料');
        stateReadFailed = true;
        return UNREADABLE_STATE;
      }
    }
    stateReadFailed = false;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.schemaVersion !== STATE_SCHEMA_VERSION || typeof parsed.enabled !== 'boolean') {
        throw new Error('unsupported state');
      }
      stateCache = {
        schemaVersion: STATE_SCHEMA_VERSION,
        enabled: parsed.enabled,
        localSecret: parsed.enabled
          ? (/^[a-f0-9]{64}$/.test(parsed.localSecret || '') ? parsed.localSecret : newSecret())
          : null,
        backfillDone: parsed.backfillDone === true,
      };
    } catch (_) {
      stateCache = defaultState();
      atomicWrite(dependencies.fs, stateFile, stateCache);
    }
    return stateCache;
  }

  function saveState() {
    atomicWrite(dependencies.fs, stateFile, loadState());
  }

  function endpoint() {
    return String(dependencies.config.lyricOffsetEndpoint || '').trim();
  }

  function isAvailable() {
    return validEndpoint(endpoint());
  }

  function getSettings() {
    const state = loadState(true);
    if (state === UNREADABLE_STATE) {
      return { enabled: false, available: false, eulaAccepted: dependencies.eulaAccepted(), settingsReadFailed: true };
    }
    return {
      enabled: state.enabled,
      available: isAvailable(),
      eulaAccepted: dependencies.eulaAccepted(),
    };
  }

  function setEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new TypeError('enabled must be boolean');
    const state = loadState();
    if (state === UNREADABLE_STATE) throw new Error('無法讀取目前的歌詞偏移分享設定');
    state.enabled = enabled;
    if (enabled && !/^[a-f0-9]{64}$/.test(state.localSecret || '')) state.localSecret = newSecret();
    if (!enabled) state.localSecret = null;
    saveState();
    return getSettings();
  }

  function ensureSecret(state) {
    if (!/^[a-f0-9]{64}$/.test(state.localSecret || '')) {
      state.localSecret = newSecret();
      saveState();
    }
    return state.localSecret;
  }

  /** 開關關閉、EULA 未同意、端點未設定，任一條件不滿足就整個功能靜默不連外。 */
  function canUseNetwork() {
    const state = loadState();
    return state.enabled && dependencies.eulaAccepted() && isAvailable();
  }

  async function submitOffset({ videoId, offsetMs, lyricsKey }) {
    if (!isSyncableVideoId(videoId)) return { skipped: true };
    if (typeof offsetMs !== 'number' || !Number.isInteger(offsetMs)) return { skipped: true };
    if (!canUseNetwork()) return { skipped: true };
    const state = loadState();
    const secret = ensureSecret(state);
    const periods = utcPeriods(dependencies.now());
    const payload = {
      schemaVersion: 1,
      videoId,
      offsetMs,
      appVersion: dependencies.appVersion,
      dailyId: deriveId(secret, 'day', periods.day),
      monthlyId: deriveId(secret, 'month', periods.month),
    };
    if (isValidLyricsKey(lyricsKey)) payload.lyricsKey = lyricsKey;
    const body = JSON.stringify(payload);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await dependencies.fetch(endpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': dependencies.userAgent,
        },
        body,
        signal: controller.signal,
      });
      if (!response.ok) dependencies.log.warn(`歌詞偏移回饋遭拒絕（HTTP ${response.status}）`);
      return { ok: response.ok, status: response.status };
    } catch (error) {
      dependencies.log.warn(`歌詞偏移回饋傳送失敗：${error.name === 'AbortError' ? '逾時' : error.message}`);
      return { ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  /** @returns {Promise<{ suggestedOffsetMs: number|null, sampleCount: number }|null>} 失敗或未啟用時回 null，呼叫端不應把 null 當「建議值為 0」。 */
  async function getSuggestedOffset(videoId, lyricsKey = null) {
    if (!isSyncableVideoId(videoId)) return null;
    if (!canUseNetwork()) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const keyQuery = isValidLyricsKey(lyricsKey) ? `&lyricsKey=${encodeURIComponent(lyricsKey)}` : '';
      const response = await dependencies.fetch(`${endpoint()}?videoId=${encodeURIComponent(videoId)}${keyQuery}`, {
        method: 'GET',
        headers: { 'User-Agent': dependencies.userAgent },
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const data = await response.json().catch(() => null);
      if (!data || typeof data.sampleCount !== 'number') return null;
      const suggestedOffsetMs = typeof data.suggestedOffsetMs === 'number' && Number.isFinite(data.suggestedOffsetMs)
        ? data.suggestedOffsetMs
        : null;
      return { suggestedOffsetMs, sampleCount: data.sampleCount };
    } catch (error) {
      dependencies.log.warn(`歌詞偏移建議值查詢失敗：${error.name === 'AbortError' ? '逾時' : error.message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 一次性回補：把這個功能上線前，使用者早就在本機存下的偏移記錄（`server/state/app-state.js`
   * 的 trackOffsets，序列化在 state.json 裡）補送一次。只會真的執行一次——不管當下有沒有
   * 送成功都會立刻標記 backfillDone，避免功能關閉/端點暫時不可用時每次啟動都重跑一輪。
   * 呼叫端（EULA 同意端點）應該 fire-and-forget，不等待這個 function 完成再回應。
   */
  async function backfillFromExistingOffsets(offsets) {
    const state = loadState();
    if (state === UNREADABLE_STATE || state.backfillDone) return { skipped: true };
    state.backfillDone = true;
    saveState();
    if (!canUseNetwork()) return { skipped: true };

    const entries = Object.entries(offsets || {})
      .filter(([videoId, offsetMs]) => isSyncableVideoId(videoId) && typeof offsetMs === 'number' && Number.isInteger(offsetMs))
      .slice(0, 500);
    let sent = 0;
    for (const [videoId, offsetMs] of entries) {
      const result = await submitOffset({ videoId, offsetMs });
      if (result && result.ok) sent += 1;
      // 不必快，這是一次性的背景工作；小間隔純粹是不要一次對 Worker 開一串連發請求。
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    dependencies.log.info(`歌詞偏移回饋：一次性回補既有記錄 ${sent}/${entries.length} 筆已送出`);
    return { sent, total: entries.length };
  }

  return {
    getSettings, setEnabled, submitOffset, getSuggestedOffset, isSyncableVideoId, backfillFromExistingOffsets,
  };
}

const singleton = createLyricOffsetSync();
module.exports = Object.assign(singleton, {
  createLyricOffsetSync, utcPeriods, deriveId, validEndpoint, isSyncableVideoId, lyricsKeyFor, isValidLyricsKey,
});
