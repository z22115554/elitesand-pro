'use strict';

const fs = require('node:fs');
const { test, expect } = require('@playwright/test');

// The program output is a native <audio srcObject> on the shared AudioContext.
// Run the shipped wiring in a real browser: pausing the program must not touch monitoring.
const playback = fs.readFileSync(require.resolve('../../public/js/app-playback.js'), 'utf8').replace(/\r\n/g, '\n');
const start = playback.indexOf('  function ensureDualAudioRouting() {');
const end = playback.indexOf('  function dualSinkKey(', start);
if (start < 0 || end <= start) throw new Error('Dual audio routing unavailable');
const routing = playback.slice(start, end);

test('the native program output carries the real signal and leaves monitoring alone through pause and resume', async ({ page }) => {
  await page.route('**/audit-audio', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<title>Dual audio fixture</title><button type="button">Start audio fixture</button>',
  }));
  await page.goto('/audit-audio');
  await page.evaluate((routing) => {
    document.querySelector('button').addEventListener('click', () => {
      window.audioReady = (async () => {
        const context = new AudioContext({ sinkId: { type: 'none' } });
        const wired = new Function('stCtx', `
          let dualStreamDelay = null, dualHeadphoneDelay, dualStreamGain, dualHeadphoneGain, dualStreamMediaDest, dualStreamAudioEl;
          let dualSinkAppliedKey = '', isPlaying = false, dualHeadphoneDeviceId = '';
          const dualStreamVolume = 1, dualHeadphoneVolume = 1, dualSyncOffsetMs = 0, desktopRouting = true;
          const stInitChain = () => {}, applyDualSyncOffset = () => {}, reportOutputFault = () => {}, recordDualSinkError = () => {};
          ${routing}
          ensureDualAudioRouting();
          const first = dualStreamAudioEl;
          ensureDualAudioRouting();
          return { reused: first === dualStreamAudioEl, program: dualStreamDelay, monitor: dualHeadphoneDelay, monitorOut: dualHeadphoneGain, element: dualStreamAudioEl, stream: dualStreamMediaDest.stream };
        `)(context);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const monitorProbe = context.createAnalyser();
        const programProbe = context.createAnalyser();
        oscillator.connect(gain);
        gain.connect(wired.program);
        gain.connect(wired.monitor);
        wired.monitorOut.connect(monitorProbe);
        oscillator.start();
        await context.resume();
        await wired.element.setSinkId({ type: 'none' }).catch(() => { wired.element.muted = true; });
        await wired.element.play();
        // Read what the element is actually given, not the node that feeds it.
        context.createMediaStreamSource(wired.element.srcObject).connect(programProbe);
        return { context, wired, oscillator, gain, monitorProbe, programProbe };
      })();
    });
  }, routing);
  await page.getByRole('button', { name: 'Start audio fixture' }).click();
  const results = await page.evaluate(async () => {
    const { context, wired, oscillator, gain, monitorProbe, programProbe } = await window.audioReady;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const rms = (analyser) => {
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      return Math.sqrt(data.reduce((sum, sample) => sum + sample * sample, 0) / data.length);
    };
    const media = {
      reused: wired.reused,
      nativeElement: wired.element instanceof HTMLAudioElement,
      sameStream: wired.element.srcObject === wired.stream && wired.stream.getAudioTracks().length === 1,
    };
    const cases = [];
    let seed = 0xe62173bf;
    try {
      for (let i = 0; i < 8; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        gain.gain.value = 0.12 + (seed % 5) * 0.08;
        oscillator.frequency.value = 255 + seed % 800;
        await wired.element.play();
        const playing = { paused: wired.element.paused, context: context.state };
        const from = wired.element.currentTime;
        await wait(160);
        const advanced = wired.element.currentTime > from;
        const withProgram = rms(monitorProbe);
        const audibleProgram = rms(programProbe);
        wired.element.pause();
        const paused = { paused: wired.element.paused, context: context.state };
        await wait(60);
        cases.push({ playing, paused, advanced, target: gain.gain.value / Math.SQRT2, withProgram, audibleProgram, withoutProgram: rms(monitorProbe) });
      }
    } finally {
      oscillator.stop();
      await context.close();
    }
    return { media, cases };
  });
  expect(results.media).toEqual({ reused: true, nativeElement: true, sameStream: true });
  for (const { playing, paused, advanced, target, withProgram, audibleProgram, withoutProgram } of results.cases) {
    expect(playing).toEqual({ paused: false, context: 'running' });
    expect(paused).toEqual({ paused: true, context: 'running' });
    expect(advanced).toBe(true);
    expect(withProgram).toBeCloseTo(target, 1);
    expect(audibleProgram).toBeCloseTo(target, 1);
    expect(withoutProgram).toBeCloseTo(withProgram, 1);
  }
});
