// SPDX-License-Identifier: MPL-2.0
// 新納入的效果（現成實作的轉接層）：加倍（Signalsmith Chorus）、飽和（Signalsmith Crunch）、延遲回音（airwindows TapeDelay2）。
// 共同項目（旁通、區塊切割、極端輸入、掃動、配置）在 test_generic.cpp 與 test_alloc.cpp；這裡驗證各自的行為與參數換算。
#include "test_util.h"

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {
double rms(const std::vector<float>& x, std::size_t a, std::size_t b) {
    double s = 0.0;
    for (std::size_t i = a; i < b; ++i) s += static_cast<double>(x[i]) * x[i];
    return std::sqrt(s / static_cast<double>(b - a));
}
double goertzel(const std::vector<float>& x, std::size_t a, std::size_t n, double f, double fs) {
    const double w = 2.0 * 3.14159265358979323846 * f / fs, c = 2.0 * std::cos(w);
    double s1 = 0.0, s2 = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        const double t = 2.0 * 3.14159265358979323846 * static_cast<double>(i) / static_cast<double>(n - 1);
        const double win = 0.5 - 0.5 * std::cos(t);
        const double s0 = x[a + i] * win + c * s1 - s2;
        s2 = s1;
        s1 = s0;
    }
    return s1 * s1 + s2 * s2 - c * s1 * s2;
}
}  // namespace

TEST_CASE("加倍｜mix=0 時等於輸入；開啟後有延遲調變造成的頻譜擴散") {
    for (double fs : kRates) {
        EffectSpec s;
        s.type = EffectType::Doubler;
        s.doubler.enabled = true;
        s.doubler.mix = 0.0f;
        std::vector<float> x = sine(fs, 440.0, 0.3, 2.0);
        Buffer b = makeBuffer(1, x);
        auto e = make(s, fs, 256, 1);
        processFixed(*e, b, 256);
        double maxErr = 0.0;
        for (std::size_t i = 0; i < x.size(); ++i) maxErr = std::max(maxErr, static_cast<double>(std::fabs(b[0][i] - x[i])));
        CHECK(maxErr < 1e-6, "fs=%.0f mix=0 誤差 %g", fs, maxErr);

        s.doubler.mix = 0.6f;
        s.doubler.detuneCents = 10.0f;
        Buffer c = makeBuffer(1, x);
        auto e2 = make(s, fs, 256, 1);
        processFixed(*e2, c, 256);
        const std::size_t a = static_cast<std::size_t>(0.5 * fs), n = static_cast<std::size_t>(fs);
        const double center = goertzel(c[0], a, n, 440.0, fs), side = goertzel(c[0], a, n, 444.0, fs);
        const double centerDry = goertzel(x, a, n, 440.0, fs), sideDry = goertzel(x, a, n, 444.0, fs);
        if (fs == 48000.0)
            METRIC("加倍 440 Hz：444 Hz 旁帶相對主峰 乾聲 %.1f dB → 開啟 %.1f dB", 10 * std::log10(sideDry / centerDry),
                   10 * std::log10(side / center));
        CHECK(side / center > 10.0 * (sideDry / centerDry), "fs=%.0f 開啟後應有調變旁帶", fs);
        const double level = rms(c[0], a, a + n) / rms(x, a, a + n);
        CHECK(level > 0.5 && level < 1.6, "fs=%.0f 等功率混合後的音量比 %.2f", fs, level);
    }
}

TEST_CASE("飽和｜延遲固定 32 樣本、mix=0 時等於延遲後的輸入；drive 越大諧波越多、音量大致不變") {
    for (double fs : kRates) {
        EffectSpec s;
        s.type = EffectType::Saturation;
        s.saturation.enabled = true;
        s.saturation.mix = 0.0f;
        std::vector<float> x = sine(fs, 220.0, 0.3, 1.5);
        auto e = make(s, fs, 256, 1);
        CHECK(e->latencyFrames() == Saturation::kLatency, "延遲 %d", e->latencyFrames());
        Buffer b = makeBuffer(1, x);
        processFixed(*e, b, 256);
        double maxErr = 0.0;
        for (std::size_t i = Saturation::kLatency; i < x.size(); ++i)
            maxErr = std::max(maxErr, static_cast<double>(std::fabs(b[0][i] - x[i - Saturation::kLatency])));
        CHECK(maxErr < 1e-6, "fs=%.0f mix=0 誤差 %g", fs, maxErr);

        double prevH3 = -1.0;
        for (float drive : {0.0f, 12.0f, 24.0f}) {
            s.saturation.mix = 1.0f;
            s.saturation.driveDb = drive;
            s.saturation.toneHz = 20000.0f;
            Buffer c = makeBuffer(1, x);
            auto e2 = make(s, fs, 256, 1);
            processFixed(*e2, c, 256);
            const std::size_t a = static_cast<std::size_t>(0.5 * fs), n = static_cast<std::size_t>(0.8 * fs);
            const double h1 = goertzel(c[0], a, n, 220.0, fs), h3 = goertzel(c[0], a, n, 660.0, fs);
            const double rel = h3 / h1;
            const double level = rms(c[0], a, a + n) / rms(x, a, a + n);
            if (fs == 48000.0) METRIC("飽和 drive %+.0f dB：三次諧波 %.1f dB、音量比 %.2f", drive, 10 * std::log10(rel + 1e-30), level);
            CHECK(rel > prevH3, "fs=%.0f drive %.0f 諧波應增加", fs, drive);
            CHECK(level > 0.25 && level < 4.0, "fs=%.0f drive %.0f 自動補償後的音量比 %.2f", fs, drive, level);
            prevH3 = rel;
        }
    }
}

TEST_CASE("延遲回音｜回音間隔對照 timeMs、乾聲保持不變") {
    for (double fs : kRates)
        for (float t : {100.0f, 320.0f, 900.0f}) {
            EffectSpec s;
            s.type = EffectType::Echo;
            s.echo.enabled = true;
            s.echo.timeMs = t;
            s.echo.feedback = 0.5f;
            s.echo.toneHz = 2000.0f;
            s.echo.mix = 1.0f;
            const std::size_t len = static_cast<std::size_t>((3.5 * t / 1000.0 + 0.3) * fs);
            std::vector<float> x(len, 0.0f);
            // 2 kHz 附近的短脈衝串（帶通的中心）
            for (int i = 0; i < 48; ++i) x[100 + static_cast<std::size_t>(i)] =
                0.5f * static_cast<float>(std::sin(2 * 3.14159265358979323846 * 2000.0 * i / fs) * std::sin(3.14159265358979323846 * i / 48.0));
            Buffer b = makeBuffer(1, x);
            auto e = make(s, fs, 256, 1);
            processFixed(*e, b, 256);
            // 乾聲：脈衝本身原封不動
            double dryErr = 0.0;
            for (std::size_t i = 0; i < 148; ++i) dryErr = std::max(dryErr, static_cast<double>(std::fabs(b[0][i] - x[i])));
            // 第一個回音的位置：輸入結束後能量最大的 10 ms 窗
            const std::size_t w = static_cast<std::size_t>(0.005 * fs);
            std::size_t best = 0;
            double bestE = 0.0;
            const std::size_t searchEnd = std::min(len - w, static_cast<std::size_t>(100 + 1.5 * t / 1000.0 * fs));
            for (std::size_t i = 400; i < searchEnd; i += w / 4) {
                const double en = rms(b[0], i, i + w);
                if (en > bestE) { bestE = en; best = i + w / 2; }
            }
            const double measured = (static_cast<double>(best) - 124.0) / fs * 1000.0;
            const double err = std::fabs(measured - t) / t;
            if (fs == 48000.0) METRIC("延遲回音 設定 %.0f ms → 量測第一個回音 %.1f ms（誤差 %.1f%%）", t, measured, 100 * err);
            CHECK(dryErr < 1e-6, "fs=%.0f 乾聲被改變 %g", fs, dryErr);
            CHECK(err < 0.06, "fs=%.0f 回音 %.1f ms（設定 %.0f）", fs, measured, t);
        }
}

TEST_CASE("延遲回音｜雙聲道每拍左右交替，無新增乾聲延遲") {
    for (double fs : kRates) {
        EffectSpec s;
        s.type = EffectType::Echo;
        s.echo.enabled = true;
        s.echo.pingPong = true;
        s.echo.timeMs = 100;
        s.echo.toneHz = 2000;
        s.echo.feedback = 0.75f;
        s.echo.mix = 0.7f;
        const std::size_t beat = static_cast<std::size_t>(fs * 0.1);
        Buffer out(2, std::vector<float>(4 * beat));
        out[0][0] = out[1][0] = 0.8f;
        auto e = make(s, fs, 128, 2);
        processRandom(*e, out, 128, 14);
        CHECK(out[0][0] == 0.8f && out[1][0] == 0.8f, "乾聲保留");
        for (std::size_t i = 1; i < 4; ++i) {
            const double loud = rms(out[(i - 1) % 2], i * beat, i * beat + 400);
            const double quiet = rms(out[i % 2], i * beat, i * beat + 400);
            CHECK(loud > 1e-4 && quiet < 1e-6, "fs=%.0f echo %zu on=%g off=%g", fs, i, loud, quiet);
        }
        e->reset();
        Buffer silent(2, std::vector<float>(beat * 2));
        processFixed(*e, silent, 128);
        CHECK(rms(silent[0], 0, beat * 2) == 0 && rms(silent[1], 0, beat * 2) == 0, "重設不可重播舊素材");
    }
}

TEST_CASE("齒音單聽｜偵測頻段排除低音") {
    EffectSpec s;
    s.type = EffectType::DeEsser;
    s.deEsser.listen = true;
    auto makeRms = [&](double hz) {
        auto e = make(s, 48000.0, 128, 1);
        Buffer b = makeBuffer(1, sine(48000.0, hz, 0.5, 0.1));
        processFixed(*e, b, 128);
        return rms(b[0], 1000, 4000);
    };
    CHECK(makeRms(8000.0) > 20 * makeRms(100.0), "高低頻對比");
}

TEST_CASE("延遲回音｜參數換算（旋鈕）在範圍內、單調") {
    for (double fs : kRates) {
        double prev = 2.0;
        for (double t : {70.0, 100.0, 300.0, 1000.0, 1800.0}) {
            const double k = Echo::timeKnob(t, fs);
            CHECK(k >= 0.0 && k <= 1.0 && k <= prev, "fs=%.0f time %.0f → %.3f", fs, t, k);
            prev = k;
        }
        double prevT = -1.0;
        for (double f : {300.0, 1000.0, 4000.0, 8000.0}) {
            const double k = Echo::toneKnob(f, fs);
            CHECK(k >= 0.0 && k <= 1.0 && k > prevT, "fs=%.0f tone %.0f → %.3f", fs, f, k);
            prevT = k;
        }
    }
}
