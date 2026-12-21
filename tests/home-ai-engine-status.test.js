'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
const html = read('index.html');
const sections = [/<details class="live-side-section" data-prep-panel="ai">[\s\S]*?<\/details>/,
  /<div id="ai-install-notice"[\s\S]*?<\/div>/, /<div id="ai-separation-install-modal"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/]
  .map((re) => html.match(re)?.[0] || '');
assert.ok(sections.every(Boolean), 'installed Live disclosure and companion controls');
const scripts = ['ai-separation-client.js', 'home-ai-separation-panel.js'].map(file => read('js/' + file));

function panel({ playlist = [], translate = key => key } = {}) {
  const nodes = new Map();
  function el(id, hidden = false) {
    return { id, hidden, textContent:'', tagName:'DIV', dataset:{}, children:[], disabled:false,
      addEventListener(type, listener) { (this.handlers ||= {})[type] = listener; },
      fire(type) { return (this.handlers?.[type] || this['on' + type])?.({ target:this }); },
      append(...items) { this.children.push(...items); },
      appendChild(item) { this.children.push(item); return item; },
      querySelector() { return null; }, setAttribute() {}, classList:{ toggle() {} },
      style:{ setProperty() {} }, focus() {}, after() {},
    };
  }
  for (const m of sections.join('\n').matchAll(/<[^>]+\bid="([^"]+)"([^>]*)>/g)) nodes.set(m[1], el(m[1], /\bhidden\b/.test(m[2])));
  const disclosure = el('ai');
  disclosure.tagName = 'DETAILS';
  disclosure.open = false;
  const get = id => nodes.get(id) || null;
  disclosure.querySelector = sel => get(sel.slice(1));
  const status = get('home-ai-engine');
  const action = get('home-ai-install');
  const modal = get('ai-separation-install-modal');
  modal.querySelector = sel => get(sel.slice(1));
  const fill = el('synthetic-progress');
  get('ai-separation-install-progress').querySelector = () => fill;
  status.textContent = translate('home.ai.engineChecking');
  const timers = new Map();
  let timerSerial = 0;
  const reads = [];
  const storageReads = [];
  const posts = [];
  const socket = {};
  const ready = { available:true, webgpuEngineConnected:false,
    components:{ ffmpeg:true, python:true, primaryModel:true, cpu:true },
    platform:'win32', active:false, phase:'idle', stage:'idle', updatedAt:null };
  const absent = { ...ready, available:false, components:{} };
  const shared = { state:{ playlist } };
  const ctx = vm.createContext({
    window:{ AppShared:shared, I18n:{ t:translate }, addEventListener() {} },
    document:{ querySelector:sel => sel === '[data-prep-panel="ai"]' ? disclosure : null, getElementById:get,
      createDocumentFragment:() => el('fragment'), createElement:() => el('element') },
    SocketClient:{ on:(key, listener) => { socket[key] = listener; } }, AppShared:shared,
    PinAuth:{ fetchWithPin(url, options) { posts.push([url, options?.method]); throw new Error('No POST allowed'); } },
    fetch(url, options = {}) {
      assert.equal(options.method, undefined);
      if (url === '/api/ai-storage/preflight?component=separation') {
        storageReads.push(url);
        return Promise.resolve({ ok:false });
      }
      assert.match(url, /^\/api\/ai-separation\/bundle-status(?:\?includeJobs=0)?$/);
      return new Promise((resolve, reject) => reads.push({ url, resolve, reject }));
    }, AbortSignal,
    setTimeout(fn, delay) { timers.set(++timerSerial, { fn, delay }); return timerSerial; },
    clearTimeout(id) { timers.delete(id); },
    localStorage:{ getItem:() => null, removeItem() {} },
  });
  for (const script of scripts) vm.runInContext(script, ctx);
  assert.equal(reads.length, 3);
  function open() {
    disclosure.open = true;
    disclosure.fire('toggle');
    const paint = [...timers].find(([, e]) => e.delay === 60);
    assert.ok(paint);
    timers.delete(paint[0]);
    paint[1].fn();
  }
  async function reply(i, body, kind = 'ok') {
    const read = reads[i];
    assert.ok(read, 'status read ' + i);
    if (kind === 'reject') read.reject(new Error('synthetic transport detail'));
    else read.resolve({ ok:kind !== 'HTTP', status:kind === 'HTTP' ? 503 : 200, async json() {
      if (kind === 'brokenJSON') throw new SyntaxError('synthetic parse detail');
      return body;
    } });
    await new Promise(setImmediate);
  }
  return { reads, storageReads, posts, ready, absent, reply, open, status, action, modal, get,
    pump:() => new Promise(setImmediate), socket, api:ctx.window.HomeAiSeparation };
}

const labels = h => [h.status.textContent, h.action.hidden, h.action.textContent];
const unknown = ['aiInstall.statusFailed', false, 'guide.ffmpegRecheck'];
const absent = ['home.ai.engineMissing', false, 'aiInstall.downloadComponents'];
const ready = ['home.ai.engineReady', true, 'aiInstall.downloadComponents'];

test('first Live disclosure treats failed or unusable status reads as unconfirmed, not missing', async () => {
  for (const kind of ['reject','HTTP','brokenJSON','ok']) {
    const h = panel();
    h.open();
    assert.equal(h.status.textContent, 'home.ai.engineChecking');
    assert.equal(h.action.hidden, true);
    await h.reply(0, { jobs:[] });
    await h.reply(2, { available:'false' }, kind);
    assert.deepEqual(labels(h), unknown, kind);
    assert.equal(h.status.dataset.i18n, 'aiInstall.statusFailed');
    assert.equal(h.action.dataset.i18n, 'guide.ffmpegRecheck');
    assert.equal(h.modal.hidden, true);
    assert.equal(h.posts.length, 0);
    // Existing watcher remains authoritative; no new requests without user action.
    await h.reply(1, h.ready);
    assert.deepEqual(labels(h), ready);
    assert.equal(h.reads.length, 3);
  }
});

test('Recheck is one read-only request; failure stays retriable, Ready needs no install', async () => {
  const h = panel();
  h.open();
  await h.reply(2, null, 'reject');
  h.action.fire('click');
  h.action.fire('click');
  assert.equal(h.action.disabled, true);
  assert.deepEqual(h.reads.slice(3).map(r => r.url), ['/api/ai-separation/bundle-status?includeJobs=0']);
  await h.reply(3, {}, 'brokenJSON');
  assert.equal(h.action.disabled, false);
  assert.deepEqual(labels(h), unknown);
  h.action.fire('click');
  await h.reply(4, h.ready);
  assert.deepEqual(labels(h), ready);
  assert.equal(h.action.disabled, false);
  assert.equal(h.modal.hidden, true);
  assert.equal(h.storageReads.length, 0);
  assert.equal(h.posts.length, 0);
});

test('Recheck discovering actual absence requires a separate explicit install click', async () => {
  const h = panel();
  h.open();
  await h.reply(2, null, 'reject');
  h.action.fire('click');
  await h.reply(3, h.absent);
  assert.deepEqual(labels(h), absent);
  assert.equal(h.action.disabled, false);
  assert.equal(h.modal.hidden, true);
  // Finish the existing initial watcher so its request cannot hold the manual action.
  await h.reply(1, h.absent);
  h.action.fire('click');
  await h.reply(4, h.absent);
  assert.equal(h.modal.hidden, false);
  assert.equal(h.get('ai-separation-install-confirm').textContent, 'aiInstall.confirm');
  h.get('ai-separation-install-cancel').fire('click');
  await h.pump();
  assert.equal(h.modal.hidden, true);
  assert.deepEqual(h.posts, []);
});

test('initial confirmed missing/ready and active progress with queued jobs retain existing behavior', async () => {
  for (const isReady of [false, true]) {
    const h=panel();
    h.open();
    await h.reply(2, isReady ? h.ready : h.absent);
    assert.deepEqual(labels(h), isReady ? ready : absent);
  }
  const track={id:'synthetic-song', title:'Synthetic'};
  const h=panel({playlist:[track]});
  h.open();
  await h.reply(0, {...h.absent, jobs:[{ trackId:track.id, jobId:'j', stage:'queued', queuePosition:1 }]});
  await h.reply(1, {...h.absent, active:true, stage:'python:download', phase:'python', overallPercent:25});
  await h.reply(2, null, 'reject');
  assert.deepEqual(labels(h), ['aiInstall.installingPercent', false, 'aiInstall.viewProgress']);
  assert.equal(h.api.statusOf(track).key, 'working');
  assert.equal(h.api.statusOf(track).live.stage, 'queued');
  assert.deepEqual(h.posts, []);
});

test('both status-recovery messages have five existing translations', () => {
  const I18n = require('../public/js/i18n');
  assert.equal(I18n.LOCALES.length, 5);
  for (const key of ['aiInstall.statusFailed', 'guide.ffmpegRecheck']) {
    const values = I18n.LOCALES.map(locale => {
      I18n.setLocale(locale, { persist:false, reload:false });
      const value=I18n.t(key);
      assert.ok(value && value !== key);
      return value;
    });
    assert.equal(new Set(values).size, 5);
  }
});
