'use strict';

/**
 * 問題回報 — 報告組裝與驗證。
 *
 * 為什麼存在：TA 是實況主／VTuber，絕大多數沒有 GitHub 帳號，「請去開 issue」等於收不到
 * 回報。這個模組負責把使用者填的表單 + 已清理的本機診斷，組成一份「送出前就能整份看到」
 * 的文字，再交給 feedback-client 送到中繼。設計背景見 docs/FEEDBACK-SYSTEM-PLAN.md。
 *
 * 三個刻意的決定：
 * 1. **報告內文固定繁體中文**，不跟著介面語言跑；使用者當下的語言另存 locale 欄位。
 *    五語都翻的話維護者會收到看不懂的 issue。
 * 2. 圖片只收面板重編碼的靜態 WebP。診斷 ZIP 不會自動附加。
 * 3. **驗證在這裡也做一次**，即使前端已經擋過；中繼端還會再做第三次。前端驗證只是體驗。
 */

const fs = require('fs');
const { APP_VERSION } = require('../utils/app-version');
const { LOG_DIR } = require('../utils/logger');
const { redactDiagnosticText, redactValue } = require('../utils/redaction');
const { tailFile, findRecentLogs, formatEvidenceDuration } = require('./diagnostic-bundle');
const { LYRIC_TEMPLATES } = require('./telemetry-fields');
const { SETLIST_LAYOUTS } = require('../state/app-state');
const { validScreenshots } = require('./feedback-images');

const SCHEMA_VERSION = 1;

// 分類同時決定 issue 標題前綴與標籤；新增分類要一併更新面板選單與中繼的允許清單。
const REPORT_TYPES = Object.freeze({
  'app-error': { label: '程式錯誤', issueLabel: 'type:bug' },
  'import-playback': { label: '匯入或播放問題', issueLabel: 'type:bug' },
  lyrics: { label: '歌詞問題', issueLabel: 'type:lyrics' },
  obs: { label: 'OBS 顯示問題', issueLabel: 'type:obs' },
  spout: { label: 'Spout 透明輸出問題', issueLabel: 'type:spout' },
  practice: { label: '練唱判定問題', issueLabel: 'type:bug' },
  twitch: { label: 'Twitch 點歌問題', issueLabel: 'type:twitch' },
  'ui-i18n': { label: '介面或翻譯問題', issueLabel: 'type:i18n' },
  'feature-request': { label: '功能建議', issueLabel: 'type:feature' },
  other: { label: '其他問題', issueLabel: 'type:bug' },
});

const LIMITS = Object.freeze({
  title: { min: 5, max: 120 },
  description: { min: 10, max: 5000 },
  steps: { maxItems: 20, maxLength: 500 },
  expected: { max: 2000 },
  actual: { min: 1, max: 2000 },
  contact: { max: 200 },
  // 日誌以「警告與錯誤優先」取，不是無腦取最後 N 行：實測最後 200 行有 95% 是
  // GET /js/... -> 200 的靜態檔存取記錄，除錯價值為零卻會把回報撐到 19 KB。
  // 2026-12-12：掃描窗口擴大到 192 KB，並把輪詢 API 濾乾淨後保留最多 80 筆警告／錯誤與 120 行近期事件，
  // 同時在組報告時控制日誌區塊總字數，絕不超過中繼的 60,000 字上限。
  logWarnings: 80,
  logRecent: 120,
  logBytes: 192 * 1024,
  logMaxChars: 28000,
  clientErrors: 15,
  clientErrorMessageMax: 240,
});

// 靜態資源與輪詢端點的成功存取記錄：量大且不帶資訊，一律排除。
const LOG_NOISE = new RegExp([
  '\\[API\\]\\s+(GET|HEAD)\\s+/(js|css|vendor|fonts|img|assets/christmas)/',
  '\\[API\\]\\s+GET\\s+/api/(health|twitch/status|nekolive/status|backup/status|announcements|update-check|system-check|ai-separation/bundle-status|align-model/runtime-status|ai-storage/preflight|ai-install/active|obs-launcher|eula|pin/status|feedback/status|player/state)(?:\\?[^\\s]*)?\\s+->\\s+(200|304)',
  '\\[API\\]\\s+GET\\s+/(display|setlist|controller|practice-overlay|audience-overlay|prompter|christmas)\\b[^\\s]*\\s+->\\s+(200|304)',
].join('|'));

function asText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function boundedNumber(value, min, max, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function safeSpoutState(value) {
  return ['idle', 'starting', 'running', 'error'].includes(value) ? value : 'unknown';
}

// This is deliberately a whitelist, not a generic renderer payload. The
// Electron bridge already excludes paths and the adapter LUID; validate again
// at the server boundary because feedback requests are still untrusted input.
function sanitizeSpoutDiagnostics(input) {
  const source = input && typeof input === 'object' ? input : null;
  if (!source || Number(source.schemaVersion) !== 1 || !Array.isArray(source.samples)) return null;
  const samples = source.samples.slice(-60).map((sample) => {
    const row = sample && typeof sample === 'object' ? sample : {};
    const gpu = row.gpuSync && typeof row.gpuSync === 'object' ? row.gpuSync : {};
    const sourceCopy = row.sourceCopySync && typeof row.sourceCopySync === 'object' ? row.sourceCopySync : {};
    const adapter = row.adapter && typeof row.adapter === 'object' ? row.adapter : {};
    return {
      elapsedMs: boundedNumber(row.elapsedMs, 0, 24 * 60 * 60 * 1000),
      state: safeSpoutState(row.state),
      width: boundedNumber(row.width, 0, 3840),
      height: boundedNumber(row.height, 0, 2160),
      configuredFps: boundedNumber(row.configuredFps, 0, 240),
      framesReceived: boundedNumber(row.framesReceived, 0, Number.MAX_SAFE_INTEGER),
      framesReleased: boundedNumber(row.framesReleased, 0, Number.MAX_SAFE_INTEGER),
      framesSent: boundedNumber(row.framesSent, 0, Number.MAX_SAFE_INTEGER),
      framesDropped: boundedNumber(row.framesDropped, 0, Number.MAX_SAFE_INTEGER),
      queueDepth: boundedNumber(row.queueDepth, 0, 16),
      maxQueueDepth: boundedNumber(row.maxQueueDepth, 0, 16),
      inFlightFrames: boundedNumber(row.inFlightFrames, 0, 16),
      gpuSync: {
        lastMs: boundedNumber(gpu.lastMs, 0, 60000), averageMs: boundedNumber(gpu.averageMs, 0, 60000),
        maxMs: boundedNumber(gpu.maxMs, 0, 60000), timeouts: boundedNumber(gpu.timeouts, 0, Number.MAX_SAFE_INTEGER),
      },
      sourceCopySync: {
        lastMs: boundedNumber(sourceCopy.lastMs, 0, 60000), averageMs: boundedNumber(sourceCopy.averageMs, 0, 60000),
        maxMs: boundedNumber(sourceCopy.maxMs, 0, 60000), timeouts: boundedNumber(sourceCopy.timeouts, 0, Number.MAX_SAFE_INTEGER),
      },
      adapter: {
        vendorId: boundedNumber(adapter.vendorId, 0, 0xFFFFFFFF), deviceId: boundedNumber(adapter.deviceId, 0, 0xFFFFFFFF),
      },
    };
  });
  return { active: !!source.active, durationMs: boundedNumber(source.durationMs, 0, 24 * 60 * 60 * 1000), samples };
}

/**
 * 只做長度與型別檢查，不改寫使用者文字（除了去頭尾空白）。
 * 回傳 { ok, errors: [{ field, code }], value } —— errors 用代碼而非句子，
 * 讓面板可以用既有 i18n 顯示，不必在伺服器端翻譯五種語言。
 */
// 練唱診斷：只收數字與封閉值，文字欄一律不進來。格式由這裡重組，用戶端送什麼都不會原樣進 issue。
const PRACTICE_DIAGNOSTIC_MAX_ROWS = 300;
const PRACTICE_ROW_RANGES = [[0, 3600, 2], [0, 4000, 1], [0, 1, 2], [0, 1, 2], [0, 2, 4], [0, 2, 4], [0, 140, 2], [0, 140, 2]];
function sanitizePracticeDiagnostics(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.rows)) return null;
  const rows = [];
  for (const row of input.rows.slice(0, PRACTICE_DIAGNOSTIC_MAX_ROWS)) {
    if (!Array.isArray(row) || row.length !== PRACTICE_ROW_RANGES.length) continue;
    if (!row.every((value, i) => Number.isFinite(value) && value >= PRACTICE_ROW_RANGES[i][0] && value <= PRACTICE_ROW_RANGES[i][1])) continue;
    rows.push(row.map((value, i) => Number(value.toFixed(PRACTICE_ROW_RANGES[i][2]))));
  }
  if (!rows.length) return null;
  const tag = (value) => (typeof value === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(value) ? value : '');
  return {
    rows,
    scoreMode: input.scoreMode === 'strict' ? 'strict' : 'relaxed',
    allowOctave: input.allowOctave === true,
    key: boundedNumber(input.key, -24, 24),
    tuning: Number(boundedNumber(input.tuning, -1, 1).toFixed(3)),
    score: Number.isFinite(input.score) ? Number(boundedNumber(input.score, 0, 100).toFixed(1)) : null,
    algorithm: tag(input.algorithm),
    algorithmVersion: tag(input.algorithmVersion),
    sampleRate: boundedNumber(input.sampleRate, 0, 384000),
    gainDb: boundedNumber(input.gainDb, -12, 24),
    echoCancel: input.echoCancel === true,
    calibrationMs: boundedNumber(input.calibrationMs, -2000, 2000),
  };
}

function formatPracticeDiagnosticsBlock(data) {
  if (!data) return ['## 練唱診斷資料', '', '（沒有可附上的麥克風演唱資料）', ''];
  return [
    '## 練唱診斷資料',
    '',
    `- 評分模式：${data.scoreMode}；容許八度：${data.allowOctave}；升降 Key：${data.key}；原唱微調：${data.tuning}`,
    `- 分數：${data.score == null ? '無' : data.score}；音高基準：${data.algorithm || '未知'} ${data.algorithmVersion}`,
    `- 取樣率：${data.sampleRate}；增益：${data.gainDb} dB；回音消除：${data.echoCancel}；延遲校準：${data.calibrationMs} ms`,
    '',
    '時間是歌曲內的秒數；目標是原唱音高（MIDI），輸出 0 代表判定沒唱。不含錄音、歌名或歌詞。',
    '',
    '```',
    'time,f0,clarity,localClarity,rms,noiseFloor,output,target',
    ...data.rows.map((row) => row.join(',')),
    '```',
    '',
  ];
}

// 面板端運作與音訊狀態診斷：嚴格白名單，只收布林、數字、封閉狀態代碼與截斷清理後的錯誤摘要。
// 絕不接受音訊裝置名稱、硬體 ID、檔案路徑或自由文字欄位，避免外洩硬體指紋或隱私。
const SAFE_TAG_RE = /^[A-Za-z0-9._:/ -]{1,64}$/;
function safeTag(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return SAFE_TAG_RE.test(trimmed) ? trimmed : fallback;
}
function safeEnum(value, allowed, fallback = 'unknown') {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback;
}
function optionalBool(value) {
  return typeof value === 'boolean' ? value : null;
}
function optionalBoundedNumber(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(min, Math.min(max, number));
}

// 伺服器端零個資功能摘要：只收封閉代碼，絕不帶客製模板名稱／ID、NekoLive 帳號名稱或 YouTube 帳號資訊。
function sanitizeAppSummary(input) {
  const source = input && typeof input === 'object' ? input : null;
  if (!source) return null;
  const rawTemplate = asText(source.lyricTemplate);
  const lyricTemplate = !rawTemplate
    ? 'unknown'
    : (LYRIC_TEMPLATES.includes(rawTemplate) ? rawTemplate : 'custom');
  return {
    lyricTemplate,
    setlistLayout: safeEnum(asText(source.setlistLayout), SETLIST_LAYOUTS, 'unknown'),
    setlistDisplayMode: safeEnum(source.setlistDisplayMode, ['full', 'single'], 'unknown'),
    nekoliveState: safeEnum(source.nekoliveState, ['connected', 'needs_reauth', 'disconnected'], 'unknown'),
    youtubeAccountBackup: safeEnum(source.youtubeAccountBackup, ['active', 'inactive'], 'unknown'),
  };
}

function sanitizeClientDiagnostics(input) {
  const source = input && typeof input === 'object' ? input : null;
  if (!source) return null;
  const dual = source.dualAudio && typeof source.dualAudio === 'object' ? source.dualAudio : null;
  const audio = source.audio && typeof source.audio === 'object' ? source.audio : null;
  const fault = dual && dual.outputFault && typeof dual.outputFault === 'object' ? dual.outputFault : null;
  const sinkErr = dual && dual.lastSinkError && typeof dual.lastSinkError === 'object' ? dual.lastSinkError : null;
  const rawErrors = Array.isArray(source.recentErrors) ? source.recentErrors : [];
  const recentErrors = [];
  for (const item of rawErrors.slice(0, LIMITS.clientErrors)) {
    if (!item || typeof item !== 'object') continue;
    const timestamp = typeof item.timestamp === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(item.timestamp.trim())
      ? item.timestamp.trim()
      : '';
    const errSource = safeTag(item.source, 'unknown');
    const message = redactDiagnosticText(String(item.message || '').replace(/[\r\n]+/g, ' ').trim())
      .slice(0, LIMITS.clientErrorMessageMax);
    if (!message) continue;
    recentErrors.push({ timestamp, source: errSource, message });
  }
  return {
    pagePort: optionalBoundedNumber(source.pagePort, 1, 65535),
    activeMode: safeEnum(source.activeMode, ['live', 'player'], 'unknown'),
    activeView: safeTag(source.activeView, 'unknown'),
    electronShell: optionalBool(source.electronShell),
    socketConnected: optionalBool(source.socketConnected),
    visibilityState: safeEnum(source.visibilityState, ['visible', 'hidden', 'prerender'], 'unknown'),
    audio: audio ? {
      masterVolumePct: optionalBoundedNumber(audio.masterVolumePct, 0, 300),
      muted: optionalBool(audio.muted),
      stCtxState: safeEnum(audio.stCtxState, ['running', 'suspended', 'closed', 'interrupted', 'uninitialized'], 'unknown'),
      stCtxSampleRate: optionalBoundedNumber(audio.stCtxSampleRate, 0, 384000),
      playerAudioPaused: optionalBool(audio.playerAudioPaused),
      playerAudioMuted: optionalBool(audio.playerAudioMuted),
      playerAudioVolumePct: optionalBoundedNumber(audio.playerAudioVolumePct, 0, 100),
    } : null,
    dualAudio: dual ? {
      enabled: optionalBool(dual.enabled),
      active: optionalBool(dual.active),
      singleOutputFallback: optionalBool(dual.singleOutputFallback),
      hasHeadphoneId: optionalBool(dual.hasHeadphoneId),
      hasStreamId: optionalBool(dual.hasStreamId),
      sameDeviceId: optionalBool(dual.sameDeviceId),
      headphoneSavedMatchesList: optionalBool(dual.headphoneSavedMatchesList),
      streamSavedMatchesList: optionalBool(dual.streamSavedMatchesList),
      totalAudioOutputs: optionalBoundedNumber(dual.totalAudioOutputs, 0, 256),
      independentOutputs: optionalBoundedNumber(dual.independentOutputs, 0, 256),
      emptyIdOutputs: optionalBoundedNumber(dual.emptyIdOutputs, 0, 256),
      unlabeledOutputs: optionalBoundedNumber(dual.unlabeledOutputs, 0, 256),
      totalAudioInputs: optionalBoundedNumber(dual.totalAudioInputs, 0, 256),
      micPermission: safeEnum(dual.micPermission, ['granted', 'denied', 'prompt', 'unsupported', 'error'], 'unknown'),
      lastMicPromptError: safeTag(dual.lastMicPromptError, ''),
      setSinkIdSupported: optionalBool(dual.setSinkIdSupported),
      monitorSinkState: safeEnum(dual.monitorSinkState, ['matched', 'mismatch', 'empty', 'uninitialized'], 'unknown'),
      programSinkState: safeEnum(dual.programSinkState, ['matched', 'mismatch', 'empty', 'uninitialized'], 'unknown'),
      programOutputState: safeEnum(dual.programOutputState, ['playing', 'paused', 'uninitialized'], 'unknown'),
      headphoneVolumePct: optionalBoundedNumber(dual.headphoneVolumePct, 0, 300),
      streamVolumePct: optionalBoundedNumber(dual.streamVolumePct, 0, 300),
      syncOffsetMs: optionalBoundedNumber(dual.syncOffsetMs, -1000, 1000),
      outputFault: fault ? {
        code: safeEnum(fault.code, ['missing', 'connect', 'same', 'removed', 'unsupported', 'decode'], 'unknown'),
        role: safeEnum(fault.role, ['monitor', 'program', 'both'], ''),
      } : null,
      lastSinkError: sinkErr ? {
        role: safeEnum(sinkErr.role, ['monitor', 'program'], 'unknown'),
        stage: safeEnum(sinkErr.stage, ['resume', 'setSinkId', 'verify', 'play', 'enumerate', 'event'], 'unknown'),
        errorName: safeTag(sinkErr.errorName, 'Error'),
      } : null,
    } : null,
    recentErrors,
  };
}

function yesNo(value) {
  if (value === true) return '是';
  if (value === false) return '否';
  return '未知';
}

function formatClientDiagnosticsBlock(data) {
  if (!data) return [];
  const lines = ['## 面板與音訊狀態（已清理，不含裝置名稱）', ''];
  const modeLabel = data.activeMode === 'live' ? '直播模式' : data.activeMode === 'player' ? '播放模式' : '未知';
  const portLabel = data.pagePort != null ? `${data.pagePort}${data.pagePort === 3000 ? '（預設）' : '（非預設）'}` : '未知';
  lines.push(`- 面板連線埠：${portLabel}；模式：${modeLabel}；目前分頁：${data.activeView}；Socket 連線：${yesNo(data.socketConnected)}；桌面殼：${yesNo(data.electronShell)}`);
  if (data.audio) {
    const a = data.audio;
    const rate = a.stCtxSampleRate ? `${a.stCtxSampleRate}Hz` : '未初始化';
    lines.push(`- 主播放音訊：主音量 ${a.masterVolumePct == null ? '未知' : `${a.masterVolumePct}%`}；靜音：${yesNo(a.muted)}；AudioContext：${a.stCtxState}（${rate}）`);
    if (data.activeMode === 'player') {
      lines.push(`- 播放模式音訊：音量 ${a.playerAudioVolumePct == null ? '未知' : `${a.playerAudioVolumePct}%`}；靜音：${yesNo(a.playerAudioMuted)}；暫停中：${yesNo(a.playerAudioPaused)}`);
    }
  }
  if (data.dualAudio) {
    const d = data.dualAudio;
    lines.push(`- 雙路音訊開關：${yesNo(d.enabled)}；實際路由中：${yesNo(d.active)}；本首降級單路：${yesNo(d.singleOutputFallback)}；setSinkId 支援：${yesNo(d.setSinkIdSupported)}`);
    lines.push(`- 雙路音量與偏移：監聽 ${d.headphoneVolumePct == null ? '未知' : `${d.headphoneVolumePct}%`}；直播 ${d.streamVolumePct == null ? '未知' : `${d.streamVolumePct}%`}；偏移 ${d.syncOffsetMs == null ? '未知' : `${d.syncOffsetMs}ms`}`);
    lines.push(`- 裝置選取狀態：已選耳機 ${yesNo(d.hasHeadphoneId)}（清單吻合：${yesNo(d.headphoneSavedMatchesList)}）；已選直播 ${yesNo(d.hasStreamId)}（清單吻合：${yesNo(d.streamSavedMatchesList)}）；兩路相同：${yesNo(d.sameDeviceId)}`);
    lines.push(`- 裝置列舉統計：獨立輸出 ${d.independentOutputs ?? '未知'}（總輸出 ${d.totalAudioOutputs ?? '未知'}、空 ID ${d.emptyIdOutputs ?? '未知'}、無名稱 ${d.unlabeledOutputs ?? '未知'}）；輸入裝置 ${d.totalAudioInputs ?? '未知'}；麥克風權限：${d.micPermission}${d.lastMicPromptError ? `（重新整理授權錯誤：${d.lastMicPromptError}）` : ''}`);
    lines.push(`- 雙路 Sink 狀態：耳機 ${d.monitorSinkState}；直播 ${d.programSinkState}（直播輸出：${d.programOutputState}）`);
    if (d.outputFault) {
      lines.push(`- 最後輸出故障：${d.outputFault.code}${d.outputFault.role ? `（${d.outputFault.role}）` : ''}`);
    }
    if (d.lastSinkError) {
      lines.push(`- 最後 Sink 連線錯誤：${d.lastSinkError.role} / ${d.lastSinkError.stage} / ${d.lastSinkError.errorName}`);
    }
  }
  if (data.recentErrors && data.recentErrors.length) {
    lines.push('', `最近 ${data.recentErrors.length} 筆前端錯誤與警告：`, '', '```');
    for (const err of data.recentErrors) {
      lines.push(`${err.timestamp ? `[${err.timestamp}] ` : ''}[${err.source}] ${err.message}`);
    }
    lines.push('```');
  }
  lines.push('');
  return lines;
}

function validateReport(input) {
  const source = input && typeof input === 'object' ? input : {};
  const errors = [];

  const schemaVersion = Number(source.schemaVersion);
  if (schemaVersion !== SCHEMA_VERSION && schemaVersion !== 2) errors.push({ field: 'schemaVersion', code: 'UNSUPPORTED_SCHEMA' });
  if (schemaVersion === 2 ? !validScreenshots(source.attachments) : source.attachments !== undefined) {
    errors.push({ field: 'attachments', code: 'INVALID_IMAGES' });
  }

  const type = asText(source.type);
  if (!REPORT_TYPES[type]) errors.push({ field: 'type', code: 'INVALID_TYPE' });

  const title = asText(source.title);
  if (title.length < LIMITS.title.min) errors.push({ field: 'title', code: 'TOO_SHORT', minLength: LIMITS.title.min });
  else if (title.length > LIMITS.title.max) errors.push({ field: 'title', code: 'TOO_LONG' });

  const description = asText(source.description);
  if (description.length < LIMITS.description.min) errors.push({ field: 'description', code: 'TOO_SHORT', minLength: LIMITS.description.min });
  else if (description.length > LIMITS.description.max) errors.push({ field: 'description', code: 'TOO_LONG' });

  const steps = (Array.isArray(source.steps) ? source.steps : String(source.steps || '').split(/\r?\n/))
    .map(asText)
    .filter(Boolean);
  if (!steps.length) errors.push({ field: 'steps', code: 'TOO_SHORT' });
  else if (steps.length > LIMITS.steps.maxItems) errors.push({ field: 'steps', code: 'TOO_MANY' });
  else if (steps.some((step) => step.length > LIMITS.steps.maxLength)) errors.push({ field: 'steps', code: 'TOO_LONG' });

  const actual = asText(source.actual);
  if (!actual) errors.push({ field: 'actual', code: 'TOO_SHORT' });
  else if (actual.length > LIMITS.actual.max) errors.push({ field: 'actual', code: 'TOO_LONG' });

  const expected = asText(source.expected);
  if (expected.length > LIMITS.expected.max) errors.push({ field: 'expected', code: 'TOO_LONG' });

  const contact = asText(source.contact);
  if (contact.length > LIMITS.contact.max) errors.push({ field: 'contact', code: 'TOO_LONG' });

  return {
    ok: errors.length === 0,
    errors,
    value: {
      schemaVersion,
      ...(schemaVersion === 2 && !errors.length ? { attachments: [...source.attachments] } : {}),
      type,
      title,
      description,
      steps,
      expected,
      actual,
      contact,
      includeDiagnostics: source.includeDiagnostics !== false,
      locale: asText(source.locale) || 'zh-TW',
      spoutDiagnostics: type === 'spout' && source.includeDiagnostics !== false
        ? sanitizeSpoutDiagnostics(source.spoutDiagnostics)
        : null,
      practiceDiagnostics: type === 'practice' && source.includeDiagnostics !== false
        ? sanitizePracticeDiagnostics(source.practiceDiagnostics)
        : null,
      clientDiagnostics: source.includeDiagnostics !== false
        ? sanitizeClientDiagnostics(source.clientDiagnostics)
        : null,
    },
  };
}

function tailLogLines(options = {}) {
  const dependencies = options.fs || fs;
  const logDir = options.logDir || LOG_DIR;
  const logs = findRecentLogs(logDir, dependencies);
  if (!logs.length) return { available: false, lines: [] };
  const raw = tailFile(logs[0].filePath, LIMITS.logBytes, dependencies);
  if (!raw) return { available: false, lines: [] };
  // tailFile 從位元組位移讀起，第一行通常被切一半（"ET /js/... -> 200"）。
  // 半行既無法判讀也躲得過噪音過濾，直接丟掉。
  const all = redactDiagnosticText(raw)
    .split(/\r?\n/)
    .filter((line, index) => line.trim() && (index > 0 || line.startsWith('[')));
  const warnings = all.filter((line) => /\[(WARN|ERROR)\]/.test(line)).slice(-LIMITS.logWarnings);
  const recent = all.filter((line) => !LOG_NOISE.test(line)).slice(-LIMITS.logRecent);
  // 控制日誌文字總長，避免整份報告逼近中繼 60,000 字上限；優先保留警告與最新行。
  let remaining = LIMITS.logMaxChars;
  const boundedWarnings = [];
  for (let i = warnings.length - 1; i >= 0; i--) {
    const line = warnings[i];
    if (boundedWarnings.length > 0 && line.length + 1 > remaining) break;
    boundedWarnings.unshift(line);
    remaining = Math.max(0, remaining - line.length - 1);
  }
  const boundedRecent = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    const line = recent[i];
    if (boundedRecent.length > 0 && line.length + 1 > remaining) break;
    boundedRecent.unshift(line);
    remaining = Math.max(0, remaining - line.length - 1);
  }
  return {
    available: boundedWarnings.length > 0 || boundedRecent.length > 0,
    name: logs[0].name,
    warnings: boundedWarnings,
    recent: boundedRecent,
  };
}

/**
 * 每一項各自 try/catch：缺 yt-dlp、日誌被鎖住、系統資訊拿不到，都不該讓整份回報送不出去。
 * 失敗的項目以 null 呈現，面板會照實顯示「這項取不到」，而不是假裝有資料。
 */
function collectDiagnostics(options = {}) {
  const diagnostics = {
    appVersion: APP_VERSION,
    distribution: process.env.ELITESAND_SHELL === '1' ? 'desktop-shell' : 'standalone',
    serverPort: optionalBoundedNumber(options.serverPort, 1, 65535),
    node: process.version,
    os: null,
    tools: null,
    runtime: null,
    appSummary: null,
    logs: null,
  };

  try {
    const os = require('os');
    diagnostics.os = { platform: process.platform, release: os.release(), arch: process.arch };
  } catch (_) { diagnostics.os = null; }

  try {
    const check = options.systemCheck || null;
    diagnostics.tools = check ? redactValue({
      ytdlp: check.ytdlp || null,
      ytdlpCompatibility: check.ytdlpCompatibility || null,
      ffmpeg: check.ffmpeg || null,
    }) : null;
  } catch (_) { diagnostics.tools = null; }

  try {
    const evidence = options.runtimeEvidence || null;
    const roleSummary = (name) => {
      const role = evidence && evidence.clients && evidence.clients[name];
      return role ? { connections: role.connections || 0, activeConnections: role.activeConnections || 0 } : null;
    };
    diagnostics.runtime = evidence ? redactValue({
      observedMs: evidence.observedMs || 0,
      obs: evidence.obs || null,
      displayPage: roleSummary('display'),
      setlistPage: roleSummary('setlist'),
      displayBackPage: roleSummary('display-back'),
      audienceOverlayPage: roleSummary('audience-overlay'),
      spoutPage: roleSummary('display-spout'),
      playback: evidence.playback
        ? { trackLoaded: !!evidence.playback.trackLoaded, playing: !!evidence.playback.playing }
        : null,
      twitch: evidence.twitch
        // 連線與否／次數對除錯有用，頻道名稱沒有，直接不取。
        ? {
          configured: !!evidence.twitch.configured,
          connected: !!evidence.twitch.connected,
          connections: evidence.twitch.connections || 0,
          reconnects: evidence.twitch.reconnects || 0,
          disconnects: evidence.twitch.disconnects || 0,
        }
        : null,
    }) : null;
  } catch (_) { diagnostics.runtime = null; }

  try {
    diagnostics.appSummary = sanitizeAppSummary(options.appSummary);
  } catch (_) { diagnostics.appSummary = null; }

  try {
    diagnostics.logs = tailLogLines(options);
  } catch (_) { diagnostics.logs = null; }
  try {
    const stageLog = require('../utils/live-stage-log');
    const rows = stageLog.supportLines(options.logDir || LOG_DIR,tailFile,options.fs);
    if (rows.length) diagnostics.liveStage = stageLog.excerpt(rows,3600);
  } catch (_) { /* optional local evidence */ }

  return diagnostics;
}

function formatDiagnosticsBlock(diagnostics) {
  if (!diagnostics) return ['（使用者選擇不附加診斷資訊）'];
  const lines = [];
  lines.push(`- Elitesand Pro：${diagnostics.appVersion}`);
  lines.push(`- 發行形式：${diagnostics.distribution === 'desktop-shell' ? '桌面版（Electron）' : '直接執行 server'}`);
  if (diagnostics.serverPort != null) {
    lines.push(`- 本機服務連接埠：${diagnostics.serverPort}${diagnostics.serverPort === 3000 ? '（預設）' : '（非預設）'}`);
  }
  lines.push(`- Node：${diagnostics.node}`);
  lines.push(diagnostics.os
    ? `- 系統：${diagnostics.os.platform} ${diagnostics.os.release} ${diagnostics.os.arch}`
    : '- 系統：取不到');
  if (diagnostics.tools) {
    const ytdlp = diagnostics.tools.ytdlp || {};
    const ffmpeg = diagnostics.tools.ffmpeg || {};
    lines.push(`- yt-dlp：${ytdlp.available ? (ytdlp.version || '可用') : '找不到'}`);
    lines.push(`- FFmpeg：${ffmpeg.available ? (ffmpeg.version || '可用') : '找不到'}`);
    const compatibility = diagnostics.tools.ytdlpCompatibility;
    if (compatibility && compatibility.state) lines.push(`- yt-dlp 相容性：${compatibility.state}`);
  } else {
    lines.push('- 工具健康狀態：取不到');
  }
  if (diagnostics.runtime) {
    const obs = diagnostics.runtime.obs || {};
    const twitch = diagnostics.runtime.twitch || {};
    lines.push(`- 本場記錄時長：${formatEvidenceDuration(diagnostics.runtime.observedMs)}`);
    lines.push(`- OBS 兩來源曾同時連線：${obs.bothSourcesSeen ? '是' : '否'}（中斷 ${obs.interruptions || 0} 次）`);
    const obsParts = [];
    if (diagnostics.runtime.displayPage) {
      obsParts.push(`歌詞 ${diagnostics.runtime.displayPage.activeConnections}（本場 ${diagnostics.runtime.displayPage.connections} 次）`);
    }
    if (diagnostics.runtime.setlistPage) {
      obsParts.push(`歌單 ${diagnostics.runtime.setlistPage.activeConnections}（本場 ${diagnostics.runtime.setlistPage.connections} 次）`);
    }
    if (diagnostics.runtime.displayBackPage && (diagnostics.runtime.displayBackPage.connections > 0 || diagnostics.runtime.displayBackPage.activeConnections > 0)) {
      obsParts.push(`後景 ${diagnostics.runtime.displayBackPage.activeConnections}（本場 ${diagnostics.runtime.displayBackPage.connections} 次）`);
    }
    if (diagnostics.runtime.audienceOverlayPage && (diagnostics.runtime.audienceOverlayPage.connections > 0 || diagnostics.runtime.audienceOverlayPage.activeConnections > 0)) {
      obsParts.push(`觀眾演出 ${diagnostics.runtime.audienceOverlayPage.activeConnections}（本場 ${diagnostics.runtime.audienceOverlayPage.connections} 次）`);
    }
    if (obsParts.length) lines.push(`- OBS 各來源目前連線：${obsParts.join('；')}`);
    lines.push(`- Twitch：${twitch.configured ? (twitch.connected ? '已連線' : '已啟用但未連線') : '未啟用'}`);
    const spoutPage = diagnostics.runtime.spoutPage;
    if (spoutPage) {
      lines.push(`- Spout 歌詞頁：${spoutPage.activeConnections > 0 ? '目前已連線' : '目前未連線'}（本場連線 ${spoutPage.connections} 次）`);
    }
    const playback = diagnostics.runtime.playback;
    if (playback) {
      lines.push(`- 送出當下播放狀態：${playback.trackLoaded ? (playback.playing ? '播放中' : '已載入歌曲但未播放') : '沒有載入歌曲'}`);
    }
  } else {
    lines.push('- 連線觀測：取不到');
  }
  if (diagnostics.appSummary) {
    const summary = diagnostics.appSummary;
    const lyricLabel = summary.lyricTemplate === 'custom'
      ? '客製模板'
      : (summary.lyricTemplate === 'unknown' ? '未知' : summary.lyricTemplate);
    const layoutLabel = summary.setlistLayout === 'unknown' ? '未知' : summary.setlistLayout;
    const modeLabel = summary.setlistDisplayMode === 'single'
      ? '單曲模式'
      : (summary.setlistDisplayMode === 'full' ? '完整清單' : '未知');
    const nekoLabel = summary.nekoliveState === 'connected'
      ? '已連線'
      : (summary.nekoliveState === 'needs_reauth' ? '需重新授權' : (summary.nekoliveState === 'disconnected' ? '未連線' : '未知'));
    const ytLabel = summary.youtubeAccountBackup === 'active'
      ? '已登入（待命）'
      : (summary.youtubeAccountBackup === 'inactive' ? '未登入' : '未知');
    lines.push(`- 歌詞／歌單設定：歌詞模板 ${lyricLabel}；歌單版型 ${layoutLabel}（${modeLabel}）`);
    lines.push(`- NekoLive 連線：${nekoLabel}`);
    lines.push(`- YouTube 帳號備援工作階段：${ytLabel}`);
  }
  return lines;
}

function formatLogBlock(diagnostics) {
  const logs = diagnostics && diagnostics.logs;
  if (!logs || !logs.available) return ['（沒有可用的日誌，或使用者選擇不附加）'];
  const block = [];
  if (logs.warnings && logs.warnings.length) {
    block.push(`最近 ${logs.warnings.length} 筆警告與錯誤：`, '', '```', ...logs.warnings, '```', '');
  } else {
    block.push('最近的日誌中沒有警告或錯誤。', '');
  }
  if (logs.recent && logs.recent.length) {
    block.push(`最後 ${logs.recent.length} 行（已濾除靜態檔存取記錄）：`, '', '```', ...logs.recent, '```');
  }
  return block;
}

/**
 * 組出最終要送出的內容。issueTitle／issueBody 給中繼建立 GitHub issue，
 * plainText 給面板預覽與「複製全文」降級路徑 —— 兩者內容一致，
 * 使用者預覽到的就是實際送出的，不會有隱藏欄位。
 */
function formatSpoutDiagnosticsBlock(diagnostics) {
  if (!diagnostics || !diagnostics.samples.length) {
    return ['## Spout 透明輸出紀錄', '', '沒有可附加的本機 Spout 紀錄：這次開啟 Elitesand Pro 後還沒啟動過 Spout 輸出。', ''];
  }
  const latest = diagnostics.samples.at(-1);
  const lines = diagnostics.samples.map((sample) => [
    `+${Math.round(sample.elapsedMs)}ms`, sample.state, `${sample.width}x${sample.height}@${sample.configuredFps}`,
    `sent=${sample.framesSent}`, `received=${sample.framesReceived}`, `dropped=${sample.framesDropped}`,
    `gpu=${sample.gpuSync.lastMs.toFixed(2)}/${sample.gpuSync.averageMs.toFixed(2)}ms`,
    `gpuTimeout=${sample.gpuSync.timeouts}`, `copyTimeout=${sample.sourceCopySync.timeouts}`,
    `queue=${sample.queueDepth}/${sample.maxQueueDepth}`, `adapter=${sample.adapter.vendorId}:${sample.adapter.deviceId}`,
  ].join(' | '));
  return [
    '## Spout 透明輸出紀錄',
    '',
    `- 取樣：${diagnostics.samples.length} 筆；範圍：${Math.round(diagnostics.durationMs)} ms；送出當下：${diagnostics.active ? '仍在輸出' : '已停止'}`,
    `- 最後狀態：${latest.state}；送出 ${latest.framesSent}／收到 ${latest.framesReceived}／丟棄 ${latest.framesDropped}`,
    '- 僅包含近期效能數值；不包含 Sender 名稱、檔案路徑或裝置 LUID。',
    '',
    '```text',
    ...lines,
    '```',
    '',
  ];
}

function buildReport(input, options = {}) {
  const validation = validateReport(input);
  if (!validation.ok) return { ok: false, errors: validation.errors };
  const value = validation.value;
  const typeInfo = REPORT_TYPES[value.type];
  const diagnostics = value.includeDiagnostics ? collectDiagnostics(options) : null;

  const bodyLines = [
    `## 問題類型`,
    '',
    typeInfo.label,
    '',
    '## 問題說明',
    '',
    value.description,
    '',
    '## 重現步驟',
    '',
    ...value.steps.map((step, index) => `${index + 1}. ${step}`),
    '',
    '## 實際結果',
    '',
    value.actual,
    '',
    '## 預期結果',
    '',
    value.expected || '（未填寫）',
    '',
    '## 環境',
    '',
    ...formatDiagnosticsBlock(diagnostics),
    `- 介面語言：${value.locale}`,
    '',
    '## 最近日誌（已清理）',
    '',
    ...formatLogBlock(diagnostics),
    ...(diagnostics?.liveStage?.length ? ['', '## Live Stage 最近事件（UTC）', '', '```', ...diagnostics.liveStage, '```'] : []),
    '',
    ...(value.includeDiagnostics ? formatClientDiagnosticsBlock(value.clientDiagnostics) : []),
    ...(value.type === 'spout' && value.includeDiagnostics ? formatSpoutDiagnosticsBlock(value.spoutDiagnostics) : []),
    ...(value.type === 'practice' && value.includeDiagnostics ? formatPracticeDiagnosticsBlock(value.practiceDiagnostics) : []),
  ];

  // 使用者填的文字也過一次清理：他們很可能直接把含 token 的錯誤訊息貼進說明欄。
  // 「聯絡方式」刻意排除在外——它唯一的內容就是使用者主動留的 email/帳號，讓這欄
  // 也走 email regex 等於自己把回信管道刪掉（issue #15 的真因）。這欄已被
  // LIMITS.contact.max 限制在 200 字內，不是可以塞診斷雜訊的自由文字欄。
  const contactBlock = ['## 聯絡方式', '', value.contact || '（未留；此回報無法回覆）', ''].join('\n');
  const issueBody = `${redactDiagnosticText(bodyLines.join('\n'))}\n${contactBlock}`;
  const issueTitle = redactDiagnosticText(`[${typeInfo.label}][${APP_VERSION}] ${value.title}`).slice(0, 200);

  return {
    ok: true,
    report: {
      schemaVersion: value.schemaVersion,
      ...(value.attachments ? { attachments: value.attachments } : {}),
      type: value.type,
      title: value.title,
      locale: value.locale,
      appVersion: APP_VERSION,
      includeDiagnostics: value.includeDiagnostics,
      issueTitle,
      issueBody,
      issueLabels: ['source:in-app', 'status:needs-triage', typeInfo.issueLabel],
    },
    plainText: `${issueTitle}\n\n${issueBody}`,
    byteLength: Buffer.byteLength(issueBody, 'utf8'),
  };
}

module.exports = {
  SCHEMA_VERSION,
  REPORT_TYPES,
  LIMITS,
  validateReport,
  collectDiagnostics,
  sanitizeSpoutDiagnostics,
  sanitizePracticeDiagnostics,
  sanitizeClientDiagnostics,
  sanitizeAppSummary,
  buildReport,
};
