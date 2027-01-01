'use strict';

/**
 * 遙測欄位登錄表 —— 這份檔案是「日彙總到底會送出哪些欄位」的單一事實來源。
 *
 * 為什麼要有這個檔案：
 * 自動送出的日彙總沒有「送出前預覽」把關（那是問題回報 §7.6 才有的），
 * 所以唯一的防線就是**封閉白名單**。任何不在本表內的 key 會在本機被丟棄，
 * 接收端也會再擋一次。這樣才能保證程式不會偷偷多送一個 EULA 沒寫到的欄位。
 *
 * 鐵則（違反就等於打破 EULA §7.7 對使用者的承諾）：
 * 1. 絕不可送 error.message、堆疊、檔名、路徑、網址、歌名、歌詞、播放清單。
 *    yt-dlp 與 ffmpeg 的錯誤訊息慣性內嵌網址與路徑，路徑會帶出 Windows 使用者名稱。
 *    → 一律先 mapError() 轉成本表的封閉錯誤碼，對不上就歸 'other'。
 * 2. 絕不可在本通道送 YouTube 影片 ID。§7.8 偏移回饋另有獨立同意與獨立用途，
 *    兩邊都送會讓「失敗事件」與「特定影片」可被對應，破壞各自的目的限制。
 * 3. 硬體資訊一律分桶（GPU 只到廠牌＋世代、VRAM 只到區間）。
 *    精確型號字串在小樣本裡近乎唯一值；需要精確值時走 §7.6 問題回報。
 * 4. 不送時間戳。是哪一天就夠了——逐事件時間等於交出直播時段表。
 *
 * 改這裡 = 改 EULA。改動前先看 docs/EULA-FUTURE-COLLECTION.md。
 */

/** 當日是否用過某功能（只送用過／沒用過，不送次數與時間） */
const FEATURES = Object.freeze([
  'remote_control',
  'twitch_request',
  'obs_setlist',
  'obs_display',
  'pitch_shift',
  'tempo_shift',
  'media_library',
  'ai_separation',
  'lyrics_offset_edit',
  // EULA §7.9(b)（2.4.0 起）：近幾版新增的功能。各自在「真的用到」的那一刻記，不是打開設定頁就算。
  ...featuresSince240(),
  // EULA §7.9(b)（2.5.0 起）：v1.3.3／v1.3.4 新增的功能。
  ...featuresSince250(),
  // EULA §7.9(b)（2.6.0 起）：Live Stage、人聲混音、演唱收藏卡。
  ...featuresSince260(),
  ...featuresSince270(),
]);

/**
 * 2.4.0 起新增的功能旗標。用函式包起來只是為了讓 FEATURES 宣告時就能展開，
 * 同時讓 KEY_DISCLOSED_SINCE 用同一份清單登記揭露版本，兩邊不會各寫一份而漂移。
 */
function featuresSince240() {
  return [
    'song_request_page',   // 公開點歌頁：有觀眾從點歌頁送出點歌
    'audience_overlay',    // OBS 觀眾演出來源：正式來源連上（面板預覽不算）
    'alert_show',          // 訂閱／贈訂／揪團演出：真的有事件排進演出（試播不算）
    'donation_show',       // 斗內演出：真的有斗內排進演出（試播不算）
    'custom_template_import', // 匯入客製歌詞模板：安裝成功
    'dual_audio',          // 雙路音訊輸出：以雙路路由開始播一首歌
    'practice',            // 練唱：完成或停止一次練唱（任何長度、任何來源）
    'section_analysis',    // 已收掉（2026-12-24）：新版不再送；舊版仍會送，白名單不可刪，否則舊版整包統計被拒收
    'auto_sync',           // 自動對時：對一首有人聲檔的歌執行自動對時
    'precise_sync',        // 精準對時：自動對時時真的用到逐句對齊模型
    'prompter',            // 跟唱視圖：跟唱頁連上
    'spout_output',        // Spout 輸出：Spout 歌詞輸出連上
    'quick_templates',     // 快捷歌詞模板：按快捷槽位或快捷鍵套用模板
    'bgm',                 // 背景音樂：BGM 開始播放
  ];
}

/** 2.5.0 起新增的功能旗標（v1.3.3／v1.3.4）。 */
function featuresSince250() {
  return [
    'player_mode',             // 播放模式：實際開始播放一首歌
    'christmas_event',         // 聖誕活動：聖誕疊加層連上或收到活動斗內
    'christmas_cards',         // 聖誕卡：成功送出或產生聖誕卡
    'setlist_single_mode',     // 歌單單曲模式：套用單曲顯示模式或正式歌單來源以單曲模式連線
    'song_key_preset',         // 歌曲調性快速變調：點擊男調／女調／適合我的調建議
    'machine_backup',          // 換機備份還原：匯出備份檔或排程還原
    'youtube_account_backup',  // YouTube 帳號單次備援：直播匯入／檢查／掃描明確啟用單次帳號重試
  ];
}

/** 2.6.0 起新增的功能旗標（1.3.4 之後的版本）。 */
function featuresSince260() {
  return [
    'live_stage',         // Live Stage：導播台開啟成功
    'live_stage_output',  // Live Stage：播歌時舞台畫面正在輸出給 OBS
    'vocal_mixer',        // 人聲混音：引擎啟動成功（只錄一段試聽不算）
    'vocal_obs',          // 人聲混音：處理後的聲音真的送進 OBS
    'card_open',          // 演唱收藏卡：開封一張正式卡
    'card_drop',          // 演唱收藏卡：成功開始發放給觀眾
    'card_show',          // 演唱收藏卡：觀眾秀卡真的在 OBS 演出（排版測試不算）
  ];
}

/* 2.7.0 §7.9(b) 只記當日是否使用，不記名稱、來源、參數或使用次數。 */
function featuresSince270() {
  return ['alert_design', 'youtube_alert', 'vocal_harmony', 'custom_stage'];
}

/** 只能由桌面控制面板回報的功能（只有面板自己知道有沒有發生）；伺服器只收這幾個名字。 */
const PANEL_REPORTED_FEATURES = Object.freeze([
  'dual_audio', 'practice', 'quick_templates',
  'live_stage', 'live_stage_output', 'vocal_mixer', 'vocal_obs',
  'vocal_harmony', 'custom_stage',
]);

/** 有成功／失敗率的功能族。每族都必須同時有 attempt 與 ok，否則算不出率。 */
const OUTCOME_FAMILIES = Object.freeze(['import', 'lyrics', 'twitch', 'ai', 'stage', 'mixer', 'carddrop']);
/** 成敗只有桌面面板知道的功能族：開啟 Live Stage、啟動混音引擎。發卡由伺服器自己記。 */
const PANEL_REPORTED_FAMILIES = Object.freeze(['stage', 'mixer']);

/** 封閉錯誤碼。對不上的一律 'other'，不可夾帶原文。 */
const ERROR_CODES = Object.freeze({
  import: Object.freeze([
    'ytdlp_missing', 'ytdlp_http_403', 'ytdlp_http_404', 'ytdlp_geo_blocked',
    'ytdlp_private', 'ytdlp_auth_required', 'ytdlp_rate_limited', 'ytdlp_timeout', 'ytdlp_format_unavailable',
    'ffmpeg_missing', 'ffmpeg_failed', 'disk_full', 'network', 'other',
  ]),
  lyrics: Object.freeze(['no_match', 'source_error', 'timeout', 'network', 'other']),
  twitch: Object.freeze(['auth_expired', 'auth_denied', 'rate_limited', 'api_error', 'network', 'other']),
  ai: Object.freeze([
    'runtime_missing', 'oom', 'device_lost', 'unsupported_gpu',
    'timeout', 'cancelled', 'other',
  ]),
  // 開啟導播台：startup 啟動失敗／timeout 太久沒準備好／busy 已開著獨立導播台／crashed 準備好之前就結束
  stage: Object.freeze(['startup', 'timeout', 'busy', 'crashed', 'other']),
  // 啟動混音引擎：使用者還沒選麥克風、自己取消這類情況不算失敗，面板端就不送
  mixer: Object.freeze([
    'engine_missing', 'device_scan', 'input_open', 'output_open', 'bridge_busy', 'exclusive_unavailable',
    'device_error', 'timeout', 'not_running', 'other',
  ]),
  // 發放收藏卡：auth 要重新綁定／stopped 頻道已停止發卡／limited 達到上限／too_large 圖檔過大／service 發卡服務異常
  carddrop: Object.freeze(['auth', 'stopped', 'limited', 'too_large', 'service', 'timeout', 'network', 'other']),
});

/**
 * 歌詞來源命中率。來源名稱是我方常數，不是使用者資料。
 * 必須與 lyrics-engine.js 的 LYRICS_SOURCE_PRIORITY 逐字一致——
 * 這份清單原本是憑空寫的（曾誤含不存在的 'musixmatch'／'local'／'manual'，
 * 且把 'qqmusic' 誤寫成 'qq'），接上呼叫端時才對照原始碼改正。
 */
const LYRIC_SOURCES = Object.freeze(['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'lrclib', 'netease', 'lrcred']);

/** 直播期間高風險事件——對直播主傷害最大的那些 */
const INCIDENTS = Object.freeze([
  'player_error',
  'media_missing',
  'obs_display_disconnect',
  'obs_setlist_disconnect',
  'playback_aborted',
  'ai_resource_exhausted',
  ...incidentsSince260(),
]);

/** 2.6.0 起新增的事故（當天是否發生），全部由桌面面板回報 */
function incidentsSince260() {
  return [
    'stage_crashed',         // 導播台準備好之後意外關閉，或畫面程序當掉
    'stage_gpu_error',       // 導播台的顯示卡程序出錯
    'stage_restore_failed',  // 關閉後沒能還原 VTube Studio 的角色位置
    'mixer_input_lost',      // 混音中麥克風中斷
    'mixer_output_lost',     // 混音中監聽或輸出裝置中斷
    'mixer_dropout',         // 混音連續斷音
    'mixer_stopped',         // 混音引擎因其他原因停止
  ];
}
const PANEL_REPORTED_INCIDENTS = Object.freeze(incidentsSince260());

/**
 * Live Stage 的內建舞台（EULA §7.9(m)）。必須與導播台的舞台清單一致（測試會比對）；
 * 認不得的代號不記。
 */
const STAGE_SCENES = Object.freeze([
  'abyss', 'aurora', 'celestia', 'foundry', 'glacier', 'kagura', 'lumen', 'nocturne', 'noel',
  'philharmonic', 'pocket', 'shore', 'studio', 'tidal', 'vermilion',
]);

/** 必要依賴初始化狀態 */
const DEPENDENCIES = Object.freeze(['ytdlp', 'ffmpeg']);
/**
 * 依賴檢查的結果分類（2.4.0 起細分）：missing 只代表「找不到執行檔」；
 * 檢查逾時是 timeout；其他原因（權限、執行失敗、版本輸出異常）一律 error。
 * 分類只看 spawn 錯誤的結構化欄位（code／killed），不看錯誤訊息。
 */
const DEPENDENCY_STATES = Object.freeze(['ok', 'missing', 'timeout', 'error']);

/**
 * 更新失敗的封閉分類（EULA §7.9(i)，2.4.0 起）。對應更新流程裡真實的失敗點：
 * download 下載更新套件失敗／逾時；verify 簽章、雜湊、套件內容或執行環境驗證不過；
 * disk_full 磁碟空間不足（ENOSPC）；apply 替換檔案失敗並已還原；launch 更新程式
 * 或獨立還原保護沒能啟動；其他一律 other。只從程式內的結構化代碼對應，從不讀錯誤訊息。
 */
const UPDATE_FAILURE_CODES = Object.freeze(['download', 'verify', 'disk_full', 'apply', 'launch', 'other']);
/** 更新與啟動健康度的當日布林（EULA §7.9(i)） */
const UPDATE_EVENTS = Object.freeze(['recovered', 'recovery_failed', 'full_installer_required']);
const STARTUP_STATES = Object.freeze(['clean', 'unclean']);

/**
 * 內建歌詞模板（EULA §7.9(j)）。必須與 public/js/lyric-template-defaults.js 的
 * BUILTIN_TEMPLATE_IDS 一致（測試會比對）；匯入的客製模板一律記成 custom，不送模板 ID。
 */
const LYRIC_TEMPLATES = Object.freeze([
  'classic', 'pulse', 'facet', 'drift', 'aura', 'ktv', 'columnflow', 'paperstrip',
  'mirror', 'lightboard', 'typewriter', 'jizura', 'particle', 'spellbook', 'dewdrop', 'beatblocks',
]);
/** 文字PV（jizura）各設定的值，照 lyric-template-defaults.js 的實際選項 */
const PV_SETTINGS = Object.freeze({
  // left／right 已拿掉，只有舊版程式還會送
  placement: Object.freeze(['left', 'right', 'sides', 'full', 'bottom']),
  flair: Object.freeze(['auto', 'restrained', 'ornate', 'full']),
  parts: Object.freeze(['base', 'extended']),
  back_layer: Object.freeze(['on', 'off']),
  horror: Object.freeze(['off', 'accent', 'dense']),
  motion: Object.freeze(['smooth', 'koma']),
  original: Object.freeze(['on', 'off']),
});
const PV_OPTINS = Object.freeze(['heavy', 'large', 'flashy']);

/** 電腦等級（EULA §7.9(k)）：一律分桶，不送型號、精確容量或版本號 */
const ENV_OS = Object.freeze(['win10', 'win11', 'mac', 'other']);
const ENV_ARCH = Object.freeze(['x64', 'arm64']);
const RAM_BUCKETS = Object.freeze(['lt8g', '8-16g', '16-32g', 'ge32g']);
const CORE_BUCKETS = Object.freeze(['le4', '5-8', '9-16', 'gt16']);
/** 介面語言。key 只能小寫，所以 zh-TW／zh-CN 寫成 zh-tw／zh-cn */
const UI_LANGUAGES = Object.freeze(['zh-tw', 'en', 'ja', 'ko', 'zh-cn', 'es']);
/** 安裝天數（EULA §7.9(l)）：只送區間，首次使用日期本身留在本機 */
const INSTALL_AGE_BUCKETS = Object.freeze(['d0', 'd1-6', 'd7-29', 'd30-89', 'ge90']);

/** 次數分桶：精確次數不改變決策，卻增加指紋面 */
const COUNT_BUCKETS = Object.freeze(['0', '1-2', '3-10', '10+']);

/** AI 分離效能，全部分桶 */
const AI_BACKENDS = Object.freeze(['cuda', 'webgpu', 'directml', 'cpu']);
const GPU_VENDORS = Object.freeze(['nvidia', 'amd', 'intel', 'apple', 'unknown']);
const VRAM_BUCKETS = Object.freeze(['lt4g', '4-6g', '6-8g', 'ge8g', 'unknown']);
// 舊欄位 ai.rtf.<區間>：1.3.2 和更早的版本只有 WebGPU 那條路在記，而且一倍以上不再細分。
// 新版程式不再記這四個，但舊版還在送，白名單要留著（接收端也是）。
const RTF_BUCKETS = Object.freeze(['lt0.1x', '0.1-0.3x', '0.3-1x', 'ge1x']);
// 處理速度（倍速＝音訊長度 ÷ 這次分離花的時間；1 以上＝比歌曲本身快）。
// 依最後完成的運算後端分開記：ai.rtf.<後端>.<區間>。N 卡通常遠高於 1 倍，所以 1 倍以上再分三段。
const SPEED_BACKENDS = Object.freeze(['cuda', 'webgpu', 'cpu']);
const SPEED_BUCKETS = Object.freeze(['lt0.1x', '0.1-0.3x', '0.3-1x', '1-3x', '3-10x', 'ge10x']);
const DURATION_BUCKETS = Object.freeze(['lt3m', '3-6m', '6-10m', 'ge10m']);

/**
 * 練唱分數分布（EULA §7.9(g)，2.1.0 起揭露）：只記「今天落在各分數區間的次數」，
 * 不送單次精確分數、歌名或時間點。用來訂收藏卡的評級門檻與檢查評分是否偏高，
 * 所以門檻附近（90 分以上）切得比較細。
 */
const PRACTICE_SCORE_BUCKETS = Object.freeze([
  'lt50', '50-60', '60-70', '70-75', '75-80', '80-85',
  '85-90', '90-93', '93-95', '95-97', '97-99', 'ge99',
]);
const PRACTICE_MODES = Object.freeze(['relaxed', 'strict']);
const PRACTICE_VERDICTS = Object.freeze(['accurate', 'inaccurate']);
/** 計分不足這麼多秒（例如只唱幾句就停）不列入分布，避免零碎試唱把分布拉歪 */
const PRACTICE_MIN_SCORED_SECONDS = 30;

function practiceScoreBucket(score) {
  const n = Number(score);
  if (!Number.isFinite(n) || n < 50) return 'lt50';
  if (n < 60) return '50-60';
  if (n < 70) return '60-70';
  if (n < 75) return '70-75';
  if (n < 80) return '75-80';
  if (n < 85) return '80-85';
  if (n < 90) return '85-90';
  if (n < 93) return '90-93';
  if (n < 95) return '93-95';
  if (n < 97) return '95-97';
  if (n < 99) return '97-99';
  return 'ge99';
}

function countBucket(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n <= 2) return '1-2';
  if (n <= 10) return '3-10';
  return '10+';
}

function vramBucket(megabytes) {
  const mb = Number(megabytes);
  if (!Number.isFinite(mb) || mb <= 0) return 'unknown';
  if (mb < 4096) return 'lt4g';
  if (mb < 6144) return '4-6g';
  if (mb < 8192) return '6-8g';
  return 'ge8g';
}

/** 處理速度分桶；算不出來（缺音訊長度、時間不合理）回 null，呼叫端就不記，不硬塞進某一桶 */
function speedBucket(factor) {
  const f = Number(factor);
  if (!Number.isFinite(f) || f <= 0) return null;
  if (f < 0.1) return 'lt0.1x';
  if (f < 0.3) return '0.1-0.3x';
  if (f < 1) return '0.3-1x';
  if (f < 3) return '1-3x';
  if (f < 10) return '3-10x';
  return 'ge10x';
}

function durationBucket(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 180) return 'lt3m';
  if (s < 360) return '3-6m';
  if (s < 600) return '6-10m';
  return 'ge10m';
}

/** 更新失敗代碼：只認本表的代碼字串，其他（含任何訊息原文）一律 other */
function updateFailureCode(code) {
  return typeof code === 'string' && UPDATE_FAILURE_CODES.includes(code) ? code : 'other';
}

/**
 * Windows 10 與 11 的核心版本號都是 10.0，只能看組建號：22000 起是 Windows 11。
 * release 是 os.release() 的結果（例如 '10.0.22631'）；只取組建號比大小，不送出。
 */
function osBucket(platform, release) {
  if (platform === 'darwin') return 'mac';
  if (platform !== 'win32') return 'other';
  const parts = String(release || '').split('.').map((part) => Number.parseInt(part, 10));
  if (parts[0] !== 10) return 'other';
  return Number.isFinite(parts[2]) && parts[2] >= 22000 ? 'win11' : 'win10';
}

function archBucket(arch) {
  return ENV_ARCH.includes(arch) ? arch : null;
}

/**
 * 記憶體區間以「標示容量」為準：作業系統回報的總量會被內顯與硬體保留吃掉一些
 * （8GB 的筆電常回報 7.7GB 上下），所以門檻放在 7／14／28 GiB，讓 8GB、16GB、32GB 的
 * 機器落在自己那一格，而不是全部掉到下一格。
 */
function ramBucket(bytes) {
  const gib = Number(bytes) / 1073741824;
  if (!Number.isFinite(gib) || gib <= 0) return null;
  if (gib < 7) return 'lt8g';
  if (gib < 14) return '8-16g';
  if (gib < 28) return '16-32g';
  return 'ge32g';
}

/** 邏輯核心數 */
function coreBucket(count) {
  const n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n <= 4) return 'le4';
  if (n <= 8) return '5-8';
  if (n <= 16) return '9-16';
  return 'gt16';
}

/** 面板語言代碼（zh-TW 等）→ key 用的小寫代碼；不屬於支援的介面語言就不記 */
function uiLanguage(locale) {
  const value = typeof locale === 'string' ? locale.toLowerCase() : '';
  return UI_LANGUAGES.includes(value) ? value : null;
}

/** 首次使用日到今天的天數區間。兩個參數都是 YYYY-MM-DD（UTC 日）。 */
function installAgeBucket(firstDay, today) {
  const from = Date.parse(`${firstDay}T00:00:00.000Z`);
  const to = Date.parse(`${today}T00:00:00.000Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const days = Math.floor((to - from) / 86400000);
  if (days <= 0) return 'd0';
  if (days <= 6) return 'd1-6';
  if (days <= 29) return 'd7-29';
  if (days <= 89) return 'd30-89';
  return 'ge90';
}

/** 歌詞模板 ID → key 用的名字：內建的照原名，其他（客製、未知）一律 custom */
function lyricTemplateKey(id) {
  return LYRIC_TEMPLATES.includes(id) ? id : 'custom';
}

/**
 * 文字PV 目前的設定 → 一組 pv.* key。只讀 lyric-template-defaults.js 定義的那幾個欄位，
 * 認不得的值不記（不會猜，也不會把原值帶出去）。
 */
function pvSettingKeys(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const keys = [];
  const pick = (name, value) => { if (PV_SETTINGS[name].includes(value)) keys.push(`pv.${name}.${value}`); };
  pick('placement', s.jizuraPlacement);
  pick('flair', s.jizuraFlair);
  pick('parts', s.jizuraParts);
  pick('back_layer', s.jizuraBackLayer === true ? 'on' : 'off');
  pick('horror', s.jizuraHorror === true ? (s.jizuraHorrorLevel === 'dense' ? 'dense' : 'accent') : 'off');
  pick('motion', s.jizuraMotion);
  pick('original', s.jizuraOriginal === true ? 'on' : 'off');
  if (s.jizuraHeavy === true) keys.push('pv.optin.heavy');
  if (s.jizuraLarge === true) keys.push('pv.optin.large');
  if (s.jizuraFlashy === true) keys.push('pv.optin.flashy');
  return keys;
}

/**
 * 把任意錯誤轉成封閉錯誤碼。**唯一允許的錯誤入口**。
 * 只讀 code 這種結構化欄位；絕不把 message 原文放進回傳值。
 */
function mapError(family, code) {
  const allowed = ERROR_CODES[family];
  if (!allowed) return null;
  const candidate = typeof code === 'string' ? code.trim().toLowerCase() : '';
  return allowed.includes(candidate) ? candidate : 'other';
}

/** 組出完整的合法 key 集合。本機與接收端都用這一份。 */
function buildAllowedKeys() {
  const keys = [];
  for (const name of FEATURES) keys.push(`feature.${name}`);
  for (const family of OUTCOME_FAMILIES) {
    keys.push(`${family}.attempt`, `${family}.ok`);
    for (const code of ERROR_CODES[family]) keys.push(`${family}.fail.${code}`);
  }
  for (const source of LYRIC_SOURCES) keys.push(`lyrics.source.${source}.hit`, `lyrics.source.${source}.miss`);
  keys.push('lyrics.auto_result_edited');
  for (const name of INCIDENTS) keys.push(`incident.${name}`);
  for (const bucket of COUNT_BUCKETS) keys.push(`incident.socket_reconnect.${bucket}`);
  for (const name of DEPENDENCIES) for (const state of DEPENDENCY_STATES) keys.push(`dep.${name}_${state}`);
  keys.push('update.ok', 'update.failed');
  // EULA §7.9(i)（2.4.0 起）：更新與啟動健康度
  for (const code of UPDATE_FAILURE_CODES) keys.push(`update.fail.${code}`);
  for (const name of UPDATE_EVENTS) keys.push(`update.${name}`);
  for (const state of STARTUP_STATES) keys.push(`startup.${state}`);
  // EULA §7.9(j)（2.4.0 起）：歌詞模板與文字PV 設定
  for (const id of LYRIC_TEMPLATES) keys.push(`template.${id}`);
  keys.push('template.custom');
  for (const [name, values] of Object.entries(PV_SETTINGS)) for (const value of values) keys.push(`pv.${name}.${value}`);
  for (const name of PV_OPTINS) keys.push(`pv.optin.${name}`);
  // EULA §7.9(m)（2.6.0 起）：Live Stage 舞台
  for (const id of STAGE_SCENES) keys.push(`stage.scene.${id}`);
  // EULA §7.9(k)（2.4.0 起）：電腦等級、平台與介面語言
  for (const name of ENV_OS) keys.push(`env.os.${name}`);
  for (const name of ENV_ARCH) keys.push(`env.arch.${name}`);
  for (const vendor of GPU_VENDORS) keys.push(`env.gpu.${vendor}`);
  for (const bucket of VRAM_BUCKETS) keys.push(`env.vram.${bucket}`);
  for (const bucket of RAM_BUCKETS) keys.push(`env.ram.${bucket}`);
  for (const bucket of CORE_BUCKETS) keys.push(`env.cores.${bucket}`);
  for (const lang of UI_LANGUAGES) keys.push(`env.lang.${lang}`);
  // EULA §7.9(l)（2.4.0 起）：安裝天數
  for (const bucket of INSTALL_AGE_BUCKETS) keys.push(`install.age.${bucket}`);
  for (const backend of AI_BACKENDS) keys.push(`ai.backend.${backend}`);
  for (const vendor of GPU_VENDORS) keys.push(`ai.gpu.${vendor}`);
  for (const bucket of VRAM_BUCKETS) keys.push(`ai.vram.${bucket}`);
  for (const bucket of RTF_BUCKETS) keys.push(`ai.rtf.${bucket}`);
  for (const backend of SPEED_BACKENDS) {
    for (const bucket of SPEED_BUCKETS) keys.push(`ai.rtf.${backend}.${bucket}`);
  }
  for (const bucket of DURATION_BUCKETS) keys.push(`ai.duration.${bucket}`);
  keys.push('ai.fallback_to_cpu');
  keys.push('ai.retried'); // EULA §7.9(f)（1.8.0 起）：曾在同一後端重試後才完成
  for (const bucket of PRACTICE_SCORE_BUCKETS) keys.push(`practice.score.${bucket}`); // EULA §7.9(g)（2.1.0 起）
  for (const bucket of PRACTICE_SCORE_BUCKETS) keys.push(`practice.strict.score.${bucket}`); // EULA §7.9(h)（2.2.0 起）
  for (const mode of PRACTICE_MODES) for (const verdict of PRACTICE_VERDICTS) keys.push(`practice.verdict.${mode}.${verdict}`); // EULA §7.9(h)
  return Object.freeze(keys.slice().sort());
}

const ALLOWED_KEYS = buildAllowedKeys();
const ALLOWED_KEY_SET = new Set(ALLOWED_KEYS);

/**
 * 「當天是否發生」（布林）vs「當天發生了幾次」（累加計數）——這兩種語意的
 * 欄位在 EULA §7.9 的措辭本來就不同（「僅記錄當天用過／沒用過，不含使用
 * 次數」vs「嘗試與成功／失敗『次數』」），record() 必須真的照這個語意存，
 * 不能全部用同一套累加邏輯，不然文件承諾「不含次數」會是假的。
 *
 * 屬於布林語意：功能旗標、單純事故（不含 socket 重連——那個是分桶計數，
 * 邏輯在 recordSocketReconnects 另外處理）、依賴狀態、更新結果、自動配對
 * 是否被改過、AI 分離的後端／硬體／耗時分類（每一類都是「今天是不是這一種」，
 * 不是次數）。
 * 屬於累加計數：各 family 的 attempt/ok/fail（EULA 明講是「次數」）、
 * 歌詞來源命中／未命中（EULA 明講是「次數」）。
 */
function isDailyBooleanKey(key) {
  if (key.startsWith('feature.')) return true;
  if (key.startsWith('incident.') && !key.startsWith('incident.socket_reconnect.')) return true;
  if (key.startsWith('dep.')) return true;
  if (key.startsWith('update.')) return true;
  if (/^(startup|lock|template|pv|env|install)\./.test(key)) return true;
  if (key.startsWith('stage.scene.')) return true;
  if (key === 'lyrics.auto_result_edited') return true;
  if (/^ai\.(backend|gpu|vram|rtf|duration)\./.test(key)) return true;
  if (key === 'ai.fallback_to_cpu' || key === 'ai.retried') return true;
  return false;
}

/**
 * 每個欄位最早是在哪一版 EULA 揭露的。日彙總整體的門檻（usage-telemetry.js 的
 * DAILY_DISCLOSED_EULA_VERSION）之外，後來才加的欄位各自有更高的門檻：使用者
 * 同意的版本還沒到，就算其他欄位照送，這些欄位也一個都不收。
 */
const KEY_DISCLOSED_SINCE = Object.freeze([
  ...featuresSince270().map((name) => ['feature.' + name, '2.7.0']),
  // 2.6.0：Live Stage、人聲混音、演唱收藏卡——§7.9(a) 成敗次數、(b) 功能旗標、(d) 事故、(m) 舞台。
  ...featuresSince260().map((name) => [`feature.${name}`, '2.6.0']),
  ...incidentsSince260().map((name) => [`incident.${name}`, '2.6.0']),
  ['stage.', '2.6.0'],
  ['mixer.', '2.6.0'],
  ['carddrop.', '2.6.0'],
  // 2.5.0：§7.9(b) v1.3.3／v1.3.4 新增功能旗標。
  ...featuresSince250().map((name) => [`feature.${name}`, '2.5.0']),
  // 2.4.0：§7.9(b) 新功能旗標、(e) 依賴檢查細分、(i)～(l)。update.ok／update.failed 與
  // dep.*_ok／dep.*_missing 是 1.6.0 就有的舊欄位，不在這裡。
  ...featuresSince240().map((name) => [`feature.${name}`, '2.4.0']),
  ...DEPENDENCIES.flatMap((name) => [[`dep.${name}_timeout`, '2.4.0'], [`dep.${name}_error`, '2.4.0']]),
  ['update.fail.', '2.4.0'],
  ...UPDATE_EVENTS.map((name) => [`update.${name}`, '2.4.0']),
  ['startup.', '2.4.0'],
  ['lock.', '2.4.0'],
  ['template.', '2.4.0'],
  ['pv.', '2.4.0'],
  ['env.', '2.4.0'],
  ['install.', '2.4.0'],
  ['practice.strict.', '2.2.0'],
  ['practice.verdict.', '2.2.0'],
  ['practice.', '2.1.0'],
]);

function disclosedSince(key) {
  // 'feature.practice' 之類的完整 key 必須整個相符，不能當前綴（否則會誤吃同前綴的舊欄位）；
  // 結尾是 '.' 的才是前綴。
  const hit = KEY_DISCLOSED_SINCE.find(([prefix]) => (prefix.endsWith('.') ? key.startsWith(prefix) : key === prefix));
  return hit ? hit[1] : null;
}

/** 單一計數上限：極端離群值本身就是識別特徵，而且對決策沒有幫助 */
const MAX_COUNTER_VALUE = 10000;

function isAllowedKey(key) {
  return ALLOWED_KEY_SET.has(key);
}

module.exports = {
  FEATURES,
  OUTCOME_FAMILIES,
  ERROR_CODES,
  LYRIC_SOURCES,
  INCIDENTS,
  DEPENDENCIES,
  DEPENDENCY_STATES,
  PANEL_REPORTED_FEATURES,
  PANEL_REPORTED_FAMILIES,
  PANEL_REPORTED_INCIDENTS,
  STAGE_SCENES,
  UPDATE_FAILURE_CODES,
  UPDATE_EVENTS,
  STARTUP_STATES,
  LYRIC_TEMPLATES,
  PV_SETTINGS,
  PV_OPTINS,
  ENV_OS,
  ENV_ARCH,
  RAM_BUCKETS,
  CORE_BUCKETS,
  UI_LANGUAGES,
  INSTALL_AGE_BUCKETS,
  COUNT_BUCKETS,
  AI_BACKENDS,
  GPU_VENDORS,
  VRAM_BUCKETS,
  RTF_BUCKETS,
  SPEED_BACKENDS,
  SPEED_BUCKETS,
  DURATION_BUCKETS,
  PRACTICE_SCORE_BUCKETS,
  PRACTICE_MODES,
  PRACTICE_VERDICTS,
  PRACTICE_MIN_SCORED_SECONDS,
  ALLOWED_KEYS,
  MAX_COUNTER_VALUE,
  isAllowedKey,
  isDailyBooleanKey,
  mapError,
  countBucket,
  vramBucket,
  speedBucket,
  durationBucket,
  practiceScoreBucket,
  disclosedSince,
  updateFailureCode,
  osBucket,
  archBucket,
  ramBucket,
  coreBucket,
  uiLanguage,
  installAgeBucket,
  lyricTemplateKey,
  pvSettingKeys,
};
