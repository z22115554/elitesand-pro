'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'separation-audio-repair-'));
for (const key of ['DATA', 'DOWNLOADS', 'LOGS']) process.env[`ELITESAND_${key}_DIR`] = path.join(root, key);
const bundle = require('../server/services/ai-separation-bundle');
const ffmpeg = require('../server/services/ffmpeg-provider');
const runtime = require('../server/services/ai-runtime-provider');
const webgpu = require('../server/services/webgpu-runtime-provider');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

function fixture(t, { source = 'downloaded', initiallyMissing = false } = {}) {
  bundle._resetForTests();
  bundle._setPlatformForTests('win32', 'x64');
  t.after(() => { bundle._resetForTests(); bundle._setPlatformForTests(); });
  const dir = fs.mkdtempSync(path.join(root, 'pair-'));
  const p = { ffmpeg: path.join(dir, 'ffmpeg'), ffprobe: path.join(dir, 'ffprobe'), source };
  const stub = (file, exit) => fs.writeFileSync(file, `#!/bin/sh\necho untrusted-test-tool-output\nexit ${exit}\n`, { mode: 0o755 });
  stub(p.ffmpeg, 0); stub(p.ffprobe, 23);
  let current = initiallyMissing ? null : p;
  t.mock.method(ffmpeg, 'resolveFfmpegPaths', () => current);
  t.mock.method(runtime, 'isAvailable', () => true);
  t.mock.method(runtime, 'isModelAvailable', () => true);
  t.mock.method(webgpu, 'isAvailable', () => false);
  const extras = [];
  for (const [obj, key] of [[runtime, 'downloadRuntime'], [runtime, 'downloadPrimaryModel'], [webgpu, 'downloadModel'], [runtime, 'installPracticePitchModel'], [runtime, 'cleanInterruptedRuntime']]) {
    t.mock.method(obj, key, () => { extras.push(key); throw Error('unexpected ' + key); });
  }
  const repair = () => { stub(p.ffprobe, 0); current = p; };
  const download = t.mock.method(ffmpeg, 'downloadFfmpeg', async () => { repair(); });
  return { download, repair, extras, p };
}

test('repair a damaged app copy instead of treating files as verified; no model/setup work', { skip: process.platform === 'win32' }, async t => {
  const f = fixture(t);
  assert.equal(bundle.getStatus().available, true, 'status polling uses file discovery');
  const results = await Promise.all([bundle.downloadBundle({ installFfmpeg: true }), bundle.downloadBundle({ installFfmpeg: true })]);
  assert.deepEqual(results, [{ ok: true, alreadyAvailable: false }, { ok: true, alreadyAvailable: false }]);
  assert.equal(f.download.mock.callCount(), 1);
  assert.deepEqual(f.extras, []);
  assert.equal(bundle.getStatus().phase, 'done');
  assert.equal(bundle.getStatus().stage, 'ffmpeg-repaired');
  assert.equal(bundle.getStatus().active, false);
  const finishedAt = bundle.getStatus().updatedAt;
  assert.deepEqual(await bundle.downloadBundle({ installFfmpeg: true }), { ok: true, alreadyAvailable: true });
  assert.equal(bundle.getStatus().updatedAt, finishedAt, 'a healthy repeat is not a new completion notice');
  assert.equal(f.download.mock.callCount(), 1);
});

test('a custom unusable pair is diagnosed without downloading a copy that cannot override it', { skip: process.platform === 'win32' }, async t => {
  const f = fixture(t, { source: 'config' });
  await assert.rejects(bundle.downloadBundle({ installFfmpeg: true }), error => error.code === 'FFMPEG_CONFIG_UNAVAILABLE'
    && !error.message.includes(f.p.ffprobe) && !error.message.includes('untrusted-test-tool-output'));
  assert.equal(f.download.mock.callCount(), 0);
  assert.deepEqual(f.extras, []);
  assert.equal(bundle.isInstalling(), false);
  f.repair();
  assert.deepEqual(await bundle.downloadBundle({ installFfmpeg: true }), { ok: true, alreadyAvailable: true });
});

test('models present and tools absent bypass the AI storage preflight but finish the explicit audio repair', { skip: process.platform === 'win32' }, async t => {
  const f = fixture(t, { initiallyMissing: true });
  assert.equal(bundle.getStatus().available, false);
  assert.deepEqual(await bundle.downloadBundle({ installFfmpeg: true }), { ok: true, alreadyAvailable: false });
  assert.equal(f.download.mock.callCount(), 1);
  assert.deepEqual(f.extras, []);
});

test('an audio repair is not confirmed if the selected pair still cannot run', { skip: process.platform === 'win32' }, async t => {
  const f = fixture(t);
  t.mock.method(ffmpeg, 'downloadFfmpeg', async () => {});
  await assert.rejects(bundle.downloadBundle({ installFfmpeg: true }), error => error.code === 'FFMPEG_MISSING');
  assert.deepEqual(f.extras, []);
  assert.equal(bundle.getStatus().stage, 'error');
});

test('first installation retains the AI storage limit, while a Mac audio-only repair does not require model space', { skip: process.platform === 'win32' }, async t => {
  const f = fixture(t, { initiallyMissing: true });
  bundle._setPlatformForTests('darwin', 'arm64', '24.0.0');
  t.mock.method(fs, 'statfsSync', () => ({ bavail: 200000, bsize: 4096 }));
  assert.equal(bundle.getStatus().diskLow, false);
  assert.deepEqual(await bundle.downloadBundle({ installFfmpeg: true }), { ok: true, alreadyAvailable: false });
  t.mock.method(runtime, 'isModelAvailable', () => false);
  t.mock.method(runtime, 'cleanInterruptedRuntime', () => {});
  assert.equal(bundle.getStatus().diskLow, true);
  await assert.rejects(bundle.downloadBundle({ installFfmpeg: true }), { code: 'DISK_FULL' });
  assert.equal(f.download.mock.callCount(), 1);
  assert.deepEqual(f.extras, []);
});

test('all five panel languages explain audio-only repair and show the custom-tool remedy', () => {
  const I18n = require('../public/js/i18n');
  for (const lang of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    assert.match(I18n.catalogs[lang]['aiInstall.ffmpegRepairOnly'], /FFmpeg.*FFprobe/, lang);
    assert.match(I18n.catalogs[lang]['aiInstall.ffmpegConfigUnavailable'], /FFmpeg.*FFprobe.*config\.js/, lang);
  }
});

test('audio-only setup shows the repair summary and does not fetch an AI drive estimate', async () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, '../public/js/ai-separation-client.js'), 'utf8');
  const ids = ['modal', 'title', 'summary', 'confirm', 'cancel', 'progress', 'stage', 'percent', 'storage'];
  const makeElement = () => ({ hidden: true, setAttribute() {}, focus() {} });
  const nodes = Object.fromEntries(ids.map(id => [id, makeElement()]));
  const get = id => nodes[id.replace(/^#?ai-separation-install-/, '')] || null;
  nodes.modal.querySelector = get;
  nodes.progress.querySelector = () => ({ style: { setProperty() {} } });
  const requests = [], window = { addEventListener() {}, I18n: { t: key => key } };
  const status = { available: false, active: false, supported: true, platform: 'win32',
    components: { python: true, primaryModel: true, ffmpeg: false } };
  vm.runInNewContext(source, {
    window, document: { getElementById: get }, SocketClient: { on() {} },
    localStorage: { getItem: () => null, removeItem() {} },
    clearTimeout, AbortSignal,
    fetch: async url => {
      requests.push(url);
      return { ok: true, json: async () => ({ ...status }) };
    },
  });
  const opened = window.AiSeparation.ensureReady();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.modal.hidden, false);
  assert.equal(nodes.summary.textContent, 'aiInstall.ffmpegRepairOnly');
  assert.equal(nodes.confirm.textContent, 'guide.ffmpegDownload');
  assert.ok(!requests.some(url => url.startsWith('/api/ai-storage/')));
  await nodes.cancel.onclick();
  assert.equal(await opened, false);
});
