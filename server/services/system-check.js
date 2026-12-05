'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');
const { APP_VERSION } = require('../utils/app-version');
const ytdlpCompatibility = require('./ytdlp-compatibility');
const ffmpegProvider = require('./ffmpeg-provider');
const usageTelemetry = require('./usage-telemetry');
const { getYtdlpCommand } = require('../utils/ytdlp-command');

const execFileAsync = promisify(execFile);
const TOOL_ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
const CACHE_MS = 60 * 1000;
const YTDLP_COMMAND = getYtdlpCommand();
let cache = null;
let pendingProbe = null;

// 等「<工具> --version」回應的上限。yt-dlp.exe 是打包成單一執行檔的 Python 程式，每次啟動都要先
// 解壓，再加上防毒掃描，冷啟動常要 3～4 秒；原本三個工具一律 2.5 秒，慢一點的電腦就被當成
// 「找不到 yt-dlp」（使用者回報的紀錄裡，這支檢查剛好都花 2.5 秒，另一支等比較久的檢查則成功）。
// 上限仍要低於面板等這支 API 的 10 秒（audio-component-setup.js）。
const YTDLP_TIMEOUT_MS = 8000;
const TOOL_TIMEOUT_MS = 5000;

/**
 * 檢查失敗的原因分類，只給匿名統計用（UI 一律只看 available）。只讀 execFile 錯誤的
 * 結構化欄位：spawn 回 ENOENT＝找不到執行檔；被 timeout 砍掉（killed／ETIMEDOUT）＝逾時；
 * 其餘（權限、程式自己結束碼非 0、輸出過大…）都是 error。從不看錯誤訊息。
 */
function classifyToolFailure(error) {
  if (error && error.code === 'ENOENT') return 'missing';
  // execFile 逾時：killed=true、有 signal、code 是 null。輸出過大也會被砍（killed=true），
  // 但那時 code 是 ERR_CHILD_PROCESS_STDIO_MAXBUFFER，不能算成逾時。
  if (error && (error.code === 'ETIMEDOUT' || (error.killed === true && error.signal && error.code == null))) return 'timeout';
  return 'error';
}

async function probeTool(command, args, options = {}) {
  const run = options.execFileImpl || execFileAsync;
  try {
    const { stdout, stderr } = await run(command, args, {
      timeout: options.timeoutMs || TOOL_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 256 * 1024,
      env: TOOL_ENV,
    });
    const firstLine = String(stdout || stderr || '').split(/\r?\n/).find(Boolean) || '';
    return { result: { available: true, version: firstLine.slice(0, 160) }, state: 'ok' };
  } catch (error) {
    return { result: { available: false, version: null }, state: classifyToolFailure(error) };
  }
}

async function toolStatus(command, args, options = {}) {
  return (await probeTool(command, args, options)).result;
}

/** ffmpeg 與 ffprobe 要兩個都能用才算可用；不能用時取較嚴重的原因（找不到 > 逾時 > 其他） */
function combinedState(...states) {
  for (const state of ['missing', 'timeout', 'error']) if (states.includes(state)) return state;
  return 'ok';
}

// Deliberately contains public product/tool state only: callers may show it in
// onboarding or include it in a manually requested diagnostic bundle.
async function getSystemCheck(options = {}) {
  const now = options.now || (() => Date.now());
  const compatibility = options.compatibility || ytdlpCompatibility;
  const nowMs = now();
  const cachedDownloadedPairStillExists = !cache
    || cache.ffmpegSource !== 'downloaded'
    || !cache.payload?.ffmpeg?.available
    || ffmpegProvider.hasDownloadedPair();
  if (!options.force && cache && nowMs - cache.checkedAt < CACHE_MS && cachedDownloadedPairStillExists) {
    return { ...cache.payload, ytdlpCompatibility: compatibility.getStatus() };
  }
  if (!cachedDownloadedPairStillExists) cache = null;
  if (!pendingProbe) {
    const probe = probeTools(options, nowMs).then((result) => {
      if (pendingProbe === probe) cache = result;
      return result;
    }).finally(() => {
      if (pendingProbe === probe) pendingProbe = null;
    });
    pendingProbe = probe;
  }
  const { payload } = await pendingProbe;
  return { ...payload, ytdlpCompatibility: compatibility.getStatus() };
}

async function probeTools(options, nowMs) {
  const resolvedFfmpeg = ffmpegProvider.resolveFfmpegPaths();
  const [ytdlpProbe, ffmpegProbe, ffprobeProbe] = await Promise.all([
    probeTool(YTDLP_COMMAND, ['--version'], { ...options, timeoutMs: YTDLP_TIMEOUT_MS }),
    probeTool(resolvedFfmpeg?.ffmpeg || 'ffmpeg', ['-version'], options),
    probeTool(resolvedFfmpeg?.ffprobe || 'ffprobe', ['-version'], options),
  ]);
  const ytdlp = ytdlpProbe.result;
  const ffmpeg = ffmpegProbe.result;
  const ffprobe = ffprobeProbe.result;
  const audioToolsAvailable = ffmpeg.available && ffprobe.available;
  const payload = {
    appVersion: APP_VERSION,
    updateRepo: 'z22115554/elitesand-pro',
    // 沒通過時附上原因（missing／timeout／error），畫面才不會把「啟動太慢」說成「找不到」。
    ytdlp: ytdlpProbe.state === 'ok' ? ytdlp : { ...ytdlp, failureReason: ytdlpProbe.state },
    ffmpeg: {
      ...ffmpeg, available: audioToolsAvailable, ffprobeAvailable: ffprobe.available,
      downloadable: !audioToolsAvailable, download: ffmpegProvider.getDownloadInfo(),
      failureReason: ffmpegProbe.state === 'ok' ? null : ffmpegProbe.state,
      ffprobeFailureReason: ffprobeProbe.state === 'ok' ? null : ffprobeProbe.state,
    },
  };
  // 只在真的重新探測時記錄（跳過快取命中），避免 60 秒內同一個結果被記很多次；
  // 布林語意本身已經冪等，這裡只是不必要地少做幾次函式呼叫。
  // 2.4.0 起細分原因：ok／missing（找不到）／timeout／error。畫面上顯示的內容不變。
  usageTelemetry.recordDependency('ytdlp', ytdlpProbe.state);
  usageTelemetry.recordDependency('ffmpeg', combinedState(ffmpegProbe.state, ffprobeProbe.state));
  if (options.force && !audioToolsAvailable) {
    const codes = [];
    if (payload.ffmpeg.failureReason) codes.push(`FFMPEG_CHECK_${payload.ffmpeg.failureReason.toUpperCase()}`);
    if (payload.ffmpeg.ffprobeFailureReason) codes.push(`FFPROBE_CHECK_${payload.ffmpeg.ffprobeFailureReason.toUpperCase()}`);
    require('../utils/logger').createLogger('SystemCheck').warn(`音訊元件探測未完成 [${codes.join(', ')}]`);
  }
  return {
    checkedAt: nowMs,
    payload,
    // 只記來源類型，不保存/回傳本機路徑。若下載版 pair 在程式執行期間被刪除，
    // 下一次讀 cache 就能用便宜的 existsSync 立即讓 60 秒快取失效。
    ffmpegSource: resolvedFfmpeg?.source || null,
  };
}

function clearCache() {
  cache = null;
  // After a tool install, a probe started with the old tool must not repopulate the cache.
  pendingProbe = null;
}

module.exports = {
  getSystemCheck, toolStatus, probeTool, classifyToolFailure, combinedState, clearCache, _resetForTests: clearCache,
  YTDLP_TIMEOUT_MS, TOOL_TIMEOUT_MS,
};
