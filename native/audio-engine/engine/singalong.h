// SPDX-License-Identifier: MPL-2.0
#pragma once

#include <array>
#include <cstdint>
#include <string>
#include "engine.h"

namespace es { namespace engine {

// Lab only. Both routes use the capture clock. A backing frame is consumed
// exactly once for both routes. Decoding, disk and the OBS writer stay off
// the monitoring thread. No device is opened by this class.
class SingAlong {
 public:
  static constexpr int kRate = 48000;
  static constexpr int kFrames = 144;
  using Stereo = std::array<float, 2 * kFrames>;
  struct ProgramBlock {
    Stereo samples{};
    std::uint64_t firstFrame = 0;
    std::uint64_t captureNs = 0;
  };
  // Reconfiguration requires both producer and consumer to have stopped.
  bool prepare(std::string& error);
  bool prepareLive(VocalEngine& program, std::string& error);
  void setDry(float gain) noexcept { monitor_.setMonitorMix(gain,0,0); }
  // One producer, 144 frames per call. nullptr music is a backing gap.
  // The mic path and the song have independent mute/gain controls.
  bool monitor(const float* mic, const float* music, float* headphones,
               std::uint64_t captureNs) noexcept;
  // One consumer. Each block gets the existing singing FX then the mix
  // limiter. A slow program sink must never stall the monitor.
  bool nextProgram(ProgramBlock& out) noexcept;
  void setMicMuted(bool muted) noexcept { muted_.store(muted); }
  void setBackingGains(float monitor, float program) noexcept;
  int programLatency() const noexcept { return limiter_.latencyFrames(); }
  // Read from the producer, or after shutdown.
  std::uint64_t frames() const noexcept { return frames_; }
  std::uint64_t dropped() const noexcept { return dropped_; }

 private:
  struct Input {
    std::array<float, kFrames> voice;
    Stereo music;
    std::uint64_t firstFrame, captureNs;
    bool mute;
  };
  bool prepareMonitor(std::string& error);
  VocalEngine* program_ = nullptr;
  VocalEngine monitor_;
  LinearSmoother liveMusic_;
  dsp::VocalChain voiceFx_;
  dsp::Limiter limiter_;
  SpscRing<Input> pending_;
  std::atomic<bool> muted_{false};
  std::atomic<float> monitorGain_{0.10f}, programGain_{0.30f};
  std::uint64_t frames_ = 0, dropped_ = 0, expected_ = 0;
  bool ready_ = false;
};

}}  // namespace es::engine
