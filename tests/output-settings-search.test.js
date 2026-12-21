'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<link\b[^>]*>/gi, '');

test('settings search keeps every matching accordion open and restores normal accordion behavior afterward', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.ELITESAND_TEST_BROWSER || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    for (const [view, matching] of [
      ['settings', ['readability', 'more']],
      ['setlist', ['sl.readability', 'templateOnly', 'sl.more']],
    ]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      try {
        await page.route('**/*', (route) => route.abort());
        await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 8000 });
        await page.addStyleTag({ path: path.join(root, 'public/css/panel.css') });
        await page.addScriptTag({ path: path.join(root, 'public/js/output-slim.js') });
        await page.evaluate((name) => {
          document.querySelectorAll('.view').forEach((node) => node.classList.toggle('is-active', node.dataset.view === name));
          const panel = document.querySelector(`[data-view="${name}"] .oslim-panel`);
          window.searchToggles = [];
          panel.addEventListener('toggle', (event) => {
            if (event.target.matches('.oslim-intent')) window.searchToggles.push(event.target.dataset.intent);
          }, true);
        }, view);
        const panel = page.locator(`[data-view="${view}"] .oslim-panel`);
        const group = (key) => panel.locator(`details[data-intent="${key}"]`);
        const seen = (keys) => page.waitForFunction((ids) =>
          ids.every((id) => window.searchToggles.includes(id)), keys, { polling: 40, timeout: 6000 });
        const openKeys = () => panel.locator('details.oslim-intent[open]:not([hidden]):not(.oslim-search-off)').evaluateAll((nodes) =>
          nodes.map((node) => node.dataset.intent));
        const search = panel.locator('.oslim-search');

        await panel.locator('[data-tab="fine"]').click();
        await group(matching[0]).locator(':scope > summary').click();
        await seen([matching[0]]);
        await page.evaluate(() => { window.searchToggles = []; });
        await search.fill('顏色');
        await seen(matching.slice(1));
        assert.deepEqual(await openKeys(), matching, `${view}: every matching group remains open`);

        await search.press('Escape');
        assert.deepEqual(await openKeys(), [matching[0]], 'clearing search leaves only the originally open group');
        await page.evaluate(() => { window.searchToggles = []; });
        await group(matching[1]).locator(':scope > summary').click();
        await seen([matching[1], matching[0]]);
        assert.deepEqual(await openKeys(), [matching[1]], 'ordinary accordion still closes its other groups');
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
});

// Run the installed handlers with a geometry model of panel.css, not a native layout assertion.
const vm = require('node:vm');
const resizeSource = fs.readFileSync(path.join(root, 'public/js/output-slim.js'), 'utf8');
const resizeCss = fs.readFileSync(path.join(root, 'public/css/panel.css'), 'utf8');
const scaleSource = fs.readFileSync(path.join(root, 'public/js/preview-scale.js'), 'utf8');
const resizeCode = resizeSource.slice(resizeSource.indexOf('  const WIDTH_STORE_KEY'), resizeSource.indexOf('  function section('));
const stackedViewport = Number(resizeCss.match(/@media \(max-width: (\d+)px\)\s*\{\s*\.oslim \{ grid-template-columns: minmax\(0, 1fr\);/)[1]);

function previewResizer(scope, { saved = 0, viewport = 1600, visible = true, failStorage = false } = {}) {
  const key = 'elitesand:oslim-stage-w:' + scope;
  const other = 'elitesand:oslim-stage-w:' + (scope === 'lyrics' ? 'setlist' : 'lyrics');
  const values = new Map([[other, '690'], ...(saved ? [[key, String(saved)]] : [])]);
  const classes = new Set(), css = new Map(), writes = [], later = [], scaleReads = [];
  const style = map => ({
    getPropertyValue: k => map.get(k) || '', setProperty: (k, v) => map.set(k, v), removeProperty: k => map.delete(k),
  });
  const shell = {
    get clientWidth() { return visible ? viewport - 24 : 0; },
    classList: { add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k) },
    style: style(css),
  };
  const width = () => !visible ? 0 : viewport <= stackedViewport ? shell.clientWidth : parseFloat(css.get('--oslim-stage-w')) || 610;
  const stage = { after() {}, getBoundingClientRect: () => ({ width: width() }) };
  const simulatedWidth = scope === 'lyrics' ? 1920 : 1280;
  const wrap = {
    style: style(new Map(scope === 'setlist' ? [['--preview-w', String(simulatedWidth)]] : [])),
    get clientWidth() { const w = Math.max(0, width() - 40); scaleReads.push(w); return w; },
  };
  const target = () => {
    const handlers = new Map();
    return {
      addEventListener(k, f) { handlers.set(k, [...(handlers.get(k) || []), f]); },
      removeEventListener(k, f) { handlers.set(k, (handlers.get(k) || []).filter(x => x !== f)); },
      dispatchEvent(e) { for (const f of handlers.get(e.type) || []) f(e); },
    };
  };
  const window = target();
  const document = { ...target(), querySelectorAll: selector => selector === '.obs-preview-wrap, .setlist-preview-wrap' ? [wrap] : [] };
  const handle = { ...target(), setAttribute() {}, setPointerCapture() {} };
  const enqueue = f => later.push(f);
  const flush = () => { while (later.length) later.shift()(); };
  const context = vm.createContext({
    scope, shell, stage, window, document, T: k => k, el: () => handle,
    Event: class { constructor(type) { this.type = type; } }, requestAnimationFrame: enqueue, setTimeout: enqueue,
    localStorage: {
      getItem: k => values.get(k) || null,
      setItem(k, v) { writes.push([k, v]); if (failStorage) throw new Error('not writable'); values.set(k, v); },
      removeItem(k) { writes.push([k, null]); values.delete(k); },
    },
  });
  // index.html loads preview-scale.js before output-slim.js.
  vm.runInContext(scaleSource, context);
  vm.runInContext(resizeCode + '\nresizableStage(scope, shell, stage);', context);
  const trigger = (type, detail) => { handle.dispatchEvent({ type, preventDefault() {}, ...detail }); flush(); };
  return {
    width, trigger, writes, scaleReads, simulatedWidth,
    scale: () => wrap.style.getPropertyValue('--preview-scale'),
    saved: () => Number(values.get(key)) || 0, other: () => Number(values.get(other)),
    resize(w) { viewport = w; window.dispatchEvent({ type: 'resize' }); flush(); return width(); },
    navigate(shown) {
      visible = shown;
      document.dispatchEvent({ type: 'view:change', detail: { view: shown ? (scope === 'lyrics' ? 'settings' : 'setlist') : 'karaoke' } });
      flush();
    },
  };
}

for (const scope of ['lyrics', 'setlist']) {
  test('output preview width: ' + scope + ' restores the chosen width after split and stacked layouts', () => {
    const ui = previewResizer(scope);
    ui.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 610 });
    ui.trigger('pointermove', { clientX: 850 });
    ui.trigger('pointerup');
    assert.equal(ui.width(), 850);
    assert.equal(ui.saved(), 850);
    assert.deepEqual([ui.resize(1180), ui.resize(1000), ui.resize(1600), ui.resize(1160), ui.resize(1600)], [776, 976, 850, 756, 850]);
    assert.equal(ui.writes.length, 1);
    assert.equal(ui.other(), 690);
  });

  test('output preview width: ' + scope + ' narrow relaunch and navigation reuse the saved width', () => {
    const ui = previewResizer(scope, { saved: 850, viewport: 980, visible: false });
    ui.navigate(true);
    assert.equal(ui.width(), 956);
    assert.equal(ui.resize(1600), 850);
    ui.navigate(false);
    ui.resize(1160);
    ui.navigate(true);
    assert.equal(ui.width(), 756);
    assert.equal(ui.resize(1600), 850);
    assert.equal(ui.saved(), 850);
    assert.equal(ui.writes.length, 0);
  });

  test('output preview width: ' + scope + ' keeps ordinary drag, cancel, keyboard and reset actions', () => {
    const ui = previewResizer(scope, { saved: 850 });
    ui.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 850 });
    ui.trigger('pointermove', { clientX: 750 });
    assert.deepEqual([ui.width(), ui.resize(1150), ui.resize(1600)], [750, 746, 746]);
    assert.equal(ui.saved(), 850);
    assert.equal(ui.writes.length, 0);
    ui.trigger('pointercancel'); // existing path commits what was actually shown
    assert.equal(ui.saved(), 746);
    ui.trigger('keydown', { key: 'ArrowRight' });
    assert.equal(ui.saved(), 770);
    assert.equal(ui.width(), 770);
    ui.trigger('dblclick');
    assert.equal(ui.saved(), 0);
    assert.deepEqual([ui.width(), ui.resize(1000), ui.resize(1600)], [610, 976, 610]);
    assert.equal(ui.writes.length, 3);
  });

  test('output preview width: ' + scope + ' default without a stored width stays responsive', () => {
    const ui = previewResizer(scope);
    assert.deepEqual([ui.width(), ui.resize(1000), ui.resize(1600)], [610, 976, 610]);
    assert.equal(ui.writes.length, 0);
  });

  test('output preview width: ' + scope + ' a rejected storage write stays visit-local', () => {
    const ui = previewResizer(scope, { failStorage: true });
    ui.trigger('keydown', { key: 'ArrowRight' });
    assert.equal(ui.width(), 634);
    ui.resize(1000);
    assert.equal(ui.resize(1600), 634);
    assert.equal(ui.saved(), 0);
    assert.equal(ui.writes.length, 1);
  });

  test('output preview width: ' + scope + ' rescales on the same resize as restoration', () => {
    const ui = previewResizer(scope, { saved: 850 });
    ui.resize(1160);
    ui.scaleReads.length = 0;
    ui.resize(1600);
    assert.equal(ui.scale(), (810 / ui.simulatedWidth).toFixed(4));
    assert.deepEqual(ui.scaleReads, [716, 810], 'only one correction after the regular scale listener');
    ui.scaleReads.length = 0;
    ui.resize(1600);
    assert.deepEqual(ui.scaleReads, [810], 'unchanged width makes no extra pass');
    ui.navigate(false);
    ui.scaleReads.length = 0;
    ui.resize(1000);
    assert.deepEqual(ui.scaleReads, [0], 'hidden preview makes no extra pass');
    assert.equal(ui.writes.length, 0);
  });
}
