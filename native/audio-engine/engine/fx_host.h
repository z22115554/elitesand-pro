// SPDX-License-Identifier: MPL-2.0
// 效果鏈宿主：把 L2 的 es::dsp::VocalChain 接進引擎的音訊執行緒。
//
// 一個 FxBundle = 一條已建好、已 prepare 的效果鏈（加上監聽用的「只送殘響」副本）。
// 結構性改變（換預設組的結構、開關降噪這種有延遲的效果）時，控制執行緒建一個新的 bundle，
// 用 swap() 交給音訊執行緒；音訊執行緒在區塊邊界接手：
//   - 先暖機：新鏈在背景跟著跑 150 ms（輸出丟掉），讓動態處理與殘響的狀態接近穩態，避免冷啟動的音量突起。
//   - 新舊延遲相同：兩條鏈並行 20 ms 交叉淡化（沒有空檔）。
//   - 新舊延遲不同：舊鏈 10 ms 淡出到 0 → 在 0 的瞬間交換（時間軸跳動被藏在 0 裡）→ 新鏈 10 ms 淡入。
//     兩種都沒有不連續的樣本，所以不會爆音。
// 交換完的舊 bundle 經 retired 信箱還給控制執行緒刪除（音訊執行緒從不釋放記憶體）。
//
// 整鏈旁通：鏈照常運算（保持狀態），輸出以 10 ms 交叉淡化換成「延遲對齊」的乾聲，
// 所以旁通前後的時間軸不跳動、也聽得出處理前後的差別。
//
// 執行緒：
//   - prepare／build／swap／collect／settle：控制執行緒。
//   - process：音訊執行緒（不配置、不上鎖、不做 I/O）。
//   - reset：音訊執行緒或監聽已交出效果鏈時的控制執行緒，兩者互斥。
//   - setChainBypass、latencyFrames、busy：任何執行緒（atomic）。
#pragma once

#include <atomic>
#include <memory>
#include <string>
#include <vector>

#include "../dsp/chain.h"
#include "../dsp/processor.h"
#include "smoother.h"

namespace es { namespace engine {

struct FxBundle {
  dsp::VocalChain chain;
  int reverbNode = -1;                  // 鏈中殘響的位置（只送殘響要從它的輸入取訊號）
  dsp::Reverb* reverb() noexcept {
    return reverbNode < 0 ? nullptr : static_cast<dsp::Reverb*>(&chain.node(static_cast<std::size_t>(reverbNode)));
  }
  std::unique_ptr<dsp::Reverb> wetSend; // 監聽用：與鏈中殘響同參數、只輸出濕聲的副本
  std::atomic<float> wetSendTarget{0.0f};  // 鏈中殘響開啟 = 1，關閉 = 0（控制端寫）
  LinearSmoother wetGain;                  // 音訊端
  int latency = 0;
  bool prepared = false;
};

class FxHost {
 public:
  static constexpr int kMaxLatencyFrames = 8192;
  static constexpr double kXfadeSeconds = 0.020;
  static constexpr double kDipSeconds = 0.010;
  static constexpr double kBypassSeconds = 0.010;
  // 新鏈先在背景跑這麼久（輸出丟掉），讓壓縮器包絡、殘響尾巴等狀態「熱起來」再交叉淡化
  static constexpr double kWarmSeconds = 0.150;

  FxHost();
  ~FxHost();
  FxHost(const FxHost&) = delete;
  FxHost& operator=(const FxHost&) = delete;

  // ---- 控制執行緒 ----
  // 依實際格式配置暫存（音訊執行緒必須沒有在跑）；已安裝的 bundle 也重新 prepare。
  void prepare(const dsp::ProcessSpec& spec);
  bool preparedSpec(dsp::ProcessSpec& out) const;
  // 從 preset 建一個 bundle（不 prepare）。wetSend = true 時另建只送殘響的副本。
  static std::unique_ptr<FxBundle> build(const dsp::Preset& preset, bool wetSend, std::string* error);
  // 交出新的 bundle。audioRunning = false 時立刻安裝（刪掉舊的）；true 時在下一個區塊邊界交換。
  // 前一次交換還沒結束時回傳 false（bundle 原封不動留在呼叫端，稍後再試）。
  bool swap(std::unique_ptr<FxBundle>& bundle, bool audioRunning);
  // 收回音訊執行緒交還的舊 bundle（每個控制迴圈呼叫）
  void collect();
  // 音訊執行緒已停止：完成任何進行中的交換、收回所有 bundle
  void settle();
  bool busy() const noexcept;
  // 控制端看到的「目前」bundle（最後一次交出的那個；可能還在等音訊執行緒接手）
  FxBundle* current() noexcept { return controlCurrent_; }
  void setChainBypass(bool b) noexcept { bypass_.store(b, std::memory_order_release); }
  bool chainBypassed() const noexcept { return bypass_.load(std::memory_order_acquire); }
  // 音訊端實際使用中的延遲（frames）
  int latencyFrames() const noexcept { return activeLatency_.load(std::memory_order_acquire); }
  std::uint64_t swapsCompleted() const noexcept { return swaps_.load(std::memory_order_acquire); }

  // ---- 音訊執行緒 ----
  // io：原地處理；wetOut：非 nullptr 時寫入「只送殘響」（與 io 同聲道數）
  void process(float* const* io, int nch, int n, float* const* wetOut) noexcept;
  // 耳機的處理聲與殘響都已淡到 0。僅音訊執行緒呼叫，仍須接收控制端換鏈。
  void skipSilentMonitor() noexcept;
  void reset() noexcept;

 private:
  enum class Phase { idle, warm, xfade, dipOut, dipIn };
  void runBundle(FxBundle* b, float* const* io, int nch, int n, float* const* wet) noexcept;
  void prepareBundle(FxBundle& b);
  void activateNext() noexcept;

  dsp::ProcessSpec spec_{48000.0, 512, 1};
  bool hasSpec_ = false;
  // 所有權：控制端持有 owned_ 裡的 bundle；音訊端只拿指標
  std::vector<std::unique_ptr<FxBundle>> owned_;
  FxBundle* controlCurrent_ = nullptr;
  std::atomic<FxBundle*> pending_{nullptr};
  std::atomic<FxBundle*> retired_{nullptr};
  std::atomic<bool> audioPhaseBusy_{false};
  // 音訊端
  FxBundle* active_ = nullptr;
  FxBundle* next_ = nullptr;
  Phase phase_ = Phase::idle;
  int rampPos_ = 0, rampLen_ = 1;
  int warmPos_ = 0, warmLen_ = 1;
  Phase afterWarm_ = Phase::xfade;
  int curDelay_ = 0;
  LinearSmoother bypassMix_;
  std::atomic<bool> bypass_{false};
  std::atomic<int> activeLatency_{0};
  std::atomic<std::uint64_t> swaps_{0};
  // 暫存（channels × maxBlock）
  std::vector<float> dryIn_, dryDel_, tmpB_, wetIn_, wetB_, delayRing_;
  std::vector<float*> dryInP_, dryDelP_, tmpBP_, wetInP_, wetBP_;
  int ringLen_ = 0, ringPos_ = 0;
};

}}  // namespace es::engine
