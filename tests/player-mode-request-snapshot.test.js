'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-request-snapshot-'));
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(async () => {
  await require('../server/utils/logger').shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});

const { createPlayerCache } = require('../server/services/player-mode-cache');
const { createPlayerMode } = require('../server/services/player-mode');
const TwitchRequestSettings = require('../public/js/twitch-request-settings');

test('Twitch 點歌快照保留佇列順序和更新後名稱，不查本機歌詞或音檔就緒', () => {
  const dataDir = root;
  const dir = path.join(dataDir, 'player-cache');
  fs.mkdirSync(dir, { recursive: true });
  const cache = createPlayerCache({ dir });
  fs.writeFileSync(path.join(dir, 'vidAAAAAAA1.mp3'), Buffer.alloc(40, 1));
  cache.add('vidAAAAAAA1', { filename: 'vidAAAAAAA1.mp3', title: '歌 vidAAAAAAA1', artist: '虛構' });
  let libraryReads = 0;
  let audioChecks = 0;
  let lyricsReads = 0;
  const player = createPlayerMode({
    io: { emit() {}, to() { return { emit() {} }; } },
    ctx: { playState: { playlist: [], twitchRequestSettings: TwitchRequestSettings.getDefaults() } },
    dataDir,
    getLyricsEngine: () => ({ parseByType: () => [] }),
    getRomanizer: () => ({ needsRomanization: () => false }),
    libraryStore: {
      getEntry(id) {
        libraryReads++;
        return { id, filename: id + '.mp3', get lyrics() { lyricsReads++; return '[00:01.00]測試'; }, lyricsType: 'lrc' };
      },
      getLibrary: () => [],
      audioExists() { audioChecks++; return true; },
      deriveYouTubeVideoId: () => '',
    },
  });
  const rows = Array.from({ length: 1999 }, (_, i) => ({ key: 'lib:t' + i, title: '本機 ' + i, artist: '原歌手' }));
  const online = { key: 'yt:vidAAAAAAA1', title: '舊曲名', artist: '舊歌手' };
  assert.equal(player.playItems([online, ...rows], rows[500].key).ok, true);
  const queue = player.panelState().queue;
  assert.equal(queue.items.length, 2000);
  libraryReads = audioChecks = lyricsReads = 0;
  const snapshot = player.requestSnapshot();
  assert.equal(snapshot.currentTrack, null, '尚待播放，不能對聊天室說正在播');
  assert.deepEqual(snapshot.session, { songs: [] });
  assert.equal(snapshot.playlist.length, queue.items.length);
  assert.deepEqual(snapshot.playlist.slice(0, 3).map(item => item.title), ['本機 500', '本機 501', '歌 vidAAAAAAA1']);
  assert.equal(snapshot.playlist[2].artist, '虛構');
  assert.deepEqual(snapshot.playlist.slice(0, 2).map(item => item.artist), ['原歌手', '原歌手']);
  const idleCounts = [libraryReads, audioChecks, lyricsReads];
  assert.equal(player.setMode('player').ok, true);
  assert.equal(player.start(rows[500].key).ok, true);
  libraryReads = audioChecks = lyricsReads = 0;
  const playing = player.requestSnapshot();
  assert.deepEqual(playing.currentTrack, { id: 't500', title: '本機 500', artist: '原歌手', libraryId: 't500' });
  assert.deepEqual(playing.playlist, snapshot.playlist);
  assert.deepEqual(idleCounts, [0, 0, 0]);
  assert.deepEqual([libraryReads, audioChecks, lyricsReads], [0, 0, 0]);
});
