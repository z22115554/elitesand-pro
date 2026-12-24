// SPDX-License-Identifier: MPL-2.0
#include "mix_preview.h"
#include "device_sim.h"
#include "engine.h"
#include "fx_state.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <memory>
#include <string>
#include <thread>
#include <vector>

using namespace es::engine;
#define CHECK(x) do { if (!(x)) { std::fprintf(stderr,"line %d: %s\n",__LINE__,#x); return 1; } } while(false)

// Compare the public A/B audition to the actual programme path without opening
// endpoints. Peak and RMS are measured over whole 1 kHz cycles after startup;
// realtime path lookahead and offline latency compensation need not be in phase.
static int auditionMatchesProgram(int trim, int preMs, double& level) {
  auto program=std::make_unique<VocalEngine>();
  CHECK(program->configureDuplexProgram({48000,1,144},{48000,2,144}));
  program->setGateFlag(kGateSafety,false);
  FxState fx;
  fx.attachProgram(program.get(),[]{return false;});
  const std::string profile=std::string(R"({"format":"elitesand-vocal-chain","version":1,"name":"same PCM","chain":[{"type":"limiter","ceilingDb":-1,"releaseMs":80,"inputGainDb":)")+
      std::to_string(trim)+R"(,"preLookaheadMs":)"+std::to_string(preMs)+"}]}";
  std::string error;std::vector<std::string> warnings;
  CHECK(fx.applyPresetText(profile,"probe",error,warnings));
  MixPreview preview;
  CHECK(preview.recordDry(48000,1));
  std::array<float,144> mic{};
  for(int j=0;j<144;++j) mic[j]=.3f*std::sin(2.0f*3.14159265f*(j%48)/48.0f);
  for(int j=0;j<1667;++j) preview.capture(mic.data(),144,1,mic.data());
  preview.service(true);
  CHECK(preview.hasTake() && preview.replay(48000,profile,0));
  for(int j=0;j<5000 && !preview.replaying() && !preview.available();++j){
    preview.service(true);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  CHECK(preview.replaying());
  double programSq=0,previewSq=0,programPeak=0,previewPeak=0;int samples=0;
  for(int block=0;block<600;++block){
    std::array<float,288> out{},phones{};
    CHECK(program->onDuplex(mic.data(),1,out.data(),2,144));
    preview.play(phones.data(),144,2,.25f);preview.service(true);
    if(block<400) continue;
    for(std::size_t i=0;i<out.size();++i){
      CHECK(std::isfinite(out[i]) && std::isfinite(phones[i]) && std::abs(phones[i])<=.25001f);
      // The preview's intentional quarter-level headphone mix is not a DSP mismatch.
      const double a=out[i], b=4.0*phones[i];
      programSq+=a*a;previewSq+=b*b;
      programPeak=std::max(programPeak,std::abs(a));previewPeak=std::max(previewPeak,std::abs(b));
      ++samples;
    }
  }
  CHECK(samples>0 && programSq>0 && previewSq>0 && programPeak>0 && previewPeak>0);
  const double rmsDb=10.0*std::log10(previewSq/programSq), peakDb=20.0*std::log10(previewPeak/programPeak);
  std::printf("audition trim=%d dB pre=%d ms: programme peak=%.6f rms=%.6f; preview x4 peak=%.6f rms=%.6f; difference peak=%+.3f RMS=%+.3f dB\n",
      trim,preMs,programPeak,std::sqrt(programSq/samples),previewPeak,std::sqrt(previewSq/samples),peakDb,rmsDb);
  level=10.0*std::log10(programSq/samples);
  CHECK(std::abs(rmsDb)<.15 && std::abs(peakDb)<.15);
  return 0;
}

int main() {
  MixPreview p;
  const auto state=[&]{return std::string(p.status());};
  CHECK(!p.start(0,48000));
  std::array<float,288> original{},phones{};
  for(int i=0;i<144;++i){original[2*i]=.4f;original[2*i+1]=-.2f;}
  for(unsigned rate:{48000u,44100u}) {
    CHECK(p.start(48000,rate) && !p.start(48000,rate));
    CHECK(p.remaining()==5 && state()=="recording");
    for(int i=0;i<1667;++i) {
      phones.fill(.02f);
      p.play(phones.data(),144,2,.25f);
      CHECK(phones[5]==.02f);
      p.capture(original.data(),144,2);
      p.service(true);
    }
    CHECK(state()=="playing");
    int blocks=0;
    while(state()=="playing" && blocks<1700) {
      phones.fill(.02f);
      p.play(phones.data(),144,2,.25f);
      if(blocks==20) CHECK(std::abs(phones[0]-.12f)<.001f && std::abs(phones[1]+.03f)<.001f);
      ++blocks;
      p.service(true);
    }
    CHECK(state()=="idle" && blocks==static_cast<int>((rate*5+143)/144));
    CHECK(original[0]==.4f && original[1]==-.2f);
  }
  CHECK(p.start(48000,48000));
  p.capture(original.data(),144,2);
  p.cancel();
  CHECK(state()=="idle");
  CHECK(p.start(48000,48000));
  for(int i=0;i<1667;++i)p.capture(original.data(),144,2);
  p.service(true);
  phones.fill(.24f);
  p.play(phones.data(),144,2,.25f);
  CHECK(phones[140]<=.25f && phones[140]>.24f);
  p.service(false);
  CHECK(state()=="idle");
  phones.fill(0);
  p.play(phones.data(),144,2,.25f);
  CHECK(phones[140]==0.f);

  // With no monitor, reserve only the chosen output and keep it silent until
  // capture is complete. Simulated device loss must release this take only.
  SimConfig config;
  config.playback.nominalRate=44100;
  std::string error;
  CHECK(!p.startStandalone(48000,std::make_unique<SimBackend>(config),"unknown",error));
  CHECK(!p.standalone() && state()=="idle");
  for (int attempt=0;attempt<3;++attempt) {
    auto backend=std::make_unique<SimBackend>(config);
    auto* device=backend.get();
    CHECK(p.startStandalone(48000,std::move(backend),"sim:headphones",error));
    CHECK(p.standalone() && state()=="recording");
    CHECK(!p.startStandalone(48000,std::make_unique<SimBackend>(config),"sim:playback",error));
    device->runFor(.1);
    CHECK(!device->captureFired() && !device->playbackFired());
    if (attempt==0) {
      p.cancel();
      CHECK(!p.standalone() && state()=="idle");
      continue;
    }
    for (int i=0;i<1667;++i) p.capture(original.data(),144,2);
    p.service(true);
    CHECK(state()=="playing");
    device->runFor(.2);
    CHECK(!device->captureFired() && device->playbackFired()>0);
    if (attempt==1) {
      device->injectPlaybackLost();
      device->runFor(.1);
      p.service(true);
      CHECK(state()=="failed" && !p.standalone());
    } else {
      p.cancel();
      CHECK(state()=="idle" && !p.standalone());
    }
  }

  // Exercise the same two engine endpoints, using no devices or external audio.
  auto live=std::make_unique<VocalEngine>(),mon=std::make_unique<VocalEngine>();
  live->attachPreview(p);
  mon->attachPreview(p);
  CHECK(live->configureDuplexProgram({48000,1,144},{48000,2,144}));
  mon->settings().role=EngineRole::monitor;
  CHECK(mon->configureDuplexMonitor({48000,2,144},{48000,2,144}));
  live->setGateFlag(kGateSafety,false);
  mon->setGateFlag(kGateSafety,false);
  mon->setMonitorMix(.15f,0,0);
  std::array<float,288> programOut{},silent{},raw{};
  raw.fill(.2f);
  CHECK(p.start(48000,48000));
  for(int i=0;i<1667;++i) {
    CHECK(live->onDuplex(silent.data(),1,programOut.data(),2,144,original.data()));
    CHECK(mon->onDuplex(raw.data(),2,phones.data(),2,144));
    if(i>15) CHECK(std::abs(phones[0]-.03f)<.00001f);
    p.service(true);
  }
  for(int i=0;i<30;++i){
    CHECK(live->onDuplex(silent.data(),1,programOut.data(),2,144,silent.data()));
    CHECK(mon->onDuplex(raw.data(),2,phones.data(),2,144));
    if(i>15) {
      CHECK(std::abs(phones[0]-.13f)<.00001f && std::abs(phones[1]+.02f)<.00001f);
      CHECK(programOut[0]==0 && programOut[1]==0);
    }
  }
  p.cancel();
  CHECK(mon->onDuplex(raw.data(),2,phones.data(),2,144));
  CHECK(std::abs(phones[0]-.03f)<.00001f);

  // The same dry take can be played A/B/A with a different chain and gain.
  // Record with music and -12 dB live input: neither must be in the dry take.
  CHECK(live->chain().setParam(0,0,-12.f)==ProcessorChain::SetResult::ok);
  CHECK(!p.hasTake() && !p.replay(48000,"",0));
  CHECK(p.recordDry(48000,2));
  CHECK(!p.standalone() && !p.hasTake() && state()=="recording");
  for (int i=0;i<1667;++i) {
    CHECK(live->onDuplex(raw.data(),1,programOut.data(),2,144,original.data()));
    CHECK(mon->onDuplex(raw.data(),2,phones.data(),2,144));
    CHECK(std::abs(phones[0]-.03f)<.00001f);
    p.service(true);
  }
  CHECK(p.hasTake() && state()=="idle");
  CHECK(!p.replay(48000,"{}",0));
  CHECK(!p.replay(48000,"",13));
  const auto awaitRender=[&] {
    for(int i=0;i<5000 && !p.replaying() && !p.available();++i) {
      p.service(true);
      std::this_thread::sleep_for(std::chrono::milliseconds(1));
    }
    return p.replaying();
  };
  const auto quieter=R"({"format":"elitesand-vocal-chain","version":1,"name":"B","chain":[{"type":"limiter","inputGainDb":-6}]})";
  for(int i=0;i<3;++i) {
    CHECK(p.replay(48000,i==1?quieter:"",i==1?-6.f:0.f));
    CHECK(!p.replay(48000,"",0) && awaitRender() && !p.replayingMix());
    for (int j=0;j<1667;++j) {
      CHECK(live->onDuplex(silent.data(),1,programOut.data(),2,144,silent.data()));
      CHECK(mon->onDuplex(raw.data(),2,phones.data(),2,144));
      if (j>20 && j<1640) {
        const float target=.03f+.05f*(i==1 ? std::pow(10.f,-12.f/20.f) : 1.f);
        CHECK(std::abs(phones[0]-target)<.0001f && std::abs(phones[1]-target)<.0001f);
        CHECK(programOut[0]==0 && programOut[1]==0);
      }
      p.service(true);
    }
    CHECK(p.hasTake() && state()=="idle" && live->chain().paramValue(0,0)==-12.f);
  }
  // The headphone cursor survives changing presets, including updates that
  // arrive while the previous offline render is still running.
  CHECK(!p.update("",0.f,true));
  CHECK(p.replay(48000,quieter,-6.f,{},"",true));
  CHECK(p.looping() && p.updating());
  CHECK(!p.update("{}",0.f,false) && p.looping());
  CHECK(!p.update(quieter,std::nullopt,true));
  CHECK(!p.update("",13.f,{}));
  CHECK(!p.update("",{},{}));
  CHECK(p.update("",-12.f,{}));
  CHECK(p.update("",0.f,{}));
  CHECK(awaitRender() && !p.updating() && p.looping());
  const auto renderBlock=[&] {
    phones.fill(0);
    p.play(phones.data(),144,2,.25f);
    p.service(true);
    return phones[0];
  };
  for (int j=0;j<420;++j) renderBlock();
  CHECK(p.remaining()==4 && std::abs(renderBlock()-.05f)<.0001f);
  CHECK(p.update(quieter,-6.f,{}));
  p.service(true);
  CHECK(p.updating());
  // Published samples stay valid during a replacement and the fade uses the
  // original position. A re-start would regress the counter or output silence.
  for (int j=0;j<240 && p.updating();++j) {
    const float heard=renderBlock();
    CHECK(heard>.012f && heard<.051f);
    std::this_thread::sleep_for(std::chrono::milliseconds(4));
  }
  CHECK(!p.updating() && p.remaining()==4);
  const float quiet=.05f*std::pow(10.f,-12.f/20.f);
  CHECK(std::abs(renderBlock()-quiet)<.0001f);
  CHECK(p.update("",-24.f,{}));
  p.service(true);
  CHECK(p.update("",-6.f,{}));
  CHECK(p.update("",0.f,{}));
  for (int j=0;j<2300 && p.updating();++j) {
    renderBlock();
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  CHECK(!p.updating() && std::abs(renderBlock()-.05f)<.0001f);
  for (int j=0;j<1700;++j) renderBlock();
  CHECK(p.looping() && p.replaying() && p.hasTake());
  CHECK(p.update("",std::nullopt,false) && !p.looping() && !p.updating());
  for (int j=0;j<1667 && !p.available();++j) renderBlock();
  CHECK(p.hasTake() && state()=="idle" && !p.looping());
  CHECK(!p.update("",std::nullopt,true));

  // Without a monitor, replay only opens the selected playback endpoint.
  // Its 44.1 kHz clock differs from the recorded source's 48 kHz clock.
  auto playback=std::make_unique<SimBackend>(config);
  auto* device=playback.get();
  CHECK(p.replay(0,"",0,std::move(playback),"sim:headphones"));
  CHECK(awaitRender());
  device->runFor(.2);
  CHECK(!device->captureFired() && device->playbackFired()>0);
  p.cancel(false);
  CHECK(p.hasTake() && !p.standalone() && state()=="idle");
  // A playback-only stream is opened once. Looping and retuning do not
  // re-open either device. A stop during render retains the original take.
  playback=std::make_unique<SimBackend>(config);
  device=playback.get();
  CHECK(p.replay(0,"",0,std::move(playback),"sim:headphones",true));
  CHECK(awaitRender() && p.looping());
  device->runFor(5.2);
  p.service(true);
  CHECK(p.standalone() && p.looping() && p.replaying() && p.remaining()==5);
  CHECK(p.update(quieter,-3.f,{}));
  for (int j=0;j<3000 && p.updating();++j) {
    p.service(true);
    device->runFor(.002);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  CHECK(!p.updating() && !device->captureFired() && p.standalone());
  CHECK(p.update("",0.f,{}));
  p.service(true);
  p.cancel(false);
  for (int j=0;j<3000 && !p.available();++j) {
    p.service(true);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  CHECK(p.hasTake() && !p.standalone() && !p.looping() && !p.updating() && state()=="idle");
  CHECK(p.replay(48000,"",0));
  p.cancel();
  CHECK(!p.hasTake() && !awaitRender() && state()=="idle");
  CHECK(!p.replay(48000,"",0));
  CHECK(p.recordDry(48000,1));
  for (int i=0;i<1667;++i) p.capture(original.data(),144,2,raw.data());
  p.service(true);
  CHECK(p.hasTake());
  p.service(false);
  CHECK(!p.hasTake() && !p.replay(48000,"",0));
  // Device loss during a pending change must clear the dry data and never
  // publish its output after a subsequent start.
  CHECK(p.recordDry(48000,1));
  for (int i=0;i<1667;++i) p.capture(original.data(),144,2,raw.data());
  p.service(true);
  playback=std::make_unique<SimBackend>(config);
  device=playback.get();
  CHECK(p.replay(0,"",0,std::move(playback),"sim:headphones",true));
  CHECK(awaitRender() && p.update(quieter,-6.f,{}));
  p.service(true);
  device->injectPlaybackLost();
  device->runFor(.1);
  for (int j=0;j<3000 && !p.available();++j) {
    p.service(true);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  CHECK(!p.hasTake() && !p.standalone() && !p.looping() && state()=="failed");
  int mismatch=0;
  double normal=0,edge=0,plain=0,capped=0;
  mismatch+=auditionMatchesProgram(6,5,normal);   // normal input compensation
  mismatch+=auditionMatchesProgram(12,5,edge);    // exact safety-ceiling boundary
  mismatch+=auditionMatchesProgram(20,0,plain);   // shared +12 dB final cap, no pre-limiter
  mismatch+=auditionMatchesProgram(20,5,capped);  // pre-limiter uses the same cap
  // Asking for more makeup must never turn the programme down.
  CHECK(edge>=normal-.15 && capped>=edge-.15 && std::abs(capped-plain)<.15);
  CHECK(mismatch==0);
  std::puts("PASS mix, A/B, loop, retune, stop, playback loss, SRC, direct monitor and program isolation");
}
