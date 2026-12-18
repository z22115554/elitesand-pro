'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadJizura, fakeLayer } = require('./helpers/jizura-vm');

const lines = [
  { time: 1500, text: '星光落在海邊' },
  { time: 5100, text: '唱完這段再見' },
  { time: 9000, text: '還想再唱一遍' },
];
const meta = { id: 'current-placement-test' };

test('current and legacy placement values do not schedule or attach the retired side measurement', () => {
  for (const mode of ['sides', 'full', 'bottom', 'left', 'right']) {
    let queued = 0;
    const env = loadJizura({
      expose: ['ensurePlan'],
      globals: { window: { requestIdleCallback: () => ++queued } },
    });
    const mounted = env.mount(structuredClone(lines), meta, { jizuraPlacement: mode });
    const plan = env.t.ensurePlan(mounted.tctx);
    assert.ok(plan);
    assert.equal(Object.hasOwn(plan, '__jzOffset'), false, mode);
    assert.equal(queued, 0, mode);
    assert.equal(env.def.debugLayouts().placement, ['full', 'bottom'].includes(mode) ? mode : 'sides');
    assert.equal(env.def.debugLayouts().offsetPercents.length, 0);
    assert.equal(env.def.debugCutAt(2).offsetPx, null);
  }
});

test('beat pulse still zooms the real camera only when enabled on the current cut', () => {
  const e = loadJizura();
  const get = e.J.CAMERA.push.get;
  const cut = { dur: 2, __jzPulse: 0.12 };
  const env = { fx: { motion: 0.7 }, lt: 1, cut };
  const base = get(env, {});
  const withBeat = get({ ...env, beat: { since: 0, index: 1 } }, {});
  const downbeat = get({ ...env, beat: { since: 0, index: 4 } }, {});
  assert.ok(Math.abs(withBeat.s - base.s * 1.12) < 1e-10);
  assert.ok(Math.abs(downbeat.s - base.s * 1.18) < 1e-10);
  assert.equal(withBeat.x, 0);
  assert.equal(get({ ...env, cut: { dur: 2 }, beat: { since: 0, index: 4 } }, {}).s, base.s);
});

test('back layer still mounts and reports ready without scheduling side measurement', () => {
  let count = 0;
  const e = loadJizura({
    expose: ['ensurePlan'],
    globals: { window: { requestIdleCallback: () => ++count } },
  });
  const layer = fakeLayer('back');
  e.setLayer(layer);
  const mounted = e.mount(structuredClone(lines), meta, { jizuraBackLayer: '1', jizuraPlacement: 'sides' });
  assert.ok(e.t.ensurePlan(mounted.tctx));
  mounted.at(3200);
  assert.equal(count, 0);
  e.def.destroy();
  assert.deepEqual(layer.reported, [true, false]);
});

function delayedTemplateFonts() {
  const queue = [], fonts = [], clocks = [];
  const env = loadJizura({ globals: {
    window: { requestAnimationFrame: cb => queue.push(cb) },
    BroadcastChannel: class { postMessage(msg) { clocks.push(msg); } },
  } });
  env.J.ensureFonts = () => new Promise(resolve => fonts.push(resolve));
  return {
    env, clocks,
    mount: id => env.mount(structuredClone(lines), { id, title: id }, { jizuraPlacement: 'full', jizuraBackLayer: '1' }),
    ready: async () => { fonts.shift()(); await Promise.resolve(); },
    flush: () => env.record(() => queue.splice(0).forEach(cb => cb())),
  };
}

test('ready fonts repaint the held text PV frame once without advancing the layer clock', async () => {
  const { env, clocks, mount, ready, flush } = delayedTemplateFonts();
  const page = mount('A');
  page.seek(4790);
  const before = clocks.length;
  assert.ok(before);
  await ready();
  const canvas = page.container.children[0].children[0];
  assert.equal(flush().filter(op => op.startsWith(canvas.__id + '.clearRect(')).length, 1);
  assert.equal(env.def.debugState().t, 4.79);
  assert.equal(clocks.length, before);
  assert.deepEqual(flush(), []);
});

test('ready fonts defer to a normal frame and never repaint a replacement or removed canvas', async () => {
  const { env, mount, ready, flush } = delayedTemplateFonts();
  mount('A');
  env.def.destroy();
  const page = mount('A');
  await ready(); // first mount, same song
  assert.deepEqual(flush(), []);
  await ready();
  page.at(2730);
  assert.deepEqual(flush(), []);
  assert.equal(env.def.debugState().t, 2.73);
  env.def.destroy();
  mount('B');
  await ready();
  env.def.destroy();
  assert.deepEqual(flush(), []);
});
