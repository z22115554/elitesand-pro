// SPDX-License-Identifier: MPL-2.0
#include "high_pass.h"

namespace es { namespace dsp {

int HighPass::slopeToOrder(int slope) noexcept {
    if (slope <= 9) return 1;
    if (slope <= 15) return 2;
    if (slope <= 21) return 3;
    return 4;
}

void HighPass::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    ctlSmooth_ = onePoleCoef(20.0, fs_ / kCtl);
    xfadeStep_ = 1.0 / std::max(1.0, 0.030 * fs_);
}

void HighPass::resetImpl() noexcept {
    for (auto& s : st_) s = ChannelState{};
    logF_ = logFTarget_;
    activeOrder_ = prevOrder_ = pendingOrder_;
    xfade_ = 1.0;
    ctlCounter_ = 0;
    updateCoeffs();
}

void HighPass::onParams(const HighPassParams& p) noexcept {
    logFTarget_ = std::log(static_cast<double>(clampv(p.frequencyHz, kMinFreq, kMaxFreq)));
    pendingOrder_ = slopeToOrder(p.slopeDbPerOct);
}

void HighPass::updateCoeffs() noexcept {
    const double f = std::exp(logF_);
    c1_ = makeOnePole(fs_, f);
    c3_ = c1_;
    c2_ = makeSvf(SvfType::HighPass, fs_, f, 0.70710678118654752, 0.0);
    c3s_ = makeSvf(SvfType::HighPass, fs_, f, 1.0, 0.0);
    c4a_ = makeSvf(SvfType::HighPass, fs_, f, 0.54119610014619698, 0.0);
    c4b_ = makeSvf(SvfType::HighPass, fs_, f, 1.30656296487637652, 0.0);
}

void HighPass::processWet(float* const* ch, int nch, int n) noexcept {
    for (int i = 0; i < n; ++i) {
        if (ctlCounter_ == 0) {
            if (logF_ != logFTarget_) {
                logF_ = logFTarget_ + (logF_ - logFTarget_) * ctlSmooth_;
                if (std::fabs(logF_ - logFTarget_) < 1e-5) logF_ = logFTarget_;
                updateCoeffs();
            }
            if (xfade_ >= 1.0 && pendingOrder_ != activeOrder_) {
                prevOrder_ = activeOrder_;
                activeOrder_ = pendingOrder_;
                xfade_ = 0.0;
            }
        }
        if (++ctlCounter_ == kCtl) ctlCounter_ = 0;
        const bool fading = xfade_ < 1.0;
        if (fading) xfade_ = std::min(1.0, xfade_ + xfadeStep_);
        for (int c = 0; c < nch; ++c) {
            ChannelState& s = st_[c];
            const double x = ch[c][i];
            double y[5];
            y[1] = onePoleHigh(c1_, s.op1, x);
            y[2] = svfTick(c2_, s.s2, x);
            y[3] = svfTick(c3s_, s.s3, onePoleHigh(c3_, s.op3, x));
            y[4] = svfTick(c4b_, s.s4b, svfTick(c4a_, s.s4a, x));
            double out = y[activeOrder_];
            if (fading) out = y[prevOrder_] + (out - y[prevOrder_]) * xfade_;
            ch[c][i] = static_cast<float>(out);
        }
    }
}

}}  // namespace es::dsp
