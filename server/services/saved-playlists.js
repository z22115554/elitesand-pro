/**
 * 儲存歌單（saved playlists）：data/playlists.json
 *
 * 媒體庫拉到 10k 上限後需要組織能力。歌單是「媒體庫 id 的有序集合」，一首歌可在多個歌單：
 * - 只存 id，不複製 track；載入時走既有 library:reimport 路徑（音檔在就零下載，不在就重抓）
 * - 跟 library.json 分開存；媒體庫刪歌／清空時由 handler 呼叫 pruneTrackIds() 同步移除
 * - 純檔案、debounce 寫入，錯誤靜默降級（跟 library-store 同一套慣例）
 */
const path = require('path');
const crypto = require('crypto');
const { createLogger } = require('../utils/logger');
const { createJsonStore } = require('./json-store');
const { dataDir: DATA_DIR } = require('../utils/app-paths');

const log = createLogger('SavedPlaylists');
const FILE = path.join(DATA_DIR, 'playlists.json');

const MAX_PLAYLISTS = 200;
const MAX_NAME_LENGTH = 60;
const MAX_TRACKS_PER_PLAYLIST = 2000; // 對齊 MAX_PLAYLIST_SIZE，避免「整份載入」超過播放清單上限
const MAX_ID_LENGTH = 128;

let playlists = []; // [{ id, name, trackIds: string[], createdAt, updatedAt }]
let _saveTimer = null;
let _creationTimer = null;
const pendingCreations = [];
const CREATE_BATCH_MS = 40;
let _errorReporter = null;

const diskStore = createJsonStore({
  file: FILE,
  label: '歌單',
  defaultValue: () => [],
  serialize: (items) => ({ playlists: items }),
  deserialize: (document) => document.playlists,
  validate: (document) => Array.isArray(document.playlists),
  logger: log,
  onError: (error) => _errorReporter?.({ area: '歌單保存', message: error.message }),
});

function cleanName(value) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

function cleanTrackIds(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of value) {
    if (raw === undefined || raw === null) continue;
    const id = String(raw).trim();
    if (!id || id.length > MAX_ID_LENGTH || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_TRACKS_PER_PLAYLIST) break;
  }
  return out;
}

function sanitizePlaylist(item) {
  if (!item || typeof item !== 'object') return null;
  const id = typeof item.id === 'string' ? item.id.trim().slice(0, MAX_ID_LENGTH) : '';
  const name = cleanName(item.name);
  if (!id || !name) return null;
  const now = Date.now();
  return {
    id,
    name,
    trackIds: cleanTrackIds(item.trackIds),
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : now,
    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : now,
  };
}

(function load() {
  const loaded = diskStore.load();
  const seen = new Set();
  playlists = (Array.isArray(loaded) ? loaded : [])
    .map(sanitizePlaylist)
    .filter((item) => item && !seen.has(item.id) && seen.add(item.id))
    .slice(0, MAX_PLAYLISTS);
  log.info(`歌單已載入: ${playlists.length} 個`);
})();

function scheduleSave() {
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveNow, 1500);
}

function saveNow() {
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = null;
  return flushCreationsAndEdits();
}

function flushCreationsAndEdits() {
  if (_creationTimer) clearTimeout(_creationTimer);
  _creationTimer = null;
  const batch = pendingCreations.splice(0);
  const next = batch.length ? playlists.concat(batch.map(({ item }) => item)) : playlists;
  let saved = false;
  try {
    saved = diskStore.save(next);
  } catch (err) {
    log.warn(`歌單寫入失敗: ${err.message}`);
    if (_errorReporter) _errorReporter({ area: '歌單保存', message: err.message });
  }
  if (saved) {
    playlists = next;
    // 這次也已存下原本 debounce 中的編輯；若失敗則保留其計時器。
    if (_saveTimer) clearTimeout(_saveTimer);
    _saveTimer = null;
  }
  for (const [index, { item, resolve }] of batch.entries()) {
    // 首筆帶完整清單更新訊號，同一批只廣播一次。
    resolve(saved
      ? { ok: true, playlist: clone(item), broadcast: index === 0 }
      : { ok: false, error: 'save_failed' });
  }
  return saved;
}

function clone(item) {
  return { ...item, trackIds: item.trackIds.slice() };
}

function list() {
  return playlists.map(clone);
}

function get(id) {
  const found = playlists.find((item) => item.id === String(id || ''));
  return found ? clone(found) : null;
}

function editPlaylist(item, changes, persist) {
  const updatedAt = Date.now();
  if (!persist) {
    Object.assign(item, changes, { updatedAt });
    scheduleSave();
    return item;
  }
  const updated = { ...item, ...changes, updatedAt };
  const next = playlists.map((entry) => entry === item ? updated : entry);
  return commitPlaylists(next) ? updated : null;
}

/** @returns {{ok:true, playlist:object}|{ok:false, error:string}} */
function prepareCreation({ name, trackIds } = {}) {
  const cleaned = cleanName(name);
  if (!cleaned) return { ok: false, error: 'name_required' };
  if (playlists.length + pendingCreations.length >= MAX_PLAYLISTS) return { ok: false, error: 'too_many_playlists' };
  const now = Date.now();
  const item = {
    id: crypto.randomBytes(8).toString('hex'),
    name: cleaned,
    trackIds: cleanTrackIds(trackIds),
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, item };
}

function create(input) {
  const prepared = prepareCreation(input);
  if (!prepared.ok) return prepared;
  playlists.push(prepared.item);
  scheduleSave();
  return { ok: true, playlist: clone(prepared.item) };
}

async function createPersisted(input) {
  const prepared = prepareCreation(input);
  if (!prepared.ok) return prepared;
  return new Promise((resolve) => {
    pendingCreations.push({ item: prepared.item, resolve });
    if (!_creationTimer) _creationTimer = setTimeout(flushCreationsAndEdits, CREATE_BATCH_MS);
  });
}

function rename(id, name, { persist = false } = {}) {
  const item = playlists.find((entry) => entry.id === String(id || ''));
  if (!item) return { ok: false, error: 'not_found' };
  const cleaned = cleanName(name);
  if (!cleaned) return { ok: false, error: 'name_required' };
  const updated = editPlaylist(item, { name: cleaned }, persist);
  if (!updated) return { ok: false, error: 'save_failed' };
  return { ok: true, playlist: clone(updated) };
}

function remove(id) {
  const index = playlists.findIndex((entry) => entry.id === String(id || ''));
  if (index === -1) return { ok: false, error: 'not_found' };
  playlists.splice(index, 1);
  scheduleSave();
  return { ok: true };
}

// 先保存使用者的編輯或刪除，再發布。寫入失敗時保留目前清單與其他操作的計時器。
function commitPlaylists(next) {
  try {
    if (!diskStore.save(next)) return false;
  } catch (_) {
    log.warn('收藏歌單未能儲存 [SAVED_PLAYLIST_SAVE_FAILED]');
    return false;
  }
  playlists = next;
  // 同一份快照已包含其他已公布的編輯；待建立的歌單仍由自己的批次保存。
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = null;
  return true;
}

function removePersisted(id) {
  const key = String(id || '');
  const next = playlists.filter((item) => item.id !== key);
  if (next.length === playlists.length) return { ok: false, error: 'not_found' };
  return commitPlaylists(next) ? { ok: true } : { ok: false, error: 'save_failed' };
}

/** 附加到末端；已在歌單裡的 id 略過（歌單內不重複）。 */
function addTracks(id, trackIds, { persist = false } = {}) {
  const item = playlists.find((entry) => entry.id === String(id || ''));
  if (!item) return { ok: false, error: 'not_found' };
  const existing = new Set(item.trackIds);
  const incoming = cleanTrackIds(trackIds).filter((trackId) => !existing.has(trackId));
  const accepted = incoming.slice(0, MAX_TRACKS_PER_PLAYLIST - item.trackIds.length);
  const added = accepted.length;
  const updated = added ? editPlaylist(item, { trackIds: item.trackIds.concat(accepted) }, persist) : item;
  if (!updated) return { ok: false, error: 'save_failed' };
  // 部分加入時回報已實際接受的首數與歌單，讓面板有正確的資料可同步。
  const playlist = clone(updated);
  if (added < incoming.length) return { ok: false, error: 'playlist_full', added, playlist };
  return { ok: true, added, playlist };
}

function removeTracks(id, trackIds, { persist = false } = {}) {
  const item = playlists.find((entry) => entry.id === String(id || ''));
  if (!item) return { ok: false, error: 'not_found' };
  const drop = new Set(cleanTrackIds(trackIds));
  const remaining = item.trackIds.filter((trackId) => !drop.has(trackId));
  const removed = item.trackIds.length - remaining.length;
  const updated = removed ? editPlaylist(item, { trackIds: remaining }, persist) : item;
  if (!updated) return { ok: false, error: 'save_failed' };
  return { ok: true, removed, playlist: clone(updated) };
}

/**
 * 整份重排：只接受既有 id 的排列；不認識的 id 丟掉、漏掉的既有 id 依原順序補在末端。
 * 面板拖曳時只看得到「還在媒體庫」的那些，已不在庫的 id 會經由這條補回去不遺失。
 */
function setOrder(id, trackIds, { persist = false } = {}) {
  const item = playlists.find((entry) => entry.id === String(id || ''));
  if (!item) return { ok: false, error: 'not_found' };
  const existing = new Set(item.trackIds);
  const ordered = cleanTrackIds(trackIds).filter((trackId) => existing.has(trackId));
  const placed = new Set(ordered);
  for (const trackId of item.trackIds) if (!placed.has(trackId)) ordered.push(trackId);
  const changed = ordered.some((trackId, index) => item.trackIds[index] !== trackId);
  const updated = changed ? editPlaylist(item, { trackIds: ordered }, persist) : item;
  if (!updated) return { ok: false, error: 'save_failed' };
  return { ok: true, changed, playlist: clone(updated) };
}

/** 媒體庫刪歌／清空後同步：把不再存在的 id 從所有歌單移除。傳 null 代表全部清掉。 */
function pruneTrackIds(removedIds) {
  const drop = removedIds === null ? null : new Set(cleanTrackIds(removedIds));
  let changed = 0;
  for (const item of playlists) {
    const before = item.trackIds.length;
    item.trackIds = drop === null ? [] : item.trackIds.filter((trackId) => !drop.has(trackId));
    if (item.trackIds.length !== before) { item.updatedAt = Date.now(); changed++; }
  }
  // 仍未公佈的建立也必須遵守媒體庫刪歌與清空。
  for (const { item } of pendingCreations) {
    item.trackIds = drop === null ? [] : item.trackIds.filter((trackId) => !drop.has(trackId));
  }
  if (changed) scheduleSave();
  return changed;
}

require('../utils/exit-hooks').onExit(() => { if (_saveTimer || _creationTimer) { try { saveNow(); } catch (e) { /* 靜默 */ } } });

function setErrorReporter(fn) { _errorReporter = typeof fn === 'function' ? fn : null; }

module.exports = {
  list, get, create, createPersisted, rename, remove, removePersisted, addTracks, removeTracks, setOrder, pruneTrackIds,
  saveNow, setErrorReporter,
  MAX_PLAYLISTS, MAX_NAME_LENGTH, MAX_TRACKS_PER_PLAYLIST,
};
