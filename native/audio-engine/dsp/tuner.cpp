// SPDX-License-Identifier: MPL-2.0
#include "tuner.h"

#include <algorithm>
#include <cmath>

#include "dsp_common.h"

namespace es { namespace dsp {

namespace {
constexpr double kClarity = 0.80;          // 低於這個就當作氣音或雜音，不修
constexpr double kYinThreshold = 0.15;
constexpr double kGateRms = 0.0025118864;  // -52 dBFS
constexpr int kTolerance = 12;             // 前後 120 ms 內找最接近的目標音（容許搶拍、拖拍與時鐘誤差）
constexpr double kFullRange = 1.2;         // 離目標音這麼多半音以內全力修
constexpr double kFadeRange = 0.8;         // 再過去逐漸放手，滿 2 個半音就不修
constexpr double kRoom = 0.42;             // 下一個標記至少在 0.84 個週期之後，這個距離內不必等它

struct Style {
    double strength, attack, release;
};
constexpr Style kLight{0.65, 0.140, 0.060};
constexpr Style kHeavy{1.0, 0.018, 0.050};

// 關係大小調共用自然音階。傳入未移調的旋律，移調只在主唱目標套一次。
int thirdFor(double note, int majorPc, Harmony direction) noexcept {
    if (direction == Harmony::Off || majorPc < 0 || majorPc > 11) return 0;
    constexpr int scale[] = {0, 2, 4, 5, 7, 9, 11};
    const int pc = (static_cast<int>(std::lround(note)) - majorPc + 120) % 12;
    for (int i = 0; i < 7; ++i) {
        if (scale[i] != pc) continue;
        const int j = i + (direction == Harmony::Upper ? 2 : -2);
        return scale[(j + 7) % 7] - pc + (j < 0 ? -12 : j >= 7 ? 12 : 0);
    }
    return 0;  // 音階外的音不猜
}

inline std::int64_t roundTo(double v) noexcept { return static_cast<std::int64_t>(std::floor(v + 0.5)); }
}  // namespace

Tuner::~Tuner() {
    delete melody_;
    delete pending_.load();
    delete retired_.load();
}

void Tuner::prepare(double sampleRate) {
    fs_ = sampleRate;
    dec_ = std::max(1, static_cast<int>(std::lround(fs_ / 12000.0)));
    rate_ = fs_ / dec_;
    look_ = static_cast<int>(kLookSeconds * fs_);
    win_ = static_cast<int>(0.024 * rate_);
    hop_ = std::max(1, static_cast<int>(0.005 * rate_));
    uv_ = static_cast<int>(0.005 * fs_);
    minStep_ = std::max(1, static_cast<int>(fs_ / 1600.0));
    stride_ = std::max(1, static_cast<int>(std::lround(fs_ / 48000.0)));
    ahead_ = static_cast<int>(0.005 * fs_);
    need_ = ahead_ + (win_ / 2 + 4) * dec_ + 1;
    fadeLen_ = std::max(1, 2 * look_);
    warmLen_ = static_cast<int>(kWarmSeconds * fs_);

    std::int64_t size = 1024;
    while (size < static_cast<std::int64_t>(0.25 * fs_)) size <<= 1;
    mask_ = size - 1;
    in_.assign(static_cast<std::size_t>(size), 0.0f);
    for (Voice* v : {&lead_, &third_}) {
        v->sum.assign(in_.size(), 0.0f);
        v->weight.assign(in_.size(), 0.0f);
    }
    harmonyStep_ = static_cast<float>(1.0 / (fs_ * 0.015));

    // 降取樣低通：Hamming 視窗 sinc，截止 0.4 × 降取樣後的取樣率，群延遲 4 × dec_ 個樣本
    const int half = 4 * dec_;
    fir_.assign(static_cast<std::size_t>(2 * half + 1), 0.0f);
    double total = 0.0;
    std::vector<double> h(fir_.size());
    for (int i = -half; i <= half; ++i) {
        const double a = 0.8 * i / dec_;
        const double sinc = i == 0 ? 1.0 : std::sin(kPi * a) / (kPi * a);
        h[static_cast<std::size_t>(i + half)] = sinc * (0.54 + 0.46 * std::cos(kPi * i / half));
        total += h[static_cast<std::size_t>(i + half)];
    }
    for (std::size_t i = 0; i < h.size(); ++i) fir_[i] = static_cast<float>(h[i] / total);

    std::int64_t low = 64;
    while (low < 2 * win_) low <<= 1;
    lowMask_ = low - 1;
    low_.assign(static_cast<std::size_t>(low), 0.0f);
    scratch_.assign(static_cast<std::size_t>(win_), 0.0f);
    diff_.assign(static_cast<std::size_t>(win_ / 2 + 2), 1.0);
    reset();
}

void Tuner::setMelody(std::unique_ptr<TuneMelody> melody) {
    collect();
    delete pending_.exchange(melody.release(), std::memory_order_acq_rel);
}

void Tuner::collect() { delete retired_.exchange(nullptr, std::memory_order_acq_rel); }

void Tuner::resetCore() noexcept {
    std::fill(in_.begin(), in_.end(), 0.0f);
    for (Voice* v : {&lead_, &third_}) {
        std::fill(v->sum.begin(), v->sum.end(), 0.0f);
        std::fill(v->weight.begin(), v->weight.end(), 0.0f);
        v->next = 1;
        v->at = uv_;
        v->rightHalf = false;
    }
    harmonyGain_ = 0.0f;
    std::fill(low_.begin(), low_.end(), 0.0f);
    n_ = lowCount_ = frameCount_ = 0;
    for (auto& f : frames_) f = Frame{};
    cur_ = lastTarget_ = 0.0;
    lastVoiced_ = lastTargeted_ = -1000;
    marks_[0] = Mark{0, static_cast<double>(uv_), 0.0, false};
    markCount_ = 1;
    nextPos_ = uv_;
    lastMelody_ = 0;
    count_ = write_ = 0;
    offsetSum_ = 0.0;
    meterCents_.store(0.0f, std::memory_order_relaxed);
    meterFollowing_.store(false, std::memory_order_relaxed);
}

void Tuner::reset() noexcept {
    activeMode_ = mode_.load(std::memory_order_acquire);
    tuned_ = running_ = activeMode_ != 0;
    warm_ = warmLen_;
    mix_ = tuned_ ? fadeLen_ : 0;
    latency_.store(tuned_ ? look_ : 0, std::memory_order_release);
    resetCore();
}

void Tuner::process(float* io, int n, const TuneSong& song) noexcept {
    if (pending_.load(std::memory_order_acquire) && !retired_.load(std::memory_order_acquire)) {
        TuneMelody* old = melody_;
        melody_ = pending_.exchange(nullptr, std::memory_order_acq_rel);
        retired_.store(old, std::memory_order_release);
        count_ = 0;
        lastTarget_ = 0.0;
        lastTargeted_ = -1000;
    }
    const int wanted = mode_.load(std::memory_order_acquire);
    activeHold_ = hold_.load(std::memory_order_acquire);
    const bool on = wanted != 0;
    activeHarmony_ = on && !activeHold_ ? harmony() : Harmony::Off;
    if (on) activeMode_ = wanted;  // 關閉時沿用原本的力道，直到淡出結束
    if (!on && !running_) return;
    if (on && !running_) {
        resetCore();
        running_ = true;
        warm_ = 0;
    }

    // 兩路相差 look_。關閉時若直接回原聲，會跳過延遲裡的短音。
    // 讓原聲和修音交疊兩倍延遲，時間軸上的每個樣本至少有一路保留。
    // 開啟時不會跳過樣本，用較短的淡化。中途反悔就從當前比例折返。
    const std::int64_t start = n_;
    for (int i = 0; i < n && (on || mix_ > 0); ++i) {
        const float dry = io[i];
        const float wet = tick(dry, song, start);
        if (warm_ < warmLen_) ++warm_;
        if (!on) --mix_;
        else if (warm_ >= warmLen_) mix_ = std::min(mix_ + 4, fadeLen_);

        const bool mostlyWet = mix_ >= look_;
        if (mostlyWet != tuned_) {
            tuned_ = mostlyWet;
            latency_.store(tuned_ ? look_ : 0, std::memory_order_release);
        }
        if (mix_ == fadeLen_) io[i] = wet;
        else if (mix_ > 0) {
            const float w = static_cast<float>(mix_) / static_cast<float>(fadeLen_);
            io[i] = sanitizeSample(dry) * (1.0f - w) + wet * w;
        }
    }
    if (!on && mix_ == 0) {
        running_ = false;
        meterCents_.store(0.0f, std::memory_order_relaxed);
        meterFollowing_.store(false, std::memory_order_relaxed);
    }
}

float Tuner::tick(float x, const TuneSong& song, std::int64_t blockStart) noexcept {
    in_[static_cast<std::size_t>(n_ & mask_)] = sanitizeSample(x);
    const std::int64_t at = n_++;
    if (at % dec_ == 0) {
        const int taps = static_cast<int>(fir_.size());
        float s = 0.0f;
        for (int i = 0; i < taps; ++i) s += fir_[static_cast<std::size_t>(i)] * in(at - i);
        low_[static_cast<std::size_t>(lowCount_ & lowMask_)] = s;
        ++lowCount_;
        if (lowCount_ == frameCount_ * hop_ + win_) pitchFrame(song, blockStart);
    }
    while (n_ >= nextPos_ + need_) {
        placeMark();
        synthesize(lead_, false);
        synthesize(third_, true);
    }
    const std::int64_t o = at - look_;
    if (o < 0) return 0.0f;
    const auto k = static_cast<std::size_t>(o & mask_);
    const float w = lead_.weight[k];
    // 權重不足（剛開始、標記跳動的縫隙）時保留原值，不硬放大
    const float y = w > 0.25f ? lead_.sum[k] / w : lead_.sum[k];
    lead_.sum[k] = lead_.weight[k] = 0.0f;
    // 和聲約 -16 dB，開始、結束時保留音粒的淡化，避免把縫隙放大。
    const float h = third_.sum[k] / std::max(1.0f, third_.weight[k]);
    third_.sum[k] = third_.weight[k] = 0.0f;
    const bool sing = activeHarmony_ != Harmony::Off && song.active && song.majorPc >= 0 &&
                      melody_ && melody_->id == song.melodyId && frameCount_ - lastTargeted_ < 5;
    harmonyGain_ = std::clamp(harmonyGain_ + (sing ? harmonyStep_ : -harmonyStep_), 0.0f, 1.0f);
    return y + 0.16f * harmonyGain_ * h;
}

void Tuner::pitchFrame(const TuneSong& song, std::int64_t blockStart) noexcept {
    const std::int64_t first = frameCount_ * hop_;
    double energy = 0.0;
    for (int i = 0; i < win_; ++i) {
        const float v = low_[static_cast<std::size_t>((first + i) & lowMask_)];
        scratch_[static_cast<std::size_t>(i)] = v;
        energy += static_cast<double>(v) * v;
    }
    Frame f;
    f.center = (first + win_ / 2) * dec_ - 4 * dec_;
    if (std::sqrt(energy / win_) > kGateRms) {
        double clarity = 0.0;
        f.hz = yin(scratch_.data(), clarity);
        f.voiced = f.hz > 0.0 && clarity > kClarity;
    }
    f.cor = correct(f, song, blockStart);
    frames_[static_cast<std::size_t>(frameCount_ % kFrames)] = f;
    ++frameCount_;
    meterCents_.store(static_cast<float>(f.cor * 100.0), std::memory_order_relaxed);
    meterFollowing_.store(frameCount_ - lastTargeted_ < 100, std::memory_order_relaxed);
}

double Tuner::yin(const float* x, double& clarity) noexcept {
    const int width = win_ / 2;
    const int maxT = std::min(width - 1, static_cast<int>(rate_ / kMinHz));
    const int minT = static_cast<int>(rate_ / kMaxHz);
    double run = 0.0;
    diff_[0] = 1.0;
    for (int t = 1; t <= maxT; ++t) {
        const int first = (win_ - width - t) / 2;
        float s = 0.0f;
        for (int i = first; i < first + width; ++i) {
            const float q = x[i] - x[i + t];
            s += q * q;
        }
        run += s;
        diff_[static_cast<std::size_t>(t)] = run > 0.0 ? s * t / run : 1.0;
    }
    const auto d = [this](int t) { return diff_[static_cast<std::size_t>(t)]; };
    int best = -1;
    for (int t = minT; t < maxT; ++t) {
        if (d(t) >= kYinThreshold) continue;
        while (t + 1 < maxT && d(t + 1) < d(t)) ++t;
        best = t;
        break;
    }
    if (best < 0) {
        best = minT;
        for (int t = minT; t < maxT; ++t)
            if (d(t) < d(best)) best = t;
    }
    if (best <= minT || best >= maxT - 1) return 0.0;
    const double a = d(best - 1), b = d(best), c = d(best + 1), den = a - 2.0 * b + c;
    const double shift = std::fabs(den) > 1e-9 ? 0.5 * (a - c) / den : 0.0;
    clarity = 1.0 - b;
    return rate_ / (best + shift);
}

// 快速通過字頭與轉音。穩定後只修最近一段的中心，不逐格抵消顫音。
// 使用已經到達的分析格，固定容量，不增加前瞻或改變 OBS 的同步補償。
double Tuner::expression(double error, bool newNote) noexcept {
    // 30 ms 內超過 48 音分的單向位移通常是滑音，先放手，等落音再收準。
    if (newNote || (count_ >= 6 && std::abs(error - offsets_[(write_ + kCenterFrames - 6) % kCenterFrames]) > 0.48)) {
        count_ = write_ = 0;
        offsetSum_ = 0.0;
    }
    if (count_ == kCenterFrames) offsetSum_ -= offsets_[write_];
    else ++count_;
    offsets_[write_] = error;
    offsetSum_ += error;
    write_ = (write_ + 1) % kCenterFrames;
    // 慢慢滑回正音時，30 ms 的變化可能很小，整段平均卻還停在字頭。
    // 最近 15 ms 已往目標移動超過一般顫音的幅度時，捨去過時的偏差。
    if (count_ >= 10) {
        const double recent = (error + offsets_[(write_ + kCenterFrames - 2) % kCenterFrames]
                                     + offsets_[(write_ + kCenterFrames - 3) % kCenterFrames]) / 3;
        const double center = offsetSum_ / count_;
        if (std::abs(center - recent) > 0.33 && std::abs(recent) < std::abs(center)) {
            count_ = 1;
            offsetSum_ = error;
        }
    }
    const double onset = std::clamp((count_ - 4) / 6.0, 0.0, 1.0);
    return onset * offsetSum_ / count_;
}

double Tuner::correct(Frame& f, const TuneSong& song, std::int64_t blockStart) noexcept {
    const Style& style = activeMode_ == static_cast<int>(TuneMode::Heavy) ? kHeavy : kLight;
    double want = 0.0;
    bool acting = false;
    bool returning = false;
    if (f.voiced) {
        const bool usable = song.active && melody_ && melody_->id == song.melodyId && !melody_->cents.empty();
        if (usable && !activeHold_) {
            const double pitch = 69.0 + 12.0 * std::log2(f.hz / 440.0);
            const double pos = song.position + static_cast<double>(f.center - blockStart) / fs_ * song.rate;
            const double tick = std::floor(pos * TuneMelody::kTicksPerSecond + 1e-6);
            const double size = static_cast<double>(melody_->cents.size());
            double best = 0.0, bestCost = 99.0;
            if (tick > -kTolerance - 1.0 && tick < size + kTolerance) {
                const int center = static_cast<int>(tick);
                const int from = std::max(0, center - kTolerance);
                const int to = std::min(static_cast<int>(melody_->cents.size()) - 1, center + kTolerance);
                for (int j = from; j <= to; ++j) {
                    const int cents = melody_->cents[static_cast<std::size_t>(j)];
                    if (cents <= 0) continue;
                    double g = cents / 100.0 + song.key;
                    g += 12.0 * std::nearbyint((pitch - g) / 12.0);  // 高八度或低八度唱也算對
                    double cost = std::fabs(pitch - g) + 0.004 * std::abs(j - center);
                    if (std::fabs(g - lastTarget_) < 1e-6) cost -= 0.25;  // 不在兩個音之間抖動
                    if (cost < bestCost) {
                        bestCost = cost;
                        best = g;
                    }
                }
            }
            if (best > 0.0) {
                const double e = best - pitch, off = std::fabs(e);
                const double w = off < kFullRange ? 1.0 : std::max(0.0, 1.0 - (off - kFullRange) / kFadeRange);
                if (w > 0.0) {
                    const bool newNote = !count_ || lastMelody_ != song.melodyId || std::abs(best - lastTarget_) > 0.01;
                    want = style.strength * expression(e, newNote) * w;
                    returning = count_ <= 8 && (cur_ * e < 0 || std::abs(cur_) > std::abs(e));
                    acting = true;
                    lastTargeted_ = frameCount_;
                    lastMelody_ = song.melodyId;
                    lastTarget_ = best;
                    if (count_ >= 9 && off < 0.85) f.third = thirdFor(best - song.key, song.majorPc, activeHarmony_);
                }
            }
        }
        if (frameCount_ - lastVoiced_ > 16) cur_ = 0.0;  // 新的一句從 0 開始
        lastVoiced_ = frameCount_;
    }
    if (!acting) {
        count_ = 0;
        lastTarget_ = 0.0;
    }
    const double dt = hop_ / rate_;
    // 長音放慢控制，仍保留重修落音時的快速收準。
    const double attack = count_ >= kCenterFrames ? std::max(0.085, style.attack) : style.attack;
    // 切音或滑音時快速退回原聲，避免上一個偏差跨進落音。
    const double time = returning ? 0.012 : (acting ? attack : style.release);
    cur_ += (1.0 - std::exp(-dt / time)) * (want - cur_);
    if (!acting && std::fabs(cur_) < 1e-4) cur_ = 0.0;
    return cur_;
}

double Tuner::correlate(std::int64_t a, std::int64_t b, int half) const noexcept {
    float xy = 0.0f, yy = 1e-12f;
    for (int i = -half; i <= half; i += 2 * stride_) {
        const float p = in(a + i);
        xy += p * in(b + i);
        yy += p * p;
    }
    return static_cast<double>(xy) / std::sqrt(static_cast<double>(yy));
}

// 分析標記：有音高時每個週期一個，用與前一個週期的相似度微調；沒有音高時固定間隔。
void Tuner::placeMark() noexcept {
    std::int64_t pos = nextPos_;
    const std::int64_t limit = pos + ahead_;
    Frame f;
    for (std::int64_t k = frameCount_ - 1; k >= 0 && k > frameCount_ - kFrames; --k) {
        const Frame& c = frames_[static_cast<std::size_t>(k % kFrames)];
        if (c.center <= limit) {
            f = c;
            break;
        }
    }
    const Mark& prev = mark(markCount_ - 1);
    const bool voiced = f.voiced && std::fabs(static_cast<double>(f.center - pos)) < 0.012 * fs_;
    const double period = voiced ? fs_ / f.hz : uv_;
    if (voiced && prev.voiced) {
        const int half = static_cast<int>(period * 0.5), span = static_cast<int>(period * 0.16);
        double bestScore = -1e30;
        std::int64_t best = pos;
        const auto consider = [&](int q) {
            const double s = correlate(pos + q, prev.at, half) * (1.0 - 0.05 * std::abs(q) / std::max(1, span));
            if (s > bestScore) {
                bestScore = s;
                best = pos + q;
            }
        };
        for (int q = -span; q <= span; q += stride_) consider(q);
        if (stride_ > 1) {  // 高取樣率：先粗找，再在附近逐點找
            const int near = static_cast<int>(best - pos);
            for (int q = std::max(-span, near - stride_ + 1); q <= std::min(span, near + stride_ - 1); ++q) consider(q);
        }
        pos = best;
    } else if (voiced) {
        float peak = 0.0f;
        std::int64_t best = pos;
        for (std::int64_t a = pos; a < pos + static_cast<std::int64_t>(period * 0.7); ++a) {
            const float v = std::fabs(in(a));
            if (v > peak) {
                peak = v;
                best = a;
            }
        }
        pos = best;
    }
    if (pos <= prev.at) pos = prev.at + minStep_;
    mark(markCount_) = Mark{pos, period, voiced ? f.cor : 0.0, voiced, voiced ? f.third : 0};
    ++markCount_;
    nextPos_ = roundTo(static_cast<double>(pos) + period);
}

// 合成：每個輸出週期挑最近的分析標記，把那一段（左右各到相鄰標記）搬到新的位置。
// 左半邊先放、右半邊等下一個標記出來再放，這樣低音也趕得上固定延遲。
void Tuner::synthesize(Voice& v, bool harmony) noexcept {
    for (;;) {
        if (!v.rightHalf) {
            if (v.next >= markCount_) return;
            while (v.next + 1 < markCount_ && std::fabs(static_cast<double>(mark(v.next + 1).at) - v.at) <=
                                               std::fabs(static_cast<double>(mark(v.next).at) - v.at))
                ++v.next;
            const Mark& m = mark(v.next);
            if (harmony && !m.third) {
                ++v.next;
                v.at = static_cast<double>(m.at) + m.period;
                continue;
            }
            if (v.next + 1 >= markCount_ && v.at - static_cast<double>(m.at) > kRoom * m.period) return;
            if (!m.voiced) v.at = static_cast<double>(m.at);
            const std::int64_t left = m.at - mark(v.next - 1).at;
            addGrain(v, m.at, roundTo(v.at), -left + 1, 0, static_cast<double>(left));
            v.rightHalf = true;
        }
        if (v.next + 1 >= markCount_) return;
        const Mark& m = mark(v.next);
        const std::int64_t right = mark(v.next + 1).at - m.at;
        addGrain(v, m.at, roundTo(v.at), 0, right, static_cast<double>(right));
        v.rightHalf = false;
        if (m.voiced) {
            const double shift = m.cor + (harmony ? m.third : 0);
            v.at += shift == 0.0 ? static_cast<double>(right) : right / std::exp2(shift / 12.0);
        } else {
            ++v.next;
            v.at = static_cast<double>(mark(v.next).at);
        }
    }
}

void Tuner::addGrain(Voice& v, std::int64_t src, std::int64_t dst, std::int64_t from, std::int64_t to, double width) noexcept {
    const std::int64_t emitted = n_ - 1 - look_;  // 這個位置（含）以後還沒送出
    if (dst + from < emitted) {
        if (dst + from >= 0) late_.fetch_add(1, std::memory_order_relaxed);
        from = std::max(from, emitted - dst);
    }
    for (std::int64_t q = from; q < to; ++q) {
        const float w = static_cast<float>(0.5 + 0.5 * std::cos(kPi * static_cast<double>(q) / width));
        const auto b = static_cast<std::size_t>((dst + q) & mask_);
        v.sum[b] += w * in(src + q);
        v.weight[b] += w;
    }
}

}}  // namespace es::dsp
