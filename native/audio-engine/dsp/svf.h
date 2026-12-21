// SPDX-License-Identifier: MPL-2.0
// 梯形積分（TPT）狀態變數濾波器與一階濾波器。
//
// 出處（公開文獻）：
//   - Vadim Zavalishin, "The Art of VA Filter Design"（Native Instruments 公開電子書），第 3、4 章 TPT 一階與 SVF。
//   - Andrew Simper, "Linear Trapezoidal Integrated SVF"（Cytomic 公開技術筆記）的 m0/m1/m2 混合係數寫法。
//   - 鐘形／擱架的類比原型與 Robert Bristow-Johnson "Audio EQ Cookbook"（W3C Audio WG 公開筆記）相同，
//     雙線性轉換並在中心頻率預扭曲，因此數位響應 = 類比原型在 s = j·tan(πf/fs)/tan(πf0/fs) 的值。
// SVF 的好處是係數連續變化時不會像直接型雙二階那樣產生暫態，適合即時調參。
#pragma once

#include "dsp_common.h"

namespace es { namespace dsp {

enum class SvfType { LowPass, HighPass, BandPass, Bell, LowShelf, HighShelf };

struct SvfCoeffs {
    double a1 = 1.0, a2 = 0.0, a3 = 0.0;
    double m0 = 1.0, m1 = 0.0, m2 = 0.0;
    double k = 1.4142135623730951;
};

struct SvfState {
    double ic1 = 0.0, ic2 = 0.0;
    void reset() noexcept { ic1 = ic2 = 0.0; }
};

inline double svfClampFreq(double f, double fs) noexcept { return clampv(f, 1.0, 0.49 * fs); }

inline SvfCoeffs makeSvf(SvfType type, double fs, double freq, double q, double gainDb) noexcept {
    SvfCoeffs c;
    const double f = svfClampFreq(freq, fs);
    q = clampv(q, 0.02, 40.0);
    double g = std::tan(kPi * f / fs);
    double k = 1.0 / q;
    const double A = std::pow(10.0, gainDb / 40.0);
    switch (type) {
        case SvfType::LowPass: c.m0 = 0.0; c.m1 = 0.0; c.m2 = 1.0; break;
        case SvfType::HighPass: c.m0 = 1.0; c.m1 = -k; c.m2 = -1.0; break;
        case SvfType::BandPass: c.m0 = 0.0; c.m1 = 1.0; c.m2 = 0.0; break;
        case SvfType::Bell:
            k = 1.0 / (q * A);
            c.m0 = 1.0; c.m1 = k * (A * A - 1.0); c.m2 = 0.0;
            break;
        case SvfType::LowShelf:
            g = g / std::sqrt(A);
            c.m0 = 1.0; c.m1 = k * (A - 1.0); c.m2 = A * A - 1.0;
            break;
        case SvfType::HighShelf:
            g = g * std::sqrt(A);
            c.m0 = A * A; c.m1 = k * (1.0 - A) * A; c.m2 = 1.0 - A * A;
            break;
    }
    c.k = k;
    c.a1 = 1.0 / (1.0 + g * (g + k));
    c.a2 = g * c.a1;
    c.a3 = g * c.a2;
    return c;
}

// 單一樣本。回傳 m0·v0 + m1·v1 + m2·v2；lowOut 可取得低通輸出 v2。
inline double svfTick(const SvfCoeffs& c, SvfState& s, double v0) noexcept {
    const double v3 = v0 - s.ic2;
    const double v1 = c.a1 * s.ic1 + c.a2 * v3;
    const double v2 = s.ic2 + c.a2 * s.ic1 + c.a3 * v3;
    s.ic1 = flushTiny(2.0 * v1 - s.ic1);
    s.ic2 = flushTiny(2.0 * v2 - s.ic2);
    return c.m0 * v0 + c.m1 * v1 + c.m2 * v2;
}

inline double svfTickLow(const SvfCoeffs& c, SvfState& s, double v0) noexcept {
    const double v3 = v0 - s.ic2;
    const double v1 = c.a1 * s.ic1 + c.a2 * v3;
    const double v2 = s.ic2 + c.a2 * s.ic1 + c.a3 * v3;
    s.ic1 = flushTiny(2.0 * v1 - s.ic1);
    s.ic2 = flushTiny(2.0 * v2 - s.ic2);
    return v2;
}

// TPT 一階濾波器。
struct OnePoleCoeffs {
    double G = 0.0;
};
inline OnePoleCoeffs makeOnePole(double fs, double freq) noexcept {
    const double g = std::tan(kPi * svfClampFreq(freq, fs) / fs);
    return OnePoleCoeffs{g / (1.0 + g)};
}
struct OnePoleState {
    double s = 0.0;
    void reset() noexcept { s = 0.0; }
};
inline double onePoleLow(const OnePoleCoeffs& c, OnePoleState& st, double x) noexcept {
    const double v = (x - st.s) * c.G;
    const double lp = v + st.s;
    st.s = flushTiny(lp + v);
    return lp;
}
inline double onePoleHigh(const OnePoleCoeffs& c, OnePoleState& st, double x) noexcept {
    return x - onePoleLow(c, st, x);
}

}}  // namespace es::dsp
