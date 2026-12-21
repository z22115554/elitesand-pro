const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../public/js/app-practice-cards.js'), 'utf8');
function section(start, end) {
  const i = source.indexOf(start), j = source.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return source.slice(i, j);
}
const collectionCode = [
  section('  function el(tag,', '  function makePackVisual('),
  section('  function renderSeriesFilterBar(', '  // ① 待開卡包'),
  section('  function renderCollectionPage(', '  // ③ 系列圖鑑'),
].join('\n');

function fixture(n) {
  const stats = { stops: 0, canvases: 0, metadata: 0 };
  const openedCards = [], notifyErrors = [];
  const tasks = new Map();
  let timerId = 0;
  const document = { activeElement: null, createElement: tag => node(tag) };
  function node(tag, text = '') {
    const attrs = new Map(), handlers = new Map();
    return {
      tag, textContent: text, children: [], dataset: {}, parent: null, value: '',
      className: '', style: { setProperty() {} }, hidden: false, disabled: false,
      classList: { toggle() {}, remove() {} },
      get isConnected() { return tag === 'root' || this.parent?.isConnected === true; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k); },
      addEventListener(k, fn) { handlers.set(k, fn); },
      dispatch(k, props = {}) { return handlers.get(k)?.({ target: this, ...props }); },
      focus() { document.activeElement = this; },
      click() { if (!this.disabled) return this.dispatch('click'); },
      add(n) { this.appendChild(n); },
      appendChild(n) { const child = typeof n === 'string' ? node('#text', n) : n; child.parent = this; this.children.push(child); return child; },
      append(...nodes) { nodes.forEach(n => this.appendChild(n)); },
      replaceChildren() { this.children.forEach(n => { n.parent = null; }); this.children = []; },
      querySelector(name) { return find(this, x => name === x.tag); },
    };
  }
  function find(root, predicate) {
    for (const child of root.children) {
      if (predicate(child)) return child;
      const found = find(child, predicate);
      if (found) return found;
    }
    return undefined;
  }
  const words = e => e.textContent + e.children.map(words).join('');
  const button = (root, text) => find(root, x => x.tag === 'button' && words(x) === text);
  const cls = (root, value) => find(root, x => x.className.split(' ').includes(value));
  const t = (key, vars = {}) => key === 'results' ? String(vars.n) : key;
  const meta = {
    grades: [{ id: 'A', color: 'red' }, { id: 'B', color: 'blue' }],
    series: [{ index: 1, title: 'Series A' }, { index: 2, title: 'Series B' }],
    catalogue: [{ code: 'd1', b: 1, title: 'Twin title' }, { code: 'd2', b: 2, title: 'Twin title' }],
  };
  const engine = { getMeta: () => meta };
  function records(n) {
    return Array.from({ length: n }, (_, i) => ({
      id: 'card-' + i, opened: true, song: i % 2 === 0 ? 'Even Song' : 'Odd Song',
      grade: i % 3 === 0 ? 'A' : 'B', score: i, spec: { seriesId: i % 2 === 0 ? 'd1' : 'd2' },
    }));
  }
  const filters = { collection: 'all', catalog: 'all', grade: '', best: false, search: '', order: 'time' };
  const api = runInNewContext(collectionCode + '\n({ renderCollectionPage, renderSeriesFilterBar, buildHelpers });', {
    document, engine, filters, t, window: {},
    Option: function(label, value) { const o = node('option', label); o.value = value; return o; },
    formatTime: () => 'Date', formatScore: String,
    makeThumbCanvas: () => { stats.canvases++; return node('canvas'); },
    stopThumbs: () => { stats.stops++; },
    setTimeout: (cb) => { tasks.set(++timerId, cb); return timerId; },
    clearTimeout: (id) => { tasks.delete(id); },
    notify: err => notifyErrors.push(err),
    playCardById: id => { openedCards.push(id); return Promise.resolve(); },
  });
  function open(collection) {
    const root = node('root');
    const state = { records: collection, canPublish: false };
    const h = api.buildHelpers(engine, state);
    const title = h.findTitle;
    h.findTitle = c => { stats.metadata++; return title(c); };
    api.renderCollectionPage(root, engine, state, h);
    return root;
  }
  function flush() {
    const copy = [...tasks.values()];
    tasks.clear(); copy.forEach(cb => cb());
  }
  return { root: open(records(n)), open, records, document, stats, button, cls, words, openedCards, filters, notifyErrors, flush,
    cards: root => cls(root, 'pc-grid')?.children || [],
    search: root => find(root, x => x.type === 'search'),
    select: (root, label) => find(root, x => x.tag === 'select' && x.getAttribute('aria-label') === label),
    catalogue(callback) { return api.renderSeriesFilterBar(engine, 'catalog', callback); },
  };
}

for (const n of [120, 1200]) test('reselecting an already selected series preserves expanded results and work at ' + n + ' cards', async () => {
  const f = fixture(n);
  const root = f.root;
  for (let i = 0; i < 2; i++) await f.button(root, 'loadMore').click();
  const shown = [...f.cards(root)], count = shown.length;
  assert.equal(count, 72);
  const before = { ...f.stats };
  const selected = f.button(root, 'allSeries');
  selected.focus();
  assert.equal(selected.getAttribute('aria-pressed'), 'true');
  await selected.click();
  console.log('collection', n, 'rows', count, '->', f.cards(root).length, 'metadata', f.stats.metadata - before.metadata,
    'new canvases', f.stats.canvases - before.canvases, 'thumbnail resets', f.stats.stops - before.stops);
  assert.equal(f.cards(root).length, count, 'active All should not drop already added pages');
  assert.ok(f.cards(root).every((card, i) => card === shown[i]), 'retain the actual visible row nodes');
  assert.deepEqual(f.stats, before, 'skip the full filter/thumbnail cycle');
  assert.equal(f.document.activeElement, selected, 'selected control remains the same synthetic focus owner');
  await f.button(root, 'Series A').click();
  assert.equal(f.cards(root).length, 24);
  await f.button(root, 'loadMore').click();
  const expanded = [...f.cards(root)];
  assert.equal(expanded.length, 48);
  await f.button(root, 'Series A').click();
  assert.deepEqual(f.cards(root), expanded, 'same explicit series, not only All');
  const search = f.search(root);
  search.value = 'no match';
  search.dispatch('input');
  await f.button(root, 'Series A').click();
  assert.equal(f.cards(root).length, 48, 'same selection does not short-circuit the usual debounce');
  f.flush();
  assert.equal(f.cards(root).length, 0, 'pending search still runs after reselect');
});

test('actual filter, same-title card identities, clear on All or named series, and reopening updated cards still use ordinary paths', async () => {
  const f = fixture(120), root = f.root;
  const grade = f.select(root, 'rarityFilter'), sort = f.select(root, 'sortLabel'), search = f.search(root);
  grade.value = 'A'; grade.dispatch('change');
  assert.equal(f.cls(root, 'pc-summary-stat').textContent, '40');
  const clearAll = f.button(root, 'clearFilters');
  await clearAll.click();
  assert.equal(grade.value, '');
  assert.equal(f.document.activeElement, search);
  assert.equal(f.cls(root, 'pc-summary-stat').hidden, true);
  await f.button(root, 'Series B').click();
  assert.equal(f.button(root, 'Series B').getAttribute('aria-pressed'), 'true');
  assert.ok(f.words(f.cards(root)[0]).includes('Odd Song'));
  await f.cards(root)[0].children[0].click();
  assert.equal(f.openedCards.at(-1), 'card-1');
  await f.button(root, 'Series A').click();
  assert.ok(f.words(f.cards(root)[0]).includes('Twin title'));
  await f.cards(root)[0].children[0].click();
  assert.equal(f.openedCards.at(-1), 'card-0');
  await f.button(root, 'clearFilters').click();
  assert.equal(f.button(root, 'allSeries').getAttribute('aria-pressed'), 'true');
  search.value = 'odd'; search.dispatch('input'); f.flush();
  assert.equal(f.cls(root, 'pc-summary-stat').textContent, '60');
  sort.value = 'score'; sort.dispatch('change');
  await f.cards(root)[0].children[0].click();
  assert.equal(f.openedCards.at(-1), 'card-119');
  await f.button(root, 'bestPerDesign').click();
  assert.equal(f.cls(root, 'pc-summary-stat').textContent, '1');
  const reopened = f.open(f.records(122));
  assert.equal(f.search(reopened).value, 'odd');
  assert.equal(f.select(reopened, 'sortLabel').value, 'score');
  await f.cards(reopened)[0].children[0].click();
  assert.equal(f.openedCards.at(-1), 'card-121');
  await f.button(reopened, 'clearFilters').click();
  assert.equal(f.search(reopened).value, '');
  assert.equal(f.select(reopened, 'sortLabel').value, 'score', 'clear filters preserves chosen sort');
  assert.equal(f.cls(reopened, 'pc-summary-stat').hidden, true);
  assert.deepEqual(f.notifyErrors, []);
});

test('same existing Catalog selection still invokes its handler', async () => {
  const f = fixture(4);
  let paints = 0;
  const bar = f.catalogue(() => { paints++; });
  await f.button(bar, 'allSeries').click();
  assert.equal(paints, 1);
  await f.button(bar, 'Series B').click();
  assert.equal(paints, 2);
});
