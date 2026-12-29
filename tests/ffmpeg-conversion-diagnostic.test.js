'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const classification = require('../server/utils/import-error');
const locales = require('../public/js/i18n-auto');

function fakeConversion() {
  const source = fs.readFileSync(path.join(__dirname, '../server/services/audio-processor.js'), 'utf8');
  const from = source.indexOf('  static convertToMp3(');
  const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
  let timer;
  const logged = [];
  class ImportCancelledError extends Error { constructor() { super('cancelled'); this.code = 'IMPORT_CANCELLED'; } }
  const scope = {
    require: () => classification,
    process, path, fs: { existsSync: () => false },
    log: { warn: msg => logged.push(msg), perf() {} },
    ffmpegProvider: { getFfmpegPath: () => 'test-ffmpeg' },
    spawn: () => child, terminate: async () => {}, waitForTermination: async () => {}, throwIfCancelled() {},
    ImportCancelledError, YTDLP_DOWNLOAD_TIMEOUT: 100, YTDLP_MAX_BUFFER: 10000,
    setTimeout: fn => (timer = fn), clearTimeout: () => { timer = null; },
  };
  vm.runInNewContext('globalThis.Tool = class {\n' + source.slice(from, source.indexOf('  /**', from)) + '\n};', scope);
  return { child, convert: signal => scope.Tool.convertToMp3('/test/song.webm', signal), deadline: () => timer?.(), pending: () => !!timer, logged };
}

function assertDiagnosis(failure, code) {
  const decoded = classification.classifyImportError(failure);
  assert.equal(decoded.code, code);
  assert.equal(decoded.technical, '');
  assert.match(failure.message, /ffmpeg\/convert\//);
  assert.equal(locales[decoded.message]?.filter(Boolean).length, 5);
  assert.equal(locales[decoded.recovery]?.filter(Boolean).length, 5);
}

test('converter distinguishes missing and non-executable FFmpeg without exposing command arguments', async () => {
  for (const [osError, code] of [['ENOENT', 'FFMPEG_MISSING'], ['EACCES', 'FFMPEG_LAUNCH_FAILED']]) {
    const f = fakeConversion();
    const promise = f.convert();
    f.child.emit('error', Object.assign(new Error('launch failed /private/sample-user'), { code: osError }));
    await assert.rejects(promise, failure => {
      assertDiagnosis(failure, code);
      assert.doesNotMatch(failure.message, /sample-user/);
      return true;
    });
    assert.equal(f.pending(), false);
    assert.ok(f.logged.some(line => line.includes(osError)), 'server log keeps the launch error');
  }
});

test('conversion failures keep internal Unicode-fallback diagnostics but not public details', async () => {
  for (const [stderr, timed, code] of [
    ['sample-user: Illegal byte sequence\nlast line', false, 'FFMPEG_CONVERT_FAILED'],
    ['sample-user: No space left on device', false, 'DISK_FULL'],
    ['sample-user: conversion output', true, 'FFMPEG_CONVERT_TIMEOUT'],
  ]) {
    const f = fakeConversion();
    const promise = f.convert();
    f.child.stderr.emit('data', Buffer.from(stderr));
    if (timed) f.deadline();
    f.child.emit('close', 1);
    await assert.rejects(promise, failure => {
      assertDiagnosis(failure, code);
      assert.equal(failure.ffmpegStderr, stderr);
      assert.doesNotMatch(JSON.stringify(failure), /sample-user/);
      return true;
    });
    // 實際原因（FFmpeg 最後一行輸出）仍要留在伺服器日誌，事後才查得到。
    assert.ok(f.logged.some(line => line.includes(stderr.trim().split('\n').pop())), 'server log keeps the last FFmpeg line');
  }
});

test('a cancelled conversion remains a cancelled import', async () => {
  const f = fakeConversion();
  const control = new AbortController();
  const promise = f.convert(control.signal);
  control.abort();
  f.child.emit('close', 1);
  await assert.rejects(promise, failure => classification.classifyImportError(failure).code === 'IMPORT_CANCELLED');
});

function queuedConversion() {
  const source = fs.readFileSync(path.join(__dirname, '../server/services/audio-processor.js'), 'utf8');
  const cut = (start, end) => {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, start);
    return source.slice(from, to);
  };
  class ImportCancelledError extends Error { constructor() { super('cancelled'); this.code = 'IMPORT_CANCELLED'; } }
  const children = [], killed = [], removed = [], finished = [];
  const files = new Set(['testTrack01.webm', 'testTrack01.part', 'testTrack02.webm', 'protected.webm']);
  const scope = {
    process, path, ImportCancelledError, require: () => classification,
    importTempRegistry: { isValidVideoId: id => ['testTrack01', 'testTrack02'].includes(id) },
    fs: { existsSync: () => true, readdirSync: () => Array.from(files),
      unlinkSync(file) { const name = path.basename(file); removed.push(name); files.delete(name); } },
    finish: (id) => finished.push(id),
    log: { warn() {}, perf() {} }, ffmpegProvider: { getFfmpegPath: () => 'fixture-ffmpeg' },
    spawn(_command, args) {
      let stop;
      const stopped = new Promise(resolve => { stop = resolve; });
      const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter(), input: path.basename(args[args.indexOf('-i') + 1]), args: Array.from(args), stopped, stop });
      children.push(child); return child;
    },
    terminate(child) { killed.push(child.input); }, waitForTermination: (child) => child.stopped,
    YTDLP_DOWNLOAD_TIMEOUT: 100, YTDLP_MAX_BUFFER: 10000, setTimeout: () => 1, clearTimeout() {},
  };
  const cutConversion = cut("      try {\n        onProgress('正在轉換音訊');", '\n    })();');
  vm.runInNewContext([
    'let ffmpegTail = Promise.resolve();',
    cut('function throwIfCancelled(', 'function registerRequestController('),
    cut('function withFfmpegLock(', '// ─── 檔名清理'),
    'class Tool {', cut('  static parseEbur128Loudness(', '  static convertToMp3('), cut('  static convertToMp3(', '  /**'), '}',
    'globalThis.lock = withFfmpegLock;',
    'globalThis.measureLoudness = (file, signal) => Tool.measureLoudnessQueued(file, signal);',
    'globalThis.convert = async (id, signal) => {',
    '  const outputDir = "/fixture", downloaded = {cleanPath: path.join(outputDir, id + ".webm")};',
    '  const onProgress = () => {};',
    '  const cleanupTempImport = () => { cleanupOwnedTemporaryDownload(id, outputDir); finish(id); };',
    '  return (async function () {', cutConversion, '  }).call(Tool);',
    '};',
  ].join('\n'), scope);
  let release;
  const held = scope.lock(() => new Promise(resolve => { release = resolve; }));
  const turn = () => new Promise(resolve => setImmediate(resolve));
  const settle = (task) => {
    const state = [];
    const done = task.then(result => state.push(result.filePath),
      error => { const outcome = classification.classifyImportError(error); state.push([outcome.code, outcome.status]); });
    return { state, done };
  };
  return { ...scope, held, release: () => release(), turn, children, killed, removed, files, finished, settle };
}

test('cancelling a waiting conversion clears only that import immediately, preserving the real queue', async () => {
  const f = queuedConversion();
  const control = new AbortController();
  const b = f.settle(f.convert('testTrack01', control.signal));
  const c = f.settle(f.convert('testTrack02', new AbortController().signal));
  await f.turn();
  assert.deepEqual(f.children, []);
  control.abort();
  await f.turn();
  try {
    assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]], 'cancel settles without waiting for unrelated FFmpeg work');
    assert.deepEqual(c.state, []);
    assert.deepEqual(f.children, []);
    assert.deepEqual(f.killed, []);
    assert.deepEqual(f.finished, ['testTrack01']);
    assert.deepEqual([...f.files], ['testTrack02.webm', 'protected.webm']);
  } finally { f.release(); }
  await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack02.webm']);
  f.children[0].emit('close', 0); f.children[0].stop();
  await Promise.all([b.done, c.done, f.held]);
  assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]]);
  assert.deepEqual(f.finished, ['testTrack01'], 'skipped callback must not clean up twice');
  assert.equal(path.basename(c.state[0]), 'testTrack02.mp3');
  assert.deepEqual(f.removed, ['testTrack01.webm', 'testTrack01.part', 'testTrack02.webm']);
});

test('cancelling a conversion that owns a child still waits for owned process teardown', async () => {
  const f = queuedConversion();
  const control = new AbortController();
  const b = f.settle(f.convert('testTrack01', control.signal));
  const c = f.settle(f.convert('testTrack02'));
  await f.turn(); f.release(); await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack01.webm']);
  control.abort();
  f.children[0].emit('close', 0);
  await f.turn();
  assert.deepEqual(f.killed, ['testTrack01.webm']);
  assert.deepEqual(b.state, []);
  assert.deepEqual(c.state, []);
  assert.deepEqual(f.finished, []);
  assert.equal(f.children.length, 1);
  f.children[0].stop(); await f.turn();
  assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]]);
  assert.deepEqual(f.finished, ['testTrack01']);
  assert.deepEqual(f.children.map(child => child.input), ['testTrack01.webm', 'testTrack02.webm']);
  f.children[1].emit('close', 0); f.children[1].stop();
  await Promise.all([b.done, c.done, f.held]);
  assert.equal(path.basename(c.state[0]), 'testTrack02.mp3');
});

test('a pre-aborted conversion never starts and a valid manual retry still converts', async () => {
  const f = queuedConversion();
  const original = new AbortController(); original.abort();
  const b = f.settle(f.convert('testTrack01', original.signal));
  await f.turn(); f.release(); await f.turn();
  assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]]);
  assert.deepEqual(f.finished, ['testTrack01']);
  assert.deepEqual(f.children, []);
  f.files.add('testTrack01.webm');
  const retry = f.settle(f.convert('testTrack01', new AbortController().signal));
  await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack01.webm']);
  f.children[0].emit('close', 0); f.children[0].stop();
  await Promise.all([b.done, retry.done, f.held]);
  assert.equal(path.basename(retry.state[0]), 'testTrack01.mp3');
  assert.deepEqual(f.finished, ['testTrack01']);
});

test('a retry using the same filename before the old slot drains is not affected by old cleanup', async () => {
  const f = queuedConversion();
  const old = new AbortController();
  const b = f.settle(f.convert('testTrack01', old.signal));
  await f.turn(); old.abort(); await f.turn();
  let retry;
  try {
    assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]]);
    f.files.add('testTrack01.webm');
    retry = f.settle(f.convert('testTrack01', new AbortController().signal));
    await f.turn();
    assert.deepEqual(f.children, []);
    assert.deepEqual(f.finished, ['testTrack01']);
  } finally { f.release(); }
  await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack01.webm']);
  assert.ok(f.files.has('testTrack01.webm'), 'cancelled slot must not touch new files');
  assert.deepEqual(f.finished, ['testTrack01']);
  f.children[0].emit('close', 0); f.children[0].stop();
  await Promise.all([b.done, retry.done, f.held]);
  assert.equal(path.basename(retry.state[0]), 'testTrack01.mp3');
});

test('cancelling a waiting import loudness scan releases the request without disturbing the FFmpeg owner', async () => {
  const f = queuedConversion();
  const control = new AbortController();
  const b = f.settle(f.measureLoudness('/fixture/testTrack01.webm', control.signal).then(filePath => ({ filePath })));
  const c = f.settle(f.measureLoudness('/fixture/testTrack02.webm').then(filePath => ({ filePath })));
  await f.turn();
  control.abort();
  await f.turn();
  const before = { b: b.state.slice(), c: c.state.slice(), children: f.children.slice(), killed: f.killed.slice() };
  f.release();
  await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack02.webm']);
  f.children[0].stderr.emit('data', Buffer.from('I: -16.1 LUFS'));
  f.children[0].emit('close', 0); f.children[0].stop();
  await Promise.all([b.done, c.done, f.held]);
  assert.deepEqual(before, { b: [['IMPORT_CANCELLED', 409]], c: [], children: [], killed: [] });
  assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]]);
  assert.deepEqual(c.state, [-16.1]);
  assert.deepEqual(f.removed, []);
  assert.deepEqual(f.finished, []);
});

test('cancelling a running loudness scan still waits for its own FFmpeg teardown', async () => {
  const f = queuedConversion();
  const control = new AbortController();
  const b = f.settle(f.measureLoudness('/fixture/testTrack01.webm', control.signal).then(filePath => ({ filePath })));
  const c = f.settle(f.measureLoudness('/fixture/testTrack02.webm').then(filePath => ({ filePath })));
  await f.turn(); f.release(); await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack01.webm']);
  control.abort();
  f.children[0].stderr.emit('data', Buffer.from('I: -16.1 LUFS'));
  f.children[0].emit('close', 0);
  await f.turn();
  assert.deepEqual(f.killed, ['testTrack01.webm']);
  assert.deepEqual(b.state, []);
  assert.deepEqual(c.state, []);
  f.children[0].stop(); await f.turn();
  assert.deepEqual(f.children.map(child => child.input), ['testTrack01.webm', 'testTrack02.webm']);
  f.children[1].stderr.emit('data', Buffer.from('I: -18.2 LUFS'));
  f.children[1].emit('close', 0); f.children[1].stop();
  await Promise.all([b.done, c.done, f.held]);
  assert.deepEqual(b.state, [['IMPORT_CANCELLED', 409]]);
  assert.deepEqual(c.state, [-18.2]);
  assert.deepEqual(f.removed, []);
  assert.deepEqual(f.finished, []);
});

test('loudness scans make unused frame logging verbose and preserve final LUFS and failure behavior', async () => {
  const outcomes = [
    { chunks: ['[Parsed_ebur128_0] Summary:\n Integrated loudness:\n I: -18.', '2 LUFS\n Threshold: -28.2 LUFS\n'], expected: -18.2 },
    { chunks: ['t: 0.1 I: -21.7 LUFS\n Summary:\n I: -16.4 LUFS\n'], expected: -16.4 },
    { chunks: ['Summary:\n I: -70.0 LUFS\n'], expected: -70 },
    { chunks: ['Summary:\n I: nan LUFS\n'], expected: null },
    { chunks: ['Summary:\n I: -70.1 LUFS\n'], expected: null },
    { chunks: ['Summary:\n I: 0.0 LUFS\n'], expected: null },
    { chunks: ['[ffmpeg] decode failed\n'], expected: null },
    { chunks: ['Summary:\n I: -19.5 LUFS\n', 'decode failed\n'], exit: 1, expected: null },
    { launchError: true, chunks: [], expected: null },
  ];
  const filters = [];
  for (const sample of outcomes) {
    const f = queuedConversion();
    const result = f.settle(f.measureLoudness('/fixture/testTrack01.webm').then(filePath => ({ filePath })));
    await f.turn(); f.release(); await f.turn();
    assert.equal(f.children.length, 1);
    const child = f.children[0];
    const args = child.args;
    filters.push(args[args.indexOf('-af') + 1]);
    assert.ok(args.includes('-nostats'));
    assert.deepEqual(args.slice(-3), ['-f', 'null', '-']);
    for (const chunk of sample.chunks) child.stderr.emit('data', Buffer.from(chunk));
    if (sample.launchError) child.emit('error', Object.assign(new Error('unavailable FFmpeg'), { code: 'ENOENT' }));
    else child.emit('close', sample.exit ?? 0);
    child.stop();
    await Promise.all([result.done, f.held]);
    assert.deepEqual(result.state, [sample.expected]);
    assert.deepEqual(f.removed, []);
    assert.deepEqual(f.finished, []);
  }
  // Keep info-level diagnostics and the final Summary; only the unused
  // ten-per-second frame messages move to verbose logging.
  assert.deepEqual(filters, outcomes.map(() => 'ebur128=framelog=verbose'));
});
