'use strict';

/**
 * API 路由：換機本機備份匯出與安全排程還原（Step 1：不需帳號）。
 * 由 server/routes/api.js 掛載在 /api 底下。
 *
 * 安全原則：
 * - 每條路由一律掛 requirePin（鐵則 15）。
 * - 還原排程、取消和接手套用桌面瀏覽器偏好只允許本機 loopback（手機遙控不會消耗桌面還原資料）。
 * - 播放中（直播模式或播放模式）禁止 stage-restore，回 409 stop_playback_first。
 * - 還原不會在執行中覆寫任何檔案，而是暫存至 pending-backup-restore/，等下次啟動前套用。
 */

const express = require('express');
const { dataDir: defaultDataDir } = require('../../utils/app-paths');
const { APP_VERSION: defaultAppVersion } = require('../../utils/app-version');
const { createLogger } = require('../../utils/logger');
const defaultRequirePin = require('../../middleware/require-pin');
const { getClientAddress, isLoopbackAddress } = require('../../utils/pin-setup-policy');
const {
  inspectCurrentData,
  createBackupBuffer,
  inspectBackupBuffer,
} = require('../../services/backup-archive');
const {
  stageRestore,
  getPendingRestoreStatus,
  cancelPendingRestore,
  ackPendingClientPrefs,
} = require('../../services/backup-restore-apply');

const log = createLogger('BackupAPI');

function flushStoresForExport() {
  defaultFlushStores();
  // A readable older standby file is not sufficient if its current list failed to save.
  if (require('../../services/bgm-playlist').hasUnsavedChanges()) {
    const err = new Error('待機歌單的最新變更未能儲存，未建立備份檔。請確認資料磁碟可寫入後再試。');
    err.code = 'BACKUP_EXPORT_BGM_SAVE_FAILED';
    throw err;
  }
}

const rawZipParser = express.raw({
  type: ['application/zip', 'application/octet-stream'],
  limit: '128mb',
});

function defaultFlushStores() {
  try { require('../../services/state-store').saveNow?.(); } catch (_) { /* best effort */ }
  let librarySaved = false;
  try { librarySaved = require('../../services/library-store').flushForBackup() === true; } catch (_) { /* 下面統一回報 */ }
  for (const mod of [
    '../../services/saved-playlists',
    '../../services/bgm-playlist',
  ]) {
    try { require(mod).saveNow?.(); } catch (_) { /* best effort */ }
  }
  let notesSaved = false;
  try { notesSaved = require('../../services/song-notes').flushForBackup() === true; } catch (_) { /* 下面統一回報 */ }
  try { require('../../services/player-mode').getActive()?.saveNow?.(); } catch (_) { /* best effort */ }
  if (!notesSaved) {
    const err = new Error('無法確認歌曲筆記已儲存，已停止匯出。請檢查磁碟空間和資料夾權限後重試。');
    err.code = 'BACKUP_EXPORT_NOTES_SAVE_FAILED';
    throw err;
  }
  if (!librarySaved) {
    const err = new Error('歌曲庫的最新變更未能儲存，未建立備份檔。請確認資料磁碟可寫入後再試。');
    err.code = 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED';
    throw err;
  }
}

function createBackupRouter(options = {}) {
  const router = express.Router();
  const dataDir = options.dataDir || defaultDataDir;
  const appVersion = options.appVersion || defaultAppVersion;
  const requirePin = options.requirePin || defaultRequirePin;
  const flushStores = options.flushStores !== undefined
    ? options.flushStores
    : (options.dataDir ? null : flushStoresForExport);

  function checkPlaybackActive(req) {
    const probe = options.isPlaybackActive || req.app?.locals?.isPlaybackActive;
    if (typeof probe !== 'function') return false;
    try { return !!probe(); } catch (_) { return false; }
  }

  function requireLoopback(req, res, next) {
    if (!isLoopbackAddress(getClientAddress(req))) {
      return res.status(403).json({
        ok: false,
        code: 'LOCAL_DESKTOP_REQUIRED',
        error: '備份還原只能在這台電腦上的 Elitesand Pro 面板操作。',
      });
    }
    next();
  }

  // ─── 查詢目前可備份摘要、排程狀態、上次還原結果、待套用前端偏好 ───
  router.get('/backup/status', requirePin, (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      // Automatic refresh still reads restore state and client prefs, without scanning the song library.
      const summary = req.query?.summary === '0' ? null : inspectCurrentData({ dataDir });
      const isLoopback = isLoopbackAddress(getClientAddress(req));
      const restore = getPendingRestoreStatus({ dataDir, includePrefsReceipt: isLoopback });
      res.json({
        ok: true,
        summary,
        pendingRestore: restore.pending ? restore.plan : null,
        ...(restore.blocked ? { pendingRestoreBlocked: true } : {}),
        lastRestoreResult: restore.lastResult,
        pendingClientPrefs: isLoopback ? restore.pendingClientPrefs : null,
        ...(restore.pendingClientPrefsReceipt ? { pendingClientPrefsReceipt: restore.pendingClientPrefsReceipt } : {}),
        isLoopback,
      });
    } catch (err) {
      log.error('讀取備份狀態失敗', err);
      res.status(500).json({ ok: false, code: 'BACKUP_STATUS_FAILED', error: '無法讀取備份狀態。' });
    }
  });

  // ─── 匯出備份檔 (.zip) ───
  router.post('/backup/export', requirePin, (req, res) => {
    try {
      if (typeof flushStores === 'function') flushStores();
      const clientPrefs = req.body && typeof req.body === 'object' ? req.body.clientPrefs : {};
      const bundle = createBackupBuffer({ dataDir, appVersion, clientPrefs });
      res.set('Cache-Control', 'no-store');
      res.type('application/zip');
      res.attachment(bundle.filename);
      res.send(bundle.buffer);
      try { require('../../services/usage-telemetry').recordFeature('machine_backup'); } catch (_) { /* 不影響備份匯出 */ }
      log.info(`已匯出換機備份檔：${bundle.filename}（歌曲 ${bundle.manifest.counts.songs}、歌詞 ${bundle.manifest.counts.lyrics}）`);
    } catch (err) {
      if (err.code === 'BACKUP_EXPORT_NOTES_SAVE_FAILED' || err.code === 'BACKUP_EXPORT_LIBRARY_SAVE_FAILED') {
        log.warn(err.code + '：' + err.message);
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_NOTES_READ_FAILED') {
        log.warn('BACKUP_EXPORT_NOTES_READ_FAILED');
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_BGM_SAVE_FAILED') {
        log.warn('BACKUP_EXPORT_BGM_SAVE_FAILED');
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_CATEGORY_LIMIT' || err.code === 'BACKUP_EXPORT_ARCHIVE_LIMIT') {
        log.warn(`${err.code}：匯出已中止，沒有產生無法完整還原的備份檔`);
        res.set('Cache-Control', 'no-store');
        return res.status(422).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_STATE_READ_FAILED') {
        log.warn('BACKUP_EXPORT_STATE_READ_FAILED');
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_LIBRARY_READ_FAILED') {
        log.warn('BACKUP_EXPORT_LIBRARY_READ_FAILED');
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({
          ok: false, code: err.code, error: '無法讀取歌曲庫資料，未建立備份檔。請確認資料磁碟可存取後再試。',
        });
      }
      if (err.code === 'BACKUP_EXPORT_LYRICS_READ_FAILED') {
        log.warn(`BACKUP_EXPORT_LYRICS_READ_FAILED：歌詞分檔讀取階段 ${err.stage}，已停止匯出`);
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_PLAYER_MODE_READ_FAILED') {
        log.warn('BACKUP_EXPORT_PLAYER_MODE_READ_FAILED');
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      if (err.code === 'BACKUP_EXPORT_PLAYLIST_READ_FAILED') {
        log.warn('BACKUP_EXPORT_PLAYLIST_READ_FAILED');
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, code: err.code, error: err.message });
      }
      log.error('匯出換機備份檔失敗', err);
      res.status(500).json({ ok: false, code: 'BACKUP_EXPORT_FAILED', error: '無法建立備份檔，請稍後再試。' });
    }
  });

  // ─── 檢驗並預覽備份檔（不寫入磁碟）───
  router.post('/backup/inspect', requirePin, rawZipParser, (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ ok: false, code: 'NO_FILE', error: '請選擇要檢查的 .zip 備份檔。' });
      }
      const result = inspectBackupBuffer(buffer, { currentAppVersion: appVersion });
      if (!result.ok) {
        return res.status(400).json({ ok: false, code: result.code, error: result.error });
      }
      const preview = { ...result };
      delete preview._manifest;
      res.json({ ok: true, preview });
    } catch (err) {
      log.error('檢查備份檔失敗', err);
      res.status(500).json({ ok: false, code: 'BACKUP_INSPECT_FAILED', error: '無法檢查備份檔。' });
    }
  });

  // ─── 排程還原（限本機桌面、播放中封鎖；下次啟動前套用）───
  router.post('/backup/stage-restore', requirePin, requireLoopback, rawZipParser, (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (checkPlaybackActive(req)) {
        return res.status(409).json({
          ok: false,
          code: 'stop_playback_first',
          error: '請先停止目前播放（直播或播放模式），再排程還原備份。',
        });
      }
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ ok: false, code: 'NO_FILE', error: '請選擇要還原的 .zip 備份檔。' });
      }
      const staged = stageRestore({ dataDir, buffer, currentAppVersion: appVersion });
      if (!staged.ok) {
        return res.status(staged.code === 'BACKUP_RESTORE_COMPLETION_UNVERIFIED' ? 503 : 400)
          .json({ ok: false, code: staged.code, error: staged.error });
      }
      log.info(`已排程換機備份還原（來源版本 v${staged.preview.appVersion}，將於下次啟動前套用）`);
      try { require('../../services/usage-telemetry').recordFeature('machine_backup'); } catch (_) { /* 不影響備份還原 */ }
      res.json(staged);
    } catch (err) {
      log.error('排程備份還原失敗', err);
      res.status(500).json({ ok: false, code: 'BACKUP_STAGE_FAILED', error: '無法排程還原備份，請檢查磁碟空間或權限。' });
    }
  });

  // ─── 取消已排程的還原（限本機桌面）───
  router.post('/backup/cancel-restore', requirePin, requireLoopback, (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const result = cancelPendingRestore({ dataDir });
      if (result.cancelled) log.info('已取消排程中的換機備份還原');
      res.json(result);
    } catch (err) {
      log.error('取消排程還原失敗', err);
      res.status(500).json({ ok: false, code: 'BACKUP_CANCEL_FAILED', error: '目前無法確認已取消。重新啟動前，請先排除檔案占用或權限問題，再按一次取消。' });
    }
  });

  // ─── 面板套用完待套用瀏覽器偏好後清除旗標 ───
  router.post('/backup/ack-client-prefs', requirePin, requireLoopback, (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const dismissLastResult = req.body?.dismissLastResult === true;
      // Closing a notice, including from an older panel, is never proof of preference delivery.
      const result = ackPendingClientPrefs({ dataDir, dismissLastResult, preservePending: dismissLastResult,
        receipt: typeof req.body?.receipt === 'string' ? req.body.receipt : null });
      if (!result.ok) return res.status(result.code === 'BACKUP_ACK_STALE' ? 409 : 503).json(result);
      res.json(result);
    } catch (err) {
      log.warn(`清除待套用前端偏好失敗：${err.message}`);
      res.status(500).json({ ok: false, code: 'BACKUP_ACK_FAILED', error: '無法更新還原狀態。' });
    }
  });

  return router;
}

const defaultRouter = createBackupRouter();
defaultRouter.createBackupRouter = createBackupRouter;
module.exports = defaultRouter;
