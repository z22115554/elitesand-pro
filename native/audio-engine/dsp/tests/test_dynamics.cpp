// SPDX-License-Identifier: MPL-2.0
// 壓縮器、噪音門、齒音抑制：靜態曲線對照理論值、起音／釋放／保持時間量測、唱歌字尾保留。
#include "dynamics.h"
#include "test_util.h"

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {

std::vector<float> dcSteps(double fs, std::initializer_list<std::pair<double, double>> segs) {
    std::vector<float> x;
    for (const auto& s : segs) {
        const std::size_t n = static_cast<std::size_t>(s.second * fs);
        x.insert(x.end(), n, static_cast<float>(std::pow(10.0, s.first / 20.0)));
    }
    return x;
}

// 增益（dB）軌跡：out/in
std::vector<double> gainTrack(const std::vector<float>& in, const std::vector<float>& out) {
    std::vector<double> g(in.size());
    for (std::size_t i = 0; i < in.size(); ++i) g[i] = 20.0 * std::log10(std::max(1e-30, std::fabs(static_cast<double>(out[i])) / std::max(1e-30, std::fabs(static_cast<double>(in[i])))));
    return g;
}

std::size_t firstIndex(const std::vector<double>& v, std::size_t from, const std::function<bool(double)>& pred) {
    for (std::size_t i = from; i < v.size(); ++i)
        if (pred(v[i])) return i;
    return v.size();
}

std::vector<float> run(EffectSpec s, double fs, const std::vector<float>& x, int nch = 1) {
    auto e = make(s, fs, 256, nch);
    Buffer b = makeBuffer(nch, x);
    for (int c = 1; c < nch; ++c) b[c] = x;
    processFixed(*e, b, 256);
    return b[0];
}

std::vector<float> filt(const std::vector<float>& x, double fs, SvfType t, double f) {
    SvfCoeffs a = makeSvf(t, fs, f, 0.5412, 0.0), b = makeSvf(t, fs, f, 1.3066, 0.0);
    SvfState sa, sb;
    std::vector<float> y(x.size());
    for (std::size_t i = 0; i < x.size(); ++i) y[i] = static_cast<float>(svfTick(b, sb, svfTick(a, sa, x[i])));
    return y;
}

double segRms(const std::vector<float>& x, double fs, double period, double a, double b, double skipSec) {
    double s = 0.0;
    std::size_t n = 0;
    for (std::size_t i = static_cast<std::size_t>(skipSec * fs); i < x.size(); ++i) {
        const double t = std::fmod(i / fs, period);
        if (t >= a && t < b) { s += static_cast<double>(x[i]) * x[i]; ++n; }
    }
    return n ? 10.0 * std::log10(s / n) : -150.0;
}

}  // namespace

TEST_CASE("壓縮器｜靜態曲線對照 Giannoulis 軟膝公式（直流量測）") {
    struct C { float thr, ratio, knee, makeup; };
    const C cases[] = {{-20, 4, 0, 0}, {-30, 2, 10, 3}, {-10, 20, 6, 0}, {-24, 3, 6, 5}, {-40, 1.5f, 24, -2}};
    double worst = 0.0;
    for (double fs : kRates)
        for (const C& c : cases)
            for (double L = -60.0; L <= 0.0; L += 1.0) {
                EffectSpec s;
                s.type = EffectType::Compressor;
                s.compressor = {true, c.thr, c.ratio, c.knee, 5.0f, 50.0f, c.makeup};
                std::vector<float> x = dcSteps(fs, {{L, 1.0}});
                std::vector<float> y = run(s, fs, x);
                const double meas = 20.0 * std::log10(y.back()) - L;
                const double theo = c.makeup - compressorGainReductionDb(L, c.thr, c.ratio, c.knee);
                // 對照：直接用公式（不呼叫程式庫）再算一次
                double over = L - c.thr, gr;
                if (2 * over < -c.knee || (c.knee == 0 && over <= 0)) gr = 0;
                else if (c.knee > 0 && 2 * std::fabs(over) <= c.knee) gr = (1 - 1.0 / c.ratio) * std::pow(over + c.knee / 2, 2) / (2 * c.knee);
                else gr = (1 - 1.0 / c.ratio) * over;
                const double theo2 = c.makeup - gr;
                worst = std::max(worst, std::fabs(meas - theo2));
                CHECK(std::fabs(meas - theo2) < 0.01 && std::fabs(theo - theo2) < 1e-9, "fs=%.0f thr=%.0f R=%.1f W=%.0f L=%.0f 量測 %.4f 理論 %.4f",
                      fs, c.thr, c.ratio, c.knee, L, meas, theo2);
            }
    METRIC("壓縮器 靜態曲線最大誤差 %.5f dB（5 組參數 × 61 個電平 × 3 種取樣率）", worst);
}

TEST_CASE("壓縮器｜起音與釋放時間（時間常數）量測") {
    for (double fs : kRates)
        for (auto ar : {std::pair<float, float>{1.0f, 50.0f}, {10.0f, 200.0f}, {50.0f, 1000.0f}}) {
            EffectSpec s;
            s.type = EffectType::Compressor;
            s.compressor = {true, -30.0f, 10.0f, 0.0f, ar.first, ar.second, 0.0f};
            std::vector<float> x = dcSteps(fs, {{-40.0, 0.5}, {-6.0, 1.0}, {-40.0, 6.0}});
            std::vector<float> y = run(s, fs, x);
            std::vector<double> g = gainTrack(x, y);
            const double grFinal = 0.9 * 24.0;
            const std::size_t t0 = static_cast<std::size_t>(0.5 * fs), t1 = static_cast<std::size_t>(1.5 * fs);
            const std::size_t ia = firstIndex(g, t0, [&](double v) { return -v >= 0.6321205588 * grFinal; });
            const std::size_t ir = firstIndex(g, t1, [&](double v) { return -v <= (1.0 - 0.6321205588) * grFinal; });
            const double attMs = (ia - t0) * 1000.0 / fs, relMs = (ir - t1) * 1000.0 / fs;
            const double tol = 1000.0 / fs * 1.5;
            CHECK(std::fabs(attMs - ar.first) <= tol + 0.005 * ar.first, "fs=%.0f 起音量測 %.3f ms 設定 %.1f", fs, attMs, ar.first);
            CHECK(std::fabs(relMs - ar.second) <= tol + 0.005 * ar.second, "fs=%.0f 釋放量測 %.3f ms 設定 %.1f", fs, relMs, ar.second);
            if (fs == 48000.0) METRIC("壓縮器 設定 起音 %.0f／釋放 %.0f ms → 量測 %.3f／%.3f ms", ar.first, ar.second, attMs, relMs);
        }
}

TEST_CASE("壓縮器｜增益衰減量回報給音量表") {
    EffectSpec s;
    s.type = EffectType::Compressor;
    s.compressor = {true, -20.0f, 4.0f, 0.0f, 1.0f, 100.0f, 0.0f};
    auto e = make(s, 48000.0, 256, 1);
    std::vector<float> x = dcSteps(48000.0, {{-8.0, 1.0}});
    float* p[1] = {x.data()};
    for (std::size_t off = 0; off < x.size(); off += 256) { float* q[1] = {p[0] + off}; e->process(q, 1, static_cast<int>(std::min<std::size_t>(256, x.size() - off))); }
    const float meter = e->meter().gainReductionDb;
    const float live = static_cast<Compressor&>(*e).currentGainReductionDb();
    CHECK(std::fabs(meter - 9.0f) < 0.01f && std::fabs(live - 9.0f) < 0.01f, "音量表 %.4f／%.4f，理論 9 dB", meter, live);
    METRIC("壓縮器 音量表回報 %.4f dB（理論 9.0000）", meter);
}

TEST_CASE("噪音門｜關閉時的擴展曲線、打開、遲滯") {
    for (double fs : kRates) {
        GateParams p;
        p.enabled = true;
        p.thresholdDb = -40.0f;
        p.hysteresisDb = 6.0f;
        p.ratio = 3.0f;
        p.rangeDb = -30.0f;
        p.holdMs = 10.0f;
        EffectSpec s;
        s.type = EffectType::Gate;
        s.gate = p;
        for (double L : {-45.0, -50.0, -60.0, -80.0, -30.0, -10.0}) {
            std::vector<float> y = run(s, fs, dcSteps(fs, {{L, 1.5}}));
            const double meas = 20.0 * std::log10(y.back()) - L;
            const double theo = L >= -40.0 ? 0.0 : std::max(-30.0, (L + 40.0) * 2.0);
            CHECK(std::fabs(meas - theo) < 0.01, "fs=%.0f L=%.0f 量測 %.4f 理論 %.4f", fs, L, meas, theo);
        }
        // 遲滯：先打開（-30），再降到 -43（介於關門 -46 與開門 -40 之間）→ 維持打開
        std::vector<float> x = dcSteps(fs, {{-30.0, 0.5}, {-43.0, 2.0}});
        std::vector<float> y = run(s, fs, x);
        CHECK(std::fabs(20.0 * std::log10(y.back() / x.back())) < 0.001, "fs=%.0f 遲滯區內應保持打開", fs);
        // 從關閉開始，-43 不足以打開
        x = dcSteps(fs, {{-43.0, 1.5}});
        y = run(s, fs, x);
        CHECK(std::fabs(20.0 * std::log10(y.back() / x.back()) - (-6.0)) < 0.01, "fs=%.0f 遲滯區內應保持關閉（-6 dB）", fs);
    }
}

TEST_CASE("噪音門｜起音、保持、釋放時間量測") {
    for (double fs : kRates)
        for (float hold : {0.0f, 50.0f, 300.0f}) {
            EffectSpec s;
            s.type = EffectType::Gate;
            s.gate = {true, -40.0f, 6.0f, -40.0f, 50.0f, 2.0f, hold, 200.0f};
            std::vector<float> x = dcSteps(fs, {{-80.0, 0.5}, {-20.0, 1.0}, {-80.0, 2.5}});
            std::vector<float> y = run(s, fs, x);
            std::vector<double> g = gainTrack(x, y);
            const std::size_t t0 = static_cast<std::size_t>(0.5 * fs), t1 = static_cast<std::size_t>(1.5 * fs);
            // 起音：-40 dB → 0 dB，63.2% 處 = -14.72 dB
            const std::size_t ia = firstIndex(g, t0, [](double v) { return v >= -40.0 * (1 - 0.6321205588); });
            const double attMs = (ia - t0) * 1000.0 / fs;
            // 偵測器（均方值、10 ms 時間常數）從 -20 往 -80 衰減、跌破關門門檻 -46 的時間
            const double hi = std::pow(10.0, -20.0 / 10.0), lo = std::pow(10.0, -80.0 / 10.0), th = std::pow(10.0, -46.0 / 10.0);
            const double detMs = 10.0 * std::log((hi - lo) / (th - lo));
            const std::size_t ic = firstIndex(g, t1, [](double v) { return v < -0.1; });
            const double closeMs = (ic - t1) * 1000.0 / fs;
            const double expectClose = detMs + hold + 200.0 * (-std::log(1.0 - 0.1 / 40.0));
            // 釋放：從開始關門到 -40 × 0.632
            const std::size_t closeStart = t1 + static_cast<std::size_t>((detMs + hold) * fs / 1000.0);
            const std::size_t ir = firstIndex(g, t1, [](double v) { return v <= -40.0 * 0.6321205588; });
            const double relMs = (ir - closeStart) * 1000.0 / fs;
            const double tol = 1000.0 / fs * 2.0;
            // 偵測器從 -80 升到開門門檻 -40 的時間（均方值、10 ms）
            const double to = std::pow(10.0, -40.0 / 10.0);
            const double openMs = -10.0 * std::log(1.0 - (to - lo) / (hi - lo));
            CHECK(std::fabs(attMs - (2.0 + openMs)) <= tol + 0.01, "fs=%.0f 起音 %.3f ms（設定 2 + 偵測 %.3f）", fs, attMs, openMs);
            CHECK(std::fabs(closeMs - expectClose) <= tol + 0.05, "fs=%.0f hold=%.0f 開始關門 %.3f ms（預期 %.3f）", fs, hold, closeMs, expectClose);
            CHECK(std::fabs(relMs - 200.0) <= tol + 1.0, "fs=%.0f 釋放 %.3f ms（設定 200）", fs, relMs);
            if (fs == 48000.0)
                METRIC("噪音門 hold=%.0f ms：起音 %.3f ms（設定 2 + 偵測器上升 0.10）；訊號消失到開始關門 %.2f ms（預期 偵測器 %.2f + 保持 %.0f）；釋放 %.2f ms（設定 200）",
                       hold, attMs, closeMs, detMs, hold, relMs);
        }
}

TEST_CASE("噪音門｜唱歌預設不切掉尾音；硬門會切掉（對照組）") {
    const double fs = 48000.0;
    // 1 s 的 300 Hz 長音（-20 dBFS 峰值），之後以 150 ms 時間常數自然衰減；底噪 RMS -75 dBFS
    std::vector<float> clean(static_cast<std::size_t>(3.0 * fs));
    for (std::size_t i = 0; i < clean.size(); ++i) {
        const double t = i / fs;
        const double env = t < 0.2 ? t / 0.2 : (t < 1.2 ? 1.0 : std::exp(-(t - 1.2) / 0.15));
        clean[i] = static_cast<float>(0.1 * env * std::sin(2 * kPi * 300.0 * t));
    }
    std::vector<float> x = clean;
    addInto(x, roomNoise(fs, -75.0, 3.0, 5));
    // 尾音區間：音符結束到乾淨包絡掉到 -50 dBFS（ln(31.6) × 150 ms ≈ 518 ms），以 10 ms 視窗看最差的衰減
    const std::size_t a = static_cast<std::size_t>(1.2 * fs), b = static_cast<std::size_t>((1.2 + 0.518) * fs);
    auto worstWindowDb = [&](const std::vector<float>& y) {
        double worst = 0.0;
        const std::size_t w = static_cast<std::size_t>(0.01 * fs);
        for (std::size_t i = a; i + w <= b; i += w) worst = std::min(worst, rmsDb(y, i, i + w) - rmsDb(x, i, i + w));
        return worst;
    };
    EffectSpec sing;
    sing.type = EffectType::Gate;
    sing.gate = {true, -55.0f, 8.0f, -12.0f, 2.0f, 2.0f, 300.0f, 400.0f};  // 與「唱歌」預設組相同
    std::vector<float> ys = run(sing, fs, x);
    EffectSpec hard;
    hard.type = EffectType::Gate;
    hard.gate = {true, -30.0f, 0.0f, -80.0f, 50.0f, 0.5f, 0.0f, 10.0f};
    std::vector<float> yh = run(hard, fs, x);
    const double s1 = worstWindowDb(ys), h1 = worstWindowDb(yh);
    // 尾音結束很久之後只剩底噪的區段
    const std::size_t na = static_cast<std::size_t>(2.6 * fs), nb = x.size();
    const double noiseSing = rmsDb(ys, na, nb) - rmsDb(x, na, nb);
    METRIC("噪音門 尾音（-20 → -50 dBFS）中最差的 10 ms 視窗：唱歌設定 %.3f dB；硬門對照 %.2f dB；尾音後純底噪被壓 %.2f dB（ratio 2 擴展、最多 -12）", s1, h1, noiseSing);
    CHECK(s1 > -0.5, "唱歌設定切到尾音 %.3f dB", s1);
    CHECK(h1 < -10.0, "對照組應該切到尾音（證明這個測試有鑑別力）%.3f dB", h1);
    // ratio 2 的擴展器：衰減量 = 偵測電平低於門檻的 dB 數，最多 12 dB；底噪的 RMS 約 -75 dBFS，所以這裡約壓 9 dB
    CHECK(noiseSing < -3.0 && noiseSing > -12.5, "底噪衰減 %.2f dB", noiseSing);
}

TEST_CASE("齒音抑制｜只壓齒音的高頻，元音與低頻不變") {
    for (double fs : kRates) {
        std::vector<float> x = sibilanceTest(fs, 4.0, -20.0, -26.0, 3);
        EffectSpec s;
        s.type = EffectType::DeEsser;
        s.deEsser = {true, 6000.0f, -35.0f, 4.0f, 10.0f, 0.5f, 60.0f};
        std::vector<float> y = run(s, fs, x, 2);
        // 元音區段（每 0.5 s 週期的 0.05–0.2 s）
        const double vowel = segRms(y, fs, 0.5, 0.05, 0.2, 0.5) - segRms(x, fs, 0.5, 0.05, 0.2, 0.5);
        // 齒音區段的高頻（> 4.5 kHz）與低頻（< 3 kHz）
        const auto xh = filt(x, fs, SvfType::HighPass, 4500.0), yh = filt(y, fs, SvfType::HighPass, 4500.0);
        const auto xl = filt(x, fs, SvfType::LowPass, 3000.0), yl = filt(y, fs, SvfType::LowPass, 3000.0);
        const double hf = segRms(yh, fs, 0.5, 0.27, 0.36, 0.5) - segRms(xh, fs, 0.5, 0.27, 0.36, 0.5);
        const double lf = segRms(yl, fs, 0.5, 0.27, 0.36, 0.5) - segRms(xl, fs, 0.5, 0.27, 0.36, 0.5);
        if (fs == 48000.0) METRIC("齒音抑制 齒音高頻 %.2f dB；齒音期間低頻 %.3f dB；元音 %.3f dB", hf, lf, vowel);
        CHECK(hf < -4.0, "fs=%.0f 高頻只降了 %.2f dB", fs, hf);
        CHECK(std::fabs(lf) < 0.3, "fs=%.0f 低頻變了 %.3f dB", fs, lf);
        CHECK(std::fabs(vowel) < 0.1, "fs=%.0f 元音變了 %.3f dB", fs, vowel);
        // 門檻 0 dB：幾乎不動作，輸出 ≈ 輸入（分頻重組誤差在浮點等級）
        s.deEsser.thresholdDb = 0.0f;
        std::vector<float> z = run(s, fs, x, 2);
        double md = 0.0;
        for (std::size_t i = 0; i < x.size(); ++i) md = std::max(md, std::fabs(static_cast<double>(z[i]) - x[i]));
        CHECK(md < 1e-6, "fs=%.0f 不動作時最大差 %g", fs, md);
    }
}
