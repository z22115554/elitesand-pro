'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../live-stage', name), 'utf8');
const noop = () => {};

// Small isolated control surface. No renderer, device, OBS or host process.
function fixture() {
  const ids = new Map();
  function el(tag, text = '') {
    const attrs = new Map(), classes = new Set();
    return {
      tag, textContent: text, dataset: {}, options: [], children: [], value: '',
      set id(id) { ids.set(id, this); this.name = id; }, get id() { return this.name; },
      get childElementCount() { return this.children.length; },
      getAttribute: key => attrs.get(key), setAttribute: (key, value) => attrs.set(key, value),
      removeAttribute: key => attrs.delete(key),
      classList: {toggle: (key, on) => on ? classes.add(key) : classes.delete(key), contains: key => classes.has(key)},
      add(option) { this.options.push(option); }, append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; }, querySelector: () => null,
      getContext: () => ({clearRect: noop}), addEventListener: noop, insertBefore: noop,
      showModal() { this.open = true; }, close() { this.open = false; }
    };
  }
  const $ = id => { if (!ids.has(id)) el('div').id = id; return ids.get(id); };
  const document = {body: $('body'), readyState: 'loading', getElementById: $, createElement: el,
    createDocumentFragment: () => el('fragment'), addEventListener: noop};
  const window = new EventTarget();
  const ctx = {window, document, $, el, press: (button, on) => button.pressed = on,
    Option: function(text, value) { Object.assign(this, {text, value}); }, setInterval: noop,
    localStorage: {getItem: noop}, sessionStorage: {getItem: noop}};
  return {window, $, ctx, run: name => vm.runInNewContext(read(name), ctx, {filename: name})};
}

test('scene switch recovers from a rejected command without ignoring newer host state', async () => {
  const {window, $, run} = fixture(), notices = [];
  let state, reject, calls = 0;
  const update = next => state({native: true, obs: {connected: true, canReturn: true}, ...next});
  window.notice = message => notices.push(message);
  window.StageControls = {subscribe(fn) { state = fn; }, returnScene() {
    calls++;
    return new Promise((_, fail) => { reject = fail; });
  }};
  run('live-settings.js');
  const home = $('homeScene');
  update();
  const first = home.onclick();
  update();
  assert.ok(home.disabled);
  await home.onclick();
  assert.equal(calls, 1);
  reject(Error('bridge down'));
  await first;
  assert.equal(home.disabled, false);
  assert.equal(notices.length, 1);
  const second = home.onclick();
  update({obs: {connected: false}});
  reject(Error('closed'));
  await second;
  assert.ok(home.disabled && home.hidden);
  update();
  assert.equal(home.disabled, false);
});

test('live settings promote one next step and preserve the alternate OBS capture route', () => {
  const {window, $, run} = fixture();
  const state = {native: true, obs: {}, vts: {}};
  let refresh;
  window.StageControls = {subscribe(fn) { refresh = fn; }, getState: () => state, startOutput: noop,
    openCaptureWindow: noop, connectObs: noop, enterStage: noop};
  window.PerformerSource = {getState: () => ({mode: 'default'})};
  run('live-settings.js');
  $('liveSettings').onclick();
  const actions = ['trialLink', 'trialSend', 'liveDone', 'obsConnect', 'obsEnter'];
  const primary = () => actions.filter(id => !$(id).hidden && $(id).classList.contains('primary'));
  assert.deepEqual(primary(), ['trialSend']);
  assert.match($('captureOutputHelp').textContent, /視窗擷取/);
  state.obs.output = true;
  refresh(state);
  assert.deepEqual(primary(), ['obsConnect']);
  Object.assign(state.obs, {connected: true, canEnter: true});
  refresh(state);
  assert.ok($('obsLogin').hidden);
  assert.deepEqual(primary(), ['obsEnter']);
  assert.ok(!$('obsEnter').disabled);
});

test('hotkeys replace the guide, default to assigned in basic mode, and search all sections', () => {
  for (const mode of ['basic', 'pro']) {
    const {window, $, run} = fixture();
    $('body').dataset.mode = mode;
    $('guide').showModal();
    run('hotkeys.js');
    window.StageKeys.open();
    assert.ok($('hotkeys').open && !$('guide').open);
    const group = () => $('hkSections').children.find(b => b.pressed).dataset.group;
    assert.equal(group(), mode === 'basic' ? 'bound' : '');
    $('hkFind').value = 'scene';
    $('hkFind').oninput();
    assert.equal(group(), '');
  }
});

test('eye marking needs either a captured image or mapped live VTS coordinates', () => {
  const {window, $, run} = fixture();
  const state = {api: {port: 8001, status: ''}, profile: {mode: 'auto', points: {}, pins: {}}};
  let refresh;
  window.StagePoints = {get: () => state, space: () => state.space, subscribe(fn) { refresh = fn; }};
  run('vts-points-ui.js');
  $('liveEyes').onclick();
  assert.match($('eyePanel').innerHTML, /<label[^>]*for="eyePort">VTS 連接埠/);
  assert.equal($('eyePoints').children.length, 6);
  assert.ok($('eyePoints').children.every(button => button.disabled));
  assert.ok(!$('eyeConnect').disabled);
  state.api = {connected: true, authorized: true, modelId: 'test', status: ''};
  state.space = {mapped: true};
  refresh();
  assert.ok($('eyePoints').children.every(button => !button.disabled));
});

test('stage pickers allow one paint, commit only the last request, and clear busy state on failure', () => {
  const {window, $, ctx, run} = fixture(), frames = [], timers = [], applied = [];
  const opts = {place: 'tour'};
  Object.assign(ctx, {opts, requestAnimationFrame: fn => frames.push(fn), setTimeout: fn => timers.push(fn),
    notice(text) { $('msg').textContent = text; $('msg').hidden = false; }});
  const basic = $('pref-place'), pro = $('ldStage');
  for (const menu of [basic, pro]) menu.onchange = () => {
    assert.equal(menu.getAttribute('aria-busy'), 'true');
    if (menu.value === 'error') throw Error('no scene');
    applied.push(menu.value);
    opts.place = menu.value;
  };
  run('basic-ui.js');
  window.initBasicOneClick();
  const choose = (menu, value) => { menu.value = value; menu.onchange({type: 'change', target: menu}); };
  choose(basic, 'tidal');
  choose(pro, 'studio');
  frames.splice(0).forEach(fn => fn());
  assert.deepEqual(applied, []);
  assert.equal($('msg').hidden, false);
  pro.value = 'tour'; // a status poll may refresh the select before the scene is ready
  timers.splice(0).forEach(fn => fn());
  assert.deepEqual(applied, ['studio']);
  assert.ok($('msg').hidden);
  assert.ok(!basic.getAttribute('aria-busy') && !pro.getAttribute('aria-busy'));
  choose(basic, 'tidal');
  opts.place = 'shore'; // a newer host change must take priority
  frames.shift()(); timers.shift()();
  assert.deepEqual(applied, ['studio']);
  assert.equal(basic.value, 'shore');
  choose(pro, 'error');
  frames.shift()();
  assert.throws(timers.shift(), /no scene/);
  assert.ok(!pro.getAttribute('aria-busy') && $('msg').hidden);
});

test('the stage gallery uses shipped JPEGs and the localized desk has a single owner per message', () => {
  const resources = require('../live-stage/integrations/host/assets.cjs').resources(false);
  const scenes = vm.runInNewContext(read('engine/sets.js') + '\nObject.keys(places)');
  for (const scene of scenes.filter(id => id !== 'tour')) {
    assert.ok(fs.existsSync(resources.get('/public/img/live-stage/' + scene + '.jpg')), scene);
  }
  const labels = new Map();
  const window = {StageLocale: {add(table) {
    for (const [key, row] of Object.entries(table)) {
      assert.equal(labels.has(key), false, key);
      assert.equal(row.length, require('../public/js/i18n').LOCALES.length - 1, key);
      assert.doesNotMatch([key, ...row].join(' '), /integrations\/spout|Start\.cmd|Live Stage\.exe/);
      labels.set(key, row);
    }
  }}};
  for (const name of ['desk', 'live', 'effects', 'stage', 'guide']) {
    vm.runInNewContext(read('lang-' + name + '.js'), {window});
  }
  for (const [key, expected] of Object.entries({'反覆削切':'反复削切','前後搖擺':'前后摇摆','向後翻倒':'向后翻倒','背後大字':'背后大字'})) {
    assert.equal(labels.get(key)[3], expected);
  }
  for (const key of ['等待導播台 PGM', '正在切換舞台…', 'VTS 連接埠', '直播設定']) assert.ok(labels.has(key));
});
