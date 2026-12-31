'use strict';
const assert = require('node:assert/strict');

exports.selection = api => {
  api.testSelection();
  assert.throws(() => api.setInput(null), /Invalid Syphon source/);
  assert.throws(() => api.setInput('x'.repeat(1025)), /Invalid Syphon source/);
  api.setInput('');
  assert.equal(api.readTestPixel(0, 0, 0), null);
  api.closeInput();
};

exports.frame = (api, frame) => {
  assert.equal(frame.grid.length, 96 * 96 * 4);
  assert.notEqual(frame.ioSurface.readBigUInt64LE(), 0n);
  assert.equal(api.readTestPixel(frame.seq, frame.width, 0), null);
  assert.equal(api.readTestPixel(frame.seq, 0, frame.height), null);
  for (const [col, row, color] of [[16, 20, [255, 0, 0, 255]], [79, 15, [0, 0, 0, 0]], [16, 78, [0, 0, 128, 128]]]) {
    const i = (row * 96 + col) * 4;
    assert.deepEqual([...frame.grid.subarray(i, i + 4)], color);
  }
};

exports.released = (api, frame) => {
  assert.equal(api.readTestPixel(frame.seq, 0, 0), null);
  api.release(frame.seq); // A stale release must be harmless.
};

exports.reset = api => {
  api.setInput('Elitesand Live Stage');
  assert.equal(api.findSender(), null);
  assert.equal(api.frame(), null);
  api.closeInput();
};
