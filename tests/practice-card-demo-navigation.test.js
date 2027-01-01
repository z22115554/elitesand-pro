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
function fixture({ portrait = true, withSidebar = false, rejectChange = false, store = null, fetchArtwork = null } = {}) {
  const request = [];
  const tempDecodes = [];
  const mount = [];
  const painted = [];
  const reads = [];
  const zooms = [];
  const unexpected = [];
  const timers = new Map();
  let timerId = 0;
  const edit = arguments[0]?.edit;
  let activeHost = null;
  let activeElement = null;

  class Element {
    constructor(tagName = 'div') {
      this.tagName = tagName.toUpperCase();
      this.disabled = false;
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
            : selector === 'select' ? x.tagName === 'SELECT'
            : selector === 'input' ? x.tagName === 'INPUT'
              : selector === 'button' ? x.tagName === 'BUTTON' : false;
        return [...(found ? [x] : []), ...x.querySelectorAll(selector)];
      });
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    get isConnected() { return this === mainView || Boolean(this.parent?.isConnected); }
    getContext() { return {}; } // Unmarked, synthetic autograph pad.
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
  const roll = theatre.appendChild(new Element('button'));
  const back = theatre.appendChild(new Element('button'));
  const flip = theatre.appendChild(new Element('button'));
  const enabled = new Element('input');
  enabled.type = 'checkbox';
  const tab = Object.fromEntries(['collection', 'catalog', 'demo', 'profiles'].map(page => {
    const b = tabs.appendChild(new Element('button'));
    b.dataset.pcPage = page;
    return [page, b];
  }));
  const profileSelect = withSidebar ? new Element('select') : null;
  const document = {
    events: new Map(),
    get activeElement() { return activeElement; },
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    getElementById: id => ({ 'pc-profile': profileSelect, 'pc-view-body': body, 'pc-view-tabs': tabs, 'pc-enabled': enabled, 'pc-theatre': theatre,
      'pc-theatre-roll': roll, 'pc-theatre-back': back, 'pc-theatre-flip': flip })[id] || null,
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
    decodePortrait(file) {
      return new Promise((resolve, reject) => tempDecodes.push({ file, resolve, reject }));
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
  const state = store ? store.state() : {
    settings: { enabled: true, profileId: portrait ? 'synthetic-profile' : '', singer: 'Synthetic singer' },
    records: [],
    profiles: portrait ? [{ id: 'synthetic-profile', name: 'Synthetic singer', assetId: 'fixture-image' }] : [],
  };
  if (edit) {
    engine.decodePortrait = file => edit.decode(file);
    edit.state = state;
    state.profiles = [{ id: 'a', name: 'A', assetId: 'old-A' }, { id: 'b', name: 'B', assetId: 'old-B' }];
    state.settings.profileId = 'a';
  }
  const windowEvents = new Map();
  const window = {
    PracticeCardEngine: engine,
    I18n: { t: key => key.split('.').pop() },
    AppShared: { showToast: (...args) => unexpected.push(args) },
    addEventListener(type, fn) { windowEvents.set(type, fn); },
  };
  const events = new Map();
  const SocketClient = {
    connected: () => true,
    on(key, fn) { events.set(key, fn); },
    sendWithCallback(event, payload, callback) {
      if (edit && /^practice-card:(save-profile|update)$/.test(event)) {
        edit.calls.push([event, { ...payload }]);
        if (event.endsWith(':update')) state.settings.profileId = payload.profileId;
        const reply = () => callback({ ok: true, data: { id: payload.id || 'new' } });
        if (edit.holdSave && event.endsWith(':save-profile')) edit.finishSave = reply;
        else queueMicrotask(reply);
        return;
      }
      if (withSidebar && event === 'practice-card:update') {
        assert.deepEqual(Object.keys(payload), ['profileId']);
        if (rejectChange) return queueMicrotask(() => callback({ ok: false, error: 'synthetic refused change' }));
        state.settings.profileId = payload.profileId;
        queueMicrotask(() => { callback({ ok: true, data: { ...state.settings } }); events.get('practice-card:changed')?.({ action: 'update' }); });
        return;
      }
      assert.match(event, store ? /^practice-card:(summary|state|prepare)$/ : /^practice-card:(summary|state)$/, 'fixture permits synthetic reads only');
      reads.push(event);
      queueMicrotask(() => callback({ ok: true, data: store && event === 'practice-card:prepare' ? store.get(payload.id) : withSidebar ? structuredClone(state) : state }));
    },
    send(event) { unexpected.push(event); },
  };
  vm.runInNewContext(source, {
    window, document, SocketClient, structuredClone,
    PinAuth: { fetchWithPin: async (url, opts) => edit ? edit.upload(url, opts) : { ok: false } }, // synthetic art lookup only
    ...(store ? {
      PinAuth: { fetchWithPin: fetchArtwork },
      // Only the explicit inspection is under test, not the lazy thumbnail queue.
      IntersectionObserver: class { observe() {} disconnect() {} },
    } : {}),
    Option: class Option extends Element {
      constructor(label, value) { super('option'); this.textContent = label; this.value = value; }
    },
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
  }, { filename: 'app-practice-cards.js' });

  return {
    profileSelect, body, document, tab, request, tempDecodes, mount, painted, reads, unexpected, theatre, back, flip, zooms,
    async navigate(view) {
      document.events.get('view:change')({ detail: { view } });
      await settle();
    },
    poolFixture: { window, state, meta, engine, roll },
    async changeLocale(locale) {
      window.I18n.setLocale(locale, { persist: false, updateQuery: false });
      windowEvents.get('i18n:change')({ detail: { locale } });
      await settle();
    },
    async click(page) {
      tab[page].focus();
      tabs.fire('click', {}, tab[page]);
      await settle();
    },
    engine, state,
    async flushPreview() {
      for (const [id, fn] of timers) { timers.delete(id); fn(); }
      await settle();
    },
    configureRenderer(fn) { fn(engine, state, SocketClient, window); },
    assetReader(id) { return window.PracticeCards.asset(id); },
  };
}

test('built-in series, designs and sample faces follow the panel locale without renaming saved or edited songs', async (t) => {
  const I18n = require('../public/js/i18n');
  const { SERIES } = require('../server/services/practice-cards-data.gen');
  const original = I18n.current();
  t.after(() => I18n.setLocale(original, { persist: false, updateQuery: false }));
  // Read the shipped renderer's metadata and build its actual preview specs.
  // Only canvas painting and loading a saved record are simulated.
  const context = {
    I18n, matchMedia: () => ({ matches: false }), addEventListener() {},
    document: { createElement() { return { getContext() { return { canvas: this }; } }; } },
  };
  context.window = context.self = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/vendor/practice-cards/card-engine.js'), 'utf8'), context);
  const engine = context.PracticeCardEngine;
  const f = fixture({ portrait: false });
  f.poolFixture.window.I18n = I18n;
  f.state.settings.singer = '';
  Object.assign(f.engine, {
    getMeta: engine.getMeta, gradeFor: engine.gradeFor, buildPreviewRecord: engine.buildPreviewRecord,
    detailsFromTotal: engine.detailsFromTotal, totalFromDetails: engine.totalFromDetails,
    async unpackCard(record) { return record; },
    async renderThumb(canvas, record) { canvas.drawn = record.spec; },
  });
  const title = item => item.children[0];
  const text = key => I18n.t('practice.cards.' + key);
  await f.navigate('practice-cards');
  await f.click('catalog');
  for (const locale of I18n.LOCALES) {
    await f.changeLocale(locale);
    const meta = engine.getMeta();
    const families = Array.from(meta.series, x => x.title);
    assert.deepEqual(f.body.querySelectorAll('.pc-series-btn').map(title), [text('allSeries'), ...families]);
    assert.deepEqual(f.body.querySelectorAll('.pc-group-head').map(h => title(h.children[0])), families);
    assert.equal(families.length, 4);
    assert.deepEqual(Array.from(meta.catalogue, d => d.code), SERIES.map(s => s.id));
    const names = f.body.querySelectorAll('.pc-card-song').map(title);
    assert.deepEqual(names, SERIES.map(s => text('design.' + s.id)), locale);
    const faces = f.body.querySelectorAll('.pc-card-media').map(n => n.children[0].drawn);
    assert.deepEqual(faces.map(spec => spec.seriesId), SERIES.map(s => s.id));
    for (const d of meta.catalogue) {
      assert.equal(faces[d.idx].song, text(d.b === 3 ? 'sampleSong' : 'sampleSong.' + d.code));
      assert.equal(faces[d.idx].singer, d.voice || text('sampleVoice.neon'));
      assert.equal(I18n.catalogs['zh-TW']['practice.cards.design.' + d.code], SERIES[d.idx].name);
    }
    if (locale === 'es') {
      assert.deepEqual(families, ['Colección prismática', 'Cántico de cristal', 'Gira de neón', 'Clásicos reeditados']);
      assert.equal(names[0], 'Acuario de medianoche');
      assert.equal(faces[0].song, 'Eco del abismo');
      assert.doesNotMatch([...names, ...faces.flatMap(s => [s.song, s.singer]), ...meta.detailLabels,
        ...meta.grades.flatMap(g => [g.label, g.material]), ...meta.editions.map(e => e.name)].join(' '), /[\u3400-\u9fff]/);
    }
  }
  const saved = engine.buildPreviewRecord({ designIdx: 0, song: '深海回聲', singer: '聲嶼', signature: '簽名', sample: false });
  const frozen = JSON.stringify(saved.spec);
  f.state.records.push({ ...saved, opened: true, grade: saved.spec.grade, score: saved.spec.score });
  await f.changeLocale('zh-TW');
  await f.changeLocale('es');
  assert.equal(JSON.stringify(f.body.querySelector('.pc-card-media').children[0].drawn), frozen);
  assert.equal(JSON.stringify(saved.spec), frozen);
  await f.click('demo');
  await f.flushPreview();
  assert.equal(f.painted.at(-1).record.spec.song, 'Frecuencia nocturna');
  await f.changeLocale('zh-TW');
  await f.flushPreview();
  const [song, singer] = f.body.querySelectorAll('input').filter(n => n.type === 'text');
  assert.equal(song.value, '夜行頻率');
  assert.equal(singer.value, '演唱者');
  song.fire('input');
  singer.fire('input');
  await f.changeLocale('es');
  await f.flushPreview();
  assert.equal(f.painted.at(-1).record.spec.song, '夜行頻率');
  assert.equal(f.painted.at(-1).record.spec.singer, '演唱者');
  assert.deepEqual(f.unexpected, []);
});

async function profileUpload(id = 'b') {
  const uploads = [], decodes = [], calls = [];
  const gate = q => new Promise((resolve, reject) => q.push({ resolve, reject }));
  const edit = { calls, decode: () => gate(decodes), upload: (url, opts) => {
    assert.equal(url, '/api/practice-cards/portrait'); assert.equal(opts.method, 'POST');
    return gate(uploads);
  }};
  const f = fixture({ edit });
  await f.navigate('practice-cards'); await f.click('profiles');
  const select = async value => {
    const s = f.body.querySelectorAll('select').find(n => n.getAttribute('aria-label') === 'selectProfile');
    assert.ok(s); s.value = value; s.fire('change'); await settle();
  };
  await select(id);
  const send = (file = { name: 'replacement.png', type: 'image/png', size: 10 }) => {
    const input = f.body.querySelectorAll('input').find(n => n.type === 'file');
    input.files = file === null ? [] : [file]; input.fire('change');
  };
  const button = key => f.body.querySelectorAll('button').find(b => b.children.includes(key));
  const complete = async assetId => {
    decodes.at(-1).resolve(); await settle();
    uploads.at(-1).resolve({ ok: true, json: async () => ({ assetId }) }); await settle();
  };
  return { ...f, select, send, edit, button, uploads, decodes, calls, complete };
}

test('both portrait save actions wait for decode and upload; save only keeps the live profile', async () => {
  const f = await profileUpload();
  f.send(); const only = f.button('saveOnly'), use = f.button('saveAndUse');
  assert.equal(only.disabled, true); assert.equal(use.disabled, true);
  // Even dispatching directly, bypassing native disabled buttons, must not save stale art.
  only.fire('click'); use.fire('click'); await settle();
  assert.equal(f.calls.length, 0);
  f.decodes[0].resolve(); await settle();
  only.fire('click'); await settle(); assert.equal(f.calls.length, 0);
  f.uploads[0].resolve({ ok: true, json: async () => ({ assetId: 'new-B' }) }); await settle();
  assert.equal(only.disabled, false); only.fire('click'); await settle();
  assert.deepEqual(f.calls.map(([action, p]) => [action, p.id, p.assetId]), [['practice-card:save-profile', 'b', 'new-B']]);
  assert.equal(f.edit.state.settings.profileId, 'a');
});

test('cancelling, failing and retrying a new portrait never activates or saves it early', async () => {
  const f = await profileUpload('');
  f.send(null); assert.equal(f.decodes.length, 0); assert.notEqual(f.button('saveOnly').disabled, true);
  f.send(); f.decodes[0].reject(new Error('synthetic decode failed')); await settle();
  assert.equal(f.uploads.length, 0); assert.equal(f.calls.length, 0);
  assert.equal(f.button('saveOnly').disabled, false);
  f.send(); f.decodes[1].resolve(); await settle(); f.uploads[0].reject(new Error('synthetic connection lost'));
  await settle(); assert.equal(f.button('saveAndUse').disabled, false); assert.equal(f.calls.length, 0);
  f.send(); await f.complete('new-file'); f.button('saveAndUse').fire('click'); await settle();
  assert.deepEqual(f.calls.map(([action, p]) => [action, p.assetId || p.profileId]),
    [['practice-card:save-profile', 'new-file'], ['practice-card:update', 'new']]);
});

test('late portrait upload completion is scoped to its editor and a pending save blocks dropped files', async () => {
  for (const mode of ['before-upload', 'success', 'failure']) {
    const f = await profileUpload(); f.send();
    if (mode !== 'before-upload') { f.decodes[0].resolve(); await settle(); }
    await f.select('a'); const fresh = f.button('saveAndUse');
    if (mode === 'before-upload') { f.decodes[0].resolve(); await settle(); assert.equal(f.uploads.length, 0); }
    else if (mode === 'success') f.uploads[0].resolve({ ok: true, json: async () => ({ assetId: 'late-B' }) });
    else f.uploads[0].reject(new Error('stale B error'));
    await settle(); assert.equal(f.button('saveAndUse'), fresh); assert.deepEqual(f.unexpected, []);
    assert.equal(f.calls.length, 0);
    f.edit.holdSave = true; fresh.fire('click'); await settle();
    f.send(); await settle(); assert.equal(f.decodes.length, 1);
    assert.equal(f.calls[0][1].assetId, 'old-A'); f.edit.finishSave(); await settle();
  }
});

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

test('saved portrait preview uses the selected design crop without changing the stored profile or other designs', async () => {
  const f=fixture(), p=f.state.profiles[0];
  Object.assign(p,{zoom:1,x:0,y:0,overrides:{'sample-4':{zoom:2,x:110,y:-180},'sample-1':{zoom:.9,x:-32,y:5}}});
  const original=JSON.stringify(p);
  // Run the shipped renderer's portrait/crop selection without image or WebGL I/O.
  const shipped=fs.readFileSync(path.join(__dirname,'../public/vendor/practice-cards/card-engine.js'),'utf8');
  function part(a,b){const i=shipped.indexOf(a),j=shipped.indexOf(b,i);assert.ok(i>=0&&j>i);return shipped.slice(i,j);}
  const catalogue=f.engine.getMeta().catalogue;
  const api=vm.runInNewContext(part('async function resolvePortrait(','async function unpackCard(')+
    part('function buildPreviewRecord(','async function renderThumb(')+';({resolvePortrait,buildPreviewRecord})',
    {catalogue,Archive:{normaliseScore:Number,detailsFromTotal:n=>[n],gradeFor:()=>({tier:0}),EDITIONS:[{id:'test-edition'}],
      editionById:id=>({id}),makeSpec:v=>v},cachedImage:async()=>({img:{},transparent:true})});
  f.engine.resolvePortrait=api.resolvePortrait;f.engine.buildPreviewRecord=api.buildPreviewRecord;
  // The synthetic pack callback only records local output; it cannot relay or mint.
  const packs=[];f.engine.openInTheatre=async (record,options)=>packs.push({record,play:options.play});
  const step=async dir=>{f.body.querySelectorAll('.pc-demo-arrow').find(b=>b.getAttribute('aria-label')===dir).fire('click');await f.flushPreview();};
  const zoom=()=>f.body.querySelector('.pc-demo-adjust').querySelector('input');
  const pos=(record)=>[record.portrait.zoom,record.portrait.x,record.portrait.y];
  const painted=()=>pos(f.painted.at(-1).record);
  const action=label=>f.body.querySelectorAll('button').find(b=>b.children.includes(label)).fire('click');
  await f.navigate('practice-cards');await f.click('demo');await f.flushPreview();
  assert.deepEqual(painted(),[2,110,-180]);assert.equal(zoom().value,'200');
  await step('nextDesign');assert.deepEqual(painted(),[1,0,0]);assert.equal(zoom().value,'100');
  zoom().value='130';zoom().fire('input');await f.flushPreview();assert.deepEqual(painted(),[1.3,0,0]);
  await step('nextDesign');await step('nextDesign');assert.deepEqual(painted(),[.9,-32,5]);
  await step('prevDesign');await step('prevDesign');await step('prevDesign');
  assert.deepEqual(painted(),[2,110,-180]);assert.equal(zoom().value,'200');
  zoom().value='150';zoom().fire('input');await f.flushPreview();assert.deepEqual(painted(),[1.5,110,-180]);
  action('zoomInspect');await settle();assert.deepEqual(pos(packs.at(-1).record),[1.5,110,-180]);assert.equal(packs.at(-1).play,false);
  f.back.fire('click');await settle();await f.flushPreview();
  action('resetCrop');await f.flushPreview();assert.deepEqual(painted(),[1,0,0]);
  await step('nextDesign');assert.deepEqual(painted(),[1.3,0,0]);
  action('simulateDraw');await settle();
  const draw=packs.at(-1);assert.equal(draw.play,true);
  const expected=draw.record.design.code==='sample-4'?[1,0,0]:draw.record.design.code==='sample-1'?[.9,-32,5]:[1.3,0,0];
  assert.deepEqual(pos(draw.record),expected);
  assert.equal(JSON.stringify(p),original);assert.ok(f.reads.every(e=>/:(summary|state)$/.test(e)));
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

test('series-period save keeps a newer draft without applying it or reviving a detached form',async()=>{
  const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j)};
  const sourceUI=part('  function makeBtn(', '  function makeGradeBadge(')+part('  function localTimeInput(', '\n  }')+'\n  }\n';
  const editor=part('    const cfg = state.settings;', '    if (!fromPool) root.appendChild(poolPanel);');
  function fixture() {
    const pending=[],messages=[];
    function el(tag,cls,...children){
      const actions={};
      return {tag,children,textContent:'',value:'',className:cls,disabled:false,isConnected:true,
        setAttribute(){},add(){},reportValidity:()=>true,addEventListener:(ev,fn)=>{actions[ev]=fn},
        click(){return this.disabled?undefined:actions.click?.({target:this})}};
    }
    const ctx={state:{settings:{pool:'0',startAt:'',endAt:''}},h:{meta:{series:[{index:0,title:'A'},{index:1,title:'B'}]}},
      t:k=>k,el,document:{createElement:id=>el(id)},Option:class{},version:()=>JSON.stringify(ctx.state.settings),
      notify:(msg,type)=>messages.push([msg?.message??msg,type]),
      rpc:(action,payload)=>new Promise((ok,no)=>{pending.push({action,payload,ok,no})})};
    const api=vm.runInNewContext(sourceUI+'let activePage="profiles",viewActive=true,profileEditor;'+editor+
      ';profileEditor={nodes:[poolPanel]};({poolSel,startInput,endInput,applyPoolBtn,poolStatus,cfg,localTimeInput,'+
      'leave(replaced){poolPanel.isConnected=false;activePage="collection";if(replaced)profileEditor={nodes:[]}}})',ctx);
    return {api,pending,messages};
  }
  const A='2027-01-15T19:00',B='2027-02-16T19:00',C='2027-02-25T19:00';
  for(const edit of ['series-and-dates','one-date','untouched','reverted','normal','detached','replaced','failed']){
    const {api,pending,messages}=fixture(),{poolSel,startInput,endInput,applyPoolBtn,poolStatus,cfg}=api;
    const all=!['one-date','normal','failed'].includes(edit);
    poolSel.value=all?'all':'0';startInput.value=A;endInput.value=C;
    const click=applyPoolBtn.click();assert.equal(applyPoolBtn.disabled,true);assert.equal(pending.length,1);
    const patch={pool:all?'all':'0',startAt:all?'':new Date(A).toISOString(),endAt:all?'':new Date(C).toISOString()};
    assert.equal(pending[0].action,'update');assert.deepEqual(JSON.parse(JSON.stringify(pending[0].payload)),patch);
    if(edit==='series-and-dates'){poolSel.value='1';startInput.value=B;endInput.value=C}
    if(edit==='one-date'||edit==='failed')endInput.value=B;
    if(edit==='reverted'){startInput.value=B;startInput.value=A}
    if(edit==='detached'||edit==='replaced')api.leave(edit==='replaced');
    if(edit==='failed'){
      pending[0].no(Error('synthetic rejection'));await click;
      assert.equal(cfg.endAt,'');assert.equal(endInput.value,B);assert.equal(applyPoolBtn.disabled,false);
      assert.deepEqual(messages,[['synthetic rejection','error']]);
      const retry=applyPoolBtn.click();assert.equal(pending[1].payload.endAt,new Date(B).toISOString());pending[1].ok();await retry;continue;
    }
    pending[0].ok();await click;
    assert.equal(applyPoolBtn.disabled,false);assert.equal(pending.length,1);
    if(edit==='replaced'){assert.equal(cfg.pool,'0');assert.equal(startInput.value,A);continue}
    assert.deepEqual(JSON.parse(JSON.stringify(cfg)),patch);
    if(edit==='detached'){assert.equal(startInput.value,A);assert.equal(endInput.value,C);continue}
    assert.ok(poolStatus.textContent.startsWith(all?'allSeries':'A'));
    const newer=['series-and-dates','one-date'].includes(edit);
    if(newer){
      assert.equal(startInput.value,edit==='one-date'?A:B);
      assert.equal(endInput.value,edit==='one-date'?B:C);
      assert.deepEqual(messages,[['poolSaved art.draft','success']]);
      const retry=applyPoolBtn.click();assert.equal(pending.length,2);assert.equal(pending[1].payload.pool,poolSel.value);
      assert.equal(pending[1].payload.endAt,new Date(endInput.value).toISOString());pending[1].ok();await retry;
    }else{
      assert.equal(startInput.value,all?'':A);assert.equal(endInput.value,all?'':C);
      assert.deepEqual(messages,[['poolSaved','success']]);
    }
  }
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

test('only a still-current album opening can mount or reserve the host stage after navigation', async () => {
  const deferred = () => { let done, fail; const promise = new Promise((resolve, reject) => {
    done = resolve; fail = reject; }); return { promise, done, fail }; };
  for (const scenario of ['late-prepare', 'late-art', 'bad-art', 'same-view', 'declined-navigation', 'return-for-retry', 'external-play', 'already-open']) {
    const f = fixture({ portrait: false }), prep = deferred(), art = deferred();
    const busy = [], starts = [], ledgerWrites = [];
    const card = { id: 'stored-pack', score: 85, grade: 'UR', song: 'Test', opened: false, createdAt: '2026-01-04T00:00:00Z' };
    const prepared = { ...card, spec: { stats: [85, 85, 85], score: 85, grade: 'UR' } };
    let numPrep = 0, numUnpack = 0, app;
    f.configureRenderer((engine, state, transport, window) => {
      state.records = [card]; state.pending = 1; state.settings.obs = true; app = window.PracticeCards;
      const send = transport.sendWithCallback;
      transport.sendWithCallback = (evt, data, ack) => {
        if (evt === 'practice-card:prepare') {
          assert.equal(data.id, card.id); ++numPrep;
          prep.promise.then(() => ack({ ok: true, data: prepared }));
        } else if (evt === 'practice-card:open') ledgerWrites.push(data.id);
        else send(evt, data, ack);
      };
      transport.send = (evt, value) => {
        assert.equal(evt, 'practice-card:host-busy'); busy.push(value);
      };
      engine.unpackCard = async input => { ++numUnpack; await art.promise; return { official: input.id, spec: input.spec }; };
      engine.openInTheatre = async (record, opts) => { starts.push([record.official, opts.play, opts.relayObs]); };
    });
    await f.navigate('practice-cards');
    const open = () => f.body.querySelectorAll('button').find(btn => btn.children.includes('openManual')).fire('click');
    if (scenario === 'external-play') app.show({ page: 'play', id: card.id });
    else open();
    await settle();
    assert.equal(numPrep, 1); assert.deepEqual(busy, [true]);
    if (scenario !== 'late-prepare') { prep.done(); await settle(); assert.equal(numUnpack, 1); }
    if (scenario === 'already-open') { art.done(); await settle(); assert.equal(f.theatre.hidden, false); }
    if (scenario === 'same-view') await f.navigate('practice-cards');
    else if (scenario === 'declined-navigation') { /* No confirmed view:change is dispatched. */ }
    else if (scenario === 'bad-art') await f.click('collection');
    else await f.navigate('live-stage');
    if (['late-prepare', 'late-art', 'bad-art', 'return-for-retry'].includes(scenario)) assert.deepEqual(busy, [true, false]);
    if (scenario === 'late-prepare') prep.done();
    if (scenario === 'bad-art') art.fail(Error('obsolete fixture')); else art.done();
    await settle();
    if (['late-prepare', 'late-art', 'bad-art', 'return-for-retry'].includes(scenario)) {
      assert.equal(f.theatre.hidden, true); assert.deepEqual(starts, []);
      if (scenario === 'late-prepare') assert.equal(numUnpack, 0);
      if (scenario === 'return-for-retry') {
        await f.navigate('practice-cards'); open(); await settle();
        assert.deepEqual(starts, [[card.id, true, true]]); assert.deepEqual(busy, [true, false, true]);
      }
    } else {
      assert.equal(f.theatre.hidden, false); assert.deepEqual(starts, [[card.id, true, true]]);
      assert.deepEqual(busy, [true]);
    }
    assert.deepEqual(ledgerWrites, []); assert.equal(card.opened, false); assert.deepEqual(f.unexpected, []);
  }
});

test('a missing autograph can be retried or explicitly detached without losing its original link on read failure',async()=>{
  const start=source.indexOf('  function autographPad('),end=source.indexOf('  function renderProfilesPage(',start);
  const build=source.slice(start,end)+'\n;autographPad';
  function open(id='saved-signature.png'){
    const nodes=[],requests=[],uploads=[],drawn=[],notices=[];let previews=0,closed=0;
    function el(tag,cls,...children){
      const node={tag,cls,children,dataset:{},attrs:{},isConnected:true,
        append(...more){this.children.push(...more)},setAttribute(k,v){this.attrs[k]=String(v)},
        getBoundingClientRect(){return {left:0,top:0,width:600,height:180}},setPointerCapture(){},
        getContext(){return {drawImage(b){drawn.push(b.src)},clearRect(){},getImageData(){return {}},putImageData(){},beginPath(){},arc(){},fill(){}}},
        toBlob(cb){cb({fixture:true})}};
      nodes.push(node);return node;
    }
    const makeBtn=(label,fn)=>Object.assign(el('button','',label),{onclick:fn});
    const ctx={el,makeBtn,t:k=>k,notify:e=>notices.push(e.message),
      asset:key=>new Promise((ok,fail)=>requests.push({key,ok,fail})),
      createImageBitmap:async blob=>{if(blob.bad)throw Error('fixture decode');return {src:blob.src,close(){closed++}}},
      upload:async blob=>{uploads.push(blob);return {assetId:'new-signature.png'}}};
    const pad=vm.runInNewContext(build,ctx)(id,()=>previews++);
    const canvas=nodes.find(n=>n.tag==='canvas');
    return {pad,canvas,requests,uploads,drawn,notices,closed:()=>closed,previews:()=>previews,
      button:key=>nodes.find(n=>n.tag==='button'&&n.children[0]===key),
      stroke(){canvas.onpointerdown({button:0,pointerId:1,clientX:8,clientY:5});canvas.onpointerup({pointerId:1})}};
  }
  const g=open();assert.equal(g.requests.length,1);
  g.requests[0].fail(Error('fixture missing'));await settle();
  assert.equal(g.canvas.attrs['aria-disabled'],'true');assert.equal(await g.pad.save(),'saved-signature.png');
  assert.equal(g.pad.image(),null);assert.equal(g.uploads.length,0);
  assert.ok(g.button('inkStartBlank'),'offer an explicit path back to an editable signature');
  assert.equal(g.pad.panel.open,true);g.stroke();assert.equal(await g.pad.save(),'saved-signature.png');
  const retry=g.button('retry').onclick();g.requests[1].ok({src:'restored'});await retry;
  assert.deepEqual(g.drawn,['restored']);assert.equal(g.closed(),1);assert.equal(g.pad.image(),g.canvas);
  assert.equal(await g.pad.save(),'saved-signature.png');assert.equal(g.uploads.length,0);

  for(const lateFails of [false,true]){
    const f=open();f.requests[0].ok({bad:true});await settle();
    assert.equal(await f.pad.save(),'saved-signature.png');
    const pending=f.button('retry').onclick();
    f.button('inkStartBlank').onclick();
    assert.equal(f.canvas.attrs['aria-disabled'],'false');assert.equal(await f.pad.save(),null);assert.equal(f.uploads.length,0);
    f.stroke();assert.equal(f.pad.image(),f.canvas);assert.equal(f.uploads.length,0);
    const n=f.notices.length;
    if(lateFails)f.requests[1].fail(Error('old'));else f.requests[1].ok({src:'old-bitmap'});
    await pending;assert.deepEqual(f.drawn,[]);assert.equal(f.closed(),lateFails?0:1);assert.equal(f.notices.length,n);
    assert.equal(await f.pad.save(),'new-signature.png');assert.equal(f.uploads.length,1);
    f.button('undoStroke').onclick();assert.equal(f.pad.image(),null);assert.equal(await f.pad.save(),null);
  }
  const clean=open('');assert.equal(clean.requests.length,0);assert.equal(clean.button('inkStartBlank'),undefined);
  clean.stroke();clean.button('undoStroke').onclick();assert.equal(await clean.pad.save(),null);
  const normal=open();normal.requests[0].ok({src:'valid'});await settle();assert.equal(normal.pad.image(),normal.canvas);
  assert.equal(normal.button('inkStartBlank'),undefined);normal.button('clearInk').onclick();assert.equal(await normal.pad.save(),null);
  normal.button('undoStroke').onclick();assert.equal(await normal.pad.save(),'saved-signature.png');
  const {catalogs,LOCALES}=require('../public/js/i18n');
  for(const locale of LOCALES)for(const k of ['inkReadFailed','inkStartBlank','retry'])assert.ok(catalogs[locale]['practice.cards.'+k]);
});

function canvasEngine(I18n) {
  // Execute the shipped engine. The 2D backend records draw calls and dimensions,
  // not real pixel data, GPU allocations or operating-system memory.
  const shipped = fs.readFileSync(path.join(__dirname, '../public/vendor/practice-cards/card-engine.js'), 'utf8');
  const printed = [];
  let onFrame, time = 0;
  class Node {
    width = 300; height = 150; children = []; dataset = {};
    style = { setProperty() {}, removeProperty() {} };
    classList = { toggle() {}, add() {}, remove() {} };
    addEventListener() {} removeEventListener() {}
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    appendChild(child) { this.append(child); return child; }
    getBoundingClientRect() { return { x: 0, y: 0, width: 320, height: 448 }; }
    getContext(type) {
      if (type !== '2d') return null;
      const gradient = () => ({ addColorStop() {} });
      return this.context ||= new Proxy({
        canvas: this, draws: 0, clears: 0, drawImage(input) { this.draws++; this.lastDraw = input; },
        clearRect() { this.clears++; }, setTransform(...coords) { this.transformArgs = coords; },
        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        measureText: s => ({ width: String(s).length * 9 }),
        fillText: value => printed.push(String(value)),
        createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient,
        createPattern: () => ({ setTransform() {} }),
      }, { get: (target, key) => key in target ? target[key] : () => {} });
    }
  }
  const create = () => new Node();
  const document = { createElement: create, createElementNS: create, documentElement: create(), body: create(),
    fonts: { load: async () => [], ready: Promise.resolve() }, addEventListener() {}, removeEventListener() {} };
  const context = { I18n, document, Blob, URL, performance: { now: () => time }, crypto, devicePixelRatio: 1,
    innerWidth: 1920, innerHeight: 1080, navigator: { userAgent: 'test' }, setTimeout, clearTimeout,
    requestAnimationFrame(cb) { onFrame = cb; return 1; }, cancelAnimationFrame() {},
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }),
    console: { log() {}, error() {}, warn() {} }, Path2D: class {}, DOMMatrix: class {},
    Image: class {
      width = 16; height = 16; naturalWidth = 16; naturalHeight = 16;
      set src(value) { if (this.onload) queueMicrotask(() => this.onload()); }
      async decode() {}
    },
  };
  context.window = context.self = context;
  vm.runInNewContext(shipped, context, { filename: 'card-engine.js' });
  return { context, engine: context.PracticeCardEngine, create, printed, frame: () => onFrame(time += 45) };
}

test('shipped card canvases print localized labels and issuer achievements while preserving signed and custom fields', async t => {
  const I18n = require('../public/js/i18n');
  const original = I18n.current();
  t.after(() => I18n.setLocale(original, { persist: false, updateQuery: false }));
  const { engine, context, create, printed } = canvasEngine(I18n);
  const text = (key, vars) => I18n.t('practice.cards.' + key, vars);
  const sample = engine.buildPreviewRecord({ designIdx: 9, score: 97 });
  const issued = engine.buildPreviewRecord({
    designIdx: 0, sample: false, song: '深海回聲', singer: '聲嶼', signature: '演唱完成',
    achievements: ['', '首次演唱此曲'],
  });
  const spec = issued.spec;
  Object.assign(spec, { source: 'practice', badges: ['vibrato', 'longtone', 'slide'], maxCombo: 17, mintId: '0123456789ab' });
  spec.achievements[0] = '首次入藏「' + I18n.catalogs['zh-TW']['practice.cards.design.' + spec.seriesId] + '」';
  const frozen = JSON.stringify(spec);
  for (const locale of I18n.LOCALES) {
    I18n.setLocale(locale, { persist: false, updateQuery: false });
    printed.length = 0;
    await engine.renderThumb(create(), issued, true);
    const design = text('design.' + spec.seriesId);
    for (const label of [spec.song, spec.signature, text('print.score'), text('print.achievements'),
      text('print.firstDesign', { design }), text('print.firstSong'), text('print.summary'), text('print.hint.2'),
      text('print.rate.1'), text('print.badge.vibrato'), text('print.performance'), text('print.local')]) {
      assert.ok(printed.includes(label), locale + ' missing ' + label);
    }
    assert.ok(printed.some(s => s.includes(text('print.maxCombo', { count: 17 }))));
    assert.ok(printed.some(s => s.includes('0123456789AB')));
    assert.ok(printed.some(s => s.includes(spec.singer)));
    assert.equal(JSON.stringify(spec), frozen);
    printed.length = 0;
    await engine.renderThumb(create(), sample, true);
    assert.ok(printed.includes(text('print.sampleSerial')));
    assert.ok(printed.includes(text('detail.0')));
    assert.ok(printed.includes(text('print.noAchievement')));
    assert.ok(printed.includes(text('print.sampleShort')));
    printed.length = 0;
    await engine.renderThumb(create(), sample);
    assert.ok(printed.includes(text('print.sampleShort')));
    printed.length = 0;
    await context.Archive.composeBack({ ...spec, source: 'external', detailLabels: ['音準', 'Mi nota', 'A'],
      achievements: ['首次演唱此曲', 'Custom'] }, {}, 0.1);
    for (const label of ['音準', 'Mi nota', '首次演唱此曲', 'Custom']) assert.ok(printed.includes(label));
  }
});

test('closing the host theatre releases its full-size effects canvases; reopening rebuilds both at the current scale', async () => {
  const { context, create, frame, engine } = canvasEngine();
  const refs = Object.fromEntries(['root', 'stage', 'envCanvas', 'sparkCanvas', 'mount', 'stamp', 'case'].map(key => [key, create()]));
  const buffers = [refs.envCanvas, refs.sparkCanvas];
  const sizes = () => buffers.map(canvas => [canvas.width, canvas.height]);
  const record = engine.buildPreviewRecord({ designIdx: 9, score: 72 });
  for (const [w, h, scale] of [[1920, 1080, 1], [1920, 1080, 1], [960, 540, 1.5]]) {
    context.devicePixelRatio = scale;
    refs.root.getBoundingClientRect = () => ({ width: w, height: h, x: 0, y: 0 });
    engine.mountTheatre(refs);
    await engine.openInTheatre(record, { play: false });
    frame();
    assert.deepEqual(sizes(), [[w * scale, h * scale], [w * scale, h * scale]]);
    for (const canvas of buffers) assert.deepEqual(Array.from(canvas.context.transformArgs), [scale, 0, 0, scale, 0, 0]);
    const background = refs.envCanvas.context.lastDraw;
    assert.deepEqual([background.width, background.height], [w * scale, h * scale], 'current backdrop was rebuilt and painted');
    const initialClears = refs.sparkCanvas.context.clears;
    await engine.openInTheatre(record, { play: true, auto: true });
    frame();
    assert.ok(refs.sparkCanvas.context.clears > initialClears, 'the new pack paints its particle layer');
    const drawn = refs.envCanvas.context.draws;
    engine.unmountTheatre();
    engine.unmountTheatre();
    frame(); // An already queued frame cannot bring back the retired canvases.
    assert.deepEqual(sizes(), [[0, 0], [0, 0]]);
    assert.equal(refs.envCanvas.context.draws, drawn);
  }
  // The OBS source has its own spark canvas, managed by its iframe and not the host.
  const obsSpark = create();
  engine.mountTheatre({ ...refs, envCanvas: null, sparkCanvas: obsSpark }, { isObs: true });
  engine.unmountTheatre();
  assert.deepEqual([obsSpark.width, obsSpark.height], [300, 150]);
});

async function localDemo() {
  const f = fixture({ portrait: false });
  await f.navigate('practice-cards');
  await f.click('demo');
  await f.flushPreview();
  assert.deepEqual(f.request, []);
  return f;
}

function chooseTempArt(f, ...files) {
  const input = f.body.querySelectorAll('input').find(item => item.type === 'file');
  assert.ok(input);
  input.files = files;
  input.value = files[0]?.name || '';
  input.fire('change');
  assert.equal(input.value, '');
}

function dropTempArt(f, ...files) {
  f.body.querySelector('.pc-demo-viewport').fire('drop', { dataTransfer: { files } });
}

function removeTempArt(f) {
  const box = f.body.querySelector('.pc-demo-adjust');
  assert.equal(box.hidden, false);
  const remove = box.querySelectorAll('button').find(item => item.children.includes('removeArt'));
  assert.ok(remove);
  remove.fire('click');
}

function zoomTempArt(f, value) {
  const slider = f.body.querySelector('.pc-demo-adjust').querySelector('input');
  slider.value = String(value);
  slider.fire('input');
}

function artwork(f) { return f.painted.at(-1).record.portrait; }

async function settleTemp(f) { await settle(); await f.flushPreview(); }

const artFile = (name) => ({ name });

test('a later Demo drop is not replaced by an older file choice after editing the crop', async () => {
  const f = await localDemo();
  chooseTempArt(f, artFile('Old synthetic A'));
  dropTempArt(f, artFile('New synthetic B'));
  assert.deepEqual(f.tempDecodes.map(x => x.file.name), ['Old synthetic A', 'New synthetic B']);
  f.tempDecodes[1].resolve({ name: 'New synthetic B', zoom: 1 });
  await settleTemp(f);
  zoomTempArt(f, 140);
  await f.flushPreview();
  const actual = f.body.querySelector('.pc-demo-adjust');
  const lastPaint = f.painted.length;
  assert.equal(artwork(f).zoom, 1.4);
  f.tempDecodes[0].resolve({ name: 'Old synthetic A', zoom: 1 });
  await settleTemp(f);
  assert.equal(actual.querySelector('input').value, '140');
  assert.equal(actual.children[0].children[0].textContent, 'New synthetic B');
  assert.equal(artwork(f).name, 'New synthetic B');
  assert.equal(artwork(f).zoom, 1.4);
  assert.equal(f.painted.length, lastPaint);
  assert.deepEqual(f.unexpected, []);
});

for (const failed of [false, true]) {
  test('Demo removal rejects obsolete ' + (failed ? 'failure notices' : 'art completion'), async () => {
    const f = await localDemo();
    chooseTempArt(f, artFile('Displayed'));
    f.tempDecodes[0].resolve({ name: 'Displayed' });
    await settleTemp(f);
    dropTempArt(f, artFile('Pending'));
    removeTempArt(f);
    await f.flushPreview();
    assert.equal(artwork(f), null);
    if (failed) f.tempDecodes[1].reject(new Error('obsolete image error'));
    else f.tempDecodes[1].resolve({ name: 'Pending' });
    await settleTemp(f);
    assert.equal(f.body.querySelector('.pc-demo-adjust').hidden, true);
    assert.equal(artwork(f), null);
    assert.deepEqual(f.unexpected, []);
    chooseTempArt(f, artFile('Explicit replacement'));
    f.tempDecodes[2].resolve({ name: 'Explicit replacement' });
    await settleTemp(f);
    assert.equal(artwork(f).name, 'Explicit replacement');
  });
}

test('a failing latest Demo choice retains the displayed art, without reviving a superseded choice', async () => {
  const f = await localDemo();
  chooseTempArt(f, artFile('Displayed'));
  f.tempDecodes[0].resolve({ name: 'Displayed' });
  await settleTemp(f);
  zoomTempArt(f, 125);
  await f.flushPreview();
  dropTempArt(f, artFile('Obsolete'));
  chooseTempArt(f, artFile('Unreadable'));
  f.tempDecodes[2].reject(new Error('current image error'));
  await settleTemp(f);
  f.tempDecodes[1].resolve({ name: 'Obsolete' });
  await settleTemp(f);
  assert.equal(artwork(f).name, 'Displayed');
  assert.equal(artwork(f).zoom, 1.25);
  assert.deepEqual(f.unexpected, [['current image error', 'error']]);
});

test('an older Demo failure does not warn after a newer file choice', async () => {
  const f = await localDemo();
  dropTempArt(f, artFile('Unreadable obsolete'));
  chooseTempArt(f, artFile('Current choice'));
  f.tempDecodes[0].reject(new Error('old image error'));
  f.tempDecodes[1].resolve({ name: 'Current choice' });
  await settleTemp(f);
  assert.equal(artwork(f).name, 'Current choice');
  assert.deepEqual(f.unexpected, []);
});

test('a Demo file awaiting decode cannot replace the latest art after leaving and reopening Demo', async () => {
  const f = await localDemo();
  chooseTempArt(f, artFile('Previous form'));
  await f.click('collection');
  await f.click('demo');
  chooseTempArt(f, artFile('Current form'));
  f.tempDecodes[1].resolve({ name: 'Current form', zoom: 1 });
  await settleTemp(f);
  f.tempDecodes[0].resolve({ name: 'Previous form', zoom: 1 });
  await settleTemp(f);
  // A later genuine render reads the shared Demo state, not the now-detached old DOM.
  const title = f.body.querySelector('.pc-demo-layout').querySelector('input');
  title.value = 'Current user text';
  title.fire('input');
  await f.flushPreview();
  assert.equal(artwork(f).name, 'Current form');
  assert.equal(f.painted.at(-1).record.song, 'Current user text');
  assert.deepEqual(f.unexpected, []);
});

test('empty Demo file picker and drop leave an earlier explicit choice intact', async () => {
  const f = await localDemo();
  chooseTempArt(f, artFile('Accepted'));
  chooseTempArt(f);
  dropTempArt(f);
  assert.equal(f.tempDecodes.length, 1);
  f.tempDecodes[0].resolve({ name: 'Accepted' });
  await settleTemp(f);
  assert.equal(artwork(f).name, 'Accepted');
  assert.deepEqual(f.unexpected, []);
});

async function poolTheatre(obs=true, pin) {
  const f=fixture();
  const {window,state,meta,engine,roll}=f.poolFixture;
  const requests=[], presentations=[];
  meta.grades=[{id:'N',min:0},{id:'LR',min:98}];
  state.settings.obs=obs;
  state.settings.artPool={id:'fixture',name:'Pool',revision:1,entries:[
    {profileId:'synthetic-profile',weight:1,minGrade:'N',series:'all',hidden:false,limit:0}
  ]};
  f.document.dispatchEvent=()=>{};
  window.removeEventListener=()=>{};
  const Element=f.body.constructor;
  Element.prototype.before=function(){};
  const source=fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8');
  vm.runInNewContext(source,{window,document:f.document,CustomEvent:class{},structuredClone,PinAuth:pin,
    clearTimeout(){},setTimeout(){return 1;} // inventory expiry is not under test
  });
  engine.buildPreviewRecord=input=>({spec:{sample:input.sample},portrait:input.portrait});
  engine.resolvePortrait=()=>new Promise((resolve,reject)=>requests.push({resolve,reject}));
  engine.openInTheatre=async(record,options)=>presentations.push([record.portrait,options.play,options.relayObs]);
  const page=()=>window.PracticeCards.show({page:'artpool'});
  await f.navigate('practice-cards');await page();await settle();
  const group=()=>f.body.querySelector('.pc-art-editor');
  const draw=()=>{const b=group().querySelectorAll('button').find(n=>n.children.includes('try'));assert.ok(b);b.fire('click');};
  return {f,window,requests,presentations,group,draw,roll,page};
}

test('a pending pool trial cannot reopen the reveal after leaving, starting a performance, or closing it',async()=>{
  for (const action of ['leave','return','play','close','exchangeTab','reject']) {
    const x=await poolTheatre();const original=x.group();x.draw();assert.equal(x.requests.length,1);
    if (action==='leave'||action==='return'||action==='reject') {
      await x.f.navigate('practice');assert.equal(original.isConnected,true); // nav hides, not removes
      if (action==='return') {await x.f.navigate('practice-cards');await settle();}
    } else if(action==='exchangeTab') await x.f.click('collection');
    else if(action==='play') x.window.PracticeCards.playbackStarted();
    else x.window.PracticeCards.close();
    if(action==='reject')x.requests[0].reject(Error('old portrait'));else x.requests[0].resolve('A');
    await settle();
    assert.deepEqual(x.presentations,[],action);
    assert.equal(x.f.theatre.hidden,true,action);
    assert.deepEqual(x.f.unexpected,[],action); // neither host-busy nor a stale error
  }
});

test('a current trial and explicit reroll work, but a superseded reroll cannot replace the newest sample',async()=>{
  for(const order of [[1,2],[2,1]]) {
    const x=await poolTheatre();x.draw();x.requests[0].resolve('original');await settle();
    assert.deepEqual(x.presentations,[['original',true,true]]);
    x.roll.fire('click');x.roll.fire('click');assert.equal(x.requests.length,3);
    for(const i of order) {x.requests[i].resolve(i===1?'old':'latest');await settle();}
    assert.deepEqual(x.presentations,[['original',true,true],['latest',true,true]]);
    assert.equal(x.f.theatre.hidden,false);
    assert.deepEqual(x.f.unexpected,['practice-card:host-busy']);
  }
});

test('a current pool trial failure remains actionable and an explicit retry honors OBS off',async()=>{
  const x=await poolTheatre(false);x.draw();x.requests[0].reject(Error('current portrait'));
  await settle();
  assert.deepEqual(x.presentations,[]);
  assert.deepEqual(x.f.unexpected,[['current portrait','error']]);
  x.draw();x.requests[1].resolve('retry');await settle();
  assert.deepEqual(x.presentations,[['retry',true,false]]);
});

async function stockedTrial() {
  const status=[];
  const ok=data=>({ok:true,json:async()=>data});
  const bound=()=>ok({bound:true,login:'fixture-owner'});
  const x=await poolTheatre(true,{fetchWithPin:async(path)=>{
    if(path==='/api/practice-cards/drop/status')
      return new Promise((resolve,reject)=>status.push({resolve,reject}));
    assert.equal(path,'/api/practice-cards/drop/inventory');
    return ok({pool:'fixture',at:Date.now(),stock:[{profileId:'synthetic-profile',issued:0}]});
  }});
  const query=()=>x.f.body.querySelectorAll('button').find(b=>b.children.includes('inventory')).fire('click');
  query();assert.equal(status.length,1);status[0].resolve(bound());await settle();
  const trial=x.group().querySelector('.pc-art-trial');
  assert.equal(trial.inert,false);
  return {...x,status,bound,trial,query};
}

test('pool stock trial: only current status errors notify; checking stock still fails closed',async()=>{
  for(const action of ['current','leave','play']) {
    for(const fail of [false,true]) {
      const x=await stockedTrial();
      x.draw();assert.equal(x.status.length,2);
      if(action==='leave')await x.f.navigate('practice');
      if(action==='play')x.window.PracticeCards.playbackStarted();
      if(fail)x.status[1].reject(Error('fixture status unavailable'));
      else x.status[1].resolve(x.bound());
      await settle();
      assert.equal(x.trial.inert,fail); // the existing inventory validation still owns stock
      assert.deepEqual(x.f.unexpected,fail&&action==='current'?[['fixture status unavailable','error']]:[]);
      assert.equal(x.requests.length,!fail&&action==='current'?1:0);
      assert.deepEqual(x.presentations,[]);
      if(action!=='current')continue;
      if(fail) {
        // Explicit recheck and trial are required after the failure.
        x.query();x.status[2].resolve(x.bound());await settle();
        assert.equal(x.trial.inert,false);assert.equal(x.requests.length,0);
        x.draw();x.status[3].resolve(x.bound());await settle();
      }
      x.requests[0].resolve('current');await settle();
      assert.deepEqual(x.presentations,[['current',true,true]]);
    }
  }
});

test('a superseded reroll cannot notify or present from an old inventory check',async()=>{
  for(const fail of [false,true]) {
    const x=await stockedTrial();
    x.draw();x.status[1].resolve(x.bound());await settle();
    x.requests[0].resolve('first');await settle();
    x.roll.fire('click');x.roll.fire('click');assert.equal(x.status.length,4);
    x.status[3].resolve(x.bound());await settle();
    x.requests[1].resolve('new');await settle();
    if(fail)x.status[2].reject(Error('old reroll status'));else x.status[2].resolve(x.bound());
    await settle();
    assert.equal(x.trial.inert,fail);
    assert.equal(x.requests.length,2);
    assert.deepEqual(x.presentations,[['first',true,true],['new',true,true]]);
    assert.deepEqual(x.f.unexpected,['practice-card:host-busy']);
  }
});

test('an old failed status may still invalidate shared stock before the latest reroll can use it',async()=>{
  const x=await stockedTrial();
  x.draw();x.status[1].resolve(x.bound());await settle();
  x.requests[0].resolve('first');await settle();
  x.roll.fire('click');x.roll.fire('click');
  x.status[2].reject(Error('old status'));await settle();
  x.status[3].resolve(x.bound());await settle();
  assert.equal(x.trial.inert,true);
  assert.equal(x.requests.length,1);
  assert.deepEqual(x.presentations,[['first',true,true]]);
  assert.deepEqual(x.f.unexpected,['practice-card:host-busy']);
});

test('switching the sidebar to the built-in portrait retires the saved test-draw portrait on return', async () => {
  const f = fixture({ withSidebar: true });
  await f.navigate('practice-cards');
  await f.click('demo');
  f.request[0].resolve({ assetId: 'fixture-image' });
  await settle(); await f.flushPreview();
  assert.equal(f.painted.at(-1).record.portrait.assetId, 'fixture-image');
  await f.navigate('practice');
  f.profileSelect.value = '';
  f.profileSelect.fire('change');
  await settle();
  assert.equal(f.profileSelect.value, '');
  await f.navigate('practice-cards');
  await f.flushPreview();
  assert.equal(f.painted.at(-1).record.portrait, null);
  const zoom = f.body.querySelectorAll('button').find(btn => btn.children.includes('zoomInspect'));
  zoom.fire('click'); await settle();
  assert.equal(f.zooms[0].portrait, null);
  assert.deepEqual(f.unexpected, []);
});

test('re-entered test draw follows the confirmed profile, not a refused choice or an explicit desk-only upload', async () => {
  for (const scenario of ['switched', 'refused', 'temporary']) {
    const f = fixture({ withSidebar: true, rejectChange: scenario === 'refused' });
    f.configureRenderer((engine, state) => {
      state.profiles.push({ id: 'other-profile', name: 'same stage name', assetId: 'other-image' });
      state.settings.obs = true;
      engine.decodePortrait = async file => ({ name: file.name, x: 0 });
    });
    await f.navigate('practice-cards'); await f.click('demo');
    f.request[0].resolve({ assetId: 'fixture-image', x: 17 }); await settle(); await f.flushPreview();
    if (scenario === 'temporary') {
      const input = f.body.querySelectorAll('input').find(x => x.type === 'file');
      input.files = [{ name: 'Local stage art' }]; input.fire('change'); await settle();
      const adjust = f.body.querySelector('.pc-demo-adjust').querySelectorAll('input')[1];
      adjust.value = '31'; adjust.fire('input');
    }
    await f.navigate('practice');
    f.profileSelect.value = 'other-profile';
    f.profileSelect.fire('change'); await settle();
    assert.equal(f.profileSelect.value, scenario === 'refused' ? 'synthetic-profile' : 'other-profile');
    await f.navigate('practice-cards');
    if (scenario === 'switched') {
      assert.equal(f.request.length, 2, 'must request the newly equipped saved art');
      f.request[1].resolve({ assetId: 'other-image', x: 5 }); await settle();
    } else assert.equal(f.request.length, 1);
    await f.flushPreview();
    const art = f.painted.at(-1).record.portrait;
    if (scenario === 'temporary') {
      assert.equal(art.name, 'Local stage art'); assert.equal(art.x, 31); assert.equal(art.assetId, undefined);
    } else assert.equal(art.assetId, scenario === 'refused' ? 'fixture-image' : 'other-image');
    assert.equal(f.theatre.hidden, true);
    assert.equal(f.zooms.length, 0);
    assert.equal(f.unexpected.some(x => typeof x === 'string' && x === 'practice-card:relay'), false);
  }
});

// A genuine metadata-only restore from an already-open local card. No draw,
// open/issue RPC, remote request or browser/device is involved: the production
// portrait response handler reads only temporary fixture files.
function savedCardArtFixture(t, { json = false, missing = 'both', responseStatus = 0, responseError = false, decodeError = false, builtin = false, deferRead = false } = {}) {
  const { createHash } = require('node:crypto');
  const { createPracticeCards } = require('../server/services/practice-cards');
  const rules = require('../server/services/practice-cards-data.gen');
  const dirname = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'saved-card-art-'));
  const oldDir = path.join(dirname, 'old'), newDir = path.join(dirname, 'new');
  fs.mkdirSync(path.join(oldDir,'portraits'),{recursive:true});
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6jyFcAAAAASUVORK5CYII=', 'base64');
  const ink = Buffer.concat([png, Buffer.from('fixture ink')]);
  const idOf = bytes => createHash('sha256').update(bytes).digest('hex') + '.png';
  const artId = idOf(png), inkId = idOf(ink);
  fs.writeFileSync(path.join(oldDir,'portraits',artId),png);
  fs.writeFileSync(path.join(oldDir,'portraits',inkId),ink);
  const id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const spec = rules.makeSpec({source:'practice',sample:false,song:'Existing local card',singer:'Fixture',key:'0',score:98,
    stats:[98,98,98],createdAt:'2026-12-01T00:00:00Z',seriesId:rules.SERIES[0].id,editionId:'ST',mintId:id});
  const original = { id,eventId:'already-saved-local-event',opened:true,song:spec.song,grade:spec.grade,score:spec.score,
    createdAt:spec.createdAt,scoreMode:'strict',spec,portrait:builtin?null:{assetId:artId,autographId:inkId,zoom:1,x:0,y:0} };
  fs.writeFileSync(path.join(oldDir,'collection.json'),JSON.stringify({v:1,records:[original]}));
  const old = createPracticeCards({dir:oldDir,sqlite:null});
  const full = old.vault.pack(true), recordsOnly = old.vault.pack(false);
  old.close();
  const store = createPracticeCards({dir:newDir,...(json?{sqlite:null}:{})});
  t.after(()=> { store.close(); fs.rmSync(dirname,{recursive:true,force:true}); });
  assert.equal(store.vault.unpack(recordsOnly,true).missing,builtin?0:2);
  if (!builtin && ['ink','none'].includes(missing)) {
    assert.equal(store.putAsset(png,'image/png').assetId,artId);
    if (missing === 'none') assert.equal(store.putAsset(ink,'image/png').assetId,inkId);
  }
  assert.deepEqual(store.get(id),original);
  const statuses = [], requests = [], route = fs.readFileSync(path.join(__dirname,'../server/routes/practice-cards.js'),'utf8');
  let releaseReads;
  const gate = deferRead ? new Promise(resolve => { releaseReads = resolve; }) : null;
  function part(source, begin, end) {
    const i=source.indexOf(begin), j=source.indexOf(end,i);
    assert.ok(i>=0 && j>i); return source.slice(i,j);
  }
  const sendPortrait = vm.runInNewContext(
    part(route,'const assetPattern =','const active =')+
    part(route,'  function sendPortrait(','  app.get(\'/practice-cards/portrait/')+'\nsendPortrait;',
    {store:()=>store},
  );
  const fetchArtwork = async url => {
    assert.match(url,/^\/api\/practice-cards\/portrait\/[a-f0-9]{64}\.png$/);
    requests.push(url);
    if (gate) await gate;
    if (responseError) throw new Error('synthetic local reader unavailable');
    let response;
    const respond = (status, bytes) => {
      statuses.push(status); response={ok:status===200,status,blob:async()=>bytes};
    };
    if (responseStatus) respond(responseStatus);
    else sendPortrait({params:{assetId:decodeURIComponent(url.split('/').at(-1))}}, {
      sendStatus:status=>respond(status), set(){},
      sendFile(file) { assert.ok(file.startsWith(newDir+path.sep)); respond(200,fs.readFileSync(file)); },
    });
    return response;
  };
  const f = fixture({store,fetchArtwork});
  f.configureRenderer((engine) => {
    const catalogue = rules.SERIES.map((d,idx)=>({idx,b:0,code:d.id,title:d.name}));
    engine.getMeta = ()=>({catalogue,grades:rules.GRADES,series:[{index:0,title:'Collection'}]});
    const shipped=fs.readFileSync(path.join(__dirname,'../public/vendor/practice-cards/card-engine.js'),'utf8');
    engine.unpackCard = vm.runInNewContext(
      part(shipped,'  function cachedImage(','  function buildPreviewRecord(')+'\nunpackCard;', {
        init:async()=>{},assetCache:new Map(),catalogue,
        decodePortrait:async bytes=>{
          assert.deepEqual(bytes,png);
          if (decodeError) throw new Error('synthetic local image decode failed');
          return {img:{},transparent:true};
        },
        readAsset:async bytes=>{assert.deepEqual(bytes,ink);return {img:{}};},
      },
    );
  });
  return { f, store, statuses, requests, releaseReads, original, full,
    async inspect() {
      await f.navigate('practice-cards');
      const trigger = f.body.querySelector('.pc-card-trigger');
      assert.ok(trigger);
      trigger.fire('click');
      await settle(); await settle();
    }
  };
}

for (const json of [true,false]) test('saved-card inspection: missing restored artwork explains full-backup recovery ('+(json?'JSON':'SQLite')+')', async t => {
  const s=savedCardArtFixture(t,{json,missing:'both'});
  await s.inspect();
  assert.ok(s.statuses.includes(404));
  assert.deepEqual(s.f.unexpected,[['missingCardArtwork','error']]);
  assert.equal(s.f.theatre.hidden,true);
  assert.equal(s.f.zooms.length,0);
  assert.deepEqual(s.store.get(s.original.id),s.original);
  assert.equal(s.store.vault.unpack(s.full,true).assets,2,'explicit manual complete-backup recovery restores the original files');
  s.f.unexpected.length=0;
  await s.inspect();
  assert.equal(s.f.theatre.hidden,false);
  assert.equal(s.f.zooms.length,1);
  assert.equal(s.f.zooms[0].official,s.original.id);
  assert.equal(s.f.zooms[0].portrait.assetId,s.original.portrait.assetId);
  assert.deepEqual(s.f.unexpected,[]);
  assert.deepEqual(s.store.get(s.original.id),s.original);
  assert.ok(s.f.reads.every(event=>/^practice-card:(summary|state|prepare)$/.test(event)));
});

test('saved-card inspection: a confirmed missing autograph receives the same truthful recovery message', async t => {
  const s=savedCardArtFixture(t,{json:true,missing:'ink'});
  await s.inspect();
  assert.deepEqual(s.statuses,[200,404]);
  assert.deepEqual(s.f.unexpected,[['missingCardArtwork','error']]);
  assert.equal(s.f.zooms.length,0);
  assert.deepEqual(s.store.get(s.original.id),s.original);
  await assert.rejects(s.f.assetReader(s.original.portrait.autographId),{message:'failed'},
    'the shared reader used by other contexts is unchanged');
  assert.equal(s.store.vault.unpack(s.full,true).assets,1);
  s.f.unexpected.length=0;
  await s.inspect();
  assert.equal(s.f.zooms.length,1);
  assert.equal(s.f.zooms[0].portrait.autographId,s.original.portrait.autographId);
  assert.deepEqual(s.f.unexpected,[]);
});

test('saved-card inspection: other response failures or image decode errors are not described as missing', async t => {
  for (const status of [403,500]) {
    const s=savedCardArtFixture(t,{json:true,missing:'none',responseStatus:status});
    await s.inspect();
    assert.deepEqual(s.statuses,[status,status]);
    assert.deepEqual(s.f.unexpected,[['failed','error']]);
    assert.equal(s.f.zooms.length,0);
  }
  const disconnected=savedCardArtFixture(t,{json:true,missing:'none',responseError:true});
  await disconnected.inspect();
  assert.deepEqual(disconnected.statuses,[]);
  assert.deepEqual(disconnected.f.unexpected,[['synthetic local reader unavailable','error']]);
  assert.equal(disconnected.f.zooms.length,0);
  const s=savedCardArtFixture(t,{json:true,missing:'none',decodeError:true});
  await s.inspect();
  assert.deepEqual(s.statuses,[200,200]);
  assert.deepEqual(s.f.unexpected,[['synthetic local image decode failed','error']]);
  assert.equal(s.f.zooms.length,0);
});

test('saved-card inspection: built-in and complete local art still show their exact existing cards', async t => {
  for (const builtin of [true,false]) {
    const s=savedCardArtFixture(t,{json:true,missing:'none',builtin});
    await s.inspect();
    assert.deepEqual(s.statuses,builtin?[]:[200,200]);
    assert.equal(s.f.zooms.length,1);
    assert.equal(s.f.zooms[0].official,s.original.id);
    assert.deepEqual(s.f.unexpected,[]);
    assert.deepEqual(s.store.get(s.original.id),s.original);
  }
});

test('saved-card inspection: shared in-flight thumbnail reads retain generic failure while the explicit inspect explains missing art', async t => {
  for (const first of ['thumbnail','inspect']) {
    const s=savedCardArtFixture(t,{json:true,missing:'ink',deferRead:true});
    await s.f.navigate('practice-cards');
    const trigger=s.f.body.querySelector('.pc-card-trigger');
    const canvas=s.f.body.querySelector('.pc-card-media').children[0];
    assert.ok(trigger && canvas._paint);
    const thumb=()=>canvas._paint(canvas).catch(error=>error);
    let other;
    if (first==='thumbnail') { other=thumb(); await settle(); trigger.fire('click'); }
    else { trigger.fire('click'); await settle(); other=thumb(); }
    await settle();
    assert.equal(s.requests.length,2,'both consumers share the same portrait and autograph reads');
    assert.deepEqual(s.statuses,[]);
    s.releaseReads();
    assert.equal((await other).message,'failed','no inspection-specific message leaks to thumbnail/other readers');
    await settle(); await settle();
    assert.deepEqual(s.statuses,[200,404]);
    assert.deepEqual(s.f.unexpected,[['missingCardArtwork','error']]);
    assert.equal(s.f.zooms.length,0);
    assert.deepEqual(s.store.get(s.original.id),s.original);
  }
});

test('saved-card inspection: recovery guidance names the existing backup screen in all six languages', () => {
  const {catalogs,LOCALES}=require('../public/js/i18n');
  const titles=['卡冊備份與空間','Album backup & storage','カードのバックアップと容量','앨범 백업 및 저장소','卡册备份与空间','Copias y almacenamiento del álbum'];
  const checks=[
    ['目前找不到','磁碟可讀取後重試','若素材確已遺失且有包含素材的備份'],
    ['cannot be found right now','storage is accessible, then try again','If the artwork is lost and you have a backup with artwork'],
    ['現在','保存先を読み取れることを確認','素材を含むバックアップがある場合'],
    ['현재','드라이브를 읽을 수 있는지 확인','소재가 포함된 백업이 있다면'],
    ['目前找不到','磁盘可读取后重试','若素材确已丢失且有包含素材的备份'],
    ['No se encuentra','acceso al almacenamiento y vuelve a intentarlo','Si perdiste la ilustración pero tienes una copia de seguridad que la incluye'],
  ];
  assert.equal(LOCALES.length,titles.length);
  for (const [i,locale] of LOCALES.entries()) {
    const message=catalogs[locale]['practice.cards.missingCardArtwork'];
    assert.ok(typeof message==='string' && message.includes(titles[i]),locale);
    for (const part of checks[i]) assert.ok(message.includes(part),locale+' '+part);
    assert.notEqual(message,catalogs[locale]['practice.cards.failed']);
  }
});
