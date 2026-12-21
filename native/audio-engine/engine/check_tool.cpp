// SPDX-License-Identifier: MPL-2.0
// elitesand-vocal-check：真機測試工具（主控台，雙擊即可執行）。
// 回答「L3（引擎接管直播麥克風）能不能在這台電腦上成立」：
//   1. 列出錄音與播放裝置與共享模式資訊
//   2. 共存測試：OBS 已開著同一支麥克風時，本工具能不能以共享模式同時開啟、收到有效訊號
//      （選做：獨占模式對照，會暫時搶走裝置）
//   3. 直通測試：麥克風 → 引擎最小處理鏈 → 指定播放端點，60 秒，量斷音、回呼耗時、延遲、兩裝置時脈漂移
//   4. 結果寫成純文字報告放在 exe 旁邊（只含裝置名稱與量測數字；不連網、不收集其他資料）
// 自動化／冒煙用參數：--null（miniaudio null 後端）、--auto（不互動，依序跑完）、--seconds N。
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <iostream>
#include <memory>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include "device.h"
#include "protocol.h"
#include "rt.h"
#include "session.h"

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX  // 否則 windows.h 的 min/max 巨集會讓 MSVC 無法編譯 std::max(...)
#endif
#include <conio.h>
#include <windows.h>
#endif

using namespace es::engine;

namespace {

const char* kToolVersion = "0.1.0-lab";

struct Options {
  bool nullBackend = false;
  bool autoMode = false;
  int passSeconds = 60;
  int coexistSeconds = 10;
};
Options g_opt;
std::ostringstream g_report;

double nowSec() {
  using namespace std::chrono;
  static const auto t0 = steady_clock::now();
  return duration<double>(steady_clock::now() - t0).count();
}

void say(const std::string& s) {
  std::cout << s << "\n";
  std::cout.flush();
}
void both(const std::string& s) {
  say(s);
  g_report << s << "\n";
}

std::string fmt(const char* f, ...) {
  char buf[1024];
  va_list ap;
  va_start(ap, f);
  std::vsnprintf(buf, sizeof buf, f, ap);
  va_end(ap);
  return buf;
}

std::string ask(const std::string& prompt) {
  if (g_opt.autoMode) return "";
  std::cout << prompt;
  std::cout.flush();
  std::string line;
  if (!std::getline(std::cin, line)) return "q";
  while (!line.empty() && (line.back() == '\r' || line.back() == ' ')) line.pop_back();
  return line;
}

bool askYes(const std::string& prompt) {
  if (g_opt.autoMode) return true;
  const std::string a = ask(prompt + " [y/N] ");
  return a == "y" || a == "Y" || a == "yes";
}

int keyPressed() {
#ifdef _WIN32
  if (_kbhit()) return _getch();
#endif
  return 0;
}

std::string reportPath() {
  char stamp[32];
  std::time_t t = std::time(nullptr);
  std::tm tmv{};
#ifdef _WIN32
  localtime_s(&tmv, &t);
#else
  localtime_r(&t, &tmv);
#endif
  std::strftime(stamp, sizeof stamp, "%Y%m%d-%H%M%S", &tmv);
  std::string dir;
#ifdef _WIN32
  wchar_t wpath[MAX_PATH];
  const DWORD n = GetModuleFileNameW(nullptr, wpath, MAX_PATH);
  if (n > 0 && n < MAX_PATH) {
    std::wstring w(wpath, n);
    const auto slash = w.find_last_of(L"\\/");
    if (slash != std::wstring::npos) w.resize(slash + 1);
    const int len = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), -1, nullptr, 0, nullptr, nullptr);
    dir.resize(static_cast<std::size_t>(len > 0 ? len - 1 : 0));
    if (len > 1) WideCharToMultiByte(CP_UTF8, 0, w.c_str(), -1, &dir[0], len, nullptr, nullptr);
  }
#endif
  return dir + "vocal-check-report-" + stamp + ".txt";
}

bool writeReport() {
  const std::string path = reportPath();
#ifdef _WIN32
  const int wl = MultiByteToWideChar(CP_UTF8, 0, path.c_str(), -1, nullptr, 0);
  std::wstring wpath(static_cast<std::size_t>(wl > 0 ? wl - 1 : 0), L'\0');
  if (wl > 1) MultiByteToWideChar(CP_UTF8, 0, path.c_str(), -1, &wpath[0], wl);
  FILE* f = _wfopen(wpath.c_str(), L"wb");
#else
  FILE* f = std::fopen(path.c_str(), "wb");
#endif
  if (!f) {
    say("無法寫入報告 / Could not write the report: " + path);
    return false;
  }
  const std::string body = g_report.str();
  std::fwrite("\xEF\xBB\xBF", 1, 3, f);  // UTF-8 BOM，讓記事本正確顯示中文
  std::fwrite(body.data(), 1, body.size(), f);
  std::fclose(f);
  say("報告已寫入 / Report written: " + path);
  return true;
}

std::vector<DeviceInfo> g_devices;

bool refreshDevices(DeviceBackend& be) {
  std::string err;
  if (!be.listDevices(g_devices, err)) {
    say("列舉裝置失敗 / Device enumeration failed: " + err);
    return false;
  }
  return true;
}

void printDevice(const DeviceInfo& d, int index, bool toReport) {
  auto out = [&](const std::string& s) { toReport ? both(s) : say(s); };
  out(fmt("  [%d] %s%s", index, d.name.c_str(), d.isDefault ? "  (系統預設 / default)" : ""));
  out(fmt("       共享模式混音格式 / shared mix format: %u Hz, %u ch%s", d.sharedSampleRate, d.sharedChannels,
          d.mixBits ? fmt(", %u-bit %s", d.mixBits, d.mixIsFloat ? "float" : "PCM").c_str() : ""));
  if (d.defaultPeriodMs > 0)
    out(fmt("       裝置週期 / device period: 預設 default %.2f ms, 最小 minimum %.2f ms", d.defaultPeriodMs, d.minimumPeriodMs));
  if (d.enginePeriodDefault)
    out(fmt("       共享引擎週期 / shared engine period (IAudioClient3): default %u, min %u, max %u, step %u frames",
            d.enginePeriodDefault, d.enginePeriodMin, d.enginePeriodMax, d.enginePeriodFundamental));
  if (d.streamLatencyMs > 0) out(fmt("       共享串流延遲 / shared stream latency: %.2f ms", d.streamLatencyMs));
  int excl = 0;
  for (const auto& f : d.formats) excl += f.exclusiveOnly ? 1 : 0;
  out(fmt("       原生格式數 / native formats: %zu (其中獨占模式 / exclusive-only: %d)", d.formats.size(), excl));
}

void listAll(bool toReport) {
  auto out = [&](const std::string& s) { toReport ? both(s) : say(s); };
  out("");
  out("== 錄音裝置 / Recording devices ==");
  int i = 0;
  for (const auto& d : g_devices)
    if (d.capture) printDevice(d, ++i, toReport);
  out("== 播放裝置 / Playback devices ==");
  i = 0;
  for (const auto& d : g_devices)
    if (!d.capture) printDevice(d, ++i, toReport);
}

const DeviceInfo* pick(bool capture, const std::string& what) {
  std::vector<const DeviceInfo*> list;
  for (const auto& d : g_devices)
    if (d.capture == capture) list.push_back(&d);
  if (list.empty()) {
    say("找不到裝置 / No devices found.");
    return nullptr;
  }
  if (g_opt.autoMode) return list.front();
  say("");
  say(what);
  for (std::size_t i = 0; i < list.size(); ++i)
    say(fmt("  %zu) %s%s", i + 1, list[i]->name.c_str(), list[i]->isDefault ? "  (系統預設 / default)" : ""));
  const std::string a = ask("輸入編號 / Enter number (Enter = 取消 cancel): ");
  const int n = std::atoi(a.c_str());
  if (n < 1 || n > static_cast<int>(list.size())) return nullptr;
  return list[static_cast<std::size_t>(n - 1)];
}

// ---------------- 共存測試 ----------------
class CaptureProbe final : public StreamCallbacks {
 public:
  void onCapture(const float* x, std::uint32_t frames, std::uint32_t ch) noexcept override {
    RtScope rt;
    float peak = 0.0f;
    double sq = 0.0;
    std::uint64_t nz = 0;
    for (std::uint32_t i = 0; i < frames * ch; ++i) {
      const float v = std::isfinite(x[i]) ? x[i] : 0.0f;
      peak = std::max(peak, std::fabs(v));
      sq += static_cast<double>(v) * v;
      if (v != 0.0f) ++nz;
    }
    atomicMax(peak_, peak);
    sumSq_.store(sumSq_.load(std::memory_order_relaxed) + sq, std::memory_order_relaxed);
    samples_.fetch_add(static_cast<std::uint64_t>(frames) * ch, std::memory_order_relaxed);
    nonZero_.fetch_add(nz, std::memory_order_relaxed);
    callbacks_.fetch_add(1, std::memory_order_relaxed);
  }
  void onPlayback(float* x, std::uint32_t frames, std::uint32_t ch) noexcept override {
    std::memset(x, 0, sizeof(float) * frames * ch);
  }
  void onDeviceEvent(DeviceEvent) noexcept override { lost_.store(true); }
  std::atomic<float> peak_{0.0f};
  std::atomic<double> sumSq_{0.0};
  std::atomic<std::uint64_t> samples_{0}, nonZero_{0}, callbacks_{0};
  std::atomic<bool> lost_{false};
};

void coexistTest(DeviceBackend& be, bool exclusive) {
  say("");
  if (exclusive) {
    say("【選做】獨占模式對照 / [OPTIONAL] Exclusive-mode comparison");
    say("警告：獨占模式會暫時搶走這支麥克風；OBS 在測試期間可能收不到聲音，甚至跳出錯誤。");
    say("Warning: exclusive mode temporarily takes the microphone away from OBS and other apps.");
    say("請不要在直播中執行。Do not run this while streaming.");
    if (!askYes("確定要繼續嗎？ Continue?")) return;
  } else {
    say("== 共存測試 / Coexistence test ==");
    say("1) 請先打開 OBS，並讓 OBS 的「麥克風／輔助音訊」來源使用你要測的那支麥克風。");
    say("   Open OBS first and make its Mic/Aux source use the microphone you want to test.");
    say("2) 確認 OBS 的音量表在你說話時會動。 Confirm OBS's meter moves when you speak.");
    say("3) 測試期間請持續對麥克風說話或唱歌。 Keep talking or singing during the test.");
    ask("準備好後按 Enter / Press Enter when ready... ");
  }
  const DeviceInfo* mic = pick(true, "選擇麥克風 / Choose the microphone:");
  if (!mic) return;
  CaptureProbe probe;
  StreamRequest cr, pr;
  cr.deviceId = mic->id;
  cr.exclusive = exclusive;
  StreamInfo ci, pi;
  std::string err;
  const char* label = exclusive ? "獨占 / exclusive" : "共享 / shared";
  both("");
  both(fmt("[共存測試 Coexistence %s] 麥克風 / mic: %s", label, mic->name.c_str()));
  if (!be.open(cr, pr, &probe, ci, pi, err) || !be.start(err)) {
    both("  結果 / Result: 失敗 FAIL — 無法開啟 / could not open: " + err);
    if (!exclusive)
      both("  判讀：共享模式開不起來，通常是其他程式以獨占模式占用了這支麥克風（Windows 聲音設定 > 裝置內容 > 進階 > "
           "「允許應用程式取得此裝置的獨占控制權」），或 ASIO 驅動占用。這種設定下手動備援不成立。");
    be.close();
    return;
  }
  both(fmt("  開啟格式 / opened: %u Hz, %u ch, period %u frames x %u", ci.sampleRate, ci.channels, ci.periodFrames,
           ci.periods));
  const int secs = exclusive ? std::min(5, g_opt.coexistSeconds) : g_opt.coexistSeconds;
  for (int s = 0; s < secs; ++s) {
    std::this_thread::sleep_for(std::chrono::seconds(1));
    const float pk = probe.peak_.exchange(0.0f);
    say(fmt("  %2d/%d 秒  峰值 peak %6.1f dBFS  %s", s + 1, secs, gainToDb(pk), pk > 0.0f ? "" : "(全零 all zero)"));
  }
  be.stop();
  be.close();
  const std::uint64_t n = probe.samples_.load();
  const double rms = n ? std::sqrt(probe.sumSq_.load() / static_cast<double>(n)) : 0.0;
  const double nzPct = n ? 100.0 * static_cast<double>(probe.nonZero_.load()) / static_cast<double>(n) : 0.0;
  both(fmt("  回呼次數 / callbacks: %llu, 樣本 / samples: %llu, 非零比例 / non-zero: %.1f %%, RMS %.1f dBFS",
           static_cast<unsigned long long>(probe.callbacks_.load()), static_cast<unsigned long long>(n), nzPct,
           gainToDb(static_cast<float>(rms))));
  const bool gotData = probe.callbacks_.load() > 0 && n > 0;
  const bool valid = gotData && nzPct > 50.0 && rms > 1e-5;
  if (!gotData) both("  結果 / Result: 失敗 FAIL — 開啟成功但沒有收到任何資料 / opened but no data arrived");
  else if (!valid) both("  結果 / Result: 可疑 SUSPECT — 收到的幾乎全是 0（被別的程式占用、靜音或隱私設定擋住？）");
  else both("  結果 / Result: 成功 PASS — 與 OBS 同時開啟並收到有效訊號 / opened alongside OBS with a valid signal");
  if (!exclusive && valid)
    both("  請同時確認 OBS 的音量表在測試期間仍在動（工具無法替你檢查 OBS）。 Also confirm OBS's meter kept moving.");
}

// ---------------- 直通測試 ----------------
void passthroughTest(DeviceBackend& be) {
  say("");
  say("== 直通測試 / Passthrough test ==");
  say("注意 / IMPORTANT:");
  say("  * 請戴上耳機，或把選定的播放端點接到不會被麥克風收到的地方，避免回授（嘯叫）。");
  say("    Wear headphones or use an output the microphone cannot hear, to avoid feedback.");
  say("  * 音量會從很小（-30 dB）開始；測試中按 + / - 每次調 3 dB，按 m 靜音，按 q 提前結束。");
  say("    Volume starts very low (-30 dB). Press + / - to change by 3 dB, m to mute, q to stop early.");
  say("  * 如果 OBS 正在擷取這個播放端點，測試聲音會進到 OBS。請不要在直播中測試。");
  say("    If OBS captures this output, the test audio will reach OBS. Do not test while streaming.");
  const DeviceInfo* mic = pick(true, "選擇麥克風 / Choose the microphone:");
  if (!mic) return;
  const DeviceInfo* out = pick(false, "選擇播放端點（之後要給 OBS 擷取的那個）/ Choose the output endpoint (the one OBS will capture):");
  if (!out) return;
  if (!askYes("已戴上耳機並確認不會回授？ Headphones on and no feedback path?")) return;

  EngineSession session(be, nowSec);
  std::string err;
  session.settings().outputStallMs = 1000;  // 測試工具：只記錄，不因偶發停頓中止
  session.settings().xrunFaultCount = 0;
  if (!session.selectDevices(mic->id, out->id, err) || !session.start(err)) {
    both("");
    both(fmt("[直通測試 Passthrough] %s -> %s", mic->name.c_str(), out->name.c_str()));
    both("  結果 / Result: 失敗 FAIL — 無法啟動 / could not start: " + err);
    return;
  }
  auto& chain = session.engine().chain();
  float gainDb = -30.0f;
  chain.setParam(0, 0, gainDb);
  say("引擎已啟動，輸出目前是靜音（安全靜音）。 Engine started; output is safety-muted.");
  ask("按 Enter 解除靜音並開始 60 秒量測 / Press Enter to unmute and start measuring... ");
  session.confirmUnmute(session.generation(), err);

  const auto& h = session.engine().health();
  const double t0 = nowSec();
  // 時脈量測：跳過前 2 秒的啟動暫態
  double tA = -1, tLast = 0;
  std::uint64_t capA = 0, pbA = 0, capLast = 0, pbLast = 0;
  bool userMuted = false;
  double nextPrint = t0;
  while (true) {
    std::this_thread::sleep_for(std::chrono::milliseconds(20));
    session.poll();
    const double t = nowSec();
    if (tA < 0 && t - t0 >= 2.0) {
      tA = t;
      capA = h.captureFrames.load();
      pbA = h.playbackFrames.load();
    }
    tLast = t;
    capLast = h.captureFrames.load();
    pbLast = h.playbackFrames.load();
    const int k = keyPressed();
    if (k == '+' || k == '=') gainDb = std::min(12.0f, gainDb + 3.0f), chain.setParam(0, 0, gainDb);
    if (k == '-' || k == '_') gainDb = std::max(-60.0f, gainDb - 3.0f), chain.setParam(0, 0, gainDb);
    if (k == 'm' || k == 'M') userMuted = !userMuted, session.setUserMute(userMuted);
    if (k == 'q' || k == 'Q') break;
    if (t >= nextPrint) {
      nextPrint = t + 0.5;
      auto& hm = session.engine().healthMutable();
      say(fmt("  %4.0f s | 增益 gain %+5.1f dB%s | 輸入 in %6.1f dBFS | 輸出 out %6.1f dBFS | 斷音 xruns %llu | 漂移 drift %+7.1f ppm",
              t - t0, gainDb, userMuted ? " [靜音 MUTED]" : "", gainToDb(hm.inputPeak.exchange(0.0f)),
              gainToDb(hm.outputPeak.exchange(0.0f)),
              static_cast<unsigned long long>(h.underrunEvents.load() + h.overflowEvents.load() + h.resyncDrops.load()),
              h.driftEstimate.load() * 1e6));
    }
    if (session.state() != RunState::running) break;
    if (t - t0 >= g_opt.passSeconds) break;
  }
  // 停止前抓健康資訊
  const auto pbT = h.playbackTimer.snapshot();
  const auto capT = h.captureTimer.snapshot();
  const double procMs = session.engine().processingLatencyMs();
  const double devMs = session.deviceLatencyEstimateMs();
  const double estPpm = h.driftEstimate.load() * 1e6;
  const auto under = h.underrunEvents.load(), over = h.overflowEvents.load(), drops = h.resyncDrops.load();
  const auto clips = h.inputClipSamples.load();
  const auto ci = session.captureInfo(), pi = session.playbackInfo();
  const RunState endState = session.state();
  const std::string faultReason = session.lastFault().reason;
  session.stop();
  for (int i = 0; i < 100 && session.state() != RunState::stopped; ++i) {
    std::this_thread::sleep_for(std::chrono::milliseconds(10));
    session.poll();
  }

  both("");
  both(fmt("[直通測試 Passthrough] %s -> %s", mic->name.c_str(), out->name.c_str()));
  both(fmt("  時間 / duration: %.1f s", tLast - t0));
  both(fmt("  輸入 / input : %u Hz, %u ch, period %u frames (%.2f ms) x %u", ci.sampleRate, ci.channels, ci.periodFrames,
           ci.sampleRate ? 1000.0 * ci.periodFrames / ci.sampleRate : 0.0, ci.periods));
  both(fmt("  輸出 / output: %u Hz, %u ch, period %u frames (%.2f ms) x %u", pi.sampleRate, pi.channels, pi.periodFrames,
           pi.sampleRate ? 1000.0 * pi.periodFrames / pi.sampleRate : 0.0, pi.periods));
  both(fmt("  斷音 / dropouts: underrun %llu, overflow %llu, resync %llu, 輸入削波樣本 / input clipped samples %llu",
           static_cast<unsigned long long>(under), static_cast<unsigned long long>(over),
           static_cast<unsigned long long>(drops), static_cast<unsigned long long>(clips)));
  both(fmt("  輸出回呼耗時 / output callback: mean %.0f us, p99 %.0f us, p99.9 %.0f us, max %.0f us; 超過週期 70%%/90%%/100%%: %llu/%llu/%llu of %llu",
           pbT.meanUs, pbT.p99Us, pbT.p999Us, pbT.maxUs, static_cast<unsigned long long>(pbT.over70),
           static_cast<unsigned long long>(pbT.over90), static_cast<unsigned long long>(pbT.over100),
           static_cast<unsigned long long>(pbT.count)));
  both(fmt("  輸入回呼耗時 / input callback : mean %.0f us, p99 %.0f us, max %.0f us (%llu callbacks)", capT.meanUs,
           capT.p99Us, capT.maxUs, static_cast<unsigned long long>(capT.count)));
  both(fmt("  輸入回呼抖動 / input callback jitter (max): %.2f ms; 安全餘量 / safety margin: %.2f ms",
           session.engine().captureJitterMs(), session.engine().safetyMarginMs()));
  both(fmt("  估計延遲 / latency: 引擎內部 engine %.1f ms（量到 measured）+ 裝置緩衝 device buffers %.1f ms（推論 inferred）= %.1f ms",
           procMs, devMs, procMs + devMs));
  both("    （不含 OBS 自己的緩衝與 Windows 音效引擎的額外處理 / excludes OBS buffering and Windows audio engine extras）");
  if (tA > 0 && tLast - tA > 5.0 && ci.sampleRate && pi.sampleRate) {
    const double dt = tLast - tA;
    const double inPpm = (static_cast<double>(capLast - capA) / dt / ci.sampleRate - 1.0) * 1e6;
    const double outPpm = (static_cast<double>(pbLast - pbA) / dt / pi.sampleRate - 1.0) * 1e6;
    both(fmt("  時脈 / clocks vs. system clock: 麥克風 mic %+.1f ppm, 播放端點 output %+.1f ppm, 相對 relative %+.1f ppm",
             inPpm, outPpm, inPpm - outPpm));
    both(fmt("  引擎補償估計 / engine compensation estimate: %+.1f ppm（應接近上面的相對值 / should be close to relative）",
             estPpm));
    both("    （測試越久越準；60 秒的量測誤差約 ±10–30 ppm / longer runs are more accurate）");
  }
  if (endState != RunState::running)
    both("  引擎在測試中進入故障 / engine faulted during the test: " + faultReason);
  const bool ok = endState == RunState::running && under + over + drops == 0;
  both(std::string("  結果 / Result: ") +
       (ok ? "成功 PASS — 沒有斷音 / no dropouts"
           : (under + over + drops) <= 2 && endState == RunState::running ? "注意 WARN — 少量斷音，請再測一次並關閉其他重負載程式"
                                                                          : "失敗 FAIL — 斷音或故障，請看上面數字"));
}

void header() {
  both("Elitesand Audio Lab 真機測試工具 / Hardware check tool " + std::string(kToolVersion) + " (engine " +
       kEngineVersion + ")");
  char stamp[64];
  std::time_t t = std::time(nullptr);
  std::strftime(stamp, sizeof stamp, "%Y-%m-%d %H:%M", std::localtime(&t));
  both(std::string("日期 / date: ") + stamp);
  both("本報告只包含裝置名稱與量測數字；工具不連網。 This report contains only device names and measurements; the tool is offline.");
}

}  // namespace

int main(int argc, char** argv) {
#ifdef _WIN32
  SetConsoleOutputCP(CP_UTF8);
  SetConsoleCP(CP_UTF8);
#endif
  for (int i = 1; i < argc; ++i) {
    const std::string a = argv[i];
    if (a == "--null") g_opt.nullBackend = true;
    else if (a == "--auto") g_opt.autoMode = true;
    else if (a == "--seconds" && i + 1 < argc) {
      g_opt.passSeconds = std::max(3, std::atoi(argv[++i]));
      g_opt.coexistSeconds = std::max(2, std::min(10, g_opt.passSeconds));
    }
  }
  std::string err;
  auto be = createMiniaudioBackend(g_opt.nullBackend ? "miniaudio-null" : "miniaudio", err);
  header();
  if (!be) {
    both("無法初始化音訊後端 / Audio backend init failed: " + err);
    writeReport();
    ask("按 Enter 結束 / Press Enter to exit...");
    return 1;
  }
  both("音訊後端 / backend: " + be->name());
  if (!refreshDevices(*be)) {
    writeReport();
    ask("按 Enter 結束 / Press Enter to exit...");
    return 1;
  }
  bool listed = false;
  if (g_opt.autoMode) {
    listAll(true);
    coexistTest(*be, false);
    passthroughTest(*be);
    writeReport();
    return 0;
  }
  while (true) {
    say("");
    say("請選擇 / Choose:");
    say("  1) 列出所有裝置 / List all devices");
    say("  2) 共存測試（OBS 開著同一支麥克風）/ Coexistence test (OBS uses the same mic)");
    say("  3) 直通測試 60 秒 / Passthrough test (60 s)");
    say("  4) 【選做】獨占模式對照（會暫時搶走裝置）/ [Optional] Exclusive-mode comparison");
    say("  5) 寫出報告 / Write the report now");
    say("  0) 結束並寫出報告 / Exit and write the report");
    const std::string c = ask("> ");
    refreshDevices(*be);
    if (c == "1") {
      listAll(!listed);
      listed = true;
    } else if (c == "2") {
      if (!listed) listAll(true), listed = true;
      coexistTest(*be, false);
    } else if (c == "3") {
      if (!listed) listAll(true), listed = true;
      passthroughTest(*be);
    } else if (c == "4") {
      coexistTest(*be, true);
    } else if (c == "5") {
      writeReport();
    } else if (c == "0" || c == "q") {
      writeReport();
      ask("按 Enter 結束 / Press Enter to exit...");
      break;
    }
  }
  return 0;
}
