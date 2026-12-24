'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8').replace(/\r\n/g, '\n');
const cut = (source, start, end) => {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
};
const playback = read('app-playback.js');
const exportsSource = cut(playback, '  AppShared.isPlaying = ', '  AppShared.christmasCardPlayback =');
const resolveSource = cut(read('app-playlist.js'), '  function indexOfRenderedPlayTarget(', "  dom.playlist.addEventListener('click',");
const clickSource = cut(read('app-playlist.js'), "  dom.playlist.addEventListener('click',", "  dom.playlist.addEventListener('change',");
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(options = {}) {
  const playlist = [
    { id: 'track', entryId: 'row1', title: 'Synthetic song', filename: 'A.wav', syncConfirmed: true },
    { id: 'track', entryId: 'row2', title: 'Synthetic song', filename: 'A.wav' },
  ];
  if (options.legacy) delete playlist[0].entryId;
  const state = { playlist, currentTrackIndex: 0 };
  const loading = Object.hasOwn(options, 'owner') ? options.owner : playlist[0].entryId;
  const calls = [], wire = [], recordedConfirm = [];
  let click;
  const noops = Object.fromEntries([
    'cancelOutroPauseFinish', 'cancelPendingAudioMetadataSeek', 'clearOutputIssue', 'notifyPracticePlayback', 'markLocalTrackPlayed',
    'updateMiniPlayerInfo', 'updateOffsetDisplay', 'applyTrackPitchSpeed', 'applyTrackVolume', 'wireDualRouting',
    'updateSeparationUiForTrack', 'updatePlayButton', 'retireVocalsChain', 'setAudioErrorSkipIntent', 'stopDualAudioClickTest', 'seekLoadedTrack',
  ].map(name => [name, () => {}]));
  const cls = { add() {}, remove() {} };
  const app = {
    playTrack: (...args) => calls.push(JSON.parse(JSON.stringify(args))), showToast() {}, setMarqueeText() {}, renderPlaylist() {}, renderLyricsPreview() {},
    rendererRecoveryPending: options.recovery === true,
  };
  const scope = {
    ...noops, state, AppShared: app,
    dom: { albumArt: { style: {}, classList: cls }, playlist: { addEventListener(_name, fn) { click = fn; } } },
    window: {
      PlayerMode: { isActive: () => options.playerMode === true },
      PanelConfirm: { async request(info) { recordedConfirm.push(info); return options.confirm !== false; } },
      dispatchEvent(ev) { if (ev.type === 'track:loaded') calls.push(['entry-during-load', app.isLiveEntryPlaying?.(ev.detail.track.entryId)]); },
      LivePrep: { select(id) { calls.push(['prep', id]); } },
      LyricPicker: { open(track) { calls.push(['lyrics', track.entryId]); } },
    },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    SocketClient: { send: (event, data) => wire.push([event, { ...data }]) },
    selectionMode: false, selectionKeyByTrack: new WeakMap(playlist.map((row, i) => [row, 'painted-' + i])),
    applyTrackLoudness: track => ({ hasStems: false, masterFilename: track.filename }),
    getSelectionKey: row => scope.selectionKeyByTrack.get(row),
    isPlaying: options.playing !== false, loadedQueueEntryId: loading,
    loadedTrackEntryId: loading ?? playlist[0].id, stPendingLoad: options.pendingLoad === true ? {} : null,
    outputFault: options.fault ? { code: 'device' } : null,
    audioPlayer: { paused: false, readyState: 4, src: '/audio/A.wav', load() {}, pause() {}, ...options.native },
    stActive: () => options.st === true,
    SoundTouchEngine: {
      isPlaying: () => options.enginePlaying !== false,
      getPlaybackSnapshot: () => ({ valid: true, playing: true, audioContext: { state: 'running' }, ...options.applied }),
    },
    christmasVolume: null, stLoadToken: 0, stDesiredStartTime: 0, lastPlayTimeMs: 1800,
    singleOutputEntry: null, practiceSourceEntryId: null, lastRecoverySignature: null, desktopRouting: false,
    dualAudioModeEnabled: false, dualAudioActive: false, separationActive: false, audioErrorCount: 0,
    currentOffsetMs: 0, currentPlaybackRate: 1, useSoundTouch: false, stReady: false, vocalsSTEngine: null, vocalsLoadPromise: null,
    currentEntryUsesSingleOutput: () => false, trackSupportsSeparation: () => false, safeHttpUrl: () => '',
    t: key => key, openTrackEditModal: i => calls.push(['edit', i]), removeTrack: i => calls.push(['remove', i]),
  };
  const functions = cut(playback, '  function playTrack(', '  function restorePlaybackState(');
  vm.runInNewContext(exportsSource + '\n' + functions + '\n' + resolveSource + '\n' + clickSource, scope);
  return { state, calls, wire, recordedConfirm, scope, app,
    click(index, subcontrol) {
      const item = {
        dataset: { index: String(index), playEntryId: playlist[index].entryId || '', trackKey: String(playlist[index].id), selectionKey: options.stale ? 'obsolete' : 'painted-' + index },
        closest: selector => selector === '[data-view="karaoke"].is-active' && !options.otherView ? {} : null,
      };
      const action = { dataset: { edit: String(index), remove: String(index), lyricsFix: String(index), syncToggle: String(index) } };
      click({ target: { closest: selector => selector === '.playlist-item' ? item : selector === subcontrol ? action : null },
        stopPropagation() {} });
    },
  };
}

test('a body click on the freshly rendered row already playing in the live view is a no-op', () => {
  for (const st of [false, true]) {
    const f = fixture({ st });
    f.click(0);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.recordedConfirm, []);
    assert.deepEqual(f.wire, []);
  }
});

test('ambiguous/legacy row, native or SoundTouch transition and non-live view keep the established click behavior', () => {
  for (const options of [
    { legacy: true }, { owner: null }, { owner: 'row2' }, { stale: true },
    { otherView: true }, { playerMode: true }, { recovery: true }, { pendingLoad: true },
    { fault: true }, { native: { paused: true } }, { native: { readyState: 2 } },
    { native: { ended: true } }, { native: { seeking: true } }, { native: { error: {} } },
    { st: true, enginePlaying: false }, { st: true, applied: { valid: false } },
    { st: true, applied: { playing: false } }, { st: true, applied: { audioContext: { state: 'suspended' } } },
  ]) {
    const f = fixture(options);
    if (options.owner === null) f.scope.loadedTrackEntryId = 'row1'; // fallback string aliases the displayed entry
    f.click(0);
    assert.deepEqual(f.calls, [[0, false, { restoreInStandby: true }]], JSON.stringify(options));
  }
});

test('paused same-row loading and a duplicate song in another row keep the original choices', async () => {
  const paused = fixture({ playing: false });
  paused.click(0);
  assert.deepEqual(paused.calls, [[0, false, { restoreInStandby: true }]]);
  assert.deepEqual(paused.recordedConfirm, []);
  for (const confirm of [false, true]) {
    const f = fixture({ confirm });
    f.click(1);
    await tick();
    assert.equal(f.recordedConfirm.length, 1);
    assert.deepEqual(f.calls, confirm ? [[1, false, { restoreInStandby: true }]] : []);
  }
});

test('the playing row’s separate controls still work and no row reload is triggered', () => {
  const f = fixture();
  f.click(0, '.pi-edit');
  f.click(0, '.pi-remove');
  f.click(0, '[data-lyrics-fix]');
  f.click(0, '[data-sync-toggle]');
  f.click(0, '.pi-handle');
  assert.deepEqual(f.calls, [['edit', 0], ['remove', 0], ['prep', 'track'], ['lyrics', 'row1']]);
  assert.deepEqual(f.wire, [['sync:confirm', { trackId: 'track', confirmed: false }]]);
});

test('a synchronous track:loaded and a fileless entry cannot inherit the previous running media', () => {
  const f = fixture();
  f.state.playlist[1].filename = '';
  // Legacy/brief rows can lack filename without having received audioMissing yet.
  assert.equal(f.state.playlist[1].audioMissing, undefined);
  f.scope.playTrack(1, false);
  assert.deepEqual(f.calls, [['entry-during-load', false]]);
  assert.equal(f.scope.audioPlayer.src, '/audio/A.wav');
  assert.equal(f.scope.isPlaying, true, 'the fake previous media remains running');
  assert.equal(f.app.isLiveEntryPlaying('row1'), false);
  assert.equal(f.app.isLiveEntryPlaying('row2'), false);

  f.state.playlist[1].filename = 'B.wav';
  f.scope.playTrack(1, false);
  assert.deepEqual(f.calls.at(-1), ['entry-during-load', false]);
  assert.equal(f.scope.audioPlayer.src, '/audio/B.wav');
  assert.equal(f.app.isLiveEntryPlaying('row2'), false, 'newly loaded standby is not playing');
  f.scope.isPlaying = true; // modeled media really begins after new source setup
  assert.equal(f.app.isLiveEntryPlaying('row2'), true);
  f.scope.stopPlayback();
  f.scope.isPlaying = true; // an obsolete logical value alone cannot revive the ownership
  assert.equal(f.app.isLiveEntryPlaying('row2'), false);
});
