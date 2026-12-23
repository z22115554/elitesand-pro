'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { setTimeout: delay } = require('node:timers/promises');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-delete-collection-'));
for (const name of ['DATA', 'LOGS', 'DOWNLOADS']) process.env['ELITESAND_' + name + '_DIR'] = path.join(root, name.toLowerCase());
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
const file = path.join(process.env.ELITESAND_DATA_DIR, 'playlists.json');
const seed = ['a', 'b', 'c', 'd'].map(id => ({ id, name: 'Fixture ' + id, trackIds: ['track-' + id], updatedAt: 0, createdAt: 0 }));
fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, playlists: seed }));

const saved = require('../server/services/saved-playlists');
const register = require('../server/routes/handlers/library');
const { CONTROL_ROOM } = require('../server/utils/socket-broadcast');
const { LOCALES, catalogs } = require('../public/js/i18n');
const originalWrite = fs.writeFileSync;
const originalRename = fs.renameSync;
const disk = (name = file) => JSON.parse(fs.readFileSync(name, 'utf8')).playlists;
const writes = [];
const notices = [];
const catalogUpdates = [];
let fault = '';
fs.writeFileSync = (filename, ...args) => {
  if (typeof filename === 'string' && filename.startsWith(file + '.tmp-')) {
    writes.push(filename);
    if (fault === 'write') throw Object.assign(new Error('synthetic full disk'), { code: 'ENOSPC' });
  }
  return originalWrite(filename, ...args);
};
fs.renameSync = (source, target, ...args) => {
  if (target === file && fault === 'commit') throw Object.assign(new Error('synthetic commit error'), { code: 'EIO' });
  return originalRename(source, target, ...args);
};
after(() => {
  fs.writeFileSync = originalWrite;
  fs.renameSync = originalRename;
  require('../server/utils/exit-hooks').flushExitHooks();
  fs.rmSync(root, { recursive: true, force: true });
});

const io = { to(room) { return { emit(event, data) {
  if (event === 'savedPlaylists:list' && room === CONTROL_ROOM) notices.push({ ui: data, disk: disk() });
} }; } };
const ctx = { playState: { playlist: [], currentTrack: null } };
function panel() {
  const handlers = new Map();
  register(io, { on(n, callback) { handlers.set(n, callback); } }, ctx, {
    onSavedPlaylistsChanged: () => catalogUpdates.push(saved.list().map(item => item.id)),
  });
  return (event, data) => new Promise(resolve => handlers.get('savedPlaylists:' + event)(data, resolve));
}
const panelA = panel();
const panelB = panel();

test('a failed favorites deletion leaves the existing collection published and can be retried durably', async () => {
  fault = 'write';
  try {
    assert.deepEqual(await panelA('delete', 'a'), { ok: false, error: 'save_failed' });
    assert.deepEqual(saved.get('a'), seed[0]);
    assert.deepEqual(disk(), seed);
    assert.deepEqual(notices, []);
    assert.deepEqual(catalogUpdates, []);
  } finally {
    fault = '';
  }
  assert.deepEqual(await panelA('delete', 'a'), { ok: true });
  assert.deepEqual(disk().map(item => item.id), ['b', 'c', 'd']);
  assert.deepEqual(notices, [{ ui: disk(), disk: disk() }]);
  assert.deepEqual(catalogUpdates, [['b', 'c', 'd']]);
  const count = writes.length;
  assert.deepEqual(await panelB('delete', 'a'), { ok: false, error: 'not_found' });
  assert.equal(writes.length, count);
  assert.equal(notices.length, 1);
});

test('a failed atomic promotion does not silently retry a deletion or drop an unrelated scheduled edit', async () => {
  const count = notices.length;
  const notified = catalogUpdates.length;
  const edited = saved.rename('b', 'New fixture b');
  assert.equal(edited.ok, true);
  fault = 'commit';
  try {
    assert.deepEqual(await panelB('delete', 'c'), { ok: false, error: 'save_failed' });
    assert.deepEqual(saved.get('c'), seed[2]);
    assert.equal(saved.get('b').name, 'New fixture b');
    assert.ok(disk(file + '.last-good').some(item => item.id === 'c'));
    assert.equal(notices.length, count);
    assert.equal(catalogUpdates.length, notified);
  } finally {
    fault = '';
  }
  await delay(1650);
  assert.ok(disk().some(item => item.id === 'c'));
  assert.equal(disk().find(item => item.id === 'b').name, 'New fixture b');
});

test('deleting one collection does not prematurely complete or discard a pending create', async () => {
  const count = notices.length;
  assert.equal(saved.rename('b', 'Committed with deletion').ok, true);
  const created = panelA('create', { name: 'Queued create', trackIds: ['new-track'] });
  try {
    const deletion = await panelB('delete', 'd');
    assert.deepEqual(deletion, { ok: true });
    assert.equal(notices.length, count + 1);
    assert.ok(!disk().some(item => item.id === 'd' || item.name === 'Queued create'));
    assert.equal(disk().find(item => item.id === 'b').name, 'Committed with deletion');
  } finally {
    const result = await created;
    assert.equal(result.ok, true);
    assert.deepEqual(result.playlist.trackIds, ['new-track']);
  }
  assert.equal(notices.length, count + 2);
  assert.ok(!saved.get('d'));
  assert.ok(disk().some(item => item.name === 'Queued create'));
  assert.deepEqual(disk(), saved.list());
});

test('the existing Library deletion action shows the localized write failure and leaves the active collection open', async () => {
  const code = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');
  function pick(from, until) {
    const first = code.indexOf(from);
    const last = code.indexOf(until, first + from.length);
    assert.ok(first >= 0 && last > first);
    return code.slice(first, last);
  }
  for (const locale of LOCALES) {
    const item = { id: 'fixture', name: 'Favorite fixture', trackIds: [] };
    const messages = [];
    const state = {
      savedPlaylists: [item], activePlaylistId: item.id,
      getActivePlaylist: () => item,
      window: { PanelConfirm: { request: async () => true } },
      tx: key => catalogs[locale][key] || key,
      toast: (message, type) => messages.push([message, type]),
      SocketClient: { sendWithCallback(event, id, callback) {
        assert.equal(event, 'savedPlaylists:delete');
        assert.equal(id, item.id);
        callback({ ok: false, error: 'save_failed' });
      } },
      setActivePlaylist() { assert.fail('unconfirmed deletion changed active selection'); },
      renderPlaylistChips() { assert.fail('unconfirmed deletion rerendered as successful'); },
    };
    vm.runInNewContext(
      pick('  function playlistError(', '  function playlistButtonHtml(')
      + pick('  async function deletePlaylist(', '  async function loadActivePlaylist('), state,
    );
    await state.deletePlaylist();
    assert.ok(catalogs[locale]['library.playlists.error.save_failed']);
    assert.deepEqual(messages, [[catalogs[locale]['library.playlists.error.save_failed'], 'error']], locale);
    assert.deepEqual(state.savedPlaylists, [item]);
    assert.equal(state.activePlaylistId, item.id);
  }
});
