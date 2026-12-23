'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const read = (filename) => fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');
function slice(source, first, last) {
  const i = source.indexOf(first), j = source.indexOf(last, i + first.length);
  assert.ok(i >= 0 && j > i, first);
  return source.slice(i, j);
}
function load(filename, modules) {
  const module = { exports: {} };
  vm.runInNewContext(read(filename), {
    module, URL, setTimeout: () => 0, clearTimeout() {},
    require(id) { assert.ok(Object.hasOwn(modules, id), id); return modules[id]; },
  });
  return module.exports;
}
const ID = 'synthetic01';
const OTHER = 'unchanged';
const copy = (x) => JSON.parse(JSON.stringify(x));
const OTHER_TRACK = { id: OTHER, title: 'Unrelated song', filename: 'other.ogg', source: 'local' };
const NEW_LYRICS = '[00:01]replacement words';

function fixture() {
  const initial = {
    '/synthetic/data/library.json': {
      [ID]: { id: ID, title: 'Original song', filename: 'original.ogg', source: 'youtube',
        url: 'https://www.youtube.com/watch?v=synthetic01' },
      [OTHER]: OTHER_TRACK,
    },
    '/synthetic/data/playlists.json': [
      { id: 'favorite', name: 'Favorites', trackIds: [ID, OTHER], createdAt: 0, updatedAt: 0 },
    ],
    '/synthetic/data/bgm-playlist.json': { trackIds: [ID, OTHER] },
  };
  const noop = () => {};
  const log = { warn: noop, info: noop };
  const modules = {
    path, crypto,
    fs: {
      existsSync: () => true, mkdirSync: noop, readdirSync: () => ['original.ogg', 'new.ogg', 'other.ogg'],
      readFileSync() { throw Object.assign(new Error('synthetic sidecar missing'), { code: 'ENOENT' }); },
    },
    '../utils/logger': { createLogger: () => log },
    '../utils/app-paths': { dataDir: '/synthetic/data', downloadsDir: '/synthetic/downloads' },
    '../utils/exit-hooks': { onExit: noop },
    '../utils/japanese-song': { isJapaneseSong: () => false },
    './json-store': { createJsonStore: ({ file }) => ({ load: () => copy(initial[String(file).replace(/\\/g, '/')]), save: () => true }), atomicWrite: noop },
  };
  modules['../utils/track-schema'] = load('server/utils/track-schema.js', modules);
  const library = load('server/services/library-store.js', modules);
  const saved = load('server/services/saved-playlists.js', modules);
  const bgm = load('server/services/bgm-playlist.js', modules);
  const playlist = [
    { id: ID, entryId: 'currently-playing', title: 'Live original' },
    { id: ID, entryId: 'encore', title: 'Live encore' },
  ];
  const currentTrack = playlist[0], initialPlaylist = copy(playlist);
  const serverHandlers = new Map(), clientHandlers = new Map(), broadcasts = [], toasts = [], sent = [], confirmations = [];
  const timers = new Map();
  let relay, timer = 0, saves = 0, fallbackSaves = 0, pendingSaveAck = null;
  const playback = { playlist, currentTrack, isPlaying: true };
  const stateSource = read('server/state/app-state.js');
  vm.runInNewContext(slice(stateSource, '  libraryStore.setBeforeRemovalListener(', '  // ═══════════════════════════════════════════'), {
    libraryStore: library, playState: playback,
    persistState(ack) { pendingSaveAck = ack; },
    stateStore: { saveNow() { fallbackSaves++; pendingSaveAck?.({ ok: true }); } },
  });
  const sendSnapshot = (_io, event, payload) => {
    broadcasts.push([event, copy(payload)]);
    relay?.(event, copy(payload));
  };
  const handlers = read('server/routes/handlers/library.js');
  vm.runInNewContext(slice(handlers, "  socket.on('library:remove'", "  socket.on('library:clear'"), {
    socket: { on: (name, fn) => serverHandlers.set(name, fn) },
    libraryStore: library, savedPlaylists: saved, bgmPlaylist: bgm,
    io: {}, emitToControlClients: sendSnapshot,
    persistState: () => { saves++; }, onLibraryChanged: noop,
    broadcastSavedPlaylists: () => sendSnapshot({}, 'savedPlaylists:list', saved.list()),
  });
  const removeOnServer = (id, ack) => serverHandlers.get('library:remove')(id, ack);
  const media = read('public/js/media-library.js');
  const frontend = vm.runInNewContext([
    read('public/js/socket-client.js'),
    'SocketClient.init("controller"); let cache = initial;',
    'function render(list) { cache = Array.isArray(list) ? list : []; }',
    'function renderPlaylistChips() {} function renderMissingBatch() {}',
    slice(media, '  async function removeItem(', '  function refresh()'),
    slice(media, "  SocketClient.on('library:list'", '  // 語系切換時重繪'),
    'removeItem;',
  ].join('\n'), {
    window: { PanelConfirm: { request: (details) => new Promise(resolve => confirmations.push({ resolve, details })) } },
    toast: (message, level) => toasts.push([message, level]), tr: String, tx: String,
    initial: copy(library.getLibrarySummary()),
    io: () => ({
      on: (name, fn) => clientHandlers.set(name, fn), onAny: (fn) => { relay = fn; },
      emit(name, id, ack) { if (name === 'library:remove') { sent.push(id); removeOnServer(id, ack); } },
    }),
    console: { log: noop, warn: noop, error(message, error) { throw error || new Error(message); } },
    setTimeout(fn) { timers.set(++timer, fn); return timer; }, clearTimeout(id) { timers.delete(id); },
  });
  clientHandlers.get('connect')();

  return {
    library, saved, bgm, playlist, currentTrack, initialPlaylist, broadcasts, toasts, sent, confirmations, playback,
    get saves() { return saves; }, get fallbackSaves() { return fallbackSaves; },
    open: () => frontend(ID),
    inOtherPanelRebuild() {
      removeOnServer(ID, (ack) => assert.equal(ack.ok, true));
      // This is the normal successful importer handoff; no real download.
      library.rememberImport({id: ID, title: 'Imported replacement', filename: 'new.ogg',
        source: 'youtube', url: 'https://www.youtube.com/watch?v=synthetic01',
        artist: 'Synthetic artist', lyrics: NEW_LYRICS, lyricsType: 'lrc',
        parsedLyrics: [{time: 1000, text: 'replacement words'}]});
      assert.equal(saved.addTracks('favorite', [ID]).ok, true);
      assert.equal(bgm.addTracks([ID]).ok, true);
    },
    push: (event, payload) => sendSnapshot({}, event, payload),
    refresh: () => sendSnapshot({}, 'library:list', library.getLibrarySummary()),
  };
}

test('an old confirmation cannot remove an imported replacement after an authoritative absence was received', async () => {
  const f = fixture();
  const waiting = f.open();
  assert.match(f.confirmations[0].details.title, /Original song/);
  f.inOtherPanelRebuild();
  const absent = f.broadcasts.find(([event]) => event === 'library:list')[1];
  assert.deepEqual(absent.map(row => row.id), [OTHER]);
  assert.equal(f.library.peekEntry(ID).lyrics, NEW_LYRICS);
  assert.deepEqual(copy(f.saved.get('favorite').trackIds), [OTHER, ID]);
  assert.deepEqual(copy(f.bgm.list()), [OTHER, ID]);
  // Even if a subsequent whole push shows the ID again, the first prompt has retired.
  f.refresh();
  const beforeCount = f.broadcasts.length, saved = f.saves, fallback = f.fallbackSaves;
  f.confirmations[0].resolve(true);
  await waiting;
  assert.deepEqual(f.sent, []);
  assert.equal(f.broadcasts.length, beforeCount, 'no new prune or library broadcast');
  assert.equal(f.saves, saved, 'the stale prompt did not schedule a mutation');
  assert.equal(f.fallbackSaves, fallback, 'no extra state-store flush for the stale click');
  assert.equal(f.library.peekEntry(ID).lyrics, NEW_LYRICS);
  assert.deepEqual(copy(f.saved.get('favorite').trackIds), [OTHER, ID]);
  assert.deepEqual(copy(f.bgm.list()), [OTHER, ID]);
  assert.deepEqual(f.toasts.at(-1), ['library.removeStale', 'warning']);

  const fresh = f.open();
  assert.match(f.confirmations[1].details.title, /Imported replacement/);
  f.confirmations[1].resolve(true);
  await fresh;
  assert.deepEqual(f.sent, [ID]);
  assert.equal(f.library.peekEntry(ID), null);
  assert.deepEqual(copy(f.saved.get('favorite').trackIds), [OTHER]);
  assert.deepEqual(copy(f.bgm.list()), [OTHER]);
  assert.equal(f.library.peekEntry(OTHER).title, 'Unrelated song');
  assert.deepEqual(f.playlist, f.initialPlaylist);
  assert.strictEqual(f.playback.currentTrack, f.currentTrack);
  assert.equal(f.playback.isPlaying, true);
  assert.equal(f.fallbackSaves, fallback + 1, 'fresh removal still preserves live fallback first');
});

test('a still-present track may be removed after unrelated updates or a non-authoritative message', async () => {
  const f = fixture();
  const waiting = f.open();
  f.push('library:lyrics-updated', { trackId: OTHER, hasLyrics: true });
  f.push('library:list', [{ id: OTHER }, null]); // malformed, not proof of absence
  f.library.updateMeta(OTHER, {title: 'Unrelated rename'});
  f.refresh();
  f.confirmations[0].resolve(true);
  await waiting;
  assert.deepEqual(f.sent, [ID]);
  assert.equal(f.library.peekEntry(ID), null);
  assert.deepEqual(f.playlist, f.initialPlaylist, 'the same live id can occur on multiple unchanged rows');
  assert.strictEqual(f.playlist[0], f.currentTrack);
});

test('Cancel closes a retired confirmation without warning, sending, or disabling a new one', async () => {
  const f = fixture();
  const waiting = f.open();
  f.inOtherPanelRebuild();
  f.confirmations[0].resolve(false);
  await waiting;
  assert.deepEqual(f.sent, []);
  assert.deepEqual(f.toasts, []);
  assert.equal(f.library.peekEntry(ID).lyrics, NEW_LYRICS);
  f.refresh();
  const fresh = f.open();
  f.confirmations[1].resolve(true);
  await fresh;
  assert.deepEqual(f.sent, [ID]);
  assert.equal(f.library.peekEntry(ID), null);
});

test('the stale library removal warning is actionable in all five interface languages', () => {
  const i18n = require('../public/js/i18n');
  const key = 'library.removeStale';
  const translations = i18n.LOCALES.map((locale) => i18n.catalogs[locale][key]);
  assert.ok(translations.every(value => typeof value === 'string' && value.length > 20));
  assert.equal(new Set(translations).size, 5);
});
