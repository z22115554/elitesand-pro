// SPDX-License-Identifier: MPL-2.0
// 離線測試台：模擬後端＋安全狀態機，控制執行緒的 poll 以虛擬時間每 10 ms 執行一次。
#pragma once

#include <cmath>
#include <functional>
#include <memory>
#include <string>
#include <vector>

#include "device_sim.h"
#include "session.h"

namespace es_test {

using namespace es::engine;

struct OutputStats {
  double maxAbs = 0.0;
  bool nonFinite = false;
  std::uint64_t frames = 0;
  void reset() { *this = OutputStats{}; }
};

class Rig {
 public:
  explicit Rig(const SimConfig& cfg) : sim(cfg), session(sim, [this] { return sim.now(); }) {
    session.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &sim);
    sim.setOutputTap([this](const float* x, std::uint32_t frames, std::uint32_t ch, double t) {
      for (std::uint32_t i = 0; i < frames * ch; ++i) {
        const double v = x[i];
        if (!std::isfinite(v)) stats.nonFinite = true;
        else if (std::fabs(v) > stats.maxAbs) stats.maxAbs = std::fabs(v);
      }
      stats.frames += frames;
      if (onOutput) onOutput(x, frames, ch, t);
    });
  }
  bool startDefault() {
    std::string e;
    if (!session.selectDevices("sim:capture", "sim:playback", e)) return false;
    if (!session.start(e)) {
      lastError = e;
      return false;
    }
    return true;
  }
  void run(double seconds) {
    sim.runFor(seconds, [this](double) {
      session.poll();
      for (auto& e : session.takeEvents()) events.push_back(e);
      if (onPoll) onPoll();
    }, 0.010);
  }
  bool confirm() {
    std::string e;
    return session.confirmUnmute(session.generation(), e);
  }
  bool sawEvent(const std::string& type, const std::string& reason) const {
    for (const auto& e : events)
      if (e.type == type && e.reason == reason) return true;
    return false;
  }

  SimBackend sim;
  EngineSession session;
  OutputStats stats;
  std::vector<SessionEvent> events;
  std::function<void(const float*, std::uint32_t, std::uint32_t, double)> onOutput;
  std::function<void()> onPoll;
  std::string lastError;
};

inline SimConfig toneConfig(double inRate = 48000, double outRate = 48000, double freq = 440.0, float amp = 0.3f) {
  SimConfig c;
  c.capture.nominalRate = inRate;
  c.capture.periodFrames = static_cast<std::uint32_t>(inRate / 100);
  c.playback.nominalRate = outRate;
  c.playback.periodFrames = static_cast<std::uint32_t>(outRate / 100);
  c.source.kind = SimSource::Kind::tone;
  c.source.frequency = freq;
  c.source.amplitude = amp;
  return c;
}

}  // namespace es_test
