// SPDX-License-Identifier: MPL-2.0
#include "win_probe.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <audioclient.h>
#include <mmdeviceapi.h>
#include <mmreg.h>

namespace es { namespace engine {

namespace {
template <typename T>
void release(T*& p) {
  if (p) {
    p->Release();
    p = nullptr;
  }
}
}  // namespace

bool probeWasapiEndpoint(const wchar_t* endpointId, WasapiProbe& out, bool queryStreamLatency) {
  const HRESULT init = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  const bool uninit = SUCCEEDED(init);
  IMMDeviceEnumerator* en = nullptr;
  IMMDevice* dev = nullptr;
  IAudioClient* client = nullptr;
  WAVEFORMATEX* mix = nullptr;
  bool ok = false;
  do {
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator),
                                reinterpret_cast<void**>(&en))))
      break;
    if (FAILED(en->GetDevice(endpointId, &dev))) break;
    if (FAILED(dev->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(&client)))) break;
    if (SUCCEEDED(client->GetMixFormat(&mix)) && mix) {
      out.mixSampleRate = mix->nSamplesPerSec;
      out.mixChannels = mix->nChannels;
      out.mixBits = mix->wBitsPerSample;
      out.mixIsFloat = mix->wFormatTag == WAVE_FORMAT_IEEE_FLOAT;
      if (mix->wFormatTag == WAVE_FORMAT_EXTENSIBLE && mix->cbSize >= 22) {
        const auto* ext = reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(mix);
        // KSDATAFORMAT_SUBTYPE_* 的第一欄就是 WAVE_FORMAT 代碼（避免連結 ksuser）
        out.mixIsFloat = ext->SubFormat.Data1 == WAVE_FORMAT_IEEE_FLOAT;
      }
    }
    REFERENCE_TIME def = 0, mn = 0;
    if (SUCCEEDED(client->GetDevicePeriod(&def, &mn))) {
      out.defaultPeriodMs = static_cast<double>(def) / 10000.0;
      out.minimumPeriodMs = static_cast<double>(mn) / 10000.0;
    }
#if defined(__IAudioClient3_INTERFACE_DEFINED__)
    IAudioClient3* c3 = nullptr;
    if (mix && SUCCEEDED(dev->Activate(__uuidof(IAudioClient3), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(&c3)))) {
      UINT32 d = 0, f = 0, lo = 0, hi = 0;
      if (SUCCEEDED(c3->GetSharedModeEnginePeriod(mix, &d, &f, &lo, &hi))) {
        out.haveEnginePeriod = true;
        out.enginePeriodDefault = d;
        out.enginePeriodFundamental = f;
        out.enginePeriodMin = lo;
        out.enginePeriodMax = hi;
      }
      c3->Release();
    }
#endif
    // 以共享模式初始化（不啟動）只為了讀 GetStreamLatency
    if (queryStreamLatency && mix && SUCCEEDED(client->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 0, 0, mix, nullptr))) {
      REFERENCE_TIME lat = 0;
      if (SUCCEEDED(client->GetStreamLatency(&lat))) out.streamLatencyMs = static_cast<double>(lat) / 10000.0;
    }
    ok = true;
  } while (false);
  if (mix) CoTaskMemFree(mix);
  release(client);
  release(dev);
  release(en);
  if (uninit) CoUninitialize();
  return ok;
}

}}  // namespace es::engine
#endif
