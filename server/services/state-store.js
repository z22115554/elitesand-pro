/**
 * 狀態持久化（data/state.json）
 *
 * 重啟伺服器後自動還原：
 * - 播放清單
 * - 顯示設定（風格、顯示模式、前奏倒數）
 * - 每首歌的時間偏移
 * - 手動貼上的歌詞
 *
 * 播放恢復：保存當前歌曲與已唱清單，不保存歌曲內播放秒數；重啟後只還原成暫停／待命，
 * 不會自行出聲，使用者按播放後從該首開頭重新開始。
 *
 * 設計原則：
 * - 延遲寫入（800ms debounce），播放中高頻事件不會造成磁碟壓力
 * - 先寫暫存檔再改名（原子寫入），中途斷電不會損毀狀態檔
 * - 任何讀寫錯誤都不打斷直播，但會通知控制台，避免使用者誤以為已保存
 *
 * state.json 保留三件其他 store 沒有的事——
 * debounce 快照、多伺服器 savedAt 衝突偵測（含靜默期接管）、啟動警示延遲投遞。
 * 原子寫入與備份輪替則和 json-store 共用 atomic-store-file，避免磁碟策略分岔。
 */

const fs = require('fs');
const path = require('path');
const { atomicWriteRaw: atomicWrite, saveWithBackup } = require('./atomic-store-file');
const { createLogger } = require('../utils/logger');
const {
  CURRENT_STATE_SCHEMA_VERSION,
  StateSchemaError,
  UnsupportedStateSchemaError,
  migrateState,
} = require('./state-migrations');

const log = createLogger('StateStore');

const { dataDir: DATA_DIR } = require('../utils/app-paths');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const STATE_BACKUP_FILE = path.join(DATA_DIR, 'state.json.last-good');
let _lastKnownSavedAt = 0;
let _errorReporter = null;
let _startupAlert = null;
let _writeBlockReason = null;

// 手動歌詞單筆與總量保護（避免 state.json 無限膨脹）
const MAX_MANUAL_LYRICS_ENTRIES = 200;

let _saveTimer = null;
let _lastSnapshotFn = null;
let _saveCallbacks = [];
let _firstScheduledAt = 0;

// 多伺服器衝突的「靜默期接管」：偵測到磁碟上有更新的 savedAt（另一個伺服器在寫）時
// 先拒寫保護對方；但若同一個較新值連續 TAKEOVER_QUIET_MS 沒再前進（對方已關閉/停寫），
// 就備份對方最後狀態後接管，恢復本程序的保存能力。沒有這段的話，本程序會永久拒寫
// 直到重啟（audit G-13），使用者之後的所有設定變更都靜默不落地。
const TAKEOVER_QUIET_MS = Number(process.env.ELITESAND_TAKEOVER_QUIET_MS) > 0
  ? Number(process.env.ELITESAND_TAKEOVER_QUIET_MS)
  : 15 * 1000;
let _conflict = null; // { savedAt, firstSeenAt }

function conflictBackupPathFor(filename, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const base = `${filename}.conflict-${stamp}`;
  let candidate = base;
  let suffix = 1;
  while (fs.existsSync(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

function parseState(raw, filename) {
  const state = JSON.parse(raw);
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new StateSchemaError(`${path.basename(filename)} 內容不是有效的狀態物件`);
  }
  return state;
}

function readMigratedStateFile(filename, { allowMissing = false } = {}) {
  let raw;
  try {
    raw = fs.readFileSync(filename, 'utf8');
  } catch (error) {
    // 檔案不存在才允許首次保存；存在檢查失敗也可能是權限或磁碟錯誤。
    if (allowMissing && error.code === 'ENOENT') return null;
    throw error;
  }
  return migrateState(parseState(raw, filename));
}

function corruptPathFor(filename, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const base = `${filename}.corrupt-${stamp}`;
  let candidate = base;
  let suffix = 1;
  while (fs.existsSync(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

// 每類保全檔只留最新幾份（與 json-store 同策略），避免反覆事故時無限累積。
const MAX_PRESERVED_PER_KIND = 5;
function prunePreserved(filename, kind, preserved) {
  try {
    const dir = path.dirname(filename);
    const prefix = `${path.basename(filename)}.${kind}`;
    const siblings = fs.readdirSync(dir).filter((name) => name.startsWith(prefix)).sort();
    // Keep the newly preserved generation even if its timestamp sorts before older files.
    const excess = Math.max(0, siblings.length - MAX_PRESERVED_PER_KIND);
    const protectedName = path.basename(preserved);
    for (const name of siblings.filter(name => name !== protectedName).slice(0, excess)) {
      try { fs.unlinkSync(path.join(dir, name)); } catch (_) { /* best effort */ }
    }
  } catch (_) { /* best effort */ }
}

function preserveCorruptFile(filename) {
  if (!fs.existsSync(filename)) return null;
  const preserved = corruptPathFor(filename);
  fs.renameSync(filename, preserved);
  prunePreserved(filename, 'corrupt', preserved);
  return preserved;
}

function migrationBackupPathFor(filename, fromVersion, now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const base = `${filename}.pre-migration-v${fromVersion}-${stamp}`;
  let candidate = base;
  let suffix = 1;
  while (fs.existsSync(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

function preservePreMigrationFile(filename, fromVersion) {
  const preserved = migrationBackupPathFor(filename, fromVersion);
  fs.copyFileSync(filename, preserved, fs.constants.COPYFILE_EXCL);
  prunePreserved(filename, 'pre-migration', preserved);
  return preserved;
}

function setStartupAlert(message, type = 'warning') {
  _startupAlert = { type, area: '狀態恢復', message };
  if (_errorReporter) _errorReporter(_startupAlert);
}

function refreshLastGood(state) {
  // A successful startup must not replace the prior recovery point with the
  // current primary file. Only bootstrap a missing backup.
  if (!fs.existsSync(STATE_BACKUP_FILE)) atomicWrite(STATE_BACKUP_FILE, JSON.stringify(state));
}

function blockWritesForFutureSchema(error, filename = STATE_FILE) {
  _writeBlockReason = `${path.basename(filename)} 由較新版本的 Elitesand Pro 建立（schemaVersion ${error.version}），目前版本只支援到 ${CURRENT_STATE_SCHEMA_VERSION}`;
  setStartupAlert(`${_writeBlockReason}。為避免降版覆蓋，檔案保持原樣且已停止狀態寫入；請改用較新版本啟動。`, 'error');
  log.warn(_writeBlockReason);
}

function migrationPersistenceError(filename, error) {
  const wrapped = new Error(`${path.basename(filename)} 遷移前無法安全保留原檔或寫入新格式：${error.message}`);
  wrapped.code = 'STATE_MIGRATION_PERSIST_FAILED';
  return wrapped;
}

function persistMigration(filename, result) {
  if (!result.migrated) return null;
  try {
    const preserved = preservePreMigrationFile(filename, result.fromVersion);
    atomicWrite(filename, JSON.stringify(result.state));
    log.info(`${path.basename(filename)} 已由 schema v${result.fromVersion} 遷移至 v${result.toVersion}；原檔保留為 ${path.basename(preserved)}`);
    return preserved;
  } catch (error) {
    throw migrationPersistenceError(filename, error);
  }
}

function blockWritesForMigrationFailure(error) {
  _writeBlockReason = error.message;
  setStartupAlert(`${error.message}。為避免資料遺失，原檔保持不變且已停止狀態寫入；請檢查磁碟空間或資料夾權限後重新啟動。`, 'error');
  log.warn(_writeBlockReason);
}

function restorePrimaryFromBackup(state, restoredMessage) {
  _lastKnownSavedAt = Number(state.savedAt) || 0;
  try {
    atomicWrite(STATE_FILE, JSON.stringify(state));
  } catch (_) {
    // A failed write says nothing about the already validated backup. Keep it
    // at its recovery path and don't let this session rotate or replace it.
    _writeBlockReason = '狀態已從備份載入，但無法寫回 state.json [STATE_RECOVERY_WRITE_FAILED]';
    setStartupAlert(`${_writeBlockReason}。本次不會保存狀態變更；請檢查磁碟空間或資料夾權限後重新啟動。`, 'error');
    log.warn(_writeBlockReason);
    return state;
  }
  setStartupAlert(restoredMessage);
  log.info('已從 state.json.last-good 恢復狀態');
  return state;
}

function readRecoveryBackup() {
  let raw;
  try {
    raw = fs.readFileSync(STATE_BACKUP_FILE, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    // A failed read cannot establish that the backup's contents are corrupt.
    const unreadable = new Error('無法讀取 state.json.last-good 以確認安全備份');
    unreadable.code = 'STATE_BACKUP_VERIFY_FAILED';
    throw unreadable;
  }
  return migrateState(parseState(raw, STATE_BACKUP_FILE));
}

function blockWritesForUnreadableBackup(error) {
  _writeBlockReason = `${error.code}：${error.message}`;
  setStartupAlert(`${_writeBlockReason}。備份已保留原位，已停止狀態寫入；請檢查磁碟或資料夾權限後重新啟動。`, 'error');
  log.warn(_writeBlockReason);
}

function recoverMissingPrimaryFromBackup() {
  try {
    const backupResult = readRecoveryBackup();
    if (!backupResult) return null;
    persistMigration(STATE_BACKUP_FILE, backupResult);
    return restorePrimaryFromBackup(backupResult.state, '找不到 state.json，已從最近可用備份恢復。請確認歌單與設定。');
  } catch (error) {
    if (error instanceof UnsupportedStateSchemaError) {
      blockWritesForFutureSchema(error, STATE_BACKUP_FILE);
      return null;
    }
    if (error.code === 'STATE_MIGRATION_PERSIST_FAILED') {
      blockWritesForMigrationFailure(error);
      return null;
    }
    if (error.code === 'STATE_BACKUP_VERIFY_FAILED') {
      blockWritesForUnreadableBackup(error);
      return null;
    }
    let preserved = null;
    try { preserved = preserveCorruptFile(STATE_BACKUP_FILE); } catch (_) { /* 保留原位 */ }
    const note = preserved ? `，損壞備份已保留為 ${path.basename(preserved)}` : '且無法安全移動損壞備份';
    setStartupAlert(`找不到 state.json，最近可用備份也無法載入${note}。已用預設狀態啟動，請重新確認歌單與設定。`, 'error');
    log.warn(`state.json 不存在且 last-good 無法載入: ${error.message}`);
    return null;
  }
}

function useBackupWithoutOverwritingPrimary() {
  // 只預覽備份：主檔讀不到不等於損毀，可能比備份更新。
  let recovered = null;
  try {
    recovered = readMigratedStateFile(STATE_BACKUP_FILE).state;
  } catch (_) { /* 主檔不可讀時不移動或修復任何檔案 */ }
  _writeBlockReason = '啟動時暫時無法讀取 state.json [STATE_LOAD_VERIFY_FAILED]';
  const status = recovered ? '畫面暫時以最近可用備份顯示，原檔未被覆寫。' : '暫時沒有可顯示的備份，兩份原檔均未更動。';
  setStartupAlert(`${_writeBlockReason}。${status}本次不會保存狀態變更；請檢查磁碟或資料夾權限後重新啟動。`, 'error');
  log.warn(_writeBlockReason);
  return recovered;
}

/**
 * 啟動時載入狀態
 * @returns {object|null} { playlist, style, romanizationMode, showRomanization,
 *                          metronomeEnabled, trackOffsets, manualLyrics } 或 null
 */
function loadState() {
  _writeBlockReason = null;
  try {
    const result = readMigratedStateFile(STATE_FILE);
    persistMigration(STATE_FILE, result);
    const state = result.state;
    log.info(`已還原上次狀態: 歌單 ${Array.isArray(state.playlist) ? state.playlist.length : 0} 首、` +
             `offset ${state.trackOffsets ? Object.keys(state.trackOffsets).length : 0} 筆、` +
             `手動歌詞 ${state.manualLyrics ? Object.keys(state.manualLyrics).length : 0} 筆`);
    _lastKnownSavedAt = Number(state.savedAt) || 0;
    try {
      refreshLastGood(state);
    } catch (backupError) {
      log.warn(`狀態已載入，但安全備份更新失敗: ${backupError.message}`);
      setStartupAlert('狀態已正常載入，但安全備份無法更新；請檢查磁碟空間或資料夾權限。');
    }
    return state;
  } catch (err) {
    if (err.code === 'ENOENT') return recoverMissingPrimaryFromBackup();
    if (err instanceof UnsupportedStateSchemaError) {
      blockWritesForFutureSchema(err);
      return null;
    }
    if (err.code === 'STATE_MIGRATION_PERSIST_FAILED') {
      blockWritesForMigrationFailure(err);
      return null;
    }
    if (!(err instanceof SyntaxError || err instanceof StateSchemaError)) return useBackupWithoutOverwritingPrimary();
    let preserved = null;
    try {
      preserved = preserveCorruptFile(STATE_FILE);
      log.warn(`狀態檔損壞，已保留為 ${path.basename(preserved)}: ${err.message}`);
    } catch (preserveError) {
      log.warn(`狀態檔損壞且無法保留，拒絕覆寫: ${preserveError.message}`);
      setStartupAlert('state.json 已損壞且無法安全保留，程式不會覆寫它；請檢查資料夾權限後重新啟動。', 'error');
      return null;
    }

    try {
      const backupResult = readRecoveryBackup();
      if (backupResult) {
        persistMigration(STATE_BACKUP_FILE, backupResult);
        return restorePrimaryFromBackup(backupResult.state,
          `偵測到 state.json 損壞，原檔已保留為 ${path.basename(preserved)}，並已從最近可用備份恢復。請確認歌單與設定。`);
      }
    } catch (backupError) {
      if (backupError instanceof UnsupportedStateSchemaError) {
        blockWritesForFutureSchema(backupError, STATE_BACKUP_FILE);
        return null;
      }
      if (backupError.code === 'STATE_MIGRATION_PERSIST_FAILED') {
        blockWritesForMigrationFailure(backupError);
        return null;
      }
      if (backupError.code === 'STATE_BACKUP_VERIFY_FAILED') {
        blockWritesForUnreadableBackup(backupError);
        return null;
      }
      let backupPreserved = null;
      try { backupPreserved = preserveCorruptFile(STATE_BACKUP_FILE); } catch (_) { /* 保留原位 */ }
      log.warn(`最近可用備份也無法載入: ${backupError.message}`);
      const backupNote = backupPreserved ? `；損壞備份另存為 ${path.basename(backupPreserved)}` : '';
      setStartupAlert(`偵測到 state.json 損壞，原檔已保留為 ${path.basename(preserved)}${backupNote}。沒有可用備份，已用預設狀態啟動，請重新確認歌單與設定。`, 'error');
      return null;
    }

    setStartupAlert(`偵測到 state.json 損壞，原檔已保留為 ${path.basename(preserved)}。沒有可用備份，已用預設狀態啟動，請重新確認歌單與設定。`, 'error');
    return null;
  }
}

/**
 * 排程延遲寫入
 * @param {Function} snapshotFn - 回傳目前狀態快照的函數（呼叫時才取值，確保存到最新狀態）
 */
// Windows 不支援真正的 SIGTERM：關閉終端機視窗、IDE 停止按鈕、`node --watch` 偵測到檔案
// 變動要重啟伺服器，在 Windows 上都是強制終止程序，process.on('exit') 完全不會觸發。
// 舊值 3000ms 在「改設定後立刻重開測試」的開發節奏下，幾乎每次都會把還沒落地的設定弄丟。
// 縮到 800ms：仍能合併同一次拖曳滑桿/選色器的高頻事件，但把資料遺失的風險窗口縮到最小。
const SAVE_DEBOUNCE_MS = 800;
// 連續拖曳 range input 時仍要在有限時間內落盤。Windows 常見的關閉方式
// 不會送可 await 的訊號，若無上限就會在整段拖曳期間完全沒有可復原狀態。
const SAVE_MAX_WAIT_MS = 5000;

function saveDelayMs(firstScheduledAt, now = Date.now()) {
  const first = Number(firstScheduledAt) || now;
  const remaining = Math.max(0, SAVE_MAX_WAIT_MS - Math.max(0, now - first));
  return Math.min(SAVE_DEBOUNCE_MS, remaining);
}

function scheduleSave(snapshotFn, callback) {
  _lastSnapshotFn = snapshotFn;
  if (typeof callback === 'function') _saveCallbacks.push(callback);
  const now = Date.now();
  if (!_firstScheduledAt) _firstScheduledAt = now;
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveNow, saveDelayMs(_firstScheduledAt, now));
}

function saveNow() {
  const scheduled = _saveTimer;
  _saveTimer = null;
  _firstScheduledAt = 0;
  if (!_lastSnapshotFn) return;
  const callbacks = _saveCallbacks;
  _saveCallbacks = [];

  function report(result) {
    for (const callback of callbacks) {
      try { callback(result); } catch (_) { /* 回報失敗不可影響保存 */ }
    }
  }

  try {
    if (_writeBlockReason) throw new Error(`${_writeBlockReason}，已拒絕寫入`);
    const rawSnapshot = _lastSnapshotFn();
    if (!rawSnapshot) throw new Error('無法取得要保存的狀態快照');
    const snapshot = { ...rawSnapshot, schemaVersion: CURRENT_STATE_SCHEMA_VERSION };
    let diskResult;
    try {
      diskResult = readMigratedStateFile(STATE_FILE, { allowMissing: true });
    } catch (diskError) {
      if (diskError instanceof UnsupportedStateSchemaError) {
        blockWritesForFutureSchema(diskError);
        throw new Error(`${_writeBlockReason}，已拒絕寫入`);
      }
      // 只有確定是內容損毀才移動主檔；讀不到不代表檔案壞了。
      if (!(diskError instanceof SyntaxError || diskError instanceof StateSchemaError)) {
        throw new Error('暫時無法讀取狀態檔，未保存，也未覆寫原檔。請檢查磁碟及資料夾權限後再試。[STATE_SAVE_VERIFY_FAILED]');
      }
      const preserved = preserveCorruptFile(STATE_FILE);
      const retained = preserved ? `，原檔已保留為 ${path.basename(preserved)}` : '';
      const message = `寫入前發現 state.json 已損壞${retained}；目前狀態將重新保存。`;
      log.warn(`${message} (${diskError.message})`);
      if (_errorReporter) _errorReporter({ type: 'warning', area: '狀態恢復', message });
    }
    if (diskResult) {
      if (diskResult.migrated) {
        try {
          preservePreMigrationFile(STATE_FILE, diskResult.fromVersion);
        } catch (migrationError) {
          blockWritesForMigrationFailure(migrationPersistenceError(STATE_FILE, migrationError));
          throw new Error(`${_writeBlockReason}，已拒絕寫入`);
        }
      }
      const diskSavedAt = Number(diskResult.state.savedAt) || 0;
      if (diskSavedAt > _lastKnownSavedAt) {
        const now = Date.now();
        if (_conflict && _conflict.savedAt === diskSavedAt && now - _conflict.firstSeenAt >= TAKEOVER_QUIET_MS) {
          // 對方已停止寫入：把對方最後狀態備份成 .conflict-* 再接管，不讓任何一邊的資料消失。
          const preserved = conflictBackupPathFor(STATE_FILE);
          try {
            fs.copyFileSync(STATE_FILE, preserved);
          } catch (_) {
            throw new Error('無法保留另一個伺服器的狀態備份，未覆寫原檔。請檢查磁碟空間及權限後再試。[STATE_SAVE_CONFLICT_BACKUP_FAILED]');
          }
          prunePreserved(STATE_FILE, 'conflict', preserved);
          _lastKnownSavedAt = diskSavedAt;
          _conflict = null;
          const message = `另一個伺服器已停止更新 state.json，本程序已接管保存；對方最後狀態備份為 ${path.basename(preserved)}。`;
          log.warn(message);
          if (_errorReporter) _errorReporter({ type: 'warning', area: '狀態保存', message });
        } else {
          if (!_conflict || _conflict.savedAt !== diskSavedAt) _conflict = { savedAt: diskSavedAt, firstSeenAt: now };
          throw new Error('偵測到另一個伺服器已更新 state.json，已拒絕用舊狀態覆寫（若對方已關閉，稍後會自動接管恢復保存）');
        }
      } else {
        _conflict = null;
      }
    }

    // 手動歌詞筆數保護：播放清單正在引用的歌詞永遠保留；只有「歷史但不在目前清單」
    // 的記憶維持 200 筆上限。否則 2000 首歌單中第 201 首之後的手動歌詞會在存檔時靜默消失。
    if (snapshot.manualLyrics) {
      const entries = Object.entries(snapshot.manualLyrics);
      const activeIds = new Set((Array.isArray(snapshot.playlist) ? snapshot.playlist : [])
        .map((track) => track?.id == null ? null : String(track.id)).filter(Boolean));
      const active = [];
      const history = [];
      for (const entry of entries) {
        (activeIds.has(String(entry[0])) ? active : history).push(entry);
      }
      if (history.length > MAX_MANUAL_LYRICS_ENTRIES) {
        history.sort((a, b) => (b[1].timestamp || 0) - (a[1].timestamp || 0));
      }
      snapshot.manualLyrics = Object.fromEntries([...active, ...history.slice(0, MAX_MANUAL_LYRICS_ENTRIES)]);
    }

    const serialized = JSON.stringify(snapshot);
    saveWithBackup(STATE_FILE, serialized, { backupFile: STATE_BACKUP_FILE });
    _lastKnownSavedAt = Number(snapshot.savedAt) || Date.now();
    try {
      if (!fs.existsSync(STATE_BACKUP_FILE)) atomicWrite(STATE_BACKUP_FILE, serialized);
    } catch (backupError) {
      log.warn(`狀態已保存，但安全備份更新失敗: ${backupError.message}`);
      if (_errorReporter) _errorReporter({ area: '狀態備份', message: '狀態已保存，但安全備份更新失敗；請檢查磁碟空間或資料夾權限。' });
    }
    // The pending debounce was already fulfilled by this successful flush.
    if (scheduled) clearTimeout(scheduled);
    report({ ok: true, savedAt: _lastKnownSavedAt });
  } catch (err) {
    log.warn(`狀態寫入失敗: ${err.message}`);
    if (_errorReporter) _errorReporter({ area: '狀態保存', message: err.message });
    report({ ok: false, error: err.message });
  }
}

// 程式結束前把待寫入的狀態落地
require('../utils/exit-hooks').onExit(() => {
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    try { saveNow(); } catch (e) { /* 靜默 */ }
  }
});

function setErrorReporter(fn) { _errorReporter = typeof fn === 'function' ? fn : null; }
function consumeStartupAlert() {
  const alert = _startupAlert;
  _startupAlert = null;
  return alert;
}
module.exports = {
  loadState,
  scheduleSave,
  saveNow,
  setErrorReporter,
  consumeStartupAlert,
  preserveCorruptFile,
  preservePreMigrationFile,
  STATE_FILE,
  STATE_BACKUP_FILE,
  CURRENT_STATE_SCHEMA_VERSION,
  SAVE_DEBOUNCE_MS,
  SAVE_MAX_WAIT_MS,
  saveDelayMs,
};
