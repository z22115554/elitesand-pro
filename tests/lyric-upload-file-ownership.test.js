'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const multer = require('multer');
const { autoParseLyrics, parseLrc } = require('../server/services/lrc-parser');
const { decodeUploadedText } = require('../server/utils/decode-text');

const api = fs.readFileSync(path.join(__dirname, '../server/routes/api.js'), 'utf8');
const FIXED_TIME = 1760000000012;

function section(start, end) {
  const a = api.indexOf(start);
  const b = api.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a);
  return api.slice(a, b);
}

async function fixture(t) {
  const downloadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyric-upload-owned-'));
  const uploads = [];
  const ownedNames = new Set();
  let limit;
  let route;
  const configure = options => {
    limit = options.limits.fileSize;
    return multer(options);
  };
  configure.diskStorage = storage => multer.diskStorage({
    ...storage,
    filename(req, file, done) {
      storage.filename(req, file, (error, name) => {
        if (error) return done(error);
        uploads.push(name);
        // Test-only guard. Detect a collision before opening a second writer,
        // keeping the two synthetic uploads independent even on old source.
        if (ownedNames.has(name)) return done(Object.assign(new Error('fixture name reused'), { code: 'FIXTURE_DUPLICATE_PATH' }));
        ownedNames.add(name);
        done(null, name);
      });
    },
  });

  const storageSource = section('const lyricsStorage = multer.diskStorage({', '// ─── 依功能分檔的子路由');
  const routeSource = section('function engineParsedLines(', "router.post('/lyrics/paste',");
  vm.runInNewContext(storageSource + '\n' + routeSource, {
    fs, path, Buffer, multer: configure, crypto, downloadsDir,
    Date: { now: () => FIXED_TIME },
    router: { post(routePath, _requirePin, middleware, handler) {
      assert.equal(routePath, '/lyrics/upload');
      route = { middleware, handler };
    } },
    requirePin() {},
    decodeUploadedText,
    autoParseLyrics,
    // Only local synthetic LRC is fed to the normalizer. No provider or worker is started.
    LyricsEngine: {
      normalizeImportedLyrics: () => null,
      parseLrc: content => parseLrc(content).lines,
      parseByType: (content, type) => type === 'lrc' ? parseLrc(content).lines : autoParseLyrics(content).lines,
    },
    log: { info() {}, warn() {}, error() {}, perf() {} },
  });

  const server = http.createServer((req, res) => {
    res.status = code => { res.statusCode = code; return res; };
    res.json = value => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(value)); };
    route.middleware(req, res, error => {
      if (error) return res.status(error.status || 500).json({ code: error.code || 'FILE_REJECTED' });
      route.handler(req, res);
    });
  });
  t.after(() => new Promise(resolve => {
    server.close(() => { fs.rmSync(downloadsDir, { recursive: true, force: true }); resolve(); });
    server.closeAllConnections();
  }));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });

  return {
    uploads, limit,
    remaining: () => fs.readdirSync(path.join(downloadsDir, 'lyrics')),
    async post(filename, text) {
      const body = new FormData();
      body.append('lyrics', new Blob([text]), filename);
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/lyrics/upload', { method: 'POST', body });
      return { status: res.status, data: await res.json() };
    },
  };
}

test('two ordinary same-name lyric uploads in one clock tick use distinct temporary files and parse independently', async t => {
  const f = await fixture(t);
  const a = '[offset:+220]\n[00:01.20]Synthetic line A';
  const b = '[offset:-310]\n[00:03.40]Synthetic line B';
  const [one, two] = await Promise.all([f.post('測試.lrc', a), f.post('測試.lrc', b)]);
  assert.equal(f.uploads.length, 2);
  assert.equal(new Set(f.uploads).size, 2);
  for (const name of f.uploads) {
    assert.match(name, /^[A-Za-z0-9_-]{12}-測試\.lrc$/u);
    assert.equal(path.basename(name), name);
  }
  for (const [out, content, offset, time, line] of [[one, a, 220, 1200, 'Synthetic line A'], [two, b, -310, 3400, 'Synthetic line B']]) {
    assert.equal(out.status, 200);
    assert.equal(out.data.lyrics, content);
    assert.equal(out.data.lyricsType, 'lrc');
    assert.equal(out.data.offset, offset);
    assert.equal(out.data.lineCount, 1);
    assert.equal(out.data.parsedLyrics[0].time, time);
    assert.equal(out.data.parsedLyrics[0].text, line);
  }
  assert.deepEqual(f.remaining(), []);
});

test('ordinary filenames, empty-file cleanup, unsupported extension and existing limit are preserved', async t => {
  const f = await fixture(t);
  assert.equal(f.limit, 5 * 1024 * 1024);
  const normal = await f.post('normal.lrc', '[00:05.00]Synthetic normal');
  assert.equal(normal.status, 200);
  assert.equal(normal.data.lyrics, '[00:05.00]Synthetic normal');
  assert.ok(f.uploads[0].endsWith('-normal.lrc'));
  assert.deepEqual(f.remaining(), []);

  const empty = await f.post('nothing.lrc', '   ');
  assert.equal(empty.status, 400);
  assert.deepEqual(f.remaining(), []);
  const unsupported = await f.post('not-lyrics.wav', '[00:01.00]Synthetic sample');
  assert.deepEqual(unsupported, { status: 400, data: { code: 'FILE_REJECTED' } });
  assert.equal(f.uploads.length, 2, 'filter rejects before allocating a temporary filename');
  assert.deepEqual(f.remaining(), []);
});
