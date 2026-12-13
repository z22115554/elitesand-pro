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

const { spawn } = require('child_process');
const { getFfmpegPath } = require('./ffmpeg-provider');

const SAMPLE_RATE = 16000;
const HOP_SEC = 0.01;
const MAX_LAG_SEC = 90;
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
    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0) return reject(new Error(`DECODE_FAILED`));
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

/** 正規化互相關：vals[k] 對應 lag = k - maxLag，意思是 audio(t) ≈ lyric(t - lag)。 */
function crossCorrelate(audio, lyric, maxLag) {
  const center = (arr) => { let m = 0; for (const v of arr) m += v; m /= arr.length; return Float64Array.from(arr, (v) => v - m); };
  const a = center(audio), b = center(lyric);
  let n = 1;
  while (n < a.length + b.length) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(a); br.set(b);
  fft(ar, ai, false); fft(br, bi, false);
  for (let i = 0; i < n; i++) {
    // a × conj(b)
    const r = ar[i] * br[i] + ai[i] * bi[i];
    const im = ai[i] * br[i] - ar[i] * bi[i];
    ar[i] = r; ai[i] = im;
  }
  fft(ar, ai, true);
  const norm = Math.sqrt(a.reduce((s, v) => s + v * v, 0) * b.reduce((s, v) => s + v * v, 0)) + 1e-9;
  const vals = new Float64Array(2 * maxLag + 1);
  for (let k = -maxLag; k <= maxLag; k++) vals[k + maxLag] = ar[((k % n) + n) % n] / norm;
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
    const { best } = combinedPeak(vocalAct, vocalOnset, act, starts, maxLag);
    out.push(Math.round(-(best - maxLag) * HOP_SEC * 1000) || 0);
  }
  return out;
}

/** 純運算：人聲樣本＋歌詞行 → 偏移與信心。拆出來方便測試，不碰檔案。 */
function estimateOffset(samples, lines) {
  const db = energyDb(samples);
  const frames = db.length;
  const lyric = lyricTracks(lines, frames);
  if (lyric.lineCount < MIN_LINES || lyric.distinctTimes < 2) {
    return { accepted: false, reason: 'NOT_ENOUGH_LYRICS', lineCount: lyric.lineCount };
  }
  const maxLag = Math.round(MAX_LAG_SEC / HOP_SEC);
  const vocalAct = vocalActivity(db), vocalOnset = onsetStrength(db);
  const { combined, onsetCorr, best } = combinedPeak(vocalAct, vocalOnset, lyric.activity, lyric.starts, maxLag);
  // 第二高峰：離最高峰 1.5 秒以外的最大值
  const exclude = Math.round(1.5 / HOP_SEC);
  let second = -Infinity;
  for (let i = 0; i < combined.length; i++) if (Math.abs(i - best) > exclude && combined[i] > second) second = combined[i];
  // 細修：最高峰 ±0.5 秒內取句首相關最大的位置
  const fine = Math.round(0.5 / HOP_SEC);
  let fineIdx = best;
  for (let i = Math.max(0, best - fine); i <= Math.min(combined.length - 1, best + fine); i++) {
    if (onsetCorr[i] > onsetCorr[fineIdx]) fineIdx = i;
  }
  const peakZ = combined[best];
  const peakRatio = peakZ / Math.max(second, 1e-6);
  const offsetMs = Math.round(-(fineIdx - maxLag) * HOP_SEC * 1000) || 0;
  const base = { offsetMs, peakZ, peakRatio, lineCount: lyric.lineCount };
  if (peakZ >= MIN_PEAK_Z && peakRatio >= MIN_PEAK_RATIO) return { ...base, accepted: true, reason: null, method: 'global' };

  // 信心不夠時多驗一道：各段獨立找到的偏移大多一致，才救回來。
  const segments = segmentOffsets(vocalAct, vocalOnset, lyric, maxLag);
  const agreeing = segments.filter((v) => v != null && Math.abs(v - offsetMs) <= SEGMENT_AGREE_MS).length;
  if (peakZ >= SEGMENT_MIN_PEAK_Z && agreeing >= SEGMENT_MIN_AGREE) {
    return { ...base, accepted: true, reason: null, method: 'segments', segments };
  }
  // 失敗原因：各段都落在整首偏移附近、但彼此差很多 → 歌詞跟這個音檔的版本不同
  // （間奏長度不一樣），套單一偏移一定有一段不準；否則就是人聲跟這份歌詞對不起來。
  const near = segments.filter((v) => v != null && Math.abs(v - offsetMs) <= VERSION_NEAR_MS);
  const spreadMs = near.length ? Math.max(...near) - Math.min(...near) : 0;
  if (near.length >= 2 && spreadMs > VERSION_SPREAD_MS) {
    return { ...base, accepted: false, reason: 'VERSION_MISMATCH', spreadMs, segments };
  }
  return { ...base, accepted: false, reason: 'LOW_CONFIDENCE', segments };
}

/**
 * 已經知道大概位置時（精準對時元件給的中心），只在中心 ±windowMs 內用句首互相關找最準的偏移。
 * 模型抓得出「是哪裡」但位置較粗；句首互相關在對的範圍內很準，兩者搭配（2026-11-12 實驗）。
 */
function refineOffsetNear(samples, lines, centerMs, windowMs = 700) {
  const db = energyDb(samples);
  const lyric = lyricTracks(lines, db.length);
  const maxLag = Math.round(MAX_LAG_SEC / HOP_SEC);
  const onsetCorr = crossCorrelate(onsetStrength(db), lyric.starts, maxLag);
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
  const db = energyDb(samples);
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

module.exports = { estimateOffset, refineOffsetNear, vocalOnsetFinder, decodeMono, isWordLevel, MIN_PEAK_Z, MIN_PEAK_RATIO, SAMPLE_RATE };
