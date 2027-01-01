// SPDX-License-Identifier: MPL-2.0
// 即時修音：依「這首歌的參考旋律」把單聲道人聲的音高往目標音拉近。
//
// 做法都是公開的通用方法：YIN 音高偵測 → 選目標音 → 平滑的修正量 → TD-PSOLA 變調。
//   - 固定延遲 kLookSeconds（35 ms）。輸出第 n 個樣本只用到第 n + 延遲 以前的輸入。
//   - 結果與區塊大小無關：所有決定都綁在絕對樣本位置上。
//   - 沒有目標音（沒旋律、間奏、暫停、氣音、唱得離旋律太遠）時修正量回到 0，
//     這時輸出等於延遲後的輸入。
//   - 開關時延遲會改變：先在背景暖機，再交叉淡化，保留短音。
//
// 執行緒：prepare、setMelody、collect 只能由控制執行緒呼叫；setMode、setHold、各讀數可由任何
// 執行緒呼叫；process、reset 屬於音訊執行緒（或音訊停止時的控制執行緒）。
// process 不配置、不上鎖。
#pragma once

#include <atomic>
#include <cstdint>
#include <memory>
#include <vector>

namespace es { namespace dsp {

enum class TuneMode : int { Off = 0, Light = 1, Heavy = 2 };
enum class Harmony : int { Off = 0, Upper = 1, Lower = -1 };

// 參考旋律：每 10 ms 一格，內容是 MIDI 音高 × 100（音分）；0 = 沒有目標音。
struct TuneMelody {
    static constexpr double kTicksPerSecond = 100.0;
    std::uint32_t id = 0;
    std::vector<std::int16_t> cents;
};

// 這個區塊對應到歌曲的哪裡。active = false 時不修。
struct TuneSong {
    bool active = false;
    std::uint32_t melodyId = 0;
    double position = 0.0;  // 區塊第一個樣本對應的歌曲秒數
    double rate = 1.0;      // 播放速度
    double key = 0.0;       // 播放時的升降調（半音）
    int majorPc = -1;       // 原調的關係大調，0 = C；未知或可能轉調時不合聲
};

class Tuner {
public:
    static constexpr double kLookSeconds = 0.035;
    static constexpr double kWarmSeconds = 0.120;
    static constexpr double kMinHz = 95.0, kMaxHz = 750.0;

    Tuner() = default;
    ~Tuner();
    Tuner(const Tuner&) = delete;
    Tuner& operator=(const Tuner&) = delete;

    // ---- 控制執行緒 ----
    void prepare(double sampleRate);  // 音訊執行緒必須沒有在跑
    // 換旋律：音訊執行緒在下一個區塊接手。舊的由 collect() 刪除（音訊執行緒從不釋放記憶體）。
    void setMelody(std::unique_ptr<TuneMelody> melody);
    void collect();

    // ---- 任何執行緒 ----
    void setMode(TuneMode m) noexcept { mode_.store(static_cast<int>(m), std::memory_order_release); }
    TuneMode mode() const noexcept { return static_cast<TuneMode>(mode_.load(std::memory_order_acquire)); }
    void setHarmony(Harmony h) noexcept { harmony_.store(h, std::memory_order_release); }
    Harmony harmony() const noexcept { return harmony_.load(std::memory_order_acquire); }
    // 比較原音時使用：保留延遲，但修正量回到 0。
    void setHold(bool h) noexcept { hold_.store(h, std::memory_order_release); }
    int latencyFrames() const noexcept { return latency_.load(std::memory_order_acquire); }
    float correctionCents() const noexcept { return meterCents_.load(std::memory_order_relaxed); }
    // 半秒內有唱到旋律附近
    bool following() const noexcept { return meterFollowing_.load(std::memory_order_relaxed); }
    // 有資料來不及算完的次數。正常情況永遠是 0。
    std::uint64_t lateGrains() const noexcept { return late_.load(std::memory_order_relaxed); }

    // ---- 音訊執行緒 ----
    bool buffering() const noexcept { return running_ || mode() != TuneMode::Off; }
    void process(float* io, int n, const TuneSong& song) noexcept;
    void reset() noexcept;

private:
    struct Mark {
        std::int64_t at = 0;
        double period = 0.0;
        double cor = 0.0;
        bool voiced = false;
        int third = 0;
    };
    struct Frame {
        std::int64_t center = 0;
        double hz = 0.0;
        double cor = 0.0;
        bool voiced = false;
        int third = 0;
    };
    // 主唱與和聲共用偵測和分析標記，各自以不同週期讀取同一份輸入。
    struct Voice {
        std::vector<float> sum, weight;
        std::int64_t next = 1;
        double at = 0;
        bool rightHalf = false;
    };
    static constexpr int kMarks = 256, kFrames = 64;

    void resetCore() noexcept;
    float tick(float x, const TuneSong& song, std::int64_t blockStart) noexcept;
    void pitchFrame(const TuneSong& song, std::int64_t blockStart) noexcept;
    double yin(const float* w, double& clarity) noexcept;
    double correct(Frame& f, const TuneSong& song, std::int64_t blockStart) noexcept;
    double expression(double error, bool newNote) noexcept;
    void placeMark() noexcept;
    void synthesize(Voice& v, bool harmony) noexcept;
    void addGrain(Voice& v, std::int64_t src, std::int64_t dst, std::int64_t from, std::int64_t to, double width) noexcept;
    double correlate(std::int64_t a, std::int64_t b, int half) const noexcept;
    float in(std::int64_t i) const noexcept { return in_[static_cast<std::size_t>(i & mask_)]; }
    Mark& mark(std::int64_t i) noexcept { return marks_[static_cast<std::size_t>(i % kMarks)]; }

    double fs_ = 48000.0, rate_ = 12000.0;
    int look_ = 0, dec_ = 4, win_ = 0, hop_ = 0, uv_ = 0, minStep_ = 1, stride_ = 1, ahead_ = 0, need_ = 0;
    int fadeLen_ = 1, warmLen_ = 1;

    // 環形緩衝（以絕對樣本位置定址）
    std::int64_t mask_ = 0;
    std::vector<float> in_;
    std::int64_t n_ = 0;  // 已收到的樣本數

    // 降取樣（只給音高偵測用）
    std::vector<float> fir_, low_, scratch_;
    std::vector<double> diff_;
    std::int64_t lowMask_ = 0, lowCount_ = 0, frameCount_ = 0;
    Frame frames_[kFrames];

    // 修正量
    double cur_ = 0.0, lastTarget_ = 0.0;
    std::int64_t lastVoiced_ = -1000, lastTargeted_ = -1000;
    // 只統計同一個音，35 個分析格約為一次自然顫音。不緩衝額外音訊。
    static constexpr int kCenterFrames = 35;
    double offsets_[kCenterFrames]{}, offsetSum_ = 0.0;
    int count_ = 0, write_ = 0;
    std::uint32_t lastMelody_ = 0;

    // 分析標記與合成
    Mark marks_[kMarks];
    std::int64_t markCount_ = 0, nextPos_ = 0;
    Voice lead_, third_;
    float harmonyGain_ = 0.0f, harmonyStep_ = 0.0f;

    // 開關
    bool running_ = false, tuned_ = false;
    int warm_ = 0, mix_ = 0;

    std::atomic<int> mode_{0};
    std::atomic<Harmony> harmony_{Harmony::Off};
    Harmony activeHarmony_ = Harmony::Off;
    std::atomic<bool> hold_{false};
    std::atomic<int> latency_{0};
    std::atomic<float> meterCents_{0.0f};
    std::atomic<bool> meterFollowing_{false};
    std::atomic<std::uint64_t> late_{0};
    int activeMode_ = 0;
    bool activeHold_ = false;
    TuneMelody* melody_ = nullptr;  // 音訊執行緒正在用的
    std::atomic<TuneMelody*> pending_{nullptr}, retired_{nullptr};
};

}}  // namespace es::dsp
