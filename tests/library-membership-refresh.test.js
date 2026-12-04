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
