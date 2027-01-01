'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadJizura, ROOT } = require('./helpers/jizura-vm');

function stage() {
  const { c, J } = loadJizura({ track: true });
  const canvas = c.document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const calls = [], images = [];
  Object.assign(ctx, {
    globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true,
    shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, getLineDash: () => [],
    fillText: (...args) => calls.push(['fill', ...args]),
    strokeText: (...args) => calls.push(['stroke', ...args]),
    drawImage: (image, ...args) => { images.push(image); calls.push(['copy', ...args]); }
  });
  c.LiveLyrics = { revision: 0 };
  const create = c.document.createElement;
  c.document.createElement = tag => {
    const off = create(tag);
    off.getContext('2d').measureText = () => ({
      width: 26, actualBoundingBoxLeft: 12, actualBoundingBoxRight: 14,
      actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 17
    });
    return off;
  };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'live-stage/engine/lyric-copies.js'), 'utf8'), c);
  c.prepareLyricCopies(canvas);
  const env = { pass: 'main', ctx, cut: { layout: 'circleWords' }, scale: 2 / 3 };
  ctx.scale(env.scale, env.scale);
  const item = { text: '聲', x: 0, y: 0, font: 'zenkaku', size: 36, ghost: false };
  const draw = (opts = {}) => J.drawItem(env, { ...item, ...opts });
  return { c, J, draw, calls, images, ctx, env, item };
}

test('only the repeated decoration is cached, with layout and animated text still live', () => {
  const { draw, calls, images, ctx, env, c } = stage();
  const box = draw();
  ctx.scale(1.18, 1.18);
  assert.deepEqual(draw({ rot: 28 }), box);
  assert.equal(images.length, 2);
  assert.equal(images[1], images[0]);
  draw({ color: '#f00' });
  assert.notEqual(images[2], images[0]);
  c.LiveLyrics.revision++;
  draw();
  assert.notEqual(images[3], images[0]);
  env.cut = { ...env.cut };
  draw();
  assert.notEqual(images[4], images[3]);
  for (const opts of [{ size: 162 }, { text: '✦' }, { ghost: true }, { text: '𠮷' }]) draw(opts);
  env.cut.layout = 'center';
  draw();
  assert.deepEqual(calls.slice(5).map(a => a[0]), Array(5).fill('fill'));
});

test('depth copies keep every layer, distinct transforms and the original lead stroke', () => {
  const { draw, calls, images, env } = stage();
  env.cut.layout = 'depthStack';
  draw({ stroke: 1, extrude: { color: '#abc', n: 5, dx: 11, dy: 7 } });
  assert.deepEqual(calls.map(a => a[0]), ['copy', 'copy', 'copy', 'copy', 'copy', 'fill', 'stroke']);
  assert.equal(new Set(images).size, 1);
  assert.equal(new Set(calls.slice(0, 5).map(a => a[1])).size, 5);
  draw({ fill: false, stroke: 1 });
  assert.equal(calls.at(-1)[0], 'copy');
  draw({ fill: false, stroke: 1, strokeDash: [2, 1] });
  assert.equal(calls.at(-1)[0], 'stroke');
});

test('a different surface, large zoom or missing scratch canvas falls back to native text', () => {
  const { c, J, ctx, env, item, calls, draw } = stage();
  assert.equal(J.glyphs.repeated({ ...env, ctx: { canvas: {} } }, item, 36), undefined);
  ctx.save(); ctx.scale(8, 8); draw(); ctx.restore();
  c.document.createElement = () => ({ getContext: () => null });
  draw();
  draw();
  assert.deepEqual(calls.map(a => a[0]), ['fill', 'fill', 'fill']);
});
