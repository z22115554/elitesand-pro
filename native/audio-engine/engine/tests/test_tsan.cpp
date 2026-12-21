// SPDX-License-Identifier: MPL-2.0
// 無鎖結構與跨執行緒交接的壓力測試，設計給 ThreadSanitizer 建置執行：
//  - SpscRing：生產者／消費者各一條執行緒，序號檢查不遺失、不重複、不亂序
//  - 引擎：模擬後端以真實執行緒（加速 8 倍）跑輸入與輸出回呼，控制執行緒同時大量
//    改參數、旁通、靜音、讀健康資訊與音量表、注入故障與重啟
#include <array>
#include <atomic>
#include <cmath>
#include <chrono>
#include <cstdint>
#include <random>
#include <thread>

#include "device_sim.h"
#include "mix_preview.h"
#include "protocol.h"
#include "rig.h"
#include "spsc.h"
#include "test_util.h"

using namespace es::engine;
using namespace es_test;

// Playback owns the active render, while control replaces it and cancels
// an in-flight render. Exercise actual simultaneous callback access as well
// as the deterministic sample/position assertions in test_mix_preview.cpp.
TEST(preview_loop_while_control_replaces_and_clears_tones) {
  MixPreview preview;
  std::array<float,240> dry;
  dry.fill(.2f);
  CHECK(preview.recordDry(48000,1));
  for (int i=0;i<1000;++i) preview.capture(dry.data(),240,1,dry.data());
  preview.service(true);
  CHECK(preview.hasTake());
  std::atomic<bool> done{false};
  bool valid=true;
  unsigned heard=0;
  std::thread phones([&] {
    std::array<float,288> mix;
    while (!done) {
      mix.fill(.02f);
      preview.play(mix.data(),144,2,.25f);
      for (float v:mix) {
        if (!std::isfinite(v) || std::abs(v)>.25f) valid=false;
        if (v>.021f) ++heard;
      }
      std::this_thread::sleep_for(std::chrono::microseconds(250));
    }
  });
  auto settle=[&] {
    const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(10);
    do {
      preview.service(true);
      if (!preview.updating()) return true;
      std::this_thread::sleep_for(std::chrono::milliseconds(1));
    } while (std::chrono::steady_clock::now()<deadline);
    return false;
  };
  CHECK(preview.replay(48000,"",0,{},"",true));
  CHECK(settle());
  for (int n=0;n<4;++n) {
    for (int i=0;i<16;++i) {
      CHECK(preview.update("",static_cast<float>(-i),{}));
      preview.service(true);
      std::this_thread::yield();
    }
    CHECK(settle() && preview.looping());
  }
  CHECK(preview.update("",0.f,{}));
  preview.service(true);
  preview.cancel();
  for (int i=0;i<5000 && !preview.available();++i) {
    preview.service(true);
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  done=true;
  phones.join();
  CHECK(valid && heard>0);
  CHECK(preview.available() && !preview.looping() && !preview.hasTake());
}

TEST(spsc_two_threads_in_order) {
  SpscRing<std::uint64_t> ring;
  ring.init(1024);
  constexpr std::uint64_t kN = 3000000;
  std::atomic<bool> bad{false};
  std::thread prod([&] {
    std::uint64_t next = 0;
    std::uint64_t buf[37];
    while (next < kN) {
      const std::size_t n = std::min<std::uint64_t>(37, kN - next);
      for (std::size_t i = 0; i < n; ++i) buf[i] = next + i;
      next += ring.push(buf, n);
    }
  });
  std::uint64_t expect = 0;
  std::uint64_t buf[53];
  while (expect < kN) {
    const std::size_t got = ring.pop(buf, 53);
    for (std::size_t i = 0; i < got; ++i)
      if (buf[i] != expect++) bad.store(true);
  }
  prod.join();
  CHECK(!bad.load());
  CHECK(expect == kN);
}

TEST(engine_threads_with_control_hammering) {
  SimConfig cfg = toneConfig(44100, 48000, 440, 0.4f);
  cfg.realtime = true;
  cfg.speed = 8.0;
  cfg.capture.ppm = 300;
  cfg.playback.ppm = -300;
  SimBackend sim(cfg);
  EngineSession session(sim, [&] { return sim.now(); });
  session.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &sim);
  std::vector<std::string> out;
  Protocol proto(session, [&](const std::string& l) { out.push_back(l); }, &sim);
  std::string e;
  CHECK(session.selectDevices("sim:capture", "sim:playback", e));
  CHECK(session.start(e));
  std::mt19937 rng(3);
  const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(6);
  int i = 0, restarts = 0;
  while (std::chrono::steady_clock::now() < until) {
    ++i;
    auto& chain = session.engine().chain();
    chain.setParam(0, 0, static_cast<float>(rng() % 40) - 30.0f);
    if (i % 5 == 0) chain.setSlotBypass(0, (rng() & 1) != 0);
    if (i % 7 == 0) chain.setChainBypass((rng() & 1) != 0);
    if (i % 11 == 0) session.setUserMute((rng() & 1) != 0);
    if (i % 3 == 0) session.confirmUnmute(session.generation(), e);
    if (i % 4 == 0) proto.handleLine(R"({"v":1,"id":1,"cmd":"health"})");
    if (i % 4 == 1) proto.handleLine(R"({"v":1,"id":2,"cmd":"meters"})");
    if (i % 300 == 150) sim.stallCapture(0.04);
    if (i % 400 == 200) sim.injectCaptureLost();
    proto.tick();
    if (session.state() == RunState::fault) {
      if (session.start(e)) ++restarts;
    }
    out.clear();
    std::this_thread::sleep_for(std::chrono::milliseconds(2));
  }
  session.stop();
  for (int k = 0; k < 200 && session.state() != RunState::stopped; ++k) {
    proto.tick();
    std::this_thread::sleep_for(std::chrono::milliseconds(5));
  }
  std::printf("  control iterations %d, restarts %d, playback callbacks %llu\n", i, restarts,
              static_cast<unsigned long long>(sim.playbackFired()));
  CHECK(session.state() == RunState::stopped);
  CHECK(sim.playbackFired() > 1000);
}

TEST(integrated_fx_and_monitor_threads_with_control_hammering) {
  // program 與 monitor 各自的真實執行緒（加速 8 倍），控制執行緒大量換預設組、改參數、結構交換、監聽混音、
  // 讀音量表，並注入監聽故障與重啟監聽
  SimConfig pc = toneConfig(48000, 48000, 330, 0.4f);
  pc.realtime = true;
  pc.speed = 8.0;
  pc.playback.ppm = 150;
  SimConfig mc = pc;
  mc.playback = pc.capture;
  mc.seed = 21;
  SimBackend psim(pc), msim(mc);
  EngineSession prog(psim, [&] { return psim.now(); }), mon(msim, [&] { return msim.now(); });
  prog.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &psim);
  mon.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &msim);
  Protocol proto(prog, [](const std::string&) {}, &psim);
  proto.attachMonitor(&mon, &msim);
  int id = 0;
  auto cmd = [&](const std::string& body) { proto.handleLine("{\"v\":1,\"id\":" + std::to_string(++id) + "," + body + "}"); };
  cmd(R"("cmd":"apply_preset","preset":"singing")");
  cmd(R"("cmd":"select_devices","input":"sim:capture","output":"sim:playback")");
  cmd(R"("cmd":"start")");
  cmd(R"("cmd":"select_monitor","output":"sim:headphones")");
  cmd(R"("cmd":"start_monitor")");
  std::mt19937 rng(4);
  const char* presets[] = {"speech", "singing", "singing_heavy_reverb"};
  // 至少跑 6 秒；在 TSan 這種慢很多的建置下，繼續跑到回呼次數夠多（足以交錯）為止，最多 60 秒
  const auto t0 = std::chrono::steady_clock::now();
  int i = 0, monRestarts = 0;
  for (;;) {
    const auto el = std::chrono::steady_clock::now() - t0;
    if (el >= std::chrono::seconds(60)) break;
    if (el >= std::chrono::seconds(6) && psim.playbackFired() > 1200 && msim.playbackFired() > 600) break;
    ++i;
    if (i % 3 == 0) cmd("\"cmd\":\"confirm_unmute\",\"generation\":" + std::to_string(prog.generation()));
    if (i % 17 == 0) cmd(std::string("\"cmd\":\"apply_preset\",\"preset\":\"") + presets[rng() % 3] + "\"");
    if (i % 5 == 0) cmd("\"cmd\":\"set_effect\",\"index\":6,\"params\":{\"mix\":" + std::to_string((rng() % 50) / 100.0) + "}");
    if (i % 23 == 0) cmd("\"cmd\":\"set_effect_enabled\",\"index\":1,\"enabled\":" + std::string((rng() & 1) ? "true" : "false"));
    if (i % 13 == 0) cmd("\"cmd\":\"set_bypass\",\"target\":\"chain\",\"bypass\":" + std::string((rng() & 1) ? "true" : "false"));
    if (i % 56 == 0) cmd(R"("cmd":"set_monitor_mix","dry":0.25,"processed":0,"wet":0)");
    else if (i % 56 >= 28 && i % 7 == 0)
      cmd("\"cmd\":\"set_monitor_mix\",\"dry\":0.1,\"processed\":0.4,\"wet\":" + std::to_string((rng() % 10) / 10.0));
    if (i % 4 == 0) cmd(R"("cmd":"meters")");
    if (i % 4 == 2) cmd(R"("cmd":"status")");
    if (i % 250 == 120) msim.injectPlaybackLost();
    proto.tick();
    if (mon.state() == RunState::fault || (mon.state() == RunState::stopped && i % 50 == 0)) {
      cmd(R"("cmd":"start_monitor")");
      if (mon.state() == RunState::running) ++monRestarts;
    }
    std::this_thread::sleep_for(std::chrono::milliseconds(2));
  }
  cmd(R"("cmd":"stop")");
  for (int k = 0; k < 200 && (prog.state() != RunState::stopped || mon.state() != RunState::stopped); ++k) {
    proto.tick();
    std::this_thread::sleep_for(std::chrono::milliseconds(5));
  }
  std::printf("  control iterations %d, monitor restarts %d, program callbacks %llu, monitor callbacks %llu, swaps %llu\n", i,
              monRestarts, static_cast<unsigned long long>(psim.playbackFired()),
              static_cast<unsigned long long>(msim.playbackFired()),
              static_cast<unsigned long long>(prog.engine().fx().swapsCompleted()));
  CHECK(prog.state() == RunState::stopped && mon.state() == RunState::stopped);
  CHECK(psim.playbackFired() > 1000 && msim.playbackFired() > 500);
  CHECK(monRestarts >= 1);
}

int main() { return es_test::runAll("engine-tsan-stress"); }
