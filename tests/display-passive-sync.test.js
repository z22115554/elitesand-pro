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
      getCurrentTimeMs: () => context.syncTimeMs,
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

function lightboardHarness() {
  const sockets = new Map(), calls = [];
  const audioViz = readFileSync(join(__dirname, '../public/js/display-audio-viz.js'), 'utf8');
  const vizStart = audioViz.indexOf('  function setTrack(track)');
  const vizEnd = audioViz.indexOf('  function setHidden(', vizStart);
  assert.ok(vizStart >= 0 && vizEnd > vizStart);
  const viz = vm.runInNewContext('let trackId = "";\n' + audioViz.slice(vizStart, vizEnd)
    + '\n({ setTrack, id: () => trackId });', {
    host: {}, settings: { on: true }, wake() {}, requestSpectrum() {},
  });
  const style = () => ({ setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] || ''; } });
  function element() {
    const selectors = new Map(), classes = new Set();
    return {
      style: style(), dataset: {}, hidden: true, children: [], textContent: '', clientWidth: 90,
      classList: {
        add(k) { classes.add(k); }, remove(k) { classes.delete(k); }, contains(k) { return classes.has(k); },
        toggle(k, enabled) { if (enabled) classes.add(k); else classes.delete(k); },
      },
      appendChild(el) { this.children.push(el); },
      querySelector(k) { if (!selectors.has(k)) selectors.set(k, element()); return selectors.get(k); },
      getBoundingClientRect: () => ({ left: 0, width: 70 }),
    };
  }
  const document = { createElement: element, body: element(), documentElement: element() };
  const stage = element();
  let lyrics = [{ time: 1000, text: '前句', duration: 600 }, { time: 6500, text: '後句' }];
  let time = 1500;
  const track = { id: 'song', entryId: 'row-a', title: '原曲名', artist: '原歌手', lyrics: 'raw', parsedLyrics: lyrics };
  const settings = { template: 'lightboard', fontSize: 44 };
  const labelFor = (path) => stage.children[0].querySelector(path);
  const context = vm.createContext({
    document, getComputedStyle: (el) => el.style, performance: { now: () => 1000 },
    console: { log() {}, warn() {} }, clearTimeout() {},
    currentTrackData: null, previewSampleActive: false, isPreview: false, isControllerPlaying: false,
    isBackLayer: false, isSpoutBack: false,
    syncTimeMs: 0, lastSyncTimestamp: 0, currentOffsetMs: 0, currentPlaybackRate: 1, audioDuration: 0,
    lastLyricSettings: null, displayFontProbeTimer: null, fontAssetApplyVersion: 1, obsProgressBar: null, missedEmergencyShow: false,
    StylePresets: { setStyle() {}, setOverrides() {} },
    SocketClient: { on: (event, fn) => sockets.set(event, fn) },
    LyricTemplates: { register(t) { context.activeTemplateObj = t; } },
    KaraokeEngine: {
      setOffset() {}, setTemplate() {}, getLyrics: () => lyrics,
      notifyTemplateSettings(s) { calls.push('settings'); context.notifyTemplateSettings(s); },
      setTrackMeta(meta) { calls.push(['metadata', meta?.title, meta?.artist]); },
      setRomanizationMode() {},
      loadLyrics(_, __, lines) { calls.push('loadLyrics'); lyrics = lines; context.activeTemplateObj.onLyricsLoaded(lyrics, context.buildTemplateContext()); },
      clearDisplay() { calls.push('clearDisplay'); lyrics = []; context.activeTemplateObj.onLyricsLoaded(lyrics, context.buildTemplateContext()); },
    },
    buildTemplateContext: () => ({ getLyrics: () => lyrics, getCurrentTimeMs: () => time }),
    DisplayAudioViz: { applySettings() {}, setTrack(t) { calls.push(['viz', t?.title]); viz.setTrack(t); } },
    applyBackgroundSettings() {}, applyEmergencyHide() {}, clearEmergencyHide() {},
    hideMetronome() {}, updateProgressBar() {}, applyLocalFontAssets: async () => null,
  });
  context.window = context;
  vm.runInContext(readFileSync(join(__dirname, '../public/js/lyric-template-lightboard.js'), 'utf8'), context);
  const karaoke = readFileSync(join(__dirname, '../public/js/karaoke.js'), 'utf8');
  const hook = karaoke.slice(karaoke.indexOf('  function notifyTemplateSettings('), karaoke.indexOf('\n  }', karaoke.indexOf('  function notifyTemplateSettings(')) + 4);
  assert.match(hook, /activeTemplateObj.onSettings/);
  vm.runInContext([
    hook,
    slice('  function getPlayerTimeMs()', '  /**\n   * 平滑顯示時鐘'),
    slice('  // 曲名／演出者給模板用', '  // ─── 歌詞外觀'),
    slice('  function applyLyricSettings', '  // ─── 自訂背景'),
    slice("  SocketClient.on('play:track'", '  // 播放/暫停'),
    slice("  SocketClient.on('state:recovery'", '  function restorePlaybackClock'),
    slice('  function restorePlaybackClock', '  // ─── 啟動動畫迴圈'),
  ].join('\n'), context);
  context.syncTrackMetaDataset(track);
  context.activeTemplateObj.mount(stage, context.buildTemplateContext());
  calls.length = 0;
  return {
    track, calls,
    plate: () => [labelFor('.lb-plate .t').textContent, labelFor('.lb-plate .a').textContent],
    marquee: () => labelFor('.lb-idle').textContent,
    shown: () => context.isControllerPlaying,
    hasName: () => Object.hasOwn(document.body.dataset, 'lbTitle') || Object.hasOwn(document.body.dataset, 'lbArtist'),
    vizTrack: viz.id,
    snapshot: (event, state) => sockets.get(event)(state),
    showSample: () => { context.previewSampleActive = true; },
    current: () => context.currentTrackData,
    lyrics: () => lyrics,
    sync: (t, isPlaying) => sockets.get('state:sync')({ currentTrack: t, lyricSettings: settings, isPlaying, currentTime: 1.5 }),
    frame(at) { time = at; context.activeTemplateObj.onFrame(at, context.buildTemplateContext()); },
    play: (t) => sockets.get('play:track')(t),
    recovery: (t) => context.applyRecoveryState({ currentTrack: t, lyricSettings: settings, isPlaying: false }),
  };
}

test('a live rename refreshes the Lightboard plate in its existing settings render without a playback or lyric change', () => {
  for (const playing of [false, true]) {
    const f = lightboardHarness();
    assert.deepEqual(f.plate(), ['原曲名', '原歌手']);
    f.sync({ ...f.track, title: '新曲名', artist: '' }, playing);
    assert.deepEqual(f.plate(), ['新曲名', '']);
    assert.deepEqual(f.calls, ['settings', ['viz', '新曲名'], ['metadata', '新曲名', '']]);
    assert.equal(f.shown(), playing);
    if (playing) {
      f.frame(3100);
      assert.equal(f.marquee(), '♪ 新曲名 ♪');
      assert.deepEqual(f.plate(), ['新曲名', '']);
    }
  }
});

test('Lightboard snapshots and reloads clear an explicitly empty label without replaying old metadata', () => {
  for (const receive of ['sync', 'recovery']) {
    const f = lightboardHarness();
    f[receive]({ ...f.track, title: '', artist: '', lyrics: undefined }, false);
    assert.deepEqual(f.plate(), ['', '']);
    assert.equal(f.hasName(), false);
    assert.deepEqual(f.calls, ['settings', ['viz', ''], ['metadata', '', '']]);
  }
});

test('normal new-track loading still sees the new identity and lyrics in its original order', () => {
  const f = lightboardHarness();
  f.play({ ...f.track, id: 'next', entryId: 'row-b', title: '下一首', artist: '新歌手', autoplay: false });
  assert.deepEqual(f.plate(), ['下一首', '新歌手']);
  assert.deepEqual(f.calls, [['viz', '下一首'], ['metadata', '下一首', '新歌手'], 'loadLyrics']);
  assert.equal(f.shown(), false);
});

test('a complete stopped snapshot clears the Lightboard plate and spectrum track even without lyrics', () => {
  const stopped = { currentTrack: null, currentTrackStarted: false, currentTime: 0, isPlaying: false };
  for (const event of ['state:sync', 'state:recovery']) {
    const f = lightboardHarness();
    const instrumental = { ...f.track, title: '無詞曲', lyrics: null, parsedLyrics: [], hasLyrics: false, autoplay: false };
    f.play(instrumental);
    assert.equal(f.lyrics().length, 0);
    assert.deepEqual(f.plate(), ['無詞曲', '原歌手']);
    assert.equal(f.vizTrack(), 'song');
    f.calls.length = 0;
    for (const state of [
      { currentTrack: null },
      { ...stopped, currentTrack: undefined },
      { ...stopped, currentTrackStarted: true },
      { ...stopped, isPlaying: true },
      { ...stopped, currentTime: 4 },
      { ...stopped, currentTrack: instrumental }, // confirmed standby is not cleared
    ]) {
      f.snapshot(event, state);
      assert.equal(f.plate()[0], '無詞曲');
      assert.equal(f.vizTrack(), 'song');
      assert.equal(f.current().id, 'song');
    }
    assert.equal(f.calls.filter(call => call === 'clearDisplay').length, 0);
    f.calls.length = 0;

    f.snapshot(event, stopped);
    assert.deepEqual(f.plate(), ['', '']);
    assert.equal(f.hasName(), false);
    assert.equal(f.current(), null);
    assert.equal(f.vizTrack(), '');
    assert.deepEqual(f.calls, [['viz', undefined], ['metadata', undefined, undefined], 'clearDisplay']);
    f.snapshot(event, stopped);
    assert.equal(f.calls.length, 3, 'no repeat cleanup from an unchanged stopped snapshot');

    f.play({ ...f.track, id: 'new', entryId: 'new-row', title: '新曲', autoplay: true });
    assert.equal(f.plate()[0], '新曲');
    assert.equal(f.vizTrack(), 'new');
    assert.equal(f.shown(), true);
    assert.ok(f.lyrics().length);
  }
});

test('an active preview is preserved even with an otherwise complete stopped snapshot', () => {
  for (const event of ['state:sync', 'state:recovery']) {
    const f = lightboardHarness();
    f.play({ ...f.track, autoplay: false, lyrics: null, parsedLyrics: [] });
    f.showSample();
    f.calls.length = 0;
    f.snapshot(event, { currentTrack: null, currentTrackStarted: false, currentTime: 0, isPlaying: false });
    assert.equal(f.current().id, f.track.id);
    assert.equal(f.vizTrack(), f.track.id);
    assert.deepEqual(f.plate(), ['原曲名', '原歌手']);
    assert.deepEqual(f.calls, []);
  }
});
