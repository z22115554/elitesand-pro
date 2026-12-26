// SPDX-License-Identifier: MPL-2.0
// 極小的測試框架：TEST() 註冊、CHECK() 累計失敗、main 依序執行並回報。
#pragma once

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include <vector>

namespace es_test {

struct Case {
  const char* name;
  std::function<void()> fn;
};
inline std::vector<Case>& registry() {
  static std::vector<Case> r;
  return r;
}
inline int& failures() {
  static int f = 0;
  return f;
}
inline int& checks() {
  static int c = 0;
  return c;
}
struct Registrar {
  Registrar(const char* n, std::function<void()> f) { registry().push_back({n, std::move(f)}); }
};

inline int runAll(const char* suite) {
  int failedCases = 0;
  const char* only = std::getenv("ES_TEST_ONLY");  // 開發時只跑名稱包含這段文字的案例
  for (auto& c : registry()) {
    if (only && std::string(c.name).find(only) == std::string::npos) continue;
    const int before = failures();
    std::printf("[ RUN  ] %s\n", c.name);
    std::fflush(stdout);
    c.fn();
    const bool ok = failures() == before;
    if (!ok) ++failedCases;
    std::printf("[ %s ] %s\n", ok ? " OK " : "FAIL", c.name);
    std::fflush(stdout);
  }
  std::printf("%s: %zu cases, %d checks, %d failed checks, %d failed cases\n", suite, registry().size(), checks(),
              failures(), failedCases);
  return failedCases == 0 ? 0 : 1;
}

}  // namespace es_test

#define ES_CONCAT2(a, b) a##b
#define ES_CONCAT(a, b) ES_CONCAT2(a, b)
#define TEST(name)                                                                        \
  static void name();                                                                     \
  static ::es_test::Registrar ES_CONCAT(reg_, name)(#name, &name);                        \
  static void name()

#define CHECK(cond)                                                                       \
  do {                                                                                    \
    ++::es_test::checks();                                                                \
    if (!(cond)) {                                                                        \
      ++::es_test::failures();                                                            \
      std::printf("  CHECK FAILED %s:%d: %s\n", __FILE__, __LINE__, #cond);               \
    }                                                                                     \
  } while (0)

#define CHECK_MSG(cond, ...)                                                              \
  do {                                                                                    \
    ++::es_test::checks();                                                                \
    if (!(cond)) {                                                                        \
      ++::es_test::failures();                                                            \
      std::printf("  CHECK FAILED %s:%d: %s -- ", __FILE__, __LINE__, #cond);             \
      std::printf(__VA_ARGS__);                                                           \
      std::printf("\n");                                                                  \
    }                                                                                     \
  } while (0)

#define CHECK_NEAR(a, b, tol) CHECK_MSG(std::fabs((a) - (b)) <= (tol), "%g vs %g (tol %g)", (double)(a), (double)(b), (double)(tol))
