// SPDX-License-Identifier: MPL-2.0
// 處理鏈宿主：串接多個 es::dsp::Processor。
//  - 組裝（addSlot）與 prepare 在控制執行緒，可配置。
//  - 參數：控制執行緒呼叫 setParam()，訊息經 SPSC 無鎖佇列交給音訊執行緒，
//    在下一個區塊開頭以 ParamBinding::apply 套用到處理器（處理器本身只會被單一執行緒碰到）。
//  - 旁通：逐個旁通與整鏈旁通都是 atomic 旗標，音訊執行緒以 10 ms 交叉淡化切換；
//    乾聲經過與該處理器回報延遲相同的延遲線，切換前後時間軸不跳動。
#pragma once

#include <atomic>
#include <memory>
#include <string>
#include <vector>

#include "../dsp/processor.h"
#include "smoother.h"
#include "spsc.h"

namespace es { namespace engine {

// 參數綁定：apply 會在音訊執行緒、兩個 process() 之間被呼叫，必須即時安全。
struct ParamBinding {
  const char* id;
  float minValue;
  float maxValue;
  float defaultValue;
  void (*apply)(dsp::Processor& p, float value) noexcept;
};

class ProcessorChain {
 public:
  static constexpr int kMaxSlots = 16;
  static constexpr int kMaxParamsPerSlot = 32;
  static constexpr double kBypassFadeSeconds = 0.010;

  ProcessorChain() = default;
  ProcessorChain(const ProcessorChain&) = delete;
  ProcessorChain& operator=(const ProcessorChain&) = delete;

  // ---- 控制執行緒（prepare 前）----
  // 回傳 slot 索引；超過上限回傳 -1。
  int addSlot(const std::string& id, std::unique_ptr<dsp::Processor> processor,
              std::vector<ParamBinding> params = {});

  // ---- 控制執行緒（可配置）----
  void prepare(const dsp::ProcessSpec& spec);
  bool prepared() const noexcept { return prepared_; }

  // ---- 控制執行緒（prepare 後任何時候，無鎖）----
  enum class SetResult { ok, badSlot, badParam, badValue, queueFull };
  SetResult setParam(int slot, int param, float value) noexcept;
  bool setSlotBypass(int slot, bool bypass) noexcept;
  void setChainBypass(bool bypass) noexcept { chainBypass_.store(bypass, std::memory_order_release); }

  // ---- 查詢（控制執行緒）----
  int slotCount() const noexcept { return static_cast<int>(slots_.size()); }
  const std::string& slotId(int slot) const { return slots_[static_cast<std::size_t>(slot)]->id; }
  const std::vector<ParamBinding>& slotParams(int slot) const { return slots_[static_cast<std::size_t>(slot)]->params; }
  float paramValue(int slot, int param) const { return slots_[static_cast<std::size_t>(slot)]->values[static_cast<std::size_t>(param)]; }
  bool slotBypassed(int slot) const noexcept { return slots_[static_cast<std::size_t>(slot)]->bypass.load(std::memory_order_acquire); }
  bool chainBypassed() const noexcept { return chainBypass_.load(std::memory_order_acquire); }
  int findSlot(const std::string& id) const noexcept;
  int findParam(int slot, const std::string& id) const noexcept;
  int latencyFrames() const noexcept { return totalLatency_; }
  dsp::Processor* processor(int slot) const noexcept { return slots_[static_cast<std::size_t>(slot)]->proc.get(); }

  // ---- 音訊執行緒 ----
  void process(float* const* ch, int numChannels, int numFrames) noexcept;
  void reset() noexcept;  // 清所有處理器狀態與延遲線（例如故障淡出完成後）

 private:
  struct DelayLine {
    std::vector<float> buf;  // channels * length
    int length = 0;
    int pos = 0;
    void prepare(int channels, int len);
    void clear() noexcept;
    // 把 io 的內容推入並以延遲 length 的輸出取代（length 0 = 不延遲）
    void processInPlace(float* const* io, int channels, int frames) noexcept;
  };
  struct Slot {
    std::string id;
    std::unique_ptr<dsp::Processor> proc;
    std::vector<ParamBinding> params;
    std::vector<float> values;  // 控制端快取
    std::atomic<bool> bypass{false};
    LinearSmoother wet;
    bool needsReset = false;
    int latency = 0;
    DelayLine dryDelay;
  };
  struct ParamMsg {
    int slot;
    int param;
    float value;
  };

  void processBlock(float* const* ch, int numChannels, int numFrames) noexcept;
  void runSlots(float* const* ch, int numChannels, int numFrames) noexcept;
  void resetAllSlots() noexcept;

  std::vector<std::unique_ptr<Slot>> slots_;
  SpscRing<ParamMsg> paramQueue_;
  std::atomic<bool> chainBypass_{false};
  LinearSmoother chainWet_;
  bool chainNeedsReset_ = false;
  DelayLine chainDryDelay_;
  // 兩組乾聲暫存：整鏈層與單一 slot 層各一組，巢狀交叉淡化時互不覆蓋
  std::vector<float> chainScratch_, slotScratch_;  // channels * maxBlock
  std::vector<float*> chainPtrs_, slotPtrs_;
  int channels_ = 0;
  int maxBlock_ = 0;
  int totalLatency_ = 0;
  bool prepared_ = false;
};

}}  // namespace es::engine
