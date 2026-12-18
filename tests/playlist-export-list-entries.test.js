'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-export-list-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
const exportsStore = require('../server/services/playlist-export-store');
const playlistHandler = require('../server/routes/handlers/playlist');

test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test.beforeEach(() => fs.rmSync(exportsStore.EXPORT_DIR, { recursive: true, force: true }));

function savePair() {
  const { EXPORT_DIR } = exportsStore;
  exportsStore.save('舊歌單', { playlist: [] });
  exportsStore.save('新歌單', { playlist: [] });
  fs.utimesSync(path.join(EXPORT_DIR, '舊歌單.json'), 1000, 1000);
  fs.utimesSync(path.join(EXPORT_DIR, '新歌單.json'), 2000, 2000);
}

function listThroughHandler() {
  const callbacks = new Map();
  playlistHandler({}, { on: (name, fn) => callbacks.set(name, fn) }, {});
  let response;
  callbacks.get('playlist:export-list')(null, (files) => { response = files; });
  return response.map(({ filename }) => filename);
}

test('export list ignores JSON-named directories and keeps newest-first files', () => {
  const { EXPORT_DIR } = exportsStore;
  assert.deepEqual(listThroughHandler(), []);
  savePair();
  fs.mkdirSync(path.join(EXPORT_DIR, '資料夾.json'));
  fs.writeFileSync(path.join(EXPORT_DIR, 'unfinished.json.tmp'), '');
  assert.deepEqual(listThroughHandler(), ['新歌單.json', '舊歌單.json']);
  assert.deepEqual(exportsStore.load('新歌單.json'), { playlist: [] });
});

test('an export moved just after the directory read does not hide remaining files', (t) => {
  const { EXPORT_DIR } = exportsStore;
  savePair();
  const moved = '移走.json';
  exportsStore.save('移走', { playlist: [] });
  const readDirectory = fs.readdirSync;
  t.mock.method(fs, 'readdirSync', (dir, ...args) => {
    const entries = readDirectory(dir, ...args);
    if (dir === EXPORT_DIR && entries.includes(moved)) fs.unlinkSync(path.join(dir, moved));
    return entries;
  });
  assert.deepEqual(listThroughHandler(), ['新歌單.json', '舊歌單.json']);
});

test('an inaccessible export does not hide the readable files', (t) => {
  savePair();
  const blocked = path.join(exportsStore.EXPORT_DIR, exportsStore.save('讀不到', { playlist: [] }));
  const originalStat = fs.statSync;
  t.mock.method(fs, 'statSync', (file, ...args) => {
    if (file === blocked) throw Object.assign(new Error('test denied'), { code: 'EACCES' });
    return originalStat(file, ...args);
  });
  assert.deepEqual(listThroughHandler(), ['新歌單.json', '舊歌單.json']);
});

test('playlist export leaves candidate selection to the IME and waits for a fresh Enter', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playlist.js'), 'utf8');
  const start = source.indexOf('  function confirmPlaylistExport(');
  const end = source.indexOf('  function applyImportedPlaylist(', start);
  assert.ok(start >= 0 && end > start);
  const routes = new Map();
  playlistHandler({}, { on: (name, fn) => routes.set(name, fn) }, {
    playState: { playlist: [{ id: 'track' }] }, trackOffsets: new Map(), manualLyricsCache: new Map(),
  });
  const input = { value: '星夜聲語', addEventListener(type, fn) { this[type] = fn; } };
  const modal = { hidden: false };
  const sent = [];
  require('node:vm').runInNewContext(source.slice(start, end), {
    dom: { playlistExportName: input, playlistExportModal: modal },
    AppShared: { showToast() {} },
    SocketClient: { sendWithCallback(event, name, ack) {
      sent.push([event, name]);
      routes.get(event)(name, ack);
    } },
  });
  input.keydown({ key: 'Enter', isComposing: true, keyCode: 13 });
  input.keydown({ key: 'Enter', isComposing: false, keyCode: 229 });
  input.keydown({ key: 'Escape', isComposing: true });
  input.value = '星夜聲嶼';
  input.keydown({ key: 'Enter', repeat: true });
  assert.deepEqual(sent, []);
  assert.deepEqual(listThroughHandler(), []);
  assert.equal(modal.hidden, false);
  input.keydown({ key: 'Enter', keyCode: 13 });
  assert.deepEqual(sent, [['playlist:export-save', '星夜聲嶼']]);
  assert.deepEqual(listThroughHandler(), ['星夜聲嶼.json']);
  assert.equal(exportsStore.load('星夜聲嶼.json').playlist[0].id, 'track');
  assert.equal(modal.hidden, true);
});
