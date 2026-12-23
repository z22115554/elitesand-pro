'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const PlaylistState = require('../public/js/playlist-state.js');
const PlaybackSequence = require('../public/js/playback-sequence.js');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const panel = read('public/js/app-playback.js');
const app = read('public/js/app.js');
const server = read('server/routes/handlers/playback.js');
function cut(source, head, foot) {
  const a = source.indexOf(head), b = source.indexOf(foot, a + head.length);
  assert.ok(a >= 0 && b > a, head);
  return source.slice(a, b);
}
function control() {
  const listeners = new Map();
  return {
    value: '72',
    addEventListener(type, fn) { listeners.set(type, fn); },
    dispatchEvent(event) { listeners.get(event.type)?.(event); },
    click() { listeners.get('click')?.(); },
    classList: { toggle() {} },
    setAttribute() {},
  };
}

function fixture(encore = false) {
  const list = [
    { id: 'A', entryId: 'first-A', title: 'Fixture A', volume: 72, filename: 'a.wav' },
    { id: 'B', entryId: 'B', title: 'Fixture B', volume: 58, filename: 'b.wav' },
    ...(encore ? [{ id: 'A', entryId: 'second-A', title: 'Fixture A', volume: 72, filename: 'a.wav' }] : []),
  ];
  const trackVolume = new Map(list.map(row => [row.id, row.volume]));
  const button = { volume: control(), prev: control(), next: control(), reset: control() };
  const dom = {
    volumeSlider: button.volume, btnNext: button.next, btnPrev: button.prev,
    albumArt: { style: {}, classList: { add() {}, remove() {} } },
  };
  const clientEvents = new Map(), serverEvents = new Map(), timers = new Map();
  const saves = [], starts = [], replies = [];
  let seq = 0;
  const SocketClient = {
    on: (name, fn) => clientEvents.set(name, fn),
    send: (name, payload) => serverEvents.get(name)?.(payload),
    sendWithCallback(name, payload, cb) {
      saves.push([payload.trackId, payload.volume]);
      serverEvents.get(name)?.(payload, result => replies.push(() => cb?.(result)));
    },
  };
  const AppShared = {
    setMarqueeText() {}, renderPlaylist() {}, renderLyricsPreview() {},
  };
  const state = new Function('scope', 'rows', 'with(scope){\n'
    + 'let playlist=rows, currentTrackIndex=0;\n'
    + cut(app, '  function applySyncedPlaylist(', '  // 對外暴露當前歌曲')
    + '\nreturn {applySyncedPlaylist, get playlist(){return playlist}, get currentTrackIndex(){return currentTrackIndex}, set currentTrackIndex(i){currentTrackIndex=i}};\n}')({
    PlaylistState, AppShared, scheduleSyncedPlaylistRender() {}, renderLyricsPreview() {},
  }, list.map(item => ({ ...item })));
  const playState = { playlist: list.map(item => ({ ...item })), currentTrack: list[0] };
  function broadcastState() {
    // Do not reuse the panel objects: the real server's summary replaced them.
    state.applySyncedPlaylist(playState.playlist.map(item => ({ ...item })),
      playState.currentTrack.id, { ...playState.currentTrack }, playState.currentTrack.entryId);
  }
  new Function('scope', 'with(scope){\n'
    + cut(server, "  socket.on('play:track'", "  socket.on('play:toggle'")
    + cut(server, "  socket.on('play:prev'", '  // 播放清單播完最後一首')
    + cut(server, "  socket.on('track-volume:set'", "  socket.on('track-template:set'")
    + '\n}')({
    socket: { on: (name, fn) => serverEvents.set(name, fn), id: 'fixture-panel', clientType: 'controller' },
    io: { emit: (name, data) => clientEvents.get(name)?.(data) }, playState, trackVolume,
    ctx: {}, sanitizeTrack: track => track, libraryStore: { audioExists: () => true, recordPlay() {} },
    getEffectiveLyrics: () => null, lrcDefaultOffset: () => 0,
    trackOffsets: new Map(), trackPitch: new Map(), trackSpeed: new Map(), trackTemplate: new Map(),
    trackJizuraSalt: new Map(), manualLyricsCache: new Map(),
    emitToAccessRooms() {}, redactTrackForReadOnly: () => null,
    emitToControlClients: (_io, name, data) => clientEvents.get(name)?.(data),
    markTrackPlayed() {}, log: { info() {}, warn() {} }, recordSessionSong() {}, emitSetlist() {},
    broadcastState, persistState() {},
  });
  const audioPlayer = {};
  const context = {
    window: { dispatchEvent() {} }, document: { getElementById: id => id === 'track-volume-reset' ? button.reset : null },
    localStorage: { getItem: () => null }, AppShared, state, dom, SocketClient, PlaybackSequence,
    Event: class { constructor(type) { this.type = type; } },
    CustomEvent: class { constructor(type) { this.type = type; } },
    setTimeout(callback, ms) { assert.equal(ms, 400); timers.set(++seq, callback); return seq; },
    clearTimeout: id => timers.delete(id),
    desktopRouting: false, dualAudioModeEnabled: false, useSoundTouch: false,
    audioPlayer, audioProcessorReady: false, stGain: null, vocalsMasterGain: null, vocalsSTEngine: null,
    AudioProcessor: { getDefaultVolume: () => 0.7 },
    updateRangeFill() {}, updateVolumeIconLevel() {}, cancelOutroPauseFinish() {}, setAudioErrorSkipIntent() {},
    cancelPendingAudioMetadataSeek() {}, currentEntryUsesSingleOutput: () => false,
    clearOutputIssue() {}, notifyPracticePlayback() {}, markLocalTrackPlayed() {}, safeHttpUrl: () => null,
    updateMiniPlayerInfo() {}, updateOffsetDisplay() {}, applyTrackPitchSpeed() {},
    applyTrackLoudness: track => ({ hasStems: false, masterFilename: track.filename }),
    wireDualRouting() {}, updateSeparationUiForTrack() {}, initAudioProcessorOnce() {},
    playNativeAfterGain() {
      starts.push({ entry: state.playlist[state.currentTrackIndex].entryId, applied: button.volume.value, volume: audioPlayer.volume });
      return Promise.resolve();
    },
    updatePlayButton() {},
  };
  const api = new Function('scope', 'with(scope){\n'
    + 'let loadedTrackEntryId = "first-A", isPlaying = true, stLoadToken = 0, stDesiredStartTime = 0, lastPlayTimeMs = 0;\n'
    + 'let outputFault = null, singleOutputEntry = null, practiceSourceEntryId = null, currentOffsetMs = 0;\n'
    + 'let dualAudioActive = false, separationActive = false, audioErrorCount = 0, currentPlaybackRate = 1, vocalsLoadPromise;\n'
    + cut(panel, '  const PER_SONG_VOLUME_KEY', "  SocketClient.on('pitch:update'")
    + cut(panel, '  function playTrack(', '  function stopPlayback(')
    + cut(panel, '  function advanceTrack(', '  // 遙控器選一首')
    + '\nreturn {toggleMute};\n}')(context);
  return {
    starts, saves, trackVolume, button, state, mute: api.toggleMute, replies,
    volume: () => Number(button.volume.value),
    drag(value) { button.volume.value = String(value); button.volume.dispatchEvent({ type: 'input' }); },
    pending: () => timers.size,
    flush() { for (const [id, callback] of timers) { timers.delete(id); callback(); } },
    remote(id, volume) { serverEvents.get('track-volume:set')({ trackId: id, volume }); },
  };
}

test('rapid Next and Previous after a local edit cannot restore the old saved live gain', () => {
  const f = fixture();
  f.drag(15);
  f.button.next.click();
  assert.equal(f.state.playlist[0].volume, 72, 'server legitimately has not received the edit');
  f.button.prev.click();
  assert.deepEqual(f.starts, [
    { entry: 'B', applied: '58', volume: 0.58 },
    { entry: 'first-A', applied: '15', volume: 0.15 },
  ]);
  assert.deepEqual(f.saves, []);
  f.flush();
  assert.deepEqual(f.saves, [['A', 15]]);
  assert.equal(f.trackVolume.get('A'), 15);
  assert.equal(f.volume(), 15);
  assert.equal(f.replies.length, 1);
  f.remote('A', 33);
  f.replies.shift()();
  assert.equal(f.volume(), 15, 'incoming memory must not change the currently audible gain');
  f.button.next.click(); f.button.prev.click();
  assert.equal(f.volume(), 33, 'once sent, no lingering pending preference can replace server memory');
});

test('another playlist occurrence of the same song restores an unsent zero without crossing to a different song', () => {
  const f = fixture(true);
  f.drag(0);
  f.button.next.click();
  assert.equal(f.volume(), 58);
  f.button.next.click();
  assert.deepEqual(f.starts.at(-1), { entry: 'second-A', applied: '0', volume: 0 });
  assert.equal(f.pending(), 1);
  f.flush();
  assert.deepEqual(f.saves, [['A', 0]]);
});

test('editing twice and resetting the active song cancels only its own pending intent', () => {
  const f = fixture();
  f.drag(24); f.drag(12);
  assert.equal(f.pending(), 1);
  f.button.next.click();
  f.drag(43);
  assert.equal(f.pending(), 2);
  f.button.prev.click();
  assert.equal(f.volume(), 12);
  f.button.reset.click();
  assert.equal(f.volume(), 70);
  assert.equal(f.pending(), 1);
  f.flush();
  assert.deepEqual(f.saves, [['A', null], ['B', 43]]);
  f.button.next.click();
  assert.equal(f.volume(), 43);
  f.button.prev.click();
  assert.equal(f.volume(), 70);
});

test('a local mute remains silent across the same transitions; unmute uses the pending intended value', () => {
  const f = fixture();
  f.drag(18);
  assert.equal(f.mute(), 0);
  f.button.next.click();
  f.button.prev.click();
  assert.deepEqual(f.starts.map(item => item.volume), [0, 0]);
  assert.equal(f.mute(), 18);
  assert.deepEqual(f.saves, []);
  f.flush();
  assert.deepEqual(f.saves, [['A', 18]]);
});

test('a delayed earlier acknowledgement never overwrites a later drag or its per-song timer', () => {
  const f = fixture();
  f.drag(41);
  f.flush();
  assert.deepEqual(f.saves, [['A', 41]]);
  f.drag(19);
  f.replies.shift()();
  assert.equal(f.volume(), 19);
  assert.equal(f.pending(), 1);
  f.button.next.click();
  f.button.prev.click();
  assert.equal(f.volume(), 19);
  f.flush();
  assert.deepEqual(f.saves, [['A', 41], ['A', 19]]);
  assert.equal(f.trackVolume.get('A'), 19);
});

test('without a local pending operation the existing saved-volume restore and zero remain authoritative', () => {
  const f = fixture(true);
  f.remote('A', 0);
  assert.equal(f.volume(), 70, 'a remote memory change never starts or changes this renderer');
  f.button.next.click();
  f.button.next.click();
  assert.deepEqual(f.starts.map(item => [item.entry, item.volume]), [['B', 0.58], ['second-A', 0]]);
  assert.deepEqual(f.saves, []);
});
