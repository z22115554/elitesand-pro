'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { once } = require('node:events');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const directLoopback = require('../server/utils/direct-loopback');

const source = fs.readFileSync(path.join(__dirname, '../server/routes/api/fonts.js'), 'utf8');
const ID = 'OnlyFixtureAsset0001', FACE_ID = 'OnlyFixtureFace00001';
const SIZE = 256 * 1024;
const turn = () => new Promise(setImmediate);
function deferred() {
  let done;
  const promise = new Promise(resolve => { done = resolve; });
  return { promise, done };
}
function wait(promise, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Waiting for ' + label)), 2500); }),
  ]).finally(() => clearTimeout(timer));
}

async function fixture(t, mode) {
  const temp = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-font-stream-'));
  const file = path.join(temp, 'synthetic.ttf');
  const contents = Buffer.alloc(SIZE, 91);
  if (mode !== 'missingFile') await fsp.writeFile(file, contents);

  const lookup = deferred(), lookupStarted = deferred(), secondRead = deferred(), readDone = deferred();
  const sourceClosed = deferred(), replyClosed = deferred(), routeDone = deferred(), bodyDone = deferred(), headers = deferred();
  const warnings = [];
  let handlers, stream, request, releaseRead, count = 0, openCount = 0;
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module,
    require(id) {
      switch (id) {
        case 'express':
          return { Router: () => ({ get(route, ...args) { if (route === '/fonts/assets/:assetId/:faceId') handlers = args; } }) };
        case '../../utils/direct-loopback':
          return directLoopback;
        case '../../utils/logger':
          return { createLogger: () => ({ warn: error => warnings.push(error), error: error => warnings.push(error) }) };
        case '../../services/font-scanner':
          return { resolveFontAssetFace: async (assetId, faceId) => {
            assert.equal(assetId, ID);
            assert.equal(faceId, FACE_ID);
            lookupStarted.done();
            if (mode === 'pendingLookup') await lookup.promise;
            return { file, size: SIZE, format: 'truetype' };
          } };
        case 'fs':
          return { createReadStream(openPath) {
            assert.equal(openPath, file);
            openCount++;
            stream = fs.createReadStream(openPath, {
              highWaterMark: 4096,
              fs: {
                open: fs.open, close: fs.close,
                read(fd, buffer, offset, length, position, callback) {
                  if (++count !== 2 || !['pendingRead', 'lateError'].includes(mode)) {
                    return fs.read(fd, buffer, offset, length, position, callback);
                  }
                  releaseRead = () => {
                    releaseRead = null;
                    if (mode === 'lateError') {
                      callback(Object.assign(new Error('fixture read failure'), { code: 'EIO' }));
                      readDone.done(null);
                    } else {
                      fs.read(fd, buffer, offset, length, position, (error, bytes, data) => {
                        callback(error, bytes, data);
                        readDone.done(bytes);
                      });
                    }
                  };
                  secondRead.done(fd);
                },
              },
            });
            stream.once('close', sourceClosed.done);
            return stream;
          } };
        default: throw new Error('Unexpected dependency: ' + id);
      }
    },
  });
  assert.equal(handlers.length, 2);

  const server = http.createServer((req, res) => {
    res.set = values => { for (const [key, value] of Object.entries(values)) res.setHeader(key, value); return res; };
    res.type = mime => { res.setHeader('Content-Type', mime); return res; };
    res.status = code => { res.statusCode = code; return res; };
    res.json = body => { res.end(JSON.stringify(body)); return res; };
    res.once('close', () => replyClosed.done({
      finished: res.writableFinished, destroyed: res.destroyed, statusCode: res.statusCode,
    }));
    req.params = { assetId: ID, faceId: FACE_ID };
    handlers[0](req, res, () => {
      Promise.resolve(handlers[1](req, res)).then(routeDone.done);
    });
  });
  t.after(async () => {
    request?.destroy();
    lookup.done();
    if (releaseRead) releaseRead();
    if (stream) {
      stream.destroy();
      await wait(sourceClosed.promise, 'fixture source close');
    }
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await fsp.rm(temp, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await wait(once(server, 'listening'), 'loopback server');
  request = http.get({
    host: '127.0.0.1', port: server.address().port, path: '/api/fonts/assets/' + ID + '/' + FACE_ID, agent: false,
  }, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.once('end', () => bodyDone.done({ bytes: Buffer.concat(chunks) }));
    res.once('error', error => bodyDone.done({ error }));
    headers.done(res);
  });
  request.on('error', () => {});
  return {
    request, contents, warnings, headers: headers.promise, body: bodyDone.promise,
    get stream() { return stream; },
    opened: () => openCount,
    lookupStarted: lookupStarted.promise,
    finishLookup: lookup.done,
    routeDone: routeDone.promise,
    secondRead: secondRead.promise,
    releaseRead: () => releaseRead(),
    readDone: readDone.promise,
    sourceClosed: sourceClosed.promise,
    replyClosed: replyClosed.promise,
  };
}

test('a closed local font response releases its actual paused file descriptor', { timeout: 10000 }, async t => {
  const f = await fixture(t, 'pendingRead');
  const [fd] = await wait(Promise.all([f.secondRead, f.headers]), 'headers and native read in flight');
  assert.ok(fs.fstatSync(fd).isFile());
  f.request.destroy();
  assert.deepEqual(await wait(f.replyClosed, 'response close'), { finished: false, destroyed: true, statusCode: 200 });
  // Allow existing pipe cleanup and our close listener to run, then let the already-owned read finish.
  await turn();
  f.releaseRead();
  assert.equal(await wait(f.readDone, 'pending read completion'), 4096);
  assert.equal(f.stream.destroyed, true, 'disconnect must close the owned file source, not only unpipe it');
  await wait(f.sourceClosed, 'file descriptor close');
  assert.throws(() => fs.fstatSync(fd), { code: 'EBADF' });
  assert.equal(f.warnings.length, 0);
});

test('disconnect while resolving a font face does not open a late file', { timeout: 10000 }, async t => {
  const f = await fixture(t, 'pendingLookup');
  await wait(f.lookupStarted, 'authoritative face lookup');
  f.request.destroy();
  assert.equal((await wait(f.replyClosed, 'response close')).finished, false);
  f.finishLookup();
  await wait(f.routeDone, 'lookup continuation');
  assert.equal(f.opened(), 0);
  assert.equal(f.warnings.length, 0);
});

test('complete font delivery retains bytes, MIME and existing local caching headers', { timeout: 10000 }, async t => {
  const f = await fixture(t, 'healthy');
  const res = await wait(f.headers, 'headers');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'font/ttf');
  assert.equal(res.headers['content-length'], String(SIZE));
  assert.equal(res.headers['cache-control'], 'private, max-age=300');
  assert.equal(res.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual((await wait(f.body, 'body')).bytes, f.contents);
  await wait(f.sourceClosed, 'file close');
  assert.equal((await wait(f.replyClosed, 'response close')).finished, true);
  assert.equal(f.warnings.length, 0);
});

test('a file disappearing before open still receives the original 404', { timeout: 10000 }, async t => {
  const f = await fixture(t, 'missingFile');
  assert.equal((await wait(f.headers, 'missing file response')).statusCode, 404);
  await wait(f.sourceClosed, 'failed open close');
  await wait(f.replyClosed, 'response close');
  assert.equal(f.warnings.length, 1);
});

test('a read failure after headers still closes the incomplete response and file', { timeout: 10000 }, async t => {
  const f = await fixture(t, 'lateError');
  const [, res] = await wait(Promise.all([f.secondRead, f.headers]), 'headers before read failure');
  assert.equal(res.statusCode, 200);
  f.releaseRead();
  await wait(f.sourceClosed, 'file close after error');
  assert.equal((await wait(f.replyClosed, 'response close')).finished, false);
  assert.equal(f.warnings.length, 1);
});
