// SPDX-License-Identifier: MPL-2.0
// 演算法殘響：核心是 Signalsmith Basics 1.1.0 的 Reverb（MIT，third_party/signalsmith-basics）。
// 8 線 FDN（Householder 回授）、前後各兩級 Hadamard 擴散、早期反射、回授迴路內的去調（調變），
// 低頻／高頻各自的阻尼濾波。原本自寫的 16 線 FDN（沒有調變）與它和 airwindows 的兩種殘響做過
// 客觀比較（尾段模態持續度、窄頻峰數、回音密度、CPU），它明顯較好，所以換掉；數字見 COMPONENTS.txt。
//
// 這個類別是一層轉接：保留原本的參數與行為約定（預設組與 UI 不用改）——
//   - 各聲道平均 → 預延遲（自己的延遲線，變更時兩個讀取點交叉淡化）→ Signalsmith Reverb（只取濕聲）
//     → 立體寬度（M/S）→ 乾濕混合。
//   - decaySec：低頻 T60（低頻阻尼倍率固定 1，不額外加快低頻衰減）。
//   - hfDecayRatio：高頻的 T60 ÷ 低頻 T60。Signalsmith 的高頻阻尼轉折點 = highCutHz ÷ 2，
//     所以「高頻」指 highCutHz/2 以上（原本是固定 6 kHz）。
//   - lowCutHz／highCutHz：濕聲低切／高切。
//   - mix：wet = min(1, 2·mix)、dry = min(1, 2·(1 - mix))；wetOnly = true 時 dry = 0（送回監聽用）。
//   - 新增（舊預設組沒有這些欄位時用預設值）：sizeMs（房間大小，10–200 ms）、early（早期反射量，0–2.5）、
//     modulation（迴路內去調深度，0–50；0 = 不調變）。
// 零延遲（乾聲不延遲；預延遲只作用在濕聲）。
// Signalsmith 的標頭需要 C++20，所以只在 reverb.cpp 裡引入（pimpl）；這個標頭維持 C++17。
#pragma once

#include "dynamics.h"
#include "effect_base.h"

#include <memory>
#include <vector>

namespace es { namespace dsp {

struct ReverbParams {
    bool enabled = true;
    float preDelayMs = 20.0f;     // 0–250
    float decaySec = 1.6f;        // 0.2–10，低頻 T60
    float hfDecayRatio = 0.5f;    // 0.1–1，高頻（highCutHz/2 以上）的 T60 ÷ 低頻 T60
    float lowCutHz = 150.0f;      // 20–1000，濕聲低切
    float highCutHz = 9000.0f;    // 1000–20000，濕聲高切
    float mix = 0.2f;             // 0–1
    float width = 1.0f;           // 0–1，濕聲立體寬度
    bool wetOnly = false;         // true：只輸出濕聲
    float sizeMs = 80.0f;         // 10–200，房間大小（回授延遲的基準長度）
    float early = 1.5f;           // 0–2.5，早期反射量
    float modulation = 2.0f;      // 0–50，迴路內去調深度
    float diffusion = 0.0f;       // 0–1，濕聲額外擴散
    bool tailOnly = false;        // 僅供直播切換，不儲存在設定檔
};

class Reverb : public Effect<Reverb, ReverbParams> {
public:
    static constexpr double kMaxPreDelayMs = 250.0;
    static constexpr double kMaxSizeMs = 200.0;
    // 同格式節目鏈交換期間，音訊執行緒借用本區塊的濕聲，交接時才移交延遲線。
    void mirrorTail(const Reverb* source) noexcept { mirror_ = source; }
    void adoptTail(Reverb& source) noexcept;
    const char* typeName() const noexcept override { return "reverb"; }

    Reverb();
    ~Reverb() override;
    Reverb(const Reverb&) = delete;
    Reverb& operator=(const Reverb&) = delete;

    void prepareImpl(const ProcessSpec& spec);
    void resetImpl() noexcept;
    void onParams(const ReverbParams& p) noexcept;
    void processWet(float* const* ch, int nch, int n) noexcept;
    int latencyImpl() const noexcept { return 0; }

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
    double fs_ = 48000.0;
    std::vector<float> pre_;
    int prePos_ = 0;
    int preTap_ = 0, preTapOld_ = 0, preTapTarget_ = 0;
    double preFade_ = 1.0, preFadeStep_ = 0.001;
    std::vector<float> monoIn_, wetL_, wetR_;
    LinearSmoother dry_, wet_, width_, diffusion_;
    const Reverb* mirror_ = nullptr;
    bool first_ = true;
};

}}  // namespace es::dsp
