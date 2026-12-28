'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../public/js/audio-component-setup.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function panel() {
  const nodes = new Map(), checks = [];
  function node() {
    const handlers = new Map();
    return {
      open: false, disabled: false, hidden: false, textContent: '', children: [],
      classList: { toggle() {} }, focus() {}, removeAttribute() {},
      showModal() { this.open = true; }, close() { this.open = false; },
      appendChild(child) { this.children.push(child); }, replaceChildren() { this.children = []; },
      addEventListener(name, fn) { handlers.set(name, fn); },
      removeEventListener(name, fn) { if (handlers.get(name) === fn) handlers.delete(name); },
      click() { if (!this.disabled) handlers.get('click')?.(); },
    };
  }
  const get = name => {
    if (!nodes.has(name)) nodes.set(name, node());
    return nodes.get(name);
  };
  const window = { I18n: { t: (key, vars) => key === 'audioSetup.size' ? key + ':' + vars.size : key }, addEventListener() {}, removeEventListener() {} };
  const document = { readyState: 'loading', getElementById: get,
    addEventListener() {}, removeEventListener() {}, createElement: node };
  let posts = 0;
  vm.runInNewContext(source, {
    window, document, AbortController, AbortSignal,
    sessionStorage: { getItem() { return null; }, setItem() {} },
    setInterval: () => 1, clearInterval() {},
    fetch(url) {
      // A progress result plays no part in this Retry-only fixture.
      if (url === '/api/ffmpeg/download/status') return Promise.resolve({ ok: false });
      assert.equal(url, '/api/system-check');
      return new Promise(resolve => checks.push(kind => {
        resolve(kind === 'error' ? { ok: false } : { ok: true, json: async () => ({
          ffmpeg: { available: kind === 'ready', download: { maxBytes: 10, sources: [
            { label: 'Synthetic tool', url: 'https://example.invalid/audio-tool' },
          ] } },
        }) });
      }));
    },
    PinAuth: { fetchWithPin() { posts++; throw new Error('installer POST is not part of this fixture'); } },
  });
  const el = id => get('audio-setup-' + id);
  return {
    start: () => window.AudioComponentSetup.ensureReady(),
    reply: (i, reply) => checks[i](reply),
    get reads() { return checks.length; }, get posts() { return posts; },
    retry: () => el('install').click(), later: () => el('later').click(),
    snap: () => ({
      open: el('modal').open, status: el('status').textContent, button: el('install').textContent,
      disabled: el('install').disabled, progress: !el('progress').hidden,
      size: el('size').textContent, sources: el('sources').children.map(child => child.textContent),
    }),
  };
}

async function failedPrompt(p, index) {
  const pending = p.start();
  await tick();
  p.reply(index, 'error');
  await tick();
  assert.equal(p.snap().button, 'audioSetup.retry');
  return { pending };
}

for (const result of ['unavailable', 'ready', 'error']) {
  test('a closed health Retry cannot repaint the next prompt: ' + result, async () => {
    const p = panel();
    const a = await failedPrompt(p, 0);
    p.retry();
    await tick();
    p.later();
    assert.equal(await a.pending, false);
    const b = await failedPrompt(p, 2);
    const before = p.snap();
    p.reply(1, result);
    await tick();
    assert.deepEqual(p.snap(), before);
    p.later();
    assert.equal(await b.pending, false);
    assert.equal(p.posts, 0);
  });
}

for (const result of ['ready', 'unavailable', 'error']) {
  test('a reopened prompt keeps its own Retry until it actually finishes: ' + result, async () => {
    const p = panel();
    const a = await failedPrompt(p, 0);
    p.retry();
    await tick();
    p.later();
    assert.equal(await a.pending, false);
    const b = await failedPrompt(p, 2);
    p.retry();
    await tick();
    const working = p.snap();
    assert.equal(working.disabled, true);
    assert.equal(working.progress, true);
    p.reply(1, 'unavailable');
    await tick();
    assert.deepEqual(p.snap(), working);
    p.reply(3, result);
    await tick();
    if (result === 'ready') {
      assert.equal(await b.pending, true);
      assert.equal(p.snap().open, false);
    } else {
      const now = p.snap();
      assert.equal(now.open, true);
      assert.equal(now.disabled, false);
      const missing = result === 'unavailable';
      assert.equal(now.button, missing ? 'audioSetup.install' : 'audioSetup.retry');
      assert.deepEqual(now.sources, missing ? ['Synthetic tool'] : []);
      p.later();
      assert.equal(await b.pending, false);
    }
    assert.equal(p.reads, 4);
    assert.equal(p.posts, 0);
  });
}

test('a still-open Retry can show the ordinary source details without downloading', async () => {
  const p = panel();
  const a = await failedPrompt(p, 0);
  p.retry();
  await tick();
  p.reply(1, 'unavailable');
  await tick();
  const showing = p.snap();
  assert.equal(showing.open, true);
  assert.equal(showing.button, 'audioSetup.install');
  assert.equal(showing.disabled, false);
  assert.deepEqual(showing.sources, ['Synthetic tool']);
  assert.equal(showing.size, 'audioSetup.size:1');
  assert.equal(p.posts, 0);
  p.later();
  assert.equal(await a.pending, false);
});
