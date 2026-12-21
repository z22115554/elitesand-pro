// SPDX-License-Identifier: MPL-2.0
#pragma once
#include "mixer.h"

#include <filesystem>
#include <fstream>
#include <vector>

namespace audio_lab {

inline constexpr std::size_t maximumFrames = std::size_t{sampleRate} * 60;
std::vector<Stereo> decodeWav(const std::filesystem::path& path);

class WavWriter {
public:
    WavWriter(const std::filesystem::path& path, std::size_t frames);
    void append(const Block& block, std::size_t frames);
    void finish();

private:
    std::ofstream stream_;
    std::size_t framesRemaining_;
};

} // namespace audio_lab
