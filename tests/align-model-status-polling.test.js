'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/js/align-model-client.js'), 'utf8');
const drain = () => new Promise(setImmediate);

function setup(ai = true) {
  const requests = [], posts = [], notices = [], timers = new Set();
  const mounted = {};
  const handler = {};
  const storage = new Map();
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
  };
  const node = () => ({
    textContent: '', hidden: true, disabled: true, classList: { toggle() {} },
    removeAttribute() {}, after() {},
    addEventListener(name, fn) { this[name] = fn; },
  });
  const status = mounted['align-model-status'] = node();
  const button = mounted['align-model-download-btn'] = node();
  const response = (data, ok = true) => ({ ok, json: async () => data });
  const promiseFor = (queue) => new Promise((resolve) => queue.push((data, ok) => resolve(response(data, ok))));
  const win = { addEventListener(name, fn) { handler[name] = fn; } };
  const dialog = mounted['align-pack-dialog'] = { ...node(), showModal() { this.hidden = false; } };
  for (const key of ['title', 'copy', 'size']) mounted['align-pack-' + key] = node();
  vm.runInNewContext(source, {
    window: win, AbortSignal, localStorage,
    document: { getElementById: (id) => mounted[id], createElement: node, addEventListener(name, fn) { handler[name] = fn; } },
    fetch(url) {
      if (url.startsWith('/api/ai-separation/')) return Promise.resolve(response({ available: ai }));
      if (url === '/api/align-model/runtime-status') return promiseFor(requests);
      assert.equal(url, '/api/ai-storage/preflight?component=align');
      return Promise.resolve(response({}));
    },
    PinAuth: { fetchWithPin: () => promiseFor(posts) },
    AppShared: { showToast: (...args) => notices.push(args) },
    setInterval(fn) { timers.add(fn); return fn; },
    clearInterval(fn) { timers.delete(fn); },
  });
  return { dialog, win, mounted, status, button, requests, posts, notices, timers, handler, storage, tick() { for (const fn of timers) fn(); } };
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

const partial = { supported: true, available: true, active: false,
  pack: { chinese: true, multilingual: false, downloadBytes: 239611182 } };

test('only an explicit install starts one PIN-protected download when Zipformer already exists, and skipping remembers not to nag again', async () => {
  const jaTrack = { id: 'ja-1', title: '夜に駆ける', ja: true };
  const zhTrack = { id: 'zh-1', title: '愛笑的眼睛', parsedLyrics: [{ time: 1000, text: '這是一首中文歌曲有超過四十個中文字讓系統清楚辨識這首就是純中文歌詞完全不需要補裝日韓英模型' }] };

  // Chinese song when Zipformer already exists: never prompts for multilingual pack.
  const fZh = setup();
  fZh.requests[0](partial);
  await drain();
  const zhPending = fZh.win.AlignModel.offerInstall(zhTrack);
  fZh.requests.at(-1)(partial);
  await zhPending;
  assert.equal(fZh.dialog.hidden, true);
  assert.equal(fZh.posts.length, 0);

  // Japanese song: prompts once; skipping remembers dismissal and does not re-open.
  const fSkip = setup();
  fSkip.requests[0](partial);
  await drain();
  assert.equal(fSkip.button.hidden, false);
  const skipPending = fSkip.win.AlignModel.offerInstall(jaTrack);
  assert.equal(fSkip.win.AlignModel.offerInstall(jaTrack), skipPending);
  fSkip.requests.at(-1)(partial);
  await drain();
  assert.equal(fSkip.dialog.hidden, false);
  assert.equal(fSkip.dialog.returnValue, 'skip');
  assert.equal(fSkip.mounted['align-pack-title'].textContent, 'alignModel.moreTitle');
  fSkip.dialog.returnValue = 'skip';
  fSkip.dialog.close();
  await skipPending;
  await drain();
  assert.equal(fSkip.posts.length, 0);
  assert.equal(fSkip.storage.get('elitesand:align-pack-dismissed'), 'multilingual');

  // Calling offerInstall again on another non-Chinese song stays suppressed.
  fSkip.dialog.hidden = true;
  const secondPending = fSkip.win.AlignModel.offerInstall({ id: 'en-1', title: 'APT.' });
  fSkip.requests.at(-1)(partial);
  await secondPending;
  assert.equal(fSkip.dialog.hidden, true);
  assert.equal(fSkip.posts.length, 0);

  // Explicit install triggers PIN-protected download once.
  const fInstall = setup();
  fInstall.requests[0](partial);
  await drain();
  const instPending = fInstall.win.AlignModel.offerInstall(jaTrack);
  fInstall.requests.at(-1)(partial);
  await drain();
  fInstall.dialog.returnValue = 'install';
  fInstall.dialog.close();
  await instPending;
  await drain();
  assert.equal(fInstall.posts.length, 1);
});

test('offer is suppressed without AI, during download, on unsupported systems or when complete', async () => {
  for (const [ai, patch] of [[false, {}], [true, { active: true }], [true, { supported: false }],
    [true, { pack: { multilingual: true } }]]) {
    const f = setup(ai);
    f.requests[0](partial);
    await drain();
    const pending = f.win.AlignModel.offerInstall();
    f.requests.at(-1)({ ...partial, ...patch });
    await pending;
    assert.equal(f.dialog.hidden, true);
    assert.equal(f.posts.length, 0);
  }
});
