// SPDX-License-Identifier: MPL-2.0
// L1＋L2 整合與監聽輸出的測試（模擬後端、離線加速）。
//  - 效果鏈：預設組套用、參數、逐個旁通、整鏈旁通、結構交換（降噪開關）的延遲回報與正確性
//  - 不爆音：預設組切換與結構交換時，輸出的樣本差分不超過「不切換」時的最大值太多
//  - 安全：最後一級限幅不可旁通、只有一個前瞻延遲、啟動後靜音直到確認、mute 優先、故障淡出到 0
//  - 監聽：預設全 0（精確的 0）、只送殘響不漏乾聲、跟著 program 靜音、監聽故障不影響 program、
//    兩條輸出各自的時鐘與漂移、同一個時鐘時走直接模式
//  - 設定檔：存檔、載入後維持停止與靜音
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <memory>
#include <string>
#include <vector>

#include "device_sim.h"
#include "engine.h"
#include "lab_settings.h"
#include "protocol.h"
#include "test_util.h"

using namespace es::engine;

namespace {

double envSeconds(const char* name, double def) {
  const char* v = std::getenv(name);
  return v ? std::atof(v) : def;
}

SimConfig baseConfig(SimSource::Kind kind = SimSource::Kind::voice) {
  SimConfig c;
  c.capture.nominalRate = 48000;
  c.capture.periodFrames = 480;
  c.playback.nominalRate = 48000;
  c.playback.periodFrames = 480;
  c.source.kind = kind;
  c.source.frequency = 220.0;
  c.source.amplitude = 0.3f;
  return c;
}

struct Tap {
  double maxAbs = 0.0, maxDiff = 0.0;
  bool nonFinite = false;
  std::uint64_t frames = 0, zeroBlocks = 0, blocks = 0;
  double sumSq = 0.0;
  float last = 0.0f;
  bool haveLast = false;
  bool record = true;
  void add(const float* x, std::uint32_t frames_, std::uint32_t ch) {
    if (!record) return;
    bool allZero = true;
    for (std::uint32_t i = 0; i < frames_; ++i) {
      const float v = x[static_cast<std::size_t>(i) * ch];
      if (!std::isfinite(v)) {
        nonFinite = true;
        continue;
      }
      if (v != 0.0f) allZero = false;
      maxAbs = std::max(maxAbs, static_cast<double>(std::fabs(v)));
      if (haveLast) maxDiff = std::max(maxDiff, static_cast<double>(std::fabs(v - last)));
      last = v;
      haveLast = true;
      sumSq += static_cast<double>(v) * v;
    }
    frames += frames_;
    ++blocks;
    if (allZero) ++zeroBlocks;
  }
  double rms() const { return frames ? std::sqrt(sumSq / static_cast<double>(frames)) : 0.0; }
  void reset() { *this = Tap{}; }
};

// program＋monitor 兩組模擬串流，經由協定控制（和引擎執行檔的接法一樣）
struct Dual {
  SimBackend psim, msim;
  EngineSession prog, mon;
  std::vector<std::string> out;
  Protocol proto;
  Tap ptap, mtap;
  int nextId = 1;

  Dual(const SimConfig& pc, const SimConfig& mc)
      : psim(pc), msim(mc), prog(psim, [this] { return psim.now(); }), mon(msim, [this] { return msim.now(); }),
        proto(prog, [this](const std::string& l) { out.push_back(l); }, &psim) {
    prog.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &psim);
    mon.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &msim);
    mon.setGenerationBase(1000000);
    proto.attachMonitor(&mon, &msim);
    psim.setOutputTap([this](const float* x, std::uint32_t f, std::uint32_t ch, double) { ptap.add(x, f, ch); });
    msim.setOutputTap([this](const float* x, std::uint32_t f, std::uint32_t ch, double) { mtap.add(x, f, ch); });
  }
  Json cmd(const std::string& body) {
    const std::string line = "{\"v\":1,\"id\":" + std::to_string(nextId++) + (body.empty() ? "" : ",") + body + "}";
    proto.handleLine(line);
    for (auto it = out.rbegin(); it != out.rend(); ++it) {
      Json j;
      std::string e;
      if (parseJson(*it, j, e) && j.get("type") && j.get("type")->asString() == "response") return j;
    }
    return Json();
  }
  bool ok(const Json& r) { return r.get("ok") && r.get("ok")->asBool(); }
  std::string code(const Json& r) {
    const Json* e = r.get("error");
    return e && e->get("code") ? e->get("code")->asString() : std::string("ok");
  }
  // 兩個模擬器以 10 ms 為一片交錯前進；控制迴圈每 10 ms tick 一次
  void run(double seconds) {
    const double slice = 0.010;
    for (double t = 0; t < seconds - 1e-9; t += slice) {
      psim.runFor(slice);
      msim.runFor(slice);
      proto.tick();
    }
  }
  bool sawEvent(const std::string& name) const {
    for (const auto& l : out)
      if (l.find("\"event\":\"" + name + "\"") != std::string::npos) return true;
    return false;
  }
  bool startProgram(bool confirm = true) {
    if (!ok(cmd(R"("cmd":"select_devices","input":"sim:capture","output":"sim:playback")"))) return false;
    if (!ok(cmd(R"("cmd":"start")"))) return false;
    if (confirm) {
      const std::string g = std::to_string(prog.generation());
      if (!ok(cmd("\"cmd\":\"confirm_unmute\",\"generation\":" + g))) return false;
    }
    return true;
  }
  bool startMonitor() {
    if (!ok(cmd(R"("cmd":"select_monitor","output":"sim:headphones","lowLatency":true)"))) return false;
    return ok(cmd(R"("cmd":"start_monitor")"));
  }
};

SimConfig sameClockMonitor(const SimConfig& pc) {
  SimConfig m = pc;
  m.playback.nominalRate = pc.capture.nominalRate;
  m.playback.periodFrames = pc.capture.periodFrames;
  m.playback.ppm = pc.capture.ppm;
  m.playback.jitterMs = pc.capture.jitterMs;
  m.seed = pc.seed + 5;
  return m;
}

int effectIndex(Dual& d, const std::string& type) {
  Json r = d.cmd(R"("cmd":"get_fx")");
  const Json* res = r.get("result");
  const Json* effs = res ? res->get("effects") : nullptr;
  if (!effs) return -1;
  for (const auto& e : effs->items())
    if (e.get("type")->asString() == type) return static_cast<int>(e.get("index")->asNumber());
  return -1;
}

}  // namespace

TEST(presets_listed_and_applied) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  Json r = d.cmd(R"("cmd":"list_presets")");
  CHECK(d.ok(r));
  CHECK(r.get("result")->get("presets")->items().size() == 3);
  for (const char* id : {"speech", "singing", "singing_heavy_reverb"}) {
    Json a = d.cmd(std::string("\"cmd\":\"apply_preset\",\"preset\":\"") + id + "\"");
    CHECK_MSG(d.ok(a), "apply %s", id);
    const Json* effs = a.get("result")->get("effects");
    bool hasDenoise = false, hasFinal = false;
    for (const auto& e : effs->items()) {
      if (e.get("type")->asString() == "denoise") {
        hasDenoise = true;
        CHECK(!e.get("enabled")->asBool());  // 補進去的降噪是關閉的
      }
      if (e.get("role")->asString() == "final_safety_limiter") {
        hasFinal = true;
        CHECK(!e.get("bypassable")->asBool());
      }
    }
    CHECK(hasDenoise && hasFinal);
  }
  // 只有一個前瞻：效果鏈本身 0、最後一級 80 frames（1.5 ms＋真峰值 8）
  CHECK(d.startProgram());
  d.run(0.3);
  CHECK(d.prog.engine().fx().latencyFrames() == 0);
  CHECK(d.prog.engine().finalLimiterLatencyFrames() == 80);
  Json fx = d.cmd(R"("cmd":"get_fx")");
  CHECK_NEAR(fx.get("result")->get("programLatency")->get("totalMs")->asNumber(), 80.0 / 48.0, 0.01);
  CHECK(d.code(d.cmd(R"("cmd":"apply_preset","preset":"nope")")) == "bad_request");
}

TEST(output_muted_until_confirm_with_presets_and_mute_priority) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"singing")");
  CHECK(d.startProgram(false));
  d.run(1.0);
  CHECK(d.ptap.maxAbs == 0.0);  // 精確的 0
  d.cmd("\"cmd\":\"confirm_unmute\",\"generation\":" + std::to_string(d.prog.generation()));
  d.run(1.0);
  CHECK(d.ptap.maxAbs > 0.05);
  // mute 優先：靜音後整鏈旁通、換預設組都不會出聲
  d.cmd(R"("cmd":"mute","muted":true)");
  d.run(0.2);
  d.ptap.reset();
  d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":true)");
  d.cmd(R"("cmd":"apply_preset","preset":"singing_heavy_reverb")");
  d.run(1.0);
  CHECK(d.ptap.maxAbs == 0.0);
}

TEST(chain_bypass_compares_dry_and_final_limiter_stays) {
  Dual d(baseConfig(SimSource::Kind::tone), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"singing")");
  CHECK(d.startProgram());
  d.run(2.0);
  d.ptap.reset();
  d.run(1.0);
  const double processedRms = d.ptap.rms();
  d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":true)");
  d.run(0.5);
  d.ptap.reset();
  d.run(1.0);
  const double dryRms = d.ptap.rms();
  // 0.3 振幅正弦：乾聲 RMS = 0.212；處理後（壓縮＋補償增益＋EQ）明顯不同
  CHECK_NEAR(dryRms, 0.3 / std::sqrt(2.0), 0.01);
  CHECK(std::fabs(processedRms - dryRms) > 0.02);
  // 最後一級限幅不可旁通：拉高輸入 +24 dB、整鏈旁通中，輸出仍 <= -1 dBFS
  d.cmd(R"("cmd":"set_input_gain","db":24)");
  d.run(0.5);
  d.ptap.reset();
  d.run(1.0);
  CHECK_MSG(d.ptap.maxAbs <= 0.8913 + 1e-4, "peak %f", d.ptap.maxAbs);
  const int li = effectIndex(d, "limiter");
  Json r = d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(li) + ",\"enabled\":false");
  CHECK(d.code(r) == "not_bypassable");
  r = d.cmd("\"cmd\":\"set_effect\",\"index\":" + std::to_string(li) + ",\"params\":{\"ceilingDb\":0}");
  CHECK(d.ok(r));  // 上限被夾到 -0.5 dB
  d.run(0.5);
  d.ptap.reset();
  d.run(1.0);
  CHECK_MSG(d.ptap.maxAbs <= 0.9441 + 1e-4, "peak %f", d.ptap.maxAbs);
}

TEST(effect_params_and_per_effect_bypass) {
  Dual d(baseConfig(SimSource::Kind::tone), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"speech")");
  CHECK(d.startProgram());
  const int ci = effectIndex(d, "compressor");
  CHECK(ci >= 0);
  Json r = d.cmd("\"cmd\":\"set_effect\",\"index\":" + std::to_string(ci) + ",\"params\":{\"thresholdDb\":-40,\"ratio\":8}");
  CHECK(d.ok(r));
  d.run(1.5);
  Json m = d.cmd(R"("cmd":"meters")");
  double gr = 0;
  for (const auto& e : m.get("result")->get("fx")->items())
    if (static_cast<int>(e.get("index")->asNumber()) == ci) gr = e.get("grDb")->asNumber();
  CHECK_MSG(gr > 3.0, "compressor GR %f", gr);  // 音量表讀得到壓縮量
  // 壞參數：型別錯誤拒絕、未知欄位拒絕、超出範圍夾住
  CHECK(d.code(d.cmd("\"cmd\":\"set_effect\",\"index\":" + std::to_string(ci) + ",\"params\":{\"ratio\":\"x\"}")) == "bad_request");
  CHECK(d.code(d.cmd("\"cmd\":\"set_effect\",\"index\":" + std::to_string(ci) + ",\"params\":{\"bogus\":1}")) == "bad_request");
  CHECK(d.ok(d.cmd("\"cmd\":\"set_effect\",\"index\":" + std::to_string(ci) + ",\"params\":{\"ratio\":1000}")));
  CHECK(d.code(d.cmd(R"("cmd":"set_effect","index":99,"params":{})")) == "bad_request");
  // 逐個旁通
  CHECK(d.ok(d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(ci) + ",\"enabled\":false")));
  d.run(1.0);
  m = d.cmd(R"("cmd":"meters")");
  for (const auto& e : m.get("result")->get("fx")->items())
    if (static_cast<int>(e.get("index")->asNumber()) == ci) gr = e.get("grDb")->asNumber();
  CHECK(gr == 0.0);
  CHECK(d.prog.state() == RunState::running);
}

// Capture starts first. A delayed OBS writer is a scheduling offset, not
// clock drift. Measure the samples as well as the correction meter.
TEST(tune_late_first_output_does_not_shift_program_pitch) {
  for (double ppm : {0.0, -500.0, 500.0}) {
    for (bool tune : {false, true}) {
      auto c = baseConfig(SimSource::Kind::tone);
      c.source.frequency = 225.0;
      c.capture.ppm = ppm;
      c.playback.periodFrames = 240;
      Dual d(c, sameClockMonitor(c));
      if (tune) {
        CHECK(d.ok(d.cmd(R"("cmd":"tune_melody","melody":1,"first":true,"last":true,"runs":[0,3000,5700])")));
        CHECK(d.ok(d.cmd(R"("cmd":"set_tune","mode":"heavy")")));
      }
      CHECK(d.startProgram());
      d.psim.stallPlayback(0.060);
      auto& engine = d.prog.engine();
      const auto& h = engine.health();
      // Let the startup fades settle before counting positive zero crossings.
      engine.setSongClock({1, 1.0, 1.0, 0.0, true});
      d.run(0.5);
      CHECK(!h.driftSaturated.load());
      double first = 0, last = 0;
      float prev = 0;
      int cycles = -1, frame = 0;
      d.psim.setOutputTap([&](const float* x, std::uint32_t n, std::uint32_t ch, double) {
        for (std::uint32_t i = 0; i < n; ++i, ++frame) {
          const float v = x[i * ch];
          if (prev < 0 && v >= 0) {
            last = static_cast<double>(frame) - v / (v - prev);
            if (++cycles == 0) first = last;
          }
          prev = v;
        }
      });
      for (int i = 0; i < 12; ++i) {
        engine.setSongClock({1, 1.5 + i * 0.5, 1.0, 0.0, true});
        d.run(0.5);
        if (tune) {
          CHECK(engine.tuner().following());
          const auto correction = engine.tuner().correctionCents();
          CHECK_MSG(std::fabs(correction + 39.0) < 4.0, "correction %.2f cents", correction);
        }
      }
      const double hz = cycles * c.playback.nominalRate / (last - first);
      CHECK_NEAR(1200 * std::log2(hz / (tune ? 220.0 : 225.0)), 0.0, tune ? 4.0 : 1.5);
      CHECK(h.underrunEvents.load() == 0 && h.overflowEvents.load() == 0 && h.resyncDrops.load() == 0);
      CHECK(engine.tuner().lateGrains() == 0);
    }
  }
}

TEST(tune_preserves_priming_audio_when_output_catches_up) {
  // The writer has already sent three silent blocks before it stalls.
  // Its timeline is running, so the next callback must keep the backlog.
  VocalEngine engine;
  double now = 0;
  engine.setClock([](void* p) noexcept { return *static_cast<double*>(p); }, &now);
  engine.configure({48000, 1, 480}, {48000, 2, 240});
  float input[480] = {}, output[480] = {};
  for (int ms = 5; ms <= 80; ms += 5) {
    now = 0.001 * ms;
    if (ms % 10 == 0) engine.onCapture(input, 480, 1);
    if (ms <= 15) engine.onPlayback(output, 240, 2);
  }
  for (int ms = 20; ms <= 80; ms += 5) engine.onPlayback(output, 240, 2);
  CHECK(engine.health().underrunEvents.load() == 0);
  CHECK(engine.health().resyncDrops.load() == 0);
}

// 即時修音走完整的控制流程：旋律、歌曲時鐘、模式都由協定送入。
// 麥克風是固定的 226.45 Hz（A3 高 50 音分）；歌曲前 6 秒的目標是 A3，之後是 B♭3。
TEST(tune_follows_melody_clock_and_releases_when_the_song_stops) {
  for (int kind = 0; kind < 3; ++kind) {
    SimConfig c = baseConfig(SimSource::Kind::tone);
    c.source.frequency = 226.45;
    if (kind == 1) c.capture.nominalRate = 44100, c.capture.periodFrames = 441, c.capture.ppm = 300, c.capture.jitterMs = 3;
    if (kind == 2) c.playback.nominalRate = 44100, c.playback.periodFrames = 256, c.playback.jitterMs = 2;
    const double rate = c.playback.nominalRate;
    Dual d(c, sameClockMonitor(c));
    std::vector<float> rec;
    d.psim.setOutputTap([&](const float* x, std::uint32_t f, std::uint32_t ch, double) {
      for (std::uint32_t i = 0; i < f; ++i) rec.push_back(x[static_cast<std::size_t>(i) * ch]);
    });
    // 最後 sec 秒的音高（相對 A3 的音分）
    const auto cents = [&](double sec) {
      const std::size_t n = static_cast<std::size_t>(sec * rate), a = rec.size() - n;
      double first = -1, last = -1;
      int cycles = -1;
      for (std::size_t i = a + 1; i < rec.size(); ++i)
        if (rec[i - 1] < 0 && rec[i] >= 0) {
          last = static_cast<double>(i) - rec[i] / (rec[i] - rec[i - 1]);
          if (first < 0) first = last;
          ++cycles;
        }
      return 1200 * std::log2(cycles * rate / (last - first) / 220.0);
    };
    const auto tune = [&] { return d.cmd(R"("cmd":"status")").get("result")->get("tune")->get("cents")->asNumber(); };
    double t0 = 0;
    const auto clock = [&](bool playing, int melody = 5, double key = 0) {
      return d.ok(d.cmd("\"cmd\":\"tune_clock\",\"melody\":" + std::to_string(melody) + ",\"position\":" +
                        std::to_string(d.psim.now() - t0) + ",\"rate\":1,\"key\":" + std::to_string(key) +
                        ",\"playing\":" + (playing ? "true" : "false")));
    };
    const auto play = [&](double sec, double key = 0) {
      for (double t = 0; t < sec - 1e-9; t += 0.5) { CHECK(clock(true, 5, key)); d.run(0.5); }
    };
    // 分兩段送
    CHECK(d.ok(d.cmd(R"("cmd":"tune_melody","melody":5,"first":true,"last":false,"runs":[0,600,5700])")));
    CHECK(d.ok(d.cmd(R"("cmd":"tune_melody","melody":5,"first":false,"last":true,"runs":[600,2400,5800])")));
    CHECK(d.startProgram());
    d.run(8.0);  // 兩張音效卡的時脈不同時，先等校時穩定
    CHECK_NEAR(cents(0.5), 50, 1.5);
    const auto added = [&] { return d.prog.engine().tuner().latencyFrames() * 1000.0 / rate; };
    CHECK(added() == 0);
    // 沒開時送旋律與時鐘也不可以有任何改變
    t0 = d.psim.now();
    play(1.0);
    CHECK_NEAR(cents(0.5), 50, 1.5);
    CHECK(d.ok(d.cmd(R"("cmd":"set_tune","mode":"heavy")")));
    play(3.0);  // 持續有聲音：最多等 2 秒的空檔
    CHECK_NEAR(cents(0.5), 0, 4);
    CHECK_NEAR(added(), 35.0, 0.05);
    // 換到下一個音的時間要準：歌曲 6 秒處換音，前後容許 120 ms ＋ 偵測與平滑的時間
    play(1.5);
    CHECK_MSG(tune() < -40, "still on the first note, %f", tune());
    clock(true);
    d.run(6.35 - (d.psim.now() - t0));
    CHECK_MSG(tune() > 40, "on the second note, %f", tune());
    play(1.0);
    CHECK_NEAR(cents(0.5), 100, 4);
    play(1.0, -1);  // 降一個半音播放
    CHECK_NEAR(cents(0.4), 0, 4);
    CHECK(d.ok(d.cmd(R"("cmd":"set_tune","mode":"light")")));
    play(2.0);
    CHECK_NEAR(cents(0.5), 50 + 0.65 * 50, 6);
    // 比較原音：放手但延遲不變
    d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":true)");
    play(1.0);
    CHECK_NEAR(cents(0.5), 50, 1.5);
    CHECK_NEAR(added(), 35.0, 0.05);
    d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":false)");
    play(1.0);
    CHECK(tune() > 20);
    CHECK(clock(false));  // 暫停
    d.run(1.0);
    CHECK_NEAR(cents(0.5), 50, 1.5);
    play(1.0);
    CHECK(tune() > 20);
    CHECK(clock(true, 6));  // 時鐘已換歌、旋律還沒到
    d.run(1.0);
    CHECK_NEAR(cents(0.5), 50, 1.5);
    play(1.0);
    CHECK(tune() > 20);
    d.run(2.5);  // 介面沒再更新：1.5 秒後自動放手
    CHECK_NEAR(cents(0.5), 50, 1.5);
    CHECK(d.ok(d.cmd(R"("cmd":"set_tune","mode":"off")")));
    d.run(2.5);
    CHECK(added() == 0);
    CHECK(d.prog.engine().tuner().lateGrains() == 0);
    CHECK(d.mon.engine().tuner().latencyFrames() == 0);
  }
}

TEST(tune_delay_never_leaks_audio_from_before_unmute) {
  Dual d(baseConfig(SimSource::Kind::tone), sameClockMonitor(baseConfig()));
  CHECK(d.startProgram());
  d.cmd(R"("cmd":"set_tune","mode":"light")");
  d.run(1.0);
  CHECK(d.ptap.maxAbs > 0.2);
  d.cmd(R"("cmd":"mute","muted":true)");
  d.run(0.5);
  d.ptap.reset();
  d.cmd(R"("cmd":"mute","muted":false)");
  d.run(0.030);
  CHECK(d.ptap.frames > 1000 && d.ptap.maxAbs == 0.0);
  d.run(0.5);
  CHECK(d.ptap.maxAbs > 0.2);
}

TEST(tune_reversing_crossfade_does_not_replay_muted_audio) {
  Dual d(baseConfig(SimSource::Kind::tone), sameClockMonitor(baseConfig()));
  CHECK(d.startProgram());
  d.cmd(R"("cmd":"set_tune","mode":"heavy")");
  d.run(0.5);
  d.cmd(R"("cmd":"mute","muted":true)");
  d.run(0.5);
  d.cmd(R"("cmd":"set_tune","mode":"off")");
  d.run(0.050);  // mostly dry, but the wet path is still buffering
  CHECK(d.prog.engine().tuner().latencyFrames() == 0);
  CHECK(d.prog.engine().tuner().buffering());
  d.cmd(R"("cmd":"set_tune","mode":"light")");
  d.run(0.020);
  CHECK(d.prog.engine().tuner().latencyFrames() > 0);
  d.ptap.reset();
  d.cmd(R"("cmd":"mute","muted":false)");
  d.run(0.030);
  CHECK(d.ptap.frames > 1000 && d.ptap.maxAbs == 0.0);
  d.run(0.5);
  CHECK(d.ptap.maxAbs > 0.2);
}

TEST(tune_off_unmute_does_not_release_limiter_lookahead) {
  for (unsigned frames : {32u, 144u}) {
    auto e = std::make_unique<VocalEngine>();
    CHECK(e->configureDuplexProgram({48000, 1, 144}, {48000, 2, 144}));
    e->setGateFlag(kGateSafety, false);
    e->setGateFlag(kGateUser, true);
    std::vector<float> in(frames, 0.3f), out(frames * 2);
    for (unsigned i = 0; i < 4800; i += frames) CHECK(e->onDuplex(in.data(), 1, out.data(), 2, frames));
    CHECK(e->gateClosed());
    CHECK(e->health().preGatePeak.load() > 0.2f);
    e->setGateFlag(kGateUser, false);
    std::fill(in.begin(), in.end(), 0.0f);
    for (int i = 0; i < 5; ++i) {
      CHECK(e->onDuplex(in.data(), 1, out.data(), 2, frames));
      CHECK(std::all_of(out.begin(), out.end(), [](float x) { return x == 0.0f; }));
    }
    std::fill(in.begin(), in.end(), 0.3f);
    for (unsigned i = 0; i < 4800; i += frames) CHECK(e->onDuplex(in.data(), 1, out.data(), 2, frames));
    CHECK(out.back() > 0.2f);
  }
}

TEST(tune_split_stream_does_not_queue_muted_capture) {
  for (bool heavy : {false, true}) {
    auto e = std::make_unique<VocalEngine>();
    double now = 0.0;
    e->setClock([](void* p) noexcept { return *static_cast<double*>(p); }, &now);
    if (heavy) e->tuner().setMode(es::dsp::TuneMode::Heavy);
    e->configure({48000, 1, 480}, {48000, 2, 240});
    e->setGateFlag(kGateSafety, false);
    e->setGateFlag(kGateUser, true);
    float input[480], out[480];
    float residual = 0, live = 0;
    for (int frame = 240; frame <= 48000; frame += 240) {
      now = frame / 48000.0;
      if (frame % 480 == 0) {
        // A whole packet enters the capture queue immediately before unmuting.
        std::fill_n(input, 480, frame <= 28800 || frame > 38400 ? 0.3f : 0.0f);
        e->onCapture(input, 480, 1);
      }
      if (frame == 28800) {
        CHECK(e->gateClosed());
        CHECK(e->health().inputPeak.load() > 0.2f);
        e->setGateFlag(kGateUser, false);
      }
      e->onPlayback(out, 240, 2);
      for (float v : out) {
        if (frame >= 28800 && frame <= 38400) residual = std::max(residual, std::abs(v));
        if (frame > 43200) live = std::max(live, std::abs(v));
      }
    }
    CHECK(residual == 0.0f);
    CHECK(live > 0.2f);
    CHECK(e->health().underrunEvents.load() == 0);
  }
}

TEST(tune_rejects_bad_requests) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  const auto extras = d.cmd(R"("cmd":"set_tune","mode":"heavy","harmony":"lower","focus":true)");
  CHECK(d.ok(extras));
  CHECK(extras.get("result")->get("harmony")->asString() == "lower");
  CHECK(extras.get("result")->get("focus")->asBool());
  CHECK(d.ok(d.cmd(R"("cmd":"tune_clock","melody":5,"majorPc":11)")));
  for (const char* bad : {R"("cmd":"set_tune")", R"("cmd":"set_tune","mode":"max")", R"("cmd":"tune_melody","melody":0,"runs":[])",
                          R"("cmd":"set_tune","mode":"heavy","focus":1)", R"("cmd":"set_tune","mode":"light","harmony":"max")",
                          R"("cmd":"tune_clock","melody":5,"majorPc":-2)", R"("cmd":"tune_clock","melody":5,"majorPc":12)",
                          R"("cmd":"tune_clock","melody":5,"majorPc":1.1)", R"("cmd":"tune_clock","melody":5,"majorPc":null)",
                          R"("cmd":"tune_melody","melody":1)", R"("cmd":"tune_melody","melody":1,"runs":[0,5])",
                          R"("cmd":"tune_melody","melody":1,"runs":[10,5,6000,12,5,6000])", R"("cmd":"tune_melody","melody":1,"runs":[0,5,0])",
                          R"("cmd":"tune_melody","melody":1,"runs":[0,900000,6000])", R"("cmd":"tune_melody","melody":1,"runs":["a",5,6000])",
                          R"("cmd":"tune_clock")", R"("cmd":"tune_clock","melody":1,"rate":0,"playing":true)",
                          R"("cmd":"tune_clock","melody":1,"key":99,"playing":true)", R"("cmd":"tune_clock","melody":-1)"})
    CHECK_MSG(d.code(d.cmd(bad)) == "bad_request", "%s", bad);
  const auto legacy = d.cmd(R"("cmd":"set_tune","mode":"light")");
  CHECK(legacy.get("result")->get("harmony")->asString() == "off");
  CHECK(!legacy.get("result")->get("focus")->asBool());
  CHECK(d.code(d.cmd(R"("cmd":"tune_melody","melody":3,"first":false,"last":true,"runs":[0,5,6000])")) == "invalid_state");
  const Json hello = d.cmd(R"("cmd":"hello","protocol":1)");
  bool found = false;
  for (const auto& f : hello.get("result")->get("features")->items()) found = found || f.asString() == "tune";
  CHECK(found);
}

TEST(preset_switching_is_click_free) {
  // 參考：每個預設組各自連續跑時的最大樣本差分
  double refDiff = 0.0;
  for (const char* id : {"speech", "singing", "singing_heavy_reverb"}) {
    Dual d(baseConfig(), sameClockMonitor(baseConfig()));
    d.cmd(std::string("\"cmd\":\"apply_preset\",\"preset\":\"") + id + "\"");
    d.startProgram();
    d.run(1.5);
    d.ptap.reset();
    d.run(3.0);
    refDiff = std::max(refDiff, d.ptap.maxDiff);
  }
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"speech")");
  d.startProgram();
  d.run(1.5);
  d.ptap.reset();
  // 內建三組結構相同（只更新參數）；"custom" 是少了齒音抑制的唱歌（結構不同 → 暖機＋交叉淡化交換）
  std::string custom;
  for (const auto& b : builtinPresets())
    if (b.id == "singing") custom = b.text;
  {
    const auto a = custom.find("{\"type\": \"deesser\"");
    const auto e = custom.find('\n', a);
    CHECK(a != std::string::npos && e != std::string::npos);
    custom.erase(a, e - a + 1);
  }
  const char* seq[] = {"singing", "custom", "singing_heavy_reverb", "speech", "custom", "singing_heavy_reverb", "singing", "speech"};
  std::uint64_t swapsBefore = d.prog.engine().fx().swapsCompleted();
  for (int round = 0; round < 5; ++round)
    for (const char* id : seq) {
      if (std::string(id) == "custom") CHECK(d.ok(d.cmd("\"cmd\":\"apply_preset\",\"presetId\":\"custom\",\"preset\":" + custom)));
      else CHECK(d.ok(d.cmd(std::string("\"cmd\":\"apply_preset\",\"preset\":\"") + id + "\"")));
      d.run(0.337);
    }
  d.run(0.5);
  std::printf("  preset switching: max |dx| %.4f vs continuous %.4f; swaps %llu\n", d.ptap.maxDiff, refDiff,
              static_cast<unsigned long long>(d.prog.engine().fx().swapsCompleted() - swapsBefore));
  CHECK(!d.ptap.nonFinite);
  CHECK_MSG(d.ptap.maxDiff <= refDiff * 1.25 + 1e-3, "%f vs %f", d.ptap.maxDiff, refDiff);
  CHECK(d.ptap.zeroBlocks == 0);  // 同結構交換沒有空檔
  CHECK(d.prog.engine().fx().swapsCompleted() - swapsBefore >= 15);
  CHECK(d.prog.state() == RunState::running);
}

TEST(extra_lookahead_and_listen_guard_leave_monitor_and_final_limiter_untouched) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  CHECK(d.ok(d.cmd(R"("cmd":"apply_preset","preset":"singing")")));
  CHECK(d.startProgram());
  CHECK(d.startMonitor());
  d.run(0.5);
  const int li = effectIndex(d, "limiter"), di = effectIndex(d, "deesser");
  CHECK(li >= 0 && di >= 0);
  const auto edit = [](int index) { return "\"cmd\":\"set_effect\",\"index\":" + std::to_string(index) + ",\"params\":"; };
  CHECK(!d.ok(d.cmd(edit(di) + R"({"listen":true})")));
  CHECK(!d.ok(d.cmd(R"("cmd":"apply_preset","preset":{"format":"elitesand-vocal-chain","version":1,"name":"test","chain":[{"type":"deesser","listen":true}]})")));
  for (int ms : {2, 5, 0}) {
    CHECK(d.ok(d.cmd(edit(li) + "{\"preLookaheadMs\":" + std::to_string(ms) + "}")));
    d.run(0.4);
    CHECK(d.prog.engine().fx().latencyFrames() == (ms ? ms * 48 + 8 : 0));
    CHECK(d.prog.engine().finalLimiterLatencyFrames() == 80);
    CHECK(d.mon.engine().fx().latencyFrames() == 0);
    CHECK(!d.ptap.nonFinite && !d.mtap.nonFinite);
  }
}

TEST(reverb_releases_on_structural_switch_without_wetting_speech) {
  auto render = [](bool speak, bool delayed) {
    FxHost host;
    host.prepare({48000.0, 240, 1});
    es::dsp::Preset initial;
    es::dsp::EffectSpec room;
    room.type = es::dsp::EffectType::Reverb;
    room.reverb.mix = 0.4f;
    initial.chain.push_back(room);
    std::string err;
    auto old = FxHost::build(initial, false, &err);
    CHECK(host.swap(old, false));
    std::vector<float> audio(48000, 0.0f);
    audio[0] = 0.5f;
    for (int i = 0; i < 48000; i += 240) {
      if (i == 4800) {
        room.reverb.tailOnly = true;
        auto& active = host.current()->chain;
        CHECK(active.setEffectParams(0, room));
        es::dsp::EffectSpec extra;
        extra.type = delayed ? es::dsp::EffectType::Saturation : es::dsp::EffectType::Gate;
        extra.setEnabled(false);
        es::dsp::Preset target;
        target.chain = {extra, room};
        auto next = FxHost::build(target, false, &err);
        CHECK(host.swap(next, true));
      }
      if (speak && i == 6000) audio[6000] = 0.25f;
      float* x[] = {audio.data() + i};
      host.process(x, 1, 240, nullptr);
    }
    return audio;
  };
  for (bool delayed : {false, true}) {
    auto quiet = render(false, delayed), talk = render(true, delayed);
    double energy = 0, err = 0;
    for (std::size_t i = 16800; i < quiet.size(); ++i) {
      energy += quiet[i] * quiet[i];
      err = std::max(err, static_cast<double>(std::fabs(quiet[i] - talk[i])));
    }
    CHECK(energy > 1e-7 && err < 1e-6);
  }
}

TEST(structural_swap_denoiser_reports_latency_and_is_click_free) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"singing")");
  d.startProgram();
  d.run(1.5);
  const int di = effectIndex(d, "denoise");
  CHECK(di >= 0);
  d.ptap.reset();
  const double before = d.prog.engine().processingLatencyMs();
  CHECK(d.ok(d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(di) + ",\"enabled\":true")));
  d.run(0.5);
  CHECK(d.prog.engine().fx().latencyFrames() == 512);
  CHECK(d.sawEvent("latency_changed"));
  const double after = d.prog.engine().processingLatencyMs();
  CHECK_MSG(std::fabs((after - before) - 512.0 / 48.0) < 2.0, "latency %f -> %f", before, after);
  // 監聽的鏈不含降噪：延遲不變
  Json fx = d.cmd(R"("cmd":"get_fx")");
  CHECK(fx.get("result")->get("programLatency")->get("chainFrames")->asNumber() == 512);
  // 關掉 → 回到 0；來回切 10 次
  for (int i = 0; i < 10; ++i) {
    d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(di) + ",\"enabled\":" + (i % 2 ? "true" : "false"));
    d.run(0.25);
  }
  d.run(0.5);
  CHECK(d.prog.engine().fx().latencyFrames() == 512);
  d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(di) + ",\"enabled\":false");
  d.run(0.5);
  CHECK(d.prog.engine().fx().latencyFrames() == 0);
  std::printf("  denoiser structural swaps: max |dx| %.4f, zero blocks %llu (dip = 20 ms per swap)\n", d.ptap.maxDiff,
              static_cast<unsigned long long>(d.ptap.zeroBlocks));
  CHECK(!d.ptap.nonFinite);
  CHECK(d.ptap.maxDiff < 0.25);
  CHECK(d.prog.state() == RunState::running);
}

TEST(structural_swap_correctness_bypass_dry_is_latency_aligned) {
  // 整鏈旁通＋降噪開啟：輸出 = 輸入延遲 512 樣本（加最後一級 80），與純正弦比對相位
  SimConfig c = baseConfig(SimSource::Kind::tone);
  c.source.frequency = 375.0;  // 48000/375 = 128 樣本一個週期
  Dual d(c, sameClockMonitor(c));
  d.cmd(R"("cmd":"apply_preset","preset":"singing")");
  d.startProgram();
  const int di = effectIndex(d, "denoise");
  d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":true)");
  d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(di) + ",\"enabled\":true");
  d.run(1.0);
  CHECK(d.prog.engine().fx().latencyFrames() == 512);
  d.ptap.reset();
  d.run(1.0);
  CHECK_NEAR(d.ptap.rms(), 0.3 / std::sqrt(2.0), 0.005);  // 乾聲電平不變（延遲線沒有疊加或掉樣本）
  CHECK(d.ptap.maxDiff < 0.3 * 2 * 3.1416 / 128 * 1.05);  // 純正弦：沒有任何跳點
}

TEST(monitor_defaults_to_exact_silence) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"singing")");
  CHECK(d.startProgram());
  CHECK(d.startMonitor());
  d.run(2.0);
  CHECK(d.mon.state() == RunState::running);
  CHECK(d.mtap.frames > 0);
  CHECK(d.mtap.maxAbs == 0.0);  // 三個音量預設都是 0
  CHECK(d.mon.engine().directMode());  // 同一個時鐘、同取樣率：直接模式
  // start_monitor 需要 program 先啟動
  Dual d2(baseConfig(), sameClockMonitor(baseConfig()));
  d2.cmd(R"("cmd":"select_monitor","output":"sim:headphones")");
  CHECK(d2.code(d2.cmd(R"("cmd":"start_monitor")")) == "invalid_state");
}

TEST(dry_monitor_skips_effects_without_changing_program_or_replaying_tails) {
  auto pc = baseConfig(SimSource::Kind::tone);
  auto mc = sameClockMonitor(pc);
  mc.capture.periodFrames = mc.playback.periodFrames = 32;
  Dual d(pc, mc), reference(pc, mc);
  std::vector<float> program, expected;
  auto record = [](std::vector<float>& samples) {
    return [&samples](const float* x, std::uint32_t n, std::uint32_t ch, double) {
      samples.insert(samples.end(), x, x + n * ch);
    };
  };
  d.psim.setOutputTap(record(program));
  reference.psim.setOutputTap(record(expected));
  for (auto* host : {&d, &reference}) {
    CHECK(host->ok(host->cmd(R"("cmd":"apply_preset","preset":"singing_heavy_reverb")")));
    CHECK(host->startProgram());
  }
  auto run = [&](double t) { d.run(t); reference.run(t); };
  const auto dry = R"("cmd":"set_monitor_mix","dry":0.25,"processed":0,"wet":0)";
  const auto mixed = R"("cmd":"set_monitor_mix","dry":0,"processed":0.25,"wet":0.1)";
  CHECK(d.ok(d.cmd(dry)));
  CHECK(d.startMonitor());
  run(0.3);
  d.mtap.reset();
  run(0.2);
  CHECK(d.mon.engine().monitorFxIdle());
  CHECK_NEAR(d.mtap.rms(), 0.25 * 0.3 / std::sqrt(2.0), 0.001);
  CHECK(d.ok(d.cmd(mixed)));
  run(0.5);
  CHECK(!d.mon.engine().monitorFxIdle());
  CHECK(d.ok(d.cmd(dry)));
  run(0.01);
  CHECK(!d.mon.engine().monitorFxIdle());  // 30 ms ramp still audible
  run(0.1);
  CHECK(d.mon.engine().monitorFxIdle());
  CHECK(!d.mtap.nonFinite && d.mtap.zeroBlocks == 0);
  CHECK(!program.empty() && program == expected);
  CHECK(!d.prog.engine().fx().chainBypassed());
  CHECK(d.prog.engine().finalLimiterLatencyFrames() == 80);

  // Sanitized silence only on the monitor input. A frozen reverb would
  // replay the previous tone when the wet send wakes up.
  d.msim.injectNaN(48000);
  run(0.1);
  d.mtap.reset();
  CHECK(d.ok(d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":0,"wet":1)")));
  run(0.4);
  CHECK(!d.mon.engine().monitorFxIdle());
  CHECK(!d.mtap.nonFinite && d.mtap.maxAbs < 1e-6);
  run(1);
  CHECK(d.mtap.maxAbs > 0.001);
  CHECK(program == expected);
  CHECK(d.mon.engine().health().underrunEvents.load() == 0);
  CHECK(d.ok(d.cmd(dry)));
  CHECK(d.ok(d.cmd(R"("cmd":"mute","muted":true)")));
  run(0.1);
  d.mtap.reset();
  run(0.1);
  CHECK(d.mon.engine().monitorFxIdle() && d.mtap.maxAbs == 0.0);
}

TEST(busy_live_fx_swap_leaves_rejected_bundle_unprepared_until_retry) {
  FxHost host;
  host.prepare({48000, 480, 2});
  const auto preset = es::dsp::loadPresetFromString(builtinPresets().back().text);
  CHECK(preset.ok);
  std::string error;
  auto first = FxHost::build(preset.preset, false, &error);
  CHECK(first && host.swap(first, false));
  auto second = FxHost::build(preset.preset, false, &error);
  CHECK(second && host.swap(second, true));
  float left[480]{}, right[480]{};
  float* io[] = {left, right};
  int rejected = 0, preparedOnReject = 0;
  std::unique_ptr<FxBundle> retry;
  for (int i = 0; i < 12; ++i) {
    retry = FxHost::build(preset.preset, false, &error);
    auto* id = retry.get();
    CHECK(id && !id->prepared);
    CHECK(!host.swap(retry, true) && retry.get() == id);
    ++rejected;
    if (retry->prepared) ++preparedOnReject;
    host.process(io, 2, 480, nullptr);
  }
  for (int i = 0; i < 32; ++i) host.process(io, 2, 480, nullptr);
  auto* last = retry.get();
  CHECK(host.swap(retry, true) && !retry && host.current() == last && last->prepared);
  for (int i = 0; i < 32; ++i) host.process(io, 2, 480, nullptr);
  host.collect();
  CHECK(!host.busy());
  CHECK_MSG(rejected == 12 && preparedOnReject == 0,
            "prepared %d of %d rejected live bundles", preparedOnReject, rejected);
}

TEST(dry_monitor_accepts_pending_and_mid_fade_chain_swaps) {
  FxHost host;
  host.prepare({48000, 480, 1});
  const auto preset = es::dsp::loadPresetFromString(builtinPresets().front().text);
  CHECK(preset.ok);
  std::string error;
  float samples[480]{};
  float* io[] = {samples};
  for (int blocks : {0, 3, 16, 0}) {
    auto bundle = FxHost::build(preset.preset, true, &error);
    CHECK(host.swap(bundle, true));
    const auto before = host.swapsCompleted();
    for (int i = 0; i < blocks; ++i) host.process(io, 1, 480, nullptr);
    host.skipSilentMonitor();
    host.collect();
    CHECK(!host.busy());
    CHECK(host.swapsCompleted() == before + 1);
  }
}

TEST(monitor_wet_only_never_leaks_dry) {
  Dual d(baseConfig(SimSource::Kind::tone), sameClockMonitor(baseConfig(SimSource::Kind::tone)));
  d.cmd(R"("cmd":"apply_preset","preset":"singing_heavy_reverb")");
  d.startProgram();
  d.startMonitor();
  d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":0,"wet":1)");
  d.run(2.0);
  d.mtap.reset();
  d.run(1.0);
  const double wetRms = d.mtap.rms();
  CHECK_MSG(wetRms > 0.005, "wet rms %f", wetRms);
  // 關掉殘響：只送殘響的監聽必須變成精確的 0（不能變成乾聲）
  const int ri = effectIndex(d, "reverb");
  d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(ri) + ",\"enabled\":false");
  d.run(1.0);
  d.mtap.reset();
  d.run(1.0);
  CHECK_MSG(d.mtap.maxAbs == 0.0, "leak %g", d.mtap.maxAbs);
  // 整鏈旁通也讓只送殘響歸零
  d.cmd("\"cmd\":\"set_effect_enabled\",\"index\":" + std::to_string(ri) + ",\"enabled\":true");
  d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":true)");
  d.run(1.0);
  d.mtap.reset();
  d.run(1.0);
  CHECK(d.mtap.maxAbs == 0.0);
  // 乾聲／處理後
  d.cmd(R"("cmd":"set_bypass","target":"chain","bypass":false)");
  d.cmd(R"("cmd":"set_monitor_mix","dry":1,"processed":0,"wet":0)");
  d.run(1.0);
  d.mtap.reset();
  d.run(1.0);
  CHECK_NEAR(d.mtap.rms(), 0.3 / std::sqrt(2.0), 0.01);
  // 監聽的延遲（模擬：輸入／輸出都是 10 ms 週期）
  Json st = d.cmd(R"("cmd":"status")");
  const Json* lat = st.get("result")->get("monitor")->get("latency");
  std::printf("  monitor latency (sim, 10 ms periods, same clock): buffer %.2f ms + device %.2f ms = %.2f ms\n",
              lat->get("bufferMs")->asNumber(), lat->get("deviceEstimateMs")->asNumber(),
              lat->get("totalEstimateMs")->asNumber());
  CHECK_NEAR(lat->get("bufferMs")->asNumber(), 9.7, 0.05);
}

TEST(monitor_follows_program_mute_and_confirm) {
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  d.cmd(R"("cmd":"apply_preset","preset":"singing")");
  d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":1,"wet":0)");
  d.startProgram(false);
  d.startMonitor();
  d.run(1.0);
  CHECK(d.mtap.maxAbs == 0.0);  // program 還在等確認：監聽也不出聲
  d.cmd("\"cmd\":\"confirm_unmute\",\"generation\":" + std::to_string(d.prog.generation()));
  d.run(1.0);
  CHECK(d.mtap.maxAbs > 0.05);
  d.cmd(R"("cmd":"mute","muted":true)");
  d.run(0.2);
  d.mtap.reset();
  d.run(1.0);
  CHECK(d.mtap.maxAbs == 0.0);
  d.cmd(R"("cmd":"mute","muted":false)");
  d.run(1.0);
  CHECK(d.mtap.maxAbs > 0.05);
  // program 故障 → 監聽一起停，重啟後兩者都靜音
  d.psim.injectPlaybackLost();
  d.run(1.0);
  CHECK(d.prog.state() == RunState::fault);
  CHECK(d.mon.state() == RunState::stopped);
  CHECK(d.sawEvent("fault"));
}

TEST(monitor_faults_never_touch_program) {
  struct Kind {
    const char* name;
    std::function<void(Dual&)> inject;
  } kinds[] = {
      {"monitor_output_lost", [](Dual& d) { d.msim.injectPlaybackLost(); }},
      {"monitor_input_lost", [](Dual& d) { d.msim.injectCaptureLost(); }},
      {"monitor_output_stall", [](Dual& d) { d.msim.stallPlayback(2.0); }},
      {"monitor_input_silent_stop", [](Dual& d) { d.msim.injectSilentCaptureStop(); }},
      {"monitor_late_output", [](Dual& d) { for (int i = 0; i < 12; ++i) { d.msim.delayNextPlayback(40); d.run(0.05); } }},
  };
  const int runs = static_cast<int>(envSeconds("ES_MONITOR_FAULT_RUNS", 20));
  int total = 0;
  for (const auto& k : kinds) {
    for (int r = 0; r < runs; ++r) {
      SimConfig pc = baseConfig();
      pc.seed = 100 + static_cast<std::uint64_t>(r);
      pc.playback.ppm = 60;
      Dual d(pc, sameClockMonitor(pc));
      d.cmd(R"("cmd":"apply_preset","preset":"singing")");
      d.startProgram();
      d.startMonitor();
      d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":0.5,"wet":0.5)");
      d.run(1.0 + 0.01 * r);
      const auto& ph = d.prog.engine().health();
      const auto xBefore = ph.underrunEvents.load() + ph.overflowEvents.load() + ph.resyncDrops.load();
      d.ptap.reset();
      k.inject(d);
      d.run(2.0);
      const auto xAfter = ph.underrunEvents.load() + ph.overflowEvents.load() + ph.resyncDrops.load();
      CHECK_MSG(d.prog.state() == RunState::running, "%s run %d", k.name, r);
      CHECK_MSG(xAfter == xBefore, "%s run %d: program xruns %llu", k.name, r,
                static_cast<unsigned long long>(xAfter - xBefore));
      CHECK_MSG(d.ptap.zeroBlocks == 0, "%s run %d: program zero blocks", k.name, r);
      CHECK_MSG(!d.prog.awaitingConfirm(), "%s run %d: program re-muted", k.name, r);
      const bool monitorDown = d.mon.state() == RunState::fault || d.mon.state() == RunState::stopped;
      const bool expectsFault = std::string(k.name) != "monitor_late_output";
      if (expectsFault) CHECK_MSG(monitorDown, "%s run %d: monitor state %s", k.name, r, runStateName(d.mon.state()));
      ++total;
    }
  }
  std::printf("  monitor fault injection: %d runs, program unaffected in all\n", total);
}

TEST(sub_ms_monitor_p99_with_three_output_periods) {
  // SimBackend models two output periods. Budget one more period here for
  // miniaudio's normal three-period estimate, sampling every output callback.
  struct Case { int rate, frames; double jitterMs, ppm, budgetMs; };
  for (auto c : {Case{48000, 16, 0.05, 0, 3}, Case{96000, 32, 0.15, 0, 3},
                 Case{48000, 32, 0.15, 100, 5}, Case{48000, 32, 0.15, -100, 5}}) {
    auto pc = baseConfig(SimSource::Kind::tone);
    pc.capture.nominalRate = c.rate;
    pc.capture.periodFrames = c.rate / 100;
    auto mc = sameClockMonitor(pc);
    mc.capture.periodFrames = mc.playback.periodFrames = c.frames;
    mc.capture.jitterMs = mc.playback.jitterMs = c.jitterMs;
    mc.playback.ppm = c.ppm;
    Dual d(pc, mc);
    CHECK(d.ok(d.cmd(R"("cmd":"apply_preset","preset":"singing")")));
    CHECK(d.startProgram());
    CHECK(d.startMonitor());
    CHECK(d.ok(d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":1,"wet":0)")));
    d.run(0.25);
    std::vector<double> latency;
    const double deviceMs = d.mon.deviceLatencyEstimateMs() + 1000.0 * c.frames / c.rate;
    d.mtap.reset();
    d.msim.setOutputTap([&](const float* x, std::uint32_t n, std::uint32_t ch, double) {
      d.mtap.add(x, n, ch);
      latency.push_back(deviceMs + d.mon.engine().processingLatencyMs());
    });
    d.run(10);
    d.msim.setOutputTap({});
    const auto& h = d.mon.engine().health();
    CHECK(d.mon.state() == RunState::running && d.prog.state() == RunState::running);
    CHECK(!d.mtap.nonFinite && d.mtap.rms() > 0.01 && d.mtap.zeroBlocks == 0);
    CHECK(h.underrunEvents.load() == 0 && h.overflowEvents.load() == 0 && h.resyncDrops.load() == 0);
    CHECK(latency.size() >= 14000);
    if (latency.empty()) continue;
    std::sort(latency.begin(), latency.end());
    const auto p99 = latency[latency.size() * 99 / 100];
    std::printf("  %d Hz / %d frames, %+.0f ppm, %.2f ms jitter: p99 %.3f ms, max %.3f ms\n",
                c.rate, c.frames, c.ppm, c.jitterMs, p99, latency.back());
    CHECK(p99 < c.budgetMs);
  }
}

TEST(short_monitor_tracks_independent_clocks_from_startup) {
  for (double ppm : {100.0, -100.0, 300.0, -300.0}) {
    SimConfig pc = baseConfig(SimSource::Kind::tone);
    SimConfig mc = sameClockMonitor(pc);
    mc.capture.periodFrames = mc.playback.periodFrames = ppm > 0 ? 64 : 96;
    mc.capture.jitterMs = mc.playback.jitterMs = 0.15;
    mc.playback.ppm = ppm;
    Dual d(pc, mc);
    CHECK(d.ok(d.cmd(R"("cmd":"apply_preset","preset":"singing")")));
    CHECK(d.startProgram());
    CHECK(d.startMonitor());
    CHECK(d.ok(d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":1,"wet":0)")));
    d.run(0.3);
    d.mtap.reset();
    d.run(20.0);
    const auto& h = d.mon.engine().health();
    CHECK(!d.mon.engine().directMode());
    CHECK(d.mon.state() == RunState::running && d.prog.state() == RunState::running);
    CHECK(h.underrunEvents.load() == 0 && h.overflowEvents.load() == 0);
    CHECK(h.resyncDrops.load() == 0 && h.directSlips.load() == 0);
    CHECK(!d.mtap.nonFinite && d.mtap.rms() > 0.01 && d.mtap.zeroBlocks == 0);
    CHECK(d.prog.engine().health().underrunEvents.load() == 0);
    CHECK(d.prog.engine().finalLimiterLatencyFrames() == 80);
  }
}

TEST(two_outputs_each_with_own_clock_soak) {
  const double minutes = envSeconds("ES_DUAL_SOAK_MINUTES", 10.0);
  struct Case {
    const char* name;
    double progPpm, monRate, monPpm;
    bool sameClock;
    std::uint32_t monPeriod;  // 監聽兩端的週期（frames）；128 = 模擬共享模式低延遲
  } cases[] = {
      {"program +120 ppm, monitor same clock as mic", 120, 48000, 0, true, 480},
      {"program +120 ppm, monitor same clock, 128-frame periods", 120, 48000, 0, true, 128},
      {"program -250 ppm, monitor 44.1 kHz +300 ppm", -250, 44100, 300, false, 0},
      {"program +40 ppm, monitor 48 kHz -180 ppm (different device)", 40, 48000, -180, false, 0},
  };
  for (const auto& c : cases) {
    SimConfig pc = baseConfig();
    pc.capture.ppm = 15;
    pc.capture.jitterMs = 1.0;
    pc.playback.ppm = c.progPpm;
    pc.playback.jitterMs = 2.0;
    SimConfig mc = sameClockMonitor(pc);
    if (c.monPeriod && c.monPeriod != 480) {
      mc.capture.periodFrames = mc.playback.periodFrames = c.monPeriod;
      mc.capture.jitterMs = mc.playback.jitterMs = 0.3;
    }
    if (!c.sameClock) {
      mc.playback.nominalRate = c.monRate;
      mc.playback.periodFrames = static_cast<std::uint32_t>(c.monRate / 100);
      mc.playback.ppm = c.monPpm;
      mc.playback.jitterMs = 1.5;
    }
    Dual d(pc, mc);
    d.cmd(R"("cmd":"apply_preset","preset":"singing")");
    d.startProgram();
    d.startMonitor();
    d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":1,"wet":1)");
    d.run(45.0);  // 鎖定期
    const auto& ph = d.prog.engine().health();
    const auto& mh = d.mon.engine().health();
    auto xr = [](const HealthCounters& h) {
      return h.underrunEvents.load() + h.overflowEvents.load() + h.resyncDrops.load();
    };
    const auto p0 = xr(ph), m0 = xr(mh), s0 = mh.directSlips.load();
    d.ptap.reset();
    d.mtap.reset();
    d.run(minutes * 60.0);
    const auto pX = xr(ph) - p0, mX = xr(mh) - m0, slips = mh.directSlips.load() - s0;
    std::printf("  %s: %.0f min, program xruns %llu (drift est %+.1f ppm), monitor xruns %llu, %s, monitor engine buffer %.2f ms\n",
                c.name, minutes, static_cast<unsigned long long>(pX), ph.driftEstimate.load() * 1e6,
                static_cast<unsigned long long>(mX),
                d.mon.engine().directMode() ? ("direct mode, slips " + std::to_string(slips)).c_str()
                                            : ("resampler, drift est " + std::to_string(mh.driftEstimate.load() * 1e6) + " ppm").c_str(),
                d.mon.engine().processingLatencyMs());
    CHECK(pX == 0);
    CHECK(mX == 0);
    CHECK(d.prog.state() == RunState::running && d.mon.state() == RunState::running);
    CHECK(d.ptap.zeroBlocks == 0 && d.mtap.zeroBlocks == 0);
    if (c.sameClock) {
      CHECK(m0 == 0);
      CHECK(d.mon.engine().directMode());
      CHECK_MSG(slips <= 2, "slips %llu", static_cast<unsigned long long>(slips));
      CHECK(mh.directFallbacks.load() == 0);
    } else if (c.monRate == pc.capture.nominalRate) {
      // 同取樣率但不同時鐘：直接模式偵測到後改走重採樣，只發生一次
      CHECK(!d.mon.engine().directMode());
      CHECK(mh.directFallbacks.load() == 1);
    }
  }
}

TEST(settings_round_trip_loads_stopped_and_muted) {
  const std::string path = "es-test-lab-settings.json";
  std::remove(path.c_str());
  {
    Dual d(baseConfig(), sameClockMonitor(baseConfig()));
    d.proto.setSettingsPath(path);
    d.cmd(R"("cmd":"select_devices","input":"sim:capture","output":"sim:playback")");
    d.cmd(R"("cmd":"apply_preset","preset":"singing_heavy_reverb")");
    const int ci = effectIndex(d, "compressor");
    d.cmd("\"cmd\":\"set_effect\",\"index\":" + std::to_string(ci) + ",\"params\":{\"ratio\":4.5}");
    d.cmd(R"("cmd":"select_monitor","output":"sim:headphones")");
    d.cmd(R"("cmd":"set_monitor_mix","dry":0,"processed":0,"wet":0.7)");
    d.cmd(R"("cmd":"set_input_gain","db":-3)");
    d.cmd(R"("cmd":"set_ui_state","ui":{"scenario":"usb_mic_jack"})");
    CHECK(d.ok(d.cmd(R"("cmd":"save_settings")")));
  }
  Dual d(baseConfig(), sameClockMonitor(baseConfig()));
  d.proto.setSettingsPath(path);
  std::string err;
  std::vector<std::string> w;
  CHECK(d.proto.loadSettings(err, w));
  CHECK(d.prog.state() == RunState::stopped);
  CHECK(d.prog.inputId() == "sim:capture" && d.prog.outputId() == "sim:playback");
  Json st = d.cmd(R"("cmd":"status")");
  const Json* r = st.get("result");
  CHECK(r->get("fx")->get("preset")->asString() == "singing_heavy_reverb");
  CHECK(r->get("fx")->get("modified")->asBool() == false);
  CHECK_NEAR(r->get("fx")->get("inputGainDb")->asNumber(), -3.0, 1e-6);
  CHECK_NEAR(r->get("monitor")->get("mix")->get("wet")->asNumber(), 0.7, 1e-6);
  const int ci = effectIndex(d, "compressor");
  Json fx = d.cmd(R"("cmd":"get_fx")");
  CHECK_NEAR(fx.get("result")->get("effects")->items()[static_cast<std::size_t>(ci)].get("params")->get("ratio")->asNumber(), 4.5, 1e-6);
  CHECK(d.cmd(R"("cmd":"get_settings")").get("result")->get("ui")->get("scenario")->asString() == "usb_mic_jack");
  // 載入設定不會啟動；啟動後仍然靜音直到確認
  d.cmd(R"("cmd":"start")");
  d.run(1.0);
  CHECK(d.prog.awaitingConfirm());
  CHECK(d.ptap.maxAbs == 0.0);
  // 壞檔：拒絕、不當掉
  std::string e2;
  writeFileAtomic(path, "{\"version\":1,\"fx\":{\"preset\":{\"chain\":5}}}", e2);
  Dual d3(baseConfig(), sameClockMonitor(baseConfig()));
  d3.proto.setSettingsPath(path);
  w.clear();
  d3.proto.loadSettings(err, w);
  CHECK(!w.empty());
  writeFileAtomic(path, "garbage", e2);
  CHECK(!d3.proto.loadSettings(err, w));
  std::remove(path.c_str());
}

int main() { return es_test::runAll("engine-integration"); }
