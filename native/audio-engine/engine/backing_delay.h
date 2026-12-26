// SPDX-License-Identifier: MPL-2.0
// 獨佔監聽時，伴奏與人聲在引擎裡混成一路送出。人聲多了延遲（修音、降噪），
// 伴奏就要晚同樣的時間，否則觀眾聽到的人聲會落後。改變延遲時以 20 ms 交叉淡化。
#pragma once

#include <algorithm>
#include <cstdint>
#include <vector>

namespace es { namespace engine {

class BackingDelay {
 public:
  void prepare(double sampleRate, int maxDelay) {
    std::size_t size = 1;
    while (size < static_cast<std::size_t>(std::max(0, maxDelay)) + 1) size <<= 1;
    ring_.assign(size * 2, 0.0f);
    mask_ = size - 1;
    max_ = static_cast<int>(size) - 1;
    fadeLen_ = std::max(1, static_cast<int>(0.020 * sampleRate));
    reset();
  }
  void reset() noexcept {
    std::fill(ring_.begin(), ring_.end(), 0.0f);
    pos_ = 0;
    fade_ = 0;
    fresh_ = true;
  }
  // 換算成延遲後的一格（左右聲道）。wanted 在淡化期間改變時，等這次淡化結束再處理。
  void setDelay(int wanted) noexcept {
    wanted = std::clamp(wanted, 0, max_);
    if (fresh_) {
      from_ = to_ = wanted;
      fresh_ = false;
    } else if (fade_ == 0 && wanted != to_) {
      from_ = to_;
      to_ = wanted;
      fade_ = fadeLen_;
    }
  }
  void next(float left, float right, float out[2]) noexcept {
    ring_[2 * (pos_ & mask_)] = left;
    ring_[2 * (pos_ & mask_) + 1] = right;
    const float mix = fade_ > 0 ? static_cast<float>(fade_) / static_cast<float>(fadeLen_) : 0.0f;
    for (std::size_t c = 0; c < 2; ++c) {
      const float now = ring_[2 * ((pos_ - static_cast<std::size_t>(to_)) & mask_) + c];
      out[c] = fade_ > 0 ? now + (ring_[2 * ((pos_ - static_cast<std::size_t>(from_)) & mask_) + c] - now) * mix : now;
    }
    if (fade_ > 0) --fade_;
    ++pos_;
  }

 private:
  std::vector<float> ring_;
  std::size_t mask_ = 0, pos_ = 0;
  int max_ = 0, from_ = 0, to_ = 0, fade_ = 0, fadeLen_ = 1;
  bool fresh_ = true;
};

}}  // namespace es::engine
