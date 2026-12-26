'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('./practice-pitch-probe');
const { loadSignalsmith } = require('./helpers/playback-worklet-harness');

function fixture({ signalsmith = true, audio: source, sampleRate = 48000, transferLoad } = {}) {
  let Processor;
  const scope = vm.createContext({ Float32Array, Float64Array, Math, Number, sampleRate, currentFrame: 0,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {} }; } },
    registerProcessor(name, Type) { assert.equal(name, 'soundtouch-processor'); Processor = Type; },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/vendor/soundtouch-worklet.js'), 'utf8'), scope);
  if (signalsmith) loadSignalsmith(scope);
  const nodes = [];
  const context = { sampleRate, currentTime: 0, state: 'running',
    audioWorklet: { async addModule() {} },
    async decodeAudioData() {
      const audio = source ?? Float32Array.from({ length: sampleRate * 6 }, (_, i) => .15 * Math.sin(2 * Math.PI * 440 * i / sampleRate));
      return { duration: audio.length / sampleRate, sampleRate, numberOfChannels: 1, getChannelData() { return audio; } };
    },
  };
  class Node {
    constructor() {
      this.connected = false;
      this.disconnected = false;
      this.processor = new Processor(); this.messages = [];
      this.port = {
        postMessage: (data, transfer) => this.processor.port.onmessage({
          data: data.type === 'load' && transferLoad ? transferLoad(data, transfer) : data,
        }),
        closed: false, close() { this.closed = true; }, onmessage: null,
      };
      this.processor.port.postMessage = data => { this.messages.push(data); this.port.onmessage?.({ data }); };
      nodes.push(this);
    }
    connect() { this.connected = true; }
    disconnect() { this.connected = false; this.disconnected = true; }
  }
  const main = vm.createContext({ window: {}, AudioWorkletNode: Node, console, performance, AbortController,
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }),
    setInterval: () => 1, clearInterval() {}, setTimeout, clearTimeout,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/soundtouch-engine.js'), 'utf8'), main);
  function create(options) { const engine = main.window.createSoundTouchEngine(options); engine.attach(context, {}); return engine; }
  function render(count = 1) {
    const audio = new Map(nodes.map(n => [n, []]));
    for (let i = 0; i < count; i++) {
      scope.currentFrame = Math.round(context.currentTime * sampleRate);
      for (const node of nodes) {
        const left = new Float32Array(128), right = new Float32Array(128);
        if (node.connected) node.processor.process([], [[left, right]]);
        audio.get(node).push(...left);
      }
      context.currentTime = (scope.currentFrame + 128) / sampleRate;
    }
    return nodes.map(node => Float32Array.from(audio.get(node)));
  }
  return { create, render, context, nodes };
}

test('PCM handoff transfers only whole isolated channels and keeps the old copy fallback', async () => {
  const whole = () => Float32Array.of(.25, -.5, .75);
  for (const kind of ['mono', 'stereo', 'subarray', 'shared-backing', 'clone-error', 'broken-port']) {
    const slab = Float32Array.of(99, .25, -.5, .75, 42);
    const left = kind === 'subarray' ? slab.subarray(1, 4) : whole();
    const right = kind === 'mono' ? left : kind === 'shared-backing' ? new Float32Array(left.buffer) : whole().reverse();
    const expected = [Array.from(left), Array.from(right)];
    let attempts = 0;
    const f = fixture({ transferLoad(data, transfer) {
      attempts++;
      if (kind === 'broken-port') throw new DOMException('closed', 'InvalidStateError');
      if (kind === 'clone-error' && data.left.buffer === left.buffer) throw new DOMException('unsupported', 'DataCloneError');
      assert.equal(transfer.length, kind === 'mono' ? 1 : 2);
      const received = structuredClone(data, { transfer });
      assert.deepEqual([Array.from(received.left), Array.from(received.right)], expected);
      return received;
    } });
    f.context.decodeAudioData = async () => ({ sampleRate: 48000, duration: 3 / 48000,
      numberOfChannels: kind === 'mono' ? 1 : 2, getChannelData: i => i ? right : left });
    const e = f.create();
    assert.equal(await e.load('/fixture', { backend: 'soundtouch' }), kind !== 'broken-port', kind);
    assert.equal(e.isReady(), kind !== 'broken-port', kind);
    const direct = kind === 'mono' || kind === 'stereo';
    assert.equal(left.byteLength, direct ? 0 : 12, kind);
    assert.equal(right.byteLength, direct ? 0 : 12, kind);
    assert.equal(attempts, kind === 'clone-error' ? 2 : 1, kind);
    assert.deepEqual(Array.from(slab), [99, .25, -.5, .75, 42]);
    await e.dispose();
  }
});

test('Signalsmith playback clock reports rendered output rather than prefetch', async () => {
  const f = fixture(), engine = f.create();
  engine.setPitch(3); assert.equal(await engine.load('/tone'), true); engine.play(0);
  const output = f.render(8)[0];
  const state = engine.getPlaybackSnapshot(), report = f.nodes[0].messages.at(-1);
  assert.equal(state.valid, true);
  assert.equal(report.position, 1024);
  assert.equal(f.nodes[0].messages[0].backend, 'signalsmith');
  assert.ok(report.prefetchedPosition > report.position);
  assert.ok(Math.abs(state.sourceTime - 1024 / 48000) < 1e-9);
  assert.equal(state.effectiveContextTime, 1024 / 48000);
  assert.equal(state.audioContext, f.context);
  assert.ok(output.some(value => Math.abs(value) > .01));
});

test('scheduled DSP acknowledgements preserve historical pitch and tempo until their render frame', async () => {
  const f = fixture(), engine = f.create();
  await engine.load('/tone'); engine.play(0); f.render(80);
  const start = engine.getPlaybackSnapshot();
  const atFrame = Math.round(f.context.currentTime * 48000) + 128 * 8;
  engine.setPitch(3, atFrame); engine.setTempo(.75, atFrame);
  assert.equal(engine.getPlaybackSnapshot().pitchShift, 0, 'requested UI state cannot become effective early');
  const before = f.render(8)[0];
  assert.equal(engine.getPlaybackSnapshot().pitchShift, 0);
  const output = f.render(50)[0], state = engine.getPlaybackSnapshot();
  assert.ok(Math.abs(output[0] - before[before.length - 1]) < 1e-7, 'parameter reset de-clicks the output boundary');
  assert.equal(state.pitchShift, 3); assert.equal(state.playbackRate, .75);
  assert.equal(state.generation, start.generation, 'key and tempo changes are within the same take');
  const applied = f.nodes[0].messages.find(message => message.contextFrame === atFrame && message.pitchSemitones === 3 && message.tempo === .75);
  assert.ok(applied, 'both parameters acknowledge the same actual render quantum');
  const detected = Core.detectPitch(output.subarray(1024), 48000);
  assert.ok(detected.voiced && Math.abs(detected.midi - 72) < .15, JSON.stringify(detected));
  assert.ok(Math.abs((state.sourceTime - applied.position / 48000) - (state.effectiveContextTime - atFrame / 48000) * .75) < 1e-8);
});

test('two stems use the same scheduled quantum and output cursor after key, speed and seek', async () => {
  const f = fixture(), first = f.create(), second = f.create({ preserveFormants: true });
  await Promise.all([first.load('/tone-a'), second.load('/tone-b')]);
  const at = first.scheduleFrame(.05);
  first.play(1, at); second.play(1, at); f.render(40);
  const next = first.scheduleFrame(.05);
  first.setPitch(-2, next); second.setPitch(-2, next);
  first.setTempo(1.25, next); second.setTempo(1.25, next);
  const quanta = Math.ceil((next - Math.round(f.context.currentTime * 48000)) / 128);
  f.render(quanta);
  for (const node of f.nodes) {
    const renderer = node.processor._renderer;
    assert.equal(renderer.standby.remaining, 0, 'preroll finishes before the two stems apply the scheduled change');
    assert.equal(renderer.pitch, 0);
  }
  f.render(16);
  const seekAt = first.scheduleFrame(.05);
  first.seek(3, seekAt); second.seek(3, seekAt); f.render(40);
  const a = first.getPlaybackSnapshot(), b = second.getPlaybackSnapshot();
  assert.equal(a.sourceTime, b.sourceTime); assert.equal(a.effectiveContextTime, b.effectiveContextTime);
  assert.equal(a.pitchShift, -2); assert.equal(b.pitchShift, -2);
  assert.equal(a.playbackRate, 1.25); assert.equal(b.playbackRate, 1.25);
  assert.ok(a.generation > 1 && b.generation > 1);
});

test('ten A–B loops keep the two audible clocks aligned and render the new position after every seek', async () => {
  const f = fixture(), a = f.create(), b = f.create({ preserveFormants: true });
  await Promise.all([a.load('/instrumental'), b.load('/vocals')]);
  for (const engine of [a, b]) {
    engine.setPitch(-8);
    engine.setTempo(1.25);
    engine.play(1, a.scheduleFrame(.05));
  }
  f.render(42);
  for (let loop = 0; loop < 10; loop++) {
    const before = a.getPlaybackSnapshot().generation;
    const frame = a.scheduleFrame(.05);
    a.seek(1, frame);
    b.seek(1, frame);
    const audio = f.render(60);
    const aState = a.getPlaybackSnapshot(), bState = b.getPlaybackSnapshot();
    assert.equal(aState.generation, before + 1);
    assert.equal(aState.sourceTime, bState.sourceTime);
    assert.equal(aState.effectiveContextTime, bState.effectiveContextTime);
    assert.ok(aState.sourceTime >= 1 && aState.sourceTime < 1.15);
    for (const channel of audio) {
      const note = Core.detectPitch(channel.subarray(4096), 48000);
      assert.ok(note.voiced && Math.abs(note.midi - 61) < .2, JSON.stringify(note));
    }
  }
});

test('pause, resume, seek and disposal publish effective generations and release subscriptions', async () => {
  const f = fixture(), engine = f.create(), observed = [];
  const unsubscribe = engine.subscribePlayback(state => observed.push(state));
  await engine.load('/tone'); engine.play(0); f.render(20);
  const initial = engine.getPlaybackSnapshot();
  engine.pause(); f.render(1);
  const paused = engine.getPlaybackSnapshot();
  assert.equal(paused.playing, false);
  f.render(15); assert.equal(engine.getPlaybackSnapshot().sourceTime, paused.sourceTime);
  engine.seek(2); f.render(1);
  assert.ok(engine.getPlaybackSnapshot().generation > initial.generation);
  engine.play(); f.render(8); assert.equal(engine.getPlaybackSnapshot().playing, true);
  assert.ok(engine.getPlaybackSnapshot().sourceTime >= 2);
  const count = observed.length; unsubscribe(); engine.pause(); f.render(1);
  assert.equal(observed.length, count);
  engine.dispose(); assert.equal(engine.getPlaybackSnapshot().valid, false);
});

test('real final audio survives EOF at both extreme keys and every boundary speed', async () => {
  for (const key of [-12, 0, 12]) for (const tempo of [.5, 1, 1.5]) {
    const f = fixture(), engine = f.create();
    engine.setPitch(key); engine.setTempo(tempo);
    await engine.load('/tone'); engine.play(0);
    const output = f.render(Math.ceil((6 / tempo + .05) * 48000 / 128))[0];
    const positions = f.nodes[0].messages.filter(message => message.type === 'position');
    assert.ok(positions.every((message, i) => i === 0 || message.contextFrame >= positions[i - 1].contextFrame), 'partial final quantum cannot publish a backward clock');
    const final = positions.at(-1);
    assert.equal(final.playing, false, `key=${key},tempo=${tempo}`);
    assert.equal(final.position, 6 * 48000);
    assert.ok(Math.abs(final.contextFrame / 48000 - 6 / tempo) <= 128 / 48000);
    const nearEnd = output.subarray(Math.floor((6 / tempo - .2) * 48000), Math.floor((6 / tempo - .07) * 48000));
    const pitch = Core.detectPitch(nearEnd, 48000);
    assert.ok(pitch.voiced && Math.abs(pitch.midi - (69 + key)) < .15, `key=${key},tempo=${tempo}: ${JSON.stringify(pitch)}`);
    assert.ok(output.subarray(Math.ceil(6 / tempo * 48000)).every(value => value === 0));
  }
});

function magnitude(samples, hz, sampleRate) {
  let real = 0, imaginary = 0;
  for (let i = 0; i < samples.length; i++) {
    const phase = 2 * Math.PI * hz * i / sampleRate;
    const sample = samples[i] * (1 - Math.cos(2 * Math.PI * i / samples.length));
    real += sample * Math.cos(phase);
    imaginary += sample * Math.sin(phase);
  }
  return 2 * Math.hypot(real, imaginary) / samples.length;
}

test('large pitch shifts suppress the SoundTouch alias and imaging while retaining the low musical tone', async () => {
  const sampleRate = 48000;
  for (const [key, high, artifact, expected] of [[12, 18000, 12000, 2000], [-12, 10000, 19000, 500]]) {
    const audio = Float32Array.from({ length: sampleRate * 2 }, (_, i) => {
      const phase = 2 * Math.PI * i / sampleRate;
      return .15 * Math.sin(phase * 1000) + .35 * Math.sin(phase * high);
    });
    const render = async signalsmith => {
      const f = fixture({ audio, signalsmith, sampleRate }), engine = f.create();
      engine.setPitch(key);
      assert.equal(await engine.load('/tone'), true);
      assert.equal(f.nodes[0].messages[0].backend, signalsmith ? 'signalsmith' : 'soundtouch');
      engine.play(0);
      return f.render(570)[0].subarray(48000, 72000);
    };
    const [original, candidate] = await Promise.all([render(false), render(true)]);
    const fundamental = magnitude(candidate, expected, sampleRate);
    assert.ok(fundamental > .04, `key ${key}: musical tone amplitude ${fundamental}`);
    const baseline = magnitude(original, artifact, sampleRate);
    assert.ok(baseline > .01, 'old engine reproduces the audible alias or image');
    const residue = magnitude(candidate, artifact, sampleRate);
    assert.ok(residue < baseline / 100, `key ${key}: expected 40 dB of suppression (${baseline} → ${residue})`);
  }
});

test('original key and tempo render the source samples unchanged', async () => {
  const audio = Float32Array.from({ length: 4096 }, (_, i) => ((i * 31 % 257) - 128) / 256);
  const f = fixture({ audio }), engine = f.create();
  assert.equal(await engine.load('/dry'), true);
  engine.play(0);
  const output=f.render(32)[0];
  assert.deepEqual(output.subarray(64), audio.subarray(64));
  assert.equal(output[0],0);
});

test('ESP-033: backend reporting reflects fallback and explicit shared SoundTouch selection',async()=>{
  const fallback=fixture({signalsmith:false}), first=fallback.create();
  assert.equal(await first.load('/fallback'),true);assert.equal(first.getBackend(),'soundtouch');
  const main=fixture(),a=main.create(),b=main.create({preserveFormants:true});
  await Promise.all([a.load('/a',{backend:'soundtouch'}),b.load('/b',{backend:'soundtouch'})]);
  assert.equal(a.getBackend(),'soundtouch');assert.equal(a.getBackend(),b.getBackend());
});
test('ESP-031: pause fades without advancing the source clock and resume fades back in',async()=>{
  const f=fixture({audio:new Float32Array(4096).fill(1)}),engine=f.create();
  await engine.load('/constant');engine.play(0);f.render();const before=f.nodes[0].processor._outputPosition;
  engine.pause();const output=f.render()[0];assert.equal(f.nodes[0].processor._outputPosition,before);
  assert.equal(output[0],63/64);assert.equal(output[63],0);assert.ok(output.subarray(64).every(x=>x===0));
  engine.play();const resumed=f.render()[0];assert.equal(resumed[0],0);assert.equal(resumed[64],1);
});

test('stop rewinds once, cancels scheduled playback and fades while retaining reusable PCM', async () => {
  const f = fixture({ audio: new Float32Array(4096).fill(1) }), engine = f.create();
  await engine.load('/constant'); engine.play(0); f.render();
  engine.play(1, engine.scheduleFrame(.1));
  engine.stop();
  assert.equal(engine.isPlaying(), false);
  assert.equal(engine.getTime(), 0);
  const audio = f.render()[0], processor = f.nodes[0].processor;
  assert.equal(audio[0], 63 / 64); assert.equal(audio[63], 0);
  assert.equal(processor._outputPosition, 0);
  assert.equal(processor._pending.length, 0);
  assert.ok(processor._renderer);
  assert.equal(engine.isReady(), true);
  f.render(50); assert.equal(engine.isPlaying(), false);
  engine.play(); assert.equal(f.render()[0][0], 0);
});

test('dispose releases PCM immediately and disconnects only after its audible tail acknowledges', async () => {
  const f = fixture({ audio: new Float32Array(4096).fill(1) }), engine = f.create();
  await engine.load('/constant'); engine.play(0); f.render();
  const node = f.nodes[0], released = engine.dispose();
  assert.equal(engine.getPlaybackSnapshot().valid, false);
  assert.equal(node.processor._renderer, null);
  assert.equal(node.processor._preparedRenderer, null);
  assert.equal(node.connected, true);
  assert.equal(node.port.closed, false);
  const tail = f.render()[0];
  assert.equal(tail[0], 63 / 64); assert.equal(tail[63], 0);
  await released;
  assert.equal(node.disconnected, true); assert.equal(node.port.closed, true);
  assert.equal(node.messages.filter(message => message.type === 'disposed').length, 1);
  assert.equal(node.processor.process([], [[new Float32Array(128)]]), false);
});

test('replacement engines wait for the old context tail before connecting a new song', async () => {
  const f = fixture({ audio: new Float32Array(4096).fill(1) }), old = f.create(), next = f.create();
  await old.load('/old'); old.play(0); f.render();
  const released = old.dispose(), loading = next.load('/new');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.nodes.length, 1, 'shared context barrier also applies across engine instances');
  assert.equal(next.isReady(), false);
  const tail = f.render()[0];
  assert.equal(tail[63], 0);
  await released; assert.equal(await loading, true);
  next.play(0); const head = f.render()[1];
  assert.equal(head[0], 0); assert.equal(head[64], 1);
  assert.equal(f.nodes[0].disconnected, true);
});

test('suspended contexts and missing acknowledgements release ports within a bounded time', async () => {
  const f = fixture(), engine = f.create();
  await engine.load('/tone'); engine.play(0); f.render();
  f.context.state = 'suspended'; await engine.dispose();
  assert.equal(f.nodes[0].disconnected, true);
  f.context.state = 'running'; await engine.load('/tone'); engine.play(0); f.render();
  const started = performance.now(); await engine.dispose(); // Deliberately never render another quantum.
  assert.ok(performance.now() - started < 1000);
  assert.equal(f.nodes[1].disconnected, true);
});

test('retired vocal graph drains its compensation delay and cannot disconnect the next song', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('  function retireVocalsChain()');
  const end = source.indexOf('  /** 練唱示範', start);
  assert.ok(start > 0 && end > start);
  const retired = Array.from({ length: 4 }, () => ({ disconnected: false, disconnect() { this.disconnected = true; } }));
  let release;
  const released = new Promise(resolve => { release = resolve; });
  const timers = [];
  const scope = vm.createContext({
    vocalsTap: retired[0], vocalsGain: retired[1], vocalsMasterGain: retired[2], vocalsDelay: retired[3],
    vocalsSTEngine: { dispose: () => released }, vocalsLoadPromise: Promise.resolve(true),
    separationCompLatencySec: .006, stCtx: { sampleRate: 48000 },
    setTimeout: (callback, ms) => timers.push({ callback, ms }),
  });
  vm.runInContext(source.slice(start, end) + '\nretireVocalsChain();', scope);
  assert.equal(scope.vocalsSTEngine, null);
  assert.equal(retired.some(node => node.disconnected), false);
  const next = { disconnected: false, disconnect() { this.disconnected = true; } };
  scope.vocalsDelay = next;
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(timers.length, 1);
  assert.ok(timers[0].ms >= 9 && timers[0].ms < 20);
  assert.equal(retired.some(node => node.disconnected), false);
  timers[0].callback();
  assert.equal(retired.every(node => node.disconnected), true);
  assert.equal(next.disconnected, false);
});

test('stop and dispose bound sample discontinuities at eight phases on both real DSP backends', async () => {
  const sampleRate = 48000;
  for (const signalsmith of [false, true]) for (const key of [0, 3]) for (let phase = 0; phase < 8; phase++) {
    const audio = Float32Array.from({ length: sampleRate }, (_, i) => .15 * Math.sin(2 * Math.PI * (110 * i / sampleRate + phase / 8)));
    for (const action of ['stop', 'dispose']) {
      const f = fixture({ signalsmith, audio, sampleRate }), engine = f.create();
      engine.setPitch(key); await engine.load('/phase'); engine.play(0);
      const before = f.render(100)[0];
      const finished = engine[action]();
      const tail = f.render()[0];
      const samples = [before.at(-1), ...tail];
      let jump = 0;
      for (let i = 1; i < samples.length; i++) jump = Math.max(jump, Math.abs(samples[i] - samples[i - 1]));
      assert.ok(jump < .15 / 32, `${signalsmith ? 'signalsmith' : 'soundtouch'} key=${key} phase=${phase} ${action}: ${jump}`);
      assert.ok(tail.subarray(64).every(value => value === 0));
      if (action === 'dispose') await finished;
    }
  }
});

test('the panel drives both real stem engines at common frames despite skew in message delivery', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
  const extract = (start, end) => {
    const from = source.indexOf(start);
    const until = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && until > from, start);
    return source.slice(from, until);
  };
  const hooks = [
    extract('  function seekLoadedTrack(', '  // 這幾個只有播放相關程式碼會動'),
    extract('  function sepSharedFrame(', '  // SoundTouch 播放時'),
    extract('  function applyPitchAndSpeed()', '  /**\n   * 套用某首歌記憶'),
  ].join('\n');
  let seed = 0xf46951f0;
  const choose = (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * bound);
  };
  for (const signalsmith of [false, true]) {
    const f = fixture({ signalsmith });
    const master = f.create(), guide = f.create({ preserveFormants: true });
    await Promise.all([master.load('/instrumental'), guide.load('/vocals')]);
    const start = master.scheduleFrame(0.05);
    master.play(1, start); guide.play(1, start);
    f.render(40);
    const now = () => Math.round(f.context.currentTime * 48000);
    const queuedGuide = [];
    const volume = { duration: 6, readyState: 1 };
    const noOp = () => {};
    const sandbox = {
      useSoundTouch: true, stReady: true, separationActive: true,
      currentPitchShift: 0, currentPlaybackRate: 1, lastPlayTimeMs: 0,
      SoundTouchEngine: master, vocalsSTEngine: {}, audioPlayer: volume, audioProcessorReady: false,
      formatTime: String, setCurrentTime: noOp, setTotalTime: noOp, setProgressFill: noOp,
      cancelPendingAudioMetadataSeek: noOp, scheduleAudioMetadataSeek: noOp,
    };
    for (const method of ['seek', 'setPitch', 'setTempo']) {
      sandbox.vocalsSTEngine[method] = (...args) => queuedGuide.push({ method, args, sent: now() });
    }
    const panel = vm.runInNewContext(hooks + '\n({ seek: seekLoadedTrack, transform: applyPitchAndSpeed })', sandbox);
    for (let i = 0; i < 18; i += 1) {
      const before = master.getPlaybackSnapshot();
      const blocks = 2 + choose(7), pitch = choose(15) - 7, rate = 0.8 + choose(9) / 20;
      const position = (750 + choose(2900)) / 1000;
      const expectedFrame = master.scheduleFrame(0.05);
      sandbox.currentPitchShift = pitch;
      sandbox.currentPlaybackRate = rate;
      panel.transform();
      panel.seek(position, i % 2 ? { atFrame: expectedFrame } : {});
      assert.equal(volume.currentTime, position);
      assert.equal(volume.playbackRate, rate);
      assert.equal(sandbox.lastPlayTimeMs, position * 1000);
      assert.deepEqual(queuedGuide.map(({ method }) => method), ['setPitch', 'setTempo', 'seek']);
      assert.ok(queuedGuide.every(({ args, sent }) => args[1] === expectedFrame && sent < expectedFrame));
      f.render(blocks);
      for (const { method, args, sent } of queuedGuide.splice(0)) {
        assert.ok(now() - sent >= 256 && now() < expectedFrame, 'vocal messages are deliberately delivered later than master messages');
        guide[method](...args);
      }
      const extra = Math.ceil((expectedFrame - now()) / 128) + 16;
      const rendered = f.render(extra);
      const [first, second] = [master.getPlaybackSnapshot(), guide.getPlaybackSnapshot()];
      assert.deepEqual([first.sourceTime, first.effectiveContextTime, first.pitchShift, first.playbackRate], [
        second.sourceTime, second.effectiveContextTime, second.pitchShift, second.playbackRate,
      ]);
      assert.equal(first.pitchShift, pitch);
      assert.equal(first.playbackRate, rate);
      assert.ok(first.generation > before.generation);
      assert.ok(first.sourceTime >= position && first.sourceTime < position + 0.09);
      assert.ok(rendered.every((stereo) => stereo.some((sample) => Math.abs(sample) > .01)));
    }
  }
});

test('two-output calibration shares a graph pulse and stops scheduling after the reference is closed', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('  function applyDualSyncOffset(');
  const end = source.indexOf('  // 對外入口（UI 接線在 public/js/nav.js', start);
  assert.ok(start >= 0 && end > start);
  let seed = 0xd54eaf92;
  const choose = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * limit);
  };
  for (let run = 0; run < 48; run += 1) {
    const timers = new Map(), offsets = [], events = [], notifications = [];
    const nodes = [];
    const mkNode = (name) => {
      const node = {
        name, links: new Set(), gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        frequency: { value: 0 },
        connect(target) { this.links.add(target); }, disconnect() { this.links.clear(); },
        start(time) { events.push([name, 'start', time]); }, stop(time) { events.push([name, 'stop', time]); },
      };
      nodes.push(node);
      return node;
    };
    const gain = mkNode('master');
    const delay = (route) => ({ delayTime: { setTargetAtTime: (...values) => offsets.push([route, ...values]) } });
    const ctx = {
      currentTime: (1000 + choose(100000)) / 1000,
      createGain: () => mkNode('gain'), createOscillator: () => mkNode('osc'),
    };
    const sandbox = {
      Event, window: { dispatchEvent(event) { notifications.push(event.type); } },
      stCtx: ctx, stGain: gain, stInitChain() {},
      dualRoutingWired: false, dualSyncOffsetMs: 0, dualBackingDelayMs: 0, dualStreamDelay: delay('program'), dualHeadphoneDelay: delay('headphones'),
      setInterval(fn, time) { assert.equal(time, 1000); const id = Symbol(); timers.set(id, fn); return id; },
      clearInterval: (id) => timers.delete(id),
    };
    const click = vm.runInNewContext(source.slice(start, end) + '\n({ start: startDualAudioClickTest, playing: isDualAudioClickTestRunning, stop: stopDualAudioClickTest, offset: applyDualSyncOffset })', sandbox);
    assert.equal(click.start(), false);
    assert.equal(nodes.length, 1);
    const value = choose(3200) - 1600;
    const seconds = Math.min(1000, Math.abs(value)) / 1000;
    click.offset(value);
    assert.deepEqual(offsets, [
      ['program', value < 0 ? seconds : 0, ctx.currentTime, 0.05],
      ['headphones', value > 0 ? seconds : 0, ctx.currentTime, 0.05],
    ]);
    sandbox.dualRoutingWired = true;
    assert.equal(click.start(), true);
    assert.equal(click.start(), true);
    assert.equal(click.playing(), true);
    assert.equal(timers.size, 1);
    assert.equal(events.length, 2);
    const [, reference, oscillator, envelope] = nodes;
    assert.deepEqual([...reference.links], [gain]);
    assert.deepEqual([...oscillator.links], [envelope]);
    assert.deepEqual([...envelope.links], [reference]);
    assert.equal(oscillator.frequency.value, 1400);
    oscillator.onended();
    assert.equal(oscillator.links.size + envelope.links.size, 0);
    const ticks = 1 + choose(6);
    for (let i = 0; i < ticks; i += 1) {
      ctx.currentTime += 1;
      timers.forEach((onTick) => onTick());
    }
    assert.equal(events.length, (ticks + 1) * 2);
    click.stop();
    click.stop();
    assert.deepEqual(notifications, ['dual-audio:click-test-stopped']);
    assert.equal(click.playing(), false);
    assert.equal(timers.size, 0);
    assert.equal(reference.links.size, 0);
    assert.equal(click.start(), true);
    assert.ok(reference.links.has(gain));
    click.stop();
    assert.equal(notifications.length, 2);
  }
});

test('a failed worklet load can recover once on the next attempt without reloading the audio context', async () => {
  const main = vm.createContext({ window: {}, console: { warn() {} } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/soundtouch-engine.js'), 'utf8'), main);
  const requests = [];
  let online = false;
  const context = {
    audioWorklet: {
      async addModule(url) {
        requests.push(url);
        if (!online) throw new Error('temporarily unavailable');
      },
    },
  };
  const engines = Array.from({ length: 2 }, () => {
    const e = main.window.createSoundTouchEngine();
    e.attach(context, {});
    return e;
  });
  assert.deepEqual(await Promise.all(engines.map(e => e.ensureModule())), [false, false]);
  assert.deepEqual(requests, ['/vendor/signalsmith-playback-worklet.js', '/vendor/soundtouch-worklet.js']);

  online = true;
  assert.deepEqual(await Promise.all(engines.map(e => e.ensureModule())), [true, true]);
  assert.equal(await engines[0].ensureModule(), true);
  assert.deepEqual(requests.slice(2), ['/vendor/soundtouch-worklet.js?recovery=1']);

  online = false;
  const dead = { audioWorklet: context.audioWorklet };
  const unusable = main.window.createSoundTouchEngine();
  unusable.attach(dead, {});
  for (let i = 0; i < 4; i++) assert.equal(await unusable.ensureModule(), false);
  assert.deepEqual(requests.slice(3), [
    '/vendor/signalsmith-playback-worklet.js',
    '/vendor/soundtouch-worklet.js',
    '/vendor/soundtouch-worklet.js?recovery=1',
  ]);
});

test('a later seek wins on the first scheduled quantum, including a late vocal join', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = source.indexOf('  function sepSharedFrame('), until = source.indexOf('  // SoundTouch 播放時', from);
  assert.ok(from >= 0 && until > from);
  const rate = 48000, target = 3.25;
  const audio = Float32Array.from({ length: 6 * rate }, (_, i) => i < rate * 2 ? 0 : .15 * Math.sin(2 * Math.PI * 440 * i / rate));
  for (const signalsmith of [true, false]) for (const late of [false, true]) {
    const f = fixture({ signalsmith, audio }), m = f.create(), v = f.create({ preserveFormants: true });
    await Promise.all([m.load('/instrumental'), v.load('/vocals')]);
    const frame = vm.runInNewContext(source.slice(from, until) + '\nsepSharedFrame', {
      SoundTouchEngine: m, vocalsSTEngine: v, stLoadToken: 1,
    });
    if (late) { m.play(0); f.render(75); }
    const play = frame(late ? .06 : .09, 'play'), start = Math.ceil(play / 128) * 128, now = m.frameNow();
    if (!late) m.play(0, play);
    v.play(late ? m.projectedTimeAt(.06) : 0, play);
    for (const pos of [1, target]) {
      const at = frame(.05, 'seek');
      m.seek(pos, at);
      v.seek(pos, at);
    }
    const rendered = f.render(73);
    for (const [i, engine] of [m, v].entries()) {
      const snapshot = engine.getPlaybackSnapshot();
      assert.ok(snapshot.playing);
      assert.ok(Math.abs(snapshot.sourceTime - target - (snapshot.effectiveContextTime - start / rate)) < 1 / rate);
      assert.ok(rendered[i].subarray(0, start - now).every(n => Math.abs(n) < .001), 'no premature audio');
      assert.ok(rendered[i].subarray(start - now, start - now + 128).some(n => Math.abs(n) > .01), 'new section on first quantum');
    }
  }
});
