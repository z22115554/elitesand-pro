'use strict';
// 自己用程式合成的測試音樂（不是任何真實歌曲）：已知 BPM 的鼓點（大鼓／小鼓／腳踏鈸）＋簡單和弦墊底＋低音。
// 給節拍分析的準確度測試與文字PV 預覽影片用。段落：前奏（只有和弦與腳踏鈸）→ 主歌（大鼓 1、3 拍＋小鼓 2、4 拍）
// → 導歌（加密腳踏鈸）→ 副歌（四拍大鼓＋小鼓＋開鈸）。真值拍點＝每一拍的起點（offset 之後每 60/BPM 秒）。

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// sections: [{ bars, kind: 'intro'|'verse'|'pre'|'chorus'|'break' }]
function synth({ bpm = 128, sampleRate = 22050, offset = 0.25, sections = null, seed = 7, stereo = false, jitter = 0 } = {}) {
  // jitter：每一下鼓點的時間隨機前後偏移（秒，±jitter/2），模擬真人演奏的不準；真值仍是等距拍格
  const secs = sections || [{ bars: 2, kind: 'intro' }, { bars: 8, kind: 'verse' }, { bars: 4, kind: 'pre' }, { bars: 8, kind: 'chorus' }, { bars: 2, kind: 'break' }, { bars: 8, kind: 'chorus' }];
  const beat = 60 / bpm;
  const totalBeats = secs.reduce((a, s) => a + s.bars * 4, 0);
  const duration = offset + totalBeats * beat + 1.5;
  const n = Math.ceil(duration * sampleRate);
  const L = new Float32Array(n), R = stereo ? new Float32Array(n) : null;
  const rnd = rng(seed);
  const add = (t0, fn, len, pan = 0) => {
    const i0 = Math.round(t0 * sampleRate), m = Math.round(len * sampleRate);
    for (let i = 0; i < m && i0 + i < n; i++) {
      const v = fn(i / sampleRate);
      L[i0 + i] += v * (R ? 1 - Math.max(0, pan) : 1);
      if (R) R[i0 + i] += v * (1 + Math.min(0, pan));
    }
  };
  const jit = rng(seed + 99);
  const J = (t) => t + (jit() - 0.5) * jitter;
  const kick = (t0) => add(J(t0), (x) => Math.sin(2 * Math.PI * (48 * x + 90 * (1 - Math.exp(-x * 30)) / 30)) * Math.exp(-x * 9) * 0.9, 0.35);
  const snare = (t0) => add(J(t0), (x) => ((rnd() * 2 - 1) * 0.55 + Math.sin(2 * Math.PI * 190 * x) * 0.3) * Math.exp(-x * 18) * 0.6, 0.22);
  const hat = (t0, open) => add(J(t0), (x) => (rnd() * 2 - 1) * Math.exp(-x * (open ? 9 : 55)) * 0.16, open ? 0.3 : 0.06, 0.3);
  // 和弦（C–G–Am–F，一小節一個）：三個音的柔和鋸齒波，起音慢、整小節持續
  const CHORDS = [[261.63, 329.63, 392.0], [246.94, 293.66, 392.0], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]];
  const BASS = [65.41, 49.0, 55.0, 43.65];
  const saw = (f, x) => { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * h * x) / h; return v * 0.5; };
  const truth = [];
  let b = 0, bar = 0;
  for (const s of secs) {
    for (let k = 0; k < s.bars; k++, bar++) {
      const t0 = offset + b * beat;
      const ch = CHORDS[bar % 4];
      const padLen = beat * 4;
      add(t0, (x) => ch.reduce((a, f) => a + saw(f, x), 0) * 0.05 * Math.min(1, x / 0.25) * Math.min(1, (padLen - x) / 0.2), padLen, -0.2);
      if (s.kind !== 'intro' && s.kind !== 'break') add(t0, (x) => Math.sin(2 * Math.PI * BASS[bar % 4] * x) * 0.25 * Math.exp(-x * 1.2), beat * 2);
      for (let q = 0; q < 4; q++, b++) {
        const t = offset + b * beat;
        truth.push(+t.toFixed(5));
        if (s.kind === 'chorus') { kick(t); if (q % 2) snare(t); hat(t + beat / 2, q === 3); hat(t); }
        else if (s.kind === 'verse') { if (q % 2 === 0) kick(t); else snare(t); hat(t); hat(t + beat / 2); }
        else if (s.kind === 'pre') { kick(t); if (q % 2) snare(t); for (let e = 0; e < 4; e++) hat(t + e * beat / 4); }
        else if (s.kind === 'break') { if (q === 0) kick(t); hat(t); }
        else hat(t);
      }
    }
  }
  // 正規化到 -1 dBFS
  let peak = 0; for (const a of [L, R]) if (a) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(a[i]));
  const g = 0.89 / (peak || 1);
  for (const a of [L, R]) if (a) for (let i = 0; i < n; i++) a[i] *= g;
  return { sampleRate, bpm, beat, offset, duration, truth, left: L, right: R, mono: L, sections: secs };
}

// 16-bit PCM WAV
function toWav({ left, right, sampleRate }) {
  const ch = right ? 2 : 1, n = left.length;
  const buf = Buffer.alloc(44 + n * ch * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * ch * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22); buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * ch * 2, 28); buf.writeUInt16LE(ch * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * ch * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (const a of right ? [left, right] : [left]) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767))), o); o += 2; }
  return buf;
}

// 拍點誤差：每個真值拍點到最近的分析拍點（秒）
function beatErrors(truth, beats) {
  return truth.map((t) => { let lo = 0, hi = beats.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (beats[m] < t) lo = m + 1; else hi = m; }
    return Math.min(...[lo - 1, lo].filter((k) => k >= 0 && k < beats.length).map((k) => Math.abs(beats[k] - t))); });
}

module.exports = { synth, toWav, beatErrors };
