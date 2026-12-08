'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'http://elitesand-twitch-status.test';
const publicDir = path.join(__dirname, '../public');
const files = ['shared-utils', 'twitch-request-settings', 'twitch-reward-settings', 'twitch-reply-settings', 'app-twitch'];
const scripts = new Map(files.map(name => ['/js/' + name + '.js', readFileSync(path.join(publicDir, 'js', name + '.js'), 'utf8')]));
const html = readFileSync(path.join(publicDir, 'index.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<\/body>/i,
  '<script src="/fixture.js"></script>' + files.map(name => '<script src="/js/' + name + '.js"></script>').join('') + '</body>');
const offline = { configured: true, authorized: false, connected: false };
const online = { configured: true, authorized: true, connected: true, broadcasterLogin: 'fixture', command: '!song' };

test('Twitch status keeps the latest refresh on overlapping panel reads', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async t => {
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  async function panel(t) {
    const page = await browser.newPage();
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    t.after(() => assert.deepEqual(errors, []));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
      if (url.pathname === '/fixture.js') return route.fulfill({ contentType: 'application/javascript', body: `
        window.statusReads = [];
        window.postCalls = 0;
        window.I18n = { t: key => key, translate: text => text };
        window.DangerConfirm = { request: async () => true };
        window.SocketClient = { on() {}, sendWithCallback() {} };
        window.AppShared = { showToast() {} };
        window.PinAuth = { fetchWithPin(url, options) {
          if (url === '/api/twitch/status') return new Promise((resolve, reject) => statusReads.push({ resolve, reject }));
          if (url === '/api/twitch/deauthorize' && options?.method === 'POST') { postCalls++; return Promise.resolve({ ok: true, json: async () => ({}) }); }
          throw new Error('Unexpected request ' + url);
        } };
      ` });
      if (scripts.has(url.pathname)) return route.fulfill({ contentType: 'application/javascript', body: scripts.get(url.pathname) });
      return route.abort();
    });
    await page.goto(origin);
    async function resolve(i, data, rejected = false) {
      await page.evaluate(async ({ i, data, rejected }) => {
        if (rejected) statusReads[i].reject(new Error('fixture connection lost'));
        else statusReads[i].resolve({ ok: true, json: async () => data });
        await new Promise(resolve => setTimeout(resolve, 0));
      }, { i, data, rejected });
    }
    return {
      resolve, refresh: () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))),
      count: n => page.waitForFunction(n => statusReads.length === n, n),
      state: () => page.locator('#twitch-status-connection').getAttribute('data-state'),
      status: () => page.locator('#twitch-status').textContent(),
      revoke: () => page.locator('#twitch-deauthorize').evaluate(el => el.click()),
      posts: () => page.evaluate(() => postCalls),
    };
  }

  await t.test('an old successful response cannot claim the disconnected panel is listening', async t => {
    const f = await panel(t);
    await f.refresh(); await f.count(2);
    await f.resolve(1, offline);
    await f.resolve(0, online);
    assert.equal(await f.state(), 'off');
    assert.equal(await f.status(), 'twitch.runtime.notConnectedHint');
  });

  await t.test('older errors cannot erase a working connection; a current error still appears', async t => {
    const f = await panel(t);
    await f.refresh(); await f.count(2);
    await f.resolve(1, online);
    await f.resolve(0, null, true);
    assert.equal(await f.state(), 'on');
    await f.refresh(); await f.count(3);
    await f.resolve(2, null, true);
    assert.equal(await f.status(), 'twitch.runtime.readFailed');
  });

  await t.test('a pending periodic read does not starve a slow connection of updates', async t => {
    const f = await panel(t);
    await f.refresh(); await f.count(2);
    await f.resolve(0, online);
    assert.equal(await f.state(), 'on');
    await f.resolve(1, offline);
    assert.equal(await f.state(), 'off');
  });

  await t.test('the confirmed deauthorization refresh beats an older in-flight poll', async t => {
    const f = await panel(t);
    await f.count(1);
    await f.resolve(0, online);
    assert.equal(await f.state(), 'on');
    await f.refresh(); await f.count(2);
    await f.revoke(); await f.count(3);
    await f.resolve(1, online);
    assert.equal(await f.status(), 'twitch.auth.deauthorized');
    await f.resolve(2, offline);
    assert.equal(await f.posts(), 1);
    assert.equal(await f.state(), 'off');
    assert.equal(await f.status(), 'twitch.runtime.notConnectedHint');
  });
});
