'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

// Bind the real Classic controls and preset implementation to inert local events.
// No media/preview, network, or real persistence is started by this fixture.
function fixture() {
  const html = read('public/index.html');
  const controls = new Map(), events = new Map(), timers = [], sends = [], applied = [];
  const make = id => {
    const markup = html.match(new RegExp('<(?:input|span|button)\\b[^>]*\\bid="' + id + '"[^>]*>'));
    assert.ok(markup, id);
    const initial = markup[0].match(/\bvalue="([^"]*)"/)?.[1] || '';
    const node = {
      value: initial, checked: /\bchecked\b/.test(markup[0]), textContent: '',
      addEventListener() {},
    };
    controls.set(id, node); return node;
  };
  for (const id of ['st-speed','st-yfrom','st-blur','st-stagger','st-speed-val','st-yfrom-val','st-blur-val','st-stagger-val','st-particles','st-reset']) make(id);
  const context = {
    document: {
      getElementById: id => controls.get(id) || null,
      body: { className: '', classList: { add() {} }, style: { setProperty() {} } },
    },
    SocketClient: { on(name, fn) { events.set(name, fn); }, send(...args) { sends.push(args); } },
    setTimeout(fn) { timers.push(fn); }, console: { warn() {} },
  };
  vm.runInNewContext(read('public/js/styles.js') + '\n' + read('public/js/style-tuner.js') + '\nthis.styleApi = StylePresets;', context);
  const api = context.styleApi, set = api.setOverrides;
  api.setOverrides = o => { applied.push(o); set(o); };
  const emit = (k, data) => { assert.ok(events.has(k), k); events.get(k)(data); };
  return {
    api, applied, sends, emit, restore: o => emit('state:sync', { styleOverrides: o }),
    labels: () => ['st-speed-val','st-yfrom-val','st-blur-val','st-stagger-val'].map(id => controls.get(id).textContent),
    particles: () => controls.get('st-particles').checked,
    actual: () => {
      const le = api.getParams().animation.lineEnter;
      return [le.duration, le.yFrom, le.blurFrom, le.stagger];
    },
    style(name) { api.setStyle(name); emit('style:change'); while (timers.length) timers.shift()(); },
  };
}
const full = () => ({ animation: {
  lineEnter: { duration: .425, yFrom: 10, blurFrom: 8, stagger: .01 },
  wordActive: { duration: .07 },
}, effects: ['stagger'] });

test('Classic tuner initial/full/empty restore labels preserve existing defaults and accepted style values', () => {
  const f = fixture();
  assert.deepEqual(f.labels(), ['1.0x','30px','4px','30ms']);
  const a = full(); f.restore(a);
  assert.deepEqual(f.labels(), ['2.0x','10px','8px','10ms']);
  assert.deepEqual(f.actual(), [.425,10,8,.01]); assert.equal(f.applied.at(-1), a); assert.equal(f.particles(), false);
  f.restore({});
  assert.deepEqual(f.labels(), ['1.0x','46px','3px','50ms']);
  assert.deepEqual(f.actual(), [.85,46,3,.05]); assert.equal(f.particles(), true);
  assert.equal(f.applied.length,2); assert.deepEqual(f.sends, []);
});

test('effects-only stored style uses current base labels rather than a prior full animation', () => {
  const f = fixture(); f.restore(full());
  const b = { effects: ['stagger'] }; f.restore(b);
  assert.deepEqual(f.actual(), [.85,46,3,.05]);
  assert.deepEqual(f.labels(), ['1.0x','46px','3px','50ms']);
  assert.equal(f.applied.at(-1), b); assert.equal(f.applied.length,2);
  assert.equal(f.particles(), false); assert.deepEqual(Array.from(f.api.getParams().effects), ['stagger']);
  assert.deepEqual(f.sends, []);
});

test('partial animation snapshot reflects base fields not supplied, without changing either override', () => {
  const f = fixture(); f.restore(full());
  const partial = { animation: { lineEnter: { yFrom: 18 } } };
  f.emit('style:override', partial);
  assert.deepEqual(f.actual(), [.85,18,3,.05]);
  assert.deepEqual(f.labels(), ['1.0x','18px','3px','50ms']);
  assert.equal(f.applied.at(-1), partial);
  f.restore(full());
  const wordOnly = { animation: { wordActive: { duration: .07 } } };
  f.restore(wordOnly);
  assert.deepEqual(f.actual(), [.85,46,3,.05]);
  assert.deepEqual(f.labels(), ['1.0x','46px','3px','50ms']);
  assert.equal(f.api.getParams().animation.wordActive.duration, .07);
  assert.equal(f.applied.at(-1), wordOnly); assert.deepEqual(f.sends, []);
});

test('a different supported base and an unknown style retain canonical preset behavior', () => {
  const f = fixture(); f.style('ballad');
  assert.deepEqual(f.labels(), ['1.0x','10px','8px','85ms']);
  f.restore(full());
  const partial = { animation: { lineEnter: { yFrom: 22 } } };
  f.restore(partial);
  assert.deepEqual(f.actual(), [1.7,22,8,.085]);
  assert.deepEqual(f.labels(), ['1.0x','22px','8px','85ms']);
  f.api.setStyle('not-a-style');
  assert.equal(f.api.getStyle(), 'ballad');
  f.restore({ effects: [] });
  assert.deepEqual(f.actual(), [1.7,10,8,.085]);
  assert.deepEqual(f.labels(), ['1.0x','10px','8px','85ms']); assert.equal(f.particles(), false);
  f.style('minimal'); f.restore(full()); f.restore({ effects: [] });
  assert.deepEqual(f.actual(), [.32,0,0,0]);
  assert.deepEqual(f.labels(), ['1.0x','0px','0px','0ms']);
  assert.deepEqual(f.sends, []);
});
