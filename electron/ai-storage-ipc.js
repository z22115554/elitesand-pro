'use strict';

// The settings card's only door into AI storage: fixed actions, no
// renderer-supplied paths (folders come from the native picker in this
// process), no generic filesystem access. Only the local desktop panel of a
// packaged Windows build that owns its server may call it.
const crypto = require('node:crypto');
const path = require('node:path');
const defaultMaintenance = require('./ai-storage-maintenance');
const storage = require('./ai-storage');
const { createCatalog } = require('./ai-storage-i18n');

const PANEL_LOCALES = new Set(['zh-TW', 'zh-CN', 'en', 'ja', 'ko']);
const QUEUE_ACTIONS = new Set(['move', 'restore', 'cleanup', 'discard', 'remove', 'purge']);
const RECOVERY_ACTIONS = new Set(['status', 'refresh', 'recheck', 'use-default', 'choose', 'cancel', 'dismiss', 'restart', 'retry-auto']);

// Exactly the control panel page served by our own server on loopback. A
// prefix check alone would also accept /panel-something or another origin
// that merely starts with the same text.
function isPanelUrl(url, port) {
  let parsed;
  try { parsed = new URL(url); } catch (_) { return false; }
  return parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1' && parsed.port === String(port)
    && parsed.username === '' && parsed.password === '' && parsed.pathname === '/panel';
}

function isTrustedCaller(event, { window, port, ownsServer, isPackaged, platform, isSpoutExperiment, headless }) {
  return !!(event && window && event.sender === window.webContents
    && event.senderFrame && event.senderFrame === window.webContents.mainFrame
    && typeof event.senderFrame.url === 'string'
    && isPanelUrl(event.senderFrame.url, port)
    && ownsServer && isPackaged && platform === 'win32' && !isSpoutExperiment && !headless);
}

function failure(code) { return { ok: false, error: code }; }
// Actions that change no copy on disk: the counted state of each copy stays valid.
const KEEPS_COUNTS = new Set(['dismiss', 'open', 'measure']);

function createAiStorageIpc({
  getContext, dialog, shell, getWindow, relaunch, requestVerification,
  maintenance = defaultMaintenance, storageImpl = storage, randomBytes = crypto.randomBytes,
  debugLog = () => {}, now = Date.now,
  // Options for a deletion run right away (tests pass a stand-in permission check).
  maintenanceOptions = {},
}) {
  let busy = false;
  let restartNeeded = null; // 'recheck-ok' | 'switched'
  let lastRecheck = null;
  let choice = null; // { id, parent } picked in the native dialog, used once
  let sizes = null;
  // A deletion running in the background: { action, percent, step }.
  let working = null;
  const leftoverSizes = new Map();
  const otherCache = new Map();

  async function status(ctx) {
    const base = maintenance.status(ctx.dataDir, ctx.active.directory);
    for (const item of base.leftovers) {
      if (!leftoverSizes.has(item.path)) leftoverSizes.set(item.path, await maintenance.leftoverSize(item));
      item.bytes = leftoverSizes.get(item.path);
    }
    let backupBytes = null;
    let other = null;
    if (base.backup) {
      // Where the other copy stands: missing (drive unplugged / deleted),
      // incomplete (e.g. an interrupted deletion), or complete; and what it
      // holds that the copy in use does not.
      // Each of these walks every file of a copy (tens of thousands; about
      // half a minute each on a real install), so they run side by side.
      const work = [];
      if (!otherCache.has(base.backup)) {
        work.push((async () => {
          const [state, mine] = await Promise.all([
            maintenance.completeness(ctx.dataDir, base.backup),
            maintenance.fingerprint(ctx.active.directory).then(f => f.artefacts, () => [] /* unreadable */),
          ]);
          otherCache.set(base.backup, { state: state.state, items: state.items || [], onlyThere: (state.artefacts || []).filter(key => !mine.includes(key)) });
        })());
      }
      if (!leftoverSizes.has('backup:' + base.backup)) {
        work.push((async () => {
          let measured = null;
          try { measured = Object.values(await maintenance.measure(base.backup)).reduce((a, b) => a + b, 0); } catch (_) { /* unreachable copy */ }
          leftoverSizes.set('backup:' + base.backup, measured);
        })());
      }
      await Promise.all(work);
      other = otherCache.get(base.backup);
      backupBytes = leftoverSizes.get('backup:' + base.backup);
    }
    const saved = storageImpl.readConfig(ctx.dataDir).config;
    return {
      ok: true, ...base,
      mode: ctx.active.mode, issue: ctx.active.issue || null, reason: ctx.active.reason || null,
      configured: ctx.active.configured || saved?.directory || null,
      isDefault: ctx.active.directory === ctx.dataDir,
      defaultDirectory: ctx.dataDir,
      restartNeeded, recheck: lastRecheck, sizes, backupBytes, other, working,
    };
  }

  async function pickFolder(locale) {
    const catalog = createCatalog(locale);
    const result = await dialog.showOpenDialog(getWindow(), { title: catalog.t('pickerTitle'), properties: ['openDirectory', 'createDirectory'] });
    if (result?.canceled || !result?.filePaths?.[0]) return null;
    return path.normalize(result.filePaths[0]);
  }

  // "Keep the copy in use, delete the other": the copy in use must contain
  // every separately downloaded artefact the other copy has, each must pass
  // its component's own check, and nothing recorded in the copy's snapshot
  // may have gone missing (for example removed by a security program).
  async function verifiedKeep(ctx) {
    const backup = maintenance.status(ctx.dataDir, ctx.active.directory).backup;
    // Both walk every file (about half a minute each on a real install).
    const [other, before] = await Promise.all([
      backup ? maintenance.completeness(ctx.dataDir, backup) : { state: 'missing', artefacts: [] },
      maintenance.fingerprint(ctx.active.directory),
    ]);
    if (other.state === 'missing') return failure('BACKUP_MISSING');
    // An interrupted deletion already passed this check before it started.
    const onlyThere = other.reason === 'interrupted-delete' ? [] : (other.artefacts || []).filter(key => !before.artefacts.includes(key));
    if (onlyThere.length) return { ...failure('KEEP_INCOMPLETE'), items: onlyThere };
    const damaged = maintenance.missingSinceSnapshot(ctx.dataDir, ctx.active.directory, before.entries);
    if (damaged.length) return { ...failure('VERIFY_FAILED'), items: damaged };
    // Quick path: the copy in use was verified file by file when it was moved
    // there, and not one file has changed size or modification time since.
    // Anything else (an older move, a file touched or quarantined since) gets
    // the components' full verification below. The deletion itself re-checks
    // this digest before it starts.
    const verifiedAtMove = maintenance.snapshotOf(ctx.dataDir, ctx.active.directory)?.fingerprint;
    if (typeof verifiedAtMove === 'string' && verifiedAtMove === before.digest) {
      return { ok: true, keep: { digest: before.digest, artefacts: before.artefacts }, quick: true };
    }
    let verdicts;
    try { verdicts = await requestVerification(); } catch (_) { return failure('VERIFY_UNAVAILABLE'); }
    if (!verdicts) return failure('VERIFY_UNAVAILABLE');
    const after = await maintenance.fingerprint(ctx.active.directory);
    if (before.digest !== after.digest) return failure('KEEP_CHANGED');
    // Artefacts without a dedicated check (unknown extra model files) count
    // as verified by presence; every known one must pass.
    const failed = after.artefacts.filter(key => Object.hasOwn(verdicts, key) ? verdicts[key] !== true : ['ai-runtime', 'ai-runtime/practice-pitch', 'ai-models/primary', 'ai-models/webgpu', 'align-runtime', 'section-runtime'].includes(key));
    if (failed.length) return { ...failure('VERIFY_FAILED'), items: failed };
    return { ok: true, keep: { digest: after.digest, artefacts: after.artefacts } };
  }

  async function handleAction(event, action, options = {}) {
    const ctx = getContext();
    if (!ctx || !isTrustedCaller(event, ctx.caller)) return failure('LOCAL_DESKTOP_REQUIRED');
    if (typeof action !== 'string') return failure('INVALID');
    const opts = options && typeof options === 'object' ? options : {};
    const locale = PANEL_LOCALES.has(opts.locale) ? opts.locale : ctx.locale;
    const unusable = ctx.active.mode === 'unsafe-configured';
    if (action === 'status') return status(ctx);
    if (busy || working) return failure('BUSY');
    if (unusable && !RECOVERY_ACTIONS.has(action)) return failure('INVALID');
    busy = true;
    try {
      if (action === 'cancel') { maintenance.cancel(ctx.dataDir); }
      else if (action === 'refresh') { /* caches are cleared below */ }
      else if (action === 'forget-backup') { maintenance.forgetBackup(ctx.dataDir); }
      else if (action === 'retry-auto') {
        if (ctx.active.mode !== 'install-drive-unchecked') return failure('INVALID');
        const result = await storageImpl.retryAutoSelection(ctx.dataDir, { executablePath: ctx.executablePath });
        lastRecheck = { state: result.ok || result.mode === 'app-data' ? 'ok' : 'transient', reason: result.reason || null };
        if (result.mode === 'install-drive') restartNeeded = 'switched';
        else if (result.mode !== 'app-data') return failure('CHECK_FAILED');
      }
      else if (action === 'dismiss') { maintenance.dismissResult(ctx.dataDir); lastRecheck = null; }
      else if (action === 'restart') { relaunch(); return { ok: true, restarting: true }; }
      else if (action === 'open') {
        const error = await shell.openPath(ctx.active.directory);
        if (error) return failure('ACCESS');
      } else if (action === 'measure') {
        sizes = await maintenance.measure(ctx.active.directory);
      } else if (action === 'recheck') {
        const verdict = await storageImpl.recheckConfigured(ctx.dataDir);
        lastRecheck = { state: verdict.state, reason: verdict.reason };
        if (verdict.state === 'ok' && unusable) restartNeeded = 'recheck-ok';
      } else if (action === 'use-default') {
        storageImpl.useDefaultLocation(ctx.dataDir);
        restartNeeded = 'switched';
      } else if (action === 'choose') {
        const picked = await pickFolder(locale);
        if (!picked) return { ok: false, cancelled: true };
        const result = await storageImpl.chooseLocation(ctx.dataDir, picked, { installRoot: ctx.installRoot });
        if (!result.ok) return failure(result.code);
        restartNeeded = 'switched';
      } else if (action === 'pick') {
        // Step 1 of "變更位置": choose the destination, then the panel asks how
        // to proceed. The path is kept here; the renderer only gets an id.
        const picked = await pickFolder(locale);
        if (!picked) return { ok: false, cancelled: true };
        choice = { id: randomBytes(16).toString('hex'), parent: picked };
        return { ok: true, choice: choice.id, parent: picked };
      } else if (action === 'choose-first') {
        // Before the first AI download: only the location setting changes and
        // nothing is moved, so it is accepted only while no component exists
        // yet (nothing would be left behind). Takes effect after a restart.
        let present = null;
        try { present = await maintenance.measure(ctx.active.directory); } catch (_) { return failure('IO'); }
        if (Object.values(present || {}).some(bytes => bytes > 0)) return failure('HAS_COMPONENTS');
        const picked = await pickFolder(locale);
        if (!picked) return { ok: false, cancelled: true };
        const result = await storageImpl.chooseLocation(ctx.dataDir, picked, { installRoot: ctx.installRoot });
        if (!result.ok) return failure(result.code);
        restartNeeded = 'switched';
        // The download dialog shows where the next start will download to.
        return { ...(await status(ctx)), chosen: result.directory || picked };
      } else if (action === 'delete-other') {
        // Keep the copy in use, delete the other one now, without a restart
        // (nothing has the other copy's files open). Same verification as a
        // queued discard; the deletion then runs in the background and the
        // card polls `working` for its progress.
        const keep = await verifiedKeep(ctx);
        if (!keep.ok) return keep;
        working = { action: 'discard', percent: 0, step: null };
        const job = maintenance.deleteOtherNow(ctx.dataDir, ctx.active.directory, ctx.installRoot, keep.keep, {
          ...maintenanceOptions,
          onProgress: (p) => { working = { action: 'discard', percent: Number(p?.percent) || 0, step: p?.step || null }; },
        });
        job.catch(() => { /* recorded as the result */ }).finally(() => { working = null; leftoverSizes.clear(); otherCache.clear(); });
      } else if (QUEUE_ACTIONS.has(action)) {
        const operation = { action };
        if (action === 'move') {
          if (!choice || opts.choice !== choice.id) return failure('STALE');
          operation.parent = choice.parent;
          choice = null;
        } else if (action === 'remove') operation.group = opts.group;
        else if (action === 'restore') {
          const backup = maintenance.status(ctx.dataDir, ctx.active.directory).backup;
          const state = backup ? await maintenance.completeness(ctx.dataDir, backup) : { state: 'missing' };
          if (state.state === 'missing') return failure('BACKUP_MISSING');
          if (state.state !== 'ok') return { ...failure('OTHER_INCOMPLETE'), items: state.items || [] };
        } else if (action === 'discard') {
          const keep = await verifiedKeep(ctx);
          if (!keep.ok) return keep;
          operation.keep = keep.keep;
        }
        const restartNow = opts.when === 'restart';
        const nonce = restartNow ? randomBytes(32).toString('hex') : null;
        maintenance.queue(ctx.dataDir, ctx.active.directory, operation, { restartNonce: nonce });
        if (restartNow) {
          maintenance.armRestart(ctx.dataDir, nonce);
          relaunch();
          return { ok: true, restarting: true };
        }
      } else return failure('INVALID');
      // Recount the copies only after an action that can change them; a
      // full recount of a real install takes over a minute.
      if (!KEEPS_COUNTS.has(action)) {
        leftoverSizes.clear();
        otherCache.clear();
      }
      return status(ctx);
    } catch (error) {
      return failure(maintenance.codeOf(error));
    } finally { busy = false; }
  }

  // Diagnostic trail: which request, how long it took and how it ended. Only
  // the action name and codes are written, never paths or options.
  async function handle(event, action, options = {}) {
    const started = now();
    let result;
    try {
      result = await handleAction(event, action, options);
      return result;
    } finally {
      const name = typeof action === 'string' ? action.replace(/[^a-z-]/g, '').slice(0, 24) : 'invalid';
      const code = String(result?.error || '').replace(/[^A-Z_]/g, '');
      const outcome = result?.ok === false ? (result.cancelled ? 'cancelled' : `error=${code}`) : (result?.restarting ? 'restarting' : 'ok');
      try { debugLog(`${name} ${now() - started}ms ${outcome}`); } catch (_) { /* diagnostics never break the card */ }
    }
  }

  return { handle };
}

module.exports = { createAiStorageIpc, isTrustedCaller, isPanelUrl };
