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

test('播放模式清單沿用歌詞等級而不留全文；替換、刪除、讀取失敗和手選不沿用舊等級', (t) => {
  store.clear();
  const ids = ['local-a', 'local-b'];
  for (const id of ids) {
    const filename = id + '.mp3';
    fs.writeFileSync(path.join(process.env.ELITESAND_DOWNLOADS_DIR, filename), 'audio');
    store.rememberImport({ id, filename, title: id, source: 'local', lyricsType: 'txt',
      lyrics: 'one', parsedLyrics: [{ time: 1000, text: 'one' }] });
  }
  assert.equal(store.saveNow(), true);
  const dir = path.join(process.env.ELITESAND_DATA_DIR, 'library-lyrics');
  const files = new Map(fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => {
    const file = path.join(dir, f);
    return [JSON.parse(fs.readFileSync(file, 'utf8')).id, file];
  }));
  const manualLyricsCache = new Map();
  const service = createPlayerMode({
    io: { emit() {} }, ctx: { playState: { twitchRequestSettings: settings.getDefaults() }, manualLyricsCache },
    dataDir: fs.mkdtempSync(path.join(ROOT, 'levels-')), libraryStore: store,
    getRomanizer: () => ({ needsRomanization: () => false }), getLyricsEngine: () => ({ parseByType: () => [] }),
  });
  t.after(() => { service.saveNow(); store.saveNow(); });
  const list = service.libraryItems();
  assert.equal(service.playItems(list, 'lib:local-a').ok, true);
  const reads = [], read = fs.readFileSync;
  let fail = false;
  t.mock.method(fs, 'readFileSync', function (file, ...args) {
    if (typeof file === 'string' && path.dirname(file) === dir) {
      reads.push(file);
      if (fail && file === files.get('local-b')) throw Object.assign(new Error('fixture'), { code: 'EIO' });
    }
    return read.call(this, file, ...args);
  });
  const level = () => service.panelState().queue.items.find(x => x.key === 'lib:local-b').lyricLevel;
  assert.equal(level(), 'line');
  assert.deepEqual(reads, []);
  assert.equal(service.nowPayload().parsedLyrics[0].text, 'one');
  assert.deepEqual(reads, [files.get('local-a')]);
  const file = files.get('local-b');
  const before = read(file, 'utf8'), next = JSON.parse(before);
  next.parsedLyrics[0].time = 0;
  const replacement = JSON.stringify(next).padEnd(before.length);
  assert.equal(Buffer.byteLength(replacement), fs.statSync(file).size);
  fs.writeFileSync(file + '.new', replacement);
  fs.renameSync(file + '.new', file);
  assert.equal(level(), 'none');
  store.updateMeta('local-b', { lyricsType: 'lrc' });
  fail = true;
  assert.equal(level(), 'none');
  fail = false;
  assert.equal(level(), 'line');
  fs.unlinkSync(file);
  assert.equal(level(), 'none');
  store.updateMeta('local-b', { lyrics: 'pending', lyricsType: 'krc' });
  assert.equal(level(), 'word');
  manualLyricsCache.set('local-b', { lyrics: 'live', lyricsType: 'lrc' });
  assert.equal(level(), 'line');
  assert.equal(service.setLyrics('lib:local-b', { lyrics: 'chosen', lyricsType: 'krc' }).ok, true);
  assert.equal(level(), 'word');
});
