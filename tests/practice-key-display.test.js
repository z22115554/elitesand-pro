'use strict';
// 練唱調 Key：畫面照目前的 Key 畫（音符方塊上下移），OBS 端跟著移；計分仍換回原調比對。
// 起因：主播回報「調過 Key 後練唱沒有變」——原本畫面固定在原調，只有面板側邊的音名變，OBS 完全看不出。
const test = require('node:test');
const assert = require('node:assert/strict');

const Scoring = require('../public/js/practice/practice-scoring');
const { sanitizeFrame } = require('../server/services/practice-overlay');
const { loadEngine, fakeRoot } = require('./helpers/practice-engine-harness');

const guide = () => Scoring.prepareGuide({
  duration: 60, tuning: 0,
  lines: [{ start: 1, end: 9, text: 'a b c', words: [{ text: 'a', start: 1, end: 3 }, { text: 'b', start: 3, end: 6 }, { text: 'c', start: 6, end: 9 }] }],
  notes: [
    { start: 1, end: 3, midi: 60, line: 0, word: 0 },
    { start: 3, end: 6, midi: 64, line: 0, word: 1 },
    { start: 6, end: 9, midi: 67, line: 0, word: 2 },
  ],
});
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** 帶「會記錄畫了什麼」的畫布，手動跑一幀 draw。 */
function makeEngine(role, extra = {}) {
  const E = loadEngine();
  let pending = null;
  globalThis.requestAnimationFrame = (cb) => { pending = cb; return 1; };
  const root = fakeRoot();
  const canvas = root.querySelector('[data-ps="canvas"]');
  const calls = [];
  const ctx = new Proxy({}, {
    get: (target, prop) => (prop in target ? target[prop] : (...args) => { calls.push([prop, ...args]); return { addColorStop() {} }; }),
    set: (target, prop, value) => { target[prop] = value; return true; },
  });
  Object.assign(canvas, { clientWidth: 800, clientHeight: 400, width: 800, height: 400, getContext: () => ctx });
  const engine = E.createPracticeEngine({ role, root, clock: () => ({ t: 2, playing: false, tempo: 1 }), ...extra });
  const paint = () => { calls.length = 0; engine._state.view = null; if (pending) pending(); return calls.slice(); };
  return { engine, paint };
}
/** 第一個音符方塊（暗底）的 y：roundRect 的第二個參數 */
const firstBlockY = (calls) => calls.find((c) => c[0] === 'roundRect' && c[3] > 10)[2];

test('調 Key：音符方塊跟著上下移，升 Key 往上', () => {
  const { engine, paint } = makeEngine('panel');
  engine.setGuide(guide());
  const y0 = firstBlockY(paint());
  engine.setKey(2);
  const yUp = firstBlockY(paint());
  engine.setKey(-2);
  const yDown = firstBlockY(paint());
  assert.ok(yUp < y0, `升 Key 方塊要往上：${y0} → ${yUp}`);
  assert.ok(yDown > y0, `降 Key 方塊要往下：${y0} → ${yDown}`);
  engine.destroy();
});

test('大幅調 Key：音域往外擴，方塊不會擠在邊上', () => {
  const { engine, paint } = makeEngine('panel');
  engine.setGuide(guide());
  engine.setKey(9);
  const calls = paint();
  const ys = calls.filter((c) => c[0] === 'roundRect' && c[3] > 10).map((c) => c[2]);
  assert.ok(ys.length >= 3);
  assert.equal(new Set(ys.slice(0, 3).map((y) => Math.round(y))).size, 3, '三個不同音高的方塊要畫在三個不同高度');
  assert.ok(Math.min(...ys) > 14, '最高的方塊不能貼到上緣');
  engine.destroy();
});

test('計分不變：調 Key 後照新 Key 唱，判定跟原調唱原曲一樣', () => {
  const run = (key) => {
    const { engine } = makeEngine('panel');
    engine.setGuide(guide()); engine.setKey(key); engine.setPlaying(true, 0);
    let t = 1;
    while (t < 2.9) {
      engine.pitch({ f0: hz(60 + key), clarity: .98, rms: .05 }, { valid: true, t, audioTime: t, playing: true, generation: 1, key, tempo: 1 });
      t += .01;
    }
    const note = engine._state.guide.notes[0];
    engine.destroy();
    return note.hit;
  };
  assert.ok(run(0) > 0, '原調唱對要有分');
  assert.equal(run(3), run(0), '升 3 Key 照新 Key 唱，判定要一樣');
});

test('OBS 端：面板的 Key 跟著時鐘送過去，伺服器保留 key，OBS 的方塊一起移', () => {
  const frames = [];
  const { engine: panel } = makeEngine('panel', { onSync: (m) => frames.push(m) });
  panel.setGuide(guide());
  frames.length = 0;
  panel.setKey(4);   // 暫停中調 Key 也要馬上送
  const frame = frames.find((m) => m.type === 'frame');
  assert.ok(frame, '調 Key 要立刻送一幀');
  assert.equal(frame.clock.key, 4);
  const relayed = sanitizeFrame(frame);
  assert.equal(relayed.clock.key, 4, '伺服器轉送要保留 key');
  assert.equal(sanitizeFrame({ ...frame, clock: { ...frame.clock, key: 99 } }).clock.key, 24, 'key 要夾在合理範圍');
  assert.equal(sanitizeFrame({ ...frame, clock: { playing: false, t: 1 } }).clock.key, 0, '舊面板沒送 key 就當 0');
  panel.destroy();

  const { engine: obs, paint } = makeEngine('source');
  obs.receive({ type: 'song', song: { duration: 60, lines: guide().lines, notes: guide().notes.map(({ start, end, midi, line, word }) => ({ start, end, midi, line, word })) } });
  obs.receive({ type: 'frame', clock: { playing: false, t: 2, tempo: 1, key: 0 }, trail: [], notes: [], events: [] });
  const y0 = firstBlockY(paint());
  obs.receive({ type: 'frame', clock: { playing: false, t: 2, tempo: 1, key: relayed.clock.key }, trail: [], notes: [], events: [] });
  const y4 = firstBlockY(paint());
  assert.ok(y4 < y0, `OBS 端升 Key 方塊要往上：${y0} → ${y4}`);
  obs.destroy();
});
