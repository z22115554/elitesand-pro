'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fetch = require('node-fetch');
const config = require('../utils/load-config');
const { dataDir } = require('../utils/app-paths');
const { APP_VERSION, appUserAgent } = require('../utils/app-version');
const eulaStore = require('./eula-store');
const fields = require('./telemetry-fields');
const { createLogger } = require('../utils/logger');

// 本機 state 的 schema 版本刻意維持 1：一旦改動，loadState() 會走 defaultState()
// 重新產生 localSecret，既有使用者的輪替代碼會整組改變、在接收端看起來像新裝置，
// DAU/MAU 連續性會斷一段。日彙總所需的欄位改用「可選欄位」向後相容地加上去。
const STATE_SCHEMA_VERSION = 1;
const TIMEOUT_MS = 3500;
// 未關帳的當日彙總最多每 30 分鐘補送一次（接收端是覆蓋寫入，重送安全）。
// 用惰性檢查而非計時器，才不必碰 Electron 生命週期。
const OPEN_BUCKET_FLUSH_MS = 30 * 60 * 1000;
const DAILY_PAYLOAD_SCHEMA_VERSION = 2;
// 日彙總的欄位要到這一版 EULA 才被揭露。使用者同意的版本低於此值時，
// record()／flushPending() 一律空轉——「還沒揭露就不可能被蒐集」因此是
// 程式層的保證，而不是靠流程紀律。改欄位登錄表時記得同步這個版本。
// 1.6.0：§7.9 首次揭露。1.8.0：§7.9(f) 增列「是否曾在同一後端重試」布林（ai.retried）。
// 之後新增的欄位不再推高這個整體門檻，而是在 telemetry-fields.js 的 KEY_DISCLOSED_SINCE
// 各自登記揭露版本（2.1.0：§7.9(g) 練唱分數分布；2.4.0：§7.9(b)(e) 擴充與 (i)～(l)），
// 舊欄位不受新版 EULA 是否同意影響。
const DAILY_DISCLOSED_EULA_VERSION = '1.8.0';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 只比較點分數字，非數字段落一律視為 0（EULA 版本行的格式是 x.y.z） */
function versionAtLeast(actual, required) {
  if (typeof actual !== 'string') return false;
  const left = actual.split('.');
  const right = required.split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const a = Number.parseInt(left[i], 10) || 0;
    const b = Number.parseInt(right[i], 10) || 0;
    if (a !== b) return a > b;
  }
  return true;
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

function periodsForDay(day) {
  return utcPeriods(new Date(`${day}T00:00:00.000Z`));
}

function deriveId(secret, scope, period) {
  return crypto.createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(`elitesand-usage:${scope}:${period}`, 'utf8')
    .digest('base64url');
}


/**
 * 待送彙總的清洗。磁碟上的檔案是可被使用者或其他程式改寫的，因此載入時就要
 * 過一次白名單——不能等到送出前才驗，否則一個被竄改的 state 就能讓程式送出
 * EULA 沒有寫到的欄位。
 */
function sanitizePending(value, fieldsImpl) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const cleaned = {};
  for (const [bucketKey, bucket] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}#[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$/.test(bucketKey)) continue;
    if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
    const counters = {};
    for (const [key, amount] of Object.entries(bucket.counters || {})) {
      if (!fieldsImpl.isAllowedKey(key)) continue;
      const n = Math.floor(Number(amount));
      if (!Number.isFinite(n) || n <= 0) continue;
      counters[key] = Math.min(n, fieldsImpl.MAX_COUNTER_VALUE);
    }
    if (!Object.keys(counters).length) continue;
    cleaned[bucketKey] = {
      counters,
      sentAt: typeof bucket.sentAt === 'number' && Number.isFinite(bucket.sentAt) ? bucket.sentAt : 0,
    };
  }
  return cleaned;
}

/**
 * Electron 殼算好的顯示卡分類（'nvidia:ge8g' 這種格式）。兩段都必須是白名單裡的值，
 * 任何其他內容（包括型號字串）一律當成不知道。Apple Silicon 的 Mac 沒有獨立顯示卡，
 * 廠牌可以直接判斷；記憶體是共用的，記 unknown。
 */
function parseGpuClass(value, platform, arch) {
  const match = /^([a-z]+):([a-z0-9.-]+)$/.exec(typeof value === 'string' ? value : '');
  if (match && fields.GPU_VENDORS.includes(match[1]) && fields.VRAM_BUCKETS.includes(match[2])) {
    return { vendor: match[1], vram: match[2] };
  }
  if (platform === 'darwin' && arch === 'arm64') return { vendor: 'apple', vram: 'unknown' };
  return { vendor: 'unknown', vram: 'unknown' };
}

function validEndpoint(endpoint) {
  if (endpoint.startsWith('https://')) return true;
  return /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(endpoint);
}

function createUsageTelemetry(options = {}) {
  const dependencies = {
    config: options.config || config,
    dataDir: options.dataDir || dataDir,
    fs: options.fs || fs,
    fetch: options.fetch || fetch,
    now: options.now || (() => new Date()),
    randomBytes: options.randomBytes || crypto.randomBytes,
    appVersion: options.appVersion || APP_VERSION,
    userAgent: options.userAgent || appUserAgent('anonymous-usage'),
    // fail-closed：讀不到 EULA.txt 時 getStatus().required 也是 false，用 `!required`
    // 會把「缺檔」當成「已同意」，在使用者從未看過條款的情況下開始連外。
    eulaAccepted: options.eulaAccepted || (() => eulaStore.isAccepted()),
    eulaAcceptedVersion: options.eulaAcceptedVersion || (() => eulaStore.getStatus().acceptedVersion),
    log: options.log || createLogger('UsageTelemetry'),
    // 首次使用日沒有記錄時（舊版升級上來的使用者）用資料夾建立時間當起點，
    // 否則每個既有使用者在升級當天都會被算成「第 0 天」。只取到日，不送出。
    firstSeenSeedMs: options.firstSeenSeedMs || (() => fs.statSync(options.dataDir || dataDir).birthtimeMs),
  };
  const stateFile = path.join(dependencies.dataDir, 'usage-telemetry.json');
  let stateCache = null;
  let startupSent = false;
  // 啟動時才知道、之後就再也拿不到的結果（上次是否正常關閉、上一輪更新的結果標記）。
  // EULA 改版後第一次啟動時，這些在使用者按下同意之前就已經讀完了；統計開著、只差
  // 同意的話先留在記憶體，使用者這次同意後（start() 會被呼叫）才補記。不寫磁碟，
  // 沒同意就隨程式結束丟掉。
  let deferredUntilConsent = [];
  const MAX_DEFERRED = 8;

  function recordAtStartup(fn) {
    const state = loadState();
    if (state.enabled && isAvailable() && !dependencies.eulaAccepted()) {
      if (deferredUntilConsent.length < MAX_DEFERRED) deferredUntilConsent.push(fn);
      return false;
    }
    return fn();
  }

  function newSecret() {
    return dependencies.randomBytes(32).toString('hex');
  }

  function defaultState(enabled = dependencies.config.anonymousUsageEnabled !== false) {
    return {
      schemaVersion: STATE_SCHEMA_VERSION,
      enabled,
      localSecret: enabled ? newSecret() : null,
      coreUseAttemptDay: null,
      firstSeenDay: null,
      pending: {},
    };
  }

  function loadState() {
    if (stateCache) return stateCache;
    try {
      const parsed = JSON.parse(dependencies.fs.readFileSync(stateFile, 'utf8'));
      if (!parsed || parsed.schemaVersion !== STATE_SCHEMA_VERSION || typeof parsed.enabled !== 'boolean') {
        throw new Error('unsupported state');
      }
      stateCache = {
        schemaVersion: STATE_SCHEMA_VERSION,
        enabled: parsed.enabled,
        localSecret: parsed.enabled
          ? (/^[a-f0-9]{64}$/.test(parsed.localSecret || '') ? parsed.localSecret : newSecret())
          : null,
        coreUseAttemptDay: typeof parsed.coreUseAttemptDay === 'string' ? parsed.coreUseAttemptDay : null,
        // 可選欄位（2.4.0 起）：只存日期，只用來算安裝天數區間，本身從不送出
        firstSeenDay: typeof parsed.firstSeenDay === 'string' && DAY_RE.test(parsed.firstSeenDay) ? parsed.firstSeenDay : null,
        // 舊版 state 沒有這個欄位，缺少時視為空，不觸發 schema 不符
        pending: sanitizePending(parsed.pending, fields),
      };
    } catch (error) {
      // 只有檔案不存在才是第一次使用。暫時讀不到或格式不相容時，保留原檔供下次啟動重讀。
      if (error.code !== 'ENOENT') {
        stateCache = defaultState(false);
        dependencies.log.warn('匿名統計設定讀取失敗，本次暫停記錄');
      } else {
        const initial = defaultState();
        atomicWrite(dependencies.fs, stateFile, initial);
        stateCache = initial;
      }
    }
    return stateCache;
  }

  function saveState() {
    atomicWrite(dependencies.fs, stateFile, loadState());
  }

  function endpoint() {
    return String(dependencies.config.usageEndpoint || '').trim();
  }

  /** 日彙總是否已被使用者同意的 EULA 版本涵蓋 */
  function dailyDisclosed() {
    return versionAtLeast(dependencies.eulaAcceptedVersion(), DAILY_DISCLOSED_EULA_VERSION);
  }

  function dailyEndpoint() {
    const configured = String(dependencies.config.usageDailyEndpoint || '').trim();
    if (configured) return configured;
    const base = endpoint();
    return base ? base.replace(/\/+$/, '') + '/daily' : '';
  }

  function isAvailable() {
    return validEndpoint(endpoint());
  }

  function getSettings() {
    const state = loadState();
    return {
      enabled: state.enabled,
      available: isAvailable(),
      eulaAccepted: dependencies.eulaAccepted(),
    };
  }

  function setEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw new TypeError('enabled must be boolean');
    const state = loadState();
    // 重複開啟不重設當日彙總與啟動旗標。關閉則允許重試上一次失敗的存檔。
    if (enabled && state.enabled) return getSettings();
    const next = { ...defaultState(enabled), firstSeenDay: state.firstSeenDay };
    // 開啟先存檔才生效。關閉則立即停用並丟棄待送彙總，即使磁碟暫時無法寫入。
    if (enabled) atomicWrite(dependencies.fs, stateFile, next);
    stateCache = next;
    deferredUntilConsent = [];
    startupSent = false;
    if (!enabled) saveState();
    return getSettings();
  }

  async function send(event) {
    const state = loadState();
    if (!state.enabled || !dependencies.eulaAccepted() || !isAvailable()) return { skipped: true };
    if (!/^[a-f0-9]{64}$/.test(state.localSecret || '')) {
      state.localSecret = newSecret();
      saveState();
    }
    const periods = utcPeriods(dependencies.now());
    const body = JSON.stringify({
      schemaVersion: 1,
      event,
      appVersion: dependencies.appVersion,
      dailyId: deriveId(state.localSecret, 'day', periods.day),
      weeklyId: deriveId(state.localSecret, 'week', periods.week),
      monthlyId: deriveId(state.localSecret, 'month', periods.month),
    });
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
      if (!response.ok) dependencies.log.warn(`匿名使用統計遭拒絕（HTTP ${response.status}）`);
      return { ok: response.ok, status: response.status };
    } catch (error) {
      dependencies.log.warn(`匿名使用統計傳送失敗：${error.name === 'AbortError' ? '逾時' : error.message}`);
      return { ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  async function start() {
    const settings = getSettings();
    if (startupSent || !settings.enabled || !settings.available || !settings.eulaAccepted) return { skipped: true };
    startupSent = true;
    const replay = deferredUntilConsent;
    deferredUntilConsent = [];
    for (const fn of replay) {
      try { fn(); } catch (_) { /* 補記失敗不影響啟動 */ }
    }
    const result = await send('startup');
    // 上次工作階段沒送出去的彙總（含當機遺留）在這裡補送
    try { await flushPending({ force: true }); } catch (_) { /* 不影響啟動 */ }
    return result;
  }

  async function markCoreUsed() {
    const state = loadState();
    if (!state.enabled || !dependencies.eulaAccepted() || !isAvailable()) return { skipped: true };
    const day = utcPeriods(dependencies.now()).day;
    if (state.coreUseAttemptDay === day) return { skipped: true };
    state.coreUseAttemptDay = day;
    saveState();
    return send('core_use');
  }

  // ── 日彙總 ──────────────────────────────────────────────────────────────
  // 逐事件上傳等於交出「幾點在做什麼」，對直播工具而言那近似直播時段表。
  // 因此改為本機累積、以「日 x 版本」為單位彙總後送出。

  let flushing = false;
  let lastPersistAt = 0;

  function bucketKeyFor(day) {
    return day + '#' + dependencies.appVersion;
  }

  function persistSoon(force) {
    const nowMs = dependencies.now().getTime();
    if (!force && nowMs - lastPersistAt < 5000) return;
    lastPersistAt = nowMs;
    saveState();
  }

  // 同一筆任務的所有欄位都通過同意版本與白名單檢查，才取得同一個 UTC 日的計數。
  function recordingBucket(...keys) {
    const state = loadState();
    if (!state.enabled || !dependencies.eulaAccepted() || !isAvailable()) return null;
    if (!dailyDisclosed() || !keys.every(keyDisclosed)) return null;
    return ensureBucket(state);
  }

  // deferFlush 讓呼叫端記完整組後再觸發日報，例如 AI 分離的各個後端與最終結果。
  function record(key, amount, deferFlush) {
    const step = Math.floor(Number(amount === undefined ? 1 : amount));
    if (!Number.isFinite(step) || step <= 0) return false;
    const bucket = recordingBucket(key);
    if (!bucket) return false;
    // 「當天是否發生」的欄位只能是 0 或 1：EULA §7.9 明講這類欄位「不含使用
    // 次數」，用跟其他欄位一樣的累加邏輯會讓文件承諾變假的。已經是 1 就不用
    // 再寫一次、也不用觸發 persist／flush。
    if (fields.isDailyBooleanKey(key)) {
      if (bucket.counters[key] === 1) return true;
      bucket.counters[key] = 1;
    } else {
      bucket.counters[key] = Math.min((bucket.counters[key] || 0) + step, fields.MAX_COUNTER_VALUE);
    }
    persistSoon(false);
    if (!deferFlush) flushPending().catch(function () { /* 送不出去不影響程式運作 */ });
    return true;
  }

  /** 這個 key 在目前同意的 EULA 版本下能不能收（白名單＋各欄位的揭露版本） */
  function keyDisclosed(key) {
    if (!fields.isAllowedKey(key)) return false;
    const since = fields.disclosedSince(key);
    return !since || versionAtLeast(dependencies.eulaAcceptedVersion(), since);
  }

  // ── 當日背景欄位（電腦等級、介面語言、安裝天數）──────────────────────────
  // 這些欄位描述的是「這一天是哪一種機器、哪一種使用者」，每一格當日彙總都要帶，
  // 否則程式跨過午夜一直開著時，第二天那格就沒有，分組統計會漏掉這些人。
  // 做法：開新的一格時自動補上；值本身只在啟動（電腦等級）與面板連上（語言）時算一次。
  let environmentKeys = [];
  let languageKey = null;

  function installAgeKey(state, today) {
    if (!state.firstSeenDay) {
      let seedDay = today;
      try {
        const seedMs = Number(dependencies.firstSeenSeedMs());
        const nowMs = dependencies.now().getTime();
        // 只接受合理範圍：檔案系統不支援建立時間（回 0）或時鐘亂掉時就從今天算
        if (Number.isFinite(seedMs) && seedMs > Date.UTC(2024, 0, 1) && seedMs <= nowMs) {
          seedDay = new Date(seedMs).toISOString().slice(0, 10);
        }
      } catch (_) { /* 讀不到就從今天算 */ }
      state.firstSeenDay = seedDay;
    }
    const bucket = fields.installAgeBucket(state.firstSeenDay, today);
    return bucket ? 'install.age.' + bucket : null;
  }

  function contextKeys(state, today) {
    const keys = environmentKeys.slice();
    if (languageKey) keys.push(languageKey);
    const age = installAgeKey(state, today);
    if (age) keys.push(age);
    return keys.filter(keyDisclosed);
  }

  /** 取得今天這一格；第一次開這一格時順便補上當日背景欄位 */
  function ensureBucket(state) {
    const today = utcPeriods(dependencies.now()).day;
    const bucketKey = bucketKeyFor(today);
    if (!state.pending[bucketKey]) {
      const counters = {};
      for (const key of contextKeys(state, today)) counters[key] = 1;
      state.pending[bucketKey] = { counters, sentAt: 0 };
    }
    return state.pending[bucketKey];
  }

  function flushSoon() {
    flushPending().catch(function () { /* 送不出去不影響程式運作 */ });
  }

  async function sendDaily(day, appVersion, counters) {
    const state = loadState();
    if (!/^[a-f0-9]{64}$/.test(state.localSecret || '')) return { ok: false, status: 0 };
    const periods = periodsForDay(day);
    const body = JSON.stringify({
      schemaVersion: DAILY_PAYLOAD_SCHEMA_VERSION,
      day,
      appVersion,
      dailyId: deriveId(state.localSecret, 'day', periods.day),
      weeklyId: deriveId(state.localSecret, 'week', periods.week),
      monthlyId: deriveId(state.localSecret, 'month', periods.month),
      counters,
    });
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    try {
      const response = await dependencies.fetch(dailyEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': dependencies.userAgent },
        body,
        signal: controller.signal,
      });
      if (!response.ok) dependencies.log.warn('日彙總遭拒絕（HTTP ' + response.status + '）');
      return { ok: response.ok, status: response.status };
    } catch (error) {
      dependencies.log.warn('日彙總傳送失敗：' + (error.name === 'AbortError' ? '逾時' : error.message));
      return { ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 已關帳（日期或版本已不是當前那一格）的彙總立刻送；當日那一格最多每
   * OPEN_BUCKET_FLUSH_MS 補送一次。接收端是覆蓋寫入，所以重送不會重複計數，
   * 也讓「開一次就沒再開」的使用者不至於整天資料歸零。
   */
  async function flushPending(options) {
    const force = !!(options && options.force);
    const state = loadState();
    if (!state.enabled || !dependencies.eulaAccepted() || !isAvailable()) return { skipped: true };
    if (!dailyDisclosed()) return { skipped: true };
    if (flushing) return { skipped: true };

    const nowMs = dependencies.now().getTime();
    const openKey = bucketKeyFor(utcPeriods(dependencies.now()).day);
    const due = Object.entries(state.pending).filter(function (entry) {
      if (entry[0] !== openKey) return true;
      return force || nowMs - entry[1].sentAt >= OPEN_BUCKET_FLUSH_MS;
    });
    if (!due.length) return { skipped: true };

    flushing = true;
    let sent = 0;
    try {
      for (const entry of due) {
        // 等待上一筆回應期間若關閉又重新開啟，不可拿新的識別資料補送舊彙總。
        if (state !== stateCache) break;
        const key = entry[0];
        const bucket = entry[1];
        const separator = key.indexOf('#');
        const result = await sendDaily(key.slice(0, separator), key.slice(separator + 1), bucket.counters);
        if (!result.ok) continue;
        sent += 1;
        // 已關帳的送成功就移除；當日那格保留（之後還會累加），只記下送出時間
        if (key === openKey) bucket.sentAt = nowMs;
        else delete state.pending[key];
      }
      if (sent) persistSoon(true);
    } finally {
      flushing = false;
    }
    return { sent };
  }

  // ── 對外記錄 API（呼叫端不得自行拼 key）──────────────────────────────────

  function recordFeature(name) {
    return fields.FEATURES.includes(name) ? record('feature.' + name) : false;
  }

  function recordOutcome(family, ok, code, deferFlush) {
    if (!fields.OUTCOME_FAMILIES.includes(family)) return false;
    const attempt = family + '.attempt';
    const result = ok ? family + '.ok' : family + '.fail.' + fields.mapError(family, code);
    const bucket = recordingBucket(attempt, result);
    if (!bucket) return false;
    const { counters } = bucket;
    if (counters[attempt] >= fields.MAX_COUNTER_VALUE || counters[result] >= fields.MAX_COUNTER_VALUE) return false;

    // 兩個欄位一起寫進同一份原子快照。略過五秒存檔節流，重啟補送才不會漏掉連續完成的任務。
    counters[attempt] = (counters[attempt] || 0) + 1;
    counters[result] = (counters[result] || 0) + 1;
    persistSoon(true);
    if (!deferFlush) flushSoon();
    return true;
  }

  function recordIncident(name) {
    return fields.INCIDENTS.includes(name) ? record('incident.' + name) : false;
  }

  /**
   * 桌面面板回報的 Live Stage 與混音狀況（EULA §7.9(a)(d)(m)，2.6.0 起）。三種形狀，
   * 每一個值都要在封閉清單裡，其他欄位一律忽略：
   *   { family, ok, code } 開啟／啟動的成敗；{ incident } 事故；{ scene } 舞台代號。
   */
  function recordPanelReport(input) {
    const data = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    if (fields.PANEL_REPORTED_FAMILIES.includes(data.family) && typeof data.ok === 'boolean') {
      return recordOutcome(data.family, data.ok, data.code);
    }
    if (fields.PANEL_REPORTED_INCIDENTS.includes(data.incident)) return recordIncident(data.incident);
    if (fields.STAGE_SCENES.includes(data.scene)) return record('stage.scene.' + data.scene);
    return false;
  }

  /**
   * count 是「今天到目前為止累計的重連次數」，不是這次事件的增量——呼叫端
   * 每次重連都要傳當天累計總數，這裡只重算它落在哪一桶。
   *
   * 不能直接用 record()：那是單一 key 累加，但這裡的語意是「今天只能有一個
   * 桶是真的」，累計數跨過門檻時要把舊桶清掉、換成新桶，不是兩個桶都留著
   * 各自加 1（那樣會讓同一天看起來有兩種不同的重連量級，無法解讀）。
   */
  function recordSocketReconnects(count) {
    const state = loadState();
    if (!state.enabled || !dependencies.eulaAccepted() || !isAvailable()) return false;
    if (!dailyDisclosed()) return false;
    const bucket = fields.countBucket(count);
    const key = 'incident.socket_reconnect.' + bucket;
    if (!fields.isAllowedKey(key)) return false;

    const counters = ensureBucket(state).counters;
    for (const b of fields.COUNT_BUCKETS) {
      const siblingKey = 'incident.socket_reconnect.' + b;
      if (siblingKey !== key) delete counters[siblingKey];
    }
    if (counters[key] === 1) return true;
    counters[key] = 1;
    persistSoon(false);
    flushSoon();
    return true;
  }

  function recordLyricSource(source, hit, deferFlush) {
    if (!fields.LYRIC_SOURCES.includes(source)) return false;
    const recorded = record('lyrics.source.' + source + '.' + (hit ? 'hit' : 'miss'), 1, true);
    if (!deferFlush) flushSoon();
    return recorded;
  }

  function recordAutoResultEdited() {
    return record('lyrics.auto_result_edited');
  }

  function recordDependency(name, ok) {
    if (!fields.DEPENDENCIES.includes(name)) return false;
    return record('dep.' + name + '_' + (ok ? 'ok' : 'missing'));
  }

  function recordUpdateResult(ok) {
    return recordAtStartup(() => record(ok ? 'update.ok' : 'update.failed'));
  }

  /** AI 分離：硬體資訊一律分桶，絕不送精確型號或秒數 */
  function recordAiSeparation(info) {
    const data = info || {};
    // 一次分離可能試過多個引擎（Python CUDA → WebGPU → CPU）。每個試過的後端都記一個
    // 當日布林，這樣「WebGPU 有沒有被嘗試過、成功還是退回 CPU」在彙總層看得出來。
    // 不影響 attempt/ok/fail 計數（那個只在下方 recordOutcome 記一次）。
    const backends = Array.isArray(data.attemptedBackends) && data.attemptedBackends.length
      ? data.attemptedBackends
      : (data.backend ? [data.backend] : []);
    for (const b of backends) {
      if (fields.AI_BACKENDS.includes(b)) record('ai.backend.' + b, 1, true);
    }
    if (fields.GPU_VENDORS.includes(data.gpuVendor)) record('ai.gpu.' + data.gpuVendor, 1, true);
    if (data.vramMb !== undefined) record('ai.vram.' + fields.vramBucket(data.vramMb), 1, true);
    // 處理速度：依「最後完成的後端」分開記（N 卡／WebGPU／CPU 各一組），算不出倍速就不記。
    if (data.realtimeFactor !== undefined && fields.SPEED_BACKENDS.includes(data.backend)) {
      const speed = fields.speedBucket(data.realtimeFactor);
      if (speed) record('ai.rtf.' + data.backend + '.' + speed, 1, true);
    }
    if (data.audioSeconds !== undefined) record('ai.duration.' + fields.durationBucket(data.audioSeconds), 1, true);
    if (data.fellBackToCpu) record('ai.fallback_to_cpu', 1, true);
    // 「曾在同一後端重試後才完成」——EULA §7.9(f) 從 1.8.0 起揭露；只送布林、不送次數。
    if (data.retried) record('ai.retried', 1, true);
    const recorded = recordOutcome('ai', data.ok, data.code, true);
    flushSoon();
    return recorded;
  }

  /**
   * 練唱結算（EULA §7.9(g)）：只收麥克風、有分數、計分夠久的那幾次，而且只記分數區間。
   * 示範模式、計分不到 PRACTICE_MIN_SCORED_SECONDS 秒、或分數無法計算時一律不記。
   */
  function recordPracticeScore(result) {
    const data = result || {};
    if (data.source !== 'mic') return false;
    // 只收真的數字：Number(null) 會變成 0，無法計分的結算會被誤記成最低區間
    const { score, seconds } = data;
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) return false;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < fields.PRACTICE_MIN_SCORED_SECONDS) return false;
    const prefix = data.scoreMode === 'strict' ? 'practice.strict.score.' : 'practice.score.';
    return record(prefix + fields.practiceScoreBucket(score));
  }

  /** 唱完後使用者按的「準／不準」（EULA §7.9(h)）：只累計次數，不連到哪首歌或哪次分數。 */
  function recordPracticeVerdict(input) {
    const data = input || {};
    if (!fields.PRACTICE_VERDICTS.includes(data.verdict)) return false;
    const mode = data.scoreMode === 'strict' ? 'strict' : 'relaxed';
    return record(`practice.verdict.${mode}.${data.verdict}`);
  }

  // ── 2.4.0 起的記錄 API（EULA §7.9(i)～(l)）────────────────────────────────
  // 這些都掛在啟動、播放、更新這類不能被拖慢的流程上：一律吞掉自己的例外，
  // 回傳布林，絕不往呼叫端丟錯。

  function safely(fn) {
    return function guarded(...args) {
      try { return fn(...args); } catch (error) {
        try { dependencies.log.warn('匿名統計記錄失敗：' + (error && error.code ? error.code : 'error')); } catch (_) { /* 連記錄都失敗就算了 */ }
        return false;
      }
    };
  }

  /** 更新失敗：code 只能是本表的分類代碼，其他（包括任何錯誤訊息）都會變成 other */
  function recordUpdateFailure(code) {
    return record('update.fail.' + fields.updateFailureCode(code));
  }

  function recordUpdateEvent(name) {
    return fields.UPDATE_EVENTS.includes(name) ? record('update.' + name) : false;
  }

  /**
   * 上一輪更新留下的結果標記（app-updater-runner-v2.js 寫在安裝目錄）。只讀三個欄位：
   * ok（布林，舊欄位 update.ok／update.failed 另外記）、code（封閉分類）、recovery
   * （'recovered' 自動還原完成／'repair' 需要完整安裝程式修復）。其他欄位一律忽略。
   */
  function recordUpdateMarker(marker) {
    const data = marker && typeof marker === 'object' ? marker : {};
    return recordAtStartup(() => recordMarkerNow(data));
  }

  function recordMarkerNow(data) {
    let recorded = false;
    if (data.ok === false && typeof data.code === 'string') recorded = record('update.fail.' + fields.updateFailureCode(data.code), 1, true) || recorded;
    if (data.recovery === 'recovered') recorded = record('update.recovered', 1, true) || recorded;
    if (data.recovery === 'repair') recorded = record('update.recovery_failed', 1, true) || recorded;
    flushSoon();
    return recorded;
  }

  /** startupState 是 session-marker.js markStarted() 的結果 */
  function recordStartup(startupState) {
    const data = startupState || {};
    // 第一次執行、偵測停用（開發模式）、標記檔寫不進去：不知道上一次怎麼結束，不記
    if (data.firstRun || data.disabled || data.unavailable) return false;
    if (data.wasClean === true) return recordAtStartup(() => record('startup.clean'));
    if (data.wasClean === false) return recordAtStartup(() => record('startup.unclean'));
    return false;
  }

  /**
   * 依賴檢查結果。status：'ok'／'missing'（找不到執行檔）／'timeout'／'error'。
   * 舊呼叫端傳布林：true＝ok；false 無法分辨原因，記成 error（不再記成 missing）。
   */
  function recordDependency(name, status) {
    if (!fields.DEPENDENCIES.includes(name)) return false;
    const state = status === true ? 'ok' : (fields.DEPENDENCY_STATES.includes(status) ? status : 'error');
    return record('dep.' + name + '_' + state);
  }

  /**
   * 歌詞真的在播放中顯示時呼叫：記用了哪個模板；是文字PV 時再記它的幾個設定值。
   * settings 是 playState.lyricSettings（目前套用中的模板與它的設定）。
   */
  function recordLyricTemplateShown(settings) {
    const data = settings && typeof settings === 'object' ? settings : {};
    const id = typeof data.template === 'string' && data.template ? data.template : 'classic';
    const templateKey = fields.lyricTemplateKey(id);
    const recorded = record('template.' + templateKey, 1, true);
    if (templateKey === 'jizura') {
      for (const key of fields.pvSettingKeys(data)) record(key, 1, true);
    }
    flushSoon();
    return recorded;
  }

  /**
   * 啟動時記一次電腦等級。info 的每一項都可省略（測試用）；省略時讀 Node 現成的值，
   * 不啟動外部程式、不做耗時的偵測。顯示卡只吃 Electron 殼在啟動時已經算好的分類字串
   * （ELITESAND_GPU_CLASS，格式「廠牌:記憶體區間」），從不讀型號。
   */
  function recordEnvironment(info) {
    const data = info || {};
    const platform = data.platform || process.platform;
    const arch = data.arch || process.arch;
    const keys = [];
    keys.push('env.os.' + fields.osBucket(platform, data.release !== undefined ? data.release : os.release()));
    const archKey = fields.archBucket(arch);
    if (archKey) keys.push('env.arch.' + archKey);
    const gpu = parseGpuClass(data.gpuClass !== undefined ? data.gpuClass : process.env.ELITESAND_GPU_CLASS, platform, arch);
    keys.push('env.gpu.' + gpu.vendor, 'env.vram.' + gpu.vram);
    const ram = fields.ramBucket(data.totalmem !== undefined ? data.totalmem : os.totalmem());
    if (ram) keys.push('env.ram.' + ram);
    const cores = fields.coreBucket(data.cores !== undefined ? data.cores
      : (typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length));
    if (cores) keys.push('env.cores.' + cores);
    environmentKeys = keys.filter(fields.isAllowedKey);
    let recorded = false;
    for (const key of environmentKeys) recorded = record(key, 1, true) || recorded;
    // 開機當天就算沒有其他動作，安裝天數也要進今天這一格
    const state = loadState();
    if (state.enabled && dependencies.eulaAccepted() && isAvailable() && keyDisclosed('install.age.d0')) {
      const age = installAgeKey(state, utcPeriods(dependencies.now()).day);
      if (age) recorded = record(age, 1, true) || recorded;
    }
    flushSoon();
    return recorded;
  }

  /** 面板連上時回報的介面語言（zh-TW、en、ja、ko、zh-CN、es） */
  function recordLanguage(locale) {
    const lang = fields.uiLanguage(locale);
    if (!lang) return false;
    languageKey = 'env.lang.' + lang;
    return record(languageKey);
  }

  return {
    getSettings, setEnabled, start, markCoreUsed, isAvailable,
    flushPending, dailyDisclosed,
    recordFeature, recordOutcome: safely(recordOutcome), recordIncident, recordSocketReconnects,
    recordPanelReport: safely(recordPanelReport),
    recordLyricSource, recordAutoResultEdited, recordDependency: safely(recordDependency),
    recordUpdateResult, recordAiSeparation: safely(recordAiSeparation), recordPracticeScore, recordPracticeVerdict,
    recordUpdateFailure: safely(recordUpdateFailure),
    recordUpdateEvent: safely(recordUpdateEvent),
    recordUpdateMarker: safely(recordUpdateMarker),
    recordStartup: safely(recordStartup),
    recordLyricTemplateShown: safely(recordLyricTemplateShown),
    recordEnvironment: safely(recordEnvironment),
    recordLanguage: safely(recordLanguage),
  };
}

const singleton = createUsageTelemetry();
module.exports = Object.assign(singleton, {
  createUsageTelemetry, utcPeriods, deriveId, validEndpoint, versionAtLeast, parseGpuClass,
  DAILY_DISCLOSED_EULA_VERSION,
});
