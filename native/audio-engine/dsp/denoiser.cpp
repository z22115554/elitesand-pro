// SPDX-License-Identifier: MPL-2.0
#include "denoiser.h"

namespace es { namespace dsp {

namespace {
constexpr double kNoiseBias = 5.0;      // 視窗最小值的低估補償（以白雜訊實測校正：設定 12 dB 時純底噪實際約降 10 dB）
constexpr double kDdAlpha = 0.98;       // 決策導向平滑
constexpr double kPowerSmooth = 0.6;    // 功率譜時間平滑（給追蹤用）
}  // namespace

void Denoiser::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    fftSize_ = fs_ > 50000.0 ? 1024 : 512;
    hop_ = fftSize_ / 4;
    bins_ = fftSize_ / 2 + 1;
    fft_.init(fftSize_);
    window_.resize(static_cast<std::size_t>(fftSize_));
    for (int i = 0; i < fftSize_; ++i) window_[i] = std::sqrt(0.5 - 0.5 * std::cos(2.0 * kPi * i / fftSize_));
    preparedChannels_ = spec.channels;
    for (int c = 0; c < kMaxChannels; ++c) {
        const bool use = c < spec.channels;
        in_[c].assign(use ? static_cast<std::size_t>(fftSize_) : 0, 0.0f);
        accum_[c].assign(use ? static_cast<std::size_t>(fftSize_) : 0, 0.0);
        ready_[c].assign(use ? static_cast<std::size_t>(hop_) : 0, 0.0f);
        spec_[c].assign(use ? static_cast<std::size_t>(fftSize_) : 0, {0.0, 0.0});
    }
    const auto b = static_cast<std::size_t>(bins_);
    power_.assign(b, 0.0);
    smooth_.assign(b, 0.0);
    noise_.assign(b, 0.0);
    prevClean_.assign(b, 0.0);
    gain_.assign(b, 1.0);
    gainSmoothed_.assign(b, 1.0);
    subMin_.assign(b, 0.0);
    ring_.assign(b * kSubWindows, 0.0);
}

void Denoiser::resetImpl() noexcept {
    for (int c = 0; c < preparedChannels_; ++c) {
        std::fill(in_[c].begin(), in_[c].end(), 0.0f);
        std::fill(accum_[c].begin(), accum_[c].end(), 0.0);
        std::fill(ready_[c].begin(), ready_[c].end(), 0.0f);
    }
    std::fill(smooth_.begin(), smooth_.end(), 0.0);
    std::fill(noise_.begin(), noise_.end(), 1e-20);
    std::fill(prevClean_.begin(), prevClean_.end(), 0.0);
    std::fill(gain_.begin(), gain_.end(), 1.0);
    std::fill(subMin_.begin(), subMin_.end(), 1e300);
    std::fill(ring_.begin(), ring_.end(), 1e300);
    subCount_ = 0;
    ringPos_ = 0;
    count_ = 0;
    noiseInit_ = false;
    lastGr_ = 0.0f;
}

void Denoiser::onParams(const DenoiserParams& p) noexcept {
    floor_ = dbToGain(-clampv(p.reductionDb, 0.0f, 30.0f));
    const double win = clampv(p.noiseWindowSec, 1.0f, 10.0f);
    subLen_ = std::max(1, static_cast<int>(win * fs_ / hop_ / kSubWindows + 0.5));
    freeze_ = p.freezeProfile;
}

void Denoiser::processWet(float* const* ch, int nch, int n) noexcept {
    const int base = fftSize_ - hop_;
    for (int i = 0; i < n; ++i) {
        for (int c = 0; c < nch; ++c) {
            in_[c][static_cast<std::size_t>(base + count_)] = ch[c][i];
            ch[c][i] = ready_[c][static_cast<std::size_t>(count_)];
        }
        if (++count_ == hop_) {
            processFrame(nch);
            count_ = 0;
        }
    }
    reportGainReduction(lastGr_);
}

void Denoiser::processFrame(int nch) noexcept {
    const int N = fftSize_;
    for (int c = 0; c < nch; ++c) {
        auto* s = spec_[c].data();
        for (int k = 0; k < N; ++k) s[k] = {in_[c][static_cast<std::size_t>(k)] * window_[k], 0.0};
        fft_.transform(s, false);
    }
    const double inv = 1.0 / nch;
    for (int k = 0; k < bins_; ++k) {
        double p = 0.0;
        for (int c = 0; c < nch; ++c) p += std::norm(spec_[c][k]);
        power_[k] = p * inv;
    }
    // 噪音追蹤
    const bool update = !freeze_ || !noiseInit_;
    const double silentPower = 1e-12 * N * N;
    const bool closeSub = update && (++subCount_ >= subLen_);
    for (int k = 0; k < bins_; ++k) {
        smooth_[k] = flushTiny(noiseInit_ ? kPowerSmooth * smooth_[k] + (1.0 - kPowerSmooth) * power_[k] : power_[k]);
        if (!update) continue;
        // 數位靜音（約 -110 dBFS 以下）不算底噪樣本：否則靜音後的一整個視窗裡估計值都會是 0。
        if (smooth_[k] > silentPower) subMin_[k] = std::min(subMin_[k], smooth_[k]);
        double m = subMin_[k];
        const double* r = &ring_[static_cast<std::size_t>(k) * kSubWindows];
        for (int u = 0; u < kSubWindows; ++u) m = std::min(m, r[u]);
        if (m < 1e299) noise_[k] = std::max(m, 1e-20);  // 視窗內還沒有任何非靜音樣本時維持原值
        if (closeSub) {
            ring_[static_cast<std::size_t>(k) * kSubWindows + ringPos_] = subMin_[k];
            subMin_[k] = 1e300;
        }
    }
    if (closeSub) {
        subCount_ = 0;
        if (++ringPos_ == kSubWindows) ringPos_ = 0;
    }
    noiseInit_ = true;
    // 決策導向 Wiener 增益
    double eIn = 0.0, eOut = 0.0;
    for (int k = 0; k < bins_; ++k) {
        const double nk = noise_[k] * kNoiseBias;
        const double post = power_[k] / nk;
        const double prio = kDdAlpha * prevClean_[k] / nk + (1.0 - kDdAlpha) * std::max(post - 1.0, 0.0);
        double g = prio / (1.0 + prio);
        if (floor_ >= 1.0) g = 1.0;
        gain_[k] = std::max(g, floor_);
    }
    for (int k = 0; k < bins_; ++k) {
        const double l = gain_[k > 0 ? k - 1 : k], r = gain_[k + 1 < bins_ ? k + 1 : k];
        double g = 0.25 * l + 0.5 * gain_[k] + 0.25 * r;
        if (floor_ >= 1.0) g = 1.0;
        gainSmoothed_[k] = g;
        prevClean_[k] = flushTiny(g * g * power_[k]);
        eIn += power_[k];
        eOut += g * g * power_[k];
    }
    lastGr_ = eIn > 1e-20 ? static_cast<float>(std::max(0.0, 10.0 * std::log10(eIn / std::max(eOut, 1e-30)))) : 0.0f;
    // 合成
    const double scale = 1.0 / (N * 2.0);  // 1/N（逆 FFT）× 1/2（sqrt-Hann² 在 N/4 跳距的重疊和）
    for (int c = 0; c < nch; ++c) {
        auto* s = spec_[c].data();
        for (int k = 0; k < bins_; ++k) {
            s[k] *= gainSmoothed_[k];
            if (k > 0 && k < N / 2) s[N - k] *= gainSmoothed_[k];
        }
        fft_.transform(s, true);
        double* acc = accum_[c].data();
        for (int k = 0; k < N; ++k) acc[k] += s[k].real() * window_[k] * scale;
        for (int k = 0; k < hop_; ++k) ready_[c][static_cast<std::size_t>(k)] = static_cast<float>(acc[k]);
        std::memmove(acc, acc + hop_, sizeof(double) * static_cast<std::size_t>(N - hop_));
        std::fill(acc + (N - hop_), acc + N, 0.0);
        float* in = in_[c].data();
        std::memmove(in, in + hop_, sizeof(float) * static_cast<std::size_t>(N - hop_));
    }
}

}}  // namespace es::dsp
