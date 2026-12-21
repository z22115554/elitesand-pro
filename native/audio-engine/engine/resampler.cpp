// SPDX-License-Identifier: MPL-2.0
#include "resampler.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "samplerate.h"

namespace es { namespace engine {

namespace {
// libsamplerate 0.2.2 src_sinc.c 的濾波器常數（係數表長度 - 2、每個輸入樣本的係數間距）。
// 用來算出轉換器每次產生輸出前需要的前瞻：lrint((coeff_half_len + 2) / increment / min(ratio, 1)) + 1。
// tests/test_core.cpp 會驗證「剛好送 inputNeeded() 個樣本就能產生完整輸出」，常數錯了測試會失敗。
constexpr int kFastCoeffHalfLen = 2462, kFastInc = 128;
constexpr int kMidCoeffHalfLen = 22436, kMidInc = 491;
}  // namespace

VarResampler::~VarResampler() {
  if (st_) src_delete(st_);
}

int VarResampler::halfFor(double step) const noexcept {
  double count = (coeffHalfLen_ + 2.0) / indexInc_;
  const double ratio = 1.0 / step;  // libsamplerate 的 ratio = 輸出 / 輸入
  if (ratio < 1.0) count /= ratio;
  return static_cast<int>(std::lrint(count)) + 1;
}

void VarResampler::prepare(double inRate, double outRate, int maxOutFrames, const Settings& s) {
  if (st_) {
    src_delete(st_);
    st_ = nullptr;
  }
  quality_ = s.halfTapsAtUnity >= 12 ? Quality::medium : Quality::fastest;
  coeffHalfLen_ = quality_ == Quality::medium ? kMidCoeffHalfLen : kFastCoeffHalfLen;
  indexInc_ = quality_ == Quality::medium ? kMidInc : kFastInc;
  nominalStep_ = inRate / outRate;
  maxStep_ = nominalStep_ * (1.0 + s.maxStepDeviation);
  int err = 0;
  st_ = src_new(quality_ == Quality::medium ? SRC_SINC_MEDIUM_QUALITY : SRC_SINC_FASTEST, 1, &err);
  half_ = halfFor(maxStep_);
  const int maxIn = static_cast<int>(std::ceil(maxOutFrames * maxStep_)) + 2 * half_ + 16;
  fifo_.assign(static_cast<std::size_t>(maxIn), 0.0f);
  reset();
}

void VarResampler::reset() noexcept {
  if (st_) {
    src_reset(st_);
    src_set_ratio(st_, 1.0 / nominalStep_);
  }
  fifoCount_ = 0;
  fed_ = 0.0;
  pos_ = 0.0;
}

int VarResampler::inputNeeded(int nOut, double step) const noexcept {
  if (nOut <= 0) return 0;
  // 產生第 nOut 個輸出時的位置 = pos_ + (nOut - 1)·step；轉換器要求位置之後「多於」half 個樣本
  const double last = pos_ + static_cast<double>(nOut - 1) * step;
  const double need = std::floor(last) + 1.0 + static_cast<double>(std::max(half_, halfFor(step))) + 1.0;
  return std::max(0, static_cast<int>(need - fed_));
}

void VarResampler::commitInput(int n) noexcept {
  const int k = std::clamp(n, 0, inputCapacityLeft());
  fifoCount_ += k;
  fed_ += k;
}

bool VarResampler::process(float* out, int nOut, double step) noexcept {
  if (nOut <= 0) return true;
  if (!st_ || !(step > 0.0)) {
    std::fill(out, out + nOut, 0.0f);
    return false;
  }
  bool complete = true;
  const int need = inputNeeded(nOut, step);
  if (need > 0) {  // 不足：補 0（呼叫端應已計為斷音）
    const int n = std::min(need, inputCapacityLeft());
    std::fill(fifo_.begin() + fifoCount_, fifo_.begin() + fifoCount_ + n, 0.0f);
    fifoCount_ += n;
    fed_ += n;
    complete = false;
  }
  const double ratio = 1.0 / step;
  src_set_ratio(st_, ratio);  // 不做區塊內漸變：消耗位置 = Σ step，可精確追蹤
  SRC_DATA d;
  std::memset(&d, 0, sizeof d);
  d.src_ratio = ratio;
  d.end_of_input = 0;
  int produced = 0;
  int consumedTotal = 0;
  for (int guard = 0; guard < 4 && produced < nOut; ++guard) {
    d.data_in = fifo_.data() + consumedTotal;
    d.input_frames = fifoCount_ - consumedTotal;
    d.data_out = out + produced;
    d.output_frames = nOut - produced;
    if (src_process(st_, &d) != 0) break;
    consumedTotal += static_cast<int>(d.input_frames_used);
    produced += static_cast<int>(d.output_frames_gen);
    if (d.output_frames_gen == 0 && d.input_frames_used == 0) break;
  }
  if (produced < nOut) {
    std::fill(out + produced, out + nOut, 0.0f);
    complete = false;
  }
  // 交給轉換器的樣本移出 FIFO
  const int keep = fifoCount_ - consumedTotal;
  if (keep > 0 && consumedTotal > 0)
    std::memmove(fifo_.data(), fifo_.data() + consumedTotal, sizeof(float) * static_cast<std::size_t>(keep));
  fifoCount_ = std::max(0, keep);
  pos_ += static_cast<double>(produced) * step;
  // 數值保持在小範圍：fed_ 與 pos_ 同減整數部分
  if (pos_ > 1.0e6) {
    const double k = std::floor(pos_);
    pos_ -= k;
    fed_ -= k;
  }
  return complete;
}

}}  // namespace es::engine
