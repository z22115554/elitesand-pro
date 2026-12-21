// SPDX-License-Identifier: MPL-2.0
// elitesand-vocal-engine：獨立程序的人聲引擎。父程序以 stdin／stdout 逐行 JSON 控制。
// stdout 只輸出協定訊息；日誌一律寫 stderr（只在控制執行緒，不在音訊回呼）。
// stdin 關閉（父程序消失）→ 淡出、停止裝置、結束（exit code 0）。
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "device.h"
#include "device_sim.h"
#include "engine_output/bridge_backend.h"
#include "lab_settings.h"
#include "protocol.h"
#include "session.h"

#ifdef _WIN32
#include <fcntl.h>
#include "engine_output/exclusive_route.h"
#include <io.h>
#else
#include <csignal>
#endif

using namespace es::engine;

namespace {

struct LineQueue {
  std::mutex m;
  std::condition_variable cv;
  std::deque<std::string> lines;
  int oversized = 0;
  bool eof = false;
};

void readerMain(LineQueue* q) {
  constexpr std::size_t kMax = 65536;
  std::vector<char> buf(kMax + 2);
  std::string cur;
  bool discarding = false;
  while (true) {
    if (!std::fgets(buf.data(), static_cast<int>(buf.size()), stdin)) break;
    const std::size_t n = std::strlen(buf.data());
    const bool complete = n > 0 && buf[n - 1] == '\n';
    if (discarding) {
      if (complete) discarding = false;
      continue;
    }
    cur.append(buf.data(), n);
    if (cur.size() > kMax + 1) {
      std::lock_guard<std::mutex> lk(q->m);
      ++q->oversized;
      cur.clear();
      discarding = !complete;
      q->cv.notify_one();
      continue;
    }
    if (complete) {
      std::lock_guard<std::mutex> lk(q->m);
      q->lines.push_back(std::move(cur));
      cur.clear();
      q->cv.notify_one();
    }
  }
  std::lock_guard<std::mutex> lk(q->m);
  if (!cur.empty() && !discarding) q->lines.push_back(std::move(cur));
  q->eof = true;
  q->cv.notify_one();
}

double steadySeconds() {
  using namespace std::chrono;
  static const auto t0 = steady_clock::now();
  return duration<double>(steady_clock::now() - t0).count();
}

void logLine(const std::string& s) {
  std::fprintf(stderr, "[vocal-engine %.3f] %s\n", steadySeconds(), s.c_str());
  std::fflush(stderr);
}

bool parseSource(const std::string& v, SimSource& src) {
  if (v == "voice") src.kind = SimSource::Kind::voice;
  else if (v == "silence") src.kind = SimSource::Kind::silence;
  else if (v.rfind("tone:", 0) == 0) {
    src.kind = SimSource::Kind::tone;
    src.frequency = std::atof(v.c_str() + 5);
  } else if (v == "tone") src.kind = SimSource::Kind::tone;
  else if (v.rfind("timecode:", 0) == 0) {
    src.kind = SimSource::Kind::timecode;
    src.frequency = std::atof(v.c_str() + 9);
    src.amplitude = 0.5f;
  } else if (v.rfind("wav:", 0) == 0) {
    src.kind = SimSource::Kind::wav;
    src.wavPath = v.substr(4);
  } else return false;
  return true;
}

void usage() {
  std::fprintf(stderr,
               "elitesand-vocal-engine %s (protocol v%d)\n"
               "  --backend miniaudio|miniaudio-null|sim   (default: miniaudio; Windows = WASAPI shared)\n"
               "  sim options: --sim-in-rate N --sim-out-rate N --sim-in-period N --sim-out-period N\n"
               "               --sim-in-ppm X --sim-out-ppm X --sim-jitter-ms X --sim-speed X\n"
               "               --sim-in-channels N --sim-out-channels N\n"
               "               --sim-source voice|silence|tone[:HZ]|wav:PATH --sim-record PATH\n"
               "  monitor (software monitoring, second independent stream pair):\n"
               "               --no-monitor   disable it\n"
               "               --sim-mon-rate N --sim-mon-period N --sim-mon-ppm X --sim-mon-in-period N\n"
               "  --settings PATH   Lab settings JSON (default: elitesand-vocal-lab-settings.json next to the exe;\n"
               "                    'none' = do not load or save). Loading never starts or unmutes the engine.\n"
               "  --output device|obs-bridge   (default: device) obs-bridge = send the processed vocal to the OBS plugin\n"
               "               through shared memory instead of a playback device\n"
               "  --bridge-channel NAME (default: main)   --bridge-rate N (default: 48000)\n"
               "  --bridge-stereo   send two processed channels (default: mono)\n"
               "  --version\n"
               "Control: one JSON object per line on stdin; responses/events on stdout. See engine/manual/PROTOCOL.txt.\n",
               kEngineVersion, kProtocolVersion);
}

}  // namespace

int main(int argc, char** argv) {
#ifdef _WIN32
  _setmode(_fileno(stdout), _O_BINARY);
#else
  std::signal(SIGPIPE, SIG_IGN);
#endif
  std::string backendName = "miniaudio";
  SimConfig sim;
  sim.realtime = true;
  bool withMonitor = true;
  std::string settingsPath;
  bool settingsSet = false;
  double monRate = 0, monPpm = 0;
  std::uint32_t monPeriod = 0, monInPeriod = 0;
  std::string outputMode = "device";
  es::bridge::BridgeOutputConfig bridgeCfg;
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  int exclusiveTest=0;
#endif
  for (int i = 1; i < argc; ++i) {
    const std::string a = argv[i];
    auto next = [&]() -> const char* {
      if (i + 1 >= argc) {
        usage();
        std::exit(2);
      }
      return argv[++i];
    };
    if (a == "--backend") backendName = next();
    else if (a == "--sim-in-rate") sim.capture.nominalRate = std::atof(next());
    else if (a == "--sim-out-rate") sim.playback.nominalRate = std::atof(next());
    else if (a == "--sim-in-period") sim.capture.periodFrames = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-out-period") sim.playback.periodFrames = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-in-ppm") sim.capture.ppm = std::atof(next());
    else if (a == "--sim-out-ppm") sim.playback.ppm = std::atof(next());
    else if (a == "--sim-jitter-ms") sim.capture.jitterMs = sim.playback.jitterMs = std::atof(next());
    else if (a == "--sim-speed") sim.speed = std::atof(next());
    else if (a == "--sim-in-channels") sim.captureChannels = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-out-channels") sim.playbackChannels = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-record") sim.recordPath = next();
    else if (a == "--no-monitor") withMonitor = false;
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
    else if (a == "--exclusive-test-silent") exclusiveTest=1;
    else if (a == "--exclusive-test-sim") exclusiveTest=2;
#endif
    else if (a == "--output") outputMode = next();
    else if (a == "--bridge-channel") bridgeCfg.channel = next();
    else if (a == "--bridge-stereo") bridgeCfg.channels = 2;
    else if (a == "--bridge-rate") bridgeCfg.sampleRate = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-mon-rate") monRate = std::atof(next());
    else if (a == "--sim-mon-period") monPeriod = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-mon-in-period") monInPeriod = static_cast<std::uint32_t>(std::atoi(next()));
    else if (a == "--sim-mon-ppm") monPpm = std::atof(next());
    else if (a == "--settings") {
      settingsPath = next();
      settingsSet = true;
    }
    else if (a == "--sim-source") {
      if (!parseSource(next(), sim.source)) {
        usage();
        return 2;
      }
    } else if (a == "--version") {
      std::printf("elitesand-vocal-engine %s protocol %d\n", kEngineVersion, kProtocolVersion);
      return 0;
    } else {
      usage();
      return 2;
    }
  }
  if ((outputMode != "device" && outputMode != "obs-bridge") || !es::bridge::validChannelName(bridgeCfg.channel.c_str())) {
    usage();
    return 2;
  }
  if (sim.capture.periodFrames == 0 || sim.playback.periodFrames == 0 || sim.capture.nominalRate < 8000 ||
      sim.playback.nominalRate < 8000 || sim.captureChannels == 0 || sim.playbackChannels == 0) {
    usage();
    return 2;
  }

  std::unique_ptr<DeviceBackend> backend, monBackend;
  SimBackend* simPtr = nullptr;
  SimBackend* monSimPtr = nullptr;
  std::string err;
  if (backendName == "sim") {
    auto s = std::make_unique<SimBackend>(sim);
    simPtr = s.get();
    backend = std::move(s);
    if (withMonitor) {
      // 監聽用的第二組模擬串流：預設與麥克風同一個時鐘（同一個 USB 裝置的輸入與耳機孔）
      SimConfig mc = sim;
      mc.recordPath.clear();
      mc.playback.nominalRate = monRate > 0 ? monRate : sim.capture.nominalRate;
      mc.playback.periodFrames = monPeriod ? monPeriod : sim.capture.periodFrames;
      mc.playback.ppm = monRate > 0 || monPpm != 0 ? monPpm : sim.capture.ppm;
      if (monInPeriod) mc.capture.periodFrames = monInPeriod;
      mc.seed = sim.seed + 17;
      auto m = std::make_unique<SimBackend>(mc);
      monSimPtr = m.get();
      monBackend = std::move(m);
    }
  } else {
    backend = createMiniaudioBackend(backendName, err);
    if (!backend) {
      logLine("backend init failed: " + err);
      std::printf("{\"v\":1,\"type\":\"event\",\"event\":\"fatal\",\"reason\":\"backend_init_failed\"}\n");
      std::fflush(stdout);
      return 3;
    }
    if (withMonitor) {
      std::string merr;
      monBackend = createMiniaudioBackend(backendName, merr);
      if (!monBackend) logLine("monitor backend init failed (monitor disabled): " + merr);
    }
  }

  // 送給 OBS：包住麥克風後端，輸出改寫進共享記憶體
  es::bridge::BridgeBackend* bridge = nullptr;
  if (outputMode == "obs-bridge") {
    auto b = std::make_unique<es::bridge::BridgeBackend>(std::move(backend), bridgeCfg,
                                                         backendName == "sim" ? "sim:playback" : "");
    bridge = b.get();
    backend = std::move(b);
  }
  bool bridgeMuteKnown = false;

  std::atomic<bool> stdoutBroken{false};
  auto emit = [&](const std::string& line) {
    if (stdoutBroken.load()) return;
    if (std::fwrite(line.data(), 1, line.size(), stdout) != line.size() || std::fputc('\n', stdout) == EOF ||
        std::fflush(stdout) != 0)
      stdoutBroken.store(true);
  };

  MixPreview preview;
  EngineSession session(*backend, steadySeconds);
  session.setGenerationBase(static_cast<std::uint64_t>(
      std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()) *
      1000u);
  if (simPtr) session.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, simPtr);
#ifdef _WIN32
  const auto initialGeneration=session.generation();
#endif
  Protocol proto(session, emit, simPtr);
  std::unique_ptr<EngineSession> monSession;
  if (monBackend) {
    monSession = std::make_unique<EngineSession>(*monBackend, steadySeconds);
    monSession->setGenerationBase(session.generation() + 500000000u);
    if (monSimPtr)
      monSession->engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, monSimPtr);
    proto.attachMonitor(monSession.get(), monSimPtr);
  }
  const auto programReady = [&]() {
    return bridge && session.state()==RunState::running && !session.engine().gateFlags();
  };
  const auto monitorRate = [&]() -> unsigned {
#ifdef _WIN32
    if (bridge->exclusive()) return SingAlong::kRate;
#endif
    if (!monSession || monSession->state()!=RunState::running || monSession->engine().gateFlags()) return 0;
    return static_cast<unsigned>(monSession->engine().outputFormat().sampleRate);
  };
  bool previewInputReleased=false;
  const auto dryPreviewAllowed = [&](bool releaseInput=false) {
    if (session.controlLost() || session.userMuted()) return false;
    const bool armed=bridge->armState()==es::bridge::kArmArmed;
    if (releaseInput && armed) return false;
    // After a crash the writer can have an unknown arm state while the reader
    // remembers being live. Don't release the input of an existing live route.
    for (const auto& reader:bridge->writer().readers(es::bridge::monotonicNs())) {
      const bool active=reader.path!=es::bridge::kPathRaw || reader.state==es::bridge::kRsProcessed ||
          reader.state==es::bridge::kRsWaitingQuiet || reader.state==es::bridge::kRsWaitingStable;
      if ((releaseInput && active) || ((armed || active) && reader.muteIntent)) return false;
    }
    return true;
  };
  if (bridge) {
    session.engine().attachPreview(preview);
    if (monSession) monSession->engine().attachPreview(preview);
    proto.onCommand = [&](const std::string& cmd, const Json&) {
      if (cmd == "mute") bridgeMuteKnown = true;
      if (cmd=="start_monitor" || cmd=="stop_monitor" || cmd=="stop" || cmd=="shutdown" || cmd=="mute" ||
          cmd=="start" || cmd=="select_devices") {
        previewInputReleased=false;
        preview.cancel();
      }
    };
    proto.extensionStatus = [&](Json& j) {
      bridge->fillStatus(j);
      j.set("previewState",preview.status());
      j.set("previewSeconds",static_cast<double>(preview.remaining()));
      j.set("previewStandalone",preview.standalone());
      j.set("previewTake",preview.hasTake());
      j.set("previewLoop",preview.looping());
      j.set("previewUpdating",preview.updating());
#ifdef _WIN32
      if (bridge->exclusive()) bridge->exclusive()->describe(j);
#endif
    };
    proto.extensionCommand = [&](const std::string& cmd, const Json& msg, Json& result, std::string& code,
                                 std::string& message) {
      if (cmd=="stop_preview" || cmd=="clear_preview") {
        preview.cancel(cmd=="clear_preview");
        return true;
      }
      if (cmd=="stop_preview_input") {
        // A temporary recording may release its mic without destroying the
        // in-memory take. Never stop a live, monitored or exclusive stream.
        if (!programReady() || !preview.hasTake() || !preview.available() ||
            monitorRate() || (monSession && monSession->audioActive()) ||
            !dryPreviewAllowed(true)) {
          code="invalid_state"; message="請確認錄音完成，未啟用監聽或傳送。";
        } else {
          previewInputReleased=true;
          session.stop();
        }
        return true;
      }
      if (cmd=="start_preview" || cmd=="replay_preview" || cmd=="update_preview") {
        const bool update=cmd=="update_preview";
        const bool replay=cmd=="replay_preview" || update;
        const auto* loop=msg.get("loop");
        const auto rate=static_cast<unsigned>(session.engine().outputFormat().sampleRate);
        const auto headphones=monitorRate();
        const auto* output=msg.get("output");
        const auto* keep=msg.get("retain");
        const auto* preset=msg.get("preset");
        const auto* gain=msg.get("gain");
        const bool offline=replay && previewInputReleased &&
            (session.state()==RunState::stopping || session.state()==RunState::stopped);
        if ((loop && (!replay || !loop->isBool())) ||
            (update && ((!gain && (!loop || preset)) || output)) ||
            (keep && (!keep->isBool() || replay)) || (preset && (!replay || !preset->isObject())) ||
            (gain && (!replay || !gain->isNumber() || !(gain->asNumber()>=-24 && gain->asNumber()<=12)))) {
          code="bad_request"; message="試聽設定無效。";
          return true;
        }
        const bool record=keep && keep->asBool();
        const auto json=preset ? preset->dump() : std::string{};
        const float db=gain ? static_cast<float>(gain->asNumber()) : 0.f;
        const bool repeat=loop && loop->asBool();
        if ((!programReady() && !offline) || (!update && !preview.available()) ||
            ((record || replay) && !dryPreviewAllowed()) || (replay && !preview.hasTake())) {
          code="invalid_state"; message="請確認引擎已啟動、未靜音，並結束上次試聽。";
        } else if (update) {
          if (!preview.update(json,gain ? std::optional<float>(db) : std::nullopt,
                              loop ? std::optional<bool>(repeat) : std::nullopt)) {
            code="invalid_state"; message="請先播放錄音，再切換音色或循環。";
          }
        } else if (record) {
          if (output || !preview.recordDry(rate,session.engine().outputFormat().channels)) {
            code="bad_request"; message="錄製人聲時不需指定試聽輸出。";
          }
        } else if (headphones) {
          if (output || !(replay ? preview.replay(headphones,json,db,{},"",repeat) : preview.start(rate,headphones))) {
            code="invalid_state"; message="監聽中會直接使用目前的耳機，請先結束上次試聽。";
          }
        } else if (monSession && (monSession->state()==RunState::running || monSession->state()==RunState::stopping)) {
          code="invalid_state"; message="監聽正在切換，請稍後再試。";
        } else if (!output || !output->isString() || output->asString().empty()) {
          code="bad_request"; message="請選擇試聽輸出裝置。";
        } else {
          std::string detail;
          std::unique_ptr<DeviceBackend> playback;
          if (backendName=="sim") {
            SimConfig playbackConfig=sim;
            playbackConfig.recordPath.clear();
            playback=std::make_unique<SimBackend>(playbackConfig);
          } else playback=createMiniaudioBackend(backendName,detail);
          if (!(replay ? preview.replay(0,json,db,std::move(playback),output->asString(),repeat)
                       : preview.startStandalone(rate,std::move(playback),output->asString(),detail))) {
            code="playback_error"; message="無法開啟試聽輸出，請重新選擇裝置。";
          }
        }
        return true;
      }
#ifdef _WIN32
      if (cmd=="select_exclusive" || cmd=="exclusive_gain" || cmd=="exclusive_music") {
        auto failRequest=[&](const char* c,const char* text) { code=c;message=text;return true; };
        auto* route=bridge->exclusive();
        if (cmd=="exclusive_music") {
          const Json* pcm=msg.get("pcm");
          if (!route || session.state()!=RunState::running || !pcm || !pcm->isString() ||
              !route->feed(pcm->asString())) return failRequest("music_error","聲嶼音樂傳送中斷。");
          return true;
        }
        const Json* dry=msg.get("dry");
        if (!dry || !dry->isNumber() || !(dry->asNumber()>=0 && dry->asNumber()<=1))
          return failRequest("bad_request","監聽音量無效。");
        const float gain=static_cast<float>(dry->asNumber());
        if (cmd=="exclusive_gain") {
          if (!route || session.state()!=RunState::running) return failRequest("invalid_state","獨佔監聽尚未開啟。");
          route->gain(gain);
          return true;
        }
        const auto* out=msg.get("output");
        if (backendName!="miniaudio" || !out || !out->isString() ||
            out->asString().rfind("wasapi:",0)!=0 || session.inputId().rfind("wasapi:",0)!=0 ||
            session.state()!=RunState::stopped || session.audioActive() || session.generation()!=initialGeneration)
          return failRequest("invalid_state","請先停止引擎，再選擇麥克風與耳機。");
        auto selected=std::make_unique<es::bridge::ExclusiveRoute>(session.engine(),session.inputId(),out->asString(),gain);
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
        if (exclusiveTest && bridgeCfg.channel=="main") return failRequest("invalid_state","測試請使用隔離頻道。");
        selected->setTest(exclusiveTest);
#endif
        if (!bridge->selectExclusive(std::move(selected))) return failRequest("invalid_state","請先停止引擎。");
        result.set("selected",true);
        return true;
      }
#endif
      if (cmd == "bridge_arm") {
        // 使用者每次開啟功能明確啟用一次；之後的故障切換與穩定後切回由 OBS 外掛自動進行
        const Json* tok = msg.get("token");
        const std::uint64_t t = bridge->arm(tok && tok->isNumber() ? static_cast<std::uint64_t>(tok->asNumber()) : 0);
        result.set("armed", true);
        result.set("token", static_cast<double>(t % 9007199254740992ull));
        return true;
      }
      if (cmd == "bridge_disarm") {
        bridge->disarm();
        result.set("armed", false);
        return true;
      }
      if (cmd == "bridge_status") {
        bridge->fillStatus(result);
        return true;
      }
      (void)code;
      (void)message;
      return false;
    };
  }
  if (!settingsSet) settingsPath = executableDir() + "elitesand-vocal-lab-settings.json";
  if (settingsPath != "none") {
    proto.setSettingsPath(settingsPath);
    std::vector<std::string> warnings;
    std::string serr;
    if (proto.loadSettings(serr, warnings)) logLine("settings loaded (engine stays stopped and muted): " + settingsPath);
    else logLine("no settings loaded (" + serr + "): " + settingsPath);
    for (auto& w : warnings) logLine("settings: " + w);
  }
  logLine("started; backend=" + backend->name());
  proto.sendHello();

  LineQueue q;
  std::thread reader(readerMain, &q);
  reader.detach();  // 阻塞在 stdin 上；程序結束時由作業系統回收

  bool parentGone = false;
  while (true) {
    std::deque<std::string> batch;
    int oversized = 0;
    bool eof = false;
    {
      std::unique_lock<std::mutex> lk(q.m);
      q.cv.wait_for(lk, std::chrono::milliseconds(10), [&] { return !q.lines.empty() || q.eof || q.oversized; });
      batch.swap(q.lines);
      oversized = q.oversized;
      q.oversized = 0;
      eof = q.eof;
    }
    for (int i = 0; i < oversized; ++i) proto.handleOversizedLine();
    for (const auto& l : batch) proto.handleLine(l);
    proto.tick();
    if (bridge) {
      const bool released=previewInputReleased &&
          (session.state()==RunState::stopping || session.state()==RunState::stopped);
      const bool dry=preview.dryMode();
      const bool needsOutput=!dry || (preview.hasTake() && !preview.available());
      preview.service((programReady() || released) && (!dry || dryPreviewAllowed()) &&
                      (!needsOutput || preview.standalone() || monitorRate()!=0));
      // 送給 OBS 時，「啟動後靜音直到確認」改由 OBS 外掛的啟用規則負責（未啟用＝直播走原始麥克風）
      std::string cerr;
      if (session.state() == RunState::running && session.awaitingConfirm() && !session.controlLost())
        session.confirmUnmute(session.generation(), cerr);
      bridge->updateFromSession(session, bridgeMuteKnown);
    }
    if (stdoutBroken.load()) parentGone = true;
    if (eof && batch.empty()) parentGone = true;
    if (parentGone || proto.shutdownRequested()) break;
  }

  // 乾淨結束：淡出、停止裝置
  logLine(parentGone ? "control channel closed; fading out and exiting" : "shutdown requested");
  preview.cancel();
  if (monSession) monSession->stop();
  session.stop();
  const double deadline = steadySeconds() + 1.0;
  while (session.state() != RunState::stopped && steadySeconds() < deadline) {
    proto.tick();
    std::this_thread::sleep_for(std::chrono::milliseconds(5));
  }
  proto.tick();
  if (monBackend) {
    monBackend->stop();
    monBackend->close();
  }
  backend->stop();
  preview.cancel();  // All program writes have stopped, including an in-flight capture.
  backend->close();  // 冪等；也讓模擬後端把錄音 WAV 收尾
  // 正常關閉（shutdown 指令）＝停用，外掛不會再自動切回；父程序消失（當掉）＝保留啟用狀態
  if (bridge) bridge->shutdown(!parentGone && proto.shutdownRequested());
  logLine(std::string("exit; state=") + runStateName(session.state()));
  std::fflush(stdout);
  std::fflush(stderr);
  // 讀取執行緒還卡在 stdin 上：直接結束程序（不跑全域解構以免與它競爭）
  std::_Exit(0);
}
