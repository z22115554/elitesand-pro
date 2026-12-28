'use strict';

const fs = require('fs');
const path = require('path');
const { checkPrivateRoot } = require('./ai-storage-acl');
const { writeJsonDurable, writeBytesDurable, createJsonDurable, readJson } = require('./ai-storage-files');

const COMPONENTS = ['ai-runtime', 'ai-models', 'align-runtime', 'section-runtime'];
const CONFIG = 'ai-storage.json';
// A failed automatic selection is remembered so it is not retried (and no new
// folder is created) on every launch. "變更位置" in settings still works.
const AUTO_RECORD = 'ai-storage-auto.json';
const ROOT_MARKER = '.elitesand-ai-root.json';
const FOLDER_PREFIX = 'Elitesand-Pro-AI-';
// A check that could not decide (timeout, PowerShell blocked) is not a
// verdict: the automatic selection is retried on later starts, at most once
// per start, and after this many consecutive undecided starts it stops and
// the card offers 重新檢查 instead.
const MAX_TRANSIENT_ATTEMPTS = 3;
const crypto = require('crypto');
// For the uninstaller (electron/installer.nsh), which cannot parse JSON: every
// AI folder this app created outside the profile, one absolute path per line,
// UTF-16LE with a byte-order mark (read with FileReadUTF16LE; paths often
// contain Chinese characters). The uninstaller still validates every line.
const FOLDER_LIST = 'ai-storage-folders.txt';
const JOURNAL = 'ai-storage-journal.json';
// Every AI-storage bookkeeping file in the data folder. Fixed names; the
// uninstaller deletes exactly these (after the user answers Yes) and nothing
// else in data\ (tested against electron/installer.nsh).
const BOOKKEEPING = Object.freeze({
  config: 'ai-storage.json', auto: 'ai-storage-auto.json', journal: JOURNAL, folders: FOLDER_LIST,
  snapshots: 'ai-storage-snapshots.json', pending: 'ai-storage-pending.json',
  result: 'ai-storage-result.json', restart: 'ai-storage-restart.json',
});

function aiFolders(dataDir, { fsImpl = fs, pathImpl = path } = {}) {
  const { config } = readConfig(dataDir, { fsImpl, pathImpl });
  const journal = readJson(pathImpl.join(dataDir, JOURNAL), fsImpl);
  const out = [];
  for (const dir of [config?.directory, config?.backup, ...knownFolders(config), journal?.destination]) {
    if (typeof dir !== 'string' || !pathImpl.isAbsolute(dir) || sameDir(dir, dataDir, pathImpl)) continue;
    const normalized = pathImpl.normalize(dir);
    if (!pathImpl.basename(normalized).startsWith(FOLDER_PREFIX)) continue;
    if (!out.some(item => sameDir(item, normalized, pathImpl))) out.push(normalized);
  }
  return out;
}

function folderListBytes(folders) {
  return Buffer.from('\uFEFF' + folders.map(dir => dir + '\r\n').join(''), 'utf16le');
}

// Called whenever the location or the other-copy record changes, and at
// start-up (only rewritten when the content differs).
function syncFolderList(dataDir, { fsImpl = fs, pathImpl = path } = {}) {
  try {
    const bytes = folderListBytes(aiFolders(dataDir, { fsImpl, pathImpl }));
    const file = pathImpl.join(dataDir, FOLDER_LIST);
    let current = null;
    try { current = fsImpl.readFileSync(file); } catch (_) { /* missing */ }
    if (current && Buffer.isBuffer(current) && current.equals(bytes)) return false;
    writeBytesDurable(file, bytes, fsImpl);
    return true;
  } catch (_) { return false; /* the uninstaller then only handles the default location */ }
}
const newFolderName = (randomBytes = crypto.randomBytes) => FOLDER_PREFIX + randomBytes(6).toString('hex');

function sameDir(a, b, pathImpl = path) {
  return pathImpl.normalize(a).toLowerCase() === pathImpl.normalize(b).toLowerCase();
}

function readConfig(dataDir, { fsImpl = fs, pathImpl = path, failOnReadError = false } = {}) {
  const file = pathImpl.join(dataDir, CONFIG);
  if (!failOnReadError && !fsImpl.existsSync(file)) return { exists: false, config: null };
  let raw;
  try { raw = fsImpl.readFileSync(file, 'utf8'); }
  catch (error) {
    if (!failOnReadError) return { exists: true, config: null };
    if (error?.code === 'ENOENT') return { exists: false, config: null };
    throw error;
  }
  let config;
  try { config = JSON.parse(raw); } catch (_) { /* Keep existing invalid-config recovery. */ }
  if (!config || typeof config.directory !== 'string' || !pathImpl.isAbsolute(config.directory)) return { exists: true, config: null };
  return { exists: true, config: { ...config, directory: pathImpl.normalize(config.directory) } };
}

function knownFolders(config) {
  return Array.isArray(config?.known) ? config.known.filter(item => typeof item === 'string') : [];
}

function withKnown(config, ...directories) {
  const list = knownFolders(config);
  for (const directory of directories) {
    if (directory && !list.some(item => item.toLowerCase() === directory.toLowerCase())) list.push(directory);
  }
  return list;
}

// Delete only a folder this call created, and only while it is still empty
// (rmdir is not recursive, so a non-empty folder is left untouched).
function discardCreated(directory, fsImpl) {
  try { fsImpl.rmdirSync(directory); return true; } catch (_) { return false; }
}

// Create Elitesand-Pro-AI-<random> inside parent. The folder check creates
// it together with its private ACL in one call (see ai-storage-acl.js).
// Returns { directory } or { verdict } on failure; never leaves an empty
// folder of ours behind, and never touches a folder that already existed.
async function createPrivateFolder(parent, { fsImpl = fs, pathImpl = path, checkRoot = checkPrivateRoot, randomBytes } = {}) {
  if (!fsImpl.existsSync(parent)) return { verdict: { state: 'missing', reason: 'folder' } };
  const directory = pathImpl.join(parent, newFolderName(randomBytes));
  let verdict;
  try { verdict = await checkRoot(directory, { create: true }); }
  catch (_) { verdict = { state: 'transient', reason: 'no-verdict' }; }
  if (verdict.state !== 'ok') {
    if (verdict.reason !== 'exists') discardCreated(directory, fsImpl);
    return { verdict };
  }
  // The real check creates the folder; only a test double can answer "ok"
  // for a folder that does not exist yet.
  if (!fsImpl.existsSync(directory)) { try { fsImpl.mkdirSync(directory); } catch (_) { return { verdict: { state: 'transient', reason: 'no-verdict' } }; } }
  try { fsImpl.writeFileSync(pathImpl.join(directory, ROOT_MARKER), JSON.stringify({ app: 'Elitesand Pro', created: new Date().toISOString() }), { flag: 'wx' }); }
  catch (_) { /* the marker only helps finding the folder again */ }
  return { directory, verdict };
}

// Decide where AI components live for this app start. Called once per start
// (the result is cached by the shell; a server crash-restart reuses it).
// Never moves existing components and never silently switches roots.
async function resolveAiStorage(dataDir, {
  platform = process.platform, isPackaged = false, executablePath = '',
  fsImpl = fs, pathImpl = path, checkRoot = checkPrivateRoot, now = () => new Date().toISOString(),
} = {}) {
  const legacy = { directory: dataDir, mode: 'app-data' };
  // macOS, dev mode and non-packaged runs: exactly the previous behaviour.
  if (!isPackaged || platform !== 'win32') return legacy;
  const configFile = pathImpl.join(dataDir, CONFIG);
  const saved = readConfig(dataDir, { fsImpl, pathImpl });
  if (saved.exists) {
    if (!saved.config) return { ...legacy, mode: 'unsafe-configured', issue: 'unsafe', reason: 'config', configured: null };
    const directory = saved.config.directory;
    if (sameDir(directory, dataDir, pathImpl)) return { directory: dataDir, mode: 'configured' };
    const verdict = await checkRoot(directory);
    if (verdict.state === 'ok') return { directory, mode: 'configured' };
    // Keep the configuration untouched: nothing is deleted or forgotten, and a
    // later recheck can restore it. The server only ever receives a verified
    // directory, so AI work uses the private profile folder meanwhile.
    return { ...legacy, mode: 'unsafe-configured', issue: verdict.state, reason: verdict.reason, configured: directory };
  }
  const autoFile = pathImpl.join(dataDir, AUTO_RECORD);
  const auto = readJson(autoFile, fsImpl);
  if (auto && auto.failed === true) return { ...legacy, mode: 'install-drive-unavailable', reason: String(auto.reason || '') };
  const undecided = Number.isInteger(auto?.transient) ? auto.transient : 0;
  if (undecided >= MAX_TRANSIENT_ATTEMPTS) return { ...legacy, mode: 'install-drive-unchecked', issue: 'transient', reason: String(auto.reason || '') };
  // Existing users keep everything where it is.
  if (COMPONENTS.some(name => fsImpl.existsSync(pathImpl.join(dataDir, name)))) return legacy;
  if (!executablePath || !pathImpl.isAbsolute(executablePath)) return legacy;
  const installRoot = pathImpl.dirname(executablePath);
  // Keep system-drive installs in the private user directory.
  if (pathImpl.parse(installRoot).root.toLowerCase() === pathImpl.parse(dataDir).root.toLowerCase()) return legacy;
  // Never select a network share automatically for executable runtimes.
  if (!/^[a-z]:$/i.test(pathImpl.parse(installRoot).root.replace(/[\\/]+$/, ''))) return legacy;
  return selectOnInstallDrive(dataDir, installRoot, { fsImpl, pathImpl, checkRoot, now, undecided });
}

async function selectOnInstallDrive(dataDir, installRoot, { fsImpl, pathImpl, checkRoot, now, undecided = 0 }) {
  const legacy = { directory: dataDir, mode: 'app-data' };
  const configFile = pathImpl.join(dataDir, CONFIG);
  const autoFile = pathImpl.join(dataDir, AUTO_RECORD);
  const created = await createPrivateFolder(pathImpl.dirname(installRoot), { fsImpl, pathImpl, checkRoot });
  if (!created.directory) {
    const transient = created.verdict.state === 'transient';
    const count = transient ? undecided + 1 : 0;
    try {
      // Only a definite verdict is remembered as final; an undecided check
      // only counts towards MAX_TRANSIENT_ATTEMPTS.
      writeJsonDurable(autoFile, transient
        ? { transient: count, reason: created.verdict.reason, at: now() }
        : { failed: true, reason: created.verdict.reason, state: created.verdict.state, at: now() }, fsImpl);
    } catch (_) { /* worst case: one more attempt on the next start */ }
    if (transient) return { ...legacy, mode: count >= MAX_TRANSIENT_ATTEMPTS ? 'install-drive-unchecked' : 'install-drive-unavailable', issue: 'transient', reason: created.verdict.reason };
    return { ...legacy, mode: 'install-drive-unavailable', reason: created.verdict.reason };
  }
  try { fsImpl.unlinkSync(autoFile); } catch (_) { /* no record */ }
  try {
    // Exclusive creation: another startup may have chosen a location already.
    createJsonDurable(configFile, { directory: created.directory, backup: null, known: [created.directory] }, fsImpl);
    syncFolderList(dataDir, { fsImpl, pathImpl });
    return { directory: created.directory, mode: 'install-drive' };
  } catch (_) {
    try { fsImpl.unlinkSync(pathImpl.join(created.directory, ROOT_MARKER)); } catch (__) { /* best effort */ }
    discardCreated(created.directory, fsImpl);
    const other = readConfig(dataDir, { fsImpl, pathImpl });
    if (other.config) {
      if (sameDir(other.config.directory, dataDir, pathImpl)) return { directory: dataDir, mode: 'configured' };
      const verdict = await checkRoot(other.config.directory);
      if (verdict.state === 'ok') return { directory: other.config.directory, mode: 'configured' };
      return { ...legacy, mode: 'unsafe-configured', issue: verdict.state, reason: verdict.reason, configured: other.config.directory };
    }
    return { ...legacy, mode: 'install-drive-unavailable', reason: 'config-write' };
  }
}

// ── Recovery for a configured folder that could not be used ──────────────
// These only change ai-storage.json. They never delete or move component
// files; the previous location stays recorded so it can be switched back to.

function recheckConfigured(dataDir, { fsImpl = fs, pathImpl = path, checkRoot = checkPrivateRoot } = {}) {
  const { config } = readConfig(dataDir, { fsImpl, pathImpl });
  if (!config) return Promise.resolve({ state: 'unsafe', reason: 'config' });
  if (sameDir(config.directory, dataDir, pathImpl)) return Promise.resolve({ state: 'ok', reason: 'default' });
  return checkRoot(config.directory);
}

function switchTo(dataDir, next, { fsImpl = fs, pathImpl = path, failOnReadError = false } = {}) {
  const { config } = readConfig(dataDir, { fsImpl, pathImpl, failOnReadError });
  const previous = config?.directory || null;
  if (previous && sameDir(previous, next, pathImpl)) return config;
  let backup = config?.backup || null;
  // The location being left becomes the recorded other copy when there is
  // none yet, or when switching back to the recorded one (a swap).
  if (!backup || sameDir(backup, next, pathImpl)) backup = previous && !sameDir(previous, next, pathImpl) ? previous : null;
  const value = {
    directory: next, backup, backupDigest: null,
    known: withKnown(config, previous, config?.backup, sameDir(next, dataDir, pathImpl) ? null : next),
  };
  writeJsonDurable(pathImpl.join(dataDir, CONFIG), value, fsImpl);
  syncFolderList(dataDir, { fsImpl, pathImpl });
  return value;
}

function useDefaultLocation(dataDir, options = {}) {
  // "Use default" promises that the previous location can be used again.
  // A transient read failure isn't proof that there is nothing to remember.
  return switchTo(dataDir, dataDir, { ...options, failOnReadError: true });
}

// "另選位置" while the configured folder is unusable: either an existing
// AI folder of ours (for example an external drive that came back with a
// different letter), or a parent in which a new private folder is created.
async function chooseLocation(dataDir, picked, { installRoot = '', fsImpl = fs, pathImpl = path, checkRoot = checkPrivateRoot } = {}) {
  if (typeof picked !== 'string' || !pathImpl.isAbsolute(picked)) return { ok: false, code: 'INVALID_LOCATION' };
  const target = pathImpl.normalize(picked);
  const inside = (parent, child) => {
    const relative = pathImpl.relative(parent.toLowerCase(), child.toLowerCase());
    return relative === '' || (!relative.startsWith('..') && !pathImpl.isAbsolute(relative));
  };
  if (inside(dataDir, target) || (installRoot && inside(installRoot, target))) return { ok: false, code: 'LOCATION_INSIDE_APP' };
  const { config } = readConfig(dataDir, { fsImpl, pathImpl });
  const known = knownFolders(config).some(item => sameDir(item, target, pathImpl));
  const ours = known || (pathImpl.basename(target).startsWith(FOLDER_PREFIX) && fsImpl.existsSync(pathImpl.join(target, ROOT_MARKER)));
  if (ours) {
    const verdict = await checkRoot(target);
    if (verdict.state !== 'ok') return { ok: false, code: 'LOCATION_NOT_PRIVATE', verdict };
    return { ok: true, config: switchTo(dataDir, target, { fsImpl, pathImpl }), directory: target, reused: true };
  }
  const created = await createPrivateFolder(target, { fsImpl, pathImpl, checkRoot });
  if (!created.directory) return { ok: false, code: created.verdict.state === 'missing' ? 'LOCATION_MISSING' : 'LOCATION_NOT_PRIVATE', verdict: created.verdict };
  return { ok: true, config: switchTo(dataDir, created.directory, { fsImpl, pathImpl }), directory: created.directory, reused: false };
}

// 重新檢查 for 'install-drive-unchecked': try the automatic selection again
// now. Never when the default location already holds components (that would
// mean downloading everything again); then only the record is cleared.
async function retryAutoSelection(dataDir, { executablePath, fsImpl = fs, pathImpl = path, checkRoot = checkPrivateRoot, now = () => new Date().toISOString() } = {}) {
  const autoFile = pathImpl.join(dataDir, AUTO_RECORD);
  if (readConfig(dataDir, { fsImpl, pathImpl }).exists) return { ok: false, code: 'INVALID' };
  if (COMPONENTS.some(name => fsImpl.existsSync(pathImpl.join(dataDir, name)))) {
    try { fsImpl.unlinkSync(autoFile); } catch (_) { /* none */ }
    return { ok: true, mode: 'app-data' };
  }
  const result = await selectOnInstallDrive(dataDir, pathImpl.dirname(executablePath), { fsImpl, pathImpl, checkRoot, now, undecided: 0 });
  return { ok: result.mode === 'install-drive' || result.mode === 'configured', ...result };
}

module.exports = {
  syncFolderList, aiFolders, folderListBytes, FOLDER_LIST, JOURNAL, BOOKKEEPING,
  resolveAiStorage, retryAutoSelection, MAX_TRANSIENT_ATTEMPTS, recheckConfigured, useDefaultLocation, chooseLocation, createPrivateFolder, readConfig, knownFolders, withKnown,
  COMPONENTS, CONFIG, AUTO_RECORD, ROOT_MARKER, FOLDER_PREFIX,
};
