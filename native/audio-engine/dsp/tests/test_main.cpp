// SPDX-License-Identifier: MPL-2.0
#include "test_util.h"

#include <chrono>
#include <cstring>

namespace es { namespace dsp { namespace test {
std::vector<TestCase>& registry() {
    static std::vector<TestCase> r;
    return r;
}
int& failures() {
    static int f = 0;
    return f;
}
static std::string g_current;
const std::string& currentTest() { return g_current; }
void setCurrentTest(const std::string& name) { g_current = name; }
}}}  // namespace es::dsp::test

int main(int argc, char** argv) {
    using namespace es::dsp::test;
    const char* filter = argc > 1 ? argv[1] : nullptr;
    int run = 0;
    for (auto& t : registry()) {
        if (filter && !std::strstr(t.name, filter)) continue;
        setCurrentTest(t.name);
        const int before = failures();
        const auto t0 = std::chrono::steady_clock::now();
        std::printf("[測試] %s\n", t.name);
        std::fflush(stdout);
        t.fn();
        const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
        std::printf("  %s（%.0f ms）\n", failures() == before ? "通過" : "失敗", ms);
        std::fflush(stdout);
        ++run;
    }
    std::printf("\n共 %d 項測試，%d 個檢查失敗\n", run, failures());
    return failures() == 0 ? 0 : 1;
}
