// SPDX-License-Identifier: MPL-2.0
#include "drift.h"

#include <algorithm>
#include <cmath>

namespace es { namespace engine {

double DriftController::update(double fillFrames, double targetFrames, double dt) noexcept {
  if (!(dt > 0.0) || !std::isfinite(fillFrames)) return correction_;
  const double x = (fillFrames - targetFrames) / inRate_;
  if (!primed_) {
    smoothed_ = x;
    primed_ = true;
  } else {
    const double a = std::min(1.0, dt / s_.smoothingSeconds);
    smoothed_ += a * (x - smoothed_);
  }
  elapsed_ += dt;
  // 頻寬排程：acquire → track（對數內插）
  double bw = s_.trackBandwidthHz;
  if (elapsed_ < s_.acquireSeconds) {
    const double t = elapsed_ / s_.acquireSeconds;
    bw = std::exp(std::log(s_.acquireBandwidthHz) * (1.0 - t) + std::log(s_.trackBandwidthHz) * t);
  }
  const double wn = 2.0 * 3.14159265358979323846 * bw;
  const double kp = 2.0 * s_.damping * wn;
  const double ki = wn * wn;
  integ_ += ki * smoothed_ * dt;
  integ_ = std::clamp(integ_, -s_.maxCorrection, s_.maxCorrection);
  double c = kp * smoothed_ + integ_;
  saturated_ = std::fabs(c) >= s_.maxCorrection;
  correction_ = std::clamp(c, -s_.maxCorrection, s_.maxCorrection);
  return correction_;
}

}}  // namespace es::engine
