// SPDX-License-Identifier: MPL-2.0
// 客觀量測（離線）：
//   - 整合響度 LUFS：ITU-R BS.1770-4（K 加權、400 ms 區塊、75% 重疊、-70 LUFS 絕對閘、-10 LU 相對閘）。
//     K 加權濾波器以公開的類比參數在任意取樣率下做雙線性轉換（48 kHz 時與標準表列係數相同）。
//   - 響度範圍 LRA：EBU Tech 3342（3 s 短時響度、每 0.1 s、-70 絕對閘、-20 LU 相對閘、10%–95% 分位）。
//   - 真峰值：8 倍內插（每相位 64 點 Hann 窗 sinc）。
#pragma once

#include "audio_file.h"

namespace es { namespace dsp { namespace tools {

struct LoudnessReport {
    double integratedLufs = -150.0;
    double loudnessRangeLu = 0.0;
    double samplePeakDb = -150.0;
    double truePeakDb = -150.0;
    double rmsDb = -150.0;
    double crestDb = 0.0;      // 樣本峰值 - RMS
    double plrDb = 0.0;        // 真峰值 - 整合響度（Peak-to-Loudness Ratio）
    double durationSec = 0.0;
};

LoudnessReport measure(const AudioBuffer& buf);
// 只回報 [begin, end) 範圍內的峰值（內插時仍使用範圍外的樣本，避免把檔案邊緣的截斷當成峰值）。
double truePeakLinear(const std::vector<float>& x, std::size_t begin = 0, std::size_t end = static_cast<std::size_t>(-1));

}}}  // namespace es::dsp::tools
