'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const handlerPath = require.resolve('../server/routes/handlers/lyrics');
const source = fs.readFileSync(handlerPath, 'utf8');
const oldLine = { time: 0, text: '歌う' };
const providerLyrics = '[0,500](0,500,0)歌う';

function fixture({ pauseSearch = false, initiallySuspect = false, resultType = 'krc' } = {}) {
  const events = [];
  const writes = [];
  const entries = new Map(['song', 'other'].map((id) => [id, {
    id, title: id, lyricsType: 'lrc', lyricsSuspect: initiallySuspect, parsedLyrics: [oldLine],
  }]));
  const playState = { playlist: Array.from(entries.values(), (t) => ({ ...t })) };
  playState.currentTrack = { ...playState.playlist[0] };
  let release;
  let entered;
  let searchStarted;
  let releaseSearch;
  const searching = new Promise((resolve) => { searchStarted = resolve; });
  const searchGate = new Promise((resolve) => { releaseSearch = resolve; });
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
      search: async () => {
        searchStarted();
        if (pauseSearch) await searchGate;
        return { type: resultType, lyrics: resultType === 'txt' ? '純文字歌詞' : providerLyrics, parsedLyrics: [oldLine], source: 'qq' };
      },
      parseByType: (lyrics) => [{ time: 0, text: lyrics.replace(/^\[[^\]]+\]/, '') }],
    } },
    '../../services/romanizer': {
      needsRomanization: (lines) => lines[0]?.text === oldLine.text,
      addRomanization: () => { entered(); return romanized; },
    },
    '../../services/library-store': {
      getEntry: (id) => entries.get(id),
      updateMeta(id, values) {
        writes.push({ id, values });
        entries.set(id, { ...entries.get(id), ...values });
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
    events, entries, playState, writes, manualLyricsCache, romanizing, release, searching, releaseSearch,
    upgrade: () => new Promise((resolve) => handlers.get('library:upgrade-word-lyrics')({ id: 'song' }, resolve)),
    manual: (trackId, text = '主播手動選擇') => handlers.get('lyrics:manual')({
      trackId, lyrics: '[00:00.00]' + text, lyricsType: 'lrc',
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

test('generated upgrades stop at either waiting stage when users repeatedly choose lyrics', async () => {
  for (let trial = 0; trial < 24; trial++) {
    const search = trial % 2 === 0;
    const alsoChangeOther = trial % 3 === 0;
    const failRomanization = trial % 5 === 0;
    const fixtureRun = fixture({ pauseSearch: search, initiallySuspect: trial % 4 === 0 });
    const result = fixtureRun.upgrade();
    try {
      await (search ? fixtureRun.searching : fixtureRun.romanizing);
      let lastText;
      for (let pickIndex = 0; pickIndex <= trial % 5; pickIndex++) {
        if (alsoChangeOther) fixtureRun.manual('other', '其他歌曲 ' + pickIndex);
        lastText = '最新的手選歌詞 ' + trial + '-' + pickIndex;
        fixtureRun.manual('song', lastText);
      }
      const expected = fixtureRun.entries.get('song');
      const checkpoint = [fixtureRun.writes.length, fixtureRun.events.length];
      fixtureRun.releaseSearch();
      if (!search) fixtureRun.release(failRomanization);
      assert.equal((await result).status, 'manual', 'trial ' + trial);
      assert.equal(fixtureRun.entries.get('song'), expected);
      assert.equal(expected.parsedLyrics[0].text, lastText);
      assert.equal(fixtureRun.playState.currentTrack.parsedLyrics[0].text, lastText);
      assert.equal(fixtureRun.playState.playlist[0].parsedLyrics[0].text, lastText);
      assert.equal(fixtureRun.manualLyricsCache.get('song').parsedLyrics[0].text, lastText);
      assert.deepEqual([fixtureRun.writes.length, fixtureRun.events.length], checkpoint);
    } finally {
      fixtureRun.releaseSearch();
      if (!search) fixtureRun.release(false);
    }
  }
});

test('generated plain-text upgrade responses neither update timed tracks nor flag them as mismatched', async () => {
  for (let trial = 0; trial < 16; trial++) {
    const f = fixture({ resultType: 'txt', initiallySuspect: trial % 2 === 1 });
    const before = f.entries.get('song');
    for (let i = 0; i <= trial % 4; i++) {
      const reply = await f.upgrade();
      assert.equal(reply.status, 'not-found');
      assert.equal(f.entries.get('song'), before);
      assert.deepEqual(f.events, []);
      assert.deepEqual(f.writes, []);
      assert.deepEqual(f.playState.currentTrack.parsedLyrics, [oldLine]);
    }
  }
});
