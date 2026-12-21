// SPDX-License-Identifier: MPL-2.0
// 飽和（saturation）：核心是 Signalsmith Basics 1.1.0 的 Crunch（MIT）。
// 2 倍超取樣（FIR）＋抗混疊（ADAA）的軟性削波，輸入先低切（低頻不推動失真）、失真後再低通（tone），
// 自動補償增益（drive 加大時整體響度大致不變）。這層轉接再加上乾濕比（乾聲延遲對齊）與輸出增益。
// 參數：
//   driveDb   -12–40：推動量（dB）
//   toneHz    100–20000：失真成分的亮度上限
//   cutHz     20–500：低於這個頻率的成分不推動失真
//   mix       0–1：乾濕比（人聲建議 0.2–0.5）
//   outputDb  -12–12：輸出增益
// 延遲：固定 32 個樣本（超取樣濾波器；48 kHz 約 0.67 ms）。
// 有延遲，所以關閉時引擎不把它建進鏈裡（和降噪一樣），監聽路徑也不含它（見 engine/fx_state.cpp）。
// 預設關閉。Signalsmith 標頭需要 C++20，只在 saturation.cpp 引入（pimpl）。
#pragma once

#include "dynamics.h"
#include "effect_base.h"

#include <memory>
#include <vector>

namespace es { namespace dsp {

struct SaturationParams {
    bool enabled = false;
    float driveDb = 8.0f;
    float toneHz = 7000.0f;
    float cutHz = 120.0f;
    float mix = 0.35f;
    float outputDb = 0.0f;
};

class Saturation : public Effect<Saturation, SaturationParams> {
public:
    static constexpr int kLatency = 32;
    const char* typeName() const noexcept override { return "saturation"; }
    Saturation();
    ~Saturation() override;
    Saturation(const Saturation&) = delete;
    Saturation& operator=(const Saturation&) = delete;

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const SaturationParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return kLatency; }

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
    std::vector<std::vector<float>> in_, out_, dryRing_;
    int ringPos_ = 0;
    int channels_ = 1;
    LinearSmoother mix_, out_gain_;
};

}}  // namespace es::dsp
