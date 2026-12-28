/**
 * 應用程式狀態容器（單一事實來源）
 *
 * 伺服器所有可變狀態集中在這裡建立：播放狀態、每首歌的記憶（offset/變調/變速/手動歌詞）、
 * 直播 session、setlist 外觀設定。socket 事件 handler 與 Deck HTTP 指令都透過這份 ctx
 * 讀寫狀態，確保多入口（socket / HTTP）看到完全一致的資料。
 *
 * 職責邊界：
 * - 這裡「持有狀態＋提供狀態衍生資料（payload/廣播）＋持久化」
 * - 「事件怎麼回應」屬於 routes/handlers/*，不在這裡
 */

const crypto = require('crypto');
const stateStore = require('../services/state-store');
const { applyOneTimeFixes, ONE_TIME_FIX_NAMES } = require('../services/state-migrations');
const setlistStyleSchema = require('../../public/js/setlist-style-schema');
const twitchReplySettings = require('../../public/js/twitch-reply-settings');
const twitchRequestSettings = require('../../public/js/twitch-request-settings');
const twitchRewardSettings = require('../../public/js/twitch-reward-settings');
const bgmSettingsSchema = require('../services/bgm-settings');
const obsLocale = require('../utils/obs-locale');
const { createLogger } = require('../utils/logger');
const { TEMPLATE_IDS, templateOverrides, sanitizeLyricPosition, APPEARANCE_VERSION } = require('../../public/js/lyric-template-defaults');
const PlaybackSequence = require('../../public/js/playback-sequence');
const { sanitizeTrack, sanitizeParsedLyrics, MAX_PLAYLIST_SIZE, sanitizeJsonObject, lrcDefaultOffset, KNOWN_LYRIC_SOURCES, LYRICS_TYPES } = require('../utils/track-schema');
const libraryStore = require('../services/library-store');
const { describe, keyName } = require('../../public/js/song-key-format');
const { emitToAccessRooms, emitToControlClients, READ_ONLY_ROOM } = require('../utils/socket-broadcast');
const { isTemplateOff, resolveTemplateId } = require('../utils/seasonal-templates');

const log = createLogger('State');
const STATE_SYNC_WARN_BYTES = 512 * 1024;
const STATE_SYNC_LOG_EVERY = 100;
const STATE_SYNC_WARN_INTERVAL_MS = 60 * 1000;
const READ_ONLY_TRACK_FIELDS = ['filename', 'url', 'cover', 'originalName', 'audioAvailable', 'audioMissing', 'requestedBy'];
const LYRIC_FIELDS = new Set(['lyrics', 'parsedLyrics', 'manualLyrics']);
// 條款要求在顯示它的資料的地方註明出處的歌詞來源（lrc.red）：清單摘要帶上來源代號，
// 面板準備區才能寫「歌詞來源：lrc.red」。其他來源不帶，清單大小不變。
const CREDITED_LYRIC_SOURCES = new Set(['lrcred']);
const deferredParsedLyricsGetters = new WeakSet();
// Summary reorders preserve property descriptors. This marker follows the
// restored row without being serialized or reading its deferred lyric fields.
const inheritedRestoreLyrics = Symbol('inheritedRestoreLyrics');

function trackMetadata(track) {
  const metadata = {};
  for (const key of Object.keys(track)) {
    if (!LYRIC_FIELDS.has(key)) Object.defineProperty(metadata, key, {
      value: track[key], enumerable: true, configurable: true, writable: true,
    });
  }
  return metadata;
}

function hasDeferredParsedLyrics(track) {
  const getter = Object.getOwnPropertyDescriptor(track, 'parsedLyrics')?.get;
  return !!getter && deferredParsedLyricsGetters.has(getter);
}

function deferParsedLyrics(track, id) {
  function materialize(value) {
    Object.defineProperty(this, 'parsedLyrics', { value, enumerable: true, configurable: true, writable: true });
    return value;
  }
  function getParsedLyrics() {
    const value = sanitizeParsedLyrics(libraryStore.getEntry(id)?.parsedLyrics);
    return materialize.call(this, value);
  }
  deferredParsedLyricsGetters.add(getParsedLyrics);
  Object.defineProperty(track, 'parsedLyrics', {
    enumerable: true, configurable: true, get: getParsedLyrics, set: materialize,
  });
}

// OBS / setlist renderers need song identity and lyrics, but never the media
// file location or its original remote source. Keep this as a narrow,
// explicit deny-list so access-room payloads cannot accidentally leak them.
// 文字PV「換一組演出」的變化號上限（面板按到這裡就從 1 重新開始）
const JIZURA_SALT_MAX = 999;

function redactTrackForReadOnly(track) {
  if (!track || typeof track !== 'object') return track;
  const safe = { ...track };
  for (const field of READ_ONLY_TRACK_FIELDS) delete safe[field];
  return safe;
}

function getDefaultLyricSettings() {
  return {
    template: 'classic',
    appearanceVersion: APPEARANCE_VERSION,
    lyricTemplateSettings: Object.fromEntries(TEMPLATE_IDS.map(id => [id, { ...templateOverrides(id), appearanceVersion: APPEARANCE_VERSION }])),
  };
}

// 所有歌單模板都各自持有一份外觀設定。舊 state 的 shared/scene 資料在載入時遷移。
// film（底片邊條）雖然不是 16:9 大標題舞台，但 CSS 把它跟這三個一樣歸類成
// 「position:fixed 全幅疊層」（setlist.css [data-layout="film"] .lay-stage 用的也是
// 同一顆 --sl-scene-scale/--sl-stage-x/y），漏列在這裡會讓面板把它歸成 list 類、
// 顯示一個對它完全無效的「整體大小倍率」（--sl-scale 被 #setlist-root 的非 classic
// 重置規則清空），使用者實測回報調了沒反應；真正能動它的「場景版設定」滑桿反而被藏起來。
const SETLIST_SCENE = ['timeline', 'diagonal', 'constellation', 'film'];
const SETLIST_LAYOUTS = ['classic', 'simple', 'timeline', 'diagonal', 'constellation', 'terminal', 'billboard', 'cards', 'signal', 'index', 'label', 'glow', 'round', 'pager', 'haunt', 'flap', 'note', 'film', 'now-playing', 'minimal-board'];
const SETLIST_IDLE_LAYOUTS = ['same', ...SETLIST_LAYOUTS.filter((layout) => !['now-playing', 'timeline', 'diagonal', 'constellation'].includes(layout))];

/**
 * 建立狀態容器
 * @param {import('socket.io').Server} io - 廣播用
 */
function createAppState(io, { onChristmasSong, onRestoreLiveSession = () => {}, songKeys = null, onPlaybackIdle = () => {}, onPlaybackState = () => {} } = {}) {
  const stateSyncMetrics = {
    samples: 0,
    lastBytes: 0,
    maxBytes: 0,
    lastEstimatedLegacyBytes: 0,
    lastSavingsBytes: 0,
    maxSavingsBytes: 0,
    lastPlaylistLength: 0,
    lastMeasuredAt: null,
    lastWarnedAt: 0,
  };
  // ─── 全局播放狀態 ───
  const playState = {
    currentTrack: null,
    isPlaying: false,
    rendererRecoveryPending: false,
    // Distinguishes an unstarted standby track from a track paused after playback began.
    currentTrackStarted: false,
    currentTime: 0,
    // 播放清單進度不能只靠 currentTrack 推算：歌曲自然播畢後 currentTrack 會清空，
    // 但已唱／未唱狀態仍必須保留，重開程式後也不能全部退回未唱。
    playedEntryIds: new Set(),
    lastPlayedEntryId: null,
    playlist: [],
    style: 'cute',
    showRomanization: false,
    romanizationMode: 'original',
    emergencyHide: false,
    // 當前歌曲的時間偏移（毫秒）
    currentOffset: 0,
    // 上次播放狀態更新的精確時間戳（用於 OBS 重連補償）
    lastStateUpdateTimestamp: Date.now(),
    // 變調與變速
    pitchShift: 0,      // 半音偏移，-12 ~ +12
    playbackRate: 1.0,   // 播放速率，0.5 ~ 1.5
    metronomeEnabled: false, // 前奏倒數提示開關（2026-12-05 起預設關：原本是開發時對時間用的）
    outroPauseFinishSec: PlaybackSequence.OUTRO_PAUSE_FINISH_SEC_DEFAULT, // 尾奏暫停後幾秒自動收尾（0＝關閉）
    lyricSettings: getDefaultLyricSettings(), // 歌詞外觀/位置設定（由控制面板推送）
    styleOverrides: {},     // 動畫風格微調（速度/放大/光暈等，覆蓋當前 preset）
    // OBS 疊加層（/display、/setlist）用哪個語言顯示。'follow' = 跟著面板當下的語言，
    // 其餘為固定語言代碼（面板中文、疊加層英文給國際觀眾這種需求）。
    // 面板語言本身是裝置端偏好（localStorage），OBS 是另一個瀏覽器 profile 拿不到，
    // 所以 panelLocale 由面板推上來、存在這裡，重開只有 OBS 的情況才不會退回預設語言。
    obsLocale: 'follow',
    panelLocale: 'zh-TW',
    setlistTheme: 'glass',  // 直播歌單 OBS 外觀主題（glass/neon/minimal）
    setlistLayout: 'classic', // 直播歌單版型
    setlistIdleLayout: null,
    // 直播歌單 OBS 外觀細項：每個模板一份，預設值單一事實來源見 schema。
    setlistTemplateStyles: {},
    // Twitch 聊天室回覆設定；面板與 server 共用 public/js/twitch-reply-settings.js 契約。
    twitchReplySettings: twitchReplySettings.getDefaults(),
    twitchRequestSettings: twitchRequestSettings.getDefaults(),
    twitchRewardSettings: twitchRewardSettings.getDefaults(),
    // BGM 待機音樂自動暫停/恢復（仿歌回救星雙軌切換）。enabled/volume/兩個延遲是使用者
    // 設定、可持久化；playing 是面板實際播放狀態的唯讀回報，只給其他端顯示用，不持久化
    // （重開程式時「上次是否在播」沒有意義，一律回到 false，見下方 restore／persist 兩處）。
    // 兩個延遲：使用者實測「唱歌暫停/播完後 BGM 立刻接回來」太突兀，可能還在調整麥克風、
    // 準備下一首；不知道競品（歌回救星）確切怎麼算這段空白，所以直接做成可調參數，
    // 不是硬編碼一個猜測值。
    bgmSettings: { enabled: false, playing: false, ...bgmSettingsSchema.DEFAULTS },
  };

  SETLIST_LAYOUTS.forEach((layout) => {
    playState.setlistTemplateStyles[layout] = setlistStyleSchema.getDefaultStyle();
  });

  /** 取某版型「生效的那一份」設定 */
  function effSetlistStore(layout) {
    return playState.setlistTemplateStyles[SETLIST_LAYOUTS.includes(layout) ? layout : 'classic'];
  }

  // ─── 每首歌的記憶（key: track.id）───
  const trackOffsets = new Map();       // offset in ms
  // 使用者手動標記「這首已經對好時間」（面板清單的「對」格、準備區的「已對時」鈕）。
  // 跟 offset 分開存：offset 為 0 也可能已經對好；換歌詞來源時清掉（新歌詞要重新確認）。
  const trackSyncConfirmed = new Set();
  const trackPitch = new Map();         // semitones (-12 ~ 12)
  const trackVolume = new Map();        // 每首記憶的播放音量（0 ~ 100，面板音量滑桿的值）
  const trackTemplate = new Map();      // 每首記憶的歌詞模板 ID（面板開了「記住每首歌的模板」才會寫）
  const trackJizuraSalt = new Map();    // 文字PV「換一組演出」：每首的變化號（1 ~ 999；沒有＝原本那一組）
  const trackSpeed = new Map();         // rate (0.5 ~ 1.5)
  const manualLyricsCache = new Map();  // { lyrics, lyricsType, parsedLyrics, source, timestamp }
  // trackId -> debounce Timeout；歌詞偏移社群回饋用，見 handlers/lyrics.js。放在這裡
  // （而不是 handler 模組頂層）是因為要跟這個 app-state 實例同壽命，不能被其他測試用的
  // app-state 實例共用到。
  const lyricOffsetSyncTimers = new Map();

  function playlistEntryId(track) {
    return track && typeof track.entryId === 'string' && track.entryId ? track.entryId : null;
  }

  function findPlaylistTrack({ entryId, trackId } = {}) {
    if (entryId) {
      const exact = playState.playlist.find((track) => playlistEntryId(track) === entryId);
      if (exact) return exact;
    }
    if (trackId) return playState.playlist.find((track) => track && track.id === trackId) || null;
    return null;
  }

  function markTrackPlayed(track) {
    const entryId = playlistEntryId(track);
    if (!entryId) return false;
    playState.playedEntryIds.add(entryId);
    playState.lastPlayedEntryId = entryId;
    return true;
  }

  function reconcilePlaybackProgress() {
    const validEntryIds = new Set(playState.playlist.map(playlistEntryId).filter(Boolean));
    for (const entryId of playState.playedEntryIds) {
      if (!validEntryIds.has(entryId)) playState.playedEntryIds.delete(entryId);
    }
    if (playState.lastPlayedEntryId && !validEntryIds.has(playState.lastPlayedEntryId)) {
      playState.lastPlayedEntryId = null;
    }
    if (playState.currentTrack) {
      const current = findPlaylistTrack({
        entryId: playlistEntryId(playState.currentTrack),
        trackId: playState.currentTrack.id,
      });
      if (!current) {
        playState.currentTrack = null;
        playState.currentTrackStarted = false;
        playState.isPlaying = false;
        playState.currentTime = 0;
      }
    }
  }

  // ─── 直播 Session / Setlist ───
  const session = {
    active: false,
    startedAt: null,
    // 來源是直播狀態的權威；舊版 state 沒有此欄位時保留 null，交由首次 OBS／Twitch
    // 回報確認，不可假裝仍在直播。
    source: null,
    songs: [],
  };

  // ═══════════════════════════════════════════
  // 狀態還原與持久化
  // ═══════════════════════════════════════════

  const unreadableRestoredLyrics = new WeakMap();
  const retryableRestoreReadErrors = new Set(['EACCES', 'EPERM', 'EIO', 'EBUSY', 'EAGAIN', 'EINTR']);
  function sameRestoredLyricSource(track, entry) {
    return !!entry && !!track.filename && !!track.lyricsType && !!track.lyricsSource
      && track.id === entry.id && track.filename === entry.filename
      && track.lyricsType === entry.lyricsType && track.lyricsSource === entry.lyricsSource;
  }

  // Only a selected, unchanged row with a known failed startup read can borrow
  // from the live library record. Do not infer a failure from missing lyrics.
  function recoverUnreadableRestoredLyrics(track) {
    const owner = unreadableRestoredLyrics.get(track);
    if (!owner) return null;
    unreadableRestoredLyrics.delete(track);
    if (track.lyrics != null || track.parsedLyrics != null || track.manualLyrics != null
      || libraryStore.peekEntry(track.id) !== owner || !sameRestoredLyricSource(track, owner)) return null;
    const entry = libraryStore.getEntry(track.id);
    if (!sameRestoredLyricSource(track, entry)) return null;
    const clean = sanitizeTrack({ ...track, lyrics: entry.lyrics, parsedLyrics: entry.parsedLyrics, manualLyrics: entry.manualLyrics });
    if (!clean || (!clean.lyrics && !clean.parsedLyrics?.length && !clean.manualLyrics)) return null;
    return { lyrics: clean.lyrics, parsedLyrics: clean.parsedLyrics, manualLyrics: clean.manualLyrics };
  }

  /**
   * 新格式的 library-backed 播放清單會省略 lyrics / parsedLyrics，重開時從 library.json
   * 補回；舊 v3 state 仍可能直接帶完整 track，spread 後會自然沿用舊值，保持向下相容。
   * 非媒體庫歌曲（例如本機上傳但尚未進 library）則完全靠 state 自己的 fallback 還原。
   */
  function restorePersistedPlaylist(savedPlaylist) {
    if (!Array.isArray(savedPlaylist)) return [];
    const restored = [];
    let readError;
    const noteReadError = (code) => { readError = code; };
    for (const savedTrack of savedPlaylist.slice(0, MAX_PLAYLIST_SIZE)) {
      readError = undefined;
      const libraryEntry = savedTrack && typeof savedTrack === 'object' && savedTrack.id
        ? libraryStore.getEntry(savedTrack.id, { cacheJapanese: true, onLyricsReadError: noteReadError }) : null;
      const merged = libraryEntry ? { ...libraryEntry, ...savedTrack } : savedTrack;
      const deferWords = libraryEntry && libraryStore.isEntryDurable?.(savedTrack.id)
        && !Object.hasOwn(savedTrack, 'parsedLyrics')
        && Array.isArray(libraryEntry.parsedLyrics) && libraryEntry.parsedLyrics.length > 0;
      const clean = sanitizeTrack(deferWords ? { ...merged, parsedLyrics: null } : merged);
      if (!clean) continue;
      if (deferWords) deferParsedLyrics(clean, String(savedTrack.id));
      if (clean.entryId && retryableRestoreReadErrors.has(readError)
        && sameRestoredLyricSource(clean, libraryEntry)
        && !Object.hasOwn(savedTrack, 'lyrics') && !Object.hasOwn(savedTrack, 'parsedLyrics')
        && !Object.hasOwn(savedTrack, 'manualLyrics')) {
        unreadableRestoredLyrics.set(clean, libraryEntry);
      }
      if (libraryEntry && (!Object.hasOwn(savedTrack, 'lyrics') || !Object.hasOwn(savedTrack, 'parsedLyrics'))) {
        Object.defineProperty(clean, inheritedRestoreLyrics, { value: true });
      }
      restored.push(clean);
    }
    return restored;
  }

  /**
   * state.json 不再為每首「已安全存在 library.json」的歌曲重複保存整份歌詞。
   * library entry 尚未落盤／寫入失敗／媒體庫超量待淘汰時，isEntryDurable() 會回 false，
   * 此時保留完整 track 當 crash-safe fallback；本機非 library track 也永遠走完整 fallback。
   */
  function persistedPlaylistSnapshot() {
    return playState.playlist.map((track) => {
      if (!track || !libraryStore.isEntryDurable(track.id)) return track;
      const metadata = trackMetadata(track);
      // An ID is not a lyric-version identifier. Keep an explicit live row's
      // own lyrics when the durable library has a known different source/type.
      // Never turn a mismatched compact row's inherited lyrics into a new fallback.
      if (track[inheritedRestoreLyrics] || manualLyricsCache.has(track.id)
        || track.lyricsSource === 'manual' || !KNOWN_LYRIC_SOURCES.includes(track.lyricsSource)
        || !LYRICS_TYPES.includes(track.lyricsType)) return metadata;
      const entry = libraryStore.peekEntry?.(track.id);
      if (entry?.id === track.id && entry.lyricsSource !== 'manual'
        && KNOWN_LYRIC_SOURCES.includes(entry.lyricsSource) && LYRICS_TYPES.includes(entry.lyricsType)
        && (track.lyricsSource !== entry.lyricsSource || track.lyricsType !== entry.lyricsType)
        && !hasDeferredParsedLyrics(track) && typeof track.lyrics === 'string' && track.lyrics.trim()
        && Array.isArray(track.parsedLyrics) && track.parsedLyrics.length) {
        metadata.lyrics = track.lyrics;
        metadata.parsedLyrics = track.parsedLyrics;
      }
      return metadata;
    });
  }

  // 一次性設定修正做過哪些（見 state-migrations.js 的 ONE_TIME_FIXES），跟著 state.json 存
  let oneTimeFixes = {};

  (function restorePersistedState() {
    const saved = stateStore.loadState();
    if (!saved) {
      // 全新安裝：預設值本來就是新的，所有一次性修正都視為已做
      oneTimeFixes = Object.fromEntries(ONE_TIME_FIX_NAMES.map((name) => [name, true]));
      return;
    }
    const appliedFixes = applyOneTimeFixes(saved);
    oneTimeFixes = saved.oneTimeFixes;
    if (appliedFixes.length) {
      log.info(`已套用一次性設定修正：${appliedFixes.join(', ')}`);
      setImmediate(() => persistState());
    }

    if (Array.isArray(saved.playlist)) playState.playlist = restorePersistedPlaylist(saved.playlist);
    if (typeof saved.style === 'string') playState.style = saved.style;
    if (saved.styleOverrides && typeof saved.styleOverrides === 'object') playState.styleOverrides = saved.styleOverrides;
    if (typeof saved.romanizationMode === 'string' &&
        ['original', 'romanized', 'both', 'xieyin', 'full'].includes(saved.romanizationMode)) {
      playState.romanizationMode = saved.romanizationMode;
    }
    if (typeof saved.showRomanization === 'boolean') playState.showRomanization = saved.showRomanization;
    if (typeof saved.metronomeEnabled === 'boolean') playState.metronomeEnabled = saved.metronomeEnabled;
    if (saved.outroPauseFinishSec !== undefined) playState.outroPauseFinishSec = PlaybackSequence.normalizeOutroPauseFinishSec(saved.outroPauseFinishSec);
    if (saved.lyricSettings && typeof saved.lyricSettings === 'object') {
      const settings = sanitizeJsonObject(saved.lyricSettings) || {};
      // 已收掉的「段落搭配」留在舊設定檔裡的欄位
      delete settings.sectionAwareEnabled;
      delete settings.sectionTemplateMap;
      sanitizeLyricPosition(settings, settings.template, true);
      for (const [id, snapshot] of Object.entries(settings.lyricTemplateSettings || {})) {
        if (snapshot && typeof snapshot === 'object') sanitizeLyricPosition(snapshot, id, true);
      }
      if (Array.isArray(settings.lyricPresets)) {
        for (const preset of settings.lyricPresets) {
          if (preset?.settings && typeof preset.settings === 'object') {
            sanitizeLyricPosition(preset.settings, preset.settings.template, true);
          }
        }
      }
      playState.lyricSettings = settings;
      // 季節限定模板下架期間，舊存檔選到它就換回預設模板（模板自己的設定保留）
      if (isTemplateOff(playState.lyricSettings.template)) {
        playState.lyricSettings.template = resolveTemplateId(playState.lyricSettings.template);
      }
    }

    if (saved.trackOffsets && typeof saved.trackOffsets === 'object') {
      for (const [id, offset] of Object.entries(saved.trackOffsets)) {
        if (typeof offset === 'number') trackOffsets.set(id, offset);
      }
    }
    if (Array.isArray(saved.trackSyncConfirmed)) {
      saved.trackSyncConfirmed.forEach((id) => { if (typeof id === 'string' && id) trackSyncConfirmed.add(id); });
    }
    if (saved.manualLyrics && typeof saved.manualLyrics === 'object') {
      for (const [id, entry] of Object.entries(saved.manualLyrics)) {
        if (entry && typeof entry.lyrics === 'string') manualLyricsCache.set(id, entry);
      }
    }
    if (saved.trackPitch && typeof saved.trackPitch === 'object') {
      for (const [id, v] of Object.entries(saved.trackPitch)) {
        if (typeof v === 'number') trackPitch.set(id, v);
      }
    }
    if (saved.trackVolume && typeof saved.trackVolume === 'object') {
      for (const [id, v] of Object.entries(saved.trackVolume)) {
        if (typeof v === 'number' && Number.isFinite(v)) trackVolume.set(id, Math.max(0, Math.min(100, Math.round(v))));
      }
    }
    if (saved.trackTemplate && typeof saved.trackTemplate === 'object') {
      for (const [id, v] of Object.entries(saved.trackTemplate)) {
        if (typeof v === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(v)) trackTemplate.set(id, v);
      }
    }
    if (saved.trackJizuraSalt && typeof saved.trackJizuraSalt === 'object') {
      for (const [id, v] of Object.entries(saved.trackJizuraSalt)) {
        if (Number.isInteger(v) && v >= 1 && v <= JIZURA_SALT_MAX) trackJizuraSalt.set(id, v);
      }
    }
    if (saved.trackSpeed && typeof saved.trackSpeed === 'object') {
      for (const [id, v] of Object.entries(saved.trackSpeed)) {
        if (typeof v === 'number') trackSpeed.set(id, v);
      }
    }
    if (saved.session && typeof saved.session === 'object') {
      if (typeof saved.session.active === 'boolean') session.active = saved.session.active;
      if (typeof saved.session.startedAt === 'number') session.startedAt = saved.session.startedAt;
      if (['obs', 'twitch', 'manual'].includes(saved.session.source)) session.source = saved.session.source;
      onRestoreLiveSession(session.active);
      // 殭屍 session 防護：直播不會連續開超過一天，還原到一個 age > 24h 的「開台中」
      // 幾乎一定是上次沒收到收台事件（OBS/Twitch 斷線、EventSub 漏收 stream.offline、
      // 當機）留下的殘影。降級成非開台，否則面板的「清除歌單 / 開始新場次」會被
      // 永久鎖死（見 public/js/app-setlist-panel.js 的 disabled 判斷）。已唱歌單保留。
      const STALE_ACTIVE_SESSION_MS = 24 * 60 * 60 * 1000;
      if (session.active && (!session.startedAt || Date.now() - session.startedAt > STALE_ACTIVE_SESSION_MS)) {
        log.warn(`偵測到殭屍直播 session（source=${session.source}, startedAt=${session.startedAt}），還原為非開台狀態`);
        session.active = false;
        session.source = null;
      }
      // 舊資料可能沒有 entryId（單獨刪除功能加入前存的）——補齊，否則這些歌永遠刪不掉。
      if (Array.isArray(saved.session.songs)) {
        session.songs = saved.session.songs.map((s) => (s && s.entryId ? s : { ...s, entryId: crypto.randomUUID() }));
      }
    }
    if (typeof saved.obsLocale === 'string') playState.obsLocale = obsLocale.normalizeMode(saved.obsLocale);
    if (typeof saved.panelLocale === 'string') playState.panelLocale = obsLocale.normalizeLocale(saved.panelLocale);
    if (typeof saved.setlistTheme === 'string') playState.setlistTheme = saved.setlistTheme;
    if (typeof saved.setlistLayout === 'string') playState.setlistLayout = saved.setlistLayout;
    playState.setlistIdleLayout = SETLIST_IDLE_LAYOUTS.includes(saved.setlistIdleLayout) ? saved.setlistIdleLayout : null;
    // v1 相容：舊 shared 樣式先複製給每個模板，三個場景的獨立值再覆蓋。
    if (saved.setlistStyle && typeof saved.setlistStyle === 'object') {
      SETLIST_LAYOUTS.forEach((layout) => {
        setlistStyleSchema.validateAndApply(saved.setlistStyle, playState.setlistTemplateStyles[layout]);
      });
    }
    if (saved.setlistSceneStyles && typeof saved.setlistSceneStyles === 'object') {
      SETLIST_SCENE.forEach((k) => {
        if (saved.setlistSceneStyles[k] && typeof saved.setlistSceneStyles[k] === 'object') {
          setlistStyleSchema.validateAndApply(saved.setlistSceneStyles[k], playState.setlistTemplateStyles[k]);
        }
      });
    }
    // v2：模板快照是權威，放在舊資料之後以便升級時保留使用者後來的個別調整。
    if (saved.setlistTemplateStyles && typeof saved.setlistTemplateStyles === 'object') {
      SETLIST_LAYOUTS.forEach((layout) => {
        if (saved.setlistTemplateStyles[layout] && typeof saved.setlistTemplateStyles[layout] === 'object') {
          setlistStyleSchema.validateAndApply(saved.setlistTemplateStyles[layout], playState.setlistTemplateStyles[layout]);
        }
      });
    }
    if (saved.twitchReplySettings && typeof saved.twitchReplySettings === 'object') {
      playState.twitchReplySettings = twitchReplySettings.normalizeSettings(saved.twitchReplySettings);
    }
    if (saved.twitchRequestSettings && typeof saved.twitchRequestSettings === 'object') {
      playState.twitchRequestSettings = twitchRequestSettings.normalizeSettings(saved.twitchRequestSettings);
    }
    if (saved.twitchRewardSettings && typeof saved.twitchRewardSettings === 'object') {
      playState.twitchRewardSettings = twitchRewardSettings.normalizeSettings(saved.twitchRewardSettings);
    }
    if (saved.bgmSettings && typeof saved.bgmSettings === 'object') {
      // playing 永遠回到 false：那是面板的即時回報，不是「上次結束時的狀態」。
      playState.bgmSettings = {
        enabled: saved.bgmSettings.enabled === true,
        playing: false,
        ...bgmSettingsSchema.clampSettings(saved.bgmSettings, bgmSettingsSchema.DEFAULTS),
      };
    }

    const savedPlayback = saved.playback && typeof saved.playback === 'object'
      ? saved.playback
      : null;
    const savedPlayedEntryIds = savedPlayback?.playedEntryIds;
    if (savedPlayback) {
      if (Array.isArray(savedPlayedEntryIds)) {
        for (const entryId of savedPlayedEntryIds) {
          if (typeof entryId === 'string' && entryId) playState.playedEntryIds.add(entryId);
        }
      }
      if (typeof savedPlayback.lastPlayedEntryId === 'string') {
        playState.lastPlayedEntryId = savedPlayback.lastPlayedEntryId;
      }

      const restoredTrack = findPlaylistTrack({
        entryId: typeof savedPlayback.currentEntryId === 'string' ? savedPlayback.currentEntryId : null,
        trackId: typeof savedPlayback.currentTrackId === 'string' ? savedPlayback.currentTrackId : null,
      });
      if (restoredTrack) {
        playState.currentTrack = { ...restoredTrack, autoplay: false };
        playState.currentTrackStarted = savedPlayback.currentTrackStarted === true;
        // 只記得播到哪一首，不記歌曲內秒數。意外重開後從該首開頭重新準備。
        playState.currentTime = 0;
        // 重開後只恢復待命／暫停狀態，不可自行出聲；使用者按播放後從頭開始。
        playState.isPlaying = false;
        playState.currentOffset = trackOffsets.has(restoredTrack.id) ? trackOffsets.get(restoredTrack.id) : lrcDefaultOffset(restoredTrack);
        playState.pitchShift = trackPitch.has(restoredTrack.id) ? trackPitch.get(restoredTrack.id) : 0;
        playState.playbackRate = trackSpeed.has(restoredTrack.id) ? trackSpeed.get(restoredTrack.id) : 1.0;
        if (playState.currentTrackStarted) markTrackPlayed(restoredTrack);
      }
    }

    // 升級前的 state.json 沒有 playback.playedEntryIds。利用既有的已唱 session 記錄，
    // 依清單順序回填一次，讓使用者更新後不會看到所有歌曲突然變回未唱。
    // 新版明確保存 []（例如匯入新清單）就代表沒有已唱列，不可用本場歷史重新標記。
    const explicitlyEmptyProgress = Array.isArray(savedPlayedEntryIds) && savedPlayedEntryIds.length === 0;
    if (!explicitlyEmptyProgress && playState.playedEntryIds.size === 0 && session.songs.length > 0) {
      const used = new Set();
      let searchFrom = 0;
      for (const song of session.songs) {
        let index = playState.playlist.findIndex((track, i) => i >= searchFrom
          && track && track.id === song.id && !used.has(playlistEntryId(track)));
        if (index < 0) {
          index = playState.playlist.findIndex((track) => track && track.id === song.id
            && !used.has(playlistEntryId(track)));
        }
        if (index < 0) continue;
        const entryId = playlistEntryId(playState.playlist[index]);
        if (!entryId) continue;
        used.add(entryId);
        playState.playedEntryIds.add(entryId);
        playState.lastPlayedEntryId = entryId;
        searchFrom = index + 1;
      }
    }
    reconcilePlaybackProgress();
    log.info('狀態已從 state.json 還原');
  })();

  /**
   * 把目前狀態排程寫入磁碟（延遲 800ms debounce，呼叫成本趨近於零）
   * 在歌單、設定、offset、手動歌詞變更的地方呼叫
   */
  function persistState(callback) {
    stateStore.scheduleSave(() => ({
      schemaVersion: stateStore.CURRENT_STATE_SCHEMA_VERSION,
      savedAt: Date.now(),
      playlist: persistedPlaylistSnapshot(),
      style: playState.style,
      styleOverrides: playState.styleOverrides,
      romanizationMode: playState.romanizationMode,
      showRomanization: playState.showRomanization,
      metronomeEnabled: playState.metronomeEnabled,
      outroPauseFinishSec: playState.outroPauseFinishSec,
      lyricSettings: playState.lyricSettings,
      trackOffsets: Object.fromEntries(trackOffsets),
      trackSyncConfirmed: [...trackSyncConfirmed],
      manualLyrics: Object.fromEntries(manualLyricsCache),
      trackPitch: Object.fromEntries(trackPitch),
      trackSpeed: Object.fromEntries(trackSpeed),
      trackVolume: Object.fromEntries(trackVolume),
      trackTemplate: Object.fromEntries(trackTemplate),
      trackJizuraSalt: Object.fromEntries(trackJizuraSalt),
      playback: {
        currentEntryId: playlistEntryId(playState.currentTrack),
        currentTrackId: playState.currentTrack ? playState.currentTrack.id : null,
        currentTrackStarted: !!playState.currentTrackStarted,
        playedEntryIds: [...playState.playedEntryIds],
        lastPlayedEntryId: playState.lastPlayedEntryId,
      },
      session: { active: session.active, startedAt: session.startedAt, source: session.source, songs: session.songs },
      obsLocale: playState.obsLocale,
      panelLocale: playState.panelLocale,
      setlistTheme: playState.setlistTheme,
      setlistLayout: playState.setlistLayout,
      setlistIdleLayout: playState.setlistIdleLayout,
      setlistTemplateStyles: playState.setlistTemplateStyles,
      twitchReplySettings: playState.twitchReplySettings,
      twitchRequestSettings: playState.twitchRequestSettings,
      twitchRewardSettings: playState.twitchRewardSettings,
      // 只存 enabled；playing 是即時狀態，見上方 restore 處的說明。
      bgmSettings: { enabled: playState.bgmSettings.enabled, ...bgmSettingsSchema.clampSettings(playState.bgmSettings) },
      oneTimeFixes,
    }), callback);
  }

  // library.json 的 debounce 比 state.json 長；新匯入期間 state 會為了 crash safety 暫時
  // 保存完整歌詞 fallback。library 真正原子落盤後再排一次 state，才能自動收斂回精簡格式。
  libraryStore.setLyricsLockedProvider((id) => manualLyricsCache.has(id));
  libraryStore.setProtectedEntryIdsProvider(() => {
    const ids = new Set();
    for (const track of playState.playlist) {
      if (track?.id != null) ids.add(String(track.id));
    }
    if (playState.currentTrack?.id != null) ids.add(String(playState.currentTrack.id));
    return ids;
  });
  libraryStore.setDurabilityListener(() => persistState());
  libraryStore.setBeforeRemovalListener((ids) => {
    const removing = new Set((Array.isArray(ids) ? ids : []).map(String));
    if (!playState.playlist.some((track) => track?.id != null && removing.has(String(track.id)))) return true;
    let saveResult = null;
    persistState((result) => { saveResult = result; });
    stateStore.saveNow();
    return saveResult?.ok === true;
  });

  // ═══════════════════════════════════════════
  // Setlist payload / session 記錄
  // ═══════════════════════════════════════════

  /**
   * 組出 setlist 疊加頁 / 面板需要的完整資料：已唱(songs) + 現在(current) + 未唱(upcoming)。
   * upcoming＝播放清單中「目前歌曲之後」尚未輪到的歌（找不到目前歌時就是整份清單）。
   */
  // styles 僅屬於 setlist 顯示與控制面板；絕不能跟著每次 state:sync
  // 廣播給所有角色。正式 setlist:update 仍保留完整資料供初始載入。
  // 日文歌標 ja：歌單頁的歌名不做簡轉繁（千本桜 這種全漢字的日文歌名只看假名擋不住）。
  // 結果由 library-store 依歌詞算一次後記住，不是每次廣播都重算；只加在「是」的歌上，不是就不帶欄位。
  function withJapanese(item, id) {
    try { if (libraryStore.isJapaneseEntry?.(id)) item.ja = true; } catch (_) { /* 判斷失敗就照舊轉 */ }
    return item;
  }

  function getSetlistSongKey(trackId, pitchShift) {
    const state = trackId && songKeys?.getCached(trackId);
    if (state?.status !== 'ready') return undefined;
    const shift = Number.isFinite(pitchShift) ? Math.round(pitchShift) : 0;
    const { label, ambiguous } = describe(state.result, shift);
    if (!label) return undefined;
    return { label, original: keyName(state.result.tonicPc, state.result.mode, 0), shift, ambiguous };
  }

  function setlistPayload({ includeStyles = true } = {}) {
    const pl = Array.isArray(playState.playlist) ? playState.playlist : [];
    const cur = playState.currentTrack;
    const currentTrackStarted = !!playState.currentTrackStarted;
    const playedEntryIds = playState.playedEntryIds;
    const isCurrentTrack = (track) => {
      if (!cur || !track) return false;
      const curEntryId = playlistEntryId(cur);
      const trackEntryId = playlistEntryId(track);
      return curEntryId && trackEntryId ? curEntryId === trackEntryId : track.id === cur.id;
    };
    let upcoming = [];
    if (pl.length || cur) {
      // 同 play:track：優先用 entryId 定位，避免重複歌曲時「接下來」清單從錯的位置切出去。
      const idx = cur
        ? (cur.entryId
          ? pl.findIndex((t) => t && t.entryId === cur.entryId)
          : pl.findIndex((t) => t && t.id === cur.id))
        : -1;
      // 待命中（選了歌但還沒按播放）的當前歌要排進「接下來」最前面，不能消失：
      //  - cur 在清單內：播放中→取其後；待命→連同 cur 本身（slice 到 idx）。
      //  - cur 不在清單（單獨載入）：待命→自己當接下來第一首；播放中→只列清單其餘。
      //  - 無 cur：整份清單都是接下來。
      let rest;
      // 已唱狀態以實際開始播放過的 entryId 為準，而不是只靠目前索引切片。
      // 這樣自然播畢清空 currentTrack、或程式意外關閉重開後，已唱歌曲仍不會回到未唱。
      if (idx >= 0 && !currentTrackStarted) {
        rest = pl.filter((track) => !playedEntryIds.has(playlistEntryId(track)));
      } else if (idx < 0 && cur && !currentTrackStarted) {
        rest = [cur, ...pl.filter((track) => !playedEntryIds.has(playlistEntryId(track)))];
      } else {
        rest = pl.filter((track) => !isCurrentTrack(track)
          && !playedEntryIds.has(playlistEntryId(track)));
      }
      upcoming = rest.map((t) => withJapanese({ title: t.title || '', artist: t.artist || '' }, t.id));
    }
    const payload = {
      active: session.active,
      startedAt: session.startedAt,
      source: session.source,
      songs: session.songs.map((song) => withJapanese(publicSessionSong(song), song.id)),
      current: cur ? withJapanese({
        id: cur.id,
        ...(playlistEntryId(cur) ? { entryId: cur.entryId } : {}),
        title: cur.title || '',
        artist: cur.artist || '',
        playing: !!playState.isPlaying,
      }, cur.id) : null,
      currentTrackStarted,
      upcoming,
      theme: playState.setlistTheme || 'glass',
      layout: playState.setlistLayout || 'classic',
      idleLayout: playState.setlistIdleLayout,
    };
    const songKey = getSetlistSongKey(cur?.id, playState.pitchShift);
    if (songKey) payload.current.songKey = songKey;
    if (!includeStyles) return payload;
    return {
      ...payload,
      styles: Object.fromEntries(SETLIST_LAYOUTS.map((layout) => [layout, { ...playState.setlistTemplateStyles[layout] }])),
      // 舊版 OBS 頁面仍讀 style / sceneStyles；新版以 styles 為權威。
      style: { ...effSetlistStore(playState.setlistLayout) },
      sceneStyles: Object.fromEntries(SETLIST_SCENE.map((layout) => [layout, { ...playState.setlistTemplateStyles[layout] }])),
    };
  }

  // 播放模式（server/services/player-mode.js）開著時，唯讀端（OBS 歌詞／歌單、面板預覽）看的是
  // 播放模式的「投影」；控制端照舊拿直播的資料。沒開時是 null，行為與以前完全一樣。
  let readOnlyProjection = null;
  function setReadOnlyProjection(projection) {
    readOnlyProjection = projection && typeof projection.state === 'function' && typeof projection.setlist === 'function'
      ? projection : null;
  }
  function getReadOnlySetlistPayload(options) {
    const base = setlistPayload(options);
    return readOnlyProjection ? readOnlyProjection.setlist(base) : base;
  }

  // 各模式記住最近送出的調名。讀取快照不會改變廣播紀錄。
  let liveSetlistKeyLabel;
  let readOnlySetlistKeyLabel;

  function emitLiveSetlist(payload) {
    liveSetlistKeyLabel = payload.current?.songKey?.label;
    if (readOnlyProjection) emitToControlClients(io, 'setlist:update', payload);
    else io.emit('setlist:update', payload);
  }

  function emitReadOnlySetlist(payload = getReadOnlySetlistPayload()) {
    readOnlySetlistKeyLabel = payload.current?.songKey?.label;
    io.to?.(READ_ONLY_ROOM).emit('setlist:update', payload);
  }

  function emitSetlist() {
    const payload = setlistPayload();
    emitLiveSetlist(payload);
    if (readOnlyProjection) emitReadOnlySetlist(readOnlyProjection.setlist(payload));
  }

  // 只更新控制端（例如直播變調）：播放模式的唯讀投影沒有變調，不必跟著重送。
  function emitLiveSetlistOnly() {
    emitLiveSetlist(setlistPayload());
  }

  function onSongKeyUpdate({ trackId }) {
    if (playState.currentTrack?.id === trackId) {
      const payload = setlistPayload();
      if (payload.current?.songKey?.label !== liveSetlistKeyLabel) emitLiveSetlist(payload);
    }
    if (readOnlyProjection) {
      const payload = getReadOnlySetlistPayload();
      if (payload.current?.id === trackId && payload.current.songKey?.label !== readOnlySetlistKeyLabel) {
        emitReadOnlySetlist(payload);
      }
    }
  }

  function publicSessionSong({ requestedBy, christmasLine, ...song }) {
    return song;
  }

  /**
   * 把「目前正在播放的歌」記入已唱歌單——真的開始播放時呼叫（非載入待命）。
   * 用最後一首的 id 去重：同一首連續觸發（播放→暫停→續播、或重複點同一首）不會重覆記錄。
   * 未開台也記錄（offset=0＝沒有時間戳，前端時間全 0 時不顯示時間欄）。
   */
  function recordSessionSong({ deferSync = false } = {}) {
    const t = playState.currentTrack;
    if (!t || !t.id) return;
    const last = session.songs[session.songs.length - 1];
    // 同一列重新播放（從頭再唱、暫停後繼續）不重複記；但清單裡排了兩次同一首（安可、觀眾點了已唱過的歌）
    // 是真的唱了兩次——舊版只比歌曲 id，連續兩列同一首時第二次不會出現在已唱歌單與 YouTube 章節。
    if (last && last.id === t.id && (last.playlistEntryId || null) === (playlistEntryId(t) || null)) return;
    const counting = session.active && session.startedAt != null;
    session.songs.push({
      id: t.id,
      entryId: crypto.randomUUID(), // 同一首歌可能唱兩次（id 重複），單獨刪除要認這個才唯一
      // 播放清單那一列的 entryId：從已唱歌單刪掉這筆時，要連「已唱進度」一起還原，
      // 不然這首會同時從已唱跟接下來兩邊消失（見 handlers/setlist.js 的 session:remove-song）。
      playlistEntryId: playlistEntryId(t) || null,
      title: t.title || '',
      artist: t.artist || '',
      ...(t.requestedBy && { requestedBy: t.requestedBy, ...onChristmasSong?.(t) }),
      startedAt: Date.now(),
      offset: counting ? Date.now() - session.startedAt : 0,
    });
    if (deferSync) return; // 播放處理器也要同步待命與續播，統一由外層廣播並排程儲存。
    emitSetlist();
    persistState();
  }

  // ═══════════════════════════════════════════
  // 狀態衍生資料（廣播 payload）
  // ═══════════════════════════════════════════

  /** 廣播完整播放狀態給所有客戶端 */
  function broadcastState() {
    onPlaybackState();
    if (!playState.currentTrack || !playState.isPlaying) onPlaybackIdle();
    // 歌單或設定更新也會廣播，但播放取樣的時間只能由播放事件更新。
    const exists = libraryStore.getAudioExistsLookup();
    const payload = getPublicState(exists);
    const bytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    const nextSample = stateSyncMetrics.samples + 1;
    // 「舊結構」估算只在記錄點執行，而且只抽固定少量歌曲估算。
    // 以前這裡會把整份舊 playlist（含每首完整 lyrics / parsedLyrics）真的重建再
    // JSON.stringify；逐首匯入時 sample=100 剛好會突然建立數十 MB 的診斷字串，
    // 讓「第 100 首」看起來像產品本身的硬門檻。診斷量測不可反過來影響正式流程。
    const shouldEstimateLegacy = nextSample === 1 || nextSample % STATE_SYNC_LOG_EVERY === 0;
    let estimatedLegacyBytes = stateSyncMetrics.lastEstimatedLegacyBytes;
    let savingsBytes = stateSyncMetrics.lastSavingsBytes;
    if (shouldEstimateLegacy) {
      const publicPlaylistBytes = Buffer.byteLength(JSON.stringify(payload.playlist), 'utf8');
      const legacyPlaylistBytes = estimateLegacyPlaylistBytes(exists);
      estimatedLegacyBytes = bytes - publicPlaylistBytes + legacyPlaylistBytes;
      savingsBytes = Math.max(0, estimatedLegacyBytes - bytes);
    }
    const measuredAt = Date.now();
    stateSyncMetrics.samples += 1;
    stateSyncMetrics.lastBytes = bytes;
    stateSyncMetrics.maxBytes = Math.max(stateSyncMetrics.maxBytes, bytes);
    if (shouldEstimateLegacy) {
      stateSyncMetrics.lastEstimatedLegacyBytes = estimatedLegacyBytes;
      stateSyncMetrics.lastSavingsBytes = savingsBytes;
      stateSyncMetrics.maxSavingsBytes = Math.max(stateSyncMetrics.maxSavingsBytes, savingsBytes);
    }
    stateSyncMetrics.lastPlaylistLength = payload.playlist.length;
    stateSyncMetrics.lastMeasuredAt = measuredAt;

    if (stateSyncMetrics.samples === 1 || stateSyncMetrics.samples % STATE_SYNC_LOG_EVERY === 0) {
      log.info(`state:sync payload ${bytes} bytes（舊結構估計 ${estimatedLegacyBytes}、節省 ${savingsBytes}；playlist=${payload.playlist.length}, sample=${stateSyncMetrics.samples}）`);
    }
    if (bytes >= STATE_SYNC_WARN_BYTES && measuredAt - stateSyncMetrics.lastWarnedAt >= STATE_SYNC_WARN_INTERVAL_MS) {
      stateSyncMetrics.lastWarnedAt = measuredAt;
      log.warn(`state:sync payload 已達 ${bytes} bytes（playlist=${payload.playlist.length}），P2 應評估拆分同步事件`);
    }

    // Both access roles share the same instant of playback/session state.
    // Redact the snapshot already built above instead of traversing the playlist twice.
    emitToAccessRooms(io, 'state:sync', payload, getReadOnlyState(exists, payload));
  }

  function getStateSyncMetrics() {
    return { ...stateSyncMetrics };
  }

  function getTrackPayload(track, { includeLyrics = false, offset, exists } = {}) {
    if (!track) return null;
    const manual = manualLyricsCache.get(track.id);
    // A playlist summary uses an explicit whitelist below. Copying every other
    // field first only creates a discarded object for each of up to 2000 tracks.
    let summary;
    if (includeLyrics) {
      summary = trackMetadata(track);
    }
    const effectiveLyrics = manual ? manual.lyrics : track.lyrics;
    const effectiveLyricsType = manual ? manual.lyricsType : track.lyricsType;
    const deferred = !manual && !includeLyrics && hasDeferredParsedLyrics(track);
    const effectiveParsedLyrics = manual ? manual.parsedLyrics : (deferred ? null : track.parsedLyrics);
    const effectiveOffset = typeof offset === 'number' ? offset : (trackOffsets.get(track.id) || 0);
    const effectivePitch = trackPitch.has(track.id) ? trackPitch.get(track.id) : 0;
    const effectiveRate = trackSpeed.has(track.id) ? trackSpeed.get(track.id) : 1.0;
    const effectiveVolume = trackVolume.has(track.id) ? trackVolume.get(track.id) : null;
    const effectiveTemplate = trackTemplate.has(track.id) ? trackTemplate.get(track.id) : null;
    const effectiveSalt = trackJizuraSalt.get(track.id) || 0;
    const hasLyrics = !!effectiveLyrics || deferred || (Array.isArray(effectiveParsedLyrics) && effectiveParsedLyrics.length > 0);
    const audio = libraryStore.audioStatus(track, exists);

    // currentTrack 只有一首，可以保留完整 metadata 供歌詞編輯／播放；playlist 最多 2000 列，
    // 必須是明確白名單，不能再用「除了歌詞以外全部 spread」的舊模式。playlist:update 在
    // server 端會把這些摘要與既有完整 track 合併，因此排序不會反向洗掉被省略的 metadata。
    const payload = includeLyrics ? {
      ...summary,
      lyricsType: effectiveLyricsType || null,
      hasLyrics,
      offset: effectiveOffset,
      ...(trackSyncConfirmed.has(track.id) ? { syncConfirmed: true } : {}),
      pitchShift: effectivePitch,
      playbackRate: effectiveRate,
      volume: effectiveVolume,
      lyricTemplate: effectiveTemplate,
      jizuraSalt: effectiveSalt,
      manualLyrics: !!manual,
      ...audio,
    } : {
      id: track.id,
      ...(track.entryId ? { entryId: track.entryId } : {}),
      title: track.title || '',
      ...(track.requestedBy ? { requestedBy: track.requestedBy } : {}),
      artist: track.artist || '',
      ...(track.performer ? { performer: track.performer } : {}),
      ...(track.needsArtistConfirmation ? { needsArtistConfirmation: true } : {}),
      ...(Array.isArray(track.artistCandidates) && track.artistCandidates.length ? { artistCandidates: track.artistCandidates } : {}),
      ...(track.lyricsDurationVerified === false ? { lyricsDurationVerified: false } : {}),
      duration: track.duration || 0,
      ...(track.cover ? { cover: track.cover } : {}),
      ...(track.filename ? { filename: track.filename } : {}),
      // 音檔遺失時面板要拿網址自動重新下載：清單那份沒存網址（舊資料）就退回媒體庫那筆的。
      ...(track.url ? { url: track.url } : (audio.audioMissing && libraryStore.recoveryUrlFor ? (() => { const url = libraryStore.recoveryUrlFor(track); return url ? { url } : {}; })() : {})),
      lyricsType: effectiveLyricsType || null,
      hasLyrics,
      ...(CREDITED_LYRIC_SOURCES.has(track.lyricsSource) ? { lyricsSource: track.lyricsSource } : {}),
      ...(effectiveOffset ? { offset: effectiveOffset } : {}),
      ...(trackSyncConfirmed.has(track.id) ? { syncConfirmed: true } : {}),
      ...(effectivePitch ? { pitchShift: effectivePitch } : {}),
      ...(effectiveRate !== 1 ? { playbackRate: effectiveRate } : {}),
      ...(effectiveVolume !== null ? { volume: effectiveVolume } : {}),
      ...(effectiveTemplate !== null ? { lyricTemplate: effectiveTemplate } : {}),
      ...(effectiveSalt ? { jizuraSalt: effectiveSalt } : {}),
      ...(typeof track.loudnessLufs === 'number' ? { loudnessLufs: track.loudnessLufs } : {}),
      ...(track.vocalsFile ? { vocalsFile: track.vocalsFile } : {}),
      ...(track.instrumentalFile ? { instrumentalFile: track.instrumentalFile } : {}),
      ...(track.separationStatus && track.separationStatus !== 'none' ? { separationStatus: track.separationStatus } : {}),
      ...(manual ? { manualLyrics: true } : {}),
      ...(audio.audioMissing ? { audioMissing: true, ...(audio.audioRecovery ? { audioRecovery: audio.audioRecovery } : {}) } : {}),
    };
    if (includeLyrics) {
      payload.lyrics = effectiveLyrics == null ? null : effectiveLyrics;
      payload.parsedLyrics = effectiveParsedLyrics == null ? null : effectiveParsedLyrics;
    }
    return payload;
  }

  /** 可傳給所有端點的清單摘要；歌詞內容只隨目前歌曲發送。 */
  function getPublicPlaylist(exists = libraryStore.getAudioExistsLookup()) {
    return playState.playlist.map(track => getTrackPayload(track, { exists }));
  }

  // 唯讀端不需要播放清單（見 getReadOnlyState 說明）；playlist:update 仍照舊送給唯讀房間，
  // 只是內容為空，維持既有的事件契約。
  function getReadOnlyPlaylist() {
    return [];
  }

  // 僅供 P2 量測舊 payload 用，絕不可拿去 io.emit。
  // 固定最多抽 8 首後按平均值放大，避免為了診斷而在 100/200/... 次廣播時
  // 建立整份數十 MB 的舊 payload。這裡允許是估算值；正式 payload 大小仍是精確值。
  function estimateLegacyPlaylistBytes(exists = libraryStore.getAudioExistsLookup()) {
    const count = playState.playlist.length;
    if (count === 0) return 2; // []
    const sampleCount = Math.min(8, count);
    let sampledBytes = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const index = sampleCount === 1
        ? 0
        : Math.round((i * (count - 1)) / (sampleCount - 1));
      const track = getTrackPayload(playState.playlist[index], { includeLyrics: true, exists });
      sampledBytes += Buffer.byteLength(JSON.stringify(track), 'utf8');
    }
    const averageTrackBytes = sampledBytes / sampleCount;
    // JSON array 的中括號 + 項目間逗號。
    return 2 + Math.round(averageTrackBytes * count) + Math.max(0, count - 1);
  }

  /** 取得可公開的播放狀態：清單是摘要，currentTrack 保留完整歌詞供播放／編輯／OBS 恢復。 */
  function getPublicState(exists = libraryStore.getAudioExistsLookup()) {
    return buildStateSnapshot(getPublicPlaylist(exists), exists);
  }

  function buildStateSnapshot(enrichedPlaylist, exists) {
    // Both timestamps belong to this server. A remote OBS clock may differ by
    // hours; it must never be subtracted from lastStateUpdateTimestamp.
    // An old/invalid anchor cannot safely predict indefinitely into the future.
    const age = Number.isFinite(playState.lastStateUpdateTimestamp)
      ? Date.now() - playState.lastStateUpdateTimestamp : NaN;
    const playbackAgeMs = Number.isFinite(age) && age >= 0 && age <= 30000 ? age : 0;
    return {
      currentTrack: playState.currentTrack
        ? getTrackPayload(playState.currentTrack, { includeLyrics: true, offset: playState.currentOffset, exists })
        : null,
      isPlaying: playState.isPlaying,
      rendererRecoveryPending: playState.rendererRecoveryPending,
      currentTrackStarted: !!playState.currentTrackStarted,
      currentTime: playState.currentTime,
      playedEntryIds: [...playState.playedEntryIds],
      lastPlayedEntryId: playState.lastPlayedEntryId,
      playlist: enrichedPlaylist,
      style: playState.style,
      styleOverrides: playState.styleOverrides,
      showRomanization: playState.showRomanization,
      romanizationMode: playState.romanizationMode,
      emergencyHide: playState.emergencyHide,
      currentOffset: playState.currentOffset,
      pitchShift: playState.pitchShift,
      playbackRate: playState.playbackRate,
      metronomeEnabled: playState.metronomeEnabled,
      outroPauseFinishSec: playState.outroPauseFinishSec,
      lyricSettings: playState.lyricSettings,
      // 附帶伺服器時間戳，讓 OBS 重連時計算補償
      serverTimestamp: playState.lastStateUpdateTimestamp,
      playbackAgeMs,
      // Setlist（含現在/未唱，初次同步即完整）
      session: setlistPayload({ includeStyles: false }),
    };
  }

  /**
   * 取得用於 OBS 重連恢復的完整狀態（含歌詞內容，確保重載後能無縫接軌）
   */
  function getFullRecoveryState() {
    return getPublicState();
  }

  /**
   * Full lyrics remain available to OBS, but media path/source fields do not.
   * 唯讀端（OBS 歌詞／歌單／Spout、面板內 5 個預覽 iframe）沒有任何程式讀 playlist：
   * 歌單頁的「接下來」走 session.upcoming／setlist:update。2000 首時整份清單約 680KB，
   * 每次 state:sync 都要送給每個 OBS 來源並在 CEF 主執行緒 parse，還得在 server 端為
   * 唯讀版多算一次整份清單，所以只送空陣列（保留欄位，資料形狀不變）。
   */
  function getReadOnlyState(exists = libraryStore.getAudioExistsLookup(), sourceState) {
    const state = sourceState || buildStateSnapshot(getReadOnlyPlaylist(), exists);
    const safe = { ...state, playlist: getReadOnlyPlaylist(), currentTrack: redactTrackForReadOnly(state.currentTrack) };
    if (!readOnlyProjection) return safe;
    const projected = readOnlyProjection.state(safe);
    return { ...projected, playlist: getReadOnlyPlaylist(), currentTrack: redactTrackForReadOnly(projected.currentTrack) };
  }

  /** 取得 track 的有效歌詞（考慮手動覆蓋），無手動覆蓋時回 null */
  function getEffectiveLyrics(trackId) {
    if (manualLyricsCache.has(trackId)) {
      return manualLyricsCache.get(trackId);
    }
    return null;
  }

  return {
    playState,
    trackOffsets,
    trackSyncConfirmed,
    trackPitch,
    trackSpeed,
    trackVolume,
    trackTemplate,
    trackJizuraSalt,
    manualLyricsCache,
    lyricOffsetSyncTimers,
    session,
    SETLIST_SCENE,
    SETLIST_LAYOUTS,
    effSetlistStore,
    persistState,
    setlistPayload,
    getReadOnlySetlistPayload,
    getSetlistSongKey,
    emitReadOnlySetlist,
    onSongKeyUpdate,
    setReadOnlyProjection,
    isReadOnlyProjected: () => !!readOnlyProjection,
    emitSetlist,
    emitLiveSetlistOnly,
    recordSessionSong,
    markTrackPlayed,
    reconcilePlaybackProgress,
    broadcastState,
    getStateSyncMetrics,
    getPublicPlaylist,
    getReadOnlyPlaylist,
    getPublicState,
    getFullRecoveryState,
    getReadOnlyState,
    redactTrackForReadOnly,
    getEffectiveLyrics,
    recoverUnreadableRestoredLyrics,
  };
}

module.exports = { createAppState, SETLIST_SCENE, SETLIST_LAYOUTS, SETLIST_IDLE_LAYOUTS, JIZURA_SALT_MAX };
