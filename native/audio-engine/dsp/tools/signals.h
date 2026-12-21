// SPDX-License-Identifier: MPL-2.0
// 可重現的合成測試訊號（固定亂數種子）。
#pragma once

#include <cstdint>
#include <vector>

namespace es { namespace dsp { namespace tools {

class Rng {
public:
    explicit Rng(std::uint64_t seed = 0x9E3779B97F4A7C15ull) : s_(seed ? seed : 1) {}
    std::uint64_t next() {
        s_ ^= s_ << 13; s_ ^= s_ >> 7; s_ ^= s_ << 17;
        return s_;
    }
    double uniform() { return (next() >> 11) * (1.0 / 9007199254740992.0); }  // [0,1)
    double bipolar() { return 2.0 * uniform() - 1.0; }
    double gauss();

private:
    std::uint64_t s_;
};

std::vector<float> sine(double fs, double freq, double amp, double seconds, double phase = 0.0);
std::vector<float> logSweep(double fs, double f0, double f1, double amp, double seconds);
std::vector<float> whiteNoise(double fs, double amp, double seconds, std::uint64_t seed);
// 室內底噪：低通過的雜訊（約 -6 dB/oct 以上）＋ 少量 60 Hz 交流聲。rmsDb 是整體 RMS。
std::vector<float> roomNoise(double fs, double rmsDb, double seconds, std::uint64_t seed);
// 合成語音：聲門脈衝列 → 三個共振峰；音節 4 Hz、詞間停頓；偶爾有 s／sh 類摩擦音（齒音）。峰值約 -6 dBFS。
std::vector<float> synthSpeech(double fs, double seconds, std::uint64_t seed);
// 合成歌聲：長音、5.5 Hz ±35 cents 顫音、平滑換音、樂句間換氣。峰值約 -6 dBFS。
std::vector<float> synthSinging(double fs, double seconds, std::uint64_t seed);
// 齒音測試：200 Hz 元音型的諧波音（持續）＋ 每 0.5 s 一次 120 ms 的 5–9 kHz 雜訊爆發。
std::vector<float> sibilanceTest(double fs, double seconds, double vowelDb, double sibilantDb, std::uint64_t seed);

void addInto(std::vector<float>& dst, const std::vector<float>& src, double gain = 1.0);
double rmsDb(const std::vector<float>& x, std::size_t begin = 0, std::size_t end = static_cast<std::size_t>(-1));
double peakDb(const std::vector<float>& x, std::size_t begin = 0, std::size_t end = static_cast<std::size_t>(-1));

}}}  // namespace es::dsp::tools
