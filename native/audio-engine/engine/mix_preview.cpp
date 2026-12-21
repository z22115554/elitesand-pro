// SPDX-License-Identifier: MPL-2.0
#include "mix_preview.h"
#include "../dsp/chain.h"
#include "samplerate.h"
#include <algorithm>
#include <array>
#include <cmath>

namespace es { namespace engine {

namespace {
// Same processors and final guard as the program, separate instances and state.
// Skip disabled latency-bearing nodes just as FxState does. Never call an engine
// command while auditioning: its gain, bypass, monitor and OBS feed must not move.
bool auditionPreset(const std::string& json, dsp::Preset& preset) {
  dsp::EffectSpec last;
  last.type=dsp::EffectType::Limiter;
  if (!json.empty()) {
    auto parsed=dsp::loadPresetFromString(json);
    if (!parsed.ok) return false;
    for (const auto& spec:parsed.preset.chain) {
      if (spec.type==dsp::EffectType::Limiter) last=spec;
      else if (spec.enabled()) preset.chain.push_back(spec);
    }
  }
  last.limiter.enabled=true;
  last.limiter.ceilingDb=std::min(last.limiter.ceilingDb,-.5f);
  last.limiter.inputGainDb=std::min(last.limiter.inputGainDb,12.f);
  last.limiterConfig.lookaheadMs=1.5f;
  last.limiterConfig.truePeak=true;
  preset.chain.push_back(last);
  dsp::expandPreLimiter(preset);
  return preset.chain.size()<=dsp::kMaxChainLength;
}

bool renderVocal(const dsp::Preset& preset, unsigned rate, int channels, float gainDb,
                 const std::vector<float>& dry, std::vector<float>& stereo,
                 const std::atomic<bool>& cancelled) {
  constexpr int block=256;
  dsp::VocalChain chain;
  if (!chain.build(preset)) return false;
  chain.prepare({static_cast<double>(rate),block,channels});
  const auto latency=static_cast<std::size_t>(chain.latencyFrames());
  const float gain=dsp::dbToGainF(gainDb);
  stereo.resize(2*dry.size());
  std::array<float,block> left,right;
  float* planes[]{left.data(),right.data()};
  // Flush the processors' look-ahead so A and B have the same start and length.
  for (std::size_t pos=0;pos<dry.size()+latency;pos+=block) {
    if (cancelled) return false;
    const int frames=static_cast<int>(std::min<std::size_t>(block,dry.size()+latency-pos));
    for (int i=0;i<frames;++i)
      left[i]=right[i]=pos+i<dry.size() ? dry[pos+i]*gain : 0.f;
    chain.process(planes,channels,frames);
    for (int i=0;i<frames;++i) {
      if (pos+i<latency) continue;
      const auto j=2*(pos+i-latency);
      stereo[j]=left[i];
      stereo[j+1]=planes[channels-1][i];
    }
  }
  return true;
}
}  // namespace

MixPreview::~MixPreview() {
  cancelled_=true;
  abortRender_=true;
  if (render_.valid()) render_.wait();
  if (output_) output_->close();
}

bool MixPreview::openOutput(std::unique_ptr<DeviceBackend> backend, const std::string& output,
                            std::string& error) {
  if (!backend || output.empty() || !available() || output_) return false;
  StreamRequest playback;
  playback.deviceId=output;
  StreamInfo in,out;
  lost_=false;
  if (!backend->open({},playback,this,in,out,error) || in.open || !out.open ||
      out.sampleRate<8000 || out.sampleRate>192000) {
    backend->close();
    return false;
  }
  output_=std::move(backend);
  sink_=out.sampleRate;
  // Let the device consume its last submitted buffer before normal close.
  tail_=std::chrono::milliseconds(std::clamp<unsigned>(1000ull*out.bufferFrames/sink_+20,50,500));
  drainUntil_={};
  deadline_=Clock::now()+std::chrono::seconds(seconds+3);
  return true;
}

bool MixPreview::startStandalone(unsigned programRate, std::unique_ptr<DeviceBackend> backend,
                                 const std::string& output, std::string& error) {
  if (programRate<8000 || programRate>192000 || !openOutput(std::move(backend),output,error)) return false;
  return start(programRate,sink_);
}

void MixPreview::onPlayback(float* out, std::uint32_t frames, std::uint32_t channels) noexcept {
  std::fill_n(out,static_cast<std::size_t>(frames)*channels,0.f);
  play(out,frames,channels,.25f);
}

void MixPreview::onDeviceEvent(DeviceEvent event) noexcept {
  if (event!=DeviceEvent::none) lost_=true;
}

bool MixPreview::start(unsigned programRate, unsigned headphoneRate) {
  return begin(programRate,headphoneRate,0);
}

bool MixPreview::recordDry(unsigned programRate, int programChannels) {
  return begin(programRate,programRate,programChannels>1?2:1);
}

bool MixPreview::begin(unsigned programRate, unsigned headphoneRate, int dryChannels) {
  if (!available()) return false;
  if (programRate<8000 || programRate>192000 || headphoneRate<8000 || headphoneRate>192000) return false;
  hasTake_=false;
  loop_=false;
  active_=0;
  dryChannels_=dryChannels;
  source_=programRate;
  sink_=headphoneRate;
  length_=seconds*source_;
  offset_=0;
  std::fill(take_.begin(),take_.end(),0.f);
  take_.resize(dryChannels_ ? length_ : 2*length_);
  remaining_=seconds;
  cancelled_=false;
  phase_=recording;
  return true;
}

bool MixPreview::replay(unsigned headphoneRate, const std::string& presetJson, float gainDb,
                        std::unique_ptr<DeviceBackend> playback, const std::string& output, bool loop) {
  if (!hasTake_ || !available() || !(gainDb>=-24.f && gainDb<=12.f)) return false;
  dsp::Preset preset;
  if (!auditionPreset(presetJson,preset)) return false;
  if (headphoneRate) {
    if (headphoneRate<8000 || headphoneRate>192000 || playback || !output.empty()) return false;
    sink_=headphoneRate;
  } else {
    std::string error;
    if (!openOutput(std::move(playback),output,error)) return false;
  }
  remaining_=seconds;
  cancelled_=false;
  loop_=loop;
  active_=0;
  lastLap_=0;
  laps_=0;
  phase_=rendering;
  return startRender({std::move(preset),gainDb});
}

bool MixPreview::update(const std::string& presetJson, std::optional<float> gainDb,
                        std::optional<bool> loop) {
  const auto state=phase_.load();
  if (!hasTake_ || cancelled_ || (state!=rendering && state!=auditioning && state!=reading)) return false;
  if (gainDb) {
    dsp::Preset preset;
    if (!(*gainDb>=-24.f && *gainDb<=12.f) || !auditionPreset(presetJson,preset)) return false;
    // Collapse bursts of slider updates. Never block a bridge heartbeat waiting
    // for an obsolete render to finish or modify the buffer currently heard.
    pending_=RenderRequest{std::move(preset),*gainDb};
    abortRender_=true;
  } else if (!loop || !presetJson.empty()) return false;
  if (loop) loop_=*loop;
  return true;
}

bool MixPreview::startRender(RenderRequest request) {
  // service() starts replacements only after the last crossfade is complete.
  const auto index=phase_==rendering ? active_ : 1-active_;
  abortRender_=false;
  try {
    render_=std::async(std::launch::async,[this,index,request=std::move(request)]() noexcept {
      try {
        std::vector<float> scratch;
        auto& stereo=source_==sink_ ? audio_[index] : scratch;
        if (!renderVocal(request.preset,source_,dryChannels_,request.gainDb,take_,stereo,abortRender_)) return false;
        return !abortRender_ && (source_==sink_ || resample(stereo,audio_[index]));
      } catch (...) { return false; }
    });
  } catch (...) {
    renderFailed_=true;
    cancel(false);
    return false;
  }
  return true;
}

const char* MixPreview::status() const noexcept {
  switch (phase_.load()) {
    case recording: case writing: case ready: return "recording";
    case rendering: case playing: case auditioning: case reading: return "playing";
    case finished: return output_ && !cancelled_ ? "playing" : "idle";
    case failed: return "failed";
    default: return "idle";
  }
}
int MixPreview::remaining() const noexcept { return remaining_.load(); }

void MixPreview::discard(Stage next) noexcept {
  if (output_) {
    output_->close();
    output_.reset();
  }
  if (!hasTake_) {
    std::fill(take_.begin(),take_.end(),0.f);
    take_.clear();
    dryChannels_=0;
  }
  for (auto& buffer:audio_) {
    std::fill(buffer.begin(),buffer.end(),0.f);
    buffer.clear();
  }
  pending_.reset();
  swapping_=false;
  loop_=false;
  renderFailed_=false;
  remaining_=0;
  phase_=next;
}

void MixPreview::cancel(bool clearTake) noexcept {
  if (clearTake) hasTake_=false;
  cancelled_=true;
  abortRender_=true;
  loop_=false;
  pending_.reset();
  auto s=phase_.load();
  // Never wait on a callback or a render. service() retries on the next tick.
  if (s==writing || s==reading || render_.valid() || (s==idle && take_.empty())) return;
  if (phase_.compare_exchange_strong(s,finished)) discard(renderFailed_ || (output_ && lost_) ? failed : idle);
}

void MixPreview::service(bool healthy) {
  const auto s=phase_.load();
  if (s==idle || s==failed) {
    if (!healthy && hasTake_) cancel();
    return;
  }
  if (output_) {
    // A loop may run for minutes. The callback must still make progress.
    const auto lap=laps_.load();
    if (lap!=lastLap_) {
      deadline_=Clock::now()+std::chrono::seconds(seconds+3);
      lastLap_=lap;
    }
    if (Clock::now()>deadline_) lost_=true;
  }
  if (!healthy || (output_ && lost_)) {
    cancel();
    if (!render_.valid()) return;
  }

  // Never discard the dry take, or close/reuse an output, while a worker is
  // reading that take. The live callback keeps using the previous render.
  if (render_.valid()) {
    if (render_.wait_for(std::chrono::milliseconds(0))!=std::future_status::ready) return;
    const bool ok=render_.get();
    if (!cancelled_ && !pending_ && s!=finished) {
      if (!ok || (s!=rendering && audio_[1-active_].size()!=length_*2)) {
        renderFailed_=true;
        return cancel(false);
      }
      if (s==rendering) length_=audio_[active_].size()/2;
      else {
        fadePos_=0;
        swapping_=true;
      }
    }
  }
  if (cancelled_) return cancel(false);
  if (s==finished) {
    if (output_) {
      const auto now=Clock::now();
      if (drainUntil_==Clock::time_point{}) drainUntil_=now+tail_;
      if (now<drainUntil_) return;
    }
    discard(idle);
    return;
  }
  if (pending_ && !swapping_) {
    auto request=std::move(*pending_);
    pending_.reset();
    startRender(std::move(request));
    return;
  }
  if (s!=ready && s!=rendering) return;
  if (s==ready && dryChannels_) {
    hasTake_=true;
    phase_=idle;
    return;
  }
  if (s==ready && source_!=sink_) {
    if (!resample(take_,audio_[0])) {
      discard(failed);
      return;
    }
    length_=audio_[0].size()/2;
  }
  offset_=0;
  remaining_=seconds;
  if (output_) {
    std::string error;
    if (!output_->start(error)) { discard(failed); return; }
    deadline_=Clock::now()+std::chrono::seconds(seconds+3);
  }
  phase_=dryChannels_ ? auditioning : playing;
}

bool MixPreview::resample(const std::vector<float>& stereo, std::vector<float>& converted) const {
  converted.resize(2*seconds*sink_);
  SRC_DATA data{};
  data.data_in=stereo.data();
  data.input_frames=static_cast<long>(stereo.size()/2);
  data.data_out=converted.data();
  data.output_frames=static_cast<long>(converted.size()/2);
  data.src_ratio=static_cast<double>(sink_)/source_;
  data.end_of_input=1;
  if (src_simple(&data,SRC_SINC_FASTEST,2)!=0 || data.output_frames_gen<=0) return false;
  converted.resize(static_cast<std::size_t>(data.output_frames_gen)*2);
  return true;
}

void MixPreview::capture(const float* in,int frames,int channels,const float* dryMono) noexcept {
  if (phase_.load(std::memory_order_relaxed)!=recording || !in || frames<=0 || channels<=0) return;
  Stage s=recording;
  if (!phase_.compare_exchange_strong(s,writing)) return;
  if (cancelled_) { phase_=finished;return; }
  const auto n=std::min<std::size_t>(length_-offset_,frames);
  if (dryChannels_) {
    if (!dryMono) { phase_=finished; return; }
    std::copy_n(dryMono,n,take_.data()+offset_);
  } else {
    for (std::size_t i=0;i<n;++i)
      for (int c=0;c<2;++c)
        take_[2*(offset_+i)+c]=in[i*channels+(channels==1?0:c)];
  }
  offset_+=n;
  remaining_=static_cast<int>((length_-offset_+source_-1)/source_);
  phase_=offset_==length_?ready:recording;
}

void MixPreview::play(float* out,int frames,int channels,float ceiling) noexcept {
  Stage s=phase_.load(std::memory_order_relaxed);
  if ((s!=playing && s!=auditioning) || !out || frames<=0 || channels<=0) return;
  if (!phase_.compare_exchange_strong(s,reading)) return;
  if (cancelled_) { phase_=finished;return; }
  const unsigned fade=sink_/100;
  const bool transition=swapping_.load();
  const auto& audio=dryChannels_ || source_!=sink_ ? audio_[active_] : take_;
  const auto& next=audio_[1-active_];
  for (int i=0;i<frames && offset_<length_;++i) {
    const auto j=offset_++;
    const float gain=.25f*std::min<std::size_t>({fade,j,length_-1-j})/fade;
    const float weight=transition ? static_cast<float>(std::min(++fadePos_,fade))/fade : 0.f;
    for (int c=0;c<std::min(channels,2);++c) {
      auto& live=out[i*channels+c];
      const auto sampleAt=[&](const std::vector<float>& buffer) noexcept {
        return channels==1?(buffer[j*2]+buffer[j*2+1])*.5f:buffer[j*2+c];
      };
      float sample=sampleAt(audio);
      if (transition) sample+=(sampleAt(next)-sample)*weight;
      // Preserve the live signal. Only the added preview uses available headroom.
      const float room=std::max(0.f,ceiling-std::abs(live));
      if (std::isfinite(sample)) live+=std::clamp(sample*gain,-room,room);
    }
    if (offset_==length_ && loop_) {
      offset_=0;
      ++laps_;
    }
  }
  if (transition && fadePos_>=fade) {
    active_=1-active_;
    swapping_=false;
  }
  remaining_=static_cast<int>((length_-offset_+sink_-1)/sink_);
  phase_=offset_==length_?finished:s;
}
}} // namespace es::engine
