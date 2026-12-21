// SPDX-License-Identifier: MPL-2.0
// 檔案／模擬裝置後端：沒有實體音效裝置的環境（CI、Linux 雲端）用來驗證整條路徑。
//  - 兩個獨立的虛擬時鐘：名目取樣率、ppm 偏差、緩慢漂移（wander）、回呼抖動。
//  - 輸入來源：靜音、正弦、合成人聲、WAV 檔（循環）。
//  - 輸出：可錄成 WAV，或交給分析 tap。
//  - 故障注入：裝置消失（有／無通知）、回呼卡住、單次延遲、NaN 爆量。
//  - 兩種執行方式：離線加速（runFor，以虛擬時間逐事件執行，確定性）與即時（背景執行緒，
//    依牆上時鐘 × speed 觸發，給引擎執行檔與 Node 客戶端測試用）。
#pragma once

#include <atomic>
#include <cstdint>
#include <functional>
#include <random>
#include <string>
#include <thread>
#include <vector>

#include "device.h"
#include "wav_io.h"

namespace es { namespace engine {

struct SimClock {
  double nominalRate = 48000.0;
  double ppm = 0.0;              // 固定偏差
  double wanderPpm = 0.0;        // 緩慢正弦漂移的振幅
  double wanderPeriodSec = 600.0;
  std::uint32_t periodFrames = 480;
  double jitterMs = 0.0;         // 每次回呼延遲 U(0, jitter)
};

struct SimSource {
  // timecode：內容只由「擷取時間」（單調時鐘）決定的正弦波，每 100 ms 開頭有 2 ms 的缺口。
  // 讓 OBS 端的假麥克風用同一個公式產生同一個時刻的訊號，端對端測試才能量對齊、空白與重疊。
  enum class Kind { silence, tone, voice, wav, timecode };
  Kind kind = Kind::voice;
  double frequency = 440.0;
  float amplitude = 0.3f;
  std::string wavPath;
};

struct SimConfig {
  SimClock capture{};
  SimClock playback{};
  std::uint32_t captureChannels = 1;
  std::uint32_t playbackChannels = 2;
  SimSource source{};
  std::string recordPath;        // 非空：把輸出錄成 WAV
  double recordSeconds = 0.0;    // 0 = 全部
  bool realtime = false;
  double speed = 1.0;            // 即時模式的加速倍率
  std::uint64_t seed = 1;
};

class SimBackend final : public DeviceBackend {
 public:
  explicit SimBackend(const SimConfig& cfg);
  ~SimBackend() override;

  std::string name() const override { return "sim"; }
  bool listDevices(std::vector<DeviceInfo>& out, std::string& error) override;
  bool open(const StreamRequest& capture, const StreamRequest& playback, StreamCallbacks* cb, StreamInfo& captureInfo,
            StreamInfo& playbackInfo, std::string& error) override;
  bool start(std::string& error) override;
  void stop() override;
  void close() override;

  // ---- 故障注入（任何執行緒）----
  void injectCaptureLost() noexcept { pendingCaptureLost_.store(true); }
  void injectPlaybackLost() noexcept { pendingPlaybackLost_.store(true); }
  void injectSilentCaptureStop() noexcept { pendingSilentCapture_.store(true); }
  void stallPlayback(double seconds) noexcept { pendingStallPlayback_.store(seconds); }
  void stallCapture(double seconds) noexcept { pendingStallCapture_.store(seconds); }
  void delayNextPlayback(double ms) noexcept { pendingLatePlayback_.store(ms); }
  void injectNaN(std::uint32_t frames) noexcept { pendingNaN_.store(frames); }

  // ---- 離線執行 ----
  // 以虛擬時間執行 seconds 秒；poll(t) 每 pollInterval 虛擬秒呼叫一次（模擬控制執行緒）
  void runFor(double seconds, const std::function<void(double)>& poll = {}, double pollInterval = 0.02);
  double now() const noexcept { return now_.load(std::memory_order_acquire); }
  // 每次輸出回呼後呼叫（在模擬執行緒上，不在引擎回呼內）
  void setOutputTap(std::function<void(const float*, std::uint32_t, std::uint32_t, double)> tap) { tap_ = std::move(tap); }
  bool running() const noexcept { return running_.load(); }
  // 實際觸發的回呼次數（測試用）
  std::uint64_t captureFired() const noexcept { return captureFired_.load(); }
  std::uint64_t playbackFired() const noexcept { return playbackFired_.load(); }
  const SimConfig& config() const noexcept { return cfg_; }

 private:
  struct ClockState {
    double base = 0.0;   // 這一次回呼的理想時間
    double fire = 0.0;   // 加上抖動後的實際觸發時間
    double stallUntil = -1.0;
    bool alive = true;
  };
  void scheduleNext(ClockState& st, const SimClock& clk, double extraDelay);
  void fireCapture(double t);
  void firePlayback(double t);
  bool step(double limit);  // 執行下一個事件（時間 ≤ limit）；沒有就回傳 false
  void threadMain();
  void generate(float* dst, std::uint32_t frames);
  double periodSeconds(const SimClock& clk, double t) const;

  SimConfig cfg_;
  StreamCallbacks* cb_ = nullptr;
  bool opened_ = false, playbackOnly_ = false;
  ClockState cap_, play_;
  std::vector<float> capBuf_, playBuf_;
  WavData wav_;
  std::size_t wavPos_ = 0;
  double phase_ = 0.0, vibPhase_ = 0.0, envPhase_ = 0.0;
  std::uint64_t genFrames_ = 0;
  std::int64_t tcBaseNs_ = 0;
  std::uint64_t tcFrames_ = 0;
  WavWriter16 rec_;
  bool recording_ = false;
  std::uint64_t recFramesLeft_ = 0;
  std::mt19937_64 rng_;
  std::function<void(const float*, std::uint32_t, std::uint32_t, double)> tap_;

  std::atomic<double> now_{0.0};
  std::atomic<bool> running_{false};
  std::atomic<bool> stopReq_{false};
  std::thread thread_;
  std::atomic<std::uint64_t> captureFired_{0}, playbackFired_{0};

  std::atomic<bool> pendingCaptureLost_{false}, pendingPlaybackLost_{false}, pendingSilentCapture_{false};
  std::atomic<double> pendingStallPlayback_{0.0}, pendingStallCapture_{0.0}, pendingLatePlayback_{0.0};
  std::atomic<std::uint32_t> pendingNaN_{0};
  std::uint32_t nanLeft_ = 0;
};

}}  // namespace es::engine
