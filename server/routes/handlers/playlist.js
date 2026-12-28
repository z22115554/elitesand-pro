/**
 * 播放清單 socket 事件：增刪改排序 + JSON 匯出匯入。
 */

const { createHash } = require('node:crypto');
const { createLogger } = require('../../utils/logger');
const { emitToAccessRooms, emitToControlClients } = require('../../utils/socket-broadcast');
const playlistExportStore = require('../../services/playlist-export-store');
const libraryStore = require('../../services/library-store');
const lyricOffsetSync = require('../../services/lyric-offset-sync');
const { sanitizeTrack, sanitizePlaylist, MAX_PLAYLIST_SIZE, assignFreshEntryIds, ensureEntryIds, lrcDefaultOffset } = require('../../utils/track-schema');

const log = createLogger('Socket');

// 與 handlers/playback.js 的 romanization:mode 同一份白名單。
const VALID_ROMANIZATION_MODES = ['original', 'romanized', 'both', 'xieyin', 'full'];

/**
 * 新加入清單、本機還沒有這首歌校正記憶時，去問一次社群建議的偏移值當預設。
 * 使用者自己調過（trackOffsets 已有記錄）的一律不覆蓋；查詢期間使用者也可能自己調了，
 * 拿到回應時要再檢查一次同一個條件，避免用舊建議蓋掉使用者剛做的調整。
 */
async function applyCommunityOffsetSuggestion(ctx, io, track) {
  if (!track || !track.id || ctx.trackOffsets.has(track.id)) return;
  // 歌詞檔自帶 [offset:] 的先用它（同一份歌詞的社群建議也是以它為基準算出來的）。
  const fileOffset = lrcDefaultOffset(track);
  if (fileOffset) {
    ctx.trackOffsets.set(track.id, fileOffset);
    if (ctx.playState.currentTrack && ctx.playState.currentTrack.id === track.id) ctx.playState.currentOffset = fileOffset;
    io.emit('offset:update', { trackId: track.id, offset: fileOffset });
    ctx.persistState();
    return;
  }
  const { id, entryId, lyrics } = track;
  const key = lyricOffsetSync.lyricsKeyFor(track);
  const result = await lyricOffsetSync.getSuggestedOffset(id, key).catch(() => null);
  if (!result || typeof result.suggestedOffsetMs !== 'number' || ctx.trackOffsets.has(id)) return;

  // 查詢期間可能已經升級逐字或手選同一來源的另一版；排序也會複製原列。
  // 只接受仍在清單、且當下實際歌詞與查詢時相同的建議。不比 parsedLyrics，
  // 因為羅馬化會更新它，卻不會換掉原詞或唱點。
  const { playlist, currentTrack } = ctx.playState;
  const row = playlist.includes(track) ? track : entryId && playlist.find(t => t?.entryId === entryId);
  const sameLyrics = t => t.lyrics === lyrics && lyricOffsetSync.lyricsKeyFor(t) === key;
  if (!row || row.id !== id || !sameLyrics(row)) return;
  if (currentTrack?.id === id && !sameLyrics(currentTrack)) return;
  const manual = ctx.manualLyricsCache?.get(id);
  if (manual && !sameLyrics({ lyrics: manual.lyrics, lyricsType: manual.lyricsType, lyricsSource: manual.source })) return;

  ctx.trackOffsets.set(id, result.suggestedOffsetMs);
  if (currentTrack?.id === id) ctx.playState.currentOffset = result.suggestedOffsetMs;
  io.emit('offset:update', { trackId: id, offset: result.suggestedOffsetMs });
  ctx.persistState();
}

/** 已唱歌單存的是唱當下的歌名副本：清單裡改了名字，同一首（同 id）已唱過的那幾筆也換成新名字。 */
function syncNamesToSession(session, tracks, changedFields = null) {
  if (!session || !Array.isArray(session.songs) || !session.songs.length) return false;
  const names = new Map();
  for (const track of tracks || []) {
    if (track && track.id && track.title) {
      const next = {};
      if (!changedFields || changedFields.includes('title')) next.title = track.title;
      if (!changedFields || changedFields.includes('artist')) next.artist = track.artist || '';
      names.set(String(track.id), next);
    }
  }
  let changed = false;
  session.songs = session.songs.map((song) => {
    const next = song && names.get(String(song.id));
    if (!next || ((!Object.hasOwn(next, 'title') || song.title === next.title)
      && (!Object.hasOwn(next, 'artist') || (song.artist || '') === next.artist))) return song;
    changed = true;
    return { ...song, ...next };
  });
  return changed;
}

// 單曲唱完以最後唱過的列當游標；一首歌排了多次時，已有 entryId 就只認那一列。
function nextInsertionCursor({ playlist, currentTrack, lastPlayedEntryId }) {
  if (!currentTrack) {
    return lastPlayedEntryId ? playlist.findIndex((track) => track?.entryId === lastPlayedEntryId) : -1;
  }
  const exactIndex = playlist.indexOf(currentTrack);
  if (exactIndex >= 0) return exactIndex;
  if (currentTrack.entryId) return playlist.findIndex((track) => track?.entryId === currentTrack.entryId);
  return currentTrack.id ? playlist.findIndex((track) => track?.id === currentTrack.id) : -1;
}

function publishPlaylistChange(ctx, io, onPlaylistChanged) {
  const playlist = ctx.getPublicPlaylist();
  emitToAccessRooms(io, 'playlist:update', playlist, ctx.getReadOnlyPlaylist?.() ?? []);
  onPlaylistChanged?.();
  ctx.emitSetlist();
  ctx.broadcastState();
  ctx.persistState();
  return playlist;
}

function insertPlaylistRows(ctx, io, cleanTracks, { next = false, onPlaylistChanged, onInserted, twitchRequestId = null } = {}) {
  const { playState } = ctx;
  // The same Twitch approval can lose its ACK or be retried using the other button.
  // Tie its canonical playlist row to the request, not the song (which may be queued twice).
  const key = twitchRequestId
    ? 'twp-' + createHash('sha256').update(twitchRequestId).digest('hex').slice(0, 32)
    : null;
  if (key) {
    const index = playState.playlist.findIndex((t) => t?.entryId === key + '-next' || t?.entryId === key + '-end');
    if (index >= 0) {
      const row = playState.playlist[index];
      if (row.id !== cleanTracks[0]?.id) return { ok: false, code: 'PLAYLIST_REQUEST_TRACK_CHANGED' };
      const placement = row.entryId.endsWith('-next') ? 'next' : 'end';
      const result = { ok: true, tracks: [row], insertAt: index, placement, replayed: true };
      onInserted?.(result, ctx.getPublicPlaylist());
      return result;
    }
  }
  const capacity = Math.max(0, MAX_PLAYLIST_SIZE - playState.playlist.length);
  const tracks = assignFreshEntryIds(cleanTracks.slice(0, next ? Math.min(1, capacity) : capacity));
  if (!tracks.length) return { ok: false, error: `播放清單已達 ${MAX_PLAYLIST_SIZE} 首上限` };

  const cursor = next ? nextInsertionCursor(playState) : -1;
  const insertAt = cursor < 0 ? playState.playlist.length : cursor + 1;
  const placement = cursor < 0 ? 'end' : 'next';
  if (key) tracks[0] = { ...tracks[0], entryId: key + '-' + placement };
  playState.playlist.splice(insertAt, 0, ...tracks);
  const result = { ok: true, tracks, insertAt, placement };
  const playlist = publishPlaylistChange(ctx, io, onPlaylistChanged);
  onInserted?.(result, playlist);
  for (const track of tracks) {
    applyCommunityOffsetSuggestion(ctx, io, track)
      .catch((error) => log.warn(`歌詞偏移建議值套用失敗：${error.message}`));
  }
  return result;
}

/**
 * 播放清單改名（或任何 title/artist 變動）同步回媒體庫，讓兩邊名稱一致。
 * updateMeta 只更新「已存在」的記錄，不會無中生有；只在名稱真的不同時才寫，避免無謂存檔。
 */
function syncNamesToLibrary(tracks, changedFields = null) {
  let changed = false;
  for (const track of tracks) {
    if (!track || !track.id) continue;
    const entry = libraryStore.peekEntry(track.id); // 只比對名稱，不必讀歌詞檔
    if (!entry) continue;
    const artist = track.artist || '';
    if (changedFields) {
      const patch = {};
      if (changedFields.includes('title') && entry.title !== track.title) patch.title = track.title;
      if (changedFields.includes('artist')) {
        if ((entry.artist || '') !== artist) patch.artist = artist;
        if (entry.needsArtistConfirmation !== track.needsArtistConfirmation) patch.needsArtistConfirmation = track.needsArtistConfirmation;
        if (entry.artistConfidence !== track.artistConfidence) patch.artistConfidence = track.artistConfidence;
      }
      if (Object.keys(patch).length) {
        libraryStore.updateMeta(track.id, patch);
        changed = true;
      }
      continue;
    }
    if (entry.title !== track.title || (entry.artist || '') !== artist || entry.performer !== track.performer) {
      libraryStore.updateMeta(track.id, { title: track.title, artist, performer: track.performer || '',
        needsArtistConfirmation: !artist, artistConfidence: artist ? 1 : (track.artistConfidence || 0) });
      changed = true;
    }
  }
  return changed;
}

// playlist:update 是「排序＋面板允許的名稱編輯」契約，不是完整 Track PUT。
// 2000 首同步已改成窄摘要，因此回寫時要以 server 完整 track 為基底，否則 sanitizeTrack()
// 對摘要缺欄位補的 null/default 會洗掉音檔、AI stems、歌詞、LUFS 等權威資料。
function mergePlaylistSummaryWithExisting(cleanPlaylist, previousPlaylist) {
  const previousByEntryId = new Map();
  const previousById = new Map();
  for (const track of previousPlaylist) {
    if (!track) continue;
    if (track.entryId) previousByEntryId.set(track.entryId, track);
    if (track.id && !previousById.has(track.id)) previousById.set(track.id, track);
  }
  // 同曲多列可以各有別名。純排序／移除沒有改名意圖，不能用最後一列覆蓋曲庫和已唱紀錄。
  // 只有新舊列身分都明確且一對一、名稱完全未改才略過；舊面板缺 entryId 仍走原本同步。
  let needsNameSync = previousByEntryId.size !== previousPlaylist.length;
  const seen = new Set();
  const tracks = cleanPlaylist.map((track) => {
    const exact = track.entryId && previousByEntryId.get(track.entryId);
    const previous = exact || previousById.get(track.id);
    if (!exact || exact.id !== track.id || seen.has(track.entryId)) needsNameSync = true;
    seen.add(track.entryId);
    if (!previous) return track;
    const artistChanged = (track.artist || '') !== (previous.artist || '');
    if (track.title !== previous.title || artistChanged || (track.performer || '') !== (previous.performer || '')) needsNameSync = true;
    // Preserve deferred word lyrics while reordering summaries. Spreading the
    // track would invoke its getter for every song in a large restored playlist.
    const merged = Object.defineProperties({}, Object.getOwnPropertyDescriptors(previous));
    return Object.assign(merged, {
      // 這些是目前 UI 明確允許透過 playlist:update 改動的欄位。
      entryId: track.entryId || previous.entryId,
      title: track.title,
      artist: track.artist,
      performer: track.performer || '',
      // sanitizeTrack() 對精簡摘要缺少的欄位會補預設值；單純拖曳排序時不可因此
      // 把既有歌手判定的信心值洗回 0。只有使用者真的改了 artist 才重算這兩欄。
      needsArtistConfirmation: artistChanged ? !track.artist : previous.needsArtistConfirmation,
      artistConfidence: artistChanged ? (track.artist ? 1 : 0) : previous.artistConfidence,
    });
  });
  return { tracks, needsNameSync };
}

/**
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 * @param {ReturnType<import('../../state/app-state').createAppState>} ctx
 */
function registerPlaylistHandlers(io, socket, ctx, { onPlaylistChanged = () => {} } = {}) {
  const {
    playState, trackOffsets, manualLyricsCache,
    getPublicPlaylist, reconcilePlaybackProgress,
  } = ctx;

  socket.on('playlist:update', (playlist, ack) => {
    const clean = sanitizePlaylist(playlist);
    if (!clean && playlist?.kind === 'move-row') { applyDragMove(playlist, ack); return; }
    if (!clean) { log.warn('playlist:update 收到非陣列資料'); if (typeof ack === 'function') ack({ ok: false, error: '播放清單格式無效' }); return; }
    const { tracks, needsNameSync } = mergePlaylistSummaryWithExisting(clean, playState.playlist);
    const preserved = ensureEntryIds(tracks);
    playState.playlist = preserved;
    if (typeof reconcilePlaybackProgress === 'function') reconcilePlaybackProgress();
    if (needsNameSync || clean.length !== playlist.length) {
      if (syncNamesToLibrary(preserved)) emitToControlClients(io, 'library:list', libraryStore.getLibrarySummary());
      syncNamesToSession(ctx.session, preserved);
    }
    publishPlaylistChange(ctx, io, onPlaylistChanged);
    if (typeof ack === 'function') ack({ ok: true, playlist: getPublicPlaylist() });
  });

  // 只以位移更新現有列；不接受用戶端提供的歌名、檔案或完整曲目。
  function applyDragMove(playlist, ack) {
    const { order, from, to } = playlist;
    const rows = playState.playlist;
    if (!Array.isArray(order) || order.length !== rows.length || order.length > MAX_PLAYLIST_SIZE
        || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= rows.length || to >= rows.length
        || !order.every((key, i) => rows[i] && key === (rows[i].entryId ? 'e:' + rows[i].entryId : 's:' + rows[i].id))) {
      if (typeof ack === 'function') ack({ ok: false, code: 'PLAYLIST_ORDER_CHANGED' });
      return;
    }
    // 舊狀態可能有重複的歌曲卻都沒有 entryId；不能靠相同的 key 分辨兩次點歌。
    if (new Set(order).size !== order.length) {
      if (typeof ack === 'function') ack({ ok: false, code: 'PLAYLIST_ORDER_AMBIGUOUS' });
      return;
    }
    if (from !== to) {
      const [moved] = rows.splice(from, 1);
      rows.splice(to, 0, moved);
      publishPlaylistChange(ctx, io, onPlaylistChanged);
    }
    if (typeof ack === 'function') ack({ ok: true });
  }

  function twitchPlacementInput(payload) {
    if (socket.clientType !== 'controller'
        || typeof payload?.twitchRequestId !== 'string'
        || !/^[A-Za-z0-9:_-]{1,160}$/.test(payload.twitchRequestId)) return null;
    return payload.twitchRequestId;
  }

  // A name edit must never replace the queue with a desktop snapshot.
  socket.on('playlist:rename-row', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const { entryId, title, artist } = payload || {};
    const fields = payload?.changedFields;
    const scoped = !!payload && Object.hasOwn(payload, 'changedFields');
    if (typeof entryId !== 'string' || !entryId || entryId.length > 100
      || (scoped && (!Array.isArray(fields) || !fields.length || fields.length > 2
        || new Set(fields).size !== fields.length || Array.from(fields).some(key => key !== 'title' && key !== 'artist')))
      || ((!scoped || fields.includes('title')) && typeof title !== 'string')
      || ((!scoped || fields.includes('artist')) && typeof artist !== 'string')) {
      reply({ ok: false, code: 'PLAYLIST_RENAME_INVALID' });
      return;
    }
    const track = playState.playlist.find(row => row?.entryId === entryId);
    if (!track) {
      reply({ ok: false, code: 'PLAYLIST_ROW_MISSING' });
      return;
    }
    // Resolve fields not edited from the authoritative row (never the open dialog's old snapshot).
    const editTitle = !scoped || fields.includes('title');
    const editArtist = !scoped || fields.includes('artist');
    const clean = sanitizeTrack({
      id: track.id,
      title: editTitle ? title : track.title,
      artist: editArtist ? (scoped ? artist.trim() : artist) : track.artist,
    });
    if (!clean) {
      reply({ ok: false, code: 'PLAYLIST_RENAME_INVALID' });
      return;
    }
    const names = {};
    if (editTitle) names.title = clean.title;
    if (editArtist) {
      names.artist = clean.artist;
      names.needsArtistConfirmation = !clean.artist;
      names.artistConfidence = clean.artist ? 1 : 0;
    }
    Object.assign(track, names);
    const current = playState.currentTrack;
    const matchesCurrent = current && (current.entryId
      ? current.entryId === entryId
      : current.id === track.id && playState.playlist.find(row => row?.id === track.id) === track);
    if (matchesCurrent) Object.assign(current, names);
    const changedFields = scoped ? fields : null;
    if (syncNamesToLibrary([track], changedFields)) emitToControlClients(io, 'library:list', libraryStore.getLibrarySummary());
    syncNamesToSession(ctx.session, [track], changedFields);
    publishPlaylistChange(ctx, io, onPlaylistChanged);
    reply({ ok: true });
  });

  socket.on('playlist:add', (tracks, ack) => {
    const reply = typeof ack === 'function' ? ack : undefined;
    const wrapped = tracks && !Array.isArray(tracks) && Object.hasOwn(tracks, 'twitchRequestId');
    const twitchRequestId = wrapped ? twitchPlacementInput(tracks) : null;
    const input = wrapped ? tracks.tracks : tracks;
    const clean = sanitizePlaylist(input);
    if (!clean || (wrapped && (!twitchRequestId || !Array.isArray(input) || input.length !== 1 || clean.length !== 1))) {
      log.warn('playlist:add 收到非陣列資料');
      reply?.({ ok: false, error: '播放清單格式無效' });
      return;
    }
    const result = insertPlaylistRows(ctx, io, clean, {
      onPlaylistChanged, twitchRequestId,
      onInserted({ tracks: added, insertAt, placement, replayed }, playlist) {
        const rows = playlist.slice(insertAt, insertAt + added.length);
        reply?.({ ok: true, added: added.length, tracks: rows, ...(twitchRequestId && { insertAt, placement, track: rows[0], replayed: !!replayed }) });
      },
    });
    if (!result.ok) reply?.(result);
  });

  socket.on('playlist:insert-next', (track, ack) => {
    const reply = typeof ack === 'function' ? ack : undefined;
    const wrapped = track && Object.hasOwn(track, 'twitchRequestId');
    const twitchRequestId = wrapped ? twitchPlacementInput(track) : null;
    const clean = sanitizePlaylist([wrapped ? track.track : track]);
    if (!clean.length || (wrapped && !twitchRequestId)) {
      reply?.({ ok: false, error: '歌曲資料無效，無法插播' });
      return;
    }
    const result = insertPlaylistRows(ctx, io, clean, {
      next: true,
      onPlaylistChanged, twitchRequestId,
      onInserted({ tracks: [insertedTrack], insertAt, placement, replayed }) {
        reply?.({ ok: true, insertAt, placement, track: insertedTrack, ...(twitchRequestId && { replayed: !!replayed }) });
      },
    });
    if (!result.ok) reply?.(result);
  });

  // 目前面板不用這條（改用整份 playlist:update，見 app-playlist.js 的註解），但它仍是
  // 任何 controller/remote 都能呼叫的事件。只用 id 過濾會把「同一首歌在這場加了兩次」
  // 的兩列一起刪掉——entryId 存在的唯一理由就是分辨這種重複列（見 track-schema.js）。
  // 相容寫法：仍接受純字串 trackId（舊語意），另外接受 { entryId } 精準刪一列。
  function finishPlaylistRemoval() {
    if (typeof reconcilePlaybackProgress === 'function') reconcilePlaybackProgress();
    // 從播放清單移除不等於刪除歌曲記憶。offset / 手動歌詞仍以 track.id
    // 保留在 state.json，日後從媒體庫或重新匯入同一首歌時自動恢復。
    // 只有使用者明確執行歌詞／同步重設時才應清除對應資料。
    publishPlaylistChange(ctx, io, onPlaylistChanged);
  }

  socket.on('playlist:remove', (payload) => {
    const entryId = payload && typeof payload === 'object' ? payload.entryId : null;
    const trackId = payload && typeof payload === 'object' ? payload.trackId : payload;
    if (typeof entryId === 'string' && entryId) {
      playState.playlist = playState.playlist.filter((t) => t.entryId !== entryId);
    } else {
      playState.playlist = playState.playlist.filter((t) => t.id !== trackId);
    }
    finishPlaylistRemoval();
  });

  // Desktop non-current rows are changed by their stable playlist identity,
  // not by replacing the whole list with a snapshot taken on one client.
  socket.on('playlist:remove-row', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const { entryId } = payload || {};
    if (typeof entryId !== 'string' || !entryId) {
      reply({ ok: false, code: 'PLAYLIST_ROW_INVALID' });
      return;
    }
    const index = playState.playlist.findIndex(track => track?.entryId === entryId);
    if (index === -1) {
      reply({ ok: false, code: 'PLAYLIST_ROW_MISSING' });
      return;
    }
    const track = playState.playlist[index];
    const current = playState.currentTrack;
    if (current && (current.entryId ? current.entryId === entryId : current.id === track.id)) {
      reply({ ok: false, code: 'PLAYLIST_ROW_CURRENT' });
      return;
    }
    playState.playlist.splice(index, 1);
    finishPlaylistRemoval();
    reply({ ok: true });
  });

  function buildExportData() {
    // 既有 offset: 0 同時代表「沒調過」與「明確設成零」；另記後者，不改舊匯出格式。
    const zeroOffsetTrackIds = [...new Set(playState.playlist
      .filter((track) => trackOffsets.get(track.id) === 0)
      .map((track) => track.id))];
    return {
      version: '5.0',
      timestamp: Date.now(),
      playlist: playState.playlist.map(track => ({
        ...track,
        offset: trackOffsets.get(track.id) || 0,
        manualLyrics: manualLyricsCache.has(track.id)
          ? manualLyricsCache.get(track.id)
          : null,
      })),
      ...(zeroOffsetTrackIds.length ? { zeroOffsetTrackIds } : {}),
      currentTrackIndex: playState.playlist.findIndex(
        t => playState.currentTrack && (
          playState.currentTrack.entryId
            ? t.entryId === playState.currentTrack.entryId
            : t.id === playState.currentTrack.id
        )
      ),
      style: playState.style,
      romanizationMode: playState.romanizationMode,
    };
  }

  // 匯出播放清單為 JSON（回傳給前端自行下載存檔）
  // 注意：前端用 SocketClient.sendWithCallback('playlist:export', null, cb) 呼叫，
  // 等於 socket.emit('playlist:export', null, ackFn)——會送兩個參數，callback（ack）
  // 是「第二個」參數，不是第一個。之前這裡只宣告一個參數會把 callback 誤綁到 null，
  // 導致 ack 永遠沒被呼叫、前端 sendWithCallback 的回呼永遠不會觸發（匯出按鈕「沒反應」）。
  socket.on('playlist:export', (_data, callback) => {
    const exportData = buildExportData();
    log.info('播放清單匯出');
    if (typeof callback === 'function') {
      callback(exportData);
    } else {
      socket.emit('playlist:exported', exportData);
    }
  });

  // ─── 匯出/匯入改走伺服器固定資料夾（使用者要求：不跳系統檔案總管）───
  // 匯出：App 內跳「取名」小視窗，確認後存進 data/playlist-exports/，不經瀏覽器下載。
  // 匯入：App 內跳「選擇清單」，直接列出這個資料夾裡有什麼，不跳系統「開啟檔案」視窗。

  // 存一份具名的匯出檔到伺服器固定資料夾
  socket.on('playlist:export-save', (name, callback) => {
    try {
      const filename = playlistExportStore.save(name, buildExportData());
      if (typeof callback === 'function') callback({ ok: true, filename });
    } catch (e) {
      if (e.code === 'PLAYLIST_EXPORT_NAME_UNVERIFIED') {
        log.warn('playlist:export-save PLAYLIST_EXPORT_NAME_UNVERIFIED');
        if (typeof callback === 'function') callback({ ok: false, code: e.code, error: e.message });
        return;
      }
      log.warn(`playlist:export-save 失敗: ${e.message}`);
      if (typeof callback === 'function') callback({ ok: false, error: e.message });
    }
  });

  // 列出伺服器固定資料夾裡所有已匯出的播放清單
  socket.on('playlist:export-list', (_data, callback) => {
    const files = playlistExportStore.list();
    if (typeof callback === 'function') callback(files);
  });

  // 讀取指定的匯出檔內容（供選擇後直接匯入）
  socket.on('playlist:export-load', (filename, callback) => {
    const data = playlistExportStore.load(filename);
    if (typeof callback === 'function') callback(data);
  });

  // 匯入播放清單
  function importPlaylist(data, ack) {
    if (!data || !Array.isArray(data.playlist)) {
      log.warn('playlist:import 收到無效的資料格式');
      if (typeof ack === 'function') ack({ ok: false, error: '無效的播放清單格式' }); return;
    }

    // 驗證播放清單長度上限。
    if (data.playlist.length > MAX_PLAYLIST_SIZE) {
      log.warn(`playlist:import 播放清單過大: ${data.playlist.length} 首 (上限 ${MAX_PLAYLIST_SIZE})`);
      if (typeof ack === 'function') ack({ ok: false, error: `播放清單超過 ${MAX_PLAYLIST_SIZE} 首上限` }); return;
    }

    const clean = sanitizePlaylist(data.playlist);
    // 檔案含有歌曲列卻沒有一首可用時，不能把損壞的匯出當成刻意匯入空清單。
    if (!clean || (data.playlist.length > 0 && clean.length === 0)) {
      if (typeof ack === 'function') ack({ ok: false, error: '播放清單內容無效' });
      return;
    }
    // 匯入整份清單一律視為全新的列（就算是重新匯入自己先前匯出的檔案），
    // 避免不同來源匯入的 entryId 剛好相同造成混淆。
    const unload = !!playState.currentTrack || !!playState.isPlaying;
    if (unload) ctx.onChristmasPlaybackChange?.();
    playState.playlist = assignFreshEntryIds(clean);
    if (playState.playedEntryIds instanceof Set) playState.playedEntryIds.clear();
    playState.lastPlayedEntryId = null;
    playState.currentTrack = null;
    playState.currentTrackStarted = false;
    playState.isPlaying = false;
    playState.currentTime = 0;

    // 舊檔案裡的 offset: 0 不足以確認是否有覆寫，維持原本略過零值的行為。
    const zeroOffsets = new Set(Array.isArray(data.zeroOffsetTrackIds)
      ? data.zeroOffsetTrackIds.slice(0, MAX_PLAYLIST_SIZE) : []);
    for (const track of clean) {
      if (track.offset || zeroOffsets.has(track.id)) {
        trackOffsets.set(track.id, track.offset);
      }
      if (track.manualLyrics) {
        manualLyricsCache.set(track.id, track.manualLyrics);
      }
    }

    // 恢復風格設定。匯入檔是使用者可自行編輯的 JSON，驗證標準必須跟 style:change／
    // romanization:mode 兩個 socket 事件一致（見 handlers/playback.js）——否則手改過的
    // 清單能把非法值寫進 playState 並廣播到顯示端，症狀是「重開程式就好」的難查 bug。
    if (typeof data.style === 'string' && data.style) playState.style = data.style;
    if (VALID_ROMANIZATION_MODES.includes(data.romanizationMode)) {
      playState.romanizationMode = data.romanizationMode;
    }

    // The new list takes over only after validation. Live controllers must dispose
    // their old sources; a separate player-mode output is not the live queue.
    if (unload) {
      const stop = { reason: 'playlist-import', playedEntryIds: [], lastPlayedEntryId: null };
      if (ctx.playerMode?.isActive?.()) emitToControlClients(io, 'play:stop', stop);
      else {
        ctx.overlayShow?.onTrackChanged();
        ctx.overlayShow?.setSongState?.(false, 'end');
        io.emit('play:stop', stop);
      }
    }
    publishPlaylistChange(ctx, io, onPlaylistChanged);
    log.info(`播放清單匯入完成: ${playState.playlist.length} 首`);
    if (typeof ack === 'function') ack({ ok: true, playlist: getPublicPlaylist(), currentTrackIndex: -1 });
  }
  socket.on('playlist:import', importPlaylist);
  socket.on('playlist:import-saved', (filename, ack) => {
    try { importPlaylist(playlistExportStore.load(filename), ack); }
    catch (error) { if (typeof ack === 'function') ack({ ok: false, error: error.message }); }
  });
}

// 公開點歌核准使用同一條插入流程，保留核准事件的回覆格式。
function insertTracksIntoPlaylist(ctx, io, tracks, { mode = 'add' } = {}) {
  const next = mode === 'insert-next';
  const clean = sanitizePlaylist(tracks);
  if (!clean?.length) {
    return { ok: false, error: next ? '歌曲資料無效，無法插播' : '播放清單格式無效' };
  }
  const result = insertPlaylistRows(ctx, io, clean, { next });
  return result.ok ? { ok: true, tracks: result.tracks, placement: result.placement } : result;
}

module.exports = registerPlaylistHandlers;
// 供其他 handler（如 library.js 的 savedPlaylists:load）重用：任何把新歌加進即時
// playState.playlist 的路徑，都該套上同一份「有社群偏移建議就自動帶入」邏輯，
// 不要各自重寫一份 push/broadcast/persist 而漏掉這一步。
module.exports.applyCommunityOffsetSuggestion = applyCommunityOffsetSuggestion;
module.exports.insertTracksIntoPlaylist = insertTracksIntoPlaylist;

