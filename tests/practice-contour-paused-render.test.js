'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Scoring = require('../public/js/practice/practice-scoring');
const { loadEngine, fakeRoot } = require('./helpers/practice-engine-harness');

const app = fs.readFileSync(require.resolve('../public/js/app-practice'), 'utf8');
const html = fs.readFileSync(require.resolve('../public/index.html'), 'utf8');
const binding = app.slice(app.indexOf("    ui.contour.addEventListener('change'"),
  app.indexOf("    ui.modelInstall.addEventListener('click'"));
const contourStroke = 'rgba(168,165,155,.35)';

function guide(withContour = true) {
  return Scoring.prepareGuide({
    duration: 12, tuning: 0,
    lines: [{ start: 1, end: 3, text: '測試', words: [] }],
    notes: [{ start: 1.2, end: 2.6, midi: 60, line: 0, word: 0 }],
    ...(withContour ? { contour: [[1.98, 60], [2, 60.25], [2.02, 60.5]] } : {}),
  });
}

function setup(visible = false, role = 'panel') {
  const E = loadEngine();
  let queued = null, scheduled = 0, cancelled = 0, renderedClears = 0, contour = false;
  const calls = [], sent = [], writes = [];
  const context = new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return (...args) => {
        if (prop === 'clearRect') { renderedClears++; contour = false; }
        if (prop === 'stroke' && target.strokeStyle === contourStroke) contour = true;
        calls.push([prop, ...args]);
        return { addColorStop() {} };
      };
    },
  });
  globalThis.requestAnimationFrame = (cb) => { queued = cb; return ++scheduled; };
  globalThis.cancelAnimationFrame = (id) => { if (id === scheduled) queued = null; cancelled++; };
  const root = fakeRoot();
  const canvas = root.querySelector('[data-ps="canvas"]');
  Object.assign(canvas, { clientWidth: 800, clientHeight: 400, width: 800, height: 400, getContext: () => context });
  const prefs = { showContour: visible, allowOctave: true, scoreMode: 'relaxed' };
  let playing = false, now = 2, onChange;
  const engine = E.createPracticeEngine({
    role, root, clock: () => ({ t: now, playing, tempo: 1 }), getOptions: () => prefs,
    onSync: (data) => sent.push(data),
  });
  const ui = { contour: { checked: visible, addEventListener(type, fn) { assert.equal(type, 'change'); onChange = fn; } } };
  assert.match(html, /id="practice-tab-display"[^>]*data-tab="display"/);
  assert.match(html, /<div id="practice-pane-display"[^>]*>[\s\S]*?<input type="checkbox" id="practice-contour">/);
  assert.match(app, /contour: \$\('practice-contour'\)/);
  vm.runInNewContext(binding, { ui, prefs, engine, PREFS_KEY: 'expected-profile',
    writeJson: (key, value) => writes.push([key, value.showContour]) });
  const paint = () => {
    calls.length = 0;
    const prev = renderedClears, f = queued;
    queued = null;
    if (f) f();
    return { cleared: renderedClears - prev, contour };
  };
  return { engine, paint, writes, sent, scheduled: () => scheduled, cancelled: () => cancelled,
    toggle(value) { ui.contour.checked = value; onChange(); },
    transport(value) { playing = value; engine.setPlaying(value, now); },
    position(value) { now = value; },
  };
}

for (const initial of [false, true]) {
  test('paused contour checkbox updates exactly one existing frame: ' + initial + ' -> ' + !initial, () => {
    const u = setup(initial);
    try {
      const loaded = guide();
      u.engine.setGuide(loaded);
      u.transport(true);
      assert.deepEqual(u.paint(), { cleared: 1, contour: initial });
      u.transport(false);
      assert.deepEqual(u.paint(), { cleared: 1, contour: initial });
      assert.deepEqual(u.paint(), { cleared: 0, contour: initial });
      const before = u.engine.getStats(), loadedGuide = u.engine.getGuide(), range = u.engine.getRange();
      const now = u.engine.songTime(), requests = u.sent.length, scheduled = u.scheduled();
      u.toggle(!initial);
      assert.deepEqual(u.writes, [['expected-profile', !initial]]);
      assert.equal(u.scheduled(), scheduled, 'do not add a render loop or synchronously enqueue a frame');
      assert.deepEqual(u.paint(), { cleared: 1, contour: !initial });
      assert.deepEqual(u.paint(), { cleared: 0, contour: !initial });
      assert.equal(u.scheduled(), scheduled + 2, 'only the two already-running ticks');
      assert.equal(u.engine.songTime(), now);
      assert.equal(u.engine.getGuide(), loadedGuide);
      assert.deepEqual(u.engine.getRange(), range);
      assert.deepEqual(u.engine.getStats(), before);
      assert.equal(u.sent.length, requests);
    } finally { u.engine.destroy(); }
  });
}

test('contour does not paint for a missing guide or missing contour; clear and destroy need no replacement loop', () => {
  const u = setup(false);
  try {
    assert.deepEqual(u.paint(), { cleared: 1, contour: false });
    u.toggle(true);
    assert.deepEqual(u.paint(), { cleared: 0, contour: false });
    u.engine.setGuide(guide(false));
    assert.deepEqual(u.paint(), { cleared: 1, contour: false });
    u.toggle(false);
    assert.deepEqual(u.paint(), { cleared: 0, contour: false });
    u.engine.setGuide(guide(true));
    u.paint();
    u.toggle(true);
    u.paint();
    u.engine.setGuide(null);
    assert.deepEqual(u.paint(), { cleared: 1, contour: false });
    u.toggle(false);
    assert.deepEqual(u.paint(), { cleared: 0, contour: false });
  } finally { u.engine.destroy(); }
  const scheduled = u.scheduled();
  assert.ok(u.cancelled() > 0);
  assert.deepEqual(u.paint(), { cleared: 0, contour: false });
  assert.equal(u.scheduled(), scheduled);
});

test('playing still paints the requested contour; paused idle resumes with unchanged time and no extra sync from the checkbox', () => {
  const u = setup(false);
  try {
    u.engine.setGuide(guide());
    u.paint();
    u.transport(true);
    u.position(2.03);
    const before = u.sent.length;
    u.toggle(true);
    assert.equal(u.sent.length, before);
    assert.deepEqual(u.paint(), { cleared: 1, contour: true });
    u.transport(false);
    assert.deepEqual(u.paint(), { cleared: 1, contour: true });
    assert.deepEqual(u.paint(), { cleared: 0, contour: true });
    u.transport(true);
    assert.deepEqual(u.paint(), { cleared: 1, contour: true });
  } finally { u.engine.destroy(); }
});

test('the OBS-style source never draws the local panel contour', () => {
  const u = setup(true, 'source');
  try {
    u.engine.receive({ type: 'song', guide: guide(), key: 0 });
    u.engine.receive({ type: 'frame', clock: { playing: false, t: 2 } });
    assert.equal(u.paint().contour, false);
    u.toggle(false);
    assert.deepEqual(u.paint(), { cleared: 0, contour: false });
  } finally { u.engine.destroy(); }
});
