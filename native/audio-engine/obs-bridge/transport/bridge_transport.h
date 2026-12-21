// SPDX-License-Identifier: MPL-2.0
// 共享記憶體兩端：BridgeWriter（引擎）與 BridgeReader（OBS 外掛）。
// write()／read() 不配置記憶體、不上鎖、不做系統呼叫，可以在音訊執行緒用。
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "bridge_layout.h"
#include "shm_region.h"

namespace es { namespace bridge {

struct ReaderInfo {
  std::uint64_t owner = 0;
  std::uint64_t pid = 0;
  double ageMs = 0.0;
  std::uint32_t wantRate = 0, path = 0, state = 0, reason = 0, failuresRecent = 0, stableNeededMs = 0, muteIntent = 0;
  std::uint64_t failoversTotal = 0, returnsTotal = 0, underruns = 0;
  double alignMs = 0.0;
};

class BridgeWriter {
 public:
  ~BridgeWriter();
  // 取得頻道的寫入權並初始化一個新的 epoch。error = "writer_busy" 表示另一個引擎在用。
  bool open(const std::string& channel, std::uint32_t sampleRate, std::uint32_t channels, std::uint32_t blockFrames,
            std::string& error);
  // clean = 正常結束（讀取者據此不再自動切回）；寫入者旗標清掉、epoch 歸 0
  void close(bool clean);
  bool isOpen() const noexcept { return h_ != nullptr; }

  // ---- 音訊執行緒 ----
  // 寫 frames 個交錯樣本；captureNs = 第一個 frame 的估計擷取時間（單調時鐘）
  void write(const float* interleaved, std::uint32_t frames, std::uint64_t captureNs) noexcept;

  // ---- 控制執行緒 ----
  void heartbeat(std::uint64_t nowNs) noexcept;
  void setStatus(std::uint64_t bits) noexcept;
  std::uint64_t status() const noexcept;
  void setArm(std::uint32_t state, std::uint64_t token) noexcept;
  void setLatencyNs(std::int64_t ns) noexcept;
  void addDiscontinuity() noexcept;
  void setEngineXruns(std::uint64_t n) noexcept;
  std::uint64_t epoch() const noexcept;
  std::uint64_t framesWritten() const noexcept;
  // 讀取者槽位（活著的 = 心跳在 maxAgeMs 內）
  std::vector<ReaderInfo> readers(std::uint64_t nowNs, double maxAgeMs = 2000.0) const;
  // 活著的讀取者要求的取樣率（多個不一致時取第一個；沒有則 0）
  std::uint32_t wantedRate(std::uint64_t nowNs) const;
  std::uint32_t sampleRate() const noexcept { return rate_; }
  std::uint32_t channels() const noexcept { return ch_; }

 private:
  ShmRegion region_;
  Header* h_ = nullptr;
  float* data_ = nullptr;
  std::uint32_t rate_ = 0, ch_ = 0;
};

struct BridgeSnapshot {
  bool attached = false;      // 映射成功且版面相容
  std::uint64_t epoch = 0;    // 0 = 沒有寫入者
  std::uint64_t pid = 0;
  std::uint64_t heartbeatNs = 0;
  std::uint64_t writeFrames = 0;
  std::uint64_t status = 0;
  std::uint32_t armState = 0;
  std::uint64_t armToken = 0;
  std::uint32_t sampleRate = 0, channels = 0;
  std::uint64_t anchorFrame = 0, anchorNs = 0;
  std::int64_t latencyNs = 0;
  std::uint64_t discontinuities = 0;
};

class BridgeReader {
 public:
  ~BridgeReader();
  // 開啟既有的頻道（不存在時回傳 false，可定期重試）；版本不相容也回傳 false
  bool open(const std::string& channel, std::string& error);
  void close();
  bool isOpen() const noexcept { return h_ != nullptr; }
  BridgeSnapshot snapshot() const noexcept;
  // 讀取絕對位置 [pos, pos+frames) 的交錯樣本到 dst（容量至少 frames × kMaxChannels）。
  // 回傳實際有效的 frame 數（資料還沒寫到、或已被覆寫的部分不算）。epoch 必須等於 expectEpoch。
  std::uint32_t read(std::uint64_t expectEpoch, std::uint64_t pos, std::uint32_t frames, float* dst,
                     std::uint32_t& channelsOut) const noexcept;
  // 槽位：claim 之後每個區塊 publish 一次
  bool claimSlot(std::uint64_t nowNs);
  void releaseSlot();
  ReaderSlot* slot() noexcept { return slot_; }
  void publishHeartbeat(std::uint64_t nowNs) noexcept;

 private:
  ShmRegion region_;
  Header* h_ = nullptr;
  const float* data_ = nullptr;
  ReaderSlot* slot_ = nullptr;
  std::uint64_t owner_ = 0;
};

}}  // namespace es::bridge
