'use strict';

const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { after, test } = require('node:test');

const runtime = mkdtempSync(join(tmpdir(), 'elitesand-playlist-properties-'));
process.env.ELITESAND_DATA_DIR = join(runtime, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = join(runtime, 'downloads');
process.env.ELITESAND_LOGS_DIR = join(runtime, 'logs');
after(() => rmSync(runtime, { recursive: true, force: true }));

const register = require('../server/routes/handlers/playlist');
const { insertTracksIntoPlaylist } = register;
const { MAX_PLAYLIST_SIZE } = require('../server/utils/track-schema');
const { ONE_TIME_FIX_NAMES } = require('../server/services/state-migrations');
const registerSetlist = require('../server/routes/handlers/setlist');
const { loadPlaylist, loadState } = require('./helpers/runtime-audit-fixtures');

function randomFrom(seed) {
  return (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % bound;
  };
}

function fixture(rows, { currentTrack, lastPlayedEntryId, knownOffsets = [] } = {}) {
  const handlers = new Map();
  const calls = [];
  const broadcasts = [];
  const playState = { playlist: rows.slice(), currentTrack, lastPlayedEntryId };
  let summaryReads = 0;
  const io = {
    to(room) {
      return { emit(event, payload) { broadcasts.push({ room, event, payload }); calls.push(room); } };
    },
    emit(event) { calls.push(event); },
  };
  const ctx = {
    playState,
    trackOffsets: new Map(knownOffsets.map(id => [id, 0])),
    getPublicPlaylist() {
      summaryReads++;
      return playState.playlist.map(({ id, title, entryId }) => ({ id, title, entryId }));
    },
    getReadOnlyPlaylist: () => [],
    emitSetlist() { calls.push('setlist'); },
    broadcastState() { calls.push('state'); },
    persistState() { calls.push('persist'); },
  };
  register(io, { on: (event, handler) => handlers.set(event, handler) }, ctx, {
    onPlaylistChanged() { calls.push('catalog'); },
  });
  return {
    ctx, calls, broadcasts,
    playlist: playState.playlist,
    summaryReads: () => summaryReads,
    socket(event, payload) {
      let reply;
      handlers.get(event)(payload, (value) => { calls.push('ack'); reply = value; });
      return reply;
    },
    approve(tracks, mode) { return insertTracksIntoPlaylist(ctx, io, tracks, { mode }); },
  };
}

function identities(rows) {
  return rows.map(({ id, title }) => ({ id, title }));
}

function assertNewRows(before, after, start, added, message) {
  const inserted = after.slice(start, start + added.length);
  assert.deepEqual(identities(inserted), identities(added), message);
  assert.deepEqual(after.slice(0, start).concat(after.slice(start + added.length)), before, message);
  const priorIds = new Set(before.map(({ entryId }) => entryId));
  for (const row of inserted) {
    assert.match(row.entryId, /^[a-f\d-]{36}$/, message);
    assert.ok(!priorIds.has(row.entryId), message);
    priorIds.add(row.entryId);
  }
  return inserted;
}

test('socket additions and approvals preserve order, repeated songs, and capacity', () => {
  const rand = randomFrom(0x40728);
  const capacityError = { ok: false, error: '播放清單已達 ' + MAX_PLAYLIST_SIZE + ' 首上限' };
  for (let trial = 0; trial < 120; trial++) {
    const room = trial % 3 === 0 ? rand(6) : MAX_PLAYLIST_SIZE - rand(16);
    const original = Array.from({ length: MAX_PLAYLIST_SIZE - room }, (_, index) => ({
      id: 'song-' + (index % 3), title: 'old-' + index, entryId: 'row-' + index,
    }));
    const tracks = Array.from({ length: rand(8) + 1 }, (_, index) => ({
      id: 'song-' + rand(3), title: 'added-' + index, entryId: 'row-' + index, lyrics: '[00:01]fixture',
    }));
    const fixtureOptions = { knownOffsets: tracks.map(({ id }) => id) };
    const socket = fixture(original, fixtureOptions);
    const approval = fixture(original, fixtureOptions);
    const ack = socket.socket('playlist:add', tracks);
    const publicResult = approval.approve(tracks, 'add');
    const label = 'seed 0x40728 trial ' + trial;
    const toAdd = tracks.slice(0, room);
    assert.ok(socket.playlist.length <= MAX_PLAYLIST_SIZE, label);
    if (!toAdd.length) {
      assert.deepEqual(ack, capacityError, label);
      assert.deepEqual(publicResult, capacityError, label);
      assert.deepEqual(socket.calls, ['ack'], label);
      assert.deepEqual(approval.calls, [], label);
      continue;
    }
    const added = assertNewRows(original, socket.playlist, original.length, toAdd, label);
    const approved = assertNewRows(original, approval.playlist, original.length, toAdd, label);
    assert.equal(publicResult.placement, 'end', label);
    assert.deepEqual(publicResult.tracks, approved, label);
    assert.deepEqual(ack, {
      ok: true, added: toAdd.length,
      tracks: added.map(({ id, title, entryId }) => ({ id, title, entryId })),
    }, label);
    assert.equal(socket.summaryReads(), 1, label);
    assert.deepEqual(ack.tracks, socket.broadcasts[0].payload.slice(original.length), label);
    assert.deepEqual(socket.broadcasts[1].payload, [], label);
  }
});

test('insert-next uses the exact playback row or last-played row across repeated songs', () => {
  const rand = randomFrom(0x80256);
  for (let trial = 0; trial < 180; trial++) {
    const original = Array.from({ length: 3 + rand(12) }, (_, index) => ({
      id: index < 2 ? 'repeat' : 'song-' + rand(3),
      title: 'track-' + index,
      entryId: 'row-' + index,
    }));
    const last = rand(original.length);
    const selected = 1 + rand(original.length - 1);
    const cases = [
      { currentTrack: { ...original[selected] }, cursor: selected },
      { currentTrack: { id: 'repeat', entryId: 'elsewhere' }, cursor: -1 },
      { currentTrack: { id: 'repeat' }, cursor: 0 },
      { currentTrack: null, cursor: last },
      { currentTrack: { id: 'outside' }, cursor: -1 },
      { currentTrack: original[selected], cursor: selected },
    ];
    const { currentTrack, cursor } = cases[trial % cases.length];
    const lastPlayedEntryId = original[last].entryId;
    const request = { id: 'repeat', title: 'Requested', entryId: original[0].entryId };
    const options = { currentTrack, lastPlayedEntryId, knownOffsets: [request.id] };
    const socket = fixture(original, options);
    const approval = fixture(original, options);
    const ack = socket.socket('playlist:insert-next', request);
    const publicResult = approval.approve([request], 'insert-next');
    const label = 'seed 0x80256 trial ' + trial;
    const position = cursor === -1 ? original.length : cursor + 1;
    const placement = cursor === -1 ? 'end' : 'next';
    const [inserted] = assertNewRows(original, socket.playlist, position, [request], label);
    const [approved] = assertNewRows(original, approval.playlist, position, [request], label);
    assert.deepEqual(ack, { ok: true, insertAt: position, placement, track: inserted }, label);
    assert.deepEqual(publicResult, { ok: true, placement, tracks: [approved] }, label);
  }
});

test('insertion emits and persists before acknowledgement, then applies file offset', () => {
  const song = { id: 'file-offset', title: 'Song', lrcOffset: 120 };
  const socket = fixture([]);
  const approval = fixture([]);
  assert.equal(socket.socket('playlist:add', [song]).ok, true);
  assert.equal(approval.approve([song], 'insert-next').ok, true);
  assert.deepEqual(socket.calls, [
    'access:control', 'access:read-only', 'catalog', 'setlist', 'state', 'persist', 'ack', 'offset:update', 'persist',
  ]);
  assert.deepEqual(approval.calls, [
    'access:control', 'access:read-only', 'setlist', 'state', 'persist', 'offset:update', 'persist',
  ]);
  assert.equal(socket.ctx.trackOffsets.get(song.id), 120);
  assert.equal(approval.ctx.trackOffsets.get(song.id), 120);
});

test('只套用仍屬於原歌詞版本的社群偏移，改名、重排或切歌不影響原曲', async (t) => {
  const sync = require('../server/services/lyric-offset-sync');
  const song = { id: 'OffsetTest1', title: 'Song', lyricsSource: 'netease', lyricsType: 'lrc', lyrics: '[00:01]一' };
  let resolve;
  t.mock.method(sync, 'getSuggestedOffset', (id, key) => {
    assert.equal(id, song.id);
    assert.equal(key, 'netease:lrc');
    return new Promise(done => { resolve = done; });
  });
  for (const action of ['upgrade', 'source', 'retime', 'manual', 'removed', 'readded', 'sorted', 'reselected', 'other', 'zero']) {
    const f = fixture([]);
    const s = f.ctx.playState;
    assert.equal(f.socket('playlist:add', [song]).ok, true);
    const row = s.playlist[0];
    s.currentTrack = { ...row };
    s.currentOffset = 0;
    if (action === 'upgrade') row.lyricsType = 'krc';
    if (action === 'source') row.lyricsSource = 'qqmusic';
    if (action === 'retime') s.currentTrack.lyrics = '[00:02]一';
    if (action === 'removed') s.playlist = [];
    if (action === 'readded') s.playlist = [{ ...row, entryId: 'another' }];
    if (action === 'sorted') s.playlist = [{ ...row, title: 'Renamed', parsedLyrics: [] }];
    if (action === 'manual' || action === 'reselected') {
      const lyrics = action === 'manual' ? '[00:02]一' : song.lyrics;
      f.ctx.manualLyricsCache = new Map([[song.id, { source: 'netease', lyricsType: 'lrc', lyrics }]]);
    }
    if (action === 'other') s.currentTrack = { id: 'other' };
    if (action === 'zero') f.ctx.trackOffsets.set(song.id, 0);
    f.calls.length = 0;
    resolve({ suggestedOffsetMs: 1300 });
    await new Promise(setImmediate);
    const valid = ['sorted', 'reselected', 'other'].includes(action);
    assert.equal(f.ctx.trackOffsets.get(song.id), valid ? 1300 : action === 'zero' ? 0 : undefined, action);
    assert.equal(s.currentOffset, valid && action !== 'other' ? 1300 : 0, action);
    assert.deepEqual(f.calls, valid ? ['offset:update', 'persist'] : [], action);
  }
});

test('insertion entry points preserve their specific invalid-input and capacity replies', () => {
  const sample = fixture([]);
  assert.deepEqual(sample.socket('playlist:add', null), { ok: false, error: '播放清單格式無效' });
  assert.deepEqual(sample.socket('playlist:add', []), {
    ok: false, error: '播放清單已達 ' + MAX_PLAYLIST_SIZE + ' 首上限',
  });
  assert.deepEqual(sample.approve([], 'add'), { ok: false, error: '播放清單格式無效' });
  const invalidSong = { ok: false, error: '歌曲資料無效，無法插播' };
  assert.deepEqual(sample.socket('playlist:insert-next', {}), invalidSong);
  assert.deepEqual(sample.approve([], 'insert-next'), invalidSong);
  const full = fixture(Array.from({ length: MAX_PLAYLIST_SIZE }, (_, index) => ({
    id: 'song-' + index, title: 'Song', entryId: 'row-' + index,
  })));
  const request = { id: 'more', title: 'More' };
  const atCapacity = { ok: false, error: '播放清單已達 ' + MAX_PLAYLIST_SIZE + ' 首上限' };
  assert.deepEqual(full.socket('playlist:insert-next', request), atCapacity);
  assert.deepEqual(full.approve([request], 'insert-next'), atCapacity);
  assert.deepEqual(full.calls, ['ack']);
  assert.deepEqual(sample.calls, ['ack', 'ack', 'ack']);
});

test('the same song on separate playlist rows is recorded, and removing history restores only the correct row', () => {
  const random = randomFrom(0x56e73455);
  for (let trial = 0; trial < 40; trial++) {
    const { state } = loadState();
    const { playState, session } = state;
    const playlist = Array.from({ length: 3 + random(10) }, (_, index) => ({
      id: 'song-' + (index % 2), title: 'row ' + index, entryId: 'row-' + index,
    }));
    playState.playlist = playlist;
    const events = new Map();
    registerSetlist({ emit() {} }, { on: (event, handler) => events.set(event, handler) }, state);

    const chosen = [0, 0, 2, ...Array.from({ length: 14 + random(15) }, () => random(playlist.length))];
    for (const index of chosen) {
      playState.currentTrack = { ...playlist[index] };
      state.markTrackPlayed(playState.currentTrack);
      state.recordSessionSong();
    }

    const played = chosen.filter((index, position) => index !== chosen[position - 1])
      .map((index) => playlist[index].entryId);
    assert.deepEqual(Array.from(session.songs, (song) => song.playlistEntryId), played, 'trial ' + trial);

    playState.currentTrack = null;
    while (session.songs.length) {
      const index = random(session.songs.length);
      const { entryId } = session.songs[index];
      events.get('session:remove-song')({ entryId });
      played.splice(index, 1);
      const recordedRows = new Set(played);
      assert.deepEqual(Array.from(playState.playedEntryIds).sort(), [...recordedRows].sort());
      assert.deepEqual(
        Array.from(state.setlistPayload().upcoming, (row) => row.title),
        playlist.filter((row) => !recordedRows.has(row.entryId)).map((row) => row.title),
      );
    }
  }
});

test('remaining time subtracts the loaded row once, even after a seek, reordering or repeated requests', () => {
  const view = loadPlaylist();
  const { state, dom } = view;
  let writes = 0, label;
  dom.playlistCount = { get textContent() { return label; }, set textContent(v) { writes++; label = v; } };
  state.playedEntryIdsSynced = true;
  const rows = ['first', 'repeat', 'next'].map((entryId, index) =>
    ({ id: index === 2 ? 'other' : 'same', title: entryId, entryId, duration: index === 2 ? 60 : 24 }));
  view.syncRows(rows, 1);
  assert.match(label, /"time":"84"/);
  view.elapsed('repeat', 12.2);
  assert.match(label, /"time":"72"/);
  const oldWrites = writes;
  for (const value of [12.5, 12.99, -1, NaN, Infinity]) view.elapsed('repeat', value);
  view.elapsed('first', 23);
  assert.equal(writes, oldWrites);
  view.syncRows([rows[1], rows[0], rows[2]], 0);
  assert.match(label, /"time":"96"/);
  view.elapsed('repeat', 1);
  assert.match(label, /"time":"107"/);
  view.elapsed('repeat', 500);
  assert.match(label, /"time":"84"/);
  view.syncRows(rows, 0);
  assert.match(label, /"time":"108"/);
  view.elapsed('repeat', 8);
  assert.match(label, /"time":"108"/);
  view.syncRows([{ ...rows[0], duration: null }, rows[2]], 0);
  view.elapsed('first', 9);
  assert.match(label, /"time":"60"/);
});

test('played filters use actual row progress even when a later track is loaded in standby', () => {
  const view = loadPlaylist();
  const { state, dom } = view;
  dom.playlistCount = {};
  state.playlist = ['A', 'A', 'B', 'A'].map((id, i) => ({ id, title: id, entryId: 'e' + i, duration: (i + 1) * 10 }));
  state.currentTrackIndex = 2;
  const visible = (mode) => {
    view.filter('', mode);
    return dom.playlist.children.filter(row => !row.hidden).map(row => Number(row.dataset.index));
  };
  const marked = () => dom.playlist.children.filter(row => /\bplayed\b/.test(row.className)).map(row => Number(row.dataset.index));

  assert.deepEqual(visible('played'), [0, 1], 'before a progress snapshot, keep the legacy estimate');
  state.playedEntryIdsSynced = true;
  assert.deepEqual(visible('played'), []);
  assert.deepEqual(marked(), []);
  assert.deepEqual(visible('upcoming'), [0, 1, 3]);
  assert.match(dom.playlistCount.textContent, /"time":"70"/, 'do not extend the remaining playback time before the cursor');

  state.playedEntryIds = new Set(['e1', 'e2', 'e3']);
  assert.deepEqual(visible('upcoming'), [0]);
  assert.deepEqual(visible('played'), [1, 3]);
  assert.deepEqual(marked(), [1, 3]);
  view.setSelectionMode(true);
  view.toggleVisibleTrackSelection();
  assert.deepEqual(dom.playlist.children.filter(row => /\bis-selected\b/.test(row.className)).map(row => Number(row.dataset.index)), [1, 3]);
  assert.match(dom.playlistCount.textContent, /"time":"30"/);
  state.playedEntryIds.clear();
  assert.deepEqual(visible('played'), [], 'a fresh session clears both marks');
  delete state.playlist[0].entryId;
  assert.deepEqual(visible('played'), [0], 'a row without identity keeps the legacy estimate');
});

test('explicitly cleared progress survives a restart even when historical tracks share song IDs', () => {
  const random = randomFrom(0x73fbb744);
  for (let trial = 0; trial < 40; trial++) {
    const playlist = Array.from({ length: 2 + random(18) }, (_, index) => ({
      id: 'song-' + random(4), title: 'queued ' + index, entryId: 'new-row-' + index,
    }));
    const songs = Array.from({ length: 4 + random(24) }, (_, index) => {
      const { id, title } = playlist[random(playlist.length)];
      return { id, title, entryId: 'history-' + index, playlistEntryId: 'old-row-' + index };
    });
    const { state } = loadState(undefined, {
      savedState: {
        schemaVersion: 3,
        oneTimeFixes: Object.fromEntries(ONE_TIME_FIX_NAMES.map((name) => [name, true])),
        playlist, session: { songs },
        playback: { playedEntryIds: [] },
      },
    });
    assert.deepEqual(Array.from(state.playState.playedEntryIds), [], 'trial ' + trial);
    assert.deepEqual(Array.from(state.setlistPayload().upcoming, (row) => row.title), playlist.map((row) => row.title));
    assert.equal(state.session.songs.length, songs.length);
    assert.equal(state.playState.isPlaying, false);
  }
});
