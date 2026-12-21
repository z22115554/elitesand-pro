// SPDX-License-Identifier: MPL-2.0
#include "lab_settings.h"

#include <cstdio>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#else
#include <unistd.h>
#include <climits>
#endif

namespace es { namespace engine {

namespace {
#ifdef _WIN32
std::wstring widen(const std::string& s) {
  const int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, nullptr, 0);
  std::wstring w(static_cast<std::size_t>(n > 0 ? n - 1 : 0), L'\0');
  if (n > 1) MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, &w[0], n);
  return w;
}
#endif
FILE* openFile(const std::string& path, const char* mode) {
#ifdef _WIN32
  return _wfopen(widen(path).c_str(), widen(mode).c_str());
#else
  return std::fopen(path.c_str(), mode);
#endif
}
}  // namespace

bool readTextFile(const std::string& path, std::string& out, std::string& error, std::size_t maxBytes) {
  FILE* f = openFile(path, "rb");
  if (!f) {
    error = "cannot open " + path;
    return false;
  }
  out.clear();
  std::vector<char> buf(65536);
  std::size_t n;
  while ((n = std::fread(buf.data(), 1, buf.size(), f)) > 0) {
    out.append(buf.data(), n);
    if (out.size() > maxBytes) {
      std::fclose(f);
      error = "file too large";
      return false;
    }
  }
  std::fclose(f);
  if (out.size() >= 3 && static_cast<unsigned char>(out[0]) == 0xEF && static_cast<unsigned char>(out[1]) == 0xBB &&
      static_cast<unsigned char>(out[2]) == 0xBF)
    out.erase(0, 3);
  return true;
}

bool writeFileAtomic(const std::string& path, const std::string& data, std::string& error) {
  const std::string tmp = path + ".tmp";
  FILE* f = openFile(tmp, "wb");
  if (!f) {
    error = "cannot write " + tmp;
    return false;
  }
  const bool ok = std::fwrite(data.data(), 1, data.size(), f) == data.size() && std::fflush(f) == 0;
#ifndef _WIN32
  if (ok) fsync(fileno(f));
#endif
  std::fclose(f);
  if (!ok) {
    error = "write failed";
    std::remove(tmp.c_str());
    return false;
  }
#ifdef _WIN32
  if (!MoveFileExW(widen(tmp).c_str(), widen(path).c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
    error = "rename failed";
    return false;
  }
#else
  if (std::rename(tmp.c_str(), path.c_str()) != 0) {
    error = "rename failed";
    return false;
  }
#endif
  return true;
}

bool loadLabSettings(const std::string& path, Json& out, std::string& error) {
  std::string text;
  if (!readTextFile(path, text, error, 1u << 20)) return false;
  JsonLimits lim;
  lim.maxBytes = 1u << 20;
  lim.maxItems = 20000;
  if (!parseJson(text, out, error, lim)) return false;
  if (!out.isObject()) {
    error = "settings must be a JSON object";
    return false;
  }
  const Json* v = out.get("version");
  if (!v || !v->isNumber() || v->asNumber() != kLabSettingsVersion) {
    error = "unsupported settings version";
    return false;
  }
  return true;
}

bool saveLabSettings(const std::string& path, const Json& settings, std::string& error) {
  return writeFileAtomic(path, settings.dump() + "\n", error);
}

std::string executableDir() {
#ifdef _WIN32
  wchar_t w[MAX_PATH];
  const DWORD n = GetModuleFileNameW(nullptr, w, MAX_PATH);
  if (n == 0 || n >= MAX_PATH) return {};
  std::wstring ws(w, n);
  const auto slash = ws.find_last_of(L"\\/");
  if (slash == std::wstring::npos) return {};
  ws.resize(slash + 1);
  const int len = WideCharToMultiByte(CP_UTF8, 0, ws.c_str(), -1, nullptr, 0, nullptr, nullptr);
  std::string s(static_cast<std::size_t>(len > 0 ? len - 1 : 0), '\0');
  if (len > 1) WideCharToMultiByte(CP_UTF8, 0, ws.c_str(), -1, &s[0], len, nullptr, nullptr);
  return s;
#else
  char buf[PATH_MAX];
  const ssize_t n = readlink("/proc/self/exe", buf, sizeof buf - 1);
  if (n <= 0) return {};
  std::string s(buf, static_cast<std::size_t>(n));
  const auto slash = s.find_last_of('/');
  if (slash == std::string::npos) return {};
  return s.substr(0, slash + 1);
#endif
}

}}  // namespace es::engine
