'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const source = file => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8').replace(/\r\n/g, '\n');
const playback = source('app-playback.js');

test('獨佔伴奏 worklet 以 480 幀一包跨區塊轉 S16LE，保持聲道、靜音及樣本次序', () => {
  let Worklet;
  const packets = [];
  vm.runInNewContext(source('exclusive-music-worklet.js'), {
    AudioWorkletProcessor: class {
      constructor() { this.port = { postMessage: (pcm, transfer) => {
        assert.equal(transfer[0], pcm);
        packets.push(new DataView(structuredClone(pcm, {transfer})));
      }}; }
    },
    registerProcessor: (name, ctor) => { assert.equal(name, 'exclusive-music'); Worklet = ctor; },
  });
  const worklet = new Worklet();
  function render(n, ...channels) {
    const output = new Float32Array(n);
    assert.equal(worklet.process([channels], [[output]]), true);
    assert.ok(output.every(x => x === 0));
  }
  render(128, new Float32Array(128).fill(1.1), new Float32Array(128).fill(-1.1));
  render(128, new Float32Array(128).fill(0.5));
  render(128, new Float32Array(128).fill(NaN));
  assert.equal(packets.length, 0);
  render(128, new Float32Array(128).fill(-0.5));
  render(448);
  assert.deepEqual(packets.map(p => p.byteLength), [1920,1920]);
  function frame(p, i) {
    return [packets[p].getInt16(i*4, true), packets[p].getInt16(i*4+2, true)];
  }
  assert.deepEqual(frame(0, 127), [32767,-32768]);
  assert.deepEqual(frame(0, 128), [16384,16384]);
  assert.deepEqual(frame(0, 256), [0,0]);
  assert.deepEqual(frame(0, 479), [-16384,-16384]);
  assert.deepEqual(frame(1, 31), [-16384,-16384]);
  assert.deepEqual(frame(1, 32), [0,0]);
  worklet.port.onmessage({data:'stop'});
  assert.equal(worklet.process([[]], [[]]), false);
});

function fixture(sampleRate=48000) {
  const taps = [], converters = [], sent = [], faults = [], timers = new Set();
  function node(context) {
    return {
      context, outputs:new Set([context.destination]),
      connect(to) { this.outputs.add(to); }, disconnect(to) { this.outputs.delete(to); },
    };
  }
  class Context {
    constructor(options={}) {
      this.sinkId = options.sinkId || 'original';
      this.sampleRate = options.sampleRate || sampleRate;
      this.state = 'running';
      this.destination = {};
      this.loads = 0;
      this.audioWorklet = {addModule:async url => {
        assert.equal(url, '/js/exclusive-music-worklet.js');
        ++this.loads;
      }};
      if (options.sinkId) converters.push(this);
    }
    async setSinkId(id) { this.sinkId = id; }
    async close() { this.state = 'closed'; }
    createMediaStreamDestination() {
      this.track = {stop() { this.stopped = true; }};
      return {stream:{getTracks:() => [this.track]}};
    }
    createMediaStreamSource(stream) { assert.ok(stream.getTracks().length); return node(this); }
  }
  const st = new Context(), fallback = new Context();
  const stGain = node(st), dry = node(fallback), wet = node(fallback);
  const env = {
    window:{electronVocal:{}}, AudioContext:Context, dualSinkApplyChain:Promise.resolve(),
    isPlaying:false, useST:true, stActive:() => env.useST, stInitChain:() => true, stGain,
    dualAudioModeEnabled:false, dualRoutingWired:false, initAudioProcessorOnce() {},
    AudioProcessor:{getMusicOutputs:() => [dry,wet]},
    AppShared:{showToast:message => faults.push(message)},
    AudioWorkletNode:class {
      constructor(context, name) {
        assert.equal(name,'exclusive-music');
        assert.equal(context.sampleRate,48000);
        taps.push(this);
        this.port={postMessage(){},close(){}};
      }
      connect() { queueMicrotask(() => this.port.onmessage?.({data:0})); }
      disconnect() { this.closed = true; }
    },
    performance, setTimeout,
    setInterval(fn) { timers.add(fn); return fn; },
    clearInterval(fn) { timers.delete(fn); },
  };
  vm.createContext(env);
  const begin = playback.indexOf('  function createExclusiveMusic()');
  const end = playback.indexOf('  // 供其他模組',begin);
  assert.ok(begin > 0 && end > begin);
  vm.runInContext(playback.slice(begin,end) + playback.match(/  async function setDualAudioMode\(enabled\) \{[^]*?\n  \}/)[0],env);
  const api = env.window.ExclusiveMusic;
  const start = () => api.start(packet => sent.push(packet), msg => faults.push(msg));
  return {env, st, fallback, taps, sent, faults, api, start, converters, timers, stGain, dry, wet};
}

test('獨佔伴奏可先開再播放，只送當前播放鏈，停用後保留原接線與裝置', async () => {
  const f = fixture();
  await f.start();
  assert.equal(f.st.sinkId.type,'none');
  assert.equal(f.fallback.sinkId.type,'none');
  assert.equal(f.converters.length,0);
  const [a,b] = f.taps.map(n => n.port.onmessage);
  a({data:0});
  f.env.isPlaying = true;
  a({data:1}); b({data:2});
  f.env.useST = false;
  a({data:3}); b({data:4});
  f.env.isPlaying = false;
  b({data:5});
  assert.deepEqual(f.sent,[1,4]);
  assert.equal(await f.env.setDualAudioMode(true),false);
  assert.match(f.faults[0],/獨佔監聽/);
  await f.api.stop();
  await f.api.stop();
  assert.equal(f.api.active,false);
  assert.equal(f.timers.size,0);
  assert.equal(f.st.sinkId,'original');
  assert.equal(f.fallback.sinkId,'original');
  for (const output of [f.stGain,f.dry,f.wet]) assert.deepEqual([...output.outputs],[output.context.destination]);
  await f.start();
  f.env.isPlaying = true;
  b({data:6});
  assert.deepEqual(f.sent,[1,4]);
  assert.equal(f.st.loads,1);
  assert.equal(f.fallback.loads,1);
  await f.api.stop();
});

test('非 48 kHz 圖由無聲 MediaStream 轉換，離開釋放暫用音軌及轉換器', async () => {
  const f = fixture(44100);
  await f.start();
  assert.equal(f.converters.length,1);
  assert.equal(f.converters[0].sinkId.type,'none');
  assert.equal(f.converters[0].loads,1);
  await f.api.stop();
  assert.equal(f.converters[0].state,'closed');
  assert.equal(f.st.track.stopped,true);
  assert.equal(f.fallback.track.stopped,true);
});

test('雙路衝突、裝置切換失敗、啟動中取消均不留下靜音裝置', async () => {
  const f = fixture();
  f.env.dualAudioModeEnabled = true;
  await assert.rejects(f.start(),/雙路輸出/);
  assert.equal(f.taps.length,0);
  f.env.dualAudioModeEnabled = false;
  const set = f.fallback.setSinkId;
  f.fallback.setSinkId = async id => { if (id.type) throw new DOMException('device','NotAllowedError'); };
  await assert.rejects(f.start(),/一般監聽/);
  assert.ok(f.taps.every(n => n.closed));
  assert.equal(f.st.sinkId,'original');
  assert.equal(f.api.active,false);
  f.fallback.setSinkId = set;
  const opening = f.start();
  const closing = f.api.stop();
  await assert.rejects(opening,/取消/);
  await closing;
  assert.equal(f.api.active,false);
  assert.equal(f.st.sinkId,'original');
  assert.equal(f.fallback.sinkId,'original');
});

test('音訊中斷只通知一次並停止送資料', async () => {
  const f = fixture();
  await f.start();
  f.env.isPlaying = true;
  f.st.state = 'suspended';
  for (const tick of f.timers) tick();
  f.taps[0].onprocessorerror();
  f.taps[0].port.onmessage({data:4});
  assert.equal(f.faults.length,1);
  assert.match(f.faults[0],/中斷/);
  assert.deepEqual(f.sent,[]);
  await f.api.stop();
});

test('降級播放器的 Tone.js 包裝節點只分接乾濕增益的最終輸出', () => {
  const gains = [];
  let sources = 0;
  const param = () => ({ setValueAtTime() {}, setTargetAtTime() {} });
  const ctx = {
    currentTime:0, destination:{},
    createMediaElementSource() { sources++; return {connect() {}}; },
    createGain() {
      const native = {context:ctx};
      gains.push(native);
      return {_nativeAudioNode:native, gain:param(), connect() {}};
    },
    createDynamicsCompressor:() => ({
      threshold:param(), knee:param(), ratio:param(), attack:param(), release:param(), connect() {},
    }),
  };
  const box = {
    window:{}, console:{log() {}},
    Tone:{
      context:{state:'running',rawContext:ctx}, connect() {},
      PitchShift:class { constructor() { this.wet = {}; } connect() {} },
    },
  };
  vm.runInNewContext(source('audio-processor.js'),box);
  const api = box.window.AudioProcessor;
  assert.equal(api.getMusicOutputs().length,0);
  const player = {};
  assert.ok(api.init(player));
  const [dry,wet] = api.getMusicOutputs();
  assert.equal(dry,gains.at(-2));
  assert.equal(wet,gains.at(-1));
  api.setPitch(2);
  api.init(player);
  assert.equal(sources,1);
  assert.equal(api.getMusicOutputs()[1],wet);
});
