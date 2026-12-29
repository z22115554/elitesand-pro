/**
 * 音訊處理服務
 * 
 * 功能：
 * 1. YouTube 連結處理（yt-dlp 串接）
 * 2. 音訊串流
 * 3. 智慧標題解析（Phase 3 增強：過濾更多干擾詞）
 */
const { execFile, spawn, terminate, waitForTermination, shutdown: shutdownProcesses } = require('../utils/owned-process');
const { StringDecoder } = require('string_decoder');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { promisify } = require('util');
const { fetchWithTimeout } = require('../utils/helpers');
const { LyricsEngine, DURATION_TOLERANCE } = require('./lyrics-engine');
const { createLogger } = require('../utils/logger');
const log = createLogger('Audio');
const { isYouTubeUrl, isPlaylistUrl, extractVideoId, parseYouTubeUrl } = require('../utils/youtube-url');
const { assessYouTubeImport } = require('../utils/youtube-import-risk');
const ffmpegProvider = require('./ffmpeg-provider');
const importTempRegistry = require('./import-temp-registry');
const { inspectDiskSpace, appendDiskSpaceWarning } = require('./disk-space');
const { downloadsDir } = require('../utils/app-paths');
const { getYtdlpCommand } = require('../utils/ytdlp-command');
const ytdlpUpdater = require('./ytdlp-updater');
const { PREFERRED_POT_PROVIDER } = require('./ytdlp-pot-provider-candidates');
const ytdlpCaps = require('../utils/ytdlp-capabilities');
const { publicResults, publicSongs, clearPublicResults } = require('./youtube-public-search');
const { prepareAudio, takeAudio } = require('./youtube-prepared-audio');

const execFileAsync = promisify(execFile);
const YTDLP_COMMAND = getYtdlpCommand();

// ─── yt-dlp 命令超時設定 ───
const YTDLP_INFO_TIMEOUT = 45000;     // 取得影片資訊超時: 45s
const YTDLP_SEARCH_TIMEOUT = 15000;   // 搜尋只讀扁平 metadata，逾時要比單曲 inspect 短
const YOUTUBE_MUSIC_SEARCH_TIMEOUT = 30000; // Music needs discovery plus per-song metadata; results stream while waiting.
const YTDLP_DOWNLOAD_TIMEOUT = 300000; // 下載音訊超時: 5min
const YTDLP_MAX_BUFFER = 10 * 1024 * 1024; // 10MB
const YTDLP_METADATA_PRINT = 'before_dl:__ES_META__%()j';
// A full dump can contain megabytes of unused formats, storyboards and
// subtitles per video. Keep the fields used by cards, inspection and audio.
const YTDLP_INSPECTION_PRINT = '%(.{id,title,duration,thumbnail,album,track,artist,artists,album_artist,channel,channel_id,'
  + 'uploader,uploader_id,description,categories,availability,is_live,live_status,view_count,webpage_url,'
  + 'extractor,has_drm,url,format_id,protocol,ext,container,acodec,vcodec,abr,asr,tbr,audio_channels,filesize,'
  + 'downloader_options,http_headers})j';
// YouTube 匯入的安全退路：先維持匿名、預設 client 與最佳 audio-only。
//
// EJS fallback 只從 yt-dlp 官方的 yt-dlp/ejs GitHub component 來源取 challenge solver；
// 不在第一擊就開 remote components。PO Token 階段只切 mweb，交給 yt-dlp 內建
// provider framework 使用「已安裝」的 provider；Elitesand 不會在匯入途中靜默下載或
// 執行第三方 provider。這樣第三方供應鏈仍由打包/授權流程獨立審核。
const YTDLP_PRIMARY_DOWNLOAD_STRATEGY = {
  id: 'primary-audio',
  extraArgs: [],
  cookieArgs: [],
  extractorArgs: [],
  format: 'bestaudio/best',
  concurrentFragments: 4,
};
const YTDLP_EJS_DOWNLOAD_STRATEGY = {
  id: 'ejs-audio',
  extraArgs: ['--remote-components', 'ejs:github'],
  cookieArgs: [],
  extractorArgs: [],
  format: 'bestaudio/best',
  concurrentFragments: 4,
};
const YTDLP_PO_MWEB_DOWNLOAD_STRATEGY = {
  id: 'pot-mweb-audio',
  // 正式預選 Provider：bgutil-ytdlp-pot-provider 2.0.0。
  // 目前只固定候選與介面，不在匯入時自動下載/執行；真正打包另走供應鏈與 GPLv3 審核。
  providerCandidate: PREFERRED_POT_PROVIDER.id,
  providerVersion: PREFERRED_POT_PROVIDER.version,
  providerMode: PREFERRED_POT_PROVIDER.mode,
  providerEndpoint: `http://${PREFERRED_POT_PROVIDER.host}:${PREFERRED_POT_PROVIDER.port}`,
  extraArgs: ['--remote-components', 'ejs:github'],
  cookieArgs: [],
  extractorArgs: ['--extractor-args', 'youtube:player_client=mweb'],
  format: 'bestaudio/best',
  concurrentFragments: 4,
};
// DASH/HTTPS 仍遇到 403 時保留既有 HLS 救援；HLS 不做多片段併發，降低被限流機率。
const YTDLP_HLS_DOWNLOAD_STRATEGIES = [
  { id: 'hls-audio', extraArgs: [], cookieArgs: [], extractorArgs: ['--extractor-args', 'youtube:player_client=web_safari'], format: 'bestaudio[protocol^=m3u8]', concurrentFragments: 1 },
  { id: 'hls-combined', extraArgs: [], cookieArgs: [], extractorArgs: ['--extractor-args', 'youtube:player_client=web_safari'], format: 'best[protocol^=m3u8]', concurrentFragments: 1 },
];
// 舊 client 僅保留給純 403 相容性救援，不用它們掩蓋真正的登入需求。
const YTDLP_CLIENT_FALLBACK_STRATEGIES = [
  { id: 'android-audio', extraArgs: [], cookieArgs: [], extractorArgs: ['--extractor-args', 'youtube:player_client=android'], format: 'bestaudio/best', concurrentFragments: 4 },
  { id: 'ios-audio', extraArgs: [], cookieArgs: [], extractorArgs: ['--extractor-args', 'youtube:player_client=ios'], format: 'bestaudio/best', concurrentFragments: 4 },
];
/** 比對「先搜的歌詞」跟解析結果是不是同一首：忽略大小寫、全半形、空白與標點。兩邊都要有值。 */
function lyricsMatchKey(artist, title) {
  const norm = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const a = norm(artist);
  const t = norm(title);
  return a && t ? `${a}|${t}` : '';
}

// 播放模式不轉 mp3、直接播的下載格式（瀏覽器與 Electron 都能播）
const PLAYABLE_ORIGINAL_AUDIO_EXTS = new Set(['.webm', '.m4a', '.opus', '.ogg', '.mp3', '.aac']);
const YTDLP_SOURCE_FORMAT_PRINT = 'after_move:__ES_FORMAT__%(format_id)s|%(acodec)s|%(abr)s|%(protocol)s';

// ─── yt-dlp 執行環境：強制 UTF-8 輸出（跨機器穩定）───
// Windows 上 Python(yt-dlp) 的 stdout 被導管(pipe)時，預設用「系統 ANSI codepage」
// （繁中機器多為 cp950、簡中 cp936…）輸出，而非 UTF-8。含中文的影片標題會被
// Node 以 UTF-8 解碼成亂碼，連帶歌詞自動搜尋拿到錯字串而失敗。
// 設 PYTHONIOENCODING/PYTHONUTF8 強制 yt-dlp 一律輸出 UTF-8，朋友機器 locale 不同也不亂碼。
// （開發者自己的機器若已開「Beta: UTF-8」或 codepage 剛好，才會一直沒踩到這個坑。）
const YTDLP_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };

const YTDLP_COOKIE_BROWSERS = new Set(['edge', 'chrome', 'firefox', 'brave', 'chromium', 'opera', 'vivaldi']);
const YTDLP_BASE_OPTS = { encoding: 'utf8', env: YTDLP_ENV, windowsHide: true, isolateExtractorTemp: true };
const activeImports = new Map();
// Keep the most recent duplicate confirmation without leaving an unreferenced
// file on disk or downloading it again when the user chooses Replace.
const duplicateImports = new Map();
const DUPLICATE_CACHE_MAX_BYTES = 32 * 1024 * 1024;
function cacheDuplicateImport(videoId, track, bytes) {
  const previous = duplicateImports.get(videoId);
  if (previous) clearTimeout(previous.timer);
  while (duplicateImports.size >= 2) {
    const key = duplicateImports.keys().next().value;
    clearTimeout(duplicateImports.get(key).timer); duplicateImports.delete(key);
  }
  const timer = setTimeout(() => duplicateImports.delete(videoId), 5 * 60 * 1000);
  timer.unref?.();
  duplicateImports.set(videoId, { track, bytes, timer });
}
const prefetchedInfo = new Map();
const requestControllers = new Map();
// 所有會呼叫 yt-dlp 的工作共用這個佇列：不只實際下載，也包含 Twitch／面板
// 在下載前做的 metadata 檢查。否則直播中多人同時 !點歌，會各自啟動多個
// --dump-json 子程序，和下載競爭 CPU／記憶體而讓整台機器看似卡住。
const importQueue = [];
let activeYtDlpJobs = 0;
let ffmpegTail = Promise.resolve();
const PREFETCH_TTL_MS = 10 * 60 * 1000;

const YOUTUBE_SEARCH_LIMIT_MAX = 10;
const YOUTUBE_MUSIC_SEARCH_GRACE_MS = 500;
const YOUTUBE_SEARCH_CACHE_TTL_MS = 60000;
const YOUTUBE_SEARCH_CACHE_MAX = 32;
const youtubeSearchCache = new Map();
const activeDesktopSearches = new Map();
const searchInspectionCache = new Map();

function subscribeDesktopSearch(key, signal, onUpdate, run) {
  let search = activeDesktopSearches.get(key);
  const start = !search;
  if (start) {
    search = { controller: new AbortController(), subscribers: new Set(), latest: null };
    activeDesktopSearches.set(key, search);
  }
  const removeSearch = () => {
    if (activeDesktopSearches.get(key) !== search) return false;
    activeDesktopSearches.delete(key);
    return true;
  };
  return new Promise((resolve, reject) => {
    const finish = (callback, result) => {
      if (!search.subscribers.delete(subscriber)) return;
      signal?.removeEventListener('abort', onAbort);
      if (!search.subscribers.size && removeSearch()) search.controller.abort();
      callback(result);
    };
    const subscriber = {
      update(update) {
        try { onUpdate(cloneYouTubeSearchResult(update)); }
        catch (error) { finish(reject, error); }
      },
      resolve: (result) => finish(resolve, cloneYouTubeSearchResult(result)),
      reject: (error) => finish(reject, error),
    };
    const onAbort = () => subscriber.reject(new ImportCancelledError());
    search.subscribers.add(subscriber);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    else if (search.latest) subscriber.update(search.latest);
    if (!start || search.controller.signal.aborted) return;
    const complete = (method, value) => {
      removeSearch();
      for (const listener of search.subscribers) listener[method](value);
    };
    run(search.controller.signal, (snapshot) => {
      search.latest = snapshot;
      for (const listener of [...search.subscribers]) {
        if (search.subscribers.has(listener)) listener.update(snapshot);
      }
    }).then((result) => complete('resolve', result), (error) => complete('reject', error));
  });
}

function cloneYouTubeSearchResult(result) {
  return { ...result, results: result.results.map(entry => ({ ...entry })) };
}

function cachedYouTubeSearch(key) {
  const cached = youtubeSearchCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    youtubeSearchCache.delete(key);
    return null;
  }
  // Recently repeated queries remain available without keeping an unbounded
  // history. Only sanitized, successful results live in memory for one minute.
  youtubeSearchCache.delete(key);
  youtubeSearchCache.set(key, cached);
  return cloneYouTubeSearchResult(cached.result);
}

function cacheYouTubeSearch(key, result) {
  if (!result.results.length) return;
  const existing = youtubeSearchCache.get(key);
  if (result.partial && existing?.expiresAt > Date.now() && !existing.result.partial) return;
  youtubeSearchCache.delete(key);
  youtubeSearchCache.set(key, {
    result: cloneYouTubeSearchResult(result), expiresAt: Date.now() + YOUTUBE_SEARCH_CACHE_TTL_MS,
  });
  while (youtubeSearchCache.size > YOUTUBE_SEARCH_CACHE_MAX) {
    youtubeSearchCache.delete(youtubeSearchCache.keys().next().value);
  }
}
// 「找更多」往下翻的總筆數上限（只作用在一般 ytsearch 退路；YT Music 歌曲區塊本來就短）。
const YOUTUBE_SEARCH_FETCH_MAX = 50;
// 合輯／串燒／超長 mix：真的單曲幾乎不會這麼長，也不該擠在前排。標記後在 sanitize 裡
// 穩定排序沉到最後——不丟掉，使用者仍可往下捲或用「找更多」翻到。
const COMPILATION_TITLE_RE = /串[燒烧]|合[輯辑集]|精[選选](?:[輯辑集]|\s*\d|.{0,3}[首曲])|[選选]輯|medley|megamix|non\s*-?\s*stop|mixtape|full\s+album|完整專輯|完整专辑|作品集|歌單|歌单|playlist|連續播放|连续播放|連[唱奏]|连[唱奏]/i;
function isLikelyCompilationEntry(title, durationSec) {
  const d = Number.isFinite(durationSec) ? durationSec : 0;
  if (d >= 900) return true;                                                     // ≥ 15 分：單曲幾乎不可能
  if (d >= 420 && COMPILATION_TITLE_RE.test(String(title || ''))) return true;   // ≥ 7 分 ＋ 合輯字樣
  return false;
}
const YOUTUBE_SEARCH_QUERY_MIN = 2;
const YOUTUBE_SEARCH_QUERY_MAX = 100;

function normalizeYouTubeSearchQuery(value) {
  const query = String(value || '').replace(/\s+/g, ' ').trim();
  if (query.length < YOUTUBE_SEARCH_QUERY_MIN || query.length > YOUTUBE_SEARCH_QUERY_MAX) {
    const error = new Error(`搜尋文字需為 ${YOUTUBE_SEARCH_QUERY_MIN}–${YOUTUBE_SEARCH_QUERY_MAX} 個字元`);
    error.code = 'YOUTUBE_SEARCH_INVALID_QUERY';
    throw error;
  }
  return query;
}

function normalizeYouTubeSearchLimit(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return YOUTUBE_SEARCH_LIMIT_MAX;
  return Math.max(1, Math.min(YOUTUBE_SEARCH_LIMIT_MAX, parsed));
}

function isAllowedYouTubeThumbnail(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && (url.hostname === 'i.ytimg.com' || url.hostname.endsWith('.ytimg.com'));
  } catch (_) {
    return false;
  }
}

function sanitizeYouTubeSearchPayload(payload, limit = YOUTUBE_SEARCH_LIMIT_MAX) {
  const rawEntries = Array.isArray(payload?.entries) ? payload.entries : [];
  const results = [];
  const seen = new Set();
  for (const entry of rawEntries) {
    if (results.length >= YOUTUBE_SEARCH_FETCH_MAX) break; // 硬上限，界定排序／處理工作量
    const videoId = String(entry?.id || '').trim();
    if (!/^[A-Za-z0-9_-]{6,32}$/.test(videoId) || seen.has(videoId)) continue;
    const title = String(entry?.title || '').replace(/\s+/g, ' ').trim();
    if (!title) continue;
    seen.add(videoId);
    const thumbnails = Array.isArray(entry.thumbnails) ? entry.thumbnails : [];
    const thumbnailCandidate = [entry.thumbnail, ...thumbnails.map((item) => item?.url)]
      .find(isAllowedYouTubeThumbnail);
    const duration = Number(entry.duration);
    const durationRounded = Number.isFinite(duration) && duration >= 0 ? Math.round(duration) : 0;
    const viewCount = Number(entry.view_count);
    const liveStatus = typeof entry.live_status === 'string' ? entry.live_status : null;
    const cleanTitle = title.slice(0, 300);
    results.push({
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: cleanTitle,
      channel: String(entry.channel || entry.uploader || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      duration: durationRounded,
      thumbnail: thumbnailCandidate || '',
      viewCount: Number.isFinite(viewCount) && viewCount >= 0 ? Math.round(viewCount) : null,
      liveStatus,
      unavailable: liveStatus === 'is_live' || liveStatus === 'is_upcoming',
      isShort: /\/shorts\//i.test(String(entry.webpage_url || entry.original_url || entry.url || '')),
      isCompilation: isLikelyCompilationEntry(cleanTitle, durationRounded),
    });
  }
  // 合輯沉到最後，其餘維持來源順序（穩定排序）。
  const ordered = results
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.isCompilation === b.r.isCompilation ? a.i - b.i : (a.r.isCompilation ? 1 : -1)))
    .map((x) => x.r);
  const sliceTo = Math.max(1, Math.min(YOUTUBE_SEARCH_FETCH_MAX, Number.parseInt(limit, 10) || YOUTUBE_SEARCH_LIMIT_MAX));
  return ordered.slice(0, sliceTo);
}

function isYouTubeMusicPremiumError(error) {
  return /only available to music premium members/i.test(String(error?.message || error || ''));
}

function isYouTubeHttp403Error(error) {
  return /(?:http\s*error|httperror)\s*403\b|\b403\s*(?:forbidden)?\b/i.test(String(error?.message || error || ''));
}

function ytdlpErrorText(error) {
  // 2026-11-15 起子程序錯誤的訊息只剩「exited with code N」，yt-dlp 說的話在 error.stderr；
  // 判斷「要登入／被限流」時兩個都要看，不然永遠判斷不出來。
  const message = String(error?.message || error || '').trim();
  const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
  return stderr ? `${message}\n${stderr}` : message;
}

function isYouTubeAuthRequiredError(error) {
  const text = ytdlpErrorText(error);
  const code = String(error?.code || '').toUpperCase();
  return code === 'YOUTUBE_AUTH_REQUIRED'
    || /sign in|login required|cookies? required|required to view|confirm your age|members[- ]?only|會員|登入|認證/i.test(text);
}

/** 讀歌單失敗：私人歌單匿名讀時 YouTube 說「不存在」；要登入、會員限定也算。 */
function isPlaylistAccountNeededError(error) {
  return isYouTubeAuthRequiredError(error) || /playlist does not exist|this playlist is private|private playlist/i.test(ytdlpErrorText(error));
}

// 直播只能由使用者為這次工作指定帳號。排隊期間切換帳號時，不把原本的授權交給下一個帳號。
function liveImportScope(options) {
  if (options.useAccount === true) {
    if (options.cookieBrowser || options.isBatch || options.accountRetry === false) {
      throw Object.assign(new Error('不能同時使用多種登入來源或批次使用帳號'), { code: 'INVALID_YOUTUBE_AUTH' });
    }
    return 'account:' + require('./player-mode-sources').accountScope(options.accountGeneration) + ':' + (options.requestId || '');
  }
  return options.cookieBrowser ? 'browser:' + options.cookieBrowser + ':' + (options.requestId || '') : '';
}

function runLiveYouTube(options, scope, run) {
  return runQueued(async () => {
    throwIfCancelled(options.signal);
    if (options.useAccount !== true) return run([]);
    const sources = require('./player-mode-sources');
    const checkScope = () => {
      throwIfCancelled(options.signal);
      if (scope !== liveImportScope(options)) {
        throw Object.assign(new Error('YouTube Music 帳號已變更'), { code: 'NOT_SIGNED_IN' });
      }
    };
    checkScope();
    try {
      return await sources.withAccount((args) => {
        checkScope();
        const session = sessionCookieArgs(args);
        if (!session.length) throw Object.assign(new Error('請重新登入 YouTube Music'), { code: 'NOT_SIGNED_IN' });
        return run(session);
      });
    } catch (error) {
      if (error?.code !== 'NOT_SIGNED_IN' && !isYouTubeRateLimitError(error) && (isYouTubeAuthRequiredError(error) || error?.code === 'PLAYLIST_NEEDS_ACCOUNT')) {
        try { sources.getAccountProvider().checkSession(); } catch (_) { /* 不蓋掉原始錯誤 */ }
      }
      throw error;
    }
  }, options.priority, options.signal);
}

function isYouTubeRateLimitError(error) {
  return /(?:http\s*error|httperror)?\s*429\b|too many requests|rate.?limit|temporarily blocked|請求.*頻繁|稍後.*再試/i.test(ytdlpErrorText(error));
}

function isYtdlpCompatibilityError(error) {
  if (isYouTubeRateLimitError(error)) return false;
  const text = ytdlpErrorText(error);
  return isYouTubeHttp403Error(error)
    || /sign in to confirm you(?:'|’)?re not a bot|javascript|challenge|nsig|signature|sabr|po token|no video formats|requested format is not available|unable to extract|player response/i.test(text);
}

function normalizeCookieBrowser(value) {
  const browser = String(value || '').trim().toLowerCase();
  return YTDLP_COOKIE_BROWSERS.has(browser) ? browser : '';
}

function browserCookieArgs(value) {
  const browser = normalizeCookieBrowser(value);
  return browser ? ['--cookies-from-browser', browser] : [];
}

/**
 * 播放模式登入後的單次重試：youtube-account 模組為這一次執行產生的 cookies 檔（['--cookies', 檔案]）。
 * 只接受這個形狀；跟瀏覽器登入狀態一樣只跑一次、不拿帳號去輪替 client。
 */
function sessionCookieArgs(value) {
  return Array.isArray(value) && value.length === 2 && value[0] === '--cookies' && typeof value[1] === 'string' && value[1] ? [...value] : [];
}

// ─── 播放模式的封面縮圖 ───
// 只抓 YouTube 自己的縮圖主機上、由影片 id 組出來的那張（不跟著 yt-dlp 回報的網址走），
// 大小有上限，只收看起來真的是圖片的內容。失敗一律回 null，不影響音檔。
const PLAYER_THUMBNAIL_MAX_BYTES = 512 * 1024;
const PLAYER_THUMBNAIL_TIMEOUT_MS = 8000;

function sniffImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

async function fetchPlayerThumbnailAsset(videoId, signal = null, { fetchImpl = globalThis.fetch } = {}) {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(String(videoId || '')) || typeof fetchImpl !== 'function') return null;
  if (signal?.aborted) return null;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener?.('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), PLAYER_THUMBNAIL_TIMEOUT_MS);
  try {
    const response = await fetchImpl(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, { signal: controller.signal, redirect: 'error' });
    if (!response || !response.ok) return null;
    const declared = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > PLAYER_THUMBNAIL_MAX_BYTES) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (controller.signal.aborted || !buffer.length || buffer.length > PLAYER_THUMBNAIL_MAX_BYTES) return null;
    const type = sniffImageType(buffer);
    return type ? { filename: `${videoId}.thumb.${type}`, buffer } : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

async function fetchPlayerThumbnail(videoId, cacheDir, signal, options) {
  if (!cacheDir) return null;
  const asset = await fetchPlayerThumbnailAsset(videoId, signal, options);
  if (!asset || signal?.aborted) return null;
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, asset.filename), asset.buffer);
    return asset.filename;
  } catch (_) {
    return null;
  }
}

function delayWithSignal(ms, signal) {
  throwIfCancelled(signal);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, Number(ms) || 0));
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new ImportCancelledError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createYouTubeAuthRequiredError(cause = null) {
  const error = new Error('YouTube 仍要求登入驗證；匿名修復流程已完成。');
  error.code = 'YOUTUBE_AUTH_REQUIRED';
  if (cause) error.cause = cause;
  return error;
}

function createYouTubeRateLimitedError(cause = null) {
  const error = new Error('YouTube 暫時限制請求，已停止自動重試以避免持續觸發限制。');
  error.code = 'YOUTUBE_RATE_LIMITED';
  if (cause) error.cause = cause;
  return error;
}

async function maybeRunNightlyFallback(error) {
  if (!isYtdlpCompatibilityError(error)) return false;
  // runQueued 允許最多兩個 yt-dlp 工作並行；不可在另一個 yt-dlp.exe 還活著時
  // 就地替換可寫 runtime。若目前有第二個工作，這次略過 nightly，直接走後續匿名 fallback。
  if (activeYtDlpJobs > 1) {
    log.info('略過 yt-dlp nightly fallback：另一個 yt-dlp 工作仍在執行');
    return false;
  }
  const result = await ytdlpUpdater.runNightlyFallback();
  if (result?.ok) {
    log.info(`yt-dlp nightly fallback 可用：${result.currentVersion || 'unknown'}`);
    ytdlpCaps.invalidate();
    await ytdlpCaps.ensure();
    return true;
  }
  if (!result?.skipped) log.warn(`yt-dlp nightly fallback 未成功：${result?.message || 'unknown'}`);
  return false;
}

function createYouTubeMusicPremiumError() {
  const error = new Error('這首 YouTube Music 音樂僅限 Music Premium 播放。');
  error.code = 'YOUTUBE_MUSIC_PREMIUM';
  return error;
}

function videoInfo(data) {
  return {
    id: data.id,
    title: data.title,
    duration: data.duration,
    thumbnail: data.thumbnail,
    album: data.album,
    track: data.track || '',
    artist: data.artist || '',
    artists: Array.isArray(data.artists) ? data.artists : [],
    albumArtist: data.album_artist || '',
    channel: data.channel || '',
    channelId: data.channel_id || data.uploader_id || '',
    uploader: data.uploader || '',
    description: data.description || '',
    categories: Array.isArray(data.categories) ? data.categories : [],
  };
}

// Only reuse complete anonymous records. Flat search results lack the channel
// identity and categories needed by blocklists and the import risk assessment.
function completeRequestInfo(info) {
  return info?.title && info.channelId && (info.channel || info.uploader)
    && Number(info.duration) > 0 && info.categories?.length;
}

function rememberSearchInspection(raw) {
  const info = videoInfo(raw);
  if (!completeRequestInfo(info) || !Number.isFinite(Number(info.duration))
    || ![info.title, info.channelId, info.channel || info.uploader].every(value => typeof value === 'string' && value.trim())
    || !info.categories.some(value => typeof value === 'string' && value.trim())
    || (raw.availability && !['public', 'unlisted'].includes(raw.availability))
    || raw.is_live || ['is_live', 'is_upcoming'].includes(raw.live_status)) return;
  prepareAudio(info, raw);
  searchInspectionCache.delete(info.id);
  searchInspectionCache.set(info.id, { info, expiresAt: Date.now() + YOUTUBE_SEARCH_CACHE_TTL_MS });
  if (searchInspectionCache.size > 100) searchInspectionCache.delete(searchInspectionCache.keys().next().value);
}

function getSearchInspection(videoId) {
  const cached = searchInspectionCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) return cached.info;
  searchInspectionCache.delete(videoId);
  return null;
}

// A quick pick can arrive while yt-dlp is inspecting the first Music item.
// Only share the inspected record, never a pending catalogue card. Keep the
// wait outside runQueued so another job can use the second extractor slot.
const activeMusicInspections = new Set();

function trackMusicInspection(videoId, signal) {
  const done = new AbortController();
  const work = { videoId, done: done.signal, started: Date.now() };
  function finish() {
    if (!activeMusicInspections.delete(work)) return;
    signal.removeEventListener('abort', finish);
    done.abort();
  }
  activeMusicInspections.add(work);
  signal.addEventListener('abort', finish, { once: true });
  return finish;
}

async function inspectWithMusic(videoId, signal, inspect) {
  const work = videoId && [...activeMusicInspections].find(item => item.videoId === videoId);
  if (!work) return inspect(signal);
  const backup = new AbortController();
  const combined = signal ? AbortSignal.any([signal, backup.signal]) : backup.signal;
  let ready, resume, timer, publish;
  const wait = new Promise(resolve => { resume = resolve; });
  const available = () => {
    ready = getSearchInspection(videoId);
    if (ready) {
      publish?.(ready);
      backup.abort();
    }
    resume();
  };
  work.done.addEventListener('abort', available, { once: true });
  signal?.addEventListener('abort', resume, { once: true });
  try {
    // Give a healthy lookup up to one second to finish. Never extend the
    // grace period beyond four seconds from its start. Watch for a late
    // winner even after the dedicated inspection starts.
    const grace = Math.min(1000, 4000 - (Date.now() - work.started));
    if (grace > 0) {
      timer = setTimeout(resume, grace);
      await wait;
    }
    throwIfCancelled(signal);
    if (ready) return ready;
    // On Windows the cancelled extractor may take seconds to close its
    // pipes. Keep its queue slot until cleanup, but release the verified
    // inspection to this caller immediately. The race observes both errors.
    const shared = new Promise(resolve => { publish = resolve; });
    return await Promise.race([shared, inspect(combined)]);
  } catch (error) {
    if (ready && !signal?.aborted && error?.code === 'IMPORT_CANCELLED') return ready;
    throw error;
  } finally {
    clearTimeout(timer);
    work.done.removeEventListener('abort', available);
    signal?.removeEventListener('abort', resume);
  }
}

function importCacheKey(id, scope) {
  return id && scope ? id + ':' + scope : id;
}

function rememberPrefetchedInfo(url, info, scope) {
  const videoId = importCacheKey(extractVideoId(url) || info?.id, scope);
  if (!videoId || !info) return;
  for (const [key, value] of prefetchedInfo) {
    if (value.expiresAt <= Date.now()) prefetchedInfo.delete(key);
  }
  if (prefetchedInfo.size >= 200) prefetchedInfo.delete(prefetchedInfo.keys().next().value);
  prefetchedInfo.set(videoId, { info, expiresAt: Date.now() + PREFETCH_TTL_MS });
}

function takePrefetchedInfo(url, scope) {
  const videoId = importCacheKey(extractVideoId(url), scope);
  const cached = videoId && prefetchedInfo.get(videoId);
  if (!cached) return null;
  prefetchedInfo.delete(videoId);
  return cached.expiresAt > Date.now() ? cached.info : null;
}

function usableAudioStat(filename, outputDir) {
  if (typeof filename !== 'string' || !filename || path.basename(filename) !== filename) return null;
  try {
    const stat = fs.lstatSync(path.join(outputDir, filename));
    return stat.isFile() && stat.size > 0 ? stat : null;
  } catch (_) { return null; }
}

function isUsableAudioFile(filename, outputDir) {
  return !!usableAudioStat(filename, outputDir);
}

class ImportCancelledError extends Error {
  constructor() {
    super('匯入已取消');
    this.name = 'ImportCancelledError';
    this.code = 'IMPORT_CANCELLED';
  }
}

function throwIfCancelled(signal) {
  if (signal?.aborted) throw new ImportCancelledError();
}

function registerRequestController(requestId) {
  if (!requestId) return null;
  requestControllers.get(requestId)?.abort();
  const controller = new AbortController();
  requestControllers.set(requestId, controller);
  return controller;
}

function clearRequestController(requestId, controller) {
  if (requestId && requestControllers.get(requestId) === controller) requestControllers.delete(requestId);
}

function runQueued(job, priority, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ImportCancelledError());
    // 主播下載與面板操作永遠優先於觀眾點歌查詢（一般下載 3 > 批次下載 2 > 點歌影片檢查 1 > 點歌歌名搜尋 0）。
    const rank = priority === 'request-search' ? 0 : priority === 'request-info' ? 1 : priority === 'batch' ? 2 : 3;
    const item = { job, priority: rank, resolve, reject, signal, started: false };
    item.onAbort = () => {
      if (item.started) return;
      const index = importQueue.indexOf(item);
      if (index >= 0) importQueue.splice(index, 1);
      reject(new ImportCancelledError());
    };
    signal?.addEventListener('abort', item.onAbort, { once: true });
    importQueue.push(item);
    importQueue.sort((a, b) => b.priority - a.priority);
    drainQueue();
  });
}
function drainQueue() {
  while (activeYtDlpJobs < 2 && importQueue.length) {
    const item = importQueue.shift();
    if (item.signal?.aborted) { item.reject(new ImportCancelledError()); continue; }
    item.started = true;
    item.signal?.removeEventListener('abort', item.onAbort);
    activeYtDlpJobs++;
    Promise.resolve().then(() => item.job(item.signal)).then(item.resolve, item.reject).finally(() => { activeYtDlpJobs--; drainQueue(); });
  }
}
function withFfmpegLock(job) {
  const result = ffmpegTail.then(job, job);
  // 佇列只等工作結束；結果（可能是整首 PCM）交還呼叫端，不掛在閒置的尾端。
  ffmpegTail = result.then(() => undefined, () => undefined);
  return result;
}

// A downloaded import can cancel before acquiring the lock, without ending an
// unrelated FFmpeg job. Once started, only convertToMp3 owns process teardown.
function queueImportConversion(job, signal) {
  if (!signal) return withFfmpegLock(job);
  return new Promise((resolve, reject) => {
    const cancelQueued = () => reject(new ImportCancelledError());
    if (signal.aborted) return cancelQueued();
    signal.addEventListener('abort', cancelQueued, { once: true });
    withFfmpegLock(() => {
      signal.removeEventListener('abort', cancelQueued);
      throwIfCancelled(signal);
      return job();
    }).then(resolve, reject);
  });
}

function cleanupOwnedTemporaryDownload(videoId, outputDir) {
  if (!importTempRegistry.isValidVideoId(videoId)) return;
  try {
    for (const name of fs.readdirSync(outputDir)) {
      // mp3 也要清：取消若發生在 ffmpeg 轉碼中，會留下寫到一半的 videoId.mp3。
      // 只清「videoId.副檔名」形式的檔案；成功匯入後已改名為「歌手 - 歌名.mp3」，不受影響。
      if (!name.startsWith(`${videoId}.`) || !/\.(?:part(?:-Frag\d+)?|webm|m4a|mp4|opus|temp|mp3|ytdl)$/i.test(name)) continue;
      try { fs.unlinkSync(path.join(outputDir, name)); } catch (_) { /* best effort */ }
    }
  } catch (_) { /* outputDir may not exist yet */ }
}

// ─── 檔名清理：讓下載檔案在硬碟裡一眼看出是哪首歌（歌手 - 歌名.ext）───
// Windows 保留字元 \/:*?"<>| 與控制字元都會讓寫檔失敗，一律代換成空白後收攏；
// 長度裁切避免加上聲音品質等長標題時超過路徑長度限制。
function sanitizeForFilename(name) {
  // 用 code point 截長度：.slice(0, 80) 會把剛好跨在第 80 個字的 emoji 切成半個代理字元，
  // 檔名變成不合法的 UTF-16，面板 encodeURIComponent('/audio/…') 直接丟 URIError、整首放不出來。
  // 控制字元在 Windows 檔名裡不合法，一併換掉。
  return Array.from(String(name || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim())
    .slice(0, 80)
    .join('')
    .trim();
}

// Windows 保留裝置名稱（CON、NUL、COM1…）不能當檔名，連「CON.m4a」都不行。
const WINDOWS_RESERVED_BASENAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function buildTrackFilename(artist, title, ext) {
  const cleanTitle = sanitizeForFilename(title) || '未知歌曲';
  const cleanArtist = sanitizeForFilename(artist);
  let base = cleanArtist ? `${cleanArtist} - ${cleanTitle}` : cleanTitle;
  if (WINDOWS_RESERVED_BASENAME.test(base)) base = `${base}_`;
  return `${base}${ext}`;
}

const {
  stripVideoTitleNoise,
  stripNoiseBracketGroups,
  repairBrackets,
  PROMO_TAIL,
  PROMO_PAREN,
  PUBLISHER_TAIL,
  PUBLISHER_HEAD,
  isLabelArtist,
  compactSpaces,
  normalizeVideoText,
  stripLeadingNoiseTags,
  cleanIdentityPart,
  artistKey,
  KNOWN_ARTISTS,
  isKnownArtist,
  matchLeadingKnownArtist,
  looksLikeArtist,
} = require('./video-title-rules');

class AudioProcessor {
  static setProgressEmitter(emitter) { this._progressEmitter = emitter; }
  // 本地上傳的 MP3 常是從歌詞網站/盜版聚合站下載，檔案自帶的 ID3 標籤本身就可能把
  // 歌手/歌名寫反（來源端的錯，不是我們解析錯）。上傳路由直接信任 ID3，完全沒有
  // 交叉檢查；曝露這個方法讓呼叫端能比照 parseVideoTitle 內部同款的已知歌手校正。
  static isKnownArtistName(name) { return isKnownArtist(name); }
  static _runQueuedForTest(job, priority = 'batch', signal = null) { return runQueued(job, priority, signal); }
  static _metadataPrintTemplateForTest() { return YTDLP_METADATA_PRINT; }
  static _downloadStrategyPlanForTest() {
    return {
      primary: { ...YTDLP_PRIMARY_DOWNLOAD_STRATEGY },
      ejs: { ...YTDLP_EJS_DOWNLOAD_STRATEGY },
      potMweb: { ...YTDLP_PO_MWEB_DOWNLOAD_STRATEGY },
      hls: YTDLP_HLS_DOWNLOAD_STRATEGIES.map((strategy) => ({ ...strategy })),
      clientFallbacks: YTDLP_CLIENT_FALLBACK_STRATEGIES.map((strategy) => ({ ...strategy })),
    };
  }
  static _ytdlpRuntimeArgsForTest(caps = { jsRuntimes: true, remoteComponents: true }) { return ytdlpCaps.commonArgs(caps); }
  static normalizeCookieBrowser(value) { return normalizeCookieBrowser(value); }
  static fetchPlayerThumbnail(videoId, cacheDir, signal, options) { return fetchPlayerThumbnail(videoId, cacheDir, signal, options); }
  static fetchPlayerThumbnailAsset(videoId, signal, options) { return fetchPlayerThumbnailAsset(videoId, signal, options); }
  /** 這個下載錯誤是不是「要登入才看得到」（播放模式用來決定要不要用登入的帳號重試一次）。 */
  static isYouTubeAuthRequiredError(error) { return isYouTubeAuthRequiredError(error); }
  static _isPlaylistAccountNeededErrorForTest(error) { return isPlaylistAccountNeededError(error); }
  static _normalizeCookieBrowserForTest(value) { return normalizeCookieBrowser(value); }
  static _preferredPotProviderForTest() { return { ...PREFERRED_POT_PROVIDER }; }
  static _normalizeYouTubeSearchQueryForTest(value) { return normalizeYouTubeSearchQuery(value); }
  static _sanitizeYouTubeSearchPayloadForTest(payload, limit) { return sanitizeYouTubeSearchPayload(payload, limit); }
  static _clearYouTubeSearchCacheForTest() {
    youtubeSearchCache.clear();
    searchInspectionCache.clear();
    clearPublicResults();
  }
  // 一般 ytsearch 的 yt-dlp 參數（metadata-only）。YT Music 偏好排序另走
  // _runYouTubeMusicSearchIds（music.youtube.com/search URL）。
  static _youtubeSearchArgs(normalizedQuery, normalizedLimit) {
    return [
      '--no-config', '--flat-playlist', '--dump-single-json',
      '--skip-download', '--no-warnings', '--playlist-end', String(normalizedLimit),
      `ytsearch${normalizedLimit}:${normalizedQuery}`,
    ];
  }
  static _youtubeSearchArgsForTest(query, limit) {
    return this._youtubeSearchArgs(normalizeYouTubeSearchQuery(query), normalizeYouTubeSearchLimit(limit));
  }
  static _registerCancellationForTest(requestId) {
    const controller = registerRequestController(requestId);
    return { signal: controller.signal, cleanup: () => clearRequestController(requestId, controller) };
  }
  static cancelImport(requestId) {
    const controller = requestControllers.get(String(requestId || ''));
    if (!controller) return { ok: false, code: 'NOT_FOUND', message: '找不到可取消的匯入工作，可能已經完成。' };
    if (!controller.signal.aborted) controller.abort();
    return { ok: true, code: 'CANCEL_REQUESTED', message: '已要求取消匯入。' };
  }
  static async shutdownImports() {
    for (const controller of requestControllers.values()) controller.abort();
    requestControllers.clear();
    const results = await shutdownProcesses();
    if (results.some(result => !result.ok)) log.warn('部分匯入子行程未能確認整棵停止');
  }
  // 不再只在信心低時才查：影片夠長就一律查一次 Apple Music 官方目錄，拿官方時長當「事前」
  // 驗證基準（唱片公司頻道歌名抓得再準，影片本身還是可能剪進額外片段）。是否要拿查詢結果
  // 覆寫歌手/歌名，仍由呼叫端另外用信心分數把關，這裡只決定要不要發查詢。
  static shouldResolveAppleMetadata(info, identity, cover) {
    return !cover && Number(info?.duration) >= 60;
  }

  // 已匯入且仍可播放的同一支影片，直接用本機版本。檔案、來源或時長不明就照常預檢。
  static findLocalYouTubeTrack(url) {
    const id = extractVideoId(url);
    if (!id) return null;
    const library = require('./library-store');
    const entry = library.peekEntry(id);
    if (entry?.id !== id || entry.source !== 'youtube' || !(entry.duration > 0) || !entry.title
      || (entry.videoId && entry.videoId !== id) || (entry.url && extractVideoId(entry.url) !== id)
      || !isUsableAudioFile(entry.filename, downloadsDir)) return null;
    const assessment = assessYouTubeImport({ ...entry, title: entry.originalName || entry.title, thumbnail: entry.cover });
    if (assessment.warning || assessYouTubeImport(entry).warning) return null;
    return { assessment, track: library.getEntry(id) };
  }

  // 只在同一影片再次自動匯入時沿用原先的兩軌。手動製作伴奏仍可強制重做。
  static async canReuseSeparation(track) {
    if (track.separationStatus !== 'done') return false;
    const { filename, vocalsFile, instrumentalFile } = track;
    const names = [filename, vocalsFile, instrumentalFile];
    const stats = names.map(name => usableAudioStat(name, downloadsDir));
    if (stats.some(stat => !stat) || stats.slice(1).some(stat => stat.mtimeMs < stats[0].mtimeMs)) return false;
    // 兩個引擎都輸出等長同格式的雙軌。MP3 被截斷仍可能保有原始時長標頭。
    if (stats[1].size !== stats[2].size) return false;
    // 僅接受原檔對應的輸出配對。未識別的命名規則照常分離。
    const base = path.parse(filename).name;
    const kim = base.replace(/[<>:"/\\|?*]/g, '_').replace(/_+/g, '_').replace(/^[_. ]+|[_. ]+$/g, '');
    const webgpu = base.replace(/[<>:"/\\|?*]/g, '_').slice(0, 200);
    const kimPair = vocalsFile === `${kim}_(vocals)_vocals_mel_band_roformer.mp3`
      && instrumentalFile === `${kim}_(other)_vocals_mel_band_roformer.mp3`;
    const suffix = vocalsFile.slice(webgpu.length);
    const webgpuPair = vocalsFile.startsWith(webgpu) && /^\.webgpu-\d+\.vocals\.wav$/.test(suffix)
      && instrumentalFile === vocalsFile.replace(/\.vocals\.wav$/, '.instrumental.wav');
    if (!kimPair && !webgpuPair) return false;
    const { readAudioSeconds } = require('./webgpu-audio-admission');
    const durations = await Promise.all(names.map(name => readAudioSeconds(path.join(downloadsDir, name))));
    if (!durations.every(Number.isFinite) || Math.max(...durations) - Math.min(...durations) > 0.25) return false;
    return names.every((name, i) => {
      const latest = usableAudioStat(name, downloadsDir);
      return latest && latest.ino === stats[i].ino && latest.ctimeMs === stats[i].ctimeMs
        && latest.mtimeMs === stats[i].mtimeMs && latest.size === stats[i].size;
    });
  }

  /**
   * 處理 YouTube 連結
   */
  static async processYouTube(url, options = {}) {
    if (!isYouTubeUrl(url)) throw new Error('無效的 YouTube URL 格式，請提供有效的 YouTube 連結');
    // 交給 yt-dlp 的是清過的網址（剝掉黏在後面的標點），不然「…v=xxxx。」驗證過了卻下載失敗。
    url = parseYouTubeUrl(url).url;
    const requestId = options.requestId ? String(options.requestId) : '';
    const importScope = liveImportScope(options);
    const controller = registerRequestController(requestId);
    options = { ...options, importScope, signal: controller?.signal || options.signal };
    const videoId = extractVideoId(url);
    const libraryStore = require('./library-store');
    const cacheKey = importCacheKey(videoId, importScope);
    const prepared = !options.restoreTrackId && options.forceReplace && duplicateImports.get(cacheKey);
    if (prepared) {
      try {
        throwIfCancelled(options.signal);
        const duplicate = libraryStore.findByIdentity(prepared.track.artist, prepared.track.title, prepared.track.id);
        const ext = path.extname(prepared.track.filename) || '.mp3';
        const base = path.basename(prepared.track.filename, ext);
        let filename = prepared.track.filename;
        if (fs.existsSync(path.join(downloadsDir, filename))) filename = `${base} ${crypto.randomBytes(6).toString('hex')}${ext}`;
        fs.writeFileSync(path.join(downloadsDir, filename), prepared.bytes, { flag: 'wx' });
        try {
          if (duplicate && !libraryStore.remove(duplicate.id)) throw new Error('無法安全保存舊歌曲資料，因此已取消取代');
          const track = { ...prepared.track, filename };
          libraryStore.rememberImport(track);
          duplicateImports.delete(cacheKey); clearTimeout(prepared.timer);
          return track;
        } catch (error) { try { fs.unlinkSync(path.join(downloadsDir, filename)); } catch (_) {} throw error; }
      } finally { clearRequestController(requestId, controller); }
    }
    const cached = videoId && libraryStore.getEntry(videoId);
    if (cached?.filename && isUsableAudioFile(cached.filename, downloadsDir)) {
      log.info(`本機快取命中: ${videoId}`);
      log.perf('youtube-cache', 0, { videoId, hit: true });
      clearRequestController(requestId, controller);
      return { ...cached, id: videoId, cacheHit: true };
    }
    if (videoId && activeImports.has(videoId)) {
      clearRequestController(requestId, controller);
      // 同一影片的下載共用暫存檔名。不同登入來源既不能借用結果，也不能同時寫檔。
      const active = activeImports.get(videoId);
      if (active.scope !== importScope) {
        throw Object.assign(new Error('這支影片已有另一個匯入工作'), { code: 'IMPORT_BUSY' });
      }
      log.info(`合併同影片進行中請求: ${videoId}`);
      try {
        return await active.promise;
      } catch (error) {
        // A retired repair cannot supply an ordinary import or a different live repair.
        // Keep coalescing, but don't tell that joiner that its own target was removed.
        if (error?.code === 'RESTORE_TARGET_CHANGED' &&
            (!options.restoreTrackId || options.restoreTargetCurrent?.() === true)) {
          throw Object.assign(new Error('The shared audio repair ended before this request completed'),
            { code: 'SHARED_AUDIO_REPAIR_ENDED' });
        }
        throw error;
      }
    }
    const promise = runLiveYouTube(options, importScope, (session) => this._processYouTube(url, {
      ...options, sessionCookieArgs: session.length ? session : undefined,
    }));
    if (videoId) activeImports.set(videoId, { scope: importScope, promise });
    try { return await promise; } catch (err) {
      if (typeof this._progressEmitter === 'function') {
        const error = importScope ? require('../utils/import-error').classifyImportError(err, options).message : err.message;
        this._progressEmitter({ requestId: options.requestId, stage: '失敗', error });
      }
      throw err;
    } finally {
      if (videoId && activeImports.get(videoId)?.promise === promise) activeImports.delete(videoId);
      clearRequestController(requestId, controller);
    }
  }

  /**
   * 播放模式：抓一首歌到播放暫存（cacheDir）。下載、轉檔、歌詞自動搜尋都走跟匯入同一條
   * 管線與同一個伺服器佇列；差別只在音檔位置，以及不寫歌曲庫。面板仍經由單工匯入佇列呼叫它。
   */
  static async fetchForPlayer(url, options = {}) {
    if (!isYouTubeUrl(url)) throw new Error('無效的 YouTube URL 格式，請提供有效的 YouTube 連結');
    if (!options.cacheDir) throw new Error('fetchForPlayer 需要 cacheDir');
    url = parseYouTubeUrl(url).url;
    const requestId = options.requestId ? String(options.requestId) : '';
    const controller = registerRequestController(requestId);
    const videoId = extractVideoId(url);
    const activeKey = `player:${videoId}`;
    if (activeImports.has(activeKey)) {
      clearRequestController(requestId, controller);
      return activeImports.get(activeKey).promise;
    }
    const runOptions = {
      requestId,
      signal: controller?.signal || options.signal,
      playerCacheDir: options.cacheDir,
      ...(sessionCookieArgs(options.cookieArgs).length ? { sessionCookieArgs: sessionCookieArgs(options.cookieArgs) } : {}),
      isBatch: true,
      priority: 'interactive',
      deferLyrics: true,
      ...(options.lyricsHint ? { lyricsHint: options.lyricsHint } : {}),
    };
    const promise = runQueued(async () => {
      const track = await this._processYouTube(url, runOptions);
      // 播放模式先取得音檔，封面交由暫存項目排隊處理。
      if (options.deferThumbnail === true) {
        throwIfCancelled(runOptions.signal);
        return track;
      }
      const thumbnailFile = await fetchPlayerThumbnail(videoId, options.cacheDir, runOptions.signal);
      return thumbnailFile ? { ...track, thumbnailFile } : track;
    }, runOptions.priority, runOptions.signal);
    activeImports.set(activeKey, { promise });
    try { return await promise; } catch (err) {
      if (typeof this._progressEmitter === 'function') this._progressEmitter({ requestId, stage: '失敗', error: err.message });
      throw err;
    } finally {
      if (activeImports.get(activeKey)?.promise === promise) activeImports.delete(activeKey);
      clearRequestController(requestId, controller);
    }
  }

  static async _processYouTube(url, options = {}) {
    throwIfCancelled(options.signal);
    const processStart = Date.now();
    log.info(`開始處理: ${url}`);
    // 音檔遺失後的重新下載（restoreTrackId）：結果要掛回同一筆紀錄。路由已驗過網址的影片 id
    // 跟那筆紀錄相符；這裡先記下舊紀錄，歌詞／歌名沿用它，不必重新搜尋歌詞、查官方時長。
    const restoreSnapshot = options.restoreTrackId ? require('./audio-restore').snapshotEntry(options.restoreTrackId) : null;
    const restoreEntry = restoreSnapshot ? require('./library-store').getEntry(options.restoreTrackId) : null;
    if (options.restoreTrackId && (!restoreEntry || options.restoreTargetCurrent?.() !== true)) {
      throw require('../utils/import-error').makeRestoreTargetChangedError();
    }
    const progress = (stage, percent) => {
      log.info(`匯入階段: ${stage}${Number.isFinite(percent) ? ` ${percent}%` : ''}`);
      if (typeof this._progressEmitter === 'function') this._progressEmitter({ requestId: options.requestId, stage, percent });
      if (typeof options.onProgress === 'function') options.onProgress({ requestId: options.requestId, stage, percent });
    };
    // 播放模式：清單上已經有歌名、歌手（搜尋結果／歌單），點下去就先拿它搜歌詞，跟 yt-dlp 取資訊同時跑。
    // 等影片資訊回來、歌手歌名和時長都一樣才採用，避免把短版歌詞配到完整版。
    let lyricsHintTask = null;
    let lyricsHintKey = '';
    const hint = options.lyricsHint;
    if (hint && !restoreEntry && lyricsMatchKey(hint.artist, hint.title)) {
      lyricsHintKey = lyricsMatchKey(hint.artist, hint.title);
      const hintStart = Date.now();
      lyricsHintTask = LyricsEngine.search(String(hint.artist), String(hint.title), Number(hint.duration) || 0)
        .catch(e => { log.warn('預先搜尋歌詞失敗: ' + e.message); return null; })
        .finally(() => log.perf('lyrics-search-early', Date.now() - hintStart, { title: hint.title }));
    }
    progress('正在取得影片資訊');
    const infoStart = Date.now();
    const prefetched = options.playerCacheDir ? null : takePrefetchedInfo(url, options.importScope);
    // 播放模式（playerCacheDir）：同一條下載＋歌詞管線，但音檔落在播放暫存，不進歌曲庫。
    const downloadOptions = {
      cookieBrowser: options.cookieBrowser,
      ...(options.playerCacheDir ? { outputDir: options.playerCacheDir, keepOriginalAudio: true } : {}),
      ...(options.sessionCookieArgs ? { sessionCookieArgs: options.sessionCookieArgs } : {}),
    };
    let downloadTask = this.downloadWithMetadata(url, progress, prefetched, options.signal, downloadOptions);
    // completed 是即時建立、稍後才被 Promise.all await 的 promise；在 metadata → 歌詞校正
    // 之間若下載/轉碼先失敗，會在「還沒有 handler」的空窗觸發 unhandledRejection，前端也就
    // 收不到失敗通知而卡在「正在轉換音訊」。掛個 no-op 守衛，真正的錯誤仍由後面的 await 消費。
    downloadTask.completed.catch(() => {});
    let info;
    try { info = await downloadTask.metadata; }
    catch (primaryError) {
      throwIfCancelled(options.signal);
      const { classifyImportError, isNetworkOfflineError } = require('../utils/import-error');
      if (isNetworkOfflineError(primaryError) || primaryError.code === 'YOUTUBE_RATE_LIMITED' || classifyImportError(primaryError).component === 'yt-dlp') throw primaryError;
      log.warn(`單次流程在 metadata 前失敗，啟用 client/oEmbed 降級: ${primaryError.message}`);
      // 降級查詢與還在跑的下載同時進行；下載那邊一確認「連不上網路」就整個結束，
      // 不必等降級查詢自己再逾時一輪。
      // 帳號備援只允許這次下載。若還沒取得 metadata 就已失敗，直接傳遞原始錯誤，
      // 不用相同登入再打一輪影片資訊，也不要在 yt-dlp 還讀著工作階段時提早回收它。
      const singleAttempt = options.useAccount === true || !!options.cookieBrowser;
      if (singleAttempt) await downloadTask.completed;
      const networkFailure = downloadTask.completed.then(
        () => new Promise(() => {}),
        (err) => (isNetworkOfflineError(err) ? Promise.reject(err) : new Promise(() => {})),
      );
      info = await Promise.race([
        singleAttempt ? this.getVideoInfoOembed(url, options.signal)
          : this.getVideoInfo(url, options.signal, { cookieBrowser: options.cookieBrowser, sessionCookieArgs: options.sessionCookieArgs, allowNightly: false }),
        networkFailure,
      ]);
      if (!info) throw primaryError;
      // metadata 輸出格式不相容／解析失敗時，原本的 yt-dlp 下載仍在正常進行；沿用它可避免
      // 為同一支影片再跑一次 extractor。只有 yt-dlp 子程序本身失敗才重啟下載。
      if (primaryError.code === 'YTDLP_METADATA' || singleAttempt) {
        downloadTask = {
          metadata: Promise.resolve(info),
          completed: downloadTask.completed,
          completeTempImport: downloadTask.completeTempImport,
        };
      } else {
        downloadTask = this.downloadWithMetadata(url, progress, info, options.signal, downloadOptions);
        downloadTask.completed.catch(() => {});
      }
    }
    const infoDuration = Date.now() - infoStart;
    throwIfCancelled(options.signal);
    log.perf('youtube-info', infoDuration, { url });

    if (!info) throw new Error('無法取得影片資訊。可能需要 cookies 認證，請參考 yt-dlp 文件設定 cookies。');

    // YouTube 的 channel/uploader 經常是唱片公司；優先採用 yt-dlp 已拆出的
    // track / artist(s)，沒有才回退到影片標題規則。
    let identity = this.resolveTrackIdentity(info);
    const cover = this.detectCover(info);
    // Downloaded audio can be scanned while network lookups are still running.
    // Keep the original filename until FFmpeg exits: Windows locks open audio files.
    const audioReady = downloadTask.completed.then(async downloaded => {
      throwIfCancelled(options.signal);
      const loudnessLufs = await this.measureLoudnessQueued(downloaded.filePath, options.signal);
      return { downloaded, loudnessLufs };
    });
    audioReady.catch(() => {});
    // 播放模式（deferLyrics）：音檔好了就交出去先播，歌名校正、歌詞搜尋在背景跑完再補（lateDetails）。
    // 交出去之後就不再發進度（面板那筆下載已經顯示完成）。
    const deferLyrics = options.deferLyrics === true;
    let audioDelivered = false;
    const startLyrics = (artist, title) => {
      if (lyricsHintTask && lyricsMatchKey(artist, title) === lyricsHintKey
        && (Number(hint.duration) || 0) === (Number(info.duration) || 0)) {
        const early = lyricsHintTask;
        lyricsHintTask = null;
        log.info('歌詞：沿用點歌時先搜的結果');
        return early;
      }
      if (!audioDelivered) progress('正在搜尋歌詞');
      const started = Date.now();
      return LyricsEngine.search(artist, title, info.duration || 0)
        .catch(e => { log.warn('歌詞搜尋失敗: ' + e.message); return null; })
        .finally(() => log.perf('lyrics-search', Date.now() - started, { title }));
    };
    // 歌名校正（Apple Music 目錄）、歌詞搜尋、原唱查詢：全是網路查詢，不碰 yt-dlp／ffmpeg。
    const resolveDetails = async () => {
      let id = identity;
      // The catalog only changes identities below 0.8 confidence. Confident original
      // tracks can start lyrics now; uncertain titles and covers retain correction first.
      let lyricsPromise = restoreEntry?.lyrics
        ? Promise.resolve(null) // 重新下載：舊紀錄的歌詞會原封不動沿用，不必再搜一次
        : !cover && id.artist && Number(id.confidence) >= 0.8
          ? startLyrics(id.artist, id.title)
          : null;
      // 官方時長：拿 Apple Music 目錄時長比對下載的影片，抓出額外片段。
      // 身分信心不足時先校正歌手/歌名；已確定的歌曲則與歌詞查詢並行。
      // resolveAppleMusicMetadata 內部走斷路器，Apple 端被打爆時會自動跳過查詢直接回 null，
      // 不拋錯、不重試，確保匯入與歌詞照常完成。
      let officialDurationSec = null;
      if (!restoreEntry && this.shouldResolveAppleMetadata(info, id, cover)) {
        try {
          const catalogResult = await LyricsEngine.resolveAppleMusicMetadata({
            artist: id.artist,
            title: id.title,
            rawTitle: info.title,
            duration: info.duration || 0,
          });
          if (catalogResult) {
            officialDurationSec = typeof catalogResult.durationSec === 'number' ? catalogResult.durationSec : null;
            // 只有原本信心不足時才拿目錄結果覆寫歌手/歌名，避免已經抓對的標題被目錄裡同名曲蓋掉。
            if (Number(id.confidence) < 0.8) {
              const { durationSec, ...catalogIdentity } = catalogResult;
              id = { ...id, ...catalogIdentity, reason: 'apple-catalog' };
            }
          }
        } catch (e) {
          log.warn('Apple Music 官方時長查詢失敗，沿用本機解析: ' + e.message);
        }
      }
      if (options.signal?.aborted) {
        // Do not start any more lookups. Keep waiting for work this import already
        // started; a result here lets the normal path still wait for audioReady.
        await lyricsPromise;
        return null;
      }
      const officialDurationVerified = officialDurationSec != null && info.duration
        ? Math.abs(officialDurationSec - info.duration) <= DURATION_TOLERANCE
        : null;
      const performer = cover ? (id.artist || info.channel || info.uploader || '') : '';
      if (cover) id = { ...id, artist: '', confidence: 0, reason: 'cover-original-unknown' };
      let artist = id.artist;
      let title = id.title;

      log.info(`影片標題解析: "${info.title}" → 歌手: "${artist}", 歌名: "${title}"`);

      // 歌詞搜尋與原唱查詢並行（音訊下載與響度分析在外面同時跑）
      const artistLookup = (cover || !artist)
        ? LyricsEngine.resolveOriginalArtist(title, info.duration || 0).catch(() => null)
        : Promise.resolve(null);
      if (!lyricsPromise) lyricsPromise = startLyrics(artist, title);
      let [lyricsResult, originalArtist] = await Promise.all([lyricsPromise, artistLookup]);
      throwIfCancelled(options.signal);
      // 動態歌詞頻道的「A - B【動態歌詞】」兩種順序都很常見（歌名 - 歌手、歌手 - 歌名），標題規則只能猜一邊。
      // 猜的那邊查不到歌詞時，對調再查一次；查到了就以對調後的為準（歌詞來源確認過歌名＋歌手）。
      if (!lyricsResult && !cover && artist && title && id.reason === 'lyric-repost-title-artist') {
        const swapped = await startLyrics(title, artist);
        throwIfCancelled(options.signal);
        if (swapped) {
          lyricsResult = swapped;
          [artist, title] = [title, artist];
        }
      }
      if (originalArtist?.artist) artist = originalArtist.artist;
      return { identity: id, artist, title, performer, lyricsResult, originalArtist, officialDurationVerified };
    };
    // 歌名、歌手、歌詞相關的欄位（一般匯入直接放進 track；播放模式晚一步用 lateDetails 補上）。
    const detailFields = (d) => ({
      title: d.title || info.title,
      artist: d.artist || '',
      performer: d.performer,
      artistConfidence: d.originalArtist?.confidence || d.identity.confidence || 0,
      needsArtistConfirmation: !d.artist,
      artistCandidates: d.originalArtist?.candidates || [],
      // 優先採用 Apple Music 官方目錄時長比對（跟哪個歌詞來源命中無關，覆蓋率更完整）；
      // 查不到官方時長（斷路器暫停/歌曲不在目錄/API 失敗）才退回歌詞來源自己回報的比對結果。
      lyricsDurationVerified: typeof d.officialDurationVerified === 'boolean'
        ? d.officialDurationVerified
        : (typeof d.lyricsResult?.durationVerified === 'boolean' ? d.lyricsResult.durationVerified : null),
      lyrics: d.lyricsResult ? d.lyricsResult.lyrics : null,
      lyricsType: d.lyricsResult ? d.lyricsResult.type : null,
      // 關鍵：帶上「已解析(且會被非同步羅馬化就地填入 phonetic/xieyin)」的 parsedLyrics，
      // 否則顯示端只拿到原始歌詞字串、自己重解析→沒有拼音/諧音；逐字(KRC)尤其明顯。
      // play:track 也會用這份在播放當下補做羅馬化並廣播。
      parsedLyrics: d.lyricsResult ? (d.lyricsResult.parsedLyrics || null) : null,
      // 歌詞來源（betterlyrics／kugou／lrclib…）：上傳路徑一直有帶，YouTube 匯入（大多數歌）卻漏了。
      // 少了它，社群偏移回饋不分來源記票、換歌詞來源時「各來源記住的偏移」第一次切換就失效。
      lyricsSource: (d.lyricsResult && d.lyricsResult.source) || null,
      ...(d.lyricsResult && Number.isFinite(d.lyricsResult.lrcOffset) && d.lyricsResult.lrcOffset !== 0 ? { lrcOffset: d.lyricsResult.lrcOffset } : {}),
    });

    let details;
    let detailsTask = null;
    let downloaded;
    let loudnessLufs;
    if (deferLyrics) {
      detailsTask = resolveDetails();
      detailsTask.catch(() => {});
      ({ downloaded, loudnessLufs } = await audioReady);
      throwIfCancelled(options.signal);
      // 先用影片標題解析出來的歌名、歌手（還沒有 Apple 校正與原唱查詢）
      details = {
        identity: cover ? { ...identity, artist: '', confidence: 0 } : identity,
        artist: cover ? '' : identity.artist,
        title: identity.title,
        performer: cover ? (identity.artist || info.channel || info.uploader || '') : '',
        lyricsResult: null,
        originalArtist: null,
        officialDurationVerified: null,
      };
    } else {
      let audio;
      [details, audio] = await Promise.all([resolveDetails(), audioReady]);
      ({ downloaded, loudnessLufs } = audio);
      throwIfCancelled(options.signal);
    }
    const { artist, title, lyricsResult } = details;
    // 批次可以沿用別支同名的影片，但要在新音檔改名「之前」確認舊版真的還能播。
    // 舊曲目可能只剩源網址與歌詞；不可拿新版本冒充它，或刪掉唯一能播的檔案。
    const libraryStore = options.playerCacheDir ? null : require('./library-store');
    const knownId = restoreEntry ? String(options.restoreTrackId) : info.id;
    const previousById = knownId ? libraryStore?.getEntry?.(knownId) : null;
    if (restoreEntry && (!previousById || options.restoreTargetCurrent?.() !== true)) {
      // The completed file's ownership may have changed outside this request. Release only
      // this import's existing lease; do not rename, delete or register an obsolete repair.
      downloadTask.completeTempImport?.();
      throw require('../utils/import-error').makeRestoreTargetChangedError();
    }
    let identifiedDuplicate;
    let reservedMedia;
    if (libraryStore && !restoreEntry && info.id && !previousById) {
      const downloadedName = path.basename(downloaded.filePath).toLowerCase();
      identifiedDuplicate = libraryStore.findByIdentity(artist, title, info.id, (entry) => {
        const playable = typeof entry.filename === 'string' && entry.filename.toLowerCase() !== downloadedName
          && isUsableAudioFile(entry.filename, downloaded.outputDir);
        if (!playable) {
          if (!reservedMedia) reservedMedia = new Set();
          for (const file of libraryStore.collectMediaFilenames(entry)) reservedMedia.add(file.toLowerCase());
        }
        return !options.isBatch || options.forceReplace || playable;
      });
    }
    // 播放暫存以影片 id 當檔名（videoId.副檔名），不改成「歌手 - 歌名」：暫存靠 id 找檔、淘汰。
    const originalFilename = path.basename(downloaded.filePath);
    const reuseExisting = identifiedDuplicate && options.isBatch && !options.forceReplace;
    const filename = options.playerCacheDir || (reuseExisting && !reservedMedia?.has(originalFilename.toLowerCase()))
      ? originalFilename
      : this.renameToReadableFilename(downloaded.filePath, downloaded.outputDir, artist, title, reservedMedia);

    try {
      this.requireDownloadedAudio(filename, downloaded.outputDir);
    } finally {
      // Validation ends this temporary import lease even when an external
      // deletion made the completed output disappear. Never report success
      // or commit a library entry merely because rename returned a filename.
      downloadTask.completeTempImport?.();
    }

    const totalDuration = Date.now() - processStart;
    log.info(`YouTube 處理完成: ${title} (${totalDuration}ms)`);
    log.perf('youtube-process', totalDuration, { title, hasAudio: !!filename, hasLyrics: !!lyricsResult, cacheHit: false });
    progress('已完成', 100);

    const track = {
      id: info.id || path.basename(filename, path.extname(filename)),
      filename,
      originalName: info.title,
      ...detailFields(details),
      uploader: info.uploader || info.channel || '',
      isCover: cover,
      album: info.album || '',
      duration: info.duration || 0,
      cover: info.thumbnail || null,
      loudnessLufs,
      source: 'youtube',
      url,
      ...(extractVideoId(url) ? { videoId: extractVideoId(url) } : {}),
    };
    // 重新下載一定掛回原本那筆：就算 yt-dlp 沒回 info.id，也不能變成一筆新紀錄。
    if (restoreEntry) track.id = String(options.restoreTrackId);
    // 播放模式到這裡就結束：不查歌曲庫、不去重、不寫 library.json（播放模式不碰歌曲庫）。
    if (options.playerCacheDir) {
      audioDelivered = true;
      const result = { ...track, channelId: info.channelId || '' };
      // 播放模式：歌名校正與歌詞在背景跑完後補上（失敗或取消時給 null，這首就照沒有歌詞播）。
      if (detailsTask) {
        result.lateDetails = detailsTask.then((d) => d ? detailFields(d) : null, (error) => {
          if (!(error instanceof ImportCancelledError)) log.warn(`播放模式背景找歌詞失敗：${error.message}`);
          return null;
        });
      }
      return result;
    }

    // 落地前去重：同一首歌被不同 YouTube 上傳各匯入一次，videoId 不同，上面的快取命中
    // 完全擋不住（2026-09-08 實測：「北極雪」被兩個上傳各收一份）。這裡用「歌手+歌名」
    // 當第二層 key。批次匯入（播放清單）沒有人一直盯著，直接沿用既有那份、不重複落地；
    // 單首手動匯入交給呼叫端問使用者要「取代」還是「略過」，見 forceReplace。
    // 重新下載（「清理音檔」後再加入清單、或按「重新下載」）：媒體庫已經有這支影片的記錄。
    // rememberImport 是 {...舊, ...新}，不處理的話使用者整理過的歌名／歌手、手動選或貼的歌詞
    // （連同改過的諧音，都在 parsedLyrics 裡）全被這次重新解析、重新搜尋的結果蓋掉。
    const previous = knownId ? previousById : libraryStore.getEntry?.(track.id);
    if (previous && previous.title) {
      Object.assign(track, {
        title: previous.title,
        artist: previous.artist || '',
        performer: previous.performer || track.performer || '',
        isCover: previous.isCover === true,
        needsArtistConfirmation: !previous.artist,
        artistConfidence: Number.isFinite(previous.artistConfidence) ? previous.artistConfidence : track.artistConfidence,
      });
    }
    if (previous && previous.lyrics) {
      Object.assign(track, {
        lyrics: previous.lyrics,
        lyricsType: previous.lyricsType || track.lyricsType,
        parsedLyrics: previous.parsedLyrics || null,
        lyricsSource: previous.lyricsSource || null,
        lrcOffset: Number.isFinite(previous.lrcOffset) ? previous.lrcOffset : 0,
      });
    }
    // 重新下載是「補回同一筆」，不是新匯入：另一筆同名歌曲不算重複，不能被它吸走或取代。
    const duplicate = identifiedDuplicate !== undefined ? identifiedDuplicate : (restoreEntry ? null : libraryStore.findByIdentity(track.artist, track.title, track.id));
    if (duplicate && !options.forceReplace) {
      const referenced = libraryStore.getLibrary().some((entry) => libraryStore.collectMediaFilenames(entry).has(filename));
      if (!referenced && fs.existsSync(path.join(downloaded.outputDir, filename))) {
        const file = path.join(downloaded.outputDir, filename);
        if (!options.isBatch && fs.statSync(file).size <= DUPLICATE_CACHE_MAX_BYTES) {
          cacheDuplicateImport(importCacheKey(extractVideoId(url), options.importScope), track, fs.readFileSync(file));
        }
        fs.unlinkSync(file);
      }
      if (options.isBatch) {
        log.info(`批次匯入命中重複（歌手+歌名相符，videoId 不同）：沿用既有版本 "${duplicate.artist} - ${duplicate.title}"，不重複落地`);
        // 去重掃描只讀中繼資料；確認要播放這一筆後，才載入它自己的歌詞分檔。
        const reusable = libraryStore.getEntry(duplicate.id) || duplicate;
        return { ...reusable, id: duplicate.id, cacheHit: true, mergedFromDuplicate: true };
      }
      return {
        duplicate: true,
        existing: { id: duplicate.id, artist: duplicate.artist, title: duplicate.title, cover: duplicate.cover },
      };
    }
    if (duplicate && options.forceReplace) {
      // 使用者選了「取代」：只移除媒體庫記錄，音檔清理交給既有的 cleanupAudio() 排程，
      // 跟「音檔可清理、庫保留即可重抓」的既有設計一致，這裡不再另外實作刪檔。
      if (!libraryStore.remove(duplicate.id)) {
        throw new Error('無法安全保存舊歌曲資料，因此已取消取代；請稍後重試');
      }
    }

    libraryStore.rememberImport(track);
    if (restoreEntry) {
      const restore = require('./audio-restore').applyRestoredAudio(track.id, {
        filename: track.filename,
        duration: track.duration,
        loudnessLufs: track.loudnessLufs,
        previous: restoreSnapshot,
        via: 'redownload',
      });
      const restored = libraryStore.getEntry(track.id) || track;
      return { ...restored, id: track.id, restore };
    }
    return track;
  }

  // 翻唱偵測：命中即會清空 artist 改標「原唱待確認」，故寧可漏判也要避免誤判。
  // 強訊號（標題或描述皆可）＝明確的「翻唱演出」用語；單獨的 "cover" 只看標題，
  // 且排除 album cover／cover art／cover photo 等「封面／圖片」語意的非翻唱用法。
  static detectCover(info = {}) {
    const title = String(info.title || '');
    const haystack = `${title}\n${info.description || ''}`;
    const strong = /歌ってみた|弾き語り|翻唱|カバー曲|cover(?:ed)?\s+by|[（(\[【]\s*cover\s*[)）\]】]|(?:vocal|acoustic|piano|guitar|band|live|female|male|english|acappella|a[\s.]*cappella)\s+covers?\b/i;
    if (strong.test(haystack)) return true;
    // 標題中單獨出現的 "cover"（如「Song (Cover)」被打成「Song Cover」）：只認出現在標題結尾、
    // 或後面直接接分隔符／括號的用法。舊版只要有 cover 這個字就算，Cover Me、Under Cover of
    // Darkness 這類歌名會被當成翻唱，原唱被清空改標「原唱待確認」。
    const bareCover = /\bcovers?\b(?=\s*(?:$|[|｜/／【\[(（\-–—~～]))/i.test(title);
    const nonPerformance = /\balbum\s+covers?\b|\bcovers?\s+(?:art|artwork|photo|image|images|design|reveal|page)\b/i.test(title);
    return bareCover && !nonPerformance;
  }

  static cleanArtistName(name) {
    if (!name) return '';
    return name.replace(/\(\d+\)$/g, '').trim();
  }

  /** yt-dlp 的 artist(s) 是音樂中繼資料；channel/uploader 只作最後退路。 */
  /**
   * yt-dlp 對合唱曲常常同時給 `artists: ['A','B']` 與 `artist: 'A, B'`（YouTube Music 來源
   * 尤其明顯）。舊版逐字串比對去重，兩者字面不同都被留下 → 面板顯示「A & B & A, B」。
   *
   * 這裡改成「拆成單一藝人名只為了判斷重複」：某個值拆出來的每個名字都已經出現過，
   * 整個值就是重複的、丟掉；否則整串原樣保留、不重排。刻意不把拆開後的名字重新
   * 組合輸出——名字裡本來就可能有逗號（Tyler, The Creator）或 &（Simon & Garfunkel），
   * 拆了再拼會把一個人拆成兩個。
   */
  static splitArtistNames(value) {
    return String(value || '')
      .split(/\s*(?:[,，、&＆/／×]|\b(?:feat|ft)\b\.?)\s*/i)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  static getMetadataArtist(info = {}) {
    const values = [];
    if (Array.isArray(info.artists)) values.push(...info.artists);
    if (info.artist) values.push(info.artist);
    if (info.albumArtist) values.push(info.albumArtist);
    const seen = new Set();
    const key = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    const kept = [];
    for (const value of values) {
      const cleaned = this.cleanArtistName(value);
      if (!cleaned || seen.has(key(cleaned))) continue;
      const names = this.splitArtistNames(cleaned);
      // 拆出來的名字全都收過了 ⇒ 這個值只是同一組人的另一種寫法，不再重複列一次。
      if (names.length && names.every((name) => seen.has(key(name)))) continue;
      kept.push(cleaned);
      seen.add(key(cleaned));
      names.forEach((name) => seen.add(key(name)));
    }
    return kept.join(' & ');
  }

  static cleanTrackTitle(title, { structuredTrack = false } = {}) {
    if (!title || typeof title !== 'string') return '';
    const prepared = stripNoiseBracketGroups(normalizeVideoText(title));
    // A structured track field containing the whole song title is not a caption tag.
    const cleaned = stripVideoTitleNoise(prepared, structuredTrack && /^Subtitle$/i.test(prepared.trim()));
    return cleanIdentityPart(repairBrackets(cleaned).replace(/\s+/g, ' ').trim(), 'title');
  }

  /**
   * 解析層級：yt-dlp 結構化音樂欄位 > 影片標題規則 > 可信的頻道名稱。
   * 頻道只有真的出現在標題中才可當歌手，避免 ForwardMusic／唱片公司污染資料庫。
   */
  static resolveTrackIdentity(info = {}) {
    const parsed = this.parseVideoTitle(info.title || '');
    const metadataArtist = this.getMetadataArtist(info);
    const metadataTitle = this.cleanTrackTitle(info.track, { structuredTrack: true });
    let artist = metadataArtist || parsed.artist || '';
    let title = metadataTitle || parsed.title || this.cleanTrackTitle(info.title) || info.title || '';

    let topicArtist = false;
    if (!metadataArtist && !metadataTitle) {
      // YouTube 自動產生的「歌手 - Topic」頻道（Art Track）：頻道名去掉 - Topic 就是歌手本人，
      // 標題通常只有歌名（〈Lemon〉），沒有這條就整首沒有歌手。「Various Artists - Topic」這種合輯例外。
      // Topic 頻道只放 Art Track，標題一定只有歌名：「Blinding Lights - Radio Edit」「Stay (with Justin Bieber)」
      // 不能再拿去跑「歌手 - 歌名」規則（舊版拆成歌手「Radio」、或歌手歌名對調）。
      const topic = String(info.channel || info.uploader || '').match(/^\s*(.+?)\s*-\s*Topic\s*$/i);
      const name = topic ? topic[1].trim() : '';
      if (name && !/^(?:various\s+artists?|群星|v\.?\s*a\.?)$/i.test(name) && !isLabelArtist(name)) {
        artist = name;
        title = this.cleanTrackTitle(info.title) || info.title || title;
        topicArtist = true;
      }
    }
    if (!artist) {
      const channel = this.cleanArtistName(info.channel || info.uploader || '');
      const normalizedRaw = normalizeVideoText(info.title).toLowerCase().replace(/\s+/g, '');
      const normalizedChannel = normalizeVideoText(channel).toLowerCase().replace(/\s+/g, '');
      // 頻道名出現在標題裡也不代表它是原唱——搬運／廠牌頻道本來就會把自己的名字寫進標題。
      if (normalizedChannel.length >= 2 && normalizedRaw.includes(normalizedChannel) && !isLabelArtist(channel)) artist = channel;
    }

    // yt-dlp 的 track/artist 結構化欄位一樣是別人（唱片公司/上傳者）填的中繼資料，一樣可能填反
    // （例如樂團名「珂拉琪 Collage」被填進 track，歌名被填進 artist）。parseVideoTitle 的規則
    // 路徑已有這個兜底，這裡把它也套用到結構化欄位路徑，兩邊命中已知歌手清單時都會調正方向。
    // 廠牌／搬運頻道則是相反：它不是原唱，寧可留空讓面板顯示「原唱待確認」，也不要塞一個
    // 錯的名字——錯的歌手名會一路污染歌詞搜尋的 query。
    if (isLabelArtist(artist)) artist = '';
    // Topic 頻道的歌手就是頻道本人，不對調（「Stay (with Justin Bieber)」裡有已知歌手也不是歌手欄）。
    if (!topicArtist && artist && title && isKnownArtist(title) && !isKnownArtist(artist)) {
      const swap = artist; artist = title; title = swap;
    }

    return {
      artist: cleanIdentityPart(artist, 'artist'),
      title: cleanIdentityPart(title, 'title'),
      confidence: metadataTitle || metadataArtist ? 1 : (topicArtist ? Math.max(parsed.confidence, 0.85) : parsed.confidence),
      reason: metadataTitle || metadataArtist ? 'structured-metadata' : parsed.reason,
    };
  }

  // 這是播放器，不是純歌詞匯入器：沒有音檔不能回傳 success。
  // 否則前端會加入 filename=null 的項目，表面匯入成功卻永遠播不了。
  static requireDownloadedAudio(filename, outputDir = downloadsDir) {
    if (!isUsableAudioFile(filename, outputDir)) {
      throw new Error('音訊下載失敗，歌曲未加入播放清單；請稍後重試或檢查 yt-dlp／cookies 設定。');
    }
    return filename;
  }

  // ─── YouTube 搜尋（只讀 metadata，不下載）───
  // 優先 YouTube Music 來源：yt-dlp 沒有 ytmsearch: 前綴，改用 music.youtube.com/search
  // URL（youtube:music:search_url extractor）取「歌曲」區塊——那是官方音檔（多為
  // 「- Topic」自動頻道），少 Shorts／MV／翻唱／KTV／歌詞影片轉載。flat 的 YT Music
  // 結果只有 id/title，所以再用一次 batched `--dump-json` 補齊卡片要的 channel／
  // duration／縮圖／觀看數。最後接上一般 ytsearch 結果填滿剩餘名額並當總退路。
  // 回傳 { results, hasMore }。offset > 0＝使用者按「找更多」往下翻，只深挖一般
  // ytsearch（YT Music 歌曲區塊本來就短），不再打 YT Music／enrich。
  static async searchYouTube(query, options = {}) {
    if (typeof options.onUpdate === 'function') return this._searchYouTubeProgressive(query, options);
    const normalizedQuery = normalizeYouTubeSearchQuery(query);
    const pageSize = normalizeYouTubeSearchLimit(options.limit);
    const offset = Math.max(0, Math.min(YOUTUBE_SEARCH_FETCH_MAX - 1, Number.parseInt(options.offset, 10) || 0));
    const fetchCount = Math.min(YOUTUBE_SEARCH_FETCH_MAX, offset + pageSize);
    const requestId = options.requestId ? String(options.requestId) : '';
    const controller = registerRequestController(requestId);
    const signal = controller?.signal || options.signal;
    try {
      throwIfCancelled(signal);
      const cacheKey = JSON.stringify([normalizedQuery, pageSize, offset]);
      const cached = cachedYouTubeSearch(cacheKey);
      if (cached) return cached;
      const result = await runQueued(async () => {
        if (offset > 0) {
          let generalEntries = [];
          try {
            generalEntries = await this._runYoutubeSearch(normalizedQuery, fetchCount, signal);
          } catch (error) {
            if (signal?.aborted) throw new ImportCancelledError();
            throw error;
          }
          const page = sanitizeYouTubeSearchPayload({ entries: generalEntries }, fetchCount)
            .slice(offset, offset + pageSize);
          return {
            results: page,
            hasMore: generalEntries.length >= fetchCount && fetchCount < YOUTUBE_SEARCH_FETCH_MAX,
          };
        }
        // 第一頁並行查一般 YouTube 與 music.youtube.com/search。Music 還要逐首
        // 抽取完整 metadata，不能讓這個偏好排序拖住已經能顯示的一般結果。
        // 有可用的一般結果後最多再等半秒；Music 及時完成就保留官方音源優先，
        // 否則取消這條補充工作。一般搜尋失敗／沒有結果時仍完整等待 Music 退路。
        const musicController = new AbortController();
        const cancelMusic = () => musicController.abort();
        signal?.addEventListener('abort', cancelMusic, { once: true });
        if (signal?.aborted) cancelMusic();
        let graceTimer;
        try {
          const musicPromise = (async () => {
            try {
              const musicIds = await this._runYouTubeMusicSearchIds(normalizedQuery, pageSize, musicController.signal);
              if (!musicIds.length) return [];
              return await this._enrichYouTubeIds(musicIds.slice(0, Math.min(pageSize, 4)), musicController.signal);
            } catch (_) {
              return []; // 補充逾時／失敗不擋一般結果；使用者取消由下方統一處理。
            }
          })();
          const generalOutcome = await (async () => {
            try {
              return { entries: await this._runYoutubeSearch(normalizedQuery, pageSize, signal) };
            } catch (error) {
              return { error };
            }
          })();
          throwIfCancelled(signal);
          const generalEntries = generalOutcome.entries || [];
          const hasUsableGeneral = sanitizeYouTubeSearchPayload({ entries: generalEntries }, pageSize).length > 0;
          const musicEntries = hasUsableGeneral
            ? await Promise.race([
              musicPromise,
              new Promise(resolve => {
                graceTimer = setTimeout(() => { cancelMusic(); resolve([]); }, YOUTUBE_MUSIC_SEARCH_GRACE_MS);
              }),
            ])
            : await musicPromise;
          throwIfCancelled(signal);
          if (generalOutcome.error && !musicEntries.length) throw generalOutcome.error;
          return {
            results: sanitizeYouTubeSearchPayload({ entries: musicEntries.concat(generalEntries) }, pageSize),
            hasMore: generalEntries.length >= pageSize,
          };
        } finally {
          clearTimeout(graceTimer);
          signal?.removeEventListener('abort', cancelMusic);
          cancelMusic();
        }
      }, 'batch', signal);
      throwIfCancelled(signal);
      cacheYouTubeSearch(cacheKey, result);
      return result;
    } finally {
      clearRequestController(requestId, controller);
    }
  }

  // Streaming clients receive usable rows immediately. Unlike the legacy JSON
  // request, a fast source never cancels a slower source after the 500ms grace.
  static async _searchYouTubeProgressive(query, options = {}) {
    const normalizedQuery = normalizeYouTubeSearchQuery(query);
    const pageSize = normalizeYouTubeSearchLimit(options.limit);
    const offset = Math.max(0, Math.min(YOUTUBE_SEARCH_FETCH_MAX - 1, Number.parseInt(options.offset, 10) || 0));
    const fetchCount = Math.min(YOUTUBE_SEARCH_FETCH_MAX, offset + pageSize);
    const includeMusic = offset === 0 && options.includeMusic !== false;
    const searchBudget = includeMusic ? YOUTUBE_MUSIC_SEARCH_TIMEOUT : YTDLP_SEARCH_TIMEOUT;
    const timeoutMs = Math.max(1, Math.min(searchBudget, Number(options.timeoutMs) || searchBudget));
    const params = { normalizedQuery, pageSize, offset, fetchCount, includeMusic, timeoutMs };
    // 觀眾點歌有獨立的優先序與提前選歌條件，沿用自己的工作和時限。
    if (options.priority === 'request-search' || typeof options.onStarted === 'function') {
      return this._runYouTubeSearchProgressive(params, options);
    }
    const requestId = options.requestId ? String(options.requestId) : '';
    const controller = registerRequestController(requestId);
    const signals = [controller?.signal, options.signal].filter(Boolean);
    const signal = signals.length ? AbortSignal.any(signals) : null;
    try {
      // Viewer requests keep their own extractor ranking and never consume a
      // public-page result from a manual search, even on a warm cache hit.
      params.preferPublicPage = options.preferPublicPage === true;
      const key = JSON.stringify([normalizedQuery, pageSize, offset, includeMusic, timeoutMs, params.preferPublicPage]);
      return await subscribeDesktopSearch(key, signal, options.onUpdate, (sharedSignal, onUpdate) =>
        this._runYouTubeSearchProgressive(params, { signal: sharedSignal, onUpdate }));
    } finally {
      clearRequestController(requestId, controller);
    }
  }

  static async _runYouTubeSearchProgressive(params, options) {
    const { normalizedQuery, pageSize, offset, fetchCount, includeMusic, timeoutMs } = params;
    const requestId = options.requestId ? String(options.requestId) : '';
    const controller = registerRequestController(requestId);
    const userSignals = [controller?.signal, options.signal].filter(Boolean);
    const userSignal = userSignals.length ? AbortSignal.any(userSignals) : null;
    const deadline = new AbortController();
    const signal = AbortSignal.any([deadline.signal, ...userSignals]);
    // Panel searches include queueing in their budget. Twitch has a separate
    // end-to-end deadline, so a busy queue must not consume its search budget.
    const requestSearch = options.priority === 'request-search' && !!options.signal;
    let timedOut = false, closed = false, cached = null;
    const startTimer = () => setTimeout(() => { timedOut = true; deadline.abort(); }, timeoutMs);
    let timer = requestSearch ? null : startTimer();
    const timeoutError = () => Object.assign(new Error('YouTube 搜尋逾時'), { code: 'YOUTUBE_SEARCH_TIMEOUT' });
    try {
      throwIfCancelled(userSignal);
      const cacheKey = JSON.stringify([normalizedQuery, pageSize, offset, 'progressive', includeMusic, !!params.preferPublicPage]);
      cached = cachedYouTubeSearch(cacheKey);
      if (cached && !cached.partial) return cached;
      if (cached) options.onUpdate(cached);
      const result = await runQueued(async () => {
        if (requestSearch) timer = startTimer();
        options.onStarted?.();
        const rows = new Map((cached?.results || []).map(row => [row.videoId, row])), generalIds = new Map();
        let generalEntriesSeen = 0, generalFrontier = 0;
        const musicRows = new Set((cached?.results || []).filter(row => row.source === 'youtube-music').map(row => row.videoId));
        let generalDone = false, generalError = null, musicError = null, musicDiscoveryDone = !includeMusic;
        let nextOffset = cached?.nextOffset ?? offset;
        const snapshot = () => ({
          // rows may already contain these IDs in general YouTube order.
          // A promotion must keep Music's own order, including on cache hits.
          results: [
            ...Array.from(musicRows, id => rows.get(id)),
            ...[...rows.values()].filter(row => !musicRows.has(row.videoId)),
          ].map(row => ({ ...row })), nextOffset,
          musicPending: !musicDiscoveryDone && !timedOut,
          hasMore: nextOffset < YOUTUBE_SEARCH_FETCH_MAX && (!generalDone || !!generalError || generalFrontier >= fetchCount),
          timedOut,
          partial: timedOut || !!generalError || !!musicError,
        });
        const accept = (raw, generalRank = 0, metadataPending = false) => {
          if (closed || signal.aborted) return;
          const row = sanitizeYouTubeSearchPayload({ entries: [raw] }, 1)[0];
          if (!row) return;
          const general = generalRank > 0;
          if (general) {
            if (!generalIds.has(row.videoId)) generalIds.set(row.videoId, generalRank);
            const rank = generalIds.get(row.videoId);
            if (rank <= offset || rank > fetchCount) return;
          }
          if (!rows.has(row.videoId) && rows.size >= YOUTUBE_SEARCH_FETCH_MAX) return;
          // Music can publish a placeholder before general search finds the
          // same video. Upgrade it in either arrival order without losing rank.
          if (general && musicRows.has(row.videoId) && !rows.get(row.videoId)?.metadataPending) return;
          if (!general) musicRows.add(row.videoId);
          const previous = rows.get(row.videoId);
          row.source = musicRows.has(row.videoId) ? 'youtube-music' : 'youtube';
          if (requestSearch && !general && !metadataPending) {
            const info = videoInfo(raw);
            if (completeRequestInfo(info)) rememberPrefetchedInfo(row.url, info, '');
          }
          row.metadataPending = metadataPending;
          // Discover Music titles before the slower per-video extraction. If
          // the same video already has full metadata, keep that richer record.
          if (metadataPending && previous && !previous.metadataPending) {
            Object.assign(row, previous, { source: 'youtube-music' });
          }
          if (previous && JSON.stringify(previous) === JSON.stringify(row)) return;
          rows.set(row.videoId, row);
          return true;
        };
        const addGeneral = (entry) => {
          if (closed || signal.aborted) return;
          generalEntriesSeen += 1;
          // The window is in source positions, not usable unique rows. An
          // omitted/stale index cannot rewind the cursor after an indexed gap.
          const nextRank = generalFrontier + 1;
          if (nextRank > fetchCount) return;
          const index = entry?.playlist_index;
          const rank = Number.isInteger(index) && index >= nextRank && index <= fetchCount ? index : nextRank;
          generalFrontier = rank;
          nextOffset = Math.max(nextOffset, generalFrontier);
          return accept(entry, rank);
        };
        const acceptGeneral = entry => {
          if (addGeneral(entry)) options.onUpdate(snapshot());
        };
        let onAbort;
        const aborted = new Promise(resolve => {
          onAbort = resolve;
          if (signal.aborted) resolve();
          else signal.addEventListener('abort', onAbort, { once: true });
        });
        const generalTask = (async () => {
          try {
            const entries = await this._runYoutubeSearchStream(normalizedQuery, fetchCount, signal, acceptGeneral, params);
            // The streaming decoder returns the same entries it already emitted.
            // A public page is already in memory. Publish the first usable
            // card immediately and combine the rest of that same page.
            let first = true, changed = false;
            for (const entry of entries.slice(generalEntriesSeen)) {
              if (!addGeneral(entry)) continue;
              if (first || !params.preferPublicPage) options.onUpdate(snapshot());
              else changed = true;
              first = false;
            }
            if (changed) options.onUpdate(snapshot());
          } catch (error) { generalError = error; }
          finally { generalDone = true; }
        })();
        const musicTask = includeMusic ? (async () => {
          try {
            let published = false;
            const ids = await this._runYouTubeMusicSearchIds(normalizedQuery, pageSize, signal, (entries) => {
              if (closed || signal.aborted) return;
              musicDiscoveryDone = true;
              // One catalogue response, one consistent set of Music titles.
              for (const entry of entries.slice(0, pageSize)) {
                if (!accept(entry, 0, true)) continue;
                if (!params.preferPublicPage) options.onUpdate(snapshot());
                published = true;
              }
              if (published && params.preferPublicPage) options.onUpdate(snapshot());
            }, params.preferPublicPage);
            throwIfCancelled(signal);
            musicDiscoveryDone = true;
            if (!published && (rows.size || !ids.length)) options.onUpdate(snapshot());
            const selectedIds = ids.slice(0, pageSize);
            const selected = new Set(selectedIds);
            const finishFirst = params.preferPublicPage && selectedIds.length
              ? trackMusicInspection(selectedIds[0], signal) : null;
            const acceptEnriched = (entry) => {
              // The streaming reader returns its emitted rows again on close.
              // A replay must not refresh the lifetime of a prepared format.
              if (closed || signal.aborted || !selected.delete(entry?.id)) return;
              if (options.priority !== 'request-search') rememberSearchInspection(entry);
              finishFirst?.();
              if (accept(entry)) options.onUpdate(snapshot());
            };
            try {
              const entries = await this._enrichYouTubeIdsStream(selectedIds, signal, acceptEnriched);
              for (const entry of entries) acceptEnriched(entry);
            } finally { finishFirst?.(); }
          } catch (error) { musicError = error; }
          finally {
            musicDiscoveryDone = true;
            if (!closed && !signal.aborted) options.onUpdate(snapshot());
          }
        })() : Promise.resolve();
        try {
          await Promise.race([Promise.all([generalTask, musicTask]), aborted]);
          throwIfCancelled(userSignal);
          const final = snapshot();
          if (!final.results.length) {
            if (timedOut) throw timeoutError();
            if (generalError) throw generalError;
          }
          return final;
        } finally { signal.removeEventListener('abort', onAbort); closed = true; }
      }, requestSearch ? 'request-search' : 'batch', signal);
      throwIfCancelled(userSignal);
      // Partial cache entries seed the next display immediately, but never
      // suppress a fresh attempt to finish their missing sources.
      cacheYouTubeSearch(cacheKey, result);
      return result;
    } catch (error) {
      if (userSignal?.aborted) throw new ImportCancelledError();
      if (timedOut) {
        if (cached?.results.length) return { ...cached, partial: true, timedOut: true };
        throw timeoutError();
      }
      throw error;
    } finally {
      closed = true;
      clearTimeout(timer);
      deadline.abort();
      clearRequestController(requestId, controller);
    }
  }

  // yt-dlp --dump-json emits complete metadata records one per line. Keep UTF-8
  // chunk boundaries intact, bound stdout, and publish each parsed record.
  static async _readYouTubeSearchLines(args, signal, onEntry, timeoutMs = YTDLP_SEARCH_TIMEOUT) {
    throwIfCancelled(signal);
    return new Promise((resolve, reject) => {
      const entries = [], decoder = new StringDecoder('utf8');
      let buffer = '';
      const line = (value) => {
        try {
          const entry = JSON.parse(value);
          if (entry?.id && entries.length < YOUTUBE_SEARCH_FETCH_MAX) {
            entries.push(entry); onEntry(entry);
          }
        } catch (_) { /* Ignore non-JSON diagnostic lines. */ }
      };
      const child = execFile(YTDLP_COMMAND, args, {
        ...YTDLP_BASE_OPTS, timeout: timeoutMs, maxBuffer: YTDLP_MAX_BUFFER, signal,
      }, (error) => {
        buffer += decoder.end();
        if (buffer.trim()) line(buffer.trim());
        if (signal?.aborted) return reject(new ImportCancelledError());
        if (error && !entries.length) {
          const code = error.code === 'ENOENT' ? 'YOUTUBE_SEARCH_RUNTIME_MISSING'
            : error.killed || error.code === 'ETIMEDOUT' ? 'YOUTUBE_SEARCH_TIMEOUT' : 'YOUTUBE_SEARCH_FAILED';
          return reject(Object.assign(new Error(code === 'YOUTUBE_SEARCH_TIMEOUT' ? 'YouTube 搜尋逾時' : 'YouTube 搜尋服務暫時無法使用'), { code }));
        }
        resolve(entries);
      });
      child.stdout.on('data', (chunk) => {
        buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
        let end;
        while ((end = buffer.indexOf('\n')) >= 0) {
          const value = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
          if (value) line(value);
        }
      });
    });
  }

  static async _runYoutubeSearchStream(query, limit, signal, onEntry, { preferPublicPage, offset } = {}) {
    throwIfCancelled(signal);
    const prefix = preferPublicPage ? await publicResults(query, limit, offset, signal) : [];
    throwIfCancelled(signal);
    if (prefix.length >= limit) return prefix;
    const args = this._youtubeSearchArgs(query, limit).map(arg => arg === '--dump-single-json' ? '--dump-json' : arg);
    if (!prefix.length) return this._readYouTubeSearchLines(args, signal, onEntry);
    // A public page can end between two "more" clicks. The extractor can
    // rank the same videos differently. Count each prefix video only once.
    const seen = new Set(prefix.map(row => row.id));
    for (const row of prefix) onEntry(row);
    await this._readYouTubeSearchLines(args, signal, row => {
      if (seen.has(row.id) || prefix.length >= limit) return;
      seen.add(row.id);
      prefix.push({ ...row, playlist_index: prefix.length + 1 });
      onEntry(prefix.at(-1));
    });
    return prefix;
  }

  static async _enrichYouTubeIdsStream(videoIds, signal, onEntry) {
    if (!videoIds.length) return [];
    throwIfCancelled(signal);
    await ytdlpCaps.ensure();
    throwIfCancelled(signal);
    const urls = videoIds.map(id => `https://www.youtube.com/watch?v=${id}`);
    return this._readYouTubeSearchLines([...ytdlpCaps.commonArgs(), '-f', YTDLP_PRIMARY_DOWNLOAD_STRATEGY.format,
      '--print', YTDLP_INSPECTION_PRINT, '--skip-download', '--no-warnings', ...urls], signal, onEntry, YOUTUBE_MUSIC_SEARCH_TIMEOUT);
  }

  // music.youtube.com/search 的「歌曲」區塊 → 依序的 videoId 陣列（只留真的單曲，且
  // 標題要對得上查詢——YT Music 對「歌手＋歌名」常回整個歌手熱門清單，不加濾會把
  // 「青花瓷／晴天」塞進「周杰倫 稻香」的前排）。
  static async _runYouTubeMusicSearchIds(normalizedQuery, limit, signal, onEntries, preferPublicPage = false) {
    throwIfCancelled(signal);
    let entries = preferPublicPage ? await publicSongs(normalizedQuery, limit, signal) : [];
    throwIfCancelled(signal);
    if (!entries.length) entries = await this._extractMusicEntries(normalizedQuery, limit, signal);
    throwIfCancelled(signal);
    return this._selectMusicEntries(normalizedQuery, entries, onEntries);
  }

  static async _extractMusicEntries(normalizedQuery, limit, signal) {
    const url = `https://music.youtube.com/search?q=${encodeURIComponent(normalizedQuery)}#songs`;
    const args = [
      '--no-config', '--flat-playlist', '--dump-single-json',
      '--skip-download', '--no-warnings', '--playlist-end', String(limit), url,
    ];
    let stdout = '';
    try {
      ({ stdout } = await execFileAsync(YTDLP_COMMAND, args, {
        ...YTDLP_BASE_OPTS, timeout: YOUTUBE_MUSIC_SEARCH_TIMEOUT, maxBuffer: YTDLP_MAX_BUFFER, signal,
      }));
    } catch (error) {
      if (signal?.aborted) throw new ImportCancelledError();
      stdout = typeof error?.stdout === 'string' ? error.stdout : '';
      if (!stdout) return [];
    }
    let payload;
    try { payload = JSON.parse(String(stdout).trim()); } catch (_) { return []; }
    return Array.isArray(payload?.entries) ? payload.entries : [];
  }

  static _selectMusicEntries(normalizedQuery, entries, onEntries) {
    // 查詢 token：長度 >= 2 的片段（涵蓋中日單詞與英文），比對時忽略大小寫。
    const queryTokens = normalizedQuery.toLowerCase().split(/\s+/).filter((tok) => tok.length >= 2);
    const matched = [];
    const unmatched = [];
    for (const entry of entries) {
      if (entry?.ie_key && entry.ie_key !== 'Youtube') continue; // 略過 artist/browse 之類
      const videoId = String(entry?.id || '').trim();
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) continue;
      if (matched.some(item => item.id === videoId) || unmatched.some(item => item.id === videoId)) continue;
      const title = String(entry?.title || '').toLowerCase();
      if (!title.trim()) continue;
      const song = { ...entry, id: videoId };
      if (!queryTokens.length || queryTokens.some((tok) => title.includes(tok))) matched.push(song);
      else unmatched.push(song);
    }
    // 有對上的就只用對上的；一個都沒對上（例如查詢用了別名）才退回全部，交給後面 ytsearch 兜底。
    const selected = matched.length ? matched : unmatched;
    onEntries?.(selected);
    return selected.map(entry => String(entry.id).trim());
  }

  // 一次 yt-dlp 呼叫補齊多個已知 videoId 的卡片 metadata（--dump-json，逐行 JSON）。
  static async _enrichYouTubeIds(videoIds, signal) {
    throwIfCancelled(signal);
    await ytdlpCaps.ensure();
    if (!videoIds.length) return [];
    const urls = videoIds.map((id) => `https://www.youtube.com/watch?v=${id}`);
    const args = [...ytdlpCaps.commonArgs(), '--dump-json', '--skip-download', '--no-warnings', ...urls];
    let stdout = '';
    try {
      ({ stdout } = await execFileAsync(YTDLP_COMMAND, args, {
        ...YTDLP_BASE_OPTS, timeout: 9000, maxBuffer: YTDLP_MAX_BUFFER, signal,
      }));
    } catch (error) {
      if (signal?.aborted) throw new ImportCancelledError();
      stdout = typeof error?.stdout === 'string' ? error.stdout : ''; // 逾時仍可能吐出前幾筆
    }
    const byId = new Map();
    for (const line of String(stdout).split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const entry = JSON.parse(trimmed);
        if (entry && entry.id) byId.set(String(entry.id), entry);
      } catch (_) { /* 跳過非 JSON 行 */ }
    }
    // 保留 YT Music 的原始順序
    return videoIds.map((id) => byId.get(String(id))).filter(Boolean);
  }

  // 單次一般 ytsearch：只回原始 entries 陣列（含卡片需要的 metadata）。
  static async _runYoutubeSearch(normalizedQuery, limit, signal) {
    throwIfCancelled(signal);
    // Flat search never extracts a video's player or audio formats. Avoid a
    // separate --help process and JS-runtime negotiation before this request;
    // full inspection/download/enrichment still perform capability detection.
    const args = this._youtubeSearchArgs(normalizedQuery, limit);
    let stdout = '';
    try {
      ({ stdout } = await execFileAsync(YTDLP_COMMAND, args, {
        ...YTDLP_BASE_OPTS,
        timeout: YTDLP_SEARCH_TIMEOUT,
        maxBuffer: YTDLP_MAX_BUFFER,
        signal,
      }));
    } catch (error) {
      if (signal?.aborted) throw new ImportCancelledError();
      stdout = typeof error?.stdout === 'string' ? error.stdout : '';
      if (!stdout) {
        const isTimeout = error?.killed || error?.code === 'ETIMEDOUT';
        const isMissingRuntime = error?.code === 'ENOENT';
        const wrapped = new Error(isTimeout
          ? 'YouTube 搜尋逾時'
          : isMissingRuntime
            ? '找不到 YouTube 搜尋元件'
            : 'YouTube 搜尋服務暫時無法使用');
        wrapped.code = isTimeout
          ? 'YOUTUBE_SEARCH_TIMEOUT'
          : isMissingRuntime
            ? 'YOUTUBE_SEARCH_RUNTIME_MISSING'
            : 'YOUTUBE_SEARCH_FAILED';
        throw wrapped;
      }
    }
    let payload;
    try {
      payload = JSON.parse(String(stdout).trim());
    } catch (_) {
      const error = new Error('YouTube 搜尋回傳格式無法解析');
      error.code = 'YOUTUBE_SEARCH_INVALID_RESPONSE';
      throw error;
    }
    return Array.isArray(payload?.entries) ? payload.entries : [];
  }

  // ─── YouTube 播放清單 ───
  /** 是否為播放清單連結（含 list= 參數）。 */
  static isPlaylistUrl(url) { return isPlaylistUrl(url); }

  /**
   * 取得播放清單的條目（扁平、不下載音訊，僅 id/title/duration）。
   * 用於先列出清單、再分批逐一 processYouTube。
   * @param {string} url
   * @param {number} limit 最多取幾首（保護用，預設 300）
   * @returns {Promise<Array<{id,title,url,duration}>>}
   */
  static async getPlaylistEntries(url, limit = 300, options = {}) {
    const details = await runLiveYouTube(options, liveImportScope(options), (session) => this.getPlaylistDetails(url, limit, session));
    return details.entries;
  }

  /**
   * 同 getPlaylistEntries，另外回傳清單標題、每首的頻道名稱（播放模式「我的歌單」用）。
   * extraArgs：播放模式登入後的單次重試才會帶（只接受 ['--cookies', 檔案]，見 player-mode-sources.js），平常空。
   */
  static async getPlaylistDetails(url, limit = 300, extraArgs = []) {
    const parsed = parseYouTubeUrl(url);
    if (!parsed?.playlistId) throw new Error('Invalid YouTube playlist URL');
    url = parsed.url;
    await ytdlpCaps.ensure();
    const args = [...ytdlpCaps.commonArgs(), ...sessionCookieArgs(extraArgs), '--flat-playlist', '--dump-json', '--no-warnings', '--playlist-end', String(limit), '--', url];
    let stdout = '';
    try {
      ({ stdout } = await execFileAsync(YTDLP_COMMAND, args, { ...YTDLP_BASE_OPTS, timeout: YTDLP_INFO_TIMEOUT, maxBuffer: YTDLP_MAX_BUFFER }));
    } catch (e) {
      // yt-dlp 對部分私人/失效項目會非零退出但仍有 stdout，盡量解析
      stdout = (e && e.stdout) ? e.stdout : '';
      if (!stdout) {
        // yt-dlp 的原文只拿來判斷要不要用帳號重讀，不放進訊息（可能帶著暫時 cookies 檔的路徑）。
        const error = new Error('無法取得播放清單內容：' + (e.message || 'yt-dlp 失敗'));
        if (isYouTubeRateLimitError(e)) throw createYouTubeRateLimitedError(e);
        const diagnostics = require('../utils/import-error');
        if (diagnostics.isYouTubeUnreachable([e])) throw diagnostics.toUnreachableErrorIfAll([e], e);
        if (isPlaylistAccountNeededError(e)) error.code = 'PLAYLIST_NEEDS_ACCOUNT';
        throw error;
      }
    }
    const entries = [];
    const seen = new Set();
    let title = '';
    for (const line of String(stdout).split('\n')) {
      const t = line.trim();
      if (!t || t[0] !== '{') continue;
      try {
        const j = JSON.parse(t);
        if (!title && typeof j.playlist_title === 'string') title = j.playlist_title;
        if (!j.id || seen.has(j.id)) continue;
        seen.add(j.id);
        const entry = {
          id: j.id,
          title: j.title || j.id,
          url: j.url || `https://www.youtube.com/watch?v=${j.id}`,
          duration: j.duration || 0,
        };
        const channel = String(j.channel || j.uploader || '').trim();
        if (channel) entry.channel = channel;
        if (typeof j.channel_id === 'string' && j.channel_id) entry.channelId = j.channel_id;
        entries.push(entry);
      } catch (e) { /* 跳過非 JSON 行 */ }
    }
    return { title, entries };
  }

  static async getVideoInfo(url, signal = null, options = {}) {
    const parsed = parseYouTubeUrl(url);
    if (!parsed?.videoId) throw new Error('Invalid YouTube video URL');
    url = parsed.url;
    await ytdlpCaps.ensure();
    throwIfCancelled(signal);
    const cookieBrowser = normalizeCookieBrowser(options.cookieBrowser);
    const sessionArgs = sessionCookieArgs(options.sessionCookieArgs);
    const infoTail = ['--no-download', '--no-playlist'];
    let lastError = null;
    const attemptErrors = [];
    let sawAuthRequired = false;

    const attempt = async (id, extraArgs = [], extractorArgs = [], cookieArgs = []) => {
      if (id === 'ejs-github' && !ytdlpCaps.current().remoteComponents) return null;
      const strategyStart = Date.now();
      try {
        const prepare = id === 'anonymous-default' && options.prepareDownload && !cookieArgs.length;
        const formatArgs = prepare
          ? ['-f', YTDLP_PRIMARY_DOWNLOAD_STRATEGY.format, '--print', YTDLP_INSPECTION_PRINT] : ['--dump-json'];
        const { stdout } = await execFileAsync(
          YTDLP_COMMAND,
          [...ytdlpCaps.commonArgs(), ...ytdlpCaps.stripUnsupported(extraArgs), ...cookieArgs, ...extractorArgs, ...formatArgs, ...infoTail, '--', url],
          { ...YTDLP_BASE_OPTS, timeout: YTDLP_INFO_TIMEOUT, maxBuffer: YTDLP_MAX_BUFFER, signal },
        );
        const data = JSON.parse(stdout);
        const strategyDuration = Date.now() - strategyStart;
        log.info(`yt-dlp 取得影片資訊成功 (${id}, ${strategyDuration}ms)`);
        log.perf('ytdlp-info', strategyDuration, { strategy: id });
        const info = videoInfo(data);
        if (prepare && info.id === parsed.videoId) prepareAudio(info, data);
        return info;
      } catch (err) {
        if (signal?.aborted) throw new ImportCancelledError();
        if (isYouTubeMusicPremiumError(err)) throw createYouTubeMusicPremiumError();
        // 連不上網路時換 client／EJS／PO token 都一樣連不上，直接停，不再一條條等逾時。
        attemptErrors.push(err);
        const diagnostics = require('../utils/import-error');
        if (diagnostics.isNetworkOfflineError(err) || (cookieArgs.length && diagnostics.isYouTubeUnreachable([err]))) {
          log.warn(`yt-dlp 影片資訊失敗 (${id}): 連不上網路，停止嘗試其他路徑`);
          throw require('../utils/import-error').toUnreachableErrorIfAll(attemptErrors, err);
        }
        lastError = err;
        if (isYouTubeAuthRequiredError(err)) sawAuthRequired = true;
        const strategyDuration = Date.now() - strategyStart;
        // 帳號／瀏覽器 Cookie 那次只記訊息：yt-dlp 的原文可能帶著 cookies 檔的路徑。
        const detail = cookieArgs.length ? String(err?.message || err) : ytdlpErrorText(err).split('\n').filter((line) => /ERROR/.test(line)).pop() || String(err?.message || err);
        log.warn(`yt-dlp 影片資訊失敗 (${id}, ${strategyDuration}ms): ${detail.substring(0, 220)}`);
        return null;
      }
    };

    // 播放模式登入的帳號：匿名已經失敗才會走到這裡，同樣只做一次。
    if (sessionArgs.length) {
      const withSession = await attempt('account-session', ytdlpCaps.REMOTE_EJS_ARGS, [], sessionArgs);
      if (withSession) return withSession;
      if (isYouTubeRateLimitError(lastError)) throw createYouTubeRateLimitedError(lastError);
      if (sawAuthRequired) throw createYouTubeAuthRequiredError(lastError);
      throw lastError || new Error('使用登入的帳號後仍無法取得影片資訊');
    }

    // Cookie 模式永遠只在使用者已明確選擇瀏覽器後執行，而且只做一次。
    // --no-config 仍保留，避免同時吃到使用者全域 yt-dlp.conf 裡其他 Cookie/代理設定。
    if (cookieBrowser) {
      const withCookies = await attempt(
        `browser-cookie-${cookieBrowser}`,
        ytdlpCaps.REMOTE_EJS_ARGS,
        [],
        browserCookieArgs(cookieBrowser),
      );
      if (withCookies) return withCookies;
      if (isYouTubeRateLimitError(lastError)) throw createYouTubeRateLimitedError(lastError);
      if (sawAuthRequired) throw createYouTubeAuthRequiredError(lastError);
      throw lastError || new Error('使用瀏覽器登入狀態後仍無法取得影片資訊');
    }

    let standard = await attempt('anonymous-default');
    if (standard) return standard;

    // metadata 路徑也遵守同一個 rate-limit 原則：遇到 429 不切 client、不跑 EJS，
    // 只冷卻一次後重試同一條匿名路徑；仍受限就立即停止。
    if (isYouTubeRateLimitError(lastError)) {
      await delayWithSignal(5000, signal);
      standard = await attempt('rate-limit-retry');
      if (standard) return standard;
      if (isYouTubeRateLimitError(lastError)) throw createYouTubeRateLimitedError(lastError);
    }

    // 自動改 nightly 只允許 Installer 的可信可寫工作副本；portable/dev 不會被匯入流程修改。
    if (options.allowNightly !== false && await maybeRunNightlyFallback(lastError)) {
      const nightly = await attempt('nightly-retry');
      if (nightly) return nightly;
    }

    const ejs = await attempt('ejs-github', ytdlpCaps.REMOTE_EJS_ARGS);
    if (ejs) return ejs;

    // mweb 會透過 yt-dlp 的 provider framework 要求 GVS PO Token；若沒有已安裝 provider，
    // 這次嘗試會安全失敗並往下走，不會由 Elitesand 自行抓第三方 plugin。
    const pot = await attempt(
      'pot-mweb',
      ytdlpCaps.REMOTE_EJS_ARGS,
      ['--extractor-args', 'youtube:player_client=mweb'],
    );
    if (pot) return pot;

    // metadata 最後用 YouTube 公開 oEmbed 補基本資料；它不提供媒體 URL，也不算下載成功。
    const oembed = await this.getVideoInfoOembed(url, signal);
    if (oembed) return oembed;
    if (isYouTubeRateLimitError(lastError)) throw createYouTubeRateLimitedError(lastError);
    if (sawAuthRequired) throw createYouTubeAuthRequiredError(lastError);
    if (lastError) throw require('../utils/import-error').toUnreachableErrorIfAll(attemptErrors, lastError);
    return null;
  }

  static async getVideoInfoOembed(url, signal = null) {
    const oembedStart = Date.now();
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
      const res = await fetchWithTimeout(oembedUrl, { signal }, 10000);
      if (!res.ok) return null;

      const data = await res.json();
      const videoId = this.extractVideoId(url);
      const oembedDuration = Date.now() - oembedStart;
      log.info(`oEmbed API 降級成功 (${oembedDuration}ms)`);
      log.perf('youtube-oembed', oembedDuration);

      return {
        id: videoId,
        title: data.title || '',
        duration: 0,
        thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        album: '',
        artist: '',
        artists: [],
        track: '',
        channel: data.author_name || '',
        channelId: '',
        uploader: data.author_name || '',
      };
    } catch (e) {
      if (signal?.aborted) throw new ImportCancelledError();
      const oembedDuration = Date.now() - oembedStart;
      log.error('oEmbed API 也失敗 (' + oembedDuration + 'ms): ' + e.message);
      return null;
    }
  }

  static extractVideoId(url) { return extractVideoId(url); }

  static async inspectYouTube(url, options = {}) {
    if (!isYouTubeUrl(url)) throw new Error('無效的 YouTube URL 格式');
    const requestId = options.requestId ? String(options.requestId) : '';
    const controller = registerRequestController(requestId);
    try {
      const inspectSignals = [controller?.signal, options.signal].filter(Boolean);
      const signal = inspectSignals.length ? AbortSignal.any(inspectSignals) : null;
      // 必須與 processYouTube 共用 runQueued：Twitch 點歌不經過瀏覽器的
      // queueYouTubeImport()，若直接查 metadata 便會繞過全域 yt-dlp 併發上限。
      // runQueued 也會在尚未開始時正確移除已取消的 /youtube/inspect 工作。
      const scope = liveImportScope(options);
      const request = options.priority === 'request-info' && !scope && options.accountRetry === false;
      const videoId = extractVideoId(url);
      const cached = request && prefetchedInfo.get(videoId);
      const reuse = cached && cached.expiresAt > Date.now() && completeRequestInfo(cached.info);
      const searched = !scope && !request && getSearchInspection(videoId);
      throwIfCancelled(signal);
      const inspect = (jobSignal) => runLiveYouTube({ ...options, signal: jobSignal }, scope, async (session) => {
        options.onStarted?.();
        // Music enrichment may have completed while both worker slots were busy.
        const ready = !scope && !request && getSearchInspection(videoId);
        if (ready) return ready;
        // Limit all attempts together. Viewer requests must not trigger an
        // updater or start an authenticated retry.
        const inspectSignal = request ? AbortSignal.any([jobSignal, AbortSignal.timeout(6000)].filter(Boolean)) : jobSignal;
        const inspected = await this.getVideoInfo(url, inspectSignal, {
          prepareDownload: !scope && !request,
          cookieBrowser: options.cookieBrowser, allowNightly: !request && !options.cookieBrowser && !session.length,
          ...(session.length ? { sessionCookieArgs: session } : {}),
        });
        throwIfCancelled(inspectSignal);
        return inspected;
      });
      const shareId = !scope && !request && !options.priority && !options.onStarted ? videoId : null;
      const info = (reuse && cached.info) || searched || await inspectWithMusic(shareId, signal, inspect);
      throwIfCancelled(signal);
      if (!info) throw new Error('無法取得影片資訊');
      if (!reuse) rememberPrefetchedInfo(url, info, scope);
      const assessment = assessYouTubeImport(info);
      const outputDir = downloadsDir;
      return appendDiskSpaceWarning(assessment, inspectDiskSpace(outputDir));
    } finally {
      clearRequestController(requestId, controller);
    }
  }

  static downloadWithMetadata(url, onProgress, fallbackInfo = null, signal = null, options = {}) {
    const parsed = parseYouTubeUrl(url);
    if (!parsed?.videoId) throw new Error('Invalid YouTube video URL');
    url = parsed.url;
    throwIfCancelled(signal);
    const outputDir = options.outputDir || downloadsDir;
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
    const tempImport = importTempRegistry.begin(extractVideoId(url));
    const cleanupTempImport = () => {
      cleanupOwnedTemporaryDownload(tempImport?.videoId, outputDir);
      importTempRegistry.finish(tempImport);
    };
    const outputTemplate = path.join(outputDir, '%(id)s.%(ext)s');
    let resolveMeta, rejectMeta;
    const metadata = new Promise((resolve, reject) => { resolveMeta = resolve; rejectMeta = reject; });
    let metadataTimedOut = false;
    let metaDone = !!fallbackInfo;
    if (fallbackInfo) resolveMeta(fallbackInfo);
    const rejectMetadata = (message) => {
      if (metaDone) return;
      metaDone = true;
      rejectMeta(message instanceof Error ? message : Object.assign(new Error(message), { code: 'YTDLP_METADATA' }));
    };

    // 單次 yt-dlp 下載嘗試；策略決定格式與 client。metadata 是跨嘗試共用狀態
    // （resolveMeta/rejectMeta/metaDone 皆在外層閉包），只要任一次嘗試印出 __ES_META__
    // 就會定案，之後的嘗試不會再改動它。
    const runAttempt = (strategy, prepared) => new Promise((resolve, reject) => {
      const args = [...ytdlpCaps.commonArgs(), ...ytdlpCaps.stripUnsupported(strategy.extraArgs), ...(strategy.cookieArgs || []), ...strategy.extractorArgs, '-f', strategy.format,
        '--concurrent-fragments', String(strategy.concurrentFragments), '--no-playlist',
        '-o', outputTemplate, ...(metaDone ? [] : ['--print', YTDLP_METADATA_PRINT]), '--print', 'after_move:__ES_FILE__%(filepath)s',
        '--print', YTDLP_SOURCE_FORMAT_PRINT,
        '--progress', '--newline', '--progress-template', 'download:__ES_PROGRESS__%(progress._percent_str)s',
        ...(prepared ? ['--load-info-json', '-'] : ['--', url])];
      const started = Date.now();
      const child = spawn(YTDLP_COMMAND, args, { env: YTDLP_ENV, windowsHide: true, isolateExtractorTemp: true, stdio: [prepared ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
      if (prepared) {
        // The child may close stdin early on cancellation or on an older CLI.
        // The existing exit handler owns cleanup and the normal URL retry.
        child.stdin.on('error', () => {});
        child.stdin.end(prepared, 'utf8');
      }
      let stderr = '', rawPath = '', sourceFormat = '', timedOut = false;
      const onAbort = () => { void terminate(child); };
      signal?.addEventListener('abort', onAbort, { once: true });
      const metadataTimer = metaDone ? null : setTimeout(() => {
        metadataTimedOut = true;
        rejectMetadata('yt-dlp 未在 15 秒內提供影片 metadata');
      }, 15000);
      const lineBuffers = { stdout: '', stderr: '' };
      // 逐流 StringDecoder：yt-dlp 輸出的中文路徑（歌詞動畫專案…）多位元組字元可能被切在
      // chunk 邊界，若每個 chunk 各自 toString('utf8') 會產生 U+FFFD 亂碼，導致後續 ffmpeg
      // 拿到壞掉的路徑找不到檔案。StringDecoder 會跨 chunk 保留不完整的位元組序列。
      const decoders = { stdout: new StringDecoder('utf8'), stderr: new StringDecoder('utf8') };
      const consume = (chunk, isError) => {
        const value = decoders[isError ? 'stderr' : 'stdout'].write(chunk);
        if (isError) stderr = (stderr + value).slice(-YTDLP_MAX_BUFFER);
        const key = isError ? 'stderr' : 'stdout';
        const lines = (lineBuffers[key] + value).split(/\r?\n/);
        lineBuffers[key] = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('__ES_META__') && !metaDone) {
            try {
              const d = JSON.parse(line.slice(11));
              metaDone = true;
              if (metadataTimer) clearTimeout(metadataTimer);
              resolveMeta(this.normalizeInfo(d));
              onProgress('正在下載', 0);
            } catch (err) {
              if (metadataTimer) clearTimeout(metadataTimer);
              log.warn(`yt-dlp metadata 解析失敗: ${err.message}`);
              rejectMetadata('yt-dlp metadata 格式無法解析');
            }
          } else if (line.startsWith('__ES_FILE__')) rawPath = line.slice(11).trim();
          else if (line.startsWith('__ES_FORMAT__')) sourceFormat = line.slice(13).trim();
          else if (line.startsWith('__ES_PROGRESS__')) {
            const percent = Number.parseFloat(line.slice(15)); onProgress('正在下載', Number.isFinite(percent) ? percent : undefined);
          }
        }
      };
      child.stdout.on('data', c => consume(c, false)); child.stderr.on('data', c => consume(c, true));
      const timer = setTimeout(() => { timedOut = true; void terminate(child); }, YTDLP_DOWNLOAD_TIMEOUT);
      child.on('error', err => {
        clearTimeout(timer); if (metadataTimer) clearTimeout(metadataTimer);
        signal?.removeEventListener('abort', onAbort);
        reject(signal?.aborted ? new ImportCancelledError() : err);
      });
      child.on('close', async code => {
        clearTimeout(timer);
        await waitForTermination(child);
        if (metadataTimer) clearTimeout(metadataTimer);
        signal?.removeEventListener('abort', onAbort);
        if (signal?.aborted) return reject(new ImportCancelledError());
        if (code !== 0 || !rawPath) {
          const detail = prepared ? stderr.replace(/https?:\/\/\S+/gi, '[url]') : stderr;
          return reject(new Error(timedOut ? 'yt-dlp 下載逾時' : (detail.trim().split('\n').pop() || `yt-dlp exit ${code}`)));
        }
        const downloadMs = Date.now() - started;
        // yt-dlp 在 Windows 印出的 filepath 目錄段（含中文的專案路徑）是經 mbcs/surrogateescape
        // 產生的非法 UTF-8，任何解碼都還原不了（PYTHONUTF8 也無效）；直接拿去餵 ffmpeg -i 會找不到
        // 檔案而卡住。但輸出模板是 %(id)s.%(ext)s，basename 永遠是 ASCII video id，於是用我們自己
        // 掌握、完全正確的 outputDir 重組路徑，徹底繞開 yt-dlp 的壞路徑。
        const cleanPath = path.join(outputDir, path.basename(rawPath));
        log.info(`yt-dlp 下載成功 (${strategy.id}): ${sourceFormat || '未取得來源格式'}`);
        log.perf('youtube-download', downloadMs, { path: cleanPath, strategy: strategy.id, sourceFormat });
        resolve({ cleanPath, downloadMs, strategy: strategy.id, sourceFormat });
      });
    });

    const completed = (async () => {
      await ytdlpCaps.ensure();
      let lastError;
      const attemptErrors = [];
      let downloaded = null;
      let sawAuthRequired = false;
      const cookieBrowser = normalizeCookieBrowser(options.cookieBrowser);
      const sessionArgs = sessionCookieArgs(options.sessionCookieArgs);

      const tryStrategy = async (strategy, message, prepared = null) => {
        throwIfCancelled(signal);
        if (strategy.id === 'ejs-audio' && !ytdlpCaps.current().remoteComponents) return false;
        try {
          downloaded = await runAttempt(strategy, prepared);
          return true;
        } catch (err) {
          if (signal?.aborted || err instanceof ImportCancelledError) {
            cleanupTempImport();
            rejectMetadata('匯入已取消');
            throw new ImportCancelledError();
          }
          lastError = err;
          attemptErrors.push(err);
          const classified = require('../utils/import-error').classifyImportError(err);
          // 只有換下載策略也救不回來的錯誤才提早結束。「影片不可用」與「逾時」不在此列：
          // YouTube 遇到機器人驗證、PO token、單一 client 塞車時也會回這兩種訊息，
          // 換下一個策略常常就成功，提早放棄會讓匯入成功率下降。
          // 連不上網路（DNS／代理／網路不可達）也一樣：每條策略都會各等十幾秒再失敗，輪完要一分多鐘。
          if (classified.component === 'yt-dlp' || ['DISK_FULL', 'REGION_RESTRICTED', 'NETWORK_OFFLINE'].includes(classified.code)) {
            cleanupTempImport();
            rejectMetadata(classified.component === 'yt-dlp' ? err : err.message);
            // 連線層失敗且先前每次嘗試也都是：整體算「這台電腦連不上 YouTube」。
            throw classified.code === 'NETWORK_OFFLINE' ? require('../utils/import-error').toUnreachableErrorIfAll(attemptErrors, err) : err;
          }
          if (isYouTubeAuthRequiredError(err)) sawAuthRequired = true;
          if (isYouTubeMusicPremiumError(err)) return false;
          log.warn(`yt-dlp ${strategy.id} 失敗，${message}: ${prepared || strategy.cookieArgs?.length ? classified.code : err.message}`);
          // 每次重試前清掉留下的半套檔案（.part/.webm…），避免和下一策略混淆。
          cleanupOwnedTemporaryDownload(tempImport?.videoId, outputDir);
          return false;
        }
      };

      if (sessionArgs.length) {
        // 播放模式：匿名下載因為「需要登入」失敗後，用登入的帳號只重試這一次。
        await tryStrategy({ ...YTDLP_EJS_DOWNLOAD_STRATEGY, id: 'account-session', cookieArgs: sessionArgs }, '使用登入的帳號進行單次重試');
      } else if (cookieBrowser) {
        // 最後手段：使用者明確授權後才讀瀏覽器 Cookie，而且只嘗試這一次，
        // 不拿真實帳號去跑 client 輪替或暴力 retry。
        await tryStrategy({
          ...YTDLP_EJS_DOWNLOAD_STRATEGY,
          id: `browser-cookie-${cookieBrowser}`,
          cookieArgs: browserCookieArgs(cookieBrowser),
        }, '使用瀏覽器登入狀態進行單次重試');
      } else {
        const prepared = takeAudio(fallbackInfo, parsed.videoId);
        let primarySucceeded = false;
        if (prepared) {
          primarySucceeded = await tryStrategy({ ...YTDLP_PRIMARY_DOWNLOAD_STRATEGY, id: 'prepared-audio' },
            '預檢資料無法沿用', prepared);
        }
        if (!prepared || (!primarySucceeded && !isYouTubeRateLimitError(lastError)
            && !isYouTubeMusicPremiumError(lastError) && !sawAuthRequired)) {
          primarySucceeded = await tryStrategy(YTDLP_PRIMARY_DOWNLOAD_STRATEGY, '匿名標準路徑');
        }

        // 429 / rate limit 不做 client shotgun：冷卻一次、同一路徑只重試一次；仍受限就停止。
        if (!primarySucceeded && isYouTubeRateLimitError(lastError)) {
          onProgress('YouTube 暫時限制請求，冷卻後重試');
          await delayWithSignal(5000, signal);
          primarySucceeded = await tryStrategy(
            { ...YTDLP_PRIMARY_DOWNLOAD_STRATEGY, id: 'rate-limit-retry' },
            '冷卻後單次重試',
          );
          if (!primarySucceeded && isYouTubeRateLimitError(lastError)) {
            cleanupTempImport();
            const error = createYouTubeRateLimitedError(lastError);
            rejectMetadata(error);
            throw error;
          }
        }

        if (!primarySucceeded && !metadataTimedOut && await maybeRunNightlyFallback(lastError)) {
          primarySucceeded = await tryStrategy(
            { ...YTDLP_PRIMARY_DOWNLOAD_STRATEGY, id: 'nightly-retry' },
            '切換 nightly 後重試匿名標準路徑',
          );
        }

        if (!downloaded && !isYouTubeMusicPremiumError(lastError)) {
          await tryStrategy(YTDLP_EJS_DOWNLOAD_STRATEGY, '啟用官方 EJS challenge solver');
        }

        if (!downloaded && !isYouTubeMusicPremiumError(lastError)) {
          await tryStrategy(YTDLP_PO_MWEB_DOWNLOAD_STRATEGY, `嘗試 mweb + 已安裝 PO Token provider（預選 ${PREFERRED_POT_PROVIDER.id} ${PREFERRED_POT_PROVIDER.version}）`);
        }

        // 純 403 才使用 HLS 與舊 client，避免把明確的 LOGIN_REQUIRED 洗成另一種錯誤。
        if (!downloaded && isYouTubeHttp403Error(lastError) && !sawAuthRequired) {
          for (const strategy of YTDLP_HLS_DOWNLOAD_STRATEGIES) {
            if (await tryStrategy(strategy, '改用下一個 HLS 退路')) break;
          }
        }
        if (!downloaded && isYouTubeHttp403Error(lastError) && !sawAuthRequired) {
          for (const strategy of YTDLP_CLIENT_FALLBACK_STRATEGIES) {
            if (await tryStrategy(strategy, '改用下一個 player client 重試')) break;
          }
        }
      }

      if (!downloaded) {
        cleanupTempImport();
        rejectMetadata('yt-dlp 下載失敗且未提供影片 metadata');
        if (isYouTubeRateLimitError(lastError)) throw createYouTubeRateLimitedError(lastError);
        if (!cookieBrowser && sawAuthRequired) throw createYouTubeAuthRequiredError(lastError);
        throw require('../utils/import-error').toUnreachableErrorIfAll(attemptErrors, lastError || new Error('yt-dlp 下載失敗'));
      }
      rejectMetadata('yt-dlp 下載完成但未提供影片 metadata');
      // 播放模式：瀏覽器本來就能直接播 YouTube 給的音訊（opus／m4a），不必轉 mp3（平均省 3～8 秒）。
      // 只收純音訊的容器；HLS 退路下到的 mp4 可能帶影像，照舊轉。
      if (options.keepOriginalAudio && PLAYABLE_ORIGINAL_AUDIO_EXTS.has(path.extname(downloaded.cleanPath).toLowerCase())) {
        return { filePath: downloaded.cleanPath, outputDir, downloadMs: downloaded.downloadMs, keptOriginal: true };
      }
      try {
        onProgress('正在轉換音訊');
        const filePath = await queueImportConversion(() => this.convertToMp3(downloaded.cleanPath, signal), signal);
        return { filePath, outputDir, downloadMs: downloaded.downloadMs };
      } catch (err) {
        // 取消發生在轉碼中：yt-dlp 已正常結束（上面的 aborted 分支沒走到），
        // 這裡才是唯一能清掉 videoId.webm 原檔＋寫到一半 videoId.mp3 的地方。
        cleanupTempImport();
        throw err;
      }
    })();
    return { metadata, completed, completeTempImport: () => importTempRegistry.finish(tempImport) };
  }

  static normalizeInfo(data = {}) {
    return { id: data.id, title: data.title || '', duration: data.duration || 0, thumbnail: data.thumbnail || null,
      album: data.album || '', track: data.track || '', artist: data.artist || '', artists: Array.isArray(data.artists) ? data.artists : [],
      albumArtist: data.album_artist || '', channel: data.channel || '', uploader: data.uploader || '', description: data.description || '',
      categories: Array.isArray(data.categories) ? data.categories : [], channelId: data.channel_id || '' };
  }

  /**
   * 從 ffmpeg ebur128 的 stderr 摘要取出 integrated loudness（LUFS）。
   * Summary 區塊在輸出最後，取「最後一個」I: 值即為整曲結果；範圍外視為量測異常回 null。
   */
  static parseEbur128Loudness(stderrText) {
    const matches = String(stderrText || '').match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g);
    if (!matches || !matches.length) return null;
    const last = matches[matches.length - 1].match(/(-?\d+(?:\.\d+)?)/);
    const lufs = last ? Number.parseFloat(last[1]) : NaN;
    return (Number.isFinite(lufs) && lufs >= -70 && lufs < 0) ? lufs : null;
  }

  /**
   * 量測整曲響度（EBU R128 integrated LUFS）。純分析、不改動音檔。
   * 量測是「統一音量」的加值功能：除了取消之外任何失敗都回 null，絕不讓匯入因此中斷。
   */
  static measureLoudness(filePath, signal = null) {
    throwIfCancelled(signal);
    const started = Date.now();
    return new Promise((resolve, reject) => {
      // 只使用最後的 LUFS 摘要：將每 100ms 的量測訊息改為 verbose，保留 info 摘要及錯誤。
      const child = spawn(ffmpegProvider.getFfmpegPath(), ['-hide_banner', '-nostats', '-i', filePath, '-vn', '-af', 'ebur128=framelog=verbose', '-f', 'null', '-'],
        { env: process.env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      const onAbort = () => { void terminate(child); };
      signal?.addEventListener('abort', onAbort, { once: true });
      let stderr = ''; const timer = setTimeout(() => { void terminate(child); }, YTDLP_DOWNLOAD_TIMEOUT);
      child.stderr.on('data', c => { stderr = (stderr + c.toString()).slice(-YTDLP_MAX_BUFFER); });
      child.on('error', () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); signal?.aborted ? reject(new ImportCancelledError()) : resolve(null); });
      child.on('close', async code => {
        clearTimeout(timer);
        await waitForTermination(child);
        signal?.removeEventListener('abort', onAbort);
        if (signal?.aborted) return reject(new ImportCancelledError());
        const lufs = code === 0 ? this.parseEbur128Loudness(stderr) : null;
        if (lufs === null) log.warn(`響度量測失敗（不影響匯入）: ${path.basename(filePath)}`);
        else log.perf('loudness-measure', Date.now() - started, { lufs });
        resolve(lufs);
      });
    });
  }

  /** 讓其他分析服務（例如 waveform-peaks.js）共用同一條 ffmpeg 佇列（鐵則 12）。 */
  static runFfmpegQueued(job) {
    return withFfmpegLock(job);
  }

  /** 排進共用 ffmpeg 佇列的響度量測（鐵則 12：絕不與轉碼併發跑 ffmpeg）。 */
  static measureLoudnessQueued(filePath, signal = null) {
    return queueImportConversion(() => this.measureLoudness(filePath, signal), signal);
  }

  static convertToMp3(inputPath, signal = null) {
    const { makeFfmpegConversionError } = require('../utils/import-error');
    throwIfCancelled(signal);
    const started = Date.now();
    const outputPath = path.join(path.dirname(inputPath), `${path.basename(inputPath, path.extname(inputPath))}.mp3`);
    if (path.resolve(inputPath) === path.resolve(outputPath)) return Promise.resolve(outputPath);
    return new Promise((resolve, reject) => {
      const child = spawn(ffmpegProvider.getFfmpegPath(), ['-y', '-i', inputPath, '-vn', '-codec:a', 'libmp3lame', '-b:a', '192k', outputPath],
        { env: process.env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      const onAbort = () => { void terminate(child); };
      signal?.addEventListener('abort', onAbort, { once: true });
      let stderr = '', timedOut = false;
      const timer = setTimeout(() => { timedOut = true; void terminate(child); }, YTDLP_DOWNLOAD_TIMEOUT);
      child.stderr.on('data', c => { stderr = (stderr + c.toString()).slice(-YTDLP_MAX_BUFFER); });
      child.on('error', (error) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (signal?.aborted) return reject(new ImportCancelledError());
        const code = error.code === 'ENOENT' ? 'FFMPEG_MISSING' : error.code === 'ENOSPC' ? 'DISK_FULL' : 'FFMPEG_LAUNCH_FAILED';
        log.warn(`FFmpeg 無法啟動 [${code}]: ${error.code || ''} ${error.message}`);
        reject(makeFfmpegConversionError(code));
      });
      child.on('close', async code => {
        clearTimeout(timer);
        await waitForTermination(child);
        signal?.removeEventListener('abort', onAbort);
        if (signal?.aborted) return reject(new ImportCancelledError());
        if (code !== 0 || !fs.existsSync(outputPath)) {
          // 畫面只顯示分類；實際原因（FFmpeg 最後一行輸出／結束碼）留在日誌，logger 會遮蔽本機路徑。
          log.warn(`FFmpeg 轉碼失敗 (exit ${code}${timedOut ? ', timeout' : ''}): ${stderr.trim().split('\n').pop() || '(no stderr)'}`);
          return reject(makeFfmpegConversionError(timedOut ? 'FFMPEG_CONVERT_TIMEOUT' : 'FFMPEG_CONVERT_FAILED', stderr));
        }
        try { fs.unlinkSync(inputPath); } catch (_) { /* 轉碼已成功，不因清理失敗中斷 */ }
        log.perf('ffmpeg-convert', Date.now() - started, { outputPath }); resolve(outputPath);
      });
    });
  }

  /**
   * 把 yt-dlp 存成 videoId.mp3 的下載檔重新命名為「歌手 - 歌名.mp3」，
   * 讓使用者在檔案總管裡不用逐一打開來聽就知道是哪首歌。
   *
   * 檔名（去副檔名）同時就是這首歌的 track id。為避免「同名不同曲」互相覆蓋，
   * 碰撞判定同時看兩處：
   *   1. 硬碟上是否已有同名檔（同一首重新匯入時 originalFilename 相同不算碰撞）。
   *   2. 媒體庫是否已有同 id 的記錄（音檔可能已被清理刪除、但記錄仍在，
   *      若只看硬碟，另一首同名歌會拿到相同 id → recordPlay 覆蓋掉別人的記錄）。
   * 碰撞時在後面加一段短隨機碼（而非遞增序號），確保跨程序/跨刪檔都不重複。
   * 任何一步失敗（權限/佔用）都退回原始檔名，不讓匯入流程中斷。
   */
  static renameToReadableFilename(filePath, outputDir, artist, title, reservedMedia) {
    const originalFilename = path.basename(filePath);
    if (!title) return originalFilename;

    // 延遲載入避免啟動期循環相依；library-store 不依賴本模組。
    let libraryStore = null;
    try { libraryStore = require('./library-store'); } catch (e) { /* 靜默：拿不到就只看硬碟 */ }

    const ext = path.extname(filePath);
    const desiredBase = buildTrackFilename(artist, title, '');
    const idTaken = (base) => {
      if (reservedMedia?.has((base + ext).toLowerCase())) return true;
      // 同一首歌重新匯入（原檔名就等於候選）不算碰撞，讓它就地更新同一筆。
      if (`${base}${ext}` === originalFilename) return false;
      if (fs.existsSync(path.join(outputDir, `${base}${ext}`))) return true;
      if (libraryStore && libraryStore.hasEntry && libraryStore.hasEntry(base)) return true;
      return false;
    };

    let finalBase = desiredBase;
    let guard = 0;
    while (idTaken(finalBase) && guard < 20) {
      finalBase = `${desiredBase} ${crypto.randomBytes(2).toString('hex')}`;
      guard += 1;
    }
    const candidate = `${finalBase}${ext}`;

    if (candidate === originalFilename) return originalFilename;

    try {
      fs.renameSync(path.join(outputDir, originalFilename), path.join(outputDir, candidate));
      return candidate;
    } catch (e) {
      log.warn(`重新命名下載檔失敗，沿用原始檔名 ${originalFilename}: ${e.message}`);
      return originalFilename;
    }
  }

  /**
   * 智慧解析影片標題為歌手 + 歌名
   * Phase 3 增強：過濾更多干擾詞，支援翻唱/原唱偵測
   * 
   * 支援格式：
   * - "Artist - Title"
   * - "Artist『Title』"
   * - "Artist「Title」"
   * - "【Artist】Title"
   * - "Title / Artist"
   * - "Title by Artist"
   * - "【初音未來】千本櫻 官方MV" → { artist: '初音未來', title: '千本櫻' }
   */
  static parseVideoTitle(rawTitle) {
    if (!rawTitle) return { artist: '', title: '', confidence: 0, reason: 'empty' };

    const isLyricRepost = /動態歌詞|动态歌词|歌詞Lyrics|歌词Lyrics|歌詞拼音|歌词拼音|歌回剪輯|歌回剪辑/i.test(rawTitle);
    const prepared = stripNoiseBracketGroups(stripLeadingNoiseTags(normalizeVideoText(rawTitle)));
    // Keep a literal title only when a recognized artist and explicit separator identify
    // the entire field. An appended Subtitle/CC annotation is still noise.
    const subtitleTitle = prepared.match(/^(.+?)\s+-\s+Subtitle\s*$/i);
    let cleaned = stripVideoTitleNoise(prepared, !!subtitleTitle && isKnownArtist(subtitleTitle[1].trim()));
    cleaned = compactSpaces(repairBrackets(cleaned).replace(PUBLISHER_TAIL, '').replace(PROMO_TAIL, ''));
    // 廠牌那段剝掉之後如果什麼都不剩，代表整串就是廠牌名，那就別剝——寧可讓後面的規則
    // 照常處理，也不要把標題清成空字串。
    const withoutPublisherHead = compactSpaces(cleaned.replace(PUBLISHER_HEAD, ''));
    if (withoutPublisherHead) cleaned = withoutPublisherHead;
    // 「(電影「我的少女時代」插曲)」這類影視宣傳括號同理：剝掉後還有東西才剝。
    const withoutPromoParen = compactSpaces(cleaned.replace(PROMO_PAREN, ' '));
    if (withoutPromoParen) cleaned = withoutPromoParen;
    cleaned = cleaned
      .replace(/(?:【\s*】|《\s*》|〈\s*〉|「\s*」|『\s*』)/g, '')
      // 開頭的曲序（01. 晴天、1) 晴天、#3 晴天、01 晴天）才剝；舊版只要開頭是數字就剝，
      // 5566、19、10-FEET、4 Non Blondes 這類歌手名，22、2002、7 rings 這類歌名都被砍掉一截。
      .replace(/^\s*(?:#\s*\d+\s*|\d+\s*[.、．)]\s*|0\d+\s+|[+-]\d+\s+)/i, '')
      .replace(/[（(]\s*[,、+\s-]*[）)]/g, '')
      .replace(/\s*[-+]+\s*(?:歌詞|歌词)?\s*$/i, '')
      .trim();

    let pipeArtist = '';
    let pipeTitle = '';
    // 歌回剪輯也常用「歌名｜原唱｜字幕」；第二段像歌手時先保留，其他 pipe 仍視為宣傳尾註。
    if (cleaned.includes('|')) {
      const parts = cleaned.split('|').map((part) => part.trim()).filter(Boolean);
      const head = parts[0] || '';
      if (parts[1] && !/^cover(?:ed)?\s+by\b/i.test(parts[1]) && looksLikeArtist(parts[1])) {
        pipeTitle = head
          .replace(/^【[^】]+】\s*(?=.)/, '')
          .replace(/^[《〈「『【]\s*|\s*[》〉」』】]$/g, '');
        // 「晴天｜周杰倫 cover by 某某」：by 後面是翻唱者，不是歌手名的一部分。
        pipeArtist = parts[1].replace(/^原唱\s*[:：]\s*/i, '').replace(/\s+cover(?:ed)?\s+by\b.*$/i, '').trim() || parts[1];
      }
      if (head.length >= 2) cleaned = head;
    }

    let artist = pipeArtist;
    let title = pipeTitle;
    let confidence = pipeTitle ? 0.9 : 0.35;
    let reason = pipeTitle ? 'pipe-title-artist' : 'whole-title';

    const highlightTitle = cleaned.match(/^【[^】]+】.*(?:歌回精華|直播精華)\s*-\s*([^|｜]+?)(?:\s*\||$)/i);
    if (highlightTitle) {
      title = highlightTitle[1].trim();
      confidence = 0.78;
      reason = 'stream-highlight-title';
    }

    // 歌回剪輯常把「歌名 / 原唱」整組放在開頭標籤內。
    const descriptorTag = !title && cleaned.match(/^【\s*([^/】]+?)\s*\/\s*([^】(（]+)(?:[（(][^）)]*[）)])?\s*】/);
    if (descriptorTag) {
      title = descriptorTag[1].trim();
      artist = descriptorTag[2].trim();
      confidence = 0.94;
      reason = 'tag-title-artist';
    }

    // 頻道 tag 後才是「歌名 / 原唱」：例如【煦Hiyori】雨愛 / 楊丞琳【中文字幕】。
    // 兩段都不能跨進下一組【】：「【歌枠】初見さん歓迎！【ホロライブ/星街すいせい】」舊版拆成歌手「星街すいせい】」。
    const channelSlash = !title && cleaned.match(/^【[^】]+】\s*([^/【】]+?)\s*\/\s*([^【】]+?)(?=\s*【|$)/);
    if (channelSlash) {
      title = channelSlash[1].trim();
      artist = channelSlash[2].trim();
      confidence = 0.9;
      reason = 'channel-tag-title-artist';
    }

    // 轉載歌詞常為「歌名 - 原唱『歌詞摘錄』」，方向與官方 MV 相反。
    if (!title && isLyricRepost) {
      const lyricDash = cleaned.match(/^(.+?)\s*-\s*([^『「《【]+?)(?=\s*[『「《【]|$)/);
      if (lyricDash) {
        title = lyricDash[1].trim();
        artist = lyricDash[2].trim();
        // 也有不少歌詞頻道照官方順序寫「歌手 - 歌名「歌詞」」：左邊是已知歌手、右邊不是時就對調。
        if (isKnownArtist(title) && !isKnownArtist(artist)) [title, artist] = [artist, title];
        confidence = 0.9;
        reason = 'lyric-repost-title-artist';
      }
    }

    // 新式企劃 MV：「《歌名》歌手 with Orchestra」。
    if (!title) {
      const leadingTitle = cleaned.match(/^\s*[《〈]\s*([^》〉]+?)\s*[》〉]\s*(.*)$/);
      if (leadingTitle) {
        title = leadingTitle[1].trim();
        artist = leadingTitle[2].replace(/^[\s:：-]+/, '').split(/[（(【《〈「『|]/)[0].trim();
        if (!artist) {
          const originalSinger = normalizeVideoText(rawTitle).match(/[|｜]\s*原唱\s*[:：]\s*([^|｜]+)/i);
          if (originalSinger) artist = originalSinger[1].trim();
        }
        confidence = 0.94;
        reason = 'leading-decorated-title';
      }
    }

    // 官方 MV：「歌手《歌名》」或「歌手【歌名】」。第一個裝飾框比後面的影視作品框可信。
    if (!title) {
      // 連字號後面要有空白（跟下面的 dashMatch 一致）：A-Lin、G-Dragon 這種名字本身的連字號不是分隔。
      const promoDash = cleaned.match(/^(.+?)\s*-\s+(.+?)\s+(?:電視劇|电视剧|電影|电影|華劇|华剧)\s*[《【]/i);
      if (promoDash) {
        artist = promoDash[1].trim();
        title = promoDash[2].trim();
        confidence = 0.88;
        reason = 'artist-title-before-promo';
      }
    }

    // 歌ってみた／翻唱的慣例「歌名 / 原唱【翻唱者】」：結尾的【】是翻唱者或頻道署名，不是歌名。
    // 讓下面的斜線規則處理「歌名 / 原唱」，不要被『歌手【歌名】』規則抓成歌手「歌名 / 原唱」。
    if (!title) {
      const slashTail = cleaned.match(/^([^【]+?)\s*【[^】]+】\s*$/);
      if (slashTail && /\s\/|\/\s|[^\x00-\x7F]\/|\/[^\x00-\x7F]/.test(slashTail[1])) cleaned = slashTail[1].trim();
    }

    if (!title) {
      const decorated = cleaned.match(/^(.+?)\s*[《〈【「『]\s*([^》〉】」』]+?)\s*[》〉】」』]/);
      if (decorated && /\s-\s/.test(decorated[1])) {
        // 框前面已經是「歌名 - 歌手」／「歌手 - 歌名」：後面的框是歌詞摘錄或作品名
        // （「晴天 - 周杰倫『從前從前 有個人愛你很久』」「Aimer - 残響散歌『鬼滅の刃』」），不是歌名。
        // 交給下面的連字號規則判斷方向；舊版歌手變成「晴天 - 周杰倫」、歌名變成歌詞摘錄。
        cleaned = decorated[1].trim();
      } else if (decorated) {
        artist = decorated[1].trim();
        title = decorated[2].trim();
        confidence = 0.96;
        reason = 'artist-decorated-title';
      }
    }

    // 「歌手 [歌名]」：五月天、林宥嘉等官方頻道用方括號框歌名（「Mayday五月天 [ 派對動物 Party Animal ]」）。
    // 方括號也常是版本／字幕註記，所以只在：方括號在最後、左邊沒有「 - 」、左邊看起來像歌手、
    // 括號內不是版本或字幕字樣時才採用。
    if (!title) {
      const squareTitle = cleaned.match(/^(.+?)\s*[[［]\s*([^\][［］]+?)\s*[\]］]\s*$/);
      if (squareTitle
        && !/\s-\s/.test(squareTitle[1])
        && (looksLikeArtist(squareTitle[1].trim()) || /^[A-Za-z][A-Za-z .'-]+\s*\p{Script=Han}{2,}$/u.test(squareTitle[1].trim()))
        && !/\b(?:ver(?:sion)?|remix|live|acoustic|cover|inst(?:rumental)?|karaoke|feat|ft|prod|edit|mix|explicit|clean|lyrics?|sub(?:title)?s?|audio|video|mv|pv|full|short|hd|hq|4k|\d{3,4}p|\d+fps)\b|版|現場|现场|伴奏|翻唱|カバー|ライブ|字幕|中字|歌詞|歌词|拼音/i.test(squareTitle[2])) {
        artist = squareTitle[1].trim();
        title = squareTitle[2].trim();
        confidence = 0.86;
        reason = 'artist-square-bracket-title';
      }
    }

    // 「【歌手】歌名」；功能／頻道 tag 已在前面先移除。
    if (!title) {
      const bracketMatch = cleaned.match(/^【([^】]+)】\s*(.+)$/);
      if (bracketMatch && /\s-\s/.test(bracketMatch[2]) && !isKnownArtist(bracketMatch[1].trim())) {
        // 後面已經是「歌手 - 歌名」時，開頭的【】是頻道／分類標籤（【抖音】【熱門】【Hi-Res】【原唱】），
        // 不是歌手：剝掉交給下面的連字號規則。舊版會變成歌手＝抖音、歌名＝「周杰倫 - 晴天」。
        cleaned = bracketMatch[2].trim();
      } else if (bracketMatch) {
        artist = bracketMatch[1].trim();
        title = bracketMatch[2].trim();
        confidence = 0.86;
        reason = 'bracket-artist-title';
      }
    }

    // 「歌名 (cover by 翻唱者)」「歌名 / 原唱 covered by 翻唱者」：by 後面是翻唱者（翻唱流程會把它當 performer、
    // 另外查原唱），前面是歌名——帶「／原唱」或「- 原唱」時只取歌名那段。
    if (!title) {
      const coverBy = cleaned.match(/^(.+?)\s*[(（]?\s*\bcover(?:ed)?\s+by\s+(.+?)\s*[)）]?\s*$/i);
      if (coverBy) {
        // 「残響散歌 - Aimer // covered by …」：by 前面殘留的 // | - 分隔符先拿掉，不然被當成「歌名 / 原唱」的斜線。
        let left = coverBy[1].replace(/[\s/／|｜\-–—]+$/, '').trim();
        const slash = left.match(/^(.+?)\s*\/\s*.+$/);
        const dash = left.match(/^(.+?)\s+-\s+(.+)$/);
        if (slash) left = slash[1].trim();
        else if (dash) left = isKnownArtist(dash[1].trim()) && !isKnownArtist(dash[2].trim()) ? dash[2].trim() : dash[1].trim();
        if (left) {
          title = left;
          artist = coverBy[2].trim();
          confidence = 0.8;
          reason = 'title-cover-by-performer';
        }
      }
    }

    // Title by Artist——但英文歌名本身常常就含有介系詞 by（例如「Troubled By The Moon」），
    // 這時「by」右邊接的是歌名的一部分而不是真正的歌手，必須先確認右邊看起來像歌手名
    // （已知歌手 / feat. 等）才採信，否則整個「歌手 - 歌名 By XXX」都會被這條規則吃掉、
    // 蓋掉後面本來能靠連字號正確辨識的 dashMatch。
    if (!title) {
      const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
      if (byMatch && looksLikeArtist(byMatch[2].trim())) {
        title = byMatch[1].trim();
        artist = byMatch[2].trim();
        confidence = 0.9;
        reason = 'title-by-artist';
      }
    }

    // 斜線在日系官方 MV 中多為「歌名 / 歌手」。
    // 但左半段已經是「歌手 - 歌名」時（THE FIRST TAKE：「LiSA - 紅蓮華 / THE FIRST TAKE」、
    // 「Eve - 廻廻奇譚 / Kaikai Kitan」），斜線後面是節目名或羅馬字歌名，不是歌手：
    // 只留左半段交給下面的連字號規則，否則歌手會變成 THE FIRST TAKE、歌名變成「LiSA - 紅蓮華」。
    if (!title) {
      // 前後都是 1～2 個英數字、直接黏著的斜線是名字的一部分（AC/DC、Tani Yuuki〈W/X/Y〉），不是分隔。
      const slashMatch = cleaned.replace(/(?<![A-Za-z0-9])([A-Za-z0-9]{1,2})\/(?=[A-Za-z0-9]{1,2}(?![A-Za-z0-9]))/g, '$1\u0000')
        .match(/^(.+?)\s*\/\s*(.+)$/)
        ?.map((part) => (typeof part === 'string' ? part.replace(/\u0000/g, '/') : part));
      if (slashMatch && /\S\s+-\s+\S/.test(slashMatch[1])) {
        cleaned = slashMatch[1].trim();
      } else if (slashMatch) {
        title = slashMatch[1].trim();
        artist = slashMatch[2].replace(/\s*:\s*.*$/, '').trim();
        confidence = 0.78;
        reason = 'title-artist-slash';
      }
    }

    // 三段以上的連字號（'如願 - 楊丞琳 - 而我將 愛你所愛的人間'）：上面的規則只切第一個
    // 連字號，等於在猜第一段是歌手還是歌名，猜錯就把「歌手 - 附註」整串當成歌名。
    // 這裡改用唯一的高信度訊號：剛好只有一段整段就是已知歌手，那一段才是歌手，
    // 剩下的第一段是歌名，其餘（宣傳詞、歌詞引言、劇名）丟掉。
    // 刻意用「完全相等」而不是 isKnownArtist() 的寬鬆子字串比對——寬鬆比對會讓好幾段
    // 同時命中，就沒有「唯一」可言了。
    if (!title) {
      const segments = cleaned.split(/\s*-\s+/).map((part) => part.trim()).filter(Boolean);
      if (segments.length >= 3) {
        const hits = segments.filter((part) => KNOWN_ARTISTS.has(artistKey(part)));
        if (hits.length === 1) {
          const index = segments.indexOf(hits[0]);
          artist = hits[0];
          title = index === 0 ? segments[1] : segments[0];
          confidence = 0.86;
          reason = 'multi-dash-known-artist';
        }
      }
    }

    // 其他分隔寫法：1theK 等 K-pop 頻道的「歌手 _ 歌名」、Vaundy 等用全形冒號的「歌手：歌名」。
    // 底線只在前後都有空白、而且沒有連字號時才當分隔；冒號歧義大（Re:Zero、副標），
    // 只有冒號左邊整段就是已知歌手時才拆。
    if (!title && !/\s-\s/.test(cleaned)) {
      if (/\S\s+_\s+\S/.test(cleaned)) {
        cleaned = cleaned.replace(/\s+_\s+/, ' - ');
      } else {
        const colon = cleaned.match(/^([^:：]+?)\s*[:：]\s*(.+)$/);
        if (colon && KNOWN_ARTISTS.has(artistKey(colon[1].trim()))) {
          artist = colon[1].trim();
          title = colon[2].trim();
          confidence = 0.86;
          reason = 'known-artist-colon-title';
        }
      }
    }

    // 連字號方向有歧義：中英並列藝名、feat./with 與已知歌手可提高判斷可信度。
    if (!title) {
      const dashMatch = cleaned.match(/^(.+?)\s*-\s+(.+)$/);
      if (dashMatch) {
        const left = dashMatch[1].trim();
        const right = dashMatch[2].trim();
        if (/歌回|歌枠|singing\s*stream/i.test(left)) {
          title = right;
          artist = '';
          reason = 'stream-label-title';
        } else if (isLyricRepost || (looksLikeArtist(right, { strict: true }) && !looksLikeArtist(left))) {
          title = left;
          artist = right;
          reason = 'title-artist-dash';
        } else if (/[(（\[【]\s*cover\s*[)）\]】]/i.test(left) && !/\bcover\b/i.test(right)) {
          // 「夜に駆ける (Cover) - 翻唱者」：標著 (Cover) 的那邊是歌名，另一邊是翻唱者（同 covered by 的處理）。
          title = left.replace(/\s*[(（\[【]\s*cover\s*[)）\]】]\s*/gi, ' ').trim();
          artist = right;
          reason = 'title-cover-performer-dash';
        } else {
          artist = left;
          title = right;
          reason = 'artist-title-dash';
        }
        confidence = looksLikeArtist(artist) ? 0.86 : 0.68;
      }
    }

    // K-pop 官方 MV 常見「歌手 (韓文名) '歌名' Official MV」：沒有連字號，歌名用引號包住。
    // 只認前面有空白、裡面至少兩個字、後面是空白／括號／結尾的那一組，避免 Rock 'n' Roll、Guns N' Roses。
    if (!title) {
      const quotedTitle = cleaned.match(/^(.+?)\s+(?:‘([^‘’]{2,})’|“([^“”]{2,})”|'([^'\s][^']*[^'\s])'|"([^"\s][^"]*[^"\s])")(?=\s|$|[(\[（【])/);
      if (quotedTitle) {
        artist = quotedTitle[1].trim();
        title = (quotedTitle[2] || quotedTitle[3] || quotedTitle[4] || quotedTitle[5] || '').trim();
        confidence = 0.82;
        reason = 'artist-quoted-title';
      }
    }

    if (!title) {
      // 少數官方頻道省略所有分隔符：「蕭煌奇 只能勇敢」。僅在命中完整歌手名時拆分。
      // 名字後面必須接空白或明確的連接符號才算邊界完整（避免「周杰倫」誤吃到「周杰倫粉絲團」——
      // 純 CJK 連著寫、沒有任何空白或符號時仍然不算）。& + _ - 涵蓋「歌手A&歌手B_歌名」
      // 這種老歌 KTV/MTV 上傳常見的無空白對唱標題（2026-09-08 對照實際曲庫補齊）。
      const CONNECTOR_RE = /^[\s&＆+_\-－]+/;
      const matchBoundaryPrefix = (text) => {
        const m = matchLeadingKnownArtist(text);
        return m && CONNECTOR_RE.test(text.slice(m.length)) ? m : null;
      };
      const knownPrefix = matchBoundaryPrefix(cleaned);
      if (knownPrefix) {
        const artists = [cleaned.slice(0, knownPrefix.length).trim()];
        // 連接符（& + _ -）只是邊界標記，不屬於下一段的一部分，剝掉才能繼續比對下一位歌手。
        let remainder = cleaned.slice(knownPrefix.length).replace(CONNECTOR_RE, '');
        // 無分隔符的多人伴奏：「周杰倫 張惠妹 不該」。連續剝離已知歌手，最後才是歌名。
        while (remainder) {
          const next = matchBoundaryPrefix(remainder);
          if (!next) break;
          artists.push(remainder.slice(0, next.length).trim());
          remainder = remainder.slice(next.length).replace(CONNECTOR_RE, '');
        }
        // K-pop 慣例「BTS (방탄소년단) Dynamite」：緊接在歌手後面、括號裡是韓／日／中文的別名，
        // 屬於歌手而不是歌名（舊版歌名變成「(방탄소년단) Dynamite」，歌詞也搜不到）。
        const alias = remainder.match(/^[(（]([^()（）]*[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af][^()（）]*)[)）]\s+(?=\S)/);
        if (alias) {
          artists[artists.length - 1] += ` (${alias[1].trim()})`;
          remainder = remainder.slice(alias[0].length);
        }
        artist = artists.join(' & ');
        title = remainder;
        confidence = 0.84;
        reason = 'known-artist-prefix';
      } else {
        // 反過來「歌名 歌手」（伴奏、翻唱上傳常見：「晴天 伴奏 周杰倫」剝掉伴奏後剩「晴天 周杰倫」）：
        // 空白後面整段剛好是已知歌手才拆。不拆的話後面的空白清理會把它黏成歌名「晴天周杰倫」。
        const words = cleaned.split(/\s+/).filter(Boolean);
        let split = -1;
        for (let i = 1; i < words.length && split < 0; i += 1) {
          if (KNOWN_ARTISTS.has(artistKey(words.slice(i).join(' ')))) split = i;
        }
        // 中英並列的歌手（「周杰倫 Jay Chou」）：前一段也是已知歌手就一起算進歌手。
        while (split > 1 && KNOWN_ARTISTS.has(artistKey(words[split - 1]))) split -= 1;
        if (split > 0) {
          // 「千本桜 feat. 初音ミク」：客串標記屬於歌手那一段，不留在歌名尾巴。
          title = words.slice(0, split).join(' ').replace(/\s+(?:feat\.?|ft\.?|featuring|with|by|×|x)$/i, '');
          artist = words.slice(split).join(' ');
          confidence = 0.8;
          reason = 'known-artist-suffix';
        } else {
          // 沒空白的「晴天-周杰倫」：連字號後面整段剛好是已知歌手才拆（「周杰倫-晴天」上面的前綴規則已經會拆）。
          let hyphenSplit = null;
          for (let i = cleaned.indexOf('-'); i > 0 && !hyphenSplit; i = cleaned.indexOf('-', i + 1)) {
            const right = cleaned.slice(i + 1).trim();
            if (right && KNOWN_ARTISTS.has(artistKey(right))) hyphenSplit = [cleaned.slice(0, i).trim(), right];
          }
          if (hyphenSplit && hyphenSplit[0]) {
            [title, artist] = hyphenSplit;
            confidence = 0.8;
            reason = 'title-known-artist-hyphen';
          } else {
            title = cleaned;
          }
        }
      }
    }

    title = cleanIdentityPart(title.replace(/\[.*?\]/g, '').replace(/【.*?】/g, ''), 'title');
    artist = cleanIdentityPart(artist.replace(/\[.*?\]/g, '').replace(/【.*?】/g, ''), 'artist');

    // 「歌名 with 合作歌手」：只在 with 後面接的是中文名字、或是已知歌手時才拆。
    // 舊版只要歌名裡有 with 就拆，Stay With Me 變成歌名 Stay、歌手 Sam Smith with Me。
    const collaborator = title.match(/^(.+?)\s+with(?:\s+|(?=\p{Script=Han}))(.+)$/iu);
    if (collaborator && artist && (/^\p{Script=Han}/u.test(collaborator[2].trim()) || isKnownArtist(collaborator[2].trim()))) {
      title = collaborator[1].trim();
      artist = `${artist} with ${collaborator[2].trim()}`;
    }

    if (artist && title && isKnownArtist(title) && !isKnownArtist(artist)) {
      const swap = artist; artist = title; title = swap;
    }

    // 括號內若是版本名稱需保留；只有明確的影視／動畫說明才移除。
    const stripped = title.replace(/\s*[（(](?:電影|电影|電視劇|电视剧|動畫|动画|日劇|日剧|韓劇|韩剧)[^（）()]*[)）]\s*$/i, '').trim();
    if (stripped.length >= 2) title = stripped;

    return { artist, title, confidence, reason };
  }

  static parseFilename(filename) {
    const nameWithoutExt = path.basename(filename, path.extname(filename));
    return this.parseVideoTitle(nameWithoutExt);
  }
}

module.exports = AudioProcessor;
