// SPDX-License-Identifier: MPL-2.0
// 這個檔案以 C++20 編譯（Signalsmith Basics 需要）。
#include "doubler.h"

#include "signalsmith-basics/chorus.h"

namespace es { namespace dsp {

struct Doubler::Impl {
    signalsmith::basics::ChorusFloat fx{static_cast<float>(kMaxDepthMs)};
};

Doubler::Doubler() : impl_(new Impl) {}
Doubler::~Doubler() = default;

void Doubler::prepareImpl(const ProcessSpec& spec) {
    channels_ = std::max(1, std::min(2, spec.channels));
    impl_->fx.configure(spec.sampleRate, static_cast<std::size_t>(spec.maxBlockFrames), static_cast<std::size_t>(channels_));
    in_.assign(static_cast<std::size_t>(channels_), std::vector<float>(static_cast<std::size_t>(spec.maxBlockFrames), 0.0f));
}

void Doubler::resetImpl() noexcept { impl_->fx.reset(); }

void Doubler::onParams(const DoublerParams& p) noexcept {
    auto& fx = impl_->fx;
    fx.mix = clampv(static_cast<double>(p.mix), 0.0, 1.0);
    fx.depthMs = clampv(static_cast<double>(p.depthMs), 2.0, kMaxDepthMs);
    fx.detune = clampv(static_cast<double>(p.detuneCents), 1.0, 50.0);
    fx.stereo = clampv(static_cast<double>(p.stereo), 0.0, 1.5);
}

void Doubler::processWet(float* const* ch, int nch, int n) noexcept {
    const int c = std::min(nch, channels_);
    const float* in[2] = {nullptr, nullptr};
    float* out[2] = {nullptr, nullptr};
    for (int k = 0; k < c; ++k) {
        std::memcpy(in_[static_cast<std::size_t>(k)].data(), ch[k], sizeof(float) * static_cast<std::size_t>(n));
        in[k] = in_[static_cast<std::size_t>(k)].data();
        out[k] = ch[k];
    }
    if (c < channels_) {  // 宿主給的聲道比 prepare 時少：補一個複本
        in[1] = in[0];
        out[1] = in_[1].data();
    }
    impl_->fx.process(in, out, n);
}

}}  // namespace es::dsp
