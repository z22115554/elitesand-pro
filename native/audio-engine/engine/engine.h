// SPDX-License-Identifier: MPL-2.0
// 人聲引擎核心：麥克風（輸入時鐘）→ 環形緩衝 → 可變比率重採樣（輸出時鐘）→
// 前級（輸入增益等，L1 的 ProcessorChain）→ L2 效果鏈（FxHost，可整鏈旁通、可在區塊邊界換結構）→
// 最後一級安全限幅（es::dsp::Limiter，強制開啟、不可旁通）→ 靜音閘（mute 優先）→ 輸出。
// 內部處理取樣率 = 輸出裝置取樣率。
//
// 同一個類別有兩種角色（EngineSettings::role）：
//  - program：送進直播的那一條（上面的完整路徑）。
//  - monitor：軟體監聽（耳機）。自己的輸入串流、輸出串流、緩衝與時鐘，與 program 完全分開；
//    為了最短延遲：不經過前瞻限幅、效果鏈不含降噪與限幅；輸出 = 乾聲×a + 處理後×b + 只送殘響×c，
//    最後只做零延遲的硬上限保護。輸入與輸出取樣率相同時走「直接模式」（不經過重採樣，
//    以單一樣本的增減吸收極小的時脈差；同一個實體裝置＝同一個時鐘時，幾乎不會觸發）。
//
// 執行緒：
//  - 控制執行緒：configure()、arm()、setUserMute() 等（同一時間只有一個控制執行緒）。
//  - 輸入音訊執行緒：onCapture()。
//  - 輸出音訊執行緒：onPlayback()。
//  - 或由單一全雙工回呼同時交付輸入和輸出：onDuplex()，限同步監聽或由收音時鐘供應的直播混音。
// 音訊回呼不配置、不上鎖、不做 I/O、不寫 log。
#pragma once

#include <atomic>
#include <cstdint>
#include <vector>

#include "../dsp/dsp_common.h"
#include "../dsp/limiter.h"
#include "../dsp/tuner.h"
#include "backing_focus.h"
#include "backing_delay.h"
#include "chain.h"
#include "device.h"
#include "fx_host.h"
#include "drift.h"
#include "health.h"
#include "mix_preview.h"
#include "processors.h"
#include "resampler.h"
#include "smoother.h"
#include "spsc.h"

namespace es { namespace engine {

struct StreamFormat {
  double sampleRate = 48000.0;
  int channels = 1;
  int periodFrames = 480;  // 後端回報的週期；0 = 未知（用 10 ms 估計）
};

enum class EngineRole { program, monitor };

struct EngineSettings {
  EngineRole role = EngineRole::program;
  int inputChannel = 0;            // 取第幾個輸入聲道；-1 = 所有聲道平均
  double safetyMarginMs = 2.0;     // 水位安全餘量（初始值）
  double maxSafetyMarginMs = 40.0; // 每次斷音自動加 1 ms，最多到這裡
  double highWaterMs = 150.0;      // 水位超過目標這麼多就直接丟到目標
  double gateFadeMs = 20.0;        // 靜音／解除靜音的淡入淡出
  double resumeFadeMs = 5.0;       // 斷音後恢復的淡入
  int maxBlockFrames = 4096;       // 單次回呼的最大處理長度（更長的會切段）
  int resamplerHalfTaps = 16;      // 重採樣濾波器半長（輸入樣本；monitor 用較短的）
  bool directWhenSameRate = false; // monitor：取樣率相同時不經過重採樣
  bool lowLatencyMonitor = false;  // 耳機監聽依實際週期選擇預填量與時鐘補償
  float monitorCeiling = 0.891f;   // monitor 輸出的硬上限（-1 dBFS）
};

// 歌曲播到哪裡（控制端每次變更、以及固定間隔送來）。給即時修音查參考旋律用。
struct SongClock {
  std::uint32_t melodyId = 0;  // 0 = 沒有歌
  double position = 0.0;       // 演唱者此刻聽到的歌曲秒數
  double rate = 1.0;
  double key = 0.0;            // 升降調（半音）
  bool playing = false;
  double at = 0.0;             // 收到的時間（引擎時鐘；由 setSongClock 填）
  int majorPc = -1;           // 和聲用原調，-1 表示不確定
};

// gate 旗標：任何一個成立，輸出就淡出到靜音。
enum GateFlag : std::uint32_t {
  kGateSafety = 1u << 0,  // 啟動／重啟後的安全靜音（只能由明確確認解除）
  kGateUser = 1u << 1,    // 使用者靜音
  kGateFault = 1u << 2,   // 故障
  kGateStopping = 1u << 3,
  kGateControlLost = 1u << 4,  // 父程序心跳逾時
};

class VocalEngine final : public StreamCallbacks {
 public:
  VocalEngine();
  ~VocalEngine() override = default;

  // ---- 控制執行緒 ----
  // 時間來源（秒，單調）。預設 steady_clock；模擬後端改用虛擬時間。必須即時安全。
  using ClockFn = double (*)(void* ctx) noexcept;
  void setClock(ClockFn fn, void* ctx) noexcept {
    clockFn_ = fn;
    clockCtx_ = ctx;
  }
  ProcessorChain& chain() noexcept { return chain_; }
  FxHost& fx() noexcept { return fx_; }
  const FxHost& fx() const noexcept { return fx_; }
  // 最後一級安全限幅（program）：只能調上限、釋放時間、輸入增益；永遠開啟，前瞻固定 1.5 ms＋真峰值
  void setFinalLimiterParams(const dsp::LimiterParams& p) noexcept;
  dsp::LimiterParams finalLimiterParams() const { return finalLimiter_.params(); }
  float finalLimiterGainReductionDb() const noexcept { return finalLimiter_.meter().gainReductionDb; }
  int finalLimiterLatencyFrames() const noexcept { return role() == EngineRole::program ? finalLimiter_.latencyFrames() : 0; }
  EngineRole role() const noexcept { return settings_.role; }
  // 即時修音（只有 program 使用；監聽永遠是原音）
  dsp::Tuner& tuner() noexcept { return tuner_; }
  void setFocus(bool on) noexcept { focus_.store(on, std::memory_order_release); }
  bool focus() const noexcept { return focus_.load(std::memory_order_acquire); }
  const dsp::Tuner& tuner() const noexcept { return tuner_; }
  void setSongClock(SongClock c) noexcept {
    c.at = now();
    songClockMail_.write(c);
  }
  // monitor 混音（線性增益；任何執行緒）
  void setMonitorMix(float dry, float processed, float wet) noexcept {
    monDry_.store(dry);
    monProc_.store(processed);
    monWet_.store(wet);
  }
  // Attach once before any audio threads are started.
  void attachPreview(MixPreview& preview) noexcept { preview_=&preview; }
  bool replayingMixPreview() const noexcept { return preview_ && preview_->replayingMix(); }
  void playPreview(float* out,int frames,int channels,float ceiling) noexcept {
    if (preview_) preview_->play(out,frames,channels,ceiling);
  }
  bool directMode() const noexcept { return direct_.load(std::memory_order_relaxed); }
  bool monitorFxIdle() const noexcept { return monitorFxState_.load(std::memory_order_relaxed) != MonitorFx::running; }
  // 控制執行緒定期呼叫，僅在音訊執行緒交出效果鏈時清除殘響。
  void serviceMonitorFx() noexcept;
  EngineSettings& settings() noexcept { return settings_; }
  // 依實際裝置格式配置所有緩衝（音訊執行緒必須沒有在跑）
  void configure(const StreamFormat& in, const StreamFormat& out);
  // 只供後端保證同一次回呼收送同一整塊資料時使用。兩個各自回呼的
  // 串流即使裝置名稱、取樣率及週期都相同，也必須走 configure()。
  bool configureDuplexProgram(const StreamFormat& in, const StreamFormat& out);
  bool configureDuplexMonitor(const StreamFormat& in, const StreamFormat& out);
  bool configured() const noexcept { return configured_.load(std::memory_order_acquire); }
  // 啟動前呼叫：清計數、重新預填、設安全靜音（不會清掉使用者靜音）
  void arm() noexcept;
  void setGateFlag(std::uint32_t flag, bool on) noexcept;
  std::uint32_t gateFlags() const noexcept { return gate_.load(std::memory_order_acquire); }
  // 閘已完全關上（輸出精確為 0）
  bool gateClosed() const noexcept { return health_.gateGain.load(std::memory_order_acquire) == 0.0f; }
  // 故障或停止淡出完成、狀態已清（處理鏈、重採樣、緩衝）
  std::uint64_t resetsAfterFade() const noexcept { return health_.resetsAfterFade.load(std::memory_order_acquire); }
  const HealthCounters& health() const noexcept { return health_; }
  HealthCounters& healthMutable() noexcept { return health_; }
  // 估計延遲（ms）：緩衝水位 + 重採樣群延遲 + 處理鏈 + 限幅器（不含裝置本身）
  double processingLatencyMs() const noexcept;
  double targetFillMs() const noexcept;
  // 安全餘量依輸入回呼抖動與斷音紀錄增加。
  double safetyMarginMs() const noexcept;
  double captureJitterMs() const noexcept { return 1000.0 * capJitter_.load(std::memory_order_relaxed); }
  const StreamFormat& inputFormat() const noexcept { return in_; }
  const StreamFormat& outputFormat() const noexcept { return out_; }
  int chainChannels() const noexcept { return chainCh_; }
  // 裝置事件旗標（由後端在任意執行緒設定，控制執行緒讀取並清除）
  std::uint32_t takeDeviceEvents() noexcept { return deviceEvents_.exchange(0, std::memory_order_acq_rel); }

  // ---- 音訊執行緒（StreamCallbacks）----
  void onCapture(const float* interleaved, std::uint32_t frames, std::uint32_t channels) noexcept override;
  void onPlayback(float* interleaved, std::uint32_t frames, std::uint32_t channels) noexcept override;
  // 同步交錯輸入／輸出。允許後端將一個週期分段交付，不為湊滿週期排隊。
  // false 代表區塊無效，後端應停流重新配置。
  bool onDuplex(const float* in, std::uint32_t inChannels, float* out, std::uint32_t outChannels,
                std::uint32_t frames, const float* stereoMusic = nullptr) noexcept;
  void onDeviceEvent(DeviceEvent ev) noexcept override;

 private:
  MixPreview* preview_=nullptr;
  void prepare(const StreamFormat& in, const StreamFormat& out, bool duplex);
  void captureInput(const float* in, std::uint32_t frames, std::uint32_t channels) noexcept;
  // age：這個區塊第一個樣本在多久以前收到（秒）
  void renderBlock(const float* mono, float* out, int n, int outCh, std::uint32_t flags, double age,
                   const float* stereoMusic = nullptr) noexcept;
  dsp::TuneSong songAt(double age, int n) noexcept;
  void playbackBlock(float* out, int frames, int outChannels) noexcept;
  double targetFillFrames() const noexcept;
  bool duplex_ = false;
  bool duplexInvalid_ = false;  // 緩衝格式錯誤後，停流且重新 arm 前只可輸出靜音
  bool shortMonitor_ = false;

  EngineSettings settings_;
  StreamFormat in_, out_;
  std::atomic<bool> configured_{false};
  int chainCh_ = 1;
  int maxBlock_ = 4096;

  // 輸入端
  std::vector<float> captureMono_;
  SpscRing<float> ring_;

  // 輸出端（只在輸出執行緒）
  VarResampler resampler_;
  DriftController drift_;
  ProcessorChain chain_;
  FxHost fx_;
  dsp::Limiter finalLimiter_;
  dsp::Tuner tuner_;
  BackingDelay backing_;
  BackingFocus backingFocus_;
  std::atomic<bool> focus_{false};
  dsp::ParamMailbox<SongClock> songClockMail_;
  SongClock songClock_;
  double blockTime_ = -1.0;  // 平滑後的「這個區塊的收音時間」
  MuteProcessor gateProc_;
  LinearSmoother resume_;
  std::vector<float> mono_;
  std::vector<float> planar_;
  float* planarPtrs_[2] = {nullptr, nullptr};
  // monitor 混音
  std::vector<float> monDryBuf_, monWetBuf_;
  float* monDryPtrs_[2] = {nullptr, nullptr};
  float* monWetPtrs_[2] = {nullptr, nullptr};
  std::atomic<float> monDry_{0.0f}, monProc_{0.0f}, monWet_{0.0f};
  LinearSmoother monDryG_, monProcG_, monWetG_;
  enum class MonitorFx { idle, running, resetRequested };
  std::atomic<MonitorFx> monitorFxState_{MonitorFx::idle};
  // 直接模式（monitor、取樣率相同）
  // 音訊執行緒寫、控制執行緒讀。時脈差太大（增減樣本太頻繁）時自動改走重採樣，不再回來
  std::atomic<bool> direct_{false};
  std::atomic<double> monitorTrimFrames_{0.0};
  double slipErr_ = 0.0;
  double slipWindowFrames_ = 0.0;
  int slipsInWindow_ = 0;
  double slipSettle_ = 0.0, slipBase_ = 0.0;
  enum class Flow { priming, running };
  Flow flow_ = Flow::priming;
  bool flushedAfterFade_ = false;
  int mutedLookahead_ = 0;
  double inPeriodFrames_ = 480.0, outPeriodFramesIn_ = 480.0;

  std::atomic<std::uint32_t> gate_{kGateSafety};
  std::atomic<double> marginMs_{2.0};
  ClockFn clockFn_ = nullptr;
  void* clockCtx_ = nullptr;
  double now() const noexcept;
  // 輸入端時間戳：最後一次輸入回呼的時間、觀測到的最大抖動（秒）
  std::atomic<double> lastCapTime_{-1.0};
  std::atomic<double> capJitter_{0.0};
  std::atomic<std::uint32_t> deviceEvents_{0};
  HealthCounters health_;
};

}}  // namespace es::engine
