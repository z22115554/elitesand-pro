// SPDX-License-Identifier: MPL-2.0
// 跨執行緒參數交接：一條音訊執行緒持續 process，兩條控制執行緒隨機改參數，一條讀音量表。
// 用 ES_DSP_SANITIZE=thread 建置時，ThreadSanitizer 會檢查有沒有資料競爭。
#include "active_specs.h"
#include "chain.h"
#include "signals.h"

#include <atomic>
#include <cmath>
#include <cstdio>
#include <thread>

using namespace es::dsp;
using namespace es::dsp::tools;

#if defined(__SANITIZE_THREAD__)
#define ES_TSAN 1
#elif defined(__has_feature)
#if __has_feature(thread_sanitizer)
#define ES_TSAN 1
#endif
#endif

int main() {
#if defined(ES_TSAN)
    const int kBlocks = 20000;
#else
    const int kBlocks = 200000;
#endif
    Preset all;
    for (EffectType t : kAllTypes) all.chain.push_back(activeSpec(t));
    VocalChain chain;
    chain.build(all);
    chain.prepare(ProcessSpec{48000.0, 64, 2});
    std::vector<float> sig = synthSpeech(48000.0, 2.0, 1);
    std::atomic<bool> done{false};
    std::atomic<long> updates{0}, reads{0};
    bool finite = true;

    std::thread audio([&] {
        std::vector<float> l(64), r(64);
        float* p[2] = {l.data(), r.data()};
        std::size_t pos = 0;
        for (int b = 0; b < kBlocks; ++b) {
            for (int i = 0; i < 64; ++i) { l[i] = sig[pos]; r[i] = -sig[pos]; pos = (pos + 1) % sig.size(); }
            chain.process(p, 2, 1 + b % 64);
            for (float v : l) finite &= std::isfinite(v);
        }
        done = true;
    });
    auto control = [&](std::uint64_t seed) {
        Rng rng(seed);
        while (!done) {
            const std::size_t k = rng.next() % chain.size();
            EffectSpec s = activeSpec(chain.typeAt(k));
            s.setEnabled(rng.next() % 4 != 0);
            s.compressor.ratio = static_cast<float>(1 + rng.uniform() * 10);
            s.reverb.decaySec = static_cast<float>(0.3 + rng.uniform() * 5);
            s.reverb.preDelayMs = static_cast<float>(rng.uniform() * 200);
            s.equalizer.bands[1].gainDb = static_cast<float>(rng.bipolar() * 12);
            s.highPass.frequencyHz = static_cast<float>(40 + rng.uniform() * 300);
            s.limiter.ceilingDb = static_cast<float>(-rng.uniform() * 12);
            s.gate.thresholdDb = static_cast<float>(-80 + rng.uniform() * 60);
            s.denoiser.reductionDb = static_cast<float>(rng.uniform() * 20);
            chain.setEffectParams(k, s);
            ++updates;
        }
    };
    std::thread c1(control, 11), c2(control, 22);
    std::thread meters([&] {
        while (!done) {
            for (std::size_t k = 0; k < chain.size(); ++k) (void)chain.node(k).meter();
            ++reads;
        }
    });
    audio.join();
    c1.join();
    c2.join();
    meters.join();
    std::printf("音訊區塊 %d 個；控制端參數更新 %ld 次；音量表讀取 %ld 輪；輸出%s\n", kBlocks, updates.load(), reads.load(),
                finite ? "全部有限" : "出現非有限值");
    return finite ? 0 : 1;
}
