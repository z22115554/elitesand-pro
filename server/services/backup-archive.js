'use strict';

/**
 * 換機本機備份封裝與驗證（Step 1：本機匯出／還原，不需帳號）。
 *
 * 安全設計原則：
 * - 嚴格白名單：只打包使用者創作／設定／媒體庫中繼資料與歌詞；憑證、登入狀態、PIN、
 *   裝置配對、中繼密鑰、音檔、分離軌、AI 模型與執行期快取一律拒絕進入封存檔。
 * - state.json 採欄位白名單挑出（絕不整檔複製），並額外做遞迴敏感鍵過濾作防禦深度。
 * - 讀取還原檔前先檢驗 zip-slip 路徑穿越、解壓上限（防 zip-bomb）、格式版本與白名單路徑。
 */

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { compareVersions } = require('../utils/version-compare');
const { KNOWN_LYRIC_SOURCES, sanitizeOffsetsBySource } = require('../utils/track-schema');
const { CURRENT_STATE_SCHEMA_VERSION } = require('./state-migrations');

const BACKUP_FORMAT_VERSION = 1;
const BACKUP_APP_ID = 'elitesand-pro';

const MAX_ZIP_BYTES = 128 * 1024 * 1024;          // 128 MiB 壓縮檔上限
const MAX_UNCOMPRESSED_BYTES = 256 * 1024 * 1024; // 256 MiB 解壓後總大小上限（防 zip-bomb）
const MAX_ZIP_ENTRIES = 25000;                    // 支援 10k 歌曲歌詞＋素材
const MAX_MANIFEST_BYTES = 10 * 1024 * 1024;    // 還原讀取 manifest.json 的上限
const MAX_ASSET_DIR_BYTES = 64 * 1024 * 1024;     // 單一素材資料夾匯出上限 64 MiB
const MAX_CLIENT_PREF_VALUE_BYTES = 128 * 1024;   // 單一 localStorage 值上限

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const ALERT_IMAGE_EXTS = new Set(['.png', '.webp']);

// 允許從 state.json 匯出的頂層欄位白名單（不含即時播放狀態、裝置設定、密碼／雜湊）。
const STATE_WHITELIST_KEYS = Object.freeze([
  'schemaVersion',
  'savedAt',
  'playlist',
  'style',
  'styleOverrides',
  'romanizationMode',
  'showRomanization',
  'metronomeEnabled',
  'outroPauseFinishSec',
  'lyricSettings',
  'templateSettings',
  'setlistSettings',
  'nowPlayingSettings',
  'overlayShowSettings',
  'donationTiers',
  'alertShowSettings',
  'trackOffsets',
  'trackSyncConfirmed',
  'manualLyrics',
  'trackPitch',
  'trackSpeed',
  'trackVolume',
  'trackTemplate',
  'trackJizuraSalt',
  'obsLocale',
  'panelLocale',
  'setlistTheme',
  'setlistLayout',
  'setlistIdleLayout',
  'setlistTemplateStyles',
  'twitchReplySettings',
  'twitchRequestSettings',
  'twitchRewardSettings',
  'shortcuts',
  'quickTemplates',
  'practiceOptions',
  'prompterSettings',
  'bgmSettings',
  'oneTimeFixes',
  'oneTimeMigrations',
  'jizuraNoLeftRight',
]);

// 瀏覽器 localStorage 安全白名單：僅純介面與操作偏好，絕不含 PIN、配對權杖、OBS 密碼、硬體裝置。
const CLIENT_PREFS_WHITELIST = Object.freeze([
  'vk-theme',
  'elitesand-ui-locale',
  'elitesand-hotkeys-v1',
  'elitesand.quickTemplates.v1',
  'elitesand.templateMemory.v1',
  'elitesand.importPrefs',
  'elitesand-practice-prefs',
  'es-prompter-appearance',
  'elitesand.prompter.notesOpen',
  'elitesand.templatePreviews',
  'vk-preview-bg',
  'vk-continuous',
  'vk-per-song-volume',
  'vk-volume',
  'vk-normalization',
  'vk-separation-vocals-volume',
  'elitesand.player.volume',
  'elite-library-view-mode',
  'sls-custom-styles',
  'elitesand:obs-live-backdrop',
  'elitesand-season-theme',
  'elitesand.vocal.profiles.1', // 人聲混音：自訂音色（不含裝置）
  'elitesand.vocal.scenes.1', // 人聲混音：講話／唱歌／單曲的音色指派
]);
const CLIENT_PREFS_SET = new Set(CLIENT_PREFS_WHITELIST);

// 允許匯出／還原的 dataDir 單一檔案白名單（依相容性列出；不存在即略過）
const WHITELIST_DATA_FILES = Object.freeze([
  'state.json',
  'library.json',
  'playlists.json',
  'bgm-playlist.json',
  'song-notes.json',
  'song-keys.json',
  'practice-history.json',
  'practice-challenges.json',
  'practice-overlay.json',
  'overlay-show-settings.json',
  'typewriter-stickers-hidden.json',
  'player-mode.json',
]);

// 允許匯出／還原的 dataDir 子目錄白名單
const WHITELIST_DATA_DIRS = Object.freeze([
  'library-lyrics',
  'backgrounds',
  'alert-show',
  'typewriter-stickers',
  'custom-templates',
]);

// 敏感鍵名偵測（防禦深度：即使未來某物件誤塞敏感欄位也不得寫出；涵蓋 camelCase 複合名稱）
const SECRET_KEY_RE = /(?:pinHash|obsWsPassword|password|passwd|secret|token|cookie|privateKey|sealed|(?:^|[_-])auth(?:$|[_-])|Auth(?:Token|Secret|Key|Hash))/i;
const MACHINE_STATE_KEY_RE = /^(?:isPlaying|currentTime|currentTrackIndex|currentTrack|currentTrackStarted|playback|session|sungHistory|playedEntryIds|lastPlayedEntryId|rendererRecoveryPending|audioDevice.*|dualAudio.*|micLatency.*|obsWsPassword|pinHash)$/i;

// 明確排除的檔名／前綴（雙重防護：即使誤加到某處也絕不會被封裝或覆寫）
const EXCLUDED_FILENAME_RES = [
  /(?:^|\/)[^/]*-auth[^/]*$/i,
  /\.sealed$/i,
  /(?:^|\/)auth\.json$/i,
  /(?:^|\/)pin[^/]*$/i,
  /(?:^|\/)device-access\.json$/i,
  /(?:^|\/)install-id[^/]*$/i,
  /(?:^|\/)(?:public-request|song-request-relay)[^/]*$/i,
  /(?:^|\/)twitch-(?:history|requests|session|refund-retries)\.json$/i,
  /(?:^|\/)nekolive-state\.json$/i,
  /(?:^|\/)usage-telemetry\.json$/i,
  /(?:^|\/)eula-acceptance\.json$/i,
  /(?:^|\/)announcement-[^/]*$/i,
  /(?:^|\/)\.session-marker$/i,
  /(?:^|\/)import-temp-registry\.json$/i,
  /(?:^|\/)update-[^/]*$/i,
  /(?:^|\/)custom-templates\/dev-mode\.json$/i,
];

const GENERIC_FONT_FAMILIES = new Set([
  'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui',
  'ui-sans-serif', 'ui-serif', 'ui-monospace', 'inherit', 'initial', 'unset', 'default', '',
]);

function isExcludedRelativePath(rel) {
  const normalized = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  return EXCLUDED_FILENAME_RES.some((re) => re.test(normalized));
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** 遞迴剝除任何可疑密鑰／密碼欄位（防禦深度）。 */
function stripSecretKeysDeep(value, depth = 0) {
  if (depth > 20 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => stripSecretKeysDeep(item, depth + 1));
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (SECRET_KEY_RE.test(k)) continue;
    out[k] = stripSecretKeysDeep(v, depth + 1);
  }
  return out;
}

/** 清理單首 track（移除本機分離軌與暫存絕對路徑，保留歌詞／設定／YouTube 連結）。 */
function sanitizeTrackForBackup(raw) {
  if (!isPlainObject(raw)) return null;
  const clean = {};
  const KEEP_FIELDS = [
    'id', 'entryId', 'url', 'videoId', 'title', 'artist', 'performer', 'uploader',
    'isCover', 'artistConfidence', 'needsArtistConfirmation', 'artistCandidates',
    'album', 'originalName', 'cover', 'duration', 'source', 'filename',
    'lyrics', 'lyricsType', 'lyricsSource', 'lyricsSuspect', 'parsedLyrics',
    'lrcOffset', 'lyricsDurationVerified', 'loudnessLufs',
    'pitchShift', 'playbackRate', 'songKey',
    'playCount', 'lastPlayed',
  ];
  for (const field of KEEP_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(raw, field)) continue;
    const val = raw[field];
    if (val === undefined) continue;
    if (field === 'filename' && typeof val === 'string') {
      // 只保留安全檔名（去掉任何本機目錄前綴）
      const base = path.basename(val);
      if (base && base === val && !/[\\/:\x00]/.test(base)) clean.filename = base;
      continue;
    }
    clean[field] = stripSecretKeysDeep(val);
  }
  // 每個既有歌詞來源的使用者偏移是可移轉的設定；不匯出任意來源名稱或非數字值。
  const sourceOffsets = raw.lyricsOffsetsBySource;
  if (isPlainObject(sourceOffsets)) {
    const knownOffsets = {};
    for (const source of KNOWN_LYRIC_SOURCES) {
      if (Object.hasOwn(sourceOffsets, source) && Number.isFinite(sourceOffsets[source])) {
        knownOffsets[source] = sourceOffsets[source];
      }
    }
    const offsets = sanitizeOffsetsBySource(knownOffsets);
    if (offsets) clean.lyricsOffsetsBySource = stripSecretKeysDeep(offsets);
  }
  // 明確重置本機分離軌狀態（分離軌屬於本機衍生快取，不進備份包）
  if (Object.prototype.hasOwnProperty.call(raw, 'separationStatus') || raw.vocalsFile || raw.instrumentalFile) {
    clean.vocalsFile = null;
    clean.instrumentalFile = null;
    clean.separationStatus = 'none';
  }
  return clean;
}

/** 依嚴格白名單挑出 state.json 欄位。絕不直接複製原檔。 */
function sanitizeStateForBackup(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  for (const key of STATE_WHITELIST_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    if (MACHINE_STATE_KEY_RE.test(key) || SECRET_KEY_RE.test(key)) continue;
    const val = raw[key];
    if (val === undefined) continue;
    if (key === 'playlist') {
      out.playlist = Array.isArray(val) ? val.map(sanitizeTrackForBackup).filter(Boolean) : [];
    } else if (key === 'bgmSettings' && isPlainObject(val)) {
      out.bgmSettings = { ...stripSecretKeysDeep(val), playing: false };
    } else if (key === 'oneTimeFixes' || key === 'oneTimeMigrations') {
      out[key] = stripSecretKeysDeep(val);
    } else {
      out[key] = stripSecretKeysDeep(val);
    }
  }
  if (!Number.isInteger(out.schemaVersion)) out.schemaVersion = CURRENT_STATE_SCHEMA_VERSION;
  out.savedAt = Number.isFinite(out.savedAt) ? out.savedAt : Date.now();
  return out;
}

/** 清理 library.json：保留 schemaVersion 與 entries 中繼資料，剝除分離軌與暫存路徑。 */
function sanitizeLibraryForBackup(raw) {
  if (!isPlainObject(raw)) return null;
  const hasWrapper = isPlainObject(raw.entries);
  const rawEntries = hasWrapper ? raw.entries : raw;
  const entries = {};
  const localOnlyTracks = [];
  for (const [id, entry] of Object.entries(rawEntries)) {
    if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
    const clean = sanitizeTrackForBackup(entry);
    if (!clean) continue;
    // 舊手編歌詞可能只剩曲庫記錄；換機後仍不可被批次升級或重洗覆寫。
    if (Object.hasOwn(entry, 'lyricsEdited') && entry.lyricsEdited === true) clean.lyricsEdited = true;
    entries[id] = clean;
    const hasYoutubeUrl = typeof clean.url === 'string' && /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(clean.url);
    if (clean.source === 'local' || (!hasYoutubeUrl && !clean.videoId)) {
      localOnlyTracks.push({
        id: String(clean.id || id),
        title: String(clean.title || clean.originalName || id),
        artist: String(clean.artist || ''),
        originalName: String(clean.originalName || ''),
      });
    }
  }
  const doc = hasWrapper
    ? { schemaVersion: Number.isInteger(raw.schemaVersion) ? raw.schemaVersion : 2, entries }
    : { schemaVersion: 2, entries };
  return { document: doc, songCount: Object.keys(entries).length, localOnlyTracks };
}

/** 清理 player-mode.json：僅保留模式偏好、點歌設定、收藏歌單與歌詞／偏移記憶，不含即時播放佇列。 */
function sanitizePlayerModeForBackup(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  if (Number.isInteger(raw.schemaVersion)) out.schemaVersion = raw.schemaVersion;
  if (typeof raw.mode === 'string' && (raw.mode === 'live' || raw.mode === 'player')) out.mode = raw.mode;
  if (typeof raw.requestMode === 'string' && ['off', 'review', 'auto'].includes(raw.requestMode)) out.requestMode = raw.requestMode;
  if (typeof raw.autoplay === 'boolean') out.autoplay = raw.autoplay;
  if (Array.isArray(raw.playlists)) out.playlists = stripSecretKeysDeep(raw.playlists);
  if (isPlainObject(raw.memory)) out.memory = stripSecretKeysDeep(raw.memory);
  return Object.keys(out).length ? out : null;
}

/** 清理瀏覽器 localStorage 偏好快照（嚴格白名單＋額外剝除硬體裝置欄位）。 */
function sanitizeClientPrefs(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!CLIENT_PREFS_SET.has(key)) continue;
    if (typeof value !== 'string') continue;
    if (Buffer.byteLength(value, 'utf8') > MAX_CLIENT_PREF_VALUE_BYTES) continue;
    if (key === 'elitesand-practice-prefs') {
      try {
        const parsed = JSON.parse(value);
        if (isPlainObject(parsed)) {
          const safe = {};
          if (typeof parsed.allowOctave === 'boolean') safe.allowOctave = parsed.allowOctave;
          if (typeof parsed.showContour === 'boolean') safe.showContour = parsed.showContour;
          if (typeof parsed.scoreMode === 'string') safe.scoreMode = parsed.scoreMode;
          out[key] = JSON.stringify(safe);
        }
      } catch (_) { /* 略過無效 JSON */ }
      continue;
    }
    out[key] = value;
  }
  return out;
}

/** 從 state 與 clientPrefs 中找出使用者指定的字型名稱（換機後提醒補裝字型）。 */
function extractReferencedFonts(state, clientPrefs) {
  const found = new Set();
  function addFont(value) {
    if (typeof value !== 'string') return;
    // 取 CSS font-family 串的第一個字型名
    const first = value.split(',')[0].trim().replace(/^['"]+|['"]+$/g, '').trim();
    if (!first || GENERIC_FONT_FAMILIES.has(first.toLowerCase())) return;
    found.add(first);
  }
  function walk(obj, depth = 0) {
    if (depth > 12 || !obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) { obj.forEach((item) => walk(item, depth + 1)); return; }
    for (const [k, v] of Object.entries(obj)) {
      if ((k === 'fontFamily' || k === 'font' || k === 'lyricFont' || k === 'titleFont') && typeof v === 'string') {
        addFont(v);
      } else if (v && typeof v === 'object') {
        walk(v, depth + 1);
      }
    }
  }
  if (state) walk(state);
  if (clientPrefs && typeof clientPrefs['es-prompter-appearance'] === 'string') {
    try { walk(JSON.parse(clientPrefs['es-prompter-appearance'])); } catch (_) { /* ignore */ }
  }
  return [...found].sort();
}

function readJsonSafe(filePath, fsImpl = fs, onFileReadFailed) {
  let verifiedFile = false;
  let text;
  try {
    if (!fsImpl.existsSync(filePath)) return null;
    const stat = fsImpl.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink()) return null;
    verifiedFile = true;
    text = fsImpl.readFileSync(filePath, 'utf8');
  } catch (_) {
    if (verifiedFile) onFileReadFailed?.();
    return null;
  }
  try { return JSON.parse(text); } catch (_) { return null; }
}

/** 安全遞迴走訪子目錄（不跟隨 symlink、限制總容量）。 */
function collectDirectoryFiles(rootDir, { fsImpl = fs, maxBytes = MAX_ASSET_DIR_BYTES, filter = null, requireLyricRead = false } = {}) {
  const files = [];
  let totalBytes = 0;
  let skippedBytes = 0;
  if (!requireLyricRead && !fsImpl.existsSync(rootDir)) return { files, totalBytes, skippedBytes };

  function walk(dir, relPrefix) {
    let entries;
    try { entries = fsImpl.readdirSync(dir).sort(); } catch (err) {
      if (requireLyricRead && err.code !== 'ENOENT') failLyricExport('list');
      return;
    }
    for (const name of entries) {
      if (!name || name === '.' || name === '..') continue;
      // 歌詞分檔只匯出頂層 JSON，不可因無關檔案或子資料夾終止整份備份。
      if (requireLyricRead && !filter(name, name)) continue;
      const full = path.join(dir, name);
      let stat;
      try { stat = fsImpl.lstatSync(full); } catch (_) {
        if (requireLyricRead) failLyricExport('stat');
        continue;
      }
      if (stat.isSymbolicLink()) continue;
      const rel = relPrefix ? `${relPrefix}/${name}` : name;
      if (stat.isDirectory()) {
        if (!requireLyricRead) walk(full, rel);
      } else if (stat.isFile()) {
        if (filter && !filter(rel, name, stat)) continue;
        if (totalBytes + stat.size > maxBytes) {
          skippedBytes += stat.size;
          continue;
        }
        totalBytes += stat.size;
        files.push({ rel, fullPath: full, size: stat.size });
      }
    }
  }
  walk(rootDir, '');
  return { files, totalBytes, skippedBytes };
}

/** 收集目前 dataDir 中所有白名單項目（供預覽統計與實際封裝共用）。 */
function collectExportPlan({
  dataDir, clientPrefs = {}, fsImpl = fs, requireLyricRead = false, requireLibraryRead = false, requireStateRead = false,
  requirePlayerModeRead = false, requireNotesRead = false, requirePlaylistRead = false,
} = {}) {
  if (!dataDir) throw new Error('dataDir is required');
  const resolvedDataDir = path.resolve(dataDir);
  const safeClientPrefs = sanitizeClientPrefs(clientPrefs);

  const entries = []; // { zipPath, buffer?, sourcePath?, size }
  const counts = {
    songs: 0,
    lyrics: 0,
    savedPlaylists: 0,
    customTemplates: 0,
    localOnlyTracks: 0,
    bgmTracks: 0,
    songNotes: 0,
    assetFiles: 0,
  };
  let localOnlyTracks = [];
  let cleanState = null;

  // 1. state.json（嚴格白名單欄位）
  const rawState = readJsonSafe(path.join(resolvedDataDir, 'state.json'), fsImpl,
    requireStateRead ? failStateExport : undefined);
  if (rawState) {
    cleanState = sanitizeStateForBackup(rawState);
    if (cleanState) {
      const buf = Buffer.from(JSON.stringify(cleanState, null, 2), 'utf8');
      entries.push({ zipPath: 'data/state.json', buffer: buf, size: buf.length });
    }
  }

  // 2. library.json（剝除分離軌與本機路徑）
  const rawLibrary = readJsonSafe(path.join(resolvedDataDir, 'library.json'), fsImpl,
    requireLibraryRead ? failLibraryExport : undefined);
  if (rawLibrary) {
    const sanitized = sanitizeLibraryForBackup(rawLibrary);
    if (sanitized) {
      counts.songs = sanitized.songCount;
      localOnlyTracks = sanitized.localOnlyTracks;
      counts.localOnlyTracks = localOnlyTracks.length;
      const buf = Buffer.from(JSON.stringify(sanitized.document), 'utf8');
      entries.push({ zipPath: 'data/library.json', buffer: buf, size: buf.length });
    }
  }

  // 3. player-mode.json（嚴格白名單欄位）
  const rawPlayerMode = readJsonSafe(path.join(resolvedDataDir, 'player-mode.json'), fsImpl,
    requirePlayerModeRead ? failPlayerModeExport : undefined);
  if (rawPlayerMode) {
    const cleanPlayerMode = sanitizePlayerModeForBackup(rawPlayerMode);
    if (cleanPlayerMode) {
      const buf = Buffer.from(JSON.stringify(cleanPlayerMode, null, 2), 'utf8');
      entries.push({ zipPath: 'data/player-mode.json', buffer: buf, size: buf.length });
    }
  }

  // 4. 其他白名單 JSON 檔（逐檔讀 JSON 驗證並剝除任何可疑鍵名）
  const simpleJsonFiles = [
    'playlists.json',
    'bgm-playlist.json',
    'song-notes.json',
    'song-keys.json',
    'practice-history.json',
    'practice-challenges.json',
    'practice-overlay.json',
    'overlay-show-settings.json',
    'typewriter-stickers-hidden.json',
  ];
  for (const filename of simpleJsonFiles) {
    const onReadFailure = requireNotesRead && filename === 'song-notes.json' ? failNotesExport
      : requirePlaylistRead && (filename === 'playlists.json' || filename === 'bgm-playlist.json') ? failPlaylistExport : undefined;
    const parsed = readJsonSafe(path.join(resolvedDataDir, filename), fsImpl, onReadFailure);
    if (parsed == null) continue;
    const cleaned = stripSecretKeysDeep(parsed);
    if (filename === 'playlists.json') {
      const list = Array.isArray(cleaned?.playlists) ? cleaned.playlists : (Array.isArray(cleaned) ? cleaned : []);
      counts.savedPlaylists = list.length;
    } else if (filename === 'bgm-playlist.json') {
      const list = Array.isArray(cleaned?.trackIds) ? cleaned.trackIds : [];
      counts.bgmTracks = list.length;
    } else if (filename === 'song-notes.json') {
      const map = isPlainObject(cleaned?.notes) ? cleaned.notes : (isPlainObject(cleaned) ? cleaned : {});
      counts.songNotes = Object.keys(map).length;
    }
    const buf = Buffer.from(JSON.stringify(cleaned), 'utf8');
    entries.push({ zipPath: `data/${filename}`, buffer: buf, size: buf.length });
  }

  const overBudgetCategories = [];

  // 5. library-lyrics/（所有 .json 歌詞分檔）
  const lyricsDir = path.join(resolvedDataDir, 'library-lyrics');
  const lyricsCollected = collectDirectoryFiles(lyricsDir, {
    fsImpl, requireLyricRead,
    maxBytes: 128 * 1024 * 1024,
    filter: (rel, name) => !rel.includes('/') && name.toLowerCase().endsWith('.json'),
  });
  if (lyricsCollected.skippedBytes > 0) overBudgetCategories.push('歌詞');
  for (const file of lyricsCollected.files) {
    entries.push({ zipPath: `data/library-lyrics/${file.rel}`, sourcePath: file.fullPath, size: file.size });
  }
  counts.lyrics = lyricsCollected.files.length;

  // 6. backgrounds/（自訂背景圖）
  const bgCollected = collectDirectoryFiles(path.join(resolvedDataDir, 'backgrounds'), {
    fsImpl,
    maxBytes: MAX_ASSET_DIR_BYTES,
    filter: (rel, name) => !rel.includes('/') && IMAGE_EXTS.has(path.extname(name).toLowerCase()),
  });
  if (bgCollected.skippedBytes > 0) overBudgetCategories.push('自訂背景圖');
  for (const file of bgCollected.files) {
    entries.push({ zipPath: `data/backgrounds/${file.rel}`, sourcePath: file.fullPath, size: file.size });
    counts.assetFiles++;
  }

  // 7. alert-show/（自訂演出角色圖）
  const alertCollected = collectDirectoryFiles(path.join(resolvedDataDir, 'alert-show'), {
    fsImpl,
    maxBytes: MAX_ASSET_DIR_BYTES,
    filter: (rel, name) => !rel.includes('/') && ALERT_IMAGE_EXTS.has(path.extname(name).toLowerCase()),
  });
  if (alertCollected.skippedBytes > 0) overBudgetCategories.push('自訂演出角色圖');
  for (const file of alertCollected.files) {
    entries.push({ zipPath: `data/alert-show/${file.rel}`, sourcePath: file.fullPath, size: file.size });
    counts.assetFiles++;
  }

  // 8. typewriter-stickers/（自訂間奏貼圖）
  const stickersCollected = collectDirectoryFiles(path.join(resolvedDataDir, 'typewriter-stickers'), {
    fsImpl,
    maxBytes: MAX_ASSET_DIR_BYTES,
    filter: (rel, name) => !rel.includes('/') && IMAGE_EXTS.has(path.extname(name).toLowerCase()),
  });
  if (stickersCollected.skippedBytes > 0) overBudgetCategories.push('自訂間奏貼圖');
  for (const file of stickersCollected.files) {
    entries.push({ zipPath: `data/typewriter-stickers/${file.rel}`, sourcePath: file.fullPath, size: file.size });
    counts.assetFiles++;
  }

  // 9. custom-templates/（installed.json ＋ packages/...；明確排除 dev-mode.json）
  const customTplRoot = path.join(resolvedDataDir, 'custom-templates');
  const installedJson = readJsonSafe(path.join(customTplRoot, 'installed.json'), fsImpl);
  if (installedJson && isPlainObject(installedJson.templates)) {
    counts.customTemplates = Object.keys(installedJson.templates).length;
    const buf = Buffer.from(JSON.stringify(installedJson, null, 2), 'utf8');
    entries.push({ zipPath: 'data/custom-templates/installed.json', buffer: buf, size: buf.length });
    const pkgCollected = collectDirectoryFiles(path.join(customTplRoot, 'packages'), {
      fsImpl,
      maxBytes: MAX_ASSET_DIR_BYTES,
      filter: (rel) => !isExcludedRelativePath(`custom-templates/packages/${rel}`),
    });
    if (pkgCollected.skippedBytes > 0) overBudgetCategories.push('客製模板');
    for (const file of pkgCollected.files) {
      entries.push({ zipPath: `data/custom-templates/packages/${file.rel}`, sourcePath: file.fullPath, size: file.size });
    }
  }

  // 最後一層防線：確認沒有任何被排除路徑混入
  const safeEntries = entries.filter((entry) => {
    const rel = entry.zipPath.replace(/^data\//, '');
    return !isExcludedRelativePath(rel);
  });

  const estimatedBytes = safeEntries.reduce((sum, item) => sum + item.size, 0);
  const fonts = extractReferencedFonts(cleanState, safeClientPrefs);

  return {
    entries: safeEntries,
    counts,
    localOnlyTracks,
    fonts,
    clientPrefs: safeClientPrefs,
    estimatedBytes,
    overBudgetCategories,
  };
}

/** 檢視目前本機可備份的資料摘要。 */
function inspectCurrentData({ dataDir, clientPrefs = {}, fsImpl = fs } = {}) {
  const plan = collectExportPlan({ dataDir, clientPrefs, fsImpl });
  return {
    songCount: plan.counts.songs,
    lyricCount: plan.counts.lyrics,
    savedPlaylistsCount: plan.counts.savedPlaylists,
    customTemplatesCount: plan.counts.customTemplates,
    localOnlyCount: plan.counts.localOnlyTracks,
    localOnlyTracks: plan.localOnlyTracks.slice(0, 100),
    bgmCount: plan.counts.bgmTracks,
    songNotesCount: plan.counts.songNotes,
    assetFilesCount: plan.counts.assetFiles,
    estimatedBytes: plan.estimatedBytes,
    fonts: plan.fonts,
    counts: plan.counts,
  };
}

function formatBackupFilename(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  return `elitesand-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
}

function exportArchiveLimit(reason) {
  const err = new Error(`備份超過可還原的上限（${reason}），未產生備份檔。請保留原始資料，減少備份資料量後再試。`);
  err.code = 'BACKUP_EXPORT_ARCHIVE_LIMIT';
  throw err;
}

function failLyricExport(stage) {
  const err = new Error('無法讀取歌曲庫歌詞，未建立備份檔。請確認資料磁碟可存取後再試。');
  err.code = 'BACKUP_EXPORT_LYRICS_READ_FAILED';
  err.stage = stage;
  throw err;
}

function failStateExport() {
  const err = new Error('無法讀取主要設定與播放清單，未建立備份檔。請確認資料磁碟可存取後再試。');
  err.code = 'BACKUP_EXPORT_STATE_READ_FAILED';
  throw err;
}

function failLibraryExport() {
  const err = new Error('無法讀取歌曲庫資料，未建立備份檔。請確認資料磁碟可存取後再試。');
  err.code = 'BACKUP_EXPORT_LIBRARY_READ_FAILED';
  throw err;
}

function failPlayerModeExport() {
  const err = new Error('無法讀取播放模式的設定與已存歌單，未建立備份檔。請確認資料磁碟可存取後再試。');
  err.code = 'BACKUP_EXPORT_PLAYER_MODE_READ_FAILED';
  throw err;
}

function failNotesExport() {
  const err = new Error('無法讀取歌曲筆記，未建立備份檔。請確認資料磁碟可存取後再試。');
  err.code = 'BACKUP_EXPORT_NOTES_READ_FAILED';
  throw err;
}

function failPlaylistExport() {
  const err = new Error('無法讀取收藏或待機歌單，未建立備份檔。請確認資料磁碟可存取後再試。');
  err.code = 'BACKUP_EXPORT_PLAYLIST_READ_FAILED';
  throw err;
}

/** 建立換機備份 ZIP Buffer。 */
function createBackupBuffer({ dataDir, appVersion = '0.0.0', clientPrefs = {}, createdAt = new Date(), fsImpl = fs } = {}) {
  const plan = collectExportPlan({
    dataDir, clientPrefs, fsImpl, requireLyricRead: true, requireLibraryRead: true, requireStateRead: true,
    requirePlayerModeRead: true, requireNotesRead: true, requirePlaylistRead: true,
  });
  if (plan.overBudgetCategories.length > 0) {
    const err = new Error(`備份超過容量上限（${plan.overBudgetCategories.join('、')}），未產生不完整的備份檔。請保留原始資料，減少這些項目的容量後再試。`);
    err.code = 'BACKUP_EXPORT_CATEGORY_LIMIT';
    throw err;
  }
  // Keep the generated archive within the same limits as the restore inspector.
  // Count manifest.json too; no parent directory entries are added by addFile.
  if (plan.entries.length + 1 > MAX_ZIP_ENTRIES) exportArchiveLimit('檔案數量');
  if (plan.estimatedBytes > MAX_UNCOMPRESSED_BYTES) exportArchiveLimit('解壓後總大小');

  const zip = new AdmZip();
  const createdIso = (createdAt instanceof Date ? createdAt : new Date(createdAt)).toISOString();

  const fileList = [];
  let actualBytes = 0;
  for (const item of plan.entries) {
    let data;
    try { data = item.buffer || fsImpl.readFileSync(item.sourcePath); } catch (err) {
      if (item.zipPath.startsWith('data/library-lyrics/')) failLyricExport('read');
      throw err;
    }
    actualBytes += data.length;
    if (actualBytes > MAX_UNCOMPRESSED_BYTES) exportArchiveLimit('解壓後總大小');
    zip.addFile(item.zipPath, data);
    fileList.push({ path: item.zipPath, size: data.length });
  }

  const manifest = {
    formatVersion: BACKUP_FORMAT_VERSION,
    app: BACKUP_APP_ID,
    appVersion: String(appVersion || '0.0.0'),
    createdAt: createdIso,
    counts: plan.counts,
    fonts: plan.fonts,
    localOnlyTracks: plan.localOnlyTracks,
    clientPrefs: plan.clientPrefs,
    files: fileList,
  };

  const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  if (manifestBuffer.length > MAX_MANIFEST_BYTES) exportArchiveLimit('備份清單大小');
  if (actualBytes + manifestBuffer.length > MAX_UNCOMPRESSED_BYTES) exportArchiveLimit('解壓後總大小');
  zip.addFile('manifest.json', manifestBuffer);
  const buffer = zip.toBuffer();
  if (buffer.length > MAX_ZIP_BYTES) exportArchiveLimit('壓縮檔總大小');

  return {
    buffer,
    filename: formatBackupFilename(createdAt),
    manifest,
  };
}

/** 驗證 ZIP 內的單一項目路徑是否完全合法且在允許白名單內。 */
function validateBackupZipEntryName(rawName) {
  if (typeof rawName !== 'string' || !rawName) return { ok: false, code: 'INVALID_ENTRY_PATH' };
  if (rawName.includes('\0') || rawName.includes('\\')) return { ok: false, code: 'UNSAFE_PATH' };
  if (rawName.startsWith('/') || /^[A-Za-z]:/.test(rawName)) return { ok: false, code: 'UNSAFE_PATH' };
  const normalized = path.posix.normalize(rawName);
  if (normalized !== rawName && `${normalized}/` !== rawName) {
    // 含有 .. 或重複斜線等非正規化路徑
    if (rawName.split('/').includes('..') || rawName.split('/').includes('.')) {
      return { ok: false, code: 'PATH_TRAVERSAL' };
    }
  }
  const segments = rawName.replace(/\/+$/, '').split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    return { ok: false, code: 'PATH_TRAVERSAL' };
  }
  if (rawName === 'manifest.json') return { ok: true, kind: 'manifest', normalized: 'manifest.json' };
  if (!rawName.startsWith('data/')) return { ok: false, code: 'UNEXPECTED_ENTRY' };

  const rel = rawName.slice('data/'.length);
  if (isExcludedRelativePath(rel)) return { ok: false, code: 'FORBIDDEN_ENTRY' };

  // 頂層白名單單檔
  if (!rel.includes('/')) {
    if (WHITELIST_DATA_FILES.includes(rel)) return { ok: true, kind: 'file', rel, normalized: rawName };
    return { ok: false, code: 'UNEXPECTED_ENTRY' };
  }

  // 白名單子目錄
  const [topDir, ...rest] = rel.split('/');
  if (!WHITELIST_DATA_DIRS.includes(topDir)) return { ok: false, code: 'UNEXPECTED_ENTRY' };
  if (topDir === 'library-lyrics') {
    if (rest.length !== 1 || !rest[0].toLowerCase().endsWith('.json')) return { ok: false, code: 'UNEXPECTED_ENTRY' };
  } else if (topDir === 'backgrounds' || topDir === 'typewriter-stickers') {
    if (rest.length !== 1 || !IMAGE_EXTS.has(path.extname(rest[0]).toLowerCase())) return { ok: false, code: 'UNEXPECTED_ENTRY' };
  } else if (topDir === 'alert-show') {
    if (rest.length !== 1 || !ALERT_IMAGE_EXTS.has(path.extname(rest[0]).toLowerCase())) return { ok: false, code: 'UNEXPECTED_ENTRY' };
  } else if (topDir === 'custom-templates') {
    const sub = rest.join('/');
    if (sub !== 'installed.json' && !sub.startsWith('packages/')) return { ok: false, code: 'UNEXPECTED_ENTRY' };
  }
  return { ok: true, kind: 'dir-file', topDir, rel, normalized: rawName };
}

/** 檢查與預覽備份 ZIP（不寫入磁碟）。 */
function inspectBackupBuffer(buffer, { currentAppVersion = '0.0.0' } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    return { ok: false, code: 'INVALID_ARCHIVE', error: '檔案不是有效的備份壓縮檔。' };
  }
  if (buffer.length > MAX_ZIP_BYTES) {
    return { ok: false, code: 'ARCHIVE_TOO_LARGE', error: '備份檔案超過 128 MB 上限。' };
  }
  // 檢查 ZIP magic header (PK\x03\x04)
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    return { ok: false, code: 'INVALID_ARCHIVE', error: '檔案格式錯誤，請選擇聲嶼匯出的 .zip 備份檔。' };
  }

  let zip;
  try {
    zip = new AdmZip(buffer);
  } catch (_) {
    return { ok: false, code: 'CORRUPT_ARCHIVE', error: '無法讀取壓縮檔，檔案可能已損毀。' };
  }

  const rawEntries = zip.getEntries();
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    return { ok: false, code: 'EMPTY_ARCHIVE', error: '備份檔內沒有任何內容。' };
  }
  if (rawEntries.length > MAX_ZIP_ENTRIES) {
    return { ok: false, code: 'TOO_MANY_ENTRIES', error: '備份檔內的檔案數量超過安全上限。' };
  }

  let totalUncompressedBytes = 0;
  let manifestEntry = null;
  const validatedEntries = [];

  for (const entry of rawEntries) {
    const rawName = Buffer.isBuffer(entry.rawEntryName) ? entry.rawEntryName.toString('utf8') : entry.entryName;
    const name = rawName || entry.entryName;
    if (entry.isDirectory) {
      // 目錄項目仍需做路徑穿越檢查
      if (typeof name !== 'string' || name.includes('..') || name.includes('\\') || name.startsWith('/')) {
        return { ok: false, code: 'PATH_TRAVERSAL', error: '備份檔包含不安全的路徑，已拒絕還原。' };
      }
      continue;
    }
    // 檢查 Unix symlink 位元 (0120000 in upper 16 bits of attr)
    const unixMode = (entry.header?.attr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      return { ok: false, code: 'SYMLINK_FORBIDDEN', error: '備份檔包含不允許的符號連結，已拒絕還原。' };
    }

    const check = validateBackupZipEntryName(name);
    if (!check.ok) {
      const msg = check.code === 'PATH_TRAVERSAL' || check.code === 'UNSAFE_PATH'
        ? '備份檔包含不安全的路徑，已拒絕還原。'
        : check.code === 'FORBIDDEN_ENTRY'
          ? '備份檔包含不允許還原的機敏或系統檔案，已拒絕還原。'
          : `備份檔包含不認識的檔案（${path.basename(name)}），已拒絕還原。`;
      return { ok: false, code: check.code, error: msg };
    }

    const declaredSize = Number(entry.header?.size) || 0;
    if (declaredSize < 0 || totalUncompressedBytes + declaredSize > MAX_UNCOMPRESSED_BYTES) {
      return { ok: false, code: 'ARCHIVE_BOMB', error: '備份檔解壓後體積超過 256 MB 安全上限，已拒絕還原。' };
    }
    totalUncompressedBytes += declaredSize;

    if (check.kind === 'manifest') manifestEntry = entry;
    else validatedEntries.push({ entry, check });
  }

  if (!manifestEntry) {
    return { ok: false, code: 'MISSING_MANIFEST', error: '這不是有效的聲嶼備份檔（缺少 manifest.json）。' };
  }

  let manifest;
  try {
    const manifestBuf = manifestEntry.getData();
    if (manifestBuf.length > MAX_MANIFEST_BYTES) {
      return { ok: false, code: 'INVALID_MANIFEST', error: '備份檔清單格式異常。' };
    }
    manifest = JSON.parse(manifestBuf.toString('utf8'));
  } catch (_) {
    return { ok: false, code: 'INVALID_MANIFEST', error: '無法解析備份檔內的 manifest.json。' };
  }

  if (!isPlainObject(manifest)) {
    return { ok: false, code: 'INVALID_MANIFEST', error: '備份檔 manifest.json 格式錯誤。' };
  }
  if (manifest.app && manifest.app !== BACKUP_APP_ID) {
    return { ok: false, code: 'INVALID_APP', error: '這不是聲嶼（Elitesand Pro）的備份檔。' };
  }
  if (!Number.isInteger(manifest.formatVersion) || manifest.formatVersion < 1) {
    return { ok: false, code: 'INVALID_FORMAT_VERSION', error: '備份檔格式版本無效。' };
  }
  if (manifest.formatVersion > BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT_VERSION',
      error: `這份備份由較新格式的聲嶼建立（格式 v${manifest.formatVersion}），目前版本只支援到 v${BACKUP_FORMAT_VERSION}；請先更新聲嶼再還原。`,
    };
  }

  const sourceAppVersion = typeof manifest.appVersion === 'string' ? manifest.appVersion : '0.0.0';
  const newerAppVersion = !!(currentAppVersion && sourceAppVersion
    && compareVersions(sourceAppVersion, currentAppVersion) > 0);

  const counts = isPlainObject(manifest.counts) ? manifest.counts : {};
  const fonts = Array.isArray(manifest.fonts) ? manifest.fonts.filter((f) => typeof f === 'string') : [];
  const localOnlyTracks = Array.isArray(manifest.localOnlyTracks) ? manifest.localOnlyTracks : [];
  const safeClientPrefs = sanitizeClientPrefs(manifest.clientPrefs);

  const warnings = [];
  if (newerAppVersion) {
    warnings.push({
      code: 'NEWER_APP_VERSION',
      message: `此備份由較新版本（v${sourceAppVersion}）建立，目前為 v${currentAppVersion}，部分新設定可能不會套用。`,
    });
  }
  if (localOnlyTracks.length > 0) {
    warnings.push({
      code: 'LOCAL_ONLY_TRACKS',
      count: localOnlyTracks.length,
      message: `有 ${localOnlyTracks.length} 首本機音檔歌曲不含音訊本體，還原後需重新匯入對應音檔（YouTube 歌曲可自動補回）。`,
    });
  }
  if (fonts.length > 0) {
    warnings.push({
      code: 'CUSTOM_FONTS',
      fonts,
      message: `備份使用了 ${fonts.length} 個字型（${fonts.slice(0, 5).join('、')}${fonts.length > 5 ? ' 等' : ''}），若新電腦尚未安裝請記得補裝。`,
    });
  }
  warnings.push({
    code: 'CREDENTIALS_NOT_INCLUDED',
    message: '登入狀態（Twitch／NekoLive／YouTube）、PIN、裝置配對與音訊輸出裝置不會寫入備份，還原後需重新設定。',
  });

  return {
    ok: true,
    formatVersion: manifest.formatVersion,
    appVersion: sourceAppVersion,
    createdAt: typeof manifest.createdAt === 'string' ? manifest.createdAt : null,
    newerAppVersion,
    counts: {
      songs: Number(counts.songs) || 0,
      lyrics: Number(counts.lyrics) || 0,
      savedPlaylists: Number(counts.savedPlaylists) || 0,
      customTemplates: Number(counts.customTemplates) || 0,
      localOnlyTracks: localOnlyTracks.length,
      bgmTracks: Number(counts.bgmTracks) || 0,
      songNotes: Number(counts.songNotes) || 0,
      assetFiles: Number(counts.assetFiles) || 0,
    },
    fonts,
    localOnlyTracks: localOnlyTracks.slice(0, 100),
    clientPrefsKeys: Object.keys(safeClientPrefs),
    hasClientPrefs: Object.keys(safeClientPrefs).length > 0,
    fileCount: validatedEntries.length,
    totalUncompressedBytes,
    warnings,
    _manifest: manifest,
  };
}

module.exports = {
  BACKUP_FORMAT_VERSION,
  BACKUP_APP_ID,
  MAX_ZIP_BYTES,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
  CLIENT_PREFS_WHITELIST,
  STATE_WHITELIST_KEYS,
  WHITELIST_DATA_FILES,
  WHITELIST_DATA_DIRS,
  isExcludedRelativePath,
  sanitizeStateForBackup,
  sanitizeLibraryForBackup,
  sanitizePlayerModeForBackup,
  sanitizeClientPrefs,
  validateBackupZipEntryName,
  inspectCurrentData,
  createBackupBuffer,
  inspectBackupBuffer,
};
