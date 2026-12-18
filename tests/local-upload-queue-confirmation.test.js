'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = process.env.ELITESAND_LOCAL_UPLOAD_BASE ? read('base.js') : read('public/js/app-youtube-import.js');
const serverPath = path.join(__dirname, '..', 'server/routes/handlers/playlist.js');
const server = fs.readFileSync(serverPath, 'utf8');
function part(s, from, to) {
  const a = s.indexOf(from), b = s.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a);
  return s.slice(a, b);
}

const file = { name: 'synthetic.mp3', size: 7, lastModified: 1 };
function fixture({ upload, dropAck = null, limit = 2, starting = [], beforeAck } = {}) {
  const sent = [], plays = [], notices = [], progress = [];
  const state = { playlist: [...starting], currentTrackIndex: starting.length ? 0 : -1 };
  const playState = { playlist: [...starting] };
  const dom = { dropZone: {}, fileInput: null, browseBtn: null };
  const audio = { id: 'file-fixture', title: 'A' };
  const audio2 = { id: 'file-fixture-2', title: 'B' };
  let localMarkupRenders = 0;
  const serverModule = { exports: {} };
  const requireServer = createRequire(serverPath);
  const handlers = new Map();
  const deps = {
    '../../utils/logger': { createLogger: () => ({ warn() {} }) },
    '../../utils/socket-broadcast': {
      emitToAccessRooms(_io, _event, playlist) { state.playlist = playlist.map(row => ({ ...row })); },
    },
    '../../utils/track-schema': {
      ...requireServer('../../utils/track-schema'),
      MAX_PLAYLIST_SIZE: limit,
      assignFreshEntryIds: rows => rows.map((row, index) => ({ ...row, entryId: 'assigned-' + index })),
    },
    '../../services/playlist-export-store': {},
    '../../services/library-store': {},
    '../../services/lyric-offset-sync': {},
  };
  vm.runInNewContext(server, {
    module: serverModule,
    require: name => deps[name] ?? requireServer(name),
  });
  serverModule.exports({}, { on: (event, handler) => handlers.set(event, handler) }, {
    playState,
    trackOffsets: new Map([[audio.id, 0], [audio2.id, 0]]),
    getPublicPlaylist: () => playState.playlist,
    emitSetlist() {},
    broadcastState() {},
    persistState() {},
  });
  function dispatch(type, tracks, cb) {
    sent.push(type);
    if (dropAck === 'DISCONNECTED') { cb?.(null, { code: dropAck }); return; }
    handlers.get(type)(tracks, (ack) => {
      beforeAck?.(state, ack);
      if (dropAck) cb?.(null, { code: dropAck });
      else cb?.(ack);
    });
  }
  const instance = vm.runInNewContext(part(source, '  const uploadingKeys', '  // ═') + '\nuploadFiles;', {
    dom, state, FormData: class { append() {} }, CustomEvent: class { constructor(type) { this.type = type; } },
    document: { dispatchEvent(e) { progress.push(e.type); }, getElementById: () => ({ addEventListener() {} }) },
    PinAuth: { fetchWithPin: upload || (async () => ({ ok: true, json: async () => ({ success: true, tracks: [audio, audio2] }) })) },
    SocketClient: { send: dispatch, sendWithCallback: dispatch }, console: { error() {} },
    t: (key, vars) => vars ? key + ':' + Object.values(vars).join('/') : key,
    AppShared: {
      getAudioUploadFailure: data => data.failedFiles?.join(', ') || '',
      renderPlaylist() { localMarkupRenders++; },
      playTrack(...args) { plays.push(args); },
      showToast: (...args) => notices.push(args),
    },
  });
  return { run: () => instance([file]), sent, plays, notices, progress, state, playState, localMarkupRenders: () => localMarkupRenders };
}

test('disconnected playlist enqueue leaves audio in library without phantom rows or standby playback', async () => {
  const f = fixture({ dropAck: 'DISCONNECTED' });
  await f.run();
  assert.deepEqual(f.sent, ['playlist:add']);
  assert.deepEqual(f.state.playlist, []);
  assert.deepEqual(f.playState.playlist, []);
  assert.deepEqual(f.plays, []);
  assert.deepEqual(f.notices, [['import.localPlaylistNotAdded', 'warning']]);
  assert.deepEqual(f.progress, ['upload:start', 'upload:end']);
});

test('confirmed partial enqueue trusts server capacity and keeps an existing song active', async () => {
  const active = { id: 'singing', entryId: 'live' };
  const f = fixture({ starting: [active], limit: 2 });
  await f.run();
  assert.equal(f.state.playlist.length, 2);
  assert.equal(f.state.playlist[0].entryId, 'live');
  assert.equal(f.state.currentTrackIndex, 0);
  assert.equal(f.state.playlist[1].entryId, 'assigned-0');
  assert.deepEqual(f.plays, []);
  assert.equal(f.localMarkupRenders(), 0);
  assert.deepEqual(f.notices, [['import.localPlaylistPartlyAdded:1/2', 'warning']]);
});

test('lost acknowledgement never retries even when the queue was updated; full success loads quietly when idle', async () => {
  const unknown = fixture({ dropAck: 'TIMEOUT' });
  await unknown.run();
  assert.deepEqual(unknown.sent, ['playlist:add']);
  assert.equal(unknown.state.playlist.length, 2);
  assert.equal(unknown.localMarkupRenders(), 0);
  assert.deepEqual(unknown.plays, []);
  assert.deepEqual(unknown.notices, [['import.localPlaylistUnconfirmed', 'warning']]);
  const confirmed = fixture();
  await confirmed.run();
  assert.deepEqual(confirmed.plays, [[0, false]]);
  assert.equal(confirmed.localMarkupRenders(), 0);
  assert.deepEqual(confirmed.notices, []);
});

test('local upload after playback ended cues the first accepted new row, not an earlier copy of that song', async () => {
  const past = { id: 'file-fixture', entryId: 'past' };
  const f = fixture({ starting: [past], limit: 2 });
  f.state.currentTrackIndex = -1;
  await f.run();
  assert.deepEqual(f.state.playlist.map(row => row.entryId), ['past', 'assigned-0']);
  assert.deepEqual(f.plays, [[1, false]]);
  assert.deepEqual(f.notices, [['import.localPlaylistPartlyAdded:1/2', 'warning']]);
});

test('standby follows the acknowledged local row if moved, without replacing a selection or falling back', async () => {
  async function run(beforeAck) {
    const f = fixture({ starting: [{ id: 'old', entryId: 'past' }], limit: 3, beforeAck });
    f.state.currentTrackIndex = -1;
    await f.run();
    return f.plays;
  }
  assert.deepEqual(await run(state => { state.playlist.push(...state.playlist.splice(1, 1)); }), [[2, false]]);
  assert.deepEqual(await run(state => { state.playlist.splice(1, 1); }), []);
  assert.deepEqual(await run(state => { state.currentTrackIndex = 0; }), []);
  assert.deepEqual(await run((_state, ack) => { delete ack.tracks; }), []);
});

test('unknown upload result and explicit per-file rejection are separated without exposing raw details', async () => {
  const unknown = fixture({ upload: async () => ({ ok: true, async json() { throw new Error('private path'); } }) });
  await unknown.run();
  assert.deepEqual(unknown.notices, [['import.localUploadUnconfirmed', 'warning']]);
  assert.deepEqual(unknown.sent, []);
  const rejected = fixture({ upload: async () => ({ ok: false, json: async () => ({
    error: 'file failed', failedFiles: ['synthetic.mp3'], details: 'private path',
  }) }) });
  await rejected.run();
  assert.deepEqual(rejected.notices, [['import.uploadFailed:synthetic.mp3', 'error']]);
  assert.deepEqual(rejected.sent, []);
});
