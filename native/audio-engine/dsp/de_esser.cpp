// SPDX-License-Identifier: MPL-2.0
#include "de_esser.h"

namespace es { namespace dsp {

void DeEsser::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    ctlSmooth_ = onePoleCoef(20.0, fs_ / kCtl);
    thr_.setTime(20.0, fs_);
    ratio_.setTime(20.0, fs_);
    maxRed_.setTime(20.0, fs_);
    first_ = true;
}

void DeEsser::resetImpl() noexcept {
    for (auto& s : st_) s.reset();
    gr_.y = 0.0;
    logF_ = logFTarget_;
    lp_ = makeSvf(SvfType::LowPass, fs_, std::exp(logF_), 0.70710678118654752, 0.0);
    ctlCounter_ = 0;
    thr_.snap(thr_.target);
    ratio_.snap(ratio_.target);
    maxRed_.snap(maxRed_.target);
}

void DeEsser::onParams(const DeEsserParams& p) noexcept {
    logFTarget_ = std::log(static_cast<double>(clampv(p.frequencyHz, 2000.0f, 12000.0f)));
    thr_.target = clampv(p.thresholdDb, -60.0f, 0.0f);
    ratio_.target = clampv(p.ratio, 1.0f, 20.0f);
    maxRed_.target = clampv(p.maxReductionDb, 0.0f, 24.0f);
    gr_.set(clampv(p.attackMs, 0.05f, 20.0f), clampv(p.releaseMs, 5.0f, 500.0f), fs_);
    if (first_) {
        logF_ = logFTarget_;
        lp_ = makeSvf(SvfType::LowPass, fs_, std::exp(logF_), 0.70710678118654752, 0.0);
        thr_.snap(thr_.target); ratio_.snap(ratio_.target); maxRed_.snap(maxRed_.target);
        first_ = false;
    }
}

void DeEsser::processWet(float* const* ch, int nch, int n) noexcept {
    double maxGr = 0.0;
    for (int i = 0; i < n; ++i) {
        if (ctlCounter_ == 0 && logF_ != logFTarget_) {
            logF_ = logFTarget_ + (logF_ - logFTarget_) * ctlSmooth_;
            if (std::fabs(logF_ - logFTarget_) < 1e-5) logF_ = logFTarget_;
            lp_ = makeSvf(SvfType::LowPass, fs_, std::exp(logF_), 0.70710678118654752, 0.0);
        }
        if (++ctlCounter_ == kCtl) ctlCounter_ = 0;
        double low[kMaxChannels];
        double high[kMaxChannels];
        double pk = 0.0;
        for (int c = 0; c < nch; ++c) {
            const double x = ch[c][i];
            low[c] = svfTickLow(lp_, st_[c], x);
            high[c] = x - low[c];
            pk = std::max(pk, std::fabs(high[c]));
        }
        const double thr = thr_.tick(), ratio = ratio_.tick(), maxRed = maxRed_.tick();
        const double target = std::min(maxRed, compressorGainReductionDb(levelDb(pk), thr, ratio, 6.0));
        const double gr = gr_.tick(target);
        maxGr = std::max(maxGr, gr);
        const double g = dbToGainFast(-gr);
        for (int c = 0; c < nch; ++c) ch[c][i] = static_cast<float>(currentParams().listen ? high[c] : low[c] + g * high[c]);
    }
    reportGainReduction(static_cast<float>(maxGr));
}

}}  // namespace es::dsp
