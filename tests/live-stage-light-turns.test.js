'use strict';
// Only one team of moving heads sweeps at a time. The rest hold a mirrored
// frame, and the last refrain is the one that opens the whole rig.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dir = path.join(__dirname, '../live-stage');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');

class Vec {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
const beat = .5, bar = beat * 4;
const parts = [['verse', 0, 16], ['chorus', 16, 48], ['bridge', 48, 56], ['chorus', 56, 88], ['outro', 88, 100]]
  .map(([label, start, end]) => ({ label, start, end, energy: label === 'chorus' ? .8 : .4 }));

function desk({ venue = 'shore', style = 'ballad', heads, seed = 7, patch = {} } = {}) {
  const pivots = heads || [2, 4, 6].flatMap(x => [new Vec(-x, 7, -2), new Vec(x, 7, -2)]);
  const context = vm.createContext({
    console, THREE: { Vector3: Vec, Vector4: Vec }, window: {}, quickTweaks: {},
    opts: { style, fx: 1, light: 'auto', atmosphere: 'auto', showPalette: 'auto' },
    resolveEffectiveStyle: s => s, sourceShots: { parts }, sectionBoundsFor: () => parts[0],
    track: { zero: 0, beat, world: { scene: venue, seed }, meta: {}, phrases: [], audio: { energy: Array(5000).fill(150), energyRate: 50 } },
    ProShow: { read: () => patch }, pivots
  });
  const source = read('engine/stages/lighting.js').replace(' return {dressed,', ' return {patchRows,addresses,dressed,');
  vm.runInContext(read('schema/live-stage-defaults.js') + read('engine/stages/arena.js') + source +
    '\nthis.lights=LiveLighting;lights.patchRows(pivots.map(pivot=>({pivot})),new Set());', context);
  const shot = { start: 0, end: 100, section: 'verse' };
  const aims = t => {
    const cue = context.lights.score(t, { h: 3 }, { shot, light: 'venue' });
    return pivots.map(p => { const o = cue.choreo.aim(new Vec(), p, new Vec(p.x, 0, 0), p.y < 2); return [o.x, o.y, o.z]; });
  };
  const moving = t => {
    const a = aims(t), b = aims(t + .02);
    return a.map((v, i) => Math.hypot(...v.map((n, j) => n - b[i][j])) > .004);
  };
  return { context, pivots, aims, moving, address: p => context.lights.addresses.get(p) };
}

test('mirrored pairs share a team and every team exists', () => {
  const rigs = {
    pairs: [2, 4, 6].flatMap(x => [new Vec(-x, 7, 0), new Vec(x, 7, 0)]),
    large: [1, 2, 3, 4, 5].flatMap(x => [new Vec(-x, 7, 0), new Vec(x, 7, 0), new Vec(-x, .3, 0), new Vec(x, .3, 0)]),
    lone: [new Vec(-3, 7, 0), new Vec(3, 7, 0)]
  };
  for (const [name, heads] of Object.entries(rigs)) {
    const d = desk({ heads });
    for (const p of heads) {
      const twin = heads.find(q => q.x === -p.x && q.y === p.y);
      assert.equal(d.address(p).team, d.address(twin).team, name);
    }
    const teams = new Set(heads.map(p => d.address(p).team));
    assert.equal(teams.size, name === 'lone' ? 1 : 3, name);
    assert.equal(d.address(heads[0]).teams, name === 'lone' ? 2 : 3, name);
  }
});

test('an ordinary chorus moves one team, the last chorus moves them all', () => {
  for (const style of ['ballad', 'fast']) for (let seed = 1; seed < 9; seed++) {
    const d = desk({ style, seed }), seen = new Set(), events = d.context.lights.timeline().events;
    for (let t = 18; t < 47; t += .3) {
      // Cathedral columns are parked by design and settle together.
      if (events.some(e => e.effect === 'cathedralBeams' && t > e.start - .1 && t < e.end + .1)) continue;
      const m = d.moving(t);
      assert.ok(m.filter(Boolean).length <= 2, [style, seed, t].join());
      m.forEach((on, i) => { if (on) seen.add(d.address(d.pivots[i]).team); });
    }
    assert.equal(seen.size, 3, 'every team gets a turn');
    let most = 0;
    for (let t = 58; t < 87; t += .3) most = Math.max(most, d.moving(t).filter(Boolean).length);
    assert.equal(most, 6);
  }
});

test('heads hand over without a jump and only depend on song time', () => {
  for (const style of ['ballad', 'fast']) {
    const d = desk({ style }), events = d.context.lights.timeline().events;
    const later = JSON.stringify(d.aims(30.7));
    d.aims(80); d.aims(3);
    assert.equal(JSON.stringify(d.aims(30.7)), later);
    // A turn starts and ends parked, so changing the look moves nothing.
    for (const e of events.filter(e => e.start > 18 && e.end < 47)) {
      const a = d.aims(e.start - .001), b = d.aims(e.start + .001);
      a.forEach((v, i) => assert.ok(Math.hypot(...v.map((n, j) => n - b[i][j])) < .05, style + ' ' + e.effect));
    }
  }
});

test('a look picked on the desk still uses the whole rig', () => {
  const d = desk({ patch: { ld: 'vortexSpin', ldStart: 16 } });
  assert.equal(d.moving(25).filter(Boolean).length, 6);
  const swept = desk({ patch: { sweep: 'parallel', sweepStart: 16 } });
  assert.equal(swept.moving(35).filter(Boolean).length, 6);
});

test('the last chorus is never given to parked columns', () => {
  for (const venue of ['shore', 'tidal', 'aurora', 'noel']) for (const style of ['ballad', 'fast', 'rock', 'concert']) {
    for (let seed = 1; seed < 40; seed++) {
      const d = desk({ venue, style }); d.context.track.world.seed = seed;
      const late = d.context.lights.timeline().events.filter(e => e.start >= 56 && e.start < 88).map(e => e.effect);
      for (const parked of ['cathedralBeams', 'eclipsePillars', 'whiteMatrix']) assert.ok(!late.includes(parked), [venue, style, seed].join());
    }
  }
});
