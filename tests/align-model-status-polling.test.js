'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/js/align-model-client.js'), 'utf8');
const drain = () => new Promise(setImmediate);

function setup() {
  const requests = [], posts = [], notices = [], timers = new Set();
  const mounted = {};
  const handler = {};
  const node = () => ({
    textContent: '', hidden: true, disabled: true, classList: { toggle() {} },
    removeAttribute() {}, after() {},
    addEventListener(name, fn) { this[name] = fn; },
  });
  const status = mounted['align-model-status'] = node();
  const button = mounted['align-model-download-btn'] = node();
  const response = (data, ok = true) => ({ ok, json: async () => data });
  const promiseFor = (queue) => new Promise((resolve) => queue.push((data, ok) => resolve(response(data, ok))));
  vm.runInNewContext(source, {
    window: { addEventListener(name, fn) { handler[name] = fn; } },
    document: { getElementById: (id) => mounted[id], createElement: node, addEventListener(name, fn) { handler[name] = fn; } },
    fetch(url) {
      if (url === '/api/align-model/runtime-status') return promiseFor(requests);
      assert.equal(url, '/api/ai-storage/preflight?component=align');
      return Promise.resolve(response({}));
    },
    PinAuth: { fetchWithPin: () => promiseFor(posts) },
    AppShared: { showToast: (...args) => notices.push(args) },
    setInterval(fn) { timers.add(fn); return fn; },
    clearInterval(fn) { timers.delete(fn); },
  });
  return { status, button, requests, posts, notices, timers, handler, tick() { for (const fn of timers) fn(); } };
}

test('slow polling shares the single pending status request, then stops on confirmed completion', async () => {
  const f = setup();
  f.requests[0]({ active: true, available: false, stage: 'download-model' });
  await drain();
  assert.equal(f.timers.size, 1);
  for (let i = 0; i < 25; i++) f.tick();
  f.handler['view:change']({ detail: { view: 'general' } });
  f.handler['i18n:change']();
  assert.equal(f.requests.length, 2);
  f.requests[1]({ active: false, available: true, device: 'cpu' });
  await drain();
  assert.equal(f.timers.size, 0);
  assert.equal(f.status.textContent, 'alignModel.installedCpu');
  assert.deepEqual(f.notices, [['alignModel.installedToast', 'success']]);
});

test('an unsuccessful or malformed status response cannot unlock or stop tracking the active download', async () => {
  const f = setup();
  f.requests[0]({ active: true, available: false, stage: 'download-model' });
  await drain();
  for (const [reply, ok] of [[{ active: false, available: false }, false], [{ error: 'bad data' }, true], [{ active: false }, true]]) {
    f.tick();
    f.requests.at(-1)(reply, ok);
    await drain();
    assert.equal(f.timers.size, 1);
    assert.equal(f.button.hidden, true);
    assert.equal(f.status.textContent, 'alignModel.stageModel');
  }
});

test('after requesting a download, an old status read is replaced once without enabling duplicate starts', async () => {
  const f = setup();
  f.requests[0]({ active: false, available: false });
  await drain();
  f.handler['view:change']({ detail: { view: 'general' } });
  assert.equal(f.requests.length, 2);
  const clicked = f.button.click();
  await drain();
  assert.equal(f.posts.length, 1);
  const duplicate = f.button.click();
  await drain();
  assert.equal(f.posts.length, 1);
  await duplicate;
  f.posts[0]({ ok: true });
  await clicked;
  assert.equal(f.requests.length, 2);
  f.requests[1]({ active: false, available: false });
  await drain();
  assert.equal(f.button.disabled, true);
  assert.equal(f.requests.length, 3);
  f.requests[2]({ active: true, available: false, stage: 'warmup' });
  await drain();
  assert.equal(f.status.textContent, 'alignModel.stageWarmup');
  assert.equal(f.button.hidden, true);
  assert.equal(f.posts.length, 1);
});
