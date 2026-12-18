'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('清除播放暫存：等待時不重送，依收到的結果回報，未確認可手動重試', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
}, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1450, height: 920 }, reducedMotion: 'reduce' });
  const origin = 'http://player-cache.test';
  const files = new Set(['/index.html', '/js/i18n.js', '/js/player-mode.js', '/js/player-mode-switch.js',
    '/js/player-mode-motion.js', '/js/pin-auth.js', '/css/player-mode.css']);
  const errors = [];
  const warnings = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'warning') warnings.push(msg.text()); });
  const requests = [];
  let reply;
  let status = 401;
  let mode = 'hold';
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/player/cache/clear') {
      requests.push(route.request().method());
      if (mode === 'hold') await new Promise(resolve => { reply = resolve; });
      if (mode === 'abort') return route.abort();
      const body = mode === 'bad-json' ? '<private server detail>' : JSON.stringify(
        status === 500 ? { success: false, code: 'PLAYER_CACHE_CLEAR_INCOMPLETE', error: 'private server detail' }
          : status === 200 ? { success: true, removed: 2 } : { success: false, error: 'private server detail' },
      );
      return route.fulfill({ status, body, contentType: 'application/json' });
    }
    if (!files.has(url.pathname)) return route.fulfill({ status: 204 });
    const contentType = url.pathname.endsWith('.js') ? 'application/javascript' :
      url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
    return route.fulfill({ body: fs.readFileSync(path.join(__dirname, '../public', url.pathname)), contentType });
  });
  await page.addInitScript(() => {
    const handlers = new Map();
    window.toasts = [];
    window.AppShared = { showToast: (text, type) => window.toasts.push({ text, type }) };
    window.SocketClient = {
      connected: () => false,
      on(name, handler) { handlers.set(name, handler); },
    };
    window.openPlayer = () => handlers.get('player:state')({
      mode: 'player', playlists: [], queue: { items: [], currentKey: null },
      playback: { wantPlay: false, started: false, isPlaying: false },
    });
  });
  await page.goto(origin + '/index.html?lang=zh-TW');
  assert.deepEqual(errors, []);
  await page.evaluate(() => window.openPlayer());
  const button = page.locator('#pm-cache-clear');
  const click = () => button.evaluate(el => el.click());
  const nextToast = async (index) => {
    await page.waitForFunction(i => window.toasts.length > i, index, { timeout: 3000 });
    return page.evaluate(i => window.toasts[i], index);
  };
  await button.focus();
  await click();
  await click();
  await click();
  await page.waitForTimeout(100);
  assert.deepEqual(requests, ['POST']);
  assert.equal(await button.getAttribute('aria-busy'), 'true');
  mode = 'answer';
  reply();
  assert.deepEqual(await nextToast(0), { text: '未取得清除播放暫存的權限。請確認控制面板已連線，並檢查 PIN 後再試。', type: 'error' });
  assert.equal(await button.getAttribute('aria-busy'), null);
  assert.equal(await button.evaluate(el => el === document.activeElement), true);
  status = 503;
  await click();
  assert.equal((await nextToast(1)).type, 'error');
  mode = 'bad-json'; status = 200;
  await click();
  assert.equal((await nextToast(2)).type, 'error');
  mode = 'abort';
  await click();
  assert.match((await nextToast(3)).text, /無法確認/);
  // Accelerate only this operation's timeout, but exercise the real fetch abort.
  await page.evaluate(() => {
    const wait = window.setTimeout;
    window.originalCacheTimer = wait;
    window.setTimeout = (fn, ms, ...args) => wait(fn, ms === 15000 ? 250 : ms, ...args);
  });
  mode = 'hold';
  await click();
  assert.match((await nextToast(4)).text, /無法確認/);
  assert.equal(await button.getAttribute('aria-busy'), null);
  mode = 'answer';
  reply();
  await page.evaluate(() => { window.setTimeout = window.originalCacheTimer; });
  await click();
  assert.deepEqual(await nextToast(5), { text: '已清除播放暫存', type: 'success' });
  status = 500;
  await click();
  assert.deepEqual(await nextToast(6), { text: '播放暫存未完全清除。請關閉占用檔案的程式，確認資料夾可寫入後再試。', type: 'error' });
  assert.deepEqual(requests, Array(7).fill('POST'), '沒有自動重試');
  assert.equal(await button.getAttribute('aria-disabled'), null);
  assert.deepEqual(errors, []);
  for (const code of ['CACHE_CLEAR_ACCESS', 'CACHE_CLEAR_REJECTED', 'CACHE_CLEAR_INVALID_REPLY', 'CACHE_CLEAR_NO_RESPONSE', 'PLAYER_CACHE_CLEAR_INCOMPLETE']) {
    assert.ok(warnings.includes('[PlayerMode] ' + code), code);
  }
  assert.ok(!warnings.some(s => s.includes('private server detail')));
  const i18n = await page.evaluate(() => Object.values(window.I18n.catalogs)
    .map(c => ['playerMode.toast.cacheClearAccess', 'playerMode.toast.cacheClearUnconfirmed', 'playerMode.toast.cacheClearIncomplete'].every(k => c[k])));
  assert.deepEqual(i18n, Array(5).fill(true));
});
