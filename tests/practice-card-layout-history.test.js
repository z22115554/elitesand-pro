'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');

const previewSource = fs.readFileSync(path.join(__dirname, '../public/js/preview-layout.js'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-practice-cards.js'), 'utf8');

// Synthetic DOM and renderer. Exercise the actual album view and delegated tab
// listeners, but do not load assets, run WebGL, or invoke any card action.
function fixture({ sharedHistory = true, initial = { obsX: 12.5, obsY: -4, obsScale: 112 } } = {}) {
  const layoutWrites = [];
  const reads = [];
  const unexpected = [];
  const timers = new Map();
  let timerId = 0;
  let activeElement = null;

  class Element {
    constructor(tagName = 'div') {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.events = new Map();
      this.style = { setProperty(key, value) { this[key] = value; } };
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
      if (selector === '[data-handle]' && this.dataset.handle) return this;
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
    click() { if (!this.disabled) this.fire('click'); }
    getBoundingClientRect() { return { width: 800, height: 450 }; }
    fire(type, extras = {}, target = this) {
      const promises = [];
      for (const action of this.events.get(type) || []) {
        promises.push(action({ target, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extras }));
      }
      return Promise.all(promises);
    }
  }
  const mainView = new Element();
  const content = mainView.appendChild(new Element());
  const tabs = content.appendChild(new Element());
  const body = content.appendChild(new Element());
  const enabled = new Element('input');
  enabled.type = 'checkbox';
  const tab = Object.fromEntries(['collection', 'layout'].map(page => {
    const b = tabs.appendChild(new Element('button'));
    b.dataset.pcPage = page;
    return [page, b];
  }));
  const document = {
    events: new Map(),
    get activeElement() { return activeElement; },
    createElement: tag => new Element(tag),
    getElementById: id => ({ 'pc-view-body': body, 'pc-view-tabs': tabs, 'pc-enabled': enabled })[id] || null,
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
  const engine = {
    init: async () => {},
    getMeta: () => meta,
    buildPreviewRecord: spec => spec,
    unmountPreview() {},
    renderThumb: async () => {},
  };
  const state = {
    settings: { enabled: true, singer: 'Synthetic singer', ...initial },
    records: [],
    profiles: [],
  };
  const window = {
    PracticeCardEngine: engine,
    I18n: { t: key => key.split('.').pop() },
    AppShared: { showToast: (...args) => unexpected.push(args) },
    addEventListener() {},
  };
  const connectionEvents = new Map(), heldState = [];
  let online = true, deferState = false;
  const SocketClient = {
    connected: () => online,
    on(name, callback) { connectionEvents.set(name, callback); },
    sendWithCallback(event, payload, callback) {
      if (event === 'practice-card:update') {
        assert.deepEqual(Object.keys(payload).sort(), ['obsScale', 'obsX', 'obsY']);
        layoutWrites.push({ ...payload });
        Object.assign(state.settings, payload);
        queueMicrotask(() => callback({ ok: true, data: state.settings }));
        return;
      }
      assert.match(event, /^practice-card:(summary|state)$/, 'fixture permits visual-only actions');
      reads.push(event);
      if (deferState && event === 'practice-card:state') { heldState.push(callback); return; }
      queueMicrotask(() => callback({ ok: true, data: state }));
    },
    send(event) { unexpected.push(event); },
  };
  if (sharedHistory) vm.runInNewContext(previewSource, { self: window }, { filename: 'preview-layout.js' });
  vm.runInNewContext(source, {
    window, document, SocketClient,
    Option: class Option extends Element {
      constructor(label, value) { super('option'); this.textContent = label; this.value = value; }
    },
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
  }, { filename: 'app-practice-cards.js' });

  return {
    body, document, tab, layoutWrites, reads, unexpected, previewLayout: window.PreviewLayout,
    async connection(on) { online = on; connectionEvents.get('connection-change')(on); await settle(); },
    holdState(on) { deferState = on; },
    async finishState(ok=true) { assert.ok(heldState.length); heldState.shift()({ok,data:state,error:ok?null:'fixture unavailable'}); await settle(); },
    async navigate(view) {
      document.events.get('view:change')({ detail: { view } });
      await settle();
    },
    async click(page) {
      tab[page].focus();
      tabs.fire('click', {}, tab[page]);
      await settle();
    },
    async flushTimers() {
      for (const [id, fn] of timers) { timers.delete(id); fn(); }
      await settle();
    },
  };
}


function geometry(f) {
  const c = f.body.querySelector('.pc-layout-canvas');
  assert.ok(c, 'layout preview canvas exists');
  return ['--obs-x', '--obs-y', '--obs-scale'].map(key => Number(c.style[key]));
}

function control(f, label) {
  const b = f.body.querySelectorAll('button').find(btn => btn.children.includes(label));
  assert.ok(b, 'visible ' + label + ' button exists');
  return b;
}

async function layout(opts) {
  const f = fixture(opts);
  await f.navigate('practice-cards');
  await f.click('layout');
  assert.equal(f.tab.layout.getAttribute('aria-selected'), 'true');
  return f;
}

async function preset(f, label) {
  control(f, label).click();
  await settle();
}

test('normal visual card layout offers working Undo and Redo after a preset change', async (t) => {
  const f = await layout();
  const orig = geometry(f);
  assert.deepEqual(orig, [12.5, -4, 112]);
  assert.equal(control(f, 'layoutUndo').disabled, true);
  await preset(f, 'layoutRight');
  assert.deepEqual(geometry(f), [28, 0, 85], 'preset successfully changes preview');
  assert.equal(control(f, 'layoutUndo').disabled, false);
  await preset(f, 'layoutUndo');
  t.diagnostic('preview after Right preset then Undo: ' + geometry(f).join('/'));
  assert.deepEqual(geometry(f), orig);
  assert.equal(control(f, 'layoutUndo').disabled, true);
  assert.equal(control(f, 'layoutRedo').disabled, false);
  await preset(f, 'layoutRedo');
  assert.deepEqual(geometry(f), [28, 0, 85]);
  assert.equal(control(f, 'layoutRedo').disabled, true);
  assert.deepEqual(writes(f), [[28, 0, 85], orig, [28, 0, 85]]);
  assert.deepEqual(f.unexpected, []);
});

test('original snapshot fallback restores position without the normal shared script as a control', async () => {
  const f = await layout({ sharedHistory: false });
  await preset(f, 'layoutRight');
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), [12.5, -4, 112]);
  await preset(f, 'layoutRedo');
  assert.deepEqual(geometry(f), [28, 0, 85]);
});

function writes(f) {
  return f.layoutWrites.map(({ obsX, obsY, obsScale }) => [obsX, obsY, obsScale]);
}

function slider(f, index) {
  return f.body.querySelector('.pc-layout-sliders').querySelectorAll('input')[index];
}

async function slide(f, index, ...values) {
  const range = slider(f, index);
  await range.fire('pointerdown');
  for (const value of values) {
    range.value = String(value);
    await range.fire('input');
  }
  await range.fire('change');
  await f.flushTimers();
}

async function drag(f, target, dx, dy, valid = true) {
  const item = f.body.querySelector('.pc-layout-item');
  const src = target ? f.body.querySelector(target) : item;
  await item.fire('pointerdown', { pointerId: 1, button: 0, clientX: 0, clientY: 0 }, src);
  await item.fire('pointermove', { pointerId: valid ? 1 : 2, clientX: dx, clientY: dy, altKey: true });
  await item.fire('pointerup', { pointerId: 1 });
  await f.flushTimers();
}

async function key(f, keyName, modifiers = {}) {
  const canvas = f.body.querySelector('.pc-layout-canvas');
  canvas.focus();
  await canvas.fire('keydown', { key: keyName, ...modifiers });
  await settle();
}

test('two presets and a multi-input slider gesture are exactly three undoable operations', async () => {
  const f = await layout();
  const orig = geometry(f);
  await preset(f, 'layoutLeft');
  await preset(f, 'layoutRight');
  await slide(f, 0, 22.2, 8.5);
  assert.deepEqual(geometry(f), [8.5, 0, 85]);
  assert.deepEqual(writes(f), [[-28, 0, 85], [28, 0, 85], [8.5, 0, 85]]);
  for (const expected of [[28, 0, 85], [-28, 0, 85], orig]) {
    await preset(f, 'layoutUndo');
    assert.deepEqual(geometry(f), expected);
  }
  assert.equal(control(f, 'layoutUndo').disabled, true);
  for (const expected of [[-28, 0, 85], [28, 0, 85], [8.5, 0, 85]]) {
    await preset(f, 'layoutRedo');
    assert.deepEqual(geometry(f), expected);
  }
  assert.equal(control(f, 'layoutRedo').disabled, true);
  assert.deepEqual(f.unexpected, []);
});

test('preview move plus corner resize undo and redo independently, across card and pack preview', async () => {
  const f = await layout();
  const orig = geometry(f);
  await drag(f, null, 40, -22.5);
  const moved = [17.5, -9, 112];
  assert.deepEqual(geometry(f), moved);
  await drag(f, '.pc-layout-handle--se', 18, 18);
  const resized = [17.5, -9, 128];
  assert.deepEqual(geometry(f), resized);
  await preset(f, 'layoutModePack');
  assert.ok(f.body.querySelector('.pc-pack-visual'));
  assert.deepEqual(geometry(f), resized);
  assert.equal(writes(f).length, 2);
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), moved);
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), orig);
  await preset(f, 'layoutModeCard');
  assert.equal(f.body.querySelector('.pc-pack-visual'), null);
  await preset(f, 'layoutRedo');
  assert.deepEqual(geometry(f), moved);
  await preset(f, 'layoutRedo');
  assert.deepEqual(geometry(f), resized);
  assert.deepEqual(f.unexpected, []);
});

test('local layout canvas keys and explicitly exposed Undo/Redo shortcuts share the same history', async () => {
  const f = await layout();
  const orig = geometry(f);
  await key(f, 'ArrowRight');
  await key(f, 'ArrowDown', { shiftKey: true });
  assert.deepEqual(geometry(f), [13.5, 1, 112]);
  await key(f, 'z', { ctrlKey: true });
  assert.deepEqual(geometry(f), [13.5, -4, 112]);
  await key(f, 'z', { metaKey: true });
  assert.deepEqual(geometry(f), orig);
  await key(f, 'z', { metaKey: true });
  assert.deepEqual(geometry(f), orig);
  assert.equal(writes(f).length, 4);
  await key(f, 'y', { ctrlKey: true });
  assert.deepEqual(geometry(f), [13.5, -4, 112]);
  await key(f, 'Z', { ctrlKey: true, shiftKey: true });
  assert.deepEqual(geometry(f), [13.5, 1, 112]);
  assert.equal(control(f, 'layoutRedo').disabled, true);
  assert.equal(f.document.activeElement, f.body.querySelector('.pc-layout-canvas'));
});

test('empty history, clamped no-op, no-move gesture and same preset do not create phantom steps', async () => {
  const f = await layout({ initial: { obsX: 50, obsY: 0, obsScale: 100 } });
  await key(f, 'ArrowRight');
  await drag(f, null, -30, 0, false);
  assert.equal(writes(f).length, 0);
  assert.equal(control(f, 'layoutUndo').disabled, true);
  await preset(f, 'layoutCenter');
  await preset(f, 'layoutCenter');
  assert.deepEqual(geometry(f), [0, 0, 100]);
  assert.equal(writes(f).length, 2, 'existing explicit preset save remains unchanged');
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), [50, 0, 100]);
  assert.equal(control(f, 'layoutUndo').disabled, true);
  await preset(f, 'layoutUndo');
  assert.equal(writes(f).length, 3);
  await preset(f, 'layoutLeft');
  assert.equal(control(f, 'layoutRedo').disabled, true);
  assert.deepEqual(geometry(f), [-28, 0, 85]);
});

test('leaving and returning retains valid same-panel history and does not affect another helper instance', async () => {
  const f = await layout();
  const independent = f.previewLayout.createHistory(50);
  independent.push({ before: { x: 1, y: 3 }, after: { x: 2, y: 4 }, scope: 'separate-preview' });
  await preset(f, 'layoutCenter');
  await f.click('collection');
  await f.click('layout');
  assert.deepEqual(geometry(f), [0, 0, 100]);
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), [12.5, -4, 112]);
  const previous = independent.undo();
  assert.equal(previous.scope, 'separate-preview');
  assert.equal(previous.value.x, 1);
  assert.equal(previous.value.y, 3);
  assert.deepEqual(writes(f), [[0, 0, 100], [12.5, -4, 112]]);
});

test('without the shared script fallback, slider/preset undo and a new branch remain usable', async () => {
  const f = await layout({ sharedHistory: false });
  const orig = geometry(f);
  await slide(f, 2, 90, 88);
  await preset(f, 'layoutRight');
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), [12.5, -4, 88]);
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), orig);
  assert.equal(control(f, 'layoutUndo').disabled, true);
  await preset(f, 'layoutLeft');
  assert.deepEqual(geometry(f), [-28, 0, 85]);
  assert.equal(control(f, 'layoutRedo').disabled, true);
  await preset(f, 'layoutUndo');
  assert.deepEqual(geometry(f), orig);
  assert.deepEqual(f.unexpected, []);
});

for (const cached of [false,true]) test('a confirmed reconnect replaces only the offline card layout, cached='+cached,async()=>{
  const f=fixture();
  if(cached) { await f.navigate('practice-cards'); await f.click('layout'); await f.navigate('other'); }
  await f.connection(false); await f.navigate('practice-cards');
  if(!cached) await f.click('layout');
  assert.ok(f.body.querySelector('.pc-empty'));
  assert.ok(!f.body.querySelector('.pc-layout-canvas'));
  f.holdState(true); await f.connection(true); await f.finishState(false);
  assert.ok(!f.body.querySelector('.pc-layout-canvas'),'failed read cannot paint an editor');
  await f.connection(false); await f.connection(true); await f.finishState();
  const canvas=f.body.querySelector('.pc-layout-canvas');
  assert.ok(canvas,'layout recovers without switching tabs');
  f.holdState(false);
  await f.connection(false); await f.connection(true);
  assert.equal(f.body.querySelector('.pc-layout-canvas'),canvas,'already-editable layout is not rebuilt');
  assert.deepEqual(f.layoutWrites,[]);
});

test('reconnecting after leaving a waiting layout cannot render it behind the new view',async()=>{
  const f=fixture();
  await f.connection(false); await f.navigate('practice-cards'); await f.click('layout');
  f.holdState(true); await f.connection(true); await f.navigate('other');
  await f.finishState(); assert.ok(!f.body.querySelector('.pc-layout-canvas'));
  f.holdState(false); await f.navigate('practice-cards'); await f.click('collection');
  assert.ok(f.body.querySelector('.pc-section-head'));
  assert.ok(!f.body.querySelector('.pc-layout-canvas')); assert.deepEqual(f.layoutWrites,[]);
});
test('focused OBS card layout owns its Shift+horizontal nudge instead of seeking live playback', async () => {
  const hotkeys = fs.readFileSync(path.join(__dirname, '../public/js/app-hotkeys.js'), 'utf8');
  const playback = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');
  const actual = signature => {
    const start = playback.indexOf('  function ' + signature);
    const end = playback.indexOf('\n  }', start);
    assert.ok(start >= 0 && end > start);
    return playback.slice(start, end + 4);
  };
  async function setup(inApp = {}) {
    const f = await layout();
    const canvas = f.body.querySelector('.pc-layout-canvas'), outside = f.document.createElement('div');
    canvas.matches = selector => selector === '#pc-view-body .pc-layout-canvas'
      && f.document.getElementById('pc-view-body').querySelectorAll('.pc-layout-canvas').includes(canvas);
    const audio = {duration:180, currentTime:30}, wire = [], emergency = [];
    const seekBy = vm.runInNewContext(
      'let stDesiredStartTime=0,lastSeekBroadcast=0;'+actual('syncPosition(')+actual('applySeek(ratio, finalize)')+actual('seekBy(deltaSeconds)')+';seekBy',
      {stActive:()=>false, AppShared:{}, state:{playlist:[{entryId:'row-a'}],currentTrackIndex:0}, audioPlayer:audio, isPlaying:true, previewSeekUI() {}, currentTrackId:()=>'synthetic-song',
        SocketClient:{send:(key,data)=>wire.push([key,data.time ?? data.currentTime])}});
    let capture;
    const document = {get activeElement(){return f.document.activeElement;},getElementById:()=>null,querySelectorAll:()=>[],
      addEventListener:(key,fn,useCapture)=>{if(key==='keydown' && useCapture===true)capture=fn;}};
    const window = {Hotkeys:require('../public/js/hotkeys'),AppShared:{seekBy,dom:{btnEmergency:{click:()=>emergency.push(1)}}},addEventListener(){}};
    vm.runInNewContext(hotkeys,{window,document,localStorage:{getItem:()=>JSON.stringify({inApp})},console});
    assert.equal(typeof capture,'function');
    async function dispatch(target,code,extras={}) {
      let stopped=false;
      const event={type:'keydown',target,code,key:code.startsWith('Key')?code.slice(3).toLowerCase():code,
        preventDefault(){this.defaultPrevented=true;},stopPropagation(){stopped=true;},...extras};
      capture(event);
      if(!stopped)await target.fire('keydown',event);
      await settle();
    }
    return {f,canvas,outside,audio,wire,emergency,dispatch};
  }
  const {f,canvas,outside,audio,wire,dispatch} = await setup();
  canvas.focus();
  await dispatch(canvas,'ArrowRight',{shiftKey:true});
  assert.deepEqual(geometry(f),[17.5,-4,112]);assert.equal(audio.currentTime,30);assert.deepEqual(wire,[]);
  await dispatch(canvas,'ArrowRight',{shiftKey:true,repeat:true});
  await dispatch(canvas,'ArrowLeft',{shiftKey:true});
  assert.deepEqual(geometry(f),[17.5,-4,112]);assert.equal(writes(f).length,3);
  await dispatch(canvas,'KeyZ',{ctrlKey:true});assert.equal(geometry(f)[0],22.5);
  await dispatch(canvas,'KeyY',{ctrlKey:true});assert.equal(geometry(f)[0],17.5);
  await dispatch(canvas,'ArrowDown');assert.deepEqual(geometry(f),[17.5,-3,112]);assert.deepEqual(wire,[]);
  outside.focus();await dispatch(outside,'ArrowRight',{shiftKey:true});
  await dispatch(outside,'ArrowLeft',{shiftKey:true});
  assert.deepEqual(wire,[['play:seek',35],['lyrics:sync',35],['play:seek',30],['lyrics:sync',30]]);
  assert.deepEqual(geometry(f),[17.5,-3,112]);
  // A target object left over after focus moved is not the focused layout owner.
  await dispatch(canvas,'ArrowRight',{shiftKey:true});assert.equal(audio.currentTime,35);assert.equal(geometry(f)[0],17.5);

  const custom=await setup({'seek-forward':'Ctrl+Shift+ArrowRight','lyrics-hide':'Shift+ArrowRight'});
  custom.canvas.focus();
  await custom.dispatch(custom.canvas,'ArrowRight',{shiftKey:true});
  assert.equal(custom.emergency.length,1);assert.deepEqual(geometry(custom.f),[12.5,-4,112]);
  await custom.dispatch(custom.canvas,'ArrowRight',{ctrlKey:true,shiftKey:true});
  assert.equal(custom.audio.currentTime,35);assert.deepEqual(geometry(custom.f),[12.5,-4,112]);
});
