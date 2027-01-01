// SPDX-License-Identifier: MPL-2.0
#pragma once
#include "../dsp/svf.h"

namespace es { namespace engine {

// Only the audience backing in the exclusive mix. Interpolate dry / fixed EQ
// rather than rebuilding filters in the callback. No buffers or extra delay.
class BackingFocus {
 public:
  void prepare(double rate) noexcept {
    bell_ = dsp::makeSvf(dsp::SvfType::Bell, rate, 2400.0, 0.9, -2.5);
    attack_ = 1.0 / (0.035 * rate);
    release_ = 1.0 / (0.180 * rate);
    reset();
  }
  void reset() noexcept {
    mix_ = 0;
    for (auto& state : states_) state.reset();
  }
  void next(float* bed, bool singing) noexcept {
    if (!singing && mix_ <= 0) return;
    mix_ = dsp::clampv(mix_ + (singing ? attack_ : -release_), 0.0, 1.0);
    if (mix_ == 0) { reset(); return; }
    for (int c = 0; c < 2; ++c) {
      const double dry = bed[c];
      bed[c] = static_cast<float>(dry + (dsp::svfTick(bell_, states_[c], dry) - dry) * mix_);
    }
  }

 private:
  dsp::SvfCoeffs bell_;
  dsp::SvfState states_[2];
  double attack_ = 0, release_ = 0, mix_ = 0;
};
}}  // namespace es::engine
