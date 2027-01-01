'use strict';
// 歌手狀態判斷。只看已經發生的資料，一筆一筆往前推，所以錄製當下和事後重播會得到同一個結果。
// 輸入：face { t, found, p:{EyeOpenLeft,…} }、voice { f:[[t,f0,clarity,rms],…] }，t 一律是 epoch 毫秒。
// 輸出事件：{ type, phase:'start'|'end', id, at, seen }。
//   at   = 事情實際開始或結束的時間
//   seen = 資料走到哪個時間點才敢下判斷（seen - at 就是判斷本身花掉的時間）

const DEFAULTS = Object.freeze({
  // 眼睛：開合程度除以自己平常睜眼的程度，兩眼都低於 enter 才算閉
  eyeEnter: 0.35, eyeExit: 0.5, eyeHoldMs: 500, eyeWarmup: 30,
  // 頭：偏離自己平常的角度
  yawDeg: 12, downDeg: 10, awayHoldMs: 700,
  // 聲音：斷掉多久才算收音。太短會把子音當收音，太長會趕不上 0.3 秒
  gapMs: 160, phraseMinMs: 400, clarity: 0.75, rmsFloor: 0.002, noiseTimes: 3, peakRatio: 0.05,
  // 長音：同一個音高附近（容得下抖音），中間斷氣不超過 noteGapMs
  noteSemitones: 1.3, noteGapMs: 90, noteDriftMs: 110, holdMs: 600,
  faceGapMs: 1000, voiceGapMs: 500,
});

const finite = Number.isFinite;
const midi = (hz) => 69 + 12 * Math.log2(hz / 440);
const quantile = (values, q) => {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
};

// 最近一段時間的分位數。每 everyMs 才重算，不必每格排序。
function rolling(windowMs, everyMs) {
  const items = [];
  let sorted = [], due = -Infinity;
  return {
    get size() { return items.length; },
    push(t, v) {
      items.push([t, v]);
      while (items.length && t - items[0][0] > windowMs) items.shift();
      if (t >= due) { sorted = items.map((x) => x[1]).sort((a, b) => a - b); due = t + everyMs; }
    },
    at(q) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : NaN; },
  };
}

// 條件連續成立 holdMs 才開始；開始時間回推到條件第一次成立的那一刻。
function held(type, holdMs, emit) {
  let since = null, open = null;
  return {
    get active() { return !!open; },
    step(t, on, extra) {
      if (on) {
        since ??= t;
        if (!open && t - since >= holdMs) open = emit(type, 'start', since, t, extra);
      } else this.stop(t, t);
    },
    stop(at, seen) {
      if (open) emit(type, 'end', at, seen, null, open.id);
      open = null; since = null;
    },
  };
}

function createSense(options = {}) {
  const o = { ...DEFAULTS, ...options };
  let events = [], serial = 0;
  const emit = (type, phase, at, seen, extra, id = ++serial) => {
    const e = { type, phase, id, at, seen, ...extra };
    events.push(e);
    return e;
  };

  // ── 臉 ──
  const openness = rolling(60000, 500), yaw = rolling(60000, 500), pitch = rolling(60000, 500);
  const eyes = held('eyes', o.eyeHoldMs, emit), away = held('away', o.awayHoldMs, emit);
  let lastFace = null, eyeRatio = NaN, turn = { x: 0, y: 0 };
  function loseFace(at) { eyes.stop(at, at); away.stop(at, at); eyeRatio = NaN; }

  function face({ t, found, p }) {
    if (lastFace !== null && t - lastFace > o.faceGapMs) loseFace(lastFace);
    const l = p?.EyeOpenLeft, r = p?.EyeOpenRight;
    if (!found || !finite(l) || !finite(r)) { if (lastFace !== null) loseFace(t); lastFace = null; return; }
    lastFace = t;
    // 取張得比較開的那一眼：單眼眨眼、側臉時一眼被擋住都不算閉眼
    const open = Math.max(l, r);
    openness.push(t, open);
    const usual = openness.at(0.8);
    eyeRatio = openness.size >= o.eyeWarmup && usual > 0.05 ? open / usual : NaN;
    eyes.step(t, finite(eyeRatio) && eyeRatio < (eyes.active ? o.eyeExit : o.eyeEnter));
    const ax = p.FaceAngleX, ay = p.FaceAngleY;
    if (finite(ax) && finite(ay)) {
      yaw.push(t, ax); pitch.push(t, ay);
      turn = { x: ax - yaw.at(0.5), y: ay - pitch.at(0.5) };
      const side = Math.abs(turn.x) > o.yawDeg, down = turn.y < -o.downDeg;
      away.step(t, yaw.size >= o.eyeWarmup && (side || down), { direction: side ? (turn.x > 0 ? '+x' : '-x') : 'down' });
    }
  }

  // ── 聲音 ──
  const loud = rolling(20000, 500);
  let lastFrame = null, phrase = null, lastVoiced = null, note = null;
  function endNote(at, seen) {
    if (note?.event) emit('hold', 'end', at, seen, { midi: note.ref }, note.event.id);
    note = null;
  }
  function endPhrase(at, seen) {
    if (phrase?.event) emit('sing', 'end', at, seen, null, phrase.event.id);
    phrase = null;
  }
  function frame(t, f0, clarity, rms) {
    if (lastFrame !== null && t - lastFrame > o.voiceGapMs) { endNote(lastVoiced ?? lastFrame, t); endPhrase(lastVoiced ?? lastFrame, t); }
    lastFrame = t;
    loud.push(t, rms);
    const gate = Math.max(o.rmsFloor, Math.min(loud.at(0.1) * o.noiseTimes, loud.at(0.95) * 0.25), loud.at(0.95) * o.peakRatio);
    const voiced = f0 > 0 && clarity >= o.clarity && rms >= gate;
    if (voiced) {
      phrase ??= { start: t, event: null };
      if (!phrase.event && t - phrase.start >= o.phraseMinMs) phrase.event = emit('sing', 'start', phrase.start, t);
      const s = midi(f0);
      if (note && Math.abs(s - note.ref) <= o.noteSemitones) {
        note.off = null; note.last = t;
        note.recent.push(s); if (note.recent.length > 60) note.recent.shift();
        if (note.recent.length % 5 === 0) note.ref = quantile(note.recent, 0.5);
        if (!note.event && t - note.start >= o.holdMs) note.event = emit('hold', 'start', note.start, t, { midi: note.ref });
      } else if (!note || t - (note.off ??= t) >= o.noteDriftMs) {
        const start = note ? note.off : t;
        endNote(note?.last ?? t, t);
        note = { start, last: t, off: null, ref: s, recent: [s], event: null };
      }
      lastVoiced = t;
      return;
    }
    if (note && t - note.last > o.noteGapMs) endNote(note.last, t);
    if (phrase && t - lastVoiced > o.gapMs) endPhrase(lastVoiced, t);
  }

  return {
    push(record) {
      events = [];
      if (record.k === 'face') face(record);
      else if (record.k === 'voice') for (const f of record.f) frame(f[0], f[1], f[2], f[3]);
      return events;
    },
    state() {
      return { eyes: eyes.active, away: away.active, sing: !!phrase?.event, hold: !!note?.event,
        eyeRatio, yaw: turn.x, pitch: turn.y, note: note ? note.ref : null, usualEye: openness.at(0.8) };
    },
  };
}

module.exports = { createSense, DEFAULTS, midi, quantile };
