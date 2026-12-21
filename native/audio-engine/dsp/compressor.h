// SPDX-License-Identifier: MPL-2.0
// 壓縮器：前饋、對數域、軟膝、立體聲連動（取各聲道絕對值最大者）、零延遲。
// 增益衰減量可由 meter().gainReductionDb（每區塊最大值）或 currentGainReductionDb() 讀取。
#pragma once

#include "dynamics.h"
#include "effect_base.h"

namespace es { namespace dsp {

struct CompressorParams {
    bool enabled = true;
    float thresholdDb = -18.0f;  // -60–0
    float ratio = 3.0f;          // 1–20
    float kneeDb = 6.0f;         // 0–24
    float attackMs = 5.0f;       // 0.1–200（時間常數）
    float releaseMs = 120.0f;    // 5–2000（時間常數）
    float makeupDb = 0.0f;       // -12–24
};

class Compressor : public Effect<Compressor, CompressorParams> {
public:
    const char* typeName() const noexcept override { return "compressor"; }
    float currentGainReductionDb() const noexcept { return liveGr_.load(); }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const CompressorParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    double fs_ = 48000.0;
    BranchSmoother gr_;
    LinearSmoother thr_, ratio_, knee_, makeup_;
    AtomicFloat liveGr_;
    bool first_ = true;
};

}}  // namespace es::dsp
