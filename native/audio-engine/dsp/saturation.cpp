// SPDX-License-Identifier: MPL-2.0
// 這個檔案以 C++20 編譯（Signalsmith Basics 需要）。
#include "saturation.h"

#include "signalsmith-basics/crunch.h"

namespace es { namespace dsp {

struct Saturation::Impl {
    signalsmith::basics::CrunchFloat fx{true};
};

Saturation::Saturation() : impl_(new Impl) {}
Saturation::~Saturation() = default;

void Saturation::prepareImpl(const ProcessSpec& spec) {
    channels_ = std::max(1, std::min(kMaxChannels, spec.channels));
    impl_->fx.configure(spec.sampleRate, static_cast<std::size_t>(spec.maxBlockFrames), static_cast<std::size_t>(channels_));
    const auto nb = static_cast<std::size_t>(spec.maxBlockFrames);
    in_.assign(static_cast<std::size_t>(channels_), std::vector<float>(nb, 0.0f));
    out_.assign(static_cast<std::size_t>(channels_), std::vector<float>(nb, 0.0f));
    dryRing_.assign(static_cast<std::size_t>(channels_), std::vector<float>(static_cast<std::size_t>(kLatency), 0.0f));
    mix_.setTime(20.0, spec.sampleRate);
    out_gain_.setTime(20.0, spec.sampleRate);
}

void Saturation::resetImpl() noexcept {
    impl_->fx.reset();
    for (auto& r : dryRing_) std::fill(r.begin(), r.end(), 0.0f);
    ringPos_ = 0;
    mix_.snap(mix_.target);
    out_gain_.snap(out_gain_.target);
}

void Saturation::onParams(const SaturationParams& p) noexcept {
    auto& fx = impl_->fx;
    fx.drive = dbToGain(clampv(static_cast<double>(p.driveDb), -12.0, 40.0));
    fx.toneHz = clampv(static_cast<double>(p.toneHz), 100.0, 20000.0);
    fx.cutHz = clampv(static_cast<double>(p.cutHz), 20.0, 500.0);
    fx.fuzz = 0.0;
    mix_.target = clampv(static_cast<double>(p.mix), 0.0, 1.0);
    out_gain_.target = dbToGain(clampv(static_cast<double>(p.outputDb), -12.0, 12.0));
}

void Saturation::processWet(float* const* ch, int nch, int n) noexcept {
    const int c = std::min(nch, channels_);
    const float* in[kMaxChannels];
    float* out[kMaxChannels];
    for (int k = 0; k < channels_; ++k) {
        const int src = k < c ? k : 0;
        std::memcpy(in_[static_cast<std::size_t>(k)].data(), ch[src], sizeof(float) * static_cast<std::size_t>(n));
        in[k] = in_[static_cast<std::size_t>(k)].data();
        out[k] = out_[static_cast<std::size_t>(k)].data();
    }
    impl_->fx.process(in, out, n);
    // 乾聲延遲 kLatency 個樣本，與失真輸出對齊後混合
    for (int i = 0; i < n; ++i) {
        const double m = mix_.tick(), g = out_gain_.tick();
        for (int k = 0; k < c; ++k) {
            float* ring = dryRing_[static_cast<std::size_t>(k)].data();
            const float dry = ring[ringPos_];
            ring[ringPos_] = in_[static_cast<std::size_t>(k)][static_cast<std::size_t>(i)];
            const float wet = out_[static_cast<std::size_t>(k)][static_cast<std::size_t>(i)];
            ch[k][i] = static_cast<float>(g * (dry + (wet - dry) * m));
        }
        if (++ringPos_ == kLatency) ringPos_ = 0;
    }
}

}}  // namespace es::dsp
