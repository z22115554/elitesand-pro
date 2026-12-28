'use strict';

// 連線層失敗（這台電腦根本連不到 YouTube）：DNS 解析失敗、代理連不上、網路不可達、
// 連線被拒。這類錯誤換下載策略也不會好，應該立刻停下來告訴使用者，不要每條路各等十幾秒
// （2026-11-28 實測：沒網路時要輪完 5 條策略、70 秒才報錯）。
// 只認「連線本身」的字樣；「Unable to download API page: HTTP Error 403」這種有連上、
// 只是被 YouTube 擋的錯誤不算，那類換策略常常會成功。
const NETWORK_OFFLINE_PATTERN = /unable to connect to proxy|proxyerror|getaddrinfo (?:failed|enotfound|eai_again)|failed to resolve|temporary failure in name resolution|name or service not known|nodename nor servname|no address associated with hostname|network is unreachable|\benetunreach\b|\behostunreach\b|\benotfound\b|\beai_again\b|\beconnrefused\b|winerror 1005[01]\b|winerror 10061\b|winerror 1100[12]\b|errno 1100[12]\b/;

function isNetworkOfflineError(error) {
  if (!error) return false;
  if (String(error.code || '').toUpperCase() === 'NETWORK_OFFLINE') return true;
  const text = `${error.message || error} ${error.stderr || ''}`.toLowerCase();
  return NETWORK_OFFLINE_PATTERN.test(text);
}

const FFMPEG_CONVERT_MESSAGES = {
  FFMPEG_MISSING: [422, 'FFmpeg 找不到，無法轉換音訊。', '請到「設定 › 元件與更新」檢查或重新下載 FFmpeg，完成後再試。'],
  FFMPEG_LAUNCH_FAILED: [422, 'FFmpeg 無法啟動，未轉換音訊。', '請到「設定 › 元件與更新」檢查或重新下載 FFmpeg，完成後再試。'],
  FFMPEG_CONVERT_TIMEOUT: [504, 'FFmpeg 轉檔逾時，未完成匯入。', '請重試一次；若仍失敗，請回報問題或先匯入本機音檔。'],
  FFMPEG_CONVERT_FAILED: [422, 'FFmpeg 無法完成音訊轉檔。', '請重試一次；若仍失敗，請回報問題或先匯入本機音檔。'],
  DISK_FULL: [507, 'FFmpeg 轉檔時磁碟空間不足。', '請清出音訊存放磁碟的空間後再試。'],
};

function makeFfmpegConversionError(code, stderr = '') {
  const diskFull = /no space left|disk.*full|磁碟.*空間/i.test(stderr);
  const kind = diskFull ? 'DISK_FULL' : (Object.hasOwn(FFMPEG_CONVERT_MESSAGES, code) ? code : 'FFMPEG_CONVERT_FAILED');
  const error = Object.assign(new Error(`FFmpeg 轉碼失敗 [ffmpeg/convert/${kind}]`), { code: kind, ffmpegStage: 'convert' });
  // The Unicode-safe fallback needs the full stderr internally; do not serialize it into reports.
  if (stderr) Object.defineProperty(error, 'ffmpegStderr', { value: stderr });
  return error;
}

// 「這台電腦連不上 YouTube」的證據：只認連線層（逾時、DNS、連線被拒／重設、TLS 握手失敗、
// 抓不到網頁的傳輸錯誤）。有連上但被擋（HTTP 4xx/5xx）、登入、限流、影片本身問題都不算。
const TRANSPORT_FAILURE_PATTERN = /unable to download (?:webpage|api page|\w+ (?:page|data|manifest))|urlopen error|connection (?:reset|aborted|refused|timed out)|\beconnreset\b|\beconnaborted\b|\betimedout\b|remote end closed connection|ssl(?:error)?\b.*(?:handshake|eof|unexpected)|handshake|tlsv1|read operation timed out|timed?\s*out|逾時|超時/;
// 只有這幾類（逾時／連不上）的錯誤才可能是證據；其餘分類一律不是。
const UNREACHABLE_EVIDENCE_CODES = new Set(['NETWORK_OFFLINE', 'IMPORT_TIMEOUT', 'IMPORT_FAILED']);

function isNetworkLevelFailure(error) {
  if (!error) return false;
  const text = `${error.message || error} ${error.stderr || ''}`.toLowerCase();
  if (/http\s*error\s*\d{3}|\b(?:4\d\d|5\d\d)\b.*(?:forbidden|unavailable|not found)/.test(text)) return false;
  // execFile 逾時：子程序被 SIGTERM 終止（使用者取消已在更前面處理）。
  const killedByTimeout = error.killed === true && error.signal === 'SIGTERM';
  const one = classifyOne(error);
  if (!UNREACHABLE_EVIDENCE_CODES.has(one.code)) return false;
  if (one.code !== 'IMPORT_FAILED') return true;
  return killedByTimeout || TRANSPORT_FAILURE_PATTERN.test(text);
}

/** 每次嘗試都是連線層失敗（且至少有一次）才算「這台電腦連不上 YouTube」；混有任何其他種類就不算。 */
function isYouTubeUnreachable(attemptErrors) {
  return Array.isArray(attemptErrors) && attemptErrors.length > 0 && attemptErrors.every(isNetworkLevelFailure);
}

/** 證據齊了就包成 YOUTUBE_UNREACHABLE 錯誤（帶最後一次的技術訊息）；否則原樣回傳 fallback。 */
function toUnreachableErrorIfAll(attemptErrors, fallback) {
  if (!isYouTubeUnreachable(attemptErrors)) return fallback;
  const last = attemptErrors[attemptErrors.length - 1];
  const error = new Error(String(last?.message || last || 'YouTube unreachable'));
  error.code = 'YOUTUBE_UNREACHABLE';
  error.attempts = attemptErrors.slice();
  return error;
}

function makeRestoreTargetChangedError() {
  return Object.assign(new Error('The original audio repair target is no longer current'), { code: 'RESTORE_TARGET_CHANGED' });
}

function classifyImportError(error, options) {
  const result = classifyFailure(error);
  if (!options?.useAccount && !options?.cookieBrowser) return result;
  // 登入重試失敗不再提示同一種救援，也不把暫存檔案路徑或瀏覽器資訊送到面板。
  result.technical = '';
  result.browserCookieFallback = false;
  if (result.code === 'YOUTUBE_AUTH_REQUIRED') {
    result.message = '使用登入狀態後，YouTube 仍拒絕存取這支影片。';
    result.recovery = '請確認登入的帳號能播放這支影片，或改用本機音檔。';
  }
  return result;
}

function classifyFailure(error) {
  if (Array.isArray(error?.attempts) && isYouTubeUnreachable(error.attempts)) {
    const technical = String(error?.message || '').trim();
    return {
      code: 'YOUTUBE_UNREACHABLE',
      status: 503,
      message: '這台電腦目前連不上 YouTube，所以沒有下載到這首歌。',
      recovery: '請先用瀏覽器開啟 youtube.com 確認連得上；也可換個網路（例如手機熱點）、檢查 VPN、代理、防火牆或資安軟體。本機音檔仍可匯入。',
      retryable: true,
      technical,
    };
  }
  return classifyOne(error);
}

function classifyOne(error) {
  const technical = String(error?.message || error || '').trim();
  const code = String(error?.code || '').toUpperCase();
  if (code === 'RESTORE_TARGET_CHANGED') {
    return { code, status: 409, message: '原本要補回的歌曲紀錄已移除或更換，未補回音檔。請重新選擇歌曲。', retryable: false, technical: '' };
  }
  if (code === 'SHARED_AUDIO_REPAIR_ENDED') {
    return { code, status: 409, message: '共用的音檔補回已中止，本次操作未完成。需要時請重新提交。', retryable: true, technical: '' };
  }
  if (error?.ffmpegStage === 'convert' && Object.hasOwn(FFMPEG_CONVERT_MESSAGES, code)) {
    const [status, message, recovery] = FFMPEG_CONVERT_MESSAGES[code];
    return { code, status, message, recovery, retryable: true, technical: '' };
  }
  // 參數 --socket-timeout 與 --cookies 不代表實際錯誤，保留後面的 stderr 供分類。
  const text = `${code} ${technical} ${error?.stderr || ''} ${error?.ffmpegStderr || ''}`.toLowerCase()
    .replace(/--(?:socket-timeout|cookies(?:-from-browser)?)(?:=|[ \t]+)(?:"[^"\r\n]*"|'[^'\r\n]*'|\S+)/g, '');
  if (code === 'IMPORT_CANCELLED' || /cancelled|canceled|已取消/.test(text)) {
    return { code: 'IMPORT_CANCELLED', status: 409, message: '匯入已取消，沒有加入播放清單。', recovery: '需要時可重新加入佇列。', retryable: true, technical };
  }
  const command = typeof error?.path === 'string' ? error.path.split(/[\\/]/).pop() : '';
  const ytDlpLaunch = /^yt-dlp(?:\.exe)?$/i.test(command);
  const ytDlpRecovery = '請到「設定 › 元件與更新」更新 yt-dlp。若仍無法修復，請重新安裝聲嶼後再試。';
  if (code === 'YTDLP_MISSING' || (code === 'ENOENT' && (ytDlpLaunch || technical === 'Bundled yt-dlp unavailable; repair installer'))) {
    return { code: 'YTDLP_MISSING', status: 422, component: 'yt-dlp', stage: 'runtime-start', message: '找不到 yt-dlp，無法開始處理 YouTube 影片。', recovery: ytDlpRecovery, retryable: true, technical: '' };
  }
  if (code === 'YTDLP_CORRUPT' || code === 'YTDLP_UNUSABLE' || (ytDlpLaunch && ['EACCES', 'EPERM', 'ENOEXEC'].includes(code))) {
    return { code: 'YTDLP_UNUSABLE', status: 422, component: 'yt-dlp', stage: 'runtime-start', message: 'yt-dlp 驗證未通過或無法執行，未開始處理 YouTube 影片。', recovery: ytDlpRecovery, retryable: true, technical: '' };
  }
  if (code === 'ENOSPC' || /no space left|disk.*full|磁碟.*空間/.test(text)) {
    return { code: 'DISK_FULL', status: 507, message: '磁碟空間不足，無法完成下載。', recovery: '清出至少 500 MB 空間後再試一次。', retryable: true, technical };
  }
  if (code === 'YOUTUBE_MUSIC_PREMIUM' || /only available to music premium members|music premium members/.test(text)) {
    return { code: 'YOUTUBE_MUSIC_PREMIUM', status: 422, message: '這首 YouTube Music 音樂僅限 Music Premium 播放，無法下載匯入。', recovery: '請改貼可公開播放的 YouTube 影片連結，或匯入本機音檔。', retryable: false, technical };
  }
  if (code === 'YOUTUBE_RATE_LIMITED' || /(?:http\s*error|httperror)?\s*429\b|too many requests|rate.?limit|temporarily blocked|請求.*頻繁/.test(text)) {
    return { code: 'YOUTUBE_RATE_LIMITED', status: 429, message: 'YouTube 暫時限制了這台電腦的請求。', recovery: '程式已停止連續重試；請稍後再匯入，避免持續觸發限制。', retryable: true, technical };
  }
  if (code === 'NOT_SIGNED_IN') {
    return { code: 'YOUTUBE_ACCOUNT_REQUIRED', status: 422, message: 'YouTube Music 尚未登入或登入狀態已失效。', recovery: '請重新登入後再試。', retryable: true, technical: '' };
  }
  if (code === 'PLAYLIST_NEEDS_ACCOUNT') {
    return { code, status: 422, message: '這份歌單可能是私人歌單，或連結已失效。', recovery: '請確認連結及帳號的存取權限。', retryable: true, technical: '' };
  }
  if (code === 'IMPORT_BUSY') {
    return { code, status: 409, message: '這支影片已有另一個匯入工作。', recovery: '請等該工作完成後再試。', retryable: true, technical: '' };
  }
  if (code === 'NETWORK_OFFLINE' || NETWORK_OFFLINE_PATTERN.test(text)) {
    return { code: 'NETWORK_OFFLINE', status: 503, message: '連不上網路，這次沒有下載到音檔。', recovery: '確認網路連線後再試一次。', retryable: true, technical };
  }
  if (code === 'ETIMEDOUT' || /timed?\s*out|timeout|逾時|超時/.test(text)) {
    return { code: 'IMPORT_TIMEOUT', status: 504, message: 'YouTube 回應逾時，這次匯入沒有完成。', recovery: '確認網路後重試；若持續發生，先更新 yt-dlp。', retryable: true, technical };
  }
  // --cookies 是命令參數，出現它不代表 YouTube 要求登入。
  if (/could not copy .{0,50}cookie database|failed to decrypt with dpapi|could not find .{0,50}cookies? database/.test(text)) {
    return { code: 'YOUTUBE_COOKIES_UNAVAILABLE', status: 422, message: '無法讀取瀏覽器的登入狀態。', recovery: '請改用聲嶼內的 YouTube Music 登入，或使用本機音檔。', retryable: true, technical: '' };
  }
  if (code === 'YOUTUBE_AUTH_REQUIRED' || /cookies? required|sign in|login|required to view|confirm your age|authentication|members[- ]?only|認證|登入|會員/.test(text)) {
    return {
      code: 'YOUTUBE_AUTH_REQUIRED',
      status: 422,
      message: '匿名 YouTube 修復流程已嘗試完成，但 YouTube 仍要求登入驗證。',
      recovery: '可在本機面板選擇用帳號重試一次，或改用本機音檔。',
      retryable: true,
      browserCookieFallback: true,
      technical,
    };
  }
  if (/not available in your country|not available in your region|geo.?restrict|country restriction|地區|區域限制/.test(text)) {
    return { code: 'REGION_RESTRICTED', status: 422, message: '這支影片在目前地區無法播放或下載。', recovery: '改用其他官方來源或匯入本機音檔。', retryable: false, technical };
  }
  if (/video unavailable|private video|has been removed|deleted video|this video is unavailable|影片.*下架|私人影片/.test(text)) {
    return { code: 'VIDEO_UNAVAILABLE', status: 404, message: '影片已下架、設為私人或目前不可用。', recovery: '換一個仍可公開播放的 YouTube 連結。', retryable: false, technical };
  }
  if (/找不到 ffmpeg/.test(text)) {
    return { code: 'FFMPEG_MISSING', status: 422, message: '找不到 FFmpeg，YouTube 匯入的轉檔步驟需要它。', recovery: '請到「連線與系統」頁下載 FFmpeg，完成後再重試。', retryable: true, technical };
  }
  return { code: 'IMPORT_FAILED', status: 500, message: 'YouTube 匯入失敗。', recovery: '可重試一次；若仍失敗，請檢查 yt-dlp 或改用本機音檔。', retryable: true, technical };
}

/**
 * 把上面這套面向使用者的產品碼，轉成 telemetry-fields.js 的封閉遙測碼。
 * 回傳 null 代表「這次不算管線失敗，不計入遙測」——目前只有使用者主動
 * 取消是這種情況：那不是 yt-dlp／FFmpeg／網路的問題，算進失敗率只會讓
 * 「匯入到底穩不穩」這個數字失真。
 *
 * YOUTUBE_MUSIC_PREMIUM 與 IMPORT_FAILED（未分類）刻意不列在對照表——
 * 讓它們落到 usage-telemetry.js 的 mapError() 兜底成 'other'，而不是勉強
 * 塞進語意不合的既有分類。
 */
const TELEMETRY_CODE_BY_IMPORT_CODE = {
  IMPORT_CANCELLED: null,
  RESTORE_TARGET_CHANGED: null,
  SHARED_AUDIO_REPAIR_ENDED: null,
  DISK_FULL: 'disk_full',
  YOUTUBE_AUTH_REQUIRED: 'ytdlp_auth_required',
  YOUTUBE_ACCOUNT_REQUIRED: 'ytdlp_auth_required',
  YOUTUBE_RATE_LIMITED: 'ytdlp_rate_limited',
  REGION_RESTRICTED: 'ytdlp_geo_blocked',
  VIDEO_UNAVAILABLE: 'ytdlp_private',
  IMPORT_TIMEOUT: 'ytdlp_timeout',
  FFMPEG_MISSING: 'ffmpeg_missing',
  FFMPEG_LAUNCH_FAILED: 'ffmpeg_failed',
  FFMPEG_CONVERT_TIMEOUT: 'ffmpeg_failed',
  FFMPEG_CONVERT_FAILED: 'ffmpeg_failed',
  NETWORK_OFFLINE: 'network',
  YOUTUBE_UNREACHABLE: 'network',
};

function toImportTelemetryCode(classifiedCode) {
  if (Object.prototype.hasOwnProperty.call(TELEMETRY_CODE_BY_IMPORT_CODE, classifiedCode)) {
    return TELEMETRY_CODE_BY_IMPORT_CODE[classifiedCode];
  }
  return classifiedCode; // 未知碼原樣交給 mapError()，會被歸類 'other'
}

module.exports = { makeRestoreTargetChangedError, makeFfmpegConversionError, classifyImportError, toImportTelemetryCode, isNetworkOfflineError, isYouTubeUnreachable, toUnreachableErrorIfAll };
