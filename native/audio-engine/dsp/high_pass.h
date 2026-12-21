// SPDX-License-Identifier: MPL-2.0
// 高通濾波：切掉麥克風的低頻噪音（空調、桌面震動、喉頭爆音）。
// Butterworth 1–4 階（6／12／18／24 dB/oct），由 TPT 一階＋SVF 串接；四種斜率同時運算，
// 改變斜率時在 30 ms 內交叉淡化，改變頻率時在對數域平滑，所以都不會爆音。
#pragma once

#include "effect_base.h"
#include "svf.h"

namespace es { namespace dsp {

struct HighPassParams {
    bool enabled = true;
    float frequencyHz = 80.0f;   // 20–1000 Hz
    int slopeDbPerOct = 12;      // 6、12、18、24
};

class HighPass : public Effect<HighPass, HighPassParams> {
public:
    static constexpr float kMinFreq = 20.0f, kMaxFreq = 1000.0f;
    static int slopeToOrder(int slope) noexcept;
    const char* typeName() const noexcept override { return "highpass"; }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const HighPassParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    static constexpr int kCtl = 16;
    struct ChannelState {
        OnePoleState op1, op3;
        SvfState s2, s3, s4a, s4b;
    };
    void updateCoeffs() noexcept;

    double fs_ = 48000.0;
    ChannelState st_[kMaxChannels];
    OnePoleCoeffs c1_, c3_;
    SvfCoeffs c2_, c3s_, c4a_, c4b_;
    double logF_ = 0.0, logFTarget_ = 0.0, ctlSmooth_ = 0.0;
    int ctlCounter_ = 0;
    int activeOrder_ = 2, prevOrder_ = 2;
    double xfade_ = 1.0, xfadeStep_ = 0.001;  // 1 = 完全是 activeOrder_
    int pendingOrder_ = 2;
};

}}  // namespace es::dsp
