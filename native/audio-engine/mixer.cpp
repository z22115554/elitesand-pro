// SPDX-License-Identifier: MPL-2.0
#include "mixer.h"

#include <algorithm>
#include <cmath>

namespace audio_lab {
namespace {

float finiteOrZero(float value) noexcept {
    return std::isfinite(value) ? value : 0.0f;
}

void add(Stereo& bus, float left, float right) noexcept {
    bus.left += left;
    bus.right += right;
}

Stereo limit(Stereo value, float& gain, Meter& meter) noexcept {
    // Linked stereo gain prevents a peak on one side from moving the image.
    // 0.9995834 recovers with approximately a 50 ms time constant at 48 kHz.
    constexpr float release = 0.9995834f;
    const float amplitude = std::max(std::abs(value.left), std::abs(value.right));
    const float target = amplitude > peakCeiling ? peakCeiling / amplitude : 1.0f;
    gain = std::min(target, 1.0f - (1.0f - gain) * release);
    if (gain < 0.9999f) ++meter.limitedFrames;
    value.left = std::clamp(value.left * gain, -peakCeiling, peakCeiling);
    value.right = std::clamp(value.right * gain, -peakCeiling, peakCeiling);
    meter.peak = std::max({meter.peak, std::abs(value.left), std::abs(value.right)});
    return value;
}

} // namespace

void Mixer::configure(const Tracks& tracks) noexcept {
    computeRoutes(tracks);
    for (std::size_t i = 0; i < sourceCount; ++i) {
        const auto& r = routes_[i];
        ramps_[i] = {};
        ramps_[i].cur[0] = r.left;
        ramps_[i].cur[1] = r.right;
        ramps_[i].cur[2] = r.program ? 1.0f : 0.0f;
        ramps_[i].cur[3] = r.monitor ? 1.0f : 0.0f;
    }
    smoothing_ = false;
}

void Mixer::configureSmoothed(const Tracks& tracks, std::size_t rampFrames) noexcept {
    computeRoutes(tracks);
    if (rampFrames == 0) rampFrames = 1;
    for (std::size_t i = 0; i < sourceCount; ++i) {
        const auto& r = routes_[i];
        const float target[4] = {r.left, r.right, r.program ? 1.0f : 0.0f, r.monitor ? 1.0f : 0.0f};
        auto& ramp = ramps_[i];
        for (int k = 0; k < 4; ++k) ramp.step[k] = (target[k] - ramp.cur[k]) / static_cast<float>(rampFrames);
        ramp.remaining = rampFrames;
    }
    smoothing_ = true;
}

void Mixer::computeRoutes(const Tracks& tracks) noexcept {
    const bool anySolo = std::any_of(tracks.begin(), tracks.end(), [](const Track& track) {
        return track.solo && !track.muted;
    });
    for (std::size_t i = 0; i < sourceCount; ++i) {
        const auto& track = tracks[i];
        auto& route = routes_[i];
        const bool enabled = !track.muted && (!anySolo || track.solo);
        const float gain = std::clamp(finiteOrZero(track.gain), 0.0f, 4.0f);
        const float pan = std::clamp(finiteOrZero(track.pan), -1.0f, 1.0f);
        route = { gain * (1.0f - std::max(0.0f, pan)), gain * (1.0f + std::min(0.0f, pan)),
                  enabled && track.toProgram && i != static_cast<std::size_t>(Source::guide),
                  enabled && track.toMonitor };
    }
}

void Mixer::render(const Inputs& inputs, Output& output, std::size_t frames) noexcept {
    frames = std::min(frames, blockFrames);
    output.programMeter = {};
    output.monitorMeter = {};
    if (smoothing_) {
        // 平滑路徑：每個樣本推進斜坡；導唱永遠不進 Program 的規則已在 computeRoutes 決定（目標權重為 0）
        bool anyActive = false;
        for (std::size_t frame = 0; frame < frames; ++frame) {
            Stereo program, monitor;
            for (std::size_t track = 0; track < sourceCount; ++track) {
                auto& ramp = ramps_[track];
                if (ramp.remaining > 0) {
                    for (int k = 0; k < 4; ++k) ramp.cur[k] += ramp.step[k];
                    if (--ramp.remaining == 0) {
                        const auto& r = routes_[track];
                        ramp.cur[0] = r.left;
                        ramp.cur[1] = r.right;
                        ramp.cur[2] = r.program ? 1.0f : 0.0f;
                        ramp.cur[3] = r.monitor ? 1.0f : 0.0f;
                    }
                    anyActive = true;
                }
                if (!inputs[track] || (ramp.cur[2] == 0.0f && ramp.cur[3] == 0.0f)) continue;
                const auto& input = (*inputs[track])[frame];
                const float left = std::clamp(finiteOrZero(input.left), -1.0f, 1.0f) * ramp.cur[0];
                const float right = std::clamp(finiteOrZero(input.right), -1.0f, 1.0f) * ramp.cur[1];
                if (track != static_cast<std::size_t>(Source::guide)) add(program, left * ramp.cur[2], right * ramp.cur[2]);
                add(monitor, left * ramp.cur[3], right * ramp.cur[3]);
            }
            output.program[frame] = limit(program, programGain_, output.programMeter);
            output.monitor[frame] = limit(monitor, monitorGain_, output.monitorMeter);
        }
        if (!anyActive) smoothing_ = false;
        std::fill(output.program.begin() + frames, output.program.end(), Stereo{});
        std::fill(output.monitor.begin() + frames, output.monitor.end(), Stereo{});
        return;
    }
    for (std::size_t frame = 0; frame < frames; ++frame) {
        Stereo program, monitor;
        for (std::size_t track = 0; track < sourceCount; ++track) {
            const auto& route = routes_[track];
            if (!inputs[track] || (!route.program && !route.monitor)) continue;
            const auto& input = (*inputs[track])[frame];
            const float left = std::clamp(finiteOrZero(input.left), -1.0f, 1.0f) * route.left;
            const float right = std::clamp(finiteOrZero(input.right), -1.0f, 1.0f) * route.right;
            if (route.program) add(program, left, right);
            if (route.monitor) add(monitor, left, right);
        }
        output.program[frame] = limit(program, programGain_, output.programMeter);
        output.monitor[frame] = limit(monitor, monitorGain_, output.monitorMeter);
    }
    std::fill(output.program.begin() + frames, output.program.end(), Stereo{});
    std::fill(output.monitor.begin() + frames, output.monitor.end(), Stereo{});
}

} // namespace audio_lab
