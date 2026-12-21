'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const { compileFunction } = require('node:vm');

const prodPath = path.join(__dirname, '../server/services/player-mode-cache.js');
const execute = compileFunction(fs.readFileSync(prodPath, 'utf8'), ['require', 'module', 'exports'], { filename: prodPath });
const requireProd = createRequire(prodPath);
const FIRST = 'cacheOld01', SECOND = 'cacheOld02', CURRENT = 'cacheNow01', NEXT = 'cacheNext01';
const capacity = 14384;
const protect = new Set([CURRENT, NEXT]);

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-player-eviction-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const failedFiles = new Map();
  const attempts = [];
  const cacheFs = Object.create(fs);
  Object.defineProperty(cacheFs, 'unlinkSync', { value(file) {
    attempts.push(file);
    if (failedFiles.has(file)) throw Object.assign(new Error('synthetic active file'), { code: failedFiles.get(file) });
    fs.unlinkSync(file);
  } });
  const logger = { info() {}, warn() {}, error() {} };
  const loaded = { exports: {} };
  execute(id => id === 'fs' ? cacheFs : id === '../utils/logger' ? { createLogger: () => logger } : requireProd(id),
    loaded, loaded.exports);

  let tick = 0;
  const init = () => loaded.exports.createPlayerCache({ dir, capBytes: capacity, now: () => ++tick });
  const store = init();
  const audio = id => path.join(dir, id + '.m4a');
  const lyrics = id => path.join(dir, id + '.lyrics.json');
  const cover = id => path.join(dir, id + '.thumb.jpg');
  // Make the protected current and following items older than both eligible items.
  for (const [id, bytes] of [[CURRENT, 4096], [NEXT, 4096], [FIRST, 6144], [SECOND, 6144]]) {
    fs.writeFileSync(audio(id), Buffer.alloc(bytes, 1));
    fs.writeFileSync(cover(id), Buffer.alloc(16, 2));
    store.add(id, { filename: path.basename(audio(id)), thumbnailFile: path.basename(cover(id)),
      title: 'Synthetic track ' + id, lyricsType: 'lrc', lyrics: '[00:01.000]本機測試' });
  }
  const realBytes = () => fs.readdirSync(dir).filter(name => /(?:\.m4a|\.thumb\.jpg)$/.test(name))
    .reduce((size, name) => size + fs.statSync(path.join(dir, name)).size, 0);
  const index = () => JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).entries;
  return { init, store, attempts, failedFiles, audio, lyrics, cover, realBytes, index };
}

for (const code of ['EBUSY', 'EACCES']) {
  test('automatic eviction keeps a failed audio item and its metadata indexed (' + code + ')', t => {
    const f = fixture(t);
    const priorLyrics = fs.readFileSync(f.lyrics(FIRST));
    const priorCover = fs.readFileSync(f.cover(FIRST));
    f.failedFiles.set(f.audio(FIRST), code);

    assert.deepEqual(f.store.evict({ protect }), [SECOND]);
    assert.ok(fs.existsSync(f.audio(FIRST)));
    assert.deepEqual(fs.readFileSync(f.lyrics(FIRST)), priorLyrics);
    assert.deepEqual(fs.readFileSync(f.cover(FIRST)), priorCover);
    assert.equal(f.store.get(FIRST).meta.title, 'Synthetic track ' + FIRST);
    assert.equal(f.store.get(FIRST).meta.lyricsType, 'lrc');
    assert.equal(f.store.readLyricLevel(FIRST), 'line');
    assert.ok(f.index()[FIRST]);
    assert.equal(f.index()[SECOND], undefined);
    assert.deepEqual(f.attempts, [f.audio(FIRST), f.audio(SECOND), f.lyrics(SECOND), f.cover(SECOND)]);
    assert.deepEqual(f.store.usage(), { bytes: capacity, capBytes: capacity, count: 3 });
    assert.equal(f.realBytes(), capacity);

    // The committed index must still let a new cache instance find the retained item.
    const reopened = f.init();
    assert.equal(reopened.load(), 3);
    assert.equal(reopened.has(FIRST), true);
    assert.equal(reopened.readLyricLevel(FIRST), 'line');
    f.failedFiles.clear();
    assert.deepEqual(reopened.clear({ protect, onError: () => assert.fail('unexpected clear failure') }), [FIRST]);
    assert.ok(!fs.existsSync(f.audio(FIRST)));
    assert.deepEqual(reopened.ids(), [CURRENT, NEXT]);
    assert.equal(reopened.usage().bytes, f.realBytes());
  });
}

test('all eligible audio removals can fail without losing the index; a later automatic retry uses LRU', t => {
  const f = fixture(t);
  f.failedFiles.set(f.audio(FIRST), 'EBUSY');
  f.failedFiles.set(f.audio(SECOND), 'EACCES');
  const prior = f.index();

  assert.deepEqual(f.store.evict({ protect }), []);
  assert.deepEqual(f.attempts, [f.audio(FIRST), f.audio(SECOND)]);
  assert.deepEqual(f.index(), prior);
  assert.equal(f.store.usage().count, 4);
  assert.equal(f.store.usage().bytes, f.realBytes());
  assert.ok(f.store.usage().bytes > capacity);
  for (const id of [CURRENT, NEXT, FIRST, SECOND]) {
    assert.ok([f.audio(id), f.lyrics(id), f.cover(id)].every(file => fs.existsSync(file)));
  }
  f.failedFiles.clear();
  assert.deepEqual(f.store.evict({ protect }), [FIRST]);
  assert.ok(f.store.has(SECOND));
  assert.equal(f.store.usage().bytes, capacity);
  assert.equal(f.realBytes(), capacity);
});

for (const absent of [false, true]) {
  test('normal LRU evicts the first eligible item and skips the protected pair' + (absent ? ' with an already absent file' : ''), t => {
    const f = fixture(t);
    if (absent) fs.unlinkSync(f.audio(FIRST));
    assert.deepEqual(f.store.evict({ protect }), [FIRST]);
    assert.deepEqual(f.attempts, [f.audio(FIRST), f.lyrics(FIRST), f.cover(FIRST)]);
    assert.deepEqual(f.store.ids(), [CURRENT, NEXT, SECOND]);
    assert.equal(f.store.usage().bytes, f.realBytes());
    assert.ok(!fs.existsSync(f.lyrics(FIRST)));
    assert.ok(!fs.existsSync(f.cover(FIRST)));
  });
}

test('explicit clear keeps its partial-failure callback and retry contract', t => {
  const f = fixture(t);
  f.failedFiles.set(f.audio(FIRST), 'EBUSY');
  let errors = 0;
  assert.deepEqual(f.store.clear({ protect, onError: () => errors++ }), [SECOND]);
  assert.equal(errors, 1);
  assert.ok(f.store.has(FIRST));
  assert.equal(f.store.readLyricLevel(FIRST), 'none'); // clear still removes the sidecars first
  assert.ok(f.index()[FIRST]);
  assert.equal(f.store.usage().bytes, f.realBytes());
  f.failedFiles.clear();
  assert.deepEqual(f.store.clear({ protect, onError: () => errors++ }), [FIRST]);
  assert.equal(errors, 1);
  assert.deepEqual(f.store.ids(), [CURRENT, NEXT]);
});

test('a successful explicit single removal still cleans its sidecars and indexes', t => {
  const f = fixture(t);
  assert.equal(f.store.remove(SECOND), true);
  assert.ok(!f.store.has(SECOND));
  assert.ok([f.audio(SECOND), f.lyrics(SECOND), f.cover(SECOND)].every(file => !fs.existsSync(file)));
  assert.equal(f.index()[SECOND], undefined);
  assert.equal(f.store.usage().bytes, f.realBytes());
});
