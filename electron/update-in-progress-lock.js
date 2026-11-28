'use strict';

let fs;
try { fs = require('original-fs'); } catch (_) { fs = require('fs'); }
const os = require('os');
const path = require('path');
const {
  WORK_DIRECTORY_NAME, JOURNAL_NAME, TERMINAL_PHASES, RECOVERY_CONTEXT_NAME, REPAIR_MARKER_NAME,
  CANCELLED_MARKER_NAME, installerSuperseded, readInstallGeneration, isUpdaterProcessAlive,
  cleanupUnregisteredWorkspace, retireSupersededWorkspace, hasUpdateJournalShape,
} = require('../server/services/app-updater-runner-v2');

const UPDATE_MODE = 'electron-asar-v1';
const UPDATE_WORK_DIR = 'Elitesand-Pro-updates-v2';
const UPDATE_LOCK_MAX_AGE_MS = 2 * 60 * 1000;
const ABANDONED_WORKSPACE_MS = 24 * 60 * 60 * 1000;

function samePath(a, b, platform = process.platform) {
  const left = path.resolve(String(a || ''));
  const right = path.resolve(String(b || ''));
  return platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

function inspectUpdateLock(executablePath, options = {}) {
  const fsImpl = options.fsImpl || fs;
  const env = options.env || process.env;
  const now = typeof options.now === 'function' ? options.now : Date.now;
  const tempDir = options.tempDir || os.tmpdir();
  const platform = options.platform || process.platform;
  const isUpdaterAlive = options.isUpdaterAlive || isUpdaterProcessAlive;
  // The plan stores the canonical installation directory, even if the user
  // opened via an AppData or installation junction.
  const pathOnDisk = (file) => {
    try { return fsImpl.realpathSync(file); }
    catch (_) { return path.resolve(file); }
  };
  const installRoot = pathOnDisk(path.dirname(path.resolve(executablePath || process.execPath)));
  const legacyBase = path.join(path.resolve(tempDir), UPDATE_WORK_DIR);
  const durableBase = options.dataDir && path.join(pathOnDisk(options.dataDir), WORK_DIRECTORY_NAME);
  const bypass = String(env?.ELITESAND_UPDATE_CHILD || '') === '1';
  let cleanupNeeded = false;
  function queueCleanup(workRoot, superseded = false) {
    cleanupNeeded = true;
    options.onCleanupCandidate?.(workRoot, superseded);
  }

  for (const workBase of [durableBase, legacyBase].filter(Boolean)) {
    const durable = workBase === durableBase;
    if (bypass && !durable) continue;
    let entries;
    try {
      if (fsImpl.lstatSync(workBase).isSymbolicLink()) continue;
      entries = fsImpl.readdirSync(workBase, { withFileTypes: true });
    } catch (_) { continue; }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (durable && !/^update-[a-z0-9]+$/i.test(entry.name)) continue;
      const workRoot = path.join(workBase, entry.name);
      const readJson = (name) => {
        let stat;
        const file = path.join(workRoot, name);
        try {
          stat = fsImpl.lstatSync(file);
          if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 4 * 1024 * 1024) return {};
          return JSON.parse(fsImpl.readFileSync(file, 'utf8')) || {};
        } catch (error) { return error.code === 'ENOENT' ? null : {}; }
      };
      const storedPlan = readJson('update-plan.json');
      const validPlan = storedPlan?.schemaVersion === 2 && storedPlan.mode === UPDATE_MODE;
      const journal = durable ? readJson(JOURNAL_NAME) : null;
      const plan = validPlan ? storedPlan : durable ? readJson(RECOVERY_CONTEXT_NAME) || journal?.plan : null;
      const matchesInstall = path.isAbsolute(String(plan?.targetRoot || ''))
        && samePath(pathOnDisk(plan.targetRoot), installRoot, platform);
      if (!matchesInstall && (!durable || plan?.targetRoot || journal !== null)) continue;
      const info = { active: true, bypass: false, installRoot, workBase, workRoot,
        fromVersion: plan?.fromVersion || null, toVersion: plan?.toVersion || null };
      const readyFile = path.join(workRoot, 'updater.ready');
      let updaterPid = null;
      let age = Infinity;
      try {
        updaterPid = Number(fsImpl.readFileSync(readyFile, 'ascii'));
        age = now() - fsImpl.statSync(readyFile).mtimeMs;
      } catch (_) { /* A durable journal can still require recovery. */ }

      if (durable) {
        let watcherPid;
        try { watcherPid = Number(fsImpl.readFileSync(path.join(workRoot, 'recovery.ready'), 'ascii')); }
        catch (_) { /* The watcher may already have stopped. */ }
        const working = isUpdaterAlive(updaterPid) || isUpdaterAlive(watcherPid);
        const repairMarked = fsImpl.existsSync(path.join(workRoot, REPAIR_MARKER_NAME));
        if (matchesInstall && installerSuperseded(plan, fsImpl)) {
          if (working) return { ...info, updaterPid, working };
          queueCleanup(workRoot, true);
          continue;
        }
        const journalValid = hasUpdateJournalShape(journal);
        if (journalValid && TERMINAL_PHASES.has(journal.phase)) continue;
        if (matchesInstall && (journal !== null || repairMarked)) {
          const invalid = !validPlan || !journalValid
            || !['applying', 'rolling-back'].includes(journal.phase) || !readInstallGeneration(installRoot, fsImpl);
          const repairRequired = repairMarked || (!working && invalid);
          return { ...info, recoveryPending: true, repairRequired, updaterPid, working };
        }
        if (journal !== null || repairMarked) continue;
        if (fsImpl.existsSync(path.join(workRoot, CANCELLED_MARKER_NAME))) {
          if (working) return { ...info, updaterPid, working };
          queueCleanup(workRoot);
          continue;
        }
        if (!working) {
          try {
            const stat = fsImpl.lstatSync(workRoot);
            if (now() - Math.max(stat.birthtimeMs, stat.mtimeMs) >= ABANDONED_WORKSPACE_MS) queueCleanup(workRoot);
          } catch (_) { /* Another process may have removed it during the scan. */ }
        }
        // A prepared-but-abandoned update cannot keep the app closed after reboot.
        if (matchesInstall && !bypass && age >= 0 && age <= 12 * 60 * 1000 && working) return { ...info, updaterPid };
      } else if (Number.isSafeInteger(updaterPid) && updaterPid > 0 && age >= 0 && age <= UPDATE_LOCK_MAX_AGE_MS) {
        return { ...info, updaterPid };
      }
    }
  }

  return { active: false, bypass, installRoot, workBase: durableBase || legacyBase, cleanupNeeded };
}

// A second scan in a dedicated utility process confirms that the updater has
// stopped. Registry queries and Defender-held files never block the shell.
function cleanupIdleUpdateWorkspaces(executablePath, options = {}) {
  inspectUpdateLock(executablePath, {
    ...options,
    onCleanupCandidate(workRoot, superseded) {
      if (superseded) retireSupersededWorkspace(workRoot, options);
      else cleanupUnregisteredWorkspace(workRoot, options);
    },
  });
}

if (require.main === module && process.parentPort && process.argv[2] === '--cleanup-update-workspaces') {
  const [, , , executablePath, dataDir] = process.argv;
  if (path.isAbsolute(executablePath || '') && path.isAbsolute(dataDir || '')) {
    cleanupIdleUpdateWorkspaces(executablePath, { dataDir });
  }
  process.exit(0);
}

module.exports = {
  UPDATE_MODE,
  UPDATE_WORK_DIR,
  UPDATE_LOCK_MAX_AGE_MS,
  samePath,
  inspectUpdateLock,
  cleanupIdleUpdateWorkspaces,
};
