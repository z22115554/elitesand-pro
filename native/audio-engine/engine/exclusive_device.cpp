// SPDX-License-Identifier: MPL-2.0
#include "exclusive_device.h"

#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <avrt.h>
#include <endpointvolume.h>
#include <ksmedia.h>
#include <wrl/client.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace es { namespace engine {
namespace {

using Microsoft::WRL::ComPtr;
constexpr UINT32 kRate = 48000;
constexpr UINT32 kFrames = 144;
constexpr UINT32 kLead = 80;
constexpr UINT32 kTarget = 116;
constexpr UINT32 kMaxPadding = 384;
constexpr UINT32 kFadeFrames = kRate / 25;  // 40 ms
using Stereo = std::array<float, 2 * kFrames>;

struct Event {
  HANDLE handle = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  ~Event() { if (handle) CloseHandle(handle); }
};

struct Priority {
  DWORD index = 0;
  HANDLE handle = AvSetMmThreadCharacteristicsW(L"Pro Audio", &index);
  ~Priority() { if (handle) AvRevertMmThreadCharacteristics(handle); }
};

struct Running {
  IAudioClient* capture = nullptr;
  IAudioClient* render = nullptr;
  ~Running() {
    if (render) render->Stop();
    if (capture) capture->Stop();
  }
};

double nowMs() noexcept {
  static const double scale = [] {
    LARGE_INTEGER freq;
    QueryPerformanceFrequency(&freq);
    return 1000.0 / freq.QuadPart;
  }();
  LARGE_INTEGER t;
  QueryPerformanceCounter(&t);
  return t.QuadPart * scale;
}

bool fail(std::string& error, const char* message, HRESULT hr = S_OK) {
  error = message;
  if (FAILED(hr)) {
    char code[20]{};
    std::snprintf(code, sizeof code, " (0x%08lx)", static_cast<unsigned long>(hr));
    error += code;
  }
  return false;
}

// WASAPI IDs are opaque. Never match a friendly name or switch to a default.
bool resolve(IMMDeviceEnumerator* enumerator, const std::string& id, EDataFlow direction,
             ComPtr<IMMDevice>& device) {
  if (id.compare(0, 7, "wasapi:") != 0 || id.size() == 7 || id.find('\0') != std::string::npos) return false;
  wchar_t endpoint[1024]{};
  if (!MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, id.c_str() + 7, -1, endpoint, 1024)) return false;
  DWORD state = 0;
  ComPtr<IMMEndpoint> ep;
  EDataFlow flow{};
  return SUCCEEDED(enumerator->GetDevice(endpoint, &device)) &&
         SUCCEEDED(device->GetState(&state)) && state == DEVICE_STATE_ACTIVE &&
         SUCCEEDED(device.As(&ep)) && SUCCEEDED(ep->GetDataFlow(&flow)) && flow == direction;
}

bool micIdle(IMMDevice* mic) {
  ComPtr<IAudioSessionManager2> manager;
  ComPtr<IAudioSessionEnumerator> list;
  int count = 0;
  if (FAILED(mic->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr, &manager)) ||
      FAILED(manager->GetSessionEnumerator(&list)) || FAILED(list->GetCount(&count))) return false;
  for (int i = 0; i < count; ++i) {
    ComPtr<IAudioSessionControl> session;
    AudioSessionState state{};
    if (FAILED(list->GetSession(i, &session)) || FAILED(session->GetState(&state)) ||
        state == AudioSessionStateActive) return false;
  }
  return true;
}

// The only packet length correction happens while output is still silence.
// Once ready, preserve every frame. Stop on excessive drift instead of
// silently changing the latency, dropping samples or replaying stale audio.
struct Calibration {
  std::array<UINT32, 31> samples{};
  std::size_t count = 0;

  bool done() const { return count == samples.size(); }
  UINT32 add(UINT32 padding) {
    samples[count++] = padding;
    if (!done()) return kFrames;
    std::sort(samples.begin(), samples.end());
    constexpr int limit = kFrames / 2;
    const int correction = std::clamp(static_cast<int>(kTarget) -
        static_cast<int>(samples[count / 2]), -limit, limit);
    return static_cast<UINT32>(static_cast<int>(kFrames) + correction);
  }
};

bool stream(const std::string& inputId, const std::string& outputId,
            ExclusiveCallbacks& cb, std::string& error, DeviceFailure& reason) {
  auto unavailable = [&](DeviceFailure cause, const char* message, HRESULT hr = S_OK) {
    reason = cause;
    return fail(error, message, hr);
  };
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  const bool synthetic = cb.syntheticCheck();
  std::array<float, 1200> tone{};  // 11 cycles of 440 Hz
  if (synthetic) {
    for (std::size_t i = 0; i < tone.size(); ++i)
      tone[i] = 0.10f * static_cast<float>(std::sin((2.0 * 3.141592653589793 * 440 / kRate) * i));
  }
  std::size_t phase = 0;
  UINT64 submitted = 0, frequency = 0;
#endif
  ComPtr<IMMDeviceEnumerator> enumerator;
  HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&enumerator));
  if (FAILED(hr)) return unavailable(DeviceFailure::scan, "無法列舉音訊裝置。", hr);
  ComPtr<IMMDevice> mic, sink;
  if (!resolve(enumerator.Get(), inputId, eCapture, mic))
    return unavailable(DeviceFailure::inputOpen, "找不到指定的麥克風或耳機，請重新整理裝置。");
  if (!resolve(enumerator.Get(), outputId, eRender, sink))
    return unavailable(DeviceFailure::outputOpen, "找不到指定的麥克風或耳機，請重新整理裝置。");

  ComPtr<IAudioEndpointVolume> volume;
  DWORD controls = 0;
  constexpr DWORD required = ENDPOINT_HARDWARE_SUPPORT_VOLUME | ENDPOINT_HARDWARE_SUPPORT_MUTE;
  if (FAILED(sink->Activate(__uuidof(IAudioEndpointVolume), CLSCTX_ALL, nullptr, &volume)) ||
      FAILED(volume->QueryHardwareSupport(&controls)) || (controls & required) != required)
    return fail(error, "耳機不支援獨佔時的硬體音量與靜音控制，請改用一般監聽。");

  Event event; // Handle must outlive both clients.
  if (!event.handle) return fail(error, "無法建立收音事件。", HRESULT_FROM_WIN32(GetLastError()));
  ComPtr<IAudioClient> capture, render;
  if (FAILED(hr = mic->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, &capture)))
    return unavailable(DeviceFailure::inputOpen, "無法開啟指定的音訊裝置。", hr);
  if (FAILED(hr = sink->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, &render)))
    return unavailable(DeviceFailure::outputOpen, "無法開啟指定的音訊裝置。", hr);

  WAVEFORMATEXTENSIBLE pcm{};
  pcm.Format = {WAVE_FORMAT_EXTENSIBLE, 2, kRate, kRate * 4, 4, 16, 22};
  pcm.Samples.wValidBitsPerSample = 16;
  pcm.SubFormat = KSDATAFORMAT_SUBTYPE_PCM;
  pcm.dwChannelMask = KSAUDIO_SPEAKER_STEREO;
  if (!micIdle(mic.Get())) return unavailable(DeviceFailure::inputOpen, "麥克風正在使用中，請先停止其他程式或 OBS 收音。");
  if (cb.shouldStop()) return true;
  UINT32 packet = 0, capacity = 0;
  ComPtr<IAudioCaptureClient> input;
  if (FAILED(hr = capture->Initialize(AUDCLNT_SHAREMODE_EXCLUSIVE, AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
                                      30000, 30000, &pcm.Format, nullptr)) ||
      FAILED(hr = capture->SetEventHandle(event.handle)) ||
      FAILED(hr = capture->GetBufferSize(&packet)) || packet != kFrames ||
      FAILED(hr = capture->GetService(IID_PPV_ARGS(&input))))
    return unavailable(DeviceFailure::inputOpen, "麥克風無法以 48 kHz、3 ms 獨佔收音，請改用一般監聽。", hr);
  if (cb.shouldStop()) return true;
  ComPtr<IAudioRenderClient> output;
  if (FAILED(hr = render->Initialize(AUDCLNT_SHAREMODE_EXCLUSIVE, 0, 100000, 33333, &pcm.Format, nullptr)) ||
      FAILED(hr = render->GetBufferSize(&capacity)) || capacity < kFrames + kLead ||
      FAILED(hr = render->GetService(IID_PPV_ARGS(&output))))
    return unavailable(DeviceFailure::outputOpen, "無法獨佔耳機，請確認裝置支援 48 kHz 立體聲並允許獨佔。", hr);
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  ComPtr<IAudioClock> clock;
  if (synthetic && (FAILED(hr = render->GetService(IID_PPV_ARGS(&clock))) ||
                    FAILED(hr = clock->GetFrequency(&frequency)) || !frequency))
    return fail(error, "無法取得測試用播放時鐘。", hr);
#endif

  Stereo voice{}, headphones{};
  Calibration calibration;
  UINT32 faded = 0;
  double first = 0, last = nowMs();
  bool ready = false;
  Priority priority;
  Running running;
  if (cb.shouldStop()) return true;
  if (FAILED(hr = capture->Start())) return unavailable(DeviceFailure::inputOpen, "麥克風啟動失敗。", hr);
  running.capture = capture.Get();

  while (!cb.shouldStop()) {
    const DWORD wait = WaitForSingleObject(event.handle, 55);
    if (cb.shouldStop()) break;
    if (wait == WAIT_FAILED) return fail(error, "無法等候麥克風。", HRESULT_FROM_WIN32(GetLastError()));
    if (wait != WAIT_OBJECT_0) {
      if (nowMs() - last > (first ? 110.0 : 750.0)) return fail(error, "麥克風逾時，已停止獨佔監聽。");
      continue;
    }
    BYTE* src = nullptr;
    UINT32 frames = 0;
    DWORD flags = 0;
    hr = input->GetBuffer(&src, &frames, &flags, nullptr, nullptr);
    const double got = nowMs();
    if (hr == AUDCLNT_S_BUFFER_EMPTY) {
      if (got - last > (first ? 110.0 : 750.0)) return fail(error, "未收到麥克風資料，已停止獨佔監聽。");
      continue;
    }
    if (FAILED(hr)) return fail(error, "收音中斷，已停止獨佔監聽。", hr);
    last = got;
    if (!first) first = got;
    if (frames != kFrames || (running.render && (flags & AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY))) {
      input->ReleaseBuffer(frames);
      return fail(error, "收音不連續，已停止獨佔監聽。");
    }
    if (calibration.done()) {
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
      if (synthetic) {
        // Don't dereference src, even if the endpoint reports audio.
        for (UINT32 i = 0; i < kFrames; ++i) {
          voice[2*i] = voice[2*i+1] = tone[phase];
          if (++phase == tone.size()) phase = 0;
        }
      } else
#endif
      if (flags & AUDCLNT_BUFFERFLAGS_SILENT) {
        voice.fill(0.f);
      } else if (src) {
        const auto* samples = reinterpret_cast<const short*>(src);
        for (std::size_t i = 0; i < voice.size(); ++i) voice[i] = samples[i] / 32768.f;
      } else {
        input->ReleaseBuffer(frames);
        return fail(error, "麥克風回傳了無效資料。");
      }
    }
    if (FAILED(hr = input->ReleaseBuffer(frames))) return fail(error, "無法釋放收音緩衝區。", hr);
    if (got - first < 165.0) continue;
    if (cb.shouldStop()) break;

    UINT32 queued = 0;
    if (running.render) {
      if (FAILED(hr = render->GetCurrentPadding(&queued))) return fail(error, "耳機已中斷。", hr);
      if (!queued || queued > kMaxPadding)
        return fail(error, "耳機播放不穩定，已停止獨佔監聽。");
    }
    BYTE* dst = nullptr;
    if (!calibration.done()) {
      const UINT32 count = running.render ? calibration.add(queued) : kFrames + kLead;
      if (queued + count > capacity || FAILED(hr = output->GetBuffer(count, &dst)) ||
          FAILED(hr = output->ReleaseBuffer(count, AUDCLNT_BUFFERFLAGS_SILENT)))
        return fail(error, "耳機靜音校準失敗。", hr);
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
      submitted += count;
#endif
      if (!running.render) {
        if (FAILED(hr = render->Start())) return unavailable(DeviceFailure::outputOpen, "耳機啟動失敗。", hr);
        running.render = render.Get();
      }
      continue;
    }

    if (queued + kFrames > capacity) return fail(error, "耳機緩衝區不足，已停止獨佔監聽。");
    if (!ready) {
      cb.ready();
      ready = true;
    }
    if (cb.shouldStop()) break;
    headphones.fill(0.f);
    cb.process(voice.data(), headphones.data());
    if (cb.shouldStop()) break;
    if (FAILED(hr = output->GetBuffer(kFrames, &dst))) return fail(error, "耳機無法播放。", hr);
    auto* samples = reinterpret_cast<short*>(dst);
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
    float peak = 0.f;
#endif
    for (UINT32 i = 0; i < kFrames; ++i) {
      const float ramp = static_cast<float>(faded) / kFadeFrames;
      if (faded < kFadeFrames) ++faded;
      for (UINT32 c = 0; c < 2; ++c) {
        const auto index = 2*i + c;
        const float x = headphones[index];
        const float safe = std::isfinite(x) ? std::clamp(x, -.25f, .25f) * ramp : 0.f;
        samples[index] = static_cast<short>(std::lrint(32768.f * safe));
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
        if (synthetic) peak = std::max(peak, std::abs(safe));
#endif
      }
    }
    DWORD outputFlags = 0;
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
    if (synthetic) {
      std::memset(dst, 0, kFrames * pcm.Format.nBlockAlign);
      outputFlags = AUDCLNT_BUFFERFLAGS_SILENT;
    }
#endif
    if (FAILED(hr = output->ReleaseBuffer(kFrames, outputFlags))) return fail(error, "耳機播放中斷。", hr);
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
    if (synthetic) {
      UINT64 played = 0, qpc = 0;
      if ((hr = clock->GetPosition(&played, &qpc)) != S_OK || !qpc)
        return fail(error, "測試用播放時鐘無效。", hr);
      cb.onSyntheticBlock(submitted * 1000.0 / kRate - played * 1000.0 / frequency + qpc * .0001 - got, peak);
      submitted += kFrames;
    }
#endif
  }
  return true;
}

}  // namespace

bool runExclusiveDevice(const std::string& inputId, const std::string& outputId,
                        ExclusiveCallbacks& cb, std::string& error, DeviceFailure& reason) {
  error.clear();
  reason = DeviceFailure::exclusiveUnavailable;
  if (cb.shouldStop()) return true;
  const HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  if (FAILED(hr)) return fail(error, "無法初始化獨佔監聽。", hr);
  struct Cleanup { ~Cleanup() { CoUninitialize(); } } cleanup;
  const bool ok = stream(inputId, outputId, cb, error, reason);
  if (cb.shouldStop()) {
    error.clear();
    reason = DeviceFailure::exclusiveUnavailable;
    return true;
  }
  return ok;
}

}}  // namespace es::engine

#else

namespace es { namespace engine {

bool runExclusiveDevice(const std::string&, const std::string&, ExclusiveCallbacks&, std::string& error, DeviceFailure& reason) {
  reason = DeviceFailure::exclusiveUnavailable;
  error = "獨佔監聽目前僅支援 Windows。";
  return false;
}

}}  // namespace es::engine

#endif
