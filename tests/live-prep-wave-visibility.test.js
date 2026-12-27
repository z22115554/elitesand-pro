'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/live-prep.js'), 'utf8');

test('暫停後從主條或快捷鍵定位只重畫一次，先前的波形落點不會黏住', () => {
  const playback = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
  const wave = source.slice(source.indexOf('  function drawWave()'), source.indexOf('  // 波形可以點'));
  const api = source.slice(source.indexOf('  window.LivePrep = {'), source.lastIndexOf('  render();'));
  const get = name => playback.match(new RegExp('  function ' + name + '\\([^]*?\\n  }'))[0];
  const position = playback.match(/  AppShared\.getPausedWaveSeconds = [^]*?\n  }/)?.[0] || '';
  const track = { id: 'A', entryId: 'a' }, other = { id: 'A', entryId: 'b' };
  const state = { currentTrackIndex: 0, playlist: [track, other], lastPlayTimeMs: 800 };
  const calls = [], packets = [], cursors = [], waveDrag = { active: false, sec: 5 };
  const waveCache = new Map([['A', { status: 'ok', data: { peaks: [80], duration: 25 } }]]);
  const canvas = { clientWidth: 100, clientHeight: 30, getContext: () => ({
    clearRect() {},
    fillRect(x, y, width, h) { if (width === 2 && h === 30) cursors.push(x); },
  }) };
  let current = 5;
  const env = {
    window: {}, state, isPlaying: false, loadedTrackEntryId: 'a', lastSeekBroadcast: 0, stLoadToken: 4, pausedWaveSeek: null, dom: {},
    stActive: () => true, stDesiredStartTime: 0, separationActive: false, formatTime: String,
    SoundTouchEngine: { getDuration: () => 25, seek(s) { calls.push(s); current = s; } },
    SocketClient: { send: k => packets.push(k) }, currentTrackId: () => track.id,
    AppShared: { isPlaying: () => env.isPlaying, getPlaybackPositionMs: () => current * 1000 },
    waveCache, waveDrag, waveEls: { canvas, wrap: {} },
    targetIndex: () => env.target, targetTrack: () => state.playlist[env.target], target: 0,
    cssVar: (name, fallback) => fallback, requestWave() {}, select() {}, scheduleRender() {},
  };
  vm.runInNewContext([get('currentLoadedTrack'), get('syncPosition'), get('applySeek'), get('setCurrentTime'), position, wave, api].join('\n'), env);
  env.applySeek(.72, false);
  assert.deepEqual(cursors, []);
  env.applySeek(.72, true);
  assert.deepEqual(cursors, [72]);
  assert.equal(state.lastPlayTimeMs, 800);
  assert.deepEqual(calls, [18, 18]);
  assert.deepEqual(packets, ['play:seek', 'lyrics:sync', 'play:seek', 'lyrics:sync']);
  current = 5; // 舊的音訊回報晚到，不能蓋掉已確認的落點
  env.drawWave();
  env.applySeek(.52, true);
  assert.deepEqual(cursors, [72, 72, 52]);
  waveDrag.active = true;
  env.applySeek(.6, true);
  assert.equal(cursors.length, 3);
  env.drawWave();
  assert.equal(cursors.at(-1), 20);
  waveDrag.active = false;
  env.target = 1; env.applySeek(.8, true); // 同曲的另一列
  env.target = 0; env.isPlaying = true; env.applySeek(.4, true);
  env.isPlaying = false; env.loadedTrackEntryId = 'b'; env.applySeek(.9, true);
  env.loadedTrackEntryId = 'a'; waveCache.clear(); env.applySeek(.1, true);
  assert.equal(cursors.length, 4);
  env.stLoadToken++; // 重載同一列，舊落點失效
  assert.equal(env.AppShared.getPausedWaveSeconds(), null);
  env.applySeek(0, true);
  assert.equal(env.AppShared.getPausedWaveSeconds(), 0);
  env.setCurrentTime(7); // 播放器已復原到其他位置
  assert.equal(env.AppShared.getPausedWaveSeconds(), null);
});

test('preparing a hidden live view does not queue a waveform until the canvas can draw', () => {
  const start = source.indexOf('  function drawWave()');
  const end = source.indexOf('  // 波形可以點', start);
  assert.ok(start >= 0 && end > start);
  const queued = [], bars = [];
  const canvas = {
    clientWidth: 0, clientHeight: 0, width: 300, height: 150,
    getContext: () => ({ clearRect() {}, fillRect: (...args) => bars.push(args) }),
  };
  const waveCache = new Map();
  const wrap = {};
  let track = { id: 'one' };
  const draw = vm.runInNewContext(source.slice(start, end) + '\ndrawWave', {
    waveEls: { canvas, note: null, wrap }, waveCache,
    targetTrack: () => track, targetIndex: () => 0, state: { currentTrackIndex: 0 },
    requestWave(value) {
      if (waveCache.has(value.id)) return;
      queued.push(value.id);
      waveCache.set(value.id, { status: 'ok', data: { peaks: [255, 80], duration: 2 } });
    },
    cssVar: (name, fallback) => fallback, window: {}, AppShared: {}, waveDrag: {}, T: k => k,
  });
  draw();
  track = { id: 'two' };
  canvas.clientWidth = 50;
  draw(); // Still no height during view activation.
  assert.deepEqual(queued, []);
  assert.deepEqual(bars, []);
  canvas.clientHeight = 30;
  draw();
  draw();
  assert.deepEqual(queued, ['two']);
  assert.ok(bars.length >= 50);
  track = null;
  draw();
  assert.equal(wrap.hidden, true);
  assert.deepEqual(queued, ['two']);
});

test('點同首安可的歌詞徽章依該列載入待命，移除後不改載其他點歌人', () => {
  const rows = fs.readFileSync(path.join(__dirname, '../public/js/app-playlist.js'), 'utf8');
  const segment = (code, start, end) => {
    const i = code.indexOf(start), j = code.indexOf(end, i);
    assert.ok(i >= 0 && j > i);
    return code.slice(i, j);
  };
  const playlist = { addEventListener(type, callback) { this[type] = callback; } };
  const ctx = {
    state: { playlist: [{ id: 'a', entryId: 'start' }, { id: 'b', entryId: 'first' }, { id: 'b', entryId: 'encore' }], currentTrackIndex: 0 },
    AppShared: { playTrack: (idx, autoplay) => loaded.push([idx, autoplay]) },
    els: { load: { addEventListener(type, callback) { this[type] = callback; } } },
    document: { dispatchEvent() {} }, $: () => null, CustomEvent: class {}, render() {},
    window: {}, dom: { playlist },
  };
  const loaded = [];
  vm.runInNewContext([
    segment(rows, "  let playlistFilterQuery = '';", '  // 暫停、繼續和換曲'),
    segment(rows, '  function indexOfRenderedPlayTarget(', '  // ═══════════════════════════════════════════'),
    segment(rows, "  dom.playlist.addEventListener('click'", "  dom.playlist.addEventListener('change'"),
    segment(source, '  let pinned', '  function lyricsLevel('),
    segment(source, '  function select(', '  els.aiMake?.addEventListener('),
    'window.LivePrep = { select };',
  ].join('\n'), ctx);
  const pick = idx => {
    const track = ctx.state.playlist[idx];
    const item = { dataset: { index: String(idx), trackKey: String(track.id), playEntryId: track.entryId,
      selectionKey: ctx.getSelectionKey(track) } };
    const badge = { dataset: { lyricsFix: String(idx) } };
    playlist.click({ target: { closest(selector) {
      if (selector === '.playlist-item') return item;
      if (selector === '[data-lyrics-fix]') return badge;
      return null;
    } }, stopPropagation() {} });
  };
  pick(2);
  assert.equal(ctx.AppShared.prepTargetIndex(), 2);
  ctx.els.load.click();
  assert.deepEqual(loaded, [[2, false]]);
  const [a, first, encore] = ctx.state.playlist;
  ctx.state.playlist = [a, { ...encore }, { ...first }];
  assert.equal(ctx.AppShared.prepTargetIndex(), 1);
  ctx.state.playlist = [a, first];
  ctx.els.load.click();
  assert.equal(loaded.length, 1);
  assert.equal(ctx.AppShared.prepTargetIndex(), 0);
  ctx.window.LivePrep.select('b');
  assert.equal(ctx.AppShared.prepTargetIndex(), 1);
});


function prepTimingFixture(aChecked, bChecked) {
  const read = (name) => fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8');
  const cut = (text, start, end) => {
    const i = text.indexOf(start), j = text.indexOf(end, i);
    assert.ok(i >= 0 && j > i);
    return text.slice(i, j);
  };
  const i18n = require('../public/js/i18n');
  const playlist = [
    { id: 'a', entryId: 'row-a', title: 'Alpha', hasLyrics: true, lyricsType: 'lrc', syncConfirmed: aChecked },
    { id: 'b', entryId: 'row-b', title: 'Beta', hasLyrics: true, lyricsType: 'lrc', syncConfirmed: bChecked },
    { id: 'b', entryId: 'encore-b', title: 'Beta (encore)', hasLyrics: true, lyricsType: 'lrc', syncConfirmed: bChecked },
  ];
  const state = { playlist, currentTrackIndex: 0 };
  const packets = [], pickerTargets = [], listeners = new Map();
  const listen = (name, fn) => listeners.set(name, [...listeners.get(name) || [], fn]);
  const fire = (type, detail) => { for (const fn of listeners.get(type) || []) fn({ type, detail }); };
  const element = () => ({
    hidden: false, dataset: {}, attrs: {}, classList: { toggle() {} },
    querySelector() { return null; }, querySelectorAll() { return []; }, hasAttribute() { return true; },
    getAttribute(name) { return this.attrs[name]; }, setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(type, fn) { this[type] = fn; },
  });
  const ids = new Map('live-prep live-prep-title live-prep-sub live-prep-load live-prep-ready lyrics-picker-modal playlist'
    .split(' ').map(id => [id, element()]));
  const document = { getElementById: id => ids.get(id) || null, addEventListener: listen,
    dispatchEvent: event => fire(event.type, event.detail) };
  const shared = { state, isPlaying: () => true };
  const confirm = element();
  const window = { AppShared: shared, I18n: i18n, addEventListener: listen, LyricPicker: {
    open(track) { pickerTargets.push(track.entryId); ids.get('lyrics-picker-modal').hidden = false; },
  } };
  const ctx = vm.createContext({ window, document, AppShared: shared, state, selectionMode: false,
    dom: { playlist: ids.get('playlist') }, confirm, T: key => i18n.t(key),
    CustomEvent: class { constructor(type) { this.type = type; } },
    setInterval() { return 1; },
    setTimeout(fn) { fn(); return 1; },
    SocketClient: { send(name, body) { packets.push([name, { ...body }]); return true; } },
  });
  vm.runInContext(source, ctx);
  const player = read('app-playlist'), slim = read('live-slim');
  vm.runInContext(cut(player, '  function indexOfRenderedPlayTarget(', '  // ═══════════════════════════════════════════'), ctx);
  vm.runInContext(cut(player, "  dom.playlist.addEventListener('click'", "  dom.playlist.addEventListener('change'"), ctx);
  vm.runInContext(cut(slim, '  function i18n(', '  const hide') +
      cut(slim, '      const prepTrack = () => {', "      const more = iconBtn('lslim-more-btn'"), ctx);
  const active = () => ({
    title: ids.get('live-prep-title').textContent, target: window.LivePrep.targetId(),
    pressed: confirm.getAttribute('aria-pressed'), label: confirm.textContent, hidden: confirm.hidden,
  });
  return { state, packets, pickerTargets, i18n, active, click: () => confirm.click(), fire,
    clear: () => window.LivePrep.select(null),
    hidePicker: () => { ids.get('lyrics-picker-modal').hidden = true; },
    pick(index) {
      const track = playlist[index];
      const row = { dataset: { index: String(index), playEntryId: track.entryId, trackKey: track.id } };
      ids.get('playlist').click({ target: { closest(selector) {
        if (selector === '.playlist-item') return row;
        if (selector === '[data-lyrics-fix]') return { dataset: { lyricsFix: String(index) } };
        return null;
      } }, stopPropagation() {} });
    },
  };
}

for (const [a, b] of [[true, false], [false, true]]) {
  test('selecting a different prepared song updates the right-side timing toggle before click (' + b + ')', () => {
    const i18n = require('../public/js/i18n');
    const previous = i18n.current();
    try {
      for (const locale of i18n.LOCALES) {
        i18n.setLocale(locale, { persist: false, updateQuery: false });
        const f = prepTimingFixture(a, b);
        assert.equal(f.active().pressed, String(a));
        f.pick(1);
        const whilePickerOpen = f.active();
        f.hidePicker();
        const afterPickerClose = f.active();
        assert.deepEqual(f.pickerTargets, ['row-b']);
        assert.deepEqual(f.packets, []);
        assert.equal(f.state.currentTrackIndex, 0);
        f.click();
        const expected = { title: 'Beta', target: 'b', pressed: String(b), hidden: false,
          label: f.i18n.t(b ? 'liveSlim.syncConfirmed' : 'liveSlim.syncConfirm') };
        assert.deepEqual({ whilePickerOpen, afterPickerClose, packets: f.packets }, {
          whilePickerOpen: expected, afterPickerClose: expected,
          packets: [['sync:confirm', { trackId: 'b', confirmed: !b }]],
        });
      }
    } finally { i18n.setLocale(previous, { persist: false, updateQuery: false }); }
  });
}

test('the prepared timing toggle follows shared song status, clear, and the usual state updates', () => {
  const f = prepTimingFixture(false, true);
  f.pick(1);
  f.pick(2);
  const encore = f.active();
  assert.equal(encore.title, 'Beta (encore)');
  assert.equal(encore.target, 'b');
  f.fire('view:change', { view: 'library' });
  f.hidePicker();
  assert.deepEqual(f.packets, []);
  f.fire('view:change', { view: 'karaoke' });
  assert.deepEqual(f.active(), encore);
  f.click();
  assert.deepEqual(f.packets, [['sync:confirm', { trackId: 'b', confirmed: false }]]);
  f.state.playlist[1].syncConfirmed = f.state.playlist[2].syncConfirmed = false;
  f.fire('sync:confirmed');
  assert.equal(f.active().pressed, 'false');
  f.clear();
  assert.equal(f.active().title, 'Alpha');
  assert.equal(f.active().pressed, 'false');
  f.state.playlist[0].syncConfirmed = true;
  f.fire('playlist:rendered');
  assert.equal(f.active().pressed, 'true');
  f.state.currentTrackIndex = -1;
  f.clear();
  assert.equal(f.active().target, null);
  assert.equal(f.active().hidden, true);
  f.click(); // Even a retained node cannot emit a command once no target exists.
  assert.equal(f.packets.length, 1);
  assert.equal(encore.pressed, 'true');
});
