'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../live-stage/integrations/spout');
const file = path.join(dir, 'build/stage_gpu.node');
const skip = process.platform !== 'win32' || !fs.existsSync(file);

test('Native inputs cannot enumerate other sources and the OBS output API is still present', {skip}, () => {
  const rx = require(file);
  assert.equal(rx.listSenders, undefined);
  assert.equal(typeof rx.sendPGM, 'function');
  assert.equal(typeof rx.closePGM, 'function');
  const probe = require(path.join(dir, 'build/receiver.node'));
  for (const name of ['Studio A', 'VTubeStudioSpout\0x', 'VTubeStudioSpout2']) {
    assert.throws(() => probe.start(name), /sender name/);
    assert.throws(() => rx.findSender(name), /sender name/);
  }
});

test('Spout source selection rejects ambiguous names and preserves the VTS default', {skip}, () => {
  const rx = require(file);
  const vts = 'VTubeStudioSpout';
  try {
    for (const name of ['', '   ', 'A\\B', 'A\x00B', 'A\nB', '\ud800', 'elitesand live stage pgm',
                        'Elitesand Live Stage PGM_1', '人'.repeat(80), 'a'.repeat(240)]) {
      assert.throws(() => rx.selectSender(name), /sender name/);
      assert.throws(() => rx.findSender(0, name), /sender name/);
    }
    assert.throws(() => rx.selectSender(vts, 'unknown'), /alpha mode/);
    for (const name of ['Studio A', 'VTubeStudioSpout2', 'VTubeStudioSpout\0x', 'vtubestudiospout']) {
      assert.throws(() => rx.selectSender(name), /sender name/);
      assert.throws(() => rx.findSender(0, name), /sender name/);
    }
    assert.throws(() => rx.selectSender(vts, 'straight'), /alpha mode/);
    assert.equal(rx.selectSender(vts, 'auto'), true);
  } finally {
    assert.equal(rx.selectSender(vts), true);
  }
});
