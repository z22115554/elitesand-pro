'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8');
const cardsSource = read('app-practice-cards.js');
const navSource = read('nav.js');
function section(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}
const cardCode = [
  ['  function el(tag,', '  function makePackVisual('],
  ['  function setTabHighlight(', '  function openView('],
  ["  ui('view-tabs')?.addEventListener('click'", "  ui('view-tabs')?.addEventListener('keydown'"],
  ['  let theatreRequest =', '  function updateNextPack('],
  ["  ui('theatre-back')?.addEventListener", "  ui('theatre-flip')?.addEventListener"],
  ['  function renderSeriesFilterBar(', '  // ① 待開卡包'],
  ['  function renderCollectionPage(', '  // ③ 系列圖鑑'],
  ["  document.addEventListener?.('view:change'", '  // ─── 對外 API'],
].map(([a, b]) => section(cardsSource, a, b)).join('\n');
const navCode = section(navSource, '  function showView(nav)', '  // 對外暴露');
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function fixture() {
  const prepared = [], mounts = [], errors = [], changes = [], renders = [], sends = [];
  let currentView = 'practice-cards';
  let focus = null;
  function node(tag, text = '') {
    const events = new Map(), attrs = new Map();
    return {
      tag, textContent: text, children: [], dataset: {}, className: '', hidden: false,
      classList: { toggle() {} }, style: { setProperty() {} }, isConnected: true,
      addEventListener(name, fn) { events.set(name, fn); },
      dispatch(name, props = {}) { return events.get(name)?.({ target: this, currentTarget: this, ...props }); },
      click() { if (!this.disabled) return this.dispatch('click'); }, focus() { focus = this; },
      add(child) { this.appendChild(child); },
      setAttribute(name, value) { attrs.set(name, value); },
      toggleAttribute(name, on) { if (on) attrs.set(name, ''); else attrs.delete(name); },
      getAttribute(name) { return attrs.get(name); },
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
    };
  }
  const uiIds = ['view-tabs', 'theatre', 'theatre-back', 'theatre-flip', 'theatre-skip'];
  const ui = Object.fromEntries(uiIds.map(id => [id, node('button', id)]));
  ui.theatre.hidden = true;
  const tabs = ['collection', 'catalog'].map(page => Object.assign(node('button'), {
    dataset: { pcPage: page }, closest() { return this; },
  }));
  ui['view-tabs'].querySelectorAll = () => tabs;
  const views = ['karaoke', 'practice-cards'].map(view => ({
    dataset: { view }, classList: { toggle(_, active) { if (active) currentView = view; } },
  }));
  const navItems = views.map(({ dataset: { view } }) =>
    Object.assign(node('button'), { dataset: { nav: view, parent: 'parent' }, closest: () => null }));
  const events = new Map();
  const document = {
    get activeElement() { return focus; },
    createElement: node,
    addEventListener(name, fn) { events.set(name, fn); },
    dispatchEvent({ type, detail }) { changes.push(detail.view); events.get(type)?.({ detail }); },
    querySelector() { return views.find(view => view.dataset.view === currentView); },
  };
  const meta = { grades: [{ id: 'A', color: '' }], series: [], catalogue: [] };
  let stateChange;
  const engine = {
    getMeta: () => meta, unmountTheatre() {}, unmountPreview() {},
    unpackCard(record) { assert.equal(record.synthetic, true); return record; },
    mountTheatre(_refs, { onState }) { stateChange = onState; },
    async openInTheatre(record, opts) {
      mounts.push({ id: record.id, view: currentView, play: opts.play, hidden: ui.theatre.hidden });
      assert.equal(opts.relayObs, false);
      stateChange('focus', record, false);
    },
  };
  const rpc = (action, { id }) => {
    assert.equal(action, 'prepare', 'inspect cannot open a pack or make any other request');
    assert.match(id, /^synthetic-[AB]$/);
    return new Promise((resolve, reject) => prepared.push({
      id, accept: () => resolve({ id, synthetic: true }), reject,
    }));
  };
  const context = {
    document, window: { PracticeCardEngine: engine }, navItems, views, scrollOf: new Map(),
    content: { scrollTop: 0 }, lastInGroup: new Map(), FUTURE_VIEWS: {}, exactNext: false,
    groupOf: id => id, setActive() {}, requestAnimationFrame() {},
    CustomEvent: class { constructor(type, { detail }) { Object.assign(this, { type, detail }); } },
    engine, ui: id => ui[id], rpc, asset() { throw Error('unexpected asset request'); },
    ensureEngine: async () => engine, SocketClient: { connected: () => true, send: (...args) => sends.push(args) },
    pages: ['collection', 'catalog'], activePage: 'collection', viewActive: true, firstAlbumVisit: true, editingPoolPortrait: false,
    theatreOpen: false, theatreRecord: null, theatreDrawFn: null, returnFocus: null, listChanged: false, nextPack: null,
    holdTimer: 0, clearTimeout() {}, stopThumbs() {}, stopLayoutTestObs() {}, updateNextPack() {},
    updateSoundButton() {}, updateTheatreObsButton() {}, theatreRefs: () => ({}), settings: { obs: false },
    fullState: { canPublish: false, records: [] }, renderActivePage: async () => { renders.push('render'); },
    t: key => key, Option: function(text) { return node('option', text); }, makeThumbCanvas: () => node('canvas'),
    canRecoverOfflinePage: () => false, formatTime: String, formatScore: String, filters: { search: '', grade: '', order: 'time', collection: 'all' },
    notify: error => errors.push(error),
  };
  const api = runInNewContext(cardCode + '\n' + navCode +
    '\n({ renderCollectionPage, buildHelpers, playCardById, page: () => activePage });', context);
  const state = { records: ['A', 'B'].map(id => ({ id: 'synthetic-' + id, song: id, grade: 'A', opened: true, spec: {} })) };
  const root = node('div');
  api.renderCollectionPage(root, engine, state, api.buildHelpers(engine, state));
  const find = (parent, match) => parent.children.flatMap(child =>
    !child || typeof child !== 'object' ? [] : [...(match(child) ? [child] : []), ...find(child, match)]);
  const cells = find(root, child => child.className === 'pc-card-cell');
  function inspect(index, foot) {
    const button = foot ? find(cells[index], el => el.tag === 'button' && el.children.includes('inspect'))[0] : cells[index].children[0];
    assert.ok(button);
    button.focus();
    button.click();
    return button;
  }
  return {
    ui, api, prepared, mounts, errors, changes, renders, sends, focus: () => focus, inspect,
    nav(view) { const button = navItems.find(n => n.dataset.nav === view); button.focus(); button.dispatch('click', { isTrusted: true }); },
    tab(page) { const target = tabs.find(tab => tab.dataset.pcPage === page); target.focus(); ui['view-tabs'].dispatch('click', { target }); },
    back() { ui['theatre-back'].click(); },
  };
}

test('both explicit Collection inspections still mount once and return to their own control on Back', async () => {
  for (const foot of [false, true]) {
    const f = fixture();
    const button = f.inspect(0, foot);
    await settle();
    assert.equal(f.ui.theatre.hidden, true);
    assert.equal(f.prepared.length, 1);
    f.prepared[0].accept();
    await settle();
    assert.deepEqual(f.mounts, [{ id: 'synthetic-A', view: 'practice-cards', play: false, hidden: false }]);
    assert.equal(f.focus(), f.ui['theatre-flip']);
    f.back();
    assert.equal(f.ui.theatre.hidden, true);
    assert.equal(f.focus(), button);
    assert.deepEqual(f.renders, []);
    assert.deepEqual(f.sends, []);
  }
});

for (const [name, navigate, foot] of [
  ['leave for Live without starting playback', f => f.nav('karaoke'), false],
  ['leave and return to a new Collection visit', f => { f.nav('karaoke'); f.nav('practice-cards'); }, true],
  ['move to the Catalog subtab', f => f.tab('catalog'), false],
  ['move to the Catalog subtab and back', f => { f.tab('catalog'); f.tab('collection'); }, true],
]) test('pending Collection inspect cannot reopen the theatre after ' + name, async () => {
  const f = fixture();
  const previousFocus = f.inspect(0, foot);
  await settle();
  assert.equal(f.prepared.length, 1);
  assert.equal(f.ui.theatre.hidden, true);
  navigate(f);
  const latestFocus = f.focus();
  assert.notEqual(latestFocus, previousFocus, 'model an explicit user focus on the activated navigation control');
  f.prepared[0].accept();
  await settle();
  assert.equal(f.ui.theatre.hidden, true);
  assert.deepEqual(f.mounts, []);
  assert.equal(f.focus(), latestFocus);
  assert.deepEqual(f.sends, []);
  assert.deepEqual(f.errors, []);
});

test('leaving before the engine resolves does not even start an abandoned inspection read', async () => {
  const f = fixture();
  f.inspect(0);
  f.nav('karaoke');
  await settle();
  assert.deepEqual(f.prepared, []);
  assert.deepEqual(f.mounts, []);
  assert.equal(f.ui.theatre.hidden, true);
});

test('reactivating Collection does not cancel an inspect, and a fresh card still replaces a stale one', async () => {
  const f = fixture();
  f.inspect(0, true);
  await settle();
  f.tab('collection');
  f.prepared[0].accept();
  await settle();
  assert.equal(f.mounts[0]?.id, 'synthetic-A');
  f.back();

  f.inspect(0, false);
  await settle();
  f.nav('karaoke'); f.nav('practice-cards');
  const latest = f.inspect(1, true);
  await settle();
  f.prepared[1].accept();
  f.prepared[2].accept();
  await settle();
  assert.deepEqual(f.mounts.map(v => v.id), ['synthetic-A', 'synthetic-B']);
  f.back();
  assert.equal(f.focus(), latest);
  assert.deepEqual(f.sends, []);
});

test('an already open view and an explicit non-Collection playing action keep their existing contracts', async () => {
  const f = fixture();
  f.inspect(0);
  await settle();
  f.prepared[0].accept();
  await settle();
  f.nav('karaoke'); // Programmatic in this fixture: a real visible theatre covers navigation.
  assert.equal(f.ui.theatre.hidden, false);
  f.back();
  const outside = f.api.playCardById('synthetic-B', true, false); // Engine and prepare both inert.
  await settle();
  f.nav('practice-cards');
  f.prepared[1].accept();
  await outside;
  assert.deepEqual(f.mounts.map(v => [v.id, v.play]), [['synthetic-A', false], ['synthetic-B', true]]);
  assert.deepEqual(f.sends, [['practice-card:host-busy', true]]);
});

test('a current inspection failure is reported normally; a rejected abandoned one cannot steal focus or notify', async () => {
  const f = fixture();
  f.inspect(0);
  await settle();
  f.prepared[0].reject(new Error('current-fixture-error'));
  await settle();
  assert.equal(f.errors[0]?.message, 'current-fixture-error');
  f.inspect(0);
  await settle();
  f.tab('catalog');
  f.prepared[1].reject(new Error('old-fixture-error'));
  await settle();
  assert.equal(f.errors.length, 1);
  assert.deepEqual(f.mounts, []);
  assert.equal(f.ui.theatre.hidden, true);
});
