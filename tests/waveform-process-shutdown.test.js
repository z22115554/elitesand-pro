'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createOwnedProcessManager } = require('../server/utils/owned-process');

function waveformProcessFixture(platform = 'linux', { hasAudio = true, ownedExitCode = null, ownedStopFails = false } = {}) {
  const waveform = fs.readFileSync(path.join(__dirname, '../server/services/waveform-peaks.js'), 'utf8');
  const audio = fs.readFileSync(path.join(__dirname, '../server/services/audio-processor.js'), 'utf8');
  const spawned = [], targets = [], directStops = [], warnings = [];
  const timers = new Map(), cache = new Map();
  function spawn(_file, args, options) {
    const child = Object.assign(new EventEmitter(), {
      pid: process.pid + 10000 + spawned.length, stdout: new EventEmitter(), args, options,
      kill() { directStops.push(child.pid); child.emit('close', null); },
    });
    spawned.push(child);
    return child;
  }
  function finishOwned(pid) {
    const child = spawned.find(item => item.pid === pid);
    assert.ok(child, 'only a child created by this fixture may be stopped');
    targets.push(pid);
    queueMicrotask(() => child.emit('close', ownedExitCode));
  }
  const manager = createOwnedProcessManager({
    platform, spawnImpl: spawn,
    killImpl(pid) {
      finishOwned(-pid);
      if (ownedStopFails) throw Object.assign(new Error('synthetic stop failure'), { code: 'EPERM' });
    },
    execFileImpl(_file, args, _options, callback) {
      finishOwned(Number(args[1]));
      // Deliver the simulated close before the stop callback, even on failure.
      queueMicrotask(() => callback(ownedStopFails
        ? Object.assign(new Error('synthetic stop failure'), { code: 'EPERM' }) : null));
    },
  });
  const log = { warn(text) { warnings.push(text); }, perf() {} };
  const module = { exports: {} };
  vm.runInNewContext(waveform, {
    module, Buffer, process: { env: {} },
    setTimeout(callback, ms) { const token = {}; timers.set(token, { callback, ms }); return token; },
    clearTimeout: token => timers.delete(token),
    require(name) {
      if (name === 'fs') return {
        existsSync: () => hasAudio, statSync: () => ({ size: 123, mtimeMs: 234 }),
        readFileSync(file) { if (!cache.has(file)) throw Error('no cached waveform'); return cache.get(file); },
        mkdirSync() {}, writeFileSync: (file, data) => cache.set(file, data),
      };
      if (name === 'path' || name === 'crypto') return require(name);
      if (name === 'child_process') return { spawn };
      if (name === '../utils/owned-process') return manager;
      if (name === '../utils/logger') return { createLogger: () => log };
      if (name === './ffmpeg-provider') return { getFfmpegPath: () => 'fixture-ffmpeg' };
      throw Error(name);
    },
  }, { filename: 'waveform-peaks.js' });
  function cut(from, to) {
    const start = audio.indexOf(from);
    const end = audio.indexOf(to, start + from.length);
    assert.ok(start >= 0 && end > start, from);
    return audio.slice(start, end);
  }
  const api = vm.runInNewContext([
    'let ffmpegTail = Promise.resolve(); const requestControllers = new Map();',
    cut('function withFfmpegLock(', 'function cleanupOwnedTemporaryDownload('),
    'class Audio {', cut('  static async shutdownImports(', '\n  }') + '\n  }', '}',
    '({ runQueued: withFfmpegLock, quit: () => Audio.shutdownImports() });',
  ].join('\n'), { shutdownProcesses: manager.shutdown, log });
  const get = () => module.exports.getPeaks('/fixture/song.wav', {
    cacheDir: '/fixture/wave-cache', runQueued: api.runQueued,
  });
  return { ...api, get, spawned, targets, directStops, cache, timers, warnings, manager,
    turn: () => new Promise(resolve => setImmediate(resolve)) };
}

for (const platform of ['linux', 'win32']) {
  for (const [ownedExitCode, ownedStopFails] of [[null, false], [0, false], [0, true]]) {
    const stopResult = ownedStopFails ? 'failed stop' : 'successful stop';
    test(`Quit on ${platform} discards partial waveform after ${stopResult} and close(${ownedExitCode})`, async () => {
      const f = waveformProcessFixture(platform, { ownedExitCode, ownedStopFails });
      const pending = f.get();
      await f.turn();
      assert.equal(f.spawned.length, 1);
      const child = f.spawned[0];
      const pcm = Buffer.alloc(800);
      pcm.writeInt16LE(100, 0);
      child.stdout.emit('data', pcm);
      try {
        await f.quit();
        assert.deepEqual(f.targets, [child.pid]);
        assert.deepEqual(f.directStops, []);
        // A normal completion has no result; either stop result means termination was requested.
        assert.deepEqual(await f.manager.waitForTermination(child), ownedStopFails
          ? { ok: false, reason: 'EPERM' }
          : { ok: true, method: platform === 'win32' ? 'taskkill-tree' : 'owned-process-group' });
        const result = await pending;
        assert.equal(f.cache.size, 0, 'must not cache partial PCM');
        assert.equal(result, null);
        assert.equal(f.warnings.filter(text => text.startsWith('波形分析失敗')).length, 1);
        assert.equal(f.warnings.includes('部分匯入子行程未能確認整棵停止'), ownedStopFails);
      } finally {
        child.emit('close', null); // also releases the baseline's unmanaged fixture on assertion failure
      }
      assert.equal(f.manager.activeCount(), 0);
    });
  }
}

test('a waveform still queued at Quit cannot spawn after the prior FFmpeg job releases', async () => {
  const f = waveformProcessFixture();
  let release;
  const held = f.runQueued(() => new Promise(resolve => { release = resolve; }));
  const pending = f.get();
  await f.turn();
  assert.equal(f.spawned.length, 0);
  await f.quit();
  release(); await held; await f.turn();
  try {
    assert.equal(f.spawned.length, 0);
    assert.equal(await pending, null);
  } finally {
    for (const child of f.spawned) child.emit('close', null);
  }
  assert.equal(f.cache.size, 0);
});

test('ordinary waveform results, cache reuse and direct timeout behavior are unchanged', async () => {
  const f = waveformProcessFixture();
  const pending = f.get();
  await f.turn();
  const child = f.spawned[0];
  assert.deepEqual([...child.args], ['-hide_banner', '-nostats', '-i', '/fixture/song.wav', '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  assert.equal(child.options.windowsHide, true);
  assert.deepEqual([...child.options.stdio], ['ignore', 'pipe', 'ignore']);
  assert.deepEqual({ ...child.options.env }, {});
  const pcm = Buffer.alloc(1600);
  for (let i = 0; i < 1600; i += 2) pcm.writeInt16LE(i < 800 ? 100 : 50, i);
  child.stdout.emit('data', pcm);
  child.emit('close', 0);
  const expected = { v: 1, rate: 20, duration: 0.1, size: 123, mtimeMs: 234, peaks: [255, 128] };
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), expected);
  assert.deepEqual(JSON.parse([...f.cache.values()][0]), expected);
  assert.deepEqual(JSON.parse(JSON.stringify(await f.get())), expected);
  assert.equal(await f.manager.waitForTermination(child), undefined);
  assert.equal(f.spawned.length, 1);
  await f.quit();
  assert.deepEqual(f.targets, [], 'a finished process must not be stopped');

  const expired = waveformProcessFixture();
  const miss = expired.get();
  await expired.turn();
  [...expired.timers.values()].find(({ ms }) => ms === 60000).callback();
  assert.equal(await miss, null);
  assert.deepEqual(expired.directStops, [expired.spawned[0].pid]);
  assert.deepEqual(expired.targets, []);
  assert.equal(expired.cache.size, 0);
  assert.equal(expired.warnings.length, 1);
});

test('missing audio never starts a decoder and standard decoder failure reports no waveform', async () => {
  const missing = waveformProcessFixture('linux', { hasAudio: false });
  assert.equal(await missing.get(), null);
  assert.deepEqual(missing.spawned, []);
  assert.deepEqual(missing.warnings, []);

  const failed = waveformProcessFixture();
  const pending = failed.get();
  await failed.turn();
  failed.spawned[0].emit('error', Object.assign(new Error('synthetic spawn failure'), { code: 'ENOENT' }));
  failed.spawned[0].emit('close', -2);
  assert.equal(await pending, null);
  assert.equal(failed.cache.size, 0);
  assert.equal(failed.warnings.length, 1);
  assert.equal(failed.manager.activeCount(), 0);
});
