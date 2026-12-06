'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ep-player-count-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');
fs.mkdirSync(process.env.ELITESAND_DATA_DIR, { recursive: true });
fs.mkdirSync(process.env.ELITESAND_DOWNLOADS_DIR, { recursive: true });
const seed = Object.fromEntries(Array.from({ length: 10000 }, (_, i) => {
  const id = 'fixture-' + i;
  return [id, { id, title: id, playCount: i * 7919 % 10000, lastPlayed: i, source: 'local' }];
}));
fs.writeFileSync(path.join(process.env.ELITESAND_DATA_DIR, 'library.json'), JSON.stringify(seed));
const store = require('../server/services/library-store');
const { createPlayerMode } = require('../server/services/player-mode');
const settings = require('../public/js/twitch-request-settings');
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));
function player(libraryStore) {
  return createPlayerMode({ io: { emit() {} },
    ctx: { playState: { twitchRequestSettings: settings.getDefaults() } },
    dataDir: fs.mkdtempSync(path.join(ROOT, 'player-')), libraryStore });
}
test('播放模式計數一萬首時不排序，也完整保留舊介面的計數', () => {
  let sortRequests = 0;
  const fresh = player({ ...store, getLibrary: () => { sortRequests++; return store.getLibrary(); } });
  assert.equal(fresh.panelState().libraryCount, 10000);
  assert.equal(sortRequests, 0);
  const legacy = player({ getLibrary: () => store.getLibrary() });
  assert.equal(legacy.panelState().libraryCount, 10000);
  const missing = player({ getLibrary: () => { throw new Error('fixture'); } });
  assert.equal(missing.panelState().libraryCount, 0);
});
test('媒體庫計數在載入、匯入、重匯、播放記錄、刪除拒絕、刪除及清空後都符合實際筆數', async () => {
  const check = (expected) => {
    assert.equal(store.getLibraryCount(), expected);
    assert.equal(store.getLibrary().length, expected);
  };
  check(10000);
  store.rememberImport({ id:'new-song', title:'import', source:'local', filename:'import.mp3' });
  check(10001);
  store.rememberImport({ id:'new-song', title:'again', source:'local', filename:'import.mp3' });
  check(10001);
  store.recordPlay({ id:'new-play', title:'play', source:'local', filename:'play.mp3' });
  check(10002);
  store.setBeforeRemovalListener(() => false);
  assert.equal(store.remove('new-song'), false);
  assert.equal(store.clear(), false);
  check(10002);
  store.setBeforeRemovalListener(null);
  assert.equal(store.remove('new-song'), true);
  check(10001);
  assert.equal(store.clear(), true);
  check(0);
  await new Promise(resolve => setTimeout(resolve, 2100));
});
