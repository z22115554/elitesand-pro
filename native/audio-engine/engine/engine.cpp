// SPDX-License-Identifier: MPL-2.0
#include "engine.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

#include "rt.h"

namespace es { namespace engine {

namespace {
using Clock = std::chrono::steady_clock;
inline double elapsedUs(Clock::time_point t0) noexcept {
  return std::chrono::duration<double, std::micro>(Clock::now() - t0).count();
}
// 輸入增益綁定（骨架內建的唯一可調參數）
void applyInputGain(dsp::Processor& p, float v) noexcept { static_cast<InputGainProcessor&>(p).setGainDb(v); }
}  // namespace

VocalEngine::VocalEngine() {
  chain_.addSlot("input_gain", std::make_unique<InputGainProcessor>(),
                 {ParamBinding{"gain_db", InputGainProcessor::kMinDb, InputGainProcessor::kMaxDb, 0.0f, &applyInputGain}});
  // 最後一級安全限幅：前瞻 1.5 ms、真峰值偵測，固定不變（前瞻改變會改變延遲，不給調）
  dsp::LimiterConfig lc;
  lc.lookaheadMs = 1.5f;
  lc.truePeak = true;
  finalLimiter_.setConfig(lc);
  dsp::LimiterParams lp;
  lp.enabled = true;
  lp.ceilingDb = -1.0f;
  lp.releaseMs = 80.0f;
  finalLimiter_.setParams(lp);
}

void VocalEngine::setFinalLimiterParams(const dsp::LimiterParams& in) noexcept {
  dsp::LimiterParams p = in;
  p.enabled = true;  // 不可旁通
  if (!(p.ceilingDb <= -0.5f)) p.ceilingDb = -0.5f;  // 也擋掉 NaN
  if (p.ceilingDb < -24.0f) p.ceilingDb = -24.0f;
  if (!(p.releaseMs >= 1.0f)) p.releaseMs = 1.0f;
  if (p.releaseMs > 1000.0f) p.releaseMs = 1000.0f;
  if (!(p.inputGainDb >= -12.0f)) p.inputGainDb = -12.0f;
  if (p.inputGainDb > 12.0f) p.inputGainDb = 12.0f;
  finalLimiter_.setParams(p);
}

void VocalEngine::configure(const StreamFormat& in, const StreamFormat& out) {
  prepare(in, out, false);
}

bool VocalEngine::configureDuplexProgram(const StreamFormat& in, const StreamFormat& out) {
  if (settings_.role != EngineRole::program || in.channels != 1 || out.channels != 2 ||
      in.sampleRate != 48000 || out.sampleRate != in.sampleRate ||
      in.periodFrames != 144 || out.periodFrames != in.periodFrames) return false;
  prepare(in, out, true);
  return true;
}

bool VocalEngine::configureDuplexMonitor(const StreamFormat& in, const StreamFormat& out) {
  if (settings_.role != EngineRole::monitor || !(in.sampleRate >= 8000 && in.sampleRate <= 384000) ||
      in.sampleRate != out.sampleRate || in.channels < 1 || out.channels < 1 ||
      in.periodFrames < 1 || in.periodFrames != out.periodFrames ||
      in.periodFrames > std::max(64, settings_.maxBlockFrames)) {
    configured_.store(false, std::memory_order_release);
    setGateFlag(kGateSafety, true);
    return false;
  }
  prepare(in, out, true);
  return true;
}

void VocalEngine::prepare(const StreamFormat& in, const StreamFormat& out, bool duplex) {
  configured_.store(false, std::memory_order_release);
  duplex_ = duplex;
  in_ = in;
  out_ = out;
  if (in_.periodFrames <= 0) in_.periodFrames = static_cast<int>(in_.sampleRate / 100.0);
  if (out_.periodFrames <= 0) out_.periodFrames = static_cast<int>(out_.sampleRate / 100.0);
  maxBlock_ = std::max(64, settings_.maxBlockFrames);
  chainCh_ = out_.channels >= 2 ? 2 : 1;

  // 輸入：最多 1 秒的環形緩衝
  captureMono_.assign(static_cast<std::size_t>(maxBlock_), 0.0f);
  ring_.init(static_cast<std::size_t>(in_.sampleRate) + 1);

  // 輸出
  {
    VarResampler::Settings rs;
    rs.halfTapsAtUnity = std::max(4, settings_.resamplerHalfTaps);
    resampler_.prepare(in_.sampleRate, out_.sampleRate, maxBlock_, rs);
  }
  // At <= 2 ms the direct path can run out of input before its 1 ms slip
  // detector reacts. Track the two clocks with libsamplerate from frame one.
  shortMonitor_ = !duplex_ && settings_.role == EngineRole::monitor && settings_.lowLatencyMonitor &&
                  in_.periodFrames * 1000.0 <= 2 * in_.sampleRate &&
                  out_.periodFrames * 1000.0 <= 2 * out_.sampleRate;
  DriftController::Settings driftSettings;
  if (shortMonitor_ && in_.periodFrames * 1000.0 < in_.sampleRate &&
      out_.periodFrames * 1000.0 < out_.sampleRate) {
    // With sub-ms packets an independent clock can consume the available
    // headroom during acquisition. Scale bandwidth and smoothing together.
    // Keep the normal tracking bandwidth, sinc filter and jitter reserve.
    driftSettings.acquireBandwidthHz *= 3.0;
    driftSettings.smoothingSeconds /= 3.0;
  }
  drift_.prepare(in_.sampleRate, driftSettings);
  const dsp::ProcessSpec spec{out_.sampleRate, maxBlock_, chainCh_};
  chain_.prepare(spec);
  fx_.prepare(spec);
  finalLimiter_.prepare(spec);
  if (settings_.role == EngineRole::program) {
    tuner_.prepare(out_.sampleRate);
    backingFocus_.prepare(out_.sampleRate);
    if (duplex_) backing_.prepare(out_.sampleRate, FxHost::kMaxLatencyFrames + static_cast<int>(0.05 * out_.sampleRate));
  }
  monDryBuf_.assign(static_cast<std::size_t>(maxBlock_) * 2, 0.0f);
  monWetBuf_.assign(static_cast<std::size_t>(maxBlock_) * 2, 0.0f);
  for (int c = 0; c < 2; ++c) {
    monDryPtrs_[c] = monDryBuf_.data() + static_cast<std::size_t>(c) * maxBlock_;
    monWetPtrs_[c] = monWetBuf_.data() + static_cast<std::size_t>(c) * maxBlock_;
  }
  monDryG_.prepare(out_.sampleRate, 0.030);
  monProcG_.prepare(out_.sampleRate, 0.030);
  monWetG_.prepare(out_.sampleRate, 0.030);
  gateProc_.prepare(spec);
  gateProc_.setRampSeconds(settings_.gateFadeMs / 1000.0);
  resume_.prepare(out_.sampleRate, settings_.resumeFadeMs / 1000.0);
  mono_.assign(static_cast<std::size_t>(maxBlock_), 0.0f);
  planar_.assign(static_cast<std::size_t>(maxBlock_) * 2, 0.0f);
  planarPtrs_[0] = planar_.data();
  planarPtrs_[1] = planar_.data() + maxBlock_;
  inPeriodFrames_ = in_.periodFrames;
  outPeriodFramesIn_ = out_.periodFrames * resampler_.nominalStep();  // 直接模式時 step 恰為 1
  marginMs_.store(shortMonitor_ ? 0.5 : settings_.safetyMarginMs);
  arm();
  configured_.store(true, std::memory_order_release);
}

void VocalEngine::arm() noexcept {
  // 只在音訊執行緒停止時呼叫
  duplexInvalid_ = false;
  ring_.clear();
  resampler_.reset();
  drift_.reset();
  chain_.reset();
  fx_.reset();
  finalLimiter_.reset();
  if (settings_.role == EngineRole::program) {
    tuner_.reset();
    backing_.reset();
    backingFocus_.reset();
  }
  blockTime_ = -1.0;
  monDryG_.snapTo(0.0f);
  monProcG_.snapTo(0.0f);
  monWetG_.snapTo(0.0f);
  monitorFxState_.store(MonitorFx::idle, std::memory_order_relaxed);
  slipErr_ = 0.0;
  slipWindowFrames_ = 0.0;
  slipsInWindow_ = 0;
  slipSettle_ = 0.0;
  slipBase_ = 0.0;
  monitorTrimFrames_.store(0.0, std::memory_order_relaxed);
  direct_.store(duplex_ || (!shortMonitor_ && settings_.role == EngineRole::monitor &&
                           settings_.directWhenSameRate && in_.sampleRate == out_.sampleRate));
  gate_.fetch_or(kGateSafety, std::memory_order_acq_rel);
  gate_.fetch_and(~(kGateFault | kGateStopping | kGateControlLost), std::memory_order_acq_rel);
  gateProc_.setMuted(true);
  gateProc_.reset();
  resume_.snapTo(0.0f);
  flow_ = Flow::priming;
  flushedAfterFade_ = false;
  mutedLookahead_ = 0;
  health_.clear();
  deviceEvents_.store(0);
  lastCapTime_.store(-1.0);
  capJitter_.store(0.0);
}

void VocalEngine::setGateFlag(std::uint32_t flag, bool on) noexcept {
  if (on) gate_.fetch_or(flag, std::memory_order_acq_rel);
  else gate_.fetch_and(~flag, std::memory_order_acq_rel);
}

double VocalEngine::now() const noexcept {
  if (clockFn_) return clockFn_(clockCtx_);
  return std::chrono::duration<double>(Clock::now().time_since_epoch()).count();
}

void VocalEngine::serviceMonitorFx() noexcept {
  if (monitorFxState_.load(std::memory_order_acquire) != MonitorFx::resetRequested) return;
  fx_.reset();
  monitorFxState_.store(MonitorFx::idle, std::memory_order_release);
}

double VocalEngine::safetyMarginMs() const noexcept {
  if (duplex_) return 0.0;
  return std::max(marginMs_.load(std::memory_order_relaxed),
                  std::min(settings_.maxSafetyMarginMs, 1.5 * captureJitterMs() + (shortMonitor_ ? 0.5 : 1.0)));
}

// 目標水位以「連續化」的水位計（見 playbackBlock）為準：
//   連續水位 = 緩衝內樣本 + 自上次輸入回呼以來「應已擷取」的樣本
// 實際（離散）水位在下一個輸入區塊到達前會比連續水位少一個輸入週期，
// 所以目標 = 輸出一個週期的需求 + 重採樣前瞻 + 一個輸入週期 + 安全餘量。
double VocalEngine::targetFillFrames() const noexcept {
  if (duplex_) return 0.0;
  const double adjustment = directMode() ? -monitorTrimFrames_.load(std::memory_order_relaxed) : resampler_.halfTaps();
  return outPeriodFramesIn_ + adjustment + inPeriodFrames_ +
         safetyMarginMs() * in_.sampleRate / 1000.0;
}
double VocalEngine::targetFillMs() const noexcept { return targetFillFrames() * 1000.0 / in_.sampleRate; }

double VocalEngine::processingLatencyMs() const noexcept {
  const double fill = health_.fillFrames.load(std::memory_order_relaxed);
  // 連續化水位減去半個輸入週期 ≈ 樣本在環形緩衝＋重採樣前瞻中平均停留的時間
  const double ringMs = duplex_ ? 0.0 :
      ((fill > 0 ? fill : targetFillFrames()) - 0.5 * inPeriodFrames_) * 1000.0 / in_.sampleRate;
  const double chainMs =
      (chain_.latencyFrames() + tuner_.latencyFrames() + fx_.latencyFrames() + finalLimiterLatencyFrames()) * 1000.0 / out_.sampleRate;
  return ringMs + chainMs;
}

void VocalEngine::onDeviceEvent(DeviceEvent ev) noexcept {
  deviceEvents_.fetch_or(1u << static_cast<std::uint32_t>(ev), std::memory_order_acq_rel);
}

void VocalEngine::onCapture(const float* in, std::uint32_t frames, std::uint32_t channels) noexcept {
  if (!configured_.load(std::memory_order_acquire) || duplex_ || channels == 0 || in == nullptr) return;
  RtScope rt;
  DenormalGuard dg;
  captureInput(in, frames, channels);
}

void VocalEngine::captureInput(const float* in, std::uint32_t frames, std::uint32_t channels) noexcept {
  const auto t0 = Clock::now();
  const int ch = static_cast<int>(channels);
  const int sel = settings_.inputChannel;
  float peak = 0.0f;
  std::uint64_t clips = 0;
  std::uint32_t done = 0;
  const auto flags = gate_.load(std::memory_order_acquire);
  const bool discard = (flags & (kGateFault | kGateStopping)) != 0;
  // 分離式擷取和播放之間有佇列。靜音閘完全關閉後只排入等長的靜音，
  // 保留輸入電平、時鐘和水位，避免解除靜音後播出先前收下的語音。
  const bool silent = !duplex_ && settings_.role == EngineRole::program && (flags & kGateUser) && gateClosed();
  while (done < frames) {
    const int n = static_cast<int>(std::min<std::uint32_t>(frames - done, static_cast<std::uint32_t>(maxBlock_)));
    const float* src = in + static_cast<std::size_t>(done) * channels;
    for (int i = 0; i < n; ++i) {
      float v;
      if (sel >= 0 && sel < ch) {
        v = src[static_cast<std::size_t>(i) * channels + static_cast<std::size_t>(sel)];
      } else {
        float s = 0.0f;
        for (int c = 0; c < ch; ++c) s += src[static_cast<std::size_t>(i) * channels + static_cast<std::size_t>(c)];
        v = s / static_cast<float>(ch);
      }
      v = sanitize(v);
      const float a = std::fabs(v);
      if (a > peak) peak = a;
      if (a >= 0.999f) ++clips;
      captureMono_[static_cast<std::size_t>(i)] = silent ? 0.0f : v;
    }
    if (!discard && !duplex_) {
      const std::size_t pushed = ring_.push(captureMono_.data(), static_cast<std::size_t>(n));
      if (pushed < static_cast<std::size_t>(n)) {
        health_.overflowEvents.fetch_add(1, std::memory_order_relaxed);
        health_.overflowFrames.fetch_add(static_cast<std::uint64_t>(n) - pushed, std::memory_order_relaxed);
      }
    }
    done += static_cast<std::uint32_t>(n);
  }
  {
    // 輸入回呼抖動：相鄰回呼間隔與「該區塊長度」的差（超過 3 個週期視為停擺，不列入）
    const double t = now();
    const double last = lastCapTime_.load(std::memory_order_relaxed);
    if (last >= 0.0) {
      const double expect = static_cast<double>(frames) / in_.sampleRate;
      const double dev = std::fabs((t - last) - expect);
      if (dev < 3.0 * expect && dev > capJitter_.load(std::memory_order_relaxed)) capJitter_.store(dev, std::memory_order_relaxed);
    }
    lastCapTime_.store(t, std::memory_order_release);
  }
  atomicMax(health_.inputPeak, peak);
  if (clips) health_.inputClipSamples.fetch_add(clips, std::memory_order_relaxed);
  health_.captureFrames.fetch_add(frames, std::memory_order_relaxed);
  health_.captureCallbacks.fetch_add(1, std::memory_order_release);
  health_.captureTimer.record(elapsedUs(t0), 1.0e6 * frames / in_.sampleRate);
}

void VocalEngine::onPlayback(float* out, std::uint32_t frames, std::uint32_t channels) noexcept {
  RtScope rt;
  DenormalGuard dg;
  const auto t0 = Clock::now();
  if (out == nullptr || channels == 0) return;
  if (!configured_.load(std::memory_order_acquire) || duplex_) {
    std::memset(out, 0, sizeof(float) * static_cast<std::size_t>(frames) * channels);
    return;
  }
  std::uint32_t done = 0;
  while (done < frames) {
    const int n = static_cast<int>(std::min<std::uint32_t>(frames - done, static_cast<std::uint32_t>(maxBlock_)));
    playbackBlock(out + static_cast<std::size_t>(done) * channels, n, static_cast<int>(channels));
    done += static_cast<std::uint32_t>(n);
  }
  health_.playbackFrames.fetch_add(frames, std::memory_order_relaxed);
  health_.playbackCallbacks.fetch_add(1, std::memory_order_release);
  health_.playbackTimer.record(elapsedUs(t0), 1.0e6 * frames / out_.sampleRate);
}

bool VocalEngine::onDuplex(const float* in, std::uint32_t inChannels, float* out, std::uint32_t outChannels,
                           std::uint32_t frames, const float* stereoMusic) noexcept {
  RtScope rt;
  DenormalGuard dg;
  const auto t0 = Clock::now();
  const bool active = configured_.load(std::memory_order_acquire) && duplex_;
  if (!active || duplexInvalid_ || !in || !out || !frames || frames > static_cast<std::uint32_t>(in_.periodFrames) ||
      inChannels != static_cast<std::uint32_t>(in_.channels) ||
      outChannels != static_cast<std::uint32_t>(out_.channels)) {
    if (out) std::fill_n(out, static_cast<std::size_t>(frames) * outChannels, 0.0f);
    if (active) {
      duplexInvalid_ = true;
      setGateFlag(kGateFault, true);
      health_.gateGain.store(0.0f, std::memory_order_release);
    }
    return false;
  }
  captureInput(in, frames, inChannels);
  const auto flags = gate_.load(std::memory_order_acquire);
  if (flags & (kGateFault | kGateStopping)) {
    std::fill_n(captureMono_.data(), frames, 0.0f);
  } else if (flow_ == Flow::priming) {
    resume_.snapTo(0.0f);
    resume_.setTarget(1.0f);
    flow_ = Flow::running;
  }
  for (std::uint32_t i = 0; i < frames; ++i) captureMono_[i] *= resume_.next();
  renderBlock(captureMono_.data(), out, static_cast<int>(frames), static_cast<int>(outChannels), flags,
              frames / in_.sampleRate, stereoMusic);
  health_.playbackFrames.fetch_add(frames, std::memory_order_relaxed);
  health_.playbackCallbacks.fetch_add(1, std::memory_order_release);
  health_.playbackTimer.record(elapsedUs(t0), 1.0e6 * frames / out_.sampleRate);
  return true;
}

void VocalEngine::playbackBlock(float* out, int n, int outCh) noexcept {
  const std::uint32_t flags = gate_.load(std::memory_order_acquire);
  const bool hardStop = (flags & (kGateFault | kGateStopping)) != 0;
  float* mono = mono_.data();

  // 1) 從環形緩衝經重採樣取出 n 個輸出樣本
  double target = targetFillFrames();
  // 連續化水位：補上自上次輸入回呼以來的時間 × 輸入取樣率（最多兩個週期），
  // 去掉「兩個時鐘相位慢慢錯開」造成的鋸齒狀量測誤差，否則控制迴路會跟著鋸齒擺動
  double sinceCap = 0.0;
  {
    const double last = lastCapTime_.load(std::memory_order_acquire);
    if (last >= 0.0) sinceCap = std::clamp(now() - last, 0.0, 2.0 * inPeriodFrames_ / in_.sampleRate);
  }
  const bool direct = direct_.load(std::memory_order_relaxed);
  double fill = static_cast<double>(ring_.available()) + (direct ? 0.0 : resampler_.bufferedAhead()) +
                sinceCap * in_.sampleRate;
  bool produced = false;
  if (hardStop && flushedAfterFade_) {
    ring_.clear();  // 故障／停止後不累積舊資料
  } else if (flow_ == Flow::priming) {
    if (fill >= target) {
      flow_ = Flow::running;
      drift_.rebase();
      resume_.snapTo(0.0f);
      resume_.setTarget(1.0f);
      if (direct) {
        // 監聽兩端週期相同時，以實際輸入相位取代完整一個輸入週期的預留。
        // 扣掉 sinceCap 後仍留一個完整輸出區塊＋抖動餘量。只在首次預填調整，
        // 若發生供音不足就恢復完整預留，直到下次開啟監聽。
        if (settings_.lowLatencyMonitor && n == in_.periodFrames && n == out_.periodFrames &&
            health_.underrunEvents.load(std::memory_order_relaxed) == 0) {
          const double trim = std::max(0.0, inPeriodFrames_ - sinceCap * in_.sampleRate);
          monitorTrimFrames_.store(trim, std::memory_order_relaxed);
          target -= trim;
        }
        // 預填每個輸出週期檢查一次，越過目標時可能多出將近一個週期：直接模式沒有比率可調，先丟掉多的
        const auto excess = static_cast<std::size_t>(std::max(0.0, fill - target));
        fill -= static_cast<double>(ring_.skip(excess));
        slipErr_ = 0.0;
        slipSettle_ = 0.0;
      } else if (settings_.role == EngineRole::program && health_.playbackCallbacks.load(std::memory_order_relaxed) == 0 &&
                 health_.underrunEvents.load(std::memory_order_relaxed) == 0 &&
                 fill - target > outPeriodFramesIn_ && sinceCap * in_.sampleRate <= inPeriodFrames_) {
        // The capture device may start long before the first output callback.
        // Trim only startup backlog beyond normal one-period overshoot.
        // Once output has started, queued blocks may be needed to catch up.
        fill -= static_cast<double>(ring_.skip(static_cast<std::size_t>(fill - target)));
      } else if (shortMonitor_ && health_.underrunEvents.load(std::memory_order_relaxed) == 0) {
        // Drop only startup overshoot. Keep the entire input period, sinc
        // lookahead and jitter allowance even when the clocks are unrelated.
        fill -= static_cast<double>(ring_.skip(static_cast<std::size_t>(fill - target)));
      }
    }
  }
  // Align the song clock to the retained samples after priming.
  const double age = std::max(0.0, fill) / in_.sampleRate;
  if (flow_ == Flow::running && !(hardStop && flushedAfterFade_)) {
    // 水位過高：丟到目標（有界延遲）
    if (fill > target + settings_.highWaterMs * in_.sampleRate / 1000.0) {
      const auto excess = static_cast<std::size_t>(fill - target);
      const std::size_t dropped = ring_.skip(excess);
      health_.resyncDrops.fetch_add(1, std::memory_order_relaxed);
      health_.resyncDroppedFrames.fetch_add(dropped, std::memory_order_relaxed);
      fill -= static_cast<double>(dropped);
      drift_.rebase();
    }
    double corr = 0.0;
    bool complete = false;
    if (direct) {
      // 直接模式：水位誤差平滑後超過門檻才增減一個樣本（同一個時鐘時幾乎不發生）
      // 回呼抖動會讓水位有固定的偏移：前 2 秒只量基準，之後看「相對基準」的變化（= 真正的時脈差）
      const double alpha = std::min(1.0, static_cast<double>(n) / (1.0 * in_.sampleRate));
      slipErr_ += ((fill - target) - slipErr_) * alpha;
      const double thr = std::max(48.0, 0.001 * in_.sampleRate);
      int want = n;
      if (slipSettle_ < 2.0 * out_.sampleRate) {
        slipSettle_ += n;
        slipBase_ = slipErr_;
      } else if (slipErr_ - slipBase_ > thr && ring_.available() > static_cast<std::size_t>(n)) {
        ring_.skip(1);
        slipErr_ -= 1.0;
        health_.directSlips.fetch_add(1, std::memory_order_relaxed);
      } else if (slipErr_ - slipBase_ < -thr && n > 1) {
        want = n - 1;  // 少取一個，最後一個樣本重複
        slipErr_ += 1.0;
        health_.directSlips.fetch_add(1, std::memory_order_relaxed);
      }
      const int got = static_cast<int>(ring_.pop(mono, static_cast<std::size_t>(want)));
      complete = got == want;
      if (complete && want < n) mono[n - 1] = mono[n - 2 >= 0 ? n - 2 : 0];
      if (!complete) std::fill(mono + got, mono + n, 0.0f);
      // 10 秒內增減超過 6 個樣本 = 兩邊不是同一個時鐘：改走重採樣（重新預填一次，之後不再回來）
      slipWindowFrames_ += n;
      if (health_.directSlips.load(std::memory_order_relaxed) > static_cast<std::uint64_t>(slipsInWindow_) + 6) {
        monitorTrimFrames_.store(0.0, std::memory_order_relaxed);
        direct_.store(false, std::memory_order_relaxed);
        health_.directFallbacks.fetch_add(1, std::memory_order_relaxed);
        resampler_.reset();
        drift_.reset();
        flow_ = Flow::priming;
        resume_.snapTo(0.0f);
      }
      if (slipWindowFrames_ > 10.0 * out_.sampleRate) {
        slipWindowFrames_ = 0.0;
        slipsInWindow_ = static_cast<int>(health_.directSlips.load(std::memory_order_relaxed));
      }
    } else {
      corr = drift_.update(fill, target, static_cast<double>(n) / out_.sampleRate);
      const double step = resampler_.nominalStep() * (1.0 + corr);
      const int need = resampler_.inputNeeded(n, step);
      const int canWrite = std::min(need, resampler_.inputCapacityLeft());
      const int got = static_cast<int>(ring_.pop(resampler_.inputWritePtr(), static_cast<std::size_t>(canWrite)));
      resampler_.commitInput(got);
      complete = resampler_.process(mono, n, step) && got == need;
    }
    if (!complete) {
      // 斷音：這一段以 0 補齊，回到預填狀態；每次斷音把安全餘量加 1 ms（自適應水位）
      health_.underrunEvents.fetch_add(1, std::memory_order_relaxed);
      monitorTrimFrames_.store(0.0, std::memory_order_relaxed);
      const double m = std::min(settings_.maxSafetyMarginMs, marginMs_.load(std::memory_order_relaxed) + 1.0);
      marginMs_.store(m, std::memory_order_relaxed);
      flow_ = Flow::priming;
      resume_.snapTo(0.0f);
    }
    for (int i = 0; i < n; ++i) mono[i] *= resume_.next();
    produced = true;
    health_.driftCorrection.store(corr, std::memory_order_relaxed);
    health_.driftEstimate.store(drift_.integratorEstimate(), std::memory_order_relaxed);
    health_.driftSaturated.store(drift_.saturated(), std::memory_order_relaxed);
  }
  if (!produced) std::fill(mono, mono + n, 0.0f);
  health_.fillFrames.store(fill, std::memory_order_relaxed);
  health_.targetFrames.store(target, std::memory_order_relaxed);
  renderBlock(mono, out, n, outCh, flags, age);
}

// 這個區塊對應到歌曲的哪裡。回呼的時間會抖動，所以以樣本數推進、只慢慢修正；差太多才直接對齊。
dsp::TuneSong VocalEngine::songAt(double age, int n) noexcept {
  songClockMail_.read(songClock_);
  const double t = now(), measured = t - age;
  if (blockTime_ < 0.0 || std::fabs(measured - blockTime_) > 0.050) blockTime_ = measured;
  else blockTime_ += 0.05 * (measured - blockTime_);
  dsp::TuneSong s;
  s.melodyId = songClock_.melodyId;
  s.rate = songClock_.rate;
  s.key = songClock_.key;
  s.majorPc = songClock_.majorPc;
  s.position = songClock_.position + (blockTime_ - songClock_.at) * songClock_.rate;
  // 介面關閉、當掉或換頁後不會再更新：超過 1.5 秒就停止修音，不可以拿舊位置繼續修
  s.active = songClock_.playing && songClock_.melodyId != 0 && t - songClock_.at < 1.5;
  blockTime_ += n / out_.sampleRate;
  return s;
}

void VocalEngine::renderBlock(const float* mono, float* out, int n, int outCh, std::uint32_t flags, double age,
                              const float* stereoMusic) noexcept {
  const bool hardStop = (flags & (kGateFault | kGateStopping)) != 0;
  // 2) 單聲道 → 處理鏈聲道
  for (int c = 0; c < chainCh_; ++c) std::memcpy(planarPtrs_[c], mono, sizeof(float) * static_cast<std::size_t>(n));

  // 3) 前級 → 效果鏈（可旁通）→ program：安全限幅器（不可旁通）／monitor：三路混音＋硬上限 → 靜音閘
  chain_.process(planarPtrs_, chainCh_, n);
  if (settings_.role == EngineRole::program) {
    // 修音放在效果之前（殘響、延遲不該被拿去偵測音高）；前級只有增益，左右聲道相同
    // 已靜音時不把聲音放進修音的延遲裡，否則解除靜音會漏出按下之前 35 ms 的內容
    if ((flags & kGateUser) && gateClosed() && tuner_.buffering())
      std::memset(planarPtrs_[0], 0, sizeof(float) * static_cast<std::size_t>(n));
    tuner_.setHold(fx_.chainBypassed());
    const auto song = songAt(age, n);
    tuner_.process(planarPtrs_[0], n, song);
    if (chainCh_ == 2) std::memcpy(planarPtrs_[1], planarPtrs_[0], sizeof(float) * static_cast<std::size_t>(n));
    fx_.process(planarPtrs_, chainCh_, n, nullptr);
    // Already post-fader: leave music out of vocal FX, but limit and gate the sum.
    if (stereoMusic && !hardStop) {
      backing_.setDelay(tuner_.latencyFrames() + fx_.latencyFrames());
      const bool duck = focus() && song.active && !flags && !fx_.chainBypassed() &&
                        tuner_.mode() != dsp::TuneMode::Off && tuner_.following();
      for (int i = 0; i < n; ++i) {
        float bed[2];
        backing_.next(sanitize(stereoMusic[2*i]), sanitize(stereoMusic[2*i+1]), bed);
        backingFocus_.next(bed, duck);
        for (int c = 0; c < chainCh_; ++c) planarPtrs_[c][i] += bed[c];
      }
    }
    finalLimiter_.process(planarPtrs_, chainCh_, n);
  } else {
    const auto state = monitorFxState_.load(std::memory_order_acquire);
    // 清除殘響可能超過一個小區塊的時間。交接期間只繼續送原音，絕不等控制端。
    if (state != MonitorFx::resetRequested) {
      monDryG_.setTarget(monDry_.load(std::memory_order_relaxed));
      monProcG_.setTarget(monProc_.load(std::memory_order_relaxed));
      monWetG_.setTarget(monWet_.load(std::memory_order_relaxed));
    }
    // 等兩路音量都真正淡出才略過監聽效果，保留輸入增益、時鐘補償、上限與靜音閘。
    const bool idle = !monProcG_.isSmoothing() && monProcG_.current() == 0.0f &&
                      !monWetG_.isSmoothing() && monWetG_.current() == 0.0f;
    if (idle) {
      if (state != MonitorFx::resetRequested) fx_.skipSilentMonitor();
      if (state == MonitorFx::running)
        monitorFxState_.store(MonitorFx::resetRequested, std::memory_order_release);
    } else {
      if (state == MonitorFx::idle)
        monitorFxState_.store(MonitorFx::running, std::memory_order_relaxed);
      const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(n);
      for (int c = 0; c < chainCh_; ++c) std::memcpy(monDryPtrs_[c], planarPtrs_[c], bytes);
      fx_.process(planarPtrs_, chainCh_, n, monWetPtrs_);
    }
    const float ceil = settings_.monitorCeiling;
    std::uint64_t clipped = 0;
    for (int i = 0; i < n; ++i) {
      const float gd = monDryG_.next();
      const float gp = idle ? 0.0f : monProcG_.next(), gw = idle ? 0.0f : monWetG_.next();
      for (int c = 0; c < chainCh_; ++c) {
        float v = idle ? planarPtrs_[c][i] * gd
                       : monDryPtrs_[c][i] * gd + planarPtrs_[c][i] * gp + monWetPtrs_[c][i] * gw;
        v = sanitize(v);
        if (v > ceil) v = ceil, ++clipped;
        else if (v < -ceil) v = -ceil, ++clipped;
        planarPtrs_[c][i] = v;
      }
    }
    if (clipped) health_.guardClipSamples.fetch_add(clipped, std::memory_order_relaxed);
  }
  float prePeak = 0.0f;
  for (int c = 0; c < chainCh_; ++c)
    for (int i = 0; i < n; ++i) prePeak = std::max(prePeak, std::fabs(planarPtrs_[c][i]));
  // 解除使用者靜音時，限幅器的前瞻仍裝著靜音期間的聲音。先等它過完，
  // 再開始淡入。不要清掉限幅增益或停用靜音期間的電平表。
  const int hold = flags == 0 ? std::min(n, mutedLookahead_) : 0;
  gateProc_.setMuted(flags != 0);
  if (hold) {
    float* tail[2] = {};
    for (int c = 0; c < chainCh_; ++c) {
      std::fill_n(planarPtrs_[c], hold, 0.0f);
      tail[c] = planarPtrs_[c] + hold;
    }
    mutedLookahead_ -= hold;
    if (hold < n) gateProc_.process(tail, chainCh_, n - hold);
  } else {
    gateProc_.process(planarPtrs_, chainCh_, n);
  }
  const float g = gateProc_.currentGain();
  if ((flags & kGateUser) && g == 0.0f) mutedLookahead_ = finalLimiterLatencyFrames();

  // 4) 閘完全關上且處於故障／停止：清掉所有狀態（不留殘響、不留舊緩衝）
  if (hardStop && g == 0.0f && !flushedAfterFade_) {
    chain_.reset();
    if (settings_.role != EngineRole::monitor || !monitorFxIdle()) fx_.reset();
    finalLimiter_.reset();
    if (settings_.role == EngineRole::program) {
      tuner_.reset();
      backing_.reset();
      backingFocus_.reset();
    }
    resampler_.reset();
    ring_.clear();
    drift_.rebase();
    flow_ = Flow::priming;
    flushedAfterFade_ = true;
    health_.resetsAfterFade.fetch_add(1, std::memory_order_release);
  }

  // 5) 消毒後寫成交錯格式；前兩聲道送人聲，其餘聲道為 0
  float outPeak = 0.0f;
  for (int i = 0; i < n; ++i) {
    for (int c = 0; c < outCh; ++c) {
      float v = 0.0f;  // 靜音閘已把關上的樣本寫成精確的 0
      if (c < 2) v = std::clamp(sanitize(planarPtrs_[chainCh_ == 2 ? c : 0][i]), -1.0f, 1.0f);
      out[static_cast<std::size_t>(i) * static_cast<std::size_t>(outCh) + static_cast<std::size_t>(c)] = v;
      outPeak = std::max(outPeak, std::fabs(v));
    }
  }
  if (preview_ && flags==0) {
    // mono is still the unprocessed mic. Never tap backing or live FX for A/B.
    if (settings_.role==EngineRole::program) preview_->capture(out,n,outCh,mono);
    else playPreview(out,n,outCh,settings_.monitorCeiling);
  }
  atomicMax(health_.preGatePeak, prePeak);
  atomicMax(health_.outputPeak, outPeak);
  {
    const float lg = settings_.role == EngineRole::program
                         ? static_cast<float>(dsp::dbToGain(-finalLimiter_.meter().gainReductionDb))
                         : 1.0f;
    float cur = health_.limiterMinGain.load(std::memory_order_relaxed);
    while (lg < cur && !health_.limiterMinGain.compare_exchange_weak(cur, lg, std::memory_order_relaxed)) {
    }
  }
  health_.gateGain.store(g, std::memory_order_release);
}

}}  // namespace es::engine
