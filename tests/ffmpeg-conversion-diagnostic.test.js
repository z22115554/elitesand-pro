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
