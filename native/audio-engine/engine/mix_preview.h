// SPDX-License-Identifier: MPL-2.0
#pragma once
#include "device.h"
#include "../dsp/preset.h"
#include <atomic>
#include <chrono>
#include <cstdint>
#include <future>
#include <optional>
#include <vector>

namespace es { namespace engine {

// One explicit in-memory take. The program callback writes either the gated mix
// (quick preview) or the mic before gain/FX (A/B). Only headphones can read it.
// The control thread owns devices and lifetime. Rendering never runs in a callback.
class MixPreview final : private StreamCallbacks {
 public:
  static constexpr unsigned seconds = 5;
  ~MixPreview() override;
  bool start(unsigned programRate, unsigned headphoneRate);
  // No live monitor: own a playback-only stream for this take, never another capture.
  bool startStandalone(unsigned programRate, std::unique_ptr<DeviceBackend> backend,
                       const std::string& output, std::string& error);
  bool recordDry(unsigned programRate, int programChannels);
  bool replay(unsigned headphoneRate, const std::string& presetJson, float gainDb,
              std::unique_ptr<DeviceBackend> playback = {}, const std::string& output = {},
              bool loop = false);
  // Omit gain to change only the loop flag. A gain with no preset selects raw.
  bool update(const std::string& presetJson, std::optional<float> gainDb, std::optional<bool> loop);
  bool looping() const noexcept { return loop_.load(); }
  bool updating() const noexcept { return !cancelled_ && (render_.valid() || pending_ || swapping_); }
  bool hasTake() const noexcept { return hasTake_; }
  bool dryMode() const noexcept { return dryChannels_ != 0; }
  bool available() const noexcept { return phase_ == idle || phase_ == failed; }
  bool standalone() const noexcept { return output_ != nullptr; }
  void cancel(bool clearTake = true) noexcept;
  void service(bool healthy);
  const char* status() const noexcept;
  int remaining() const noexcept;
  bool replaying() const noexcept {
    const auto s=phase_.load(std::memory_order_relaxed);
    return s==playing || s==auditioning;
  }
  // Read only the atomic phase on the headphone thread. The control thread
  // may clear the take or start a different preview at the same time.
  bool replayingMix() const noexcept { return phase_.load(std::memory_order_relaxed)==playing; }
  void capture(const float* in, int frames, int channels, const float* dryMono = nullptr) noexcept;
  void play(float* out, int frames, int channels, float ceiling) noexcept;

 private:
  enum Stage { idle, recording, writing, ready, rendering, playing, reading, finished, failed, auditioning };
  void onCapture(const float*, std::uint32_t, std::uint32_t) noexcept override {}
  void onPlayback(float*, std::uint32_t, std::uint32_t) noexcept override;
  void onDeviceEvent(DeviceEvent event) noexcept override;
  bool openOutput(std::unique_ptr<DeviceBackend>, const std::string&, std::string&);
  bool begin(unsigned programRate, unsigned headphoneRate, int dryChannels);
  struct RenderRequest { dsp::Preset preset; float gainDb; };
  bool startRender(RenderRequest);
  bool resample(const std::vector<float>& stereo, std::vector<float>& converted) const;
  void discard(Stage next) noexcept;
  std::unique_ptr<DeviceBackend> output_;
  std::atomic<bool> lost_{false};
  using Clock = std::chrono::steady_clock;
  Clock::time_point deadline_{}, drainUntil_{};
  std::chrono::milliseconds tail_{0};
  std::atomic<Stage> phase_{idle};
  std::atomic<bool> cancelled_{false};
  std::atomic<int> remaining_{0};
  std::vector<float> take_, audio_[2];
  // Exactly one worker and one waiting request. While swapping_ is true only
  // the playback callback may touch either buffer or change the active index.
  std::future<bool> render_;
  std::optional<RenderRequest> pending_;
  std::atomic<bool> abortRender_{false}, swapping_{false}, loop_{false};
  unsigned active_=0, fadePos_=0;
  std::atomic<unsigned> laps_{0};
  unsigned lastLap_=0;
  bool renderFailed_=false;
  bool hasTake_ = false;
  int dryChannels_ = 0;
  unsigned source_=0, sink_=0;
  std::size_t offset_=0, length_=0;
};
}} // namespace es::engine
