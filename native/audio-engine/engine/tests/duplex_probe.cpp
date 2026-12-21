// SPDX-License-Identifier: MPL-2.0
// 手動測試，不註冊為 CTest。兩端用實際裝置的時鐘，但不讀取任何麥克風樣本。
// 聲嶼只處理合成訊號，送到裝置的緩衝永遠是零。實體往返仍需外接迴路驗證。
#include "engine.h"
#include <portaudio.h>

#include <algorithm>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <memory>
#include <vector>

namespace {
using namespace es::engine;
using Clock = std::chrono::steady_clock;
struct Tick {
  double startMs;
  float processUs;
  unsigned flags;
};

struct Probe {
  VocalEngine engine;
  std::vector<Tick> ticks;
  std::vector<float> signal, result;
  std::size_t count = 0;
  unsigned block = 0, rate = 0;
  std::size_t frameBytes = 0;
  unsigned invalid = 0;
  unsigned pending = 0, fragments = 0, pendingFlags = 0;
  float pendingUs = 0;
  double periodStart = 0;
  unsigned long unexpectedFrames = 0;
  bool failed = false;
  Clock::time_point start;

  bool prepare(unsigned hz, unsigned frames, unsigned seconds) {
    rate = hz;
    block = frames;
    ticks.resize((seconds + 2) * hz / frames + 1);
    signal.resize(frames * 2);
    result.resize(frames * 2);
    engine.settings().role = EngineRole::monitor;
    const StreamFormat format{static_cast<double>(hz), 2, static_cast<int>(frames)};
    if (!engine.configureDuplexMonitor(format, format)) return false;
    engine.setMonitorMix(0.25f, 0, 0);
    engine.setGateFlag(kGateSafety, false);
    return true;
  }

  static int run(const void* in, void* out, unsigned long frames, const PaStreamCallbackTimeInfo*,
                 PaStreamCallbackFlags flags, void* ctx) noexcept {
    auto& p = *static_cast<Probe*>(ctx);
    const auto t = Clock::now();
    if (out) std::memset(out, 0, frames * p.frameBytes);
    if (!in || !out || !frames || frames > p.block - p.pending || p.count == p.ticks.size()) {
      p.failed = true;
      p.unexpectedFrames = frames;
      return paAbort;
    }
    if (!p.count && !p.pending) p.start = t;
    const double ms = std::chrono::duration<double, std::milli>(t - p.start).count();
    if (!p.pending) p.periodStart = ms;
    for (unsigned i = 0; i < frames; ++i) {
      const auto seed = static_cast<std::uint32_t>(p.count * p.block + p.pending + i);
      const auto value = static_cast<int>((seed * 2654435769u) >> 20) - 2048;
      p.signal[2 * i] = static_cast<float>(value) / 8192.0f;
      p.signal[2 * i + 1] = -p.signal[2 * i];
    }
    const auto begin = Clock::now();
    const bool ok = p.engine.onDuplex(p.signal.data(), 2, p.result.data(), 2, static_cast<unsigned>(frames));
    const float us = std::chrono::duration<float, std::micro>(Clock::now() - begin).count();
    if (!ok) {
      p.failed = true;
      return paAbort;
    }
    if (ms >= 250) {  // 啟動淡入結束後檢查每個樣本是否留在原位
      for (unsigned i = 0; i < frames; ++i) {
        if (p.result[2 * i] != p.signal[2 * i] * 0.25f ||
            p.result[2 * i] != p.result[2 * i + 1]) ++p.invalid;
      }
    }
    // 環形緩衝尾端可能交付兩個片段，只合併計時數據，不保留聲音。
    if (p.pending) ++p.fragments;
    p.pending += static_cast<unsigned>(frames);
    p.pendingFlags |= static_cast<unsigned>(flags);
    p.pendingUs += us;
    if (p.pending == p.block) {
      p.ticks[p.count++] = {p.periodStart, p.pendingUs, p.pendingFlags};
      p.pending = p.pendingFlags = 0;
      p.pendingUs = 0;
    }
    return paContinue;
  }

  int report(const PaStreamInfo& info, unsigned seconds) const {
    if (failed || count < 3) {
      std::fprintf(stderr, "Incomplete stream: requested_frames=%u last_frames=%lu blocks=%zu\n",
                   block, unexpectedFrames, count);
      return 1;
    }
    const double periodMs = 1000.0 * block / rate;
    std::vector<double> gaps, cpu;
    unsigned startupFlags = 0, flags = 0, late = 0, overBudget = 0;
    double elapsed = 0;
    for (std::size_t i = 0; i < count; ++i) {
      if (ticks[i].startMs < 250) {
        if (ticks[i].flags) ++startupFlags;
        continue;
      }
      if (ticks[i].flags) ++flags;
      const double dt = ticks[i].startMs - ticks[i - 1].startMs;
      gaps.push_back(dt);
      elapsed += dt;
      cpu.push_back(ticks[i].processUs);
      if (dt > 2.0 * periodMs) ++late;
      if (ticks[i].processUs > 1000.0 * periodMs) ++overBudget;
    }
    if (gaps.empty() || elapsed <= 0) return 1;
    auto stats = [](std::vector<double>& values, const char* name) {
      std::sort(values.begin(), values.end());
      auto at = [&](double q) { return values[static_cast<std::size_t>(q * (values.size() - 1))]; };
      std::printf("%s p50=%.4f p99=%.4f max=%.4f\n", name, at(0.50), at(0.99), values.back());
    };
    const double actual = 1000.0 * block * gaps.size() / elapsed;
    std::printf("silent clock test only, hardware buffer continuity and physical round trip unverified\n"
                "PortAudio reports input_ms=%.4f output_ms=%.4f sum_ms=%.4f\n"
                "requested_hz=%u stream_hz=%.1f observed_hz=%.2f frames=%u blocks=%zu\n",
                info.inputLatency * 1000, info.outputLatency * 1000,
                (info.inputLatency + info.outputLatency) * 1000, rate, info.sampleRate, actual, block, gaps.size());
    std::printf("extra_fragments=%u trailing_frames=%u measured_ms=%.3f\n", fragments, pending, elapsed);
    stats(gaps, "period_interval_ms");
    stats(cpu, "engine_process_us");
    std::printf("startup_flags=%u flagged_blocks=%u gaps_over_two_periods=%u "
                "engine_over_budget=%u synthetic_frame_errors=%u\n", startupFlags, flags, late, overBudget, invalid);
    // 即使 PortAudio 沒有 xrun 旗標，也不能把變慢或成批交付的時鐘判成穩定。
    // 若驅動提早停送，僅存的回呼可能全數正常。不可將截短的測試判為完成。
    const bool truncated = elapsed + 250.0 + 2.0 * periodMs + 25.0 < seconds * 1000.0;
    return truncated || flags || invalid || pending || late || overBudget ||
           std::fabs(actual / rate - 1.0) > 0.001 ? 1 : 0;
  }
};

bool number(const char* arg, unsigned& out) {
  const char* end = arg + std::strlen(arg);
  const auto r = std::from_chars(arg, end, out);
  return r.ec == std::errc{} && r.ptr == end;
}
int error(PaError code) {
  std::fprintf(stderr, "%s\n", Pa_GetErrorText(code));
  return 2;
}
}  // namespace

int main(int argc, char** argv) {
  const bool list = argc == 2 && !std::strcmp(argv[1], "--list");
  const bool pcm16 = argc == 7 && !std::strcmp(argv[1], "--silent-s16");
  unsigned in = 0, out = 0, hz = 0, frames = 0, seconds = 0;
  if (!list && (argc != 7 || (!pcm16 && std::strcmp(argv[1], "--silent")) ||
                !number(argv[2], in) || !number(argv[3], out) || !number(argv[4], hz) ||
                !number(argv[5], frames) || !number(argv[6], seconds) || hz < 8000 || hz > 192000 ||
                frames < 16 || frames > 4096 || seconds < 1 || seconds > 300)) {
    std::fprintf(stderr, "Use --list or (--silent | --silent-s16) INPUT_ID OUTPUT_ID HZ FRAMES SECONDS\n"
                         "Only select unused devices. WDM-KS and ASIO may need exclusive access.\n");
    return 2;
  }
  PaError rc = Pa_Initialize();
  if (rc != paNoError) return error(rc);
  struct Cleanup { ~Cleanup() { Pa_Terminate(); } } cleanup;
  const auto devices = Pa_GetDeviceCount();
  if (devices < 0) return error(devices);
  if (list) {
    for (int i = 0; i < devices; ++i) {
      const auto* d = Pa_GetDeviceInfo(i);
      if (!d) continue;
      std::printf("%d [%s] in=%d out=%d %s\n", i, Pa_GetHostApiInfo(d->hostApi)->name,
                  d->maxInputChannels, d->maxOutputChannels, d->name);
    }
    return 0;
  }
  if (in >= static_cast<unsigned>(devices) || out >= static_cast<unsigned>(devices)) return error(paInvalidDevice);
  const auto* a = Pa_GetDeviceInfo(static_cast<int>(in));
  const auto* b = Pa_GetDeviceInfo(static_cast<int>(out));
  if (!a || !b || a->hostApi != b->hostApi || a->maxInputChannels < 2 || b->maxOutputChannels < 2)
    return error(paBadIODeviceCombination);
  const auto* api = Pa_GetHostApiInfo(a->hostApi);
  if (api->type == paASIO && in != out) return error(paBadIODeviceCombination);
  std::printf("host=%s input=%s output=%s requested_format=%s\n",
              api->name, a->name, b->name, pcm16 ? "s16" : "f32");
  auto p = std::make_unique<Probe>();
  if (!p->prepare(hz, frames, seconds)) return 2;
  const PaSampleFormat format = pcm16 ? paInt16 : paFloat32;
  const auto sampleBytes = Pa_GetSampleSize(format);
  if (sampleBytes <= 0) return error(paSampleFormatNotSupported);
  p->frameBytes = 2 * static_cast<std::size_t>(sampleBytes);
  const double latency = static_cast<double>(frames) / hz;
  PaStreamParameters src{static_cast<int>(in), 2, format, latency, nullptr};
  PaStreamParameters dst{static_cast<int>(out), 2, format, latency, nullptr};
  PaStream* stream = nullptr;
  // 讓後端交付原生區塊。指定固定大小會讓 PortAudio 在背後重組樣本，
  // 即使硬體已將請求向上取整，仍可能得到漂亮但誤導的名義延遲。
  rc = Pa_OpenStream(&stream, &src, &dst, hz, paFramesPerBufferUnspecified, paNoFlag, Probe::run, p.get());
  if (rc != paNoError) return error(rc);
  const auto* details = Pa_GetStreamInfo(stream);
  if (!details) {
    Pa_CloseStream(stream);
    return error(paInternalError);
  }
  const auto info = *details;
  bool stoppedEarly = false;
  rc = Pa_StartStream(stream);
  if (rc == paNoError) {
    const auto stop = Clock::now() + std::chrono::seconds(seconds);
    while (Clock::now() < stop) {
      const auto active = Pa_IsStreamActive(stream);
      if (active < 0) rc = active;
      if (active <= 0) {
        stoppedEarly = true;
        break;
      }
      Pa_Sleep(25);
    }
    if (rc == paNoError) {
      rc = Pa_StopStream(stream);
      if (rc == paStreamIsStopped) rc = paNoError;
    }
  }
  const auto closed = Pa_CloseStream(stream);
  if (rc != paNoError) return error(rc);
  if (closed != paNoError) return error(closed);
  const int result = p->report(info, seconds);
  if (stoppedEarly) std::fprintf(stderr, "Stream stopped before the requested duration.\n");
  return stoppedEarly ? 1 : result;
}
