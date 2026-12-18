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
