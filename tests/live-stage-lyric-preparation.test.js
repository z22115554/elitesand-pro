'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadJizura, ROOT } = require('./helpers/jizura-vm');

const source = fs.readFileSync(path.join(ROOT, 'live-stage/engine/lyric-preparation.js'), 'utf8');
class Pixels {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

// Run the actual worker body in a separate VM. Deliver its replies manually
// so both the timely and late paths can be exercised without clock races.
function boot() {
  const { c, J } = loadJizura();
  const tasks = new Map(), replies = [], log = [], workers = [];
  let next = 0, rasters = 0, loadingDone;
  class Canvas {
    getContext() { return this; }
    fillText() {}
    measureText() {}
    createImageData(w, h) { return new Pixels(w, h); }
    putImageData(p) { this.rgba = p.data; }
    getImageData(x, y, w, h) {
      rasters++;
      const img = new Pixels(w, h);
      // Two disconnected strokes in the opposite order to the area sort.
      for (const [top, side] of [[4, 11], [24, 14]]) {
        for (let r = top; r < top + side; r++) {
          for (let col = 9; col < 9 + side; col++) img.data[4 * (w * r + col) + 3] = col === 9 ? 82 : 255;
        }
      }
      return img;
    }
  }
  class Worker {
    constructor(body) {
      this.scope = { postMessage: data => replies.push(() => this.onmessage({ data })) };
      vm.runInNewContext(body, { self: this.scope, OffscreenCanvas: Canvas, ImageData: Pixels });
      workers.push(this);
    }
    postMessage(data) { log.push(data); this.scope.onmessage({ data }); }
    terminate() { this.closed = true; }
  }
  Object.assign(c, {
    Worker, OffscreenCanvas: Canvas, URL: { createObjectURL: blob => blob.body, revokeObjectURL() {} },
    Blob: class { constructor(parts) { this.body = parts.join(''); } },
    requestIdleCallback(fn, opts) {
      assert.ok(opts.timeout > 0);
      tasks.set(++next, fn);
      return next;
    },
    cancelIdleCallback: id => tasks.delete(id),
    LiveLyrics: { revision: 0, font: w => w + ' 47px sans-serif' },
    track: { lines: [{ text: '試唱' }] }, authored: [{ cut: { layout: 'circleWords', params: { fr: 'zenkaku' } } }]
  });
  c.document.createElement = () => new Canvas();
  c.document.fonts = { addEventListener(name, cb) { if (name === 'loadingdone') loadingDone = cb; } };
  const baseDraw = J.drawFx = (env, it) => it.text;
  vm.runInContext(source, c);
  const env = { cut: { dur: 2, outDur: .4, exit: 'drift', layout: 'xdKaraoke' }, lt: .1, pass: 'main' };
  const draw = (text, extra) => J.drawFx(env, { font: 'zenkaku', text, size: 130, ...extra });
  const tick = () => {
    const [id, fn] = tasks.entries().next().value;
    tasks.delete(id);
    fn();
  };
  function finish() {
    while (tasks.size) tick();
    while (replies.length) replies.shift()();
  }
  return { c, J, draw, env, tasks, tick, finish, replies, log, workers, baseDraw,
    rasters: () => rasters, loadFont: () => loadingDone() };
}

test('desktop background masks match a cold draw, including piece IDs and first-use order', () => {
  const h = boot(), cold = boot();
  h.c.prepareLiveType();
  assert.ok(h.log[0].fonts.some(([, text]) => text.includes('✦')));
  assert.equal(h.draw('甲乙甲', { fill: false }), '甲乙甲');
  h.tick();
  assert.equal(h.rasters(), 1);
  h.finish();
  assert.equal(h.rasters(), 2);
  assert.equal(h.J.glyphs.map.size, 0);
  const describe = glyph => Array.from(glyph.pieces, ({ id, cx, cy, w, h, area, cv }) =>
    [id, cx, cy, w, h, area, cv.width, cv.height, Buffer.from(cv.rgba)]);
  for (const ch of '乙甲') {
    const glyph = h.J.glyphs.get('zenkaku', ch, 130);
    const ref = cold.J.glyphs.get('zenkaku', ch, 130);
    assert.equal(glyph.pieces.length, 2);
    assert.deepEqual(describe(glyph), describe(ref));
  }
  assert.equal(h.rasters(), 2);
});

test('a seek, font change or missed deadline never applies stale lyric fragments', () => {
  const h = boot();
  h.c.prepareLiveType();
  h.draw('甲乙');
  h.tick();
  h.env.cut = { ...h.env.cut };
  h.draw('丙');
  h.finish();
  assert.equal(h.J.glyphs.takeMasks('zenkaku', '甲', 256), undefined);
  h.c.LiveLyrics.revision++;
  assert.equal(h.J.glyphs.takeMasks('zenkaku', '丙', 256), undefined);
  h.draw('丁');
  h.finish();
  h.loadFont();
  assert.equal(h.J.glyphs.takeMasks('zenkaku', '丁', 256), undefined);
  h.draw('戊');
  h.tick();
  const cold = h.J.glyphs.get('zenkaku', '戊', 130);
  h.finish();
  assert.equal(h.J.glyphs.get('zenkaku', '戊', 130), cold);
  assert.equal(h.J.glyphs.takeMasks('zenkaku', '戊', 256), undefined);
});

test('fragment entrances can use a matching next-line mask on the first frame', () => {
  const h = boot();
  const line = { dur: 2, outDur: .4, exit: 'cut' };
  const next = { ...line, enter: 'windBlown', params: { font: 'zenkaku' }, text: '甲乙甲' };
  h.c.authored = [{ cut: line }, { cut: next }];
  h.env.cut = line;
  h.c.prepareLiveType();
  h.draw('前');
  assert.equal(h.tasks.size, 0);
  h.env.lt = 1.1;
  h.draw('前');
  h.finish();
  assert.equal(h.rasters(), 4);
  assert.equal(h.J.glyphs.map.size, 0);
  assert.equal(h.J.glyphs.takeMasks('zenkaku', '甲', 256), undefined);
  h.env.cut = next;
  h.env.lt = 0;
  h.draw('甲乙');
  const a = h.J.glyphs.get('zenkaku', '乙', 130);
  const b = h.J.glyphs.get('zenkaku', '甲', 100);
  assert.equal(h.rasters(), 4);
  assert.ok(a.pieces[0].id < b.pieces[0].id);
  h.J.glyphs.get('zenkaku', '乙', 415);
  assert.equal(h.rasters(), 5);
});

test('seeks, changed scores and unfinished entrances always fall back to the current glyph', () => {
  for (const mode of ['seek', 'edited', 'late', 'font']) {
    const h = boot();
    const line = { dur: 2, outDur: .4, exit: 'cut' };
    const next = { ...line, enter: 'crumple', params: { font: 'zenkaku' }, text: '歌' };
    h.c.authored = [{ cut: line }, { cut: next }];
    h.env.cut = line;
    h.env.lt = 1.2;
    h.c.prepareLiveType();
    h.draw('前');
    if (mode === 'late') h.tick();
    else h.finish();
    if (mode === 'edited') h.c.authored = h.c.authored.slice();
    if (mode === 'font') h.loadFont();
    h.env.cut = mode === 'seek' ? { ...next } : next;
    h.env.lt = 0;
    h.draw('歌');
    h.finish();
    assert.equal(h.J.glyphs.takeMasks('zenkaku', '歌', 256), undefined, mode);
    assert.equal(h.J.glyphs.takeMasks('zenkaku', '歌', 128), undefined, mode);
  }
});

test('limit speculative work to a fixed pixel budget', () => {
  const h = boot();
  h.c.prepareLiveType();
  const text = 'abcdefghijklmnopqrst';
  h.env.pass = 'ghost';
  h.draw(text);
  h.env.pass = 'main';
  h.draw(text, { exit: 'cut' });
  h.draw(text, { size: 36 });
  h.env.lt = 1.5;
  h.draw(text);
  assert.equal(h.tasks.size, 0);
  h.env.lt = .1;
  h.draw(text, { size: 384 });
  h.finish();
  assert.equal(h.rasters(), 3);
  h.env.cut = { ...h.env.cut };
  h.draw(text, { size: 100 });
  h.finish();
  assert.equal(h.rasters(), 3 + 16);
  h.env.cut = { ...h.env.cut, exit: 'cut' };
  h.c.authored = [
    { cut: h.env.cut },
    { cut: { enter: 'windBlown', params: { font: 'zenkaku' }, text } }
  ];
  h.env.lt = 1.2;
  h.draw('前');
  h.finish();
  assert.equal(h.rasters(), 3 + 16 + 16);
  h.draw('前');
  assert.equal(h.tasks.size, 0);
});

test('unsupported, blocked and failed workers keep the original drawing path', () => {
  for (const Worker of [undefined, class { constructor() { throw Error('blocked'); } }]) {
    const h = boot();
    h.c.Worker = Worker;
    h.c.prepareLiveType();
    assert.equal(h.J.drawFx, h.baseDraw);
    assert.equal(h.J.glyphs.get('zenkaku', '字', 130).pieces.length, 2);
  }
  const h = boot();
  h.c.prepareLiveType();
  h.draw('歌詞');
  h.workers[0].onerror({ preventDefault() {} });
  assert.equal(h.tasks.size, 0);
  assert.ok(h.workers[0].closed);
  assert.equal(h.draw('仍能唱'), '仍能唱');
  h.finish();
  assert.equal(h.rasters(), 0);
});
