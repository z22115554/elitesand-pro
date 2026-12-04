const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-public-requests.js'), 'utf8');
function panel() {
  const listeners = new Map(), socket = new Map(), sent = [];
  const list = { innerHTML: '', addEventListener: (type, fn) => listeners.set(type, fn) };
  const request = { requestId: 'req-1', note: '留言', title: '稻香' };
  vm.runInNewContext(source, {
    SharedUtils: { escapeHtml: String },
    document: { getElementById: id => id === 'public-request-pending-list' ? list : null },
    window: { addEventListener() {} },
    AppShared: { showToast() {} },
    SocketClient: {
      on: (name, callback) => socket.set(name, callback),
      connected: () => false,
      sendWithCallback: (name, payload, callback) => sent.push({ name, payload, callback }),
    },
  });
  const row = { dataset: { requestId: request.requestId } };
  const emit = (type, selector, data) => listeners.get(type)({
    target: { closest: query => query === '[data-request-id]' ? row : query === selector ? data : null },
  });
  const snapshot = requests => socket.get('public-request:list')(requests);
  snapshot([request]);
  return {
    request, snapshot, list, sent,
    check: () => emit('change', '[data-postcard-toggle]', { checked: true }),
    click: action => emit('click', '[data-action]', { dataset: { action } }),
    checked: () => /data-postcard-toggle checked/.test(list.innerHTML),
  };
}

test('failed public approval keeps the checked postcard on a restored request and on retry', () => {
  const p = panel();
  p.check();
  p.click('approve-next');
  assert.equal(p.sent[0].payload.postcard, true);
  assert.match(p.list.innerHTML, /disabled/);
  p.snapshot([]);
  p.snapshot([p.request]);
  p.sent[0].callback({ ok: false, error: 'Playlist full' });
  assert.equal(p.checked(), true);
  assert.doesNotMatch(p.list.innerHTML, /disabled/);
  p.click('approve-end');
  assert.equal(p.sent[1].payload.postcard, true);
  p.sent[1].callback({ ok: true });
  assert.equal(p.checked(), false);
});

test('a disconnected public approval releases the row and keeps the selection', () => {
  const p = panel();
  p.check();
  p.click('approve-next');
  p.sent[0].callback(null, { code: 'DISCONNECTED' });
  assert.equal(p.checked(), true);
  assert.doesNotMatch(p.list.innerHTML, /disabled/);
});

test('a request removed by another panel does not retain its postcard selection', () => {
  const p = panel();
  p.check();
  p.snapshot([]);
  p.snapshot([p.request]);
  assert.equal(p.checked(), false);
});
