// SPDX-License-Identifier: MPL-2.0
#include "exclusive_route.h"
#include "json.h"
#include "transport/shm_region.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <wincrypt.h>

namespace es { namespace bridge {
using namespace es::engine;
using namespace std::chrono_literals;
constexpr int frames = SingAlong::kFrames;
constexpr int packet = BackingClock::sampleCount; // stereo samples, 10 ms of 48 kHz
static_assert(frames == 144, "48 kHz capture block");

ExclusiveRoute::ExclusiveRoute(VocalEngine& program, const std::string& input, const std::string& output, float dry)
    : program_(program), input_(input), output_(output), initialDry_(dry) {}

bool ExclusiveRoute::prepare(const std::string& id, std::string& error) {
  if (id!=input_ || ended_.load()) {
    error="裝置已變更，請重新選擇後再開啟。";
    return false;
  }
  if (!mix_.prepareLive(program_,error)) return false;
  mix_.setDry(initialDry_);
  if (!musicClock_.prepare()) { error="無法啟動伴奏校時。"; return false; }
  music_.init(20*packet);
  return true;
}

bool ExclusiveRoute::shouldStop() const noexcept {
  return stop_.load(std::memory_order_acquire) || (program_.gateFlags() & (kGateFault | kGateControlLost));
}

bool ExclusiveRoute::start(std::string& error, DeviceFailure& reason) {
  reason = DeviceFailure::exclusiveUnavailable;
  if (thread_.joinable() || ended_.load()) { error="請重新啟動監聽。"; return false; }
  stop_.store(false);
  thread_=std::thread([this] {
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
    if (test_==2) {
      // CI: synthetic clock, no device open, no audio output.
      Mixer::Stereo tone{}, out{};
      std::uint32_t sample=0;
      auto deadline=std::chrono::steady_clock::now();
      ready();
      while (!shouldStop()) {
        for (int i=0;i<frames;++i,++sample)
          tone[2*i]=tone[2*i+1]=.0625f*std::sin((sample%48000)*(440.f*6.283185307f/48000.f));
        process(tone.data(),out.data());
        deadline+=3ms;
        std::this_thread::sleep_until(deadline);
      }
    } else
#endif
    {
      runExclusiveDevice(input_,output_,*this,failure_,failureReason_);
    }
    if (!stop_.load()) program_.onDeviceEvent(DeviceEvent::interrupted);
    ended_.store(true,std::memory_order_release);
  });
  const auto deadline=std::chrono::steady_clock::now()+2200ms;
  while (!ready_.load() && !ended_.load() && std::chrono::steady_clock::now()<deadline)
    std::this_thread::sleep_for(2ms);
  if (ready_.load() && !ended_.load()) return true;
  stop();
  // The device thread has joined. A timeout has no endpoint-specific cause.
  if (!failure_.empty()) reason = failureReason_;
  error=failure_.empty()?"獨佔監聽啟動逾時，請改用一般監聽。":failure_;
  return false;
}

void ExclusiveRoute::stop() {
  stop_.store(true);
  if (thread_.joinable()) thread_.join();
}

bool ExclusiveRoute::feed(const std::string& base64) {
  // Decode on the existing control thread. Never block the microphone on music.
  if (!ready_.load() || ended_.load() || base64.size()!=2560) return false;
  std::array<std::int16_t,packet> pcm{};
  DWORD bytes=sizeof(pcm);
  if (!CryptStringToBinaryA(base64.data(),static_cast<DWORD>(base64.size()),
      CRYPT_STRING_BASE64|CRYPT_STRING_STRICT,reinterpret_cast<BYTE*>(pcm.data()),&bytes,nullptr,nullptr) ||
      bytes!=sizeof(pcm)) return false;
  if (music_.freeSpace()<BackingClock::maxSamples) { ++trims_;return true; }
  float samples[packet];
  for (int i=0;i<packet;++i) samples[i]=pcm[i]/32768.f;
  if (!musicClock_.push(music_,samples)) return false;
  ++received_;
  return true;
}

void ExclusiveRoute::process(const float* in,float* out) noexcept {
  Mixer::Stereo backing{};
  const auto available=music_.available();
  // The Web Audio renderer runs on a different clock. Only music primes;
  // the dry voice is always delivered in this very callback.
  constexpr int target=BackingClock::target;  // absorb Chromium task / IPC bursts on the backing path only
  if (available>2*target) { music_.skip(available-target); ++trims_; }
  if (!buffered_ && available>=BackingClock::prime) buffered_=true;
  if (buffered_) {
    const auto n=music_.pop(backing.data(),backing.size());
    if (n!=backing.size()) { buffered_=false; ++underruns_; }
    for (float v:backing) if (v!=0.f) { ++heard_; break; }
  }
  const auto flags=program_.gateFlags();
  mix_.setMicMuted(flags!=0);
  const auto onset=monotonicNs()-3000000ULL;
  if (!mix_.monitor(in,backing.data(),out,onset) || mix_.dropped()) {
    std::fill_n(out,2*frames,0.f);
    program_.onDeviceEvent(DeviceEvent::interrupted);
    stop_.store(true);
  }
  if (flags & ~kGateUser) std::fill_n(out,2*frames,0.f);
}

bool ExclusiveRoute::writeOne(BridgeWriter& writer) noexcept {
  Mixer::ProgramBlock p;
  if (!mix_.nextProgram(p)) return false;
  if (!anchor_) anchor_=p.captureNs;
  // Use the sample count for timestamps, not the jitter of each capture wake.
  // Tuning delays voice and backing together. Leave its fixed delay out of
  // the timestamp, as in shared mode, so switching it does not make OBS slip.
  const double tuneMs=1000.*program_.tuner().latencyFrames()/Mixer::kRate;
  const auto delay=static_cast<std::uint64_t>(std::max(0.,program_.processingLatencyMs()-tuneMs)*1000000.);
  writer.write(p.samples.data(),frames,anchor_+p.firstFrame*1000000000ULL/Mixer::kRate-delay);
  return true;
}

void ExclusiveRoute::describe(Json& out) const {
  Json x=Json::makeObject();
  x.set("active",ready_.load() && !ended_.load());
  x.set("musicPackets",static_cast<double>(received_.load()));
  x.set("musicBlocks",static_cast<double>(heard_.load()));
  x.set("musicRebuffers",static_cast<double>(underruns_.load()));
  x.set("musicTrims",static_cast<double>(trims_.load()));
  x.set("musicCorrectionPpm",musicClock_.correctionPpm());
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  if (test_) {
    const auto count=checks_.load(std::memory_order_acquire);
    x.set("testBlocks",static_cast<double>(count));
    x.set("testPeak",peak_.load()/1000000.);
    if (count>120) {
      std::vector<double> samples(leads_.begin()+117,leads_.begin()+count);
      std::sort(samples.begin(),samples.end());
      x.set("testMedian",samples[samples.size()/2]);
      x.set("testP99",samples[(samples.size()-1)*99/100]);
    }
  }
#endif
  out.set("exclusive",std::move(x));
}
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
void ExclusiveRoute::onSyntheticBlock(double leadMs, float peak) noexcept {
  const auto i=checks_.load(std::memory_order_relaxed);
  if (i<leads_.size()) {
    leads_[i]=leadMs;
    checks_.store(i+1,std::memory_order_release);
  }
  peak_.store(std::max(peak_.load(),static_cast<std::uint32_t>(peak*1.e6f)));
}
#endif
}} // namespace es::bridge
