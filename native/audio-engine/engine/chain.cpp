// SPDX-License-Identifier: MPL-2.0
#include "chain.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "rt.h"

namespace es { namespace engine {

namespace {

// 依 bypass 目標執行一段處理，必要時做乾濕交叉淡化。
//   scratch：乾聲暫存（channels 個指標，每個至少 nf 長）
//   run(ch)：實際處理；resetFn()：從完全旁通恢復時先清狀態
template <typename Delay, typename Run, typename ResetFn>
void runWithBypass(float* const* ch, int nc, int nf, bool bypassTarget, LinearSmoother& wet, Delay& dry,
                   bool& needsReset, float* const* scratch, Run&& run, ResetFn&& resetFn) noexcept {
  wet.setTarget(bypassTarget ? 0.0f : 1.0f);
  const bool steady = !wet.isSmoothing();
  if (steady && wet.current() == 1.0f) {
    if (dry.length > 0) {  // 延遲線持續餵入，切換的那一刻乾聲才對得上
      for (int c = 0; c < nc; ++c) std::memcpy(scratch[c], ch[c], sizeof(float) * static_cast<std::size_t>(nf));
      dry.processInPlace(scratch, nc, nf);
    }
    run(ch);
    return;
  }
  for (int c = 0; c < nc; ++c) std::memcpy(scratch[c], ch[c], sizeof(float) * static_cast<std::size_t>(nf));
  dry.processInPlace(scratch, nc, nf);
  if (steady && wet.current() == 0.0f) {  // 完全旁通：不呼叫處理器，輸出延遲對齊的乾聲
    for (int c = 0; c < nc; ++c) std::memcpy(ch[c], scratch[c], sizeof(float) * static_cast<std::size_t>(nf));
    needsReset = true;
    return;
  }
  if (needsReset) {
    resetFn();
    needsReset = false;
  }
  run(ch);
  for (int i = 0; i < nf; ++i) {
    const float w = wet.next();
    for (int c = 0; c < nc; ++c) ch[c][i] = scratch[c][i] * (1.0f - w) + ch[c][i] * w;
  }
}

}  // namespace

void ProcessorChain::DelayLine::prepare(int channels, int len) {
  length = std::max(0, len);
  buf.assign(static_cast<std::size_t>(channels) * static_cast<std::size_t>(std::max(1, length)), 0.0f);
  pos = 0;
}
void ProcessorChain::DelayLine::clear() noexcept {
  std::fill(buf.begin(), buf.end(), 0.0f);
  pos = 0;
}
void ProcessorChain::DelayLine::processInPlace(float* const* io, int channels, int frames) noexcept {
  if (length <= 0) return;
  int p = pos;
  for (int i = 0; i < frames; ++i) {
    for (int c = 0; c < channels; ++c) {
      float& cell = buf[static_cast<std::size_t>(c) * static_cast<std::size_t>(length) + static_cast<std::size_t>(p)];
      const float out = cell;
      cell = io[c][i];
      io[c][i] = out;
    }
    if (++p == length) p = 0;
  }
  pos = p;
}

int ProcessorChain::addSlot(const std::string& id, std::unique_ptr<dsp::Processor> processor,
                            std::vector<ParamBinding> params) {
  if (prepared_ || !processor || static_cast<int>(slots_.size()) >= kMaxSlots ||
      static_cast<int>(params.size()) > kMaxParamsPerSlot)
    return -1;
  auto slot = std::make_unique<Slot>();
  slot->id = id;
  slot->proc = std::move(processor);
  slot->params = std::move(params);
  for (const auto& b : slot->params) slot->values.push_back(b.defaultValue);
  slots_.push_back(std::move(slot));
  return static_cast<int>(slots_.size()) - 1;
}

void ProcessorChain::prepare(const dsp::ProcessSpec& specIn) {
  dsp::ProcessSpec spec = specIn;
  spec.channels = std::clamp(spec.channels, 1, 8);
  channels_ = spec.channels;
  maxBlock_ = std::max(1, spec.maxBlockFrames);
  paramQueue_.init(1024);
  chainScratch_.assign(static_cast<std::size_t>(channels_) * static_cast<std::size_t>(maxBlock_), 0.0f);
  slotScratch_.assign(chainScratch_.size(), 0.0f);
  chainPtrs_.resize(static_cast<std::size_t>(channels_));
  slotPtrs_.resize(static_cast<std::size_t>(channels_));
  for (int c = 0; c < channels_; ++c) {
    chainPtrs_[static_cast<std::size_t>(c)] = chainScratch_.data() + static_cast<std::size_t>(c) * static_cast<std::size_t>(maxBlock_);
    slotPtrs_[static_cast<std::size_t>(c)] = slotScratch_.data() + static_cast<std::size_t>(c) * static_cast<std::size_t>(maxBlock_);
  }
  totalLatency_ = 0;
  for (auto& s : slots_) {
    s->proc->prepare(spec);
    // prepare 時套用目前快取的參數值（直接呼叫，因為音訊執行緒尚未啟動）
    for (std::size_t p = 0; p < s->params.size(); ++p) s->params[p].apply(*s->proc, s->values[p]);
    s->proc->reset();
    s->latency = std::max(0, s->proc->latencyFrames());
    totalLatency_ += s->latency;
    s->dryDelay.prepare(channels_, s->latency);
    s->wet.prepare(spec.sampleRate, kBypassFadeSeconds);
    s->wet.snapTo(s->bypass.load() ? 0.0f : 1.0f);
    s->needsReset = false;
  }
  chainDryDelay_.prepare(channels_, totalLatency_);
  chainWet_.prepare(spec.sampleRate, kBypassFadeSeconds);
  chainWet_.snapTo(chainBypass_.load() ? 0.0f : 1.0f);
  chainNeedsReset_ = false;
  prepared_ = true;
}

int ProcessorChain::findSlot(const std::string& id) const noexcept {
  for (std::size_t i = 0; i < slots_.size(); ++i)
    if (slots_[i]->id == id) return static_cast<int>(i);
  return -1;
}
int ProcessorChain::findParam(int slot, const std::string& id) const noexcept {
  if (slot < 0 || slot >= slotCount()) return -1;
  const auto& ps = slots_[static_cast<std::size_t>(slot)]->params;
  for (std::size_t i = 0; i < ps.size(); ++i)
    if (id == ps[i].id) return static_cast<int>(i);
  return -1;
}

ProcessorChain::SetResult ProcessorChain::setParam(int slot, int param, float value) noexcept {
  if (slot < 0 || slot >= slotCount()) return SetResult::badSlot;
  auto& s = *slots_[static_cast<std::size_t>(slot)];
  if (param < 0 || param >= static_cast<int>(s.params.size())) return SetResult::badParam;
  if (!std::isfinite(value)) return SetResult::badValue;
  const auto& b = s.params[static_cast<std::size_t>(param)];
  value = std::clamp(value, b.minValue, b.maxValue);
  if (!prepared_) {
    s.values[static_cast<std::size_t>(param)] = value;
    return SetResult::ok;
  }
  if (!paramQueue_.pushOne(ParamMsg{slot, param, value})) return SetResult::queueFull;
  s.values[static_cast<std::size_t>(param)] = value;
  return SetResult::ok;
}

bool ProcessorChain::setSlotBypass(int slot, bool bypass) noexcept {
  if (slot < 0 || slot >= slotCount()) return false;
  slots_[static_cast<std::size_t>(slot)]->bypass.store(bypass, std::memory_order_release);
  return true;
}

void ProcessorChain::resetAllSlots() noexcept {
  for (auto& s : slots_) {
    s->proc->reset();
    s->dryDelay.clear();
    s->needsReset = false;
  }
}

void ProcessorChain::reset() noexcept {
  resetAllSlots();
  chainDryDelay_.clear();
  chainNeedsReset_ = false;
}

void ProcessorChain::runSlots(float* const* ch, int nc, int nf) noexcept {
  for (auto& sp : slots_) {
    Slot& s = *sp;
    runWithBypass(
        ch, nc, nf, s.bypass.load(std::memory_order_acquire), s.wet, s.dryDelay, s.needsReset, slotPtrs_.data(),
        [&](float* const* io) { s.proc->process(io, nc, nf); },
        [&]() {
          s.proc->reset();
        });
  }
}

void ProcessorChain::processBlock(float* const* ch, int nc, int nf) noexcept {
  runWithBypass(
      ch, nc, nf, chainBypass_.load(std::memory_order_acquire), chainWet_, chainDryDelay_, chainNeedsReset_,
      chainPtrs_.data(), [&](float* const* io) { runSlots(io, nc, nf); }, [&]() { resetAllSlots(); });
}

void ProcessorChain::process(float* const* ch, int numChannels, int numFrames) noexcept {
  if (!prepared_ || numFrames <= 0) return;
  // 1) 區塊開頭套用控制端送來的參數
  ParamMsg msg{};
  while (paramQueue_.popOne(msg)) {
    auto& s = *slots_[static_cast<std::size_t>(msg.slot)];
    s.params[static_cast<std::size_t>(msg.param)].apply(*s.proc, msg.value);
  }
  const int nc = std::min(numChannels, channels_);
  // 2) 超過 maxBlock 的區塊切段處理（理論上不該發生，但不可越界）
  float* sub[8];
  const int ncSafe = std::min(nc, 8);
  for (int off = 0; off < numFrames; off += maxBlock_) {
    const int n = std::min(maxBlock_, numFrames - off);
    for (int c = 0; c < ncSafe; ++c) sub[c] = ch[c] + off;
    processBlock(sub, ncSafe, n);
  }
}

}}  // namespace es::engine
