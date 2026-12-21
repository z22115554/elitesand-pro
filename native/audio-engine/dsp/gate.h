// SPDX-License-Identifier: MPL-2.0
// 噪音門／向下擴展器（預設關閉）。
//
// 狀態機（教科書式的遲滯門）：
//   關閉中：偵測電平 >= threshold 才打開。關閉時的增益 = clamp((L - threshold)·(ratio - 1), range, 0) dB，
//           ratio 小（例如 2）時是溫和的擴展器，ratio 大時接近硬門；range 限制最大衰減量。
//   打開中：增益 0 dB；電平掉到 threshold - hysteresis 以下時開始計「保持時間」，
//           保持期間電平回來就重新計時；保持時間過了才關閉並以 release 淡出。
// 針對唱歌：保持時間與 release 拉長、range 設淺（例如 -12 dB），就不會切掉字尾與尾音。
// 偵測器：各聲道取絕對值最大者，平方後以 10 ms 時間常數平滑（RMS 電平）。用 RMS 而不用峰值，
// 是因為底噪的峰值比它的 RMS 高 10–15 dB，峰值偵測會讓門被底噪一直撐開。零延遲。
#pragma once

#include "dynamics.h"
#include "effect_base.h"

namespace es { namespace dsp {

struct GateParams {
    bool enabled = false;
    float thresholdDb = -50.0f;   // -90–0，打開門檻
    float hysteresisDb = 6.0f;    // 0–24，關閉門檻 = threshold - hysteresis
    float rangeDb = -40.0f;       // -90–0，最大衰減量
    float ratio = 4.0f;           // 1–50，向下擴展比
    float attackMs = 1.0f;        // 0.05–50（時間常數）
    float holdMs = 150.0f;        // 0–2000
    float releaseMs = 200.0f;     // 5–3000（時間常數）
};

class Gate : public Effect<Gate, GateParams> {
public:
    const char* typeName() const noexcept override { return "gate"; }
    bool isOpen() const noexcept { return openFlag_.load() > 0.5f; }

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const GateParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    double fs_ = 48000.0;
    double env_ = 0.0, detRelease_ = 0.0;
    double gainDb_ = 0.0;
    double aAttack_ = 0.0, aRelease_ = 0.0;
    double thr_ = -50.0, hyst_ = 6.0, range_ = -40.0, ratio_ = 4.0;
    long long holdSamples_ = 0, holdCounter_ = 0;
    bool open_ = false;
    AtomicFloat openFlag_;
};

}}  // namespace es::dsp
