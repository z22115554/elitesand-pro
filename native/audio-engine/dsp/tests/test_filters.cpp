// SPDX-License-Identifier: MPL-2.0
// 高通與等化器：數位頻率響應對照理論值（類比原型經雙線性轉換、在中心頻率預扭曲）。
#include "test_util.h"

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {

std::vector<float> impulseResponse(EffectNode& e, std::size_t n) {
    std::vector<float> x(n, 0.0f);
    x[0] = 1.0f;
    float* p[1] = {x.data()};
    for (std::size_t off = 0; off < n; off += 512) {
        float* q[1] = {p[0] + off};
        e.process(q, 1, static_cast<int>(std::min<std::size_t>(512, n - off)));
    }
    return x;
}

// 預扭曲後的類比頻率（以 f0 正規化）
double warped(double f, double f0, double fs) { return std::tan(kPi * f / fs) / std::tan(kPi * f0 / fs); }

double butterworthHpDb(double f, double fc, double fs, int order) {
    const double w = warped(f, fc, fs);
    return -10.0 * std::log10(1.0 + std::pow(1.0 / w, 2.0 * order));
}

std::complex<double> analogBand(EqBandType t, double w, double gainDb, double q) {
    const std::complex<double> s(0.0, w);
    const double A = std::pow(10.0, gainDb / 40.0);
    switch (t) {
        case EqBandType::LowPass: return 1.0 / (s * s + s / q + 1.0);
        case EqBandType::HighPass: return s * s / (s * s + s / q + 1.0);
        case EqBandType::Bell: return (s * s + s * (A / q) + 1.0) / (s * s + s / (A * q) + 1.0);
        case EqBandType::LowShelf:
            return A * (s * s + (std::sqrt(A) / q) * s + A) / (A * s * s + (std::sqrt(A) / q) * s + 1.0);
        case EqBandType::HighShelf:
            return A * (A * s * s + (std::sqrt(A) / q) * s + 1.0) / (s * s + (std::sqrt(A) / q) * s + A);
    }
    return 1.0;
}

std::vector<double> logFreqs(double lo, double hi, int n) {
    std::vector<double> f;
    for (int i = 0; i < n; ++i) f.push_back(lo * std::pow(hi / lo, i / (n - 1.0)));
    return f;
}

}  // namespace

TEST_CASE("高通｜頻率響應對照 Butterworth 理論值（6/12/18/24 dB/oct，三種取樣率）") {
    double worstPass = 0.0, worstStop = 0.0;
    for (double fs : kRates)
        for (int slope : {6, 12, 18, 24})
            for (double fc : {40.0, 80.0, 150.0, 400.0}) {
                EffectSpec s;
                s.type = EffectType::HighPass;
                s.highPass = {true, static_cast<float>(fc), slope};
                auto e = make(s, fs, 512, 1);
                const std::vector<float> h = impulseResponse(*e, 1 << 17);
                for (double f : logFreqs(10.0, 0.4 * fs, 80)) {
                    const double meas = dbOf(responseAt(h, fs, f));
                    const double theo = butterworthHpDb(f, fc, fs, slope / 6);
                    const double err = std::fabs(meas - theo);
                    if (theo > -40.0) {
                        worstPass = std::max(worstPass, err);
                        CHECK(err < 0.02, "fs=%.0f slope=%d fc=%.0f f=%.1f 量測 %.4f 理論 %.4f", fs, slope, fc, f, meas, theo);
                    } else if (theo > -100.0) {
                        worstStop = std::max(worstStop, err);
                        CHECK(err < 0.5, "fs=%.0f slope=%d fc=%.0f f=%.1f 量測 %.3f 理論 %.3f", fs, slope, fc, f, meas, theo);
                    }
                }
                // -3 dB 點
                const double at = dbOf(responseAt(h, fs, fc));
                CHECK(std::fabs(at + 3.0103) < 0.02, "fs=%.0f slope=%d fc=%.0f 截止點 %.4f dB", fs, slope, fc, at);
            }
    METRIC("高通 與理論的最大誤差：通帶到 -40 dB 內 %.4f dB；-40～-100 dB 內 %.4f dB", worstPass, worstStop);
}

TEST_CASE("等化器｜每種段落的響應對照類比原型（三種取樣率）") {
    double worst = 0.0;
    const EqBandType types[] = {EqBandType::LowShelf, EqBandType::Bell, EqBandType::HighShelf};
    for (double fs : kRates)
        for (EqBandType t : types)
            for (double f0 : {60.0, 300.0, 2500.0, 9000.0})
                for (double g : {-12.0, -3.0, 4.0, 15.0})
                    for (double q : {0.4, 0.707, 2.0, 6.0}) {
                        if (t != EqBandType::Bell && q > 2.0) continue;
                        EffectSpec s;
                        s.type = EffectType::Equalizer;
                        for (auto& b : s.equalizer.bands) b.enabled = false;
                        s.equalizer.bands[0] = {true, t, static_cast<float>(f0), static_cast<float>(g), static_cast<float>(q)};
                        auto e = make(s, fs, 512, 1);
                        const std::vector<float> h = impulseResponse(*e, 1 << 16);
                        for (double f : logFreqs(20.0, 0.45 * fs, 40)) {
                            const double meas = dbOf(responseAt(h, fs, f));
                            const double theo = dbOf(analogBand(t, warped(f, f0, fs), g, static_cast<float>(q)));
                            const double err = std::fabs(meas - theo);
                            worst = std::max(worst, err);
                            CHECK(err < 0.02, "fs=%.0f type=%d f0=%.0f g=%.0f q=%.2f f=%.0f 量測 %.4f 理論 %.4f", fs,
                                  static_cast<int>(t), f0, g, q, f, meas, theo);
                        }
                    }
    METRIC("等化器 單段與理論的最大誤差 %.4f dB", worst);
}

TEST_CASE("等化器｜八段同時開啟 = 各段響應相乘；輸出增益正確") {
    for (double fs : kRates) {
        EffectSpec s;
        s.type = EffectType::Equalizer;
        s.equalizer.bands[0] = {true, EqBandType::LowShelf, 100.0f, -4.0f, 0.707f};
        s.equalizer.bands[1] = {true, EqBandType::Bell, 400.0f, -3.0f, 1.2f};
        s.equalizer.bands[2] = {true, EqBandType::Bell, 2500.0f, 5.0f, 0.8f};
        s.equalizer.bands[3] = {true, EqBandType::Bell, 6000.0f, -6.0f, 4.0f};
        s.equalizer.bands[4] = {true, EqBandType::HighShelf, 10000.0f, 3.0f, 0.707f};
        s.equalizer.bands[5] = {true, EqBandType::Bell, 4100.0f, -1.0f, 1.0f};
        s.equalizer.bands[6] = {true, EqBandType::HighPass, 40.0f, 0.0f, 0.707f};
        s.equalizer.bands[7] = {true, EqBandType::LowPass, 15000.0f, 0.0f, 0.707f, 24};
        s.equalizer.outputGainDb = -2.5f;
        auto e = make(s, fs, 512, 1);
        const std::vector<float> h = impulseResponse(*e, 1 << 16);
        double worst = 0.0;
        for (double f : logFreqs(20.0, 0.45 * fs, 60)) {
            std::complex<double> theo = std::pow(10.0, -2.5 / 20.0);
            for (const auto& b : s.equalizer.bands) theo *= analogBand(b.type, warped(f, b.frequencyHz, fs), b.gainDb, b.q);
            theo *= analogBand(EqBandType::LowPass, warped(f, 15000.0, fs), 0.0, std::sqrt(0.5));
            worst = std::max(worst, std::fabs(dbOf(responseAt(h, fs, f)) - dbOf(theo)));
        }
        CHECK(worst < 0.03, "fs=%.0f 最大誤差 %.4f dB", fs, worst);
        if (fs == 48000.0) METRIC("等化器 八段合成響應最大誤差 %.4f dB（48 kHz）", worst);
    }
}

TEST_CASE("等化器｜所有段落 0 dB 時輸出與輸入逐位元組相同") {
    EffectSpec s;
    s.type = EffectType::Equalizer;  // 預設五段全開、增益 0 dB
    auto e = make(s, 48000.0, 256, 2);
    std::vector<float> x = synthSpeech(48000.0, 1.0, 4);
    Buffer b = makeBuffer(2, x), in = b;
    processFixed(*e, b, 256);
    CHECK(bitwiseEqual(b[0], in[0]) && bitwiseEqual(b[1], in[1]), "0 dB 應為恆等");
}
