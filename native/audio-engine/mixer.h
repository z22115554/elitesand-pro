// SPDX-License-Identifier: MPL-2.0
#pragma once

#include <array>
#include <cstddef>
#include <cstdint>

namespace audio_lab {

inline constexpr std::uint32_t sampleRate = 48000;
inline constexpr std::size_t blockFrames = 256;
inline constexpr float peakCeiling = 0.90f;

enum class Source { backing, guide, bgm, effect, count };
inline constexpr std::size_t sourceCount = static_cast<std::size_t>(Source::count);

struct Stereo {
    float left = 0.0f;
    float right = 0.0f;
};

using Block = std::array<Stereo, blockFrames>;
using Inputs = std::array<const Block*, sourceCount>;

struct Track {
    float gain = 1.0f;
    float pan = 0.0f;
    bool muted = false;
    bool solo = false;
    bool toProgram = true;
    bool toMonitor = true;
};
using Tracks = std::array<Track, sourceCount>;

struct Meter {
    float peak = 0.0f;
    std::uint32_t limitedFrames = 0;
};

struct Output {
    Block program{};
    Block monitor{};
    Meter programMeter;
    Meter monitorMeter;
};

class Mixer {
public:
    // Called by the owner between blocks. The graph is not shared with any
    // control thread in this offline executable.
    void configure(const Tracks& tracks) noexcept;
    // 即時用：同樣的路由計算，但增益、pan、mute、solo 與 bus 開關的改變都以線性斜坡
    // 在 rampFrames 個樣本內完成，避免拉鍊聲與爆音（審查 D-1）。configure() 保持立即生效的離線語意。
    void configureSmoothed(const Tracks& tracks, std::size_t rampFrames) noexcept;
    void render(const Inputs& inputs, Output& output, std::size_t frames) noexcept;

private:
    struct Route {
        float left = 0.0f;
        float right = 0.0f;
        bool program = false;
        bool monitor = false;
    };
    std::array<Route, sourceCount> routes_{};
    // 目前實際套用的係數（left、right、program 權重、monitor 權重）與斜坡狀態
    struct Ramp {
        float cur[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        float step[4] = {0.0f, 0.0f, 0.0f, 0.0f};
        std::size_t remaining = 0;
    };
    std::array<Ramp, sourceCount> ramps_{};
    bool smoothing_ = false;
    void computeRoutes(const Tracks& tracks) noexcept;
    float programGain_ = 1.0f;
    float monitorGain_ = 1.0f;
};

} // namespace audio_lab
