// SPDX-License-Identifier: MPL-2.0
// 故障注入：每種情境以隨機時間點重複多次（ES_FAULT_RUNS，預設 100），每次都檢查：
//   - 狀態機進入正確的狀態與原因、事件有送出
//   - 故障偵測後輸出淡出到「精確的 0」（不輸出雜音、不留殘響）
//   - 安全靜音期間從未出聲；重啟後仍是靜音；舊 generation 的確認無效；新確認後恢復出聲
//   - 全程沒有 NaN／Inf、沒有超過限幅上限
#include <cstdlib>
#include <random>
#include <string>

#include "rig.h"
#include "test_util.h"

using namespace es::engine;
using namespace es_test;

namespace {

enum class Kind { inputLost, outputLost, inputSilentStop, outputStall, inputStall, xrunBurst, controlLost, nanBurst, stop };
const char* kindName(Kind k) {
  switch (k) {
    case Kind::inputLost: return "input_lost";
    case Kind::outputLost: return "output_lost";
    case Kind::inputSilentStop: return "input_silent_stop";
    case Kind::outputStall: return "output_stall";
    case Kind::inputStall: return "input_stall";
    case Kind::xrunBurst: return "xrun_burst";
    case Kind::controlLost: return "control_lost";
    case Kind::nanBurst: return "nan_burst";
    case Kind::stop: return "stop";
  }
  return "?";
}

struct Outcome {
  int runs = 0, passed = 0;
};

bool runOnce(Kind kind, std::mt19937_64& rng, std::string& why) {
  std::uniform_real_distribution<double> u(0.0, 1.0);
  SimConfig cfg = toneConfig(u(rng) < 0.5 ? 44100 : 48000, 48000, 330.0, 0.5f);
  cfg.capture.ppm = (u(rng) - 0.5) * 1000;
  cfg.playback.ppm = (u(rng) - 0.5) * 1000;
  cfg.capture.jitterMs = cfg.playback.jitterMs = 1.0;
  cfg.seed = rng();
  Rig rig(cfg);
  auto& eng = rig.session.engine();
  if (kind == Kind::controlLost) rig.session.settings().controlTimeoutMs = 300;
  rig.session.heartbeat();

  // 安全靜音監視：閘旗標含安全靜音超過 40 ms 之後，任何非零輸出都算違規
  double safetySince = 0.0;
  bool safetyOn = true;
  int violations = 0;
  double lastNonZero = -1.0;
  rig.onOutput = [&](const float* x, std::uint32_t f, std::uint32_t ch, double t) {
    const bool s = (eng.gateFlags() & kGateSafety) != 0;
    if (s && !safetyOn) safetySince = t;
    safetyOn = s;
    bool nz = false;
    for (std::uint32_t i = 0; i < f * ch; ++i) nz = nz || x[i] != 0.0f;
    if (nz) lastNonZero = t;
    if (s && nz && t - safetySince > 0.040) ++violations;
  };

  bool beating = true;
  rig.onPoll = [&] {
    if (beating) rig.session.heartbeat();
  };
  if (!rig.startDefault()) {
    why = "start failed: " + rig.lastError;
    return false;
  }
  const std::uint64_t gen1 = rig.session.generation();
  rig.run(0.3 + 0.7 * u(rng));
  if (rig.stats.maxAbs != 0.0) {
    why = "audible before confirm";
    return false;
  }
  if (!rig.confirm()) {
    why = "confirm failed";
    return false;
  }
  safetyOn = false;
  rig.run(1.2 + 2.0 * u(rng));
  if (rig.stats.maxAbs < 0.3) {
    why = "not audible after confirm";
    return false;
  }

  const double tInject = rig.sim.now();
  std::string expectReason;
  RunState expectState = RunState::fault;
  switch (kind) {
    case Kind::inputLost: rig.sim.injectCaptureLost(); expectReason = "input_device_lost"; break;
    case Kind::outputLost: rig.sim.injectPlaybackLost(); expectReason = "output_device_lost"; break;
    case Kind::inputSilentStop: rig.sim.injectSilentCaptureStop(); expectReason = "input_stalled"; break;
    case Kind::outputStall: rig.sim.stallPlayback(3.0); expectReason = "output_stalled"; break;
    case Kind::inputStall: rig.sim.stallCapture(3.0); expectReason = "input_stalled"; break;
    case Kind::xrunBurst: {
      expectReason = "xrun_burst";
      double next = tInject;
      rig.onPoll = [&rig, next]() mutable {
        if (rig.sim.now() >= next) {
          rig.sim.stallCapture(0.035);
          next = rig.sim.now() + 0.25;
        }
      };
      break;
    }
    case Kind::controlLost: beating = false; expectReason = "heartbeat_timeout"; expectState = RunState::running; break;
    case Kind::nanBurst: rig.sim.injectNaN(24000); expectState = RunState::running; break;
    case Kind::stop: rig.session.stop(); expectState = RunState::stopped; break;
  }
  rig.run(kind == Kind::xrunBurst ? 4.0 : 1.5);
  rig.onPoll = [&] { rig.session.heartbeat(); };

  if (rig.session.state() != expectState) {
    why = std::string("state ") + runStateName(rig.session.state()) + " expected " + runStateName(expectState);
    return false;
  }
  if (!expectReason.empty()) {
    const char* type = kind == Kind::controlLost ? "control_lost" : "fault";
    if (!rig.sawEvent(type, expectReason)) {
      why = "missing event " + expectReason;
      return false;
    }
  }
  if (rig.stats.nonFinite || rig.stats.maxAbs > 0.9) {
    why = "non-finite or over ceiling output";
    return false;
  }
  if (kind == Kind::nanBurst) {
    if (lastNonZero < rig.sim.now() - 0.05) {
      why = "nan burst silenced the output permanently";
      return false;
    }
    return violations == 0;
  }
  // 偵測後必須已經安靜：最後一個非零輸出距離注入不超過（偵測門檻 + 淡出 + 餘裕）
  const double detectBudget = (kind == Kind::outputStall || kind == Kind::inputStall || kind == Kind::inputSilentStop) ? 0.6
                              : kind == Kind::xrunBurst ? 3.5
                              : kind == Kind::controlLost ? 0.40
                                                          : 0.08;
  if (lastNonZero > tInject + detectBudget) {
    why = "output not silent after fault (last non-zero " + std::to_string(lastNonZero - tInject) + " s after inject)";
    return false;
  }
  if (kind == Kind::stop) return violations == 0;

  if (kind == Kind::controlLost) {
    // 心跳回來後仍然靜音，直到明確確認
    rig.session.heartbeat();
    rig.stats.reset();
    rig.run(0.5);
    if (rig.stats.maxAbs != 0.0 || !rig.sawEvent("control_restored", "heartbeat")) {
      why = "unmuted after heartbeat without confirm";
      return false;
    }
    if (!rig.confirm()) {
      why = "confirm after restore failed";
      return false;
    }
    safetyOn = false;
    rig.stats.reset();
    rig.run(0.5);
    if (rig.stats.maxAbs < 0.3) {
      why = "not audible after re-confirm";
      return false;
    }
    return violations == 0;
  }

  // 重新啟動：一定是靜音、舊確認無效
  std::string e;
  if (!rig.session.start(e)) {
    why = "restart failed: " + e;
    return false;
  }
  if (rig.session.generation() != gen1 + 1 || !rig.session.awaitingConfirm()) {
    why = "restart not muted / generation not incremented";
    return false;
  }
  safetyOn = true;
  safetySince = rig.sim.now();
  rig.stats.reset();
  rig.run(1.0);
  if (rig.stats.maxAbs != 0.0) {
    why = "audible after restart without confirm";
    return false;
  }
  if (rig.session.confirmUnmute(gen1, e)) {
    why = "stale generation confirm accepted";
    return false;
  }
  if (!rig.confirm()) {
    why = "confirm after restart failed";
    return false;
  }
  safetyOn = false;
  rig.stats.reset();
  rig.run(0.6);
  if (rig.stats.maxAbs < 0.3 || rig.session.state() != RunState::running) {
    why = "not audible after confirm following restart";
    return false;
  }
  if (violations) {
    why = "audible while safety-muted (" + std::to_string(violations) + " blocks)";
    return false;
  }
  return true;
}

}  // namespace

TEST(fault_injection_matrix) {
  int runs = 100;
  if (const char* e = std::getenv("ES_FAULT_RUNS")) runs = std::max(1, std::atoi(e));
  std::mt19937_64 rng(20261127);
  const Kind kinds[] = {Kind::inputLost, Kind::outputLost, Kind::inputSilentStop, Kind::outputStall, Kind::inputStall,
                        Kind::xrunBurst, Kind::controlLost, Kind::nanBurst, Kind::stop};
  int total = 0, totalPass = 0;
  for (Kind k : kinds) {
    int pass = 0;
    std::string firstWhy;
    for (int i = 0; i < runs; ++i) {
      std::string why;
      if (runOnce(k, rng, why)) ++pass;
      else if (firstWhy.empty()) firstWhy = why;
    }
    std::printf("  FAULT %-18s %d/%d passed%s%s\n", kindName(k), pass, runs, firstWhy.empty() ? "" : " first failure: ",
                firstWhy.c_str());
    CHECK(pass == runs);
    total += runs;
    totalPass += pass;
  }
  std::printf("  FAULT total %d/%d\n", totalPass, total);
}

int main() { return es_test::runAll("engine-fault-injection"); }
