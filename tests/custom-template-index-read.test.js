'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const vm = require('node:vm');
const schema = require('../public/js/custom-template-schema');
const versions = require('../server/utils/version-compare');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const CODE = 'INDEX_READ_UNAVAILABLE';
const root = path.resolve('/synthetic-template-index');
const index = path.join(root, 'installed.json');
const packages = path.join(root, 'packages');
const oldId = 'x-test-old', newId = 'x-test-new', oldRev = '1'.repeat(16), newRev = '2'.repeat(16);
const manifest = id => ({ id, version: '1.0.0', apiVersion: 1, name: { en: id }, author: 'Fixture',
  preview: 'preview.png', inherits: [], supports: {}, options: [], defaults: {} });
const oldManifest = manifest(oldId), newManifest = manifest(newId);
const acceptedPackage = Buffer.from('synthetic accepted fixture');
const oldEntry = { id: oldId, rev: oldRev, version: '1.0.0', keyId: 'fixture', testOnly: true,
  installedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  files: { 'preview.png': 'fixture' }, manifest: oldManifest };
const original = JSON.stringify({ version: 1, templates: { [oldId]: oldEntry } });
function excerpt(source, first, next) {
  const at = source.indexOf(first), end = source.indexOf(next, at + first.length);
  assert.ok(at >= 0 && end > at, first);
  return source.slice(at, end);
}
function fixture({ fault = null, missing = false, malformed = false } = {}) {
  const files = new Map(), dirs = new Set([root, packages]), writes = [], logs = [];
  let readFailure = fault;
  const err = code => Object.assign(new Error('synthetic disk detail ' + index), { code });
  function mkdir(f) {
    dirs.add(f);
    if (f !== path.dirname(f) && f !== root && f.startsWith(root)) mkdir(path.dirname(f));
  }
  function add(f, bytes) { mkdir(path.dirname(f)); files.set(f, Buffer.from(bytes)); }
  const oldPackage = path.join(packages, oldId, oldRev);
  if (!missing) {
    add(index, malformed ? '{' : original);
    add(path.join(oldPackage, 'preview.png'), oldId);
    add(path.join(oldPackage, 'fixture.signature'), acceptedPackage);
  }
  function rm(f) {
    for (const k of files.keys()) if (k === f || k.startsWith(f + path.sep)) files.delete(k);
    for (const k of dirs) if (k === f || k.startsWith(f + path.sep)) dirs.delete(k);
  }
  const disk = {
    readFileSync(f, enc) {
      if (f === index && readFailure) throw err(readFailure);
      if (!files.has(f)) throw err('ENOENT');
      return enc ? files.get(f).toString(enc) : files.get(f);
    },
    existsSync: f => dirs.has(f) || files.has(f), mkdirSync: mkdir,
    writeFileSync(f, b) { writes.push(['write', f]); add(f, b); },
    renameSync(from, to) {
      writes.push(['rename', from, to]);
      mkdir(to);
      for (const [k, v] of [...files]) if (k.startsWith(from + path.sep)) add(to + k.slice(from.length), v);
      rm(from);
    },
    readdirSync(f) {
      return [...new Set([...dirs, ...files.keys()].filter(k => path.dirname(k) === f).map(k => path.basename(k)))];
    },
  };
  // Already accepted synthetic-package fixture; no real package, keys, trust
  // state, network, or signature implementation is involved in this data-store test.
  const pkg = {
    SIGNATURE_FILE: 'fixture.signature', cleanPackagePath: name => name,
    verifySignature: (sig, items) => ({ ok: sig.equals(acceptedPackage) && items.has('preview.png') }),
    validateFiles: items => ({ ok: true, manifest: items.get('preview.png').toString() === oldId ? oldManifest : newManifest }),
    readPackage(buffer) {
      assert.ok(buffer.equals(acceptedPackage));
      return { ok: true, manifest: newManifest, files: new Map([['preview.png', Buffer.from(newId)]]),
        signatureBuf: acceptedPackage, keyId: 'fixture', testOnly: true, packageHash: newRev.repeat(4) };
    },
    sha256: b => crypto.createHash('sha256').update(b).digest('hex'), mimeFor: () => 'image/png',
  };
  const defaults = { TEMPLATE_IDS: [], BUILTIN_TEMPLATE_IDS: [], isCustomTemplate: id => id.startsWith('x-'),
    unregisterCustomTemplate() {}, registerCustomTemplate() {} };
  const deps = { crypto, fs: disk, path, '../../public/js/custom-template-schema': schema,
    '../../public/js/lyric-template-defaults': defaults, './custom-template-package': pkg,
    './atomic-store-file': { atomicWriteRaw(f, b) { writes.push(['index-write', f]); add(f, b); } },
    '../utils/safe-remove': { safeRemove: rm }, '../utils/version-compare': versions };
  const module = { exports: {} };
  vm.compileFunction(read('server/services/custom-template-store.js'), ['require', 'module', 'exports'])(
    name => { assert.ok(Object.hasOwn(deps, name), name); return deps[name]; }, module, module.exports);
  const open = () => {
    const store = module.exports.createCustomTemplateStore({ rootDir: root, appVersion: '1.3.4',
      log: { warn: message => logs.push(message) } });
    store.init();
    return store;
  };
  const store = open();
  return { store, open, clearFault: () => { readFailure = null; }, fault: code => { readFailure = code; },
    writes, logs, original: () => files.get(index)?.toString(), oldPackage: () => files.get(path.join(oldPackage, 'preview.png'))?.toString(),
    entries: () => Object.keys(JSON.parse(files.get(index).toString()).templates) };
}

function routes(store) {
  const api = read('server/routes/api/custom-templates.js'), handlers = new Map(), installed = [];
  let features = 0;
  const register = (verb, url, args) => handlers.set(verb + url, args.at(-1));
  vm.runInNewContext(excerpt(api, "  router.get('/'", "  router.post('/dev'"), {
    router: { get: (u, ...a) => register('GET', u, a), post: (u, ...a) => register('POST', u, a),
      delete: (u, ...a) => register('DELETE', u, a) },
    requirePin: assert.fail, store, getClientAddress: () => 'fixture', isLoopbackAddress: () => false,
    upload: { single: () => (req, _res, done) => { req.file = { originalname: 'fixture.estemplate', buffer: acceptedPackage }; done(); } },
    PACKAGE_EXTENSION: '.estemplate', onInstalled: id => installed.push(id), onRemoved: assert.fail,
    require(name) { assert.equal(name, '../../services/usage-telemetry'); return { recordFeature() { features++; } }; },
  });
  function call(key, req = {}) {
    let status = 200, body;
    handlers.get(key)(req, { set() {}, status(code) { status = code; return this; }, json(value) { body = JSON.parse(JSON.stringify(value)); } });
    return { status, body };
  }
  return { call, installed, features: () => features };
}
function install(store) {
  const checked = store.inspect(acceptedPackage);
  assert.equal(checked.ok, true);
  assert.equal(store.install(checked.token).ok, true);
}

test('an unreadable installed index cannot be overwritten by later normal template import after the disk recovers', () => {
  for (const code of ['EIO', 'EACCES', 'EBUSY']) {
    const f = fixture({ fault: code });
    assert.deepEqual(f.store.listInstalled(), []);
    f.clearFault();
    const http = routes(f.store);
    const list = http.call('GET/');
    const checked = http.call('POST/inspect');
    // On the old path the user sees a valid confirmation and explicitly installs.
    // Prove the original index bytes survive that exact workflow, not just a missing code.
    if (checked.body.ok === true) http.call('POST/install', { body: { token: checked.body.token } });
    assert.equal(f.original(), original);
    assert.equal(list.body.indexReadUnavailable, true);
    assert.equal(checked.status, 503);
    assert.equal(checked.body.code, CODE);
    assert.equal(http.call('POST/install', { body: { token: 'unused' } }).body.code, CODE);
    assert.equal(http.call('DELETE/:id', { params: { id: oldId } }).body.code, CODE);
    assert.deepEqual(http.installed, []);
    assert.equal(http.features(), 0);
    assert.equal(f.original(), original);
    assert.equal(f.oldPackage(), oldId);
    assert.deepEqual(f.writes, []);
    assert.equal(f.logs.length, 1);
    assert.doesNotMatch(f.logs[0], /synthetic disk detail|installed\.json/);
    const restarted = f.open();
    assert.equal(routes(restarted).call('GET/').body.indexReadUnavailable, undefined);
    assert.deepEqual(restarted.listInstalled().map(t => t.id), [oldId]);
    install(restarted);
    assert.deepEqual(f.entries(), [oldId, newId]);
  }
});

test('a healthy index and a genuinely absent index permit ordinary valid installs', () => {
  const healthy = fixture();
  install(healthy.store);
  assert.deepEqual(healthy.entries(), [oldId, newId]);
  const first = fixture({ missing: true });
  install(first.store);
  assert.deepEqual(first.entries(), [newId]);
  const malformed = fixture({ malformed: true });
  assert.deepEqual(malformed.store.listInstalled(), []);
  assert.equal(routes(malformed.store).call('GET/').body.indexReadUnavailable, undefined);
  assert.equal(malformed.original(), '{');
  assert.deepEqual(malformed.writes, []);
});

test('a confirmation obtained before an unavailable reinitialization cannot overwrite the old index', () => {
  const f = fixture(), ready = f.store.inspect(acceptedPackage);
  assert.equal(ready.ok, true);
  f.fault('EIO');
  f.store.init();
  f.clearFault();
  assert.equal(f.store.install(ready.token).code, CODE);
  assert.equal(f.original(), original);
  assert.deepEqual(f.writes, []);
});

test('Spanish panel covers all template controls, variables and errors in regional locales', () => {
  const dict = excerpt(read('public/js/custom-template-panel.js'), "  const L = ['zh-TW'", '  function nameOf(');
  const ctx = vm.createContext({ window: { I18n: { current: () => 'es-419' } } });
  vm.runInContext(dict, ctx);
  assert.deepEqual(Array.from(vm.runInContext('L', ctx)), schema.LOCALES);
  assert.equal(vm.runInContext("tr('importBtn')", ctx), 'Importar plantilla personalizada…');
  assert.equal(vm.runInContext("tr('madeFor', { name: '星見' })", ctx), 'Para 星見');
  const params = s => (s.match(/\{\w+\}/g) || []).sort();
  for (const [key, row] of Object.entries(vm.runInContext('DICT', ctx))) {
    assert.equal(row.length, schema.LOCALES.length, key);
    const es = row[schema.LOCALES.indexOf('es')];
    assert.ok(es.trim() && !/[\u3400-\u9fff]/.test(es), key);
    assert.deepEqual(params(es), params(row[1]), key);
  }
});

test('initial management and import show the actionable unavailable message in all supported locales', async () => {
  const source = read('public/js/custom-template-panel.js'), f = fixture({ fault: 'EIO' });
  f.clearFault();
  const http = routes(f.store), hints = new Set();
  for (const locale of schema.LOCALES) {
    const button = { title: '' }, hint = { textContent: '' }, box = { children: [], set textContent(_) { this.children = []; },
      appendChild(el) { this.children.push(el); } }, picker = { querySelectorAll: () => [] }, errors = [], calls = [];
    const dict = excerpt(source, "  const L = ['zh-TW'", '  function nameOf(');
    const state = excerpt(source, '  let list = Array.isArray(', '  function byId(');
    const cards = excerpt(source, '  function renderCards()', '  // 安裝後才出現');
    const manage = excerpt(source, '  function renderManageList()', '  function renderDev()');
    const refresh = excerpt(source, '  function applyList(next)', '  // ─── 匯入：');
    const importing = excerpt(source, '  let busy = false;', '  let modal = null;');
    const ctx = vm.createContext({
      window: { I18n: { current: () => locale } }, document: { getElementById: id => ({
        'ct-import-btn': button, 'ct-drop-hint': hint, 'ct-manage-list': box, 'template-buttons': picker })[id] || null },
      h: (tag, attrs) => ({ tag, ...attrs }), renderDev() {}, syncRegistrations() {},
      toast() {}, toastError: msg => errors.push(msg), toastWarn: assert.fail, confirmInstall: assert.fail,
      FormData: class { append() {} },
      fetch: async () => ({ json: async () => http.call('GET/').body }),
      fetchPin: async url => { calls.push(url); const result = http.call('POST/inspect');
        return { ok: result.status === 200, json: async () => result.body }; },
    });
    vm.runInContext(dict + state + cards + manage + refresh + importing, ctx);
    vm.runInContext('renderCards()', ctx);
    const dropHint = vm.runInContext("tr('dropHint')", ctx);
    assert.equal(button.title, dropHint);
    assert.equal(hint.textContent, dropHint);
    await vm.runInContext('refreshList()', ctx);
    const message = vm.runInContext("errorText('INDEX_READ_UNAVAILABLE')", ctx);
    assert.equal(hint.textContent, message);
    assert.equal(button.title, message);
    assert.notEqual(button.title, dropHint);
    assert.notEqual(message, 'INDEX_READ_UNAVAILABLE');
    assert.equal(box.children.length, 1);
    assert.equal(box.children[0].text, message);
    hints.add(message);
    await vm.runInContext("importFile({name:'fixture.estemplate'})", ctx);
    assert.deepEqual(calls, ['/api/custom-templates/inspect']);
    assert.deepEqual(errors, [message]);
    assert.deepEqual(f.writes, []);
  }
  assert.equal(hints.size, schema.LOCALES.length);
});
