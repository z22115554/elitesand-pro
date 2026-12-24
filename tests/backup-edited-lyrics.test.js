'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const AdmZip = require('adm-zip');
const W = require('../public/js/lyric-word-timing');
const { createBackupBuffer } = require('../server/services/backup-archive');
const { stageRestore, applyPendingRestoreIfNeeded } = require('../server/services/backup-restore-apply');

const id = 'edited-lyric-fixture';
const original = {
  id, title: 'Synthetic preview', source: 'local', lyricsSource: 'kugou', lyricsType: 'lrc',
  lyrics: '[00:01.000]順風唱\n[00:03.000]慢慢走\n[00:05.000]下一站',
  parsedLyrics: [
    { time: 1000, text: '順風唱' },
    { time: 3000, text: '慢慢走' },
    { time: 5000, text: '下一站' },
  ],
};
const editedTimes = [1000, 3250, 5000];
const upgradedTimes = [1800, 4100, 6800];
const result = {
  type: 'krc', source: 'kugou',
  lyrics: '[00:01.800]<500>順風唱<0,500>\n[00:04.100]<500>慢慢走<0,500>\n[00:06.800]<500>下一站<0,500>',
  parsedLyrics: original.parsedLyrics.map((line, i) => ({
    ...line, time: upgradedTimes[i], duration: 500, words: [{ text: line.text, start: 0, duration: 500 }],
  })),
};

function evaluate(file, mocks, allowed) {
  const filename = require.resolve(file);
  const load = createRequire(filename);
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, Buffer, setTimeout, clearTimeout,
    require(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      assert.ok(allowed.includes(name), 'unexpected dependency: ' + name);
      return load(name);
    },
  }, { filename });
  return module.exports;
}

const log = { createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }) };

function libraryAt(dir) {
  return evaluate('../server/services/library-store', {
    '../utils/logger': log,
    '../utils/app-paths': { dataDir: dir, downloadsDir: path.join(dir, 'downloads') },
    '../utils/exit-hooks': { onExit() {} },
  }, ['fs', 'path', 'crypto', './json-store', '../utils/track-schema', '../utils/japanese-song']);
}

function attachHandlers(library, playlist = [], savedManual = {}) {
  const handlers = new Map();
  const events = [];
  let searches = 0;
  const register = evaluate('../server/routes/handlers/lyrics', {
    'opencc-js': { Converter: () => text => text },
    '../../utils/logger': log,
    '../../services/lyrics-engine': { LyricsEngine: { search: async () => { searches++; return structuredClone(result); } } },
    '../../services/romanizer': { needsRomanization: () => false },
    '../../services/library-store': library,
    '../../utils/socket-broadcast': { emitToControlClients() {} },
    '../../utils/app-paths': {},
    '../../services/audio-processor': {}, '../../services/lyric-offset-sync': {},
    '../../services/auto-sync': {}, '../../services/precise-sync': {},
    '../../services/align-model-jobs': {}, '../../services/align-runtime-provider': {},
  }, ['node:util', 'path', 'fs', '../../services/lrc-parser', '../../utils/track-schema', '../../utils/seasonal-templates',
    '../../../public/js/lyric-template-defaults', '../../../public/js/audio-viz-settings']);
  const manualLyricsCache = new Map(Object.entries(savedManual));
  register({ emit: (event) => events.push(event) }, { on: (event, fn) => handlers.set(event, fn) }, {
    playState: { playlist }, manualLyricsCache, trackOffsets: new Map(), broadcastState() {}, persistState() {},
  });
  return { handlers, events, manualLyricsCache, searches: () => searches };
}

// Bind the production Apply listener and its sender; DOM/media not needed for an already-edited row.
function clickTimelineApply(track, handler) {
  const filename = require.resolve('../public/js/app-lyrics-timeline');
  const source = fs.readFileSync(filename, 'utf8');
  const click = source.slice(source.indexOf('  if (dom.ltApply) {'), source.indexOf('  // Phase 5: 手動歌詞補救'));
  const send = source.slice(source.indexOf('  function applyManualLyrics('), source.indexOf('  // 供 window.VKState.applyManualLyrics'));
  const copy = source.split('\n').find(line => line.includes('const deepLine = '));
  const rows = W.createRows(structuredClone(track.parsedLyrics));
  rows[1].line.time = editedTimes[1];
  const sent = [];
  let listener;
  let closed = 0;
  vm.runInNewContext(copy + '\n' + send + '\nwindow.VKState.applyManualLyrics = applyManualLyrics;\n' + click, {
    dom: { ltApply: { addEventListener(event, fn) { assert.equal(event, 'click'); listener = fn; } } },
    state: { playlist: [structuredClone(track)], currentTrackIndex: -1 },
    ltTrackId: id, ltLyricPayload: track, ltRowsData: rows, ltTap: false,
    LWT: () => W, T: key => key,
    AppShared: { renderPlaylist() {}, showToast() {} }, closeLyricsTimeline() { closed++; },
    window: { VKState: {} },
    SocketClient: { send(event, data) { sent.push(data); handler.handlers.get(event)(data); return true; } },
  }, { filename });
  listener();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].edited, true);
  assert.equal(sent[0].keepOffset, true);
  assert.equal(sent[0].source, original.lyricsSource);
  assert.equal(closed, 1);
}

async function fixture(t, { edit = false, listed = false, marker } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-lyric-edited-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const from = path.join(dir, 'from'), into = path.join(dir, 'into');
  fs.mkdirSync(from);
  fs.mkdirSync(into);
  const source = libraryAt(from);
  source.rememberImport(structuredClone(original));
  const handler = attachHandlers(source, [structuredClone(original)]);
  if (edit) clickTimelineApply(original, handler);
  if (marker !== undefined) source.updateMeta(id, { lyricsEdited: marker });
  assert.equal(source.saveNow(), true);
  const saved = JSON.parse(fs.readFileSync(path.join(from, 'library.json'), 'utf8')).entries[id];
  assert.equal(Object.hasOwn(saved, 'parsedLyrics'), false); // The library uses the real split-lyrics store.
  if (edit) {
    assert.equal(saved.lyricsEdited, true);
    const originalBoot = attachHandlers(libraryAt(from));
    const response = await new Promise(resolve => originalBoot.handlers.get('library:upgrade-word-lyrics')({ id }, resolve));
    assert.equal(response.status, 'manual');
    assert.equal(originalBoot.searches(), 0);
  }
  // An older edit no longer in the queue or the recent state cache is still protected by the library.
  fs.writeFileSync(path.join(from, 'state.json'), JSON.stringify({
    playlist: listed ? [source.getEntry(id)] : [],
    manualLyrics: listed ? Object.fromEntries(handler.manualLyricsCache) : {},
  }));
  const { buffer, manifest } = createBackupBuffer({ dataDir: from, appVersion: '1.3.4' });
  const zip = new AdmZip(buffer);
  const packed = JSON.parse(zip.getEntry('data/library.json').getData()).entries[id];
  assert.equal(zip.getEntries().filter(entry => entry.entryName.startsWith('data/library-lyrics/')).length, 1);
  assert.equal(stageRestore({ dataDir: into, buffer, currentAppVersion: '1.3.4' }).ok, true);
  assert.equal(applyPendingRestoreIfNeeded({ dataDir: into, appVersion: '1.3.4' }).ok, true);
  const library = libraryAt(into);
  const restored = JSON.parse(fs.readFileSync(path.join(into, 'state.json'), 'utf8'));
  const next = attachHandlers(library, restored.playlist, restored.manualLyrics);
  const before = library.getEntry(id);
  const response = await new Promise(resolve => next.handlers.get('library:upgrade-word-lyrics')({ id }, resolve));
  assert.equal(library.saveNow(), true);
  const after = libraryAt(into).getEntry(id);
  return { manifest, packed, restored, before, after, response, searches: next.searches(), events: next.events };
}

test('move-to-new-PC keeps hand-adjusted lyric times even when only the library holds the edit', async (t) => {
  const f = await fixture(t, { edit: true });
  assert.deepEqual(Object.keys(f.restored.manualLyrics), []);
  assert.equal(f.restored.playlist.length, 0);
  assert.equal(f.before.lyrics, original.lyrics);
  assert.deepEqual(Array.from(f.before.parsedLyrics, line => line.time), editedTimes);
  assert.deepEqual({
    packedEdited: f.packed.lyricsEdited, restoredEdited: f.before.lyricsEdited,
    status: f.response.status, searches: f.searches,
    times: Array.from(f.after.parsedLyrics, line => line.time), events: f.events,
  }, {
    packedEdited: true, restoredEdited: true, status: 'manual', searches: 0,
    times: editedTimes, events: [],
  });
});

test('currently listed edited songs keep their recent-cache behavior and library protection', async (t) => {
  const f = await fixture(t, { edit: true, listed: true });
  assert.equal(f.restored.playlist.length, 1);
  assert.equal(f.restored.manualLyrics[id].edited, true);
  assert.equal(f.response.status, 'manual');
  assert.equal(f.searches, 0);
  assert.deepEqual(Array.from(f.after.parsedLyrics, line => line.time), editedTimes);
  assert.equal(f.packed.lyricsEdited, true);
  assert.equal(f.before.lyricsEdited, true);
});

test('v1 backups with no real hand-edit marker keep the existing word-upgrade eligibility', async (t) => {
  for (const marker of [undefined, false, 1, 'true', null]) {
    const f = await fixture(t, { marker });
    assert.equal(f.manifest.formatVersion, 1);
    assert.equal(Object.hasOwn(f.packed, 'lyricsEdited'), false);
    assert.equal(Object.hasOwn(f.before, 'lyricsEdited'), false);
    assert.equal(f.response.status, 'upgraded');
    assert.equal(f.searches, 1);
    assert.deepEqual(Array.from(f.after.parsedLyrics, line => line.time), upgradedTimes);
    assert.deepEqual(f.events, ['library:lyrics-updated']);
  }
});
