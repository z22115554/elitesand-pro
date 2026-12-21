// SPDX-License-Identifier: MPL-2.0
// 所有效果器共同的驗收：旁通逐位元組相同、區塊切割無關、極端輸入、參數掃動與旁通切換不爆音。
#include "test_util.h"

#include <chrono>

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {

std::vector<float> testSignal(double fs, double sec, std::uint64_t seed) {
    std::vector<float> x = synthSpeech(fs, sec, seed);
    addInto(x, roomNoise(fs, -55.0, sec, seed + 1));
    return x;
}

// 掃動用：u ∈ [0, 1] 對應一組參數。
EffectSpec sweepSpec(EffectType t, double u) {
    EffectSpec s = activeSpec(t);
    const float f = static_cast<float>(u);
    switch (t) {
        case EffectType::HighPass:
            s.highPass.frequencyHz = 40.0f + 360.0f * f;
            s.highPass.slopeDbPerOct = u < 0.25 ? 6 : u < 0.5 ? 12 : u < 0.75 ? 18 : 24;
            break;
        case EffectType::Gate:
            s.gate.thresholdDb = -70.0f + 30.0f * f;  // 訊號 -13 dBFS，門一直開著
            s.gate.rangeDb = -60.0f + 50.0f * f;
            s.gate.ratio = 1.0f + 10.0f * f;
            s.gate.holdMs = 500.0f * f;
            break;
        case EffectType::Compressor:
            s.compressor.thresholdDb = -40.0f + 35.0f * f;
            s.compressor.ratio = 1.0f + 9.0f * f;
            s.compressor.makeupDb = 6.0f * f;
            s.compressor.kneeDb = 12.0f * f;
            break;
        case EffectType::DeEsser:
            s.deEsser.frequencyHz = 3000.0f + 7000.0f * f;
            s.deEsser.thresholdDb = -50.0f + 40.0f * f;
            break;
        case EffectType::Equalizer:
            for (int k = 0; k < kEqBands; ++k) {
                s.equalizer.bands[k].gainDb = -12.0f + 24.0f * f;
                s.equalizer.bands[k].q = 0.3f + 3.0f * f;
            }
            s.equalizer.bands[1].frequencyHz = 100.0f + 900.0f * f;  // 掃過 220 Hz
            s.equalizer.bands[2].type = u < 0.5 ? EqBandType::Bell : EqBandType::LowShelf;  // 中途換類型
            s.equalizer.bands[3].enabled = u < 0.3 || u > 0.7;                              // 中途開關
            s.equalizer.outputGainDb = -6.0f * f;
            break;
        case EffectType::Reverb:
            s.reverb.decaySec = 0.5f + 5.5f * f;
            s.reverb.preDelayMs = 200.0f * f;
            s.reverb.mix = f;
            s.reverb.lowCutHz = 20.0f + 500.0f * f;
            s.reverb.highCutHz = 16000.0f - 12000.0f * f;
            s.reverb.hfDecayRatio = 1.0f - 0.8f * f;
            s.reverb.width = f;
            s.reverb.wetOnly = u > 0.8;
            break;
        case EffectType::Limiter:
            s.limiter.ceilingDb = -12.0f + 11.0f * f;
            s.limiter.inputGainDb = 12.0f * f;
            s.limiter.releaseMs = 20.0f + 200.0f * f;
            break;
        case EffectType::Denoiser:
            s.denoiser.reductionDb = 24.0f * f;
            s.denoiser.noiseWindowSec = 1.0f + 6.0f * f;
            break;
        case EffectType::Doubler:
            s.doubler.mix = f;
            s.doubler.depthMs = 3.0f + 30.0f * f;
            s.doubler.detuneCents = 2.0f + 20.0f * f;
            s.doubler.stereo = 1.5f * f;
            break;
        case EffectType::Saturation:
            s.saturation.driveDb = -6.0f + 30.0f * f;
            s.saturation.toneHz = 1000.0f + 10000.0f * f;
            s.saturation.cutHz = 30.0f + 300.0f * f;
            s.saturation.mix = f;
            s.saturation.outputDb = -6.0f * f;
            break;
        case EffectType::Echo:
            s.echo.timeMs = 100.0f + 500.0f * f;
            s.echo.feedback = 0.8f * f;
            s.echo.toneHz = 500.0f + 4000.0f * f;
            s.echo.flutter = f;
            s.echo.mix = f;
            break;
    }
    return s;
}

}  // namespace

TEST_CASE("共同｜旁通時輸出與輸入逐位元組相同（延遲對齊）") {
    for (EffectType t : kAllTypes)
        for (double fs : kRates)
            for (int nch : {1, 2}) {
                EffectSpec s = activeSpec(t);
                s.setEnabled(false);
                auto e = make(s, fs, 512, nch);
                const int lat = e->latencyFrames();
                Buffer in = makeBuffer(nch, testSignal(fs, 1.0, 3));
                Buffer out = in;
                processRandom(*e, out, 512, 11);
                bool ok = true;
                for (int c = 0; c < nch; ++c) {
                    std::vector<float> expect(in[c].size(), 0.0f);
                    for (std::size_t i = static_cast<std::size_t>(lat); i < expect.size(); ++i) expect[i] = in[c][i - lat];
                    ok &= bitwiseEqual(expect, out[c]);
                }
                CHECK(ok, "%s fs=%.0f ch=%d", effectTypeName(t), fs, nch);
            }
}

TEST_CASE("共同｜不同區塊切割下輸出逐位元組相同") {
    for (EffectType t : kAllTypes)
        for (double fs : kRates)
            for (int nch : {1, 2}) {
                EffectSpec s = activeSpec(t);
                Buffer in = makeBuffer(nch, testSignal(fs, 1.5, 5));
                Buffer a = in, b = in, c3 = in;
                auto e1 = make(s, fs, 512, nch);
                processFixed(*e1, a, 512);
                auto e2 = make(s, fs, 512, nch);
                processRandom(*e2, b, 512, 99);
                auto e3 = make(s, fs, 64, nch);  // maxBlock 較小，但送進較大的區塊（內部自動切）
                processFixed(*e3, c3, 300);
                bool ok = true, ok3 = true;
                for (int c = 0; c < nch; ++c) {
                    ok &= bitwiseEqual(a[c], b[c]);
                    ok3 &= bitwiseEqual(a[c], c3[c]);
                }
                CHECK(ok, "%s fs=%.0f ch=%d 隨機區塊", effectTypeName(t), fs, nch);
                CHECK(ok3, "%s fs=%.0f ch=%d 超過 maxBlock 的區塊", effectTypeName(t), fs, nch);
            }
}

TEST_CASE("共同｜靜音輸入輸出全為 0；直流與滿刻度方波輸出有限") {
    for (EffectType t : kAllTypes)
        for (double fs : kRates) {
            EffectSpec s = activeSpec(t);
            auto e = make(s, fs, 256, 2);
            Buffer z(2, std::vector<float>(static_cast<std::size_t>(fs), 0.0f));
            processFixed(*e, z, 256);
            bool zero = true;
            for (auto& ch : z)
                for (float v : ch) zero &= (v == 0.0f);
            CHECK(zero, "%s fs=%.0f 靜音", effectTypeName(t), fs);

            for (int kind = 0; kind < 3; ++kind) {
                auto e2 = make(s, fs, 256, 2);
                std::vector<float> x(static_cast<std::size_t>(fs));
                for (std::size_t i = 0; i < x.size(); ++i) {
                    if (kind == 0) x[i] = 1.0f;
                    else if (kind == 1) x[i] = -1.0f;
                    else x[i] = ((i / 50) % 2) ? 1.0f : -1.0f;
                }
                Buffer b = makeBuffer(2, x);
                processFixed(*e2, b, 256);
                bool finite = true;
                double pk = 0.0;
                for (auto& ch : b)
                    for (float v : ch) { finite &= std::isfinite(v); pk = std::max(pk, static_cast<double>(std::fabs(v))); }
                CHECK(finite && pk < 100.0, "%s fs=%.0f kind=%d peak=%g", effectTypeName(t), fs, kind, pk);
                if (t == EffectType::HighPass && kind < 2) {
                    const double tail = std::fabs(b[0].back());
                    CHECK(tail < 1e-4, "高通應移除直流：末端 %g", tail);
                }
            }
        }
}

TEST_CASE("共同｜NaN／Inf／過大值不會弄壞狀態（等同把它們換成 0／夾限後的輸入）") {
    for (EffectType t : kAllTypes)
        for (double fs : kRates) {
            EffectSpec s = activeSpec(t);
            Buffer bad = makeBuffer(2, testSignal(fs, 1.5, 7));
            Buffer ref = bad;
            Rng r(123);
            const float specials[] = {std::numeric_limits<float>::quiet_NaN(), std::numeric_limits<float>::infinity(),
                                      -std::numeric_limits<float>::infinity(), 1e30f, -1e30f, std::numeric_limits<float>::denorm_min()};
            const float replaced[] = {0.0f, 0.0f, 0.0f, kInputClamp, -kInputClamp, 0.0f};
            for (int k = 0; k < 200; ++k) {
                const std::size_t i = r.next() % bad[0].size();
                const int c = static_cast<int>(r.next() % 2);
                const int which = static_cast<int>(r.next() % 6);
                bad[c][i] = specials[which];
                ref[c][i] = replaced[which];
            }
            // 再加一整段連續 NaN
            for (std::size_t i = 20000; i < 20500; ++i) { bad[0][i] = bad[1][i] = std::numeric_limits<float>::quiet_NaN(); ref[0][i] = ref[1][i] = 0.0f; }
            auto e1 = make(s, fs, 256, 2);
            auto e2 = make(s, fs, 256, 2);
            processFixed(*e1, bad, 256);
            processFixed(*e2, ref, 256);
            bool finite = true;
            for (auto& ch : bad)
                for (float v : ch) finite &= std::isfinite(v);
            CHECK(finite, "%s fs=%.0f 輸出含非有限值", effectTypeName(t), fs);
            CHECK(bitwiseEqual(bad[0], ref[0]) && bitwiseEqual(bad[1], ref[1]), "%s fs=%.0f 與消毒後的參考不同", effectTypeName(t), fs);
        }
}

TEST_CASE("共同｜denormal 輸入：輸出全為 0、沒有 denormal、耗時不暴增") {
    for (EffectType t : kAllTypes) {
        const double fs = 48000.0;
        EffectSpec s = activeSpec(t);
        // 先送正常訊號把狀態「弄熱」，再送 denormal，最後檢查尾巴沒有 denormal。
        auto e = make(s, fs, 256, 2);
        Buffer warm = makeBuffer(2, testSignal(fs, 0.5, 1));
        processFixed(*e, warm, 256);
        Buffer d(2, std::vector<float>(static_cast<std::size_t>(fs * 4), 0.0f));
        for (auto& ch : d)
            for (std::size_t i = 0; i < ch.size(); ++i) ch[i] = (i % 2 ? 1.0f : -1.0f) * std::numeric_limits<float>::denorm_min() * static_cast<float>(1 + i % 1000);
        const auto t0 = std::chrono::steady_clock::now();
        processFixed(*e, d, 256);
        const double tDen = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
        bool noDenormal = true;
        for (auto& ch : d)
            for (float v : ch) noDenormal &= (v == 0.0f || std::fabs(v) >= std::numeric_limits<float>::min());
        CHECK(noDenormal, "%s 輸出有 denormal", effectTypeName(t));
        auto e2 = make(s, fs, 256, 2);
        Buffer warm2 = makeBuffer(2, testSignal(fs, 0.5, 1));
        processFixed(*e2, warm2, 256);
        Buffer z(2, std::vector<float>(static_cast<std::size_t>(fs * 4), 0.0f));
        const auto t1 = std::chrono::steady_clock::now();
        processFixed(*e2, z, 256);
        const double tZero = std::chrono::duration<double>(std::chrono::steady_clock::now() - t1).count();
        CHECK(bitwiseEqual(d[0], z[0]), "%s denormal 輸入應等同 0 輸入", effectTypeName(t));
        // 再和「正常訊號」的耗時比：訊號結束後的長靜音若讓狀態掉進 denormal，靜音段會比有聲段慢很多。
        auto e3 = make(s, fs, 256, 2);
        Buffer sig = makeBuffer(2, testSignal(fs, 4.0, 2));
        const auto t2 = std::chrono::steady_clock::now();
        processFixed(*e3, sig, 256);
        const double tSig = std::chrono::duration<double>(std::chrono::steady_clock::now() - t2).count();
        METRIC("%-10s 耗時比：denormal 輸入 / 0 輸入 = %.2f；訊號後的靜音 / 正常訊號 = %.2f", effectTypeName(t), tDen / std::max(1e-9, tZero),
               tZero / std::max(1e-9, tSig));
        CHECK(tZero < 2.0 * tSig + 0.02, "%s 靜音段耗時 %.3f s，有聲段 %.3f s", effectTypeName(t), tZero, tSig);
        CHECK(tDen < 3.0 * tZero + 0.02, "%s denormal 耗時 %.3f s vs %.3f s", effectTypeName(t), tDen, tZero);
    }
}

TEST_CASE("共同｜左右相同的輸入，左右輸出相同（立體聲連動）") {
    for (EffectType t : kAllTypes) {
        EffectSpec s = activeSpec(t);
        if (t == EffectType::Reverb) s.reverb.width = 0.0f;  // 殘響寬度 0 才會左右相同
        if (t == EffectType::Doubler) s.doubler.stereo = 0.0f;  // 加倍的立體擴展 0 才會左右相同
        auto e = make(s, 48000.0, 256, 2);
        std::vector<float> x = testSignal(48000.0, 1.0, 9);
        Buffer b(2, x);
        processFixed(*e, b, 256);
        CHECK(bitwiseEqual(b[0], b[1]), "%s", effectTypeName(t));
    }
}

TEST_CASE("共同｜參數連續掃動不產生不連續（2 kHz 以上殘差）") {
    for (EffectType t : kAllTypes)
        for (double fs : kRates) {
            const double sec = 3.0;
            std::vector<float> x = sine(fs, 220.0, 0.22, sec);  // 約 -13 dBFS
            const std::size_t skip = static_cast<std::size_t>(0.25 * fs);
            // 兩端靜態參數的基準
            double base = 0.0;
            for (double u : {0.0, 1.0}) {
                auto e = make(sweepSpec(t, u), fs, 64, 2);
                Buffer b = makeBuffer(2, x);
                processFixed(*e, b, 64);
                base = std::max(base, clickResidual(b[0], fs, skip));
            }
            auto e = make(sweepSpec(t, 0.0), fs, 64, 2);
            Buffer b = makeBuffer(2, x);
            const std::size_t n = x.size();
            const std::size_t sweepStart = skip, sweepEnd = n - static_cast<std::size_t>(0.25 * fs);
            for (std::size_t off = 0; off < n; off += 64) {
                double u = 0.0;
                if (off >= sweepEnd) u = 1.0;
                else if (off > sweepStart) u = static_cast<double>(off - sweepStart) / static_cast<double>(sweepEnd - sweepStart);
                applySpec(*e, sweepSpec(t, u));
                const int m = static_cast<int>(std::min<std::size_t>(64, n - off));
                float* ptrs[2] = {b[0].data() + off, b[1].data() + off};
                e->process(ptrs, 2, m);
            }
            const double res = clickResidual(b[0], fs, skip);
            const double limit = std::max(2.0 * base, 1e-3);
            if (fs == 48000.0) METRIC("%-10s 掃動殘差 %.2e（靜態基準 %.2e，門檻 %.2e）", effectTypeName(t), res, base, limit);
            CHECK(res <= limit, "%s fs=%.0f 殘差 %.3e > %.3e", effectTypeName(t), fs, res, limit);
        }
}

TEST_CASE("共同｜每 80 ms 切換旁通不產生不連續") {
    for (EffectType t : kAllTypes)
        for (double fs : kRates) {
            const double sec = 3.0;
            std::vector<float> x = sine(fs, 220.0, 0.22, sec);
            const std::size_t skip = static_cast<std::size_t>(0.25 * fs);
            EffectSpec s = activeSpec(t);
            auto ref = make(s, fs, 64, 2);
            Buffer rb = makeBuffer(2, x);
            processFixed(*ref, rb, 64);
            const double base = std::max(clickResidual(rb[0], fs, skip), clickResidual(x, fs, skip));
            auto e = make(s, fs, 64, 2);
            Buffer b = makeBuffer(2, x);
            const std::size_t period = static_cast<std::size_t>(0.08 * fs);
            for (std::size_t off = 0; off < x.size(); off += 64) {
                EffectSpec cur = s;
                cur.setEnabled(((off / period) % 2) == 0);
                applySpec(*e, cur);
                const int m = static_cast<int>(std::min<std::size_t>(64, x.size() - off));
                float* ptrs[2] = {b[0].data() + off, b[1].data() + off};
                e->process(ptrs, 2, m);
            }
            const double res = clickResidual(b[0], fs, skip);
            const double limit = std::max(2.0 * base, 1e-3);
            if (fs == 48000.0) METRIC("%-10s 旁通切換殘差 %.2e（基準 %.2e，門檻 %.2e）", effectTypeName(t), res, base, limit);
            CHECK(res <= limit, "%s fs=%.0f 殘差 %.3e > %.3e", effectTypeName(t), fs, res, limit);
        }
}
