'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const AdmZip = require('adm-zip');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);

const store = require('../server/services/alert-designs');
const { sniffFormat } = require('../server/services/alert-media');
const { requireMediaAccess } = require('../server/middleware/require-media-access');
const router = require('../server/routes/api/alert-designs');
const auth = require('../server/services/auth-store');
const dir = (...parts) => path.join(isolated.env.ELITESAND_DATA_DIR, ...parts);
const fixture = name => fs.readFileSync(path.join(__dirname, '../public', name));
const design = (patch = {}) => ({ version: 1, event: 'sub', tier: 'sub', variant: 0, duration: 4, layers: [], ...patch });
const png = fixture('img/live-stage/guide/obs-tools.png');

test('release build preserves the stage schema and its local interpreter worker', () => {
  const vm = require('node:vm');
  const { spawnSync } = require('node:child_process');
  const { PAGE_BUNDLES, TEMPLATE_IDS } = require('../tools/build-production-bundles');
  const staging = dir('staging');
  const web = (...parts) => path.join(staging, 'public', ...parts);
  fs.mkdirSync(path.join(staging, 'server', 'services'), { recursive: true });
  for (const name of ['js/alert-events.js', 'js/alert-publication.js', 'js/alert-brush-ink.js', 'js/alert-brush-data.js', 'js/alert-brush-scene.js', 'js/alert-brush-type.js', 'js/alert-brush-fx.js', 'js/alert-motif-data.js',
    'js/alert-surface.js','js/alert-signals.js','js/alert-dynamics.js','js/alert-author.js','js/alert-rules.js','js/alert-mask.js',
    'js/alert-brush.js','alert-show/design-brush.js','alert-show/motif-geometry.js','alert-show/design-motifs.js',
    'js/alert-motion.js', 'js/alert-look.js', 'alert-show/design-draw.js', 'alert-show/design-draw-worker.js',
    'alert-show/design-composition.js','js/alert-design.js', 'js/alert-geometry.js', 'js/alert-fonts.js', 'alert-show/design-stack.js', 'js/font-assets.js', 'vendor/js-interpreter.min.js', 'alert-show/catalog.json', 'alert-show/stage.html',
    'alert-show/design-pieces.js', 'alert-show/design-effects.js', 'alert-show/design-graphics.js',
    'alert-show/design-stage.js', 'alert-show/design-live.js', 'alert-show/design-script.js', ...TEMPLATE_IDS.map(id => 'js/lyric-template-' + id + '.js')]) {
    fs.mkdirSync(path.dirname(web(name)), { recursive: true });
    fs.writeFileSync(web(name), fixture(name));
  }
  for (const page of PAGE_BUNDLES) {
    fs.writeFileSync(web(page.html), page.html === 'index.html'
      ? ['alert-events','alert-motion','alert-look','alert-brush-scene','alert-brush-type','alert-brush-fx','alert-motif-data','alert-brush-ink','alert-brush-data','alert-brush','alert-signals','alert-dynamics','alert-mask','alert-author','alert-surface','alert-design','alert-geometry','font-assets','alert-fonts'].map(name => '<script src="/js/' + name + '.js"></script>').join('\n') : '');
  }
  const build = spawnSync(process.execPath, [require.resolve('../tools/build-production-bundles'), staging],
    { encoding: 'utf8', timeout: 30000 });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const read = name => fs.readFileSync(web(name), 'utf8');
  assert.match(read('alert-show/stage.html'), /src="\/js\/alert-design\.js"/);
  assert.equal(require(web('js/alert-design.js')).normalize(design()).duration, 4);
  const stage = vm.createContext({});
  stage.window = stage;
  vm.runInContext(read('js/alert-events.js'), stage);
  vm.runInContext(read('js/alert-motion.js'), stage);
  vm.runInContext(read('js/alert-look.js'), stage);
  for(const name of ['alert-brush-scene','alert-brush-type','alert-brush-fx','alert-motif-data','alert-brush-ink','alert-brush-data','alert-brush']) vm.runInContext(read('js/'+name+'.js'),stage);
  vm.runInContext(read('alert-show/motif-geometry.js'),stage);
  vm.runInContext(read('alert-show/design-motifs.js'),stage);
  const [kit]=stage.AlertMotifData;
  assert.ok(stage.AlertMotifs.patterns.has(kit.id));
  assert.ok(stage.AlertBrush.tools.has('collection') && stage.AlertBrush.tools.has('gauge'));
  assert.equal(stage.AlertBrush.read({kind:'motif'},5).params.pattern,kit.id);
  vm.runInContext(read('js/alert-signals.js'), stage);
  vm.runInContext(read('js/alert-dynamics.js'), stage);
  vm.runInContext(read('js/alert-mask.js'), stage);
  vm.runInContext(read('js/alert-author.js'), stage);
  vm.runInContext(read('js/alert-surface.js'), stage);
  vm.runInContext(read('js/alert-design.js'), stage);
  vm.runInContext(read('js/alert-geometry.js'), stage);
  vm.runInContext(read('alert-show/design-stack.js'), stage);
  assert.equal(typeof stage.AlertGeometry.world, 'function');
  assert.equal(typeof stage.AlertStack.create, 'function');
  vm.runInContext(read('js/font-assets.js'), stage);
  vm.runInContext(read('js/alert-fonts.js'), stage);
  assert.equal(typeof stage.AlertFonts.family, 'function');
  assert.equal(stage.AlertDesign.normalize(design()).event, 'sub');
  assert.match(read('alert-show/stage.html'), /design-pieces\.js[\s\S]*design-stage\.js/);
  vm.runInContext(read('alert-show/design-pieces.js'), stage);
  assert.equal(typeof stage.AlertPieces.create, 'function');
  const script = read('alert-show/design-draw.js').match(/new Worker\(['"]([^'"]*design-script\.js)['"]\)/)[1];
  let posted;
  const worker = vm.createContext({ postMessage: x => { posted = x; } });
  worker.self = worker;
  worker.importScripts = src => vm.runInContext(read(src), worker);
  vm.runInContext(read(script), worker);
  worker.onmessage({ data: { values: { name: '小樹' }, js: 'return event.name;' } });
  assert.equal(posted.result, '小樹');
});

test('native artwork, fonts, card style and motion survive save, restart and export without separate layers', async () => {
  const D = require('../public/js/alert-design');
  const root = dir('parts');
  const db = store.createStore(root);
  const { asset } = db.upload(png);
  const fontAsset = db.upload(fixture('fonts/ibm-plex-sans-latin-400-normal.woff2')).asset;
  const ref = { x: 450, y: 900, w: 920, h: 180 };
  const source = design({
    whole: { enter: 'zoom', exit: 'fade' },
    card: { custom: true, top: '#847210', radius: 300, crop: 'round' },
    pieces: {
      plate: { ...ref, ref, x: 740, angle: -30, type: 'image', asset, flipX: true, delay: 0.7 },
      rim: { ...ref, ref, type: 'text', text: '{name}', fontAsset },
      star: { visible: false },
    },
  });
  const { item } = db.save({ name: '自訂底板', design: source, apply: true });
  const d = store.createStore(root).resolveDesign('sub');
  assert.deepEqual(d, D.normalize(source));
  assert.deepEqual(d.pieces.plate.ref, ref);
  assert.equal(d.pieces.plate.x, 740);
  assert.equal(d.pieces.star.visible, false);
  assert.equal(d.card.radius, 92);
  assert.equal(d.card.crop, 'round');
  assert.equal(d.whole.enter, 'zoom');
  assert.deepEqual(D.assets(d).sort(), [asset, fontAsset].sort());
  const imported = store.createStore(dir('import-parts')).importPackage(await db.exportPackage(item.id));
  assert.deepEqual(imported.item.design, d);
  assert.deepEqual(D.normalize(design()).pieces, {});
  assert.throws(() => D.normalize(design({ pieces: { unknown: {} } })), /INVALID_DESIGN/);
  assert.throws(() => D.normalize(design({ pieces: { figure: { type: 'image', asset: fontAsset } } })), /INVALID_DESIGN/);
});

test('direct name styles keep the native slot, optional fitting, local font and uploaded fallback across export', async () => {
  const D = require('../public/js/alert-design');
  const db = store.createStore(dir('name-style'));
  const font = db.upload(fixture('fonts/ibm-plex-sans-latin-400-normal.woff2')).asset;
  const source = D.normalize(design());
  assert.equal(source.lineBox.type, undefined);
  source.lineBox = { ...source.lineBox, type: 'text', text: '{name} joined', size: 164, weight: 600, nameSize: 160,
    systemFont: 'Fixture Sans', systemFontId: 'f'.repeat(16), fontAsset: font };
  source.titleBox = { ...source.titleBox, type: 'text', autoFit: true, systemFontId: 'bad/id' };
  const saved = db.save({ name: '加入', design: source }).item;
  const d = store.createStore(dir('restore-name')).importPackage(await db.exportPackage(saved.id)).item.design;
  assert.deepEqual(d.layers, []);
  assert.equal(d.lineBox.size, 164);
  assert.equal(d.lineBox.weight, 600);
  assert.equal(d.lineBox.h, 48);
  assert.equal(d.lineBox.autoFit, false);
  assert.equal(d.lineBox.nameSize, 160);
  assert.equal(D.layer({ ...d.lineBox, nameSize: 300 }).nameSize, 300);
  assert.equal(D.layer({ ...d.lineBox, nameSize: 25 }).nameSize, 25);
  assert.equal(d.lineBox.systemFont, 'Fixture Sans');
  assert.equal(d.lineBox.systemFontId, 'f'.repeat(16));
  assert.equal(d.titleBox.systemFontId, '');
  assert.equal(d.titleBox.autoFit, true);
  assert.deepEqual(D.assets(d), [font]);
});

test('a blank composition round trips its independent layers, frame membership, cues and stock sound', async () => {
  const D = require('../public/js/alert-design');
  const db = store.createStore(dir('empty-canvas'));
  const clip = { type: 'effect', effect: 'frame', group: 4, shape: 'panel', slantRight: -16,
    delay: 2, end: 4, enter: 'leftIn' };
  const title = { type: 'text', inside: 4, x: -40, y: 1240, finish: 'ice', countUp: 0.9, depth: 12, rim: 4,
    text: '{viewers}', frames: [{ at: 2.1, curve: 'hold' },
      { at: 3, caption: '{name} / {viewers}', face: 'prism', colorFx: 'rainbow' }] };
  const layers = [title, clip, ...Object.keys(D.tools).filter(k => k !== 'frame' && k !== 'component').map(effect => ({
    type: 'effect', effect, inside: 4, label: effect, grow: 1.2,
  })), ...Array.from({ length: 26 }, () => ({ type: 'text', text: 'v' }))];
  const input = design({ event: 'raid', tier: 'r1', duration: 9.6,
    base: { visible: false }, sound: { source: 'r4:0' }, whole: { exit: 'glitch' }, layers });
  const d = D.normalize(input);
  const item = db.save({ name: '新分鏡', design: input }).item;
  const restored = store.createStore(dir('empty-import')).importPackage(await db.exportPackage(item.id)).item.design;
  assert.deepEqual(restored, d);
  assert.equal(d.base.visible, false);
  assert.equal(d.sound.source, 'r4:0');
  assert.equal(d.code.enabled, false);
  assert.equal(d.layers[0].y, 1240);
  assert.equal(d.layers[0].x, -40);
  assert.equal(D.poseAt(d.layers[1], 1.99, d.duration), null);
  assert.ok(D.poseAt(d.layers[1], 2.01, d.duration).x < 0);
  assert.equal(D.poseAt(d.layers[1], 4, d.duration), null);
  const cue = D.poseAt(d.layers[0], 3.1, d.duration);
  assert.equal(cue.face, 'prism');
  assert.equal(D.expand(cue.caption, D.values({ eventType: 'raid', name: 'Rei', n: 510 })), 'Rei / 510');
  assert.equal(D.poseAt(d.layers[0], 2.9, d.duration).face, 'ice');
  assert.notEqual(D.poseAt(d.whole, 9.5, d.duration).skew, 0);
  assert.equal(D.normalize(d).layers[0].inside, 4);
});

test('compositions reject dangling or ambiguous masks, unrecognised tools, and oversized layer collections', () => {
  const D = require('../public/js/alert-design');
  const frame = { type: 'effect', effect: 'frame', group: 1 };
  for (const layers of [[frame, frame], [{ type: 'text', inside: 1 }],
    [{ type: 'effect', effect: 'toString' }], [frame, { type: 'effect', effect: 'art', icon: 'custom' }],
    Array(D.maxLayers + 1).fill({ type: 'text' })]) {
    assert.throws(() => D.normalize(design({ layers })), /INVALID_DESIGN/);
  }
  assert.equal(D.layer({ ...frame, inside: 1 }).inside, 0);
  assert.equal(D.normalize(design({ sound: { source: '../audio' } })).sound.source, '');
});

test('keyframes use the same clock when seeking forward and backward, with holds, color and motion', () => {
  const D = require('../public/js/alert-design');
  const l = D.layer({ type: 'text', x: 64, y: 12, frames: [
    { at: 3, colorFx: 'rainbow', dx: 20 }, { at: 1, colorFx: 'tint', tone: '#000000' },
    { at: 2, dx: 100, turn: 40, zoom: 200, alpha: 20, tone: '#ffffff', colorFx: 'tint', curve: 'hold' },
  ] }, 4);
  const pos = t => D.poseAt(l,t,4);
  assert.equal(pos(3.1).fx, 'rainbow');
  assert.equal(pos(2.9).x, 164);
  assert.equal(pos(1.5).x, 114);
  assert.equal(pos(1.5).angle, 20);
  assert.equal(pos(1.5).alpha, 0.6);
  assert.equal(pos(1.5).scale, 1.5);
  assert.equal(pos(1.5).tone, '#808080');
  assert.equal(pos(4), null);
  assert.deepEqual(D.normalize(design({ layers: [l] })).layers[0], l);
  assert.throws(() => D.layer({ type: 'text', frames: Array(D.maxFrames + 1).fill({}) }), /INVALID_DESIGN/);
});

test('custom curves map elapsed time to the same progress for position and counter', () => {
  const D = require('../public/js/alert-design');
  const layer = D.layer({ type: 'text', frames: [
    { at: 0, curve: 'bezier', handles: [0, 0, 0, 1], counter: 0 },
    { at: 2, dx: 160, counter: 100 },
  ] });
  // For these handles, the midpoint of the cubic has x = 1/8 and y = 1/2.
  const frame = D.frameAt(layer, 0.25);
  assert.ok(Math.abs(frame.dx - 80) < 0.01);
  assert.ok(Math.abs(frame.counter - 50) < 0.01);
  assert.deepEqual(D.bezier([-1, -3, 2, 4]), [0, -2, 1, 3]);
  assert.equal(D.ease('in', 0.5), 0.125);
  assert.equal(D.ease('out', 0.5), 0.875);
});

test('time and value cues restart only their linked track and can be replayed after seeking', () => {
  const D = require('../public/js/alert-design');
  const d = D.normalize(design({ event: 'gift', tier: 'g1', layers: [
    { type: 'text', link: { track: 2, restart: true, lettering: true } },
    { type: 'text', uid: 17, text: '{count}', delay: 1, countUp: 2, countCurve: 'in' },
    { type: 'effect', effect: 'burst', link: { track: 4, restart: true } },
  ], cues: [
    { track: 2, trigger: 'value', source: 17, value: 11, caption: '{count}!', colorFx: 'tint', tone: '#123456', pop: 30 },
    { track: 4, trigger: 'value', source: 17, value: 82 },
    { track: 2, at: 1, caption: 'start' }, { track: 3, at: 1.75 },
  ] }));
  const values = D.values({ eventType: 'gift', n: 81 });
  const cues = D.resolveCues(d, values);
  // Counting from 1 to 81, the cubic reaches 11 halfway through the two-second count.
  assert.deepEqual(cues.map(c => c.at), [1, 1.75, 2]);
  const seek = t => D.poseAt(d.layers[0], t, d.duration, cues);
  const hit = seek(2);
  assert.equal(hit.elapsed, 0);
  assert.equal(hit.restartAt, 2);
  assert.equal(seek(1.75).restartAt, 1);
  assert.equal(seek(2.4).restartAt, 2);
  assert.equal(hit.scale, 1.3);
  assert.equal(hit.tone, '#123456');
  assert.equal(D.expand(hit.caption, values), '81!');
  assert.equal(seek(1.75).caption, 'start');
  assert.equal(seek(1.75).elapsed, 0.75);
  assert.equal(seek(0.99), null);
  assert.deepEqual(seek(2), hit);
  assert.equal(D.poseAt(d.layers[2], 3, d.duration, cues), null);
  assert.deepEqual(D.resolveCues(d, { count: 10 }).map(c => c.at), [1, 1.75]);
});

test('percentage triggers use the first crossing, including a peak between samples', () => {
  const D = require('../public/js/alert-design');
  const d = D.normalize(design({ duration: 6, layers: [
    { type: 'text', uid: 8, text: '{months}', countUp: 2, frames: [
      { at: 0, counter: 0 }, { at: 1.01, counter: 100 }, { at: 2, counter: 0 },
    ] },
  ], cues: [50, 100].map(value => ({ source: 8, trigger: 'percent', value })) }));
  const times = () => D.resolveCues(d, { months: 6 }).map(c => c.at);
  assert.deepEqual(times(), [0.505, 1.01]);
  d.layers[0].end = 1.01;
  assert.deepEqual(times(), [0.505]);
});

test('camera keyframes combine with whole-scene motion and transient cue impacts', () => {
  const D = require('../public/js/alert-design');
  const d = D.normalize(design({
    whole: { frames: [{ at: 0, dx: -10, turn: -5 }] },
    camera: { frames: [{ at: 0 }, { at: 1, dx: 40, turn: 10, zoom: 150, push: 30,
      flash: 80, flashColor: '#ffaa00', life: 0.5 }] },
    cues: [{ at: 1, push: 20, flash: 60, life: 0.5 }],
  }));
  const cues = D.resolveCues(d, {});
  const hit = D.wholeAt(d, 1, cues);
  assert.deepEqual([hit.x, hit.angle, hit.scale, hit.flash, hit.flashColor], [30, 5, 2, 80, '#ffaa00']);
  const later = D.wholeAt(d, 1.5, cues);
  assert.deepEqual([later.scale, later.flash], [1.5, 0]);
  assert.equal(D.wholeAt(d, 0.5, cues).x, 10);
  assert.deepEqual(D.wholeAt(d, 1, cues), hit);
});

test('nested groups transform child bounds, preserve polygon holes and reject cycles', () => {
  const D = require('../public/js/alert-design');
  const G = require('../public/js/alert-geometry');
  const group = { type: 'effect', effect: 'group', group: 1, x: 640, y: 360, w: 400, h: 200,
    angle: 90, flipX: true, groupScale: 200, frames: [{ at: 0, zoom: 75 }] };
  const mask = { type: 'effect', effect: 'frame', group: 2, inside: 1, x: 120, y: 60, w: 80, h: 60,
    angle: 30, flipY: true, shape: 'poly', points: [[50,0],[79,100],[0,39],[100,39],[21,100]] };
  const d = D.normalize(design({ layers: [group, mask, { type: 'text', inside: 2 }] }));
  const [outer, inner] = d.layers;
  const parent = { ...outer, ...D.poseAt(outer, 0, d.duration) };
  const box = G.world(inner, parent);
  assert.deepEqual([box.x, box.y, box.w, box.h, box.angle, box.flipX, box.flipY], [700, 480, 120, 90, 60, true, true]);
  const local = G.inverse(box.x, box.y, parent);
  assert.ok(Math.hypot(local.x - inner.x, local.y - inner.y) < 1e-9);
  const shift = G.vector(-15, -30, parent);
  assert.ok(Math.hypot(shift.x - 20, shift.y - 10) < 1e-9);
  assert.equal(G.clip(outer), 'none');
  assert.match(G.clip(inner), /^polygon\(evenodd,/);
  assert.equal(G.contains(inner, 0, 0), false);
  assert.equal(G.contains(inner, 0, -25), true);
  assert.throws(() => D.normalize(design({ layers: [{ ...group, inside: 2 }, mask] })), /INVALID_DESIGN/);
  assert.throws(() => D.layer({ ...mask, points: [[0, 0], [50, 100]] }), /INVALID_DESIGN/);
});

test('ordered effects and custom particle images survive a template library round trip', async () => {
  const D = require('../public/js/alert-design');
  const db = store.createStore(dir('particles'));
  const { asset } = db.upload(png);
  const layer = { type: 'effect', effect: 'particles', icon: 'custom', asset,
    particles: { kind: 'image', mode: 'burst', seed: 73, sizeEnd: 0, wind: -125, blend: 'add' },
    stack: [{ kind: 'glow', amount: 12 }, { kind: 'trail', copies: 50 }, { kind: 'hue', enabled: false }],
  };
  const input = design({ layers: [layer] });
  const { item } = db.save({ name: '星屑', design: input });
  const imported = store.createStore(dir('restore-particles')).importPackage(await db.exportPackage(item.id));
  const restored = imported.item.design;
  assert.deepEqual(restored, D.normalize(input));
  assert.deepEqual(D.assets(restored), [asset]);
  const [fx] = restored.layers;
  assert.deepEqual(fx.stack.map(s => s.kind), ['glow', 'trail', 'hue']);
  assert.equal(fx.stack[1].copies, 8);
  assert.equal(fx.stack[2].enabled, false);
  assert.deepEqual([fx.particles.seed, fx.particles.sizeEnd, fx.particles.wind, fx.particles.blend], [73, 0, -125, 'add']);
  for (const stack of [[{ kind: 'invalid' }], Array(2).fill({ kind: 'trail' }), Array(D.limits.stack+1).fill({ kind: 'blur' })]) {
    assert.throws(() => D.layer({ ...layer, stack }), /INVALID_DESIGN/);
  }
});

test('the 48px name slot only shrinks on request and its suffix keeps the base size', async () => {
  const D = require('../public/js/alert-design');
  const calls = [];
  const gradient = { addColorStop() {} };
  const ctx = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, strokeText() {},
    createLinearGradient: () => gradient,
    measureText(text) { return { width: text.length * parseFloat(this.font.split(' ')[1]) }; },
    fillText(text) { if (text) calls.push({ text, size: parseFloat(this.font.split(' ')[1]), color: this.fillStyle }); },
  };
  const fonts = Object.assign([{ family: 'Noto Sans TC', style: 'normal', weight: '900' }], { load: async () => {} });
  const stage = { window: { AlertDesign: D }, document: { fonts, createElement: () => ({ getContext: () => ctx, style: {} }) } };
  for (const file of ['js/alert-fonts.js', 'alert-show/design-pieces.js']) {
    require('node:vm').runInNewContext(fixture(file).toString(), stage);
  }
  const { AlertFonts: F, AlertPieces: P } = stage.window;
  const values = { name: 'Mika' };
  const l = D.layer({ type: 'text', text: '{name} joined', size: 124, nameSize: 175, w: 545, h: 48 });
  await F.load(l, values);
  assert.ok(F.embolden(l) > 0);
  l.weight = 400;
  assert.equal(F.embolden(l), 0);
  const sprite = P.sprite(l, values);
  assert.ok(sprite.extent.w > l.w && sprite.extent.h > l.h);
  const art = sprite.attach({ replaceChildren() {} });
  art.draw({ fx: 'rainbow', cycle: 0 });
  assert.deepEqual(calls.map(c => c.size), [217, 124]);
  assert.ok(calls.every(c => c.color === gradient));
  const fit = P.sprite({ ...l, autoFit: true }, values);
  assert.equal(fit.extent.h, l.h);
  assert.equal(fit.extent.w, l.w);
});

test('previous fleet and globe templates migrate once, then each section is independent', () => {
  const D = require('../public/js/alert-design');
  const raid = { event: 'raid', tier: 'r4' };
  const fleet = D.normalize(design({ ...raid, pieces: { heading: { visible: false }, amount: { hue: 60 } } }));
  assert.equal(fleet.pieces.middleTitle.visible, false);
  assert.equal(fleet.pieces.openingCount.hue, 60);
  delete fleet.pieces.middleTitle;
  assert.equal(D.normalize(fleet).pieces.middleTitle, undefined);
  const globe = D.normalize(design({ ...raid, variant: 4, pieces: { snow: { x: 222 }, confetti: { visible: false } } }));
  assert.equal(globe.pieces.globeSnow.x, 222);
  assert.equal(globe.pieces.flakes.visible, false);
  assert.equal(globe.pieces.snow.visible, true);
});

test('editor discovers short intros once, live playback draws once and respects hidden groups', () => {
  const stage = { window: {} };
  require('node:vm').runInNewContext(fixture('alert-show/design-pieces.js').toString(), stage);
  const { create } = stage.window.AlertPieces;
  const ctx = { getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 20, f: 30 }) };
  const scene = design({ pieces: { plate: { visible: false } } });
  let draws = 0, shown = 0;
  function draw(at) {
    draws++;
    const paint = stage.window.alertPiecePainter;
    if (at < 0.4) paint(ctx, 'intro', 40, 60, 20, 10, () => {});
    paint(ctx, 'plate', 400, 200, 300, 90, () => { shown++; });
  }
  const editor = create(scene, {}, () => null, true);
  editor.render(draw, 2, 0.5, 4, true);
  const { boxes, references } = editor.info();
  assert.equal(boxes.intro, undefined);
  assert.equal(references.intro.x, 100);
  assert.equal(references.intro.h, 20);
  assert.equal(boxes.plate.y, 430);
  draws = shown = 0;
  editor.render(draw, 2, 0.5, 4, true);
  const live = create(scene, {}, () => null, false);
  live.render(draw, 2, 0.5, 4, true);
  assert.equal(draws, 2);
  assert.equal(shown, 0);
  assert.equal(live.info().references, undefined);
  assert.equal(stage.window.alertPiecePainter, undefined);
});

test('animated replacements follow the stage clock and release the queued frame on stop', async () => {
  const painted = [], released = [], stops = [];
  let closed = false;
  class Decoder {
    tracks = { selectedTrack: { frameCount: 3, animated: true, repetitionCount: 0 } };
    async decode({ frameIndex }) {
      return { image: { displayWidth: 48, displayHeight: 48, duration: 100000, index: frameIndex,
        close: () => released.push(frameIndex) } };
    }
    close() { closed = true; }
  }
  const getContext = () => ({ drawImage: frame => painted.push(frame.index) });
  const stage = { window: {}, ImageDecoder: Decoder, document: { createElement: () => ({ getContext }) } };
  require('node:vm').runInNewContext(fixture('alert-show/design-pieces.js').toString(), stage);
  const art = await stage.window.AlertPieces.animation([], 'image/gif', { loop: true, delay: 1, speed: 2 },
    fn => stops.push(fn), assert.fail);
  art.tick(1.04);
  assert.deepEqual(painted, [0]);
  for (const t of [1.06, 1.11, 1.16]) { art.tick(t); await Promise.resolve(); }
  assert.deepEqual(painted, [0, 1, 2, 0]);
  stops.forEach(stop => stop());
  assert.equal(closed, true);
  assert.deepEqual(released, [0, 1, 2, 0, 1]);
});

test('alert media reads headers, enforces dimensions and excludes unrecognized formats', () => {
  for (const [name, ext] of [
    ['assets/typewriter-stickers/sticker-01.gif', 'gif'],
    ['img/live-stage/studio.jpg', 'jpg'],
    ['alert-show/assets/girl.webp', 'webp'],
    ['assets/template-previews/lightboard.webm', 'webm'],
    ['alert-show/sfx/sub_0.ogg', 'ogg'],
    ['vendor/practice-cards/art/foil-reveal.mp3', 'mp3'],
    ['fonts/ibm-plex-sans-latin-400-normal.woff2', 'woff2'],
    ['assets/fonts/boutique9x9/BoutiqueBitmap9x9_1.93.ttf', 'ttf'],
  ]) assert.equal(sniffFormat(fixture(name)), ext);
  assert.equal(sniffFormat(png), 'png');
  const oversized = Buffer.from(png);
  oversized.writeUInt32BE(4097, 16);
  assert.equal(sniffFormat(oversized), null);
  assert.equal(sniffFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(sniffFormat(Buffer.alloc(store.MAX_FILE + 1)), null);
});

test('event assignment, restart, deletion and copies do not overwrite other channels', () => {
  const root = dir('中文資料夾');
  const db = store.createStore(root);
  const first = db.save({ name: '自己', design: design(), apply: true }).item;
  const clone = db.save({ name: '副本', design: design({ duration: 9 }) }).item;
  db.resolveDesign('sub').duration = 10;
  assert.equal(db.resolveDesign('sub').duration, 4);
  assert.equal(db.getDesign(clone.id).duration, 9);
  assert.equal(db.resolveDesign('follow'), null);
  assert.throws(() => db.activate({ id: first.id, event: 'follow' }), { code: 'INVALID_DESIGN' });
  db.activate({ id: clone.id, event: 'sub' });
  db.save({ id: first.id, name: '追隨', design: design({ event: 'follow' }), apply: true });
  const fresh = store.createStore(root);
  assert.deepEqual(fresh.list().active, { sub: clone.id, follow: first.id });
  fresh.activate({ event: 'sub', id: '' });
  assert.equal(fresh.resolveDesign('sub'), null);
  fresh.save({ id: first.id, name: '再訂閱', design: design({ event: 'resub' }) });
  assert.equal(fresh.resolveDesign('follow'), null);
  fresh.activate({ event: 'resub', id: first.id });
  fresh.remove(first.id);
  assert.equal(fresh.getDesign(first.id), null);
  assert.deepEqual(fresh.list().active, {});
  assert.throws(() => fresh.save({ id: first.id, name: '已刪除', design: design() }), { code: 'NOT_FOUND' });
  assert.throws(() => fresh.save({ name: '無效', design: design({ tier: 'wrong' }) }), { code: 'INVALID_DESIGN' });
  assert.throws(() => fresh.save({ name: '無效', design: design({ portrait: '../outside.png' }) }), { code: 'INVALID_DESIGN' });
  assert.throws(() => fresh.save({ name: '缺圖', design: design({ portrait: 'f'.repeat(64) + '.jpg' }) }), { code: 'MISSING_ASSET' });
});

test('a queued or playing alert keeps its media even after a template edit or removal', () => {
  const db = store.createStore(dir('queue'));
  const { createOverlayShow } = require('../server/services/overlay-show');
  const shows = createOverlayShow({
    designs: db,
    store: { load: () => ({ alerts: { subEnabled: true } }) },
    timers: { setTimeout() {}, clearTimeout() {} },
  });
  const { asset } = db.upload(png);
  const { item } = db.save({ name: '排隊', design: design({ portrait: asset }), apply: true });
  shows.setSongState(true);
  assert.equal(shows.handleSupport({ eventId: 'first', type: 'sub' }).waiting, true);
  db.save({ id: item.id, name: '已更新', design: design() });
  assert.throws(() => db.removeAsset(asset), { code: 'ASSET_IN_USE' });
  shows.test('alert', { designId: item.id });
  shows.releaseWaiting();
  assert.equal(shows.snapshot().queued, 1);
  db.remove(item.id);
  assert.throws(() => db.removeAsset(asset), { code: 'ASSET_IN_USE' });
  shows.skip();
  assert.throws(() => db.removeAsset(asset), { code: 'ASSET_IN_USE' });
  shows.skip();
  assert.deepEqual(db.removeAsset(asset).media, []);
});

test('backup uses only referenced files, validates content before writing, and disables imported code', async () => {
  const source = store.createStore(dir('source'));
  const target = store.createStore(dir('destination'));
  const { asset } = source.upload(png);
  assert.equal(source.upload(png).asset, asset);
  const audio = source.upload(fixture('alert-show/sfx/sub_0.ogg')).asset;
  const font = source.upload(fixture('fonts/ibm-plex-sans-latin-400-normal.woff2')).asset;
  const video = source.upload(fixture('assets/template-previews/lightboard.webm')).asset;
  source.upload(fixture('alert-show/assets/girl.webp'));
  const { item } = source.save({ name: '禮物', design: design({
    portrait: asset, sound: { asset: audio },
    layers: [{ type: 'image', asset }, { type: 'text', text: '{name}', fontAsset: font }, { type: 'video', asset: video }],
    code: { enabled: true, html: '<b>Hi</b>', js: 'var x = 5;' },
  }), apply: true });
  const bytes = await source.exportPackage(item.id);
  const zip = new AdmZip(bytes);
  assert.equal(zip.getEntries().length, 5);
  assert.deepEqual(zip.readFile(asset), png);
  zip.updateFile(asset, fixture('alert-show/assets/girl.webp'));
  assert.throws(() => target.importPackage(zip.toBuffer()), { code: 'BAD_PACKAGE' });
  const missing = new AdmZip(bytes);
  missing.deleteFile(asset);
  assert.throws(() => target.importPackage(missing.toBuffer()), { code: 'BAD_PACKAGE' });
  const extra = new AdmZip(bytes);
  extra.addFile('other.txt', Buffer.from('extra'));
  assert.throws(() => target.importPackage(extra.toBuffer()), { code: 'BAD_PACKAGE' });
  assert.throws(() => target.importPackage(Buffer.from('bad')), { code: 'BAD_PACKAGE' });
  assert.deepEqual(target.list(), { items: [], active: {}, media: [] });
  const restored = target.importPackage(bytes);
  assert.notEqual(restored.item.id, item.id);
  assert.equal(restored.item.design.code.enabled, false);
  assert.equal(restored.item.design.code.js, 'var x = 5;');
  assert.deepEqual(restored.active, {});
  assert.equal(restored.media.length, 4);
  assert.ok(restored.media.every(file => file.used));
  assert.throws(() => target.removeAsset(asset), { code: 'ASSET_IN_USE' });
  assert.equal(target.remove(restored.item.id).media[0].used, false);
  assert.equal(target.removeAsset(asset).media.length, 3);
});

test('corrupt local data falls back to official effects without allowing destructive saves', async () => {
  const root = dir('broken');
  const db = store.createStore(root);
  const { asset } = db.upload(png);
  const { item } = db.save({ name: '保留', design: design({ portrait: asset }), apply: true });
  fs.writeFileSync(path.join(root, 'media', asset), Buffer.from('invalid'));
  assert.equal(db.verifiedMedia(asset), null);
  await assert.rejects(db.exportPackage(item.id), { code: 'MISSING_ASSET' });
  const index = path.join(root, 'designs.json');
  fs.writeFileSync(index, '{broken');
  const fresh = store.createStore(root);
  assert.equal(fresh.resolveDesign('sub'), null);
  assert.throws(() => fresh.save({ name: '覆蓋', design: design() }), { code: 'STORE_UNAVAILABLE' });
  assert.equal(fs.readFileSync(index, 'utf8'), '{broken');
});

test('HTTP management requires a PIN, OBS can read media and range requests, ZIP restores a new item', async t => {
  const app = express();
  app.use(express.json());
  app.use('/api/alert-designs', router);
  app.get('/alert-show/media/:asset', requireMediaAccess, router.sendMedia);
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const endpoint = origin + '/api/alert-designs';
  const headers = { 'X-Pin': '1234' };
  assert.equal(auth.setPin(headers['X-Pin']).ok, true);
  const denied = await fetch(endpoint);
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).code, 'PIN_REQUIRED');
  const sendFile = (url, bytes) => {
    const form = new FormData();
    form.set('file', new Blob([bytes]), 'fake.name');
    return fetch(endpoint + url, { method: 'POST', headers, body: form });
  };
  const bad = await sendFile('/asset', Buffer.from('not an image'));
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).code, 'BAD_ASSET');
  const upload = await sendFile('/asset', png);
  assert.equal(upload.status, 200);
  const { asset, kind } = await upload.json();
  assert.equal(kind, 'image');
  assert.match(asset, /^[a-f0-9]{64}\.png$/);
  const media = await fetch(origin + '/alert-show/media/' + asset, { headers: { Range: 'bytes=1-10' } });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get('content-type'), 'image/png');
  assert.equal(media.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await media.arrayBuffer()), png.subarray(1, 11));
  assert.equal((await fetch(origin + '/alert-show/media/designs.json')).status, 404);
  const saved = await fetch(endpoint, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '測試', design: design({ portrait: asset }), apply: true }) });
  const { item, active } = await saved.json();
  assert.equal(item.id, active.sub);
  const backup = await fetch(endpoint + '/' + item.id + '/export', { headers });
  assert.equal(backup.status, 200);
  assert.match(backup.headers.get('content-disposition'), /template\.esalert/);
  const restored = await sendFile('/import', await backup.arrayBuffer());
  assert.equal(restored.status, 200);
  const copy = await restored.json();
  assert.equal(copy.items.length, 2);
  assert.equal(copy.media.length, 1);
  assert.notEqual(copy.item.id, active.sub);
  assert.equal(copy.active.sub, active.sub);
  const rejected = await fetch(endpoint + '/asset/' + asset, { method: 'DELETE', headers });
  assert.equal(rejected.status, 409);
  assert.equal((await rejected.json()).code, 'ASSET_IN_USE');
});

test('six event bindings keep their own design, timing, privacy rules and queued snapshot', () => {
  const { createOverlayShow } = require('../server/services/overlay-show');
  const D = require('../public/js/alert-design');
  const designs = store.createStore(dir('event-bindings'));
  const plays = [];
  const svc = createOverlayShow({
    designs,
    emit: (event, data) => { if (event === 'overlay-show:play') plays.push(data); },
    timers: { setTimeout() {}, clearTimeout() {} },
    store: { load: () => ({
      alerts: { subEnabled: true, giftEnabled: true, followEnabled: true },
      raid: { enabled: true, mode: 'card', minViewers: 10 },
      donations: { enabled: true, showMessage: false, minTwd: 50 },
    }) },
  });
  svc.setHidden(true);
  const events = ['follow', 'sub', 'resub', 'gift', 'raid', 'donation'];
  const saved = events.map((event, i) => {
    const { tier, index: variant } = D.choices(event)[0];
    return designs.save({ name: event, apply: true, design: design({
      event, tier, variant, duration: i + 2.5, title: event,
      titleBox: { delay: 0.4, enter: 'bounce' },
      layers: [{ type: 'text', text: '{name} {months} {count} {viewers} {amount} {message}' }],
    }) }).item;
  });
  assert.equal(svc.handleRaid({ fromName: 'A', viewers: 9 }).reason, 'below-min');
  assert.equal(svc.handleDonation({ name: 'B', currency: 'TWD', amount: 1 }).reason, 'below-min');
  for (const type of events.slice(0, 4)) {
    assert.ok(svc.handleSupport({ type, name: 'A', count: 50, months: 12, message: '你好' }).waiting, type);
  }
  assert.ok(svc.handleRaid({ fromName: 'B', viewers: 41 }).waiting);
  assert.ok(svc.handleDonation({ name: 'C', amount: 100, currency: 'TWD', message: 'private', anonymous: true }).waiting);
  designs.save({ ...saved[0], design: { ...saved[0].design, title: 'modified' } });
  assert.equal(plays.length, 0);
  svc.setHidden(false);
  events.forEach((event, i) => {
    assert.equal(plays.length, i + 1);
    const { durationMs, payload } = plays[i];
    assert.equal(durationMs, (i + 2.5) * 1000);
    assert.equal(payload.eventType, event);
    assert.equal(payload.design.title, event);
    assert.equal(payload.design.titleBox.enter, 'bounce');
    assert.equal(payload.design.titleBox.delay, 0.4);
    svc.skip();
  });
  const expanded = i => D.expand(plays[i].payload.design.layers[0].text, D.values(plays[i].payload));
  assert.match(expanded(2), /^A 12 .*你好$/);
  assert.match(expanded(3), /^A 0 50 /);
  assert.match(expanded(4), /^B 0 41 41 /);
  assert.equal(plays[5].payload.name, '');
  assert.equal(plays[5].payload.message, '');
  assert.match(expanded(5), /100/);
  assert.equal(svc.snapshot().active, null);
  designs.activate({ event: 'sub', id: '' });
  svc.handleSupport({ type: 'sub', name: 'A' });
  assert.equal(plays.at(-1).payload.design, undefined);
});

test('counters preserve currency, separators, fractional units and reach a cue on the displayed value',()=>{
  const D=require('../public/js/alert-design');
  const {counter,counterFields,counters}=D.Events;
  for(const k of counterFields) assert.equal(('{'+k+'}').match(counters)?.[1],k);
  assert.equal(counter('NT$ 1,001').at(.5),'NT$ 501');
  assert.equal(counter('€2,401.00').at(.5),'€1,200.50');
  assert.equal(counter('120.08 USD').at(.5),'60.04 USD');
  assert.equal(counter('120.08 USD').at(1),'120.08 USD');
  assert.equal(counter(-15).at(.5),'-8');
  assert.equal(counter(27.5).at(.8),'22.0');
  assert.equal(counter(0),null);
  assert.equal(counter('1/2'),null);
  assert.equal(counter('no number'),null);
  const d=D.normalize(design({event:'superchat',layers:[
    {type:'text',uid:12,text:'{amount}',delay:.25,countUp:2}
  ],cues:[{track:1,trigger:'value',source:12,value:321}]}));
  assert.equal(D.resolveCues(d,{amount:'USD 642.00'})[0].at,1.25);
  assert.deepEqual(D.resolveCues(d,{amount:'USD 320.99'}),[]);
});
