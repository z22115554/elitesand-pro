// SPDX-License-Identifier: MPL-2.0
// 引擎的「送給 OBS」輸出後端。
//
// 包住一個既有的裝置後端（miniaudio 或模擬裝置）：麥克風仍由它擷取；輸出不送到任何播放裝置，
// 而是由這裡自己的計時執行緒依單調時鐘（與 OBS 同一個時鐘）每 5 ms 向引擎要一個區塊，
// 寫進共享記憶體（BridgeWriter）。所以引擎的「輸出時鐘」＝系統單調時鐘：麥克風與它之間的漂移
// 由引擎既有的漂移補償處理；外掛端讀取時與 OBS 同一個時鐘，不需要再補償。
//
// 輸出端點 id："obs-bridge:<頻道>"（list_devices 會列出）。
#pragma once

#include <atomic>
#include <memory>
#include <string>
#include <thread>
#include <vector>

#include "device.h"
#include "transport/bridge_transport.h"

namespace es { namespace engine {
class EngineSession;
class Json;
}}  // namespace es::engine

namespace es { namespace bridge {

class ExclusiveRoute;
struct BridgeOutputConfig {
  std::string channel = "main";
  std::uint32_t sampleRate = 48000;  // 有讀取者要求其他取樣率時，開啟時改用讀取者的值
  std::uint32_t channels = 1;
  std::uint32_t blockFrames = 240;   // 5 ms
};

class BridgeBackend final : public engine::DeviceBackend {
 public:
  // innerPlaybackId：開啟內層後端時給它的播放端點。miniaudio 給空字串（只開麥克風）；
  // 模擬後端沒有「只開輸入」，給它的虛擬輸出 id，它的輸出回呼會被丟掉。
  BridgeBackend(std::unique_ptr<engine::DeviceBackend> inner, BridgeOutputConfig cfg, std::string innerPlaybackId);
  ~BridgeBackend() override;

  std::string name() const override;
  bool listDevices(std::vector<engine::DeviceInfo>& out, std::string& error) override;
  bool open(const engine::StreamRequest& capture, const engine::StreamRequest& playback, engine::StreamCallbacks* cb,
            engine::StreamInfo& captureInfo, engine::StreamInfo& playbackInfo, std::string& error) override;
  bool start(std::string& error) override;
  void stop() override;
  void close() override;

  std::string outputId() const { return "obs-bridge:" + cfg_.channel; }
  engine::DeviceBackend& inner() noexcept { return *inner_; }

  // ---- 控制執行緒（主迴圈每 10 ms）----
  // 依引擎狀態更新共享記憶體的旗標、心跳、延遲估計
  void updateFromSession(engine::EngineSession& session, bool muteKnown);
  // 啟用／停用（使用者在聲嶼按下）；token 0 = 自動產生
  std::uint64_t arm(std::uint64_t token = 0);
  void disarm();
  // 程序結束前：clean = 聲嶼正常關閉（讀取者不再自動切回）
  void shutdown(bool clean);
#ifdef _WIN32
  bool selectExclusive(std::unique_ptr<ExclusiveRoute> route);
  ExclusiveRoute* exclusive() const { return exclusive_.get(); }
#endif
  // 給 status 回應用（"obsBridge" 物件）
  void fillStatus(engine::Json& j) const;
  bool writerOpen() const { return writer_.isOpen(); }
  std::uint32_t armState() const { return armState_; }
  std::uint64_t armToken() const { return armToken_; }
  const BridgeWriter& writer() const { return writer_; }
  std::uint64_t blocksWritten() const { return blocks_.load(); }
  std::uint64_t lateWakeups() const { return late_.load(); }
  double maxWakeLateMs() const { return maxLateUs_.load() / 1000.0; }

 private:
  class Proxy;
  void threadMain();
  bool ensureWriter(std::string& error);

  std::unique_ptr<engine::DeviceBackend> inner_;
  BridgeOutputConfig cfg_;
  std::string innerPlaybackId_;
  std::unique_ptr<Proxy> proxy_;
  engine::StreamCallbacks* cb_ = nullptr;
  BridgeWriter writer_;
  std::uint32_t rate_ = 0;
  std::vector<float> buf_;
  std::thread thread_;
  std::atomic<bool> run_{false};
  std::atomic<std::int64_t> latencyNs_{0};
  double latencyEmaMs_ = 0.0;  // 控制執行緒
  std::atomic<std::uint64_t> blocks_{0}, late_{0}, maxLateUs_{0};
  std::uint32_t armState_ = kArmUnknown;
  std::uint64_t armToken_ = 0;
  bool opened_ = false;
#ifdef _WIN32
  std::unique_ptr<ExclusiveRoute> exclusive_;
#endif
};

}}  // namespace es::bridge
