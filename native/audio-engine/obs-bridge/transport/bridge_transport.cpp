// SPDX-License-Identifier: MPL-2.0
#include "bridge_transport.h"

#include <algorithm>
#include <cstring>

namespace es { namespace bridge {

namespace {
constexpr std::uint32_t kMask = kCapacityFrames - 1;
static_assert((kCapacityFrames & kMask) == 0, "capacity must be a power of two");
// 寫入者每次最多寫這麼多；讀取者驗證時保留這個餘量（寫入者可能正在寫下一段）
constexpr std::uint32_t kGuardFrames = 2048;
}  // namespace

// ============================ 寫入者 ============================

BridgeWriter::~BridgeWriter() { close(false); }

bool BridgeWriter::open(const std::string& channel, std::uint32_t sampleRate, std::uint32_t channels,
                        std::uint32_t blockFrames, std::string& error) {
  close(false);
  if (channels < 1 || channels > kMaxChannels || sampleRate < 8000 || sampleRate > 192000) {
    error = "unsupported format";
    return false;
  }
  bool createdNew = false;
  if (!region_.openWriter(channel, kTotalBytes, createdNew, error)) return false;
  Header* h = static_cast<Header*>(region_.data());
  // 先宣告「沒有寫入者」，讀取者看到 epoch 0 就不會讀這段期間的資料
  h->writerEpoch.store(0, std::memory_order_release);
  std::atomic_thread_fence(std::memory_order_seq_cst);
  h->magic = kMagic;
  h->versionMajor = kVersionMajor;
  h->versionMinor = kVersionMinor;
  h->headerBytes = static_cast<std::uint32_t>(kHeaderBytes);
  h->totalBytes = static_cast<std::uint32_t>(kTotalBytes);
  h->capacityFrames = kCapacityFrames;
  h->status.store(0, std::memory_order_relaxed);
  h->writeFrames.store(0, std::memory_order_relaxed);
  h->armState.store(kArmUnknown, std::memory_order_relaxed);
  h->armToken.store(0, std::memory_order_relaxed);
  h->sampleRate.store(sampleRate, std::memory_order_relaxed);
  h->channels.store(channels, std::memory_order_relaxed);
  h->blockFrames.store(blockFrames, std::memory_order_relaxed);
  h->anchorSeq.store(0, std::memory_order_relaxed);
  h->anchorFrame.store(0, std::memory_order_relaxed);
  h->anchorNs.store(0, std::memory_order_relaxed);
  h->latencyNs.store(0, std::memory_order_relaxed);
  h->discontinuities.store(0, std::memory_order_relaxed);
  h->engineXruns.store(0, std::memory_order_relaxed);
  h->writerPid.store(currentPid(), std::memory_order_relaxed);
  const std::uint64_t now = monotonicNs();
  h->heartbeatNs.store(now, std::memory_order_relaxed);
  if (createdNew)
    for (auto& s : h->readers) s.owner.store(0, std::memory_order_relaxed);
  std::memset(dataPtr(h), 0, kDataBytes);
  h->writerEpoch.store(randomNonZero64(), std::memory_order_release);
  h_ = h;
  data_ = dataPtr(h);
  rate_ = sampleRate;
  ch_ = channels;
  return true;
}

void BridgeWriter::close(bool clean) {
  if (!h_) {
    region_.close();
    return;
  }
  if (clean) {
    h_->armState.store(kArmDisarmed, std::memory_order_release);
    h_->status.store(kStStopping, std::memory_order_release);
  } else {
    h_->status.store(0, std::memory_order_release);
  }
  h_->writerEpoch.store(0, std::memory_order_release);
  h_ = nullptr;
  data_ = nullptr;
  region_.close();
}

void BridgeWriter::write(const float* interleaved, std::uint32_t frames, std::uint64_t captureNs) noexcept {
  if (!h_ || frames == 0) return;
  const std::uint64_t w = h_->writeFrames.load(std::memory_order_relaxed);
  std::uint32_t done = 0;
  while (done < frames) {
    const std::uint32_t n = std::min(frames - done, kGuardFrames);
    const std::uint64_t base = w + done;
    for (std::uint32_t i = 0; i < n; ++i) {
      float* dst = data_ + static_cast<std::size_t>((base + i) & kMask) * kMaxChannels;
      const float* src = interleaved + static_cast<std::size_t>(done + i) * ch_;
      dst[0] = src[0];
      dst[1] = ch_ > 1 ? src[1] : src[0];
    }
    done += n;
  }
  // 錨點：序號鎖（奇數 = 寫入中）
  const std::uint64_t s = h_->anchorSeq.load(std::memory_order_relaxed);
  h_->anchorSeq.store(s + 1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
  h_->anchorFrame.store(w, std::memory_order_relaxed);
  h_->anchorNs.store(captureNs, std::memory_order_relaxed);
  h_->anchorSeq.store(s + 2, std::memory_order_release);
  h_->writeFrames.store(w + frames, std::memory_order_release);
}

void BridgeWriter::heartbeat(std::uint64_t nowNs) noexcept {
  if (h_) h_->heartbeatNs.store(nowNs, std::memory_order_release);
}
void BridgeWriter::setStatus(std::uint64_t bits) noexcept {
  if (h_) h_->status.store(bits, std::memory_order_release);
}
std::uint64_t BridgeWriter::status() const noexcept { return h_ ? h_->status.load(std::memory_order_acquire) : 0; }
void BridgeWriter::setArm(std::uint32_t state, std::uint64_t token) noexcept {
  if (!h_) return;
  h_->armToken.store(token, std::memory_order_relaxed);
  h_->armState.store(state, std::memory_order_release);
}
void BridgeWriter::setLatencyNs(std::int64_t ns) noexcept {
  if (h_) h_->latencyNs.store(ns, std::memory_order_relaxed);
}
void BridgeWriter::addDiscontinuity() noexcept {
  if (h_) h_->discontinuities.fetch_add(1, std::memory_order_acq_rel);
}
void BridgeWriter::setEngineXruns(std::uint64_t n) noexcept {
  if (h_) h_->engineXruns.store(n, std::memory_order_relaxed);
}
std::uint64_t BridgeWriter::epoch() const noexcept { return h_ ? h_->writerEpoch.load(std::memory_order_acquire) : 0; }
std::uint64_t BridgeWriter::framesWritten() const noexcept {
  return h_ ? h_->writeFrames.load(std::memory_order_acquire) : 0;
}

std::vector<ReaderInfo> BridgeWriter::readers(std::uint64_t nowNs, double maxAgeMs) const {
  std::vector<ReaderInfo> out;
  if (!h_) return out;
  for (const auto& s : h_->readers) {
    ReaderInfo r;
    r.owner = s.owner.load(std::memory_order_acquire);
    if (!r.owner) continue;
    const std::uint64_t hb = s.heartbeatNs.load(std::memory_order_acquire);
    r.ageMs = nowNs > hb ? (nowNs - hb) / 1e6 : 0.0;
    if (r.ageMs > maxAgeMs) continue;
    r.pid = s.pid.load(std::memory_order_relaxed);
    r.wantRate = s.wantRate.load(std::memory_order_relaxed);
    r.path = s.path.load(std::memory_order_relaxed);
    r.state = s.state.load(std::memory_order_relaxed);
    r.reason = s.reason.load(std::memory_order_relaxed);
    r.failuresRecent = s.failuresRecent.load(std::memory_order_relaxed);
    r.stableNeededMs = s.stableNeededMs.load(std::memory_order_relaxed);
    r.muteIntent = s.muteIntent.load(std::memory_order_relaxed);
    r.failoversTotal = s.failoversTotal.load(std::memory_order_relaxed);
    r.returnsTotal = s.returnsTotal.load(std::memory_order_relaxed);
    r.underruns = s.underruns.load(std::memory_order_relaxed);
    r.alignMs = s.alignNs.load(std::memory_order_relaxed) / 1e6;
    out.push_back(r);
  }
  return out;
}

std::uint32_t BridgeWriter::wantedRate(std::uint64_t nowNs) const {
  for (const auto& r : readers(nowNs))
    if (r.wantRate) return r.wantRate;
  return 0;
}

// ============================ 讀取者 ============================

BridgeReader::~BridgeReader() { close(); }

bool BridgeReader::open(const std::string& channel, std::string& error) {
  close();
  if (!region_.openReader(channel, kTotalBytes, error)) return false;
  Header* h = static_cast<Header*>(region_.data());
  // 版面欄位只在寫入者初始化時寫；新建後還沒有寫入者初始化過時 magic 是 0
  if (h->magic != 0 && (h->magic != kMagic || h->versionMajor != kVersionMajor || h->totalBytes != kTotalBytes)) {
    error = "incompatible_version";
    region_.close();
    return false;
  }
  h_ = h;
  data_ = dataPtr(h);
  return true;
}

void BridgeReader::close() {
  releaseSlot();
  h_ = nullptr;
  data_ = nullptr;
  region_.close();
}

BridgeSnapshot BridgeReader::snapshot() const noexcept {
  BridgeSnapshot s;
  if (!h_) return s;
  s.epoch = h_->writerEpoch.load(std::memory_order_acquire);
  if (s.epoch == 0 || h_->magic != kMagic || h_->versionMajor != kVersionMajor) {
    s.attached = h_->magic == 0 || h_->magic == kMagic;
    s.epoch = 0;
    s.status = h_->status.load(std::memory_order_acquire);
    s.armState = h_->armState.load(std::memory_order_acquire);
    return s;
  }
  s.attached = true;
  s.pid = h_->writerPid.load(std::memory_order_relaxed);
  s.heartbeatNs = h_->heartbeatNs.load(std::memory_order_acquire);
  s.status = h_->status.load(std::memory_order_acquire);
  s.armState = h_->armState.load(std::memory_order_acquire);
  s.armToken = h_->armToken.load(std::memory_order_relaxed);
  s.sampleRate = h_->sampleRate.load(std::memory_order_relaxed);
  s.channels = h_->channels.load(std::memory_order_relaxed);
  s.latencyNs = h_->latencyNs.load(std::memory_order_relaxed);
  s.discontinuities = h_->discontinuities.load(std::memory_order_acquire);
  for (int tries = 0; tries < 8; ++tries) {
    const std::uint64_t s1 = h_->anchorSeq.load(std::memory_order_acquire);
    if (s1 & 1u) continue;
    const std::uint64_t f = h_->anchorFrame.load(std::memory_order_relaxed);
    const std::uint64_t ns = h_->anchorNs.load(std::memory_order_relaxed);
    std::atomic_thread_fence(std::memory_order_acquire);
    if (h_->anchorSeq.load(std::memory_order_relaxed) == s1) {
      s.anchorFrame = f;
      s.anchorNs = ns;
      break;
    }
  }
  s.writeFrames = h_->writeFrames.load(std::memory_order_acquire);
  // 讀 epoch 第二次：初始化到一半換了寫入者，就當作沒有
  if (h_->writerEpoch.load(std::memory_order_acquire) != s.epoch) s.epoch = 0;
  return s;
}

std::uint32_t BridgeReader::read(std::uint64_t expectEpoch, std::uint64_t pos, std::uint32_t frames, float* dst,
                                 std::uint32_t& channelsOut) const noexcept {
  channelsOut = 0;
  if (!h_ || expectEpoch == 0) return 0;
  if (h_->writerEpoch.load(std::memory_order_acquire) != expectEpoch) return 0;
  const std::uint64_t w = h_->writeFrames.load(std::memory_order_acquire);
  if (pos >= w) return 0;
  std::uint64_t avail = w - pos;
  if (avail > kCapacityFrames - kGuardFrames) return 0;  // 已被覆寫（讀取者落後太多）
  const std::uint32_t n = static_cast<std::uint32_t>(std::min<std::uint64_t>(avail, frames));
  for (std::uint32_t i = 0; i < n; ++i) {
    const float* src = data_ + static_cast<std::size_t>((pos + i) & kMask) * kMaxChannels;
    dst[2 * i] = src[0];
    dst[2 * i + 1] = src[1];
  }
  std::atomic_thread_fence(std::memory_order_acquire);
  // 讀完再確認：這段期間寫入者沒有繞一圈蓋過來，也沒有換人
  const std::uint64_t w2 = h_->writeFrames.load(std::memory_order_acquire);
  if (h_->writerEpoch.load(std::memory_order_acquire) != expectEpoch) return 0;
  if (w2 - pos > kCapacityFrames - kGuardFrames) return 0;
  channelsOut = h_->channels.load(std::memory_order_relaxed);
  return n;
}

bool BridgeReader::claimSlot(std::uint64_t nowNs) {
  if (!h_) return false;
  if (slot_) return true;
  if (!owner_) owner_ = randomNonZero64();
  // 先找空的，再找心跳超過 5 秒的（讀取者當掉留下的）
  for (int pass = 0; pass < 2; ++pass) {
    for (auto& s : h_->readers) {
      std::uint64_t cur = s.owner.load(std::memory_order_acquire);
      const bool stale = cur != 0 && nowNs > s.heartbeatNs.load(std::memory_order_acquire) + 5000000000ull;
      if ((pass == 0 && cur == 0) || (pass == 1 && stale)) {
        if (s.owner.compare_exchange_strong(cur, owner_, std::memory_order_acq_rel)) {
          s.heartbeatNs.store(nowNs, std::memory_order_release);
          s.pid.store(currentPid(), std::memory_order_relaxed);
          s.failoversTotal.store(0, std::memory_order_relaxed);
          s.returnsTotal.store(0, std::memory_order_relaxed);
          s.underruns.store(0, std::memory_order_relaxed);
          slot_ = &s;
          return true;
        }
      }
    }
  }
  return false;
}

void BridgeReader::releaseSlot() {
  if (slot_) {
    std::uint64_t me = owner_;
    slot_->owner.compare_exchange_strong(me, 0, std::memory_order_acq_rel);
  }
  slot_ = nullptr;
}

void BridgeReader::publishHeartbeat(std::uint64_t nowNs) noexcept {
  if (!slot_) return;
  // 若被別人回收（我們卡太久），放棄這個槽位，下次重新 claim
  if (slot_->owner.load(std::memory_order_acquire) != owner_) {
    slot_ = nullptr;
    return;
  }
  slot_->heartbeatNs.store(nowNs, std::memory_order_release);
}

}}  // namespace es::bridge
