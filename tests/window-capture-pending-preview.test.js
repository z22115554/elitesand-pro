'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const origin = 'http://capture-preview-fixture.test';
const source = fs.readFileSync(path.join(__dirname, '../public/js/window-capture-backdrop.js'), 'utf8');

test('window preview discards obsolete attempts on Close and OBS handoff', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 120_000,
}, async (t) => {
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());

  async function fixture(t) {
    const page = await browser.newPage();
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url === origin + '/') return route.fulfill({ contentType: 'text/html', body:
        '<!doctype html><div class="obs-preview-wrap"></div><div class="setlist-preview-wrap"></div><script src="/capture.js"></script>' });
      if (url === origin + '/capture.js') return route.fulfill({ contentType: 'application/javascript', body: source });
      return route.abort();
    });
    await page.addInitScript(() => {
      // Renderer-only fixture. No screen, window, mic, or actual Electron IPC is accessed.
      const arms = [], media = [], streams = [], notices = [];
      let connected = false, statusHandler;
      window.ObsWs = { isConnected: () => connected, on: (_event, apply) => { statusHandler = apply; } };
      window.AppShared = { showToast: (...msg) => notices.push(msg) };
      window.ElitesandShell = { windowCapture: {
        listSources: async () => ({ ok: true, sources: [{ id: 'fixture-window', name: 'Fixture window' }] }),
        arm: (id) => new Promise((resolve) => arms.push({ id, resolve })),
      } };
      Object.defineProperty(navigator, 'mediaDevices', { value: {
        getDisplayMedia: () => new Promise((resolve, reject) => media.push({ resolve, reject })),
      } });
      Object.defineProperty(HTMLVideoElement.prototype, 'play', { value: () => Promise.resolve() });
      function settleMedia(index) {
        const stream = new MediaStream();
        const track = new EventTarget();
        track.stopCount = 0;
        track.stop = () => { track.stopCount++; };
        stream.getTracks = () => [track]; stream.getVideoTracks = () => [track];
        streams[index] = { stream, track };
        media[index].resolve(stream);
      }
      function state() {
        const video = document.querySelector('.obs-preview-wrap video');
        return { arms: arms.length, media: media.length, stops: streams.map((s) => s.track.stopCount),
          attached: streams.findIndex(({ stream }) => stream === video?.srcObject),
          dialog: !!document.querySelector('.capture-picker')?.open, notices: notices.length };
      }
      window.fixture = { state, settleMedia, resolveArm: (i, ok) => arms[i].resolve(ok),
        setObs: (on) => { connected = on; statusHandler({ connected }); } };
    });
    await page.goto(origin + '/');
    const open = async () => {
      await page.locator('.obs-preview-wrap .capture-toggle').click();
      await page.locator('.capture-picker-item').waitFor();
    };
    const pick = () => page.locator('.capture-picker-item').click();
    const close = () => page.locator('.capture-picker-close').click();
    const paint = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const state = () => page.evaluate(() => fixture.state());
    const resolveArm = (i, ok = true) => page.evaluate(([i, ok]) => fixture.resolveArm(i, ok), [i, ok]);
    const settleMedia = (i) => page.evaluate((i) => fixture.settleMedia(i), i);
    const setObs = (on) => page.evaluate((on) => fixture.setObs(on), on);
    return { page, open, pick, close, paint, state, resolveArm, settleMedia, setObs };
  }

  await t.test('closed picker does not begin capturing after a delayed readiness reply', async (t) => {
    const f = await fixture(t);
    await f.open(); await f.pick(); await f.close(); await f.resolveArm(0); await f.paint();
    assert.equal((await f.state()).media, 0);
  });

  await t.test('OBS handoff during initialization never attaches the delayed backup stream', async (t) => {
    const f = await fixture(t);
    await f.open(); await f.pick(); await f.resolveArm(0); await f.paint();
    assert.equal((await f.state()).media, 1);
    await f.setObs(true); await f.setObs(false);
    await f.settleMedia(0); await f.paint();
    assert.deepEqual(await f.state(), { arms: 1, media: 1, stops: [1], attached: -1, dialog: false, notices: 0 });
  });

  await t.test('reopening a picker invalidates the old preview, but the new selection still works', async (t) => {
    const f = await fixture(t);
    await f.open(); await f.pick(); await f.resolveArm(0); await f.paint();
    await f.close(); await f.open();
    await f.settleMedia(0); await f.paint();
    assert.deepEqual(await f.state(), { arms: 1, media: 1, stops: [1], attached: -1, dialog: true, notices: 0 });
    await f.pick(); await f.resolveArm(1); await f.paint(); await f.settleMedia(1); await f.paint();
    assert.deepEqual(await f.state(), { arms: 2, media: 2, stops: [1, 0], attached: 1, dialog: false, notices: 0 });
    await f.setObs(true); await f.paint();
    assert.deepEqual(await f.state(), { arms: 2, media: 2, stops: [1, 1], attached: -1, dialog: false, notices: 0 });
  });

  await t.test('an active attempt remains single-flight; a real failure can be retried', async (t) => {
    const f = await fixture(t);
    await f.open(); await f.pick(); await f.pick();
    assert.equal((await f.state()).arms, 1);
    await f.resolveArm(0, false); await f.paint();
    assert.equal(await f.page.locator('.capture-picker-status').textContent(), 'windowCapture.startFailed');
    assert.equal((await f.state()).media, 0);
    await f.pick(); await f.resolveArm(1); await f.paint();
    assert.equal((await f.state()).media, 1);
    await f.settleMedia(0); await f.paint();
    assert.equal((await f.state()).attached, 0);
  });
});
