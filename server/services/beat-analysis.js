/**
 * 節拍與音量分析（文字PV「華麗度」華麗以上用：跟拍部件、跟拍特效、間奏數拍格）
 *
 * - 算法是 JIZURA 引擎 J.analyzeAudio（public/vendor/jizura 的 10_audio.js）的移植：50 Hz 能量包絡、
 *   高通能量的對數增量當起音強度、70–180 BPM 自相關（偏好 125 BPM 附近）、相位取起音總和最大、
 *   等距拍格；能量以 95 百分位正規化。移到伺服器做是為了：OBS 內嵌瀏覽器不必解整首 PCM（4 分鐘約 40 MB），
 *   前景頁與後景頁拿到同一份結果（plan 才會一致），而且算一次就快取。
 * - 只多加了一件引擎沒做的事：自相關的峰值在 2 倍／1/2 倍節拍之間取起音對齊得比較好的那個
 *   （引擎的 125 BPM 偏好在 70–90 BPM 的歌常會跳到兩倍速；見 pickOctave）。
 * - 用內建 ffmpeg 解成單聲道 22.05 kHz f32le，排進 AudioProcessor 的 ffmpeg 佇列（鐵則 12）；同一個檔案同時只算一次。
 * - 快取在 dataDir/beatmaps/，檔名是來源路徑的雜湊，內容記錄來源的 size＋mtime。
 * - 純分析、不改動音檔；任何失敗都只回 null（歌詞頁照沒有節拍畫）。
 */
const fs = require('fs');
const path = require('path');
const { endianness } = require('os');
const crypto = require('crypto');
const { spawn, waitForTermination } = require('../utils/owned-process');

const SAMPLE_RATE = 22050;
const RATE = 50;              // 能量／起音的取樣率（跟引擎一樣）
const FORMAT_VERSION = 1;
const MAX_SECONDS = 20 * 60;
const TIMEOUT_MS = 90 * 1000;
const inflight = new Map();
const NATIVE_LITTLE_ENDIAN = endianness() === 'LE';

/** 引擎 J.analyzeAudio 的核心（輸入單聲道 PCM），回傳 { bpm, beats, energyRate, energy(0–255) } */
function analyzePcm(mono, sr) {
  const len = mono.length;
  const duration = len / sr;
  const hop = Math.round(sr / RATE), n = Math.floor(len / hop);
  if (n < RATE * 4) return null;
  const energy = new Float32Array(n), flux = new Float32Array(n);
  let prevHP = 0, prevX = 0;
  for (let f = 0; f < n; f++) {
    let e = 0, eh = 0;
    for (let i = f * hop, end = Math.min(len, (f + 1) * hop); i < end; i++) {
      const x = mono[i]; e += x * x;
      const hp = 0.92 * (prevHP + x - prevX); prevHP = hp; prevX = x; eh += hp * hp;
    }
    energy[f] = Math.sqrt(e / hop);
    flux[f] = Math.sqrt(eh / hop);
  }
  const onset = new Float32Array(n);
  for (let f = 1; f < n; f++) {
    const cur = Math.log(1e-4 + flux[f]);
    let m = 0, k = 0; for (let j = Math.max(0, f - 4); j < f; j++) { m += Math.log(1e-4 + flux[j]); k++; }
    onset[f] = Math.max(0, cur - m / Math.max(1, k));
  }
  const minLag = Math.round(RATE * 60 / 180), maxLag = Math.round(RATE * 60 / 70);
  const raw = [], scores = [];
  let best = 0, bestLag = Math.round(RATE * 0.5);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0; for (let f = lag; f < n; f++) s += onset[f] * onset[f - lag];
    raw[lag] = s;
    const bpm = 60 * RATE / lag;
    const w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 125) / 0.7, 2));
    scores[lag] = s * w;
    if (scores[lag] > best) { best = scores[lag]; bestLag = lag; }
  }
  if (!(best > 0)) return null;
  const refine = (lag) => {
    if (scores[lag - 1] == null || scores[lag + 1] == null) return lag;
    const a = scores[lag - 1], b = scores[lag], c = scores[lag + 1];
    const d = a - 2 * b + c; return d !== 0 ? lag + 0.5 * (a - c) / d : lag;
  };
  const phaseOf = (lagF) => {
    let bestPh = 0, bestPS = -1;
    for (let ph = 0; ph < lagF; ph += 0.5) {
      let s = 0, c = 0; for (let t = ph; t < n; t += lagF) { s += onset[Math.round(t)] || 0; c++; }
      s /= Math.max(1, c);
      if (s > bestPS) { bestPS = s; bestPh = ph; }
    }
    return { ph: bestPh, score: bestPS };
  };
  let lagF = refine(bestLag);
  // pickOctave：一半的 lag（兩倍速）若同樣強、且每拍平均起音更集中，就用它；反之亦然
  const alt = [bestLag * 2, Math.round(bestLag / 2)].filter((l) => l >= minLag && l <= maxLag && raw[l] > raw[bestLag] * 0.8);
  let ph = phaseOf(lagF);
  for (const l of alt) {
    const lf = refine(l), p2 = phaseOf(lf);
    // 慢一倍的拍格（l > bestLag）只在每拍的起音明顯更強時才換，避免把正常速度的歌判成半速
    const gain = l > bestLag ? 1.35 : 1.15;
    if (p2.score > ph.score * gain) { lagF = lf; ph = p2; }
  }
  // 拍格微調（引擎沒有）：自相關的 lag 只精確到 1/50 秒附近，等距拍格排到歌尾會漂掉一兩百毫秒。
  // 每一拍在 ±12% 拍長內找起音的重心，用夠強的那些拍做最小平方直線擬合，重算拍長與相位；做兩輪。
  // 長歌：拍長差 0.4% 排到 4 分鐘就差一拍多，先用「多拍距離」的自相關把拍長找準（第 k 拍的 lag＝k×拍長，
  // 用線性內插取分數 lag，k 取到 16 拍讓誤差除以 16），再求相位。
  {
    // 只走有起音的格子：左側乘數是 0 時不必內插。維持逐格由早到晚的加總順序。
    const active = new Uint32Array(n);
    let count = 0;
    for (let f = 0; f < n; f++) if (onset[f] !== 0) active[count++] = f;
    let bestP = lagF, bestS = -1;
    for (let cand = lagF * 0.985; cand <= lagF * 1.015; cand += lagF * 0.0005) {
      let s = 0;
      for (const k of [4, 8, 16]) {
        const L = cand * k;
        for (let j = 0; j < count; j++) {
          const f = active[j], x = f - L;
          if (x < 0) continue;
          const i = Math.floor(x), fr = x - i;
          if (i + 1 < n) s += onset[f] * (onset[i] * (1 - fr) + onset[i + 1] * fr);
        }
      }
      if (s > bestS) { bestS = s; bestP = cand; }
    }
    if (Math.abs(bestP - lagF) > 1e-6) { lagF = bestP; ph = phaseOf(lagF); }
  }
  let period = lagF / RATE, phase0 = ph.ph / RATE;
  let onsetMax = 0; for (let f = 0; f < n; f++) if (onset[f] > onsetMax) onsetMax = onset[f];
  for (let iter = 0; iter < 2; iter++) {
    const xs = [], ys = [];
    const win = Math.max(1, Math.round(period * RATE * 0.12));
    for (let i = 0; phase0 + i * period < duration; i++) {
      const c = Math.round((phase0 + i * period) * RATE);
      let s = 0, m = 0, peak = 0;
      for (let f = Math.max(0, c - win); f <= Math.min(n - 1, c + win); f++) { const v = onset[f]; if (v > peak) peak = v; s += v; m += v * f; }
      if (peak < onsetMax * 0.25 || s <= 0) continue;
      xs.push(i); ys.push(m / s / RATE);
    }
    if (xs.length < 8) break;
    const mx = xs.reduce((a, v) => a + v, 0) / xs.length, my = ys.reduce((a, v) => a + v, 0) / ys.length;
    let sxy = 0, sxx = 0; for (let k = 0; k < xs.length; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) ** 2; }
    const slope = sxy / sxx;
    if (!(slope > period * 0.9 && slope < period * 1.1)) break;
    period = slope; phase0 = my - slope * mx;
    while (phase0 - period >= 0) phase0 -= period;
    while (phase0 < 0) phase0 += period;
  }
  const beats = [];
  for (let t = phase0; t < duration; t += period) beats.push(+t.toFixed(4));
  const sorted = energy.slice().sort();
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const e8 = new Array(n);
  for (let f = 0; f < n; f++) e8[f] = Math.round(Math.min(1, energy[f] / p95) * 255);
  return { bpm: Math.round(60 / period * 10) / 10, beats, energyRate: RATE, energy: e8, duration: +duration.toFixed(3) };
}

function cachePathFor(cacheDir, sourcePath) {
  const key = crypto.createHash('sha1').update(path.resolve(sourcePath)).digest('hex');
  return path.join(cacheDir, `${key}.json`);
}
function sourceStamp(sourcePath) {
  const st = fs.statSync(sourcePath);
  return { size: st.size, mtimeMs: Math.round(st.mtimeMs) };
}
function readCache(cacheFile, stamp) {
  try {
    const data = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (data && data.v === FORMAT_VERSION && data.size === stamp.size && data.mtimeMs === stamp.mtimeMs && Array.isArray(data.beats)) return data;
  } catch (_) { /* 沒有快取或壞掉 → 重算 */ }
  return null;
}

function decodeMono(sourcePath, ffmpegPath, { reportSpawnError = false } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0, aborted = false;
    const limit = MAX_SECONDS * SAMPLE_RATE * 4;
    let child;
    try {
      child = spawn(ffmpegPath, ['-hide_banner', '-nostats', '-i', sourcePath, '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-'],
        { env: process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (error) {
      // The shared manager stops accepting queued decodes during app shutdown.
      if (error?.code === 'IMPORT_CANCELLED') { resolve(null); return; }
      throw error;
    }
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stdout.on('data', (c) => {
      if (aborted) return;
      total += c.length;
      if (total > limit) { aborted = true; child.kill(); return; }
      chunks.push(c);
    });
    child.on('error', async (err) => {
      clearTimeout(timer);
      if (await waitForTermination(child)) { resolve(null); return; }
      // 調性分析需要區分執行檔無法啟動和音檔解碼失敗。
      if (reportSpawnError) reject(err);
      else resolve(null);
    });
    child.on('close', async (code) => {
      clearTimeout(timer);
      const termination = await waitForTermination(child);
      // A managed stop is not a complete PCM result, even if the child exits zero.
      if (termination || aborted || code !== 0) { resolve(null); return; }
      const n = Math.floor(total / 4);
      const buf = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, n * 4);
      // FFmpeg emits f32le. On aligned little-endian hosts, retain one
      // PCM buffer instead of expanding the same track into a second array.
      if (NATIVE_LITTLE_ENDIAN && buf.byteOffset % 4 === 0) {
        resolve(new Float32Array(buf.buffer, buf.byteOffset, n));
        return;
      }
      const mono = new Float32Array(n);
      for (let i = 0; i < n; i++) mono[i] = buf.readFloatLE(i * 4);
      resolve(mono);
    });
  });
}

// 節拍與後景頻譜都唯讀同一規格的 PCM。只合併同一條工作佇列中、同一版檔案尚未結束的解碼，
// 不保留整首 PCM 跨請求使用。調性分析另外有錯誤回報/取消規則，不走這裡。
const pendingVisualDecodes = new WeakMap();
function pcmRevision(sourcePath, stamp) {
  try {
    const st = fs.statSync(sourcePath, { bigint: true });
    if (!st.isFile() || Number(st.size) !== stamp.size || Math.round(Number(st.mtimeNs) / 1e6) !== stamp.mtimeMs) return null;
    return [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':');
  } catch (_) { return null; }
}
function queueVisualPcm(sourcePath, bin, runQueued, stamp, decode) {
  if (!runQueued) return decode();
  const own = () => runQueued(decode);
  const rev = pcmRevision(sourcePath, stamp);
  if (!rev) return own();
  let jobs = pendingVisualDecodes.get(runQueued);
  if (!jobs) { jobs = new Map(); pendingVisualDecodes.set(runQueued, jobs); }
  const key = JSON.stringify([path.resolve(sourcePath), bin, rev]);
  const prev = jobs.get(key);
  // 原本各有一次獨立解碼。前一工作失敗或音檔已被替換，排入自己的工作，不借用錯版／空資料。
  if (prev) return prev.then((pcm) => pcm?.length > 0 && pcmRevision(sourcePath, stamp) === rev ? pcm : own(), own);
  const task = Promise.resolve(own()).finally(() => jobs.delete(key));
  jobs.set(key, task);
  return task;
}

/** 取得某個音檔的節拍與音量。runQueued 由呼叫端注入（AudioProcessor.runFfmpegQueued）。 */
async function getBeatmap(sourcePath, { cacheDir, runQueued, ffmpegPath, log } = {}) {
  if (!sourcePath || !fs.existsSync(sourcePath)) return null;
  const stamp = sourceStamp(sourcePath);
  const cacheFile = cachePathFor(cacheDir, sourcePath);
  const cached = readCache(cacheFile, stamp);
  if (cached) return cached;
  if (inflight.has(sourcePath)) return inflight.get(sourcePath);
  const job = (async () => {
    const started = Date.now();
    const bin = ffmpegPath || require('./ffmpeg-provider').getFfmpegPath();
    const mono = await queueVisualPcm(sourcePath, bin, runQueued, stamp, () => decodeMono(sourcePath, bin));
    const decodedMs = Date.now() - started;
    const res = mono ? analyzePcm(mono, SAMPLE_RATE) : null;
    if (!res) { if (log) log.warn(`節拍分析失敗（不影響播放）: ${path.basename(sourcePath)}`); return null; }
    const data = { v: FORMAT_VERSION, ...stamp, ...res, ms: { decode: decodedMs, total: Date.now() - started } };
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFile, JSON.stringify(data));
    } catch (err) { if (log) log.warn(`節拍快取寫入失敗: ${err.message}`); }
    if (log && log.perf) log.perf('beat-analysis', Date.now() - started, { beats: res.beats.length, bpm: res.bpm });
    return data;
  })().finally(() => inflight.delete(sourcePath));
  inflight.set(sourcePath, job);
  return job;
}

module.exports = { queueVisualPcm, analyzePcm, getBeatmap, cachePathFor, decodeMono, SAMPLE_RATE, MAX_SECONDS, RATE };
