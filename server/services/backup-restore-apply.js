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
 * 3. 套用前自動把現有白名單資料備份至 <dataDir>/backup-pre-restore-<timestamp>/（成功後清理至 2 份）；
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
// 關閉通知時保留防止重播和確認偏好所需的識別碼。
const COMMITTED_RESTORE_FILE_NAME = 'committed-backup-restore.json';
const RESTORE_COMPLETION_UNVERIFIED = 'BACKUP_RESTORE_COMPLETION_UNVERIFIED';
const RESTORE_COMPLETION_MESSAGE = '無法確認換機還原狀態，本次不會套用。請檢查資料夾的檔案占用與讀取權限，再重新開啟此區確認。';
const ROLLBACK_PREFIX = 'backup-pre-restore-';
const MAX_ROLLBACK_FOLDERS = 2;
const PREFLIGHT_INCOMPLETE = 'BACKUP_RESTORE_PREFLIGHT_INCOMPLETE';
const ROLLBACK_INCOMPLETE = 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE';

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

// 預檢、清除、回滾共用清單。模板開發設定留在原地，面板偏好也必須跟著回滾。
const RESTORE_TARGETS = [
  ...LAST_GOOD_SIDECARS, ...WHITELIST_DATA_FILES,
  ...WHITELIST_DATA_DIRS.flatMap((name) => name === 'custom-templates'
    ? ['custom-templates/installed.json', 'custom-templates/packages'] : [name]),
  PENDING_CLIENT_PREFS_FILE_NAME,
];

function pathsFor(dataDir) {
  const root = path.resolve(dataDir);
  const pendingDir = path.join(root, PENDING_DIR_NAME);
  return {
    root,
    pendingDir,
    archiveFile: path.join(pendingDir, ARCHIVE_FILE_NAME),
    planFile: path.join(pendingDir, PLAN_FILE_NAME),
    startedFile: path.join(pendingDir, 'apply-started.json'),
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
  const evidence = readCompletionEvidence(paths, fsImpl);
  if (evidence.unavailable) return { state: 'blocked' };
  const receipt = evidence.result.record;
  // 新偏好必須有對應成功收據。失敗與關閉通知時只沿用前一次確認過的偏好。
  const prefsIdentity = receipt?.ok ? receipt.restoreIdentity
    : receipt?.prefsIdentity ?? evidence.marker.record?.prefsIdentity;
  if (plan.state === 'missing') return { state: 'none', receipt, prefsIdentity };
  const archiveState = readRegularFileState(paths.archiveFile, fsImpl);
  if (archiveState === 'missing') return { state: 'none', receipt, prefsIdentity };
  if (plan.state !== 'present' || archiveState !== 'present') return { state: 'blocked' };
  // Older versions have only plan metadata. Match the exact on-disk plan, never
  // the archive alone: a failed newer staging can leave different archive bytes.
  const identity = plan.record.restoreId || `legacy:${createHash('sha256').update(plan.raw).digest('hex')}`;
  const markerOwns = evidence.marker.record?.restoreIdentity === identity;
  // 失敗結果也代表這次排程已結束。清理失敗時不可在下一次啟動重複覆寫。
  if (markerOwns || receipt?.restoreIdentity === identity) {
    return { state: 'committed', identity, markerOwns, receipt, prefsIdentity };
  }
  // 上次啟動開始覆寫後中斷。保留當時的完整備份，不再把部分還原的資料當成原始資料。
  const started = readRestoreRecord(paths.startedFile, fsImpl, (record) =>
    isRestoreIdentity(record.restoreIdentity) && typeof record.rollbackDir === 'string');
  if (started.state === 'unavailable') return { state: 'blocked' };
  if (started.record?.restoreIdentity === identity) {
    const { appliedAt, rollbackDir } = started.record;
    return { state: 'committed', identity, markerOwns: false, prefsIdentity,
      receipt: { ok: false, appliedAt, rollbackDir, error: ROLLBACK_INCOMPLETE, rolledBack: false } };
  }
  return { state: 'pending', identity, plan: plan.record, receipt, prefsIdentity };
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

// 只有白名單頂層目標原本不存在才可略過。列舉過的子項消失或讀不到，一律中止。
function statIfPresent(file, fsImpl) {
  try { return fsImpl.lstatSync(file); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function copyRecursive(src, dst, fsImpl, stat = fsImpl.lstatSync(src)) {
  if (stat.isSymbolicLink()) throw new Error('無法完整備份連結');
  if (stat.isDirectory()) {
    fsImpl.mkdirSync(dst, { recursive: true });
    for (const name of fsImpl.readdirSync(src)) {
      copyRecursive(path.join(src, name), path.join(dst, name), fsImpl);
    }
  } else {
    if (!stat.isFile()) throw new Error('無法備份特殊檔案');
    fsImpl.mkdirSync(path.dirname(dst), { recursive: true });
    fsImpl.copyFileSync(src, dst);
    const copied = fsImpl.lstatSync(dst);
    if (!copied.isFile() || copied.size !== stat.size) throw new Error('備份檔案不完整');
  }
}

function createPreRestoreRollback(root, { fsImpl, now }) {
  const prefix = ROLLBACK_PREFIX + formatStamp(now);
  let rollbackDir;
  // 原子取得新目錄，避免誤用同名的舊備份。
  for (let suffix = 0; ; suffix++) {
    rollbackDir = path.join(root, suffix ? prefix + '-' + suffix : prefix);
    try { fsImpl.mkdirSync(rollbackDir); break; } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
    }
  }
  try {
    const templates = statIfPresent(path.join(root, 'custom-templates'), fsImpl);
    if (templates && (!templates.isDirectory() || templates.isSymbolicLink())) throw new Error(PREFLIGHT_INCOMPLETE);
    const originals = new Set();
    for (const name of RESTORE_TARGETS) {
      const src = path.join(root, name);
      const stat = statIfPresent(src, fsImpl);
      if (!stat) continue;
      copyRecursive(src, path.join(rollbackDir, name), fsImpl, stat);
      originals.add(name);
    }
    return { rollbackDir, originals };
  } catch (error) {
    safeRemove(rollbackDir, { fsImpl });
    throw error;
  }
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

// safeRemove 是盡力清除，existsSync 遇到權限或磁碟錯誤也可能回 false。
function removeVerified(target, fsImpl) {
  if (!safeRemove(target, { fsImpl }) || readRegularFileState(target, fsImpl) !== 'missing') {
    throw new Error('無法確認還原目標已清除，請檢查檔案占用與權限。');
  }
}

function rollbackFromBackup(root, rollbackDir, originals, touched, fsImpl) {
  try {
    const saved = fsImpl.lstatSync(rollbackDir);
    if (!saved.isDirectory() || saved.isSymbolicLink()) return false;
  } catch (_) { return false; }
  let complete = true;
  // 不清除尚未處理的原檔。某一項無法回復時仍繼續救回其餘資料。
  for (const name of touched) {
    try {
      const src = path.join(rollbackDir, name);
      const dst = path.join(root, name);
      const stat = originals.has(name) ? fsImpl.lstatSync(src) : null;
      removeVerified(dst, fsImpl);
      if (stat) copyRecursive(src, dst, fsImpl, stat);
    } catch (_) { complete = false; }
  }
  return complete;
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
    archiveSha256: createHash('sha256').update(buffer).digest('hex'),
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
function getPendingRestoreStatus({ dataDir, fsImpl = fs, includePrefsReceipt = false } = {}) {
  const paths = pathsFor(dataDir);
  const authority = pendingRestoreAuthority(paths, fsImpl);
  const blocked = authority.state === 'blocked';
  const result = authority.receipt;
  const savedPrefs = blocked || result?.error === ROLLBACK_INCOMPLETE
    ? null : readJsonIfExists(paths.pendingClientPrefsFile, fsImpl);
  const { restoreIdentity: origin, ...prefs } = savedPrefs || {};
  // 相容舊版無識別碼的偏好。新檔若沒有成功證據，關閉警示後也不可套用。
  const pendingClientPrefs = isJsonRecord(savedPrefs) && (!Object.hasOwn(savedPrefs, 'restoreIdentity')
    || (isRestoreIdentity(origin) && origin === authority.prefsIdentity)) ? prefs : null;
  // Internal scheduling and completion IDs are not part of the public status.
  const { restoreId, archiveSha256, ...plan } = authority.plan || {};
  const { restoreIdentity, prefsIdentity, ...publicResult } = result || {};
  return {
    pending: authority.state === 'pending',
    plan: authority.state === 'pending' ? plan : null,
    blocked,
    lastResult: result ? publicResult : null,
    pendingClientPrefs,
    // Return an opaque receipt only to the local panel. Older files have no identity;
    // they can be acknowledged from their exact contents. Newly applied ZIPs always have one.
    ...(includePrefsReceipt && pendingClientPrefs ? { pendingClientPrefsReceipt: createHash('sha256')
      .update(origin || JSON.stringify(savedPrefs)).digest('hex') } : {}),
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
function ackPendingClientPrefs({ dataDir, dismissLastResult = false, preservePending = false, fsImpl = fs, receipt } = {}) {
  const paths = pathsFor(dataDir);
  if (receipt !== undefined && !dismissLastResult) {
    const exists = readRegularFileState(paths.pendingClientPrefsFile, fsImpl);
    if (exists === 'missing') return { ok: true }; // Already acknowledged, e.g. by a second panel.
    const current = getPendingRestoreStatus({ dataDir, fsImpl, includePrefsReceipt: true }).pendingClientPrefsReceipt;
    if (exists !== 'present' || !current) return { ok: false, code: 'BACKUP_ACK_UNCONFIRMED' };
    if (receipt !== current) return { ok: false, code: 'BACKUP_ACK_STALE' };
  }
  if (dismissLastResult) {
    const failed = { ok: false, code: 'BACKUP_RESTORE_DISMISS_FAILED' };
    const authority = pendingRestoreAuthority(paths, fsImpl);
    if (authority.state === 'blocked') return failed;
    // Never remove the only durable proof while its plan can still be applied.
    const preservePrefsProof = preservePending && authority.prefsIdentity
      && readRegularFileState(paths.pendingClientPrefsFile, fsImpl) !== 'missing';
    if ((authority.state === 'committed' && !authority.markerOwns) || preservePrefsProof) {
      const marker = {
        restoreIdentity: authority.state === 'committed' ? authority.identity : authority.prefsIdentity,
        prefsIdentity: authority.prefsIdentity,
      };
      try {
        atomicWriteRaw(paths.committedRestoreFile,
          `${JSON.stringify(marker)}\n`, { fsImpl });
      } catch (_) { return failed; }
    }
    safeRemove(paths.lastRestoreResultFile, { fsImpl });
    if (readRegularFileState(paths.lastRestoreResultFile, fsImpl) !== 'missing') return failed;
  }
  // Acknowledging the notice is not proof that browser preferences were written.
  if (!dismissLastResult || !preservePending) {
    safeRemove(paths.pendingClientPrefsFile, { fsImpl });
    if (receipt !== undefined && readRegularFileState(paths.pendingClientPrefsFile, fsImpl) !== 'missing') {
      return { ok: false, code: 'BACKUP_ACK_UNCONFIRMED' };
    }
  }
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
  function finishFailure(failure) {
    const record = { appliedAt, ok: false, rolledBack: false, ...failure };
    try {
      const receipt = { ...record, restoreIdentity: authority.identity, prefsIdentity: authority.prefsIdentity };
      atomicWriteRaw(paths.lastRestoreResultFile, JSON.stringify(receipt) + '\n', { fsImpl });
      safeRemove(paths.pendingDir, { fsImpl });
    } catch (_) {
      // 回滾不完整時，保留計畫和開始標記，否則下次可能只讀到上一次成功的收據。
      if (record.error === ROLLBACK_INCOMPLETE) return { applied: true, ...record };
      // 其餘情況先取消計畫。若取消也失敗，留下開始標記以防下次重播。
      try {
        removeVerified(paths.planFile, fsImpl);
        safeRemove(paths.pendingDir, { fsImpl });
      } catch (_) { /* keep the recovery evidence */ }
    }
    return { applied: true, ...record };
  }
  let buffer;
  try {
    buffer = fsImpl.readFileSync(paths.archiveFile);
  } catch (err) {
    return finishFailure({ error: '無法讀取暫存備份檔：' + err.message });
  }

  // 重新排程時，替換 ZIP 與發布新計畫之間可能中斷。不可拿舊計畫套用另一份備份。
  // 舊版本未記錄檔案摘要，仍沿用原本的 ZIP 驗證。
  if (Object.hasOwn(authority.plan, 'archiveSha256')
      && authority.plan.archiveSha256 !== createHash('sha256').update(buffer).digest('hex')) {
    return finishFailure({ error: '暫存備份與排程內容不符，已中止還原。請重新匯入備份。' });
  }

  const inspection = inspectBackupBuffer(buffer, { currentAppVersion: appVersion });
  if (!inspection.ok) return finishFailure({ code: inspection.code, error: inspection.error });

  let rollbackDir, originals;
  try {
    ({ rollbackDir, originals } = createPreRestoreRollback(paths.root, { fsImpl, now }));
    atomicWriteRaw(paths.startedFile, JSON.stringify({
      restoreIdentity: authority.identity, appliedAt, rollbackDir: path.basename(rollbackDir),
    }) + '\n', { fsImpl });
  } catch (_) {
    return finishFailure({ error: PREFLIGHT_INCOMPLETE });
  }

  const touched = [];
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

    for (const name of RESTORE_TARGETS) {
      const target = path.join(paths.root, name);
      const stat = statIfPresent(target, fsImpl);
      if (Boolean(stat) !== originals.has(name) || stat?.isSymbolicLink()) {
        throw new Error('還原目標已變更，已中止還原。');
      }
      // 目錄可能刪到一半才出錯。先登記，以便失敗時回復已刪除的內容。
      touched.push(name);
      if (stat) removeVerified(target, fsImpl);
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
      atomicWriteRaw(paths.pendingClientPrefsFile, `${JSON.stringify({ appliedAt, prefs: safePrefs, restoreIdentity: authority.identity }, null, 2)}\n`, { fsImpl });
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
    pruneOldRollbackFolders(paths.root, { fsImpl, preserve: rollbackDir });
    return { applied: true, ...result };
  } catch (err) {
    const rolledBack = rollbackFromBackup(paths.root, rollbackDir, originals, touched, fsImpl);
    // 已完整回復才輪替，保留這次備份與前一份。回復不完整時保留所有救援副本。
    if (rolledBack) pruneOldRollbackFolders(paths.root, { fsImpl, preserve: rollbackDir });
    return finishFailure({
      error: rolledBack ? (err?.message || String(err)) : ROLLBACK_INCOMPLETE,
      rolledBack,
      rollbackDir: path.basename(rollbackDir),
    });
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
