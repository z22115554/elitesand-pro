// SPDX-License-Identifier: MPL-2.0
'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const runner = import('../tools/audio-m0/record-obs-fault.mjs');
const idleStream = { outputActive: false, outputReconnecting: false };
const privateRecording = { outputActive: true, outputPaused: false, outputDuration: 12_000 };

function mockStatus(stream = idleStream, record = privateRecording) {
  return { async request(name) { return name === 'GetStreamStatus' ? stream : record; } };
}

function waitForAbort(_message, { signal }) {
  return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
}

test('private OBS auth handshake and fixed read-only request set', async () => {
  const { ObsReadOnly } = await runner;
  const seen = [];
  class MockSocket extends EventTarget {
    reply(packet) {
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(packet) })));
    }
    send(raw) {
      const packet = JSON.parse(raw);
      seen.push(packet);
      if (packet.op === 1) this.reply({ op: 2, d: { negotiatedRpcVersion: 1 } });
      if (packet.op === 6) this.reply({ op: 7, d: { ...packet.d, requestStatus: { result: true }, responseData: idleStream } });
    }
    close() {}
  }
  const socket = new MockSocket();
  const obs = new ObsReadOnly(4_455, (address) => {
    assert.equal(address, 'ws://127.0.0.1:4455');
    socket.reply({ op: 0, d: { rpcVersion: 2, authentication: { salt: 'salt', challenge: 'challenge' } } });
    return socket;
  });
  await obs.identify('password');
  assert.deepEqual(seen[0], {
    op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, authentication: 'zTM5ki6L2vVvBQiTG9ckH1Lh64AbnCf6XZ226UmnkIA=' },
  });
  await assert.rejects(obs.request('StartStream'), /read-only/);
  await assert.rejects(obs.request('SetInputMute'), /read-only/);
  assert.deepEqual(await obs.request('GetStreamStatus'), idleStream);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].op, 6);
});

test('status polling fails closed when OBS starts streaming inside the action window', async () => {
  const { guardedPrompt } = await runner;
  let streamReads = 0;
  const obs = { async request(name) {
    if (name === 'GetRecordStatus') return privateRecording;
    streamReads += 1;
    return streamReads === 1 ? idleStream : { ...idleStream, outputActive: true };
  } };
  let armed = false;
  await assert.rejects(guardedPrompt(obs, waitForAbort, {
    message: '', expected: 'done', windowMs: 3_000, onArmed: () => { armed = true; },
  }), /streaming or reconnecting/);
  assert.equal(armed, true);
});

test('action windows fail closed on timeout, timeline reset, and missing recording', async () => {
  const { guardedPrompt } = await runner;
  await assert.rejects(guardedPrompt(mockStatus(), waitForAbort, {
    message: '', expected: 'done', windowMs: 5,
  }), /expired/);
  await assert.rejects(guardedPrompt({ async request(name) {
    if (name === 'GetStreamStatus') return idleStream;
    this.recordReads = (this.recordReads ?? 0) + 1;
    return { ...privateRecording, outputDuration: this.recordReads === 1 ? 12_000 : 1_000 };
  } }, async () => 'done', { message: '', expected: 'done', windowMs: 5 }), /timeline reset/);
  await assert.rejects(guardedPrompt(mockStatus(idleStream, { ...privateRecording, outputPaused: true }), async () => {
    assert.fail('unsafe action was prompted');
  }, { message: '', expected: 'done', windowMs: 5 }), /unpaused/);
});

test('every case runs 100 OBS guard simulations with deterministic status permutations', async (t) => {
  const { cases, guardedPrompt } = await runner;
  const states = [
    [idleStream, privateRecording, true],
    [{ ...idleStream, outputActive: true }, privateRecording, false],
    [{ ...idleStream, outputReconnecting: true }, privateRecording, false],
    [{ outputActive: false }, privateRecording, false],
    [idleStream, { ...privateRecording, outputActive: false }, false],
    [idleStream, { ...privateRecording, outputPaused: true }, false],
    [idleStream, { ...privateRecording, outputDuration: undefined }, false],
  ];
  for (const name of Object.keys(cases)) {
    await t.test(name, async () => {
      for (let index = 0; index < 100; index += 1) {
        const [stream, recording, expectedToArm] = states[index % states.length];
        const obs = mockStatus(stream, recording);
        let armCount = 0;
        const outcome = guardedPrompt(obs, async () => 'done', {
          message: name, expected: 'done', windowMs: 1_000, onArmed: () => { armCount += 1; },
        });
        if (expectedToArm) assert.equal((await outcome).obs_recording_elapsed_ms, 12_000);
        else await assert.rejects(outcome);
        assert.equal(armCount, Number(expectedToArm));
      }
    });
  }
});

test('metadata preserves missing measurements and rejects guessed or identifying inputs', async () => {
  const { readMetadata } = await runner;
  const valid = { ep_version: '1.3.1', ep_commit: 'a'.repeat(40), build_type: 'dev-checkout', shared_mode: true,
    mic_endpoint_alias: 'MIC_A', program_endpoint_alias: 'PROGRAM_A' };
  assert.equal(readMetadata(valid).program_backend_sample_rate_hz, null);
  assert.throws(() => readMetadata({ ...valid, ep_commit: '0'.repeat(40) }), /ep_commit/);
  assert.throws(() => readMetadata({ ...valid, shared_mode: false }), /shared audio mode/);
  assert.throws(() => readMetadata({ ...valid, shared_mode: null }), /shared audio mode/);
  assert.throws(() => readMetadata({ ...valid, mic_endpoint_alias: 'User\'s USB 23456' }), /alias/);
  assert.throws(() => readMetadata({ ...valid, obs_password: 'secret' }), /Unexpected metadata/);
  assert.throws(() => readMetadata({ ...valid, program_backend_sample_rate_hz: 48_000 }), /measurement method/);
  assert.equal(readMetadata({ ...valid, program_backend_sample_rate_hz: 48_000,
    backend_measurement_method: 'WASAPI ETW' }).program_backend_sample_rate_hz, 48_000);
});
