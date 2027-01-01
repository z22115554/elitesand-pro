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

test('audience pitch compensation crossfades two fixed taps without sweeping the tone', async ({ page }) => {
  const setter = playback.slice(playback.indexOf('  function setAudienceBackingDelay('), playback.indexOf('  /** 手動同步偏移'));
  const peakError = await page.evaluate(async ({ routing, setter }) => {
    const rate = 48000, ctx = new OfflineAudioContext(1, rate, rate);
    const { input, change } = new Function('stCtx', `
      const dualStreamDelay = stCtx.createDelay(1), dualStreamGain = stCtx.createGain();
      const isDualAudioClickTestRunning = () => false;
      ${routing}
      ${setter}
      dualBackingMix = connectDualBacking();
      dualStreamGain.connect(stCtx.destination);
      return { input: dualStreamDelay, change: setAudienceBackingDelay };
    `)(ctx);
    const tone = ctx.createBufferSource();
    tone.buffer = ctx.createBuffer(1, rate, rate);
    const samples = tone.buffer.getChannelData(0);
    for (let i = 0; i < rate; i++) samples[i] = Math.sin(2 * Math.PI * 997 * i / rate);
    const reference = samples.slice();
    tone.connect(input);
    tone.start();
    // Exact render quantum boundaries. A delayed path first connected at switch-on
    // would have no history, so even the first samples of the fade must match.
    const on = 128 * 96, off = 128 * 240;
    const actions = [[on, 35], [off, 0]].map(([frame, ms]) =>
      ctx.suspend(frame / rate).then(() => { change(ms); return ctx.resume(); }));
    const output = (await ctx.startRendering()).getChannelData(0);
    await Promise.all(actions);
    let error = 0;
    for (let i = 0; i < rate; i++) {
      const wet = Math.max(0, Math.min(1, (i - on) / 960, 1 - (i - off) / 960));
      const wanted = reference[i] * (1 - wet) + (reference[i - 1680] || 0) * wet;
      error = Math.max(error, Math.abs(output[i] - wanted));
    }
    return error;
  }, { routing, setter });
  expect(peakError).toBeLessThan(0.001);
});

test('audience vocal focus opens only the presence band, renews and releases without a JS timer', async ({ page }) => {
  const result = await page.evaluate(async (routing) => {
    async function render(hz) {
      const rate = 48000;
      const ctx = new OfflineAudioContext(2, Math.round(rate * 2.4), rate);
      const { input, output, focus } = new Function('stCtx', `
        const dualStreamDelay = stCtx.createDelay(1), dualStreamGain = stCtx.createGain();
        const desktopRouting = true, dualStreamMediaDest = stCtx.createGain();
        ${routing}
        dualBackingMix = connectDualBacking();
        connectAudienceOutput();
        return { input: dualStreamDelay, output: dualStreamMediaDest, focus: scheduleAudienceFocus };
      `)(ctx);
      const tone = ctx.createOscillator(), merger = ctx.createChannelMerger(2);
      tone.frequency.value = hz;
      tone.connect(merger, 0, 0); // monitor reference
      tone.connect(input);
      output.connect(merger, 0, 1);
      merger.connect(ctx.destination);
      tone.start();
      // All suspensions are exact multiples of 128 samples. The last one is the
      // final voice notification; the audio graph must then restore itself.
      const actions = [[0.2, true], [0.4, false], [0.8, true], [1.2, true]].map(([t, active]) =>
        ctx.suspend(t).then(() => { focus(active); return ctx.resume(); }));
      const audio = await ctx.startRendering();
      await Promise.all(actions);
      const ref = audio.getChannelData(0), out = audio.getChannelData(1);
      const db = (t) => {
        let a = 0, b = 0;
        for (let i = Math.round(t * rate); i < Math.round((t + 0.01) * rate); i++) {
          a += ref[i] * ref[i]; b += out[i] * out[i];
        }
        return 10 * Math.log10(b / a);
      };
      return [0.1, 0.21, 0.29, 0.49, 0.62, 1.72, 2.15].map(db);
    }
    return { presence: await render(2400), bass: await render(100) };
  }, routing);
  const [before, attack, held, release, off, renewed, expired] = result.presence;
  for (const db of [before, off, expired, ...result.bass]) expect(Math.abs(db)).toBeLessThan(0.025);
  for (const db of [held, renewed]) expect(db).toBeCloseTo(-2.5, 1);
  for (const db of [attack, release]) {
    expect(db).toBeGreaterThan(-1.8);
    expect(db).toBeLessThan(-0.7);
  }
});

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
