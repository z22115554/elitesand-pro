/**
 * AI 分離 runtime 按需下載（docs/AI-SEPARATION-PLAN.md A2）。
 *
 * 形狀照抄 ffmpeg-provider.js（D-1 決策的同一套模式）：不預裝在 installer 裡（這次是
 * GB 級的 embeddable Python + PyTorch CUDA，比 FFmpeg 更不該塞進安裝包），使用者需要
 * AI 分離時才下載；沒下載不影響其他功能。全部先驗證雜湊才能用，雜湊不符一律拒絕。
 *
 * 下載對象分兩段：
 * 1. Python embeddable（python.org 官方）——這頁只公布 MD5，不像 FFmpeg 來源有現成的
 *    SHA-256 文字檔可先抓。做法比照 npm lockfile 的邏輯：自己下載一次驗過 MD5 相符，
 *    算出 SHA-256 釘死在 PYTHON_EMBED_SHA256，之後每次下載驗證這個值，不再信任
 *    python.org 當下回應了什麼——這樣可以繼續沿用跟 FFmpeg 一樣的 SHA-256 驗證程式碼。
 * 2. PyTorch CUDA + audio-separator——使用受保護的完整版本／雜湊 lock，pip
 *    --require-hashes 驗證每個傳遞相依；不允許 build isolation 私下下載未鎖套件。
 *
 * Hermetic：全部裝在 dataDir/ai-runtime/，不動 machine-wide PATH／PYTHONPATH，
 * 不偵測或重用使用者既有的 Python/Conda/ComfyUI（AI-SEPARATION-PLAN.md §5-1）。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');
const { aiDataDir, assertAiStorageWritable } = require('../utils/app-paths');
const { createLogger } = require('../utils/logger');
const { safeRemove } = require('../utils/safe-remove');
const { inspectDiskSpace } = require('./disk-space');
const { withFfmpegOnPath } = require('./ffmpeg-provider');
const { MODEL: PRIMARY_MODEL, ensureSupportFiles, downloadPrimaryModelFile } = require('./primary-model-download');
const packageTrust = require('./python-package-trust');

const log = createLogger('AIRuntimeProvider');

const RUNTIME_DIR = path.join(aiDataDir, 'ai-runtime');
const PYTHON_DIR = path.join(RUNTIME_DIR, 'python');
const { MAC_PYTHON, MAC_RUNTIME_ID, MIN_DARWIN_MAJOR } = require('./python-mac-runtime-trust');
const os = require('os');
const { execFile } = require('child_process');

/** 依平台回傳 runtime 的 Python 執行檔：Windows 是 embeddable 的 python.exe，Mac 是 python-build-standalone 的 bin/python3 */
function pythonExeFor(platform = process.platform, pythonDir = PYTHON_DIR) {
  return platform === 'darwin' ? path.join(pythonDir, ...MAC_PYTHON.executable) : path.join(pythonDir, 'python.exe');
}
function sitePackagesFor(platform = process.platform, pythonDir = PYTHON_DIR) {
  return platform === 'darwin' ? path.join(pythonDir, ...MAC_PYTHON.sitePackages) : path.join(pythonDir, 'Lib', 'site-packages');
}
const PYTHON_EXE = pythonExeFor();
const MARKER_FILE = path.join(RUNTIME_DIR, '.installed.json');
const MODEL_DIR = path.join(aiDataDir, 'ai-models');
const MODEL_FILENAME = 'vocals_mel_band_roformer.ckpt';
const MODEL_FILE = path.join(MODEL_DIR, MODEL_FILENAME);
const MODEL_MIN_BYTES = 850 * 1024 * 1024;

const PYTHON_EMBED_VERSION = '3.11.9';
const PYTHON_EMBED_URL = `https://www.python.org/ftp/python/${PYTHON_EMBED_VERSION}/python-${PYTHON_EMBED_VERSION}-embed-amd64.zip`;
// 2026-08-17 自己下載驗過：MD5 6d9aa08531d48fcc261ba667e2df17c4，跟 python.org 官網公布值相符。
const PYTHON_EMBED_SHA256 = '009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b';

// Complete versions and transitive artifact hashes live in python-locks/.
const { GET_PIP_URL, verifyGetPip } = require('./python-bootstrap-trust');
// 練唱的高精度原唱音高（torchcrepe tiny，約 90MB，內附權重）。--no-deps：它要的 librosa／scipy／torch
// 都已由 audio-separator 裝好；讓 pip 自己解相依可能把 torch 換掉，弄壞人聲分離的 CUDA 版本。
const PRACTICE_PITCH_PACKAGE = 'torchcrepe==0.0.24';

// Python embeddable + 完整安裝的 site-packages（torch cu124 wheel 本身就 ~2.5GB）
// 保守估計要留 6GB 才夠，不能只算 zip 大小。
const REQUIRED_DISK_BYTES = 6 * 1024 * 1024 * 1024;

const MAX_ZIP_BYTES = 50 * 1024 * 1024; // python embeddable 只有 ~11MB，超過代表上游檔案異常
const MAX_REDIRECTS = 5;
const DOWNLOAD_TOTAL_TIMEOUT_MS = 10 * 60 * 1000;
const DOWNLOAD_IDLE_TIMEOUT_MS = 30 * 1000;

function practicePitchModelFile(pythonDir = PYTHON_DIR, platform = process.platform) {
  return path.join(sitePackagesFor(platform, pythonDir), 'torchcrepe', 'assets', 'tiny.pth');
}

/**
 * Mac 能不能裝 AI 分離：只支援 Apple Silicon＋macOS 14 以上（PyTorch 不出 Intel Mac 版本）。
 * 回傳 { supported, reason }，reason：'intel'｜'macos_old'｜'not_mac'｜null。
 * Windows 一律 { supported: true }（既有行為）。
 */
function macSupport({ platform = process.platform, arch = process.arch, release = os.release() } = {}) {
  if (platform === 'win32') return { supported: true, reason: null };
  if (platform !== 'darwin') return { supported: false, reason: 'not_mac' };
  if (arch !== 'arm64') return { supported: false, reason: 'intel' };
  const darwinMajor = Number.parseInt(String(release).split('.')[0], 10);
  if (!Number.isInteger(darwinMajor) || darwinMajor < MIN_DARWIN_MAJOR) return { supported: false, reason: 'macos_old' };
  return { supported: true, reason: null };
}

function expectedRuntimeId(platform = process.platform) {
  return platform === 'darwin' ? MAC_RUNTIME_ID : PYTHON_EMBED_VERSION;
}

/** 練唱的高精度音高元件是否可用（沒有時練唱仍可用，改走 YIN）。 */
function isPracticePitchModelAvailable() {
  try { return isAvailable() && fs.statSync(practicePitchModelFile()).size > 1e6; } catch (_) { return false; }
}

function isAvailable() {
  try {
    if (!fs.existsSync(PYTHON_EXE) || !fs.existsSync(MARKER_FILE)) return false;
    const marker = JSON.parse(fs.readFileSync(MARKER_FILE, 'utf8'));
    return marker.pythonEmbedVersion === expectedRuntimeId() && marker.pipInstallDone === true;
  } catch (_) {
    return false;
  }
}

// PyTorch 的 torch.save() 自 1.6 起預設輸出 ZIP 容器（本體是 "PK\x03\x04" 開頭）。
// 這裡刻意只讀開頭 4 bytes，不是完整雜湊驗證——沒有官方公布這個模型檔案的雜湊值可釘死
// （不像 Python embeddable 有自己驗過的 PYTHON_EMBED_SHA256），所以只能擋「明顯不是
// 這個格式」的損毀（例如下載中斷、被覆蓋成 HTML 錯誤頁），擋不住檔案中段位元翻轉這種
// 大小與開頭都正常、內容卻壞掉的損毀。
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function hasValidCheckpointHeader(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(4);
    const bytesRead = fs.readSync(fd, header, 0, 4, 0);
    return bytesRead === 4 && header.equals(ZIP_MAGIC);
  } catch (_) {
    return false;
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) { /* best effort */ } }
  }
}

function isModelAvailable() {
  try {
    const stat = fs.statSync(MODEL_FILE);
    return stat.size >= MODEL_MIN_BYTES && hasValidCheckpointHeader(MODEL_FILE);
  } catch (_) {
    return false;
  }
}

/**
 * audio-separator 的模型下載不是我們自己控制的原子寫入；網路中斷時可能留下同名的
 * 半成品，下一次 --download_model_only 又把「檔案已存在」當成完成，形成永久卡在 77%
 * 的狀態。正式模型未達最低合理大小時一律視為不可用並刪除；同時清掉常見暫存尾碼，
 * 讓下一次下載一定從乾淨狀態開始。完整模型絕不碰。
 */
function cleanupInvalidPrimaryModel() {
  let removed = false;
  try {
    const stat = fs.statSync(MODEL_FILE);
    if (!stat.isFile() || stat.size < MODEL_MIN_BYTES || !hasValidCheckpointHeader(MODEL_FILE)) {
      safeRemove(MODEL_FILE);
      removed = true;
    }
  } catch (_) { /* 沒有正式模型 */ }

  for (const suffix of ['.part', '.tmp', '.download', '.crdownload']) {
    const candidate = `${MODEL_FILE}${suffix}`;
    if (!fs.existsSync(candidate)) continue;
    safeRemove(candidate);
    removed = true;
  }
  return removed;
}

// ─── 以下 fetchToBuffer/fetchToFile 跟 ffmpeg-provider.js 是同一套邏輯，
// 兩邊都是自成一體的模組（不是共用 library），照專案慣例各自持有一份 ───

function fetchToBuffer(url, { maxBytes, redirectsLeft = MAX_REDIRECTS } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'Elitesand-Pro-AIRuntime-Provider' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) { reject(new Error('重新導向次數過多')); return; }
        const redirectUrl = new URL(res.headers.location, url).toString();
        fetchToBuffer(redirectUrl, { maxBytes, redirectsLeft: redirectsLeft - 1 }).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`下載失敗，HTTP ${res.statusCode}: ${url}`));
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (maxBytes && total > maxBytes) {
          res.destroy();
          reject(new Error('下載內容超過預期大小上限，已中止'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    request.on('error', reject);
    request.setTimeout(30000, () => request.destroy(new Error('下載逾時')));
  });
}

function fetchToFile(url, filePath, {
  maxBytes,
  redirectsLeft = MAX_REDIRECTS,
  deadline = Date.now() + DOWNLOAD_TOTAL_TIMEOUT_MS,
  idleTimeoutMs = DOWNLOAD_IDLE_TIMEOUT_MS,
  onProgress,
  abortSignal,
} = {}) {
  return new Promise((resolve, reject) => {
    let response = null;
    let settled = false;
    const remainingMs = Math.max(1, deadline - Date.now());
    const totalTimer = setTimeout(() => {
      const error = new Error('下載總時間超過 10 分鐘，已中止並嘗試其他來源');
      response?.destroy(error);
      request.destroy(error);
    }, remainingMs);

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(totalTimer);
      fn(value);
    };

    if (abortSignal) {
      const cancelled = () => Object.assign(new Error('下載已取消'), { code: 'CANCELLED' });
      if (abortSignal.aborted) { finish(reject, cancelled()); return; }
      // 取消時要真的斷線：只 reject 的話底下的串流會繼續寫檔，跟呼叫端的清暫存檔互搶。
      abortSignal.addEventListener('abort', () => {
        finish(reject, cancelled());
        const error = cancelled();
        response?.destroy(error);
        request.destroy(error);
      }, { once: true });
    }

    const request = https.get(url, { headers: { 'User-Agent': 'Elitesand-Pro-AIRuntime-Provider' } }, async (res) => {
      response = res;
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) {
          finish(reject, new Error('重新導向次數過多'));
          return;
        }
        clearTimeout(totalTimer);
        const redirectUrl = new URL(res.headers.location, url).toString();
        fetchToFile(redirectUrl, filePath, {
          maxBytes, redirectsLeft: redirectsLeft - 1, deadline, idleTimeoutMs, onProgress, abortSignal,
        }).then(resolve, reject);
        settled = true;
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        finish(reject, new Error(`下載失敗，HTTP ${res.statusCode}: ${url}`));
        return;
      }

      const contentLength = Number.parseInt(res.headers['content-length'] || '', 10);
      const totalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null;
      if (maxBytes && totalBytes && totalBytes > maxBytes) {
        res.destroy();
        finish(reject, new Error('下載內容超過預期大小上限，已中止'));
        return;
      }

      let downloadedBytes = 0;
      const startedAt = Date.now();
      const hash = crypto.createHash('sha256');
      const meter = new Transform({
        transform(chunk, _encoding, callback) {
          downloadedBytes += chunk.length;
          if (maxBytes && downloadedBytes > maxBytes) {
            callback(new Error('下載內容超過預期大小上限，已中止'));
            return;
          }
          hash.update(chunk);
          const elapsedSeconds = Math.max(0.001, (Date.now() - startedAt) / 1000);
          onProgress?.({
            downloadedBytes,
            totalBytes,
            percent: totalBytes ? Math.min(100, (downloadedBytes / totalBytes) * 100) : null,
            speedBytesPerSec: downloadedBytes / elapsedSeconds,
          });
          callback(null, chunk);
        },
      });

      try {
        await pipeline(res, meter, fs.createWriteStream(filePath, { flags: 'w' }));
        finish(resolve, { downloadedBytes, totalBytes, sha256: hash.digest('hex') });
      } catch (error) {
        finish(reject, error);
      }
    });

    request.on('error', (error) => finish(reject, error));
    request.setTimeout(idleTimeoutMs, () => request.destroy(new Error('下載連線 30 秒沒有收到資料，已中止')));
  });
}

/** python311._pth 預設把 site-packages 註解掉（embeddable 版預設不吃 pip 裝的套件）；
 * 拿掉那行註解，pip 裝的東西才 import 得到。找不到就視為上游打包結構變了，直接報錯
 * 而不是靜默裝出一個 import 不到套件的半殘 runtime。 */
/**
 * 安全解壓（取代 adm-zip 的 extractAllTo）。
 *
 * GHSA-vwc7-r8mq-g2x9：adm-zip >= 0.5.9 的 extractAllTo 會跟隨目的地既有的
 * symlink，可被用來把檔案寫到目標目錄外。0.6.0（目前最新）仍在範圍內，上游還
 * 沒有修好的版本，而降版到 0.5.8 是 semver-major、會退掉八個版本的修正——
 * 更新器與 FFmpeg 供應都依賴這個套件，不值得為此冒險。
 *
 * 本專案其他用到 adm-zip 的地方（app-updater / app-updater-v2 / ffmpeg-provider）
 * 都是「讀 entry 資料再寫到程式自己決定的路徑」，zip 內的路徑不決定寫入位置，
 * 結構上就免疫；只有這裡原本用 extractAllTo。所以修這一處就夠，不必動相依。
 *
 * 這個 zip 本身有釘死的 SHA-256 驗證（PYTHON_EMBED_SHA256），所以實際上要先
 * 打破雜湊才談得上利用；以下是縱深防禦。
 */
function safeExtractAll(zip, targetDir) {
  const root = path.resolve(targetDir);
  for (const entry of zip.getEntries()) {
    const name = String(entry.entryName || '');
    if (!name || name.includes('\0')) throw new Error('壓縮檔含非法的項目名稱');

    // zip 內一律以 / 分隔；正規化後必須仍落在 root 之內（擋絕對路徑與 .. 逃逸）
    const dest = path.resolve(root, name.replace(/\\/g, '/'));
    if (dest !== root && !dest.startsWith(root + path.sep)) {
      throw new Error(`壓縮檔項目逃出目標目錄：${name}`);
    }

    if (entry.isDirectory) { fs.mkdirSync(dest, { recursive: true }); continue; }

    // Unix symlink 在 zip 裡是 external attributes 高 16 位的 S_IFLNK(0xA000)
    const unixMode = ((entry.header && entry.header.attr) || 0) >>> 16;
    if ((unixMode & 0xF000) === 0xA000) throw new Error(`壓縮檔含符號連結：${name}`);

    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // 目的地若已是 symlink 就先移除，避免經由既有連結寫到別處（這正是該 CVE 的手法）
    try {
      if (fs.lstatSync(dest).isSymbolicLink()) fs.unlinkSync(dest);
    } catch (_) { /* 不存在就直接寫 */ }
    fs.writeFileSync(dest, entry.getData());
  }
}

function enableSitePackages(pythonDir) {
  const pthFiles = fs.readdirSync(pythonDir).filter((f) => /^python3\d+\._pth$/.test(f));
  if (pthFiles.length !== 1) {
    throw new Error(`找不到唯一的 python3xx._pth（找到 ${pthFiles.length} 個），embeddable 套件打包結構可能變了`);
  }
  const pthPath = path.join(pythonDir, pthFiles[0]);
  const content = fs.readFileSync(pthPath, 'utf8');
  const patched = content.replace(/^#\s*import site/m, 'import site');
  if (patched === content && !/^import site/m.test(content)) {
    throw new Error(`${pthFiles[0]} 裡找不到 "#import site" 可以取消註解`);
  }
  fs.writeFileSync(pthPath, patched, 'utf8');
}

function cancelledError() {
  return Object.assign(new Error('安裝已取消'), { code: 'CANCELLED' });
}

// 取消時要連子行程一起收掉（pip 偶爾會再開子行程），Windows 上 proc.kill() 只殺得到最外層。
function killProcessTree(proc) {
  try { proc.kill(); } catch (_) { /* 已結束 */ }
  if (process.platform === 'win32' && proc && proc.pid) {
    try {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        .on('error', () => { /* taskkill 不存在就只靠上面的 kill */ });
    } catch (_) { /* best effort */ }
  }
}

let installShutdown = new AbortController();

function runPythonStep(args, { cwd, pythonExe = PYTHON_EXE, onOutput, spawnImpl = spawn, timeoutMs = 20 * 60 * 1000, env, abortSignal } = {}) {
  abortSignal = abortSignal ? AbortSignal.any([abortSignal, installShutdown.signal]) : installShutdown.signal;
  return new Promise((resolve, reject) => {
    if (abortSignal.aborted) { reject(cancelledError()); return; }
    assertAiStorageWritable();
    let settled = false;
    let cancelled = false;
    let cancelFallback = null;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(cancelFallback);
      abortSignal?.removeEventListener('abort', onAbort);
      fn(value);
    };
    // pip wheels and extraction scratch files should not silently fill C:.
    // Use a private per-step directory when the desktop chose external storage.
    let scratch = null;
    const childEnv = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', ...env };
    if (process.platform === 'win32' && process.env.ELITESAND_AI_STORAGE_MODE && process.env.ELITESAND_AI_DATA_DIR !== process.env.ELITESAND_DATA_DIR) {
      const root = path.join(aiDataDir, '.install-tmp');
      fs.mkdirSync(root, { recursive: true });
      scratch = fs.mkdtempSync(path.join(root, 'step-'));
      for (const key of Object.keys(childEnv)) if (['TEMP', 'TMP', 'TMPDIR'].includes(key.toUpperCase())) delete childEnv[key];
      Object.assign(childEnv, { TEMP: scratch, TMP: scratch, TMPDIR: scratch });
    }
    const cleanScratch = () => { if (scratch) fs.promises.rm(scratch, { recursive: true, force: true }).catch(() => {}); };
    let proc;
    try { proc = spawnImpl(pythonExe, args, {
      cwd,
      windowsHide: true,
      // withFfmpegOnPath：audio-separator 的 Separator.__init__ 無條件用裸指令檢查 ffmpeg，
      // 只認 PATH。少了這層，連 --download_model_only 這種根本不用 ffmpeg 的步驟也會被
      // FileNotFoundError 擋掉（使用者用程式內按鈕下載的 ffmpeg 在 dataDir/bin，不在 PATH 上）。
      // env 參數：其他呼叫端（例如 section-runtime-provider.js 需要另外設 HF_HOME/TORCH_HOME）
      // 可以疊加自己的變數，預設值不變，不影響既有呼叫。
      env: withFfmpegOnPath(childEnv),
    }); } catch (error) { cleanScratch(); reject(error); return; }
    let stderrTail = '';
    const timer = setTimeout(() => {
      killProcessTree(proc);
      settle(reject, new Error(`指令逾時（${Math.round(timeoutMs / 1000)}s）：python ${args.join(' ')}`));
    }, timeoutMs);
    // 使用者取消：殺掉行程後等它真的結束才回報，呼叫端緊接著清半成品時檔案才不會還被鎖住。
    // 萬一 exit 事件一直不來，5 秒後照樣回報取消，不讓取消本身卡住。
    function onAbort() {
      if (settled || cancelled) return;
      cancelled = true;
      killProcessTree(proc);
      cancelFallback = setTimeout(() => settle(reject, cancelledError()), 5000);
    }
    abortSignal?.addEventListener('abort', onAbort, { once: true });
    proc.stdout?.on('data', (chunk) => onOutput?.(chunk.toString('utf8')));
    proc.stderr?.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrTail = (stderrTail + text).slice(-4000);
      onOutput?.(text);
    });
    proc.on('error', (err) => { cleanScratch(); settle(reject, cancelled ? cancelledError() : err); });
    proc.on('exit', (code) => {
      cleanScratch();
      if (cancelled) settle(reject, cancelledError());
      else if (code === 0) settle(resolve);
      else settle(reject, new Error(`指令失敗（exit ${code}）：python ${args.join(' ')}\n${stderrTail}`));
    });
  });
}

// ─── pip / tqdm 即時輸出解析：把「安裝套件」「下載主模型」這兩個原本靜默的長步驟
// 拆成可讀的子階段與位元組進度。帶 \r 的進度列也吃。 ───
function parseByteSize(str) {
  const m = String(str).match(/([\d.]+)\s*(K|M|G|T)?i?B?/i);
  if (!m) return null;
  const mult = { '': 1, K: 1e3, M: 1e6, G: 1e9, T: 1e12 }[(m[2] || '').toUpperCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

function parseToolProgress(text) {
  const out = {};
  for (const raw of String(text).split(/[\r\n]+/)) {
    const line = raw.trim();
    if (!line) continue;

    // pip：正在下載某個 wheel（`Downloading torch-2.6.0+cu124-...whl (2.5 GB)`）
    let m = line.match(/^Downloading\s+([A-Za-z0-9._+-]+?)-\d[\w.+]*\.(?:whl|tar\.gz|zip)\b/i);
    if (m) out.step = 'pip-download', out.detail = m[1];
    m = line.match(/^Downloading\s+\S+\s+\(([\d.]+\s*[KMGT]?i?B)\)/i);
    if (m) { const t = parseByteSize(m[1]); if (t != null) out.totalBytes = t; }

    // pip：解析相依
    m = line.match(/^Collecting\s+([A-Za-z0-9._[\]-]+)/i);
    if (m && !out.step) out.step = 'pip-resolve', out.detail = m[1].replace(/[<>=!~[].*/, '');

    // pip：開始安裝（解壓，無位元組訊號）
    if (/^Installing collected packages/i.test(line) || /^Successfully installed/i.test(line)) {
      out.step = 'pip-install';
      out.downloadedBytes = null;
      out.totalBytes = null;
    }

    // tqdm（audio-separator 主模型）：`name:  45%|████▌     | 410M/913M [00:32<00:38, 12.8MB/s]`
    m = line.match(/\|\s*([\d.]+\s*[KMGT]?i?B?)\s*\/\s*([\d.]+\s*[KMGT]?i?B?)\s*[[\]]/i);
    if (m) {
      const cur = parseByteSize(m[1]); const tot = parseByteSize(m[2]);
      if (cur != null) out.downloadedBytes = cur;
      if (tot != null) out.totalBytes = tot;
      if (!out.step) out.step = 'model-download';
    }

    // pip Rich 進度列：`1.5/2.5 GB 42.1 MB/s`
    m = line.match(/(?:^|\s)([\d.]+)\s*\/\s*([\d.]+)\s*(K|M|G|T)i?B(?:\s|$)/i);
    if (m) {
      const mult = { K: 1e3, M: 1e6, G: 1e9, T: 1e12 }[m[3].toUpperCase()] || 1;
      out.downloadedBytes = Math.round(parseFloat(m[1]) * mult);
      out.totalBytes = Math.round(parseFloat(m[2]) * mult);
      if (!out.step) out.step = 'pip-download';
    }
  }
  return out;
}

let downloadInFlight = null;
let downloadStatus = { active: false, stage: 'idle', percent: null, error: null, updatedAt: null };

function setDownloadStatus(patch) {
  downloadStatus = { ...downloadStatus, ...patch, updatedAt: Date.now() };
}
function getDownloadStatus() {
  return { ...downloadStatus };
}

function publishRuntime(tmpPythonDir, runtimeId) {
  // 先移除舊目錄，再寫完成標記。只有最後的 rename 成功後，標記和正式執行檔才會同時存在。
  // 即使程式在兩步之間退出，下一次也只會看到可安全清掉的暫存目錄。
  if (!safeRemove(PYTHON_DIR)) fs.rmdirSync(PYTHON_DIR);
  fs.writeFileSync(MARKER_FILE, JSON.stringify({
    pythonEmbedVersion: runtimeId,
    pipInstallDone: true,
    installedAt: new Date().toISOString(),
  }, null, 2), 'utf8');
  fs.renameSync(tmpPythonDir, PYTHON_DIR);
}

let checkedInterruptedRuntime = false;
function cleanInterruptedRuntime() {
  if (checkedInterruptedRuntime || downloadInFlight) return;
  try { assertAiStorageWritable(); } catch (_) { return; }
  checkedInterruptedRuntime = true;
  // 舊安裝流程可能已搬到正式目錄，卻還沒來得及寫標記。
  if (!fs.existsSync(MARKER_FILE)) safeRemove(PYTHON_DIR);
  for (const name of ['python-embed.download.zip', 'python-mac.download.tar.gz', 'python.download']) {
    safeRemove(path.join(RUNTIME_DIR, name));
  }
}

/**
 * 下載並安裝 AI runtime。四條失敗路徑（斷網／雜湊竄改／磁碟不足／中途取消）
 * 都在這裡處理，全部丟出可讀訊息、不留半成品目錄。
 */
async function downloadRuntime({
  onProgress,
  fetchFileImpl = fetchToFile,
  runPythonStepImpl = runPythonStep,
  inspectDiskSpaceImpl = inspectDiskSpace,
  abortSignal,
  platform = process.platform,
} = {}) {
  if (platform === 'darwin') {
    return downloadMacRuntime({ onProgress, fetchFileImpl, runPythonStepImpl, inspectDiskSpaceImpl, abortSignal });
  }
  if (platform !== 'win32') {
    throw new Error('目前只支援 Windows 的自動下載。');
  }
  if (downloadInFlight) return downloadInFlight;

  downloadInFlight = (async () => {
    const tmpZip = path.join(RUNTIME_DIR, 'python-embed.download.zip');
    const tmpPythonDir = path.join(RUNTIME_DIR, 'python.download');
    let stage = 'start';

    const progress = (nextStage, extra = {}) => {
      // 每一步開始前檢查使用者是否按了取消；最後的「install」（rename 進正式路徑）一旦開始就不中斷，
      // 避免取消在半途留下「正式目錄已刪、新目錄還沒搬進來」的狀態。
      if (abortSignal?.aborted && nextStage !== 'done') throw cancelledError();
      stage = nextStage;
      setDownloadStatus({ active: nextStage !== 'done', stage: nextStage, error: null, ...extra });
      log.info(`AI runtime 安裝階段：${nextStage}`);
      onProgress?.(getDownloadStatus());
    };

    try {
      assertAiStorageWritable();
      fs.mkdirSync(RUNTIME_DIR, { recursive: true });
      safeRemove(tmpZip);
      safeRemove(tmpPythonDir);

      progress('disk-space-check');
      const disk = inspectDiskSpaceImpl(RUNTIME_DIR, { thresholdBytes: REQUIRED_DISK_BYTES });
      if (disk.known && disk.low) {
        throw new Error(`磁碟空間不足：需要約 ${Math.round(REQUIRED_DISK_BYTES / 1024 / 1024 / 1024)}GB，目前可用約 ${Math.round(disk.freeBytes / 1024 / 1024)}MB。請清出空間後再試一次。`);
      }

      progress('download-python', { downloadedBytes: 0, totalBytes: null, percent: 0 });
      const result = await fetchFileImpl(PYTHON_EMBED_URL, tmpZip, {
        maxBytes: MAX_ZIP_BYTES,
        abortSignal,
        onProgress: (p) => { setDownloadStatus({ active: true, stage: 'download-python', ...p, error: null }); onProgress?.(getDownloadStatus()); },
      });

      progress('verify-python');
      if (result.sha256 !== PYTHON_EMBED_SHA256) {
        throw new Error(`SHA-256 驗證失敗（預期 ${PYTHON_EMBED_SHA256.slice(0, 12)}…，實際 ${result.sha256.slice(0, 12)}…），已拒絕使用此檔案`);
      }

      progress('extract');
      const zip = new AdmZip(tmpZip);
      safeExtractAll(zip, tmpPythonDir);
      enableSitePackages(tmpPythonDir);

      progress('bootstrap-pip');
      const getPipPath = path.join(tmpPythonDir, 'get-pip.py');
      const getPipBuf = verifyGetPip(await fetchToBuffer(GET_PIP_URL, { maxBytes: 5 * 1024 * 1024 }));
      fs.writeFileSync(getPipPath, getPipBuf);
      const tmpPythonExe = path.join(tmpPythonDir, 'python.exe');
      await packageTrust.bootstrapPackages(tmpPythonDir, fetchToBuffer,
        args => runPythonStepImpl(args, { cwd: tmpPythonDir, pythonExe: tmpPythonExe, abortSignal }), { abortSignal });

      progress('install-packages', { step: 'pip-resolve', detail: null, downloadedBytes: 0, totalBytes: null, percent: null });
      await runPythonStepImpl(
        packageTrust.installArgs('ai', tmpPythonDir),
        {
          cwd: tmpPythonDir,
          pythonExe: tmpPythonExe,
          timeoutMs: 30 * 60 * 1000,
          abortSignal,
          onOutput: (text) => {
            const p = parseToolProgress(text);
            if (Object.keys(p).length) {
              setDownloadStatus({ active: true, stage: 'install-packages', error: null, ...p });
              onProgress?.(getDownloadStatus());
            }
          },
        },
      );

      try {
        await runPythonStepImpl(
          packageTrust.installArgs('practice-pitch', tmpPythonDir, { noDeps: true }),
          { cwd: tmpPythonDir, pythonExe: tmpPythonExe, timeoutMs: 15 * 60 * 1000, abortSignal },
        );
      } catch (err) {
        if (abortSignal?.aborted) throw err;
        log.warn(`練唱音高元件安裝失敗（不影響人聲分離，練唱改用 YIN）：${err.message}`);
      }

      progress('install');
      // 安裝路徑用「先裝到 .download、成功才 rename 進正式路徑」而不是直接解壓到
      // PYTHON_DIR：避免任何一步失敗時留下一個「檔案存在但半殘」的 runtime，讓
      // isAvailable() 誤判成可用。
      publishRuntime(tmpPythonDir, PYTHON_EMBED_VERSION);

      progress('done', { active: false, percent: 100 });
      log.info(`AI runtime 安裝完成：${PYTHON_DIR}`);
      return { ok: true, pythonExe: PYTHON_EXE };
    } catch (err) {
      err.stage = err.stage || stage;
      if (err.code === 'CANCELLED') {
        setDownloadStatus({ active: false, stage: 'cancelled', error: null });
        log.info(`AI runtime 安裝已由使用者取消（stage=${err.stage}），清除暫存檔`);
      } else {
        setDownloadStatus({ active: false, stage: 'error', error: err.message });
        log.error(`AI runtime 安裝失敗（stage=${err.stage}）`, err);
      }
      throw err;
    } finally {
      safeRemove(tmpZip);
      safeRemove(tmpPythonDir);
    }
  })();

  try {
    return await downloadInFlight;
  } finally {
    downloadInFlight = null;
  }
}

/**
 * 把 Python 主引擎實際會用到的 Kim 模型先下載完成。以前由第一首歌在 load_model()
 * 階段臨時下載，會讓「安裝完成」與「真的可以開始分離」變成兩種狀態，所以統一在安裝流程
 * 下載。下載本身由 primary-model-download.js 負責（多來源、續傳、SHA-256），不再走
 * audio-separator 內建、全部指向 GitHub 的 --download_model_only。
 */
async function downloadPrimaryModel({ downloadImpl = downloadPrimaryModelFile, onProgress, abortSignal } = {}) {
  assertAiStorageWritable();
  if (!isAvailable()) throw new Error('AI 分離 Python 元件尚未安裝。');
  if (isModelAvailable()) {
    ensureSupportFiles(MODEL_DIR);
    return { ok: true, alreadyAvailable: true, modelFile: MODEL_FILE };
  }
  fs.mkdirSync(MODEL_DIR, { recursive: true });
  const removedPartial = cleanupInvalidPrimaryModel();
  if (removedPartial) log.warn('偵測到未完成的主分離模型，已清理後重新下載。');
  setDownloadStatus({ active: true, stage: 'primary-model', step: 'model-download', detail: MODEL_FILENAME, downloadedBytes: 0, totalBytes: PRIMARY_MODEL.size, error: null });
  onProgress?.(getDownloadStatus());
  try {
    const { source } = await downloadImpl(MODEL_DIR, {
      abortSignal,
      log,
      onProgress: (p) => {
        setDownloadStatus({ active: true, stage: 'primary-model', error: null, ...p });
        onProgress?.(getDownloadStatus());
      },
    });
    log.info(`主分離模型下載完成（來源：${source}）`);
  } catch (error) {
    cleanupInvalidPrimaryModel();
    setDownloadStatus(error.code === 'CANCELLED'
      ? { active: false, stage: 'cancelled', error: null }
      : { active: false, stage: 'error', error: error.message });
    throw error;
  }
  if (!isModelAvailable()) {
    cleanupInvalidPrimaryModel();
    const error = new Error('主分離模型下載完成後仍找不到有效檔案；已清除未完成檔案，可直接重新下載。');
    setDownloadStatus({ active: false, stage: 'error', error: error.message });
    throw error;
  }
  return { ok: true, alreadyAvailable: false, modelFile: MODEL_FILE };
}

const MAC_REQUIRED_DISK_BYTES = 4 * 1024 * 1024 * 1024; // 套件約 290MB 下載、解開後約 1.2GB，留足暫存
const MAX_MAC_PYTHON_BYTES = 80 * 1024 * 1024;

function runTool(command, args, { execFileImpl = execFile, timeoutMs = 5 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    execFileImpl(command, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(new Error(`${path.basename(command)} 失敗：${String(stderr || error.message).trim().slice(0, 300)}`), { cause: error }));
      else resolve(String(stdout || ''));
    });
  });
}

/**
 * 下載釘死的 python-build-standalone、驗 SHA-256、用系統 tar 解到 tmpRoot/python。
 * AI 分離（ai-runtime）與精準對時（align-runtime）各自呼叫，裝在各自的資料夾。
 * progress(stage, extra) 由呼叫端提供（各自的狀態與取消檢查）；回傳暫存目錄裡的 Python。
 */
async function fetchMacPython({
  tmpTar, tmpRoot, progress, fetchFileImpl = fetchToFile, extractImpl, stripQuarantineImpl, abortSignal, onDownloadProgress,
}) {
  progress('download-python', { downloadedBytes: 0, totalBytes: MAC_PYTHON.size, percent: 0 });
  const result = await fetchFileImpl(MAC_PYTHON.url, tmpTar, {
    maxBytes: MAX_MAC_PYTHON_BYTES,
    abortSignal,
    onProgress: onDownloadProgress,
  });

  progress('verify-python');
  if (result.sha256 !== MAC_PYTHON.sha256) {
    throw Object.assign(new Error(`SHA-256 驗證失敗（預期 ${MAC_PYTHON.sha256.slice(0, 12)}…，實際 ${String(result.sha256).slice(0, 12)}…），已拒絕使用此檔案`), { code: 'HASH_MISMATCH' });
  }

  progress('extract');
  fs.mkdirSync(tmpRoot, { recursive: true });
  // 檔案已通過釘死的 SHA-256，內容就是官方 release；用系統內建的 tar 解開（macOS 一定有）。
  await (extractImpl || ((file, dir) => runTool('/usr/bin/tar', ['-xzf', file, '-C', dir])))(tmpTar, tmpRoot);
  safeRemove(tmpTar);
  const tmpPythonDir = path.join(tmpRoot, 'python');
  const tmpPythonExe = pythonExeFor('darwin', tmpPythonDir);
  if (!fs.existsSync(tmpPythonExe)) throw Object.assign(new Error('Python 解壓後找不到 bin/python3'), { code: 'EXTRACT_FAILED' });
  // Node 下載的檔案本來就不會被加上隔離屬性；保險起見照 Mac 版 yt-dlp seed 的做法移除一次。
  try {
    await (stripQuarantineImpl || ((dir) => runTool('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', dir])))(tmpPythonDir);
  } catch (_) { /* 沒有這個屬性時 xattr 會回錯誤，忽略 */ }
  try { fs.accessSync(tmpPythonExe, fs.constants.X_OK); } catch (_) { fs.chmodSync(tmpPythonExe, 0o755); }
  return { tmpPythonDir, tmpPythonExe };
}

/**
 * macOS（Apple Silicon）：python-build-standalone ＋ ai-mac 鎖定清單。
 * 跟 Windows 同一套原則：先驗 SHA-256、裝到 .download 暫存目錄、全部成功才 rename 進正式路徑，
 * 任何一步失敗或取消都清掉半成品。
 */
async function downloadMacRuntime({
  onProgress, fetchFileImpl = fetchToFile, runPythonStepImpl = runPythonStep,
  inspectDiskSpaceImpl = inspectDiskSpace, abortSignal, extractImpl, stripQuarantineImpl, supportImpl = macSupport,
} = {}) {
  const support = supportImpl();
  if (!support.supported) {
    throw Object.assign(new Error(support.reason === 'intel'
      ? '這台 Mac 不支援 AI 人聲分離：需要 Apple Silicon（M 系列）晶片。'
      : '這台 Mac 不支援 AI 人聲分離：需要 macOS 14 以上。'), { code: 'MAC_UNSUPPORTED', reason: support.reason });
  }
  if (downloadInFlight) return downloadInFlight;
  downloadInFlight = (async () => {
    const tmpTar = path.join(RUNTIME_DIR, 'python-mac.download.tar.gz');
    const tmpRoot = path.join(RUNTIME_DIR, 'python.download');
    let stage = 'start';
    const progress = (nextStage, extra = {}) => {
      if (abortSignal?.aborted && nextStage !== 'done') throw cancelledError();
      stage = nextStage;
      setDownloadStatus({ active: nextStage !== 'done', stage: nextStage, error: null, ...extra });
      log.info(`AI runtime（Mac）安裝階段：${nextStage}`);
      onProgress?.(getDownloadStatus());
    };
    try {
      fs.mkdirSync(RUNTIME_DIR, { recursive: true });
      safeRemove(tmpTar);
      safeRemove(tmpRoot);

      progress('disk-space-check');
      const disk = inspectDiskSpaceImpl(RUNTIME_DIR, { thresholdBytes: MAC_REQUIRED_DISK_BYTES });
      if (disk.known && disk.low) {
        throw Object.assign(new Error(`磁碟空間不足：需要約 ${Math.round(MAC_REQUIRED_DISK_BYTES / 1024 / 1024 / 1024)}GB，目前可用約 ${Math.round(disk.freeBytes / 1024 / 1024)}MB。請清出空間後再試一次。`), { code: 'DISK_FULL' });
      }

      const { tmpPythonDir, tmpPythonExe } = await fetchMacPython({
        tmpTar, tmpRoot, progress, fetchFileImpl, extractImpl, stripQuarantineImpl, abortSignal,
        onDownloadProgress: (p) => { setDownloadStatus({ active: true, stage: 'download-python', ...p, error: null }); onProgress?.(getDownloadStatus()); },
      });

      progress('install-packages', { step: 'pip-resolve', detail: null, downloadedBytes: 0, totalBytes: null, percent: null });
      await runPythonStepImpl(packageTrust.macInstallArgs('ai-mac', tmpRoot), {
        cwd: tmpRoot, pythonExe: tmpPythonExe, timeoutMs: 30 * 60 * 1000, abortSignal,
        onOutput: (text) => {
          const p = parseToolProgress(text);
          if (Object.keys(p).length) {
            setDownloadStatus({ active: true, stage: 'install-packages', error: null, ...p });
            onProgress?.(getDownloadStatus());
          }
        },
      });
      // 練唱的高精度音高（torchcrepe，純 Python wheel，相依都已在上面裝好）；失敗就只用 YIN
      try {
        await runPythonStepImpl(packageTrust.macInstallArgs('practice-pitch', tmpRoot),
          { cwd: tmpRoot, pythonExe: tmpPythonExe, timeoutMs: 15 * 60 * 1000, abortSignal });
      } catch (err) {
        if (abortSignal?.aborted) throw err;
        log.warn(`練唱音高元件安裝失敗（不影響人聲分離，練唱改用 YIN）：${err.message}`);
      }

      progress('install');
      publishRuntime(tmpPythonDir, MAC_RUNTIME_ID);
      progress('done', { active: false, percent: 100 });
      log.info(`AI runtime（Mac）安裝完成：${PYTHON_DIR}`);
      return { ok: true, pythonExe: PYTHON_EXE };
    } catch (err) {
      err.stage = err.stage || stage;
      if (err.code === 'CANCELLED') {
        setDownloadStatus({ active: false, stage: 'cancelled', error: null });
      } else {
        setDownloadStatus({ active: false, stage: 'error', error: err.message });
        log.error(`AI runtime（Mac）安裝失敗（stage=${err.stage}）`, err);
      }
      throw err;
    } finally {
      safeRemove(tmpTar);
      safeRemove(tmpRoot);
    }
  })();
  try {
    return await downloadInFlight;
  } finally {
    downloadInFlight = null;
  }
}

let practiceInstallInFlight = null;
/** 已經裝好 AI 元件的使用者補裝練唱音高元件；同時間只跑一份。 */
function installPracticePitchModel({ abortSignal, runPythonStepImpl = runPythonStep } = {}) {
  if (!isAvailable()) return Promise.reject(Object.assign(new Error('請先安裝 AI 分離元件。'), { code: 'AI_RUNTIME_REQUIRED' }));
  if (isPracticePitchModelAvailable()) return Promise.resolve({ ok: true, alreadyAvailable: true });
  if (practiceInstallInFlight) return practiceInstallInFlight;
  practiceInstallInFlight = runPythonStepImpl(
    process.platform === 'darwin'
      ? packageTrust.macInstallArgs('practice-pitch', RUNTIME_DIR)
      : packageTrust.installArgs('practice-pitch', RUNTIME_DIR, { noDeps: true }),
    { timeoutMs: 15 * 60 * 1000, abortSignal },
  ).then(() => {
    if (!isPracticePitchModelAvailable()) throw Object.assign(new Error('練唱音高元件安裝後仍找不到模型檔。'), { code: 'PRACTICE_MODEL_MISSING' });
    log.info('練唱音高元件（torchcrepe）安裝完成');
    return { ok: true, alreadyAvailable: false };
  }).finally(() => { practiceInstallInFlight = null; });
  return practiceInstallInFlight;
}

function resetForTests() {
  installShutdown = new AbortController();
  practiceInstallInFlight = null;
  downloadInFlight = null;
  downloadStatus = { active: false, stage: 'idle', percent: null, error: null, updatedAt: null };
}

module.exports = {
  isAvailable,
  isModelAvailable,
  isPracticePitchModelAvailable,
  installPracticePitchModel,
  isInstallingPracticePitch: () => !!practiceInstallInFlight,
  stopInstallSteps: () => installShutdown.abort(),
  cleanInterruptedRuntime,
  practicePitchModelFile,
  PRACTICE_PITCH_PACKAGE,
  downloadRuntime,
  downloadMacRuntime,
  fetchMacPython, // align-runtime-provider.js（精準對時）在 Mac 上用同一個釘死的 Python
  macSupport,
  pythonExeFor,
  sitePackagesFor,
  expectedRuntimeId,
  MAC_REQUIRED_DISK_BYTES,
  downloadPrimaryModel,
  cleanupInvalidPrimaryModel,
  getDownloadStatus,
  parseToolProgress,
  enableSitePackages,
  runPythonStep, // section-runtime-provider.js 重用這個跑 pip/get-pip 等步驟，不要漏掉

  safeExtractAll, // 匯出供測試：audit:release 對 GHSA-vwc7-r8mq-g2x9 的豁免以它成立為前提
  fetchToFile,
  fetchToBuffer,
  RUNTIME_DIR,
  PYTHON_DIR,
  PYTHON_EXE,
  MARKER_FILE,
  MODEL_DIR,
  MODEL_FILENAME,
  MODEL_FILE,
  MODEL_MIN_BYTES,
  PYTHON_EMBED_URL,
  PYTHON_EMBED_SHA256,
  REQUIRED_DISK_BYTES,
  _resetForTests: resetForTests,
};
