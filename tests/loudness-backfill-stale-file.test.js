'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function load(relative, overrides) {
  const filename = path.join(__dirname, '..', relative);
  const realRequire = createRequire(filename);
  const module = { exports: {} };
  const logger = { createLogger: () => ({ info() {}, warn() {} }) };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module,
    require: name => name.endsWith('/logger') ? logger
      : Object.hasOwn(overrides, name) ? overrides[name] : realRequire(name),
  }, { filename });
  return module.exports;
}

function fixture({ currentFilename = 'old.m4a', libraryFilename = 'old.m4a' } = {}) {
  const track = { id: 'song', filename: 'old.m4a', duration: 180 };
  const playState = { playlist: [track], currentTrack: { ...track, filename: currentFilename } };
  const library = { ...track, filename: libraryFilename };
  const saved = [], events = [];
  const store = {
    audioExists: () => true, peekEntry: () => library,
    updateMeta(id, patch) { saved.push([id, patch]); Object.assign(library, patch); },
    noteAudioSnapshot() {},
  };
  const { createLoudnessBackfill } = load('server/services/loudness-backfill.js', {});
  let finish;
  const service = createLoudnessBackfill({
    playState, audioExists: store.audioExists,
    measure: (name) => new Promise((resolve) => { assert.equal(name, 'old.m4a'); finish = resolve; }),
    readLibraryFilename: (id) => store.peekEntry(id)?.filename,
    updateLibraryMeta: store.updateMeta,
    persistState: () => events.push('persist'), broadcastState: () => events.push('broadcast'),
  });
  const restore = load('server/services/audio-restore.js', {
    './library-store': store, '../utils/app-paths': { downloadsDir: '/fixture' },
  });
  restore.wireDependencies({ playState });
  return { track, library, playState, saved, events, service, restore, finish: () => finish(-24) };
}

test('同檔只排一次量測，逐列回填，不跨輪重用，也不覆寫途中換檔或已取得的數值', async () => {
  const { createLoudnessBackfill } = load('server/services/loudness-backfill.js', {});
  const playlist = ['a', 'b', 'a', 'a', 'c', 'a', 'b'].map((id, i) =>
    ({ id, filename: id + '.mp3', entryId: String(i) }));
  const calls = [], saved = [], events = [];
  const service = createLoudnessBackfill({
    playState: { playlist }, audioExists: () => true,
    measure: async file => {
      calls.push(file);
      if (file === 'b.mp3') throw new Error('fixture');
      return file === 'a.mp3' ? -19 : -25;
    },
    updateLibraryMeta: id => saved.push(id),
    persistState: () => events.push('save'), broadcastState: () => events.push('sync'),
  });
  const job = service.runOnce();
  playlist[3].filename = 'new.mp3';
  playlist[5].loudnessLufs = -11;
  const result = await job;
  assert.deepEqual([result.measured, result.skipped], [3, 4]);
  assert.deepEqual(playlist.map(row => row.loudnessLufs), [-19, undefined, -19, undefined, -25, -11, undefined]);
  assert.deepEqual(calls, ['a.mp3', 'b.mp3', 'c.mp3']);
  assert.deepEqual(saved, ['a', 'c']);
  assert.deepEqual(events, ['save', 'sync']);
  delete playlist[0].loudnessLufs;
  await service.runOnce();
  assert.deepEqual(calls.slice(3), ['a.mp3', 'b.mp3', 'new.mp3']);
});

test('歌曲列在量測期間被重排複製時，量測跟著同一列；不碰換檔、重加或已有數值的列', async () => {
  for (const [changes, expected] of [
    [{ title: '改名' }, -24],
    [{ filename: 'other.m4a' }, undefined],
    [{ filename: null }, undefined],
    [{ id: 'other' }, undefined],
    [{ entryId: 're-added' }, undefined],
    [{ entryId: null }, undefined],
    [{ loudnessLufs: -11 }, -11],
  ]) {
    const f = fixture();
    f.track.entryId = 'first-row';
    const pending = f.service.runOnce();
    const other = { ...f.track, entryId: 'encore', loudnessLufs: -17 };
    const updated = { ...f.track, ...changes };
    f.playState.playlist = [other, updated];
    f.finish();
    await pending;
    assert.equal(updated.loudnessLufs, expected);
    assert.equal(other.loudnessLufs, -17);
    assert.equal(f.playState.currentTrack.loudnessLufs, -24, '目前曲快照仍依原有規則更新');
  }
  const f = fixture();
  f.track.entryId = 'removed';
  const pending = f.service.runOnce();
  f.playState.playlist = [];
  f.finish();
  await pending;
  assert.deepEqual(f.playState.playlist, [], '明確移除不會被量測重新加入');
});

test('真補回音檔處理在舊響度尚未回來時換檔，新值不被覆蓋', async () => {
  const f = fixture();
  const pending = f.service.runOnce();
  f.restore.applyRestoredAudio('song', { filename: 'new.m4a', duration: 180, loudnessLufs: -11 });
  f.finish();
  const result = await pending;
  assert.equal(f.track.filename, 'new.m4a');
  assert.equal(f.track.loudnessLufs, -11);
  assert.equal(f.playState.currentTrack.loudnessLufs, -11);
  assert.equal(f.library.loudnessLufs, -11);
  assert.equal(f.saved.length, 1);
  assert.equal(result.measured, 0);
  assert.equal(result.skipped, 1);
  assert.deepEqual(f.events, []);
});

test('同 ID 的目前曲和媒體庫已是別的檔案，仍只回填保留舊檔的那一列', async () => {
  const f = fixture({ currentFilename: 'current.m4a', libraryFilename: 'library.m4a' });
  const pending = f.service.runOnce();
  f.finish();
  assert.equal((await pending).measured, 1);
  assert.equal(f.track.loudnessLufs, -24);
  assert.equal(f.playState.currentTrack.loudnessLufs, undefined);
  assert.equal(f.library.loudnessLufs, undefined);
  assert.deepEqual(f.saved, []);
  assert.deepEqual(f.events, ['persist', 'broadcast']);
});

test('同檔的快照和舊版缺檔名的紀錄仍保留既有更新', async () => {
  for (const value of ['old.m4a', null]) {
    const f = fixture({ currentFilename: value, libraryFilename: value });
    const pending = f.service.runOnce();
    f.finish();
    assert.equal((await pending).measured, 1);
    assert.equal(f.playState.currentTrack.loudnessLufs, -24);
    assert.equal(f.library.loudnessLufs, -24);
    assert.deepEqual(f.events, ['persist', 'broadcast']);
  }
});

test('同檔的其中一列在前一首量測中移除，僅回填仍在清單的 ID', async () => {
  const { createLoudnessBackfill } = load('server/services/loudness-backfill.js', {});
  const rows = ['first', 'gone', 'keep', 'other', 'keep'].map((id, index) => ({
    id, entryId: String(index), filename: index === 0 || id === 'other' ? id + '.mp3' : 'shared.mp3',
  }));
  const playState = { playlist: rows }, measured = [], written = [];
  const service = createLoudnessBackfill({
    playState, audioExists: () => true,
    measure: async file => { measured.push(file); return -24; },
    updateLibraryMeta: id => written.push(id),
  });
  const work = service.runOnce();
  playState.playlist = [rows[4], rows[2]].map(row => ({ ...row }));
  const result = await work;
  assert.equal(result.measured, 3);
  assert.equal(result.skipped, 2);
  assert.deepEqual(measured, ['first.mp3', 'shared.mp3']);
  assert.deepEqual(written, ['first', 'keep']);
  assert.equal(rows[1].loudnessLufs, undefined);
  assert.ok(playState.playlist.every(row => row.loudnessLufs === -24));
});
