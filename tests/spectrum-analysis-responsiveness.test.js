'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const spectrumPath = require.resolve('../server/services/spectrum-analysis');
const requireFromSpectrum = require('node:module').createRequire(spectrumPath);
const source = fs.readFileSync(spectrumPath, 'utf8');
const { SAMPLE_RATE } = require('../server/services/beat-analysis');

function createFixture(t, decode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-spectrum-slices-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const context = {
    require(name) { return name === './beat-analysis' ? { SAMPLE_RATE, decodeMono: decode } : requireFromSpectrum(name); },
    module: { exports: {} }, Buffer, setImmediate,
  };
  vm.runInNewContext(source, context);
  return {
    spectrum: context.module.exports,
    audio(name) {
      const file = path.join(dir, name);
      fs.writeFileSync(file, 'test fixture');
      return file;
    },
    options: { cacheDir: path.join(dir, 'cache'), ffmpegPath: 'stub', runQueued: (job) => job() },
  };
}

test('background spectrum yields to another event-loop task before cache miss completes, with identical output', async (t) => {
  const pcm = Float32Array.from({ length: SAMPLE_RATE * 12 }, (_, i) =>
    0.55 * Math.sin(i * 0.051) + (i > SAMPLE_RATE * 2 ? 0.18 * Math.sin(i * 0.33) : 0));
  let onIoTurn = Promise.resolve();
  let spectrumFinished = false;
  let finishedAtIoTurn;
  const f = createFixture(t, () => {
    // Registered after decode begins; a microtask-only yield would not let this run.
    onIoTurn = new Promise((resolve) => setImmediate(() => {
      finishedAtIoTurn = spectrumFinished;
      resolve();
    }));
    return Promise.resolve(pcm);
  });
  const file = f.audio('warm.wav');
  const st = fs.statSync(file);
  const expected = f.spectrum.encode(f.spectrum.analyzeSpectrum(pcm, SAMPLE_RATE), { size: st.size, mtimeMs: Math.round(st.mtimeMs) });
  const result = await f.spectrum.getSpectrum(file, f.options).then((value) => {
    spectrumFinished = true;
    return value;
  });
  await onIoTurn;
  assert.equal(finishedAtIoTurn, false);
  assert.deepEqual(result, expected);
  assert.deepEqual(await f.spectrum.getSpectrum(file, f.options), expected);
});

test('a pending spectrum job keeps other misses from buffering PCM, coalesces the same file and releases after failure', async (t) => {
  const decoding = [], release = new Map();
  const f = createFixture(t, (file) => {
    decoding.push(file);
    return new Promise((resolve, reject) => release.set(file, { resolve, reject }));
  });
  const first = f.audio('first.wav');
  const second = f.audio('second.wav');
  const original = f.spectrum.getSpectrum(first, f.options);
  const duplicate = f.spectrum.getSpectrum(first, f.options);
  const next = f.spectrum.getSpectrum(second, f.options);
  const originalResult = assert.rejects(original, /decode failed/);
  const duplicateResult = assert.rejects(duplicate, /decode failed/);
  await new Promise(setImmediate);
  if (decoding.length !== 1) {
    // Let all local stubs finish before failing on the old concurrent implementation.
    for (const job of release.values()) job.reject(new Error('decode failed'));
    await Promise.allSettled([originalResult, duplicateResult, next]);
    assert.deepEqual(decoding, [first]);
  }
  assert.deepEqual(decoding, [first]);
  release.get(first).reject(new Error('decode failed'));
  await Promise.all([originalResult, duplicateResult]);
  await new Promise(setImmediate);
  assert.deepEqual(decoding, [first, second]);
  release.get(second).resolve(null);
  assert.equal(await next, null);
});
