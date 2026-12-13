'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-durable-list-'));
for (const name of ['DATA', 'LOGS', 'DOWNLOADS']) process.env['ELITESAND_' + name + '_DIR'] = path.join(root, name.toLowerCase());
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
const file = path.join(process.env.ELITESAND_DATA_DIR, 'playlists.json');
const originalEntry = { id: 'kept', name: 'Existing', trackIds: ['a', 'b'], updatedAt: 0, createdAt: 0 };
const fixtures = [originalEntry];
fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, playlists: fixtures }));
const saved = require('../server/services/saved-playlists');
const register = require('../server/routes/handlers/library');
const { CONTROL_ROOM } = require('../server/utils/socket-broadcast');
const rawWrite = fs.writeFileSync;
let blockWrite = false;
let writes = 0;
fs.writeFileSync = (filename, ...args) => {
  if (typeof filename === 'string' && filename.startsWith(file + '.tmp-')) {
    writes++;
    if (blockWrite) throw Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' });
  }
  return rawWrite(filename, ...args);
};
const announcements = [];
const io = { to(room) { return { emit(name, data) { if (name === 'savedPlaylists:list' && room === CONTROL_ROOM) announcements.push(data); } }; } };
const ctx = { playState: { playlist: [], currentTrack: null } };
function registerPanel() {
  const handlers = new Map();
  register(io, { on(n, fn) { handlers.set(n, fn); } }, ctx);
  return (event, data) => new Promise((resolve) => handlers.get('savedPlaylists:' + event)(data, resolve));
}
const panelA = registerPanel();
const panelB = registerPanel();
const disk = () => JSON.parse(fs.readFileSync(file)).playlists;
after(() => {
  fs.writeFileSync = rawWrite;
  require('../server/utils/exit-hooks').flushExitHooks();
  fs.rmSync(root, { recursive: true, force: true });
});
test('failure is not acknowledged or broadcast as a new saved playlist; existing debounce still works', async () => {
  saved.rename('kept', 'Kept renaming');
  blockWrite = true;
  const result = await panelA('create', { name: 'My collection', trackIds: ['a', 'a', 'b'] });
  assert.deepEqual(result, { ok: false, error: 'save_failed' });
  assert.equal(announcements.length, 0);
  assert.deepEqual(disk(), fixtures);
  assert.deepEqual(saved.list().map(p => p.name), ['Kept renaming']);
  blockWrite = false;
  await delay(1550);
  assert.deepEqual(disk().map(p => p.name), ['Kept renaming']);
  assert.equal(writes, 2);
});
test('two panels get durable ACKs after one write; intermediate library removal also applies to unpublished lists', async () => {
  const oldWrites = writes;
  const one = panelA('create', { name: 'My collection', trackIds: ['a', 'a', 'b'] });
  const two = panelB('create', { name: 'Backup collection', trackIds: ['a', 'c'] });
  assert.deepEqual(saved.list().map(p => p.name), ['Kept renaming']);
  assert.deepEqual(disk().map(p => p.name), ['Kept renaming']);
  saved.pruneTrackIds(['a']);
  const [a, b] = await Promise.all([one, two]);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.deepEqual(a.playlist.trackIds, ['b']);
  assert.deepEqual(b.playlist.trackIds, ['c']);
  assert.deepEqual(disk(), saved.list());
  assert.equal(writes - oldWrites, 1);
  assert.equal(announcements.length, 1);
});
test('manual library clearing does not delete the incoming collection, but removes its entries', async () => {
  const result = panelA('create', { name: 'During clear', trackIds: ['b'] });
  saved.pruneTrackIds(null);
  const ack = await result;
  assert.equal(ack.ok, true);
  assert.deepEqual(ack.playlist.trackIds, []);
  assert(disk().every(p => p.trackIds.length === 0));
});
test('reserves a single remaining slot across panels', async () => {
  while (saved.list().length < saved.MAX_PLAYLISTS - 1) {
    assert.equal(saved.create({ name: 'Fixture' }).ok, true);
  }
  const before = announcements.length;
  const one = panelA('create', { name: 'last' });
  const two = panelB('create', { name: 'overflow' });
  assert.deepEqual(await two, { ok: false, error: 'too_many_playlists' });
  assert.equal((await one).ok, true);
  assert.equal(disk().length, saved.MAX_PLAYLISTS);
  assert.equal(announcements.length - before, 1);
});

test('public request panel translates an unsaved playlist and does not publish it', () => {
  const vm = require('node:vm');
  const i18n = require('../public/js/i18n');
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-public-requests.js'), 'utf8');

  for (const locale of i18n.LOCALES) {
    const messages = [];
    const calls = [];
    let click;
    const button = { disabled: false, addEventListener(_type, listener) { click = listener; } };
    vm.runInNewContext(source, {
      SharedUtils: { escapeHtml: String },
      document: {
        addEventListener() {},
        getElementById: id => id === 'public-request-create-catalog' ? button : null,
      },
      window: {
        addEventListener() {},
        I18n: { catalogs: i18n.catalogs, t: key => i18n.catalogs[locale][key] || key },
        VKState: { getPlaylistIds: () => ['a'] },
      },
      AppShared: { showToast: (message, type) => messages.push([message, type]) },
      SocketClient: {
        on() {},
        connected: () => false,
        sendWithCallback: (type, data, callback) => calls.push({ type, data, callback }),
      },
    });
    const expected = i18n.catalogs[locale]['library.playlists.error.save_failed'];
    assert.ok(expected && expected !== 'save_failed');
    click({ currentTarget: button });
    assert.equal(button.disabled, true);
    calls[0].callback({ ok: false, error: 'save_failed' });
    assert.deepEqual(messages, [[expected, 'error']], locale);
    assert.equal(button.disabled, false);
    assert.deepEqual(calls.map(call => call.type), ['savedPlaylists:create']);
    click({ currentTarget: button });
    assert.equal(calls[1].type, 'savedPlaylists:create');
    calls[1].callback({ ok: false, error: 'too_many_playlists' });
    assert.deepEqual(messages[1], ['too_many_playlists', 'error']);
  }
});
