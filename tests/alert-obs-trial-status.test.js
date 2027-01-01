'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createOverlayShow } = require('../server/services/overlay-show');
const registerOverlayShowHandlers = require('../server/routes/handlers/overlay-show');

const root = path.join(__dirname, '..');
const raw = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const panel = raw('public/js/app-alert-show.js');
const i18n = raw('public/js/i18n.js');

function handlers(service, clientType = 'controller') {
  const callbacks = {};
  registerOverlayShowHandlers({}, { clientType, on: (event, fn) => { callbacks[event] = fn; } }, { getOverlayShow: () => service });
  return callbacks;
}

function request(testHandler, payload = { kind: 'alert', tier: 'g1', variant: 0 }) {
  let result;
  testHandler(payload, (value) => { result = JSON.parse(JSON.stringify(value)); });
  return result;
}

test('真試播佇列分開已排隊與已開始派發，但不宣稱 OBS 播放', () => {
  const events = [];
  const service = createOverlayShow({
    store: { load: () => null, save() {} },
    timers: { setTimeout: () => 1, clearTimeout() {} },
    emit: (event) => { events.push(event); },
  });
  const testHandler = handlers(service)['overlay-show:test'];
  assert.deepEqual(request(testHandler), { ok: true, queued: false });
  assert.deepEqual(request(testHandler), { ok: true, queued: true });
  assert.equal(events.filter(event => event === 'overlay-show:play').length, 1);
  assert.equal(service.snapshot().queued, 1);
  assert.equal(request(testHandler, { kind: 'alert', tier: 'not-a-tier' }).code, 'OVERLAY_TEST_NOT_ACCEPTED');
  assert.deepEqual(request(testHandler, { kind: 'postcard' }), { ok: true });
  assert.equal(handlers(service, 'display')['overlay-show:test'], undefined);
  assert.equal(request(handlers(null)['overlay-show:test']).code, 'OVERLAY_TEST_UNAVAILABLE');
});

test('緊急隱藏會清除全部待播試播，解除時只恢復真正的待播通知', () => {
  const plays = [];
  const service = createOverlayShow({
    store: { load: () => null, save() {} },
    timers: { setTimeout: () => 1, clearTimeout() {} },
    emit(event, data) { if (event === 'overlay-show:play') plays.push(data); },
  });
  service.updateSettings({ alerts: { subEnabled: true } });
  const trial = handlers(service)['overlay-show:test'];
  assert.ok(request(trial, { kind: 'raid' }).ok);
  for (const payload of [{ kind: 'postcard' }, { kind: 'donation', tier: 'd2' }, { kind: 'alert', tier: 'sub' }, { kind: 'raid' }]) {
    assert.ok(request(trial, payload).ok);
  }
  const sub = service.handleSupport({ type: 'sub', eventId: 'keep-me', name: 'Viewer' });
  assert.ok(sub.ok);
  service.setHidden(true);
  assert.equal(request(trial, { kind: 'postcard' }).code, 'OVERLAY_TEST_HIDDEN');
  assert.equal(service.snapshot().queued, 0);
  assert.equal(service.status().waiting, 1);
  service.setHidden(false);
  assert.equal(service.snapshot().active.id, sub.id);
  service.skip();
  assert.deepEqual(plays.map(p => p.kind), ['raid', 'alert']);
});

test('舞台自然謝幕只取消尚無中繼資料的待播音效，不截短已出聲的尾音', async () => {
  const noop = () => {};
  let frame;
  let audio;
  const ctx = { setTransform: noop, clearRect: noop };
  const win = {
    document: { getElementById: () => ({ getContext: () => ctx }), fonts: { load: noop } },
    location: { origin: 'http://localhost', search: '' }, addEventListener: noop, URLSearchParams,
    P: {}, VARS: { sub: [{}] }, DUR: 3.2, ready: Promise.resolve(),
    setTier: noop, setLang: noop, setName: noop, draw: noop, setTimeout: noop,
    performance: { now: () => 0 }, requestAnimationFrame(cb) { frame = cb; return 1; }, cancelAnimationFrame: noop,
    Audio: class {
      constructor() { audio = this; this.currentTime = 0; this.readyState = 0; this.played = { length: 0 }; }
      play() { this.paused = false; }
      pause() { this.paused = true; }
    },
  };
  win.window = win.parent = win;
  vm.runInNewContext(raw('public/alert-show/stage.js'), win);
  const start = async (id) => {
    win.__alertStage.play({ id, tier: 'sub', volume: 0.7 });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(audio.paused, false);
    return audio;
  };
  const pending = await start('late');
  const finish = frame;
  finish(3200);
  assert.equal(pending.paused, true);
  const tail = await start('next');
  tail.readyState = 4; tail.currentTime = 1; tail.played.length = 1;
  finish(3400); // 上一場晚到的回呼不得停掉下一場
  frame(3200);
  assert.equal(tail.paused, false);
  const skipped = await start('skip');
  win.__alertStage.stop();
  assert.equal(skipped.paused, true);
});

function client(confirm = () => true) {
  const start = panel.indexOf('  let obsTestPending =');
  const fallbackStart = panel.indexOf('  async function testOnObs()');
  const end = panel.indexOf('  // ─── 開關視窗', fallbackStart);
  assert.ok(fallbackStart >= 0 && end > fallbackStart);
  const obsTest = {};
  const pending = [], notices = [];
  const trigger = vm.runInNewContext(panel.slice(start < 0 ? fallbackStart : start, end) + '\ntestOnObs;', {
    window: { AppShared: { confirmBroadcast: confirm } }, previewLabel: () => 'Gift · Preview', ui: { obsTest }, selected: { tier: 'g1', variant: 0 }, tierMin: () => 1, previewName: () => 'Fixture',
    SocketClient: { sendWithCallback(type, data, callback) { pending.push({ type, data, callback }); } },
    toast: (...args) => notices.push(args),
    t: (key) => key,
  });
  return { trigger, obsTest, pending, notices };
}

test('取消 OBS 試播時不送出事件，按鈕仍可使用', async () => {
  const prompts = [];
  const f = client(message => { prompts.push(message); return false; });
  await f.trigger();
  assert.deepEqual(prompts, ['Gift · Preview']);
  assert.equal(f.pending.length, 0);
  assert.ok(!f.obsTest.disabled);
  assert.deepEqual(f.notices, []);
});

test('試播按鈕等回覆，排隊時不顯示 OBS 成功；舊格式仍顯示接受且請核對', async () => {
  const f = client();
  await Promise.all([f.trigger(), f.trigger()]);
  assert.equal(f.pending.length, 1);
  assert.equal(f.obsTest.disabled, true);
  f.pending[0].callback({ ok: true, queued: true });
  assert.equal(f.obsTest.disabled, false);
  await f.trigger();
  f.pending[1].callback({ ok: true });
  assert.deepEqual(f.notices, [['alertShow.obsTestQueued', 'info'], ['alertShow.obsTestSent', 'info']]);
});

test('服務沒起來和試播未被接受各有提示；斷線／逾時不重複全域提示或重送', async () => {
  const f = client();
  for (const code of ['OVERLAY_TEST_UNAVAILABLE', 'OVERLAY_TEST_INVALID', 'OVERLAY_TEST_NOT_ACCEPTED']) {
    await f.trigger();
    f.pending.at(-1).callback({ ok: false, code, error: 'raw private detail' });
  }
  for (const code of ['DISCONNECTED', 'TIMEOUT']) {
    await f.trigger();
    f.pending.at(-1).callback(null, { code });
  }
  assert.equal(f.pending.length, 5);
  assert.equal(f.obsTest.disabled, false);
  assert.deepEqual(f.notices, [['alertShow.obsTestUnavailable', 'warning'], ['alertShow.obsTestNotAccepted', 'warning'],
    ['alertShow.obsTestNotAccepted', 'warning']]);
});

test('試播接受狀態和排隊提示為六語，文案不聲稱已送達 OBS', () => {
  for (const key of ['obsTestSent', 'obsTestQueued', 'obsTestUnavailable', 'obsTestNotAccepted']) {
    const label = "'alertShow." + key + "': ";
    const line = i18n.split('\n').find(l => l.includes(label));
    assert.ok(line);
    const messages = vm.runInNewContext(line.trim().slice(label.length, -1));
    assert.equal(messages.length, 6);
    assert.doesNotMatch(messages.join(' '), /已送到 OBS|Sent to OBS|Enviado a OBS/i);
  }
});

function variantPanel(settings) {
  const start = panel.indexOf('  function toggleVariant(');
  const end = panel.indexOf('  function applyPreset(', start);
  assert.ok(start >= 0 && end > start);
  const requests = [];
  const notices = [];
  const toggle = vm.runInNewContext(panel.slice(start, end) + '\ntoggleVariant;', {
    settings, t: (key) => key, toast: (...args) => notices.push(args),
    send: (patch, done) => requests.push({ patch: JSON.parse(JSON.stringify(patch)), done }),
  });
  const tier = require('../public/alert-show/catalog.json').tiers.find((entry) => entry.id === 'g1');
  return { toggle: (index, checked) => toggle(tier, index, { checked }), requests, notices };
}

test('two viewers of the same settings can disable different alert variants without overwriting each other', () => {
  const snapshots = [];
  const service = createOverlayShow({ store: { load: () => null, save: (settings) => snapshots.push(settings) } });
  const twoPanels = [variantPanel(service.getSettings()), variantPanel(service.getSettings())];
  const write = handlers(service)['overlay-show:settings:update'];
  function update({ patch, done }) { const result = request(write, patch); done?.(result.settings); return result; }
  twoPanels.forEach((panel, index) => panel.toggle(index, false));
  twoPanels.forEach((panel) => update(panel.requests[0]));
  assert.deepEqual(service.getSettings().alerts.off, ['g1:0', 'g1:1']);
  assert.equal(snapshots.at(-1).alerts.variantChange, undefined, 'only the legacy array is persisted');

  const latest = variantPanel(service.getSettings());
  latest.toggle(0, true);
  update(latest.requests[0]);
  assert.deepEqual(service.getSettings().alerts.off, ['g1:1']);
});

test('the server rejects disabling the last available variant without enabling a different variant', () => {
  const catalog = require('../public/alert-show/catalog.json');
  const g1Count = catalog.tiers.find((t) => t.id === 'g1').variants.length;
  const initialOff = [];
  for (let i = 0; i < g1Count - 2; i++) initialOff.push(`g1:${i}`);
  const service = createOverlayShow({ store: { load: () => null, save() {} } });
  service.updateSettings({ alerts: { off: [...initialOff, 'r1:1'] } });
  const a = variantPanel(service.getSettings()), b = variantPanel(service.getSettings());
  a.toggle(g1Count - 2, false);
  b.toggle(g1Count - 1, false);
  const write = handlers(service)['overlay-show:settings:update'];
  for (const f of [a, b]) {
    const { patch, done } = f.requests[0];
    const response = request(write, patch);
    done?.(response.settings);
  }
  assert.deepEqual(service.getSettings().alerts.off, [...initialOff, `g1:${g1Count - 2}`, 'r1:1']);
  assert.deepEqual(a.notices, []);
  assert.deepEqual(b.notices, [['alertShow.keepOne', 'error']]);
  const beforeInvalid = service.getSettings().alerts.off;
  const ignored = service.updateSettings({ alerts: { variantChange: { tier: 'g1', index: String(g1Count - 1), enabled: false } } });
  assert.deepEqual(ignored.alerts.off, beforeInvalid);
});

function facePanel() {
  const requests = [], rendered = [], errors = [];
  let timer;
  const code = panel.slice(panel.indexOf('  function send('), panel.indexOf('  function load()'))
    + panel.slice(panel.indexOf('  function setFace('), panel.indexOf("  ui.faceCanvas.addEventListener('click'"));
  const actions = vm.runInNewContext(code + `
    let faceDraft = null, faceDirty = false, faceTimer = 0;
    const character = () => ({ face: faceDraft || settings.alerts.character.face });
    ({ setFace, clear() { faceDraft = null; faceDirty = false; } });
  `, {
    settings: createOverlayShow({ store: { load: () => null, save() {} } }).getSettings(),
    renderFace() {}, postToStage() {}, syncCharacterToStage() {},
    render: (s) => rendered.push(s), toast: (s) => errors.push(s), t: (key) => key,
    clearTimeout() { timer = null; }, setTimeout(fn) { timer = fn; return 1; },
    SocketClient: { sendWithCallback(event, data, ack) { requests.push({ data, ack }); } },
  });
  return { ...actions, requests, rendered, errors, flush() { const fn = timer; timer = null; fn?.(); } };
}

test('臉部定位的早一筆回覆不吞掉還在等候送出的下一筆', () => {
  const service = createOverlayShow({ store: { load: () => null, save() {} } });
  const update = handlers(service)['overlay-show:settings:update'];
  const p = facePanel();
  p.setFace({ x: 0.496 }); p.flush();
  const first = request(update, p.requests[0].data);
  p.setFace({ y: 0.18 });
  p.requests[0].ack(first);
  p.flush();
  const last = request(update, p.requests[1].data);
  p.requests[1].ack(last);
  assert.deepEqual(service.getSettings().alerts.character.face, { x: 0.496, y: 0.18, s: 0.12 });
  assert.deepEqual(p.rendered, [last.settings]);
});

test('定位已更換時不回填舊值，失效草稿的計時器也不再寫入', () => {
  const p = facePanel();
  p.setFace({ s: 0.16 }); p.flush();
  p.setFace({ s: 0.22 });
  p.requests[0].ack({ ok: false });
  p.flush(); p.clear();
  p.requests[1].ack({ ok: true, settings: {} });
  p.setFace({ x: 0.37 }); p.clear(); p.flush();
  assert.equal(p.requests.length, 2);
  assert.deepEqual(p.rendered, []);
  assert.deepEqual(p.errors, []);
  p.setFace({ s: 0.15 }); p.flush();
  p.requests[2].ack({ ok: false });
  assert.deepEqual(p.errors, ['overlayShow.saveFailed']);
});
