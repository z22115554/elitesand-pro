'use strict';

/**
 * One file holds the YouTube session: <accountDir>/session.dat.
 *
 * Protection, strongest available first:
 *  - 'os-encrypted'   an injected encrypt/decrypt pair (Electron safeStorage,
 *                     i.e. DPAPI on Windows / Keychain on macOS). The pair may
 *                     be synchronous or return promises, so the shell can
 *                     bridge it from the main process over IPC.
 *  - 'user-only-file' no encryptor: plain JSON in a file only the current
 *                     user can read. POSIX: dir 0700 + file 0600, verified
 *                     on every load. Windows: only when the folder is inside
 *                     the user's profile (%USERPROFILE%), whose inherited ACL
 *                     is the user, SYSTEM and Administrators.
 *  - 'memory-only'    Windows without encryptor and a data folder outside the
 *                     profile (e.g. a portable copy on another drive): we
 *                     refuse to write the cookies to disk at all.
 *
 * Load never deletes an unreadable file; save overwrites it.
 */

const fs = require('fs');
const path = require('path');
const { atomicWriteRaw } = require('../atomic-store-file');
const { filterCookies, isYouTubeCookieDomain } = require('./cookies');

const SESSION_FILE = 'session.dat';
const FORMAT = 'elitesand-youtube-session';
const VERSION = 1;
const MAX_FILE_BYTES = 1024 * 1024;

function isInside(child, parent, pathApi) {
  if (!child || !parent) return false;
  const relative = pathApi.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !pathApi.isAbsolute(relative);
}

function createSessionStore({
  accountDir,
  encrypt = null,
  decrypt = null,
  cookieDomainFilter = isYouTubeCookieDomain,
  platform = process.platform,
  env = process.env,
  fsImpl = fs,
} = {}) {
  if (!accountDir) throw new TypeError('accountDir is required');
  const file = path.join(accountDir, SESSION_FILE);
  const hasCrypto = typeof encrypt === 'function' && typeof decrypt === 'function';

  function protection() {
    if (hasCrypto) return 'os-encrypted';
    if (platform !== 'win32') return 'user-only-file';
    const profile = env.USERPROFILE;
    const inside = typeof profile === 'string' && path.win32.isAbsolute(profile)
      && isInside(path.win32.resolve(accountDir).toLowerCase(), path.win32.resolve(profile).toLowerCase(), path.win32);
    return inside ? 'user-only-file' : 'memory-only';
  }

  function ensurePrivateDir() {
    fsImpl.mkdirSync(accountDir, { recursive: true, mode: 0o700 });
    const stat = fsImpl.lstatSync(accountDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Object.assign(new Error('account folder is not a plain directory'), { code: 'storage-insecure' });
    if (platform !== 'win32') {
      fsImpl.chmodSync(accountDir, 0o700);
      const after = fsImpl.statSync(accountDir);
      if ((after.mode & 0o077) !== 0) throw Object.assign(new Error('account folder is shared'), { code: 'storage-insecure' });
      if (typeof process.getuid === 'function' && after.uid !== process.getuid()) {
        throw Object.assign(new Error('account folder has another owner'), { code: 'storage-insecure' });
      }
    }
  }

  function insecureOnDisk(stat) {
    if (platform === 'win32') return false;
    if ((stat.mode & 0o077) !== 0) return true;
    return typeof process.getuid === 'function' && stat.uid !== process.getuid();
  }

  /**
   * @returns {Promise<{state:'none'|'signed-in'|'locked'|'insecure'|'unreadable', cookies?:object[], savedAt?:number, protection:string}>}
   */
  async function load() {
    const mode = protection();
    let stat;
    try { stat = fsImpl.lstatSync(file); } catch (_) { return { state: 'none', protection: mode }; }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE_BYTES) return { state: 'unreadable', protection: mode };
    if (insecureOnDisk(stat)) return { state: 'insecure', protection: mode };
    let envelope;
    try { envelope = JSON.parse(fsImpl.readFileSync(file, 'utf8')); } catch (_) { return { state: 'unreadable', protection: mode }; }
    if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION) return { state: 'unreadable', protection: mode };

    let body;
    if (envelope.protection === 'os-encrypted') {
      if (!hasCrypto || typeof envelope.payload !== 'string') return { state: 'locked', protection: mode };
      try {
        const plain = await decrypt(Buffer.from(envelope.payload, 'base64'));
        body = JSON.parse(Buffer.isBuffer(plain) ? plain.toString('utf8') : String(plain));
      } catch (_) {
        return { state: 'locked', protection: mode };
      }
    } else if (envelope.protection === 'user-only-file') {
      body = envelope.payload;
    } else {
      return { state: 'unreadable', protection: mode };
    }
    if (!body || !Array.isArray(body.cookies)) return { state: 'unreadable', protection: mode };
    const cookies = filterCookies(body.cookies, cookieDomainFilter);
    if (!cookies.length) return { state: 'unreadable', protection: mode };
    return {
      state: 'signed-in',
      cookies,
      savedAt: Number(body.savedAt) || 0,
      protection: mode,
      // A plain file found after an encryptor became available is rewritten
      // encrypted by the caller (save()).
      needsUpgrade: hasCrypto && envelope.protection !== 'os-encrypted',
    };
  }

  /** @returns {Promise<{ok:boolean, protection:string, code?:string}>} */
  async function save(cookies, { savedAt = Date.now() } = {}) {
    const mode = protection();
    const clean = filterCookies(cookies, cookieDomainFilter);
    if (mode === 'memory-only') {
      // Never leave an older copy behind when we decline to write.
      remove();
      return { ok: true, protection: mode };
    }
    try {
      ensurePrivateDir();
      const body = JSON.stringify({ cookies: clean, savedAt });
      let envelope;
      if (mode === 'os-encrypted') {
        const sealed = await encrypt(body);
        const bytes = Buffer.isBuffer(sealed) ? sealed : (sealed instanceof Uint8Array ? Buffer.from(sealed) : null);
        if (!bytes || !bytes.length) throw Object.assign(new Error('encryptor returned nothing'), { code: 'storage-failed' });
        envelope = { format: FORMAT, version: VERSION, protection: mode, payload: bytes.toString('base64') };
      } else {
        envelope = { format: FORMAT, version: VERSION, protection: mode, payload: JSON.parse(body) };
      }
      atomicWriteRaw(file, `${JSON.stringify(envelope)}\n`, { mode: 0o600 });
      if (platform !== 'win32' && insecureOnDisk(fsImpl.statSync(file))) {
        remove();
        return { ok: false, protection: mode, code: 'storage-insecure' };
      }
      return { ok: true, protection: mode };
    } catch (error) {
      return { ok: false, protection: mode, code: error && error.code === 'storage-insecure' ? 'storage-insecure' : 'storage-failed' };
    }
  }

  /** Delete the session file. @returns {boolean} true when it is gone. */
  function remove() {
    try { fsImpl.unlinkSync(file); } catch (_) { /* not there */ }
    try { return !fsImpl.existsSync(file); } catch (_) { return false; }
  }

  return { file, load, save, remove, protection, ensurePrivateDir };
}

module.exports = { createSessionStore, SESSION_FILE };
