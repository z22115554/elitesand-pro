// SPDX-License-Identifier: MPL-2.0
// 健康資訊：音訊執行緒以 relaxed atomic 累加，控制執行緒讀取快照。
#pragma once

#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>

namespace es { namespace engine {

// 回呼耗時分布：對數分桶，每八度 3 桶，從 1 µs 起共 60 桶（上限約 1 秒）。
class CallbackTimer {
 public:
  static constexpr int kBuckets = 60;
  static constexpr int kPerOctave = 3;
  static double bucketUpperUs(int b) noexcept { return std::pow(2.0, static_cast<double>(b + 1) / kPerOctave); }

  void record(double us, double periodUs) noexcept {
    int b = 0;
    if (us > 1.0) b = static_cast<int>(std::floor(std::log2(us) * kPerOctave));
    if (b < 0) b = 0;
    if (b >= kBuckets) b = kBuckets - 1;
    buckets_[static_cast<std::size_t>(b)].fetch_add(1, std::memory_order_relaxed);
    count_.fetch_add(1, std::memory_order_relaxed);
    if (us > maxUs_.load(std::memory_order_relaxed)) maxUs_.store(us, std::memory_order_relaxed);
    sumUs_.store(sumUs_.load(std::memory_order_relaxed) + us, std::memory_order_relaxed);
    if (periodUs > 0.0) {
      if (us > 0.7 * periodUs) over70_.fetch_add(1, std::memory_order_relaxed);
      if (us > 0.9 * periodUs) over90_.fetch_add(1, std::memory_order_relaxed);
      if (us > periodUs) over100_.fetch_add(1, std::memory_order_relaxed);
    }
  }
  void clear() noexcept {
    for (auto& b : buckets_) b.store(0, std::memory_order_relaxed);
    count_.store(0);
    maxUs_.store(0.0);
    sumUs_.store(0.0);
    over70_.store(0);
    over90_.store(0);
    over100_.store(0);
  }
  struct Snapshot {
    std::uint64_t count = 0;
    double meanUs = 0, p50Us = 0, p99Us = 0, p999Us = 0, maxUs = 0;
    std::uint64_t over70 = 0, over90 = 0, over100 = 0;
  };
  Snapshot snapshot() const noexcept {
    Snapshot s;
    std::array<std::uint64_t, kBuckets> b{};
    std::uint64_t total = 0;
    for (int i = 0; i < kBuckets; ++i) {
      b[static_cast<std::size_t>(i)] = buckets_[static_cast<std::size_t>(i)].load(std::memory_order_relaxed);
      total += b[static_cast<std::size_t>(i)];
    }
    s.count = total;
    s.maxUs = maxUs_.load(std::memory_order_relaxed);
    s.meanUs = total ? sumUs_.load(std::memory_order_relaxed) / static_cast<double>(total) : 0.0;
    s.over70 = over70_.load(std::memory_order_relaxed);
    s.over90 = over90_.load(std::memory_order_relaxed);
    s.over100 = over100_.load(std::memory_order_relaxed);
    auto pct = [&](double q) {
      if (!total) return 0.0;
      const double want = q * static_cast<double>(total);
      std::uint64_t acc = 0;
      for (int i = 0; i < kBuckets; ++i) {
        acc += b[static_cast<std::size_t>(i)];
        if (static_cast<double>(acc) >= want) return std::fmin(bucketUpperUs(i), s.maxUs);
      }
      return s.maxUs;
    };
    s.p50Us = pct(0.50);
    s.p99Us = pct(0.99);
    s.p999Us = pct(0.999);
    return s;
  }

 private:
  std::array<std::atomic<std::uint64_t>, kBuckets> buckets_{};
  std::atomic<std::uint64_t> count_{0};
  std::atomic<double> maxUs_{0.0};
  std::atomic<double> sumUs_{0.0};
  std::atomic<std::uint64_t> over70_{0}, over90_{0}, over100_{0};
};

struct HealthCounters {
  std::atomic<std::uint64_t> captureCallbacks{0}, playbackCallbacks{0};
  std::atomic<std::uint64_t> captureFrames{0}, playbackFrames{0};
  std::atomic<std::uint64_t> overflowEvents{0}, overflowFrames{0};   // 輸入環形緩衝滿（丟掉新資料）
  std::atomic<std::uint64_t> underrunEvents{0};                       // 輸出要資料時輸入不夠
  std::atomic<std::uint64_t> resyncDrops{0}, resyncDroppedFrames{0};  // 水位過高時丟棄至目標
  std::atomic<std::uint64_t> inputClipSamples{0};
  std::atomic<float> inputPeak{0.0f};     // 讀取者 exchange(0)
  std::atomic<float> preGatePeak{0.0f};   // 限幅後、靜音閘前
  std::atomic<float> outputPeak{0.0f};    // 實際送出的
  std::atomic<float> limiterMinGain{1.0f};
  std::atomic<double> driftCorrection{0.0};
  std::atomic<double> driftEstimate{0.0};
  std::atomic<double> fillFrames{0.0};
  std::atomic<double> targetFrames{0.0};
  std::atomic<bool> driftSaturated{false};
  std::atomic<float> gateGain{0.0f};
  std::atomic<std::uint64_t> resetsAfterFade{0};
  std::atomic<std::uint64_t> guardClipSamples{0};  // monitor：硬上限實際介入的樣本數
  std::atomic<std::uint64_t> directSlips{0};       // monitor 直接模式：為了吸收時脈差而增減的樣本數
  std::atomic<std::uint64_t> directFallbacks{0};   // 直接模式因時脈差太大改走重採樣的次數
  CallbackTimer captureTimer, playbackTimer;

  void clear() noexcept {
    captureCallbacks = 0;
    playbackCallbacks = 0;
    captureFrames = 0;
    playbackFrames = 0;
    overflowEvents = 0;
    overflowFrames = 0;
    underrunEvents = 0;
    resyncDrops = 0;
    resyncDroppedFrames = 0;
    inputClipSamples = 0;
    inputPeak = 0.0f;
    preGatePeak = 0.0f;
    outputPeak = 0.0f;
    limiterMinGain = 1.0f;
    driftCorrection = 0.0;
    driftEstimate = 0.0;
    fillFrames = 0.0;
    targetFrames = 0.0;
    driftSaturated = false;
    gateGain = 0.0f;
    resetsAfterFade = 0;
    guardClipSamples = 0;
    directSlips = 0;
    directFallbacks = 0;
    captureTimer.clear();
    playbackTimer.clear();
  }
};

}}  // namespace es::engine
