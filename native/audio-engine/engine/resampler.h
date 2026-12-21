// SPDX-License-Identifier: MPL-2.0
// 可變比率重採樣器（單聲道）。核心是 libsamplerate 0.2.2 的帶限 sinc 轉換器
// （third_party/libsamplerate，BSD-2-Clause）；這個類別只是一層轉接：
//   - 保留引擎原本使用的「先問要多少輸入、寫進來、再產生固定數量輸出」介面，engine.cpp 不必改；
//   - 漂移補償的控制迴路仍在 drift.*（自寫），這裡只負責依每個區塊給的比率做轉換。
// 比較與量測見 dsp/COMPONENTS.txt（自寫 Kaiser sinc 與 libsamplerate、speexdsp、r8brain 的 AB）。
//
// 即時安全：prepare 配置所有記憶體（libsamplerate 只在 src_new 時配置）；process 只呼叫 src_process，
// 不配置、不上鎖（以 engine-rt-guard 與 bench 的配置攔截證明）。
// 每個區塊開頭以 src_set_ratio 直接設定比率（不做區塊內的比率漸變），所以「已消耗的輸入位置」
// 可以精確地以 Σ step 計算，引擎的水位量測（bufferedAhead）不受影響。
#pragma once

#include <vector>

struct SRC_STATE_tag;

namespace es { namespace engine {

class VarResampler {
 public:
  enum class Quality { fastest, medium };
  struct Settings {
    // 相容舊設定：halfTapsAtUnity >= 12 用 medium（program 預設 16），否則用 fastest（monitor 預設 8，延遲最短）
    int halfTapsAtUnity = 16;
    double maxStepDeviation = 0.01;  // 允許比率偏離名目值 ±1%（緩衝容量依此計算）
  };
  VarResampler() = default;
  ~VarResampler();
  VarResampler(const VarResampler&) = delete;
  VarResampler& operator=(const VarResampler&) = delete;

  void prepare(double inRate, double outRate, int maxOutFrames, const Settings& s);
  void prepare(double inRate, double outRate, int maxOutFrames) { prepare(inRate, outRate, maxOutFrames, Settings{}); }
  void reset() noexcept;

  double nominalStep() const noexcept { return nominalStep_; }   // 每個輸出樣本前進幾個輸入樣本
  // 轉換器需要的前瞻（輸入樣本）：目前位置之後至少要有這麼多樣本才能產生下一個輸出
  int halfTaps() const noexcept { return half_; }
  double latencyInputFrames() const noexcept { return static_cast<double>(half_); }
  Quality quality() const noexcept { return quality_; }

  // 為了產生 nOut 個輸出，還需要再送入多少輸入樣本
  int inputNeeded(int nOut, double step) const noexcept;
  // 取得可寫入 n 個輸入樣本的位置（n 不得超過 inputCapacityLeft()）
  float* inputWritePtr() noexcept { return fifo_.data() + fifoCount_; }
  int inputCapacityLeft() const noexcept { return static_cast<int>(fifo_.size()) - fifoCount_; }
  void commitInput(int n) noexcept;
  // 產生 nOut 個輸出；輸入不足時不足的部分以 0 補並回傳 false
  bool process(float* out, int nOut, double step) noexcept;
  // 目前位置之後還有多少已緩衝的輸入樣本（含 libsamplerate 內部緩衝；用來估計總水位）
  double bufferedAhead() const noexcept { return fed_ - pos_; }

 private:
  int halfFor(double step) const noexcept;
  SRC_STATE_tag* st_ = nullptr;
  Quality quality_ = Quality::medium;
  std::vector<float> fifo_;  // 已寫入、還沒交給 libsamplerate 的輸入
  int fifoCount_ = 0;
  int half_ = 0;
  int coeffHalfLen_ = 0, indexInc_ = 1;
  double fed_ = 0.0;   // 累計送入的輸入樣本
  double pos_ = 0.0;   // 累計消耗的輸入位置（Σ step）
  double nominalStep_ = 1.0;
  double maxStep_ = 1.0;
};

}}  // namespace es::engine
