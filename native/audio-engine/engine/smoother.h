// SPDX-License-Identifier: MPL-2.0
// 線性增益平滑器：任何增益、旁通、靜音的改變都經過固定長度的斜坡，避免拉鍊聲與爆音。
#pragma once

#include <cstdint>

namespace es { namespace engine {

class LinearSmoother {
 public:
  void prepare(double sampleRate, double rampSeconds) noexcept {
    rampFrames_ = static_cast<std::int32_t>(sampleRate * rampSeconds);
    if (rampFrames_ < 1) rampFrames_ = 1;
  }
  void snapTo(float v) noexcept {
    current_ = target_ = v;
    step_ = 0.0f;
    remaining_ = 0;
  }
  void setTarget(float v) noexcept {
    if (v == target_) return;
    target_ = v;
    remaining_ = rampFrames_;
    step_ = (target_ - current_) / static_cast<float>(remaining_);
  }
  float next() noexcept {
    if (remaining_ > 0) {
      current_ += step_;
      if (--remaining_ == 0) current_ = target_;
    }
    return current_;
  }
  bool isSmoothing() const noexcept { return remaining_ > 0; }
  float current() const noexcept { return current_; }
  float target() const noexcept { return target_; }

 private:
  float current_ = 0.0f;
  float target_ = 0.0f;
  float step_ = 0.0f;
  std::int32_t remaining_ = 0;
  std::int32_t rampFrames_ = 1;
};

}}  // namespace es::engine
