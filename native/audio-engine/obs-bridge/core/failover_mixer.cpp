// SPDX-License-Identifier: MPL-2.0
#include "failover_mixer.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>

namespace es { namespace bridge {

namespace {
constexpr double kNsPerSec = 1e9;
double toDb(double energy) { return energy > 1e-12 ? 10.0 * std::log10(energy) : -120.0; }
}  // namespace

const char* FailoverMixer::stateName(MixState s) {
  switch (s) {
    case MixState::raw: return "raw";
    case MixState::toProcessed: return "to_processed";
    case MixState::processed: return "processed";
    case MixState::toRaw: return "to_raw";
  }
  return "unknown";
}

FailoverMixer::FailoverMixer(const MixerConfig& cfg) { setConfig(cfg); }

void FailoverMixer::setConfig(const MixerConfig& cfg) {
  cfg_ = cfg;
  cfg_.outChannels = std::max<std::uint32_t>(1, std::min<std::uint32_t>(2, cfg_.outChannels));
  cfg_.blockFrames = std::max<std::uint32_t>(16, cfg_.blockFrames);
  procBuf_.assign(static_cast<std::size_t>(cfg_.blockFrames + 2) * 2, 0.0f);
  rawBuf_.assign(static_cast<std::size_t>(cfg_.blockFrames + 2) * 2, 0.0f);
  started_ = false;
  procPosValid_ = rawPosValid_ = false;
  if (state_ != MixState::raw) {
    state_ = MixState::raw;
    procGain_ = 0.0f;
  }
}

std::int64_t FailoverMixer::nsToFrames(std::int64_t ns) const {
  return static_cast<std::int64_t>(std::floor(static_cast<double>(ns) * cfg_.rate / kNsPerSec));
}

bool FailoverMixer::due(std::uint64_t nowNs) {
  const std::uint64_t blockNs = static_cast<std::uint64_t>(cfg_.blockFrames * kNsPerSec / cfg_.rate);
  if (!started_) {
    started_ = true;
    outTs0_ = nowNs - blockNs;
    outFrames_ = 0;
    alignNs_ = static_cast<std::int64_t>(cfg_.initialAlignMs * 1e6);
  }
  const std::uint64_t outTs = outTs0_ + static_cast<std::uint64_t>(outFrames_ * kNsPerSec / cfg_.rate);
  return nowNs >= outTs + blockNs;
}

void FailoverMixer::clearLockout() {
  if (!armed_) return;
  lockedOut_ = false;
  failures_.clear();
}

void FailoverMixer::updateArm(const BridgeSnapshot& s, std::uint64_t now) {
  if (!s.attached) return;
  // 只相信活著的引擎：被強制結束的引擎留在共享記憶體裡的「已啟用」不算（例如 OBS 重開時）
  const bool live = s.epoch != 0 && s.heartbeatNs + static_cast<std::uint64_t>(cfg_.heartbeatTimeoutMs * 1e6) >= now;
  if (s.armState == kArmArmed && live) {
    if (!armed_ || s.armToken != armToken_) {
      armed_ = true;
      armToken_ = s.armToken;
      lockedOut_ = false;  // 每一次新的啟用都清掉之前的失敗紀錄
      failures_.clear();
    }
  } else if (s.armState == kArmDisarmed) {
    armed_ = false;
  }
  // kArmUnknown（剛重啟的引擎）：沿用記住的狀態
}

bool FailoverMixer::procHealthy(const BridgeSnapshot& s, std::uint64_t now, std::uint32_t& reason) const {
  reason = kRrNone;
  if (!s.attached || s.epoch == 0) {
    reason = (s.status & kStStopping) ? kRrStopping : kRrEngineGone;
    return false;
  }
  if (s.status & kStStopping) {
    reason = kRrStopping;
    return false;
  }
  if (s.heartbeatNs + static_cast<std::uint64_t>(cfg_.heartbeatTimeoutMs * 1e6) < now) {
    reason = kRrEngineGone;
    return false;
  }
  if (s.sampleRate != cfg_.rate) {
    reason = kRrRateMismatch;
    return false;
  }
  if (!(s.status & kStRunning) || !(s.status & kStDeliverable) || s.anchorNs == 0) {
    reason = kRrNotDeliverable;
    return false;
  }
  return true;
}

std::int64_t FailoverMixer::procIdealPos(const BridgeSnapshot& s, std::int64_t tC) const {
  return static_cast<std::int64_t>(s.anchorFrame) + nsToFrames(tC - static_cast<std::int64_t>(s.anchorNs));
}

std::int64_t FailoverMixer::rawIdealPos(const RawRing::State& r, std::int64_t tC) const {
  return static_cast<std::int64_t>(r.anchorIndex) + nsToFrames(tC - static_cast<std::int64_t>(r.anchorNs));
}

double FailoverMixer::stableNeeded() const {
  const std::size_t n = failures_.size();
  if (n == 0) return cfg_.stableMs[0];
  return cfg_.stableMs[std::min<std::size_t>(n - 1, 2)];
}

void FailoverMixer::recordFailure(std::uint64_t now) {
  failures_.push_back(now);
  const std::uint64_t win = static_cast<std::uint64_t>(cfg_.failureWindowMs * 1e6);
  while (!failures_.empty() && failures_.front() + win < now) failures_.pop_front();
  if (cfg_.lockoutCount > 0 && static_cast<int>(failures_.size()) >= cfg_.lockoutCount) lockedOut_ = true;
}

void FailoverMixer::beginFailover(std::uint64_t now, std::uint32_t reason, std::int64_t availFrames) {
  const bool fromProc = state_ == MixState::processed || state_ == MixState::toProcessed;
  if (!fromProc) return;
  const std::int64_t want = msToFrames(cfg_.xfadeToRawMs);
  xfadeLen_ = std::max<std::int64_t>(0, std::min(want, availFrames));
  xfadePos_ = 0;
  st_.lastXfadeMs = 1000.0 * static_cast<double>(xfadeLen_) / cfg_.rate;
  toRawStep_ = procGain_ / static_cast<float>(std::max<std::int64_t>(1, xfadeLen_));
  if (xfadeLen_ < 8) {
    procGain_ = 0.0f;
    state_ = MixState::raw;
    ++st_.hardCuts;
  } else {
    state_ = MixState::toRaw;
  }
  ++st_.failovers;
  st_.lastFailoverNs = now;
  st_.reason = reason;
  stableSince_ = 0;
  quietWaitStart_ = 0;
  // 正常關閉與手動切回備援不算失敗（不影響退避與鎖定）
  if (reason != kRrStopping && reason != kRrDisarmed) recordFailure(now);
}

std::int64_t FailoverMixer::alignNeeded(const BridgeSnapshot& s, const RawRing::State& r, std::uint64_t now,
                                        bool rawFresh) const {
  // 處理後路徑的落後＋儲備，與備援路徑的落後＋儲備，取大者
  const std::int64_t newestCap = static_cast<std::int64_t>(s.anchorNs) +
                                 static_cast<std::int64_t>((static_cast<double>(s.writeFrames) - s.anchorFrame) * kNsPerSec / cfg_.rate);
  std::int64_t need = static_cast<std::int64_t>(now) - newestCap + static_cast<std::int64_t>(cfg_.reserveMs * 1e6);
  if (rawFresh && r.anchorNs) {
    const std::int64_t rawNewest = static_cast<std::int64_t>(r.anchorNs) +
                                   static_cast<std::int64_t>((r.writeIndex - r.anchorIndex) * kNsPerSec / cfg_.rate);
    need = std::max(need, static_cast<std::int64_t>(now) - rawNewest + static_cast<std::int64_t>(cfg_.rawReserveMs * 1e6));
  }
  need = std::max<std::int64_t>(need, static_cast<std::int64_t>(cfg_.minAlignMs * 1e6));
  return std::min<std::int64_t>(need, static_cast<std::int64_t>(cfg_.maxAlignMs * 1e6));
}

std::uint32_t FailoverMixer::readProc(ProcessedFeed& feed, const BridgeSnapshot& s, std::int64_t ideal, float* dst) {
  const std::uint32_t n = cfg_.blockFrames;
  if (!procPosValid_ || ideal < 0) {
    procPos_ = static_cast<std::uint64_t>(std::max<std::int64_t>(0, ideal));
    procPosValid_ = true;
  }
  const std::int64_t err = static_cast<std::int64_t>(procPos_) - ideal;
  const std::int64_t slip = std::max<std::int64_t>(1, msToFrames(cfg_.slipThresholdMs));
  std::uint32_t want = n;
  if (std::llabs(err) > msToFrames(cfg_.jumpThresholdMs) && state_ == MixState::processed) {
    procPos_ = static_cast<std::uint64_t>(std::max<std::int64_t>(0, ideal));
    ++st_.jumps;
  } else if (state_ == MixState::processed && err > slip) {
    want = n - 1;  // 太前面：少讀一個，最後一個樣本重複
    ++st_.slips;
  } else if (state_ == MixState::processed && err < -slip) {
    want = n + 1;  // 太後面：多讀一個，丟掉中間一個
    ++st_.slips;
  }
  std::uint32_t ch = 0;
  float* tmp = dst;
  const std::uint32_t got = feed.read(s.epoch, procPos_, want, tmp, ch);
  if (ch == 1)
    for (std::uint32_t i = 0; i < got; ++i) tmp[2 * i + 1] = tmp[2 * i];
  procPos_ += got;
  if (got < want) {
    for (std::uint32_t i = got; i < n + 1; ++i) dst[2 * i] = dst[2 * i + 1] = 0.0f;
    return std::min(got, n);
  }
  if (want == n - 1) {
    dst[2 * (n - 1)] = dst[2 * (n - 2)];
    dst[2 * (n - 1) + 1] = dst[2 * (n - 2) + 1];
  } else if (want == n + 1) {
    const std::uint32_t mid = n / 2;
    for (std::uint32_t i = mid; i < n; ++i) {
      dst[2 * i] = dst[2 * (i + 1)];
      dst[2 * i + 1] = dst[2 * (i + 1) + 1];
    }
  }
  return n;
}

std::uint32_t FailoverMixer::readRaw(const RawRing& raw, const RawRing::State& r, std::int64_t ideal, float* dst) {
  const std::uint32_t n = cfg_.blockFrames;
  if (ideal < 0) {
    // 備援來源剛開始送：這個內容時間還沒有資料
    rawPosValid_ = false;
    std::fill(dst, dst + 2 * static_cast<std::size_t>(n), 0.0f);
    return 0;
  }
  // 走處理後人聲時備援路徑聽不到：游標直接放在理想位置，切換時就是精確對齊的
  if (!rawPosValid_ || r.generation != rawGen_ || state_ == MixState::processed) {
    rawGen_ = r.generation;
    rawPos_ = static_cast<std::uint64_t>(ideal);
    rawPosValid_ = true;
  }
  const std::int64_t err = static_cast<std::int64_t>(rawPos_) - ideal;
  // 備援來源的時間戳來自 OBS（各裝置抖動不同），門檻放寬到 3 ms
  const std::int64_t slip = std::max<std::int64_t>(1, msToFrames(3.0));
  std::uint32_t want = n;
  if (std::llabs(err) > msToFrames(60.0)) {
    rawPos_ = static_cast<std::uint64_t>(std::max<std::int64_t>(0, ideal));
  } else if (err > slip) {
    want = n - 1;
  } else if (err < -slip) {
    want = n + 1;
  }
  const std::uint32_t got = raw.read(rawPos_, want, dst);
  rawPos_ += want;  // 缺資料時也照樣前進（時間不等人）
  const std::uint32_t valid = got == want ? n : std::min(got, n);
  if (want == n - 1) {
    dst[2 * (n - 1)] = dst[2 * (n - 2)];
    dst[2 * (n - 1) + 1] = dst[2 * (n - 2) + 1];
  } else if (want == n + 1) {
    for (std::uint32_t i = n / 2; i < n; ++i) {
      dst[2 * i] = dst[2 * (i + 1)];
      dst[2 * i + 1] = dst[2 * (i + 1) + 1];
    }
  }
  return valid;
}

std::uint64_t FailoverMixer::process(std::uint64_t now, ProcessedFeed& feed, RawRing& raw, const ExternalIntent& ext,
                                     float* const* out) {
  const std::uint32_t n = cfg_.blockFrames;
  const std::uint64_t blockNs = static_cast<std::uint64_t>(n * kNsPerSec / cfg_.rate);
  if (!started_) due(now);
  std::uint64_t outTs = outTs0_ + static_cast<std::uint64_t>(outFrames_ * kNsPerSec / cfg_.rate);
  if (outTs + blockNs + 200000000ull < now) {
    // 輸出執行緒被耽擱太久：時間軸重新對到現在（內容會跳，記錄起來）
    outTs0_ = now - blockNs;
    outFrames_ = 0;
    outTs = outTs0_;
    ++st_.jumps;
  }

  // ---- 處理後人聲的狀態 ----
  const BridgeSnapshot s = feed.snapshot();
  bool epochChanged = false;
  if (s.epoch != epoch_) {
    epochChanged = epoch_ != 0 || s.epoch == 0;
    epoch_ = s.epoch;
    procPosValid_ = false;
    discBase_ = s.discontinuities;
    lastW_ = s.writeFrames;
    lastWChangeNs_ = now;
    stableSince_ = 0;
  }
  if (s.writeFrames != lastW_) {
    lastW_ = s.writeFrames;
    lastWChangeNs_ = now;
    st_.lastWriterProgressNs = now;
  }
  updateArm(s, now);
  // 只相信活著的引擎回報的靜音狀態（被強制結束的引擎留下的舊旗標不算）
  const bool writerLive = s.epoch != 0 && s.heartbeatNs + static_cast<std::uint64_t>(cfg_.heartbeatTimeoutMs * 1e6) >= now;
  if (writerLive && (s.status & kStMuteKnown)) engineMuteLatched_ = (s.status & kStUserMuted) != 0;

  // ---- 備援與靜音意圖 ----
  const RawRing::State r = raw.state();
  const bool rawFresh = ext.backupConfigured && r.packets > 0 && now < r.lastPacketNs + static_cast<std::uint64_t>(cfg_.rawStaleMs * 1e6);
  // 沒有新封包不代表使用者放開了按住說話／按住靜音，所以維持最後的旗標；重新綁定由 RawRing::reset 清除。
  // 沒開這兩種按鍵時，靜音與停用都由 backupMuted 直接得知：封包停了（例如麥克風被獨佔）仍要能解除靜音。
  const bool packetMuted = ext.backupConfigured && r.packets > 0 && r.lastMuted && (rawFresh || ext.backupPushKeys);
  muteActiveNow_ = (ext.backupConfigured && ext.backupMuted) || packetMuted || engineMuteLatched_;
  // 靜音期間（含「看到解除」的這一刻之前）擷取的內容一律不放出
  if (muteActiveNow_ || wasMuted_) mutedUntilNs_ = std::max(mutedUntilNs_, now);
  wasMuted_ = muteActiveNow_;
  // 輸出執行緒可能漏看整次封包靜音（例如排程暫停時 PTT 放開又按下）。
  // 保留目前來源真正解除靜音的時間，而不是把它延長到現在或套用到下一個來源。
  const bool newPacketRelease = ext.backupConfigured && r.muteReleases > 0 &&
                                (r.generation != muteRawGeneration_ || r.muteReleases != seenMuteReleases_);
  muteRawGeneration_ = r.generation;
  seenMuteReleases_ = r.muteReleases;
  if (newPacketRelease) mutedUntilNs_ = std::max(mutedUntilNs_, r.lastMuteReleaseNs);

  std::uint32_t why = kRrNone;
  const bool healthy = procHealthy(s, now, why);

  // 備援來源的延遲比目前的對齊長：只在走原始麥克風時立刻加長（處理後路徑上不動）
  if (rawFresh && state_ == MixState::raw && r.anchorNs) {
    const std::int64_t rawLag = static_cast<std::int64_t>(now) - static_cast<std::int64_t>(r.anchorNs) -
                                static_cast<std::int64_t>((r.writeIndex - r.anchorIndex) * kNsPerSec / cfg_.rate);
    const std::int64_t need = rawLag + static_cast<std::int64_t>(cfg_.rawReserveMs * 1e6);
    if (need > alignNs_) {
      alignNs_ = std::min<std::int64_t>(need, static_cast<std::int64_t>(cfg_.maxAlignMs * 1e6));
      rawPosValid_ = false;
    }
  }
  std::int64_t tC = static_cast<std::int64_t>(outTs) - alignNs_;

  // ---- 狀態機 ----
  if (state_ == MixState::processed || state_ == MixState::toProcessed) {
    if (!healthy || epochChanged || !armed_) {
      const std::int64_t avail = epochChanged ? 0 : static_cast<std::int64_t>(s.writeFrames) - static_cast<std::int64_t>(procPos_);
      const auto reason = epochChanged ? kRrWriterChanged : (!healthy ? why : kRrDisarmed);
      beginFailover(now, reason, avail);
    } else {
      const std::int64_t avail = static_cast<std::int64_t>(s.writeFrames) - static_cast<std::int64_t>(procPos_);
      const bool stalled = now > lastWChangeNs_ + static_cast<std::uint64_t>(cfg_.stallMs * 1e6);
      if (stalled && avail < static_cast<std::int64_t>(n) + msToFrames(cfg_.xfadeToRawMs)) {
        beginFailover(now, kRrUnderrun, avail);
      }
    }
  } else if (state_ == MixState::toRaw && epochChanged) {
    procGain_ = 0.0f;
    state_ = MixState::raw;
  }

  if (state_ == MixState::raw) {
    // 連續健康計時（與是否已啟用無關：啟用一個已經穩定的引擎，不必再等）
    // 對齊長短在切回的那一刻才重新計算，這裡只看引擎本身是否健康
    bool ok = healthy && !epochChanged;
    if (s.discontinuities != discBase_) {
      discBase_ = s.discontinuities;
      ok = false;
    }
    if (now > lastWChangeNs_ + static_cast<std::uint64_t>(cfg_.stallMs * 4e6)) ok = false;
    if (!ok) {
      stableSince_ = 0;
      quietWaitStart_ = 0;
    } else if (stableSince_ == 0) {
      stableSince_ = now;
    }
    st_.stableForMs = stableSince_ ? (now - stableSince_) / 1e6 : 0.0;
    // 走原始麥克風、引擎健康、而且正好是空檔：先把對齊調到位（空檔裡內容跳一下聽不到），
    // 之後切回時就不必在有聲音的地方跳
    // 不會切回處理後人聲的時候（未啟用、鎖定、引擎不健康），對齊只需要照顧原始路徑：
    // 空檔時縮回原始路徑需要的長度，避免停在原始麥克風時還多背著處理後路徑的延遲
    const bool procWanted = ok && armed_ && !lockedOut_;
    if (rawFresh && (quietRunMs_ >= cfg_.quietWindowMs || muteActiveNow_)) {
      std::int64_t need;
      if (procWanted) {
        need = alignNeeded(s, r, now, rawFresh);
      } else {
        const std::int64_t rawNewest = static_cast<std::int64_t>(r.anchorNs) +
                                       static_cast<std::int64_t>((r.writeIndex - r.anchorIndex) * kNsPerSec / cfg_.rate);
        need = static_cast<std::int64_t>(now) - rawNewest + static_cast<std::int64_t>(cfg_.rawReserveMs * 1e6);
        need = std::max<std::int64_t>(need, static_cast<std::int64_t>(cfg_.minAlignMs * 1e6));
        need = std::min<std::int64_t>(need, static_cast<std::int64_t>(cfg_.maxAlignMs * 1e6));
      }
      if (std::llabs(need - alignNs_) > 2000000) {
        alignNs_ = need;
        rawPosValid_ = false;
        tC = static_cast<std::int64_t>(outTs) - alignNs_;
      }
    }
    if (stableSince_ && armed_ && !lockedOut_ && st_.stableForMs >= stableNeeded()) {
      if (quietWaitStart_ == 0) quietWaitStart_ = now;
      const bool quiet = quietRunMs_ >= cfg_.quietWindowMs || muteActiveNow_ || !rawFresh;
      if (quiet || now >= quietWaitStart_ + static_cast<std::uint64_t>(cfg_.quietWaitMs * 1e6)) {
        const std::int64_t need = alignNeeded(s, r, now, rawFresh);
        if (alignNs_ < need || alignNs_ > need + static_cast<std::int64_t>(cfg_.realignSlackMs * 1e6)) {
          alignNs_ = need;
          rawPosValid_ = false;  // 空檔裡重新對齊備援路徑
          tC = static_cast<std::int64_t>(outTs) - alignNs_;
        }
        const std::int64_t ideal = procIdealPos(s, tC);
        if (ideal >= 0 && static_cast<std::int64_t>(s.writeFrames) - ideal >= static_cast<std::int64_t>(n) + msToFrames(cfg_.xfadeToProcMs)) {
          procPos_ = static_cast<std::uint64_t>(ideal);
          procPosValid_ = true;
          state_ = MixState::toProcessed;
          xfadeLen_ = std::max<std::int64_t>(1, msToFrames(cfg_.xfadeToProcMs));
          xfadePos_ = 0;
          quietWaitStart_ = 0;
        }
      }
    }
  }

  // ---- 讀資料 ----
  std::uint32_t gotProc = 0;
  if (state_ != MixState::raw) {
    gotProc = readProc(feed, s, procIdealPos(s, tC), procBuf_.data());
    if (gotProc < n) {
      ++st_.procUnderruns;
      if (state_ == MixState::processed || state_ == MixState::toProcessed) beginFailover(now, kRrUnderrun, gotProc);
    }
  } else {
    procPosValid_ = false;
  }
  std::uint32_t gotRaw = 0;
  if (rawFresh) {
    gotRaw = readRaw(raw, r, rawIdealPos(r, tC), rawBuf_.data());
    if (gotRaw < n) ++st_.rawGapBlocks;
  } else {
    std::fill(rawBuf_.begin(), rawBuf_.end(), 0.0f);
    rawPosValid_ = false;
  }

  // ---- 混音 ----
  const bool contentMuted = tC < static_cast<std::int64_t>(mutedUntilNs_);
  // 解除已發生時，舊的禁止播出內容不可再以 5 ms 淡出方式漏出；
  // 正常「現在按下靜音」的淡出不變。
  if (contentMuted && (!muteActiveNow_ || newPacketRelease)) gate_ = 0.0f;
  const float gateTarget = (muteActiveNow_ || contentMuted) ? 0.0f : 1.0f;
  const float gateDown = 1.0f / std::max<float>(1.0f, static_cast<float>(msToFrames(cfg_.muteFadeMs)));
  const float gateUp = 1.0f / std::max<float>(1.0f, static_cast<float>(msToFrames(cfg_.unmuteFadeMs)));
  float stepToProc = 1.0f / static_cast<float>(std::max<std::int64_t>(1, msToFrames(cfg_.xfadeToProcMs)));
  const float stepToRaw = toRawStep_;
  double energy = 0.0;
  float* outL = out[0];
  float* outR = cfg_.outChannels > 1 ? out[1] : nullptr;
  for (std::uint32_t i = 0; i < n; ++i) {
    if (state_ == MixState::toProcessed) {
      procGain_ = std::min(1.0f, procGain_ + stepToProc);
    } else if (state_ == MixState::toRaw) {
      procGain_ = std::max(0.0f, procGain_ - stepToRaw);
      ++xfadePos_;
    } else if (state_ == MixState::processed) {
      procGain_ = 1.0f;
    } else {
      procGain_ = 0.0f;
    }
    if (i >= gotProc) procGain_ = 0.0f;
    if (gate_ > gateTarget) gate_ = std::max(gateTarget, gate_ - gateDown);
    else if (gate_ < gateTarget) gate_ = std::min(gateTarget, gate_ + gateUp);
    const float p = procGain_, q = 1.0f - procGain_;
    const float rl = rawBuf_[2 * i], rr = rawBuf_[2 * i + 1];
    energy += 0.5 * (static_cast<double>(rl) * rl + static_cast<double>(rr) * rr);
    const float l = gate_ * (p * procBuf_[2 * i] + q * rl);
    const float rgt = gate_ * (p * procBuf_[2 * i + 1] + q * rr);
    if (outR) {
      outL[i] = l;
      outR[i] = rgt;
    } else {
      outL[i] = 0.5f * (l + rgt);
    }
  }
  if (state_ == MixState::toProcessed && procGain_ >= 1.0f) {
    state_ = MixState::processed;
    ++st_.returns;
  } else if (state_ == MixState::toRaw && procGain_ <= 0.0f) {
    state_ = MixState::raw;
  } else if ((state_ == MixState::toRaw || state_ == MixState::toProcessed) && gotProc < n) {
    state_ = MixState::raw;
    procGain_ = 0.0f;
  }
  // 備援來源每個區塊的能量；連續低於門檻多久＝空檔長度
  rawLevel_ = energy / n;
  if (toDb(rawLevel_) < cfg_.quietDb) quietRunMs_ += 1000.0 * n / cfg_.rate;
  else quietRunMs_ = 0.0;

  // ---- 統計 ----
  st_.state = state_;
  st_.armed = armed_;
  st_.lockedOut = lockedOut_;
  st_.engineMuteLatched = engineMuteLatched_;
  st_.muteGate = gateTarget == 0.0f;
  st_.alignMs = alignNs_ / 1e6;
  st_.stableNeededMs = stableNeeded();
  {
    const std::uint64_t win = static_cast<std::uint64_t>(cfg_.failureWindowMs * 1e6);
    while (!failures_.empty() && failures_.front() + win < now) failures_.pop_front();
    st_.failuresRecent = static_cast<int>(failures_.size());
  }
  st_.rawLevelDb = toDb(rawLevel_);
  st_.procAheadMs = s.epoch ? 1000.0 * (static_cast<double>(s.writeFrames) - static_cast<double>(procIdealPos(s, tC))) / cfg_.rate : 0.0;
  if (lockedOut_ && state_ == MixState::raw) {
    st_.readerState = kRsLockedOut;
    st_.reason = kRrLockout;
  } else if (state_ == MixState::processed || state_ == MixState::toProcessed) {
    st_.readerState = kRsProcessed;
  } else if (!ext.backupConfigured) {
    st_.readerState = kRsNoBackup;
  } else if (!armed_) {
    st_.readerState = kRsIdle;
  } else if (quietWaitStart_) {
    st_.readerState = kRsWaitingQuiet;
  } else {
    st_.readerState = kRsWaitingStable;
  }
  outFrames_ += n;
  return outTs;
}

}}  // namespace es::bridge
