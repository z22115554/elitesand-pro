'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { root, romanizerFixture, plain } = require('./helpers/cpu-perf-fixtures');
const schema = require('../server/utils/track-schema');

function fixture({ playing = true } = {}) {
  const handlers = new Map();
  const manualLyricsCache = new Map();
  const media = new Map();
  const events = [];
  const pending = [];
  const ready = [];
  const track = { id: 'song' };
  const playState = { currentTrack: playing ? track : null, playlist: [track] };
  const romanizer = romanizerFixture({
    unavailable: true,
    mapper: (phonemes) => phonemes.join(''),
    g2p: (texts, options) => new Promise((resolve) => {
      pending.push(() => resolve(Array.from(texts, (_, i) => ({
        phonemes: ['auto-' + i],
        words: Array.from(options.wordLengths[i], (_, j) => ['word-' + i + '-' + j]),
      }))));
      ready.shift()?.();
    }),
  });
  const deps = {
    '../../../public/js/lyric-template-defaults': { TEMPLATE_IDS: [] },
    'opencc-js': { Converter: () => (text) => text },
    '../../utils/logger': { createLogger: () => ({ info() {}, warn() {} }) },
    '../../services/lrc-parser': { parseOffset: () => 0 },
    '../../utils/track-schema': schema,
    '../../services/romanizer': romanizer,
    '../../services/library-store': {
      updateMeta(id, patch) { media.set(id, { ...media.get(id), ...plain(patch) }); },
    },
  };
  const module = { exports: {} };
  const filename = join(root, 'server/routes/handlers/lyrics.js');
  vm.runInNewContext(readFileSync(filename, 'utf8'), {
    module, require: (name) => deps[name] || {},
  }, { filename });
  module.exports({ emit: (name, data) => events.push([name, plain(data)]) },
    { on: (name, handler) => handlers.set(name, handler) }, {
      playState, manualLyricsCache, trackOffsets: new Map(), persistState() {}, broadcastState() {},
    });

  return {
    playState, manualLyricsCache, media, events,
    async replace(text = 'きみ') {
      const started = new Promise((resolve) => ready.push(resolve));
      handlers.get('lyrics:manual')({
        trackId: 'song', lyrics: text, lyricsType: 'krc',
        parsedLyrics: [1000, 2000].map((time) => ({
          time, text, words: [{ time, duration: 300, text }],
        })),
      });
      await started;
    },
    edit(lineTime, xieyin) { handlers.get('xieyin:override')({ trackId: 'song', lineTime, xieyin }); },
    async finish() { pending.shift()(); await new Promise(setImmediate); },
  };
}

test('delayed G2P keeps the last manual reading in cache, media, active song and payload', async () => {
  const f = fixture();
  await f.replace();
  f.edit(1000, '第一版');
  f.edit(1000, '  主播手改  ');
  assert.equal(f.media.get('song').parsedLyrics[0].xieyin, '主播手改');
  await f.finish();
  const packet = f.events.find(([name]) => name === 'lyrics:romanized')[1];
  for (const lines of [f.manualLyricsCache.get('song').parsedLyrics,
    f.media.get('song').parsedLyrics, f.playState.currentTrack.parsedLyrics, packet.parsedLyrics]) {
    assert.equal(lines[0].xieyin, '主播手改');
    assert.equal(lines[0].xieyinManual, true);
    assert.equal(lines[0].phonetic, 'kimi');
    assert.equal(lines[0].words[0].xieyin, 'word-0-0');
    assert.equal(lines[1].xieyin, 'auto-1', 'the repeated lyric at another timestamp is untouched');
  }
});

test('an explicitly emptied manual reading stays empty when editing an idle song', async () => {
  const f = fixture({ playing: false });
  await f.replace();
  f.edit(2000, ' ');
  await f.finish();
  const lines = f.media.get('song').parsedLyrics;
  assert.equal(lines[1].xieyin, '');
  assert.equal(lines[1].xieyinManual, true);
  assert.equal(lines[0].xieyin, 'auto-0');
  assert.equal(f.events.some(([name]) => name === 'lyrics:romanized'), false);
});

test('replacing the lyrics discards the old pending result even with identical time and text', async () => {
  const f = fixture();
  await f.replace();
  f.edit(1000, '上一份手改');
  await f.replace();
  await f.finish();
  assert.equal(f.events.some(([name]) => name === 'lyrics:romanized'), false);
  await f.finish();
  const lines = f.media.get('song').parsedLyrics;
  assert.equal(lines[0].xieyin, 'auto-0');
  assert.notEqual(lines[0].xieyinManual, true);
});
