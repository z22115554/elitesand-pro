'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const sense = require('../server/services/sense-voice-installer');
const provider = require('../server/services/align-runtime-provider');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'align-pack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'zipformer'), 'keep');
  return root;
}

async function fetchFileImpl(url, file, { maxBytes, onProgress }) {
  fs.writeFileSync(file, '');
  fs.truncateSync(file, maxBytes);
  onProgress({ downloadedBytes: maxBytes });
  return { sha256: url.endsWith('.onnx')
    ? 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51'
    : 'aa87f86064c3730d799ddf7af3c04659151102cba548bce325cf06ba4da4e6a8' };
}
const inspect = () => ({ low: false });

test('a bad vocabulary never publishes a partial pair, retry and repeated installs preserve Chinese', async t => {
  const root = fixture(t);
  await assert.rejects(sense.install(root, { inspect, fetchFileImpl: async (...args) => {
    const result = await fetchFileImpl(...args);
    return args[0].endsWith('.onnx') ? result : { sha256: 'invalid' };
  } }), /SHA-256/);
  assert.equal(sense.installed(root), null);
  assert.deepEqual(fs.readdirSync(root), ['zipformer']);
  const events = [];
  await sense.install(root, { inspect, fetchFileImpl, onProgress: p => events.push(p.downloadedBytes) });
  assert.deepEqual(events, [239233841, sense.bytes]);
  assert.ok(sense.installed(root).bpe);
  await sense.install(root, { fetchFileImpl: assert.fail });
  assert.equal(fs.readFileSync(path.join(root, 'zipformer'), 'utf8'), 'keep');
});

test('low disk space and cancellation leave no model or staging files', async t => {
  const root = fixture(t);
  await assert.rejects(sense.install(root, { inspect: () => ({ low: true }), fetchFileImpl: assert.fail }), { code: 'DISK_FULL' });
  await assert.rejects(sense.install(root, { inspect, abortSignal: AbortSignal.abort(), fetchFileImpl: assert.fail }), { name: 'AbortError' });
  assert.deepEqual(fs.readdirSync(root), ['zipformer']);
});

test('simultaneous requests share a pack, failures release the guard and redact paths', async () => {
  const runtime = async () => {};
  let calls = 0;
  const args = { runtime, installSense: async () => { calls++; throw Error('/private/file'); } };
  const job = provider.installPack(args);
  assert.equal(job, provider.installPack(args));
  await assert.rejects(job, /private/);
  assert.equal(calls, 1);
  assert.equal(provider.isInstalling(), false);
  assert.equal(provider.getDownloadStatus().error, 'SenseVoice');
  await provider.installPack({ runtime, installSense: async () => {} });
  assert.equal(provider.getDownloadStatus().stage, 'done');
});
