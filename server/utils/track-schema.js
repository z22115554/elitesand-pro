'use strict';

const path = require('path');
const crypto = require('crypto');

const MAX_PLAYLIST_SIZE = 2000;
const MAX_LYRIC_LINES = 5000;
const MAX_WORDS_PER_LINE = 1000;
const MAX_LYRICS_LENGTH = 1024 * 1024;
// 官方 MV 常見的大段片頭（跳舞畫面、口白、企劃卡）可以輕鬆超過 10 秒；±10s 對真實內容太緊，
// 只是防呆用的上限，不是「合理的歌曲偏移」上限，所以放寬到 ±5 分鐘。offset:adjust／offset:set
// （server/routes/handlers/lyrics.js）與 deck-commands.js 都要 import 同一個值，不要各自硬寫常數。
const MAX_OFFSET_MS = 300000;
// 歌詞格式白名單。vtt 是 WebVTT 匯入（PR #50）新增的格式：沒列進來時，存檔重開後
// 播放清單上的 lyricsType 被清成 null、手動歌詞被改標成 lrc。
const LYRICS_TYPES = ['lrc', 'krc', 'srt', 'vtt', 'txt'];
const KNOWN_LYRIC_SOURCES = Object.freeze(['betterlyrics', 'paxsenix', 'kugou', 'qqmusic', 'lrclib', 'netease', 'lrcred', 'manual']);

function text(value, max = 500, fallback = '') {
  if (value === undefined || value === null) return fallback;
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
}

// 原始歌詞要保留 \x01：TTML 對唱歌詞把聲部代號夾成「\x01a\x01」寫在行首（ttml-parser），
// 被 text() 一起洗掉後，重解析存檔的歌詞會把代號當成正文（「a好啊好啊」）。
function lyricsText(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/[\u0000\u0002-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
}

function finite(value, fallback = 0, min = -Infinity, max = Infinity) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeUrl(value, max = 2048) {
  const raw = text(value, max, '');
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const url = new URL(raw);
    return (url.protocol === 'http:' || url.protocol === 'https:') ? raw : null;
  } catch (_) {
    return null;
  }
}

function sanitizeWord(word) {
  if (!word || typeof word !== 'object') return null;
  return {
    text: text(word.text, 1000),
    start: finite(word.start, 0, 0, 24 * 60 * 60 * 1000),
    duration: finite(word.duration, 0, 0, 60 * 60 * 1000),
    phonetic: text(word.phonetic, 2000),
    xieyin: text(word.xieyin, 2000),
    // 使用者手動改過的諧音（xieyin:override）：重新羅馬化時要跳過。以前這裡沒放行，時間軸編輯器
    // 一套用（lyrics:manual 會走這支）就把標記洗掉，接著的羅馬化把手改的諧音蓋回自動結果。
    ...(word.xieyinManual === true ? { xieyinManual: true } : {}),
  };
}

function sanitizeFurigana(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 1000).map((segment) => {
    if (!segment || typeof segment !== 'object') return null;
    const out = { text: text(segment.text, 1000) };
    const reading = text(segment.reading, 1000);
    if (reading) out.reading = reading;
    return out.text ? out : null;
  }).filter(Boolean);
}

function sanitizeParsedLyrics(value) {
  if (!Array.isArray(value)) return null;
  return value.slice(0, MAX_LYRIC_LINES).map((line) => {
    if (!line || typeof line !== 'object') return null;
    const out = {
      time: finite(line.time, 0, 0, 24 * 60 * 60 * 1000),
      endTime: finite(line.endTime, 0, 0, 24 * 60 * 60 * 1000),
      duration: finite(line.duration, 0, 0, 60 * 60 * 1000),
      text: text(line.text, 10000),
      phonetic: text(line.phonetic, 20000),
      xieyin: text(line.xieyin, 20000),
    };
    // 雙語歌詞的譯文（QQ／網易雲）：只有有譯文的行才帶，不讓每一行都多一個空欄位
    if (line.xieyinManual === true) out.xieyinManual = true; // 同 sanitizeWord：手改的諧音不可被重新羅馬化蓋掉
    const translation = text(line.translation, 2000);
    if (translation) out.translation = translation;
    const furigana = sanitizeFurigana(line.furigana);
    if (furigana.length > 0) out.furigana = furigana;
    if (Array.isArray(line.words)) {
      out.words = line.words.slice(0, MAX_WORDS_PER_LINE).map(sanitizeWord).filter(Boolean);
    }
    // 合唱聲部（singer-parts / TTML ttm:agent）：只放行已知代號，label 限短字串。
    if (['a', 'b', 'c', 'd', 'both'].includes(line.singer)) {
      out.singer = line.singer;
      const label = text(line.singerLabel, 12);
      if (label) out.singerLabel = label;
    }
    return out;
  }).filter(Boolean);
}

// 每個歌詞來源各自記住的時間偏移（換來源不用重調）：{ kugou: 0, betterlyrics: 3000, ... }
function sanitizeOffsetsBySource(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const [key, ms] of Object.entries(value)) {
    if (typeof key !== 'string' || !key || key.length > 40) continue;
    if (!Number.isFinite(Number(ms))) continue;
    out[key] = finite(ms, 0, -MAX_OFFSET_MS, MAX_OFFSET_MS);
  }
  return Object.keys(out).length ? out : null;
}

function sanitizeManualLyrics(value) {
  if (!value || typeof value !== 'object') return null;
  const lyrics = lyricsText(value.lyrics, MAX_LYRICS_LENGTH);
  if (!lyrics) return null;
  return {
    lyrics,
    lyricsType: LYRICS_TYPES.includes(value.lyricsType) ? value.lyricsType : 'lrc',
    parsedLyrics: sanitizeParsedLyrics(value.parsedLyrics),
    source: text(value.source, 40, 'manual'),
    timestamp: finite(value.timestamp, Date.now(), 0, Number.MAX_SAFE_INTEGER),
    // 匯回時間軸編輯過的歌單時，保留自動對時／重洗要略過的標記。
    ...(value.edited === true ? { edited: true } : {}),
  };
}

// 歌曲段落分析結果（SongFormer）：label 統一轉小寫、連字號轉底線（pre-chorus → pre_chorus），
// 跟「段落搭配」設定頁（app-section-design.js）與 display.js 的 SECTION_LABEL_ALIAS 用同一套底線寫法，
// 不然模型原始輸出的連字號會對不上使用者在段落搭配頁選的鍵值，永遠套用不到自訂模板。
function sanitizeSections(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const s of value.slice(0, 500)) {
    if (!s || typeof s !== 'object') continue;
    const start = Number(s.start);
    const end = Number(s.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const label = text(s.label, 40).trim().toLowerCase().replace(/-/g, '_');
    if (!label) continue;
    out.push({
      start: Math.max(0, Math.min(start, 24 * 60 * 60)),
      end: Math.max(0, Math.min(end, 24 * 60 * 60)),
      label,
    });
  }
  return out;
}

function safeMediaBasename(value) {
  // persisted/imported state 可能來自另一個 OS；POSIX path.basename 不認反斜線，
  // Windows path.basename 也不該被拿來解析 POSIX 絕對路徑。先統一分隔符再取檔名。
  return path.posix.basename(text(value, 500).replace(/\\/g, '/'));
}

function sanitizeTrack(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const id = text(value.id, 200).trim();
  const title = text(value.title, 500).trim();
  if (!id || !title) return null;
  const filename = value.filename ? safeMediaBasename(value.filename) : null;
  const lyricsType = LYRICS_TYPES.includes(value.lyricsType) ? value.lyricsType : null;
  const out = {
    id,
    // 清單裡「這一列」的專屬識別碼，跟歌曲 id 分開：同一首歌重複加入會拿到不同的 entryId。
    // 只在真正加入清單時由伺服器產生（見 assignFreshEntryIds），這裡單純原樣通過既有值，
    // 避免每次 sanitize 都洗掉既有識別碼。
    entryId: text(value.entryId, 100, null),
    title,
    ...(typeof value.requestedBy?.name === 'string' && value.requestedBy.name.trim()
      ? { requestedBy: { name: text(value.requestedBy.name.trim(), 120) } } : {}),
    artist: text(value.artist, 500),
    performer: text(value.performer, 500),
    uploader: text(value.uploader, 500),
    isCover: value.isCover === true,
    artistConfidence: finite(value.artistConfidence, 0, 0, 1),
    needsArtistConfirmation: value.needsArtistConfirmation === true,
    // true＝有來源驗到官方時長吻合；false＝有查到候選但時長對不上（可能需手動校正字幕起始點）；
    // null＝沒有可驗證的資料（來源不支援本機時長比對，或影片本身沒有時長）。
    lyricsDurationVerified: typeof value.lyricsDurationVerified === 'boolean' ? value.lyricsDurationVerified : null,
    artistCandidates: Array.isArray(value.artistCandidates) ? value.artistCandidates.slice(0, 10).map(v => text(v, 500)).filter(Boolean) : [],
    album: text(value.album, 500),
    duration: finite(value.duration, 0, 0, 24 * 60 * 60),
    cover: safeUrl(value.cover),
    filename,
    originalName: text(value.originalName, 500),
    url: safeUrl(value.url),
    // YouTube 影片 id（音檔遺失時重新下載、驗證是不是同一支影片用）；只在形狀正確時才帶。
    ...(typeof value.videoId === 'string' && /^[A-Za-z0-9_-]{6,18}$/.test(value.videoId) ? { videoId: value.videoId } : {}),
    source: text(value.source, 40),
    lyrics: typeof value.lyrics === 'string' ? lyricsText(value.lyrics, MAX_LYRICS_LENGTH) : null,
    lyricsType,
    // 目前套用的歌詞來源（betterlyrics/paxsenix/kugou/qqmusic/lrclib/netease/lrcred/manual）＋
    // 每個來源各自記住的時間偏移，換來源時自動切換，不用重調。
    lyricsSource: text(value.lyricsSource, 40) || null,
    lyricsOffsetsBySource: sanitizeOffsetsBySource(value.lyricsOffsetsBySource),
    parsedLyrics: sanitizeParsedLyrics(value.parsedLyrics),
    // 匯入/回填時由 ffmpeg ebur128 量出的整曲響度（LUFS），null＝尚未量測。
    // 只接受合理範圍內的數字；null 不可落進 finite()（Number(null)=0 會被誤當有效值）。
    loudnessLufs: (typeof value.loudnessLufs === 'number' && Number.isFinite(value.loudnessLufs))
      ? Math.max(-70, Math.min(0, value.loudnessLufs))
      : null,
    pitchShift: finite(value.pitchShift, 0, -12, 12),
    playbackRate: finite(value.playbackRate, 1, 0.5, 1.5),
    offset: finite(value.offset, 0, -MAX_OFFSET_MS, MAX_OFFSET_MS),
    lrcOffset: finite(value.lrcOffset, 0, -MAX_OFFSET_MS, MAX_OFFSET_MS),
    autoplay: value.autoplay !== false,
    manualLyrics: sanitizeManualLyrics(value.manualLyrics),
    // AI 人聲分離（實驗性功能，見 CLAUDE.md「AI 人聲分離」）：分離完成後的伴奏/人聲檔名，
    // 跟 filename 同樣只存 basename，不信任路徑。null＝尚未分離或分離失敗。
    vocalsFile: value.vocalsFile ? safeMediaBasename(value.vocalsFile) : null,
    instrumentalFile: value.instrumentalFile ? safeMediaBasename(value.instrumentalFile) : null,
    separationStatus: ['processing', 'done', 'failed'].includes(value.separationStatus)
      ? value.separationStatus : 'none',
    // 歌曲段落分析（SongFormer，見「段落設計」隱藏頁）：null＝尚未分析過；跟 vocalsFile 系列
    // 不同的是它不依附音檔是否存在，音檔遺失清理時不需要跟著清空。
    sections: sanitizeSections(value.sections),
    sectionsStatus: ['processing', 'done', 'failed'].includes(value.sectionsStatus)
      ? value.sectionsStatus : 'none',
  };
  return out;
}

function sanitizePlaylist(value) {
  if (!Array.isArray(value)) return null;
  return value.slice(0, MAX_PLAYLIST_SIZE).map(sanitizeTrack).filter(Boolean);
}

/**
 * 真正「加入清單」的操作（add／insert-next／import）一律呼叫這個，無條件蓋掉任何
 * 客戶端送來的 entryId——加入永遠代表全新的一列，就算是同一首歌重複加入也一樣。
 */
function assignFreshEntryIds(tracks) {
  return tracks.map((track) => ({ ...track, entryId: crypto.randomUUID() }));
}

/**
 * playlist:update 這類「回寫既有清單」的操作用這個：保留客戶端
 * 帶回來的 entryId（本來就是從伺服器廣播拿到的），只在真的缺漏時（例如舊版客戶端
 * 還沒帶這個欄位）才補一個新的，避免清單裡出現沒有 entryId 的列。
 */
function ensureEntryIds(tracks) {
  return tracks.map((track) => (track.entryId ? track : { ...track, entryId: crypto.randomUUID() }));
}

function sanitizeJsonObject(value, depth = 0) {
  if (depth > 5) return undefined;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return text(value, 20000);
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeJsonObject(item, depth + 1)).filter((item) => item !== undefined);
  }
  if (!value || typeof value !== 'object') return undefined;
  const out = {};
  for (const key of Object.keys(value).slice(0, 250)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    const clean = sanitizeJsonObject(value[key], depth + 1);
    if (clean !== undefined) out[text(key, 100)] = clean;
  }
  return out;
}

/**
 * 歌詞檔自帶的 [offset:±ms]（track.lrcOffset）＝使用者還沒調過時的預設偏移。
 * 伺服器的 trackOffsets 才是 OBS／面板共用的權威值，所以由呼叫端在「還沒有記錄」時把它種進去；
 * 舊版只有面板在載入時套用 lrcOffset，OBS 歌詞照 0 播，兩邊差了一個 offset。
 */
function lrcDefaultOffset(track) {
  const value = track && Number(track.lrcOffset);
  return Number.isFinite(value) && value !== 0 ? Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(value))) : 0;
}

module.exports = {
  lrcDefaultOffset,
  sanitizeTrack,
  sanitizePlaylist,
  sanitizeParsedLyrics,
  sanitizeFurigana,
  sanitizeManualLyrics,
  sanitizeOffsetsBySource,
  sanitizeSections,
  safeUrl,
  sanitizeJsonObject,
  assignFreshEntryIds,
  ensureEntryIds,
  MAX_OFFSET_MS,
  MAX_PLAYLIST_SIZE,
  MAX_LYRICS_LENGTH,
  KNOWN_LYRIC_SOURCES,
};
