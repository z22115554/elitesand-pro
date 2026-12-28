// SPDX-License-Identifier: MPL-2.0
// 薄的裝置後端介面。引擎核心只認得 StreamCallbacks；後端（miniaudio、模擬裝置）負責
// 開裝置、在自己的音訊執行緒呼叫 onCapture／onPlayback，並以 onDeviceEvent 回報事件。
#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace es { namespace engine {

struct NativeFormat {
  std::string sampleFormat;  // "f32" "s16" "s24" "s32" "u8" "unknown"
  std::uint32_t channels = 0;
  std::uint32_t sampleRate = 0;
  bool exclusiveOnly = false;
};

struct DeviceInfo {
  std::string id;    // 後端內唯一、跨列舉穩定的字串
  std::string name;  // 顯示用；不可單靠名稱選裝置
  bool capture = false;
  bool isDefault = false;
  std::vector<NativeFormat> formats;
  // 共享模式的混音格式（能取得才填；0 = 未知）
  std::uint32_t sharedSampleRate = 0;
  std::uint32_t sharedChannels = 0;
  // 裝置週期（WASAPI GetDevicePeriod；能取得才填，單位 100 ns 轉成 ms）
  double defaultPeriodMs = 0.0;
  double minimumPeriodMs = 0.0;
  // WASAPI IAudioClient3 共享引擎週期（frames；0 = 不支援或未知）與共享串流延遲
  std::uint32_t enginePeriodDefault = 0, enginePeriodMin = 0, enginePeriodMax = 0, enginePeriodFundamental = 0;
  double streamLatencyMs = 0.0;
  std::uint32_t mixBits = 0;
  bool mixIsFloat = false;
};

struct StreamRequest {
  std::string deviceId;
  std::uint32_t periodFrames = 0;  // 0 = 後端預設
  bool exclusive = false;          // 本輪只在測試工具的選做對照使用
  // 共享模式低延遲：要求後端用最小的共享引擎週期（Windows：IAudioClient3）。
  // 驅動不支援時後端退回一般週期，實際值寫回 StreamInfo（不假裝成功）。
  bool lowLatency = false;
  // 只對「輸入」有效：deviceId 是一個播放端點，改開該端點的 loopback（擷取它正在播放的聲音）。
  // 只給測試工具量測「端點音量／靜音是否影響 loopback」用。
  bool loopback = false;
  bool allowSubMs = false;  // 僅低延遲監聽，實際值仍受共享週期限制
};

struct StreamInfo {
  bool open = false;
  std::string deviceName;
  std::uint32_t sampleRate = 0;
  std::uint32_t channels = 0;
  std::uint32_t periodFrames = 0;  // 後端實際使用的週期
  std::uint32_t periods = 0;
  std::string backend;
  bool lowLatencyRequested = false;
  // 後端判斷實際拿到了比一般共享週期小的週期（Windows：IAudioClient3 成功）
  bool lowLatencyActive = false;
  // 後端回報的整個緩衝長度（frames；0 = 未知）
  std::uint32_t bufferFrames = 0;
  bool captureDriven = false;  // program blocks pulled directly from the capture queue
};

enum class DeviceEvent : std::uint32_t {
  none = 0,
  captureLost = 1,     // 輸入裝置停止／消失（不是我們要求的）
  playbackLost = 2,    // 輸出裝置停止／消失
  rerouted = 3,        // 系統改變了路由（例如預設裝置變了）
  interrupted = 4,
};

// 回呼都在後端的執行緒上被呼叫：onCapture／onPlayback 在音訊執行緒；
// onDeviceEvent 可能在任何執行緒，實作必須只碰 atomic。
class StreamCallbacks {
 public:
  virtual ~StreamCallbacks() = default;
  virtual void onCapture(const float* interleaved, std::uint32_t frames, std::uint32_t channels) noexcept = 0;
  virtual void onPlayback(float* interleaved, std::uint32_t frames, std::uint32_t channels) noexcept = 0;
  virtual void onDeviceEvent(DeviceEvent ev) noexcept = 0;
};

// Control-thread diagnostics only. Keep device identifiers and native error text
// out of the reason sent with a failed launch.
enum class DeviceFailure { unknown, scan, inputOpen, outputOpen, bridgeBusy, exclusiveUnavailable };

class DeviceBackend {
 public:
  DeviceFailure failureReason() const noexcept { return failureReason_; }
  virtual ~DeviceBackend() = default;
  virtual std::string name() const = 0;
  virtual bool listDevices(std::vector<DeviceInfo>& out, std::string& error) = 0;
  // 開一組「輸入＋輸出」；兩者可以是不同時鐘的不同裝置。格式一律 float32，
  // 取樣率與聲道數用裝置原生值（不讓後端偷偷重採樣），實際值寫回 info。
  // miniaudio 支援只開輸入；miniaudio 與模擬裝置都支援 capture.deviceId 為空時只開輸出。
  virtual bool open(const StreamRequest& capture, const StreamRequest& playback, StreamCallbacks* cb,
                    StreamInfo& captureInfo, StreamInfo& playbackInfo, std::string& error) = 0;
  virtual bool start(std::string& error) = 0;
  virtual void stop() = 0;   // 停止回呼；返回後保證不再呼叫 onCapture／onPlayback
  virtual void close() = 0;  // 關閉裝置

 protected:
  DeviceFailure failureReason_ = DeviceFailure::unknown;
};

// 工廠：name = "miniaudio"（Windows：WASAPI 共享；Linux：系統預設後端）、
// "miniaudio-null"（miniaudio 的 null 後端，沒有實體裝置也能跑）。
std::unique_ptr<DeviceBackend> createMiniaudioBackend(const std::string& name, std::string& error);

}}  // namespace es::engine
