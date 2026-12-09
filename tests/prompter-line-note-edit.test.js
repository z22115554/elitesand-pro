'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('跟唱視圖：同步同一份歌詞或其他筆記時保留逐句筆記輸入，不覆蓋別句', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
}, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1250, height: 860 }, reducedMotion: 'reduce' });
  const origin = 'http://prompter-note.test';
  const files = new Set(['/prompter.html', '/js/shared-utils.js', '/js/playlist-state.js', '/js/i18n.js',
    '/js/prompter.js', '/css/base.css', '/css/prompter.css']);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!files.has(url.pathname)) return route.fulfill({ status: 204 });
    const contentType = url.pathname.endsWith('.js') ? 'application/javascript' :
      url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
    return route.fulfill({ body: fs.readFileSync(path.join(__dirname, '../public', url.pathname)), contentType });
  });
  await page.addInitScript(() => {
    const listeners = new Map();
    const byId = {
      A: { songNote: '', lines: [{ time: 1000, text: 'First line', note: 'Initial' }] },
      B: { songNote: '', lines: [] },
    };
    window.saves = [];
    window.SocketClient = {
      init() {},
      on(event, handler) { listeners.set(event, handler); },
      send() {},
      sendWithCallback(event, data, callback) {
        if (event === 'song-notes:get') return callback({ ok: true, trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
        if (event !== 'song-notes:set') return;
        window.saves.push(structuredClone(data));
        byId[data.trackId] = { ...byId[data.trackId], lines: structuredClone(data.lines) };
        listeners.get('song-notes:updated')({ trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
        callback({ ok: true, trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
      },
    };
    window.syncTrack = (id, secondText = 'Second line') => {
      const track = {
        id, entryId: 'entry-' + id, title: id,
        parsedLyrics: [{ time: 1000, text: 'First line' }, { time: 4000, text: secondText }],
      };
      listeners.get('state:sync')({ playlist: [track], currentTrack: track, isPlaying: false, currentTime: 1.2 });
    };
    window.updateNoteFromOtherPanel = () => {
      byId.A.lines = [
        { time: 1000, text: 'First line', note: 'Remote first' },
        { time: 4000, text: 'Second line', note: 'Remote second' },
      ];
      listeners.get('song-notes:updated')({ trackId: 'A', notes: structuredClone(byId.A) });
    };
  });
  await page.goto(origin + '/prompter.html');
  assert.deepEqual(errors, []);
  await page.evaluate(() => window.syncTrack('A'));

  await page.locator('.pt-line-note[data-note-index="0"]').click();
  const edit = page.locator('.pt-line-note-input');
  await edit.fill('My local draft');
  await edit.evaluate(node => { window.originalEditor = node; node.setSelectionRange(3, 5); });
  await page.evaluate(() => window.updateNoteFromOtherPanel());
  assert.equal(await edit.count(), 1, '同首其他裝置更新時不拆掉正在打字的逐句筆記');
  await page.evaluate(() => window.syncTrack('A'));
  assert.equal(await edit.evaluate(node => node === window.originalEditor && node === document.activeElement), true);
  assert.deepEqual(await edit.evaluate(node => [node.value, node.selectionStart, node.selectionEnd]), ['My local draft', 3, 5]);
  assert.deepEqual(await page.evaluate(() => window.saves), [], '同步不會替使用者提早存檔');
  await edit.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.saves), [{
    trackId: 'A', lines: [
      { time: 1000, text: 'First line', note: 'My local draft' },
      { time: 4000, text: 'Second line', note: 'Remote second' },
    ],
  }]);
  assert.deepEqual(await page.locator('.pt-line-note').allTextContents(), ['My local draft', 'Remote second']);

  await page.locator('.pt-line-note[data-note-index="0"]').click();
  await edit.fill('Not for song B');
  await page.evaluate(() => window.syncTrack('B', 'B second line'));
  assert.equal(await edit.count(), 0);
  assert.equal(await page.locator('.pt-line-text').last().innerText(), 'B second line');
  assert.equal(await page.evaluate(() => window.saves.length), 1, '換歌不會把未確認內容送給 B');
  assert.deepEqual(errors, []);
});
