// SPDX-License-Identifier: MPL-2.0
// 齒音抑制（de-esser），分頻式、零延遲。
//
// 做法：每個聲道用一個 Q = 0.707 的 SVF 低通在 frequencyHz 分出低頻 lp，高頻部分 h = x - lp
// （兩者相加恰好等於原訊號，所以沒有衰減時輸出 = 輸入）。偵測 h 的峰值（各聲道取最大），
// 以壓縮器的軟膝靜態曲線算出衰減量、上限 maxReductionDb，再以 attack／release 平滑，
// 輸出 y = lp + g·h。效果等同一個「只在齒音出現時才往下壓的高擱架」，元音與低頻不受影響。
#pragma once

#include "dynamics.h"
#include "effect_base.h"
#include "svf.h"

namespace es { namespace dsp {

struct DeEsserParams {
    bool enabled = true;
    float frequencyHz = 6000.0f;    // 2000–12000，分頻點
    float thresholdDb = -30.0f;     // -60–0，高頻部分的偵測門檻
    float ratio = 4.0f;             // 1–20
    float maxReductionDb = 10.0f;   // 0–24
    float attackMs = 0.5f;          // 0.05–20（時間常數）
    float releaseMs = 60.0f;        // 5–500（時間常數）
    bool listen = false;           // 只供離線試聽偵測頻段，直播不允許
};

class DeEsser : public Effect<DeEsser, DeEsserParams> {
public:
    const char* typeName() const noexcept override { return "deesser"; }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const DeEsserParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    static constexpr int kCtl = 16;
    double fs_ = 48000.0;
    SvfState st_[kMaxChannels];
    SvfCoeffs lp_;
    double logF_ = 0.0, logFTarget_ = 0.0, ctlSmooth_ = 0.0;
    int ctlCounter_ = 0;
    BranchSmoother gr_;
    LinearSmoother thr_, ratio_, maxRed_;
    bool first_ = true;
};

}}  // namespace es::dsp
