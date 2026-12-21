// SPDX-License-Identifier: MPL-2.0
// 前瞻峰值限幅器。
//
// 演算法（教科書式的前瞻限幅，自行推導）：
//   1. 每個樣本算出「需要的增益」r[t] = min(1, ceiling / peak[t])。peak 是各聲道絕對值最大者；
//      truePeak 開啟時再加上 4 倍內插（16 點 Hann 窗 sinc）估計的樣本間峰值。
//   2. 對 r 取長度 W = lookahead + 1 的滑動最小值 h[m]（單調佇列，O(1)）。
//   3. 對 h 取同長度的滑動平均 G[m]；由於平均裡的每一項都 <= r[m - lookahead]，
//      把輸出延遲 lookahead 個樣本即可保證 |y| <= ceiling，而且增益變化是平滑的斜坡（起音 = 前瞻時間）。
//   4. 增益往上回復時再以 releaseMs（線性增益上的一階時間常數）平滑；往下時直接跟隨，所以不破壞第 3 點的保證。
//   5. 最後保險：輸出若因浮點捨入超過上限就夾住（並計數，測試要求為 0 或僅捨入等級）。
// 延遲 = lookahead 樣本（truePeak 時再加 8）。前瞻時間與 truePeak 在 prepare 前以 setConfig 設定，之後固定，
// 所以 latencyFrames() 在 prepare 之後不會變。旁通時輸出為延遲對齊後的輸入。
#pragma once

#include "dynamics.h"
#include "effect_base.h"

#include <vector>

namespace es { namespace dsp {

struct LimiterParams {
    bool enabled = true;
    float ceilingDb = -1.0f;     // -24–0
    float releaseMs = 80.0f;     // 1–1000（時間常數）
    float inputGainDb = 0.0f;    // -12–24
};

struct LimiterConfig {
    float lookaheadMs = 1.5f;    // 0.1–10
    bool truePeak = true;
};

class Limiter : public Effect<Limiter, LimiterParams> {
public:
    static constexpr int kTpHalf = 8;  // 內插濾波器半長
    const char* typeName() const noexcept override { return "limiter"; }

    void setConfig(const LimiterConfig& c) noexcept { config_ = c; }  // 只在 prepare 前呼叫
    const LimiterConfig& config() const noexcept { return config_; }
    long long safetyClampCount() const noexcept { return clampCount_.load(std::memory_order_relaxed); }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const LimiterParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return latency_; }

private:
    LimiterConfig config_;
    double fs_ = 48000.0;
    int lookahead_ = 72, window_ = 73, latency_ = 72, tpDelay_ = 0;
    // 主延遲線（已乘輸入增益）
    std::vector<float> delay_[kMaxChannels];
    int delayPos_ = 0, delayLen_ = 1;
    // 真峰值內插
    std::vector<float> hist_[kMaxChannels];
    int histPos_ = 0;
    static constexpr int kHistLen = 2 * kTpHalf;  // 16
    float tpCoef_[3][kHistLen] = {};
    double prevInterPeak_ = 0.0;
    // 滑動最小值（單調佇列，環形）
    std::vector<double> dqVal_;
    std::vector<long long> dqIdx_;
    int dqHead_ = 0, dqTail_ = 0, dqCap_ = 1;
    // 滑動平均
    std::vector<double> boxBuf_;
    int boxPos_ = 0;
    double boxSum_ = 0.0;
    long long t_ = 0;
    int recomputeCounter_ = 0;
    // 其他
    double gain_ = 1.0, aRelease_ = 0.0;
    double inGain_ = 1.0, inGainT_ = 1.0, ceil_ = 0.891, ceilT_ = 0.891, aSmooth_ = 0.0;
    std::vector<double> ceilHist_;
    bool first_ = true;
    std::atomic<long long> clampCount_{0};
};

}}  // namespace es::dsp
