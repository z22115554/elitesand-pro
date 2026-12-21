// SPDX-License-Identifier: MPL-2.0
// Local audio lab only. Decoding and allocations must finish before opening devices.
#pragma once
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <avrt.h>
#include <mmsystem.h>
#endif
#include "singalong.h"
#include "wav_io.h"
#include "transport/bridge_transport.h"
#include "transport/shm_region.h"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <string>
#include <thread>

namespace es { namespace lab {
using engine::SingAlong;
using engine::WavData;
constexpr int N = SingAlong::kFrames;
constexpr int Hz = SingAlong::kRate;

// Same scheduling as BridgeBackend::threadMain. Restore both settings
// on this thread before returning to the caller.
struct AudioScheduling {
#ifdef _WIN32
  bool timer=timeBeginPeriod(1)==TIMERR_NOERROR;
  DWORD index=0;
  HANDLE handle=AvSetMmThreadCharacteristicsW(L"Pro Audio",&index);
  ~AudioScheduling() {
    if (handle) AvRevertMmThreadCharacteristics(handle);
    if (timer) timeEndPeriod(1);
  }
#endif
};

class SingAlongLab {
 public:
  SingAlong mix;
  WavData backing, speech;
  bool synthetic = true;
  std::uint64_t delivered = 0, mismatches = 0, gaps = 0;
  double monitorPower = 0, programPower = 0;

  bool prepare(const std::string& song, const std::string& tts,
               const std::string& channel, bool dump, std::string& error) {
    synthetic = !tts.empty();
    if (dump && !synthetic) return false;
    auto load = [&](const std::string& file, WavData& target) {
      if (!engine::readWav(file, target, error, 60*Hz)) return false;
      if (target.sampleRate!=Hz || target.channels!=2 || target.frames()<Hz) {
        error = "Use 48 kHz stereo WAV (1 to 60 seconds)";
        return false;
      }
      return true;
    };
    if (!load(song,backing) || (synthetic && !load(tts,speech))) return false;
    if (synthetic && speech.frames()<backing.frames()) { error="Short test voice"; return false; }
    if (!mix.prepare(error)) return false;
    if (dump) {
      ear_.resize(backing.samples.size());
      air_.resize(backing.samples.size());
    }
    if (!channel.empty()) {
      if (!writer_.open(channel,Hz,2,N,error)) return false;
      if (synthetic && !reader_.open(channel,error)) return false;
      writer_.setLatencyNs(mix.programLatency()*1000000000LL/Hz);
      writer_.setArm(bridge::kArmArmed, writer_.epoch());
      writer_.setStatus(bridge::kStRunning | bridge::kStDeliverable | bridge::kStMuteKnown);
      writer_.heartbeat(bridge::monotonicNs());
    }
    return true;
  }

  // In test mode the caller never supplies microphone samples.
  bool render(const float* microphone, float* out, std::uint64_t timeNs) noexcept {
    const auto offset = mix.frames()*2;
    if (offset+2*N>backing.samples.size()) return false;
    const float* mic = synthetic ? speech.samples.data()+offset : microphone;
    if (!mix.monitor(mic,backing.samples.data()+offset,out,timeNs)) return false;
    if (!ear_.empty()) std::copy_n(out,2*N,ear_.data()+offset);
    for(int k=0;k<2*N;++k) monitorPower += out[k]*out[k];
    return true;
  }

  // No filesystem activity on either audio path. The real-time producer
  // never waits for the OBS writer. The loopback reader is synthetic-only.
  bool deliver() {
    SingAlong::ProgramBlock packet;
    if (!mix.nextProgram(packet)) return false;
    const bool gap=packet.firstFrame!=expected_;
    if (gap) {
      ++gaps;
      if (writer_.isOpen()) writer_.addDiscontinuity();
    }
    expected_=packet.firstFrame+N;
    const auto& samples = packet.samples;
    if (writer_.isOpen()) {
      // Follow BridgeBackend's frame clock. A late capture callback must
      // not move the program timeline or the OBS reader's sample position.
      if (!packet.firstFrame || gap) {
        anchorFrame_=packet.firstFrame;
        anchorNs_=packet.captureNs;
      }
      const auto stamp=anchorNs_+(packet.firstFrame-anchorFrame_)*1000000000ULL/Hz;
      const auto latency=mix.programLatency()*1000000000ULL/Hz;
      writer_.write(samples.data(),N,stamp>latency ? stamp-latency : 1);
      const auto now=bridge::monotonicNs();
      if (lastWrite_) maxGap_=std::max(maxGap_,now-lastWrite_);
      lastWrite_=now;
      writer_.heartbeat(now);
      if (reader_.isOpen()) {
        SingAlong::Stereo check{};
        std::uint32_t channels=0;
        if (reader_.read(writer_.epoch(),delivered,N,check.data(),channels)!=N ||
            channels!=2 || check!=samples) ++mismatches;
      }
    }
    if (!air_.empty()) std::copy_n(samples.data(),2*N,air_.data()+packet.firstFrame*2);
    for (float x:samples) programPower += x*x;
    delivered+=N;
    return true;
  }
  void start() {
    worker_ = std::thread([this] {
      [[maybe_unused]] AudioScheduling scheduling;
      while(!stop_.load(std::memory_order_acquire)) {
        if(!deliver()) std::this_thread::sleep_for(std::chrono::milliseconds(1));
      }
      while(deliver()) {}
    });
  }
  void finish() {
    if (worker_.joinable()) {
      stop_.store(true,std::memory_order_release);
      worker_.join();
    }
    reader_.close();
    writer_.close(true);
  }
  bool save(const std::string& prefix, std::string& error) {
    if (!synthetic || ear_.empty() || worker_.joinable()) return false;
    auto write = [&](const char* suffix, const std::vector<float>& samples) {
      engine::WavWriter16 file;
      if (!file.open(prefix+suffix,Hz,2,error)) return false;
      file.write(samples.data(),mix.frames());
      return file.close();
    };
    return write("-ear.wav",ear_) && write("-program.wav",air_);
  }
  bool report() const {
    if (worker_.joinable()) return false;
    std::printf("mix frames=%llu delivered=%llu dropped=%llu gaps=%llu bridgeErrors=%llu limiter=%d earPower=%.5f programPower=%.5f\n",
      (unsigned long long)mix.frames(),(unsigned long long)delivered,(unsigned long long)mix.dropped(),
      (unsigned long long)gaps,(unsigned long long)mismatches,mix.programLatency(),monitorPower,programPower);
    if (lastWrite_) std::printf("maxWriterGapMs=%.4f\n",maxGap_/1.e6);
    return delivered>0 && delivered==mix.frames() && !mix.dropped() && !gaps && !mismatches &&
      std::isfinite(monitorPower) && std::isfinite(programPower) && monitorPower>0 && programPower>0;
  }
  ~SingAlongLab() { finish(); }
 private:
  std::thread worker_;
  std::atomic<bool> stop_{false};
  std::uint64_t expected_ = 0;
  std::uint64_t anchorFrame_ = 0, anchorNs_ = 0;
  std::uint64_t lastWrite_ = 0, maxGap_ = 0;
  bridge::BridgeWriter writer_;
  bridge::BridgeReader reader_;
  std::vector<float> ear_,air_;
};
}} // namespace es::lab
