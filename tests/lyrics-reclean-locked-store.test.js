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

test('every batch boundary rechecks new user locks before clearing legacy lyric placeholders', async () => {
  for (let run = 0; run < 9; run++) {
    const placeholder = '[00:00]纯音乐，请欣赏';
    const idOf = (i) => 'batch-' + run + '-' + i;
    const lockAt = (i) => i >= 9 && (i + run) % 4 === 0;
    const count = 29 + run;
    const input = Object.fromEntries(Array.from({ length: count }, (_, i) => [idOf(i), {
      id: idOf(i), lyrics: placeholder, lyricsType: 'lrc', parsedLyrics: [], playCount: count - i,
    }]));
    const { store } = libraryFixture(input, undefined, { instrument: false });
    const locked = new Set();
    store.setLyricsLockedProvider((id) => locked.has(id));
    setImmediate(() => {
      for (let i = 9; i < count; i++) if (lockAt(i)) locked.add(idOf(i));
    });
    const cleared = [];
    const changed = await recleanLibrary({
      libraryStore: store, parse: () => [], isPlaceholder: (raw) => raw === placeholder,
      onCleared: (id) => cleared.push(id),
    });
    assert.deepEqual(changed, cleared);
    assert.equal(changed.length, count - locked.size);
    for (let i = 0; i < count; i++) {
      assert.equal(store.peekEntry(idOf(i)).lyrics, lockAt(i) ? placeholder : '', idOf(i));
    }
  }
});
