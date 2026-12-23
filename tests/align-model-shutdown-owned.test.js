'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { createOwnedProcessManager } = require('../server/utils/owned-process');

const root = path.join(__dirname, '..');
const alignSource = fs.readFileSync(path.join(root, 'server/services/align-model-jobs.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'server/index.js'), 'utf8');
const begin = index.indexOf('let shutdownPromise = null;');
const end = index.indexOf("app.set('gracefulShutdown'", begin);
assert.ok(begin >= 0 && end > begin);
const shutdownSource = index.slice(begin, end);

const noop = () => {};
async function microtasks() { for (let i = 0; i < 20; i++) await Promise.resolve(); }

function fixture(platform = 'win32') {
  const created = [], waits = [], fsWrites = [], managed = [], direct = [], events = [];
  const files = new Set();
  let model = 'A', lastTimerId = 0;
  const timers = new Map();
  const setTimer = (fn, ms) => {
    const timer = { id: ++lastTimerId, unref() { return this; } };
    timers.set(timer, { fn, ms });
    return timer;
  };
  const clearTimer = (timer) => timers.delete(timer);
  const fireTimers = (ms) => {
    for (const [timer, entry] of [...timers]) {
      if (entry.ms !== ms) continue;
      timers.delete(timer);
      entry.fn();
    }
  };
  function spawnImpl(file, args, options) {
    const child = new EventEmitter();
    const track = { child, file, args, options, writes: [], ends: 0 };
    child.pid = process.pid + 1000 + created.length;
    child.exitCode = null;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout.setEncoding = child.stderr.setEncoding = noop;
    child.stdin = new EventEmitter();
    child.stdin.end = () => { track.ends++; };
    child.stdin.write = (line) => { track.writes.push(JSON.parse(line)); };
    child.kill = () => { direct.push(child.pid); return true; };
    created.push(track);
    events.push(['spawn', child.pid]);
    return child;
  }
  const owned = createOwnedProcessManager({
    spawnImpl, platform,
    killImpl(pid, signal) { managed.push([pid, signal]); },
    environment: { SystemRoot: 'C:\\MockWindows' },
    execFileImpl(_cmd, args, _options, done) {
      // No OS command is invoked. Only the real manager decides what to hand here.
      const pid = Number(args[1]);
      const track = created.find(entry => entry.child.pid === pid);
      assert.ok(track);
      assert.equal(args[0], '/PID');
      managed.push(pid);
      events.push(['managed', pid]);
      // Simulate a completing worker reply just before termination reporting.
      reply(track, { result: 'late-shutdown-reply' });
      track.child.exitCode = 1;
      track.child.emit('exit', 1);
      track.child.emit('close', 1);
      done();
    },
  });
  function reply(track, value) {
    const written = track.writes.at(-1);
    if (written) track.child.stdout.emit('data', JSON.stringify({ id: written.id, ok: true, results: value }) + '\n');
  }
  const fileApi = {
    existsSync: (file) => file.endsWith('/align-worker.py') || file.endsWith('\\align-worker.py') || files.has(file),
    mkdirSync: noop,
    writeFileSync(file) { fsWrites.push(file); files.add(file); },
    unlinkSync(file) { files.delete(file); },
  };
  const fakeProcess = { platform, env: { ALIGN_TEST_ENV: 'kept' }, exit: code => events.push(['server-exit', code]) };
  const logger = { info: noop, warn: noop };
  const deps = {
    child_process: { spawn: spawnImpl }, '../utils/owned-process': owned, fs: fileApi, path,
    os: { tmpdir: () => '/synthetic-tmp' }, crypto: require('node:crypto'),
    '../utils/logger': { createLogger: () => logger },
    './align-runtime-provider': {
      PYTHON_EXE: 'synthetic-python',
      workerScript: () => '/synthetic/align-worker.py',
      workerEnv: () => ({ SYNTHETIC_MODEL_ENV: 'kept' }),
      getInstalled: () => ({ model, device: 'mock' }),
    },
    './precise-sync': { modelPasses: () => false },
    './mac-beta-diagnostics': { preciseSync: noop },
    './usage-telemetry': { recordFeature: noop },
  };
  const module = { exports: {} };
  vm.runInNewContext(alignSource, {
    require(name) { assert.ok(Object.hasOwn(deps, name), name); return deps[name]; },
    module, process: fakeProcess, Buffer, setTimeout: setTimer, clearTimeout: clearTimer,
  });
  const align = module.exports;
  const shutdownDeps = {
    './services/session-marker': { markClean: noop },
    './services/ai-separation-bundle': { cancelBundle: noop },
    './services/ai-runtime-provider': { stopInstallSteps: noop },
    './services/audio-processor': { shutdownImports: () => owned.shutdown() },
    './services/align-model-jobs': align,
    './services/credential-vault': { getCredentialVault: () => ({ flush: noop }) },
    './services/practice-card-shows': { getCardShows: () => null },
  };
  for (const name of ['state-store', 'library-store', 'saved-playlists', 'bgm-playlist', 'song-notes']) {
    shutdownDeps['./services/' + name] = { saveNow: noop };
  }
  const server = { listening: false };
  const graceful = vm.runInNewContext(shutdownSource + '\ngracefulShutdown;', {
    require(name) { assert.ok(Object.hasOwn(shutdownDeps, name), name); return shutdownDeps[name]; },
    process: fakeProcess, setTimeout: setTimer, clearTimeout: clearTimer, log: logger,
    songRequestRelay: { stop: noop }, practiceGuideService: { dispose: noop }, server,
    christmasReward: { shutdown: noop }, cardTwitch: { shutdown: noop }, twitch: { shutdown: noop },
    io: { close(fn) { fn(); } }, shutdownLogger: noop, finishProtectedShutdown: noop,
  });
  return {
    align, owned, created, managed, direct, events, fsWrites, timers, reply, fireTimers,
    model(value) { model = value; },
    analyze(key) {
      const run = align.analyzeGlobal(new Float32Array([0.1, 0.2]), key, []);
      run.then(value => waits.push([key, value]));
      return run;
    },
    waits,
    quit: () => graceful({ reason: 'parent-message' }),
  };
}

test('Windows canonical graceful quit retires active and queued precise alignment, without another spawn or PCM write', async () => {
  const f = fixture();
  const a = f.analyze('a'), b = f.analyze('b');
  await microtasks();
  assert.equal(f.created.length, 1);
  const { file, args, options, child } = f.created[0];
  assert.equal(file, 'synthetic-python');
  assert.deepEqual([...args], ['/synthetic/align-worker.py']);
  assert.deepEqual([...options.stdio], ['pipe', 'pipe', 'pipe']);
  assert.deepEqual({ ...options.env }, { ALIGN_TEST_ENV: 'kept', SYNTHETIC_MODEL_ENV: 'kept' });
  assert.equal(options.windowsHide, true);
  // Older direct Windows spawn defaults to non-detached as well.
  assert.notEqual(options.detached, true);
  await f.quit();
  assert.deepEqual(f.managed, [child.pid]);
  assert.deepEqual(f.direct, []);
  assert.deepEqual(f.events.slice(-2), [['managed', child.pid], ['server-exit', 0]]);
  assert.equal(await a, null); // late successful reply injected during shutdown was ignored
  assert.equal(await b, null);
  assert.equal(await f.analyze('c'), null);
  assert.equal(f.created.length, 1);
  assert.equal(f.fsWrites.length, 1);
  assert.equal(f.timers.size, 0);
  assert.equal(f.align.isRunning(), false);
});

test('regular Windows idle still closes stdin and schedules only its existing delayed direct fallback', async () => {
  const f = fixture();
  const pending = f.analyze('idle-control');
  await microtasks();
  f.reply(f.created[0], { key: 'normal' });
  assert.equal((await pending).key, 'normal');
  f.fireTimers(60_000);
  assert.equal(f.created[0].ends, 1);
  assert.equal(f.align.isRunning(), false);
  assert.deepEqual(f.managed, []);
  assert.deepEqual(f.direct, []);
  f.fireTimers(3000);
  assert.deepEqual(f.direct, [f.created[0].child.pid]);
});

test('an old idle fallback already scheduled before Windows quit never double-terminates', async () => {
  const f = fixture();
  const pending = f.analyze('idle-before-quit');
  await microtasks();
  f.reply(f.created[0], {});
  await pending;
  f.fireTimers(60_000);
  await f.quit();
  f.fireTimers(3000);
  assert.deepEqual(f.managed, [f.created[0].child.pid]);
  assert.deepEqual(f.direct, []);
});

test('normal model restart and worker errors retain their existing ownership and explicit retry behavior', async () => {
  const f = fixture();
  const a = f.analyze('a');
  await microtasks();
  const first = f.created[0];
  f.reply(first, { key: 'a' });
  assert.equal((await a).key, 'a');
  f.model('B');
  const b = f.analyze('b');
  await microtasks();
  const second = f.created[1];
  assert.equal(first.ends, 1);
  first.child.emit('error', new Error('late old worker'));
  f.reply(first, { key: 'cannot win' });
  f.reply(second, { key: 'b' });
  assert.equal((await b).key, 'b');
  const c = f.analyze('c');
  await microtasks();
  second.child.stdin.emit('error', new Error('synthetic worker error'));
  assert.equal(await c, null);
  const d = f.analyze('d');
  await microtasks();
  assert.equal(f.created.length, 3);
  f.reply(f.created[2], { key: 'd' });
  assert.equal((await d).key, 'd');
  f.fireTimers(3000);
  assert.deepEqual(f.managed, []);
  assert.deepEqual(f.direct, [first.child.pid, second.child.pid]);
});

test('macOS and Linux retain direct non-managed spawn and unchanged close policy', async () => {
  for (const platform of ['darwin', 'linux']) {
    const f = fixture(platform);
    const pending = f.analyze('control');
    await microtasks();
    assert.equal(f.created.length, 1);
    assert.equal(f.owned.activeCount(), 0);
    assert.equal(f.created[0].options.detached, undefined);
    await f.quit();
    assert.equal(f.align.isRunning(), true, platform);
    assert.deepEqual(f.managed, []);
    assert.deepEqual(f.direct, []);
    // Synthetic closure so the fixture settles; not an OS process.
    const { child } = f.created[0];
    child.exitCode = 1;
    child.emit('exit', 1);
    assert.equal(await pending, null);
  }
});
