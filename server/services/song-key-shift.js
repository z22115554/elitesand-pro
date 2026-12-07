'use strict';

// 舒適音域涵蓋歌曲主要旋律，上限留給少數較高的音。
const DEFAULT_RANGES = Object.freeze({
  male: Object.freeze({ low: 45, high: 65, ceiling: 69 }),   // A2–F4，上限 A4
  female: Object.freeze({ low: 53, high: 72, ceiling: 76 }), // F3–C5，上限 E5
});

// 同曲的有效錄音可累計，達到單曲門檻才計入總秒數。
const PRACTICE_REQUIREMENTS = Object.freeze({ minSongs: 5, perSongSeconds: 30, totalSeconds: 180 });
const MS_PER_SECOND = 1000;

// 較高的音比偏低的音更吃力，長時間頂在高音區另外計分。
const MAX_SHIFT = 6;
const HIGH_TIME_WEIGHT = 1.4;
const CEILING_WEIGHT = 0.12;
const SHIFT_WEIGHT = 0.015;

function isMidi(value) {
  return Number.isFinite(value) && value > 0 && value <= 140;
}

function sortedPitches(distribution) {
  return [...distribution].sort(([left], [right]) => left - right);
}

function percentile(sorted, fraction, totalWeight) {
  const threshold = totalWeight * fraction;
  let covered = 0;
  for (const [midi, weight] of sorted) {
    covered += weight;
    if (covered >= threshold) return midi;
  }
  return sorted.at(-1)[0];
}

function recommendShift(notes, range) {
  if (!Array.isArray(notes) || !range || ![range.low, range.high, range.ceiling].every(Number.isFinite)
      || range.low > range.high || range.high > range.ceiling) return null;

  const distribution = new Map();
  let duration = 0;
  for (const note of notes) {
    if (!note || !isMidi(note.midi) || !Number.isFinite(note.start) || !Number.isFinite(note.end)
        || note.start < 0 || note.end <= note.start) continue;
    const seconds = note.end - note.start;
    duration += seconds;
    distribution.set(note.midi, (distribution.get(note.midi) || 0) + seconds);
  }
  if (!duration) return null;

  const pitches = sortedPitches(distribution);
  const peak = percentile(pitches, 0.95, duration);
  let bestCost = Infinity;
  let bestShift = 0;
  for (let shift = -MAX_SHIFT; shift <= MAX_SHIFT; shift++) {
    // 八度代表整首的唱法。只把半音數套在伴奏上，逐音八度折疊會誤判歌曲的音域。
    for (const octave of [0, -12, 12]) {
      const offset = shift + octave;
      let lowSeconds = 0;
      let highSeconds = 0;
      for (const [midi, seconds] of pitches) {
        if (midi + offset < range.low) lowSeconds += seconds;
        else if (midi + offset > range.high) highSeconds += seconds;
      }
      const cost = (lowSeconds + highSeconds * HIGH_TIME_WEIGHT) / duration
        + Math.max(0, peak + offset - range.ceiling) * CEILING_WEIGHT
        + Math.abs(shift) * SHIFT_WEIGHT;
      if (cost < bestCost || (cost === bestCost && Math.abs(shift) < Math.abs(bestShift))) {
        bestCost = cost;
        bestShift = shift;
      }
    }
  }
  return bestShift;
}

function practiceDeficit(millisecondsBySong) {
  const { minSongs, perSongSeconds, totalSeconds } = PRACTICE_REQUIREMENTS;
  const perSong = perSongSeconds * MS_PER_SECOND;
  const total = totalSeconds * MS_PER_SECOND;
  const partial = [];
  let qualifiedSongs = 0;
  let qualifiedDuration = 0;
  for (const duration of millisecondsBySong.values()) {
    if (duration < perSong) {
      partial.push(duration);
    } else {
      qualifiedSongs++;
      qualifiedDuration += duration;
    }
  }
  const songs = Math.max(0, minSongs - qualifiedSongs);
  if (!songs && qualifiedDuration >= total) return null;

  partial.sort((left, right) => right - left);
  while (partial.length < songs) partial.push(0);
  let completionCost = 0;
  let durationNeeded = Infinity;
  for (let completed = 0; completed <= partial.length; completed++) {
    if (completed >= songs) {
      // 先補滿最接近門檻的歌曲，再補總時數。也考慮多補滿一首能省下多少時間。
      const remaining = Math.max(0, total - qualifiedDuration - completed * perSong);
      durationNeeded = Math.min(durationNeeded, completionCost + remaining);
    }
    if (completed < partial.length) completionCost += perSong - partial[completed];
  }
  return { songs, seconds: Math.ceil(durationNeeded / MS_PER_SECOND) };
}

function restoredMidi(point, key) {
  if (!point || point.gap === true || !isMidi(point.midi)) return null;
  const midi = point.midi + key;
  return isMidi(midi) ? midi : null;
}

function derivePersonalRange(takes) {
  const millisecondsBySong = new Map();
  const usable = [];
  for (const take of Array.isArray(takes) ? takes : []) {
    if (!take || take.source !== 'mic' || take.completed !== true || take.valid !== true
        || typeof take.trackId !== 'string' || !take.trackId || take.mixedContext === true
        || !Number.isFinite(take.key) || !Number.isFinite(take.tempo) || take.tempo <= 0
        || !Number.isFinite(take.voicedSeconds) || take.voicedSeconds <= 0
        || !Array.isArray(take.pitchTrace)
        || !take.pitchTrace.some(point => restoredMidi(point, take.key) != null)) continue;

    // 紀錄以原曲時間積分。除以當時速度，才是實際開口唱的時間。
    const duration = Math.round(take.voicedSeconds / take.tempo * MS_PER_SECOND);
    millisecondsBySong.set(take.trackId, (millisecondsBySong.get(take.trackId) || 0) + duration);
    usable.push(take);
  }
  const needMore = practiceDeficit(millisecondsBySong);
  if (needMore) return { needMore };

  const distribution = new Map();
  let samples = 0;
  for (const take of usable) {
    for (const point of take.pitchTrace) {
      // 練唱歷史的音高已扣掉變調；舊紀錄沒有保存原曲的分音校正量。
      const midi = restoredMidi(point, take.key);
      if (midi == null) continue;
      distribution.set(midi, (distribution.get(midi) || 0) + 1);
      samples++;
    }
  }
  const pitches = sortedPitches(distribution);
  const low = percentile(pitches, 0.10, samples);
  const high = percentile(pitches, 0.90, samples);
  // 上限取較高的實唱音，但與舒適上端最多差四個半音，避免偶發抓錯八度。
  const ceiling = Math.min(percentile(pitches, 0.95, samples), high + 4);
  return { range: { low, high, ceiling } };
}

module.exports = { DEFAULT_RANGES, PRACTICE_REQUIREMENTS, recommendShift, derivePersonalRange };
