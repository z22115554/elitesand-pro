'use strict';
// 雙路音訊的觀眾／串流路走原生 <audio srcObject=MediaStream> + setSinkId（撤回 e62173bf 的
// 第二個 AudioContext 實驗：實測未改善 Windows 通訊降音，且第二個 AudioContext.setSinkId
// 對部分錄音介面／虛擬線較挑）。這裡驗證接線、裝置切換、播放／暫停與錯誤監聽都完整保留。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');


function setupClickTestVisibility() {
  // Run the real settings/category handlers and click oscillator with a small
  // DOM/AudioContext stand-in. No real audio devices or browser UI are opened.
  class Node {
    constructor(tag, id = '') {
      this.tagName = tag.toUpperCase();
      Object.assign(this, { id, dataset: {}, children: [], listeners: new Map(), value: '',
        textContent: '', hidden: false, open: true, disabled: false });
      const names = new Set();
      const toggle = (name, force = !names.has(name)) => {
        if (force) names.add(name); else names.delete(name);
        return force;
      };
      this.classList = { contains: name => names.has(name), toggle,
        add: name => toggle(name, true), remove: name => toggle(name, false) };
    }
    setAttribute(key, value) { if (key === 'type') this.type = value; }
    appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
    append(...children) { children.forEach(child => this.appendChild(child)); }
    prepend(child) { this.children.unshift(child); child.parentNode = this; }
    get firstChild() { return this.children[0]; }
    get firstElementChild() { return this.children[0]; }
    querySelector(selector) { return selector === '.general-settings-columns' ? this.columns : null; }
    querySelectorAll() { return []; }
    addEventListener(type, cb) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(cb);
    }
    dispatchEvent(event) {
      return Promise.all((this.listeners.get(event.type) || []).map(cb => cb(event)));
    }
    fire(type, detail) { return this.dispatchEvent({ type, detail, target: this, currentTarget: this }); }
  }
  const doc = new Node('html'), view = doc.appendChild(new Node('section'));
  view.columns = view.appendChild(new Node('div'));
  const card = view.columns.appendChild(new Node('details', 'dual-audio-card'));
  card.textContent = 'Audio routing test';
  const ids = new Map([[card.id, card]]);
  for (const id of ['refresh-devices', 'device-warning', 'stream-device', 'headphone-device',
    'mode-toggle', 'sync-offset', 'sync-offset-val', 'headphone-volume', 'headphone-volume-val',
    'stream-volume', 'stream-volume-val', 'click-test']) {
    ids.set('dual-audio-' + id, card.appendChild(new Node(id === 'click-test' ? 'button' : 'input')));
  }
  const no = () => {};
  const intervals = new Map(), notices = [], devices = new Node('media-devices');
  let nextTimer = 1, clicks = 0, disconnects = 0;
  const pref = { enabled: true, syncOffsetMs: 25, headphoneVolume: 1, streamVolume: 1 };
  const ctx = {
    document: { getElementById: id => ids.get(id) || null, querySelector: () => view,
      createElement: tag => new Node(tag), addEventListener: (type, cb) => doc.addEventListener(type, cb) },
    navigator: { mediaDevices: { addEventListener: (type, cb) => devices.addEventListener(type, cb),
      enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'program' }] } },
    AppShared: { getDualAudioState: () => pref, showToast: no },
    I18n: { t: key => key },
    setTimeout: no, clearTimeout: no,
    setInterval(fn, ms) { assert.equal(ms, 1000); const id = nextTimer++; intervals.set(id, fn); return id; },
    clearInterval: id => intervals.delete(id),
    MutationObserver: class { observe() {} },
    Event: class { constructor(type) { this.type = type; } },
    addEventListener: (type, cb) => doc.addEventListener('window:' + type, cb),
    dispatchEvent: event => doc.dispatchEvent(new ctx.Event('window:' + event.type)),
    stCtx: { currentTime: 5,
      createGain: () => ({ gain: { setValueAtTime: no, exponentialRampToValueAtTime: no },
        connect: no, disconnect() { disconnects++; } }),
      createOscillator: () => ({ frequency: {}, connect: no, disconnect: no, stop: no,
        start() { clicks++; } }),
    },
    stGain: {}, stInitChain: no, dualRoutingWired: true, dualBackingDelayMs: 0,
    outputDeviceProbeId: 0, desktopRouting: true, isPlaying: true, dualAudioModeEnabled: true,
    dualSinkAppliedKey: 'ready', dualSinkGeneration: 1, stLoadToken: 0, currentEntryUsesSingleOutput: () => false,
    dualHeadphoneDeviceId: 'monitor', dualStreamDeviceId: 'program', outputFault: null,
    rememberAudioOutputLabels: no, renderOutputIssue: no, dualStreamAudioEl: { pause: no },
    cancelOutroPauseFinish: no, SoundTouchEngine: { pause: no }, vocalsSTEngine: null,
    audioPlayer: { pause: no }, christmasVolume: null, updatePlayButton: no,
    SocketClient: { send: (...args) => notices.push(args) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const snippet = (text, from, until) => {
    const start = text.indexOf(from), end = text.indexOf(until, start + 1);
    assert.ok(start >= 0 && end > start, from);
    return text.slice(start, end);
  };
  vm.runInContext(snippet(source, '  let dualClickTimer =', '  // 對外入口') +
    '\nObject.assign(AppShared,{startDualAudioClickTest,stopDualAudioClickTest,isDualAudioClickTestRunning});', ctx);
  vm.runInContext(snippet(source, '  function reportOutputFault(', '  function distinctSinkIds(') +
    snippet(source, "  navigator.mediaDevices?.addEventListener?.('devicechange'", '  function ensureDualAudioRouting('), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/settings-slim.js'), 'utf8'), ctx);
  const nav = fs.readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8');
  vm.runInContext(snippet(nav, '    (function wireDualAudioRouting()', '    // 兩顆下載按鈕'), ctx);
  const find = (node, predicate) => predicate(node) ? node :
    node.children.map(child => find(child, predicate)).find(Boolean);
  const button = ids.get('dual-audio-click-test');
  const hidden = () => !card.open || card.classList.contains('sslim-off');
  return {
    hidden, pref, notices, active: () => ctx.AppShared.isDualAudioClickTestRunning(),
    selectedOutput: () => [ctx.dualHeadphoneDeviceId, ctx.dualStreamDeviceId],
    disconnects: () => disconnects, label: () => button.textContent,
    select: name => find(view, n => n.tagName === 'BUTTON' && n.dataset.sslimCat === name).fire('click'),
    search(value) { const input = find(view, n => n.tagName === 'INPUT' && n.type === 'search'); input.value = value; return input.fire('input'); },
    async click() { assert.equal(hidden(), false); assert.equal(button.disabled, false); await button.fire('click'); },
    async open(value) { card.open = value; await card.fire('toggle'); },
    tick() { for (const fn of intervals.values()) fn(); return clicks; },
    blur: () => doc.fire('window:blur'),
    leave: () => doc.fire('view:change', { view: 'player' }),
    deviceLost: () => devices.fire('devicechange'),
  };
}

test('leaving the visible dual-audio settings card stops the timer, and returning does not restart it', async () => {
  const f = setupClickTestVisibility();
  await f.select('audio');
  await f.click();
  assert.equal(f.tick(), 2);
  await f.select('privacy');
  assert.equal(f.hidden(), true);
  assert.equal(f.active(), false);
  assert.equal(f.tick(), 2);
  await f.select('audio');
  assert.equal(f.label(), 'dualAudio.clickTestStart');
  assert.equal(f.tick(), 2);
  await f.click();
  assert.equal(f.tick(), 4);
  await f.click();
  const disconnected = f.disconnects();
  await f.leave();
  assert.equal(f.disconnects(), disconnected, 'leaving after a manual stop does not disconnect twice');
  assert.equal(f.tick(), 4);
  assert.deepEqual(f.selectedOutput(), ['monitor', 'program']);
  assert.deepEqual(f.pref, { enabled: true, syncOffsetMs: 25, headphoneVolume: 1, streamVolume: 1 });
});

test('only a search that hides the card, or explicitly collapsing it, stops the click test', async () => {
  const f = setupClickTestVisibility();
  await f.select('audio');
  await f.click();
  await f.blur();
  await f.search('audio routing');
  assert.equal(f.hidden(), false);
  assert.equal(f.tick(), 2, 'a match and loss of window focus keep the test running');
  await f.search('missing match');
  assert.equal(f.hidden(), true);
  assert.equal(f.active(), false);
  assert.equal(f.tick(), 2);
  await f.search('');
  assert.equal(f.tick(), 2, 'revealing search results never restarts the timer');
  await f.click();
  await f.open(false);
  assert.equal(f.active(), false);
  assert.equal(f.tick(), 3);
  await f.open(true);
  assert.equal(f.label(), 'dualAudio.clickTestStart');
  await f.click();
  assert.equal(f.tick(), 5);
  await f.leave();
  assert.equal(f.tick(), 5, 'the original full-view exit still stops the test');
});

test('the existing output loss path still stops the click test, without another stop when hiding its card', async () => {
  const f = setupClickTestVisibility();
  await f.select('audio');
  await f.click();
  await f.deviceLost();
  assert.equal(f.active(), false);
  assert.equal(f.tick(), 1);
  assert.deepEqual(f.notices, [['play:toggle', false]]);
  const disconnected = f.disconnects();
  await f.select('overview');
  assert.equal(f.disconnects(), disconnected);
  assert.deepEqual(f.selectedOutput(), ['monitor', 'program']);
});


test('雙路音訊串流路透過 <audio srcObject> 輸出，不再建立第二個 AudioContext', () => {
  assert.doesNotMatch(source, /function createDualStreamOutput\(/, '已撤回第二個 AudioContext 包裝函式');
  const start = source.indexOf('  function ensureDualAudioRouting()');
  const end = source.indexOf('  function dualSinkKey(', start);
  assert.ok(start > 0 && end > start);
  const body = source.slice(start, end);
  assert.match(body, /dualStreamAudioEl = new Audio\(\);/);
  assert.match(body, /dualStreamAudioEl\.srcObject = dualStreamMediaDest\.stream;/);
  assert.match(body, /dualStreamAudioEl\.addEventListener\('error'/);
});

const calibrationNav = fs.readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8').replace(/\r\n/g, '\n');

function sliceBetween(text, from, to) {
  const start = text.indexOf(from);
  const stop = text.indexOf(to, start + from.length);
  assert.ok(start >= 0 && stop > start, from);
  return text.slice(start, stop);
}

function control(fields = {}) {
  const handlers = new Map();
  return {
    ...fields,
    addEventListener(name, fn) { handlers.set(name, fn); },
    trigger(name) {
      if (name === 'click' && this.disabled) return null;
      return handlers.get(name)?.();
    },
  };
}

function calibrationFixture({ desktop = true, program = 'program', probe, timersForRoutes } = {}) {
  const events = [], notices = [], timers = new Set();
  const outputs = ['monitor', 'program', 'replacement'].map((deviceId) => ({ kind: 'audiooutput', deviceId }));
  const gain = () => ({
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    outputs: new Set(), connect(to) { this.outputs.add(to); },
    disconnect(to) { if (to) this.outputs.delete(to); else this.outputs.clear(); },
  });
  const context = {
    sinkId: 'default', state: 'running', currentTime: 0, sampleRate:48000, destination: {}, createGain: gain,
    async setSinkId(id) { this.sinkId = id; },
    createOscillator() {
      return {
        frequency: {}, connect() {}, disconnect() {},
        start() { events.push([context.sinkId, stream.sinkId, stream.paused]); },
        stop() {},
      };
    },
  };
  const stream = {
    sinkId: 'default', paused: true, pause() { this.paused = true; },
    async play() { this.paused = false; },
    async setSinkId(id) { this.sinkId = id; },
  };
  const h = {
    win: new EventTarget(), desktop, probe: () => probe ? probe(outputs) : Promise.resolve(outputs),
    context, stream, gain: gain(), program,
    toast: (...args) => notices.push(args), click: control({ dataset: {} }), toggle: control({ checked: false }),
    status: control({ textContent: '', dataset: {} }),
    streamSelect: control({ value: program }), headphoneSelect: control({ value: 'monitor' }),
    every(fn) { timers.add(fn); return fn; }, clear(fn) { timers.delete(fn); },
  };
  const app = vm.runInNewContext([
    'let AppShared = {}, SocketClient = { on() {}, send() {} };',
    'let desktopRouting = h.desktop, isPlaying = false, dualAudioActive = false, dualAudioModeEnabled = false, dualRoutingWired = false;',
    'let dualSinkAppliedKey = "", dualSinkPendingKey = "", dualSinkApplyChain = Promise.resolve(), dualSinkReadyPromise = null, dualSinkGeneration = 0;',
    'let outputFault = null, routeFailure = null, vocalsDelay = null, dualHeadphoneDeviceId = "monitor", dualStreamDeviceId = h.program;',
    'const state = { playlist:[], currentTrackIndex: -1 }, stCtx = h.context, stGain = h.gain, dualStreamAudioEl = h.stream, dualHeadphoneDelay = {delayTime:{value:0}}; let dualStreamDelay = null, dualBackingDelayMs = 0;',
    'const navigator = { mediaDevices: { enumerateDevices: h.probe } }, localStorage = { setItem() {} }, setInterval = h.every, clearInterval = h.clear;',
    'const ensureDualAudioRouting = () => { dualStreamDelay ||= {}; }, stInitChain = () => {}, clearOutputIssue = () => {}, rememberAudioOutputLabels = () => {}, currentEntryUsesSingleOutput = () => false;',
    sliceBetween(source, '  function distinctSinkIds()', '  const currentEntryUsesSingleOutput'),
    sliceBetween(source, '  function dualSinkKey()', '  /** 手動同步偏移'),
    sliceBetween(source, '  let dualClickTimer = null;', '  async function setDualAudioSyncOffset'),
    'const window = { ElitesandShell: h.desktop ? {} : null, I18n: { t: key => key }, addEventListener: h.win.addEventListener.bind(h.win), dispatchEvent: h.win.dispatchEvent.bind(h.win) };',
    'let loadedTrackEntryId=null, practiceSourceEntryId=null, stReady=false, separationCompLatencySec=0;',
    sliceBetween(source, '  const practicePlaybackSubscribers', '  function subscribePracticePlaybackBoundary('),
    'const document = { getElementById(id) { return id === "dual-audio-click-status" ? h.status : h.click; }, addEventListener() {} };',
    'const toggle = h.toggle, card = { addEventListener() {} }, streamSel = h.streamSelect, headphoneSel = h.headphoneSelect; let enoughOutputs = true, pendingOutputLists = 0, outputListConfirmed = true;',
    'AppShared = { setDualAudioMode, setDualAudioDevices, getDualAudioState() { return { enabled: dualAudioModeEnabled, streamDeviceId: dualStreamDeviceId, headphoneDeviceId: dualHeadphoneDeviceId }; }, isDualAudioClickTestRunning, stopDualAudioClickTest, showToast: h.toast };',
    sliceBetween(source, '  AppShared.startDualAudioClickTest =', '  AppShared.stopDualAudioClickTest ='),
    'const syncOutputToggle = (enabled) => { toggle.checked = enabled; syncClickTestBtn(); };',
    sliceBetween(calibrationNav, '      async function pushDevices(', '      offsetSlider.addEventListener('),
    sliceBetween(calibrationNav, "      const clickTestBtn = document.getElementById('dual-audio-click-test');", '\n    })();'),
    '({ stopDualAudioClickTest, clickConnected() { return !!dualClickGain?.outputs.has(stGain); }, ready() { return dualSinkReadyPromise; }, currentSinksMatch, subscribePracticePlayback, warm:ensureDualAudioReady, songIndex() { return state.currentTrackIndex; }, route() { return routeFailure?.code ?? null; } });',
  ].join('\n'), { h, Event, setTimeout, clearTimeout, ...timersForRoutes });
  return {
    app, h, events, notices, timers,
    enable() { h.toggle.checked = true; return h.toggle.trigger('change'); },
    click() { return h.click.trigger('click'); },
    replaceProgram() { h.streamSelect.value = 'replacement'; return h.streamSelect.trigger('change'); },
  };
}

test('切回預設之前等已送出的雙路裝置變更完成，不依賴驅動依序回覆', async () => {
  const f = calibrationFixture();
  const calls = [];
  let release;
  const delay = new Promise(r => { release = r; });
  f.h.context.setSinkId = async function (id) {
    calls.push(id);
    if (id === 'monitor') await delay;
    this.sinkId = id;
  };
  await f.enable();
  const entering = f.app.ready();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls,['monitor']);
  f.h.toggle.checked = false;
  await f.h.toggle.trigger('change');
  const pending = [...calls];
  release();
  assert.equal(await entering,false);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(pending,['monitor']);
  assert.deepEqual(calls,['monitor','']);
  assert.equal(f.h.context.sinkId,'');
  assert.equal(f.h.stream.paused,true);
});

test('關閉又重開雙路：切回預設前不送舊裝置，之後採用使用者最後選擇', async () => {
  const f = calibrationFixture();
  await f.enable();
  assert.equal(await f.app.ready(), true);
  const calls = [];
  let release;
  const delay = new Promise(r => { release = r; });
  f.h.context.setSinkId = async function (id) {
    calls.push(id);
    if (id === '') await delay;
    this.sinkId = id;
  };
  f.h.toggle.checked = false;
  await f.h.toggle.trigger('change');
  f.h.headphoneSelect.value = 'replacement';
  await f.h.headphoneSelect.trigger('change');
  await f.enable();
  const ready = f.app.ready();
  await new Promise(resolve => setImmediate(resolve));
  const pending = [...calls];
  release();
  assert.equal(await ready, true);
  assert.deepEqual(pending, ['']);
  assert.deepEqual(calls, ['', 'replacement']);
  assert.equal(f.h.context.sinkId, 'replacement');
  assert.equal(f.h.stream.sinkId, 'program');
  assert.equal(f.app.songIndex(), -1);
  assert.deepEqual(f.events, []);
});

test('舊預設要求卡住，重新啟用可回報失敗且晚到的完成不會送出已放棄的切換', async () => {
  let expire, release;
  const delay = new Promise(r => { release = r; });
  const timersForRoutes = {setTimeout(fn,ms) { assert.equal(ms,5000); expire=fn; return 1; },clearTimeout() {}};
  const f = calibrationFixture({timersForRoutes});
  await f.enable();
  assert.equal(await f.app.ready(),true);
  const calls = [];
  f.h.context.setSinkId = async function (id) { calls.push(id); if (id === '') await delay; this.sinkId=id; };
  f.h.toggle.checked=false;
  await f.h.toggle.trigger('change');
  await f.enable();
  const ready=f.app.ready();
  await new Promise(resolve => setImmediate(resolve));
  expire();
  assert.equal(await ready,false);
  assert.equal(f.app.route(),'connect');
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls,['']);
  assert.equal(f.h.stream.paused,true);
  await f.h.headphoneSelect.trigger('change');
  assert.equal(await f.app.ready(),true);
  assert.deepEqual(calls,['','monitor']);
});

test('另一裝置的 play 尚未回覆也能將主播監聽切回預設', async () => {
  const f=calibrationFixture();
  let release;
  const blocked=new Promise(r=>{release=r;});
  f.h.stream.play=async function () { this.paused=false; await blocked; };
  await f.enable();
  const entering=f.app.ready();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.h.context.sinkId,'monitor');
  assert.equal(f.h.stream.paused,false);
  f.h.toggle.checked=false;
  await f.h.toggle.trigger('change');
  assert.equal(f.h.context.sinkId,'');
  assert.equal(f.h.stream.paused,true);
  release();
  assert.equal(await entering,false);
});

test('雙路測試：未選觀眾輸出，即使路由已接線也不會開始產生節拍', async () => {
  const f = calibrationFixture({ program: '' });
  await f.enable();
  await f.app.ready();
  assert.equal(f.app.route(), 'missing');
  assert.equal(f.h.stream.paused, true);
  f.click();
  assert.deepEqual(f.events, []);
  assert.equal(f.timers.size, 0);
  assert.equal(f.h.click.textContent, 'dualAudio.clickTestStart');
  assert.equal(f.h.status.textContent, 'dualAudio.clickTestChooseOutputs');
  assert.equal(f.h.status.dataset.i18n, 'dualAudio.clickTestChooseOutputs');
  assert.deepEqual(f.notices, []);
});

test('雙路測試：正在準備時不出聲，不代為開始，兩路就緒後可手動再按', async () => {
  let release;
  const awaitingDevices = new Promise((resolve) => { release = resolve; });
  const f = calibrationFixture({ probe: (list) => awaitingDevices.then(() => list) });
  await f.enable();
  const ready = f.app.ready();
  assert.ok(ready);
  assert.equal(f.h.context.sinkId, 'default');
  f.click();
  assert.deepEqual(f.events, []);
  assert.equal(f.timers.size, 0);
  assert.equal(f.h.status.textContent, 'dualAudio.clickTestWaitForOutputs');
  release();
  assert.equal(await ready, true);
  assert.equal(f.app.currentSinksMatch(), true);
  assert.equal(f.app.songIndex(), -1);
  assert.deepEqual(f.events, []);
  f.click();
  assert.deepEqual(f.events, [['monitor', 'program', false]]);
  assert.equal(f.h.status.textContent, '');
  assert.equal(f.h.status.dataset.i18n, undefined);
  assert.equal(f.h.click.textContent, 'dualAudio.clickTestStop');
  f.click();
  assert.equal(f.timers.size, 0);
  assert.equal(f.h.click.textContent, 'dualAudio.clickTestStart');
});

test('雙路測試：剛換裝置時不沿用舊輸出，失敗後也不誤啟動；可在新裝置就緒時再按', async () => {
  let change = null;
  const f = calibrationFixture({ probe: (list) => change ? change.then((available) => available ? list : list.slice(0, 2)) : Promise.resolve(list) });
  await f.enable();
  assert.equal(await f.app.ready(), true);
  let release;
  change = new Promise((resolve) => { release = resolve; });
  await f.replaceProgram();
  const ready = f.app.ready();
  assert.equal(f.h.stream.sinkId, 'program');
  f.click();
  assert.deepEqual(f.events, []);
  assert.equal(f.timers.size, 0);
  release(false);
  assert.equal(await ready, false);
  f.click();
  assert.equal(f.app.route(), 'missing');
  assert.equal(f.h.stream.sinkId, 'program');
  assert.equal(f.timers.size, 0);
  assert.deepEqual(f.events, []);
  assert.equal(f.h.status.textContent, 'dualAudio.clickTestWaitForOutputs');
  assert.deepEqual(f.notices, []);
  change = null;
  await f.replaceProgram();
  assert.equal(await f.app.ready(), true);
  assert.deepEqual(f.events, []);
  f.click();
  assert.deepEqual(f.events, [['monitor', 'replacement', false]]);
  // Once explicitly started, the existing Stop path doesn't consult readiness.
  f.h.context.sinkId = 'default';
  f.click();
  assert.equal(f.timers.size, 0);
  assert.equal(f.h.click.textContent, 'dualAudio.clickTestStart');
});

test('非桌面路徑與既有單路行為維持原樣', async () => {
  const f = calibrationFixture({ desktop: false, program: '' });
  await f.enable();
  assert.equal(await f.app.ready(), true);
  f.click();
  assert.deepEqual(f.events, [['monitor', 'default', false]]);
  assert.equal(f.timers.size, 1);
  f.click();
  assert.equal(f.timers.size, 0);
  assert.deepEqual(f.notices, []);
});

test('雙路測試的兩個原因在五個語系都能讀到不同提示', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /id="dual-audio-click-status"[^>]*role="status"[^>]*aria-atomic="true"/);
  const { catalogs } = require('../public/js/i18n.js');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const choose = catalogs[locale]['dualAudio.clickTestChooseOutputs'];
    const wait = catalogs[locale]['dualAudio.clickTestWaitForOutputs'];
    assert.ok(typeof choose === 'string' && choose.length > 0, locale + ': choose');
    assert.ok(typeof wait === 'string' && wait.length > 0, locale + ': wait');
    assert.notEqual(choose, wait);
  }
});

test('雙路音訊接線、setSinkId、播放／暫停與裝置中斷監聽完整運作', async () => {
  const start = source.indexOf('  function ensureDualAudioRouting()');
  const end = source.indexOf('  /**\n   * 將裝置切換', start);
  assert.ok(start > 0 && end > start);
  const snippet = source.slice(start, end);

  const createdNodes = [];
  const makeNode = (kind) => {
    const node = {
      kind,
      gain: { value: 1 },
      delayTime: { setTargetAtTime() {} },
      connectedTo: [],
      connect(dest) { this.connectedTo.push(dest); return dest; },
    };
    createdNodes.push(node);
    return node;
  };
  const stream = { id: 'dual-stream-1' };
  const ctxListeners = {};
  const stCtx = {
    state: 'running',
    sinkId: '',
    currentTime: 0,
    destination: { kind: 'destination' },
    createDelay: () => makeNode('delay'),
    createGain: () => makeNode('gain'),
    createMediaStreamDestination: () => {
      const dest = makeNode('mediaDest');
      dest.stream = stream;
      return dest;
    },
    async resume() { this.state = 'running'; },
    async setSinkId(id) { this.sinkId = id; },
    addEventListener(type, fn) { (ctxListeners[type] ||= []).push(fn); },
  };
  let audioEl = null;
  const audioEvents = [];
  class FakeAudio {
    constructor() {
      this.srcObject = null;
      this.sinkId = '';
      this.paused = true;
      this.error = null;
      this.listeners = {};
      audioEl = this;
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    async setSinkId(id) { audioEvents.push(['setSinkId', id]); this.sinkId = id; }
    async play() { audioEvents.push(['play']); this.paused = false; }
    pause() { audioEvents.push(['pause']); this.paused = true; }
  }

  const faults = [];
  const recordedErrors = [], practiceRoutes = [];
  const box = {
    Audio: FakeAudio,
    stCtx,
    desktopRouting: true,
    dualAudioModeEnabled: true,
    dualStreamVolume: 0.85,
    dualHeadphoneVolume: 1.1,
    dualSyncOffsetMs: 25,
    dualHeadphoneDeviceId: 'hp-dev',
    dualStreamDeviceId: 'obs-dev',
    dualStreamDelay: null,
    dualHeadphoneDelay: null,
    dualStreamGain: null,
    dualHeadphoneGain: null,
    dualStreamMediaDest: null,
    dualStreamAudioEl: null,
    dualSinkGeneration: 1,
    dualSinkAppliedKey: '',
    routeFailure: null,
    isPlaying: true,
    stInitChain: () => true,
    applyDualSyncOffset: () => {},
    rememberAudioOutputLabels: () => {},
    recordDualSinkError: (role, stage, name) => recordedErrors.push({ role, stage, name }),
    reportOutputFault: (issue) => faults.push(issue),
    notifyPracticePlayback: () => practiceRoutes.push([stCtx.sinkId,audioEl.sinkId]),
    navigator: {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: 'audiooutput', deviceId: 'hp-dev', label: 'Headphones' },
          { kind: 'audiooutput', deviceId: 'obs-dev', label: 'OBS Line' },
        ],
      },
    },
  };

  const run = vm.runInNewContext(
    `${snippet}\n({ ensureDualAudioRouting, applyDualDeviceSinksNow, dualSinkKey })`,
    box,
  );
  run.ensureDualAudioRouting();
  assert.ok(audioEl, '應建立 Audio 實例');
  assert.equal(audioEl.srcObject, stream, '串流路必須接到 MediaStreamDestination.stream');
  assert.equal(box.dualStreamGain.gain.value, 0.85);
  assert.equal(box.dualHeadphoneGain.gain.value, 1.1);
  assert.ok(box.dualHeadphoneGain.connectedTo.includes(stCtx.destination));
  assert.ok(box.dualStreamGain.connectedTo.includes(box.dualStreamMediaDest));

  const ready = await run.applyDualDeviceSinksNow(1, run.dualSinkKey());
  assert.equal(ready, true);
  assert.equal(stCtx.sinkId, 'hp-dev');
  assert.equal(audioEl.sinkId, 'obs-dev');
  assert.equal(audioEl.paused, false);
  assert.deepEqual(audioEvents, [['pause'], ['setSinkId', 'obs-dev'], ['play']]);
  assert.deepEqual(practiceRoutes,[['hp-dev','obs-dev']]);

  // 播放中 <audio> 觸發 error 時必須正確回報 program 連線故障
  audioEl.error = { code: 3 };
  for (const fn of audioEl.listeners.error || []) fn();
  assert.deepEqual(faults.map((f) => ({ ...f })), [{ code: 'connect', role: 'program' }]);
  assert.deepEqual(recordedErrors, [{ role: 'program', stage: 'event', name: 'MediaError_3' }]);
});

test('重新選裝置要先在設定頁顯示雙路卡片，再捲動並聚焦，不自動列舉裝置', () => {
  const start = source.indexOf("  issueSelect?.addEventListener('click'");
  const end = source.indexOf("  issueContinue?.addEventListener('click'", start);
  assert.ok(start >= 0 && end > start);
  let click, frame;
  const steps = [];
  const card = { open: false, scrollIntoView() { assert.equal(this.open, true); steps.push('scroll'); } };
  const refresh = {
    focus() { steps.push('focus'); doc.activeElement = this; },
    getClientRects() { return this.hidden ? [] : [{}]; },
    scrollIntoView() { steps.push('keep-visible'); },
  };
  const doc = {
    querySelector: selector => selector === '.nav-item[data-nav="general"]' ? { click() { steps.push('general'); } } : null,
    getElementById: id => ({ 'dual-audio-card': card, 'dual-audio-refresh-devices': refresh })[id],
    dispatchEvent(event) { assert.equal(event.detail.target, card); steps.push(event.type); },
  };
  vm.runInNewContext(source.slice(start, end), {
    issueSelect: { addEventListener(name, fn) { if (name === 'click') click = fn; } },
    CustomEvent, document: doc, requestAnimationFrame(fn) { frame = fn; },
  });
  click();
  assert.deepEqual(steps, ['general', 'ui:reveal', 'scroll', 'focus']);
  frame();
  assert.equal(steps.at(-1), 'keep-visible');
  click();
  doc.activeElement = {};
  frame();
  assert.equal(steps.at(-1), 'focus', '焦點已移走就不再捲回音訊卡片');
  click();
  refresh.hidden = true;
  frame();
  assert.equal(steps.at(-1), 'focus', '已切到其他頁面時不再捲動');
});

test('觀眾伴奏避讓只接串流端。切歌、裝置重接與校正會還原，無法排程時維持直通', () => {
  const wiring = sliceBetween(source, '  function ensureDualAudioRouting()', '  function dualSinkKey(');
  const expose = sliceBetween(source, '  AppShared.setAudienceVocalFocus =', '  AppShared.setDualAudioHeadphoneVolume');
  function fixture(failure) {
    const node = () => ({
      links: [], connect(dest) { this.links.push(dest); }, disconnect(dest) { this.links = this.links.filter(n => dest && n !== dest); },
    });
    const scheduled = [];
    const eq = { ...node(), frequency: {}, Q: {}, gain: {
      cancelScheduledValues() { scheduled.length = 0; },
      setValueAtTime(db, time) { scheduled.push([db, time]); },
      linearRampToValueAtTime(db, time) {
        if (failure === 'ramp') throw Error('automation unavailable');
        scheduled.push([db, time]);
      },
    } };
    const env = {
      window: new EventTarget(), AppShared: {}, Audio: EventTarget,
      desktopRouting: failure !== 'web', stInitChain() {}, applyDualSyncOffset() {},
      dualStreamDelay: null, dualSyncOffsetMs: 0, dualStreamVolume: 0.8, dualHeadphoneVolume: 0.4,
      dualAudioModeEnabled: true, dualAudioActive: true, dualRoutingWired: true,
      dualSinkAppliedKey: 'ready', isPlaying: true, isSeeking: false, stActive: () => true,
      isDualAudioClickTestRunning: () => false, outputFault: null, routeFailure: null,
      stCtx: { currentTime: 10, state: 'running', destination: {},
        createDelay: () => ({ ...node(), delayTime: {} }), createGain: () => ({ ...node(), gain: {} }),
        createMediaStreamDestination: node,
        createBiquadFilter() { if (failure === 'create') throw Error('unavailable'); return eq; },
      },
    };
    vm.runInNewContext(wiring + expose, env);
    env.ensureDualAudioRouting();
    return { env, eq, scheduled, focus: env.AppShared.setAudienceVocalFocus };
  }

  const { env, eq, scheduled, focus } = fixture();
  assert.deepEqual(env.dualStreamGain.links, [eq]);
  assert.deepEqual(eq.links, [env.dualStreamMediaDest]);
  assert.deepEqual(env.dualHeadphoneGain.links, [env.stCtx.destination]);
  assert.deepEqual([eq.type, eq.frequency.value, eq.Q.value, eq.gain.value], ['peaking', 2400, 0.9, 0]);
  focus(false);
  assert.equal(scheduled.length, 0);
  focus(true);
  assert.deepEqual(scheduled.slice(0, 3), [[0, 10], [-2.5, 10.035], [-2.5, 10.65]]);
  assert.ok(Math.abs(scheduled[3][1] - 10.83) < 1e-6 && scheduled[3][0] === 0);
  for (const reset of [
    () => env.window.dispatchEvent(new Event('track:loaded')),
    () => env.dualStreamAudioEl.dispatchEvent(new Event('pause')),
    () => { env.isDualAudioClickTestRunning = () => true; focus(true); },
  ]) {
    focus(true);
    reset();
    assert.deepEqual(scheduled, [[0, 10]]);
  }
  env.isDualAudioClickTestRunning = () => false;
  for (const field of ['dualAudioModeEnabled', 'dualAudioActive', 'dualRoutingWired', 'isPlaying', 'dualSinkAppliedKey']) {
    env[field] = false;
    focus(true);
    assert.deepEqual(scheduled, [[0, 10]]);
    env[field] = true;
  }
  assert.deepEqual([env.dualStreamGain.gain.value, env.dualHeadphoneGain.gain.value], [0.8, 0.4]);
  focus(true);
  env.stCtx.currentTime = 10.2;
  focus(false);
  const released = scheduled.slice();
  env.stCtx.currentTime = 10.3;
  focus(false);
  assert.ok(Math.abs(released.at(-1)[1] - 10.38) < 1e-6);
  assert.deepEqual(scheduled, released, '連續停唱通知不拖長釋放');
  for (const failure of ['create', 'ramp', 'web']) {
    const f = fixture(failure);
    f.focus(true);
    f.focus(true);
    assert.deepEqual(f.env.dualStreamGain.links, [f.env.dualStreamMediaDest]);
    assert.deepEqual(f.eq.links, []);
  }
});

test('修音對齊只延後觀眾那一路：耳機不變、滑桿與存檔不變、校正兩路時暫停', () => {
  const body = sliceBetween(source, '  // 送給觀眾的歌聲因修音而變晚時', '  // 對外入口（UI 接線在 public/js/nav.js');
  const wiring = sliceBetween(source, '  function ensureDualAudioRouting()', '  function dualSinkKey(');
  const timing = sliceBetween(source, '  AppShared.getStreamDelayMs =', '  AppShared.getPlaybackPositionMs =');
  const ramps = [], offsets = [], clicks = [];
  const node = () => ({ links: [], connect(dest) { this.links.push(dest); }, disconnect() { this.links = []; } });
  function createDelay(limit) {
    return { ...node(), limit, delayTime: { value: 0, setTargetAtTime(v) { offsets.push(v); this.value = v; } } };
  }
  function gain() {
    return { ...node(), gain: {
      value: 1, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {},
      linearRampToValueAtTime(v, t) { ramps.push([this.value, v, t]); this.value = v; },
    } };
  }
  const env = {
    dualSyncOffsetMs: 0, dualStreamDelay: null, dualRoutingWired: true, stGain: gain(), stInitChain() {},
    dualStreamVolume: 1, dualHeadphoneVolume: 1, Audio: class {}, desktopRouting: false, AppShared: {}, stActive: () => true,
    stCtx: { currentTime: 1, createDelay, createGain: gain, createMediaStreamDestination: node,
      createOscillator: () => ({ ...node(), frequency: {}, start(t) { clicks.push(t); }, stop() {} }) },
    setInterval: () => 7, clearInterval() {}, Event, window: { dispatchEvent() {} },
  };
  vm.runInNewContext(wiring + body + timing, env);
  env.setAudienceBackingDelay(35); // 還沒接上雙路時先記住，接上才套用
  env.ensureDualAudioRouting();
  const [direct, hold] = env.dualStreamDelay.links;
  const [delayed] = hold.links;
  assert.equal(hold.delayTime.value, 0.035);
  assert.deepEqual(direct.links, [env.dualStreamGain]);
  assert.deepEqual(delayed.links, [env.dualStreamGain]);
  const streamMs = () => Math.round(env.AppShared.getStreamDelayMs());
  for (const [offset, program, monitor] of [[0, 35, 0], [-180, 215, 0], [120, 35, 120], [-1000, 1035, 0]]) {
    env.applyDualSyncOffset(offset);
    assert.deepEqual([streamMs(), env.dualHeadphoneDelay.delayTime.value * 1000, env.dualSyncOffsetMs], [program, monitor, offset]);
    assert.ok(env.dualStreamDelay.delayTime.value <= env.dualStreamDelay.limit);
  }
  env.applyDualSyncOffset(-180);
  offsets.length = 0;
  env.startDualAudioClickTest();
  assert.equal(streamMs(), 180);
  assert.deepEqual(ramps, [[0, 1, 1.02], [1, 0, 1.02]]);
  assert.deepEqual(clicks, [1.02], '第一聲也在交叉淡化結束後發出');
  env.setAudienceBackingDelay(0);
  env.setAudienceBackingDelay(35);
  assert.equal(streamMs(), 180, '校正途中改修音設定仍不補償');
  env.stopDualAudioClickTest();
  assert.equal(streamMs(), 215);
  assert.deepEqual(ramps.slice(2), [[1, 0, 1.02], [0, 1, 1.02]]);
  env.dualRoutingWired = false;
  assert.equal(streamMs(), 0);
  env.dualRoutingWired = true;
  env.ensureDualAudioRouting();
  assert.equal(streamMs(), 215);
  assert.equal(env.dualStreamDelay.links[1], hold, '重接時沿用原本的固定延遲');
  delayed.gain.value = 0.4;
  direct.gain.value = 0.6;
  assert.equal(streamMs(), 194, '歌詞路徑在切換中依音量權重回報延後量');
  env.setAudienceBackingDelay(0);
  assert.equal(streamMs(), 180);
  assert.deepEqual(ramps.slice(-2), [[0.6, 1, 1.02], [0.4, 0, 1.02]]);
  assert.deepEqual(offsets, [], '開關修音及校正只調整音量，不滑動任何延遲');
  assert.equal(hold.delayTime.value, 0.035);
  assert.doesNotMatch(body.slice(0, body.indexOf('手動同步偏移')), /localStorage/);
  assert.ok(env.dualStreamDelay.limit >= 1 && hold.limit >= 0.2, '兩個延遲節點分別容納手動與自動上限');
});

function makeDualAudioDevicePicker(devices, storage = new Map([
  ['vk-dual-audio-mode', '1'],
  ['vk-dual-audio-stream-device', 'stream-1'],
  ['vk-dual-audio-headphone-device', 'monitor-1'],
])) {
  let outputs = devices;
  let enumerationFails = false;
  const controls = new Map();
  const node = (id) => {
    if (!controls.has(id)) {
      const listeners = {};
      const select = id === 'dual-audio-stream-device' || id === 'dual-audio-headphone-device';
      let value = '';
      controls.set(id, {
        dataset: {}, checked: false, disabled: select, hidden: false, textContent: '',
        children: [],
        get value() { return value; },
        set value(next) { value = select && !this.children.some((child) => child.value === next) ? '' : String(next); },
        addEventListener(type, callback) { listeners[type] = callback; },
        appendChild(child) { this.children.push(child); if (select && this.children.length === 1) this.value = child.value; },
        replaceChildren() { this.children.length = 0; if (select) this.value = ''; },
        dispatch(type) { return listeners[type]?.({ currentTarget: this, target: this }); },
      });
    }
    return controls.get(id);
  };
  const calls = [];
  const streamPath = {
    sinkId: '',
    async setSinkId(id) { calls.push(['stream', id]); this.sinkId = id; },
    async play() { calls.push(['stream-play']); },
    pause() { calls.push(['stream-pause']); },
  };
  const monitorPath = {
    state: 'running', sinkId: '',
    async setSinkId(id) { calls.push(['monitor', id]); this.sinkId = id; },
  };
  const box = {
    document: { getElementById: node, createElement: () => ({}), addEventListener() {} },
    window: { I18n: { t: key => key }, addEventListener() {} },
    navigator: { mediaDevices: {
      enumerateDevices: async () => {
        if (enumerationFails) throw new Error('synthetic device enumeration unavailable');
        return outputs.map(deviceId => ({ kind: 'audiooutput', deviceId, label: deviceId }));
      },
      getUserMedia: async () => ({ getTracks: () => [{ stop() { calls.push(['stop-temp-input']); } }] }),
    } },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    stCtx: monitorPath, dualStreamAudioEl: streamPath,
    desktopRouting: true, dualSinkGeneration: 0, dualSinkAppliedKey: '', dualSinkPendingKey: '',
    dualSinkApplyChain: Promise.resolve(false), dualSinkReadyPromise: null,
    ensureDualAudioRouting() {}, isPlaying: false, routeFailure: null,
    clearOutputIssue() { box.routeFailure = null; },
    recordDualSinkError() {}, rememberAudioOutputLabels() {}, notifyPracticePlayback() {},
    requestPlayback(value) { calls.push(['request-playback', value]); },
    currentEntryUsesSingleOutput: () => false,
    wireDualRouting(value) { calls.push(['routing', value]); },
    AppShared: { showToast() {} },
  };
  const nav = fs.readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8').replace(/\r\n/g, '\n');
  const block = (text, from, until) => {
    const begin = text.indexOf(from);
    const end = text.indexOf(until, begin);
    assert.ok(begin >= 0 && end > begin, from);
    return text.slice(begin, end);
  };
  const bridge = vm.runInNewContext([
    block(source, '  let dualAudioModeEnabled = false;', '  let dualStreamDelay ='),
    block(source, '  function dualSinkKey() {', '  /** 雙路歌曲真正起播前'),
    block(source, '  async function setDualAudioDevices(', '  async function setDualAudioSyncOffset('),
    block(source, '  function getDualAudioState() {', '  /** 供問題回報'),
    '({ setDualAudioDevices, getDualAudioState, applyDualDeviceSinks, setPlaying() { dualAudioActive = isPlaying = true; } });',
  ].join('\n'), box);
  Object.assign(box.AppShared, bridge);
  let pending;
  box.ensureDualAudioReady = ({ force }) => {
    calls.push(['warm', force]);
    pending = bridge.applyDualDeviceSinks({ force });
    return pending;
  };
  vm.runInNewContext(block(nav, '(function wireDualAudioRouting()', '    // 兩顆下載按鈕'), box);
  const selectors = {
    stream: node('dual-audio-stream-device'),
    monitor: node('dual-audio-headphone-device'),
  };
  return {
    storage, calls, selectors, bridge,
    issue: () => box.routeFailure && ({ ...box.routeFailure }),
    refresh: () => node('dual-audio-refresh-devices').dispatch('click'),
    outputs(next) { outputs = next; },
    failEnumeration() { enumerationFails = true; },
    async choose(role, value) {
      const select = selectors[role];
      assert.equal(select.disabled, false);
      assert.ok(select.children.some(option => option.value === value), value);
      select.value = value;
      await select.dispatch('change');
      return pending;
    },
  };
}

for (const [missing, changed] of [['stream', 'monitor'], ['monitor', 'stream']]) {
  test(`選擇${changed}裝置不清除未列出的${missing}裝置`, async () => {
    const fixture = makeDualAudioDevicePicker(['default', changed + '-1', changed + '-2']);
    await fixture.refresh();
    assert.equal(fixture.selectors[missing].value, '', '缺少的裝置不應顯示成已連接');
    assert.equal(fixture.selectors[changed].value, changed + '-1');

    assert.equal(await fixture.choose(changed, changed + '-2'), false, '少一路仍不能送出雙路音訊');
    assert.deepEqual(fixture.issue(), { code: 'missing', role: missing === 'stream' ? 'program' : 'monitor' });
    assert.deepEqual(fixture.calls, [['stop-temp-input'], ['routing', true], ['warm', true]]);

    const available = [missing + '-1', changed + '-1', changed + '-2'];
    fixture.outputs(available);
    await fixture.refresh();
    assert.equal(fixture.selectors[missing].value, missing + '-1', '同一個裝置回來時應自動恢復選取');
    assert.equal(fixture.selectors[changed].value, changed + '-2');
    const reopened = makeDualAudioDevicePicker(available, fixture.storage);
    await reopened.refresh();
    assert.equal(reopened.selectors[missing].value, missing + '-1', '重開後也應保留這項偏好');
    assert.equal(reopened.selectors[changed].value, changed + '-2');
  });
}

test('雙路仍須有不同裝置、可手動選空，且唯一修改時保留正式重接流程', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  for (const id of ['dual-audio-stream-device', 'dual-audio-headphone-device']) {
    const select = html.match(new RegExp('<select id="' + id + '"[^>]*>(.*?)</select>'))?.[1];
    assert.match(select, /<option value="" data-i18n="dualAudio\.selectPlaceholder">/);
  }
  const fixture = makeDualAudioDevicePicker(['stream-1', 'monitor-1', 'monitor-2']);
  await fixture.refresh();
  fixture.bridge.setPlaying();
  assert.equal(await fixture.choose('monitor', 'monitor-2'), true);
  assert.deepEqual(fixture.calls, [
    ['stop-temp-input'], ['request-playback', false], ['routing', true], ['warm', true],
    ['stream-pause'], ['monitor', 'monitor-2'], ['stream', 'stream-1'], ['stream-play'],
  ]);

  fixture.calls.length = 0;
  assert.equal(await fixture.choose('monitor', 'stream-1'), false);
  assert.deepEqual(fixture.issue(), { code: 'same', role: 'monitor' });
  assert.deepEqual(fixture.calls, [['request-playback', false], ['routing', true], ['warm', true]]);

  assert.equal(await fixture.choose('stream', ''), false);
  assert.equal(fixture.storage.get('vk-dual-audio-stream-device'), '');
  assert.equal(fixture.storage.get('vk-dual-audio-headphone-device'), 'stream-1');
  assert.deepEqual(fixture.issue(), { code: 'missing', role: 'program' });

  // The existing bridge also still supports explicitly applying both IDs.
  await fixture.bridge.setDualAudioDevices({ streamDeviceId: 'stream-1', headphoneDeviceId: 'monitor-1' });
  const state = fixture.bridge.getDualAudioState();
  assert.equal(state.streamDeviceId, 'stream-1');
  assert.equal(state.headphoneDeviceId, 'monitor-1');

  await fixture.refresh();
  assert.equal(await fixture.choose('monitor', ''), false);
  assert.equal(fixture.storage.get('vk-dual-audio-headphone-device'), '');
  assert.equal(fixture.storage.get('vk-dual-audio-stream-device'), 'stream-1');
  assert.deepEqual(fixture.issue(), { code: 'missing', role: 'monitor' });

  fixture.failEnumeration();
  await fixture.refresh();
  assert.equal(fixture.selectors.stream.value, 'stream-1');
  assert.equal(fixture.selectors.monitor.value, '');
  assert.equal(fixture.storage.get('vk-dual-audio-stream-device'), 'stream-1');
  assert.equal(fixture.storage.get('vk-dual-audio-headphone-device'), '');
});

async function dualPracticeProfiles() {
  const Calibration = require('../public/js/practice/practice-calibration');
  const f = calibrationFixture();
  await f.enable(); assert.equal(await f.app.ready(), true);
  const observed = [];
  let saved;
  const profiles = Calibration.createProfiles({ save: value => { saved = value; } });
  const devices = ['monitor', 'program', 'replacement'].map(deviceId => ({ kind:'audiooutput', deviceId }));
  f.app.subscribePracticePlayback(s => {
    observed.push(JSON.parse(s.outputSignature));
    assert.equal(s.playing, false);
    profiles.select({ micId:'mic-a', outputId:Calibration.outputIdentity(s.outputSignature,devices),
      sampleRate:48000, contextSampleRate:s.contextSampleRate, route:s.outputSignature });
  });
  assert.equal(profiles.state().ms,120);
  assert.equal(profiles.remember(170,'manual'),true);
  return { f, profiles, observed, saved:()=>saved };
}

test('paused practice receives the confirmed dual monitor and program identity, not the previous profile', async () => {
  const {f,profiles,observed,saved}=await dualPracticeProfiles();
  const original=saved().profiles[0].key, token=profiles.token();
  f.h.headphoneSelect.value='replacement';
  await f.h.headphoneSelect.trigger('change'); assert.equal(await f.app.ready(),true);
  assert.equal(f.h.context.sinkId,'replacement');
  assert.equal(profiles.state().ms,120);
  assert.equal(profiles.remember(200,'acoustic',token),false);
  assert.equal(profiles.remember(370,'manual'),true);
  f.h.headphoneSelect.value='monitor';
  await f.h.headphoneSelect.trigger('change'); assert.equal(await f.app.ready(),true);
  assert.equal(profiles.state().ms,170);
  assert.equal(saved().profiles.find(p=>p.key===original).ms,170);
  await f.replaceProgram(); assert.equal(await f.app.ready(),true);
  assert.equal(profiles.state().ms,120, 'the program route is also part of the existing profile identity');
  assert.deepEqual(observed,[
    ['monitor',true,'monitor','program',0],
    ['replacement',true,'replacement','program',0],
    ['monitor',true,'monitor','program',0],
    ['monitor',true,'monitor','replacement',0],
  ]);
  await f.app.warm(); // warm route shortcut, no notification
  await f.h.streamSelect.trigger('change'); assert.equal(await f.app.ready(),true);
  assert.equal(observed.length,4,'an already confirmed and unchanged pair is not reannounced');
  assert.deepEqual(f.events,[],'no song or test click was sent');
});

test('partial dual route failure cannot announce success; completed retry can', async () => {
  const {f,profiles,observed,saved}=await dualPracticeProfiles();
  const original=saved().profiles[0].key;
  const play=f.h.stream.play.bind(f.h.stream);
  f.h.stream.play=async()=>{throw Error('fixture program denied')};
  f.h.headphoneSelect.value='replacement';
  await f.h.headphoneSelect.trigger('change');
  assert.equal(await f.app.ready(),false);
  assert.equal(f.app.route(),'connect');
  assert.equal(f.h.context.sinkId,'replacement','the physical monitor write may already have happened');
  assert.equal(f.h.stream.sinkId,'program');
  assert.equal(observed.length,1,'unconfirmed mixed route is not reported as a finished change');
  assert.equal(profiles.state().ms,170);
  assert.equal(saved().profiles[0].key,original);
  f.h.stream.play=play;
  await f.h.headphoneSelect.trigger('change');assert.equal(await f.app.ready(),true);
  assert.equal(observed.length,2,'retry first confirms the two new sinks even if their physical ids already match');
  assert.deepEqual(observed.at(-1),['replacement',true,'replacement','program',0]);
  assert.equal(profiles.state().ms,120);
  assert.equal(saved().profiles[0].ms,170);
});

test('a superseded dual monitor write never publishes the abandoned device pair', async () => {
  const {f,observed,profiles}=await dualPracticeProfiles();
  let enter,release;
  const entered=new Promise(r=>{enter=r}), gate=new Promise(r=>{release=r});
  const set=f.h.context.setSinkId.bind(f.h.context);
  f.h.context.setSinkId=async id=>{
    if(id==='replacement'){enter();await gate}
    await set(id);
  };
  f.h.headphoneSelect.value='replacement';
  await f.h.headphoneSelect.trigger('change');const old=f.app.ready();await entered;
  f.h.headphoneSelect.value='monitor';f.h.streamSelect.value='replacement';
  await f.h.headphoneSelect.trigger('change');await f.h.streamSelect.trigger('change');const next=f.app.ready();
  release();
  assert.equal(await old,false);assert.equal(await next,true);
  assert.deepEqual(observed,[
    ['monitor',true,'monitor','program',0],
    ['monitor',true,'monitor','replacement',0],
  ]);
  assert.equal(profiles.state().ms,120);
  assert.equal(f.h.context.sinkId,'monitor');
  assert.equal(f.h.stream.sinkId,'replacement');
});

function enableRoutingFixture({ desktop = true, enabled = false, monitor = 'a', program = 'a' } = {}) {
  let saved = { enabled, headphoneDeviceId: monitor, streamDeviceId: program };
  let readDevices = async () => ['a', 'b'].map(device => ({ kind: 'audiooutput', deviceId: device, label: device.toUpperCase() }));
  let enumerations = 0;
  const seen = new Map(), changes = [], toasts = [];
  function node(id) {
    if (seen.has(id)) return seen.get(id);
    const select = id === 'dual-audio-headphone-device' || id === 'dual-audio-stream-device';
    const children = [], listeners = new Map();
    let value = '';
    const elem = {
      checked: false, disabled: select || id === 'dual-audio-mode-toggle', hidden: false, children,
      get value() { return value; },
      set value(next) { value = select && !children.some(child => child.value === next) ? '' : String(next); },
      get selectedOptions() { return children.filter(child => child.value === value); },
      replaceChildren() { children.length = 0; value = ''; },
      appendChild(child) { children.push(child); },
      addEventListener(type, handler) { listeners.set(type, handler); },
      fire(type) { return listeners.get(type)?.({ target: elem, currentTarget: elem }); },
    };
    seen.set(id, elem);
    return elem;
  }
  const begin = calibrationNav.indexOf('(function wireDualAudioRouting()');
  const end = calibrationNav.indexOf('    // 兩顆下載按鈕', begin);
  assert.ok(begin >= 0 && end > begin);
  vm.runInNewContext(calibrationNav.slice(begin, end), {
    window: {
      ...(desktop ? { ElitesandShell: {} } : {}),
      I18n: { t: (key, vars) => vars ? key + ':' + vars.name : key },
    },
    AppShared: {
      getDualAudioState: () => saved,
      setDualAudioMode(value) { changes.push(value); saved = { ...saved, enabled: value }; },
      setDualAudioDevices(fields) { saved = { ...saved, ...fields }; },
      showToast(message, type) { toasts.push([message, type]); },
    },
    document: {
      getElementById: id => id.startsWith('dual-audio-click-') ? null : node(id),
      createElement: () => ({}),
    },
    navigator: { mediaDevices: {
      getUserMedia: async () => ({ getTracks: () => [] }),
      enumerateDevices: () => { enumerations++; return readDevices(); },
    } },
  });
  const toggle = node('dual-audio-mode-toggle');
  const headphone = node('dual-audio-headphone-device'), stream = node('dual-audio-stream-device');
  return {
    toggle, changes, toasts, headphone, stream, enumerations: () => enumerations,
    refreshButton: node('dual-audio-refresh-devices'),
    readDevices(fn) { readDevices = fn; },
    changeSaved(fields) { saved = { ...saved, ...fields }; },
    refresh: () => node('dual-audio-refresh-devices').fire('click'),
    async turn(value) {
      assert.equal(toggle.disabled, false);
      toggle.checked = value;
      await toggle.fire('change');
    },
  };
}

test('裝置偵測期間與完成後均使用當前語言的按鈕文字，列舉失敗也會復原', async () => {
  const f = enableRoutingFixture();
  for (const fail of [false, true]) {
    f.readDevices(async () => {
      if (fail) throw new Error('unavailable');
      return [];
    });
    const refreshing = f.refresh();
    assert.equal(f.refreshButton.textContent, 'dualAudio.detecting');
    await refreshing;
    assert.equal(f.refreshButton.textContent, 'dualAudio.refreshDevices');
    assert.equal(f.refreshButton.disabled, false);
    assert.equal(f.stream.children[0].textContent, 'dualAudio.chooseOutput');
  }
});

test('桌面從關閉開啟雙路時，已確認同裝置會保留原本路由並顯示原警告', async () => {
  const f = enableRoutingFixture();
  await f.refresh();
  assert.equal(f.headphone.value, 'a');
  assert.equal(f.stream.value, 'a');
  await f.turn(true);
  assert.deepEqual(f.changes, [], '不能進入儲存或換路的橋接');
  assert.equal(f.toggle.checked, false);
  assert.equal(f.toggle.disabled, false, '修正選擇後可以再按');
  assert.equal(f.enumerations(), 1, '不新增裝置請求');
  assert.deepEqual(f.toasts.at(-1), ['dualAudio.issue.same:A', 'warning']);
  f.stream.value = 'b';
  await f.stream.fire('change');
  await f.turn(true);
  assert.deepEqual(f.changes, [true]);
  assert.equal(f.toggle.checked, true);
});

test('同裝置的舊啟用狀態仍能關閉，非桌面沿用原來行為', async () => {
  for (const [options, value] of [[{ enabled: true }, false], [{ desktop: false }, true]]) {
    const f = enableRoutingFixture(options);
    await f.refresh();
    await f.turn(value);
    assert.deepEqual(f.changes, [value]);
    assert.equal(f.toggle.checked, value);
  }
});

test('已開時編輯同裝置仍送到原裝置處理，沒有新增啟用呼叫或警告', async () => {
  const f = enableRoutingFixture({ enabled: true, program: 'b' });
  await f.refresh();
  f.stream.value = 'a';
  await f.stream.fire('change');
  assert.deepEqual(f.changes, []);
  assert.equal(f.toggle.checked, true);
  assert.equal(f.toasts.some(([key]) => key.startsWith('dualAudio.issue.same')), false);
});

test('空白、已不在清單或顯示與已存值不一致，沿用現有開啟流程', async () => {
  for (const [options, mutate] of [
    [{ monitor: '' }, false],
    [{ monitor: 'unlisted' }, false],
    [{}, true],
  ]) {
    const f = enableRoutingFixture(options);
    assert.equal(f.toggle.disabled, true, '尚未列出前原本不可開啟');
    await f.refresh();
    if (mutate) f.changeSaved({ streamDeviceId: 'b' });
    await f.turn(true);
    assert.deepEqual(f.changes, [true]);
    assert.equal(f.toasts.some(([key]) => key.startsWith('dualAudio.issue.same')), false);
  }
});

test('重新列舉失敗或仍在等待時不以舊清單攔截', async () => {
  const failed = enableRoutingFixture();
  await failed.refresh();
  failed.readDevices(async () => { throw new Error('synthetic unavailable'); });
  await failed.refresh();
  await failed.turn(true);
  assert.deepEqual(failed.changes, [true]);

  const pending = enableRoutingFixture();
  await pending.refresh();
  let started, complete;
  const startedPromise = new Promise(resolve => { started = resolve; });
  pending.readDevices(() => new Promise(resolve => { complete = resolve; started(); }));
  const refresh = pending.refresh();
  await startedPromise;
  await pending.turn(true);
  complete(['a', 'b'].map(device => ({ kind: 'audiooutput', deviceId: device, label: device })));
  await refresh;
  assert.deepEqual(pending.changes, [true]);
  assert.equal(pending.enumerations(), 2);
});

test('既有同裝置提示在六語明確保留所選裝置名稱', () => {
  const { catalogs } = require('../public/js/i18n.js');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const label = catalogs[locale]['dualAudio.issue.same'];
    assert.ok(label.includes('{name}'), locale);
  }
});

test('entering playback mode retires live calibration clicks on both routes, independently of the song', async () => {
  const panel = fs.readFileSync(path.join(__dirname, '../public/js/player-mode.js'), 'utf8');
  const switchApi = require('../public/js/player-mode-switch');
  for (const entry of ['button', 'server', 'rejected-after-show']) {
    const f = calibrationFixture(), events = [], noop = () => {};
    const flushSeconds = n => { for (let i = 0; i < n; i++) for (const cb of f.timers) cb(); };
    const song = entry === 'button';
    const apply = vm.runInNewContext([
      'let mode = "live";',
      sliceBetween(panel, '  function applyMode(', '  const switcher ='),
      'applyMode',
    ].join('\n'), {
      window: { AppShared: { isPlaying: () => song, stopDualAudioClickTest: f.app.stopDualAudioClickTest },
        PlayerModeSwitch: switchApi, AppBgm: { syncWithPlayback: active => events.push('bgm:' + active) } },
      document: { body: { classList: { toggle: noop } }, getElementById: () => ({ click: () => events.push('pause-live') }) },
      renderSwitch: noop, renderAll: noop, reconcile: noop, stopAudio: noop, cancelJobs: noop,
      transition: { go: noop }, setFull: noop, localStorage: { setItem: noop }, MODE_KEY: 'mode',
    });
    const switcher = switchApi.createModeSwitch({ apply, send: async mode => ({ ok: entry !== 'rejected-after-show', mode }) });
    await f.enable(); assert.equal(await f.app.ready(), true); f.click(); flushSeconds(1);
    assert.equal(f.app.clickConnected(), true); assert.equal(f.events.length, 2);
    const original = [...f.h.gain.outputs]; assert.equal(original.length, 2);
    await switcher.request('invalid'); switcher.fromServer('live'); // never left settings
    assert.equal(f.timers.size, 1);
    if (entry === 'server') switcher.fromServer('player'); else await switcher.request('player');
    flushSeconds(3); assert.equal(f.events.length, 2, entry + ': no further oscillator starts');
    assert.equal(f.app.clickConnected(), false); assert.equal(f.timers.size, 0);
    assert.equal(f.h.click.textContent, 'dualAudio.clickTestStart');
    assert.deepEqual([...f.h.gain.outputs], original); // program fanout remains wired
    assert.equal(f.h.stream.paused, false); assert.equal(f.app.currentSinksMatch(), true);
    assert.equal(events.filter(x => x === 'pause-live').length, song ? 1 : 0);
    switcher.fromServer('live'); flushSeconds(2); assert.equal(f.events.length, 2); // no auto-restart, even on rollback
    f.click(); flushSeconds(1); assert.equal(f.events.length, 4);
    assert.deepEqual(f.events.at(-1), ['monitor','program',false]); f.click();
  }
});
