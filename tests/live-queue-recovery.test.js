'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadState } = require('./helpers/runtime-audit-fixtures');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-live-queue-recovery-'));
for (const name of ['DATA', 'LOGS', 'DOWNLOADS']) {
  process.env['ELITESAND_' + name + '_DIR'] = path.join(root, name.toLowerCase());
}
after(() => {
  require('../server/utils/exit-hooks').flushExitHooks();
  assert.ok(path.relative(os.tmpdir(), root).startsWith('es-live-queue-recovery-'));
  fs.rmSync(root, { recursive: true, force: true });
});

const registerPlaylist = require('../server/routes/handlers/playlist');
const registerSetlist = require('../server/routes/handlers/setlist');
const { blocksLiveEventInPlayerMode } = require('../server/routes/handlers/player-mode');
const playlistExports = require('../server/services/playlist-export-store');
const { manualAdvance } = require('../public/js/playback-sequence');

function fixture() {
  const { state, emitted, persistedSnapshot } = loadState();
  const directEvents = [];
  const io = {
    emit(event, payload) { directEvents.push({ event, payload }); },
    to() { return { emit() {} }; },
  };
  const handlers = new Map();
  const socket = { on(event, callback) { handlers.set(event, callback); } };
  registerPlaylist(io, socket, state);
  registerSetlist(io, socket, state);

  const rows = ['repeat', 'repeat', 'third'].map((id, index) => ({
    id, title: 'Track ' + (index + 1), entryId: 'row-' + index, filename: 'fixture.mp3',
  }));
  state.playState.playlist = rows;
  function play(row) {
    state.playState.currentTrack = row;
    state.playState.currentTrackStarted = true;
    state.playState.isPlaying = true;
    state.markTrackPlayed(row);
    state.recordSessionSong();
  }

  return {
    rows, state, persistedSnapshot, emitted, directEvents, play,
    send(event, payload) {
      let result;
      handlers.get(event)(payload, reply => { result = reply; });
      return result;
    },
  };
}

test('a nonempty saved export containing only invalid tracks leaves the current live performance intact', () => {
  const live = fixture();
  live.play(live.rows[1]);
  const { playState } = live.state;
  live.state.trackOffsets.set(live.rows[1].id, 100);
  const eventCount = live.emitted.length;
  const originalSave = JSON.stringify(live.persistedSnapshot());
  const filename = playlistExports.save('Broken export', {
    version: '5.0',
    playlist: [{ id: 'missing-title' }, null, { title: 'Missing ID' }],
    style: 'rock',
  });

  const reply = live.send('playlist:import-saved', filename);
  assert.equal(reply.ok, false);
  assert.equal(playState.playlist, live.rows);
  assert.equal(playState.currentTrack, live.rows[1]);
  assert.equal(playState.isPlaying, true);
  assert.equal(playState.lastPlayedEntryId, live.rows[1].entryId);
  assert.equal(live.state.trackOffsets.get(live.rows[1].id), 100);
  assert.equal(JSON.stringify(live.persistedSnapshot()), originalSave);
  assert.equal(live.emitted.length, eventCount);
  assert.deepEqual(live.directEvents, []);
});

test('older exports with a usable track and deliberately empty exports still load', () => {
  const live = fixture();
  live.play(live.rows[0]);
  const incoming = { id: 'valid', title: 'Valid' };
  const mixed = live.send('playlist:import', { playlist: [null, incoming] });
  assert.equal(mixed.ok, true);
  assert.deepEqual(Array.from(live.state.playState.playlist, row => row.id), ['valid']);
  assert.ok(live.directEvents.some(({ event }) => event === 'play:stop'));

  assert.equal(live.send('playlist:import', { playlist: [] }).ok, true);
  assert.equal(live.state.playState.playlist.length, 0);
});

test('marking a live row unsung is blocked during player mode, including on the desktop', () => {
  for (const role of ['controller', 'remote']) {
    assert.equal(blocksLiveEventInPlayerMode('playlist:mark-unplayed', [{}], role), true);
  }
});

test('marking a row unsung preserves the other occurrence, live playback and saved order', () => {
  const live = fixture();
  const { playState, session } = live.state;
  const [a, b, c] = live.rows;
  live.play(a);
  live.play(b);
  playState.currentTime = 37;
  const target = { entryId: a.entryId, trackId: a.id };
  for (const invalid of [null, { ...target, entryId: 'gone' }, { ...target, trackId: c.id }]) {
    assert.equal(live.send('playlist:mark-unplayed', invalid).ok, false);
  }
  assert.equal(session.songs.length, 2);
  assert.equal(live.send('playlist:mark-unplayed', target).ok, true);
  assert.deepEqual(Array.from(session.songs, s => s.playlistEntryId), [b.entryId]);
  assert.deepEqual(Array.from(live.state.setlistPayload().upcoming, s => s.title), [a.title, c.title]);
  assert.equal(playState.currentTrack, b);
  assert.equal(playState.currentTime, 37);
  assert.equal(playState.isPlaying, true);
  assert.equal(playState.lastPlayedEntryId, b.entryId);
  assert.deepEqual(live.directEvents, []);
  const saved = live.persistedSnapshot();
  assert.deepEqual([...saved.playback.playedEntryIds], [b.entryId]);
  assert.deepEqual(Array.from(saved.playlist, row => row.entryId), [a.entryId, b.entryId, c.entryId]);
  assert.equal(live.send('playlist:mark-unplayed', target).ok, false);
});

test('current song requires confirmation, then unloads without marking the song played again', () => {
  for (const playing of [false, true]) {
    const live = fixture();
    const { playState, session } = live.state;
    const [a] = live.rows;
    live.play(a);
    playState.isPlaying = playing;
    const overlay = [];
    live.state.overlayShow = {
      onTrackChanged() { overlay.push('unloaded'); },
      setSongState(playing, reason) { overlay.push([playing, reason]); },
    };
    const target = { entryId: a.entryId, trackId: a.id };
    const ask = live.send('playlist:mark-unplayed', target);
    assert.equal(ask.code, 'CONFIRM');
    assert.equal(ask.confirm.current, true);
    assert.equal(playState.currentTrack, a);
    assert.equal(session.songs.length, 1);
    assert.deepEqual(overlay, []);
    assert.equal(live.send('playlist:mark-unplayed', { ...target, confirm: ask.confirm }).ok, true);
    assert.equal(playState.currentTrack, null);
    assert.equal(playState.isPlaying, false);
    assert.equal(playState.currentTrackStarted, false);
    assert.equal(playState.lastPlayedEntryId, null);
    assert.equal(session.songs.length, 0);
    assert.equal(live.state.setlistPayload().upcoming.length, 3);
    assert.deepEqual(overlay, ['unloaded', [false, 'end']]);
    assert.deepEqual(live.directEvents, [{ event: 'play:stop', payload: {
      reason: 'marked-unplayed', lastPlayedEntryId: null, playedEntryIds: [],
    } }]);
    assert.deepEqual([...live.persistedSnapshot().playback.playedEntryIds], []);
  }
});

test('confirming several performances of a row cannot erase a later performance or stop another track', () => {
  const live = fixture();
  const { playState, session } = live.state;
  const [a, b] = live.rows;
  const target = { entryId: a.entryId, trackId: a.id };
  live.play(a);
  const first = live.send('playlist:mark-unplayed', target);
  live.play(b);
  live.play(a);
  live.play(b);
  assert.equal(live.send('playlist:mark-unplayed', { ...target, confirm: first.confirm }).ok, false);
  const ask = live.send('playlist:mark-unplayed', target);
  assert.equal(ask.confirm.current, false);
  assert.equal(ask.confirm.count, 2);
  assert.equal(session.songs.length, 4);
  assert.equal(live.send('playlist:mark-unplayed', { ...target, confirm: ask.confirm }).ok, true);
  assert.deepEqual(Array.from(session.songs, s => s.playlistEntryId), [b.entryId, b.entryId]);
  assert.equal(playState.currentTrack, b);
  assert.deepEqual(live.directEvents, []);
});

test('removing the false last-played entry lets the next button select it again', () => {
  const live = fixture();
  const { playState, session } = live.state;
  live.play(live.rows[0]);
  live.play(live.rows[1]);
  playState.currentTrack = null;
  playState.currentTrackStarted = false;
  playState.isPlaying = false;

  live.send('session:remove-song', { entryId: session.songs.at(-1).entryId });
  assert.equal(playState.playedEntryIds.has(live.rows[1].entryId), false);
  assert.equal(playState.lastPlayedEntryId, live.rows[0].entryId);
  const statePush = live.emitted.findLast(({ event }) => event === 'state:sync').payload;
  assert.equal(statePush.lastPlayedEntryId, live.rows[0].entryId);
  const next = manualAdvance(-1, live.rows.length,
    live.rows.findIndex(row => row.entryId === statePush.lastPlayedEntryId), 1);
  assert.equal(live.rows[next], live.rows[1]);
  assert.equal(live.persistedSnapshot().playback.lastPlayedEntryId, live.rows[0].entryId);

  live.send('session:remove-song', { entryId: session.songs.at(-1).entryId });
  assert.equal(playState.lastPlayedEntryId, null);
  assert.equal(live.persistedSnapshot().playback.lastPlayedEntryId, null);
});

test('removing a history entry keeps its cursor if that same queue row still has a recording', () => {
  const live = fixture();
  const { playState, session } = live.state;
  live.play(live.rows[0]);
  live.play(live.rows[1]);
  live.play(live.rows[0]);

  live.send('session:remove-song', { entryId: session.songs.at(-1).entryId });
  assert.equal(playState.playedEntryIds.has(live.rows[0].entryId), true);
  assert.equal(playState.lastPlayedEntryId, live.rows[0].entryId);
});
