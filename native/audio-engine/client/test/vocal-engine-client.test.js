// SPDX-License-Identifier: MPL-2.0
'use strict';

// Node 客戶端測試：用真的引擎執行檔＋模擬裝置後端（不需要音效卡）。
// 執行：ES_VOCAL_ENGINE=<建好的 elitesand-vocal-engine> node --test native/audio-engine/client/test/
// 沒有設定或找不到執行檔時整組略過（這組測試不在產品的 npm test 內）。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { VocalEngineClient } = require('../vocal-engine-client');

const enginePath = process.env.ES_VOCAL_ENGINE;
const haveEngine = !!enginePath && fs.existsSync(enginePath);
const simArgs = ['--backend', 'sim', '--sim-in-rate', '44100', '--sim-in-ppm', '200', '--sim-out-ppm', '-150', '--sim-source', 'tone:440', '--settings', 'none'];

function makeClient(extra = {}) {
  return new VocalEngineClient({
    enginePath,
    args: simArgs,
    heartbeatMs: 200,
    engineHeartbeatTimeoutMs: 1500,
    responseTimeoutMs: 800,
    maxMissedHeartbeats: 3,
    restartBackoffMs: [100, 200, 400],
    ...extra,
  });
}

function waitFor(emitter, name, pred = () => true, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(name, handler);
      reject(new Error(`timeout waiting for ${name}`));
    }, timeoutMs);
    function handler(ev) {
      if (!pred(ev)) return;
      clearTimeout(timer);
      emitter.off(name, handler);
      resolve(ev);
    }
    emitter.on(name, handler);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startAudio(client) {
  const devs = await client.listDevices();
  assert.equal(devs.inputs.length, 1);
  await client.selectDevices({ input: devs.inputs[0].id, output: devs.outputs[0].id });
  return client.startAudio();
}

test('handshake, start muted, explicit confirm unmutes', { skip: !haveEngine }, async () => {
  const c = makeClient();
  await c.start();
  const st = await startAudio(c);
  assert.equal(st.state, 'running');
  assert.equal(st.gate.awaitingConfirm, true);
  await sleep(400);
  const m1 = await c.meters();
  assert.ok(m1.outputPeakDb <= -119, 'silent while awaiting confirm');
  assert.ok(m1.inputPeakDb > -20, 'input is flowing');
  await assert.rejects(c.confirmUnmute(st.generation - 1), (e) => e.code === 'invalid_state');
  await c.confirmUnmute();
  await sleep(400);
  const m2 = await c.meters();
  assert.ok(m2.outputPeakDb > -20, 'audible after confirm');
  await c.close();
});

test('bad requests surface error codes', { skip: !haveEngine }, async () => {
  const c = makeClient();
  await c.start();
  await assert.rejects(c.request('no_such_command'), (e) => e.code === 'unknown_command');
  await assert.rejects(c.setParam('input_gain', 'gain_db', 'loud'), (e) => e.code === 'bad_request');
  await assert.rejects(c.request('start'), (e) => e.code === 'device_error');
  const r = await c.setParam('input_gain', 'gain_db', 99);
  assert.equal(r.value, 24);
  await c.close();
});

test('device_error has per-start detail, without reusing the last failed endpoint', { skip: !haveEngine }, async t => {
  const c = makeClient();
  t.after(() => c.close());
  await c.start();
  for (const [input, output, inputChannel, reason] of [
    ['sim:absent', 'sim:playback', 0, 'input_open'],
    ['sim:capture', 'sim:absent', 0, 'output_open'],
    ['sim:capture', 'sim:playback', 63, undefined],
  ]) {
    await c.request('select_devices', { input, output, inputChannel });
    await assert.rejects(c.request('start'), e => e.code === 'device_error' && e.deviceReason === reason);
  }
  assert.equal((await startAudio(c)).gate.awaitingConfirm, true);
});

test('a second writer is not a microphone failure', { skip: !haveEngine }, async t => {
  const channel = 'dev' + process.pid;
  const args = [...simArgs, '--output', 'obs-bridge', '--bridge-channel', channel, '--bridge-stereo'];
  const first = makeClient({ args }), second = makeClient({ args });
  t.after(() => Promise.all([first.close(), second.close()]));
  await first.start();
  await second.start();
  assert.equal((await startAudio(first)).obsBridge.armed, false);
  await assert.rejects(startAudio(second), {code:'device_error', deviceReason:'bridge_busy'});
  assert.equal((await first.status()).obsBridge.armed, false);
});

test('engine crash: fault reported, restarted, devices restored, still muted', { skip: !haveEngine }, async () => {
  const c = makeClient();
  await c.start();
  await startAudio(c);
  await c.confirmUnmute();
  const before = await c.status();
  assert.equal(before.gate.awaitingConfirm, false);
  const faultP = waitFor(c, 'fault', (f) => f.reason === 'engine_exited');
  const restartedP = waitFor(c, 'restarted');
  c.child.kill('SIGKILL');
  await faultP;
  const re = await restartedP;
  assert.equal(re.state, 'running');
  assert.equal(re.awaitingConfirm, true, 'restart must stay muted until confirmed');
  assert.notEqual(re.generation, before.generation, 'new process uses a new generation');
  await sleep(300);
  const m = await c.meters();
  assert.ok(m.outputPeakDb <= -119, 'no output after restart without confirm');
  // 舊的 generation 不可解除新程序的靜音
  await assert.rejects(c.confirmUnmute(before.generation), (e) => e.code === 'invalid_state');
  await c.confirmUnmute();
  await sleep(300);
  assert.ok((await c.meters()).outputPeakDb > -20);
  await c.close();
});

test('missing heartbeat responses trigger a muted engine restart', { skip: !haveEngine }, async t => {
  const c = makeClient();
  t.after(() => c.close());
  await c.start();
  await startAudio(c);
  await c.confirmUnmute();
  const until = Date.now() + 2000;
  while ((await c.status()).gate.outputSilent && Date.now() < until) await sleep(30);
  assert.equal((await c.status()).gate.outputSilent, false);
  const faultP = waitFor(c, 'fault', (f) => f.reason === 'engine_unresponsive', 8000);
  const restartedP = waitFor(c, 'restarted', () => true, 10000);
  const child = c.child;
  // Windows has no SIGSTOP. Stall responses on this client's own pipe.
  if (process.platform === 'win32') child.stdout.pause();
  else child.kill('SIGSTOP');
  const [, re] = await Promise.all([faultP, restartedP]);
  assert.notEqual(c.child, child);
  assert.equal(re.awaitingConfirm, true);
  assert.equal((await c.status()).gate.outputSilent, true);
});

test('device fault from engine is reported; restart requires confirm', { skip: !haveEngine }, async () => {
  const c = makeClient();
  await c.start();
  await startAudio(c);
  await c.confirmUnmute();
  const faultP = waitFor(c, 'fault', (f) => f.source === 'engine' && f.reason === 'input_device_lost');
  await c.request('sim_fault', { kind: 'input_lost' });
  await faultP;
  await sleep(400);
  assert.equal((await c.status()).state, 'fault');
  const st = await c.startAudio();
  assert.equal(st.gate.awaitingConfirm, true);
  await c.close();
});

test('closing stdin makes the engine exit cleanly', { skip: !haveEngine }, async () => {
  const c = makeClient();
  await c.start();
  await startAudio(c);
  const child = c.child;
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
  c.closing = true;  // 不要讓客戶端重啟它
  c._stopHeartbeat();
  const t0 = Date.now();
  child.stdin.end();
  const r = await exited;
  assert.equal(r.code, 0);
  assert.ok(Date.now() - t0 < 2000, 'exits promptly');
});

test('restart budget: gives up after repeated crashes', { skip: !haveEngine }, async () => {
  const c = makeClient({ maxRestarts: 2, restartWindowMs: 60000 });
  await c.start();
  const limitP = waitFor(c, 'fault', (f) => f.reason === 'restart_limit', 10000);
  for (let i = 0; i < 3; i++) {
    const ready = i < 2 ? waitFor(c, 'restarted') : null;
    c.child.kill('SIGKILL');
    if (ready) await ready;
  }
  await limitP;
  await sleep(500);
  assert.equal(c.child, null, 'no engine process after giving up');
  await c.close();
});
