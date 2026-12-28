'use strict';
// 練唱 v2 共用模組：演出風格表、評分規則、引擎（面板端跳轉／結算、OBS 端接收）。
// 引擎本身在瀏覽器跑，這裡用最小的假 DOM／假畫布驅動它的邏輯，不測畫面。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const Fx = require('../public/js/practice/practice-fx');
const Scoring = require('../public/js/practice/practice-scoring');
const { FX_IDS: SERVER_FX_IDS } = require('../server/services/practice-overlay');

const { loadEngine, fakeRoot } = require('./helpers/practice-engine-harness');

// 兩句、每句兩個音；第二句在 30 秒之後
const guide = () => Scoring.prepareGuide({
  duration: 60, tuning: 0,
  lines: [
    { start: 1, end: 3, text: 'a b', words: [{ text: 'a', start: 1, end: 2 }, { text: 'b', start: 2, end: 3 }] },
    { start: 31, end: 33, text: 'c d', words: [{ text: 'c', start: 31, end: 32 }, { text: 'd', start: 32, end: 33 }] },
  ],
  notes: [
    { start: 1, end: 2, midi: 60, line: 0, word: 0 }, { start: 2, end: 3, midi: 62, line: 0, word: 1 },
    { start: 31, end: 32, midi: 64, line: 1, word: 0 }, { start: 32, end: 33, midi: 65, line: 1, word: 1 },
  ],
});
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

test('next-section navigation reads the current whole song, not a clipped A–B scoring guide', () => {
  const E = loadEngine(), e = E.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t: 1, playing: false, tempo: 1 }) });
  const note = (start, end, midi = 60, excluded = null) => ({ start, end, midi, line: 0, word: 0, excluded });
  const makeGuide = (notes, lines = []) => Scoring.prepareGuide({ duration: 40, tuning: 0, notes, lines });
  try {
    e.setGuide(makeGuide([note(1, 3), note(4.5, 5, 60, 'humming'), note(7.99, 10.3), note(21, 22)]));
    // Exercise the real button handler first: using the clipped scoring guide used to produce noNext.
    const app = fs.readFileSync(path.join(__dirname, '../public/js/app-practice.js'), 'utf8');
    const handler = app.slice(app.indexOf('  function onNextSection()'), app.indexOf('  function renderGuideState()'));
    const seeks = [], notices = [];
    const next = require('node:vm').runInNewContext(handler + '\nonNextSection', { engine: e, loopStart: null,
      playheadSeconds: () => 1, t: x => x, toast: x => notices.push(x), snapshot: { playing: false },
      feedback: { isLooping: () => !!e.getRange(), stopLoop: () => e.setRange(null) }, renderLoopControls() {},
      window: { AppShared: { seekPracticeTo(at, options) { seeks.push([at, options.resume]); return true; } } } });
    e.setRange({ start: .8, end: 2.8 }); next();
    assert.deepEqual(seeks, [[5.99, false]]); assert.deepEqual(notices, []); assert.equal(e.getRange(), null);
    e.setRange({ start: .8, end: 2.8 }); const scoringGuide = e.getGuide();
    assert.deepEqual(scoringGuide.notes.map(n => [n.start, n.end]), [[1, 2.8]]);
    assert.equal(e.nextSectionStart(1), 7.99); assert.equal(e.nextSectionStart(7.99), 21);
    assert.equal(e.nextSectionStart(21), null); assert.strictEqual(e.getGuide(), scoringGuide);
    assert.deepEqual(e.getRange(), { start: .8, end: 2.8 }, 'lookup alone must not reset a scoring pass');
    // A newly loaded song replaces the navigation source; lyric windows retain their one-second gap rule.
    e.setGuide(makeGuide([note(1, 2), note(5, 6)], [
      { start: 1, end: 3, text: 'A', words: [] }, { start: 4, end: 6, text: 'B', words: [] }]));
    e.setRange({ start: 1, end: 2 }); assert.equal(e.nextSectionStart(1), 4);
    assert.equal(e.nextSectionStart(1.5), null, 'the original >2.5-second lookahead stays strict');
    e.setGuide(null); assert.equal(e.nextSectionStart(0), null);
  } finally { e.destroy(); }
});

test('a confirmed local weak voice survives a stale noise floor without inventing a pitch', () => {
  for (const localClarity of [.98, .3, undefined]) {
    const E = loadEngine(); let t = .1;
    const e = E.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, playing: true, tempo: 1 }) });
    e.setGuide(guide()); e.setPlaying(true, 0);
    const feed = frame => {
      e.pitch(frame, { valid: true, t, audioTime: t, playing: true, generation: 1, key: 0, tempo: 1 });
      t += .01;
    };
    for (let i = 0; i < 100; i++) feed({ f0: 0, clarity: 0, rms: .03 });
    for (let i = 0; i < 25; i++) feed({ f0: hz(62), clarity: .98, localClarity, rms: .0013 });
    assert.equal(e._state.pitchSample.midi, localClarity === .98 ? 62 : 0,
      'weak recovery needs local waveform evidence; it must not snap to the reference C4');
    e.destroy();
  }
});

test('local aperiodic breath cannot inherit the preceding vowel in the full pitch path', () => {
  const { detector } = require('./helpers/practice-worklet-harness');
  const rate = 48000; let seed = 17;
  const audio = Float32Array.from({ length: Math.round(rate * .6) }, (_, i) => {
    const time = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const envelope = time < .25 ? 1 : time < .29 ? (.29 - time) / .04 : 0;
    return .06 * envelope * Math.sin(2 * Math.PI * 440 * time) + (seed / 2 ** 32 * 2 - 1) * .012;
  });
  const runner = detector(rate); runner.push(audio);
  const E = loadEngine(); let t = 1, witnessed = false;
  const e = E.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, playing: true, tempo: 1 }) });
  e.setGuide(guide()); e.setPlaying(true, t);
  for (const frame of runner.frames) {
    t = 1 + frame.time;
    e.pitch(frame, { valid: true, t, audioTime: frame.time, playing: true, generation: 1, key: 0, tempo: 1 });
    if (frame.time >= .291 && frame.time < .295) {
      assert.ok(frame.f0 > 0 && frame.clarity > .7 && frame.localClarity < .55,
        'the actual long-window YIN still carries the fading vowel into this breath');
      assert.equal(e._state.pitchSample.midi, 0);
      witnessed = true;
    }
  }
  assert.ok(witnessed); e.destroy();
});

test('an isolated uncertain center scores silence without discarding the next measured soft vowel', () => {
  const E = loadEngine(); let t = 1.1;
  const e = E.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, playing: true, tempo: 1 }) });
  e.setGuide(guide()); e.setPlaying(true, t);
  const feed = (clarity, localClarity) => {
    e.pitch({ f0: hz(62), rms: .02, clarity, localClarity },
      { valid: true, t, audioTime: t, playing: true, generation: 1, key: 0, tempo: 1 });
    t += .01;
  };
  for (let i = 0; i < 8; i++) feed(.98, .98);
  feed(.7, .4);
  assert.equal(e._state.pitchSample.midi, 0);
  feed(.65, .85);
  assert.equal(e._state.pitchSample.midi, 62, 'actual D4 must not be snapped to the reference C4');
  feed(.7, .4); feed(.7, .4);
  assert.equal(e._state.pitchSample.midi, 0); assert.equal(e._state.voice.on, false);
  feed(.65, .85);
  assert.equal(e._state.pitchSample.midi, 0, 'sustained uncertainty must require a fresh onset');
  e.destroy();
});

test('noise observations restart after a backwards seek rather than waiting for the old song time', () => {
  const E = loadEngine(); let t = 5;
  const e = E.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, playing: true, tempo: 1 }) });
  e.setGuide(guide()); e.setPlaying(true, t);
  const feed = () => {
    e.pitch({ f0: 0, clarity: 0, rms: .0004 }, { valid: true, t, audioTime: t, playing: true, generation: 1, key: 0, tempo: 1 });
    t += .01;
  };
  for (let i = 0; i < 100; i++) feed();
  assert.ok(e._state.voice.noiseCount >= 8);
  t = .1; e.seek(t);
  assert.equal(e._state.voice.noiseCount, 0);
  for (let i = 0; i < 20; i++) feed();
  assert.ok(e._state.voice.noiseCount > 0);
  assert.ok(e._state.voice.noiseAt < 1);
  e.destroy();
});
// 偵測器一格（10ms）；每 5 格同步一次，跟瀏覽器裡畫面更新／音訊執行緒推動的節奏相同
let frames = 0;
function sing(engine, t, midi, key) {
  engine.pitch({ f0: hz(midi), clarity: 0.95, rms: 0.05 }, { valid: true, t, key });
  if (++frames % 5 === 0) engine.syncFrame();
}

test('a two-frame confirmed voice onset is not gated a second time by median warmup', () => {
  const Engine = loadEngine();
  let t = .2;
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
    clock: () => ({ t, playing: true, tempo: 1 }), onSync() {} });
  engine.setGuide(guide()); engine.setPlaying(true, 0);
  const feed = () => engine.pitch({ f0: hz(60), clarity: .8, rms: .05 },
    { valid: true, t, audioTime: t, generation: 1, playing: true, key: 0, tempo: 1 });
  feed(); assert.equal(engine._state.pitchSample.midi, 0);
  t += .01; feed();
  assert.equal(engine._state.pitchSample.midi, 60, 'voicing already confirmed two consistent observations');
  engine.destroy();
});

test('two disagreeing observations cannot select an octave or leak an old pitch across a breath', () => {
  for (const breath of [false, true]) {
    const Engine = loadEngine();
    let t = .2;
    const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
      clock: () => ({ t, playing: true, tempo: 1 }), onSync() {} });
    engine.setGuide(guide()); engine.setPlaying(true, 0);
    const feed = midi => {
      engine.pitch({ f0: midi ? hz(midi) : 0, clarity: midi ? .95 : 0, rms: midi ? .05 : 0 },
        { valid: true, t, audioTime: t, generation: 1, playing: true, key: 0, tempo: 1 });
      t += .01;
    };
    if (breath) { for (let i = 0; i < 10; i++) feed(72); feed(0); feed(60); }
    else { feed(60); feed(72); }
    assert.equal(engine._state.pitchSample.midi, 0, 'an ambiguous pair is not evidence for the higher note');
    feed(60);
    assert.equal(engine._state.pitchSample.midi, 60);
    engine.destroy();
  }
});

test('fx presets inherit from their parent and the server knows every id', () => {
  assert.deepEqual(Fx.fxChain('grand'), ['normal', 'warm', 'grand']);
  assert.deepEqual(Fx.fxChain('nope'), ['normal']);
  const grand = Fx.resolveFx('grand');
  assert.equal(grand.pulse, true, 'grand inherits pulse from warm');
  assert.equal(grand.sheen, true);
  assert.equal(Fx.resolveFx('quiet').particles, 0);
  assert.deepEqual(SERVER_FX_IDS, Fx.FX_IDS, 'server validates the same style ids as the menu');
  for (const id of Fx.FX_IDS) assert.match(Fx.FX_PRESETS[id].label, /^practice\.fx\./);
});

test('scoring is gentle near the target, folds octaves on request and excludes overlaps and interjections', () => {
  assert.equal(Scoring.credit(0), 1);
  assert.equal(Scoring.credit(75), 1);
  assert.equal(Scoring.credit(220), 0);
  const mid = Scoring.credit(150);
  assert.ok(mid > 0 && mid < 1, 'between the thresholds the credit falls smoothly');
  assert.equal(Scoring.centsOff(72, 60, true), 0);
  assert.equal(Scoring.centsOff(72, 60, false), 1200);
  const g = Scoring.prepareGuide({
    duration: 10, lines: [
      { start: 0, end: 4, text: 'x', words: [{ text: 'x', start: 0, end: 4 }] },
      { start: 3, end: 6, text: 'y', words: [{ text: 'y', start: 3, end: 6 }] },
    ], notes: [{ start: 0, end: 2, midi: 60, line: 0, word: 0 }, { start: 3.2, end: 3.8, midi: 62, line: 1, word: 0 }],
  });
  assert.ok(g.exclusions.some((r) => r.reasons.includes('overlap')), 'two lines sung at once are not scored');
  assert.ok(g.notes.find((n) => n.start === 3.2).excluded, 'notes inside the overlap are excluded');
  assert.equal(Scoring.latencyEstimate([100, 110, 100, 105, 100, 102]), 100);
  assert.equal(Scoring.latencyEstimate([100, 300]), null, 'too few or scattered samples give no estimate');
});

test('panel engine treats a clock jump as a seek: skipped notes are not counted as silent', () => {
  const Engine = loadEngine();
  let t = 0;
  const sent = [];
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1, playing: true }), onSync: (m) => sent.push(m) });
  engine.setGuide(guide());
  assert.equal(sent[0].type, 'song');
  engine.setPlaying(true, 0);
  // 唱第一句（準）
  for (t = 0.9; t < 3.3; t += 0.01) sing(engine, t, t < 2 ? 60 : 62, 0);
  // 直接跳到 30 秒（中間 27 秒都沒唱）
  t = 30.5; engine.syncFrame();
  assert.ok(sent.some((m) => m.type === 'seek' && Math.abs(m.offset - 30.5) < 1e-6), 'the jump is announced to OBS as a seek');
  for (t = 30.5; t < 33.3; t += 0.01) sing(engine, t, t < 32 ? 64 : 65, 0);
  engine.finish('mic');
  const stats = engine.getStats();
  assert.equal(stats.unscorable, false, 'the skipped stretch does not make the take look silent');
  assert.equal(stats.ratings.length, 2);
  assert.ok(stats.result.score > 80, `both lines sung on pitch score high (got ${stats.result.score})`);
  const last = sent.filter((m) => m.type === 'frame').pop();
  assert.equal(last.score.result.score, stats.result.score, 'the final frame carries the result to OBS');
});

test('panel engine applies the current key: singing transposed up still matches the original notes', () => {
  const Engine = loadEngine();
  let t = 0;
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1, playing: true }), onSync: () => {} });
  engine.setGuide(guide());
  engine.setPlaying(true, 0);
  for (t = 0.9; t < 3.3; t += 0.01) sing(engine, t, (t < 2 ? 60 : 62) + 3, 3);
  t = 3.5; engine.syncFrame();
  assert.equal(engine.getStats().ratings[0].tag, 'PERFECT');
});

test('練唱來源收到新的暫停定位時，當句、下一句與唱字跟著畫布，原地停留不重做', () => {
  const E = loadEngine(), root = fakeRoot(), canvas = root.querySelector('[data-ps="canvas"]');
  canvas.clientWidth = 960; canvas.clientHeight = 320;
  const now = root.querySelector('[data-ps="lyricNow"]'), next = root.querySelector('[data-ps="lyricNext"]');
  let draw, writes = 0;
  globalThis.requestAnimationFrame = fn => { draw = fn; return 1; };
  const sung = [], sent = [];
  now.children = [0, 1].map(i => ({ classList: { toggle(name, on) {
    if (name === 'sung') { sung[i] = on; writes++; }
  } } }));
  const engine = E.createPracticeEngine({ role: 'source', root, onSync: m => sent.push(m) });
  const pause = t => { engine.receive({ type: 'frame', clock: { playing: false, t } }); draw(); };
  engine.receive({ type: 'song', song: guide() });
  pause(0);
  assert.equal(next.textContent, 'c d');
  pause(31.2);
  assert.equal(now.innerHTML, '<span>c</span><span>d</span>');
  assert.equal(next.textContent, '');
  assert.deepEqual(sung, [true, false]);
  pause(32.2);
  assert.deepEqual(sung, [true, true]);
  const atRest = writes;
  pause(32.2); draw();
  engine.receive({ type: 'frame' }); draw();
  pause(32); // 微小差距：維持原播放延遲，不以原始時碼強制定位
  assert.equal(engine.songTime(), 32.2);
  assert.equal(writes, atRest);
  pause(0);
  assert.equal(now.innerHTML, '<span>a</span><span>b</span>');
  assert.equal(next.textContent, 'c d');
  assert.deepEqual(sung, [false, false]);
  assert.deepEqual(sent, []);
  assert.equal(engine.getStats().scoreTarget, null);
  engine.destroy();
});


test('OBS engine only draws what it receives: style, song, frames, seek and clear', () => {
  const Engine = loadEngine();
  const root = fakeRoot();
  const engine = Engine.createPracticeEngine({ role: 'source', root });
  engine.receive({ type: 'style', style: { fx: 'grand', bg: false } });
  assert.ok(root.classList.contains('fx-warm') && root.classList.contains('fx-grand') && root.classList.contains('no-bg'));
  engine.receive({ type: 'song', song: { duration: 60, lines: guide().lines, notes: guide().notes.map(({ start, end, midi, line, word }) => ({ start, end, midi, line, word })) } });
  engine.receive({ type: 'frame', clock: { playing: true, t: 1.5, tempo: 1 }, trail: [{ t: 1.5, raw: 60, ribbon: 60, bar: 60, ok: true, near: true, v: 0.5 }],
    notes: [[0, [[1, 1.5]], 0.5, 0.5, 0.5]], user: { t: 1.5, midi: 60 }, score: { target: 90, unscorable: false, result: null }, events: [] });
  assert.deepEqual(engine.getGuide().notes[0].fills, [[1, 1.5]]);
  engine.receive({ type: 'seek', offset: 0.5 });
  assert.deepEqual(engine.getGuide().notes[0].fills, [], 'a seek clears what comes after it');
  engine.receive({ type: 'clear' });
  assert.equal(engine.getGuide(), null);
  // 面板專屬的操作在 OBS 端不做事
  engine.pitch({ f0: 440, clarity: 1, rms: 0.1 }, { valid: true, t: 1, key: 0 });
  engine.finish('mic');
  assert.equal(engine.getStats().result, null);
});

test('OBS 練唱交接到另一首有音高卻無詞的歌，不沿用前一首的當句與次句', () => {
  const Engine = loadEngine(), root = fakeRoot();
  const canvas = root.querySelector('[data-ps="canvas"]');
  canvas.clientWidth = 960; canvas.clientHeight = 320;
  const now = root.querySelector('[data-ps="lyricNow"]'), next = root.querySelector('[data-ps="lyricNext"]');
  Object.defineProperty(now, 'innerHTML', { set(html) { this.textContent = html.replace(/<\/?span>/g, ''); } });
  const lyrics = () => [now.textContent, next.textContent];
  let paint;
  globalThis.requestAnimationFrame = fn => { paint = fn; return 1; };
  const source = Engine.createPracticeEngine({ role: 'source', root });
  const song = data => source.receive({ type: 'song', song: { ...guide(), ...data } });
  song({ trackId: 'a', key: 'first' });
  paint();
  assert.deepEqual(lyrics(), ['ab', 'c d']);
  for (const partial of [{ trackId: 'a', key: 'second' }, { key: 'unknown' }, { trackId: 'b' },
    { trackId: 'b', key: 'not-ready', notes: [] }]) {
    song({ ...partial, lines: [] });
    paint();
    assert.deepEqual(lyrics(), ['ab', 'c d'], '同曲或缺少身分的更新不是清空指令');
  }
  song({ trackId: 'b', key: 'next', lines: [] });
  assert.deepEqual(lyrics(), ['', '']);
  source.receive({ type: 'lyrics', lines: [{ text: 'late', words: ['late'] }] });
  source.receive({ type: 'frame', clock: { playing: false, t: 2 }, notes: [[0, [[1, 2]], 1, 1, 1]] });
  paint();
  assert.deepEqual(lyrics(), ['', '']);
  assert.deepEqual(source.getGuide().notes[0].fills, [[1, 2]]);
  const lines = guide().lines;
  lines[0].words[0].text = 'new';
  song({ trackId: 'b', key: 'with-lyrics', lines });
  paint();
  assert.deepEqual(lyrics(), ['newb', 'c d']);
  source.destroy();
});

test('switching to a song without a practice track clears the previous score, ratings and result', () => {
  const Engine = loadEngine();
  let t = 0;
  const root = fakeRoot();
  const engine = Engine.createPracticeEngine({ role: 'panel', root, clock: () => ({ t, tempo: 1, playing: true }), onSync: () => {} });
  engine.setGuide(guide());
  engine.setPlaying(true, 0);
  for (t = 0.9; t < 3.3; t += 0.01) sing(engine, t, t < 2 ? 60 : 62, 0);
  t = 3.5; engine.syncFrame();
  engine.finish('mic');
  assert.ok(engine.getStats().ratings.length && engine.getStats().result);
  root.querySelector('[data-ps="lyricNow"]').textContent = 'old lyric';
  engine.setGuide(null);
  const stats = engine.getStats();
  assert.deepEqual(stats.ratings, []);
  assert.equal(stats.scoreTarget, null);
  assert.equal(stats.result, null);
  assert.equal(stats.tiers.PERFECT, 0);
  assert.equal(Object.values(stats.techCount).reduce((a, b) => a + b, 0), 0);
  assert.equal(root.querySelector('[data-ps="lyricNow"]').textContent, '', 'the old lyric line is gone');
});


// 同一段原曲在不同實際播放速度下，應有相同得分；使用真實的 10ms 音訊格。
function longTake({ tempo = () => 1, key = () => 0, pitch = () => 61.5, notes } = {}) {
  const Engine = loadEngine();
  let t = 0, audioTime = 0;
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
    clock: () => ({ t, tempo: tempo(t), playing: true }), getOptions: () => ({ allowOctave: false }), onSync() {} });
  engine.setGuide(Scoring.prepareGuide({ duration: 11, tuning: 0,
    lines: [{ start: 0, end: 10, text: 'song', words: [{ start: 0, end: 10, text: 'song' }] }],
    notes: notes || [{ start: 0, end: 10, midi: 60, line: 0, word: 0 }] }));
  engine.setPlaying(true, 0);
  let frame = 0;
  while (t < 10) {
    const speed = tempo(t), shift = key(t);
    engine.pitch({ f0: hz(pitch(t) + shift), clarity: .95, rms: .05 },
      { valid: true, playing: true, t, key: shift, tempo: speed, audioTime, generation: 1 });
    if (++frame % 5 === 0) engine.syncFrame();
    audioTime += .01; t += .01 * speed;
  }
  engine.finish('mic');
  return engine;
}

test('partial pitch credit stays equal from 0.5x to 1.5x, including mid-song tempo and key changes', () => {
  const scores = [.5, .75, 1, 1.25, 1.5].map((speed) => longTake({ tempo: () => speed }).getStats().result.score);
  assert.ok(scores.every((s) => s > 78 && s < 81), `lenient partial credit preserved: ${scores}`);
  assert.ok(Math.max(...scores) - Math.min(...scores) < .25, `tempo cannot inflate or deflate credit: ${scores}`);
  const changed = longTake({ tempo: (t) => t < 5 ? .5 : 1.5, key: (t) => t < 3 ? -5 : t < 7 ? 3 : 0 });
  assert.ok(Math.abs(changed.getStats().result.score - scores[2]) < .25);
  for (const shift of [-12, -5, 0, 3, 12]) assert.equal(longTake({ key: () => shift, pitch: () => 60 }).getStats().result.score, 100);
});

test('strict octave scoring follows sustained octave leaps and suppresses isolated octave glitches', () => {
  const notes = [60, 72, 60].map((midi, i) => ({ start: i * 3, end: (i + 1) * 3, midi, line: 0, word: 0 }));
  const leap = longTake({ notes, pitch: (t) => t < 3 ? 60 : t < 6 ? 72 : 60 });
  assert.equal(leap.getStats().result.score, 100, 'a real leap must not be permanently folded to the old note');
  const glitch = longTake({ pitch: (t) => Math.round(t * 100) % 40 === 20 ? 72 : 60 });
  assert.equal(glitch.getStats().result.score, 100, 'three-frame median still removes isolated detector errors');
});

for (const clockFirst of [false, true]) {
  test(`backward seek only replaces the resung trace (${clockFirst ? 'clock' : 'pitch'} first)`, () => {
    const { sanitizeTake } = require('../server/services/practice-history');
    const Engine = loadEngine();
    let t = 0, audioTime = 0;
    const e = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1 }), onSync() {} });
    e.setGuide(Scoring.prepareGuide({ duration: 11, tuning: 0,
      lines: [{ start: .3, end: 10, text: 'song', words: [{ start: .3, end: 10, text: 'song' }] }],
      notes: [{ start: .3, end: 10, midi: 60, line: 0, word: 0 }] }));
    e.setPlaying(true, 0);
    function send(position, generation, note = 60) {
      audioTime += .01;
      e.pitch({ f0: hz(note), clarity: .99, rms: .1 },
        { valid: true, t: position, audioTime, generation, playing: true, key: 0, tempo: 1 });
    }
    for (let i = 0; i < 400; i++) { t = i / 100; send(t, 1); if (i % 5 === 0) e.syncFrame(); }
    const prefix = e._state.pitchTrace.filter(p => p.t < .055);
    assert.ok(prefix.some(p => p.midi));
    t = .124;
    if (clockFirst) e.syncFrame();
    send(.055, 2, 64); // the microphone maps to a time earlier than the display clock
    e.syncFrame();
    for (let i = 1; i < 995; i++) {
      const position = .055 + i / 100;
      t = position + .069;
      send(position, 2, i < 20 ? 64 : 60);
      if (i % 5 === 0) e.syncFrame();
      if (i === 10) {
        const before = e._state.pitchTrace.slice();
        send(.01, 2); send(3.1, 1);
        assert.deepEqual(e._state.pitchTrace, before, 'ignore late frames, not another seek');
      }
    }
    e.finish('mic', { end: 11 });
    const take = e.getTake();
    const saved = sanitizeTake({ ...take, clientTakeId: 'retry', trackId: 'song', guideId: 'guide', duration: 11,
      completed: true, valid: true });
    assert.equal(saved.scope.type, 'partial');
    assert.deepEqual(take.pitchTrace.filter(p => p.t < .055), prefix);
    const overlap = take.pitchTrace.filter(p => p.t >= .055 && p.t < .124 && p.midi);
    assert.ok(overlap.length && overlap.every(p => Math.abs(p.midi - 64) < .01));
    e.destroy();
  });
}

test('duplicate, stale, paused and missing detector frames cannot earn extra singing time', () => {
  const engine = longTake();
  engine.restart(); engine.setPlaying(true, 0);
  const send = (t, audioTime = t, generation = 1, playing = true, f0 = hz(60)) => engine.pitch(
    { f0, clarity: .95, rms: .05 }, { valid: true, t, audioTime, generation, playing, tempo: 1, key: 0 });
  send(.2); send(.21); send(.22);
  const note = engine.getGuide().notes[0];
  const before = note.hit;
  for (let i = 0; i < 100; i++) { send(.22); send(.21); }
  assert.equal(note.hit, before, 'no repeated credit for old frames');
  send(5); send(5.01);
  assert.ok(note.hit - before <= .021, 'a gap cannot be filled with unobserved singing');
  const afterGap = note.hit;
  send(5.02, 5.02, 1, false); send(5.03); // first resumed frame establishes a new interval
  assert.equal(note.hit, afterGap);
  send(5.04); send(5.05, 5.05, 2);
  const newGeneration = note.hit;
  send(5.06, 5.06, 1);
  assert.equal(note.hit, newGeneration, 'an old generation cannot overwrite the new one');
  send(5.07, 5.07, 2, true, 0); send(5.08, 5.08, 2, true, 0);
  assert.equal(note.hit, newGeneration, 'silent frames never earn credit');
  engine.setPlaying(false, 5.08); engine.setPlaying(true, 5.08);
  const beforeResume = note.hit;
  send(5.09, 6, 2); assert.equal(note.hit, beforeResume, 'pause resets the integration interval');
  assert.ok(note.seen <= 10 - note.grace, 'credit is bounded by scorable note time');
});

// 使用者回報：自己唱時常被判定「聲音太小」。收音小的麥克風人聲約 −50 dBFS（rms 0.003），
// 以前門檻起點 0.009、被伴奏漏音墊高後可到 0.018，清楚的歌聲也判成沒唱。
function takeAt({ voiceRms, bleedRms = 0 }) {
  const Engine = loadEngine();
  let t = 0;
  const hints = [];
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1, playing: true }),
    onSync: () => {}, onHint: (kind) => hints.push(kind) });
  engine.setGuide(guide());
  engine.setPlaying(true, 0);
  const frame = (f0, clarity, rms) => { engine.pitch({ f0, clarity, rms }, { valid: true, t, key: 0 }); if (++frames % 5 === 0) engine.syncFrame(); };
  // 前奏：只有伴奏漏進麥克風（複音、清晰度低）
  for (t = 0; t < 0.6; t += 0.01) frame(bleedRms ? 180 : 0, 0.3, bleedRms);
  // 第一句：歌聲（清楚）＋同樣的伴奏漏音
  const mix = Math.hypot(voiceRms, bleedRms);   // 歌聲和漏音疊在一起的實際音量
  for (t = 0.9; t < 3.3; t += 0.01) frame(t < 1 || t > 3 ? 0 : hz(t < 2 ? 60 : 62), t < 1 || t > 3 ? 0.3 : 0.93, t < 1 || t > 3 ? bleedRms : mix);
  t = 30.5; engine.syncFrame();
  for (t = 30.5; t < 33.3; t += 0.01) frame(t < 31 || t > 33 ? 0 : hz(t < 32 ? 64 : 65), t < 31 || t > 33 ? 0.3 : 0.93, t < 31 || t > 33 ? bleedRms : mix);
  engine.finish('mic');
  return { stats: engine.getStats(), hints, gate: engine.voiceGate() };
}

test('a quiet but clear voice (about -50 dBFS) still scores, with or without accompaniment bleed', () => {
  const quiet = takeAt({ voiceRms: 0.003 });
  assert.equal(quiet.stats.unscorable, false);
  assert.ok(quiet.stats.result.score > 80, `quiet clean take scores high (got ${quiet.stats.result.score})`);
  // 沒戴耳機：伴奏漏音跟歌聲一樣大，噪音底不能因此被墊到蓋過歌聲
  const bleed = takeAt({ voiceRms: 0.004, bleedRms: 0.004 });
  assert.ok(bleed.stats.result.score > 80, `voice at the bleed level still scores (got ${bleed.stats.result.score})`);
  assert.ok(bleed.gate <= 0.0073, `gate stays capped (got ${bleed.gate})`);
  assert.deepEqual(quiet.hints, [], 'no "mic too quiet" hint when the voice registers');
});

test('missing reference phrases cannot teach sustained or rapidly changing singing as background noise', (testContext) => {
  const detected = [];
  // Frames arrive synchronously in this fixture. Advance the engine's OBS wall
  // clock with the simulated song, not with the CPU time spent running the loop.
  let wallMs = 0;
  testContext.mock.method(performance, 'now', () => wallMs);
  for (const includeFirstPhrase of [true, false]) for (const clarity of [.8, .95]) for (const rapid of [false, true]) {
    const Engine = loadEngine();
    const wallStart = detected.length * 6000;
    wallMs = wallStart;
    let t = 0, voiced = 0, frames = 0, seeks = 0;
    const notes = [{ start: 3, end: 5, midi: 60, line: -1, word: -1 }];
    if (includeFirstPhrase) notes.unshift({ start: 0, end: 3, midi: 60, line: -1, word: -1 });
    const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
      clock: () => ({ t, playing: true, tempo: 1 }), onSync(message) {
        if (message.type === 'frame') frames++;
        if (message.type === 'seek') seeks++;
      } });
    try {
      engine.setGuide(Scoring.prepareGuide({ duration: 5, lines: [], notes }));
      engine.setPlaying(true, 0);
      frames = 0; seeks = 0;
      for (let i = 0; i < 500; i++) {
        t = i * .01;
        wallMs = wallStart + i * 10;
        const midi = t < 3 && rapid ? 60 + 12 * (Math.floor(i / 10) % 2) : 60;
        engine.pitch({ f0: hz(midi), clarity, rms: t < 3 ? .008 : .003 },
          { valid: true, t, audioTime: t, playing: true, tempo: 1, key: 0, generation: 1 });
        if (t >= 3.2 && engine._state.pitchSample.midi) voiced++;
      }
      assert.ok(frames > 80, 'the fixture exercises periodic OBS synchronization');
      assert.equal(seeks, 0, 'steady playback must not be mistaken for a seek');
      detected.push(voiced);
    } finally { engine.destroy(); }
  }
  assert.ok(detected.every(count => count >= 175), `same later phrase must survive either reference: ${detected}`);
});

test('clear pitch that never clears the gate raises a single "mic too quiet" hint', () => {
  const tooQuiet = takeAt({ voiceRms: 0.0004 });
  assert.deepEqual(tooQuiet.hints, ['quiet']);
});

test('a lower gate still ignores room noise and accompaniment bleed when nobody sings', () => {
  const Engine = loadEngine();
  let t = 0;
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1, playing: true }), onSync: () => {} });
  engine.setGuide(guide());
  engine.setPlaying(true, 0);
  // 只有噪音與伴奏：有時抓得到音高，但清晰度低（複音）
  for (t = 0; t < 3.3; t += 0.01) { engine.pitch({ f0: 180 + (t * 37 % 40), clarity: 0.5 + (t * 13 % 0.2), rms: 0.004 }, { valid: true, t, key: 0 }); if (++frames % 5 === 0) engine.syncFrame(); }
  engine.finish('mic');
  const stats = engine.getStats();
  assert.ok(stats.unscorable || stats.result.score < 10, `noise alone must not score (got ${stats.result && stats.result.score})`);
});

test('paused panel reconnect sends visible fills first, then resumes the rest without changing the take', () => {
  for (const count of [12, 64, 65, 96, 160]) {
    const sent = [];
    let t = 0;
    const e = loadEngine().createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1 }), onSync: m => sent.push(m) });
    try {
      e.setGuide(Scoring.prepareGuide({ duration: count / 4 + 1, lines: [{ start: 0, end: count / 4, text: 'test' }],
        notes: Array.from({ length: count }, (_, i) => ({ start: i / 4, end: (i + 1) / 4, midi: 69, line: 0, word: 0 })) }));
      e.setPlaying(true, 0);
      for (let i = 0; i < count * 25; i++) {
        t = i / 100;
        e.pitch({ f0: 440, clarity: 1, rms: .05 }, { valid: true, playing: true, t, key: 0 });
        if (i % 5 === 0) e.syncFrame();
      }
      e.setPlaying(false, t);
      const score = e.getStats().scoreTarget;
      const sung = e.getGuide().notes.filter(n => n.fills.length);
      assert.equal(sung.length, count);
      const ids = m => m.notes.map(row => row[0]);
      for (let reconnect = 0; reconnect < 2; reconnect++) {
        sent.length = 0; e.announce();
        assert.deepEqual(sent.map(m => m.type), ['song', 'frame']);
        const frame = sent[1];
        assert.equal(frame.clock.playing, false);
        assert.equal(frame.score.target, score);
        assert.equal(frame.notes.length, Math.min(count, 64));
        for (const n of sung.filter(n => n.end > t - Scoring.RULE.window * Scoring.RULE.playhead)) {
          assert.deepEqual(frame.notes.find(row => row[0] === n.i)?.[1], n.fills, 'visible fill ' + n.i);
        }
      }
      e.setPlaying(true, t); e.syncFrame(); e.syncFrame();
      const frames = sent.filter(m => m.type === 'frame');
      assert.ok(frames.every(m => m.notes.length <= 64));
      assert.deepEqual(frames.flatMap(ids).sort((a, b) => a - b), sung.map(n => n.i));
      assert.equal(e.getStats().scoreTarget, score);
      e.setPlaying(false, t);
      if (count < 65) continue;
      sent.length = 0; e.announce();
      if (count === 160) {
        const delivered = new Set(ids(sent.at(-1)).filter(i => i < 60));
        sent.length = 0; t = 15; e.seek(t);
        for (const i of ids(sent.at(-1))) delivered.add(i);
        assert.deepEqual([...delivered].sort((a, b) => a - b), sung.slice(0, 60).map(n => n.i), 'keep only fills before the seek');
      } else {
        sent.length = 0;
        if (count === 65) { e.setGuide(null); e.setGuide(guide()); }
        else e.startNewPass();
        e.syncFrame();
        assert.ok(sent.filter(m => m.type === 'frame').every(m => !m.notes.length), 'no old replay after a reset');
      }
    } finally { e.destroy(); }
  }
});

test('OBS follow clock never moves backwards when frames arrive late', () => {
  const clock = loadEngine().createFollowClock(0.08);
  const frames = [];
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 面板每 50ms 送一次，到達延遲 0–30ms，每秒一次 120ms 卡頓
  for (let i = 0; i < 200; i++) frames.push({ arrive: i * 0.05 + random() * 0.03 + (i % 20 === 19 ? 0.12 : 0), t: 10 + i * 0.05 });
  frames.sort((a, b) => a.arrive - b.arrive);
  clock.sync({ playing: true, t: 10, tempo: 1 }, 0);
  let previous = clock.read(0), next = 0, sent = 0;
  for (let now = 1 / 30; now < 10; now += 1 / 30) { // OBS 30fps
    while (next < frames.length && frames[next].arrive <= now) {
      clock.sync({ playing: true, t: frames[next].t, tempo: 1 }, frames[next].arrive); next++; sent++;
    }
    const value = clock.read(now);
    assert.ok(value >= previous, `time went back at ${now}: ${previous} -> ${value}`);
    previous = value;
  }
  assert.ok(sent > 100);
  assert.ok(Math.abs(previous - (10 + 10 - 0.08)) < 0.06, `stays on the panel clock: ${previous}`);
});

test('OBS follow clock holds on pause, resumes without a jump and follows seeks', () => {
  const clock = loadEngine().createFollowClock(0.08);
  clock.sync({ playing: true, t: 20, tempo: 1 }, 0);
  clock.read(0);
  for (let now = 0.1; now <= 1; now += 0.1) { clock.sync({ playing: true, t: 20 + now, tempo: 1 }, now); clock.read(now); }
  const before = clock.read(1);
  clock.sync({ playing: false, t: 21, tempo: 1 }, 1.01);
  assert.equal(clock.read(1.02), before, 'pause must not jump forward by the render delay');
  clock.sync({ playing: true, t: 21, tempo: 1 }, 2);
  const resumed = clock.read(2.02);
  assert.ok(resumed >= before && resumed - before < 0.05, `resume: ${before} -> ${resumed}`);
  clock.sync({ playing: true, t: 50, tempo: 1 }, 2.05);
  assert.ok(clock.read(2.06) > 49.9, 'large jumps snap');
  clock.reset();
  clock.sync({ playing: true, t: 49.9, tempo: 1 }, 2.07);
  assert.ok(clock.read(2.08) < 49.9, 'seek back snaps even when the jump is small');
});

test('settings lists the practice overlay browser source', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-practice.js'), 'utf8');
  assert.match(html, /id="practice-url-general"/);
  assert.match(html, /id="copy-practice-url-general"/);
  assert.match(app, /\$\('practice-url-general'\)/);
  assert.match(app, /\$\('copy-practice-url-general'\)/);
});

test('practice overlay sends just the result summary; local feedback keeps the full immutable take', () => {
  const { sanitizeFrame } = require('../server/services/practice-overlay');
  for (const source of ['mic', 'demo', 'silence']) {
    let t = 0, saved;
    const sent = [];
    const e = loadEngine().createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, tempo: 1 }),
      onFinish: take => { saved = take; }, onSync: m => sent.push(m) });
    try {
      e.setGuide(guide()); e.setPlaying(true, 0);
      for (let i = 0; i < 3400; i++) {
        t = i / 100;
        const midi = t < 2 ? 60 : t < 31 ? 62 : t < 32 ? 64 : 65;
        e.pitch({ f0: source === 'silence' ? 0 : hz(midi), clarity: 1, rms: .04 }, { valid: true, t, key: 0 });
        if (i % 5 === 0) e.syncFrame();
      }
      assert.equal(sent.at(-1).score.result, null);
      sent.length = 0; e.finish(source === 'demo' ? 'demo' : 'mic'); e.setKey(2); e.announce();
      assert.equal(saved, e.getTake()); assert.equal(saved, e.getStats().result);
      assert.ok(Object.isFrozen(saved) && saved.pitchTrace.length && saved.lineFeedback.length);
      assert.equal(saved.score == null, source === 'silence');
      const frames = sent.filter(m => m.type === 'frame');
      assert.equal(frames.length, 3);
      for (const frame of frames) {
        const result = frame.score.result;
        assert.deepEqual(Object.keys(result).sort(), ['at', 'excluded', 'lines', 'maxCombo', 'score', 'seconds', 'source', 'tech', 'tiers']);
        const old = { ...frame, score: { ...frame.score, result: saved } };
        assert.deepEqual(sanitizeFrame(frame).score, sanitizeFrame(old).score);
      }
    } finally { e.destroy(); }
  }
});

test('offline guide → Signalsmith playback → mic worklet → clock → strict/folded score → OBS result', async () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const { spawnSync } = require('node:child_process');
  const { detector, signal } = require('./helpers/practice-worklet-harness');
  const { loadSignalsmith, preparePlayback } = require('./helpers/playback-worklet-harness');
  const { Timeline } = require('../public/js/practice-clock');
  const python = process.env.ELITESAND_TEST_PYTHON || process.env.ELITESAND_AI_PYTHON
    || process.env.CODEX_PRIMARY_RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const notes = [60, 72, 84, 72, 60], each = .6, lead = .2, duration = notes.length * each + lead * 2;
  const result = spawnSync(python, ['-c', `
import json, numpy as np
from ai.pitch_guide_worker import make_guide, SAMPLE_RATE
notes = [60, 72, 84, 72, 60]
def tone(note):
    t = np.arange(round(.6 * SAMPLE_RATE)) / SAMPLE_RATE
    return (.18 * np.sin(2 * np.pi * 440 * 2 ** ((note - 69) / 12) * t)).astype(np.float32)
audio = np.concatenate([np.zeros(3200), *[tone(n) for n in notes], np.zeros(3200)])
print(json.dumps(make_guide(audio, 'yin', progress=False)))
`], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const extracted = JSON.parse(result.stdout);
  assert.deepEqual(extracted.notes.map((n) => n.midi), notes, 'offline extraction must preserve the actual high reference notes');
  const Engine = loadEngine();
  const cases = [{ tempo: .5, key: -3 }, { tempo: 1, key: 0 }, { tempo: 1.5, key: 3 },
    { tempo: 1, key: 0, octave: -12 }, { tempo: 1, key: 0, octave: -12, allowOctave: true },
    { tempo: 1.5, key: 0, latency: .1 }];
  const scores = [];
  for (const setup of cases) {
    const { tempo, key, octave = 0, allowOctave = false, latency = 0 } = setup;
    const rate = 48000, sent = [];
    let t = 0;
    const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
      getOptions: () => ({ allowOctave }), clock: () => ({ t, playing: true, tempo }), onSync: (m) => sent.push(m) });
    engine.setGuide(Scoring.prepareGuide(extracted)); engine.setPlaying(true, 0);
    const source = signal(rate, duration, (at) => {
      const i = Math.floor((at - lead) / each);
      return i >= 0 && i < notes.length ? hz(notes[i] + octave) : 0;
    });
    const timeline = new Timeline({ duration, maxExtrapolationSeconds: 10, calibrationMs: latency * 1000 });
    let Processor;
    const scope = vm.createContext({ sampleRate: rate, currentFrame: 0,
      AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => {
        if (m.type === 'position') timeline.record({ audioTime: m.contextTime, sourceTime: m.position / rate,
          playing: m.playing, tempo: m.tempo, key: m.pitchSemitones, generation: m.generation });
      } }; } }, registerProcessor: (_, cls) => { Processor = cls; } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/vendor/soundtouch-worklet.js'), 'utf8'), scope);
    loadSignalsmith(scope);
    const playback = new Processor();
    assert.equal(await preparePlayback(playback), 'signalsmith');
    playback.port.onmessage({ data: { type: 'load', left: source, right: source, sampleRate: rate, pitchSemitones: key, tempo } });
    playback.port.onmessage({ data: { type: 'play', position: 0 } });
    const mic = detector(rate);
    // Render actual pitch/tempo DSP, not a substituted frequency formula.
    const rendered = new Float32Array(Math.ceil((duration / tempo + .3) * rate / 128) * 128);
    for (let at = 0; at < rendered.length; at += 128) {
      scope.currentFrame = at;
      const left = new Float32Array(128), right = new Float32Array(128);
      playback.process([], [[left, right]]); rendered.set(left, at);
    }
    const delay = Math.round(latency * rate), delayed = new Float32Array(rendered.length + delay);
    delayed.set(rendered, delay); mic.push(delayed);
    for (const frame of mic.frames) {
      const mapped = timeline.map(frame.time); t = mapped.sourceTime;
      engine.pitch(frame, { ...mapped, t }); engine.syncFrame();
    }
    engine.finish('mic');
    const stats = engine.getStats(), score = stats.result.score;
    scores.push({ ...setup, score });
    assert.equal(stats.unscorable, false);
    if (octave && !allowOctave) assert.ok(score < 5, JSON.stringify({ setup, score }));
    else assert.ok(score >= 95, JSON.stringify({ setup, score }));
    const final = sent.filter((m) => m.type === 'frame').at(-1);
    assert.equal(final.score.result.score, score);
    const obs = Engine.createPracticeEngine({ role: 'source', root: fakeRoot() });
    for (const message of sent) obs.receive(message);
    assert.equal(obs.getStats().result.score, score, 'OBS receives the exact panel result');
  }
  console.log('Acoustic integration scores:', JSON.stringify(scores));
});

test('real acoustic rests create no score target, while omitting a required phrase still loses credit', () => {
  const { spawnSync } = require('node:child_process');
  const { detector, signal } = require('./helpers/practice-worklet-harness');
  const python = process.env.ELITESAND_TEST_PYTHON || process.env.ELITESAND_AI_PYTHON
    || process.env.CODEX_PRIMARY_RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const result = spawnSync(python, ['-c', `
import json, numpy as np
from ai.pitch_guide_worker import make_guide, SAMPLE_RATE
t = np.arange(24000) / SAMPLE_RATE
tone = (.18 * np.sin(2 * np.pi * 440 * t)).astype(np.float32)
audio = np.concatenate([np.zeros(3200), tone, np.zeros(12800), tone, np.zeros(3200)])
lyrics = [{"time": 0, "duration": 4200, "text": "one phrase"}]
print(json.dumps(make_guide(audio, 'yin', lyrics, progress=False)))
`], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const guide = JSON.parse(result.stdout);
  assert.equal(guide.notes.length, 2, 'the same note on both sides of a breath remains two separate targets');
  const prepared = Scoring.prepareGuide(guide);
  assert.equal(Scoring.activeNote(prepared.notes, 2.1), null, 'a real breath has no grey note and no required score time');
  const Engine = loadEngine(), scores = [];
  for (const omitSecond of [false, true]) {
    let time = 0; const packets = [];
    const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
      getOptions: () => ({ allowOctave: false }), clock: () => ({ t: time, playing: true, tempo: 1 }),
      onSync: (message) => packets.push(message) });
    engine.setGuide(Scoring.prepareGuide(guide)); engine.setPlaying(true, 0);
    const mic = detector(48000);
    mic.push(signal(48000, 4.4, (t) => (t >= .2 && t < 1.7) || (!omitSecond && t >= 2.5 && t < 4) ? 440 : 0));
    for (const frame of mic.frames) {
      if (frame.time < 0) continue;
      time = frame.time;
      engine.pitch(frame, { valid: true, t: time, audioTime: time, generation: 0, key: 0, tempo: 1 });
      engine.syncFrame();
    }
    engine.finish('mic'); engine.syncFrame();
    const stats = engine.getStats(); scores.push(stats.result.score);
    assert.ok(Number.isFinite(stats.result.score));
    assert.equal(stats.unscorable, false);
    assert.equal(packets.filter((m) => m.score?.result).at(-1).score.result.score, stats.result.score);
    engine.destroy();
  }
  assert.ok(scores[0] >= 95, `Correct singing with a real breath: ${scores[0]}`);
  assert.ok(scores[1] <= 60, `An omitted phrase must still lose credit: ${scores[1]}`);
});

test('strict mode targets the original pitch and punishes a semitone; relaxed is unchanged', () => {
  const { PROFILES, credit, noteScore, targetOf, profileOf } = Scoring;
  assert.equal(profileOf('anything'), PROFILES.relaxed);
  assert.equal(credit(75), 1);
  assert.ok(credit(75, PROFILES.strict) < 0.3);
  assert.equal(credit(100, PROFILES.strict), 0);
  assert.equal(credit(20, PROFILES.strict), 1);
  const note = { start: 0, end: 1, midi: 60, raw: 60.4, grace: 0.1, hit: 0.5 };
  assert.equal(targetOf(note), 60, 'relaxed compares with the nearest semitone');
  assert.equal(targetOf(note, PROFILES.strict), 60.4, 'strict compares with the original vocal');
  assert.equal(targetOf({ ...note, raw: undefined }, PROFILES.strict), 60, 'older guides fall back');
  assert.ok(noteScore(note, PROFILES.strict) < noteScore(note), 'strict needs more of the note');
});

test('a take records its scoring mode and diagnostics stay local until asked for', () => {
  const Engine = loadEngine();
  let t = 0;
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, playing: true, tempo: 1 }),
    getOptions: () => ({ allowOctave: true, scoreMode: 'strict' }), onSync: () => {} });
  engine.setGuide(Scoring.prepareGuide({ duration: 8, lines: [{ start: 0, end: 7, text: 'x' }], notes: [{ start: 0, end: 7, midi: 69, raw: 69, line: 0, word: 0 }] }));
  engine.setPlaying(true, 0);
  assert.equal(engine.diagnosticSnapshot(), null);
  for (let i = 0; i < 700; i++) {
    t = i / 100;
    engine.pitch({ time: t, f0: 440, clarity: 0.99, rms: 0.1, localClarity: 0.99 }, { valid: true, t, audioTime: t, playing: true, tempo: 1, key: 0, generation: 1 });
  }
  const take = engine.finish('mic', { end: 7 });
  assert.equal(take.scoreMode, 'strict');
  const data = engine.diagnosticSnapshot();
  assert.equal(data.scoreMode, 'strict');
  assert.ok(data.rows.length > 0 && data.rows.length <= 300);
  assert.equal(data.rows[0].length, 8);
  assert.equal(data.rows[0][7], 69);
  assert.deepEqual(Object.keys(data).filter((k) => /title|track|lyric|audio/i.test(k)), []);
});

test('lyric display text follows the setting without touching timing, and OBS gets only the text', () => {
  const guide = { lines: [{ start: 1, end: 2, text: '后来', words: [{ text: '后', start: 1, end: 1.5 }, { text: '来', start: 1.5, end: 2 }] }] };
  const toTraditional = (text) => text.replace('后', '後').replace('来', '來');
  assert.equal(Scoring.applyLyricText(guide, toTraditional), true);
  assert.equal(guide.lines[0].text, '後來');
  assert.equal(guide.lines[0].words[1].text, '來');
  assert.equal(guide.lines[0].words[0].start, 1);
  assert.equal(Scoring.applyLyricText(guide, toTraditional), false, 'nothing changes the second time');
  assert.equal(Scoring.applyLyricText(guide, (text) => text), true, 'turning it off restores the original');
  assert.equal(guide.lines[0].text, '后来');

  const Engine = loadEngine();
  const sent = [];
  const panel = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), onSync: (m) => sent.push(m) });
  panel.setGuide(Scoring.prepareGuide({ duration: 8, lines: guide.lines, notes: [{ start: 1, end: 2, midi: 69, line: 0, word: 0 }] }));
  Scoring.applyLyricText(panel.getGuide(), toTraditional);
  sent.length = 0;
  panel.refreshLyrics();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'lyrics');
  assert.equal(sent[0].lines[0].text, '後來');
  assert.equal(sent[0].lines[0].words[0], '後');

  const obs = Engine.createPracticeEngine({ role: 'source', root: fakeRoot() });
  obs.receive({ type: 'song', song: { duration: 8, lines: [{ start: 1, end: 2, text: '后来', words: [{ text: '后', start: 1, end: 2 }] }], notes: [{ start: 1, end: 2, midi: 69, line: 0, word: 0 }] } });
  obs.receive({ type: 'lyrics', lines: [{ text: '後來', words: ['後'] }] });
  assert.equal(obs.getGuide().lines[0].text, '後來');
  assert.equal(obs.getGuide().lines[0].words[0].text, '後');
});

test('voice without a lyric is drawn but never scored', () => {
  const guide = Scoring.prepareGuide({ duration: 10, lines: [{ start: 4, end: 8, text: 'x' }], notes: [
    { start: 1, end: 3, midi: 60, line: 0, word: 0, excluded: 'no-lyric' }, { start: 4, end: 8, midi: 62, line: 0, word: 0 }] });
  assert.equal(guide.notes[0].excluded, 'no-lyric');
  assert.equal(guide.notes[1].excluded, null);
  const Engine = loadEngine();
  let t = 0;
  const engine = Engine.createPracticeEngine({ role: 'panel', root: fakeRoot(), clock: () => ({ t, playing: true, tempo: 1 }), getOptions: () => ({ allowOctave: false }), onSync: () => {} });
  engine.setGuide(guide); engine.setPlaying(true, 0);
  for (let i = 0; i < 800; i++) {
    t = i / 100;
    const f0 = 440 * 2 ** ((62 - 69) / 12);
    if (t < 4) engine.pitch({ time: t, f0: 0, clarity: 0, rms: 0.00005, localClarity: 0 }, { valid: true, t, audioTime: t, playing: true, tempo: 1, key: 0, generation: 1 });
    else engine.pitch({ time: t, f0, clarity: 0.99, rms: 0.1, localClarity: 0.99 }, { valid: true, t, audioTime: t, playing: true, tempo: 1, key: 0, generation: 1 });
  }
  const take = engine.finish('mic', { end: 8 });
  assert.ok(take.score > 90, 'silence during a hum costs nothing: ' + take.score);
  assert.ok(Math.abs(take.seconds - 3.85) < 0.2, 'only the lyric counts: ' + take.seconds);
});

function calibratedTake({ start=.6201458333, first=.581083333, end=8, last=0, jump=null, playbackAlready=false, pendingFrame=false, pause=false, explicit=false }={}) {
  const history = require('../server/services/practice-history');
  const E = loadEngine();
  let t = start;
  const onSync = playbackAlready ? () => {} : undefined;
  const engine = E.createPracticeEngine({ role:'panel', root:fakeRoot(), clock:()=>({ t, playing:true, tempo:1 }), onSync });
  const notes = [[1,1.74],[2.8,5.84],[6.5,7.02]].map(([a,b],line)=>({start:a,end:b,midi:60,line,word:0}));
  const lines = notes.map(n=>({start:n.start,end:n.end,words:[],text:'test'}));
  engine.setGuide(Scoring.prepareGuide({ duration:8, tuning:0, guideId:'guide', lines, notes }));
  if (explicit) engine.seek(start);
  if (playbackAlready) {
    engine.setPlaying(true, start);
    if (pause) engine.setPlaying(false, start);
    engine.setRange(null);
    engine.startNewPass();
    if (pendingFrame) { engine.setKey(1); engine.setKey(0); }
  }
  const pitch = (at, gen) => {
    t = at;
    engine.pitch({ f0:hz(60), rms:.1, clarity:.99 }, {valid:true,t:at,audioTime:at+gen*10,key:0,tempo:1,playing:true,generation:gen});
  };
  engine.setPlaying(!pause,start,playbackAlready);
  if (pause) engine.setPlaying(true,start);
  if (jump != null) {
    pitch(start + .04, 1);
    t = jump;
    engine.seek(jump);
  }
  const begin = jump == null ? first : jump + .002;
  for (let i=0;begin+i*.01<(last||end)-.12;i++) pitch(begin+i*.01,jump == null?1:2);
  if (last) pitch(last,jump == null?1:2);
  t=end; engine.setPlaying(false,end);
  const take=engine.finish('mic',{end});
  assert.strictEqual(take, engine.finish('mic',{end}));
  const trace = engine._state.pitchTrace;
  const raw = { ...take, trackId:'song', clientTakeId:'trial', duration:8, valid:true, completed:true };
  engine.destroy();
  return { take, trace, raw, validate: () => history.sanitizeTake(raw) };
}

test('late microphone: compensated trace starts inside the pass and a valid result survives history validation', () => {
  const {take, trace, validate} = calibratedTake();
  assert.ok(trace[0].t < take.scope.start);
  assert.equal(take.scope.type,'partial');
  assert.equal(take.score,100);
  assert.deepEqual(take.pitchTrace, trace.filter(p=>p.t>=take.scope.start));
  assert.equal(validate().comparable,false);
});

test('trace submission respects both exact and millisecond-rounded history bounds', () => {
  for (const cfg of [{start:.62075,first:.62081},{start:0,first:.012,end:7.3312,last:7.3311}]) {
    const {take,trace,validate} = calibratedTake(cfg);
    const a = Math.max(take.scope.start, Math.round(take.scope.start*1000)/1000);
    const b = Math.min(take.scope.end, Math.round(take.scope.end*1000)/1000);
    const expected = trace.filter(p=>p.t>=a&&p.t<=b);
    assert.ok(expected.length<trace.length);
    assert.deepEqual(take.pitchTrace,expected);
    assert.equal(validate().pitchTrace.length,expected.length);
  }
});

test('a real backward seek retains the earlier replay without promoting the pass to full', () => {
  const {take,validate} = calibratedTake({ start:3.8, jump:.4 });
  assert.equal(take.scope.type,'partial');
  assert.equal(take.scope.start,.4);
  assert.ok(take.pitchTrace.some(p=>p.t<1.5&&p.midi));
  assert.equal(validate().comparable,false);
});

test('a short positive seek outside full-song tolerance remains a valid partial take', () => {
  const {take,validate} = calibratedTake({ start:.025, first:.03, explicit:true });
  assert.equal(take.scope.type,'partial');
  assert.equal(validate().scope.start,.025);
});

test('a normal start keeps the complete trace and server validation remains strict', () => {
  const { take,trace,validate,raw } = calibratedTake({start:0,first:.005});
  assert.deepEqual(take.pitchTrace, trace);
  assert.equal(validate().comparable,true);
  assert.throws(()=>require('../server/services/practice-history').sanitizeTake({...raw,pitchTrace:[{t:-.05,gap:true}]}),e=>e.code==='INVALID_TAKE');
});

test('practice lyric rendering and overlay keep Japanese word blocks consistent with their source line and song', async () => {
  const { runInNewContext } = require('node:vm');
  const repoFile = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const app = repoFile('public/js/app-practice.js');
  const converter = { window: {}, document: { getElementById: () => null, querySelector: () => null }, OpenCC: require('../public/vendor/opencc-cn2t.js') };
  runInNewContext(repoFile('public/js/app-shared.js'), converter);
  const shared = converter.window.AppShared;
  const engine = loadEngine();
  const outbound = [];
  const panel = engine.createPracticeEngine({ role: 'panel', root: fakeRoot(),
    onSync: (m) => outbound.push(structuredClone(m)) });
  const source = engine.createPracticeEngine({ role: 'source', root: fakeRoot() });
  const fixture = {
    AppShared: shared, PracticeScoring: Scoring, engine: panel, guideToken: 1, snapshot: null,
    guideState: {}, ui: { heading: { textContent: 'Synthetic practice guide' } },
    feedback: { reset() {}, refresh() {} }, renderGuideState() {},
  };
  const start = app.indexOf('  const lyricText =');
  const end = app.indexOf('  /** 開始建立練唱音軌', start);
  assert.ok(start >= 0 && end > start);
  runInNewContext(app.slice(start, end), fixture);
  const makeGuide = (texts) => ({
    duration: 24, notes: texts.map((_, i) => ({ line: i, word: 0, start: i * 3 + 1, end: i * 3 + 1.4, midi: 60 + i })),
    lines: texts.map((text, i) => ({
      text, start: i * 3 + 1, end: i * 3 + 2.5,
      words: [...text].map((word, j) => ({ text: word, start: i * 3 + 1 + j * .15, end: i * 3 + 1.15 + j * .15 })),
    })),
  });
  const shown = (guide) => guide.lines.map((line) => [line.text, line.words.map((w) => w.text).join('')]);
  const timing = (guide) => ({
    lines: guide.lines.map((line) => [line.start, line.end, line.words.map(w => [w.start, w.end])]),
    notes: guide.notes.map(n => [n.start, n.end, n.line, n.word, n.midi]),
  });
  const open = async (texts) => {
    const guide = makeGuide(texts), before = timing(guide);
    outbound.length = 0;
    await fixture.applyGuideResult('fixture', 1, { status: 'ready', guide });
    const message = outbound.find((m) => m.type === 'song');
    assert.ok(message);
    source.receive(message);
    assert.deepEqual(timing(panel.getGuide()), before);
    assert.deepEqual(timing(source.getGuide()), before);
  };

  try {
    // The word fragments themselves have no kana; both a Japanese line and an
    // all-Han line in a Japanese song should still match what the singer reads.
    const japanese = ['学校で会った', '会社案内', '会議が始まる'];
    await open(japanese);
    assert.deepEqual(shown(panel.getGuide()), japanese.map(x => [x, x]));
    assert.deepEqual(shown(source.getGuide()), japanese.map(x => [x, x]));

    const mixed = ['学校で会った', '后来', '时间到了', '这里没有人'];
    await open(mixed);
    const mixedExpected = ['学校で会った', '後來', '時間到了', '這裡沒有人'];
    assert.deepEqual(shown(panel.getGuide()), mixedExpected.map(x => [x, x]));
    assert.deepEqual(shown(source.getGuide()), mixedExpected.map(x => [x, x]));

    // Drive the established converter setting directly, not the desktop UI
    // toggle. Refresh must retain note identity and send display text only.
    const loaded = panel.getGuide(), note = loaded.notes[0], before = timing(loaded);
    const expectRefresh = async (enabled, expected) => {
      shared.state.lyricSettings = { convertTraditional: enabled };
      outbound.length = 0;
      fixture.refreshLyricText();
      await shared.lyricS2T.ensure();
      assert.deepEqual(outbound.map(m => m.type), ['lyrics']);
      source.receive(outbound[0]);
      assert.deepEqual(shown(panel.getGuide()), expected.map(x => [x, x]));
      assert.deepEqual(shown(source.getGuide()), expected.map(x => [x, x]));
      assert.equal(panel.getGuide(), loaded);
      assert.equal(loaded.notes[0], note);
      assert.deepEqual(timing(loaded), before);
    };
    await expectRefresh(false, mixed);
    await expectRefresh(true, mixedExpected);
    outbound.length = 0;
    fixture.refreshLyricText();
    await shared.lyricS2T.ensure();
    assert.deepEqual(outbound, []);
  } finally {
    panel.destroy();
    source.destroy();
  }
});

