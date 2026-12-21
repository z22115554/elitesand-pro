// SPDX-License-Identifier: MPL-2.0
// 骨架用的最小處理器：輸入增益、靜音、安全限幅器。完整人聲效果器由 L2（dsp/）提供。
#pragma once

#include <vector>

#include "../dsp/processor.h"
#include "smoother.h"

namespace es { namespace engine {

// 輸入增益（dB），20 ms 線性平滑。setGainDb 只能在音訊執行緒（區塊之間）呼叫，
// 由處理鏈的參數佇列負責交接。
class InputGainProcessor final : public dsp::Processor {
 public:
  static constexpr float kMinDb = -60.0f;
  static constexpr float kMaxDb = 24.0f;
  void prepare(const dsp::ProcessSpec& spec) override;
  void reset() noexcept override;
  void process(float* const* ch, int numChannels, int numFrames) noexcept override;
  void setGainDb(float db) noexcept;
  float gainDb() const noexcept { return db_; }

 private:
  LinearSmoother gain_;
  float db_ = 0.0f;
};

// 靜音：mute=true 時 20 ms 淡出到「精確的 0」，解除時 20 ms 淡入。
class MuteProcessor final : public dsp::Processor {
 public:
  void prepare(const dsp::ProcessSpec& spec) override;
  void reset() noexcept override;
  void process(float* const* ch, int numChannels, int numFrames) noexcept override;
  void setMuted(bool muted) noexcept;
  void setRampSeconds(double s) noexcept;
  bool muted() const noexcept { return muted_; }
  // 目前（最後一個樣本）的增益；0 代表已完全靜音。
  float currentGain() const noexcept { return gain_.current(); }

 private:
  LinearSmoother gain_;
  double sampleRate_ = 48000.0;
  bool muted_ = true;  // 預設靜音
};

// 人聲用安全限幅器：
//  - lookahead（預設 1.5 ms）＋連動多聲道峰值偵測：先算每個樣本需要的增益，
//    取 lookahead 視窗內的最小值，套上指數釋放，再做同長度的盒狀平均。
//    可證明：輸出增益 ≤ 該樣本所需增益，所以不需要靠硬截斷，持續過載時
//    失真遠低於「零反應時間逐樣本壓縮」。
//  - 代價：固定延遲 = lookahead 樣本數（48 kHz 時 72 frames = 1.5 ms），由 latencyFrames() 回報。
//  - 最後仍保留硬截斷與 NaN／Inf 消毒，作為數值保險。
class SafetyLimiter final : public dsp::Processor {
 public:
  struct Settings {
    float ceilingDb = -1.0f;
    double lookaheadMs = 1.5;
    double releaseMs = 120.0;
  };
  SafetyLimiter() = default;
  explicit SafetyLimiter(const Settings& s) : settings_(s) {}
  void prepare(const dsp::ProcessSpec& spec) override;
  void reset() noexcept override;
  void process(float* const* ch, int numChannels, int numFrames) noexcept override;
  int latencyFrames() const noexcept override { return lookahead_; }
  // 上一個區塊中最小的增益（1 = 沒有壓縮）。
  float lastBlockMinGain() const noexcept { return blockMinGain_; }
  float ceiling() const noexcept { return ceiling_; }
  // 硬截斷實際介入（超過上限 0.01% 以上）的樣本數；lookahead 正常時應為 0
  unsigned long long hardClipCount() const noexcept { return hardClips_; }

 private:
  Settings settings_;
  int channels_ = 0;
  int lookahead_ = 0;   // L
  int window_ = 1;      // L + 1
  float ceiling_ = 0.89f;
  float releaseCoef_ = 0.0f;
  // 音訊延遲線（每聲道 window_ 長度的環）
  std::vector<float> delay_;
  int delayPos_ = 0;
  // 滑動最小值：單調佇列（固定容量的環）
  std::vector<float> minVal_;
  std::vector<long long> minIdx_;
  int minHead_ = 0, minCount_ = 0;
  long long sampleIndex_ = 0;
  float released_ = 1.0f;
  // 盒狀平均
  std::vector<float> boxRing_;
  int boxPos_ = 0;
  double boxSum_ = 0.0;
  int boxRecalc_ = 0;
  float blockMinGain_ = 1.0f;
  unsigned long long hardClips_ = 0;
};

}}  // namespace es::engine
