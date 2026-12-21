// SPDX-License-Identifier: MPL-2.0
#include "mixer.h"

#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>

using namespace audio_lab;

namespace {

void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

void close(float actual, float expected, const char* message) {
    require(std::abs(actual - expected) < 0.00001f, message);
}

void routesAndPrivacy() {
    Mixer mixer;
    Tracks tracks;
    mixer.configure(tracks);

    Block backing{}, guide{}, bgm{}, effect{};
    backing[0] = {0.1f, 0.1f};
    guide[0] = {0.2f, 0.2f};
    bgm[0] = {0.1f, 0.1f};
    effect[0] = {0.1f, 0.1f};
    Inputs inputs = {&backing, &guide, &bgm, &effect};
    Output output;
    mixer.render(inputs, output, 1);
    close(output.program[0].left, 0.3f, "Program includes backing, BGM and effect");
    close(output.monitor[0].left, 0.5f, "Monitor includes the guide");

    tracks[1].solo = true;
    mixer.configure(tracks);
    mixer.render(inputs, output, 1);
    close(output.program[0].left, 0.0f, "Solo may not route the guide to Program");
    close(output.monitor[0].left, 0.2f, "Guide solo should work in Monitor");

    tracks[1].muted = true;
    tracks[0].solo = true;
    tracks[0].pan = -1.0f;
    tracks[0].gain = 0.5f;
    mixer.configure(tracks);
    mixer.render(inputs, output, 1);
    close(output.monitor[0].left, 0.05f, "Gain and left pan");
    close(output.monitor[0].right, 0.0f, "Full left pan");
}

void limitsAndBounds() {
    Mixer mixer;
    Tracks tracks;
    tracks[0].gain = 4.0f;
    mixer.configure(tracks);

    Block backing{};
    backing[0] = {1.0f, -0.5f};
    backing[1] = {std::numeric_limits<float>::quiet_NaN(), std::numeric_limits<float>::infinity()};
    Inputs inputs = {&backing, nullptr, nullptr, nullptr};
    Output output;
    mixer.render(inputs, output, 2);
    close(output.program[0].left, peakCeiling, "Peak must remain in range");
    close(output.program[0].right, -0.5f * peakCeiling, "Gain reduction must preserve stereo balance");
    require(output.programMeter.limitedFrames == 2, "Limiter reports gain reduction");
    close(output.program[1].left, 0.0f, "NaN input becomes silence");
    close(output.program[1].right, 0.0f, "Infinite input becomes silence");
    mixer.render(inputs, output, blockFrames + 1);
    require(output.programMeter.peak <= peakCeiling, "Oversized frame count stays bounded");
    mixer.render(inputs, output, 0);
    close(output.program[0].left, 0.0f, "Zero-frame render clears stale output");
    close(output.monitor.back().right, 0.0f, "Zero-frame render clears trailing output");
}

} // namespace

int main() {
    try {
        routesAndPrivacy();
        limitsAndBounds();
        std::cout << "audio lab route, guide privacy, mute, solo, pan, limiter and frame-bound checks passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
