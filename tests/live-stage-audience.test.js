'use strict';
// The audience is a function of song time, and the lens turns round to it only
// where the programme leaves the camera to the automatic director.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dir = path.join(__dirname, '../live-stage');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const beat = .5;
const parts = [['intro', 0, 8], ['verse', 8, 24], ['pre_chorus', 24, 32], ['chorus', 32, 48], ['verse', 48, 64],
  ['chorus', 64, 80], ['interlude', 80, 88], ['ochisabi', 88, 96], ['chorus', 96, 112], ['outro', 112, 126]]
  .map(([label, start, end]) => ({ label, start, end, energy: .6 }));

function desk({ venue = 'tidal', style = 'concert', words = [], opts = {}, tweaks = {}, locks = {}, seed = 7 } = {}) {
  const plan = { style, palette: 'aurora', snaps: [] };
  const context = vm.createContext({
    window: {}, console, quickTweaks: { ...tweaks }, motionNames: {}, locks,
    opts: { style: 'auto', fx: 1, roam: 'auto', atmosphere: 'auto', frame: 'auto', ...opts },
    LiveLighting: { timeline: () => plan }, sourceShots: { parts },
    directorRuleFor: section => ({ shotPool: section === 'verse' ? ['figures'] : ['figures', 'vistas'] }),
    mix: (a, b, k) => a + (b - a) * k,
    track: { zero: 0, beat, world: { scene: venue, seed }, phrases: [{ words }], audio: {} }
  });
  vm.runInContext(read('schema/live-stage-defaults.js') + '\n' + read('engine/crowd.js') + '\nthis.house=window.HouseCrowd;', context);
  // Four seconds a shot, the wide ones in turn, as the planner leaves them.
  const list = [];
  for (const p of parts) for (let t = p.start, i = 0; t < p.end; t += 4, i++) list.push({
    start: t, end: Math.min(p.end, t + 4), section: p.label, role: i % 2 ? 'vistas' : 'figures', arc: { partObj: p },
    rig: { choice: 'push' }, key: null
  });
  const turned = (auto = () => true) => { context.house.direct(list, auto); return list.filter(s => s.specialMove === 'houseView'); };
  return { context, list, turned, sample: (t, e = .5, talk = false) => context.house.sample(t, e, talk) };
}

test('the page loads the audience after the drawing engine it extends', () => {
  const page = read('index.html');
  assert.ok(page.indexOf('engine/theatre.js') > 0 && page.indexOf('engine/crowd.js') > page.indexOf('engine/theatre.js'));
});

function audienceScene() {
  const { context } = desk();
  vm.runInContext(read('engine/three.js'), context);
  const T = context.T = context.window.THREE;
  const lens = new T.PerspectiveCamera(45, 16 / 9, .06, 130);
  const root = new T.Group();
  Object.assign(context, {
    lens, rad: Math.PI / 180, image: { height: 1080 }, V: (...xyz) => new T.Vector3(...xyz),
    smooth(a, b, x) { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k*k*(3-2*k); },
    frameLook: {}, singerLighting: { cue: { energy: .7 } }
  });
  return {
    ...context,
    build(scene, lite = false) {
      let seed = 17;
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      return context.house.build(root, scene, random, lite);
    }
  };
}

test('All venue seats stay on the audience side of the apron in a single instanced batch', () => {
  const { build, house } = audienceScene();
  for (const [id, plan] of Object.entries(house.halls)) for (const lite of [false, true]) {
    const crowd = build(id, lite);
    const batches = crowd.group.children.filter(o => o.geometry?.isInstancedBufferGeometry);
    assert.equal(batches.length, 1, id);
    const { geometry, material } = batches[0], seats = geometry.attributes.seat;
    assert.equal(material.forceSinglePass, true);
    assert.equal(geometry.instanceCount, seats.count);
    assert.ok(seats.count >= (lite ? 850 : 2000), id);
    for (let i = 0; i < seats.count; i++) {
      const x = seats.getX(i), z = seats.getZ(i), lip = plan.edge - Math.min(9, plan.bow*x*x);
      assert.ok(z - lip > .62, id + ' crosses the barrier');
      if (i) assert.ok(z >= seats.getZ(i - 1), id + ' front order');
    }
    crowd.dispose();
  }
});

test('A close, side, reverse, or empty shot keeps the exact same people in their world seats', () => {
  const { build, lens } = audienceScene();
  for (const id of ['aurora', 'tidal', 'shore']) {
    const crowd = build(id), people = crowd.group.children[0], front = people.geometry;
    const { seat, who } = front.attributes, original = seat.array.slice();
    const uniforms = people.material.uniforms;
    for (const [x,y,z,h,house,emptyStage] of [
      [0, 1, 3, 1.6, false, false], [7, 1, .2, 3, false, false], [0, 9, 11, 7, false, true],
      [-1, 2, -4, 3.4, true, false], [1, 2, -5, 4, true, true], [0, 1, 8, 5, false, false]
    ]) {
      lens.position.set(x,y,z); lens.lookAt(0,1,0); lens.updateMatrixWorld();
      crowd.update(34, { d: lens.position.length(), elev: Math.atan2(y-1, Math.hypot(x,z)), h, house, emptyStage });
      assert.ok(crowd.group.visible && people.visible);
      assert.equal(uniforms.performer.value, +!emptyStage);
      if (!house) assert.equal(people.geometry, front);
      else {
        const rev = people.geometry.attributes;
        assert.equal(rev.seat.count, seat.count);
        for (let i = 0; i < seat.count; i++) for (let c = 0; c < 4; c++) {
          const j = (seat.count-1-i)*4+c;
          assert.equal(rev.seat.array[j], original[i*4+c]);
          assert.equal(rev.who.array[j], who.array[i*4+c]);
        }
      }
      assert.equal(uniforms.veil.value, house && crowd.plan.clear ? crowd.plan.edge+.3 : 1e6);
    }
    assert.deepEqual(seat.array, original);
    crowd.dispose();
  }
});

test('Opening, refrain and farewell orbit a centred performer with the front row in view', () => {
  const { house, lens, V, rad } = audienceScene();
  for (const kind of ['open', 'refrain', 'farewell']) for (const side of [-1, 1]) {
    const [start, end] = house.house(kind, { start: 5, end: 10 }, side).keys.map(k => k.v);
    assert.ok(start[2]*end[2] < 0 && start[0] < end[0], 'arc and pullback remain');
    for (let i = 0; i <= 20; i++) {
      const [h,y,pan,tilt,d,x,roll] = start.map((v,j) => v+(end[j]-v)*i/20);
      assert.equal(x, 0);
      const elev = tilt*rad, yaw = pan*rad, run = -d*Math.cos(elev);
      lens.position.set(run*Math.sin(yaw), y+d*Math.sin(elev), run*Math.cos(yaw));
      lens.fov = 2*Math.atan(h/(2*d))/rad;
      lens.lookAt(0,y,0); lens.rotateZ(roll*rad); lens.updateMatrixWorld(); lens.updateProjectionMatrix();
      for (const height of [0, 1.0, 2.01]) {
        const p = V(0,height,0).project(lens);
        assert.ok(Math.abs(p.x) < .02 && Math.abs(p.y) < .96, kind + ' performer');
      }
      for (const hall of Object.values(house.halls)) {
        const p = V(0,hall.head,hall.edge+.75).project(lens);
        assert.ok(Math.abs(p.x) < .85 && Math.abs(p.y) < .9 && p.z < 1, kind + ' first row');
      }
    }
  }
});

test('Camera changes can fade an occluding seat, never translate it, even in depth-compressed reverse views', () => {
  const { build } = audienceScene();
  const crowd = build('lumen');
  const { vertexShader: source, uniforms } = crowd.group.children[0].material;
  for (const key of ['ahead', 'stand', 'low', 'singer']) assert.ok(!(key in uniforms), key);
  assert.match(source, /vec3 tangent=normalize\(vec3\(seat\.z,0\.,-seat\.x\)\)/);
  assert.match(source, /vec3 p=seat\.xyz\+tangent\*/);
  assert.doesNotMatch(source.slice(source.indexOf('float d=-'), source.indexOf('p+=right*c.x')), /\bp(?:\.[xyz]+)?\s*[-+*/]?=/);
  assert.match(source, /smoothstep\([^;]+length\(ray\)\)/);
  assert.match(source, /if\(performer>\.5\)[\s\S]+if\(k>0\.&&k<1\.\)[\s\S]+seen\*=1\.-crossFade/);
  assert.match(source, /k>\.001&&k<1\.\)c\.z\+=projectionMatrix/);
  crowd.dispose();
});

test('every concert stage has an audience and the studio has none', () => {
  const halls = desk().context.house.halls, scenes = Object.keys(halls);
  for (const id of ['vermilion', 'tidal', 'glacier', 'philharmonic', 'aurora', 'shore', 'nocturne', 'kagura', 'lumen', 'foundry', 'abyss', 'pocket', 'noel', 'celestia'])
    assert.ok(scenes.includes(id), id);
  assert.ok(!scenes.includes('studio'));
  assert.equal(desk({ venue: 'studio' }).turned().length, 0);
});

test('the lens turns round at the opening, in one refrain and in the farewell', () => {
  const d = desk(), shots = d.turned();
  assert.deepEqual(shots.map(s => s.section), ['intro', 'chorus', 'outro']);
  assert.equal(shots[1].arc.partObj, parts[5], 'the last refrain keeps its lenses in the house');
  assert.notEqual(d.list.at(-1).specialMove, 'houseView', 'the song ends on the singer');
  for (let i = 1; i < shots.length; i++) assert.ok(shots[i].start - shots[i - 1].start >= 16);
  for (const s of shots) {
    assert.equal(s.rig.house, true);
    assert.equal(s.emptyStage, false);
    for (const k of s.rig.keys) assert.ok(k.v.length === 7 && k.v.every(Number.isFinite), 'a full camera key');
  }
});

test('the song can keep its opening shot and its scored moves', () => {
  const d=desk({seed:0});
  assert.ok(!d.turned().some(s=>s.section==='intro'));
  const freeze=desk();
  for(const s of freeze.list)s.rig.formation='strobeFreeze';
  assert.ok(freeze.turned().some(s=>s.section==='chorus'));
  for(const key of ['headline','formation']){
    const show=desk();
    for(const s of show.list)s.rig[key]=key==='formation'?'iceLattice':true;
    assert.equal(show.turned().length,0);
  }
});

test('hand-made and locked shots are never replaced', () => {
  assert.equal(desk().turned(() => false).length, 0);
  assert.equal(desk({ locks: { auto: { id: 1 } } }).turned().length, 0);
  assert.equal(desk({ opts: { roam: 'fixed' } }).turned().length, 0);
  const d = desk();
  for (const s of d.list) s.cueEdit = { key: 'on' };
  assert.equal(d.turned().length, 0);
});

test('quiet choices keep the lens on the singer', () => {
  for (const tweaks of [{ steady: true }, { moreSinger: true }, { lessFx: true }]) assert.equal(desk({ tweaks }).turned().length, 0, JSON.stringify(tweaks));
  for (const opts of [{ fx: 0 }, { style: 'minimal' }, { atmosphere: 'off' }]) assert.equal(desk({ opts }).turned().length, 0, JSON.stringify(opts));
});

test('the same second always looks the same, in any order', () => {
  const words = [{ start: 40, end: 42.5 }], a = desk({ words }), b = desk({ words });
  const times = [0, 3, 8.2, 24.4, 33, 41, 42.6, 65, 90, 97, 120, 125.9];
  const forward = times.map(t => JSON.stringify(a.sample(t)));
  assert.deepEqual([...times].reverse().map(t => JSON.stringify(b.sample(t))).reverse(), forward);
});

test('the house follows the song sheet', () => {
  const d = desk({ words: [{ start: 40, end: 42.5 }, { start: 43, end: 43.2 }] });
  assert.ok(d.sample(.1).lit < d.sample(7.5).lit, 'the lights come up through the opening');
  assert.ok(d.sample(36).pump > d.sample(16).pump, 'a refrain moves harder than a verse');
  assert.ok(d.sample(31.9).raise > d.sample(24.8).raise, 'arms rise towards the refrain');
  assert.ok(d.sample(41.5).hold > .95 && d.sample(39.8).hold < .1 && d.sample(43.1).hold < .1, 'a long note is held, a short one is not');
  assert.ok(d.sample(50, .5, true).level < .5, 'talking leaves the house dim');
  const quiet = d.sample(92);
  assert.deepEqual([...quiet.a], [...quiet.b], 'the quiet last verse is one colour');
  assert.ok(d.sample(125.5).lit < d.sample(116).lit, 'the lights go down at the end');
});

test('nobody pumps a slow song', () => {
  assert.ok(desk({ style: 'ballad' }).sample(36).pump < desk().sample(36).pump * .3);
});

test('songs without a section sheet still draw', () => {
  const d = desk();
  d.context.sourceShots = null;
  for (const t of [0, 10, 100]) for (const [k, v] of Object.entries(d.sample(t))) if (typeof v === 'number') assert.ok(Number.isFinite(v), k);
});

test('every new audience line covers all supported locales', () => {
  const lang = {};
  for (const file of ['lang-guide.js', 'lang-stage.js']) vm.runInNewContext(read(file), { window: { StageLocale: { add: data => Object.assign(lang, data) } } });
  const line = read('handbook.js').match(/\['觀眾席','([^']+)'\]/)?.[1];
  for (const key of ['台上看觀眾席', line]) {
    assert.equal(lang[key]?.length, require('../public/js/i18n').LOCALES.length - 1, key);
    assert.ok(lang[key].every(text => text.trim()));
  }
});

test('from on stage every beam is drawn over the house, never cut by it', () => {
  const source = read('engine/crowd.js'), order = name => +source.match(new RegExp(name + '\\.renderOrder=behind\\?([\\d.]+)'))[1];
  assert.ok(order('pit') < order('people'));
  // Light cones, tidal's shafts and the shared venue fans start at 3.
  for (const file of ['engine/stages/lighting.js', 'engine/stages/tidal/tidal.js', 'engine/venue.js'])
    for (const [, value] of read(file).matchAll(/(?:fan|shafts|cone|glows)\w*\.renderOrder=([\d.]+)/g)) assert.ok(order('people') < +value, file);
  assert.match(source, /pit\.material\.depthWrite=!behind/);
});

test('set walls past the lip cannot cut the seats in two', () => {
  const source = read('engine/crowd.js'), { halls } = desk().context.house;
  for (const id of ['aurora', 'vermilion', 'glacier', 'lumen', 'pocket']) assert.ok(halls[id].clear, id);
  // Everything that belongs to the house goes through the same depth rule and gets its uniform.
  for (const name of ['vertex', 'pitVertex', 'wallVertex', 'deckVertex', 'spotVertex', 'rayVertex'])
    assert.match(source, new RegExp(`const ${name}=nearer\\+[\\s\\S]{0,4200}?seatAt\\(`), name);
  assert.match(source, /uniforms:\{\.\.\.uniforms,veil\}/);
  assert.match(source, /u\.veil\.value=behind&&plan\.clear\?plan\.edge\+\.3:1e6/);
});

test('Skies drawn by angle keep their wrap out of the view towards the audience', () => {
  // atan(x,-z) jumps straight behind the front row, right where the lens on stage looks.
  for (const stage of ['kagura', 'shore', 'noel']) {
    assert.match(read('engine/stages/' + stage + '.js'), /=d\.z>0\.\?2\.6\+atan\(-d\.x,d\.z\):atan\(d\.x,-d\.z\)/, stage);
  }
});
