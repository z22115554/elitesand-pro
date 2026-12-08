'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');
const ytdlpCaps = require('../utils/ytdlp-capabilities');
const { createLogger } = require('../utils/logger');
const { getYtdlpCommand } = require('../utils/ytdlp-command');
const ytdlpUpdater = require('./ytdlp-updater');

const execFileAsync = promisify(execFile);
const log = createLogger('YtdlpCompatibility');
const YTDLP_ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
const YTDLP_COMMAND = getYtdlpCommand();

// A public, short video used only to read metadata. It is never downloaded.
// The environment override lets a future maintenance release swap the probe
// without changing the product flow if YouTube retires this particular video.
const PROBE_VIDEO_ID = 'dQw4w9WgXcQ';
const DEFAULT_PROBE_URL = `https://www.youtube.com/watch?v=${PROBE_VIDEO_ID}`;
const PROBE_URL = process.env.ELITESAND_YTDLP_PROBE_URL || DEFAULT_PROBE_URL;
// The bundled probe verifies the exact public video's metadata. A maintenance
// override may intentionally point at another healthy public video, so only
// require a non-empty id in that case.
const EXPECTED_PROBE_VIDEO_ID = PROBE_URL === DEFAULT_PROBE_URL ? PROBE_VIDEO_ID : null;
const DOWNLOAD_PROBE_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

// 探針用的是匿名基本路徑：忽略全域設定（尤其是隱含的 Cookie/代理），yt-dlp 支援時
// 顯式指定 JS runtime。刻意不加 --remote-components：那會讓每次探測都連 GitHub，
// 連線到 GitHub 不穩的網路環境會被誤判成 yt-dlp 不相容。仍然只讀 metadata。
function probeArgs(caps) {
  return [
    ...ytdlpCaps.commonArgs(caps),
    '--skip-download', '--no-playlist', '--no-warnings',
    '--socket-timeout', '8', '--print', '%(id)s', PROBE_URL,
  ];
}

let status = { state: 'not-run', ok: null, checkedAt: 0, durationMs: 0, message: '尚未驗證 YouTube 相容性' };
let inFlight = null;

function getStatus() {
  if (ytdlpUpdater.isUpdating()) return { ...status, state: 'updating', ok: null, message: '' };
  return { ...status };
}

function failureMessage(error) {
  if (error?.code === 'ENOENT') return '找不到 yt-dlp，無法驗證 YouTube 相容性。';
  if (/timeout|timed out|ETIMEDOUT/i.test(String(error?.message || ''))) return '驗證 YouTube 相容性逾時；請檢查網路後重試。';
  return 'yt-dlp 目前無法讀取 YouTube；請先檢查或更新 yt-dlp，再重試。';
}

async function probe(options = {}) {
  if (ytdlpUpdater.isUpdating()) return getStatus();
  if (inFlight) return inFlight;
  const run = options.execFileImpl || execFileAsync;
  const now = options.now || (() => Date.now());
  const startedAt = now();
  status = { state: 'running', ok: null, checkedAt: startedAt, durationMs: 0, message: '正在驗證 YouTube 相容性（不會下載音檔）' };

  inFlight = (async () => {
    try {
      const caps = await ytdlpCaps.ensure(options.execFileImpl ? { run } : {});
      const { stdout } = await run(YTDLP_COMMAND, probeArgs(caps), {
        timeout: 15000,
        windowsHide: true,
        maxBuffer: 64 * 1024,
        env: YTDLP_ENV,
      });
      const ids = String(stdout || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean);
      if (!ids.length || (EXPECTED_PROBE_VIDEO_ID && !ids.includes(EXPECTED_PROBE_VIDEO_ID))) {
        throw new Error('probe metadata did not contain a usable video id');
      }
      status = {
        state: 'ok', ok: true, checkedAt: now(), durationMs: Math.max(0, now() - startedAt),
        message: '已確認 yt-dlp 可以讀取 YouTube（未下載任何音檔）。',
      };
    } catch (error) {
      status = {
        state: 'failed', ok: false, checkedAt: now(), durationMs: Math.max(0, now() - startedAt),
        message: failureMessage(error),
      };
      log.warn(`YouTube 相容性驗證失敗：${status.message}`);
    } finally {
      inFlight = null;
    }
    return getStatus();
  })();
  return inFlight;
}

/** Manual, PIN-gated download verification. yt-dlp --test retrieves only the
 * first ~10 KiB of a public audio stream; -o - writes bytes to stdout, so no
 * downloaded video, cookies or temporary media files are retained. Startup
 * keeps the lightweight metadata-only probe above.
 */
async function probeDownload(options = {}) {
  if (ytdlpUpdater.isUpdating()) return getStatus();
  if (inFlight) {
    try { await inFlight; } catch (_) { /* 前一個檢查自己會記錄結果 */ }
    // 同時有兩個呼叫者在等時，先醒來的那個已經開始新的下載測試：直接共用，不要並行跑兩次。
    if (inFlight) return inFlight;
    if (ytdlpUpdater.isUpdating()) return getStatus();
  }
  const run = options.execFileImpl || execFileAsync;
  const now = options.now || (() => Date.now());
  const startedAt = now();
  status = { state: 'running', ok: null, checkedAt: startedAt, durationMs: 0, message: '正在測試 YouTube 音訊實際下載（不保存音檔）' };
  inFlight = (async () => {
    try {
      const caps = await ytdlpCaps.ensure(options.execFileImpl ? { run } : {});
      const runAudioProbe = (extra = []) => run(YTDLP_COMMAND, [
        ...ytdlpCaps.commonArgs(caps), ...extra, '--quiet', '--no-warnings', '--no-progress',
        '--test', '--no-playlist', '--socket-timeout', '8', '-f', 'bestaudio/best',
        '-o', '-', DOWNLOAD_PROBE_URL,
      ], { timeout: 45000, maxBuffer: 512 * 1024, encoding: 'buffer', windowsHide: true, env: YTDLP_ENV });
      let stdout;
      try {
        ({ stdout } = await runAudioProbe());
      } catch (primaryError) {
        // Mirror the real import's primary-first behavior. Never retry a 429.
        const errorText = String(primaryError?.stderr || primaryError?.message || '');
        if (!caps.remoteComponents || /429|rate.?limit|too many requests/i.test(errorText)) throw primaryError;
        ({ stdout } = await runAudioProbe(['--remote-components', 'ejs:github']));
      }
      const bytes = Buffer.isBuffer(stdout) ? stdout.length : Buffer.byteLength(String(stdout || ''));
      if (bytes < 1024) throw new Error('download test did not return audio data');
      status = { state: 'ok', ok: true, checkedAt: now(), durationMs: Math.max(0, now() - startedAt),
        message: '已確認可以實際下載 YouTube 音訊測試片段（未保存音檔）。' };
    } catch (error) {
      const message = String(error?.stderr || error?.message || '');
      const reason = /403|Forbidden/i.test(message) ? 'HTTP 403' :
        /sign in|login|bot/i.test(message) ? 'YouTube 要求登入' :
        /timed? ?out|ETIMEDOUT/i.test(message) ? '連線逾時' : '音訊下載失敗';
      status = { state: 'failed', ok: false, checkedAt: now(), durationMs: Math.max(0, now() - startedAt),
        message: `YouTube 音訊下載驗證失敗（${reason}）；讀取影片資訊成功不代表音訊可下載。` };
      log.warn(`YouTube 音訊下載驗證失敗：${reason}`);
    } finally {
      inFlight = null;
    }
    return getStatus();
  })();
  return inFlight;
}

function scheduleProbe(delayMs = 250) {
  const timer = setTimeout(() => { probe().catch(() => {}); }, Math.max(0, Number(delayMs) || 0));
  timer.unref?.();
  return timer;
}

function resetForTests() {
  status = { state: 'not-run', ok: null, checkedAt: 0, durationMs: 0, message: '尚未驗證 YouTube 相容性' };
  inFlight = null;
}

module.exports = {
  PROBE_VIDEO_ID,
  PROBE_URL,
  EXPECTED_PROBE_VIDEO_ID,
  probeArgs,
  getStatus,
  probe,
  probeDownload,
  scheduleProbe,
  _resetForTests: resetForTests,
};
