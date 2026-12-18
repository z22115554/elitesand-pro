'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');
function fixture(active) {
  const replies = new Map();
  let paints = 0, chips = 0;
  const c = {
    activePlaylistId: active, savedPlaylists: [{ id: 'favorites' }], BGM_PLAYLIST_ID: 'bgm', bgmTrackIds: ['t1'],
    SocketClient: { connected: () => true, sendWithCallback: (event, _data, fn) => replies.set(event, fn) },
    renderPlaylistChips() { chips++; }, applyView() { paints++; },
  };
  vm.runInNewContext(source.slice(source.indexOf('  function applySavedPlaylists('), source.indexOf('  function showNewForm(')), c);
  return { c, paints: () => paints, chips: () => chips,
    refresh: (event, reply) => {
      if (event === 'bgm:list') c.refreshBgmMembership();
      else c.refreshSavedPlaylists();
      replies.get(event)(reply, reply === null ? { code: 'TIMEOUT' } : undefined);
    } };
}
test('saved playlists are retained on timeout; an authoritative empty reply clears them', () => {
  const f = fixture('favorites');
  f.refresh('savedPlaylists:get', null);
  assert.equal(f.c.activePlaylistId, 'favorites');
  assert.equal(f.c.savedPlaylists.length, 1);
  assert.equal(f.paints(), 0);
  assert.equal(f.chips(), 0);
  f.refresh('savedPlaylists:get', []);
  assert.equal(f.c.activePlaylistId, null);
  assert.equal(f.c.savedPlaylists.length, 0);
  assert.equal(f.paints(), 1);
});
test('BGM membership retains known tracks on bad replies but honors an empty trackIds array', () => {
  const f = fixture('bgm');
  f.refresh('bgm:list', null);
  f.refresh('bgm:list', { ok: false, trackIds: [] });
  f.refresh('bgm:list', { tracks: [] });
  assert.deepEqual(f.c.bgmTrackIds, ['t1']);
  assert.equal(f.paints(), 0);
  f.refresh('bgm:list', { ok: true, trackIds: [] });
  assert.deepEqual(f.c.bgmTrackIds, []);
  assert.equal(f.c.activePlaylistId, 'bgm');
  assert.equal(f.chips(), 1);
  assert.equal(f.paints(), 1);
});


test('interleaved failed refreshes never replace confirmed membership across saved and BGM views', () => {
  for (let trial = 0; trial < 48; trial++) {
    const active = trial % 2 ? 'favorites' : 'bgm';
    const f = fixture(active);
    const known = [{ id: 'favorites' }, { id: 'new-' + trial }];
    const knownBgm = ['track-' + trial];
    f.refresh('savedPlaylists:get', known);
    f.refresh('bgm:list', { ok: true, trackIds: knownBgm });
    const before = [f.paints(), f.chips()];
    const bad = [null, 'unavailable', { error: 'unavailable' }];
    for (let i = 0; i < bad.length; i++) {
      f.refresh('savedPlaylists:get', bad[(trial + i) % bad.length]);
      f.refresh('bgm:list', [null, { ok: false, trackIds: [] }, {}][(trial + i) % 3]);
    }
    assert.deepEqual([f.paints(), f.chips()], before);
    assert.equal(f.c.activePlaylistId, active);
    assert.deepEqual(f.c.savedPlaylists, known);
    assert.deepEqual(f.c.bgmTrackIds, knownBgm);
    f.refresh('bgm:list', { ok: true, trackIds: [] });
    f.refresh('savedPlaylists:get', []);
    assert.equal(f.c.activePlaylistId, active === 'bgm' ? active : null);
    assert.deepEqual(f.c.savedPlaylists, []);
    assert.deepEqual(f.c.bgmTrackIds, []);
  }
});

test('dragging a virtualized collection moves the visible song, not its window-relative counterpart', () => {
  const util = fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8');
  const SharedUtils = vm.runInNewContext(util + '\nwindow.SharedUtils', { window: {} });
  const start = source.indexOf('  function canReorderCollection(');
  const end = source.indexOf('  function reorderActivePlaylist(', start);
  assert.ok(start >= 0 && end > start);
  const ids = Array.from({ length: 160 }, (_, i) => String(i + 1));
  for (const [offset, from, target, lower, expected] of [
    [71, 92, 98, true, 98], [54, 95, 85, false, 85], [54, 86, null, false, 160],
    [0, 2, 6, true, 6], [71, 92, 93, false, 92],
  ]) {
    const handlers = {}, sent = [];
    const rows = ids.slice(offset, offset + 55).map(id => ({
      id, classList: { add() {} }, getBoundingClientRect: () => ({ top: 0, height: 40 }),
    }));
    const listEl = { querySelectorAll: () => rows, addEventListener: (type, cb) => { handlers[type] = cb; } };
    vm.runInNewContext(source.slice(start, end), {
      SharedUtils, listEl, activePlaylistId: 'saved', searchQuery: '', filterMode: 'all',
      virtualStart: offset, viewCache: ids.map(id => ({ id })), closePlaylistPopover() {},
      reorderActivePlaylist: next => sent.push(Array.from(next)),
    });
    const event = n => ({ target: { closest: () => rows.find(r => r.id === String(n)) },
      dataTransfer: { setData() {} }, preventDefault() {}, clientY: lower ? 35 : 5 });
    handlers.pointerdown(event(from));
    handlers.dragstart(event(from));
    handlers.drop(event(target));
    const result = ids.slice();
    result.splice(expected - 1, 0, result.splice(from - 1, 1)[0]);
    assert.deepEqual(sent, from === expected ? [] : [result]);
  }
});

function deletionFixture() {
  const drawings = [];
  const sent = [];
  const notices = [];
  let confirm;
  const f = {
    activePlaylistId: 'a',
    savedPlaylists: [{ id: 'a', name: '歌單 A' }, { id: 'b', name: '歌單 B' }],
    BGM_PLAYLIST_ID: '__bgm__',
    getActivePlaylist() {
      return f.activePlaylistId === '__bgm__' ? { id: '__bgm__', isBgm: true }
        : f.savedPlaylists.find((entry) => entry.id === f.activePlaylistId);
    },
    window: { PanelConfirm: { request: (options) => new Promise((resolve) => { confirm = { options, resolve }; }) } },
    tx: (key, values) => values?.name || key,
    toast: (...args) => notices.push(args),
    playlistError: () => 'failure',
    closePlaylistPopover: () => drawings.push('close'),
    renderPlaylistChips: () => drawings.push('chips'),
    applyView: () => drawings.push('rows'),
    SocketClient: { sendWithCallback: (event, id, callback) => sent.push({ event, id, callback }) },
  };
  const use = (a, b) => vm.runInNewContext(source.slice(source.indexOf(a), source.indexOf(b)), f);
  use('  function setActivePlaylist(', '  function refreshSavedPlaylists(');
  use('  async function deletePlaylist(', '  async function loadActivePlaylist(');
  return { f, sent, drawings, notices, async remove(accept = true) {
    const pending = f.deletePlaylist();
    assert.equal(confirm.options.title, '歌單 A');
    confirm.resolve(accept);
    await pending;
    if (accept) {
      assert.deepEqual(sent.map(({ event, id }) => [event, id]), [['savedPlaylists:delete', 'a']]);
      return sent[0].callback;
    }
  } };
}

test('deletion ACK after visiting a different saved or BGM collection only removes the original chip', async () => {
  for (const next of ['b', '__bgm__', null]) {
    const { f, drawings, remove } = deletionFixture();
    const ack = await remove();
    f.setActivePlaylist(next);
    const before = drawings.length;
    ack({ ok: true });
    assert.equal(f.activePlaylistId, next);
    assert.equal(f.savedPlaylists.length, 1);
    assert.equal(f.savedPlaylists[0].id, 'b');
    assert.deepEqual(drawings.slice(before), ['chips']);
  }
});

test('broadcast deletion followed by an ACK does not reset a newer selection or repaint twice', async () => {
  const { f, drawings, remove } = deletionFixture();
  const ack = await remove();
  f.applySavedPlaylists([{ id: 'b', name: '歌單 B' }]);
  assert.equal(f.activePlaylistId, null);
  f.setActivePlaylist('b');
  const before = drawings.length;
  ack({ ok: true });
  assert.equal(f.activePlaylistId, 'b');
  assert.equal(drawings.length, before);
});

test('deletion still returns to All if the removed collection remains selected before its ACK', async () => {
  const { f, drawings, remove } = deletionFixture();
  const ack = await remove();
  ack({ ok: true });
  assert.equal(f.activePlaylistId, null);
  assert.equal(f.savedPlaylists.length, 1);
  assert.deepEqual(drawings, ['close', 'chips', 'rows']);
});

test('cancel or rejection keeps both collections and never clears the current selection', async () => {
  const f = deletionFixture();
  await f.remove(false);
  assert.equal(f.sent.length, 0);
  const ack = await f.remove();
  f.f.setActivePlaylist('b');
  ack({ ok: false });
  assert.equal(f.f.activePlaylistId, 'b');
  assert.equal(f.f.savedPlaylists.length, 2);
  assert.deepEqual(f.notices, [['failure', 'error']]);
});
