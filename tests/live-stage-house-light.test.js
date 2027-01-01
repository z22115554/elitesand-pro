'use strict';
// The haze, colour on the people and floor reflection must follow one beat
// clock and one set of channels in front and reverse views.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../live-stage', name), 'utf8');
const parts = ['verse', 'chorus', 'bridge', 'chorus', 'outro'].map((label, i) =>
  ({ label, start: 16*i, end: 16*(i+1), energy: label === 'chorus' ? .8 : .4 }));

function desk(scene = 'tidal') {
  const context = vm.createContext({
    console, quickTweaks: {}, opts: { fx: 1, style: 'fast', light: 'auto', atmosphere: 'auto', showPalette: 'auto' },
    sourceShots: { parts }, sectionBoundsFor: () => parts[0], resolveEffectiveStyle: s => s,
    track: { zero: 0, beat: .5, world: { scene, seed: 7 }, meta: {}, phrases: [],
      audio: { energy: Array(4000).fill(150), energyRate: 50 } },
    frameLook: {}, singerLighting: {}, image: { height: 1080 }, rad: Math.PI / 180,
    mix: (a, b, k) => a+(b-a)*k,
    smooth(a, b, x) { const k = Math.min(1, Math.max(0, (x-a)/(b-a))); return k*k*(3-2*k); }
  });
  context.window = context;
  vm.runInContext(read('engine/three.js'), context);
  const T = context.T = context.THREE;
  context.lens = new T.PerspectiveCamera(45, 16 / 9, .06, 130);
  context.V = (...xyz) => new T.Vector3(...xyz);
  vm.runInContext(['schema/live-stage-defaults.js', 'engine/stages/arena.js', 'engine/stages/lighting.js', 'engine/crowd.js']
    .map(read).join('\n') + '\nthis.desk=LiveLighting;', context);
  const shot = { start: 0, end: 80, section: 'verse' };
  function cue(t, patch = {}) {
    context.ProShow = { read: () => patch };
    return context.desk.score(t, { h: 3 }, { shot, light: 'venue' });
  }
  return { context, T, cue, shot };
}

function house() {
  const { context, T } = desk(), root = new T.Group();
  const gains = root.userData.lampGains = Array(9).fill(1), level = { value: 1 };
  const ports = [-1,1].flatMap(side => [false,true].map(wing => ({
    side, wing, channel: +(side > 0), origin: new T.Vector3(side*(wing ? 9 : 2), wing ? 3 : .18, .45)
  })));
  root.userData.houseRig = { ports, level, crowd: 8 };
  const house = context.HouseCrowd.build(root, 'tidal', () => .5, true);
  const cue = context.singerLighting.cue = {
    energy: .75, master: 1, rimLeft: [1,0,0], rimRight: [0,0,1], haze: 1,
    arena: {}, houseSweep: { final: true, level: 1, clock: 1 }
  };
  const people = house.group.children.find(m => m.geometry?.isInstancedBufferGeometry);
  const beams = house.group.children.filter(m => m.material?.uniforms?.airPower);
  assert.equal(beams.length, 1);
  const beam = beams[0], u = people.material.uniforms;
  function frame(behind = false) {
    house.update(51, { d: 9, house: behind });
    return u.pools.value.slice(0, ports.length).map(v => v.toArray());
  }
  return { frame, context, cue, level, gains, beam, people, u, ports };
}

test('house lighting follows section and beat but gives way to blackouts and manual cues', () => {
  const { context, cue, shot } = desk();
  const find = i => {
    for (let t = parts[i].start+1; t < parts[i].end; t += .5) if (cue(t).houseSweep?.level > 0) return t;
    assert.fail('no active light in section ' + i);
  };
  const a = find(1), b = find(3), ordinary = cue(a).houseSweep, finale = cue(b).houseSweep;
  assert.equal(ordinary.final, false);
  assert.equal(finale.final, true);
  assert.ok(finale.level > ordinary.level);
  assert.equal(cue(b, { speed: .5 }).houseSweep.clock, finale.clock / 2);
  assert.ok(cue(b+.1).houseSweep.level < finale.level);
  for (const patch of [{ master: 0 }, { solo: 'zone_tidal_0' }, { ld: 'soloFollow' }, { sweep: 'cross' },
    { laser: 'laserBreak' }, { blinder: 'off' }, { hall: 'isolate' }, { hall: 'rest' }, { hall: 'off' }]) {
    assert.equal(cue(b, patch).houseSweep, undefined, JSON.stringify(patch));
  }
  shot.cueEdit = { locked: true };
  assert.equal(cue(b).houseSweep, undefined);
  delete shot.cueEdit;
  context.quickTweaks.lessFx = true;
  assert.equal(cue(b).houseSweep, undefined);
  context.quickTweaks.lessFx = false;
  context.opts.atmosphere = 'off';
  assert.equal(cue(b).houseSweep, undefined);
  const studio = desk('studio');
  assert.equal(studio.cue(b), null);
  assert.equal(studio.context.HouseCrowd.build(new studio.T.Group(), 'studio', Math.random), null);
});

test('one geometry shares world-space lamp positions with the seat shader on both sides of the stage', () => {
  const { frame, context, cue, u, ports, beam, people } = house();
  const first = frame();
  assert.equal(u.washCount.value, ports.length);
  for (const key of ['ports','pools','washRGB']) assert.equal(u[key], beam.material.uniforms[key]);
  assert.equal(beam.material.forceSinglePass, true);
  assert.equal(beam.geometry.index.count, ports.length*3*6);
  assert.match(people.material.vertexShader, /spill=receive\(seat\.xyz\)/);
  assert.match(people.material.fragmentShader, /tone\+=spill/);
  for (let i = 0; i < ports.length; i++) {
    assert.equal(u.ports.value[i], ports[i].origin);
    assert.ok(first[i][2] > 5 && first[i].every(Number.isFinite));
  }
  context.lens.position.set(-14,6,24);
  assert.deepEqual(frame(true), first);
  cue.houseSweep.clock += 4;
  assert.notDeepEqual(frame(), first);
  cue.houseSweep.clock -= 4;
  assert.deepEqual(frame(), first);
});

test('console trims and audience visibility gate haze, footprints and received light together', () => {
  const { frame, context, cue, level, gains, u, beam } = house();
  const weights = () => Array.from(u.washRGB.value.slice(0,4), v => v.length());
  frame();
  const full = weights();
  assert.ok(full.every(w => w > 0));
  level.value = .25;
  frame();
  assert.deepEqual(weights(), full.map(v => v*.25));
  level.value = 1;
  gains[0] = 0;
  frame();
  assert.deepEqual(weights(), [0,0,full[2],full[3]]);
  gains[0] = 1;
  cue.arena.wings = 0;
  frame();
  assert.deepEqual(weights(), [full[0],0,full[2],0]);
  cue.haze = 0;
  frame();
  assert.equal(beam.material.uniforms.airPower.value, 0);
  assert.ok(weights()[0] > 0);
  for (const [target,key,value] of [[level,'value',0], [gains,8,0], [cue.arena,'front',0], [cue.arena,'crowd',0],
    [context.frameLook,'talk',true], [context.opts,'fx',0], [context.quickTweaks,'lessFx',true],
    [context.opts,'atmosphere','off'], [context.singerLighting,'cue',null]]) {
    const prev = target[key];
    target[key] = value;
    frame();
    assert.equal(beam.visible, false, String(key));
    assert.equal(u.washCount.value, 0, String(key));
    target[key] = prev;
    frame();
    assert.equal(beam.visible, true);
  }
});
