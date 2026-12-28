// SPDX-License-Identifier: MPL-2.0
#include "bridge_backend.h"

#include <algorithm>
#include <chrono>

#include "json.h"
#include "session.h"

#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <avrt.h>
#include <mmsystem.h>
#include "exclusive_route.h"
#endif

namespace es { namespace bridge {

using namespace es::engine;

// 內層後端的回呼代理：麥克風與裝置事件照轉給引擎；內層的輸出回呼（模擬後端的虛擬輸出）丟掉
class BridgeBackend::Proxy final : public StreamCallbacks {
 public:
  explicit Proxy(BridgeBackend& b) : b_(b) {}
  void onCapture(const float* x, std::uint32_t f, std::uint32_t c) noexcept override {
    if (b_.cb_) b_.cb_->onCapture(x, f, c);
  }
  void onPlayback(float* x, std::uint32_t f, std::uint32_t c) noexcept override {
    std::fill(x, x + static_cast<std::size_t>(f) * c, 0.0f);
  }
  void onDeviceEvent(DeviceEvent ev) noexcept override {
    if (ev == DeviceEvent::playbackLost) return;  // 內層沒有真正的輸出
    if (b_.cb_) b_.cb_->onDeviceEvent(ev);
  }

 private:
  BridgeBackend& b_;
};

BridgeBackend::BridgeBackend(std::unique_ptr<DeviceBackend> inner, BridgeOutputConfig cfg, std::string innerPlaybackId)
    : inner_(std::move(inner)), cfg_(std::move(cfg)), innerPlaybackId_(std::move(innerPlaybackId)),
      proxy_(std::make_unique<Proxy>(*this)) {}

BridgeBackend::~BridgeBackend() {
  stop();
  inner_->close();
  writer_.close(false);
}

std::string BridgeBackend::name() const { return inner_->name() + "+obs-bridge"; }

bool BridgeBackend::listDevices(std::vector<DeviceInfo>& out, std::string& error) {
  std::vector<DeviceInfo> all;
  if (!inner_->listDevices(all, error)) return false;
  out.clear();
  for (auto& d : all)
    if (d.capture) out.push_back(d);
  DeviceInfo o;
  o.id = outputId();
  o.name = "OBS (vocal bridge, channel " + cfg_.channel + ")";
  o.capture = false;
  o.isDefault = true;
  o.sharedSampleRate = rate_ ? rate_ : cfg_.sampleRate;
  o.sharedChannels = cfg_.channels;
  o.formats.push_back({"f32", cfg_.channels, o.sharedSampleRate, false});
  out.push_back(o);
  return true;
}

bool BridgeBackend::ensureWriter(std::string& error) {
  auto openWriter = [&](std::uint32_t rate) {
    if (writer_.open(cfg_.channel, rate, cfg_.channels, cfg_.blockFrames, error)) return true;
    // writer_busy is the BridgeWriter transport status on Windows and POSIX.
    if (error == "writer_busy") {
      failureReason_ = DeviceFailure::bridgeBusy;
      error = "another engine is already sending to OBS on channel '" + cfg_.channel + "'";
    }
    return false;
  };
  if (!writer_.isOpen()) {
    if (!openWriter(cfg_.sampleRate)) return false;
    if (armState_ != kArmUnknown) writer_.setArm(armState_, armToken_);
  }
  // 有活著的讀取者（OBS）要求其他取樣率：重開（新的 epoch，讀取者會重新同步）
  const std::uint32_t want = writer_.wantedRate(monotonicNs());
  if (want && want != writer_.sampleRate() && want >= 8000 && want <= 192000) {
    writer_.close(false);
    if (!openWriter(want)) return false;
    if (armState_ != kArmUnknown) writer_.setArm(armState_, armToken_);
  }
  rate_ = writer_.sampleRate();
  return true;
}

#ifdef _WIN32
bool BridgeBackend::selectExclusive(std::unique_ptr<ExclusiveRoute> route) {
  if (opened_ || writer_.isOpen() || exclusive_ || !route) return false;
  cfg_.channels=2;
  cfg_.blockFrames=SingAlong::kFrames;
  exclusive_=std::move(route);
  return true;
}
#endif

bool BridgeBackend::open(const StreamRequest& capture, const StreamRequest& playback, StreamCallbacks* cb,
                         StreamInfo& ci, StreamInfo& pi, std::string& error) {
  failureReason_ = DeviceFailure::unknown;
  if (playback.deviceId != outputId()) {
    error = "output must be " + outputId() + " when the engine runs with --output obs-bridge";
    return false;
  }
  if (!ensureWriter(error)) return false;
  StreamRequest innerPb;
  innerPb.deviceId = innerPlaybackId_;
  StreamInfo dummy;
  cb_ = cb;
#ifdef _WIN32
  if (exclusive_) {
    if (rate_!=SingAlong::kRate) {
      failureReason_ = DeviceFailure::exclusiveUnavailable;
      error="獨佔監聽需要 OBS 使用 48 kHz。";
      return false;
    }
    if (!exclusive_->prepare(capture.deviceId,error)) {
      failureReason_ = DeviceFailure::exclusiveUnavailable;
      return false;
    }
    ci=StreamInfo{};
    ci.open=true;
    ci.deviceName=capture.deviceId;
    ci.sampleRate=rate_;
    ci.channels=1;
    ci.periodFrames=cfg_.blockFrames;
    ci.periods=1;
    ci.backend="wasapi-exclusive";
  } else
#endif
  if (!inner_->open(capture, innerPb, proxy_.get(), ci, dummy, error)) {
    failureReason_ = inner_->failureReason();
    cb_ = nullptr;
    return false;
  }
  pi = StreamInfo{};
  pi.open = true;
#ifdef _WIN32
  pi.captureDriven = exclusive_!=nullptr;
#endif
  pi.deviceName = "OBS vocal bridge (" + cfg_.channel + ")";
  pi.sampleRate = rate_;
  pi.channels = cfg_.channels;
  pi.periodFrames = cfg_.blockFrames;
  pi.periods = 1;
  pi.backend = "obs-bridge";
  pi.bufferFrames = cfg_.blockFrames;
  buf_.assign(static_cast<std::size_t>(cfg_.blockFrames) * cfg_.channels, 0.0f);
  opened_ = true;
  return true;
}

bool BridgeBackend::start(std::string& error) {
  failureReason_ = DeviceFailure::unknown;
  if (!opened_) {
    error = "not open";
    return false;
  }
  stop();
#ifdef _WIN32
  if (exclusive_) {
    if (!exclusive_->start(error, failureReason_)) return false;
  } else
#endif
  if (!inner_->start(error)) {
    failureReason_ = inner_->failureReason();
    return false;
  }
  writer_.addDiscontinuity();
  run_.store(true);
  thread_ = std::thread([this] { threadMain(); });
  return true;
}

void BridgeBackend::stop() {
#ifdef _WIN32
  if (exclusive_) exclusive_->stop();
#endif
  run_.store(false);
  if (thread_.joinable()) thread_.join();
  inner_->stop();
}

void BridgeBackend::close() {
  stop();
  inner_->close();
  opened_ = false;
  cb_ = nullptr;
}

void BridgeBackend::threadMain() {
#ifdef _WIN32
  // Windows：1 ms 計時器解析度＋MMCSS「Pro Audio」（失敗也繼續，只是抖動較大）
  timeBeginPeriod(1);
  DWORD taskIndex = 0;
  HANDLE mmcss = AvSetMmThreadCharacteristicsW(L"Pro Audio", &taskIndex);
#endif
  const std::uint32_t block = cfg_.blockFrames;
  const double rate = static_cast<double>(rate_);
  std::uint64_t t0 = monotonicNs();
  std::uint64_t written = 0;
  while (run_.load(std::memory_order_acquire)) {
#ifdef _WIN32
    if (exclusive_) {
      if (exclusive_->writeOne(writer_)) blocks_.fetch_add(1, std::memory_order_relaxed);
      else std::this_thread::sleep_for(std::chrono::milliseconds(1));
      continue;
    }
#endif
    const std::uint64_t now = monotonicNs();
    std::uint64_t target = static_cast<std::uint64_t>(static_cast<double>(now - t0) * rate / 1e9);
    if (target > written + static_cast<std::uint64_t>(rate * 0.2)) {
      // 執行緒被耽擱超過 200 ms：不補（補了只會一次塞一大段舊聲音），時間軸重新對齊
      t0 = now - static_cast<std::uint64_t>(written * 1e9 / rate);
      target = written;
      writer_.addDiscontinuity();
      late_.fetch_add(1);
    }
    while (written + block <= target) {
      cb_->onPlayback(buf_.data(), block, cfg_.channels);
      // 這個區塊在「應該被算出來的時間」（區塊結束＝目標位置到達的時刻）減掉引擎的處理延遲，
      // 就是區塊第一個 frame 的擷取時間
      const std::int64_t cap =
          static_cast<std::int64_t>(t0 + static_cast<std::uint64_t>((written + block) * 1e9 / rate)) -
          latencyNs_.load(std::memory_order_relaxed);
      writer_.write(buf_.data(), block, static_cast<std::uint64_t>(std::max<std::int64_t>(1, cap)));
      written += block;
      blocks_.fetch_add(1, std::memory_order_relaxed);
    }
    const std::uint64_t next = t0 + static_cast<std::uint64_t>((written + block) * 1e9 / rate);
    const std::uint64_t n2 = monotonicNs();
    if (next > n2) std::this_thread::sleep_for(std::chrono::nanoseconds(next - n2));
    const std::uint64_t woke = monotonicNs();
    if (woke > next) {
      const std::uint64_t lateUs = (woke - next) / 1000;
      if (lateUs > maxLateUs_.load(std::memory_order_relaxed)) maxLateUs_.store(lateUs, std::memory_order_relaxed);
      if (lateUs > 2000) late_.fetch_add(1, std::memory_order_relaxed);
    }
  }
#ifdef _WIN32
  if (mmcss) AvRevertMmThreadCharacteristics(mmcss);
  timeEndPeriod(1);
#endif
}

void BridgeBackend::updateFromSession(EngineSession& session, bool muteKnown) {
  if (!writer_.isOpen()) return;
  const std::uint64_t now = monotonicNs();
  VocalEngine& e = session.engine();
  const std::uint32_t flags = e.gateFlags();
  const bool running = session.state() == RunState::running && session.audioActive();
  std::uint64_t bits = 0;
  if (running) bits |= kStRunning;
  if (running && !(flags & (kGateFault | kGateStopping | kGateControlLost | kGateSafety))) bits |= kStDeliverable;
  if (flags & kGateUser) bits |= kStUserMuted;
  if (muteKnown) bits |= kStMuteKnown;
  if (session.state() == RunState::stopping) bits |= kStStopping;
  const std::uint32_t want = writer_.wantedRate(now);
  if (want && want != writer_.sampleRate()) bits |= kStRateMismatch;
  writer_.setStatus(bits);
  if (running && e.configured()) {
    const auto& ci = session.captureInfo();
    // 擷取到引擎輸出：環形緩衝＋重採樣＋處理鏈（引擎估計，已扣半個輸入週期）＋平均半個輸入週期的擷取等待。
    // 以模擬裝置的 timecode 校正過（tools/bridge_probe --calibrate）；實體裝置本身的緩衝不在內（見 notes）。
    // 平滑（時間常數約 1 秒）：估計值隨水位跳動，直接用會讓外掛端頻繁插補樣本
    const double capPeriodMs = ci.sampleRate ? 1000.0 * ci.periodFrames / ci.sampleRate : 10.0;
    // 修音的固定延遲不算進時間戳：直播中開關時，外掛才不會為了追上 35 ms 而連續插補十幾秒。
    // 代價是開啟修音時人聲固定晚 35 ms（介面有說明，伴奏來源的同步偏移要加上同樣的值）。
    const double tuneMs = 1000.0 * e.tuner().latencyFrames() / e.outputFormat().sampleRate;
    const double ms = e.processingLatencyMs() - tuneMs + 0.5 * capPeriodMs;
    latencyEmaMs_ = latencyEmaMs_ <= 0.0 ? ms : latencyEmaMs_ + 0.01 * (ms - latencyEmaMs_);
    latencyNs_.store(static_cast<std::int64_t>(latencyEmaMs_ * 1e6), std::memory_order_relaxed);
    writer_.setLatencyNs(static_cast<std::int64_t>(latencyEmaMs_ * 1e6));
  }
  const auto& h = e.health();
  writer_.setEngineXruns(h.underrunEvents.load(std::memory_order_relaxed) + h.overflowEvents.load(std::memory_order_relaxed));
  writer_.heartbeat(now);
}

std::uint64_t BridgeBackend::arm(std::uint64_t token) {
  armState_ = kArmArmed;
  armToken_ = token ? token : randomNonZero64();
  writer_.setArm(armState_, armToken_);
  return armToken_;
}

void BridgeBackend::disarm() {
  armState_ = kArmDisarmed;
  writer_.setArm(armState_, armToken_);
}

void BridgeBackend::shutdown(bool clean) {
  stop();
  writer_.close(clean);
}

void BridgeBackend::fillStatus(Json& j) const {
  Json b = Json::makeObject();
  b.set("channel", cfg_.channel);
  b.set("writerOpen", writer_.isOpen());
  b.set("sampleRate", static_cast<double>(rate_));
  b.set("armed", armState_ == kArmArmed);
  b.set("armState", armState_ == kArmArmed ? "armed" : armState_ == kArmDisarmed ? "disarmed" : "unknown");
  b.set("latencyMs", latencyNs_.load() / 1e6);
  b.set("blocksWritten", blocks_.load());
  b.set("lateWakeups", late_.load());
  b.set("maxWakeLateMs", maxLateUs_.load() / 1000.0);
  const std::uint64_t st = writer_.status();
  b.set("deliverable", (st & kStDeliverable) != 0);
  b.set("rateMismatch", (st & kStRateMismatch) != 0);
  Json readers = Json::makeArray();
  static const char* const kStates[] = {"idle", "waiting_stable", "waiting_quiet", "processed", "locked_out", "no_backup"};
  static const char* const kPaths[] = {"raw", "processed", "to_raw", "to_processed"};
  static const char* const kReasons[] = {"none",       "engine_gone", "not_deliverable", "underrun", "writer_changed",
                                         "stopping",   "lockout",     "rate_mismatch",   "disarmed"};
  for (const auto& r : writer_.readers(monotonicNs())) {
    Json o = Json::makeObject();
    o.set("pid", r.pid);
    // Per-reader identity, preserved exactly across the JS status channel.
    o.set("sourceInstance", std::to_string(r.owner));
    o.set("state", r.state < 6 ? kStates[r.state] : "unknown");
    o.set("path", r.path < 4 ? kPaths[r.path] : "unknown");
    o.set("lastReason", r.reason < 9 ? kReasons[r.reason] : "unknown");
    o.set("lockedOut", r.state == kRsLockedOut);
    o.set("failuresLast10Min", static_cast<double>(r.failuresRecent));
    o.set("stableNeededMs", static_cast<double>(r.stableNeededMs));
    o.set("failovers", r.failoversTotal);
    o.set("returns", r.returnsTotal);
    o.set("underruns", r.underruns);
    o.set("alignMs", r.alignMs);
    o.set("muteIntent", r.muteIntent != 0);
    o.set("sampleRate", static_cast<double>(r.wantRate));
    o.set("ageMs", r.ageMs);
    readers.push(std::move(o));
  }
  b.set("readers", std::move(readers));
  j.set("obsBridge", std::move(b));
}

}}  // namespace es::bridge
