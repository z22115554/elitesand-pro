'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const origin = 'http://player-add-fixture.test';
const read = (name) => readFileSync(path.join(__dirname, '../public', name), 'utf8');
const scripts = ['player-mode-motion', 'player-mode-switch', 'fixture', 'player-mode'];
const html = read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<\/body>/i,
  scripts.map(s => '<script src="/js/' + s + '.js"></script>').join('') + '</body>');
const source = Object.fromEntries(scripts.filter(s => s !== 'fixture').map(s => ['/js/' + s + '.js', read('js/' + s + '.js')]));
const client = `
  const handlers = new Map(), imports = [], playlistReads = [], notices = [];
  const makeSong = (key, title) => ({ key, title, artist: 'Fixture', ready: true, lyricLevel: 'none', status: 'ready' });
  const viewState = () => ({ mode: 'player', playlists: [], queue: { items: [makeSong('lib:queue', 'Queued song')], currentKey: null },
    playback: { wantPlay: false, started: false, isPlaying: false } });
  window.SocketClient = {
    connected: () => false, on: (event, apply) => handlers.set(event, apply),
    sendWithCallback(event, data, ack) {
      if (event === 'player:library:list') ack({ ok: true, items: [makeSong('lib:library', 'Library song')] });
      else if (event === 'player:playlist:get') {
        playlistReads.push(data.id);
        ack({ ok: true, playlist: { items: [makeSong('yt:' + data.id, 'Saved ' + data.id)] } });
      } else ack({ ok: false });
    },
  };
  window.AppShared = { showToast: (message, level) => notices.push([message, level]) };
  window.PinAuth = {
    fetchWithPin: (url, init) => new Promise(resolve => imports.push({ url, submitted: JSON.parse(init.body).url, resolve })),
  };
  window.fixture = {
    open: () => handlers.get('player:state')(viewState()),
    count: () => imports.length,
    respond: (index, id, ok) => imports[index].resolve({ ok, json: async () => ok
      ? { success: true, playlist: { id, title: 'Saved ' + id, count: 1 } }
      : { success: false, code: 'PLAYLIST_READ_FAILED' } }),
    read: () => ({ notices: [...notices], reads: [...playlistReads],
      rows: [...document.querySelectorAll('#pm-list .pm-row-t')].map(el => el.textContent) }),
  };
`;
source['/js/fixture.js'] = client;

test('paste-in playlist import only opens its result while that action still owns the view', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 90_000,
}, async (t) => {
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  async function setup(t) {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
      if (Object.hasOwn(source, url.pathname)) return route.fulfill({ contentType: 'application/javascript', body: source[url.pathname] });
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(() => fixture.open());
    const row = title => page.waitForFunction(title => fixture.read().rows[0] === title, title);
    await row('Queued song');
    return { page, row,
      submit: async (id, count) => {
        await page.locator('#pm-add-link').click();
        await page.locator('#pm-add-link-input').fill('https://www.youtube.com/playlist?list=PL' + id);
        await page.locator('#pm-add-link-input').press('Enter');
        await page.waitForFunction(count => fixture.count() === count, count);
      },
      library: () => page.locator('[data-pm-view=library]').click(),
      complete: async (index, id, notices, ok = true) => {
        await page.evaluate(([i, id, ok]) => fixture.respond(i, id, ok), [index, id, ok]);
        await page.waitForFunction(count => fixture.read().notices.length === count, notices);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        return page.evaluate(() => fixture.read());
      },
    };
  }

  await t.test('moving to the library keeps it open when the old import succeeds', async (t) => {
    const f = await setup(t);
    await f.submit('First', 1);
    await f.library();
    await f.row('Library song');
    assert.deepEqual(await f.complete(0, 'first', 1), {
      rows: ['Library song'], reads: [], notices: [['playerMode.playlist.added', 'success']],
    });
  });

  await t.test('staying in the same view still opens the imported playlist', async (t) => {
    const f = await setup(t);
    await f.submit('First', 1);
    assert.deepEqual(await f.complete(0, 'first', 1), {
      rows: ['Saved first'], reads: ['first'], notices: [['playerMode.playlist.added', 'success']],
    });
  });

  await t.test('only the latest of two submissions can open a view, in either response order', async (t) => {
    for (const firstFinishesFirst of [false, true]) {
      const f = await setup(t);
      await f.submit('First', 1);
      await f.submit('Second', 2);
      if (firstFinishesFirst) assert.deepEqual((await f.complete(0, 'first', 1)).reads, []);
      const result = await f.complete(1, 'second', firstFinishesFirst ? 2 : 1);
      assert.deepEqual(result.rows, ['Saved second']);
      const final = firstFinishesFirst ? result : await f.complete(0, 'first', 2);
      assert.deepEqual(final.rows, ['Saved second']);
      assert.deepEqual(final.reads, ['second']);
    }
  });

  await t.test('a late failure still gives feedback without re-rendering the new library', async (t) => {
    const f = await setup(t);
    await f.submit('First', 1);
    await f.library();
    await f.row('Library song');
    await f.page.evaluate(() => { window.originalLibraryRow = document.querySelector('#pm-list .pm-row-t'); });
    const result = await f.complete(0, 'first', 1, false);
    assert.deepEqual(result, { rows: ['Library song'], reads: [], notices: [['playerMode.playlist.failed', 'error']] });
    assert.equal(await f.page.evaluate(() => window.originalLibraryRow === document.querySelector('#pm-list .pm-row-t')), true);
  });
});
