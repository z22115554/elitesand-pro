// SPDX-License-Identifier: MPL-2.0
// 測試與模擬後端用的 WAV 讀寫：PCM 16/24/32 位元、float32、WAVE_FORMAT_EXTENSIBLE，
// 任意聲道數與取樣率。只在非即時執行緒使用。
#pragma once

#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

namespace es { namespace engine {

struct WavData {
  std::uint32_t sampleRate = 0;
  std::uint32_t channels = 0;
  std::vector<float> samples;  // 交錯
  std::size_t frames() const { return channels ? samples.size() / channels : 0; }
};

// 讀檔；失敗回傳 false 並寫入 error。maxFrames 限制最大長度（防止惡意大檔）。
bool readWav(const std::string& path, WavData& out, std::string& error, std::size_t maxFrames = 48000u * 60u * 30u);

class WavWriter16 {
 public:
  ~WavWriter16();
  bool open(const std::string& path, std::uint32_t sampleRate, std::uint32_t channels, std::string& error);
  void write(const float* interleaved, std::size_t frames);
  bool close();

 private:
  std::FILE* f_ = nullptr;
  std::uint32_t channels_ = 0;
  std::uint64_t dataBytes_ = 0;
};

}}  // namespace es::engine
