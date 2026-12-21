// SPDX-License-Identifier: MPL-2.0
// 限幅器：回報的延遲正確、輸出峰值永不超過上限、真峰值、前瞻斜坡、釋放時間。
#include "loudness.h"
#include "test_util.h"

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {

std::unique_ptr<Limiter> makeLimiter(double fs, int nch, float ceiling, float inGain, float release, float lookMs, bool tp, int maxBlock = 512) {
    auto l = std::make_unique<Limiter>();
    l->setConfig({lookMs, tp});
    l->setParams({true, ceiling, release, inGain});
    l->prepare(ProcessSpec{fs, maxBlock, nch});
    return l;
}

std::vector<float> stress(int kind, double fs, double sec, std::uint64_t seed) {
    Rng r(seed);
    switch (kind) {
        case 0: return whiteNoise(fs, 8.0, sec, seed);                     // +18 dBFS 白雜訊
        case 1: { auto x = sine(fs, 997.0, 4.0, sec); return x; }          // +12 dBFS 正弦
        case 2: { auto x = logSweep(fs, 20.0, 0.45 * fs, 3.0, sec); return x; }
        case 3: {                                                           // 方波 ±4
            std::vector<float> x(static_cast<std::size_t>(fs * sec));
            for (std::size_t i = 0; i < x.size(); ++i) x[i] = ((i / 37) % 2) ? 4.0f : -4.0f;
            return x;
        }
        case 4: {                                                           // 安靜訊號中的隨機尖峰
            std::vector<float> x = synthSpeech(fs, sec, seed);
            for (int k = 0; k < 400; ++k) x[r.next() % x.size()] = static_cast<float>(r.bipolar() * 10.0);
            return x;
        }
        default: {                                                          // 接近 Nyquist 的正弦（樣本間峰值大）
            std::vector<float> x(static_cast<std::size_t>(fs * sec));
            for (std::size_t i = 0; i < x.size(); ++i) x[i] = static_cast<float>(1.5 * std::sin(2 * kPi * (fs / 4.0 - 7.0) * i / fs + 0.785));
            return x;
        }
    }
}

}  // namespace

TEST_CASE("限幅器｜回報的延遲正確（低於上限時輸出 = 輸入延遲 latency 個樣本）") {
    for (double fs : kRates)
        for (bool tp : {false, true})
            for (float la : {0.5f, 1.5f, 5.0f}) {
                auto l = makeLimiter(fs, 2, -1.0f, 0.0f, 80.0f, la, tp);
                const int lat = l->latencyFrames();
                const int expect = static_cast<int>(la * 0.001 * fs + 0.5) + (tp ? 8 : 0);
                CHECK(lat == expect, "fs=%.0f tp=%d la=%.1f 回報 %d 預期 %d", fs, tp, la, lat, expect);
                Buffer in = makeBuffer(2, synthSpeech(fs, 1.0, 3));  // 峰值 -6 dBFS < 上限 -1 dBFS
                for (auto& c : in) for (auto& v : c) v *= 0.5f;     // 再降 6 dB，真峰值也遠低於上限
                Buffer out = in;
                processRandom(*l, out, 512, 5);
                double md = 0.0;
                for (int c = 0; c < 2; ++c)
                    for (std::size_t i = static_cast<std::size_t>(lat); i < in[c].size(); ++i)
                        md = std::max(md, std::fabs(static_cast<double>(out[c][i]) - in[c][i - lat]));
                CHECK(md == 0.0, "fs=%.0f tp=%d la=%.1f 最大差 %g", fs, tp, la, md);
            }
    METRIC("限幅器 延遲：前瞻 1.5 ms 在 48 kHz = 72 樣本，真峰值模式再加 8 樣本 = 80 樣本（1.667 ms）");
}

TEST_CASE("限幅器｜各種過載訊號下輸出樣本峰值永不超過上限") {
    double worstOver = -1e9;
    long long totalClamps = 0;
    for (double fs : kRates)
        for (bool tp : {false, true})
            for (float ceil : {-0.1f, -1.0f, -3.0f, -12.0f})
                for (int kind = 0; kind < 6; ++kind) {
                    auto l = makeLimiter(fs, 2, ceil, 6.0f, 50.0f, 1.5f, tp);
                    Buffer b = makeBuffer(2, stress(kind, fs, 1.0, static_cast<std::uint64_t>(kind + 1)));
                    processRandom(*l, b, 512, static_cast<std::uint64_t>(kind * 7 + 1));
                    const double pk = std::max(peakDb(b[0]), peakDb(b[1]));
                    worstOver = std::max(worstOver, pk - ceil);
                    totalClamps += l->safetyClampCount();
                    CHECK(std::pow(10.0, pk / 20.0) <= std::pow(10.0, ceil / 20.0) * (1.0 + 1e-6), "fs=%.0f tp=%d ceil=%.1f kind=%d 峰值 %.4f dBFS",
                          fs, tp, ceil, kind, pk);
                }
    METRIC("限幅器 144 種組合中，輸出峰值最多比上限 %+.6f dB；保險夾限觸發 %lld 次", worstOver, totalClamps);
    CHECK(totalClamps == 0, "保險夾限不應觸發（觸發 %lld 次）", totalClamps);
}

TEST_CASE("限幅器｜真峰值模式：輸出真峰值（8 倍內插量測）接近上限") {
    for (bool tp : {false, true}) {
        double worst = -1e9;
        for (int kind = 0; kind < 6; ++kind) {
            auto l = makeLimiter(48000.0, 1, -1.0f, 6.0f, 50.0f, 1.5f, tp);
            Buffer b(1, stress(kind, 48000.0, 1.0, static_cast<std::uint64_t>(kind + 1)));
            processFixed(*l, b, 256);
            const double over = 20.0 * std::log10(truePeakLinear(b[0], 4800, b[0].size() - 64)) + 1.0;
            METRIC("限幅器 truePeak=%s 訊號種類 %d：輸出真峰值比上限 %+.3f dB", tp ? "開" : "關", kind, over);
            // 種類 0（+18 dBFS 全頻白雜訊、衰減 24 dB 以上）是刻意的極端情況：能量一路到 Nyquist，
            // 16 點內插在 0.45·fs 附近會低估約 2.7 dB，所以只要求 < 2 dB；其餘訊號要求 < 0.5 dB。
            if (tp) CHECK(over < (kind == 0 ? 2.0 : 0.5), "真峰值模式 種類 %d 超過上限 %.3f dB", kind, over);
            if (kind != 0) worst = std::max(worst, over);
        }
        METRIC("限幅器 truePeak=%s：種類 1–5 輸出真峰值最多超過上限 %+.3f dB", tp ? "開" : "關", worst);
    }
}

TEST_CASE("限幅器｜增益在尖峰到達前以斜坡下降（前瞻），尖峰剛好壓到上限") {
    const double fs = 48000.0;
    auto l = makeLimiter(fs, 1, -6.0f, 0.0f, 100.0f, 1.5f, false);
    const int lat = l->latencyFrames();
    std::vector<float> x(static_cast<std::size_t>(fs), 0.25f);  // 直流 -12 dBFS
    const std::size_t spike = 24000;
    x[spike] = 2.0f;
    Buffer b(1, x);
    processFixed(*l, b, 256);
    const double ceil = std::pow(10.0, -6.0 / 20.0);
    const double gSpike = b[0][spike + lat] / 2.0;
    CHECK(std::fabs(b[0][spike + lat] - ceil) < 1e-5, "尖峰輸出 %.6f，上限 %.6f", b[0][spike + lat], ceil);
    // 尖峰前 lookahead 個樣本的增益單調下降，最前面的仍接近 1
    bool mono = true;
    for (int k = 1; k <= lat; ++k) {
        const double g0 = b[0][spike + lat - k] / 0.25, g1 = b[0][spike + lat - k + 1] / (k == 1 ? 2.0 : 0.25);
        mono &= g1 <= g0 + 1e-9;
    }
    const double gStart = b[0][spike - 1] / 0.25;  // 斜坡從輸出索引 spike 開始（W 個樣本後到底）
    CHECK(mono, "前瞻區段的增益應單調下降");
    CHECK(gStart > 0.99, "斜坡開始前的增益 %.4f", gStart);
    METRIC("限幅器 尖峰前 %d 樣本開始下降：起點增益 %.4f → 尖峰增益 %.4f（= 上限 / 尖峰）", lat, gStart, gSpike);
    // 釋放：限幅器的釋放是「線性增益」上的一階平滑 g(t) = 1 - (1 - g0)·e^(-t/τ)。
    // 以 dB 計回復 63.2% 的理論時間 = τ·ln((1 - g0) / (1 - g0^0.368))，再加上前瞻斜坡回升約半個視窗。
    const double grDb = -20.0 * std::log10(gSpike);
    std::size_t i = spike + lat + 1;
    while (i < b[0].size() && -20.0 * std::log10(b[0][i] / 0.25) > grDb * (1.0 - 0.6321205588)) ++i;
    const double relMs = (i - (spike + lat)) * 1000.0 / fs;
    const double expectMs = 100.0 * std::log((1.0 - gSpike) / (1.0 - std::pow(gSpike, 1.0 - 0.6321205588))) + 0.5 * (lat + 1) * 1000.0 / fs;
    METRIC("限幅器 釋放 100 ms 設定：增益（dB）回復 63.2%% 的時間 %.2f ms，理論 %.2f ms", relMs, expectMs);
    CHECK(std::fabs(relMs - expectMs) < 1.0, "釋放時間 %.2f ms，理論 %.2f ms", relMs, expectMs);
}
