// SPDX-License-Identifier: MPL-2.0
#include "processors.h"

#include <algorithm>
#include <cmath>

#include "rt.h"

namespace es { namespace engine {

// ---------------- InputGainProcessor ----------------
void InputGainProcessor::prepare(const dsp::ProcessSpec& spec) {
  gain_.prepare(spec.sampleRate, 0.020);
  gain_.snapTo(dbToGain(db_));
}
void InputGainProcessor::reset() noexcept { gain_.snapTo(gain_.target()); }
void InputGainProcessor::setGainDb(float db) noexcept {
  if (!std::isfinite(db)) return;
  db_ = std::clamp(db, kMinDb, kMaxDb);
  gain_.setTarget(db_ <= kMinDb ? 0.0f : dbToGain(db_));
}
void InputGainProcessor::process(float* const* ch, int numChannels, int numFrames) noexcept {
  if (!gain_.isSmoothing()) {
    const float g = gain_.current();
    if (g == 1.0f) return;
    for (int c = 0; c < numChannels; ++c)
      for (int i = 0; i < numFrames; ++i) ch[c][i] *= g;
    return;
  }
  for (int i = 0; i < numFrames; ++i) {
    const float g = gain_.next();
    for (int c = 0; c < numChannels; ++c) ch[c][i] *= g;
  }
}

// ---------------- MuteProcessor ----------------
void MuteProcessor::prepare(const dsp::ProcessSpec& spec) {
  sampleRate_ = spec.sampleRate;
  gain_.prepare(sampleRate_, 0.020);
  gain_.snapTo(muted_ ? 0.0f : 1.0f);
}
void MuteProcessor::setRampSeconds(double s) noexcept { gain_.prepare(sampleRate_, s); }
void MuteProcessor::reset() noexcept { gain_.snapTo(muted_ ? 0.0f : 1.0f); }
void MuteProcessor::setMuted(bool muted) noexcept {
  muted_ = muted;
  gain_.setTarget(muted ? 0.0f : 1.0f);
}
void MuteProcessor::process(float* const* ch, int numChannels, int numFrames) noexcept {
  if (!gain_.isSmoothing()) {
    const float g = gain_.current();
    if (g == 1.0f) return;
    if (g == 0.0f) {  // 完全靜音：寫入精確的 0，不留任何殘響或 denormal
      for (int c = 0; c < numChannels; ++c) std::fill(ch[c], ch[c] + numFrames, 0.0f);
      return;
    }
    for (int c = 0; c < numChannels; ++c)
      for (int i = 0; i < numFrames; ++i) ch[c][i] *= g;
    return;
  }
  for (int i = 0; i < numFrames; ++i) {
    const float g = gain_.next();
    for (int c = 0; c < numChannels; ++c) ch[c][i] = (g == 0.0f) ? 0.0f : ch[c][i] * g;
  }
}

// ---------------- SafetyLimiter ----------------
void SafetyLimiter::prepare(const dsp::ProcessSpec& spec) {
  channels_ = std::max(1, spec.channels);
  lookahead_ = std::max(1, static_cast<int>(std::lround(spec.sampleRate * settings_.lookaheadMs / 1000.0)));
  window_ = lookahead_ + 1;
  ceiling_ = dbToGain(settings_.ceilingDb);
  // 指數釋放：每個樣本把 (1 - g) 乘上 coef
  releaseCoef_ = static_cast<float>(std::exp(-1.0 / (spec.sampleRate * settings_.releaseMs / 1000.0)));
  delay_.assign(static_cast<std::size_t>(channels_) * static_cast<std::size_t>(window_), 0.0f);
  minVal_.assign(static_cast<std::size_t>(window_), 1.0f);
  minIdx_.assign(static_cast<std::size_t>(window_), 0);
  boxRing_.assign(static_cast<std::size_t>(window_), 1.0f);
  reset();
}

void SafetyLimiter::reset() noexcept {
  std::fill(delay_.begin(), delay_.end(), 0.0f);
  std::fill(boxRing_.begin(), boxRing_.end(), 1.0f);
  delayPos_ = 0;
  minHead_ = 0;
  minCount_ = 0;
  sampleIndex_ = 0;
  released_ = 1.0f;
  boxPos_ = 0;
  boxSum_ = static_cast<double>(window_);
  boxRecalc_ = 0;
  blockMinGain_ = 1.0f;
  hardClips_ = 0;
}

void SafetyLimiter::process(float* const* ch, int numChannels, int numFrames) noexcept {
  const int nc = std::min(numChannels, channels_);
  float blockMin = 1.0f;
  for (int i = 0; i < numFrames; ++i) {
    // 1) 連動峰值與所需增益
    float peak = 0.0f;
    for (int c = 0; c < nc; ++c) {
      const float x = sanitize(ch[c][i]);
      ch[c][i] = x;
      peak = std::max(peak, std::fabs(x));
    }
    const float need = peak > ceiling_ ? ceiling_ / peak : 1.0f;

    // 2) 滑動最小值（視窗 L+1）
    while (minCount_ > 0) {
      const int back = (minHead_ + minCount_ - 1) % window_;
      if (minVal_[static_cast<std::size_t>(back)] >= need) --minCount_;
      else break;
    }
    {
      const int slot = (minHead_ + minCount_) % window_;
      minVal_[static_cast<std::size_t>(slot)] = need;
      minIdx_[static_cast<std::size_t>(slot)] = sampleIndex_;
      ++minCount_;
    }
    while (minIdx_[static_cast<std::size_t>(minHead_)] <= sampleIndex_ - window_) {
      minHead_ = (minHead_ + 1) % window_;
      --minCount_;
    }
    const float m = minVal_[static_cast<std::size_t>(minHead_)];
    ++sampleIndex_;

    // 3) 立即下壓、指數釋放
    const float rel = 1.0f - (1.0f - released_) * releaseCoef_;
    released_ = std::min(m, rel);

    // 4) 盒狀平均（長度 L+1），保證不超過延遲後那個樣本所需的增益
    boxSum_ += static_cast<double>(released_) - static_cast<double>(boxRing_[static_cast<std::size_t>(boxPos_)]);
    boxRing_[static_cast<std::size_t>(boxPos_)] = released_;
    boxPos_ = (boxPos_ + 1) % window_;
    if (++boxRecalc_ >= 8192) {  // 定期重算，避免浮點累積誤差
      boxRecalc_ = 0;
      double s = 0.0;
      for (float v : boxRing_) s += static_cast<double>(v);
      boxSum_ = s;
    }
    const float g = std::min(1.0f, static_cast<float>(boxSum_ / static_cast<double>(window_)));
    blockMin = std::min(blockMin, g);

    // 5) 延遲 L 個樣本後套用增益，最後硬截斷保險
    for (int c = 0; c < nc; ++c) {
      float* line = &delay_[static_cast<std::size_t>(c) * static_cast<std::size_t>(window_)];
      const float in = ch[c][i];
      // delayPos_ 指向最舊的樣本（L 個樣本前寫入）
      const float delayed = line[delayPos_];
      line[delayPos_] = in;
      float y = delayed * g;
      if (std::fabs(y) > ceiling_ * 1.0001f) ++hardClips_;
      if (y > ceiling_) y = ceiling_;
      else if (y < -ceiling_) y = -ceiling_;
      ch[c][i] = sanitize(y);
    }
    delayPos_ = (delayPos_ + 1) % lookahead_;  // 環長 L，先讀後寫 = 延遲 L 個樣本
  }
  // 超出設定聲道數的聲道直接消毒並夾住
  for (int c = nc; c < numChannels; ++c)
    for (int i = 0; i < numFrames; ++i) ch[c][i] = std::clamp(sanitize(ch[c][i]), -ceiling_, ceiling_);
  blockMinGain_ = blockMin;
}

}}  // namespace es::engine
