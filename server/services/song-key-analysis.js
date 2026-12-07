const FFT = require('fft.js');

// Temperley (2004), “Bayesian Models of Musical Structure and Cognition”, 表 1 的 Kostka–Payne 語料分布。
// 曾與 Krumhansl–Kessler 探測音評分平均，並加權開頭結尾、屬到主終止與音階符合度；
// 以流行歌整首實測，那些加權會把判定推向屬調（淡出、結尾停在屬和弦、最後一段升調），
// 只用這組輪廓時流行歌與古典曲都不比原本差，因此只保留整首的音高分布。
const PROFILES = {
  major: [0.748, 0.060, 0.488, 0.082, 0.670, 0.460, 0.096, 0.715, 0.104, 0.366, 0.057, 0.400],
  minor: [0.712, 0.084, 0.474, 0.618, 0.049, 0.460, 0.105, 0.747, 0.404, 0.067, 0.133, 0.330],
};
const SEGMENT_SECONDS = 10;
const LOCAL_KEY_SECONDS = 5;
const MIN_PITCHED_SECONDS = 2;
// 分數為輪廓相關性與低音占比的混合值，差距是判別門檻，不能解讀為機率。
const RELATIVE_GAP = 0.06;
const MIN_PROFILE_SCORE = 0.49;
const HIGH_GAP = 0.08;
const MODULATION_GAP = 0.07;
const MIN_MODULATION_SECONDS = 30;
const MIN_TAIL_MODULATION_SECONDS = 40;
const MIN_TAIL_PITCHED_SECONDS = 30;
const TAIL_BRIDGE_GAP = 0.05;

const chroma = () => new Float64Array(12);
const sum = (values) => values.reduce((total, value) => total + value, 0);
const pcOf = (note) => ((note % 12) + 12) % 12;

function unitCentered(values) {
  const mean = sum(values) / values.length;
  const centered = values.map((v) => v - mean);
  const norm = Math.hypot(...centered);
  return centered.map((v) => norm ? v / norm : 0);
}

const normalizedProfiles = Object.entries(PROFILES).map(([mode, profile]) => [mode, unitCentered(profile)]);

function summarize() {
  return { bass: chroma(), middle: chroma(), frames: 0 };
}

function rank({ bass, middle }) {
  const totalBass = sum(bass);
  const totalMiddle = sum(middle);
  // 分別正規化，再給中頻和聲 70%、低音 30%。沒有某一頻帶時由另一頻帶提供證據。
  const distribution = middle.map((value, pc) =>
    (totalMiddle ? 0.7 * value / totalMiddle : 0) + (totalBass ? 0.3 * bass[pc] / totalBass : 0));
  const centered = unitCentered(distribution);
  const candidates = [];
  for (const [mode, profile] of normalizedProfiles) {
    for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
      // Pearson 相關係數，再以低音主音的占比加權，幫助區分關係大小調。分數絕對值至多 1。
      const correlation = profile.reduce((score, weight, i) => score + weight * centered[(i + tonicPc) % 12], 0);
      const tonicBass = totalBass ? bass[tonicPc] / totalBass : 0;
      candidates.push({ tonicPc, mode, score: 0.8 * correlation + 0.2 * tonicBass });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function countPitchClasses({ bass, middle }) {
  const totals = middle.map((value, pc) => value + bass[pc]);
  const peak = Math.max(...totals);
  return peak > 0 ? totals.filter((value) => value >= 0.12 * peak).length : 0;
}

function hasPitchVariety(summary, minimum = 3) {
  return countPitchClasses(summary) >= minimum;
}

function spectralPeaks(power, binHz) {
  const first = Math.ceil(45 / binHz);
  const last = Math.min(power.length - 2, Math.floor(4500 / binHz));
  let total = 0;
  let strongest = 0;
  for (let k = 1; k <= last; k++) {
    total += power[k];
    if (k >= first) strongest = Math.max(strongest, power[k]);
  }
  const peaks = [];
  for (let k = first; k <= last; k++) {
    const center = power[k];
    if (center <= strongest * 0.006 || center <= power[k - 1] || center <= power[k + 1]) continue;
    peaks.push({ k, energy: power[k - 1] + center + power[k + 1] });
  }
  peaks.sort((a, b) => b.energy - a.energy);
  peaks.length = Math.min(peaks.length, 24);
  // 寬頻噪音與打擊瞬變的能量通常分散在個別峰值之外。
  if (sum(peaks.map(({ energy }) => energy)) < 0.55 * total) return [];
  return peaks.map(({ k, energy }) => {
    // 峰值左右一格做對數拋物線內插，減少 FFT 格點對低音與偏音估算的影響。
    const left = Math.log(power[k - 1] || Number.MIN_VALUE);
    const right = Math.log(power[k + 1] || Number.MIN_VALUE);
    const offset = 0.5 * (left - right) / (left + right - 2 * Math.log(power[k]));
    const hz = (k + offset) * binHz;
    return { note: 69 + 12 * Math.log2(hz / 440), hz, energy };
  });
}

function accumulate(frame, tuning, segment, localWindow) {
  const bass = chroma();
  const middle = chroma();
  for (const { note, hz, energy } of frame) {
    const adjusted = note - tuning;
    const rounded = Math.round(adjusted);
    const distance = Math.abs(adjusted - rounded);
    if (distance > 0.32) continue;
    const weight = energy ** 0.5 * (1 - distance);
    const band = hz < 180 ? bass : middle;
    band[pcOf(rounded)] += weight;
  }
  const bassTotal = sum(bass);
  const middleTotal = sum(middle);
  if (!bassTotal && !middleTotal) return null;
  for (let pc = 0; pc < 12; pc++) {
    if (bassTotal) bass[pc] /= bassTotal;
    if (middleTotal) middle[pc] /= middleTotal;
  }
  const evidence = { bass, middle, frames: 1 };
  addSummary(segment, evidence);
  addSummary(localWindow, evidence);
}

function addSummary(target, source) {
  for (let pc = 0; pc < 12; pc++) {
    target.bass[pc] += source.bass[pc];
    target.middle[pc] += source.middle[pc];
  }
  target.frames += source.frames;
}

function isCloselyRelated(key, reference) {
  const fourthOrFifth = [5, 7].includes(pcOf(key.tonicPc - reference.tonicPc));
  if (key.mode === reference.mode) return key.tonicPc === reference.tonicPc || fourthOrFifth;
  // 以關係大調換算調號，同調號及相差一個升降記號的調都屬近關係調。
  return [0, 5, 7].includes(pcOf(relativeMajorPc(key) - relativeMajorPc(reference)))
    || key.tonicPc === reference.tonicPc || fourthOrFifth;
}

function sameKey(a, b) {
  return a?.tonicPc === b.tonicPc && a.mode === b.mode;
}

function isStrongModulationWindow(window) {
  return window?.key?.score >= MIN_PROFILE_SCORE && window.gap >= MODULATION_GAP;
}

function sustainedTailKey(windows, mainKey) {
  // 只有曲終連續缺乏足夠音高資訊的窗，可視為尾奏或留白。
  const end = windows.findLastIndex(({ key }) => key);
  const last = windows[end];
  if (!isStrongModulationWindow(last) || isCloselyRelated(last.key, mainKey)) return null;

  let strongSeconds = 0;
  let pitchedSeconds = 0;
  let usedBridge = false;
  for (let i = end; i >= 0; i--) {
    const window = windows[i];
    if (!sameKey(window.key, last.key) || window.key.score < MIN_PROFILE_SCORE) break;
    if (!isStrongModulationWindow(window)) {
      const before = windows[i - 1];
      // 夾在同調強窗之間的一個弱窗可接續，但不提供持續時間。
      if (usedBridge || window.gap < TAIL_BRIDGE_GAP || !isStrongModulationWindow(before)
          || !sameKey(before.key, last.key)) break;
      usedBridge = true;
      continue;
    }
    strongSeconds += window.span;
    pitchedSeconds += Math.min(window.pitchedSeconds, window.span);
    if (strongSeconds >= MIN_TAIL_MODULATION_SECONDS && pitchedSeconds >= MIN_TAIL_PITCHED_SECONDS) return last.key;
  }
  return null;
}

function relativeMajorPc(key) {
  return pcOf(key.tonicPc + (key.mode === 'minor' ? 3 : 0));
}

function localKeyEvidence(summary, pitchedSeconds) {
  const candidates = rank(summary);
  const best = candidates[0];
  const signature = relativeMajorPc(best);
  const scores = new Float64Array(12).fill(-Infinity);
  for (const candidate of candidates) {
    const pc = relativeMajorPc(candidate);
    scores[pc] = Math.max(scores[pc], candidate.score);
  }
  const runnerUp = candidates.find((candidate) => relativeMajorPc(candidate) !== signature);
  return {
    signature, scores, score: best.score, margin: best.score - runnerUp.score,
    pitchedSeconds, pitchClasses: countPitchClasses(summary),
  };
}

function hasTerminalReturn(ending, oldSignature, newSignature) {
  return ending.some((window) => window.pitchedSeconds >= 2.5 && window.pitchClasses >= 4
    && window.signature === oldSignature && window.margin >= MODULATION_GAP
    && window.score - window.scores[newSignature] >= 0.12);
}

function hasLocalTailShift(windows, local, end, duration) {
  const half = 4; // 四個五秒窗，供轉調前後各自驗證。
  const pair = half * 2;
  if (end < pair * 2) return false;

  const summarizeRange = (from, to) => {
    const combined = summarize();
    let pitchedSeconds = 0;
    for (let i = from; i < to; i++) {
      addSummary(combined, windows[i]);
      pitchedSeconds += Math.min(local[i].pitchedSeconds, LOCAL_KEY_SECONDS);
    }
    return localKeyEvidence(combined, pitchedSeconds);
  };
  const last = summarizeRange(end - half, end);
  const ending = local.slice(end - 2, end);
  const firstCut = Math.max(pair, Math.ceil(0.4 * duration / LOCAL_KEY_SECONDS));
  for (let cut = firstCut; cut <= end - pair; cut++) {
    const before = summarizeRange(cut - pair, cut);
    const after = summarizeRange(cut, end);
    const oldKey = before.signature;
    const newKey = after.signature;
    if (oldKey === newKey || hasTerminalReturn(ending, oldKey, newKey)) continue;
    if (Math.min(before.score, after.score) < MIN_PROFILE_SCORE || before.margin < 0.055
        || before.pitchedSeconds < 18 || before.pitchClasses < 4 || after.pitchClasses < 4) continue;

    const first = summarizeRange(cut, cut + half);
    if (first.pitchClasses < 4 || last.pitchClasses < 4
        || first.pitchedSeconds < 10 || last.pitchedSeconds < 10) continue;

    // 四、五度的調號只差一個升降記號，要求雙向分差更大。
    const nearBonus = [5, 7].includes(pcOf(newKey - oldKey)) ? 0.025 : 0;
    const separation = Math.min(before.score - before.scores[newKey], after.score - after.scores[oldKey]);
    if (separation < 0.09 + nearBonus) continue;

    const favorsNew = (window, margin, distance) => window.scores[newKey] - window.scores[oldKey] >= margin
      && window.score - window.scores[newKey] <= distance;
    if (!favorsNew(first, 0.055, 0.085) || !favorsNew(last, 0.055, 0.085)) continue;
    if (!local.slice(cut, cut + 2).some((window) => window.pitchClasses >= 3
      && favorsNew(window, 0.055, 0.085))) continue;

    const earlier = summarizeRange(cut - pair, cut - half);
    const later = summarizeRange(cut - half, cut);
    if ([earlier, later].some((window) => window.scores[oldKey] - window.scores[newKey] < 0.015)) continue;

    let support = 0;
    for (let i = cut; i < end; i++) {
      if (local[i].pitchClasses >= 3 && favorsNew(local[i], 0.035, 0.11)) {
        support += Math.min(local[i].pitchedSeconds, LOCAL_KEY_SECONDS);
      }
    }
    if (support < 32) continue;

    // 尾段總分接近時，要求兩個局部區間一致，並有更長、更明確的調性證據。
    if (after.margin >= 0.055 || (after.margin >= 0.03 && before.margin >= 0.12
        && first.signature === newKey && last.signature === newKey && support >= 40
        && separation >= 0.16 + nearBonus)) return true;
  }
  return false;
}


function hasModulation(segments, localWindows, mainKey, secondsPerFrame, duration) {
  const windows = segments.map((segment, index) => {
    const pitchedSeconds = segment.frames * secondsPerFrame;
    // 十秒窗須有至少六秒音高與四個明顯音級，持續單一三和弦不足以建立新調。
    const [key, next] = pitchedSeconds >= 6 && hasPitchVariety(segment, 4) ? rank(segment) : [];
    return { key, gap: key ? key.score - next.score : 0, pitchedSeconds,
      span: Math.min(SEGMENT_SECONDS, duration - index * SEGMENT_SECONDS) };
  });

  // 歌曲中段保持連續至少三十秒且達全曲四分之一的門檻。
  const minSeconds = Math.max(MIN_MODULATION_SECONDS, duration / 4);
  let previous;
  let runSeconds = 0;
  for (const window of windows) {
    const { key, span } = window;
    if (!isStrongModulationWindow(window) || isCloselyRelated(key, mainKey)) {
      previous = undefined;
      runSeconds = 0;
      continue;
    }
    if (!sameKey(previous, key)) runSeconds = 0;
    previous = key;
    runSeconds += span;
    if (runSeconds >= minSeconds) return true;
  }
  const tailKey = sustainedTailKey(windows, mainKey);
  if (!tailKey && localWindows.length < 16) return false;
  const local = localWindows.map((window) => localKeyEvidence(window, window.frames * secondsPerFrame));
  const end = local.findLastIndex((window) => window.pitchedSeconds >= 2.5) + 1;
  const ending = local.slice(Math.max(0, end - 2), end);
  if (tailKey && !hasTerminalReturn(ending, relativeMajorPc(mainKey), relativeMajorPc(tailKey))) return true;
  return hasLocalTailShift(localWindows, local, end, duration);
}

function* analysisSteps(pcm, sampleRate) {
  const empty = { tonicPc: 0, mode: 'major', confidence: 'none', alternatives: [],
    relativeAmbiguous: false, modulation: false, tuningCents: 0, analyzedSeconds: 0 };
  if (!Number.isFinite(sampleRate) || sampleRate < 1000 || pcm.length / sampleRate < MIN_PITCHED_SECONDS) return empty;

  // 約 0.37 秒的 Hann 窗保留低音解析度，每約 0.093 秒取一幀。
  const size = 2 ** Math.round(Math.log2(sampleRate * 8192 / 22050));
  const hop = Math.round(sampleRate * 2048 / 22050);
  const fft = new FFT(size);
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
  const windowed = new Float64Array(size);
  const transformed = new Float64Array(size * 2);
  const power = new Float64Array(size / 2);
  const frames = [];
  let tuningX = 0;
  let tuningY = 0;
  let tuningWeight = 0;
  for (let center = Math.floor(hop / 2), n = 0; center < pcm.length; center += hop, n++) {
    const start = center - size / 2;
    let energy = 0;
    for (let i = 0; i < size; i++) {
      windowed[i] = (pcm[start + i] || 0) * window[i];
      energy += windowed[i] ** 2;
    }
    if (energy > size * 1e-8) {
      // 實值輸入只需要正頻率；調性分析不讀鏡像負頻譜。
      fft.realTransform(transformed, windowed);
      for (let k = 0; k < power.length; k++) {
        power[k] = transformed[2 * k] ** 2 + transformed[2 * k + 1] ** 2;
      }
      const peaks = spectralPeaks(power, sampleRate / size);
      if (peaks.length) {
        frames.push({ center, peaks });
        // 用圓形平均把 ±50 cents 視為相鄰，避免接近半音邊界時互相抵消。
        for (const { note, hz, energy: peakEnergy } of peaks) {
          if (hz < 100 || hz > 2000) continue;
          const angle = (note - Math.round(note)) * 2 * Math.PI;
          const weight = Math.sqrt(peakEnergy / peaks[0].energy);
          tuningX += Math.cos(angle) * weight;
          tuningY += Math.sin(angle) * weight;
          tuningWeight += weight;
        }
      }
    }
    if ((n + 1) % 8 === 0) yield;
  }
  const tuning = Math.hypot(tuningX, tuningY) > 0.25 * tuningWeight
    ? Math.atan2(tuningY, tuningX) / (2 * Math.PI) : 0;

  const segments = Array.from({ length: Math.ceil(pcm.length / sampleRate / SEGMENT_SECONDS) }, summarize);
  const localWindows = Array.from({ length: Math.ceil(pcm.length / sampleRate / LOCAL_KEY_SECONDS) }, summarize);
  for (let i = 0; i < frames.length; i++) {
    const { center, peaks } = frames[i];
    const second = center / sampleRate;
    accumulate(peaks, tuning, segments[Math.floor(second / SEGMENT_SECONDS)],
      localWindows[Math.floor(second / LOCAL_KEY_SECONDS)]);
    if ((i + 1) % 64 === 0) yield;
  }

  const global = summarize();
  const secondsPerFrame = hop / sampleRate;
  for (const segment of segments) {
    // 只有短暫音高或少數音級的段落（持續單音、稀疏鼓聲等）不參與全曲投票。
    if (segment.frames * secondsPerFrame < MIN_PITCHED_SECONDS || !hasPitchVariety(segment)) continue;
    addSummary(global, segment);
  }
  if (!global.frames) return empty;

  const analyzedSeconds = Math.min(pcm.length, global.frames * hop) / sampleRate;
  const duration = pcm.length / sampleRate;
  const candidates = rank(global);
  const [best, second] = candidates;
  const { tonicPc, mode } = best;
  const relativePc = pcOf(tonicPc + (mode === 'major' ? -3 : 3));
  const relative = candidates.find((key) => key.tonicPc === relativePc && key.mode !== mode);
  const relativeAmbiguous = best.score - relative.score < RELATIVE_GAP;
  const modulation = hasModulation(segments, localWindows, best, secondsPerFrame, duration);
  // 0.49 沿用輪廓支持度的下限，0.08 要求第一名有明顯領先，接近原先 0.09 的保守門檻。
  // 關係大小調只差 0.06 以內時另標歧義，長段落的局部調性則用 0.07 篩掉近乎並列的窗。
  const confidence = !modulation && !relativeAmbiguous && best.score >= MIN_PROFILE_SCORE
    && best.score - second.score >= HIGH_GAP
    ? 'high' : 'low';
  const alternatives = candidates.slice(0, 3).map(({ tonicPc, mode, score }) => ({ tonicPc, mode, score }));
  return { tonicPc, mode, confidence, alternatives, relativeAmbiguous, modulation,
    tuningCents: tuning * 100, analyzedSeconds };
}

function analyzeKey(pcm, sampleRate) {
  const steps = analysisSteps(pcm, sampleRate);
  let step;
  do { step = steps.next(); } while (!step.done);
  return step.value;
}

async function analyzeKeyCooperatively(pcm, sampleRate) {
  for (const steps = analysisSteps(pcm, sampleRate);;) {
    const step = steps.next();
    if (step.done) return step.value;
    await new Promise((resolve) => setImmediate(resolve));
  }
}

module.exports = { analyzeKey, analyzeKeyCooperatively };
