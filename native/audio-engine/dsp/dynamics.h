// SPDX-License-Identifier: MPL-2.0
// 動態處理共用元件。
// 出處：D. Giannoulis, M. Massberg, J. D. Reiss, "Digital Dynamic Range Compressor Design —
// A Tutorial and Analysis", J. Audio Eng. Soc. 60(6), 2012。採用其中的
//   - 軟膝靜態曲線（式 4）
//   - 對數域、在增益衰減量上做「平滑分支」的峰值偵測（式 17 的 smooth branching，套在衰減量上）
// 起音／釋放時間在本程式庫一律定義為一階時間常數（走完 63.2% 變化量的時間）。
#pragma once

#include "dsp_common.h"

namespace es { namespace dsp {

// 軟膝壓縮靜態曲線：輸入電平 x（dB）→ 增益衰減量（dB，>= 0）。
inline double compressorGainReductionDb(double x, double thresholdDb, double ratio, double kneeDb) noexcept {
    const double over = x - thresholdDb;
    const double slope = 1.0 - 1.0 / std::max(1.0, ratio);
    if (kneeDb > 1e-9 && 2.0 * std::fabs(over) <= kneeDb) {
        const double t = over + kneeDb * 0.5;
        return slope * t * t / (2.0 * kneeDb);
    }
    if (over <= 0.0) return 0.0;
    return slope * over;
}

// 增益衰減量的平滑分支（衰減變大用 attack、變小用 release）。
struct BranchSmoother {
    double y = 0.0;
    double aAttack = 0.0, aRelease = 0.0;
    void set(double attackMs, double releaseMs, double fs) noexcept {
        aAttack = onePoleCoef(attackMs, fs);
        aRelease = onePoleCoef(releaseMs, fs);
    }
    double tick(double x) noexcept {
        const double a = x > y ? aAttack : aRelease;
        y = x + (y - x) * a;
        if (std::fabs(y - x) < 1e-12) y = x;
        return y;
    }
};

// 參數的逐樣本一階平滑（線性域）。
struct LinearSmoother {
    double value = 0.0, target = 0.0, a = 0.0;
    void setTime(double ms, double fs) noexcept { a = onePoleCoef(ms, fs); }
    void snap(double v) noexcept { value = target = v; }
    double tick() noexcept {
        if (value != target) {
            value = target + (value - target) * a;
            if (std::fabs(value - target) < 1e-9 * (1.0 + std::fabs(target))) value = target;
        }
        return value;
    }
};

constexpr double kLevelFloorDb = -150.0;
inline double levelDb(double absValue) noexcept {
    return absValue > 3.1622776601683794e-8 ? 20.0 * std::log10(absValue) : kLevelFloorDb;
}
inline double dbToGainFast(double db) noexcept { return std::exp(db * 0.11512925464970229); }

// 開啟時淡入濕聲輸入，關閉時只用上一段末兩個樣本收尾，不再收下新的語音。
// 1 ms 三次 Hermite 曲線銜接原樣本及其斜率，斜率限幅以免大訊號過衝。
struct WetInput {
    void prepare(double fs) noexcept { length = std::max(1, static_cast<int>(fs * 0.001)); }
    void reset(bool on) noexcept {
        open = on;
        pos = length;
        last = previous = slope = 0.0f;
    }
    float tick(float sample, bool on) noexcept {
        if (on != open) {
            pos = 0;
            open = on;
            if (!on) slope = clampv((last - previous) * static_cast<float>(length), -1.0f, 1.0f);
        }
        if (pos < length) {
            const float t = static_cast<float>(++pos) / static_cast<float>(length);
            if (!on) return (1.0f - t) * (1.0f - t) * ((1.0f + 2.0f * t) * last + t * slope);
            sample *= t * t * (3.0f - 2.0f * t);
        }
        if (!on) return 0.0f;
        previous = last;
        last = sample;
        return sample;
    }
private:
    int pos = 0, length = 1;
    bool open = false;
    float last = 0.0f, previous = 0.0f, slope = 0.0f;
};

}}  // namespace es::dsp
