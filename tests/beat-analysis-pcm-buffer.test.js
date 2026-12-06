'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { endianness } = require('node:os');

const source = fs.readFileSync(require.resolve('../server/services/beat-analysis'), 'utf8');

// Run the actual decoder's stdout and completion handlers without requiring ffmpeg in the test suite.
function decoder({ little = endianness() === 'LE' } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.kill = () => {};
  const mod = { exports: {} };
  vm.runInNewContext(source, {
    module: mod, Buffer, Float32Array, process,
    setTimeout, clearTimeout,
    require(name) {
      if (name === 'child_process') return { spawn: () => child };
      if (name === 'os') return { endianness: () => little ? 'LE' : 'BE' };
      return require(name);
    },
  });
  return async (chunks, code = 0) => {
    const result = mod.exports.decodeMono('sample', 'ffmpeg');
    for (const chunk of chunks) child.stdout.emit('data', chunk);
    child.emit('close', code);
    return result;
  };
}

function encode(samples, offset = 0) {
  const bytes = Buffer.alloc(samples.length * 4 + offset + 3);
  samples.forEach((value, i) => bytes.writeFloatLE(value, offset + i * 4));
  return bytes.subarray(offset);
}

test('native aligned PCM can be analyzed without allocating a second PCM buffer', { skip: endianness() !== 'LE' }, async () => {
  const samples = [-0.75, -0, 0.125, 1, -1];
  const chunk = encode(samples);
  const pcm = await decoder()([chunk]);
  assert.equal(pcm.buffer, chunk.buffer);
  assert.equal(pcm.byteOffset, chunk.byteOffset);
  assert.deepEqual([...pcm], samples);
});

test('PCM keeps complete samples across chunk boundaries and discards only trailing partial bytes', async () => {
  const samples = [1, -2, -0, 0.125, 0];
  const bytes = encode(samples);
  assert.deepEqual([...(await decoder()([bytes.subarray(0, 3), bytes.subarray(3, 13), bytes.subarray(13)]))], samples);
  assert.deepEqual([...(await decoder()([bytes.subarray(0, 1)]))], []);
  assert.deepEqual([...(await decoder()([]))], []);
  assert.equal(await decoder()([bytes], 1), null);
});

test('unaligned bytes and big-endian hosts use explicit little-endian decoding', async () => {
  const samples = [0.25, -0.75, -0, 16];
  const unaligned = encode(samples, 1);
  const a = await decoder()([unaligned]);
  assert.notEqual(a.buffer, unaligned.buffer);
  assert.deepEqual([...a], samples);
  const aligned = encode(samples);
  const b = await decoder({ little: false })([aligned]);
  assert.notEqual(b.buffer, aligned.buffer);
  assert.deepEqual([...b], samples);
});
