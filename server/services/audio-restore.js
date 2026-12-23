'use strict';

/**
 * 音檔遺失後「掛回同一筆紀錄」的共用收尾：YouTube 重新下載（/api/youtube 帶 restoreTrackId）
 * 與本機重新匯入（/api/library/:id/reattach）都走這裡。
 *
 * 原則：
 * - 媒體庫那一筆（id 不變）是唯一主體：歌詞、偏移、手動歌詞、播放次數、筆記、變調、設定全部
 *   跟著 id 走，這裡只換「音檔本身」以及跟音檔綁在一起的衍生資料。
 * - 衍生資料逐項判斷（見 restoreDerivedPatch）：仍有效就保留，失效就標成需要重做，
 *   絕不留下「顯示已分離但其實檔案不在」這種不一致。
 * - 播放清單裡同一首（可能重複出現好幾列）與目前歌曲都要一起改（鐵則 17），再廣播一次。
 * - 這個模組不啟動任何下載（鐵則 12：YouTube 下載只走面板的匯入佇列）。
 */

const fs = require('fs');
const path = require('path');
const libraryStore = require('./library-store');
const { downloadsDir } = require('../utils/app-paths');
const { emitToControlClients } = require('../utils/socket-broadcast');
const { createLogger } = require('../utils/logger');

const log = createLogger('AudioRestore');

// 同一支影片／同一個檔案重新取得，長度應該幾乎一樣（yt-dlp 回報的是整數秒、不同編碼器頭尾
// 補零差不到 1 秒）。超過 2 秒就代表內容可能不同（剪過的版本、選錯檔），歌詞時間可能對不上。
// 比 lyrics-engine 的 DURATION_TOLERANCE（5 秒，比的是「不同來源的歌詞 vs 影片」）嚴格，
// 因為這裡比的是同一份錄音。
const DURATION_MISMATCH_SEC = 2;

let deps = null;

function wireDependencies(next) {
  deps = next || null;
}

function compareDuration(previousSec, currentSec) {
  const previous = Number(previousSec) || 0;
  const current = Number(currentSec) || 0;
  // 任一邊沒有長度（舊資料、metadata 讀不到）就無從比對，不當成不符。
  if (previous <= 0 || current <= 0) return { mismatch: false, comparable: false, previous, current, delta: 0 };
  const delta = Math.abs(current - previous);
  return { mismatch: delta > DURATION_MISMATCH_SEC, comparable: true, previous, current, delta };
}

/** 掛回之前先記下舊紀錄裡跟音檔有關的欄位（rememberImport 會改寫它們）。 */
function snapshotEntry(trackId) {
  const entry = libraryStore.peekEntry(trackId);
  if (!entry) return null;
  return {
    id: String(entry.id),
    title: entry.title || '',
    filename: entry.filename || null,
    duration: Number(entry.duration) || 0,
    vocalsFile: entry.vocalsFile || null,
    instrumentalFile: entry.instrumentalFile || null,
    separationStatus: entry.separationStatus || 'none',
    sections: Array.isArray(entry.sections) ? entry.sections : null,
    sectionsStatus: entry.sectionsStatus || 'none',
    lyricsDurationVerified: typeof entry.lyricsDurationVerified === 'boolean' ? entry.lyricsDurationVerified : null,
  };
}

function fileExists(name, exists) {
  return typeof name === 'string' && !!name && exists(name);
}

/**
 * 依舊紀錄＋長度比對結果，決定衍生資料怎麼處理。純函式，方便測試。
 * - 人聲分離（vocalsFile/instrumentalFile）：兩個檔都還在、而且長度沒變 → 保留；
 *   否則清掉並回到「未分離」，讓使用者重做（長度變了的 stem 跟新音檔對不上）。
 * - 段落分析（sections）：長度沒變 → 保留；變了 → 回到「未分析」。
 * - 歌詞時長驗證：長度變了 → false（面板顯示「時長未驗證」），沒變 → 沿用舊值。
 * - 練唱音高線、波形：不在紀錄裡，分別用人聲檔指紋與音檔 size/mtime 自動失效，不必處理。
 */
function restoreDerivedPatch(previous, duration, { exists = libraryStore.audioExists } = {}) {
  const prev = previous || {};
  const patch = {};
  const effects = { separation: 'none', sections: 'none', staleStems: [] };
  const hadStems = !!(prev.vocalsFile || prev.instrumentalFile || prev.separationStatus === 'done');
  if (prev.separationStatus === 'processing') {
    effects.separation = 'processing';
  } else if (hadStems) {
    const stemsPresent = fileExists(prev.vocalsFile, exists) && fileExists(prev.instrumentalFile, exists);
    if (stemsPresent && !duration.mismatch) {
      effects.separation = 'kept';
    } else {
      effects.separation = 'reset';
      effects.staleStems = [prev.vocalsFile, prev.instrumentalFile].filter((name) => fileExists(name, exists));
      Object.assign(patch, { vocalsFile: null, instrumentalFile: null, separationStatus: 'none' });
    }
  }
  const hadSections = (Array.isArray(prev.sections) && prev.sections.length > 0) || prev.sectionsStatus === 'done';
  if (prev.sectionsStatus === 'processing') effects.sections = 'processing';
  else if (hadSections) {
    if (duration.mismatch) {
      effects.sections = 'reset';
      Object.assign(patch, { sections: null, sectionsStatus: 'none' });
    } else {
      effects.sections = 'kept';
    }
  }
  if (duration.mismatch) patch.lyricsDurationVerified = false;
  else if (Object.prototype.hasOwnProperty.call(prev, 'lyricsDurationVerified')) patch.lyricsDurationVerified = prev.lyricsDurationVerified;
  return { patch, effects };
}

function removeStaleStems(names, trackId) {
  if (!names.length) return;
  // 其他紀錄還在用同一個檔名就不能刪（理論上不會發生，保守起見）。
  const referenced = new Set();
  for (const entry of libraryStore.getLibrary()) {
    if (!entry || String(entry.id) === String(trackId)) continue;
    libraryStore.collectMediaFilenames(entry, referenced);
  }
  for (const name of names) {
    const base = path.basename(name);
    if (referenced.has(base)) continue;
    try {
      fs.unlinkSync(path.join(downloadsDir, base));
      libraryStore.noteAudioSnapshot(base, false);
    } catch (err) {
      if (err.code !== 'ENOENT') log.warn(`無法移除失效的分離檔 ${base}: ${err.message}`);
    }
  }
}

/**
 * 把新音檔掛回 trackId 那一筆：更新媒體庫、播放清單每一列、目前歌曲，並廣播。
 * @param {string} trackId
 * @param {{ filename: string, duration?: number, loudnessLufs?: number|null, previous?: object, via?: string }} audio
 */
function applyRestoredAudio(trackId, { filename, duration = 0, loudnessLufs, previous = null, via = 'redownload' } = {}) {
  const id = String(trackId || '');
  const current = id && libraryStore.peekEntry(id);
  if (!current) throw new Error('找不到媒體庫紀錄');
  if (typeof filename !== 'string' || !filename || path.basename(filename) !== filename) throw new Error('音檔名稱無效');
  const prev = previous || snapshotEntry(id) || {};
  const durationCheck = compareDuration(prev.duration, duration);
  const retiredSections = current.sectionsStatus === 'processing' && current.filename && current.filename !== filename
    && libraryStore.audioExists(filename)
    && require('./section-analysis-jobs').retireReplacedInput(id, path.join(downloadsDir, current.filename));
  const sectionStatus = Array.isArray(current.sections) && current.sections.length ? 'done' : 'none';
  const deriveFrom = retiredSections ? { ...prev, sections: current.sections, sectionsStatus: sectionStatus } : prev;
  const { patch: derived, effects } = restoreDerivedPatch(deriveFrom, durationCheck);
  const patch = {
    filename,
    duration: durationCheck.current > 0 ? durationCheck.current : (prev.duration || 0),
    ...(typeof loudnessLufs === 'number' && Number.isFinite(loudnessLufs) ? { loudnessLufs } : {}),
    ...(retiredSections ? { sectionsStatus: sectionStatus } : {}),
    ...derived,
  };
  libraryStore.updateMeta(id, patch);
  libraryStore.noteAudioSnapshot(filename, true);
  if (effects.staleStems.length) removeStaleStems(effects.staleStems, id);

  let playlistRows = 0;
  if (deps && deps.playState) {
    const { playState } = deps;
    for (const track of playState.playlist || []) {
      if (!track || String(track.id) !== id) continue;
      Object.assign(track, patch);
      delete track.audioMissing;
      delete track.audioAvailable;
      playlistRows++;
    }
    if (playState.currentTrack && String(playState.currentTrack.id) === id) {
      Object.assign(playState.currentTrack, patch);
      delete playState.currentTrack.audioMissing;
      delete playState.currentTrack.audioAvailable;
    }
    // 「已對時」是對舊音檔確認的；長度變了就不再成立。
    if (durationCheck.mismatch && deps.trackSyncConfirmed && typeof deps.trackSyncConfirmed.delete === 'function') {
      deps.trackSyncConfirmed.delete(id);
    }
  }
  const result = {
    trackId: id,
    title: (libraryStore.peekEntry(id) || {}).title || prev.title || '',
    via,
    filename,
    durationMismatch: durationCheck.mismatch,
    durationComparable: durationCheck.comparable,
    previousDuration: durationCheck.previous,
    newDuration: durationCheck.current,
    separation: effects.separation,
    sections: effects.sections,
    playlistRows,
  };
  if (deps) {
    try { deps.persistState?.(); } catch (err) { log.warn(`掛回音檔後保存狀態失敗: ${err.message}`); }
    try { deps.broadcastState?.(); } catch (err) { log.warn(`掛回音檔後廣播失敗: ${err.message}`); }
    if (deps.io) {
      emitToControlClients(deps.io, 'library:list', libraryStore.getLibrarySummary());
      emitToControlClients(deps.io, 'audio:restored', result);
    }
    if (via === 'reimport' && Number.isFinite(duration) && duration > 0) {
      try { deps.onLocalAudioRestored?.({ trackId: id, filename, previousFilename: prev.filename }); }
      catch (_) { log.warn('補回音檔後無法通知公開歌單更新'); }
    }
  }
  log.info(`已掛回音檔 id=${id} via=${via}${durationCheck.mismatch ? `（長度不同：${durationCheck.previous}s → ${durationCheck.current}s）` : ''}`);
  return result;
}

// ─── 音檔在／不在的即時偵測 ───
// 播放清單的 audioMissing 原本只在下一次整包 state:sync 才重算，所以程式開著時音檔被刪掉／搬走，
// 面板要重新整理才看得到「音檔遺失」（2026-11-28 實測）。這裡盯 downloads 目錄，有變動就重算
// 清單裡每首的狀態，只把「變了的那幾首」用專屬事件送給控制端。
// 不可以 broadcastState()：整包 state:sync 會讓 OBS 歌詞重跑入場動畫（同鐵則 5 的理由）。
const PRESENCE_DEBOUNCE_MS = 800;
let presenceWatcher = null;
let presenceTimer = null;
let presenceReadUnavailable = false;
let presenceKnown = new Map(); // track id -> 'ok' | 'missing:<recovery>'

function presenceKey(status) {
  return status.audioMissing ? `missing:${status.audioRecovery || ''}` : 'ok';
}

/** 重算播放清單每首的音檔狀態，回傳跟上次不同的那幾首。exists 參數給測試用。 */
function collectPresenceChanges(exists) {
  const playlist = (deps && deps.playState && Array.isArray(deps.playState.playlist)) ? deps.playState.playlist : [];
  const lookup = exists || libraryStore.getAudioExistsLookup();
  const next = new Map();
  const changed = [];
  for (const track of playlist) {
    if (!track || track.id === undefined || track.id === null) continue;
    const id = String(track.id);
    if (next.has(id)) continue; // 同一首重複出現：狀態一樣，只送一次
    const status = libraryStore.audioStatus(track, lookup);
    const key = presenceKey(status);
    next.set(id, key);
    if (presenceKnown.has(id) && presenceKnown.get(id) !== key) {
      changed.push({ id, audioMissing: !!status.audioMissing, ...(status.audioMissing ? { audioRecovery: status.audioRecovery } : {}) });
    }
  }
  presenceKnown = next;
  return changed;
}

function checkPresence() {
  presenceTimer = null;
  try {
    let files = [];
    try {
      files = fs.readdirSync(downloadsDir);
    } catch (error) {
      // A failed listing is not evidence that every song disappeared.
      // Keep the last published state until a subsequent watcher event.
      if (typeof error?.code === 'string' && error.code !== 'ENOENT') {
        if (!presenceReadUnavailable) log.warn('暫時無法檢查音檔資料夾 [AUDIO_PRESENCE_READ_FAILED]');
        presenceReadUnavailable = true;
        return;
      }
    }
    presenceReadUnavailable = false;
    libraryStore.resetAudioStatusCache(); // 目錄剛變過，不能用 1 秒內的舊快照
    const exists = libraryStore.getAudioExistsLookup({ readDirectory: () => files });
    const changed = collectPresenceChanges(exists);
    if (!changed.length || !deps || !deps.io) return;
    emitToControlClients(deps.io, 'playlist:audio-status', { tracks: changed });
    emitToControlClients(deps.io, 'library:list', libraryStore.getLibrarySummary());
    log.info(`音檔狀態變動 ${changed.length} 首（${changed.map((c) => `${c.id}:${c.audioMissing ? '遺失' : '恢復'}`).join(', ')}）`);
  } catch (err) {
    log.warn(`音檔狀態檢查失敗: ${err.message}`);
  }
}

function startPresenceWatch() {
  if (presenceWatcher) return;
  try {
    if (!fs.existsSync(downloadsDir)) fs.mkdirSync(downloadsDir, { recursive: true });
    collectPresenceChanges(); // 先記下目前的狀態當基準
    presenceWatcher = fs.watch(downloadsDir, { persistent: false }, () => {
      if (presenceTimer) clearTimeout(presenceTimer);
      presenceTimer = setTimeout(checkPresence, PRESENCE_DEBOUNCE_MS);
    });
    presenceWatcher.on('error', (err) => {
      log.warn(`停止監看音檔資料夾: ${err.message}`);
      stopPresenceWatch();
    });
  } catch (err) {
    // 監看失敗不影響其他功能：退回原本「重新整理後才看得到」的行為。
    log.warn(`無法監看音檔資料夾，音檔遺失要重新整理面板才會顯示: ${err.message}`);
    presenceWatcher = null;
  }
}

function stopPresenceWatch() {
  presenceReadUnavailable = false;
  if (presenceTimer) { clearTimeout(presenceTimer); presenceTimer = null; }
  if (presenceWatcher) { try { presenceWatcher.close(); } catch (_) { /* ignore */ } }
  presenceWatcher = null;
}

module.exports = {
  DURATION_MISMATCH_SEC,
  collectPresenceChanges,
  startPresenceWatch,
  stopPresenceWatch,
  wireDependencies,
  compareDuration,
  snapshotEntry,
  restoreDerivedPatch,
  applyRestoredAudio,
};
