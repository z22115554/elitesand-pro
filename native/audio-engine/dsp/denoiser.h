// SPDX-License-Identifier: MPL-2.0
// 頻譜式降噪（預設關閉；實驗性，唱歌時不建議開）。
//
// 做法（公開文獻）：
//   - STFT：N = 512（<= 48 kHz）或 1024（96 kHz），跳距 N/4，分析與合成都用 sqrt-Hann 窗，重疊相加。
//   - 噪音估計：平滑後的功率譜在滑動視窗（noiseWindowSec，預設 4 s）內取最小值，再乘上偏差補償
//     （R. Martin, "Noise power spectral density estimation based on optimal smoothing and minimum
//       statistics", IEEE Trans. Speech Audio Process. 9(5), 2001 的簡化版：視窗分成 8 段、每段記最小值）。
//     視窗式的好處是開頭若是數位靜音，估計值最多一個視窗長度後就會跟上實際底噪。
//     freezeProfile = true 時停止更新（先在只有底噪時學習、之後凍結）。
//     限制：持續超過一個視窗長度的長音（唱歌常見）會被當成底噪而被壓——所以唱歌時不建議開。
//   - 增益：決策導向先驗 SNR 的 Wiener 增益
//     （Y. Ephraim, D. Malah, IEEE Trans. ASSP 32(6), 1984；P. Scalart, J. V. Filho, ICASSP 1996），
//     下限 = -reductionDb，並在頻率上做 3 點平滑以減少「音樂噪音」。
//   - 各聲道共用同一組增益（以聲道平均功率估計），保留立體聲像。
// 延遲 = N 個樣本（48 kHz 約 10.7 ms），prepare 後固定；旁通時輸出為延遲對齊後的輸入。
#pragma once

#include "effect_base.h"
#include "fft.h"

#include <complex>
#include <vector>

namespace es { namespace dsp {

struct DenoiserParams {
    bool enabled = false;
    float reductionDb = 12.0f;          // 0–30，最大衰減量
    float noiseWindowSec = 4.0f;        // 1–10，噪音估計的最小值視窗長度
    bool freezeProfile = false;         // true：不再更新噪音估計
};

class Denoiser : public Effect<Denoiser, DenoiserParams> {
public:
    const char* typeName() const noexcept override { return "denoise"; }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const DenoiserParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return fftSize_; }

private:
    void processFrame(int nch) noexcept;

    double fs_ = 48000.0;
    int fftSize_ = 512, hop_ = 128, bins_ = 257;
    Fft fft_;
    std::vector<double> window_;
    std::vector<float> in_[kMaxChannels];
    std::vector<double> accum_[kMaxChannels];
    std::vector<float> ready_[kMaxChannels];
    std::vector<std::complex<double>> spec_[kMaxChannels];
    std::vector<double> power_, smooth_, noise_, prevClean_, gain_, gainSmoothed_;
    int count_ = 0;
    bool noiseInit_ = false;
    double floor_ = 0.25;
    static constexpr int kSubWindows = 8;
    std::vector<double> subMin_, ring_;  // ring_：kSubWindows × bins
    int subLen_ = 70, subCount_ = 0, ringPos_ = 0;
    bool freeze_ = false;
    float lastGr_ = 0.0f;
    int preparedChannels_ = 0;
};

}}  // namespace es::dsp
