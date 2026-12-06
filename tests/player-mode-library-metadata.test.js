'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPlayerMode } = require('../server/services/player-mode');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');
function fixture(t, count, usePeek = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ep-player-meta-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lyricFile = path.join(dir, 'fixture-lyrics.json');
  fs.writeFileSync(lyricFile, JSON.stringify({ lyrics: '[00:01.00]fixture', lyricsType: 'lrc', parsedLyrics: [{ time: 1000, text: 'fixture' }] }));
  const pool = new Map(Array.from({ length: count }, (_, n) => {
    const id = 'song' + n;
    return [id, { id, videoId: 'vid' + String(n).padStart(8, '0'), title: 'song ' + n,
      filename: n === 1 ? 'not-found.mp3' : 'fixture.mp3',
      cover: n === 1 ? 'https://invalid.example/cover.jpg' : '/api/cover/fixture.jpg' }];
  }));
  fs.writeFileSync(path.join(dir, 'fixture.mp3'), Buffer.alloc(32));
  let reads = 0;
  const libraryStore = {
    getEntry(id) {
      const meta = pool.get(id);
      if (!meta) return null;
      reads++;
      return { ...meta, ...JSON.parse(fs.readFileSync(lyricFile, 'utf8')) };
    },
    getLibrary: () => [...pool.values()],
    audioExists: (name) => fs.existsSync(path.join(dir, name)),
  };
  if (usePeek) libraryStore.peekEntry = (id) => pool.get(id) || null;
  const player = createPlayerMode({
    io: { emit() {} }, ctx: { playState: { twitchRequestSettings: TwitchRequestSettings.getDefaults() } },
    dataDir: dir, downloadsDir: dir, libraryStore,
    getAudioProcessor: () => ({}),
    getRomanizer: () => ({ needsRomanization: () => false }),
    getLyricsEngine: () => ({ parseByType: () => [] }),
  });
  player.playItems([...pool.values()].map(entry => ({ key: 'lib:' + entry.id, title: entry.title })), 'lib:song0');
  return { player, reads: () => reads, reset: () => { reads = 0; } };
}
test('播放器清單只為可播放歌曲判斷歌詞標記時才讀完整歌詞', (t) => {
  const h = fixture(t, 2000);
  h.reset();
  const items = h.player.panelState().queue.items;
  assert.equal(items.length, 2000);
  assert.equal(items[0].status, 'ready');
  assert.equal(items[0].lyricLevel, 'line');
  assert.equal(items[0].cover, '/api/cover/fixture.jpg');
  assert.equal(items[0].canBlacklist, true);
  assert.equal(items[0].lyrics, undefined);
  assert.equal(items[1].status, 'waiting');
  assert.equal(items[1].lyricLevel, undefined);
  assert.equal(items[1].cover, undefined);
  assert.equal(h.reads(), 1999);
});
test('查音檔路徑不展開歌詞；舊的媒體庫介面仍可用', (t) => {
  const current = fixture(t, 3);
  current.reset();
  assert.match(current.player.audioPathFor('lib:song0'), /fixture\.mp3$/);
  assert.equal(current.player.audioPathFor('lib:song1'), null);
  assert.equal(current.reads(), 0);
  const legacy = fixture(t, 3, false);
  assert.deepEqual(legacy.player.panelState().queue.items, current.player.panelState().queue.items);
});
