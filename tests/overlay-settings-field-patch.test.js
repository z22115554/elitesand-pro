'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { normalizeSettings } = require('../server/services/overlay-show');

const source = fs.readFileSync(require.resolve('../public/js/app-overlay-show.js'), 'utf8');
function setup(connected = true) {
  let server = normalizeSettings({});
  const nodes = new Map();
  const requests = [], toasts = [], reads = [];
  const events = new Map();
  const document = { activeElement: null, querySelectorAll: () => [], getElementById(id) {
    if (!nodes.has(id)) {
      const events = new Map();
      nodes.set(id, {
        value: '', checked: false, selectedOptions: [],
        addEventListener(name, callback) {
          if (!events.has(name)) events.set(name, []);
          events.get(name).push(callback);
        },
        change() { for (const handler of events.get('change') || []) handler(); },
      });
    }
    return nodes.get(id);
  } };
  const socket = {
    connected: () => connected,
    on(event, fn) { events.set(event, fn); },
    sendWithCallback(event, patch, callback) {
      if (event === 'overlay-show:settings:get') {
        reads.push(event);
        callback({ ok: true, settings: server });
      }
      if (event === 'overlay-show:settings:update') requests.push({
        patch: JSON.parse(JSON.stringify(patch)), reply: callback,
      });
    },
  };
  vm.runInNewContext(source, {
    document, SocketClient: socket, AccessAuth: { sourceUrl: () => '/audience-overlay' },
    window: { addEventListener() {}, AppShared: { showToast: (...args) => toasts.push(args) } },
  });
  return { toasts, requests, reads, push: (event, data) => events.get(event)?.(data), node: (id) => document.getElementById('overlay-show-' + id),
    remote(patch) { server = normalizeSettings(patch, server); },
    apply() { const req = requests.at(-1); server = normalizeSettings(req.patch, server); req.reply({ ok: true, settings: server }); return server; },
  };
}

test('overlay settings wait for a live socket and refresh on reconnect or late panel initialization', () => {
  const ui = setup(false);
  assert.equal(ui.reads.length, 0);
  ui.push('connection-change', true);
  ui.push('connection-change', false);
  assert.equal(ui.reads.length, 1);
  ui.push('connection-change', true);
  assert.equal(ui.reads.length, 2);
  assert.equal(setup().reads.length, 1);
});

test('changing a local raid option cannot overwrite a newer raid threshold or postcard style', () => {
  const ui = setup();
  ui.remote({ raid: { minViewers: 18 }, postcard: { style: 'gold' } });
  ui.node('raid-anchor').value = 'bottom-left';
  ui.node('raid-anchor').change();
  const current = ui.apply();
  assert.equal(current.raid.minViewers, 18);
  assert.equal(current.raid.anchor, 'bottom-left');
  assert.equal(current.postcard.style, 'gold');
  assert.deepEqual(ui.requests[0].patch, { raid: { anchor: 'bottom-left' } });
});

test('all settings controls send just their typed field and retain server normalization', () => {
  const ui = setup();
  const fields = [
    ['raid-enabled', true, 'raid', 'enabled', true],
    ['raid-min', '20', 'raid', 'minViewers', 20],
    ['raid-seconds', '14', 'raid', 'durationSec', 14],
    ['raid-style', 'neon', 'raid', 'style', 'neon'],
    ['raid-mode', 'show', 'raid', 'mode', 'show'],
    ['raid-anchor', 'bottom-left', 'raid', 'anchor', 'bottom-left'],
    ['postcard-seconds', '11', 'postcard', 'durationSec', 11],
    ['postcard-style', 'gold', 'postcard', 'style', 'gold'],
    ['postcard-anchor', 'top-left', 'postcard', 'anchor', 'top-left'],
  ];
  for (const [id, value, section, key, expected] of fields) {
    ui.node(id)[typeof value === 'boolean' ? 'checked' : 'value'] = value;
    ui.node(id).change();
    assert.deepEqual(ui.requests.at(-1).patch, { [section]: { [key]: expected } });
    assert.equal(ui.apply()[section][key], expected);
  }
});

test('output selection still saves only output and restores the prior value on rejection', () => {
  const ui = setup();
  ui.node('output').value = 'standalone';
  ui.node('output').change();
  assert.deepEqual(ui.requests.at(-1).patch, { output: 'standalone' });
  ui.requests.at(-1).reply({ ok: false });
  assert.equal(ui.node('output').value, 'lyrics');
  assert.deepEqual(ui.toasts, [['overlayShow.saveFailed', 'error']]);
});

test('a settings write failure warns only the requesting controller and keeps the applied live settings', (t) => {
  const os = require('node:os');
  const path = require('node:path');
  const { createJsonStore } = require('../server/services/json-store');
  const { createOverlayShow } = require('../server/services/overlay-show');
  const register = require('../server/routes/handlers/overlay-show');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-store-failure-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const blockedParent = path.join(dir, 'data');
  fs.writeFileSync(blockedParent, '');
  const warnings = [];
  const store = createJsonStore({
    file: path.join(blockedParent, 'settings.json'),
    defaultValue: () => normalizeSettings({}),
    logger: { warn: message => warnings.push(message) },
  });
  const broadcasts = [], events = [], requests = new Map(), other = [];
  const service = createOverlayShow({ store, onSettingsChange: settings => broadcasts.push(settings) });
  register({}, { clientType: 'controller', on: (name, fn) => requests.set(name, fn), emit: (name, data) => events.push([name, data]) },
    { getOverlayShow: () => service });
  register({}, { clientType: 'controller', on() {}, emit: (...args) => other.push(args) }, { getOverlayShow: () => service });
  const save = (patch) => {
    let response;
    requests.get('overlay-show:settings:update')(patch, ack => { response = ack; });
    return response;
  };
  assert.equal(save({ output: 'standalone' }).settings.output, 'standalone');
  assert.equal(service.getSettings().output, 'standalone');
  assert.equal(broadcasts[0].output, 'standalone');
  assert.deepEqual(events, [['overlay-show:settings-not-persisted', undefined]]);
  assert.deepEqual(other, []);
  assert.ok(warnings.some(message => /寫入失敗/.test(message)));

  fs.unlinkSync(blockedParent);
  assert.equal(save({ raid: { minViewers: 23 } }).settings.raid.minViewers, 23);
  assert.equal(events.length, 1);
  assert.equal(store.load().output, 'standalone');
  assert.equal(store.load().raid.minViewers, 23);
});

test('a persistence warning is nonblocking and does not undo the active settings', () => {
  const ui = setup();
  ui.node('output').value = 'standalone';
  ui.node('output').change();
  ui.push('overlay-show:settings-not-persisted');
  assert.equal(ui.apply().output, 'standalone');
  assert.equal(ui.node('output').value, 'standalone');
  assert.deepEqual(ui.toasts, [['overlayShow.settingsNotPersisted', 'warning']]);
});

test('the persistence warning is distinct from rejected changes in all five languages', () => {
  const { LOCALES, catalogs } = require('../public/js/i18n.js');
  assert.equal(LOCALES.length, 5);
  for (const locale of LOCALES) {
    const warning = catalogs[locale]['overlayShow.settingsNotPersisted'];
    assert.equal(typeof warning, 'string');
    assert.ok(warning.length > 20);
    assert.notEqual(warning, catalogs[locale]['overlayShow.saveFailed']);
  }
});
