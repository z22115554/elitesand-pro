/**
 * API 路由 v3 (Phase 5)
 * 負責歌詞搜尋、音訊處理、YouTube 下載、播放清單匯出匯入等 HTTP 端點
 * 
 * Phase 5 增強：
 * - 歌詞檔案上傳（.lrc / .srt）
 * - 歌詞貼上解析
 * - 播放清單 JSON 匯出匯入
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const crypto = require('crypto');
const { sanitizeTrack } = require('../utils/track-schema');
const { mapConcurrent } = require('../utils/map-concurrent');
const path = require('path');
const { dataDir, downloadsDir } = require('../utils/app-paths');
const fs = require('fs');
let musicMetadataPromise = null;
function parseMusicFile(filePath) {
  if (!musicMetadataPromise) musicMetadataPromise = import('music-metadata');
  return musicMetadataPromise.then((mod) => mod.parseFile(filePath));
}

const { createLogger } = require('../utils/logger');
const log = createLogger('API');

const { LyricsEngine } = require('../services/lyrics-engine');
const AudioProcessor = require('../services/audio-processor');
const { autoParseLyrics, parseOffset } = require('../services/lrc-parser');
// PIN 存取控制（選用）：只套在會觸發下載/處理的路由，唯讀端點（cover/fonts/health）不套，
// 見 server/middleware/require-pin.js 開頭說明。
const requirePin = require('../middleware/require-pin');
const { isYouTubeUrl } = require('../utils/youtube-url');
const { getClientAddress, isLoopbackAddress } = require('../utils/pin-setup-policy');
const { classifyImportError, toImportTelemetryCode, makeRestoreTargetChangedError } = require('../utils/import-error');
const { decodeUploadedText } = require('../utils/decode-text');
const libraryStore = require('../services/library-store');
const { beginLocalAudioUpload } = require('../services/media-storage');
const usageTelemetry = require('../services/usage-telemetry');
const macBetaDiagnostics = require('../services/mac-beta-diagnostics');

// ─── Multer 設定（本地檔案上傳）───
const MAX_AUDIO_UPLOAD_FILES = 20;
const MAX_AUDIO_UPLOAD_FILE_MIB = 200;
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = downloadsDir;
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    // path.basename 防止 originalname 帶路徑穿越（如 "../../evil.mp3"）逃出 downloads 目錄
    const safeName = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8'));
    // 同名檔可能同時上傳，每個匯入必須獨占自己的音檔與封面。
    cb(null, `${crypto.randomBytes(9).toString('base64url')}-${safeName}`);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = ['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac', '.wma'];
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      const err = new Error(`不支援的音訊格式: ${ext}，僅支援 ${allowed.join(', ')}`);
      err.status = 400;
      cb(err);
    }
  },
  limits: { fileSize: MAX_AUDIO_UPLOAD_FILE_MIB * 1024 * 1024, files: MAX_AUDIO_UPLOAD_FILES },
});

const parseAudioUpload = upload.array('files', 50);
function receiveAudioUpload(req, res, next) {
  const release = beginLocalAudioUpload();
  if (!release) return res.status(409).json({
    error: '媒體位置已變更，重新啟動後再匯入音檔',
    code: 'MEDIA_MIGRATION_RESTART_REQUIRED',
  });
  try {
    parseAudioUpload(req, res, (error) => {
      if (!error) {
        // Keep the guard through library/cover writes even if the client closes
        // after sending the body. The route's finally releases it.
        req.releaseLocalAudioUpload = release;
        return next();
      }
      // Multer has rolled back files for the rejected batch.
      release();
      const code = error.code === 'LIMIT_FILE_COUNT' ? 'LOCAL_AUDIO_UPLOAD_TOO_MANY'
        : error.code === 'LIMIT_FILE_SIZE' ? 'LOCAL_AUDIO_UPLOAD_FILE_TOO_LARGE' : '';
      if (!code) return next(error);
      const limit = error.code === 'LIMIT_FILE_COUNT' ? MAX_AUDIO_UPLOAD_FILES : MAX_AUDIO_UPLOAD_FILE_MIB;
      log.warn(code);
      res.status(413).json({ error: '請求內容超過允許大小', code, limit });
    });
  } catch (error) {
    release();
    next(error);
  }
}

// ─── Multer 設定（歌詞檔案上傳）───
const lyricsStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(downloadsDir, 'lyrics');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    // path.basename 防止 originalname 帶路徑穿越（如 "../../evil.lrc"）逃出 downloads/lyrics 目錄
    const safeName = path.basename(Buffer.from(file.originalname, 'latin1').toString('utf8'));
    // Same-name lyric imports need independent temporary files, just like audio uploads.
    cb(null, `${crypto.randomBytes(9).toString('base64url')}-${safeName}`);
  },
});

const lyricsUpload = multer({
  storage: lyricsStorage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = ['.lrc', '.srt', '.vtt', '.txt', '.krc'];
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      const err = new Error(`不支援的歌詞格式: ${ext}，僅支援 .lrc / .srt / .vtt / .txt / .krc`);
      err.status = 400;
      cb(err);
    }
  },
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB 上限
});

// ─── 依功能分檔的子路由（server/routes/api/）───
router.use(require('./api/system'));
router.use(require('./api/display-assets'));
router.use(require('./api/alert-show-assets'));
router.use('/alert-designs', require('./api/alert-designs'));
router.use(require('./api/fonts'));
router.use(require('./api/separation'));
router.use(require('./api/audio-restore'));
router.use(require('./api/mac-beta-diag'));
router.use(require('./api/player-mode'));
router.use(require('./api/backup'));

// ─── 本地檔案上傳 ───
router.post('/upload', requirePin, receiveAudioUpload, async (req, res) => {
  const start = Date.now();
  try {
    if (!req.files || req.files.length === 0) {
      log.warn('上傳請求未包含任何檔案');
      return res.status(400).json({ error: '請上傳至少一個音訊檔案' });
    }

    log.info(`開始處理 ${req.files.length} 個上傳檔案`);
    async function processFile(item) {
      const warnings = [];
      const filePath = item.path;
      const metadata = await parseMusicFile(filePath);
      item.failureCode = 'LOCAL_AUDIO_PROCESS_FAILED';

      // file.originalname 由 busboy 以 latin1 解碼（把 UTF-8 位元組逐一當字元），中日文檔名會亂碼；
      // 落盤檔名（multer storage）已各自還原，這裡同樣先還原成 UTF-8 再用於歌名/歌手。
      const decodedName = item.name;
      const nameWithoutExt = path.basename(decodedName, path.extname(decodedName));
      // 沒有內嵌 ID3 標籤時，比照 YouTube 匯入從檔名自動拆歌手/歌名（如「周杰倫 - 稻香」）。
      const parsedName = AudioProcessor.parseVideoTitle(nameWithoutExt);
      const { title: embeddedTitle, artist: embeddedArtist } = metadata.common;

      const track = {
        id: path.basename(filePath, path.extname(filePath)),
        filename: path.basename(filePath),
        originalName: decodedName,
        // 明確標成本機匯入：音檔遺失時面板據此顯示「重新匯入」而不是「重新下載」。
        source: 'local',
        title: embeddedTitle || parsedName.title || nameWithoutExt,
        artist: embeddedArtist || parsedName.artist || '',
        album: metadata.common.album || '',
        duration: metadata.format.duration || 0,
        cover: null,
        lyrics: null,
        lyricsType: null,
        loudnessLufs: null,
      };

      // 檔案內嵌 ID3 標籤本身可能把歌手/歌名寫反（常見於歌詞網站下載的盜版聚合檔，
      // ID3 是來源端寫錯，不是我們解析錯）。跟 YouTube 匯入一樣，用已知歌手名單做
      // 一次校正。只比較兩個實際內嵌的欄位，不能把從檔名補出的另一欄一起對調。
      if (typeof embeddedTitle === 'string' && embeddedTitle.trim() &&
          typeof embeddedArtist === 'string' && embeddedArtist.trim() &&
          AudioProcessor.isKnownArtistName(embeddedTitle) && !AudioProcessor.isKnownArtistName(embeddedArtist)) {
        const swapped = track.artist; track.artist = track.title; track.title = swapped;
      }

      // 提取封面
      if (metadata.common.picture && metadata.common.picture.length > 0) {
        const pic = metadata.common.picture[0];
        const coverExtByMime = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
        const coverExt = coverExtByMime[String(pic.format || '').toLowerCase()] || 'jpg';
        const coverFilename = `${track.id}-cover.${coverExt}`;
        item.coverPath = path.join(downloadsDir, coverFilename);
        fs.writeFileSync(item.coverPath, pic.data);
        track.cover = `/api/cover/${coverFilename}`;
      }

      // 本地上傳同樣量整曲響度（失敗回 null），與網路歌詞搜尋重疊等待時間。
      const loudness = AudioProcessor.measureLoudnessQueued(filePath).catch(() => null);
      // 背景搜尋歌詞
      try {
        const lyricsResult = await LyricsEngine.search(track.artist, track.title, track.duration);
        if (lyricsResult) {
          track.lyrics = lyricsResult.lyrics;
          track.lyricsType = lyricsResult.type;

          // Phase 5: 解析 LRC offset 標籤
          if (lyricsResult.type === 'lrc' && lyricsResult.lyrics) {
            const lrcOffset = parseOffset(lyricsResult.lyrics);
            if (lrcOffset !== 0) {
              track.lrcOffset = lrcOffset;
            }
          }

          if (lyricsResult.parsedLyrics) {
            track.parsedLyrics = lyricsResult.parsedLyrics;
          }
          if (lyricsResult.source) track.lyricsSource = lyricsResult.source;
        }
      } catch (e) {
        log.warn(`LOCAL_AUDIO_LYRICS_LOOKUP_FAILED (${track.artist} - ${track.title}): ${e.message}`);
        warnings.push(`${track.title}：音訊已匯入，但自動歌詞搜尋失敗`);
      }

      track.loudnessLufs = await loudness;
      const clean = sanitizeTrack(track);
      if (!clean) throw new Error('無法建立歌曲資料');
      return { ...item, track: clean, warnings };
    }

    async function discardFile(item, code, error) {
      // 畫面只拿固定碼；日誌保留檔名與實際錯誤，logger 會遮蔽本機路徑。
      log.warn(`${code} (${item.name}): ${error?.message || error}`);
      for (const ownedPath of [item.path, item.coverPath].filter(Boolean)) {
        try {
          await fs.promises.unlink(ownedPath);
        } catch (cleanupError) {
          if (cleanupError.code !== 'ENOENT') log.warn(`LOCAL_AUDIO_CLEANUP_FAILED (${path.basename(ownedPath)}): ${cleanupError.message}`);
        }
      }
      return { name: item.name, code };
    }

    // At most two tracks hold metadata/cover buffers and search providers at once.
    // FFmpeg retains its existing global single-job lock.
    const processed = await mapConcurrent(req.files, 2, async (file) => {
      const item = {
        path: file.path,
        name: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        failureCode: 'LOCAL_AUDIO_READ_FAILED',
      };
      try {
        return await processFile(item);
      } catch (error) {
        return { failure: await discardFile(item, item.failureCode, error) };
      }
    });

    // Library-only and BGM uploads never enter the main playlist or playback.
    // Keep the library and response in the order in which the files were selected.
    const tracks = [], warnings = [], fileFailures = [];
    for (const item of processed) {
      if (!item.track) {
        fileFailures.push(item.failure);
        continue;
      }
      try {
        libraryStore.rememberImport(item.track);
      } catch (error) {
        if (libraryStore.peekEntry(item.track.id)?.filename !== item.track.filename) {
          fileFailures.push(await discardFile(item, 'LOCAL_AUDIO_LIBRARY_ADD_FAILED', error));
          continue;
        }
        log.warn(`LOCAL_AUDIO_LIBRARY_ADDED_FINALIZE_FAILED (${item.name}): ${error.message}`);
      }
      tracks.push(item.track);
      warnings.push(...item.warnings);
    }

    const duration = Date.now() - start;
    const failedFiles = fileFailures.map(({ name }) => name);
    log.info(`上傳處理完成: ${tracks.length} 首歌曲，${failedFiles.length} 首失敗 (${duration}ms)`);
    log.perf('upload', duration, { trackCount: tracks.length });
    macBetaDiagnostics.milestone('local_import', tracks.length ? 'ok' : 'failed');
    if (!tracks.length) return res.status(500).json({ error: '檔案處理失敗', failedFiles, fileFailures });
    res.json({ success: true, tracks, warnings, failedFiles, fileFailures });
  } catch (err) {
    const duration = Date.now() - start;
    log.error(`LOCAL_AUDIO_UPLOAD_FAILED (${duration}ms)`, err);
    macBetaDiagnostics.milestone('local_import', 'failed');
    res.status(500).json({ error: '檔案處理失敗' });
  } finally {
    req.releaseLocalAudioUpload();
  }
});

// ─── YouTube 連結處理 ───
// 瀏覽器與播放模式帳號都是本機的登入狀態。只接受明確的單次選擇，絕不轉交前端傳入的路徑或 Cookie。
function canUseLiveAuth(req) {
  return !req.body?.isBatch && !req.body?.twitchRequestId && !req.body?.requestedBy && isLoopbackAddress(getClientAddress(req));
}

function liveYouTubeAuth(req, res, playlist = false) {
  const body = req.body || {};
  const useAccount = body.useAccount === true;
  const requestedCookieBrowser = String(body.cookieBrowser || '').trim();
  const cookieBrowser = AudioProcessor.normalizeCookieBrowser(requestedCookieBrowser);
  if (requestedCookieBrowser && (!cookieBrowser || playlist)) {
    res.status(400).json({ error: '不支援的瀏覽器 Cookie 來源', code: 'INVALID_COOKIE_BROWSER' });
    return null;
  }
  if ((body.useAccount !== undefined && typeof body.useAccount !== 'boolean')
    || (useAccount && cookieBrowser)
    || ((useAccount || cookieBrowser) && (body.isBatch || body.twitchRequestId || body.requestedBy))) {
    res.status(400).json({ error: '請只為這次匯入選擇一種登入方式。', code: 'INVALID_YOUTUBE_AUTH' });
    return null;
  }
  if ((cookieBrowser || useAccount) && !isLoopbackAddress(getClientAddress(req))) {
    res.status(403).json(useAccount
      ? { error: '只能在這台電腦上使用已登入的帳號。', code: 'YOUTUBE_ACCOUNT_LOCAL_ONLY' }
      : { error: '瀏覽器登入狀態只能由這台電腦上的 Elitesand Pro 面板使用。', code: 'COOKIE_BROWSER_LOCAL_ONLY' });
    return null;
  }
  if (useAccount && body.accountGeneration !== undefined) {
    // 登入確認、預檢、下載之間可能已換帳號。由服務確認有登入，且仍是同一代。
    require('../services/player-mode-sources').accountScope(body.accountGeneration);
  }
  return { cookieBrowser, useAccount, accountGeneration: body.accountGeneration };
}

router.post('/youtube', requirePin, async (req, res) => {
  const start = Date.now();
  let repairTarget;
  try {
    const { url } = req.body;
    const auth = liveYouTubeAuth(req, res);
    if (!auth) return;
    if (!url) {
      log.warn('YouTube 請求缺少 URL');
      return res.status(400).json({ error: '請提供 YouTube 連結' });
    }

    // 驗證 YouTube URL 格式
    if (!isYouTubeUrl(url)) {
      log.warn(`無效的 YouTube URL 格式: ${url.substring(0, 100)}`);
      return res.status(400).json({ error: '請提供有效的 YouTube 連結（支援 youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ 等格式）' });
    }

    // 音檔遺失後的重新下載：只接受「網址的影片 id 就是那筆紀錄的影片」，避免拿別支影片
    // 蓋掉一首歌的歌詞與設定。驗證細節見 routes/api/audio-restore.js。
    const restoreTrackId = req.body.restoreTrackId ? String(req.body.restoreTrackId) : '';
    const restoreApi = restoreTrackId ? require('./api/audio-restore') : null;
    let restoreTargetCurrent;
    if (restoreApi) {
      const check = restoreApi.validateRestoreTarget(restoreTrackId, url);
      if (!check.ok) return res.status(check.status).json({ error: check.error, code: check.code });
      repairTarget = libraryStore.captureAudioRepairTarget(restoreTrackId);
      restoreTargetCurrent = () => repairTarget?.isCurrent() === true && restoreApi.validateRestoreTarget(restoreTrackId, url).ok;
    }

    if (auth.useAccount) usageTelemetry.recordFeature('youtube_account_backup');
    log.info(`處理 YouTube 連結: ${url}`);
    if (req.body.autoSeparate === true && !restoreTrackId && process.platform === 'win32'
        && require('../middleware/require-control-access').hasControlAccess(req)) {
      // 下載不必等預載。這裡不送檔名或網址，建立伴奏仍由原本的分離佇列負責。
      void require('../services/ai-separation').prepareForImport().catch(() => {});
    }
    let result = await AudioProcessor.processYouTube(url, {
      priority: 'interactive',
      requestId: req.body.requestId,
      isBatch: req.body.isBatch === true,
      forceReplace: req.body.forceReplace === true,
      ...auth,
      ...(restoreTrackId ? { restoreTrackId, restoreTargetCurrent } : {}),
    });
    // A shared or cached import result must not make this no-longer-authorized repair succeed.
    if (restoreTrackId && !restoreTargetCurrent()) throw makeRestoreTargetChangedError();
    // 快取命中（媒體庫那份音檔其實還在、只是清單那列的檔名過期）或併入同一支影片進行中的匯入：
    // 沒走到下載收尾，這裡補一次「掛回」，清單那幾列才會改指到現在的檔案。
    if (restoreTrackId && result && !result.duplicate && !result.restore) {
      result = restoreApi.relinkExisting(restoreTrackId, result);
    }
    // 落地前去重：伺服器發現這是「歌手+歌名」已存在的另一個 YouTube 上傳，交回客戶端問
    // 使用者要取代還是略過（批次匯入不會走到這裡，見 audio-processor.js 的 findByIdentity）。
    // 這不是失敗，用 200 回，不要走 classifyImportError 那條錯誤分類與遙測路徑。
    if (result && result.duplicate) {
      return res.json({ success: false, code: 'DUPLICATE_SONG', existing: result.existing });
    }
    const duration = Date.now() - start;
    log.info(`YouTube 處理完成: ${result.title || result.id} (${duration}ms)`);
    log.perf('youtube', duration, { title: result.title });
    const safeTrack = sanitizeTrack(result);
    if (!safeTrack) {
      // 下載本身成功但輸出格式不合預期——仍是一次匯入失敗，只是不在
      // classifyImportError 的分類範圍內，歸給 usage-telemetry 的 'other' 兜底碼。
      usageTelemetry.recordOutcome('import', false, 'other');
      return res.status(422).json({ error: '音訊處理結果格式無效' });
    }
    usageTelemetry.recordOutcome('import', true);
    res.json({ success: true, track: safeTrack, ...(result.restore ? { restore: result.restore } : {}) });
  } catch (err) {
    const duration = Date.now() - start;
    const classified = classifyImportError(err, req.body);
    if (classified.component === 'yt-dlp') {
      log.error(`YouTube 匯入失敗 [${classified.component}/${classified.stage}/${classified.code}] (${duration}ms)`);
    } else if (req.body?.useAccount || req.body?.cookieBrowser) {
      log.error(`YouTube 備援匯入失敗 [${classified.code}] (${duration}ms)`);
    } else {
      log.error(`YouTube 處理失敗 (${duration}ms)`, err);
    }
    // 使用者主動取消不是管線失敗，toImportTelemetryCode() 回傳 null 時完全不記錄
    // ——連 attempt 都不計，避免取消把「匯入到底穩不穩」的分母灌水。
    const telemetryCode = toImportTelemetryCode(classified.code);
    if (telemetryCode !== null) usageTelemetry.recordOutcome('import', false, telemetryCode);
    res.status(classified.status).json({
      error: classified.message,
      code: classified.code,
      recovery: classified.recovery,
      retryable: classified.retryable,
      browserCookieFallback: classified.browserCookieFallback === true && canUseLiveAuth(req),
      accountFallback: classified.browserCookieFallback === true && canUseLiveAuth(req),
      details: classified.technical,
    });
  } finally {
    repairTarget?.release();
  }
});

router.post('/youtube/cancel', requirePin, (req, res) => {
  const result = AudioProcessor.cancelImport(req.body?.requestId);
  res.status(result.ok ? 202 : 404).json(result);
});

// ─── YouTube 關鍵字搜尋：只讀扁平 metadata，不下載音訊 ───
router.post('/youtube/search', requirePin, async (req, res) => {
  const streaming = req.body?.stream === true;
  const requestId = typeof req.body?.requestId === 'string' && req.body.requestId.length > 0 && req.body.requestId.length <= 64
    ? req.body.requestId : `yt-search-${crypto.randomUUID()}`;
  const send = (message) => {
    if (res.destroyed || res.writableEnded) return;
    if (!res.headersSent) {
      res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
    }
    res.write(JSON.stringify(message) + '\n');
  };
  const disconnected = () => {
    if (!res.writableEnded) AudioProcessor.cancelImport(requestId);
  };
  if (streaming) res.on('close', disconnected);
  try {
    const result = await AudioProcessor.searchYouTube(req.body?.query, {
      limit: req.body?.limit,
      offset: req.body?.offset,
      requestId,
      includeMusic: req.body?.more !== true,
      ...(streaming ? { preferPublicPage: true, onUpdate: (update) => send({ type: 'update', success: true, ...update }) } : {}),
    });
    if (streaming) {
      send({ type: 'done', success: true, ...result });
      res.end();
    } else res.json({ success: true, results: result.results, hasMore: !!result.hasMore });
  } catch (err) {
    if (res.destroyed) return;
    if (streaming && res.headersSent) {
      send({ type: 'error', success: false, code: err.code || 'YOUTUBE_SEARCH_FAILED', error: err.message });
      res.end();
      return;
    }
    if (err.code === 'YOUTUBE_SEARCH_INVALID_QUERY') {
      return res.status(400).json({ success: false, code: err.code, error: err.message });
    }
    if (err.code === 'IMPORT_CANCELLED') {
      return res.status(499).json({ success: false, code: err.code, error: '搜尋已取消' });
    }
    const status = err.code === 'YOUTUBE_SEARCH_TIMEOUT' ? 504 : 502;
    log.warn(`YouTube 搜尋失敗 (${err.code || 'YOUTUBE_SEARCH_FAILED'})`);
    res.status(status).json({ success: false, code: err.code || 'YOUTUBE_SEARCH_FAILED', error: err.message });
  } finally { if (streaming) res.off('close', disconnected); }
});

// ─── YouTube 影片下載前檢查：只讀 metadata，不開始下載 ───
router.post('/youtube/inspect', requirePin, async (req, res) => {
  try {
    const { url } = req.body || {};
    if (!url || !isYouTubeUrl(url)) return res.status(400).json({ error: '請提供有效的 YouTube 連結' });
    const auth = liveYouTubeAuth(req, res);
    if (!auth) return;
    if (auth.useAccount) usageTelemetry.recordFeature('youtube_account_backup');
    const { allowLibraryHit, restoreTrackId, forceReplace, isBatch, twitchRequestId, requestedBy } = req.body;
    if (allowLibraryHit === true && !auth.useAccount && !auth.cookieBrowser &&
        !restoreTrackId && !forceReplace && !isBatch && !twitchRequestId && !requestedBy) {
      let local = AudioProcessor.findLocalYouTubeTrack(url);
      let cachedTrack = local && sanitizeTrack(local.track);
      let separationReady = false;
      if (req.body.autoSeparate === true && cachedTrack?.separationStatus === 'done') {
        const checked = cachedTrack;
        const valid = await AudioProcessor.canReuseSeparation(checked);
        // 讀標頭期間可能換檔、重新製作或修過歌詞，不把舊快照送回清單。
        local = AudioProcessor.findLocalYouTubeTrack(url);
        cachedTrack = local && sanitizeTrack(local.track);
        separationReady = valid && cachedTrack?.separationStatus === 'done'
          && cachedTrack.filename === checked.filename && cachedTrack.vocalsFile === checked.vocalsFile
          && cachedTrack.instrumentalFile === checked.instrumentalFile;
      }
      if (cachedTrack?.filename) {
        log.perf('youtube-cache', 0, { videoId: cachedTrack.id, hit: true });
        usageTelemetry.recordOutcome('import', true);
        return res.json({ success: true, assessment: local.assessment, cachedTrack, ...(separationReady ? { separationReady } : {}) });
      }
    }
    const assessment = await AudioProcessor.inspectYouTube(url, { requestId: req.body.requestId, ...auth });
    res.json({ success: true, assessment });
  } catch (err) {
    const classified = classifyImportError(err, req.body);
    if (classified.component === 'yt-dlp') log.warn(`YouTube 檢查失敗 [${classified.component}/${classified.stage}/${classified.code}]`);
    res.status(classified.status).json({
      error: classified.message,
      code: classified.code,
      recovery: classified.recovery,
      retryable: classified.retryable,
      browserCookieFallback: classified.browserCookieFallback === true && canUseLiveAuth(req),
      accountFallback: classified.browserCookieFallback === true && canUseLiveAuth(req),
    });
  }
});

// ─── YouTube 播放清單掃描：只回條目，下載仍由前端單工佇列逐首執行 ───
router.post('/youtube/playlist', requirePin, async (req, res) => {
  const start = Date.now();
  try {
    const { url } = req.body || {};
    const CONFIRM_THRESHOLD = 20;
    if (!url || !AudioProcessor.isPlaylistUrl(url)) {
      return res.status(400).json({ error: '請提供有效的 YouTube 播放清單連結（含 list= 參數）' });
    }

    const auth = liveYouTubeAuth(req, res, true);
    if (!auth) return;
    if (auth.useAccount) usageTelemetry.recordFeature('youtube_account_backup');
    // 選擇帳號只授權這次讀取清單，後續歌曲逐首匿名處理。
    const entries = await AudioProcessor.getPlaylistEntries(url, 300, auth);
    const total = entries.length;
    if (total === 0) return res.status(404).json({ error: '播放清單是空的或無法讀取' });

    log.info(`播放清單掃描完成: ${total} 首 (${Date.now() - start}ms)`);
    res.json({ success: true, entries, total, needsConfirm: total > CONFIRM_THRESHOLD, confirmThreshold: CONFIRM_THRESHOLD });
  } catch (err) {
    const classified = classifyImportError(err, req.body);
    log.error(`播放清單匯入失敗 [${classified.code}] (${Date.now() - start}ms)`);
    res.status(classified.status).json({
      error: classified.message, code: classified.code, recovery: classified.recovery,
      accountFallback: classified.code === 'PLAYLIST_NEEDS_ACCOUNT' && !req.body?.useAccount && canUseLiveAuth(req),
    });
  }
});

// ─── 歌詞搜尋 ───
router.post('/lyrics/search', requirePin, async (req, res) => {
  const start = Date.now();
  try {
    const { artist, title, duration } = req.body;

    // 驗證 title 為字串
    if (!title || typeof title !== 'string') {
      log.warn('歌詞搜尋缺少有效的歌名');
      return res.status(400).json({ error: '請提供有效的歌名（字串）' });
    }

    // 驗證 artist 為字串（如果提供）
    if (artist !== undefined && typeof artist !== 'string') {
      log.warn('歌詞搜尋 artist 參數非字串');
      return res.status(400).json({ error: '歌手名稱必須為字串' });
    }

    // 驗證 duration 為非負數（如果提供）
    if (duration !== undefined && (typeof duration !== 'number' || duration < 0)) {
      log.warn(`歌詞搜尋 duration 參數無效: ${duration}`);
      return res.status(400).json({ error: '時長必須為非負數字' });
    }

    log.info(`歌詞搜尋: ${artist || ''} - ${title} (時長: ${duration || 0}s)`);
    const result = await LyricsEngine.search(artist || '', title, duration || 0);
    const searchDuration = Date.now() - start;

    if (result) {
      log.info(`歌詞搜尋成功: ${title} (來源: ${result.source}, 耗時: ${searchDuration}ms)`);
      log.perf('lyrics-search', searchDuration, { title, source: result.source });
      res.json({ success: true, ...result, providerHealth: LyricsEngine.getProviderHealth() });
    } else {
      log.info(`歌詞搜尋未找到結果: ${title} (耗時: ${searchDuration}ms)`);
      res.json({ success: false, message: '找不到歌詞', providerHealth: LyricsEngine.getProviderHealth() });
    }
  } catch (err) {
    const duration = Date.now() - start;
    log.error(`歌詞搜尋失敗 (${duration}ms)`, err);
    res.status(500).json({ error: '歌詞搜尋失敗' });
  }
});

// ═══════════════════════════════════════════
// 歌詞選擇器：列出所有來源的候選歌詞供使用者挑選
// ═══════════════════════════════════════════

router.post('/lyrics/candidates', requirePin, async (req, res) => {
  const start = Date.now();
  const streaming = req.body?.stream === true;
  const controller = new AbortController();
  const send = (message) => {
    if (res.destroyed || res.writableEnded) return;
    if (!res.headersSent) {
      res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
    }
    res.write(JSON.stringify(message) + '\n');
  };
  // 畫面關掉選擇器／換歌／重新搜尋時會中斷連線：不再送、也不再等還沒回來的來源
  const disconnected = () => {
    if (!res.writableEnded) controller.abort();
  };
  try {
    const { artist, title, duration } = req.body;

    if (!title || typeof title !== 'string') {
      return res.status(400).json({ error: '請提供有效的歌名（字串）' });
    }
    if (artist !== undefined && typeof artist !== 'string') {
      return res.status(400).json({ error: '歌手名稱必須為字串' });
    }
    if (duration !== undefined && (typeof duration !== 'number' || duration < 0)) {
      return res.status(400).json({ error: '時長必須為非負數字' });
    }

    log.info(`歌詞選擇器查詢: ${artist || ''} - ${title}`);
    if (!streaming) {
      const candidates = await LyricsEngine.searchAllSources(artist || '', title, duration || 0);
      log.info(`歌詞選擇器：回傳 ${candidates.length} 個候選 (耗時: ${Date.now() - start}ms)`);
      return res.json({ success: true, candidates, providerHealth: LyricsEngine.getProviderHealth() });
    }

    // 邊查邊交（跟 YouTube 搜尋同一種 NDJSON 串流）：每個來源回來就送一行 update，全部回來送 done。
    // done 帶的 candidates／providerHealth 跟一次交出時完全相同，畫面拿去當快取。
    res.on('close', disconnected);
    const candidates = await LyricsEngine.searchAllSources(artist || '', title, duration || 0, {
      signal: controller.signal,
      onUpdate: (update) => send({ type: 'update', success: true, ...update }),
    });
    if (controller.signal.aborted) return;
    log.info(`歌詞選擇器：邊查邊交完成，共 ${candidates.length} 個候選 (耗時: ${Date.now() - start}ms)`);
    send({ type: 'done', success: true, candidates, providerHealth: LyricsEngine.getProviderHealth() });
    res.end();
  } catch (err) {
    log.error(`歌詞選擇器查詢失敗 (${Date.now() - start}ms)`, err);
    if (res.destroyed) return;
    if (streaming && res.headersSent) {
      send({ type: 'error', success: false, error: '歌詞選擇器查詢失敗' });
      res.end();
      return;
    }
    res.status(500).json({ error: '歌詞選擇器查詢失敗' });
  } finally {
    if (streaming) res.off('close', disconnected);
  }
});

// ═══════════════════════════════════════════
// Phase 5: 歌詞檔案上傳（.lrc / .srt）
// ═══════════════════════════════════════════

// 上傳／貼上的歌詞要跟線上搜尋到的歌詞走同一套整理（LyricsEngine.parseByType）：
// 同一時間戳的翻譯行併進 line.translation、HTML 實體解碼、合唱聲部標記、首尾製作資訊。
// 只用 autoParseLyrics 的話，雙語 LRC（網易雲下載的原文＋中文翻譯）會變成同一秒兩行，
// 顯示端換行時翻譯直接蓋掉原文；「Rock &amp; Roll」也會原樣顯示。
function engineParsedLines(content, type, fallbackLines) {
  try {
    const lines = LyricsEngine.parseByType(content, type);
    if (Array.isArray(lines) && lines.length) return lines.map((line) => ({ ...line }));
  } catch (err) {
    log.warn(`歌詞整理失敗，改用原始解析: ${err.message}`);
  }
  return fallbackLines;
}

router.post('/lyrics/upload', requirePin, lyricsUpload.single('lyrics'), (req, res) => {
  const start = Date.now();
  try {
    if (!req.file) {
      log.warn('歌詞上傳請求未包含檔案');
      return res.status(400).json({ error: '請上傳歌詞檔案' });
    }

    log.info(`處理歌詞上傳: ${req.file.originalname}`);
    const filePath = req.file.path;

    // 猜編碼讀取；UI locale 只用於無 BOM 純 CJK UTF-16 的保守 fallback，不影響 legacy 編碼判定。
    const fileBuffer = fs.readFileSync(filePath);
    const content = decodeUploadedText(fileBuffer, req.body?.locale);

    if (!content.trim()) {
      // 清理上傳的檔案
      try { fs.unlinkSync(filePath); } catch (_) {}
      log.warn('上傳的歌詞檔案為空');
      return res.status(400).json({ error: '歌詞檔案為空' });
    }

    // 逐字歌詞（酷狗 .krc、解密後的 KRC 文字、內部 KRC、增強 LRC）先轉成內部 KRC，保留逐字時間；
    // 其他格式照舊自動判斷。
    const wordLevel = LyricsEngine.normalizeImportedLyrics(content, fileBuffer);
    if (wordLevel && wordLevel.error) {
      try { fs.unlinkSync(filePath); } catch (_) {}
      log.warn(`KRC 歌詞檔解密失敗: ${req.file.originalname}`);
      return res.status(400).json({ error: '這個 .krc 檔無法解密，可能已損壞，或不是酷狗的歌詞檔' });
    }
    const lyricsText = wordLevel ? wordLevel.content : content;
    const parsed = wordLevel ? { type: 'krc', lines: wordLevel.lines, offset: wordLevel.offset } : autoParseLyrics(content);
    if (parsed.type === 'lrc') parsed.lines = LyricsEngine.parseLrc(content);

    if (parsed.lines.length === 0) {
      try { fs.unlinkSync(filePath); } catch (_) {}
      log.warn(`歌詞檔案解析無結果: ${req.file.originalname}`);
      return res.status(400).json({ error: '無法解析歌詞內容，請確認格式正確' });
    }

    // 清理上傳的檔案（不需要保留）
    try { fs.unlinkSync(filePath); } catch (_) {}

    const parsedLyrics = engineParsedLines(lyricsText, parsed.type, parsed.lines);
    const duration = Date.now() - start;
    log.info(`歌詞上傳解析完成: ${parsedLyrics.length} 行, 類型: ${parsed.type} (${duration}ms)`);
    log.perf('lyrics-upload', duration, { lineCount: parsedLyrics.length, type: parsed.type });

    res.json({
      success: true,
      lyrics: lyricsText,
      lyricsType: parsed.type,
      offset: parsed.offset,
      lineCount: parsedLyrics.length,
      parsedLyrics,
    });
  } catch (err) {
    log.error('歌詞上傳解析失敗', err);
    res.status(500).json({ error: '歌詞檔案解析失敗' });
  }
});

// ═══════════════════════════════════════════
// Phase 5: 歌詞貼上解析
// ═══════════════════════════════════════════

router.post('/lyrics/paste', requirePin, (req, res) => {
  const start = Date.now();
  try {
    const { content } = req.body;
    if (!content || !content.trim()) {
      log.warn('歌詞貼上請求內容為空');
      return res.status(400).json({ error: '請提供歌詞內容' });
    }

    // 驗證歌詞內容長度（最大 1MB）
    const MAX_LYRICS_PASTE_SIZE = 1024 * 1024; // 1MB
    if (typeof content === 'string' && content.length > MAX_LYRICS_PASTE_SIZE) {
      log.warn(`歌詞貼上內容過大: ${content.length} bytes (上限 1MB)`);
      return res.status(400).json({ error: '歌詞內容過大，請控制在 1MB 以內' });
    }

    if (typeof content !== 'string') {
      log.warn('歌詞貼上內容非字串');
      return res.status(400).json({ error: '歌詞內容必須為字串' });
    }

    log.info(`處理歌詞貼上: ${content.length} 字元`);
    // 貼上的逐字歌詞（解密後的 KRC 文字、內部 KRC、增強 LRC）一樣轉成內部 KRC，保留逐字時間。
    const wordLevel = LyricsEngine.normalizeImportedLyrics(content);
    const lyricsText = wordLevel && !wordLevel.error ? wordLevel.content : content;
    const parsed = wordLevel && !wordLevel.error ? { type: 'krc', lines: wordLevel.lines, offset: wordLevel.offset } : autoParseLyrics(content);
    if (parsed.type === 'lrc') parsed.lines = LyricsEngine.parseLrc(content);

    if (parsed.lines.length === 0) {
      log.warn('歌詞貼上解析無結果');
      return res.status(400).json({ error: '無法解析歌詞內容，請確認格式正確（支援 LRC / 逐字 KRC / SRT / 純文字）' });
    }

    const parsedLyrics = engineParsedLines(lyricsText, parsed.type, parsed.lines);
    const duration = Date.now() - start;
    log.info(`歌詞貼上解析完成: ${parsedLyrics.length} 行, 類型: ${parsed.type} (${duration}ms)`);

    res.json({
      success: true,
      lyrics: lyricsText,
      lyricsType: parsed.type,
      offset: parsed.offset,
      lineCount: parsedLyrics.length,
      parsedLyrics,
    });
  } catch (err) {
    log.error('歌詞貼上解析失敗', err);
    res.status(500).json({ error: '歌詞解析失敗' });
  }
});

// ─── 封面圖片服務 ───
router.get('/cover/:filename', require('../middleware/require-media-access').requireMediaAccess, (req, res) => {
  // 安全修正：防止路徑穿越（例如 ..%2F..%2F 讀取 downloads 以外的檔案），同 /audio/:filename 的作法
  const safeName = path.basename(req.params.filename);
  const resolvedDownloadsDir = path.resolve(downloadsDir);
  const coverPath = path.resolve(resolvedDownloadsDir, safeName);
  if (!coverPath.startsWith(resolvedDownloadsDir + path.sep)) {
    return res.status(400).json({ error: '無效的檔案名稱' });
  }
  if (fs.existsSync(coverPath)) {
    res.sendFile(coverPath);
  } else {
    log.warn(`封面不存在: ${safeName}`);
    res.status(404).json({ error: '封面不存在' });
  }
});

// ─── 播放列表管理 ───
router.get('/playlist', (req, res) => {
  res.json({ success: true, playlist: [] });
});

module.exports = router;
