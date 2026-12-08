'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '../public');
const markup = readFileSync(path.join(root, 'index.html'), 'utf8').match(/<dialog id="audio-setup-modal"[\s\S]*?<\/dialog>/)[0];

test('FFmpeg setup cancels only the importer that left', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async t => {
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  async function panel(t, initiallyReady = true) {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.route('http://elitesand-audio-setup.test/', r => r.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8">' + markup }));
    await page.goto('http://elitesand-audio-setup.test/');
    await page.evaluate(ready => {
      window.I18n = { t: key => key };
      window.Gate = { ready, hold: false, requests: [], checks: 0, installs: 0, clients: [] };
      const status = available => ({ ok: true, json: async () => ({ ffmpeg: { available, download: { sources: [] } } }) });
      window.fetch = url => {
        if (url === '/api/system-check') {
          Gate.checks++;
          if (Gate.hold) return new Promise(resolve => Gate.requests.push(value => resolve(status(value))));
          return Promise.resolve(status(Gate.ready));
        }
        if (url === '/api/ffmpeg/download/status') return Promise.resolve({ ok: true, json: async () => ({ stage: 'download' }) });
        throw new Error('Unexpected readiness call');
      };
      window.PinAuth = { fetchWithPin(url, opts) {
        if (url !== '/api/ffmpeg/download' || opts.method !== 'POST') throw new Error('Unexpected install call');
        Gate.installs++;
        Gate.ready = true;
        return Promise.resolve({ ok: true, json: async () => ({ ok: true }) });
      } };
    }, initiallyReady);
    await page.addScriptTag({ path: path.join(root, 'js/audio-component-setup.js') });
    if (initiallyReady) await page.waitForFunction(() => AudioComponentSetup.startupSettled);
    return {
      page,
      start: () => page.evaluate(() => {
        const controller = new AbortController(), client = { controller, done: null };
        Gate.clients.push(client);
        AudioComponentSetup.ensureReady({ signal: controller.signal }).then(value => { client.done = value; });
      }),
      abort: i => page.evaluate(i => Gate.clients[i].controller.abort(), i),
      open: () => page.locator('#audio-setup-modal').evaluate(el => el.open),
      waitOpen: () => page.waitForFunction(() => document.getElementById('audio-setup-modal').open, null, { timeout: 4000 }),
      install: () => page.locator('#audio-setup-install').click({ timeout: 4000 }),
      setMissing: (hold = false) => page.evaluate(hold => { Gate.ready = false; Gate.hold = hold; }, hold),
      checks: () => page.evaluate(() => Gate.checks),
      count: n => page.waitForFunction(n => Gate.requests.length === n, n, { timeout: 4000 }),
      release: i => page.evaluate(i => Gate.requests[i](false), i),
      values: () => page.evaluate(() => Gate.clients.map(x => x.done)),
      waitValue: (i, value) => page.waitForFunction(([i, value]) => Gate.clients[i].done === value, [i, value], { timeout: 4000 }),
    };
  }

  await t.test('an importer cancellation leaves the shared startup dialog open', async t => {
    const f = await panel(t, false);
    await f.waitOpen();
    await f.start(); await f.start();
    await f.abort(0); await f.waitValue(0, false);
    assert.equal(await f.open(), true);
    assert.deepEqual(await f.values(), [false, null]);
    await f.install(); await f.waitValue(1, true);
    assert.equal(await f.page.evaluate(() => Gate.installs), 1);
    assert.equal(await f.open(), false);
  });

  await t.test('the first importer may leave during the health check without cancelling the second', async t => {
    const f = await panel(t);
    await f.setMissing(true);
    await f.start(); await f.count(1);
    await f.start(); await f.abort(0); await f.waitValue(0, false);
    assert.equal(await f.checks(), 2, 'startup plus one shared check');
    await f.page.evaluate(() => { Gate.hold = false; });
    await f.release(0); await f.waitOpen();
    await f.install();
    await f.waitValue(1, true);
    assert.deepEqual(await f.values(), [false, true]);
  });

  await t.test('all waiters can leave and a new attempt need not wait for their old result', async t => {
    const f = await panel(t);
    await f.setMissing(true);
    await f.start(); await f.count(1);
    await f.abort(0); await f.waitValue(0, false);
    await f.start(); await f.count(2);
    await f.page.evaluate(() => { Gate.hold = false; });
    await f.release(0); await f.release(1); await f.waitOpen();
    await f.install(); await f.waitValue(1, true);
    assert.equal(await f.page.evaluate(() => Gate.installs), 1);
  });

  await t.test('the last participating importer can still close the prompt before download', async t => {
    const f = await panel(t);
    await f.setMissing();
    await f.start(); await f.waitOpen();
    await f.abort(0); await f.waitValue(0, false);
    assert.equal(await f.open(), false);
    assert.equal(await f.page.evaluate(() => Gate.installs), 0);
  });
});
