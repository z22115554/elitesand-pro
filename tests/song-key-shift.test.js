'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_RANGES, PRACTICE_REQUIREMENTS, recommendShift, derivePersonalRange } = require('../server/services/song-key-shift');

function melody(...midis) {
  return midis.map((midi, i) => ({ start: i, end: i + 1, midi }));
}

function take(trackId, voicedSeconds, overrides = {}) {
  return { trackId, voicedSeconds, source: 'mic', completed: true, valid: true,
    key: 0, tempo: 1, mixedContext: false,
    pitchTrace: [{ t: 0, midi: 52 }, { t: 1, midi: 60 }], ...overrides };
}

test('用整首低八度的唱法，把 G3–D5 的女聲旋律移到男聲舒適區', () => {
  const shift = recommendShift(melody(55, 58, 62, 65, 69, 74), DEFAULT_RANGES.male);
  assert.equal(shift, 2);
  assert.ok(Math.abs(shift) <= 6);
});

test('旋律已經在男聲舒適音域，保持原調', () => {
  assert.equal(recommendShift(melody(45, 48, 52, 60, 65), DEFAULT_RANGES.male), 0);
});

test('偏低的旋律建議女調時會升調', () => {
  assert.equal(recommendShift(melody(50, 53, 59, 63, 69), DEFAULT_RANGES.female), 3);
});

test('評分依時長，不會被大量很短的高音或無效音符左右', () => {
  const shortPeaks = Array.from({ length: 30 }, (_, i) => ({
    start: 30 + i / 100, end: 30 + (i + 1) / 100, midi: 77,
  }));
  const notes = [{ start: 0, end: 30, midi: 58 }, ...shortPeaks, { start: 0, end: 30, midi: NaN }];
  assert.equal(recommendShift(notes, DEFAULT_RANGES.male), 0);
  assert.equal(recommendShift([], DEFAULT_RANGES.male), null);
  assert.equal(recommendShift([{ start: 3, end: 2, midi: 60 }], DEFAULT_RANGES.male), null);
});

test('仍缺不同歌曲或總出聲時間時，提供剩餘首數及秒數', () => {
  assert.deepEqual(PRACTICE_REQUIREMENTS, { minSongs: 5, perSongSeconds: 30, totalSeconds: 180 });
  assert.deepEqual(derivePersonalRange([]), { needMore: { songs: 5, seconds: 180 } });
  assert.deepEqual(derivePersonalRange([take('a', 40), take('a', 40), take('b', 40), take('c', 40)]),
    { needMore: { songs: 2, seconds: 60 } });
  const fiveSongs = ['a', 'b', 'c', 'd', 'e'].map(id => take(id, 30));
  assert.deepEqual(derivePersonalRange(fiveSongs), { needMore: { songs: 0, seconds: 30 } });
  assert.deepEqual(derivePersonalRange([...fiveSongs, take('a', 30)]), {
    range: { low: 52, high: 60, ceiling: 60 },
  });
});

test('同曲有效紀錄能補滿門檻，較快的演唱依實際出聲時間換算', () => {
  const eligible = ['b', 'c', 'd', 'e'].map(id => take(id, 40));
  const fast = take('a', 36, { tempo: 1.5 });
  assert.deepEqual(derivePersonalRange([...eligible, fast]), { needMore: { songs: 1, seconds: 6 } });
  assert.ok(derivePersonalRange([...eligible, fast, take('a', 3, { tempo: 0.5 })]).range);
});

test('合計到剛好 30 秒或 180 秒時，毫秒四捨五入不會擋住門檻', () => {
  const established = ['b', 'c', 'd', 'e'].map(id => take(id, 37.5));
  const shortTakes = [0.524, 8.024, 8.024, 13.428].map(seconds => take('a', seconds));
  assert.ok(derivePersonalRange([...established, ...shortTakes]).range);
});

test('加計第 95 百分位超過上限的代價，避免把少數高音繼續推高', () => {
  const notes = melody(38, 43, 54, 58, 62, 75);
  assert.equal(recommendShift(notes, DEFAULT_RANGES.male), 0);
  assert.equal(recommendShift(notes, { ...DEFAULT_RANGES.male, ceiling: 140 }), 2);
});

test('無效、示範、全靜音或設定混合的紀錄不補足音域門檻', () => {
  const eligible = ['a', 'b', 'c', 'd'].map(id => take(id, 40));
  const invalid = [
    take('e', 60, { source: 'demo' }),
    take('f', 60, { completed: false }),
    take('g', 60, { valid: false }),
    take('h', 60, { mixedContext: true }),
    take('i', 60, { pitchTrace: [{ t: 1, gap: true, midi: 90 }] }),
  ];
  assert.deepEqual(derivePersonalRange([...eligible, ...invalid]), { needMore: { songs: 1, seconds: 30 } });
});

test('用第 10 和第 90 百分位估算音域，先加回當時變調並排除空白', () => {
  const voices = [36, ...Array(10).fill(54), ...Array(8).fill(62), 90];
  const takes = ['a', 'b', 'c', 'd', 'e'].map((id, index) => {
    const key = index - 2;
    const pitchTrace = voices.map((midi, t) => ({ t, midi: midi - key }));
    pitchTrace.push(...Array.from({ length: 100 }, (_, t) => ({ t: t + 20, gap: true, midi: 100 })));
    return take(id, 36, { key, pitchTrace });
  });
  assert.deepEqual(derivePersonalRange(takes), { range: { low: 54, high: 62, ceiling: 62 } });
  assert.equal(recommendShift(melody(51, 54, 59), derivePersonalRange(takes).range), 3);
});

test('個人音域只快取結果，成功增刪後依目前紀錄判斷是否滿門檻', t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const file = require.resolve('../server/services/practice-history');
  const { createPracticeHistoryService } = require(file);
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'song-key-range-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const service = createPracticeHistoryService({ file: path.join(dir, 'takes.json') });
  const record = i => take('song-' + i, 36, {
    clientTakeId: 'take-' + i, guideId: 'guide', scoreVersion: 'v1', allowOctave: true,
    duration: 36, scope: { type: 'full', start: 0, end: 36 }, requiredSeconds: 36,
    observedSeconds: 36, score: 80, lineFeedback: [],
  });
  assert.deepEqual(service.getPersonalRange(), { needMore: { songs: 5, seconds: 180 } });
  for (let i = 0; i < 4; i++) service.save(record(i));
  const short = { needMore: { songs: 1, seconds: 36 } };
  assert.deepEqual(service.getPersonalRange(), short);
  const last = service.save(record(4)).take;
  const ready = derivePersonalRange(Array.from({ length: 5 }, (_, i) => record(i)));
  assert.ok(ready.range);
  service.getPersonalRange().range.low = 0;
  assert.deepEqual(service.getPersonalRange(), ready);
  service.remove(last.id);
  assert.deepEqual(service.getPersonalRange(), short);
  assert.equal(service.save(record(4)).duplicate, true);
  assert.deepEqual(service.getPersonalRange(), short);
  // 不依賴 GC 時機：避免重新引入長期持有上一版所有軌跡的強參照。
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /\brangeTakes\s*=\s*state\.takes\b/);
});
