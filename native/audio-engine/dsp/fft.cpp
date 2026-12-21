// SPDX-License-Identifier: MPL-2.0
#include "fft.h"

#include "dsp_common.h"

namespace es { namespace dsp {

void Fft::init(int size) {
    n_ = size;
    rev_.assign(static_cast<std::size_t>(size), 0);
    int bits = 0;
    while ((1 << bits) < size) ++bits;
    for (int i = 0; i < size; ++i) {
        int r = 0;
        for (int b = 0; b < bits; ++b)
            if (i & (1 << b)) r |= 1 << (bits - 1 - b);
        rev_[static_cast<std::size_t>(i)] = r;
    }
    tw_.resize(static_cast<std::size_t>(size / 2));
    for (int k = 0; k < size / 2; ++k) tw_[static_cast<std::size_t>(k)] = std::polar(1.0, -2.0 * kPi * k / size);
}

void Fft::transform(std::complex<double>* a, bool inverse) const noexcept {
    const int n = n_;
    for (int i = 0; i < n; ++i) {
        const int r = rev_[static_cast<std::size_t>(i)];
        if (i < r) std::swap(a[i], a[r]);
    }
    for (int len = 2; len <= n; len <<= 1) {
        const int half = len >> 1;
        const int step = n / len;
        for (int i = 0; i < n; i += len) {
            for (int j = 0; j < half; ++j) {
                std::complex<double> w = tw_[static_cast<std::size_t>(j * step)];
                if (inverse) w = std::conj(w);
                const std::complex<double> u = a[i + j];
                const std::complex<double> v = a[i + j + half] * w;
                a[i + j] = u + v;
                a[i + j + half] = u - v;
            }
        }
    }
}

}}  // namespace es::dsp
