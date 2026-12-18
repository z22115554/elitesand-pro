'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/live-prep.js'), 'utf8');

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
  const badge = segment(rows, '    const lyricsFixBtn = ', "    if (e.target.closest('.pi-handle'))");
  const ctx = {
    state: { playlist: [{ id: 'a', entryId: 'start' }, { id: 'b', entryId: 'first' }, { id: 'b', entryId: 'encore' }], currentTrackIndex: 0 },
    AppShared: { playTrack: (idx, autoplay) => loaded.push([idx, autoplay]) },
    els: { load: { addEventListener(type, callback) { this[type] = callback; } } },
    document: { dispatchEvent() {} }, $: () => null, CustomEvent: class {}, render() {},
    window: {},
  };
  const loaded = [];
  vm.runInNewContext([
    segment(source, '  let pinned', '  function lyricsLevel('),
    segment(source, '  function select(', '  els.aiMake?.addEventListener('),
    'window.LivePrep = { select };',
    'window.pick = function (e) { ' + badge + ' };',
  ].join('\n'), ctx);
  const pick = idx => ctx.window.pick({ target: { closest: () => ({ dataset: { lyricsFix: String(idx) } }) }, stopPropagation() {} });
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
