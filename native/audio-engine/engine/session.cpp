// SPDX-License-Identifier: MPL-2.0
#include "session.h"

#include <algorithm>

namespace es { namespace engine {

const char* runStateName(RunState s) {
  switch (s) {
    case RunState::stopped: return "stopped";
    case RunState::running: return "running";
    case RunState::stopping: return "stopping";
    case RunState::fault: return "fault";
  }
  return "unknown";
}

EngineSession::EngineSession(DeviceBackend& backend, std::function<double()> nowSeconds)
    : backend_(backend), now_(std::move(nowSeconds)) {
  lastHeartbeat_ = now_();
}

EngineSession::~EngineSession() {
  if (devicesOpen_) {
    backend_.stop();
    backend_.close();
  }
}

bool EngineSession::listDevices(std::vector<DeviceInfo>& out, std::string& error) {
  return backend_.listDevices(out, error);
}

bool EngineSession::selectDevices(const std::string& inputId, const std::string& outputId, std::string& error) {
  if (state_ == RunState::running || state_ == RunState::stopping) {
    error = "stop the engine before changing devices";
    return false;
  }
  if (inputId.empty() || outputId.empty()) {
    error = "both input and output device ids are required";
    return false;
  }
  if (inputId_ != inputId || outputId_ != outputId) avoidSubMs_ = false;
  inputId_ = inputId;
  outputId_ = outputId;
  return true;
}

void EngineSession::setState(RunState s, const std::string& detail) {
  if (s == state_) return;
  state_ = s;
  events_.push_back({"state", runStateName(s), detail});
}

bool EngineSession::start(std::string& error, DeviceFailure* reason) {
  if (reason) *reason = DeviceFailure::unknown;
  if (state_ == RunState::running || state_ == RunState::stopping) {
    error = "already running";
    return false;
  }
  if (inputId_.empty() || outputId_.empty()) {
    error = "select input and output devices first";
    return false;
  }
  if (devicesOpen_) finishDeviceStop();
  StreamRequest cr, pr;
  cr.deviceId = inputId_;
  pr.deviceId = outputId_;
  cr.lowLatency = settings_.lowLatencyCapture;
  pr.lowLatency = settings_.lowLatencyPlayback;
  cr.allowSubMs = pr.allowSubMs = allowSubMs();
  if (!backend_.open(cr, pr, &engine_, capInfo_, pbInfo_, error)) {
    if (reason) *reason = backend_.failureReason();
    return false;
  }
  devicesOpen_ = true;
  if (engine_.settings().inputChannel >= static_cast<int>(capInfo_.channels)) {
    error = "input channel out of range for this device";
    finishDeviceStop();
    return false;
  }
  const StreamFormat src{static_cast<double>(capInfo_.sampleRate), static_cast<int>(capInfo_.channels),
                         static_cast<int>(capInfo_.periodFrames)};
  const StreamFormat dst{static_cast<double>(pbInfo_.sampleRate), static_cast<int>(pbInfo_.channels),
                         static_cast<int>(pbInfo_.periodFrames)};
  if (pbInfo_.captureDriven) {
    if (!engine_.configureDuplexProgram(src, dst)) {
      error = "Unsupported capture-driven program format";
      finishDeviceStop();
      return false;
    }
  } else {
    engine_.configure(src, dst);
  }
  if (onConfigured) onConfigured();
  // configure() 內的 arm() 已設安全靜音；故障旗標也已清除。控制逾時狀態保留為靜音條件之一。
  if (controlLost_) engine_.setGateFlag(kGateControlLost, true);
  startedAt_ = now_();
  lastCapCount_ = lastPbCount_ = 0;
  lastCapChange_ = lastPbChange_ = startedAt_;
  capStarted_ = pbStarted_ = false;
  lastXrunTotal_ = 0;
  xrunHistory_.clear();
  awaitingFade_ = false;
  if (!backend_.start(error)) {
    if (reason) *reason = backend_.failureReason();
    finishDeviceStop();
    return false;
  }
  // 只有成功開始串流才建立可確認的新工作階段。失敗的啟動不應讓
  // 仍屬同一故障／裝置的重連工作失去原有 generation。
  ++generation_;
  devicesRunning_ = true;
  setState(RunState::running, "generation " + std::to_string(generation_) + " started muted; awaiting confirm_unmute");
  return true;
}

void EngineSession::stop() {
  if (state_ == RunState::stopped) return;
  if (!devicesRunning_) {
    finishDeviceStop();
    setState(RunState::stopped);
    return;
  }
  engine_.setGateFlag(kGateStopping, true);
  awaitingFade_ = true;
  fadeStartedAt_ = now_();
  resetsAtFade_ = engine_.resetsAfterFade();
  setState(RunState::stopping);
}

bool EngineSession::confirmUnmute(std::uint64_t generation, std::string& error) {
  if (state_ != RunState::running) {
    error = "engine is not running";
    return false;
  }
  if (generation != generation_) {
    error = "generation mismatch: confirmation belongs to an earlier start";
    return false;
  }
  if (controlLost_) {
    error = "control channel timed out; send a heartbeat first";
    return false;
  }
  engine_.setGateFlag(kGateSafety, false);
  events_.push_back({"state", "unmuted", "safety mute released by explicit confirmation"});
  return true;
}

void EngineSession::setUserMute(bool muted) { engine_.setGateFlag(kGateUser, muted); }

void EngineSession::heartbeat() {
  lastHeartbeat_ = now_();
  if (controlLost_) {
    controlLost_ = false;
    engine_.setGateFlag(kGateControlLost, false);
    // 安全靜音維持：需要重新確認
    events_.push_back({"control_restored", "heartbeat", "output stays muted until confirm_unmute"});
  }
}

void EngineSession::enterFault(const std::string& reason, const std::string& detail) {
  if (state_ == RunState::fault || state_ == RunState::stopped) return;
  engine_.setGateFlag(kGateFault, true);
  engine_.setGateFlag(kGateSafety, true);  // 之後重啟也必須重新確認
  lastFault_ = {"fault", reason, detail};
  ++faultCount_;
  events_.push_back(lastFault_);
  if (devicesRunning_) {
    awaitingFade_ = true;
    fadeStartedAt_ = now_();
    resetsAtFade_ = engine_.resetsAfterFade();
  }
  setState(RunState::fault, reason);
}

void EngineSession::finishDeviceStop() {
  if (devicesOpen_) {
    backend_.stop();
    backend_.close();
  }
  devicesOpen_ = devicesRunning_ = false;
  awaitingFade_ = false;
  if (onDevicesStopped) onDevicesStopped();
}

double EngineSession::runningSeconds() const {
  return state_ == RunState::running ? now_() - startedAt_ : 0.0;
}

double EngineSession::deviceLatencyEstimateMs() const {
  double ms = 0.0;
  if (capInfo_.sampleRate) ms += 1000.0 * capInfo_.periodFrames / capInfo_.sampleRate;
  if (pbInfo_.sampleRate)
    ms += 1000.0 * pbInfo_.periodFrames * std::max<std::uint32_t>(1, pbInfo_.periods) / pbInfo_.sampleRate;
  return ms;
}

void EngineSession::poll() {
  if (engine_.role() == EngineRole::monitor) engine_.serviceMonitorFx();
  const double t = now_();

  // 心跳逾時：不論狀態都先靜音
  if (settings_.controlTimeoutMs > 0 && !controlLost_ && (t - lastHeartbeat_) * 1000.0 > settings_.controlTimeoutMs) {
    controlLost_ = true;
    engine_.setGateFlag(kGateControlLost, true);
    engine_.setGateFlag(kGateSafety, true);
    events_.push_back({"control_lost", "heartbeat_timeout", "output muted; confirm_unmute required after heartbeat"});
  }

  // 淡出等待（停止或故障）
  if (awaitingFade_) {
    const bool faded = engine_.resetsAfterFade() > resetsAtFade_;
    if (faded || (t - fadeStartedAt_) * 1000.0 > settings_.fadeTimeoutMs) {
      finishDeviceStop();
      if (state_ == RunState::stopping) setState(RunState::stopped);
    }
    return;
  }
  if (state_ != RunState::running) return;

  // 裝置事件
  const std::uint32_t ev = engine_.takeDeviceEvents();
  if (ev & (1u << static_cast<std::uint32_t>(DeviceEvent::captureLost))) {
    enterFault("input_device_lost", "the microphone stopped or was removed");
    return;
  }
  if (ev & (1u << static_cast<std::uint32_t>(DeviceEvent::playbackLost))) {
    enterFault("output_device_lost", "the output endpoint stopped or was removed");
    return;
  }
  if (ev & (1u << static_cast<std::uint32_t>(DeviceEvent::rerouted)))
    events_.push_back({"warning", "rerouted", "the system rerouted a stream"});
  if (ev & (1u << static_cast<std::uint32_t>(DeviceEvent::interrupted)))
    events_.push_back({"warning", "interrupted", "the system interrupted a stream"});

  // 看門狗：回呼停擺
  const auto& h = engine_.health();
  const std::uint64_t cap = h.captureCallbacks.load(std::memory_order_acquire);
  const std::uint64_t pb = h.playbackCallbacks.load(std::memory_order_acquire);
  if (cap != lastCapCount_) {
    lastCapCount_ = cap;
    lastCapChange_ = t;
    capStarted_ = true;
  }
  if (pb != lastPbCount_) {
    lastPbCount_ = pb;
    lastPbChange_ = t;
    pbStarted_ = true;
  }
  const double sinceStart = (t - startedAt_) * 1000.0;
  if ((pbStarted_ || sinceStart > settings_.startGraceMs) && (t - lastPbChange_) * 1000.0 > settings_.outputStallMs) {
    enterFault("output_stalled", "no output callback for " + std::to_string(static_cast<int>((t - lastPbChange_) * 1000)) + " ms");
    return;
  }
  if ((capStarted_ || sinceStart > settings_.startGraceMs) && (t - lastCapChange_) * 1000.0 > settings_.inputStallMs) {
    enterFault("input_stalled", "no input callback for " + std::to_string(static_cast<int>((t - lastCapChange_) * 1000)) + " ms");
    return;
  }

  // 連續斷音
  const std::uint64_t xr = h.underrunEvents.load(std::memory_order_relaxed) + h.overflowEvents.load(std::memory_order_relaxed);
  if (xr > lastXrunTotal_) {
    xrunHistory_.emplace_back(t, xr - lastXrunTotal_);
    lastXrunTotal_ = xr;
  }
  while (!xrunHistory_.empty() && t - xrunHistory_.front().first > settings_.xrunWindowSec) xrunHistory_.pop_front();
  std::uint64_t recent = 0;
  for (const auto& e : xrunHistory_) recent += e.second;
  // Keep the running stream's adaptive reserve. Don't interrupt a performance
  // to reopen the device. Back off on the next start of this monitor pair.
  if (recent >= 2 && allowSubMs() &&
      (capInfo_.periodFrames * 1000.0 < capInfo_.sampleRate || pbInfo_.periodFrames * 1000.0 < pbInfo_.sampleRate))
    avoidSubMs_ = true;
  if (settings_.xrunFaultCount > 0 && recent >= static_cast<std::uint64_t>(settings_.xrunFaultCount)) {
    enterFault("xrun_burst", std::to_string(recent) + " dropouts within " +
                                 std::to_string(static_cast<int>(settings_.xrunWindowSec)) + " s");
    return;
  }
}

std::vector<SessionEvent> EngineSession::takeEvents() {
  std::vector<SessionEvent> out;
  out.swap(events_);
  return out;
}

}}  // namespace es::engine
