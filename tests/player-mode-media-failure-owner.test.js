'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const serverSource = read('server/services/player-mode.js');
const queueSource = read('server/services/player-mode-queue.js');
const routeSource = read('server/routes/handlers/player-mode.js');
const panelSource = read('public/js/player-mode.js');
const settle = () => new Promise(setImmediate);

function loadModule(source, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module, exports: module.exports,
    require(id) {
      assert.ok(Object.hasOwn(dependencies, id), 'unexpected dependency: ' + id);
      return dependencies[id];
    },
    // No asynchronous save or recommendation timers run in this fixture.
    setTimeout() { return { unref() {} }; }, clearTimeout() {},
  });
  return module.exports;
}

function fixture() {
  const log = { info() {}, warn() {}, error() {}, debug() {} };
  const emitLog = [];
  const io = {
    emit(event, data) { emitLog.push({ event, data }); },
    to(room) { return { emit(event, data) { emitLog.push({ room, event, data }); } }; },
  };
  const { createPlayerQueue } = loadModule(queueSource, {});
  const library = new Map(['a', 'b'].map((id) => [id, { id, title: id, filename: id + '.wav', duration: 90 }]));
  const { createPlayerMode } = loadModule(serverSource, {
    'fs': {}, 'path': path, 'crypto': {}, 'node:util': require('node:util'),
    './json-store': { createJsonStore: () => ({ load: () => ({}), save: () => true }) },
    './player-mode-queue': { createPlayerQueue },
    './player-mode-cache': {
      createPlayerCache: () => ({ load() {}, usage: () => ({}) }),
      lyricLevelOf: () => 'none',
    },
    './lrc-parser': {},
    './player-mode-blacklist': { findNeverPlayMatch: () => null },
    './player-mode-sources': {},
    '../utils/logger': { createLogger: () => log },
    '../utils/socket-broadcast': { CONTROL_ROOM: 'control', READ_ONLY_ROOM: 'observers' },
    '../utils/track-schema': { lrcDefaultOffset: () => 0 },
    '../utils/youtube-url': {},
    '../utils/japanese-song': { isJapaneseSong: () => false },
  });
  const player = createPlayerMode({
    io, ctx: { playState: { isPlaying: false }, getReadOnlyState: () => ({ session: {} }) },
    dataDir: 'inert', downloadsDir: 'inert',
    libraryStore: {
      getEntry: (id) => library.get(id), peekEntry: (id) => library.get(id),
      getLibrary: () => [...library.values()], audioExists: () => true,
    },
    getAudioProcessor: () => { throw Error('No audio processor in this fixture'); },
    now: () => 800,
  });
  const register = loadModule(routeSource, {
    '../../utils/logger': { createLogger: () => log },
    '../../services/usage-telemetry': { recordFeature() {} },
  });
  function wire(id) {
    const handlers = new Map(), messages = [];
    register(io, { id, clientType: 'controller', on: (event, fn) => handlers.set(event, fn) }, { getPlayerMode: () => player });
    return { messages, send(event, data) {
      let reply;
      const handler = handlers.get(event);
      assert.equal(typeof handler, 'function');
      handler(data, (value) => { reply = value; });
      messages.push({ event, data, reply });
      return reply;
    } };
  }
  function panel(id, play = () => Promise.resolve()) {
    const socket = wire(id);
    const mediaEvents = new Map();
    const audio = {
      src: '', paused: true, currentTime: 0, duration: 90,
      pause() { this.paused = true; }, load() {},
      removeAttribute() { this.src = ''; }, getAttribute() { return this.src; },
      addEventListener(name, callback) { mediaEvents.set(name, callback); },
      play() { this.paused = false; return play(); },
    };
    const start = panelSource.indexOf('  function stopAudio()');
    const end = panelSource.indexOf('  function ensureDownload(item)', start);
    assert.ok(start >= 0 && end > start);
    const hooks = vm.runInNewContext(
      'let mode = "player", state, now, loadedKey = null, seeking, audioReady, startPending, mayRecoverOutput = true, audioGeneration = 0, pauseVersion = 0;\n'
      + panelSource.slice(start, end)
      + '\n({ receive: (s, n) => {state=s; now=n; reconcile();}, requestStart, ownsOutput })',
      {
        audio, SocketClient: { getId: () => id }, els: {},
        send: async (event, msg) => socket.send(event, msg), t: (key) => key,
        cancelJobs() {}, ensureDownload() { throw Error('No downloads in media fixture'); },
        renderTransport() {}, renderAlignAvailability() {},
      },
    );
    return {
      socket, audio,
      event(name) {
        const callback = mediaEvents.get(name);
        assert.equal(typeof callback, 'function');
        return callback();
      },
      update() { hooks.receive(player.panelState(), player.nowPayload()); },
    };
  }
  player.setMode('player');
  player.playItems([{ key: 'lib:a', title: 'A' }, { key: 'lib:b', title: 'B' }], 'lib:a');
  return { player, emitLog, panel, wire };
}

test('normal second-panel MediaElement error cannot stop an already claimed current track', async () => {
  const f = fixture();
  const owner = f.panel('A');
  const other = f.panel('B');
  owner.update();
  other.update();
  assert.equal(owner.audio.src, '/api/player/audio/lib%3Aa');
  assert.equal(other.audio.src, owner.audio.src);
  assert.equal(f.player.panelState().playback.outputSocketId, null);
  owner.event('canplay');
  owner.update(); // Server's ownership broadcast arrives at A first.
  await settle();
  assert.equal(f.player.panelState().playback.outputSocketId, 'A');
  assert.equal(owner.audio.paused, false);
  const broadcasts = f.emitLog.length;
  other.event('error'); // B's legitimate decode error arrives before B receives the state broadcast.
  assert.equal(other.audio.src, '');
  assert.equal(other.socket.messages.at(-1).event, 'player:failed');
  assert.equal(f.player.panelState().queue.currentKey, 'lib:a');
  assert.equal(f.player.panelState().playback.isPlaying, true);
  assert.equal(f.emitLog.length, broadcasts, 'no failed notice or OBS stop from a non-output panel');
  assert.equal(other.socket.messages.at(-1).reply.code, 'NOT_OUTPUT_PANEL');
  other.update();
  assert.equal(other.audio.src, '');
});

test('with no owner a genuine initial media load failure still takes the existing failure path', () => {
  const f = fixture();
  const panel = f.panel('first');
  panel.update();
  panel.event('error');
  assert.equal(panel.socket.messages.at(-1).reply.ok, true);
  assert.equal(f.player.panelState().queue.currentKey, 'lib:b');
});

test('the owner play rejection still reports a media failure and advances', async () => {
  const f = fixture();
  const owner = f.panel('A', () => Promise.reject(Object.assign(new Error('fixture decode error'), { name: 'NotSupportedError' })));
  owner.update();
  owner.event('canplay');
  owner.update();
  await settle();
  assert.equal(owner.socket.messages.at(-1).event, 'player:failed');
  assert.equal(owner.socket.messages.at(-1).data.mediaOutput, true);
  assert.equal(owner.socket.messages.at(-1).reply.ok, true);
  assert.equal(f.player.panelState().queue.currentKey, 'lib:b');
});

test('a genuine MediaElement error on the claimed output is not suppressed', async () => {
  const f = fixture();
  const owner = f.panel('A');
  owner.update();
  owner.event('canplay');
  owner.update();
  await settle();
  const before = f.emitLog.length;
  owner.event('error');
  assert.equal(owner.socket.messages.at(-1).reply.ok, true);
  assert.equal(f.player.panelState().queue.currentKey, 'lib:b');
  assert.ok(f.emitLog.slice(before).some(({ room, event }) => room === 'observers' && event === 'play:stop'));
});

test('autoplay policy rejection remains a pause, not an audio-file failure', async () => {
  const f = fixture();
  const owner = f.panel('A', () => Promise.reject(Object.assign(new Error('fixture policy'), { name: 'NotAllowedError' })));
  owner.update();
  owner.event('canplay');
  owner.update();
  await settle();
  assert.equal(owner.socket.messages.at(-1).event, 'player:toggle');
  assert.equal(f.player.panelState().queue.currentKey, 'lib:a');
  assert.equal(f.player.panelState().playback.isPlaying, false);
});

test('generic prefetch and legacy packet formats keep the existing failure contract', async () => {
  const f = fixture();
  const owner = f.panel('A');
  const other = f.wire('B');
  owner.update();
  owner.event('canplay');
  owner.update();
  await settle();
  const next = other.send('player:failed', { key: 'lib:b', reason: 'prefetch fixture' });
  assert.equal(next.ok, true);
  assert.equal(next.current, false);
  assert.equal(f.player.panelState().playback.isPlaying, true);
  assert.equal(f.player.panelState().queue.items.find((item) => item.key === 'lib:b').status, 'failed');

  const legacyCurrent = other.send('player:failed', { key: 'lib:a', reason: 'legacy fixture' });
  assert.equal(legacyCurrent.ok, true);
  assert.equal(f.player.panelState().playback.isPlaying, false);
});
