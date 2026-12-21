'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const utils = import('../public/js/webgpu-audio-utils.mjs');

test('known audio lengths preserve exact bytes and compressed/mismatched audio keeps the same streaming contract', async () => {
  const { readBoundedAudio } = await utils;
  const cases = [
    { length: '5', coding: 'identity' }, { length: '4' }, { length: '8' },
    { length: '2', coding: 'gzip' }, { length: null }, { length: '0' },
  ];
  for (const { length, coding } of cases) {
    const chunks = [new Uint8Array(0), new Uint8Array([1, 2]), new Uint8Array([3]), new Uint8Array([4, 5])];
    let released = 0, cancelled = 0;
    const output = await readBoundedAudio({
      headers: { get: (name) => name === 'content-length' ? length : (coding ?? null) },
      body: { getReader: () => ({
        async read() { return chunks.length ? { done: false, value: chunks.shift() } : { done: true }; },
        releaseLock() { released++; },
        async cancel() { cancelled++; },
      }) },
    });
    assert.equal(output.byteLength, 5, JSON.stringify({ length, coding }));
    assert.deepEqual([...new Uint8Array(output)], [1, 2, 3, 4, 5]);
    assert.equal(released, 1);
    assert.equal(cancelled, 0);
  }
});

test('an interrupted read with a length hint still cancels and releases its reader', async () => {
  const { readBoundedAudio } = await utils;
  const interrupted = new Error('synthetic transport interrupted');
  let next = true, released = 0, cancelled = 0;
  await assert.rejects(readBoundedAudio({
    headers: { get: (name) => name === 'content-length' ? '5' : null },
    body: { getReader: () => ({
      async read() {
        if (!next) throw interrupted;
        next = false;
        return { done: false, value: new Uint8Array([1, 2]) };
      },
      releaseLock() { released++; },
      async cancel() { cancelled++; },
    }) },
  }), (error) => error === interrupted);
  assert.equal(released, 1);
  assert.equal(cancelled, 1);
});

test('the live byte limit is enforced before copying a chunk after a valid length hint', async () => {
  const { readBoundedAudio, MAX_ENCODED_AUDIO_BYTES } = await utils;
  const fragments = [new Uint8Array([1, 2]), { byteLength: MAX_ENCODED_AUDIO_BYTES }];
  let cancelled = 0, released = 0;
  await assert.rejects(readBoundedAudio({
    headers: { get: (name) => name === 'content-length' ? '5' : null },
    body: { getReader: () => ({
      async read() { return { done: false, value: fragments.shift() }; },
      async cancel() { cancelled++; },
      releaseLock() { released++; },
    }) },
  }), { code: 'input_too_large' });
  assert.equal(cancelled, 1);
  assert.equal(released, 1);
});
