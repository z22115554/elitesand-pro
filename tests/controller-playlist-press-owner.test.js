'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('手機遙控：碰到畫面更新時不會把手指原本按的歌換成另一首', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
}, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  const origin = 'http://controller-press.test';
  const files = new Set(['/controller.html', '/js/shared-utils.js', '/js/i18n.js', '/js/playlist-state.js', '/js/controller.js', '/js/lyric-template-defaults.js', '/css/base.css', '/css/controller-new.css']);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!files.has(url.pathname)) return route.fulfill({ status: 204 });
    const contentType = url.pathname.endsWith('.js') ? 'application/javascript' :
      url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
    return route.fulfill({ body: fs.readFileSync(path.join(__dirname, '../public', url.pathname)), contentType });
  });
  await page.addInitScript(() => {
    const handlers = new Map();
    window.sent = [];
    window.SocketClient = {
      init() {},
      on(event, handler) { handlers.set(event, handler); },
      send(event, data) { window.sent.push({ event, data }); },
    };
    window.pushPlaylist = (items) => handlers.get('playlist:update')(items);
  });
  await page.goto(origin + '/controller.html');
  assert.deepEqual(errors, []);
  await page.evaluate(() => window.I18n.setLocale('zh-TW'));
  const a = { id: 'file-a', entryId: 'entry-a', title: 'A' };
  const b = { id: 'file-b', entryId: 'entry-b', title: 'B' };
  const repeat = { ...a, entryId: 'entry-a-repeat', title: 'A (reprise)' };
  const update = items => page.evaluate(items => window.pushPlaylist(items), items);
  const calls = () => page.evaluate(() => window.sent.filter(({ event }) => event === 'play:track').map(({ data }) => data.entryId));
  const row = page.locator('.ctrl-playlist-item').first();
  const firstTitle = page.locator('.ctrl-playlist-item-title').first();
  const begin = async () => {
    await row.scrollIntoViewIfNeeded();
    const rect = await row.boundingBox();
    // Point at the row padding, so the exact same element receives the tap
    // even when its title content is replaced.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rect.x + 3, y: rect.y + rect.height / 2 }] });
  };
  const end = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await update([a, b]);
  await page.locator('#playlist-toggle').tap();
  assert.equal(await firstTitle.innerText(), 'A');
  await begin();
  await update([b, a]);
  assert.equal(await firstTitle.innerText(), 'B');
  await end();
  assert.deepEqual(await calls(), [], '播放單在手勢中重排，不能送 B');
  assert.equal(await page.locator('#ctrl-toast').innerText(), '歌單已更新，請再點一次要播放的歌曲。');

  await begin();
  await end();
  assert.deepEqual(await calls(), ['entry-b'], '下一次全新的點擊照常選 B');

  await update([a, repeat]);
  await begin();
  await update([repeat]);
  await end();
  assert.deepEqual(await calls(), ['entry-b'], '同一音檔另一次入列不是原本那一列');

  await begin();
  await update([{ ...repeat, offset: 250 }]);
  await end();
  assert.deepEqual(await calls(), ['entry-b', 'entry-a-repeat'], '同一列的歌詞偏移更新，不會阻擋點擊');

  // detail=0 is the click shape used by programmatic / accessible activation.
  await row.evaluate(el => el.click());
  assert.deepEqual(await calls(), ['entry-b', 'entry-a-repeat', 'entry-a-repeat']);
  const messages = await page.evaluate(() => window.I18n.LOCALES.map(locale =>
    window.I18n.catalogs[locale]['controller.playlistTapChanged']));
  assert.equal(messages.filter(Boolean).length, 5);
  assert.equal(new Set(messages).size, 5);
  assert.deepEqual(errors, []);
});
