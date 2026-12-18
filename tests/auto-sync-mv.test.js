'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../server/services/auto-sync');

const tone = hz => Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i * hz * Math.PI / 8000));
test('150–4000 Hz passband and equal-RMS vowel change', () => {
  const power = hz => sync.bandpass(tone(hz)).reduce((s, x) => s + x*x, 0) / 16000;
  assert.ok(power(1000) > 0.45 && power(40) < 0.01 && power(7000) < 0.01);
  const pcm = tone(500);
  pcm.set(tone(1500).subarray(8000), 8000);
  const flux = sync.spectralFlux(sync.bandpass(pcm));
  assert.ok(Math.max(...flux.slice(49, 52)) > 0.9 && flux[30] < 0.01);
});

test('ignore isolated transients, silence and quiet MV ambience', () => {
  for (const [frames, level] of [[215,-100], [813,-29]]) {
    const db = new Float64Array(3000).fill(-10).fill(level, 0, frames);
    db[100] = -1;
    assert.equal(sync.musicStartMs(db), frames * 10);
  }
  assert.equal(sync.musicStartMs(new Float64Array(500).fill(-100)), null);
});

function fixture(delay, jump) {
  let seed = 13, t = 0;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const lines = Array.from({ length: 64 }, (_, i) => {
    if (i === 32) t += 10500;
    const duration = Math.round(900 + rand() * 1900);
    const row = { time: t, duration, endTime: t + duration, text: '歌' + i };
    t += duration + Math.round(300 + rand() * 2000);
    return row;
  });
  const pcm = new Float32Array(16 * (t + delay + jump + 3000));
  if (delay === 8130) for (let i = 0; i < delay*16; i++) pcm[i] = 0.03 * Math.sin(i * 0.4);
  lines.forEach((l, i) => {
    const start = (l.time + delay + (i >= 32 ? jump : 0)) * 16;
    for (let k = 0; k < l.duration*16; k++) pcm[start+k] = 0.45 * Math.sin(k * 0.3);
  });
  return { lines, pcm };
}

for (const delay of [2160, 8130]) test('MV offset sign ' + delay, () => {
  const { lines, pcm } = fixture(delay, 0);
  const r = sync.estimateOffset(pcm, lines);
  assert.ok(r.accepted && Math.abs(r.offsetMs + delay) <= 40);
  assert.ok(Math.abs(r.musicStartMs - delay) <= 20);
});

test('12s interlude, original rows untouched, uncertain or alternating votes rejected', () => {
  const { lines, pcm } = fixture(2160, 12000);
  const r = sync.estimateOffset(pcm, lines);
  assert.equal(r.method, 'piecewise', JSON.stringify(r.segments));
  assert.equal(r.lines[31], lines[31]);
  assert.ok(Math.abs(r.lines[32].time - lines[32].time - 12000) < 60);
  assert.equal(r.lines[32].endTime - r.lines[32].time, lines[32].duration);
  assert.ok(Math.abs(r.lineBaseOffsets[32] + 14160) < 60);
  const [a,b,c,d] = r.segments;
  for (const votes of [[a,c,b,d], [a,b,c,{ ...d, peakRatio: 1.24 }], [a,b,c,null]]) {
    assert.equal(sync.piecewise(lines, votes, t => t, pcm.length/16), null);
  }
  assert.equal(sync.piecewise(lines, r.segments, () => null, pcm.length/16), null);
});

test('language routing preserves Japanese kanji and requires attack evidence for multilingual edits', async () => {
  const ps = require('../server/services/precise-sync');
  const jobs = require('../server/services/align-model-jobs');
  for (const [lang, text] of [['zh','我愛這首歌'], ['ja','駅で歌う'], ['ko','사랑해'], ['en','sing a song']]) {
    assert.equal(ps.detectLanguage([{ text: text.repeat(12) }]), lang);
  }
  assert.equal(ps.detectLanguage([{ text: 'hi' }]), null);
  const rows = [{ text: '國の歌', time: 1000 }];
  assert.equal(ps.toWorkerLines(rows, 'ja')[0].text, '國の歌');
  const alignment = { onsets: { 0: 1500 }, conf: { 0: -1 } };
  for (const on of [null, 1000, 1550]) {
    const result = ps.retimeLines(rows, 0, alignment, { requireOnset: true, onsetNear: () => on });
    assert.equal(result.moved, on === 1550 ? 1 : 0);
  }
  assert.equal(await jobs.alignLines(new Float32Array(0), 'invalid', rows, 0, 8, [], 'ja'), null);
});

test('CTC dynamic bands and SenseVoice export adapter', t => {
  const { spawnSync } = require('node:child_process');
  const python = process.platform === 'win32' ? 'python' : 'python3';
  if (spawnSync(python, ['-c', 'import numpy']).status !== 0) return t.skip('Python + NumPy unavailable');
  const run = spawnSync(python, ['-B', require('path').join(__dirname, 'align_worker_test.py')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});

test('borderline intro evidence cannot override ambiguous peaks, missing votes or mismatched attacks', () => {
  const vote = { offsetMs: -8130, peakZ: 7, peakRatio: 1.4 };
  const base = { ...vote, musicStartMs: 8130, segments: [vote, null, null, vote] };
  const lines = Array.from({ length: 12 }, (_, i) => ({ time: i * 3000, text: 'song' }));
  assert.ok(sync.supportsMusicStart(base, lines, t => t));
  for (const change of [{ peakZ: 5.99 }, { peakRatio: 1.2 }, { musicStartMs: 7800 },
    { segments: [vote, null, null, null] }, { segments: [vote, null, null, { ...vote, offsetMs: 0 }] }]) {
    assert.equal(sync.supportsMusicStart({ ...base, ...change }, lines, t => t), false);
  }
  assert.equal(sync.supportsMusicStart(base, lines, () => null), false);
});

test('continuous chorus rescue needs a distinct onset peak and evidence across the song', () => {
  const weak = { offsetMs: -8100, peakZ: 3, peakRatio: 1.1 };
  const onsetPeak = { offsetMs: -8140, peakZ: 6.3, peakRatio: 1.34 };
  const base = { ...onsetPeak, musicStartMs: 8620, segments: [weak, weak, null, null], onsetPeak };
  const lines = Array.from({ length: 60 }, (_, i) => ({ time: 330 + i * 3000, text: 'song' }));
  const attacks = t => (t - 8470) % 15000 === 0 ? t : null;
  assert.equal(sync.supportsMusicStart(base, lines, attacks), true);
  assert.equal(sync.supportsMusicStart(base, lines, t => t < 50000 ? t : null), false);
  assert.equal(sync.supportsMusicStart({ ...base, onsetPeak: weak }, lines, attacks), false);
  assert.equal(sync.supportsMusicStart({ ...base, onsetPeak: null }, lines, attacks), false);
});

test('SenseVoice requires independent acoustic agreement, rejects conflicting strong text votes', () => {
  const { sensePasses } = require('../server/services/precise-sync');
  const vote = { peakZ: 10, peakRatio: 2.5, offsetMs: -8060 };
  const acoustic = { reason: 'LOW_CONFIDENCE', offsetMs: -8140 };
  const result = { ...vote, segments: [vote, vote, vote, vote] };
  assert.equal(sensePasses(result, acoustic), true);
  assert.equal(sensePasses(result, { ...acoustic, offsetMs: 0 }), false);
  assert.equal(sensePasses(result, { ...acoustic, reason: 'VERSION_MISMATCH' }), false);
  assert.equal(sensePasses({ ...result, peakZ: 7.99 }, acoustic), false);
  assert.equal(sensePasses({ ...result, segments: [vote, vote, vote, { ...vote, offsetMs: 0 }] }, acoustic), false);
});

test('missing optional model returns null without starting the worker', async () => {
  const jobs = require('../server/services/align-model-jobs');
  const old = process.env.ELITESAND_SENSEVOICE_DIR;
  try {
    delete process.env.ELITESAND_SENSEVOICE_DIR;
    assert.equal(await jobs.alignLines(new Float32Array(160), 'none', [], 0, 8, [], 'ko'), null);
    assert.equal(await jobs.analyzeGlobal(new Float32Array(160), 'none', [], 'en'), null);
    assert.equal(jobs.isRunning(), false);
  } finally {
    if (old != null) process.env.ELITESAND_SENSEVOICE_DIR = old;
  }
});

test('a wrong song can score Z 19.5 yet disagree across quarters and with the vocal peak', () => {
  const { sensePasses } = require('../server/services/precise-sync');
  const result = {
    offsetMs: 36120, peakZ: 19.52, peakRatio: 3.92,
    segments: [[-6340, 6.99, 1.32], [7870, 6.50, 1.10], [36150, 20.13, 3.57], [1220, 10.55, 1.23]]
      .map(([offsetMs, peakZ, peakRatio]) => ({ offsetMs, peakZ, peakRatio })),
  };
  const acoustic = { reason: 'LOW_CONFIDENCE', offsetMs: -35730 };
  assert.equal(sensePasses(result, acoustic), false);
  // Isolate each safeguard, even if one source of evidence looks perfect.
  assert.equal(sensePasses(result, { ...acoustic, offsetMs: result.offsetMs }), false);
  assert.equal(sensePasses({ ...result, segments: Array(4).fill(result.segments[2]) }, acoustic), false);
});

test('fused view cannot lower global thresholds or select a different beat', () => {
  const base = { offsetMs: -80 };
  const fused = { peakZ: 8, peakRatio: 1.3, offsetMs: -180 };
  assert.equal(sync.MIN_PEAK_Z, 8);
  assert.equal(sync.MIN_PEAK_RATIO, 1.3);
  assert.ok(sync.confirmsPeak(base, fused));
  for (const change of [{ peakZ: 7.99 }, { peakRatio: 1.29 }, { offsetMs: -181 }]) {
    assert.equal(sync.confirmsPeak(base, { ...fused, ...change }), false);
  }
});

test('text majority counts a full 400ms cluster, not a chain of neighbouring peaks', () => {
  const { textConsensus, currentModelOffset } = require('../server/services/precise-sync');
  const vote = offsetMs => ({ offsetMs, peakZ: 8, peakRatio: 1.5 });
  const result = { offsetMs: 0, peakZ: 10, peakRatio: 2.5, segments: [-200, 0, 200, 1800].map(vote) };
  const reason = 'LOW_CONFIDENCE';
  assert.ok(textConsensus(result, reason));
  assert.equal(currentModelOffset(result, { reason, offsetMs: -1100 }, 'ko', () => -640), 0);
  for (const offsets of [[-400, 0, 400, 800], [900, 900, 900, 900], [0, 1, 2]]) {
    assert.equal(textConsensus({ ...result, segments: offsets.map(vote) }, reason), false);
  }
  for (const patch of [{ peakZ: 9.99 }, { peakRatio: 2.49 }, { peakRatio: Infinity },
    { segments: [vote(0), vote(10), null, { ...vote(0), peakRatio: 1 }] }]) {
    assert.equal(textConsensus({ ...result, ...patch }, reason), false);
  }
  assert.equal(textConsensus(result, 'NO_TIMESTAMPS'), false);
});

test('an acoustic version veto requires stronger independent text votes for both models', () => {
  const { currentModelOffset } = require('../server/services/precise-sync');
  const result = { offsetMs: 250, peakZ: 12, peakRatio: 3,
    segments: [50, 250, 450, -2500].map(offsetMs => ({ offsetMs, peakZ: 6, peakRatio: 1.25 })) };
  const conflict = { reason: 'VERSION_MISMATCH', spreadMs: 550 };
  for (const lang of ['zh', 'ja']) {
    assert.equal(currentModelOffset(result, conflict, lang, (center, windowMs, original) => {
      assert.equal(original, lang === 'zh');
      assert.equal(windowMs, 700);
      assert.equal(center, lang === 'zh' ? -3 : 250);
      return 50;
    }), 50);
    for (const patch of [{ peakRatio: 2.99 }, { peakZ: 11.9 }, { segments: [] }]) {
      assert.equal(currentModelOffset({ ...result, ...patch }, conflict, lang, assert.fail), null);
    }
    assert.equal(currentModelOffset(null, conflict, lang, assert.fail), null);
  }
});

test('one near-tie can support two clear quarters, never a second tie', () => {
  const { textConsensus } = require('../server/services/precise-sync');
  const strong = { peakZ: 13, peakRatio: 3.4, offsetMs: 340 };
  const tie = { peakZ: 16, peakRatio: 1.067, offsetMs: 4300, pairedOffsetMs: 230 };
  const passes = segments => textConsensus({ peakZ: 15.89, peakRatio: 3.65, offsetMs: 250, segments }, 'LOW_CONFIDENCE');
  assert.ok(passes([strong, { ...strong, offsetMs: 250 }, null, tie]));
  assert.equal(passes([strong, tie, null, tie]), false);
  assert.equal(passes([strong, strong, null, { ...tie, peakRatio: 1.24 }]), false);
  assert.equal(passes([strong, strong, null, { ...tie, pairedOffsetMs: -1000 }]), false);
});
