// SPDX-License-Identifier: MPL-2.0
#include "wav.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <fstream>
#include <stdexcept>
#include <string_view>

namespace audio_lab {
namespace {

constexpr std::uint32_t frameBytes = 4;

template <std::size_t N>
std::array<unsigned char, N> readBytes(std::istream& input) {
    std::array<unsigned char, N> bytes{};
    if (!input.read(reinterpret_cast<char*>(bytes.data()), bytes.size()))
        throw std::runtime_error("Truncated WAV file");
    return bytes;
}

std::uint16_t read16(std::istream& input) {
    const auto bytes = readBytes<2>(input);
    return static_cast<std::uint16_t>(bytes[0] | (bytes[1] << 8));
}

std::uint32_t read32(std::istream& input) {
    const auto bytes = readBytes<4>(input);
    std::uint32_t value = 0;
    for (unsigned index = 0; index < bytes.size(); ++index)
        value |= std::uint32_t(bytes[index]) << (index * 8);
    return value;
}

bool isTag(const std::array<unsigned char, 4>& bytes, std::string_view tag) {
    return std::equal(bytes.begin(), bytes.end(), tag.begin(), tag.end());
}

void writeLittle(std::ostream& output, std::uint32_t value, unsigned width) {
    for (unsigned index = 0; index < width; ++index)
        output.put(static_cast<char>((value >> (index * 8)) & 0xff));
}

float pcmToFloat(std::uint16_t bits) {
    const auto signedValue = static_cast<int>(bits) - (bits >= 32768 ? 65536 : 0);
    return static_cast<float>(signedValue) / 32768.0f;
}

std::uint16_t floatToPcm(float sample) {
    const float finite = std::isfinite(sample) ? sample : 0.0f;
    const auto pcm = std::lround(std::clamp(finite, -1.0f, 1.0f) * 32767.0f);
    return static_cast<std::uint16_t>(static_cast<std::int16_t>(pcm));
}

} // namespace

std::vector<Stereo> decodeWav(const std::filesystem::path& path) {
    // Format metadata may have extra chunks. Bound the file before reading any
    // samples, then restrict the first experiment to one clock and format.
    const auto physicalSize = std::filesystem::file_size(path);
    if (physicalSize > maximumFrames * frameBytes + 65536) throw std::runtime_error("WAV exceeds Lab input limit");
    std::ifstream input(path, std::ios::binary);
    if (!input || !isTag(readBytes<4>(input), "RIFF")) throw std::runtime_error("Expected a RIFF WAV file");
    const std::uint64_t end = std::uint64_t{read32(input)} + 8;
    if (end < 12 || end > physicalSize || !isTag(readBytes<4>(input), "WAVE"))
        throw std::runtime_error("Invalid WAV container");

    bool readFormat = false;
    std::vector<Stereo> audio;
    for (std::uint64_t offset = 12; offset + 8 <= end;) {
        const auto tag = readBytes<4>(input);
        const auto length = read32(input);
        const std::uint64_t chunkData = offset + 8;
        offset = chunkData + length + (length & 1U);
        if (offset > end) throw std::runtime_error("Invalid WAV chunk size");
        if (isTag(tag, "fmt ")) {
            if (readFormat || length < 16 || read16(input) != 1 || read16(input) != 2
                || read32(input) != sampleRate || read32(input) != sampleRate * frameBytes
                || read16(input) != frameBytes || read16(input) != 16)
                throw std::runtime_error("Use 48 kHz stereo PCM16 WAV input");
            readFormat = true;
        } else if (isTag(tag, "data")) {
            if (!readFormat || !audio.empty() || length == 0 || length % frameBytes || length / frameBytes > maximumFrames)
                throw std::runtime_error("Invalid PCM frame count or chunk order");
            audio.resize(length / frameBytes);
            for (auto& frame : audio)
                frame = { pcmToFloat(read16(input)), pcmToFloat(read16(input)) };
        }
        input.seekg(static_cast<std::streamoff>(offset), std::ios::beg);
    }
    if (audio.empty()) throw std::runtime_error("WAV has no PCM frames");
    return audio;
}

WavWriter::WavWriter(const std::filesystem::path& path, std::size_t frames)
    : framesRemaining_(frames) {
    if (frames == 0 || frames > maximumFrames) throw std::runtime_error("Invalid output frame count");
    stream_.exceptions(std::ios::failbit | std::ios::badbit);
    stream_.open(path, std::ios::binary);
    const auto bytes = static_cast<std::uint32_t>(frames) * frameBytes;
    stream_.write("RIFF", 4);
    writeLittle(stream_, 36 + bytes, 4);
    stream_.write("WAVEfmt ", 8);
    writeLittle(stream_, 16, 4);
    writeLittle(stream_, 1, 2);
    writeLittle(stream_, 2, 2);
    writeLittle(stream_, sampleRate, 4);
    writeLittle(stream_, sampleRate * frameBytes, 4);
    writeLittle(stream_, frameBytes, 2);
    writeLittle(stream_, 16, 2);
    stream_.write("data", 4);
    writeLittle(stream_, bytes, 4);
}

void WavWriter::append(const Block& block, std::size_t frames) {
    if (frames > blockFrames || frames > framesRemaining_) throw std::runtime_error("Unexpected output frame count");
    for (std::size_t i = 0; i < frames; ++i) {
        writeLittle(stream_, floatToPcm(block[i].left), 2);
        writeLittle(stream_, floatToPcm(block[i].right), 2);
    }
    framesRemaining_ -= frames;
}

void WavWriter::finish() {
    if (framesRemaining_ != 0) throw std::runtime_error("Incomplete WAV render");
    stream_.close();
}

} // namespace audio_lab
