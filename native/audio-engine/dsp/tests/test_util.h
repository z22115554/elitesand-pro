// SPDX-License-Identifier: MPL-2.0
// 極簡測試框架與共用輔助函式。每個 CHECK 失敗都會記錄並繼續；METRIC 把量測值印成一行，方便整理報告。
#pragma once

#include "active_specs.h"
#include "chain.h"
#include "signals.h"

#include <cmath>
#include <complex>
#include <cstring>
#include <memory>
#include <cstdio>
#include <functional>
#include <string>
#include <vector>

namespace es { namespace dsp { namespace test {

struct TestCase {
    const char* name;
    std::function<void()> fn;
};
std::vector<TestCase>& registry();
int& failures();
const std::string& currentTest();
void setCurrentTest(const std::string& name);

struct Registrar {
    Registrar(const char* name, std::function<void()> fn) { registry().push_back({name, std::move(fn)}); }
};

#define ES_CAT2(a, b) a##b
#define ES_CAT(a, b) ES_CAT2(a, b)
#define TEST_CASE(name)                                                                     \
    static void ES_CAT(test_fn_, __LINE__)();                                               \
    static ::es::dsp::test::Registrar ES_CAT(test_reg_, __LINE__)(name, ES_CAT(test_fn_, __LINE__)); \
    static void ES_CAT(test_fn_, __LINE__)()

#define CHECK(cond, ...)                                                                        \
    do {                                                                                        \
        if (!(cond)) {                                                                          \
            ++::es::dsp::test::failures();                                                      \
            std::printf("  失敗 [%s] %s:%d：%s ", ::es::dsp::test::currentTest().c_str(), __FILE__, __LINE__, #cond); \
            std::printf(__VA_ARGS__);                                                           \
            std::printf("\n");                                                                  \
        }                                                                                       \
    } while (0)

#define METRIC(...)                     \
    do {                                \
        std::printf("  量測 ");         \
        std::printf(__VA_ARGS__);       \
        std::printf("\n");              \
    } while (0)

using Buffer = std::vector<std::vector<float>>;

inline Buffer makeBuffer(int nch, const std::vector<float>& mono) {
    Buffer b(static_cast<std::size_t>(nch), mono);
    for (int c = 1; c < nch; ++c)
        for (auto& v : b[static_cast<std::size_t>(c)]) v *= 0.8f;  // 左右稍微不同
    return b;
}

// 以固定區塊處理整段（in place）。
inline void processFixed(Processor& p, Buffer& b, int block) {
    const int nch = static_cast<int>(b.size());
    const std::size_t n = b[0].size();
    for (std::size_t off = 0; off < n; off += static_cast<std::size_t>(block)) {
        const int m = static_cast<int>(std::min<std::size_t>(static_cast<std::size_t>(block), n - off));
        float* ptrs[kMaxChannels];
        for (int c = 0; c < nch; ++c) ptrs[c] = b[static_cast<std::size_t>(c)].data() + off;
        p.process(ptrs, nch, m);
    }
}

// 以 1..maxBlock 的隨機區塊處理。
inline void processRandom(Processor& p, Buffer& b, int maxBlock, std::uint64_t seed) {
    tools::Rng r(seed);
    const int nch = static_cast<int>(b.size());
    const std::size_t n = b[0].size();
    std::size_t off = 0;
    while (off < n) {
        int m = 1 + static_cast<int>(r.next() % static_cast<std::uint64_t>(maxBlock));
        if (r.next() % 4 == 0) m = 1 + static_cast<int>(r.next() % 3);  // 多測幾個極小區塊
        m = static_cast<int>(std::min<std::size_t>(static_cast<std::size_t>(m), n - off));
        float* ptrs[kMaxChannels];
        for (int c = 0; c < nch; ++c) ptrs[c] = b[static_cast<std::size_t>(c)].data() + off;
        p.process(ptrs, nch, m);
        off += static_cast<std::size_t>(m);
    }
}

inline std::unique_ptr<EffectNode> make(const EffectSpec& s, double fs, int maxBlock, int nch) {
    auto e = makeEffect(s);
    e->prepare(ProcessSpec{fs, maxBlock, nch});
    return e;
}

// 脈衝響應在頻率 f 的複數響應。
inline std::complex<double> responseAt(const std::vector<float>& h, double fs, double f) {
    // 只算到響應衰減到 1e-12 以下為止；旋轉因子以遞迴相乘、每 1024 點重新校正。
    std::size_t last = h.size();
    while (last > 1 && std::fabs(h[last - 1]) < 1e-12f) --last;
    std::complex<double> acc(0.0, 0.0);
    const double w = 2.0 * kPi * f / fs;
    const std::complex<double> step = std::polar(1.0, -w);
    std::complex<double> z(1.0, 0.0);
    for (std::size_t n = 0; n < last; ++n) {
        acc += static_cast<double>(h[n]) * z;
        z *= step;
        if ((n & 1023) == 1023) z = std::polar(1.0, -w * static_cast<double>(n + 1));
    }
    return acc;
}
inline double dbOf(std::complex<double> z) { return 20.0 * std::log10(std::max(1e-30, std::abs(z))); }

// 點擊（不連續）偵測：4 階 2 kHz 高通後的最大絕對值（跳過開頭 skip 個樣本）。
// 用 220 Hz 正弦當輸入時，平滑的增益或濾波變化不會在 2 kHz 以上產生能量，不連續則會。
inline double clickResidual(const std::vector<float>& y, double fs, std::size_t skip) {
    SvfCoeffs a = makeSvf(SvfType::HighPass, fs, 2000.0, 0.5412, 0.0);
    SvfCoeffs b = makeSvf(SvfType::HighPass, fs, 2000.0, 1.3066, 0.0);
    SvfState sa, sb;
    double mx = 0.0;
    for (std::size_t i = 0; i < y.size(); ++i) {
        const double v = svfTick(b, sb, svfTick(a, sa, y[i]));
        if (i >= skip) mx = std::max(mx, std::fabs(v));
    }
    return mx;
}

inline bool bitwiseEqual(const std::vector<float>& a, const std::vector<float>& b, std::size_t* firstDiff = nullptr) {
    const std::size_t n = std::min(a.size(), b.size());
    for (std::size_t i = 0; i < n; ++i) {
        if (std::memcmp(&a[i], &b[i], sizeof(float)) != 0) {
            if (firstDiff) *firstDiff = i;
            return false;
        }
    }
    return a.size() == b.size();
}

constexpr double kRates[] = {44100.0, 48000.0, 96000.0};

}}}  // namespace es::dsp::test
