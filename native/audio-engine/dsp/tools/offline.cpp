// SPDX-License-Identifier: MPL-2.0
// 離線處理工具：讀 WAV、套一組預設、輸出 WAV，並印出每個效果器的統計。
//
//   es-dsp-offline process --preset P.json [--only TYPE] [--block N] [--bits 16|24|32] [--keep-latency] in.wav out.wav
//   es-dsp-offline measure a.wav [b.wav ...]
//   es-dsp-offline check-preset P.json
//   es-dsp-offline synth speech|singing|sibilance|sweep|room-noise SECONDS out.wav [--rate HZ] [--seed N] [--mono]
//
// process 的輸出預設會扣掉整條鏈回報的延遲（輸出與輸入逐樣本對齊，方便前後比較）；
// --keep-latency 則保留延遲，和即時處理時看到的一樣。
#include "audio_file.h"
#include "chain.h"
#include "loudness.h"
#include "signals.h"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

using namespace es::dsp;
using namespace es::dsp::tools;

namespace {

int usage() {
    std::fprintf(stderr,
                 "用法：\n"
                 "  es-dsp-offline process --preset P.json [--only TYPE] [--block N] [--bits 16|24|32] [--keep-latency] in.wav out.wav\n"
                 "  es-dsp-offline measure a.wav [b.wav ...]\n"
                 "  es-dsp-offline check-preset P.json\n"
                 "  es-dsp-offline synth speech|singing|sibilance|sweep|room-noise SECONDS out.wav [--rate HZ] [--seed N] [--mono]\n");
    return 2;
}

double percentile(std::vector<double> v, double q) {
    if (v.empty()) return 0.0;
    std::sort(v.begin(), v.end());
    const std::size_t i = std::min(v.size() - 1, static_cast<std::size_t>(q * (v.size() - 1) + 0.5));
    return v[i];
}

void printReport(const char* label, const LoudnessReport& r) {
    std::printf("%-28s 響度 %7.2f LUFS  LRA %5.2f LU  樣本峰值 %7.2f dBFS  真峰值 %7.2f dBTP  RMS %7.2f dBFS  峰均比 %5.2f dB  PLR %5.2f dB  長度 %.2f s\n",
                label, r.integratedLufs, r.loudnessRangeLu, r.samplePeakDb, r.truePeakDb, r.rmsDb, r.crestDb, r.plrDb, r.durationSec);
}

int cmdMeasure(int argc, char** argv) {
    if (argc < 1) return usage();
    for (int i = 0; i < argc; ++i) {
        AudioBuffer b;
        std::string err;
        if (!readWav(argv[i], b, err)) { std::fprintf(stderr, "%s：%s\n", argv[i], err.c_str()); return 1; }
        const char* base = std::strrchr(argv[i], '/');
        printReport(base ? base + 1 : argv[i], measure(b));
    }
    return 0;
}

int cmdCheck(int argc, char** argv) {
    if (argc != 1) return usage();
    PresetLoadResult r = loadPresetFromFile(argv[0]);
    for (const auto& w : r.warnings) std::printf("警告：%s\n", w.c_str());
    if (!r.ok) { std::printf("拒絕：%s\n", r.error.c_str()); return 1; }
    std::printf("通過：%s（%zu 個效果）\n", r.preset.name.c_str(), r.preset.chain.size());
    return 0;
}

int cmdSynth(int argc, char** argv) {
    if (argc < 3) return usage();
    const std::string kind = argv[0];
    const double sec = std::atof(argv[1]);
    const std::string out = argv[2];
    double rate = 48000.0;
    std::uint64_t seed = 1;
    bool mono = false;
    for (int i = 3; i < argc; ++i) {
        if (!std::strcmp(argv[i], "--rate") && i + 1 < argc) rate = std::atof(argv[++i]);
        else if (!std::strcmp(argv[i], "--seed") && i + 1 < argc) seed = std::strtoull(argv[++i], nullptr, 10);
        else if (!std::strcmp(argv[i], "--mono")) mono = true;
        else return usage();
    }
    if (!(sec > 0.0 && sec <= 600.0) || !(rate >= 8000.0 && rate <= 192000.0)) return usage();
    std::vector<float> x;
    if (kind == "speech") x = synthSpeech(rate, sec, seed);
    else if (kind == "singing") x = synthSinging(rate, sec, seed);
    else if (kind == "sibilance") x = sibilanceTest(rate, sec, -20.0, -26.0, seed);
    else if (kind == "sweep") x = logSweep(rate, 20.0, std::min(20000.0, 0.45 * rate), 0.5, sec);
    else if (kind == "room-noise") x = roomNoise(rate, -50.0, sec, seed);
    else return usage();
    AudioBuffer b;
    b.sampleRate = rate;
    b.channels.assign(mono ? 1 : 2, x);
    std::string err;
    if (!writeWav(out, b, 24, err)) { std::fprintf(stderr, "%s\n", err.c_str()); return 1; }
    return 0;
}

int cmdProcess(int argc, char** argv) {
    std::string presetPath, only, in, out;
    int block = 256, bits = 24;
    bool keepLatency = false;
    std::vector<std::string> pos;
    for (int i = 0; i < argc; ++i) {
        if (!std::strcmp(argv[i], "--preset") && i + 1 < argc) presetPath = argv[++i];
        else if (!std::strcmp(argv[i], "--only") && i + 1 < argc) only = argv[++i];
        else if (!std::strcmp(argv[i], "--block") && i + 1 < argc) block = std::atoi(argv[++i]);
        else if (!std::strcmp(argv[i], "--bits") && i + 1 < argc) bits = std::atoi(argv[++i]);
        else if (!std::strcmp(argv[i], "--keep-latency")) keepLatency = true;
        else if (argv[i][0] == '-' && argv[i][1] == '-') return usage();
        else pos.emplace_back(argv[i]);
    }
    if (presetPath.empty() || pos.size() != 2 || block < 1 || block > 8192) return usage();
    in = pos[0];
    out = pos[1];
    PresetLoadResult pr = loadPresetFromFile(presetPath);
    for (const auto& w : pr.warnings) std::fprintf(stderr, "警告：%s\n", w.c_str());
    if (!pr.ok) { std::fprintf(stderr, "預設組被拒絕：%s\n", pr.error.c_str()); return 1; }
    Preset preset = pr.preset;
    if (!only.empty()) {
        EffectType t;
        if (!effectTypeFromName(only, t)) { std::fprintf(stderr, "--only 的類型不認得：%s\n", only.c_str()); return 2; }
        bool found = false;
        for (auto& s : preset.chain) {
            s.setEnabled(s.type == t);
            found |= s.type == t;
        }
        if (!found) { std::fprintf(stderr, "預設組裡沒有 %s\n", only.c_str()); return 1; }
    }
    AudioBuffer buf;
    std::string err;
    if (!readWav(in, buf, err)) { std::fprintf(stderr, "%s：%s\n", in.c_str(), err.c_str()); return 1; }
    const int nch = std::min(2, buf.numChannels());
    buf.channels.resize(static_cast<std::size_t>(nch));

    VocalChain chain;
    if (!chain.build(preset, &err)) { std::fprintf(stderr, "%s\n", err.c_str()); return 1; }
    chain.prepare(ProcessSpec{buf.sampleRate, block, nch});
    const int latency = chain.latencyFrames();
    const std::size_t frames = buf.frames();
    const std::size_t total = frames + (keepLatency ? 0 : static_cast<std::size_t>(latency));
    for (auto& c : buf.channels) c.resize(total, 0.0f);

    const std::size_t nNodes = chain.size();
    std::vector<std::vector<double>> times(nNodes);
    std::vector<double> chainTimes;
    std::vector<double> maxGr(nNodes, 0.0), sumGr(nNodes, 0.0), outPeak(nNodes, 0.0);
    std::vector<std::size_t> grBlocks(nNodes, 0);
    for (std::size_t off = 0; off < total; off += static_cast<std::size_t>(block)) {
        const int n = static_cast<int>(std::min<std::size_t>(static_cast<std::size_t>(block), total - off));
        float* ptrs[2];
        for (int c = 0; c < nch; ++c) ptrs[c] = buf.channels[c].data() + off;
        const auto c0 = std::chrono::steady_clock::now();
        for (std::size_t k = 0; k < nNodes; ++k) {
            const auto t0 = std::chrono::steady_clock::now();
            chain.node(k).process(ptrs, nch, n);
            const auto t1 = std::chrono::steady_clock::now();
            times[k].push_back(std::chrono::duration<double, std::micro>(t1 - t0).count());
            const EffectMeter m = chain.node(k).meter();
            maxGr[k] = std::max(maxGr[k], static_cast<double>(m.gainReductionDb));
            outPeak[k] = std::max(outPeak[k], static_cast<double>(m.outputPeak));
            if (m.inputPeak > 0.001f) { sumGr[k] += m.gainReductionDb; ++grBlocks[k]; }
        }
        chainTimes.push_back(std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - c0).count());
    }
    if (!keepLatency) {
        for (auto& c : buf.channels) c.erase(c.begin(), c.begin() + latency);
    }
    if (!writeWav(out, buf, bits, err)) { std::fprintf(stderr, "%s\n", err.c_str()); return 1; }

    const double budget = 1e6 * block / buf.sampleRate;
    std::printf("預設組：%s；%.0f Hz；%d 聲道；區塊 %d（預算 %.1f µs）；整條鏈延遲 %d 樣本（%.2f ms）%s\n", preset.name.c_str(),
                buf.sampleRate, nch, block, budget, latency, 1000.0 * latency / buf.sampleRate, keepLatency ? "，輸出保留延遲" : "，輸出已扣除延遲");
    std::printf("%-3s %-11s %-4s %9s %9s %10s %9s %9s %9s\n", "#", "效果", "開啟", "最大衰減", "平均衰減", "輸出峰值", "中位µs", "P99µs", "最大µs");
    for (std::size_t k = 0; k < nNodes; ++k) {
        const double avg = grBlocks[k] ? sumGr[k] / grBlocks[k] : 0.0;
        std::printf("%-3zu %-11s %-4s %8.2fdB %8.2fdB %8.2fdBFS %9.2f %9.2f %9.2f\n", k, chain.node(k).typeName(),
                    preset.chain[k].enabled() ? "是" : "否", maxGr[k], avg, outPeak[k] > 0 ? 20 * std::log10(outPeak[k]) : -150.0,
                    percentile(times[k], 0.5), percentile(times[k], 0.99), percentile(times[k], 1.0));
    }
    std::printf("整條鏈：中位 %.2f µs（%.2f%% 預算）P99 %.2f µs（%.2f%%）最大 %.2f µs（%.2f%%）\n", percentile(chainTimes, 0.5),
                100 * percentile(chainTimes, 0.5) / budget, percentile(chainTimes, 0.99), 100 * percentile(chainTimes, 0.99) / budget,
                percentile(chainTimes, 1.0), 100 * percentile(chainTimes, 1.0) / budget);
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc < 2) return usage();
    const std::string cmd = argv[1];
    if (cmd == "process") return cmdProcess(argc - 2, argv + 2);
    if (cmd == "measure") return cmdMeasure(argc - 2, argv + 2);
    if (cmd == "check-preset") return cmdCheck(argc - 2, argv + 2);
    if (cmd == "synth") return cmdSynth(argc - 2, argv + 2);
    return usage();
}
