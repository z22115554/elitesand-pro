'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const display = readFileSync(join(__dirname, '../public/js/display.js'), 'utf8');
function slice(start, end) {
  const i = display.indexOf(start);
  const j = display.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return display.slice(i, j);
}

function harness() {
  const calls = [];
  const applied = [];
  const hooks = [];
  const sockets = new Map();
  const css = new Map();
  let mounted;
  const track = {
    id: 'song', entryId: 'playlist-slot', lyrics: '歌詞',
    sections: [{ start: 0, end: 1, label: 'intro' }, { start: 1, end: 3, label: 'chorus' }],
  };
  const settings = {
    template: 'classic', sectionAwareEnabled: true,
    sectionTemplateMap: { chorus: 'ktv' }, fontSize: 42,
  };
  const context = vm.createContext({
    console: { log() {} },
    clearTimeout() {}, displayFontProbeTimer: null,
    applyLocalFontAssets: async () => ({}), fontAssetApplyVersion: 0,
    applyBackgroundSettings() {}, updateProgressBar() {}, obsProgressBar: null,
    previewSampleActive: false, missedEmergencyShow: false, audioDuration: 0, metronomeEnabled: true,
    isPreview: false, isControllerPlaying: false, currentPlaybackRate: 1,
    currentTrackData: track, syncTimeMs: 0, lastSyncTimestamp: 0, currentOffsetMs: 0,
    SECTION_TEST_DATA: {},
    performance: { now: () => 1234 },
    StylePresets: { setStyle() {}, setOverrides() {} },
    SocketClient: { on: (name, fn) => sockets.set(name, fn) },
    KaraokeEngine: {
      setTemplate(id) {
        if (id !== mounted) calls.push(id);
        mounted = id;
      },
      notifyTemplateSettings() { hooks.push(mounted); },
      update() {},
      getLyrics: () => ['歌詞'],
      setOffset() {},
      loadLyrics() {},
      setRomanizationMode() {},
    },
    LyricTemplates: { has: (id) => ['classic', 'ktv', 'facet'].includes(id) },
    LyricTemplateSettings: { apply: (s) => applied.push(s.template) },
    document: {
      body: { dataset: {}, classList: { add() {}, remove() {} } },
      documentElement: { style: { setProperty: (k, v) => css.set(k, v), getPropertyValue: (k) => css.get(k) || '' } },
    },
    applyEmergencyHide() {}, clearEmergencyHide() {}, hideMetronome() {}, syncTrackMetaDataset() {},
  });
  context.window = context;
  vm.runInContext([
    slice('  const SECTION_LABEL_ALIAS', '  let previewSampleActive'),
    slice("  SocketClient.on('play:track'", '  // 播放/暫停'),
    slice("  SocketClient.on('play:seek'", '  // 歌詞時間同步'),
    slice('  function applyLyricSettings', '  // ─── 自訂背景'),
    slice('  function restorePlaybackClock', '  // ─── 啟動動畫迴圈'),
  ].join('\n'), context);
  context.applyLyricSettings(structuredClone(settings));
  context.applySectionAwareTemplate(1500);
  assert.equal(mounted, 'ktv');
  calls.length = applied.length = hooks.length = 0;
  return {
    calls, applied, hooks, css, track, settings,
    sync(overrides = {}) {
      sockets.get('state:sync')({
        currentTrack: structuredClone(track),
        lyricSettings: structuredClone(settings),
        isPlaying: false, currentTime: 1.5, ...overrides,
      });
    },
    seek: (t) => sockets.get('play:seek')(t),
    start: (t) => sockets.get('play:track')(t),
    restore: (s) => context.applyRecoveryState(s),
    frame: (ms) => context.applySectionAwareTemplate(ms),
    showSample: () => { context.previewSampleActive = true; },
    clock: () => context.syncTimeMs,
  };
}

test('same song and settings keep the current section template through passive and paused snapshots', () => {
  const f = harness();
  f.sync({ isPlaying: true, currentTime: 1.6, playbackAgeMs: 20 });
  assert.equal(f.clock(), 1620, 'playback reconciliation still runs');
  f.sync({ playlist: [{ id: 'next' }] });
  assert.equal(f.clock(), 1500, 'pause clock is not skipped');
  f.frame(1500);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.applied, [], 'the base schema does not clear section fields');
  assert.deepEqual(f.hooks, [], 'passive snapshots do not replay settings callbacks');
});

test('changed settings are applied and new section routing can run normally', () => {
  const f = harness();
  f.sync({ lyricSettings: { ...f.settings, fontSize: 62, sectionTemplateMap: { chorus: 'facet' } } });
  assert.equal(f.css.get('--display-font-size'), '62px');
  assert.deepEqual(f.calls, ['classic']);
  f.frame(1500);
  assert.deepEqual(f.calls, ['classic', 'facet']);
});

test('a changed song, playlist entry or section timeline still reconciles back to the base', () => {
  for (const changed of [{ id: 'new-song' }, { entryId: 'other-slot' }, { sections: [] }]) {
    const f = harness();
    f.sync({ currentTrack: { ...f.track, ...changed } });
    assert.deepEqual(f.calls, ['classic']);
  }
});

test('a play event for the same entry invalidates the old section selection', () => {
  const f = harness();
  f.start(structuredClone(f.track));
  f.sync({ currentTime: 0 });
  assert.deepEqual(f.calls, ['classic']);
});

test('full recovery and preview sample switches keep their existing reset paths', () => {
  const recovery = harness();
  recovery.restore({ currentTrack: recovery.track, lyricSettings: recovery.settings });
  assert.deepEqual(recovery.calls, ['classic']);
  const sample = harness();
  sample.showSample();
  sample.sync();
  assert.deepEqual(sample.calls, ['classic']);
});


test('paused seeking updates the section template in both directions without a frame', () => {
  const f = harness();
  f.seek(0.5);
  assert.deepEqual(f.calls, ['classic']);
  f.seek(1.5);
  f.seek(1.7);
  assert.deepEqual(f.calls, ['classic', 'ktv']);
  f.sync({ lyricSettings: { ...f.settings, sectionAwareEnabled: false } });
  f.calls.length = 0;
  f.seek(0.5);
  f.seek(1.5);
  assert.deepEqual(f.calls, [], 'no overrides when section routing is disabled');
});

test('same-track lyric edits repaint the frozen positive position, not playing or standby clocks', () => {
  const updateHandler = slice("  SocketClient.on('lyrics:updated'", '  // ══');
  for (const [overrides, trackId, shouldDraw] of [
    [{}, 'song', true],
    [{ isControllerPlaying: true }, 'song', false],
    [{ syncTimeMs: 0 }, 'song', false],
    [{ syncTimeMs: -1 }, 'song', false],
    [{ isBackLayer: true }, 'song', false],
    [{ isSpoutBack: true }, 'song', false],
    [{ previewSampleActive: true }, 'song', false],
    [{}, 'previous-song', false],
    [{}, undefined, false],
  ]) {
    let update;
    const seen = [];
    const context = vm.createContext({
      console: { log() {} },
      currentTrackData: { id: 'song', entryId: 'encore-2' },
      syncTimeMs: 1390, isControllerPlaying: false, previewSampleActive: false,
      isBackLayer: false, isSpoutBack: false, ...overrides,
      SocketClient: { on: (_, fn) => { update = fn; } },
      KaraokeEngine: {
        loadLyrics: (raw) => seen.push(['lyrics', raw]),
        drawPausedLyricsEdit: (at) => seen.push(['frame', at]),
      },
    });
    vm.runInContext(updateHandler, context);
    update({ trackId, lyrics: '已修正', parsedLyrics: [{ time: 1200, text: '已修正' }] });
    assert.deepEqual(seen, shouldDraw ? [['lyrics', '已修正'], ['frame', 1390]] : [['lyrics', '已修正']]);
    assert.equal(context.syncTimeMs, overrides.syncTimeMs ?? 1390);
  }
});

test('Classic repaint skips entrance effects, restores existing fast mode and never paints another template fallback', () => {
  const karaoke = readFileSync(join(__dirname, '../public/js/karaoke.js'), 'utf8');
  const start = karaoke.indexOf('  function drawPausedLyricsEdit(');
  const end = karaoke.indexOf('\n  }', start) + 4;
  assert.ok(start >= 0 && end > start);
  for (const [templateId, requestedTemplateId, priorFast, throws, rendered] of [
    ['classic', 'classic', false, false, true],
    ['classic', 'classic', true, false, true],
    ['classic', 'classic', false, true, true],
    ['classic', 'ktv', false, false, false],
    ['ktv', 'ktv', false, false, false],
    ['classic', 'jizura', false, false, false],
  ]) {
    const calls = [];
    const context = vm.createContext({
      templateId, requestedTemplateId, fastMode: priorFast,
      update(time) { calls.push([time, context.fastMode]); if (throws) throw new Error('render failure'); },
    });
    vm.runInContext(karaoke.slice(start, end), context);
    if (throws) assert.throws(() => context.drawPausedLyricsEdit(1390), /render failure/);
    else context.drawPausedLyricsEdit(1390);
    assert.deepEqual(calls, rendered ? [[1390, true]] : []);
    assert.equal(context.fastMode, priorFast);
  }
});
