'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { createBackupBuffer } = require('../server/services/backup-archive');
const { stageRestore, applyPendingRestoreIfNeeded } = require('../server/services/backup-restore-apply');
const { MAX_OFFSET_MS, sanitizeTrack } = require('../server/utils/track-schema');

function roundTrip(track, trackOffsets = {}) {
  const dirs = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-source-offsets-'));
  const source = path.join(dirs, 'source');
  const target = path.join(dirs, 'target');
  try {
    fs.mkdirSync(source);
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(source, 'state.json'), JSON.stringify({ playlist: [track], trackOffsets }));
    fs.writeFileSync(path.join(source, 'library.json'), JSON.stringify({ schemaVersion: 2, entries: { [track.id]: track } }));
    const { buffer, manifest } = createBackupBuffer({ dataDir: source, appVersion: '1.3.4' });
    const zip = new AdmZip(buffer);
    const packedState = JSON.parse(zip.getEntry('data/state.json').getData());
    const packedLibrary = JSON.parse(zip.getEntry('data/library.json').getData());
    assert.equal(stageRestore({ dataDir: target, buffer, currentAppVersion: '1.3.4' }).ok, true);
    assert.equal(applyPendingRestoreIfNeeded({ dataDir: target, appVersion: '1.3.4' }).ok, true);
    return {
      manifest,
      packedState,
      packedLibrary,
      restoredState: JSON.parse(fs.readFileSync(path.join(target, 'state.json'), 'utf8')),
      restoredLibrary: JSON.parse(fs.readFileSync(path.join(target, 'library.json'), 'utf8')),
    };
  } finally {
    fs.rmSync(dirs, { force: true, recursive: true });
  }
}

function copies(moved, id) {
  return [moved.packedState.playlist[0], moved.packedLibrary.entries[id],
    moved.restoredState.playlist[0], moved.restoredLibrary.entries[id]];
}

const track = {
  id: 'fixture-song', entryId: 'fixture-row', title: 'Synthetic song', source: 'local',
  lyricsSource: 'kugou', lyricsType: 'lrc', lyrics: '[00:02.10]一行\n[00:04.20]兩行',
  parsedLyrics: [{ time: 2100, text: '一行' }, { time: 4200, text: '兩行' }],
};

test('move-to-new-PC backup retains each supported lyric-source offset, including explicit zero', () => {
  const offsets = {
    betterlyrics: 17, paxsenix: 41, kugou: -310, qqmusic: -20,
    lrclib: 740, netease: 270, lrcred: -33, manual: 0,
  };
  const moved = roundTrip({ ...track, lyricsOffsetsBySource: offsets }, { [track.id]: -310 });
  for (const copy of copies(moved, track.id)) {
    assert.deepEqual(copy.lyricsOffsetsBySource, offsets);
    assert.equal(copy.lyricsSource, track.lyricsSource);
    assert.equal(copy.lyrics, track.lyrics);
    assert.deepEqual(copy.parsedLyrics, track.parsedLyrics);
  }
  assert.deepEqual(sanitizeTrack(moved.restoredState.playlist[0]).lyricsOffsetsBySource, offsets);
  assert.deepEqual(moved.packedState.trackOffsets, { [track.id]: -310 });
  assert.deepEqual(moved.restoredState.trackOffsets, moved.packedState.trackOffsets);
});

test('backup keeps only finite numeric offsets for known sources and reuses the existing limits', () => {
  const moved = roundTrip({ ...track, lyricsOffsetsBySource: {
    lrclib: MAX_OFFSET_MS + 1, kugou: -(MAX_OFFSET_MS + 1), manual: 0,
    netease: '45', betterlyrics: null, qqmusic: [2], paxsenix: {}, lrcred: false,
    'legacy-source': 100, 'made-up-source': -500,
  } });
  for (const copy of copies(moved, track.id)) {
    assert.deepEqual(copy.lyricsOffsetsBySource, { lrclib: MAX_OFFSET_MS, kugou: -MAX_OFFSET_MS, manual: 0 });
  }
});

test('backups without saved source offsets still round-trip without inventing any', () => {
  const legacy = roundTrip(track);
  const withoutKnown = roundTrip({ ...track, lyricsOffsetsBySource: { 'legacy-source': 700, manual: '0' } });
  for (const moved of [legacy, withoutKnown]) {
    assert.equal(moved.manifest.formatVersion, 1);
    for (const copy of copies(moved, track.id)) {
      assert.equal(Object.hasOwn(copy, 'lyricsOffsetsBySource'), false);
      assert.equal(copy.lyrics, track.lyrics);
    }
  }
});
