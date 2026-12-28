// SPDX-License-Identifier: MPL-2.0
// miniaudio 裝置後端。Windows 只啟用 WASAPI（共享模式；exclusive 只給測試工具的選做對照）。
// 取樣率與聲道數一律用裝置原生值（sampleRate = 0、channels = 0），並關閉 WASAPI 的自動轉換，
// 讓所有重採樣都由引擎自己做（可控、可量測，且能同時做漂移補償）。
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

#include "../third_party/miniaudio/miniaudio.h"
#include "device.h"
#include "win_probe.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#endif

namespace es { namespace engine {

namespace {

const char* formatName(ma_format f) {
  switch (f) {
    case ma_format_u8: return "u8";
    case ma_format_s16: return "s16";
    case ma_format_s24: return "s24";
    case ma_format_s32: return "s32";
    case ma_format_f32: return "f32";
    default: return "any";
  }
}

#ifdef _WIN32
std::string wideToUtf8(const wchar_t* w) {
  const int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, nullptr, 0, nullptr, nullptr);
  if (n <= 1) return {};
  std::string s(static_cast<std::size_t>(n - 1), '\0');
  WideCharToMultiByte(CP_UTF8, 0, w, -1, &s[0], n, nullptr, nullptr);
  return s;
}
#endif

std::string idToString(ma_backend backend, const ma_device_id& id) {
#ifdef _WIN32
  if (backend == ma_backend_wasapi) {
    wchar_t tmp[65];
    std::memcpy(tmp, id.wasapi, sizeof(id.wasapi));
    tmp[64] = 0;
    return "wasapi:" + wideToUtf8(tmp);
  }
#endif
  if (backend == ma_backend_null) return "null:" + std::to_string(id.nullbackend);
  // 其他後端：對整個 union 做 FNV-1a（miniaudio 列舉前會清零結構）
  const auto* p = reinterpret_cast<const unsigned char*>(&id);
  std::uint64_t h = 1469598103934665603ull;
  for (std::size_t i = 0; i < sizeof(id); ++i) {
    h ^= p[i];
    h *= 1099511628211ull;
  }
  char buf[32];
  std::snprintf(buf, sizeof buf, "ma:%016llx", static_cast<unsigned long long>(h));
  return buf;
}

class MiniaudioBackend final : public DeviceBackend {
 public:
  explicit MiniaudioBackend(bool nullOnly) : nullOnly_(nullOnly) {}
  ~MiniaudioBackend() override {
    close();
    if (contextOk_) ma_context_uninit(&ctx_);
  }

  bool init(std::string& error) {
    ma_context_config cfg = ma_context_config_init();
    ma_backend backends[1];
    ma_uint32 count = 0;
    if (nullOnly_) {
      backends[0] = ma_backend_null;
      count = 1;
    } else {
#ifdef _WIN32
      backends[0] = ma_backend_wasapi;
      count = 1;
#endif
    }
    if (ma_context_init(count ? backends : nullptr, count, &cfg, &ctx_) != MA_SUCCESS) {
      error = "miniaudio context init failed";
      return false;
    }
    contextOk_ = true;
    return true;
  }

  std::string name() const override {
    return std::string("miniaudio/") + ma_get_backend_name(ctx_.backend);
  }

  bool listDevices(std::vector<DeviceInfo>& out, std::string& error) override {
    out.clear();
    ma_device_info* pb = nullptr;
    ma_device_info* cap = nullptr;
    ma_uint32 nPb = 0, nCap = 0;
    if (ma_context_get_devices(&ctx_, &pb, &nPb, &cap, &nCap) != MA_SUCCESS) {
      error = "device enumeration failed";
      return false;
    }
    // 先複製（後面的 get_device_info 可能改動 context 內的陣列）
    std::vector<ma_device_info> caps(cap, cap + nCap), pbs(pb, pb + nPb);
    auto add = [&](const ma_device_info& base, bool isCapture) {
      DeviceInfo d;
      d.capture = isCapture;
      d.id = idToString(ctx_.backend, base.id);
      d.name = base.name;
      d.isDefault = base.isDefault != 0;
      ma_device_info full;
      if (ma_context_get_device_info(&ctx_, isCapture ? ma_device_type_capture : ma_device_type_playback, &base.id,
                                     &full) == MA_SUCCESS) {
        for (ma_uint32 i = 0; i < full.nativeDataFormatCount && i < 64; ++i) {
          const auto& f = full.nativeDataFormats[i];
          const bool excl = (f.flags & MA_DATA_FORMAT_FLAG_EXCLUSIVE_MODE) != 0;
          d.formats.push_back({formatName(f.format), f.channels, f.sampleRate, excl});
          if (!excl && d.sharedSampleRate == 0) {
            d.sharedSampleRate = f.sampleRate;
            d.sharedChannels = f.channels;
          }
        }
      }
#ifdef _WIN32
      if (ctx_.backend == ma_backend_wasapi) {
        WasapiProbe probe;
        if (probeWasapiEndpoint(base.id.wasapi, probe)) {
          d.defaultPeriodMs = probe.defaultPeriodMs;
          d.minimumPeriodMs = probe.minimumPeriodMs;
          if (probe.haveEnginePeriod) {
            d.enginePeriodDefault = probe.enginePeriodDefault;
            d.enginePeriodMin = probe.enginePeriodMin;
            d.enginePeriodMax = probe.enginePeriodMax;
            d.enginePeriodFundamental = probe.enginePeriodFundamental;
          }
          d.streamLatencyMs = probe.streamLatencyMs;
          d.mixBits = probe.mixBits;
          d.mixIsFloat = probe.mixIsFloat;
          if (probe.mixSampleRate) {
            d.sharedSampleRate = probe.mixSampleRate;
            d.sharedChannels = probe.mixChannels;
          }
        }
      }
#endif
      out.push_back(std::move(d));
    };
    for (const auto& c : caps) add(c, true);
    for (const auto& p : pbs) add(p, false);
    return true;
  }

  bool open(const StreamRequest& capture, const StreamRequest& playback, StreamCallbacks* cb, StreamInfo& ci,
            StreamInfo& pi, std::string& error) override {
    close();
    failureReason_ = DeviceFailure::unknown;
    cb_ = cb;
    ma_device_id capId{}, pbId{};
    const bool captureOnly = playback.deviceId.empty();
    const bool playbackOnly = capture.deviceId.empty();
    if ((playbackOnly && captureOnly) || (!playbackOnly && !findId(capture.deviceId, !capture.loopback, capId)) ||
        (!captureOnly && !findId(playback.deviceId, false, pbId))) {
      error = "device not found (ids must come from the latest list_devices; no fallback to default)";
      return false;
    }
    if (capture.loopback && ctx_.backend != ma_backend_wasapi) {
      error = "loopback capture is only available with WASAPI";
      return false;
    }
    ci = StreamInfo{};
    if (!playbackOnly) {
      if (!initDevice(capDev_, capture.loopback ? ma_device_type_loopback : ma_device_type_capture, capId, capture, error)) {
        failureReason_ = capture.loopback ? DeviceFailure::outputOpen : DeviceFailure::inputOpen;
        return false;
      }
      capOk_ = true;
      ci = infoOf(capDev_, true, capture);
    }
    if (captureOnly) {
      pi = StreamInfo{};
      return true;
    }
    if (!initDevice(pbDev_, ma_device_type_playback, pbId, playback, error)) {
      failureReason_ = DeviceFailure::outputOpen;
      close();
      return false;
    }
    pbOk_ = true;
    pi = infoOf(pbDev_, false, playback);
    return true;
  }

  bool start(std::string& error) override {
    failureReason_ = DeviceFailure::unknown;
    if (!capOk_ && !pbOk_) {
      error = "not open";
      return false;
    }
    stopping_.store(false);
    if (capOk_ && ma_device_start(&capDev_) != MA_SUCCESS) {
      failureReason_ = capDev_.type == ma_device_type_loopback ? DeviceFailure::outputOpen : DeviceFailure::inputOpen;
      error = "capture device start failed (in use exclusively by another app, or unplugged?)";
      return false;
    }
    if (pbOk_ && ma_device_start(&pbDev_) != MA_SUCCESS) {
      failureReason_ = DeviceFailure::outputOpen;
      stopping_.store(true);
      if (capOk_) ma_device_stop(&capDev_);
      error = "playback device start failed";
      return false;
    }
    return true;
  }

  void stop() override {
    stopping_.store(true);
    if (pbOk_) ma_device_stop(&pbDev_);
    if (capOk_) ma_device_stop(&capDev_);
  }

  void close() override {
    stop();
    if (pbOk_) ma_device_uninit(&pbDev_);
    if (capOk_) ma_device_uninit(&capDev_);
    pbOk_ = capOk_ = false;
  }

 private:
  bool findId(const std::string& want, bool isCapture, ma_device_id& out) {
    ma_device_info* pb = nullptr;
    ma_device_info* cap = nullptr;
    ma_uint32 nPb = 0, nCap = 0;
    if (ma_context_get_devices(&ctx_, &pb, &nPb, &cap, &nCap) != MA_SUCCESS) {
      failureReason_ = DeviceFailure::scan;
      return false;
    }
    const ma_device_info* list = isCapture ? cap : pb;
    const ma_uint32 n = isCapture ? nCap : nPb;
    for (ma_uint32 i = 0; i < n; ++i) {
      if (idToString(ctx_.backend, list[i].id) == want) {
        out = list[i].id;
        return true;
      }
    }
    failureReason_ = isCapture ? DeviceFailure::inputOpen : DeviceFailure::outputOpen;
    return false;
  }

  StreamInfo infoOf(ma_device& d, bool isCapture, const StreamRequest& req) {
    StreamInfo i;
    i.open = true;
    i.deviceName = isCapture ? d.capture.name : d.playback.name;
    i.sampleRate = d.sampleRate;
    i.channels = isCapture ? d.capture.channels : d.playback.channels;
    i.periodFrames = isCapture ? d.capture.internalPeriodSizeInFrames : d.playback.internalPeriodSizeInFrames;
    i.periods = isCapture ? d.capture.internalPeriods : d.playback.internalPeriods;
    i.backend = name();
    i.lowLatencyRequested = req.lowLatency;
#ifdef _WIN32
    if (ctx_.backend == ma_backend_wasapi) {
      i.bufferFrames = isCapture ? d.wasapi.actualBufferSizeInFramesCapture : d.wasapi.actualBufferSizeInFramesPlayback;
    }
#endif
    if (!i.bufferFrames) i.bufferFrames = i.periodFrames * std::max<ma_uint32>(1, i.periods);
    // 一般共享模式的週期是 10 ms；拿到明顯更小的週期才算「低延遲生效」
    i.lowLatencyActive = req.lowLatency && i.sampleRate && i.periodFrames * 1000u < i.sampleRate * 9u;
    return i;
  }

  static void dataCb(ma_device* d, void* out, const void* in, ma_uint32 frames) {
    auto* self = static_cast<MiniaudioBackend*>(d->pUserData);
    if (!self->cb_) return;
    if (d->type == ma_device_type_capture || d->type == ma_device_type_loopback) {
      self->cb_->onCapture(static_cast<const float*>(in), frames, d->capture.channels);
    } else {
      self->cb_->onPlayback(static_cast<float*>(out), frames, d->playback.channels);
    }
  }

  static void notifyCb(const ma_device_notification* n) {
    auto* self = static_cast<MiniaudioBackend*>(n->pDevice->pUserData);
    if (!self->cb_) return;
    const bool isCap = n->pDevice->type == ma_device_type_capture || n->pDevice->type == ma_device_type_loopback;
    switch (n->type) {
      case ma_device_notification_type_stopped:
        if (!self->stopping_.load()) self->cb_->onDeviceEvent(isCap ? DeviceEvent::captureLost : DeviceEvent::playbackLost);
        break;
      case ma_device_notification_type_rerouted:
        self->cb_->onDeviceEvent(DeviceEvent::rerouted);
        break;
      case ma_device_notification_type_interruption_began:
        self->cb_->onDeviceEvent(DeviceEvent::interrupted);
        break;
      default:
        break;
    }
  }

  bool initDevice(ma_device& dev, ma_device_type type, const ma_device_id& id, const StreamRequest& req,
                  std::string& error) {
    ma_device_config dc = ma_device_config_init(type);
    dc.sampleRate = 0;  // 原生取樣率
    dc.periodSizeInFrames = req.periodFrames;
    const bool autoPeriod = req.lowLatency && !req.periodFrames && !req.exclusive && !req.loopback;
    WasapiProbe probe;
    if (req.lowLatency && !req.periodFrames) {
#ifdef _WIN32
      if (autoPeriod && ctx_.backend == ma_backend_wasapi) probeWasapiEndpoint(id.wasapi, probe, false);
#endif
      dc.periodSizeInFrames = monitorSharedPeriod(probe, req.allowSubMs);
    }
    dc.performanceProfile = ma_performance_profile_low_latency;
    dc.noPreSilencedOutputBuffer = MA_FALSE;
    dc.noClip = MA_TRUE;
    dc.noDisableDenormals = MA_FALSE;
    dc.noFixedSizedCallback = MA_TRUE;  // 不要多一層中介緩衝
    dc.dataCallback = &MiniaudioBackend::dataCb;
    dc.notificationCallback = &MiniaudioBackend::notifyCb;
    dc.pUserData = this;
    dc.wasapi.usage = ma_wasapi_usage_pro_audio;  // MMCSS「Pro Audio」
    dc.wasapi.noAutoConvertSRC = MA_TRUE;
    dc.wasapi.noDefaultQualitySRC = MA_TRUE;
    dc.wasapi.noAutoStreamRouting = MA_TRUE;  // 指定端點：不跟著系統預設裝置跑
    if (type == ma_device_type_capture || type == ma_device_type_loopback) {
      dc.capture.pDeviceID = const_cast<ma_device_id*>(&id);
      dc.capture.format = ma_format_f32;
      dc.capture.channels = 0;
      dc.capture.shareMode = req.exclusive ? ma_share_mode_exclusive : ma_share_mode_shared;
    } else {
      dc.playback.pDeviceID = const_cast<ma_device_id*>(&id);
      dc.playback.format = ma_format_f32;
      dc.playback.channels = 0;
      dc.playback.shareMode = req.exclusive ? ma_share_mode_exclusive : ma_share_mode_shared;
    }
    ma_result r = ma_device_init(&ctx_, &dc, &dev);
    if (r != MA_SUCCESS && autoPeriod && req.allowSubMs && dc.periodSizeInFrames < monitorSharedPeriod(probe)) {
      dc.periodSizeInFrames = monitorSharedPeriod(probe);
      r = ma_device_init(&ctx_, &dc, &dev);
    }
    if (r != MA_SUCCESS && autoPeriod && dc.periodSizeInFrames != 128) {
      // An endpoint can change format or reject a short period between probe
      // and open. Retry the previous shared configuration on the SAME device.
      dc.periodSizeInFrames = 128;
      r = ma_device_init(&ctx_, &dc, &dev);
    }
    if (r != MA_SUCCESS) {
      error = std::string(type == ma_device_type_capture ? "capture" : "playback") + " device init failed: " +
              ma_result_description(r);
      return false;
    }
    return true;
  }

  bool nullOnly_;
  ma_context ctx_{};
  bool contextOk_ = false;
  ma_device capDev_{}, pbDev_{};
  bool capOk_ = false, pbOk_ = false;
  StreamCallbacks* cb_ = nullptr;
  std::atomic<bool> stopping_{false};
};

}  // namespace

std::unique_ptr<DeviceBackend> createMiniaudioBackend(const std::string& name, std::string& error) {
  bool nullOnly = false;
  if (name == "miniaudio-null") nullOnly = true;
  else if (name != "miniaudio") {
    error = "unknown backend";
    return nullptr;
  }
  auto b = std::make_unique<MiniaudioBackend>(nullOnly);
  if (!b->init(error)) return nullptr;
  return b;
}

}}  // namespace es::engine
