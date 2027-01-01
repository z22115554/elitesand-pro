// SPDX-License-Identifier: MPL-2.0
#include "singalong.h"
#include "backing_focus.h"
#include "backing_clock.h"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <memory>
#include <limits>
#include <thread>
using es::engine::SingAlong;
#define CHECK(x) do { if (!(x)) { std::fprintf(stderr,"line %d: %s\n",__LINE__,#x); return 1; } } while (false)

// Two delayed bursts exhaust an uncorrected queue. Run on virtual clocks:
// 10 ms web packets, a 3 ms consumer and a transient 19 ms IPC delay.
static int backingClock() {
  using Clock = es::engine::BackingClock;
  es::engine::SpscRing<float> queue;
  Clock clock;
  queue.init(20 * Clock::sampleCount);
  CHECK(clock.prepare());
  std::array<float, Clock::sampleCount> packet{};
  for (int i=0; i<Clock::packetFrames; ++i) {
    packet[2*i] = .25f * std::sin(6.2831853f * (i%48) / 48.f);
    packet[2*i+1] = -packet[2*i];
  }
  bool started=false, adjusted=false;
  int next=0;
  for (int ms=0; ms<90000; ms+=3) {
    while (true) {
      int due=next*10;
      if (next>=500) due+=25;
      if (next>=7000) due=std::max(due+30,70000+55+19);
      if (due>ms) break;
      CHECK(clock.push(queue,packet.data()));
      CHECK(std::abs(clock.correctionPpm())<=1000);
      if (clock.correctionPpm() < -700) adjusted=true;
      ++next;
    }
    if (!started && queue.available()>=Clock::prime) {
      CHECK(next==8);
      started=true;
    }
    if (!started) continue;
    CHECK(queue.available()<=2*Clock::target);
    SingAlong::Stereo out;
    CHECK(queue.pop(out.data(),out.size())==out.size());
    float power=0;
    for (int i=0; i<SingAlong::kFrames; ++i) {
      CHECK(std::abs(out[2*i]+out[2*i+1]) < 1e-5f);
      power+=out[2*i]*out[2*i];
    }
    CHECK(power>1.f && power<8.f);
  }
  CHECK(started && adjusted);
  return 0;
}

// 修音讓人聲晚 35 ms，伴奏必須晚同樣的時間。讓伴奏剛好是人聲的反相：對齊時兩者相消，差一個樣本都聽得到。
static int backingFollowsVoiceLatency() {
  auto live = std::make_unique<es::engine::VocalEngine>();
  auto mix = std::make_unique<SingAlong>();
  std::string error;
  CHECK(live->configureDuplexProgram({48000,1,144},{48000,2,144}));
  CHECK(mix->prepareLive(*live,error));
  mix->setBackingGains(.1f,1.f);
  live->setGateFlag(es::engine::kGateSafety,false);
  SingAlong::Stereo mic{}, music{}, out{};
  SingAlong::ProgramBlock program{};
  std::uint32_t seed=1;
  float worst=0, voice=0;
  const double before=live->processingLatencyMs();
  for (int n=0;n<1200;++n) {
    for (int i=0;i<144;++i) {
      seed=seed*1664525u+1013904223u;
      const float v=.1f*(static_cast<float>(seed>>8)/8388608.f-1.f);
      mic[2*i]=mic[2*i+1]=v;
      music[2*i]=music[2*i+1]=-v;
      voice=std::max(voice,std::abs(v));
    }
    if (n==300) live->tuner().setMode(es::dsp::TuneMode::Light);
    if (n==800) live->tuner().setMode(es::dsp::TuneMode::Off);
    CHECK(mix->monitor(mic.data(),music.data(),out.data(),n) && mix->nextProgram(program));
    // 開關當下會淡出淡入，只檢查穩定之後
    const bool steady=(n>40 && n<300) || (n>400 && n<800) || n>840;
    if (steady) for (float x:program.samples) worst=std::max(worst,std::abs(x));
    if (n==700) CHECK(std::abs(live->processingLatencyMs()-before-35.0)<.01);
  }
  CHECK(voice>.09f && worst<1e-5f);
  CHECK(std::abs(live->processingLatencyMs()-before)<.01);
  return 0;
}

static int backingFocus() {
  for (double fs : {44100., 48000., 96000.}) {
    es::engine::BackingFocus focus;
    focus.prepare(fs);
    double bass = 0, mid = 0, dryBass = 0, dryMid = 0;
    for (int i = 0; i < fs; ++i) {
      const double phase = 2 * es::dsp::kPi * i / fs;
      const float l = float(.25 * std::sin(phase * 100)), r = float(.25 * std::sin(phase * 2400));
      float bed[2]{l, r};
      focus.next(bed, i >= fs * .1 && i < fs * .6);
      if (i < fs * .1 || i > fs * .82) CHECK(bed[0] == l && bed[1] == r);
      if (i > fs * .2 && i < fs * .55) {
        bass += bed[0]*bed[0]; mid += bed[1]*bed[1]; dryBass += l*l; dryMid += r*r;
      }
    }
    CHECK(std::abs(10 * std::log10(bass / dryBass)) < .025);
    CHECK(std::abs(10 * std::log10(mid / dryMid) + 2.5) < .02);
  }
  return 0;
}

int main() {
  CHECK(backingFocus()==0);
  CHECK(backingFollowsVoiceLatency()==0);
  CHECK(backingClock()==0);
  auto mix = std::make_unique<SingAlong>();
  SingAlong::Stereo mic{}, music{}, out{};
  SingAlong::ProgramBlock program{};
  std::string error;
  out.fill(.5f);
  CHECK(!mix->monitor(mic.data(), nullptr, out.data(), 0) && out[0] == 0.f);
  if (!mix->prepare(error)) { std::fprintf(stderr,"%s\n", error.c_str()); return 1; }
  CHECK(mix->programLatency() > 0);
  for (int i=0; i<SingAlong::kFrames; ++i) {
    mic[2*i] = .2f;
    mic[2*i+1] = -.1f;
    music[2*i] = .4f;
    music[2*i+1] = -.25f;
  }
  for (int n=0; n<100; ++n) {
    CHECK(mix->monitor(mic.data(), music.data(), out.data(), 1000+n));
    CHECK(mix->nextProgram(program));
    CHECK(program.firstFrame == n*144u && program.captureNs == 1000u+n);
    if (n>15) for (int k=0; k<288; ++k) {
      CHECK(std::abs(out[k] - ((k%2) ? .005f : .07f)) < .00001f);
      CHECK(std::isfinite(program.samples[k]) && std::abs(program.samples[k])<=1.f);
    }
  }
  CHECK(!mix->nextProgram(program));
  mix->setMicMuted(true);
  for (int i=0;i<12;++i) {
    CHECK(mix->monitor(mic.data(), music.data(), out.data(), i) && mix->nextProgram(program));
    CHECK(std::abs(out[0]-.04f)<1e-6f && std::abs(out[1]+.025f)<1e-6f);
  }
  CHECK(std::abs(program.samples[0]-.12f)<1e-5f && std::abs(program.samples[1]+.075f)<1e-5f);
  mix->setMicMuted(false);
  // Stop consuming the program stream. The monitor must keep every block.
  for (int n=0;n<90;++n) {
    CHECK(mix->monitor(mic.data(), nullptr, out.data(), n));
    CHECK(std::abs(out[0]-.03f)<1e-6f);
  }
  CHECK(mix->dropped()==26);
  while (mix->nextProgram(program)) {}
  music.fill(std::numeric_limits<float>::quiet_NaN());
  mix->setBackingGains(1.f,1.f);
  CHECK(mix->monitor(mic.data(),music.data(),out.data(),123));
  CHECK(std::isfinite(out[0]) && mix->nextProgram(program));
  CHECK(program.firstFrame==202u*144 && program.captureNs==123);
  music.fill(1.f);
  CHECK(mix->monitor(mic.data(),music.data(),out.data(),124));
  CHECK(out[0]==.25f && mix->nextProgram(program));
  CHECK(!mix->monitor(nullptr,music.data(),out.data(),125) && out[0]==0);
  // Desktop path uses the live program chain and safety gate, not the lab preset.
  auto live = std::make_unique<es::engine::VocalEngine>();
  CHECK(!live->configureDuplexProgram({48000,1,144},{44100,2,144}));
  CHECK(live->configureDuplexProgram({48000,1,144},{48000,2,144}));
  CHECK(mix->prepareLive(*live,error));
  mix->setBackingGains(.1f,.3f);
  mic.fill(0.f);
  for (int i=0;i<144;++i) { music[2*i]=.25f;music[2*i+1]=-.1f; }
  for (int i=0;i<20;++i) {
    CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
    CHECK(program.samples[0]==0.f && program.samples[1]==0.f);
  }
  live->setGateFlag(es::engine::kGateSafety,false);
  for (int i=0;i<30;++i) CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
  CHECK(std::abs(program.samples[0]-.075f)<1e-5f && std::abs(program.samples[1]+.03f)<1e-5f);
  CHECK(std::abs(out[0]-.025f)<1e-5f && std::abs(out[1]+.01f)<1e-5f);
  // Record an actual stereo mix, change the song under it, and check that
  // the phones play the recorded bed + direct mic while OBS gets the new bed.
  es::engine::MixPreview take;
  live->attachPreview(take);
  CHECK(take.start(48000,48000));
  for (int i=0;i<1667;++i) {
    CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
    CHECK(std::abs(out[0]-.025f)<1e-5f);
    take.service(true);
  }
  CHECK(take.replaying());
  music.fill(.4f);
  mic.fill(.1f);
  for(int i=0;i<40;++i) CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
  CHECK(std::abs(out[0]-(.015f+.075f*.25f))<1e-5f);
  CHECK(std::abs(out[1]-(.015f-.03f*.25f))<1e-5f);
  CHECK(std::abs(program.samples[0]-program.samples[1])<1e-5f && program.samples[0]>.1f);
  take.cancel();
  for(int i=0;i<10;++i) CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
  CHECK(std::abs(out[0]-.055f)<1e-5f);
  // A/B taps the mic before gain and backing, then plays only in the phones.
  // Keep the same callback, dry monitor gain and live program throughout.
  CHECK(take.recordDry(48000,2));
  for (int i=0;i<1667;++i) {
    CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
    CHECK(std::abs(out[0]-.055f)<1e-5f);
    take.service(true);
  }
  CHECK(take.hasTake() && !take.replaying() && take.replay(48000,"",0));
  for (int i=0;i<5000 && !take.replaying();++i) {
    take.service(true);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  CHECK(take.replaying());
  mic.fill(.2f);
  for (int i=0;i<144;++i) { music[2*i]=.3f;music[2*i+1]=-.2f; }
  for(int i=0;i<30;++i) CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
  CHECK(std::abs(out[0]-(.2f*.15f+.3f*.1f+.1f*.25f))<1e-5f);
  CHECK(std::abs(out[1]-(.2f*.15f-.2f*.1f+.1f*.25f))<1e-5f);
  CHECK(std::abs(program.samples[0]-(.2f+.3f*.3f))<1e-5f);
  CHECK(std::abs(program.samples[1]-(.2f-.2f*.3f))<1e-5f);
  take.cancel();
  for(int i=0;i<10;++i) CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
  CHECK(std::abs(out[0]-(.2f*.15f+.3f*.1f))<1e-5f);
  CHECK(std::abs(out[1]-(.2f*.15f-.2f*.1f))<1e-5f);
  live->setGateFlag(es::engine::kGateUser,true);
  for (int i=0;i<30;++i) CHECK(mix->monitor(mic.data(),music.data(),out.data(),i) && mix->nextProgram(program));
  CHECK(program.samples[0]==0.f && program.samples[1]==0.f);
  std::printf("PASS monitor, program, stereo, mute, queue, dropout, clock, ceiling, live gate\n");
}
