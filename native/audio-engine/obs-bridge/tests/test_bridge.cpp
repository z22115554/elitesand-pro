// SPDX-License-Identifier: MPL-2.0
// 傳輸層與備援狀態機的單元測試（不需要 OBS）。
//  - 傳輸：讀寫正確、版本與 epoch、讀取者落後、寫入者互斥、跨程序（fork）與寫入者被強制結束、併發讀寫不撕裂。
//  - 備援：以虛擬時間驅動「真的」共享記憶體＋FailoverMixer，量空白、重疊、對齊誤差、切換時間、
//    退避、鎖定、靜音意圖的所有組合、漂移。
#ifndef _USE_MATH_DEFINES
#define _USE_MATH_DEFINES  // MSVC 要先定義才有 M_PI；其他編譯器忽略
#endif
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <thread>
#include <vector>

#ifndef _WIN32
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>
#else
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#endif

#include "core/failover_mixer.h"
#include "transport/bridge_transport.h"

using namespace es::bridge;

static int g_fail = 0;
#define CHECK(cond)                                                                 \
  do {                                                                              \
    if (!(cond)) {                                                                  \
      std::fprintf(stderr, "CHECK FAILED %s:%d: %s\n", __FILE__, __LINE__, #cond); \
      ++g_fail;                                                                     \
    }                                                                               \
  } while (0)
#define CHECKF(cond, ...)                                                           \
  do {                                                                              \
    if (!(cond)) {                                                                  \
      std::fprintf(stderr, "CHECK FAILED %s:%d: %s -- ", __FILE__, __LINE__, #cond); \
      std::fprintf(stderr, __VA_ARGS__);                                            \
      std::fprintf(stderr, "\n");                                                   \
      ++g_fail;                                                                     \
    }                                                                               \
  } while (0)

static std::string uniqueChannel(const char* tag) {
  return std::string("t-") + tag + "-" + std::to_string(static_cast<unsigned>(currentPid() % 100000));
}

// ============================ 傳輸 ============================

static void testTransportBasics() {
  const std::string ch = uniqueChannel("basic");
  BridgeWriter w;
  std::string err;
  CHECKF(w.open(ch, 48000, 1, 240, err), "%s", err.c_str());
  BridgeWriter w2;
  CHECK(!w2.open(ch, 48000, 1, 240, err) && err == "writer_busy");
  CHECK(ShmRegion::writerLockHeld(ch));
  BridgeReader r;
  CHECKF(r.open(ch, err), "%s", err.c_str());
  BridgeSnapshot s = r.snapshot();
  CHECK(s.attached && s.epoch != 0 && s.sampleRate == 48000 && s.channels == 1 && s.writeFrames == 0);
  std::vector<float> blk(240);
  for (int b = 0; b < 10; ++b) {
    for (int i = 0; i < 240; ++i) blk[i] = static_cast<float>(b * 240 + i);
    w.write(blk.data(), 240, 1000000ull + b * 5000000ull);
  }
  s = r.snapshot();
  CHECK(s.writeFrames == 2400 && s.anchorFrame == 2160 && s.anchorNs == 1000000ull + 9 * 5000000ull);
  std::vector<float> dst(2 * 1000);
  std::uint32_t chOut = 0;
  std::uint32_t got = r.read(s.epoch, 100, 1000, dst.data(), chOut);
  CHECK(got == 1000 && chOut == 1);
  bool ok = true;
  for (std::uint32_t i = 0; i < got; ++i) ok = ok && dst[2 * i] == 100.0f + i && dst[2 * i + 1] == 100.0f + i;
  CHECK(ok);
  CHECK(r.read(s.epoch, 2300, 1000, dst.data(), chOut) == 100);  // 只到寫入位置
  CHECK(r.read(s.epoch + 1, 0, 10, dst.data(), chOut) == 0);     // epoch 不符
  // 讀取者落後超過容量：拒絕（不給已被覆寫的資料）
  for (int b = 0; b < 100; ++b) w.write(blk.data(), 240, 0);
  CHECK(r.read(s.epoch, 0, 10, dst.data(), chOut) == 0);
  // 狀態與啟用
  w.setStatus(kStRunning | kStDeliverable);
  w.setArm(kArmArmed, 77);
  s = r.snapshot();
  CHECK((s.status & kStDeliverable) && s.armState == kArmArmed && s.armToken == 77);
  // 槽位
  CHECK(r.claimSlot(monotonicNs()));
  r.slot()->wantRate.store(44100);
  CHECK(w.wantedRate(monotonicNs()) == 44100);
  CHECK(w.readers(monotonicNs()).size() == 1);
  // 正常結束：讀取者看到停用與 epoch 0
  w.close(true);
  s = r.snapshot();
  CHECK(s.epoch == 0 && s.armState == kArmDisarmed && (s.status & kStStopping));
  CHECK(!ShmRegion::writerLockHeld(ch));
  // 新的寫入者：新 epoch，讀取者不用重開
  CHECKF(w2.open(ch, 48000, 2, 240, err), "%s", err.c_str());
  BridgeSnapshot s2 = r.snapshot();
  CHECK(s2.epoch != 0 && s2.epoch != s.epoch && s2.channels == 2 && s2.armState == kArmUnknown);
  CHECK(w2.readers(monotonicNs()).size() == 1);  // 槽位保留
  r.close();
  w2.close(false);
  CHECK(!BridgeWriter().open("Bad_Name", 48000, 1, 240, err));
  std::fprintf(stderr, "transport basics ok\n");
}

static void testTransportConcurrent() {
  const std::string ch = uniqueChannel("conc");
  BridgeWriter w;
  std::string err;
  CHECK(w.open(ch, 48000, 2, 240, err));
  BridgeReader r;
  CHECK(r.open(ch, err));
  std::atomic<bool> stop{false};
  std::thread wt([&] {
    std::vector<float> blk(2 * 240);
    std::uint64_t f = 0;
    while (!stop.load()) {
      for (int i = 0; i < 240; ++i) {
        blk[2 * i] = static_cast<float>((f + i) % 16777216);
        blk[2 * i + 1] = -blk[2 * i];
      }
      w.write(blk.data(), 240, f);
      f += 240;
      if ((f / 240) % 4 == 0) std::this_thread::yield();
    }
  });
  const std::uint64_t epoch = r.snapshot().epoch;
  std::vector<float> dst(2 * 512);
  std::uint64_t pos = 0, torn = 0, reads = 0, skipped = 0;
  const auto t0 = std::chrono::steady_clock::now();
  while (std::chrono::steady_clock::now() - t0 < std::chrono::seconds(2)) {
    std::uint32_t chOut = 0;
    const std::uint32_t got = r.read(epoch, pos, 512, dst.data(), chOut);
    if (got == 0) {
      const std::uint64_t wf = r.snapshot().writeFrames;
      if (wf > pos + kCapacityFrames / 2) {  // 落後：跳到最新
        pos = wf - 1024;
        ++skipped;
      }
      continue;
    }
    ++reads;
    for (std::uint32_t i = 0; i < got; ++i) {
      const float want = static_cast<float>((pos + i) % 16777216);
      if (dst[2 * i] != want || dst[2 * i + 1] != -want) ++torn;
    }
    pos += got;
  }
  stop = true;
  wt.join();
  CHECKF(torn == 0, "torn=%llu", static_cast<unsigned long long>(torn));
  CHECK(reads > 100);
  std::fprintf(stderr, "transport concurrent ok: reads=%llu skips=%llu\n", static_cast<unsigned long long>(reads),
               static_cast<unsigned long long>(skipped));
}

#ifndef _WIN32
static void testTransportCrossProcess() {
  const std::string ch = uniqueChannel("xproc");
  std::string err;
  pid_t pid = fork();
  if (pid == 0) {
    BridgeWriter w;
    std::string e;
    if (!w.open(ch, 48000, 1, 240, e)) _exit(3);
    std::vector<float> blk(240, 0.25f);
    for (;;) {
      w.write(blk.data(), 240, monotonicNs());
      w.heartbeat(monotonicNs());
      usleep(5000);
    }
  }
  BridgeReader r;
  bool opened = false;
  for (int i = 0; i < 200 && !opened; ++i) {
    opened = r.open(ch, err) && r.snapshot().epoch != 0;
    if (!opened) usleep(5000);
  }
  CHECK(opened);
  usleep(100000);
  BridgeSnapshot s = r.snapshot();
  CHECK(s.epoch != 0 && s.writeFrames > 0 && s.pid == static_cast<std::uint64_t>(pid));
  BridgeWriter w;
  CHECK(!w.open(ch, 48000, 1, 240, err) && err == "writer_busy");
  kill(pid, SIGKILL);  // 模擬引擎被工作管理員結束
  waitpid(pid, nullptr, 0);
  const std::uint64_t wf = r.snapshot().writeFrames;
  usleep(50000);
  CHECK(r.snapshot().writeFrames == wf);  // 不再前進（epoch 留著：讀取者要靠心跳與進度判斷）
  CHECK(r.snapshot().epoch == s.epoch);
  CHECKF(w.open(ch, 48000, 1, 240, err), "%s", err.c_str());  // 鎖隨程序消失而釋放
  CHECK(r.snapshot().epoch != s.epoch);
  w.close(false);
  std::fprintf(stderr, "transport cross-process ok\n");
}
#endif

// 寫入鎖不綁執行緒：A 執行緒開（之後 A 仍活著）、別的執行緒關，同一程序馬上可以再開；持有期間其他執行緒開不到。
// （Windows 舊版用具名 mutex：關閉的不是取得它的執行緒時不會放開，要等 A 執行緒結束。）
static void testWriterLockAcrossThreads() {
  const std::string ch = uniqueChannel("thr");
  std::string err;
  BridgeWriter w;
  std::atomic<int> phase{0};
  bool okA = false;
  std::thread a([&] {
    okA = w.open(ch, 48000, 1, 240, err);
    phase.store(1);
    while (phase.load() != 2) std::this_thread::sleep_for(std::chrono::milliseconds(1));  // A 保持存活
  });
  while (phase.load() != 1) std::this_thread::sleep_for(std::chrono::milliseconds(1));
  CHECKF(okA, "%s", err.c_str());
  // 持有中：另一個執行緒、同一程序 → writer_busy
  bool busyB = false;
  std::thread b([&] {
    BridgeWriter w2;
    std::string e;
    busyB = !w2.open(ch, 48000, 1, 240, e) && e == "writer_busy";
  });
  b.join();
  CHECK(busyB);
  CHECK(ShmRegion::writerLockHeld(ch));
  // 主執行緒（不是 A）關閉：A 還活著，鎖也要立刻放開
  w.close(false);
  CHECK(!ShmRegion::writerLockHeld(ch));
  BridgeWriter w3;
  CHECKF(w3.open(ch, 48000, 1, 240, err), "reopen after close on another thread (opener alive): %s", err.c_str());
  // 再換一條執行緒關閉 w3（主執行緒開的，主執行緒仍活著）→ 再開仍可
  std::thread d([&] { w3.close(false); });
  d.join();
  BridgeWriter w4;
  CHECKF(w4.open(ch, 48000, 1, 240, err), "%s", err.c_str());
  w4.close(false);
  CHECK(!ShmRegion::writerLockHeld(ch));
  phase.store(2);
  a.join();
  std::fprintf(stderr, "writer lock across threads ok\n");
}

#ifdef _WIN32
// Windows 跨程序：子程序（本執行檔 --child-writer）持有寫入端 → 這裡開不到；
// 以 TerminateProcess 強制結束（等同工作管理員結束工作）→ 鎖由系統放開，可以再開，讀取者看到新 epoch。
static int childWriterMain(const char* ch) {
  BridgeWriter w;
  std::string e;
  if (!w.open(ch, 48000, 1, 240, e)) return 3;
  std::vector<float> blk(240, 0.25f);
  for (;;) {
    w.write(blk.data(), 240, monotonicNs());
    w.heartbeat(monotonicNs());
    Sleep(5);
  }
}

static void testTransportCrossProcessWin(const char* self) {
  const std::string ch = uniqueChannel("xprocw");
  std::string err;
  std::string cmd = std::string("\"") + self + "\" --child-writer " + ch;
  STARTUPINFOA si{};
  si.cb = sizeof si;
  PROCESS_INFORMATION pi{};
  std::vector<char> line(cmd.begin(), cmd.end());
  line.push_back('\0');
  if (!CreateProcessA(nullptr, line.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) {
    CHECKF(false, "CreateProcess failed %lu", static_cast<unsigned long>(GetLastError()));
    return;
  }
  BridgeReader r;
  bool opened = false;
  for (int i = 0; i < 400 && !opened; ++i) {
    opened = r.open(ch, err) && r.snapshot().epoch != 0;
    if (!opened) Sleep(5);
  }
  CHECK(opened);
  Sleep(100);
  BridgeSnapshot s = r.snapshot();
  CHECK(s.epoch != 0 && s.writeFrames > 0 && s.pid == static_cast<std::uint64_t>(pi.dwProcessId));
  CHECK(ShmRegion::writerLockHeld(ch));
  BridgeWriter w;
  CHECK(!w.open(ch, 48000, 1, 240, err) && err == "writer_busy");
  TerminateProcess(pi.hProcess, 9);
  WaitForSingleObject(pi.hProcess, 5000);
  CloseHandle(pi.hThread);
  CloseHandle(pi.hProcess);
  CHECK(!ShmRegion::writerLockHeld(ch));
  CHECK(r.snapshot().epoch == s.epoch);  // epoch 留著（像被強制結束），讀取者靠心跳判斷
  CHECKF(w.open(ch, 48000, 1, 240, err), "%s", err.c_str());
  CHECK(r.snapshot().epoch != s.epoch);
  w.close(false);
  std::fprintf(stderr, "transport cross-process (windows) ok\n");
}
#endif

// ============================ 備援（虛擬時間） ============================

class ReaderFeed final : public ProcessedFeed {
 public:
  explicit ReaderFeed(BridgeReader& r) : r_(r) {}
  BridgeSnapshot snapshot() override { return r_.snapshot(); }
  std::uint32_t read(std::uint64_t e, std::uint64_t p, std::uint32_t f, float* d, std::uint32_t& c) override {
    return r_.read(e, p, f, d, c);
  }

 private:
  BridgeReader& r_;
};

constexpr double kRate = 48000.0;
constexpr std::uint64_t kMs = 1000000ull;

struct Sim {
  std::string ch;
  BridgeWriter w;
  BridgeReader rd;
  ReaderFeed feed{rd};
  RawRing raw;
  FailoverMixer mix;
  std::uint64_t t = 1000000000000ull;  // 虛擬單調時鐘
  // 引擎（寫入者）
  bool writerAlive = false, hbAlive = false;
  double engLatMs = 15.0, ppm = 0.0;
  std::uint64_t wStart = 0, produced = 0;
  std::uint64_t status = kStRunning | kStDeliverable;
  std::uint64_t stallUntil = 0;
  std::function<float(double)> sigA = [](double tc) { return 0.5f * static_cast<float>(std::sin(2 * M_PI * 1000.0 * tc)); };
  std::function<float(double)> sigB = [](double tc) { return 0.5f * static_cast<float>(std::sin(2 * M_PI * 3000.0 * tc)); };
  // 備援來源
  bool rawAlive = true, rawMuted = false, outputPaused = false;
  double rawLatMs = 12.0;
  std::uint64_t nextRaw = 0;
  ExternalIntent ext{true, false};
  // 輸出紀錄
  std::vector<float> out;
  bool stereoWithMonoBackup = false;
  float lastRight = 0;
  std::vector<double> outContent;  // 每個樣本的內容時間（秒）
  std::vector<MixState> outState;  // 每個區塊
  std::vector<std::uint64_t> outTs;

  explicit Sim(const char* tag, MixerConfig cfg = MixerConfig{}) : ch(uniqueChannel(tag)), mix(cfg) {
    raw.setArrivalClock([](void* p) { return static_cast<Sim*>(p)->t; }, this);
  }
  ~Sim() {
    rd.close();
    w.close(false);
  }
  void startWriter(std::uint32_t arm, std::uint64_t token) {
    std::string err;
    if (!w.open(ch, 48000, stereoWithMonoBackup ? 2 : 1, 240, err))
      std::fprintf(stderr, "writer open failed: %s\n", err.c_str());
    w.setArm(arm, token);
    w.setStatus(status);
    w.heartbeat(t);
    wStart = t;
    produced = 0;
    writerAlive = hbAlive = true;
    if (!rd.isOpen()) rd.open(ch, err);
  }
  void killWriter() { writerAlive = hbAlive = false; }  // 不清 epoch（像被強制結束）
  void step() {
    t += kMs;
    if (writerAlive && t >= stallUntil) {
      const double target = (t - wStart) / 1e9 * kRate * (1.0 + ppm * 1e-6);
      std::vector<float> blk(stereoWithMonoBackup ? 480 : 240);
      while (produced + 240 <= target) {
        const double tc0 = wStart / 1e9 - engLatMs / 1000.0 + produced / (kRate * (1.0 + ppm * 1e-6));
        for (int i = 0; i < 240; ++i) {
          const float sample = sigA(tc0 + i / (kRate * (1.0 + ppm * 1e-6)));
          if (stereoWithMonoBackup) {
            blk[2*i] = sample;
            blk[2*i+1] = 2 * sample;
          } else blk[i] = sample;
        }
        w.write(blk.data(), 240, static_cast<std::uint64_t>(tc0 * 1e9));
        produced += 240;
      }
    }
    if (hbAlive) {
      w.heartbeat(t);
      w.setStatus(status);
    }
    if (rawAlive && t >= nextRaw) {
      nextRaw = t + 10 * kMs;
      std::vector<float> pl(480);
      const double tc0 = t / 1e9 - rawLatMs / 1000.0 - 0.010;
      for (int i = 0; i < 480; ++i) pl[i] = sigB(tc0 + i / kRate);
      const float* planes[2] = {pl.data(), pl.data()};
      raw.push(planes, stereoWithMonoBackup ? 1 : 2, 480, static_cast<std::uint64_t>(tc0 * 1e9), rawMuted, 1.0f);
    }
    if (outputPaused) return; // 模擬只有輸出執行緒被耽擱，兩個音訊來源照常送封包
    rd.publishHeartbeat(t);
    while (mix.due(t)) {
      std::vector<float> l(mix.config().blockFrames), r(mix.config().blockFrames);
      float* planes[2] = {l.data(), r.data()};
      const std::uint64_t ts = mix.process(t, feed, raw, ext, planes);
      lastRight = r.back();
      const double align = mix.stats().alignMs / 1000.0;
      for (std::uint32_t i = 0; i < l.size(); ++i) {
        out.push_back(l[i]);
        outContent.push_back(ts / 1e9 - align + i / kRate);
      }
      outState.push_back(mix.stats().state);
      outTs.push_back(ts);
    }
  }
  void run(double seconds) {
    const std::uint64_t end = t + static_cast<std::uint64_t>(seconds * 1e9);
    while (t < end) step();
  }
};

// 每 1 ms 一個視窗：1000 Hz（處理後）與 3000 Hz（備援）的振幅
struct Bands {
  std::vector<double> a, b;
};
static Bands analyze(const std::vector<float>& x, std::size_t from, std::size_t to) {
  Bands r;
  const int win = 48;
  for (std::size_t s = from; s + win <= to; s += win) {
    double ar = 0, ai = 0, br = 0, bi = 0;
    for (int i = 0; i < win; ++i) {
      const double v = x[s + i];
      ar += v * std::cos(2 * M_PI * 1000.0 * i / kRate);
      ai += v * std::sin(2 * M_PI * 1000.0 * i / kRate);
      br += v * std::cos(2 * M_PI * 3000.0 * i / kRate);
      bi += v * std::sin(2 * M_PI * 3000.0 * i / kRate);
    }
    r.a.push_back(2.0 / win * std::hypot(ar, ai));
    r.b.push_back(2.0 / win * std::hypot(br, bi));
  }
  return r;
}
struct Transition {
  int gapMs = 0, overlapMs = 0, aOnly = 0, bOnly = 0, silent = 0;
};
static Transition measure(const std::vector<float>& x, std::size_t from, std::size_t to) {
  const Bands b = analyze(x, from, to);
  Transition t;
  for (std::size_t i = 0; i < b.a.size(); ++i) {
    const bool A = b.a[i] > 0.05, B = b.b[i] > 0.05;
    if (A && B) ++t.overlapMs;
    else if (A) ++t.aOnly;
    else if (B) ++t.bOnly;
    else ++t.silent;
  }
  t.gapMs = t.silent;
  return t;
}
static std::size_t idxAt(const Sim& s, double secondsFromNow) {
  return s.out.size() + static_cast<std::size_t>(secondsFromNow * kRate);
}

static void testStereoToMonoBackup() {
  for (const auto channels : {1u, 2u}) {
    MixerConfig cfg;
    cfg.outChannels = channels;
    Sim s("stereo", cfg);
    s.stereoWithMonoBackup = true;
    s.sigA = [](double) { return .2f; };  // stereo program .2 / .4
    s.sigB = [](double) { return .125f; };  // mono source on both channels
    s.startWriter(kArmArmed, 1004);
    s.run(15.0);
    CHECK(s.mix.stats().state == MixState::processed);
    CHECK(std::abs(s.out.back() - (channels == 1 ? .3f : .2f)) < 1e-5f);
    if (channels == 2) CHECK(std::abs(s.lastRight - .4f) < 1e-5f);
    const auto cut = s.out.size();
    s.killWriter();
    s.run(1.0);
    CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().failovers == 1);
    CHECK(*std::min_element(s.out.begin()+cut,s.out.end()) > .12f);
    CHECK(std::abs(s.out.back() - .125f) < 1e-5f);
    if (channels == 2) CHECK(std::abs(s.lastRight - .125f) < 1e-5f);
  }
}

static void testStartupAndArm() {
  Sim s("arm");
  s.startWriter(kArmUnknown, 0);
  s.run(15.0);
  // 沒有啟用：一直走原始麥克風（不是無聲）
  Transition t0 = measure(s.out, static_cast<std::size_t>(0.5 * kRate), s.out.size());
  CHECKF(t0.aOnly == 0 && t0.overlapMs == 0 && t0.silent == 0, "a=%d ov=%d silent=%d", t0.aOnly, t0.overlapMs, t0.silent);
  CHECK(s.mix.stats().readerState == kRsIdle);
  // 啟用：引擎已穩定超過 10 秒，備援訊號一直很大聲（沒有空檔）→ 等 4 秒後照樣淡化切回
  s.w.setArm(kArmArmed, 1001);
  const std::size_t armIdx = s.out.size();
  s.run(6.0);
  CHECK(s.mix.stats().state == MixState::processed);
  Transition t1 = measure(s.out, armIdx, s.out.size());
  CHECKF(t1.gapMs == 0, "gap=%d", t1.gapMs);
  CHECKF(t1.overlapMs >= 10 && t1.overlapMs <= 35, "overlap=%d", t1.overlapMs);
  std::fprintf(stderr, "startup/arm: switched after quiet-wait, overlap %d ms, gap %d ms, align %.1f ms\n", t1.overlapMs,
               t1.gapMs, s.mix.stats().alignMs);
}

static void testManualDisarm() {
  Sim s("manual");
  s.startWriter(kArmArmed, 71);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  const auto from = s.out.size();
  s.w.setArm(kArmDisarmed, 71);
  s.run(0.3);
  CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().readerState == kRsIdle);
  CHECK(s.mix.stats().reason == kRrDisarmed && s.mix.stats().failuresRecent == 0);
  CHECK(measure(s.out, from, s.out.size()).gapMs <= 1);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::raw && !s.mix.stats().armed);
  s.w.setArm(kArmArmed, 72);
  s.run(6.0);
  CHECK(s.mix.stats().state == MixState::processed && s.mix.stats().armed);
}

static void testQuietSwitch() {
  Sim s("quiet");
  // 備援訊號每 2 秒有 0.4 秒的空檔（句子之間）
  s.sigB = [](double tc) {
    const double ph = std::fmod(tc, 2.0);
    return ph > 1.6 ? 0.0f : 0.5f * static_cast<float>(std::sin(2 * M_PI * 3000.0 * tc));
  };
  s.startWriter(kArmArmed, 5);
  std::size_t i0 = s.out.size();
  s.run(9.0);
  CHECK(s.mix.stats().state == MixState::raw);  // 還沒滿 10 秒
  s.run(4.0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 切換發生在空檔：找第一個 processed 區塊對應的內容時間
  double switchContent = -1;
  for (std::size_t b = 0; b < s.outState.size(); ++b)
    if (s.outState[b] != MixState::raw) {
      switchContent = s.outContent[b * s.mix.config().blockFrames];
      break;
    }
  const double ph = std::fmod(switchContent, 2.0);
  CHECKF(ph > 1.6 && ph < 2.0, "switch content phase %.3f", ph);
  (void)i0;
  std::fprintf(stderr, "quiet switch: content phase %.3f s (gap window 1.6–2.0)\n", ph);
}

struct FailoverResult {
  double decisionMs = 0;
  Transition tr;
};
static FailoverResult killAndMeasure(Sim& s, double settle = 1.0) {
  const std::uint64_t killAt = s.t;
  const std::size_t i0 = s.out.size();
  s.killWriter();
  s.run(settle);
  FailoverResult r;
  r.decisionMs = (s.mix.stats().lastFailoverNs - killAt) / 1e6;
  r.tr = measure(s.out, i0 > 4800 ? i0 - 4800 : 0, s.out.size());
  return r;
}

static void testFailoverBackoffLockout() {
  Sim s("fail");
  s.startWriter(kArmArmed, 9);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 第 1 次：殺掉引擎
  FailoverResult f1 = killAndMeasure(s);
  CHECK(s.mix.stats().state == MixState::raw);
  CHECKF(f1.tr.gapMs == 0, "gap=%d", f1.tr.gapMs);
  CHECKF(f1.tr.overlapMs <= 25, "overlap=%d", f1.tr.overlapMs);
  CHECKF(f1.decisionMs < 50, "decision=%.1f", f1.decisionMs);
  CHECK(s.mix.stats().hardCuts == 0);
  std::fprintf(stderr, "failover #1: decided %.1f ms after kill, overlap %d ms, gap %d ms, xfade %.1f ms\n",
               f1.decisionMs, f1.tr.overlapMs, f1.tr.gapMs, s.mix.stats().lastXfadeMs);
  // 引擎重啟（狀態未知 → 沿用已啟用），要求 10 秒
  s.startWriter(kArmUnknown, 0);
  s.run(9.0);
  CHECK(s.mix.stats().state == MixState::raw);
  s.run(6.0);  // 10 秒＋最多 4 秒等空檔
  CHECK(s.mix.stats().state == MixState::processed);
  // 第 2 次：要求 30 秒
  killAndMeasure(s);
  CHECK(s.mix.stats().failuresRecent == 2);
  s.startWriter(kArmUnknown, 0);
  s.run(25.0);
  CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().stableNeededMs == 30000.0);
  s.run(10.0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 第 3 次（10 分鐘內）：鎖定
  killAndMeasure(s);
  CHECK(s.mix.stats().lockedOut && s.mix.stats().readerState == kRsLockedOut && s.mix.stats().reason == kRrLockout);
  s.startWriter(kArmUnknown, 0);
  s.run(15.0 * 60.0);
  CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().lockedOut);
  // 使用者重新啟用（新的識別碼）→ 解除鎖定、穩定後切回
  s.w.setArm(kArmArmed, 10);
  s.run(5.0);
  CHECK(!s.mix.stats().lockedOut && s.mix.stats().state == MixState::processed);
  std::fprintf(stderr, "backoff/lockout ok (failovers=%llu returns=%llu)\n",
               static_cast<unsigned long long>(s.mix.stats().failovers), static_cast<unsigned long long>(s.mix.stats().returns));
}

static void testStallsAndHeartbeat() {
  Sim s("stall");
  s.engLatMs = 25.0; // Exercise the minimum reserve, independent of the initial alignment.
  s.startWriter(kArmArmed, 3);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 寫入端卡 15 ms：不切換
  s.stallUntil = s.t + 15 * kMs;
  s.run(1.0);
  CHECKF(s.mix.stats().failovers == 0, "failovers=%llu", static_cast<unsigned long long>(s.mix.stats().failovers));
  // Delayed publication can recover before the reader runs out. In that
  // case keep the processed mix (including music) without a backup detour.
  s.stallUntil = s.t + 40 * kMs;
  s.run(1.0);
  CHECK(s.mix.stats().failovers == 0 && s.mix.stats().procUnderruns == 0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 卡 60 ms：切換，且沒有空白
  const std::size_t i0 = s.out.size();
  s.stallUntil = s.t + 60 * kMs;
  s.run(1.0);
  CHECK(s.mix.stats().failovers == 1);
  Transition tr = measure(s.out, i0, s.out.size());
  CHECKF(tr.gapMs == 0, "gap=%d", tr.gapMs);
  // 寫入端恢復：10 秒後自動切回
  s.run(15.0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 心跳停但音訊還在：視為引擎不健康（250 ms）
  s.hbAlive = false;
  s.run(0.5);
  CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().reason == kRrEngineGone);
  s.hbAlive = true;
  // 這已經是 10 分鐘內第 2 次：要求 30 秒
  CHECK(s.mix.stats().stableNeededMs == 30000.0);
  s.run(35.0);
  CHECK(s.mix.stats().state == MixState::processed);
  // 引擎回報不可用（故障）：立即切換
  s.status = kStRunning;  // 沒有 Deliverable
  s.run(0.2);
  // 10 分鐘內第 3 次失敗：鎖定在原始麥克風
  CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().lockedOut && s.mix.stats().reason == kRrLockout);
  s.status = kStRunning | kStDeliverable;
  std::fprintf(stderr, "stalls/heartbeat ok\n");
}

static void testCleanStop() {
  Sim s("clean");
  s.startWriter(kArmArmed, 4);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  const std::size_t i0 = s.out.size();
  s.w.close(true);  // 聲嶼正常關閉
  s.writerAlive = s.hbAlive = false;
  s.run(1.0);
  CHECK(s.mix.stats().state == MixState::raw && !s.mix.stats().armed);
  Transition tr = measure(s.out, i0, s.out.size());
  CHECKF(tr.gapMs <= 1, "gap=%d", tr.gapMs);
  // 下一個引擎（狀態未知）：已停用，不會自動切回
  s.startWriter(kArmUnknown, 0);
  s.run(30.0);
  CHECK(s.mix.stats().state == MixState::raw && s.mix.stats().readerState == kRsIdle);
  std::fprintf(stderr, "clean stop ok (gap %d ms)\n", tr.gapMs);
}

// OBS 重開（新的外掛實例）時，被強制結束的引擎留下的「已啟用」不可沿用
static void testStaleArmAfterObsRestart() {
  Sim s("stale");
  s.startWriter(kArmArmed, 42);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  s.killWriter();
  s.run(1.0);
  s.mix = FailoverMixer(s.mix.config());  // OBS 重開：外掛從頭開始
  s.run(2.0);
  CHECK(!s.mix.stats().armed && s.mix.stats().readerState == kRsIdle);
  // 新引擎（狀態未知）：仍未啟用，不會自動切到處理後人聲
  s.startWriter(kArmUnknown, 0);
  s.run(20.0);
  CHECK(s.mix.stats().state == MixState::raw && !s.mix.stats().armed);
  // 活著的引擎回報已啟用（例如 OBS 重開時聲嶼仍在跑且已啟用）→ 沿用
  s.w.setArm(kArmArmed, 43);
  s.run(6.0);
  CHECK(s.mix.stats().armed && s.mix.stats().state == MixState::processed);
  std::fprintf(stderr, "stale arm after OBS restart ok\n");
}

// 靜音意圖：備援絕不打開使用者靜音的麥克風
static double peakIn(const Sim& s, std::size_t from) {
  double p = 0;
  for (std::size_t i = from; i < s.out.size(); ++i) p = std::max(p, static_cast<double>(std::fabs(s.out[i])));
  return p;
}
static void testMutePrivacy() {
  // (1) 走處理後時使用者靜音備援來源 → 兩路都靜音
  {
    Sim s("mute1");
    s.startWriter(kArmArmed, 1);
    s.run(16.0);
    s.rawMuted = true;
    s.ext.backupMuted = true;
    s.run(0.1);
    std::size_t i0 = s.out.size();
    s.run(2.0);
    CHECK(peakIn(s, i0) == 0.0);
    // 靜音期間引擎當掉 → 仍然靜音
    s.killWriter();
    i0 = s.out.size();
    s.run(3.0);
    CHECK(peakIn(s, i0) == 0.0 && s.mix.stats().state == MixState::raw);
    // 解除靜音 → 原始麥克風出聲，且不會放出靜音期間擷取的內容
    const std::uint64_t unmuteAt = s.t;
    s.rawMuted = false;
    s.ext.backupMuted = false;
    i0 = s.out.size();
    s.run(1.0);
    bool leak = false;
    for (std::size_t i = i0; i < s.out.size(); ++i)
      if (s.outContent[i] < unmuteAt / 1e9 - 0.001 && s.out[i] != 0.0f) {
        if (!leak)
          std::fprintf(stderr, "leak at %zu: content %.6f unmute %.6f out %.4f align %.2f state %s\n", i,
                       s.outContent[i], unmuteAt / 1e9, s.out[i], s.mix.stats().alignMs,
                       FailoverMixer::stateName(s.outState[i / s.mix.config().blockFrames]));
        leak = true;
      }
    CHECK(!leak);
    CHECK(peakIn(s, i0) > 0.3);
  }
  // (2) 走原始麥克風時（引擎掛著）按靜音、引擎恢復、穩定、切回 → 整段都靜音；切回前後解除靜音才出聲
  {
    Sim s("mute2");
    s.startWriter(kArmArmed, 1);
    s.run(16.0);
    s.killWriter();
    s.run(1.0);
    s.ext.backupMuted = true;  // 只有 obs_source_muted（例如 OBS 重開後沒有封包）
    s.rawAlive = false;
    s.run(0.1);
    std::size_t i0 = s.out.size();
    s.startWriter(kArmUnknown, 0);
    s.run(20.0);
    CHECK(s.mix.stats().state == MixState::processed);  // 靜音中照樣切回（空檔＝靜音）
    CHECK(peakIn(s, i0) == 0.0);
    s.ext.backupMuted = false;
    s.rawAlive = true;
    s.run(1.0);
    CHECK(peakIn(s, s.out.size() - 4800) > 0.3);
  }
  // (3) 按住說話（PTT）的 muted 旗標只在封包裡：放開時靜音
  {
    Sim s("mute3");
    s.startWriter(kArmArmed, 1);
    s.run(16.0);
    s.rawMuted = true;  // 封包帶 muted（PTT 沒按）
    s.run(0.2);
    std::size_t i0 = s.out.size();
    s.run(1.0);
    CHECK(peakIn(s, i0) == 0.0);
    s.killWriter();
    i0 = s.out.size();
    s.run(1.0);
    CHECK(peakIn(s, i0) == 0.0);
  }
  // (4) 聲嶼端靜音後引擎當掉：備援保持靜音（閂鎖）；新引擎狀態未知 → 仍靜音；
  //     新引擎明確回報未靜音、或使用者在 OBS 端把我們的來源取消靜音 → 才出聲
  {
    Sim s("mute4");
    s.status = kStRunning | kStDeliverable | kStMuteKnown | kStUserMuted;
    s.startWriter(kArmArmed, 1);
    s.run(16.0);
    s.killWriter();
    std::size_t i0 = s.out.size();
    s.run(2.0);
    CHECK(peakIn(s, i0) == 0.0 && s.mix.stats().engineMuteLatched);
    s.status = kStRunning | kStDeliverable;
    s.startWriter(kArmUnknown, 0);
    i0 = s.out.size();
    s.run(20.0);
    CHECK(peakIn(s, i0) == 0.0);
    s.status = kStRunning | kStDeliverable | kStMuteKnown;
    s.run(1.0);
    CHECK(peakIn(s, s.out.size() - 4800) > 0.3);
    s.status = kStRunning | kStDeliverable | kStMuteKnown | kStUserMuted;
    s.run(0.5);
    s.killWriter();
    s.run(1.0);
    i0 = s.out.size();
    s.run(1.0);
    CHECK(peakIn(s, i0) == 0.0);
    s.mix.clearEngineMuteLatch();
    s.run(0.5);
    CHECK(peakIn(s, s.out.size() - 4800) > 0.3);
  }
  // (5) 沒有設定備援：引擎掛掉就是無聲（不會去開任何其他來源）
  {
    Sim s("mute5");
    s.ext.backupConfigured = false;
    s.startWriter(kArmArmed, 1);
    s.run(16.0);
    CHECK(s.mix.stats().state == MixState::processed);
    s.killWriter();
    std::size_t i0 = s.out.size() + 4800;
    s.run(1.0);
    CHECK(peakIn(s, i0) == 0.0 && s.mix.stats().readerState == kRsNoBackup);
  }
  std::fprintf(stderr, "mute privacy ok\n");
}

// PTT / 按住靜音的意圖可能只存在封包旗標中。音訊過期並非解除靜音。
static void testPacketMuteSurvivesStaleBackup() {
  const auto recentPeak = [](const Sim& s) { return peakIn(s, s.out.size() - 4800); };
  {
    Sim s("pttg");
    s.startWriter(kArmArmed, 111);
    s.run(16.0);
    CHECK(s.mix.stats().state == MixState::processed && recentPeak(s) > 0.3);
    // 未靜音的備援封包過期：處理後路徑應維持正常，不因過期本身擅自靜音。
    s.rawAlive = false;
    s.run(0.9);
    CHECK(s.mix.stats().state == MixState::processed && recentPeak(s) > 0.3);
    s.rawAlive = true;
    s.rawMuted = true;
    s.run(0.25);
    CHECK(recentPeak(s) == 0.0 && s.mix.stats().muteGate);
    CHECK(s.ext.backupConfigured && !s.ext.backupMuted); // 只靠封包的 PTT 旗標
    const auto last = s.raw.state();
    const auto writerEpoch = s.rd.snapshot().epoch;
    const std::size_t from = s.out.size();
    s.rawAlive = false;
    s.run(1.2);
    const auto stale = s.raw.state();
    CHECK(stale.generation == last.generation && stale.packets == last.packets && stale.lastMuted);
    CHECK(s.t - stale.lastPacketNs > s.mix.config().rawStaleMs * kMs);
    CHECK(s.rd.snapshot().epoch == writerEpoch && s.rd.snapshot().heartbeatNs == s.t);
    CHECK(s.mix.stats().state == MixState::processed);
    CHECKF(peakIn(s, from) == 0.0 && s.mix.stats().muteGate, "stale muted peak %.6f", peakIn(s, from));

    // 同一備援來源，不因聲嶼當掉又重啟的 epoch 變更取消明確靜音。
    s.killWriter();
    s.run(0.8);
    s.startWriter(kArmUnknown, 0);
    s.run(16.0);
    CHECK(s.rd.snapshot().epoch != writerEpoch && s.mix.stats().state == MixState::processed);
    CHECK(s.raw.state().generation == last.generation && s.raw.state().lastMuted);
    CHECKF(recentPeak(s) == 0.0 && s.mix.stats().muteGate, "restarted writer muted peak %.6f", recentPeak(s));

    // 新的未靜音封包才解除此意圖，且不能放出解除之前的內容。
    const std::uint64_t unmuteAt = s.t;
    const std::size_t release = s.out.size();
    s.rawMuted = false;
    s.rawAlive = true;
    s.run(0.6);
    CHECK(s.raw.state().generation == last.generation && !s.raw.state().lastMuted);
    CHECK(recentPeak(s) > 0.3);
    bool leak = false;
    for (std::size_t i = release; i < s.out.size(); ++i)
      if (s.outContent[i] < unmuteAt / 1e9 - 0.001 && s.out[i] != 0.0f) leak = true;
    CHECK(!leak);

    // 明確更換來源：外掛重新綁定時重設 RawRing，不能保留舊來源的封包意圖。
    s.rawMuted = true;
    s.run(0.25);
    s.rawAlive = false;
    s.run(0.15);
    CHECK(recentPeak(s) == 0.0);
    const auto gen = s.raw.state().generation;
    s.raw.reset();
    s.run(0.6);
    CHECK(s.raw.state().generation > gen && s.raw.state().packets == 0);
    CHECK(recentPeak(s) > 0.3);
    s.rawMuted = false;
    s.rawAlive = true;
    s.run(0.4);
    CHECK(recentPeak(s) > 0.3);

    // 不再綁定備援，即使舊緩衝尚待清除，也不屬於目前來源。
    s.rawMuted = true;
    s.run(0.25);
    s.rawAlive = false;
    s.run(0.12);
    CHECK(recentPeak(s) == 0.0);
    s.ext.backupConfigured = false;
    s.run(0.6);
    CHECK(s.raw.state().lastMuted && recentPeak(s) > 0.3);
    s.raw.reset();
  }
  // 原本就沒有收到封包的來源，不可因為沒有資料而自行靜音。
  // OBS 直接提供的靜音／解除仍照舊有效。
  {
    Sim s("pttnone");
    s.rawAlive = false;
    s.startWriter(kArmArmed, 112);
    s.run(16.0);
    CHECK(s.raw.state().packets == 0 && s.mix.stats().state == MixState::processed);
    CHECK(recentPeak(s) > 0.3);
    s.ext.backupMuted = true;
    s.run(0.25);
    CHECK(recentPeak(s) == 0.0);
    s.ext.backupMuted = false;
    s.run(0.6);
    CHECK(recentPeak(s) > 0.3);
  }
  // 沒有按住說話／按住靜音：麥克風被獨佔而不再有封包後，使用者在 OBS 解除靜音必須有效，
  // 且不能放出解除之前的內容。開著按鍵時同樣的情況維持靜音。
  for (const bool keys : {false, true}) {
    Sim s(keys ? "pttkeys" : "pttplain");
    s.ext.backupPushKeys = keys;
    s.startWriter(kArmArmed, 113);
    s.run(16.0);
    CHECK(s.mix.stats().state == MixState::processed && recentPeak(s) > 0.3);
    s.ext.backupMuted = s.rawMuted = true;
    s.run(0.25);
    CHECK(recentPeak(s) == 0.0);
    s.rawAlive = false;
    s.run(1.2);
    CHECK(recentPeak(s) == 0.0 && s.raw.state().lastMuted);
    const std::uint64_t unmuteAt = s.t;
    const std::size_t release = s.out.size();
    s.ext.backupMuted = false;
    s.run(0.6);
    CHECKF(keys ? recentPeak(s) == 0.0 : recentPeak(s) > 0.3, "stale unmute peak %.6f", recentPeak(s));
    bool leak = false;
    for (std::size_t i = release; i < s.out.size(); ++i)
      if (s.outContent[i] < unmuteAt / 1e9 - 0.001 && s.out[i] != 0.0f) leak = true;
    CHECK(!leak);
  }
  std::fprintf(stderr, "stale packet mute intent checked\n");
}

// 輸出執行緒沒讀取封包狀態時，PTT 可能已完成一次靜音及解除；
// 之後仍需拒絕這段已緩衝的音訊，但不要因消費者晚醒而延長明確已解除的靜音。
static void testMissedPacketMute() {
  const auto exercise = [](Sim& s, double mutedSeconds, double unmutedSeconds, bool rebind = false) {
    const auto path = s.mix.stats().state;
    CHECK(path == MixState::processed || path == MixState::raw);
    CHECK(peakIn(s, s.out.size() - 4800) > 0.3);
    const auto from = s.out.size();
    const auto start = s.t;
    s.outputPaused = true;
    if (rebind) s.raw.reset(); // 新 generation 的兩個轉換可能都發生在消費者下次讀取前
    const auto before = s.raw.state();
    const auto epoch = s.rd.snapshot().epoch;
    s.rawMuted = true;
    s.run(mutedSeconds);
    const auto positive = s.raw.state();
    CHECK(positive.lastMuted && positive.packets > before.packets);
    const auto unmute = s.t;
    s.rawMuted = false;
    s.run(unmutedSeconds);
    const auto after = s.raw.state();
    const auto resume = s.t;
    CHECK(!after.lastMuted && after.packets > positive.packets && after.generation == before.generation);
    CHECK(s.out.size() == from && s.rd.snapshot().epoch == epoch && s.rd.snapshot().heartbeatNs == s.t);
    s.outputPaused = false;
    s.run(0.45);
    std::size_t seen = 0, afterRelease = 0;
    double leaked = 0.0, released = 0.0;
    for (std::size_t i = from; i < s.out.size(); ++i) {
      const double tc = s.outContent[i];
      if (tc >= start / 1e9 + 0.001 && tc < unmute / 1e9 - 0.001) {
        ++seen;
        leaked = std::max(leaked, static_cast<double>(std::fabs(s.out[i])));
      }
      // 封包 10 ms 一次，解除淡入 10 ms；仍在輸出暫停期間、已解除的內容應有聲音。
      if (tc >= unmute / 1e9 + 0.025 && tc < resume / 1e9 - 0.001) {
        ++afterRelease;
        released = std::max(released, static_cast<double>(std::fabs(s.out[i])));
      }
    }
    CHECK(seen > 100 && afterRelease > 100); // 不可藉由丟掉整段來通過
    CHECKF(leaked == 0.0, "missed mute leaked peak %.6f", leaked);
    CHECKF(released > 0.3, "post-release peak %.6f", released);
    CHECK(peakIn(s, s.out.size() - 4800) > 0.3 && s.mix.stats().state == path);
  };
  {
    Sim s("pttproc");
    s.startWriter(kArmArmed, 113);
    s.run(16.0);
    CHECK(s.mix.stats().state == MixState::processed);
    exercise(s, 0.05, 0.05);
    // 重新綁定來源會重設封包序列；另一個 generation 裡的第一次解除不能被舊序列蓋掉。
    const auto oldGen = s.raw.state().generation;
    exercise(s, 0.05, 0.05, true);
    CHECK(s.raw.state().generation > oldGen);
    // 新混音器讀到已經過去的解除事件，不能重新延長靜音。
    s.mix = FailoverMixer(s.mix.config());
    const auto restarted = s.out.size();
    s.run(0.06);
    CHECK(peakIn(s, restarted) > 0.3);
  }
  {
    Sim s("pttraw");
    s.startWriter(kArmDisarmed, 114);
    s.run(16.0);
    CHECK(s.mix.stats().state == MixState::raw);
    exercise(s, 0.05, 0.05);
  }
  {
    Sim s("pttjump");
    s.startWriter(kArmArmed, 115);
    s.run(16.0);
    CHECK(s.mix.stats().state == MixState::processed);
    const auto jumps = s.mix.stats().jumps;
    exercise(s, 0.24, 0.04);
    CHECK(s.mix.stats().jumps > jumps); // 重新對齊時第一個區塊也不可漏出舊內容
  }
  // 已移除備援，尚待清除的舊 generation 封包不能額外靜音現在的處理後路徑。
  {
    Sim s("pttaway");
    s.startWriter(kArmArmed, 116);
    s.run(16.0);
    s.outputPaused = true;
    s.rawMuted = true;
    s.run(0.05);
    s.rawMuted = false;
    s.run(0.05);
    s.ext.backupConfigured = false;
    s.outputPaused = false;
    s.run(0.2);
    CHECK(s.mix.stats().state == MixState::processed && peakIn(s, s.out.size() - 4800) > 0.3);
  }
  std::fprintf(stderr, "missed packet mute checked\n");
}

// 對齊：兩條路徑送同一個訊號，切換前後輸出與「該內容時間的訊號」差異應該很小
static void testAlignment() {
  Sim s("align");
  auto sig = [](double tc) {
    return static_cast<float>(0.3 * std::sin(2 * M_PI * 440.0 * tc) + 0.2 * std::sin(2 * M_PI * 1234.5 * tc));
  };
  s.sigA = sig;
  s.sigB = sig;
  s.startWriter(kArmArmed, 1);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  const std::size_t i0 = s.out.size();
  s.killWriter();
  s.run(1.0);
  s.startWriter(kArmUnknown, 0);
  s.run(16.0);
  double maxErr = 0;
  std::size_t firstBad = 0;
  for (std::size_t i = i0; i < s.out.size(); ++i) {
    const double e = std::fabs(s.out[i] - sig(s.outContent[i]));
    if (e > 0.06 && !firstBad) firstBad = i;
    maxErr = std::max(maxErr, e);
  }
  if (firstBad) {
    const std::size_t b = firstBad / s.mix.config().blockFrames;
    for (std::size_t k = firstBad - 3; k < firstBad + 3; ++k)
      std::fprintf(stderr, "  i=%zu out=%.4f want=%.4f content=%.6f\n", k, s.out[k], sig(s.outContent[k]), s.outContent[k]);
    std::fprintf(stderr, "rawGapBlocks=%llu procUnderruns=%llu hardCuts=%llu align=%.2f\n",
                 (unsigned long long)s.mix.stats().rawGapBlocks, (unsigned long long)s.mix.stats().procUnderruns,
                 (unsigned long long)s.mix.stats().hardCuts, s.mix.stats().alignMs);
    std::fprintf(stderr, "first bad sample %zu (block %zu, state %s, prev %s, next %s)\n", firstBad, b,
                 FailoverMixer::stateName(s.outState[b]), FailoverMixer::stateName(s.outState[b - 1]),
                 FailoverMixer::stateName(s.outState[b + 1]));
  }
  // 1 個樣本的時間差在 1234.5 Hz 約等於 0.2×2π×1234.5/48000 ≈ 0.032
  CHECKF(maxErr < 0.06, "max alignment error %.4f", maxErr);
  std::fprintf(stderr, "alignment: max error across failover and return = %.4f (slips=%llu jumps=%llu)\n", maxErr,
               static_cast<unsigned long long>(s.mix.stats().slips), static_cast<unsigned long long>(s.mix.stats().jumps));
}

// 漂移：寫入端的 frame 速率偏 ±300 ppm（時間戳仍正確），1 小時沒有斷音或跳動
static void testDrift(double ppm, double hours) {
  Sim s(ppm > 0 ? "driftp" : "driftn");
  s.ppm = ppm;
  s.startWriter(kArmArmed, 1);
  s.run(16.0);
  CHECK(s.mix.stats().state == MixState::processed);
  s.run(hours * 3600.0);
  CHECK(s.mix.stats().state == MixState::processed);
  CHECKF(s.mix.stats().failovers == 0 && s.mix.stats().procUnderruns == 0 && s.mix.stats().jumps == 0,
         "failovers=%llu underruns=%llu jumps=%llu", static_cast<unsigned long long>(s.mix.stats().failovers),
         static_cast<unsigned long long>(s.mix.stats().procUnderruns), static_cast<unsigned long long>(s.mix.stats().jumps));
  std::fprintf(stderr, "drift %+g ppm for %.2f h: slips=%llu ahead=%.1f ms\n", ppm, hours,
               static_cast<unsigned long long>(s.mix.stats().slips), s.mix.stats().procAheadMs);
}

int main(int argc, char** argv) {
#ifdef _WIN32
  if (argc == 3 && std::strcmp(argv[1], "--child-writer") == 0) return childWriterMain(argv[2]);
#endif
  (void)argc;
  (void)argv;
  testTransportBasics();
  testTransportConcurrent();
  testWriterLockAcrossThreads();
#ifndef _WIN32
  testTransportCrossProcess();
#else
  testTransportCrossProcessWin(argv[0]);
#endif
  testStartupAndArm();
  testStereoToMonoBackup();
  testManualDisarm();
  testQuietSwitch();
  testFailoverBackoffLockout();
  testStallsAndHeartbeat();
  testCleanStop();
  testStaleArmAfterObsRestart();
  testMutePrivacy();
  testPacketMuteSurvivesStaleBackup();
  testMissedPacketMute();
  testAlignment();
  const char* h = std::getenv("ES_BRIDGE_DRIFT_HOURS");
  const double hours = h ? std::atof(h) : 0.25;
  testDrift(300.0, hours);
  testDrift(-300.0, hours);
  if (g_fail) {
    std::fprintf(stderr, "%d check(s) failed\n", g_fail);
    return 1;
  }
  std::fprintf(stderr, "ALL BRIDGE TESTS PASSED\n");
  return 0;
}
