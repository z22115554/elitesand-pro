// SPDX-License-Identifier: MPL-2.0
#pragma once
namespace es { namespace dsp {
struct ProcessSpec { double sampleRate; int maxBlockFrames; int channels; };
// 即時安全：process／reset 不可配置記憶體、不可上鎖、不可做 I/O。
class Processor {
 public:
  virtual ~Processor() = default;
  virtual void prepare(const ProcessSpec& spec) = 0;          // 非即時執行緒呼叫，可配置
  virtual void reset() noexcept = 0;                           // 清狀態
  virtual void process(float* const* channels, int numChannels, int numFrames) noexcept = 0; // 原地處理，非交錯
  virtual int latencyFrames() const noexcept { return 0; }
};
}}  // namespace es::dsp
