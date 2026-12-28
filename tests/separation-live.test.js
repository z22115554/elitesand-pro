'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

test('分離的預載、串流核對、取消和直播排程回歸', t => {
  const candidates = [process.env.ELITESAND_TEST_PYTHON, 'python3', 'python'].filter(Boolean);
  const python = candidates.find(cmd => spawnSync(cmd, ['--version'], { timeout: 3000 }).status === 0);
  if (!python) return t.skip('本機沒有 Python');
  const script = path.join(__dirname, 'kim_stream_test.py');
  const result = spawnSync(python, ['-I', '-B', script], { encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});

function fixture({ platform = 'win32', available = true, active = false, cuda = true, busy = false, drop = false } = {}) {
  const filename = path.resolve(__dirname, '../server/services/ai-separation.js');
  const calls = [];
  let checks = 0;
  const app = { exports: {} };
  const mock = {
    '../utils/logger': { createLogger: () => ({}) },
    '../utils/app-paths': { projectRoot: __dirname },
    './ffmpeg-provider': { withFfmpegOnPath: env => ({ ...env, PATH: 'current' }) },
    './ai-runtime-provider': { PYTHON_EXE: 'test' },
    './ai-separation-bundle': { getStatus: () => ({ available: available && (!drop || ++checks === 1), active }) },
    './ai-separation-jobs': { getActiveJobs: () => busy ? [{}] : [] },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    process: { platform, env: {} }, module: app, require: key => mock[key] || require(key),
    setTimeout, clearTimeout, console,
  }, { filename });
  const api = app.exports;
  api.supervisor.proc = {
    exitCode: null, killed: false,
    stdin: { write(line) {
      const request = JSON.parse(line);
      calls.push(request);
      const { id, method } = request;
      const result = method === 'probe' ? { cudaAvailable: cuda } : { prepared: true };
      const pending = api.supervisor.pendingRequests.get(id);
      clearTimeout(pending.timeoutHandle);
      api.supervisor.pendingRequests.delete(id);
      pending.resolve(result);
    } },
  };
  return { api, calls };
}

test('只為 Windows CUDA 且已就緒、沒有工作的引擎預載，命令不含曲目資料', async () => {
  for (const params of [{ platform: 'darwin' }, { platform: 'linux' }, { available: false },
    { active: true }, { drop: true }, { cuda: false }, { busy: true }]) {
    const { api, calls } = fixture(params);
    assert.equal(await api.prepareForImport(), false);
    assert.equal(calls.some(item => item.method === 'prepare'), false);
  }
  const { api, calls } = fixture();
  assert.equal(await api.prepareForImport(), true);
  assert.deepEqual(calls.map(q => q.method), ['probe', 'prepare']);
  assert.deepEqual(calls[0].params, { forImport: true });
  assert.equal(calls[0].workerPath, 'current');
  assert.equal(calls[1].workerPath, 'current');
  assert.deepEqual(calls[1].params, {});
  api.supervisor.proc = null;
  assert.equal(await api.prepareForImport(), false);
  assert.equal(calls.length, 2);
});

test('並行編碼的日誌只列剩餘等待，舊版日誌保持原有格式', () => {
  const { formatSeparationTiming } = require('../server/services/separation-timing');
  const timing = { inferenceS: 10, writeS: 0.75, verifiedOverlap: true };
  const line = formatSeparationTiming({ timing, attemptMs: 12000 });
  assert.match(line, /總計 12\.0s.*推論 10\.0s.*寫出檔案（並行後剩餘） 0\.8s/);
  assert.match(formatSeparationTiming({ timing: { writeS: 3 } }), /寫出檔案 3\.0s/);
  timing.cudaAllocatedMiB = 1015.2;
  timing.cudaReservedMiB = 1266;
  assert.match(formatSeparationTiming({ timing, attemptMs: 12000 }),
    /總計 12\.0s.*使用 1015 MiB、保留 1266 MiB/);
});

test('只有 Windows 已確認匯入及分離派工的探測才傳入工具路徑和沿用提示', async () => {
  for (const platform of ['win32', 'darwin', 'linux']) {
    const { api, calls } = fixture({ platform });
    await api.supervisor.probe();
    await api.supervisor.probe({ forJob: true });
    assert.deepEqual(calls[0].params, {});
    assert.equal(calls[0].workerPath, undefined);
    assert.deepEqual(calls[1].params, platform === 'win32' ? { forJob: true } : {});
    assert.equal(calls[1].workerPath, platform === 'win32' ? 'current' : undefined);
    await api.supervisor.probe({ forImport: true });
    assert.deepEqual(calls[2].params, platform === 'win32' ? { forImport: true } : {});
    assert.equal(calls[2].workerPath, platform === 'win32' ? 'current' : undefined);
  }
});

test('分批載入時只在本機診斷附上權重與顯存緩衝用量', () => {
  const { formatSeparationTiming } = require('../server/services/separation-timing');
  const timing = { writeS: 1, stagedWeightsMiB: 384.3 };
  assert.doesNotMatch(formatSeparationTiming({ timing }), /分批/);
  assert.match(formatSeparationTiming({ timing: { ...timing, stagingBufferMiB: 17.2 } }),
    /分批載入 權重 384 MiB、顯存緩衝 17 MiB/);
});

test('CPU 的線性層並行數只記錄有效值，未使用時不顯示', () => {
  const { formatSeparationTiming } = require('../server/services/separation-timing');
  const line = n => formatSeparationTiming({ timing: { inferenceS: 7, cpuLinearThreads: n } });
  assert.match(line(2), /CPU 線性層 2 執行緒/);
  for (const bad of [null, 0, 4.2, 999, '1']) assert.doesNotMatch(line(bad), /執行緒/);
});

test('只查面板狀態不預載，首次匯入仍能重用已完成的能力探測', async () => {
  const { api, calls } = fixture();
  assert.equal(await api.getCachedCudaAvailable(), true);
  assert.deepEqual(calls.map(x => x.params), [{}]);
  assert.equal(await api.prepareForImport(), true);
  assert.deepEqual(calls.map(x => x.method), ['probe', 'prepare']);
  assert.equal(calls[1].workerPath, 'current');
  const busy = fixture({ busy: true });
  assert.equal(await busy.api.prepareForImport(), false);
  assert.equal(busy.calls.length, 0);
});
