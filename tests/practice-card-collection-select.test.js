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

test('collection search applies the committed IME value without another input and debounces a trailing input', () => {
  const f = fixture(120), root = f.root, search = f.search(root);
  const before = f.stats.stops;
  search.focus();
  search.value = 'o';
  search.dispatch('input', { isComposing: true });
  f.flush();
  assert.equal(f.stats.stops, before);
  search.value = 'odd';
  search.dispatch('input', { isComposing: true });
  search.dispatch('compositionend');
  f.flush();
  assert.equal(f.cls(root, 'pc-summary-stat').textContent, '60');
  assert.ok(f.cards(root).every(card => f.words(card).includes('Odd Song')));
  assert.equal(f.document.activeElement, search);
  assert.equal(f.stats.stops, before + 1);
  search.value = 'even';
  search.dispatch('compositionend');
  search.dispatch('input');
  f.flush();
  assert.equal(f.stats.stops, before + 2, 'one paint for both final events');
  assert.ok(f.cards(root).every(card => f.words(card).includes('Even Song')));
  assert.equal(f.search(f.open(f.records(120))).value, 'even');
});

test('cancelled composition preserves expanded cards but resumes an interrupted ordinary search', async () => {
  const f = fixture(120), root = f.root, search = f.search(root);
  await f.button(root, 'loadMore').click();
  const shown = [...f.cards(root)];
  function cancel() {
    const value = search.value;
    search.value += 'x';
    search.dispatch('input', { isComposing: true });
    search.value = value;
    search.dispatch('compositionend');
    f.flush();
  }
  cancel();
  assert.deepEqual(f.cards(root), shown);
  search.value = 'odd';
  search.dispatch('input');
  cancel();
  assert.equal(f.cls(root, 'pc-summary-stat').textContent, '60');
  assert.equal(f.cards(root).length, 24);
  assert.ok(f.cards(root).every(card => f.words(card).includes('Odd Song')));
});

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

// Exercise the actual right-side practice album profile options, and the actual
// locale engine's auto text walking. The DOM tree is synthetic; no browser,
// network or profile save/selection RPC is required.
function profileLiteralFixture() {
  const { createContext, runInContext } = require('node:vm');
  const html=readFileSync(join(__dirname,'../public/index.html'),'utf8');
  const selectMarkup=html.match(/<select\b[^>]*\bid="pc-profile"[^>]*>/)?.[0];
  const collectionMarkup=html.match(/<div\b[^>]*\bid="pc-view-body"[^>]*>/)?.[0];
  assert.ok(selectMarkup&&collectionMarkup);
  class Element {
    constructor(tag,text='') {this.tagName=tag.toUpperCase();this.nodeType=1;this.attrs=new Map();this.children=[];this.textContent=text;}
    setAttribute(name,value) {this.attrs.set(name,String(value));}
    addEventListener() {}
    getAttribute(name) {return this.attrs.get(name)??null;}
    hasAttribute(name) {return this.attrs.has(name);}
    get textContent(){return this.children.map(c=>c.nodeType===3?c.nodeValue:c.textContent).join('');}
    set textContent(v){this.replaceChildren();if(v)this.appendChild({nodeType:3,nodeValue:String(v)});}
    appendChild(child){child.parentElement=this;this.children.push(child);return child;}
    replaceChildren(...children){for(const c of this.children)c.parentElement=null;this.children=[];children.forEach(c=>this.appendChild(c));}
    matches(query){
      return query.split(',').some(selector=>{
        const s=selector.trim();
        if(s==='*')return true;
        if(s.startsWith('#'))return this.getAttribute('id')===s.slice(1);
        if(s.startsWith('.'))return String(this.getAttribute('class')||'').split(' ').includes(s.slice(1));
        const attr=s.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
        if(attr)return this.hasAttribute(attr[1])&&(attr[2]===undefined||this.getAttribute(attr[1])===attr[2]);
        return this.tagName.toLowerCase()===s;
      });
    }
    closest(selector){for(let n=this;n;n=n.parentElement)if(n.matches(selector))return n;return null;}
    querySelectorAll(selector){
      return this.children.flatMap(c=>c.nodeType===1?[...(c.matches(selector)?[c]:[]),...c.querySelectorAll(selector)]:[]);
    }
  }
  function fromMarkup(markup,tag){
    const node=new Element(tag);
    for(const match of markup.matchAll(/\b(id|class|data-i18n-skip)(?:="([^"]*)")?/g))node.setAttribute(match[1],match[2]||'');
    return node;
  }
  const body=new Element('body');body.setAttribute('data-i18n-auto','');
  const select=body.appendChild(fromMarkup(selectMarkup,'select'));
  const enabled=body.appendChild(new Element('input'));enabled.type='checkbox';
  const collection=body.appendChild(fromMarkup(collectionMarkup,'div'));
  const names=['可愛','Cute','人聲','透明','標準'];
  for(const name of names)collection.appendChild(new Element('span',name));
  const doc={
    readyState:'loading',documentElement:{},body,activeElement:null,addEventListener(){},
    getElementById:id=>({ 'pc-profile':select, 'pc-view-body':collection, 'pc-enabled':enabled })[id]||null,
    querySelectorAll:selector=>[...(body.matches(selector)?[body]:[]),...body.querySelectorAll(selector)],
    createTreeWalker(root){const text=[];function walk(node){if(node.nodeType===3)text.push(node);else node.children.forEach(walk);}walk(root);let i=0;return {nextNode:()=>text[i++]||null};},
  };
  const data={settings:{enabled:true,profileId:'profile-0'},profiles:names.map((name,n)=>({id:'profile-'+n,name}))};
  const reads=[],events=new Map(),socketEvents=new Map(),notices=[];
  let connected=true;
  const window={
    addEventListener(name,fn){const callbacks=events.get(name)||[];callbacks.push(fn);events.set(name,callbacks);},
    dispatchEvent(event){for(const fn of events.get(event.type)||[])fn(event);return true;},
    AppShared:{showToast:(...args)=>notices.push(args)},
  };
  const SocketClient={
    connected:()=>connected,on:(name,fn)=>socketEvents.set(name,fn),
    sendWithCallback(event,_payload,ack){
      assert.equal(event,'practice-card:summary','the fixture permits only a summary read');
      reads.push(event);queueMicrotask(()=>ack({ok:true,data:structuredClone(data)}));
    },
  };
  const ctx=createContext({window,document:doc,SocketClient,NodeFilter:{SHOW_TEXT:4},
    CustomEvent:class {constructor(type,options){this.type=type;this.detail=options?.detail;}},
    Option:class Option extends Element{
      constructor(name,value){super('option',name);this.value=value;}
    }});
  for(const file of ['i18n-auto.js','i18n.js'])runInContext(readFileSync(join(__dirname,'../public/js',file),'utf8'),ctx);
  const i18n=window.I18n;
  runInContext(source,ctx); // Real startup and i18n:change/connection listeners.
  async function flush(){await new Promise(resolve=>setImmediate(resolve));i18n.applyAuto(select);}
  async function refresh(locale){
    i18n.setLocale(locale,{persist:false,updateQuery:false}); // actual dispatchChange -> summary read on a connected panel
    await flush(); // actual inserted-option auto traversal, standing in for MutationObserver delivery
    return select.children.map(c=>({label:c.textContent,id:c.value}));
  }
  async function setConnected(value) {
    connected=value;
    socketEvents.get('connection-change')(value);
    await flush();
  }
  return {data,names,select,collection,i18n,refresh,doc,reads,notices,setConnected,flush};
}
test('profile literal: practice options retain distinct user names while the built-in artwork label refreshes in five languages',async t=>{
  const f=profileLiteralFixture();
  await f.flush();
  f.doc.activeElement=f.select;
  for(const locale of ['en','ja','ko','zh-CN','zh-TW']){
    const before=f.reads.length;
    const labels=await f.refresh(locale);
    assert.equal(f.reads.length,before+1,'actual locale event triggers a summary read');
    assert.deepEqual(labels.map(x=>x.label),[f.i18n.t('practice.cards.default'),...f.names],locale+' profile labels');
    assert.deepEqual(labels.map(x=>x.id),['','profile-0','profile-1','profile-2','profile-3','profile-4']);
    assert.equal(f.select.hasAttribute('data-i18n-skip'),false,'do not change system-option auto translation');
    assert.equal(f.select.children[0].hasAttribute('data-i18n-skip'),false);
    assert.ok(f.select.children.slice(1).every(option=>option.hasAttribute('data-i18n-skip')));
    assert.equal(f.select.value,'profile-0');
    assert.equal(f.doc.activeElement,f.select);
    assert.equal(f.select.disabled,false);
    assert.deepEqual(f.collection.children.map(c=>c.textContent),f.names);
    assert.deepEqual(f.data.profiles.map(p=>p.name),f.names);
    t.diagnostic(locale+': '+labels.map(x=>x.label).join(' | '));
  }
  // A disconnected panel cannot fetch a summary; locale walking itself must
  // never mutate the stored name options or change the enabled/selection state.
  await f.setConnected(false);
  const before=f.reads.length;
  await f.refresh('en');
  assert.equal(f.reads.length,before,'offline locale change does not send unavailable summary');
  assert.deepEqual(f.select.children.slice(1).map(c=>c.textContent),f.names);
  assert.equal(f.select.disabled,true);
  assert.equal(f.select.value,'profile-0');
  assert.equal(f.doc.activeElement,f.select);
  f.data.settings.profileId='';
  await f.setConnected(true);
  const labels=await f.refresh('en');
  assert.equal(labels[0].label,'Built-in artwork');
  assert.equal(f.select.value,'');
  assert.equal(f.select.disabled,false);
  assert.deepEqual(f.notices,[]);
});

test('profile literal: the existing disabled offline system option waits for a confirmed summary, even across a locale event',async t=>{
  const f=profileLiteralFixture();
  await f.flush();
  let labels=await f.refresh('zh-TW');
  assert.equal(labels[0].label,'內建立繪');
  await f.setConnected(false);
  const before=f.reads.length;
  labels=await f.refresh('en');
  assert.equal(labels[0].label,'內建立繪','baseline has no automatic English translation of this already rendered option');
  assert.equal(f.select.disabled,true);
  assert.equal(f.reads.length,before);
  await f.setConnected(true);
  assert.equal(f.select.children[0].textContent,'Built-in artwork','real reconnect summary uses the active language');
  assert.equal(f.select.disabled,false);
  assert.equal(f.select.value,'profile-0');
  t.diagnostic('offline existing built-in remains old language until the existing summary read succeeds');
});

function collectionState(records, extra = {}) {
  return {
    records,
    pending: records.filter(c => !c.opened).length,
    canPublish: false,
    settings: { singer: 'Test singer', enabled: true },
    ...extra,
  };
}

function collectionRefreshFixture(initial, reply, options = {}) {
  let renders = 0, summary, focus = 0;
  const tools = options.tools || { _openedCards: initial?.records.filter(c => c.opened && c.spec) };
  const ctx = {
    fullState: initial, listChanged: !!options.dirty, stateId: 0, confirmedStateId: 0,
    SocketClient: { connected: () => true }, rpc: async action => {
      assert.equal(action, 'state');
      // Just like a separate JSON reply: equivalent snapshots are not object-identical.
      return JSON.parse(JSON.stringify(reply));
    },
    updateSummaryUI(data) { summary = data.pending; },
    viewActive: true, activePage: options.page || 'collection',
    theatreOpen: !!options.theatre, nextPack: null,
    canRecoverOfflinePage: () => !!options.offline,
    renderActivePage() {
      renders++; ctx.listChanged = false;
      options.onRender?.(ctx.fullState);
      return Promise.resolve();
    },
    pendingCollectionInspect: null, theatreRequest: 0, pendingAlbumCard: false,
    setHostBusy() {}, clearTimeout() {}, holdTimer: 0,
    ui(name) {
      if (name !== 'view-body') return null;
      return { querySelector(selector) {
        if (selector === '.pc-collection-tools' && !options.retryPanel) return tools;
        if (selector === '.pc-no-art' && options.failedArt) return {};
        return null;
      } };
    },
    theatreRecord: {}, theatreDrawFn: null, window: {},
    returnFocus: { isConnected: true, focus() { focus++; } },
    notify(err) { throw err; },
  };
  const refreshCode = section('  async function refreshFullState(', '  for (const [name, key]');
  const closeCode = section('  function closeTheatre()', '  async function openTheatreRecord(');
  const api = runInNewContext(refreshCode + closeCode + '\n({ refreshFullState, closeTheatre });', ctx);
  return { ctx, refresh: api.refreshFullState, close: api.closeTheatre,
    renders: () => renders, summary: () => summary, focus: () => focus };
}

for (const n of [120, 1200]) test('a new unopened pack refreshes badges without dropping an expanded collection of ' + n + ' cards', async () => {
  const f = fixture(n);
  let root = f.root;
  for (let i = 0; i < 2; i++) await f.button(root, 'loadMore').click();
  const beforeRoot = root, shown = [...f.cards(root)], stats = { ...f.stats };
  const search = f.search(root);
  search.focus();
  assert.equal(shown.length, 72);
  assert.ok(f.cls(root, 'pc-collection-tools'));
  const cards = f.records(n);
  const next = collectionState([{ id: 'unopened-new', opened: false }, ...cards]);
  const refresh = collectionRefreshFixture(collectionState(cards), next, {
    tools: f.cls(root, 'pc-collection-tools'),
    onRender(data) { root = f.open(data.records); },
  });
  const received = await refresh.refresh();
  console.log('pack refresh', n, 'rows', shown.length, '->', f.cards(root).length, 'metadata', f.stats.metadata - stats.metadata,
    'new canvases', f.stats.canvases - stats.canvases, 'thumbnail resets', f.stats.stops - stats.stops, 'badge', refresh.summary());
  assert.equal(received.pending, 1);
  assert.equal(refresh.summary(), 1, 'the new pack badge still updates');
  assert.equal(refresh.renders(), 0);
  assert.equal(root, beforeRoot);
  assert.equal(f.cards(root).length, 72);
  assert.ok(f.cards(root).every((card, i) => card === shown[i]));
  assert.deepEqual(f.stats, stats);
  assert.equal(f.document.activeElement, search);
});

test('pending updates retry failed thumbnails immediately or after the theatre closes', async () => {
  const cards = fixture(2).records(2);
  const reply = collectionState([{ id: 'pending', opened: false }, ...cards]);
  for (const theatre of [false, true]) {
    const f = collectionRefreshFixture(collectionState(cards), reply, { failedArt: true, theatre });
    await f.refresh();
    assert.equal(f.summary(), 1);
    if (theatre) {
      assert.equal(f.renders(), 0);
      f.close();
    }
    assert.equal(f.renders(), 1);
  }
});

test('a same-count reconnect cannot hide a stale mounted order on the next pending update', async () => {
  const page = fixture(2);
  const [a, b] = page.records(2);
  const reordered = collectionState([b, a]);
  const f = collectionRefreshFixture(collectionState([a, b]), reordered, {
    tools: page.cls(page.root, 'pc-collection-tools'),
  });
  await f.refresh();
  assert.equal(f.renders(), 0);
  assert.equal(f.ctx.fullState.records[0].id, b.id);
  f.ctx.rpc = async () => collectionState([{ id: 'pending', opened: false }, b, a]);
  await f.refresh();
  assert.equal(f.renders(), 1);
});

test('large and already dirty collections redraw without inspecting nested card data', async () => {
  for (const [n, dirty] of [[1201, false], [2, true]]) {
    const cards = fixture(2).records(n);
    const reply = collectionState([{ id: 'pending', opened: false }, ...cards]);
    const tools = { _openedCards: structuredClone(cards) };
    Object.defineProperty(tools._openedCards[0], 'spec', { get() { throw Error('unexpected comparison'); } });
    const f = collectionRefreshFixture(collectionState(cards), reply, { dirty, tools });
    await f.refresh();
    assert.equal(f.renders(), 1);
  }
});

test('skip only equivalent nonempty opened-card snapshots with pending-only count changes; retain all other refresh reasons', async () => {
  const a = { id: 'card-a', opened: true, song: 'Sample A', grade: 'A', score: 85, spec: { seriesId: 'design-a', signature: 'sample' }, portrait: { assetId: 'sample-a' } };
  const b = { id: 'card-b', opened: true, song: 'Sample B', grade: 'B', score: 75, spec: { seriesId: 'design-b' }, portrait: { assetId: 'sample-b' } };
  const pending = { id: 'pending-a', opened: false };
  const initial = collectionState([a, b]);
  const withPending = collectionState([pending, a, b]);
  const cases = [
    ['pending addition', initial, withPending, {}, false],
    ['pending removal', withPending, initial, {}, false],
    ['empty collection first pending', collectionState([]), collectionState([pending]), {}, true],
    ['empty collection last pending removed', collectionState([pending]), collectionState([]), {}, true],
    ['pending becomes opened', withPending, collectionState([{ ...pending, opened: true, spec: { seriesId: 'design-c' } }, a, b]), {}, true],
    ['new opened card', initial, collectionState([a, b, { id: 'opened-c', opened: true, spec: { seriesId: 'design-c' } }]), {}, true],
    ['opened identity replaced while pending added', initial, collectionState([pending, { ...a, id: 'card-c' }, b]), {}, true],
    ['opened order changes with pending', initial, collectionState([pending, b, a]), {}, true],
    ['opened score changes with pending', initial, collectionState([pending, { ...a, score: 86 }, b]), {}, true],
    ['opened signature changes with pending', initial, collectionState([pending, { ...a, spec: { ...a.spec, signature: 'changed' } }, b]), {}, true],
    ['opened artwork changes with pending', initial, collectionState([pending, { ...a, portrait: { assetId: 'changed' } }, b]), {}, true],
    ['nested array changes', collectionState([{ ...a, spec: { stats: [1, 2] } }]),
      collectionState([pending, { ...a, spec: { stats: [2, 1] } }]), {}, true],
    ['singer changes too', initial, collectionState([pending, a, b], { settings: { singer: 'Changed', enabled: true } }), {}, true],
    ['publish control changes too', initial, collectionState([pending, a, b], { canPublish: true }), {}, true],
    ['pack page', initial, withPending, { page: 'packs' }, true],
    ['catalog page', initial, withPending, { page: 'catalog' }, true],
    ['history page', initial, withPending, { page: 'history' }, true],
    ['offline page recovery', initial, withPending, { offline: true }, true],
    ['retry panel after a failed render', initial, withPending, { retryPanel: true }, true],
    ['prior dirty flag', initial, withPending, { dirty: true }, true],
    ['initial load', null, withPending, {}, true],
  ];
  const actual = [];
  for (const [name, before, after, options] of cases) {
    const f = collectionRefreshFixture(before, after, options);
    const data = await f.refresh();
    assert.equal(f.summary(), after.pending);
    assert.equal(data, f.ctx.fullState);
    actual.push([name, !!f.renders()]);
  }
  assert.deepEqual(actual, cases.map(([name, , , , expected]) => [name, expected]));
});

test('pending-only theatre refresh does not dirty the collection or rebuild on close; an opened-card change still does', async () => {
  const a = { id: 'opened', opened: true, score: 90, spec: { seriesId: 'design' } };
  const pending = { id: 'pending', opened: false };
  const before = collectionState([a]);
  for (const changed of [false, true]) {
    const after = collectionState([pending, changed ? { ...a, score: 92 } : a]);
    const f = collectionRefreshFixture(before, after, { theatre: true });
    await f.refresh();
    assert.equal(f.renders(), 0);
    assert.equal(f.ctx.listChanged, changed);
    assert.equal(f.summary(), 1);
    f.close();
    assert.equal(f.renders(), changed ? 1 : 0);
    assert.equal(f.focus(), changed ? 0 : 1);
  }
});
