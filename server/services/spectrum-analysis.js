/**
 * 歌曲頻譜（後景層的「音波背景」用：圓環、底部波浪、鏡射長條）
 *
 * - OBS 的歌詞頁沒有聲音（音訊只在面板播），所以不能在頁面裡即時分析；跟節拍分析（beat-analysis.js）走同一條路：
 *   伺服器用內建 ffmpeg 把整首解成單聲道 PCM、算一次、寫快取，歌詞後景頁照播放時間取用。
 *   所有後景頁（OBS、Spout、面板預覽）拿到同一份資料，畫面只跟播放時間有關，變速、跳轉都不必另外處理。
 * - 內容：每秒 RATE 格、每格 BANDS 個頻帶（FMIN–FMAX 對數等分），每個值 0–255。
 *   先取 dB，再以「每個頻帶自己的高百分位」當滿格，往下 RANGE_DB 當零；頻帶的滿格不低於整首滿格往下 FLOOR_DB，
 *   免得幾乎沒聲音的高頻帶被放大成滿格的雜訊。這樣不管歌的響度與頻率分布，畫面上每個頻帶都會動。
 * - 格式是二進位（4 分鐘的歌約 460 KB，JSON 陣列會大三倍）：32 位元組檔頭＋frames×bands 位元組。
 *   檔頭：'ESP1'｜bands u16｜rate u16｜frames u32｜來源 size f64｜來源 mtimeMs f64｜保留 4。
 *   快取檔與 HTTP 回應是同一份位元組。
 * - 純分析、不改動音檔；任何失敗都只回 null（後景照沒有音波畫）。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FFT = require('fft.js');
const { queueVisualPcm, decodeMono, SAMPLE_RATE } = require('./beat-analysis');

const MAGIC = 'ESP1';
const HEADER_BYTES = 32;
const RATE = 40;            // 每秒格數（畫面端再做內插與平滑）
const BANDS = 48;
const FFT_SIZE = 2048;
const FMIN = 40;
const FMAX = 10000;
const RANGE_DB = 42;        // 每個頻帶從滿格往下多少 dB 算零
const FLOOR_DB = 34;        // 頻帶的滿格最多比整首滿格低多少 dB
const inflight = new Map();
const FRAMES_PER_TURN = 32;
const BANDS_PER_TURN = 4;
let spectrumJobTail = Promise.resolve();

/** 各頻帶涵蓋的 FFT bin 範圍 [lo, hi)；低頻的頻帶比一個 bin 還窄時至少取一個 bin */
function bandEdges(sr) {
  const binHz = sr / FFT_SIZE;
  const top = Math.min(FMAX, sr / 2 * 0.96);
  const edges = [];
  for (let b = 0; b < BANDS; b++) {
    const f0 = FMIN * Math.pow(top / FMIN, b / BANDS);
    const f1 = FMIN * Math.pow(top / FMIN, (b + 1) / BANDS);
    const lo = Math.max(1, Math.round(f0 / binHz));
    const hi = Math.max(lo + 1, Math.round(f1 / binHz));
    edges.push([lo, Math.min(FFT_SIZE / 2, hi)]);
  }
  return edges;
}

function percentile(sortedValues, q) {
  if (!sortedValues.length) return 0;
  return sortedValues[Math.min(sortedValues.length - 1, Math.floor(sortedValues.length * q))];
}

/** 輸入單聲道 PCM，回傳 { bands, rate, frames, data: Uint8Array(frames×bands) } */
function* spectrumSteps(mono, sr) {
  const hop = Math.round(sr / RATE);
  const frames = Math.floor(mono.length / hop);
  if (frames < RATE * 2) return null;
  // 單聲道是實數，48 個頻帶只會讀正頻率；不計算用不到的鏡像半邊。
  const fft = new FFT(FFT_SIZE);
  const win = new Float64Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT_SIZE - 1));
  const edges = bandEdges(sr);
  const windowed = new Float64Array(FFT_SIZE);
  const transformed = new Float64Array(FFT_SIZE * 2); // fft.js 使用交錯的實部／虛部
  const db = new Float32Array(frames * BANDS);
  const half = FFT_SIZE / 2;
  for (let f = 0; f < frames; f++) {
    // 視窗中心對在這一格的時間上（畫面拿第 f 格當 t = f / RATE）
    const start = f * hop - half;
    for (let i = 0; i < FFT_SIZE; i++) {
      const s = start + i;
      windowed[i] = s >= 0 && s < mono.length ? mono[s] * win[i] : 0;
    }
    fft.realTransform(transformed, windowed);
    for (let b = 0; b < BANDS; b++) {
      const [lo, hi] = edges[b];
      let power = 0;
      for (let k = lo; k < hi; k++) {
        const re = transformed[2 * k];
        const im = transformed[2 * k + 1];
        power += re * re + im * im;
      }
      db[f * BANDS + b] = 10 * Math.log10(power / (hi - lo) + 1e-12);
    }
    if ((f + 1) % FRAMES_PER_TURN === 0) yield;
  }
  // 每個頻帶的滿格＝自己的 98.5 百分位；整首的滿格＝各頻帶滿格裡最大的那個
  const refs = new Float32Array(BANDS);
  const column = new Float32Array(frames);
  let top = -Infinity;
  for (let b = 0; b < BANDS; b++) {
    for (let f = 0; f < frames; f++) column[f] = db[f * BANDS + b];
    refs[b] = percentile(Float32Array.from(column).sort(), 0.985);
    if (refs[b] > top) top = refs[b];
    if ((b + 1) % BANDS_PER_TURN === 0) yield;
  }
  if (!(top > -100)) return null; // 整首都是靜音
  const data = new Uint8Array(frames * BANDS);
  for (let b = 0; b < BANDS; b++) {
    const ref = Math.max(refs[b], top - FLOOR_DB);
    for (let f = 0; f < frames; f++) {
      const v = (db[f * BANDS + b] - (ref - RANGE_DB)) / RANGE_DB;
      data[f * BANDS + b] = v <= 0 ? 0 : (v >= 1 ? 255 : Math.round(v * 255));
    }
  }
  return { bands: BANDS, rate: RATE, frames, data };
}

function analyzeSpectrum(mono, sr) {
  const steps = spectrumSteps(mono, sr);
  let step;
  do { step = steps.next(); } while (!step.done);
  return step.value;
}

async function analyzeSpectrumCooperatively(mono, sr) {
  for (const steps = spectrumSteps(mono, sr);;) {
    const step = steps.next();
    if (step.done) return step.value;
    // 讓播放、Socket 和其他 HTTP 請求有機會先處理；每幀與輸出仍完全相同。
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function encode(result, stamp) {
  const buf = Buffer.alloc(HEADER_BYTES + result.data.length);
  buf.write(MAGIC, 0, 'ascii');
  buf.writeUInt16LE(result.bands, 4);
  buf.writeUInt16LE(result.rate, 6);
  buf.writeUInt32LE(result.frames, 8);
  buf.writeDoubleLE(stamp.size, 12);
  buf.writeDoubleLE(stamp.mtimeMs, 20);
  Buffer.from(result.data.buffer, result.data.byteOffset, result.data.length).copy(buf, HEADER_BYTES);
  return buf;
}

/** 檢查位元組是不是一份完整的頻譜；stamp 有給就一併比對來源檔 */
function isValid(buf, stamp) {
  if (!Buffer.isBuffer(buf) || buf.length < HEADER_BYTES || buf.toString('ascii', 0, 4) !== MAGIC) return false;
  const bands = buf.readUInt16LE(4), rate = buf.readUInt16LE(6), frames = buf.readUInt32LE(8);
  if (bands !== BANDS || rate !== RATE || buf.length !== HEADER_BYTES + frames * bands) return false;
  return !stamp || (buf.readDoubleLE(12) === stamp.size && buf.readDoubleLE(20) === stamp.mtimeMs);
}

function cachePathFor(cacheDir, sourcePath) {
  const key = crypto.createHash('sha1').update(path.resolve(sourcePath)).digest('hex');
  return path.join(cacheDir, `${key}.bin`);
}

/** 取得某個音檔的頻譜（Buffer，可直接當 HTTP 回應）。runQueued 由呼叫端注入（AudioProcessor.runFfmpegQueued）。 */
async function getSpectrum(sourcePath, { cacheDir, runQueued, ffmpegPath, log } = {}) {
  if (!sourcePath || !fs.existsSync(sourcePath)) return null;
  const st = fs.statSync(sourcePath);
  const stamp = { size: st.size, mtimeMs: Math.round(st.mtimeMs) };
  const cacheFile = cachePathFor(cacheDir, sourcePath);
  try {
    const cached = fs.readFileSync(cacheFile);
    if (isValid(cached, stamp)) return cached;
  } catch (_) { /* 沒有快取或壞掉 → 重算 */ }
  if (inflight.has(sourcePath)) return inflight.get(sourcePath);
  // 限制頻譜分析同時只留一首解碼後的 PCM；不占住共用的 ffmpeg 工作槽做 FFT。
  const job = spectrumJobTail.then(async () => {
    const started = Date.now();
    const bin = ffmpegPath || require('./ffmpeg-provider').getFfmpegPath();
    const mono = await queueVisualPcm(sourcePath, bin, runQueued, stamp, () => decodeMono(sourcePath, bin));
    const result = mono ? await analyzeSpectrumCooperatively(mono, SAMPLE_RATE) : null;
    if (!result) { if (log) log.warn(`頻譜分析失敗（不影響播放）: ${path.basename(sourcePath)}`); return null; }
    const buf = encode(result, stamp);
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFile, buf);
    } catch (err) { if (log) log.warn(`頻譜快取寫入失敗: ${err.message}`); }
    if (log && log.perf) log.perf('spectrum-analysis', Date.now() - started, { frames: result.frames });
    return buf;
  }).finally(() => inflight.delete(sourcePath));
  spectrumJobTail = job.then(() => undefined, () => undefined);
  inflight.set(sourcePath, job);
  return job;
}

module.exports = { analyzeSpectrum, getSpectrum, encode, isValid, cachePathFor, HEADER_BYTES, RATE, BANDS };
