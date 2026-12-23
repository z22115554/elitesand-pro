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
    configureRenderer(fn) { fn(engine, state); },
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

test('a pending temporary portrait cannot draw or inspect the old OBS-eligible card', async () => {
  const shipped = fs.readFileSync(path.join(__dirname, '../public/vendor/practice-cards/card-engine.js'), 'utf8');
  const part = (a, b) => {
    const i = shipped.indexOf(a), j = shipped.indexOf(b, i);
    assert.ok(i >= 0 && j > i);
    return shipped.slice(i, j);
  };
  async function openDemo() {
    const f = fixture(), decodes = [], opens = [], relay = [];
    f.configureRenderer((engine, state) => {
      state.settings.obs = true;
      const api = vm.runInNewContext(part('function buildPreviewRecord(', 'async function renderThumb(')
        + part('function buildRelayStartPayload(', 'function startInspectRelay(') + ';({buildPreviewRecord, buildRelayStartPayload})', {
        catalogue: engine.getMeta().catalogue, depthValue: 100, theatreCallbacks: {},
        Archive: { normaliseScore: Number, detailsFromTotal: n=>[n,n,n], gradeFor: ()=>({tier:0}),
          EDITIONS: [{id:'test-edition'}], editionById: id=>({id}), makeSpec: x=>x },
      });
      engine.buildPreviewRecord = api.buildPreviewRecord;
      engine.decodePortrait = file => new Promise((resolve, reject) => decodes.push({ file, resolve, reject }));
      engine.openInTheatre = async (record, options) => {
        opens.push({ name: record.portrait?.name, play: options.play });
        if (options.relayObs) relay.push(api.buildRelayStartPayload(record));
      };
    });
    await f.navigate('practice-cards'); await f.click('demo');
    f.request[0].resolve({assetId:'saved-fixture', name:'Saved'}); await settle();
    function controls() {
      const button = label => f.body.querySelectorAll('button').find(b=>b.children.includes(label));
      return { draw:button('simulateDraw'), zoom:button('zoomInspect'), remove:button('removeArt') };
    }
    function pick(name,drop=false) {
      const files = name ? [{name}] : [];
      if (drop) f.body.querySelector('.pc-demo-viewport').fire('drop', {dataTransfer:{files}});
      else { const input=f.body.querySelectorAll('input').find(x=>x.type==='file'); input.files=files; input.fire('change'); }
    }
    return {f, controls, pick, decodes, opens, relay};
  }

  const a=await openDemo(), c=a.controls();
  a.pick('Temporary B');
  // Intentionally call the handlers as well: DOM appearance alone must not authorize a draw.
  c.draw.fire('click'); await settle(); c.zoom.fire('click'); await settle();
  assert.equal(a.relay.length, 0, 'the saved portrait must not produce a relay payload during replacement');
  assert.equal(a.opens.length, 0); assert.equal(a.f.theatre.hidden, true);
  assert.equal(c.draw.disabled, true); assert.equal(c.zoom.disabled, true);
  a.pick(null,true); assert.equal(c.draw.disabled,true);
  a.decodes[0].resolve({name:'Temporary B'}); await settle();
  assert.equal(c.draw.disabled,false); assert.equal(c.zoom.disabled,false);
  assert.equal(a.opens.length,0,'decoding never starts a presentation');
  c.draw.fire('click'); await settle();
  assert.deepEqual(a.opens,[{name:'Temporary B',play:true}]);
  assert.deepEqual(a.relay,[null], 'the shipped relay builder keeps temporary portraits on the control desk');

  const b=await openDemo(), d=b.controls();
  b.pick('Slow'); b.pick('Latest',true);
  b.decodes[0].reject(Error('synthetic first failure')); await settle();
  assert.equal(d.draw.disabled,true,'old completion cannot unlock a newer selection');
  b.decodes[1].reject(Error('synthetic current failure')); await settle();
  assert.equal(d.zoom.disabled,false); assert.equal(b.opens.length,0);
  d.zoom.fire('click'); await settle();
  assert.equal(b.opens[0].play,false); assert.deepEqual(b.relay,[]);
  b.f.back.fire('click'); await settle();
  b.controls().draw.fire('click'); await settle();
  assert.equal(b.relay[0].card.portrait.assetId,'saved-fixture','explicit retry can use the retained saved portrait');

  const fast=await openDemo(), speed=fast.controls();
  fast.pick('Older'); fast.pick('Latest',true);
  fast.decodes[1].resolve({name:'Latest'}); await settle();
  assert.equal(speed.draw.disabled,false,'the latest completed choice does not wait for the older decode');
  speed.draw.fire('click'); await settle();
  assert.equal(fast.opens[0].name,'Latest'); assert.deepEqual(fast.relay,[null]);
  fast.decodes[0].reject(Error('obsolete old request')); await settle();
  assert.equal(fast.opens.length,1,'no deferred request is replayed');

  // A loading portrait and an in-flight inspection have independent owners.
  // Exercise the real button handler/async mount with deferred local rendering, no actual output.
  for (const clear of [false,true]) {
    const z=await openDemo(), keys=z.controls();
    let finish, attempts=0;
    z.f.configureRenderer(engine=>{
      const before=engine.openInTheatre;
      engine.openInTheatre=async (record,options)=>{
        attempts++;
        await new Promise(resolve=>{finish=resolve;});
        return before(record,options);
      };
    });
    keys.zoom.fire('click'); await settle();
    assert.equal(attempts,1); assert.equal(keys.zoom.disabled,true);
    z.pick('Replacement');
    if (clear) keys.remove.fire('click');
    else z.decodes[0].resolve({name:'Replacement'});
    await settle();
    assert.equal(keys.zoom.disabled,true,'settling or removing a portrait cannot release an in-flight zoom');
    assert.equal(keys.draw.disabled,false,'the other idle control has no remaining blocker');
    keys.zoom.fire('click'); await settle();
    assert.equal(attempts,1,'a direct activation cannot replace an already running zoom');
    finish(); await settle(); assert.equal(keys.zoom.disabled,false);
    if (clear) z.decodes[0].reject(Error('removed while zooming'));
    await settle(); assert.equal(z.opens.length,1); assert.deepEqual(z.relay,[]);
  }

  // Reverse order: finishing the ongoing inspection cannot open the controls while the file is pending.
  const z=await openDemo(), paired=z.controls(); let finish;
  z.f.configureRenderer(engine=>{
    const before=engine.openInTheatre;
    engine.openInTheatre=async (...args)=>{await new Promise(resolve=>{finish=resolve;});return before(...args);};
  });
  paired.zoom.fire('click'); await settle(); z.pick('Still decoding');
  finish(); await settle();
  assert.equal(paired.zoom.disabled,true); assert.equal(paired.draw.disabled,true);
  z.decodes[0].resolve({name:'Still decoding'}); await settle();
  assert.equal(paired.zoom.disabled,false); assert.equal(paired.draw.disabled,false); assert.equal(z.opens.length,1);

  const n=await openDemo();
  n.pick('Old page'); await n.f.click('collection'); await n.f.click('demo');
  const newer=n.controls(); assert.equal(!!newer.draw.disabled,false);
  n.pick('Current page',true); n.decodes[0].reject(Error('obsolete page')); await settle();
  assert.equal(newer.draw.disabled,true,'old view must not unlock this view');
  n.decodes[1].resolve({name:'Current page'}); await settle();
  assert.equal(newer.draw.disabled,false); assert.equal(n.opens.length,0);

  const r=await openDemo(), e=r.controls();
  r.pick('Slow draft'); e.remove.fire('click'); await settle();
  assert.equal(e.draw.disabled,false,'explicit removal cancels the pending action lock');
  assert.equal(r.opens.length,0);
  r.pick('After removal',true);
  r.decodes[0].resolve({name:'Removed old file'}); await settle();
  assert.equal(e.draw.disabled,true,'an obsolete decode after remove cannot unlock the next file');
  assert.equal(r.opens.length,0);
  r.decodes[1].resolve({name:'After removal'}); await settle();
  assert.equal(e.draw.disabled,false);
  assert.ok(r.f.reads.every(x=>/:(summary|state)$/.test(x)));
});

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
