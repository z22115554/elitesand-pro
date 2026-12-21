// SPDX-License-Identifier: MPL-2.0
// 加倍（doubler／chorus）：核心是 Signalsmith Basics 1.1.0 的 Chorus（MIT）。
// 六條以 Lagrange 7 階內插讀取、緩慢調變的延遲線，等功率乾濕混合，可做立體聲擴展。
// 參數：
//   mix        0–1：乾濕比（等功率；0 = 只有乾聲）
//   depthMs    2–50：延遲調變範圍（ms；越大越像兩個人、越小越像合唱）
//   detuneCents 1–50：調變造成的音高偏移量
//   stereo     0–1.5：立體寬度（單聲道鏈時不使用）
// 零延遲（乾聲不延遲）。預設關閉。Signalsmith 標頭需要 C++20，只在 doubler.cpp 引入（pimpl）。
#pragma once

#include "effect_base.h"

#include <memory>
#include <vector>

namespace es { namespace dsp {

struct DoublerParams {
    bool enabled = false;
    float mix = 0.35f;
    float depthMs = 12.0f;
    float detuneCents = 6.0f;
    float stereo = 1.0f;
};

class Doubler : public Effect<Doubler, DoublerParams> {
public:
    static constexpr double kMaxDepthMs = 50.0;
    const char* typeName() const noexcept override { return "doubler"; }
    Doubler();
    ~Doubler() override;
    Doubler(const Doubler&) = delete;
    Doubler& operator=(const Doubler&) = delete;

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const DoublerParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
    std::vector<std::vector<float>> in_;
    int channels_ = 1;
};

}}  // namespace es::dsp
