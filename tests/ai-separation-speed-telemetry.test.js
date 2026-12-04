'use strict';
// N 卡／CPU 分離成功時，要帶著「處理速度」與「音訊長度」去記使用統計；以前只有 WebGPU 那條路有。
// 這裡把分離協調器放進沙盒，用假的 Python／WebGPU 事件走完整條路，檢查交給統計模組的內容。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const fields = require('../server/services/telemetry-fields');
const { readAudioSeconds } = require('../server/services/webgpu-audio-admission');

function fixture({ cuda = false, webgpu = true, audioSeconds = 240, readable = true, platform = 'win32' } = {}) {
  const filename = path.resolve(__dirname, '../server/services/ai-separation-jobs.js');
  const clock = { now: 1_000_000 };
  const python = [], recorded = [], probed = [], timers = [];
  const emitter = new EventEmitter(), webgpuEvents = new EventEmitter();
  class FakeDate extends Date { static now() { return clock.now; } }
  const sandbox = {
    module: { exports: {} }, process: { env: {}, platform }, Date: FakeDate,
    setTimeout(fn, ms) { timers.push({ fn, ms }); return { unref() {} }; }, clearTimeout() {},
    require(name) {
      if (name === 'path') return path;
      if (name === './ai-separation') return { supervisor: { emitter, probe: async () => ({ cudaAvailable: cuda }),
        separate: (params) => { python.push(params); return 'python-' + python.length; }, cancel() {} } };
      if (name === './webgpu-separation-jobs') return { events: webgpuEvents, isEngineAvailable: () => true,
        startJobForTrack() {}, cancelJob() {} };
      if (name === './webgpu-audio-admission') return {
        inspectWebgpuAudio: async () => ({ ok: true, audioSeconds }),
        readAudioSeconds: async (inputPath) => { probed.push(inputPath); return readable ? audioSeconds : undefined; },
      };
      if (name === './webgpu-runtime-provider') return { isAvailable: () => webgpu };
      if (name === './library-store') return { getLibrary: () => [], getLibrarySummary: () => [] };
      if (name === './usage-telemetry') return { recordAiSeparation(info) { recorded.push(info); } };
      if (name === './section-analysis-jobs') return { isGpuBusy: () => false };
      if (name === './mac-beta-diagnostics') return { collecting: () => false, milestone() {}, separation() {} };
      if (name === '../utils/logger') return { createLogger: () => ({ info() {}, warn() {} }) };
      if (name === '../utils/socket-broadcast') return { emitToControlClients() {} };
      throw Error('unexpected require ' + name);
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  const jobs = sandbox.module.exports;
  jobs.wireDependencies({ io: { emit() {} }, playState: { playlist: [] }, persistState() {}, broadcastState() {}, updateLibraryMeta() {} });
  return { jobs, python, recorded, probed, timers, emitter, webgpuEvents, clock };
}
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const pythonDone = (f, n = f.python.length) => f.emitter.emit('result', { id: 'python-' + n, result: { vocal: 'v.wav', instrumental: 'i.wav' } });

test('N 卡成功：讀一次音長，速度＝音長 ÷ 這次花的時間', async () => {
  const f = fixture({ cuda: true, audioSeconds: 240 });
  await f.jobs.startJobForTrack('t1', { inputPath: 'song.m4a' });
  assert.equal(f.python.length, 1);
  assert.equal(f.python[0].forceCpu, false);
  f.clock.now += 12_000; // 4 分鐘的歌 12 秒做完 → 20 倍速
  pythonDone(f);
  assert.equal(f.recorded.length, 0, '讀音長是非同步的，記錄晚一拍');
  await settle();
  assert.equal(f.recorded.length, 1);
  const info = f.recorded[0];
  assert.deepEqual(f.probed, ['song.m4a']);
  assert.equal(info.backend, 'cuda');
  assert.equal(info.ok, true);
  assert.equal(info.audioSeconds, 240);
  assert.equal(info.realtimeFactor, 20);
  assert.equal(fields.speedBucket(info.realtimeFactor), 'ge10x');
});

test('WebGPU 失敗後退回 CPU：沿用 WebGPU 量到的音長，不再讀檔；時間只算 CPU 這一次', async () => {
  const f = fixture({ cuda: false, audioSeconds: 200 });
  const id = await f.jobs.startJobForTrack('t2', { inputPath: 'song.m4a' });
  assert.equal(f.python.length, 0);
  f.clock.now += 90_000; // WebGPU 卡了 90 秒才失敗，這段不該算進 CPU 的速度
  f.webgpuEvents.emit('error', { jobId: id, code: 'unsupported_gpu', audioSeconds: 200 });
  assert.equal(f.python.length, 1);
  assert.equal(f.python[0].forceCpu, true);
  f.clock.now += 400_000; // 200 秒的歌 CPU 跑了 400 秒 → 0.5 倍速
  pythonDone(f);
  await settle();
  assert.equal(f.recorded.length, 1);
  const info = f.recorded[0];
  assert.deepEqual(f.probed, []);
  assert.equal(info.backend, 'cpu');
  assert.equal(info.fellBackToCpu, true);
  assert.equal(info.realtimeFactor, 0.5);
  assert.equal(fields.speedBucket(info.realtimeFactor), '0.3-1x');
});

test('讀不到音長：照舊記一次成敗與後端，但不帶速度', async () => {
  const f = fixture({ cuda: true, readable: false });
  await f.jobs.startJobForTrack('t3', { inputPath: 'broken.m4a' });
  f.clock.now += 5000;
  pythonDone(f);
  await settle();
  assert.equal(f.recorded.length, 1);
  assert.equal(f.recorded[0].backend, 'cuda');
  assert.equal(f.recorded[0].realtimeFactor, undefined);
  assert.equal(f.recorded[0].audioSeconds, undefined);
});

test('WebGPU 成功：照它自己回報的倍速，立刻記、不讀檔', async () => {
  const f = fixture({ cuda: false });
  const id = await f.jobs.startJobForTrack('t4', { inputPath: 'song.m4a' });
  f.webgpuEvents.emit('result', { jobId: id, gpuVendor: 'amd', peakBufferMb: 3000, realtimeFactor: 4.2, audioSeconds: 240 });
  assert.equal(f.recorded.length, 1);
  assert.equal(f.recorded[0].backend, 'webgpu');
  assert.equal(f.recorded[0].realtimeFactor, 4.2);
  assert.deepEqual(f.probed, []);
});

test('讀音長的工具：讀不到的檔案回 undefined，不丟例外', async () => {
  assert.equal(await readAudioSeconds(path.join(__dirname, 'no-such-file.m4a')), undefined);
});

test('白名單：三種後端各六個速度區間都在，舊的四個不帶後端的欄位也還在', () => {
  for (const backend of ['cuda', 'webgpu', 'cpu']) {
    for (const bucket of ['lt0.1x', '0.1-0.3x', '0.3-1x', '1-3x', '3-10x', 'ge10x']) {
      assert.ok(fields.isAllowedKey(`ai.rtf.${backend}.${bucket}`), `${backend}.${bucket}`);
    }
  }
  for (const bucket of ['lt0.1x', '0.1-0.3x', '0.3-1x', 'ge1x']) assert.ok(fields.isAllowedKey(`ai.rtf.${bucket}`), bucket);
  assert.ok(!fields.isAllowedKey('ai.rtf.mps.ge10x'));
});
