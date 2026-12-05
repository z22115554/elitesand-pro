'use strict';

/**
 * A Netscape cookies.txt for exactly one yt-dlp invocation.
 *
 * - Lives in <accountDir>/run/<random>/cookies.txt (dir 0700, file 0600), so
 *   it inherits the account folder's protection and is never in the shared
 *   temp folder, the logs folder or anything a diagnostic export reads.
 * - Only the path goes on the yt-dlp command line, never a cookie value.
 * - Deleted in `finally` after the run; also on process exit (exit hook) and,
 *   for hard kills, by sweepStale() on the next start.
 * - yt-dlp rewrites the file when it exits; refreshed youtube.com cookies are
 *   read back and handed to `onRefreshed` (all other domains are dropped).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeRemove } = require('../../utils/safe-remove');
const { onExit } = require('../../utils/exit-hooks');
const { toNetscape, parseNetscape, isYouTubeCookieDomain } = require('./cookies');

const RUN_DIR = 'run';
const COOKIE_FILE = 'cookies.txt';
const MAX_READBACK_BYTES = 1024 * 1024;

const liveDirs = new Set();
let exitHookInstalled = false;
function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  onExit(() => { for (const dir of liveDirs) safeRemove(dir); liveDirs.clear(); });
}

function runRoot(accountDir) {
  return path.join(accountDir, RUN_DIR);
}

/** Remove every leftover per-run folder (call at start-up, when nothing runs). */
function sweepStale(accountDir) {
  const root = runRoot(accountDir);
  let names = [];
  try { names = fs.readdirSync(root); } catch (_) { return; }
  for (const name of names) {
    const dir = path.join(root, name);
    if (!liveDirs.has(dir)) safeRemove(dir);
  }
}

function readBack(file, domainFilter) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > MAX_READBACK_BYTES) return null;
    const text = fs.readFileSync(file, 'utf8');
    if (!/^# (?:Netscape )?HTTP Cookie File/m.test(text)) return null;
    return parseNetscape(text, domainFilter);
  } catch (_) {
    return null;
  }
}

/**
 * @param {object} options
 * @param {string} options.accountDir
 * @param {object[]} options.cookies          session cookies to write
 * @param {(args:string[]) => Promise<any>} options.run  runs yt-dlp with the args
 * @param {(cookies:object[]) => any} [options.onRefreshed]
 * @returns {Promise<any>} whatever `run` returns; `run`'s own error is rethrown
 */
async function withCookieFile({ accountDir, cookies, run, onRefreshed = null, domainFilter = isYouTubeCookieDomain, platform = process.platform }) {
  installExitHook();
  const root = runRoot(accountDir);
  const dir = path.join(root, crypto.randomBytes(12).toString('hex'));
  const file = path.join(dir, COOKIE_FILE);
  try {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    fs.mkdirSync(dir, { mode: 0o700 });
    liveDirs.add(dir);
    if (platform !== 'win32') { fs.chmodSync(root, 0o700); fs.chmodSync(dir, 0o700); }
    fs.writeFileSync(file, toNetscape(cookies), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  } catch (_) {
    // Could not prepare a private file: run anonymously rather than fail.
    safeRemove(dir);
    liveDirs.delete(dir);
    return run([], { signedIn: false, code: 'storage-failed' });
  }
  try {
    return await run(['--cookies', file], { signedIn: true });
  } finally {
    const refreshed = readBack(file, domainFilter);
    safeRemove(dir);
    liveDirs.delete(dir);
    if (refreshed && refreshed.length && typeof onRefreshed === 'function') {
      try { await onRefreshed(refreshed); } catch (_) { /* never fail the caller's run */ }
    }
  }
}

module.exports = { withCookieFile, sweepStale, RUN_DIR, COOKIE_FILE };
