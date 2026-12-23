'use strict';

// Real temp-file streams, synthetic child and sharing failure. No installed FFmpeg or provider.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough, Writable } = require('node:stream');
const { safeRemove } = require('../server/utils/safe-remove');

const source = fs.readFileSync(path.join(__dirname, '../server/services/ffmpeg-provider.js'), 'utf8');
const begin = source.indexOf('function transcodeMp3ThroughPipes(');
const end = source.indexOf('function installAudioProcessorUnicodePathFallback()', begin);
assert.ok(begin >= 0 && end > begin);
const fallbackSource = source.slice(begin, end);
function defer() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}
async function bounded(promise, description) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('test wait expired: ' + description)), 5000);
    })]);
  } finally { clearTimeout(timer); }
}

for (const trigger of ['abort', 'timeout', 'write-error', 'open-error', 'already-closed', 'success']) {
  test('Unicode pipe gives failed cleanup the actual file-close boundary: ' + trigger, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-unicode-owner-'));
    const inputPath = path.join(dir, '試唱　範例.webm');
    const outputPath = path.join(dir, '試唱　範例.mp3');
    fs.writeFileSync(inputPath, 'synthetic input, no actual media');
    const enteredWrite = defer(), releaseWrite = defer(), writerClosed = defer(), readerClosed = defer();
    const firstError = Object.assign(new Error('original disk failure'), { code: 'ENOSPC' });
    const lateError = Object.assign(new Error('secondary child error'), { code: 'EIO' });
    const events = [];
    let fdOpen = false, deadline = null, output = null, clearCalls = 0;
    const observerFs = {
      ...fs,
      createReadStream(file) {
        const input = fs.createReadStream(file);
        input.once('close', () => { events.push('reader-close'); readerClosed.resolve(); });
        return input;
      },
      createWriteStream(file, opts) {
        output = fs.createWriteStream(file, { ...opts, fs: {
          open(filePath, flags, mode, done) {
            if (trigger === 'open-error') { queueMicrotask(() => done(firstError)); return; }
            fs.open(filePath, flags, mode, (error, fd) => {
              if (!error) fdOpen = true;
              done(error, fd);
            });
          },
          write(fd, buffer, offset, length, position, done) {
            events.push('native-write-entered');
            enteredWrite.resolve();
            releaseWrite.promise.then(() => {
              if (trigger === 'write-error') { done(firstError); return; }
              fs.write(fd, buffer, offset, length, position, (error, bytes, raw) => {
                events.push('native-write-done');
                done(error, bytes, raw);
              });
            });
          },
          close(fd, done) {
            fs.close(fd, error => { fdOpen = false; done(error); });
          },
        } });
        output.once('close', () => { events.push('writer-close'); writerClosed.resolve(); });
        return output;
      },
    };
    // Only this artificial sharing violation is modeled; the file is written
    // and closed by Node. Unix can otherwise unlink an open file.
    const sharingFs = {
      ...fs,
      unlinkSync(file) {
        if (file === outputPath) {
          if (fdOpen) {
            events.push('unlink-blocked-on-open-fd');
            throw Object.assign(new Error('injected sharing violation'), { code: 'EBUSY' });
          }
          events.push('unlink-partial');
        }
        return fs.unlinkSync(file);
      },
    };
    const child = new EventEmitter();
    child.stdin = new Writable({ write(_data, _enc, done) { done(); } });
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => { events.push('stub-kill'); return true; };
    let aborted = false, abortListener = null;
    const signal = {
      get aborted() { return aborted; },
      addEventListener(name, listener) { if (name === 'abort') abortListener = listener; },
      removeEventListener(name, listener) {
        if (name === 'abort' && listener === abortListener) abortListener = null;
      },
    };
    const fallback = vm.runInNewContext(fallbackSource + '\ntranscodeMp3ThroughPipes;', {
      spawn: () => child,
      fs: observerFs, path, process: { env: {} },
      safeRemove: (file) => safeRemove(file, { fsImpl: sharingFs }),
      getFfmpegPath: () => '/inert/ffmpeg',
      createImportCancelledError: () => Object.assign(new Error('cancelled'), { code: 'IMPORT_CANCELLED' }),
      setTimeout(fn) { deadline = fn; return 1; },
      clearTimeout() { clearCalls++; },
    });
    const task = fallback(inputPath, signal);
    const outcome = task.then(value => ({ value }), error => {
      events.push('rejected');
      return { error };
    });
    try {
      if (trigger !== 'open-error') {
        child.stdout.end(Buffer.from('fixture bytes'));
        await bounded(enteredWrite.promise, 'real write begins with fd open');
        assert.equal(fdOpen, true);
      }
      if (trigger === 'abort' || trigger === 'timeout') {
        if (trigger === 'abort') { aborted = true; abortListener(); }
        else deadline();
        child.emit('error', lateError);
        child.emit('close', null);
        // The native write is stopped at a deterministic gate, not a sleep.
        await Promise.resolve();
        assert.equal(events.includes('rejected'), false);
        assert.equal(events.includes('unlink-blocked-on-open-fd'), false);
        assert.equal(fdOpen, true);
      } else if (trigger === 'success') {
        // Exercise close-callback-first, write-finish-later ordering.
        await bounded(readerClosed.promise, 'normal input closes');
        child.emit('close', 0);
      }
      releaseWrite.resolve();
      if (trigger === 'already-closed') {
        await bounded(writerClosed.promise, 'writer closes before timeout');
        assert.equal(fdOpen, false);
        deadline();
      }
      const result = await bounded(outcome, 'filter completion');
      if (trigger === 'success') {
        assert.equal(result.value, outputPath);
        assert.equal(fs.readFileSync(outputPath, 'utf8'), 'fixture bytes');
        assert.equal(fs.existsSync(inputPath), false);
        assert.equal(events.includes('stub-kill'), false);
      } else {
        if (trigger === 'abort') assert.equal(result.error.code, 'IMPORT_CANCELLED');
        else if (trigger === 'timeout' || trigger === 'already-closed') assert.match(result.error.message, /pipe.*逾時/);
        else assert.equal(result.error, firstError);
        assert.equal(fs.existsSync(outputPath), false);
        assert.equal(fs.existsSync(inputPath), true);
        assert.equal(events.filter(event => event === 'stub-kill').length, 1);
        assert.ok(events.indexOf('reader-close') < events.indexOf('rejected'));
        assert.ok(events.indexOf('writer-close') < events.indexOf('rejected'));
        assert.equal(events.includes('unlink-blocked-on-open-fd'), false);
        if (trigger !== 'open-error') {
          assert.ok(events.indexOf('writer-close') < events.indexOf('unlink-partial'));
          assert.ok(events.indexOf('unlink-partial') < events.indexOf('rejected'));
        }
      }
      assert.equal(clearCalls, 1);
      assert.equal(abortListener, null);
    } finally {
      releaseWrite.resolve();
      child.stdout.destroy();
      child.stderr.destroy();
      child.stdin.destroy();
      if (output && !output.closed) {
        output.destroy();
        await bounded(writerClosed.promise, 'cleanup output fd');
      }
      await bounded(readerClosed.promise, 'cleanup input fd');
      safeRemove(dir);
    }
  });
}
