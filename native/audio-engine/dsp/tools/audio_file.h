// SPDX-License-Identifier: MPL-2.0
// 離線工具用的 WAV 讀寫（非即時）。
// 讀：RIFF/WAVE，PCM 16／24／32 位元整數、32／64 位元浮點，含 WAVE_FORMAT_EXTENSIBLE；1–8 聲道；任意取樣率；最長 30 分鐘。
// 寫：PCM 16／24 位元或 32 位元浮點。
#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace es { namespace dsp { namespace tools {

struct AudioBuffer {
    double sampleRate = 48000.0;
    std::vector<std::vector<float>> channels;
    int numChannels() const { return static_cast<int>(channels.size()); }
    std::size_t frames() const { return channels.empty() ? 0 : channels[0].size(); }
    void resize(int nch, std::size_t frames) { channels.assign(static_cast<std::size_t>(nch), std::vector<float>(frames, 0.0f)); }
};

bool readWav(const std::string& path, AudioBuffer& out, std::string& error);
// bits：16、24（整數，會夾在 ±1）或 32（浮點）
bool writeWav(const std::string& path, const AudioBuffer& in, int bits, std::string& error);

}}}  // namespace es::dsp::tools
