'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = process.env.ELITESAND_LOCAL_UPLOAD_BASE ? read('base.js') : read('public/js/app-youtube-import.js');
const server = read('server/routes/handlers/playlist.js');
function part(s, from, to) {
  const a = s.indexOf(from), b = s.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a);
  return s.slice(a, b);
}

const file = { name: 'synthetic.mp3', size: 7, lastModified: 1 };
function fixture({ upload, dropAck = null, limit = 2, starting = [] } = {}) {
  const sent = [], plays = [], notices = [], progress = [];
  const state = { playlist: [...starting], currentTrackIndex: starting.length ? 0 : -1 };
  const playState = { playlist: [...starting] };
  const dom = { dropZone: {}, fileInput: null, browseBtn: null };
  const audio = { id: 'file-fixture', title: 'A' };
  const audio2 = { id: 'file-fixture-2', title: 'B' };
  let registered, localMarkupRenders = 0;
  const serverEnv = {
    socket: { on(_evt, fn) { registered = fn; } }, sanitizePlaylist: tracks => tracks,
    assignFreshEntryIds: rows => rows.map((row, id) => ({ ...row, entryId: 'assigned-' + id })),
    MAX_PLAYLIST_SIZE: limit, playState, getPublicPlaylist: () => playState.playlist,
    emitPlaylistUpdate() { state.playlist = playState.playlist.map(row => ({ ...row })); },
    emitSetlist() {}, broadcastState() {}, persistState() {},
    applyCommunityOffsetSuggestion: async () => {}, ctx: {}, io: {}, log: { warn() {} },
  };
  vm.runInNewContext(part(server, "  socket.on('playlist:add'", "  // 直播中的 Twitch 點歌"), serverEnv);
  function dispatch(type, tracks, cb) {
    sent.push(type);
    if (dropAck === 'DISCONNECTED') { cb?.(null, { code: dropAck }); return; }
    registered(tracks, (ack) => {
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
