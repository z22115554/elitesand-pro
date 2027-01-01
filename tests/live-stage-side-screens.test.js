'use strict';
// Side-screen hanging points are per venue. The browser check against the real
// triangles is manual; this keeps the table complete and free of coarse clashes.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dir = path.join(__dirname, '../live-stage');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const source = read('space.js');
const context = { world: null };
vm.runInNewContext(source.slice(0, source.indexOf('// Decide once per song')) +
  '\nthis.profiles=STAGE_PROFILES;this.fallback=DEFAULT_PROFILE;', context);
const { profiles, fallback } = context;
const W = 1.9, H = 2.7;

test('every venue has its own pair of side-screen slots', () => {
  const sets = read('engine/sets.js');
  const ids = [...sets.slice(sets.indexOf('const places={'), sets.indexOf('};')).matchAll(/^ (\w+):'/gm)].map(m => m[1]).filter(id => id !== 'tour');
  assert.ok(ids.length >= 13);
  for (const id of ids) {
    const sides = profiles[id]?.sides;
    assert.ok(sides, id + ' has no side-screen slots');
    for (const key of id === 'studio' ? ['narrow'] : ['narrow', 'wide']) {
      const [x, y, , yaw, s] = sides[key];
      assert.ok(sides[key].slice(0, 5).every(Number.isFinite), id + ' ' + key);
      assert.ok(x - W * s / 2 > 2.3, id + ' ' + key + ' covers the singer');
      assert.ok(y - H * s / 2 > .5, id + ' ' + key + ' reaches the deck');
      assert.ok(yaw > 0 && yaw < .6 && s > .6 && s < 1.2);
    }
  }
  assert.ok(fallback.sides.narrow && fallback.sides.wide);
});

test('the wide slot stays outside the centre LED cabinet', () => {
  for (const [id, { sides, wallPos }] of Object.entries(profiles)) {
    if (!sides.wide) continue;
    const [x, , , yaw, s] = sides.wide, edge = 5.28 * (wallPos.s || 1);
    assert.ok(x - W * s / 2 * Math.cos(yaw) > edge - .35, id);
  }
});

test('the cabinets open in place and the desk loads the module before the mixer', () => {
  const html = read('index.html'), module = read('side-screens.js');
  assert.ok(html.indexOf('src="side-screens.js"') > 0 && html.indexOf('src="side-screens.js"') < html.indexOf('src="mixer.js"'));
  assert.ok(html.indexOf('src="engine/stages/finery.js"') < html.indexOf('src="engine/stages/aurora.js"'));
  assert.match(module, /open\.value/);
  assert.doesNotMatch(read('mixer.js'), /3\.65|5\.88/);
});

test('haze cones never print a cut edge on a lit screen', () => {
  // Side cabinets draw after every cone; cones thin out before the centre wall.
  const module = read('side-screens.js');
  assert.match(module, /for\(const m of \[face,strip,shell,frame\]\)m\.transparent=true/);
  assert.match(module, /renderOrder=ORDER/);
  const cones = ['stage.js', 'lighting.js', 'tidal/tidal.js', 'lumen.js'].map(f => read('engine/stages/' + f)).join('').match(/\*hazeClear\(\w+\)/g);
  assert.equal(cones.length, 5);
  const wall = read('wall.js');
  assert.match(wall, /HazeWall\.set\(null,false\)/);
  assert.match(wall, /HazeWall\.set\(stageProfile\(\)\.wallPos,true,mode==='text'&&look.active\)/);
});
