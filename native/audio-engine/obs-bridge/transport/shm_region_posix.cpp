// SPDX-License-Identifier: MPL-2.0
// POSIX（Linux）版：shm_open ＋ flock。區塊在寫入者結束後保留（不 unlink），
// 讓讀取者手上的映射一直有效；下一個寫入者重用同一塊並重新初始化。
#ifndef _WIN32
#include "shm_region.h"

#include <cerrno>
#include <cstring>
#include <ctime>
#include <fcntl.h>
#include <random>
#include <sys/file.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

#include "bridge_layout.h"

namespace es { namespace bridge {

std::string shmObjectName(const std::string& channel) {
  // macOS 的名稱上限是 31 字元：「/esvb1-」7 字元＋頻道最多 16 字元
  return "/esvb" + std::to_string(kVersionMajor) + "-" + channel;
}

ShmRegion::~ShmRegion() { close(); }

static bool mapFd(int fd, std::size_t bytes, void*& out, std::string& error) {
  void* p = mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  if (p == MAP_FAILED) {
    error = std::string("mmap failed: ") + std::strerror(errno);
    return false;
  }
  out = p;
  return true;
}

bool ShmRegion::openWriter(const std::string& channel, std::size_t bytes, bool& createdNew, std::string& error) {
  close();
  createdNew = false;
  if (!validChannelName(channel.c_str())) {
    error = "invalid channel name";
    return false;
  }
  const std::string name = shmObjectName(channel);
  int fd = shm_open(name.c_str(), O_RDWR | O_CREAT | O_EXCL, 0600);
  if (fd >= 0) {
    createdNew = true;
  } else if (errno == EEXIST) {
    fd = shm_open(name.c_str(), O_RDWR, 0600);
  }
  if (fd < 0) {
    error = std::string("shm_open failed: ") + std::strerror(errno);
    return false;
  }
  if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
    error = errno == EWOULDBLOCK ? "writer_busy" : std::string("flock failed: ") + std::strerror(errno);
    ::close(fd);
    return false;
  }
  struct stat st {};
  if (fstat(fd, &st) != 0) {
    error = std::string("fstat failed: ") + std::strerror(errno);
    ::close(fd);
    return false;
  }
  if (static_cast<std::size_t>(st.st_size) != bytes) {
    // 新建（大小 0）或舊的、大小不同的區塊。大小不同時讀取者不會接受（版本號檢查）。
    if (ftruncate(fd, static_cast<off_t>(bytes)) != 0) {
      error = std::string("ftruncate failed: ") + std::strerror(errno);
      ::close(fd);
      return false;
    }
    createdNew = true;
  }
  if (!mapFd(fd, bytes, data_, error)) {
    ::close(fd);
    return false;
  }
  fd_ = fd;
  locked_ = true;
  size_ = bytes;
  return true;
}

bool ShmRegion::openReader(const std::string& channel, std::size_t bytes, std::string& error) {
  close();
  if (!validChannelName(channel.c_str())) {
    error = "invalid channel name";
    return false;
  }
  int fd = shm_open(shmObjectName(channel).c_str(), O_RDWR, 0600);
  if (fd < 0) {
    error = errno == ENOENT ? "not_found" : std::string("shm_open failed: ") + std::strerror(errno);
    return false;
  }
  struct stat st {};
  if (fstat(fd, &st) != 0 || static_cast<std::size_t>(st.st_size) < bytes) {
    error = "size_mismatch";
    ::close(fd);
    return false;
  }
  if (!mapFd(fd, bytes, data_, error)) {
    ::close(fd);
    return false;
  }
  fd_ = fd;
  size_ = bytes;
  return true;
}

void ShmRegion::close() {
  if (data_) munmap(data_, size_);
  data_ = nullptr;
  size_ = 0;
  if (fd_ >= 0) {
    if (locked_) flock(fd_, LOCK_UN);
    ::close(fd_);
  }
  fd_ = -1;
  locked_ = false;
}

bool ShmRegion::writerLockHeld(const std::string& channel) {
  int fd = shm_open(shmObjectName(channel).c_str(), O_RDWR, 0600);
  if (fd < 0) return false;
  const bool held = flock(fd, LOCK_EX | LOCK_NB) != 0;
  if (!held) flock(fd, LOCK_UN);
  ::close(fd);
  return held;
}

std::uint64_t monotonicNs() {
  timespec ts{};
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return static_cast<std::uint64_t>(ts.tv_sec) * 1000000000ull + static_cast<std::uint64_t>(ts.tv_nsec);
}

std::uint64_t currentPid() { return static_cast<std::uint64_t>(getpid()); }

std::uint64_t randomNonZero64() {
  std::random_device rd;
  std::uint64_t v = 0;
  while (v == 0) v = (static_cast<std::uint64_t>(rd()) << 32) ^ rd() ^ monotonicNs();
  return v;
}

}}  // namespace es::bridge
#endif
