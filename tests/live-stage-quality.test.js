'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'live-stage');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function boot(saved, demo = false) {
  const store = new Map(saved ? [['livepv.stage.quality.1', saved]] : []);
  const context = {
    track: { world: { scene: 'celestia' } },
    params: new Set(demo ? ['demo'] : []),
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  };
  vm.createContext(context);
  vm.runInContext(read('stage-quality.js'), context);
  return { Q: context.StageQuality, context, store };
}
// Returns the first reading that asked for a switch.
function play(Q, fps, seconds, target = 60, from = 100) {
  for (let i = 0; i < seconds * fps; i++) {
    const rate = Q.frame(from + i / fps, true, target);
    if (rate != null) return rate;
  }
  return null;
}

test('fine quality is the default and performance mode turns every heavy layer off', () => {
  const { Q, store } = boot();
  assert.deepEqual({ ...Q.sample() }, { full: true, scale: 1, mirror: true, crystals: true });
  Q.set({ mirror: false });
  assert.deepEqual({ ...Q.sample() }, { full: true, scale: 1, mirror: false, crystals: true });
  Q.set({ mode: 'performance', mirror: true });
  assert.deepEqual({ ...Q.sample() }, { full: false, scale: 2 / 3, mirror: false, crystals: false });
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.mode, 'performance');
});

test('damaged settings fall back and demo mode leaves the saved choice alone', () => {
  assert.equal(boot('{bad').Q.state.mode, 'full');
  assert.equal(boot('{"mode":"ultra","mirror":"no"}').Q.sample().mirror, true);
  const { Q, store } = boot(null, true);
  Q.set({ mode: 'performance' });
  assert.equal(store.size, 0);
});

test('slow frames are reported only when they persist, on every stage', () => {
  assert.equal(play(boot().Q, 60, 30), null);
  assert.equal(play(boot().Q, 50, 30), null, 'small dips are tolerated');
  assert.equal(play(boot().Q, 30, 4), null, 'the first seconds after a stage change do not count');
  assert.equal(play(boot().Q, 30, 30), 30);
  assert.equal(play(boot().Q, 30, 30, 30), null, 'a 30 fps show is on target at 30');

  const light = boot();
  light.context.track.world.scene = 'shore';
  assert.equal(play(light.Q, 20, 30), 20);
  light.context.track.world.scene = null;
  assert.equal(play(light.Q, 20, 30, 60, 200), null, 'no stage, nothing to judge');
});

test('relief steps down from fine quality to performance to 30 fps, then stops asking', () => {
  const { Q, store } = boot();
  assert.equal(Q.state.fps, 60);
  assert.equal(Q.relief(), 'performance');
  Q.set({ mode: 'performance' });
  assert.equal(Q.relief(), 'rate');
  assert.equal(play(Q, 30, 30), 30, 'a stage that is still slow is reported again');
  Q.set({ fps: 30 });
  assert.equal(Q.relief(), null, 'the softer picture is never used unless automatic steps were ticked');
  Q.set({ adapt: true });
  assert.equal(Q.relief(), 'lean');
  Q.save();
  assert.equal(Q.sample().scale, 1 / 2);
  assert.equal(Q.relief(), null);
  assert.equal(play(Q, 10, 30, 30, 200), null, 'nothing left to offer');
  Q.set({ adapt: false });
  assert.equal(Q.sample().scale, 2 / 3, 'unticking brings the picture back');
  Q.set({ mode: 'full' });
  assert.equal(play(Q, 30, 30, 30, 300), null, '30 fps is the target now');
  assert.equal(play(Q, 15, 30, 30, 400), 15);
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.fps, 30);
  assert.equal(boot('{"fps":24}').Q.state.fps, 60);
});

test('a choice saved by 1.4.0 keeps its old reach until a mode is picked again', () => {
  const { Q, context, store } = boot('{"mode":"performance","mirror":true,"crystals":true,"auto":true,"seen":true}');
  assert.equal(Q.state.mode, 'performance');
  assert.equal(Q.state.adapt, false, 'the old tick never agreed to a lower frame rate');
  context.track.world.scene = 'shore';
  assert.equal(Q.state.mode, 'full');
  assert.equal(Q.sample().scale, 1);
  Q.set({ fps: 30 });
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.mode, 'performance', 'still remembered for celestia');
  assert.equal(Q.state.mode, 'full');
  Q.set({ mode: 'performance' });
  assert.equal(Q.sample().scale, 2 / 3);
});

test('a slow stage never changes a setting by itself', () => {
  const { Q, store } = boot();
  assert.equal(play(Q, 15, 120), 15);
  assert.equal(Q.state.mode, 'full');
  assert.equal(Q.state.fps, 60);
  assert.equal(store.size, 0);
  assert.match(read('stage-quality-ui.js'), /if\(Q\.state\.adapt\)\{/);
});

// Fences finish only when the test says so.
function fakeGL() {
  return {
    SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, lost: false, live: new Set(),
    isContextLost() { return this.lost; }, flush() {},
    fenceSync() { const s = { done: false }; this.live.add(s); return s; },
    getSyncParameter(s) { return s.done ? 2 : 0; },
    deleteSync(s) { this.live.delete(s); }
  };
}

test('pictures never queue more than two deep on a saturated graphics card', () => {
  const { Q } = boot();
  const gl = fakeGL();
  for (let i = 0; i < 2; i++) {
    assert.equal(Q.busy(gl, 1), false);
    Q.sent(gl, 1);
  }
  assert.equal(Q.busy(gl, 1.1), true);
  [...gl.live][0].done = true;
  assert.equal(Q.busy(gl, 1.2), false, 'one finished picture makes room');
  assert.equal(gl.live.size, 1);
  Q.sent(gl, 1.2);
  assert.equal(Q.busy(gl, 1.3), true);
  assert.equal(Q.busy(gl, 2.3), false, 'a driver that stopped answering cannot freeze the show');
  assert.equal(gl.live.size, 0, 'fences are released');
  Q.sent(gl, 3);
  gl.lost = true;
  assert.equal(Q.busy(gl, 3), false);
});

test('a report is followed by a quiet period', () => {
  const { Q } = boot();
  assert.equal(play(Q, 20, 20), 20);
  assert.equal(play(Q, 20, 30, 60, 112), null);
});

test('large stage models are declared for packaging but loaded on demand', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="stage-model" data-stage="celestia" href="engine\/stages\/celestia\/model\.js">/);
  assert.doesNotMatch(html, /<script[^>]+celestia\/model\.js/);
  const { Q } = boot();
  for (const id of Q.heavy) assert.match(read('engine/sets.js'), new RegExp(`\\b${id}:'`));
});

test('quality wording is translated in every language', () => {
  const rows = {};
  for (const file of ['lang-desk.js', 'lang-live.js', 'lang-stage.js'])
    vm.runInNewContext(read(file), { window: { StageLocale: { add: t => Object.assign(rows, t) } } });
  const ui = read('stage-quality-ui.js');
  const phrases = [...ui.matchAll(/'([^'\n]*[\u3400-\u9fff][^'\n]*)'/g)].map(m => m[1])
    .filter(s => !/^(?:「|」|）|畫面跟不上|畫面還是跟不上| FPS)/.test(s)); // assembled sentences are listed below
  phrases.push('畫面跟不上，目前約 {0} FPS（目標 {1}）。可以切換高效能，或把幀率降到 30 FPS。',
    '畫面還是跟不上，目前約 {0} FPS（目標 {1}）。把幀率降到 30 FPS 可再減輕負擔。',
    '「星穹歌劇院」是最精緻的舞台，比其他舞台更吃顯示卡。開播前先播一段副歌，不順就用高效能模式。');
  assert.ok(phrases.length > 15);
  for (const phrase of phrases) assert.equal(rows[phrase]?.length, 4, phrase);
});
