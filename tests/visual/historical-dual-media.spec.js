'use strict';

const fs = require('node:fs');
const { test, expect } = require('@playwright/test');

const playback = fs.readFileSync(require.resolve('../../public/js/app-playback.js'), 'utf8');
const start = playback.indexOf('  function createDualStreamOutput(');
const end = playback.indexOf('  function ensureDualAudioRouting(', start);
if (start < 0 || end <= start) throw new Error('Program audio output factory unavailable');
const factory = playback.slice(start, end);

test('native Web Audio keeps the program stream on a separate media graph and preserves monitoring through pause and resume', async ({ page }) => {
  await page.route('**/audit-audio', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<title>Dual audio fixture</title><button type="button">Start audio fixture</button>',
  }));
  await page.goto('/audit-audio');
  await page.evaluate((factory) => {
    const Context = window.AudioContext;
    const silent = { type: 'none' };
    let program;
    let measured;
    let receivedStream;
    const calls = [];
    class ProbeContext extends Context {
      constructor(options) {
        super({ ...options, sinkId: silent });
        program = this;
      }
      createMediaStreamSource(stream) {
        receivedStream = stream;
        const node = super.createMediaStreamSource(stream);
        const connect = node.connect;
        measured = this.createAnalyser();
        connect.call(node, measured);
        node.connect = (destination) => {
          calls.push(destination === this.destination);
          return connect.call(node, destination);
        };
        return node;
      }
    }
    const create = new Function('window', factory + '\nreturn createDualStreamOutput;')({ AudioContext: ProbeContext });
    const rms = (analyser) => {
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      return Math.sqrt(data.reduce((sum, sample) => sum + sample * sample, 0) / data.length);
    };
    document.querySelector('button').addEventListener('click', () => {
      window.audioReady = (async () => {
        const monitor = new Context({ sinkId: silent });
        const bridge = monitor.createMediaStreamDestination();
        const oscillator = monitor.createOscillator();
        const gain = monitor.createGain();
        const comparator = monitor.createAnalyser();
        oscillator.connect(gain);
        gain.connect(bridge);
        gain.connect(comparator);
        comparator.connect(monitor.destination);
        const output = create(bridge.stream);
        oscillator.start();
        await monitor.resume();
        return { monitor, output, oscillator, gain, comparator, bridge };
      })();
    });
    window.audioProbe = () => ({ program, measured, calls, receivedStream, rms });
  }, factory);
  await page.getByRole('button', { name: 'Start audio fixture' }).click();
  const results = await page.evaluate(async () => {
    const { monitor, output, oscillator, gain, comparator, bridge } = await window.audioReady;
    const { program, measured, calls, receivedStream, rms } = window.audioProbe();
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const cases = [];
    const media = {
      wired: calls.length === 1 && calls[0] === true,
      trueMediaStream: receivedStream === bridge.stream && receivedStream instanceof MediaStream,
      separate: program !== monitor,
      silentOutputs: program.sinkId?.type === 'none' && monitor.sinkId?.type === 'none',
      usesMediaElement: Boolean(document.querySelector('audio, video')),
    };
    let seed = 0xe62173bf;
    try {
      for (let i = 0; i < 8; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        gain.gain.value = 0.12 + (seed % 5) * 0.08;
        oscillator.frequency.value = 255 + seed % 800;
        await output.setSinkId({ type: 'none' });
        await output.play();
        const before = { paused: output.paused, program: program.state, monitor: monitor.state };
        await wait(105);
        // A MediaStreamDestination is stereo by default. Compare RMS rather
        // than samples, since transport and renderer quantize at different times.
        const withProgram = rms(comparator);
        const audibleProgram = rms(measured);
        output.pause();
        for (let k = 0; k < 40 && program.state !== 'suspended'; k++) await wait(10);
        const after = { paused: output.paused, program: program.state, monitor: monitor.state };
        await wait(55);
        const withoutProgram = rms(comparator);
        cases.push({ before, after, target: gain.gain.value / Math.SQRT2, withProgram, audibleProgram, withoutProgram });
      }
    } finally {
      oscillator.stop();
      await Promise.all([monitor.close(), program.close()]);
    }
    return { media, cases };
  });
  expect(results.media).toEqual({ wired: true, trueMediaStream: true, separate: true, silentOutputs: true, usesMediaElement: false });
  for (const { before, after, target, withProgram, audibleProgram, withoutProgram } of results.cases) {
    expect(before).toEqual({ paused: false, program: 'running', monitor: 'running' });
    expect(after).toEqual({ paused: true, program: 'suspended', monitor: 'running' });
    expect(withProgram).toBeCloseTo(target, 1);
    expect(audibleProgram).toBeCloseTo(target, 1);
    expect(withoutProgram).toBeCloseTo(withProgram, 1);
  }
});
