'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Interpreter = require('../public/vendor/js-interpreter.min.js');
const D = require('../public/js/alert-design.js');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'public', 'alert-show', name), 'utf8');

// Load the real worker entry point and interpreter without starting an HTTP server.
function worker(file = 'design-draw-worker.js') {
  let reply;
  const self = { postMessage(data) { reply = structuredClone(data); } };
  vm.runInNewContext(read(file), { self, importScripts(url) {
    assert.equal(url, '/vendor/js-interpreter.min.js');
    self.JSInterpreter = Interpreter;
  } });
  return data => {
    reply = null;
    self.onmessage({ data });
    assert.ok(reply);
    return reply;
  };
}

test('drawing samples replay from time with typed data, independent locals and repeatable randomness', () => {
  const sample = worker();
  const event = { name: '"\n</script>', count: 127, viewers: 127 };
  const params = { radius: 9, active: true, ink: '#ffe144' };
  const source = [
    'var x = time * params.radius;',
    'if (params.active) fill(params.ink);',
    'circle(x, event.viewers, rand(17));',
    'text(event.name, width / 2, height / 2, duration);',
    'text(Math.random(), t, event.count);',
    'params.radius = 0; event.name = "changed";',
  ].join('\n');
  const a = sample({ t: 2, duration: 5, source, event, params });
  assert.deepEqual(a.commands[0], ['fill', '#ffe144']);
  assert.deepEqual(a.commands[1].slice(0, 3), ['circle', 18, 127]);
  assert.deepEqual(a.commands[2], ['text', event.name, 960, 540, 5]);
  assert.notDeepEqual(sample({ t: 0 }), a);
  assert.deepEqual(sample({ t: 2 }), a);
  assert.equal(worker('design-script.js')({ js: 'return event.name;', values: event }).result, event.name);
});

test('drawing code receives no browser APIs, dynamic compilation or host objects', () => {
  const result = worker()({ t: 0, source:
    'text([typeof window, typeof document, typeof fetch, typeof importScripts, typeof Function,' +
    ' typeof eval, typeof self, typeof postMessage, typeof setTimeout].join(" "),0,0);' });
  assert.equal(result.commands[0][1], Array(9).fill('undefined').join(' '));
  for (const source of ['text({});', 'circle(0, 0, 1/0);', 'document.title = "bad";', 'var x = ;']) {
    assert.equal(worker()({ source, t: 0 }).error, 'DRAW_SCRIPT');
  }
});

test('drawing instructions, running time, source size and output are bounded', () => {
  for (const source of [
    'while (true) {}',
    'for (var i = 0; i < 1201; i++) save();',
    ' '.repeat(64001),
    'text("' + 'x'.repeat(1001) + '");',
  ]) assert.equal(worker()({ t: 0, source }).error, 'DRAW_LIMIT');
});

function stage() {
  const errors = [], workers = [], jobs = [], images = [], canvases = [], calls = [], motions = [];
  let stopped;
  class LocalWorker {
    constructor(url) {
      assert.equal(url, '/alert-show/design-draw-worker.js');
      this.sample = worker();
      workers.push(this);
    }
    postMessage(data) {
      jobs.push(data.t);
      queueMicrotask(() => {
        if (!this.done) this.onmessage({ data: this.sample(data) });
      });
    }
    terminate() { this.done = true; }
  }
  class Picture {
    constructor() { this.naturalWidth = this.naturalHeight = 100; }
    set src(url) { images.push(url); queueMicrotask(() => this.onload?.()); }
    removeAttribute() {}
  }
  const ctx = {
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1 }),
    createLinearGradient() { return { addColorStop() {} }; },
  };
  for (const op of ['scale','save','restore','beginPath','clearRect','fillRect','translate','rotate','drawImage','fillText']) {
    ctx[op] = (...args) => calls.push([op, ...args]);
  }
  const document = { createElement(tag) {
    assert.equal(tag, 'canvas');
    const canvas = { style: {}, getContext: () => ctx, remove() { this.removed = true; } };
    canvases.push(canvas);
    return canvas;
  } };
  const window = { AlertDesign: D };
  const world = { appendChild() {}, animate(keys, options) {
    assert.equal(options.composite, 'add');
    const item = { keys, effect: { setKeyframes(k) { item.keys = k; } }, pause() {}, cancel() { this.canceled = true; } };
    motions.push(item);
    return item;
  } };
  vm.runInNewContext(read('design-draw.js'), { window, document, Worker: LocalWorker, Image: Picture, setTimeout, clearTimeout });
  const asset = 'b'.repeat(64) + '.png';
  const run = (draw, enabled = true) => {
    const l = { type: 'image', asset };
    return window.AlertDrawing.create({
      design: { code: { enabled, draw }, duration: 6, layers: [l] },
      world, still: true, layers: [{ l, el: { animate: world.animate } }],
      onStop: fn => { stopped = fn; }, fail: e => errors.push(e.message),
      values: { name: 'Sample', amount: 'NT$ 2,150.50' }, media: file => '/alert-show/media/' + file,
    });
  };
  return { run, asset, errors, workers, jobs, images, canvases, calls, motions, stop: () => stopped() };
}

test('a disabled drawing creates no worker or canvas', async () => {
  const s = stage();
  await s.run('save();', false);
  await s.run('  ');
  assert.equal(s.workers.length + s.canvases.length, 0);
});

test('stage uses only local assets, skips stale seeks, overlays poses and tears down its worker', async () => {
  const s = stage();
  const player = await s.run([
    'linear("sky",0,0,640,0);stop("sky",0,"#121244");fill("sky");fillRect(0,0,640,5);',
    'image("ship",30,40,50);image(1,90,40,50);',
    'text(event.amountValue, t, 0);',
    'if(t < 1){ layer(1,8,0,1,0); camera(3,0,1,0); }',
  ].join('\n'));
  assert.deepEqual(s.images, ['/alert-show/assets/ship.webp', '/alert-show/media/' + s.asset]);
  assert.equal(s.motions.length, 2);
  await Promise.all([player.frame(1), player.frame(2), player.frame(3)]);
  assert.deepEqual(s.jobs, [0, 1, 3]);
  assert.equal(s.images.length, 2);
  assert.deepEqual(s.calls.filter(([op]) => op === 'fillText').map(x => x.slice(1, 3)), [['2150.5', 0], ['2150.5', 3]]);
  assert.ok(s.motions.every(a => a.canceled));
  s.stop();
  assert.ok(s.workers[0].done && s.canvases[0].removed);
  assert.deepEqual(s.errors, []);
});

test('unlisted assets and excessive drawing work disable only the drawing', async () => {
  for (const [code, reason] of [
    ['image("https://invalid.example/file.png", 0, 0);', 'DRAW_IMAGE'],
    ['image(2,0,0);', 'DRAW_IMAGE'],
    ['for (var i = 0; i < 33; i++) save();', 'DRAW_LIMIT'],
    ['for (var i = 0; i < 50; i++) fillRect(0,0,width,height);', 'DRAW_LIMIT'],
  ]) {
    const s = stage();
    await s.run(code);
    assert.deepEqual(s.errors, [reason]);
    assert.deepEqual(s.images, []);
    assert.ok(s.workers[0].done && s.canvases[0].removed);
  }
});

test('one-shot code generation can rebuild all official scenes as ordinary editable layers',()=>{
  const run=worker('design-generate.js');
  for(const {design} of require('../public/alert-show/official.json')){
    const raw=JSON.stringify(design);
    const source='var layers=project.layers; project.layers=[]; for(var i=0;i<layers.length;i++)project.layers.push(layers[i]); return project;';
    const response=run({source,raw});
    assert.ok(response.result);
    assert.deepEqual(D.normalize(JSON.parse(response.result)),design);
  }
  const raw=JSON.stringify({layers:[]});
  const source='for(var i=0;i<512;i++)project.layers.push({type:"text",text:String(i)});return project;';
  assert.equal(JSON.parse(run({source,raw}).result).layers.length,512);
  assert.equal(run({source:'while(true){}',raw}).error,true);
  assert.equal(run({source:'return document.body;',raw}).error,true);
});
