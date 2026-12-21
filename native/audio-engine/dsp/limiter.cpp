// SPDX-License-Identifier: MPL-2.0
#include "limiter.h"

namespace es { namespace dsp {

void Limiter::prepareImpl(const ProcessSpec& spec) {
    fs_ = spec.sampleRate;
    const double la = clampv(static_cast<double>(config_.lookaheadMs), 0.1, 10.0);
    lookahead_ = std::max(1, static_cast<int>(la * 0.001 * fs_ + 0.5));
    window_ = lookahead_ + 1;
    tpDelay_ = config_.truePeak ? kTpHalf : 0;
    latency_ = lookahead_ + tpDelay_;
    delayLen_ = latency_ + 1;
    for (int c = 0; c < kMaxChannels; ++c) {
        if (c < spec.channels) {
            delay_[c].assign(static_cast<std::size_t>(delayLen_), 0.0f);
            hist_[c].assign(kHistLen, 0.0f);
        } else {
            delay_[c].clear();
            hist_[c].clear();
        }
    }
    dqCap_ = window_ + 2;  // 推入新值的瞬間最多有 window_ + 1 個元素
    dqVal_.assign(static_cast<std::size_t>(dqCap_), 1.0);
    dqIdx_.assign(static_cast<std::size_t>(dqCap_), 0);
    boxBuf_.assign(static_cast<std::size_t>(window_), 1.0);
    ceilHist_.assign(static_cast<std::size_t>(window_), 1.0);
    aSmooth_ = onePoleCoef(20.0, fs_);
    // 4 倍內插係數：x(t + p/4) ≈ Σ_k x[t+k]·sinc(p/4 - k)·hann，k = -7..8，各相位正規化成直流增益 1。
    for (int p = 1; p <= 3; ++p) {
        const double delta = p / 4.0;
        double sum = 0.0;
        for (int j = 0; j < kHistLen; ++j) {
            const int k = j - (kTpHalf - 1);  // j = 0 → k = -7
            const double tau = delta - k;
            const double sinc = std::fabs(tau) < 1e-12 ? 1.0 : std::sin(kPi * tau) / (kPi * tau);
            const double T = kTpHalf + 0.5;
            const double win = std::fabs(tau) < T ? 0.5 * (1.0 + std::cos(kPi * tau / T)) : 0.0;
            tpCoef_[p - 1][j] = static_cast<float>(sinc * win);
            sum += sinc * win;
        }
        for (int j = 0; j < kHistLen; ++j) tpCoef_[p - 1][j] = static_cast<float>(tpCoef_[p - 1][j] / sum);
    }
    first_ = true;
}

void Limiter::resetImpl() noexcept {
    for (auto& d : delay_) std::fill(d.begin(), d.end(), 0.0f);
    for (auto& h : hist_) std::fill(h.begin(), h.end(), 0.0f);
    delayPos_ = 0;
    histPos_ = 0;
    prevInterPeak_ = 0.0;
    dqHead_ = dqTail_ = 0;
    std::fill(boxBuf_.begin(), boxBuf_.end(), 1.0);
    boxSum_ = static_cast<double>(window_);
    boxPos_ = 0;
    t_ = 0;
    recomputeCounter_ = 0;
    gain_ = 1.0;
    inGain_ = inGainT_;
    ceil_ = ceilT_;
    std::fill(ceilHist_.begin(), ceilHist_.end(), ceil_);
}

void Limiter::onParams(const LimiterParams& p) noexcept {
    ceilT_ = dbToGain(clampv(p.ceilingDb, -24.0f, 0.0f));
    inGainT_ = dbToGain(clampv(p.inputGainDb, -12.0f, 24.0f));
    aRelease_ = onePoleCoef(clampv(p.releaseMs, 1.0f, 1000.0f), fs_);
    if (first_) {
        ceil_ = ceilT_;
        inGain_ = inGainT_;
        first_ = false;
    }
}

void Limiter::processWet(float* const* ch, int nch, int n) noexcept {
    double maxGr = 0.0;
    long long clamps = 0;
    for (int i = 0; i < n; ++i) {
        if (inGain_ != inGainT_) {
            inGain_ = inGainT_ + (inGain_ - inGainT_) * aSmooth_;
            if (std::fabs(inGain_ - inGainT_) < 1e-9) inGain_ = inGainT_;
        }
        if (ceil_ != ceilT_) {
            ceil_ = ceilT_ + (ceil_ - ceilT_) * aSmooth_;
            if (std::fabs(ceil_ - ceilT_) < 1e-9) ceil_ = ceilT_;
        }
        // 寫入延遲線與內插歷史；算出樣本 t = 現在 - tpDelay 的峰值。
        double peak = 0.0, inter = 0.0;
        for (int c = 0; c < nch; ++c) {
            const float x = static_cast<float>(ch[c][i] * inGain_);
            delay_[c][delayPos_] = x;
            if (tpDelay_ > 0) {
                float* h = hist_[c].data();
                h[histPos_] = x;
                // h 以 histPos_+1 為最舊；把它當成 x[n-15..n]
                double acc[3] = {0.0, 0.0, 0.0};
                int idx = histPos_ + 1;
                for (int j = 0; j < kHistLen; ++j, ++idx) {
                    if (idx == kHistLen) idx = 0;
                    const double v = h[idx];
                    acc[0] += tpCoef_[0][j] * v;
                    acc[1] += tpCoef_[1][j] * v;
                    acc[2] += tpCoef_[2][j] * v;
                }
                int centre = histPos_ - kTpHalf;
                if (centre < 0) centre += kHistLen;
                peak = std::max(peak, static_cast<double>(std::fabs(h[centre])));
                inter = std::max(inter, std::max(std::fabs(acc[0]), std::max(std::fabs(acc[1]), std::fabs(acc[2]))));
            } else {
                peak = std::max(peak, static_cast<double>(std::fabs(x)));
            }
        }
        if (tpDelay_ > 0) {
            if (++histPos_ == kHistLen) histPos_ = 0;
            const double cur = inter;
            peak = std::max(peak, std::max(prevInterPeak_, cur));
            prevInterPeak_ = cur;
        }
        const double req = peak > ceil_ ? ceil_ / peak : 1.0;
        const int ceilSlot = static_cast<int>(t_ % window_);
        // 滑動最小值
        while (dqTail_ != dqHead_) {
            int back = dqTail_ - 1;
            if (back < 0) back += dqCap_;
            if (dqVal_[back] >= req) dqTail_ = back;
            else break;
        }
        dqVal_[dqTail_] = req;
        dqIdx_[dqTail_] = t_;
        if (++dqTail_ == dqCap_) dqTail_ = 0;
        while (dqIdx_[dqHead_] <= t_ - window_) {
            if (++dqHead_ == dqCap_) dqHead_ = 0;
        }
        const double h = dqVal_[dqHead_];
        // 滑動平均
        boxSum_ += h - boxBuf_[boxPos_];
        boxBuf_[boxPos_] = h;
        if (++boxPos_ == window_) boxPos_ = 0;
        if (++recomputeCounter_ >= 65536) {
            recomputeCounter_ = 0;
            double s = 0.0;
            for (double v : boxBuf_) s += v;
            boxSum_ = s;
        }
        const double box = std::min(1.0, boxSum_ / window_);
        // 回復
        if (box < gain_) gain_ = box;
        else gain_ = box + (gain_ - box) * aRelease_;
        maxGr = std::max(maxGr, -20.0 * std::log10(std::max(gain_, 1e-12)));
        // 這個輸出樣本對應的 r 是 lookahead 步之前算的；用當時的上限做最後保險。
        const int oldSlot = static_cast<int>((t_ + 1) % window_);  // = (t_ - lookahead) mod window
        const double ceilForSample = (t_ >= lookahead_) ? ceilHist_[oldSlot] : ceil_;
        ceilHist_[ceilSlot] = ceil_;
        int rd = delayPos_ - latency_;
        if (rd < 0) rd += delayLen_;
        for (int c = 0; c < nch; ++c) {
            double y = delay_[c][rd] * gain_;
            const double lim = std::max(ceilForSample, ceil_);
            // 平均值的捨入可能讓 |y| 比上限大 1e-16 等級；這種情況直接夾住、不計數。
            // 只有超出量大於 1e-9（相對）才算「保險夾限觸發」——那代表演算法的保證失效。
            if (y > lim) { if (y > lim * (1.0 + 1e-9)) ++clamps; y = lim; }
            else if (y < -lim) { if (y < -lim * (1.0 + 1e-9)) ++clamps; y = -lim; }
            ch[c][i] = static_cast<float>(y);
        }
        if (++delayPos_ == delayLen_) delayPos_ = 0;
        ++t_;
    }
    if (clamps) clampCount_.fetch_add(clamps, std::memory_order_relaxed);
    reportGainReduction(static_cast<float>(maxGr));
}

}}  // namespace es::dsp
