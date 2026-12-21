'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
// Set the temporary profile before any project dependency can cache app paths.
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-jizura-socket-profile-'));
process.env.ELITESAND_DATA_DIR = path.join(profile, 'data');
process.env.ELITESAND_AI_DATA_DIR = process.env.ELITESAND_DATA_DIR;
process.env.ELITESAND_DOWNLOADS_DIR = path.join(profile, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(profile, 'logs');
process.once('exit', () => fs.rmSync(profile, { recursive: true, force: true }));

const express = require('express');
const { Server } = require('socket.io');
// Socket.IO's browser bundle uses native WebSocket on Node 22+ and the existing ws dependency on older Node.
globalThis.WebSocket ||= require('ws');
const { io: connect } = require(path.join(path.dirname(require.resolve('socket.io')), '../client-dist/socket.io.js'));

const { getDisplayRuntimeBuild, renderDisplayRuntimePage } =
  require('../server/services/display-runtime-build');
const engineUrl = '/vendor/jizura/jizura-engine.js';
const engineBefore = 'window.fixtureEngine = "one";\n';
const engineAfter = 'window.fixtureEngine = "replacement";\n';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-jizura-build-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, contents) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  };
  write('display.html', '<!doctype html><html lang="zh-TW"><title>Elitesand Pro</title>'
    + '<link href="/css/display.css"><script src="/js/display.js"></script>'
    + '<script src="/vendor/other.js"></script>'
    + `<script src="${engineUrl}"></script></html>`);
  write('css/display.css', 'body { color: white; }');
  write('js/display.js', 'window.fixturePage = true;');
  write('vendor/other.js', 'window.other = true;');
  write(engineUrl, engineBefore);
  return { dir, write, changeEngine: () => write(engineUrl, engineAfter) };
}

function href(html, prefix) {
  return [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(match => match[1]).find(url => url.startsWith(prefix));
}

function marker(html) {
  const value = html.match(/data-elitesand-display-build="([a-f0-9]+)"/)?.[1];
  assert.match(value || '', /^[a-f0-9]{16}$/);
  return value;
}

function conditionalGet(url, etag) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers: { 'if-none-match': etag } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    }).once('error', reject);
  });
}

function watchPanel() {
  const classes = new Set(), warnings = [];
  const light = {
    classList: {
      add: token => classes.add(token),
      remove: (...tokens) => { for (const token of tokens) classes.delete(token); },
      toggle: (token, on) => on ? classes.add(token) : classes.delete(token),
    },
    setAttribute() {},
  };
  const listeners = new Map();
  runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/app-toast-utils.js'), 'utf8'), {
    window: { addEventListener() {}, I18n: { t: key => key } },
    AppShared: { dom: { displaySourceStatus: light } },
    SocketClient: { on: (event, callback) => listeners.set(event, callback) },
    ErrorHandler: { showToast: (message, kind) => warnings.push([message, kind]) },
  });
  return { light, warnings, handle: listeners.get('client:counts') };
}

test('a JIZURA-only update uses the existing stale-source warning after the old display reports', { timeout: 10_000 }, async (t) => {
  const f = fixture(t);
  const app = express();
  app.get('/display', (_req, res) => {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.type('html').send(renderDisplayRuntimePage(f.dir).html);
  });
  // Same vanilla static asset behavior as the app; no new route or cache headers in the patch.
  app.use(express.static(f.dir, { index: false }));
  const server = http.createServer(app);
  const io = new Server(server);
  const socketHandler = require('../server/routes/socket-handler');
  socketHandler(io, {
    getDisplayBuild: () => getDisplayRuntimeBuild(f.dir).build,
    usageTelemetry: { markCoreUsed: async () => {}, recordFeature() {}, recordIncident() {} },
  });
  const clients = [];
  t.after(async () => {
    for (const client of clients) client.close();
    await new Promise(resolve => io.close(resolve));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const display = connect(base, {
    forceNew: true, reconnection: false, transports: ['websocket'], auth: { clientType: 'display' },
  });
  clients.push(display);
  await new Promise((resolve, reject) => { display.once('connect', resolve); display.once('connect_error', reject); });
  const panel = watchPanel();
  const countsAfter = (event, value, accept) => new Promise(resolve => {
    const handle = counts => {
      if (!accept(counts.displayRuntime)) return;
      display.off('client:counts', handle);
      panel.handle(counts);
      resolve(counts.displayRuntime);
    };
    display.on('client:counts', handle);
    display.emit(event, value);
  });

  const before = await (await fetch(base + '/display')).text();
  const oldMarker = marker(before);
  const oldUrl = href(before, engineUrl);
  await countsAfter('client:type', 'display', r => r.pending === 1);
  const initial = await countsAfter('client:build', { displayBuild: oldMarker }, r => r.pending === 0);
  assert.equal(initial.current, 1);
  assert.deepEqual(panel.warnings, []);

  const original = await fetch(base + oldUrl);
  assert.equal(await original.text(), engineBefore);
  const etag = original.headers.get('etag');
  assert.ok(etag);
  const unchanged = await conditionalGet(base + oldUrl, etag);
  assert.equal(unchanged.status, 304);

  f.changeEngine();
  const after = await (await fetch(base + '/display')).text();
  const newMarker = marker(after);
  const newUrl = href(after, engineUrl);
  const replaced = await conditionalGet(base + oldUrl, etag);
  assert.equal(replaced.status, 200, 'regular HTTP revalidation still finds the replacement');
  assert.equal(replaced.text, engineAfter);
  assert.equal(href(after, '/vendor/other.js'), '/vendor/other.js');
  const twoBuildResult = await countsAfter('client:build', { displayBuild: oldMarker }, r => r.pending === 0);
  assert.deepEqual([twoBuildResult.stale, twoBuildResult.current, panel.light.textContent],
    [1, 0, 'status.lyricsStale']);
  assert.deepEqual(panel.warnings, [['status.lyricsStaleWarning', 'warning']]);
  assert.notEqual(oldMarker, newMarker);
  assert.notEqual(oldUrl, newUrl);
  assert.equal(newUrl, `${engineUrl}?v=${newMarker}`);
  const currentAsset = await fetch(base + newUrl);
  assert.equal(await currentAsset.text(), engineAfter);
  const updatedEtag = currentAsset.headers.get('etag');
  assert.ok(updatedEtag && updatedEtag !== etag);
  assert.equal((await conditionalGet(base + newUrl, updatedEtag)).status, 304);

  const refreshed = await countsAfter('client:build', { displayBuild: newMarker }, r => r.pending === 0);
  assert.deepEqual([refreshed.stale, refreshed.current, panel.light.textContent],
    [0, 1, 'status.lyricsConnected']);
  assert.equal(panel.warnings.length, 1);
});

test('build memoization reads the engine only on change and leaves other vendor assets unversioned', (t) => {
  const f = fixture(t);
  const enginePath = path.join(f.dir, engineUrl);
  const read = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function tracked(file, ...args) {
    if (file === enginePath) reads++;
    return read.call(this, file, ...args);
  };
  try {
    const initial = renderDisplayRuntimePage(f.dir);
    assert.equal(reads, 1);
    for (let i = 0; i < 8; ++i) assert.equal(renderDisplayRuntimePage(f.dir).build, initial.build);
    assert.equal(reads, 1, 'unchanged engine must not be read for reconnects');
    f.write('vendor/other.js', 'window.unimportant = 12345;');
    const other = renderDisplayRuntimePage(f.dir);
    assert.equal(other.build, initial.build);
    assert.equal(href(other.html, '/vendor/other.js'), '/vendor/other.js');
    assert.equal(reads, 1);
    f.changeEngine();
    assert.notEqual(renderDisplayRuntimePage(f.dir).build, initial.build);
    assert.equal(reads, 2);
  } finally {
    fs.readFileSync = read;
  }
});
