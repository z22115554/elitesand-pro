// SPDX-License-Identifier: MPL-2.0
// 平台相關的部分只在這裡：具名共享記憶體與「同一頻道只能有一個寫入者」的鎖。
//  - Windows：CreateFileMappingW（"Local\" 命名空間＝同一個登入工作階段）＋共享模式 0 的鎖檔（不綁執行緒）。
//  - Linux（以及其他 POSIX）：shm_open ＋ flock（程序結束時作業系統自動放開鎖）。
//  - macOS 的差異見 ../notes/MACOS.txt（名稱長度上限 31、flock 不保證支援 shm，需改用鎖檔）。
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>

namespace es { namespace bridge {

// 這個頻道的共享記憶體名稱（不同平台寫法不同）
std::string shmObjectName(const std::string& channel);

class ShmRegion {
 public:
  ShmRegion() = default;
  ~ShmRegion();
  ShmRegion(const ShmRegion&) = delete;
  ShmRegion& operator=(const ShmRegion&) = delete;

  // 寫入者：取得寫入鎖（失敗 = 另一個引擎正在用這個頻道），建立或開啟既有的區塊並映射。
  // createdNew = 這次是新建（內容全為 0）。
  bool openWriter(const std::string& channel, std::size_t bytes, bool& createdNew, std::string& error);
  // 讀取者：只開啟既有的區塊（不存在就回傳 false，error 為 "not_found"）。不取鎖。
  bool openReader(const std::string& channel, std::size_t bytes, std::string& error);
  void close();

  void* data() const noexcept { return data_; }
  std::size_t size() const noexcept { return size_; }
  bool isOpen() const noexcept { return data_ != nullptr; }

  // 測試用：是否有任何程序持有寫入鎖（不改變狀態）
  static bool writerLockHeld(const std::string& channel);

 private:
  void* data_ = nullptr;
  std::size_t size_ = 0;
#ifdef _WIN32
  void* mapping_ = nullptr;
  void* writerLock_ = nullptr;  // 寫入鎖檔（共享模式 0）；不屬於執行緒
#else
  int fd_ = -1;
  bool locked_ = false;
#endif
};

// 與 OBS 的 os_gettime_ns() 同一個時間域的單調時鐘（Windows：QPC；Linux：CLOCK_MONOTONIC）
std::uint64_t monotonicNs();
std::uint64_t currentPid();
// 不為 0 的亂數（識別碼用）
std::uint64_t randomNonZero64();

}}  // namespace es::bridge
