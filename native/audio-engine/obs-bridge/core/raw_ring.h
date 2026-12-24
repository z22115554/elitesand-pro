// SPDX-License-Identifier: MPL-2.0
// 備援麥克風（使用者既有的 OBS 來源）的音訊環形緩衝。
// push() 在 OBS 該來源的音訊執行緒（audio capture callback）被呼叫；其他方法在外掛的輸出執行緒。
// 兩個執行緒之間用一把短鎖（OBS 端本來就在這條路上持鎖呼叫回呼，不是即時音訊執行緒）。
#pragma once

#include <cstdint>
#include <mutex>
#include <vector>

namespace es { namespace bridge {

class RawRing {
 public:
  explicit RawRing(std::uint32_t capacityFrames = 1u << 17);  // 48 kHz 約 2.7 秒

  void reset();
  // planes：OBS 的平面格式（每個聲道一個指標）；channels 取前兩個，其餘捨棄
  void push(const float* const* planes, std::uint32_t channels, std::uint32_t frames, std::uint64_t tsNs, bool muted,
            float volume);

  struct State {
    std::uint64_t writeIndex = 0;   // 累計 frame 數
    std::uint64_t anchorIndex = 0;  // 最新封包第一個 frame 的編號
    std::uint64_t anchorNs = 0;     // 該封包的時間戳（擷取時間）
    std::uint64_t lastPacketNs = 0; // 收到最新封包時的「現在」時間（呼叫者給的）
    bool lastMuted = false;         // 最新封包的 muted（含按住靜音／按住說話／停用）
    // 同一 generation 內已完成的靜音→解除，不能因兩個封包都在輸出執行緒讀取前抵達而遺失。
    std::uint64_t muteReleases = 0;
    std::uint64_t lastMuteReleaseNs = 0; // 第一次收到解除靜音封包的單調時鐘
    std::uint64_t packets = 0;
    std::uint64_t generation = 0;   // reset() 次數
  };
  State state() const;
  // 讀 [pos, pos+frames) 到 dst（交錯 2 聲道）；回傳有效 frame 數（不足的部分填 0）
  std::uint32_t read(std::uint64_t pos, std::uint32_t frames, float* dst) const;
  // 呼叫者提供的「收到封包的現在時間」來源（預設＝封包時間戳）；測試可以改
  void setArrivalClock(std::uint64_t (*fn)(void*), void* ctx) {
    clockFn_ = fn;
    clockCtx_ = ctx;
  }

 private:
  mutable std::mutex m_;
  std::vector<float> buf_;  // 交錯 2 聲道
  std::uint32_t cap_;
  State st_;
  std::uint64_t (*clockFn_)(void*) = nullptr;
  void* clockCtx_ = nullptr;
};

}}  // namespace es::bridge
