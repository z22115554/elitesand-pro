'use strict';

// Run against the server inside the packaged Mac app. --source exercises the
// same browser interactions from a Windows development machine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');
const { safeRemove } = require('../../server/utils/safe-remove');

// PCM silence in a real WAV. Test decoding, transport and the playback clock
// without using a user's library or sending sound to the audio device.
function wave() {
  const bytes = 24000 * 2 * 30;
  const data = Buffer.alloc(44 + bytes);
  data.write('RIFF'); data.writeUInt32LE(bytes + 36, 4);
  data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(24000, 24); data.writeUInt32LE(48000, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(bytes, 40);
  return data;
}

async function exercise(url, media, output) {
  const filename = 'mac-playback-check.wav';
  fs.writeFileSync(path.join(media, filename), wave(), { flag: 'wx' });
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 1440, height: 900 },
    recordVideo: { dir: output, size: { width: 1152, height: 720 } } });
  try {
    // Only the isolated server is in scope. Do not submit onboarding choices,
    // send telemetry, or make external requests from the browser.
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin !== url) return route.abort();
      if (u.pathname === '/api/eula') return route.fulfill({ json: { required: false } });
      if (u.pathname === '/api/system-check') return route.fulfill({ json: { ffmpeg: { available: true } } });
      if (u.pathname === '/api/mac-beta-diag/status') return route.fulfill({ json: { available: false } });
      return route.continue();
    });
    await context.addInitScript(() => {
      localStorage.setItem('elite-interactive-tour-v3', JSON.stringify({ version: 6, status: 'completed' }));
      localStorage.setItem('es-pin-onboarding-seen', '1');
    });
    const [panel, display, setlist] = await Promise.all(['/panel','/display','/setlist'].map(async route => {
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      assert.equal((await page.goto(url + route, { waitUntil: 'domcontentloaded' })).status(), 200);
      await page.waitForFunction(() => typeof SocketClient !== 'undefined' && SocketClient.connected());
      return page;
    }));
    const title = 'Mac 播放測試';
    const lines = ['準備播放', '歌詞同步', '跳轉完成'];
    const track = { id: 'mac-playback-check', title, artist: 'Elitesand Pro', filename, duration: 30,
      lyricsType: 'lrc', parsedLyrics: lines.map((text,i) => ({ text, time: i * 10000 })),
      lyrics: lines.map((text,i) => '[00:' + i + '0.00]' + text).join('\n') };
    await panel.waitForFunction(() => window.AppShared?.playTrack && AppShared.state.playlist.length === 0);
    const ack = await panel.evaluate(t => new Promise(resolve =>
      SocketClient.sendWithCallback('playlist:add', [t], resolve)), track);
    assert.equal(ack?.ok, true);
    await panel.waitForFunction(() => AppShared.state.playlist.length === 1);
    await panel.evaluate(() => AppShared.playTrack(0, false));
    const button = panel.locator('#btn-play');
    await button.click();
    await panel.waitForFunction(() => AppShared.isPlaying() && AppShared.getPracticePlaybackSnapshot().sourceTime > 1);
    await display.locator('#karaoke-display').getByText(lines[0], { exact: false }).first().waitFor();
    await setlist.waitForFunction(t => document.getElementById('setlist-root').textContent.includes(t), title);
    await panel.screenshot({ path: path.join(output, 'panel.png') });
    await setlist.screenshot({ path: path.join(output, 'setlist.png'), omitBackground: true });
    await button.click();
    await panel.waitForFunction(() => !AppShared.isPlaying());
    await button.click();
    await panel.waitForFunction(() => AppShared.isPlaying());
    await panel.evaluate(() => AppShared.seekToSeconds(21));
    await panel.waitForFunction(() => AppShared.getPracticePlaybackSnapshot().sourceTime > 21.5);
    await display.waitForFunction(t => document.getElementById('karaoke-display').textContent.includes(t), lines[2]);
    await delay(600);
    await display.screenshot({ path: path.join(output, 'display.png'), omitBackground: true });
    for (const [name, page] of Object.entries({ panel, display, setlist })) {
      const video = page.video();
      await page.close();
      await video.saveAs(path.join(output, name + '.webm'));
      await video.delete();
    }
    console.log('Panel, WAV playback, pause, resume, seek, browser-source lyrics and setlist passed');
  } finally {
    await context.close();
    await browser.close();
  }
}

async function main(app, output) {
  const source = app === '--source';
  if (!source && process.platform !== 'darwin') throw Error('Use --source outside macOS');
  fs.mkdirSync(output);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-mac-panel-'));
  const media = path.join(root, 'Elitesand Pro Media');
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = String(probe.address().port);
  const url = 'http://127.0.0.1:' + port;
  await new Promise(resolve => probe.close(resolve));
  const executable = source ? process.execPath : path.join(app, 'Contents/MacOS/Elitesand Pro');
  const args = source ? [path.resolve(__dirname, '../../server/index.js')] : ['--user-data-dir=' + root];
  const child = spawn(executable, args, { windowsHide: true, stdio: 'ignore', env: { ...process.env,
    PORT: port, ELITESAND_SHELL_PORT: port, ELITESAND_SHELL_HEADLESS: '1', OPEN_BROWSER: '0',
    ELITESAND_SHELL_USER_DATA_DIR: root, ELITESAND_SHELL_QUIT_AFTER_READY_MS: '150000',
    ELITESAND_DOWNLOADS_DIR: media, ELITESAND_DATA_DIR: path.join(root, 'data'),
    ELITESAND_AI_DATA_DIR: path.join(root, 'ai'), ELITESAND_LOGS_DIR: path.join(root, 'logs') } });
  const closed = once(child, 'close');
  try {
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) throw Error('Server exited before startup');
      if ((await fetch(url + '/api/health', { signal: AbortSignal.timeout(1500) }).catch(() => null))?.ok) {
        return await exercise(url, media, output);
      }
      await delay(500);
    }
    throw Error('Server did not become ready');
  } finally {
    if (child.exitCode === null) child.kill();
    await closed;
    safeRemove(root);
  }
}

main(process.argv[2], process.argv[3]).catch(error => { console.error(error.message); process.exitCode = 1; });
