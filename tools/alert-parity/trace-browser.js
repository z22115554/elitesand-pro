'use strict';

const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { chromium } = require('playwright');

// One page, one stage at a time. A new frame owns all of its prototypes,
// textures, fonts and JS caches. The entire timeline stays inside Chromium.
async function sample({ message, count, checkFrame, mode }) {
  const frame = document.createElement('iframe');
  frame.width = 1920; frame.height = 1080;
  const events = [], problems = [];
  let tick;
  function onMessage({ origin, source, data }) {
    if (origin !== location.origin || source !== frame.contentWindow || data?.source !== 'alert-show-stage') return;
    if (['error', 'design-warning', 'ended'].includes(data.type)) problems.push(JSON.stringify(data));
    events.push(data);
    tick?.();
  }
  function wait(type) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Stage timeout: ' + type)), 20000);
      tick = () => {
        const event = events.find(e => e.type === type);
        if (!event && !problems.length) return;
        clearTimeout(timeout);
        tick = null;
        if (problems.length) reject(Error(problems.join('\n')));
        else resolve(event);
      };
      tick();
    });
  }
  addEventListener('message', onMessage);
  try {
    frame.src = '/' + mode + '/alert-show/stage.html?mute=1';
    document.body.appendChild(frame);
    await wait('ready');
    const stage = frame.contentWindow;
    Object.defineProperty(stage.performance, 'now', { value: () => 0 });
    const pending = new Map(), samples = [], trace = stage.installTrace(Boolean(message.design));
    let seq = 0, diagnostic;
    stage.requestAnimationFrame = fn => { pending.set(++seq, fn); return seq; };
    stage.cancelAnimationFrame = id => pending.delete(id);
    stage.postMessage(message, location.origin);
    const started = await wait('started');
    if (started.id !== message.id || started.tier !== message.tier || started.variant !== message.variant)
      throw Error('Wrong stage selection ' + JSON.stringify(started));
    await stage.document.fonts.ready;
    for (let i = 0; i < count; i++) {
      const tasks = Array.from(pending.keys());
      if (!tasks.length) throw Error('Missing stage callback at frame ' + i);
      trace.start(i === checkFrame);
      for (const id of tasks) {
        const fn = pending.get(id);
        pending.delete(id);
        if (fn) fn(i / 60 * 1000);
      }
      const result = trace.finish();
      samples.push(result.sample);
      if (result.detail) diagnostic = result.detail;
    }
    if (!pending.size) throw Error('Stage ended early');
    await new Promise(resolve => setTimeout(resolve, 0));
    if (problems.length) throw Error(problems.join('\n'));
    const stats = trace.stats();
    if (stats.nativeCalls !== (message.design ? 0 : samples.length))
      throw Error('Unexpected native draw count ' + stats.nativeCalls);
    return { started, ...stats, samples, diagnostic };
  } finally {
    removeEventListener('message', onMessage);
    frame.remove();
  }
}

async function launch(ref, local) {
  const app = express();
  app.use((req, res, next) => {
    res.set('Content-Security-Policy', "default-src 'self' blob: data:; style-src 'self' 'unsafe-inline'");
    next();
  });
  app.get('/', (_, res) => res.type('html').send('<!doctype html><body></body>'));
  app.get('/trace-canvas.js', (_, res) => res.sendFile(path.join(__dirname, 'trace-canvas.js')));
  for (const [mode, dir] of Object.entries({ ref, local })) {
    const html = fs.readFileSync(path.join(dir, 'alert-show/stage.html'), 'utf8')
      .replaceAll('src="/js/', 'src="/' + mode + '/js/')
      .replace('<head>', '<head><script src="/trace-canvas.js"></script>');
    app.get('/' + mode + '/alert-show/stage.html', (_, res) => res.type('html').send(html));
    app.use('/' + mode, express.static(dir, { index: false, maxAge: '1h' }));
  }
  const args = ['--disable-background-networking', '--disable-gpu', '--disable-accelerated-2d-canvas',
    '--force-color-profile=srgb', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];
  const browser = await chromium.launch({ headless: true, args });
  const server = app.listen(0, '127.0.0.1');
  const close = async () => { await browser.close(); server.close(); };
  try {
    await once(server, 'listening');
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'zh-TW' });
    const issues = [];
    page.on('pageerror', err => issues.push(err.message));
    page.on('response', res => { if (res.status() >= 400) issues.push(res.status() + ' ' + res.url()); });
    await page.goto('http://127.0.0.1:' + server.address().port);
    return {
      version: browser.version(), close,
      async run(c, design, checkFrame) {
        issues.length = 0;
        // Keep blank canvas metadata exactly as exported. Reference tier and
        // variant are never passed to the candidate player or the recorder.
        const source = design || c;
        const message = { ...c.values, id: c.id, tier: source.tier, variant: source.variant,
          eventType: source.event, target: 'alert-show-stage', type: 'play', muted: true, volume: 0,
          holdSec: 0, anonymous: false, ...(design ? { design } : {}) };
        const count = checkFrame == null ? Math.ceil(c.duration * 60 - 1e-8) : checkFrame + 1;
        const result = await page.evaluate(sample, { message, count, checkFrame, mode: design ? 'local' : 'ref' });
        if (issues.length) throw Error(issues.join('\n'));
        if (Math.abs(result.started.duration - c.duration) > 1e-6) throw Error('Unexpected stage duration');
        return result;
      }
    };
  } catch (e) { await close(); throw e; }
}

module.exports = { launch };
