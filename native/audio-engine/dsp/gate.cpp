// SPDX-License-Identifier: MPL-2.0
#include "gate.h"

namespace es { namespace dsp {

void Gate::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    detRelease_ = onePoleCoef(10.0, fs_);
}

void Gate::resetImpl() noexcept {
    env_ = 0.0;
    open_ = false;
    holdCounter_ = 0;
    gainDb_ = range_;
    openFlag_.store(0.0f);
}

void Gate::onParams(const GateParams& p) noexcept {
    thr_ = clampv(p.thresholdDb, -90.0f, 0.0f);
    hyst_ = clampv(p.hysteresisDb, 0.0f, 24.0f);
    range_ = clampv(p.rangeDb, -90.0f, 0.0f);
    ratio_ = clampv(p.ratio, 1.0f, 50.0f);
    aAttack_ = onePoleCoef(clampv(p.attackMs, 0.05f, 50.0f), fs_);
    aRelease_ = onePoleCoef(clampv(p.releaseMs, 5.0f, 3000.0f), fs_);
    holdSamples_ = static_cast<long long>(clampv(p.holdMs, 0.0f, 2000.0f) * 0.001 * fs_ + 0.5);
}

void Gate::processWet(float* const* ch, int nch, int n) noexcept {
    double maxGr = 0.0;
    const double closeThr = thr_ - hyst_;
    for (int i = 0; i < n; ++i) {
        double pk = 0.0;
        for (int c = 0; c < nch; ++c) pk = std::max(pk, static_cast<double>(std::fabs(ch[c][i])));
        const double p2 = pk * pk;
        env_ = flushTiny(p2 + (env_ - p2) * detRelease_);  // 均方值
        const double L = env_ > 1e-15 ? 10.0 * std::log10(env_) : kLevelFloorDb;
        double target;
        if (open_) {
            if (L < closeThr) {
                if (++holdCounter_ > holdSamples_) {
                    open_ = false;
                    holdCounter_ = 0;
                }
            } else {
                holdCounter_ = 0;
            }
        } else if (L >= thr_) {
            open_ = true;
            holdCounter_ = 0;
        }
        if (open_) target = 0.0;
        else target = clampv((L - thr_) * (ratio_ - 1.0), range_, 0.0);
        const double a = target > gainDb_ ? aAttack_ : aRelease_;
        gainDb_ = target + (gainDb_ - target) * a;
        if (std::fabs(gainDb_ - target) < 1e-9) gainDb_ = target;
        maxGr = std::max(maxGr, -gainDb_);
        const double g = dbToGainFast(gainDb_);
        for (int c = 0; c < nch; ++c) ch[c][i] = static_cast<float>(ch[c][i] * g);
    }
    openFlag_.store(open_ ? 1.0f : 0.0f);
    reportGainReduction(static_cast<float>(maxGr));
}

}}  // namespace es::dsp
