// SPDX-License-Identifier: MPL-2.0
// Windows 版：具名檔案對應（分頁檔支援）＋寫入鎖檔。
// 名稱在 "Local\" 命名空間：只有同一個登入工作階段的程序看得到（OBS 與聲嶼都在使用者工作階段）。
// 對應物件在最後一個控制代碼關閉時消失；讀取者還開著時，新的寫入者會開到同一塊並重新初始化。
//
// 寫入鎖（同一頻道只能有一個寫入者）：在使用者的暫存資料夾開一個「共享模式 0」的鎖檔
// （%TEMP%\ElitesandVocalBridge-v1-s<工作階段>-<頻道>.lock，FILE_FLAG_DELETE_ON_CLOSE）。
//  - 不屬於任何執行緒：在哪條執行緒關閉控制代碼都會立刻放開（具名 mutex 屬於取得它的執行緒，
//    在別的執行緒關閉控制代碼不會放開，要等那條執行緒結束，所以不用 mutex）。
//  - 程序結束（含當掉、被工作管理員結束）時系統關閉控制代碼 → 鎖放開、檔案刪除。
//  - 共享模式 0：同一程序內第二次開啟也會失敗（ERROR_SHARING_VIOLATION）→ writer_busy，與 POSIX 版一致。
// 未經實機驗證（這個環境只能交叉編譯，並以 Wine 跑單元測試）。
#ifdef _WIN32
#include "shm_region.h"

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

#include <chrono>
#include <random>
#include <thread>

#include "bridge_layout.h"

namespace es { namespace bridge {

std::string shmObjectName(const std::string& channel) {
  return "Local\\ElitesandVocalBridge-v" + std::to_string(kVersionMajor) + "-" + channel;
}

static std::wstring widen(const std::string& s) { return std::wstring(s.begin(), s.end()); }  // 名稱只有 ASCII

static std::string lastErrorText(const char* what) { return std::string(what) + " failed, error " + std::to_string(GetLastError()); }

// 寫入鎖檔的位置：使用者暫存資料夾＋工作階段編號（與 "Local\" 命名空間的範圍一致）
static std::wstring writerLockPath(const std::string& channel) {
  wchar_t tmp[MAX_PATH + 2] = {};
  DWORD n = GetTempPathW(MAX_PATH + 1, tmp);
  if (n == 0 || n > MAX_PATH) n = 0;
  DWORD sid = 0;
  if (!ProcessIdToSessionId(GetCurrentProcessId(), &sid)) sid = 0;
  return std::wstring(tmp, n) + L"ElitesandVocalBridge-v" + std::to_wstring(kVersionMajor) + L"-s" +
         std::to_wstring(sid) + L"-" + widen(channel) + L".lock";
}

ShmRegion::~ShmRegion() { close(); }

bool ShmRegion::openWriter(const std::string& channel, std::size_t bytes, bool& createdNew, std::string& error) {
  close();
  createdNew = false;
  if (!validChannelName(channel.c_str())) {
    error = "invalid channel name";
    return false;
  }
  const std::wstring lockPath = writerLockPath(channel);
  HANDLE lock = INVALID_HANDLE_VALUE;
  DWORD lockErr = 0;
  // 防毒軟體或索引服務剛好開著這個檔、或前一個寫入者的檔案正在刪除時會短暫失敗：重試約 100 ms
  for (int attempt = 0; attempt < 6; ++attempt) {
    lock = CreateFileW(lockPath.c_str(), GENERIC_READ | GENERIC_WRITE | DELETE, 0 /* 共享模式 0＝獨占 */, nullptr,
                       OPEN_ALWAYS, FILE_ATTRIBUTE_TEMPORARY | FILE_ATTRIBUTE_HIDDEN | FILE_FLAG_DELETE_ON_CLOSE,
                       nullptr);
    if (lock != INVALID_HANDLE_VALUE) break;
    lockErr = GetLastError();
    if (lockErr != ERROR_SHARING_VIOLATION && lockErr != ERROR_ACCESS_DENIED) break;
    std::this_thread::sleep_for(std::chrono::milliseconds(20));
  }
  if (lock == INVALID_HANDLE_VALUE) {
    error = lockErr == ERROR_SHARING_VIOLATION ? "writer_busy"
                                               : "writer lock file failed, error " + std::to_string(lockErr);
    return false;
  }
  const ULARGE_INTEGER sz{{static_cast<DWORD>(bytes & 0xffffffffu), static_cast<DWORD>((static_cast<unsigned long long>(bytes) >> 32))}};
  HANDLE map = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, sz.HighPart, sz.LowPart,
                                  widen(shmObjectName(channel)).c_str());
  if (!map) {
    error = lastErrorText("CreateFileMappingW");
    CloseHandle(lock);
    return false;
  }
  createdNew = GetLastError() != ERROR_ALREADY_EXISTS;
  void* p = MapViewOfFile(map, FILE_MAP_ALL_ACCESS, 0, 0, bytes);
  if (!p) {
    error = lastErrorText("MapViewOfFile");
    CloseHandle(map);
    CloseHandle(lock);
    return false;
  }
  data_ = p;
  size_ = bytes;
  mapping_ = map;
  writerLock_ = lock;
  return true;
}

bool ShmRegion::openReader(const std::string& channel, std::size_t bytes, std::string& error) {
  close();
  if (!validChannelName(channel.c_str())) {
    error = "invalid channel name";
    return false;
  }
  HANDLE map = OpenFileMappingW(FILE_MAP_ALL_ACCESS, FALSE, widen(shmObjectName(channel)).c_str());
  if (!map) {
    error = GetLastError() == ERROR_FILE_NOT_FOUND ? "not_found" : lastErrorText("OpenFileMappingW");
    return false;
  }
  void* p = MapViewOfFile(map, FILE_MAP_ALL_ACCESS, 0, 0, bytes);
  if (!p) {
    error = lastErrorText("MapViewOfFile");
    CloseHandle(map);
    return false;
  }
  data_ = p;
  size_ = bytes;
  mapping_ = map;
  return true;
}

void ShmRegion::close() {
  if (data_) UnmapViewOfFile(data_);
  data_ = nullptr;
  size_ = 0;
  if (mapping_) CloseHandle(static_cast<HANDLE>(mapping_));
  mapping_ = nullptr;
  // 鎖檔不屬於執行緒：任何執行緒關閉都立刻放開（檔案隨之刪除）
  if (writerLock_) CloseHandle(static_cast<HANDLE>(writerLock_));
  writerLock_ = nullptr;
}

bool ShmRegion::writerLockHeld(const std::string& channel) {
  // 持有者以共享模式 0 開著：任何人（含同一程序）再開都會 ERROR_SHARING_VIOLATION
  HANDLE h = CreateFileW(writerLockPath(channel).c_str(), GENERIC_READ,
                         FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING,
                         FILE_ATTRIBUTE_NORMAL, nullptr);
  if (h != INVALID_HANDLE_VALUE) {  // 沒有人持有（例如斷電留下的舊檔）
    CloseHandle(h);
    return false;
  }
  return GetLastError() == ERROR_SHARING_VIOLATION;
}

std::uint64_t monotonicNs() {
  static LARGE_INTEGER freq = [] {
    LARGE_INTEGER f;
    QueryPerformanceFrequency(&f);
    return f;
  }();
  LARGE_INTEGER c;
  QueryPerformanceCounter(&c);
  // 與 OBS 的 util_mul_div64(count, 1e9, freq) 相同的算法（避免溢位）
  const std::uint64_t num = static_cast<std::uint64_t>(c.QuadPart), den = static_cast<std::uint64_t>(freq.QuadPart);
  const std::uint64_t q = num / den, r = num % den;
  return q * 1000000000ull + r * 1000000000ull / den;
}

std::uint64_t currentPid() { return static_cast<std::uint64_t>(GetCurrentProcessId()); }

std::uint64_t randomNonZero64() {
  std::random_device rd;
  std::uint64_t v = 0;
  while (v == 0) v = (static_cast<std::uint64_t>(rd()) << 32) ^ rd() ^ monotonicNs();
  return v;
}

}}  // namespace es::bridge
#endif
