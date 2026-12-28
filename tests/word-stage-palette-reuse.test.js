'use strict';

// Real word-stage wrapper and layout routines, using neutral invented text,
// inert canvas measurement, and deferred fake fonts. No pixels or media.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const wrapper = read('lyric-word-stage.js');
const phrasesSource = read('lyric-phrases.js');
const renderers = {
  dewdrop: read('lyric-template-dewdrop.js'),
  beatblocks: read('lyric-template-beatblocks.js'),
};

function fixture(wrapper, renderer, phrasesSource, id, lineCount = 160) {
  const phrModule = { exports: {} };
  new Function('module', phrasesSource)(phrModule);
  let counts = { builds: 0, linesBuilt: 0, layouts: 0, measures: 0, draws: 0, fontLoads: 0 };
  let metricScale = 1, rootEl = null, resize = null, registered = null, lastState = null;
  const pending = [];
  const vars = {
    '--lyric-color': '#ffffff', '--lyric-color-active': '#f0386b',
    '--display-font-family': 'Fixture Sans', '--display-font-weight': '400',
    '--display-font-size': '56px', '--lyric-max-width': '100%',
  };
  const g = {
    save() {}, restore() {}, setTransform() {}, clearRect() {},
    measureText() { counts.measures++; return { width: 52 * metricScale }; },
  };
  const document = {
    createElement(tag) {
      if (tag !== 'div' && tag !== 'canvas') throw new Error('Unexpected element');
      const el = { style: {}, clientWidth: 1920, clientHeight: 1080, width: 0, height: 0,
        appendChild() {}, remove() {}, getContext(kind) { if (kind !== '2d') throw new Error('Unexpected context'); return g; } };
      if (tag === 'div') rootEl = el;
      return el;
    },
    fonts: { load() { counts.fontLoads++; return new Promise(resolve => pending.push(resolve)); } },
  };
  const window = { devicePixelRatio: 1 };
  function ResizeObserver(callback) { resize = callback; this.observe = () => {}; this.disconnect = () => {}; }
  const getComputedStyle = () => ({ getPropertyValue: key => vars[key] || '' });
  const LyricTemplates = { register(template) { registered = template; } };
  new Function('window', 'document', 'getComputedStyle', 'ResizeObserver', 'LyricTemplates', 'LyricPhrases', wrapper)(
    window, document, getComputedStyle, ResizeObserver, LyricTemplates, phrModule.exports,
  );
  const K = window.LyricWordStage, define = K.define;
  let spec = null, layout = null;
  K.define = value => { spec = value; };
  if (id === 'beatblocks') {
    // Capture the real private geometry routine, without invoking any drawing.
    const anchor = '  K.define({';
    if (renderer.split(anchor).length !== 2) throw new Error('Template define anchor');
    renderer = renderer.replace(anchor, () => '  K.fixtureLayout = layout;\n' + anchor);
  }
  new Function('window', 'LyricTemplates', renderer)(window, LyricTemplates);
  K.define = define;
  layout = K.fixtureLayout;
  if (!spec || spec.id !== id || (id === 'beatblocks' && !layout)) throw new Error('Missing template spec');
  const build = spec.build;
  define({
    ...spec, webFont: undefined,
    build(S) { counts.builds++; counts.linesBuilt += S.lines.length; build(S); },
    draw(S, t) {
      counts.draws++;
      // Match the real Beat Blocks drawLine layout guard, never draw pixels.
      if (layout) for (const L of S.lines) {
        if (t >= L.t - 0.05 && t <= L.go + L.dur + (L.roll ? 0.38 : 0) && !L.steps) {
          counts.layouts++; layout(S, L);
        }
      }
      lastState = S;
    },
  });
  let raws = Array.from({ length: lineCount }, (_, i) => ({
    text: 'AA BB CC DD EE FF GG', time: 1000 + i * 5000, duration: 4000,
  }));
  let settings = { lyricPosition: 'split', animationIntensity: 'normal' };
  const ctx = { getLyrics: () => raws, getCurrentTimeMs: () => 1500 };
  const container = { appendChild() {} };
  registered.mount(container, ctx);
  registered.onSettings(settings, ctx);
  const flushFont = async () => { while (pending.length) { pending.shift()([{}]); await Promise.resolve(); await Promise.resolve(); } };
  function snapshot() {
    const S = lastState;
    return JSON.stringify({
      style: S.style, opt: S.opt, W: S.W, H: S.H,
      rows: S.lines.map(L => ({
        cx: L.cx, fy: L.fy, py: L.py, f: L.f, rows: L.rows?.map(row => row.map(w => w.i)),
        view: L.view, steps: L.steps, grow: L.grow,
        chars: L.chars.map(c => [c.w, c.x, c.y, c.turn, c.em, c.fx, c.k, c.px]),
      })),
    });
  }
  return {
    flushFont, snapshot, counts: () => ({ ...counts }), reset() { for (const k of Object.keys(counts)) counts[k] = 0; },
    color(value, active = false) { vars[active ? '--lyric-color-active' : '--lyric-color'] = value; registered.onSettings(settings, ctx); },
    width(value) { metricScale = value; },
    option(name, value) { vars[name] = value; registered.onSettings(settings, ctx); },
    position(value) { settings = { ...settings, lyricPosition: value }; registered.onSettings(settings, ctx); },
    intensity(value) { settings = { ...settings, animationIntensity: value }; registered.onSettings(settings, ctx); },
    replaceLines() { raws = [{ text: 'XX YY ZZ', time: 1000, duration: 4000 }]; registered.onLyricsLoaded(null, ctx); },
    resize() { rootEl.clientWidth = 1600; resize(); },
    destroy() { registered.destroy(); },
  };
}

function geometry(snapshot) {
  const { style, ...layout } = JSON.parse(snapshot);
  return layout;
}

for (const id of ['dewdrop', 'beatblocks']) {
  test(id + ': palette edits reuse measured layout, not geometry or draw state', async () => {
    const f = fixture(wrapper, renderers[id], phrasesSource, id, 40);
    await f.flushFont();
    const initial = JSON.parse(f.snapshot());
    const originalGeometry = geometry(f.snapshot());
    let style = { ...initial.style };
    f.reset();
    for (let i = 0; i < 12; i++) {
      const color = '#' + (0x224400 + i * 0x10001).toString(16).padStart(6, '0');
      const active = i % 3 === 0;
      style[active ? 'active' : 'color'] = color;
      f.color(color, active);
      assert.deepEqual(JSON.parse(f.snapshot()).style, style);
      assert.deepEqual(geometry(f.snapshot()), originalGeometry);
    }
    const counts = f.counts();
    assert.equal(counts.builds, 0);
    assert.equal(counts.linesBuilt, 0);
    assert.equal(counts.layouts, 0);
    assert.equal(counts.draws, 12);
    assert.ok(counts.measures > 0, 'palette edits must still measure actual widths');
    assert.equal(counts.fontLoads, 0);
    f.reset();
    f.color(style.color); // unchanged effective palette keeps the existing path
    assert.equal(f.counts().builds, 1);
    f.destroy();
  });

  test(id + ': width, geometry, font completion, resize and new lines still rebuild', async () => {
    const f = fixture(wrapper, renderers[id], phrasesSource, id, 16);
    await f.flushFont();
    const change = operation => {
      f.reset(); operation(); assert.equal(f.counts().builds, 1);
      if (id === 'beatblocks') assert.ok(f.counts().layouts >= 1);
    };
    const beforeWidths = geometry(f.snapshot()).rows[0].chars;
    f.width(1.25);
    change(() => f.color('#445566'));
    assert.notDeepEqual(geometry(f.snapshot()).rows[0].chars, beforeWidths);
    change(() => f.option('--display-font-size', '72px'));
    change(() => f.option('--lyric-max-width', '80%'));
    change(() => f.position('center'));
    change(() => f.intensity('chaotic'));
    change(() => f.option('--display-font-weight', '900'));
    await f.flushFont();
    change(() => f.option('--display-font-family', 'Fixture Other'));
    assert.equal(f.counts().fontLoads, 1);
    f.color('#667788'); // another palette update while the new fake font is pending
    const beforeCompletion = f.counts().builds;
    await f.flushFont();
    assert.equal(f.counts().builds, beforeCompletion + 1);
    assert.equal(JSON.parse(f.snapshot()).style.color, '#667788');
    change(() => f.resize());
    assert.equal(JSON.parse(f.snapshot()).W, 1600);
    change(() => f.replaceLines());
    assert.equal(geometry(f.snapshot()).rows.length, 1);
    await f.flushFont();
    f.destroy();
  });
}
