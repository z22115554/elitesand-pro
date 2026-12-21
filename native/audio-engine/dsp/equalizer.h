// SPDX-License-Identifier: MPL-2.0
// 參數等化器：八段，可選低擱架、鐘形、高擱架、低通或高通。零延遲。
// 預設：低擱架 120 Hz、鐘形 300 Hz、鐘形 2.5 kHz、鐘形 5 kHz、高擱架 10 kHz，增益全為 0 dB。
// 鐘形及擱架在增益 0 dB 時為恆等。高低通改用 10 ms 乾濕淡化。
//   - 關閉一段 = 把增益平滑到 0 dB 後停算；
//   - 換類型 = 先平滑到 0 dB、換類型、再平滑到新增益；整個過程都不爆音。
#pragma once

#include "effect_base.h"
#include "svf.h"

namespace es { namespace dsp {

enum class EqBandType : int { LowShelf = 0, Bell = 1, HighShelf = 2, HighPass = 3, LowPass = 4 };

struct EqBand {
    bool enabled = false;
    EqBandType type = EqBandType::Bell;
    float frequencyHz = 1000.0f;  // 20–20000（實際上限 0.45·fs）
    float gainDb = 0.0f;          // -18–18
    float q = 0.707f;             // 0.1–10
    int slopeDbPerOct = 12;      // 高低通 12 或 24 dB/oct
};

constexpr int kEqBands = 8;

struct EqualizerParams {
    bool enabled = true;
    EqBand bands[kEqBands] = {
        {true, EqBandType::LowShelf, 120.0f, 0.0f, 0.707f},
        {true, EqBandType::Bell, 300.0f, 0.0f, 1.0f},
        {true, EqBandType::Bell, 2500.0f, 0.0f, 1.0f},
        {true, EqBandType::Bell, 5000.0f, 0.0f, 1.0f},
        {true, EqBandType::HighShelf, 10000.0f, 0.0f, 0.707f},
    };
    float outputGainDb = 0.0f;    // -18–18
};

class Equalizer : public Effect<Equalizer, EqualizerParams> {
public:
    const char* typeName() const noexcept override { return "eq"; }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const EqualizerParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    static constexpr int kCtl = 16;
    struct BandRuntime {
        EqBandType activeType = EqBandType::Bell, wantType = EqBandType::Bell;
        double gain = 0.0, gainTarget = 0.0;
        double logF = 0.0, logFTarget = 0.0;
        double logQ = 0.0, logQTarget = 0.0;
        SvfCoeffs coeffs, second;
        SvfState st[kMaxChannels], st2[kMaxChannels];
        int slope = 12, wantSlope = 12;
        bool wantCut = false;
        double cut = 0.0, cutTarget = 0.0;
        void clear() noexcept {
            for (auto& s : st) s.reset();
            for (auto& s : st2) s.reset();
        }
        bool idle = true;
    };
    void computeCoeffs(BandRuntime& b) noexcept;
    void controlTick() noexcept;

    double fs_ = 48000.0, ctlSmooth_ = 0.0, cutStep_ = 0.0;
    int ctlCounter_ = 0;
    BandRuntime bands_[kEqBands];
    double outGain_ = 1.0, outGainTarget_ = 1.0, outSmooth_ = 0.0;
    bool first_ = true;
};

}}  // namespace es::dsp
