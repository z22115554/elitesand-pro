'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const sharedSrc = fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8').replace(/\r\n/g, '\n');
const src = fs.readFileSync(path.join(__dirname, '../public/js/prompter.js'), 'utf8').replace(/\r\n/g, '\n');

function fixture() {
  let now = 0;
  let scroll = [];
  const rows = Array.from({ length: 8 }, (_, index) => {
    const classes = new Set(['pt-line']);
    return {
      classes,
      classList: { add: (...keys) => keys.forEach(key => classes.add(key)), remove: (...keys) => keys.forEach(key => classes.delete(key)) },
      scrollIntoView: () => scroll.push(index),
    };
  });
  const sharedCtx = { window: {}, document: {} };
  vm.runInNewContext(sharedSrc, sharedCtx);
  const ctx = {
    window: { SharedUtils: sharedCtx.window.SharedUtils },
    parsedLines: rows.map((_, index) => ({ time: (index + 1) * 1000 })),
    activeLineIndex: -1, currentOffsetMs: 0, getCurrentTimeMs: () => now,
    dom: { lyrics: {
      children: rows,
      scrollTo: ({ top, behavior }) => {
        assert.equal(top, 0);
        assert.equal(behavior, 'instant');
        scroll.push('intro');
      },
      querySelector: value => rows[Number(value.match(/"(\d+)"/)[1])] || null,
      querySelectorAll: () => rows.filter(x => x.classes.has('pt-line--active') || x.classes.has('pt-line--next')),
    } },
  };
  vm.runInNewContext(src.slice(src.indexOf('  function updateLyricsHighlight('), src.indexOf('  // 點歌詞跳到')), ctx);
  const handlers = {}, noop = () => {};
  Object.assign(ctx, {
    SocketClient: { on(event, callback) { handlers[event] = callback; } },
    currentTrackId: 'A', currentEntryId: 'one', isPlaying: false, isScrubbing: false, syncTimeMs: 0, s2tEnabled: false,
    reconcileCurrentTrackIndex(track) { ctx.currentTrackId = track.id; ctx.currentEntryId = track.entryId; },
    renderLyricsSkeleton() { ctx.activeLineIndex = -1; for (const row of rows) row.classes.clear(); },
    setProgressDisplay: noop, setPlayIcon: noop, ensureTicking: noop, stopTicking: noop, renderPlaylist: noop,
    performance: { now: () => 0 },
  });
  ctx.dom.npTitle = {};
  ctx.dom.npArtist = {};
  vm.runInNewContext(src.slice(src.indexOf("  SocketClient.on('play:track'"), src.indexOf("  window.addEventListener('i18n:change'")), ctx);
  return {
    receive(event, payload) { now = typeof payload.currentTime === 'number' ? payload.currentTime * 1000 : 0; handlers[event](payload); },
    seek(seconds) { now = seconds * 1000; ctx.updateLyricsHighlight(); },
    get(bit) { return rows.flatMap(({ classes }, i) => classes.has('pt-line--' + bit) ? [i] : []); },
    scroll: () => scroll.slice(),
  };
}

test('a new track waiting for its first lyric reveals the intro once, without an active line', () => {
  const f = fixture();
  const track = { id: 'B', title: 'B', parsedLyrics: [{ time: 8000, text: 'new' }], autoplay: false };
  f.seek(7);
  f.receive('play:track', track);
  f.seek(5);
  assert.deepEqual(f.get('active'), []);
  assert.deepEqual(f.scroll(), [6, 'intro']);
  f.seek(8);
  assert.deepEqual(f.scroll(), [6, 'intro', 0]);
  f.receive('play:track', { ...track, parsedLyrics: [] });
  f.receive('play:track', { ...track, offset: 8000 });
  assert.deepEqual(f.scroll(), [6, 'intro', 0, 0]);
});

test('only a confirmed paused switch during the intro resets a manually scrolled snapshot', () => {
  const snapshot = (id, entryId, state = {}) => {
    const f = fixture();
    const currentTrack = { id, entryId, title: 'renamed', parsedLyrics: [{ time: 8000, text: 'edited' }] };
    const data = { currentTrack, currentTime: 0, isPlaying: false, ...state };
    if (data.currentTime === undefined) delete data.currentTime;
    f.receive('state:sync', data);
    return f.scroll();
  };
  assert.deepEqual(snapshot('B', 'two'), ['intro']);
  assert.deepEqual(snapshot('A', 'two'), ['intro']);
  assert.deepEqual(snapshot('A', 'one'), []);
  assert.deepEqual(snapshot('A', undefined), []);
  for (const currentTime of [undefined, null, -1, NaN, Infinity, '0']) {
    assert.equal(snapshot('B', 'two', { currentTime }).includes('intro'), false);
  }
  assert.deepEqual(snapshot('B', 'two', { currentTime: 9 }), [0]);
  assert.deepEqual(snapshot('B', 'two', { isPlaying: true, playbackAgeMs: 10000 }), []);
});

test('rewinding several prompter lyrics clears finished styling on all upcoming lines', () => {
  const f = fixture();
  for (const t of [1, 2, 3, 4, 5, 6]) f.seek(t);
  assert.deepEqual(f.get('past'), [0, 1, 2, 3, 4]);
  f.seek(3);
  assert.deepEqual(f.get('active'), [2]);
  assert.deepEqual(f.get('next'), [3]);
  assert.deepEqual(f.get('past'), [0, 1]);
  f.seek(4);
  assert.deepEqual(f.get('active'), [3]);
  assert.deepEqual(f.get('next'), [4]);
  assert.deepEqual(f.get('past'), [0, 1, 2]);
  assert.deepEqual(f.scroll().slice(-2), [2, 3]);
});

test('jumping before the first lyric leaves no dimmed future lines or extra active row', () => {
  const f = fixture();
  for (const t of [1, 2, 6, 8]) f.seek(t);
  f.seek(0);
  assert.deepEqual(f.get('active'), []);
  assert.deepEqual(f.get('next'), [0]);
  assert.deepEqual(f.get('past'), []);
  assert.equal(f.scroll().at(-1), 'intro');
  const end = f.scroll();
  f.seek(0.2);
  assert.deepEqual(f.scroll(), end);
  f.seek(8);
  assert.deepEqual(f.get('active'), [7]);
  assert.deepEqual(f.get('next'), []);
});

test('a paused playlist reorder keeps the lyric rows but a changed view or playback position still redraws', () => {
  const handlers = {}, noop = () => {};
  let draws = 0, highlights = 0, lists = 0;
  const shared = { window: {}, document: {} };
  vm.runInNewContext(sharedSrc, shared);
  const ctx = {
    window: shared.window, SocketClient: { on(event, fn) { handlers[event] = fn; } },
    playlist: [], currentTrackId: null, currentEntryId: null, parsedLines: [], s2tEnabled: true,
    isPlaying: false, isScrubbing: false, syncTimeMs: 0, currentOffsetMs: 0, performance: { now: () => 42 },
    dom: { npTitle: {}, npArtist: {} }, setPlayIcon: noop, setProgressDisplay: noop, ensureTicking: noop, stopTicking: noop,
    reconcileCurrentTrackIndex(t) { ctx.currentTrackId = t.id; ctx.currentEntryId = t.entryId; },
    renderLyricsSkeleton() { draws++; }, updateLyricsHighlight() { highlights++; }, renderPlaylist() { lists++; },
  };
  vm.runInNewContext(src.slice(src.indexOf("  SocketClient.on('playlist:update'"), src.indexOf("  window.addEventListener('i18n:change'")), ctx);
  const line = { time: 1000, text: '歌', translation: 'song', phonetic: 'uta', xieyin: '烏塔', furigana: [{ text: '歌', reading: 'うた' }] };
  const track = { id: 'a', entryId: 'one', title: 'A', parsedLyrics: [line] };
  const state = { currentTrack: track, currentTime: 2, currentOffset: 0, isPlaying: false, playlist: [track] };
  const sync = () => handlers['state:sync'](structuredClone(state));
  sync();
  state.playlist.unshift({ id: 'b' });
  handlers['playlist:update'](state.playlist);
  track.title = 'renamed';
  sync();
  assert.equal(draws, 1, 'a new array with identical lyrics must not reset scrolling or keyboard focus');
  assert.equal(ctx.dom.npTitle.textContent, 'renamed');
  assert.deepEqual([lists, highlights], [3, 2]);
  const redraw = () => { const before = draws; sync(); assert.equal(draws, before + 1); };
  for (const field of ['text', 'translation', 'phonetic', 'xieyin']) { line[field] += '!'; redraw(); }
  line.furigana[0].reading = 'うたう'; redraw();
  line.time = 1300; redraw();
  state.lyricSettings = { convertTraditional: false }; redraw();
  state.currentTime = 4; redraw();
  state.currentOffset = 500; redraw();
  track.entryId = 'encore'; redraw();
  state.isPlaying = true; redraw(); redraw();
  state.isPlaying = false; redraw();
  delete track.entryId; redraw(); redraw();
});
