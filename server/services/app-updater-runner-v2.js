'use strict';

/**
 * Electron/ASAR incremental updater runner (schema v2).
 *
 * Copied to a durable per-user workspace and executed by the integrity-protected
 * resources/tools/updater-node.exe helper. It waits for the Electron host to
 * exit, re-verifies the immutable runtime baseline, then atomically replaces
 * only the matched EXE/app.asar/tool/licence payload.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const UPDATE_MODE = 'electron-asar-v1';
const PROTECTED_UPDATER_RUNTIME = 'resources/tools/updater-node.exe';
// Windows Defender / OBS browser processes can keep app.asar or the executable
// open for longer than a few seconds after Electron begins shutting down. The
// updater already fails closed; give transient locks a realistic bounded grace
// period instead of turning a clean handoff into an unnecessary rollback.
const FILE_LOCK_RETRY_MS = 30000;
const FILE_LOCK_RETRY_INTERVAL_MS = 100;
const RETRYABLE_FILE_CODES = new Set(['EACCES', 'EPERM', 'EBUSY']);

function appendLog(file, message) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch (_) { /* Logging must not prevent a rollback or change a commit. */ }
}

const UPDATE_RESULT_MARKER_NAME = 'update-result.json';
const INSTALL_GENERATION_NAME = '.full-install-generation';
const INVALID_INSTALL_GENERATION_NAME = `${INSTALL_GENERATION_NAME}.invalid`;
const WORK_DIRECTORY_NAME = 'updates-v2';
const REPAIR_REQUIRED = 'UPDATE_RECOVERY_REPAIR_REQUIRED';
const RECOVERY_CONTEXT_NAME = 'recovery-install.json';
const REPAIR_MARKER_NAME = 'recovery-repair-required';
const CANCELLED_MARKER_NAME = 'update-cancelled';
const RETRY_COUNT_NAME = 'recovery-retries';
const MAX_RECOVERY_RETRIES = 3;
const INSTALL_GENERATION_PATTERN = /^[0-9]+-[0-9]+$/;

function readInstallGeneration(targetRoot, fsImpl = fs) {
  const file = path.join(targetRoot, INSTALL_GENERATION_NAME);
  try {
    try {
      fsImpl.lstatSync(path.join(targetRoot, INVALID_INSTALL_GENERATION_NAME));
      return null;
    } catch (error) {
      if (error.code !== 'ENOENT') return null;
    }
    const stat = fsImpl.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 96) return null;
    const token = fsImpl.readFileSync(file, 'utf8').replace(/\r?\n$/, '');
    return INSTALL_GENERATION_PATTERN.test(token) ? token : null;
  } catch (_) {
    return null;
  }
}

function installerSuperseded(plan, fsImpl = fs) {
  const generation = readInstallGeneration(plan.targetRoot, fsImpl);
  return generation !== null && generation !== (plan.installGeneration ?? null);
}

function repairRequired(message) {
  return Object.assign(new Error(message), { code: REPAIR_REQUIRED });
}

function assertCurrentInstall(plan) {
  const generation = readInstallGeneration(plan.targetRoot);
  if (!generation || generation !== plan.installGeneration) {
    throw repairRequired('The full Installer generation is unknown or changed; the previous installation cannot be restored safely.');
  }
}

/**
 * 純附加：只在既有驗證／安裝／回滾邏輯已經算出最終結果之後，多寫一個標記檔，
 * 不改動、不插進任何既有的完整性驗證或安裝流程。
 *
 * 寫在 targetRoot（app 實際安裝目錄，跟 Elitesand Pro.exe 同一層）而不是
 * workRoot 下的暫存目錄：workRoot 是這次更新用的臨時工作區，成功時
 * applyStagedUpdate() 會清掉 stagingRoot／backupRoot，且整個 workRoot 本來就
 * 不保證在下次啟動時還存在；targetRoot 保證存在（它就是安裝目錄本身）。
 * 主程式下次啟動用同一個 resolveInstallRoot() 找到這裡讀取並清掉標記檔。
 *
 * 內容只有 ok／appliedAt，失敗時再加一個封閉分類 code，自動還原時加 recovery
 * （'recovered' 已還原成更新前的版本、'repair' 需要完整安裝程式修復）。這兩個值都只能
 * 是下面清單裡的固定字串（對應遙測欄位表 update.fail.*／update.recovered／
 * update.recovery_failed），從不寫錯誤訊息、路徑或任何使用者機器上的細節。
 * 這支 runner 會被單獨複製出去由 updater-node.exe 執行，不能 require 其他模組，
 * 所以清單在這裡自己列一份；主程式讀取時還會再用 telemetry-fields.js 過一次。
 */
const MARKER_FAILURE_CODES = new Set(['verify', 'disk_full', 'apply', 'launch', 'other']);
const MARKER_RECOVERY = new Set(['recovered', 'repair']);

/** 只看結構化的 error.code：磁碟滿是 ENOSPC，其他都不猜 */
function failureCodeFor(error, fallback) {
  return error && error.code === 'ENOSPC' ? 'disk_full' : fallback;
}

function writeUpdateResultMarker(targetRoot, ok, details = {}) {
  try {
    const marker = { ok: !!ok, appliedAt: new Date().toISOString() };
    if (!ok && MARKER_FAILURE_CODES.has(details.code)) marker.code = details.code;
    if (MARKER_RECOVERY.has(details.recovery)) marker.recovery = details.recovery;
    fs.writeFileSync(
      path.join(targetRoot, UPDATE_RESULT_MARKER_NAME),
      JSON.stringify(marker),
      'utf8',
    );
  } catch (_) {
    // 標記檔寫不出去不該讓更新流程失敗——這只是遙測，不是更新本身的一部分。
  }
}

function inside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function normalizeRelative(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || rel.includes('\\')) return null;
  if (rel.startsWith('/') || rel.startsWith('//') || /^[a-zA-Z]:/.test(rel)) return null;
  if (rel.split('/').some((part) => part === '..' || part === '.' || !part)) return null;
  const normalized = path.posix.normalize(rel);
  return normalized === rel ? normalized : null;
}

function isUpdateOwnedPath(rel) {
  const normalized = normalizeRelative(rel);
  if (!normalized || normalized.toLowerCase() === PROTECTED_UPDATER_RUNTIME) return false;
  if (normalized === 'Elitesand Pro.exe' || normalized === 'resources/app.asar') return true;
  return normalized.startsWith('resources/tools/') || normalized.startsWith('resources/licenses/');
}

function validRelativeFile(rel) { return isUpdateOwnedPath(rel); }

function validImmutableFile(rel) {
  const normalized = normalizeRelative(rel);
  return !!normalized && !isUpdateOwnedPath(normalized);
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function canonicalBaselineFingerprint(files) {
  const text = files
    .map((item) => `${item.path}\t${item.size}\t${item.sha256}`)
    .sort()
    .join('\n');
  return crypto.createHash('sha256').update(text).digest('hex');
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withFileLockRetry(operation, label, timeoutMs = FILE_LOCK_RETRY_MS) {
  const started = Date.now();
  for (;;) {
    try { return operation(); }
    catch (error) {
      if (!RETRYABLE_FILE_CODES.has(error?.code) || Date.now() - started >= timeoutMs) {
        if (RETRYABLE_FILE_CODES.has(error?.code)) {
          const wrapped = new Error(`${label} remained locked for ${Date.now() - started}ms: ${error.message}`);
          wrapped.code = error.code;
          throw wrapped;
        }
        throw error;
      }
      sleepSync(FILE_LOCK_RETRY_INTERVAL_MS);
    }
  }
}

function unlinkIfExists(target) {
  withFileLockRetry(() => {
    try { fs.unlinkSync(target); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }, `Unable to remove ${target}`);
}

function copyFileWithRetry(source, destination) {
  return withFileLockRetry(() => fs.copyFileSync(source, destination), `Unable to copy ${source} -> ${destination}`);
}

function renameFileWithRetry(source, destination) {
  return withFileLockRetry(() => fs.renameSync(source, destination), `Unable to rename ${source} -> ${destination}`);
}

function flushFile(file) {
  const fd = fs.openSync(file, 'r+');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function flushDirectory(directory) {
  let fd;
  try { fd = fs.openSync(directory, 'r'); fs.fsyncSync(fd); }
  catch (error) {
    // Windows does not expose directory fsync through Node. Real I/O errors on
    // platforms that support it must not silently cross the commit boundary.
    if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM', 'EACCES'].includes(error.code)) throw error;
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function writeDurable(file, data, { replace = true } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, data, { flag: 'wx', mode: 0o600 });
    flushFile(temporary);
    if (replace) renameFileWithRetry(temporary, file);
    else fs.linkSync(temporary, file); // Publish atomically without replacing an Installer's marker.
    flushDirectory(path.dirname(file));
  } finally {
    if (replace) {
      if (fs.existsSync(temporary)) unlinkIfExists(temporary);
    } else {
      // This temporary marker is tiny. Don't delay startup if a scan holds it.
      try { fs.unlinkSync(temporary); } catch (_) {}
    }
  }
}

// Reject junctions/symlinks in both existing parents and files. A lexical path
// check alone would allow an update-owned path to point outside the install.
function assertNoLinks(file, fsImpl = fs) {
  let current = path.resolve(file);
  for (;;) {
    try {
      if (fsImpl.lstatSync(current).isSymbolicLink()) throw new Error(`Update path contains a link: ${current}`);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const parent = path.dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

function atomicCopy(source, destination, expected) {
  assertNoLinks(source);
  assertNoLinks(destination);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.update-new-${crypto.randomUUID()}`;
  try {
    copyFileWithRetry(source, temporary);
    if (fs.statSync(temporary).size !== expected.size || sha256File(temporary) !== expected.sha256.toLowerCase()) {
      throw new Error(`Temporary copy failed integrity verification: ${destination}`);
    }
    flushFile(temporary);
    renameFileWithRetry(temporary, destination);
    flushDirectory(path.dirname(destination));
  } finally { if (fs.existsSync(temporary)) unlinkIfExists(temporary); }
}

const JOURNAL_NAME = 'update-transaction.json';
const TERMINAL_PHASES = new Set(['committed', 'rolled-back', 'superseded']);
function hasUpdateJournalShape(journal) {
  return journal?.schemaVersion === 1 && Number.isSafeInteger(journal.ownerPid) && journal.ownerPid > 0
    && journal.plan?.schemaVersion === 2 && Array.isArray(journal.records);
}

function journalPath(plan) { return path.join(plan.workRoot, JOURNAL_NAME); }
function saveJournal(plan, journal) {
  const data = JSON.stringify(journal);
  if (Buffer.byteLength(data) > 4 * 1024 * 1024) throw new Error('Update journal is too large.');
  writeDurable(journalPath(plan), data);
}

function matchesFile(file, metadata) {
  try {
    assertNoLinks(file);
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size === metadata.size && sha256File(file) === metadata.sha256.toLowerCase();
  } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

function removeTreeInside(target, parent, fsImpl = fs) {
  const resolvedTarget = path.resolve(target);
  const resolvedParent = path.resolve(parent);
  if (!inside(resolvedTarget, resolvedParent)) throw new Error(`Refusing to clean outside update workspace: ${resolvedTarget}`);
  let stat;
  try { stat = fsImpl.lstatSync(resolvedTarget); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    withFileLockRetry(() => {
      try { fsImpl.unlinkSync(resolvedTarget); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }, `Unable to remove ${resolvedTarget}`);
    return;
  }
  for (const name of fsImpl.readdirSync(resolvedTarget)) removeTreeInside(path.join(resolvedTarget, name), resolvedTarget, fsImpl);
  withFileLockRetry(() => fsImpl.rmdirSync(resolvedTarget), `Unable to remove directory ${resolvedTarget}`);
}

function assertLiveSafetyHandoff(plan, fsImpl = fs) {
  if (plan.liveSafetyCommitId === undefined && process.env.ELITESAND_SHELL !== '1') return;
  if (!/^[a-f0-9-]{36}$/.test(plan.liveSafetyCommitId || '')) throw new Error('Live safety approval is missing.');
  const approval = path.join(plan.workRoot, 'live-safety-approved');
  if (fsImpl.readFileSync(approval, 'utf8') !== plan.liveSafetyCommitId) {
    throw new Error('Live safety approval does not match this update.');
  }
}

function validatePlan(plan, { verifyStaging = true } = {}) {
  if (!plan || plan.schemaVersion !== 2 || plan.mode !== UPDATE_MODE) throw new Error('Invalid update-v2 plan.');
  for (const key of ['targetRoot', 'stagingRoot', 'backupRoot', 'workRoot', 'readyFile', 'logFile', 'rollbackErrorLog']) {
    if (typeof plan[key] !== 'string' || !path.isAbsolute(plan[key])) throw new Error(`Missing safe absolute path: ${key}`);
    assertNoLinks(plan[key]);
  }
  if (plan.installGeneration != null && !INSTALL_GENERATION_PATTERN.test(plan.installGeneration)) {
    throw new Error('Invalid update origin generation.');
  }
  if (!inside(plan.stagingRoot, plan.workRoot) || !inside(plan.backupRoot, plan.workRoot) || !inside(plan.readyFile, plan.workRoot)) {
    throw new Error('Update staging/backup/ready path escaped the work directory.');
  }
  if (!path.relative(plan.targetRoot, plan.workRoot) || inside(plan.targetRoot, plan.workRoot) || inside(plan.workRoot, plan.targetRoot)
      || !path.relative(plan.backupRoot, plan.stagingRoot) || inside(plan.backupRoot, plan.stagingRoot) || inside(plan.stagingRoot, plan.backupRoot)) {
    throw new Error('Update install/workspace/staging/backup roots must be separate.');
  }
  if (plan.restart?.type !== 'electron-app' || plan.restart.command !== path.join(plan.targetRoot, 'Elitesand Pro.exe')) {
    throw new Error('Update restart command must be the installed Electron application.');
  }
  if (!Array.isArray(plan.files) || plan.files.length < 2) throw new Error('Update-v2 file list is empty.');
  const seen = new Set();
  let hasExe = false;
  let hasAsar = false;
  for (const item of plan.files) {
    const rel = item?.path;
    if (!validRelativeFile(rel)) throw new Error(`Update plan contains a forbidden path: ${rel}`);
    if (seen.has(rel)) throw new Error(`Update plan contains a duplicate path: ${rel}`);
    seen.add(rel);
    if (!/^[a-f0-9]{64}$/i.test(String(item.sha256 || ''))) throw new Error(`Update plan has an invalid SHA-256: ${rel}`);
    if (!Number.isSafeInteger(item.size) || item.size < 0) throw new Error(`Update plan has an invalid size: ${rel}`);
    const source = path.join(plan.stagingRoot, ...rel.split('/'));
    const destination = path.join(plan.targetRoot, ...rel.split('/'));
    if (!inside(source, plan.stagingRoot) || !inside(destination, plan.targetRoot)) throw new Error(`Update path escaped root: ${rel}`);
    assertNoLinks(destination);
    if (verifyStaging && !matchesFile(source, item)) {
      throw new Error(`Staged update file failed integrity verification: ${rel}`);
    }
    if (rel === 'Elitesand Pro.exe') hasExe = true;
    if (rel === 'resources/app.asar') hasAsar = true;
  }
  if (!hasExe || !hasAsar) throw new Error('Update-v2 must replace Elitesand Pro.exe and resources/app.asar together.');

  if (!Array.isArray(plan.baselineImmutableFiles) || plan.baselineImmutableFiles.length === 0) {
    throw new Error('Update-v2 plan has no immutable runtime baseline.');
  }
  const baselineSeen = new Set();
  const normalizedBaseline = [];
  for (const item of plan.baselineImmutableFiles) {
    const rel = item?.path;
    if (!validImmutableFile(rel)) throw new Error(`Immutable baseline contains an invalid path: ${rel}`);
    if (baselineSeen.has(rel)) throw new Error(`Immutable baseline contains a duplicate path: ${rel}`);
    baselineSeen.add(rel);
    if (!Number.isSafeInteger(item.size) || item.size < 0 || !/^[a-f0-9]{64}$/i.test(String(item.sha256 || ''))) {
      throw new Error(`Immutable baseline has invalid metadata: ${rel}`);
    }
    normalizedBaseline.push({ path: rel, size: item.size, sha256: item.sha256.toLowerCase() });
  }
  if (!baselineSeen.has(PROTECTED_UPDATER_RUNTIME)) throw new Error('Immutable baseline does not protect updater-node.exe.');
  const fingerprint = String(plan.baselineRuntimeFingerprint || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(fingerprint) || canonicalBaselineFingerprint(normalizedBaseline) !== fingerprint) {
    throw new Error('Immutable baseline fingerprint is invalid.');
  }
  plan.baselineImmutableFiles = normalizedBaseline;
  plan.baselineRuntimeFingerprint = fingerprint;
  return plan;
}

function verifyImmutableRuntime(plan) {
  for (const item of plan.baselineImmutableFiles) {
    const target = path.join(plan.targetRoot, ...item.path.split('/'));
    if (!inside(target, plan.targetRoot)) return { ok: false, reason: `Runtime path escaped install root: ${item.path}` };
    try {
      assertNoLinks(target);
      const stat = fs.statSync(target);
      if (!stat.isFile() || stat.size !== item.size) return { ok: false, reason: `Runtime file size changed: ${item.path}` };
      if (sha256File(target) !== item.sha256) return { ok: false, reason: `Runtime file hash changed: ${item.path}` };
    } catch (error) { return { ok: false, code: error.code, reason: `Runtime file is missing or unsafe: ${item.path}` }; }
  }
  return { ok: true };
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

// PID 可能在原行程結束後被 Windows 回收給完全不相關的別的程式，尤其是等待期長達
// 10 分鐘的更新流程；純粹 process.kill(pid,0) 判斷「還存在」在這種重複使用下會誤判成
// 「還沒結束」，一路空等到逾時。用 tasklist 記下這個 PID 一開始對應的執行檔名稱，之後
// 定期比對是否還是同一個名稱；tasklist 本身失敗（非 Windows、被系統管理原則停用）時
// 傳回 null，呼叫端會直接退回純 PID 存活判斷，不因為拿不到名稱就誤判「已經換了程式」。
function getProcessImageName(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    // eslint-disable-next-line global-require
    const { execFileSync } = require('child_process');
    const output = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
    const firstLine = output.split(/\r?\n/).find((line) => line.trim());
    const match = firstLine && firstLine.match(/^"([^"]+)"/);
    return match ? match[1] : null;
  } catch (_) {
    return null;
  }
}

const IMAGE_IDENTITY_RECHECK_MS = 2000;

async function waitForExit(pid, timeoutMs) {
  const started = Date.now();
  const expectedImageName = getProcessImageName(pid);
  let lastImageCheckAt = 0;
  while (isProcessAlive(pid)) {
    const now = Date.now();
    if (expectedImageName && now - lastImageCheckAt >= IMAGE_IDENTITY_RECHECK_MS) {
      lastImageCheckAt = now;
      // 名稱變了代表這個 PID 已經被 Windows 回收給別的程式；原本要等的行程已經不在了。
      if (getProcessImageName(pid) !== expectedImageName) return;
    }
    if (now - started > timeoutMs) throw new Error('Timed out waiting for an Elitesand Pro process to exit; update was not installed.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * The updater is spawned by the Node server, not by the Electron host directly.
 * Waiting only for ELITESAND_HOST_PID leaves a short race where the server still
 * has app resources/logs open while replacement starts. In the real detached
 * runner, process.ppid is that launching server PID. Tests/imported callers pass
 * launcherPid=0 so they preserve the old deterministic behavior.
 */
async function waitForUpdateOwnersToExit(plan, { launcherPid = 0, waitForExitImpl = waitForExit } = {}) {
  const timeoutMs = Number(plan.waitTimeoutMs) || 600000;
  const hostPid = Number(plan.parentPid);
  await waitForExitImpl(hostPid, timeoutMs);

  const serverPid = Number(launcherPid);
  if (Number.isInteger(serverPid) && serverPid > 0 && serverPid !== hostPid && serverPid !== process.pid) {
    await waitForExitImpl(serverPid, timeoutMs);
  }
}

function backupFiles(plan) {
  removeTreeInside(plan.backupRoot, plan.workRoot);
  fs.mkdirSync(plan.backupRoot, { recursive: true });
  const records = [];
  for (const item of plan.files) {
    const rel = item.path;
    const destination = path.join(plan.targetRoot, ...rel.split('/'));
    const backup = path.join(plan.backupRoot, ...rel.split('/'));
    const existed = fs.existsSync(destination);
    let original = null;
    if (existed) {
      assertNoLinks(destination);
      const stat = fs.statSync(destination);
      if (!stat.isFile()) throw new Error(`Update destination is not a file: ${rel}`);
      original = { size: stat.size, sha256: sha256File(destination) };
      atomicCopy(destination, backup, original);
    }
    records.push({ rel, existed, original });
  }
  writeDurable(path.join(plan.backupRoot, 'backup-records.json'), JSON.stringify(records));
  return records;
}

function installFiles(plan, options = {}) {
  let count = 0;
  // Keep the previous executable available until all of its new resources are
  // in place. Each destination replacement is a single rename, without a gap.
  const orderedFiles = [...plan.files].sort((a, b) => Number(a.path === 'Elitesand Pro.exe') - Number(b.path === 'Elitesand Pro.exe'));
  for (const item of orderedFiles) {
    assertCurrentInstall(plan);
    if (options.failAfter === count) throw new Error('Injected update-v2 install failure.');
    const rel = item.path;
    const source = path.join(plan.stagingRoot, ...rel.split('/'));
    const destination = path.join(plan.targetRoot, ...rel.split('/'));
    atomicCopy(source, destination, item);
    count++;
    options.afterInstallFile?.(item, count);
  }
  return count;
}

function rollback(plan, records) {
  // Validate every backup and current destination before the first restore.
  // Never restore a partially copied backup or overwrite unrelated user edits.
  for (const record of records) {
    const item = plan.files.find((file) => file.path === record.rel);
    const destination = path.join(plan.targetRoot, ...record.rel.split('/'));
    if (record.existed && !matchesFile(path.join(plan.backupRoot, ...record.rel.split('/')), record.original)) {
      throw repairRequired(`Rollback backup failed integrity verification: ${record.rel}`);
    }
    if (fs.existsSync(destination) && !matchesFile(destination, item)
        && !(record.existed && matchesFile(destination, record.original))) {
      throw repairRequired(`Rollback target changed outside this transaction: ${record.rel}`);
    }
  }
  const errors = [];
  let allLocked = true;
  for (const record of [...records].reverse()) {
    assertCurrentInstall(plan);
    const destination = path.join(plan.targetRoot, ...record.rel.split('/'));
    const backup = path.join(plan.backupRoot, ...record.rel.split('/'));
    try {
      if (record.existed) {
        atomicCopy(backup, destination, record.original);
      } else {
        unlinkIfExists(destination);
      }
    } catch (error) {
      allLocked &&= RETRYABLE_FILE_CODES.has(error.code);
      errors.push(`${record.rel}: ${error.message}`);
    }
  }
  if (errors.length) {
    writeDurable(plan.rollbackErrorLog, errors.join('\n'));
    const message = `Rollback failed for ${errors.length} file(s).`;
    throw allLocked ? Object.assign(new Error(message), { code: 'EBUSY' }) : repairRequired(message);
  }
}

function spawnRestart(restart) {
  return new Promise((resolve, reject) => {
    if (!restart || restart.type !== 'electron-app' || !path.isAbsolute(restart.command)) {
      reject(new Error('Update-v2 requires an absolute Electron restart command.'));
      return;
    }
    const env = { ...process.env, ELITESAND_UPDATE_CHILD: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(restart.command, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      cwd: path.dirname(restart.command),
      env,
    });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(child.pid); });
  });
}

async function applyStagedUpdate(plan, options = {}) {
  validatePlan(plan);
  if (fs.existsSync(journalPath(plan))) throw new Error('An update transaction already exists; recover it before applying again.');
  assertCurrentInstall(plan);
  let records = [];
  let count = 0;
  let journal;
  try {
    appendLog(plan.logFile, `Applying secure desktop update ${plan.fromVersion || '?'} -> ${plan.toVersion || '?'}`);
    assertLiveSafetyHandoff(plan);
    records = backupFiles(plan);
    assertLiveSafetyHandoff(plan);
    journal = { schemaVersion: 1, phase: 'applying', ownerPid: process.pid, plan, records };
    saveJournal(plan, journal); // All backups durable before the first rename.
    options.afterJournal?.(journal);
    assertCurrentInstall(plan);
    count = installFiles(plan, options);
    options.beforeCommit?.();
    assertCurrentInstall(plan);
    journal.phase = 'committed';
    saveJournal(plan, journal); // Durable commit BEFORE restart or backup cleanup.
  } catch (error) {
    // A directory flush or log write can fail after the commit rename. Once
    // that record is visible, never revert a payload a new process may use.
    if (fs.existsSync(journalPath(plan)) && readJournal(journalPath(plan)).phase === 'committed') {
      writeUpdateResultMarker(plan.targetRoot, true);
      return { ok: true, updatedCount: count, cleanupDeferred: true };
    }
    appendLog(plan.logFile, `Install failed: ${error.message}; starting rollback.`);
    let consistent = !journal;
    if (journal) {
      try {
        assertCurrentInstall(plan);
        journal.phase = 'rolling-back';
        saveJournal(plan, journal);
        rollback(plan, records);
        journal.phase = 'rolled-back';
        saveJournal(plan, journal);
        consistent = true;
        appendLog(plan.logFile, 'Rollback completed.');
      } catch (rollbackError) { appendLog(plan.logFile, `CRITICAL rollback failure: ${rollbackError.message}`); }
    }
    if (consistent && !options.skipRestart) {
      try { await (options.spawnRestartImpl || spawnRestart)(plan.restart); appendLog(plan.logFile, 'Restarted the rolled-back application.'); }
      catch (restartError) { appendLog(plan.logFile, `Rollback restart failed: ${restartError.message}`); }
    }
    writeUpdateResultMarker(plan.targetRoot, false, { code: failureCodeFor(error, 'apply') });
    return { ok: false, consistent, error: error.message };
  }
  appendLog(plan.logFile, `Replaced ${count} integrity-verified desktop payload file(s).`);
  // Replacement has committed. Restart/cleanup must never roll back a running
  // new version, especially after a partial deletion of its rollback sources.
  if (!options.skipRestart) {
    try { await (options.spawnRestartImpl || spawnRestart)(plan.restart); } catch (error) {
      appendLog(plan.logFile, `Update committed; restart failed: ${error.message}`);
    }
  }
  for (const directory of [plan.stagingRoot, plan.backupRoot]) {
    try { removeTreeInside(directory, plan.workRoot); } catch (error) {
      appendLog(plan.logFile, `Update committed; cleanup deferred: ${error.message}`);
    }
  }
  writeUpdateResultMarker(plan.targetRoot, true);
  return { ok: true, updatedCount: count };
}

function readJournal(file) {
  assertNoLinks(file);
  if (fs.statSync(file).size > 4 * 1024 * 1024) throw new Error('Update journal is too large.');
  const journal = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (journal.schemaVersion !== 1 || !['applying', 'rolling-back', ...TERMINAL_PHASES].includes(journal.phase)
      || !Number.isSafeInteger(journal.ownerPid) || journal.ownerPid <= 0) throw new Error('Invalid update transaction journal.');
  const plan = validatePlan(journal.plan, { verifyStaging: false });
  if (path.resolve(file) !== journalPath(plan)) throw new Error('Update journal does not belong to this workspace.');
  if (!Array.isArray(journal.records) || journal.records.length !== plan.files.length) throw new Error('Incomplete update backup records.');
  const seen = new Set();
  for (const record of journal.records) {
    if (!plan.files.some((item) => item.path === record.rel) || seen.has(record.rel)
        || typeof record.existed !== 'boolean') throw new Error('Invalid update backup record path.');
    seen.add(record.rel);
    if (record.existed && (!Number.isSafeInteger(record.original?.size) || record.original.size < 0
        || !/^[a-f0-9]{64}$/.test(record.original.sha256))) throw new Error('Invalid original backup metadata.');
    if (!record.existed && record.original !== null) throw new Error('Unexpected original backup metadata.');
  }
  return journal;
}

function verifyTerminal(journal) {
  const { plan, records, phase } = journal;
  if (!TERMINAL_PHASES.has(phase)) throw new Error('Update is not in a terminal state.');
  const baseline = verifyImmutableRuntime(plan);
  if (!baseline.ok) throw new Error(baseline.reason);
  for (const record of records) {
    const file = path.join(plan.targetRoot, ...record.rel.split('/'));
    const expected = phase === 'committed' ? plan.files.find((item) => item.path === record.rel) : record.original;
    if (expected ? !matchesFile(file, expected) : fs.existsSync(file)) {
      throw new Error(`Recovered payload failed integrity verification: ${record.rel}`);
    }
  }
}

async function recoverTransaction(file, options = {}) {
  const journal = readJournal(file);
  if (!options.ownerExited && isProcessAlive(journal.ownerPid)) throw new Error('Update owner is still running.');
  const { plan } = journal;
  // A terminal journal may outlive subsequent legitimate app/tool updates.
  // It must never rewrite their bytes/telemetry or start a second application.
  if (TERMINAL_PHASES.has(journal.phase)) return { ok: true, phase: journal.phase };
  if (installerSuperseded(plan)) {
    journal.phase = 'superseded';
    saveJournal(plan, journal);
    appendLog(plan.logFile, 'A completed full Installer superseded this update; the installation was preserved.');
    return { ok: true, phase: journal.phase };
  }
  assertCurrentInstall(plan);
  const baseline = verifyImmutableRuntime(plan);
  if (!baseline.ok) {
    if (RETRYABLE_FILE_CODES.has(baseline.code)) throw Object.assign(new Error(baseline.reason), { code: baseline.code });
    throw repairRequired(baseline.reason);
  }
  journal.phase = 'rolling-back';
  saveJournal(plan, journal);
  rollback(plan, journal.records);
  journal.phase = 'rolled-back';
  verifyTerminal(journal);
  saveJournal(plan, journal);
  appendLog(plan.logFile, 'Independent recovery restored the previous application.');
  writeUpdateResultMarker(plan.targetRoot, journal.phase === 'committed', { recovery: 'recovered' });
  // Keep the transaction until the guard unregisters the sign-in recovery entry.
  if (journal.phase === 'rolled-back' && !options.skipRestart) {
    let fd;
    try { fd = fs.openSync(path.join(plan.workRoot, 'recovery-restart.claim'), 'wx'); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (fd !== undefined) {
      fs.closeSync(fd);
      await (options.spawnRestartImpl || spawnRestart)(plan.restart);
    }
  }
  return { ok: true, phase: journal.phase };
}

const RECOVERY_RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
function recoveryRegistryValue(workRoot, options) {
  const name = `ElitesandUpdate-${crypto.createHash('sha256').update(workRoot).digest('hex').slice(0, 16)}`;
  const reg = options.regExe || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  const exec = options.execFileSyncImpl || execFileSync;
  const run = (args) => (options.platform || process.platform) === 'win32'
    && exec(reg, args, { timeout: 5000, windowsHide: true, stdio: 'pipe' });
  const hasEntry = () => String(run(['query', RECOVERY_RUN_KEY])).split(/\r?\n/)
    .some((line) => line.trim().split(/\s+/)[0].toLowerCase() === name.toLowerCase());
  return {
    hasEntry,
    register: (command) => run(['add', RECOVERY_RUN_KEY, '/v', name, '/t', 'REG_SZ', '/d', command, '/f']),
    unregister() {
      try { run(['delete', RECOVERY_RUN_KEY, '/v', name, '/f']); }
      catch (error) {
        // Another recovery process may already have removed this value.
        if (hasEntry()) throw error;
      }
    },
  };
}

function recoveryRegistration(plan, runnerPath, options = {}) {
  const runtime = path.join(plan.targetRoot, ...PROTECTED_UPDATER_RUNTIME.split('/'));
  if ([runtime, runnerPath].some((value) => /["\r\n\0]/.test(value))) throw new Error('Unsafe recovery command path.');
  const command = `"${runtime}" "${runnerPath}" --recover`;
  // The Windows Run key limits commands to 260 characters.
  if ((options.platform || process.platform) === 'win32' && command.length > 260) {
    throw new Error('Recovery command is too long; use the full Installer.');
  }
  const entry = recoveryRegistryValue(plan.workRoot, options);
  return { register: () => entry.register(command), unregister: entry.unregister, command };
}

async function launchRecoveryGuard(plan, runnerPath, options = {}) {
  const registration = recoveryRegistration(plan, runnerPath, options);
  const ready = path.join(plan.workRoot, 'recovery.ready');
  let child;
  let registered = false;
  try {
    unlinkIfExists(ready);
    // Keep only the installation identity here. Recovery still validates the
    // complete plan and journal before changing any installed file.
    writeDurable(path.join(plan.workRoot, RECOVERY_CONTEXT_NAME),
      JSON.stringify({ targetRoot: plan.targetRoot, installGeneration: plan.installGeneration }));
    registration.register();
    registered = true;
    const runtime = options.runtime || path.join(plan.targetRoot, ...PROTECTED_UPDATER_RUNTIME.split('/'));
    child = (options.spawnImpl || spawn)(runtime, [runnerPath, '--watch', String(process.pid)], {
      detached: true, stdio: 'ignore', windowsHide: true, cwd: path.dirname(plan.workRoot),
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
    });
    let failed = null;
    child.once('error', (error) => { failed = error; });
    child.unref();
    const started = Date.now();
    while (!fs.existsSync(ready)) {
      if (failed) throw failed;
      if (Date.now() - started > (options.readyTimeoutMs || 5000)) throw new Error('Independent recovery guard did not become ready.');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return;
  } catch (error) {
    try { child?.kill(); } catch (_) {}
    try { registration.unregister(); }
    catch (_) {
      if (registered) error.keepRecoveryWorkspace = true;
    }
    throw error;
  }
}

function cleanupCompletedWorkspace(plan, { onlyUnstarted = false, fsImpl = fs } = {}) {
  const parent = path.dirname(plan.workRoot);
  if (path.basename(parent) !== WORK_DIRECTORY_NAME || !/^update-[a-z0-9]+$/i.test(path.basename(plan.workRoot))) return false;
  try {
    assertNoLinks(plan.workRoot, fsImpl);
    if (onlyUnstarted) {
      for (const name of [JOURNAL_NAME, REPAIR_MARKER_NAME]) {
        try {
          fsImpl.lstatSync(path.join(plan.workRoot, name));
          return false;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
    }
    removeTreeInside(plan.workRoot, parent, fsImpl);
    return true;
  } catch (error) {
    if (plan.logFile) appendLog(plan.logFile, `Update workspace cleanup failed: ${error.message}`);
    return false;
  }
}

function retireSupersededWorkspace(workRoot, options) {
  try { recoveryRegistryValue(workRoot, options).unregister(); }
  catch (_) { return false; }
  return cleanupCompletedWorkspace({ workRoot }, options);
}

function cleanupUnregisteredWorkspace(workRoot, options) {
  try {
    if (recoveryRegistryValue(workRoot, options).hasEntry()) return false;
  } catch (_) {
    return false;
  }
  return cleanupCompletedWorkspace({ workRoot }, { ...options, onlyUnstarted: true });
}

function isUpdaterProcessAlive(pid) {
  if (!isProcessAlive(pid)) return false;
  if (process.platform !== 'win32') return true;
  const image = getProcessImageName(pid);
  return !image || image.toLowerCase() === 'updater-node.exe';
}

function readPid(file) {
  try { return Number(fs.readFileSync(file, 'ascii')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function statIfPresent(file) {
  try { return fs.lstatSync(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

async function runRecoveryGuard(planPath, ownerPid, options = {}) {
  // The registration name comes from the runner's own workspace path. It
  // remains available after the plan or journal is lost.
  const workRoot = path.dirname(path.resolve(planPath));
  const registration = recoveryRegistryValue(workRoot, options);
  const journalFile = path.join(workRoot, JOURNAL_NAME);
  const readyFile = path.join(workRoot, 'recovery.ready');
  const retryFile = path.join(workRoot, RETRY_COUNT_NAME);
  const repairFile = path.join(workRoot, REPAIR_MARKER_NAME);
  const isAlive = options.isUpdaterAlive || isUpdaterProcessAlive;
  const wait = options.waitForExitImpl || waitForExit;
  let plan;
  let result;
  try {
    assertNoLinks(workRoot);
    if (ownerPid) {
      if (!Number.isSafeInteger(ownerPid) || ownerPid <= 0) throw new Error('Invalid recovery owner PID.');
      const startingPlan = validatePlan(JSON.parse(fs.readFileSync(planPath, 'utf8')), { verifyStaging: false });
      if (startingPlan.workRoot !== workRoot) throw new Error('Recovery plan is outside its workspace.');
      writeDurable(readyFile, String(process.pid));
      if ((options.isUpdaterAlive || isProcessAlive)(ownerPid)) await wait(ownerPid, 600000);
    } else if (isAlive(readPid(readyFile)) || isAlive(readPid(path.join(workRoot, 'updater.ready')))) {
      // A second sign-in or an active detached watcher owns the transaction.
      return { ok: true, delegated: true };
    }
    const contextFile = path.join(workRoot, RECOVERY_CONTEXT_NAME);
    if (!statIfPresent(planPath) && statIfPresent(contextFile)?.isFile()) {
      const context = JSON.parse(fs.readFileSync(contextFile, 'utf8'));
      if (path.isAbsolute(String(context?.targetRoot || '')) && installerSuperseded(context)) {
        registration.unregister();
        cleanupCompletedWorkspace({ workRoot });
        return { ok: true, phase: 'superseded' };
      }
    }
    plan = validatePlan(JSON.parse(fs.readFileSync(planPath, 'utf8')), { verifyStaging: false });
    if (plan.workRoot !== workRoot) throw new Error('Recovery plan is outside its workspace.');

    if (installerSuperseded(plan)) {
      // A completed full install also makes a corrupt journal obsolete.
      appendLog(plan.logFile, 'A completed full Installer superseded this update; the installation was preserved.');
      result = { ok: true, phase: 'superseded' };
    } else if (statIfPresent(repairFile)) {
      throw repairRequired('This transaction already requires the full Installer.');
    } else if (statIfPresent(journalFile)) {
      const journal = readJournal(journalFile);
      if (isAlive(journal.ownerPid)) await wait(journal.ownerPid, 600000);
      result = await recoverTransaction(journalFile, { ...options, ownerExited: true });
    } else {
      result = { ok: true };
    }
  } catch (error) {
    if (RETRYABLE_FILE_CODES.has(error.code)) {
      // The detached watcher attempts immediate recovery. Its first lock
      // failure must leave the entire later sign-in budget available.
      if (ownerPid) {
        if (plan) appendLog(plan.logFile, 'Recovery will retry at sign-in after a temporary file lock.');
        return { ok: false, retryPending: true };
      }
      try {
        const previous = statIfPresent(retryFile) ? Number(fs.readFileSync(retryFile, 'ascii')) : 0;
        if (Number.isSafeInteger(previous) && previous >= 0 && previous < MAX_RECOVERY_RETRIES) {
          writeDurable(retryFile, String(previous + 1));
          if (plan) appendLog(plan.logFile, `Recovery deferred after a file lock (${previous + 1}/${MAX_RECOVERY_RETRIES}).`);
          return { ok: false, retryPending: true };
        }
      } catch (_) { /* If the counter cannot be kept, stop scheduling retries. */ }
    }
    try {
      assertNoLinks(repairFile);
      // If the directory was deleted, remove the Run entry without recreating it.
      if (statIfPresent(workRoot)?.isDirectory()) writeDurable(repairFile, error.message);
    } finally {
      registration.unregister();
    }
    // Read on the next start after the full Installer repaired the app. Only
    // the closed telemetry category is written, never the error text.
    if (plan?.targetRoot) writeUpdateResultMarker(plan.targetRoot, false, { recovery: 'repair' });
    if (plan) appendLog(plan.logFile, error.message);
    throw repairRequired(error.message);
  }
  registration.unregister();
  cleanupCompletedWorkspace(plan);
  return result;
}

async function runFromPlanFile(planPath, options = {}) {
  const plan = validatePlan(JSON.parse(fs.readFileSync(planPath, 'utf8')));
  const launcherPid = Number(options.launcherPid || (require.main === module ? process.ppid : 0));
  appendLog(plan.logFile, `Updater-v2 ready; waiting for Electron host PID ${plan.parentPid}${launcherPid > 0 ? ` and server PID ${launcherPid}` : ''}.`);
  fs.writeFileSync(plan.readyFile, String(process.pid), 'ascii');
  try {
    await waitForUpdateOwnersToExit(plan, { launcherPid, waitForExitImpl: options.waitForExitImpl });
  } catch (error) {
    appendLog(plan.logFile, error.message);
    cleanupCompletedWorkspace(plan, { onlyUnstarted: true });
    return { ok: false, error: error.message };
  }
  appendLog(plan.logFile, 'Electron host and launching server fully exited; re-verifying immutable runtime.');
  const runtimeCheck = verifyImmutableRuntime(plan);
  if (!runtimeCheck.ok) {
    appendLog(plan.logFile, `Runtime baseline changed after handoff: ${runtimeCheck.reason}; update aborted.`);
    try { await spawnRestart(plan.restart); appendLog(plan.logFile, 'Restarted the unchanged application after baseline rejection.'); }
    catch (restartError) { appendLog(plan.logFile, `Failed to restart after baseline rejection: ${restartError.message}`); }
    writeUpdateResultMarker(plan.targetRoot, false, { code: 'verify' });
    cleanupCompletedWorkspace(plan);
    return { ok: false, error: runtimeCheck.reason };
  }
  appendLog(plan.logFile, 'Immutable runtime baseline verified; beginning replacement.');
  try {
    assertCurrentInstall(plan);
    assertLiveSafetyHandoff(plan);
    await launchRecoveryGuard(plan, path.join(plan.workRoot, 'app-updater-runner-v2.js'), options.guardOptions);
  } catch (error) {
    appendLog(plan.logFile, `Recovery protection unavailable; no files replaced: ${error.message}`);
    if (!error.keepRecoveryWorkspace) cleanupCompletedWorkspace(plan, { onlyUnstarted: true });
    else {
      // Keep the small runner while Windows still has a Run entry for it.
      // The next successful sign-in unregisters it and removes the workspace.
      try { removeTreeInside(plan.stagingRoot, plan.workRoot); }
      catch (cleanupError) { appendLog(plan.logFile, cleanupError.message); }
    }
    if (!options.skipRestart) await (options.spawnRestartImpl || spawnRestart)(plan.restart);
    writeUpdateResultMarker(plan.targetRoot, false, { code: failureCodeFor(error, 'launch') });
    return { ok: false, error: error.message };
  }
  return applyStagedUpdate(plan, options);
}

if (require.main === module) {
  const mode = process.argv[2];
  const recovery = mode === '--watch' || mode === '--recover';
  const planPath = recovery ? path.join(__dirname, 'update-plan.json') : mode;
  const operation = recovery ? runRecoveryGuard(planPath, mode === '--watch' ? Number(process.argv[3]) : 0) : runFromPlanFile(planPath);
  operation.then((result) => { process.exitCode = result.ok ? 0 : 1; }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  UPDATE_MODE,
  PROTECTED_UPDATER_RUNTIME,
  FILE_LOCK_RETRY_MS,
  RETRYABLE_FILE_CODES,
  validRelativeFile,
  validImmutableFile,
  canonicalBaselineFingerprint,
  verifyImmutableRuntime,
  validatePlan,
  assertLiveSafetyHandoff,
  waitForExit,
  waitForUpdateOwnersToExit,
  withFileLockRetry,
  backupFiles,
  installFiles,
  rollback,
  applyStagedUpdate,
  runFromPlanFile,
  sha256File,
  UPDATE_RESULT_MARKER_NAME,
  writeUpdateResultMarker,
  writeDurable,
  WORK_DIRECTORY_NAME,
  INSTALL_GENERATION_NAME,
  INVALID_INSTALL_GENERATION_NAME,
  INSTALL_GENERATION_PATTERN,
  RECOVERY_CONTEXT_NAME,
  REPAIR_MARKER_NAME,
  CANCELLED_MARKER_NAME,
  MAX_RECOVERY_RETRIES,
  cleanupCompletedWorkspace,
  retireSupersededWorkspace,
  cleanupUnregisteredWorkspace,
  TERMINAL_PHASES,
  hasUpdateJournalShape,
  installerSuperseded,
  readInstallGeneration,
  isUpdaterProcessAlive,
  JOURNAL_NAME,
  readJournal,
  recoverTransaction,
  recoveryRegistration,
  launchRecoveryGuard,
  runRecoveryGuard,
};
