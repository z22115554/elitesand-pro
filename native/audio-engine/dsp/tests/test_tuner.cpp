// SPDX-License-Identifier: MPL-2.0
// 即時修音：直通、區塊大小無關、準時、修正量、開關不爆音、各種取樣率。
#include "test_util.h"
#include "tuner.h"

#include <algorithm>
#include <limits>

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {
// 帶泛音、有起音收音的合成人聲：每個音 0.6 秒，音高 = midi + offset ＋輕微抖音
std::vector<float> voice(double fs, const std::vector<double>& midi, double offset, double vibrato = 0.2) {
    const double dur = 0.6;
    std::vector<float> x(static_cast<std::size_t>(dur * midi.size() * fs));
    double ph = 0.0;
    for (std::size_t i = 0; i < x.size(); ++i) {
        const double t = i / fs, local = std::fmod(t, dur);
        const std::size_t k = std::min(midi.size() - 1, static_cast<std::size_t>(t / dur));
        const double hz = 440.0 * std::exp2((midi[k] + offset + vibrato * std::sin(2 * kPi * 5.5 * t) - 69.0) / 12.0);
        ph += hz / fs;
        ph -= std::floor(ph);
        double s = 0.0;
        for (int h = 1; h <= 12 && h * hz < 0.4 * fs; ++h) s += std::sin(2 * kPi * h * ph + h) / h;
        const double env = std::min({1.0, local / 0.03, (dur - local) / 0.05});
        x[i] = static_cast<float>(0.12 * s * std::max(0.0, env));
    }
    return x;
}
std::unique_ptr<TuneMelody> melodyOf(const std::vector<double>& midi, std::uint32_t id = 7) {
    auto m = std::make_unique<TuneMelody>();
    m->id = id;
    for (double v : midi) m->cents.insert(m->cents.end(), 60, static_cast<std::int16_t>(std::lround(v * 100)));
    return m;
}
struct Song {
    bool active = true;
    double key = 0.0, start = 0.0;
};
std::vector<float> run(Tuner& t, std::vector<float> x, double fs, int block, Song s = {}, std::uint64_t seed = 0) {
    Rng r(seed + 1);
    for (std::size_t i = 0; i < x.size();) {
        const int want = seed ? 1 + static_cast<int>(r.next() % static_cast<std::uint64_t>(block)) : block;
        const int n = static_cast<int>(std::min<std::size_t>(static_cast<std::size_t>(want), x.size() - i));
        TuneSong song;
        song.active = s.active;
        song.melodyId = 7;
        song.key = s.key;
        song.position = s.start + i / fs;
        t.process(x.data() + i, n, song);
        i += static_cast<std::size_t>(n);
    }
    return x;
}
// 每個音中段的平均音高（自相關，獨立於被測的偵測器）
double pitchAt(const std::vector<float>& x, double fs, double sec, double guess) {
    const auto a = static_cast<std::size_t>(sec * fs);
    const int len = static_cast<int>(0.05 * fs);
    double sum = 0.0;
    int count = 0;
    for (int w = 0; w < 18; ++w) {  // 跨一個抖音週期取平均
        const std::size_t p = a + static_cast<std::size_t>(w * 0.0101 * fs);
        const double g = 440.0 * std::exp2((guess - 69.0) / 12.0);
        const auto ac = [&](int lag) {
            double xy = 0, xx = 1e-12, yy = 1e-12;
            for (int i = 0; i < len; ++i) {
                xy += double(x[p + i]) * x[p + i + lag];
                xx += double(x[p + i]) * x[p + i];
                yy += double(x[p + i + lag]) * x[p + i + lag];
            }
            return xy / std::sqrt(xx * yy);
        };
        int best = 0;
        double bv = -2;
        for (int lag = static_cast<int>(fs / g * 0.90); lag <= static_cast<int>(fs / g * 1.11); ++lag) {
            const double v = ac(lag);
            if (v > bv) bv = v, best = lag;
        }
        const double l = ac(best - 1), c = bv, r = ac(best + 1), den = l - 2 * c + r;
        const double lag = best + (std::fabs(den) > 1e-12 ? 0.5 * (l - r) / den : 0.0);
        sum += 69.0 + 12.0 * std::log2(fs / lag / 440.0);
        ++count;
    }
    return sum / count;
}
double maxDiff(const std::vector<float>& a, const std::vector<float>& b) {
    double m = 0;
    for (std::size_t i = 0; i < std::min(a.size(), b.size()); ++i) m = std::max(m, std::fabs(double(a[i]) - b[i]));
    return m;
}
double maxStep(const std::vector<float>& x, std::size_t a, std::size_t b) {
    double m = 0;
    for (std::size_t i = std::max<std::size_t>(a, 1); i < b; ++i) m = std::max(m, std::fabs(double(x[i]) - x[i - 1]));
    return m;
}
const std::vector<double> kSong{57, 59, 60, 62, 64, 62, 60, 55};
}  // namespace

TEST_CASE("修音 tuner｜關閉時逐位元不變、延遲 0") {
    Tuner t;
    t.prepare(48000);
    t.setMelody(melodyOf(kSong));
    const auto x = voice(48000, kSong, 0.4);
    CHECK(run(t, x, 48000, 144) == x, "關閉時改到聲音");
    CHECK(t.latencyFrames() == 0, "延遲 %d", t.latencyFrames());
}

TEST_CASE("修音 tuner｜沒有目標音、暫停、比較原音時，輸出等於延遲後的輸入") {
    for (double fs : {44100.0, 48000.0, 96000.0, 192000.0}) {
        const auto x = voice(fs, kSong, 0.4);
        for (int kind = 0; kind < 4; ++kind) {
            Tuner t;
            t.setMode(TuneMode::Heavy);
            t.prepare(fs);
            Song s;
            if (kind == 1) t.setMelody(melodyOf(kSong, 8));  // 別首歌的旋律
            if (kind == 2) { t.setMelody(melodyOf(kSong)); s.active = false; }
            if (kind == 3) { t.setMelody(melodyOf(kSong)); t.setHold(true); }
            const auto y = run(t, x, fs, 480, s);
            const std::size_t lat = static_cast<std::size_t>(t.latencyFrames());
            CHECK(lat == static_cast<std::size_t>(0.035 * fs), "fs=%.0f 延遲 %zu", fs, lat);
            double m = 0;
            for (std::size_t i = lat + static_cast<std::size_t>(fs * 0.02); i < y.size(); ++i)
                m = std::max(m, std::fabs(double(y[i]) - x[i - lat]));
            CHECK(m < 1e-6, "fs=%.0f 情況 %d 最大差 %g", fs, kind, m);
            CHECK(t.lateGrains() == 0, "遲到 %llu", static_cast<unsigned long long>(t.lateGrains()));
            CHECK(!t.following() && t.correctionCents() == 0.0f, "不該有修正量");
        }
    }
}

TEST_CASE("修音 tuner｜結果與區塊大小無關") {
    const auto x = voice(48000, kSong, 0.4);
    std::vector<float> ref;
    for (int kind = 0; kind < 5; ++kind) {
        Tuner t;
        t.setMode(TuneMode::Light);
        t.prepare(48000);
        t.setMelody(melodyOf(kSong));
        const int blocks[] = {144, 1, 480, 4096, 1000};
        const auto y = run(t, x, 48000, blocks[kind], {}, kind == 4 ? 99 : 0);
        if (ref.empty()) ref = y;
        CHECK(maxDiff(ref, y) == 0.0, "區塊 %d 最大差 %g", blocks[kind], maxDiff(ref, y));
    }
}

TEST_CASE("修音 tuner｜輕修保留起伏、重修貼近目標；各取樣率、低音到高音都準時") {
    const std::vector<double> low{43.5, 44, 45, 47}, high{72, 74, 76, 77};
    for (double fs : {44100.0, 48000.0, 96000.0, 192000.0}) {
        for (const auto& notes : {kSong, low, high}) {
            const auto x = voice(fs, notes, -0.45);
            for (TuneMode mode : {TuneMode::Light, TuneMode::Heavy}) {
                Tuner t;
                t.setMode(mode);
                t.prepare(fs);
                t.setMelody(melodyOf(notes));
                const auto y = run(t, x, fs, 480);
                double worst = 0, mean = 0;
                for (std::size_t k = 0; k < notes.size(); ++k) {
                    const double e = std::fabs(pitchAt(y, fs, k * 0.6 + 0.33 + 0.035 - 0.05, notes[k] - 0.2) - notes[k]);
                    worst = std::max(worst, e);
                    mean += e / notes.size();
                }
                if (fs == 48000.0) METRIC("%s 起音 %.0f：走音 45 → 平均 %.0f、最差 %.0f 音分", mode == TuneMode::Light ? "輕修" : "重修", notes[0], mean * 100, worst * 100);
                CHECK(t.lateGrains() == 0, "fs=%.0f 起音 %.1f 遲到 %llu", fs, notes[0], static_cast<unsigned long long>(t.lateGrains()));
                CHECK(worst < (mode == TuneMode::Light ? 0.33 : 0.10), "fs=%.0f 起音 %.1f 最差 %.2f 半音", fs, notes[0], worst);
                CHECK(t.following(), "應該顯示有跟到旋律");
                for (float v : y) if (!(std::fabs(v) < 0.6f)) { CHECK(false, "輸出過大 %g", v); break; }
            }
        }
    }
}

TEST_CASE("修音 tuner｜高低八度與升降調都對到正確的音；離旋律太遠就不修") {
    const auto x = voice(48000, kSong, 0.4);
    for (int kind = 0; kind < 3; ++kind) {
        Tuner t;
        t.setMode(TuneMode::Heavy);
        t.prepare(48000);
        std::vector<double> m = kSong;
        for (auto& v : m) v += kind == 0 ? 12 : kind == 1 ? -3 : 3.5;
        t.setMelody(melodyOf(m));
        Song s;
        if (kind == 1) s.key = 3;
        const auto y = run(t, x, 48000, 480, s);
        const double e = pitchAt(y, 48000, 3 * 0.6 + 0.33, kSong[3]) - kSong[3];
        if (kind < 2) CHECK(std::fabs(e) < 0.10, "情況 %d 偏差 %.2f", kind, e);
        else CHECK(std::fabs(e - 0.4) < 0.08, "不該修，偏差應維持 0.4：%.2f", e);
    }
}

TEST_CASE("修音 tuner｜唱到一半開關、換力道、換旋律都不爆音，延遲同步更新") {
    const double fs = 48000;
    const std::vector<double> notes{57, 57, 57, 57, 57, 57, 57, 57};
    std::vector<float> x(static_cast<std::size_t>(4.8 * fs));
    for (std::size_t i = 0; i < x.size(); ++i) x[i] = static_cast<float>(0.3 * std::sin(2 * kPi * 213.0 * i / fs));
    Tuner t;
    t.prepare(fs);
    t.setMelody(melodyOf(notes));
    std::vector<float> y = x;
    for (std::size_t i = 0; i + 480 <= y.size(); i += 480) {
        const std::size_t b = i / 480;
        if (b == 40) t.setMode(TuneMode::Light);
        if (b == 45) t.setMode(TuneMode::Off);  // 暖機途中取消
        if (b == 60) t.setMode(TuneMode::Light);
        if (b == 59) CHECK(t.latencyFrames() == 0, "取消後不該有延遲");
        if (b == 120) CHECK(t.latencyFrames() == 1680, "延遲 %d", t.latencyFrames());
        if (b == 150) t.setMode(TuneMode::Heavy);
        if (b == 200) t.setMelody(melodyOf({59, 59, 59, 59, 59, 59, 59, 59}));
        if (b == 210) t.collect();
        if (b == 260) t.setMode(TuneMode::Off);
        if (b == 262) t.setMode(TuneMode::Light);  // 淡出途中反悔
        if (b == 340) t.setMode(TuneMode::Off);
        TuneSong s;
        s.active = true;
        s.melodyId = 7;
        s.position = i / fs;
        t.process(y.data() + i, 480, s);
    }
    CHECK(t.latencyFrames() == 0, "關閉後延遲 %d", t.latencyFrames());
    const double normal = maxStep(x, 0, x.size()), got = maxStep(y, 0, y.size());
    METRIC("開關與換力道：相鄰樣本最大跳動 %.4f（原聲 %.4f）", got, normal);
    CHECK(got < normal * 1.35, "出現跳動 %.4f", got);
    CHECK(maxDiff({x.end() - 9600, x.end()}, {y.end() - 9600, y.end()}) == 0.0, "關閉後應該完全還原");
}

TEST_CASE("修音 tuner｜關閉時保留落在延遲切換前後的短音") {
    for (int rate : {44100, 48000, 96000}) {
        for (int ms : {-30, -20, -10, 0, 10, 15, 20, 25, 35, 45}) {
            Tuner t;
            t.setMode(TuneMode::Heavy);
            t.prepare(rate);
            const int change = rate / 5;
            std::vector<float> x(static_cast<std::size_t>(rate / 2));
            for (int j = 0; j < rate * 7 / 1000; ++j)
                x[static_cast<std::size_t>(change + ms * rate / 1000 + j)] =
                    static_cast<float>(0.45 * std::sin(2 * kPi * 3200 * j / rate));

            t.process(x.data(), change, {});
            t.setMode(TuneMode::Off);
            t.process(x.data() + change, static_cast<int>(x.size()) - change, {});
            float peak = 0;
            for (float v : x) peak = std::max(peak, std::abs(v));
            CHECK(peak > 0.10f && peak <= 0.451f, "%d Hz, %+d ms, peak %.3f", rate, ms, peak);
            CHECK(t.latencyFrames() == 0 && t.lateGrains() == 0, "延遲未還原或音粒逾時");
        }
    }
}

TEST_CASE("修音 tuner｜壞輸入不會留下壞狀態") {
    Tuner t;
    t.setMode(TuneMode::Heavy);
    t.prepare(48000);
    t.setMelody(melodyOf(kSong));
    auto x = voice(48000, kSong, 0.4);
    for (std::size_t i = 20000; i < 20400; ++i) x[i] = i % 3 ? std::numeric_limits<float>::quiet_NaN() : 1e30f;
    const auto y = run(t, x, 48000, 480);
    bool ok = true;
    for (float v : y) ok = ok && std::isfinite(v);
    CHECK(ok, "輸出出現 NaN");
    CHECK(rmsDb(y, y.size() - 30000, y.size() - 10000) > -40, "壞輸入後聲音沒恢復");
}
