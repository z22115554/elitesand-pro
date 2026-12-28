'use strict';

/**
 * 播放模式（Phase 1）：一個帶歌詞輸出的播放器，跟直播模式分開。
 *
 * ── 架構（為什麼這樣做）──────────────────────────────────────────────────────
 * 播放模式有「自己的」佇列、目前歌曲、播放狀態，放在這個物件裡，跟 playState（直播的播放清單、
 * 目前歌曲、已唱歌單、session）完全分開。這裡的程式只「讀」直播狀態（歌曲庫的歌詞與偏移、黑名單），
 * 唯一會寫直播資料的是使用者明確按下的「加進歌曲庫」。
 *
 * OBS 頁面（/display、/setlist，以及面板內的預覽）都是唯讀連線，收的是 access:read-only 房間。
 * 播放模式開著時，app-state 對唯讀房間送出的狀態改由這裡「投影」：目前歌曲＝播放模式的歌、
 * 歌單頁只剩「正在播放」那格（已唱／接下來是直播資料，不在播放模式裡顯示成好像正在進行）。
 * 控制端（面板、手機遙控）收到的直播狀態完全不變，所以切回直播時一切原封不動。
 *
 * 面板播放器送 player:* 事件；這裡把對應的 play:track／lyrics:sync／offset:update… 只送給唯讀房間，
 * OBS 照舊用同一套事件畫歌詞，使用者的 OBS 不必改任何設定。
 * ────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isDeepStrictEqual } = require('node:util');
const { createJsonStore } = require('./json-store');
const { createPlayerQueue } = require('./player-mode-queue');
const { createPlayerCache, lyricLevelOf } = require('./player-mode-cache');
const { parseOffset } = require('./lrc-parser');
const { findNeverPlayMatch, withVideoRule } = require('./player-mode-blacklist');
const sources = require('./player-mode-sources');
const { createLogger } = require('../utils/logger');
const { CONTROL_ROOM, READ_ONLY_ROOM } = require('../utils/socket-broadcast');
const { lrcDefaultOffset, sanitizeParsedLyrics, MAX_OFFSET_MS, MAX_LYRICS_LENGTH } = require('../utils/track-schema');
const { parseYouTubeUrl, isRadioMixId } = require('../utils/youtube-url');
const { isJapaneseSong } = require('../utils/japanese-song');

const log = createLogger('PlayerMode');
const MODES = Object.freeze(['live', 'player']);
// 播放模式收觀眾點歌的方式：off＝不收（照既有「暫停點歌」回覆／退款）、review＝我來決定、auto＝直接插歌。
const REQUEST_MODES = Object.freeze(['off', 'review', 'auto']);
const DEFAULT_REQUEST_MODE = 'review';
const MAX_PLAYLISTS = 50;
const MAX_PLAYLIST_ENTRIES = 300;
const MAX_MEMORY_ENTRIES = 3000;
const MAX_TITLE = 300;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const SAVE_DEBOUNCE_MS = 400;
// 佇列底部的推薦歌曲：YouTube Music 的自動合輯（RDAMVM＋影片 id），匿名讀，每個種子記 30 分鐘（只在記憶體）。
const RECOMMEND_FETCH_COUNT = 25;
const MAX_RECOMMENDATIONS = 10;
const RECOMMEND_TTL_MS = 30 * 60 * 1000;
const RECOMMEND_RETRY_MS = 2 * 60 * 1000;   // 讀失敗的種子隔一陣子才再試（不要每次廣播都打網路）
const RECOMMEND_DELAY_MS = 1500;            // 佇列最後一首換了，停一下再抓（連續加歌只抓最後那次）
const RECOMMEND_TIMEOUT_MS = 10000;         // 播完要接推薦、但還沒抓過：最多等這麼久
const MAX_RECOMMEND_SEEDS = 50;
const MAX_FAILED_KEYS = 500;

function clip(value, max = MAX_TITLE) {
  return Array.from(String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim()).slice(0, max).join('');
}

/** 面板／API 送進來的一首歌，整理成佇列項目（只留需要的欄位）。 */
function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const key = String(raw.key || '');
  if (key.startsWith('yt:')) {
    const videoId = key.slice(3);
    if (!VIDEO_ID_RE.test(videoId)) return null;
    return {
      key,
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: clip(raw.title) || videoId,
      artist: clip(raw.artist || raw.channel, 200),
      channel: clip(raw.channel, 200),
      ...(raw.originalTitle ? { originalTitle: clip(raw.originalTitle) } : {}),
      ...(raw.channelId ? { channelId: clip(raw.channelId, 64) } : {}),
      duration: Number.isFinite(Number(raw.duration)) ? Math.max(0, Math.round(Number(raw.duration))) : 0,
      ...(typeof raw.cover === 'string' && /^https:\/\//.test(raw.cover) ? { cover: raw.cover.slice(0, 500) } : {}),
      source: 'youtube',
    };
  }
  if (key.startsWith('lib:')) {
    const libraryId = key.slice(4);
    if (!libraryId || libraryId.length > 200) return null;
    return {
      key, libraryId, title: clip(raw.title) || libraryId, artist: clip(raw.artist, 200), duration: Number(raw.duration) || 0,
      ...(typeof raw.cover === 'string' && /^https:\/\//.test(raw.cover) ? { cover: raw.cover.slice(0, 500) } : {}),
      source: 'library',
    };
  }
  return null;
}

function itemFromVideoId(videoId, extra = {}) {
  return normalizeItem({ key: `yt:${videoId}`, ...extra });
}

function createPlayerMode({
  io,
  ctx,
  dataDir,
  cacheDir = path.join(dataDir, 'player-cache'),
  downloadsDir,
  libraryStore = require('./library-store'),
  getAudioProcessor = () => require('./audio-processor'),
  getLyricsEngine = () => require('./lyrics-engine').LyricsEngine,
  getRomanizer = () => require('./romanizer'),
  saveRequestSettings = null,
  now = () => Date.now(),
  random = Math.random,
  saveDebounceMs = SAVE_DEBOUNCE_MS,
  recommendDelayMs = RECOMMEND_DELAY_MS,
  recommendTimeoutMs = RECOMMEND_TIMEOUT_MS,
} = {}) {
  if (!io || !ctx || !dataDir) throw new Error('createPlayerMode 需要 io、ctx、dataDir');
  const queue = createPlayerQueue({ random, now, isStillBlacklisted: (item) => !!neverPlayMatch(item) });
  const cache = createPlayerCache({ dir: cacheDir, now });
  const store = createJsonStore({
    file: path.join(dataDir, 'player-mode.json'),
    label: '播放模式',
    defaultValue: () => ({}),
    validate: (document) => !!document && typeof document === 'object',
    logger: log,
  });

  let mode = 'live';
  let outputSocketId = null; // In-memory only; one connected renderer produces sound.
  let requestMode = DEFAULT_REQUEST_MODE;
  let playlists = [];          // [{ id, url, title, count, entries, updatedAt }]
  const playlistAddsInFlight = new Map(); // YouTube 播放清單 id → 共用這次讀取與儲存
  const memory = new Map();    // key -> { offsetMs?, lyrics?: { lyrics, lyricsType, source } }
  const playback = {
    isPlaying: false,
    started: false,       // 這首已經真的開始播放（OBS 拿到歌詞）
    wantPlay: false,      // 音檔好了就自動開始（使用者按了播放／自動接歌）
    currentTime: 0,
    duration: 0,
    lastUpdateAt: now(),
  };
  const chosenFileOffsets = new WeakMap(); // 以這次選用的歌詞物件為準，只讀一次原始標頭，不寫入偏移記憶。
  let parsedCache = new Map(); // key -> parsedLyrics（記憶裡的手動歌詞只存原文，用到才解析）
  let libraryRomanized = null;  // { id, original, lines }：只保留一份歌曲庫歌詞和補好的拼音，不寫回歌曲庫
  const lyricsPending = new WeakSet(); // 找詞屬於某次下載，不屬於可重用的影片 id。
  const accountPlaylistCache = new Map(); // 帳號歌單 id -> { title, entries }（只在記憶體）
  let saveTimer = null;
  // 推薦歌曲（只在記憶體）：種子影片 id -> { at, items, error }；同一個種子同時只抓一次。
  let autoplay = true;          // 佇列播完自動接推薦的歌（存檔）
  const recCache = new Map();
  const recInflight = new Map();
  let recTimer = null;
  let recTimerFor = null;
  const failedKeys = new Set(); // 下載／播放失敗過的歌：不再推薦（佇列的標記在換清單時會清掉，這裡另外記）
  let playGen = 0;              // 使用者每次操作播放／佇列就加一：等推薦期間有人動過，就不自動接
  let pendingContinue = null;

  // ═══════════════════════ 持久化 ═══════════════════════

  function load() {
    const saved = store.load() || {};
    mode = MODES.includes(saved.mode) ? saved.mode : 'live';
    requestMode = REQUEST_MODES.includes(saved.requestMode) ? saved.requestMode : DEFAULT_REQUEST_MODE;
    autoplay = saved.autoplay !== false;
    playlists = Array.isArray(saved.playlists) ? saved.playlists.map(sanitizePlaylist).filter(Boolean).slice(0, MAX_PLAYLISTS) : [];
    memory.clear();
    if (saved.memory && typeof saved.memory === 'object') {
      for (const [key, value] of Object.entries(saved.memory).slice(0, MAX_MEMORY_ENTRIES)) {
        const clean = sanitizeMemory(value);
        if (clean) memory.set(key, clean);
      }
    }
    if (saved.queue) queue.restore(saved.queue);
    try { cache.load(); } catch (error) { log.warn(`播放暫存載入失敗：${error.message}`); }
    if (mode === 'player') attachProjection();
  }

  function snapshotForDisk() {
    return {
      mode,
      requestMode,
      autoplay,
      playlists,
      memory: Object.fromEntries(memory),
      queue: queue.snapshot(),
    };
  }

  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    return store.save(snapshotForDisk());
  }

  // Clean shutdown should write only changes still waiting on the debounce.
  function flushPendingSave() {
    return saveTimer ? saveNow() : true;
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; store.save(snapshotForDisk()); }, saveDebounceMs);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
  }

  /**
   * 還沒下載的清單項目：用匯入時同一套「影片標題 → 歌名／歌手」規則整理顯示用的歌名與歌手，
   * 清單一到就讀起來像「歌名／歌手」，而不是「X - Y」「X Official」。身分仍然是影片 id（key）；
   * 原始影片標題留在 originalTitle，黑名單的標題關鍵字照樣比得到。已整理過的（有 originalTitle）不再動。
   */
  function withDisplayIdentity(item) {
    if (!item || item.originalTitle || !item.videoId) return item;
    let resolve = null;
    try {
      const processor = getAudioProcessor();
      if (processor && typeof processor.resolveTrackIdentity === 'function') resolve = processor.resolveTrackIdentity.bind(processor);
    } catch (_) { resolve = null; }
    if (!resolve) return item;
    const rawTitle = item.title;
    let identity = null;
    try { identity = resolve({ title: rawTitle, channel: item.channel, uploader: item.channel }); } catch (_) { identity = null; }
    const title = clip(identity?.title);
    if (!title || title === item.videoId) return item;
    return { ...item, title, artist: clip(identity.artist, 200) || item.artist, originalTitle: rawTitle };
  }

  function sanitizePlaylist(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' && /^[a-z0-9-]{4,40}$/.test(raw.id) ? raw.id : null;
    const parsed = parseYouTubeUrl(String(raw.url || ''));
    if (!id || !parsed?.playlistId) return null;
    const entries = (Array.isArray(raw.entries) ? raw.entries : [])
      .map((entry) => withDisplayIdentity(itemFromVideoId(String(entry?.videoId || entry?.id || ''), entry)))
      .filter(Boolean)
      .slice(0, MAX_PLAYLIST_ENTRIES);
    return {
      id,
      url: parsed.url,
      playlistId: parsed.playlistId,
      title: clip(raw.title) || parsed.playlistId,
      count: entries.length,
      entries,
      updatedAt: Number(raw.updatedAt) || 0,
    };
  }

  function sanitizeMemory(value) {
    if (!value || typeof value !== 'object') return null;
    const out = {};
    if (Number.isFinite(value.offsetMs)) out.offsetMs = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(value.offsetMs)));
    if (value.lyrics && typeof value.lyrics.lyrics === 'string' && value.lyrics.lyrics.length <= MAX_LYRICS_LENGTH) {
      out.lyrics = {
        lyrics: value.lyrics.lyrics,
        lyricsType: typeof value.lyrics.lyricsType === 'string' ? value.lyrics.lyricsType.slice(0, 12) : 'lrc',
        source: typeof value.lyrics.source === 'string' ? value.lyrics.source.slice(0, 40) : 'manual',
      };
    }
    return Object.keys(out).length ? out : null;
  }

  function rememberFor(key) {
    if (!memory.has(key)) {
      if (memory.size >= MAX_MEMORY_ENTRIES) {
        const oldest = memory.keys().next().value;
        memory.delete(oldest);
        parsedCache.delete(oldest);
      }
      memory.set(key, {});
    }
    return memory.get(key);
  }

  // ═══════════════════════ 歌曲資料 ═══════════════════════

  function displayIdOf(item) { return item ? (item.videoId || item.libraryId || item.key) : null; }

  function parseLyrics(text, type) {
    try { return sanitizeParsedLyrics(getLyricsEngine().parseByType(text, type)) || []; } catch (_) { return []; }
  }

  /** 這首現在用哪一份歌詞：播放模式手動選的 > 歌曲庫／暫存裡的。 */
  function lyricsFor(item) {
    const chosen = memory.get(item.key)?.lyrics;
    if (chosen) {
      if (!parsedCache.has(item.key)) parsedCache.set(item.key, parseLyrics(chosen.lyrics, chosen.lyricsType));
      if (!chosenFileOffsets.has(chosen)) {
        chosenFileOffsets.set(chosen, chosen.lyricsType === 'lrc' ? parseOffset(chosen.lyrics, null) : null);
      }
      return {
        lyrics: chosen.lyrics, lyricsType: chosen.lyricsType, parsedLyrics: parsedCache.get(item.key),
        lyricsSource: chosen.source, lrcOffset: chosenFileOffsets.get(chosen), manual: true,
      };
    }
    if (item.videoId && cache.has(item.videoId) && !item.libraryId) {
      const stored = cache.readLyrics(item.videoId) || {};
      return { lyrics: stored.lyrics || null, lyricsType: stored.lyricsType || null, parsedLyrics: stored.parsedLyrics || null, lyricsSource: stored.lyricsSource || null, lrcOffset: cache.get(item.videoId)?.meta?.lrcOffset, manual: false };
    }
    if (item.libraryId) {
      const entry = libraryStore.getEntry(item.libraryId);
      if (!entry) return null;
      // 直播那邊手動選過的歌詞（只讀，不改）。
      const liveManual = ctx.manualLyricsCache?.get?.(item.libraryId);
      const source = liveManual || entry;
      // 同一句在不同來源可能有不同字軌或手改諧音。只用產生這份拼音時的原始資料比對。
      const readings = libraryRomanized?.id === item.libraryId && isDeepStrictEqual(libraryRomanized.original, source.parsedLyrics) ? libraryRomanized.lines : null;
      return { lyrics: source.lyrics || null, lyricsType: source.lyricsType || null, parsedLyrics: readings || source.parsedLyrics || null, lyricsSource: liveManual ? liveManual.source : entry.lyricsSource, lrcOffset: entry.lrcOffset, manual: false };
    }
    return null;
  }

  function offsetFor(item, lyrics = lyricsFor(item)) {
    const remembered = memory.get(item.key)?.offsetMs;
    if (Number.isFinite(remembered)) return remembered;
    // 新選歌詞有明確標頭時（含 0）用它自己的時鐘，沒有標頭才沿用原本的預設。
    if (lyrics?.manual && Number.isFinite(lyrics.lrcOffset)) return lrcDefaultOffset(lyrics);
    // 歌曲庫的歌：沿用直播那邊調好的偏移當起點（只讀）。
    if (item.libraryId && ctx.trackOffsets?.has?.(item.libraryId)) return ctx.trackOffsets.get(item.libraryId);
    return lrcDefaultOffset(lyrics || {});
  }

  // 封面、影片識別與檔名只用中繼資料，不必從磁碟展開完整歌詞。
  function libraryMetadata(id) {
    return typeof libraryStore.peekEntry === 'function' ? libraryStore.peekEntry(id) : libraryStore.getEntry(id);
  }

  function libraryAudio(item) {
    const entry = item.libraryId ? libraryMetadata(item.libraryId) : null;
    return entry && entry.filename && libraryStore.audioExists(entry.filename) ? entry : null;
  }

  function isReady(item) {
    if (!item) return false;
    if (item.libraryId) return !!libraryAudio(item);
    return cache.has(item.videoId);
  }

  /** 比對黑名單要用的資料：清單上的、暫存裡下載時拿到的都算。 */
  function metadataFor(item) {
    const cached = item.videoId ? cache.get(item.videoId)?.meta : null;
    const lib = item.libraryId ? libraryMetadata(item.libraryId) : null;
    const videoId = item.videoId || lib?.videoId || (lib ? libraryStore.deriveYouTubeVideoId?.(lib) : '') || '';
    return {
      videoId,
      title: cached?.title || lib?.title || item.title,
      originalTitle: cached?.originalTitle || lib?.originalName || item.originalTitle || item.title,
      artist: cached?.artist || lib?.artist || item.artist,
      channel: cached?.channel || lib?.uploader || item.channel,
      uploader: cached?.uploader || lib?.uploader || '',
      channelId: cached?.channelId || item.channelId || '',
    };
  }

  function neverPlayMatch(item, options) {
    if (!item) return null;
    return findNeverPlayMatch(ctx.playState.twitchRequestSettings, metadataFor(item), now(), options);
  }

  function checkAndMarkBlocked(item) {
    const block = neverPlayMatch(item, { includeExpiry: true });
    if (block) queue.markBlocked(item.key, block.reason, block.expiresAt);
    return block;
  }

  function statusOf(item) {
    if (!item) return { status: 'waiting' };
    const block = neverPlayMatch(item);
    if (block) return { status: 'blocked', reason: block.reason };
    const mark = queue.mark(item.key);
    if (mark?.status === 'failed') return { status: 'failed', reason: mark.reason };
    const ready = isReady(item);
    const info = { status: ready ? 'ready' : 'waiting' };
    if (ready) {
      const chosen = memory.get(item.key)?.lyrics;
      if (!chosen && item.libraryId && typeof libraryStore.readLyricLevel === 'function') {
        const manual = ctx.manualLyricsCache?.get?.(item.libraryId);
        info.lyricLevel = manual ? lyricLevelOf(manual) : libraryStore.readLyricLevel(item.libraryId, lyricLevelOf);
      } else {
        info.lyricLevel = item.videoId && !item.libraryId && !chosen
          ? cache.readLyricLevel(item.videoId)
          : lyricLevelOf(lyricsFor(item));
      }
    }
    if (ready && item.videoId && lyricsPending.has(cache.get(item.videoId))) info.lyricsPending = true;
    return info;
  }

  function publicItem(item) {
    if (!item) return null;
    const meta = item.videoId ? cache.get(item.videoId)?.meta : null;
    return {
      key: item.key,
      title: meta?.title || item.title,
      artist: meta?.artist || item.artist || '',
      duration: meta?.duration || item.duration || 0,
      // 封面只給本機的（播放暫存裡的縮圖、歌曲庫自己的封面檔）：面板不為了封面去網路上抓圖。
      ...(localCoverUrl(item) ? { cover: localCoverUrl(item) } : {}),
      ...(item.url ? { url: item.url } : {}),
      source: item.source,
      ...(requestedByOf(item) ? { requestedBy: requestedByOf(item) } : {}),
      canBlacklist: !!metadataFor(item).videoId,
      ...statusOf(item),
    };
  }

  /** 這首在本機的封面網址：暫存裡有縮圖就給受保護的本機路由；歌曲庫的歌只給它本機的封面檔。 */
  function localCoverUrl(item) {
    if (!item) return null;
    if (item.videoId && !item.libraryId) {
      const entry = cache.get(item.videoId);
      return entry?.thumb ? `/api/player/cover/${encodeURIComponent(item.key)}?v=${entry.thumbBytes || 0}` : null;
    }
    if (item.libraryId) {
      const cover = libraryMetadata(item.libraryId)?.cover;
      return typeof cover === 'string' && /^\/api\/cover\/[^/?#]+$/.test(cover) ? cover : null;
    }
    return null;
  }

  /** 封面路由用：這首在暫存裡的縮圖檔（沒有回 null）。 */
  function coverPathFor(key) {
    const item = queue.items().find((it) => it.key === key) || normalizeItem({ key });
    if (!item || !item.videoId || item.libraryId) return null;
    return cache.thumbPath(item.videoId);
  }

  /** 我的歌單的封面：第一首已經在暫存裡、有縮圖的歌。 */
  function playlistCover(playlist) {
    for (const entry of playlist.entries || []) {
      const cover = localCoverUrl(entry);
      if (cover) return cover;
    }
    return null;
  }

  /** 觀眾點的歌：顯示「誰點的、從哪裡點」（存檔讀回來的也重新整理一次，只留名字與來源）。 */
  function requestedByOf(item) {
    const request = item?.request;
    if (!request || typeof request !== 'object') return null;
    const name = clip(request.name, 60);
    if (!name) return null;
    return { name, source: request.source === 'channel-points' ? 'channel-points' : 'chat' };
  }

  // ═══════════════════════ 廣播 ═══════════════════════

  function toControl(event, payload) {
    if (typeof io.to === 'function') io.to(CONTROL_ROOM).emit(event, payload);
    else io.emit(event, payload);
  }
  function toReadOnly(event, payload) {
    // 測試用的假 io 沒有 rooms：那時不送（不能誤送給控制端，讓面板以為直播在換歌）。
    if (typeof io.to === 'function') io.to(READ_ONLY_ROOM).emit(event, payload);
  }

  function panelState() {
    const current = queue.current();
    const upNext = queue.upNext();
    return {
      mode,
      queue: {
        items: queue.items().map(publicItem),
        currentKey: current ? current.key : null,
        upNextKey: upNext && (!current || upNext.key !== current.key) ? upNext.key : null,
        shuffle: queue.shuffle(),
        repeat: queue.repeat(),
      },
      playback: {
        isPlaying: playback.isPlaying,
        started: playback.started,
        wantPlay: playback.wantPlay,
        currentTime: playback.currentTime,
        outputSocketId,
      },
      playlists: playlists.map((pl) => ({ id: pl.id, title: pl.title, count: pl.count, url: pl.url, updatedAt: pl.updatedAt, ...(playlistCover(pl) ? { cover: playlistCover(pl) } : {}) })),
      libraryCount: (() => { try { return libraryStore.getLibraryCount?.() ?? libraryStore.getLibrary().length; } catch (_) { return 0; } })(),
      cache: cache.usage(),
      account: accountPanelStatus(),
      requestMode,
      autoplay,
      recommendations: recommendationsPanel(),
    };
  }

  /** 登入狀態（只有狀態、帳號歌單的標題與本機封面網址，沒有任何 cookie）；沒接登入時只說「不可用」。 */
  function accountPanelStatus() {
    try {
      const status = ctx.playerAccount?.publicStatus?.();
      if (status) return { available: status.signedIn === true, ...status };
    } catch (_) { /* 退回不可用 */ }
    return { available: false };
  }

  function nowPayload() {
    const item = queue.current();
    if (!item) return null;
    const lyrics = isReady(item) ? lyricsFor(item) : null;
    return {
      ...publicItem(item),
      ready: isReady(item),
      offsetMs: offsetFor(item, lyrics),
      lyricLevel: lyricLevelOf(lyrics),
      ...(item.videoId && lyricsPending.has(cache.get(item.videoId)) ? { lyricsPending: true } : {}),
      manualLyrics: !!lyrics?.manual,
      lyricsSource: lyrics?.lyricsSource || null,
      lyricsType: lyrics?.lyricsType || null,
      parsedLyrics: lyrics?.parsedLyrics || null,
      audioUrl: isReady(item) ? `/api/player/audio/${encodeURIComponent(item.key)}` : null,
    };
  }

  function emitState() { syncRecommendations(); toControl('player:state', panelState()); }
  ctx.onPlayerAccountChange = () => emitState();
  function emitNow() { toControl('player:now', nowPayload()); }
  function notice(kind, item, reason = '') {
    toControl('player:notice', { kind, key: item?.key || null, title: item ? publicItem(item).title : '', reason: String(reason || '') });
  }

  /** OBS 要的歌曲資料：歌詞＋偏移；不含檔案位置與來源網址。 */
  function displayTrack(item, { autoplay = true } = {}) {
    const lyrics = lyricsFor(item) || {};
    const pub = publicItem(item);
    return {
      id: displayIdOf(item),
      title: pub.title,
      artist: pub.artist,
      duration: pub.duration,
      lyrics: lyrics.lyrics || null,
      lyricsType: lyrics.lyricsType || null,
      parsedLyrics: lyrics.parsedLyrics || null,
      hasLyrics: lyricLevelOf(lyrics) !== 'none',
      offset: offsetFor(item, lyrics),
      pitchShift: 0,
      playbackRate: 1,
      volume: null,
      lyricTemplate: null,
      jizuraSalt: 0,
      manualLyrics: false,
      autoplay,
    };
  }

  function projectedSetlist(base, parsedLyrics) {
    const item = queue.current();
    const current = item && playback.started
      ? { id: displayIdOf(item), title: publicItem(item).title, artist: publicItem(item).artist, playing: playback.isPlaying }
      : null;
    if (current && isJapaneseSong(parsedLyrics === undefined ? lyricsFor(item)?.parsedLyrics : parsedLyrics)) current.ja = true;
    const songKey = current && ctx.getSetlistSongKey?.(item.libraryId, 0);
    if (songKey) current.songKey = songKey;
    return {
      ...base,
      songs: [],
      current,
      currentTrackStarted: playback.started,
      upcoming: [],
    };
  }

  function projectedState(base) {
    const item = queue.current();
    const started = !!item && playback.started;
    const age = now() - playback.lastUpdateAt;
    const currentTrack = started ? displayTrack(item, { autoplay: playback.isPlaying }) : null;
    return {
      ...base,
      currentTrack,
      isPlaying: started && playback.isPlaying,
      currentTrackStarted: started,
      currentTime: started ? playback.currentTime : 0,
      playedEntryIds: [],
      lastPlayedEntryId: null,
      playlist: [],
      currentOffset: started ? offsetFor(item) : 0,
      pitchShift: 0,
      playbackRate: 1,
      playbackAgeMs: Number.isFinite(age) && age >= 0 && age <= 30000 ? age : 0,
      session: projectedSetlist(base.session || {}, currentTrack?.parsedLyrics),
    };
  }

  const projection = Object.freeze({ state: projectedState, setlist: projectedSetlist });
  function attachProjection() { ctx.setReadOnlyProjection?.(projection); }
  function detachProjection() { ctx.setReadOnlyProjection?.(null); }

  function emitDisplayState() {
    if (mode !== 'player') return;
    const base = ctx.getReadOnlyState ? ctx.getReadOnlyState() : null;
    if (base) toReadOnly('state:sync', base);
    ctx.emitReadOnlySetlist?.();
  }

  // ═══════════════════════ 模式切換 ═══════════════════════

  function setMode(next) {
    if (!MODES.includes(next)) return { ok: false, code: 'INVALID_MODE' };
    if (next === mode) return { ok: true, mode };
    playGen += 1;
    const { playState } = ctx;
    if (next === 'player') {
      // 直播正在播：先停下來（只改「是否在播」，目前歌曲、已唱、清單都不動）。
      if (playState.isPlaying) {
        playState.isPlaying = false;
        ctx.onChristmasPlaybackChange?.();
        playState.lastStateUpdateTimestamp = now();
        toControl('play:toggle', { playing: false, _originSocketId: null, _originClientType: 'player-mode' });
        ctx.overlayShow?.setSongState?.(false, 'pause');
        ctx.persistState?.();
      }
      mode = 'player';
      attachProjection();
      toReadOnly('play:stop', { reason: 'player-mode' });
      emitDisplayState();
      toReadOnly('speed:update', 1);
    } else {
      // 播放模式的歌停掉（面板收到 player:state 也會停音訊），OBS 換回直播那首（待命、不播）。
      playback.isPlaying = false;
      playback.wantPlay = false;
      playback.started = false;
      playback.currentTime = 0;
      mode = 'live';
      outputSocketId = null;
      detachProjection();
      toReadOnly('play:stop', { reason: 'live-mode' });
      ctx.broadcastState?.();
      ctx.emitSetlist?.();
      toReadOnly('speed:update', Number.isFinite(playState.playbackRate) ? playState.playbackRate : 1);
    }
    saveNow();
    toControl('player:mode', { mode });
    emitState();
    emitNow();
    try { ctx.playerRequests?.broadcast?.(); } catch (_) { /* 待確認區之後同步也行 */ }
    log.info(`切換到${mode === 'player' ? '播放' : '直播'}模式`);
    return { ok: true, mode };
  }

  // ═══════════════════════ 推薦歌曲（佇列底部；播完自動接） ═══════════════════════
  //
  // 種子＝佇列最後一首（有 YouTube 影片 id 的；歌曲庫的歌看它原本的影片 id）。只在播放模式時抓：
  // 直播模式絕不因為這裡打網路。種子換了停一下再抓；佇列有變只重新過濾，不重抓。
  // 讀取一律匿名（不帶帳號 cookie），失敗安靜地記下來，面板只顯示「暫時沒有推薦的歌」。

  function recommendationSeed() {
    const items = queue.items();
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      const videoId = item.videoId || (item.libraryId ? metadataFor(item).videoId : '');
      if (videoId && VIDEO_ID_RE.test(videoId)) return { key: item.key, videoId };
    }
    return null;
  }

  function recFresh(entry) {
    if (!entry) return false;
    return now() - entry.at < (entry.error ? RECOMMEND_RETRY_MS : RECOMMEND_TTL_MS);
  }

  function loadRecommendations(videoId) {
    const entry = recCache.get(videoId);
    if (entry && !entry.error && recFresh(entry)) return Promise.resolve(entry.items);
    if (recInflight.has(videoId)) return recInflight.get(videoId);
    const promise = (async () => {
      const processor = getAudioProcessor();
      if (!processor || typeof processor.getPlaylistDetails !== 'function') throw new Error('推薦來源不可用');
      const url = `https://music.youtube.com/watch?v=${videoId}&list=RDAMVM${videoId}`;
      const details = await processor.getPlaylistDetails(url, RECOMMEND_FETCH_COUNT, []);
      return (details?.entries || [])
        .map((e) => withDisplayIdentity(itemFromVideoId(String(e?.id || ''), { title: e?.title, channel: e?.channel, channelId: e?.channelId, duration: e?.duration })))
        .filter(Boolean);
    })().then((items) => {
      rememberRecommendations(videoId, { at: now(), items });
      return items;
    }, (error) => {
      rememberRecommendations(videoId, { at: now(), items: [], error: 'FETCH_FAILED' });
      log.warn(`讀推薦歌曲失敗：${error.message}`);
      throw error;
    }).finally(() => {
      recInflight.delete(videoId);
      emitState();
    });
    recInflight.set(videoId, promise);
    return promise;
  }

  function rememberRecommendations(videoId, entry) {
    recCache.delete(videoId);
    recCache.set(videoId, entry);
    while (recCache.size > MAX_RECOMMEND_SEEDS) recCache.delete(recCache.keys().next().value);
  }

  function clearRecTimer() {
    if (recTimer) clearTimeout(recTimer);
    recTimer = null;
    recTimerFor = null;
  }

  /** 每次廣播前看一次：種子換了（或記的過期了）就排一次抓取。只在播放模式。 */
  function syncRecommendations() {
    if (mode !== 'player') { clearRecTimer(); return; }
    const videoId = recommendationSeed()?.videoId || null;
    if (!videoId || recFresh(recCache.get(videoId)) || recInflight.has(videoId)) {
      if (recTimerFor !== videoId) clearRecTimer();
      return;
    }
    if (recTimer && recTimerFor === videoId) return;
    clearRecTimer();
    recTimerFor = videoId;
    recTimer = setTimeout(() => {
      recTimer = null;
      recTimerFor = null;
      if (mode !== 'player' || recommendationSeed()?.videoId !== videoId) return;
      loadRecommendations(videoId).catch(() => { /* 已記成 error，面板顯示「暫時沒有」 */ });
    }, recommendDelayMs);
    if (typeof recTimer.unref === 'function') recTimer.unref();
  }

  /** 這個種子目前可以推薦的歌：去掉種子本身、佇列裡已有的、黑名單、失敗過的，最多 10 首。 */
  function recommendationList(seed = recommendationSeed()) {
    const entry = seed ? recCache.get(seed.videoId) : null;
    if (!entry || entry.error) return [];
    const taken = new Set();
    for (const item of queue.items()) {
      taken.add(item.key);
      const videoId = item.videoId || (item.libraryId ? metadataFor(item).videoId : '');
      if (videoId) taken.add(`yt:${videoId}`);
    }
    const out = [];
    for (const item of entry.items) {
      if (out.length >= MAX_RECOMMENDATIONS) break;
      if (item.key === seed.key || item.videoId === seed.videoId || taken.has(item.key) || failedKeys.has(item.key)) continue;
      if (neverPlayMatch(item)) continue;
      out.push(item);
    }
    return out;
  }

  function recommendationsPanel() {
    const seed = recommendationSeed();
    const entry = seed ? recCache.get(seed.videoId) : null;
    return {
      seedKey: seed ? seed.key : null,
      items: recommendationList(seed).map(annotatedItem),
      loading: mode === 'player' && !!seed && !entry,
      error: entry?.error || null,
    };
  }

  /** 推薦清單裡的這首（完整資料：原始影片標題、頻道，黑名單比得準）。 */
  function findRecommended(key) {
    for (const entry of recCache.values()) {
      const item = entry.items.find((it) => it.key === key);
      if (item) return { ...item };
    }
    return null;
  }

  function rememberFailed(key) {
    if (!key) return;
    failedKeys.delete(key);
    failedKeys.add(key);
    while (failedKeys.size > MAX_FAILED_KEYS) failedKeys.delete(failedKeys.values().next().value);
  }

  /** 把第一首推薦加到佇列最後並播它（佇列位置還停在最後一首時才叫）。回傳落在哪一首，沒得接回 null。 */
  function landOnRecommendation(auto) {
    const pick = recommendationList()[0];
    if (!pick) return null;
    if (queue.append(pick) < 0) return null;
    let item = queue.next({ auto });
    if (!item || item.key !== pick.key) item = queue.jumpTo(pick.key);
    if (!item) return null;
    log.info(`佇列播完，接推薦的歌：${item.title}`);
    return landOn(item, { auto });
  }

  /**
   * 佇列走到底：開著自動播放、沒開循環時接一首推薦的歌（像 YouTube Music）。
   * 回傳 'landed'（馬上接上）、'pending'（還要抓推薦，抓到再接）或 null（照原本停下）。
   */
  function continueWithRecommendation({ auto }) {
    if (mode !== 'player' || !autoplay || queue.repeat() !== 'off' || !queue.current()) return null;
    const seed = recommendationSeed();
    if (!seed) return null;
    const entry = recCache.get(seed.videoId);
    if (entry && !entry.error && recFresh(entry)) return landOnRecommendation(auto) ? 'landed' : null;
    const gen = playGen;
    const currentKey = queue.current().key;
    // 自然播完：先停下（OBS 清掉歌詞），位置留在最後一首，抓到再接。手動按下一首：這首照播，抓到才換。
    if (auto) { stopPlayback('end'); scheduleSave(); emitState(); emitNow(); }
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('推薦歌曲讀取逾時')), recommendTimeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
    });
    const task = Promise.race([loadRecommendations(seed.videoId), timeout])
      .then(() => true, () => false)
      .then((loaded) => {
        clearTimeout(timer);
        // 等的期間使用者動過（換歌、加歌、暫停、切模式、關自動播放）：不接了，照使用者的操作。
        if (gen !== playGen || mode !== 'player' || !autoplay || queue.repeat() !== 'off' || queue.current()?.key !== currentKey) return;
        if (loaded && landOnRecommendation(auto)) return;
        if (auto) { queue.stop(); stopPlayback('end'); scheduleSave(); emitState(); emitNow(); }
      })
      .catch((error) => log.warn(`自動接推薦失敗：${error.message}`))
      .finally(() => { if (pendingContinue === task) pendingContinue = null; });
    pendingContinue = task;
    return 'pending';
  }

  function setAutoplay(value) {
    autoplay = value === true;
    playGen += 1;
    scheduleSave();
    emitState();
    return { ok: true, autoplay };
  }

  // ═══════════════════════ 播放流程 ═══════════════════════

  function protectedVideoIds() {
    const set = new Set();
    for (const item of [queue.current(), queue.upNext()]) if (item?.videoId) set.add(item.videoId);
    return set;
  }

  function stopPlayback(reason) {
    const wasStarted = playback.started;
    playback.isPlaying = false;
    playback.wantPlay = false;
    playback.started = false;
    playback.currentTime = 0;
    playback.lastUpdateAt = now();
    if (mode === 'player' && wasStarted) {
      toReadOnly('play:stop', { reason });
      emitDisplayState();
    }
  }

  /**
   * 讓 item 成為目前歌曲。黑名單的跳過；已知失敗的歌在自動接歌時也跳過（每跳一首算一次失敗，
   * 連續三次就停）。回傳最後落在哪一首（可能是 null＝停了）。
   */
  function landOn(item, { auto = false, wantPlay = true } = {}) {
    const previousStarted = playback.started;
    let guard = queue.size() + 2;
    while (item && guard-- > 0) {
      const block = checkAndMarkBlocked(item);
      if (block) {
        notice('blocked', item, block.reason);
        item = queue.next({ auto: true, afterFailure: true });
        continue;
      }
      const mark = queue.mark(item.key);
      if (auto && mark?.status === 'failed') {
        const result = queue.markFailed(item.key, mark.reason);
        notice('failed', item, mark.reason);
        if (result.stop) { notice('stopped', null, ''); item = null; break; }
        item = queue.next({ auto: true, afterFailure: true });
        continue;
      }
      break;
    }
    if (!item) {
      queue.stop();
      stopPlayback('end');
      scheduleSave();
      emitState();
      emitNow();
      return null;
    }
    playback.started = false;
    playback.isPlaying = false;
    playback.wantPlay = wantPlay;
    playback.currentTime = 0;
    playback.lastUpdateAt = now();
    if (mode === 'player' && previousStarted) {
      // 下一首還要等下載時先清掉 OBS 上的上一首；已經好了的話馬上就會換，不必閃一下。
      if (!isReady(item)) toReadOnly('play:stop', { reason: 'next' });
      emitDisplayState();
    }
    scheduleSave();
    emitState();
    emitNow();
    return item;
  }

  function playKey(key) {
    playGen += 1;
    const item = queue.jumpTo(key);
    if (!item) return { ok: false, code: 'NOT_FOUND' };
    const landed = landOn(item, { auto: false });
    return landed ? { ok: true, key: landed.key } : { ok: false, code: 'BLOCKED' };
  }

  /** 面板送來的項目只有顯示用欄位；同一首在「我的歌單」裡有完整資料（頻道、原始影片標題）就用那份，黑名單比得更準。 */
  function withSavedEntry(item) {
    if (!item || !item.videoId) return item;
    for (const playlist of playlists) {
      const entry = playlist.entries.find((it) => it.key === item.key);
      if (entry) return { ...entry };
    }
    for (const cached of accountPlaylistCache.values()) {
      const entry = cached.entries.find((it) => it.key === item.key);
      if (entry) return { ...entry };
    }
    return findRecommended(item.key) || item;
  }

  function withSavedEntries(items) {
    if (items.length < 2 || (!playlists.length && !accountPlaylistCache.size)) return items.map(withSavedEntry);
    const matches = new Map();
    for (const item of items) if (item.videoId) matches.set(item.key, null);
    if (matches.size < 2) return items.map(withSavedEntry);

    let remaining = matches.size;
    // Resolve each key once. The first pasted playlist still wins over
    // later playlists, account playlists, recommendations, or the input.
    lookup: for (const group of [playlists, accountPlaylistCache.values()]) {
      for (const playlist of group) {
        for (const entry of playlist.entries) {
          if (matches.get(entry.key) !== null) continue;
          matches.set(entry.key, entry);
          if (--remaining === 0) break lookup;
        }
      }
    }
    return items.map((item) => {
      if (!item.videoId) return item;
      const entry = matches.get(item.key);
      return entry ? { ...entry } : findRecommended(item.key) || item;
    });
  }

  function playItems(rawItems, startKey) {
    const items = withSavedEntries((Array.isArray(rawItems) ? rawItems : []).map(normalizeItem).filter(Boolean));
    if (!items.length) return { ok: false, code: 'EMPTY' };
    queue.setItems(items, null);
    return playKey(startKey && queue.has(startKey) ? startKey : items[0].key);
  }

  function playNow(raw) {
    const item = withSavedEntry(normalizeItem(raw));
    if (!item) return { ok: false, code: 'INVALID_ITEM' };
    if (queue.insertNext(item) < 0) return { ok: false, code: 'QUEUE_FULL' };
    return playKey(item.key);
  }

  function enqueue(raw) {
    const item = withSavedEntry(normalizeItem(raw));
    if (!item) return { ok: false, code: 'INVALID_ITEM' };
    const at = queue.append(item);
    if (at < 0) return { ok: false, code: 'QUEUE_FULL' };
    playGen += 1;
    scheduleSave();
    emitState();
    return { ok: true, key: item.key };
  }

  /** 從佇列移除一首（正在播的那首不能移：要換歌用下一首）。 */
  function removeFromQueue(rawKey) {
    const key = String(rawKey || '');
    if (!key || !queue.has(key)) return { ok: false, code: 'NOT_FOUND' };
    if (queue.current()?.key === key) return { ok: false, code: 'IS_CURRENT' };
    queue.removeKey(key);
    playGen += 1;
    scheduleSave();
    emitState();
    return { ok: true };
  }

  function next({ auto = false, wantPlay = true } = {}) {
    playGen += 1;
    const item = queue.next({ auto });
    if (!item) {
      // 清單走到底（沒開循環）：開著自動播放就接推薦的歌；沒得接才停下來，OBS 清掉歌詞。
      const continued = wantPlay ? continueWithRecommendation({ auto }) : null;
      if (continued === 'landed') return { ok: true, recommended: true };
      if (continued === 'pending') return { ok: true, pending: true };
      if (auto) { queue.stop(); stopPlayback('end'); scheduleSave(); emitState(); emitNow(); }
      return { ok: false, code: 'END' };
    }
    landOn(item, { auto, wantPlay });
    return { ok: true };
  }

  function prev() {
    playGen += 1;
    const item = queue.prev();
    if (!item) return { ok: false, code: 'START' };
    landOn(item, { auto: false });
    return { ok: true };
  }

  function ended(key) {
    const current = queue.current();
    if (!current || current.key !== key) return { ok: false, code: 'STALE' };
    return next({ auto: true });
  }

  /** 目前這首（或預先下載的下一首）下載／播放失敗。 */
  function failed(key, reason = '', mediaSocketId = null) {
    // Before an output is chosen either panel can load the file. A late
    // decode failure from another renderer must not stop the claimed output.
    if (mediaSocketId && outputSocketId && mediaSocketId !== outputSocketId) {
      return { ok: false, code: 'NOT_OUTPUT_PANEL' };
    }
    rememberFailed(key);
    const current = queue.current();
    if (!current || current.key !== key) {
      // 預先下載的那首失敗：先記下來，輪到它時再算進連續失敗、跳過。
      if (queue.has(key)) queue.markFailed(key, reason, { count: false });
      emitState();
      return { ok: true, current: false };
    }
    // Only a failure of the current song supersedes a pending playback continuation.
    playGen += 1;
    // 壞檔仍跳過，但待命、暫停或已取消時不替使用者按下播放。
    const wantPlay = playback.wantPlay;
    stopPlayback('failed');
    const result = queue.markFailed(key, reason);
    notice('failed', current, reason);
    if (result.stop) {
      notice('stopped', null, '');
      queue.stop();
      scheduleSave();
      emitState();
      emitNow();
      return { ok: true, stopped: true };
    }
    const nextItem = queue.next({ auto: true, afterFailure: true });
    if (!nextItem) { queue.stop(); scheduleSave(); emitState(); emitNow(); return { ok: true, stopped: true }; }
    landOn(nextItem, { auto: true, wantPlay });
    return { ok: true };
  }

  /**
   * 面板的音檔已經可以播了，開始前最後一次檢查黑名單。通過才回 ok；面板拿到 ok 才真的出聲。
   */
  function start(key, socketId) {
    const item = queue.current();
    if (!item || item.key !== key) return { ok: false, code: 'STALE' };
    if (mode !== 'player') return { ok: false, code: 'NOT_PLAYER_MODE' };
    if (!isReady(item)) return { ok: false, code: 'NOT_READY' };
    if (socketId && outputSocketId && (outputSocketId !== socketId || playback.started)) {
      return { ok: false, code: 'OUTPUT_ALREADY_ACTIVE' };
    }
    if (socketId && !playback.wantPlay) return { ok: false, code: 'STALE' };
    playGen += 1;
    const block = checkAndMarkBlocked(item);
    if (block) {
      notice('blocked', item, block.reason);
      next({ auto: true });
      return { ok: false, code: 'BLOCKED', reason: block.reason };
    }
    if (socketId) outputSocketId = socketId;
    if (socketId && playback.started) {
      const currentTime = playback.currentTime;
      playback.isPlaying = true;
      playback.lastUpdateAt = now();
      toReadOnly('play:toggle', { playing: true });
      ctx.emitReadOnlySetlist?.();
      emitState();
      return { ok: true, currentTime };
    }
    queue.markStarted(key);
    playback.started = true;
    playback.isPlaying = true;
    playback.wantPlay = true;
    playback.currentTime = 0;
    playback.lastUpdateAt = now();
    if (item.videoId && !item.libraryId) cache.touch(item.videoId);
    // 只有曲庫項目具備可供調性服務解析的原曲識別碼。
    if (item.libraryId) ctx.onTrackPlayback?.(item.libraryId);
    toReadOnly('speed:update', 1);
    toReadOnly('play:track', displayTrack(item, { autoplay: true }));
    emitDisplayState();
    emitState();
    romanizeIfNeeded(item);
    return { ok: true };
  }

  function releaseOutput(socketId) {
    if (outputSocketId !== socketId) return;
    outputSocketId = null;
    if (playback.isPlaying) {
      playback.isPlaying = false;
      playback.lastUpdateAt = now();
      toReadOnly('play:toggle', { playing: false });
      ctx.emitReadOnlySetlist?.();
    }
    emitState();
  }

  function canReportOutput(socketId) { return outputSocketId === socketId; }

  function toggle(playing, requireOutput = false) {
    const item = queue.current();
    if (!item) return { ok: false, code: 'NO_TRACK' };
    playGen += 1;
    if (playing === true) {
      const block = checkAndMarkBlocked(item);
      if (block) {
        notice('blocked', item, block.reason);
        toControl('player:halt', { key: item.key });
        stopPlayback('blocked');
        next({ auto: true });
        return { ok: false, code: 'BLOCKED' };
      }
    }
    playback.wantPlay = playing === true;
    if (!playback.started || (playing && requireOutput && !outputSocketId)) { emitState(); return { ok: true, pending: true }; }
    playback.isPlaying = playing === true;
    playback.lastUpdateAt = now();
    toReadOnly('play:toggle', { playing: playback.isPlaying });
    ctx.emitReadOnlySetlist?.();
    emitState();
    return { ok: true };
  }

  function seek(key, time) {
    const item = queue.current();
    if (!item || item.key !== key || !Number.isFinite(time)) return;
    playGen += 1; // 拖回原曲後，不再接手動「下一首」尚未回來的推薦。
    playback.currentTime = Math.max(0, time);
    playback.lastUpdateAt = now();
    if (playback.started) toReadOnly('play:seek', playback.currentTime);
  }

  function sync(key, data = {}) {
    const item = queue.current();
    if (!item || item.key !== key || !playback.started || !Number.isFinite(data.currentTime)) return;
    playback.currentTime = Math.max(0, data.currentTime);
    if (Number.isFinite(data.duration)) playback.duration = data.duration;
    playback.lastUpdateAt = now();
    toReadOnly('lyrics:sync', {
      currentTime: playback.currentTime,
      duration: Number.isFinite(data.duration) ? data.duration : 0,
      trackId: displayIdOf(item),
      ...(data.seeking === true ? { seeking: true } : {}),
    });
  }

  function romanizeIfNeeded(item) {
    let romanizer;
    try { romanizer = getRomanizer(); } catch (_) { return; }
    const lyrics = lyricsFor(item);
    const pl = lyrics?.parsedLyrics;
    if (!Array.isArray(pl) || !pl.length || !romanizer.needsRomanization?.(pl)) return;
    if (pl.some((line) => line && (line.phonetic || line.xieyin))) return;
    const original = structuredClone(pl);
    Promise.resolve(romanizer.addRomanization(pl)).then((romanized) => {
      if (!Array.isArray(romanized)) return;
      const latest = lyricsFor(item);
      if (!latest || latest.manual !== lyrics.manual || latest.lyricsType !== lyrics.lyricsType
        || latest.lyrics !== lyrics.lyrics || !isDeepStrictEqual(latest.parsedLyrics, original)) return;
      if (lyrics.manual) parsedCache.set(item.key, romanized);
      else if (item.videoId && !item.libraryId) {
        const stored = cache.readLyrics(item.videoId) || {};
        cache.writeLyrics(item.videoId, { ...stored, parsedLyrics: romanized });
      } else if (item.libraryId) libraryRomanized = { id: item.libraryId, original, lines: romanized };
      else return;
      if (queue.current()?.key === item.key && playback.started) {
        toReadOnly('lyrics:romanized', { parsedLyrics: romanized, type: lyrics.lyricsType || 'lrc', query: `player:${item.key}` });
        emitNow();
      }
    }).catch((error) => log.warn(`播放模式補羅馬化失敗：${error.message}`));
  }

  // ═══════════════════════ 歌詞輸出：偏移、換歌詞 ═══════════════════════

  function setOffset(key, op, value) {
    const item = queue.current()?.key === key ? queue.current() : queue.items().find((it) => it.key === key);
    if (!item) return { ok: false, code: 'NOT_FOUND' };
    const current = offsetFor(item);
    let next;
    if (op === 'adjust' && Number.isFinite(value)) next = current + value;
    else if (op === 'set' && Number.isFinite(value)) next = value;
    else if (op === 'reset') next = null;
    else return { ok: false, code: 'INVALID' };
    // 歸零只清已有的偏移，不能為空白項目擠掉另一首歌的偏移與手選歌詞。
    const entry = next === null ? memory.get(key) : rememberFor(key);
    if (entry) {
      if (next === null) delete entry.offsetMs;
      else entry.offsetMs = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(next)));
      if (!Object.keys(entry).length) memory.delete(key);
    }
    const offsetMs = offsetFor(item);
    scheduleSave();
    if (queue.current()?.key === key && playback.started) toReadOnly('offset:update', { trackId: displayIdOf(item), offset: offsetMs });
    toControl('player:offset', { key, offsetMs });
    return { ok: true, offsetMs };
  }

  function onLibraryOffsetUpdated(trackId) {
    const item = queue.current();
    if (mode !== 'player' || !item?.libraryId || item.libraryId !== trackId) return;
    const offsetMs = offsetFor(item);
    toControl('player:offset', { key: item.key, offsetMs });
    if (playback.started) toReadOnly('offset:update', { trackId: displayIdOf(item), offset: offsetMs });
  }

  function onLibraryLyricsUpdated({ trackId }) {
    const item = queue.current();
    if (mode !== 'player' || !item?.libraryId || item.libraryId !== trackId || memory.get(item.key)?.lyrics) return;
    emitNow(); // 待播放時面板也已顯示歌詞，OBS 要等到真正起播。
    if (!playback.started) return;
    const lyrics = lyricsFor(item);
    if (!lyrics?.lyrics) return;
    const id = displayIdOf(item);
    toReadOnly('offset:update', { trackId: id, offset: offsetFor(item, lyrics) });
    toReadOnly('lyrics:updated', {
      trackId: id, lyrics: lyrics.lyrics, lyricsType: lyrics.lyricsType,
      parsedLyrics: lyrics.parsedLyrics, source: lyrics.lyricsSource,
    });
    ctx.emitReadOnlySetlist?.();
  }

  function setLyrics(key, data = {}) {
    const item = queue.items().find((it) => it.key === key);
    if (!item) return { ok: false, code: 'NOT_FOUND' };
    const text = typeof data.lyrics === 'string' ? data.lyrics : '';
    if (!text.trim() || text.length > MAX_LYRICS_LENGTH) return { ok: false, code: 'INVALID_LYRICS' };
    const lyricsType = typeof data.lyricsType === 'string' ? data.lyricsType.slice(0, 12) : 'lrc';
    const isCurrentLyrics = queue.current()?.key === key && playback.started;
    const jaBefore = isCurrentLyrics && isJapaneseSong(lyricsFor(item)?.parsedLyrics);
    const entry = rememberFor(key);
    entry.lyrics = { lyrics: text, lyricsType, source: typeof data.source === 'string' ? data.source.slice(0, 40) : 'manual' };
    // 換了一份歌詞：之前對這份調的偏移不再適用，回到新歌詞自己的預設。
    delete entry.offsetMs;
    parsedCache.delete(key);
    const lyrics = lyricsFor(item);
    scheduleSave();
    if (isCurrentLyrics) {
      toReadOnly('lyrics:updated', { trackId: displayIdOf(item), lyrics: lyrics.lyrics, lyricsType: lyrics.lyricsType, parsedLyrics: lyrics.parsedLyrics, source: lyrics.lyricsSource });
      toReadOnly('offset:update', { trackId: displayIdOf(item), offset: offsetFor(item, lyrics) });
      if (jaBefore !== isJapaneseSong(lyrics.parsedLyrics)) ctx.emitReadOnlySetlist?.();
      romanizeIfNeeded(item);
    }
    emitState();
    if (queue.current()?.key === key) emitNow();
    return { ok: true, lyricLevel: lyricLevelOf(lyrics) };
  }

  // ═══════════════════════ 暫存（下載） ═══════════════════════

  function canFetch(key) {
    const item = queue.items().find((it) => it.key === key) || normalizeItem({ key });
    if (!item || !item.videoId || item.libraryId) return { ok: false, code: 'INVALID_ITEM' };
    const block = checkAndMarkBlocked(item);
    if (block) {
      return { ok: false, code: 'PLAYER_BLOCKED', reason: block.reason };
    }
    return { ok: true, item };
  }

  // An import can discover a newly matched blacklist rule after Pause or after
  // leaving Player Mode. Skip the blocked item, but do not create play intent.
  function advanceAfterImportBlock() {
    return next({ auto: true, wantPlay: mode === 'player' && playback.wantPlay });
  }

  // 先播、歌詞晚到：音檔好了就交給面板播，歌名校正與歌詞在背景找（AudioProcessor 的 lateDetails）。
  // 找的期間面板顯示「正在找歌詞」；找到時正在播這首就直接補到 OBS（跟手動換歌詞同一套事件）。
  function attachLateDetails(entry, task) {
    const { videoId } = entry;
    lyricsPending.add(entry);
    Promise.resolve(task).then((fields) => {
      lyricsPending.delete(entry);
      if (cache.get(videoId) !== entry) return;
      if (!fields) {
        emitState();
        if (queue.current()?.videoId === videoId) emitNow();
        return;
      }
      const before = queue.current();
      const titleBefore = before?.videoId === videoId ? publicItem(before).title : null;
      const jaBefore = before?.videoId === videoId && !before.libraryId && playback.started && mode === 'player'
        ? isJapaneseSong(lyricsFor(before)?.parsedLyrics) : false;
      cache.applyDetails(videoId, fields);
      for (const it of queue.items()) {
        if (it.videoId !== videoId || it.libraryId) continue;
        queue.updateItem(it.key, { title: fields.title || it.title, artist: fields.artist || it.artist });
      }
      scheduleSave();
      const current = queue.current();
      if (current?.videoId === videoId && !current.libraryId) {
        // 校正後的歌名、頻道才完整：再檢查一次黑名單（跟下載完那次同一條規則）。
        const block = checkAndMarkBlocked(current);
        if (block) {
          emitState(); emitNow();
          notice('blocked', current, block.reason);
          advanceAfterImportBlock();
          return;
        }
        if (playback.started && mode === 'player') {
          const lyrics = lyricsFor(current) || {};
          if (!lyrics.manual) {
            toReadOnly('lyrics:updated', { trackId: displayIdOf(current), lyrics: lyrics.lyrics, lyricsType: lyrics.lyricsType, parsedLyrics: lyrics.parsedLyrics, source: lyrics.lyricsSource });
            toReadOnly('offset:update', { trackId: displayIdOf(current), offset: offsetFor(current, lyrics) });
            romanizeIfNeeded(current);
          }
          // 原歌名或簡轉繁規則變了才更新歌單；不重送整包 state:sync。
          if (titleBefore !== publicItem(current).title || jaBefore !== isJapaneseSong(lyrics.parsedLyrics)) ctx.emitReadOnlySetlist?.();
        }
      }
      emitState();
      if (current?.videoId === videoId) emitNow();
    }).catch((error) => {
      lyricsPending.delete(entry);
      if (cache.get(videoId) !== entry) return;
      log.warn(`播放模式補歌詞失敗：${error.message}`);
      emitState();
      if (queue.current()?.videoId === videoId) emitNow();
    });
  }

  /** 下載一首到暫存（由 HTTP 路由呼叫；面板經單工匯入佇列送來）。 */
  async function fetchToCache(key, { requestId } = {}) {
    const check = canFetch(key);
    if (!check.ok) {
      const current = queue.current();
      if (check.code === 'PLAYER_BLOCKED' && current?.key === key) {
        notice('blocked', current, check.reason);
        advanceAfterImportBlock();
      } else emitState();
      return check;
    }
    const { item } = check;
    if (cache.has(item.videoId)) return { ok: true, cached: true, item: publicItem(item) };
    // 先匿名下載；匿名因為「需要登入」失敗、又登入著，才用帳號重試一次（player-mode-sources.js）。
    const processor = getAudioProcessor();
    const deferThumbnail = typeof processor.fetchPlayerThumbnailAsset === 'function';
    const track = await sources.anonymousFirst(
      (cookieArgs) => processor.fetchForPlayer(item.url, {
        requestId,
        cacheDir,
        deferThumbnail,
        // 清單上的歌名歌手：拿來先搜歌詞，跟 yt-dlp 取資訊同時跑（對不上會自己重搜）。
        ...(item.artist && item.title ? { lyricsHint: { artist: item.artist, title: item.title, duration: item.duration || 0 } } : {}),
        ...(cookieArgs.length ? { cookieArgs } : {}),
      }),
      { needsAccount: (error) => typeof processor.isYouTubeAuthRequiredError === 'function' && processor.isYouTubeAuthRequiredError(error) },
    );
    // 同影片的進行中下載共用結果，先回來的請求已登記時沿用同一筆暫存。
    const existing = cache.get(item.videoId);
    const added = existing || cache.add(item.videoId, track);
    if (!existing && track.lateDetails) attachLateDetails(added, track.lateDetails);
    const meta = added.meta;
    queue.updateItem(item.key, {
      title: meta.title || item.title,
      artist: meta.artist || item.artist,
      duration: meta.duration || item.duration,
      ...(meta.channelId ? { channelId: meta.channelId } : {}),
      ...(meta.channel ? { channel: meta.channel } : {}),
    });
    cache.evict({ protect: protectedVideoIds() });
    if (!existing && deferThumbnail) {
      cache.queueThumbnail(added, (signal) => processor.fetchPlayerThumbnailAsset(item.videoId, signal), () => {
        toControl('player:cover:update', {
          key: item.key,
          cover: localCoverUrl(item),
          playlistCovers: playlists.map(playlist => [playlist.id, playlistCover(playlist)]),
          cache: cache.usage(),
        });
      });
    }
    scheduleSave();
    // 下載後才知道頻道與完整標題：再檢查一次黑名單。
    const latest = queue.items().find((it) => it.key === key) || item;
    const block = checkAndMarkBlocked(latest);
    if (!block && queue.mark(key)?.status === 'failed') queue.unmark(key);
    emitState();
    if (queue.current()?.key === key) {
      emitNow();
      if (block) { notice('blocked', latest, block.reason); advanceAfterImportBlock(); }
    }
    return { ok: true, cached: false, item: publicItem(latest) };
  }

  function clearCache() {
    const protect = playback.started ? protectedVideoIds() : new Set([queue.current()?.videoId].filter(Boolean));
    let ok = true;
    const removed = cache.clear({ protect, onError() { ok = false; } });
    emitState();
    return { ok, removed: removed.length, usage: cache.usage() };
  }

  /** HTTP 音檔路由用：key 對應的實體檔案（暫存或歌曲庫）。 */
  function audioPathFor(key) {
    const item = queue.items().find((it) => it.key === key) || normalizeItem({ key });
    if (!item) return null;
    if (item.libraryId) {
      const entry = libraryAudio(item);
      return entry && downloadsDir ? path.join(downloadsDir, path.basename(entry.filename)) : null;
    }
    return cache.filePath(item.videoId);
  }

  // ═══════════════════════ 我的歌單（貼上的播放清單連結） ═══════════════════════

  function classifyUrl(text) {
    // 有影片 id 的網址（含「清單裡的某一首」、自動合輯）＝播這一首；只有 list= 的才是歌單連結。
    const parsed = parseYouTubeUrl(String(text || '').trim());
    if (!parsed) return { kind: 'none' };
    if (parsed.videoId) return { kind: 'video', videoId: parsed.videoId };
    if (parsed.playlistId && !isRadioMixId(parsed.playlistId)) return { kind: 'playlist', url: parsed.url };
    return { kind: 'none' };
  }

  /**
   * 讀一份播放清單。先匿名；匿名讀不到（私人清單、要登入、或匿名看是空的）而且登入著，才用帳號再讀一次。
   * requireAccount：一定要用帳號的清單（帳號的「喜歡的音樂」）。
   */
  async function readPlaylist(url, { requireAccount = false } = {}) {
    const processor = getAudioProcessor();
    const read = async (cookieArgs) => {
      const result = await processor.getPlaylistDetails(url, MAX_PLAYLIST_ENTRIES, cookieArgs);
      if (!cookieArgs.length && !(result?.entries || []).length && sources.accountStatus().available) {
        const error = new Error('anonymous read returned no entries');
        error.code = 'PLAYLIST_EMPTY_ANONYMOUS';
        throw error;
      }
      return result;
    };
    const needsAccount = (error) => error?.code === 'PLAYLIST_EMPTY_ANONYMOUS' || error?.code === 'PLAYLIST_NEEDS_ACCOUNT'
      || /private|sign in|log ?in|does not exist|members|requires? (?:an )?account/i.test(String(error?.message || ''));
    const details = requireAccount ? await sources.withAccount(read) : await sources.anonymousFirst(read, { needsAccount });
    const entries = (details.entries || [])
      .map((entry) => withDisplayIdentity(itemFromVideoId(String(entry.id || ''), { title: entry.title, channel: entry.channel, channelId: entry.channelId, duration: entry.duration })))
      .filter(Boolean);
    return { title: clip(details.title), entries };
  }

  async function addPlaylist(url) {
    const parsed = parseYouTubeUrl(String(url || ''));
    if (!parsed?.playlistId) return { ok: false, code: 'INVALID_PLAYLIST_URL' };
    const { playlistId } = parsed;
    const existing = playlists.find((pl) => pl.playlistId === playlistId);
    if (existing) return { ok: true, existing: true, playlist: playlistSummary(existing) };
    const pending = playlistAddsInFlight.get(playlistId);
    if (pending) {
      const result = await pending;
      return result.ok ? { ...result, existing: true } : result;
    }
    if (playlists.length >= MAX_PLAYLISTS) return { ok: false, code: 'TOO_MANY_PLAYLISTS' };

    const task = readPlaylist(parsed.url).then(({ title, entries }) => {
      if (!entries.length) return { ok: false, code: 'EMPTY_PLAYLIST' };
      // 讀取期間可能有其他歌單先存好；同一個名額不能用兩次。
      if (playlists.length >= MAX_PLAYLISTS) return { ok: false, code: 'TOO_MANY_PLAYLISTS' };
      const playlist = {
        id: crypto.randomBytes(6).toString('hex'),
        url: parsed.url,
        playlistId,
        title: title || playlistId,
        count: entries.length,
        entries,
        updatedAt: now(),
      };
      const next = [...playlists, playlist];
      // An explicit add is only confirmed once its snapshot is on disk.
      if (!store.save({ ...snapshotForDisk(), playlists: next })) {
        return { ok: false, code: 'PLAYLIST_ADD_SAVE_FAILED' };
      }
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      playlists = next;
      emitState();
      return { ok: true, playlist: playlistSummary(playlist) };
    });
    playlistAddsInFlight.set(playlistId, task);
    try { return await task; } finally { playlistAddsInFlight.delete(playlistId); }
  }

  // 同一份已存歌單只接受最新一次刷新；移除的舊物件也不能落盤。
  const refreshOwners = new WeakMap();
  async function refreshPlaylist(id) {
    const playlist = playlists.find((pl) => pl.id === id);
    if (!playlist) return { ok: false, code: 'NOT_FOUND' };
    const owner = Symbol();
    refreshOwners.set(playlist, owner);
    const isCurrent = () => refreshOwners.get(playlist) === owner && playlists.includes(playlist);
    const superseded = { ok: false, code: 'PLAYLIST_REFRESH_SUPERSEDED' };
    try {
      const { title, entries } = await readPlaylist(playlist.url);
      if (!isCurrent()) return superseded;
      if (!entries.length) return { ok: false, code: 'EMPTY_PLAYLIST' };
      const refreshed = { ...playlist, title: title || playlist.title, entries, count: entries.length, updatedAt: now() };
      // 保存這次刷新前不公佈；失敗時也不能吃掉其他已排定的寫入。
      const next = playlists.map((item) => item === playlist ? refreshed : item);
      if (!store.save({ ...snapshotForDisk(), playlists: next })) {
        return { ok: false, code: 'PLAYLIST_REFRESH_SAVE_FAILED' };
      }
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      Object.assign(playlist, refreshed); // 保留同一已存歌單物件的刷新所有權。
      emitState();
      return { ok: true, playlist: playlistSummary(playlist) };
    } catch (error) {
      if (!isCurrent()) return superseded;
      throw error;
    } finally {
      if (refreshOwners.get(playlist) === owner) refreshOwners.delete(playlist);
    }
  }

  /** 只忘掉這個連結；不刪任何音檔、不動 YouTube 上的清單。 */
  function removePlaylist(id) {
    const before = playlists.length;
    playlists = playlists.filter((pl) => pl.id !== id);
    if (playlists.length === before) return { ok: false, code: 'NOT_FOUND' };
    saveNow();
    emitState();
    return { ok: true };
  }

  function playlistSummary(pl) { return { id: pl.id, title: pl.title, count: pl.count, url: pl.url, updatedAt: pl.updatedAt }; }

  function getPlaylist(id) {
    const playlist = playlists.find((pl) => pl.id === id);
    if (!playlist) return null;
    return { ...playlistSummary(playlist), items: playlist.entries.map(publicItem) };
  }

  // ─── 帳號的歌單（登入後）：只在記憶體裡，打開時才讀內容（accountPlaylistCache 在上面） ───
  async function openAccountPlaylist(id) {
    const listed = (await sources.accountPlaylists()).find((pl) => pl.id === id);
    if (!listed) return { ok: false, code: 'NOT_FOUND' };
    const url = `https://music.youtube.com/playlist?list=${encodeURIComponent(id)}`;
    const { title, entries } = await readPlaylist(url, { requireAccount: listed.kind === 'liked' });
    if (!entries.length) return { ok: false, code: 'EMPTY_PLAYLIST' };
    accountPlaylistCache.clear();
    accountPlaylistCache.set(id, { title: listed.title || title, entries });
    return { ok: true, playlist: { id, title: listed.title || title || '', kind: listed.kind, count: entries.length, account: true, items: entries.map(publicItem) } };
  }

  function libraryItems() {
    let list = [];
    try { list = libraryStore.getLibrary(); } catch (_) { list = []; }
    const playable = [];
    for (const entry of list) {
      if (!entry || !entry.id || !entry.filename || !libraryStore.audioExists(entry.filename)) continue;
      playable.push(entry);
      // 面板最多顯示這些歌曲，後面的檔案不需要再同步檢查。
      if (playable.length === 2000) break;
    }
    return playable
      .map((entry) => publicItem(normalizeItem({ key: `lib:${entry.id}`, title: entry.title, artist: entry.artist, duration: entry.duration, cover: entry.cover })))
      .filter(Boolean);
  }

  /**
   * 搜尋結果之類清單外的歌：給面板標狀態（黑名單、已下載、歌詞種類），並跟歌單一樣先把影片標題
   * 整理成「歌名／歌手」顯示。原始影片標題與頻道一起帶回去，按播放時黑名單照原始標題比。
   */
  function annotate(rawItems) {
    return (Array.isArray(rawItems) ? rawItems : []).slice(0, 200)
      .map((raw) => {
        const item = withDisplayIdentity(normalizeItem(raw));
        return item ? annotatedItem(item) : null;
      })
      .filter(Boolean);
  }

  /** 清單外的歌給面板的樣子（搜尋結果、推薦歌曲）：顯示資料＋原始影片標題與頻道（按播放時帶回來，黑名單照原始標題比）。 */
  function annotatedItem(item) {
    return {
      ...publicItem(item),
      ...(item.originalTitle ? { originalTitle: item.originalTitle } : {}),
      ...(item.channel ? { channel: item.channel } : {}),
      ...(item.channelId ? { channelId: item.channelId } : {}),
    };
  }

  // ═══════════════════════ 黑名單 ═══════════════════════

  async function addToBlacklist(key, { title = '' } = {}) {
    if (typeof saveRequestSettings !== 'function') return { ok: false, code: 'UNAVAILABLE' };
    const item = queue.items().find((it) => it.key === key) || findRecommended(key) || normalizeItem({ key, title });
    if (!item) return { ok: false, code: 'NOT_FOUND' };
    const meta = metadataFor(item);
    if (!meta.videoId) return { ok: false, code: 'NO_VIDEO_ID' };
    const result = withVideoRule(ctx.playState.twitchRequestSettings, { videoId: meta.videoId, title: publicItem(item).title }, { now: now() });
    if (!result.ok) return result;
    if (!result.exists) await saveRequestSettings(result.settings);
    recheckBlacklist();
    return { ok: true, exists: !!result.exists };
  }

  /** 黑名單有變（任何地方改的都算）：正在播的歌命中了就立刻停、換下一首。 */
  function recheckBlacklist() {
    // 播放模式待確認區裡的點歌也一起看：命中的自動拒絕（Twitch 那一套回覆／退款）。
    try { Promise.resolve(ctx.playerRequests?.rejectBlockedPending?.()).catch((error) => log.warn(`黑名單自動拒絕點歌失敗：${error.message}`)); } catch (_) { /* 不影響播放 */ }
    const current = queue.current();
    for (const item of queue.items()) {
      const block = checkAndMarkBlocked(item);
      if (!block && queue.mark(item.key)?.status === 'blocked') queue.unmark(item.key);
    }
    if (current && queue.mark(current.key)?.status === 'blocked') {
      const reason = queue.mark(current.key).reason;
      toControl('player:halt', { key: current.key });
      notice('blocked', current, reason);
      // 黑名單立即生效；待命或暫停時下一首仍等使用者按播放。
      const wantPlay = playback.wantPlay;
      stopPlayback('blocked');
      const nextItem = queue.next({ auto: true, afterFailure: true });
      if (nextItem) landOn(nextItem, { auto: true, wantPlay });
      else { queue.stop(); scheduleSave(); emitState(); emitNow(); }
      return;
    }
    emitState();
  }

  // ═══════════════════════ 觀眾點歌（Twitch 點歌在播放模式的那一頭） ═══════════════════════

  function setRequestMode(value) {
    if (!REQUEST_MODES.includes(value)) return { ok: false, code: 'INVALID_REQUEST_MODE' };
    requestMode = value;
    saveNow();
    emitState();
    return { ok: true, requestMode };
  }

  /** 點歌的重複檢查、聊天室「現在播什麼／下一首」：看播放模式的佇列（id＝影片 id，跟點歌的影片 id 同一種）。 */
  function requestSnapshot() {
    const current = queue.current();
    const upNext = queue.upNext();
    const row = (item) => {
      // Requests only need identity and names, not panel cover/readiness/lyrics.
      const meta = item.videoId ? cache.get(item.videoId)?.meta : null;
      return { id: item.videoId || displayIdOf(item), title: meta?.title || item.title, artist: meta?.artist || item.artist || '' };
    };
    // 「下一首」從目前這首往後算（播放順序），跟直播那邊用清單位置算的結果一致。
    const items = queue.items();
    const ordered = current && upNext && upNext.key !== current.key
      ? [current, upNext, ...items.filter((it) => it.key !== current.key && it.key !== upNext.key)]
      : items;
    const snapshot = {
      currentTrack: current && playback.started
        ? { ...row(current), ...(current.libraryId ? { libraryId: current.libraryId } : {}) }
        : null,
      playlist: ordered.map(row),
      session: { songs: [] },
    };
    // 待載入的指定曲才是下一首；走到播放順序的尾端也不能再按清單實體位置猜。
    // 明確 null 表示目前清單沒有下一首（含等待推薦），不把上一首算成待播。
    const next = current && !playback.started && playback.wantPlay ? current : upNext;
    snapshot.playerNext = next ? snapshot.playlist[ordered.indexOf(next)] : null;
    return snapshot;
  }

  /** 點歌進來時的「絕對不播」比對：同一份黑名單、同一支比對（沒有點歌人＝管理員也不豁免）。 */
  function requestBlockMatch(meta = {}) {
    const videoId = String(meta.videoId || '');
    if (!VIDEO_ID_RE.test(videoId)) return null;
    return findNeverPlayMatch(ctx.playState.twitchRequestSettings, {
      videoId,
      title: clip(meta.title),
      originalTitle: clip(meta.title),
      artist: '',
      channel: clip(meta.channel, 200),
      uploader: '',
      channelId: clip(meta.channelId, 64),
    }, now());
  }

  /**
   * 把一首觀眾點的歌放進播放模式的佇列。
   * placement：'next'＝目前這首後面；'auto'＝目前這首後面、排在之前點的歌之後（照點歌順序播）；'end'＝最後。
   * 回傳 { ok, key, position }，position＝「再過幾首輪到它」（1＝下一首）。只動播放模式的佇列。
   */
  function insertRequest(request = {}, placement = 'end') {
    const base = withSavedEntry(itemFromVideoId(String(request.videoId || ''), {
      title: request.title, channel: request.author, channelId: request.channelId, duration: request.duration,
    }));
    if (!base) return { ok: false, code: 'INVALID_ITEM' };
    const item = { ...withDisplayIdentity(base), request: {
      name: clip(request.requester, 60) || '觀眾',
      source: request.source === 'channel-points' ? 'channel-points' : 'chat',
      requestId: String(request.requestId || '').slice(0, 160),
    } };
    const block = neverPlayMatch(item);
    if (block) return { ok: false, code: 'PLAYER_BLOCKED', reason: block.reason };
    playGen += 1;
    const current = queue.current();
    if (current && current.key === item.key) {
      // 點的就是正在播的這首：不重插，只記上是誰點的。
      queue.updateItem(item.key, { request: item.request });
      scheduleSave();
      emitState();
      return { ok: true, key: item.key, position: 0 };
    }
    if (queue.has(item.key)) queue.removeKey(item.key);
    let at;
    if (placement === 'end') at = queue.append(item);
    else at = queue.insertAfterCurrent(item, placement === 'auto' ? { skipWhile: (it) => !!it.request } : {});
    if (at < 0) return { ok: false, code: 'QUEUE_FULL' };
    scheduleSave();
    emitState();
    return { ok: true, key: item.key, position: queue.playDistance(item.key) };
  }

  // ═══════════════════════ 加進歌曲庫 ═══════════════════════

  async function addToLibrary(key) {
    const item = queue.items().find((it) => it.key === key) || normalizeItem({ key });
    if (!item) return { ok: false, code: 'NOT_FOUND' };
    if (item.libraryId) return { ok: false, code: 'ALREADY_IN_LIBRARY', title: publicItem(item).title };
    const entry = cache.get(item.videoId);
    if (!entry) return { ok: false, code: 'NOT_READY' };
    let meta = entry.meta || {};
    const existing = libraryStore.getEntry(item.videoId)
      || libraryStore.findByIdentity?.(meta.artist || '', meta.title || item.title, item.videoId);
    if (existing) return { ok: false, code: 'ALREADY_IN_LIBRARY', title: existing.title || meta.title };
    if (!downloadsDir) return { ok: false, code: 'UNAVAILABLE' };
    let lyrics = lyricsFor(item) || {};
    const chosen = memory.get(item.key)?.lyrics;
    let offsetMs = memory.get(item.key)?.offsetMs;
    const audioProcessor = getAudioProcessor();
    fs.mkdirSync(downloadsDir, { recursive: true });
    // 播放暫存留的是 YouTube 原本的音訊（opus／m4a，播放模式不轉檔）；歌曲庫一律 mp3（人聲分離、波形、練唱都吃它），
    // 這裡才轉。轉檔跟匯入共用同一條 ffmpeg 佇列（鐵則 12）。
    const source = cache.filePath(item.videoId);
    const ext = path.extname(source).toLowerCase() || '.mp3';
    const base = fs.existsSync(path.join(downloadsDir, `${item.videoId}.mp3`)) || fs.existsSync(path.join(downloadsDir, `${item.videoId}${ext}`))
      ? `${item.videoId} ${crypto.randomBytes(3).toString('hex')}` : item.videoId;
    let staged = path.join(downloadsDir, `${base}${ext}`);
    fs.copyFileSync(source, staged);
    if (ext !== '.mp3') {
      try {
        staged = await audioProcessor.runFfmpegQueued(() => audioProcessor.convertToMp3(staged));
      } catch (error) {
        try { fs.unlinkSync(staged); } catch (_) { /* 已經不在 */ }
        throw error;
      }
      // 先播後補詞可能先於轉檔完成。只收同一暫存項目的成果；同 id 重抓也不可把新詞配上舊音檔。
      const sameEntry = cache.get(item.videoId) === entry;
      const refreshed = sameEntry && entry.meta !== meta;
      const nextMeta = refreshed ? entry.meta : meta;
      const concurrent = libraryStore.getEntry(item.videoId)
        || (refreshed && (nextMeta.artist !== meta.artist || nextMeta.title !== meta.title)
          && libraryStore.findByIdentity?.(nextMeta.artist || '', nextMeta.title || item.title, item.videoId));
      if (concurrent) {
        if (concurrent.filename !== path.basename(staged)) {
          try { fs.unlinkSync(staged); } catch (_) { /* 已經不在 */ }
        }
        return { ok: false, code: 'ALREADY_IN_LIBRARY', title: concurrent.title || nextMeta.title };
      }
      if (sameEntry) {
        meta = nextMeta;
        const playbackMemory = memory.get(item.key);
        if (refreshed || chosen !== playbackMemory?.lyrics) lyrics = lyricsFor(item) || {};
        offsetMs = playbackMemory?.offsetMs;
      }
    }
    let filename = path.basename(staged);
    try { filename = audioProcessor.renameToReadableFilename(staged, downloadsDir, meta.artist || '', meta.title || item.title); } catch (_) { /* 留原檔名 */ }
    const parsed = Array.isArray(lyrics.parsedLyrics) && lyrics.parsedLyrics.length ? lyrics.parsedLyrics : null;
    const track = {
      id: item.videoId,
      filename,
      originalName: meta.originalTitle || meta.title || item.title,
      title: meta.title || item.title,
      artist: meta.artist || '',
      performer: meta.performer || '',
      uploader: meta.uploader || meta.channel || '',
      isCover: meta.isCover === true,
      needsArtistConfirmation: !meta.artist,
      album: meta.album || '',
      duration: meta.duration || item.duration || 0,
      cover: meta.cover || null,
      lyrics: lyrics.lyrics || null,
      lyricsType: lyrics.lyricsType || null,
      parsedLyrics: parsed,
      lyricsSource: lyrics.manual ? (lyrics.lyricsSource || 'manual') : (lyrics.lyricsSource || null),
      ...(Number.isFinite(lyrics.lrcOffset) && lyrics.lrcOffset !== 0 ? { lrcOffset: lyrics.lrcOffset } : {}),
      loudnessLufs: Number.isFinite(meta.loudnessLufs) ? meta.loudnessLufs : null,
      source: 'youtube',
      url: item.url,
      videoId: item.videoId,
    };
    libraryStore.rememberImport(track);
    // 播放模式調好的偏移與手動選的歌詞，照直播那邊的同一套記憶存（之後放進直播清單就是這個設定）。
    if (Number.isFinite(offsetMs) && offsetMs !== lrcDefaultOffset(track)) ctx.trackOffsets?.set(item.videoId, offsetMs);
    if (lyrics.manual && lyrics.lyrics) {
      ctx.manualLyricsCache?.set(item.videoId, {
        lyrics: lyrics.lyrics,
        lyricsType: lyrics.lyricsType || 'lrc',
        parsedLyrics: parsed,
        source: lyrics.lyricsSource || 'manual',
        timestamp: now(),
      });
    }
    // 鐵則：清單裡若剛好有同一首（例如本機上傳的同 id 項目），一起回寫，避免之後被舊快照蓋回去。
    for (const row of ctx.playState?.playlist || []) {
      if (row && row.id === item.videoId) {
        row.lyrics = track.lyrics; row.lyricsType = track.lyricsType; row.parsedLyrics = track.parsedLyrics; row.lyricsSource = track.lyricsSource;
      }
    }
    ctx.persistState?.();
    toControl('library:list', libraryStore.getLibrarySummary ? libraryStore.getLibrarySummary() : []);
    return { ok: true, title: track.title, id: track.id };
  }

  function setShuffle(value) { playGen += 1; queue.setShuffle(value === true); scheduleSave(); emitState(); return { ok: true }; }
  function setRepeat(value) { playGen += 1; queue.setRepeat(value); scheduleSave(); emitState(); return { ok: true }; }

  load();

  return {
    // 狀態
    mode: () => mode,
    isActive: () => mode === 'player',
    currentLibraryId: () => mode === 'player' ? queue.current()?.libraryId || null : null,
    isPlaying: () => mode === 'player' && (playback.isPlaying || playback.wantPlay),
    requestMode: () => requestMode,
    setRequestMode,
    requestSnapshot,
    requestBlockMatch,
    insertRequest,
    panelState,
    nowPayload,
    setMode,
    // 播放
    playKey,
    playItems,
    playNow,
    enqueue,
    removeFromQueue,
    next,
    prev,
    ended,
    failed,
    start,
    releaseOutput,
    canReportOutput,
    toggle,
    seek,
    sync,
    setShuffle,
    setRepeat,
    setAutoplay,
    autoplay: () => autoplay,
    recommendations: () => recommendationsPanel(),
    syncRecommendations,
    // 歌詞輸出
    setOffset,
    setLyrics,
    onLibraryLyricsUpdated,
    onLibraryOffsetUpdated,
    // 來源
    classifyUrl,
    addPlaylist,
    refreshPlaylist,
    removePlaylist,
    getPlaylist,
    openAccountPlaylist,
    libraryItems,
    annotate,
    // 暫存
    fetchToCache,
    clearCache,
    audioPathFor,
    coverPathFor,
    // 黑名單、歌曲庫
    addToBlacklist,
    recheckBlacklist,
    addToLibrary,
    // 測試與關閉
    saveNow,
    flushPendingSave,
    _queue: queue,
    _cache: cache,
    _memory: memory,
    _pendingAutoContinue: () => pendingContinue,
    _loadRecommendations: (videoId) => loadRecommendations(videoId),
  };
}

// 目前這個程式裡的那一份（HTTP 路由用；socket-handler 建立時登記）。
let activeService = null;
function setActive(service) { activeService = service || null; }
function getActive() { return activeService; }

module.exports = { createPlayerMode, normalizeItem, lyricLevelOf, MODES, REQUEST_MODES, setActive, getActive };
