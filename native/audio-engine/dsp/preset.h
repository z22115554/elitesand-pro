// SPDX-License-Identifier: MPL-2.0
// 預設組：以 JSON 描述整條效果鏈的順序與參數。格式說明見 PRESETS.txt。
// 載入規則：
//   - JSON 語法錯誤、型別錯誤（例如該是數字卻給字串）、不認得的效果類型或欄位 → 拒絕整個預設組；
//   - 數值超出範圍 → 夾到範圍內並回報警告；
//   - 斜率等列舉值不在允許清單 → 取最接近的允許值並回報警告。
// 這些函式只在非即時執行緒使用。
#pragma once

#include "compressor.h"
#include "de_esser.h"
#include "denoiser.h"
#include "doubler.h"
#include "echo.h"
#include "equalizer.h"
#include "gate.h"
#include "high_pass.h"
#include "json.h"
#include "limiter.h"
#include "reverb.h"
#include "saturation.h"

#include <string>
#include <vector>

namespace es { namespace dsp {

enum class EffectType { HighPass, Gate, Compressor, DeEsser, Equalizer, Reverb, Limiter, Denoiser, Doubler, Saturation, Echo };

const char* effectTypeName(EffectType t) noexcept;
bool effectTypeFromName(const std::string& name, EffectType& out) noexcept;

struct EffectSpec {
    EffectType type = EffectType::HighPass;
    HighPassParams highPass;
    GateParams gate;
    CompressorParams compressor;
    DeEsserParams deEsser;
    EqualizerParams equalizer;
    ReverbParams reverb;
    LimiterParams limiter;
    LimiterConfig limiterConfig;
    float preLookaheadMs = 0.0f;  // 0 關閉，0.1–10 ms 在安全限幅器前多一級
    DenoiserParams denoiser;
    DoublerParams doubler;
    SaturationParams saturation;
    EchoParams echo;
    bool enabled() const noexcept;
    void setEnabled(bool on) noexcept;
};

struct Preset {
    std::string name;
    std::string description;
    std::vector<EffectSpec> chain;
};

struct PresetLoadResult {
    bool ok = false;
    Preset preset;
    std::vector<std::string> warnings;
    std::string error;
};

constexpr int kMaxChainLength = 12;

PresetLoadResult loadPresetFromString(const std::string& text);
PresetLoadResult loadPresetFromFile(const std::string& path);
std::string presetToJson(const Preset& preset);

// 直播及錄後試聽共用。增益只在安全限幅器套用一次。
EffectSpec preLimiter(const EffectSpec& finalLimiter);
void expandPreLimiter(Preset& preset);

}}  // namespace es::dsp
