'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);

const B = require('../public/js/alert-brush');
const D = require('../public/js/alert-design');
const M = require('../public/js/alert-motion');
const I18n = require('../public/js/i18n');
const { createStore } = require('../server/services/alert-designs');
const directory = name => path.join(isolated.env.ELITESAND_DATA_DIR, name);
const paint = (kind, params = {}, props = {}, timing = {}) => ({
  type: 'effect', effect: 'paint', brush: { kind, params, ...timing }, ...props,
});
const project = (layers, event = 'sub') => {
  const { tier, index } = D.choices(event)[0];
  return { version: 1, event, tier, variant: index, duration: 6, base: { visible: false }, layers };
};
const keys = (a, b) => [{ at: 0, value: a }, { at: 2, value: b }];
const tracks = () => ({
  'brush.params.radius': keys(10, 50), 'brush.params.color': keys('#000000', '#ffffff'),
});

// Run the browser renderer on a recording canvas. Keep the actual composition,
// parameter sampling, parent transforms, drawing tools and event expansion.
const window = { AlertDesign: D, AlertMotion: M, AlertPieces: { filters: () => '' } };
const context = vm.createContext({
  window, R: () => 0, eo: k => k,
  lin: (v, lo, hi) => Math.max(0, Math.min(1, (v - lo) / (hi - lo))),
  fitText: (ctx, text) => ctx.commands.push({ text, alpha: ctx.globalAlpha }),
  camV2: (ctx, x, y, zoom) => ctx.commands.push({ zoom }),
  shakeAt: (ctx, time, shake) => ctx.commands.push({ shake }),
  exitV2(ctx, progress, frame, draw, transition) {
    ctx.commands.push({ transition, progress });
    draw(ctx);
  },
});
for (const script of ['js/alert-brush-scene', 'js/alert-brush-type', 'js/alert-brush-fx',
  'js/alert-motif-data', 'js/alert-brush', 'js/alert-studio', 'alert-show/design-composition', 'alert-show/design-brush']) {
  const filename = require.resolve('../public/' + script);
  vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}

function preview(design, message = {}) {
  const values = D.values(message);
  const comp = window.AlertComposition.expand(design, values, []);
  const stack = [];
  const ctx = {
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop(); },
    setTransform() {}, translate() {}, rotate() {}, beginPath() {}, fill() {},
    getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    clearRect() { this.commands = []; },
    roundRect(x, y, w, h, radius) { this.commands.push({ x, y, radius, fill: this.fillStyle }); },
  };
  const canvas = { style: {}, getContext: () => ctx };
  const renderer = window.AlertBrushRenderer.create({ comp, design, values, canvas, lang: message.lang });
  assert.equal(renderer.direct, true);
  const run = design.layers.map(l => renderer.make(l)).find(Boolean);
  return time => {
    run.ink(time);
    assert.equal(stack.length, 0);
    return ctx.commands;
  };
}

test('all six event types render live values from the active blank-canvas project', () => {
  const db = createStore(directory('events'));
  const events = ['sub', 'resub', 'gift', 'follow', 'raid', 'donation'];
  const text = '{event}/{name}/{months}/{count}/{viewers}/{amount}/{message}';
  for (const event of events) {
    db.save({ name: event, design: project([paint('label', { text })], event), apply: true });
  }
  for (const event of events) {
    const design = db.playbackDesign({ event });
    assert.equal(design.event, event);
    assert.equal(design.base.visible, false);
    const message = { eventType: event, name: 'Alex', n: 7, months: 3, amountText: '$42', message: 'Hello' };
    const draw = preview(design, message);
    assert.deepEqual(draw(0), [{ text: event + '/Alex/3/7/' + (event === 'raid' ? 7 : 0) + '/$42/Hello', alpha: 1 }]);
    assert.deepEqual(draw(design.duration), []);
    assert.equal(preview(design, { ...message, name: 'Mira' })(1)[0].text.split('/')[1], 'Mira');
    assert.equal(design.layers[0].brush.params.text, text);
  }
});

test('paint groups accept nested paint but cannot cross the native layer tree', () => {
  const outer = paint('camera', {}, { group: 1 });
  const inner = paint('iris', {}, { group: 2, inside: 1 });
  const leaf = paint('rectangle', {}, { inside: 2 });
  const native = { type: 'effect', effect: 'group', group: 3 };
  const title = { type: 'text', inside: 3 };
  const d = D.normalize(project([outer, inner, leaf, native, title]));
  assert.deepEqual(d.layers.map(l => l.inside), [0, 1, 2, 0, 3]);
  for (const layers of [
    [native, { ...leaf, inside: 3 }], [outer, { ...title, inside: 1 }],
    [outer, { ...native, inside: 1 }], [native, { ...inner, inside: 3 }],
    [outer, leaf], [{ ...outer, inside: 2 }, inner], [outer, { ...inner, group: 1 }],
  ]) assert.throws(() => D.normalize(project(layers)), /INVALID_DESIGN/);
});

test('beats combine simultaneous hits by track with independent origins, decay and active intervals', () => {
  const beat = (track, hits, props = {}, origin = 0) =>
    paint('beat', { track, hits, falloff: 2 }, props, { origin });
  const { layers } = D.normalize(project([
    beat(2, [{ at: 1, power: 3 }, { at: 0, power: 2 }], {}, .5),
    beat(2, [{ at: .5, power: 4 }], { delay: 1, end: 2 }, 1),
    beat(4, [{ at: 1.5, power: 8 }]),
    beat(2, [{ at: 0, power: 99 }], { visible: false }),
  ]));
  const empty = { pk: 0, level: 0, last: -Infinity };
  assert.deepEqual(B.signals(layers, .25)(2), empty);
  const sample = B.signals(layers, 1.5);
  assert.equal(sample(2).level, 3);
  assert.equal(sample(2).last, 1.5);
  assert.ok(Math.abs(sample(2).pk - (7 + 2 * Math.exp(-2))) < 1e-12);
  assert.deepEqual(sample(4), { pk: 8, level: 1, last: 1.5 });
  assert.deepEqual(sample(9), empty);
  assert.equal(B.signals(layers, 2)(2).level, 2);
  assert.deepEqual(B.signals(layers, .5)(2), { pk: 2, level: 1, last: .5 });
  assert.deepEqual(B.signals(layers, 1.5)(2), sample(2));
});

test('camera strength and step count follow separate beat tracks on both sides of an exit', () => {
  const draw = preview(D.normalize(project([
    paint('beat', { track: 2, falloff: 0, hits: [{ at: .5, power: .5 }, { at: 1, power: 1 }] }),
    paint('beat', { track: 3, hits: [{ at: .75, power: 3 }] }),
    paint('camera', { boost: .25, levels: 3, grow: .5, kick: 6, stepKick: 3, swellEnd: 0 },
      { group: 1 }, { beat: 2 }),
    paint('label', { text: 'Beat' }, { inside: 1 }),
    paint('transition', { kind: 'crt', span: 1, tail: .25 }, { end: 3 }),
  ])));
  const label = { text: 'Beat', alpha: 1 };
  const full = [{ zoom: 1.875 }, { shake: 12 }, label];
  assert.deepEqual(draw(.5), [{ zoom: 1.125 }, { shake: 3 }, label]);
  assert.deepEqual(draw(1), full);
  assert.deepEqual(draw(2.375), [{ transition: 'crt', progress: .5 }, ...full]);
  assert.deepEqual(draw(3), []);
  assert.deepEqual(draw(.25), [{ zoom: 1 }, { shake: 0 }, label]);
  assert.deepEqual(draw(1), full);
});

test('seeking replays a moving group, brush clock, animated shape and entrance/exit at the same time', () => {
  const design = D.normalize(project([
    paint('travel', { fromX: 10, toX: 110, fromY: 20, toY: 220, span: 2, move: false }, { group: 1, end: 3 }),
    paint('streaks', { count: 1, velocity: 20, relative: true, alpha: .6 },
      { x: 5, y: 15, inside: 1, delay: .5, speed: 2, tracks: tracks() }, { origin: .25 }),
    paint('label', { text: 'Sample' }, { delay: .75, end: 2.5, enter: 'fade', exit: 'fade' }),
  ]));
  const before = JSON.stringify(design);
  const draw = preview(design);
  assert.deepEqual(draw(.25), []);
  const sample = draw(1);
  assert.deepEqual(sample, [
    { x: 95, y: 135, radius: 30, fill: 'rgba(128,128,128,0.6)' },
    { text: 'Sample', alpha: .5 },
  ]);
  assert.equal(draw(2)[0].radius, 50);
  assert.ok(Math.abs(draw(2.275)[1].alpha - .5) < 1e-12);
  assert.equal(draw(2.5).length, 1);
  assert.deepEqual(draw(3), []);
  assert.deepEqual(draw(1), sample);
  assert.deepEqual(draw(.5), [{ x: 50, y: 85, radius: 20, fill: 'rgba(64,64,64,0.6)' }]);
  assert.equal(JSON.stringify(design), before);
});

test('inspector edits animated numbers and colors at the playhead without changing the base', () => {
  const l = D.layer(paint('streaks', { radius: 5, color: '#111111' }, { tracks: tracks() }), 6);
  const base = { ...l.brush.params };
  const edit = key => window.AlertStudio.binding(l, l.brush.params, key, 1, assert.fail);
  assert.equal(edit('radius').radius, 30);
  assert.equal(edit('color').color, '#808080');
  edit('radius').radius = 16;
  edit('radius').radius = 18;
  edit('color').color = '#112233';
  const restored = D.layer(JSON.parse(JSON.stringify(l)), 6);
  assert.deepEqual(restored.brush.params, base);
  assert.equal(restored.tracks['brush.params.radius'].length, 3);
  const at = D.poseAt(restored, 1, 6).style.brush.params;
  assert.equal(at.radius, 18);
  assert.equal(at.color, '#112233');
  assert.throws(() => D.layer({ ...l, tracks: { 'brush.params.__proto__': keys(0, 1) } }));
});

test('every brush, field, table column and menu option has five non-empty translations', () => {
  const names = new Set(['origin', 'beatId', 'more', 'remove'].map(k => 'core.' + k));
  function collect(category, schema) {
    for (const [key, field] of Object.entries(schema)) {
      names.add(category + '.' + key);
      if (field.rows) collect(category, field.rows);
      if (Array.isArray(field) && typeof field[0] === 'string') {
        for (const option of field) names.add(category + '.' + option);
      }
    }
  }
  for (const [id, { category, params }] of B.tools) {
    names.add('core.group' + category);
    names.add(category + '.' + id);
    collect(category, params);
  }
  const missing = [];
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    for (const name of names) {
      const key = 'alertDesign.brush.' + name;
      const value = I18n.catalogs[locale][key];
      if (typeof value !== 'string' || !value.trim() || value === key) missing.push(locale + ' ' + key);
    }
  }
  assert.deepEqual(missing, []);
});

test('tool defaults round-trip and malformed kinds and invalid table sizes are rejected', () => {
  const layers = Array.from(B.tools.keys(), (kind, i) => paint(kind, {}, { group: i + 1 }));
  const d = D.normalize(project(layers));
  assert.deepEqual(d.layers.map(l => l.brush.kind), [...B.tools.keys()]);
  assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(d))), d);
  for (const layer of [paint('unknown'), paint('panel', { vertices: [{ u: 42, v: 24 }] }),
    paint('beat', { hits: Array(513).fill({ at: 1 }) }), paint('array', { rows: [null] })]) {
    assert.throws(() => D.normalize(project([layer])), /INVALID_DESIGN/);
  }
});

test('save, reload, export and restore keep nested brushes, tracks, timing and custom artwork', async () => {
  const dir = directory('brushes');
  const db = createStore(dir);
  const { asset } = db.upload(fs.readFileSync(path.join(__dirname, '../public/img/live-stage/guide/obs-tools.png')));
  const rows = [{ count: 3, size: 42, rowX: 30, rowY: -20 }, { count: 2, size: 65, rowX: -15, rowY: 18 }];
  const input = project([
    paint('beat', { track: 7, hits: [{ at: .25, power: .5 }, { at: 2, power: 1 }] }),
    paint('panel', { vertices: [{ u: 20, v: 15 }, { u: 300, v: 80 }, { u: 50, v: 200 }] }, { group: 1 }),
    paint('array', { icon: 'custom', rows }, { inside: 1, asset, delay: .25, end: 4 }, { origin: .5, beat: 7 }),
    paint('streaks', { color: '#13579b' }, { inside: 1, tracks: tracks() }),
    paint('transition', { kind: 'slice', span: .6 }),
  ], 'gift');
  const expected = D.normalize(input);
  const { item } = db.save({ name: 'Brush collection', design: input, apply: true });
  const reopened = createStore(dir);
  assert.deepEqual(reopened.resolveDesign('gift'), expected);
  const target = createStore(directory('restored'));
  const restored = target.importPackage(await reopened.exportPackage(item.id)).item;
  assert.deepEqual(restored.design, expected);
  assert.deepEqual(restored.design.layers[2].brush.params.rows, rows);
  assert.deepEqual(D.assets(restored.design), [asset]);
  assert.ok(await target.exportPackage(restored.id));
});

test('language overrides only affect editable lettering and preserve variables and fallback text', () => {
  const label = paint('label', { text:'Welcome, {name}' }, {}, { translations: {
    ja: { text: '{name}さん', size: 900, color: '#ff0000' },
    es: { text: '¡Hola, {name}!' },
    xx: { text: 'ignore' },
  } });
  const d = D.normalize(project([label], 'follow'));
  assert.deepEqual(d.layers[0].brush.translations, { ja: { text:'{name}さん' }, es: { text:'¡Hola, {name}!' } });
  const read = lang => preview(d, { name:'Una', lang })(0.5).find(c => c.text).text;
  assert.equal(read('ja'), 'Unaさん');
  assert.equal(read('es'), '¡Hola, Una!');
  assert.equal(read('en'), 'Welcome, Una');
  const counter = D.layer(paint('counter', { suffix:' 人' }, {}, {
    translations:{ en:{ prefix:'×', suffix:'' } },
  }));
  assert.deepEqual(counter.brush.translations.en, { prefix:'×', suffix:'' });
  const { template } = require('../tools/register-alert-template');
  assert.throws(() => template('blank','Empty',project([paint('beat'),paint('transition')])));
  assert.throws(() => template('custom','Private font',project([paint('headline',{family:'Local demo font'})])));
});
