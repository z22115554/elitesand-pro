'use strict';

const express = require('express');
const { chromium } = require('@playwright/test');
const { once } = require('node:events');
const { performance } = require('node:perf_hooks');
const { PNG } = require('pngjs');
const { hash } = require('./compare-source');
const viewport = { width: 1920, height: 1080 };
const args = ['--disable-background-networking', '--disable-gpu', '--disable-accelerated-2d-canvas',
  '--force-color-profile=srgb', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
const now = () => performance.now();
const ms = n => Math.round(n * 10) / 10;

function decode(bytes) {
  const image = PNG.sync.read(bytes);
  if (image.width !== viewport.width || image.height !== viewport.height) throw Error('Unexpected capture resolution');
  return image.data;
}

async function launch(dir) {
  const app = express();
  app.get('/', (_, res) => res.type('html').send('<!doctype html><style>body{margin:0}iframe{display:block;border:0}</style><body></body>'));
  app.use(express.static(dir, { index: false }));
  const browser = await chromium.launch({ headless: true, args });
  const host = app.listen(0, '127.0.0.1');
  await once(host, 'listening');
  const origin = 'http://127.0.0.1:' + host.address().port;
  const config = {
    engine: 'Chromium', version: browser.version(), platform: process.platform, arch: process.arch,
    viewport, args, deviceScaleFactor: 1, color: 'sRGB RGBA8', locale: 'zh-TW',
    input: 'stage postMessage play, offline, muted, RAF samples, fixed render quality',
  };

  // Each show gets a fresh page. No engine caches, fonts or clock state carry
  // over from a different case, even with multiple workers or a partial run.
  async function player(c, design, media, watchNative = false) {
    const errors = [];
    // Each player is a fresh context on loopback. Playwright's blanket
    // service-worker blocker injects code into the sandboxed HTML layer and
    // itself causes a SecurityError there. Leave its isolated origin alone.
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: config.locale });
    try {
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', res => {
        if (!res.ok() && res.status() >= 400) errors.push(res.status() + ' ' + new URL(res.url()).pathname);
      });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort('blockedbyclient');
        const asset = media?.get(url.pathname);
        return asset ? route.fulfill(asset) : route.continue();
      });
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      await page.goto(origin);
      const started = await page.evaluate(async ({ message, watchNative }) => {
        const frame = document.createElement('iframe');
        frame.width = '1920'; frame.height = '1080';
        const events = [], problems = [];
        let notify;
        addEventListener('message', ({ origin, source, data }) => {
          if (origin !== location.origin || source !== frame.contentWindow || data?.source !== 'alert-show-stage') return;
          if (['error', 'design-warning', 'ended'].includes(data.type)) problems.push(JSON.stringify(data));
          events.push(data);
          notify?.();
        });
        function wait(type) {
          return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(Error('Stage timeout: ' + type)), 20000);
            notify = () => {
              const found = events.find(e => e.type === type);
              if (!found && !problems.length) return;
              clearTimeout(timeout);
              notify = null;
              if (problems.length) reject(Error(problems.join('\n'))); else resolve(found);
            };
            notify();
          });
        }
        frame.src = '/alert-show/stage.html?mute=1';
        document.body.appendChild(frame);
        await wait('ready');
        const stage = frame.contentWindow;
        const pending = new Map();
        let seq = 0, completion;
        // Only the stage clock is controlled. t0=0, RAF timestamps in ms.
        // The performance meter must not interpret sparse sampling as a
        // slow device and downscale subsequent frames.
        Object.defineProperty(stage.performance, 'now', { value: () => 0 });
        stage.requestAnimationFrame = fn => { pending.set(++seq, fn); return seq; };
        stage.cancelAnimationFrame = id => pending.delete(id);
        window.nativeCalls = 0;
        if (watchNative) {
          const draw = stage.draw;
          if (typeof draw !== 'function') throw Error('Cannot monitor native draw');
          stage.draw = function (...args) {
            window.nativeCalls++;
            return draw.apply(this, args);
          };
        }
        // The live loop doesn't await the code worker. Observe its actual
        // completion promise before asking Chromium to composite this frame.
        if (message.design?.code?.enabled && message.design.code.draw) {
          const create = stage.AlertDesignPlayer.create;
          stage.AlertDesignPlayer.create = function (...args) {
            const player = create.apply(this, args), original = player.frame;
            player.frame = function (...a) { return completion = original.apply(this, a); };
            return player;
          };
        }
        window.sample = async t => {
          const start = performance.now();
          const tasks = Array.from(pending.keys());
          if (!tasks.length) throw Error('No stage animation callback at ' + t);
          for (const id of tasks) {
            const fn = pending.get(id);
            pending.delete(id);
            if (fn) fn(t * 1000);
          }
          await completion;
          await stage.document.fonts.ready;
          const drawn = performance.now() - start;
          await new Promise(resolve => requestAnimationFrame(resolve));
          if (problems.length) throw Error(problems.join('\n'));
          return drawn;
        };
        window.problems = problems;
        stage.postMessage(message, location.origin);
        return wait('started');
      }, { watchNative, message: {
        ...c.values, id: c.id, tier: c.tier, variant: c.variant, eventType: c.event,
        target: 'alert-show-stage', type: 'play', muted: true, volume: 0, holdSec: 0, anonymous: false,
        ...(design ? { design } : {}),
      } });
      if (started.tier !== c.tier || started.variant !== c.variant || started.id !== c.id) throw Error('Stage selected different template');
      if (Math.abs(started.duration - c.duration) > 1e-6) throw Error('Stage duration ' + started.duration + ' vs ' + c.duration);
      if (errors.length) throw Error(errors.join('\n'));
      return {
        close: () => page.close(),
        async sample(t) {
          const start = now();
          const drawMs = ms(await page.evaluate(value => window.sample(value), t));
          const capture = now();
          const { data } = await session.send('Page.captureScreenshot', {
            format: 'png', fromSurface: true, captureBeyondViewport: false, optimizeForSpeed: true,
          });
          const png = Buffer.from(data, 'base64');
          const captureMs = ms(now() - capture);
          const state = await page.evaluate(() => ({ problems: window.problems, calls: window.nativeCalls }));
          errors.push(...state.problems);
          if (state.calls) errors.push('Unexpected window.draw calls: ' + state.calls);
          if (errors.length) throw Error(errors.join('\n'));
          const rgba = decode(png);
          let opaque = 0, partial = 0;
          for (let i = 3; i < rgba.length; i += 4) {
            if (rgba[i] === 255) opaque++;
            else if (rgba[i] > 0) partial++;
          }
          const rgbaSHA256 = hash(rgba);
          const frame = { t, rgbaSHA256, opaque, partial, drawMs, captureMs, totalMs: ms(now() - start) };
          if (watchNative) frame.nativeDrawCalls = state.calls;
          return { frame, png, rgba };
        },
      };
    } catch (e) {
      await page.close();
      throw e;
    }
  }

  return { config, player, close: async () => { await browser.close(); host.close(); } };
}

module.exports = { launch, decode, now, ms };
