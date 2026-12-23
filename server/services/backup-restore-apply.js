'use strict';

/**
 * 換機本機備份的安全排程與啟動前套用（Step 1）。
 *
 * 為什麼不在執行中直接覆寫檔案：
 * 伺服器關閉時會把記憶體中的 state.json／library.json／playlists.json flush 回磁碟，
 * 執行中覆寫會被退場 flush 蓋掉或造成記憶體與磁碟撕裂。
 *
 * 安全作法（比照 AI 元件搬移）：
 * 1. 執行中只驗證備份檔並暫存到 <dataDir>/pending-backup-restore/。
 * 2. 下次啟動時、在 stateStore／libraryStore／customTemplates 載入之前執行套用。
 * 3. 套用前自動把現有白名單資料備份至 <dataDir>/backup-pre-restore-<timestamp>/（最多保留 2 份）；
 *    若套用中途發生任何錯誤立即回滾並記錄失敗，絕不導致啟動當機或無限重試。
 * 4. 憑證、登入檔（*-auth*、*.sealed）、PIN、裝置配對、EULA、install-id 等機敏／本機檔完全不碰。
 */

const fs = require('fs');
const path = require('path');
const { createHash, randomUUID } = require('crypto');
const AdmZip = require('adm-zip');
const { atomicWriteRaw } = require('./atomic-store-file');
const { safeRemove } = require('../utils/safe-remove');
const {
  MAX_UNCOMPRESSED_BYTES,
  WHITELIST_DATA_FILES,
  WHITELIST_DATA_DIRS,
  isExcludedRelativePath,
  sanitizeStateForBackup,
  sanitizeLibraryForBackup,
  sanitizePlayerModeForBackup,
  sanitizeClientPrefs,
  validateBackupZipEntryName,
  inspectBackupBuffer,
} = require('./backup-archive');

const PENDING_DIR_NAME = 'pending-backup-restore';
const ARCHIVE_FILE_NAME = 'archive.zip';
const PLAN_FILE_NAME = 'plan.json';
const PENDING_CLIENT_PREFS_FILE_NAME = 'pending-client-prefs.json';
const LAST_RESTORE_RESULT_FILE_NAME = 'last-restore-result.json';
// Used only when the user dismisses the sole completion evidence while its plan may remain.
const COMMITTED_RESTORE_FILE_NAME = 'committed-backup-restore.json';
const RESTORE_COMPLETION_UNVERIFIED = 'BACKUP_RESTORE_COMPLETION_UNVERIFIED';
const RESTORE_COMPLETION_MESSAGE = '無法確認換機還原狀態，本次不會套用。請檢查資料夾的檔案占用與讀取權限，再重新開啟此區確認。';
const ROLLBACK_PREFIX = 'backup-pre-restore-';
const MAX_ROLLBACK_FOLDERS = 2;

// 每個 JSON store 對應的 .last-good 備份檔，還原時需一併備份與清理，避免舊 last-good 與新資料不一致。
const LAST_GOOD_SIDECARS = Object.freeze([
  'state.json.last-good',
  'library.json.last-good',
  'playlists.json.last-good',
  'bgm-playlist.json.last-good',
  'song-notes.json.last-good',
  'overlay-show-settings.json.last-good',
  'player-mode.json.last-good',
  'practice-overlay.json.last-good',
  'practice-history.json.last-good',
  'practice-challenges.json.last-good',
]);

function pathsFor(dataDir) {
  const root = path.resolve(dataDir);
  const pendingDir = path.join(root, PENDING_DIR_NAME);
  return {
    root,
    pendingDir,
    archiveFile: path.join(pendingDir, ARCHIVE_FILE_NAME),
    planFile: path.join(pendingDir, PLAN_FILE_NAME),
    pendingClientPrefsFile: path.join(root, PENDING_CLIENT_PREFS_FILE_NAME),
    lastRestoreResultFile: path.join(root, LAST_RESTORE_RESULT_FILE_NAME),
    committedRestoreFile: path.join(root, COMMITTED_RESTORE_FILE_NAME),
  };
}

function readJsonIfExists(filePath, fsImpl = fs) {
  try {
    if (!fsImpl.existsSync(filePath)) return null;
    const stat = fsImpl.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink()) return null;
    return JSON.parse(fsImpl.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function isJsonRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

const RESTORE_ID_RE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const LEGACY_ID_RE = /^legacy:[a-f0-9]{64}$/;
function isRestoreIdentity(value) {
  return typeof value === 'string' && (RESTORE_ID_RE.test(value) || LEGACY_ID_RE.test(value));
}

function readRegularFileState(file, fsImpl) {
  try {
    const stat = fsImpl.lstatSync(file);
    return stat.isFile() && !stat.isSymbolicLink() ? 'present' : 'unavailable';
  } catch (err) {
    return err?.code === 'ENOENT' ? 'missing' : 'unavailable';
  }
}

function readRestoreRecord(file, fsImpl, valid) {
  const state = readRegularFileState(file, fsImpl);
  if (state !== 'present') return { state };
  try {
    const raw = fsImpl.readFileSync(file);
    const record = JSON.parse(raw.toString('utf8'));
    if (isJsonRecord(record) && valid(record)) return { state: 'present', raw, record };
  } catch (_) { /* A read race or I/O failure is not proof of absence. */ }
  return { state: 'unavailable' };
}

function readCompletionEvidence(paths, fsImpl) {
  const result = readRestoreRecord(paths.lastRestoreResultFile, fsImpl, (record) =>
    typeof record.ok === 'boolean'
      && (!Object.hasOwn(record, 'restoreIdentity') || isRestoreIdentity(record.restoreIdentity)));
  const marker = readRestoreRecord(paths.committedRestoreFile, fsImpl, (record) => isRestoreIdentity(record.restoreIdentity));
  return { result, marker, unavailable: result.state === 'unavailable' || marker.state === 'unavailable' };
}

function pendingRestoreAuthority(paths, fsImpl) {
  const plan = readRestoreRecord(paths.planFile, fsImpl, (record) =>
    typeof record.stagedAt === 'string' && Number.isFinite(Date.parse(record.stagedAt))
      && (!Object.hasOwn(record, 'restoreId')
        || (typeof record.restoreId === 'string' && RESTORE_ID_RE.test(record.restoreId))));
  if (plan.state === 'missing') return { state: 'none' };
  const archiveState = readRegularFileState(paths.archiveFile, fsImpl);
  if (archiveState === 'missing') return { state: 'none' };
  if (plan.state !== 'present' || archiveState !== 'present') return { state: 'blocked' };
  const evidence = readCompletionEvidence(paths, fsImpl);
  if (evidence.unavailable) return { state: 'blocked' };
  // Older versions have only plan metadata. Match the exact on-disk plan, never
  // the archive alone: a failed newer staging can leave different archive bytes.
  const identity = plan.record.restoreId || `legacy:${createHash('sha256').update(plan.raw).digest('hex')}`;
  const receipt = evidence.result.record;
  const markerOwns = evidence.marker.record?.restoreIdentity === identity;
  if (markerOwns || (receipt?.ok === true && receipt.restoreIdentity === identity)) {
    return { state: 'committed', identity, markerOwns, receipt };
  }
  return { state: 'pending', identity, plan: plan.record, receipt };
}

function formatStamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function isInsideDir(rootDir, targetPath) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/** 遞迴複製目錄或檔案（跳過 symlink）。 */
function copyRecursive(src, dst, fsImpl = fs) {
  let stat;
  try { stat = fsImpl.lstatSync(src); } catch (_) { return; }
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    fsImpl.mkdirSync(dst, { recursive: true });
    for (const name of fsImpl.readdirSync(src)) {
      copyRecursive(path.join(src, name), path.join(dst, name), fsImpl);
    }
  } else if (stat.isFile()) {
    fsImpl.mkdirSync(path.dirname(dst), { recursive: true });
    fsImpl.copyFileSync(src, dst);
  }
}

/** 建立還原前自動回滾備份（只備份會被碰到的白名單資料，絕不複製機敏憑證）。 */
function createPreRestoreRollback(dataDir, { fsImpl = fs, now = new Date() } = {}) {
  const root = path.resolve(dataDir);
  let rollbackDir = path.join(root, `${ROLLBACK_PREFIX}${formatStamp(now)}`);
  let suffix = 1;
  while (fsImpl.existsSync(rollbackDir)) {
    rollbackDir = path.join(root, `${ROLLBACK_PREFIX}${formatStamp(now)}-${suffix++}`);
  }
  fsImpl.mkdirSync(rollbackDir, { recursive: true });

  const filesToCopy = [...WHITELIST_DATA_FILES, ...LAST_GOOD_SIDECARS];
  for (const name of filesToCopy) {
    const src = path.join(root, name);
    if (!fsImpl.existsSync(src)) continue;
    copyRecursive(src, path.join(rollbackDir, name), fsImpl);
  }

  for (const dirName of WHITELIST_DATA_DIRS) {
    const src = path.join(root, dirName);
    if (!fsImpl.existsSync(src)) continue;
    if (dirName === 'custom-templates') {
      // 只備份 installed.json 與 packages/，不碰 dev-mode.json
      const installedSrc = path.join(src, 'installed.json');
      const packagesSrc = path.join(src, 'packages');
      if (fsImpl.existsSync(installedSrc)) copyRecursive(installedSrc, path.join(rollbackDir, dirName, 'installed.json'), fsImpl);
      if (fsImpl.existsSync(packagesSrc)) copyRecursive(packagesSrc, path.join(rollbackDir, dirName, 'packages'), fsImpl);
    } else {
      copyRecursive(src, path.join(rollbackDir, dirName), fsImpl);
    }
  }

  pruneOldRollbackFolders(root, { fsImpl, keep: MAX_ROLLBACK_FOLDERS, preserve: rollbackDir });
  return rollbackDir;
}

function pruneOldRollbackFolders(dataDir, { fsImpl = fs, keep = MAX_ROLLBACK_FOLDERS, preserve } = {}) {
  try {
    const root = path.resolve(dataDir);
    const folders = fsImpl.readdirSync(root)
      .filter((name) => name.startsWith(ROLLBACK_PREFIX))
      .map((name) => {
        const full = path.join(root, name);
        let stat;
        try { stat = fsImpl.lstatSync(full); } catch (_) { return null; }
        if (!stat.isDirectory() || stat.isSymbolicLink()) return null;
        return { name, full, mtimeMs: Number(stat.mtimeMs) || 0 };
      })
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));

    const excess = folders.length - keep;
    if (excess <= 0) return;
    // Reserve one of the existing slots for the rollback we might need now.
    for (const item of folders.filter((folder) => folder.full !== preserve).slice(0, excess)) {
      safeRemove(item.full, { fsImpl });
    }
  } catch (_) { /* best effort */ }
}

/** 失敗時從回滾備份還原白名單目標（機敏／非白名單檔案始終未動）。 */
function rollbackFromBackup(dataDir, rollbackDir, { fsImpl = fs } = {}) {
  const root = path.resolve(dataDir);
  if (!rollbackDir || !fsImpl.existsSync(rollbackDir)) return;

  // 先清除可能寫了一半的白名單目標
  for (const name of [...WHITELIST_DATA_FILES, ...LAST_GOOD_SIDECARS]) {
    safeRemove(path.join(root, name), { fsImpl });
  }
  for (const dirName of WHITELIST_DATA_DIRS) {
    if (dirName === 'custom-templates') {
      safeRemove(path.join(root, dirName, 'installed.json'), { fsImpl });
      safeRemove(path.join(root, dirName, 'packages'), { fsImpl });
    } else {
      safeRemove(path.join(root, dirName), { fsImpl });
    }
  }

  // 把回滾備份內的每個項目拷貝回 dataDir
  for (const name of fsImpl.readdirSync(rollbackDir)) {
    const src = path.join(rollbackDir, name);
    const dst = path.join(root, name);
    if (!isInsideDir(root, dst)) continue;
    copyRecursive(src, dst, fsImpl);
  }
}

/** 步驟 1（執行中）：驗證並排程還原檔，留待下次啟動前套用。 */
function stageRestore({ dataDir, buffer, currentAppVersion = '0.0.0', fsImpl = fs, now = new Date() } = {}) {
  if (!dataDir) return { ok: false, code: 'MISSING_DATA_DIR', error: '缺少資料目錄設定。' };
  const inspection = inspectBackupBuffer(buffer, { currentAppVersion });
  if (!inspection.ok) return inspection;

  const paths = pathsFor(dataDir);
  if (readCompletionEvidence(paths, fsImpl).unavailable) {
    return { ok: false, code: RESTORE_COMPLETION_UNVERIFIED, error: RESTORE_COMPLETION_MESSAGE };
  }
  const { pendingDir, archiveFile, planFile } = paths;
  const stagedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  const preview = { ...inspection };
  delete preview._manifest;

  const plan = {
    restoreId: randomUUID(),
    stagedAt,
    formatVersion: preview.formatVersion,
    sourceAppVersion: preview.appVersion,
    preview,
  };

  fsImpl.mkdirSync(pendingDir, { recursive: true });
  // 原子寫入壓縮檔與計畫檔（先 .tmp 再 rename）
  const tmpArchive = `${archiveFile}.tmp-${process.pid}-${Date.now()}`;
  try {
    fsImpl.writeFileSync(tmpArchive, buffer);
    fsImpl.renameSync(tmpArchive, archiveFile);
  } catch (err) {
    safeRemove(tmpArchive, { fsImpl });
    throw err;
  }
  atomicWriteRaw(planFile, `${JSON.stringify(plan, null, 2)}\n`, { fsImpl });

  return {
    ok: true,
    requiresRestart: true,
    stagedAt,
    preview,
  };
}

/** 查詢待套用排程、上次還原結果與待套用瀏覽器偏好。 */
function getPendingRestoreStatus({ dataDir, fsImpl = fs } = {}) {
  const paths = pathsFor(dataDir);
  const authority = pendingRestoreAuthority(paths, fsImpl);
  const blocked = authority.state === 'blocked';
  const result = blocked ? null : authority.receipt ?? readJsonIfExists(paths.lastRestoreResultFile, fsImpl);
  const pendingClientPrefs = blocked ? null : readJsonIfExists(paths.pendingClientPrefsFile, fsImpl);
  // Internal scheduling and completion IDs are not part of the public status.
  const { restoreId, ...plan } = authority.plan || {};
  const { restoreIdentity, ...publicResult } = result || {};
  return {
    pending: authority.state === 'pending',
    plan: authority.state === 'pending' ? plan : null,
    blocked,
    lastResult: result ? publicResult : null,
    pendingClientPrefs: pendingClientPrefs && typeof pendingClientPrefs === 'object' ? pendingClientPrefs : null,
  };
}

/** 取消已排程的還原。 */
function cancelPendingRestore({ dataDir, fsImpl = fs } = {}) {
  const { pendingDir, planFile, archiveFile } = pathsFor(dataDir);
  const existed = fsImpl.existsSync(pendingDir);
  safeRemove(pendingDir, { fsImpl });
  // 啟動時兩檔都在才會套用。刪除可能只完成一半；existsSync 的 false 也可能只是無權讀取。
  const missing = (file) => {
    try { fsImpl.lstatSync(file); return false; }
    catch (err) { return err?.code === 'ENOENT'; }
  };
  if (!missing(planFile) && !missing(archiveFile)) {
    throw new Error('無法確認已移除換機還原排程');
  }
  return { ok: true, cancelled: existed };
}

/** 面板套用完待套用瀏覽器偏好後清除旗標（可一併收起上次還原通知）。 */
function ackPendingClientPrefs({ dataDir, dismissLastResult = false, preservePending = false, fsImpl = fs } = {}) {
  const paths = pathsFor(dataDir);
  if (dismissLastResult) {
    const failed = { ok: false, code: 'BACKUP_RESTORE_DISMISS_FAILED' };
    const authority = pendingRestoreAuthority(paths, fsImpl);
    if (authority.state === 'blocked') return failed;
    // Never remove the only durable proof while its plan can still be applied.
    if (authority.state === 'committed' && !authority.markerOwns) {
      try {
        atomicWriteRaw(paths.committedRestoreFile,
          `${JSON.stringify({ restoreIdentity: authority.identity })}\n`, { fsImpl });
      } catch (_) { return failed; }
    }
    safeRemove(paths.lastRestoreResultFile, { fsImpl });
    if (readRegularFileState(paths.lastRestoreResultFile, fsImpl) !== 'missing') return failed;
  }
  // Acknowledging the notice is not proof that browser preferences were written.
  if (!dismissLastResult || !preservePending) safeRemove(paths.pendingClientPrefsFile, { fsImpl });
  return { ok: true };
}

/**
 * 步驟 2（啟動前，於 stateStore／libraryStore／customTemplates 載入前執行）：
 * 若偵測到排程的備份還原，先自動做回滾備份，再依序安全還原白名單項目。
 * 絕不拋出例外中斷啟動。
 */
function applyPendingRestoreIfNeeded({ dataDir, appVersion = '0.0.0', fsImpl = fs, now = new Date(), _beforeWriteHook = null } = {}) {
  if (!dataDir) return { applied: false, reason: 'no-data-dir' };
  const paths = pathsFor(dataDir);
  const authority = pendingRestoreAuthority(paths, fsImpl);
  if (authority.state === 'none') return { applied: false, reason: 'none' };
  if (authority.state === 'blocked') {
    return { applied: false, code: RESTORE_COMPLETION_UNVERIFIED, error: RESTORE_COMPLETION_MESSAGE };
  }
  if (authority.state === 'committed') {
    // Do not assume the surviving archive is the one we applied: a later
    // staging attempt may have replaced it without publishing a new plan.
    return { applied: false, reason: 'already-committed' };
  }

  const appliedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  let buffer;
  try {
    buffer = fsImpl.readFileSync(paths.archiveFile);
  } catch (err) {
    const failure = { ok: false, appliedAt, error: `無法讀取暫存備份檔：${err.message}`, rolledBack: false };
    try { atomicWriteRaw(paths.lastRestoreResultFile, `${JSON.stringify(failure, null, 2)}\n`, { fsImpl }); } catch (_) { /* ignore */ }
    safeRemove(paths.pendingDir, { fsImpl });
    return { applied: true, ...failure };
  }

  const inspection = inspectBackupBuffer(buffer, { currentAppVersion: appVersion });
  if (!inspection.ok) {
    const failure = { ok: false, appliedAt, code: inspection.code, error: inspection.error, rolledBack: false };
    try { atomicWriteRaw(paths.lastRestoreResultFile, `${JSON.stringify(failure, null, 2)}\n`, { fsImpl }); } catch (_) { /* ignore */ }
    safeRemove(paths.pendingDir, { fsImpl });
    return { applied: true, ...failure };
  }

  let rollbackDir = null;
  try {
    rollbackDir = createPreRestoreRollback(paths.root, { fsImpl, now });
  } catch (err) {
    const failure = { ok: false, appliedAt, error: `無法建立還原前備份，已中止還原以保護現有資料：${err.message}`, rolledBack: false };
    try { atomicWriteRaw(paths.lastRestoreResultFile, `${JSON.stringify(failure, null, 2)}\n`, { fsImpl }); } catch (_) { /* ignore */ }
    safeRemove(paths.pendingDir, { fsImpl });
    return { applied: true, ...failure };
  }

  try {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    // 分類排序：先客製模板，再頂層 JSON 檔，最後歌詞與素材目錄
    const customTemplateEntries = [];
    const dataFileEntries = [];
    const otherDirEntries = [];

    let totalActualBytes = 0;
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      const check = validateBackupZipEntryName(entry.entryName);
      if (!check.ok) throw new Error(`無效的備份項目：${entry.entryName}`);
      if (check.kind === 'manifest') continue;
      const data = entry.getData();
      totalActualBytes += data.length;
      if (totalActualBytes > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('備份檔實際解壓大小超過安全上限');
      }
      if (check.topDir === 'custom-templates') customTemplateEntries.push({ check, data });
      else if (check.kind === 'file') dataFileEntries.push({ check, data });
      else otherDirEntries.push({ check, data });
    }

    // 清理將被取代的白名單目標（保留所有未列入白名單的機敏與本機檔）
    for (const sidecar of LAST_GOOD_SIDECARS) {
      safeRemove(path.join(paths.root, sidecar), { fsImpl });
    }
    for (const file of WHITELIST_DATA_FILES) {
      safeRemove(path.join(paths.root, file), { fsImpl });
    }
    for (const dirName of WHITELIST_DATA_DIRS) {
      if (dirName === 'custom-templates') {
        safeRemove(path.join(paths.root, dirName, 'installed.json'), { fsImpl });
        safeRemove(path.join(paths.root, dirName, 'packages'), { fsImpl });
      } else {
        safeRemove(path.join(paths.root, dirName), { fsImpl });
      }
    }

    function writeRestoredEntry(rel, data) {
      if (isExcludedRelativePath(rel)) throw new Error(`拒絕寫入被排除的檔案：${rel}`);
      const target = path.resolve(paths.root, ...rel.split('/'));
      if (!isInsideDir(paths.root, target)) throw new Error(`路徑超出資料目錄：${rel}`);
      if (typeof _beforeWriteHook === 'function') _beforeWriteHook(rel, target);

      let content = data;
      // 防禦深度：核心狀態檔在寫入目標目錄前再過一次白名單清理
      if (rel === 'state.json') {
        const parsed = JSON.parse(data.toString('utf8'));
        const clean = sanitizeStateForBackup(parsed);
        if (!clean) throw new Error('備份檔內的 state.json 格式無效');
        clean.savedAt = Date.now();
        content = Buffer.from(JSON.stringify(clean, null, 2), 'utf8');
      } else if (rel === 'library.json') {
        const parsed = JSON.parse(data.toString('utf8'));
        const clean = sanitizeLibraryForBackup(parsed);
        if (!clean) throw new Error('備份檔內的 library.json 格式無效');
        content = Buffer.from(JSON.stringify(clean.document), 'utf8');
      } else if (rel === 'player-mode.json') {
        const parsed = JSON.parse(data.toString('utf8'));
        const clean = sanitizePlayerModeForBackup(parsed);
        if (!clean) return;
        content = Buffer.from(JSON.stringify(clean, null, 2), 'utf8');
      }

      fsImpl.mkdirSync(path.dirname(target), { recursive: true });
      fsImpl.writeFileSync(target, content);
    }

    // 1. 先還原客製模板（讓之後 server 載入 state.json 時能認得客製模板 id）
    for (const item of customTemplateEntries) writeRestoredEntry(item.check.rel, item.data);
    // 2. 再還原核心資料檔
    for (const item of dataFileEntries) writeRestoredEntry(item.check.rel, item.data);
    // 3. 最後還原歌詞分檔與素材目錄
    for (const item of otherDirEntries) writeRestoredEntry(item.check.rel, item.data);

    // 4. 寫入待套用瀏覽器偏好（僅白名單鍵）
    const safePrefs = sanitizeClientPrefs(inspection._manifest?.clientPrefs);
    if (Object.keys(safePrefs).length > 0) {
      atomicWriteRaw(paths.pendingClientPrefsFile, `${JSON.stringify({ appliedAt, prefs: safePrefs }, null, 2)}\n`, { fsImpl });
    } else {
      safeRemove(paths.pendingClientPrefsFile, { fsImpl });
    }

    const result = {
      ok: true,
      appliedAt,
      sourceAppVersion: inspection.appVersion,
      counts: inspection.counts,
      fonts: inspection.fonts,
      localOnlyTracks: inspection.localOnlyTracks,
      localOnlyCount: inspection.counts.localOnlyTracks,
      rollbackDir: path.basename(rollbackDir),
    };
    atomicWriteRaw(paths.lastRestoreResultFile,
      `${JSON.stringify({ ...result, restoreIdentity: authority.identity }, null, 2)}\n`, { fsImpl });
    safeRemove(paths.pendingDir, { fsImpl });
    return { applied: true, ...result };
  } catch (err) {
    try { rollbackFromBackup(paths.root, rollbackDir, { fsImpl }); } catch (_) { /* best effort */ }
    const failure = {
      ok: false,
      appliedAt,
      error: err?.message || String(err),
      rolledBack: true,
      rollbackDir: rollbackDir ? path.basename(rollbackDir) : null,
    };
    try { atomicWriteRaw(paths.lastRestoreResultFile, `${JSON.stringify(failure, null, 2)}\n`, { fsImpl }); } catch (_) { /* ignore */ }
    safeRemove(paths.pendingDir, { fsImpl });
    return { applied: true, ...failure };
  }
}

module.exports = {
  PENDING_DIR_NAME,
  ROLLBACK_PREFIX,
  MAX_ROLLBACK_FOLDERS,
  stageRestore,
  getPendingRestoreStatus,
  cancelPendingRestore,
  ackPendingClientPrefs,
  applyPendingRestoreIfNeeded,
};
