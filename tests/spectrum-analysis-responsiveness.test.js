'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const spectrumPath = require.resolve('../server/services/spectrum-analysis');
const requireFromSpectrum = require('node:module').createRequire(spectrumPath);
const source = fs.readFileSync(spectrumPath, 'utf8');
const { SAMPLE_RATE, queueVisualPcm } = require('../server/services/beat-analysis');

function createFixture(t, decode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-spectrum-slices-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const context = {
    require(name) { return name === './beat-analysis' ? { SAMPLE_RATE, decodeMono: decode, queueVisualPcm } : requireFromSpectrum(name); },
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

test('audio visualization keeps the existing 48-band byte stream at multiple sample rates', () => {
  const { analyzeSpectrum } = require(spectrumPath);
  // 原 radix-2 FFT 的量化結果。含前後靜音、換音高、低中高頻與固定種子的雜訊。
  const cases = [
    [11025, 199, '8e57e39849d66287ae85ca4744338b2ba950bad6bba90c3670f1ced740d302b0'],
    [22050, 200, 'd56bd6acb51c8d2ae4b18cbf028175c0f7216341da2e8c330b89c3d11e4db06a'],
    [48000, 200, '0778a79316bcb72486b1d40922e53ed56cbe7e1ee014b545d01d1e10482ceb19'],
  ];
  for (const [sampleRate, frames, digest] of cases) {
    let state = 104298;
    const pcm = Float32Array.from({ length: sampleRate * 5 }, (_, i) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      if (i < sampleRate * 0.35 || i >= sampleRate * 4.6) return 0;
      const period = i < sampleRate * 2 ? 187 : 145;
      return ((i % period) / period - 0.5) * 0.53
        + ((i % 21) / 21 - 0.5) * 0.18
        + (state / 0x100000000 - 0.5) * 0.026;
    });
    const result = analyzeSpectrum(pcm, sampleRate);
    assert.deepEqual([result.rate, result.bands, result.frames, result.data.length], [40, 48, frames, frames * 48]);
    assert.equal(createHash('sha256').update(result.data).digest('hex'), digest);
  }
});

test('cold beatmap + spectrum share one in-flight read-only PCM, not the decoded data after completion', async (t) => {
  const { getBeatmap, analyzePcm } = require('../server/services/beat-analysis');
  const { getSpectrum, analyzeSpectrum, encode, cachePathFor } = require('../server/services/spectrum-analysis');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-visual-pcm-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const src = path.join(dir, 'song.wav');
  fs.writeFileSync(src, 'fixture');
  const pcm = Float32Array.from({ length: SAMPLE_RATE * 12 }, (_, i) => 0.35 * Math.sin(i * .08));
  const stamp = { size: 7, mtimeMs: Math.round(fs.statSync(src).mtimeMs) };
  const expectedBeat = analyzePcm(pcm, SAMPLE_RATE);
  const expectedSpectrum = encode(analyzeSpectrum(pcm, SAMPLE_RATE), stamp);
  const digest = () => createHash('sha256').update(Buffer.from(pcm.buffer)).digest('hex');
  const original = digest();
  let calls = 0, done;
  const firstRead = new Promise((resolve) => { done = resolve; });
  const opts = { cacheDir: dir, ffmpegPath: 'test', runQueued: () => (++calls === 1 ? firstRead : Promise.resolve(pcm)) };
  const beat = getBeatmap(src, opts);
  const spectrum = getSpectrum(src, opts);
  await new Promise((r) => setImmediate(r));
  done(pcm);
  const [b, s] = await Promise.all([beat, spectrum]);
  assert.equal(calls, 1);
  assert.deepEqual(b.beats, expectedBeat.beats);
  assert.deepEqual(b.energy, expectedBeat.energy);
  assert.deepEqual(s, expectedSpectrum);
  assert.equal(digest(), original, 'neither analysis may mutate shared samples');
  await Promise.all([getBeatmap(src, opts), getSpectrum(src, opts)]);
  assert.equal(calls, 1, 'warm result caches need no decode');
  fs.unlinkSync(cachePathFor(dir, src));
  await getSpectrum(src, opts);
  assert.equal(calls, 2, 'a future cache miss starts a new decode');
});

test('visual PCM never joins a different decoder, scheduler or file version, and a failed leader does not poison the other request', async (t) => {
  const { queueVisualPcm } = require('../server/services/beat-analysis');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'es-visual-revision-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const src = path.join(dir, 'song.wav'), stamp = { size: 1, mtimeMs: 1700000000000 };
  const replace = () => {
    const temp = path.join(dir, 'next.wav');
    fs.writeFileSync(temp, 'x');
    fs.utimesSync(temp, stamp.mtimeMs / 1000, stamp.mtimeMs / 1000);
    fs.renameSync(temp, src);
  };
  replace();
  const gates = [];
  const queue = () => new Promise((resolve, reject) => gates.push({ resolve, reject }));
  const read = (bin = 'ffmpeg', runner = queue) => queueVisualPcm(src, bin, runner, stamp, () => assert.fail('the test scheduler supplies samples'));
  const pcm = (n) => Float32Array.of(n);
  const old = read(), waiter = read(), otherBin = read('ffmpeg-other'), otherQueue = read('ffmpeg', () => queue());
  assert.equal(gates.length, 3);
  replace(); // 同檔名、大小和 mtime，但不是原本的檔案。
  const fresh = read();
  assert.equal(gates.length, 4);
  for (let i = 0; i < 4; i++) gates[i].resolve(pcm(i));
  assert.deepEqual(await Promise.all([old, otherBin, otherQueue, fresh]), [0, 1, 2, 3].map(pcm));
  await new Promise((r) => setImmediate(r));
  assert.equal(gates.length, 5, 'the waiting reader must not take samples from the retired file');
  gates[4].resolve(pcm(4)); assert.deepEqual(await waiter, pcm(4));
  for (const failed of ['empty', 'zero', 'error']) {
    const start = gates.length;
    const first = read(), second = read();
    assert.equal(gates.length, start + 1);
    if (failed !== 'error') { const blank = failed === 'zero' ? new Float32Array() : null; gates[start].resolve(blank); assert.equal(await first, blank); }
    else { gates[start].reject(new Error('decode failed')); await assert.rejects(first, /decode failed/); }
    await new Promise((r) => setImmediate(r));
    assert.equal(gates.length, start + 2);
    gates[start + 1].resolve(pcm(8)); assert.deepEqual(await second, pcm(8));
  }
});
