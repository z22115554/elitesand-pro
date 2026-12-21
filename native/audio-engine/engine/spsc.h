// SPDX-License-Identifier: MPL-2.0
// 單一生產者／單一消費者的無鎖環形緩衝。容量在 init()（非即時）配置，
// push／pop 只做 atomic 載入與儲存，不配置、不上鎖。
#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <type_traits>
#include <vector>

namespace es { namespace engine {

template <typename T>
class SpscRing {
  static_assert(std::is_trivially_copyable<T>::value, "SpscRing holds trivially copyable items");

 public:
  // 非即時：配置至少 minCapacity 個元素（向上取 2 的次方）。
  void init(std::size_t minCapacity) {
    std::size_t cap = 1;
    while (cap < minCapacity) cap <<= 1;
    buf_.assign(cap, T{});
    mask_ = cap - 1;
    head_.store(0, std::memory_order_relaxed);
    tail_.store(0, std::memory_order_relaxed);
  }
  std::size_t capacity() const noexcept { return buf_.size(); }

  // 生產者端
  std::size_t freeSpace() const noexcept {
    const auto h = head_.load(std::memory_order_relaxed);
    const auto t = tail_.load(std::memory_order_acquire);
    return buf_.size() - static_cast<std::size_t>(h - t);
  }
  std::size_t push(const T* src, std::size_t n) noexcept {
    const auto h = head_.load(std::memory_order_relaxed);
    const auto t = tail_.load(std::memory_order_acquire);
    const std::size_t space = buf_.size() - static_cast<std::size_t>(h - t);
    if (n > space) n = space;
    for (std::size_t i = 0; i < n; ++i) buf_[static_cast<std::size_t>(h + i) & mask_] = src[i];
    head_.store(h + n, std::memory_order_release);
    return n;
  }
  bool pushOne(const T& v) noexcept { return push(&v, 1) == 1; }

  // 消費者端
  std::size_t available() const noexcept {
    const auto t = tail_.load(std::memory_order_relaxed);
    const auto h = head_.load(std::memory_order_acquire);
    return static_cast<std::size_t>(h - t);
  }
  std::size_t pop(T* dst, std::size_t n) noexcept {
    const auto t = tail_.load(std::memory_order_relaxed);
    const auto h = head_.load(std::memory_order_acquire);
    const std::size_t avail = static_cast<std::size_t>(h - t);
    if (n > avail) n = avail;
    for (std::size_t i = 0; i < n; ++i) dst[i] = buf_[static_cast<std::size_t>(t + i) & mask_];
    tail_.store(t + n, std::memory_order_release);
    return n;
  }
  bool popOne(T& v) noexcept { return pop(&v, 1) == 1; }
  std::size_t skip(std::size_t n) noexcept {
    const auto t = tail_.load(std::memory_order_relaxed);
    const auto h = head_.load(std::memory_order_acquire);
    const std::size_t avail = static_cast<std::size_t>(h - t);
    if (n > avail) n = avail;
    tail_.store(t + n, std::memory_order_release);
    return n;
  }
  std::size_t clear() noexcept { return skip(available()); }

 private:
  std::vector<T> buf_;
  std::size_t mask_ = 0;
  // 生產者與消費者的索引放在不同快取行，避免互相干擾。
  alignas(64) std::atomic<std::uint64_t> head_{0};
  alignas(64) std::atomic<std::uint64_t> tail_{0};
};

}}  // namespace es::engine
