// SPDX-License-Identifier: MPL-2.0
// 協定解析的模糊測試：隨機位元組、對合法指令做突變、結構性極端輸入。
// 要求：不當掉（搭配 ASan／UBSan 建置）、每一行非空輸入恰好得到一個回應、
// 每一行輸出都是合法 JSON 且帶 "v":1。ES_FUZZ_ITERS 可調整次數（預設 300000）。
#include <cstdlib>
#include <random>
#include <string>
#include <vector>

#include "device_sim.h"
#include "json.h"
#include "protocol.h"
#include "rig.h"
#include "test_util.h"

using namespace es::engine;
using namespace es_test;

namespace {
const char* kCorpus[] = {
    R"({"v":1,"id":1,"cmd":"hello","protocol":1,"heartbeatTimeoutMs":0})",
    R"({"v":1,"id":2,"cmd":"list_devices"})",
    R"({"v":1,"id":3,"cmd":"select_devices","input":"sim:capture","output":"sim:playback","inputChannel":0})",
    R"({"v":1,"id":4,"cmd":"start"})",
    R"({"v":1,"id":5,"cmd":"confirm_unmute","generation":1})",
    R"({"v":1,"id":6,"cmd":"mute","muted":true})",
    R"({"v":1,"id":7,"cmd":"set_param","slot":"input_gain","param":"gain_db","value":-3.5})",
    R"({"v":1,"id":8,"cmd":"set_bypass","target":"chain","bypass":false})",
    R"({"v":1,"id":9,"cmd":"status"})",
    R"({"v":1,"id":10,"cmd":"meters"})",
    R"({"v":1,"id":11,"cmd":"health"})",
    R"({"v":1,"id":12,"cmd":"subscribe","metersHz":15,"healthHz":2})",
    R"({"v":1,"id":13,"cmd":"stop"})",
    R"({"v":1,"id":14,"cmd":"ping"})",
    R"({"v":1,"id":15,"cmd":"get_chain"})",
    R"({"v":1,"id":"s","cmd":"sim_fault","kind":"stall_output","seconds":0.1})",
};
}  // namespace

TEST(protocol_fuzz_never_crashes_and_always_answers) {
  long iters = 300000;
  if (const char* e = std::getenv("ES_FUZZ_ITERS")) iters = std::max(1L, std::atol(e));
  SimBackend sim(toneConfig());
  EngineSession session(sim, [&] { return sim.now(); });
  session.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &sim);
  std::vector<std::string> out;
  Protocol proto(session, [&](const std::string& l) { out.push_back(l); }, &sim);
  std::mt19937_64 rng(99);
  long responses = 0, events = 0, badOutput = 0, missing = 0, extra = 0;
  auto mutate = [&](std::string s) {
    const int n = 1 + static_cast<int>(rng() % 6);
    for (int k = 0; k < n && !s.empty(); ++k) {
      const std::size_t pos = rng() % s.size();
      switch (rng() % 7) {
        case 0: s[pos] = static_cast<char>(rng() & 0xFF); break;
        case 1: s.erase(pos, 1 + rng() % 8); break;
        case 2: {
          static const char alpha[] = "{}[]\",:\\0123456789-eE.tfn u";
          s.insert(pos, 1, alpha[rng() % (sizeof alpha - 1)]);
          break;
        }
        case 3: s.insert(pos, s.substr(0, rng() % s.size())); break;
        case 4: s.resize(pos); break;
        case 5: s.insert(pos, "\\u" + std::to_string(rng() % 10000)); break;
        default: s.insert(pos, std::string(1 + rng() % 40, '[')); break;
      }
    }
    return s;
  };
  for (long i = 0; i < iters; ++i) {
    std::string line;
    const int mode = static_cast<int>(rng() % 10);
    if (mode < 2) {
      line.resize(rng() % 200);
      for (auto& c : line) c = static_cast<char>(rng() & 0xFF);
    } else if (mode < 8) {
      line = mutate(kCorpus[rng() % (sizeof kCorpus / sizeof kCorpus[0])]);
    } else if (mode == 8) {
      line = kCorpus[rng() % (sizeof kCorpus / sizeof kCorpus[0])];
    } else {
      const char* frags[] = {"1e308", "-0", "1e-400", "123456789012345678901234567890", "\"\\ud83d\\ude00\"",
                             "\"\\udfff\"", "null", "[[[[[[[[[[[[[[[[[[[[1]]]]]]]]]]]]]]]]]]]]", "{\"v\":1}"};
      line = std::string(R"({"v":1,"id":)") + frags[rng() % 9] + R"(,"cmd":"set_param","slot":"input_gain","param":"gain_db","value":)" +
             frags[rng() % 9] + "}";
    }
    // 換行字元會被讀取端切成多行；這裡模擬讀取端，只送不含換行的一行
    for (auto& c : line)
      if (c == '\n') c = ' ';
    out.clear();
    proto.handleLine(line);
    std::string trimmed = line;
    while (!trimmed.empty() && (trimmed.back() == '\r')) trimmed.pop_back();
    int resp = 0;
    for (const auto& l : out) {
      Json j;
      std::string err;
      if (!parseJson(l, j, err) || !j.isObject() || !j.get("v") || j.get("v")->asNumber() != 1) {
        ++badOutput;
        continue;
      }
      const Json* t = j.get("type");
      if (t && t->isString() && t->asString() == "response") ++resp;
      else ++events;
    }
    responses += resp;
    if (!trimmed.empty() && resp == 0) ++missing;
    if (resp > 1) ++extra;
    if (i % 2000 == 0) {
      out.clear();
      sim.runFor(0.05, [&](double) { proto.tick(); });
    }
  }
  std::printf("  fuzz: %ld lines, %ld responses, %ld events, bad output %ld, missing %ld, extra %ld, final state %s\n",
              iters, responses, events, badOutput, missing, extra, runStateName(session.state()));
  CHECK(badOutput == 0);
  CHECK(missing == 0);
  CHECK(extra == 0);
}

TEST(json_parser_random_bytes_and_nesting) {
  std::mt19937_64 rng(7);
  Json j;
  std::string err;
  long accepted = 0;
  for (int i = 0; i < 200000; ++i) {
    std::string s(rng() % 64, ' ');
    static const char alpha[] = "{}[]\",:\\0123456789-+eE.truefalsn \x01\xff";
    for (auto& c : s) c = alpha[rng() % (sizeof alpha - 1)];
    if (parseJson(s, j, err)) {
      ++accepted;
      Json k;
      CHECK(parseJson(j.dump(), k, err));  // 接受的輸入必須能來回
    }
  }
  std::printf("  random grammar strings accepted: %ld / 200000\n", accepted);
  std::string deep;
  for (int d = 0; d < 100000; ++d) deep += '[';
  CHECK(!parseJson(deep, j, err));  // 深度上限，不會遞迴爆堆疊
  std::string big = "[" + std::string(70000, '1') + "]";
  CHECK(!parseJson(big, j, err));   // 大小上限
}

int main() { return es_test::runAll("engine-protocol-fuzz"); }
