// SPDX-License-Identifier: MPL-2.0
#include "mixer.h"
#include "wav.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace audio_lab {
namespace {

using Material = std::array<std::vector<Stereo>, sourceCount>;
constexpr std::size_t backingIndex = static_cast<std::size_t>(Source::backing);
constexpr std::size_t guideIndex = static_cast<std::size_t>(Source::guide);
constexpr std::size_t bgmIndex = static_cast<std::size_t>(Source::bgm);
constexpr std::size_t effectIndex = static_cast<std::size_t>(Source::effect);

Tracks defaults() {
    Tracks tracks;
    tracks[guideIndex].gain = 0.22f;
    tracks[bgmIndex].gain = 0.43f;
    tracks[effectIndex].gain = 0.65f;
    return tracks;
}

Material demo() {
    Material material;
    constexpr std::size_t frames = sampleRate * 2;
    constexpr double cycle = 6.283185307179586;
    constexpr std::array<double, sourceCount> frequencies = { 440, 880, 220, 1320 };
    for (std::size_t source = 0; source < sourceCount; ++source) {
        auto& pcm = material[source];
        pcm.resize(frames);
        for (std::size_t frame = 0; frame < pcm.size(); ++frame) {
            const double seconds = static_cast<double>(frame) / sampleRate;
            if (source == effectIndex && (seconds < 0.75 || seconds >= 1.0)) continue;
            const auto sample = static_cast<float>(std::sin(cycle * frequencies[source] * seconds) * 0.22);
            pcm[frame] = { sample, sample };
        }
    }
    return material;
}

void writeMix(const Material& material, const std::filesystem::path& directory) {
    std::size_t frames = 0;
    for (const auto& input : material) frames = std::max(frames, input.size());
    if (!std::filesystem::create_directory(directory))
        throw std::runtime_error("Choose a new output directory");
    WavWriter program(directory / "program.wav", frames);
    WavWriter monitor(directory / "monitor.wav", frames);

    Mixer mixer;
    mixer.configure(defaults());
    std::array<Block, sourceCount> blocks{};
    Inputs inputs{};
    Output output;
    float programPeak = 0.0f;
    float monitorPeak = 0.0f;
    std::uint32_t programLimited = 0;
    std::uint32_t monitorLimited = 0;
    for (std::size_t offset = 0; offset < frames; offset += blockFrames) {
        const auto length = std::min(frames - offset, blockFrames);
        for (std::size_t source = 0; source < sourceCount; ++source) {
            const auto& pcm = material[source];
            inputs[source] = nullptr;
            if (offset >= pcm.size()) continue;
            const auto copied = std::min(length, pcm.size() - offset);
            std::copy_n(pcm.data() + offset, copied, blocks[source].begin());
            std::fill(blocks[source].begin() + copied, blocks[source].end(), Stereo{});
            inputs[source] = &blocks[source];
        }
        mixer.render(inputs, output, length);
        program.append(output.program, length);
        monitor.append(output.monitor, length);
        programPeak = std::max(programPeak, output.programMeter.peak);
        monitorPeak = std::max(monitorPeak, output.monitorMeter.peak);
        programLimited += output.programMeter.limitedFrames;
        monitorLimited += output.monitorMeter.limitedFrames;
    }
    program.finish();
    monitor.finish();
    std::cout << "{\"sampleRate\":" << sampleRate << ",\"frames\":" << frames
              << ",\"programPeak\":" << programPeak << ",\"monitorPeak\":" << monitorPeak
              << ",\"programLimitedFrames\":" << programLimited
              << ",\"monitorLimitedFrames\":" << monitorLimited << "}\n";
}

void benchmark() {
    constexpr std::size_t repetitions = 12000;
    Mixer mixer;
    mixer.configure(defaults());
    const auto material = demo();
    std::array<Block, sourceCount> blocks{};
    Inputs inputs{};
    for (std::size_t source = 0; source < sourceCount; ++source) {
        std::copy_n(material[source].begin(), blockFrames, blocks[source].begin());
        inputs[source] = &blocks[source];
    }

    Output output;
    std::vector<double> samples(repetitions);
    double peakChecksum = 0.0;
    for (std::size_t i = 0; i < 300; ++i) mixer.render(inputs, output, blockFrames);
    const auto start = std::chrono::steady_clock::now();
    for (std::size_t i = 0; i < repetitions; ++i) {
        const auto before = std::chrono::steady_clock::now();
        mixer.render(inputs, output, blockFrames);
        const auto after = std::chrono::steady_clock::now();
        samples[i] = std::chrono::duration<double, std::micro>(after - before).count();
        peakChecksum += output.monitorMeter.peak;
    }
    const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
    std::sort(samples.begin(), samples.end());
    std::cout << "{\"sampleRate\":" << sampleRate << ",\"blockFrames\":" << blockFrames
              << ",\"blocks\":" << repetitions << ",\"elapsedMs\":" << elapsed
              << ",\"medianUs\":" << samples[repetitions / 2]
              << ",\"p95Us\":" << samples[repetitions * 95 / 100]
              << ",\"maxUs\":" << samples.back()
              << ",\"peakChecksum\":" << peakChecksum << "}\n";
}

} // namespace

int run(const std::vector<std::filesystem::path>& args) {
    try {
        if (args.size() == 1 && args[0] == "--benchmark") {
            benchmark();
        } else if (args.size() == 2 && args[0] == "--demo") {
            writeMix(demo(), args[1]);
        } else if (args.size() == 6 && args[0] == "--mix") {
            Material material;
            for (std::size_t i = 0; i < sourceCount; ++i) {
                if (args[i + 2] != "-") material[i] = decodeWav(args[i + 2]);
            }
            if (material[backingIndex].empty()) throw std::runtime_error("Provide a backing WAV file");
            writeMix(material, args[1]);
        } else {
            std::cerr << "Usage: --demo NEW_DIR | --mix NEW_DIR BACKING GUIDE BGM EFFECT | --benchmark\n"
                      << "Input format: 48 kHz stereo PCM16 WAV, up to 60 seconds. Use - for optional sources.\n";
            return 2;
        }
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "Audio Lab: " << error.what() << '\n';
        return 1;
    }
}

} // namespace audio_lab

#ifdef _WIN32
int wmain(int argc, wchar_t** argv)
#else
int main(int argc, char** argv)
#endif
{
    return audio_lab::run({ argv + 1, argv + argc });
}
