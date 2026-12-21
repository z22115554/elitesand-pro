// SPDX-License-Identifier: MPL-2.0
// 共用的小工具：dB 換算、denormal 防護、輸入消毒、一階平滑係數、無鎖參數信箱。
#pragma once

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <type_traits>

#if !defined(ES_DSP_DISABLE_FTZ) && (defined(__SSE__) || defined(_M_X64) || (defined(_M_IX86_FP) && _M_IX86_FP >= 1))
#include <xmmintrin.h>
#define ES_DSP_HAVE_SSE_CSR 1
#endif

namespace es { namespace dsp {

constexpr double kPi = 3.14159265358979323846;

// 輸入樣本絕對值上限（約 +60 dBFS）。超過的有限值會被夾住，避免狀態溢位。
constexpr float kInputClamp = 1000.0f;

inline double dbToGain(double db) noexcept { return std::pow(10.0, db / 20.0); }
inline double gainToDb(double g) noexcept { return 20.0 * std::log10(std::max(g, 1e-30)); }
inline float dbToGainF(float db) noexcept { return std::pow(10.0f, db * 0.05f); }
inline float gainToDbF(float g) noexcept { return 20.0f * std::log10(std::max(g, 1e-30f)); }

// 一階平滑的係數：以「時間常數」定義，即輸出走完 63.2%（1 - 1/e）變化量所需的時間。
inline double onePoleCoef(double timeMs, double sampleRate) noexcept {
    if (!(timeMs > 0.0) || !(sampleRate > 0.0)) return 0.0;
    return std::exp(-1000.0 / (timeMs * sampleRate));
}

template <class T> inline T clampv(T v, T lo, T hi) noexcept { return v < lo ? lo : (v > hi ? hi : v); }

// 把 NaN／Inf 與絕對值小於 1e-30 的值（含 denormal）換成 0，過大的有限值夾到 ±kInputClamp。
inline float sanitizeSample(float x) noexcept {
    if (!std::isfinite(x)) return 0.0f;
    if (x > -1e-30f && x < 1e-30f) return 0.0f;  // denormal 與極小值歸零
    return clampv(x, -kInputClamp, kInputClamp);
}

inline void sanitizeBuffer(float* data, int n) noexcept {
    for (int i = 0; i < n; ++i) data[i] = sanitizeSample(data[i]);
}

// 把極小值歸零（給回授路徑用；就算平台不支援 FTZ 也不會落入 denormal）。
inline double flushTiny(double x) noexcept { return (x > -1e-25 && x < 1e-25) ? 0.0 : x; }
inline float flushTinyF(float x) noexcept { return (x > -1e-25f && x < 1e-25f) ? 0.0f : x; }

// 在 process 期間開啟 FTZ／DAZ，離開時還原。
// 只在 x86／x64 用標準的 SSE 內建函式（MSVC、GCC、Clang 都支援的 <xmmintrin.h>）；
// 其他平台（例如 ARM）不做任何事——所有回授路徑都另外以 flushTiny 明確歸零，所以結果不依賴 FTZ。
// 以 -DES_DSP_DISABLE_FTZ 建置可以在 x86 上模擬「沒有 FTZ」的平台，測試會照樣跑。
class ScopedNoDenormals {
public:
    ScopedNoDenormals() noexcept {
#if defined(ES_DSP_HAVE_SSE_CSR)
        saved_ = _mm_getcsr();
        _mm_setcsr(saved_ | 0x8040u);  // FTZ (bit 15) | DAZ (bit 6)
#endif
    }
    ~ScopedNoDenormals() {
#if defined(ES_DSP_HAVE_SSE_CSR)
        _mm_setcsr(saved_);
#endif
    }
    ScopedNoDenormals(const ScopedNoDenormals&) = delete;
    ScopedNoDenormals& operator=(const ScopedNoDenormals&) = delete;

private:
    unsigned saved_ = 0;
};

// 控制執行緒 → 音訊執行緒的參數交接：三重緩衝。
// 寫入端（任何控制執行緒，彼此以 mutex 序列化，音訊執行緒永遠不碰這個 mutex）
// 寫入後以一次 atomic exchange 發布；讀取端（單一音訊執行緒）以一次 exchange 取得最新值。
// 讀取端不等待、不配置；若有多筆寫入在一個區塊內發生，只會拿到最新的一筆。
template <class T>
class ParamMailbox {
    static_assert(std::is_trivially_copyable<T>::value, "參數結構必須可逐位元組複製");

public:
    void write(const T& value) noexcept {
        std::lock_guard<std::mutex> lock(writerMutex_);
        slots_[back_] = value;
        const std::uint8_t prev = middle_.exchange(static_cast<std::uint8_t>(back_ | kDirty), std::memory_order_acq_rel);
        back_ = prev & kIndexMask;
    }

    // 音訊執行緒呼叫。有新值時回傳 true 並寫入 out。
    bool read(T& out) noexcept {
        if ((middle_.load(std::memory_order_acquire) & kDirty) == 0) return false;
        const std::uint8_t prev = middle_.exchange(static_cast<std::uint8_t>(front_), std::memory_order_acq_rel);
        front_ = prev & kIndexMask;
        out = slots_[front_];
        return true;
    }

private:
    static constexpr std::uint8_t kDirty = 0x4;
    static constexpr std::uint8_t kIndexMask = 0x3;
    T slots_[3]{};
    std::atomic<std::uint8_t> middle_{1};
    std::uint8_t back_ = 0;   // 寫入端擁有
    std::uint8_t front_ = 2;  // 讀取端擁有
    std::mutex writerMutex_;
};

// 給音量表讀的原子浮點數（relaxed 即可）。
struct AtomicFloat {
    std::atomic<float> v{0.0f};
    void store(float x) noexcept { v.store(x, std::memory_order_relaxed); }
    float load() const noexcept { return v.load(std::memory_order_relaxed); }
};

}}  // namespace es::dsp
