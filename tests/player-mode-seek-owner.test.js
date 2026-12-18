'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const origin = 'http://player-seek.test';
const root = path.join(__dirname, '..', 'public');
const skip = process.env.ELITESAND_SKIP_BROWSER_TESTS === '1';

// Two different local test WAVs, served entirely by Playwright.
function silentWav(seconds) {
  const pcmBytes = 8000 * 2 * seconds;
  const buf = Buffer.alloc(44 + pcmBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24);
  buf.writeUInt32LE(16000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(pcmBytes, 40);
  return buf;
}

test('播放模式快轉：只定位這次拖曳開始時的歌曲，下一次操作照常', { skip, timeout: 60000 }, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const files = {
    '/': ['index.html', 'text/html'],
    '/css/player-mode.css': ['css/player-mode.css', 'text/css'],
    '/js/player-mode-switch.js': ['js/player-mode-switch.js', 'application/javascript'],
    '/js/player-mode-motion.js': ['js/player-mode-motion.js', 'application/javascript'],
    '/js/player-mode.js': ['js/player-mode.js', 'application/javascript'],
  };
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/a.wav' || url.pathname === '/b.wav') {
      const wav = silentWav(url.pathname === '/a.wav' ? 12 : 20);
      const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '');
      const headers = { 'accept-ranges': 'bytes' };
      if (range) {
        const start = Number(range[1]);
        const end = Math.min(wav.length - 1, range[2] ? Number(range[2]) : wav.length - 1);
        headers['content-range'] = `bytes ${start}-${end}/${wav.length}`;
        return route.fulfill({ status: 206, headers, body: wav.subarray(start, end + 1), contentType: 'audio/wav' });
      }
      return route.fulfill({ headers, body: wav, contentType: 'audio/wav' });
    }
    const file = files[url.pathname];
    return file ? route.fulfill({ body: fs.readFileSync(path.join(root, file[0])), contentType: file[1] })
      : route.fulfill({ status: 204 });
  });
  await page.addInitScript(() => {
    const handlers = new Map();
    const calls = [];
    const NativeAudio = window.Audio;
    window.Audio = function () {
      const audio = new NativeAudio();
      window.testAudio = audio;
      return audio;
    };
    window.seekCalls = calls;
    window.SocketClient = {
      connected: () => false,
      getId: () => 'seek-panel',
      on(event, handler) { handlers.set(event, handler); },
      send(event, data) { calls.push({ event, data }); },
    };
    window.selectSong = (song) => {
      const key = 'lib:' + song;
      const item = { key, title: song, artist: '', status: 'ready', ready: true, audioUrl: '/' + song + '.wav' };
      window.playbackState = (playing, owner = 'seek-panel', wantPlay = playing) => handlers.get('player:state')({
        mode: 'player', playlists: [], queue: { items: [item], currentKey: key },
        playback: { wantPlay, started: true, isPlaying: playing, outputSocketId: owner },
      });
      window.playbackState(false);
      handlers.get('player:now')({ ...item, lyricLevel: 'none', duration: song === 'a' ? 12 : 20 });
    };
  });
  await page.goto(origin + '/');
  const seek = page.locator('#pm-seek');
  const load = async (song) => {
    await page.evaluate(song => window.selectSong(song), song);
    await page.waitForFunction(song => window.testAudio.currentSrc.endsWith('/' + song + '.wav') && window.testAudio.readyState >= 3, song);
  };
  await load('a');
  await seek.scrollIntoViewIfNeeded();
  const bounds = await seek.boundingBox();
  const middle = bounds.y + bounds.height / 2;
  const start = async (from, to) => {
    await page.mouse.move(bounds.x + bounds.width * from, middle);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * to, middle, { steps: 3 });
  };
  const seekCalls = () => page.evaluate(() => window.seekCalls);
  await start(0.2, 0.62);
  assert(Number(await seek.inputValue()) > 40, '真滑鼠已在 A 的滑桿移動');
  const preview = () => seek.evaluate((el) => ({
    time: document.getElementById('pm-time-cur').textContent,
    fill: parseFloat(el.style.getPropertyValue('--pm-fill')),
    value: Number(el.value), max: Number(el.max),
  }));
  const held = await preview();
  assert.equal(held.time, '0:' + String(Math.floor(held.value / 10)).padStart(2, '0'));
  assert.ok(Math.abs(held.fill - held.value / held.max * 100) < 0.01);
  await page.evaluate(() => window.testAudio.dispatchEvent(new Event('timeupdate')));
  assert.deepEqual(await preview(), held, '鬆手前播放進度不能蓋掉拖曳時間或填色');
  assert.deepEqual(await seekCalls(), [], '拖曳途中只預覽，不送跳轉');
  await load('b');
  await page.mouse.up();
  assert.deepEqual(await seekCalls(), [], 'A 放開滑鼠不能定位剛載好的 B');
  assert.equal(await page.evaluate(() => testAudio.currentTime), 0);
  assert.equal(await seek.inputValue(), '0', '滑桿回到 B 的實際時間');

  await start(0.29, 0.53);
  await page.mouse.up();
  const wanted = (await seekCalls()).find(x => x.event === 'player:seek');
  assert.equal(wanted.data.key, 'lib:b');
  assert(wanted.data.time > 8 && wanted.data.time < 13);
  await page.waitForFunction(time => Math.abs(window.testAudio.currentTime - time) < 0.01, wanted.data.time);
  await seek.focus();
  await page.keyboard.press('ArrowRight');
  const afterKey = (await seekCalls()).filter(x => x.event === 'player:seek');
  assert.equal(afterKey.length, 2);
  assert.equal(afterKey[1].data.key, 'lib:b');
  assert(afterKey[1].data.time > wanted.data.time);

  await load('a');
  await start(0.2, 0.7);
  await load('b');
  await load('a');
  await page.mouse.up();
  assert.equal((await seekCalls()).filter(x => x.event === 'player:seek').length, 2, '換回同一首也是新一次載入');
  assert.equal(await page.evaluate(() => testAudio.currentTime), 0);

  // 重連後從上次播放的位置繼續。讓真實的 play() 在尚未完成時收到暫停。
  const reason = await page.evaluate(() => new Promise(resolve => {
    const play = testAudio.play.bind(testAudio);
    testAudio.play = () => {
      const attempt = play();
      playbackState(false);
      attempt.then(() => resolve('played'), error => resolve(error.name));
      return attempt;
    };
    SocketClient.sendWithCallback = (event, data, reply) => {
      seekCalls.push({ event, data });
      if (event === 'player:start') playbackState(true);
      reply({ ok: true, currentTime: 5 });
    };
    playbackState(false, null, true);
  }));
  assert.equal(reason, 'AbortError');
  assert.equal(await page.evaluate(() => testAudio.paused), true);
  assert.deepEqual((await seekCalls()).filter(x => ['player:start', 'player:failed'].includes(x.event)).map(x => x.event),
    ['player:start'], '主動暫停不能把正常的歌曲標為失敗並跳歌');
  assert.deepEqual(errors, []);
});
