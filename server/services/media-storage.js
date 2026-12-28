'use strict';

// Media files are deliberately separated from state/logs in packaged Electron
// builds. The current server keeps its path constants for its whole lifetime,
// therefore a successful migration is followed by an Electron restart.
const fs = require('fs');
const path = require('path');
const { projectRoot, dataDir, downloadsDir } = require('../utils/app-paths');
const { safeRemove } = require('../utils/safe-remove');

const MEDIA_FOLDER_NAME = 'Elitesand Pro Media';
const MEDIA_MARKER_NAME = '.elitesand-pro-media-root';
const CONFIG_FILE = path.join(dataDir, 'media-storage.json');
const UNINSTALL_REFERENCE_FILE = path.join(path.dirname(dataDir), 'media-storage.ini');

// Local uploads and reattachments keep using this process's original
// downloadsDir through multipart writes and finalization. A move needs a restart.
let localAudioUploads = 0;
let migrationRestartRequired = false;

function beginLocalAudioUpload() {
  if (migrationRestartRequired) return null;
  localAudioUploads++;
  let active = true;
  return () => {
    if (active) {
      active = false;
      localAudioUploads--;
    }
  };
}

function isSubpath(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function samePath(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === 'win32'
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}

function resolveDestinationMediaDir(selectedDir) {
  const selected = path.resolve(selectedDir);
  // The picker is allowed to select the final media folder itself. This avoids
  // creating "Elitesand Pro Media\\Elitesand Pro Media" on a retry.
  if (path.basename(selected).toLowerCase() === MEDIA_FOLDER_NAME.toLowerCase()) return selected;
  return path.join(selected, MEDIA_FOLDER_NAME);
}

function markerPath(mediaDir) {
  return path.join(mediaDir, MEDIA_MARKER_NAME);
}

function readConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return typeof parsed?.mediaDir === 'string' && path.isAbsolute(parsed.mediaDir)
      ? { mediaDir: path.resolve(parsed.mediaDir) }
      : null;
  } catch (_) {
    return null;
  }
}

function writeFileAtomic(file, contents) {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, contents, 'utf8');
  fs.renameSync(temporary, file);
}

function writeConfiguration(mediaDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  writeFileAtomic(CONFIG_FILE, `${JSON.stringify({ version: 1, mediaDir }, null, 2)}\n`);
}

function writeInstallerReference(mediaDir) {
  // This small INI is intentionally duplicated outside `data`: NSIS can read
  // it before deleting userData during an explicitly opted-in uninstall.
  writeFileAtomic(UNINSTALL_REFERENCE_FILE, `[media]\npath=${mediaDir}\n`);
}

function ensureMarker(mediaDir) {
  fs.mkdirSync(mediaDir, { recursive: true });
  const marker = markerPath(mediaDir);
  if (!fs.existsSync(marker)) fs.writeFileSync(marker, 'Elitesand Pro managed media root\n', 'utf8');
}

function visibleEntries(directory, stage, allowMissing = true) {
  try {
    return fs.readdirSync(directory).filter((name) => name !== MEDIA_MARKER_NAME);
  } catch (error) {
    // A missing directory allows searching legacy locations. A temporarily
    // unreadable one cannot be assumed empty or replaced by an older copy.
    if (stage && (!allowMissing || error?.code !== 'ENOENT')) throw migrationIoError(stage, error);
    return [];
  }
}

function migrationSourceCandidates() {
  // Older profiles can still have media in Electron userData or, during
  // development, in the project downloads folder.
  const candidates = [
    downloadsDir,
    path.join(path.dirname(dataDir), 'downloads'),
    path.join(projectRoot, 'downloads'),
  ].map((directory) => path.resolve(directory));
  return candidates.filter((directory, index) => candidates.findIndex((other) => samePath(directory, other)) === index);
}

function resolveMigrationSource(candidates, configured = candidates ? null : readConfig()) {
  const recordedDir = configured?.mediaDir;
  if (recordedDir) {
    // An offline configured drive may look exactly like a missing directory.
    // Legacy playback can remain available, but must not replace its source.
    if (!samePath(recordedDir, downloadsDir)) {
      // Restart after reconnecting so playback and migration agree on the
      // active source, rather than moving a folder this session is not using.
      throw migrationIoError('SOURCE');
    }
    const entries = visibleEntries(recordedDir, 'SOURCE', false);
    if (entries.length) return { sourceDir: recordedDir, entries };
  }
  for (const directory of candidates || migrationSourceCandidates()) {
    if (recordedDir && samePath(directory, recordedDir)) continue;
    const entries = visibleEntries(directory, 'SOURCE');
    if (entries.length) return { sourceDir: directory, entries };
  }
  return { sourceDir: null, entries: [] };
}

function status() {
  const configured = readConfig();
  const mediaDirExists = fs.existsSync(downloadsDir);
  let migrationSource;
  let migrationSourceReadFailed = false;
  try {
    migrationSource = resolveMigrationSource(undefined, configured);
  } catch (error) {
    if (error?.diagnostic !== 'MEDIA_MIGRATION_SOURCE') throw error;
    migrationSource = { sourceDir: null, entries: [] };
    migrationSourceReadFailed = true;
  }
  return {
    mediaDir: downloadsDir,
    configured: !!configured,
    managed: fs.existsSync(markerPath(downloadsDir)),
    mediaDirExists,
    mediaEntryCount: migrationSourceReadFailed ? null
      : (migrationSource.sourceDir && samePath(migrationSource.sourceDir, downloadsDir) ? migrationSource.entries.length : 0),
    ...(migrationSourceReadFailed ? { migrationSourceReadFailed } : {}),
    migrationSourceDir: migrationSource.sourceDir,
    migrationSourceEntryCount: migrationSource.entries.length,
    legacyMigrationRequired: process.env.ELITESAND_MEDIA_STORAGE_MODE === 'legacy-migration-required',
    folderName: MEDIA_FOLDER_NAME,
  };
}

class MediaMigrationError extends Error {
  constructor(diagnostic, message, reason) {
    super(message);
    this.diagnostic = diagnostic;
    this.reason = reason;
  }
}

function migrationIoError(stage, error) {
  const reason = error?.code === 'ENOSPC' ? 'disk_full'
    : (['EACCES', 'EPERM', 'EROFS'].includes(error?.code) ? 'permission' : undefined);
  return new MediaMigrationError(`MEDIA_MIGRATION_${stage}`, 'Media migration could not complete.', reason);
}

function describeMigrationFailure(error) {
  if (!(error instanceof MediaMigrationError)) return { diagnostic: 'MEDIA_MIGRATION_FAILED' };
  if (error.diagnostic === 'MEDIA_MIGRATION_VALIDATION') {
    return { diagnostic: error.diagnostic, validationMessage: error.message };
  }
  return { diagnostic: error.diagnostic, ...(error.reason ? { reason: error.reason } : {}) };
}

function migrateToParent(parentDir, sourceOverride = null) {
  if (typeof parentDir !== 'string' || !path.isAbsolute(parentDir)) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'A valid destination folder is required.');
  }
  if (sourceOverride !== null && (typeof sourceOverride !== 'string' || !path.isAbsolute(sourceOverride))) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'A valid source media folder is required.');
  }
  const migrationSource = sourceOverride
    ? { sourceDir: path.resolve(sourceOverride), entries: visibleEntries(sourceOverride, 'SOURCE', false) }
    : resolveMigrationSource();
  const { sourceDir, entries } = migrationSource;
  if (!entries.length) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'No media files were found in the recorded media locations. The storage setting was not changed.');
  }
  const destinationDir = resolveDestinationMediaDir(parentDir);
  const installRoot = process.env.ELITESAND_INSTALL_ROOT;
  if (installRoot && isSubpath(path.resolve(installRoot), destinationDir)) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'Media storage must be outside the application installation folder.');
  }
  if (samePath(sourceDir, destinationDir)) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'The selected folder is already the current media folder.');
  }
  if (isSubpath(sourceDir, destinationDir) || isSubpath(destinationDir, sourceDir)) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'The destination cannot be inside the source media folder.');
  }
  // A failed enumeration is not proof the selected destination is empty.
  if (visibleEntries(destinationDir, 'PREPARE').length) {
    throw new MediaMigrationError('MEDIA_MIGRATION_VALIDATION', 'The destination already contains files. Choose an empty location.');
  }

  if (migrationRestartRequired) {
    throw new MediaMigrationError('MEDIA_MIGRATION_RESTART_REQUIRED', 'Restart Elitesand Pro to finish the previous media move.');
  }
  if (localAudioUploads > 0) {
    throw new MediaMigrationError('MEDIA_MIGRATION_LOCAL_AUDIO_UPLOAD', 'Wait for the local audio import to finish.');
  }

  let stage = 'PREPARE';
  try {
    ensureMarker(destinationDir);
    stage = 'COPY';
    for (const name of entries) {
      fs.cpSync(path.join(sourceDir, name), path.join(destinationDir, name), {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
    }
    stage = 'SETTINGS';
    writeConfiguration(destinationDir);
    migrationRestartRequired = true;
  } catch (error) {
    // The destination is owned by this operation only when its marker exists;
    // leave copied files intact for recovery rather than deleting unknown data.
    throw migrationIoError(stage, error);
  }

  // 設定已指向已複製的新位置；輔助 INI 如果仍可能指向來源，就保留來源副本。
  try {
    writeInstallerReference(destinationDir);
  } catch (_) {
    return { mediaDir: destinationDir, sourceDir, movedEntries: entries.length,
      oldFilesRemoved: false, installerReferencePending: true };
  }

  let oldFilesRemoved = true;
  try {
    for (const name of entries) {
      if (!safeRemove(path.join(sourceDir, name))) oldFilesRemoved = false;
    }
    // A prior managed external folder contains only our marker after a
    // zero-file/custom relocation. Remove that empty app-owned root as well.
    if (fs.existsSync(markerPath(sourceDir)) && visibleEntries(sourceDir, 'SOURCE').length === 0) {
      if (!safeRemove(sourceDir)) oldFilesRemoved = false;
    }
  } catch (_) {
    oldFilesRemoved = false;
  }
  return { mediaDir: destinationDir, sourceDir, movedEntries: entries.length, oldFilesRemoved };
}

module.exports = {
  MEDIA_FOLDER_NAME,
  MEDIA_MARKER_NAME,
  resolveDestinationMediaDir,
  resolveMigrationSource,
  readConfig,
  ensureMarker,
  writeConfiguration,
  status,
  migrateToParent,
  beginLocalAudioUpload,
  describeMigrationFailure,
};
