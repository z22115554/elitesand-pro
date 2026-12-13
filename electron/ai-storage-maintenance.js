'use strict';

// Moving, restoring, deleting and removing AI components (several GB) only
// happens at a cold start, before the server or any AI worker has files open,
// after a clean shutdown and after the user confirmed. Every operation keeps
// at least one verified copy; failures never leave the configuration
// half-switched.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { COMPONENTS, CONFIG, ROOT_MARKER, FOLDER_PREFIX, syncFolderList, JOURNAL, BOOKKEEPING } = require('./ai-storage');
const { checkPrivateRoot } = require('./ai-storage-acl');
const { writeJsonDurable, readJson, removeFile } = require('./ai-storage-files');
const { inspectDiskSpace } = require('../server/services/disk-space');

const GROUPS = Object.freeze({
  separation: ['ai-runtime', 'ai-models'], align: ['align-runtime'], section: ['section-runtime'],
});
const ACTIONS = ['move', 'restore', 'cleanup', 'discard', 'remove', 'purge'];
const RESTART_WINDOW_MS = 2 * 60 * 1000;
const configPath = root => path.join(root, CONFIG);
const pendingPath = root => path.join(root, BOOKKEEPING.pending);
const resultPath = root => path.join(root, BOOKKEEPING.result);
const journalPath = root => path.join(root, JOURNAL);
const restartPath = root => path.join(root, BOOKKEEPING.restart);
const snapshotPath = root => path.join(root, BOOKKEEPING.snapshots);
// Written into a copy before its files are deleted. If the deletion is
// interrupted (force-quit), the copy is known to be incomplete.
const TOMBSTONE = '.elitesand-deleting';
const normalize = p => path.resolve(p);
function same(a, b) {
  const x = normalize(a), y = normalize(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}
function inside(parent, child) {
  const relative = path.relative(normalize(parent), normalize(child));
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}
// User-facing failures carry a code; the panel and native dialogs translate
// it. Raw system messages are never shown as the main text.
function fail(code, detail = null, items = null) { return Object.assign(new Error(code), { code, detail, items }); }
function codeOf(error) {
  if (error && typeof error.code === 'string' && /^[A-Z_]+$/.test(error.code) && !/^E[A-Z]+$/.test(error.code)) return error.code;
  if (error?.code === 'ENOSPC') return 'DISK_FULL';
  if (['EACCES', 'EPERM', 'EBUSY'].includes(error?.code)) return 'ACCESS';
  if (error?.code === 'ENOENT') return 'MISSING';
  return 'IO';
}

function configuration(dataDir) { return readJson(configPath(dataDir)) || {}; }
function pending(dataDir) {
  const item = readJson(pendingPath(dataDir));
  return item && ACTIONS.includes(item.action) ? item : null;
}
function saveConfig(dataDir, next) {
  const saved = configuration(dataDir);
  const known = Array.isArray(saved.known) ? saved.known.slice() : [];
  for (const directory of [saved.directory, saved.backup, next.directory, next.backup]) {
    if (typeof directory === 'string' && !same(directory, dataDir) && !known.some(item => same(item, directory))) known.push(directory);
  }
  writeJsonDurable(configPath(dataDir), { backupDigest: null, ...next, known });
  syncFolderList(dataDir);
}

async function assertDirectory(directory) {
  let s;
  try { s = await fsp.lstat(directory); } catch (error) { throw fail(error.code === 'ENOENT' ? 'MISSING' : 'ACCESS', directory); }
  if (!s.isDirectory() || s.isSymbolicLink() || !same(await fsp.realpath(directory), directory)) throw fail('LINKED', directory);
}
async function hash(file, onBytes) {
  const h = crypto.createHash('sha256');
  for await (const bytes of fs.createReadStream(file)) { h.update(bytes); onBytes?.(bytes.length); }
  return h.digest('hex');
}
// Only the four component trees are traversed. No app state, songs, logs or
// arbitrary children of a chosen parent are ever copied or deleted.
// times: true records mtimeMs (rounded, as section-runtime does); 'ns' records
// the exact mtimeNs, used to notice a same-size rewrite within one millisecond.
// Without hashes, the folders of a level are listed side by side (same checks,
// same order): about 7 s instead of 23 s for a real install of ~80k files.
// With hashes, files stay one at a time.
async function manifest(root, names = COMPONENTS, { hashes = true, times = false, onBytes, checkStop } = {}) {
  await assertDirectory(root);
  const exact = times === 'ns';
  async function visit(relative, optional = false) {
    const absolute = path.join(root, relative);
    checkStop?.();
    let stat;
    try { stat = await fsp.lstat(absolute, exact ? { bigint: true } : undefined); }
    catch (e) { if (optional && e.code === 'ENOENT') return []; throw e; }
    if (stat.isSymbolicLink() || !same(await fsp.realpath(absolute), absolute)) throw fail('LINKED', root);
    if (stat.isDirectory()) {
      const children = (await fsp.readdir(absolute)).sort().map(name => path.join(relative, name));
      const parts = [];
      if (hashes) { for (const child of children) parts.push(await visit(child)); }
      else parts.push(...await Promise.all(children.map(child => visit(child))));
      return [{ relative, type: 'directory' }, ...parts.flat()];
    }
    if (stat.isFile()) {
      const time = exact ? { mtimeNs: String(stat.mtimeNs) } : times ? { mtimeMs: Math.round(stat.mtimeMs) } : {};
      return [{ relative, type: 'file', size: Number(stat.size), ...time, ...(hashes ? { sha256: await hash(absolute, onBytes) } : {}) }];
    }
    throw fail('LINKED', root);
  }
  // concat, not push(...list): a component can hold tens of thousands of entries.
  let entries = [];
  for (const name of names) entries = entries.concat(await visit(name, true));
  return entries;
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const digest = entries => crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
// A normal Python launch may generate or replace bytecode in __pycache__.
// Only generated .pyc files and their cache directories are disposable.
function generatedBytecode(entry) {
  const segments = entry.relative.split(path.sep);
  return segments.includes('__pycache__') && (entry.type === 'directory' || /\.pyc$/i.test(entry.relative));
}
function containsOriginalFiles(original, current) {
  const index = new Map(current.map(entry => [entry.relative, entry]));
  return original.every(entry => generatedBytecode(entry) || equal(entry, index.get(entry.relative)));
}
function bytes(entries) { return entries.reduce((sum, item) => sum + (item.size || 0), 0); }
function groupOf(relative) {
  const top = relative.split(path.sep)[0];
  return Object.keys(GROUPS).find(group => GROUPS[group].includes(top)) || null;
}
function groupsPresent(entries) { return [...new Set(entries.map(entry => groupOf(entry.relative)).filter(Boolean))].sort(); }

// Artefacts: the pieces that are downloaded separately. The separation group
// alone spans the Python runtime, the main model and the WebGPU model, so
// comparing groups is not enough to know whether deleting one copy would
// lose something that exists only there.
const PRIMARY_MODEL = 'vocals_mel_band_roformer.ckpt';
const MODEL_SUPPORT = /^(vocals_mel_band_roformer\.|download_checks\.json)/i;
function artefactOf(relative) {
  const parts = relative.split(path.sep);
  // The practice pitch add-on (torchcrepe) is installed separately into the
  // separation runtime's site-packages; it is its own piece.
  if (parts[0] === 'ai-runtime') {
    const site = parts.findIndex(part => part.toLowerCase() === 'site-packages');
    if (site > 0 && /^torchcrepe($|-)/i.test(parts[site + 1] || '')) return 'ai-runtime/practice-pitch';
    return 'ai-runtime';
  }
  if (parts[0] !== 'ai-models') return COMPONENTS.includes(parts[0]) ? parts[0] : null;
  if (parts.length < 2) return null;
  if (parts[1] === 'webgpu') return 'ai-models/webgpu';
  if (parts.length === 2 && parts[1] === PRIMARY_MODEL) return 'ai-models/primary';
  // Support files are regenerated on demand; partial downloads are not an artefact.
  if (parts.length === 2 && (MODEL_SUPPORT.test(parts[1]) || /\.(part|tmp|download)$/i.test(parts[1]))) return null;
  return `ai-models/${parts[1]}`;
}
// Is this one of the keys artefactOf() hands out? The practice pitch key is
// derived from a file deep inside site-packages, so it does not map back to
// itself as a path: checking only artefactOf(key) === key dropped it, and a
// queued "keep the copy in use" then refused because the other copy seemed to
// hold something the kept one did not.
function isArtefactKey(key) {
  if (typeof key !== 'string') return false;
  if (key === 'ai-runtime/practice-pitch') return true;
  return artefactOf(key.split('/').join(path.sep)) === key;
}
function artefactsOf(entries) {
  return [...new Set(entries.filter(entry => entry.type === 'file' && !generatedBytecode(entry)).map(entry => artefactOf(entry.relative)).filter(Boolean))].sort();
}
const MARKERS = {
  'ai-runtime': ['ai-runtime', '.installed.json'], 'align-runtime': ['align-runtime', '.installed.json'],
  'section-runtime': ['section-runtime', '.installed.json'], 'ai-models/webgpu': ['ai-models', 'webgpu', '.installed.json'],
};
function readMarkers(root) {
  return Object.fromEntries(Object.entries(MARKERS).map(([key, parts]) => {
    try { return [key, fs.readFileSync(path.join(root, ...parts), 'utf8')]; } catch (_) { return [key, null]; }
  }));
}

// Snapshot of a copy right after it was written or verified (move, restore):
// every file with its size, plus the install markers. Cheap to compare later
// (sizes only, no hashing).
function loadSnapshots(dataDir) { return readJson(snapshotPath(dataDir)) || {}; }
const snapshotKey = dir => (process.platform === 'win32' ? normalize(dir).toLowerCase() : normalize(dir));
function snapshotOf(dataDir, dir) { return loadSnapshots(dataDir)[snapshotKey(dir)] || null; }
function saveSnapshots(dataDir, updates) {
  const all = loadSnapshots(dataDir);
  for (const [dir, value] of updates) { if (value) all[snapshotKey(dir)] = value; else delete all[snapshotKey(dir)]; }
  writeJsonDurable(snapshotPath(dataDir), all);
}
function makeSnapshot(root, entries) {
  const files = {};
  for (const entry of entries) if (entry.type === 'file' && !generatedBytecode(entry)) files[entry.relative.split(path.sep).join('/')] = entry.size;
  return { files, markers: readMarkers(root), at: new Date().toISOString() };
}

// Without a snapshot: the same markers the components check before running.
function structuralProblems(root, artefacts) {
  const bad = [];
  const json = (...parts) => { try { return JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8')); } catch (_) { return null; } };
  for (const key of artefacts) {
    if (key === 'ai-runtime') {
      const marker = json('ai-runtime', '.installed.json');
      const python = ['python.exe', path.join('bin', 'python3')].some(rel => fs.existsSync(path.join(root, 'ai-runtime', 'python', rel)));
      if (!marker || marker.pipInstallDone !== true || !python) bad.push(key);
    } else if (key === 'align-runtime') { if (!json('align-runtime', '.installed.json')) bad.push(key); }
    else if (key === 'section-runtime') {
      const marker = json('section-runtime', '.installed.json');
      if (!marker || marker.pipInstallDone !== true || marker.sourceReady !== true) bad.push(key);
    } else if (key === 'ai-models/webgpu') { if (json('ai-models', 'webgpu', '.installed.json')?.installDone !== true) bad.push(key); }
    else if (key === 'ai-models/primary') {
      try { if (fs.statSync(path.join(root, 'ai-models', PRIMARY_MODEL)).size < 850 * 1024 * 1024) bad.push(key); } catch (_) { bad.push(key); }
    }
  }
  return bad;
}

// Is the copy that is NOT in use still complete enough to switch back to?
async function completeness(dataDir, root) {
  try { const s = await fsp.lstat(root); if (!s.isDirectory()) return { state: 'missing', artefacts: [] }; }
  catch (_) { return { state: 'missing', artefacts: [] }; }
  if (fs.existsSync(path.join(root, TOMBSTONE))) return { state: 'incomplete', reason: 'interrupted-delete', artefacts: [] };
  let entries;
  try { entries = await manifest(root, COMPONENTS, { hashes: false }); } catch (_) { return { state: 'incomplete', reason: 'unreadable', artefacts: [] }; }
  const artefacts = artefactsOf(entries);
  const snap = snapshotOf(dataDir, root);
  if (snap) {
    const now = new Map(entries.filter(e => e.type === 'file').map(e => [e.relative.split(path.sep).join('/'), e.size]));
    const broken = [...new Set(Object.entries(snap.files).filter(([rel, size]) => now.get(rel) !== size).map(([rel]) => artefactOf(rel.split('/').join(path.sep))).filter(Boolean))];
    return broken.length ? { state: 'incomplete', reason: 'snapshot', items: broken, artefacts } : { state: 'ok', artefacts };
  }
  const bad = structuralProblems(root, artefacts);
  return bad.length ? { state: 'incomplete', reason: 'markers', items: bad, artefacts } : { state: 'ok', artefacts };
}

// For the copy in use: files a security program (or anything else) removed
// since the snapshot. Only artefacts whose install marker is unchanged are
// compared (a reinstall/upgrade legitimately changes files); only missing
// files count, because a runtime in use may rewrite caches.
function missingSinceSnapshot(dataDir, root, entries) {
  const snap = snapshotOf(dataDir, root);
  if (!snap) return [];
  const markers = readMarkers(root);
  const present = new Set(entries.filter(e => e.type === 'file').map(e => e.relative.split(path.sep).join('/')));
  const damaged = new Set();
  for (const rel of Object.keys(snap.files)) {
    const key = artefactOf(rel.split('/').join(path.sep));
    if (!key || present.has(rel)) continue;
    if (Object.hasOwn(MARKERS, key) && markers[key] !== snap.markers?.[key]) continue;
    damaged.add(key);
  }
  return [...damaged].sort();
}
// Sizes for display only (the card's usage line and the other copy's size):
// no safety decision depends on them. A light walk, folders side by side, one
// lstat per file and links never followed: about 3 s instead of 22 s for a
// real install of ~80k files (same totals).
async function sizeOf(directory, top = true) {
  if (top) {
    // A component folder that is itself a link is not counted (or followed).
    try { if ((await fsp.lstat(directory)).isSymbolicLink()) return 0; }
    catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
  }
  let entries;
  try { entries = await fsp.readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return 0; throw error; }
  const parts = await Promise.all(entries.map(async (entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) return 0;
    if (entry.isDirectory()) return sizeOf(full, false);
    if (entry.isFile()) return (await fsp.lstat(full)).size;
    return 0;
  }));
  return parts.reduce((sum, value) => sum + value, 0);
}
async function measure(root) {
  await assertDirectory(root);
  const totals = await Promise.all(Object.values(GROUPS).map(async (names) =>
    (await Promise.all(names.map(name => sizeOf(path.join(root, name))))).reduce((sum, value) => sum + value, 0)));
  return Object.fromEntries(Object.keys(GROUPS).map((group, index) => [group, totals[index]]));
}
// Cheap fingerprint of a copy (size + modification time, generated bytecode
// excluded): the same rule section-runtime uses to recognise a file it has
// already verified. Used to prove the kept copy did not change between the
// moment its components were verified and the moment the other is deleted.
async function fingerprint(root) {
  const entries = (await manifest(root, COMPONENTS, { hashes: false, times: true })).filter(entry => !generatedBytecode(entry));
  return { digest: digest(entries), groups: groupsPresent(entries), artefacts: artefactsOf(entries), entries };
}
// fingerprint(destination).digest right after a move, derived from the source
// listing: the copy keeps sizes and the rounded modification times when supported. If the derivation ever
// differs from a real fingerprint the quick path is simply not taken.
// mtimeMs exactly as a non-bigint stat reports it (seconds * 1e3 + the
// nanosecond remainder / 1e6); dividing the whole nanosecond count differs in
// rounding for about one file in seven thousand.
function msFromNs(ns) {
  const value = BigInt(ns);
  return Number(value / 1000000000n) * 1e3 + Number(value % 1000000000n) / 1e6;
}
function copiedFingerprint(scanned) {
  const entries = scanned.filter(entry => !generatedBytecode(entry)).map(entry => entry.type === 'file'
    ? { relative: entry.relative, type: 'file', size: entry.size, mtimeMs: Math.round(msFromNs(entry.mtimeNs)) }
    : { relative: entry.relative, type: entry.type });
  return digest(entries);
}

function progressReporter(onProgress, steps, total, onStep) {
  let step = 0, done = 0, component = null, last = 0;
  const emit = (force = false) => {
    const now = Date.now();
    if (!onProgress || (!force && now - last < 150)) return;
    last = now;
    const fraction = total > 0 ? Math.min(1, done / total) : 1;
    onProgress({ step: steps[step], stepIndex: step + 1, stepCount: steps.length, component, percent: Math.floor(((step + fraction) / steps.length) * 100) });
  };
  return {
    start(name) { step = Math.max(0, steps.indexOf(name)); done = 0; onStep?.(steps[step]); emit(true); },
    bytes(n) { done += n; emit(); },
    entry(relative) { const group = groupOf(relative); if (group && group !== component) { component = group; emit(true); } },
    finish() { step = steps.length - 1; done = total; emit(true); },
  };
}

// The runtimes are tens of thousands of small files, so the cost per file
// (open, security scan) dominates. Four in flight measured about a third
// faster than one; more did not help.
const COPY_CONCURRENCY = 4;

// Runs fn over items, a few at a time. After the first failure no new item
// starts and every running one finishes before the error is thrown, so the
// caller's cleanup never races a write that is still in progress.
async function inParallel(items, fn, limit = COPY_CONCURRENCY) {
  let next = 0, failed = false, failure = null;
  const worker = async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try { await fn(items[index]); }
      catch (error) { if (!failed) { failed = true; failure = error; } }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw failure;
}

// The hashed form manifest(root) returns, for the entries a stat-only
// manifest(root, names, { hashes: false }) listed, with files hashed a few at
// a time. Shape and order must stay identical: backupDigest is computed over
// it and re-checked later against manifest(backup).
function hashedForm(entries, sums) {
  return entries.map((entry, index) => entry.type === 'file'
    ? { relative: entry.relative, type: 'file', size: entry.size, sha256: sums[index] }
    : { relative: entry.relative, type: entry.type });
}
function fileItems(entries) {
  return entries.map((entry, index) => ({ entry, index })).filter(item => item.entry.type === 'file');
}
async function withHashes(root, entries, { onBytes, checkStop } = {}) {
  const sums = new Array(entries.length);
  await inParallel(fileItems(entries), async ({ entry, index }) => {
    checkStop?.();
    sums[index] = await hash(path.join(root, entry.relative), onBytes);
  });
  return hashedForm(entries, sums);
}

// scanned: stat-only listing of the source with exact modification times,
// taken before the free-space check. Each file is hashed and then copied (the
// copy reads it again from the system cache). Keep the rounded modification
// time used to recognise weights that section-runtime already verified.
// The copy is verified by hashing it; the source is re-checked by size and
// exact modification time, which change on any write. Returns the hashed
// listing of what was copied, in manifest() form.
async function copyVerified(source, destination, scanned, report, checkStop = () => {}) {
  report.start('copy');
  for (const entry of scanned) {
    if (entry.type !== 'directory') continue;
    checkStop();
    await fsp.mkdir(path.join(destination, entry.relative));
  }
  const sums = new Array(scanned.length);
  await inParallel(fileItems(scanned), async ({ entry, index }) => {
    checkStop();
    report.entry(entry.relative);
    const from = path.join(source, entry.relative);
    sums[index] = await hash(from);
    const to = path.join(destination, entry.relative);
    await fsp.copyFile(from, to, fs.constants.COPYFILE_EXCL);
    if (process.platform !== 'win32') {
      // The POSIX copy can assign the time of the copy instead of the source
      // mtime. Preserve the same rounded stamp used by fingerprint().
      const mtime = new Date(Math.round(msFromNs(entry.mtimeNs)));
      try { await fsp.lutimes(to, new Date(), mtime); }
      catch (_) { /* Filesystem cannot preserve it: later verification falls back to the full check. */ }
    }
    report.bytes(entry.size || 0);
  });
  const before = hashedForm(scanned, sums);
  report.start('verify');
  checkStop();
  const copied = await withHashes(destination, await manifest(destination, COMPONENTS, { hashes: false, checkStop }), { onBytes: report.bytes, checkStop });
  report.start('recheck');
  checkStop();
  const again = await manifest(source, COMPONENTS, { hashes: false, times: 'ns', checkStop });
  if (!equal(before, copied) || !equal(scanned, again)) throw fail('COPY_MISMATCH', destination);
  report.bytes(bytes(scanned));
  return before;
}

// Delete component trees file by file so progress is visible.
async function removeComponents(root, names, report) {
  const entries = await manifest(root, names, { hashes: false });
  for (const entry of entries) {
    if (entry.type !== 'file') continue;
    report.entry(entry.relative);
    await fsp.unlink(path.join(root, entry.relative));
    report.bytes(entry.size || 0);
  }
  for (const entry of entries.filter(item => item.type === 'directory').reverse()) await fsp.rmdir(path.join(root, entry.relative));
  return bytes(entries);
}
// An emptied, app-created external folder is removed as well (rmdir only
// succeeds on an empty folder; the user profile folder is never removed).
async function removeEmptyAppFolder(dataDir, folder) {
  if (same(folder, dataDir) || !path.basename(folder).startsWith(FOLDER_PREFIX)) return;
  if (!(configuration(dataDir).known || []).some(item => same(item, folder))) return;
  try { await fsp.unlink(path.join(folder, ROOT_MARKER)); } catch (_) { /* may not exist */ }
  try { await fsp.unlink(path.join(folder, TOMBSTONE)); } catch (_) { /* may not exist */ }
  try { await fsp.rmdir(folder); } catch (_) { /* something else is in it: keep */ }
}

// ── Leftovers: partial copies of an interrupted move, and removal folders ──
function detectLeftovers(dataDir, active) {
  const saved = configuration(dataDir);
  const roots = [];
  for (const directory of [dataDir, active, saved.directory, saved.backup, ...(Array.isArray(saved.known) ? saved.known : [])]) {
    if (typeof directory === 'string' && path.isAbsolute(directory) && !roots.some(item => same(item, directory))) roots.push(directory);
  }
  const found = [];
  for (const root of roots) {
    let names = [];
    try { names = fs.readdirSync(root); } catch (_) { continue; }
    for (const name of names) {
      if (!name.startsWith('.ai-removal-')) continue;
      const full = path.join(root, name);
      try { const s = fs.lstatSync(full); if (s.isDirectory() && !s.isSymbolicLink()) found.push({ path: full, kind: 'removal' }); } catch (_) { /* gone */ }
    }
  }
  const journal = readJson(journalPath(dataDir));
  const destination = typeof journal?.destination === 'string' ? journal.destination : null;
  if (destination && path.isAbsolute(destination) && path.basename(destination).startsWith(FOLDER_PREFIX)
    && ![active, saved.directory, saved.backup].some(item => typeof item === 'string' && same(item, destination))) {
    try { const s = fs.lstatSync(destination); if (s.isDirectory() && !s.isSymbolicLink()) found.push({ path: destination, kind: 'partial' }); } catch (_) { /* gone */ }
  }
  return found;
}
async function leftoverSize(item) {
  try { return bytes(await manifest(item.path, COMPONENTS, { hashes: false })); } catch (_) { return null; }
}

function status(dataDir, directory) {
  const saved = configuration(dataDir);
  return {
    directory, backup: typeof saved.backup === 'string' ? saved.backup : null,
    pending: pending(dataDir), result: readJson(resultPath(dataDir)), leftovers: detectLeftovers(dataDir, directory),
  };
}

// Deleting the copy that is not in use needs no restart: neither the server
// nor any AI worker has its files open (they only use the copy in use). Runs
// right away with the same checks and the same deletion as a queued discard,
// and records its result the same way.
async function deleteOtherNow(dataDir, active, installRoot, keep, options = {}) {
  if (pending(dataDir)) throw fail('ALREADY_PENDING');
  const item = prepare(dataDir, active, { action: 'discard', keep });
  removeFile(resultPath(dataDir));
  let result;
  try { result = { ok: true, ...await apply(dataDir, active, installRoot, item, options) }; }
  catch (error) {
    result = { ok: false, action: 'discard', code: codeOf(error), detail: typeof error.detail === 'string' ? error.detail : null, ...(Array.isArray(error.items) ? { items: error.items } : {}) };
    console.error('[AI storage] delete of the other copy failed:', error.code || '', error.message);
  }
  result.at = new Date().toISOString();
  writeJsonDurable(resultPath(dataDir), result);
  return result;
}

function queue(dataDir, directory, operation, { restartNonce = null } = {}) {
  if (pending(dataDir)) throw fail('ALREADY_PENDING');
  const item = prepare(dataDir, directory, operation);
  if (restartNonce) item.restartNonce = restartNonce;
  writeJsonDurable(pendingPath(dataDir), item);
  removeFile(resultPath(dataDir)); // a new operation replaces the last result
  return item;
}

// Checks an operation and builds what apply() runs (queued or right away).
function prepare(dataDir, directory, operation) {
  if (!operation || !ACTIONS.includes(operation.action)) throw fail('INVALID');
  const item = { action: operation.action, source: directory, queuedAt: new Date().toISOString() };
  const saved = configuration(dataDir);
  if (item.action === 'move') {
    if (saved.backup) throw fail('BACKUP_PENDING');
    if (typeof operation.parent !== 'string' || !path.isAbsolute(operation.parent)) throw fail('INVALID');
    item.parent = normalize(operation.parent);
  } else if (item.action === 'remove') {
    if (!Object.hasOwn(GROUPS, operation.group)) throw fail('INVALID');
    if (saved.backup) throw fail('BACKUP_PENDING');
    item.group = operation.group;
  } else if (item.action === 'purge') {
    const known = detectLeftovers(dataDir, directory);
    if (!known.length) throw fail('INVALID');
    item.paths = known.map(entry => entry.path);
  } else {
    if (typeof saved.backup !== 'string' || !path.isAbsolute(saved.backup)) throw fail('INVALID_BACKUP');
    item.backup = saved.backup;
    if (item.action === 'discard') {
      // The kept copy has just passed the components' own verification
      // (see ai-storage-ipc.js); bind the deletion to that exact state.
      if (!operation.keep || typeof operation.keep.digest !== 'string' || !Array.isArray(operation.keep.artefacts)) throw fail('INVALID');
      item.keep = { digest: operation.keep.digest, artefacts: operation.keep.artefacts.filter(isArtefactKey) };
    }
  }
  return item;
}
function cancel(dataDir) {
  removeFile(pendingPath(dataDir));
  removeFile(restartPath(dataDir));
}
function dismissResult(dataDir) { removeFile(resultPath(dataDir)); }
// "不再追蹤這一份": only when the recorded other copy cannot be found. Edits
// the settings only; nothing is deleted, and the folder is also dropped from
// the list of app folders, so if it reappears it is simply left alone.
function forgetBackup(dataDir) {
  const saved = configuration(dataDir);
  if (typeof saved.backup !== 'string') throw fail('INVALID');
  let exists = true;
  try { fs.lstatSync(saved.backup); } catch (error) { exists = error.code !== 'ENOENT' && error.code !== 'ENOTDIR'; }
  if (exists) throw fail('INVALID');
  if (pending(dataDir)) throw fail('ALREADY_PENDING');
  const known = (Array.isArray(saved.known) ? saved.known : []).filter(item => !same(item, saved.backup));
  writeJsonDurable(configPath(dataDir), { ...saved, backup: null, backupDigest: null, known });
  syncFolderList(dataDir);
  try { saveSnapshots(dataDir, [[saved.backup, null]]); } catch (_) { /* optional */ }
  return saved.backup;
}
function requireCleanShutdown(dataDir) {
  return readJson(path.join(dataDir, '.session-marker'))?.clean === true;
}

// "Restart now": a one-shot token valid only for the very next start within a
// short window. It is deleted whenever it is read, matched or not.
function armRestart(dataDir, nonce, now = Date.now()) {
  writeJsonDurable(restartPath(dataDir), { nonce, at: now });
}
function consumeRestartToken(dataDir, operation, now = Date.now()) {
  const token = readJson(restartPath(dataDir));
  try { removeFile(restartPath(dataDir)); } catch (_) { /* still treated as not valid below if unreadable */ }
  if (!token || !operation || typeof token.nonce !== 'string' || token.nonce.length < 32) return { valid: false, reason: token ? 'invalid' : 'none' };
  if (token.nonce !== operation.restartNonce) return { valid: false, reason: 'mismatch' };
  const age = now - Number(token.at);
  if (!Number.isFinite(age) || age < 0 || age > RESTART_WINDOW_MS) return { valid: false, reason: 'expired' };
  return { valid: true, reason: 'restart' };
}

const STEPS = {
  move: ['scan', 'copy', 'verify', 'recheck'],
  restore: ['check-old', 'check-current'],
  cleanup: ['check-old', 'check-current', 'delete'],
  discard: ['check-current', 'delete'],
  remove: ['delete'],
  purge: ['delete'],
};

async function apply(dataDir, active, installRoot, operation, { secure = checkPrivateRoot, disk = inspectDiskSpace, onProgress, signal = null, onStep } = {}) {
  // "停止並保留原本的位置" (only offered outside delete steps): stop before the
  // next file and never commit. Deleting is always finished.
  let deleting = false;
  const step = (name) => { deleting = name === 'delete'; onStep?.(name); };
  const checkStop = () => { if (signal?.aborted && !deleting) throw fail('STOPPED'); };
  if (!operation || typeof operation.source !== 'string' || !same(operation.source, active)) throw fail('STALE');
  const saved = configuration(dataDir);
  async function validate(root, create = false) {
    if (!create) await assertDirectory(root);
    if (same(root, dataDir)) return;
    // With create, the check creates the folder together with its private
    // permissions (one call), so it never exists with shared permissions.
    const verdict = await secure(root, { create });
    if (create && verdict?.state !== 'ok' && verdict?.reason === 'exists') throw Object.assign(fail('NOT_PRIVATE', root), { foreign: true });
    if (verdict?.state === 'missing') throw fail('MISSING', root);
    if (verdict?.state !== 'ok') throw fail(verdict?.state === 'transient' ? 'CHECK_FAILED' : 'NOT_PRIVATE', root);
    // The real check creates the folder; only a test double can answer "ok"
    // for a folder that does not exist yet.
    if (create && !fs.existsSync(root)) await fsp.mkdir(root);
  }
  await validate(active);
  if (operation.action === 'move') {
    if (saved.backup) throw fail('BACKUP_PENDING');
    const parent = operation.parent;
    if (!path.isAbsolute(parent) || inside(active, parent) || inside(installRoot, parent) || inside(dataDir, parent)) throw fail('LOCATION_INSIDE_APP', parent);
    await assertDirectory(parent);
    // Stat-only baseline (size + exact modification time), taken before the
    // free-space check: hashes are computed while copying, and any change to
    // the source from here on is caught by the recheck after the copy.
    const scanned = await manifest(active, COMPONENTS, { hashes: false, times: 'ns', checkStop });
    const total = bytes(scanned);
    const report = progressReporter(onProgress, STEPS.move, total, step);
    report.start('scan');
    report.bytes(total);
    const required = total + 64 * 1024 * 1024;
    const space = disk(parent, { thresholdBytes: required });
    if (!space.known) throw fail('SPACE_UNKNOWN', parent);
    if (space.low) throw fail('DISK_FULL', parent);
    const destination = path.join(parent, FOLDER_PREFIX + crypto.randomBytes(6).toString('hex'));
    if (fs.existsSync(destination)) throw fail('STALE');
    // Recorded before the folder exists: an interrupted copy is listed as a
    // leftover on the next start and can be cleaned from settings.
    writeJsonDurable(journalPath(dataDir), { destination, startedAt: new Date().toISOString() });
    syncFolderList(dataDir); // a partial copy can be cleaned by the uninstaller too
    let committed = false;
    try {
      try { await validate(destination, true); }
      catch (error) {
        // A folder we just created and could not secure is removed if empty;
        // a folder that already existed (foreign) is never touched or listed.
        if (!error.foreign) { try { fs.rmdirSync(destination); } catch (_) { /* not empty or not there */ } }
        if (error.foreign || !fs.existsSync(destination)) removeFile(journalPath(dataDir));
        throw error;
      }
      await assertDirectory(destination);
      try { await fsp.writeFile(path.join(destination, ROOT_MARKER), JSON.stringify({ app: 'Elitesand Pro', created: new Date().toISOString() }), { flag: 'wx' }); } catch (_) { /* optional */ }
      const before = await copyVerified(active, destination, scanned, report, checkStop);
      await validate(destination);
      checkStop();
      saveConfig(dataDir, { directory: destination, backup: before.length ? active : null, backupDigest: before.length ? digest(before) : null });
      committed = true;
      // The new copy was just verified file by file. Its quick fingerprint
      // (what fingerprint() would compute now) lets "delete the old copy"
      // skip a second full verification while nothing in it has changed.
      // Both copies are now known to be identical, file by file; their quick
      // fingerprints are the same when the destination preserves these times.
      const quick = copiedFingerprint(scanned);
      try { saveSnapshots(dataDir, [[destination, { ...makeSnapshot(destination, before), fingerprint: quick }], [active, before.length ? { ...makeSnapshot(active, before), fingerprint: quick } : null]]); }
      catch (_) { /* snapshots only make later checks stronger */ }
      report.finish();
      return { action: 'move', directory: destination, bytes: bytes(before) };
    } catch (error) {
      // Source and configuration untouched; the partial copy stays listed.
      if (!committed && (await fsp.readdir(destination).catch(() => ['?'])).every(name => name === ROOT_MARKER)) {
        await fsp.rm(path.join(destination, ROOT_MARKER), { force: true }).catch(() => {});
        await fsp.rmdir(destination).then(() => removeFile(journalPath(dataDir))).catch(() => {});
      }
      throw error;
    } finally {
      if (committed) removeFile(journalPath(dataDir));
    }
  }
  if (['restore', 'cleanup', 'discard'].includes(operation.action)) {
    const backup = saved.backup;
    if (typeof backup !== 'string' || !path.isAbsolute(backup) || !same(backup, operation.backup) || same(active, backup) || inside(active, backup) || inside(backup, active)) throw fail('INVALID_BACKUP');
    await validate(backup);
    if (operation.action === 'restore') {
      const report = progressReporter(onProgress, STEPS.restore, bytes(await manifest(backup, COMPONENTS, { hashes: false })) + bytes(await manifest(active, COMPONENTS, { hashes: false })), step);
      // Never switch to a copy that is missing files, e.g. after a deletion
      // that was force-quit halfway.
      const state = await completeness(dataDir, backup);
      if (state.state !== 'ok') throw fail('OTHER_INCOMPLETE', backup, state.items || null);
      // Quick path: both copies were verified identical, file by file, when
      // they were made, and neither has changed a size or modification time
      // since. Then nothing needs to be read again: the copy in use becomes the
      // other copy with the same content digest as before.
      const quickBackup = snapshotOf(dataDir, backup)?.fingerprint;
      const quickActive = snapshotOf(dataDir, active)?.fingerprint;
      if (typeof quickBackup === 'string' && quickBackup === quickActive && typeof saved.backupDigest === 'string') {
        report.start('check-old');
        const [nowBackup, nowActive] = await Promise.all([fingerprint(backup), fingerprint(active)]);
        checkStop();
        if (nowBackup.digest === quickBackup && nowActive.digest === quickActive) {
          saveConfig(dataDir, { directory: backup, backup: active, backupDigest: saved.backupDigest });
          report.finish();
          return { action: 'restore', directory: backup, quick: true };
        }
      }
      report.start('check-old');
      const backupManifest = await manifest(backup, COMPONENTS, { onBytes: report.bytes, checkStop }); // reject redirected or unreadable trees before switching
      report.start('check-current');
      const activeManifest = await manifest(active, COMPONENTS, { onBytes: report.bytes, checkStop });
      checkStop();
      saveConfig(dataDir, { directory: backup, backup: active, backupDigest: digest(activeManifest) });
      try { saveSnapshots(dataDir, [[backup, makeSnapshot(backup, backupManifest)], [active, makeSnapshot(active, activeManifest)]]); } catch (_) { /* optional */ }
      report.finish();
      return { action: 'restore', directory: backup };
    }
    if (operation.action === 'discard') {
      // The user chose: keep the copy in use, delete the other. Only if the
      // kept copy is exactly the one that passed verification, and it holds
      // every component the other copy holds, so nothing becomes the only,
      // unverified copy.
      const report = progressReporter(onProgress, STEPS.discard, bytes(await manifest(backup, COMPONENTS, { hashes: false })), step);
      report.start('check-current');
      const kept = await fingerprint(active);
      checkStop();
      if (!operation.keep || kept.digest !== operation.keep.digest) throw fail('KEEP_CHANGED', active);
      // Everything the other copy holds must exist in the kept copy AND have
      // passed verification there; otherwise deleting would lose it.
      // A copy whose deletion was interrupted (tombstone) passed this check
      // before its deletion began; finishing the deletion loses nothing new.
      const interrupted = fs.existsSync(path.join(backup, TOMBSTONE));
      const otherArtefacts = interrupted ? [] : artefactsOf(await manifest(backup, COMPONENTS, { hashes: false }));
      const onlyThere = otherArtefacts.filter(key => !kept.artefacts.includes(key) || !operation.keep.artefacts.includes(key));
      if (onlyThere.length) throw fail('KEEP_INCOMPLETE', backup, onlyThere);
      // Last point where "stop" applies; from here on the deletion finishes.
      checkStop();
      report.start('delete');
      await fsp.writeFile(path.join(backup, TOMBSTONE), new Date().toISOString());
      const removed = await removeComponents(backup, COMPONENTS, report);
      saveConfig(dataDir, { directory: active, backup: null });
      try { saveSnapshots(dataDir, [[backup, null]]); } catch (_) { /* optional */ }
      await fsp.rm(path.join(backup, TOMBSTONE), { force: true });
      await removeEmptyAppFolder(dataDir, backup);
      report.finish();
      return { action: 'discard', directory: active, bytes: removed };
    }
    // Verify the original snapshot, then every original non-generated entry
    // against the active copy.
    const report = progressReporter(onProgress, STEPS.cleanup, bytes(await manifest(backup, COMPONENTS, { hashes: false })) + bytes(await manifest(active, COMPONENTS, { hashes: false })), step);
    report.start('check-old');
    const old = await manifest(backup, COMPONENTS, { onBytes: report.bytes, checkStop });
    report.start('check-current');
    const current = await manifest(active, COMPONENTS, { onBytes: report.bytes, checkStop });
    checkStop();
    if (saved.backupDigest ? digest(old) !== saved.backupDigest || !containsOriginalFiles(old, current) : !equal(old, current)) {
      throw fail('BACKUP_DIFFERS', backup);
    }
    checkStop();
    report.start('delete');
    await fsp.writeFile(path.join(backup, TOMBSTONE), new Date().toISOString());
    await removeComponents(backup, COMPONENTS, report);
    saveConfig(dataDir, { directory: active, backup: null });
    try { saveSnapshots(dataDir, [[backup, null]]); } catch (_) { /* optional */ }
    await fsp.rm(path.join(backup, TOMBSTONE), { force: true });
    await removeEmptyAppFolder(dataDir, backup);
    report.finish();
    return { action: 'cleanup', directory: active, bytes: bytes(old) };
  }
  if (operation.action === 'remove' && Object.hasOwn(GROUPS, operation.group)) {
    if (saved.backup) throw fail('BACKUP_PENDING');
    const names = GROUPS[operation.group];
    const old = await manifest(active, names, { hashes: false });
    if (!old.length) return { action: 'remove', directory: active, bytes: 0, group: operation.group };
    // Last point where "stop" applies: after this the removal finishes.
    const report = progressReporter(onProgress, STEPS.remove, bytes(old), step);
    checkStop();
    report.start('delete');
    // Pin the active root before removing the last legacy component.
    saveConfig(dataDir, { directory: active, backup: null });
    const quarantine = await fsp.mkdtemp(path.join(active, '.ai-removal-'));
    const moved = [];
    try {
      for (const name of names) {
        if (!old.some(e => e.relative === name)) continue;
        await fsp.rename(path.join(active, name), path.join(quarantine, name));
        moved.push(name);
      }
    } catch (error) {
      for (const name of moved.reverse()) await fsp.rename(path.join(quarantine, name), path.join(active, name));
      await fsp.rmdir(quarantine).catch(() => {});
      throw error;
    }
    // Explicit removal only, after all component directories were detached.
    await removeComponents(quarantine, names, report);
    await fsp.rmdir(quarantine);
    report.finish();
    return { action: 'remove', directory: active, bytes: bytes(old), group: operation.group };
  }
  if (operation.action === 'purge') {
    // Only leftovers that are still detected now, from the same rules.
    const current = detectLeftovers(dataDir, active);
    const targets = current.filter(item => (operation.paths || []).some(p => same(p, item.path)));
    const sizes = await Promise.all(targets.map(leftoverSize));
    const report = progressReporter(onProgress, STEPS.purge, sizes.reduce((a, b) => a + (b || 0), 0), step);
    checkStop();
    report.start('delete');
    let removed = 0;
    for (const item of targets) {
      await assertDirectory(item.path);
      removed += await removeComponents(item.path, COMPONENTS, report);
      await fsp.rm(item.path, { recursive: true, force: true });
      if (item.kind === 'partial') removeFile(journalPath(dataDir));
    }
    report.finish();
    return { action: 'purge', directory: active, bytes: removed };
  }
  throw fail('INVALID');
}

async function executePending(dataDir, active, installRoot, options) {
  const operation = pending(dataDir);
  if (!operation || !requireCleanShutdown(dataDir)) return null;
  // Consume before running: a crash can leave a partial new directory (listed
  // as a leftover next time), but never causes a surprise retry.
  cancel(dataDir);
  let result;
  const signal = options?.signal;
  let deleting = false;
  // A copy that hangs inside the operating system (dead drive) cannot be
  // interrupted, so "stop" resolves the operation right away; the hung call
  // finishes in the background and can no longer commit anything.
  const stopped = new Promise((_, reject) => {
    if (!signal) return;
    const onAbort = () => { if (!deleting) reject(fail('STOPPED')); };
    if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort);
  });
  stopped.catch(() => {});
  const run = apply(dataDir, active, installRoot, operation, { ...options, onStep: (name) => { deleting = name === 'delete'; options?.onStep?.(name); } });
  run.catch(() => {});
  try { result = { ok: true, ...await Promise.race([run, stopped]) }; }
  catch (error) {
    result = { ok: false, action: operation.action, code: codeOf(error), detail: typeof error.detail === 'string' ? error.detail : null, ...(Array.isArray(error.items) ? { items: error.items } : {}) };
    console.error('[AI storage] maintenance failed:', error.code || '', error.message);
  }
  result.at = new Date().toISOString();
  writeJsonDurable(resultPath(dataDir), result);
  return result;
}

module.exports = {
  status, pending, queue, cancel, dismissResult, requireCleanShutdown, measure, fingerprint, apply, executePending, manifest,
  detectLeftovers, leftoverSize, armRestart, consumeRestartToken, codeOf, GROUPS, STEPS, RESTART_WINDOW_MS,
  forgetBackup, completeness, missingSinceSnapshot, artefactsOf, artefactOf, snapshotOf, TOMBSTONE,
  inParallel, deleteOtherNow,
};
