'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const os = require('node:os');
const path = require('node:path');

const handlerPath = require.resolve('../server/routes/handlers/lyrics');
const source = fs.readFileSync(handlerPath, 'utf8');
const oldLine = { time: 0, text: '歌う' };
const providerLyrics = '[0,500](0,500,0)歌う';

function fixture({ pauseSearch = false, initiallySuspect = false, resultType = 'krc', captureRooms = false } = {}) {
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
  const packets = [];
  if (captureRooms) {
    io.emit = (event, payload) => packets.push({ room: null, event, payload });
    io.to = room => ({ emit: (event, payload) => packets.push({ room, event, payload }) });
  }
  const manualLyricsCache = new Map();
  const ctx = { playState, manualLyricsCache, trackOffsets: new Map(), persistState() {}, broadcastState() {} };
  module.exports(io, { on: (evt, fn) => handlers.set(evt, fn) }, ctx);
  return {
    io, ctx, packets, events, entries, playState, writes, manualLyricsCache, romanizing, release, searching, releaseSearch,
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


for (const state of ['live', 'empty player', 'other song', 'shared library lyrics', 'player manual lyrics', 'only in player', 'waiting in player']) {
  test(`late word upgrade keeps the projected lyric source correct: ${state}`, async () => {
    const { createPlayerMode } = require('../server/services/player-mode');
    const { CONTROL_ROOM, READ_ONLY_ROOM } = require('../server/utils/socket-broadcast');
    const f = fixture({ pauseSearch: true, captureRooms: true });
    for (const entry of f.entries.values()) Object.assign(entry, { filename: entry.id + '.wav', lyrics: '[00:00.00]歌う' });
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'word-upgrade-projection-'));
    const player = createPlayerMode({
      io: f.io, ctx: f.ctx, dataDir, downloadsDir: dataDir,
      libraryStore: { getEntry: id => f.entries.get(id), audioExists: () => true },
      getLyricsEngine: () => ({ parseByType: () => [] }),
      getRomanizer: () => ({ needsRomanization: () => false }),
    });
    f.ctx.playerMode = player;
    let projected = false;
    f.ctx.setReadOnlyProjection = projection => { projected = !!projection; };
    f.ctx.isReadOnlyProjected = () => projected;
    try {
      const upgrading = f.upgrade();
      await f.searching;
      if (state !== 'live') assert.equal(player.setMode('player').ok, true);
      if (state !== 'live' && state !== 'empty player') {
        if (state === 'only in player' || state === 'waiting in player') {
          f.playState.currentTrack = null;
          f.playState.playlist = [];
        }
        const key = state === 'other song' ? 'lib:other' : 'lib:song';
        assert.equal(player.playNow({ key }).ok, true);
        if (state !== 'waiting in player') assert.equal(player.start(key).ok, true);
        if (state === 'player manual lyrics') {
          assert.equal(player.setLyrics(key, { lyrics: '[00:00.00]別の歌詞', source: 'manual' }).ok, true);
        }
      }
      f.packets.length = 0;
      f.releaseSearch();
      await f.romanizing;
      f.release(false);
      assert.equal((await upgrading).status, 'upgraded');
      assert.equal(f.entries.get('song').lyrics, providerLyrics);
      if (f.playState.currentTrack) assert.equal(f.playState.currentTrack.lyrics, providerLyrics);
      const updates = f.packets.filter(message => message.event === 'lyrics:updated');
      assert.equal(updates.filter(message => message.room == null || message.room === CONTROL_ROOM).length, f.playState.currentTrack ? 1 : 0);
      const readOnly = updates.filter(message => message.room == null || message.room === READ_ONLY_ROOM);
      assert.equal(readOnly.length, ['live', 'shared library lyrics', 'only in player'].includes(state) ? 1 : 0);
      const panel = f.packets.filter(message => message.room === CONTROL_ROOM && message.event === 'player:now');
      const followsLibrary = ['shared library lyrics', 'only in player', 'waiting in player'].includes(state);
      assert.equal(panel.length, followsLibrary ? 1 : 0);
      if (followsLibrary) assert.equal(panel[0].payload.lyricsType, 'krc');
      if (readOnly.length) {
        assert.equal(readOnly[0].payload.trackId, 'song');
        assert.equal(readOnly[0].payload.lyrics, providerLyrics);
      }
    } finally {
      f.releaseSearch();
      f.release(false);
      player.saveNow();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
}

for (const phase of ['search', 'romanization']) {
  for (const action of ['delete', 'edit', 'replace']) {
    test(`逐字升級等待 ${phase} 時歌曲異動 ${action}，不把舊結果寫回`, async () => {
      const f = fixture({ pauseSearch: true });
      const upgrading = f.upgrade();
      await f.searching;
      if (phase === 'romanization') {
        f.releaseSearch();
        await f.romanizing;
      }
      if (action === 'delete') f.entries.delete('song');
      if (action === 'edit') f.entries.set('song', { ...f.entries.get('song'), lyricsEdited: true });
      if (action === 'replace') f.entries.set('song', { ...f.entries.get('song'), title: '新歌', lyrics: '新版' });
      const before = f.entries.get('song');
      f.releaseSearch();
      f.release(false);
      const reply = await upgrading;
      assert.notEqual(reply.status, 'upgraded');
      assert.equal(f.entries.get('song'), before);
      assert.deepEqual(f.writes, []);
      assert.deepEqual(f.events, []);
      assert.equal(f.playState.currentTrack.lyricsType, 'lrc');
    });
  }
}
