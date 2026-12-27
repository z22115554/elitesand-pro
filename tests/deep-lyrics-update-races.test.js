'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const vm = require('node:vm');

const filename = require.resolve('../server/routes/handlers/lyrics');
const source = readFileSync(filename, 'utf8');
const realRequire = createRequire(filename);
const { CONTROL_ROOM } = require('../server/utils/socket-broadcast');
const { autoParseLyrics } = require('../server/services/lrc-parser');

function gate() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

function fixture({ playing = true, romanize = false, retime = false, project = false, decode = null, fileOffset = 0, autoSource = null } = {}) {
  const id = 'synthetic-song';
  const original = {
    id, title: 'Synthetic Song', lyrics: (fileOffset ? '[offset:' + fileOffset + ']\n' : '') + '[00:01.00]Beginning', lyricsType: 'lrc', lrcOffset: fileOffset,
    lyricsSource: 'lrclib', parsedLyrics: [{ time: 1000, text: 'Beginning' }],
    vocalsFile: 'synthetic-vocals.wav',
  };
  const media = new Map([[id, structuredClone(original)]]);
  const playlist = ['first', 'repeat'].map((entryId) => ({ ...structuredClone(original), entryId }));
  const playState = { playlist, currentTrack: playing ? structuredClone(playlist[0]) : null };
  const romanization = gate();
  const handlers = new Map();
  const packets = [];
  const emit = (room) => (event, data) => packets.push({ room, event, data: structuredClone(data) });
  const updates = [];
  const context = {
    playState, trackOffsets: new Map(), manualLyricsCache: new Map(),
    trackSyncConfirmed: new Set(), lyricOffsetSyncTimers: new Map(),
    persistState() {}, broadcastState() {}, isReadOnlyProjected: () => project,
    playerMode: {
      onLibraryLyricsUpdated(update) { updates.push(['lyrics', update.trackId]); },
      onLibraryOffsetUpdated(trackId) { updates.push(['offset', trackId]); },
    },
  };
  const mocks = {
    '../../utils/logger': { createLogger: () => ({ info() {}, warn() {} }) },
    '../../utils/app-paths': { downloadsDir: 'isolated-test' },
    '../../services/audio-processor': { runFfmpegQueued: (task) => task() },
    '../../services/usage-telemetry': { recordFeature() {} },
    '../../services/auto-sync': {
      decodeMono: () => decode?.promise || new Float32Array(4),
      estimateOffset: (_samples, lines) => autoSource && lines[0]?.text === 'Beginning'
        ? { accepted: false, reason: 'LOW_CONFIDENCE' }
        : { accepted: true, offsetMs: 640, peakZ: 9, peakRatio: 2, method: 'correlation' },
      isWordLevel: (lines) => Boolean(lines[0]?.words?.length),
      vocalOnsetFinder: () => () => null,
    },
    '../../services/align-runtime-provider': { isAvailable: () => retime },
    '../../services/precise-sync': {
      isChineseLyrics: () => retime, detectLanguage: () => null, toWorkerLines: (lines) => lines,
      retimeLines: (lines) => ({ lines: lines.map((line) => ({ ...line, time: line.time + 1000 })) }),
    },
    '../../services/align-model-jobs': { alignLines: async () => ({}), hasSenseVoice: () => false },
    '../../services/lyric-offset-sync': { lyricsKeyFor: () => null },
    '../../services/library-store': {
      getEntry: (trackId) => structuredClone(media.get(trackId)),
      updateMeta: (trackId, patch) => media.set(trackId, { ...media.get(trackId), ...structuredClone(patch) }),
    },
    '../../services/lyrics-engine': { LyricsEngine: {
      parseByType: (lyrics) => autoParseLyrics(lyrics).lines,
      searchAllSources: async () => autoSource ? [autoSource] : [],
      search: async () => ({
        lyrics: '[2000,500](0,500,0)Beginning', type: 'krc', source: 'qq',
        parsedLyrics: [{ time: 2000, text: 'Beginning', words: [{ time: 2000, duration: 500, text: 'Beginning' }] }],
      }),
    } },
    '../../services/romanizer': {
      needsRomanization: () => romanize,
      addRomanization: () => romanization.promise,
    },
    fs: { existsSync: () => true, statSync: () => ({ size: 8, mtimeMs: 1 }) },
  };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module, setTimeout, clearTimeout, setImmediate,
    require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : realRequire(name),
  }, { filename });
  module.exports({ emit: emit(null), to: (room) => ({ emit: emit(room) }) }, {
    on: (event, handler) => handlers.set(event, handler), emit() {},
  }, context);
  return {
    id, context, media, playState, packets, updates,
    run: (event, data = { trackId: id }) => new Promise((resolve) => handlers.get(event)(data, resolve)),
    replace: (text = 'New synthetic lyric', options = {}) => handlers.get('lyrics:manual')({
      trackId: id, lyrics: '[00:01.00]' + text, lyricsType: 'lrc',
      parsedLyrics: [{ time: 1000, text }], source: 'manual', ...options,
    }),
    edit: (lineTime, xieyin) => handlers.get('xieyin:override')({ trackId: id, lineTime, xieyin }),
    reset: () => handlers.get('offset:reset')(id),
    confirm: () => handlers.get('sync:confirm')({ trackId: id, confirmed: true }),
    project: () => { project = true; },
    finishRomanization: async (text) => {
      romanization.release([{ time: 1000, text, phonetic: 'reading', xieyin: 'automatic' }]);
      await new Promise(setImmediate);
    },
  };
}

test('replacing lyrics updates every occurrence of the same song', () => {
  const f = fixture();
  f.replace();
  for (const track of [f.playState.currentTrack, ...f.playState.playlist]) {
    assert.equal(track.lyrics, '[00:01.00]New synthetic lyric');
    assert.equal(track.parsedLyrics[0].text, 'New synthetic lyric');
    assert.equal(track.lyricsSource, 'manual');
  }
});

test('background romanization and subsequent manual readings persist for queued duplicates', async () => {
  const f = fixture({ playing: false, romanize: true });
  f.replace('New synthetic lyric');
  await f.finishRomanization('New synthetic lyric');
  f.edit(1000, '');
  const expected = [{ time: 1000, text: 'New synthetic lyric', phonetic: 'reading', xieyin: '', xieyinManual: true }];
  for (const lyrics of [f.media.get(f.id), f.context.manualLyricsCache.get(f.id), ...f.playState.playlist]) {
    assert.deepEqual(structuredClone(lyrics.parsedLyrics), expected);
  }
  assert.equal(f.packets.some(({ event }) => event === 'lyrics:romanized'), false);
});

test('late live romanization goes to live controls while OBS shows the player projection', async () => {
  const f = fixture({ romanize: true });
  f.replace('New synthetic lyric');
  f.project();
  await f.finishRomanization('New synthetic lyric');
  const packets = f.packets.filter(({ event }) => event === 'lyrics:romanized');
  assert.equal(packets.length, 1);
  assert.equal(packets[0].room, CONTROL_ROOM);
  assert.equal(packets[0].data.parsedLyrics[0].phonetic, 'reading');
  assert.deepEqual(f.updates, [['lyrics', f.id]]);
});

test('resetting an already-zero offset while auto-sync is running keeps the manual reset', async () => {
  const decode = gate();
  const f = fixture({ decode });
  const pending = f.run('offset:auto');
  f.reset();
  decode.release(new Float32Array(4));
  assert.deepEqual(structuredClone(await pending), { ok: true, applied: false, reason: 'CHANGED' });
  assert.equal(f.context.trackOffsets.has(f.id), false);
});

test('auto-sync cannot apply offsets measured before a word-lyrics upgrade', async () => {
  const decode = gate();
  const f = fixture({ decode });
  const pending = f.run('offset:auto');
  assert.equal((await f.run('library:upgrade-word-lyrics', { id: f.id })).status, 'upgraded');
  decode.release(new Float32Array(4));
  assert.deepEqual(structuredClone(await pending), { ok: true, applied: false, reason: 'CHANGED' });
  assert.equal(f.playState.currentTrack.lyricsType, 'krc');
  assert.equal(f.context.trackOffsets.has(f.id), false);
});

test('auto-sync undo keeps a reading edited after automatic line retiming', async () => {
  const f = fixture({ retime: true });
  const result = await f.run('offset:auto');
  assert.equal(result.retimedLines, 1);
  f.edit(2000, 'A deliberately edited reading');
  assert.deepEqual(structuredClone(await f.run('offset:auto-undo')), { ok: false, code: 'CHANGED' });
  assert.equal(f.playState.currentTrack.parsedLyrics[0].xieyin, 'A deliberately edited reading');
  assert.equal(f.media.get(f.id).parsedLyrics[0].xieyin, 'A deliberately edited reading');
});


test('live offsets are scoped to live controls and the player checks its own offset', () => {
  const f = fixture({ project: true });
  f.reset();
  const packet = f.packets.find(({ event }) => event === 'offset:update');
  assert.equal(packet.room, CONTROL_ROOM);
  assert.deepEqual(packet.data, { trackId: f.id, offset: 0 });
  assert.deepEqual(f.updates, [['offset', f.id]]);
});

test('background auto-sync keeps a confirmation made during analysis', async () => {
  const decode = gate();
  const f = fixture({ decode });
  const pending = f.run('offset:auto', { trackId: f.id, skipConfirmed: true });
  f.confirm();
  decode.release(new Float32Array(4));
  assert.deepEqual(structuredClone(await pending), { ok: true, applied: false, reason: 'CHANGED' });
  assert.equal(f.context.trackSyncConfirmed.has(f.id), true);
  assert.equal(f.context.trackOffsets.has(f.id), false);
});


test('auto-sync carries the chosen lyric file default and restores the original on undo', async () => {
  for (const candidateOffset of [0, -210]) {
    const text = 'Synthetic alternate';
    const autoSource = {
      type: candidateOffset ? 'lrc' : 'krc', source: 'qqmusic',
      lyrics: candidateOffset ? '[offset:-210]\n[00:02.00]' + text : '[2000,500](0,500,0)' + text,
      parsedLyrics: [{ time: 2000, text }],
    };
    for (const action of ['reset', 'undo']) {
      const f = fixture({ autoSource, fileOffset: 350 });
      assert.equal((await f.run('offset:auto')).applied, true);
      assert.equal(f.playState.currentTrack.lrcOffset || 0, candidateOffset);
      assert.equal(f.media.get(f.id).lrcOffset, candidateOffset);
      if (action === 'reset') {
        f.reset();
        assert.equal(f.playState.currentOffset, candidateOffset);
      } else {
        assert.equal((await f.run('offset:auto-undo')).ok, true);
        assert.equal(f.playState.currentOffset, 350);
        assert.equal(f.media.get(f.id).lrcOffset, 350);
        assert.equal(f.playState.currentTrack.lyricsType, 'lrc');
      }
    }
  }
});

test('replacing a library-only lyric clears the old file default without touching a manual adjustment', () => {
  for (const manualAdjustment of [false, true]) {
    const f = fixture({ playing: false, fileOffset: 350 });
    f.playState.playlist.length = 0;
    f.context.trackOffsets.set(f.id, manualAdjustment ? 420 : 350);
    f.replace('New synthetic lyric', { source: 'lrclib' });
    assert.equal(f.context.trackOffsets.get(f.id), manualAdjustment ? 420 : 0);
    assert.equal(f.media.get(f.id).lrcOffset, 0);
  }
});

test('auto-sync undo cannot apply a prior offset after the library upgrades the lyrics', async () => {
  const f = fixture();
  assert.equal((await f.run('offset:auto')).applied, true);
  assert.equal((await f.run('library:upgrade-word-lyrics', { id: f.id })).status, 'upgraded');
  assert.deepEqual(structuredClone(await f.run('offset:auto-undo')), { ok: false, code: 'CHANGED' });
  assert.equal(f.playState.currentTrack.lyricsType, 'krc');
  assert.equal(f.context.trackOffsets.get(f.id), 640);
});

test('undoing an offset-only auto-sync leaves an edited reading intact', async () => {
  const f = fixture();
  assert.equal((await f.run('offset:auto')).applied, true);
  f.edit(1000, 'A deliberately edited reading');
  assert.deepEqual(structuredClone(await f.run('offset:auto-undo')), { ok: true, restoredLyrics: false });
  assert.equal(f.context.trackOffsets.has(f.id), false);
  assert.equal(f.playState.currentTrack.parsedLyrics[0].xieyin, 'A deliberately edited reading');
});
