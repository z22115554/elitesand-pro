'use strict';

/**
 * 登入資料的加密檔（例如 data/twitch-auth.sealed）。
 *
 * 檔案本身是一小份 JSON「信封」，裡面的 payload 才是登入資料，已經交給作業系統加密過
 * （Windows 是 DPAPI，只有同一個 Windows 使用者解得開）。信封上只有格式、用途、存檔時間，
 * 沒有任何登入資料的明文。
 *
 * 為什麼不直接放進原本的 .json：舊版程式會把看不懂的內容當成舊格式的登入資料讀進來，
 * 退回舊版時就會壞掉。換一個舊版完全不認識的檔名，舊版只會當作「沒登入」。
 *
 * 這個模組只管「一個加密檔怎麼讀、怎麼寫、怎麼刪」；什麼時候用哪一份、明文檔什麼時候可以刪，
 * 由 credential-vault.js 決定。
 *
 * 讀寫結果的 state：
 *  - ok       成功
 *  - missing  沒有這個檔（主檔和備份都沒有）
 *  - locked   檔案在，但打不開（別台電腦或別的使用者存的、檔案壞了、較新版本的格式）
 *  - retry    現在沒辦法知道：負責加解密的那一頭沒回話，或檔案暫時被鎖住；晚一點再試
 *  - failed   （只有寫入）這次沒存成
 *  - stale    （只有寫入）等加密的期間這份資料已經被換掉或清掉，所以沒有寫
 *
 * 不寫日誌、不把內容或錯誤訊息往外丟。
 */

const fs = require('fs');
const path = require('path');
const { saveWithBackup } = require('./atomic-store-file');
const { NO_REPLY } = require('./os-secure-storage');

const FORMAT = 'elitesand-sealed-credential';
const VERSION = 1;
const PROTECTION = 'os-encrypted';
const FILE_MODE = 0o600;

function createSealedCredentialFile({ file, purpose, now = Date.now } = {}) {
  if (!file || !purpose) throw new Error('sealed-credential-file 需要 file 與 purpose');
  const backupFile = `${file}.last-good`;
  const directory = path.dirname(file);
  const baseName = path.basename(file);

  function scan() {
    return fs.readdirSync(directory)
      .filter((name) => name === baseName || name.startsWith(`${baseName}.`))
      .map((name) => path.join(directory, name));
  }

  /** 這個加密檔名下的所有檔案（主檔、備份、寫到一半留下的暫存檔）。 */
  function listFiles() {
    try { return scan(); } catch (_) { return []; }
  }

  function exists() {
    return fs.existsSync(file) || fs.existsSync(backupFile);
  }

  async function readOne(candidate, storage) {
    let raw;
    try { raw = fs.readFileSync(candidate, 'utf8'); } catch (error) {
      return { state: error && error.code === 'ENOENT' ? 'missing' : 'retry' };
    }
    let envelope;
    try { envelope = JSON.parse(raw); } catch (_) { return { state: 'locked' }; }
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || envelope.format !== FORMAT
      || envelope.purpose !== purpose
      || envelope.protection !== PROTECTION
      || !Number.isInteger(envelope.version) || envelope.version < 1 || envelope.version > VERSION
      || typeof envelope.payload !== 'string' || !envelope.payload) {
      return { state: 'locked' };
    }
    let text;
    try { text = await storage.decrypt(Buffer.from(envelope.payload, 'base64')); } catch (error) {
      return { state: error && error.code === NO_REPLY ? 'retry' : 'locked' };
    }
    try {
      const inner = JSON.parse(text);
      // 用途也封在密文裡：把別的服務的加密檔改名過來不會被當成這個服務的登入。
      if (!inner || typeof inner !== 'object' || inner.purpose !== purpose
        || !inner.document || typeof inner.document !== 'object' || Array.isArray(inner.document)) {
        return { state: 'locked' };
      }
      return { state: 'ok', document: inner.document };
    } catch (_) {
      return { state: 'locked' };
    }
  }

  /** 讀主檔；主檔打不開才看備份（上一次存的那份）。 */
  async function read(storage) {
    const main = await readOne(file, storage);
    if (main.state === 'ok' || main.state === 'retry') return main;
    const backup = await readOne(backupFile, storage);
    if (backup.state === 'ok') return { state: 'ok', document: backup.document, fromBackup: true };
    if (backup.state === 'retry') return backup;
    if (main.state === 'missing' && backup.state === 'missing') return { state: 'missing' };
    return { state: 'locked' };
  }

  /**
   * 加密後寫檔，再讀回來解一次確認內容一樣；只有回 ok 才代表這份加密檔可以信任。
   *
   * stillWanted：加密要等另一頭回話，等的期間使用者可能已經重新登入或解除連結。
   * 回話後、真的寫檔前會再問一次；不要了就回 stale、不碰磁碟（否則會把剛刪掉的登入又寫回來）。
   */
  async function write(storage, document, { stillWanted = () => true } = {}) {
    const inner = JSON.stringify({ purpose, document });
    let sealed;
    try { sealed = await storage.encrypt(inner); } catch (error) {
      return { state: error && error.code === NO_REPLY ? 'retry' : 'failed' };
    }
    if (stillWanted() !== true) return { state: 'stale' };
    const raw = JSON.stringify({
      format: FORMAT,
      version: VERSION,
      purpose,
      protection: PROTECTION,
      savedAt: now(),
      payload: Buffer.from(sealed).toString('base64'),
    });
    try { saveWithBackup(file, raw, { backupFile, mode: FILE_MODE }); } catch (_) {
      return { state: 'failed' };
    }
    const check = await readOne(file, storage);
    if (check.state === 'ok' && JSON.stringify({ purpose, document: check.document }) === inner) return { state: 'ok' };
    return { state: check.state === 'retry' ? 'retry' : 'failed' };
  }

  /** 把主檔、備份、暫存檔全部刪掉；有任何一個刪不掉（或連資料夾都看不了）就回 false。 */
  function remove() {
    let candidates;
    try { candidates = scan(); } catch (error) {
      return !!error && error.code === 'ENOENT'; // 資料夾不存在＝本來就沒有檔案
    }
    let ok = true;
    for (const candidate of candidates) {
      try { fs.unlinkSync(candidate); } catch (error) {
        if (!error || error.code !== 'ENOENT') ok = false;
      }
    }
    return ok;
  }

  return { file, backupFile, purpose, exists, listFiles, read, write, remove };
}

module.exports = { createSealedCredentialFile, FORMAT, VERSION, PROTECTION };
