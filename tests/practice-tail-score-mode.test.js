'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Scoring = require('../public/js/practice/practice-scoring');
const { sameContext } = require('../public/js/practice/practice-feedback-controller');
const { loadEngine, fakeRoot } = require('./helpers/practice-engine-harness');

const app = fs.readFileSync(path.join(__dirname, '../public/js/app-practice.js'), 'utf8');
const scoreHandler = app.match(/^    ui\.scoreMode\.addEventListener\('change',.*$/m)?.[0];
const boundaryHandler = app.match(/^  function onBoundary\(s\) \{[\s\S]*?^  \}/m)?.[0];
const prefsKey = 'elitesand-practice-prefs';

function scoreTake({ initial = 'relaxed', changes = [], duration = 10, trustedFrames = true, silent = false, afterFinish } = {}) {
  const Engine = loadEngine();
  const prefs = { scoreMode: initial, allowOctave: true };
  const modesSaved = [];
  const changesSeen = [];
  const finishes = [];
  let at = 0;
  let modeChange;
  const engine = Engine.createPracticeEngine({
    role: 'panel', root: fakeRoot(), getOptions: () => prefs,
    clock: () => ({ t: at, playing: true, tempo: 1 }), onFinish: take => finishes.push(take),
  });
  try {
    const ui = { scoreMode: { value: initial, addEventListener(event, cb) {
      assert.equal(event, 'change');
      modeChange = cb;
    } } };
    const feedback = { contextChanged() { changesSeen.push(at); }, boundary: () => false };
    assert.ok(scoreHandler && boundaryHandler, 'the official UI handlers must exist');
    const boundary = vm.runInNewContext(scoreHandler + '\n' + boundaryHandler + '\nonBoundary', {
      ui, prefs, engine, feedback, PREFS_KEY: prefsKey,
      writeJson(key, data) { assert.equal(key, prefsKey); modesSaved.push(data.scoreMode); },
      renderScore() {}, detector: { mode: 'mic' },
      cardMicStart: false, // No card logic, even with a valid take.
    });
    const setMode = (mode) => { ui.scoreMode.value = mode; modeChange(); };
    const nextChanges = new Map(changes);
    engine.setGuide(Scoring.prepareGuide({
      guideId: 'synthetic-instrumental-tail', duration,
      lines: [{ start: 0, end: 5, text: 'Synthetic vocal' }],
      notes: [{ start: 0, end: 5, midi: 69, raw: 69.6, line: 0, word: 0 }],
    }));
    engine.setPlaying(true, 0);
    for (let frame = 0; frame < Math.round(duration * 100); frame++) {
      at = frame / 100;
      if (nextChanges.has(frame)) setMode(nextChanges.get(frame));
      const voiced = !silent && frame < 330;
      engine.pitch({ time: at, f0: voiced ? 440 : 0, clarity: voiced ? .99 : 0,
        localClarity: voiced ? .99 : 0, rms: voiced ? .1 : 0 },
      { valid: trustedFrames, t: at, audioTime: at, playing: true, tempo: 1, key: 0, generation: 1 });
    }
    at = duration;
    assert.equal(boundary({ boundary: 'ended', durationSeconds: duration, valid: true }), false);
    assert.equal(finishes.length, 1);
    const take = finishes[0];
    if (afterFinish) {
      const snapshot = JSON.stringify(take);
      setMode(afterFinish);
      boundary({ boundary: 'ended', durationSeconds: duration, valid: true });
      assert.equal(finishes.length, 1);
      assert.equal(engine.getTake(), take);
      assert.equal(JSON.stringify(engine.getTake()), snapshot);
    }
    return { take, modesSaved, changesSeen };
  } finally {
    // Do not let a frame scheduler or any real audio device run after the test.
    engine.destroy();
  }
}

const score4 = score => score === null ? null : Number(score.toFixed(4));
const inMode = (take, mode) => sameContext({ ...take, trackId: 'local-fixture' },
  { ...take, trackId: 'local-fixture', scoreMode: mode, mixedContext: false });

for (const [initial, next, expected] of [['relaxed', 'strict', 77.2059], ['strict', 'relaxed', 54.6875]]) {
  test('score mode changed after the last note stays mixed at completion: ' + initial + ' to ' + next, () => {
    for (const [duration, frame] of [[5.06, 503], [10, 560]]) {
      const { take, modesSaved, changesSeen } = scoreTake({ initial, changes: [[frame, next]], duration });
      assert.deepEqual(modesSaved, [next]);
      assert.deepEqual(changesSeen, [frame / 100]);
      assert.equal(score4(take.score), expected, 'the stored score itself does not change');
      assert.equal(take.scoreMode, initial, 'keep the take starting mode');
      assert.equal(take.scope.type, 'full');
      assert.equal(take.mixedContext, true, 'the final score used a different coverage profile even without another scored note');
      assert.equal(inMode(take, initial), false);
      assert.equal(inMode(take, next), false);
    }
  });
}

test('unchanged, before-start and reverted tail mode remain comparable', () => {
  const relaxed = scoreTake().take;
  const strict = scoreTake({ initial: 'strict' }).take;
  const beforeStart = scoreTake({ changes: [[0, 'strict']] }).take;
  const reverted = scoreTake({ changes: [[560, 'strict'], [850, 'relaxed']] }).take;
  assert.equal(score4(relaxed.score), 100);
  assert.equal(score4(strict.score), 38.6029);
  assert.equal(score4(beforeStart.score), score4(strict.score));
  assert.equal(score4(reverted.score), score4(relaxed.score));
  assert.equal(inMode(relaxed, 'relaxed'), true);
  assert.equal(inMode(strict, 'strict'), true);
  assert.equal(inMode(beforeStart, 'strict'), true);
  assert.equal(inMode(reverted, 'relaxed'), true);
});

test('a mode switch while scoring remains mixed even if the user switches back in the tail', () => {
  const { take } = scoreTake({ changes: [[180, 'strict'], [560, 'relaxed']] });
  assert.equal(take.scoreMode, 'relaxed');
  assert.equal(take.mixedContext, true);
  assert.equal(inMode(take, 'relaxed'), false);
});

test('missing or silent pitch input still produces no score', () => {
  for (const setup of [{ trustedFrames: false }, { silent: true }]) {
    const { take } = scoreTake({ ...setup, changes: [[560, 'strict']] });
    assert.equal(take.score, null);
    assert.equal(take.mixedContext, false);
  }
});

test('a later settings change does not reclassify an already completed take', () => {
  const { take, modesSaved } = scoreTake({ afterFinish: 'strict' });
  assert.deepEqual(modesSaved, ['strict']);
  assert.equal(inMode(take, 'relaxed'), true);
});
