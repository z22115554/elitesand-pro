// SPDX-License-Identifier: MPL-2.0
#include "equalizer.h"

namespace es { namespace dsp {

namespace {
SvfType toSvf(EqBandType t) noexcept {
    switch (t) {
        case EqBandType::LowShelf: return SvfType::LowShelf;
        case EqBandType::HighShelf: return SvfType::HighShelf;
        case EqBandType::HighPass: return SvfType::HighPass;
        case EqBandType::LowPass: return SvfType::LowPass;
        default: return SvfType::Bell;
    }
}
bool isCut(EqBandType t) noexcept {
    return t == EqBandType::HighPass || t == EqBandType::LowPass;
}
EqBandType sanitizeType(EqBandType t) noexcept {
    const int v = static_cast<int>(t);
    return (v >= 0 && v <= 4) ? t : EqBandType::Bell;
}
}  // namespace

void Equalizer::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    ctlSmooth_ = onePoleCoef(20.0, fs_ / kCtl);
    outSmooth_ = onePoleCoef(20.0, fs_);
    cutStep_ = 1.0 / std::max(1.0, 0.010 * fs_);
    first_ = true;
}

void Equalizer::computeCoeffs(BandRuntime& b) noexcept {
    const double frequency = std::exp(b.logF);
    b.coeffs = makeSvf(toSvf(b.activeType), fs_, frequency, std::exp(b.logQ), b.gain);
    if (b.slope == 24)
        b.second = makeSvf(toSvf(b.activeType), fs_, frequency, 0.70710678118655, 0.0);
}

void Equalizer::resetImpl() noexcept {
    for (auto& b : bands_) {
        b.clear();
        b.activeType = b.wantType;
        b.slope = b.wantSlope;
        b.cut = b.cutTarget = b.wantCut ? 1.0 : 0.0;
        b.gain = b.gainTarget;
        b.logF = b.logFTarget;
        b.logQ = b.logQTarget;
        b.idle = (b.gain == 0.0 && !b.wantCut);
        computeCoeffs(b);
    }
    outGain_ = outGainTarget_;
    ctlCounter_ = 0;
}

void Equalizer::onParams(const EqualizerParams& p) noexcept {
    const double fmax = 0.45 * fs_;
    for (int k = 0; k < kEqBands; ++k) {
        const EqBand& in = p.bands[k];
        BandRuntime& b = bands_[k];
        b.wantType = sanitizeType(in.type);
        b.wantSlope = isCut(b.wantType) && in.slopeDbPerOct == 24 ? 24 : 12;
        b.wantCut = in.enabled && isCut(b.wantType);
        b.gainTarget = in.enabled && !b.wantCut ? static_cast<double>(clampv(in.gainDb, -18.0f, 18.0f)) : 0.0;
        b.logFTarget = std::log(clampv(static_cast<double>(in.frequencyHz), 20.0, std::min(20000.0, fmax)));
        b.logQTarget = std::log(static_cast<double>(clampv(in.q, 0.1f, 10.0f)));

    }
    outGainTarget_ = dbToGain(clampv(p.outputGainDb, -18.0f, 18.0f));
    if (first_) resetImpl();
    first_ = false;
}

void Equalizer::controlTick() noexcept {
    for (auto& b : bands_) {
        // 換類型：先把增益收到 0 dB（恆等），再換。
        const bool switching = b.activeType != b.wantType || b.slope != b.wantSlope;
        const double gt = switching ? 0.0 : b.gainTarget;
        bool changed = false;
        if (b.gain != gt) {
            b.gain = gt + (b.gain - gt) * ctlSmooth_;
            if (std::fabs(b.gain - gt) < 1e-4) b.gain = gt;
            changed = true;
        }
        if (b.logF != b.logFTarget) {
            b.logF = b.logFTarget + (b.logF - b.logFTarget) * ctlSmooth_;
            if (std::fabs(b.logF - b.logFTarget) < 1e-5) b.logF = b.logFTarget;
            changed = true;
        }
        if (b.logQ != b.logQTarget) {
            b.logQ = b.logQTarget + (b.logQ - b.logQTarget) * ctlSmooth_;
            if (std::fabs(b.logQ - b.logQTarget) < 1e-5) b.logQ = b.logQTarget;
            changed = true;
        }
        if (switching && b.gain == 0.0 && b.cut == 0.0) {
            b.activeType = b.wantType;
            b.slope = b.wantSlope;
            b.clear();
            changed = true;
        }
        if (changed) computeCoeffs(b);
        b.cutTarget = b.wantCut && b.activeType == b.wantType && b.slope == b.wantSlope ? 1.0 : 0.0;
        const bool nowIdle = (b.gain == 0.0 && gt == 0.0 && b.cut == 0.0 && b.cutTarget == 0.0);
        if (nowIdle && !b.idle) {
            b.clear();  // 恆等時輸出與狀態無關，清掉以免重新開啟時用到舊狀態
        }
        b.idle = nowIdle;
    }
}

void Equalizer::processWet(float* const* ch, int nch, int n) noexcept {
    for (int i = 0; i < n; ++i) {
        if (ctlCounter_ == 0) controlTick();
        if (++ctlCounter_ == kCtl) ctlCounter_ = 0;
        if (outGain_ != outGainTarget_) {
            outGain_ = outGainTarget_ + (outGain_ - outGainTarget_) * outSmooth_;
            if (std::fabs(outGain_ - outGainTarget_) < 1e-9) outGain_ = outGainTarget_;
        }
        for (int c = 0; c < nch; ++c) {
            double x = ch[c][i];
            for (auto& b : bands_) {
                if (b.idle) continue;
                double y = svfTick(b.coeffs, b.st[c], x);
                if (isCut(b.activeType)) {
                    if (b.slope == 24) y = svfTick(b.second, b.st2[c], y);
                    if (c == 0) b.cut += clampv(b.cutTarget - b.cut, -cutStep_, cutStep_);
                    x += (y - x) * b.cut;
                } else x = y;
            }
            ch[c][i] = static_cast<float>(x * outGain_);
        }
    }
}

}}  // namespace es::dsp
