// SPDX-License-Identifier: MPL-2.0
// 即時回呼路徑「不配置記憶體、不上鎖、不做 I/O、不睡眠」的證明（Linux／glibc）。
//
// 做法：這個測試執行檔自己定義 malloc／free／calloc／realloc／operator new／delete、
// pthread_mutex_lock／trylock、pthread_cond_wait、sem_wait、nanosleep、write、read、open、fopen 等
// 符號，蓋掉 libc 的版本（動態連結時執行檔的符號優先）。每次被呼叫時檢查
// 「目前執行緒是否在引擎的音訊回呼內」（engine 在 onCapture／onPlayback 開頭設的 RtScope 標記），
// 是就記一次違規。
//  1. 正向對照：在 RtScope 內故意 malloc、上鎖、寫檔，確認攔截有效（否則整個證明無效）。
//  2. 離線模擬：所有功能（參數、旁通、靜音、確認、NaN、斷音、故障、重啟、各種取樣率）跑一遍，違規必須為 0。
//  3. miniaudio null 後端：真的裝置執行緒，跑 2 秒，違規必須為 0。
// 不能與 ASan 同時使用（ASan 也要接管 malloc），CMake 只在非 sanitizer 建置加入。
#include <dlfcn.h>
#include <fcntl.h>
#include <pthread.h>
#include <semaphore.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <memory>
#include <mutex>
#include <new>
#include <random>
#include <thread>

#include "device.h"
#include "protocol.h"
#include "rig.h"
#include "rt.h"
#include "test_util.h"

using namespace es::engine;
using namespace es_test;

// ---------------- 攔截 ----------------
namespace {
std::atomic<int> g_violations{0};
std::atomic<bool> g_armed{false};
const char* g_firstNames[8] = {};
std::atomic<int> g_nameCount{0};
thread_local int t_inHook = 0;

inline void note(const char* what) noexcept {
  if (!g_armed.load(std::memory_order_relaxed) || t_inHook) return;
  if (!RtScopeFlag::active()) return;
  g_violations.fetch_add(1, std::memory_order_relaxed);
  const int i = g_nameCount.fetch_add(1, std::memory_order_relaxed);
  if (i < 8) g_firstNames[i] = what;
}
struct HookGuard {
  HookGuard() { ++t_inHook; }
  ~HookGuard() { --t_inHook; }
};

template <typename F>
F resolve(const char* name) {
  return reinterpret_cast<F>(dlsym(RTLD_NEXT, name));
}
using LockFn = int (*)(pthread_mutex_t*);
using CondWaitFn = int (*)(pthread_cond_t*, pthread_mutex_t*);
using CondTimedFn = int (*)(pthread_cond_t*, pthread_mutex_t*, const struct timespec*);
using SemFn = int (*)(sem_t*);
using SleepFn = int (*)(const struct timespec*, struct timespec*);
using WriteFn = ssize_t (*)(int, const void*, size_t);
using ReadFn = ssize_t (*)(int, void*, size_t);
using OpenFn = int (*)(const char*, int, ...);
using FopenFn = FILE* (*)(const char*, const char*);
using UsleepFn = int (*)(useconds_t);
LockFn real_lock, real_trylock;
CondWaitFn real_cond_wait;
CondTimedFn real_cond_timedwait;
SemFn real_sem_wait;
SleepFn real_nanosleep;
WriteFn real_write;
ReadFn real_read;
OpenFn real_open;
FopenFn real_fopen;
UsleepFn real_usleep;
}  // namespace

extern "C" {
void* __libc_malloc(size_t);
void* __libc_calloc(size_t, size_t);
void* __libc_realloc(void*, size_t);
void __libc_free(void*);
void* __libc_memalign(size_t, size_t);

void* malloc(size_t n) {
  note("malloc");
  return __libc_malloc(n);
}
void* calloc(size_t a, size_t b) {
  note("calloc");
  return __libc_calloc(a, b);
}
void* realloc(void* p, size_t n) {
  note("realloc");
  return __libc_realloc(p, n);
}
void free(void* p) {
  if (p) note("free");
  __libc_free(p);
}
int posix_memalign(void** out, size_t align, size_t n) {
  note("posix_memalign");
  void* p = __libc_memalign(align, n);
  if (!p) return ENOMEM;
  *out = p;
  return 0;
}
void* aligned_alloc(size_t align, size_t n) {
  note("aligned_alloc");
  return __libc_memalign(align, n);
}

int pthread_mutex_lock(pthread_mutex_t* m) {
  note("pthread_mutex_lock");
  HookGuard g;
  return real_lock(m);
}
int pthread_mutex_trylock(pthread_mutex_t* m) {
  note("pthread_mutex_trylock");
  HookGuard g;
  return real_trylock(m);
}
int pthread_cond_wait(pthread_cond_t* c, pthread_mutex_t* m) {
  note("pthread_cond_wait");
  HookGuard g;
  return real_cond_wait(c, m);
}
int pthread_cond_timedwait(pthread_cond_t* c, pthread_mutex_t* m, const struct timespec* t) {
  note("pthread_cond_timedwait");
  HookGuard g;
  return real_cond_timedwait(c, m, t);
}
int sem_wait(sem_t* s) {
  note("sem_wait");
  HookGuard g;
  return real_sem_wait(s);
}
int nanosleep(const struct timespec* a, struct timespec* b) {
  note("nanosleep");
  HookGuard g;
  return real_nanosleep(a, b);
}
int usleep(useconds_t u) {
  note("usleep");
  HookGuard g;
  return real_usleep(u);
}
ssize_t write(int fd, const void* b, size_t n) {
  note("write");
  HookGuard g;
  return real_write(fd, b, n);
}
ssize_t read(int fd, void* b, size_t n) {
  note("read");
  HookGuard g;
  return real_read(fd, b, n);
}
int open(const char* p, int flags, ...) {
  note("open");
  HookGuard g;
  mode_t mode = 0;
  if (flags & O_CREAT) {
    va_list ap;
    va_start(ap, flags);
    mode = static_cast<mode_t>(va_arg(ap, int));
    va_end(ap);
  }
  return real_open(p, flags, mode);
}
FILE* fopen(const char* p, const char* m) {
  note("fopen");
  HookGuard g;
  return real_fopen(p, m);
}
}  // extern "C"

void* operator new(std::size_t n) {
  note("operator new");
  if (void* p = __libc_malloc(n ? n : 1)) return p;
  throw std::bad_alloc();
}
void* operator new[](std::size_t n) {
  note("operator new[]");
  if (void* p = __libc_malloc(n ? n : 1)) return p;
  throw std::bad_alloc();
}
void* operator new(std::size_t n, const std::nothrow_t&) noexcept {
  note("operator new(nothrow)");
  return __libc_malloc(n ? n : 1);
}
void* operator new(std::size_t n, std::align_val_t a) {
  note("operator new(align)");
  if (void* p = __libc_memalign(static_cast<std::size_t>(a), n ? n : 1)) return p;
  throw std::bad_alloc();
}
void operator delete(void* p) noexcept {
  if (p) note("operator delete");
  __libc_free(p);
}
void operator delete[](void* p) noexcept {
  if (p) note("operator delete[]");
  __libc_free(p);
}
void operator delete(void* p, std::size_t) noexcept {
  if (p) note("operator delete(sized)");
  __libc_free(p);
}
void operator delete[](void* p, std::size_t) noexcept {
  if (p) note("operator delete[](sized)");
  __libc_free(p);
}
void operator delete(void* p, std::align_val_t) noexcept {
  if (p) note("operator delete(align)");
  __libc_free(p);
}
void operator delete(void* p, std::size_t, std::align_val_t) noexcept {
  if (p) note("operator delete(sized,align)");
  __libc_free(p);
}

namespace {
struct Resolver {
  Resolver() {
    real_lock = resolve<LockFn>("pthread_mutex_lock");
    real_trylock = resolve<LockFn>("pthread_mutex_trylock");
    real_cond_wait = resolve<CondWaitFn>("pthread_cond_wait");
    real_cond_timedwait = resolve<CondTimedFn>("pthread_cond_timedwait");
    real_sem_wait = resolve<SemFn>("sem_wait");
    real_nanosleep = resolve<SleepFn>("nanosleep");
    real_usleep = resolve<UsleepFn>("usleep");
    real_write = resolve<WriteFn>("write");
    real_read = resolve<ReadFn>("read");
    real_open = resolve<OpenFn>("open");
    real_fopen = resolve<FopenFn>("fopen");
  }
} g_resolver;

void resetCounts() {
  g_violations.store(0);
  g_nameCount.store(0);
  for (auto& n : g_firstNames) n = nullptr;
}
void printNames() {
  for (int i = 0; i < 8 && g_firstNames[i]; ++i) std::printf("    violation: %s\n", g_firstNames[i]);
}

void setGainParam(es::dsp::Processor& p, float v) noexcept { static_cast<InputGainProcessor&>(p).setGainDb(v); }
}  // namespace

TEST(guard_detects_violations_positive_control) {
  g_armed.store(true);
  resetCounts();
  {
    RtScope rt;
    void* volatile p = std::malloc(64);
    std::free(p);
    int* volatile q = new int(3);
    delete q;
    std::mutex m;
    m.lock();
    m.unlock();
    FILE* f = std::fopen("/dev/null", "w");
    if (f) {
      RtScopeFlag::active() = false;
      std::fclose(f);
      RtScopeFlag::active() = true;
    }
  }
  const int v = g_violations.load();
  std::printf("  positive control recorded %d violations (expected >= 6)\n", v);
  printNames();
  CHECK(v >= 6);
  resetCounts();
  {
    void* volatile p = std::malloc(64);  // 不在 RtScope：不算
    std::free(p);
  }
  CHECK(g_violations.load() == 0);
  g_armed.store(false);
}

TEST(offline_callbacks_never_allocate_lock_or_do_io) {
  const double rates[][2] = {{48000, 48000}, {44100, 48000}, {96000, 44100}};
  std::mt19937 rng(5);
  std::uint64_t playbackCallbacks = 0, captureCallbacks = 0;
  for (const auto& r : rates) {
    SimConfig cfg = toneConfig(r[0], r[1], 440, 0.9f);
    cfg.capture.jitterMs = 2.0;
    cfg.playback.jitterMs = 2.0;
    cfg.capture.ppm = 400;
    cfg.playback.ppm = -300;
    Rig rig(cfg);
    auto& chain = rig.session.engine().chain();
    chain.addSlot("extra_gain", std::make_unique<InputGainProcessor>(), {ParamBinding{"gain_db", -60, 24, 6, &setGainParam}});
    chain.addSlot("limiter2", std::make_unique<SafetyLimiter>());
    rig.session.settings().xrunFaultCount = 1000;  // 這個測試要讓斷音路徑跑到，但不進故障
    CHECK(rig.startDefault());
    g_armed.store(true);
    resetCounts();
    int tick = 0;
    rig.onPoll = [&] {  // 控制執行緒（不在 RtScope）：每 10 ms 改參數／旁通／靜音
      ++tick;
      chain.setParam(0, 0, static_cast<float>(static_cast<int>(rng() % 30) - 20));
      chain.setParam(1, 0, static_cast<float>(static_cast<int>(rng() % 20) - 10));
      if (tick % 7 == 0) chain.setSlotBypass(static_cast<int>(rng() % 3), (rng() & 1) != 0);
      if (tick % 13 == 0) chain.setChainBypass((rng() & 1) != 0);
      if (tick % 17 == 0) rig.session.setUserMute((rng() & 1) != 0);
      if (tick % 50 == 0) rig.sim.stallCapture(0.03);  // 斷音＋恢復淡入
      if (tick % 71 == 0) rig.sim.injectNaN(500);
      if (tick % 90 == 0) rig.sim.delayNextPlayback(25.0);
    };
    rig.run(0.5);
    rig.confirm();
    rig.run(20.0);
    // 故障 → 淡出清狀態 → 重啟 → 確認
    rig.sim.injectCaptureLost();
    rig.run(0.5);
    CHECK(rig.session.state() == RunState::fault);
    g_armed.store(false);  // start() 在控制執行緒會配置（合法）；重新武裝前先關
    std::string e;
    CHECK(rig.session.start(e));
    g_armed.store(true);
    rig.run(0.5);
    rig.confirm();
    rig.run(5.0);
    rig.session.stop();
    rig.run(0.5);
    g_armed.store(false);
    playbackCallbacks += rig.sim.playbackFired();
    captureCallbacks += rig.sim.captureFired();
    std::printf("  %g->%g: violations %d (underruns %llu)\n", r[0], r[1], g_violations.load(),
                static_cast<unsigned long long>(rig.session.engine().health().underrunEvents.load()));
    printNames();
    CHECK(g_violations.load() == 0);
  }
  std::printf("  guarded callbacks: playback %llu, capture %llu\n", static_cast<unsigned long long>(playbackCallbacks),
              static_cast<unsigned long long>(captureCallbacks));
  CHECK(playbackCallbacks > 5000);
}

TEST(miniaudio_null_device_threads_never_allocate_lock_or_do_io) {
  std::string err;
  auto backend = createMiniaudioBackend("miniaudio-null", err);
  CHECK(backend != nullptr);
  if (!backend) return;
  EngineSession session(*backend, [] {
    return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
  });
  std::vector<DeviceInfo> devs;
  CHECK(session.listDevices(devs, err));
  std::string in, out;
  for (const auto& d : devs) (d.capture ? in : out) = d.id;
  CHECK(session.selectDevices(in, out, err));
  CHECK(session.start(err));
  g_armed.store(true);
  resetCounts();
  for (int i = 0; i < 200; ++i) {
    session.engine().chain().setParam(0, 0, static_cast<float>(i % 12) - 6.0f);
    if (i == 20) session.confirmUnmute(session.generation(), err);
    if (i % 30 == 0) session.engine().chain().setChainBypass((i / 30) % 2 == 1);
    std::this_thread::sleep_for(std::chrono::milliseconds(10));  // 控制執行緒不在 RtScope，不計
    session.poll();
  }
  g_armed.store(false);
  const auto& h = session.engine().health();
  std::printf("  miniaudio null: playback callbacks %llu, capture callbacks %llu, violations %d, state %s\n",
              static_cast<unsigned long long>(h.playbackCallbacks.load()),
              static_cast<unsigned long long>(h.captureCallbacks.load()), g_violations.load(),
              runStateName(session.state()));
  printNames();
  CHECK(h.playbackCallbacks.load() > 50);
  CHECK(h.captureCallbacks.load() > 50);
  CHECK(g_violations.load() == 0);
  session.stop();
  for (int i = 0; i < 50 && session.state() != RunState::stopped; ++i) {
    std::this_thread::sleep_for(std::chrono::milliseconds(10));
    session.poll();
  }
  CHECK(session.state() == RunState::stopped);
}

TEST(integrated_fx_chain_and_monitor_callbacks_never_allocate_lock_or_do_io) {
  // L2 效果鏈（三組預設組、參數、逐個／整鏈旁通、降噪開關的結構交換）＋軟體監聽，經由協定操作
  SimConfig pc = toneConfig(48000, 48000, 220, 0.5f);
  pc.capture.jitterMs = 1.0;
  pc.playback.ppm = 90;
  SimConfig mc = pc;
  mc.playback = pc.capture;
  mc.seed = 9;
  SimBackend psim(pc), msim(mc);
  EngineSession prog(psim, [&] { return psim.now(); }), mon(msim, [&] { return msim.now(); });
  prog.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &psim);
  mon.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &msim);
  int id = 0;
  Protocol proto(prog, [](const std::string&) {}, &psim);
  proto.attachMonitor(&mon, &msim);
  auto cmd = [&](const std::string& body) { proto.handleLine("{\"v\":1,\"id\":" + std::to_string(++id) + "," + body + "}"); };
  cmd(R"("cmd":"apply_preset","preset":"singing")");
  cmd(R"("cmd":"select_devices","input":"sim:capture","output":"sim:playback")");
  cmd(R"("cmd":"start")");
  cmd("\"cmd\":\"confirm_unmute\",\"generation\":" + std::to_string(prog.generation()));
  cmd(R"("cmd":"select_monitor","output":"sim:playback")");
  cmd(R"("cmd":"start_monitor")");
  cmd(R"("cmd":"set_monitor_mix","dry":0.3,"processed":0.5,"wet":0.8)");
  CHECK(prog.state() == RunState::running && mon.state() == RunState::running);
  g_armed.store(true);
  resetCounts();
  std::mt19937 rng(11);
  const char* presets[] = {"speech", "singing", "singing_heavy_reverb"};
  for (int t = 0; t < 2000; ++t) {  // 20 秒
    psim.runFor(0.01);
    msim.runFor(0.01);
    proto.tick();
    if (t % 37 == 0) cmd(std::string("\"cmd\":\"apply_preset\",\"preset\":\"") + presets[rng() % 3] + "\"");
    // 換用現成元件後的新效果（加倍、飽和〔有延遲、結構交換〕、延遲回音）與 Signalsmith 殘響全部打開的自訂預設組
    if (t % 41 == 20)
      cmd(R"("cmd":"apply_preset","presetId":"all-new","preset":{"format":"elitesand-vocal-chain","version":1,"name":"all new",)"
          R"("chain":[{"type":"highpass"},{"type":"saturation","enabled":true,"driveDb":12,"mix":0.5},)"
          R"({"type":"doubler","enabled":true,"mix":0.5},{"type":"echo","enabled":true,"timeMs":150,"feedback":0.5,"mix":0.5},)"
          R"({"type":"reverb","enabled":true,"mix":0.4,"sizeMs":120,"modulation":10},{"type":"limiter"}]})");
    if (t % 11 == 0) cmd("\"cmd\":\"set_effect\",\"index\":3,\"params\":{\"thresholdDb\":" + std::to_string(-40 + static_cast<int>(rng() % 30)) + "}");
    if (t % 53 == 0) cmd("\"cmd\":\"set_effect_enabled\",\"index\":1,\"enabled\":" + std::string((rng() & 1) ? "true" : "false"));
    if (t % 29 == 0) cmd("\"cmd\":\"set_bypass\",\"target\":\"chain\",\"bypass\":" + std::string((rng() & 1) ? "true" : "false"));
    if (t % 19 == 0) cmd("\"cmd\":\"set_monitor_mix\",\"dry\":0,\"processed\":" + std::to_string((rng() % 10) / 10.0) + ",\"wet\":1");
    if (t % 97 == 0) psim.injectNaN(300);
  }
  g_armed.store(false);
  std::printf("  integrated: program callbacks %llu, monitor callbacks %llu, fx swaps %llu, violations %d\n",
              static_cast<unsigned long long>(psim.playbackFired()), static_cast<unsigned long long>(msim.playbackFired()),
              static_cast<unsigned long long>(prog.engine().fx().swapsCompleted()), g_violations.load());
  printNames();
  CHECK(prog.engine().fx().swapsCompleted() > 5);
  CHECK(msim.playbackFired() > 1500);
  CHECK(g_violations.load() == 0);
  cmd(R"("cmd":"stop")");
  for (int t = 0; t < 50; ++t) {
    psim.runFor(0.01);
    msim.runFor(0.01);
    proto.tick();
  }
}

int main() { return es_test::runAll("engine-rt-guard"); }
