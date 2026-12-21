// SPDX-License-Identifier: MPL-2.0
// 效能量測：每個效果器與整條鏈，48 kHz 立體聲，區塊 128／256／512。
//   es-dsp-bench [preset.json ...]      （不給預設組時只量單一效果器）
// 每個情境先暖機 2 秒，再處理 30 秒的合成歌聲＋底噪，記錄每個區塊的耗時。
// 數字只是這台機器上的相對參考：沒有綁核心、沒有 MMCSS／即時優先權，和實際裝置回呼的排程不同。
#include "active_specs.h"
#include "chain.h"
#include "signals.h"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <string>
#include <vector>

using namespace es::dsp;
using namespace es::dsp::tools;

namespace {
struct Stats { double med, p99, max; };
Stats stats(std::vector<double> v) {
    std::sort(v.begin(), v.end());
    auto at = [&](double q) { return v[std::min(v.size() - 1, static_cast<std::size_t>(q * (v.size() - 1) + 0.5))]; };
    return {at(0.5), at(0.99), v.back()};
}

void run(const char* label, Processor& p, const std::vector<float>& sig, int block) {
    const double fs = 48000.0;
    p.prepare(ProcessSpec{fs, block, 2});
    std::vector<float> l(static_cast<std::size_t>(block)), r(static_cast<std::size_t>(block));
    float* ptrs[2] = {l.data(), r.data()};
    const std::size_t warm = static_cast<std::size_t>(2 * fs);
    std::vector<double> t;
    t.reserve(sig.size() / block + 1);
    for (std::size_t off = 0; off + static_cast<std::size_t>(block) <= sig.size(); off += static_cast<std::size_t>(block)) {
        for (int i = 0; i < block; ++i) {
            l[i] = sig[off + i];
            r[i] = sig[off + i] * 0.9f;
        }
        const auto t0 = std::chrono::steady_clock::now();
        p.process(ptrs, 2, block);
        const auto t1 = std::chrono::steady_clock::now();
        if (off >= warm) t.push_back(std::chrono::duration<double, std::micro>(t1 - t0).count());
    }
    const Stats s = stats(t);
    const double budget = 1e6 * block / fs;
    std::printf("%-26s %5d %9.2f %9.2f %9.2f   %7.3f%% %7.3f%% %7.3f%%\n", label, block, s.med, s.p99, s.max, 100 * s.med / budget,
                100 * s.p99 / budget, 100 * s.max / budget);
}
}  // namespace

int main(int argc, char** argv) {
    const double fs = 48000.0;
    std::vector<float> sig = synthSinging(fs, 32.0, 7);
    addInto(sig, roomNoise(fs, -55.0, 32.0, 9));
    std::printf("%-26s %5s %9s %9s %9s   %8s %8s %8s\n", "情境（48 kHz 立體聲）", "區塊", "中位µs", "P99µs", "最大µs", "中位%", "P99%", "最大%");
    for (int block : {128, 256, 512}) {
        for (EffectType t : kAllTypes) {
            VocalChain c;
            Preset p;
            p.chain.push_back(activeSpec(t));
            c.build(p);
            run(effectTypeName(t), c, sig, block);
        }
        for (int i = 1; i < argc; ++i) {
            PresetLoadResult pr = loadPresetFromFile(argv[i]);
            if (!pr.ok) { std::fprintf(stderr, "%s：%s\n", argv[i], pr.error.c_str()); return 1; }
            VocalChain c;
            c.build(pr.preset);
            run((std::string("鏈：") + pr.preset.name).c_str(), c, sig, block);
        }
    }
    return 0;
}
