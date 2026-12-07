const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { keyName, describe } = require('../public/js/song-key-format');

test('負移調跨 C 且 ±12 回到原調', () => {
  assert.equal(keyName(0, 'major', -1), 'B');
  assert.equal(keyName(0, 'minor', -2), 'Bbm');
  assert.equal(keyName(0, 'major', -12), 'C');
  assert.equal(keyName(6, 'minor', 12), 'F#m');
});

test('大小調各有固定的異名同音拼法', () => {
  const names = (mode) => Array.from({ length: 12 }, (_, pc) => keyName(pc, mode));
  assert.deepEqual(names('major'), 'C Db D Eb E F F# G Ab A Bb B'.split(' '));
  assert.deepEqual(names('minor'), 'Cm C#m Dm Ebm Em Fm F#m Gm G#m Am Bbm Bm'.split(' '));
});

test('顯示關係大小調時一起移調，無信心則留空', () => {
  const ambiguous = { tonicPc: 0, mode: 'major', confidence: 'low', relativeAmbiguous: true };
  assert.deepEqual(describe(ambiguous), { label: 'C／Am', ambiguous: true, alt: 'Am' });
  assert.deepEqual(describe(ambiguous, -1), { label: 'B／G#m', ambiguous: true, alt: 'G#m' });
  assert.deepEqual(describe({ ...ambiguous, mode: 'minor', tonicPc: 9 }), { label: 'Am／C', ambiguous: true, alt: 'C' });
  assert.deepEqual(describe({ ...ambiguous, confidence: 'none' }), { label: '', ambiguous: false });
  assert.deepEqual(describe({ ...ambiguous, confidence: 'high' }), { label: 'C', ambiguous: false });
});

test('瀏覽器環境匯出 window.SongKeyFormat', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/js/song-key-format'), 'utf8'), sandbox);
  assert.equal(sandbox.window.SongKeyFormat.keyName(1, 'major'), 'Db');
});
