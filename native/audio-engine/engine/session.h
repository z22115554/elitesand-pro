// SPDX-License-Identifier: MPL-2.0
// 安全狀態機＋看門狗（控制執行緒）。
//
//   stopped ──start──▶ running（安全靜音，等待 confirm_unmute）──confirm(generation)──▶ running（出聲）
//      ▲                  │  │
//      │ stop             │  └─故障（裝置消失／連續斷音／回呼停擺）──▶ fault（淡出、清狀態、關裝置）
//      └──── stopping ◀───┘                                              │
//                                                       start（新 generation，重新靜音）
//
// 規則：
//  1. 每次 start（包含故障後重啟）輸出一律安全靜音，只能由帶著「目前 generation」的
//     confirm_unmute 解除；舊的確認不會解除新一輪的靜音。絕不自動解除。
//  2. 使用者靜音與安全靜音分開；任一成立就靜音（mute 優先）。
//  3. 故障時先淡出到精確的 0、清掉處理鏈與緩衝（不留殘響），再停止裝置，並以事件通知父程序。
//  4. 父程序心跳逾時（可選）：立即靜音並重新要求確認。
#pragma once

#include <cstdint>
#include <deque>
#include <functional>
#include <string>
#include <vector>

#include "device.h"
#include "engine.h"

namespace es { namespace engine {

enum class RunState { stopped, running, stopping, fault };
const char* runStateName(RunState s);

struct SessionSettings {
  double outputStallMs = 500.0;   // 輸出回呼停擺多久算故障
  double inputStallMs = 500.0;    // 輸入回呼停擺多久算故障
  double startGraceMs = 1500.0;   // 啟動後這段時間內，只要回呼還沒開始就不判停擺
  int xrunFaultCount = 8;         // xrunWindowSec 內斷音（underrun＋overflow）達到這個次數 → 故障
  double xrunWindowSec = 10.0;
  double fadeTimeoutMs = 250.0;   // 等淡出完成的上限（回呼卡住時不能等）
  double controlTimeoutMs = 0.0;  // 父程序心跳逾時（0 = 關閉）
  bool lowLatencyCapture = false;  // 共享模式低延遲（後端盡力而為，實際值看 StreamInfo）
  bool lowLatencyPlayback = false;
};

struct SessionEvent {
  std::string type;    // "state" "fault" "warning" "control_lost" "control_restored"
  std::string reason;  // 故障／警告原因代碼
  std::string detail;
};

class EngineSession {
 public:
  EngineSession(DeviceBackend& backend, std::function<double()> nowSeconds);
  ~EngineSession();

  VocalEngine& engine() noexcept { return engine_; }
  SessionSettings& settings() noexcept { return settings_; }
  bool allowSubMs() const noexcept {
    return engine_.role() == EngineRole::monitor && settings_.lowLatencyCapture &&
           settings_.lowLatencyPlayback && !avoidSubMs_;
  }
  DeviceBackend& backend() noexcept { return backend_; }
  double now() const { return now_(); }

  bool listDevices(std::vector<DeviceInfo>& out, std::string& error);
  bool selectDevices(const std::string& inputId, const std::string& outputId, std::string& error);
  bool start(std::string& error, DeviceFailure* reason = nullptr);
  void stop();
  bool confirmUnmute(std::uint64_t generation, std::string& error);
  void setUserMute(bool muted);
  void heartbeat();  // 父程序的心跳
  void poll();       // 看門狗；控制執行緒每 10–50 ms 呼叫

  std::vector<SessionEvent> takeEvents();
  RunState state() const noexcept { return state_; }
  std::uint64_t generation() const noexcept { return generation_; }
  // 引擎執行檔以牆上時鐘設定起點，讓每個程序的 generation 都不同：
  // 引擎重啟（新程序）後，前一個程序時代送出的確認不可能剛好對上
  void setGenerationBase(std::uint64_t base) noexcept {
    if (state_ == RunState::stopped && generation_ < base) generation_ = base;
  }
  bool awaitingConfirm() const noexcept { return (engine_.gateFlags() & kGateSafety) != 0; }
  bool userMuted() const noexcept { return (engine_.gateFlags() & kGateUser) != 0; }
  bool controlLost() const noexcept { return controlLost_; }
  // 音訊執行緒目前是否可能正在呼叫引擎的回呼（裝置已啟動且還沒停止）
  bool audioActive() const noexcept { return devicesRunning_; }
  // 引擎依新格式設定完成之後／裝置停止之後的掛鉤（控制執行緒）
  std::function<void()> onConfigured;
  std::function<void()> onDevicesStopped;
  const SessionEvent& lastFault() const noexcept { return lastFault_; }
  const std::string& inputId() const noexcept { return inputId_; }
  const std::string& outputId() const noexcept { return outputId_; }
  const StreamInfo& captureInfo() const noexcept { return capInfo_; }
  const StreamInfo& playbackInfo() const noexcept { return pbInfo_; }
  double runningSeconds() const;
  std::uint64_t faultCount() const noexcept { return faultCount_; }
  // 估計裝置端延遲（推論值，不含 OBS）：輸入一個週期＋輸出緩衝
  double deviceLatencyEstimateMs() const;

  // 測試用：直接觸發故障（例如模擬後端的注入走這條以外的路）
  void enterFault(const std::string& reason, const std::string& detail);

 private:
  void setState(RunState s, const std::string& detail = {});
  void finishDeviceStop();

  DeviceBackend& backend_;
  std::function<double()> now_;
  VocalEngine engine_;
  SessionSettings settings_;
  RunState state_ = RunState::stopped;
  std::string inputId_, outputId_;
  StreamInfo capInfo_, pbInfo_;
  bool devicesOpen_ = false;
  bool devicesRunning_ = false;
  std::uint64_t generation_ = 0;
  double startedAt_ = 0.0;
  double fadeStartedAt_ = 0.0;
  std::uint64_t resetsAtFade_ = 0;
  bool awaitingFade_ = false;
  // 看門狗
  std::uint64_t lastCapCount_ = 0, lastPbCount_ = 0;
  double lastCapChange_ = 0.0, lastPbChange_ = 0.0;
  bool capStarted_ = false, pbStarted_ = false;
  std::uint64_t lastXrunTotal_ = 0;
  bool avoidSubMs_ = false;
  std::deque<std::pair<double, std::uint64_t>> xrunHistory_;
  // 心跳
  double lastHeartbeat_ = 0.0;
  bool controlLost_ = false;
  std::vector<SessionEvent> events_;
  SessionEvent lastFault_;
  std::uint64_t faultCount_ = 0;
};

}}  // namespace es::engine
