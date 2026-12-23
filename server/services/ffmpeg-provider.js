/**
 * FFmpeg 解析與按需下載（CLOSED_SOURCE_MIGRATION_PLAN.md 批次 D-1）
 *
 * Installer 不再預設內附 ffmpeg.exe/ffprobe.exe（GPLv3、對應原始碼義務太重，
 * 詳見 D-1 決策）。改成：使用者需要時按一次「下載」，由這支模組直接向上游抓檔、
 * 驗證雜湊，成功才能用；不下載也不會讓程式無法啟動，只有依賴 FFmpeg 的功能受影響。
 *
 * 下載來源（依序 fallback）：
 * 1. BtbN / GitHub（LGPL build）
 * 2. gyan 的 essentials build，但走它同步發布在 GitHub 的鏡像（GyanD/codexffmpeg）
 *    ——內容跟官網那份相同，只是換成 GitHub 主機，實測比 gyan.dev 直連快 20 倍以上
 * 3. gyan.dev 官網直連，當最後手段（前兩個 GitHub 來源都失敗，例如 GitHub 本身出問題時）
 * 版本與 SHA-256 釘在受保護的 ffmpeg-trust.js；不接受下載當下可變的校驗碼。
 * ZIP 串流寫入暫存檔，確認雜湊與大小後才解壓及執行。更新信任根需經專案發版。
 *
 * 找 ffmpeg 的優先序：
 * 1. 使用者在 server/config.js 指定的 ffmpegPath
 * 2. 先前透過這支模組下載、快取在 dataDir/bin/ 的副本
 * 3. 系統 PATH（含 tools/ 目錄——portable 啟動器會把它加進 PATH）
 * 4. （macOS）Homebrew 的固定安裝位置。從 Finder／Dock 開啟的 app 不會繼承終端機的
 *    PATH，`/opt/homebrew/bin`、`/usr/local/bin` 都不在裡面，只靠 which 會把「已經用
 *    brew 裝好」的使用者誤判成沒有 FFmpeg。
 *
 * macOS 的按需下載來源另見 ffmpeg-trust.js 的 FFMPEG_MAC_SOURCES（ffmpeg、ffprobe
 * 各一個 zip，依 CPU 架構挑選），同樣先驗 SHA-256 與大小才解壓、執行。
 */
'use strict';
const { ffmpegInstallDiagnostic } = require('../utils/ffmpeg-install-error');

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { spawn, spawnSync } = require('child_process');
const AdmZip = require('adm-zip');
const { dataDir } = require('../utils/app-paths');
const config = require('../utils/load-config');
const { createLogger } = require('../utils/logger');
const { safeRemove } = require('../utils/safe-remove');
const { FFMPEG_SOURCES, FFMPEG_MAC_SOURCES } = require('./ffmpeg-trust');

const log = createLogger('FFmpegProvider');

const BIN_DIR = path.join(dataDir, 'bin');
// 只有 Windows 的執行檔帶 .exe；macOS／Linux 下載下來的檔名就是 ffmpeg、ffprobe。
const EXE_SUFFIX = process.platform === 'win32' ? '.exe' : '';
const FFMPEG_EXE = path.join(BIN_DIR, `ffmpeg${EXE_SUFFIX}`);
const FFPROBE_EXE = path.join(BIN_DIR, `ffprobe${EXE_SUFFIX}`);
const MAC_SYSTEM_BIN_DIRS = Object.freeze(['/opt/homebrew/bin', '/usr/local/bin']);

const DOWNLOAD_SOURCES = FFMPEG_SOURCES;
const DOWNLOAD_URL = DOWNLOAD_SOURCES[0].url;
const MAX_ZIP_BYTES = 300 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const DOWNLOAD_TOTAL_TIMEOUT_MS = 10 * 60 * 1000;
const DOWNLOAD_IDLE_TIMEOUT_MS = 30 * 1000;

function macSourcesFor(arch = process.arch) {
  return FFMPEG_MAC_SOURCES[arch === 'arm64' ? 'arm64' : 'x64'] || [];
}

function getDownloadInfo({ platform = process.platform, arch = process.arch } = {}) {
  if (platform === 'darwin') {
    return {
      maxBytes: MAX_ZIP_BYTES,
      sources: macSourcesFor(arch).map(({ label, version, ffmpeg }) => ({ label, url: ffmpeg.url, version })),
    };
  }
  return {
    maxBytes: MAX_ZIP_BYTES,
    sources: DOWNLOAD_SOURCES.map(({ label, url, version }) => ({ label, url, version })),
  };
}

/**
 * macOS：Homebrew 裝的 FFmpeg 在固定目錄，但 GUI app 的 PATH 不含它們。
 * 兩個檔案都要存在才算一組；回傳絕對路徑，讓後續呼叫不再依賴 PATH。
 */
function findMacSystemPair({ platform = process.platform, existsSync = fs.existsSync, dirs = MAC_SYSTEM_BIN_DIRS } = {}) {
  if (platform !== 'darwin') return null;
  for (const dir of dirs) {
    // 這是 macOS 路徑：用 posix 組，在 Windows 上跑測試也不會被換成反斜線。
    const ffmpeg = path.posix.join(dir, 'ffmpeg');
    const ffprobe = path.posix.join(dir, 'ffprobe');
    if (existsSync(ffmpeg) && existsSync(ffprobe)) return { source: 'system-dir', ffmpeg, ffprobe };
  }
  return null;
}

function isWindows() {
  return process.platform === 'win32';
}

function commandExistsOnPath(command) {
  const windows = isWindows();
  if (windows) {
    // where.exe checks the working directory and PATH. Keep ordinary local
    // discovery in-process; the subprocess timeout still covers UNC paths.
    const dirs = [process.cwd(), ...(process.env.PATH || '').split(path.delimiter)];
    if (!dirs.some((dir) => /^[\\/]{2}/.test(dir))) {
      const extensions = path.extname(command)
        ? ['']
        : (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
      for (const dir of dirs) {
        for (const extension of extensions) {
          try {
            const candidate = path.join(dir, command + extension);
            if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) return true;
          } catch (_) { /* Continue the PATH search. */ }
        }
      }
      return false;
    }
  }
  try {
    const result = spawnSync(windows ? 'where' : 'which', [command], { windowsHide: true, timeout: 2000 });
    return result.status === 0;
  } catch (_) {
    return false;
  }
}

function commandRuns(command, args = ['-version'], { spawnSyncImpl = spawnSync, timeout = 5000 } = {}) {
  try {
    const result = spawnSyncImpl(command, args, {
      windowsHide: true,
      timeout,
      encoding: 'utf8',
    });
    return !!result && !result.error && result.status === 0;
  } catch (_) {
    return false;
  }
}

/**
 * FFmpeg 在本專案不是「檔案存在」就算可用：ffmpeg 與 ffprobe 都必須真的能執行。
 * 這個檢查主要用在下載/修復入口，避免半套安裝永久卡在 alreadyAvailable。
 */
function validateFfmpegPair(paths, options = {}) {
  if (!paths?.ffmpeg || !paths?.ffprobe) {
    return { ok: false, ffmpegOk: false, ffprobeOk: false };
  }
  const ffmpegOk = commandRuns(paths.ffmpeg, ['-version'], options);
  const ffprobeOk = commandRuns(paths.ffprobe, ['-version'], options);
  return { ok: ffmpegOk && ffprobeOk, ffmpegOk, ffprobeOk };
}

/** 依優先序解析目前實際可用的 ffmpeg/ffprobe 路徑；都找不到回傳 null。 */
function resolveFfmpegPaths() {
  if (config.ffmpegPath && fs.existsSync(config.ffmpegPath)) {
    const dir = path.dirname(config.ffmpegPath);
    const probeName = isWindows() ? 'ffprobe.exe' : 'ffprobe';
    const ffprobeCandidate = path.join(dir, probeName);
    return {
      source: 'config',
      ffmpeg: config.ffmpegPath,
      ffprobe: fs.existsSync(ffprobeCandidate) ? ffprobeCandidate : 'ffprobe',
    };
  }
  if (fs.existsSync(FFMPEG_EXE) && fs.existsSync(FFPROBE_EXE)) {
    return {
      source: 'downloaded',
      ffmpeg: FFMPEG_EXE,
      ffprobe: FFPROBE_EXE,
    };
  }
  if (commandExistsOnPath('ffmpeg') && commandExistsOnPath('ffprobe')) {
    return { source: 'system', ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
  }
  return findMacSystemPair();
}

/** 給 spawn() 用的 ffmpeg 路徑；找不到時回傳裸指令 'ffmpeg'，讓呼叫端維持既有的失敗處理。 */
function getFfmpegPath() {
  return resolveFfmpegPaths()?.ffmpeg || 'ffmpeg';
}

/** 目前這份 ffmpeg 所在的目錄；來源是系統 PATH（已經找得到）或完全找不到時回傳 null。 */
function getFfmpegDir() {
  const resolved = resolveFfmpegPaths();
  if (!resolved || resolved.source === 'system') return null;
  return path.dirname(resolved.ffmpeg);
}

/**
 * 給「子行程自己會去找 ffmpeg」的 spawn 用：把我們這份 ffmpeg 的目錄補進 PATH。
 *
 * 本專案的 Node 端一律用絕對路徑呼叫 ffmpeg，所以 dataDir/bin 從來不需要在 PATH 上
 * （D-1 決策：不動 machine-wide PATH）。但第三方元件不吃絕對路徑——audio-separator
 * 的 Separator.__init__ 會無條件 `subprocess.check_output(["ffmpeg", "-version"])`，
 * 只認 PATH；使用者用程式內按鈕下載好的 ffmpeg 對它等於不存在，直接 WinError 2。
 * 凡是 spawn 這類元件的地方，env 都要走這裡包一層。
 */
function withFfmpegOnPath(env = process.env) {
  const next = { ...env };
  const dir = getFfmpegDir();
  if (!dir) return next;
  // Windows 的環境變數名稱大小寫不敏感（實際多半是 Path）；直接寫 next.PATH 會多出一個
  // 重複鍵，子行程拿到哪個不可靠。沿用原本存在的那個鍵。
  const key = Object.keys(next).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const windows = isWindows();
  const separator = windows ? ';' : ':';
  const entries = next[key] ? next[key].split(separator) : [];
  const comparable = (entry) => {
    const resolved = path.resolve(entry);
    return windows ? resolved.toLowerCase() : resolved;
  };
  const selected = comparable(dir);
  const isSelected = (entry) => entry && comparable(entry) === selected;
  // A matching directory later in PATH still lets an older FFmpeg win.
  if (!isSelected(entries[0])) next[key] = [dir, ...entries.filter((entry) => !isSelected(entry))].join(separator);
  return next;
}

function isAvailable() {
  const resolved = resolveFfmpegPaths();
  return !!resolved && validateFfmpegPair(resolved).ok;
}

function hasDownloadedPair() {
  return fs.existsSync(FFMPEG_EXE) && fs.existsSync(FFPROBE_EXE);
}

function fetchToBuffer(url, { maxBytes, redirectsLeft = MAX_REDIRECTS } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'Elitesand-Pro-FFmpeg-Provider' } }, (res) => {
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

function parseExpectedHash(source, checksumBuf) {
  const text = checksumBuf.toString('utf8').trim();
  if (!source?.checksumFile) {
    const hash = text.toLowerCase().split(/\s+/)[0];
    return /^[a-f0-9]{64}$/.test(hash) ? hash : null;
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);
    if (!match) continue;
    if (match[2].trim() === source.checksumFile) return match[1].toLowerCase();
  }
  return null;
}

function fetchToFile(url, filePath, {
  maxBytes,
  redirectsLeft = MAX_REDIRECTS,
  deadline = Date.now() + DOWNLOAD_TOTAL_TIMEOUT_MS,
  idleTimeoutMs = DOWNLOAD_IDLE_TIMEOUT_MS,
  onProgress,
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

    const request = https.get(url, { headers: { 'User-Agent': 'Elitesand-Pro-FFmpeg-Provider' } }, async (res) => {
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
          maxBytes,
          redirectsLeft: redirectsLeft - 1,
          deadline,
          idleTimeoutMs,
          onProgress,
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
        finish(resolve, {
          downloadedBytes,
          totalBytes,
          sha256: hash.digest('hex'),
        });
      } catch (error) {
        finish(reject, error);
      }
    });

    request.on('error', (error) => finish(reject, error));
    request.setTimeout(idleTimeoutMs, () => request.destroy(new Error('下載連線 30 秒沒有收到資料，已中止')));
  });
}

// gyan.dev essentials 建置的慣例結構是 `ffmpeg-<version>-essentials_build/bin/ffmpeg.exe`
// （資料夾名稱含版本號，因此不能寫死；只認 .../bin/ffmpeg.exe 這個尾端）。
// 抽成獨立函式方便用合成的 zip entries 測試，不必真的下載 100MB 才能驗證這段邏輯。
function findFfmpegEntries(entries) {
  return {
    ffmpegEntry: entries.find((e) => /(^|\/)bin\/ffmpeg\.exe$/i.test(e.entryName)),
    ffprobeEntry: entries.find((e) => /(^|\/)bin\/ffprobe\.exe$/i.test(e.entryName)),
  };
}

// macOS 的 Martin Riedl zip 只裝一個執行檔、放在根目錄（ffmpeg.zip → ffmpeg）。
// 只認根目錄的同名一般檔案；任何子目錄或路徑跳脫都不接受。
function findMacBinaryEntry(entries, name) {
  return entries.find((e) => !e.isDirectory && e.entryName === name) || null;
}

let downloadInFlight = null;
let downloadStatus = {
  active: false,
  stage: 'idle',
  source: null,
  downloadedBytes: 0,
  totalBytes: null,
  percent: null,
  speedBytesPerSec: null,
  startedAt: null,
  updatedAt: null,
  error: null,
};

function setDownloadStatus(patch) {
  downloadStatus = {
    ...downloadStatus,
    ...patch,
    updatedAt: Date.now(),
  };
}

function getDownloadStatus() {
  return { ...downloadStatus };
}

// A just-executed Windows binary can remain locked briefly after -version
// exits (including image scanning). Yield between bounded retries; never block
// the server or redownload the archive for a transient file lock.
async function retryFileOperation(operation) {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(error.code) || attempt >= 8) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(50 * (2 ** attempt), 500)));
    }
  }
}
const renameInstalledFile = (from, to) => retryFileOperation(() => fs.promises.rename(from, to));
async function removeInstalledFile(file) {
  try { await retryFileOperation(() => fs.promises.unlink(file)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function recoverStalePairBackups(backupFfmpeg, backupFfprobe) {
  const committedMarker = path.join(BIN_DIR, '.ffmpeg-pair-committed');
  if (fs.existsSync(committedMarker)) {
    // Validation already committed the new pair; only garbage collection was
    // interrupted. Never treat a partly removed backup as an uncommitted pair.
    await removeInstalledFile(backupFfmpeg);
    await removeInstalledFile(backupFfprobe);
    await removeInstalledFile(committedMarker);
    return;
  }
  const hasFfmpegBackup = fs.existsSync(backupFfmpeg);
  const hasFfprobeBackup = fs.existsSync(backupFfprobe);
  if (!hasFfmpegBackup && !hasFfprobeBackup) return;

  // .previous 代表上一次替換交易沒有正常 commit。必須把「整組」恢復到交易前狀態；
  // 若某一邊沒有 backup，代表交易前本來就沒有那個檔案，因此移除可能留下的新半套檔。
  await removeInstalledFile(FFMPEG_EXE);
  await removeInstalledFile(FFPROBE_EXE);
  if (hasFfmpegBackup) await renameInstalledFile(backupFfmpeg, FFMPEG_EXE);
  if (hasFfprobeBackup) await renameInstalledFile(backupFfprobe, FFPROBE_EXE);
}

/**
 * 把已驗證過的暫存 pair 換成正式檔案。舊檔先移到 .previous；呼叫端完成正式路徑
 * 的二次驗證後再 commit。若中途任何一步失敗，可 rollback 回原版本。
 */
async function beginPairInstall(tmpFfmpeg, tmpFfprobe) {
  const backupFfmpeg = `${FFMPEG_EXE}.previous`;
  const backupFfprobe = `${FFPROBE_EXE}.previous`;
  await recoverStalePairBackups(backupFfmpeg, backupFfprobe);

  const hadFfmpeg = fs.existsSync(FFMPEG_EXE);
  const hadFfprobe = fs.existsSync(FFPROBE_EXE);
  let installedFfmpeg = false;
  let installedFfprobe = false;
  let committed = false;

  const rollback = async () => {
    if (committed) return;
    if (installedFfmpeg) await removeInstalledFile(FFMPEG_EXE);
    if (installedFfprobe) await removeInstalledFile(FFPROBE_EXE);
    if (hadFfmpeg && fs.existsSync(backupFfmpeg) && !fs.existsSync(FFMPEG_EXE)) {
      await renameInstalledFile(backupFfmpeg, FFMPEG_EXE);
    }
    if (hadFfprobe && fs.existsSync(backupFfprobe) && !fs.existsSync(FFPROBE_EXE)) {
      await renameInstalledFile(backupFfprobe, FFPROBE_EXE);
    }
  };

  try {
    if (hadFfmpeg) await renameInstalledFile(FFMPEG_EXE, backupFfmpeg);
    if (hadFfprobe) await renameInstalledFile(FFPROBE_EXE, backupFfprobe);
    await renameInstalledFile(tmpFfmpeg, FFMPEG_EXE);
    installedFfmpeg = true;
    await renameInstalledFile(tmpFfprobe, FFPROBE_EXE);
    installedFfprobe = true;
  } catch (err) {
    try { await rollback(); } catch (rollbackErr) {
      log.error('FFmpeg 安裝失敗後回滾也失敗', rollbackErr);
    }
    throw err;
  }

  return {
    async commit() {
      fs.writeFileSync(path.join(BIN_DIR, '.ffmpeg-pair-committed'), 'committed\n');
      committed = true;
      try { await recoverStalePairBackups(backupFfmpeg, backupFfprobe); }
      catch (error) { log.warn('FFmpeg 已安裝，舊檔清理稍後重試', error); }
    },
    rollback,
  };
}

/**
 * macOS：ffmpeg、ffprobe 各下載一個 zip，兩個都通過釘死的 SHA-256 與大小才算這個
 * 來源成功；任一個失敗就換下一個來源（不混用不同來源的兩半）。解出來的檔案設成
 * 0755。從 Node 寫出的檔案不帶 com.apple.quarantine，Gatekeeper 不會另外擋；
 * Apple Silicon 要求的程式碼簽章由上游 build 自帶。
 */
async function downloadMacPair({ sources, fetchFileImpl, progress, onProgress, tmpZip, tmpProbeZip, tmpFfmpeg, tmpFfprobe }) {
  let sourceError = null;
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index];
    try {
      const parts = [['ffmpeg', source.ffmpeg, tmpZip, tmpFfmpeg], ['ffprobe', source.ffprobe, tmpProbeZip, tmpFfprobe]];
      const hashes = {};
      for (const [name, artifact, zipPath] of parts) {
        const expectedHash = String(artifact?.sha256 || '').toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(expectedHash) || !/^https:\/\//.test(String(artifact?.url || ''))) {
          throw new Error(`缺少程式內建的下載信任根（${source.label} ${name}）`);
        }
        progress('download', { source: source.id, part: name, downloadedBytes: 0, totalBytes: null, percent: 0, speedBytesPerSec: 0 });
        const result = await fetchFileImpl(artifact.url, zipPath, {
          maxBytes: MAX_ZIP_BYTES,
          onProgress: (downloadProgress) => {
            setDownloadStatus({ active: true, stage: 'download', source: source.id, part: name, ...downloadProgress, error: null });
            onProgress?.(getDownloadStatus());
          },
        });
        progress('verify', { source: source.id, part: name, downloadedBytes: result.downloadedBytes, totalBytes: result.totalBytes, percent: 100, speedBytesPerSec: null });
        if (result.sha256 !== expectedHash || (artifact.size && result.downloadedBytes !== artifact.size)) {
          throw new Error(`SHA-256 驗證失敗（${name}：預期 ${expectedHash.slice(0, 12)}…，實際 ${String(result.sha256 || '').slice(0, 12)}…）`);
        }
        hashes[name] = result.sha256;
      }
      progress('extract', { source: source.id });
      for (const [name, , zipPath, outPath] of parts) {
        const entry = findMacBinaryEntry(new AdmZip(zipPath).getEntries(), name);
        if (!entry) throw new Error(`下載的壓縮檔內找不到 ${name}，上游打包結構可能變了`);
        fs.writeFileSync(outPath, entry.getData(), { mode: 0o755 });
        fs.chmodSync(outPath, 0o755);
      }
      return { selectedSource: source, actualHash: hashes.ffmpeg };
    } catch (error) {
      sourceError = error;
      safeRemove(tmpZip);
      safeRemove(tmpProbeZip);
      safeRemove(tmpFfmpeg);
      safeRemove(tmpFfprobe);
      log.warn(`FFmpeg 來源 ${source.label} 失敗：${error.message}`);
      if (index + 1 < sources.length) {
        progress('source-fallback', { source: source.id, downloadedBytes: 0, totalBytes: null, percent: null, speedBytesPerSec: null });
      }
    }
  }
  throw sourceError || new Error('所有 FFmpeg 下載來源都失敗');
}

/**
 * 下載並驗證 FFmpeg（會拋出例外，呼叫端負責轉成使用者看得懂的錯誤訊息）。
 * 多次呼叫共用同一個進行中的下載，不會並發抓兩份。
 */
async function downloadFfmpeg({
  onProgress,
  fetchFileImpl = fetchToFile,
  spawnSyncImpl = spawnSync,
  platform = process.platform,
  arch = process.arch,
  sources = null,
} = {}) {
  const isMac = platform === 'darwin';
  if (platform !== 'win32' && !isMac) {
    throw new Error('目前只支援 Windows 與 macOS 的自動下載；其他平台請自行安裝 FFmpeg 並在 config.js 指定 ffmpegPath。');
  }
  const sourceList = sources || (isMac ? macSourcesFor(arch) : DOWNLOAD_SOURCES);
  if (downloadInFlight) return downloadInFlight;

  downloadInFlight = (async () => {
    const tmpZip = path.join(BIN_DIR, 'ffmpeg.download.zip');
    const tmpProbeZip = path.join(BIN_DIR, 'ffprobe.download.zip');
    const tmpSuffix = platform === 'win32' ? '.exe' : '';
    const tmpFfmpeg = path.join(BIN_DIR, `ffmpeg.download${tmpSuffix}`);
    const tmpFfprobe = path.join(BIN_DIR, `ffprobe.download${tmpSuffix}`);
    let stage = 'start';
    let transaction = null;
    let actualHash = null;
    let selectedSource = null;
    const progress = (nextStage, extra = {}) => {
      stage = nextStage;
      setDownloadStatus({ active: nextStage !== 'done', stage: nextStage, error: null, ...extra });
      log.info(`FFmpeg 下載階段：${nextStage}`);
      onProgress?.(getDownloadStatus());
    };

    try {
      fs.mkdirSync(BIN_DIR, { recursive: true });
      safeRemove(tmpZip);
      safeRemove(tmpProbeZip);
      safeRemove(tmpFfmpeg);
      safeRemove(tmpFfprobe);

      setDownloadStatus({
        active: true,
        stage: 'start',
        source: null,
        downloadedBytes: 0,
        totalBytes: null,
        percent: null,
        speedBytesPerSec: null,
        startedAt: Date.now(),
        error: null,
      });

      if (isMac) {
        ({ selectedSource, actualHash } = await downloadMacPair({
          sources: sourceList, fetchFileImpl, progress, onProgress, tmpZip, tmpProbeZip, tmpFfmpeg, tmpFfprobe,
        }));
      } else {
        let sourceError = null;
        for (let index = 0; index < sourceList.length; index++) {
          const source = sourceList[index];
          try {
            const downloadUrl = source.url;
            const expectedHash = String(source.sha256 || '').toLowerCase();
            if (!/^[a-f0-9]{64}$/.test(expectedHash) || !/^https:\/\//.test(String(downloadUrl || ''))) {
              throw new Error(`缺少程式內建的下載信任根（${source.label}）`);
            }

            progress('download', {
              source: source.id,
              downloadedBytes: 0,
              totalBytes: null,
              percent: 0,
              speedBytesPerSec: 0,
            });
            const result = await fetchFileImpl(downloadUrl, tmpZip, {
              maxBytes: MAX_ZIP_BYTES,
              onProgress: (downloadProgress) => {
                setDownloadStatus({
                  active: true,
                  stage: 'download',
                  source: source.id,
                  ...downloadProgress,
                  error: null,
                });
                onProgress?.(getDownloadStatus());
              },
            });

            progress('verify', {
              source: source.id,
              downloadedBytes: result.downloadedBytes,
              totalBytes: result.totalBytes,
              percent: 100,
              speedBytesPerSec: null,
            });
            actualHash = result.sha256;
            if (actualHash !== expectedHash || (source.size && result.downloadedBytes !== source.size)) {
              throw new Error(`SHA-256 驗證失敗（預期 ${expectedHash.slice(0, 12)}…，實際 ${actualHash.slice(0, 12)}…）`);
            }
            selectedSource = source;
            sourceError = null;
            break;
          } catch (error) {
            sourceError = error;
            safeRemove(tmpZip);
            log.warn(`FFmpeg 來源 ${source.label} 失敗：${error.message}`);
            if (index + 1 < sourceList.length) {
              progress('source-fallback', {
                source: source.id,
                downloadedBytes: 0,
                totalBytes: null,
                percent: null,
                speedBytesPerSec: null,
              });
            }
          }
        }

        if (!selectedSource) {
          throw sourceError || new Error('所有 FFmpeg 下載來源都失敗');
        }

        progress('extract', { source: selectedSource.id });
        const zip = new AdmZip(tmpZip);
        const { ffmpegEntry, ffprobeEntry } = findFfmpegEntries(zip.getEntries());
        if (!ffmpegEntry || !ffprobeEntry) {
          throw new Error('下載的壓縮檔內找不到 ffmpeg.exe / ffprobe.exe，上游打包結構可能變了');
        }

        fs.writeFileSync(tmpFfmpeg, ffmpegEntry.getData());
        fs.writeFileSync(tmpFfprobe, ffprobeEntry.getData());
      }

      progress('validate-temp');
      const tempValidation = validateFfmpegPair(
        { ffmpeg: tmpFfmpeg, ffprobe: tmpFfprobe },
        { spawnSyncImpl },
      );
      if (!tempValidation.ok) {
        throw new Error(`下載檔案無法執行（ffmpeg=${tempValidation.ffmpegOk ? 'ok' : 'fail'}, ffprobe=${tempValidation.ffprobeOk ? 'ok' : 'fail'}）`);
      }

      progress('install');
      transaction = await beginPairInstall(tmpFfmpeg, tmpFfprobe);

      progress('validate-installed');
      const installedValidation = validateFfmpegPair(
        { ffmpeg: FFMPEG_EXE, ffprobe: FFPROBE_EXE },
        { spawnSyncImpl },
      );
      if (!installedValidation.ok) {
        await transaction.rollback();
        transaction = null;
        throw new Error(`安裝後 FFmpeg 驗證失敗（ffmpeg=${installedValidation.ffmpegOk ? 'ok' : 'fail'}, ffprobe=${installedValidation.ffprobeOk ? 'ok' : 'fail'}），已還原原本檔案`);
      }

      await transaction.commit();
      transaction = null;
      progress('done', {
        active: false,
        source: selectedSource.id,
        percent: 100,
        speedBytesPerSec: null,
      });
      log.info(`FFmpeg 下載完成並通過 SHA-256 / 執行驗證（${selectedSource.label}）：${FFMPEG_EXE}`);
      return {
        ok: true,
        ffmpeg: FFMPEG_EXE,
        ffprobe: FFPROBE_EXE,
        sha256: actualHash,
        source: selectedSource.id,
      };
    } catch (err) {
      err.ffmpegStage = err.ffmpegStage || stage;
      const diagnostic = ffmpegInstallDiagnostic(err);
      setDownloadStatus({ active: false, stage: 'error', error: diagnostic.reason });
      log.error(`FFmpeg 下載/安裝失敗 [${diagnostic.stage}/${diagnostic.code}]`, err);
      throw err;
    } finally {
      if (transaction) {
        try { await transaction.rollback(); } catch (rollbackErr) {
          log.error('FFmpeg 未完成交易回滾失敗', rollbackErr);
        }
      }
      safeRemove(tmpZip);
      safeRemove(tmpProbeZip);
      safeRemove(tmpFfmpeg);
      safeRemove(tmpFfprobe);
    }
  })();

  try {
    return await downloadInFlight;
  } finally {
    downloadInFlight = null;
  }
}

function resetForTests() {
  downloadInFlight = null;
  downloadStatus = {
    active: false,
    stage: 'idle',
    source: null,
    downloadedBytes: 0,
    totalBytes: null,
    percent: null,
    speedBytesPerSec: null,
    startedAt: null,
    updatedAt: null,
    error: null,
  };
}

function createImportCancelledError() {
  const error = new Error('匯入已取消');
  error.name = 'ImportCancelledError';
  error.code = 'IMPORT_CANCELLED';
  return error;
}

function isIllegalByteSequenceError(error) {
  // 掃完整 stderr（audio-processor.js 的 convertToMp3 失敗時會附在 error.ffmpegStderr
  // 上），不能只看 error.message——那裡只留 ffmpeg 輸出的最後一行，關鍵字不保證在那裡。
  const haystack = `${error?.message || ''}\n${error?.ffmpegStderr || ''}`;
  return /illegal byte sequence/i.test(haystack || String(error || ''));
}

/**
 * Windows 上少數 FFmpeg build 仍會在含 CJK／特殊空白的路徑上回 EILSEQ，即使 Node
 * 傳入的是正確 Unicode 路徑。這條 fallback 完全不把檔案路徑交給 FFmpeg：Node 用
 * Unicode-safe fs 讀原檔送 stdin，FFmpeg 從 pipe:0 解碼並把 MP3 寫到 pipe:1，再由
 * Node 寫回原目錄。只在一般路徑轉碼明確回 Illegal byte sequence 時啟用。
 */
function transcodeMp3ThroughPipes(inputPath, signal = null, {
  spawnImpl = spawn,
  timeoutMs = 300000,
} = {}) {
  if (signal?.aborted) return Promise.reject(createImportCancelledError());
  const outputPath = path.join(path.dirname(inputPath), `${path.basename(inputPath, path.extname(inputPath))}.mp3`);
  safeRemove(outputPath);

  return new Promise((resolve, reject) => {
    const child = spawnImpl(getFfmpegPath(), [
      '-y', '-i', 'pipe:0', '-vn', '-codec:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', 'pipe:1',
    ], {
      env: process.env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const input = fs.createReadStream(inputPath);
    const output = fs.createWriteStream(outputPath, { flags: 'w' });
    const filesClosed = Promise.all([input, output].map((stream) =>
      new Promise((resolve) => stream.once('close', resolve))));
    let stderr = '';
    let childClosed = false;
    let childCode = null;
    let outputFinished = false;
    let settled = false;

    const cleanupListeners = () => {
      signal?.removeEventListener('abort', onAbort);
      clearTimeout(timer);
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      try { input.destroy(); } catch (_) {}
      try { output.destroy(); } catch (_) {}
      try { child.kill(); } catch (_) {}
      // destroy() can leave a native write pending. Keep ownership until the
      // file descriptors close so cleanup can unlink the partial output.
      void filesClosed.then(() => {
        safeRemove(outputPath);
        reject(error);
      });
    };
    const maybeResolve = () => {
      if (settled || !childClosed || !outputFinished) return;
      if (signal?.aborted) return fail(createImportCancelledError());
      if (childCode !== 0 || !fs.existsSync(outputPath)) {
        return fail(new Error(`FFmpeg pipe 轉碼失敗: ${stderr.trim().split('\n').pop() || childCode}`));
      }
      settled = true;
      cleanupListeners();
      try { fs.unlinkSync(inputPath); } catch (_) { /* 轉碼成功優先，清理 best effort */ }
      resolve(outputPath);
    };
    const onAbort = () => fail(createImportCancelledError());
    const timer = setTimeout(() => fail(new Error('FFmpeg pipe 轉碼逾時')), timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-10 * 1024 * 1024); });
    child.on('error', (error) => fail(error));
    child.on('close', (code) => {
      childClosed = true;
      childCode = code;
      maybeResolve();
    });
    input.on('error', (error) => fail(error));
    output.on('error', (error) => fail(error));
    output.on('finish', () => {
      outputFinished = true;
      maybeResolve();
    });
    // FFmpeg 失敗先關 stdin 時，readStream.pipe 可能產生 EPIPE；真正原因會從
    // child close + stderr 回報，不要讓未處理的 stream error 讓 server 崩潰。
    child.stdin.on('error', (error) => {
      if (error?.code !== 'EPIPE') fail(error);
    });

    input.pipe(child.stdin);
    child.stdout.pipe(output);
  });
}

function installAudioProcessorUnicodePathFallback() {
  // ffmpeg-provider 是 audio-processor 的相依；同步 require 回去會撞循環模組。
  // 排到目前 require stack 結束後再包 static method，server 開始接 request 前一定完成。
  queueMicrotask(() => {
    try {
      const AudioProcessor = require('./audio-processor');
      if (!AudioProcessor || AudioProcessor.__unicodePathFallbackInstalled) return;
      const originalConvert = AudioProcessor.convertToMp3;
      if (typeof originalConvert !== 'function') return;

      AudioProcessor.convertToMp3 = async function convertToMp3WithUnicodeFallback(inputPath, signal = null) {
        try {
          return await originalConvert.call(this, inputPath, signal);
        } catch (error) {
          if (!isIllegalByteSequenceError(error)) throw error;
          log.warn(`FFmpeg 無法直接開啟路徑，改用 pipe fallback：${path.basename(inputPath)}`);
          return transcodeMp3ThroughPipes(inputPath, signal);
        }
      };
      Object.defineProperty(AudioProcessor, '__unicodePathFallbackInstalled', { value: true, configurable: false });
    } catch (error) {
      log.warn(`安裝 FFmpeg Unicode 路徑 fallback 失敗：${error.message}`);
    }
  });
}

installAudioProcessorUnicodePathFallback();

module.exports = {
  getDownloadInfo,
  resolveFfmpegPaths,
  getFfmpegPath,
  getFfmpegDir,
  withFfmpegOnPath,
  isAvailable,
  hasDownloadedPair,
  downloadFfmpeg,
  commandExistsOnPath,
  commandRuns,
  validateFfmpegPair,
  findFfmpegEntries,
  findMacBinaryEntry,
  findMacSystemPair,
  getDownloadStatus,
  parseExpectedHash,
  isIllegalByteSequenceError,
  transcodeMp3ThroughPipes,
  installAudioProcessorUnicodePathFallback,
  DOWNLOAD_SOURCES,
  FFMPEG_MAC_SOURCES,
  DOWNLOAD_URL,
  BIN_DIR,
  FFMPEG_EXE,
  FFPROBE_EXE,
  _beginPairInstall: beginPairInstall,
  _resetForTests: resetForTests,
};
