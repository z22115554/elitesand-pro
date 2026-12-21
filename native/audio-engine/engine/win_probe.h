// SPDX-License-Identifier: MPL-2.0
// 直接問 WASAPI 一個端點的共享模式資訊（混音格式、裝置週期、IAudioClient3 引擎週期）。
// 只讀，不開串流。非 Windows 平台回傳 false。
#pragma once

#include <algorithm>
#include <cstdint>

namespace es { namespace engine {

struct WasapiProbe {
  std::uint32_t mixSampleRate = 0;
  std::uint32_t mixChannels = 0;
  std::uint32_t mixBits = 0;
  bool mixIsFloat = false;
  double defaultPeriodMs = 0.0;   // IAudioClient::GetDevicePeriod（共享模式預設週期）
  double minimumPeriodMs = 0.0;   // 獨占模式最小週期
  bool haveEnginePeriod = false;  // IAudioClient3::GetSharedModeEnginePeriod
  std::uint32_t enginePeriodDefault = 0, enginePeriodFundamental = 0, enginePeriodMin = 0, enginePeriodMax = 0;
  double streamLatencyMs = 0.0;   // 以共享模式初始化後的 GetStreamLatency（能取得才有）
};

// miniaudio rounds down to a whole step. If that is below the request it
// skips IAudioClient3, so choose a legal request before opening each endpoint.
// Limit monitor wakeups to ~3000/s (16 frames at 48 kHz, 32 at 96 kHz)
// when supported. The regular path requests at most ~1000 wakeups/s.
// GetDevicePeriod's exclusive minimum says nothing about shared mode.
inline std::uint32_t monitorSharedPeriod(const WasapiProbe& p, bool allowSubMs = false) noexcept {
  constexpr std::uint32_t fallback = 128;
  const std::uint64_t step = p.enginePeriodFundamental;
  if (!p.haveEnginePeriod || !p.mixSampleRate || !p.enginePeriodMin || !step) return fallback;
  const auto align = [step](std::uint64_t n) { return (n + step - 1) / step * step; };
  const auto first = align(p.enginePeriodMin);
  if (first > p.enginePeriodMax) return fallback;
  const std::uint64_t frequency = allowSubMs ? 3000 : 1000;
  const auto preferred = std::max(first, align((p.mixSampleRate + frequency - 1) / frequency));
  return static_cast<std::uint32_t>(preferred <= p.enginePeriodMax ? preferred : first);
}

#ifdef _WIN32
bool probeWasapiEndpoint(const wchar_t* endpointId, WasapiProbe& out, bool queryStreamLatency = true);
#endif

}}  // namespace es::engine
