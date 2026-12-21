// SPDX-License-Identifier: MPL-2.0
// 測試與效能量測用：每種效果器「確實在做事」的一組參數（預設關閉的 gate／降噪也打開）。
#pragma once

#include "preset.h"

namespace es { namespace dsp { namespace tools {

constexpr EffectType kAllTypes[] = {EffectType::HighPass, EffectType::Gate,   EffectType::Compressor, EffectType::DeEsser,
                                    EffectType::Equalizer, EffectType::Reverb, EffectType::Limiter,    EffectType::Denoiser,
                                    EffectType::Doubler,   EffectType::Saturation, EffectType::Echo};

inline EffectSpec activeSpec(EffectType t) {
    EffectSpec s;
    s.type = t;
    switch (t) {
        case EffectType::HighPass: s.highPass = {true, 100.0f, 24}; break;
        case EffectType::Gate: s.gate.enabled = true; s.gate.thresholdDb = -35.0f; break;
        case EffectType::Compressor: s.compressor.thresholdDb = -24.0f; s.compressor.ratio = 4.0f; break;
        case EffectType::DeEsser: s.deEsser.thresholdDb = -35.0f; break;
        case EffectType::Equalizer:
            s.equalizer.bands[0].gainDb = -3.0f;
            s.equalizer.bands[1].gainDb = -2.0f;
            s.equalizer.bands[2].gainDb = 3.0f;
            s.equalizer.bands[3].gainDb = 2.0f;
            s.equalizer.bands[4].gainDb = 4.0f;
            break;
        case EffectType::Reverb: s.reverb.mix = 0.3f; break;
        case EffectType::Limiter: s.limiter.ceilingDb = -6.0f; s.limiter.inputGainDb = 6.0f; break;
        case EffectType::Denoiser: s.denoiser.enabled = true; break;
        case EffectType::Doubler: s.doubler.enabled = true; break;
        case EffectType::Saturation: s.saturation.enabled = true; break;
        case EffectType::Echo: s.echo.enabled = true; s.echo.timeMs = 120.0f; break;
    }
    return s;
}

}}}  // namespace es::dsp::tools
