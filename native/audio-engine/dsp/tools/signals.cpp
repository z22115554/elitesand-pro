// SPDX-License-Identifier: MPL-2.0
#include "signals.h"

#include "svf.h"

#include <algorithm>
#include <cmath>

namespace es { namespace dsp { namespace tools {

namespace {
constexpr double kTwoPi = 2.0 * kPi;
std::size_t count(double fs, double sec) { return static_cast<std::size_t>(std::max(0.0, fs * sec)); }

// 共振峰：帶通 SVF（峰值增益 1）
struct Formant {
    SvfState st;
    double tick(double fs, double f, double bw, double x) {
        const double q = f / bw;
        SvfCoeffs c = makeSvf(SvfType::BandPass, fs, f, q, 0.0);
        return svfTick(c, st, x) * c.k;  // BandPass 峰值為 1/k，乘回 k
    }
};

void normalizePeak(std::vector<float>& x, double peakDbTarget) {
    double pk = 0.0;
    for (float v : x) pk = std::max(pk, static_cast<double>(std::fabs(v)));
    if (pk <= 0.0) return;
    const double g = std::pow(10.0, peakDbTarget / 20.0) / pk;
    for (auto& v : x) v = static_cast<float>(v * g);
}

double smoothstep(double a, double b, double t) {
    const double x = std::clamp((t - a) / (b - a), 0.0, 1.0);
    return x * x * (3.0 - 2.0 * x);
}
}  // namespace

double Rng::gauss() {
    const double u1 = std::max(1e-300, uniform()), u2 = uniform();
    return std::sqrt(-2.0 * std::log(u1)) * std::cos(kTwoPi * u2);
}

std::vector<float> sine(double fs, double freq, double amp, double seconds, double phase) {
    std::vector<float> x(count(fs, seconds));
    for (std::size_t i = 0; i < x.size(); ++i) x[i] = static_cast<float>(amp * std::sin(kTwoPi * freq * i / fs + phase));
    return x;
}

std::vector<float> logSweep(double fs, double f0, double f1, double amp, double seconds) {
    std::vector<float> x(count(fs, seconds));
    const double T = seconds, L = T / std::log(f1 / f0);
    for (std::size_t i = 0; i < x.size(); ++i) {
        const double t = i / fs;
        x[i] = static_cast<float>(amp * std::sin(kTwoPi * f0 * L * (std::exp(t / L) - 1.0)));
    }
    return x;
}

std::vector<float> whiteNoise(double fs, double amp, double seconds, std::uint64_t seed) {
    Rng r(seed);
    std::vector<float> x(count(fs, seconds));
    for (auto& v : x) v = static_cast<float>(amp * r.bipolar());
    return x;
}

std::vector<float> roomNoise(double fs, double rmsDbTarget, double seconds, std::uint64_t seed) {
    Rng r(seed);
    std::vector<float> x(count(fs, seconds));
    OnePoleState a, b;
    const OnePoleCoeffs ca = makeOnePole(fs, 400.0), cb = makeOnePole(fs, 3000.0);
    for (std::size_t i = 0; i < x.size(); ++i) {
        const double w = r.gauss();
        const double v = 0.7 * onePoleLow(ca, a, w) + 0.25 * onePoleLow(cb, b, w) + 0.03 * w +
                         0.05 * std::sin(kTwoPi * 60.0 * i / fs) + 0.02 * std::sin(kTwoPi * 180.0 * i / fs);
        x[i] = static_cast<float>(v);
    }
    const double cur = rmsDb(x);
    const double g = std::pow(10.0, (rmsDbTarget - cur) / 20.0);
    for (auto& v : x) v = static_cast<float>(v * g);
    return x;
}

std::vector<float> synthSpeech(double fs, double seconds, std::uint64_t seed) {
    Rng r(seed);
    std::vector<float> x(count(fs, seconds));
    Formant f1, f2, f3, fr;
    SvfState hpS;
    const SvfCoeffs hp = makeSvf(SvfType::HighPass, fs, 4500.0, 0.7, 0.0);
    // 音節表（F1, F2, F3）
    const double vowels[5][3] = {{730, 1090, 2440}, {270, 2290, 3010}, {530, 1840, 2480}, {300, 870, 2240}, {570, 840, 2410}};
    double phase = 0.0;
    double syllableT = 0.0, syllableLen = 0.22;
    int vowel = 0, prevVowel = 0;
    bool fricative = false, pause = false;
    double f0Base = 130.0 + 30.0 * r.uniform();
    for (std::size_t i = 0; i < x.size(); ++i) {
        const double dt = 1.0 / fs;
        syllableT += dt;
        if (syllableT >= syllableLen) {
            syllableT = 0.0;
            prevVowel = vowel;
            vowel = static_cast<int>(r.uniform() * 5) % 5;
            const double u = r.uniform();
            pause = u < 0.12;
            fricative = !pause && u < 0.30;
            syllableLen = pause ? 0.25 + 0.35 * r.uniform() : 0.16 + 0.12 * r.uniform();
            if (pause) f0Base = 120.0 + 50.0 * r.uniform();
        }
        const double prog = syllableT / syllableLen;
        // 音高：句調緩降＋小幅抖動
        const double f0 = f0Base * (1.0 + 0.08 * std::sin(kTwoPi * 0.7 * i / fs)) * (1.0 - 0.1 * prog);
        phase += f0 / fs;
        double src = 0.0;
        if (phase >= 1.0) { phase -= 1.0; src = 1.0; }  // 脈衝
        src += 0.02 * r.gauss();                         // 氣聲
        double env = pause ? 0.0 : smoothstep(0.0, 0.15, prog) * (1.0 - smoothstep(0.7, 1.0, prog));
        const double k = smoothstep(0.0, 0.3, prog);
        double F[3];
        for (int j = 0; j < 3; ++j) F[j] = vowels[prevVowel][j] + (vowels[vowel][j] - vowels[prevVowel][j]) * k;
        double v = 1.0 * f1.tick(fs, F[0], 90, src) + 0.6 * f2.tick(fs, F[1], 110, src) + 0.3 * f3.tick(fs, F[2], 170, src);
        v *= env;
        double fric = 0.0;
        if (fricative && prog < 0.35) {
            const double fe = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.25, 0.35, prog));
            fric = fe * fr.tick(fs, 6500.0, 3000.0, svfTick(hp, hpS, r.gauss())) * 0.5;
            v *= 0.3;
        }
        x[i] = static_cast<float>(v + fric);
    }
    normalizePeak(x, -6.0);
    return x;
}

std::vector<float> synthSinging(double fs, double seconds, std::uint64_t seed) {
    Rng r(seed);
    std::vector<float> x(count(fs, seconds));
    Formant f1, f2, f3, f4;
    // 旋律（半音，相對 A3=220 Hz）與時值（秒）；0x7F = 換氣
    const int notes[] = {3, 5, 7, 8, 7, 5, 3, 0x7F, 7, 8, 10, 12, 10, 8, 7, 0x7F, 3, 7, 5, 3, 0x7F, 12, 10, 8, 7, 5, 3};
    const double durs[] = {0.6, 0.6, 1.2, 0.6, 0.6, 0.6, 1.6, 0.4, 0.6, 0.6, 1.2, 1.8, 0.6, 0.6, 1.6, 0.4, 0.8, 0.8, 0.8, 2.0, 0.5, 1.0, 0.6, 0.6, 0.6, 0.6, 2.4};
    const int nNotes = sizeof(notes) / sizeof(notes[0]);
    double phase = 0.0, vibPhase = 0.0;
    double curSemi = 3.0;
    int idx = 0;
    double noteT = 0.0;
    double amp = 0.0;
    for (std::size_t i = 0; i < x.size(); ++i) {
        const double dt = 1.0 / fs;
        noteT += dt;
        if (noteT >= durs[idx % nNotes]) {
            noteT = 0.0;
            ++idx;
        }
        const int note = notes[idx % nNotes];
        const bool breath = note == 0x7F;
        if (!breath) curSemi += (note - curSemi) * (1.0 - std::exp(-dt / 0.03));  // 滑音約 30 ms
        // 顫音在音符開始 0.3 s 後才漸入
        const double vibDepth = 0.35 * smoothstep(0.25, 0.6, noteT) / 12.0;  // 35 cents
        vibPhase += 5.5 * dt;
        const double f0 = 220.0 * std::pow(2.0, curSemi / 12.0 + vibDepth * std::sin(kTwoPi * vibPhase));
        phase += f0 * dt;
        // 鋸齒波（以多項式修正減少混疊）當聲源
        double t = phase - std::floor(phase);
        double saw = 2.0 * t - 1.0;
        const double dtp = f0 * dt;
        if (t < dtp) { const double u = t / dtp; saw -= u + u - u * u - 1.0; }
        else if (t > 1.0 - dtp) { const double u = (t - 1.0) / dtp; saw -= u * u + u + u + 1.0; }
        const double target = breath ? 0.0 : 1.0;
        amp += (target - amp) * (1.0 - std::exp(-dt / (breath ? 0.08 : 0.04)));
        const double src = -saw * amp + 0.015 * r.gauss() * (breath ? 2.0 : 0.3);
        const double v = 1.0 * f1.tick(fs, 700, 80, src) + 0.55 * f2.tick(fs, 1150, 90, src) +
                         0.35 * f3.tick(fs, 2700, 120, src) + 0.25 * f4.tick(fs, 3300, 150, src);
        x[i] = static_cast<float>(v);
    }
    normalizePeak(x, -6.0);
    return x;
}

std::vector<float> sibilanceTest(double fs, double seconds, double vowelDb, double sibilantDb, std::uint64_t seed) {
    Rng r(seed);
    std::vector<float> x(count(fs, seconds));
    SvfState a, b;
    const SvfCoeffs hp = makeSvf(SvfType::HighPass, fs, 5000.0, 0.7, 0.0);
    const SvfCoeffs lp = makeSvf(SvfType::LowPass, fs, 9000.0, 0.7, 0.0);
    std::vector<float> vowel(x.size()), sib(x.size());
    for (std::size_t i = 0; i < x.size(); ++i) {
        double v = 0.0;
        for (int h = 1; h <= 8; ++h) v += std::sin(kTwoPi * 200.0 * h * i / fs) / h;
        vowel[i] = static_cast<float>(v);
        const double t = std::fmod(i / fs, 0.5);
        const double gate = (t > 0.25 && t < 0.37) ? 1.0 : 0.0;
        sib[i] = static_cast<float>(gate * svfTick(lp, b, svfTick(hp, a, r.gauss())));
    }
    // 各自依「出現期間」的 RMS 校正
    const double vr = rmsDb(vowel);
    double s2 = 0.0;
    std::size_t cnt = 0;
    for (float v : sib) if (v != 0.0f) { s2 += v * v; ++cnt; }
    const double sr = cnt ? 10.0 * std::log10(s2 / cnt) : -150.0;
    const double gv = std::pow(10.0, (vowelDb - vr) / 20.0), gs = std::pow(10.0, (sibilantDb - sr) / 20.0);
    for (std::size_t i = 0; i < x.size(); ++i) x[i] = static_cast<float>(vowel[i] * gv + sib[i] * gs);
    return x;
}

void addInto(std::vector<float>& dst, const std::vector<float>& src, double gain) {
    const std::size_t n = std::min(dst.size(), src.size());
    for (std::size_t i = 0; i < n; ++i) dst[i] = static_cast<float>(dst[i] + gain * src[i]);
}

double rmsDb(const std::vector<float>& x, std::size_t begin, std::size_t end) {
    end = std::min(end, x.size());
    if (begin >= end) return -150.0;
    double s = 0.0;
    for (std::size_t i = begin; i < end; ++i) s += static_cast<double>(x[i]) * x[i];
    s /= static_cast<double>(end - begin);
    return s > 0 ? 10.0 * std::log10(s) : -150.0;
}

double peakDb(const std::vector<float>& x, std::size_t begin, std::size_t end) {
    end = std::min(end, x.size());
    double p = 0.0;
    for (std::size_t i = begin; i < end; ++i) p = std::max(p, static_cast<double>(std::fabs(x[i])));
    return p > 0 ? 20.0 * std::log10(p) : -150.0;
}

}}}  // namespace es::dsp::tools
