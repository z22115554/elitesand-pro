'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { sanitizePlaylist } = require('../server/utils/track-schema');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const bgm = read('server/routes/handlers/bgm.js');
const library = read('server/routes/handlers/library.js');

function fixture(ids, tracks) {
  const reads = { hydrated: 0, peeked: 0 };
  const entries = new Map(tracks.map(track => [track.id, track]));
  const ctx = {
    libraryStore: {
      getEntry(id) { reads.hydrated++; return entries.get(id); },
      peekEntry(id) { reads.peeked++; return entries.get(id); },
      getAudioExistsLookup: () => name => name !== 'missing.mp3',
    },
    bgmPlaylist: { list: () => [...ids] },
    sanitizePlaylist,
  };
  vm.runInNewContext(library.slice(library.indexOf('function buildTrackFromEntry('), library.indexOf('/**', library.indexOf('function buildTrackFromEntry('))) +
    bgm.slice(bgm.indexOf('function buildPlayableList('), bgm.indexOf('function registerBgmHandlers(')), ctx);
  return { reads, build: ctx.buildPlayableList, normal: ctx.buildTrackFromEntry };
}

test('BGM projects playable metadata without hydrating or serializing lyrics', () => {
  const song = { id: 'local-1', title: 'Track', filename: 'local.mp3', artist: 'test', source: 'local', duration: 91,
    lyrics: '[00:00.00]Words', parsedLyrics: [{ time: 0, text: 'Words' }], lyricsType: 'lrc',
    loudnessLufs: -16, pitchShift: 2, vocalsFile: 'vocals.wav', instrumentalFile: 'backing.wav',
    sections: [{ start: 0, end: 5, label: 'intro' }], sectionsStatus: 'done' };
  const f = fixture(['local-1'], [song]);
  const out = f.build();
  assert.deepEqual(f.reads, { hydrated: 0, peeked: 1 });
  assert.deepEqual(Array.from(out.tracks), sanitizePlaylist([{
    ...f.normal(song), lyrics: null, parsedLyrics: null,
  }]));
  assert.equal(out.tracks[0].loudnessLufs, -16);
  assert.equal(out.tracks[0].lyrics, null);
  assert.equal(out.tracks[0].parsedLyrics, null);
  assert.equal(f.normal(song).lyrics, song.lyrics, 'regular and public song requests keep the original builder behavior');
});

test('BGM keeps ordered membership, missing items and URL retry details', () => {
  const ids = ['a', 'retry', 'missing', 'b'];
  const f = fixture(ids, [
    { id: 'b', title: 'B', filename: 'b.mp3' },
    { id: 'retry', title: 'Retry', filename: 'missing.mp3', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
    { id: 'a', title: 'A', filename: 'a.mp3' },
  ]);
  const out = f.build();
  assert.deepEqual(out.trackIds, ids);
  assert.deepEqual(Array.from(out.tracks, x => x.id), ['a', 'b']);
  assert.equal(out.needsDownload[0].id, 'retry');
  assert.equal(out.needsDownload[0].url, 'https://www.youtube.com/watch?v=aaaaaaaaaaa');
  assert.equal(out.missing, 1);
});
