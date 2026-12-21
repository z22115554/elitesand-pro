// SPDX-License-Identifier: MPL-2.0
#pragma once

#include "drift.h"
#include "samplerate.h"
#include "spsc.h"
#include <array>
#include <atomic>
#include <cmath>
#include <memory>

namespace es { namespace engine {

// Web Audio produces 10 ms stereo packets on its own clock. Adjust only the
// music producer, never run the sample-rate converter on the dry mic callback.
class BackingClock {
 public:
  static constexpr int packetFrames = 480;
  static constexpr int sampleCount = 2 * packetFrames;
  static constexpr int target = 8 * sampleCount;
  // The first SRC block retains a short sinc lookahead. Still start on the
  // eighth packet, not the ninth, without padding the beginning of the song.
  static constexpr int prime = target - sampleCount / 8;
  static constexpr int maxSamples = 2 * (packetFrames + 32);

  bool prepare() {
    int err = 0;
    src_.reset(src_new(SRC_SINC_FASTEST, 2, &err));
    DriftController::Settings settings;
    settings.acquireBandwidthHz = settings.trackBandwidthHz;
    settings.maxCorrection = 0.001;
    drift_.prepare(48000, settings);
    ppm_.store(0, std::memory_order_relaxed);
    priming_ = 8;
    return src_ != nullptr;
  }

  // Called by the single IPC producer. Measure before adding a packet.
  bool push(SpscRing<float>& queue, const float* stereo) noexcept {
    if (!src_ || queue.freeSpace() < maxSamples) return false;
    double correction = 0;
    if (priming_) --priming_;
    else {
      const double fill = static_cast<double>(queue.capacity() - queue.freeSpace()) / 2;
      correction = drift_.update(fill, (target - sampleCount) / 2, 0.010);
    }
    std::array<float, maxSamples> samples;
    SRC_DATA block{};
    block.data_in = stereo;
    block.input_frames = packetFrames;
    block.data_out = samples.data();
    block.output_frames = maxSamples / 2;
    block.src_ratio = 1.0 / (1.0 + correction);
    if (src_process(src_.get(), &block) || block.input_frames_used != packetFrames ||
        block.output_frames_gen <= 0 || block.output_frames_gen > block.output_frames) return false;
    const auto n = static_cast<std::size_t>(block.output_frames_gen) * 2;
    ppm_.store(static_cast<int>(std::lround(correction * 1e6)), std::memory_order_relaxed);
    return queue.push(samples.data(), n) == n;
  }

  int correctionPpm() const noexcept { return ppm_.load(std::memory_order_relaxed); }

 private:
  std::unique_ptr<SRC_STATE, decltype(&src_delete)> src_{nullptr, src_delete};
  DriftController drift_;
  int priming_ = 0;
  std::atomic<int> ppm_{0};
};

}}  // namespace es::engine
