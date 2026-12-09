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
