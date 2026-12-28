'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Calibration = require('../public/js/practice/practice-calibration');
const Fx = require('../public/js/practice/practice-fx');
const Scoring = require('../public/js/practice/practice-scoring');
const PracticeClock = require('../public/js/practice-clock');
const env = (overrides) => ({ micId: 'mic-a', outputId: 'speakers-a', sampleRate: 48000, contextSampleRate: 48000, ...overrides });

test('profiles isolate actual input, output route and both sample rates; legacy global values are not migrated', () => {
  let saved;
  const profiles = Calibration.createProfiles({ data: 380, save: (data) => { saved = data; }, now: () => 42 });
  profiles.select(env());
  assert.equal(profiles.state().ms, 120);
  assert.equal(profiles.state().method, null);
  assert.equal(profiles.remember(170, 'manual'), true);
  for (const changed of [{ micId: 'mic-b' }, { outputId: 'headphones-a' }, { sampleRate: 44100 }, { contextSampleRate: 44100 }]) {
    profiles.select(env(changed));
    assert.equal(profiles.state().ms, 120);
    assert.equal(profiles.state().method, null);
  }
  profiles.select(env());
  assert.equal(profiles.state().ms, 170);
  const restored = Calibration.createProfiles({ data: saved });
  restored.select(env());
  assert.equal(restored.state().method, 'manual');
  assert.equal(restored.state().ms, 170);
});

test('unknown identities share one remembered fallback value; all changes still invalidate pending results, including returning to an earlier route', () => {
  let writes = 0, saved;
  const profiles = Calibration.createProfiles({ save: (data) => { writes++; saved = data; }, now: () => 9 });
  profiles.select(env({ outputId: null }));
  assert.equal(profiles.state().ms, 120);
  assert.equal(profiles.state().method, null);
  const token = profiles.token();
  assert.equal(profiles.remember(190, 'acoustic', token), true);
  assert.equal(profiles.state().persistent, false);
  // 認不出裝置也要存下來：不建立裝置專屬的設定，只記在共用的那一格
  assert.equal(writes, 1);
  assert.deepEqual(saved.profiles, []);
  assert.deepEqual(saved.fallback, { ms: 190, method: 'acoustic', updatedAt: 9 });
  assert.equal(profiles.select(env({ outputId: null })), false);
  assert.equal(profiles.state().ms, 190);
  // 切一下來源（強制重新比對）不再回到預設值
  profiles.select(env({ outputId: null }), true);
  assert.equal(profiles.state().ms, 190);
  assert.equal(profiles.state().method, 'acoustic');
  assert.equal(profiles.remember(190, 'acoustic', token), false);
  // 另一種認不出的情況（麥克風認不出）也用同一格
  profiles.select(env({ micId: 'default' }));
  assert.equal(profiles.state().ms, 190);
  // 認得出、但沒調過的裝置仍然從預設值開始，不受那一格影響
  profiles.select(env({ micId: 'mic-z' }));
  assert.equal(profiles.state().ms, 120);
  assert.equal(profiles.state().method, null);
  // 下次開程式還在；已知裝置的設定存檔時不會把那一格弄丟
  let again;
  const restored = Calibration.createProfiles({ data: saved, save: (data) => { again = data; }, now: () => 10 });
  restored.select(env({ outputId: null }));
  assert.equal(restored.state().ms, 190);
  assert.equal(restored.state().method, 'acoustic');
  assert.equal(restored.state().persistent, false);
  restored.select(env()); restored.remember(200, 'manual');
  assert.deepEqual(again.fallback, { ms: 190, method: 'acoustic', updatedAt: 9 });
  assert.equal(again.profiles.length, 1);
  // 壞掉或被改過的那一格不採用
  for (const bad of [{ ms: 815, method: 'manual', updatedAt: 1 }, { ms: 200, method: 'server', updatedAt: 1 }, { ms: 200, method: 'manual', updatedAt: -1 }, 'x', null]) {
    const p = Calibration.createProfiles({ data: { version: 1, profiles: [], fallback: bad } });
    p.select(env({ outputId: null }));
    assert.equal(p.state().ms, 120);
    assert.equal(p.state().method, null);
  }
  profiles.select(env());
  const knownToken = profiles.token();
  profiles.select(env({ outputId: 'other' })); profiles.select(env());
  assert.equal(profiles.isCurrent(knownToken), false);
  assert.equal(profiles.remember(180, 'acoustic', knownToken), false);
  for (const value of [-1, 801, 810, 15, NaN, Infinity, '180']) assert.equal(profiles.remember(value, 'manual'), false);
});

test('latency accepts 0-800 ms in 10 ms steps and old stored profiles at 400 ms still load', () => {
  let saved;
  const profiles = Calibration.createProfiles({ save: (data) => { saved = data; }, now: () => 7 });
  profiles.select(env());
  for (const ms of [0, 400, 410, 790, 800]) assert.equal(profiles.remember(ms, 'manual'), true, `${ms}`);
  assert.equal(saved.profiles[0].ms, 800);
  for (const ms of [810, 805, -10, 1000]) assert.equal(profiles.remember(ms, 'manual'), false, `${ms}`);
  assert.equal(profiles.state().ms, 800);
  const old = { version: 1, profiles: [{ key: Calibration.profileKey(env()), ms: 400, method: 'acoustic', updatedAt: 1 }] };
  const restored = Calibration.createProfiles({ data: old });
  restored.select(env());
  assert.deepEqual([restored.state().ms, restored.state().method], [400, 'acoustic']);
  assert.equal(Calibration.sanitize({ version: 1, profiles: [{ ...old.profiles[0], ms: 810 }] }).length, 0);
  assert.equal(Calibration.MAX_MS, 800);
  assert.equal(Scoring.latencyEstimate([500, 510, 500, 505, 500, 502]), 500, 'a measured delay above 400 ms is no longer discarded');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /id="practice-latency" min="0" max="800" step="10"/);
});

test('latency notice rule: microphone with an active stream and a never-adjusted device pair only', () => {
  const rule = Calibration.shouldPromptLatency;
  assert.equal(rule({ mode: 'mic', streamActive: true, method: null }), true);
  assert.equal(rule({ mode: 'mic', streamActive: false, method: null }), false);
  assert.equal(rule({ mode: 'demo', streamActive: true, method: null }), false);
  assert.equal(rule({ mode: 'off', streamActive: false, method: null }), false);
  assert.equal(rule({ mode: 'mic', streamActive: true, method: 'manual' }), false);
  assert.equal(rule({ mode: 'mic', streamActive: true, method: 'acoustic' }), false);
  assert.equal(rule(), false);
});

test('local profiles validate schemas, deduplicate, and retain at most 32 recent hardware combinations', () => {
  const entries = Array.from({ length: 40 }, (_, i) => ({ key: Calibration.profileKey(env({ micId: `mic-${i}` })), ms: 100, method: 'acoustic', updatedAt: i }));
  const invalid = [null, {}, { ...entries[0], ms: 999 }, { ...entries[0], method: 'server' }, { ...entries[0], key: '["default","out",48000,48000]' }, { ...entries[0], updatedAt: Infinity }];
  const clean = Calibration.sanitize({ version: 1, profiles: entries.concat(invalid, { ...entries[39], ms: 210, updatedAt: 50 }) });
  assert.equal(clean.length, 32);
  assert.equal(clean.at(-1).ms, 210);
  assert.equal(clean[0].key, entries[8].key);
  assert.deepEqual(Calibration.sanitize({ version: 2, profiles: entries }), []);
  let saved;
  const profiles = Calibration.createProfiles({ data: { version: 1, profiles: clean }, save: (data) => { saved = data; }, now: () => 60 });
  profiles.select(env({ micId: 'new' })); profiles.remember(200, 'manual');
  assert.equal(saved.profiles.length, 32);
  assert.equal(saved.profiles.at(-1).method, 'manual');
});

test('output identity resolves unambiguous default groups and includes dual routing and delay', () => {
  const devices = [{ kind: 'audiooutput', deviceId: 'default', groupId: 'g' }, { kind: 'audiooutput', deviceId: 'speaker', groupId: 'g' }];
  const signature = (sink = '', dual = false, a = '', b = '', delay = 0) => JSON.stringify([sink, dual, a, b, delay]);
  assert.equal(Calibration.outputIdentity(signature(), []), null);
  assert.equal(Calibration.outputIdentity(signature(), devices), signature('speaker'));
  assert.equal(Calibration.outputIdentity(signature('speaker', true, 'headphone', 'stream', .1), []), signature('speaker', true, 'headphone', 'stream', .1));
  assert.notEqual(Calibration.outputIdentity(signature('speaker', true, 'headphone', 'stream', .1), []), Calibration.outputIdentity(signature('speaker', true, 'headphone', 'stream', .2), []));
  assert.equal(Calibration.outputIdentity(signature(), devices.concat({ kind: 'audiooutput', deviceId: 'ambiguous', groupId: 'g' })), null);
  assert.equal(Calibration.outputIdentity('bad json', []), null);
  assert.equal(Calibration.profileKey(env({ micId: 'default' })), null);
  assert.equal(Calibration.profileKey(env({ sampleRate: undefined })), null);
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function flush() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
function element() {
  const listeners = new Map();
  const el = { value: '', hidden: false, disabled: false, dataset: {}, style: {}, children: [], options: [], open: false,
    classList: { contains: () => false, toggle() {} }, querySelectorAll: () => [], setAttribute() {},
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(fn); },
    fire(name) { return Promise.all((listeners.get(name) || []).map((fn) => fn({ target: el }))); },
    appendChild(child) { this.children.push(child); this.options.push(child); },
    showModal() { this.open = true; }, close() { this.open = false; this.fire('close'); },
  };
  let text = '';
  Object.defineProperty(el, 'textContent', { get: () => text, set(value) { text = value; this.options = []; this.children = []; } });
  return el;
}
function audioContext() {
  const connectable = () => ({ connect: (next) => next, disconnect() {} });
  return { sampleRate: 48000, currentTime: 0, destination: {}, audioWorklet: { addModule: async () => {} }, resume: async () => {},
    connections: [], tones: [],
    createGain: () => ({ ...connectable(), gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} } }),
    createOscillator() { const tone = { ...connectable(), frequency: {}, start(at) { this.at = at; }, stop(...args) { this.stopped = true; if (!args.length) this.cancelled = true; } }; this.tones.push(tone); return tone; },
    createMediaStreamSource(stream) { this.connections.push(stream); return connectable(); },
  };
}
function micStream(deviceId, sampleRate = 48000) {
  const ended = [];
  const settings = { deviceId, sampleRate };
  const track = { stopped: false, readyState: 'live', getSettings: () => settings, stop() { this.stopped = true; this.readyState = 'ended'; }, addEventListener: (name, fn) => { if (name === 'ended') ended.push(fn); } };
  return { active: true, getTracks: () => [track], getAudioTracks: () => [track], track, settings, ended };
}
function panel(options = {}) {
  const els = new Map();
  const get = (id) => { if (!els.has(id)) els.set(id, element()); return els.get(id); };
  const store = new Map(Object.entries(options.storage || {}));
  const media = element(), win = element();
  const requests = [], nodes = [], timers = new Map();
  let timerId = 0;
  media.enumerateDevices = async () => options.devices || [];
  media.getUserMedia = (constraints) => { const request = deferred(); requests.push({ ...request, constraints }); return request.promise; };
  const ctx = audioContext();
  let playback = { audioContext: ctx, valid: false, outputSignature: '["speaker-a",false,"","",0]', playing: false };
  let onPlayback, engineOptions;
  const sent = [], revealed = [], take = { restarts: 0, pitches: [], playing: false };
  const engine = { style: { ...Fx.STYLE_DEFAULT }, getStyle() { return this.style; }, setStyle(s) { Object.assign(this.style, s); },
    getStats: () => ({ unscorable: false, scoreTarget: null, tiers: {}, techCount: {}, ratings: [] }), getGuide: () => null, setGuide() {}, setKey() {},
    setPlaying(on) { take.playing = on; }, resetInput() {}, startNewPass() { take.restarts++; }, pitch(data, frame) { take.pitches.push(frame); }, songTime: () => 0 };
  Object.assign(win, { PracticeCalibration: Calibration, PracticeFx: Fx, location: { origin: 'https://example.invalid' },
    I18n: { t: (key) => key }, AppShared: { subscribePracticePlayback(fn) { onPlayback = fn; fn(playback); }, subscribePracticePlaybackBoundary() {} } });
  const scope = { window: win, navigator: { mediaDevices: media }, document: { getElementById: get, createElement: element, addEventListener() {}, dispatchEvent: (e) => { revealed.push(e); return true; } },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    localStorage: { getItem: (key) => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    PracticeClock, PracticeScoring: Scoring, PracticeEngine: { createPracticeEngine: (opts) => { engineOptions = opts; return engine; } }, URL,
    SocketClient: { connected: () => true, on() {}, sendWithCallback() {}, send: (event, data) => sent.push({ event, data }) },
    PracticeFeedback: { create: () => ({ finish() {}, cancel() {}, render() {}, playback() {}, reset() {}, refresh() {}, contextChanged() {}, acceptsPitch: () => true }) },
    AudioWorkletNode: class { constructor() { this.port = {}; nodes.push(this); } connect(next) { return next; } disconnect() {} },
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id; }, clearTimeout(id) { timers.delete(id); },
    setInterval: () => 0, clearInterval() {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/app-practice.js'), 'utf8'), scope);
  return { get, store, revealed, requests, ctx, nodes, media, win, sent, take, finish: (take) => engineOptions.onFinish(take),
    async source(mode) { get('practice-source').value = mode; const p = get('practice-source').fire('change'); await flush(); return { done: p }; },
    playback(change) { playback = { ...playback, ...change }; onPlayback(playback); },
    pitch(data) { nodes.at(-1).port.onmessage({ data }); },
    pendingCalibration() {
      assert.equal(timers.size, 1, 'exactly one completion is pending in the calibration dialog');
      return timers.values().next().value;
    },
    get timerCount() { return timers.size; },
  };
}
async function startMic(p, stream = micStream('mic-a')) {
  const task = await p.source('mic');
  p.requests.at(-1).resolve(stream);
  await task.done; await flush();
  return stream;
}
async function startMeasurement(p) {
  const firstTone = p.ctx.tones.length;
  await p.get('practice-calibrate').fire('click');
  await p.get('practice-calibration-start').fire('click');
  p.pitch({ time: p.ctx.currentTime + .1, rms: .001, clarity: 0, f0: 0 });
  return p.ctx.tones.slice(firstTone);
}

function hear(p, tones, delayMs, count = tones.length) {
  for (const tone of tones.slice(0, count)) {
    p.pitch({ time: tone.at + delayMs / 1000, rms: .1, clarity: .99, f0: 880 });
  }
}

async function measure(p) {
  hear(p, await startMeasurement(p), 120);
  p.pendingCalibration().fn();
  assert.equal(p.get('practice-calibration-apply').hidden, false);
}

for (const ms of [500, 750, 800]) {
  test(`dialog matches delayed 880 Hz responses to the emitting pulse at ${ms} ms`, async () => {
    const p = panel();
    p.ctx.currentTime = 123.456;
    await startMic(p);
    const tones = await startMeasurement(p);
    const timer = p.pendingCalibration();
    hear(p, tones, ms);
    timer.fn();
    const apply = p.get('practice-calibration-apply');
    assert.equal(apply.dataset.value, ms, 'do not suggest a folded delay or discard an in-range response');
    assert.equal(apply.hidden, false);
    assert.ok(timer.delay > (tones.at(-1).at + .8 - p.ctx.currentTime) * 1000, 'wait past the last supported arrival');
    assert.equal(p.store.has(Calibration.STORAGE_KEY), false, 'measurement never saves before Apply');
    await apply.fire('click');
    assert.equal(JSON.parse(p.store.get(Calibration.STORAGE_KEY)).profiles[0].ms, ms);
  });
}

test('dialog rejects silence, insufficient matches and out-of-range synthetic pulse trains', async () => {
  for (const [ms, count] of [[120, 0], [120, 4], [810, 8], [850, 8], [1050, 8], [1250, 8], [2250, 8]]) {
    const p = panel();
    await startMic(p);
    const tones = await startMeasurement(p);
    hear(p, tones, ms, count);
    p.pendingCalibration().fn();
    assert.equal(p.get('practice-calibration-apply').hidden, true, `${ms} ms / ${count} samples`);
    assert.equal(p.get('practice-calibration-status').textContent, 'practice.calibrationFailed');
    assert.equal(p.store.has(Calibration.STORAGE_KEY), false);
  }
});

test('dialog tolerates missing pulses and modest detection jitter without changing the suggested delay', async () => {
  const p = panel();
  await startMic(p);
  const tones = await startMeasurement(p);
  for (const [i, delay] of [[1, 748], [2, 751], [3, 742], [5, 754], [7, 750]]) hear(p, [tones[i]], delay);
  p.pendingCalibration().fn();
  assert.equal(p.get('practice-calibration-apply').dataset.value, 750);
});

test('closing or changing playback output during a measurement clears its pending result', async () => {
  for (const stop of [
    (p) => p.get('practice-calibration').close(),
    (p) => p.playback({ outputSignature: '["speaker-b",false,"","",0]' }),
  ]) {
    const p = panel();
    await startMic(p);
    const tones = await startMeasurement(p);
    const { fn } = p.pendingCalibration();
    hear(p, tones, 750, 6);
    stop(p);
    assert.equal(p.timerCount, 0);
    hear(p, tones.slice(6), 750);
    fn(); // A queued completion must be harmless after cancellation.
    assert.equal(p.get('practice-calibration-apply').hidden, true);
    assert.equal(p.store.has(Calibration.STORAGE_KEY), false);
  }
});

function pausedSong(p) {
  p.playback({ valid: true, track: { id: 'fixture', entryId: 'fixture-1', title: 'Synthetic' },
    playing: false, sourceTime: 0, contextTime: 0, effectiveContextTime: 0,
    durationSeconds: 90, pitchShift: 0, playbackRate: 1, generation: 1 });
}

test('confirmed playback cancels a standby acoustic calibration, not playback or scoring', async () => {
  const p = panel();
  const stream = await startMic(p);
  pausedSong(p);
  const tones = await startMeasurement(p);
  assert.equal(tones.length, 8);
  const { fn } = p.pendingCalibration();
  p.playback({ valid: false, playing: false }); // Loading is not a playback confirmation.
  pausedSong(p);
  assert.equal(p.timerCount, 1);
  assert.ok(tones.every(tone => !tone.cancelled));
  p.playback({ playing: true, generation: 2 });
  await flush();
  assert.ok(tones.every(tone => tone.cancelled), 'all pending short tones must be stopped');
  assert.equal(p.timerCount, 0);
  assert.equal(p.get('practice-calibration-start').disabled, false);
  assert.equal(p.get('practice-calibration-status').textContent, 'practice.calibrationInterruptedByPlayback');
  assert.equal(stream.track.stopped, false, 'the original microphone is still available for singing');
  assert.equal(p.take.playing, true);
  const n = p.take.pitches.length;
  p.pitch({ time: .4, f0: 440, rms: .1, clarity: .99 });
  assert.equal(p.take.pitches.length, n + 1, 'pitch no longer goes to calibration');
  assert.equal(p.take.pitches.at(-1).playing, true);
  fn(); // A queued completion must never offer the abandoned calibration.
  assert.equal(p.get('practice-calibration-apply').hidden, true);
  assert.equal(p.store.has(Calibration.STORAGE_KEY), false);
  pausedSong(p);
  await measure(p); // Explicit measurement after pausing is still supported.
});

test('confirmed playback cancels a pending resume before any calibration tones are scheduled', async () => {
  const p = panel();
  await startMic(p);
  pausedSong(p);
  const resume = deferred();
  p.ctx.resume = () => resume.promise;
  await p.get('practice-calibrate').fire('click');
  const starting = p.get('practice-calibration-start').fire('click');
  p.playback({ playing: true, generation: 2 });
  assert.equal(p.get('practice-calibration-start').disabled, false);
  resume.resolve();
  await starting;
  assert.equal(p.ctx.tones.length, 0);
  assert.equal(p.timerCount, 0);
  assert.equal(p.get('practice-calibration-status').textContent, 'practice.calibrationInterruptedByPlayback');
  assert.equal(p.get('practice-calibration-apply').hidden, true);
  assert.equal(p.take.playing, true);
});

test('confirmed playback retains a completed result and does not change explicit starts during playback', async () => {
  const p = panel();
  await startMic(p);
  pausedSong(p);
  await measure(p);
  const apply = p.get('practice-calibration-apply');
  p.playback({ playing: true, generation: 2 });
  assert.equal(apply.hidden, false);
  assert.equal(apply.dataset.value, 120);
  await apply.fire('click');
  assert.equal(JSON.parse(p.store.get(Calibration.STORAGE_KEY)).profiles[0].ms, 120);
  // Do not broaden the existing explicitly initiated calibration contract.
  const tones = await startMeasurement(p);
  p.playback({ playing: true, generation: 2 });
  assert.equal(p.timerCount, 1);
  assert.ok(tones.every(tone => !tone.cancelled));
  p.get('practice-calibration').close();
  assert.equal(p.timerCount, 0);
});

test('the interrupted-calibration reason is translated into all five languages', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/i18n.js'), 'utf8');
  const m = source.match(/'practice\.calibrationInterruptedByPlayback': (\[[^\n]+\]),/);
  assert.ok(m);
  const messages = vm.runInNewContext(m[1]);
  assert.equal(messages.length, 5);
  assert.equal(new Set(messages).size, 5);
  assert.ok(messages.every(s => typeof s === 'string' && s.length > 15));
});

test('panel keeps scoring available with 120 ms fallback, ignores legacy global and restores only matching profiles', async () => {
  const p = panel({ storage: { 'elitesand-practice-latency': '380' } });
  await startMic(p);
  assert.equal(Number(p.get('practice-latency').value), 120);
  assert.equal(p.get('practice-latency-status').textContent, 'practice.latencyUncalibrated');
  assert.equal(p.get('practice-latency').disabled, false);
  p.get('practice-latency').value = '200'; await p.get('practice-latency').fire('input');
  assert.equal(p.get('practice-latency-status').textContent, 'practice.latencyManual');
  p.playback({ outputSignature: '["speaker-b",false,"","",0]' });
  assert.equal(Number(p.get('practice-latency').value), 120);
  p.playback({ outputSignature: '["speaker-a",false,"","",0]' });
  assert.equal(Number(p.get('practice-latency').value), 200);
  assert.equal(JSON.parse(p.store.get(Calibration.STORAGE_KEY)).profiles.length, 1);
});

test('a device-list change leaves the take and calibration intact on the same selected microphone', async () => {
  const devices = [{ kind: 'audioinput', deviceId: 'mic-a' }];
  const p = panel({ devices });
  const picker = p.get('practice-device');
  picker.value = 'mic-a';
  const stream = await startMic(p);
  assert.equal(p.requests[0].constraints.audio.deviceId.exact, 'mic-a');
  const slider = p.get('practice-latency');
  slider.value = '200'; await slider.fire('input');
  const worklet = p.nodes.at(-1);

  devices.push({ kind: 'videoinput', deviceId: 'camera' }, { kind: 'audioinput', deviceId: 'mic-b' });
  await p.media.fire('devicechange'); await flush();
  assert.equal(p.take.restarts, 1, 'a new device does not reset the current score or pitch trace');
  assert.equal(p.requests.length, 1);
  assert.equal(stream.track.stopped, false);
  assert.equal(p.nodes.at(-1), worklet);
  assert.equal(picker.value, 'mic-a');
  assert.deepEqual(picker.options.map(option => option.value), ['', 'mic-a', 'mic-b']);
  assert.equal(Number(slider.value), 200);

  stream.track.readyState = 'ended';
  stream.ended[0]();
  await flush();
  assert.equal(p.take.restarts, 2, 'an ended microphone still uses the existing reconnect path');
  assert.equal(p.requests.length, 2);
  assert.equal(p.requests[1].constraints.audio.deviceId.exact, 'mic-a');
  const replacement = micStream('mic-a');
  p.requests[1].resolve(replacement); await flush();
  assert.equal(p.ctx.connections.at(-1), replacement);
});

test('system-managed microphone routes still reattach when devices change', async () => {
  for (const selected of ['', 'communications']) {
    const p = panel({ devices: [{ kind: 'audioinput', deviceId: 'communications' }] });
    p.get('practice-device').value = selected;
    const stream = await startMic(p, micStream(selected || 'mic-a'));
    await p.media.fire('devicechange'); await flush();
    assert.equal(p.take.restarts, 2);
    assert.equal(stream.track.stopped, true);
    assert.equal(p.requests.length, 2);
    assert.equal(p.requests[1].constraints.audio.deviceId?.exact, selected || undefined);
    p.requests[1].resolve(micStream('new-default')); await flush();
  }
});

test('latency notice follows source, slider and device changes, and its button reveals the slider', async () => {
  const p = panel();
  const notice = () => p.get('practice-latency-notice').hidden;
  assert.equal(notice(), true, 'off source: hidden');
  await startMic(p);
  assert.equal(notice(), false, 'microphone never adjusted: shown');
  const slider = p.get('practice-latency');
  let focused = 0; slider.focus = () => { focused++; };
  await p.get('practice-latency-notice-go').fire('click');
  assert.equal(focused, 1);
  assert.equal(p.revealed.at(-1).type, 'ui:reveal');
  assert.equal(p.revealed.at(-1).detail.target, slider);
  slider.value = '200'; await slider.fire('input');
  assert.equal(notice(), true, 'moving the slider hides it');
  p.playback({ outputSignature: '["speaker-b",false,"","",0]' });
  assert.equal(notice(), false, 'a new, never-adjusted device pair shows it again');
  p.playback({ outputSignature: '["speaker-a",false,"","",0]' });
  assert.equal(notice(), true, 'the adjusted pair stays quiet');
  await p.source('demo');
  assert.equal(notice(), true, 'demo source: hidden');
  await p.source('off');
  assert.equal(notice(), true);
});

test('latency notice has accessible markup and strings in all five languages', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /<div id="practice-latency-notice"[^>]*role="status"[^>]*hidden>/);
  assert.match(html, /<button id="practice-latency-notice-go"[^>]*type="button"/);
  const i18n = fs.readFileSync(path.join(__dirname, '../public/js/i18n.js'), 'utf8');
  for (const key of ['practice.latencyNotice', 'practice.latencyNoticeGo']) {
    const m = i18n.match(new RegExp(`'${key}': \\[(.*)\\],`));
    assert.ok(m, key);
    assert.equal(m[1].split(/', '|', "|", '/).length >= 5, true, key);
  }
});

test('superseded microphone acquisition is stopped, including mode changes and stale failures', async () => {
  const p = panel();
  const first = await p.source('mic');
  p.get('practice-device').value = 'mic-b';
  const second = p.get('practice-device').fire('change'); await flush();
  const newStream = micStream('mic-b'); p.requests[1].resolve(newStream); await second;
  const stale = micStream('mic-a'); p.requests[0].resolve(stale); await first.done;
  assert.equal(stale.track.stopped, true);
  assert.deepEqual(p.ctx.connections, [newStream]);
  const third = await p.source('mic');
  await p.source('off');
  p.requests[2].reject(new Error('old denied')); await third.done;
  assert.equal(p.get('practice-source').value, 'off');
  assert.equal(newStream.track.stopped, true);
});

test('880 Hz calibration applies a local profile and rejects stale results on output or sample-rate changes', async () => {
  const p = panel(); const stream = await startMic(p);
  await measure(p);
  assert.equal(p.ctx.tones.length, 8);
  assert.ok(p.ctx.tones.every((tone) => tone.frequency.value === 880));
  await p.get('practice-calibration-apply').fire('click');
  const saved = JSON.parse(p.store.get(Calibration.STORAGE_KEY));
  assert.equal(saved.profiles[0].ms, 120);
  assert.equal(saved.profiles[0].method, 'acoustic');
  await measure(p);
  stream.settings.sampleRate = 44100;
  await p.get('practice-calibration-apply').fire('click');
  assert.equal(p.get('practice-calibration-apply').hidden, true);
  assert.equal(JSON.parse(p.store.get(Calibration.STORAGE_KEY)).profiles.length, 1);
  stream.settings.sampleRate = 48000; p.playback({});
  await measure(p);
  p.playback({ outputSignature: '["speaker-b",false,"","",0]' });
  assert.equal(p.get('practice-calibration-apply').hidden, true);
  assert.equal(p.get('practice-calibration-status').textContent, 'practice.calibrationChanged');
  await p.get('practice-calibration-apply').fire('click');
  assert.equal(JSON.parse(p.store.get(Calibration.STORAGE_KEY)).profiles.length, 1);
});

test('devicechange and closing while resume is pending cancel measurement and stop stale mic streams', async () => {
  const p = panel(); const stream = await startMic(p);
  const resume = deferred(); p.ctx.resume = () => resume.promise;
  await p.get('practice-calibrate').fire('click');
  const start = p.get('practice-calibration-start').fire('click');
  p.get('practice-calibration').close(); resume.resolve(); await start;
  assert.equal(p.ctx.tones.length, 0);
  assert.equal(p.get('practice-calibration-start').disabled, false);
  p.ctx.resume = async () => {};
  await p.get('practice-calibrate').fire('click'); await p.get('practice-calibration-start').fire('click');
  await p.media.fire('devicechange'); await flush();
  assert.equal(stream.track.stopped, true);
  assert.equal(p.get('practice-calibration-apply').hidden, true);
  assert.ok(p.ctx.tones.every((tone) => tone.stopped));
  await p.win.fire('pagehide');
  const stale = micStream('mic-b'); p.requests.at(-1).resolve(stale); await flush();
  assert.equal(stale.track.stopped, true);
});

test('only a finished full mic take asks whether the judging was accurate, and only once', async () => {
  const p = panel();
  const verdict = p.get('practice-verdict');
  verdict.hidden = true;
  const take = { source: 'mic', score: 90, seconds: 60, scoreMode: 'strict', scope: { type: 'full' } };
  p.finish({ ...take, source: 'demo' });
  assert.equal(verdict.hidden, true, 'the demo is the original vocal');
  p.finish({ ...take, scope: { type: 'partial' } });
  assert.equal(verdict.hidden, true, 'partial takes are not counted');
  p.finish(take);
  assert.equal(verdict.hidden, false);
  assert.equal(JSON.stringify(p.sent.at(-1)), JSON.stringify({ event: 'practice:scored', data: { source: 'mic', score: 90, seconds: 60, scoreMode: 'strict' } }));
  verdict.closest = () => ({ dataset: { verdict: 'inaccurate' } });
  await verdict.fire('click');
  assert.equal(JSON.stringify(p.sent.at(-1)), JSON.stringify({ event: 'practice:verdict', data: { verdict: 'inaccurate', scoreMode: 'strict' } }));
  assert.equal(p.get('practice-verdict-ask').hidden, true);
  assert.equal(p.get('practice-verdict-report').hidden, false, 'not accurate offers a report');
  const count = p.sent.length;
  await verdict.fire('click');
  assert.equal(p.sent.length, count, 'one answer per take');
  const panelSource = fs.readFileSync(path.join(__dirname, '../public/js/app-practice.js'), 'utf8');
  assert.ok(panelSource.includes('if (s.playing) hideVerdict()'), 'singing again clears the question');
});

test('keeps A’s finished verdict during stop or unavailable audio, then retires it when B is ready at standby', async () => {
  const p = panel();
  const question = p.get('practice-verdict');
  const a = { id: 'a', entryId: 'a-1', title: 'Synthetic A' };
  const b = { id: 'b', entryId: 'b-1', title: 'Synthetic B' };
  const track = (value, valid = true) => p.playback({
    valid, track: value, playing: false, sourceTime: 0, durationSeconds: 60,
  });
  const take = { source: 'mic', score: 90, seconds: 60, scoreMode: 'strict', scope: { type: 'full' } };
  const verdicts = () => p.sent.filter(item => item.event === 'practice:verdict');

  question.hidden = true;
  track(a);
  p.finish(take);
  assert.equal(question.hidden, false);
  track(null, false);
  assert.equal(question.hidden, false, 'natural end or explicit stop may temporarily unload the audio');
  track(b, false);
  assert.equal(question.hidden, false, 'a pending or unavailable source is not confirmation of a different loaded song');
  assert.equal(p.get('practice-heading').textContent, 'Synthetic A');
  track({ ...a, entryId: 'a-2' });
  assert.equal(question.hidden, false, 'the same song in another row remains the same practice identity');

  track(b);
  await flush();
  assert.equal(p.get('practice-heading').textContent, 'Synthetic B');
  assert.equal(question.hidden, true, 'A’s verdict is not still offered while B is standing by');
  question.closest = () => ({ dataset: { verdict: 'accurate' } });
  await question.fire('click');
  assert.equal(verdicts().length, 0, 'a late action for A must not be sent under B');

  track(a);
  assert.equal(question.hidden, true, 'going back does not revive A’s retired verdict');
  track(b);
  p.finish({ ...take, score: 82, scoreMode: 'relaxed' });
  assert.equal(question.hidden, false);
  await question.fire('click');
  assert.equal(verdicts().length, 1);
  assert.equal(verdicts()[0].data.scoreMode, 'relaxed', 'B can submit its own fresh verdict as before');
});

test('a report click queued for the previous practice result cannot open from the hidden prompt', async () => {
  const p = panel();
  const opened = [];
  p.win.AppFeedback = { openPracticeReport: () => opened.push('open') };
  const question = p.get('practice-verdict');
  const report = p.get('practice-verdict-report');
  p.playback({ valid: true, track: { id: 'a', title: 'Synthetic A' }, durationSeconds: 60, playing: false });
  p.finish({ source: 'mic', score: 74, seconds: 60, scoreMode: 'strict', scope: { type: 'full' } });
  question.closest = () => ({ dataset: { verdict: 'inaccurate' } });
  await question.fire('click');
  assert.equal(report.hidden, false);

  await report.fire('click');
  assert.deepEqual(opened, ['open'], 'report is still available for the finished A take');
  p.playback({ valid: true, track: { id: 'b', title: 'Synthetic B' }, playing: false });
  await report.fire('click');
  assert.deepEqual(opened, ['open']);
});

function sinkSnapshot(ctx, overrides = {}) {
  const src = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
  const a = src.indexOf('  function getPracticePlaybackSnapshot()'), b = src.indexOf('  function notifyPracticePlayback()', a);
  assert.ok(a >= 0 && b > a);
  return vm.runInNewContext(src.slice(a, b) + '\ngetPracticePlaybackSnapshot()', {
    stCtx: ctx, loadedTrackEntryId: null, stReady: false, practiceSourceEntryId: null, state: { playlist: [] },
    dualRoutingWired: false, dualHeadphoneDelay: null, dualAudioModeEnabled: false,
    dualHeadphoneDeviceId: '', dualStreamDeviceId: '', separationCompLatencySec: 0, ...overrides,
  });
}
const monitorDevices = [
  { kind: 'audiooutput', deviceId: 'default', groupId: 'sp' },
  { kind: 'audiooutput', deviceId: 'speaker-a', groupId: 'sp' },
  { kind: 'audiooutput', deviceId: 'phones-b' },
  { kind: 'audiooutput', deviceId: 'program-c' },
];

test('explicit no-output context is distinct from ordinary default, unsupported and dual output signatures', () => {
  for (const sinkId of [undefined, null, {}, { type: 'unknown' }, '', 'default', 'speaker-a']) {
    const route = sinkSnapshot({ sinkId, sampleRate: 48000 }).outputSignature;
    const legacy = typeof sinkId === 'string' ? sinkId : '';
    assert.equal(route, JSON.stringify([legacy, false, '', '', 0]));
    assert.equal(Calibration.outputIdentity(route, monitorDevices), '["speaker-a",false,"","",0]');
  }
  const none = sinkSnapshot({ sinkId: { type: 'none' }, sampleRate: 48000 }).outputSignature;
  assert.equal(none, '[null,false,"","",0]');
  assert.equal(Calibration.outputIdentity(none, monitorDevices), null);
  const dual = sinkSnapshot({ sinkId: 'phones-b', sampleRate: 48000 }, {
    dualRoutingWired: true, dualHeadphoneDelay: { delayTime: { value: .12 } }, dualAudioModeEnabled: true,
    dualHeadphoneDeviceId: 'phones-b', dualStreamDeviceId: 'program-c',
  }).outputSignature;
  assert.equal(dual, '["phones-b",true,"phones-b","program-c",0.12]');
  assert.equal(Calibration.outputIdentity(dual, monitorDevices), dual);
});

test('mic profile and pending calibration belong to the real speaker, not a silent exclusive context', async () => {
  const p = panel({ devices: monitorDevices });
  p.ctx.sinkId = '';
  const refresh = () => p.playback({ outputSignature: sinkSnapshot(p.ctx).outputSignature });
  refresh();
  await startMic(p);
  const slider = p.get('practice-latency');
  slider.value = '170'; await slider.fire('input');
  const base = JSON.parse(p.store.get(Calibration.STORAGE_KEY));
  assert.equal(base.profiles.length, 1); assert.equal(base.profiles[0].ms, 170);
  const oldTones = await startMeasurement(p);
  const completion = p.pendingCalibration().fn;
  hear(p, oldTones, 750, 6);
  p.ctx.sinkId = { type: 'none' };
  refresh();
  assert.equal(p.timerCount, 0, 'route change invalidates an unfinished calibration');
  completion();
  assert.equal(p.get('practice-calibration-apply').hidden, true);
  assert.equal(Number(slider.value), 120);
  slider.value = '370'; await slider.fire('input');
  const saved = JSON.parse(p.store.get(Calibration.STORAGE_KEY));
  assert.deepEqual(saved.profiles, base.profiles, 'the old physical profile is unchanged');
  assert.equal(saved.fallback.ms, 370, 'unknown output retains the existing shared fallback');
  p.ctx.sinkId = '';
  refresh();
  assert.equal(Number(slider.value), 170);
  p.ctx.sinkId = 'phones-b';
  refresh();
  assert.equal(Number(slider.value), 120, 'another real output has its own settings');
  p.ctx.sinkId = { type: 'none' };
  refresh();
  assert.equal(Number(slider.value), 370);
});
