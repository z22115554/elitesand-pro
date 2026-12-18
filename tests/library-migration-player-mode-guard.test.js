'use strict';

// 媒體庫搬遷守門測試：直播模式或播放模式任一邊正在播放（含準備播放中）都要擋下搬遷，
// 兩邊都停止時才能實際搬遷磁碟上的檔案。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-lib-migrate-guard-'));
const PROFILE_DIR = path.join(ROOT, 'profile');
const DATA_DIR = path.join(PROFILE_DIR, 'data');
const DOWNLOADS_DIR = path.join(PROFILE_DIR, 'downloads');
const LOGS_DIR = path.join(PROFILE_DIR, 'logs');

process.env.ELITESAND_DATA_DIR = DATA_DIR;
process.env.ELITESAND_DOWNLOADS_DIR = DOWNLOADS_DIR;
process.env.ELITESAND_LOGS_DIR = LOGS_DIR;
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
fs.mkdirSync(LOGS_DIR, { recursive: true });

const { safeRemove } = require('../server/utils/safe-remove');
const mediaStorage = require('../server/services/media-storage');
const libraryStore = require('../server/services/library-store');
const { createPlayerMode } = require('../server/services/player-mode');
const registerLibraryHandlers = require('../server/routes/handlers/library');
const socketHandler = require('../server/routes/socket-handler');
const audioRestore = require('../server/services/audio-restore');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');

function fakeIo() {
  const connectionHandlers = [];
  const io = {
    use() {},
    on(event, fn) { if (event === 'connection') connectionHandlers.push(fn); },
    emit() {},
    to() { return { emit() {} }; },
    sockets: { sockets: new Map() },
    connect(socket) {
      io.sockets.sockets.set(socket.id, socket);
      for (const fn of connectionHandlers) fn(socket);
    },
  };
  return io;
}

function fakeControllerSocket(id = 'ctrl-1') {
  const handlers = new Map();
  const middlewares = [];
  const socket = {
    id,
    clientType: 'controller',
    readOnly: false,
    connected: true,
    handshake: { address: '127.0.0.1', auth: { clientType: 'controller' } },
    use(fn) { middlewares.push(fn); },
    on(event, fn) { handlers.set(event, fn); },
    emit() {},
    join() {},
    call(event, data) {
      return new Promise((resolve, reject) => {
        const fn = handlers.get(event);
        if (!fn) return reject(new Error(`Missing handler for ${event}`));
        let settled = false;
        const ack = (res) => {
          if (settled) return;
          settled = true;
          resolve(res);
        };
        const runHandler = () => {
          try {
            fn(data, ack);
          } catch (err) {
            reject(err);
          }
        };
        let idx = 0;
        const next = () => {
          if (idx >= middlewares.length) return runHandler();
          middlewares[idx++]([event, data, ack], next);
        };
        next();
      });
    },
  };
  return socket;
}

function makePlayer(io, dataDir, getAudioProcessor) {
  const ctx = {
    playState: {
      isPlaying: false,
      playlist: [],
      playbackRate: 1,
      twitchRequestSettings: TwitchRequestSettings.getDefaults(),
    },
    trackOffsets: new Map(),
    manualLyricsCache: new Map(),
    persistState() {},
    broadcastState() {},
    emitSetlist() {},
  };
  const player = createPlayerMode({
    io,
    ctx,
    dataDir,
    downloadsDir: DOWNLOADS_DIR,
    getAudioProcessor,
    libraryStore,
  });
  return { ctx, player };
}

test.after(() => {
  audioRestore.stopPresenceWatch();
  try { libraryStore.saveNow(); } catch (_) { /* ignore */ }
  safeRemove(ROOT);
});

test('清理預覽後切到播放模式，保留當前曲目，其他已確認檔案仍可清理', async t => {
  const io = fakeIo();
  const socket = fakeControllerSocket('ctrl-cleanup');
  const playerDir = path.join(ROOT, 'player-cleanup');
  fs.mkdirSync(playerDir, { recursive: true });
  const { ctx, player } = makePlayer(io, playerDir, () => ({ getPlaylistDetails: async () => ({ entries: [] }) }));
  ctx.playerMode = player;
  registerLibraryHandlers(io, socket, ctx);
  const ids = ['AAAAAAAAAAA', 'BBBBBBBBBBB'];
  const file = id => path.join(DOWNLOADS_DIR, id + '.mp3');
  t.after(() => {
    for (const id of ids) { libraryStore.remove(id); fs.rmSync(file(id), { force: true }); }
  });
  for (const id of ids) {
    libraryStore.rememberImport({ id, title: id, filename: id + '.mp3', url: 'https://youtu.be/' + id });
    fs.writeFileSync(file(id), 'fixture');
  }

  const before = await socket.call('library:cleanupAudioPreview');
  assert.equal(before.deleted, 2);
  player.setMode('player');
  const items = ids.map(id => ({ key: 'lib:' + id, title: id }));
  assert.equal(player.playItems(items).ok, true);
  assert.equal(player.start(items[0].key).ok, true);
  player.toggle(false);
  const result = await socket.call('library:cleanupAudio', { previewId: before.previewId });
  assert.equal(result.deleted, 1);
  assert.equal(result.freedBytes, 7);
  assert.equal(fs.existsSync(file(ids[0])), true, '暫停中的歌仍要能繼續播');
  assert.equal(fs.existsSync(file(ids[1])), false);
  assert.equal((await socket.call('library:cleanupAudioPreview')).deleted, 0);
  player.setMode('live');
  assert.equal((await socket.call('library:cleanupAudioPreview')).deleted, 1);
});

test('live mode playing blocks library:storage:migrate with stop_playback_first', async () => {
  const io = fakeIo();
  const socket = fakeControllerSocket('ctrl-live');
  const playState = { isPlaying: true, playlist: [], currentTrack: null };
  registerLibraryHandlers(io, socket, {
    playState,
    persistState() {},
  }, {
    isPlayerModePlaying: () => false,
  });

  const destParent = path.join(ROOT, 'dest-live-blocked');
  const result = await socket.call('library:storage:migrate', { parentDir: destParent });
  assert.deepEqual(result, { ok: false, error: 'stop_playback_first' });
  assert.equal(fs.existsSync(destParent), false);
});

test('player mode playing blocks library:storage:migrate even when live playState.isPlaying is false', async () => {
  const io = fakeIo();
  const playerDataDir = path.join(ROOT, 'player-unit-data');
  fs.mkdirSync(playerDataDir, { recursive: true });
  fs.writeFileSync(path.join(DOWNLOADS_DIR, 'unit-track.mp3'), 'unit-audio-bytes', 'utf8');
  libraryStore.rememberImport({
    id: 'unit-lib-1',
    title: 'Unit Song',
    artist: 'Unit Artist',
    duration: 120,
    filename: 'unit-track.mp3',
  });

  const { ctx, player } = makePlayer(io, playerDataDir);
  ctx.playerMode = player;
  assert.equal(ctx.playState.isPlaying, false);

  const socket = fakeControllerSocket('ctrl-player-unit');
  registerLibraryHandlers(io, socket, ctx, {
    isPlayerModePlaying: () => player.isPlaying(),
  });

  // Also verify ctx.playerMode fallback when no explicit isPlayerModePlaying option is supplied.
  const fallbackSocket = fakeControllerSocket('ctrl-player-fallback');
  registerLibraryHandlers(io, fallbackSocket, ctx);

  player.setMode('player');
  const queued = player.playNow({ key: 'lib:unit-lib-1', title: 'Unit Song', artist: 'Unit Artist' });
  assert.equal(queued.ok, true);
  assert.equal(player.isPlaying(), true, 'loading/wantPlay in player mode counts as active playback');

  const destParent = path.join(ROOT, 'dest-player-blocked');
  assert.deepEqual(
    await socket.call('library:storage:migrate', { parentDir: destParent }),
    { ok: false, error: 'stop_playback_first' },
  );
  assert.deepEqual(
    await fallbackSocket.call('library:storage:migrate', { parentDir: destParent }),
    { ok: false, error: 'stop_playback_first' },
  );

  // Start real playback (started=true, isPlaying=true).
  const started = player.start('lib:unit-lib-1');
  assert.equal(started.ok, true);
  assert.equal(player.panelState().playback.isPlaying, true);
  assert.deepEqual(
    await socket.call('library:storage:migrate', { parentDir: destParent }),
    { ok: false, error: 'stop_playback_first' },
  );
  assert.equal(fs.existsSync(destParent), false);

  // Pausing stops playback and clears the guard.
  player.toggle(false);
  assert.equal(player.isPlaying(), false);
  player.setMode('live');
  assert.equal(player.isPlaying(), false);
});

test('socketHandler wiring blocks migration while playerMode is playing and migrates real temp files on disk once stopped', async () => {
  // Prepare real media files inside isolated DOWNLOADS_DIR.
  const nestedDir = path.join(DOWNLOADS_DIR, 'stems');
  fs.mkdirSync(nestedDir, { recursive: true });
  const songFile = path.join(DOWNLOADS_DIR, 'real-song.mp3');
  const stemFile = path.join(nestedDir, 'vocals.wav');
  fs.writeFileSync(songFile, 'real-mp3-payload-12345', 'utf8');
  fs.writeFileSync(stemFile, 'real-wav-payload-67890', 'utf8');

  libraryStore.rememberImport({
    id: 'real-song-1',
    title: 'Real Song',
    artist: 'Real Artist',
    duration: 180,
    filename: 'real-song.mp3',
  });
  libraryStore.saveNow();

  const io = fakeIo();
  const api = socketHandler(io);
  // Release fs.watch handle on DOWNLOADS_DIR so Windows allows moving/removing source files cleanly.
  audioRestore.stopPresenceWatch();

  const controller = fakeControllerSocket('ctrl-e2e');
  io.connect(controller);

  // Switch to Player Mode and start playback (live mode remains stopped).
  const modeResult = await controller.call('player:mode:set', { mode: 'player' });
  assert.equal(modeResult.ok, true);
  const playResult = await controller.call('player:play-now', {
    item: { key: 'lib:real-song-1', title: 'Real Song', artist: 'Real Artist' },
  });
  assert.equal(playResult.ok, true);
  const startResult = await controller.call('player:start', { key: 'lib:real-song-1' });
  assert.equal(startResult.ok, true);
  assert.equal(api.getState().isPlaying, false, 'live mode is not playing');
  assert.equal(api.playerMode.isActive(), true);
  assert.equal(api.playerMode.isPlaying(), true);

  const destParent = path.join(ROOT, 'real-migrated-target');
  const blocked = await controller.call('library:storage:migrate', { parentDir: destParent });
  assert.deepEqual(blocked, { ok: false, error: 'stop_playback_first' });
  assert.equal(fs.existsSync(songFile), true, 'blocked migration must leave source files untouched');
  assert.equal(fs.existsSync(destParent), false, 'blocked migration must not create destination directory');

  // Stop/pause player mode so both live and player modes are stopped.
  const pauseResult = await controller.call('player:toggle', { playing: false });
  assert.equal(pauseResult.ok, true);
  assert.equal(api.playerMode.isPlaying(), false);
  assert.equal(api.getState().isPlaying, false);

  const migrated = await controller.call('library:storage:migrate', { parentDir: destParent });
  assert.equal(migrated.ok, true, JSON.stringify(migrated));
  const expectedMediaDir = path.join(destParent, mediaStorage.MEDIA_FOLDER_NAME);
  assert.equal(migrated.mediaDir, expectedMediaDir);
  assert.equal(migrated.sourceDir, DOWNLOADS_DIR);
  assert.equal(migrated.movedEntries, 3);
  assert.equal(migrated.oldFilesRemoved, true);

  assert.equal(fs.existsSync(path.join(expectedMediaDir, mediaStorage.MEDIA_MARKER_NAME)), true);
  assert.equal(fs.readFileSync(path.join(expectedMediaDir, 'real-song.mp3'), 'utf8'), 'real-mp3-payload-12345');
  assert.equal(fs.readFileSync(path.join(expectedMediaDir, 'stems', 'vocals.wav'), 'utf8'), 'real-wav-payload-67890');
  assert.equal(fs.existsSync(songFile), false, 'migrated source file should be removed');
  assert.equal(fs.existsSync(stemFile), false, 'migrated nested source file should be removed');
  assert.deepEqual(mediaStorage.readConfig(), { mediaDir: expectedMediaDir });
  api.shutdown?.();
});
