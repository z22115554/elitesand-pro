'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { libraryFixture } = require('./helpers/cpu-perf-fixtures');
const { recleanLibrary } = require('../server/services/lyrics-reclean');

test('startup lyrics cleanup respects locks from the real library store and selected lyrics cache', async () => {
  const placeholder = '[00:00]纯音乐，请欣赏';
  const entry = (id, fields = {}) => ({ id, lyrics: placeholder, lyricsType: 'lrc', parsedLyrics: [], ...fields });
  const { store } = libraryFixture({
    picked: entry('picked'),
    pasted: entry('pasted', { lyricsSource: 'manual' }),
    free: entry('free'),
    hasLine: entry('hasLine', { parsedLyrics: [{ time: 1000, text: '保留正文' }] }),
    manual: entry('manual', { manualLyrics: '自訂' }),
  });
  store.setLyricsLockedProvider((id) => id === 'picked');
  assert.equal(store.getLibrary().find(({ id }) => id === 'picked').lyricsLocked, undefined);
  assert.equal(store.toLibrarySummary(store.peekEntry('picked')).lyricsLocked, true);
  const cleared = [];
  const changed = await recleanLibrary({
    libraryStore: store,
    parse: () => [],
    isPlaceholder: (raw) => raw === placeholder,
    onCleared: (id) => cleared.push(id),
  });
  assert.deepEqual(changed, ['free']);
  assert.deepEqual(cleared, ['free']);
  assert.equal(store.getEntry('free').lyrics, '');
  for (const id of ['picked', 'pasted', 'hasLine', 'manual']) assert.equal(store.getEntry(id).lyrics, placeholder);
});

test('背景分批等待期間新增的手選鎖定，在實際清理前重新取得', async () => {
  const placeholder = '[00:00]纯音乐，请欣赏';
  const entry = (id, fields = {}) => ({ id, lyrics: placeholder, lyricsType: 'lrc', parsedLyrics: [], playCount: 0, lastPlayed: 0, ...fields });
  const entries = Object.fromEntries(Array.from({ length: 10 }, (_, i) =>
    ['song' + i, entry('song' + i, { playCount: 2, lyrics: '不是純音樂佔位歌詞' })]));
  entries.late = entry('late');
  const { store } = libraryFixture(entries, undefined, { instrument: false });
  const locked = new Set();
  store.setLyricsLockedProvider((id) => locked.has(id));
  setImmediate(() => locked.add('late'));

  const changed = await recleanLibrary({
    libraryStore: store, parse: () => [], isPlaceholder: (raw) => raw === placeholder,
    onCleared() { assert.fail('不能通知已手動鎖定的歌詞遭到清空'); },
  });
  assert.deepEqual(changed, []);
  assert.equal(store.getEntry('late').lyrics, placeholder);
});
