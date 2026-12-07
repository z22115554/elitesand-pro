const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeKey, analyzeKeyCooperatively } = require('../server/services/song-key-analysis');

const sr = 22050;
const major = [[0, 4, 7], [5, 9, 12], [7, 11, 14, 17], [0, 4, 7]];
const minor = [[0, 3, 7], [5, 8, 12], [7, 11, 14, 17], [0, 3, 7]];

function progression(tonicPc, mode, { seconds = 6, cents = 0, chords = mode === 'major' ? major : minor } = {}) {
  const pcm = new Float32Array(seconds * sr);
  const chordSamples = pcm.length / chords.length;
  for (let chord = 0; chord < chords.length; chord++) {
    const notes = chords[chord];
    const bass = 36 + (tonicPc + notes[0]) % 12;
    const tones = [bass, ...notes.map((note) => 60 + tonicPc + note)];
    const phases = tones.map((note) => 2 * Math.PI * 440 * 2 ** ((note - 69 + cents / 100) / 12) / sr);
    const start = Math.round(chord * chordSamples);
    const end = Math.round((chord + 1) * chordSamples);
    for (let i = start; i < end; i++) {
      const ix = i - start;
      const envelope = Math.min(1, ix / 300, (end - i) / 500);
      pcm[i] = envelope * phases.reduce((mix, phase, voice) => mix + Math.sin(phase * ix) * (voice ? 0.14 : 0.28), 0);
    }
  }
  return pcm;
}

for (const [name, tonicPc, mode] of [['C', 0, 'major'], ['Am', 9, 'minor'], ['G', 7, 'major']]) {
  test(`辨識 ${name} 和弦進行與低音`, () => {
    const result = analyzeKey(progression(tonicPc, mode), sr);
    assert.equal(result.tonicPc, tonicPc);
    assert.equal(result.mode, mode);
    assert.equal(result.confidence, 'high');
    assert.equal(result.alternatives.length, 3);
    assert.equal(result.modulation, false);
  });
}

test('24 個大小調的輪轉', () => {
  for (const mode of ['major', 'minor']) {
    for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
      const result = analyzeKey(progression(tonicPc, mode), sr);
      assert.deepEqual([result.tonicPc, result.mode], [tonicPc, mode]);
    }
  }
});

test('估計整體偏高 30 cents 並校正音級', () => {
  const result = analyzeKey(progression(0, 'major', { cents: 30 }), sr);
  assert.equal(result.tonicPc, 0);
  assert.equal(result.mode, 'major');
  assert.ok(Math.abs(result.tuningCents - 30) < 2, JSON.stringify(result));
});

test('寬頻噪音、衰減鼓聲、靜音與太短的音訊皆無足夠調性資訊', () => {
  let seed = 12;
  const noise = Float32Array.from({ length: 5 * sr }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32 - 0.5;
  });
  const drums = noise.map((value, index) => {
    const t = (index / sr) % 0.5;
    return (value + Math.sin(2 * Math.PI * (54 * t + 5 * (1 - Math.exp(-40 * t)))))
      * Math.exp(-t * 35) * 0.4;
  });
  for (const pcm of [noise, drums, new Float32Array(5 * sr), progression(0, 'major').subarray(0, sr)]) {
    const result = analyzeKey(pcm, sr);
    assert.equal(result.confidence, 'none', JSON.stringify(result));
    assert.deepEqual(result.alternatives, []);
  }
});

function joinAudio(...parts) {
  const pcm = new Float32Array(parts.reduce((samples, part) => samples + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    pcm.set(part, offset);
    offset += part.length;
  }
  return pcm;
}

// 流行歌常見的收尾：淡出、停在屬和弦、最後一段升半音。主調要看整首，不能被結尾帶走。
test('結尾停在屬和弦八秒，主調仍是 C 大調', () => {
  const pcm = joinAudio(
    progression(0, 'major', { seconds: 30 }),
    progression(0, 'major', { seconds: 8, chords: [[7, 11, 14]] }),
  );
  const result = analyzeKey(pcm, sr);
  assert.deepEqual([result.tonicPc, result.mode], [0, 'major'], JSON.stringify(result));
  assert.equal(result.modulation, false);
});

test('最後一段升半音到 Db，主調仍是前面大部分時間的 C 大調', () => {
  const pcm = joinAudio(
    progression(0, 'major', { seconds: 40 }),
    progression(1, 'major', { seconds: 12 }),
  );
  const result = analyzeKey(pcm, sr);
  assert.deepEqual([result.tonicPc, result.mode], [0, 'major'], JSON.stringify(result));
  assert.equal(result.modulation, false);
});

test('中段短暫離調至 E 後回到 C，不標記轉調', () => {
  const pcm = joinAudio(
    progression(0, 'major', { seconds: 20 }),
    progression(4, 'major', { seconds: 10 }),
    progression(0, 'major', { seconds: 20 }),
  );
  const result = analyzeKey(pcm, sr);
  assert.deepEqual([result.tonicPc, result.mode], [0, 'major']);
  assert.equal(result.modulation, false);
});

test('C 大調中持續四十秒的 E 大調段落標記轉調並降低信心', () => {
  const c = progression(0, 'major', { seconds: 10 });
  const e = progression(4, 'major', { seconds: 10 });
  const pcm = joinAudio(c, c, c, e, e, e, e, c, c, c);
  const result = analyzeKey(pcm, sr);
  assert.equal(result.modulation, true, JSON.stringify(result));
  assert.equal(result.confidence, 'low');
});

test('排除持續單音段落，避免蓋過後續的和聲調性', () => {
  const pcm = new Float32Array(20 * sr);
  for (let i = 0; i < 10 * sr; i++) pcm[i] = 0.5 * Math.sin(2 * Math.PI * 110 * i / sr);
  pcm.set(progression(0, 'major', { seconds: 10 }), 10 * sr);
  const result = analyzeKey(pcm, sr);
  assert.deepEqual([result.tonicPc, result.mode], [0, 'major']);
  assert.ok(Math.abs(result.analyzedSeconds - 10) < 0.3);
  assert.equal(result.modulation, false);
});

test('分批分析會讓出事件迴圈，結果與同步分析一致', async () => {
  const pcm = progression(0, 'major');
  let yielded = false;
  setImmediate(() => { yielded = true; });
  const result = await analyzeKeyCooperatively(pcm, sr);
  assert.equal(yielded, true);
  assert.deepEqual(result, analyzeKey(pcm, sr));
});
