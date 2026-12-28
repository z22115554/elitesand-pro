'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const schema = require('../server/utils/track-schema');
const { createLoudnessBackfill } = require('../server/services/loudness-backfill');

const playlistSource = fs.readFileSync(path.join(__dirname, '../server/routes/handlers/playlist.js'), 'utf8');

function fixture(count = 3) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: 'track-' + i, entryId: 'entry-' + i, filename: 'song-' + i + '.wav', title: 'Song ' + i,
  }));
  const library = new Map(rows.map(row => [row.id, { ...row }]));
  const playState = { playlist: rows, currentTrack: null };
  const handlers = new Map();
  const socket = { on: (event, handler) => handlers.set(event, handler) };
  const log = { info() {}, warn() {} };
  const dependencies = {
    'node:crypto': {},
    '../../utils/logger': { createLogger: () => log },
    '../../utils/socket-broadcast': { emitToAccessRooms() {}, emitToControlClients() {} },
    '../../services/playlist-export-store': {},
    '../../services/library-store': {
      peekEntry: id => library.get(id),
      updateMeta: (id, patch) => Object.assign(library.get(id), patch),
      getLibrarySummary: () => [],
    },
    '../../services/lyric-offset-sync': {},
    '../../utils/track-schema': schema,
  };
  const module = { exports: {} };
  vm.runInNewContext(playlistSource, { module, require: name => {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  } });
  module.exports({ emit() {} }, socket, {
    playState,
    trackOffsets: new Map(),
    manualLyricsCache: new Map(),
    getPublicPlaylist: () => playState.playlist,
    emitSetlist() {},
    broadcastState() {},
    persistState() {},
  });
  function send(event, value) {
    let result;
    handlers.get(event)(value, reply => { result = reply; });
    assert.equal(result?.ok, true, event);
    return result;
  }

  const measured = [], written = [], notifications = [];
  let finish, reject;
  const service = createLoudnessBackfill({
    playState,
    audioExists: () => true,
    measure(filename) {
      measured.push(filename);
      if (measured.length === 1) return new Promise((resolve, fail) => { finish = resolve; reject = fail; });
      return Promise.resolve(-23);
    },
    readLibraryFilename: id => library.get(id)?.filename,
    updateLibraryMeta(id, patch) { written.push(id); Object.assign(library.get(id), patch); },
    persistState: () => notifications.push('persist'),
    broadcastState: () => notifications.push('broadcast'),
    logger: log,
  });
  const work = service.runOnce();
  assert.deepEqual(measured, ['song-0.wav']);
  return {
    rows, playState, library, measured, written, notifications, send,
    clear: () => send('playlist:update', []),
    succeed: () => { finish(-24); return work; },
    fail: () => { reject(new Error('measurement failed')); return work; },
  };
}

test('clearing the full live list ACKs immediately and retires the rest of startup loudness backfill', async () => {
  const f = fixture(2000);
  assert.equal(f.clear().playlist.length, 0);
  assert.deepEqual(f.notifications, [], 'the pending measure has not published a result yet');
  const result = await f.succeed();
  assert.deepEqual(result, { measured: 1, skipped: 1999 });
  assert.deepEqual(f.measured, ['song-0.wav']);
  assert.deepEqual(f.written, ['track-0'], 'only the already started result keeps its original library authority');
  assert.equal(f.library.size, 2000);
  assert.equal(f.library.get('track-0').loudnessLufs, -24);
  assert.equal(f.playState.playlist.length, 0);
  assert.deepEqual(f.notifications, ['persist', 'broadcast']);
});

test('replacing the live list skips retired work without starting startup work on the new list', async () => {
  const f = fixture();
  const replacement = { id: 'Z', filename: 'Z.wav', title: 'Replacement' };
  assert.equal(f.send('playlist:import', { playlist: [replacement] }).playlist[0].id, 'Z');
  assert.deepEqual(await f.succeed(), { measured: 1, skipped: 2 });
  assert.deepEqual(f.measured, ['song-0.wav']);
  assert.deepEqual(f.written, ['track-0']);
  assert.equal(f.playState.playlist[0].loudnessLufs, null);
});

test('a failed in-flight measure after clearing creates no late library write, state save, or broadcast', async () => {
  const f = fixture();
  f.clear();
  assert.deepEqual(await f.fail(), { measured: 0, skipped: 3 });
  assert.deepEqual(f.measured, ['song-0.wav']);
  assert.deepEqual(f.written, []);
  assert.deepEqual(f.notifications, []);
});

test('reordering the same entries while a measure is pending preserves all results and live order', async () => {
  const f = fixture();
  f.send('playlist:update', [...f.rows].reverse());
  assert.deepEqual(await f.succeed(), { measured: 3, skipped: 0 });
  assert.deepEqual(f.measured, ['song-0.wav', 'song-1.wav', 'song-2.wav']);
  assert.deepEqual(Array.from(f.playState.playlist, row => [row.id, row.loudnessLufs]),
    [['track-2', -23], ['track-1', -23], ['track-0', -24]]);
  assert.deepEqual(f.notifications, ['persist', 'broadcast']);
});

test('another row with the same ID and audio still gets its queued work; a different ID sharing the filename does not renew it', async () => {
  const f = fixture();
  f.send('playlist:update', [{ ...f.rows[1], entryId: 'encore' }, {
    id: 'other', entryId: 'new-other', filename: f.rows[2].filename, title: 'Other version',
  }]);
  assert.deepEqual(await f.succeed(), { measured: 2, skipped: 1 });
  assert.deepEqual(f.measured, ['song-0.wav', 'song-1.wav']);
  assert.deepEqual(f.written, ['track-0', 'track-1']);
  assert.equal(f.library.get('track-1').loudnessLufs, -23);
  assert.equal(f.playState.playlist[0].entryId, 'encore');
  assert.equal(f.playState.playlist[1].loudnessLufs, null);
});

test('work is still eligible for the current playing track after its last row is removed, including a legacy current snapshot', async () => {
  for (const variant of ['same', 'legacy', 'different']) {
    const f = fixture();
    const playing = { ...f.rows[1], filename: variant === 'same' ? f.rows[1].filename
      : variant === 'legacy' ? null : 'original-was-restored-to-new.wav' };
    f.playState.currentTrack = playing;
    f.clear();
    const retained = variant !== 'different';
    assert.deepEqual(await f.succeed(), { measured: retained ? 2 : 1, skipped: retained ? 1 : 2 }, variant);
    assert.deepEqual(f.measured, retained ? ['song-0.wav', 'song-1.wav'] : ['song-0.wav']);
    assert.equal(f.playState.currentTrack, playing);
    assert.equal(playing.loudnessLufs, retained ? -23 : undefined);
  }
});

test('with an unchanged list, a failed first measurement still skips only that song', async () => {
  const f = fixture();
  assert.deepEqual(await f.fail(), { measured: 2, skipped: 1 });
  assert.deepEqual(f.measured, ['song-0.wav', 'song-1.wav', 'song-2.wav']);
  assert.deepEqual(f.written, ['track-1', 'track-2']);
  assert.deepEqual(f.notifications, ['persist', 'broadcast']);
});

test('a new list entry with the same song ID but a confirmed different filename does not authorize old work', async () => {
  const f = fixture();
  f.send('playlist:import', { playlist: [{ ...f.rows[1], filename: 'different-source.wav' }] });
  assert.deepEqual(await f.succeed(), { measured: 1, skipped: 2 });
  assert.deepEqual(f.measured, ['song-0.wav']);
  assert.deepEqual(f.written, ['track-0']);
  assert.equal(f.playState.playlist[0].filename, 'different-source.wav');
  assert.equal(f.playState.playlist[0].loudnessLufs, null);
});
