// SPDX-License-Identifier: MPL-2.0
// 延遲回音（echo）：核心是 airwindows 的 TapeDelay2（MIT，third_party/airwindows/TapeDelay2）。
// 磁帶式回音：固定長度的「磁帶環」以可變速度讀寫，回授路徑與輸出各有一個帶通（音色），可加抖動（flutter）。
// 轉接層把它的 0–1 旋鈕換成有單位的參數：
//   timeMs     70–1800：回音間隔（ms）。內部是「帶速」，調整時會像磁帶一樣短暫變調，不會爆音。
//   feedback   0–0.95：回授量（回音次數）
//   toneHz     300–8000：回授與輸出帶通的中心頻率（回音的音色）
//   flutter    0–1：帶速抖動
//   mix        0–1：回音音量（乾聲永遠保持 1，回音疊上去）
//   pingPong   雙聲道交替回授（Signalsmith 延遲線），單聲道仍使用 TapeDelay2。
// 零延遲（乾聲不延遲）。預設關閉。
#pragma once

#include "effect_base.h"

#include <memory>
#include <vector>

namespace es { namespace dsp {

struct EchoParams {
    bool enabled = false;
    float timeMs = 320.0f;
    float feedback = 0.3f;
    float toneHz = 2500.0f;
    float flutter = 0.0f;
    float mix = 0.25f;
    bool pingPong = false;
};

class Echo : public Effect<Echo, EchoParams> {
public:
    const char* typeName() const noexcept override { return "echo"; }
    Echo();
    ~Echo() override;
    Echo(const Echo&) = delete;
    Echo& operator=(const Echo&) = delete;

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const EchoParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

    // 測試用：參數換算（0–1 旋鈕）
    static double timeKnob(double timeMs, double sampleRate) noexcept;
    static double toneKnob(double toneHz, double sampleRate) noexcept;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
    double fs_ = 48000.0;
    std::vector<float> inL_, inR_, outL_, outR_;
    bool first_ = true;
};

}}  // namespace es::dsp
