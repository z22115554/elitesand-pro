'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const source = path.join(__dirname, '../server/routes/handlers/playlist.js');
const read = filename => fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');

function server(currentEntry = 'a') {
  const a = { id: 'same', entryId: 'a', title: 'A', artist: 'Picker', filename: 'keep.ogg' };
  const b = { id: 'same', entryId: 'b', title: 'Encore', artist: 'Picker' };
  const extra = { id: 'new', entryId: 'new', title: 'Just requested', artist: 'Viewer' };
  let lyricReads = 0;
  Object.defineProperty(a, 'lyrics', { enumerable: true, get() { lyricReads++; return 'lyric'; } });
  const playlist = [a, extra, b];
  const current = { id: 'same', entryId: currentEntry, title: currentEntry === 'b' ? 'Encore' : 'A', artist: 'Picker' };
  const state = { playlist, currentTrack: current, isPlaying: true, currentTime: 73 };
  const session = { songs: [{ id: 'same', title: 'Old title', artist: 'Picker' }, { id: 'other', title: 'Other' }] };
  const events = [], routes = new Map(), writes = [];
  const real = createRequire(source);
  const mod = { exports: {} };
  vm.runInNewContext(fs.readFileSync(source, 'utf8'), { module: mod, require(name) {
    if (name.endsWith('/logger')) return { createLogger: () => ({ info() {}, warn() {} }) };
    if (name.endsWith('/library-store')) return {
      peekEntry: id => id === 'same' ? { title: 'A', artist: 'Picker' } : null,
      updateMeta: (id, value) => writes.push([id, value.title, value.artist]),
      getLibrarySummary: () => [],
    };
    if (name.includes('/services/')) return {};
    return real(name);
  } });
  const ctx = { playState: state, session, getPublicPlaylist: () => state.playlist.map(row => row.entryId),
    emitSetlist() { events.push('setlist'); }, broadcastState() { events.push('state'); }, persistState() { events.push('persist'); } };
  mod.exports({ to: room => ({ emit: name => events.push(room + ':' + name) }) }, { on: (name, fn) => routes.set(name, fn) }, ctx);
  function update(rows) {
    let result;
    routes.get('playlist:update')(rows, value => { result = value; });
    assert.equal(result?.ok, true);
    assert.deepEqual(Array.from(result.playlist), Array.from(state.playlist, row => row.entryId));
  }
  return { state, a, b, extra, current, session, events, writes, playlist, update, get lyricReads() { return lyricReads; }, call(body) {
    let result;
    assert.ok(routes.has('playlist:rename-row'), 'scoped server rename route');
    routes.get('playlist:rename-row')(body, value => { result = JSON.parse(JSON.stringify(value)); });
    return result;
  } };
}

test('renaming one row keeps an intervening request, defers lyric data, and updates matching live and history names', () => {
  const f = server();
  assert.deepEqual(f.call({ entryId: 'a', title: ' New title ', artist: ' New artist ' }), { ok: true });
  assert.equal(f.state.playlist, f.playlist);
  assert.deepEqual(f.state.playlist, [f.a, f.extra, f.b]);
  assert.equal(f.a.title, 'New title');
  assert.equal(f.a.filename, 'keep.ogg');
  assert.equal(f.b.title, 'Encore');
  assert.equal(f.current.title, 'New title');
  assert.equal(f.state.currentTime, 73);
  assert.equal(f.state.isPlaying, true);
  assert.equal(f.session.songs[0].title, 'New title');
  assert.equal(f.session.songs[1].title, 'Other');
  assert.deepEqual(f.writes, [['same', 'New title', ' New artist ']]);
  assert.deepEqual(f.events, ['access:control:library:list', 'access:control:playlist:update', 'access:read-only:playlist:update', 'setlist', 'state', 'persist']);
  assert.equal(f.lyricReads, 0);
});

test('a different playing occurrence is not renamed; missing rows and invalid input never write', () => {
  const f = server('b');
  assert.deepEqual(f.call({ entryId: 'removed', title: 'New', artist: '' }), { ok: false, code: 'PLAYLIST_ROW_MISSING' });
  assert.deepEqual(f.call({ entryId: 'a', title: '   ', artist: '' }), { ok: false, code: 'PLAYLIST_RENAME_INVALID' });
  assert.deepEqual(f.call({ entryId: 'a', title: 'New', artist: {} }), { ok: false, code: 'PLAYLIST_RENAME_INVALID' });
  assert.deepEqual(f.events, []);
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.call({ entryId: 'a', title: 'Valid', artist: '' }), { ok: true });
  assert.equal(f.current.title, 'Encore');
  assert.equal(f.a.artistConfidence, 0);
  assert.equal(f.a.needsArtistConfirmation, true);
});

const summary = ({ id, entryId, title, artist, performer }) => ({ id, entryId, title, artist, performer });

test('sorting or removing unchanged entries cannot undo a scoped rename through a different occurrence', () => {
  for (const entryId of ['a', 'b']) {
    const f = server('b');
    assert.deepEqual(f.call({ entryId, title: 'Correct', artist: 'Revised' }), { ok: true });
    const chosen = entryId === 'a' ? f.a : f.b, other = entryId === 'a' ? f.b : f.a;
    f.events.length = f.writes.length = 0;
    for (const rows of [[f.extra, f.a, f.b], [other, f.extra], [other], []]) {
      f.update(rows.map(summary));
      assert.deepEqual(Array.from(f.state.playlist, row => row.entryId), rows.map(row => row.entryId));
      assert.equal(f.session.songs[0].title, 'Correct');
      assert.equal(f.session.songs[0].artist, 'Revised');
    }
    assert.equal(chosen.title, 'Correct');
    assert.equal(other.title, entryId === 'a' ? 'Encore' : 'A');
    assert.deepEqual(f.writes, []);
    assert.equal(f.events.includes('access:control:library:list'), false);
    assert.equal(f.events.filter(e => e === 'persist').length, 4);
    assert.equal(f.lyricReads, 0);
  }
});

test('explicit name edits, legacy rows and ambiguous entry identities keep full-update name propagation', () => {
  for (const change of [{ title: 'Batch' }, { artist: 'New artist' }, { performer: 'New performer' },
    { entryId: undefined }, { entryId: 'added' }, { id: 'replacement' }]) {
    const f = server();
    f.update([{ ...summary(f.b), ...change }]);
    assert.equal(f.writes.length, 1);
    assert.equal(f.session.songs[0].title, change.title || 'Encore');
    assert.equal(f.session.songs[0].artist, change.artist || 'Picker');
    assert.equal(f.state.playlist[0].performer, change.performer || '');
  }
  for (const duplicatePrevious of [false, true]) {
    const f = server();
    if (duplicatePrevious) f.a.entryId = f.b.entryId;
    f.update((duplicatePrevious ? [f.b] : [f.b, f.b]).map(summary));
    assert.equal(f.session.songs[0].title, 'Encore');
    assert.ok(f.writes.length);
  }
});

test('desktop sends only precise entry and names; disconnect does not change client state or discard the draft', () => {
  const src = read('public/js/app-playlist.js');
  const a = src.indexOf('  function savePlaylistTrackName(');
  const b = src.indexOf('  // 歌曲準備度', a);
  const row = { id: 'a', entryId: 'row', title: 'Old' };
  const sends = [], notices = [];
  let closed = 0;
  const context = vm.createContext({
    state: { playlist: [row], currentTrackIndex: 0 },
    trackEditSave() {}, trackEditTitleInput: { value: 'Draft' }, trackEditArtistInput: { value: 'Singer' },
    closeTrackEditModal() { closed++; }, t: key => key, AppShared: { showToast: (...args) => notices.push(args) },
    SocketClient: { sendWithCallback: (...args) => sends.push(args) },
  });
  vm.runInContext(src.slice(a, b), context);
  context.savePlaylistTrackName(row, 'Draft', 'Singer');
  assert.equal(sends.length, 1);
  const [event, body, reply] = sends[0];
  assert.equal(event, 'playlist:rename-row');
  assert.deepEqual(JSON.parse(JSON.stringify(body)), { entryId: 'row', title: 'Draft', artist: 'Singer' });
  reply(null, { code: 'DISCONNECTED' });
  assert.deepEqual(notices, [['playlist.renameRow.notSent', 'warning']]);
  assert.equal(row.title, 'Old');
  assert.equal(context.trackEditTitleInput.value, 'Draft');
  assert.equal(closed, 0);

  context.savePlaylistTrackName(row, 'Draft', 'Singer');
  context.trackEditTitleInput.value = 'Newer draft';
  sends[1][2]({ ok: true });
  assert.equal(closed, 0);
  assert.equal(context.trackEditTitleInput.value, 'Newer draft');

  context.savePlaylistTrackName(row, 'Newer draft', 'Singer');
  context.trackEditSave = () => {};
  sends[2][2]({ ok: true });
  assert.equal(closed, 0);
});

test('remote rename follows the same player-mode restriction as a queue edit', () => {
  const { blocksLiveEventInPlayerMode } = require('../server/routes/handlers/player-mode');
  assert.equal(blocksLiveEventInPlayerMode('playlist:rename-row', [{}], 'remote'), true);
  assert.equal(blocksLiveEventInPlayerMode('playlist:rename-row', [{}], 'controller'), false);
});
