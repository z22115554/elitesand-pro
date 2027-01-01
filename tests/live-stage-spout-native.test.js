'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const dir = path.join(__dirname, '../live-stage/integrations/spout');
const file = path.join(dir, 'build/stage_gpu.node');
const skip = process.platform !== 'win32' || !fs.existsSync(file);

test('Spout discovers exact sender names and excludes the stage output', {skip}, () => {
  const rx = require(file);
  const names = rx.listSenders();
  assert.ok(Array.isArray(names));
  for (const name of names) {
    assert.equal(typeof name, 'string');
    assert.ok(name.trim() && Buffer.byteLength(name) <= 239);
    assert.doesNotMatch(name, /^Elitesand Live Stage PGM/i);
  }
  const absent = '無來源 ' + randomUUID();
  assert.deepEqual(rx.findSender(absent), {found:false});
  assert.deepEqual(rx.findSender(0, absent), {found:false});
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
    for (const mode of ['auto', 'straight', 'premultiplied']) {
      assert.equal(rx.selectSender('人'.repeat(79) + 'ab', mode), true);
    }
    // Missing input must not attach to the active sender or to VTS.
    assert.equal(rx.selectSender('Spout test ' + randomUUID()), true);
    assert.equal(rx.frame(), undefined);
  } finally {
    assert.equal(rx.selectSender(vts), true);
  }
});
