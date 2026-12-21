// SPDX-License-Identifier: MPL-2.0
// 跨裝置時脈漂移補償的控制器：以輸出裝置為主時鐘，量測「輸入→輸出」環形緩衝的水位，
// 用二階 PI 迴路微調重採樣比率，使水位維持在目標值。
//   x  = (水位 - 目標) / 輸入取樣率      （秒）
//   c  = Kp·x̄ + ∫Ki·x̄ dt                （比率修正，正值 = 消耗得快一點）
//   Kp = 2ζωn，Ki = ωn²
// 開機先用較寬的頻寬快速鎖定（acquire），之後在 acquireSeconds 內平滑收窄到追蹤頻寬，
// 讓穩態時的比率幾乎不隨抖動起伏（音高偏移遠低於可聽門檻）。
#pragma once

namespace es { namespace engine {

class DriftController {
 public:
  struct Settings {
    double acquireBandwidthHz = 0.08;
    double trackBandwidthHz = 0.01;
    double acquireSeconds = 30.0;
    double damping = 0.9;
    double smoothingSeconds = 0.25;
    double maxCorrection = 0.005;  // ±5000 ppm；真實裝置通常在 ±100 ppm 內
  };
  void prepare(double inRate, const Settings& s) noexcept {
    inRate_ = inRate;
    s_ = s;
    reset();
  }
  void prepare(double inRate) noexcept { prepare(inRate, Settings{}); }
  void reset() noexcept {
    smoothed_ = 0.0;
    integ_ = 0.0;
    correction_ = 0.0;
    elapsed_ = 0.0;
    primed_ = false;
    saturated_ = false;
  }
  // 每個輸出回呼呼叫一次；回傳新的比率修正
  double update(double fillFrames, double targetFrames, double dtSeconds) noexcept;
  double correction() const noexcept { return correction_; }
  double integratorEstimate() const noexcept { return integ_; }  // 穩態時 ≈ 實際相對漂移
  double smoothedErrorSeconds() const noexcept { return smoothed_; }
  bool saturated() const noexcept { return saturated_; }
  // 水位大幅跳動後（丟棄或重新預填）呼叫：保留積分項（漂移估計），只重置濾波
  void rebase() noexcept {
    primed_ = false;
  }

 private:
  Settings s_;
  double inRate_ = 48000.0;
  double smoothed_ = 0.0;
  double integ_ = 0.0;
  double correction_ = 0.0;
  double elapsed_ = 0.0;
  bool primed_ = false;
  bool saturated_ = false;
};

}}  // namespace es::engine
