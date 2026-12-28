'use strict';

// Resume-file transport only. Temporary synthetic bytes; no model, provider, or verification is used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter, once } = require('node:events');
const http = require('node:http');
const { PassThrough, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const source = fs.readFileSync(path.join(__dirname, '../server/services/primary-model-download.js'), 'utf8');
const a = source.indexOf('function cancelledError()');
const b = source.indexOf('async function sha256File', a);
assert.ok(a >= 0 && b > a, 'extract only the transfer functions');

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { resolve, promise };
}

async function observe(failure, { slowWriter = true } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-model-write-ownership-'));
  const file = path.join(directory, 'transfer.resume');
  fs.writeFileSync(file, 'ABCD');
  const admittedWrite = deferred(), permitNativeWrite = deferred();
  const firstAbort = new AbortController(), secondAbort = new AbortController();
  const requests = [], opened = [], closed = [], events = [];
  // The timeout case uses actual Node HTTP socket ownership, entirely within loopback.
  // Manual invocation of the installed timeout callback controls timing only.
  let server = null, localOrigin = '', requestNumber = 0;
  if (failure !== 'cancel') {
    server = http.createServer((incoming, outgoing) => {
      const fixture = requests[requestNumber++];
      const start = Number(incoming.headers.range.slice(6, -1));
      fixture.serverResponse = outgoing;
      outgoing.writeHead(206, { 'Content-Range': 'bytes ' + start + '-11/12' });
      outgoing.flushHeaders();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    localOrigin = 'http://127.0.0.1:' + server.address().port;
  }
  const waitFor = (promise, stage) => {
    let timeout;
    return Promise.race([promise, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error(stage + ' not observed')), 1800);
    })]).finally(() => clearTimeout(timeout));
  };
  const shimFs = {
    createWriteStream(filename, options) {
      const number = opened.length;
      const sinkFs = {
        open: fs.open,
        close: fs.close,
        write(fd, buffer, offset, length, position, callback) {
          if (number !== 0) return fs.write(fd, buffer, offset, length, position, callback);
          // Transfer has handed this write to the fs.WriteStream's async file layer.
          // Artificially delay its native completion without replacing Node pipeline/WriteStream.
          admittedWrite.resolve();
          const write = () => fs.write(fd, buffer, offset, length, position, (err, count) => {
            events.push('old-native-write-complete');
            callback(err, count);
          });
          if (slowWriter) permitNativeWrite.promise.then(write);
          else write();
        },
      };
      const stream = fs.createWriteStream(filename, { ...options, fs: sinkFs });
      const didOpen = once(stream, 'open');
      didOpen.catch(() => {}); // A replacement aborted before open has no waiting observer.
      opened.push(didOpen);
      closed.push(new Promise(resolve => stream.once('close', () => {
        events.push('writer-close-' + number);
        resolve();
      })));
      return stream;
    },
  };
  const transfer = vm.runInNewContext(source.slice(a, b) + '\nfetchRange;', {
    sizeOf: name => fs.statSync(name).size,
    safeRemove() { throw Error('unexpected fixture removal'); },
    pipeline, Transform, fs: shimFs, MAX_REDIRECTS: 3, IDLE_TIMEOUT_MS: 30000,
  });
  function get(_url, { headers }, reply) {
    if (server) {
      const accepted = deferred();
      const fixture = { range: headers.Range, async replyWithBody() {
        await accepted.promise;
        return fixture.serverResponse;
      } };
      requests.push(fixture);
      const client = http.get(localOrigin + '/fixture', { headers }, incoming => {
        reply(incoming);
        accepted.resolve();
      });
      // Keep a real ClientRequest.destroy with its real IncomingMessage; only
      // trigger the installed idle timer manually instead of waiting 30 s.
      client.setTimeout = (_ms, fn) => { client.onTimeout = fn; return client; };
      fixture.req = client;
      return client;
    }
    const req = Object.assign(new EventEmitter(), {
      setTimeout(_ms, fn) { this.onTimeout = fn; },
      destroy(error) { setImmediate(() => this.emit('error', error)); },
    });
    const replyWithBody = () => {
      const start = Number(headers.Range.slice(6, -1));
      const res = new PassThrough();
      res.statusCode = 206;
      res.headers = { 'content-range': 'bytes ' + start + '-11/12' };
      reply(res);
      return res;
    };
    requests.push({ req, range: headers.Range, replyWithBody });
    return req;
  }
  let firstResult = '', second;
  const started = transfer('https://fixture.invalid/a', file, {
    expectedSize: 12, abortSignal: firstAbort.signal, httpsGet: get,
  }).catch(error => { firstResult = error.code || error.message; events.push('first-settled'); });
  const firstBody = await requests[0].replyWithBody();
  firstBody.write(Buffer.from('EF'));
  try {
    await waitFor(admittedWrite.promise, 'first async file write');
    const observedOnRetry = started.then(() => {
      const pending = transfer('https://fixture.invalid/b', file, {
        expectedSize: 12, abortSignal: secondAbort.signal, httpsGet: get,
      });
      second = pending.catch(() => {});
      return requests[1];
    });
    // Observe the underlying Request error itself, not a guessed number of event-loop turns.
    const requestFailed = once(requests[0].req, 'error');
    if (failure === 'cancel') firstAbort.abort();
    else requests[0].req.onTimeout();
    await waitFor(requestFailed, 'request error');
    if (failure === 'timeout then cancel') firstAbort.abort();
    // The Request error listener can settle the Promise synchronously. Let that
    // Promise chain run before observing whether the next request was permitted.
    await Promise.resolve();
    const result = {
      earlyResult: firstResult,
      earlyRetry: requests[1]?.range || null,
      writerAlreadyClosed: events.includes('writer-close-0'),
      bytesBeforeRelease: fs.readFileSync(file, 'utf8'),
    };
    // If ownership is already released, permit only the next writer's OPEN, never
    // any new body bytes or verification. This is not a model integrity test.
    if (requests[1]) {
      await requests[1].replyWithBody();
      await waitFor(opened[1], 'replacement open');
      events.push('new-writer-open');
    }
    permitNativeWrite.resolve();
    const retry = await observedOnRetry;
    await started;
    secondAbort.abort();
    await second;
    // On main the caller can finish before the writer. Wait on the real event, not loop turns.
    await waitFor(closed[0], 'old writer close');
    return { ...result, finalBytes: fs.readFileSync(file, 'utf8'), retryRange: retry.range, finalResult: firstResult, events };
  } finally {
    permitNativeWrite.resolve();
    firstAbort.abort();
    secondAbort.abort();
    await started;
    await second;
    if (server) {
      const shutdown = new Promise(resolve => server.close(resolve));
      server.closeAllConnections();
      await shutdown;
    }
    firstBody.destroy();
    await Promise.allSettled(closed.map(p => waitFor(p, 'writer cleanup')));
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

for (const failure of ['cancel', 'request timeout', 'timeout then cancel']) {
  test(failure + ' waits for the previously opened resume writer before permitting a retry', { timeout: 3000 }, async t => {
    const result = await observe(failure);
    t.diagnostic(JSON.stringify(result));
    assert.equal(result.earlyResult, '');
    assert.equal(result.writerAlreadyClosed, false);
    assert.equal(result.earlyRetry, null);
    assert.equal(result.bytesBeforeRelease, 'ABCD');
    assert.equal(result.finalResult, failure === 'request timeout' ? '連線 30 秒沒有收到資料' : 'CANCELLED');
    assert.equal(result.finalBytes, 'ABCDEF');
    assert.equal(result.retryRange, 'bytes=6-');
    assert.ok(result.events.indexOf('writer-close-0') < result.events.indexOf('first-settled'));
  });
}

test('the same cancellation against an ordinary un-delayed temporary file remains cancellable', { timeout: 3000 }, async t => {
  const result = await observe('cancel', { slowWriter: false });
  t.diagnostic(JSON.stringify(result));
  assert.equal(result.finalResult, 'CANCELLED');
  assert.ok(['bytes=4-', 'bytes=6-'].includes(result.retryRange));
});

function plainTransfer(sinkFs) {
  return vm.runInNewContext(source.slice(a, b) + '\nfetchRange;', {
    sizeOf: name => fs.statSync(name).size,
    safeRemove() { throw Error('unexpected fixture removal'); },
    pipeline, Transform, fs: sinkFs, MAX_REDIRECTS: 3, IDLE_TIMEOUT_MS: 30000,
  });
}

test('cancelling before headers still settles immediately and a late response opens no writer', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-model-unopened-'));
  const file = path.join(directory, 'transfer.resume');
  const controller = new AbortController();
  fs.writeFileSync(file, 'ABCD');
  let respond, opens = 0;
  try {
    const transfer = plainTransfer({ createWriteStream() { opens++; throw Error('unexpected file open'); } });
    const promise = transfer('https://fixture.invalid/a', file, {
      expectedSize: 12,
      abortSignal: controller.signal,
      httpsGet(_url, _options, onResponse) {
        respond = onResponse;
        return Object.assign(new EventEmitter(), { setTimeout() {}, destroy() {} });
      },
    });
    const rejection = assert.rejects(promise, { code: 'CANCELLED' });
    controller.abort();
    await rejection;
    const late = Object.assign(new PassThrough(), {
      statusCode: 206,
      headers: { 'content-range': 'bytes 4-11/12' },
    });
    respond(late);
    assert.equal(opens, 0);
    assert.equal(late.destroyed, true);
    assert.equal(fs.readFileSync(file, 'utf8'), 'ABCD');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('ordinary successful resume still appends the remaining bytes to a real temporary file', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-model-resume-ok-'));
  const file = path.join(directory, 'transfer.resume');
  fs.writeFileSync(file, 'ABCD');
  let seenRange;
  try {
    const transfer = plainTransfer(fs);
    await transfer('https://fixture.invalid/a', file, {
      expectedSize: 12,
      httpsGet(_url, options, respond) {
        seenRange = options.headers.Range;
        const req = Object.assign(new EventEmitter(), { setTimeout() {} });
        setImmediate(() => {
          const body = Object.assign(new PassThrough(), {
            statusCode: 206,
            headers: { 'content-range': 'bytes 4-11/12' },
          });
          respond(body);
          body.end(Buffer.from('EFGHIJKL'));
        });
        return req;
      },
    });
    assert.equal(seenRange, 'bytes=4-');
    assert.equal(fs.readFileSync(file, 'utf8'), 'ABCDEFGHIJKL');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
