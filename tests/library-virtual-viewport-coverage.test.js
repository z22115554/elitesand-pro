'use strict';

// Fixed-height media-library virtual-grid coverage, through the real renderer
// and queued scroll/resize entry points. The fixture has inert text-only rows;
// no browser, network, media, actual library or audio operations.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const source = read('public/js/media-library.js');
const css = read('public/css/panel.css');

function between(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'canonical slice: ' + start);
  return source.slice(a, b);
}

function fixture({ width, height, top, mode = 'grid', count = 10000 }) {
  // Only take the actual layout, spacer/range, rendering and scheduling
  // routines. Stub the row contents and optional preview hook; no media.
  const slices = [
    between('  const VIRTUAL_ROW_HEIGHT', '  const VIEW_MODE_KEY'),
    between('  let gridCols = 1;', '  const restorePendingIds'),
    between('  function virtualSpacer(', '  // 格狀卡片'),
    between('  function renderVirtualWindow(', '  function hasBacking('),
    between("  document.addEventListener('scroll',", '  function openEditDialog('),
  ];
  const items = Array.from({ length: count }, (_, i) => ({ id: 'neutral-' + i, index: i }));
  const originalItems = items.slice();
  let children = [], renders = 0, pauses = 0, raf = null, modeNow = mode;
  const events = {};
  const scroller = { parentElement: null, scrollHeight: 5000000, clientHeight: height, scrollTop: -top };
  const listEl = {
    get clientWidth() { return width; },
    get parentElement() { return scroller; },
    get childNodes() { return children; },
    style: { setProperty() {} },
    getBoundingClientRect() { return { top }; },
    closest() { return { classList: { contains: name => name === 'is-active' } }; },
    replaceChildren(...nodes) { children = nodes; renders++; },
    appendChild(node) { children.push(node); },
    set innerHTML(value) { assert.equal(value, ''); children = []; },
  };
  const document = {
    documentElement: { get clientHeight() { return height; } },
    addEventListener(name, fn) { events[name] = fn; },
    createElement(tag) {
      assert.equal(tag, 'div');
      return { style: {}, setAttribute() {} };
    },
  };
  const window = {
    get innerHeight() { return height; },
    addEventListener(name, fn) { events[name] = fn; },
  };
  const args = {
    viewCache: items, listEl, document, window,
    getComputedStyle: node => ({ overflowY: node === scroller ? 'auto' : 'visible' }),
    requestAnimationFrame: fn => { assert.equal(raf, null, 'coalesce frame'); raf = fn; return 1; },
    pausePreviewPanels: () => { pauses++; },
    closePlaylistPopover() {},
    renderLibraryRow: (item, tagNew) => ({ item, tagNew }),
  };
  const names = Object.keys(args);
  const api = new Function(...names, 'initialMode', `
    let viewMode = initialMode;
    ${slices.join('\n')}
    return { renderVirtualWindow, getVirtualRange, layoutMetrics,
      setMode(value) { viewMode = value; } };
  `)(...Object.values(args), mode);
  function frame(event) {
    assert.equal(typeof events[event], 'function');
    events[event]();
    if (raf) { const fn = raf; raf = null; fn(); }
  }
  return {
    render: () => api.renderVirtualWindow(true),
    metrics: api.layoutMetrics,
    range: api.getVirtualRange,
    mounted: () => children.filter(n => n.item).map(n => n.item.index),
    state: () => ({ renders, pauses, scrollTop: scroller.scrollTop, mode: modeNow }),
    scroll(value) { top = -value; scroller.scrollTop = value; frame('scroll'); },
    resize(w, h) { width = w; height = h; scroller.clientHeight = h; frame('resize'); },
    setMode(value) { modeNow = value; api.setMode(value); api.renderVirtualWindow(true); },
    // Separate physical row-intersection check using the shipped fixed
    // card/row heights; never use the renderer's first/lastVisible as expected.
    intersecting() {
      const { cols, step, gap } = api.layoutMetrics(), rowHeight = step - gap;
      const result = [];
      for (let index = 0; index < count; index += 1) {
        const y = top + Math.floor(index / cols) * step;
        if (y + rowHeight > 0 && y < height) result.push(index);
      }
      return result;
    },
    checkOrder() {
      for (let i = 0; i < items.length; i++) assert.equal(items[i], originalItems[i]);
      const rows = children.filter(n => n.item);
      for (let i = 0; i < rows.length; i++) {
        assert.equal(rows[i].item, originalItems[rows[i].item.index]);
        assert.equal(rows[i].tagNew, i === 0);
        if (i) assert.equal(rows[i].item.index, rows[i - 1].item.index + 1);
      }
      const { start, end } = api.getVirtualRange();
      assert.deepEqual(rows.map(r => r.item.index), Array.from({ length: end - start }, (_, i) => start + i));
      const m = api.layoutMetrics();
      const spacers = children.filter(n => !n.item);
      const expected = [Math.ceil(start / m.cols), Math.ceil(count / m.cols) - Math.ceil(end / m.cols)]
        .filter(n => n > 0).map(n => (n * m.step - m.gap) + 'px');
      assert.deepEqual(spacers.map(n => n.style.height), expected);
    },
  };
}

function coverage(f) {
  const mounted = new Set(f.mounted()), visible = f.intersecting();
  assert.ok(visible.length > 0);
  const missing = visible.filter(i => !mounted.has(i));
  assert.equal(missing.length, 0, 'missing visible cards: ' + missing.length);
  f.checkOrder();
  return { visible: visible.length, mounted: mounted.size };
}

test('fixed grid geometry matches the shipped CSS', () => {
  assert.match(css, /\.library-list\.is-grid\s*\{[^}]*gap:\s*12px/);
  assert.match(css, /\.library-list\.is-grid\s+\.lib-row\s*\{[^}]*height:\s*238px/);
  assert.match(css, /\.library-list\.is-grid\s+\.lib-virtual-spacer\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
});

test('ultrawide scrolling uses the existing 90-card budget without blank visible rows', () => {
  const f = fixture({ width: 3200, height: 1440, top: -25000 });
  f.render();
  assert.deepEqual(coverage(f), { visible: 90, mounted: 90 });
  const initial = f.state();
  f.scroll(25005);
  assert.deepEqual(coverage(f), { visible: 90, mounted: 90 });
  assert.equal(f.state().renders, initial.renders, 'same row range does not churn');
  f.scroll(25375);
  assert.deepEqual(coverage(f), { visible: 105, mounted: 105 }, 'exceed 100 only for the intersecting partial row');
  assert.ok(f.state().renders > initial.renders);
  assert.equal(f.state().scrollTop, 25375);
  f.scroll(0);
  assert.deepEqual(coverage(f), { visible: 90, mounted: 90 });
  assert.equal(f.mounted()[0], 0);
});

test('wide 4K geometry mounts all intersecting rows, not a 10,000-row DOM', () => {
  const f = fixture({ width: 3500, height: 2160, top: -25000 });
  f.render();
  const result = coverage(f);
  assert.deepEqual(result, { visible: 153, mounted: 153 });
  const { cols, step } = f.metrics();
  // Near the tail, last row contains only part of the column count.
  f.scroll(Math.ceil(10000 / cols) * step - 2160);
  const tail = coverage(f);
  assert.ok(tail.mounted <= 10 * cols, 'bounded to visible rows');
  assert.equal(f.mounted().at(-1), 9999);
});

test('portrait 4K at the shipped panel width keeps visible rows and leaves previews alone within a row', () => {
  const width = Number(css.match(/\[data-view="library"\]\.is-active\s*\{[^}]*max-width:\s*(\d+)px/)?.[1]);
  assert.equal(width, 1480);
  const f = fixture({ width, height: 3840, top: -25000 });
  f.render();
  assert.deepEqual(coverage(f), { visible: 112, mounted: 112 });
  const before = f.state();
  f.scroll(25005);
  assert.equal(f.state().renders, before.renders);
  assert.equal(f.state().pauses, before.pauses);
  f.scroll(25190);
  assert.deepEqual(coverage(f), { visible: 119, mounted: 119 });
  f.scroll(25239);
  assert.deepEqual(coverage(f), { visible: 112, mounted: 112 }, 'the last 12px are a gap, not an extra visible row');
  const { cols, step } = f.metrics();
  f.scroll(Math.ceil(10000 / cols) * step - 3840);
  assert.ok(coverage(f).mounted <= 17 * cols);
  assert.equal(f.mounted().at(-1), 9999);
});

test('partial top row may need a different leading buffer, retaining the same cap', () => {
  const f = fixture({ width: 2600, height: 1440, top: -25125 });
  f.render();
  const result = coverage(f);
  assert.equal(result.mounted, 96);
  assert.equal(result.visible, 84);
  assert.ok(f.range().start <= f.intersecting()[0]);
});

test('ordinary 1080p range, list mode and short results keep existing bounded behavior', () => {
  const f = fixture({ width: 1660, height: 1080, top: -25000 });
  f.render();
  assert.deepEqual(f.range(), { start: 776, end: 872, firstVisible: 800, lastVisible: 856 });
  assert.equal(coverage(f).mounted, 96);
  f.setMode('list');
  const list = coverage(f);
  assert.ok(list.mounted <= 100);
  assert.equal(f.state().scrollTop, 25000);

  const short = fixture({ width: 3500, height: 2160, top: 0, count: 29 });
  short.render();
  assert.deepEqual(coverage(short), { visible: 29, mounted: 29 });
});

test('resize recomputes the viewport budget, preserving the ordinary range when narrowed again', () => {
  const f = fixture({ width: 1660, height: 1080, top: -25000 });
  f.render();
  const before = f.range();
  f.resize(3200, 1440);
  assert.deepEqual(coverage(f), { visible: 90, mounted: 90 }, 'wider resize immediately covers the now-visible rows');
  f.resize(1660, 1080);
  assert.deepEqual(f.range(), before);
  assert.equal(coverage(f).mounted, 96);
  assert.equal(f.state().scrollTop, 25000);
});
