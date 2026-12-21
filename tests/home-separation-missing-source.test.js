'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const source = read('public/js/home-ai-separation-panel.js');
const html = read('public/index.html');
const missingText = 'Audio missing; re-import needed';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function panel(playlist, { ready = async () => true, recovery = true } = {}) {
  assert.match(html, /<details[^>]+data-prep-panel="ai"/);
  assert.match(html, /id="home-ai-make-all"/);
  const notes = [], posts = [], cancels = [];
  let ensureCalls = 0, updatePlaylistDom, reportProgress;
  const node = tag => ({
    tagName: tag, children: [], dataset: {}, hidden: false, open: true, disabled: false, textContent: '',
    appendChild(child) { this.children.push(child); return child; },
    append(...children) { this.children.push(...children); },
    set innerHTML(value) { this.children = []; this.html = value; },
    addEventListener(type, fn) { this[type] = fn; },
    setAttribute(key, value) { this[key] = value; },
  });
  const el = new Map(['engine','install','make-all','retry-failed','open-guide','track-list','coverage']
    .map(name => [name, node('BUTTON')]));
  const listDom = {};
  const root = node('DETAILS');
  root.querySelector = selector => el.get(selector.slice('#home-ai-'.length));
  const AppShared = { state: { playlist }, showToast: (...args) => notes.push(args) };
  const MutationObserver = class {
    constructor(onChange) { this.onChange = onChange; }
    observe(target) { if (target === listDom) updatePlaylistDom = this.onChange; }
  };
  const window = {
    AppShared, MutationObserver, addEventListener() {},
    AiSeparation: {
      getBundleStatus: async () => ({ available: true }),
      ensureReady: async () => { ensureCalls += 1; return ready(); },
      subscribe(fn) { reportProgress = fn; },
      label: () => 'Queued',
      cancel: async id => { cancels.push(id); return true; },
    },
    MissingAudio: recovery ? { statusOf: () => ({ key: 'reimport', text: missingText }) } : undefined,
  };
  vm.runInNewContext(source, {
    window, AppShared, MutationObserver,
    document: {
      querySelector: s => s === '[data-prep-panel="ai"]' ? root : null,
      getElementById: id => id === 'playlist' ? listDom : null,
      createElement: node, createDocumentFragment: () => node('fragment'),
    },
    setTimeout(fn) { fn(); return 1; }, clearTimeout() {},
    PinAuth: { async fetchWithPin(url, options) {
      assert.equal(options.method, 'POST');
      const match = url.match(/^\/api\/library\/([^/]+)\/separate$/);
      assert.ok(match, url);
      posts.push(match[1]);
      return { ok: true, status: 200, json: async () => ({ ok: true, queued: true }) };
    } },
    console,
  });
  const flush = () => new Promise(done => setImmediate(done));
  await flush();
  return {
    posts, notes, cancels, checks: () => ensureCalls, make: el.get('make-all'), retry: el.get('retry-failed'),
    row: i => el.get('track-list').children[0].children[i],
    replace(next) { AppShared.state.playlist = next; updatePlaylistDom(); },
    progress: event => reportProgress(event),
    programmaticClick: async button => { button.click?.(); await flush(); },
  };
}
const missing = (id, separationStatus = 'none') => ({ id, title: id, audioMissing: true, separationStatus });
const ready = (id, separationStatus = 'none') => ({ id, title: id, audioMissing: false, separationStatus });
const action = (p, i) => p.row(i).children[2].children[0];

test('known missing rows give existing recovery guidance with no intake or component check', async () => {
  const p = await panel([missing('A'), missing('B', 'failed')]);
  assert.equal(p.make.disabled, true);
  assert.equal(p.retry.hidden, true);
  assert.equal(action(p, 0), undefined);
  assert.equal(action(p, 1), undefined);
  assert.equal(p.row(0).children[1].textContent, missingText);
  assert.equal(p.row(1).children[1].textContent, missingText);
  await p.programmaticClick(p.make);
  await p.programmaticClick(p.retry);
  assert.equal(p.checks(), 0);
  assert.deepEqual(p.posts, []);
  assert.deepEqual(p.notes, []);
  const fallback = await panel([missing('A')], { recovery: false });
  assert.equal(fallback.row(0).children[1].textContent, 'home.ai.startSourceMissing');
});

test('mixed Make All/Retry keep existing order, dedupe, and valid and legacy work', async () => {
  const rows = [missing('lost', 'failed'), ready('failed', 'failed'), ready('present'),
    { id: 'legacy', title: 'Legacy', separationStatus: 'failed' }, ready('present', 'failed')];
  const p = await panel(rows);
  assert.equal(p.make.disabled, false);
  assert.equal(p.retry.hidden, false);
  await p.programmaticClick(p.make);
  assert.deepEqual(p.posts, ['failed', 'present', 'legacy']);
  const retry = await panel(rows);
  await retry.programmaticClick(retry.retry);
  assert.deepEqual(retry.posts, ['failed', 'legacy', 'present']);
  assert.equal(retry.checks(), 1);
});

test('a genuine queued job still shows progress and its original Cancel even if the source disappears', async () => {
  const p = await panel([missing('active', 'processing'), missing('unavailable', 'failed'), ready('done', 'done')]);
  p.progress({ trackId: 'active', stage: 'queued', percent: 0 });
  assert.equal(p.row(0).children[1].textContent, 'Queued 0%');
  assert.equal(action(p, 0)['aria-label'], 'aiJob.cancelAction');
  assert.equal(p.row(2).children[1].textContent, 'home.ai.status.done');
  await p.programmaticClick(action(p, 0));
  assert.deepEqual(p.cancels, ['active']);
  assert.equal(p.checks(), 0);
  assert.equal(p.make.disabled, true);
});

test('authoritative replacement and canonical playlist repaint let the restored row start normally', async () => {
  const p = await panel([missing('A')]);
  assert.equal(p.make.disabled, true);
  p.replace([ready('A')]);
  assert.equal(p.make.disabled, false);
  assert.equal(action(p, 0).textContent, 'home.ai.make');
  await p.programmaticClick(action(p, 0));
  assert.deepEqual(p.posts, ['A']);
  assert.equal(p.checks(), 1);
});

test('an already visible control and current batch respect an in-place confirmed missing update', async () => {
  for (const bulk of [false, true]) {
    const pending = deferred();
    const first = ready('A');
    const p = await panel([first, ready('B')], { ready: () => pending.promise });
    const pressing = p.programmaticClick(bulk ? p.make : action(p, 0));
    await pressing;
    first.audioMissing = true;
    pending.resolve(true);
    await p.programmaticClick({});
    assert.deepEqual(p.posts, bulk ? ['B'] : []);
    assert.equal(p.row(0).children[1].textContent, missingText);
  }
});
