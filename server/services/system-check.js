'use strict';

const { APP_VERSION } = require('../utils/app-version');
const ytdlpCompatibility = require('./ytdlp-compatibility');
const ffmpegProvider = require('./ffmpeg-provider');
const usageTelemetry = require('./usage-telemetry');
const { getYtdlpCommand } = require('../utils/ytdlp-command');

const ytdlpUpdater = require('./ytdlp-updater');
const { classifyToolFailure, probeTool, TOOL_TIMEOUT_MS } = require('../utils/tool-probe');
const { YTDLP_TIMEOUT_MS } = ytdlpUpdater;
const CACHE_MS = 60 * 1000;
const YTDLP_COMMAND = getYtdlpCommand();
let cache = null;
let pendingProbe = null;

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
  const dependencyKey = ytdlpUpdater.dependencyCacheKey(YTDLP_COMMAND);
  if (!options.force && cache && cache.dependencyKey === dependencyKey
      && nowMs - cache.checkedAt < CACHE_MS && cachedDownloadedPairStillExists) {
    return { ...cache.payload, ytdlpCompatibility: compatibility.getStatus() };
  }
  if (!cachedDownloadedPairStillExists) cache = null;
  if (!pendingProbe) {
    const probe = probeTools(options, nowMs, dependencyKey).then((result) => {
      if (pendingProbe === probe) cache = result.payload.ytdlp.failureReason === 'updating' ? null : result;
      return result;
    }).finally(() => {
      if (pendingProbe === probe) pendingProbe = null;
    });
    pendingProbe = probe;
  }
  const { payload } = await pendingProbe;
  return { ...payload, ytdlpCompatibility: compatibility.getStatus() };
}

async function probeTools(options, nowMs, dependencyKey) {
  const revision = ytdlpUpdater.dependencyRevision();
  const resolvedFfmpeg = ffmpegProvider.resolveFfmpegPaths();
  const [ytdlpProbe, ffmpegProbe, ffprobeProbe] = await Promise.all([
    ytdlpUpdater.probeDependency(YTDLP_COMMAND, options),
    probeTool(resolvedFfmpeg?.ffmpeg || 'ffmpeg', ['-version'], options),
    probeTool(resolvedFfmpeg?.ffprobe || 'ffprobe', ['-version'], options),
  ]);
  const ytdlp = revision === ytdlpUpdater.dependencyRevision()
    ? ytdlpProbe : { available: false, version: null, failureReason: 'updating' };
  const ffmpeg = ffmpegProbe.result;
  const ffprobe = ffprobeProbe.result;
  const audioToolsAvailable = ffmpeg.available && ffprobe.available;
  const payload = {
    appVersion: APP_VERSION,
    updateRepo: 'z22115554/elitesand-pro',
    ytdlp,
    ffmpeg: {
      ...ffmpeg, available: audioToolsAvailable, ffprobeAvailable: ffprobe.available,
      downloadable: !audioToolsAvailable, download: ffmpegProvider.getDownloadInfo(),
      failureReason: ffmpegProbe.state === 'ok' ? null : ffmpegProbe.state,
      ffprobeFailureReason: ffprobeProbe.state === 'ok' ? null : ffprobeProbe.state,
    },
  };
  // 只在真的重新探測時記錄（跳過快取命中），避免 60 秒內同一個結果被記很多次；
  // 更新中的暫時狀態只回到畫面，略過這次 yt-dlp 統計。
  if (ytdlp.failureReason !== 'updating') {
    usageTelemetry.recordDependency('ytdlp', ytdlp.failureReason || 'ok');
  }
  usageTelemetry.recordDependency('ffmpeg', combinedState(ffmpegProbe.state, ffprobeProbe.state));
  if (options.force && !audioToolsAvailable) {
    const codes = [];
    if (payload.ffmpeg.failureReason) codes.push(`FFMPEG_CHECK_${payload.ffmpeg.failureReason.toUpperCase()}`);
    if (payload.ffmpeg.ffprobeFailureReason) codes.push(`FFPROBE_CHECK_${payload.ffmpeg.ffprobeFailureReason.toUpperCase()}`);
    require('../utils/logger').createLogger('SystemCheck').warn(`音訊元件探測未完成 [${codes.join(', ')}]`);
  }
  return {
    checkedAt: nowMs,
    dependencyKey,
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
