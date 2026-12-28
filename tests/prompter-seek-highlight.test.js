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

function playlistPressFixture() {
  const callbacks = new Map();
  const listeners = new Map();
  const sends = [];
  function node() {
    return {
      children: [], dataset: {}, parentNode: null,
      appendChild(row) { row.parentNode = this; this.children.push(row); },
      removeChild(row) { row.parentNode = null; this.children.splice(this.children.indexOf(row), 1); },
      set innerHTML(value) { this.markup = value; if (!value) this.children = []; },
      closest(selector) { return selector === '.pt-playlist-item' && this.className?.startsWith('pt-playlist-item') ? this : null; },
    };
  }
  const playlistDom = Object.assign(node(), {
    addEventListener(type, fn) { listeners.set(type, fn); },
    contains(row) { return row.parentNode === this; },
  });
  const ctx = {
    playlist: [], currentTrackIndex: -1, currentTrackId: null, currentEntryId: null, s2tEnabled: true,
    escapeHtml: String, t: String, reconcileCurrentTrackIndex() {},
    document: { createElement: node }, dom: { playlist: playlistDom },
    SocketClient: { on(type, fn) { callbacks.set(type, fn); }, send(...args) { sends.push(args); } },
  };
  const render = src.slice(src.indexOf('  let playlistRows = [];'), src.indexOf('  // 歌詞（整句'));
  const updates = src.slice(src.indexOf("  SocketClient.on('playlist:update'"), src.indexOf("  window.addEventListener('i18n:change'"));
  vm.runInNewContext(render + updates, ctx);
  return {
    sends,
    update(items) { callbacks.get('playlist:update')(items); },
    sync(items) { callbacks.get('state:sync')({ playlist: items }); },
    row(index = 0) { return playlistDom.children[index]; },
    point(type, target, fields = {}) {
      listeners.get(type)?.({ target, button: 0, isPrimary: true, pointerId: 1, ...fields });
    },
    click(target, detail = 1, fields = {}) { listeners.get('click')({ target, detail, ...fields }); },
  };
}

const firstPressTrack = { id: 'song-a', entryId: 'entry-a', title: 'A', artist: 'Singer' };
const secondPressTrack = { id: 'song-b', entryId: 'entry-b', title: 'B', artist: 'Singer' };
const repeatedPressTrack = { ...firstPressTrack, entryId: 'entry-a-reprise' };

test('a different song replacing the pressed prompter row does not play; a new press plays its replacement', () => {
  const f = playlistPressFixture();
  f.update([firstPressTrack, secondPressTrack]);
  const row = f.row();
  f.point('pointerdown', row);
  f.update([secondPressTrack, firstPressTrack]);
  assert.equal(f.row(), row);
  f.click(row);
  assert.deepEqual(f.sends, []);
  f.point('pointerdown', row);
  f.click(row);
  assert.deepEqual(f.sends, [['play:track', secondPressTrack]]);
});

test('an authoritative touch update cannot retarget an identical-looking, different prompter occurrence', () => {
  const f = playlistPressFixture();
  f.update([firstPressTrack, repeatedPressTrack]);
  const row = f.row();
  const markup = row.markup;
  f.point('pointerdown', row, { pointerType: 'touch', pointerId: 17 });
  f.sync([repeatedPressTrack, firstPressTrack]);
  assert.equal(f.row(), row);
  assert.equal(row.markup, markup);
  f.point('pointerup', row, { pointerType: 'touch', pointerId: 17 });
  f.point('lostpointercapture', row, { pointerType: 'touch', pointerId: 17 });
  f.click(row, 1, { pointerType: 'touch', pointerId: 17 });
  assert.deepEqual(f.sends, []);
});

test('a same prompter occurrence may receive new metadata or have only its legacy song ID', () => {
  for (const track of [firstPressTrack, { ...firstPressTrack, entryId: undefined }]) {
    const f = playlistPressFixture();
    f.update([track, secondPressTrack]);
    const row = f.row();
    f.point('pointerdown', row);
    const updated = { ...track, title: 'Corrected title' };
    f.update([updated, secondPressTrack]);
    f.click(row, 1, { pointerId: 1 });
    assert.deepEqual(f.sends, [['play:track', updated]]);
  }
});

test('cancelled, missing, and abandoned prompter presses do not swallow the next independent activation', () => {
  const f = playlistPressFixture();
  f.update([firstPressTrack, secondPressTrack]);
  const row = f.row();
  // Cancelled gesture produces no click; another input need not have sent pointerdown here.
  f.point('pointerdown', row, { pointerId: 4 });
  f.point('pointercancel', row, { pointerId: 4 });
  f.update([secondPressTrack, firstPressTrack]);
  f.click(row, 1);
  assert.deepEqual(f.sends, [['play:track', secondPressTrack]]);
  // Old press never got to click. A different native pointer's click is not that press.
  f.point('pointerdown', row, { pointerId: 7 });
  f.update([firstPressTrack, secondPressTrack]);
  f.click(row, 1, { pointerId: 9 });
  // Programmatic/assistive click shape is not a pointer completion either.
  f.point('pointerdown', row);
  f.update([secondPressTrack, firstPressTrack]);
  f.click(row, 0);
  assert.deepEqual(f.sends.map(([, item]) => item.entryId), ['entry-b', 'entry-a', 'entry-b']);
});

test('only matching pointercancel clears the prompter press; a detached row still cannot request playback', () => {
  const f = playlistPressFixture();
  f.update([firstPressTrack, secondPressTrack]);
  const first = f.row();
  const detached = f.row(1);
  f.point('pointerdown', first, { pointerId: 14 });
  f.point('pointercancel', first, { pointerId: 99 });
  f.update([secondPressTrack]);
  f.click(detached);
  assert.deepEqual(f.sends, []);
  f.point('pointerdown', first, { pointerId: 14 });
  f.update([firstPressTrack]);
  f.point('pointercancel', first, { pointerId: 99 });
  f.click(first, 1, { pointerId: 14 });
  assert.deepEqual(f.sends, []);
});
