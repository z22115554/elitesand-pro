'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createOverlayShow } = require('../server/services/overlay-show');

const root = path.join(__dirname, '..');
const raw = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const panel = raw('public/js/app-alert-show.js');
const handler = raw('server/routes/handlers/overlay-show.js');
const i18n = raw('public/js/i18n.js');

function handlers(service, clientType = 'controller') {
  const callbacks = {}, mod = { exports: {} };
  vm.runInNewContext(handler, { module: mod, require: () => ({}) });
  mod.exports({}, { clientType, on: (event, fn) => { callbacks[event] = fn; } }, { getOverlayShow: () => service });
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

function client() {
  const start = panel.indexOf('  let obsTestPending =');
  const fallbackStart = panel.indexOf('  function testOnObs()');
  const end = panel.indexOf('  // ─── 開關視窗', fallbackStart);
  assert.ok(fallbackStart >= 0 && end > fallbackStart);
  const obsTest = {};
  const pending = [], notices = [];
  const trigger = vm.runInNewContext(panel.slice(start < 0 ? fallbackStart : start, end) + '\ntestOnObs;', {
    ui: { obsTest }, selected: { tier: 'g1', variant: 0 }, tierMin: () => 1, previewName: () => 'Fixture',
    SocketClient: { sendWithCallback(type, data, callback) { pending.push({ type, data, callback }); } },
    toast: (...args) => notices.push(args),
    t: (key) => key,
  });
  return { trigger, obsTest, pending, notices };
}

test('試播按鈕等回覆，排隊時不顯示 OBS 成功；舊格式仍顯示接受且請核對', () => {
  const f = client();
  f.trigger(); f.trigger();
  assert.equal(f.pending.length, 1);
  assert.equal(f.obsTest.disabled, true);
  f.pending[0].callback({ ok: true, queued: true });
  assert.equal(f.obsTest.disabled, false);
  f.trigger();
  f.pending[1].callback({ ok: true });
  assert.deepEqual(f.notices, [['alertShow.obsTestQueued', 'info'], ['alertShow.obsTestSent', 'info']]);
});

test('服務沒起來和試播未被接受各有提示；斷線／逾時不重複全域提示或重送', () => {
  const f = client();
  for (const code of ['OVERLAY_TEST_UNAVAILABLE', 'OVERLAY_TEST_INVALID', 'OVERLAY_TEST_NOT_ACCEPTED']) {
    f.trigger();
    f.pending.at(-1).callback({ ok: false, code, error: 'raw private detail' });
  }
  for (const code of ['DISCONNECTED', 'TIMEOUT']) {
    f.trigger();
    f.pending.at(-1).callback(null, { code });
  }
  assert.equal(f.pending.length, 5);
  assert.equal(f.obsTest.disabled, false);
  assert.deepEqual(f.notices, [['alertShow.obsTestUnavailable', 'warning'], ['alertShow.obsTestNotAccepted', 'warning'],
    ['alertShow.obsTestNotAccepted', 'warning']]);
});

test('試播接受狀態和排隊提示為五語，文案不聲稱已送達 OBS', () => {
  for (const key of ['obsTestSent', 'obsTestQueued', 'obsTestUnavailable', 'obsTestNotAccepted']) {
    const label = "'alertShow." + key + "': ";
    const line = i18n.split('\n').find(l => l.includes(label));
    assert.ok(line);
    const messages = vm.runInNewContext(line.trim().slice(label.length, -1));
    assert.equal(messages.length, 5);
    assert.doesNotMatch(messages.join(' '), /已送到 OBS|Sent to OBS/);
  }
});
