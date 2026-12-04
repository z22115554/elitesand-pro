'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const importSource = p => fs.readFileSync(path.join(root, p), 'utf8');
const secret = '/private/profile/fake-user/model?token=NOT_REAL';
function fixture({ preflightError, fetchError, low = false, badHash = false }) {
  const entries = [], removed = [];
  const module = { exports: {} };
  const mocked = {
    fs: { mkdirSync() {}, existsSync: () => false },
    path,
    '../utils/app-paths': { aiDataDir: '/test-only', assertAiStorageWritable() { if (preflightError) throw preflightError; } },
    '../utils/logger': { createLogger: () => ({ info: (...a) => entries.push(a), error: (...a) => entries.push(a) }) },
    './disk-space': { inspectDiskSpace: () => ({ known: true, low, freeBytes: 0 }) },
    './ai-runtime-provider': { fetchToFile: async () => { if (fetchError) throw fetchError; return { sha256: badHash ? 'mismatch' : '' }; } },
    '../utils/safe-remove': { safeRemove: p => removed.push(p) },
    '../utils/webgpu-model-error': {},
  };
  try { mocked['../utils/webgpu-model-error'] = require('../server/utils/webgpu-model-error'); }
  catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
  vm.runInNewContext(importSource('server/services/webgpu-runtime-provider.js'), { module, require: name => mocked[name] });
  return { ...module.exports, entries, removed, diag: mocked['../utils/webgpu-model-error'].webgpuModelDiagnostic };
}

test('background storage preflight rejection reaches status and safe log', async () => {
  const f = fixture({ preflightError: Object.assign(new Error(secret), { code: 'AI_STORAGE_UNAVAILABLE' }) });
  await assert.rejects(f.downloadModel(), e => e.code === 'AI_STORAGE_UNAVAILABLE');
  const state = f.getDownloadStatus();
  assert.equal(state.stage, 'error');
  assert.equal(state.active, false);
  assert.match(state.error, /元件與更新/);
  assert.match(JSON.stringify(f.entries), /storage-prepare\/WEBGPU_STORAGE_UNAVAILABLE/);
  // 日誌仍附上原始例外（logger 會遮蔽本機路徑），事後才查得到實際原因。
  assert.ok(f.entries.some(entry => entry[1] instanceof Error && entry[1].message === secret));
  assert.doesNotMatch(JSON.stringify([state, f.entries]), /fake-user|NOT_REAL/);
});

test('model download, space and integrity faults have different report codes and advice', async () => {
  const cases = [
    [{ fetchError: new Error(secret) }, 'WEBGPU_DOWNLOAD_INCOMPLETE', /網路/],
    [{ low: true }, 'WEBGPU_DISK_FULL', /清出空間/],
    [{ badHash: true }, 'WEBGPU_MODEL_INVALID', /驗證失敗/],
  ];
  for (const [options, code, reason] of cases) {
    const f = fixture(options);
    await assert.rejects(f.downloadModel(), err => { assert.equal(f.diag?.(err)?.code, code); return true; });
    const status = f.getDownloadStatus();
    assert.match(status.error, reason);
    const catalog = require('../public/js/i18n-auto');
    assert.equal(catalog[status.error]?.filter(Boolean).length, 5);
    assert.doesNotMatch(JSON.stringify([status, f.entries]), /fake-user|NOT_REAL/);
  }
});

test('cancelled model download remains a cancellation and cleans temporary files', async () => {
  const f = fixture({ fetchError: Object.assign(new Error('cancelled'), { code: 'CANCELLED' }) });
  await assert.rejects(f.downloadModel(), err => err.code === 'CANCELLED');
  assert.equal(f.getDownloadStatus().stage, 'cancelled');
  assert.equal(f.getDownloadStatus().error, null);
  assert.ok(f.removed.filter(p => p.endsWith('.download')).length >= 2);
});
