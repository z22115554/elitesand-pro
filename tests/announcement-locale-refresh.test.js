'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-announcements.js'), 'utf8');
function makeElement() {
  return {
    children: [], hidden: true, disabled: false, textContent: '',
    classList: { toggle() {} }, removeAttribute() {},
    replaceChildren() { this.children = []; },
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); },
    addEventListener(event, fn) { this['on' + event] = fn; },
    click() { if (!this.disabled) this.onclick?.(); },
    querySelector(selector) {
      return this.children.flatMap(child => [child.className === selector.slice(1) ? child : child.querySelector(selector)]).find(Boolean);
    },
  };
}

function fixture() {
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, makeElement());
    return nodes.get(id);
  };
  const handlers = {};
  const w = {
    addEventListener(event, fn) { handlers[event] = fn; },
    dispatchEvent(event) { handlers[event.type]?.(event); },
    Event: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
  };
  const requests = [], toasts = [], actions = [], replies = [];
  let timer, locale = 'zh-TW';
  w.I18n = { current: () => locale, t: (key, vars) => locale + ':' + key + (vars?.date || ''), translate: text => locale + ':' + text };
  w.AppShared = { showToast: (...args) => toasts.push(args) };
  w.addEventListener('announcements:actions', event => actions.push(event.detail));
  w.setTimeout = start => { timer = start; };
  w.fetch = async (url, options) => {
    requests.push([url, options.method || 'GET']);
    if (options.method === 'POST') return { ok: true };
    const next = replies.shift();
    return next || { ok: false, json: async () => ({ error: 'offline' }) };
  };
  vm.runInNewContext(source, { window: w, AppShared: w.AppShared,
    CustomEvent: w.Event, document: { getElementById: get, createElement: makeElement },
    fetch: w.fetch, setTimeout: w.setTimeout });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  return {
    get, requests, actions, toasts, replies, tick,
    start: () => timer(),
    change: value => { locale = value; w.dispatchEvent(new w.Event('i18n:change')); },
  };
}

function data(id) {
  return {
    ok: true, json: async () => ({
      announcements: [{ id, level: 'info', title: id, message: 'notice', publishedAt: '2026-12-07T08:00:00Z', read: false, shouldPresent: true }],
      actions: {}, fetchedAt: '2026-12-07T08:00:00Z',
    }),
  };
}

test('changing locale paints the already-loaded text without fetching, broadcasting or presenting another notice', async () => {
  const f = fixture();
  f.replies.push(data('one'));
  f.start(); await f.tick();
  assert.equal(f.toasts.length, 1);
  assert.equal(f.actions.length, 1);
  f.change('en'); await f.tick();
  assert.deepEqual(f.requests, [['/api/announcements', 'GET'], ['/api/announcements/one/seen', 'POST']]);
  assert.equal(f.toasts.length, 1);
  assert.equal(f.actions.length, 1);
  assert.match(f.get('announcement-status').textContent, /^en:announcements.lastSync/);
  assert.equal(f.get('announcement-list').querySelector('.announcement-item-title').textContent, 'one');
  assert.match(f.get('announcement-list').querySelector('.announcement-item-meta').textContent, /en:announcements.read$/);
  f.replies.push(data('two'));
  f.get('announcement-refresh').click(); await f.tick();
  assert.equal(f.actions.length, 2);
  assert.equal(f.toasts.length, 2);
  assert.equal(f.requests[2][0], '/api/announcements?force=1');
  assert.equal(f.get('announcement-list').querySelector('.announcement-item-title').textContent, 'two');
});

test('changing locale during a request updates loading and error text without sending another request', async () => {
  const f = fixture();
  let resolve;
  f.replies.push(new Promise(done => { resolve = done; }));
  f.start();
  f.change('ja');
  assert.equal(f.get('announcement-status').textContent, 'ja:announcements.loading');
  assert.equal(f.get('announcement-refresh').disabled, true);
  resolve({ ok: false, json: async () => ({ error: 'offline' }) });
  await f.tick();
  f.change('en'); await f.tick();
  assert.equal(f.get('announcement-status').textContent, 'en:announcements.unavailable');
  assert.equal(f.get('announcement-refresh').disabled, false);
  assert.deepEqual(f.requests, [['/api/announcements', 'GET']]);
  assert.equal(f.actions.length, 0);
});

test('announcement status and read labels are available in all five locales', () => {
  const { LOCALES, catalogs } = require('../public/js/i18n');
  for (const locale of LOCALES) {
    const catalog = catalogs[locale];
    for (const key of ['empty', 'undated', 'read', 'unread', 'refreshing', 'loading', 'noCache', 'unavailable']) {
      assert.ok(catalog['announcements.' + key], locale + ':' + key);
    }
    assert.match(catalog['announcements.lastSync'], /\{date\}/);
  }
});
