// SPDX-License-Identifier: MPL-2.0
// 父程序控制協定（逐行 JSON，版本 1）。規格見 manual/PROTOCOL.txt。
// Protocol 本身不碰 stdin／stdout：handleLine() 收一行，emit 回呼送出一行。
// 這樣同一份程式可以在單元測試、模糊測試與引擎執行檔中共用。
#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <string>

#include "fx_state.h"
#include "json.h"
#include "session.h"

namespace es { namespace engine {

class SimBackend;

constexpr int kProtocolVersion = 1;
extern const char* const kEngineVersion;

class Protocol {
 public:
  using Emit = std::function<void(const std::string& line)>;
  Protocol(EngineSession& session, Emit emit, SimBackend* sim = nullptr);

  // 軟體監聽：第二組串流（自己的後端、輸入、輸出、時鐘）。不呼叫就沒有監聽功能。
  void attachMonitor(EngineSession* monitor, SimBackend* monitorSim = nullptr);
  // Lab 設定檔：載入（只套用裝置選擇、效果與監聽混音；不啟動、不解除靜音）與自動存檔位置
  void setSettingsPath(const std::string& path) { settingsPath_ = path; }
  const std::string& settingsPath() const noexcept { return settingsPath_; }
  bool loadSettings(std::string& error, std::vector<std::string>& warnings);
  Json settingsJson();
  bool applySettings(const Json& s, std::vector<std::string>& warnings);
  FxState& fx() noexcept { return fx_; }

  void sendHello();
  void handleLine(const std::string& line);
  void handleOversizedLine();
  // 控制迴圈每 10–50 ms 呼叫：看門狗、事件、定期音量表與健康資訊
  void tick();
  bool shutdownRequested() const noexcept { return shutdown_; }

  Json statusJson();
  Json metersJson();
  Json tuneJson();

  // ---- 擴充（OBS 橋接等獨立模組用；不設定就沒有任何作用）----
  // 內建指令都不認得時才會呼叫；回傳 true＝已處理（errCode 空字串＝成功，result 是回應內容）
  using ExtensionHandler = std::function<bool(const std::string& cmd, const Json& msg, Json& result,
                                              std::string& errCode, std::string& errMessage)>;
  ExtensionHandler extensionCommand;
  // 每個指令派送前通知（只觀察，不改變行為）
  std::function<void(const std::string& cmd, const Json& msg)> onCommand;
  // 附加到 status 回應的欄位
  std::function<void(Json& status)> extensionStatus;
  Json healthJson();
  Json monitorJson();

 private:
  void respondOk(const Json* id, Json result);
  void respondError(const Json* id, const std::string& code, const std::string& message,
                    DeviceFailure reason = DeviceFailure::unknown);
  void emitEvent(Json ev);
  void dispatch(const Json& msg, const Json* id, const std::string& cmd);

  void markDirty();
  bool startMonitor(std::string& err);
  void syncMonitorGate();
  void setInputGainDb(float db);

  EngineSession& session_;
  Emit emit_;
  SimBackend* sim_;
  EngineSession* monitor_ = nullptr;
  SimBackend* monitorSim_ = nullptr;
  FxState fx_;
  // 監聽
  std::string monitorOutputId_;
  bool monitorLowLatency_ = false;
  bool monitorWanted_ = false;
  float monDry_ = 0.0f, monProc_ = 0.0f, monWet_ = 0.0f;
  float inputGainDb_ = 0.0f;
  std::unique_ptr<dsp::TuneMelody> melodyDraft_;  // 分段收到一半的參考旋律
  std::uint32_t melodyId_ = 0;
  bool lastProgramConfirmed_ = false;
  // 設定檔
  std::string settingsPath_;
  Json uiState_ = Json::makeObject();
  bool dirty_ = false;
  double dirtySince_ = 0.0;
  std::string lastSaveError_;
  bool shutdown_ = false;
  double metersHz_ = 0.0, healthHz_ = 0.0;
  double nextMeters_ = 0.0, nextHealth_ = 0.0;
  std::uint64_t badLines_ = 0;
};

}}  // namespace es::engine
