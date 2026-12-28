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
  const visuals = [];
  const sockets = new Map();
  const css = new Map();
  let mounted;
  const track = {
    id: 'song', entryId: 'playlist-slot', lyrics: '歌詞',
  };
  const settings = {
    template: 'ktv', fontSize: 42,
    audioViz: { on: true, style: 'ring' },
  };
  const context = vm.createContext({
    console: { log() {} },
    clearTimeout() {}, displayFontProbeTimer: null, layoutController: null,
    DisplayAudioViz: { applySettings: (s) => visuals.push(s.audioViz) },
    applyLocalFontAssets: async () => ({}), fontAssetApplyVersion: 0,
    applyBackgroundSettings() {}, updateProgressBar() {}, obsProgressBar: null,
    lastLyricSettings: null, audioDuration: 0, metronomeEnabled: true,
    isPreview: false, isControllerPlaying: false, currentPlaybackRate: 1,
    currentTrackData: track, syncTimeMs: 0, lastSyncTimestamp: 0, currentOffsetMs: 0,
    previewSampleActive: false,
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
    applyEmergencyHide() {}, clearEmergencyHide() {}, hideMetronome() {}, syncTrackMetaDataset() {}, syncTrackLabelDataset() {},
    setPlayerTime() {}, isBackLayer: false, isSpoutBack: false,
  });
  context.window = context;
  vm.runInContext([
    slice("  SocketClient.on('play:track'", '  // 播放/暫停'),
    slice("  SocketClient.on('play:seek'", '  // 歌詞時間同步'),
    slice('  function applyLyricSettings', '  // ─── 自訂背景'),
    slice('  function applyIncomingLyricSettings', '  // ─── 排版模式'),
    slice('  function restorePlaybackClock', '  // ─── 啟動動畫迴圈'),
  ].join('\n'), context);
  context.applyLyricSettings(structuredClone(settings));
  calls.length = applied.length = hooks.length = visuals.length = 0;
  return {
    calls, applied, hooks, visuals, css, track, settings,
    update: (s) => sockets.get('lyric-settings:update')(structuredClone(s)),
    attachLayout: (filterIncoming) => { context.layoutController = { filterIncoming }; },
    sync(overrides = {}) {
      sockets.get('state:sync')({
        currentTrack: structuredClone(track),
        lyricSettings: structuredClone(settings),
        isPlaying: false, currentTime: 1.5, ...overrides,
      });
    },
    start: (t) => sockets.get('play:track')(t),
    restore: (s) => context.applyRecoveryState(s),
    showSample: () => { context.previewSampleActive = true; },
    clock: () => context.syncTimeMs,
  };
}

test('a socket visualizer-only change keeps the paused lyrics mounted and updates the background', () => {
  const f = harness();
  const wave = { ...f.settings, audioViz: { on: true, style: 'wave', opacity: 65 } };
  f.update(wave);
  const off = { ...wave, audioViz: { ...wave.audioViz, on: false } };
  f.update(off);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.applied, []);
  assert.deepEqual(f.hooks, []);
  assert.deepEqual(f.visuals, [wave.audioViz, off.audioViz]);
});

test('a combined visualizer and lyric update still applies the lyrics and layer', () => {
  const f = harness();
  const wave = { ...f.settings, fontSize: 62, template: 'facet', audioViz: { style: 'wave' } };
  f.update(wave);
  assert.equal(f.css.get('--display-font-size'), '62px');
  assert.deepEqual(f.calls, ['facet']);
  assert.deepEqual(f.visuals, [wave.audioViz]);
});

test('the existing layout filter remains in charge of live and rejected settings', () => {
  const f = harness();
  const wave = { ...f.settings, audioViz: { style: 'wave' } };
  f.attachLayout((next, source) => {
    assert.equal(source, 'socket');
    return next.audioViz.style === 'wave' ? null : { ...next, offsetX: 18 };
  });
  f.update(wave);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.visuals, []);
  const ring = { ...wave, audioViz: { style: 'ring', opacity: 20 } };
  f.update(ring);
  assert.equal(f.css.get('--lyric-offset-x'), '18px');
  assert.deepEqual(f.visuals, [ring.audioViz]);
});
