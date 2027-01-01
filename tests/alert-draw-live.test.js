'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { once } = require('node:events');
const Interpreter = require('../public/vendor/js-interpreter.min.js');
const D = require('../public/js/alert-design');
const root = path.join(__dirname, '..', 'public');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function worker(file) {
  let result;
  const self = { postMessage(value) { result = structuredClone(value); } };
  vm.runInNewContext(read('alert-show/' + file), { self, importScripts(url) {
    assert.equal(url, '/vendor/js-interpreter.min.js');
    self.JSInterpreter = Interpreter;
  } });
  return data => {
    result = null;
    self.onmessage({ data });
    assert.ok(result);
    return result;
  };
}

test('a live update replaces the ES5 event without changing time, parameters or subsequent seeks', () => {
  const draw = worker('design-draw-worker.js');
  const event = D.Events.sample();
  const source = [
    'var x = event.choices[0];',
    'text(x.title, x.value, event.entries.length, params.size);',
    'text(event.leaders[0].name, t, event.current);',
    'event.choices.pop(); x.title = "modified"; event.leaders.length = 0;',
  ].join('\n');
  const initial = draw({ t: 1.25, source, event, params: { size: 28 } });
  assert.deepEqual(initial.commands[0], ['text', 'Luna', 53, 12, 28]);
  assert.deepEqual(draw({ t: 1.25 }), initial);
  const next = { ...event, current: 670, choices: [{ title: 'New', value: 75 }] };
  const updated = draw({ t: 1.25, event: next });
  assert.deepEqual(updated.commands, [['text', 'New', 75, 12, 28], ['text', 'Luna', 1.25, 670]]);
  draw({ t: 0 });
  assert.deepEqual(draw({ t: 1.25 }), updated);
  assert.equal(draw({ t: 1.25 }).commands[0][1], next.choices[0].title);
});

test('the live progress example draws both vote shares and numeric goals', () => {
  const source = read('js/alert-draw-controls.js').match(/const live = \x60([^\x60]+)\x60;/)[1];
  const draw = worker('design-draw-worker.js');
  const event = D.Events.sample();
  const bars = result => result.commands.filter(([op]) => op === 'fillRect').map(command => command[3]);
  assert.deepEqual(bars(draw({ t: 0, source, event })), [570, 570 * 0.53, 570, 570 * 0.34, 570, 570 * 0.13]);
  assert.deepEqual(bars(draw({ t: 1, event: { ...event, choices: [] } })), [570, 570 * 0.65]);
});

test('the text sandbox receives data outside its parser, resets locals and keeps limits on every update', () => {
  const text = worker('design-script.js');
  const name = '"\n\u2028</script><script>throw 1</script>';
  const values = D.Events.live({ entries: Array(101).fill({ name: 'Mika', value: 7 }) });
  const js = 'var line = event.entries.pop();return event.name + ":" + line.value + ":" + event.entries.length;';
  for (const title of [name, 'Rin']) {
    assert.equal(text({ js, values: { ...values, name: title } }).result, title + ':7:99');
  }
  assert.equal(text({ js: 'return [typeof self, typeof document, typeof Function, typeof eval, typeof fetch, typeof postMessage].join();' }).result,
    Array(6).fill('undefined').join());
  assert.equal(text({ js: 'while(true){}' }).error, true);
  assert.equal(text({ js: ' '.repeat(4001) }).error, true);
  assert.equal(text({ js: 'return 42;' }).result, '42');
});

test('live layers retain canvas, iframe, CSS animations and isolated workers; only the latest safe snapshot renders', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async t => {
  const express = require('express');
  const { chromium } = require('playwright');
  const app = express();
  // Use the player's own shared modules and both real browser Workers.
  const scripts = read('alert-show/stage.html').match(/<script src="\/js\/alert-events\.js"><\/script>[\s\S]*?<script src="\/js\/alert-design\.js"><\/script>/)[0];
  app.get('/', (_, res) => res.type('html').send('<!doctype html><body><div id="world"></div>' + scripts +
    '<script src="/alert-show/design-draw.js"></script>'));
  const unwanted = [];
  app.use((req, res, next) => {
    if (req.url.includes('leak')) unwanted.push(req.url);
    next();
  });
  app.use(express.static(root, { index: false }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.route('**/*', r => r.request().url().startsWith(origin + '/') ? r.continue() : r.abort());
  await page.goto(origin);
  const report = await page.evaluate(async () => {
    const world = document.getElementById('world');
    const workers = [], stops = [], errors = [], sent = [];
    window.Worker = class extends Worker {
      constructor(url) { super(url); workers.push(this); }
      postMessage(data) { sent.push(data); super.postMessage(data); }
      terminate() { this.closed = true; super.terminate(); }
    };
    const row = { name: 'secret', anonymous: true, type: 'bits', value: 39, at: 31, token: 'secret' };
    const values = {
      event: 'poll', amount: 'NT$ 2,500', title: 'Begin', anonymous: true, name: 'secret', token: 'secret',
      entries: Array(111).fill(row), leaders: Array(15).fill(row),
      choices: Array(30).fill({ ...row, title: 'A', won: false }), current: 30,
    };
    const code = {
      enabled: true,
      draw: 'fill(event.choices[0].won ? "#00ff00" : "#ff0000");fillRect(t * 10, event.current, 10, 10);',
      html: '<b id="pulse" onclick="parent.changed=true" style="background:red">{result} / {title}</b>',
      css: '@keyframes move {to {transform:translateX(100px)}} #pulse{display:block; animation:move 60s linear infinite} body{color:red;background:image-set("/leak" 1x)}',
      js: 'return [event.entries[0].name,event.entries[0].value,event.choices[0].title,event.leaders[0].anonymous,event.amountValue,typeof event.token].join("|");',
    };
    const args = { world, values, code, onStop: fn => stops.push(fn), fail: e => errors.push(e.message),
      design: { layers: [], code, duration: 6, event: 'poll' }, still: true, frameAt: 2 };
    const layer = await AlertDrawing.create(args);
    const text = await AlertDrawing.createText(args);
    const frame = world.querySelector('iframe');
    const canvas = world.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const pixel = y => [...ctx.getImageData(11, y / 2 + 1, 1, 1).data];
    const doc = frame.contentDocument;
    const b = doc.getElementById('pulse');
    const node = b.firstChild;
    const animation = b.getAnimations()[0];
    const before = { color: pixel(30), value: node.data };
    const pending = [];
    for (let i = 1; i <= 3; i++) {
      const next = { ...values, current: 30 + 10 * i, title: 'Update ' + i,
        choices: [{ title: i < 3 ? 'stale' : '<img src="/leak">', won: i === 3, value: -1, token: 'secret' }] };
      pending.push(layer.update(next), text.update(next));
    }
    await Promise.all(pending);
    const first = sent.find(data => data.event).event;
    const last = sent.filter(data => data.values).pop().values;
    const after = {
      color: pixel(60), cleared: pixel(30), value: node.data,
      retained: b === doc.getElementById('pulse') && node === b.firstChild && animation && animation === b.getAnimations()[0] &&
        canvas === world.querySelector('canvas') && doc === world.querySelector('iframe').contentDocument,
      size: [first.entries.length, first.leaders.length, first.choices.length],
      bounded: last.choices[0].value === 0 && !JSON.stringify(sent).includes('secret'),
      safe: !b.hasAttribute('onclick') && !b.hasAttribute('style') && !doc.querySelector('img,script') &&
        !frame.sandbox.contains('allow-scripts') && !frame.sandbox.contains('allow-top-navigation') &&
        !frame.srcdoc.includes('pulse') && getComputedStyle(document.body).color !== 'rgb(255, 0, 0)',
      count: workers.length,
    };
    const denied = [];
    const simple = await AlertDrawing.createText({ ...args, code: { enabled: true, html: '<i>{title}</i>' } });
    const plain = world.lastChild.contentDocument.querySelector('i').firstChild;
    await simple.update({ title: 'No script' });
    after.plain = plain.data === 'No script' && workers.length === 2;
    simple.stop();
    for (const invalid of [{html:'<script>parent.changed=true</script>'}, {html:'<a href="/leak">test</a>'},
      {html:'<img src="/leak">'}, {html:'<meta http-equiv="refresh" content="0; url=/leak">'}, {css:'body{background:url(/leak)}'}]) {
      try { await AlertDrawing.createText({ ...args, code: { enabled: true, ...invalid } }); }
      catch (e) { denied.push(e.message); }
    }
    stops.forEach(stop => stop());
    await Promise.all([layer.update(values), text.update(values)]);
    return { before, after, denied, errors, stopped: workers.every(w => w.closed) && !world.childElementCount };
  });
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.before, { color: [255,0,0,255], value: '|39|A|true|2500|undefined / Begin' });
  assert.deepEqual(report.after, {
    color: [0,255,0,255], cleared: [0,0,0,0], value: '|39|<img src="/leak">|true|2500|undefined / Update 3',
    retained: true, size: [100,10,25], bounded: true, safe: true, count: 2, plain: true,
  });
  assert.deepEqual(report.denied, ['HTML', 'HTML', 'HTML', 'HTML', 'CSS']);
  assert.ok(report.stopped);
  assert.deepEqual(unwanted, []);
});
