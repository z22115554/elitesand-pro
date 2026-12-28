'use strict';
/**
 * 歌詞重洗（一次性背景遷移）
 *
 * 歌曲庫存的是「匯入當下」解析好的 parsedLyrics（含拼音、諧音、逐字），之後清洗規則變好，
 * 舊歌也不會自己變乾淨——要使用者一首首重抓。這裡在啟動後背景跑一次：用原始歌詞照現行
 * 規則重新解析，只有結果不同的歌才寫回。
 *
 * 不可弄丟的東西：
 *  - 只接受「純粹刪掉幾行」：留下的每一行都沿用原本的物件（拼音、諧音、振假名、逐字原封不動）。
 *  - 有手動諧音（xieyinManual）的歌、使用者自己貼上／上傳的歌詞（source 'manual'）、
 *    在時間軸編輯器親手改過字或逐字時間的歌（manual 快取的 edited／歌曲庫的 lyricsEdited），整首不碰。
 *  - 新結果比原本多行、砍掉超過七成、或任何一行對不上，視為異常不套用。
 *
 * 兩份都要洗：歌曲庫的 parsedLyrics，以及 state 裡「歌詞選擇器／換來源」選定的那份（manualLyricsCache）。
 * 後者播放時優先、還會寫回歌曲庫——只洗歌曲庫的話，第一次播放就被舊的蓋回去（还痛吗 實測）。
 *
 * 做完寫標記檔；清洗規則再有大改時把 RECLEAN_VERSION 換掉就會再跑一次。
 */
const fs = require('fs');
const path = require('path');

// 11-23：加洗 manualLyricsCache；版本換掉讓 11-21 已跑過的人再跑一次
// 11-25：加清「純音樂」佔位歌詞（來源只回「此歌曲为没有填词的纯音乐」，面板卻當成有歌詞）
// 12-05：補回酷狗英文逐字被丟掉的詞間空白（回報 #33，見 restoreSpaces）
const RECLEAN_VERSION = 'krc-spaces-2026-12-05';
const SUPPORTED_TYPES = new Set(['krc', 'lrc']);

const lineKey = (line) => `${line && line.time}|${line && line.text}`;

const noSpace = (text) => String(text || '').replace(/\s+/g, '');

/**
 * 同一行只差在「詞與詞之間的空白」：舊版解析把酷狗 KRC 自成一格的空白丟掉，存成「I'llwishto…」。
 * 時間、每個詞的文字（去掉詞尾空白後）與起訖時間都要一模一樣，才把空白補回原本的物件上——
 * 拼音、諧音、振假名等欄位原封不動。對不上就回 null，照舊不碰。
 */
function restoreSpaces(kept, line) {
  if (!kept || !line || kept.time !== line.time) return null;
  if (typeof kept.text !== 'string' || typeof line.text !== 'string') return null;
  if (kept.text === line.text || line.text.length <= kept.text.length || noSpace(kept.text) !== noSpace(line.text)) return null;
  const oldWords = Array.isArray(kept.words) ? kept.words : [];
  const newWords = Array.isArray(line.words) ? line.words : [];
  if (oldWords.length === 0 || oldWords.length !== newWords.length) return null;
  const same = oldWords.every((w, i) => w && newWords[i]
    && w.text === String(newWords[i].text).replace(/\s+$/, '')
    && w.start === newWords[i].start && w.duration === newWords[i].duration);
  if (!same) return null;
  return { ...kept, text: line.text, words: oldWords.map((w, i) => ({ ...w, text: newWords[i].text })) };
}

function hasManualXieyin(lines) {
  return lines.some((line) => line && (line.xieyinManual || (Array.isArray(line.words) && line.words.some((w) => w && w.xieyinManual))));
}

/**
 * 算出重洗後的歌詞；不需要（或不該）改就回 null。純函式，不碰檔案。
 * @returns {Array | null}
 */
function planReclean(stored, raw, type, parse) {
  if (!Array.isArray(stored) || stored.length === 0) return null;
  if (typeof raw !== 'string' || !raw.trim() || !SUPPORTED_TYPES.has(type)) return null;
  if (hasManualXieyin(stored)) return null;
  let parsed;
  try { parsed = parse(raw, type); } catch (_) { return null; }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  if (parsed.length === stored.length && parsed.every((line, i) => lineKey(line) === lineKey(stored[i]))) return null;
  if (parsed.length > stored.length || parsed.length < Math.max(3, Math.ceil(stored.length * 0.3))) return null;

  // 只接受「純粹刪掉幾行」：新結果每一行都要依序對得上原本的某一行（時間＋文字一字不差），
  // 或是同一行只差在詞間空白（restoreSpaces）。
  // 重解析存檔裡的原始歌詞不一定跟匯入當下一樣準（實測 73 首的 TTML 聲部代號 a／both
  // 會黏在句首），所以只要有任何一行對不上就整首不碰，寧可留給使用者重抓。
  const lines = [];
  let s = 0;
  for (const line of parsed) {
    while (s < stored.length && lineKey(stored[s]) !== lineKey(line) && !restoreSpaces(stored[s], line)) s++;
    if (s >= stored.length) return null;
    const kept = lineKey(stored[s]) === lineKey(line) ? stored[s] : restoreSpaces(stored[s], line);
    s++;
    // 聲部以新解析為準：舊結果可能把殘留名單的「Piano：」當成演唱者掛在正文上
    if (kept.singer === line.singer && kept.singerLabel === line.singerLabel) { lines.push(kept); continue; }
    const merged = { ...kept };
    delete merged.singer; delete merged.singerLabel;
    if (line.singer !== undefined) merged.singer = line.singer;
    if (line.singerLabel !== undefined) merged.singerLabel = line.singerLabel;
    lines.push(merged);
  }
  return lines;
}

/**
 * 存的原始歌詞只是「純音樂／暫無歌詞」佔位文字，而且解析結果本來就是空的（OBS 什麼都不顯示）：
 * 清掉原始文字，面板才不會掛「逐句歌詞」、純文字區也不會顯示那句提示。
 * 解析結果有任何一行（使用者可能看過、對過時間）就不碰。
 */
function shouldClearPlaceholder(entry, isPlaceholder) {
  if (typeof isPlaceholder !== 'function') return false;
  if (typeof entry.lyrics !== 'string' || !entry.lyrics.trim()) return false;
  if (Array.isArray(entry.parsedLyrics) && entry.parsedLyrics.some((line) => line && String(line.text || '').trim())) return false;
  try { return !!isPlaceholder(entry.lyrics, entry.lyricsType || 'lrc'); } catch (_) { return false; }
}

const yieldToEventLoop = () => new Promise((resolve) => setImmediate(resolve));
const lyricRevision = (entry, source) => ({
  lyrics: entry.lyrics,
  lyricsType: entry.lyricsType,
  source,
  parsedLyrics: entry.parsedLyrics,
});

/**
 * 掃整個歌曲庫。每 10 首讓出一次事件迴圈，不卡住啟動中的直播。
 * @returns {Promise<string[]>} 實際改寫的歌曲 id
 */
async function recleanLibrary({ libraryStore, parse, onUpdated, log, markerFile, manual = null, isPlaceholder = null, onCleared = null }) {
  if (markerFile) {
    try {
      if (JSON.parse(fs.readFileSync(markerFile, 'utf8')).version === RECLEAN_VERSION) return [];
    } catch (_) { /* 沒有標記＝還沒做過 */ }
  }
  const summaries = libraryStore.getLibrary().filter((entry) => entry && entry.id);
  const ids = summaries.map((entry) => entry.id);
  // 摘要若已帶鎖定標記就保留；正式 getLibrary() 回原始 entry，需再問媒體庫目前的鎖定狀態。
  const lockedIds = new Set(summaries.filter((entry) => entry.lyricsLocked).map((entry) => String(entry.id)));
  const changed = [];
  for (let n = 0; n < ids.length; n++) {
    if (n % 10 === 9) await yieldToEventLoop();
    const id = ids[n];
    try {
      const entry = libraryStore.getEntry(id);
      // 舊手動歌詞可能已不在 state 的近期快取；媒體庫仍保有使用者貼／上傳的來源。
      if (!entry || entry.lyricsSource === 'manual' || entry.manualLyrics || entry.lyricsEdited) continue;
      if (!lockedIds.has(String(id)) && shouldClearPlaceholder(entry, isPlaceholder)
        && !libraryStore.isLyricsLocked?.(entry)) {
        libraryStore.updateMeta(id, { lyrics: '', parsedLyrics: [] });
        changed.push(id);
        log?.info?.(`歌詞重洗：${entry.title || id} 只有純音樂佔位文字，改成沒有歌詞`);
        try { onCleared?.(id); } catch (e) { log?.warn?.(`重洗通知面板失敗：${e.message}`); }
        continue;
      }
      const lines = planReclean(entry.parsedLyrics, entry.lyrics, entry.lyricsType, parse);
      if (!lines) continue;
      const previous = lyricRevision(entry, entry.lyricsSource);
      libraryStore.updateMeta(id, { parsedLyrics: lines });
      changed.push(id);
      log?.info?.(`歌詞重洗：${entry.title || id}（${entry.parsedLyrics.length} → ${lines.length} 行）`);
      try { onUpdated?.(id, lines, previous); } catch (e) { log?.warn?.(`重洗同步播放清單失敗：${e.message}`); }
    } catch (e) {
      log?.warn?.(`歌詞重洗跳過 ${id}：${e.message}`);
    }
  }
  // 歌詞選擇器／換來源選定的那份。使用者自己貼上／上傳的（source 'manual'）不碰。
  const manualEntries = manual && typeof manual.list === 'function' ? manual.list() : [];
  for (let n = 0; n < manualEntries.length; n++) {
    if (n % 10 === 9) await yieldToEventLoop();
    const entry = manualEntries[n];
    try {
      if (!entry || !entry.id || entry.source === 'manual' || entry.edited) continue;
      const lines = planReclean(entry.parsedLyrics, entry.lyrics, entry.lyricsType, parse);
      if (!lines || !manual.replace(entry.id, lines, entry)) continue;
      if (!changed.includes(entry.id)) changed.push(entry.id);
      log?.info?.(`歌詞重洗（選定的歌詞）：${entry.id}（${entry.parsedLyrics.length} → ${lines.length} 行）`);
      try { onUpdated?.(entry.id, lines, lyricRevision(entry, entry.source)); } catch (e) { log?.warn?.(`重洗同步播放清單失敗：${e.message}`); }
    } catch (e) {
      log?.warn?.(`歌詞重洗跳過選定歌詞 ${entry && entry.id}：${e.message}`);
    }
  }
  if (markerFile) {
    try {
      fs.mkdirSync(path.dirname(markerFile), { recursive: true });
      fs.writeFileSync(markerFile, JSON.stringify({ version: RECLEAN_VERSION, changed: changed.length, at: new Date().toISOString() }));
    } catch (e) { log?.warn?.(`歌詞重洗標記寫入失敗：${e.message}`); }
  }
  return changed;
}

module.exports = { planReclean, recleanLibrary, RECLEAN_VERSION };
