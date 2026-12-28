'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const publicDir = path.join(__dirname, '../public');
const skip = process.env.ELITESAND_SKIP_BROWSER_TESTS === '1';
const origin = 'http://setlist-test.invalid';

async function withSetlist(t) {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 300 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const clockStart = Date.parse('2026-12-07T00:00:00Z');
  await page.clock.install({ time: clockStart });
  await page.clock.pauseAt(clockStart + 1000);
  await page.addInitScript(() => {
    const handlers = {};
    window.SocketClient = { init() {}, on(event, handler) { handlers[event] = handler; } };
    const track = (title) => ({ id: title, title, artist: 'Test', playing: true });
    window.pushSnapshot = data => handlers['setlist:update'](data);
    window.pushSetlist = (past, playing) => handlers['setlist:update']({
      active: true, current: { ...track('Current'), playing }, songs: past.map(track), upcoming: [],
    });
    window.pushTickerSpeed = (speed) => handlers['setlist:style']({ target: 'minimal-board', style: { minimalTickerSpeed: speed } });
  });
  const files = {
    '/setlist': 'setlist.html',
    '/css/setlist.css': 'css/setlist.css',
    '/js/shared-utils.js': 'js/shared-utils.js',
    '/js/setlist-style-schema.js': 'js/setlist-style-schema.js',
    '/js/setlist.js': 'js/setlist.js',
  };
  await page.route(origin + '/**', (route) => {
    const requested = new URL(route.request().url()).pathname;
    if (Object.hasOwn(files, requested)) {
      const file = path.join(publicDir, files[requested]);
      const contentType = file.endsWith('.js') ? 'application/javascript'
        : file.endsWith('.css') ? 'text/css' : 'text/html';
      return route.fulfill({ body: fs.readFileSync(file), contentType });
    }
    if (requested === '/api/fonts') return route.fulfill({ json: { success: false } });
    return route.fulfill({ status: 204 });
  });
  await page.goto(origin + '/setlist?layout=minimal-board');
  return {
    page,
    track: page.locator('#mb-track'),
    push: (past, playing = true) => page.evaluate((args) => window.pushSetlist(...args), [past, playing]),
  };
}

const longTitles = ['The Longest Road and the Last Morning', 'A Very Long Second Song for the Setlist'];

test('極簡歌單：暫停與恢復不打斷沒有變動的已唱跑馬燈', { skip, timeout: 120000 }, async (t) => {
  const { page, track, push } = await withSetlist(t);
  await push(longTitles);
  await page.clock.runFor(200);
  await track.evaluate((node) => {
    window.firstTickerSegment = node.firstElementChild;
    window.firstTickerAnimation = node.getAnimations()[0];
  });
  assert.equal(await page.evaluate(() => !!window.firstTickerAnimation), true);
  for (const playing of [false, true, false, true]) {
    await push(longTitles, playing);
    await page.clock.runFor(120);
  }
  assert.equal(await track.evaluate((node) => node.firstElementChild === window.firstTickerSegment), true);
  assert.equal(await track.evaluate((node) => node.getAnimations()[0] === window.firstTickerAnimation), true);
  assert.equal(await track.locator('.mb-seg').count(), 2);
});

test('極簡歌單：同歌單可以改速度、改來源寬度，不累加跑馬燈副本', { skip, timeout: 120000 }, async (t) => {
  const { page, track, push } = await withSetlist(t);
  await push(longTitles);
  await page.clock.runFor(200);
  const duration = () => track.evaluate((node) => parseFloat(node.style.getPropertyValue('--mb-dur')));
  const initial = await duration();
  assert.ok(initial > 6);
  await page.evaluate(() => window.pushTickerSpeed(48));
  await page.clock.runFor(100);
  assert.ok((await duration()) < initial);
  assert.equal(await track.locator('.mb-seg').count(), 2);

  await page.setViewportSize({ width: 1800, height: 300 });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.clock.runFor(250);
  assert.equal(await track.locator('.mb-seg').count(), 1);
  assert.equal(await track.evaluate((node) => node.classList.contains('is-moving')), false);

  await page.setViewportSize({ width: 360, height: 300 });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.clock.runFor(250);
  assert.equal(await track.locator('.mb-seg').count(), 2);
  assert.equal(await track.locator('[aria-hidden="true"]').count(), 1);
});

test('極簡歌單：改已唱歌曲或清空只保留最新內容', { skip, timeout: 120000 }, async (t) => {
  const { page, track, push } = await withSetlist(t);
  await push(longTitles);
  await push(['First short song']);
  await push(['Latest']);
  await page.clock.runFor(200);
  assert.deepEqual(await track.locator('.mb-seg').allTextContents(), ['Latest']);
  assert.equal(await track.evaluate((node) => node.classList.contains('is-moving')), false);
  await push([]);
  await page.clock.runFor(100);
  assert.equal(await page.locator('#mb-foot').evaluate((node) => node.hidden), true);
  assert.equal(await track.textContent(), '');
  assert.equal(await track.evaluate((node) => node.classList.contains('is-moving')), false);
});

test('極簡歌單：來源隱藏期間等待量測，顯示後只建立一份副本', { skip, timeout: 120000 }, async (t) => {
  const { page, track, push } = await withSetlist(t);
  await page.evaluate(() => { document.getElementById('setlist-root').hidden = true; });
  await push(longTitles);
  await page.clock.runFor(650);
  assert.equal(await track.locator('.mb-seg').count(), 1);
  assert.equal(await track.evaluate((node) => node.classList.contains('is-moving')), false);
  await page.evaluate(() => { document.getElementById('setlist-root').hidden = false; });
  await page.clock.runFor(650);
  assert.equal(await track.locator('.mb-seg').count(), 2);
  assert.equal(await track.evaluate((node) => node.classList.contains('is-moving')), true);
});

test('長歌單裁列保留現播、鄰近歌曲和標籤，不逐列觸發排版', { skip }, async (t) => {
  const { page } = await withSetlist(t);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'LayoutCount').value;
  const counts = {};
  for (const [layout, selector] of [['terminal', '#term-list'], ['billboard', '#bb-list'], ['cards', '#cards-list']]) {
    const before = await layouts();
    const result = await page.evaluate(({ layout, selector }) => {
      const tracks = Array.from({ length: 37 }, (_, i) => ({ id: String(i), title: 'Song ' + i, artist: 'Test' }));
      window.pushSnapshot({ layout, active: true, songs: tracks.slice(0, 16), current: tracks[16], upcoming: tracks.slice(17) });
      const box = document.querySelector(selector);
      const titles = [...box.querySelectorAll('.t-line, .bb-name, .card-title')].map(el => el.textContent);
      const labels = [...box.querySelectorAll('[data-group-label]')].map(el => el.dataset.group);
      return { titles, labels, active: box.querySelector('.active').textContent, overflow: box.scrollHeight - box.clientHeight };
    }, { layout, selector });
    counts[layout] = await layouts() - before;
    const n = result.titles.length;
    assert.ok(n > 0 && n < 16);
    const start = 16 - Math.floor(n / 2);
    assert.deepEqual(result.titles, Array.from({ length: n }, (_, i) => 'Song ' + (start + i)));
    assert.deepEqual(result.labels, [...(n > 1 ? ['done'] : []), ...(n > 2 ? ['wait'] : [])]);
    assert.match(result.active, /Song 16/);
    assert.equal(result.overflow, 0);
  }
  assert.ok(Object.values(counts).every(n => n < 15), JSON.stringify(counts));
});
