// SPDX-License-Identifier: MPL-2.0
#include "protocol.h"

#include <algorithm>
#include <cmath>

#include "device_sim.h"
#include "engine.h"
#include "lab_settings.h"
#include "rt.h"

namespace es { namespace engine {

const char* const kEngineVersion = "0.2.0-lab";

namespace {
double toDb(float g) { return std::round(gainToDb(g) * 10.0) / 10.0; }
double r2(double v) { return std::round(v * 100.0) / 100.0; }

Json timerJson(const CallbackTimer::Snapshot& s, double periodUs) {
  Json j = Json::makeObject();
  j.set("count", s.count);
  j.set("periodUs", r2(periodUs));
  j.set("meanUs", r2(s.meanUs));
  j.set("p50Us", r2(s.p50Us));
  j.set("p99Us", r2(s.p99Us));
  j.set("p999Us", r2(s.p999Us));
  j.set("maxUs", r2(s.maxUs));
  j.set("over70pct", s.over70);
  j.set("over90pct", s.over90);
  j.set("over100pct", s.over100);
  return j;
}

Json deviceJson(const DeviceInfo& d) {
  Json j = Json::makeObject();
  j.set("id", d.id);
  j.set("name", d.name);
  j.set("isDefault", d.isDefault);
  j.set("sharedSampleRate", static_cast<double>(d.sharedSampleRate));
  j.set("sharedChannels", static_cast<double>(d.sharedChannels));
  if (d.defaultPeriodMs > 0) j.set("defaultPeriodMs", r2(d.defaultPeriodMs));
  if (d.minimumPeriodMs > 0) j.set("minimumPeriodMs", r2(d.minimumPeriodMs));
  Json fs = Json::makeArray();
  for (const auto& f : d.formats) {
    Json fj = Json::makeObject();
    fj.set("format", f.sampleFormat);
    fj.set("channels", static_cast<double>(f.channels));
    fj.set("sampleRate", static_cast<double>(f.sampleRate));
    fj.set("exclusiveOnly", f.exclusiveOnly);
    fs.push(std::move(fj));
  }
  j.set("formats", std::move(fs));
  return j;
}

Json streamJson(const StreamInfo& s) {
  Json j = Json::makeObject();
  j.set("name", s.deviceName);
  j.set("sampleRate", static_cast<double>(s.sampleRate));
  j.set("channels", static_cast<double>(s.channels));
  j.set("periodFrames", static_cast<double>(s.periodFrames));
  j.set("periods", static_cast<double>(s.periods));
  j.set("periodMs", s.sampleRate ? r2(1000.0 * s.periodFrames / s.sampleRate) : 0.0);
  if (s.bufferFrames) j.set("bufferFrames", static_cast<double>(s.bufferFrames));
  j.set("lowLatencyRequested", s.lowLatencyRequested);
  j.set("lowLatencyActive", s.lowLatencyActive);
  return j;
}
}  // namespace

Protocol::Protocol(EngineSession& session, Emit emit, SimBackend* sim)
    : session_(session), emit_(std::move(emit)), sim_(sim) {
  fx_.attachProgram(&session_.engine(), [this] { return session_.audioActive(); });
  session_.onConfigured = [this] { fx_.afterConfigure(); };
  session_.onDevicesStopped = [this] { fx_.settle(&session_.engine()); };
}

void Protocol::attachMonitor(EngineSession* monitor, SimBackend* monitorSim) {
  monitor_ = monitor;
  monitorSim_ = monitorSim;
  if (!monitor_) return;
  auto& st = monitor_->engine().settings();
  st.role = EngineRole::monitor;
  st.directWhenSameRate = true;
  st.resamplerHalfTaps = 8;
  st.safetyMarginMs = 1.0;
  st.maxSafetyMarginMs = 20.0;
  st.gateFadeMs = 10.0;
  monitor_->settings() = session_.settings();
  monitor_->settings().lowLatencyCapture = monitorLowLatency_;
  monitor_->settings().lowLatencyPlayback = monitorLowLatency_;
  monitor_->engine().setMonitorMix(monDry_, monProc_, monWet_);
  fx_.attachMonitor(&monitor_->engine(), [this] { return monitor_->audioActive(); });
  monitor_->onConfigured = [this] { fx_.afterConfigure(); };
  monitor_->onDevicesStopped = [this] { fx_.settle(&monitor_->engine()); };
}

void Protocol::markDirty() {
  if (!dirty_) dirtySince_ = session_.now();
  dirty_ = true;
}

void Protocol::setInputGainDb(float db) {
  inputGainDb_ = db;
  session_.engine().chain().setParam(0, 0, db);
  if (monitor_) monitor_->engine().chain().setParam(0, 0, db);
}

// 監聽的閘跟著 program：program 還在等確認、使用者靜音、控制逾時、program 不在執行 → 監聽也靜音
void Protocol::syncMonitorGate() {
  if (!monitor_) return;
  const auto pf = session_.engine().gateFlags();
  monitor_->setUserMute((pf & kGateUser) != 0);
  const bool programConfirmed = session_.state() == RunState::running && (pf & kGateSafety) == 0;
  if (monitor_->state() == RunState::running && programConfirmed && monitor_->awaitingConfirm() && !monitor_->controlLost()) {
    std::string e;
    monitor_->confirmUnmute(monitor_->generation(), e);
  }
  if (!programConfirmed && !monitor_->awaitingConfirm() && monitor_->state() == RunState::running)
    monitor_->engine().setGateFlag(kGateSafety, true);
  lastProgramConfirmed_ = programConfirmed;
}

bool Protocol::startMonitor(std::string& err) {
  if (!monitor_) {
    err = "this engine was started without monitor support";
    return false;
  }
  if (session_.state() != RunState::running) {
    err = "start the program output first";
    return false;
  }
  if (monitorOutputId_.empty()) {
    err = "select a monitor output first";
    return false;
  }
  if (monitor_->state() == RunState::running) return true;
  if (monitor_->state() == RunState::stopping || monitor_->audioActive()) {
    // 故障後的淡出還沒完成時，監聽的音訊執行緒還在跑：不能改它的設定
    err = "monitor is stopping; retry";
    return false;
  }
  monitor_->settings().lowLatencyCapture = monitorLowLatency_;
  monitor_->settings().lowLatencyPlayback = monitorLowLatency_;
  monitor_->engine().settings().inputChannel = session_.engine().settings().inputChannel;
  monitor_->engine().settings().lowLatencyMonitor = monitorLowLatency_;
  if (!monitor_->selectDevices(session_.inputId(), monitorOutputId_, err)) return false;
  if (!monitor_->start(err)) return false;
  monitor_->engine().chain().setParam(0, 0, inputGainDb_);
  monitor_->engine().setMonitorMix(monDry_, monProc_, monWet_);
  syncMonitorGate();
  return true;
}

Json Protocol::monitorJson() {
  Json m = Json::makeObject();
  m.set("available", monitor_ != nullptr);
  if (!monitor_) return m;
  m.set("state", runStateName(monitor_->state()));
  m.set("wanted", monitorWanted_);
  m.set("output", monitorOutputId_);
  m.set("lowLatencyRequested", monitorLowLatency_);
  Json mix = Json::makeObject();
  mix.set("dry", static_cast<double>(monDry_));
  mix.set("processed", static_cast<double>(monProc_));
  mix.set("wet", static_cast<double>(monWet_));
  m.set("mix", std::move(mix));
  auto& eng = monitor_->engine();
  const auto& h = eng.health();
  m.set("silent", eng.gateClosed() || monitor_->state() != RunState::running);
  m.set("directMode", eng.directMode());
  m.set("fxIdle", eng.monitorFxIdle());
  if (monitor_->captureInfo().open) m.set("inputStream", streamJson(monitor_->captureInfo()));
  if (monitor_->playbackInfo().open) m.set("outputStream", streamJson(monitor_->playbackInfo()));
  Json lat = Json::makeObject();
  const double proc = eng.processingLatencyMs();
  const double dev = monitor_->deviceLatencyEstimateMs();
  lat.set("bufferMs", r2(proc));
  lat.set("deviceEstimateMs", r2(dev));
  lat.set("totalEstimateMs", r2(proc + dev));
  lat.set("note", "bufferMs is measured inside the engine; deviceEstimateMs is inferred from the periods the driver reported");
  m.set("latency", std::move(lat));
  const auto& cap = monitor_->captureInfo();
  const auto& pb = monitor_->playbackInfo();
  Json timing = Json::makeObject();
  timing.set("capture", timerJson(h.captureTimer.snapshot(), cap.sampleRate ? 1e6 * cap.periodFrames / cap.sampleRate : 0));
  timing.set("playback", timerJson(h.playbackTimer.snapshot(), pb.sampleRate ? 1e6 * pb.periodFrames / pb.sampleRate : 0));
  m.set("callbacks", std::move(timing));
  Json x = Json::makeObject();
  x.set("underruns", h.underrunEvents.load());
  x.set("overflows", h.overflowEvents.load());
  x.set("resyncDrops", h.resyncDrops.load());
  x.set("slips", h.directSlips.load());
  x.set("guardClipSamples", h.guardClipSamples.load());
  m.set("xruns", std::move(x));
  m.set("driftEstimatePpm", r2(h.driftEstimate.load() * 1e6));
  m.set("faults", monitor_->faultCount());
  if (!monitor_->lastFault().reason.empty()) {
    Json f = Json::makeObject();
    f.set("reason", monitor_->lastFault().reason);
    f.set("detail", monitor_->lastFault().detail);
    m.set("lastFault", std::move(f));
  }
  return m;
}

void Protocol::emitEvent(Json ev) {
  Json j = Json::makeObject();
  j.set("v", kProtocolVersion);
  j.set("type", "event");
  for (const auto& kv : ev.members()) j.set(kv.first, kv.second);
  emit_(j.dump());
}

void Protocol::sendHello() {
  Json e = Json::makeObject();
  e.set("event", "hello");
  e.set("protocol", kProtocolVersion);
  e.set("engine", "elitesand-vocal-engine");
  e.set("version", kEngineVersion);
  e.set("backend", session_.backend().name());
  e.set("state", runStateName(session_.state()));
  emitEvent(std::move(e));
}

void Protocol::respondOk(const Json* id, Json result) {
  Json j = Json::makeObject();
  j.set("v", kProtocolVersion);
  j.set("type", "response");
  j.set("id", id ? *id : Json::makeNull());
  j.set("ok", true);
  j.set("result", std::move(result));
  emit_(j.dump());
}

void Protocol::respondError(const Json* id, const std::string& code, const std::string& message,
                            DeviceFailure reason) {
  Json err = Json::makeObject();
  err.set("code", code);
  err.set("message", message);
  // Optional detail for v1 callers. The original code still drives recovery.
  switch (reason) {
    case DeviceFailure::scan: err.set("deviceReason", "device_scan"); break;
    case DeviceFailure::inputOpen: err.set("deviceReason", "input_open"); break;
    case DeviceFailure::outputOpen: err.set("deviceReason", "output_open"); break;
    case DeviceFailure::bridgeBusy: err.set("deviceReason", "bridge_busy"); break;
    case DeviceFailure::exclusiveUnavailable: err.set("deviceReason", "exclusive_unavailable"); break;
    case DeviceFailure::unknown: break;
  }
  Json j = Json::makeObject();
  j.set("v", kProtocolVersion);
  j.set("type", "response");
  j.set("id", id ? *id : Json::makeNull());
  j.set("ok", false);
  j.set("error", std::move(err));
  emit_(j.dump());
}

void Protocol::handleOversizedLine() {
  ++badLines_;
  respondError(nullptr, "line_too_long", "request exceeds 65536 bytes and was discarded");
}

void Protocol::handleLine(const std::string& raw) {
  std::string line = raw;
  while (!line.empty() && (line.back() == '\r' || line.back() == '\n')) line.pop_back();
  if (line.empty()) return;
  session_.heartbeat();  // 任何一行都證明父程序還活著
  if (monitor_) monitor_->heartbeat();
  Json msg;
  std::string perr;
  if (!parseJson(line, msg, perr)) {
    ++badLines_;
    respondError(nullptr, "parse_error", perr);
    return;
  }
  if (!msg.isObject()) {
    ++badLines_;
    respondError(nullptr, "bad_request", "message must be a JSON object");
    return;
  }
  const Json* id = msg.get("id");
  if (id && !(id->isNumber() || id->isString())) id = nullptr;
  const Json* v = msg.get("v");
  if (!v || !v->isNumber() || v->asNumber() != kProtocolVersion) {
    respondError(id, "protocol_mismatch", "this engine speaks protocol v1");
    return;
  }
  const Json* cmd = msg.get("cmd");
  if (!cmd || !cmd->isString()) {
    respondError(id, "bad_request", "missing cmd");
    return;
  }
  dispatch(msg, id, cmd->asString());
}

Json Protocol::metersJson() {
  auto& h = session_.engine().healthMutable();
  Json j = Json::makeObject();
  j.set("inputPeakDb", toDb(h.inputPeak.exchange(0.0f)));
  j.set("preGatePeakDb", toDb(h.preGatePeak.exchange(0.0f)));
  j.set("outputPeakDb", toDb(h.outputPeak.exchange(0.0f)));
  j.set("limiterGainReductionDb", std::max(0.0, -toDb(h.limiterMinGain.exchange(1.0f))));
  j.set("inputClipSamples", h.inputClipSamples.load());
  j.set("muted", session_.engine().gateClosed());
  j.set("fx", fx_.meters());
  j.set("tune", tuneJson());
  if (monitor_) {
    auto& mh = monitor_->engine().healthMutable();
    j.set("monitorOutputPeakDb", toDb(mh.outputPeak.exchange(0.0f)));
    mh.inputPeak.exchange(0.0f);
    mh.preGatePeak.exchange(0.0f);
  }
  return j;
}

Json Protocol::healthJson() {
  auto& eng = session_.engine();
  const auto& h = eng.health();
  Json j = Json::makeObject();
  Json x = Json::makeObject();
  const auto under = h.underrunEvents.load(), over = h.overflowEvents.load(), drops = h.resyncDrops.load();
  const auto pbT = h.playbackTimer.snapshot();
  x.set("underruns", under);
  x.set("overflows", over);
  x.set("overflowFrames", h.overflowFrames.load());
  x.set("resyncDrops", drops);
  x.set("lateCallbacks", pbT.over100);
  x.set("total", under + over + drops);
  j.set("xruns", std::move(x));
  Json cb = Json::makeObject();
  const auto& inF = eng.inputFormat();
  const auto& outF = eng.outputFormat();
  const auto cin = session_.captureInfo(), cout = session_.playbackInfo();
  cb.set("capture", timerJson(h.captureTimer.snapshot(), cin.sampleRate ? 1e6 * cin.periodFrames / cin.sampleRate : 0));
  cb.set("playback", timerJson(pbT, cout.sampleRate ? 1e6 * cout.periodFrames / cout.sampleRate : 0));
  j.set("callbacks", std::move(cb));
  Json lat = Json::makeObject();
  lat.set("processingMs", r2(eng.processingLatencyMs()));
  lat.set("deviceEstimateMs", r2(session_.deviceLatencyEstimateMs()));
  lat.set("targetFillMs", r2(eng.targetFillMs()));
  lat.set("fillMs", r2(h.fillFrames.load() * 1000.0 / std::max(1.0, inF.sampleRate)));
  lat.set("safetyMarginMs", r2(eng.safetyMarginMs()));
  lat.set("chainLatencyFrames", eng.chain().latencyFrames());
  lat.set("note", "processingMs is measured from the engine's own buffers; deviceEstimateMs is inferred from reported periods");
  j.set("latency", std::move(lat));
  Json d = Json::makeObject();
  d.set("correctionPpm", r2(h.driftCorrection.load() * 1e6));
  d.set("estimatePpm", r2(h.driftEstimate.load() * 1e6));
  d.set("saturated", h.driftSaturated.load());
  d.set("inputRate", inF.sampleRate);
  d.set("outputRate", outF.sampleRate);
  j.set("drift", std::move(d));
  Json fr = Json::makeObject();
  fr.set("capture", h.captureFrames.load());
  fr.set("playback", h.playbackFrames.load());
  fr.set("captureCallbacks", h.captureCallbacks.load());
  fr.set("playbackCallbacks", h.playbackCallbacks.load());
  j.set("frames", std::move(fr));
  j.set("inputClipSamples", h.inputClipSamples.load());
  j.set("faults", session_.faultCount());
  j.set("badControlLines", badLines_);
  Json lp = Json::makeObject();
  lp.set("fxChainMs", r2(eng.fx().latencyFrames() * 1000.0 / std::max(1.0, outF.sampleRate)));
  lp.set("finalLimiterMs", r2(eng.finalLimiterLatencyFrames() * 1000.0 / std::max(1.0, outF.sampleRate)));
  lp.set("totalEstimateMs", r2(eng.processingLatencyMs() + session_.deviceLatencyEstimateMs()));
  lp.set("note", "suggested OBS sync offset for desktop audio = totalEstimateMs (inferred; verify with a clap test)");
  j.set("programLatency", std::move(lp));
  if (monitor_) j.set("monitor", monitorJson());
  return j;
}

Json Protocol::tuneJson() {
  const auto& t = session_.engine().tuner();
  const double fs = session_.engine().outputFormat().sampleRate;
  Json j = Json::makeObject();
  j.set("mode", t.mode() == dsp::TuneMode::Heavy ? "heavy" : t.mode() == dsp::TuneMode::Light ? "light" : "off");
  j.set("harmony", t.harmony() == dsp::Harmony::Upper ? "upper" : t.harmony() == dsp::Harmony::Lower ? "lower" : "off");
  j.set("focus", session_.engine().focus());
  j.set("melody", static_cast<double>(melodyId_));
  j.set("following", t.following());
  j.set("cents", r2(t.correctionCents()));
  j.set("latencyMs", r2(t.latencyFrames() * 1000.0 / std::max(1.0, fs)));
  return j;
}

Json Protocol::statusJson() {
  Json j = Json::makeObject();
  j.set("state", runStateName(session_.state()));
  j.set("generation", session_.generation());
  Json gate = Json::makeObject();
  const auto flags = session_.engine().gateFlags();
  gate.set("awaitingConfirm", (flags & kGateSafety) != 0);
  gate.set("userMuted", (flags & kGateUser) != 0);
  gate.set("fault", (flags & kGateFault) != 0);
  gate.set("controlLost", (flags & kGateControlLost) != 0);
  gate.set("outputSilent", session_.engine().gateClosed() || session_.state() != RunState::running);
  j.set("gate", std::move(gate));
  Json dev = Json::makeObject();
  dev.set("input", session_.inputId());
  dev.set("output", session_.outputId());
  dev.set("inputChannel", session_.engine().settings().inputChannel);
  if (session_.captureInfo().open) dev.set("inputStream", streamJson(session_.captureInfo()));
  if (session_.playbackInfo().open) dev.set("outputStream", streamJson(session_.playbackInfo()));
  j.set("devices", std::move(dev));
  if (!session_.lastFault().reason.empty()) {
    Json f = Json::makeObject();
    f.set("reason", session_.lastFault().reason);
    f.set("detail", session_.lastFault().detail);
    j.set("lastFault", std::move(f));
  }
  j.set("runningSeconds", r2(session_.runningSeconds()));
  Json fxs = Json::makeObject();
  fxs.set("preset", fx_.presetId());
  fxs.set("modified", fx_.modified());
  fxs.set("chainBypass", fx_.chainBypassed());
  fxs.set("inputGainDb", static_cast<double>(inputGainDb_));
  j.set("fx", std::move(fxs));
  j.set("monitor", monitorJson());
  if (!settingsPath_.empty()) {
    Json st = Json::makeObject();
    st.set("path", settingsPath_);
    st.set("unsaved", dirty_);
    if (!lastSaveError_.empty()) st.set("lastError", lastSaveError_);
    j.set("settings", std::move(st));
  }
  j.set("tune", tuneJson());
  if (extensionStatus) extensionStatus(j);
  return j;
}

void Protocol::dispatch(const Json& msg, const Json* id, const std::string& cmd) {
  auto str = [&](const char* k) -> const std::string* {
    const Json* v = msg.get(k);
    return v && v->isString() ? &v->asString() : nullptr;
  };
  auto num = [&](const char* k, double& out) {
    const Json* v = msg.get(k);
    if (!v || !v->isNumber()) return false;
    out = v->asNumber();
    return true;
  };
  auto boolean = [&](const char* k, bool& out) {
    const Json* v = msg.get(k);
    if (!v || !v->isBool()) return false;
    out = v->asBool();
    return true;
  };
  if (onCommand) onCommand(cmd, msg);
  std::string err;
  auto& chain = session_.engine().chain();

  if (cmd == "hello") {
    double p = 0;
    if (num("protocol", p) && p != kProtocolVersion) {
      respondError(id, "protocol_mismatch", "client protocol differs; engine speaks v1");
      return;
    }
    double hb = 0;
    if (num("heartbeatTimeoutMs", hb)) session_.settings().controlTimeoutMs = std::clamp(hb, 0.0, 600000.0);
    Json r = Json::makeObject();
    r.set("protocol", kProtocolVersion);
    r.set("engine", "elitesand-vocal-engine");
    r.set("version", kEngineVersion);
    r.set("backend", session_.backend().name());
    r.set("heartbeatTimeoutMs", session_.settings().controlTimeoutMs);
    if (monitor_) monitor_->settings().controlTimeoutMs = session_.settings().controlTimeoutMs;
    Json feats = Json::makeArray();
    for (const char* f : {"fx_chain", "presets", "settings_file", "tune"}) feats.push(Json::makeString(f));
    if (monitor_) feats.push(Json::makeString("monitor"));
    r.set("features", std::move(feats));
    respondOk(id, std::move(r));
  } else if (cmd == "ping") {
    Json r = Json::makeObject();
    r.set("t", r2(session_.now()));
    r.set("state", runStateName(session_.state()));
    respondOk(id, std::move(r));
  } else if (cmd == "list_devices") {
    std::vector<DeviceInfo> devs;
    if (!session_.listDevices(devs, err)) {
      respondError(id, "device_error", err, DeviceFailure::scan);
      return;
    }
    Json ins = Json::makeArray(), outs = Json::makeArray();
    for (const auto& d : devs) (d.capture ? ins : outs).push(deviceJson(d));
    Json r = Json::makeObject();
    r.set("inputs", std::move(ins));
    r.set("outputs", std::move(outs));
    respondOk(id, std::move(r));
  } else if (cmd == "select_devices") {
    const std::string* in = str("input");
    const std::string* out = str("output");
    if (!in || !out) {
      respondError(id, "bad_request", "input and output device ids (strings) are required");
      return;
    }
    double ch = 0;
    int inputChannel = 0;
    if (num("inputChannel", ch)) {
      if (ch < -1 || ch > 63 || ch != std::floor(ch)) {
        respondError(id, "bad_request", "inputChannel must be an integer in -1..63");
        return;
      }
      inputChannel = static_cast<int>(ch);
    }
    if (session_.state() == RunState::running || session_.state() == RunState::stopping) {
      respondError(id, "invalid_state", "stop the engine before changing devices");
      return;
    }
    if (!session_.selectDevices(*in, *out, err)) {
      respondError(id, "bad_request", err);
      return;
    }
    session_.engine().settings().inputChannel = inputChannel;
    markDirty();
    respondOk(id, statusJson());
  } else if (cmd == "start") {
    DeviceFailure reason;
    if (!session_.start(err, &reason)) {
      respondError(id, session_.state() == RunState::running ? "invalid_state" : "device_error", err, reason);
      return;
    }
    setInputGainDb(inputGainDb_);
    if (monitorWanted_) {
      std::string me;
      if (!startMonitor(me)) {
        Json ev = Json::makeObject();
        ev.set("event", "monitor_fault");
        ev.set("reason", "monitor_start_failed");
        ev.set("detail", me);
        emitEvent(std::move(ev));
      }
    }
    respondOk(id, statusJson());
  } else if (cmd == "stop") {
    if (monitor_) monitor_->stop();
    session_.stop();
    respondOk(id, statusJson());
  } else if (cmd == "confirm_unmute") {
    double g = -1;
    if (!num("generation", g)) {
      respondError(id, "bad_request", "generation (number) is required");
      return;
    }
    if (!session_.confirmUnmute(static_cast<std::uint64_t>(std::max(0.0, g)), err)) {
      respondError(id, "invalid_state", err);
      return;
    }
    syncMonitorGate();
    respondOk(id, statusJson());
  } else if (cmd == "mute") {
    bool m = true;
    if (!boolean("muted", m)) {
      respondError(id, "bad_request", "muted (boolean) is required");
      return;
    }
    session_.setUserMute(m);
    syncMonitorGate();
    respondOk(id, statusJson());
  } else if (cmd == "set_param") {
    const std::string* slot = str("slot");
    const std::string* param = str("param");
    double value = 0;
    if (!slot || !param || !num("value", value)) {
      respondError(id, "bad_request", "slot, param (strings) and value (number) are required");
      return;
    }
    const int si = chain.findSlot(*slot);
    const int pi = chain.findParam(si, *param);
    if (si < 0 || pi < 0) {
      respondError(id, "bad_request", "unknown slot or param");
      return;
    }
    const auto res = chain.setParam(si, pi, static_cast<float>(value));
    if (res == ProcessorChain::SetResult::ok && *slot == "input_gain") {
      inputGainDb_ = chain.paramValue(si, pi);
      if (monitor_) monitor_->engine().chain().setParam(si, pi, inputGainDb_);
      markDirty();
    }
    if (res == ProcessorChain::SetResult::queueFull) {
      respondError(id, "busy", "parameter queue full; retry");
      return;
    }
    if (res != ProcessorChain::SetResult::ok) {
      respondError(id, "bad_request", "invalid value");
      return;
    }
    Json r = Json::makeObject();
    r.set("slot", *slot);
    r.set("param", *param);
    r.set("value", static_cast<double>(chain.paramValue(si, pi)));
    respondOk(id, std::move(r));
  } else if (cmd == "set_bypass") {
    const std::string* target = str("target");
    bool b = false;
    if (!target || !boolean("bypass", b)) {
      respondError(id, "bad_request", "target (\"chain\" or a slot id) and bypass (boolean) are required");
      return;
    }
    if (*target == "chain") {
      fx_.setChainBypass(b);
      markDirty();
    } else {
      const int si = chain.findSlot(*target);
      if (si < 0) {
        respondError(id, "bad_request", "unknown slot");
        return;
      }
      chain.setSlotBypass(si, b);
    }
    Json r = Json::makeObject();
    r.set("target", *target);
    r.set("bypass", b);
    respondOk(id, std::move(r));
  } else if (cmd == "get_chain") {
    Json slots = Json::makeArray();
    for (int s = 0; s < chain.slotCount(); ++s) {
      Json sj = Json::makeObject();
      sj.set("id", chain.slotId(s));
      sj.set("bypass", chain.slotBypassed(s));
      sj.set("latencyFrames", chain.processor(s)->latencyFrames());
      Json ps = Json::makeArray();
      const auto& params = chain.slotParams(s);
      for (std::size_t p = 0; p < params.size(); ++p) {
        Json pj = Json::makeObject();
        pj.set("id", params[p].id);
        pj.set("min", static_cast<double>(params[p].minValue));
        pj.set("max", static_cast<double>(params[p].maxValue));
        pj.set("default", static_cast<double>(params[p].defaultValue));
        pj.set("value", static_cast<double>(chain.paramValue(s, static_cast<int>(p))));
        ps.push(std::move(pj));
      }
      sj.set("params", std::move(ps));
      slots.push(std::move(sj));
    }
    Json r = Json::makeObject();
    r.set("chainBypass", fx_.chainBypassed());
    r.set("slots", std::move(slots));
    r.set("fx", fx_.describe());
    Json post = Json::makeArray();
    post.push(Json::makeString("fx_chain (L2 effects; see get_fx)"));
    post.push(Json::makeString("final_safety_limiter (not bypassable)"));
    post.push(Json::makeString("output_gate (mute priority)"));
    r.set("post", std::move(post));
    respondOk(id, std::move(r));
  } else if (cmd == "list_presets") {
    Json arr = Json::makeArray();
    for (const auto& b : builtinPresets()) {
      auto pr = dsp::loadPresetFromString(b.text);
      Json pj = Json::makeObject();
      pj.set("id", b.id);
      pj.set("name", pr.ok ? pr.preset.name : b.id);
      pj.set("description", pr.ok ? pr.preset.description : std::string());
      arr.push(std::move(pj));
    }
    Json r = Json::makeObject();
    r.set("presets", std::move(arr));
    r.set("current", fx_.presetId());
    respondOk(id, std::move(r));
  } else if (cmd == "apply_preset") {
    // preset：內建預設組的 id（字串），或完整的預設組 JSON（物件，另可帶 presetId 當名稱）
    const Json* obj = msg.get("preset");
    const std::string* pid = str("presetId");
    std::vector<std::string> warnings;
    bool ok = false;
    if (obj && obj->isString()) ok = fx_.applyBuiltin(obj->asString(), err, warnings);
    else if (obj && obj->isObject()) ok = fx_.applyPresetText(obj->dump(), pid ? *pid : std::string("custom"), err, warnings);
    else err = "preset (a built-in id string, or a preset object) is required";
    if (!ok) {
      respondError(id, "bad_request", err);
      return;
    }
    markDirty();
    Json r = fx_.describe();
    Json w = Json::makeArray();
    for (auto& x : warnings) w.push(Json::makeString(x));
    r.set("warnings", std::move(w));
    respondOk(id, std::move(r));
  } else if (cmd == "get_fx") {
    respondOk(id, fx_.describe());
  } else if (cmd == "set_effect" || cmd == "set_effect_enabled") {
    double idx = -1;
    if (!num("index", idx) || idx != std::floor(idx)) {
      respondError(id, "bad_request", "index (integer) is required");
      return;
    }
    std::vector<std::string> warnings;
    bool ok;
    if (cmd == "set_effect") {
      const Json* params = msg.get("params");
      if (!params || !params->isObject()) {
        respondError(id, "bad_request", "params (object) is required");
        return;
      }
      ok = fx_.setEffect(static_cast<int>(idx), *params, err, warnings);
    } else {
      bool en = false;
      if (!boolean("enabled", en)) {
        respondError(id, "bad_request", "enabled (boolean) is required");
        return;
      }
      ok = fx_.setEffectEnabled(static_cast<int>(idx), en, err);
    }
    if (!ok) {
      respondError(id, err.find("cannot be bypassed") != std::string::npos ? "not_bypassable" : "bad_request", err);
      return;
    }
    markDirty();
    Json r = fx_.describe();
    Json w = Json::makeArray();
    for (auto& x : warnings) w.push(Json::makeString(x));
    r.set("warnings", std::move(w));
    respondOk(id, std::move(r));
  } else if (cmd == "set_input_gain") {
    double db = 0;
    if (!num("db", db) || !std::isfinite(db)) {
      respondError(id, "bad_request", "db (number) is required");
      return;
    }
    setInputGainDb(static_cast<float>(std::clamp(db, -60.0, 24.0)));
    markDirty();
    Json r = Json::makeObject();
    r.set("inputGainDb", static_cast<double>(inputGainDb_));
    respondOk(id, std::move(r));
  } else if (cmd == "set_tune") {
    const std::string* m = str("mode");
    if (!m || (*m != "off" && *m != "light" && *m != "heavy")) {
      respondError(id, "bad_request", "mode must be off, light or heavy");
      return;
    }
    const auto* h = str("harmony");
    bool focus = false;
    if ((msg.get("harmony") && (!h || (*h != "off" && *h != "upper" && *h != "lower"))) ||
        (msg.get("focus") && !boolean("focus", focus))) {
      respondError(id, "bad_request", "expected harmony off/upper/lower and boolean focus");
      return;
    }
    auto& engine = session_.engine();
    engine.setFocus(*m != "off" && focus);
    engine.tuner().setHarmony(*m == "off" || !h ? dsp::Harmony::Off :
        *h == "upper" ? dsp::Harmony::Upper : *h == "lower" ? dsp::Harmony::Lower : dsp::Harmony::Off);
    engine.tuner().setMode(*m == "heavy" ? dsp::TuneMode::Heavy : *m == "light" ? dsp::TuneMode::Light : dsp::TuneMode::Off);
    respondOk(id, tuneJson());
  } else if (cmd == "tune_melody") {
    double mid = 0;
    bool first = true, last = true;
    boolean("first", first);
    boolean("last", last);
    const Json* runs = msg.get("runs");
    if (!num("melody", mid) || !(mid >= 1 && mid <= 4294967295.0) || mid != std::floor(mid) || !runs || !runs->isArray() ||
        runs->items().size() % 3 != 0) {
      respondError(id, "bad_request", "melody (positive integer) and runs [start, length, cents, ...] are required");
      return;
    }
    const auto melodyId = static_cast<std::uint32_t>(mid);
    if (first) {
      melodyDraft_ = std::make_unique<dsp::TuneMelody>();
      melodyDraft_->id = melodyId;
    } else if (!melodyDraft_ || melodyDraft_->id != melodyId) {
      respondError(id, "invalid_state", "melody chunks must start with first: true");
      return;
    }
    const auto& v = runs->items();
    auto& cents = melodyDraft_->cents;
    for (std::size_t i = 0; i < v.size(); i += 3) {
      const double at = v[i].isNumber() ? v[i].asNumber() : -1, len = v[i + 1].isNumber() ? v[i + 1].asNumber() : -1,
                   pitch = v[i + 2].isNumber() ? v[i + 2].asNumber() : -1;
      // 上限一小時；每一段必須接在前一段之後
      if (!(at >= static_cast<double>(cents.size()) && len >= 1 && at + len <= 360000 && pitch >= 1 && pitch <= 12700)) {
        melodyDraft_.reset();
        respondError(id, "bad_request", "runs must be ordered, within one hour, with cents in 1..12700");
        return;
      }
      cents.resize(static_cast<std::size_t>(at), 0);
      cents.resize(static_cast<std::size_t>(at) + static_cast<std::size_t>(len), static_cast<std::int16_t>(pitch));
    }
    if (last) {
      melodyId_ = melodyId;
      session_.engine().tuner().setMelody(std::move(melodyDraft_));
    }
    respondOk(id, tuneJson());
  } else if (cmd == "tune_clock") {
    SongClock c;
    double mid = 0;
    if (!num("melody", mid) || !(mid >= 0 && mid <= 4294967295.0) || mid != std::floor(mid)) {
      respondError(id, "bad_request", "melody (integer; 0 = none) is required");
      return;
    }
    c.melodyId = static_cast<std::uint32_t>(mid);
    double pc = -1;
    if (msg.get("majorPc") && (!num("majorPc", pc) || !(pc >= -1 && pc <= 11) || std::floor(pc) != pc)) {
      respondError(id, "bad_request", "majorPc must be an integer from -1 to 11");
      return;
    }
    c.majorPc = static_cast<int>(pc);
    num("position", c.position);
    num("rate", c.rate);
    num("key", c.key);
    boolean("playing", c.playing);
    if (!(std::fabs(c.position) <= 360000) || !(c.rate >= 0.25 && c.rate <= 4) || !(std::fabs(c.key) <= 24)) {
      respondError(id, "bad_request", "position, rate or key out of range");
      return;
    }
    session_.engine().setSongClock(c);
    respondOk(id, tuneJson());
  } else if (cmd == "select_monitor") {
    if (!monitor_) {
      respondError(id, "unsupported", "this engine was started without monitor support");
      return;
    }
    const std::string* out = str("output");
    if (!out) {
      respondError(id, "bad_request", "output (string; empty = none) is required");
      return;
    }
    if (monitor_->state() == RunState::running || monitor_->state() == RunState::stopping) {
      respondError(id, "invalid_state", "stop the monitor before changing its output");
      return;
    }
    monitorOutputId_ = *out;
    bool ll = monitorLowLatency_;
    if (boolean("lowLatency", ll)) monitorLowLatency_ = ll;
    markDirty();
    respondOk(id, monitorJson());
  } else if (cmd == "start_monitor") {
    if (!startMonitor(err)) {
      respondError(id, monitor_ ? "invalid_state" : "unsupported", err);
      return;
    }
    monitorWanted_ = true;
    markDirty();
    respondOk(id, monitorJson());
  } else if (cmd == "stop_monitor") {
    monitorWanted_ = false;
    if (monitor_) monitor_->stop();
    markDirty();
    respondOk(id, monitorJson());
  } else if (cmd == "set_monitor_mix") {
    double d = monDry_, p = monProc_, w = monWet_;
    num("dry", d);
    num("processed", p);
    num("wet", w);
    if (!std::isfinite(d) || !std::isfinite(p) || !std::isfinite(w)) {
      respondError(id, "bad_request", "levels must be finite numbers");
      return;
    }
    monDry_ = static_cast<float>(std::clamp(d, 0.0, 2.0));
    monProc_ = static_cast<float>(std::clamp(p, 0.0, 2.0));
    monWet_ = static_cast<float>(std::clamp(w, 0.0, 2.0));
    if (monitor_) monitor_->engine().setMonitorMix(monDry_, monProc_, monWet_);
    markDirty();
    respondOk(id, monitorJson());
  } else if (cmd == "set_ui_state") {
    const Json* ui = msg.get("ui");
    if (!ui || !ui->isObject() || ui->dump().size() > 16384) {
      respondError(id, "bad_request", "ui (object, at most 16 KiB) is required");
      return;
    }
    uiState_ = *ui;
    markDirty();
    respondOk(id, Json::makeObject());
  } else if (cmd == "get_settings") {
    respondOk(id, settingsJson());
  } else if (cmd == "save_settings") {
    if (settingsPath_.empty()) {
      respondError(id, "unsupported", "no settings path");
      return;
    }
    if (!saveLabSettings(settingsPath_, settingsJson(), err)) {
      lastSaveError_ = err;
      respondError(id, "io_error", err);
      return;
    }
    dirty_ = false;
    lastSaveError_.clear();
    Json r = Json::makeObject();
    r.set("path", settingsPath_);
    respondOk(id, std::move(r));
  } else if (cmd == "status") {
    respondOk(id, statusJson());
  } else if (cmd == "meters") {
    respondOk(id, metersJson());
  } else if (cmd == "health") {
    respondOk(id, healthJson());
  } else if (cmd == "subscribe") {
    double m = 0, h = 0;
    if (num("metersHz", m)) metersHz_ = std::clamp(m, 0.0, 30.0);
    if (num("healthHz", h)) healthHz_ = std::clamp(h, 0.0, 5.0);
    nextMeters_ = nextHealth_ = session_.now();
    Json r = Json::makeObject();
    r.set("metersHz", metersHz_);
    r.set("healthHz", healthHz_);
    respondOk(id, std::move(r));
  } else if (cmd == "shutdown") {
    if (monitor_) monitor_->stop();
    session_.stop();
    shutdown_ = true;
    respondOk(id, statusJson());
  } else if (cmd == "sim_fault") {
    if (!sim_) {
      respondError(id, "unsupported", "sim_fault is only available with the sim backend");
      return;
    }
    const std::string* kind = str("kind");
    double sec = 1.0;
    num("seconds", sec);
    sec = std::clamp(sec, 0.0, 60.0);
    if (!kind) {
      respondError(id, "bad_request", "kind is required");
      return;
    }
    SimBackend* ms = monitorSim_;
    if (kind->rfind("monitor_", 0) == 0) {
      if (!ms) {
        respondError(id, "unsupported", "no simulated monitor backend");
        return;
      }
      const std::string k = kind->substr(8);
      if (k == "output_lost") ms->injectPlaybackLost();
      else if (k == "input_lost") ms->injectCaptureLost();
      else if (k == "stall_output") ms->stallPlayback(sec);
      else {
        respondError(id, "bad_request", "unknown monitor fault kind");
        return;
      }
      Json r = Json::makeObject();
      r.set("injected", *kind);
      respondOk(id, std::move(r));
      return;
    }
    if (*kind == "input_lost") sim_->injectCaptureLost();
    else if (*kind == "output_lost") sim_->injectPlaybackLost();
    else if (*kind == "input_silent_stop") sim_->injectSilentCaptureStop();
    else if (*kind == "stall_output") sim_->stallPlayback(sec);
    else if (*kind == "stall_input") sim_->stallCapture(sec);
    else if (*kind == "late_output") sim_->delayNextPlayback(sec * 1000.0);
    else if (*kind == "nan") sim_->injectNaN(4800);
    else {
      respondError(id, "bad_request", "unknown fault kind");
      return;
    }
    Json r = Json::makeObject();
    r.set("injected", *kind);
    respondOk(id, std::move(r));
  } else {
    if (extensionCommand) {
      Json r = Json::makeObject();
      std::string code, message;
      if (extensionCommand(cmd, msg, r, code, message)) {
        if (code.empty()) respondOk(id, std::move(r));
        else respondError(id, code, message);
        return;
      }
    }
    respondError(id, "unknown_command", "unknown cmd");
  }
}

void Protocol::tick() {
  session_.poll();
  if (monitor_) {
    // program 不在執行（停止、故障）→ 監聽一起停；監聽自己的問題只影響監聽
    if (session_.state() != RunState::running &&
        (monitor_->state() == RunState::running))
      monitor_->stop();
    monitor_->poll();
    syncMonitorGate();
    for (auto& e : monitor_->takeEvents()) {
      Json j = Json::makeObject();
      j.set("event", "monitor_" + e.type);
      j.set("reason", e.reason);
      if (!e.detail.empty()) j.set("detail", e.detail);
      j.set("monitorState", runStateName(monitor_->state()));
      emitEvent(std::move(j));
    }
  }
  session_.engine().tuner().collect();
  for (auto& e : fx_.tick()) emitEvent(std::move(e));
  if (dirty_ && !settingsPath_.empty() && session_.now() - dirtySince_ > 1.0) {
    std::string err;
    if (saveLabSettings(settingsPath_, settingsJson(), err)) {
      dirty_ = false;
      lastSaveError_.clear();
    } else {
      lastSaveError_ = err;
      dirtySince_ = session_.now() + 5.0;  // 失敗時 5 秒後再試
    }
  }
  for (auto& e : session_.takeEvents()) {
    Json j = Json::makeObject();
    j.set("event", e.type);
    j.set("reason", e.reason);
    if (!e.detail.empty()) j.set("detail", e.detail);
    if (e.type == "state" || e.type == "fault") {
      j.set("state", runStateName(session_.state()));
      j.set("generation", session_.generation());
      j.set("awaitingConfirm", session_.awaitingConfirm());
    }
    emitEvent(std::move(j));
  }
  const double t = session_.now();
  if (metersHz_ > 0 && t >= nextMeters_) {
    nextMeters_ = t + 1.0 / metersHz_;
    Json j = metersJson();
    j.set("event", "meters");
    emitEvent(std::move(j));
  }
  if (healthHz_ > 0 && t >= nextHealth_) {
    nextHealth_ = t + 1.0 / healthHz_;
    Json j = healthJson();
    j.set("event", "health");
    j.set("state", runStateName(session_.state()));
    emitEvent(std::move(j));
  }
}

}}  // namespace es::engine

namespace es { namespace engine {

Json Protocol::settingsJson() {
  Json s = Json::makeObject();
  s.set("version", kLabSettingsVersion);
  s.set("engineVersion", kEngineVersion);
  Json d = Json::makeObject();
  d.set("input", session_.inputId());
  d.set("inputChannel", session_.engine().settings().inputChannel);
  d.set("output", session_.outputId());
  d.set("monitorOutput", monitorOutputId_);
  d.set("monitorLowLatency", monitorLowLatency_);
  s.set("devices", std::move(d));
  Json fx = Json::makeObject();
  fx.set("presetId", fx_.presetId());
  if (fx_.hasPreset()) {
    Json pj;
    std::string e;
    if (parseJson(fx_.presetJson(), pj, e)) fx.set("preset", std::move(pj));
  }
  fx.set("chainBypass", fx_.chainBypassed());
  fx.set("inputGainDb", static_cast<double>(inputGainDb_));
  s.set("fx", std::move(fx));
  Json m = Json::makeObject();
  m.set("wanted", monitorWanted_);
  m.set("dry", static_cast<double>(monDry_));
  m.set("processed", static_cast<double>(monProc_));
  m.set("wet", static_cast<double>(monWet_));
  s.set("monitor", std::move(m));
  s.set("ui", uiState_);
  s.set("note", "Lab settings. Loading this file never starts the engine or unmutes it.");
  return s;
}

bool Protocol::applySettings(const Json& s, std::vector<std::string>& warnings) {
  auto getStr = [](const Json* o, const char* k) -> std::string {
    const Json* v = o ? o->get(k) : nullptr;
    return v && v->isString() ? v->asString() : std::string();
  };
  auto getNum = [](const Json* o, const char* k, double def) -> double {
    const Json* v = o ? o->get(k) : nullptr;
    return v && v->isNumber() && std::isfinite(v->asNumber()) ? v->asNumber() : def;
  };
  auto getBool = [](const Json* o, const char* k, bool def) -> bool {
    const Json* v = o ? o->get(k) : nullptr;
    return v && v->isBool() ? v->asBool() : def;
  };
  const Json* d = s.get("devices");
  std::vector<DeviceInfo> devs;
  std::string err;
  session_.listDevices(devs, err);
  auto exists = [&](const std::string& idv, bool capture) {
    for (const auto& x : devs)
      if (x.id == idv && x.capture == capture) return true;
    return false;
  };
  const std::string in = getStr(d, "input"), out = getStr(d, "output"), mon = getStr(d, "monitorOutput");
  const double ch = getNum(d, "inputChannel", 0);
  if (!in.empty() && !out.empty()) {
    if (!exists(in, true)) warnings.push_back("saved microphone is not present now; choose it again");
    else if (!exists(out, false)) warnings.push_back("saved program output is not present now; choose it again");
    else if (session_.state() == RunState::stopped && session_.selectDevices(in, out, err) && ch >= -1 && ch <= 63)
      session_.engine().settings().inputChannel = static_cast<int>(ch);
  }
  if (!mon.empty()) {
    if (exists(mon, false)) monitorOutputId_ = mon;
    else warnings.push_back("saved monitor output is not present now; choose it again");
  }
  monitorLowLatency_ = getBool(d, "monitorLowLatency", false);
  const Json* fx = s.get("fx");
  if (fx) {
    const Json* pj = fx->get("preset");
    const std::string pid = getStr(fx, "presetId");
    std::vector<std::string> w;
    bool ok = false;
    if (pj && pj->isObject()) ok = fx_.applyPresetText(pj->dump(), pid.empty() ? "custom" : pid, err, w);
    else if (!pid.empty()) ok = fx_.applyBuiltin(pid, err, w);
    if (!ok && (pj || !pid.empty())) warnings.push_back("saved effects could not be loaded: " + err);
    for (auto& x : w) warnings.push_back(x);
    fx_.setChainBypass(getBool(fx, "chainBypass", false));
    setInputGainDb(static_cast<float>(std::clamp(getNum(fx, "inputGainDb", 0.0), -60.0, 24.0)));
  }
  const Json* m = s.get("monitor");
  if (m) {
    monitorWanted_ = getBool(m, "wanted", false);
    monDry_ = static_cast<float>(std::clamp(getNum(m, "dry", 0.0), 0.0, 2.0));
    monProc_ = static_cast<float>(std::clamp(getNum(m, "processed", 0.0), 0.0, 2.0));
    monWet_ = static_cast<float>(std::clamp(getNum(m, "wet", 0.0), 0.0, 2.0));
    if (monitor_) monitor_->engine().setMonitorMix(monDry_, monProc_, monWet_);
  }
  const Json* ui = s.get("ui");
  if (ui && ui->isObject()) uiState_ = *ui;
  dirty_ = false;
  return true;
}

bool Protocol::loadSettings(std::string& error, std::vector<std::string>& warnings) {
  if (settingsPath_.empty()) return false;
  Json s;
  if (!loadLabSettings(settingsPath_, s, error)) return false;
  return applySettings(s, warnings);
}

}}  // namespace es::engine
