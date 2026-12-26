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

function calibrationFixture({ desktop = true, program = 'program', probe } = {}) {
  const events = [], notices = [], timers = new Set();
  const outputs = ['monitor', 'program', 'replacement'].map((deviceId) => ({ kind: 'audiooutput', deviceId }));
  const gain = () => ({
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    connect() {}, disconnect() {},
  });
  const context = {
    sinkId: 'default', state: 'running', currentTime: 0, destination: {}, createGain: gain,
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
    desktop, probe: () => probe ? probe(outputs) : Promise.resolve(outputs),
    context, stream, gain: gain(), program,
    toast: (...args) => notices.push(args), click: control({ dataset: {} }), toggle: control({ checked: false }),
    status: control({ textContent: '', dataset: {} }),
    streamSelect: control({ value: program }), headphoneSelect: control({ value: 'monitor' }),
    every(fn) { timers.add(fn); return fn; }, clear(fn) { timers.delete(fn); },
  };
  const app = vm.runInNewContext([
    'let desktopRouting = h.desktop, isPlaying = false, dualAudioActive = false, dualAudioModeEnabled = false, dualRoutingWired = false;',
    'let dualSinkAppliedKey = "", dualSinkPendingKey = "", dualSinkApplyChain = Promise.resolve(), dualSinkReadyPromise = null, dualSinkGeneration = 0;',
    'let outputFault = null, routeFailure = null, vocalsDelay = null, dualHeadphoneDeviceId = "monitor", dualStreamDeviceId = h.program;',
    'const state = { currentTrackIndex: -1 }, stCtx = h.context, stGain = h.gain, dualStreamAudioEl = h.stream, dualHeadphoneDelay = {}; let dualStreamDelay = null;',
    'const navigator = { mediaDevices: { enumerateDevices: h.probe } }, localStorage = { setItem() {} }, setInterval = h.every, clearInterval = h.clear;',
    'const ensureDualAudioRouting = () => { dualStreamDelay ||= {}; }, stInitChain = () => {}, clearOutputIssue = () => {}, rememberAudioOutputLabels = () => {}, currentEntryUsesSingleOutput = () => false;',
    sliceBetween(source, '  function distinctSinkIds()', '  const currentEntryUsesSingleOutput'),
    sliceBetween(source, '  function dualSinkKey()', '  /** 手動同步偏移'),
    sliceBetween(source, '  let dualClickTimer = null;', '  async function setDualAudioSyncOffset'),
    'const window = { ElitesandShell: h.desktop ? {} : null, I18n: { t: key => key }, addEventListener() {}, dispatchEvent() {} };',
    'const document = { getElementById(id) { return id === "dual-audio-click-status" ? h.status : h.click; }, addEventListener() {} };',
    'const toggle = h.toggle, card = { addEventListener() {} }, streamSel = h.streamSelect, headphoneSel = h.headphoneSelect; let enoughOutputs = true;',
    'const AppShared = { setDualAudioMode, setDualAudioDevices, getDualAudioState() { return { enabled: dualAudioModeEnabled, streamDeviceId: dualStreamDeviceId, headphoneDeviceId: dualHeadphoneDeviceId }; }, isDualAudioClickTestRunning, stopDualAudioClickTest, showToast: h.toast };',
    sliceBetween(source, '  AppShared.startDualAudioClickTest =', '  AppShared.stopDualAudioClickTest ='),
    'const syncOutputToggle = (enabled) => { toggle.checked = enabled; syncClickTestBtn(); };',
    sliceBetween(calibrationNav, '      async function pushDevices(', '      offsetSlider.addEventListener('),
    sliceBetween(calibrationNav, "      const clickTestBtn = document.getElementById('dual-audio-click-test');", '\n    })();'),
    '({ ready() { return dualSinkReadyPromise; }, currentSinksMatch, songIndex() { return state.currentTrackIndex; }, route() { return routeFailure?.code ?? null; } });',
  ].join('\n'), { h, Event });
  return {
    app, h, events, notices, timers,
    enable() { h.toggle.checked = true; return h.toggle.trigger('change'); },
    click() { return h.click.trigger('click'); },
    replaceProgram() { h.streamSelect.value = 'replacement'; return h.streamSelect.trigger('change'); },
  };
}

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
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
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
  const recordedErrors = [];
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

test('修音對齊只延後觀眾那一路：耳機不變、滑桿與存檔不變、校正兩路時暫停', () => {
  const body = sliceBetween(source, '  // 送給觀眾的歌聲因修音而變晚時', '  // 對外入口（UI 接線在 public/js/nav.js');
  const node = () => ({ value: null, delayTime: { setTargetAtTime(v) { this.owner.value = Math.round(v * 1000); } } });
  const stream = node(), headphones = node();
  stream.delayTime.owner = stream; headphones.delayTime.owner = headphones;
  const gain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} });
  const env = {
    dualSyncOffsetMs: 0, dualStreamDelay: null, dualHeadphoneDelay: null, dualRoutingWired: true, stGain: gain(), stInitChain() {},
    stCtx: { currentTime: 1, createGain: gain, createOscillator: () => ({ ...gain(), frequency: {}, start() {}, stop() {} }) },
    setInterval: () => 7, clearInterval() {}, Event, window: { dispatchEvent() {} },
  };
  vm.runInNewContext(body, env);
  env.setAudienceBackingDelay(35); // 還沒接上雙路時先記住，接上才套用
  Object.assign(env, { dualStreamDelay: stream, dualHeadphoneDelay: headphones });
  for (const [offset, program, monitor] of [[0, 35, 0], [-180, 215, 0], [120, 35, 120], [-1000, 1035, 0]]) {
    env.applyDualSyncOffset(offset);
    assert.deepEqual([stream.value, headphones.value, env.dualSyncOffsetMs], [program, monitor, offset]);
  }
  env.applyDualSyncOffset(-180);
  env.startDualAudioClickTest();
  assert.equal(stream.value, 180);
  env.stopDualAudioClickTest();
  assert.equal(stream.value, 215);
  env.setAudienceBackingDelay(0);
  assert.equal(stream.value, 180);
  assert.doesNotMatch(body.slice(0, body.indexOf('手動同步偏移')), /localStorage/);
  const room = Number(source.match(/dualStreamDelay = stCtx\.createDelay\(([\d.]+)\)/)[1]);
  assert.ok(room >= 1.2, '延遲節點要容得下手動上限加自動對齊');
});
