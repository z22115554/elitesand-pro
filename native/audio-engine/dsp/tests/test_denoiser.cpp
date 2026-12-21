// SPDX-License-Identifier: MPL-2.0
// 降噪：回報延遲正確且不衰減時為恆等、純底噪的衰減量、音調成分保留。
#include "test_util.h"

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {
double goertzelDb(const std::vector<float>& x, std::size_t a, std::size_t b, double fs, double f) {
    const double w = 2 * kPi * f / fs, c = 2 * std::cos(w);
    double s1 = 0, s2 = 0;
    for (std::size_t i = a; i < b; ++i) { const double s = x[i] + c * s1 - s2; s2 = s1; s1 = s; }
    const double p = s1 * s1 + s2 * s2 - c * s1 * s2;
    return 10 * std::log10(std::max(1e-30, p)) - 20 * std::log10((b - a) / 2.0);
}
std::vector<float> hp(const std::vector<float>& x, double fs, double f) {
    SvfCoeffs a = makeSvf(SvfType::HighPass, fs, f, 0.5412, 0.0), b = makeSvf(SvfType::HighPass, fs, f, 1.3066, 0.0);
    SvfState sa, sb;
    std::vector<float> y(x.size());
    for (std::size_t i = 0; i < x.size(); ++i) y[i] = static_cast<float>(svfTick(b, sb, svfTick(a, sa, x[i])));
    return y;
}
}  // namespace

TEST_CASE("降噪｜延遲 = FFT 長度；reductionDb = 0 時輸出 = 延遲後的輸入") {
    for (double fs : kRates) {
        EffectSpec s;
        s.type = EffectType::Denoiser;
        s.denoiser.enabled = true;
        s.denoiser.reductionDb = 0.0f;
        auto e = make(s, fs, 512, 2);
        const int lat = e->latencyFrames();
        CHECK(lat == (fs > 50000.0 ? 1024 : 512), "fs=%.0f 延遲 %d", fs, lat);
        Buffer in = makeBuffer(2, synthSpeech(fs, 1.0, 2)), out = in;
        processRandom(*e, out, 512, 3);
        double md = 0.0;
        for (int c = 0; c < 2; ++c)
            for (std::size_t i = static_cast<std::size_t>(lat); i < in[c].size(); ++i)
                md = std::max(md, std::fabs(static_cast<double>(out[c][i]) - in[c][i - lat]));
        CHECK(md < 1e-6, "fs=%.0f 最大差 %g", fs, md);
        if (fs == 48000.0) METRIC("降噪 48 kHz 延遲 %d 樣本（%.2f ms）；不衰減時與延遲輸入最大差 %.2e", lat, lat * 1000.0 / fs, md);
    }
}

TEST_CASE("降噪｜開頭是數位靜音時，噪音估計在一個視窗長度內跟上") {
    const double fs = 48000.0;
    std::vector<float> x(static_cast<std::size_t>(fs * 1.0), 0.0f);
    std::vector<float> n = whiteNoise(fs, 0.01 * std::sqrt(3.0), 8.0, 9);
    x.insert(x.end(), n.begin(), n.end());
    EffectSpec s;
    s.type = EffectType::Denoiser;
    s.denoiser.enabled = true;
    s.denoiser.reductionDb = 12.0f;
    auto e = make(s, fs, 256, 1);
    Buffer b(1, x);
    processFixed(*e, b, 256);
    const int lat = e->latencyFrames();
    std::vector<float> y(b[0].begin() + lat, b[0].end());
    const std::size_t a = static_cast<std::size_t>(6.0 * fs);  // 4 s 視窗滑過開頭的靜音之後
    const double drop = rmsDb(y, a, y.size()) - rmsDb(x, a, y.size());
    METRIC("降噪 開頭 1 s 數位靜音、之後白雜訊：第 6 s 起（視窗 4 s 已滑過靜音）底噪 %.2f dB", drop);
    CHECK(drop < -8.0, "開頭靜音後噪音估計沒跟上：%.2f dB", drop);
}

TEST_CASE("降噪｜純底噪被壓約 reductionDb；比視窗短的音調成分保留") {
    for (double fs : kRates) {
        const double sec = 11.0;
        std::vector<float> noise = whiteNoise(fs, 0.01 * std::sqrt(3.0), sec, 4);  // RMS -40 dBFS
        std::vector<float> tone = sine(fs, 1000.0, 0.1, sec);                       // -23 dBFS RMS
        // 音調只在 7.0–10.5 s（3.5 s，比 4 s 的噪音估計視窗短）；前 7 s 只有底噪，讓估計先穩定
        for (std::size_t i = 0; i < tone.size(); ++i)
            if (i < static_cast<std::size_t>(7.0 * fs) || i >= static_cast<std::size_t>(10.5 * fs)) tone[i] = 0.0f;
        std::vector<float> x = noise;
        addInto(x, tone);
        EffectSpec s;
        s.type = EffectType::Denoiser;
        s.denoiser.enabled = true;
        s.denoiser.reductionDb = 12.0f;
        auto e = make(s, fs, 256, 1);
        Buffer b(1, x);
        processFixed(*e, b, 256);
        const int lat = e->latencyFrames();
        std::vector<float> y(b[0].begin() + lat, b[0].end());
        const std::size_t a1 = static_cast<std::size_t>(4.5 * fs), b1 = static_cast<std::size_t>(6.8 * fs);
        const double noiseDrop = rmsDb(y, a1, b1) - rmsDb(x, a1, b1);
        const std::size_t a2 = static_cast<std::size_t>(8.0 * fs), b2 = static_cast<std::size_t>(10.3 * fs);
        const double toneChange = goertzelDb(y, a2, b2, fs, 1000.0) - goertzelDb(x, a2, b2, fs, 1000.0);
        const auto xh = hp(x, fs, 3000.0), yh = hp(y, fs, 3000.0);
        const double floorWithTone = rmsDb(yh, a2, b2) - rmsDb(xh, a2, b2);
        if (fs == 48000.0)
            METRIC("降噪 reduction 12 dB：純底噪 %.2f dB；1 kHz 音調 %.3f dB；有音調時 3 kHz 以上底噪 %.2f dB", noiseDrop, toneChange, floorWithTone);
        CHECK(noiseDrop < -9.0 && noiseDrop > -13.0, "fs=%.0f 底噪變化 %.2f dB", fs, noiseDrop);
        CHECK(std::fabs(toneChange) < 1.0, "fs=%.0f 音調變化 %.3f dB", fs, toneChange);
        CHECK(floorWithTone < -6.0, "fs=%.0f 有音調時高頻底噪只降 %.2f dB", fs, floorWithTone);
    }
}
