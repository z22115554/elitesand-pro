'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

const file = require.resolve('../server/services/auto-sync');
const source = fs.readFileSync(file, 'utf8');

function decoder(concat = (chunks) => Buffer.concat(chunks)) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  let killed = 0;
  child.kill = () => { killed++; };
  const mod = { exports: {} };
  let joined;
  vm.runInNewContext(source, {
    module: mod, Float32Array, Uint8Array, setTimeout, clearTimeout,
    Buffer: { concat(chunks) { joined = concat(chunks); return joined; } },
    require(name) {
      if (name === 'child_process') return { spawn: () => child };
      if (name === '../utils/owned-process') return { spawn: () => child, waitForTermination: () => Promise.resolve() };
      if (name === './ffmpeg-provider') return { getFfmpegPath: () => 'fixture-ffmpeg' };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return {
    decode: (opts) => mod.exports.decodeMono('fixture.wav', opts),
    data: (...chunks) => chunks.forEach((part) => child.stdout.emit('data', part)),
    close: (code) => child.emit('close', code),
    error: (err) => child.emit('error', err),
    get joined() { return joined; },
    get killed() { return killed; },
  };
}

function pcm() {
  return Buffer.from(Float32Array.of(-0.5, 0, 0.25, 1).buffer);
}

test('自動對時直接使用已對齊且不共享的完整 PCM 緩衝', async () => {
  const original = pcm();
  const fixture = decoder((chunks) => {
    const exact = Buffer.alloc(16);
    Buffer.concat(chunks).copy(exact);
    return exact;
  });
  const result = fixture.decode();
  fixture.data(original.subarray(0, 3), original.subarray(3, 10), original.subarray(10));
  fixture.close(0);
  const mono = await result;
  assert.deepEqual([...mono], [-0.5, 0, 0.25, 1]);
  assert.equal(mono.buffer, fixture.joined.buffer);
  assert.equal(mono.byteLength, 16);
  assert.notEqual(mono.buffer, original.buffer);
});

test('共用或不對齊的 PCM 緩衝仍複製，只讀完整樣本', async () => {
  for (const offset of [0, 1, 8]) {
    const fixture = decoder((parts) => {
      const target = Buffer.alloc(40).subarray(offset, offset + 17);
      Buffer.concat(parts).copy(target);
      return target;
    });
    const result = fixture.decode();
    fixture.data(pcm(), Buffer.from([42]));
    fixture.close(0);
    const mono = await result;
    assert.deepEqual([...mono], [-0.5, 0, 0.25, 1]);
    assert.notEqual(mono.buffer, fixture.joined.buffer);
    assert.equal(mono.buffer.byteLength, mono.byteLength);
  }
  const fixture = decoder();
  const result = fixture.decode();
  fixture.close(0);
  assert.equal((await result).length, 0);
});

test('FFmpeg 啟動失敗、非零退出及逾時不回傳部分 PCM', async () => {
  const thrown = decoder();
  const startup = assert.rejects(thrown.decode(), { code: 'ENOENT' });
  thrown.error(Object.assign(new Error('missing ffmpeg'), { code: 'ENOENT' }));
  thrown.close(0);
  await startup;

  const rejected = decoder();
  const exit = assert.rejects(rejected.decode(), { message: 'DECODE_FAILED' });
  rejected.data(pcm());
  rejected.close(1);
  await exit;

  const stalled = decoder();
  const timeout = assert.rejects(stalled.decode({ timeoutMs: 5 }), { message: 'DECODE_TIMEOUT' });
  stalled.data(pcm());
  await Promise.all([timeout, new Promise((resolve) => setTimeout(resolve, 10))]);
  stalled.close(0);
  assert.equal(stalled.killed, 1);
});


// The shared FFmpeg lock is not itself the child-process owner. Exercise the
// actual queue and shutdown methods with the actual owned manager and fake
// pipes so no FFmpeg, taskkill, or OS process-group operation is performed.
function shutdownDecoder(platform) {
  const { createOwnedProcessManager } = require('../server/utils/owned-process');
  const processor = fs.readFileSync(require.resolve('../server/services/audio-processor'), 'utf8');
  const cut = (a, b) => {
    const start = processor.indexOf(a), end = processor.indexOf(b, start + 1);
    assert.ok(start >= 0 && end > start);
    return processor.slice(start, end);
  };
  const children = [], stops = [], directStops = [];
  let finishTermination;
  const spawn = (file, args, options) => {
    const child = Object.assign(new EventEmitter(), {
      pid: 880001 + children.length, stdout: new EventEmitter(), stderr: new EventEmitter(),
      kill() { directStops.push(child.pid); },
    });
    children.push({ child, file, args: [...args], options });
    return child;
  };
  const manager = createOwnedProcessManager({
    platform, environment: { SystemRoot: 'C:\\Fixture' }, spawnImpl: spawn,
    killImpl(pid, signal) { stops.push({ pid, signal }); },
    execFileImpl(file, args, options, callback) {
      stops.push({ file, args, options });
      finishTermination = () => callback(null);
    },
  });
  const mod = { exports: {} };
  vm.runInNewContext(source, {
    module: mod, Float32Array, Uint8Array, Buffer, setTimeout, clearTimeout,
    require(name) {
      if (name === 'child_process') return { spawn };
      if (name === '../utils/owned-process') return manager;
      if (name === './ffmpeg-provider') return { getFfmpegPath: () => 'fixture-ffmpeg' };
      throw new Error('Unexpected dependency: ' + name);
    },
  });
  const AudioProcessor = vm.runInNewContext(
    'let ffmpegTail = Promise.resolve();\n' +
    cut('function withFfmpegLock(job)', '\nfunction cleanupOwnedTemporaryDownload') +
    '\nclass AudioProcessor {\n' +
    cut('  static runFfmpegQueued(job)', '\n  /** 排進共用 ffmpeg') +
    cut('  static async shutdownImports()', '\n  // 不再只在信心低時') +
    '\n}; AudioProcessor',
    { requestControllers: new Map(), shutdownProcesses: manager.shutdown, log: { warn() {} } },
  );
  function decode(file, timeoutMs = 1000) {
    return AudioProcessor.runFfmpegQueued(() => mod.exports.decodeMono(file, { timeoutMs }));
  }
  function close(index, code = 0, data = pcm()) {
    const child = children[index].child;
    if (data) child.stdout.emit('data', data);
    child.emit('close', code);
  }
  return {
    AudioProcessor, manager, children, stops, directStops, decode, close,
    finishTermination: () => finishTermination?.(),
  };
}

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));
const outcome = (promise) => promise.then(
  (samples) => ({ samples: [...samples] }),
  (err) => ({ message: err.message, code: err.code || null }),
);

for (const platform of ['win32', 'linux']) {
  test('自動對時關閉時停止 owned 解碼，排隊工作不再啟動 (' + platform + ')', async () => {
    const f = shutdownDecoder(platform);
    const first = outcome(f.decode('fixture-A.wav'));
    await nextTurn();
    assert.equal(f.children.length, 1);
    const ownedBefore = f.manager.activeCount();
    const second = outcome(f.decode('fixture-B.wav'));
    const closing = f.AudioProcessor.shutdownImports();
    await nextTurn();
    const stopCount = f.stops.length;
    // A child that closes cleanly after a managed stop may still have sent only
    // a fragment. The manager receipt on Windows can arrive after the close.
    let finished = false;
    void first.then(() => { finished = true; });
    f.close(0);
    await nextTurn();
    const wasPending = !finished;
    f.finishTermination();
    await closing;
    const result = await first;
    await nextTurn();
    const after = f.children.length;
    // Also drain a wrongly admitted baseline child so a failing fixture leaves
    // no pending timer or promise. All checks below observe the pre-drain count.
    if (after === 2) f.close(1);
    const queued = await second;
    assert.equal(ownedBefore, 1, 'active automatic-sync decoder belongs to shutdown');
    assert.equal(stopCount, 1, 'only the existing owner is stopped');
    assert.equal(after, 1, 'the queued decoder must not start during shutdown');
    assert.equal(result.message, 'DECODE_FAILED');
    assert.equal(queued.code, 'IMPORT_CANCELLED');
    if (platform === 'win32') assert.equal(wasPending, true, 'wait for the manager receipt even after close(0)');
    assert.equal(f.manager.activeCount(), 0);
    assert.equal(f.directStops.length, 0);
  });

  test('自動對時正常解碼、錯誤與重試維持原本佇列、參數及回傳 (' + platform + ')', async () => {
    const f = shutdownDecoder(platform);
    const good = f.decode('fixture-normal.wav');
    await nextTurn(); f.close(0);
    assert.deepEqual([...await good], [-0.5, 0, 0.25, 1]);
    assert.deepEqual(f.children[0].args, [
      '-v', 'error', '-nostdin', '-i', 'fixture-normal.wav', '-t', '900',
      '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1',
    ]);
    assert.equal(f.children[0].options.windowsHide, true);
    const opening = outcome(f.decode('fixture-error.wav'));
    await nextTurn();
    f.children[1].child.emit('error', Object.assign(new Error('missing ffmpeg'), { code: 'ENOENT' }));
    f.close(1, 0, null);
    assert.equal((await opening).code, 'ENOENT');
    const bad = outcome(f.decode('fixture-bad.wav'));
    await nextTurn(); f.close(2, 1);
    assert.equal((await bad).message, 'DECODE_FAILED');
    const retry = f.decode('fixture-retry.wav');
    await nextTurn(); f.close(3);
    assert.deepEqual([...await retry], [-0.5, 0, 0.25, 1]);
    const late = outcome(f.decode('fixture-timeout.wav', 5));
    await nextTurn();
    const [timeout] = await Promise.all([late, new Promise(resolve => setTimeout(resolve, 15))]);
    assert.equal(timeout.message, 'DECODE_TIMEOUT');
    f.close(4);
    assert.equal(f.directStops.length, 1, 'the existing direct timeout is unchanged');
    assert.equal(f.stops.length, 0);
    assert.equal(f.manager.activeCount(), 0);
  });
}
