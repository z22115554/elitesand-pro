'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SKIP = process.env.ELITESAND_SKIP_BROWSER_TESTS === '1';
const publicDir = path.join(__dirname, '../public');
const origin = 'http://player-preview.test';
const files = {
  '/': 'index.html',
  '/js/player-mode-switch.js': 'js/player-mode-switch.js',
  '/js/player-mode-motion.js': 'js/player-mode-motion.js',
  '/js/player-mode.js': 'js/player-mode.js',
};

test('播放模式：暫停時換同首歌的歌詞，立刻更新清單與逐字時碼', { skip: SKIP, timeout: 120000 }, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.route(origin + '/**', (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({
      body: fs.readFileSync(path.join(publicDir, file)),
      contentType: file.endsWith('.js') ? 'application/javascript' : 'text/html',
    }) : route.fulfill({ status: 204 });
  });
  await page.addInitScript(() => {
    // Actual playback panel and mode modules, no network and no actual media events.
    const handlers = new Map();
    const oldLine = { text: 'First line', time: 0, words: [{ text: 'First', start: 0 }, { text: ' line', start: 600 }] };
    const lines = [oldLine, { text: 'Old middle verse', time: 2000 }, { text: 'Final line', time: 4000 }];
    const key = 'lib:fixture';
    const item = { key, title: 'Test song', artist: '', status: 'ready' };
    const snapshot = {
      mode: 'player', playlists: [], queue: { items: [item], currentKey: key },
      playback: { wantPlay: false, started: true, isPlaying: false },
    };
    const now = { ...item, ready: true, lyricsPending: false, lyricLevel: 'word', parsedLyrics: lines };
    class PausedAudio extends EventTarget {
      paused = true;
      currentTime = 0;
      load() {}
      pause() { this.paused = true; }
      removeAttribute() {}
    }
    window.Audio = PausedAudio;
    window.SocketClient = {
      connected: () => false,
      on(event, handler) { handlers.set(event, handler); },
      sendWithCallback(event, data, ack) {
        if (event !== 'player:lyrics:set') throw new Error('unexpected event ' + event);
        if (data.key !== key) throw new Error('wrong song');
        // setLyrics() sends state first, then the now payload, then ACK.
        handlers.get('player:state')(snapshot);
        const updated = { ...oldLine, words: [oldLine.words[0], { text: ' line', start: 950 }] };
        handlers.get('player:now')({
          ...now, parsedLyrics: [updated, { text: 'Correct middle verse', time: 2050 }, lines[2]],
        });
        ack({ ok: true });
      },
    };
    window.LyricPicker = {
      open(_track, options) { options.onApply({ lyrics: 'fixture', type: 'krc', source: 'test' }); },
    };
    window.changeOrder = (shuffle, repeat) => handlers.get('player:state')({
      ...snapshot, queue: { ...snapshot.queue, shuffle, repeat },
    });
    window.openPausedPlayer = () => {
      handlers.get('player:state')(snapshot);
      handlers.get('player:now')(now);
    };
  });

  await page.goto(origin + '/');
  const snapshot = () => page.evaluate(() => {
    const list = document.getElementById('pm-lines-list');
    return {
      middle: list.children[1]?.textContent,
      secondWordDelay: list.querySelector('.is-cur .pm-w:nth-child(2)')?.style.getPropertyValue('--pm-s'),
    };
  });
  await page.evaluate(() => window.openPausedPlayer());
  assert.deepEqual(await snapshot(), { middle: 'Old middle verse', secondWordDelay: '0.6s' });
  const retained = await page.evaluate(() => {
    const word = () => document.querySelector('#pm-lines-list .is-cur .pm-w:nth-child(2)');
    const original = word();
    window.changeOrder(true, 'off');
    const shuffle = word() === original && document.getElementById('pm-shuffle').getAttribute('aria-pressed') === 'true';
    window.changeOrder(true, 'all');
    const repeat = word() === original && document.getElementById('pm-repeat').dataset.repeat === 'all';
    return { shuffle, repeat };
  });
  assert.deepEqual(retained, { shuffle: true, repeat: true }, '隨機、循環更新按鈕，不重播當前唱字的進場');
  await page.evaluate(() => document.getElementById('pm-lyrics-swap').click());
  // No playback/seek/timeupdate event is injected between the save and this check.
  assert.deepEqual(await snapshot(), { middle: 'Correct middle verse', secondWordDelay: '0.95s' });
});
