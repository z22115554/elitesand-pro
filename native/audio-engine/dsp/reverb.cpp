// SPDX-License-Identifier: MPL-2.0
// 這個檔案以 C++20 編譯（Signalsmith Basics 需要）；見 dsp/CMakeLists.txt。
#include "reverb.h"

#include "signalsmith-basics/reverb.h"
#include "signalsmith-dsp/delay.h"

namespace es { namespace dsp {

namespace {
// 濕聲校正：讓同樣的 mix 值聽起來和原本自寫殘響的濕聲量差不多
// （在 decaySec 1.8、hfDecayRatio 0.5、低切 150 Hz、高切 9 kHz 下，脈衝響應能量對齊原本的實作）。
constexpr double kWetCalibration = 0.3205;
// Signalsmith 的 rt20 是以「房間大小」當迴路長度推算每圈衰減；實測寬頻 T60 約短 9%（0.5–4 s），在這裡補回。
constexpr double kDecayCalibration = 1.10;
}  // namespace

struct Reverb::Impl {
    signalsmith::basics::ReverbFloat rv{kMaxSizeMs, 2.0};
    // 用 Signalsmith 延遲線作兩段短全通。只施加於殘響輸入，不增加乾聲延遲。
    struct Diffuser {
        signalsmith::delay::Delay<float> delay;
        float tap = 0.0f;
        void prepare(double samples) {
            tap = static_cast<float>(std::max(1.0, std::round(samples)) - 1.0);
            delay.resize(static_cast<int>(tap) + 2);
        }
        float process(float x) noexcept {
            const float y = delay.read(tap) - 0.55f * x;
            delay.write(flushTinyF(x + 0.55f * y));
            return y;
        }
    } a, b;
    WetInput send;
};

Reverb::Reverb() : impl_(new Impl) {}
Reverb::~Reverb() = default;

void Reverb::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    impl_->rv.configure(fs_, static_cast<std::size_t>(spec.maxBlockFrames), 2);
    impl_->rv.dry = 0.0;
    impl_->rv.wet = kWetCalibration;
    impl_->rv.lowDampRate = 1.0;
    impl_->send.prepare(fs_);
    impl_->a.prepare(fs_ * 0.0037);
    impl_->b.prepare(fs_ * 0.0079);
    diffusion_.setTime(20.0, fs_);
    pre_.assign(static_cast<std::size_t>(kMaxPreDelayMs * 0.001 * fs_) + 2, 0.0f);
    preFadeStep_ = 1.0 / std::max(1.0, 0.050 * fs_);
    const auto nb = static_cast<std::size_t>(spec.maxBlockFrames);
    monoIn_.assign(nb, 0.0f);
    wetL_.assign(nb, 0.0f);
    wetR_.assign(nb, 0.0f);
    dry_.setTime(20.0, fs_);
    wet_.setTime(20.0, fs_);
    width_.setTime(20.0, fs_);
    first_ = true;
}

void Reverb::resetImpl() noexcept {
    impl_->rv.reset();
    impl_->send.reset(currentParams().enabled && !currentParams().tailOnly);
    impl_->a.delay.reset();
    impl_->b.delay.reset();
    diffusion_.snap(diffusion_.target);
    std::fill(pre_.begin(), pre_.end(), 0.0f);
    prePos_ = 0;
    preTap_ = preTapOld_ = preTapTarget_;
    preFade_ = 1.0;
    dry_.snap(dry_.target);
    wet_.snap(wet_.target);
    width_.snap(width_.target);
}

void Reverb::adoptTail(Reverb& source) noexcept {
    if (!currentParams().tailOnly || !source.currentParams().tailOnly ||
        fs_ != source.fs_ || pre_.size() != source.pre_.size()) return;
    // 只交換已配置的訊號狀態。信箱、音量表、控制執行緒持有的物件都不動。
    impl_.swap(source.impl_);
    pre_.swap(source.pre_);
    prePos_ = source.prePos_;
    preTap_ = source.preTap_;
    preTapOld_ = source.preTapOld_;
    preTapTarget_ = source.preTapTarget_;
    preFade_ = source.preFade_;
    wet_ = source.wet_;
    width_ = source.width_;
    diffusion_ = source.diffusion_;
}

void Reverb::onParams(const ReverbParams& p) noexcept {
    if (p.tailOnly && !first_) {
        // 不重設原本的房間、衰減或預延遲，講話訊號直接通過。
        dry_.target = 1.0;
        return;
    }
    diffusion_.target = clampv(static_cast<double>(p.diffusion), 0.0, 1.0);
    preTapTarget_ = static_cast<int>(clampv(static_cast<double>(p.preDelayMs), 0.0, kMaxPreDelayMs) * 0.001 * fs_ + 0.5);
    preTapTarget_ = std::min(preTapTarget_, static_cast<int>(pre_.size()) - 1);
    auto& rv = impl_->rv;
    rv.rt20 = clampv(static_cast<double>(p.decaySec), 0.2, 10.0) / 3.0 * kDecayCalibration;
    rv.highDampRate = 1.0 / clampv(static_cast<double>(p.hfDecayRatio), 0.1, 1.0);
    rv.lowCutHz = clampv(static_cast<double>(p.lowCutHz), 20.0, 1000.0);
    rv.highCutHz = clampv(static_cast<double>(p.highCutHz), 1000.0, std::min(20000.0, 0.45 * fs_));
    rv.roomMs = clampv(static_cast<double>(p.sizeMs), 10.0, kMaxSizeMs);
    rv.early = clampv(static_cast<double>(p.early), 0.0, 2.5);
    rv.detune = clampv(static_cast<double>(p.modulation), 0.0, 50.0);
    const double mix = clampv(static_cast<double>(p.mix), 0.0, 1.0);
    wet_.target = std::min(1.0, 2.0 * mix);
    dry_.target = p.tailOnly ? 1.0 : p.wetOnly ? 0.0 : std::min(1.0, 2.0 * (1.0 - mix));
    width_.target = clampv(static_cast<double>(p.width), 0.0, 1.0);
    if (first_) {
        first_ = false;
        resetImpl();
    }
}

void Reverb::processWet(float* const* ch, int nch, int n) noexcept {
    // 新舊鏈交叉淡化時只運算一次殘響。舊鏈已經先跑完同一區塊。
    const bool drain = currentParams().tailOnly;
    if (drain && mirror_ && mirror_->currentParams().tailOnly) {
        for (int c = 0; c < nch; ++c) {
            const auto& tail = (c & 1) ? mirror_->wetR_ : mirror_->wetL_;
            for (int i = 0; i < n; ++i) ch[c][i] += tail[static_cast<std::size_t>(i)];
        }
        return;
    }
    // 外殼保證 n <= maxBlockFrames
    const int preLen = static_cast<int>(pre_.size());
    const float inv = 1.0f / static_cast<float>(nch);
    for (int i = 0; i < n; ++i) {
        if (preFade_ >= 1.0 && preTap_ != preTapTarget_) {
            preTapOld_ = preTap_;
            preTap_ = preTapTarget_;
            preFade_ = 0.0;
        }
        float m = 0.0f;
        for (int c = 0; c < nch; ++c) m += ch[c][i];
        pre_[static_cast<std::size_t>(prePos_)] = impl_->send.tick(m * inv, !drain && currentParams().enabled);
        auto readPre = [&](int tap) {
            int r = prePos_ - tap;
            if (r < 0) r += preLen;
            return pre_[static_cast<std::size_t>(r)];
        };
        float x = readPre(preTap_);
        if (preFade_ < 1.0) {
            preFade_ = std::min(1.0, preFade_ + preFadeStep_);
            const float o = readPre(preTapOld_);
            x = o + (x - o) * static_cast<float>(preFade_);
        }
        if (++prePos_ == preLen) prePos_ = 0;
        const auto spread = static_cast<float>(diffusion_.tick());
        const float scattered = impl_->b.process(impl_->a.process(x));
        monoIn_[static_cast<std::size_t>(i)] = x + spread * (scattered - x);
    }
    {
        const float* in[2] = {monoIn_.data(), monoIn_.data()};
        float* out[2] = {wetL_.data(), wetR_.data()};
        impl_->rv.process(in, out, n);
    }
    for (int i = 0; i < n; ++i) {
        const double L = wetL_[static_cast<std::size_t>(i)], R = wetR_[static_cast<std::size_t>(i)];
        const double wd = width_.tick();
        const double mid = 0.5 * (L + R), side = 0.5 * (L - R) * wd;
        const double dg = dry_.tick(), wg = wet_.tick();
        if (drain) {
            wetL_[static_cast<std::size_t>(i)] = static_cast<float>(wg * (nch == 1 ? mid : mid + side));
            wetR_[static_cast<std::size_t>(i)] = static_cast<float>(wg * (mid - side));
        }
        if (nch == 1) {
            ch[0][i] = static_cast<float>(dg * ch[0][i] + wg * mid);
        } else {
            for (int c = 0; c < nch; ++c)
                ch[c][i] = static_cast<float>(dg * ch[c][i] + wg * ((c & 1) ? (mid - side) : (mid + side)));
        }
    }
}

}}  // namespace es::dsp
