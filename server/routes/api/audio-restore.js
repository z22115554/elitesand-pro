/**
 * API 路由：音檔遺失時把音檔掛回同一筆媒體庫紀錄。
 * - POST /api/library/:id/reattach：使用者自己匯入的檔案遺失 → 重新選檔（或拖到那一列）。
 * - validateRestoreTarget()／relinkExisting()：給 /api/youtube 的 restoreTrackId（重新下載）用。
 *
 * 兩條路都掛 requirePin（鐵則 15：會寫入本機檔案／觸發下載），也就是只有通過存取控制的
 * 面板／遙控器能用；OBS 來源頁是唯讀 client，連 socket 事件都送不進來，HTTP 也過不了 PIN。
 */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const requirePin = require('../../middleware/require-pin');
const { downloadsDir } = require('../../utils/app-paths');
const libraryStore = require('../../services/library-store');
const audioRestore = require('../../services/audio-restore');
const { beginLocalAudioUpload } = require('../../services/media-storage');
const { extractVideoId } = require('../../utils/youtube-url');
const { createLogger } = require('../../utils/logger');

const log = createLogger('API');
const ALLOWED_EXT = ['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac', '.wma'];

let musicMetadataPromise = null;
function parseMusicFile(filePath) {
  if (!musicMetadataPromise) musicMetadataPromise = import('music-metadata');
  return musicMetadataPromise.then((mod) => mod.parseFile(filePath));
}

// 跟 /api/upload 同一套落盤規則：只用 basename（防路徑穿越），前面加亂數避免撞名。
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (!fs.existsSync(downloadsDir)) fs.mkdirSync(downloadsDir, { recursive: true });
      cb(null, downloadsDir);
    },
    filename: (req, file, cb) => {
      const safeName = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8'));
      cb(null, `${crypto.randomBytes(9).toString('base64url')}-${safeName}`);
    },
  }),
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXT.includes(ext)) return cb(null, true);
    const err = new Error(`不支援的音訊格式: ${ext}，僅支援 ${ALLOWED_EXT.join(', ')}`);
    err.status = 400;
    return cb(err);
  },
  limits: { fileSize: 200 * 1024 * 1024, files: 1 },
});

/** 重新下載前的檢查：那筆紀錄存在，而且網址的影片 id 跟紀錄的是同一支。 */
function validateRestoreTarget(trackId, url) {
  const entry = libraryStore.peekEntry(trackId);
  if (!entry) return { ok: false, status: 404, code: 'RESTORE_TARGET_MISSING', error: '這首歌已不在媒體庫裡，無法重新下載' };
  const requested = extractVideoId(url);
  const recorded = extractVideoId(libraryStore.recoveryUrlFor(entry) || '')
    || (typeof entry.videoId === 'string' ? entry.videoId : null);
  if (!requested || !recorded || requested !== recorded) {
    return { ok: false, status: 400, code: 'RESTORE_URL_MISMATCH', error: '重新下載的網址跟這首歌原本的來源不同' };
  }
  return { ok: true, entry };
}

/** 媒體庫那份音檔其實在（快取命中）：只要把清單那幾列改指到它即可，衍生資料照常檢查。 */
function relinkExisting(trackId, result) {
  const entry = libraryStore.getEntry(trackId);
  if (!entry || !entry.filename || !libraryStore.audioExists(entry.filename)) return result;
  const restore = audioRestore.applyRestoredAudio(trackId, {
    filename: entry.filename,
    duration: entry.duration,
    previous: audioRestore.snapshotEntry(trackId),
    via: 'relink',
  });
  return { ...entry, id: String(trackId), restore };
}

function discard(file) {
  if (!file?.path) return;
  return fs.promises.unlink(file.path).catch((err) => {
    if (err.code !== 'ENOENT') log.warn(`無法清理重新匯入的暫存檔 ${path.basename(file.path)}: ${err.message}`);
  });
}

// 僅在短 RIFF/WAVE 無時長時確認 data 標頭後連一個位元組也沒有。
// 不用時長、格式辨識或響度失敗推斷壞檔；串流檔也可能有資料但未回填長度。
function hasEmptyWaveData(bytes) {
  if (bytes.toString('latin1', 0, 4) !== 'RIFF') return false;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const tag = bytes.toString('latin1', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    offset += 8;
    if (tag === 'data') return offset === bytes.length;
    if (tag === 'LIST' && bytes.toString('latin1', offset, offset + 4) === 'wavl') return false;
    offset += length + (length % 2); // RIFF 奇數長度區塊尾端補一位
  }
  return false;
}

const parseReattachUpload = upload.single('file');

function receiveReattachUpload(req, res, next) {
  const release = beginLocalAudioUpload();
  if (!release) return res.status(409).json({
    ok: false,
    code: 'MEDIA_MIGRATION_RESTART_REQUIRED',
    error: '媒體位置已變更，重新啟動後再匯入音檔',
  });

  try {
    parseReattachUpload(req, res, (err) => {
      if (err) {
        // Multer has finished rolling back an invalid or disconnected upload.
        release();
        return res.status(err.status || 400).json({ ok: false, code: 'INVALID_FILE', error: err.message });
      }
      // The file is in the old downloadsDir until validation/cleanup or restore finalization.
      req.releaseLocalAudioUpload = release;
      return next();
    });
  } catch (err) {
    release();
    return next(err);
  }
}

router.post('/library/:id/reattach', requirePin, receiveReattachUpload, async (req, res) => {
  const trackId = String(req.params.id || '');
  const file = req.file;
  try {
    const entry = libraryStore.peekEntry(trackId);
    if (!entry) { await discard(file); return res.status(404).json({ ok: false, code: 'NOT_FOUND', error: '這首歌已不在媒體庫裡' }); }
    if (!file) return res.status(400).json({ ok: false, code: 'NO_FILE', error: '請選擇一個音訊檔案' });
    if (entry.filename && libraryStore.audioExists(entry.filename)) {
      await discard(file);
      return res.status(409).json({ ok: false, code: 'AUDIO_NOT_MISSING', error: '這首歌的音檔還在，不需要重新匯入' });
    }
    async function unreadable() {
      await discard(file);
      log.warn('重新匯入無法讀取的音訊檔案 [UNREADABLE_AUDIO]');
      return res.status(400).json({ ok: false, code: 'UNREADABLE_AUDIO', error: '無法讀取這個音訊檔案' });
    }
    if (file.size === 0) return await unreadable();
    let duration = 0;
    try {
      const metadata = await parseMusicFile(file.path);
      duration = Number(metadata?.format?.duration) || 0;
      if (!duration && metadata?.format?.container === 'WAVE' && file.size <= 64 * 1024
        && hasEmptyWaveData(await fs.promises.readFile(file.path))) return await unreadable();
    } catch (error) {
      return await unreadable();
    }
    const check = audioRestore.compareDuration(entry.duration, duration);
    const confirmed = req.body?.confirmDurationMismatch === '1' || req.body?.confirmDurationMismatch === 'true';
    if (check.mismatch && !confirmed) {
      // 長度差太多多半是選錯檔：先不掛回，讓使用者確認。檔案刪掉，確認後重新送一次。
      await discard(file);
      return res.status(409).json({
        ok: false,
        code: 'DURATION_MISMATCH',
        previousDuration: check.previous,
        newDuration: check.current,
        error: '選的檔案長度跟原本不同',
      });
    }
    const AudioProcessor = require('../../services/audio-processor');
    const loudnessLufs = await AudioProcessor.measureLoudnessQueued(file.path).catch(() => null);
    const restore = audioRestore.applyRestoredAudio(trackId, {
      filename: path.basename(file.path),
      duration,
      loudnessLufs,
      previous: audioRestore.snapshotEntry(trackId),
      via: 'reimport',
    });
    return res.json({ ok: true, restore });
  } catch (error) {
    await discard(file);
    log.error(`重新匯入音檔失敗 id=${trackId}`, error);
    return res.status(500).json({ ok: false, code: 'REATTACH_FAILED', error: '重新匯入失敗' });
  } finally {
    req.releaseLocalAudioUpload?.();
  }
});

router.validateRestoreTarget = validateRestoreTarget;
router.relinkExisting = relinkExisting;

module.exports = router;
