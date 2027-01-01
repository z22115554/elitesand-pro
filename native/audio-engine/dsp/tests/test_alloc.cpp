// SPDX-License-Identifier: MPL-2.0
// 證明 process／reset／setParams 路徑沒有配置記憶體。
// 做法：取代全域 operator new／delete（所有多載），在 Linux 上另外以 ld 的 --wrap 攔截
// malloc／calloc／realloc／free／aligned_alloc／posix_memalign。在「禁止區」內任何一次配置或釋放都會被計數。
#include "active_specs.h"
#include "chain.h"
#include "signals.h"
#include "tuner.h"

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <new>
#include <string>

namespace {
thread_local bool g_forbid = false;
std::atomic<long> g_violations{0};
inline void note() {
    if (g_forbid) g_violations.fetch_add(1, std::memory_order_relaxed);
}
}  // namespace

#if defined(ES_DSP_WRAP_MALLOC)
extern "C" {
void* __real_malloc(std::size_t);
void* __real_calloc(std::size_t, std::size_t);
void* __real_realloc(void*, std::size_t);
void __real_free(void*);
void* __real_aligned_alloc(std::size_t, std::size_t);
int __real_posix_memalign(void**, std::size_t, std::size_t);
void* __wrap_malloc(std::size_t n) { note(); return __real_malloc(n); }
void* __wrap_calloc(std::size_t a, std::size_t b) { note(); return __real_calloc(a, b); }
void* __wrap_realloc(void* p, std::size_t n) { note(); return __real_realloc(p, n); }
void __wrap_free(void* p) { if (p) note(); __real_free(p); }
void* __wrap_aligned_alloc(std::size_t a, std::size_t n) { note(); return __real_aligned_alloc(a, n); }
int __wrap_posix_memalign(void** p, std::size_t a, std::size_t n) { note(); return __real_posix_memalign(p, a, n); }
}
#endif

void* operator new(std::size_t n) {
    note();
    if (void* p = std::malloc(n ? n : 1)) return p;
    throw std::bad_alloc();
}
void* operator new[](std::size_t n) { return operator new(n); }
void* operator new(std::size_t n, const std::nothrow_t&) noexcept { note(); return std::malloc(n ? n : 1); }
void* operator new[](std::size_t n, const std::nothrow_t&) noexcept { note(); return std::malloc(n ? n : 1); }
// 對齊配置：以 malloc 多配一點再手動對齊，原始指標存在前面（可攜，不依賴 posix_memalign／_aligned_malloc）。
static void* alignedAlloc(std::size_t n, std::size_t al) {
    al = std::max(al, sizeof(void*));
    void* raw = std::malloc(n + al + sizeof(void*));
    if (!raw) throw std::bad_alloc();
    std::uintptr_t p = reinterpret_cast<std::uintptr_t>(raw) + sizeof(void*);
    p = (p + al - 1) & ~(static_cast<std::uintptr_t>(al) - 1);
    reinterpret_cast<void**>(p)[-1] = raw;
    return reinterpret_cast<void*>(p);
}
static void alignedFree(void* p) { if (p) std::free(reinterpret_cast<void**>(p)[-1]); }
void* operator new(std::size_t n, std::align_val_t a) { note(); return alignedAlloc(n, static_cast<std::size_t>(a)); }
void* operator new[](std::size_t n, std::align_val_t a) { note(); return alignedAlloc(n, static_cast<std::size_t>(a)); }
void operator delete(void* p) noexcept { if (p) note(); std::free(p); }
void operator delete[](void* p) noexcept { if (p) note(); std::free(p); }
void operator delete(void* p, std::size_t) noexcept { if (p) note(); std::free(p); }
void operator delete[](void* p, std::size_t) noexcept { if (p) note(); std::free(p); }
void operator delete(void* p, std::align_val_t) noexcept { if (p) note(); alignedFree(p); }
void operator delete[](void* p, std::align_val_t) noexcept { if (p) note(); alignedFree(p); }
void operator delete(void* p, std::size_t, std::align_val_t) noexcept { if (p) note(); alignedFree(p); }
void operator delete[](void* p, std::size_t, std::align_val_t) noexcept { if (p) note(); alignedFree(p); }

using namespace es::dsp;
using namespace es::dsp::tools;

int main() {
    int failures = 0;
    // 自我檢查：攔截真的有作用
    g_forbid = true;
    {  // volatile：避免編譯器把成對的配置／釋放最佳化掉
        int* volatile probe = new int(3);
        delete probe;
        void* volatile m = std::malloc(16);
        std::free(m);
    }
    g_forbid = false;
    const long selfTest = g_violations.exchange(0);
#if defined(ES_DSP_WRAP_MALLOC)
    const long expectSelf = 6;  // new→malloc、delete→free 各被攔兩次，再加直接的 malloc／free
#else
    const long expectSelf = 2;
#endif
    std::printf("攔截自我檢查：禁止區內刻意配置／釋放 %ld 次（預期 %ld）\n", selfTest, expectSelf);
    if (selfTest != expectSelf) ++failures;

    std::vector<Preset> chains;
    for (const char* f : {"speech.json", "singing.json", "singing_heavy_reverb.json"}) {
        PresetLoadResult r = loadPresetFromFile(std::string(ES_DSP_PRESET_DIR) + "/" + f);
        if (!r.ok) { std::printf("載入 %s 失敗：%s\n", f, r.error.c_str()); return 1; }
        chains.push_back(r.preset);
    }
    Preset all;
    all.name = "全部效果";
    for (EffectType t : kAllTypes) all.chain.push_back(activeSpec(t));
    chains.push_back(all);

    for (double fs : {44100.0, 48000.0, 96000.0})
        for (int nch : {1, 2})
            for (const Preset& p : chains) {
                VocalChain c;
                c.build(p);
                c.prepare(ProcessSpec{fs, 512, nch});
                std::vector<float> sig = synthSinging(fs, 4.0, 3);
                addInto(sig, roomNoise(fs, -50.0, 4.0, 2));
                std::vector<std::vector<float>> buf(static_cast<std::size_t>(nch), sig);
                // 預先準備好參數（在禁止區外建構，禁止區內只做複製與交接）
                Preset alt = p;
                for (auto& s : alt.chain) {
                    s.compressor.thresholdDb -= 6.0f;
                    s.reverb.mix = 0.5f;
                    s.equalizer.bands[2].gainDb = 6.0f;
                    s.equalizer.bands[7] = {true, EqBandType::HighPass, 50.0f, 0.0f, 0.707f, 24};
                    s.echo.pingPong = true;
                    s.reverb.diffusion = 0.7f;
                    s.highPass.slopeDbPerOct = 24;
                    s.setEnabled(!s.enabled());
                }
                Rng r(7);
                std::size_t off = 0;
                int blocks = 0;
                g_forbid = true;
                while (off < sig.size()) {
                    const int n = static_cast<int>(std::min<std::size_t>(1 + r.next() % 512, sig.size() - off));
                    float* ptrs[2];
                    for (int ch = 0; ch < nch; ++ch) ptrs[ch] = buf[static_cast<std::size_t>(ch)].data() + off;
                    c.process(ptrs, nch, n);
                    if (++blocks % 37 == 0) c.updateParams((blocks / 37) % 2 ? alt : p);  // 控制端交接
                    if (blocks % 101 == 0) for (std::size_t k = 0; k < c.size(); ++k) (void)c.node(k).meter();
                    if (blocks == 500) c.reset();
                    off += static_cast<std::size_t>(n);
                }
                g_forbid = false;
                const long v = g_violations.exchange(0);
                std::printf("%-14s fs=%-6.0f ch=%d 區塊 %4d 個：禁止區內配置／釋放 %ld 次\n", p.name.c_str(), fs, nch, blocks, v);
                if (v != 0) ++failures;
            }
    for (double fs : {44100.0, 48000.0, 192000.0}) {
        Tuner t;
        t.prepare(fs);
        std::vector<float> sig = synthSinging(fs, 4.0, 3);
        auto first = std::make_unique<TuneMelody>(), second = std::make_unique<TuneMelody>();
        first->id = second->id = 1;
        first->cents.assign(400, 5700);
        second->cents.assign(400, 6000);
        t.setMelody(std::move(first));
        g_forbid = true;
        for (std::size_t off = 0, b = 0; off < sig.size(); off += 480, ++b) {
            if (b == 5) t.setMode(TuneMode::Light);
            if (b == 100) t.setMode(TuneMode::Heavy);
            if (b == 10) t.setHarmony(Harmony::Upper);
            if (b == 101) t.setHarmony(Harmony::Lower);
            if (b == 150) t.reset();
            if (b == 180) t.setMode(TuneMode::Off);
            if (b == 250) t.setMode(TuneMode::Light);
            if (b == 120) {
                g_forbid = false;
                t.setMelody(std::move(second));
                g_forbid = true;
            }
            TuneSong song;
            song.active = true;
            song.melodyId = 1;
            song.majorPc = 0;
            song.position = off / fs;
            t.process(sig.data() + off, static_cast<int>(std::min<std::size_t>(480, sig.size() - off)), song);
        }
        g_forbid = false;
        const long v = g_violations.exchange(0);
        std::printf("即時修音 fs=%-6.0f：禁止區內配置／釋放 %ld 次\n", fs, v);
        if (v != 0) ++failures;
    }
    std::printf("%s\n", failures ? "失敗" : "通過：process／reset／參數交接／讀音量表都沒有配置記憶體");
    return failures ? 1 : 0;
}
