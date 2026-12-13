'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

const pmd = require('../server/services/primary-model-download');
const { classifyBundleError } = require('../server/services/mac-beta-diagnostics');

const PAYLOAD = crypto.randomBytes(256 * 1024);
const SHA = crypto.createHash('sha256').update(PAYLOAD).digest('hex');

function startServer(handler) {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => { requests.push({ url: req.url, range: req.headers.range }); handler(req, res); });
    server.listen(0, '127.0.0.1', () => resolve({ server, requests, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

function serveRange(req, res, body = PAYLOAD) {
  const match = /bytes=(\d+)-/.exec(req.headers.range || '');
  if (!match) { res.writeHead(200, { 'Content-Length': body.length }); res.end(body); return; }
  const start = Number(match[1]);
  res.writeHead(206, { 'Content-Length': body.length - start, 'Content-Range': `bytes ${start}-${body.length - 1}/${body.length}` });
  res.end(body.subarray(start));
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-pmd-'));
}

function spec(sources, overrides = {}) {
  return { filename: 'model.ckpt', size: PAYLOAD.length, sha256: SHA, sources, ...overrides };
}

test('embedded yaml is byte-identical to the pinned upstream file', () => {
  assert.equal(crypto.createHash('sha256').update(pmd.YAML_TEXT, 'utf8').digest('hex'), pmd.YAML_SHA256);
});

test('support files are written once and never overwrite existing ones', () => {
  const dir = tmpDir();
  try {
    pmd.ensureSupportFiles(dir);
    const checks = JSON.parse(fs.readFileSync(path.join(dir, pmd.DOWNLOAD_CHECKS_FILENAME), 'utf8'));
    assert.deepEqual(Object.keys(checks).sort(), [...pmd.DOWNLOAD_CHECKS_KEYS].sort());
    assert.ok(Object.values(checks).every((v) => JSON.stringify(v) === '{}'));
    fs.writeFileSync(path.join(dir, pmd.DOWNLOAD_CHECKS_FILENAME), '{"real":true}');
    pmd.ensureSupportFiles(dir);
    assert.equal(fs.readFileSync(path.join(dir, pmd.DOWNLOAD_CHECKS_FILENAME), 'utf8'), '{"real":true}');
    assert.equal(fs.readFileSync(path.join(dir, pmd.YAML_FILENAME), 'utf8'), pmd.YAML_TEXT);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('resumes from an existing partial file and follows redirects with Range intact', async () => {
  const { server, requests, base } = await startServer((req, res) => {
    if (req.url === '/redirect') { res.writeHead(302, { Location: '/file' }); res.end(); return; }
    serveRange(req, res);
  });
  const dir = tmpDir();
  try {
    fs.writeFileSync(path.join(dir, 'model.ckpt' + pmd.RESUME_SUFFIX), PAYLOAD.subarray(0, 100000));
    const result = await pmd.downloadPrimaryModelFile(dir, { file: spec([{ label: 'A', url: `${base}/redirect` }]), httpsGet: http.get });
    assert.equal(result.source, 'A');
    assert.deepEqual(requests.map((r) => r.range), ['bytes=100000-', 'bytes=100000-']);
    assert.ok(fs.readFileSync(path.join(dir, 'model.ckpt')).equals(PAYLOAD));
    assert.equal(fs.existsSync(path.join(dir, 'model.ckpt' + pmd.RESUME_SUFFIX)), false);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true });
  }
});

test('falls back to the next source when one fails, and rewrites when Range is ignored', async () => {
  const { server, base } = await startServer((req, res) => {
    if (req.url === '/broken') { res.writeHead(500); res.end(); return; }
    res.writeHead(200, { 'Content-Length': PAYLOAD.length });
    res.end(PAYLOAD);
  });
  const dir = tmpDir();
  try {
    fs.writeFileSync(path.join(dir, 'model.ckpt' + pmd.RESUME_SUFFIX), Buffer.alloc(5000, 7));
    const result = await pmd.downloadPrimaryModelFile(dir, {
      file: spec([{ label: 'Broken', url: `${base}/broken` }, { label: 'Good', url: `${base}/file` }]),
      httpsGet: http.get,
    });
    assert.equal(result.source, 'Good');
    assert.ok(fs.readFileSync(path.join(dir, 'model.ckpt')).equals(PAYLOAD));
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true });
  }
});

test('a hash mismatch never becomes the real model', async () => {
  const wrong = Buffer.alloc(PAYLOAD.length, 1);
  const { server, base } = await startServer((req, res) => serveRange(req, res, wrong));
  const dir = tmpDir();
  try {
    await assert.rejects(
      pmd.downloadPrimaryModelFile(dir, { file: spec([{ label: 'Evil', url: `${base}/file` }]), httpsGet: http.get }),
      (error) => error.code === 'ALL_SOURCES_FAILED' && error.modelFailureKind === 'integrity'
        && classifyBundleError('primary-model', error) === 'verify_failed',
    );
    assert.equal(fs.existsSync(path.join(dir, 'model.ckpt')), false);
    assert.equal(fs.existsSync(path.join(dir, 'model.ckpt' + pmd.RESUME_SUFFIX)), false);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true });
  }
});

test('cancelling keeps the partial file for the next attempt', async () => {
  const controller = new AbortController();
  const { server, base } = await startServer((req, res) => {
    res.writeHead(206, { 'Content-Length': PAYLOAD.length - 40000, 'Content-Range': `bytes 40000-${PAYLOAD.length - 1}/${PAYLOAD.length}` });
    res.write(PAYLOAD.subarray(40000, 60000), () => setTimeout(() => controller.abort(), 50));
  });
  const dir = tmpDir();
  try {
    fs.writeFileSync(path.join(dir, 'model.ckpt' + pmd.RESUME_SUFFIX), PAYLOAD.subarray(0, 40000));
    await assert.rejects(
      pmd.downloadPrimaryModelFile(dir, { file: spec([{ label: 'A', url: `${base}/file` }]), httpsGet: http.get, abortSignal: controller.signal }),
      (error) => error.code === 'CANCELLED',
    );
    assert.equal(fs.existsSync(path.join(dir, 'model.ckpt')), false);
    const kept = fs.readFileSync(path.join(dir, 'model.ckpt' + pmd.RESUME_SUFFIX));
    assert.ok(kept.length >= 40000);
    assert.ok(kept.equals(PAYLOAD.subarray(0, kept.length)));
  } finally {
    server.closeAllConnections();
    server.close();
    fs.rmSync(dir, { recursive: true });
  }
});

test('main-model diagnostic safely describes recognized outcomes without retaining exception data', () => {
  const { describePrimaryModelError, primaryModelFailureKind } = require('../server/utils/primary-model-error');
  const locales = require('../public/js/i18n-auto');
  for (const [native, kind, code] of [
    ['MODEL_HASH_MISMATCH', 'integrity', 'AI_PRIMARY_MODEL_INTEGRITY'],
    ['ENOSPC', 'space', 'AI_PRIMARY_MODEL_DISK_FULL'],
    ['EACCES', 'storage', 'AI_PRIMARY_MODEL_STORAGE'],
    ['ETIMEDOUT', 'source', 'AI_PRIMARY_MODEL_DOWNLOAD'],
  ]) {
    const err = Object.assign(new Error('private-directory/file'), { code: native });
    assert.equal(primaryModelFailureKind(err), kind);
    const out = describePrimaryModelError(Object.assign(err, { code: 'ALL_SOURCES_FAILED', modelFailureKind: kind }));
    assert.equal(out.code, code);
    assert.equal(locales[out.reason]?.filter(Boolean).length, 5);
    assert.doesNotMatch(JSON.stringify(out), /private-directory/);
  }
  assert.equal(describePrimaryModelError({ code: 'CANCELLED' }), null);
});

test('mixed model mirror failures keep the generic code and do not expose error strings', async () => {
  const wrong = Buffer.alloc(PAYLOAD.length, 3);
  const { server, base } = await startServer((req, res) => {
    if (req.url === '/bad') { serveRange(req, res, wrong); return; }
    res.writeHead(503);
    res.end();
  });
  const dir = tmpDir(), entries = [];
  try {
    await assert.rejects(pmd.downloadPrimaryModelFile(dir, {
      file: spec([{ label: 'invalid', url: `${base}/bad` }, { label: 'off', url: `${base}/off` }]),
      httpsGet: http.get, log: { warn: (...a) => entries.push(a) },
    }), err => {
      assert.equal(err.code, 'ALL_SOURCES_FAILED');
      assert.equal(err.modelFailureKind, null);
      assert.doesNotMatch(err.message, /HTTP|127\.0\.0\.1/);
      // 其中一個來源驗證失敗，Mac 內測診斷仍要記成驗證失敗，而不是下載失敗。
      assert.equal(classifyBundleError('primary-model', err), 'verify_failed');
      return true;
    });
    // 伺服器日誌保留每個來源的實際原因（例如 HTTP 狀態），logger 會遮蔽本機路徑。
    assert.match(JSON.stringify(entries), /503/);
    assert.equal(fs.existsSync(path.join(dir, 'model.ckpt')), false);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true });
  }
});

test('cancelling during checksum stops the read and keeps the download for verification on retry', async (t) => {
  const dir = tmpDir();
  const finalPath = path.join(dir, 'model.ckpt');
  const partPath = finalPath + pmd.RESUME_SUFFIX;
  const file = spec([{ label: 'A', url: 'http://127.0.0.1:9/not-needed' }]);
  const controller = new AbortController();
  let bytesRead = 0;
  let requests = 0;
  let verificationStarted = false;
  const createReadStream = fs.createReadStream;
  t.mock.method(fs, 'createReadStream', (filename, options) => {
    const stream = createReadStream(filename, options);
    if (filename === partPath) {
      stream.on('data', (chunk) => { bytesRead += chunk.length; });
      stream.once('data', () => controller.abort());
    }
    return stream;
  });
  const httpsGet = () => { requests += 1; throw new Error('the complete local copy should not be downloaded again'); };
  try {
    fs.writeFileSync(partPath, PAYLOAD);
    await assert.rejects(pmd.downloadPrimaryModelFile(dir, {
      file, httpsGet, abortSignal: controller.signal,
      onProgress(progress) { if (progress.step === 'model-verify') verificationStarted = true; },
    }), { code: 'CANCELLED' });
    assert.equal(verificationStarted, true);
    assert.ok(bytesRead > 0 && bytesRead < PAYLOAD.length, 'verification must stop reading after cancellation');
    assert.equal(fs.existsSync(finalPath), false);
    assert.deepEqual(fs.readFileSync(partPath), PAYLOAD);

    t.mock.restoreAll();
    assert.deepEqual(await pmd.downloadPrimaryModelFile(dir, { file, httpsGet }), { source: 'A' });
    assert.equal(requests, 0);
    assert.deepEqual(fs.readFileSync(finalPath), PAYLOAD);
    assert.equal(fs.existsSync(partPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
