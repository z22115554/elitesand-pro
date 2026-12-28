'use strict';

// Exercise the actual synchronous template-selection entry, real word-stage
// mount and layout logic with inert text/metrics/fonts; no real drawing or media.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const wrapper = read('lyric-word-stage.js');
const karaoke = read('karaoke.js');
const display = read('display.js');
const phrasesSource = read('lyric-phrases.js');
const renderers = {
  dewdrop: read('lyric-template-dewdrop.js'),
  beatblocks: read('lyric-template-beatblocks.js'),
};

function fixture(wrapper, renderer, phrasesSource, id, lineCount = 160, initialWidth = 1920) {
  const phrModule = { exports: {} };
  new Function('module', phrasesSource)(phrModule);
  let counts = { builds: 0, linesBuilt: 0, layouts: 0, measures: 0, draws: 0, fontLoads: 0, lyricLoads: 0, seeks: 0 };
  let metricScale = 1, rootEl = null, resize = null, registered = null, lastState = null, lastTime = null, failMeasure = false;
  const pending = [];
  const vars = {
    '--lyric-color': '#ffffff', '--lyric-color-active': '#f0386b',
    '--display-font-family': 'Fixture Sans', '--display-font-weight': '400',
    '--display-font-size': '56px', '--lyric-max-width': '100%',
  };
  const g = {
    save() {}, restore() {}, setTransform() {}, clearRect() {},
    measureText() { if (failMeasure) { failMeasure = false; throw new Error('fixture measure failure'); } counts.measures++; return { width: 52 * metricScale }; },
  };
  const document = {
    createElement(tag) {
      if (tag !== 'div' && tag !== 'canvas') throw new Error('Unexpected element');
      const el = { style: {}, clientWidth: initialWidth, clientHeight: 1080, width: 0, height: 0,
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
      lastState = S; lastTime = t;
    },
  });
  let raws = Array.from({ length: lineCount }, (_, i) => ({
    text: 'AA BB CC DD EE FF GG', time: 1000 + i * 5000, duration: 4000,
  }));
  const ctx = { getLyrics: () => raws, getCurrentTimeMs: () => 1500 };
  const container = { appendChild() {} };
  const onLyricsLoaded = registered.onLyricsLoaded, onSeek = registered.onSeek;
  registered.onLyricsLoaded = (...args) => { counts.lyricLoads++; return onLyricsLoaded(...args); };
  registered.onSeek = (...args) => { counts.seeks++; return onSeek(...args); };
  const flushFont = async () => { while (pending.length) { pending.shift()([{}]); await Promise.resolve(); await Promise.resolve(); } };
  function snapshot() {
    const S = lastState;
    return JSON.stringify({
      time: lastTime, style: S.style, opt: S.opt, W: S.W, H: S.H,
      rows: S.lines.map(L => ({
        cx: L.cx, fy: L.fy, py: L.py, f: L.f, rows: L.rows?.map(row => row.map(w => w.i)),
        view: L.view, steps: L.steps, grow: L.grow,
        chars: L.chars.map(c => [c.c, c.t, c.e, c.w, c.x, c.y, c.turn, c.em, c.fx, c.k, c.px]),
      })),
    });
  }
  return {
    registered, container, ctx, raw: () => raws, flushFont, snapshot, counts: () => ({ ...counts }),
    failNextMeasure() { failMeasure = true; },
    changeRaw() { raws = [{ text: 'XX YY ZZ', time: 1000, duration: 4000 }]; },
    changeSameRaw() { raws[0] = { text: 'PP QQ RR', time: 1000, duration: 4000 }; },
    width(value) { metricScale = value; },
    resize() { rootEl.clientWidth = 1600; resize(); },
    destroy() { registered.destroy(); },
  };
}

function makeEntry(f, templates = new Map([[f.registered.id, f.registered]])) {
  const start = karaoke.indexOf('  function setTemplate(id) {');
  const end = karaoke.indexOf('\n  /**', start + 5);
  assert.ok(start >= 0 && end > start, 'canonical selection entry');
  const nStart = karaoke.indexOf('  function notifyTemplateSettings(settings) {');
  const nEnd = karaoke.indexOf('\n  /**', nStart + 5);
  assert.ok(nStart >= 0 && nEnd > nStart, 'canonical setting notification');
  const source = karaoke.slice(start, end) + '\n' + karaoke.slice(nStart, nEnd);
  return new Function('f', 'LyricTemplates', `
    let requestedTemplateId = 'classic', templateId = 'classic', activeTemplateObj = null;
    let historyEl = { hidden: false, innerHTML: '' }, activeEl = { hidden: false, innerHTML: '' };
    let previousLineEl = null, currentLineIndex = -1, lastAdjustedTimeMs = 1500;
    // Simulate a separate converted view returned by getLyrics, as in Karaoke.
    const parsedLyrics = f.raw().map(row => ({ ...row })), containerEl = f.container;
    const document = { body: { className: '', classList: { add() {} } } };
    const buildTemplateContext = () => f.ctx, renderLine = () => null;
    const warnings = [], console = { warn: (...args) => warnings.push(args) };
    ${source}
    return { setTemplate, notifyTemplateSettings, warnings };
  `)(f, templates);
}

function applyTemplateAndSettings(engine, id) {
  const start = display.indexOf("    if (typeof s.template === 'string' && KaraokeEngine.setTemplate) {");
  const end = display.indexOf('    // 自訂背景（Phase 4）', start);
  assert.ok(start >= 0 && end > start, 'canonical consecutive display selection and settings');
  const source = display.slice(start, end);
  new Function('KaraokeEngine', 's', source)(engine, {
    template: id, lyricPosition: 'left', animationIntensity: 'calm',
  });
}

for (const id of Object.keys(renderers)) {
  const make = (n, width) => fixture(wrapper, renderers[id], phrasesSource, id, n, width);

  test(id + ': switching to a mounted template builds the same snapshot exactly once', async () => {
    const f = make(160), comparison = make(160);
    // The old immediate follow-up callback is still supported. Force that
    // path in the comparison fixture without changing the actual mount work.
    const mount = comparison.registered.mount;
    comparison.registered.mount = (...args) => { mount(...args); };
    const entry = makeEntry(f);
    entry.setTemplate(id); makeEntry(comparison).setTemplate(id);
    assert.equal(f.counts().builds, 1);
    assert.equal(f.counts().lyricLoads, 0);
    assert.equal(f.counts().linesBuilt, 160);
    assert.equal(f.counts().measures, 2240);
    assert.equal(f.counts().seeks, 1);
    assert.equal(comparison.counts().builds, 2);
    assert.equal(comparison.counts().measures, 4480);
    assert.equal(comparison.counts().lyricLoads, 1);
    assert.equal(f.snapshot(), comparison.snapshot());
    assert.deepEqual(entry.warnings, []);
    entry.setTemplate(id);
    assert.equal(f.counts().builds, 1, 'same selected template remains a no-op');

    // Font completion, later explicit same-array editing, and resize must
    // still rebuild. Compare the same actual geometric state after each.
    await f.flushFont(); await comparison.flushFont();
    assert.equal(f.counts().builds, 2);
    assert.equal(f.snapshot(), comparison.snapshot());
    const raw = f.raw(); f.changeSameRaw(); comparison.changeSameRaw();
    assert.equal(f.raw(), raw);
    f.registered.onLyricsLoaded(raw, f.ctx);
    comparison.registered.onLyricsLoaded(comparison.raw(), comparison.ctx);
    assert.equal(f.counts().lyricLoads, 1);
    assert.equal(f.counts().builds, 3);
    assert.equal(f.snapshot(), comparison.snapshot());
    assert.equal(JSON.parse(f.snapshot()).rows[0].chars.map(c => c[0]).join(''), 'PPQQRR');
    await f.flushFont(); await comparison.flushFont();
    const beforeResize = f.counts().builds;
    f.resize(); comparison.resize();
    assert.equal(f.counts().builds, beforeResize + 1);
    assert.equal(JSON.parse(f.snapshot()).W, 1600);
    assert.equal(f.snapshot(), comparison.snapshot());
    f.destroy(); comparison.destroy();
  });

  test(id + ': display setting selection preserves the final settings build but skips the duplicate mount build', () => {
    const f = make(160), comparison = make(160);
    const mount = comparison.registered.mount;
    comparison.registered.mount = (...args) => { mount(...args); };
    applyTemplateAndSettings(makeEntry(f), id);
    applyTemplateAndSettings(makeEntry(comparison), id);
    assert.equal(f.counts().builds, 2);
    assert.equal(f.counts().measures, 4480);
    assert.equal(comparison.counts().builds, 3);
    assert.equal(comparison.counts().measures, 6720);
    assert.equal(JSON.parse(f.snapshot()).opt.place, 'left');
    assert.equal(JSON.parse(f.snapshot()).opt.power, 0.5);
    assert.equal(f.snapshot(), comparison.snapshot());
    f.destroy(); comparison.destroy();
  });

  test(id + ': failed, unavailable-size, empty and changed-snapshot mounts keep the existing path', () => {
    const failed = make(1); failed.failNextMeasure();
    const failedEntry = makeEntry(failed);
    failedEntry.setTemplate(id);
    assert.equal(failedEntry.warnings.length, 1);
    assert.equal(failed.counts().lyricLoads, 1);
    assert.equal(failed.counts().builds, 1);
    assert.equal(failed.counts().seeks, 1);
    failed.destroy();

    const zero = make(1, 0); makeEntry(zero).setTemplate(id);
    assert.equal(zero.counts().lyricLoads, 1);
    assert.equal(zero.counts().builds, 0);
    zero.resize();
    assert.equal(zero.counts().builds, 1);
    assert.equal(JSON.parse(zero.snapshot()).rows.length, 1);
    zero.destroy();

    const empty = make(0); makeEntry(empty).setTemplate(id);
    assert.equal(empty.counts().lyricLoads, 0);
    assert.equal(empty.counts().draws, 0);
    assert.equal(empty.counts().seeks, 1);
    empty.destroy();

    const changed = make(1), mount = changed.registered.mount;
    changed.registered.mount = (...args) => {
      const result = mount(...args); changed.changeRaw(); return result;
    };
    makeEntry(changed).setTemplate(id);
    assert.equal(changed.counts().lyricLoads, 1, 'nonidentical current snapshot needs the explicit callback');
    assert.equal(changed.counts().builds, 2);
    assert.equal(JSON.parse(changed.snapshot()).rows[0].chars.map(c => c[0]).join(''), 'XXYYZZ');
    changed.destroy();
  });
}

test('unrelated templates keep all their lifecycle notifications even with a similarly shaped receipt', () => {
  const f = fixture(wrapper, renderers.dewdrop, phrasesSource, 'dewdrop', 1);
  for (const id of ['mirror', 'fixture-custom']) {
    const calls = [], other = {
      mount() { calls.push('mount'); return { wordStageLyrics: f.raw() }; },
      onLyricsLoaded() { calls.push('lyrics'); },
      onSeek() { calls.push('seek'); },
    };
    makeEntry(f, new Map([[id, other]])).setTemplate(id);
    assert.deepEqual(calls, ['mount', 'lyrics', 'seek']);
  }
});
