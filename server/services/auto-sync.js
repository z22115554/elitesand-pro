'use strict';

/**
 * 自動對時：用「AI 分離出的人聲」算整首歌詞偏移。
 *
 * 做法：人聲的「有在唱」曲線（10ms 一格的能量）＋句首起音，分別跟歌詞時間軸做互相關，
 * 取最吻合的位移。不辨識歌詞內容、不需要任何模型，分離好的人聲檔就是唯一前提。
 *
 * 2026-10-27 實驗（測試用資料夾/人聲互相關對時實驗-20261027）：100 首調參集 63 首過門檻、
 * 0 首錯超過 0.3 秒、14 首歌詞錯誤全擋；留出 30 首 19 首過門檻，使用者盲測 19/19 準。
 * 門檻（peakZ ≥ 8 且 peakRatio ≥ 1.3）是在那批資料定下的，改之前要重跑同一套驗證。
 * 沒過門檻的再做分段驗證（4 段至少 3 段一致才救回），並區分「歌詞版本不同」與「對不起來」。
 *
 * 偏移語義與顯示端相同：adjustedTime = audioTime + offset。
 */

const { spawn, waitForTermination } = require('../utils/owned-process');
const { getFfmpegPath } = require('./ffmpeg-provider');

const SAMPLE_RATE = 16000;
const HOP_SEC = 0.01;
const MAX_LAG_SEC = 90;
const MAX_LAG_FRAMES = Math.round(MAX_LAG_SEC / HOP_SEC);
const MIN_PEAK_Z = 8;
const MIN_PEAK_RATIO = 1.3;
const MIN_LINES = 8;
// 分段驗證（2026-10-27 加，同一套 130 首資料驗證：調參集 63→69、留出 19→20，仍 0 錯套）
const SEGMENTS = 4;
const MIN_SEGMENT_FRAMES = 200;
const SEGMENT_AGREE_MS = 300;
const SEGMENT_MIN_AGREE = 3;
const SEGMENT_MIN_PEAK_Z = 6;
// 版本不同的判斷：歌詞錯誤的 14 首沒有一首會被誤判成這個
const VERSION_NEAR_MS = 3000;
const VERSION_SPREAD_MS = 500;
const MAX_DURATION_SEC = 15 * 60;
const CREDIT_LINE = /作[詞词曲]|[編编]曲|[製制]作|監製|混音|lyrics\s*by|composed|arranged|^\s*(詞|曲)\s*[:：]/i;

// ffmpeg 卡住（檔案被鎖、網路磁碟）時不能永遠等：這首會一直顯示「正在對時」，
// 排在共用 ffmpeg 佇列後面的轉碼也會跟著卡死。15 分鐘的人聲解碼正常只要幾秒。
const DECODE_TIMEOUT_MS = 120000;

function decodeMono(file, { ffmpeg = getFfmpegPath(), spawnImpl = spawn, timeoutMs = DECODE_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(ffmpeg, ['-v', 'error', '-nostdin', '-i', file, '-t', String(MAX_DURATION_SEC),
      '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', 'pipe:1'], { windowsHide: true });
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch (_) { /* 已結束 */ }
      reject(new Error('DECODE_TIMEOUT'));
    }, timeoutMs);
    if (timer.unref) timer.unref();
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', () => {});
    child.on('error', (error) => { if (settled) return; settled = true; clearTimeout(timer); reject(error); });
    child.on('close', async (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (await waitForTermination(child) || code !== 0) return reject(new Error(`DECODE_FAILED`));
      const buf = Buffer.concat(chunks);
      const usableBytes = buf.length - (buf.length % Float32Array.BYTES_PER_ELEMENT);
      // FFmpeg 長音檔合併後通常已有完整且獨立的緩衝；直接沿用，不複製第二份 PCM。
      if (buf.byteOffset === 0 && buf.buffer.byteLength === usableBytes) {
        resolve(new Float32Array(buf.buffer));
        return;
      }
      // 小緩衝可能來自共用池；非對齊或末尾不完整時照舊複製完整樣本。
      const aligned = new Uint8Array(usableBytes);
      aligned.set(buf.subarray(0, usableBytes));
      resolve(new Float32Array(aligned.buffer));
    });
  });
}

// Cascaded Butterworth sections. Never mutate the PCM shared with the CTC worker.
function bandpass(samples) {
  const out = new Float32Array(samples.length);
  let input = samples;
  for (const hz of [150, 4000]) {
    const w = 2 * Math.PI * hz / SAMPLE_RATE;
    const c = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2;
    const sign = hz === 150 ? -1 : 1;
    const b = (1 - sign * c) / (2 * (1 + alpha));
    const a1 = -2 * c / (1 + alpha), a2 = (1 - alpha) / (1 + alpha);
    let z1 = 0, z2 = 0;
    for (let i = 0; i < input.length; i++) {
      const x = input[i], y = b * x + z1;
      z1 = 2 * sign * b * x - a1 * y + z2;
      z2 = b * x - a2 * y;
      out[i] = y;
    }
    input = out;
  }
  return out;
}

function spectralFlux(samples) {
  const n = 256, hop = 160;
  const win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
  const re = new Float64Array(n), im = new Float64Array(n), prev = new Float64Array(n);
  const flux = new Float64Array(Math.floor(samples.length / hop));
  let max = 0;
  for (let f = 0; f < flux.length; f++) {
    for (let i = 0; i < n; i++) re[i] = (samples[f * hop + i - 48] || 0) * win[i];
    im.fill(0);
    fft(re, im, false);
    for (let k = Math.ceil(300 * n / SAMPLE_RATE); k <= Math.floor(3500 * n / SAMPLE_RATE); k++) {
      const mag = Math.sqrt(re[k] ** 2 + im[k] ** 2);
      if (f) flux[f] += Math.max(0, mag - prev[k]);
      prev[k] = mag;
    }
    max = Math.max(max, flux[f]);
  }
  return flux.map(v => v / (max + 1e-9));
}

function musicStartMs(db) {
  const threshold = percentile(db, 90) - 18;
  let run = 0;
  for (let i = 0; i < db.length; i++) {
    run = db[i] > Math.max(-90, threshold) ? run + 1 : 0;
    if (run >= 15) return (i - 14) * 10;
  }
  return null;
}

// A single decoded recording is reused for all candidate lyric sources.
const features = new WeakMap();
function analyze(samples) {
  if (!features.has(samples)) {
    const filtered = bandpass(samples);
    const db = energyDb(filtered), flux = spectralFlux(filtered);
    const onset = onsetStrength(db).map((x, i) => x + 0.2 * flux[i]);
    features.set(samples, { db, onset, start: musicStartMs(db), activity: vocalActivity(db) });
  }
  return features.get(samples);
}

function energyDb(samples) {
  const hop = Math.round(SAMPLE_RATE * HOP_SEC);
  const frames = Math.floor(samples.length / hop);
  const out = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) sum += samples[i] * samples[i];
    out[f] = 10 * Math.log10(sum / hop + 1e-10);
  }
  return out;
}

// numpy.percentile 預設的線性內插
function percentile(values, p) {
  const sorted = Float64Array.from(values).sort();
  const pos = (sorted.length - 1) * p / 100;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function vocalActivity(db) {
  const threshold = Math.max(percentile(db, 95) - 25, percentile(db, 10) + 10);
  return db.map((v) => 1 / (1 + Math.exp(-(v - threshold) / 2.5)));
}

function onsetStrength(db) {
  const n = db.length;
  const smooth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) if (i + k >= 0 && i + k < n) sum += db[i + k];
    smooth[i] = sum / 5;
  }
  const out = new Float64Array(n);
  let max = 0;
  for (let i = 1; i < n; i++) {
    out[i] = Math.max(0, smooth[i] - smooth[i - 1]);
    if (out[i] > max) max = out[i];
  }
  for (let i = 0; i < n; i++) out[i] /= max + 1e-9;
  return out;
}

/** 歌詞時間軸 → 「應該在唱」曲線＋句首脈衝（±60ms 高斯模糊）。逐字資料有的話用字的區間。 */
function lyricTracks(lines, frames) {
  const activity = new Float64Array(frames);
  const starts = new Float64Array(frames);
  const used = (lines || []).filter((l) => l && Number.isFinite(l.time) && String(l.text || '').trim() && !CREDIT_LINE.test(l.text));
  used.forEach((line, i) => {
    const t0 = line.time / 1000;
    const next = i + 1 < used.length ? used[i + 1].time / 1000 : t0 + 6;
    const words = (line.words || []).filter((w) => w && w.duration);
    const spans = words.length >= 2
      ? words.map((w) => [t0 + w.start / 1000, t0 + (w.start + w.duration) / 1000])
      : [[t0, Math.min(line.duration ? t0 + line.duration / 1000 : Math.min(next, t0 + 6), next + 0.3)]];
    for (const [a, b] of spans) {
      const ia = Math.floor(a / HOP_SEC), ib = Math.floor(b / HOP_SEC);
      if (ia >= 0 && ia < frames) activity.fill(1, ia, Math.max(ia + 1, Math.min(ib, frames)));
    }
    const i0 = Math.floor(t0 / HOP_SEC);
    if (i0 >= 0 && i0 < frames) starts[i0] = 1;
  });
  const kernel = [];
  for (let k = -15; k <= 15; k++) kernel.push(Math.exp(-0.5 * ((k * HOP_SEC) / 0.06) ** 2));
  const blurred = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    if (!starts[i]) continue;
    for (let k = -15; k <= 15; k++) if (i + k >= 0 && i + k < frames) blurred[i + k] += kernel[k + 15];
  }
  return { activity, starts: blurred, lineCount: used.length, distinctTimes: new Set(used.map((l) => l.time)).size };
}

// 原地 radix-2 FFT（re/im 長度必須是 2 的冪）
function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (inverse ? 2 : -2) * Math.PI / len;
    const wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = next;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// The vocal FFT is identical for all four segments and all candidate lyric sources.
const spectra = new WeakMap();

// 只有在兩個等長時間軸仍有交集的位移才有意義。把空白格也算進標準差，會高估短片的信心。
function overlapLag(frames) {
  return Math.min(MAX_LAG_FRAMES, Math.max(0, frames - 1));
}

function correlationSize(aLength, bLength) {
  let n = 1;
  while (n < aLength + bLength) n <<= 1;
  return n;
}

/** 正規化互相關：vals[k] 對應 lag = k - maxLag，意思是 audio(t) ≈ lyric(t - lag)。 */
function crossCorrelate(audio, lyric, maxLag) {
  const center = (arr) => { let m = 0; for (const v of arr) m += v; m /= arr.length; return Float64Array.from(arr, (v) => v - m); };
  const n = correlationSize(audio.length, lyric.length);
  let cached = spectra.get(audio);
  if (!cached || cached.re.length !== n) {
    const a = center(audio);
    const re = new Float64Array(n), im = new Float64Array(n);
    re.set(a);
    fft(re, im, false);
    cached = { re, im, power: a.reduce((s, v) => s + v * v, 0) };
    spectra.set(audio, cached);
  }
  const b = center(lyric);
  const ar = new Float64Array(n), ai = new Float64Array(n);
  ar.set(b);
  fft(ar, ai, false);
  for (let i = 0; i < n; i++) {
    const r = cached.re[i] * ar[i] + cached.im[i] * ai[i];
    ai[i] = cached.im[i] * ar[i] - cached.re[i] * ai[i];
    ar[i] = r;
  }
  fft(ar, ai, true);
  const norm = Math.sqrt(cached.power * b.reduce((s, v) => s + v * v, 0)) + 1e-9;
  const vals = new Float64Array(2 * maxLag + 1);
  // 只有 1 - 歌詞長度 ≤ lag < 人聲長度時兩段才有交集。短片的搜尋窗可能比
  // FFT 長；超出的格子維持 0，否則會讀到繞回來的同一個峰（例如錯加 81.92 秒）。
  const first = Math.max(-maxLag, 1 - lyric.length);
  const last = Math.min(maxLag, audio.length - 1);
  for (let k = first; k <= last; k++) vals[k + maxLag] = ar[k < 0 ? k + n : k] / norm;
  return vals;
}

function zScore(vals) {
  let mean = 0;
  for (const v of vals) mean += v;
  mean /= vals.length;
  let variance = 0;
  for (const v of vals) variance += (v - mean) ** 2;
  const sd = Math.sqrt(variance / vals.length) + 1e-9;
  return Float64Array.from(vals, (v) => (v - mean) / sd);
}

function combinedPeak(vocalAct, vocalOnset, lyricAct, lyricStarts, maxLag) {
  const activityCorr = crossCorrelate(vocalAct, lyricAct, maxLag);
  const onsetCorr = crossCorrelate(vocalOnset, lyricStarts, maxLag);
  const za = zScore(activityCorr), zo = zScore(onsetCorr);
  const combined = Float64Array.from(za, (v, i) => v + 0.5 * zo[i]);
  let best = 0;
  for (let i = 1; i < combined.length; i++) if (combined[i] > combined[best]) best = i;
  return { combined, onsetCorr, best };
}

/**
 * 把有歌詞的時間範圍切成 SEGMENTS 段，每段只留那段的歌詞、各自在整個位移範圍找最佳偏移。
 * 算對的話各段會指向同一個偏移；巧合撞到的峰值各段會各說各話。
 * 段內唱的時間不到 2 秒就回 null（太短，找出來的不算數）。
 */
function segmentOffsets(vocalAct, vocalOnset, lyric, maxLag) {
  const frames = lyric.activity.length;
  let first = -1, last = -1;
  for (let i = 0; i < frames; i++) if (lyric.activity[i] > 0) { if (first < 0) first = i; last = i; }
  if (first < 0) return [];
  const out = [];
  for (let s = 0; s < SEGMENTS; s++) {
    const a = Math.floor(first + (last + 1 - first) * s / SEGMENTS);
    const b = Math.floor(first + (last + 1 - first) * (s + 1) / SEGMENTS);
    const act = new Float64Array(frames), starts = new Float64Array(frames);
    let sung = 0;
    for (let i = a; i < b; i++) { act[i] = lyric.activity[i]; starts[i] = lyric.starts[i]; sung += act[i]; }
    if (sung < MIN_SEGMENT_FRAMES) { out.push(null); continue; }
    const { best, combined } = combinedPeak(vocalAct, vocalOnset, act, starts, maxLag);
    out.push({ offsetMs: (maxLag - best) * 10 || 0, peakZ: combined[best],
      peakRatio: peakRatioOf(combined, best), startMs: a * 10, endMs: b * 10 });
  }
  return out;
}

function peakRatioOf(combined, best) {
  let second = -Infinity;
  for (let i = 0; i < combined.length; i++) {
    if (Math.abs(i - best) > 150) second = Math.max(second, combined[i]);
  }
  return combined[best] / Math.max(second, 1e-6);
}

function isStrong(s) {
  return s && s.peakZ >= SEGMENT_MIN_PEAK_Z && s.peakRatio >= 1.25;
}

function piecewise(lines, segments, onsetNear, lengthMs) {
  if (segments.length !== 4 || !segments.every(isStrong)) return null;
  const [a, b, c, d] = segments.map(s => s.offsetMs);
  if (Math.abs(a - b) > 180 || Math.abs(c - d) > 180) return null;
  const left = Math.round((a + b) / 2), right = Math.round((c + d) / 2);
  const delta = left - right;
  if (Math.abs(delta) <= VERSION_SPREAD_MS) return null;
  const sung = lines.filter(l => l && String(l.text || '').trim() && !CREDIT_LINE.test(l.text));
  const mid = segments[2].startMs;
  const radius = (segments[2].endMs - mid) / 2;
  let split = null, longest = 0, runnerUp = 0;
  for (let i = 1; i < sung.length; i++) {
    const prev = sung[i - 1], next = sung[i].time;
    const end = (prev.words || []).reduce((last, w) => Math.max(last, prev.time + (w?.start || 0) + (w?.duration || 0)),
      Math.max(prev.endTime || 0, prev.time + (prev.duration || 6000)));
    const gap = next - end;
    if (next < mid - radius || end > mid + radius || !(gap >= 3000)) continue;
    if (gap > longest) {
      runnerUp = longest;
      longest = gap;
      split = i;
    } else runnerUp = Math.max(runnerUp, gap);
  }
  if (split == null || longest - runnerUp < 1000 || longest + delta < 1500) return null;
  // Require independent attacks on both sides, including the two boundary lines.
  const matches = (line, offset) => {
    const expected = line.time - offset;
    const on = onsetNear(expected);
    return on != null && Math.abs(on - expected) <= 180;
  };
  for (const [part, offset] of [[sung.slice(0, split), left], [sung.slice(split), right]]) {
    if (part.length < 4 || part.filter(l => matches(l, offset)).length < part.length * 0.7) return null;
  }
  if (!matches(sung[split - 1], left) || !matches(sung[split], right)) return null;
  const boundary = sung[split].time;
  const lineBaseOffsets = lines.map(l => l?.time >= boundary ? right : left);
  const shifted = lines.map((l, i) => {
    if (lineBaseOffsets[i] === left) return l;
    const row = { ...l, time: l.time + delta };
    if (Number.isFinite(l.endTime) && l.endTime > 0) row.endTime += delta;
    return row;
  });
  let last = -Infinity;
  for (const l of shifted) {
    if (!Number.isFinite(l?.time) || l.time < last || l.time < 0 || l.time - left > lengthMs) return null;
    last = l.time;
  }
  return { offsetMs: left, lineBaseOffsets, lines: shifted, moved: shifted.filter((l, i) => l !== lines[i]).length };
}

// Only a borderline peak with strong independent votes at both ends may use the intro.
function supportsMusicStart({ peakZ, peakRatio, musicStartMs: start, offsetMs, segments, onsetPeak }, lines, find) {
  if (!(peakZ >= SEGMENT_MIN_PEAK_Z && peakZ < MIN_PEAK_Z && peakRatio >= MIN_PEAK_RATIO &&
        start >= 1000 && Math.abs(offsetMs) < MAX_LAG_SEC * 1000)) return false;
  const sung = lines.filter(l => l && String(l.text || '').trim() && !CREDIT_LINE.test(l.text));
  if (new Set(sung.map(l => l.time)).size < MIN_LINES || Math.abs(sung[0].time - offsetMs - start) > 200) return false;
  const strong = segments.filter(isStrong);
  if (strong.some(s => Math.abs(s.offsetMs - offsetMs) > 150)) return false;
  const votes = segments.filter(s => s && Math.abs(s.offsetMs - offsetMs) <= 150);
  if (votes.length < 2) return false;
  const hits = new Set(), quarters = new Set();
  for (const [i, l] of sung.entries()) {
    const t = l.time - offsetMs, on = find(t);
    if (on == null || Math.abs(on - t) > 200) {
      if (i === 0) return false;
      continue;
    }
    hits.add(on);
    quarters.add(Math.floor(4 * i / sung.length));
  }
  if (isStrong(segments[0]) && isStrong(segments[3]) && hits.size >= sung.length * 0.8) return true;
  // Continuous singing leaves few quiet-to-vocal transitions. Require a separate
  // unambiguous onset-only maximum and distinct attacks spanning the recording.
  return onsetPeak?.peakZ >= SEGMENT_MIN_PEAK_Z && onsetPeak.peakRatio >= MIN_PEAK_RATIO &&
    Math.abs(onsetPeak.offsetMs - offsetMs) <= 100 && hits.size >= 10 &&
    quarters.size >= 3 && quarters.has(3);
}

function refinePeak({ combined, onsetCorr, best }, maxLag) {
  // 細修：最高峰 ±0.5 秒內取句首相關最大的位置
  const fine = Math.round(0.5 / HOP_SEC);
  let fineIdx = best;
  for (let i = Math.max(0, best - fine); i <= Math.min(combined.length - 1, best + fine); i++) {
    if (onsetCorr[i] > onsetCorr[fineIdx]) fineIdx = i;
  }
  const peakZ = combined[best];
  const peakRatio = peakRatioOf(combined, best);
  const offsetMs = Math.round(-(fineIdx - maxLag) * HOP_SEC * 1000) || 0;
  return { offsetMs, peakZ, peakRatio };
}

// Keep the full-band envelope out of the primary detector. Only compute this
// second view for a borderline peak and require both views to pick the same beat.
function fusedPeak(samples, lyric, maxLag) {
  const view = analyze(samples);
  if (!view.fused) {
    const raw = energyDb(samples);
    const blend = (wide, band) => wide.map((v, i) => 0.6 * v + 0.4 * band[i]);
    view.fused = {
      activity: blend(vocalActivity(raw), view.activity),
      onset: blend(onsetStrength(raw), view.onset),
    };
  }
  const { activity, onset } = view.fused;
  return refinePeak(combinedPeak(activity, onset, lyric.activity, lyric.starts, maxLag), maxLag);
}

function confirmsPeak(base, fused) {
  return fused.peakZ >= MIN_PEAK_Z && fused.peakRatio >= MIN_PEAK_RATIO &&
    Math.abs(fused.offsetMs - base.offsetMs) <= 100;
}

/** 純運算：人聲樣本＋歌詞行 → 偏移與信心。拆出來方便測試，不碰檔案。 */
function estimateOffset(samples, lines) {
  const { db, onset, activity, start } = analyze(samples);
  const frames = db.length;
  const lyric = lyricTracks(lines, frames);
  if (lyric.lineCount < MIN_LINES || lyric.distinctTimes < 2) {
    return { accepted: false, reason: 'NOT_ENOUGH_LYRICS', lineCount: lyric.lineCount };
  }
  const maxLag = overlapLag(frames);
  const vocalAct = activity, vocalOnset = onset;
  const { combined, onsetCorr, best } = combinedPeak(vocalAct, vocalOnset, lyric.activity, lyric.starts, maxLag);
  const { offsetMs, peakZ, peakRatio } = refinePeak({ combined, onsetCorr, best }, maxLag);
  const segments = segmentOffsets(vocalAct, vocalOnset, lyric, maxLag);
  const offsets = segments.filter(Boolean).map(s => s.offsetMs);
  const base = { offsetMs, peakZ, peakRatio, lineCount: lyric.lineCount, musicStartMs: start, segments };
  const near = offsets.filter(v => Math.abs(v - offsetMs) <= VERSION_NEAR_MS);
  const strong = segments.filter(isStrong).map(s => s.offsetMs);
  const spread = xs => xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  const spreadMs = Math.max(spread(near), spread(strong));
  if (spreadMs > VERSION_SPREAD_MS) {
    const plan = piecewise(lines, segments, vocalOnsetFinder(samples), frames * 10);
    if (plan) return { ...base, ...plan, accepted: true, reason: null, method: 'piecewise', spreadMs };
    return { ...base, accepted: false, reason: 'VERSION_MISMATCH', spreadMs };
  }
  const repeatedPeak = correlationSize(frames, frames) - Math.abs(best - maxLag) <= MAX_LAG_FRAMES;
  if (!repeatedPeak && peakZ >= MIN_PEAK_Z && peakRatio >= MIN_PEAK_RATIO) return { ...base, accepted: true, reason: null, method: 'global' };
  const agreeing = offsets.filter(v => Math.abs(v - offsetMs) <= SEGMENT_AGREE_MS).length;
  if (peakZ >= SEGMENT_MIN_PEAK_Z && agreeing >= SEGMENT_MIN_AGREE) {
    return { ...base, accepted: true, reason: null, method: 'segments' };
  }
  if (peakZ >= SEGMENT_MIN_PEAK_Z && peakZ < MIN_PEAK_Z && peakRatio >= MIN_PEAK_RATIO && start >= 1000) {
    const zo = zScore(onsetCorr);
    const idx = zo.indexOf(Math.max(...zo));
    const onsetPeak = { offsetMs: (maxLag - idx) * 10, peakZ: zo[idx], peakRatio: peakRatioOf(zo, idx) };
    if (supportsMusicStart({ ...base, onsetPeak }, lines, vocalOnsetFinder(samples))) {
      return { ...base, accepted: true, reason: null, method: 'music-start' };
    }
  }
  if (peakZ >= MIN_PEAK_Z - 0.5 && peakZ < MIN_PEAK_Z && peakRatio >= MIN_PEAK_RATIO) {
    const fused = fusedPeak(samples, lyric, maxLag);
    if (confirmsPeak(base, fused)) return { ...base, ...fused, accepted: true, reason: null, method: 'fused' };
  }
  return { ...base, accepted: false, reason: 'LOW_CONFIDENCE' };
}

/**
 * 已經知道大概位置時（精準對時元件給的中心），只在中心 ±windowMs 內用句首互相關找最準的偏移。
 * 模型抓得出「是哪裡」但位置較粗；句首互相關在對的範圍內很準，兩者搭配（2026-11-12 實驗）。
 */
function refineOffsetNear(samples, lines, centerMs, windowMs = 700, originalEnvelope = false) {
  const { db, onset: filteredOnset } = analyze(samples);
  // Zipformer's bias was measured with the full-band envelope. Preserve that
  // reference when the new band-limited segments disagree.
  const onset = originalEnvelope ? onsetStrength(energyDb(samples)) : filteredOnset;
  const lyric = lyricTracks(lines, db.length);
  if (!db.length) return Math.round(centerMs);
  const maxLag = overlapLag(db.length);
  const onsetCorr = crossCorrelate(onset, lyric.starts, maxLag);
  const center = Math.round(-centerMs / 1000 / HOP_SEC) + maxLag;
  const win = Math.round(windowMs / 1000 / HOP_SEC);
  let best = -1;
  for (let i = Math.max(0, center - win); i <= Math.min(onsetCorr.length - 1, center + win); i++) {
    if (best < 0 || onsetCorr[i] > onsetCorr[best]) best = i;
  }
  if (best < 0) return Math.round(centerMs);
  return Math.round(-(best - maxLag) * HOP_SEC * 1000) || 0;
}

/**
 * 人聲「從安靜到開口」的時間點查詢器：給一個時間，回傳附近 ±1.2 秒內最接近的起唱點（ms），找不到回 null。
 * 精準對時逐句校正用它投票：同一首歌多數句子是「原本的時間比較接近起唱點」就整首不校正
 * （2026-11-12：模型在少數歌上會整首系統性地晚約 0.3 秒，這樣擋得掉，實驗集幾乎不損失）。
 */
function vocalOnsetFinder(samples) {
  const { db } = analyze(samples);
  const n = db.length;
  const thr = Math.max(percentile(db, 95) - 25, percentile(db, 10) + 10);
  const active = Uint8Array.from(db, (v) => (v > thr ? 1 : 0));
  return (timeMs) => {
    const c = Math.floor(timeMs / 10);
    let best = -1;
    for (let f = Math.max(15, c - 120); f < Math.min(n - 1, c + 120); f++) {
      if (!active[f]) continue;
      let quiet = true;
      for (let k = f - 15; k < f; k++) if (active[k]) { quiet = false; break; }
      if (!quiet) continue;
      let on = 0;
      for (let k = f; k < Math.min(n, f + 8); k++) on += active[k];
      if (on / 8 <= 0.8) continue;
      if (best < 0 || Math.abs(f - c) < Math.abs(best - c)) best = f;
    }
    return best < 0 ? null : best * 10;
  };
}

/** 逐字歌詞：超過一半的行有兩個以上帶時長的字（整句一個 word 的假逐字 KRC 不算）。 */
function isWordLevel(lines) {
  const list = (lines || []).filter((l) => l && String(l.text || '').trim());
  const word = list.filter((l) => (l.words || []).filter((w) => w && w.duration).length >= 2).length;
  return list.length > 0 && word > list.length * 0.5;
}

module.exports = { confirmsPeak, supportsMusicStart, bandpass, spectralFlux, musicStartMs, piecewise, segmentOffsets, estimateOffset, refineOffsetNear, vocalOnsetFinder, decodeMono, isWordLevel, MIN_PEAK_Z, MIN_PEAK_RATIO, SAMPLE_RATE };
