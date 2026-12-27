'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-favorites-edit-'));
for (const name of ['DATA', 'LOGS', 'DOWNLOADS']) {
  process.env['ELITESAND_' + name + '_DIR'] = path.join(root, name.toLowerCase());
}
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
const file = path.join(process.env.ELITESAND_DATA_DIR, 'playlists.json');
const trackLimit = 2000;
const seed = ['rename', 'removeTracks', 'addTracks', 'setOrder', 'last-slot'].map(id => ({
  id, name: 'Fixture ' + id, createdAt: 1, updatedAt: 1,
  trackIds: id === 'last-slot' ? Array.from({ length: trackLimit - 1 }, (_, i) => 'old-' + i) : ['a', 'b', 'c'],
}));
fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, playlists: seed }));

const saved = require('../server/services/saved-playlists');
const library = require('../server/services/library-store');
const registerLibrary = require('../server/routes/handlers/library');
const { CONTROL_ROOM } = require('../server/utils/socket-broadcast');
const originalWrite = fs.writeFileSync;
const hasEntry = library.hasEntry;
let blockWrite = false;
let attempts = 0;
fs.writeFileSync = (target, ...args) => {
  if (typeof target === 'string' && target.startsWith(file + '.tmp-')) {
    attempts++;
    if (blockWrite) throw Object.assign(new Error('synthetic full disk'), { code: 'ENOSPC' });
  }
  return originalWrite(target, ...args);
};
library.hasEntry = id => ['a', 'b', 'c', 'new', 'second'].includes(id);

after(() => {
  fs.writeFileSync = originalWrite;
  library.hasEntry = hasEntry;
  require('../server/utils/exit-hooks').flushExitHooks();
  assert.ok(path.relative(os.tmpdir(), root).startsWith('es-favorites-edit-'));
  fs.rmSync(root, { recursive: true, force: true });
});

const disk = () => JSON.parse(fs.readFileSync(file, 'utf8')).playlists;
const diskItem = id => disk().find(item => item.id === id);
const publications = [];
const updates = [];
const handlers = new Map();
registerLibrary({
  to(room) {
    return { emit(event, list) {
      if (event === 'savedPlaylists:list' && room === CONTROL_ROOM) publications.push({ list, disk: disk() });
    } };
  },
}, { on(event, handler) { handlers.set(event, handler); } }, {
  playState: { playlist: [], currentTrack: null },
}, { onSavedPlaylistsChanged: () => updates.push(saved.list()) });

function send(event, payload) {
  return new Promise(resolve => handlers.get('savedPlaylists:' + event)(payload, resolve));
}

for (const [event, payload, expected] of [
  ['rename', { name: 'Renamed' }, { name: 'Renamed' }],
  ['addTracks', { trackIds: ['a', 'new', 'ignored'] }, { trackIds: ['a', 'b', 'c', 'new'] }],
  ['removeTracks', { trackIds: ['b', 'unknown'] }, { trackIds: ['a', 'c'] }],
  ['setOrder', { trackIds: ['c', 'unknown', 'a'] }, { trackIds: ['c', 'a', 'b'] }],
]) {
  test(event + ' waits for persistence and rolls back on write failure', async () => {
    const current = saved.get(event);
    const noticeCount = publications.length;
    const updateCount = updates.length;
    const beforeAttempts = attempts;
    blockWrite = true;
    try {
      assert.deepEqual(await send(event, { id: event, ...payload }), { ok: false, error: 'save_failed' });
      assert.equal(attempts, beforeAttempts + 1);
      assert.deepEqual(saved.get(event), current);
      assert.deepEqual(diskItem(event), current);
      assert.equal(publications.length, noticeCount);
      assert.equal(updates.length, updateCount);
    } finally {
      blockWrite = false;
    }

    const result = await send(event, { id: event, ...payload });
    assert.equal(result.ok, true);
    for (const [field, value] of Object.entries(expected)) assert.deepEqual(result.playlist[field], value);
    assert.deepEqual(result.playlist, diskItem(event));
    assert.deepEqual(disk(), saved.list());
    assert.equal(publications.length, noticeCount + 1);
    assert.equal(updates.length, updateCount + 1);
    assert.deepEqual(publications.at(-1), { list: disk(), disk: disk() });
    assert.deepEqual(updates.at(-1), disk());
  });
}

test('partial add at the limit only reports its accepted part once the write succeeds', async () => {
  const current = saved.get('last-slot');
  const noticeCount = publications.length;
  const payload = { id: current.id, trackIds: ['new', 'second'] };
  blockWrite = true;
  try {
    assert.deepEqual(await send('addTracks', payload), { ok: false, error: 'save_failed' });
    assert.deepEqual(saved.get(current.id), current);
    assert.deepEqual(diskItem(current.id), current);
    assert.equal(publications.length, noticeCount);
  } finally {
    blockWrite = false;
  }

  const result = await send('addTracks', payload);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'playlist_full');
  assert.equal(result.added, 1);
  assert.deepEqual(result.playlist.trackIds, [...current.trackIds, 'new']);
  assert.deepEqual(diskItem(current.id), result.playlist);
  assert.equal(publications.length, noticeCount + 1);

  const attemptsBeforeRetry = attempts;
  const repeated = await send('addTracks', payload);
  assert.equal(repeated.added, 0);
  assert.equal(repeated.error, 'playlist_full');
  assert.equal(attempts, attemptsBeforeRetry);
  assert.equal(publications.length, noticeCount + 1);
});


test('saving an edit while a collection is being created preserves both changes', async () => {
  const noticeCount = publications.length;
  const pending = send('create', { name: 'Pending creation', trackIds: ['c'] });
  const edit = await send('rename', { id: 'rename', name: 'Saved during create' });
  assert.equal(edit.ok, true);
  assert.deepEqual(diskItem('rename'), edit.playlist);
  assert.equal(disk().some(item => item.name === 'Pending creation'), false);
  assert.equal(publications.length, noticeCount + 1);

  const created = await pending;
  assert.equal(created.ok, true);
  assert.deepEqual(diskItem(created.playlist.id), created.playlist);
  assert.deepEqual(diskItem('rename'), edit.playlist);
  assert.equal(publications.length, noticeCount + 2);
});

test('a rejected edit does not leak into a pending creation commit', async () => {
  const original = saved.get('rename');
  const noticeCount = publications.length;
  const pending = send('create', { name: 'Creation after failed edit', trackIds: ['c'] });
  blockWrite = true;
  try {
    assert.deepEqual(await send('rename', { id: 'rename', name: 'Unsaved rename' }), { ok: false, error: 'save_failed' });
    assert.equal(publications.length, noticeCount);
  } finally {
    blockWrite = false;
  }
  const created = await pending;
  assert.equal(created.ok, true);
  assert.deepEqual(diskItem(created.playlist.id), created.playlist);
  assert.deepEqual(diskItem('rename'), original);
  assert.deepEqual(saved.get('rename'), original);
  assert.equal(publications.length, noticeCount + 1);
});
