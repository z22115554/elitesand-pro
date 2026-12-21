// SPDX-License-Identifier: MPL-2.0
// 離線渲染：WAV（任意取樣率、單／雙聲道）經模擬裝置與完整引擎路徑（含漂移補償與安全限幅器）
// 輸出成 48 kHz 雙聲道 WAV。用來產生處理前後的試聽範例；不是 CTest 的一部分。
// 用法：es-vocal-render IN.wav OUT.wav [gainDb] [inPpm] [outPpm]
#include <cstdio>
#include <cstdlib>
#include <string>

#include "rig.h"
#include "rt.h"

using namespace es::engine;
using namespace es_test;

int main(int argc, char** argv) {
  if (argc < 3) {
    std::fprintf(stderr, "usage: es-vocal-render IN.wav OUT.wav [gainDb] [inPpm] [outPpm]\n");
    return 2;
  }
  WavData in;
  std::string err;
  if (!readWav(argv[1], in, err)) {
    std::fprintf(stderr, "read failed: %s\n", err.c_str());
    return 1;
  }
  const double gainDb = argc > 3 ? std::atof(argv[3]) : 0.0;
  SimConfig cfg;
  cfg.capture.nominalRate = in.sampleRate;
  cfg.capture.periodFrames = in.sampleRate / 100;
  cfg.capture.ppm = argc > 4 ? std::atof(argv[4]) : 300.0;
  cfg.capture.jitterMs = 1.0;
  cfg.playback.nominalRate = 48000;
  cfg.playback.periodFrames = 480;
  cfg.playback.ppm = argc > 5 ? std::atof(argv[5]) : -200.0;
  cfg.playback.jitterMs = 1.0;
  cfg.captureChannels = in.channels;
  cfg.source.kind = SimSource::Kind::wav;
  cfg.source.wavPath = argv[1];
  cfg.recordPath = argv[2];
  Rig rig(cfg);
  rig.session.engine().chain().setParam(0, 0, static_cast<float>(gainDb));
  if (!rig.startDefault()) {
    std::fprintf(stderr, "start failed: %s\n", rig.lastError.c_str());
    return 1;
  }
  rig.confirm();
  const double seconds = static_cast<double>(in.frames()) / in.sampleRate + 0.2;
  rig.run(seconds);
  auto& h = rig.session.engine().healthMutable();
  std::printf("%s -> %s: %.2f s, in %u Hz %u ch, gain %+.1f dB, underruns %llu, limiter max GR %.1f dB, out peak %.1f dBFS\n",
              argv[1], argv[2], seconds, in.sampleRate, in.channels, gainDb,
              static_cast<unsigned long long>(h.underrunEvents.load()), -gainToDb(h.limiterMinGain.load()),
              gainToDb(h.outputPeak.load()));
  rig.session.stop();
  rig.run(0.1);
  rig.sim.close();
  return 0;
}
