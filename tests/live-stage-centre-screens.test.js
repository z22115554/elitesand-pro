'use strict';
// Every venue brings its own LED outline and floor lamps. Contact with the real
// triangles is checked in a browser by hand; this guards the tables and the grade.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dir = path.join(__dirname, '../live-stage');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const load = (source, expose, context = {}) => { vm.runInNewContext(source + '\n' + expose, context); return context; };
const space = read('space.js');
const { profiles } = load(space.slice(0, space.indexOf('// Decide once per song')), 'this.profiles=STAGE_PROFILES', { world: null });
const { screens } = load(read('centre-screens.js'), 'this.screens=CentreScreens', {
  window: {}, THREE: { Vector3: class {} }, tau: Math.PI * 2, sin: Math.sin, cos: Math.cos, abs: Math.abs, hypot: Math.hypot });
const venues = Object.keys(profiles).filter(id => id !== 'studio');

test('every venue has a different, valid screen outline', () => {
  assert.ok(venues.length >= 12);
  const used = venues.map(id => profiles[id].screen?.shape);
  for (const [i, shape] of used.entries()) assert.ok(screens.shapes.includes(shape), venues[i] + ' ' + shape);
  assert.equal(new Set(used).size, used.length);
});

test('outlines stay inside the measured cabinet and light exactly their own area', () => {
  const [w, h] = screens.size;
  for (const shape of screens.shapes) {
    const def = screens.outline(shape);
    assert.ok(def.hang || def.legs?.length, shape + ' floats');
    for (const points of def.panels) {
      for (const [x, y] of points) assert.ok(Math.abs(x) <= w / 2 + .001 && Math.abs(y) <= h / 2 + .001, shape + ' ' + x + ',' + y);
      // The lit face covers exactly the outline, notches included.
      const xs = [...new Set(points.map(p => p[0]))].sort((p, q) => p - q);
      const face = xs.slice(1).reduce((sum, r, i) => sum + (r - xs[i] < 1e-6 ? 0 : screens.strips(points, xs[i], r)
        .reduce((s, [lo, hi]) => s + (hi[0] - lo[0] + hi[1] - lo[1]) / 2 * (r - xs[i]), 0)), 0);
      const area = points.reduce((s, [x, y], i) => { const q = points[(i + 1) % points.length]; return s + (x * q[1] - q[0] * y) / 2; }, 0);
      assert.ok(area > 0 && Math.abs(face - area) < 1e-3, shape + ' ' + face + ' vs ' + area);
    }
  }
});

test('the middle leaf of the fan is wide enough for a face', () => {
  const width = screens.outline('fan').panels.map(l => Math.max(...l.map(p => p[0])) - Math.min(...l.map(p => p[0])));
  assert.ok(width[3] > 2.2, String(width));
});

test('a shaft that dips behind the screen does not come back as a floating ball', () => {
  const source = read('engine/stages/lighting.js');
  const at = source.indexOf('const HazeWall={'), end = source.indexOf('\n};\n', at) + 4;
  const { haze } = load(source.slice(at, end), 'this.haze=HazeWall',
    { THREE: { Vector4: class { constructor(...v) { this.set(...v); } set(x, y, z, w) { Object.assign(this, { x, y, z, w }); } } } });
  const p = (x, y, z) => ({ x, y, z });
  assert.equal(haze.passes(p(1.8, 7.1, -3.6), p(-.8, 2.5, -1.7)), 1);
  haze.set({ y: 3.8, z: -3.5, s: 1 }, true);
  assert.ok(haze.passes(p(1.8, 7.1, -3.6), p(-.8, 2.5, -1.7)) < .3);
  assert.equal(haze.passes(p(3, 7, 3), p(0, 0, 0)), 1);
});

test('floor lamps are dressed for every venue and stand clear of the singer', () => {
  const source = read('engine/stages/lighting.js'), at = source.indexOf('const dress={');
  const { dress } = load(source.slice(at, source.indexOf('const dressed=', at)), 'this.dress=dress');
  for (const id of venues) {
    assert.ok(dress[id], id);
    assert.ok(dress[id].x > 1.1 && Number.isFinite(dress[id].z), id);
  }
});

test('scene light is graded from float targets that never carry a NaN', () => {
  const theatre = read('engine/theatre.js'), stage = read('engine/stages/stage.js');
  assert.match(theatre, /EXT_color_buffer_float[\s\S]{0,140}HalfFloatType:T\.UnsignedByteType/);
  assert.match(theatre, /mirror=rt\(\.57,0,true,T\.UnsignedByteType\)/);
  assert.match(stage, /floatBitsToUint\(o\)&0x7f800000u/);
});

test('the desk loads the outlines before the wall that builds them', () => {
  const html = read('index.html');
  const own = html.indexOf('src="centre-screens.js"');
  assert.ok(own > 0 && own < html.indexOf('src="wall.js"'));
});
