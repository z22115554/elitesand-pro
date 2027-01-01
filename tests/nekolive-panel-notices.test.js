'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname, '../public/js/app-donation-show.js'), 'utf8');
const cut = (start, end) => {
  const a = code.indexOf(start), b = code.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a);
  return code.slice(a, b);
};
const connected = { connected: true, account: { name: 'Test' }, needsReauth: false };
const offline = { connected: false, needsReauth: false };
const response = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
function fixture(reply) {
  const requests = [], listeners = new Map(), opened = [], logs = [];
  const element = () => ({ dataset: {}, textContent: '', addEventListener(name, fn) { this[name] = fn; } });
  const ui = { nekoState: element(), nekoNote: element(), nekoConnect: element(), nekoDisconnect: element() };
  let loc = 'en';
  const context = {
    ui, t: key => loc + ':' + key, donations: { enabled: true }, console: { warn: message => logs.push(message) },
    PinAuth: { fetchWithPin(p, options) { requests.push([p, options.method]); return reply(p, options); } },
    window: { open(url) { opened.push(url); return null; } },
    SocketClient: { on(event, fn) { listeners.set(event, fn); } },
  };
  const api = vm.runInNewContext(cut('  let neko = null;', '  function tierName(') +
    cut('  function renderNeko()', '  function applySettings(') +
    cut('  async function api(', "  SocketClient.on('overlay-show:settings'") +
    '\n({ loadNeko, renderNeko })', context);
  return { ...api, ui, requests, opened, logs, push: state => listeners.get('nekolive:status')(state),
    locale(value) { loc = value; api.renderNeko(); } };
}

test('opening an authorization page preserves the waiting note through redraw, then a confirmed healthy connection clears it', async () => {
  const f = fixture(() => response(200, { url: 'https://example.invalid/test' }));
  f.push({ ...connected, needsReauth: true });
  await f.ui.nekoConnect.click();
  assert.deepEqual(f.opened, ['https://example.invalid/test']);
  assert.match(f.ui.nekoNote.textContent, /nekoWaiting$/);
  assert.equal(f.ui.nekoConnect.disabled, false);
  f.push({ ...connected, needsReauth: true });
  f.locale('ja');
  assert.match(f.ui.nekoNote.textContent, /^ja:.*nekoWaiting$/);
  f.push(connected);
  assert.equal(f.ui.nekoConnect.hidden, true);
  assert.equal(f.ui.nekoNote.textContent, '');
});

test('known rejected or unconfirmed authorization stays visible without opening a missing URL or showing raw errors', async () => {
  for (const [status, data, key] of [
    [400, { code: 'port_not_registered', error: 'private raw content' }, 'nekoPortNotRegistered'],
    [403, { error: 'private raw content' }, 'nekoActionDenied'],
    [200, {}, 'nekoConnectUnconfirmed'],
    [500, { error: 'private raw content' }, 'nekoConnectUnconfirmed'],
  ]) {
    const f = fixture(() => response(status, data));
    f.push(offline);
    await f.ui.nekoConnect.click();
    f.renderNeko();
    assert.ok(f.ui.nekoNote.textContent.endsWith(key));
    assert.doesNotMatch(f.ui.nekoNote.textContent, /private raw/);
    assert.deepEqual(f.opened, []);
    assert.deepEqual(f.logs, key.endsWith('Unconfirmed') ? ['[NekoLive] NEKOLIVE_CONNECT_UNCONFIRMED'] : []);
  }
});

test('an unclear disconnect preserves the connection and notice until a push confirms; repeated clicks while busy only send once', async () => {
  let finish;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  f.push(connected);
  const first = f.ui.nekoDisconnect.click();
  void f.ui.nekoDisconnect.click();
  assert.deepEqual(f.requests, [['/api/nekolive/disconnect', 'POST']]);
  finish(response(200, {}));
  await first;
  assert.equal(f.ui.nekoDisconnect.hidden, false);
  assert.match(f.ui.nekoNote.textContent, /nekoDisconnectUnconfirmed$/);
  assert.deepEqual(f.logs, ['[NekoLive] NEKOLIVE_DISCONNECT_UNCONFIRMED']);
  f.push(offline);
  assert.equal(f.ui.nekoDisconnect.hidden, true);
  assert.equal(f.ui.nekoNote.textContent, '');
});

test('a read started earlier cannot replace a newer service status', async () => {
  let finish;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  const read = f.loadNeko();
  f.push(connected);
  finish(response(200, offline));
  await read;
  assert.equal(f.ui.nekoState.dataset.state, 'on');
  assert.equal(f.ui.nekoDisconnect.hidden, false);
});

test('a healthy push during authorization avoids opening a redundant page', async () => {
  let finish;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  f.push(offline);
  const action = f.ui.nekoConnect.click();
  f.push(connected);
  finish(response(200, { url: 'https://example.invalid/test' }));
  await action;
  assert.deepEqual(f.opened, []);
  assert.equal(f.ui.nekoState.dataset.state, 'on');
  assert.equal(f.ui.nekoNote.textContent, '');
});

test('a confirmed disconnect clears the old connection even without a push', async () => {
  const f = fixture(() => response(200, offline));
  f.push(connected);
  await f.ui.nekoDisconnect.click();
  assert.equal(f.ui.nekoDisconnect.hidden, true);
  assert.equal(f.ui.nekoNote.textContent, '');
});

test('new notices are available in six languages', () => {
  const i18n = require('../public/js/i18n');
  for (const key of ['nekoConnectUnconfirmed','nekoDisconnectUnconfirmed','nekoActionDenied','nekoPortNotRegistered']) {
    const labels=['zh-TW','en','ja','ko','zh-CN','es'].map(lang=>{ i18n.setLocale(lang); return i18n.t('donation.'+key); });
    assert.ok(labels.every(x=>x && x!=='donation.'+key));
    assert.equal(new Set(labels).size,6);
  }
});
