'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-style-sync.js'), 'utf8');
const i18n = require('../public/js/i18n');
const syntheticUrl = 'http://192.168.20.15:1234/controller';

function fixture() {
  const requests = [], copies = [], autofocus = [], viewListeners = new Map();
  const document = {
    activeElement: null,
    querySelectorAll: () => [],
    getElementById: id => elements[id] || null,
    addEventListener(name, callback) { viewListeners.set(name, callback); },
  };
  function node(hidden = false) {
    const callbacks = [], attrs = new Map();
    const n = {
      hidden, textContent: '', dataset: {},
      addEventListener(name, callback) { if (name === 'click') callbacks.push(callback); },
      setAttribute: (name, value) => attrs.set(name, value),
      removeAttribute: name => attrs.delete(name),
      getAttribute: name => attrs.get(name) ?? null,
      click() { callbacks.forEach(fn => fn({ target: this })); },
      focus(opts) { document.activeElement = this; autofocus.push([this, opts]); },
    };
    return n;
  }
  const ids = ['lan-info-loading', 'lan-info-body', 'lan-info-error', 'lan-info-no-address', 'lan-info-lookup-error',
    'lan-info-url', 'lan-info-qr', 'lan-info-retry', 'copy-lan-url', 'start-controller-pairing'];
  const elements = {};
  for (const id of ids) {
    const tag = html.match(new RegExp('<[^>]+\\sid="' + id + '"[^>]*>'))?.[0];
    if (tag) elements[id] = node(/\shidden(?=[\s>])/u.test(tag));
  }
  elements['lan-info-url'].textContent = '—';
  const dom = {
    btnStyle: node(), romanizationMode: node(), btnRomanization: node(),
    lanInfoLoading: elements['lan-info-loading'], lanInfoBody: elements['lan-info-body'],
    lanInfoError: elements['lan-info-error'], lanInfoUrl: elements['lan-info-url'],
    lanInfoQr: elements['lan-info-qr'], copyLanUrl: elements['copy-lan-url'],
  };
  const window = { location: { origin: 'http://127.0.0.1:1234' }, addEventListener() {}, dispatchEvent() {} };
  vm.runInNewContext(source, {
    window, document, URL, Event, AppShared: { dom }, StylePresets: { getStyleNames: () => [] },
    SocketClient: { on() {}, send() { assert.fail('unexpected socket command'); } },
    navigator: { clipboard: { writeText: async url => { copies.push(url); } } },
    setTimeout() {},
    fetch(url, options) {
      if (url === '/api/access/status') return Promise.resolve({ ok: true, json: async () => ({ sourceToken: '' }) });
      assert.equal(url, '/api/lan-info', 'LAN discovery must not call pairing or any other route');
      return new Promise((resolve, reject) => requests.push({ options, resolve, reject }));
    },
  });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  async function respond(index, data, mode = 'OK') {
    if (mode === 'NETWORK') requests[index].reject(new Error('synthetic transport failure'));
    else requests[index].resolve({ ok: mode !== 'HTTP', json: async () => {
      if (mode === 'JSON') throw new SyntaxError('synthetic response was not JSON');
      return data;
    } });
    await flush();
  }
  return {
    document, elements, requests, copies, autofocus, respond, flush,
    openSettings: () => viewListeners.get('view:change')?.({ detail: { view: 'general' } }),
  };
}

test('ready on startup uses a single read, displayed URL copies once, no background refresh', async () => {
  const f = fixture();
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].options, undefined);
  await f.respond(0, { controllerUrl: syntheticUrl, qrDataUrl: 'unused' });
  assert.equal(f.elements['lan-info-loading'].hidden, true);
  assert.equal(f.elements['lan-info-body'].hidden, false);
  assert.equal(f.elements['lan-info-error'].hidden, true);
  assert.equal(f.elements['lan-info-qr'].src, undefined, 'ordinary read cannot generate a pairing QR');
  f.elements['copy-lan-url'].click();
  f.openSettings();
  await f.flush();
  assert.deepEqual(f.copies, [syntheticUrl]);
  assert.equal(f.requests.length, 1);
  assert.equal(f.autofocus.length, 0);
});

test('startup without a LAN address can explicitly retry once per request without reloading the panel', async () => {
  const f = fixture();
  await f.respond(0, { controllerUrl: null });
  const retry = f.elements['lan-info-retry'];
  assert.ok(retry, 'the unavailable card needs an actual Retry button');
  assert.equal(f.elements['lan-info-no-address'].hidden, false);
  assert.equal(f.elements['lan-info-lookup-error'].hidden, true);
  f.openSettings();
  assert.equal(f.requests.length, 1, 'entering a view is not an automatic retry');
  f.document.activeElement = retry;
  retry.click();
  retry.click();
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[1].options.cache, 'no-store');
  assert.equal(retry.getAttribute('aria-disabled'), 'true');
  assert.equal(f.elements['lan-info-loading'].hidden, false);
  assert.equal(f.elements['lan-info-no-address'].hidden, true);
  await f.respond(1, { controllerUrl: syntheticUrl, qrDataUrl: 'unused' });
  assert.equal(f.elements['lan-info-url'].textContent, syntheticUrl);
  assert.equal(f.elements['lan-info-body'].hidden, false, 'pairing button becomes normally available without sending any command');
  assert.equal(f.elements['lan-info-error'].hidden, true);
  assert.equal(f.elements['lan-info-qr'].src, undefined, 'ordinary status cannot overwrite an existing pairing image');
  assert.equal(f.document.activeElement, f.elements['copy-lan-url']);
  assert.equal(f.autofocus[0][1].preventScroll, true);
  retry.click();
  assert.equal(f.requests.length, 2, 'a settled ready panel cannot issue retry or overwrite a new user flow');
});

test('failed reads do not say no adapter, explicit retry stays available; separate focus stays untouched', async () => {
  for (const mode of ['NETWORK', 'HTTP', 'JSON', 'OK']) {
    const f = fixture();
    await f.respond(0, { unexpected: true }, mode);
    assert.equal(f.elements['lan-info-error'].hidden, false);
    assert.equal(f.elements['lan-info-no-address']?.hidden, true, mode);
    assert.equal(f.elements['lan-info-lookup-error']?.hidden, false, mode);
    const retry = f.elements['lan-info-retry'];
    assert.equal(retry.getAttribute('aria-disabled'), null);
    retry.click();
    await f.respond(1, { controllerUrl: null });
    assert.equal(f.elements['lan-info-no-address'].hidden, false);
    assert.equal(f.elements['lan-info-lookup-error'].hidden, true);
    assert.equal(f.elements['lan-info-body'].hidden, true);
    assert.equal(retry.getAttribute('aria-disabled'), null);
    f.document.activeElement = { id: 'settings-search' };
    retry.click();
    await f.respond(2, { controllerUrl: syntheticUrl });
    assert.equal(f.elements['lan-info-body'].hidden, false);
    assert.equal(f.document.activeElement.id, 'settings-search');
    assert.equal(f.autofocus.length, 0);
  }
});

test('the actual Settings card names Retry and the unread response in six locales', () => {
  assert.ok(/<button[^>]+id="lan-info-retry"[^>]+type="button"[^>]+data-i18n="system\.lanRetry"/.test(html), 'missing Retry button label');
  assert.ok(/role="status"[^>]*>[\s\S]{0,500}id="lan-info-lookup-error"[^>]+data-i18n="system\.lanLookupFailed"/.test(html), 'missing lookup-failure status');
  for (const key of ['system.lanRetry', 'system.lanLookupFailed']) {
    const values = new Set();
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
      i18n.setLocale(locale, { persist: false, updateQuery: false });
      const label = i18n.t(key);
      assert.notEqual(label, key, locale + ' ' + key);
      values.add(label);
    }
    assert.equal(values.size, 6);
  }
  i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
});
