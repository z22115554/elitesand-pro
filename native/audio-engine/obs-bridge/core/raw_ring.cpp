// SPDX-License-Identifier: MPL-2.0
#include "raw_ring.h"

#include <algorithm>

namespace es { namespace bridge {

RawRing::RawRing(std::uint32_t capacityFrames) : buf_(static_cast<std::size_t>(capacityFrames) * 2, 0.0f), cap_(capacityFrames) {}

void RawRing::reset() {
  std::lock_guard<std::mutex> lk(m_);
  const std::uint64_t g = st_.generation + 1;
  st_ = State{};
  st_.generation = g;
}

void RawRing::push(const float* const* planes, std::uint32_t channels, std::uint32_t frames, std::uint64_t tsNs,
                   bool muted, float volume) {
  if (!planes || channels == 0 || frames == 0) return;
  const float* l = planes[0];
  const float* r = channels > 1 && planes[1] ? planes[1] : planes[0];
  if (!l) return;
  const std::uint64_t arrival = clockFn_ ? clockFn_(clockCtx_) : tsNs;
  std::lock_guard<std::mutex> lk(m_);
  const std::uint64_t w = st_.writeIndex;
  for (std::uint32_t i = 0; i < frames; ++i) {
    float* d = &buf_[static_cast<std::size_t>((w + i) % cap_) * 2];
    d[0] = l[i] * volume;
    d[1] = r[i] * volume;
  }
  st_.anchorIndex = w;
  st_.anchorNs = tsNs;
  st_.writeIndex = w + frames;
  st_.lastPacketNs = arrival;
  if (st_.lastMuted && !muted) {
    ++st_.muteReleases;
    st_.lastMuteReleaseNs = arrival;
  }
  st_.lastMuted = muted;
  ++st_.packets;
}

RawRing::State RawRing::state() const {
  std::lock_guard<std::mutex> lk(m_);
  return st_;
}

std::uint32_t RawRing::read(std::uint64_t pos, std::uint32_t frames, float* dst) const {
  std::lock_guard<std::mutex> lk(m_);
  std::uint32_t valid = 0;
  for (std::uint32_t i = 0; i < frames; ++i) {
    const std::uint64_t p = pos + i;
    if (p < st_.writeIndex && st_.writeIndex - p <= cap_) {
      const float* s = &buf_[static_cast<std::size_t>(p % cap_) * 2];
      dst[2 * i] = s[0];
      dst[2 * i + 1] = s[1];
      ++valid;
    } else {
      dst[2 * i] = dst[2 * i + 1] = 0.0f;
    }
  }
  return valid;
}

}}  // namespace es::bridge
