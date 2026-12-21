// SPDX-License-Identifier: MPL-2.0
// 即時（音訊回呼）執行緒的共用工具：denormal 防護、數值消毒、無鎖 atomic 檢查、
// 以及給測試用的「目前在即時區段內」標記。
#pragma once

#include <atomic>
#include <cmath>
#include <cstdint>

#if defined(__SSE__) || defined(_M_X64) || defined(__x86_64__)
#include <xmmintrin.h>
#define ES_HAVE_SSE_CSR 1
#endif

namespace es { namespace engine {

static_assert(std::atomic<float>::is_always_lock_free, "atomic<float> must be lock-free");
static_assert(std::atomic<double>::is_always_lock_free, "atomic<double> must be lock-free");
static_assert(std::atomic<std::uint64_t>::is_always_lock_free, "atomic<uint64_t> must be lock-free");
static_assert(std::atomic<std::uint32_t>::is_always_lock_free, "atomic<uint32_t> must be lock-free");
static_assert(std::atomic<bool>::is_always_lock_free, "atomic<bool> must be lock-free");

// 進入即時區段時把 FTZ／DAZ 打開，離開時還原。miniaudio 本身也會做，
// 但模擬後端與測試不經過 miniaudio，所以引擎自己再保證一次。
class DenormalGuard {
 public:
  DenormalGuard() noexcept {
#ifdef ES_HAVE_SSE_CSR
    saved_ = _mm_getcsr();
    _mm_setcsr(saved_ | 0x8040u);  // FTZ (bit 15) | DAZ (bit 6)
#endif
  }
  ~DenormalGuard() noexcept {
#ifdef ES_HAVE_SSE_CSR
    _mm_setcsr(saved_);
#endif
  }
  DenormalGuard(const DenormalGuard&) = delete;
  DenormalGuard& operator=(const DenormalGuard&) = delete;

 private:
#ifdef ES_HAVE_SSE_CSR
  unsigned int saved_ = 0;
#endif
};

// 非有限值一律變 0；同時把極小值沖成 0（即使沒有 FTZ 的平台也不會留下 denormal）。
inline float sanitize(float x) noexcept {
  if (!std::isfinite(x)) return 0.0f;
  if (std::fabs(x) < 1.0e-30f) return 0.0f;
  return x;
}

// 測試鉤子：音訊回呼進入時把 thread_local 標記設起來，測試程式攔截
// operator new / malloc / pthread_mutex_lock 等，若在標記內被呼叫就記一次違規。
// 正式建置也保留這個標記（成本是一個 thread_local 寫入），但沒有任何攔截。
struct RtScopeFlag {
  static bool& active() noexcept {
    static thread_local bool flag = false;
    return flag;
  }
};
class RtScope {
 public:
  RtScope() noexcept : prev_(RtScopeFlag::active()) { RtScopeFlag::active() = true; }
  ~RtScope() noexcept { RtScopeFlag::active() = prev_; }
  RtScope(const RtScope&) = delete;
  RtScope& operator=(const RtScope&) = delete;

 private:
  bool prev_;
};

inline float dbToGain(float db) noexcept { return std::pow(10.0f, db / 20.0f); }
inline float gainToDb(float g) noexcept { return g > 1.0e-6f ? 20.0f * std::log10(g) : -120.0f; }

// 單一寫入者的 atomic 最大值（CAS 迴圈是 lock-free，不會阻塞）。
inline void atomicMax(std::atomic<float>& a, float v) noexcept {
  float cur = a.load(std::memory_order_relaxed);
  while (v > cur && !a.compare_exchange_weak(cur, v, std::memory_order_relaxed)) {
  }
}

}}  // namespace es::engine
