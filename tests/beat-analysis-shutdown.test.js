'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createOwnedProcessManager } = require('../server/utils/owned-process');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const beatSource = read('server/services/beat-analysis.js');
const keySource = read('server/services/song-key-service.js');
const audioSource = read('server/services/audio-processor.js');

function cut(src, from, to) {
  const start = src.indexOf(from), end = src.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return src.slice(start, end);
}

function fixture({ platform = 'linux', ownedStopFails = false, ownedError = false } = {}) {
  const spawned = [], targeted = [], directStops = [], timers = new Map(), cache = new Map();
  const media = path.join('/fixture', 'media', 'song.wav');
  function spawn(_file, args, options) {
    const child = Object.assign(new EventEmitter(), {
      pid: process.pid + 10000 + spawned.length, args, options, stdout: new EventEmitter(), closed: false,
      close(code) { if (!this.closed) { this.closed = true; this.emit('close', code); } },
      kill() { directStops.push(this.pid); this.close(null); },
    });
    spawned.push(child);
    return child;
  }
  function stopOwned(pid) {
    const child = spawned.find(item => item.pid === pid);
    assert.ok(child, 'fixture stops only the child it created');
    targeted.push(pid);
    queueMicrotask(() => {
      if (ownedError) child.emit('error', Object.assign(new Error('synthetic stop error'), { code: 'EPERM' }));
      child.close(0);
    });
  }
  const manager = createOwnedProcessManager({
    platform, spawnImpl: spawn,
    killImpl(pid) {
      stopOwned(-pid);
      if (ownedStopFails) throw Object.assign(new Error('synthetic stop failure'), { code: 'EPERM' });
    },
    execFileImpl(_file, args, _options, callback) {
      stopOwned(Number(args[1]));
      queueMicrotask(() => callback(ownedStopFails
        ? Object.assign(new Error('synthetic stop failure'), { code: 'EPERM' }) : null));
    },
  });
  const stat = { size: 123, mtimeMs: 234, mtimeNs: 234000000n, ctimeMs: 1, ctimeNs: 1000000n,
    dev: 1, ino: 2, isFile: () => true };
  const disk = {
    existsSync: file => file === media || cache.has(file),
    statSync: () => stat, lstatSync: () => stat, realpathSync: file => file,
    readFileSync(file) {
      if (!cache.has(file)) throw Object.assign(new Error('synthetic missing'), { code: 'ENOENT' });
      return cache.get(file);
    },
    createReadStream: () => [Buffer.from('synthetic audio metadata')],
    mkdirSync() {}, writeFileSync: (file, raw) => cache.set(file, raw),
  };
  const clock = {
    setTimeout(fn, ms) { const token = {}; timers.set(token, { fn, ms }); return token; },
    clearTimeout: token => timers.delete(token),
  };
  function load(source, requires = {}) {
    const module = { exports: {} };
    vm.runInNewContext(source, {
      module, Buffer, process: { env: {} }, queueMicrotask, ...clock, require(name) {
        if (name === 'fs') return disk;
        if (name === 'child_process') return { spawn };
        if (name === '../utils/owned-process') return manager;
        if (Object.hasOwn(requires, name)) return requires[name];
        if (name === 'path' || name === 'os' || name === 'crypto') return require(name);
        throw new Error(name);
      },
    });
    return module.exports;
  }
  const beat = load(beatSource);
  const api = vm.runInNewContext([
    'let ffmpegTail = Promise.resolve(); const requestControllers = new Map();',
    cut(audioSource, 'function withFfmpegLock(', 'function cleanupOwnedTemporaryDownload('),
    'class Audio {', cut(audioSource, '  static async shutdownImports(', '\n  }') + '\n  }', '}',
    '({ runQueued: withFfmpegLock, quit: () => Audio.shutdownImports() });',
  ].join('\n'), { shutdownProcesses: manager.shutdown, log: { warn() {} } });
  const decode = options => beat.decodeMono(media, 'fixture-ffmpeg', options);
  const get = () => beat.getBeatmap(media, {
    cacheDir: '/fixture/beat', ffmpegPath: 'fixture-ffmpeg', runQueued: api.runQueued,
  });
  const turn = () => new Promise(resolve => setImmediate(resolve));
  const wholeSongKey = () => {
    let update;
    const result = new Promise(resolve => { update = resolve; });
    const service = load(keySource, {
      './practice-guide-service': { validTrackId: id => id === 'fixture' },
      './beat-analysis': beat,
      './song-key-analysis': { analyzeKeyCooperatively: () => assert.fail('no complete song-key PCM') },
    }).createSongKeyService({
      downloadsDir: path.dirname(media), dataDir: '/fixture', getTrack: () => ({ filename: 'song.wav' }),
      getFfmpegPath: () => 'fixture-ffmpeg',
      runQueued: api.runQueued, onUpdate: update,
    });
    assert.equal(service.ensure('fixture').status, 'queued');
    return result;
  };
  return { ...api, get, decode, wholeSongKey, spawned, targeted, directStops, cache, timers, manager, turn, rate: beat.SAMPLE_RATE };
}

function partialPcm(rate) {
  // Five seconds with spaced clicks. This is enough for the real beat analyzer
  // to produce a false "complete" cache if the process is cut off later.
  const buf = Buffer.alloc(rate * 5 * 4);
  const interval = Math.floor(rate / 2);
  for (let start = interval; start < rate * 5; start += interval) {
    for (let i = 0; i < 640; i++) buf.writeFloatLE(i % 2 ? 0.7 : -0.7, (start + i) * 4);
  }
  return buf;
}

test('the complete beat input still analyzes and caches normally without shutdown', async () => {
  const f = fixture();
  const result = f.get();
  await f.turn();
  const child = f.spawned[0];
  child.stdout.emit('data', partialPcm(f.rate));
  child.close(0);
  assert.ok((await result)?.beats.length > 0);
  assert.equal(f.cache.size, 1);
  assert.equal(f.manager.activeCount(), 0);
  assert.deepEqual(f.targeted, []);
});

for (const [platform, ownedStopFails] of [['linux', false], ['win32', false], ['linux', true], ['win32', true]]) {
  test('Quit discards already received beat PCM after close(0): ' + platform + (ownedStopFails ? ' failed stop' : ''), async () => {
    const f = fixture({ platform, ownedStopFails });
    const result = f.get();
    await f.turn();
    assert.equal(f.spawned.length, 1);
    const child = f.spawned[0];
    child.stdout.emit('data', partialPcm(f.rate));
    await f.quit();
    child.close(0); // The unmanaged baseline can instead finish on its own after Quit.
    const data = await result;
    assert.equal(f.cache.size, 0, 'must not write a partial beatmap');
    assert.equal(data, null);
    assert.deepEqual(f.targeted, [child.pid]);
    assert.deepEqual(f.directStops, []);
    assert.equal(f.manager.activeCount(), 0);
  });
}

test('a beat request already behind the shared FFmpeg lock cannot spawn after Quit', async () => {
  const f = fixture();
  let release;
  const held = f.runQueued(() => new Promise(resolve => { release = resolve; }));
  const result = f.get();
  await f.turn();
  assert.equal(f.spawned.length, 0);
  await f.quit();
  release(); await held; await f.turn();
  try {
    assert.equal(f.spawned.length, 0);
    assert.equal(await result, null);
    assert.equal(f.cache.size, 0);
  } finally { for (const child of f.spawned) child.close(null); }
});

test('ordinary PCM format, timeout, and real song-key missing-component differentiation remain intact', async () => {
  const f = fixture();
  const result = f.decode();
  const child = f.spawned[0];
  assert.deepEqual([...child.args], ['-hide_banner', '-nostats', '-i', path.join('/fixture', 'media', 'song.wav'), '-vn', '-ac', '1', '-ar', '22050', '-f', 'f32le', '-']);
  assert.deepEqual([...child.options.stdio], ['ignore', 'pipe', 'ignore']);
  assert.equal(child.options.windowsHide, true);
  const pcm = Buffer.alloc(8); pcm.writeFloatLE(0.25, 0); pcm.writeFloatLE(-0.5, 4);
  child.stdout.emit('data', pcm);
  child.close(0);
  assert.deepEqual(Array.from(await result), [0.25, -0.5]);

  const expiry = f.decode();
  [...f.timers.values()].find(timer => timer.ms === 90000).fn();
  assert.equal(await expiry, null);
  assert.deepEqual(f.directStops, [f.spawned[1].pid]);
  assert.deepEqual(f.targeted, []);

  const missing = f.wholeSongKey();
  await f.turn();
  const pending = f.spawned[2];
  pending.emit('error', Object.assign(new Error('synthetic unavailable executable'), { code: 'ENOENT' }));
  pending.close(-2);
  assert.equal((await missing).code, 'FFMPEG_MISSING');
});

test('a managed song-key stop error is not reported as a missing FFmpeg installation', async () => {
  const f = fixture({ platform: 'win32', ownedStopFails: true, ownedError: true });
  const note = f.wholeSongKey();
  await f.turn();
  assert.equal(f.spawned.length, 1);
  const child = f.spawned[0];
  await f.quit();
  // Exercise the equivalent code from an unmanaged process on baseline.
  if (!child.closed) {
    child.emit('error', Object.assign(new Error('synthetic stop error'), { code: 'EPERM' }));
    child.close(0);
  }
  const update = await note;
  assert.equal(update.status, 'failed');
  assert.equal(update.code, undefined);
  assert.deepEqual(f.targeted, [child.pid]);
  assert.equal(f.cache.size, 0);
});
