// SPDX-License-Identifier: MPL-2.0
#include "compressor.h"

namespace es { namespace dsp {

void Compressor::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    thr_.setTime(20.0, fs_);
    ratio_.setTime(20.0, fs_);
    knee_.setTime(20.0, fs_);
    makeup_.setTime(20.0, fs_);
    first_ = true;
}

void Compressor::resetImpl() noexcept {
    gr_.y = 0.0;
    thr_.snap(thr_.target);
    ratio_.snap(ratio_.target);
    knee_.snap(knee_.target);
    makeup_.snap(makeup_.target);
    liveGr_.store(0.0f);
}

void Compressor::onParams(const CompressorParams& p) noexcept {
    thr_.target = clampv(p.thresholdDb, -60.0f, 0.0f);
    ratio_.target = clampv(p.ratio, 1.0f, 20.0f);
    knee_.target = clampv(p.kneeDb, 0.0f, 24.0f);
    makeup_.target = dbToGain(clampv(p.makeupDb, -12.0f, 24.0f));
    gr_.set(clampv(p.attackMs, 0.1f, 200.0f), clampv(p.releaseMs, 5.0f, 2000.0f), fs_);
    if (first_) {
        thr_.snap(thr_.target); ratio_.snap(ratio_.target); knee_.snap(knee_.target); makeup_.snap(makeup_.target);
        first_ = false;
    }
}

void Compressor::processWet(float* const* ch, int nch, int n) noexcept {
    double maxGr = 0.0;
    for (int i = 0; i < n; ++i) {
        double pk = 0.0;
        for (int c = 0; c < nch; ++c) pk = std::max(pk, static_cast<double>(std::fabs(ch[c][i])));
        const double thr = thr_.tick(), ratio = ratio_.tick(), knee = knee_.tick(), makeup = makeup_.tick();
        const double target = compressorGainReductionDb(levelDb(pk), thr, ratio, knee);
        const double gr = gr_.tick(target);
        maxGr = std::max(maxGr, gr);
        const double g = makeup * dbToGainFast(-gr);
        for (int c = 0; c < nch; ++c) ch[c][i] = static_cast<float>(ch[c][i] * g);
    }
    liveGr_.store(static_cast<float>(gr_.y));
    reportGainReduction(static_cast<float>(maxGr));
}

}}  // namespace es::dsp
