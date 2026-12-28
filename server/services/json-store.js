'use strict';

/**
 * 小型 JSON store 基座：schemaVersion、逐版遷移、原子寫入、last-good、
 * corrupt/pre-migration 保全與未來版本拒寫。
 *
 * 業務模組仍負責資料語義、淘汰與 debounce；這裡只統一磁碟可靠性。
 */

const fs = require('fs');
const path = require('path');
const { atomicWriteRaw, saveWithBackup } = require('./atomic-store-file');

class JsonStoreSchemaError extends Error {
  constructor(message, code = 'INVALID_JSON_STORE_SCHEMA') {
    super(message);
    this.name = 'JsonStoreSchemaError';
    this.code = code;
  }
}

class JsonStoreFutureSchemaError extends JsonStoreSchemaError {
  constructor(version, currentVersion) {
    super(`schemaVersion ${version} 高於目前支援的 ${currentVersion}`, 'JSON_STORE_SCHEMA_TOO_NEW');
    this.name = 'JsonStoreFutureSchemaError';
    this.version = version;
    this.currentVersion = currentVersion;
  }
}

class JsonStoreMigrationPersistError extends Error {
  constructor(candidate, cause) {
    super(`Failed to persist migrated JSON store ${path.basename(candidate)}: ${cause.message}`);
    this.name = 'JsonStoreMigrationPersistError';
    this.code = 'JSON_STORE_MIGRATION_PERSIST_FAILED';
    this.candidate = candidate;
    this.cause = cause;
  }
}

function versionOf(document) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) return 0;
  if (!Object.prototype.hasOwnProperty.call(document, 'schemaVersion')) return 0;
  if (!Number.isInteger(document.schemaVersion) || document.schemaVersion < 0) {
    throw new JsonStoreSchemaError('schemaVersion 必須是非負整數');
  }
  return document.schemaVersion;
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function diskErrorTag(error) {
  const code = error?.code;
  return typeof code === 'string' && /^E[A-Z0-9_]{1,30}$/.test(code) ? ` (${code})` : '';
}

function uniquePath(base) {
  let candidate = base;
  let suffix = 1;
  while (fs.existsSync(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

function atomicWrite(file, value, { pretty = false, mode } = {}) {
  const raw = JSON.stringify(value, null, pretty ? 2 : 0);
  atomicWriteRaw(file, raw, { mode });
}

function createJsonStore(options) {
  const {
    file,
    label = path.basename(file),
    schemaVersion = 1,
    migrations = new Map(),
    serialize = (value) => value,
    deserialize = (document) => document,
    validate = () => true,
    defaultValue = null,
    pretty = false,
    mode,
    retainPreviousBackup = true,
    logger,
    onError,
  } = options;
  if (!file) throw new Error('json-store 需要 file');

  const lastGoodFile = `${file}.last-good`;
  let writeBlockReason = null;

  function fallback() {
    const value = typeof defaultValue === 'function' ? defaultValue() : defaultValue;
    if (value === null || value === undefined) return value;
    return JSON.parse(JSON.stringify(value));
  }

  function report(message, type = 'warning') {
    logger?.warn?.(message);
    onError?.({ area: label, message, type });
  }

  function migrate(document) {
    const fromVersion = versionOf(document);
    if (fromVersion > schemaVersion) throw new JsonStoreFutureSchemaError(fromVersion, schemaVersion);
    let current = document;
    let version = fromVersion;
    while (version < schemaVersion) {
      const migration = migrations.get(version);
      if (typeof migration !== 'function') throw new JsonStoreSchemaError(`缺少 v${version}→v${version + 1} 遷移`);
      current = migration(current);
      const nextVersion = versionOf(current);
      if (nextVersion !== version + 1) throw new JsonStoreSchemaError(`v${version} 遷移沒有產生 v${version + 1}`);
      version = nextVersion;
    }
    if (!current || typeof current !== 'object' || Array.isArray(current) || validate(current) !== true) {
      throw new JsonStoreSchemaError('資料結構驗證失敗');
    }
    return { document: current, fromVersion, migrated: fromVersion !== version };
  }

  // 每類保全檔（corrupt/pre-migration）只保留最新幾份，避免反覆損毀/多次跨版遷移時無限累積。
  const MAX_PRESERVED_PER_KIND = 5;
  function prunePreserved(fileToPreserve, kind, destination) {
    try {
      const dir = path.dirname(fileToPreserve);
      const prefix = `${path.basename(fileToPreserve)}.${kind}`;
      const siblings = fs.readdirSync(dir).filter((name) => name.startsWith(prefix)).sort();
      // Reserve one of the existing slots for the original we just preserved.
      // A clock rollback or an older schema prefix may sort it before older backups.
      const excess = Math.max(0, siblings.length - MAX_PRESERVED_PER_KIND);
      const protectedName = path.basename(destination);
      for (const name of siblings.filter(name => name !== protectedName).slice(0, excess)) {
        try { fs.unlinkSync(path.join(dir, name)); } catch (_) { /* best effort */ }
      }
    } catch (_) { /* best effort */ }
  }

  function preserve(fileToPreserve, kind, fromVersion = null) {
    // A migration requires a real backup copy; let copyFileSync report if the source disappeared.
    if (kind !== 'pre-migration' && !fs.existsSync(fileToPreserve)) return null;
    const versionPart = fromVersion === null ? '' : `-v${fromVersion}`;
    const destination = uniquePath(`${fileToPreserve}.${kind}${versionPart}-${timestamp()}`);
    if (kind === 'pre-migration') fs.copyFileSync(fileToPreserve, destination, fs.constants.COPYFILE_EXCL);
    else fs.renameSync(fileToPreserve, destination);
    prunePreserved(fileToPreserve, kind, destination);
    return destination;
  }

  function readCandidate(candidate) {
    let raw;
    try { raw = fs.readFileSync(candidate, 'utf8'); } catch (error) {
      // existsSync() also returns false for some access errors. Only an actual
      // missing-file read should make recovery treat this generation as absent.
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    const result = migrate(JSON.parse(raw));
    if (result.migrated) {
      let preserved;
      try {
        preserved = preserve(candidate, 'pre-migration', result.fromVersion);
        atomicWrite(candidate, result.document, { pretty, mode });
      } catch (error) {
        throw new JsonStoreMigrationPersistError(candidate, error);
      }
      logger?.info?.(`${path.basename(candidate)} 已遷移至 schema v${schemaVersion}；原檔保留為 ${path.basename(preserved)}`);
    }
    return result.document;
  }

  function blockFuture(error, candidate) {
    writeBlockReason = `${path.basename(candidate)} 由較新版本建立（schemaVersion ${error.version}），目前只支援到 ${schemaVersion}`;
    report(`${writeBlockReason}；已保持原檔並停止寫入，請改用較新版本。`, 'error');
  }

  function recoverFromLastGood(reason) {
    try {
      const document = readCandidate(lastGoodFile);
      if (document === null) return fallback();
      try { atomicWrite(file, document, { pretty, mode }); } catch (error) {
        writeBlockReason = `${label} 備份可讀，但主檔無法恢復：${error.message}`;
        report(`${writeBlockReason}；已保留備份並停止寫入。`, 'error');
        return deserialize(document);
      }
      report(`${reason}，已從最近可用備份恢復。`);
      return deserialize(document);
    } catch (error) {
      if (error instanceof JsonStoreFutureSchemaError) {
        blockFuture(error, lastGoodFile);
        return fallback();
      }
      if (error instanceof JsonStoreMigrationPersistError) {
        writeBlockReason = error.message;
        report(`${writeBlockReason}; writes are disabled to preserve the original data.`, 'error');
        return fallback();
      }
      if (!(error instanceof SyntaxError) && !(error instanceof JsonStoreSchemaError)) {
        writeBlockReason = `${label} 備份暫時無法讀取${diskErrorTag(error)}`;
        report(`${writeBlockReason}；已停止寫入，請檢查磁碟或資料夾權限後重新啟動。`, 'error');
        return fallback();
      }
      let preserved = null;
      try { preserved = preserve(lastGoodFile, 'corrupt'); } catch (_) { /* 保留原位 */ }
      report(`${reason}，最近可用備份也無法載入${preserved ? `；已保留為 ${path.basename(preserved)}` : ''}。`, 'error');
      return fallback();
    }
  }

  function load() {
    writeBlockReason = null;
    try {
      const document = readCandidate(file);
      if (document === null) return recoverFromLastGood(`${label} 主檔不存在`);
      // Loading is read-only when a backup already exists. Never replace the
      // previous generation merely because the application restarted.
      try {
        if (!fs.statSync(lastGoodFile, { throwIfNoEntry: false })) atomicWrite(lastGoodFile, document, { pretty, mode });
      } catch (error) {
        report(`${label} 備份暫時無法寫入${diskErrorTag(error)}`);
      }
      return deserialize(document);
    } catch (error) {
      if (error instanceof JsonStoreFutureSchemaError) {
        blockFuture(error, file);
        return fallback();
      }
      if (error instanceof JsonStoreMigrationPersistError) {
        writeBlockReason = error.message;
        report(`${writeBlockReason}; writes are disabled to preserve the original data.`, 'error');
        return fallback();
      }
      if (!(error instanceof SyntaxError) && !(error instanceof JsonStoreSchemaError)) {
        writeBlockReason = `${label} 主檔暫時無法讀取${diskErrorTag(error)}`;
        report(`${writeBlockReason}；已保留原檔並停止寫入，請檢查磁碟或資料夾權限後重新啟動。`, 'error');
        return fallback();
      }
      let preserved = null;
      try { preserved = preserve(file, 'corrupt'); } catch (preserveError) {
        writeBlockReason = `${label} 無法安全保留損壞檔：${preserveError.message}`;
        report(`${writeBlockReason}；已停止寫入。`, 'error');
        return fallback();
      }
      return recoverFromLastGood(`${label} 無法載入${preserved ? `；原檔已保留為 ${path.basename(preserved)}` : ''}`);
    }
  }

  function save(value) {
    if (writeBlockReason) {
      report(`${writeBlockReason}；已拒絕寫入。`, 'error');
      return false;
    }
    try {
      const document = toDocument(value);
      saveWithBackup(file, JSON.stringify(document, null, pretty ? 2 : 0), {
        backupFile: lastGoodFile, retainPreviousBackup, mode,
      });
      return true;
    } catch (error) {
      report(`${label} 寫入失敗：${error.message}`, 'error');
      return false;
    }
  }

  function remove() {
    if (writeBlockReason) {
      report(`${writeBlockReason}；已拒絕刪除。`, 'error');
      return false;
    }
    try {
      // If the backup cannot be removed, keep the active file so the next
      // startup cannot restore an older value in its place.
      for (const candidate of [lastGoodFile, file]) {
        try { fs.unlinkSync(candidate); } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      return true;
    } catch (error) {
      report(`${label} 刪除失敗：${error.message}`, 'error');
      return false;
    }
  }

  /**
   * 只看不動：讀出主檔或備份檔現在的內容，不寫檔、不改名、不留遷移前副本，也不改變「拒寫」狀態。
   * 給需要先知道「磁碟上有什麼」再決定怎麼做的呼叫端用（例如登入資料的加密保存）。
   *
   * state：
   *  - ok        讀得出來，value 是 load() 會給的值，migrated 表示檔案還是舊格式
   *  - missing   沒有這個檔
   *  - invalid   檔案壞了或格式不對
   *  - future    較新版本寫的檔（load() 會拒寫的那種）
   *  - io-error  檔案在，但現在讀不到（權限、被鎖住）
   */
  function peek(which = 'main') {
    const candidate = which === 'last-good' ? lastGoodFile : file;
    let raw;
    try { raw = fs.readFileSync(candidate, 'utf8'); } catch (error) {
      return { state: error && error.code === 'ENOENT' ? 'missing' : 'io-error' };
    }
    try {
      const result = migrate(JSON.parse(raw));
      return { state: 'ok', value: deserialize(result.document), migrated: result.migrated };
    } catch (error) {
      if (error instanceof JsonStoreFutureSchemaError) return { state: 'future' };
      return { state: 'invalid' };
    }
  }

  /** save() 會寫進檔案的那份文件（含 schemaVersion）；資料不合格就丟錯，不碰磁碟。 */
  function toDocument(value) {
    let document = serialize(value);
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw new JsonStoreSchemaError('serialize 必須回傳物件');
    }
    document = { ...document, schemaVersion };
    if (validate(document) !== true) throw new JsonStoreSchemaError('寫入資料結構驗證失敗');
    return document;
  }

  /** toDocument 的反向：把一份文件（可以是舊版）變回 load() 會給的值；不碰磁碟。state 同 peek。 */
  function fromDocument(document) {
    try {
      const result = migrate(document);
      return { state: 'ok', value: deserialize(result.document), migrated: result.migrated };
    } catch (error) {
      if (error instanceof JsonStoreFutureSchemaError) return { state: 'future' };
      return { state: 'invalid' };
    }
  }

  return {
    file,
    lastGoodFile,
    load,
    save,
    remove,
    peek,
    toDocument,
    fromDocument,
    getStatus: () => ({ writeBlocked: !!writeBlockReason, reason: writeBlockReason, schemaVersion }),
  };
}

module.exports = {
  JsonStoreSchemaError,
  JsonStoreFutureSchemaError,
  JsonStoreMigrationPersistError,
  atomicWrite,
  createJsonStore,
  versionOf,
};
