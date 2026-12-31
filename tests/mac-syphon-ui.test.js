'use strict';
// Exercise the real HTML, control scripts and localization with isolated renderer bridges.
// Native frame transport has its own integration tests on macOS.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.ELITESAND_TEST_CHROMIUM || undefined }); });
after(async () => { await browser?.close(); });

async function fixture(t, folder, styles) {
  const page = await browser.newPage({ locale: 'zh-TW' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  const dir = path.join(__dirname, '..', folder);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
  await page.route('**/*', route => route.request().resourceType() === 'document' && route.request().frame() === page.mainFrame()
    ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
  await page.goto('http://127.0.0.1/?lang=zh-TW');
  for (const file of styles) await page.addStyleTag({ path: path.join(dir, file) });
  const load = async (...files) => {
    for (const file of files) await page.addScriptTag({ path: path.join(dir, file) });
  };
  return { page, load };
}

for (const platform of ['darwin', 'win32']) {
  const mac = platform === 'darwin';
  test(platform + ' desktop has the matching guide and output controls', async t => {
    const { page, load } = await fixture(t, 'public', ['css/base.css', 'css/panel.css']);
    await page.evaluate(platform => {
      const card = document.querySelector('#spout-output-card');
      document.body.prepend(card);
      card.style.width = '390px';
      const state = {
        available: true, options: { senderName: 'Lyrics', width: 1920, height: 1080, fps: 60 },
        output: { state: 'idle', senderName: 'Lyrics' },
        back: { options: { enabled: false, senderName: 'Background' }, output: { state: 'idle' } },
      };
      if (platform === 'darwin') state.setlist = {
        options: { enabled: false, senderName: 'Elitesand Pro Setlist' }, output: { state: 'idle' },
      };
      window.ElitesandShell = {
        platform, liveStageSupported: true,
        liveStage: async action => { window.lastStageAction = action; return { active: false, phase: 'idle' }; },
        onLiveStageStatus() { return () => {}; },
        spout: {
          getStatus: async () => state,
          saveSettings: async ({ back, setlist, ...front }) => {
            state.options = front;
            state.back.options = back;
            if (setlist) state.setlist.options = setlist;
            return state;
          },
          start: async options => {
            window.started = options;
            state.output.state = 'running';
            if (options.back.enabled) state.back.output = { state: 'running', senderName: options.back.senderName };
            if (options.setlist?.enabled) state.setlist.output.state = 'running';
            return state;
          },
          stop: async () => {
            state.output.state = 'idle';
            state.back.output.state = 'idle';
            if (state.setlist) state.setlist.output.state = 'idle';
            return state;
          },
        },
      };
    }, platform);
    await load('js/i18n.js', 'js/app-spout-output.js', 'js/app-live-stage.js', 'js/live-stage-ui.js');
    assert.equal(await page.isVisible('#spout-gpu'), !mac);
    assert.equal(await page.isVisible('#syphon-setlist-row'), mac);
    const body = await page.innerText('#spout-output-card');
    assert.match(body, mac ? /Syphon/ : /Spout/);
    assert.doesNotMatch(body, mac ? /Spout|Shoost|Windows|輸出用的顯示卡/ : /Syphon/);
    await page.evaluate(() => document.getElementById('stage-page-open').click());
    assert.equal(await page.evaluate(() => window.lastStageAction), 'open');
    await page.evaluate(() => document.getElementById('stage-output').closest('button').click());
    const guide = await page.innerText('#live-stage-guide');
    assert.match(guide, mac ? /Syphon Client/ : /授權與畫質/);
    if (mac) assert.doesNotMatch(guide, /Spout|Windows|授權與畫質/);
    await page.evaluate(() => document.getElementById('live-stage-guide-close').click());
    await page.click('#spout-output-card .switch:has(#spout-back-enabled)');
    if (mac) {
      await page.click('label[for=syphon-setlist-enabled]');
      assert.equal(await page.inputValue('#syphon-setlist-sender-name'), 'Elitesand Pro Setlist');
    }
    await page.click('#spout-output-start');
    const sent = await page.evaluate(() => window.started);
    assert.equal(sent.fps, 60);
    assert.deepEqual(sent.back, { enabled: true, senderName: 'Background' });
    assert.deepEqual(sent.setlist, mac ? { enabled: true, senderName: 'Elitesand Pro Setlist' } : undefined);
    if (mac) {
      assert.match(await page.innerText('#syphon-setlist-status'), /Elitesand Pro Setlist/);
      await page.evaluate(async () => {
        const state = await window.ElitesandShell.spout.getStatus();
        state.output.state = state.back.output.state = 'idle';
      });
      await page.waitForFunction(() => document.querySelector('#spout-output-status').innerText === '部分輸出中');
      assert.ok(await page.isDisabled('#spout-output-start'));
    }
    await page.click('#spout-output-stop');
    assert.ok(await page.isEnabled('#spout-output-start'));
  });

  test(platform + ' Live Stage can open the clean window and send without an avatar or OBS control', async t => {
    const { page, load } = await fixture(t, 'live-stage', ['desk.css', 'live-settings.css']);
    await page.evaluate(platform => {
      const obs = { scenes: [], connected: false, output: false, captureWindow: false };
      window.StageGpu = { platform, control: async action => {
        if (action === 'openCapture') obs.captureWindow = true;
        if (action === 'closeCapture') obs.captureWindow = false;
        if (action === 'startOutput') obs.output = obs.outputRequested = true;
        return { obs: { ...obs, receiving: !!window.clientConnected } };
      } };
      window.StageHost = { active: true };
      window.ready = true;
      let joined = false;
      window.PerformerSource = { getState: () => ({ mode: joined ? 'spout' : 'default' }), connectSpout() { joined = true; } };
    }, platform);
    await load('stage-locale.js', 'lang-live.js', 'schema/live-stage-defaults.js', 'handbook.js',
      'integrations/host/stage-controls.js', 'live-settings.js');
    const panel = await page.innerText('#livePanel');
    assert.match(panel, mac ? /NDISyphon/ : /Spout2/);
    assert.equal(await page.isVisible('#obsControlTitle'), !mac);
    assert.equal(await page.isVisible('#obsClock'), !mac);
    if (mac) {
      assert.doesNotMatch(panel, /Spout|Windows|角色畫質|固定角色|影格同步/);
      assert.doesNotMatch(await page.evaluate(() => JSON.stringify(window.StageHandbook)), /Spout/);
      await page.evaluate(() => {
        document.documentElement.dataset.webglBlocked='1'; window.ready=false;
        window.dispatchEvent(new Event('stage-ready'));
      });
      assert.match(await page.innerText('#obsOutputHelp'), /WebGL 2/);
      assert.ok(await page.isDisabled('#trialSend'));
      assert.ok(await page.isDisabled('#captureWindowBtn'));
      await page.evaluate(() => { window.ready=true; window.dispatchEvent(new Event('stage-ready')); });
    }
    await page.click('#captureWindowBtn');
    assert.match(await page.innerText('#captureWindowBtn'), /關閉/);
    await page.click('#captureWindowBtn');
    await page.click('#trialSend');
    assert.match(await page.innerText('#liveConsentText'), mac ? /Syphon/ : /Spout2/);
    await page.click('#liveConsentApply');
    assert.match(await page.innerText('#obsOutput'), mac ? /Syphon/ : /Spout2/);
    assert.match(await page.innerText('#obsOutputHelp'), mac ? /Elitesand Live Stage。/ : /Elitesand Live Stage PGM/);
    await page.click('#trialLink');
    assert.match(await page.innerText('#vtsInputHint'), mac ? /NDISyphon/ : /Spout2/);
    if (mac) {
      await page.evaluate(() => { window.clientConnected = true; });
      await page.waitForFunction(() => document.querySelector('#obsOutputHelp').innerText.includes('已有接收端'));
      await page.evaluate(() => window.StageLocale.set('en'));
      assert.match(await page.innerText('#obsOutputHelp'), /A client is connected/);
      assert.match(await page.innerText('#vtsInputHint'), /No avatar source found/);
    }
  });
}
