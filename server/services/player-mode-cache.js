'use strict';

/**
 * 播放模式的音檔暫存（不是歌曲庫）。
 *
 * - 位置：<data>/player-cache/（不在 downloads 裡：歌曲庫的「清理音檔」與搬移媒體資料夾都不會碰到它）
 * - 一首一個 <影片 id>.<副檔名>（YouTube 原本的 opus／m4a，播放模式不轉 mp3；加進歌曲庫時才轉）；歌詞另存 <影片 id>.lyrics.json；封面縮圖 <影片 id>.thumb.jpg（有抓到才有，
 *   算進總大小、跟音檔一起被清掉）；index.json 記大小、最後播放時間、歌名等。
 * - 總大小超過上限（預設 3 GB）時，從「最久沒播」的開始刪；正在播與下一首永遠不刪。
 * - 重開程式後照用；索引裡有、檔案卻不見的項目在載入時丟掉；沒登記的半成品檔案一併清掉。
 */

const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { createJsonStore } = require('./json-store');
const { atomicWriteRaw } = require('./atomic-store-file');
const { createLogger } = require('../utils/logger');

const log = createLogger('PlayerCache');
const DEFAULT_CAP_BYTES = 3 * 1024 * 1024 * 1024;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
// 暫存資料夾裡我們自己產生的檔名（音檔、下載半成品、歌詞）。其他檔名一律不碰。
const OWNED_FILE_RE = /^([A-Za-z0-9_-]{6,20})\.(?:mp3|part(?:-Frag\d+)?|webm|m4a|mp4|opus|temp|ytdl|lyrics\.json|thumb\.(?:jpg|png|webp))$/i;
const THUMB_FILE_RE = /^([A-Za-z0-9_-]{6,20})\.thumb\.(?:jpg|png|webp)$/;
const MAX_THUMB_BYTES = 512 * 1024;
const META_FIELDS = ['title', 'artist', 'originalTitle', 'uploader', 'channel', 'channelId', 'duration', 'cover',
  'lyricsType', 'lyricsSource', 'hasLyrics', 'lrcOffset', 'loudnessLufs', 'url', 'performer', 'isCover', 'album'];

function cleanMeta(source = {}) {
  const meta = {};
  for (const key of META_FIELDS) {
    const value = source[key];
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'string') meta[key] = value.slice(0, 500);
    else if (typeof value === 'number' && Number.isFinite(value)) meta[key] = value;
    else if (typeof value === 'boolean') meta[key] = value;
  }
  return meta;
}

function lyricLevelOf(lyrics) {
  if (!lyrics) return 'none';
  const hasText = !!(lyrics.lyrics || (Array.isArray(lyrics.parsedLyrics) && lyrics.parsedLyrics.length));
  if (!hasText) return 'none';
  if (lyrics.lyricsType === 'krc') return 'word';
  if (Array.isArray(lyrics.parsedLyrics) && lyrics.parsedLyrics.some((line) => Array.isArray(line?.words) && line.words.length > 1)) return 'word';
  if (['lrc', 'srt', 'vtt', 'ttml'].includes(lyrics.lyricsType)) return 'line';
  if (Array.isArray(lyrics.parsedLyrics) && lyrics.parsedLyrics.some((line) => Number.isFinite(line?.time) && line.time > 0)) return 'line';
  return 'none';
}

function createPlayerCache({ dir, capBytes = DEFAULT_CAP_BYTES, now = () => Date.now() } = {}) {
  if (!dir) throw new Error('player cache 需要 dir');
  const entries = new Map();
  const lyricLevels = new WeakMap(); // entries evicted/reloaded also release their cached labels.
  const thumbnailQueue = new Map();
  let activeThumbnail = null;
  let cap = Number.isFinite(capBytes) && capBytes > 0 ? capBytes : DEFAULT_CAP_BYTES;
  let store = null;

  function ensureDir() { fs.mkdirSync(dir, { recursive: true }); }
  function audioPath(entry) { return path.join(dir, path.basename(entry.filename)); }
  function lyricsPath(videoId) { return path.join(dir, `${videoId}.lyrics.json`); }

  function diskStore() {
    if (!store) {
      ensureDir();
      store = createJsonStore({
        file: path.join(dir, 'index.json'),
        label: '播放暫存索引',
        defaultValue: () => ({}),
        serialize: (value) => ({ entries: value }),
        deserialize: (document) => document.entries,
        validate: (document) => !!document.entries && typeof document.entries === 'object' && !Array.isArray(document.entries),
        logger: log,
      });
    }
    return store;
  }

  function save() {
    return diskStore().save(Object.fromEntries(entries));
  }

  function thumbFile(entry) {
    return entry && entry.thumb ? path.join(dir, path.basename(entry.thumb)) : null;
  }

  function unlink(file, label) {
    try { fs.unlinkSync(file); } catch (error) {
      if (error.code === 'ENOENT') return true;
      if (label) log.warn(`刪除${label}失敗 [${error.code || 'UNKNOWN'}]`);
      else log.warn(`刪除暫存檔失敗：${error.message}`);
      return false;
    }
    return true;
  }

  function discardThumbnail(entry) {
    thumbnailQueue.delete(entry);
    if (activeThumbnail?.entry === entry) activeThumbnail.controller.abort();
  }

  function removeFiles(videoId, entry, { requireAudioRemoval = false } = {}) {
    const audio = entry ? audioPath(entry) : null;
    if (audio && !unlink(audio) && requireAudioRemoval) return false;
    for (const file of [lyricsPath(videoId), thumbFile(entry)]) {
      if (file) unlink(file);
    }
    return true;
  }

  function load() {
    for (const entry of entries.values()) discardThumbnail(entry);
    entries.clear();
    const disk = diskStore();
    const saved = disk.load() || {};
    for (const [videoId, entry] of Object.entries(saved)) {
      if (!VIDEO_ID_RE.test(videoId) || !entry || typeof entry.filename !== 'string') continue;
      const file = path.join(dir, path.basename(entry.filename));
      let bytes = 0;
      try { bytes = fs.statSync(file).size; } catch (_) { continue; }
      // 縮圖：檔名對得上這首、檔案還在、大小合理才算；不然當作沒有（之後會被當孤兒清掉）。
      let thumb = null;
      let thumbBytes = 0;
      if (typeof entry.thumb === 'string' && THUMB_FILE_RE.exec(path.basename(entry.thumb))?.[1] === videoId) {
        try {
          thumbBytes = fs.statSync(path.join(dir, path.basename(entry.thumb))).size;
          if (thumbBytes > 0 && thumbBytes <= MAX_THUMB_BYTES) thumb = path.basename(entry.thumb);
          else thumbBytes = 0;
        } catch (_) { thumbBytes = 0; }
      }
      entries.set(videoId, {
        videoId,
        filename: path.basename(entry.filename),
        bytes,
        ...(thumb ? { thumb, thumbBytes } : {}),
        addedAt: Number(entry.addedAt) || 0,
        lastPlayedAt: Number(entry.lastPlayedAt) || 0,
        meta: cleanMeta(entry.meta),
      });
    }
    // 沒登記的半成品（下載到一半就關程式）與孤兒歌詞檔。
    try {
      for (const name of fs.readdirSync(dir)) {
        const match = name.match(OWNED_FILE_RE);
        if (!match) continue;
        const entry = entries.get(match[1]);
        if (entry && (entry.filename === name || name === `${match[1]}.lyrics.json` || entry.thumb === name)) continue;
        try { fs.unlinkSync(path.join(dir, name)); } catch (_) { /* best effort */ }
      }
    } catch (_) { /* 資料夾還不存在 */ }
    // 清理有變更才持久化；乾淨重開不重寫索引，也不把前一份正常備份換成同一份。
    const normalized = Object.fromEntries(entries);
    if (!isDeepStrictEqual(saved, normalized)) disk.save(normalized);
    return entries.size;
  }

  /** 登記一首剛下載好的歌（track 是 AudioProcessor.fetchForPlayer 的結果，filename 在暫存資料夾裡）。 */
  function add(videoId, track) {
    if (!VIDEO_ID_RE.test(String(videoId || '')) || !track || !track.filename) throw new Error('無效的暫存項目');
    const filename = path.basename(track.filename);
    const bytes = fs.statSync(path.join(dir, filename)).size;
    const previous = entries.get(videoId);
    if (previous) {
      discardThumbnail(previous);
      if (previous.filename !== filename) removeFiles(videoId, previous);
    }
    const lyrics = {
      lyrics: typeof track.lyrics === 'string' ? track.lyrics : null,
      lyricsType: track.lyricsType || null,
      parsedLyrics: Array.isArray(track.parsedLyrics) ? track.parsedLyrics : null,
      lyricsSource: track.lyricsSource || null,
    };
    fs.writeFileSync(lyricsPath(videoId), JSON.stringify(lyrics));
    // 兼容已隨音檔交付的封面：只收這首自己的、大小合理的。
    let thumb = null;
    let thumbBytes = 0;
    const thumbName = typeof track.thumbnailFile === 'string' ? path.basename(track.thumbnailFile) : '';
    if (THUMB_FILE_RE.exec(thumbName)?.[1] === videoId) {
      try {
        thumbBytes = fs.statSync(path.join(dir, thumbName)).size;
        if (thumbBytes > 0 && thumbBytes <= MAX_THUMB_BYTES) thumb = thumbName;
        else { try { fs.unlinkSync(path.join(dir, thumbName)); } catch (_) { /* 已經不在 */ } thumbBytes = 0; }
      } catch (_) { thumbBytes = 0; }
    }
    if (previous?.thumb && previous.thumb !== thumb) { try { fs.unlinkSync(path.join(dir, previous.thumb)); } catch (_) { /* 已經不在 */ } }
    const entry = {
      videoId,
      filename,
      bytes,
      ...(thumb ? { thumb, thumbBytes } : {}),
      addedAt: now(),
      lastPlayedAt: previous ? previous.lastPlayedAt : 0,
      meta: cleanMeta({
        ...track,
        originalTitle: track.originalName || track.originalTitle,
        channel: track.uploader || track.channel,
        hasLyrics: !!(lyrics.lyrics || (lyrics.parsedLyrics && lyrics.parsedLyrics.length)),
      }),
    };
    entries.set(videoId, entry);
    save();
    return entry;
  }

  function storeThumbnail(entry, asset) {
    if (entries.get(entry.videoId) !== entry || entry.thumb || !asset) return false;
    const { filename, buffer } = asset;
    if (typeof filename !== 'string' || THUMB_FILE_RE.exec(filename)?.[1] !== entry.videoId || !Buffer.isBuffer(buffer)
      || !buffer.length || buffer.length > MAX_THUMB_BYTES || totalBytes() + buffer.length > cap) return false;

    const file = path.join(dir, filename);
    let created = false;
    try {
      const audio = fs.statSync(audioPath(entry));
      if (!audio.isFile() || audio.size !== entry.bytes) return false;
      const fd = fs.openSync(file, 'wx');
      created = true;
      try { fs.writeFileSync(fd, buffer); } finally { fs.closeSync(fd); }
    } catch (_) {
      if (created) unlink(file, '播放暫存封面');
      return false;
    }
    entry.thumb = filename;
    entry.thumbBytes = buffer.length;
    if (save()) return true;
    delete entry.thumb;
    delete entry.thumbBytes;
    unlink(file, '播放暫存封面');
    return false;
  }

  // 音檔交付後才排縮圖，一次只抓一張。未驗明暫存項目還在之前，縮圖不落地。
  async function drainThumbnails() {
    if (activeThumbnail || !thumbnailQueue.size) return;
    const [entry, { loadAsset, onReady }] = thumbnailQueue.entries().next().value;
    thumbnailQueue.delete(entry);
    const controller = new AbortController();
    activeThumbnail = { entry, controller };
    try {
      await Promise.resolve();
      if (controller.signal.aborted || totalBytes() >= cap) return;
      const asset = await loadAsset(controller.signal);
      if (!controller.signal.aborted && storeThumbnail(entry, asset)) onReady();
    } catch (_) {
      // 封面失敗仍可播放。
    } finally {
      activeThumbnail = null;
      void drainThumbnails();
    }
  }

  function queueThumbnail(entry, loadAsset, onReady) {
    if (entries.get(entry.videoId) !== entry || entry.thumb || activeThumbnail?.entry === entry
      || thumbnailQueue.has(entry) || totalBytes() >= cap) return;
    thumbnailQueue.set(entry, { loadAsset, onReady });
    void drainThumbnails();
  }

  /**
   * 播放模式先播、歌詞晚到：把背景找到的歌名、歌手與歌詞補進這首。已經被淘汰（不在暫存裡）就不補。
   * fields 是 AudioProcessor.fetchForPlayer 的 lateDetails（title／artist／lyrics／parsedLyrics…）。
   */
  function applyDetails(videoId, fields) {
    const entry = entries.get(videoId);
    if (!entry || !fields || typeof fields !== 'object') return null;
    const lyrics = {
      lyrics: typeof fields.lyrics === 'string' ? fields.lyrics : null,
      lyricsType: fields.lyricsType || null,
      parsedLyrics: Array.isArray(fields.parsedLyrics) ? fields.parsedLyrics : null,
      lyricsSource: fields.lyricsSource || null,
    };
    try { fs.writeFileSync(lyricsPath(videoId), JSON.stringify(lyrics)); } catch (_) { return null; }
    const { lyrics: _text, parsedLyrics: _parsed, ...rest } = fields;
    const meta = { ...entry.meta, ...rest };
    if (!Number.isFinite(fields.lrcOffset)) delete meta.lrcOffset;
    lyricLevels.delete(entry);
    entry.meta = cleanMeta({ ...meta, hasLyrics: !!(lyrics.lyrics || (lyrics.parsedLyrics && lyrics.parsedLyrics.length)) });
    save();
    return entry;
  }

  function readLyrics(videoId) {
    try {
      const data = JSON.parse(fs.readFileSync(lyricsPath(videoId), 'utf8'));
      return data && typeof data === 'object' ? data : null;
    } catch (_) { return null; }
  }

  // The panel only needs the level, not the full timed lyric. Still stat the
  // sidecar so a manual file removal or replacement refreshes the badge.
  function readLyricLevel(videoId) {
    const entry = entries.get(videoId);
    if (!entry) return 'none';
    let stat;
    try { stat = fs.statSync(lyricsPath(videoId), { bigint: true, throwIfNoEntry: false }); }
    catch (_) { /* Match readLyrics' unreadable-file fallback. */ }
    if (!stat?.isFile()) { lyricLevels.delete(entry); return 'none'; }
    const saved = lyricLevels.get(entry);
    if (saved && saved.mtimeNs === stat.mtimeNs && saved.ctimeNs === stat.ctimeNs
        && saved.size === stat.size && saved.ino === stat.ino && saved.dev === stat.dev) return saved.level;
    const lyrics = readLyrics(videoId);
    const level = lyricLevelOf(lyrics);
    if (lyrics) lyricLevels.set(entry, {
      level, mtimeNs: stat.mtimeNs, ctimeNs: stat.ctimeNs, size: stat.size, ino: stat.ino, dev: stat.dev,
    });
    else lyricLevels.delete(entry); // A transient read/parse failure may succeed on the next attempt.
    return level;
  }

  function writeLyrics(videoId, lyrics) {
    const entry = entries.get(videoId);
    if (!entry) return false;
    // Optional romanization must not destroy already readable lyrics if a write fails.
    try {
      if (!fs.existsSync(dir)) return false;
      atomicWriteRaw(lyricsPath(videoId), JSON.stringify(lyrics));
    } catch (_) { return false; }
    lyricLevels.delete(entry);
    return true;
  }

  function touch(videoId) {
    const entry = entries.get(videoId);
    if (!entry) return;
    entry.lastPlayedAt = now();
    save();
  }

  function totalBytes() {
    let total = 0;
    for (const entry of entries.values()) total += (entry.bytes || 0) + (entry.thumbBytes || 0);
    return total;
  }

  function remove(videoId, options) {
    const entry = entries.get(videoId);
    if (!entry || !removeFiles(videoId, entry, options)) return false;
    discardThumbnail(entry);
    entries.delete(videoId);
    return true;
  }

  /** 超過上限時，從最久沒播的開始刪（沒播過的以下載時間計）。protect 裡的影片 id 不刪。 */
  function evict({ protect = new Set() } = {}) {
    const evicted = [];
    let total = totalBytes();
    if (total <= cap) return evicted;
    const candidates = [...entries.values()]
      .filter((entry) => !protect.has(entry.videoId))
      .sort((a, b) => (a.lastPlayedAt || a.addedAt) - (b.lastPlayedAt || b.addedAt));
    for (const entry of candidates) {
      if (total <= cap) break;
      // Keep a busy audio file indexed with its metadata so a later eviction or manual clear can retry.
      if (!remove(entry.videoId, { requireAudioRemoval: true })) continue;
      total -= (entry.bytes || 0) + (entry.thumbBytes || 0);
      evicted.push(entry.videoId);
    }
    if (evicted.length) save();
    return evicted;
  }

  function clear({ protect = new Set(), onError } = {}) {
    const removed = [];
    for (const [videoId, entry] of entries) {
      if (protect.has(videoId)) continue;
      discardThumbnail(entry);
      // 音檔最後刪，避免只剩清除按鈕無法再找到的孤兒；能清的其他首繼續清。
      const thumb = thumbFile(entry);
      if (thumb && !unlink(thumb, '播放暫存封面')) { onError?.(); continue; }
      delete entry.thumb;
      delete entry.thumbBytes;
      if (!unlink(lyricsPath(videoId), '播放暫存歌詞')) { onError?.(); continue; }
      if (!unlink(audioPath(entry), '播放暫存音檔')) {
        lyricLevels.delete(entry);
        delete entry.meta.lyricsType;
        delete entry.meta.lyricsSource;
        delete entry.meta.lrcOffset;
        entry.meta.hasLyrics = false;
        onError?.();
        continue;
      }
      entries.delete(videoId);
      removed.push(videoId);
    }
    if (!save()) onError?.();
    return removed;
  }

  return {
    dir,
    load,
    add,
    has: (videoId) => entries.has(videoId),
    get: (videoId) => entries.get(videoId) || null,
    filePath: (videoId) => (entries.has(videoId) ? audioPath(entries.get(videoId)) : null),
    thumbPath: (videoId) => thumbFile(entries.get(videoId)),
    queueThumbnail,
    applyDetails,
    readLyrics,
    readLyricLevel,
    writeLyrics,
    touch,
    evict,
    clear,
    remove: (videoId) => { const ok = remove(videoId); if (ok) save(); return ok; },
    usage: () => ({ bytes: totalBytes(), count: entries.size, capBytes: cap }),
    setCap(bytes) { if (Number.isFinite(bytes) && bytes > 0) cap = bytes; return cap; },
    ids: () => [...entries.keys()],
  };
}

module.exports = { createPlayerCache, DEFAULT_CAP_BYTES, VIDEO_ID_RE, lyricLevelOf };
