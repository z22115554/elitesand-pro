'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const panelSource = read('public/js/app-alert-show.js');
const routeSource = read('server/routes/handlers/overlay-show.js');
const indexSource = read('server/index.js');
const { createOverlayShow, DEFAULTS, CATALOG } = require('../server/services/overlay-show');
const noop = () => {};
const flush = () => new Promise(setImmediate);

function section(source, start, stop) {
  const from = source.indexOf(start);
  const to = source.indexOf(stop, from + 1);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}

function fixture() {
  const pixels = new Map(), images = [], requests = [], renders = [];
  const node = () => ({ querySelectorAll: () => [] });
  function canvas() {
    const cv = { width: 360, height: 260, asset: null };
    const ctx = {
      clearRect() { cv.asset = null; },
      drawImage(im) { cv.asset = im.asset; },
      arc: noop, beginPath: noop, stroke: noop, fill: noop, save: noop, restore: noop,
      getImageData(_x, _y, w, h) {
        const key = w + 'x' + h;
        if (!pixels.has(key)) {
          const rgba = new Uint8Array(w * h * 4);
          rgba.fill(255);
          rgba[3] = 0;
          pixels.set(key, rgba);
        }
        return { data: pixels.get(key) };
      },
    };
    return Object.assign(cv, { getContext: () => ctx });
  }
  const ui = Object.fromEntries([
    'tabs', 'tiers', 'raidSettings', 'character', 'timing', 'donation', 'presets', 'note',
    'mascotMode', 'mascotUpload', 'girlState', 'girlReset', 'faceSize', 'girlUpload',
  ].map((key) => [key, node()]));
  ui.faceCanvas = canvas();
  ui.mascotCanvas = canvas();
  const document = { activeElement: ui.faceSize, createElement: canvas };
  class Image {
    set src(url) {
      this.asset = url;
      this.naturalHeight = this.naturalWidth = url.includes('mascot') ? 512 : 1024;
      images.push(this);
      requests.push(url);
    }
  }
  const clientBus = {};
  const SocketClient = { on(name, cb) { clientBus[name] = cb; } };
  const panel = vm.runInNewContext(
    section(panelSource, '  function render(next)', '  fields.sub?.addEventListener') +
    section(panelSource, '  function renderTiers()', '  function toggleVariant(') +
    section(panelSource, '  const GIRL_MAX', '  /** 把角色設定送給預覽框') + '\n' +
    "let settings = null, activeGroup = 'character'; function syncCharacterToStage() {}\n" +
    section(panelSource, "  SocketClient.on('overlay-show:settings', render);", "  SocketClient.on('connection-change'") +
    '\n({ imageCache, loadTrimmed, renderCharacter })',
    { document, ui, Image, SocketClient, t: (key) => key, modal: { hidden: false }, catalog: CATALOG, fields: {} },
  );
  assert.ok(indexSource.includes("io.emit('overlay-show:settings', settings)"), 'settings route is broadcast to the other panel');
  const service = createOverlayShow({
    emit: noop, store: { load: () => DEFAULTS, save: () => true },
    onSettingsChange(snapshot) {
      renders.push(snapshot.alerts.character.rev);
      clientBus['overlay-show:settings'](snapshot);
    },
  });
  const module = { exports: {} };
  vm.runInNewContext(routeSource, {
    module,
    require(id) {
      if (id === '../../services/twitch-service') return {};
      if (id === '../../utils/socket-broadcast') return { CONTROL_ROOM: 'control' };
      if (id === '../../utils/logger') return { createLogger: () => ({ warn: noop }) };
      throw new Error(id);
    },
  });
  const handlers = {};
  module.exports({}, {
    clientType: 'controller', emit: noop, on(event, cb) { handlers[event] = cb; },
  }, { getOverlayShow: () => service });
  return {
    ui, document, images, requests, renders, panel,
    async publish(character) {
      let result;
      handlers['overlay-show:settings:update']({ alerts: { character } }, (value) => { result = value; });
      assert.equal(result.ok, true);
      for (const image of images.splice(0)) image.onload();
      await flush();
    },
    hold() { return Array.from(panel.imageCache.values(), (value) => value.promise ?? value); },
  };
}

test('ordinary remote panel revisions drop obsolete crops without additional reads or changing current figure controls', async () => {
  const f = fixture();
  await f.publish({});
  assert.equal(f.panel.imageCache.size, 2);
  for (let rev = 1; rev <= 5; rev++) {
    await f.publish(rev === 1 ? { girl: 'custom', mascot: 'custom', rev } : { rev });
    assert.equal(f.ui.faceCanvas.asset, '/alert-show/custom/girl?rev=' + rev);
    assert.equal(f.ui.mascotCanvas.asset, '/alert-show/custom/mascot?rev=' + rev);
    assert.equal(f.document.activeElement, f.ui.faceSize);
    assert.equal(f.panel.imageCache.size, 4);
  }
  assert.equal(f.requests.length, 12, 'one decoded crop per distinct URL actually displayed');
  assert.deepEqual(f.renders, [0, 1, 2, 3, 4, 5]);
  const canvases = await Promise.all(f.hold());
  assert.equal(canvases.reduce((sum, canvas) => sum + canvas.width * canvas.height * 4, 0), 10 * 1024 * 1024);
  const before = f.requests.length;
  await f.publish({ face: { x: 0.30 } });
  await f.publish({ face: { x: 0.40 } });
  assert.equal(f.requests.length, before, 'same-URL face tweaks must not re-read either image');
  await f.publish({ girl: 'default', mascot: 'default' });
  await f.publish({ girl: 'custom', mascot: 'custom' });
  assert.equal(f.requests.length, before, 'fixed built-in and current custom slots are independent');
});

test('late old image completion cannot reoccupy the revised slot, and a reset still clears pending cache entries', async () => {
  const f = fixture();
  const urlA = '/alert-show/custom/girl?rev=1';
  const urlB = '/alert-show/custom/girl?rev=2';
  const older = f.panel.loadTrimmed(urlA);
  assert.equal(f.panel.loadTrimmed(urlA), older);
  const newer = f.panel.loadTrimmed(urlB);
  assert.notEqual(older, newer);
  assert.equal(f.panel.imageCache.size, 1);
  const [imageA, imageB] = f.images.splice(0);
  imageB.onload();
  imageA.onload();
  assert.equal((await older).asset, urlA, 'old caller retains its own result');
  assert.equal((await newer).asset, urlB);
  assert.deepEqual(f.hold(), [newer]);
  const urlC = '/alert-show/custom/mascot?rev=3';
  const abandoned = f.panel.loadTrimmed(urlC);
  // Existing local upload/default-reset handlers call the same clear().
  f.panel.imageCache.clear();
  f.images.shift().onerror();
  assert.equal(await abandoned, null);
  assert.equal(f.panel.imageCache.size, 0);
  const retry = f.panel.loadTrimmed(urlC);
  assert.notEqual(retry, abandoned);
  f.images.shift().onload();
  assert.equal((await retry).asset, urlC);
  assert.equal(f.panel.imageCache.size, 1);
});
