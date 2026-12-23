/* 人聲增益與伴奏平衡。只讀原生引擎的短時峰值和播放器訊號，完全不寫入音量。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.VocalAnalysis = factory(root);
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const vx = (key,tw,vars) => root.I18n?.vocal?.(key,tw,vars) ?? tw.replace(/\{(\w+)\}/g,(_,k)=>vars?.[k]??_);

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const db = v => Number.isFinite(v) && v >= -120 && v <= 24;
  function quantile(values, p) {
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(p * (sorted.length - 1))];
  }

  // meters.inputPeakDb 在增益前。靜音或待開麥時也可以校準，不必先送到 OBS。
  // 建議值以整段最響的樣本保留至少 6 dB 餘量，其餘用分位數排除單一雜音。
  function calibrate(quiet, voice) {
    const fail = (key, text) => ({ ok: false, get reason() { return vx(key, text); } });
    if (!Array.isArray(quiet) || !Array.isArray(voice) || quiet.length < 6 || voice.length < 16)
      return fail('analysis.samples', '取樣不足，請重新校準');
    const all = quiet.concat(voice);
    if (all.some(m => !db(m?.inputPeakDb))) return fail('analysis.noMic', '未收到有效的麥克風訊號');
    const peak = Math.max(...all.map(m => m.inputPeakDb));
    if (peak >= -0.1 || all.at(-1).inputClipSamples > all[0].inputClipSamples)
      return fail('analysis.clipping', '輸入已削波，請先降低麥克風硬體增益再校準');

    const noiseDb = quantile(quiet.map(m => m.inputPeakDb), 0.85);
    const peaks = voice.map(m => m.inputPeakDb);
    if (quantile(peaks, 0.9) < -48) return fail('analysis.low', '音量太低，請靠近麥克風再試');
    const active = peaks.filter(v => v >= Math.max(-56, noiseDb + 12));
    if (active.length < Math.ceil(peaks.length / 4))
      return fail('analysis.unclear', '人聲不夠明顯，請先保持安靜，再持續唱幾句');

    const voiceDb = quantile(active, 0.9);
    const soft = quantile(active, 0.2);
    const inputGainDb = clamp(Math.floor(Math.min(-12 - voiceDb, -6 - peak)), -30, 6);
    // 保守調整：動態特別大才增加壓縮，避免把安靜的背景一起抬高。
    const compression = clamp(Math.round((voiceDb - soft - 12) / 3), 0, 4);
    const noiseAfterGain = noiseDb + inputGainDb;
    const gate = {
      enabled: noiseAfterGain > -65 && soft - noiseDb >= 18,
      thresholdDb: clamp(Math.floor(Math.min(noiseAfterGain + 6, soft + inputGainDb - 12)), -80, -32),
      rangeDb: -12,
    };
    return { ok: true, reason: vx('analysis.measured', '已量測人聲與底噪'), inputGainDb, compression, gate, noiseDb, voiceDb };
  }

  let tap = null;
  const pairs = [];
  function reset() {
    pairs.length = 0;
    if (!tap) return;
    // 僅斷開分析分支。無參數 disconnect() 會把播放器的輸出一起拔掉。
    try { tap.source.disconnect(tap.splitter); } catch (_) { /* 來源已釋放 */ }
    tap = null;
  }

  // AnalyserNode 不接任何輸出。分聲道量峰值，避免左右反相在下混後被當成靜音。
  function readPeak(source) {
    if (source !== tap?.source) reset();
    if (!source || source.context?.state !== 'running') return null;
    try {
      if (!tap) {
        const ctx = source.context;
        const splitter = ctx.createChannelSplitter(2);
        const channels = [0, 1].map(i => {
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 8192;
          splitter.connect(analyser, i);
          return analyser;
        });
        source.connect(splitter);
        tap = { source, splitter, channels, samples: new Float32Array(channels[0].fftSize) };
        return null;
      }
      let peak = 0;
      for (const analyser of tap.channels) {
        analyser.getFloatTimeDomainData(tap.samples);
        for (const v of tap.samples) peak = Math.max(peak, Math.abs(v));
      }
      return peak > 0 ? Math.max(-120, 20 * Math.log10(peak)) : -120;
    } catch (_) {
      reset();
      return null;
    }
  }

  // 短時峰值差僅供參考，不能推算 OBS 推流總響度。避免對休止段或單下鼓點給建議。
  function balance(meters, mixedOutput = false) {
    const backing = root.AppShared?.readVocalBacking?.();
    const vocalDb = !mixedOutput && db(meters?.outputPeakDb) && !meters.muted ? meters.outputPeakDb : null;
    const backingDb = db(backing?.peakDb) ? backing.peakDb : null;
    const pending = reason => ({ ok: false, reason, vocalDb, backingDb, deltaDb: null, adviceDb: null });
    // Exclusive program output already includes backing. Its peak cannot be
    // separated into vocal and music levels, even if both meters are active.
    if (mixedOutput) {
      if (!backing) reset();
      else pairs.length = 0;
      return pending(meters?.muted ? vx('analysis.muted', '人聲已靜音')
        : vx('analysis.mixedOutput', '獨佔監聽的輸出已含伴奏，無法分開估算人聲與伴奏的平衡。'));
    }
    if (!backing) {
      reset();
      return pending(root.AppShared?.isPlaying?.() ? vx('analysis.unavailable', '目前無法量測播放器輸出') : vx('analysis.play', '播放伴奏後可估算平衡'));
    }
    const { separated } = backing;
    if (vocalDb === null || vocalDb < -50 || backingDb === null || backingDb < -55) {
      pairs.length = 0;
      if (meters?.muted) return pending(vx('analysis.muted', '人聲已靜音'));
      if (vocalDb === null || vocalDb < -50) return pending(vx('analysis.waitVoice', '等待人聲'));
      return pending(separated ? vx('analysis.waitBacking', '等待伴奏') : vx('analysis.waitMusic', '等待音樂'));
    }

    const now = Date.now();
    const last = pairs.at(-1);
    if (last && (last.track !== backing.track || now - last.at > 750 || now < last.at)) pairs.length = 0;
    pairs.push({ at: now, track: backing.track, delta: vocalDb - backingDb });
    while (pairs.length > 32 || now - pairs[0].at > 2000) pairs.shift();
    if (pairs.length < 4) return pending(separated
      ? vx('analysis.estimatingBacking', '正在估算人聲與伴奏平衡')
      : vx('analysis.estimatingMusic', '正在估算人聲與音樂平衡'));
    const deltaDb = Math.round(quantile(pairs.map(p => p.delta), 0.5));
    const result = { ok: true, vocalDb, backingDb, deltaDb, adviceDb: 0 };
    const prefix = (separated ? vx('analysis.backingPeak', '伴奏峰值估算') : vx('analysis.musicPeak', '音樂峰值估算')) + ' · ';
    if (deltaDb < -3) {
      // 不建議抬高已經接近峰值上限的人聲，改由使用者降低伴奏。
      const reduce = Math.min(4, -deltaDb - 1);
      return { ...result, reason: prefix + (separated
        ? vx('analysis.reduceBacking', '可將伴奏降低 {value} dB', {value:reduce})
        : vx('analysis.reduceMusic', '可將音樂降低 {value} dB', {value:reduce})) };
    }
    if (deltaDb > 6) {
      const reduce = Math.min(4, deltaDb - 3);
      return { ...result, adviceDb: -reduce, reason: prefix + vx('analysis.reduceVoice', '可將人聲降低 {value} dB', {value:reduce}) };
    }
    return { ...result, reason: prefix + (separated
      ? vx('analysis.closeBacking', '人聲與伴奏接近')
      : vx('analysis.closeMusic', '人聲與音樂接近')) };
  }

  return { calibrate, balance, readPeak, reset };
});
