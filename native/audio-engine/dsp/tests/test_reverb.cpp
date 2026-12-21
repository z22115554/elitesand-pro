// SPDX-License-Identifier: MPL-2.0
// 殘響：衰減時間（Schroeder 反向積分）、高頻阻尼、預延遲、乾濕比、只輸出濕聲、立體聲去相關、長時間穩定。
#include "test_util.h"

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {

ReverbParams flat(float decay) {
    ReverbParams p;
    p.decaySec = decay;
    p.hfDecayRatio = 1.0f;
    p.lowCutHz = 20.0f;
    p.highCutHz = 20000.0f;
    p.mix = 1.0f;
    p.wetOnly = true;
    p.preDelayMs = 0.0f;
    return p;
}

Buffer impulse(EffectSpec s, double fs, double sec, int nch = 2) {
    auto e = make(s, fs, 512, nch);
    Buffer b(static_cast<std::size_t>(nch), std::vector<float>(static_cast<std::size_t>(sec * fs), 0.0f));
    for (auto& c : b) c[0] = 1.0f;
    processFixed(*e, b, 512);
    return b;
}

// Schroeder 反向積分，取 -5 到 -35 dB 線性擬合，外推成 T60
double t60FromIr(const std::vector<float>& h, double fs) {
    std::vector<double> e(h.size());
    double acc = 0.0;
    for (std::size_t i = h.size(); i-- > 0;) { acc += static_cast<double>(h[i]) * h[i]; e[i] = acc; }
    const double tot = e[0];
    double sx = 0, sy = 0, sxx = 0, sxy = 0;
    std::size_t n = 0;
    for (std::size_t i = 0; i < e.size(); ++i) {
        const double db = 10.0 * std::log10(std::max(1e-300, e[i] / tot));
        if (db <= -5.0 && db >= -35.0) {
            const double t = i / fs;
            sx += t; sy += db; sxx += t * t; sxy += t * db; ++n;
        }
    }
    const double slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);  // dB/s
    return -60.0 / slope;
}

std::vector<float> bandpass(const std::vector<float>& x, double fs, double f, double q) {
    SvfCoeffs c = makeSvf(SvfType::BandPass, fs, f, q, 0.0);
    SvfState s1, s2;
    std::vector<float> y(x.size());
    for (std::size_t i = 0; i < x.size(); ++i) y[i] = static_cast<float>(svfTick(c, s2, svfTick(c, s1, x[i])));
    return y;
}

}  // namespace

TEST_CASE("殘響｜講話只留下舊尾音，額外擴散不影響乾聲") {
    auto run = [](bool speak, float diffusion) {
        Reverb room;
        ReverbParams p;
        p.diffusion = diffusion;
        p.mix = 0.4f;
        room.setParams(p);
        room.prepare({48000.0, 240, 1});
        Buffer lead(1, std::vector<float>(4800, 0.0f));
        lead[0][0] = 0.5f;
        processFixed(room, lead, 240);
        CHECK(lead[0][0] == 0.5f, "不延遲乾聲");
        p.tailOnly = true;
        p.mix = 0.0f;
        room.setParams(p);
        Buffer speech(1, std::vector<float>(24000, 0.0f));
        if (speak) speech[0][3000] = 0.4f;
        processFixed(room, speech, 240);
        return speech[0];
    };
    const auto held = run(false, 1.0f), talk = run(true, 1.0f), plain = run(false, 0.0f);
    double energy = 0.0, spread = 0.0, err = 0.0;
    for (std::size_t i = 0; i < held.size(); ++i) {
        energy += held[i] * held[i];
        spread += std::fabs(held[i] - plain[i]);
        err = std::max(err, std::fabs(talk[i] - held[i] - (i == 3000 ? 0.4 : 0.0)));
    }
    CHECK(energy > 1e-7 && spread > 1e-4 && err < 1e-5, "tail=%g spread=%g error=%g", energy, spread, err);
}

TEST_CASE("殘響｜衰減時間 T60（Schroeder 反向積分）對照設定值") {
    for (double fs : kRates)
        for (float T : {0.5f, 1.6f, 4.0f}) {
            EffectSpec s;
            s.type = EffectType::Reverb;
            s.reverb = flat(T);
            Buffer b = impulse(s, fs, T * 2.5 + 0.5);
            const double tl = t60FromIr(b[0], fs), tr = t60FromIr(b[1], fs);
            const double err = std::max(std::fabs(tl - T), std::fabs(tr - T)) / T;
            if (fs == 48000.0) METRIC("殘響 設定 T60 %.1f s → 量測 L %.3f s／R %.3f s（誤差 %.1f%%）", T, tl, tr, 100 * err);
            CHECK(err < 0.10, "fs=%.0f T=%.1f 量測 %.3f／%.3f", fs, T, tl, tr);
        }
}

TEST_CASE("殘響｜高頻阻尼：高頻（highCutHz/2 以上）的 T60 ≈ 低頻 T60 × hfDecayRatio") {
    for (double fs : kRates)
        for (float ratio : {0.4f, 0.7f}) {
            EffectSpec s;
            s.type = EffectType::Reverb;
            s.reverb = flat(2.0f);
            s.reverb.hfDecayRatio = ratio;
            // 阻尼轉折點 = highCutHz/2 = 4 kHz；在 9 kHz 量（遠高於轉折點、仍低於高切）
            s.reverb.highCutHz = 16000.0f;
            Buffer b = impulse(s, fs, 5.0, 1);
            const double low = t60FromIr(bandpass(b[0], fs, 500.0, 2.0), fs);
            const double high = t60FromIr(bandpass(b[0], fs, 9000.0, 4.0), fs);
            if (fs == 48000.0) METRIC("殘響 hfDecayRatio %.1f：500 Hz T60 %.3f s（設定 2.0），9 kHz T60 %.3f s（預期 %.2f）", ratio, low, high, 2.0 * ratio);
            CHECK(std::fabs(low - 2.0) / 2.0 < 0.15, "fs=%.0f 低頻 T60 %.3f", fs, low);
            CHECK(std::fabs(high - 2.0 * ratio) / (2.0 * ratio) < 0.2, "fs=%.0f 高頻 T60 %.3f 預期 %.3f", fs, high, 2.0 * ratio);
        }
}

TEST_CASE("殘響｜預延遲：濕聲第一個非零樣本的位置") {
    // Signalsmith 的網路本身最短的路徑約 0.2 ms：預延遲 0 時第一個非零樣本落在 0–0.5 ms 內，
    // 其他預延遲相對它精確地多出設定的樣本數。
    for (double fs : kRates) {
        std::size_t base = 0;
        for (float pd : {0.0f, 20.0f, 100.0f, 250.0f}) {
            EffectSpec s;
            s.type = EffectType::Reverb;
            s.reverb = flat(1.0f);
            s.reverb.preDelayMs = pd;
            Buffer b = impulse(s, fs, 0.5, 1);
            std::size_t first = 0;
            while (first < b[0].size() && b[0][first] == 0.0f) ++first;
            if (pd == 0.0f) {
                base = first;
                CHECK(first <= static_cast<std::size_t>(0.0005 * fs), "fs=%.0f 預延遲 0：第一個非零在 %zu", fs, first);
                continue;
            }
            const std::size_t expect = base + static_cast<std::size_t>(pd * 0.001 * fs + 0.5);
            CHECK(first == expect, "fs=%.0f 預延遲 %.0f ms：第一個非零在 %zu，預期 %zu", fs, pd, first, expect);
        }
    }
}

TEST_CASE("殘響｜mix=0 時逐位元組等於輸入；wetOnly 時不含乾聲") {
    std::vector<float> x = synthSpeech(48000.0, 1.0, 2);
    EffectSpec s;
    s.type = EffectType::Reverb;
    s.reverb.mix = 0.0f;
    auto e = make(s, 48000.0, 256, 2);
    Buffer b = makeBuffer(2, x), in = b;
    processFixed(*e, b, 256);
    CHECK(bitwiseEqual(b[0], in[0]) && bitwiseEqual(b[1], in[1]), "mix=0 應為恆等");
    // wetOnly + 預延遲 50 ms：前 50 ms 輸出必須全為 0（沒有乾聲）
    s.reverb.mix = 0.5f;
    s.reverb.wetOnly = true;
    s.reverb.preDelayMs = 50.0f;
    auto e2 = make(s, 48000.0, 256, 2);
    Buffer c = makeBuffer(2, sine(48000.0, 440.0, 0.5, 1.0));
    processFixed(*e2, c, 256);
    double pre = 0.0;
    for (std::size_t i = 0; i < 2400; ++i) pre = std::max(pre, static_cast<double>(std::fabs(c[0][i])));
    CHECK(pre == 0.0, "wetOnly 的前 50 ms 應為 0，實際峰值 %g", pre);
}

TEST_CASE("殘響｜左右去相關；寬度 0 時左右相同") {
    EffectSpec s;
    s.type = EffectType::Reverb;
    s.reverb = flat(1.6f);
    Buffer b = impulse(s, 48000.0, 2.0);
    double sl = 0, sr = 0, slr = 0;
    for (std::size_t i = 2400; i < b[0].size(); ++i) { sl += b[0][i] * b[0][i]; sr += b[1][i] * b[1][i]; slr += b[0][i] * b[1][i]; }
    const double corr = slr / std::sqrt(sl * sr);
    METRIC("殘響 左右聲道脈衝響應相關係數 %.3f（寬度 1）", corr);
    CHECK(std::fabs(corr) < 0.3, "相關係數 %.3f", corr);
    s.reverb.width = 0.0f;
    Buffer m = impulse(s, 48000.0, 1.0);
    CHECK(bitwiseEqual(m[0], m[1]), "寬度 0 時左右應相同");
}

TEST_CASE("殘響｜最長衰減＋滿刻度雜訊 30 秒，不發散") {
    EffectSpec s;
    s.type = EffectType::Reverb;
    s.reverb = flat(10.0f);
    auto e = make(s, 48000.0, 512, 2);
    Buffer b = makeBuffer(2, whiteNoise(48000.0, 1.0, 30.0, 8));
    processFixed(*e, b, 512);
    const double pk = std::max(peakDb(b[0]), peakDb(b[1]));
    const double tailRms = rmsDb(b[0], b[0].size() - 48000, b[0].size());
    METRIC("殘響 T60=10 s、滿刻度白雜訊 30 s：輸出峰值 %.2f dBFS、最後 1 s RMS %.2f dBFS", pk, tailRms);
    CHECK(pk < 12.0, "峰值 %.2f dBFS", pk);
}
