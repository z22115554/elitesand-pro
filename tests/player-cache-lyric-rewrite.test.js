'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPlayerCache } = require('../server/services/player-mode-cache');

const id = 'fixture01';
const original = {
  lyrics: '[00:01.00]SYNTHETIC_TEXT',
  lyricsType: 'lrc',
  parsedLyrics: [{ time: 1000, text: 'SYNTHETIC_TEXT' }],
  lyricsSource: 'fixture',
};
const updated = { ...original, parsedLyrics: [{ ...original.parsedLyrics[0], phonetic: 'synthetic' }] };

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'player-lyric-rewrite-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sidecar = path.join(dir, id + '.lyrics.json');
  const filename = id + '.m4a';
  const audio = path.join(dir, filename);
  fs.writeFileSync(audio, 'synthetic placeholder - never decoded');
  fs.writeFileSync(path.join(dir, 'unrelated.txt'), 'untouched');
  const cache = createPlayerCache({ dir });
  cache.add(id, { ...original, filename, title: 'Local fixture' });
  const entry = cache.get(id);
  const originalBytes = fs.readFileSync(sidecar);
  assert.equal(cache.readLyricLevel(id), 'line');
  return { dir, sidecar, audio, cache, entry, originalBytes };
}

function assertOld(f) {
  assert.deepEqual(fs.readFileSync(f.sidecar), f.originalBytes);
  assert.deepEqual(f.cache.readLyrics(id), original);
  assert.equal(f.cache.readLyricLevel(id), 'line');
  assert.equal(f.cache.get(id), f.entry);
  assert.equal(f.entry.meta.hasLyrics, true);
  assert.equal(fs.readFileSync(f.audio, 'utf8'), 'synthetic placeholder - never decoded');
  assert.equal(fs.readFileSync(path.join(f.dir, 'unrelated.txt'), 'utf8'), 'untouched');
  assert.equal(fs.readdirSync(f.dir).some(name => name.startsWith(id + '.lyrics.json.tmp-')), false);
}

for (const code of ['ENOSPC', 'EIO']) {
  test('partial optional lyric rewrite preserves the readable sidecar and can be retried: ' + code, (t) => {
    const f = fixture(t);
    const write = fs.writeFileSync;
    let fault = true;
    const attempted = [];
    t.mock.method(fs, 'writeFileSync', (file, raw, options) => {
      if (fault && typeof file === 'string' && (file === f.sidecar || file.startsWith(f.sidecar + '.tmp-'))) {
        attempted.push(file);
        write(file, String(raw).slice(0, 7), options);
        throw Object.assign(new Error('partial fixture write'), { code });
      }
      return write(file, raw, options);
    });
    assert.equal(f.cache.writeLyrics(id, updated), false);
    assert.equal(attempted.length, 1);
    assertOld(f);
    fault = false;
    assert.equal(f.cache.writeLyrics(id, updated), true);
    assert.deepEqual(f.cache.readLyrics(id), updated);
    assert.equal(f.cache.get(id), f.entry);
  });
}

test('a failed replacement preserves the sidecar, and a later replacement persists exactly the same-format result', (t) => {
  const f = fixture(t);
  const rename = fs.renameSync;
  let fault = true;
  const attempted = [];
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (fault && to === f.sidecar) {
      attempted.push(from);
      throw Object.assign(new Error('busy replacement fixture'), { code: 'EBUSY' });
    }
    return rename(from, to);
  });
  assert.equal(f.cache.writeLyrics(id, updated), false);
  assert.equal(attempted.length, 1);
  assertOld(f);
  fault = false;
  assert.equal(f.cache.writeLyrics(id, updated), true);
  const loaded = createPlayerCache({ dir: f.dir });
  assert.equal(loaded.load(), 1);
  assert.deepEqual(loaded.readLyrics(id), updated);
  assert.equal(loaded.readLyricLevel(id), 'line');
});

test('an evicted or unknown cache entry still cannot create a lyric sidecar', (t) => {
  const f = fixture(t);
  assert.equal(f.cache.writeLyrics('unknown01', updated), false);
  assert.equal(fs.existsSync(path.join(f.dir, 'unknown01.lyrics.json')), false);
  assertOld(f);
  assert.equal(f.cache.remove(id), true);
  assert.equal(f.cache.writeLyrics(id, updated), false);
  assert.equal(fs.existsSync(f.sidecar), false);
  assert.equal(fs.readFileSync(path.join(f.dir, 'unrelated.txt'), 'utf8'), 'untouched');
});

test('an already removed cache directory is not recreated by an optional rewrite', (t) => {
  const f = fixture(t);
  fs.rmSync(f.dir, { recursive: true, force: true });
  assert.equal(f.cache.writeLyrics(id, updated), false);
  assert.equal(fs.existsSync(f.dir), false);
});
