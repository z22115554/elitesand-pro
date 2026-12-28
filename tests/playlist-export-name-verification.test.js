'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const i18n = require('../public/js/i18n');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const CODE = 'PLAYLIST_EXPORT_NAME_UNVERIFIED';
const KEY = 'playlist.exportNameUnverified';
const root = '/synthetic-playlist-export';
const dir = path.join(root, 'playlist-exports');
const old = JSON.stringify({ playlist: [{ id: 'old-row' }] });
const second = JSON.stringify({ playlist: [{ id: 'second-old-row' }] });
const next = { playlist: [{ id: 'new-row' }] };

function excerpt(source, first, next) {
  const at = source.indexOf(first), end = source.indexOf(next, at + first.length);
  assert.ok(at >= 0 && end > at, first);
  return source.slice(at, end);
}

function fixture(initial = { 'Set.json': old }) {
  const files = new Map(Object.entries(initial).map(([name, bytes]) => [path.join(dir, name), bytes]));
  const writes = [], logs = [];
  let fault = null, faultName = null;
  const error = code => Object.assign(new Error('synthetic filesystem detail ' + dir), { code });
  const disk = {
    existsSync(name) {
      // A transient access error is not evidence the existing path is absent.
      if (name === faultName && fault) return false;
      return name === dir || files.has(name);
    },
    lstatSync(name) {
      if (name === faultName && fault) throw error(fault);
      if (!files.has(name)) throw error('ENOENT');
      return { isFile: () => true };
    },
    writeFileSync(name, data) { writes.push(['write', path.basename(name)]); files.set(name, data); },
    renameSync(from, to) {
      // The earlier transient lookup fault has passed by the time of rename.
      assert.ok(files.has(from));
      writes.push(['rename', path.basename(from), path.basename(to)]);
      files.set(to, files.get(from));
      files.delete(from);
    },
    mkdirSync: assert.fail,
  };
  const module = { exports: {} };
  vm.compileFunction(read('server/services/playlist-export-store.js'), ['require', 'module', 'exports'])(
    name => {
      if (name === 'fs') return disk;
      if (name === 'path') return path;
      if (name === '../utils/app-paths') return { dataDir: root };
      if (name === '../utils/logger') return { createLogger: () => ({ info() {}, warn() {} }) };
      assert.fail(name);
    }, module, module.exports,
  );
  let serve;
  vm.runInNewContext(excerpt(read('server/routes/handlers/playlist.js'),
    "  socket.on('playlist:export-save'", '  // 列出伺服器固定資料夾'), {
    socket: { on(event, fn) { assert.equal(event, 'playlist:export-save'); serve = fn; } },
    playlistExportStore: module.exports,
    buildExportData: () => next, log: { warn: (...args) => logs.push(...args) },
  });
  return {
    save(name = 'Set') {
      let result, replies = 0;
      serve(name, value => { replies++; result = JSON.parse(JSON.stringify(value)); });
      assert.equal(replies, 1);
      return result;
    },
    fault(name, code) { faultName = path.join(dir, name); fault = code; },
    clearFault() { fault = null; },
    files: () => Object.fromEntries([...files].map(([name, bytes]) => [path.basename(name), bytes])),
    logs, writes,
  };
}

test('unknown availability of an existing export name never authorizes replacement or a success callback', () => {
  for (const code of ['EIO', 'EBUSY', 'EACCES']) {
    for (const target of ['Set.json', 'Set (2).json']) {
      const originals = { 'Set.json': old, 'Set (2).json': second };
      const f = fixture(originals);
      f.fault(target, code);
      const reply = f.save();
      assert.equal(reply.ok, false);
      assert.equal(reply.code, CODE);
      assert.doesNotMatch(reply.error, /synthetic filesystem detail/);
      assert.deepEqual(f.files(), originals);
      assert.deepEqual(f.writes, []);
      assert.deepEqual(f.logs, ['playlist:export-save ' + CODE]);
      f.clearFault();
      assert.deepEqual(f.save(), { ok: true, filename: 'Set (3).json' });
      const result = f.files();
      assert.equal(result['Set.json'], old);
      assert.equal(result['Set (2).json'], second);
      assert.deepEqual(JSON.parse(result['Set (3).json']), next);
    }
  }
});

test('a genuinely absent name and a readable occupied name keep existing filename and suffix rules', () => {
  const empty = fixture({});
  assert.deepEqual(empty.save(), { ok: true, filename: 'Set.json' });
  assert.deepEqual(JSON.parse(empty.files()['Set.json']), next);
  const occupied = fixture();
  assert.deepEqual(occupied.save(), { ok: true, filename: 'Set (2).json' });
  assert.equal(occupied.files()['Set.json'], old);
  assert.deepEqual(JSON.parse(occupied.files()['Set (2).json']), next);
});

test('the actual export button keeps the dialog open with the new localized retry hint, then can save normally', () => {
  const source = read('public/js/app-playlist.js');
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    const f = fixture(), toasts = [];
    const errors = { textContent: '', classList: { add() {} } };
    const dom = {
      playlistExportName: { value: 'Set' }, playlistExportModal: { hidden: false }, playlistExportError: errors,
    };
    const ctx = vm.createContext({
      window: { I18n: i18n }, t: (key, vars) => i18n.t(key, vars), dom,
      AppShared: { showToast: (...args) => toasts.push(args) },
      SocketClient: { sendWithCallback(event, name, callback) {
        assert.equal(event, 'playlist:export-save');
        callback(f.save(name));
      } },
    });
    vm.runInContext(excerpt(source, '  function confirmPlaylistExport()', '  if (dom.playlistExportConfirm)'), ctx);
    f.fault('Set.json', 'EIO');
    vm.runInContext('confirmPlaylistExport()', ctx);
    assert.equal(dom.playlistExportModal.hidden, false);
    assert.equal(dom.playlistExportName.value, 'Set');
    assert.equal(errors.textContent, i18n.t(KEY));
    assert.notEqual(errors.textContent, KEY);
    assert.deepEqual(toasts, []);
    assert.deepEqual(f.writes, []);
    f.clearFault();
    vm.runInContext('confirmPlaylistExport()', ctx);
    assert.equal(dom.playlistExportModal.hidden, true);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0][1], 'success');
    assert.equal(f.files()['Set.json'], old);
    assert.deepEqual(JSON.parse(f.files()['Set (2).json']), next);
  }
  assert.equal(new Set(i18n.LOCALES.map(locale => i18n.catalogs[locale][KEY])).size, 5);
});
