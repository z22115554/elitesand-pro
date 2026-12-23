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
      if (name === '../utils/owned-process') return { spawn: () => child, waitForTermination: async () => undefined };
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

test('FFmpeg serializes jobs without forwarding completed PCM or masking a failed job', async () => {
  const audio = require('../server/services/audio-processor');
  const pcm = new Float32Array([0.25, -0.5]);
  let release;
  const queued = new Promise(resolve => { release = resolve; });
  const seen = [];
  const run = (id, fn) => audio.runFfmpegQueued(prev => {
    seen.push([id, prev]);
    return fn();
  });
  const first = run(1, () => queued);
  const second = run(2, () => 'ok');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, [[1, undefined]]);
  release(pcm);
  assert.equal(await first, pcm);
  assert.equal(await second, 'ok');
  const failure = new Error('decode failed');
  await assert.rejects(run(3, () => { throw failure; }), err => err === failure);
  await assert.rejects(run(4, () => Promise.reject(failure)), err => err === failure);
  assert.equal(await run(5, () => pcm), pcm);
  assert.deepEqual(seen, [1, 2, 3, 4, 5].map(id => [id, undefined]));
});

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

test('sparse fractional beats preserve timing and the chronological 95th-percentile envelope', () => {
  const { analyzePcm, SAMPLE_RATE, RATE } = require('../server/services/beat-analysis');
  const hop = SAMPLE_RATE / RATE;
  // Alternate 24- and 23-frame gaps. The final 73 samples are not a complete frame.
  const pcm = new Float32Array(7 * SAMPLE_RATE + 73);
  const energy = new Array(350).fill(0);
  for (const f of [5, 29, 52, 76, 99, 123, 146, 170, 193, 217, 240, 264, 287, 311, 334]) {
    pcm.fill(1, f * hop, (f + 1) * hop);
    pcm.fill(0.5, (f + 1) * hop, (f + 2) * hop);
    pcm.fill(0.25, (f + 2) * hop, (f + 3) * hop);
    // p95 is 0.5; higher values clip, 0.25 maps to 128.
    energy[f] = energy[f + 1] = 255;
    energy[f + 2] = 128;
  }
  assert.deepEqual(analyzePcm(pcm, SAMPLE_RATE), {
    bpm: 127.7, duration: 7.003, energyRate: 50, energy,
    beats: [0.1207, 0.5907, 1.0607, 1.5307, 2.0007, 2.4707, 2.9407, 3.4107,
      3.8807, 4.3507, 4.8207, 5.2907, 5.7607, 6.2307, 6.7007],
  });
  assert.equal(analyzePcm(new Float32Array(0), SAMPLE_RATE), null);
  assert.equal(analyzePcm(new Float32Array(7 * SAMPLE_RATE), SAMPLE_RATE), null);
});
