// SPDX-License-Identifier: MPL-2.0
// 所有效果器共用的外殼：參數交接、旁通交叉淡化、輸入消毒、denormal 防護、區塊切割、音量表。
#pragma once

#include "dsp_common.h"
#include "processor.h"

#include <mutex>
#include <vector>

namespace es { namespace dsp {

constexpr int kMaxChannels = 8;

// 音量表與統計（音訊執行緒每個區塊更新一次，任何執行緒都可以讀）。
struct EffectMeter {
    float gainReductionDb = 0.0f;  // 這個區塊內的最大增益衰減量（正值，dB）
    float inputPeak = 0.0f;        // 這個區塊的輸入峰值（線性）
    float outputPeak = 0.0f;       // 這個區塊的輸出峰值（線性）
};

// 處理鏈看到的共同介面。
class EffectNode : public Processor {
public:
    virtual const char* typeName() const noexcept = 0;
    virtual EffectMeter meter() const noexcept = 0;
};

// CRTP 外殼。Derived 要提供：
//   void prepareImpl(const ProcessSpec&);            // 非即時，可配置
//   void resetImpl() noexcept;                       // 清狀態
//   void onParams(const P&) noexcept;                // 音訊執行緒收到新參數（prepare 時也會呼叫一次）
//   void processWet(float* const* ch, int nch, int n) noexcept;  // 原地產生「效果開啟」時的輸出
//   int  latencyImpl() const noexcept;               // 固定延遲（prepare 後不變）
// P 必須有 bool enabled，且可逐位元組複製。
template <class Derived, class P>
class Effect : public EffectNode {
public:
    using Params = P;

    // 控制執行緒呼叫。無鎖交給音訊執行緒；音訊執行緒在下一個區塊開頭取用並做平滑。
    void setParams(const P& p) noexcept {
        {
            std::lock_guard<std::mutex> lock(controlMutex_);
            lastSet_ = p;
        }
        mailbox_.write(p);
    }

    // 控制執行緒讀回最後一次設定的參數。
    P params() const {
        std::lock_guard<std::mutex> lock(controlMutex_);
        return lastSet_;
    }

    void prepare(const ProcessSpec& spec) override {
        spec_ = spec;
        spec_.channels = clampv(spec.channels, 1, kMaxChannels);
        spec_.maxBlockFrames = std::max(1, spec.maxBlockFrames);
        if (!(spec_.sampleRate > 0.0)) spec_.sampleRate = 48000.0;
        dry_.assign(static_cast<std::size_t>(spec_.channels), std::vector<float>(static_cast<std::size_t>(spec_.maxBlockFrames), 0.0f));
        P p;
        { std::lock_guard<std::mutex> lock(controlMutex_); p = lastSet_; }
        P drained;
        while (mailbox_.read(drained)) {}
        current_ = p;
        derived().prepareImpl(spec_);
        latency_ = std::max(0, derived().latencyImpl());
        dryDelay_.assign(static_cast<std::size_t>(spec_.channels), std::vector<float>(static_cast<std::size_t>(latency_ + 1), 0.0f));
        bypassStep_ = static_cast<float>(1.0 / (std::max(1.0, kBypassRampMs * spec_.sampleRate / 1000.0)));
        derived().onParams(current_);
        prepared_ = true;
        reset();
    }

    void reset() noexcept override {
        derived().resetImpl();
        for (auto& d : dryDelay_) std::fill(d.begin(), d.end(), 0.0f);
        dryPos_ = 0;
        bypassMix_ = current_.enabled ? 0.0f : 1.0f;
        corrupted_ = false;
    }

    void process(float* const* channels, int numChannels, int numFrames) noexcept override {
        if (!prepared_ || channels == nullptr || numFrames <= 0 || numChannels <= 0) return;
        ScopedNoDenormals noDenormals;
        const int nch = std::min(numChannels, spec_.channels);
        float maxGr = 0.0f, inPeak = 0.0f, outPeak = 0.0f;
        grAccum_ = 0.0f;
        for (int offset = 0; offset < numFrames; offset += spec_.maxBlockFrames) {
            const int n = std::min(spec_.maxBlockFrames, numFrames - offset);
            float* ptrs[kMaxChannels];
            for (int c = 0; c < nch; ++c) ptrs[c] = channels[c] + offset;
            processChunk(ptrs, nch, n, inPeak, outPeak);
            maxGr = std::max(maxGr, grAccum_);
        }
        meterGr_.store(maxGr);
        meterIn_.store(inPeak);
        meterOut_.store(outPeak);
    }

    int latencyFrames() const noexcept override { return latency_; }
    EffectMeter meter() const noexcept override { return EffectMeter{meterGr_.load(), meterIn_.load(), meterOut_.load()}; }
    const ProcessSpec& spec() const noexcept { return spec_; }

protected:
    static constexpr double kBypassRampMs = 10.0;

    // 子類別回報這個區塊的增益衰減量（正值，dB）；外殼取區塊內最大值給音量表。
    void reportGainReduction(float db) noexcept { grAccum_ = std::max(grAccum_, db); }
    const P& currentParams() const noexcept { return current_; }

private:
    Derived& derived() noexcept { return static_cast<Derived&>(*this); }

    void processChunk(float* const* ch, int nch, int n, float& inPeak, float& outPeak) noexcept {
        P incoming;
        if (mailbox_.read(incoming)) {
            current_ = incoming;
            derived().onParams(current_);
        }
        if (corrupted_) {  // 上一個區塊偵測到非有限值：清狀態後繼續
            derived().resetImpl();
            corrupted_ = false;
        }
        for (int c = 0; c < nch; ++c) {
            float* x = ch[c];
            for (int i = 0; i < n; ++i) {
                const float s = sanitizeSample(x[i]);
                x[i] = s;
                inPeak = std::max(inPeak, std::fabs(s));
            }
        }
        const bool wantBypass = !current_.enabled;
        // 乾聲（延遲對齊）。
        if (latency_ == 0) {
            for (int c = 0; c < nch; ++c) std::memcpy(dry_[c].data(), ch[c], sizeof(float) * static_cast<std::size_t>(n));
        } else {
            const int len = latency_ + 1;
            int pos = dryPos_;
            for (int c = 0; c < nch; ++c) {
                float* ring = dryDelay_[c].data();
                float* d = dry_[c].data();
                pos = dryPos_;
                for (int i = 0; i < n; ++i) {
                    ring[pos] = ch[c][i];
                    int rd = pos - latency_;
                    if (rd < 0) rd += len;
                    d[i] = ring[rd];
                    if (++pos == len) pos = 0;
                }
            }
            dryPos_ = pos;
        }

        // 旁通時效果器照常運算（保持狀態「溫熱」），重新開啟時從溫熱的狀態交叉淡化回來，不會有冷啟動暫態。
        // 代價是關閉的效果器仍佔 CPU（見 bench 數字）。
        const bool fullyBypassed = wantBypass && bypassMix_ >= 1.0f;
        const float grBefore = grAccum_;
        derived().processWet(ch, nch, n);
        if (fullyBypassed) grAccum_ = grBefore;  // 旁通中：效果器的衰減不影響輸出，音量表顯示 0

        if (fullyBypassed) {
            for (int c = 0; c < nch; ++c) std::memcpy(ch[c], dry_[c].data(), sizeof(float) * static_cast<std::size_t>(n));
        } else if (wantBypass || bypassMix_ > 0.0f) {
            const float target = wantBypass ? 1.0f : 0.0f;
            float mixStart = bypassMix_;
            for (int c = 0; c < nch; ++c) {
                float m = mixStart;
                float* x = ch[c];
                const float* d = dry_[c].data();
                for (int i = 0; i < n; ++i) {
                    if (m < target) m = std::min(target, m + bypassStep_);
                    else if (m > target) m = std::max(target, m - bypassStep_);
                    x[i] = x[i] + (d[i] - x[i]) * m;
                }
                bypassMix_ = m;
            }
        }
        for (int c = 0; c < nch; ++c) {
            float* x = ch[c];
            float pk = 0.0f;
            for (int i = 0; i < n; ++i) {
                if (!std::isfinite(x[i])) {
                    x[i] = 0.0f;
                    corrupted_ = true;
                }
                pk = std::max(pk, std::fabs(x[i]));
            }
            outPeak = std::max(outPeak, pk);
        }
    }

    static float peakOf(const float* x, int n) noexcept {
        float pk = 0.0f;
        for (int i = 0; i < n; ++i) pk = std::max(pk, std::fabs(x[i]));
        return pk;
    }

    ProcessSpec spec_{48000.0, 512, 2};
    P current_{};    // 音訊執行緒擁有
    P lastSet_{};    // 控制端擁有（controlMutex_ 保護）
    mutable std::mutex controlMutex_;
    ParamMailbox<P> mailbox_;
    std::vector<std::vector<float>> dry_;
    std::vector<std::vector<float>> dryDelay_;
    int dryPos_ = 0;
    int latency_ = 0;
    float bypassMix_ = 0.0f;  // 0 = 效果，1 = 乾聲
    float bypassStep_ = 0.001f;
    float grAccum_ = 0.0f;
    bool corrupted_ = false;
    bool prepared_ = false;
    AtomicFloat meterGr_, meterIn_, meterOut_;
};

}}  // namespace es::dsp
