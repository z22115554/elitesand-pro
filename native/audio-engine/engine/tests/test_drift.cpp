// SPDX-License-Identifier: MPL-2.0
// 跨裝置時脈漂移浸泡測試（L1 驗收項目）。
// 兩個獨立的模擬時鐘（±500 ppm、緩慢漂移、回呼抖動），離線加速跑相當於一小時以上
// （環境變數 ES_SOAK_HOURS 可調整，預設 1）。檢查：
//   - 不斷音（underrun = 0）、緩衝不爆（overflow = 0、resync 丟棄 = 0）
//   - 延遲維持在界限內
//   - 補償比率追得上實際漂移；音高偏移（由比率與實際輸出頻率兩種方法量）遠低於可聽門檻
//   - 輸出沒有喀聲（相鄰樣本差不超過正弦理論值）
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <string>

#include "rig.h"
#include "test_util.h"

using namespace es::engine;
using namespace es_test;

namespace {

struct SoakCase {
  const char* name;
  double inRate, outRate;
  std::uint32_t inPeriod, outPeriod;
  double inPpm, outPpm, wanderPpm, jitterMs;
};

double ppmAt(const SimClock& c, double t) {
  double p = c.ppm;
  if (c.wanderPpm != 0.0) p += c.wanderPpm * std::sin(6.283185307179586 * t / c.wanderPeriodSec);
  return p;
}

void soak(const SoakCase& sc, double hours, bool monitor = false) {
  SimConfig cfg;
  cfg.capture = {sc.inRate, sc.inPpm, sc.wanderPpm, 900.0, sc.inPeriod, sc.jitterMs};
  cfg.playback = {sc.outRate, sc.outPpm, sc.wanderPpm * 0.7, 1300.0, sc.outPeriod, sc.jitterMs};
  cfg.source.kind = SimSource::Kind::tone;
  cfg.source.frequency = 997.0;
  cfg.source.amplitude = 0.3f;
  cfg.seed = 7;
  Rig rig(cfg);
  if (monitor) {
    auto& engine = rig.session.engine();
    auto& settings = engine.settings();
    settings.role = EngineRole::monitor;
    settings.lowLatencyMonitor = settings.directWhenSameRate = true;
    settings.safetyMarginMs = 1.0;
    settings.resamplerHalfTaps = 8;
    engine.setMonitorMix(0, 1, 0);
  }
  CHECK(rig.startDefault());
  CHECK(rig.confirm());

  // Include clock acquisition in the monitor pitch and continuity checks.
  const double settle = monitor ? 0.25 : 60.0;
  const double total = hours * 3600.0;
  // 統計
  double latMin = 1e9, latMax = 0, latSum = 0;
  std::uint64_t latN = 0;
  double corrMin = 1e9, corrMax = -1e9;
  double ratioErrMaxPpm = 0;
  // 頻率量測（10 秒視窗）
  const double toneDigitalBound = 6.283185307179586 * 997.0 / sc.outRate * 0.3;  // 正弦相鄰樣本最大差
  double maxDelta = 0;
  float prev = 0;
  bool havePrev = false;
  std::uint64_t outIdx = 0;
  double winStart = settle;
  double firstCross = -1, lastCross = -1;
  std::uint64_t crossings = 0;
  double freqErrMaxCents = 0;
  int windows = 0;
  double tPrevOut = 0;
  std::uint64_t silentBlocks = 0;
  rig.onOutput = [&](const float* x, std::uint32_t frames, std::uint32_t ch, double t) {
    tPrevOut = t;
    double blockPeak = 0;
    for (std::uint32_t i = 0; i < frames; ++i) {
      const float v = x[static_cast<std::size_t>(i) * ch];
      blockPeak = std::max(blockPeak, std::fabs(static_cast<double>(v)));
      if (t > settle) {
        if (havePrev) maxDelta = std::max(maxDelta, std::fabs(static_cast<double>(v - prev)));
        if (havePrev && prev < 0.0f && v >= 0.0f) {
          const double pos = static_cast<double>(outIdx) - 1.0 + prev / (prev - v);
          if (firstCross < 0) firstCross = pos;
          lastCross = pos;
          ++crossings;
        }
      }
      prev = v;
      havePrev = true;
      ++outIdx;
    }
    if (t > settle && blockPeak < 0.15) ++silentBlocks;
    if (t > settle && t - winStart >= 10.0) {
      if (crossings > 2) {
        const double digital = static_cast<double>(crossings - 1) / (lastCross - firstCross);  // 週期／輸出樣本
        const double tm = (winStart + t) / 2;
        const double heard = digital * sc.outRate * (1.0 + ppmAt(cfg.playback, tm) * 1e-6);
        const double expected = 997.0 * (1.0 + ppmAt(cfg.capture, tm) * 1e-6);
        freqErrMaxCents = std::max(freqErrMaxCents, std::fabs(1200.0 * std::log2(heard / expected)));
        ++windows;
      }
      winStart = t;
      firstCross = lastCross = -1;
      crossings = 0;
    }
  };
  rig.onPoll = [&] {
    const double t = rig.sim.now();
    if (t < settle) return;
    const auto& h = rig.session.engine().health();
    const double lat = rig.session.engine().processingLatencyMs();
    latMin = std::min(latMin, lat);
    latMax = std::max(latMax, lat);
    latSum += lat;
    ++latN;
    const double c = h.driftCorrection.load();
    corrMin = std::min(corrMin, c);
    corrMax = std::max(corrMax, c);
    const double truth = (1.0 + ppmAt(cfg.capture, t) * 1e-6) / (1.0 + ppmAt(cfg.playback, t) * 1e-6) - 1.0;
    ratioErrMaxPpm = std::max(ratioErrMaxPpm, std::fabs(c - truth) * 1e6);
  };
  // 分段執行，避免單次 runFor 太長
  for (double done = 0; done < total; done += 600.0) rig.run(std::min(600.0, total - done));

  const auto& h = rig.session.engine().health();
  const double pitchCentsFromRatio = 1200.0 * std::log2(1.0 + ratioErrMaxPpm * 1e-6);
  std::printf(
      "  SOAK %-28s %.2f h | underrun %llu overflow %llu resync %llu | latency %.2f..%.2f ms (mean %.2f) | "
      "correction %.1f..%.1f ppm (true %.0f±%.0f) | max ratio err %.2f ppm = %.4f cents | measured pitch err %.4f cents "
      "(%d windows) | max step %.4f (bound %.4f) | low blocks %llu | state %s faults %llu\n",
      sc.name, hours, static_cast<unsigned long long>(h.underrunEvents.load()),
      static_cast<unsigned long long>(h.overflowEvents.load()), static_cast<unsigned long long>(h.resyncDrops.load()),
      latMin, latMax, latN ? latSum / static_cast<double>(latN) : 0.0, corrMin * 1e6, corrMax * 1e6,
      (sc.inPpm - sc.outPpm), sc.wanderPpm * 1.7, ratioErrMaxPpm, pitchCentsFromRatio, freqErrMaxCents, windows,
      maxDelta, toneDigitalBound, static_cast<unsigned long long>(silentBlocks), runStateName(rig.session.state()),
      static_cast<unsigned long long>(rig.session.faultCount()));
  CHECK(h.underrunEvents.load() == 0);
  CHECK(h.overflowEvents.load() == 0);
  CHECK(h.resyncDrops.load() == 0);
  CHECK(rig.session.state() == RunState::running);
  CHECK(rig.session.faultCount() == 0);
  CHECK(latMax - latMin < 15.0);      // 延遲漂動範圍有界
  CHECK(latMax < 40.0);               // 處理延遲上限（不含裝置緩衝）
  CHECK(pitchCentsFromRatio < 0.5);   // 0.5 cent 遠低於可聽門檻（約 5 cents）
  CHECK(freqErrMaxCents < 0.5);
  if (monitor) CHECK(windows >= 3);
  else CHECK(windows > static_cast<int>(total / 10.0) - 10);
  CHECK(maxDelta < toneDigitalBound * 1.05 + 1e-4);  // 沒有喀聲
  CHECK(silentBlocks == 0);
  CHECK(!rig.stats.nonFinite);
}

}  // namespace

TEST(sub_ms_monitor_pitch_and_continuity) {
  for (double rate : {48000.0, 96000.0}) {
    for (double ppm : {-100.0, 100.0})
      soak({rate == 48000 ? "48k 32-frame monitor" : "96k 32-frame monitor",
            rate, rate, 32, 32, 0, ppm, 0, 0.15}, 32.0 / 3600.0, true);
  }
}

TEST(drift_soak_matrix) {
  double hours = 1.0;
  if (const char* e = std::getenv("ES_SOAK_HOURS")) hours = std::max(0.01, std::atof(e));
  const SoakCase cases[] = {
      {"48k->48k in+500 out-500", 48000, 48000, 480, 480, 500, -500, 20, 2.0},
      {"44.1k->48k in-500 out+500", 44100, 48000, 441, 480, -500, 500, 20, 2.0},
      {"96k->48k in+300 out-200 odd", 96000, 48000, 1024, 448, 300, -200, 10, 3.0},
      {"48k->44.1k both +500", 48000, 44100, 480, 441, 500, 500, 30, 2.0},
  };
  for (const auto& c : cases) soak(c, hours);
}

int main() { return es_test::runAll("engine-drift-soak"); }
