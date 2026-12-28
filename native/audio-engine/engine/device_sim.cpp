// SPDX-License-Identifier: MPL-2.0
#include "device_sim.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <limits>

namespace es { namespace engine {

namespace {
constexpr double kTwoPi = 6.283185307179586;
}

SimBackend::SimBackend(const SimConfig& cfg) : cfg_(cfg), rng_(cfg.seed) {}
SimBackend::~SimBackend() {
  stop();
  close();
}

bool SimBackend::listDevices(std::vector<DeviceInfo>& out, std::string&) {
  out.clear();
  DeviceInfo in;
  in.id = "sim:capture";
  in.name = "Simulated Microphone";
  in.capture = true;
  in.isDefault = true;
  in.sharedSampleRate = static_cast<std::uint32_t>(cfg_.capture.nominalRate);
  in.sharedChannels = cfg_.captureChannels;
  in.defaultPeriodMs = 1000.0 * cfg_.capture.periodFrames / cfg_.capture.nominalRate;
  in.formats.push_back({"f32", cfg_.captureChannels, in.sharedSampleRate, false});
  out.push_back(in);
  DeviceInfo pb;
  pb.id = "sim:playback";
  pb.name = "Simulated Output (OBS capture target)";
  pb.capture = false;
  pb.isDefault = true;
  pb.sharedSampleRate = static_cast<std::uint32_t>(cfg_.playback.nominalRate);
  pb.sharedChannels = cfg_.playbackChannels;
  pb.defaultPeriodMs = 1000.0 * cfg_.playback.periodFrames / cfg_.playback.nominalRate;
  pb.formats.push_back({"f32", cfg_.playbackChannels, pb.sharedSampleRate, false});
  out.push_back(pb);
  // 第二個播放端點：耳機（同一支 USB 麥克風的耳機孔；給監聽用）
  DeviceInfo hp = pb;
  hp.id = "sim:headphones";
  hp.name = "Simulated Headphones (USB microphone jack)";
  hp.isDefault = false;
  out.push_back(hp);
  return true;
}

bool SimBackend::open(const StreamRequest& capture, const StreamRequest& playback, StreamCallbacks* cb,
                      StreamInfo& ci, StreamInfo& pi, std::string& error) {
  if (opened_) close();
  failureReason_ = DeviceFailure::unknown;
  playbackOnly_ = capture.deviceId.empty();
  const bool badInput = !playbackOnly_ && capture.deviceId != "sim:capture";
  if (badInput || (playback.deviceId != "sim:playback" && playback.deviceId != "sim:headphones")) {
    failureReason_ = badInput ? DeviceFailure::inputOpen : DeviceFailure::outputOpen;
    error = "unknown device id";
    return false;
  }
  if (!playbackOnly_ && cfg_.source.kind == SimSource::Kind::wav) {
    std::string e;
    if (!readWav(cfg_.source.wavPath, wav_, e)) {
      error = "sim source: " + e;
      return false;
    }
    wavPos_ = 0;
  }
  cb_ = cb;
  capBuf_.assign(static_cast<std::size_t>(cfg_.capture.periodFrames) * cfg_.captureChannels, 0.0f);
  playBuf_.assign(static_cast<std::size_t>(cfg_.playback.periodFrames) * cfg_.playbackChannels, 0.0f);
  ci = StreamInfo{};
  ci.open = true;
  ci.deviceName = "Simulated Microphone";
  ci.sampleRate = static_cast<std::uint32_t>(cfg_.capture.nominalRate);
  ci.channels = cfg_.captureChannels;
  ci.periodFrames = cfg_.capture.periodFrames;
  ci.periods = 1;
  ci.backend = "sim";
  ci.lowLatencyRequested = capture.lowLatency;
  if (playbackOnly_) ci = StreamInfo{};
  pi = StreamInfo{};
  pi.open = true;
  pi.deviceName = playback.deviceId == "sim:headphones" ? "Simulated Headphones (USB microphone jack)"
                                                        : "Simulated Output (OBS capture target)";
  pi.sampleRate = static_cast<std::uint32_t>(cfg_.playback.nominalRate);
  pi.channels = cfg_.playbackChannels;
  pi.periodFrames = cfg_.playback.periodFrames;
  pi.periods = 2;
  pi.backend = "sim";
  pi.lowLatencyRequested = playback.lowLatency;
  recording_ = false;
  if (!cfg_.recordPath.empty()) {
    if (!rec_.open(cfg_.recordPath, static_cast<std::uint32_t>(cfg_.playback.nominalRate), cfg_.playbackChannels, error))
      return false;
    recording_ = true;
    recFramesLeft_ = cfg_.recordSeconds > 0 ? static_cast<std::uint64_t>(cfg_.recordSeconds * cfg_.playback.nominalRate)
                                            : std::numeric_limits<std::uint64_t>::max();
  }
  opened_ = true;
  return true;
}

double SimBackend::periodSeconds(const SimClock& clk, double t) const {
  double ppm = clk.ppm;
  if (clk.wanderPpm != 0.0) ppm += clk.wanderPpm * std::sin(kTwoPi * t / clk.wanderPeriodSec);
  return clk.periodFrames / (clk.nominalRate * (1.0 + ppm * 1e-6));
}

void SimBackend::scheduleNext(ClockState& st, const SimClock& clk, double extraDelay) {
  st.base += periodSeconds(clk, st.base);
  double j = 0.0;
  if (clk.jitterMs > 0.0) {
    std::uniform_real_distribution<double> d(0.0, clk.jitterMs / 1000.0);
    j = d(rng_);
  }
  st.fire = std::max(st.fire, st.base + j + extraDelay);
}

bool SimBackend::start(std::string& error) {
  failureReason_ = DeviceFailure::unknown;
  if (!opened_) {
    error = "not open";
    return false;
  }
  stop();
  const double t0 = now();
  cap_ = ClockState{};
  cap_.alive = !playbackOnly_;
  play_ = ClockState{};
  cap_.base = cap_.fire = t0 + periodSeconds(cfg_.capture, t0);
  play_.base = play_.fire = t0 + periodSeconds(cfg_.playback, t0) * 0.37;  // 兩個時鐘相位不同
  // timecode 的時間基準：這一刻起擷取的第一個 frame（std::chrono::steady_clock＝Linux 的 CLOCK_MONOTONIC）
  tcBaseNs_ = std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();
  tcFrames_ = 0;
  running_.store(true);
  stopReq_.store(false);
  if (cfg_.realtime) thread_ = std::thread([this] { threadMain(); });
  return true;
}

void SimBackend::stop() {
  stopReq_.store(true);
  if (thread_.joinable()) thread_.join();
  running_.store(false);
}

void SimBackend::close() {
  stop();
  if (recording_) rec_.close();
  recording_ = false;
  opened_ = false;
  cb_ = nullptr;
}

void SimBackend::generate(float* dst, std::uint32_t frames) {
  const std::uint32_t ch = cfg_.captureChannels;
  const double sr = cfg_.capture.nominalRate;
  for (std::uint32_t i = 0; i < frames; ++i) {
    float v = 0.0f;
    switch (cfg_.source.kind) {
      case SimSource::Kind::silence:
        break;
      case SimSource::Kind::tone:
        v = cfg_.source.amplitude * static_cast<float>(std::sin(phase_));
        phase_ += kTwoPi * cfg_.source.frequency / sr;
        if (phase_ > kTwoPi) phase_ -= kTwoPi;
        break;
      case SimSource::Kind::voice: {
        // 合成「人聲」：基頻 180 Hz、5 Hz 顫音、帶共振峰形狀的諧波、每秒 3 個音節的包絡
        const double vib = 1.0 + 0.012 * std::sin(vibPhase_);
        vibPhase_ += kTwoPi * 5.0 / sr;
        if (vibPhase_ > kTwoPi) vibPhase_ -= kTwoPi;
        phase_ += kTwoPi * 180.0 * vib / sr;
        if (phase_ > kTwoPi * 64) phase_ -= kTwoPi * 64;
        double s = 0.0;
        for (int h = 1; h <= 12; ++h) {
          const double f = 180.0 * h;
          const double formant = std::exp(-std::pow((f - 700.0) / 400.0, 2)) + 0.6 * std::exp(-std::pow((f - 1200.0) / 500.0, 2)) + 0.05;
          s += formant / h * std::sin(phase_ * h);
        }
        envPhase_ += kTwoPi * 3.0 / sr;
        if (envPhase_ > kTwoPi) envPhase_ -= kTwoPi;
        const double env = 0.55 + 0.45 * std::sin(envPhase_);
        v = cfg_.source.amplitude * static_cast<float>(s * env * 0.8);
        break;
      }
      case SimSource::Kind::timecode: {
        const double rate = sr * (1.0 + cfg_.capture.ppm * 1e-6);
        const std::int64_t tns = tcBaseNs_ + static_cast<std::int64_t>(static_cast<double>(tcFrames_ + i) * 1e9 / rate);
        const std::int64_t inSec = ((tns % 1000000000LL) + 1000000000LL) % 1000000000LL;
        const bool notch = (inSec % 100000000LL) < 2000000LL;
        v = notch ? 0.0f
                  : cfg_.source.amplitude *
                        static_cast<float>(std::sin(kTwoPi * cfg_.source.frequency * static_cast<double>(inSec) / 1e9));
        break;
      }
      case SimSource::Kind::wav:
        if (wav_.frames() > 0) {
          const float* fr = &wav_.samples[wavPos_ * wav_.channels];
          v = fr[0];
          if (++wavPos_ >= wav_.frames()) wavPos_ = 0;
        }
        break;
    }
    if (nanLeft_ > 0) {
      v = (nanLeft_ & 1u) ? std::numeric_limits<float>::quiet_NaN() : std::numeric_limits<float>::infinity();
      --nanLeft_;
    }
    for (std::uint32_t c = 0; c < ch; ++c) dst[static_cast<std::size_t>(i) * ch + c] = v;
  }
  genFrames_ += frames;
  tcFrames_ += frames;
}

void SimBackend::fireCapture(double t) {
  if (pendingCaptureLost_.exchange(false)) {
    cap_.alive = false;
    if (cb_) cb_->onDeviceEvent(DeviceEvent::captureLost);
    return;
  }
  if (pendingSilentCapture_.exchange(false)) {
    cap_.alive = false;
    return;
  }
  const double stall = pendingStallCapture_.exchange(0.0);
  if (stall > 0.0) cap_.stallUntil = t + stall;
  const std::uint32_t nan = pendingNaN_.exchange(0);
  if (nan) nanLeft_ = nan;
  if (cap_.stallUntil > t) {
    // 卡住期間：裝置時鐘照走，資料遺失（不呼叫回呼）
    generate(capBuf_.data(), cfg_.capture.periodFrames);
  } else {
    generate(capBuf_.data(), cfg_.capture.periodFrames);
    if (cb_) cb_->onCapture(capBuf_.data(), cfg_.capture.periodFrames, cfg_.captureChannels);
    captureFired_.fetch_add(1);
  }
  scheduleNext(cap_, cfg_.capture, 0.0);
}

void SimBackend::firePlayback(double t) {
  if (pendingPlaybackLost_.exchange(false)) {
    play_.alive = false;
    if (cb_) cb_->onDeviceEvent(DeviceEvent::playbackLost);
    return;
  }
  const double stall = pendingStallPlayback_.exchange(0.0);
  if (stall > 0.0) play_.stallUntil = t + stall;
  const double late = pendingLatePlayback_.exchange(0.0);
  if (play_.stallUntil > t) {
    // 回呼卡住：裝置播放靜音（不呼叫回呼）
    std::fill(playBuf_.begin(), playBuf_.end(), 0.0f);
  } else {
    if (cb_) cb_->onPlayback(playBuf_.data(), cfg_.playback.periodFrames, cfg_.playbackChannels);
    playbackFired_.fetch_add(1);
  }
  if (recording_ && recFramesLeft_ > 0) {
    const auto n = static_cast<std::uint32_t>(std::min<std::uint64_t>(recFramesLeft_, cfg_.playback.periodFrames));
    rec_.write(playBuf_.data(), n);
    recFramesLeft_ -= n;
  }
  if (tap_) tap_(playBuf_.data(), cfg_.playback.periodFrames, cfg_.playbackChannels, t);
  scheduleNext(play_, cfg_.playback, late / 1000.0);
}

bool SimBackend::step(double limit) {
  if (!running_.load()) return false;
  const double inf = std::numeric_limits<double>::infinity();
  const double tc = cap_.alive ? cap_.fire : inf;
  const double tp = play_.alive ? play_.fire : inf;
  const double t = std::min(tc, tp);
  if (t == inf || t > limit) return false;
  now_.store(t, std::memory_order_release);
  if (tc <= tp) fireCapture(t);
  else firePlayback(t);
  return true;
}

void SimBackend::runFor(double seconds, const std::function<void(double)>& poll, double pollInterval) {
  const double end = now() + seconds;
  double nextPoll = poll ? now() + pollInterval : std::numeric_limits<double>::infinity();
  while (true) {
    const double inf = std::numeric_limits<double>::infinity();
    const double tc = (running_.load() && cap_.alive) ? cap_.fire : inf;
    const double tp = (running_.load() && play_.alive) ? play_.fire : inf;
    const double tev = std::min(tc, tp);
    if (nextPoll <= tev && nextPoll <= end) {
      now_.store(nextPoll, std::memory_order_release);
      poll(nextPoll);
      nextPoll += pollInterval;
      continue;
    }
    if (tev > end) break;
    if (!step(end)) break;
  }
  now_.store(end, std::memory_order_release);
}

void SimBackend::threadMain() {
  using Clock = std::chrono::steady_clock;
  const auto wall0 = Clock::now();
  const double v0 = now();
  const double speed = cfg_.speed > 0 ? cfg_.speed : 1.0;
  while (!stopReq_.load()) {
    const double inf = std::numeric_limits<double>::infinity();
    const double tc = cap_.alive ? cap_.fire : inf;
    const double tp = play_.alive ? play_.fire : inf;
    double t = std::min(tc, tp);
    if (t == inf) t = now() + 0.05;  // 兩個都消失：空轉等待停止
    const auto due = wall0 + std::chrono::duration_cast<Clock::duration>(std::chrono::duration<double>((t - v0) / speed));
    while (!stopReq_.load() && Clock::now() < due) {
      const auto remain = due - Clock::now();
      std::this_thread::sleep_for(std::min<Clock::duration>(remain, std::chrono::milliseconds(20)));
    }
    if (stopReq_.load()) break;
    if (!step(t)) now_.store(t, std::memory_order_release);
  }
}

}}  // namespace es::engine
