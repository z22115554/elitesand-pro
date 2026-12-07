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
