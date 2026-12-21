// SPDX-License-Identifier: MPL-2.0
// 小型的基 2 複數 FFT（迭代式 Cooley–Tukey，位元反轉後就地蝴蝶運算）。
// 旋轉因子與位元反轉表在 prepare（init）時配置；transform 本身不配置。
#pragma once

#include <complex>
#include <vector>

namespace es { namespace dsp {

class Fft {
public:
    void init(int size);  // size 必須是 2 的冪次
    int size() const noexcept { return n_; }
    // inverse = true 時做逆轉換（不含 1/N，呼叫端自行縮放）。
    void transform(std::complex<double>* data, bool inverse) const noexcept;

private:
    int n_ = 0;
    std::vector<int> rev_;
    std::vector<std::complex<double>> tw_;
};

}}  // namespace es::dsp
