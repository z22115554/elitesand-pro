// SPDX-License-Identifier: MPL-2.0
#include "fx_host.h"

#include <algorithm>
#include <cstring>

namespace es { namespace engine {

FxHost::FxHost() = default;
FxHost::~FxHost() {
  // 音訊執行緒必須已停止：owned_ 會連同所有 bundle 一起釋放
  pending_.store(nullptr);
  retired_.store(nullptr);
}

static void allocPlanar(std::vector<float>& buf, std::vector<float*>& ptrs, int ch, int len) {
  buf.assign(static_cast<std::size_t>(ch) * static_cast<std::size_t>(len), 0.0f);
  ptrs.assign(static_cast<std::size_t>(ch), nullptr);
  for (int c = 0; c < ch; ++c) ptrs[static_cast<std::size_t>(c)] = buf.data() + static_cast<std::size_t>(c) * len;
}

void FxHost::prepareBundle(FxBundle& b) {
  b.chain.prepare(spec_);
  if (b.wetSend) b.wetSend->prepare(spec_);
  b.wetGain.prepare(spec_.sampleRate, kBypassSeconds);
  b.wetGain.snapTo(b.wetSendTarget.load());
  b.latency = std::min(kMaxLatencyFrames, b.chain.latencyFrames());
  b.prepared = true;
}

void FxHost::prepare(const dsp::ProcessSpec& spec) {
  spec_ = spec;
  spec_.channels = std::max(1, std::min(2, spec.channels));
  hasSpec_ = true;
  const int ch = spec_.channels, mb = spec_.maxBlockFrames;
  allocPlanar(dryIn_, dryInP_, ch, mb);
  allocPlanar(dryDel_, dryDelP_, ch, mb);
  allocPlanar(tmpB_, tmpBP_, ch, mb);
  allocPlanar(wetIn_, wetInP_, ch, mb);
  allocPlanar(wetB_, wetBP_, ch, mb);
  ringLen_ = kMaxLatencyFrames + mb + 1;
  delayRing_.assign(static_cast<std::size_t>(ch) * static_cast<std::size_t>(ringLen_), 0.0f);
  ringPos_ = 0;
  bypassMix_.prepare(spec_.sampleRate, kBypassSeconds);
  bypassMix_.snapTo(bypass_.load() ? 1.0f : 0.0f);
  settle();
  for (auto& b : owned_) prepareBundle(*b);
  curDelay_ = active_ ? active_->latency : 0;
  activeLatency_.store(curDelay_);
}

bool FxHost::preparedSpec(dsp::ProcessSpec& out) const {
  if (!hasSpec_) return false;
  out = spec_;
  return true;
}

std::unique_ptr<FxBundle> FxHost::build(const dsp::Preset& preset, bool wetSend, std::string* error) {
  auto b = std::make_unique<FxBundle>();
  if (!b->chain.build(preset, error)) return nullptr;
  for (std::size_t i = 0; i < b->chain.size(); ++i)
    if (b->chain.typeAt(i) == dsp::EffectType::Reverb) b->reverbNode = static_cast<int>(i);
  if (wetSend && b->reverbNode >= 0) {
    b->wetSend = std::make_unique<dsp::Reverb>();
    const dsp::ReverbParams src = static_cast<dsp::Reverb&>(b->chain.node(static_cast<std::size_t>(b->reverbNode))).params();
    dsp::ReverbParams p = src;
    p.enabled = true;   // 副本永遠開著；開關由 wetSendTarget 的增益控制（關閉的效果器會輸出乾聲，不能用）
    p.wetOnly = true;
    b->wetSend->setParams(p);
    b->wetSendTarget.store(src.enabled ? 1.0f : 0.0f);
  }
  return b;
}

bool FxHost::busy() const noexcept {
  return pending_.load(std::memory_order_acquire) != nullptr || audioPhaseBusy_.load(std::memory_order_acquire) ||
         retired_.load(std::memory_order_acquire) != nullptr;
}

bool FxHost::swap(std::unique_ptr<FxBundle>& bundle, bool audioRunning) {
  if (!bundle) return false;
  if (audioRunning) {
    collect();
    if (busy()) return false;  // 退件留待重試，不配置這次用不到的效果鏈緩衝。
  }
  if (hasSpec_ && !bundle->prepared) prepareBundle(*bundle);
  if (!audioRunning) {
    settle();
    FxBundle* nb = bundle.get();
    owned_.push_back(std::move(bundle));
    // 舊的全部刪掉
    owned_.erase(std::remove_if(owned_.begin(), owned_.end(), [&](const std::unique_ptr<FxBundle>& p) { return p.get() != nb; }),
                 owned_.end());
    active_ = nb;
    controlCurrent_ = nb;
    curDelay_ = nb->prepared ? nb->latency : 0;
    activeLatency_.store(curDelay_);
    std::fill(delayRing_.begin(), delayRing_.end(), 0.0f);
    nb->chain.reset();
    if (nb->wetSend) nb->wetSend->reset();
    swaps_.fetch_add(1);
    return true;
  }
  if (!bundle->prepared) return false;  // 還沒有格式：不能交給音訊端
  FxBundle* nb = bundle.get();
  nb->chain.reset();
  if (nb->wetSend) nb->wetSend->reset();
  owned_.push_back(std::move(bundle));
  controlCurrent_ = nb;
  audioPhaseBusy_.store(true, std::memory_order_release);
  pending_.store(nb, std::memory_order_release);
  return true;
}

void FxHost::collect() {
  FxBundle* r = retired_.exchange(nullptr, std::memory_order_acq_rel);
  if (!r) return;
  owned_.erase(std::remove_if(owned_.begin(), owned_.end(), [&](const std::unique_ptr<FxBundle>& p) { return p.get() == r; }),
               owned_.end());
}

void FxHost::settle() {
  // 音訊執行緒沒有在跑：直接把狀態推到終點
  FxBundle* p = pending_.exchange(nullptr);
  if (p) {
    if (next_ == nullptr) next_ = p;
  }
  if (next_) {
    active_ = next_;
    next_ = nullptr;
  }
  phase_ = Phase::idle;
  retired_.store(nullptr);
  audioPhaseBusy_.store(false);
  // 只保留 active_
  owned_.erase(std::remove_if(owned_.begin(), owned_.end(), [&](const std::unique_ptr<FxBundle>& b) { return b.get() != active_; }),
               owned_.end());
  if (owned_.empty()) active_ = nullptr;
  controlCurrent_ = active_;
  curDelay_ = active_ && active_->prepared ? active_->latency : 0;
  activeLatency_.store(curDelay_);
}

void FxHost::reset() noexcept {
  if (active_) {
    active_->chain.reset();
    if (active_->wetSend) active_->wetSend->reset();
  }
  if (next_) {
    next_->chain.reset();
    if (next_->wetSend) next_->wetSend->reset();
  }
  std::fill(delayRing_.begin(), delayRing_.end(), 0.0f);
}

void FxHost::activateNext() noexcept {
  FxBundle* old = active_;
  if (old && next_->reverb() && old->reverb()) next_->reverb()->adoptTail(*old->reverb());
  active_ = next_;
  next_ = nullptr;
  curDelay_ = active_->latency;
  activeLatency_.store(curDelay_, std::memory_order_release);
  retired_.store(old, std::memory_order_release);
}

void FxHost::skipSilentMonitor() noexcept {
  // 與 settle() 不同，這裡不可釋放記憶體。靜音時不需要暖機或交叉淡化。
  bypassMix_.snapTo(bypass_.load(std::memory_order_acquire) ? 1.0f : 0.0f);
  if (phase_ == Phase::idle) {
    if (!pending_.load(std::memory_order_acquire)) return;
    next_ = pending_.exchange(nullptr, std::memory_order_acq_rel);
  }
  if (next_) activateNext();  // dipIn 已交接完成，保留原本的 retired_ 信箱
  phase_ = Phase::idle;
  audioPhaseBusy_.store(false, std::memory_order_release);
  swaps_.fetch_add(1, std::memory_order_release);
}

void FxHost::runBundle(FxBundle* b, float* const* io, int nch, int n, float* const* wet) noexcept {
  const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(n);
  const std::size_t nodes = b->chain.size();
  bool tapped = false;
  for (std::size_t i = 0; i < nodes; ++i) {
    if (wet && static_cast<int>(i) == b->reverbNode) {
      for (int c = 0; c < nch; ++c) std::memcpy(wetInP_[static_cast<std::size_t>(c)], io[c], bytes);
      tapped = true;
    }
    auto* room = (b == next_ && static_cast<int>(i) == b->reverbNode && active_) ? b->reverb() : nullptr;
    if (room) room->mirrorTail(active_->reverb());
    b->chain.node(i).process(io, nch, n);
    if (room) room->mirrorTail(nullptr);
  }
  if (!wet) return;
  if (!tapped || !b->wetSend) {
    for (int c = 0; c < nch; ++c) std::memset(wet[c], 0, bytes);
    return;
  }
  for (int c = 0; c < nch; ++c) std::memcpy(wet[c], wetInP_[static_cast<std::size_t>(c)], bytes);
  b->wetSend->process(wet, nch, n);
  b->wetGain.setTarget(b->wetSendTarget.load(std::memory_order_relaxed));
  if (!b->wetGain.isSmoothing() && b->wetGain.current() == 1.0f) return;
  for (int i = 0; i < n; ++i) {
    const float g = b->wetGain.next();
    for (int c = 0; c < nch; ++c) wet[c][i] *= g;
  }
}

void FxHost::process(float* const* io, int nchIn, int n, float* const* wetOut) noexcept {
  if (!hasSpec_ || n <= 0) return;
  const int nch = std::min(nchIn, spec_.channels);
  const std::size_t bytes = sizeof(float) * static_cast<std::size_t>(n);
  if (n > spec_.maxBlockFrames) return;  // 引擎保證不會發生

  if (phase_ == Phase::idle) {
    FxBundle* p = pending_.exchange(nullptr, std::memory_order_acq_rel);
    if (p) {
      next_ = p;
      if (!active_) {
        active_ = next_;
        next_ = nullptr;
        phase_ = Phase::dipIn;  // 從「沒有鏈」到有鏈：淡入
        curDelay_ = active_->latency;
        rampLen_ = std::max(1, static_cast<int>(kDipSeconds * spec_.sampleRate));
      } else if (next_->latency == active_->latency) {
        phase_ = Phase::warm;
        afterWarm_ = Phase::xfade;
        rampLen_ = std::max(1, static_cast<int>(kXfadeSeconds * spec_.sampleRate));
      } else {
        phase_ = Phase::warm;
        afterWarm_ = Phase::dipOut;
        rampLen_ = std::max(1, static_cast<int>(kDipSeconds * spec_.sampleRate));
      }
      rampPos_ = 0;
      warmPos_ = 0;
      warmLen_ = std::max(1, static_cast<int>(kWarmSeconds * spec_.sampleRate));
    }
  }

  // 乾聲（給整鏈旁通用，延遲對齊到目前的鏈）
  for (int c = 0; c < nch; ++c) {
    std::memcpy(dryInP_[static_cast<std::size_t>(c)], io[c], bytes);
    float* ring = delayRing_.data() + static_cast<std::size_t>(c) * ringLen_;
    float* d = dryDelP_[static_cast<std::size_t>(c)];
    int pos = ringPos_;
    for (int i = 0; i < n; ++i) {
      ring[pos] = io[c][i];
      int rd = pos - curDelay_;
      if (rd < 0) rd += ringLen_;
      d[i] = ring[rd];
      if (++pos == ringLen_) pos = 0;
    }
  }
  ringPos_ = (ringPos_ + n) % ringLen_;

  float* const* wetA = wetOut;
  bool swapAtEnd = false;
  switch (phase_) {
    case Phase::idle:
      if (active_) runBundle(active_, io, nch, n, wetA);
      else if (wetA)
        for (int c = 0; c < nch; ++c) std::memset(wetA[c], 0, bytes);
      break;
    case Phase::warm:
      for (int c = 0; c < nch; ++c) std::memcpy(tmpBP_[static_cast<std::size_t>(c)], io[c], bytes);
      runBundle(active_, io, nch, n, wetA);
      runBundle(next_, tmpBP_.data(), nch, n, wetA ? wetBP_.data() : nullptr);
      warmPos_ += n;
      break;
    case Phase::xfade: {
      for (int c = 0; c < nch; ++c) std::memcpy(tmpBP_[static_cast<std::size_t>(c)], io[c], bytes);
      runBundle(active_, io, nch, n, wetA);
      runBundle(next_, tmpBP_.data(), nch, n, wetA ? wetBP_.data() : nullptr);
      int pos = rampPos_;
      for (int i = 0; i < n; ++i) {
        const float g = static_cast<float>(std::min(1.0, static_cast<double>(pos) / rampLen_));
        for (int c = 0; c < nch; ++c) {
          io[c][i] = io[c][i] * (1.0f - g) + tmpBP_[static_cast<std::size_t>(c)][i] * g;
          if (wetA) wetA[c][i] = wetA[c][i] * (1.0f - g) + wetBP_[static_cast<std::size_t>(c)][i] * g;
        }
        if (pos < rampLen_) ++pos;
      }
      rampPos_ = pos;
      if (rampPos_ >= rampLen_) swapAtEnd = true;
      break;
    }
    case Phase::dipOut:
    case Phase::dipIn:
      if (active_) runBundle(active_, io, nch, n, wetA);
      break;
  }

  // 整鏈旁通：與延遲對齊的乾聲交叉淡化；只送殘響也跟著關
  bypassMix_.setTarget(bypass_.load(std::memory_order_acquire) ? 1.0f : 0.0f);
  if (bypassMix_.isSmoothing() || bypassMix_.current() > 0.0f) {
    for (int i = 0; i < n; ++i) {
      const float m = bypassMix_.next();
      for (int c = 0; c < nch; ++c) {
        io[c][i] += (dryDelP_[static_cast<std::size_t>(c)][i] - io[c][i]) * m;
        if (wetA) wetA[c][i] *= (1.0f - m);
      }
    }
  }

  // 淡出／淡入（延遲改變的交換）
  if (phase_ == Phase::dipOut || phase_ == Phase::dipIn) {
    int pos = rampPos_;
    for (int i = 0; i < n; ++i) {
      float g = static_cast<float>(std::min(1.0, static_cast<double>(pos) / rampLen_));
      if (phase_ == Phase::dipOut) g = 1.0f - g;
      for (int c = 0; c < nch; ++c) {
        io[c][i] *= g;
        if (wetA) wetA[c][i] *= g;
      }
      if (pos < rampLen_) ++pos;
    }
    rampPos_ = pos;
    if (rampPos_ >= rampLen_) {
      if (phase_ == Phase::dipOut) {
        swapAtEnd = true;
      } else {
        phase_ = Phase::idle;
        audioPhaseBusy_.store(false, std::memory_order_release);
        swaps_.fetch_add(1, std::memory_order_release);
      }
    }
  }

  if (swapAtEnd) {
    activateNext();
    if (phase_ == Phase::dipOut) {
      // 在 0 的位置換鏈與乾聲延遲
      phase_ = Phase::dipIn;
      rampPos_ = 0;
    } else {
      phase_ = Phase::idle;
      audioPhaseBusy_.store(false, std::memory_order_release);
      swaps_.fetch_add(1, std::memory_order_release);
    }
  }
  if (phase_ == Phase::warm && warmPos_ >= warmLen_) {
    phase_ = afterWarm_;
    rampPos_ = 0;
  }
  if (phase_ == Phase::dipIn && active_ && activeLatency_.load(std::memory_order_relaxed) != curDelay_)
    activeLatency_.store(curDelay_, std::memory_order_release);
}

}}  // namespace es::engine
