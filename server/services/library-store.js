/**
 * 媒體庫（歷史歌曲）持久化：data/library.json + data/library-lyrics/
 * - 記錄唱過的歌（以 track.id 為鍵）+ 播放次數 + 最後播放時間 + YouTube 網址
 * - 用 YT 網址重匯入比保留 MP3 省空間；音檔可清理，庫保留即可重抓
 * - 純檔案、debounce 寫入，任何錯誤都靜默降級不影響主流程
 *
 * 歌詞分檔（schema v2，2026-09-23）：歌詞（lyrics/parsedLyrics/manualLyrics）佔媒體庫
 * 體積 97% 以上，平均每首約 21KB；2000 首時 library.json 約 42MB，而每播一首歌
 * （recordPlay）、每調一次 key（updateMeta）都會在 2 秒後整份重寫，實測同步卡住
 * server 約 0.5 秒。現在 library.json 只存中繼資料，歌詞改存 library-lyrics/ 下
 * 每首一個檔，而且只有內容真的變了才寫。
 *
 * 記憶體中的 entry 形狀不變（呼叫端完全不用知道分檔這件事），差別只在歌詞是否已載入：
 * - `_hydrated` 裡的 entry：記憶體中的歌詞欄位就是權威值，存檔時會比對後寫出。
 * - 不在 `_hydrated` 的 entry：歌詞還在磁碟上沒讀進來，記憶體裡沒有歌詞欄位；
 *   存檔時絕不能拿它的「空歌詞」去覆寫磁碟檔。
 * 所有會改動 entry 的路徑（recordPlay/rememberImport/updateMeta）都先 hydrate 再改，
 * getEntry() 也會 hydrate，所以呼叫端拿到的永遠是完整資料。只需要中繼資料的熱路徑
 * （點歌目錄、存在性檢查）改用 peekEntry()/hasEntry()，避免無謂讀檔。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createLogger } = require('../utils/logger');
const { createJsonStore, atomicWrite } = require('./json-store');
const log = createLogger('Library');
const { sanitizeTrack } = require('../utils/track-schema');
const { isJapaneseSong } = require('../utils/japanese-song');

const { dataDir: DATA_DIR, downloadsDir: DOWNLOADS_DIR } = require('../utils/app-paths');
const LIBRARY_FILE = path.join(DATA_DIR, 'library.json');
const LYRICS_DIR = path.join(DATA_DIR, 'library-lyrics');
const LYRIC_FIELDS = ['lyrics', 'parsedLyrics', 'manualLyrics'];
const MAX_ENTRIES = 10000; // 高安全上限；實際容量主要受媒體磁碟空間限制
// state:sync 會在每次操作後重建整份播放清單。以目錄快照取代每首
// fs.existsSync，可把 2000 首歌的同步 I/O 壓成短暫快取期內至多一次 readdirSync。
const AUDIO_SNAPSHOT_TTL_MS = 1000;

// 沒有 prototype：id 是外部傳進來的字串，library['constructor'] 不能拿到 Object 本身。
let library = Object.create(null); // { [id]: { id, url, title, artist, cover, duration, source, playCount, lastPlayed } }
let _entryCount = 0;
let _saveTimer = null;
let _changeVersion = 0;
let _saving = false;
let _errorReporter = null;
let _durabilityListener = null;
let _beforeRemovalListener = null;
let _protectedEntryIdsProvider = null;
let _audioSnapshot = { checkedAt: 0, files: new Set() };
// state.json 只在這筆媒體庫資料已安全落盤時才可省略重複歌詞。新匯入／更新到
// library.json 寫入成功前都列為 dirty，避免 library 2s debounce 與 state 800ms
// debounce 之間的斷電窗口讓播放清單只剩 reference、卻沒有可重建的完整資料。
const _dirtyEntryIds = new Set();
const _audioRepairOwners = new Map(); // Only current entries with an in-flight audio repair.
// 歌詞分檔狀態（見檔頭說明）
const _hydrated = new Set();          // 記憶體歌詞欄位為權威值的 entry id
const _lyricsCheck = new Set();       // 下次存檔要比對歌詞是否需要寫出的 entry id
const _lyricLevels = new Map();       // 最多 MAX_ENTRIES 筆分檔指紋與等級，不保留歌詞或完整 entry。
const _japaneseMemo = new Map();      // id → 這首是不是日文歌（歌詞一動就丟掉重算）
const _lyricsDigest = new Map();      // id → 磁碟上那份歌詞的雜湊（用來判斷「真的有變」）
const _pendingLyricDeletes = new Set(); // 已從媒體庫移除、等 library.json 落盤後才刪歌詞檔的 id
// Entries are exposed by getEntry()/peekEntry(), so callers can mutate identity
// fields directly. Compare their current strings before reusing a normalized key.
// Weak keys release cached identities when removed/replaced entries are collected.
const _identityKeys = new WeakMap();

function stripLyrics(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  const slim = { ...entry };
  for (const field of LYRIC_FIELDS) delete slim[field];
  return slim;
}

function hasInlineLyrics(entry) {
  return !!entry && LYRIC_FIELDS.some((field) => entry[field] !== undefined && entry[field] !== null);
}

// id 可能含 Windows 檔名不允許的字元，一律雜湊成固定長度檔名。
function lyricsFileFor(id) {
  return path.join(LYRICS_DIR, `${crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 40)}.json`);
}

function lyricsBlob(entry) {
  const blob = {};
  for (const field of LYRIC_FIELDS) blob[field] = entry && entry[field] !== undefined ? entry[field] : null;
  return blob;
}

function digestOf(blob) {
  return crypto.createHash('sha1').update(JSON.stringify(blob)).digest('hex');
}

const EMPTY_LYRICS_DIGEST = digestOf(lyricsBlob(null));

// 歌曲庫摘要要知道「有沒有歌詞」，但未 hydrate 的 entry 記憶體裡沒有歌詞欄位（在分檔裡）。
// 用歌詞檔是否存在判斷，並快取結果：寫檔／刪檔時同步更新，不必為了摘要把上萬首歌詞讀進來。
const _lyricsFileExists = new Map(); // id -> boolean
function lyricsFileExists(id) {
  id = String(id);
  if (!_lyricsFileExists.has(id)) {
    let exists = false;
    try { exists = fs.existsSync(lyricsFileFor(id)); } catch (_) { exists = false; }
    _lyricsFileExists.set(id, exists);
  }
  return _lyricsFileExists.get(id);
}
function entryHasLyrics(id, entry) {
  if (typeof entry.lyrics === 'string' && entry.lyrics.trim()) return true; // 已在記憶體（hydrate 或舊版內嵌）
  if (_hydrated.has(String(id))) return false;                              // 記憶體值即權威：確實沒有
  return lyricsFileExists(id);                                               // 還在分檔裡：看檔案在不在
}

function readLyricsBlob(id, file, retryBusy = false, onReadError) {
  try {
    const document = JSON.parse(fs.readFileSync(file || lyricsFileFor(id), 'utf8'));
    if (!document || String(document.id) !== id) throw new Error('歌詞檔 id 不符');
    return lyricsBlob(document);
  } catch (error) {
    _lyricLevels.delete(id);
    if (error.code === 'ENOENT') return undefined;
    // 局部補寫最多重讀一次。原先讀不到，重讀時連檔案都消失，也不能當作本來沒有歌詞。
    if (retryBusy && ['EBUSY', 'EAGAIN', 'EINTR'].includes(error.code)) return readLyricsBlob(id, file) ?? null;
    onReadError?.(error.code);
    log.warn('媒體庫歌詞檔讀取失敗（保留原檔，不覆寫）id=' + id + ': ' + error.message);
    return null;
  }
}

/** 寫入前保留既有歌詞與磁碟指紋。 */
function hydrate(id, retryBusy = false) {
  id = String(id);
  const entry = library[id];
  if (!entry || _hydrated.has(id)) return;
  const blob = readLyricsBlob(id, undefined, retryBusy);
  if (blob === null) return;
  if (blob) library[id] = { ...entry, ...blob };
  _lyricsDigest.set(id, blob ? digestOf(blob) : EMPTY_LYRICS_DIGEST);
  _hydrated.add(id);
}

/**
 * 把有變動的歌詞寫到各自的檔案。必須在 library.json 落盤「之前」呼叫：
 * library.json 一旦寫成精簡版，歌詞就只剩這些檔案，順序反過來會有斷電窗口。
 * 寫完後把 entry 換成精簡版（換新物件、不改舊物件，呼叫端手上的舊參照仍完整），
 * 下次有人需要時再 hydrate，讓 2000 首的歌詞不必一直常駐記憶體。
 */
function flushLyrics() {
  const written = [];
  for (const id of _lyricsCheck) {
    const entry = library[id];
    if (!entry || !_hydrated.has(id)) continue;
    const blob = lyricsBlob(entry);
    const digest = digestOf(blob);
    if (_lyricsDigest.get(id) !== digest) {
      const file = lyricsFileFor(id);
      if (digest === EMPTY_LYRICS_DIGEST) {
        try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (err) {
          throw new Error(`無法移除空歌詞檔 id=${id}: ${err.message}`);
        }
        _lyricsFileExists.set(id, false);
      } else {
        atomicWrite(file, { id, ...blob });
        _lyricsFileExists.set(id, true);
      }
      _lyricsDigest.set(id, digest);
    }
    written.push(id);
  }
  return written;
}

function dehydrate(ids) {
  for (const id of ids) {
    if (!library[id] || !_hydrated.has(id)) continue;
    library[id] = stripLyrics(library[id]);
    _hydrated.delete(id);
  }
}

function deletePendingLyricFiles(version) {
  for (const id of _pendingLyricDeletes) {
    if (version !== _changeVersion) return;
    if (library[id]) continue; // 刪除後又被重新匯入，檔案屬於新 entry
    try {
      const file = lyricsFileFor(id);
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (err) {
      log.warn(`媒體庫歌詞檔刪除失敗 id=${id}: ${err.message}`);
    }
    _lyricsDigest.delete(id);
    _lyricsFileExists.delete(id);
  }
  if (version === _changeVersion) _pendingLyricDeletes.clear();
}

function forgetLyricsState(id) {
  _japaneseMemo.delete(String(id));
  _lyricLevels.delete(String(id));
  _hydrated.delete(id);
  _lyricsCheck.delete(id);
  _pendingLyricDeletes.add(id);
  _audioRepairOwners.delete(String(id));
}

const libraryDiskStore = createJsonStore({
  file: LIBRARY_FILE,
  label: '媒體庫',
  schemaVersion: 2,
  defaultValue: () => ({}),
  migrations: new Map([
    [0, (legacy) => ({ schemaVersion: 1, entries: legacy })],
    // v1→v2 只換版本號；內嵌在 entry 裡的歌詞由 load() 認出來、下一次存檔時搬進
    // library-lyrics/。原本那份內嵌歌詞的 v1 檔由 json-store 保留成 .pre-migration 備份。
    // 版本號要升：舊版程式讀到精簡版會以為歌曲都沒有歌詞，升版後舊版會拒絕寫入而不是誤用。
    [1, (document) => ({ ...document, schemaVersion: 2 })],
  ]),
  serialize: (entries) => {
    const slim = {};
    for (const [id, entry] of Object.entries(entries)) slim[id] = stripLyrics(entry);
    return { entries: slim };
  },
  deserialize: (document) => document.entries,
  validate: (document) => document.entries && typeof document.entries === 'object' && !Array.isArray(document.entries),
  logger: log,
  onError: (error) => _errorReporter?.({ area: '媒體庫保存', message: error.message }),
});

// ─── 舊資料補回 YouTube 網址 ───
// 音檔遺失時要能自動重新下載，前提是紀錄裡有網址。現在所有 YouTube 匯入路徑都會存 url，
// 但早期版本／手動搬移過的 library.json 可能只剩 id、檔名或封面網址。下面這幾種線索都是
// 程式自己寫進去的、能「可靠地」推回影片 id 的形狀；任何一條對不上就維持沒有網址，不猜。
// 補回只發生在記憶體（載入時），不改其他欄位，下一次正常存檔才會連同 url 一起寫出。
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_THUMBNAIL = /^https:\/\/i\d?\.ytimg\.com\/(?:vi|vi_webp)\/([A-Za-z0-9_-]{11})\//;
const YOUTUBE_TEMP_FILENAME = /^([A-Za-z0-9_-]{11})\.(?:mp3|m4a|webm|opus|ogg|aac)$/i;

function youtubeWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/** 從紀錄其他欄位推回影片 id；回傳 { videoId, clue } 或 null。本機匯入（source=local）一律不推。 */
function deriveYouTubeVideoId(entry) {
  if (!entry || typeof entry !== 'object' || entry.source === 'local') return null;
  const id = typeof entry.id === 'string' ? entry.id : '';
  const idLooksLikeVideo = YOUTUBE_VIDEO_ID.test(id);
  if (typeof entry.videoId === 'string' && YOUTUBE_VIDEO_ID.test(entry.videoId)) return { videoId: entry.videoId, clue: 'videoId' };
  // 1. YouTube 匯入的 track.id 就是 yt-dlp 的 info.id（影片 id）；只有明確標了 youtube 才採信，
  //    本機上傳的 id 是 12 字元亂數＋檔名，長度與形狀都不會撞到。
  if (entry.source === 'youtube' && idLooksLikeVideo) return { videoId: id, clue: 'id' };
  // 2. 封面用的是 YouTube 縮圖（i.ytimg.com/vi/<id>/…）。id 也像影片 id 時兩者必須一致。
  const thumb = typeof entry.cover === 'string' ? entry.cover.match(YOUTUBE_THUMBNAIL) : null;
  if (thumb && (!idLooksLikeVideo || thumb[1] === id)) return { videoId: thumb[1], clue: 'cover' };
  // 3. 改名失敗時 yt-dlp 的暫存檔名「<影片 id>.mp3」會直接留在 filename。
  const temp = typeof entry.filename === 'string' ? entry.filename.match(YOUTUBE_TEMP_FILENAME) : null;
  if (temp && (!idLooksLikeVideo || temp[1] === id)) return { videoId: temp[1], clue: 'filename' };
  return null;
}

/** 有可靠線索就補上 url（與 source／videoId）；回傳用到的線索，沒補回傳 null。 */
function backfillYouTubeUrl(entry) {
  if (!entry || typeof entry !== 'object' || entry.url) return null;
  const derived = deriveYouTubeVideoId(entry);
  if (!derived) return null;
  entry.url = youtubeWatchUrl(derived.videoId);
  if (!entry.source) entry.source = 'youtube';
  if (!entry.videoId) entry.videoId = derived.videoId;
  return derived.clue;
}

(function load() {
  library = Object.assign(Object.create(null), libraryDiskStore.load() || {});
  _entryCount = Object.keys(library).length;
  const recovered = {};
  for (const entry of Object.values(library)) {
    const clue = backfillYouTubeUrl(entry);
    if (clue) recovered[clue] = (recovered[clue] || 0) + 1;
  }
  const recoveredCount = Object.values(recovered).reduce((sum, n) => sum + n, 0);
  if (recoveredCount) log.info(`媒體庫舊資料補回 YouTube 網址 ${recoveredCount} 首（${Object.entries(recovered).map(([k, n]) => `${k}:${n}`).join(', ')}）`);
  // 舊版（v1）媒體庫的歌詞內嵌在 entry 裡：這些值就是權威值，標成已 hydrate 並排進
  // 下一次存檔搬到分檔。搬完之前 library.json 仍保有內嵌歌詞，所以一直都是 durable。
  let inline = 0;
  for (const [id, entry] of Object.entries(library)) {
    if (!hasInlineLyrics(entry)) continue;
    _hydrated.add(id);
    _lyricsCheck.add(id);
    inline++;
  }
  log.info(`媒體庫已載入: ${_entryCount} 首`);
  if (inline) {
    log.info(`媒體庫有 ${inline} 首內嵌歌詞，稍後搬到獨立歌詞檔`);
    scheduleSave();
  }
})();

function scheduleSave() {
  _changeVersion++;
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveNow, 2000);
}

function saveNow() {
  // 巢狀存檔若先回報成功，外層仍可能把舊快照寫回去並讓下次匯出誤用。
  if (_saving) return false;
  _saving = true;
  _saveTimer = null;
  try {
    // 超量時淘汰最少播放 + 最舊的
    let ids = Object.keys(library);
    if (ids.length > MAX_ENTRIES) {
      ids.sort((a, b) => (library[b].playCount - library[a].playCount) || (library[b].lastPlayed - library[a].lastPlayed));
      const protectedIds = new Set();
      if (_protectedEntryIdsProvider) {
        try {
          const provided = _protectedEntryIdsProvider();
          if (provided && typeof provided[Symbol.iterator] === 'function') {
            for (const id of provided) {
              const normalized = String(id || '');
              if (normalized && library[normalized]) protectedIds.add(normalized);
            }
          }
        } catch (err) {
          log.warn(`取得媒體庫保護清單失敗，改用原排名淘汰: ${err.message}`);
        }
      }

      // 目前播放清單／currentTrack 是 in-use backing store，必須先佔保留名額；
      // 其餘再沿用既有「播放次數高 → 最近播放」排名補到 MAX_ENTRIES。
      const keepIds = [];
      for (const id of protectedIds) {
        if (keepIds.length >= MAX_ENTRIES) break;
        keepIds.push(id);
      }
      if (keepIds.length < MAX_ENTRIES) {
        for (const id of ids) {
          if (protectedIds.has(id)) continue;
          keepIds.push(id);
          if (keepIds.length >= MAX_ENTRIES) break;
        }
      }
      const keepIdSet = new Set(keepIds);
      const evictedIds = ids.filter((id) => !keepIdSet.has(id));
      const newlyDirty = evictedIds.filter((id) => !_dirtyEntryIds.has(id));
      evictedIds.forEach((id) => _dirtyEntryIds.add(id));
      // 10k cap 淘汰也屬於真正刪除 backing store。先讓 app-state 把仍在播放清單裡
      // 的 entry 寫成完整 fallback，再准 library.json 原子落盤；避免兩個檔案中間 crash。
      if (_beforeRemovalListener && evictedIds.length && _beforeRemovalListener(evictedIds) === false) {
        newlyDirty.forEach((id) => _dirtyEntryIds.delete(id));
        throw new Error('媒體庫淘汰前無法安全保存播放清單 fallback，已取消本次媒體庫寫入');
      }
      const keep = Object.create(null);
      for (const id of keepIds) keep[id] = library[id];
      library = keep;
      _entryCount = keepIds.length;
      evictedIds.forEach(forgetLyricsState);
    }
    // 同步寫檔期間也可能有回呼修改同一首。只要版本改變，就保留整批待存標記給下次重試。
    const version = _changeVersion;
    const hadDirtyEntries = _dirtyEntryIds.size > 0;
    // 歌詞檔先落盤，library.json（精簡版）後落盤；歌詞寫失敗就整次放棄、entry 維持 dirty。
    const lyricIds = flushLyrics();
    if (version !== _changeVersion) return false;
    const saved = libraryDiskStore.save(library);
    if (saved) {
      if (version !== _changeVersion) return false;
      _lyricsCheck.clear();
      dehydrate(lyricIds);
      deletePendingLyricFiles(version);
      if (version !== _changeVersion) return false;
      _dirtyEntryIds.clear();
      // state 在 library 落盤前會刻意保留 full fallback。當 library 變 durable 後主動
      // 排一次 state compact，否則「最後一次匯入」可能讓 state.json 永久停在肥版直到
      // 下一次使用者操作，重開仍得 parse 幾十 MB。
      if (hadDirtyEntries && _durabilityListener) {
        try { _durabilityListener(); } catch (err) { log.warn(`媒體庫落盤後狀態壓縮排程失敗: ${err.message}`); }
      }
    }
    return saved;
  } catch (err) {
    log.warn(`媒體庫寫入失敗: ${err.message}`);
    if (_errorReporter) _errorReporter({ area: '媒體庫保存', message: err.message });
    return false;
  } finally {
    _saving = false;
  }
}

function hasPendingLibraryChanges() {
  return _dirtyEntryIds.size > 0 || _pendingLyricDeletes.size > 0 || _lyricsCheck.size > 0;
}

function flushForBackup() {
  if (_saving) return false;
  // 沒有變更時可從唯讀磁碟匯出。主檔遺失但記憶體還有歌曲時，必須先重建主檔。
  if (!hasPendingLibraryChanges()) {
    if (libraryDiskStore.getStatus().writeBlocked) return false;
    if (!_entryCount) return true;
    const primary = fs.statSync(LIBRARY_FILE, { throwIfNoEntry: false });
    if (primary) return primary.isFile();
  }
  return saveNow() === true && !hasPendingLibraryChanges();
}

function markDirty(id) {
  if (id !== undefined && id !== null) _dirtyEntryIds.add(String(id));
}

function isEntryDurable(id) {
  if (!id || !library[String(id)] || _dirtyEntryIds.has(String(id))) return false;
  // 超量尚未淘汰時，不知道哪筆會在下次 saveNow() 被移除，因此全部保守保留 state fallback。
  return _entryCount <= MAX_ENTRIES;
}

function setDurabilityListener(fn) {
  _durabilityListener = typeof fn === 'function' ? fn : null;
}

function setBeforeRemovalListener(fn) {
  _beforeRemovalListener = typeof fn === 'function' ? fn : null;
}

function setProtectedEntryIdsProvider(fn) {
  _protectedEntryIdsProvider = typeof fn === 'function' ? fn : null;
}

// 「這首的歌詞是使用者手動選／貼的」除了 entry.lyricsSource，還有 app-state 的 manualLyricsCache；
// 歌曲庫摘要要標出來（批次升級逐字會跳過它們），但這個模組看不到那份快取，由 app-state 注入。
let _lyricsLockedProvider = null;
function setLyricsLockedProvider(fn) {
  _lyricsLockedProvider = typeof fn === 'function' ? fn : null;
}
function isLyricsLocked(entry) {
  if (!entry) return false;
  if (entry.lyricsSource === 'manual') return true;
  try { return !!(_lyricsLockedProvider && _lyricsLockedProvider(String(entry.id))); } catch { return false; }
}

// 手動歌詞的歷史快取會汰舊，屆時曲庫是批次對時判斷是否手編過的依據。
// 逐句微調可能只改 parsedLyrics，不改原文；拼音、諧音等顯示資料不作對時版本依據。
function keepsEditedLyrics(prev, next) {
  if (prev?.lyricsEdited !== true || !prev.lyrics || prev.lyrics !== next.lyrics
      || prev.lyricsType !== next.lyricsType || prev.lyricsSource !== next.lyricsSource) return false;
  const before = prev.parsedLyrics, after = next.parsedLyrics;
  if (!Array.isArray(before) || !before.length || !Array.isArray(after) || before.length !== after.length) return false;
  return before === after || after.every((line, i) => {
    const old = before[i];
    if (!old || !line || old.text !== line.text || old.time !== line.time
        || old.endTime !== line.endTime || old.duration !== line.duration) return false;
    const words = line.words || [], prior = old.words || [];
    return prior.length === words.length && words.every((word, j) => {
      const original = prior[j];
      return original && original.text === word.text && original.start === word.start && original.duration === word.duration;
    });
  });
}

/** 記錄一次播放（被選為當前歌曲時呼叫）。連同歌詞/拼音/諧音/檔名/變調變速一起記住，
 *  之後從媒體庫拉回來可即時還原，不必重抓歌詞、重新羅馬化、重設 key。 */
function recordPlay(track) {
  track = sanitizeTrack(track);
  if (!track || !track.id) return;
  const id = String(track.id);
  hydrate(id); // 下面大量 fallback 到 prev 的歌詞，必須先確保 prev 是完整的
  const prev = library[id];
  if (!prev) _entryCount++;
  const pick = (a, b) => (a !== undefined && a !== null && a !== '' ? a : b);
  library[id] = {
    id,
    url: pick(track.url, prev && prev.url) || null,
    title: pick(track.title, prev && prev.title) || '未知歌曲',
    artist: pick(track.artist, prev && prev.artist) || '',
    performer: pick(track.performer, prev && prev.performer) || '',
    uploader: pick(track.uploader, prev && prev.uploader) || '',
    isCover: track.isCover === true || (prev && prev.isCover === true),
    artistConfidence: pick(track.artistConfidence, prev && prev.artistConfidence) || 0,
    needsArtistConfirmation: track.needsArtistConfirmation === true,
    artistCandidates: Array.isArray(track.artistCandidates) ? track.artistCandidates : (prev && prev.artistCandidates) || [],
    cover: pick(track.cover, prev && prev.cover) || null,
    duration: pick(track.duration, prev && prev.duration) || 0,
    source: pick(track.source, prev && prev.source) || (track.url ? 'youtube' : 'local'),
    // 影片 id：重新下載與「是不是同一支影片」的比對都靠它；播放的 payload 通常沒帶，保留 prev 的。
    ...((track.videoId || (prev && prev.videoId)) ? { videoId: track.videoId || prev.videoId } : {}),
    // 還原所需：本機檔名 + 歌詞（含已羅馬化的 parsedLyrics）
    filename: pick(track.filename, prev && prev.filename) || null,
    lyrics: pick(track.lyrics, prev && prev.lyrics) || null,
    lyricsType: pick(track.lyricsType, prev && prev.lyricsType) || 'lrc',
    // 歌詞來源（manual＝使用者自己貼上／上傳）：逐字升級要靠它跳過手動歌詞，重建時不能掉
    lyricsSource: pick(track.lyricsSource, prev && prev.lyricsSource) || null,
    // 「歌詞待確認」只屬於當時那份歌詞：歌詞換掉了就不再成立
    ...(prev && prev.lyricsSuspect === true && (!track.lyrics || track.lyrics === prev.lyrics) ? { lyricsSuspect: true } : {}),
    parsedLyrics: (Array.isArray(track.parsedLyrics) && track.parsedLyrics.length)
      ? track.parsedLyrics : (prev && prev.parsedLyrics) || null,
    // 統一音量：整曲響度（LUFS）跟著記錄走，重新從媒體庫拉回時不必重量測。
    // 不能用 pick()：LUFS 是負數但 0 判定要走 typeof，避免 falsy 陷阱。
    loudnessLufs: (typeof track.loudnessLufs === 'number') ? track.loudnessLufs
      : (prev && typeof prev.loudnessLufs === 'number') ? prev.loudnessLufs : null,
    // 每首記憶的變調/變速
    pitchShift: typeof track.pitchShift === 'number' ? track.pitchShift : (prev && prev.pitchShift) || 0,
    playbackRate: typeof track.playbackRate === 'number' ? track.playbackRate : (prev && prev.playbackRate) || 1.0,
    // AI 人聲分離：recordPlay() 整個重建 library[id]（不是像 updateMeta 那樣 spread prev
    // 再蓋部分欄位），這三個欄位沒列進來就等於每次播放都被重置成「未分離」——
    // 2026-08-23 實測踩到：已分離的歌播放一次，媒體庫馬上又顯示「分離人聲」按鈕。
    // track 這邊來自面板送的 play:track payload，通常沒有這三個欄位（面板不需要送），
    // 一律優先保留 prev 已經記錄的分離結果。
    vocalsFile: pick(track.vocalsFile, prev && prev.vocalsFile) || null,
    instrumentalFile: pick(track.instrumentalFile, prev && prev.instrumentalFile) || null,
    // 伴奏響度只信任伺服器量測的快取；讀取時另核對檔名與檔案指紋。
    ...(prev?.instrumentalLoudness ? { instrumentalLoudness: prev.instrumentalLoudness } : {}),
    separationStatus: (track.separationStatus && track.separationStatus !== 'none')
      ? track.separationStatus : (prev && prev.separationStatus) || 'none',
    // 匯入時（rememberImport）存進來、播放時的 payload 常常沒帶的欄位：重建時同樣要保留，
    // 否則播一次專輯名、原始檔名就不見。LRC 內建 offset 與「時長不符」只屬於那份歌詞，
    // 歌詞換掉了才跟著新歌詞走。
    album: pick(track.album, prev && prev.album) || '',
    originalName: pick(track.originalName, prev && prev.originalName) || '',
    ...(() => {
      const sameLyrics = !!prev && (!track.lyrics || track.lyrics === prev.lyrics);
      return {
        lrcOffset: track.lrcOffset || (sameLyrics && Number.isFinite(prev.lrcOffset) ? prev.lrcOffset : 0),
        lyricsDurationVerified: typeof track.lyricsDurationVerified === 'boolean' ? track.lyricsDurationVerified
          : (sameLyrics && typeof prev.lyricsDurationVerified === 'boolean' ? prev.lyricsDurationVerified : null),
      };
    })(),
    playCount: (prev ? prev.playCount : 0) + 1,
    lastPlayed: Date.now(),
  };
  if (keepsEditedLyrics(prev, library[id])) library[id].lyricsEdited = true;
  markLyricsTouched(id);
  markDirty(id);
  scheduleSave();
}

// entry 已 hydrate 並被改寫：記憶體歌詞是權威值，存檔時比對雜湊決定要不要寫歌詞檔。
// 只改 key/播放次數這類中繼資料時雜湊不變，就不會重寫歌詞檔。
function markLyricsTouched(id) {
  id = String(id);
  _japaneseMemo.delete(id);
  _lyricLevels.delete(id);
  if (_pendingLyricDeletes.has(id)) {
    // 同一首在存檔前被移除又重新加入：磁碟上那份是舊 entry 的歌詞，新 entry 的記憶體值
    // 才是權威。用不會跟任何內容相符的雜湊強迫下一次存檔覆寫（或刪掉）舊檔。
    _pendingLyricDeletes.delete(id);
    _lyricsDigest.set(id, 'stale');
    _hydrated.add(id);
    _lyricsCheck.add(id);
    return;
  }
  // 唯一會走到「未 hydrate」的情況是歌詞檔損毀讀不到：這時若記憶體也沒有歌詞，
  // 不能拿空值宣稱權威去覆蓋那個檔（留著還有機會手動救回）。
  if (!_hydrated.has(id) && !hasInlineLyrics(library[id])) return;
  _hydrated.add(id);
  _lyricsCheck.add(id);
}

/** 匯入完成即保存 video ID 對應資料，讓尚未播放的重複匯入也能命中。 */
function rememberImport(track) {
  track = sanitizeTrack(track);
  if (!track || !track.id) return;
  hydrate(track.id);
  const prev = library[String(track.id)] || {};
  if (!library[String(track.id)]) _entryCount++;
  library[String(track.id)] = {
    ...prev,
    ...track,
    playCount: prev.playCount || 0,
    lastPlayed: prev.lastPlayed || 0,
    // 剛匯入的 track 不可能帶有分離結果（那是之後使用者自己按分離才有的），`{...prev, ...track}`
    // 若直接讓 sanitizeTrack() 給的預設值（none/null）覆蓋，重新匯入同一部影片會把已經分離過
    // 的紀錄清空——跟 recordPlay() 那個坑同一個模式，這裡也要保留 prev 的分離結果。
    vocalsFile: track.vocalsFile || prev.vocalsFile || null,
    instrumentalFile: track.instrumentalFile || prev.instrumentalFile || null,
    separationStatus: (track.separationStatus && track.separationStatus !== 'none')
      ? track.separationStatus : (prev.separationStatus || 'none'),
    // 重新匯入換了歌詞：舊歌詞的「待確認」標記不再成立
    lyricsSuspect: prev.lyricsSuspect === true && (!track.lyrics || track.lyrics === prev.lyrics),
  };
  markLyricsTouched(track.id);
  markDirty(track.id);
  // 匯入流程走到這裡代表音檔已完成落地；不必等下一次目錄掃描才讓 UI 顯示可播放。
  noteAudioSnapshot(track.filename, true);
  scheduleSave();
}

/** 合併更新某筆記錄（不累加播放次數）。用於：羅馬化完成後補上 parsedLyrics、調 key 後存變調等。 */
function updateMeta(id, partial) {
  if (!id || !partial || typeof partial !== 'object') return;
  id = String(id);
  if (!library[id]) return; // 只更新已存在的記錄（避免無中生有）
  // 只改中繼資料（調 key、改名）時不必讀歌詞檔：未 hydrate 的 entry 直接改，
  // 存檔時不會碰它的歌詞檔。partial 若帶歌詞欄位（例如羅馬化補 parsedLyrics），
  // 才先 hydrate，讓沒被 partial 蓋到的其他歌詞欄位保持完整。
  const touchesLyrics = LYRIC_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(partial, field));
  if (touchesLyrics) {
    const parsedOnly = Object.hasOwn(partial, 'parsedLyrics')
      && !Object.hasOwn(partial, 'lyrics') && !Object.hasOwn(partial, 'manualLyrics');
    hydrate(id, parsedOnly);
    // 不能讓單獨補上的諧音、羅馬化或重洗結果被當成整份歌詞，寫掉讀不到的原文。
    if (parsedOnly && !_hydrated.has(id)) {
      const message = '無法讀取原歌詞，本次更新未寫入媒體庫。請檢查原歌詞檔是否完整且可讀。';
      _errorReporter?.({ area: '媒體庫保存', message });
      throw new Error(message);
    }
  }
  library[id] = { ...library[id], ...partial };
  if (touchesLyrics || _hydrated.has(id)) markLyricsTouched(id);
  markDirty(id);
  scheduleSave();
}

/**
 * 這首是不是日文歌（看已解析的歌詞，規則見 utils/japanese-song.js）。歌單／面板用來決定歌名要不要簡轉繁。
 * 第一次問會讀一次歌詞檔，之後記在記憶體，歌詞改動（markLyricsTouched）或移除時才重算。
 */
function isJapaneseEntry(id) {
  if (id === undefined || id === null || id === '') return false;
  id = String(id);
  if (_japaneseMemo.has(id)) return _japaneseMemo.get(id);
  if (!library[id]) return false;
  let result = false;
  try {
    const entry = getEntry(id);
    result = !!entry && isJapaneseSong(entry.parsedLyrics);
  } catch (_) { result = false; }
  _japaneseMemo.set(id, result);
  return result;
}

// 僅供清單標籤。已載入或待寫的歌詞仍以記憶體為準；播放本身仍由 getEntry 取全文。
function readLyricLevel(id, classify) {
  id = String(id);
  const entry = library[id];
  if (!entry || _hydrated.has(id) || _lyricsCheck.has(id)) return classify(getEntry(id));
  const saved = _lyricLevels.get(id);
  if (saved) _lyricLevels.delete(id); // 命中時移至尾端，失敗或分檔消失不留舊標籤。
  let file, stat;
  try {
    file = lyricsFileFor(id);
    stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  } catch (_) { return classify(getEntry(id)); }
  if (!stat) return classify(entry);
  if (saved && saved.classify === classify && saved.type === entry.lyricsType
    && saved.mtimeNs === stat.mtimeNs && saved.ctimeNs === stat.ctimeNs
    && saved.size === stat.size && saved.ino === stat.ino && saved.dev === stat.dev) {
    _lyricLevels.set(id, saved);
    return saved.level;
  }
  const blob = readLyricsBlob(id, file);
  if (!blob) return classify(entry); // 讀取失敗下次重試。
  const level = classify({ lyrics: blob.lyrics, lyricsType: entry.lyricsType, parsedLyrics: blob.parsedLyrics });
  if (_lyricLevels.size >= MAX_ENTRIES) _lyricLevels.delete(_lyricLevels.keys().next().value);
  _lyricLevels.set(id, {
    level, classify, type: entry.lyricsType, mtimeNs: stat.mtimeNs, ctimeNs: stat.ctimeNs,
    size: stat.size, ino: stat.ino, dev: stat.dev,
  });
  return level;
}

/** 取得單筆記錄（含歌詞/檔名/變調），供從媒體庫即時還原。需要時會從磁碟讀回歌詞。 */
function getEntry(id, { cacheJapanese = false, onLyricsReadError } = {}) {
  if (!id) return null;
  id = String(id);
  const entry = library[id];
  if (!entry) return null;
  let result = entry;
  if (!_hydrated.has(id)) {
    if (_lyricsCheck.has(id)) {
      hydrate(id);
      result = library[id];
    } else {
      const blob = readLyricsBlob(id, undefined, false, onLyricsReadError);
      if (blob !== null) result = { ...entry, ...blob };
    }
  }
  // 還原待播清單已經讀過歌詞。第一份歌單快照可以沿用日文判定。
  if (cacheJapanese && !_japaneseMemo.has(id)) {
    _japaneseMemo.set(id, isJapaneseSong(result.parsedLyrics));
  }
  return result;
}

// Replacing the entry object during ordinary metadata/lyrics edits does not end its lifetime.
function captureAudioRepairTarget(id) {
  id = String(id || '');
  if (!library[id]) return null;
  if (!_audioRepairOwners.has(id)) _audioRepairOwners.set(id, { pending: 0 });
  const owner = _audioRepairOwners.get(id);
  owner.pending++;
  let released = false;
  return {
    isCurrent: () => !released && !!library[id] && _audioRepairOwners.get(id) === owner,
    release() {
      if (released) return;
      released = true;
      if (--owner.pending === 0 && _audioRepairOwners.get(id) === owner) _audioRepairOwners.delete(id);
    },
  };
}

/**
 * 只取中繼資料（標題、檔名、網址、狀態…），不讀歌詞檔；歌詞欄位可能不存在。
 * 給一次要掃很多首、又用不到歌詞的路徑用（點歌目錄、改名同步）。
 */
function peekEntry(id) {
  if (!id) return null;
  return library[String(id)] || null;
}

function hasEntry(id) {
  return !!id && Object.prototype.hasOwnProperty.call(library, String(id));
}

// 同一首歌被不同 YouTube 上傳各匯入一次時，videoId 不同、rememberImport() 的 dedupe
// 完全不會發現——2026-09-08 實測撞到（「北極雪」兩個上傳各收一份）。這裡改用「歌手+歌名」
// 當第二層 key；NFKC 正規化＋去空白/標點，才擋得住全形/半形、有無空白這類差異。
// 繁簡也要當成同一首：同一首歌常有繁體（台灣官方）與簡體（對岸搬運）兩種上傳，
// 「周杰倫 - 告白氣球」跟「周杰伦 - 告白气球」原本被當成兩首各收一份。繁→簡是多對一，比對較穩。
let toSimplifiedForIdentity = null;
function simplifyForIdentity(text) {
  if (toSimplifiedForIdentity === null) {
    try { toSimplifiedForIdentity = require('opencc-js').Converter({ from: 'tw', to: 'cn' }); } catch (_) { toSimplifiedForIdentity = false; }
  }
  if (!toSimplifiedForIdentity) return text;
  try { return toSimplifiedForIdentity(text); } catch (_) { return text; }
}

function normalizeIdentityPart(value) {
  return simplifyForIdentity(String(value || '').normalize('NFKC'))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function identityKey(artist, title) {
  const t = normalizeIdentityPart(title);
  if (!t) return null; // 沒有歌名就沒有比對意義，避免把一堆「歌手相同、歌名空白」的都判成重複
  return `${normalizeIdentityPart(artist)}::${t}`;
}

function entryIdentityKey(entry) {
  const artist = entry.artist;
  const title = entry.title;
  // Preserve existing coercion semantics for old or externally edited metadata.
  if (typeof entry !== 'object' || typeof artist !== 'string' || typeof title !== 'string') {
    return identityKey(artist, title);
  }
  let cached = _identityKeys.get(entry);
  if (!cached || cached.artist !== artist || cached.title !== title) {
    cached = { artist, title, key: identityKey(artist, title) };
    _identityKeys.set(entry, cached);
  }
  return cached.key;
}

/** 找第一筆同歌手、歌名但不同 id 的紀錄。若傳入 inspect，逐筆檢視所有同名版本，
 * 讓匯入端能避開缺檔版本的檔名，並傳回第一筆被接受的版本。 */
function findByIdentity(artist, title, excludeId, inspect) {
  const key = identityKey(artist, title);
  if (!key) return null;
  const exclude = excludeId != null ? String(excludeId) : null;
  let first = null;
  for (const id of Object.keys(library)) {
    if (id === exclude) continue;
    const entry = library[id];
    if (entryIdentityKey(entry) !== key) continue;
    if (!inspect) return entry;
    if (inspect(entry) && !first) first = entry;
  }
  return first;
}

/**
 * 回傳可重用的檔名存在查詢。這是播放清單同步專用的批次快照；播放
 * 前的安全檢查仍會走下方 audioExists() 的即時檔案檢查，避免快取造成誤播。
 */
function getAudioExistsLookup({ now = Date.now, readDirectory = fs.readdirSync } = {}) {
  const checkedAt = now();
  if (checkedAt - _audioSnapshot.checkedAt >= AUDIO_SNAPSHOT_TTL_MS) {
    let files = new Set();
    try {
      files = new Set(readDirectory(DOWNLOADS_DIR));
    } catch (_) {
      // downloads 尚未建立或暫時無法讀取時，安全地視為沒有可播放的本機音檔。
    }
    _audioSnapshot = { checkedAt, files };
  }
  const files = _audioSnapshot.files;
  return (filename) => typeof filename === 'string' && filename.length > 0 && files.has(filename);
}

function noteAudioSnapshot(filename, available) {
  if (!_audioSnapshot.checkedAt || !filename || typeof filename !== 'string') return;
  if (available) _audioSnapshot.files.add(filename);
  else _audioSnapshot.files.delete(filename);
}

function resetAudioStatusCache() {
  _audioSnapshot = { checkedAt: 0, files: new Set() };
}

/** 判斷某本機音檔是否仍存在於 downloads/。 */
function audioExists(filename) {
  if (!filename || typeof filename !== 'string') return false;
  try { return fs.existsSync(path.join(DOWNLOADS_DIR, filename)); } catch (e) { return false; }
}

// Explicit reimport can trigger a new download. Do not infer that a file
// is missing when its storage cannot be checked.
function reimportAudioStatus(filename) {
  if (!filename || typeof filename !== 'string') return 'missing';
  try {
    fs.statSync(path.join(DOWNLOADS_DIR, filename));
    return 'available';
  } catch (error) {
    return error?.code === 'ENOENT' || error?.code === 'ENOTDIR' ? 'missing' : 'unreadable';
  }
}

/**
 * 音檔遺失時能怎麼補回（給面板決定要顯示「自動補回」還是「重新匯入」）：
 * - 'redownload'：有 YouTube 網址（紀錄本身或媒體庫那筆），可以自動重新下載。
 * - 'no-source'：標成 YouTube 來源，但網址不見、也推不回來；只能重新匯入檔案或重新搜尋。
 * - 'reimport'：使用者自己匯入的本機檔案，需要重新匯入。
 */
function recoveryUrlFor(track) {
  if (!track || typeof track !== 'object') return null;
  const { isYouTubeUrl } = require('../utils/youtube-url');
  if (isYouTubeUrl(track.url)) return track.url;
  const entry = track.id !== undefined && track.id !== null ? library[String(track.id)] : null;
  if (entry && isYouTubeUrl(entry.url)) return entry.url;
  return null;
}

function audioRecoveryKind(track) {
  if (recoveryUrlFor(track)) return 'redownload';
  const entry = track && track.id !== undefined && track.id !== null ? library[String(track.id)] : null;
  const source = (track && track.source) || (entry && entry.source) || '';
  return source === 'youtube' ? 'no-source' : 'reimport';
}

/** 衍生播放可用性，不寫回持久化資料；exists 參數讓故障測試不必碰真 downloads/。 */
function audioStatus(track, exists = audioExists) {
  const filename = track && typeof track.filename === 'string' ? track.filename : '';
  const available = !!filename && exists(filename);
  if (available) return { audioAvailable: true, audioMissing: false };
  return { audioAvailable: false, audioMissing: true, audioRecovery: audioRecoveryKind(track) };
}

/** 總筆數沿用現有上限計數，不為了狀態摘要重建或排序清單。 */
function getLibraryCount() { return _entryCount; }

/** 取得媒體庫清單（依播放次數→最近排序） */
function getLibrary() {
  return Object.values(library).sort(
    (a, b) => (b.playCount - a.playCount) || (b.lastPlayed - a.lastPlayed)
  );
}

/**
 * 媒體庫面板只需要可瀏覽／分離／試聽的摘要。歌詞與 parsedLyrics 可能讓 100 首
 * 就變成數 MB；10k 媒體庫若把完整內容塞進 Socket 會完全失去擴充性。
 * 單曲完整資料仍由 getEntry()/library:reimport 按需取得。
 */
function toLibrarySummary(entry, exists = null) {
  if (!entry || typeof entry !== 'object') return null;
  // 「音檔遺失」篩選與批次補回：用目錄快照判斷，跟播放清單同一套（每秒至多一次 readdir）。
  const audio = exists ? audioStatus(entry, exists) : null;
  return {
    ...(audio && audio.audioMissing ? { audioMissing: true, audioRecovery: audio.audioRecovery } : {}),
    id: entry.id,
    title: entry.title || '未知歌曲',
    artist: entry.artist || '',
    cover: entry.cover || null,
    duration: entry.duration || 0,
    playCount: entry.playCount || 0,
    lastPlayed: entry.lastPlayed || 0,
    separationStatus: entry.separationStatus || 'none',
    vocalsFile: entry.vocalsFile || null,
    instrumentalFile: entry.instrumentalFile || null,
    // 歌曲庫的「缺歌詞」篩選與歌詞狀態欄只需要有沒有、哪一種；歌詞內容仍不送（見上方說明）。
    // 未 hydrate 的 entry 記憶體裡沒有歌詞欄位，要看分檔在不在（2026-09-28：原本只看記憶體，
    // 導致沒讀進來的歌全被標成「無歌詞」）。lyricsType 不屬於歌詞分檔，一直留在 entry 上。
    hasLyrics: entryHasLyrics(entry.id, entry),
    lyricsType: entryHasLyrics(entry.id, entry) ? (entry.lyricsType || 'lrc') : null,
    // 手動選／貼的歌詞：批次升級逐字不會動它，卡片上要讓使用者看得出來
    lyricsLocked: isLyricsLocked(entry),
    // 線上找到同一首、內容卻跟現在這份對不上：現在這份可能是之前比對錯拿到的
    lyricsSuspect: entry.lyricsSuspect === true,
  };
}

function getLibrarySummary() {
  const exists = getAudioExistsLookup();
  return getLibrary().map((entry) => toLibrarySummary(entry, exists)).filter(Boolean);
}

/** 一首邏輯歌曲可能有原音訊＋人聲＋伴奏三個實體資產。 */
function collectMediaFilenames(track, target = new Set()) {
  if (!track || typeof track !== 'object') return target;
  for (const field of ['filename', 'vocalsFile', 'instrumentalFile']) {
    const value = track[field];
    if (typeof value === 'string' && value) target.add(path.basename(value));
  }
  return target;
}

/** 分離中的工作仍可能正在讀來源音檔；cleanup 不可把它從腳下刪掉。 */
function getProcessingMediaFilenames() {
  const keep = new Set();
  for (const entry of Object.values(library)) {
    if (entry?.separationStatus === 'processing') {
      collectMediaFilenames(entry, keep);
    }
  }
  return keep;
}

function remove(id) {
  id = String(id || '');
  if (library[id]) {
    const wasDirty = _dirtyEntryIds.has(id);
    _dirtyEntryIds.add(id); // listener 取 state snapshot 時，強制這首走完整 fallback。
    if (_beforeRemovalListener && _beforeRemovalListener([id]) === false) {
      if (!wasDirty) _dirtyEntryIds.delete(id);
      return false;
    }
    delete library[id];
    forgetLyricsState(id);
    _entryCount = Math.max(0, _entryCount - 1);
    _dirtyEntryIds.delete(id);
    scheduleSave();
    return true;
  }
  return false;
}

function clear() {
  const ids = Object.keys(library);
  const previouslyDirty = new Set(_dirtyEntryIds);
  ids.forEach((id) => _dirtyEntryIds.add(id));
  if (_beforeRemovalListener && ids.length && _beforeRemovalListener(ids) === false) {
    _dirtyEntryIds.clear();
    previouslyDirty.forEach((id) => _dirtyEntryIds.add(id));
    return false;
  }
  library = Object.create(null);
  ids.forEach(forgetLyricsState);
  _entryCount = 0;
  _dirtyEntryIds.clear();
  scheduleSave();
  return true;
}

/**
 * 清理已下載音檔：刪除 downloads/ 內「不在目前播放清單」的音檔。
 * 媒體庫保留 YT 網址，之後可重抓，故刪音檔不會遺失歌曲記錄。
 * @param {Set<string>} keepFilenames 目前播放清單正在用的檔名集合
 * @returns {{deleted:number, freedBytes:number}}
 */
function cleanupFileVersion(stat) {
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}

function cleanupAudio(keepFilenames = new Set(), { dryRun = false, previewFiles = null } = {}) {
  keepFilenames = new Set(keepFilenames);
  const eligible = new Set();
  const { isYouTubeUrl } = require('../utils/youtube-url');
  const protectedIds = new Set(require('./bgm-playlist').list());
  for (const playlist of require('./saved-playlists').list()) {
    for (const id of playlist.trackIds || []) protectedIds.add(id);
  }
  for (const entry of Object.values(library)) {
    if (!entry) continue;
    const media = collectMediaFilenames(entry, new Set());
    if (!isYouTubeUrl(entry.url) || protectedIds.has(String(entry.id))) {
      for (const name of media) keepFilenames.add(name);
    } else {
      for (const name of media) eligible.add(name);
    }
  }
  const activeImports = Object.keys(require('./import-temp-registry').getEntries());
  let deleted = 0, freedBytes = 0;
  const deletedNames = new Set();
  let repairedEntries = 0;
  let names;
  try {
    names = fs.readdirSync(DOWNLOADS_DIR);
  } catch (err) {
    if (err?.code === 'ENOENT') return { deleted, freedBytes };
    // Enumeration failed before any file could be considered or removed.
    log.warn('[MediaCleanup] DOWNLOADS_READ_FAILED');
    return { error: 'directory_read_failed' };
  }
  try {
    for (const name of names) {
      if ((!dryRun && previewFiles && !previewFiles.has(name))
        || keepFilenames.has(name) || !eligible.has(name) || name.startsWith('.')
        || !/\.(?:mp3|m4a|wav|flac|ogg|opus|aac|webm)$/i.test(name)
        || activeImports.some((id) => name.startsWith(`${id}.`))) continue;
      const fp = path.join(DOWNLOADS_DIR, name);
      try {
        const st = fs.lstatSync(fp);
        if (st.isFile()) {
          // The preview is an upper bound. Recheck current protection and skip a
          // file that was downloaded/replaced at the same name after confirmation opened.
          if (previewFiles) {
            const version = cleanupFileVersion(st);
            if (dryRun) previewFiles.set(name, version);
            else if (previewFiles.get(name) !== version) continue;
          }
          freedBytes += st.size;
          if (!dryRun) fs.unlinkSync(fp);
          deletedNames.add(name);
          if (!dryRun) noteAudioSnapshot(name, false);
          deleted++;
        }
      } catch (e) { /* 略過單檔錯誤 */ }
    }

    // library-only 的分離 stem 可以依既有「清掉不在播放清單的音檔」語意被刪除，
    // 但 metadata 不能繼續假裝檔案還在。原始 filename 刻意保留：reimport 本來就會
    // 先 audioExists()，不存在時再用 URL 重抓；這份檔名仍有歷史／重新下載價值。
    if (!dryRun && deletedNames.size) {
      for (const entry of Object.values(library)) {
        if (!entry) continue;
        let repaired = false;
        if (entry.vocalsFile && deletedNames.has(path.basename(entry.vocalsFile))) {
          entry.vocalsFile = null;
          repaired = true;
        }
        if (entry.instrumentalFile && deletedNames.has(path.basename(entry.instrumentalFile))) {
          entry.instrumentalFile = null;
          repaired = true;
        }
        if (repaired) {
          if (entry.separationStatus === 'done') entry.separationStatus = 'none';
          markDirty(entry.id);
          repairedEntries++;
        }
      }
      if (repairedEntries) scheduleSave();
    }
    if (dryRun) log.info(`音檔清理預覽: ${deleted} 個可清理音檔`);
    else log.info(`音檔清理: 刪除 ${deleted} 個檔、釋放 ${(freedBytes / 1048576).toFixed(1)}MB`);
  } catch (err) {
    log.warn(`音檔清理失敗: ${err.message}`);
  }
  return { deleted, freedBytes, repairedEntries };
}

require('../utils/exit-hooks').onExit(() => { if (_saveTimer) { clearTimeout(_saveTimer); try { saveNow(); } catch (e) { /* 靜默 */ } } });

function setErrorReporter(fn) { _errorReporter = typeof fn === 'function' ? fn : null; }
module.exports = {
  recordPlay, rememberImport, updateMeta, getEntry, readLyricLevel, peekEntry, captureAudioRepairTarget, hasEntry, findByIdentity, isJapaneseEntry,
  audioExists, audioStatus, reimportAudioStatus, getAudioExistsLookup, resetAudioStatusCache, noteAudioSnapshot,
  recoveryUrlFor, audioRecoveryKind, deriveYouTubeVideoId, backfillYouTubeUrl, youtubeWatchUrl,
  getLibrary, getLibraryCount, getLibrarySummary, toLibrarySummary,
  collectMediaFilenames, getProcessingMediaFilenames,
  isEntryDurable, setDurabilityListener, setBeforeRemovalListener, setProtectedEntryIdsProvider, setLyricsLockedProvider, isLyricsLocked,
  remove, clear, cleanupAudio, setErrorReporter, saveNow, flushForBackup,
  MAX_ENTRIES,
};
