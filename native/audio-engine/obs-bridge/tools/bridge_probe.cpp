// SPDX-License-Identifier: MPL-2.0
// elitesand-bridge-probe：不開 OBS 也能檢查「引擎有沒有把聲音送進共享記憶體」。
//   elitesand-bridge-probe [--channel main] [--seconds 5] [--wav out.wav]
// 每 0.5 秒印一行狀態；--wav 會把讀到的聲音存成 16-bit WAV（第一聲道）。
// 只讀不寫（不佔讀取者槽位），可以和 OBS 外掛同時使用。
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

#include "transport/bridge_transport.h"

using namespace es::bridge;

static void writeWav(const std::string& path, const std::vector<short>& pcm, std::uint32_t rate) {
  FILE* f = std::fopen(path.c_str(), "wb");
  if (!f) return;
  const std::uint32_t data = static_cast<std::uint32_t>(pcm.size() * 2), riff = 36 + data, fmt = 16, br = rate * 2;
  const std::uint16_t pcmFmt = 1, ch = 1, ba = 2, bits = 16;
  std::fwrite("RIFF", 1, 4, f);
  std::fwrite(&riff, 4, 1, f);
  std::fwrite("WAVEfmt ", 1, 8, f);
  std::fwrite(&fmt, 4, 1, f);
  std::fwrite(&pcmFmt, 2, 1, f);
  std::fwrite(&ch, 2, 1, f);
  std::fwrite(&rate, 4, 1, f);
  std::fwrite(&br, 4, 1, f);
  std::fwrite(&ba, 2, 1, f);
  std::fwrite(&bits, 2, 1, f);
  std::fwrite("data", 1, 4, f);
  std::fwrite(&data, 4, 1, f);
  std::fwrite(pcm.data(), 2, pcm.size(), f);
  std::fclose(f);
}

int main(int argc, char** argv) {
  std::string channel = "main", wav;
  double seconds = 5.0;
  bool calibrate = false;  // 只對模擬裝置的 timecode 訊號有意義：量錨點時間戳與內容的誤差
  for (int i = 1; i + 1 < argc; i += 2) {
    if (!std::strcmp(argv[i], "--channel")) channel = argv[i + 1];
    else if (!std::strcmp(argv[i], "--seconds")) seconds = std::atof(argv[i + 1]);
    else if (!std::strcmp(argv[i], "--wav")) wav = argv[i + 1];
    else if (!std::strcmp(argv[i], "--calibrate")) calibrate = std::atoi(argv[i + 1]) != 0;
  }
  BridgeReader r;
  std::string err;
  if (!r.open(channel, err)) {
    std::printf("cannot open channel '%s': %s (is the engine running with --output obs-bridge?)\n", channel.c_str(),
                err.c_str());
    return 1;
  }
  std::vector<short> pcm;
  std::vector<float> buf(2 * 4096);
  std::uint64_t pos = 0, epoch = 0, gaps = 0;
  double peak = 0.0;
  // 校正：找 2 ms 缺口的起點（連續 |x| < 0.02 達 80 frame），以錨點換算的擷取時間對 100 ms 格線的誤差
  std::uint64_t quietRun = 0, quietStart = 0;
  double errSum = 0.0, errMin = 1e9, errMax = -1e9;
  int errN = 0;
  int longQuiet = 0;  // 比 2 ms 缺口長的無聲段（斷音）
  const auto t0 = std::chrono::steady_clock::now();
  auto nextPrint = t0;
  while (std::chrono::steady_clock::now() - t0 < std::chrono::duration<double>(seconds)) {
    const BridgeSnapshot s = r.snapshot();
    if (s.epoch != epoch) {
      epoch = s.epoch;
      pos = s.writeFrames;
    }
    if (epoch) {
      std::uint32_t ch = 0;
      const std::uint32_t got = r.read(epoch, pos, 4096, buf.data(), ch);
      if (got == 0 && s.writeFrames > pos + kCapacityFrames / 2) {
        pos = s.writeFrames;
        ++gaps;
      }
      for (std::uint32_t i = 0; i < got; ++i) {
        const double v = buf[2 * i];
        if (calibrate) {
          if (std::abs(v) < 0.02) {
            if (quietRun == 0) quietStart = pos + i;
            ++quietRun;
          } else {
            if (quietRun > 150) ++longQuiet;
            if (quietRun >= 80 && quietRun <= 110 && s.anchorNs) {
              // 缺口真正的起點：正弦在缺口前約 1/4 週期也很小，所以用缺口中心減 1 ms
              const double centerFrame = quietStart + quietRun / 2.0;
              const double label = s.anchorNs / 1e9 + (centerFrame - static_cast<double>(s.anchorFrame)) / s.sampleRate - 0.001;
              double e = std::fmod(label, 0.1);
              if (e > 0.05) e -= 0.1;
              errSum += e;
              errMin = std::min(errMin, e);
              errMax = std::max(errMax, e);
              ++errN;
            }
            quietRun = 0;
          }
        }
        peak = std::max(peak, std::abs(v));
        if (!wav.empty()) pcm.push_back(static_cast<short>(std::max(-1.0, std::min(1.0, v)) * 32767.0));
      }
      pos += got;
    }
    if (std::chrono::steady_clock::now() >= nextPrint) {
      nextPrint += std::chrono::milliseconds(500);
      const double hbAge = s.heartbeatNs ? (monotonicNs() - s.heartbeatNs) / 1e6 : -1;
      std::printf("epoch=%016llx pid=%llu rate=%u ch=%u frames=%llu heartbeat_age_ms=%.1f running=%d deliverable=%d "
                  "user_muted=%d arm=%u latency_ms=%.1f peak=%.3f gaps=%llu\n",
                  static_cast<unsigned long long>(s.epoch), static_cast<unsigned long long>(s.pid), s.sampleRate,
                  s.channels, static_cast<unsigned long long>(s.writeFrames), hbAge, (s.status & kStRunning) ? 1 : 0,
                  (s.status & kStDeliverable) ? 1 : 0, (s.status & kStUserMuted) ? 1 : 0, s.armState,
                  s.latencyNs / 1e6, peak, static_cast<unsigned long long>(gaps));
      std::fflush(stdout);
      peak = 0.0;
    }
    std::this_thread::sleep_for(std::chrono::milliseconds(5));
  }
  if (calibrate && errN)
    std::printf("calibration: %d notches, label minus true capture time: mean %.2f ms, min %.2f, max %.2f; "
                "silent runs longer than the notch: %d\n",
                errN, 1000.0 * errSum / errN, 1000.0 * errMin, 1000.0 * errMax, longQuiet);
  if (!wav.empty()) writeWav(wav, pcm, r.snapshot().sampleRate ? r.snapshot().sampleRate : 48000);
  return 0;
}
