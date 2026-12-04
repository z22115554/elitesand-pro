'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const handlerPath = require.resolve('../server/routes/handlers/lyrics');
const source = fs.readFileSync(handlerPath, 'utf8');
const oldLine = { time: 0, text: '歌う' };
const providerLyrics = '[0,500](0,500,0)歌う';

function fixture() {
  const events = [];
  const writes = [];
  const entries = new Map(['song', 'other'].map((id) => [id, {
    id, title: id, lyricsType: 'lrc', parsedLyrics: [oldLine],
  }]));
  const playState = { playlist: Array.from(entries.values(), (t) => ({ ...t })) };
  playState.currentTrack = { ...playState.playlist[0] };
  let release;
  let entered;
  const romanizing = new Promise((resolve) => { entered = resolve; });
  const romanized = new Promise((resolve, reject) => {
    release = (fail) => fail ? reject(new Error('fixture dictionary error'))
      : resolve([{ ...oldLine, romanization: 'utau' }]);
  });
  const module = { exports: {} };
  const realRequire = require('node:module').createRequire(handlerPath);
  const mocks = {
    'opencc-js': { Converter: () => (value) => value },
    '../../utils/logger': { createLogger: () => ({ info() {}, warn() {} }) },
    '../../services/lrc-parser': { parseOffset: () => 0 },
    '../../services/lyrics-engine': { LyricsEngine: {
      search: async () => ({ type: 'krc', lyrics: providerLyrics, parsedLyrics: [oldLine], source: 'qq' }),
      parseByType: () => [{ time: 0, text: '主播手動選擇' }],
    } },
    '../../services/romanizer': {
      needsRomanization: (lines) => lines[0]?.text === oldLine.text,
      addRomanization: () => { entered(); return romanized; },
    },
    '../../services/library-store': {
      getEntry: (id) => entries.get(id),
      updateMeta(id, values) {
        writes.push({ id, values });
        Object.assign(entries.get(id), values);
      },
    },
  };
  const inert = new Set([
    '../../services/audio-processor', '../../services/lyric-offset-sync',
    '../../services/auto-sync', '../../services/precise-sync',
    '../../services/align-model-jobs', '../../services/align-runtime-provider',
    '../../utils/app-paths',
  ]);
  vm.runInNewContext(source, {
    module,
    require: (id) => Object.hasOwn(mocks, id) ? mocks[id] : inert.has(id) ? {} : realRequire(id),
  }, { filename: handlerPath });
  const handlers = new Map();
  const io = { emit: (...args) => events.push(args) };
  const manualLyricsCache = new Map();
  module.exports(io, { on: (evt, fn) => handlers.set(evt, fn) }, {
    playState, manualLyricsCache, trackOffsets: new Map(),
    persistState() {}, broadcastState() {},
  });
  return {
    events, entries, playState, writes, manualLyricsCache, romanizing, release,
    upgrade: () => new Promise((resolve) => handlers.get('library:upgrade-word-lyrics')({ id: 'song' }, resolve)),
    manual: (trackId) => handlers.get('lyrics:manual')({
      trackId, lyrics: '[00:00.00]主播手動選擇', lyricsType: 'lrc',
    }),
  };
}

for (const fail of [false, true]) {
  test(`批次等待羅馬化期間手動選的同曲歌詞勝出（羅馬化${fail ? '失敗' : '成功'}）`, async () => {
    const f = fixture();
    const result = f.upgrade();
    await f.romanizing;
    f.manual('song');
    const expected = f.entries.get('song').lyrics;
    const checkpoint = [f.writes.length, f.events.length];
    f.release(fail);
    const response = await result;
    assert.equal(response.ok, true);
    assert.equal(response.status, 'manual');
    assert.equal(f.entries.get('song').lyrics, expected);
    assert.equal(f.playState.currentTrack.lyrics, expected);
    assert.equal(f.playState.playlist[0].lyrics, expected);
    assert.equal(f.manualLyricsCache.get('song').lyrics, expected);
    assert.deepEqual([f.writes.length, f.events.length], checkpoint);
  });
}

test('其他歌曲手動換詞不會擋住正在播放歌曲的正常逐字升級', async () => {
  const f = fixture();
  const result = f.upgrade();
  await f.romanizing;
  f.manual('other');
  f.release(false);
  assert.equal((await result).status, 'upgraded');
  assert.equal(f.entries.get('song').lyrics, providerLyrics);
  assert.equal(f.playState.currentTrack.parsedLyrics[0].romanization, 'utau');
  assert.match(f.entries.get('other').lyrics, /主播手動選擇/);
  assert.equal(f.events.filter(([evt, d]) => evt === 'lyrics:updated' && d.trackId === 'song').length, 1);
});
