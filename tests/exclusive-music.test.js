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
    SocketClient:{on(){},send(){},sendWithCallback(){}},
    window:{electronVocal:{}}, AudioContext:Context, dualSinkApplyChain:Promise.resolve(), stCtx:st,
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
    performance, setTimeout, clearTimeout,
    setInterval(fn) { timers.add(fn); return fn; },
    clearInterval(fn) { timers.delete(fn); },
  };
  const observed = [];
  const track = {id:'fixture',entryId:'fixture-1'};
  Object.assign(env,{stCtx:st, state:{playlist:[track],currentTrackIndex:0}, loadedTrackEntryId:track.entryId,
    practiceSourceEntryId:track.entryId, stReady:true, separationCompLatencySec:0,
    dualHeadphoneDeviceId:'',dualStreamDeviceId:'',dualHeadphoneDelay:null, observed,
    SoundTouchEngine:{getPlaybackSnapshot:()=>({valid:true,playing:false,generation:1,sourceTime:0}),getDuration:()=>90,
      subscribePlayback:()=>()=>{}}});
  vm.createContext(env);
  const from=playback.indexOf('  const practicePlaybackSubscribers'),to=playback.indexOf('  function subscribePracticePlaybackBoundary(',from);
  assert.ok(from>=0&&to>from);
  vm.runInContext(playback.slice(from,to)+'\nsubscribePracticePlayback(s=>observed.push(s));',env);
  const begin = playback.indexOf('  function createExclusiveMusic()');
  const end = playback.indexOf('  // 供其他模組',begin);
  assert.ok(begin > 0 && end > begin);
  const monitorCode = playback.slice(playback.indexOf('  const dualMonitorWrites'),playback.indexOf('\n  /**\n   * 將裝置切換'));
  vm.runInContext(monitorCode + playback.slice(begin,end) + playback.match(/  async function setDualAudioMode\(enabled\) \{[^]*?\n  \}/)[0],env);
  const api = env.window.ExclusiveMusic;
  const start = () => api.start(packet => sent.push(packet), msg => faults.push(msg));
  return {env, st, fallback, taps, sent, faults, api, start, converters, timers, stGain, dry, wet, observed};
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

// Use the routing functions behind the Settings toggle and the mixer's exclusive button.
// Requests on this simulated device settle strictly FIFO; only the return to default is delayed.
test('離開雙路後立即開關獨佔監聽，還原已完成的輸出選擇而非舊耳機', async () => {
  for (const outcome of ['success','cancel','device rejects reset','reset stalls']) {
    const f = fixture();
    Object.assign(f.env, {
      clearOutputIssue() {}, state:{playlist:[],currentTrackIndex:-1}, localStorage:{setItem() {}},
      dualAudioModeEnabled:true, dualRoutingWired:true, dualSinkGeneration:1,
      dualSinkAppliedKey:'old', dualSinkPendingKey:'', dualSinkReadyPromise:null,
      stCtx:f.st, dualStreamAudioEl:null, dualStreamDelay:null, vocalsDelay:null, stopDualAudioClickTest() {},
    });
    const begin = playback.indexOf('  function wireDualRouting(active)');
    vm.runInContext(playback.slice(begin,playback.indexOf('  /** 手動同步偏移',begin)),f.env);
    let release, first = true, fifo = Promise.resolve();
    const delay = new Promise(r => { release = r; });
    f.st.sinkId = 'old-headphones';
    f.st.setSinkId = id => {
      const run = fifo.then(async () => {
        if (first && id === '') {
          first = false;
          await delay;
          if (outcome === 'device rejects reset') throw new Error('no default');
        }
        f.st.sinkId = id;
      });
      fifo = run.catch(() => {});
      return run;
    };

    await f.env.setDualAudioMode(false);
    let expire;
    if (outcome === 'reset stalls') {
      f.env.setTimeout = (cb, ms) => { assert.equal(ms,5000); expire = cb; return 1; };
      f.env.clearTimeout = () => {};
    }
    const opening = f.start();
    await new Promise(resolve => setImmediate(resolve));
    if (expire) {
      expire();
      await assert.rejects(opening,/一般監聽/);
      assert.equal(f.api.active,false);
      assert.equal(f.taps.length,0);
      release();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(f.st.sinkId,'');
      assert.deepEqual(f.sent,[]);
      continue;
    }
    assert.notEqual(outcome,'reset stalls');
    const closing = outcome === 'cancel' ? f.api.stop() : null;
    release();
    if (closing) { await assert.rejects(opening,/取消/); await closing; }
    else { await opening; await f.api.stop(); }
    assert.equal(f.st.sinkId, outcome === 'device rejects reset' ? 'old-headphones' : '',outcome);
    assert.equal(f.fallback.sinkId,'original');
    assert.equal(f.api.active,false);
    assert.deepEqual(f.sent,[]);
  }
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

test('confirmed exclusive sink-kind changes immediately invalidate a paused practice profile without waiting for position',async()=>{
 const Calibration=require('../public/js/practice/practice-calibration');
 const f=fixture();
 f.st.sinkId='';
 f.env.notifyPracticePlayback(); // ordinary default before the exclusive session
 const devices=[{kind:'audiooutput',deviceId:'default',groupId:'g'},{kind:'audiooutput',deviceId:'speaker-a',groupId:'g'}];
 let saved;
 const p=Calibration.createProfiles({save:v=>{saved=v}});
 const select=s=>{
   assert.equal(s.playing,false);
   return p.select({micId:'mic-a',outputId:Calibration.outputIdentity(s.outputSignature,devices),
     route:s.outputSignature,sampleRate:48000,contextSampleRate:48000})
 };
 select(f.observed.at(-1));p.remember(170,'manual');
 const token=p.token(),n=f.observed.length;
 await f.start();
 assert.equal(f.observed.length,n+1,'only the current SoundTouch context sends a notification');
 assert.equal(f.observed.at(-1).outputSignature,'[null,false,"","",0]');
 assert.equal(select(f.observed.at(-1)),true);
 assert.equal(p.remember(220,'acoustic',token),false,'old completed calibration no longer belongs to this route');
 assert.equal(p.remember(370,'manual'),true);
 await f.api.stop();
 await f.api.stop();
 assert.equal(f.observed.length,n+2,'restoration sends one notification and repeated Stop sends none');
 assert.equal(f.observed.at(-1).outputSignature,'["",false,"","",0]');
 assert.equal(select(f.observed.at(-1)),true);
 assert.equal(p.state().ms,170);
 assert.equal(saved.profiles[0].ms,170);
 assert.equal(saved.fallback.ms,370);
 assert.deepEqual(f.sent,[],'paused audio does not get sent or started by the notice');
});

test('only confirmed current context changes notify on failed startup, fallback restoration or stale context',async()=>{
 {
   const f=fixture(),n=f.observed.length;
   const set=f.fallback.setSinkId.bind(f.fallback);
   f.fallback.setSinkId=async id=>{if(id?.type)throw Error('fixture denied');await set(id)};
   await assert.rejects(f.start(),/fixture denied/);
   assert.deepEqual(f.observed.slice(n).map(s=>JSON.parse(s.outputSignature)[0]),[null,'original']);
 }
 {
   const f=fixture(),n=f.observed.length;
   await f.start();
   const set=f.st.setSinkId.bind(f.st);
   f.st.setSinkId=async id=>{if(id==='original')throw Error('fixture old device denied');await set(id)};
   await assert.rejects(f.api.stop(),/無法恢復原本的音訊輸出/);
   assert.deepEqual(f.observed.slice(n).map(s=>JSON.parse(s.outputSignature)[0]),[null,'']);
 }
 {
   const f=fixture(),n=f.observed.length;
   await f.start();
   f.st.setSinkId=async()=>{throw Error('fixture no device')};
   await assert.rejects(f.api.stop(),/無法恢復原本的音訊輸出/);
   assert.deepEqual(f.observed.slice(n).map(s=>JSON.parse(s.outputSignature)[0]),[null],
     'failure to restore any physical sink never implies exit from no-output');
 }
 {
   const f=fixture(),n=f.observed.length;
   let reached,release;
   const ready=new Promise(resolve=>{reached=resolve}),gate=new Promise(resolve=>{release=resolve});
   const set=f.st.setSinkId.bind(f.st);
   f.st.setSinkId=async id=>{if(id?.type){reached();await gate}await set(id)};
   const opening=f.start();await ready;
   f.env.stCtx={sinkId:'replacement',sampleRate:48000};
   release();await opening;await f.api.stop();
   assert.equal(f.observed.length,n,'a delayed old graph cannot notify for a replacement context');
 }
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
