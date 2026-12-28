'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const files = {
  app: read('public/js/app-bgm.js'),
  browserLibrary: read('public/js/media-library.js'),
  library: read('server/routes/handlers/library.js'),
  bgm: read('server/routes/handlers/bgm.js'),
  registry: read('server/services/library-store.js'),
  schema: read('server/utils/track-schema.js'),
  broadcast: read('server/utils/socket-broadcast.js'),
};

function cut(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

function fixture(extra = 0, bgmSize = 2) {
  const loads = [];
  const members = ['fixture-a', 'fixture-b'];
  const records = new Map([
    ['fixture-a', { id: 'fixture-a', title: 'Same title', artist: 'A', filename: 'a.wav', loudnessLufs: -13 }],
    ['fixture-b', { id: 'fixture-b', title: 'Same title', artist: 'B', filename: 'b.wav' }],
    ['fixture-c', { id: 'fixture-c', title: 'Unlisted', artist: 'C', filename: 'c.wav' }],
  ]);
  for (let n = 0; n < extra; n++) {
    const id = 'other-' + n;
    const isBgm = members.length < bgmSize;
    if (isBgm) members.push(id);
    records.set(id, { id, title: 'Other ' + n, ...(isBgm ? { filename: id + '.wav' } : {}) });
  }
  let membershipReads = 0, summaryReads = 0, indexedIds = 0, titleLookups = 0, snapshots = 0, persistence = 0;
  class LibraryMap extends Map { get(id) { titleLookups++; return super.get(id); } }
  const getLibrarySummary = vm.runInNewContext(cut(files.registry, 'function getLibrarySummary()', '/** 一首邏輯歌曲') + 'getLibrarySummary', {
    getAudioExistsLookup: () => () => true,
    getLibrary() { summaryReads++; return [...records.values()]; },
    toLibrarySummary(entry) {
      return { ...entry, get id() { indexedIds++; return entry.id; } };
    },
  });
  const store = {
    getAudioExistsLookup() { snapshots++; return () => true; },
    hasEntry: id => records.has(id),
    peekEntry: id => records.get(id),
    updateMeta(id, names) { records.set(id, { ...records.get(id), ...names }); },
    getLibrarySummary,
  };
  const membership = { list() { membershipReads++; return members.slice(); } };
  function importModule(source, dependencies) {
    const module = { exports: {} };
    vm.runInNewContext(source, { module, exports: module.exports, require: key => {
      assert.ok(Object.hasOwn(dependencies, key), key);
      return dependencies[key];
    } });
    return module.exports;
  }
  const broadcast = importModule(files.broadcast, {});
  const schema = importModule(files.schema, {
    path: { posix: { basename: value => value.split('/').at(-1) } }, crypto: {},
  });
  const registerLibrary = importModule(files.library, {
    'node:crypto': {}, '../../services/library-store': store, '../../services/saved-playlists': {},
    '../../services/bgm-playlist': membership, '../../services/media-storage': {},
    '../../utils/socket-broadcast': broadcast, '../../utils/track-schema': schema,
    './playlist': {}, '../../utils/logger': { createLogger: () => ({}) }, '../../utils/pin-setup-policy': {},
  });
  const registerBgm = importModule(files.bgm, {
    '../../services/bgm-playlist': membership, '../../services/bgm-settings': {},
    '../../services/library-store': store, './library': registerLibrary, '../../utils/track-schema': schema,
  });
  const outgoing = [], clients = [];
  function deliver(event, data) {
    outgoing.push(event);
    clients.forEach(client => client.receive(event, data));
  }
  const io = { emit: deliver, to: room => ({ emit(event, value) {
    if (room === broadcast.CONTROL_ROOM) deliver(event, value);
  } }) };
  const ctx = { playState: { playlist: [], currentTrack: null, bgmSettings: { enabled: true } },
    persistState() { persistence++; } };
  function panel(currentIndex = 0) {
    const inHandlers = new Map(), handlers = new Map();
    const serverSocket = { clientType: 'controller', on: (e, fn) => handlers.set(e, fn) };
    registerLibrary(io, serverSocket, ctx);
    registerBgm(io, serverSocket, ctx);
    const sends = [];
    const SocketClient = {
      on: (e, fn) => inHandlers.set(e, fn),
      sendWithCallback(e, v, cb) { sends.push(e); handlers.get(e)(v, cb); },
    };
    const parts = new Map(), elements = new Map();
    const escapeHtml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const decode = value => value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    function elem(name) {
      let text = '';
      return { name, children: [], dataset: {}, classList: { add() {} }, setAttribute() {},
        set textContent(v) { this.writes = (this.writes || 0) + 1; text = v; }, get textContent() { return text; },
        appendChild(item) { this.children.push(item); return item; },
        set innerHTML(v) {
          this.rebuilds = (this.rebuilds || 0) + 1;
          this.children = [...v.matchAll(/<li [^>]*data-id="([^"]+)"[^>]*>\s*<span class="bgm-track-title">([^<]*)<\/span>/g)]
            .map(([, id, title]) => {
              const label = elem('title'), button = elem('button');
              label.textContent = decode(title);
              return { dataset: { id }, label, button, querySelector: selector => selector === '.bgm-track-title' ? label : null };
            });
        },
      };
    }
    const el = id => {
      if (!elements.has(id)) elements.set(id, elem(id));
      return elements.get(id);
    };
    const window = {};
    const bgm = vm.runInNewContext(
      'let tracks=[], currentIndex=-1, localPlaying=false, pendingPlay=null, enabled=true, songIsPlaying=false, manualPause=false;'
      + cut(files.app, '  function renderTransportState()', '  function renderSettingsUi()')
      + cut(files.app, '  function applyPlaylist(', '  function pushSettings(')
      + cut(files.app, "  SocketClient.on('bgm:playlist',", "  document.addEventListener('DOMContentLoaded', wireUi)")
      + '({ requestPlaylist, sync: typeof syncLibraryTitles === "function" ? syncLibraryTitles : undefined,'
      + '  start(index) { currentIndex=index; localPlaying=true; pendingPlay={testPending:true}; renderTrackList(); renderTransportState(); },'
      + '  state() { return { currentIndex, localPlaying, pendingPlay, filenames: tracks.map(t=>t.filename).join(","), ids: tracks.map(t=>t.id).join(",") }; } })',
      { el, t: key=>key, escapeHtml, SocketClient,
        loadTrack(...p) { loads.push(['load', ...p]); }, pausePlayback() { loads.push(['pause']); },
        audioEl: { pause() { loads.push(['audio.pause']); } } },
    );
    if (bgm.sync) window.AppBgm = { syncLibraryTitles: bgm.sync };
    vm.runInNewContext('let cache=[];'
      + cut(files.browserLibrary, '  function render(list)', '  function sortView(')
      + cut(files.browserLibrary, '  function renderPlaylistChips(', '  function setActivePlaylist(')
      + cut(files.browserLibrary, "  SocketClient.on('library:list',", '  // 語系切換時重繪'),
      { SocketClient, window, selectedIds: new Set(), updateSelectionUi() {}, applyView() {}, renderMissingBatch() {}, chipsEl: elem('chips'),
        bgmTrackIds: members, BGM_PLAYLIST_ID: 'bgm', savedPlaylists: [], Map: LibraryMap,
        tx: key=>key, activePlaylistId: '', getActivePlaylist: ()=>null,
        actionsEl: null, loadBtn: null, renameBtn: null, deleteBtn: null,
        document: { createElement: tag=>elem(tag) } },
    );
    const client = { bgm, sends, receive(e, v) { inHandlers.get(e)?.(v); },
      list: el('bgm-track-list'), now: el('bgm-now-playing'),
      rename(data) { let ack; SocketClient.sendWithCallback('library:update-meta', data, r=>{ ack=r; }); return ack; },
      renameWithoutAck(data) { SocketClient.sendWithCallback('library:update-meta', data); },
      titles() { return el('bgm-track-list').children.map(row => row.label.textContent).join('|'); } };
    clients.push(client);
    bgm.requestPlaylist();
    bgm.start(currentIndex);
    return client;
  }
  return { panel, outgoing, loads, get counters() { return { membershipReads, summaryReads, indexedIds, titleLookups, snapshots, persistence }; } };
}

test('one confirmed Library rename updates both BGM panels by exact ID without replacing rows or playback', () => {
  const f = fixture(), left = f.panel(), right = f.panel(1);
  const oldLeft = left.bgm.state(), oldRight = right.bgm.state();
  const leftA = left.list.children[0], leftB = left.list.children[1], rightA = right.list.children[0];
  const focusedDelete = rightA.button;
  const builds = [left.list.rebuilds, right.list.rebuilds];
  const ack = left.rename({ id: 'fixture-a', title: 'Correct <& A>', artist: 'A' });
  assert.equal(ack.ok, true);
  assert.equal(left.now.textContent, 'Correct <& A>');
  assert.equal(right.now.textContent, 'Same title');
  assert.equal(left.titles(), 'Correct <& A>|Same title');
  assert.equal(right.titles(), left.titles());
  assert.equal(left.list.children[0], leftA);
  assert.equal(left.list.children[1], leftB);
  assert.equal(right.list.children[0].button, focusedDelete);
  assert.deepEqual([left.list.rebuilds, right.list.rebuilds], builds);
  for (const [p, old] of [[left, oldLeft], [right, oldRight]]) {
    const next = p.bgm.state();
    assert.equal(next.pendingPlay, old.pendingPlay);
    assert.equal(next.currentIndex, old.currentIndex);
    assert.equal(next.localPlaying, old.localPlaying);
    assert.equal(next.filenames, old.filenames);
    assert.equal(next.ids, old.ids);
  }
  assert.deepEqual(f.loads, []);
  assert.equal(f.counters.persistence, 0);
  assert.equal(f.counters.snapshots, 2);
  assert.deepEqual(f.outgoing, ['library:list']);
});

test('denied rename, unchanged title, missing metadata entry and unrelated Library work do not touch BGM DOM', () => {
  const f = fixture(), p = f.panel();
  const first = p.list.children[0], writes = [p.now.writes, first.label.writes], rebuilds = p.list.rebuilds;
  assert.equal(p.rename({ id: 'fixture-a', title: ' ', artist: 'A' }).ok, false);
  assert.equal(p.rename({ id: 'fixture-fake', title: 'Wrong', artist: 'A' }).ok, false);
  assert.equal(f.outgoing.length, 0);
  p.rename({ id: 'fixture-a', title: 'Same title', artist: 'Artist only' });
  p.rename({ id: 'fixture-c', title: 'Other renamed', artist: 'C' });
  p.receive('library:list', [{ id: 'fixture-b', title: 'Same title' }]);
  p.receive('library:list', []);
  p.receive('library:list', [{ id: 'fixture-a', title: ' ' }]);
  assert.deepEqual([p.now.writes, first.label.writes], writes);
  assert.equal(p.list.rebuilds, rebuilds);
  assert.equal(p.list.children[0], first);
  assert.equal(p.titles(), 'Same title|Same title');
  assert.equal(p.bgm.state().ids, 'fixture-a,fixture-b');
  assert.deepEqual(f.loads, []);
});

test('sequential authoritative metadata survives a fresh BGM read and remains correct after a song change', () => {
  const f = fixture(), p = f.panel();
  p.bgm.requestPlaylist(); // older response already dispatched on the same socket
  p.rename({ id: 'fixture-b', title: 'B now', artist: '' });
  assert.equal(p.titles(), 'Same title|B now', 'no need to wait for a BGM refresh');
  p.bgm.start(1);
  assert.equal(p.now.textContent, 'B now');
  p.bgm.requestPlaylist(); // newer canonical snapshot produces exactly the same title
  assert.equal(p.now.textContent, 'B now');
  p.rename({ id: 'fixture-b', title: 'B newest', artist: '' });
  assert.equal(p.now.textContent, 'B newest');
  assert.equal(p.titles(), 'Same title|B newest');
  assert.deepEqual(f.loads, []);
});

test('the existing chip indexing pass is reused on a 10,000-item complete Library snapshot', () => {
  const f = fixture(9997, 500), p = f.panel();
  const before = f.counters;
  p.rename({ id: 'fixture-a', title: 'Renamed once', artist: 'A' });
  assert.equal(p.now.textContent, 'Renamed once');
  assert.equal(f.counters.indexedIds - before.indexedIds, 10000, 'no second full Library pass for BGM');
  assert.equal(f.counters.titleLookups - before.titleLookups, 500);
  assert.equal(f.counters.summaryReads - before.summaryReads, 1);
  assert.equal(f.counters.membershipReads - before.membershipReads, 0);
  assert.equal(f.counters.snapshots - before.snapshots, 0);
  assert.deepEqual(p.sends, ['bgm:list', 'library:update-meta']);
});

test('an accepted rename push remains authoritative when the requester never receives an ACK', () => {
  const f = fixture(), left = f.panel(), right = f.panel();
  left.renameWithoutAck({ id: 'fixture-a', title: 'Server accepted', artist: 'A' });
  assert.equal(left.now.textContent, 'Server accepted');
  assert.equal(right.now.textContent, 'Server accepted');
  assert.deepEqual(f.outgoing, ['library:list']);
});
