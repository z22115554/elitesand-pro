'use strict';

/**
 * OBS 互動演出佇列：點歌明信片、Twitch 揪團感謝共用同一條「一次只演一個」的軌道。
 *
 * 設計取捨：
 * - 演出是純轉播，不寫 playState、不進 state:sync，OBS 重載後不會殘留前一張
 *   （比照 setlist:demo，鐵則 5／9）。
 * - 所有文字進來先過 cleanText（去控制字元、截長度）；顯示端一律 textContent，不吃 HTML。
 * - 明信片只在「主播核准時明確勾了允許上畫面」才會登記（armPostcard），預設不上畫面。
 *   登記只放記憶體、有上限；重啟後沒演的明信片不補演，寧可不演也不誤演。
 * - 揪團事件依 Twitch message id 去重（EventSub 重連／重送時同一筆不會演兩次）。
 * - 訂閱／贈訂／揪團的「全畫面演出」（kind: alert）走同一條佇列：伺服器只決定演哪一級、哪一種、
 *   演多久，畫面由 OBS 來源內嵌的 /alert-show/stage.html 畫。演出清單與秒數讀
 *   public/alert-show/catalog.json（tools/alert-show/build.js 產生），不必載入引擎。
 * - 唱歌時收到的演出（全畫面演出、揪團小卡）預設先排進「等待中」，歌曲暫停或唱完、
 *   再等設定的秒數才演（跟 BGM 的兩個恢復延遲同一套概念）。點歌明信片跟著歌走，不受影響。
 *   試播不等，模擬 Twitch 事件照真實規則等。
 * - 緊急隱藏時收掉正在演的那一個（不補演，主播按隱藏可能就是因為它），之後進來的先放「等待中」，
 *   解除後才接著演。
 */

const path = require('path');

const KIND_POSTCARD = 'postcard';
const KIND_RAID = 'raid';
const KIND_ALERT = 'alert';
const OUTPUTS = Object.freeze(['lyrics', 'standalone']);
const KIND_DONATION = 'donation';
const donationTiers = require('./donation-tiers');
const rules = require('../../public/js/alert-rules');
const Events = require('../../public/js/alert-events');
const { catalogs, DEFAULT_LOCALE } = require('../../public/js/i18n');

const CATALOG = require('../../public/alert-show/catalog.json');
const TIER_BY_ID = new Map(CATALOG.tiers.map((tier) => [tier.id, tier]));
const GIFT_STEPS = Object.freeze(['g5', 'g10', 'g25', 'g50', 'g100']); // g1 固定是 1 份
const RAID_STEPS = Object.freeze(['r2', 'r3', 'r4']);                    // r1 固定是 1 人
const RAID_MODES = Object.freeze(['card', 'show']);

const ANCHORS = Object.freeze(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
// 揪團感謝的外觀：classic 簡潔漸層、gold 金箔舞台、neon 霓虹、sakura 櫻花、stage 舞台彩帶。
// 點歌明信片的外觀：paper 紙本、gold 金箔、polaroid 拍立得、neon 霓虹、sakura 櫻花。
const POSTCARD_STYLES = Object.freeze(['paper', 'gold', 'polaroid', 'neon', 'sakura']);
const RAID_STYLES = Object.freeze(['gold', 'neon', 'sakura', 'stage', 'classic']);

// 位置各自設定：揪團感謝通常想放在醒目的上方，明信片常放在不擋臉的下方角落。
const DEFAULTS = Object.freeze({
  output: 'lyrics',
  raid: Object.freeze({ enabled: false, minViewers: 1, durationSec: 8, style: 'gold', anchor: 'top-right', mode: 'card' }),
  alerts: Object.freeze({
    followEnabled: false,
    subEnabled: false,
    giftEnabled: false,
    volume: 70,
    giftMin: Object.freeze({ g5: CATALOG.giftMin.g5, g10: CATALOG.giftMin.g10, g25: CATALOG.giftMin.g25, g50: CATALOG.giftMin.g50, g100: CATALOG.giftMin.g100 }),
    raidMin: Object.freeze({ r2: CATALOG.raidMin.r2, r3: CATALOG.raidMin.r3, r4: CATALOG.raidMin.r4 }),
    off: Object.freeze([]),
    // 整級關掉的贈訂／揪團等級（預設全開）
    tierOff: Object.freeze([]),
    character: Object.freeze({ girl: 'default', mascot: 'default', face: Object.freeze({ x: 0.49, y: 0.15, s: 0.12 }), rev: 0 }),
    timing: Object.freeze({ singing: 'wait', pauseDelaySec: 3, endDelaySec: 5, bgm: 'duck', bgmDuck: 25 }),
  }),
  postcard: Object.freeze({ durationSec: 10, style: 'paper', anchor: 'top-right' }),
  donations: donationTiers.DEFAULT_DONATIONS,
});

function pickAnchor(...candidates) {
  return candidates.find((value) => ANCHORS.includes(value)) || 'top-right';
}

const LIMITS = Object.freeze({
  raidMinViewersMin: 1, raidMinViewersMax: 10000,
  raidDurationMin: 4, raidDurationMax: 15,
  postcardDurationMin: 6, postcardDurationMax: 20,
  thresholdMax: 100000,
  alertCountMax: 9999999,
});

const MAX_QUEUE = 6;
const MAX_WAITING = 30; // 唱歌時累積的演出上限（一首歌五分鐘內很難超過）
const MAX_ARMED_POSTCARDS = 100;
const MAX_SEEN_EVENTS = 200;
const MAX_RECENT_SHOWS = 30;
const OVERVIEW_SOURCES = new Set(['twitch', 'youtube', 'manual', 'nekolive', 'goal']);
const FOLLOW_USER_COOLDOWN_MS = 5 * 60 * 1000;
const FOLLOW_BURST_MS = 15000;
const MAX_FOLLOWS = 3; // 給揪團、訂閱、斗內保留佇列空間
const TEXT_LIMITS = Object.freeze({ title: 120, artist: 80, name: 40, message: 140, channel: 40 });
const ALERT_START_SLACK_MS = 1500; // 舞台第一次載入（字型、道具圖）要一點時間，多留一些再接下一個

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** 去掉控制字元／換行、收斂空白、截長度。顯示端另外只用 textContent。 */
function cleanText(value, max) {
  return String(value == null ? '' : value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * 門檻由使用者全自訂：最低 1，後面一級不能比前一級低（填反了就往上推）。
 * 可以跟前一級一樣——同時達到好幾級時用最大的那一級，所以把「特大」設成 1，
 * 1 份就會演特大，前面幾級就用不到（面板會標「用不到」）。
 */
function normalizeSteps(input, current, steps, firstMin) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  let floor = firstMin;
  for (const id of steps) {
    const value = clampInt(src[id], current[id], floor, LIMITS.thresholdMax);
    out[id] = Math.max(floor, value);
    floor = out[id];
  }
  return out;
}

/** 整級關掉的等級：只收贈訂與揪團的等級 id（訂閱只有一級，用總開關就好）。 */
function normalizeTierOff(input, current) {
  const list = Array.isArray(input) ? input : (Array.isArray(current) ? current : []);
  const valid = new Set(['g1', ...GIFT_STEPS, 'r1', ...RAID_STEPS]);
  return [...new Set(list.map(String).filter((id) => valid.has(id)))];
}

/** 停用清單：只收目錄裡真的有的「等級:第幾種」，而且每一級至少留一種。 */
function normalizeOff(input, current) {
  const list = Array.isArray(input) ? input : (Array.isArray(current) ? current : []);
  const seen = new Set();
  for (const item of list) {
    const [tierId, indexText] = String(item).split(':');
    const tier = TIER_BY_ID.get(tierId);
    const index = Number(indexText);
    if (tier && Number.isInteger(index) && index >= 0 && index < tier.variants.length) seen.add(`${tierId}:${index}`);
  }
  for (const tier of CATALOG.tiers) {
    if (tier.variants.every((variant) => seen.has(`${tier.id}:${variant.index}`))) seen.delete(`${tier.id}:0`);
  }
  return [...seen].sort();
}

/** 只修改單一樣式，避免另一筆更新先到時被舊的整張停用清單蓋掉。 */
function applyVariantChange(off, change) {
  if (!change || typeof change.enabled !== 'boolean' || !Number.isInteger(change.index)) return off;
  const tier = TIER_BY_ID.get(change.tier);
  if (!tier?.variants.some((variant) => variant.index === change.index)) return off;
  const key = `${tier.id}:${change.index}`;
  if (change.enabled) return off.filter((item) => item !== key);
  if (off.includes(key)) return off;
  const updated = new Set(off);
  updated.add(key);
  // 保留最後一種：不可直接套用全陣列的後備行為（自動打開另一種）。
  return tier.variants.every((variant) => updated.has(`${tier.id}:${variant.index}`)) ? off : [...updated].sort();
}

const SINGING_MODES = Object.freeze(['wait', 'now']);
const BGM_MODES = Object.freeze(['duck', 'pause', 'none']);

/** 唱歌時的演出時機，以及演出時 BGM 怎麼讓路。 */
function normalizeTiming(input, current) {
  const src = input && typeof input === 'object' ? input : {};
  const cur = current && typeof current === 'object' ? current : DEFAULTS.alerts.timing;
  return {
    singing: SINGING_MODES.includes(src.singing) ? src.singing : (SINGING_MODES.includes(cur.singing) ? cur.singing : 'wait'),
    pauseDelaySec: clampInt(src.pauseDelaySec, cur.pauseDelaySec ?? 3, 0, 30),
    endDelaySec: clampInt(src.endDelaySec, cur.endDelaySec ?? 5, 0, 60),
    bgm: BGM_MODES.includes(src.bgm) ? src.bgm : (BGM_MODES.includes(cur.bgm) ? cur.bgm : 'duck'),
    bgmDuck: clampInt(src.bgmDuck, cur.bgmDuck ?? 25, 0, 90),
  };
}

const GIRL_MODES = Object.freeze(['default', 'custom']);
const MASCOT_MODES = Object.freeze(['default', 'custom', 'none']);

function clampNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * 角色圖：girl／mascot 用內建或使用者上傳的（檔案在資料夾，見 server/routes/api/alert-show-assets.js），
 * face 是臉在圖裡的位置（比例），rev 是上傳時間，換圖後 OBS 靠它重新抓圖、不吃快取。
 */
function normalizeCharacter(input, current) {
  const src = input && typeof input === 'object' ? input : {};
  const cur = current && typeof current === 'object' ? current : DEFAULTS.alerts.character;
  const curFace = cur.face && typeof cur.face === 'object' ? cur.face : DEFAULTS.alerts.character.face;
  const face = src.face && typeof src.face === 'object' ? src.face : {};
  return {
    girl: GIRL_MODES.includes(src.girl) ? src.girl : (GIRL_MODES.includes(cur.girl) ? cur.girl : 'default'),
    mascot: MASCOT_MODES.includes(src.mascot) ? src.mascot : (MASCOT_MODES.includes(cur.mascot) ? cur.mascot : 'default'),
    face: {
      x: Math.round(clampNumber(face.x, curFace.x, 0, 1) * 1000) / 1000,
      y: Math.round(clampNumber(face.y, curFace.y, 0, 1) * 1000) / 1000,
      s: Math.round(clampNumber(face.s, curFace.s, 0.05, 0.35) * 1000) / 1000,
    },
    rev: Math.floor(clampNumber(src.rev, Number(cur.rev) || 0, 0, Number.MAX_SAFE_INTEGER)),
  };
}

function normalizeAlerts(input, current) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    followEnabled: typeof src.followEnabled === 'boolean' ? src.followEnabled : !!current.followEnabled,
    subEnabled: typeof src.subEnabled === 'boolean' ? src.subEnabled : !!current.subEnabled,
    giftEnabled: typeof src.giftEnabled === 'boolean' ? src.giftEnabled : !!current.giftEnabled,
    volume: clampInt(src.volume, current.volume, 0, 100),
    giftMin: normalizeSteps(src.giftMin, current.giftMin, GIFT_STEPS, 1),
    raidMin: normalizeSteps(src.raidMin, current.raidMin, RAID_STEPS, 1),
    off: applyVariantChange(normalizeOff(src.off, current.off), src.variantChange),
    tierOff: normalizeTierOff(src.tierOff, current.tierOff),
    character: normalizeCharacter(src.character, current.character),
    timing: normalizeTiming(src.timing, current.timing),
  };
}

/** 份數／人數落在哪一級：取「門檻不超過這個數字」裡最高的那一級。 */
function tierForCount(count, firstId, steps, mins) {
  let best = firstId;
  for (const id of steps) if (count >= mins[id]) best = id;
  return best;
}

/**
 * 這一級被關掉時，往下找最近一個開著的等級；全部更小的都關了就回 null（不演）。
 * 例如關掉「特大」，落在特大範圍的份數改演「大量」；關掉最小一級，少量的就不演。
 */
function enabledTier(tierId, firstId, steps, tierOff) {
  const order = [firstId, ...steps];
  for (let i = order.indexOf(tierId); i >= 0; i -= 1) if (!tierOff.includes(order[i])) return order[i];
  return null;
}

function normalizeSettings(input, current = DEFAULTS) {
  const src = input && typeof input === 'object' ? input : {};
  const currentAlerts = current.alerts && typeof current.alerts === 'object' ? { ...DEFAULTS.alerts, ...current.alerts } : DEFAULTS.alerts;
  const raid = src.raid && typeof src.raid === 'object' ? src.raid : {};
  const postcard = src.postcard && typeof src.postcard === 'object' ? src.postcard : {};
  // 舊版只有一個共用的 src.anchor：沒有各自的值時兩邊都沿用它。
  return {
    output: OUTPUTS.includes(src.output) ? src.output : (current.output || DEFAULTS.output),
    raid: {
      enabled: typeof raid.enabled === 'boolean' ? raid.enabled : !!current.raid.enabled,
      minViewers: clampInt(raid.minViewers, current.raid.minViewers, LIMITS.raidMinViewersMin, LIMITS.raidMinViewersMax),
      durationSec: clampInt(raid.durationSec, current.raid.durationSec, LIMITS.raidDurationMin, LIMITS.raidDurationMax),
      style: RAID_STYLES.includes(raid.style) ? raid.style : (RAID_STYLES.includes(current.raid.style) ? current.raid.style : DEFAULTS.raid.style),
      anchor: pickAnchor(raid.anchor, src.anchor, current.raid.anchor, current.anchor),
      mode: RAID_MODES.includes(raid.mode) ? raid.mode : (RAID_MODES.includes(current.raid.mode) ? current.raid.mode : DEFAULTS.raid.mode),
    },
    alerts: normalizeAlerts(src.alerts, currentAlerts),
    postcard: {
      durationSec: clampInt(postcard.durationSec, current.postcard.durationSec, LIMITS.postcardDurationMin, LIMITS.postcardDurationMax),
      style: POSTCARD_STYLES.includes(postcard.style) ? postcard.style : (POSTCARD_STYLES.includes(current.postcard.style) ? current.postcard.style : DEFAULTS.postcard.style),
      anchor: pickAnchor(postcard.anchor, src.anchor, current.postcard.anchor, current.anchor),
    },
    // 舊存檔沒有這塊：沿用預設（關閉）
    donations: donationTiers.normalizeDonationSettings(src.donations, current.donations || DEFAULTS.donations),
  };
}

function createDiskSettingsStore() {
  const { createJsonStore } = require('./json-store');
  const { dataDir } = require('../utils/app-paths');
  const { createLogger } = require('../utils/logger');
  const log = createLogger('OverlayShow');
  return createJsonStore({
    file: path.join(dataDir, 'overlay-show-settings.json'),
    label: '互動演出設定',
    defaultValue: () => normalizeSettings(DEFAULTS),
    migrations: new Map([[0, (legacy) => ({ schemaVersion: 1, settings: normalizeSettings(legacy) })]]),
    serialize: (settings) => ({ settings }),
    deserialize: (document) => normalizeSettings(document.settings),
    validate: (document) => !!document && typeof document.settings === 'object',
    logger: log,
  });
}

/**
 * @param {object} deps
 * @param {(event:string,payload:object,output?:string)=>void} deps.emit
 * @param {{load:Function,save:Function}} [deps.store]         設定存取；不給就用磁碟版
 * @param {{setTimeout:Function,clearTimeout:Function}} [deps.timers]
 */
/**
 * 最後一幕延長的實際秒數：以主題的一個樂句（catalog 的 holdStep 秒）為單位四捨五入，至少一個、不超過 20 秒。
 * 跟引擎的 donSnapHold（tools/alert-show/src/50_donation_core.js）同一套算法，伺服器計時才會跟畫面一致；
 * 沒有 holdStep 的主題照設定的秒數。
 */
function snapHoldSec(sec, step) {
  const n = Number(sec);
  if (!(n > 0)) return 0;
  const unit = Number(step);
  if (!(unit > 0)) return Math.min(20, n);
  const count = Math.min(Math.floor(20 / unit + 1e-9), Math.max(1, Math.round(n / unit)));
  return Math.round(count * unit * 1000) / 1000;
}

function createOverlayShow({ emit, store = null, timers = globalThis, now = Date.now, onSettingsChange = null, random = Math.random, donationCatalog = CATALOG.donation, onRealShow = null, getLocale = () => DEFAULT_LOCALE, designs = null } = {}) {
  const send = typeof emit === 'function' ? emit : () => {};
  // 匿名統計用：真的事件（不是試播）排進演出時通知一次，kind 是 'alert' 或 'donation'。
  function noteRealShow(kind, result) {
    if (!result || !result.ok || typeof onRealShow !== 'function') return result;
    try { onRealShow(kind); } catch (_) { /* 統計不影響演出 */ }
    return result;
  }
  // 斗內畫面清單（catalog.json 的 donation 區塊）：哪幾級有畫面、每個主題演幾秒
  const donationVisuals = new Map((Array.isArray(donationCatalog) ? donationCatalog : [])
    .filter((tier) => tier && donationTiers.DONATION_TIERS.includes(tier.id) && Array.isArray(tier.variants) && tier.variants.length)
    .map((tier) => [tier.id, tier]));
  const settingsStore = store || createDiskSettingsStore();
  let settings;
  try { settings = normalizeSettings(settingsStore.load()); } catch (_) { settings = normalizeSettings(DEFAULTS); }

  let seq = 0;
  let active = null;
  let activeTimer = null;
  let mergeTimer = null;
  let statusTimer = null;
  const ruleState = new WeakMap(), simulationState = new WeakMap();
  const queue = [];
  const recent = []; // Control panel only. Never retain payloads, upstream IDs or designs here.
  const armed = new Map();       // entryId -> postcard（尚未演出）
  const shownEntries = new Set(); // 已演過的 entryId，避免暫停再播又演一次
  const seenEvents = [];
  const recentFollowers = new Map(); // 只在記憶體短暫記住演出過的 Twitch ID，不派送給畫面
  const lastVariant = new Map(); // 等級 -> 上一次演的第幾種（同一級不連續重複）
  const waiting = [];            // 唱歌中先擱著的演出（還沒進佇列）
  designs?.setPendingDesigns?.(() => [active, ...waiting, ...queue].map(show => show?.payload?.design).filter(Boolean));
  // Recording a contribution is independent of whether an animation may play.
  // Rehearsals never enter the durable ledger.
  let audience = null;
  function attachAudience(service) { audience = service; }
  function observe(event) {
    if (!audience || simulated(event) || !event.eventId) return false;
    try { return audience.observe(event); }
    catch (error) { audience.fault(error); return false; }
  }
  function audienceSnapshot(output) { return audience?.snapshot(output); }
  let songPlaying = false;
  let hidden = false;            // 緊急隱藏中
  let releaseTimer = null;
  let releaseAt = 0;

  function nextId() { seq += 1; return `show-${now().toString(36)}-${seq}`; }

  function persist() {
    let written = false;
    try { written = settingsStore.save(settings) !== false; } catch (_) { /* 仍保留直播中的設定 */ }
    if (typeof onSettingsChange === 'function') {
      try { onSettingsChange(getSettings()); } catch (_) { /* 觀測失敗不影響演出 */ }
    }
    return written;
  }

  function getSettings() {
    return {
      output: settings.output,
      raid: { ...settings.raid },
      postcard: { ...settings.postcard },
      donations: { ...settings.donations, steps: { ...settings.donations.steps }, themesOff: [...settings.donations.themesOff] },
      alerts: {
        ...settings.alerts,
        giftMin: { ...settings.alerts.giftMin },
        raidMin: { ...settings.alerts.raidMin },
        off: [...settings.alerts.off],
        tierOff: [...settings.alerts.tierOff],
        character: { ...settings.alerts.character, face: { ...settings.alerts.character.face } },
        timing: { ...settings.alerts.timing },
      },
    };
  }

  function updateSettings(partial, onWriteFailure) {
    const wasFollowing = settings.alerts.followEnabled;
    settings = normalizeSettings(partial, settings);
    const written = persist();
    if (wasFollowing && !settings.alerts.followEnabled) {
      for (const list of [waiting, queue]) {
        for (let i = list.length - 1; i >= 0; i -= 1) {
          if (list[i].payload.eventType === 'follow' && !list[i].bypassWait) list.splice(i, 1);
        }
      }
      if (!waiting.length) clearReleaseTimer();
      playNext();
      emitStatus();
    }
    if (settings.alerts.timing.singing === 'now' && waiting.length) releaseWaiting(); // 改成「馬上演」：等待中的也不用再等
    if (!written && typeof onWriteFailure === 'function') onWriteFailure();
    return getSettings();
  }

  // ─── 唱歌時先等一下 ───

  /** 會被「唱歌中」擋住的種類：全畫面演出與揪團小卡。明信片跟著歌走，不擋。 */
  function holdsForSong(show) {
    return show.kind !== KIND_POSTCARD && !show.bypassWait;
  }

  function status() {
    return { waiting: waiting.length, releaseAt: releaseAt || null, songPlaying, hidden, serverNow: now() };
  }

  function overview() {
    const row = show => ({ ...show.summary });
    return {
      active: active ? row(active) : null,
      queued: queue.map(row), waiting: waiting.map(row), recent: recent.map(item => ({ ...item })),
      hidden, songPlaying, serverNow: now(),
    };
  }

  function updateSummary(row, payload) {
    const { type } = row;
    if (['gift', 'raid', 'custom'].includes(type)) row.count = clampInt(payload.n ?? payload.viewers, 1, 0, LIMITS.alertCountMax);
    if (['resub', 'membership'].includes(type) && payload.months > 0) row.months = payload.months;
    if (type === 'bits') row.bits = Events.number(payload.live?.bits);
    if (type === 'reward') row.points = Events.number(payload.live?.points);
    // Preview amountText is arbitrary user input. Rebuild only from structured values.
    if (['donation', 'superchat'].includes(type) && payload.amount > 0 && /^[A-Z]{3}$/i.test(payload.currency)) {
      row.amountText = donationTiers.formatAmount(payload.amount, payload.currency);
    }
  }

  // Record accepted FIFO entries, including holds and rehearsals. A merged
  // burst remains one show. Rejections and board-only updates never enter it.
  function accepted(show, meta) {
    const id = nextId();
    const event = show.payload.eventType;
    const type = show.kind === KIND_POSTCARD ? KIND_POSTCARD : Events.events.includes(event) ? event : 'custom';
    const provider = show.payload.source || meta.source;
    const fallback = !show.bypassWait && Events.native.includes(type) && type !== 'donation' ? 'twitch' : 'local';
    const source = OVERVIEW_SOURCES.has(provider) ? provider : fallback;
    const summary = { id, type, source, at: now(), test: !!show.bypassWait || simulated(meta) };
    updateSummary(summary, show.payload);
    recent.unshift(summary);
    if (recent.length > MAX_RECENT_SHOWS) recent.pop();
    return { id, ...show, summary };
  }

  function emitStatus() {
    if (statusTimer !== null) { timers.clearTimeout(statusTimer); statusTimer = null; }
    send('overlay-show:status', status());
  }

  // Play/clear already reach the panel. Coalesce queue changes with neither
  // event, using the same control-only signal without any viewer data.
  function queueStatus() {
    if (statusTimer !== null) return;
    statusTimer = timers.setTimeout(() => { statusTimer = null; emitStatus(); }, 150);
    statusTimer?.unref?.();
  }

  function clearReleaseTimer() {
    if (releaseTimer) { timers.clearTimeout(releaseTimer); releaseTimer = null; }
    releaseAt = 0;
  }

  /** 等待中的全部移進佇列，一個接一個演。 */
  function releaseWaiting() {
    clearReleaseTimer();
    if (waiting.length && !hidden) {
      queue.push(...waiting.splice(0));
      playNext();
    }
    emitStatus();
    return !hidden;
  }

  /** 還沒開演的退回等待（明信片跟著歌走，不退）。 */
  function holdQueued() {
    cancelMergeTimer();
    const held = [];
    for (let i = queue.length - 1; i >= 0; i -= 1) {
      if (holdsForSong(queue[i])) held.unshift(queue.splice(i, 1)[0]);
    }
    if (held.length) waiting.unshift(...held);
  }

  /** 緊急隱藏開關。解除時若還在唱歌或倒數中，照原本的時機等。 */
  function setHidden(next) {
    if (hidden === !!next) return;
    hidden = !!next;
    audience?.visibilityChanged();
    if (hidden) {
      holdQueued();
      // 試播不留到解除後才突然演出
      for (let i = queue.length - 1; i >= 0; i -= 1) if (queue[i].bypassWait) queue.splice(i, 1);
      finishActive();
    } else if (releaseTimer === null && !(songPlaying && settings.alerts.timing.singing === 'wait')) {
      releaseWaiting();
    }
    playNext();
    emitStatus();
  }

  function clearWaiting() {
    clearReleaseTimer();
    waiting.length = 0;
    emitStatus();
    return true;
  }

  /**
   * 歌曲狀態（由播放 handler 呼叫）。playing=true：開始唱；false 時 reason 是 'pause'（暫停）或 'end'（唱完、停止、換歌待命）。
   * 開始唱的那一刻，佇列裡還沒開演的全畫面演出也退回等待（正在演的那一個讓它演完）。
   */
  function setSongState(playing, reason = 'end') {
    const next = !!playing;
    if (next) {
      clearReleaseTimer();
      if (settings.alerts.timing.singing === 'wait') holdQueued();
      songPlaying = true;
      emitStatus();
      return;
    }
    const changed = songPlaying;
    songPlaying = false;
    if (waiting.length && (changed || !releaseTimer)) {
      clearReleaseTimer();
      const sec = reason === 'pause' ? settings.alerts.timing.pauseDelaySec : settings.alerts.timing.endDelaySec;
      releaseAt = now() + sec * 1000;
      releaseTimer = timers.setTimeout(() => { releaseTimer = null; releaseAt = 0; releaseWaiting(); }, sec * 1000);
      if (releaseTimer && typeof releaseTimer.unref === 'function') releaseTimer.unref();
    }
    emitStatus();
  }

  function finishActive(natural = false) {
    if (activeTimer) { timers.clearTimeout(activeTimer); activeTimer = null; }
    if (!active) return;
    const done = active;
    active = null;
    send('overlay-show:clear', { id: done.id, kind: done.kind }, done.output);
    // A sequence occupies at most one slot. Offer the next page to the
    // FIFO after pending alerts. Skip, clear and emergency hide end it.
    if (natural && !hidden && done.sequence) {
      const live = done.sequence.next();
      if (live) enqueue({
        kind:done.kind, durationMs:done.durationMs, fixed:true, requiresDesign:true,
        owner:done.owner, sequence:done.sequence, payload:{...done.payload,live:Events.live(live)},
      });
    }
    playNext();
  }

  function cancelMergeTimer() {
    if (mergeTimer !== null) timers.clearTimeout(mergeTimer);
    mergeTimer = null;
  }

  function playNext() {
    cancelMergeTimer();
    if (hidden || active || !queue.length) return;
    // A bounded window starts at the first accepted event. Keep its place
    // in the existing FIFO so hiding, singing, clearing and limits still work.
    const first = queue[0];
    const delay = first.merge && first.merge.until - now();
    if (delay > 0) {
      mergeTimer = timers.setTimeout(() => {
        mergeTimer = null;
        delete first.merge;
        playNext();
      }, delay);
      mergeTimer?.unref?.();
      return;
    }
    delete first.merge;
    // 已開演的項目留在原來源；切換設定從下一場開始，clear 仍送回原來源。
    active = { ...queue.shift(), output: settings.output };
    if (active.kind === KIND_DONATION) {
      const holdSec = queue.length || waiting.length ? 0 : active.holdSec;
      active.durationMs = active.baseDurationMs + Math.round(holdSec * 1000);
      active.payload = { ...active.payload, holdSec };
    }
    send('overlay-show:play', {
      id: active.id,
      kind: active.kind,
      durationMs: active.durationMs,
      anchor: active.kind === KIND_RAID ? settings.raid.anchor : settings.postcard.anchor,
      payload: active.payload,
    }, active.output);
    // 卡片多留一點讓退場動畫跑完；全畫面演出要等舞台載入，留更多。
    activeTimer = timers.setTimeout(() => finishActive(true), active.durationMs + ((active.kind === KIND_ALERT || active.kind === KIND_DONATION) ? ALERT_START_SLACK_MS : 600));
    if (activeTimer && typeof activeTimer.unref === 'function') activeTimer.unref();
  }

  // 保留門檻、匿名與留言規則。進入佇列時固定模板版本，等待期間改稿不影響已排入的演出。
  function applyDesign(show, design) {
    if (!design) return;
    const { tier, variant, event, duration } = design;
    const payload = show.payload;
    if (show.kind === KIND_RAID) {
      show.kind = KIND_ALERT;
      payload.n = payload.viewers;
      payload.volume = settings.alerts.volume;
    }
    delete payload.titleOverride;
    if (event === 'follow') payload.titleOverride = (catalogs[getLocale()] || catalogs[DEFAULT_LOCALE])['alertShow.followTitle'];
    Object.assign(payload, { design, tier, variant, eventType: event });
    show.durationMs = Math.round(duration * 1000);
    if (show.kind === KIND_DONATION) {
      show.baseDurationMs = show.durationMs;
      show.holdSec = 0;
    }
  }

  // Only the display copy is accumulated. The input event, ID deduplication,
  // payment amount, receipt and source accounting are never written here.
  function combine(target, incoming) {
    const p = target.payload;
    if (p.eventType === 'donation') {
      p.amount = Math.round((p.amount + incoming.amount) * 1e6) / 1e6;
      p.amountText = donationTiers.formatAmount(p.amount, p.currency);
    } else if (p.eventType === 'raid' || p.eventType === 'gift') {
      p.n = Math.min(LIMITS.alertCountMax, p.n + (incoming.viewers ?? incoming.n));
      if (p.viewers != null) p.viewers = p.n;
    } else if (p.live) {
      if (p.eventType==='bits') p.live.bits += incoming.live.bits;
      else if (p.eventType==='reward') p.live.points += incoming.live.points;
      else if (p.eventType==='superchat') {
        p.amount = Math.round((p.amount + incoming.amount)*1e6)/1e6;
        p.amountText = donationTiers.formatAmount(p.amount,p.currency);
      } else if (Events.activities.includes(p.eventType)) p.live = incoming.live;
      p.n = Math.min(LIMITS.alertCountMax,(p.n||0)+(incoming.n||0));
    } else {
      p.n = (p.n || 1) + 1;
      if (p.eventType === 'resub') p.months = Math.max(p.months, incoming.months);
    }
    if (incoming.message && p.message !== incoming.message) {
      p.message = cleanText([p.message, incoming.message].filter(Boolean).join(' / '), TEXT_LIMITS.message);
    }
    updateSummary(target.summary, p);
    queueStatus();
    return target.id;
  }

  function enqueue(show, meta = {}) {
    let remember;
    if (designs && !show.bypassWait && !show.fixed && show.kind !== KIND_POSTCARD) {
      const p = show.payload;
      const type = show.kind === KIND_RAID ? 'raid' : p.eventType;
      let design;
      const list = designs.rulesFor?.(type);
      if (list?.length) {
        const at = now();
        const history = simulated(meta) ? simulationState : ruleState;
        const anonymous = !!p.anonymous || !p.name;
        const sample = { ...p.live, event: type, name: p.name, anonymous, count: p.n, viewers: p.viewers ?? p.n,
          amountTwd: donationTiers.toTwd(p.amount, p.currency), months: p.months };
        // Never expose a viewer ID or a rule condition on the public socket.
        // Native gifts share the same design across providers. Keep their
        // merge windows separate without adding provider data to OBS.
        const key = JSON.stringify([anonymous, anonymous ? '' : String(meta.userId || '').slice(0, 128), anonymous ? '' : p.name.toLowerCase(),
          p.source || meta.source || 'twitch', p.currency, p.live?.key, p.live?.phase, simulated(meta)]);
        const selected = rules.select(list, sample, {
          at, random, previous: rule => history.get(rule),
          pending: rule => {
            const eligible = s => s.merge?.rule === rule && s.merge.until > at && s.merge.key === key;
            return queue.find(eligible) || waiting.find(eligible);
          },
        });
        if (selected?.open) return combine(selected.open, p);
        if (selected) {
          const { id, rule } = selected;
          design = designs.playbackDesign({ id });
          if (design?.event === type) {
            if (rule.mergeSec) show.merge = { rule, key, until: at + rule.mergeSec * 1000 };
            remember = () => history.set(rule, { id, at });
          } else design = null;
        }
      }
      applyDesign(show, design || designs.playbackDesign({ event: type }));
    }
    if (show.requiresDesign && !show.payload.design) return null;
    // Keep newly arriving shows in the same FIFO while held shows count down.
    // A preview or a request postcard still bypasses this wait.
    if ((hidden || ((songPlaying || releaseTimer !== null) && settings.alerts.timing.singing === 'wait')) && holdsForSong(show)) {
      if (waiting.length >= MAX_WAITING) return null;
      const held = accepted(show, meta);
      waiting.push(held);
      remember?.();
      emitStatus();
      return held.id;
    }
    if (queue.length >= MAX_QUEUE) return null;
    const full = accepted(show, meta);
    queue.push(full);
    remember?.();
    playNext();
    if (active?.id !== full.id) queueStatus();
    return full.id;
  }

  function isWaiting(id) {
    return waiting.some((show) => show.id === id);
  }

  function rememberEvent(eventId) {
    if (!eventId) return false;
    if (seenEvents.includes(eventId)) return true;
    seenEvents.push(eventId);
    if (seenEvents.length > MAX_SEEN_EVENTS) seenEvents.shift();
    return false;
  }

  // ─── 訂閱／贈訂／揪團的全畫面演出 ───

  /** 從這一級「沒被停用」的演出裡挑一種；有兩種以上時不跟上一次重複。 */
  function pickVariant(tierId) {
    const tier = TIER_BY_ID.get(tierId);
    let pool = tier.variants.map((variant) => variant.index).filter((index) => !settings.alerts.off.includes(`${tierId}:${index}`));
    if (!pool.length) pool = [0];
    const last = lastVariant.get(tierId);
    if (pool.length > 1 && last != null) pool = pool.filter((index) => index !== last);
    const pick = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    lastVariant.set(tierId, pick);
    return pick;
  }

  function enqueueAlert(tierId, { variant = null, count = 0, name = '', bypassWait = false, eventType, months, message, eventId, userId, source } = {}) {
    const tier = TIER_BY_ID.get(tierId);
    if (!tier) return null;
    const type = tier.id === 'sub' && ['follow', 'resub'].includes(eventType) ? eventType : tier.group;
    // 追隨沿用滑入卡片，避免隨機抽到寫死訂閱文案的場景。
    const index = type === 'follow' ? 0 : (Number.isInteger(variant) && tier.variants[variant] ? variant : pickVariant(tierId));
    const titleOverride = type === 'follow'
      ? (catalogs[getLocale()] || catalogs[DEFAULT_LOCALE])['alertShow.followTitle']
      : themeTitleFor(tier.variants[index].theme);
    return enqueue({
      kind: KIND_ALERT,
      bypassWait,
      durationMs: Math.round(tier.variants[index].dur * 1000),
      payload: {
        tier: tierId,
        variant: index,
        eventType: type,
        ...(type === 'resub' ? { months: clampInt(months, 0, 0, 1200), message: cleanText(message, TEXT_LIMITS.message) } : {}),
        n: tierId === 'sub' ? 0 : clampInt(count, 1, 1, LIMITS.alertCountMax),
        name: cleanText(name, TEXT_LIMITS.name),
        volume: settings.alerts.volume,
        ...(titleOverride ? { titleOverride } : {}),
      },
    }, { eventId, userId, source });
  }

  /** 主題的自訂標題（只有 donation-tiers 的 TITLE_THEMES 有）；沒填或不是可自訂的主題就是空字串。 */
  function themeTitleFor(theme) {
    if (!Number.isInteger(theme)) return '';
    return settings.donations.themeTitles?.[String(theme)] || '';
  }

  /**
   * Twitch 的訂閱類通知。type：sub（新訂閱）／resub（續訂分享）／gift（贈訂，count＝這一次送出的份數）。
   * 匿名贈訂 name 留空，畫面上顯示各語言的「觀眾」。
   */
  // 面板的「模擬事件」（eventId 以 sim- 開頭）跟試播一樣是在設定頁測試，不算真的用到
  const simulated = (event) => String(event?.eventId || '').startsWith('sim-');

  function handleSupport(event = {}) {
    const result = queueSupport(event);
    if (Events.native.includes(event.type) && !['unknown-type','no-name'].includes(result.reason))
      observe({...event,source:event.source||'twitch'});
    return simulated(event) ? result : noteRealShow('alert', result);
  }

  function queueFollow({ name, userId, eventId }) {
    if (!settings.alerts.followEnabled) return { ok: false, reason: 'disabled' };
    const viewer = cleanText(name, TEXT_LIMITS.name);
    if (!viewer) return { ok: false, reason: 'no-name' };
    const key = String(userId || viewer.toLowerCase());
    const at = now();
    const real = !simulated({ eventId });
    if (real) {
      let burst = 0;
      for (const [id, time] of recentFollowers) {
        if (at - time >= FOLLOW_USER_COOLDOWN_MS) recentFollowers.delete(id);
        else if (at - time < FOLLOW_BURST_MS) burst += 1;
      }
      if (recentFollowers.has(key)) return { ok: false, reason: 'duplicate' };
      const pending = [...waiting, ...queue].filter(item => item.payload.eventType === 'follow').length;
      if (burst >= MAX_FOLLOWS || pending >= MAX_FOLLOWS) return { ok: false, reason: 'rate-limit' };
    }
    const id = enqueueAlert('sub', { eventType: 'follow', name: viewer, eventId, userId });
    if (id && real) recentFollowers.set(key, at);
    return id ? { ok: true, id, tier: 'sub', eventType: 'follow', waiting: isWaiting(id) } : { ok: false, reason: 'queue-full' };
  }

  function queueSupport({ eventId = '', type = '', name = '', count = 1, userId, months, message, anonymous, source } = {}) {
    if (!['sub', 'resub', 'gift', 'follow'].includes(type)) return { ok: false, reason: 'unknown-type' };
    if (rememberEvent(String(eventId || ''))) return { ok: false, reason: 'duplicate' };
    if (anonymous) { name = ''; message = ''; }
    if (type === 'follow') return queueFollow({ name, userId, eventId });
    if (type === 'gift') {
      if (!settings.alerts.giftEnabled) return { ok: false, reason: 'disabled' };
      const total = Math.max(1, Math.floor(Number(count) || 1));
      const tierId = enabledTier(tierForCount(total, 'g1', GIFT_STEPS, settings.alerts.giftMin), 'g1', GIFT_STEPS, settings.alerts.tierOff);
      if (!tierId) return { ok: false, reason: 'tier-off' };
      const id = enqueueAlert(tierId, { count: total, name, eventId, userId, source: source === 'youtube' ? 'youtube' : 'twitch' });
      return id ? { ok: true, id, tier: tierId, waiting: isWaiting(id) } : { ok: false, reason: 'queue-full' };
    }
    if (!settings.alerts.subEnabled) return { ok: false, reason: 'disabled' };
    const id = enqueueAlert('sub', { name, eventType: type, months, message, eventId, userId });
    return id ? { ok: true, id, tier: 'sub', waiting: isWaiting(id) } : { ok: false, reason: 'queue-full' };
  }

  // ─── 斗內 ───

  function hasVisual(tierId, theme) {
    return !!donationVisuals.get(tierId)?.variants.some((variant) => variant.index === theme);
  }

  /** 這個主題在這一級還沒有畫面時，暫用最近一個有這主題畫面的級數（先往下找、再往上找）；整個都沒畫面就照原級。 */
  function visualTierFor(tierId, theme) {
    if (hasVisual(tierId, theme)) return tierId;
    const order = donationTiers.DONATION_TIERS;
    const at = order.indexOf(tierId);
    for (let i = at - 1; i >= 0; i -= 1) if (hasVisual(order[i], theme)) return order[i];
    for (let i = at + 1; i < order.length; i += 1) if (hasVisual(order[i], theme)) return order[i];
    return tierId;
  }

  /** catalog 裡出現過的主題（任何一級有畫面就算）；還沒有斗內畫面時用預設三個。 */
  function donationThemes() {
    const seen = new Set();
    for (const tier of donationVisuals.values()) for (const variant of tier.variants) seen.add(variant.index);
    return seen.size ? [...seen].sort((a, b) => a - b) : [...donationTiers.DONATION_THEMES];
  }

  /**
   * 先挑主題、再找畫面：在主播沒取消的主題裡隨機（同一金額級數不連續重複），全取消就演第一個。
   * 指定 preferred（試播）就照指定的演。這樣主播只勾新主題時，小額斗內也演新主題，不會跑回取消掉的主題。
   */
  function pickDonationTheme(tierId, preferred) {
    const available = donationThemes();
    if (Number.isInteger(preferred) && available.includes(preferred)) return preferred;
    let pool = available.filter((index) => !settings.donations.themesOff.includes(index));
    if (!pool.length) pool = [available[0]];
    const key = `donation:${tierId}`;
    const last = lastVariant.get(key);
    if (pool.length > 1 && last != null) pool = pool.filter((index) => index !== last);
    const pick = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    lastVariant.set(key, pick);
    return pick;
  }

  function donationVariant(visualTier, theme) {
    return donationVisuals.get(visualTier)?.variants.find((item) => item.index === theme);
  }

  function donationHoldSec(variant, sec) {
    return variant?.hold === true ? snapHoldSec(sec, variant.holdStep) : 0;
  }

  function donationBaseDurationMs(visualTier, variant) {
    const sec = Number(variant?.dur);
    return Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : donationTiers.TIER_DURATION_MS[visualTier];
  }

  function enqueueDonation(event, { bypassWait = false, force = false, variant = null } = {}) {
    const cfg = settings.donations;
    const twd = donationTiers.toTwd(event.amount, event.currency);
    if (!force && twd < cfg.minTwd) return { ok: false, reason: 'below-min' };
    const tierId = donationTiers.tierForTwd(twd, cfg.steps);
    const theme = pickDonationTheme(tierId, variant);
    const visualTier = visualTierFor(tierId, theme);
    const chosenVariant = donationVariant(visualTier, theme);
    const titleOverride = themeTitleFor(theme);
    const id = enqueue({
      kind: KIND_DONATION,
      bypassWait,
      baseDurationMs: donationBaseDurationMs(visualTier, chosenVariant),
      holdSec: donationHoldSec(chosenVariant, cfg.holdExtraSec),
      payload: {
        tier: visualTier,
        eventType: 'donation',
        level: tierId,
        variant: theme,
        name: event.anonymous ? '' : cleanText(event.name, TEXT_LIMITS.name),
        anonymous: !!event.anonymous,
        amount: event.amount,
        currency: event.currency,
        amountText: donationTiers.formatAmount(event.amount, event.currency),
        message: cfg.showMessage ? cleanText(event.message, TEXT_LIMITS.message) : '',
        source: event.source,
        volume: settings.alerts.volume,
        ...(titleOverride ? { titleOverride } : {}),
      },
    }, event);
    return id ? { ok: true, id, tier: tierId, waiting: isWaiting(id) } : { ok: false, reason: 'queue-full' };
  }

  /** 各來源的斗內（手動觸發、NekoLive）都走這裡：看總開關、去重、最低金額。 */
  function handleDonation(input = {}) {
    const result = queueDonation(input);
    const event = donationTiers.toDonationEvent(input);
    if (event.amount>0 && !simulated(input) && observe({...event,type:'donation',currency:input.currency ?? 'TWD',at:input.at})) result.credited = true;
    return noteRealShow('donation', result);
  }

  function queueDonation(input = {}) {
    const event = donationTiers.toDonationEvent(input);
    if (event.eventId && rememberEvent(event.eventId)) return { ok: false, reason: 'duplicate' };
    if (!settings.donations.enabled) return { ok: false, reason: 'disabled' };
    if (!(event.amount > 0)) return { ok: false, reason: 'no-amount' };
    return enqueueDonation(event);
  }

  // ─── 揪團感謝 ───

  function handleRaid(event = {}) {
    const result = queueRaid(event);
    if (event.viewers>0) observe({...event, type:'raid',source:'twitch',name:event.fromName,count:event.viewers});
    return simulated(event) ? result : noteRealShow('alert', result);
  }

  function queueRaid({ eventId = '', fromName = '', viewers = 0 } = {}) {
    if (rememberEvent(String(eventId || ''))) return { ok: false, reason: 'duplicate' };
    if (!settings.raid.enabled) return { ok: false, reason: 'disabled' };
    const count = Math.max(0, Math.floor(Number(viewers) || 0));
    if (count < settings.raid.minViewers) return { ok: false, reason: 'below-min' };
    const name = cleanText(fromName, TEXT_LIMITS.channel);
    if (!name) return { ok: false, reason: 'no-name' };
    if (settings.raid.mode === 'show') {
      const tierId = enabledTier(tierForCount(count, 'r1', RAID_STEPS, settings.alerts.raidMin), 'r1', RAID_STEPS, settings.alerts.tierOff);
      if (!tierId) return { ok: false, reason: 'tier-off' };
      const showId = enqueueAlert(tierId, { count: Math.max(1, count), name, eventId });
      return showId ? { ok: true, id: showId, tier: tierId, waiting: isWaiting(showId) } : { ok: false, reason: 'queue-full' };
    }
    const id = enqueue({
      kind: KIND_RAID,
      durationMs: settings.raid.durationSec * 1000,
      payload: { name, viewers: count, style: settings.raid.style, eventType: 'raid' },
    }, { eventId });
    return id ? { ok: true, id, waiting: isWaiting(id) } : { ok: false, reason: 'queue-full' };
  }

  // New providers, goal milestones and one-shot activity cues use the same
  // FIFO, wait/duck policy and rule selector as the original six events.
  function cancelAudience(owner) {
    if (!owner) return;
    for (const list of [queue,waiting]) {
      for (let i=list.length-1;i>=0;i--) if (list[i].owner === owner) list.splice(i,1);
    }
    if (active?.owner === owner) finishActive();
    emitStatus();
  }
  function handleAudience(input = {}, { design, fixed = false, owner, sequence } = {}) {
    const type = input.type;
    if (!Events.events.includes(type)) return {ok:false,reason:'unknown-type'};
    if (input.eventId && rememberEvent(String(input.eventId))) return {ok:false,reason:'duplicate'};
    const anonymous = !!input.anonymous;
    const payload = {
      eventType:type, volume:settings.alerts.volume,
      name:anonymous?'':cleanText(input.name,TEXT_LIMITS.name), anonymous,
      message:anonymous?'':cleanText(input.message,TEXT_LIMITS.message),
      source:cleanText(input.source,32), n:clampInt(input.count,1,0,LIMITS.alertCountMax),
      months:clampInt(input.months,0,0,1200),
      amount:Events.number(input.amount),amountText:cleanText(input.amountText,40),
      currency:cleanText(input.currency,8),
      live:Events.live(input.live || input),
    };
    if (sequence && (hidden || !owner || !fixed || typeof sequence.next !== 'function' ||
        active?.owner === owner || queue.some(row => row.owner === owner) || waiting.some(row => row.owner === owner))) {
      return {ok:false, reason:'unavailable'};
    }
    const show = { kind:KIND_ALERT, payload, fixed, requiresDesign:true, owner, sequence };
    if (design) applyDesign(show,design);
    const id = enqueue(show,input);
    return id ? {ok:true,id,waiting:isWaiting(id)} : {ok:false,reason:payload.design?'queue-full':'no-design'};
  }

  // ─── 點歌明信片 ───

  /** 主播核准且勾了「允許留言上畫面」才呼叫。message 空白就不登記。 */
  function armPostcard(entryId, { title = '', artist = '', name = '', message = '' } = {}) {
    const key = String(entryId || '');
    const text = cleanText(message, TEXT_LIMITS.message);
    if (!key || !text) return false;
    if (!armed.has(key) && armed.size >= MAX_ARMED_POSTCARDS) {
      armed.delete(armed.keys().next().value);
    }
    armed.set(key, {
      title: cleanText(title, TEXT_LIMITS.title),
      artist: cleanText(artist, TEXT_LIMITS.artist),
      name: cleanText(name, TEXT_LIMITS.name),
      message: text,
    });
    shownEntries.delete(key);
    return true;
  }

  function dropPostcard(entryId) {
    armed.delete(String(entryId || ''));
  }

  function removePostcards() {
    const before = queue.length;
    for (let i = queue.length - 1; i >= 0; i -= 1) {
      if (queue[i].kind === KIND_POSTCARD) queue.splice(i, 1);
    }
    if (active && active.kind === KIND_POSTCARD) finishActive();
    else if (queue.length !== before) queueStatus();
  }

  /** 換歌／停止／清空：立刻收掉明信片，不留上一首的卡。 */
  function onTrackChanged() {
    removePostcards();
  }

  /** 歌曲真的開始播放（含暫停後再播）：登記過、還沒演過的明信片在這時播一次。 */
  function onTrackPlaying(track) {
    const key = String(track?.entryId || '');
    if (!key || shownEntries.has(key)) return null;
    const card = armed.get(key);
    if (!card) return null;
    armed.delete(key);
    shownEntries.add(key);
    if (shownEntries.size > MAX_ARMED_POSTCARDS * 2) shownEntries.delete(shownEntries.values().next().value);
    return enqueue({
      kind: KIND_POSTCARD,
      durationMs: settings.postcard.durationSec * 1000,
      payload: {
        title: card.title || cleanText(track.title, TEXT_LIMITS.title),
        artist: card.artist || cleanText(track.artist, TEXT_LIMITS.artist),
        name: card.name,
        message: card.message,
        style: settings.postcard.style,
      },
    });
  }

  // ─── 主播操作 ───

  function skip() {
    if (!active && mergeTimer !== null) {
      queue.shift();
      playNext();
      if (!active) queueStatus();
    } else finishActive();
    return true;
  }

  function clearAll() {
    cancelMergeTimer();
    queue.length = 0;
    waiting.length = 0;
    clearReleaseTimer();
    finishActive();
    emitStatus();
  }

  /** 測試演出：不看啟用開關、不看人數門檻，也不進去重表。 */
  function test(kind, options = {}) {
    if (hidden) return null; // 隱藏中看不到，排進去只會在解除時突然演出
    if (kind === KIND_ALERT && options.designId) {
      const design = designs?.playbackDesign({ id: options.designId, draft:true });
      if (!design) return null;
      const donation = design.event === 'donation';
      const show = {
        kind: donation ? KIND_DONATION : KIND_ALERT, bypassWait: true,
        payload: {
          name: cleanText(options.name, TEXT_LIMITS.name), volume: settings.alerts.volume,
          n: clampInt(options.count, 1, 1, LIMITS.alertCountMax),
          months: clampInt(options.months, 0, 0, 1200),
          message: cleanText(options.message, TEXT_LIMITS.message),
          amountText: cleanText(options.amountText, 24),
          ...(options.live ? {live:Events.live(options.live)} : {}),
        },
      };
      applyDesign(show, design);
      return enqueue(show);
    }
    if (kind === KIND_ALERT) {
      const tier = TIER_BY_ID.get(String(options.tier || ''));
      if (!tier) return null;
      const fallback = tier.group === 'gift'
        ? (tier.id === 'g1' ? 1 : settings.alerts.giftMin[tier.id])
        : (tier.group === 'raid' ? (tier.id === 'r1' ? Math.max(1, settings.raid.minViewers) : settings.alerts.raidMin[tier.id]) : 0);
      const variant = Number(options.variant);
      return enqueueAlert(tier.id, {
        bypassWait: true, // 試播是主播自己按的，馬上演
        eventType: options.eventType, months: options.months, message: options.message,
        variant: Number.isInteger(variant) ? variant : null,
        count: clampInt(options.count, fallback, 1, LIMITS.alertCountMax),
        name: options.name == null || options.name === '' ? 'SampleViewer' : options.name,
      });
    }
    if (kind === KIND_RAID) {
      if (settings.raid.mode === 'show') {
        const tierId = tierForCount(23, 'r1', RAID_STEPS, settings.alerts.raidMin);
        return enqueueAlert(tierId, { count: 23, name: 'SampleChannel', bypassWait: true });
      }
      return enqueue({ kind: KIND_RAID, bypassWait: true, durationMs: settings.raid.durationSec * 1000, payload: { name: 'SampleChannel', viewers: 23, style: settings.raid.style, eventType: 'raid' } });
    }
    if (kind === KIND_DONATION) {
      // 試播：不看總開關與最低金額，馬上演；金額沒填就用該級門檻
      const tierId = donationTiers.DONATION_TIERS.includes(options.tier) ? options.tier : 'd1';
      const amount = Number(options.amount) > 0
        ? Number(options.amount)
        : (tierId === 'd1' ? Math.max(1, settings.donations.minTwd) : settings.donations.steps[tierId]);
      const event = donationTiers.toDonationEvent({
        source: 'manual',
        name: options.name == null || options.name === '' ? 'SampleViewer' : options.name,
        amount,
        currency: options.currency || 'TWD',
        message: options.message == null ? 'Thanks for the stream!' : options.message,
      });
      const theme = options.variant == null || options.variant === '' ? null : Number(options.variant);
      const result = enqueueDonation(event, { bypassWait: true, force: true, variant: Number.isInteger(theme) ? theme : null });
      return result.ok ? result.id : null;
    }
    if (kind === KIND_POSTCARD) {
      return enqueue({
        kind: KIND_POSTCARD, bypassWait: true,
        durationMs: settings.postcard.durationSec * 1000,
        payload: { title: 'Sample Song', artist: 'Sample Artist', name: 'Sample', message: 'Thanks for the stream! Please sing this one for my friend.', style: settings.postcard.style },
      });
    }
    return null;
  }

  function snapshot() {
    return { active: active ? { id: active.id, kind: active.kind } : null, queued: queue.length, armed: armed.size, waiting: waiting.length, songPlaying };
  }

  return {
    getSettings, updateSettings,
    attachAudience, audienceSnapshot, handleAudience, cancelAudience, handleRaid, handleSupport, handleDonation, armPostcard, dropPostcard, onTrackChanged, onTrackPlaying,
    skip, clearAll, test, snapshot, overview,
    setSongState, setHidden, releaseWaiting, clearWaiting, status,
  };
}

module.exports = {
  createOverlayShow, normalizeSettings, cleanText,
  DEFAULTS, LIMITS, ANCHORS, RAID_STYLES, RAID_MODES, POSTCARD_STYLES, KIND_POSTCARD, KIND_RAID, KIND_ALERT, KIND_DONATION, MAX_QUEUE,
  CATALOG, GIFT_STEPS, RAID_STEPS, tierForCount, MAX_WAITING, snapHoldSec,
};
