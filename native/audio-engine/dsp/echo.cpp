// SPDX-License-Identifier: MPL-2.0
// airwindows TapeDelay2 的轉接層。外掛原始檔逐位元組照上游，在這裡放進自己的命名空間編譯，
// 避免它們的全域列舉（kParamA 等）和其他外掛或我們的程式碼衝突。
// MSVC：下面在這個編譯單元裡把 private 定義成 public；標準程式庫的標頭都已先引入（替身標頭裡），
// 這兩個巨集讓 MSVC 的 STL 不因為「關鍵字被定義成巨集」而報錯，也不對 strncpy／snprintf 發出棄用警告。
#define _ALLOW_KEYWORD_MACROS 1
#ifndef _CRT_SECURE_NO_WARNINGS
#define _CRT_SECURE_NO_WARNINGS 1
#endif
#include "airwindows_shim/audioeffectx.h"  // 必須最先引入（含 <set>、<string>、<cmath> 等）

#include "echo.h"
#include "dynamics.h"
#include "svf.h"
#include "signalsmith-dsp/delay.h"

// reset() 要在音訊執行緒把磁帶與濾波器狀態清成 0，而外掛只有建構子會清（建構子會配置記憶體）。
// 這幾個狀態在外掛裡是 private，所以只在這個編譯單元裡把 private 當成 public 看待（不改上游檔案）。
#if defined(_MSC_VER)
#pragma warning(push, 0)
#elif defined(__GNUC__)
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wall"
#pragma GCC diagnostic ignored "-Wextra"
#pragma GCC diagnostic ignored "-Wpedantic"
#pragma GCC diagnostic ignored "-Wshadow"
#pragma GCC diagnostic ignored "-Wconversion"
#pragma GCC diagnostic ignored "-Wsign-conversion"
#pragma GCC diagnostic ignored "-Wformat-truncation"
#pragma GCC diagnostic ignored "-Wunused-parameter"
#pragma GCC diagnostic ignored "-Wdouble-promotion"
#endif
#define private public
namespace es_aw_tapedelay2 {
#include "TapeDelay2/TapeDelay2.h"
#include "TapeDelay2/TapeDelay2.cpp"
#include "TapeDelay2/TapeDelay2Proc.cpp"
}  // namespace es_aw_tapedelay2
#undef private
#if defined(_MSC_VER)
#pragma warning(pop)
#elif defined(__GNUC__)
#pragma GCC diagnostic pop
#endif

namespace es { namespace dsp {

namespace {
// TapeDelay2 的磁帶環長度（樣本）與「每隔幾個樣本推進一次」（44.1k 的整數倍）
constexpr double kTape = 88200.0;
int cycleEnd(double fs) noexcept {
    int c = static_cast<int>(std::floor(fs / 44100.0));
    return c < 1 ? 1 : (c > 4 ? 4 : c);
}
}  // namespace

struct Echo::Impl {
    es_aw_tapedelay2::TapeDelay2 fx{nullptr};
    // TapeDelay2 原始回授只走同一聲道。左右交替使用現有 Signalsmith 延遲線，
    // 將回授送到對側。只在有需要時啟動，避免一般預設額外運算。
    signalsmith::delay::Delay<float> left, right;
    SvfCoeffs tone;
    SvfState bandL, bandR;
    LinearSmoother ping, timeSamples, feedback, wet;
    WetInput sendL, sendR;
    double age = 0.0, phase = 0.0;
    void resetCrossfeed() noexcept {
        age = phase = 0.0;
        bandL.reset();
        bandR.reset();
    }
};

Echo::Echo() : impl_(new Impl) {}
Echo::~Echo() = default;

// 回音間隔 = kTape × cycleEnd ÷ (speed × fs)，speed = A⁴·25 + 1（TapeDelay2Proc.cpp）
double Echo::timeKnob(double timeMs, double fs) noexcept {
    const double samples = std::max(1.0, timeMs * 0.001 * fs);
    const double speed = clampv(kTape * cycleEnd(fs) / samples, 1.0, 26.0);
    return std::pow((speed - 1.0) / 25.0, 0.25);
}
// 帶通中心（相對「推進率」fs/cycleEnd 的正規化頻率）= C³·0.4 + 0.0001
double Echo::toneKnob(double toneHz, double fs) noexcept {
    const double norm = toneHz * cycleEnd(fs) / fs;
    return std::cbrt(clampv((norm - 0.0001) / 0.4, 0.0, 1.0));
}

void Echo::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    impl_->fx.esSampleRate = fs_;
    if (spec.channels > 1) {
        const int capacity = static_cast<int>(fs_ * 1.82) + 2;
        impl_->left.resize(capacity);
        impl_->right.resize(capacity);
    }
    impl_->sendL.prepare(fs_);
    impl_->sendR.prepare(fs_);
    impl_->ping.setTime(5.0, fs_);
    impl_->timeSamples.setTime(30.0, fs_);
    impl_->feedback.setTime(10.0, fs_);
    impl_->wet.setTime(10.0, fs_);
    const auto nb = static_cast<std::size_t>(spec.maxBlockFrames);
    inL_.assign(nb, 0.0f);
    inR_.assign(nb, 0.0f);
    outL_.assign(nb, 0.0f);
    outR_.assign(nb, 0.0f);
    first_ = true;
}

void Echo::resetImpl() noexcept {
    impl_->resetCrossfeed();
    impl_->sendL.reset(currentParams().enabled);
    impl_->sendR.reset(currentParams().enabled);
    impl_->ping.snap(impl_->ping.target);
    impl_->timeSamples.snap(impl_->timeSamples.target);
    impl_->feedback.snap(impl_->feedback.target);
    impl_->wet.snap(impl_->wet.target);
    auto& f = impl_->fx;
    std::fill(std::begin(f.dL), std::end(f.dL), 0.0);
    std::fill(std::begin(f.dR), std::end(f.dR), 0.0);
    f.prevSampleL = f.prevSampleR = 0.0;
    f.delayL = f.delayR = 0.0;
    f.sweepL = f.sweepR = 0.0;
    for (int x = 0; x < 9; ++x) {
        f.regenFilterL[x] = f.outFilterL[x] = f.regenFilterR[x] = f.outFilterR[x] = 0.0;
    }
    for (int x = 0; x < 10; ++x) f.lastRefL[x] = f.lastRefR[x] = 0.0;
    f.cycle = 0;
    // 外掛的浮點抖動亂數：左右用同一個固定種子（輸入相同時左右輸出相同、每次執行結果一致）
    f.fpdL = f.fpdR = 0x9E3779B9u;
}

void Echo::onParams(const EchoParams& p) noexcept {
    auto& f = impl_->fx;
    auto& pp = *impl_;
    pp.ping.target = p.pingPong ? 1.0 : 0.0;
    pp.timeSamples.target = fs_ * 0.001 * clampv(static_cast<double>(p.timeMs), 70.0, 1800.0);
    pp.feedback.target = clampv(static_cast<double>(p.feedback), 0.0, 0.95);
    pp.wet.target = clampv(static_cast<double>(p.mix), 0.0, 1.0);
    pp.tone = makeSvf(SvfType::BandPass, fs_, clampv(static_cast<double>(p.toneHz), 300.0, 8000.0), 1.0, 0.0);
    f.setParameter(0, static_cast<float>(timeKnob(clampv(static_cast<double>(p.timeMs), 70.0, 1800.0), fs_)));
    f.setParameter(1, static_cast<float>(std::sqrt(clampv(static_cast<double>(p.feedback), 0.0, 0.95))));  // feedback = B²
    f.setParameter(2, static_cast<float>(toneKnob(clampv(static_cast<double>(p.toneHz), 300.0, 8000.0), fs_)));
    f.setParameter(3, 0.7f);  // 帶通 Q ≈ 0.5（寬）
    f.setParameter(4, static_cast<float>(clampv(static_cast<double>(p.flutter), 0.0, 1.0)));
    f.setParameter(5, static_cast<float>(0.5 * clampv(static_cast<double>(p.mix), 0.0, 1.0)));  // wet = mix、dry = 1
    if (first_) {
        first_ = false;
        resetImpl();
    }
}

void Echo::processWet(float* const* ch, int nch, int n) noexcept {
    const bool send = currentParams().enabled;
    for (int i = 0; i < n; ++i) {
        inL_[static_cast<std::size_t>(i)] = impl_->sendL.tick(ch[0][i], send);
        inR_[static_cast<std::size_t>(i)] = impl_->sendR.tick(ch[nch > 1 ? 1 : 0][i], send);
    }
    float* in[2] = {inL_.data(), inR_.data()};
    float* out[2] = {outL_.data(), outR_.data()};
    impl_->fx.processReplacing(in, out, n);
    // 外掛會在極小的輸入與每個輸出樣本上加極小的抖動（約 -140 dBFS 以下）。乾聲保持原樣，
    // 只取「輸出 - 輸入」當回音，並把 -120 dBFS 以下的回音歸零：靜音進、精確的 0 出。
    auto wetOf = [](float o, float x) {
        const float w = o - x;
        return std::fabs(w) < 1.0e-6f ? 0.0f : w;
    };
    if (nch == 1) {
        for (int i = 0; i < n; ++i) {
            const auto k = static_cast<std::size_t>(i);
            ch[0][i] += 0.5f * (wetOf(outL_[k], inL_[k]) + wetOf(outR_[k], inR_[k]));
        }
    } else {
        for (int i = 0; i < n; ++i) {
            const auto k = static_cast<std::size_t>(i);
            float wl = wetOf(outL_[k], inL_[k]);
            float wr = wetOf(outR_[k], inR_[k]);
            auto& pp = *impl_;
            if (pp.ping.value > 0.0 || pp.ping.target > 0.0) {
                double delay = pp.timeSamples.tick();
                const double flutter = clampv(static_cast<double>(currentParams().flutter), 0.0, 1.0);
                if (flutter > 0.0) delay += std::sin(pp.phase) * flutter * 0.0015 * fs_;
                pp.phase += 2.0 * kPi * 0.65 / fs_;
                if (pp.phase > 2.0 * kPi) pp.phase -= 2.0 * kPi;
                // 讀在寫入前，故減 1。停用後必須重填，不能意外讀出舊錄音。
                const auto tap = static_cast<float>(std::max(0.0, delay - 1.0));
                const double l = svfTick(pp.tone, pp.bandL, pp.age >= delay ? pp.left.read(tap) : 0.0f);
                const double r = svfTick(pp.tone, pp.bandR, pp.age >= delay ? pp.right.read(tap) : 0.0f);
                const double fb = pp.feedback.tick(), wet = pp.wet.tick(), mix = pp.ping.tick();
                pp.left.write(sanitizeSample(static_cast<float>(0.5 * (inL_[k] + inR_[k]) + r * fb)));
                pp.right.write(sanitizeSample(static_cast<float>(l * fb)));
                pp.age += 1.0;
                wl += static_cast<float>(mix * (l * wet - wl));
                wr += static_cast<float>(mix * (r * wet - wr));
            } else if (pp.age > 0.0) pp.resetCrossfeed();
            ch[0][i] += wl;
            ch[1][i] += wr;
        }
    }
}

}}  // namespace es::dsp
