'use strict';

/**
 * Electron/ASAR incremental updater runner (schema v2).
 *
 * Copied to an OS temporary directory and executed by the integrity-protected
 * resources/tools/updater-node.exe helper. It waits for the Electron host to
 * exit, re-verifies the immutable runtime baseline, then atomically replaces
 * only the matched EXE/app.asar/tool/licence payload.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
}

const UPDATE_RESULT_MARKER_NAME = 'update-result.json';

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
 * 內容故意只留 ok / appliedAt：遙測欄位表（telemetry-fields.js）目前只定義了
 * update.ok／update.failed 兩個布林旗標，沒有進一步的失敗原因分類，所以這裡
 * 也不需要、不多寫使用者機器上的路徑或錯誤細節。
 */
function writeUpdateResultMarker(targetRoot, ok) {
  try {
    fs.writeFileSync(
      path.join(targetRoot, UPDATE_RESULT_MARKER_NAME),
      JSON.stringify({ ok: !!ok, appliedAt: new Date().toISOString() }),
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
  if (!normalized || normalized === PROTECTED_UPDATER_RUNTIME) return false;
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

function removeTreeInside(target, parent) {
  const resolvedTarget = path.resolve(target);
  const resolvedParent = path.resolve(parent);
  if (!inside(resolvedTarget, resolvedParent)) throw new Error(`Refusing to clean outside update workspace: ${resolvedTarget}`);
  let stat;
  try { stat = fs.lstatSync(resolvedTarget); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (!stat.isDirectory() || stat.isSymbolicLink()) { unlinkIfExists(resolvedTarget); return; }
  for (const name of fs.readdirSync(resolvedTarget)) removeTreeInside(path.join(resolvedTarget, name), resolvedTarget);
  withFileLockRetry(() => fs.rmdirSync(resolvedTarget), `Unable to remove directory ${resolvedTarget}`);
}

function assertLiveSafetyHandoff(plan, fsImpl = fs) {
  if (plan.liveSafetyCommitId === undefined && process.env.ELITESAND_SHELL !== '1') return;
  if (!/^[a-f0-9-]{36}$/.test(plan.liveSafetyCommitId || '')) throw new Error('Live safety approval is missing.');
  const approval = path.join(plan.workRoot, 'live-safety-approved');
  if (fsImpl.readFileSync(approval, 'utf8') !== plan.liveSafetyCommitId) {
    throw new Error('Live safety approval does not match this update.');
  }
}

function validatePlan(plan) {
  if (!plan || plan.schemaVersion !== 2 || plan.mode !== UPDATE_MODE) throw new Error('Invalid update-v2 plan.');
  for (const key of ['targetRoot', 'stagingRoot', 'backupRoot', 'workRoot', 'readyFile', 'logFile']) {
    if (typeof plan[key] !== 'string' || !path.isAbsolute(plan[key])) throw new Error(`Missing safe absolute path: ${key}`);
  }
  if (!inside(plan.stagingRoot, plan.workRoot) || !inside(plan.backupRoot, plan.workRoot) || !inside(plan.readyFile, plan.workRoot)) {
    throw new Error('Update staging/backup/ready path escaped the work directory.');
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
    const stat = fs.statSync(source);
    if (!stat.isFile() || stat.size !== item.size || sha256File(source) !== item.sha256.toLowerCase()) {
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
    let stat;
    try { stat = fs.statSync(target); } catch (_) { return { ok: false, reason: `Runtime file is missing: ${item.path}` }; }
    if (!stat.isFile() || stat.size !== item.size) return { ok: false, reason: `Runtime file size changed: ${item.path}` };
    if (sha256File(target) !== item.sha256) return { ok: false, reason: `Runtime file hash changed: ${item.path}` };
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
    if (existed) {
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      copyFileWithRetry(destination, backup);
    }
    records.push({ rel, existed });
  }
  fs.writeFileSync(path.join(plan.backupRoot, 'backup-records.json'), JSON.stringify(records), 'utf8');
  return records;
}

function installFiles(plan, options = {}) {
  let count = 0;
  // Keep the previous executable available until all of its new resources are
  // in place. Each destination replacement is a single rename, without a gap.
  const orderedFiles = [...plan.files].sort((a, b) => Number(a.path === 'Elitesand Pro.exe') - Number(b.path === 'Elitesand Pro.exe'));
  for (const item of orderedFiles) {
    if (options.failAfter === count) throw new Error('Injected update-v2 install failure.');
    const rel = item.path;
    const source = path.join(plan.stagingRoot, ...rel.split('/'));
    const destination = path.join(plan.targetRoot, ...rel.split('/'));
    const temporary = `${destination}.update-new-${process.pid}`;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    copyFileWithRetry(source, temporary);
    if (fs.statSync(temporary).size !== item.size || sha256File(temporary) !== item.sha256.toLowerCase()) {
      unlinkIfExists(temporary);
      throw new Error(`Temporary copy failed integrity verification: ${rel}`);
    }
    renameFileWithRetry(temporary, destination);
    count++;
  }
  return count;
}

function rollback(plan, records) {
  const errors = [];
  for (const record of [...records].reverse()) {
    const destination = path.join(plan.targetRoot, ...record.rel.split('/'));
    const backup = path.join(plan.backupRoot, ...record.rel.split('/'));
    try {
      if (record.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        copyFileWithRetry(backup, destination);
      } else {
        unlinkIfExists(destination);
      }
    } catch (error) {
      errors.push(`${record.rel}: ${error.message}`);
    }
  }
  if (errors.length) {
    fs.writeFileSync(plan.rollbackErrorLog, errors.join('\n'), 'utf8');
    throw new Error(`Rollback failed for ${errors.length} file(s).`);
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
  let records = [];
  let count = 0;
  try {
    appendLog(plan.logFile, `Applying secure desktop update ${plan.fromVersion || '?'} -> ${plan.toVersion || '?'}`);
    assertLiveSafetyHandoff(plan);
    records = backupFiles(plan);
    assertLiveSafetyHandoff(plan);
    count = installFiles(plan, options);
    appendLog(plan.logFile, `Replaced ${count} integrity-verified desktop payload file(s).`);
  } catch (error) {
    appendLog(plan.logFile, `Install failed: ${error.message}; starting rollback.`);
    if (records.length) {
      try { rollback(plan, records); appendLog(plan.logFile, 'Rollback completed.'); }
      catch (rollbackError) { appendLog(plan.logFile, `CRITICAL rollback failure: ${rollbackError.message}`); }
    }
    if (!options.skipRestart) {
      try { await spawnRestart(plan.restart); appendLog(plan.logFile, 'Restarted the rolled-back application.'); }
      catch (restartError) { appendLog(plan.logFile, `Rollback restart failed: ${restartError.message}`); }
    }
    writeUpdateResultMarker(plan.targetRoot, false);
    return { ok: false, error: error.message };
  }
  // Replacement has committed. Restart/cleanup must never roll back a running
  // new version, especially after a partial deletion of its rollback sources.
  if (!options.skipRestart) {
    try { await spawnRestart(plan.restart); } catch (error) {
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

async function runFromPlanFile(planPath, options = {}) {
  const plan = validatePlan(JSON.parse(fs.readFileSync(planPath, 'utf8')));
  const launcherPid = Number(options.launcherPid || (require.main === module ? process.ppid : 0));
  appendLog(plan.logFile, `Updater-v2 ready; waiting for Electron host PID ${plan.parentPid}${launcherPid > 0 ? ` and server PID ${launcherPid}` : ''}.`);
  fs.writeFileSync(plan.readyFile, String(process.pid), 'ascii');
  await waitForUpdateOwnersToExit(plan, { launcherPid });
  appendLog(plan.logFile, 'Electron host and launching server fully exited; re-verifying immutable runtime.');
  const runtimeCheck = verifyImmutableRuntime(plan);
  if (!runtimeCheck.ok) {
    appendLog(plan.logFile, `Runtime baseline changed after handoff: ${runtimeCheck.reason}; update aborted.`);
    try { await spawnRestart(plan.restart); appendLog(plan.logFile, 'Restarted the unchanged application after baseline rejection.'); }
    catch (restartError) { appendLog(plan.logFile, `Failed to restart after baseline rejection: ${restartError.message}`); }
    writeUpdateResultMarker(plan.targetRoot, false);
    return { ok: false, error: runtimeCheck.reason };
  }
  appendLog(plan.logFile, 'Immutable runtime baseline verified; beginning replacement.');
  return applyStagedUpdate(plan); // 標記檔已經在 applyStagedUpdate() 兩個分支各寫一次，這裡不必重寫
}

if (require.main === module) {
  const planPath = process.argv[2];
  runFromPlanFile(planPath).then((result) => { process.exitCode = result.ok ? 0 : 1; }).catch((error) => {
    try { appendLog(path.join(path.dirname(planPath || __filename), 'updater-v2-fatal.log'), error.stack || error.message); } catch (_) {}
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
};
