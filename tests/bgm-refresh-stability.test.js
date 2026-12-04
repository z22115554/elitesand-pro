'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../public/js/app-bgm.js'), 'utf8');

function fixture() {
  let reply;
  const calls = [], track = { id: 'old' };
  const ctx = {
    tracks: [track], currentIndex: 0, localPlaying: true,
    SocketClient: { sendWithCallback: (event, data, fn) => { assert.equal(event, 'bgm:list'); reply = fn; } },
    loadTrack: (...args) => calls.push(args), pausePlayback: () => calls.push('pause'), renderTrackList() {}, renderTransportState() {},
  };
  vm.runInNewContext(src.slice(src.indexOf('  function applyPlaylist('), src.indexOf('  function pushSettings(')), ctx);
  return { ctx, calls, track, refresh: (...args) => { ctx.requestPlaylist(); reply(...args); } };
}

test('BGM keeps playing the current track when a playlist query times out or returns invalid data', () => {
  const f = fixture();
  f.refresh(null, { code: 'TIMEOUT' });
  f.refresh({ ok: false, tracks: [] });
  assert.deepEqual(f.ctx.tracks, [f.track]);
  assert.equal(f.ctx.currentIndex, 0);
  assert.deepEqual(f.calls, []);
});

test('BGM still pauses for an authoritative empty list and switches when a song is removed', () => {
  const empty = fixture();
  empty.refresh({ ok: true, tracks: [] });
  assert.deepEqual(empty.calls, ['pause']);
  const changed = fixture();
  changed.refresh({ ok: true, tracks: [{ id: 'next' }] });
  assert.deepEqual(changed.calls, [[0, true]]);
});
