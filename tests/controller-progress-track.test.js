'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');

function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

const handle = () => {
  const events = new Map();
  return { style: {}, textContent: '', addEventListener(type, fn) { events.set(type, fn); },
    fire(type, data) { events.get(type)(data); }, getBoundingClientRect: () => ({ left: 0, width: 200 }) };
};
const a = { id: 'a', entryId: 'entry-a', title: 'A', duration: 200 };
const b = { id: 'b', entryId: 'entry-b', title: 'B', duration: 40 };

function fixture() {
  const dom = Object.fromEntries(['btnPrev', 'btnPlay', 'btnNext', 'progressTrack', 'progressFill', 'timeCurrent',
    'timeTotal', 'playIcon', 'trackTitle', 'trackArtist', 'albumArt', 'playlist', 'offsetPlus01', 'offsetReset', 'btnLyricsDrop'].map(id => [id, handle()]));
  const events = new Map(), seeks = [], edits = [], toggles = [], hints = [];
  dom.playlist.contains = () => true;
  dom.lyricsFileInput = { click: () => edits.push(['file', vm.runInContext('lyricsFileTrackId', scope)]) };
  const scope = vm.createContext({
    dom, currentTrackId: null, currentEntryId: null, currentTrackIndex: -1, lastDuration: 0, playlist: [],
    isPlaying: false, currentOffsetMs: 0, hasPlaybackSnapshot: false,
    showToast: (key, level) => hints.push([key, level]), renderPlaylist() {}, renderNextTrack() {}, announceSongKeyTrack() {},
    safeHttpUrl: () => '', t: key => key, formatTime: seconds => String(Math.floor(seconds)),
    SocketClient: { on: (name, fn) => events.set(name, fn), send(name, payload) {
      if (name === 'play:toggle') toggles.push(name);
      if (name === 'play:track') edits.push([name, payload.id]);
      if (name === 'offset:adjust') edits.push([name, payload.trackId]);
      if (name === 'offset:reset') edits.push([name, payload]);
      if (name === 'play:seek') seeks.push(JSON.parse(JSON.stringify(payload)));
    } },
    PlaylistState: require('../public/js/playlist-state'),
  });
  scope.document = { getElementById: () => null };
  dom.connectionStatus = handle();
  dom.connectionText = handle();
  vm.runInContext([
    section('  // 連線狀態', "  dom.btnPrev.addEventListener('click'"),
    section('  function reconcileCurrentTrackIndex(', '  const { TEMPLATE_IDS, templateDefaults'),
    section("  dom.btnPrev.addEventListener('click'", '  // Phase 5: 時間偏移控制'),
    section('  function updateOffsetDisplay(', '  if (dom.lyricsFileInput)'),
    section("  SocketClient.on('audio:error'", "  SocketClient.on('audio:skip'"),
    section('  let playlistClickBound', '  function playlistRowSignature'),
    '  bindPlaylistClick();',
    section("  SocketClient.on('play:track'", '  // 風格切換同步'),
    section("  SocketClient.on('state:sync'", "  SocketClient.on('pitch:update'"),
  ].join('\n'), scope);
  return {
    edits, pick: index => dom.playlist.fire('click', { target: { closest: () => ({ dataset: { index: String(index) } }) } }),
    seeks, toggles, hints, dom, send: (name, payload) => events.get(name)(payload),
    tap: () => dom.progressTrack.fire('click', { clientX: 100 }),
  };
}

test('暫停時同曲重連只接回第一次的進度，沿用播放器量過的時長', () => {
  for (const track of [b, { ...b, entryId: undefined }]) {
    const f = fixture();
    const sync = currentTime => f.send('state:sync', { currentTrack: track, isPlaying: false, currentTime });
    f.send('connection-change', true);
    sync(4);
    f.send('lyrics:sync', { trackId: track.id, duration: 42, currentTime: 5 });
    for (const t of [21, 0]) {
      f.send('connection-change', false);
      f.send('connection-change', false);
      f.send('connection-change', true);
      sync(t);
      f.send('connection-change', true);
      sync(4);
      assert.equal(f.dom.timeCurrent.textContent, String(t));
      assert.equal(f.dom.timeTotal.textContent, '42');
      assert.equal(f.dom.progressFill.style.width, t ? '50%' : '0%');
    }
    assert.deepEqual(f.seeks, []);
  }
});

test('重連缺有效暫停位置、已收到播放器時間或已點跳轉，不用晚到的快照改寫', () => {
  for (const first of [{}, { currentTime: null }, { currentTime: -1 }, { currentTime: NaN },
    { currentTime: Infinity }, { currentTime: '12' }, { currentTime: 41 },
    { currentTime: 12, isPlaying: true }, { currentTime: 12, isPlaying: undefined }, 'update', 'tap']) {
    const f = fixture();
    f.send('state:sync', { currentTrack: b, currentTime: 6, isPlaying: false });
    f.send('connection-change', false);
    f.send('connection-change', true);
    if (first === 'tap') f.tap();
    else if (first === 'update') f.send('lyrics:sync', { trackId: 'b', currentTime: 18, duration: 40 });
    else f.send('state:sync', { currentTrack: b, isPlaying: false, ...first });
    f.send('connection-change', true);
    f.send('state:sync', { currentTrack: b, currentTime: 4, isPlaying: false });
    assert.equal(f.dom.timeCurrent.textContent, first === 'tap' ? '20' : first === 'update' ? '18' : '6');
    assert.deepEqual(f.seeks, first === 'tap' ? [{ time: 20, trackId: 'b', entryId: b.entryId }] : []);
  }
});

test('switching a paused remote to a shorter track uses the new duration immediately', () => {
  const f = fixture();
  f.send('play:track', a);
  f.send('lyrics:sync', { trackId: 'a', duration: 200, currentTime: 150 });
  f.send('play:track', { ...b, autoplay: false });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '0');
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 20, trackId: 'b', entryId: b.entryId }]);
  f.send('lyrics:sync', { trackId: 'a', duration: 200, currentTime: 150 });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '20');
});

test('手機遙控同曲重複點歌時用目前列跳轉，忽略上一列晚到的進度', () => {
  const f = fixture();
  f.send('play:track', a);
  f.send('play:track', { ...a, entryId: 'encore', autoplay: false });
  f.send('lyrics:sync', { trackId: a.id, entryId: a.entryId, duration: 999, currentTime: 50 });
  assert.equal(f.dom.timeCurrent.textContent, '0');
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 100, trackId: a.id, entryId: 'encore' }]);
});

test('an unknown duration or stopped track cannot reuse the previous track as a seek target', () => {
  const f = fixture();
  f.send('play:track', a);
  f.send('lyrics:sync', { trackId: 'a', duration: 200, currentTime: 123 });
  f.send('play:track', { ...b, duration: 0 });
  f.tap();
  assert.deepEqual(f.seeks, []);
  assert.equal(f.dom.timeTotal.textContent, '0');
  assert.equal(f.dom.progressFill.style.width, '0%');
  f.send('lyrics:sync', { trackId: 'b', duration: 40, currentTime: 2 });
  f.tap();
  f.send('play:stop');
  f.send('lyrics:sync', { trackId: 'b', duration: 40, currentTime: 39 });
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 20, trackId: 'b', entryId: b.entryId }]);
  assert.equal(f.dom.timeTotal.textContent, '0');
  assert.equal(f.dom.timeCurrent.textContent, '0');
});

test('the first state sync establishes progress and same-track snapshots preserve measured duration', () => {
  const f = fixture();
  f.send('state:sync', { playlist: [a, b], currentTrack: b, currentTime: 15, isPlaying: false });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '15');
  f.send('lyrics:sync', { trackId: 'b', duration: 42, currentTime: 17 });
  f.send('state:sync', { currentTrack: b, currentTime: 15, isPlaying: false });
  assert.equal(f.dom.timeTotal.textContent, '42');
  assert.equal(f.dom.timeCurrent.textContent, '17');
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 21, trackId: 'b', entryId: b.entryId }]);
  f.send('state:sync', { currentTrack: { ...b, entryId: 'repeat-b' }, currentTime: 0, isPlaying: false });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '0');
  f.send('state:sync', { currentTrack: null });
  assert.equal(f.dom.timeTotal.textContent, '0');
  assert.equal(f.dom.timeCurrent.textContent, '0');
});

test('a remote play request does not retarget offsets or a new lyric file before the song changes', () => {
  const f = fixture();
  f.send('state:sync', { playlist: [a, b], currentTrack: a, isPlaying: false });
  f.pick(1);
  f.dom.offsetPlus01.fire('click');
  f.send('audio:error', { code: 'AUDIO_FILE_MISSING', trackId: 'b' });
  f.dom.offsetReset.fire('click');
  f.dom.btnLyricsDrop.fire('click');
  assert.equal(f.dom.trackTitle.textContent, 'A');
  assert.deepEqual(f.edits, [['play:track', 'b'], ['offset:adjust', 'a'], ['offset:reset', 'a'], ['file', 'a']]);

  f.pick(1);
  f.send('play:track', b);
  f.dom.offsetPlus01.fire('click');
  f.dom.btnLyricsDrop.fire('click');
  assert.equal(f.dom.trackTitle.textContent, 'B');
  assert.deepEqual(f.edits.slice(4), [['play:track', 'b'], ['offset:adjust', 'b'], ['file', 'b']]);
});

test('mobile play shows an add-song hint only for a confirmed empty playlist and no current song', () => {
  const f = fixture();
  const play = () => f.dom.btnPlay.fire('click');
  const empty = { playlist: [], currentTrack: null, isPlaying: false };
  play(); // Initial/reconnecting transport without an authoritative pair.
  f.send('state:sync', { playlist: [] });
  play();
  assert.equal(f.toggles.length, 2);
  f.send('state:sync', empty);
  play();
  assert.equal(f.toggles.length, 2);
  assert.deepEqual(f.hints, [['controller.addFromPanel', 'info']]);

  f.send('play:toggle', { playing: true });
  play(); // A Pause request can still clear a state set by external control.
  assert.equal(f.toggles.length, 3);
  f.send('state:sync', { ...empty, playlist: [a] });
  play(); // Non-empty but not-yet selected: actual start policy is unchanged.
  f.send('state:sync', { ...empty, playlist: [a], currentTrack: a });
  play();
  assert.equal(f.toggles.length, 5);
  f.send('state:sync', empty);
  play();
  assert.equal(f.toggles.length, 5);
  f.send('connection-change', false);
  f.send('connection-change', true);
  play();
  assert.equal(f.toggles.length, 6);
  f.send('state:sync', empty);
  play();
  assert.equal(f.toggles.length, 6);
  assert.equal(f.hints.length, 3);
});
