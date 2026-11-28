'use strict';

// Uninstall data removal for Elitesand Pro. The uninstaller (electron/
// installer.nsh) only shows the choice and launches this script with the
// Node runtime it already ships (resources/tools/updater-node.exe); ALL
// validation and deletion happen here, where they are unit tested
// (tests/uninstall-purge.test.js). Self-contained on purpose: plain Node,
// no app modules (they live inside app.asar, which plain Node cannot read).
//
// Modes
//   ai   AI components: the fixed component folders in data\, the same
//        folders inside validated app-created external AI folders, and the
//        AI-storage bookkeeping files.
//   all  Everything the app owns: ai, then songs (media), then the profile
//        folder %APPDATA%\Elitesand Pro.
//
// Rules (see the DATA-SAFETY CONTRACT in electron/installer.nsh):
//  - Never follow a link: a junction/symlink is removed itself, its target
//    is never entered. Folders whose real path differs from their path (a
//    link somewhere above) are refused.
//  - Every path read from disk is untrusted and validated.
//  - A media folder the user chose is never removed wholesale: only files the
//    library references, app-named subfolders and the marker; the folder
//    only if it is empty afterwards.
//  - Never a drive root, a user-profile folder (Documents, Desktop,
//    Downloads, Music, ...), the install folder's parent, or an ancestor of
//    any of them.
//  - Locked files are skipped and reported, never retried in a loop.
//  - Safe to run twice and safe to interrupt: the profile folder (which
//    holds the records of where everything else is) is removed last.
const fs = require('fs');
const nodePath = require('path');

// Mirrors of app constants (tests assert they equal the app's own values).
const COMPONENTS = ['ai-runtime', 'ai-models', 'align-runtime', 'section-runtime'];
const BOOKKEEPING = ['ai-storage.json', 'ai-storage-auto.json', 'ai-storage-journal.json', 'ai-storage-folders.txt',
  'ai-storage-snapshots.json', 'ai-storage-pending.json', 'ai-storage-result.json', 'ai-storage-restart.json'];
const AI_FOLDER_PREFIX = 'Elitesand-Pro-AI-';
const AI_ROOT_MARKER = '.elitesand-ai-root.json';
const AI_TOMBSTONE = '.elitesand-deleting';
const MEDIA_FOLDER_NAME = 'Elitesand Pro Media';
const MEDIA_MARKER_NAME = '.elitesand-pro-media-root';
const PROFILE_NAME = 'Elitesand Pro';
// Subfolders the app itself creates inside a media folder, and how the files
// it writes there are named (uploaded lyric files: "<ms timestamp>-<name>",
// server/routes/api.js). Only used inside a folder that is provably the
// app's own (marker file + app folder name).
const MEDIA_APP_SUBFOLDERS = ['lyrics'];
const MEDIA_APP_FILE_PATTERN = { lyrics: /^\d{10,}-[^\\/]+\.(lrc|srt|vtt|txt|krc)$/i };
// Library/playlist fields that name a file inside the media folder.
const MEDIA_FILE_FIELDS = ['filename', 'vocalsFile', 'instrumentalFile'];

const EXIT = { OK: 0, SKIPPED: 1, FOREIGN_KEPT: 2, REFUSED: 4, FATAL: 8, MEDIA_MISSING: 16 };

function createPurge({ fsImpl = fs, pathImpl = nodePath, platform = process.platform } = {}) {
  const win = platform === 'win32';
  const norm = (p) => { const n = pathImpl.normalize(p); return n.length > pathImpl.parse(n).root.length ? n.replace(/[\\/]+$/, '') : n; };
  const key = (p) => (win ? norm(p).toLowerCase() : norm(p));
  const same = (a, b) => key(a) === key(b);
  const sep = pathImpl.sep;
  // a is b or an ancestor of b
  const isAncestorOrSelf = (a, b) => { const x = key(a), y = key(b); return x === y || y.startsWith(x.endsWith(sep) ? x : x + sep); };

  function isLocalAbsolute(p) {
    if (typeof p !== 'string' || !p || p.includes('\0')) return false;
    if (win) return /^[a-z]:\\/i.test(p) && !p.includes('/');
    return p.startsWith('/');
  }
  // No ".", ".." or empty segments: the string must already be its own normal form.
  function isCanonical(p) {
    if (!isLocalAbsolute(p)) return false;
    const parts = p.split(sep).slice(1);
    if (parts.some((part) => part === '.' || part === '..' || (win && /[. ]$/.test(part)))) return false;
    return pathImpl.normalize(p) === p && !(p.length > pathImpl.parse(p).root.length && p.endsWith(sep));
  }
  const isDriveRoot = (p) => same(pathImpl.parse(norm(p)).root, p);

  function lstat(p) { try { return fsImpl.lstatSync(p); } catch (_) { return null; } }
  function realpath(p) { try { return fsImpl.realpathSync.native ? fsImpl.realpathSync.native(p) : fsImpl.realpathSync(p); } catch (_) { return null; } }
  // A real directory reached without any link on the way.
  function isPlainDir(p) {
    const s = lstat(p);
    if (!s || !s.isDirectory() || s.isSymbolicLink()) return false;
    const real = realpath(p);
    return !!real && same(real, p);
  }

  function makeReport() {
    return { deleted: [], skipped: [], refused: [], foreignKept: [], mediaMissing: [], notes: [], mediaLocation: null };
  }

  // Link-safe removal. Returns true if `target` no longer exists.
  function removeTree(target, report, { protect = [] } = {}) {
    if (protect.some((p) => same(p, target))) { report.skipped.push(`${target} (kept: protected)`); return false; }
    const s = lstat(target);
    if (!s) return true;
    if (s.isSymbolicLink()) return unlinkLink(target, report);
    if (s.isDirectory()) {
      let names = [];
      try { names = fsImpl.readdirSync(target); } catch (error) { report.skipped.push(`${target} (${error.code || 'unreadable'})`); return false; }
      let all = true;
      for (const name of names) all = removeTree(pathImpl.join(target, name), report, { protect }) && all;
      if (!all) return false;
      try { fsImpl.rmdirSync(target); return true; }
      catch (error) { report.skipped.push(`${target} (${error.code || 'not removed'})`); return false; }
    }
    return unlinkFile(target, report);
  }
  function unlinkLink(target, report) {
    // A junction or symlink: remove the link only, never its target.
    try { fsImpl.unlinkSync(target); return true; } catch (_) { /* a directory junction on some systems */ }
    try { fsImpl.rmdirSync(target); return true; } catch (error) { report.skipped.push(`${target} (link: ${error.code || 'not removed'})`); return false; }
  }
  function unlinkFile(target, report) {
    try { fsImpl.unlinkSync(target); return true; }
    catch (error) {
      if (error.code === 'ENOENT') return true;
      if (error.code === 'EPERM' || error.code === 'EACCES') {
        // Read-only attribute on Windows: clear it once, try once more.
        try { fsImpl.chmodSync(target, 0o666); fsImpl.unlinkSync(target); return true; } catch (_) { /* locked */ }
      }
      report.skipped.push(`${target} (${error.code || 'locked'})`);
      return false;
    }
  }

  // Folders nothing may ever delete or contain as a deletion root.
  function forbiddenRoots({ installDir, appData, env, protect = [] }) {
    const roots = [];
    const add = (p) => { if (typeof p === 'string' && isLocalAbsolute(p)) roots.push(norm(p)); };
    // The real locations of the user's folders as Windows reports them
    // (passed by the uninstaller): relocated Documents, OneDrive, etc.
    for (const p of protect) add(p);
    const home = env.USERPROFILE || env.HOME;
    add(home);
    if (home) for (const name of ['Documents', 'Desktop', 'Downloads', 'Music', 'Videos', 'Pictures', 'OneDrive', 'Saved Games']) add(pathImpl.join(home, name));
    for (const name of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial', 'LOCALAPPDATA', 'SystemRoot', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'PUBLIC', 'TEMP', 'TMP']) add(env[name]);
    add(appData);
    if (installDir) { add(installDir); add(pathImpl.dirname(norm(installDir))); }
    return roots;
  }
  // Refuse a deletion root that is a drive root, or equals / contains a forbidden folder.
  function refusal(target, context) {
    if (!isCanonical(target)) return 'not a plain absolute path';
    if (isDriveRoot(target)) return 'drive root';
    for (const root of forbiddenRoots(context)) if (isAncestorOrSelf(target, root)) return `contains or is ${root}`;
    return null;
  }

  function readJson(file) {
    const s = lstat(file);
    if (!s || !s.isFile()) return null;
    try { return JSON.parse(fsImpl.readFileSync(file, 'utf8')); } catch (_) { return null; }
  }
  function readUtf16Lines(file) {
    const s = lstat(file);
    if (!s || !s.isFile()) return [];
    try {
      let bytes = fsImpl.readFileSync(file);
      if (bytes[0] === 0xff && bytes[1] === 0xfe) bytes = bytes.subarray(2);
      return bytes.toString('utf16le').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    } catch (_) { return []; }
  }
  function readIniPath(file) {
    const s = lstat(file);
    if (!s || !s.isFile()) return null;
    // The app writes UTF-8. A file in another encoding (media-preserve.ini is
    // written by the installer in the system code page) is ignored rather than
    // misread: its folder is then simply left alone.
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(fsImpl.readFileSync(file));
      const m = text.replace(/^\ufeff/, '').match(/^path=(.+)$/mi);
      return m ? m[1].trim() : null;
    } catch (_) { return null; }
  }

  // ── AI components ────────────────────────────────────────────────────────
  function acceptedAiFolder(dir, context) {
    if (!isCanonical(dir)) return 'not a plain absolute path';
    if (!pathImpl.basename(dir).startsWith(AI_FOLDER_PREFIX)) return 'not an app AI folder name';
    if (!isPlainDir(dir)) return 'missing, not a folder, or reached through a link';
    const marker = lstat(pathImpl.join(dir, AI_ROOT_MARKER));
    if (!marker || !marker.isFile() || marker.isSymbolicLink()) return 'no app marker';
    for (const keep of [context.installDir, context.profile]) if (keep && isAncestorOrSelf(dir, keep)) return 'contains the app';
    return refusal(dir, context);
  }
  function aiFolderCandidates(dataDir) {
    const list = readUtf16Lines(pathImpl.join(dataDir, 'ai-storage-folders.txt'));
    const config = readJson(pathImpl.join(dataDir, 'ai-storage.json'));
    const journal = readJson(pathImpl.join(dataDir, 'ai-storage-journal.json'));
    const out = [];
    for (const item of [...list, config?.directory, config?.backup, ...(Array.isArray(config?.known) ? config.known : []), journal?.destination]) {
      if (typeof item === 'string' && !out.some((x) => same(x, item))) out.push(item);
    }
    return out;
  }
  function purgeAi(context, report) {
    const { dataDir } = context;
    const dataOk = isPlainDir(dataDir);
    if (dataOk) {
      for (const dir of aiFolderCandidates(dataDir)) {
        if (same(dir, dataDir)) continue;
        const why = acceptedAiFolder(dir, context);
        if (why) { if (lstat(dir)) report.refused.push(`${dir} (${why})`); continue; }
        let names = [];
        try { names = fsImpl.readdirSync(dir); } catch (_) { /* gone */ }
        for (const name of [...COMPONENTS, ...names.filter((n) => n.startsWith('.ai-removal-'))]) {
          const p = pathImpl.join(dir, name);
          if (lstat(p) && removeTree(p, report)) report.deleted.push(p);
        }
        for (const name of [AI_ROOT_MARKER, AI_TOMBSTONE]) { const p = pathImpl.join(dir, name); if (lstat(p)?.isFile()) unlinkFile(p, report); }
        try { fsImpl.rmdirSync(dir); report.deleted.push(dir); } catch (_) { if (lstat(dir)) report.notes.push(`${dir} kept (other files inside)`); }
      }
      for (const name of COMPONENTS) {
        const p = pathImpl.join(dataDir, name);
        if (lstat(p) && removeTree(p, report)) report.deleted.push(p);
      }
      // The folder list is read above and removed last.
      for (const name of BOOKKEEPING) {
        const p = pathImpl.join(dataDir, name);
        const s = lstat(p);
        if (s && (s.isFile() || s.isSymbolicLink()) && (s.isSymbolicLink() ? unlinkLink(p, report) : unlinkFile(p, report))) report.deleted.push(p);
      }
    } else if (lstat(dataDir)) {
      report.refused.push(`${dataDir} (reached through a link)`);
    }
  }

  // ── Songs (media) ───────────────────────────────────────────────────────
  function mediaReferences(dataDir) {
    const names = new Set();
    let readable = false;
    const collect = (item) => {
      if (!item || typeof item !== 'object') return;
      for (const field of MEDIA_FILE_FIELDS) if (typeof item[field] === 'string') names.add(item[field]);
      const cover = typeof item.cover === 'string' ? item.cover.match(/^\/api\/cover\/([^/?#]+)$/) : null;
      if (cover) { try { names.add(decodeURIComponent(cover[1])); } catch (_) { /* ignore */ } }
    };
    for (const file of ['library.json', 'library.json.last-good']) {
      const doc = readJson(pathImpl.join(dataDir, file));
      if (!doc || typeof doc !== 'object') continue;
      // Only the library itself makes the list trustworthy enough to act on.
      if (file === 'library.json') readable = true;
      const entries = doc.entries && typeof doc.entries === 'object' ? doc.entries : (Object.hasOwn(doc, 'schemaVersion') ? {} : doc);
      for (const entry of Object.values(entries)) collect(entry);
    }
    const state = readJson(pathImpl.join(dataDir, 'state.json'));
    if (state && typeof state === 'object') {
      const playlist = Array.isArray(state.playlist) ? state.playlist : Array.isArray(state.state?.playlist) ? state.state.playlist : [];
      for (const track of playlist) collect(track);
    }
    // Only plain file names; anything with a separator could point elsewhere.
    const plain = [...names].filter((name) => name && name === pathImpl.basename(name) && !/[\\/]/.test(name) && name !== '.' && name !== '..');
    return { readable, names: plain };
  }
  function siblingDefaults(installDir) {
    if (!installDir) return [];
    const preferred = pathImpl.join(pathImpl.dirname(norm(installDir)), MEDIA_FOLDER_NAME);
    return [preferred, ...Array.from({ length: 98 }, (_, i) => `${preferred} (${i + 2})`)];
  }
  function mediaCandidates(context) {
    const out = [];
    const add = (p) => { if (typeof p === 'string' && p && !out.some((x) => same(x, p))) out.push(p); };
    add(readJson(pathImpl.join(context.dataDir, 'media-storage.json'))?.mediaDir);
    add(readIniPath(pathImpl.join(context.profile, 'media-storage.ini')));
    add(readIniPath(pathImpl.join(context.profile, 'media-preserve.ini')));
    return out;
  }
  function purgeMedia(context, report) {
    const refs = mediaReferences(context.dataDir);
    const protect = [];
    for (const dir of mediaCandidates(context)) {
      if (!lstat(dir)) { report.mediaMissing.push(dir); continue; }
      if (!isCanonical(dir) || !isPlainDir(dir)) { report.refused.push(`${dir} (not a plain folder or reached through a link)`); continue; }
      const why = refusal(dir, context);
      if (why) { report.refused.push(`${dir} (${why})`); continue; }
      const marker = lstat(pathImpl.join(dir, MEDIA_MARKER_NAME));
      const marked = !!marker && marker.isFile() && !marker.isSymbolicLink();
      if (marked && siblingDefaults(context.installDir).some((p) => same(p, dir))) {
        // The default folder the app created next to the install folder.
        if (removeTree(dir, report)) report.deleted.push(dir);
        continue;
      }
      // A folder the user chose: only what the app can prove it created.
      if (!refs.readable) {
        report.foreignKept.push(dir);
        report.notes.push(`${dir} kept: the song library could not be read, nothing guessed`);
        protect.push(dir);
        continue;
      }
      for (const name of refs.names) {
        const p = pathImpl.join(dir, name);
        const s = lstat(p);
        if (!s) continue;
        if (s.isSymbolicLink()) { if (unlinkLink(p, report)) report.deleted.push(p); }
        else if (s.isFile() && unlinkFile(p, report)) report.deleted.push(p);
      }
      // App subfolders and the marker only in a folder that is provably the
      // app's own: a real marker file AND the app's folder name. Inside, only
      // files named the way the app names them.
      const appNamed = new RegExp(`^${MEDIA_FOLDER_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\(([2-9]|[1-9]\\d)\\))?$`, 'i').test(pathImpl.basename(dir));
      if (marked && appNamed) {
        for (const sub of MEDIA_APP_SUBFOLDERS) {
          const subdir = pathImpl.join(dir, sub);
          if (!isPlainDir(subdir)) { if (lstat(subdir)?.isSymbolicLink() && unlinkLink(subdir, report)) report.deleted.push(subdir); continue; }
          let names = [];
          try { names = fsImpl.readdirSync(subdir); } catch (_) { /* unreadable */ }
          for (const name of names) {
            const p = pathImpl.join(subdir, name);
            const st = lstat(p);
            if (st && st.isFile() && MEDIA_APP_FILE_PATTERN[sub]?.test(name) && unlinkFile(p, report)) report.deleted.push(p);
          }
          try { fsImpl.rmdirSync(subdir); report.deleted.push(subdir); } catch (_) { /* other files inside: kept */ }
        }
        unlinkFile(pathImpl.join(dir, MEDIA_MARKER_NAME), report);
      }
      try { fsImpl.rmdirSync(dir); report.deleted.push(dir); }
      catch (_) { report.foreignKept.push(dir); protect.push(dir); }
    }
    return protect;
  }

  function run({ mode, installDir, appData, env = process.env, protect = [] }) {
    const report = makeReport();
    if (mode !== 'ai' && mode !== 'all' && mode !== 'locate') throw Object.assign(new Error('mode must be ai, all or locate'), { code: 'USAGE' });
    if (installDir && isLocalAbsolute(installDir) && !isDriveRoot(installDir)) installDir = norm(installDir);
    if (!isCanonical(appData || '') || (installDir && !isCanonical(installDir))) throw Object.assign(new Error('invalid paths'), { code: 'USAGE' });
    const profile = pathImpl.join(appData, PROFILE_NAME);
    const context = { installDir, appData, env, protect, profile, dataDir: pathImpl.join(profile, 'data') };
    if (mode === 'locate') {
      // Read-only: where the songs are, for the "keep everything" message.
      report.mediaLocation = isPlainDir(profile) ? (mediaCandidates(context)[0] || null) : null;
      return finish(report);
    }
    if (lstat(profile) && !isPlainDir(profile)) {
      // The profile folder itself is a link: never traverse it.
      report.refused.push(`${profile} (reached through a link)`);
      if (mode === 'all' && lstat(profile)?.isSymbolicLink() && unlinkLink(profile, report)) report.deleted.push(`${profile} (link only)`);
      return finish(report);
    }
    purgeAi(context, report);
    if (mode === 'all') {
      const protect = purgeMedia(context, report);
      const why = refusal(profile, context);
      if (why) report.refused.push(`${profile} (${why})`);
      else if (lstat(profile) && removeTree(profile, report, { protect })) report.deleted.push(profile);
    }
    return finish(report);
  }
  function finish(report) {
    let code = EXIT.OK;
    if (report.skipped.length) code |= EXIT.SKIPPED;
    if (report.foreignKept.length) code |= EXIT.FOREIGN_KEPT;
    if (report.refused.length) code |= EXIT.REFUSED;
    if (report.mediaMissing.length) code |= EXIT.MEDIA_MISSING;
    report.code = code;
    return report;
  }

  return { run, removeTree, refusal, acceptedAiFolder, mediaReferences, isCanonical, siblingDefaults, forbiddenRoots };
}

function formatLog(report, mode) {
  const lines = [`Elitesand Pro uninstall (${mode}) ${new Date().toISOString()}`];
  for (const [label, items] of [['deleted', report.deleted], ['skipped', report.skipped], ['refused', report.refused], ['kept (other files inside)', report.foreignKept], ['not connected, kept', report.mediaMissing], ['note', report.notes]]) {
    for (const item of items) lines.push(`${label}: ${item}`);
  }
  return lines.join('\r\n') + '\r\n';
}

// CLI, as launched by the uninstaller:
//   updater-node.exe uninstall-purge.js <ai|all|locate>
// Paths come from environment variables set by the uninstaller (no quoting
// problems with a trailing backslash such as an install folder "D:\"):
//   ELITESAND_PURGE_INSTALL   install folder
//   ELITESAND_PURGE_APPDATA   %APPDATA% (Roaming)
//   ELITESAND_PURGE_PROTECT   "|"-separated folders never to touch or contain
//   ELITESAND_PURGE_TEMP      where the log may be created
//   ELITESAND_PURGE_RESULT    file (created by the uninstaller) for the result:
//                             UTF-16LE lines: log path, kept song folder,
//                             not-connected song folder, song folder location
// Exit code: bit set of EXIT.
function writeLog(report, mode, tempDir) {
  if (!tempDir || !nodePath.isAbsolute(tempDir)) return '';
  for (let i = 0; i < 5; i++) {
    const file = nodePath.join(tempDir, `Elitesand Pro uninstall ${Date.now()}-${Math.random().toString(36).slice(2, 10)}.txt`);
    try {
      // Exclusive create: never follows or overwrites anything already there.
      fs.writeFileSync(file, '\ufeff' + formatLog(report, mode), { encoding: 'utf8', flag: 'wx' });
      return file;
    } catch (error) { if (error.code !== 'EEXIST') return ''; }
  }
  return '';
}

function main(argv = process.argv.slice(2), env = process.env) {
  const mode = argv.find((arg) => !arg.startsWith('-'));
  const protect = String(env.ELITESAND_PURGE_PROTECT || '').split('|').map((p) => p.trim()).filter(Boolean);
  let report;
  try {
    report = createPurge().run({ mode, installDir: env.ELITESAND_PURGE_INSTALL || '', appData: env.ELITESAND_PURGE_APPDATA, env, protect });
  } catch (error) {
    report = { deleted: [], skipped: [], refused: [], foreignKept: [], mediaMissing: [], notes: [`fatal: ${error.message}`], mediaLocation: null, code: EXIT.FATAL };
  }
  const log = report.code !== EXIT.OK && mode !== 'locate' ? writeLog(report, mode, env.ELITESAND_PURGE_TEMP) : '';
  const result = env.ELITESAND_PURGE_RESULT;
  if (result && nodePath.isAbsolute(result)) {
    const lines = [log, report.foreignKept[0] || '', report.mediaMissing[0] || '', report.mediaLocation || ''];
    try {
      // The uninstaller created this file (GetTempFileName); refuse a link.
      const st = fs.lstatSync(result);
      if (st.isFile() && !st.isSymbolicLink()) fs.writeFileSync(result, Buffer.from('\ufeff' + lines.map((l) => l.replace(/[\r\n]/g, ' ') + '\r\n').join(''), 'utf16le'));
    } catch (_) { /* the uninstaller then shows only generic messages */ }
  }
  return report.code;
}

if (require.main === module) process.exitCode = main();

module.exports = {
  createPurge, main, formatLog, EXIT, COMPONENTS, BOOKKEEPING, AI_FOLDER_PREFIX, AI_ROOT_MARKER, AI_TOMBSTONE,
  MEDIA_FOLDER_NAME, MEDIA_MARKER_NAME, MEDIA_APP_SUBFOLDERS, MEDIA_APP_FILE_PATTERN, MEDIA_FILE_FIELDS, PROFILE_NAME, writeLog,
};
