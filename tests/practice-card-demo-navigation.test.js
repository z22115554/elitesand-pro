'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-practice-cards.js'), 'utf8');

// Synthetic DOM and renderer. Exercise the actual album view and delegated tab
// listeners, but do not load assets, run WebGL, or invoke any card action.
function fixture({ portrait = true } = {}) {
  const request = [];
  const mount = [];
  const painted = [];
  const reads = [];
  const zooms = [];
  const unexpected = [];
  const timers = new Map();
  let timerId = 0;
  let activeHost = null;
  let activeElement = null;

  class Element {
    constructor(tagName = 'div') {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.events = new Map();
      this.style = { setProperty() {} };
      this.className = '';
      this.classList = { add() {}, remove() {}, toggle() {} };
    }
    append(...children) {
      for (const child of children) {
        if (child instanceof Element) child.parent = this;
        this.children.push(child);
      }
    }
    appendChild(child) { this.append(child); return child; }
    add(child) { this.append(child); }
    replaceChildren(...children) {
      for (const child of this.children) {
        if (child instanceof Element) child.parent = null;
      }
      this.children = [];
      this.append(...children);
    }
    setAttribute(name, value) { this.attrs.set(name, String(value)); }
    getAttribute(name) { return this.attrs.get(name) ?? null; }
    toggleAttribute(name, value) {
      if (value) this.attrs.set(name, '');
      else this.attrs.delete(name);
    }
    addEventListener(type, action) {
      const group = this.events.get(type) || [];
      group.push(action);
      this.events.set(type, group);
    }
    closest(selector) {
      if (selector === '[data-pc-page]' && this.dataset.pcPage) return this;
      if (selector === '.content') return body.parent;
      return null;
    }
    querySelectorAll(selector) {
      return this.children.flatMap(x => {
        if (!(x instanceof Element)) return [];
        const found = selector === '[data-pc-page]' ? !!x.dataset.pcPage
          : selector[0] === '.' ? x.className.split(' ').includes(selector.slice(1))
            : selector === 'input' ? x.tagName === 'INPUT'
              : selector === 'button' ? x.tagName === 'BUTTON' : false;
        return [...(found ? [x] : []), ...x.querySelectorAll(selector)];
      });
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    get isConnected() { return this === mainView || Boolean(this.parent?.isConnected); }
    focus() { activeElement = this; }
    fire(type, extras = {}, target = this) {
      for (const action of this.events.get(type) || []) {
        action({ target, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extras });
      }
    }
  }
  const mainView = new Element();
  const content = mainView.appendChild(new Element());
  const tabs = content.appendChild(new Element());
  const body = content.appendChild(new Element());
  const theatre = mainView.appendChild(new Element());
  theatre.hidden = true;
  const back = theatre.appendChild(new Element('button'));
  const flip = theatre.appendChild(new Element('button'));
  const enabled = new Element('input');
  enabled.type = 'checkbox';
  const tab = Object.fromEntries(['collection', 'demo'].map(page => {
    const b = tabs.appendChild(new Element('button'));
    b.dataset.pcPage = page;
    return [page, b];
  }));
  const document = {
    events: new Map(),
    get activeElement() { return activeElement; },
    createElement: tag => new Element(tag),
    getElementById: id => ({ 'pc-view-body': body, 'pc-view-tabs': tabs, 'pc-enabled': enabled, 'pc-theatre': theatre,
      'pc-theatre-back': back, 'pc-theatre-flip': flip })[id] || null,
    addEventListener(type, action) { this.events.set(type, action); },
  };
  const meta = {
    catalogue: Array.from({ length: 6 }, (_, idx) => ({ idx, b: 0, code: 'sample-' + idx, title: 'Design ' + idx })),
    series: [{ index: 0, title: 'Test series' }],
    detailLabels: ['Test pitch'],
    grades: [{ id: 'UR', tier: 0, min: 0, material: 'Test foil', color: '#fff' }],
    editions: [{ id: 'test-edition' }],
    hasWebGL: true,
  };
  let theatreCallbacks;
  const engine = {
    init: async () => {},
    getMeta: () => meta,
    detailsFromTotal: score => [Number(score)],
    totalFromDetails: values => values[0],
    gradeFor: () => meta.grades[0],
    setDepth() {},
    normaliseScore: Number,
    buildPreviewRecord: spec => spec,
    resolvePortrait() {
      return new Promise((resolve, reject) => request.push({ resolve, reject }));
    },
    mountPreview(host) { activeHost = host; mount.push(host); },
    unmountPreview() { activeHost = null; },
    mountTheatre(_refs, cfg) { theatreCallbacks = cfg; },
    async openInTheatre(record, options) {
      assert.equal(options.play, false, 'model executes inspection only');
      zooms.push(record);
      theatreCallbacks.onState('focus', record, false);
    },
    unmountTheatre() { theatreCallbacks = null; },
    async showPreview(record) { painted.push({ host: activeHost, record }); },
  };
  const state = {
    settings: { enabled: true, profileId: portrait ? 'synthetic-profile' : '', singer: 'Synthetic singer' },
    records: [],
    profiles: portrait ? [{ id: 'synthetic-profile', name: 'Synthetic singer', assetId: 'fixture-image' }] : [],
  };
  const window = {
    PracticeCardEngine: engine,
    I18n: { t: key => key.split('.').pop() },
    AppShared: { showToast: (...args) => unexpected.push(args) },
    addEventListener() {},
  };
  const SocketClient = {
    connected: () => true,
    on() {},
    sendWithCallback(event, _payload, callback) {
      assert.match(event, /^practice-card:(summary|state)$/, 'fixture permits synthetic reads only');
      reads.push(event);
      queueMicrotask(() => callback({ ok: true, data: state }));
    },
    send(event) { unexpected.push(event); },
  };
  vm.runInNewContext(source, {
    window, document, SocketClient,
    Option: class Option extends Element {
      constructor(label, value) { super('option'); this.textContent = label; this.value = value; }
    },
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
  }, { filename: 'app-practice-cards.js' });

  return {
    body, document, tab, request, mount, painted, reads, unexpected, theatre, back, flip, zooms,
    async navigate(view) {
      document.events.get('view:change')({ detail: { view } });
      await settle();
    },
    async click(page) {
      tab[page].focus();
      tabs.fire('click', {}, tab[page]);
      await settle();
    },
    async flushPreview() {
      for (const [id, fn] of timers) { timers.delete(id); fn(); }
      await settle();
    },
  };
}

async function initial() {
  const f = fixture();
  await f.navigate('practice-cards');
  assert.equal(f.tab.collection.getAttribute('aria-selected'), 'true');
  assert.ok(f.body.querySelector('.pc-section-head'));
  await f.click('demo');
  assert.equal(f.request.length, 1);
  assert.equal(f.tab.demo.getAttribute('aria-selected'), 'true');
  assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 0);
  return f;
}

test('leaving a pending card demo for Collection keeps just Collection after the late portrait', async (t) => {
  const f = await initial();
  await f.click('collection');
  const collection = f.body.querySelector('.pc-section-head');
  assert.ok(collection);
  f.request[0].resolve({ fixtureColor: 'old-blue' });
  await settle();
  await f.flushPreview();
  t.diagnostic('while in Collection: ' + f.body.querySelectorAll('.pc-demo-layout').length + ' Demo forms, ' + f.mount.length + ' preview mounts, ' + f.painted.length + ' paints');
  assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 0);
  assert.equal(f.body.querySelector('.pc-section-head'), collection);
  assert.equal(f.document.activeElement, f.tab.collection);
  assert.equal(f.mount.length, 0);
  assert.equal(f.painted.length, 0);
  assert.deepEqual(f.unexpected, []);
});

test('leaving the album while a demo portrait loads cannot mount a preview behind the new view', async (t) => {
  const f = await initial();
  await f.navigate('practice');
  f.request[0].resolve({ fixtureColor: 'old-blue' });
  await settle();
  await f.flushPreview();
  t.diagnostic('while outside album: ' + f.mount.length + ' preview mounts, ' + f.painted.length + ' paints');
  assert.equal(f.mount.length, 0);
  assert.equal(f.painted.length, 0);
  assert.deepEqual(f.unexpected, []);
  await f.navigate('practice-cards');
  assert.equal(f.request.length, 2);
  f.request[1].resolve({ fixtureColor: 'new-red' });
  await settle();
  await f.flushPreview();
  assert.equal(f.mount.length, 1);
  assert.equal(f.painted[0].record.portrait.fixtureColor, 'new-red');
});

test('after Demo → Collection → Demo the old completion cannot append another demo or replace its art', async (t) => {
  const f = await initial();
  await f.click('collection');
  await f.click('demo');
  assert.equal(f.request.length, 2);
  f.request[1].resolve({ fixtureColor: 'new-red' });
  await settle();
  await f.flushPreview();
  const demo = f.body.querySelector('.pc-demo-layout');
  const song = demo.querySelector('input');
  song.value = 'Still editing this demo';
  song.focus();
  f.request[0].resolve({ fixtureColor: 'old-blue' });
  await settle();
  song.fire('input');
  await f.flushPreview();
  t.diagnostic('returned to Demo: ' + f.body.querySelectorAll('.pc-demo-layout').length + ' forms, ' + f.mount.length + ' mounts, final art ' + f.painted.at(-1).record.portrait.fixtureColor);
  assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 1);
  assert.equal(f.body.querySelector('.pc-demo-layout'), demo);
  assert.equal(f.document.activeElement, song);
  assert.equal(f.mount.length, 1);
  assert.equal(f.painted.at(-1).host, f.mount[0]);
  assert.equal(f.painted.at(-1).record.song, 'Still editing this demo');
  assert.equal(f.painted.at(-1).record.portrait.fixtureColor, 'new-red');
  assert.deepEqual(f.unexpected, []);
});

test('switching away and returning before either resolution waits for the current preview', async () => {
  for (const rejected of [false, true]) {
    const f = await initial();
    await f.click('collection');
    await f.click('demo');
    if (rejected) f.request[0].reject(new Error('Old local decode failed'));
    else f.request[0].resolve({ fixtureColor: 'old-blue' });
    await settle();
    await f.flushPreview();
    assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 0);
    assert.equal(f.mount.length, 0);
    f.request[1].resolve({ fixtureColor: 'new-red' });
    await settle();
    await f.flushPreview();
    assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 1);
    assert.equal(f.painted[0].record.portrait.fixtureColor, 'new-red');
    assert.deepEqual(f.unexpected, []);
  }
});

test('ordinary portrait completion, fallback and built-in preview still render once', async () => {
  for (const kind of ['ready', 'fallback', 'built-in']) {
    const f = fixture({ portrait: kind !== 'built-in' });
    await f.navigate('practice-cards');
    await f.click('demo');
    if (kind === 'ready') f.request[0].resolve({ fixtureColor: 'sample-green' });
    if (kind === 'fallback') f.request[0].reject(new Error('Local decode failed'));
    await settle();
    await f.flushPreview();
    assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 1);
    assert.equal(f.mount.length, 1);
    assert.equal(f.painted.length, 1);
    assert.equal(f.painted[0].record.portrait?.fixtureColor ?? null, kind === 'ready' ? 'sample-green' : null);
    assert.deepEqual(f.reads, ['practice-card:summary', 'practice-card:state']);
    assert.deepEqual(f.unexpected, []);
  }
});

test('the latest failed decode uses built-in art even if the earlier demo succeeds later', async () => {
  const f = await initial();
  await f.click('collection');
  await f.click('demo');
  f.request[1].reject(new Error('Current local decode failed'));
  await settle();
  await f.flushPreview();
  assert.equal(f.painted[0].record.portrait, null);
  f.request[0].resolve({ fixtureColor: 'old-blue' });
  await settle();
  await f.flushPreview();
  assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 1);
  assert.equal(f.mount.length, 1);
  assert.equal(f.painted.length, 1);
  assert.deepEqual(f.unexpected, []);
});

test('already-loaded demo art, edits and Zoom/Back behave as before', async () => {
  const f = await initial();
  f.request[0].resolve({ fixtureColor: 'sample-green' });
  await settle();
  await f.flushPreview();
  const demo = f.body.querySelector('.pc-demo-layout');
  const song = demo.querySelector('input');
  song.value = 'Edited synthetic title';
  song.fire('input');
  await f.flushPreview();
  const zoom = demo.querySelectorAll('button').find(btn => btn.children.includes('zoomInspect'));
  assert.ok(zoom);
  zoom.focus();
  zoom.fire('click');
  await settle();
  assert.equal(f.theatre.hidden, false);
  assert.equal(f.document.activeElement, f.flip);
  assert.equal(f.zooms.length, 1);
  assert.equal(f.zooms[0].portrait.fixtureColor, 'sample-green');
  assert.equal(f.zooms[0].song, 'Edited synthetic title');
  f.back.fire('click');
  await settle();
  await f.flushPreview();
  assert.equal(f.theatre.hidden, true);
  assert.equal(f.request.length, 1);
  assert.equal(f.body.querySelectorAll('.pc-demo-layout').length, 1);
  assert.equal(f.mount.length, 2);
  assert.equal(f.painted.at(-1).record.portrait.fixtureColor, 'sample-green');
  assert.equal(f.painted.at(-1).record.song, 'Edited synthetic title');
  assert.deepEqual(f.unexpected, []);
});
