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
function wave(seconds) {
  const bytes = 24000 * 2 * seconds;
  const data = Buffer.alloc(44 + bytes);
  data.write('RIFF'); data.writeUInt32LE(bytes + 36, 4);
  data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(24000, 24); data.writeUInt32LE(48000, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(bytes, 40);
  return data;
}

// Capture the painted Chromium surface once the content checks have passed.
// Waiting for every unrelated web font in a background tab can stall on macOS.
async function snapshot(page, output, name) {
  console.log('Capturing ' + name);
  await page.bringToFront();
  const session = await page.context().newCDPSession(page);
  try {
    if (name !== 'panel') {
      await session.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    }
    const { data } = await session.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(data, 'base64'));
  } finally {
    await session.detach();
  }
}

async function checkAudioSetup(panel, packaged) {
  await panel.waitForFunction(() => window.AudioComponentSetup?.startupSettled ||
    document.getElementById('audio-setup-modal')?.open);
  const dialog = panel.locator('#audio-setup-modal[open]');
  if (await dialog.count()) {
    // Only the disposable packaged Mac profile may install the tools. A
    // source-only check relies on the developer's existing FFmpeg pair.
    assert(packaged, 'Source playback check requires FFmpeg and ffprobe on PATH');
    const install = panel.locator('#audio-setup-install');
    if (!await panel.locator('#audio-setup-sources a').count()) {
      // An initial status timeout makes the first click retry discovery.
      await install.click();
      await panel.waitForFunction(() => window.AudioComponentSetup.startupSettled ||
        document.querySelector('#audio-setup-sources a'));
    }
    if (await dialog.count()) {
      const [response] = await Promise.all([
        panel.waitForResponse(r => new URL(r.url()).pathname === '/api/ffmpeg/download'
          && r.request().method() === 'POST', { timeout: 180000 }),
        install.click(),
      ]);
      const result = await response.json();
      assert.equal(result.ok, true, 'Audio component installation failed');
      console.log('Audio component installation completed through the panel');
    }
  }
  await panel.waitForFunction(() => window.AudioComponentSetup.startupSettled);
  const check = await panel.evaluate(async () => {
    const r = await PinAuth.fetchWithPin('/api/system-check', { cache: 'no-store' });
    const tools = (await r.json()).ffmpeg;
    return tools?.available && tools?.ffprobeAvailable;
  });
  assert.equal(check, true, 'Packaged server could not run both FFmpeg and ffprobe');
  console.log('Panel FFmpeg and ffprobe verified');
}

async function exercise(url, media, output, packaged) {
  const filename = 'mac-playback-check.wav';
  const duration = 90; // Leave headroom after seeking even on a busy CI runner.
  fs.writeFileSync(path.join(media, filename), wave(duration), { flag: 'wx' });
  const browser = await chromium.launch();
  const options = { locale: 'zh-TW', viewport: { width: 1440, height: 900 } };
  // Record only the panel. The two OBS pages use a separate browser session.
  const controls = await browser.newContext({ ...options,
    recordVideo: { dir: output, size: { width: 1152, height: 720 } } });
  const overlays = await browser.newContext(options);
  try {
    // Only the isolated server is in scope. Do not submit onboarding choices,
    // send telemetry, or make external requests from the browser.
    const routeLocal = route => {
      const u = new URL(route.request().url());
      if (u.origin !== url) return route.abort();
      if (u.pathname === '/api/eula') return route.fulfill({ json: { required: false } });
      if (u.pathname === '/api/mac-beta-diag/status') return route.fulfill({ json: { available: false } });
      return route.continue();
    };
    await Promise.all([controls, overlays].map(context => context.route('**/*', routeLocal)));
    await controls.addInitScript(() => {
      localStorage.setItem('elite-interactive-tour-v3', JSON.stringify({ version: 6, status: 'completed' }));
      localStorage.setItem('es-pin-onboarding-seen', '1');
    });
    const [panel, display, setlist] = await Promise.all(['/panel','/display','/setlist'].map(async route => {
      const page = await (route === '/panel' ? controls : overlays).newPage();
      page.setDefaultTimeout(30000);
      assert.equal((await page.goto(url + route, { waitUntil: 'domcontentloaded' })).status(), 200);
      await page.waitForFunction(() => typeof SocketClient !== 'undefined' && SocketClient.connected());
      return page;
    }));
    await checkAudioSetup(panel, packaged);
    const title = 'Mac 播放測試';
    const lines = ['準備播放', '歌詞同步', '跳轉完成'];
    const track = { id: 'mac-playback-check', title, artist: 'Elitesand Pro', filename, duration,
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
    console.log('Playback clock, initial lyric and setlist passed');
    await button.click();
    await panel.waitForFunction(() => !AppShared.isPlaying());
    await button.click();
    await panel.waitForFunction(() => AppShared.isPlaying());
    await panel.evaluate(() => AppShared.seekToSeconds(21));
    await panel.waitForFunction(() => AppShared.getPracticePlaybackSnapshot().sourceTime > 21.5);
    await display.waitForFunction(t => document.getElementById('karaoke-display').textContent.includes(t), lines[2]);
    console.log('Pause, resume and lyric seek passed');
    await button.click();
    await panel.waitForFunction(() => !AppShared.isPlaying());
    await delay(600);
    await snapshot(display, output, 'display');
    await snapshot(setlist, output, 'setlist');
    await snapshot(panel, output, 'panel');
    const video = panel.video();
    await panel.close();
    await video.saveAs(path.join(output, 'panel.webm'));
    await video.delete();
    console.log('Panel, WAV playback, pause, resume, seek, browser-source lyrics and setlist passed');
  } finally {
    await Promise.all([controls.close(), overlays.close()]);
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
    ELITESAND_SHELL_USER_DATA_DIR: root, ELITESAND_SHELL_QUIT_AFTER_READY_MS: '300000',
    ELITESAND_DOWNLOADS_DIR: media, ELITESAND_DATA_DIR: path.join(root, 'data'),
    ELITESAND_AI_DATA_DIR: path.join(root, 'ai'), ELITESAND_LOGS_DIR: path.join(root, 'logs') } });
  const closed = once(child, 'close');
  try {
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) throw Error('Server exited before startup');
      if ((await fetch(url + '/api/health', { signal: AbortSignal.timeout(1500) }).catch(() => null))?.ok) {
        return await exercise(url, media, output, !source);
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

main(process.argv[2], process.argv[3]).catch(error => { console.error(error.stack); process.exitCode = 1; });
