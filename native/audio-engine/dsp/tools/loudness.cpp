// SPDX-License-Identifier: MPL-2.0
#include "loudness.h"

#include <algorithm>
#include <cmath>

namespace es { namespace dsp { namespace tools {

namespace {
constexpr double kPi = 3.14159265358979323846;

struct Biquad {
    double b0, b1, b2, a1, a2;
    double z1 = 0, z2 = 0;
    double tick(double x) {
        const double y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
};

void kWeighting(double fs, Biquad& shelf, Biquad& hp) {
    {
        const double f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
        const double K = std::tan(kPi * f0 / fs);
        const double Vh = std::pow(10.0, G / 20.0);
        const double Vb = std::pow(Vh, 0.4996667741545416);
        const double a0 = 1.0 + K / Q + K * K;
        shelf = Biquad{(Vh + Vb * K / Q + K * K) / a0, 2.0 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0,
                       2.0 * (K * K - 1.0) / a0, (1.0 - K / Q + K * K) / a0};
    }
    {
        const double f0 = 38.13547087602444, Q = 0.5003270373238773;
        const double K = std::tan(kPi * f0 / fs);
        const double a0 = 1.0 + K / Q + K * K;
        hp = Biquad{1.0, -2.0, 1.0, 2.0 * (K * K - 1.0) / a0, (1.0 - K / Q + K * K) / a0};
    }
}

double powerToLufs(double p) { return p > 0.0 ? -0.691 + 10.0 * std::log10(p) : -150.0; }
}  // namespace

double truePeakLinear(const std::vector<float>& x, std::size_t begin, std::size_t end) {
    end = std::min(end, x.size());
    constexpr int kOver = 8, kHalf = 32;
    double peak = 0.0;
    for (std::size_t i = begin; i < end; ++i) peak = std::max(peak, static_cast<double>(std::fabs(x[i])));
    static double coef[kOver][2 * kHalf];
    static bool init = false;
    if (!init) {
        for (int p = 1; p < kOver; ++p) {
            const double d = static_cast<double>(p) / kOver;
            double sum = 0.0;
            for (int j = 0; j < 2 * kHalf; ++j) {
                const int k = j - (kHalf - 1);
                const double tau = d - k;
                const double s = std::sin(kPi * tau) / (kPi * tau);
                const double T = kHalf + 0.5;
                const double w = 0.5 * (1.0 + std::cos(kPi * tau / T));
                coef[p][j] = s * w;
                sum += s * w;
            }
            for (int j = 0; j < 2 * kHalf; ++j) coef[p][j] /= sum;
        }
        init = true;
    }
    const long n = static_cast<long>(x.size());
    for (long t = static_cast<long>(begin); t + 1 < static_cast<long>(end); ++t) {
        for (int p = 1; p < kOver; ++p) {
            double acc = 0.0;
            for (int j = 0; j < 2 * kHalf; ++j) {
                const long idx = t + j - (kHalf - 1);
                if (idx >= 0 && idx < n) acc += coef[p][j] * x[static_cast<std::size_t>(idx)];
            }
            peak = std::max(peak, std::fabs(acc));
        }
    }
    return peak;
}

LoudnessReport measure(const AudioBuffer& buf) {
    LoudnessReport r;
    const std::size_t n = buf.frames();
    const double fs = buf.sampleRate;
    r.durationSec = n / fs;
    if (n == 0) return r;
    const int nch = buf.numChannels();
    // K 加權後的平方，按 100 ms 切片累積
    const std::size_t hop = static_cast<std::size_t>(std::lround(fs * 0.1));
    const std::size_t slices = n / hop;
    std::vector<double> slicePower(slices, 0.0);
    double peak = 0.0, sq = 0.0, tp = 0.0;
    for (int c = 0; c < nch; ++c) {
        Biquad s, h;
        kWeighting(fs, s, h);
        const auto& x = buf.channels[static_cast<std::size_t>(c)];
        for (std::size_t i = 0; i < n; ++i) {
            const double v = x[i];
            peak = std::max(peak, std::fabs(v));
            sq += v * v;
            const double y = h.tick(s.tick(v));
            const std::size_t k = i / hop;
            if (k < slices) slicePower[k] += y * y;  // 聲道權重 L/R/C = 1
        }
        tp = std::max(tp, truePeakLinear(x));
    }
    for (auto& p : slicePower) p /= static_cast<double>(hop);
    // 400 ms 區塊（4 片）
    std::vector<double> blocks;
    for (std::size_t k = 0; k + 4 <= slices; ++k) blocks.push_back((slicePower[k] + slicePower[k + 1] + slicePower[k + 2] + slicePower[k + 3]) / 4.0);
    auto gatedMean = [](const std::vector<double>& bl, double relGateLu, double& outMeanPower) {
        double sum = 0.0;
        std::size_t cnt = 0;
        for (double p : bl)
            if (powerToLufs(p) > -70.0) { sum += p; ++cnt; }
        if (!cnt) { outMeanPower = 0.0; return std::vector<double>{}; }
        const double rel = powerToLufs(sum / cnt) + relGateLu;
        std::vector<double> kept;
        for (double p : bl)
            if (powerToLufs(p) > -70.0 && powerToLufs(p) > rel) kept.push_back(p);
        double s2 = 0.0;
        for (double p : kept) s2 += p;
        outMeanPower = kept.empty() ? 0.0 : s2 / kept.size();
        return kept;
    };
    double meanP = 0.0;
    gatedMean(blocks, -10.0, meanP);
    r.integratedLufs = powerToLufs(meanP);
    // LRA：3 s 視窗（30 片）
    std::vector<double> st;
    for (std::size_t k = 0; k + 30 <= slices; ++k) {
        double s = 0.0;
        for (int j = 0; j < 30; ++j) s += slicePower[k + j];
        st.push_back(s / 30.0);
    }
    double dummy = 0.0;
    std::vector<double> kept = gatedMean(st, -20.0, dummy);
    if (kept.size() >= 2) {
        std::vector<double> l;
        for (double p : kept) l.push_back(powerToLufs(p));
        std::sort(l.begin(), l.end());
        auto pct = [&](double q) {
            const double pos = q * (l.size() - 1);
            const std::size_t lo = static_cast<std::size_t>(std::floor(pos));
            const std::size_t hi = std::min(l.size() - 1, lo + 1);
            return l[lo] + (l[hi] - l[lo]) * (pos - lo);
        };
        r.loudnessRangeLu = pct(0.95) - pct(0.10);
    }
    r.samplePeakDb = peak > 0 ? 20.0 * std::log10(peak) : -150.0;
    r.truePeakDb = tp > 0 ? 20.0 * std::log10(tp) : -150.0;
    const double rms = std::sqrt(sq / (static_cast<double>(n) * nch));
    r.rmsDb = rms > 0 ? 20.0 * std::log10(rms) : -150.0;
    r.crestDb = r.samplePeakDb - r.rmsDb;
    r.plrDb = r.truePeakDb - r.integratedLufs;
    return r;
}

}}}  // namespace es::dsp::tools
