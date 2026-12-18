'use strict';

// Real Chromium and live playback code, with only synthetic PCM and loopback I/O.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const test = require('node:test');
const express = require('express');
const publicDir = path.join(__dirname, '../public');
const liveScripts = [
  'shared-utils', 'lyric-word-timing', 'christmas-card-lyrics', 'app-shared', 'playback-sequence',
  'loudness-gain', 'soundtouch-engine', 'app-playback',
].map(name => `/js/${name}.js`);

function silentWave() {
  const sampleRate = 16000;
  const dataLength = sampleRate * 12 * 2;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(dataLength, 40);
  return wav;
}

test('native fallback uses only the current song’s pending seek', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
}, async (t) => {
  const { chromium } = require('playwright');
  const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-native-seek-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const wav = path.join(dir, 'fixture.wav');
  fs.writeFileSync(wav, silentWave());
  const app = express();
  app.get('/', (_, res) => res.type('html').send(html));
  app.get('/js/i18n.js', (_, res) => res.sendFile(path.join(publicDir, 'js/i18n.js')));
  app.get('/audio/:name.wav', (_, res) => res.sendFile(wav));
  for (const url of liveScripts) app.get(url, (_, res) => res.sendFile(path.join(publicDir, url.slice(1))));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.ELITESAND_TEST_BROWSER || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    for (const [mode, filename, position] of [
      ['switch', 'b', 0], ['stop-then-switch', 'b', 0],
      ['same-file-new-entry', 'a', 0], ['same-song', 'a', 5],
    ]) {
      await t.test(mode, async () => {
        const page = await browser.newPage();
        try {
          const errors = [];
          page.on('pageerror', err => errors.push(err.message));
          await page.route('**/*', route => new URL(route.request().url()).origin === origin
            ? route.continue() : route.abort());
          await page.goto(origin, { waitUntil: 'domcontentloaded' });
          await page.evaluate(() => {
            window.SocketClient = { on() {}, send() {}, sendWithCallback() {}, getId: () => 'fixture' };
          });
          for (const url of liveScripts) await page.addScriptTag({ url: origin + url });
          await page.evaluate((mode) => {
            Object.assign(AppShared, {
              setMarqueeText(el, text) { if (el) el.textContent = text; },
              renderLyricsPreview() {}, renderPlaylist() {},
            });
            // Force the existing native fallback without altering the HTMLMediaElement.
            // For same-song seeking, leave decode pending until after metadata arrives.
            SoundTouchEngine.load = () => mode === 'same-song' ? new Promise(() => {}) : Promise.resolve(false);
            const make = (id, filename) => ({ id, entryId: 'occurrence-' + id, title: id, filename, duration: 12 });
            const tracks = [make('A', 'a.wav'), make('B', 'b.wav'), make('C', 'a.wav')];
            AppShared.state.playlist = tracks;
            const media = document.getElementById('audio-player');
            media.addEventListener('loadedmetadata', () => setTimeout(() => {
              window.loaded = [media.currentSrc, media.currentTime];
            }, 0), { once: true });
            const btn = document.body.appendChild(document.createElement('button'));
            btn.id = 'select-fixture-track';
            btn.textContent = '開始測試';
            btn.onclick = () => {
              AppShared.restorePlaybackState(tracks[0], 7, true);
              AppShared.seekToSeconds(8);
              window.readyBeforeSwitch = media.readyState;
              if (mode === 'stop-then-switch') AppShared.stopPlayback();
              if (mode === 'same-song') AppShared.seekToSeconds(5);
              else AppShared.playTrack(mode === 'same-file-new-entry' ? 2 : 1, true);
            };
          }, mode);
          await page.locator('#select-fixture-track').click({ timeout: 5000 });
          await page.waitForFunction(() => window.loaded, null, { timeout: 5000 });
          const { readyBeforeSwitch, loaded } = await page.evaluate(() => ({
            readyBeforeSwitch: window.readyBeforeSwitch, loaded: window.loaded,
          }));
          assert.equal(readyBeforeSwitch, 0);
          assert.equal(new URL(loaded[0]).pathname, `/audio/${filename}.wav`);
          assert.ok(Math.abs(loaded[1] - position) < .5, `expected ${position}s, got ${loaded[1]}s`);
          if (mode !== 'same-song') await page.waitForFunction(() => !document.getElementById('audio-player').paused, null, { timeout: 5000 });
          if (mode === 'same-song') {
            // The translation layer may initialize after restore; only a stopped title is a placeholder.
            await page.addScriptTag({ url: origin + '/js/i18n.js' });
            const labels = await page.evaluate(() => {
              const read = () => ['track-title', 'mini-player-title'].map(id => document.getElementById(id).textContent);
              const restored = read();
              I18n.setLocale('en');
              const switched = read();
              AppShared.stopPlayback();
              const stopped = read();
              I18n.setLocale('ja');
              return [restored, switched, stopped, read()];
            });
            assert.deepEqual(labels, [
              ['A', 'A'], ['A', 'A'], ['Nothing playing', 'Nothing playing'], ['再生していません', '再生していません'],
            ]);
          }
          assert.deepEqual(errors, []);
        } finally {
          await page.close();
        }
      });
    }
  } finally {
    await browser.close();
  }
});
