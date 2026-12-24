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
  assert.deepEqual({ ...Q.sample() }, { full: true, mirror: true, crystals: true });
  Q.set({ mirror: false });
  assert.deepEqual({ ...Q.sample() }, { full: true, mirror: false, crystals: true });
  Q.set({ mode: 'performance', mirror: true });
  assert.deepEqual({ ...Q.sample() }, { full: false, mirror: false, crystals: false });
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.mode, 'performance');
});

test('damaged settings fall back and demo mode leaves the saved choice alone', () => {
  assert.equal(boot('{bad').Q.state.mode, 'full');
  assert.equal(boot('{"mode":"ultra","mirror":"no"}').Q.sample().mirror, true);
  const { Q, store } = boot(null, true);
  Q.set({ mode: 'performance' });
  assert.equal(store.size, 0);
});

test('slow frames are reported only when they persist on a heavy stage', () => {
  assert.equal(play(boot().Q, 60, 30), null);
  assert.equal(play(boot().Q, 50, 30), null, 'small dips are tolerated');
  assert.equal(play(boot().Q, 30, 4), null, 'the first seconds after a stage change do not count');
  assert.equal(play(boot().Q, 30, 30), 30);
  assert.equal(play(boot().Q, 30, 30, 30), null, 'a 30 fps show is on target at 30');

  const light = boot();
  light.context.track.world.scene = 'shore';
  assert.equal(play(light.Q, 20, 30), null);
  const saving = boot('{"mode":"performance"}');
  assert.equal(play(saving.Q, 20, 30), null);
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
    .filter(s => !/^(?:「|」|）|畫面跟不上| FPS)/.test(s)); // assembled sentences are listed below
  phrases.push('畫面跟不上，目前約 {0} FPS（目標 {1}）。切換高效能可減輕顯示卡負擔。',
    '「星穹歌劇院」是最精緻的舞台，比其他舞台更吃顯示卡。開播前先播一段副歌，不順就用高效能模式。');
  assert.ok(phrases.length > 15);
  for (const phrase of phrases) assert.equal(rows[phrase]?.length, 4, phrase);
});
