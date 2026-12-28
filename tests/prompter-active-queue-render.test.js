'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const panel = read('public/js/prompter.js');
const server = read('server/routes/handlers/playlist.js');

function slice(source, first, next) {
  const start = source.indexOf(first), end = source.indexOf(next, start + first.length);
  assert.ok(start >= 0 && end > start, first);
  return source.slice(start, end);
}

function fixture(rowCount = 180) {
  const sources = { window: {}, document: {} };
  vm.runInNewContext(read('public/js/shared-utils.js'), sources);
  const counts = { renders: 0, nodes: 0, scrolls: 0, queue: 0, snapshots: 0, persists: 0, notes: 0, progress: [] };
  let children = [], wall = 0;
  function node() {
    const classes = new Set();
    return {
      classList: { contains: x => classes.has(x), add: (...xs) => xs.forEach(x => classes.add(x)),
        remove: (...xs) => xs.forEach(x => classes.delete(x)) },
      scrollIntoView() { counts.scrolls++; },
    };
  }
  const lyricDom = {
    set innerHTML(text) {
      this.html = text;
      const size = [...text.matchAll(/class="pt-line" data-index=/g)].length;
      counts.renders++; counts.nodes += size;
      children = Array.from({ length: size }, node);
    },
    get children() { return children; },
    querySelector(selector) { return (children[Number(selector.match(/"(\d+)"/)?.[1])]) || null; },
    querySelectorAll() { return children.filter(x => x.classList.contains('pt-line--active') || x.classList.contains('pt-line--next')); },
    scrollTo() { counts.scrolls++; },
  };
  const handlers = new Map(), serverHandlers = new Map();
  const lines = Array.from({ length: rowCount }, (_, i) =>
    ({ time: 1000 + i * 1000, text: '合成第 ' + i + ' 句', phonetic: 'phrase ' + i, translation: 'line ' + i }));
  const currentTrack = { id: 'A', entryId: 'entry-A', title: 'A', artist: 'artist',
    lyricsSource: 'lrclib', lyricsType: 'lrc', parsedLyrics: lines };
  const state = { playlist: [currentTrack, { id: 'B', entryId: 'entry-B' }], currentTrack,
    isPlaying: true, currentTime: 7.2, currentOffset: 0, duration: 200, playbackRate: 1,
    lyricSettings: { convertTraditional: false } };
  const notes = { lines: lines.slice(0, 8).map(l => ({ ...l, note: 'synthetic note' })) };
  const dom = { lyrics: lyricDom, npTitle: {}, npArtist: {} };
  const ui = {
    ...sources, SocketClient: { on(event, fn) { handlers.set(event, fn); } }, dom, notes, t: String,
    renderNotesPanel() { counts.notes++; }, renderPlaylist() { counts.queue++; },
    setProgressDisplay(time) { counts.progress.push(time); }, setPlayIcon() {}, ensureTicking() {}, stopTicking() {},
    performance: { now: () => wall },
  };
  vm.runInNewContext(
    "let currentTrackId = null, currentEntryId = null, playlist = [], parsedLines = [], activeLineIndex = -1;" +
    "let syncTimeMs = 0, lastSyncTimestamp = 0, currentOffsetMs = 0, currentPlaybackRate = 1, isPlaying = false;" +
    "let lastDuration = 0, s2tEnabled = false, isScrubbing = false, scrubSeconds = 0;" +
    "let xieyinEditor = null, lineNoteEditor = null, songNoteRead = false;" +
    "const appearance = { showRomaji: true, showXieyin: true, showTranslation: true, showFurigana: true };" +
    "const escapeHtml = window.SharedUtils.escapeHtml, getS2T = () => null, s2t = String, isJapaneseSong = () => false;" +
    "const KANA_RE = /[ぁ-ヿ]/, ownsXieyinInput = () => true;" +
    "const reconcileCurrentTrackIndex = track => { currentTrackId = track?.id ?? null; currentEntryId = track?.entryId ?? null; };" +
    slice(panel, '  function getCurrentTimeMs(', '  function reconcileCurrentTrackIndex(') +
    slice(panel, '  const normLine =', '  function setNotesStatus(') +
    slice(panel, '  function renderLyricsSkeleton(', '  // 點歌詞跳到') +
    slice(panel, "  SocketClient.on('playlist:update'", "  window.addEventListener('i18n:change'") +
    "this.readClock = () => [syncTimeMs, getCurrentTimeMs(), activeLineIndex];" +
    "this.scrub = value => { isScrubbing = value; scrubSeconds = 8; };" +
    "this.edit = () => { xieyinEditor = {}; };",
    ui,
  );
  const snapshot = () => {
    counts.snapshots++;
    handlers.get('state:sync')(JSON.parse(JSON.stringify(state)));
  };
  let entrySeq = 0;
  vm.runInNewContext(
    slice(server, 'function publishPlaylistChange(', '/**') +
    slice(server, "  socket.on('playlist:add'", "  socket.on('playlist:insert-next'") +
    slice(server, '  function finishPlaylistRemoval()', '  function buildExportData()'), {
    ctx: { playState: state, getPublicPlaylist: () => state.playlist, emitSetlist() {}, broadcastState: snapshot,
      persistState() { counts.persists++; } },
    io: {}, socket: { on(event, fn) { serverHandlers.set(event, fn); } }, playState: state,
    reconcilePlaybackProgress() {}, onPlaylistChanged() {},
    emitToAccessRooms(_io, event, tracks) { handlers.get(event)(tracks); },
    sanitizePlaylist: tracks => Array.isArray(tracks) ? tracks : null, MAX_PLAYLIST_SIZE: 2000,
    assignFreshEntryIds: tracks => tracks.map(row => ({ ...row, entryId: 'new-' + ++entrySeq })),
    applyCommunityOffsetSuggestion: async () => {}, log: { warn() {} },
  });
  function call(event, data) {
    let reply;
    serverHandlers.get(event)(data, r => { reply = r; });
    assert.equal(reply.ok, true);
  }
  return {
    state, currentTrack, lines, counts, lyricDom, dom, ui, snapshot, wall(n) { wall = n; },
    add() { call('playlist:add', [{ id: 'non-current', title: 'Queued song' }]); },
    remove() { call('playlist:remove-row', { entryId: state.playlist.at(-1).entryId }); },
  };
}
const clock = f => Array.from(f.ui.readClock());

test('same playing entry and clock keep prompter lyric nodes on a real live queue add/remove', () => {
  for (const size of [60, 180, 350]) {
    const f = fixture(size);
    f.snapshot();
    const nodes = f.lyricDom.children;
    const markup = f.lyricDom.html;
    const scrolls = f.counts.scrolls;
    f.currentTrack.title = 'Latest title';
    f.currentTrack.artist = 'Latest artist';
    for (let i = 0; i < 2; i++) { f.add(); f.remove(); }
    assert.strictEqual(f.lyricDom.children, nodes, 'preserve mounted lyrics and note controls');
    assert.equal(f.lyricDom.html, markup);
    assert.equal(f.counts.nodes, size);
    assert.equal(f.counts.renders, 1);
    assert.equal(f.counts.scrolls, scrolls, 'no unwanted recentre');
    assert.deepEqual([f.counts.queue, f.counts.snapshots, f.counts.persists], [9, 5, 4]);
    assert.deepEqual(f.counts.progress, [7.2, 7.2, 7.2, 7.2, 7.2]);
    assert.deepEqual(clock(f), [7200, 7200, 6]);
    assert.equal(f.dom.npTitle.textContent, 'Latest title');
    assert.equal(f.dom.npArtist.textContent, 'Latest artist');
  }
});

test('actual authoritative clock progression during a queued addition still paints and continues from its clock base', () => {
  const f = fixture(); f.snapshot();
  f.wall(90);
  f.state.currentTime = 15.5;
  f.state.playbackRate = 1.5;
  f.add();
  assert.equal(f.counts.renders, 2);
  assert.equal(f.counts.progress.at(-1), 15.5);
  assert.deepEqual(clock(f), [15500, 15500, 14]);
  f.wall(290);
  assert.deepEqual(clock(f), [15500, 15800, 14]);
});

test('visible lyric changes, source, offset, language, duplicate song entry, pause and scrub remain independent of queue changes', () => {
  for (const change of [
    f => { f.lines[3].translation = 'new rendering'; },
    f => { f.lines[3].furigana = [{ text: '合', reading: 'ごう' }]; },
    f => { f.currentTrack.lyricsSource = 'manual'; },
    f => { f.currentTrack.lyricsType = 'krc'; },
    f => { f.currentTrack.entryId = 'encore-entry'; },
    f => { f.state.currentOffset = 2000; },
    f => { f.state.lyricSettings.convertTraditional = true; },
    f => { f.state.isPlaying = false; },
    f => f.ui.scrub(true),
  ]) {
    const f = fixture(); f.snapshot();
    change(f);
    f.add();
    assert.equal(f.counts.renders, 2);
  }
  const f = fixture(); f.snapshot();
  f.ui.edit();
  const notesBefore = f.counts.notes;
  f.add();
  assert.equal(f.counts.notes, notesBefore + 1, 'the existing inline-editor path still refreshes its notes');
  assert.equal(f.counts.renders, 1, 'the existing inline-editor path still retains its input');
});

test('a regular same-size playing snapshot or a partial snapshot still uses the original repaint policy', () => {
  const f = fixture(); f.snapshot();
  f.snapshot();
  assert.equal(f.counts.renders, 2);
  const saved = f.state.playlist;
  delete f.state.playlist;
  f.snapshot();
  f.state.playlist = saved;
  f.add();
  assert.equal(f.counts.renders, 4);
});
