'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const source = fs.readFileSync(require.resolve('../server/services/japanese-g2p-provider'), 'utf8');

const turn = () => new Promise(resolve => setImmediate(resolve));
const outcome = task => task.then(value => ({ value }), error => ({ code: error.code }));
const failure = () => Object.assign(new Error('fixture broken pipe'), { code: 'EPIPE' });

function fixture(t) {
  const children = [];
  const log = { info() {}, warn() {}, error() {} };
  let kills = 0;
  function spawn() {
    const pipe = new EventEmitter();
    pipe.sent = [];
    pipe.callbacks = [];
    pipe.write = (raw, callback) => {
      pipe.sent.push(JSON.parse(raw));
      pipe.callbacks.push(callback);
      if (pipe.throwWrite) throw failure();
      return true;
    };
    pipe.end = () => {};
    const stream = () => Object.assign(new EventEmitter(), { setEncoding() {} });
    const child = Object.assign(new EventEmitter(), {
      pid: children.length + 1, exitCode: null, killed: false, stdin: pipe, stdout: stream(), stderr: stream(),
      kill() { kills++; },
    });
    children.push(child);
    return child;
  }
  const mod = { exports: {} };
  vm.runInNewContext(source, {
    module: mod, process: { env: {} }, setTimeout, clearTimeout,
    require(name) {
      if (name === 'child_process') return { spawn };
      if (name === 'fs') return { existsSync: () => true };
      if (name === 'path') return path;
      if (name === '../utils/logger') return { createLogger: () => log };
      if (name === '../utils/app-paths') return { projectRoot: '/fixture' };
      throw Error('Unexpected fixture dependency: ' + name);
    },
  });
  const provider = new mod.exports.JapaneseG2PProvider('fixture-not-python');
  const ready = child => child.stdout.emit('data', '{"ready":true}\n');
  const answer = (child, index, results) => {
    const id = child.stdin.sent[index].id;
    child.stdout.emit('data', JSON.stringify({ id, results }) + '\n');
  };
  function exit(child, code = 23) {
    child.exitCode = code;
    child.emit('exit', code);
  }
  t.after(() => {
    for (const child of children) if (child.exitCode === null) exit(child);
  });
  return { provider, children, ready, answer, exit, get kills() { return kills; } };
}

async function start(f, text = 'fixture') {
  const pending = outcome(f.provider.g2pBatch([text], { timeoutMs: 1000 }));
  const child = f.children.at(-1);
  f.ready(child);
  await turn();
  return { pending, child };
}

test('G2P stdin error and duplicate write callbacks settle only the current worker; next worker remains usable', async t => {
  const f = fixture(t);
  const old = await start(f, 'a');
  const second = outcome(f.provider.g2pBatch(['b'], { timeoutMs: 1000 }));
  await turn();
  assert.equal(old.child.stdin.sent.length, 2);
  assert.equal(f.provider.pendingRequests.size, 2);

  // A stream error is distinct from a ChildProcess 'error' event. On the
  // baseline an unhandled EventEmitter error here terminates the caller.
  assert.doesNotThrow(() => old.child.stdin.emit('error', failure()));
  old.child.stdin.callbacks[0]?.(failure());
  assert.equal((await old.pending).code, 'ENGINE_CRASHED');
  assert.equal((await second).code, 'ENGINE_CRASHED');
  assert.equal(f.provider.pendingRequests.size, 0);
  assert.equal((await outcome(f.provider.g2pBatch(['no more']))).code, 'ENGINE_CRASHED');
  assert.equal((await outcome(f.provider.start())).code, 'ENGINE_CRASHED');
  assert.equal(f.children.length, 1);
  assert.equal(old.child.stdin.sent.length, 2);

  f.exit(old.child);
  const current = await start(f, 'next');
  assert.equal(f.children.length, 2);
  // Retired pipe/error callbacks may arrive after a fresh request was sent.
  assert.doesNotThrow(() => old.child.stdin.emit('error', failure()));
  old.child.stdin.callbacks[1]?.(failure());
  assert.equal(f.provider.proc, current.child);
  assert.equal(f.provider.pendingRequests.size, 1);
  current.child.stdin.callbacks[0]?.(null);
  assert.equal(f.provider.pendingRequests.size, 1, 'the write receipt is not the G2P result');
  f.answer(current.child, 0, ['healthy']);
  assert.deepEqual([...(await current.pending).value], ['healthy']);
  assert.equal(f.provider.pendingRequests.size, 0);
  f.exit(current.child, 0);
  assert.equal(f.kills, 0);
});

test('G2P async write callback failure without an error event settles once and waits for actual worker exit', async t => {
  const f = fixture(t), x = await start(f);
  const callback = x.child.stdin.callbacks[0];
  assert.equal(typeof callback, 'function');
  callback(failure());
  assert.equal((await x.pending).code, 'ENGINE_CRASHED');
  assert.equal(f.provider.pendingRequests.size, 0);
  assert.equal((await outcome(f.provider.g2pBatch(['again']))).code, 'ENGINE_CRASHED');
  assert.equal(f.children.length, 1);
  assert.equal(x.child.stdin.sent.length, 1);
  x.child.stdin.emit('error', failure());
  callback(failure());
  f.exit(x.child);
  assert.equal(f.kills, 0);
});

test('G2P synchronous write EPIPE uses the same fallback and retires its pending request', async t => {
  const f = fixture(t);
  const task = outcome(f.provider.g2pBatch(['fixture'], { timeoutMs: 1000 }));
  const child = f.children[0];
  child.stdin.throwWrite = true;
  f.ready(child);
  assert.equal((await task).code, 'ENGINE_CRASHED');
  assert.equal(f.provider.pendingRequests.size, 0);
  assert.equal((await outcome(f.provider.g2pBatch(['again']))).code, 'ENGINE_CRASHED');
  assert.equal(child.stdin.sent.length, 1);
  assert.equal(f.children.length, 1);
  f.exit(child);
  assert.equal(f.kills, 0);
});

test('G2P input failures before ready cannot be revived by a late ready; a new worker can answer', async t => {
  const f = fixture(t);
  const pending = outcome(f.provider.g2pBatch(['before ready'], { timeoutMs: 1000 }));
  const old = f.children[0];
  assert.doesNotThrow(() => old.stdin.emit('error', failure()));
  assert.equal((await pending).code, 'ENGINE_CRASHED');
  f.ready(old);
  assert.equal((await outcome(f.provider.g2pBatch(['late ready']))).code, 'ENGINE_CRASHED');
  assert.equal(old.stdin.sent.length, 0);
  f.exit(old);

  const next = await start(f, 'next');
  f.answer(next.child, 0, ['ok']);
  assert.deepEqual([...(await next.pending).value], ['ok']);
  f.exit(next.child, 0);
  assert.equal(f.kills, 0);
});

test('G2P known closed or ended input is not written even before a stream error event', async t => {
  const f = fixture(t);
  for (const flag of ['destroyed', 'writableEnded']) {
    const pending = outcome(f.provider.g2pBatch(['fixture'], { timeoutMs: 15 }));
    const child = f.children.at(-1);
    child.stdin[flag] = true;
    f.ready(child);
    assert.equal((await pending).code, 'ENGINE_CRASHED');
    assert.equal(child.stdin.sent.length, 0);
    assert.equal(f.provider.pendingRequests.size, 0);
    f.exit(child);
  }
  assert.equal(f.kills, 0);
});

test('G2P stream failure reaches the existing whole-song pronunciation fallback without replacing its result', async t => {
  const f = fixture(t);
  const romanizer = fs.readFileSync(require.resolve('../server/services/romanizer'), 'utf8');
  const from = romanizer.indexOf('async function upgradeJapaneseXieyinWithV2(results)');
  const to = romanizer.indexOf('\n/**', from + 1);
  assert.ok(from >= 0 && to > from);
  const warnings = [];
  const upgrade = vm.runInNewContext(romanizer.slice(from, to) + '\nupgradeJapaneseXieyinWithV2', {
    getSharedG2PProvider: () => f.provider,
    phonemesToXieyinV2() { assert.fail('no v2 result on a broken input stream'); },
    log: { warn: msg => warnings.push(msg) },
    Array,
    String,
  });
  const lines = [{ text: 'fixture', xieyin: 'original fallback', words: [{ text: 'x', xieyin: 'manual', xieyinManual: true }] }];
  const before = JSON.stringify(lines);
  const operation = upgrade(lines);
  const child = f.children[0];
  f.ready(child);
  await turn();
  assert.equal(child.stdin.sent.length, 1);
  assert.doesNotThrow(() => child.stdin.emit('error', failure()));
  await operation;
  assert.equal(JSON.stringify(lines), before);
  assert.equal(f.provider.pendingRequests.size, 0);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /ENGINE_CRASHED/);
  f.exit(child);
});
