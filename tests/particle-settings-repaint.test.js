'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const scripts = ['lyric-motion-kernel.js', 'lyric-template-settings.js', 'lyric-template-registry.js', 'lyric-template-particle.js']
  .map(file => readFileSync(join(__dirname, '../public/js', file), 'utf8')).join('\n');
const song = [
  { time: 1000, duration: 3000, text: '今天慢慢唱這句' },
  { time: 6000, duration: 2100, text: '下一句開始', words: [
    { text: '下一', start: 0, duration: 750 }, { text: '句開始', start: 850, duration: 1150 },
  ] },
];

function setup({ reduced = false, quad = false, lines = song } = {}) {
  const css = new Map();
  const body = { dataset: { particleOrient: 'vertical', particleEntrance: quad ? 'quaddrift' : 'auto', stageSafeMargin: '2' } };
  const media = { matches: reduced, addEventListener(_type, fn) { this.change = fn; }, removeEventListener() {} };
  const fonts = { ready: { then() {} }, addEventListener(_type, fn) { this.change = fn; }, removeEventListener() {} };
  const actions = [];
  let stage, frame, transform, runtimeMs, resize;

  class Canvas {
    constructor() {
      this.dataset = {};
      const owner = this;
      const paint = (op, ...args) => {
        if (owner === stage) frame?.push([op, ...args]);
      };
      const stack = [];
      const properties = ['globalAlpha', 'fillStyle', 'strokeStyle', 'font', 'shadowColor', 'shadowBlur', 'shadowOffsetY', 'filter', 'lineWidth'];
      const g = {
        save() { stack.push(properties.map(key => g[key])); paint('save'); },
        restore() { const saved = stack.pop(); properties.forEach((key, i) => { g[key] = saved[i]; }); paint('restore'); },
        measureText(text) { return { width: Array.from(text).length * 44 }; },
        setTransform(...args) { if (owner === stage) transform = args; },
        clearRect(...args) { if (owner === stage) { actions.push('paint'); frame = [['transform', ...transform], ['clear', ...args]]; } },
        fillText(...args) { paint('text', g.fillStyle, g.globalAlpha, g.font, ...args); },
        putImageData(image) { owner.ink = Buffer.from(image.data); },
        drawImage(src, ...args) { paint('image', g.globalAlpha, g.shadowColor, g.shadowBlur, src.ink, ...args); },
        getImageData(_x, _y, width, height) {
          const data = new Uint8ClampedArray(width * height * 4);
          if (width === 1 && height === 1) {
            const color = Number.parseInt(g.fillStyle.slice(1), 16);
            data.set([color >> 16, (color >> 8) & 255, color & 255, 255]);
          } else {
            // Small fixed synthetic alpha mask; native fonts and pixels are not tested.
            for (let y = 88; y < 150; y++) {
              for (let x = 46; x < 78; x++) if (x % 11 < 3 || y % 13 < 2) data[(y * width + x) * 4 + 3] = 255;
            }
          }
          return { data };
        },
      };
      for (const op of ['translate', 'scale', 'rotate', 'fillRect', 'beginPath', 'arc', 'moveTo', 'lineTo', 'stroke', 'fill']) {
        g[op] = (...args) => paint(op, g.globalAlpha, ...args);
      }
      this.context = g;
    }
    getContext() { return this.context; }
    getBoundingClientRect() { return { width: 960, height: 540 }; }
    setAttribute() {}
    remove() {}
  }
  const guideValues = {};
  const document = {
    body, documentElement: {}, fonts,
    createElement(tag) {
      return tag === 'canvas' ? new Canvas() : { style: {
        setProperty(key, value) { guideValues[key] = value; actions.push(key); },
      } };
    },
  };
  const container = { appendChild(node) { if (node instanceof Canvas) stage = node; } };
  const env = {
    document, devicePixelRatio: 1, matchMedia: () => media, getComputedStyle: () => ({ getPropertyValue: k => css.get(k) || '' }),
    ResizeObserver: class { constructor(fn) { resize = fn; } observe() {} disconnect() {} },
  };
  const template = runInNewContext(scripts + "\nLyricTemplates.get('particle')", env);
  const context = { getLyrics: () => lines, getCurrentTimeMs: () => runtimeMs };
  template.mount(container, context);
  return {
    actions, guideValues, css, body, fonts, media, resize,
    setLines(value) { lines = value; },
    at(ms) { template.onFrame(ms, context); },
    seek(ms) { template.onSeek(ms, context); },
    settings(ms) { runtimeMs = ms; actions.length = 0; template.onSettings({}, context); },
    paint: () => ({ frame: frame.slice(), attributes: { ...stage.dataset } }),
  };
}

for (const [label, previous, current, options] of [
  ['entrance after paused settings', 1500, 1550, {}],
  ['held lyric', 2650, 2650, {}],
  ['retiring ink and motes', 4200, 4250, {}],
  ['gap', 5000, 5000, {}],
  ['prelude', 0, 600, {}],
  ['no lyrics', 0, 600, { lines: [] }],
  ['reduced motion', 1500, 1550, { reduced: true }],
  ['whole-glyph alternative', 1500, 1550, { quad: true }],
  ['jump to a different word-timed line', 1500, 6360, {}],
]) {
  test('particle settings: ' + label + ' uses only the authoritative paint', () => {
    const ui = setup(options);
    ui.at(previous);
    ui.css.set('--lyric-color', '#ba6735');
    ui.body.dataset.particleOffsetX = '30';
    ui.body.dataset.stageSafeMargin = '9';
    ui.settings(current);
    const changes = [...ui.actions];
    const actual = ui.paint();
    assert.deepEqual(ui.guideValues, { '--stage-safe-left': '41%', '--stage-safe-right': '59%' });

    // Pixel-mask bytes handed to the Canvas and the complete last drawing trace
    // must match a frame/seek at the same authoritative time under the new settings.
    ui.at(current);
    assert.ok(isDeepStrictEqual(actual, ui.paint()), 'final Canvas trace and synthetic ink bytes are unchanged');
    ui.seek(current);
    assert.ok(isDeepStrictEqual(actual, ui.paint()), 'final Canvas trace and synthetic ink bytes are unchanged');
    assert.deepEqual(changes, ['--stage-safe-left', '--stage-safe-right', 'paint']);
  });
}

test('particle settings: newly loaded lyrics still draw and last paint uses the new line', () => {
  const ui = setup();
  ui.at(2500);
  ui.setLines([{ time: 1000, duration: 3000, text: '再會' }]);
  ui.settings(2500);
  const changes = [...ui.actions], actual = ui.paint();
  assert.ok(actual.frame.some(([op, _fill, _alpha, _font, text]) => op === 'text' && text === '再'));
  ui.at(2500);
  assert.ok(isDeepStrictEqual(actual, ui.paint()), 'final Canvas trace and synthetic ink bytes are unchanged');
  assert.deepEqual(changes, ['paint', 'paint']); // lyric-load paint and final settings paint
});

test('particle settings: font, screen resize and reduced-motion events still paint immediately', () => {
  const ui = setup();
  ui.at(2700);
  for (const update of [() => ui.fonts.change(), ui.resize, () => { ui.media.matches = true; ui.media.change(); }]) {
    ui.actions.length = 0;
    update();
    assert.deepEqual(ui.actions, ['paint']);
    assert.ok(ui.paint().frame.some(([op]) => op === 'text'));
  }
});
