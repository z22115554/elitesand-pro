// SPDX-License-Identifier: MPL-2.0
#include "singalong.h"
#include "fx_state.h"
#include <algorithm>
#include <cmath>

namespace es { namespace engine {
namespace {
float bounded(float x, float limit) noexcept {
  return std::isfinite(x) ? std::clamp(x, -limit, limit) : 0.f;
}
}

bool SingAlong::prepare(std::string& error) {
  ready_ = false;
  program_ = nullptr;
  error.clear();
  const auto& presets = builtinPresets();
  auto it = std::find_if(presets.begin(), presets.end(), [](const auto& p) { return p.id == "singing"; });
  if (it == presets.end()) { error = "Missing singing preset"; return false; }
  auto parsed = dsp::loadPresetFromString(it->text);
  if (!parsed.ok) { error = parsed.error; return false; }
  auto& nodes = parsed.preset.chain;
  if (nodes.empty() || nodes.back().type != dsp::EffectType::Limiter) {
    error = "Singing preset requires a final limiter"; return false;
  }
  // Apply lookahead once to the sum, so the backing and voice stay aligned.
  limiter_.setConfig(nodes.back().limiterConfig);
  auto params = nodes.back().limiter;
  params.enabled = true;
  limiter_.setParams(params);
  nodes.pop_back();
  if (!voiceFx_.build(parsed.preset, &error)) return false;
  const dsp::ProcessSpec spec{kRate, kFrames, 2};
  voiceFx_.prepare(spec);
  if (voiceFx_.latencyFrames() != 0) {
    error = "The vocal preset would delay only the voice"; return false;
  }
  limiter_.prepare(spec);
  return prepareMonitor(error);
}

bool SingAlong::prepareLive(VocalEngine& program, std::string& error) {
  ready_ = false;
  program_ = &program;
  return prepareMonitor(error);
}

bool SingAlong::prepareMonitor(std::string& error) {
  auto& s = monitor_.settings();
  s.role = EngineRole::monitor;
  s.directWhenSameRate = s.lowLatencyMonitor = true;
  s.gateFadeMs = 10;
  const StreamFormat fmt{kRate, 2, kFrames};
  if (!monitor_.configureDuplexMonitor(fmt, fmt)) { error = "Monitor configuration failed"; return false; }
  monitor_.setMonitorMix(.15f, 0, 0);
  liveMusic_.prepare(kRate,.010);
  liveMusic_.snapTo(1.f);
  pending_.init(64);
  frames_ = expected_ = dropped_ = 0;
  monitor_.setGateFlag(kGateSafety, false);
  ready_ = true;
  return true;
}

void SingAlong::setBackingGains(float monitor, float program) noexcept {
  monitorGain_.store(std::max(0.f, bounded(monitor, 1.f)));
  programGain_.store(std::max(0.f, bounded(program, 1.f)));
}

bool SingAlong::monitor(const float* mic, const float* music, float* headphones,
                        std::uint64_t captureNs) noexcept {
  if (!headphones) return false;
  if (!ready_ || !mic || !monitor_.onDuplex(mic, 2, headphones, 2, kFrames)) {
    std::fill_n(headphones, kFrames * 2, 0.f);
    return false;
  }
  Input packet;
  packet.mute = muted_.load(std::memory_order_relaxed);
  packet.captureNs = captureNs;
  packet.firstFrame = frames_;
  const float mg = monitorGain_.load(std::memory_order_relaxed);
  const float pg = programGain_.load(std::memory_order_relaxed);
  // A quick mix preview already contains music. A/B contains just vocals,
  // so leave the headphone backing at its current level for that audition.
  const bool canPreview=program_ && !packet.mute;
  const bool fadeBacking=canPreview && program_->replayingMixPreview();
  liveMusic_.setTarget(fadeBacking ? 0.f : 1.f);
  for (int i = 0; i < kFrames; ++i) {
    const float musicGain=mg*liveMusic_.next();
    packet.voice[i] = packet.mute ? 0.f : bounded(mic[2*i], 1.f);
    for (int c = 0; c < 2; ++c) {
      const int k = 2*i + c;
      const float bed = music ? bounded(music[k], 1.f) : 0.f;
      packet.music[k] = bed * pg;
      const float dry = packet.mute ? 0.f : bounded(headphones[k], program_ ? .25f : .15f);
      headphones[k] = bounded(dry + musicGain * bed, .25f);
    }
  }
  frames_ += kFrames;
  if (!pending_.pushOne(packet)) ++dropped_;
  // playPreview gates both vocal-only and full-mix playback independently
  // from the backing fade. It returns immediately for an inactive preview.
  else if (canPreview) program_->playPreview(headphones,kFrames,2,.25f);
  return true;
}

bool SingAlong::nextProgram(ProgramBlock& out) noexcept {
  Input input;
  if (!ready_ || !pending_.popOne(input)) return false;
  if (program_) {
    out.firstFrame = input.firstFrame;
    out.captureNs = input.captureNs;
    return program_->onDuplex(input.voice.data(), 1, out.samples.data(), 2, kFrames, input.music.data());
  }
  if (input.firstFrame != expected_) {
    voiceFx_.reset();
    limiter_.reset();
  }
  expected_ = input.firstFrame + kFrames;
  out.firstFrame = input.firstFrame;
  out.captureNs = input.captureNs;
  auto right = input.voice;
  float* planar[2] = {input.voice.data(), right.data()};
  voiceFx_.process(planar, 2, kFrames);
  for (int c = 0; c < 2; ++c)
    for (int i = 0; i < kFrames; ++i)
      planar[c][i] = input.music[2*i+c] + (input.mute ? 0.f : bounded(planar[c][i], 4.f));
  limiter_.process(planar, 2, kFrames);
  for (int c = 0; c < 2; ++c)
    for (int i = 0; i < kFrames; ++i)
      out.samples[2*i+c] = bounded(planar[c][i], 1.f);
  return true;
}
}}  // namespace es::engine
