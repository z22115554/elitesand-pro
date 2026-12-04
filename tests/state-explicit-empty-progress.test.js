'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { loadState } = require('./helpers/runtime-audit-fixtures');
const { ONE_TIME_FIX_NAMES, migrateState } = require('../server/services/state-migrations');
const filename = require.resolve('../server/routes/handlers/playlist');
const realRequire = createRequire(filename);
const handler = fs.readFileSync(filename, 'utf8');
const history = { id: 'song-a', entryId: 'history-entry', playlistEntryId: 'already-sang', title: '同一首' };
const playlist = [{ id: history.id, entryId: 'already-sang', title: history.title }];
const server = (playback = {}) => loadState(undefined, { savedState: {
  schemaVersion: 3,
  oneTimeFixes: Object.fromEntries(ONE_TIME_FIX_NAMES.map(name => [name, true])),
  playlist,
  playback,
  session: { songs: [history] },
} });
const rows = ({ state }) => Array.from(state.setlistPayload().upcoming, (row) => row.title);

test('同場匯入新清單後重開，重新排入的同一首歌仍是待唱', () => {
  const f = server({ playedEntryIds: ['already-sang'], lastPlayedEntryId: 'already-sang' });
  assert.deepEqual(rows(f), []);

  const module = { exports: {} };
  const files = {
    '../../utils/logger': { createLogger: () => ({ info() {}, warn() {} }) },
    '../../services/playlist-export-store': {},
    '../../services/library-store': {},
    '../../services/lyric-offset-sync': {},
  };
  vm.runInNewContext(handler, {
    module, Set: f.state.playState.playedEntryIds.constructor,
    require: (name) => Object.hasOwn(files, name) ? files[name] : realRequire(name),
  }, { filename });
  const handlers = new Map();
  module.exports({ emit() {} }, { on: (evt, fn) => handlers.set(evt, fn) }, f.state);
  let ack;
  handlers.get('playlist:import')({ playlist }, (result) => { ack = result; });
  assert.equal(ack?.ok, true);
  const saved = JSON.parse(JSON.stringify(f.persistedSnapshot()));
  assert.deepEqual(saved.playback.playedEntryIds, []);
  assert.equal(saved.session.songs[0].entryId, 'history-entry');
  assert.notEqual(saved.playlist[0].entryId, 'already-sang');
  assert.deepEqual(rows(f), ['同一首']);

  const restarted = loadState(undefined, { savedState: migrateState(saved).state });
  assert.deepEqual([...restarted.state.playState.playedEntryIds], []);
  assert.equal(restarted.state.playState.lastPlayedEntryId, null);
  assert.equal(restarted.state.playState.isPlaying, false);
  assert.equal(restarted.state.session.songs.length, 1);
  assert.deepEqual(rows(restarted), ['同一首']);
});

test('沒存進度欄位或欄位無效的舊場次，仍從已唱歷史回填', () => {
  for (const playback of [{}, { playedEntryIds: null }, { playedEntryIds: [null] }]) {
    const f = server(playback);
    assert.deepEqual([...f.state.playState.playedEntryIds], ['already-sang']);
    assert.equal(f.state.playState.lastPlayedEntryId, 'already-sang');
    assert.deepEqual(rows(f), []);
  }
});

test('空進度仍尊重保存的目前歌曲確實已開始，不會自行播放', () => {
  const f = server({ playedEntryIds: [], currentEntryId: 'already-sang', currentTrackStarted: true });
  assert.deepEqual([...f.state.playState.playedEntryIds], ['already-sang']);
  assert.equal(f.state.playState.currentTrack.entryId, 'already-sang');
  assert.equal(f.state.playState.currentTrackStarted, true);
  assert.equal(f.state.playState.isPlaying, false);
});
