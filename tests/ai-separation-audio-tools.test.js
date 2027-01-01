'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-separation-audio-tools-'));
for (const name of ['DATA', 'DOWNLOADS', 'LOGS']) process.env[`ELITESAND_${name}_DIR`] = path.join(root, name);
const config = require('../server/utils/load-config');
config.anonymousUsageEnabled = false;
const provider = require('../server/services/ffmpeg-provider');
const runtime = require('../server/services/ai-runtime-provider');
const bundle = require('../server/services/ai-separation-bundle');
const routes = require('../server/routes/api/separation');
const i18n = require('../public/js/i18n');
const client = fs.readFileSync(path.join(__dirname, '../public/js/ai-separation-client.js'), 'utf8');

test.after(() => fs.rmSync(root, { force: true, recursive: true }));

function panel(origin, language = 'zh-TW') {
  const requests = [], toasts = [];
  const window = {
    addEventListener() {},
    AppShared: { showToast: (...args) => toasts.push(args) },
    I18n: { t: (key, vars) => (i18n.catalogs[language][key] || key).replace('{tool}', vars?.tool || '') },
  };
  const ctx = {
    window, AbortSignal, document: { getElementById: () => null }, SocketClient: { on() {} },
    localStorage: { getItem() { return null; }, removeItem() {} },
    fetch(url, options) { requests.push(url); return fetch(origin + url, options); },
    AccessAuth: { headers: () => ({}) },
  };
  vm.runInNewContext(client, ctx);
  return { ensureReady: window.AiSeparation.ensureReady, requests, toasts };
}

async function withLocalRouter(t, run) {
  t.mock.method(runtime, 'isAvailable', () => true);
  t.mock.method(runtime, 'isModelAvailable', () => true);
  t.mock.method(provider, 'downloadFfmpeg', () => { assert.fail('readiness checks must not trigger a download'); });
  const ffmpeg = path.join(root, 'ffmpeg'), ffprobe = path.join(root, 'ffprobe');
  const setExit = (file, exit) => fs.writeFileSync(file, `#!/bin/sh\nprintf 'local test program\\n'\nexit ${exit}\n`, { mode: 0o755 });
  setExit(ffmpeg, 0);
  setExit(ffprobe, 0);
  config.ffmpegPath = ffmpeg;
  const app = express();
  const requests = [];
  let onRequest = null;
  app.use((req, _res, next) => { requests.push(req.path); onRequest?.(req.path); next(); });
  app.use('/api', routes);
  const server = await new Promise(resolve => { const pending = app.listen(0, '127.0.0.1', () => resolve(pending)); });
  try {
    await run(`http://127.0.0.1:${server.address().port}`, code => setExit(ffprobe, code), code => setExit(ffmpeg, code), {
      requests,
      observe: (fn) => { onRequest = fn; },
    });
  }
  finally {
    config.ffmpegPath = '';
    await new Promise(resolve => server.close(resolve));
  }
}

test('an existing but broken ffprobe is named before opening a separation job; manual retry sees the repaired copy', { skip: process.platform === 'win32' }, async t => {
  await withLocalRouter(t, async (origin, setProbe) => {
    setProbe(23);
    const cheap = await fetch(origin + '/api/ai-separation/bundle-status').then(r => r.json());
    assert.equal(cheap.available, true, 'polling is still cheap; file presence is not verified readiness');
    const ui = panel(origin);
    assert.equal(await ui.ensureReady(), false);
    assert.match(ui.toasts[0][0], /FFprobe.*FFPROBE_CHECK_ERROR/);
    assert.doesNotMatch(ui.toasts[0][0], /local test program|ai-separation-audio-tools-/);
    assert.equal(ui.toasts[0][1], 'error');
    setProbe(0);
    assert.equal(await ui.ensureReady(), true);
    assert.equal(ui.toasts.length, 1);
    assert.ok(!ui.requests.some(url => url.includes('download')));
  });
});

test('an existing but broken ffmpeg is named in all six languages, even with a healthy ffprobe', { skip: process.platform === 'win32' }, async t => {
  await withLocalRouter(t, async (origin, _setProbe, setFfmpeg) => {
    setFfmpeg(23);
    for (const lang of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
      const ui = panel(origin, lang);
      assert.equal(await ui.ensureReady(), false, lang);
      assert.match(ui.toasts[0][0], /FFmpeg.*FFMPEG_CHECK_ERROR/, lang);
      assert.doesNotMatch(ui.toasts[0][0], /guide\.toolProbeError|FFPROBE_CHECK_/, lang);
    }
  });
});

test('polling does not run probes and simultaneous explicit checks share the same pending work', { skip: process.platform === 'win32', timeout: 5000 }, async t => {
  await withLocalRouter(t, async (origin, _probe, _ffmpeg, http) => {
    const real = bundle.checkAudioTools;
    const audioPath = '/api/ai-separation/audio-tools';
    let release, started;
    const startedCheck = new Promise(resolve => { started = resolve; });
    const wait = new Promise(resolve => { release = resolve; });
    const check = t.mock.method(bundle, 'checkAudioTools', async () => {
      started();
      await wait;
      return real();
    });
    const fetchAudio = () => fetch(origin + audioPath, { method: 'POST' }).then(r => r.json());
    let explicit;
    try {
      await Promise.all(Array.from({ length: 5 }, () => fetch(origin + '/api/ai-separation/bundle-status').then(r => r.json())));
      const incidental = await fetch(origin + audioPath);
      assert.equal(incidental.status, 404, 'links and speculative GETs do not start tools');
      assert.equal(check.mock.callCount(), 0);
      const bothArrived = new Promise((resolve) => {
        http.observe((p) => {
          if (p === audioPath && http.requests.filter(r => r === audioPath).length === 3) resolve();
        });
      });
      explicit = [fetchAudio(), fetchAudio()];
      await Promise.all([startedCheck, bothArrived]);
      assert.equal(check.mock.callCount(), 1);
    } finally { release(); }
    assert.deepEqual(await Promise.all(explicit), [{ ready: true, problems: [] }, { ready: true, problems: [] }]);
    assert.equal(check.mock.callCount(), 1);
  });
});

test('temporary route failures are shown as unverified rather than a missing executable', { skip: process.platform === 'win32' }, async t => {
  await withLocalRouter(t, async (origin) => {
    t.mock.method(bundle, 'checkAudioTools', async () => { throw new Error('/private/test'); });
    const ui = panel(origin);
    assert.equal(await ui.ensureReady(), false);
    assert.equal(ui.toasts[0][0], i18n.catalogs['zh-TW']['audioSetup.checkFailed']);
    assert.doesNotMatch(ui.toasts[0][0], /private/);
  });
});
