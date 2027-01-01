// SPDX-License-Identifier: MPL-2.0
// 預設組：內建三組可載入且沒有警告、序列化往返、壞檔與超出範圍的處理、隨機變造不當掉、處理鏈結構比對。
#include "test_util.h"

#include <filesystem>
#include <fstream>
#include <sstream>

using namespace es::dsp;
using namespace es::dsp::tools;
using namespace es::dsp::test;

namespace {
std::string readFile(const std::string& p) {
    std::ifstream f(std::filesystem::u8path(p), std::ios::binary);
    std::stringstream ss;
    ss << f.rdbuf();
    return ss.str();
}
const char* kShipped[] = {"speech.json", "singing.json", "singing_heavy_reverb.json"};
std::string presetPath(const char* name) { return std::string(ES_DSP_PRESET_DIR) + "/" + name; }

const char* kMinimal = R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"compressor","ratio":4}]})";
}  // namespace

TEST_CASE("預設組｜內建三組載入成功、沒有警告、名稱正確") {
    const char* names[] = {"講話", "唱歌", "唱歌（重殘響）"};
    for (int i = 0; i < 3; ++i) {
        PresetLoadResult r = loadPresetFromFile(presetPath(kShipped[i]));
        CHECK(r.ok, "%s：%s", kShipped[i], r.error.c_str());
        CHECK(r.warnings.empty(), "%s 有 %zu 個警告%s%s", kShipped[i], r.warnings.size(), r.warnings.empty() ? "" : "：",
              r.warnings.empty() ? "" : r.warnings[0].c_str());
        CHECK(r.preset.name == names[i], "%s 名稱 %s", kShipped[i], r.preset.name.c_str());
        CHECK(!r.preset.chain.empty() && r.preset.chain.back().type == EffectType::Limiter, "%s 最後一個應是限幅器", kShipped[i]);
        for (const auto& s : r.preset.chain) {
            // 修訂 A1：唱歌用的噪音門預設關閉（講話預設開一個溫和的擴展器）
            if (s.type == EffectType::Gate && i > 0) CHECK(!s.gate.enabled, "%s 的噪音門應預設關閉", kShipped[i]);
            CHECK(s.type != EffectType::Denoiser, "%s 不應包含降噪（會固定增加延遲）", kShipped[i]);
        }
    }
}

TEST_CASE("預設組｜序列化後再載入，所有欄位相同") {
    for (const char* f : kShipped) {
        PresetLoadResult a = loadPresetFromFile(presetPath(f));
        const std::string text = presetToJson(a.preset);
        PresetLoadResult b = loadPresetFromString(text);
        CHECK(b.ok && b.warnings.empty(), "%s 往返失敗：%s", f, b.error.c_str());
        CHECK(presetToJson(b.preset) == text, "%s 往返後內容不同", f);
        CHECK(a.preset.chain.size() == b.preset.chain.size(), "%s", f);
        for (std::size_t i = 0; i < a.preset.chain.size() && i < b.preset.chain.size(); ++i) {
            const EffectSpec& x = a.preset.chain[i];
            const EffectSpec& y = b.preset.chain[i];
            bool same = x.type == y.type;
            switch (x.type) {
                case EffectType::Compressor: {
                    const auto &u = x.compressor, &v = y.compressor;  // 逐欄比較（結構有填充位元組，不能 memcmp）
                    same &= u.enabled == v.enabled && u.thresholdDb == v.thresholdDb && u.ratio == v.ratio && u.kneeDb == v.kneeDb &&
                            u.attackMs == v.attackMs && u.releaseMs == v.releaseMs && u.makeupDb == v.makeupDb;
                    break;
                }
                case EffectType::Reverb: same &= x.reverb.decaySec == y.reverb.decaySec && x.reverb.mix == y.reverb.mix && x.reverb.wetOnly == y.reverb.wetOnly; break;
                case EffectType::Equalizer:
                    for (int k = 0; k < kEqBands; ++k)
                        same &= x.equalizer.bands[k].enabled == y.equalizer.bands[k].enabled &&
                                (!x.equalizer.bands[k].enabled || (x.equalizer.bands[k].gainDb == y.equalizer.bands[k].gainDb &&
                                                                   x.equalizer.bands[k].type == y.equalizer.bands[k].type));
                    break;
                default: break;
            }
            CHECK(same, "%s chain[%zu] 不同", f, i);
        }
    }
}

TEST_CASE("預設組｜壞的 JSON 與錯誤結構一律拒絕並說明原因") {
    const std::string deep = std::string(1000, '[') + std::string(1000, ']');
    const std::vector<std::pair<const char*, std::string>> bad = {
        {"空字串", ""},
        {"截斷", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate")"},
        {"結尾逗號", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate"},]})"},
        {"註解", R"({/*x*/"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate"}]})"},
        {"NaN", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate","ratio":NaN}]})"},
        {"溢位數字", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate","ratio":1e400}]})"},
        {"重複鍵", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","name":"u","chain":[{"type":"gate"}]})"},
        {"太深", deep},
        {"型別錯誤", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate","ratio":"4"}]})"},
        {"布林型別錯誤", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate","enabled":1}]})"},
        {"不認得的效果", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"autotune"}]})"},
        {"不認得的欄位", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"gate","threshhold":-40}]})"},
        {"最外層多欄位", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","extra":1,"chain":[{"type":"gate"}]})"},
        {"空鏈", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[]})"},
        {"格式錯", R"({"format":"other","version":1,"name":"t","chain":[{"type":"gate"}]})"},
        {"版本錯", R"({"format":"elitesand-vocal-chain","version":2,"name":"t","chain":[{"type":"gate"}]})"},
        {"沒有名稱", R"({"format":"elitesand-vocal-chain","version":1,"chain":[{"type":"gate"}]})"},
        {"非 UTF-8", std::string(R"({"format":"elitesand-vocal-chain","version":1,"name":")") + "\xC3\x28" + R"(","chain":[{"type":"gate"}]})"},
        {"過長代理", R"({"format":"elitesand-vocal-chain","version":1,"name":"\ud800","chain":[{"type":"gate"}]})"},
        {"EQ 段太多", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"eq","bands":[{},{},{},{},{},{},{},{},{}]}]})"},
        {"EQ 斜率錯", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"eq","bands":[{"type":"highpass","slopeDbPerOct":6}]}]})"},
        {"EQ 類型錯", R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[{"type":"eq","bands":[{"type":"notch"}]}]})"},
        {"陣列當最外層", "[1,2,3]"},
        {"尾端垃圾", std::string(kMinimal) + "x"},
    };
    for (const auto& b : bad) {
        PresetLoadResult r = loadPresetFromString(b.second);
        CHECK(!r.ok && !r.error.empty(), "%s 應被拒絕", b.first);
        if (b.first == std::string("截斷")) METRIC("預設組 拒絕訊息範例（截斷）：%s", r.error.c_str());
    }
    std::string chain = R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[)";
    for (int i = 0; i < 13; ++i) chain += std::string(i ? "," : "") + R"({"type":"gate"})";
    chain += "]}";
    CHECK(!loadPresetFromString(chain).ok, "13 個效果應被拒絕");
    CHECK(!loadPresetFromString(std::string(2u << 20, ' ')).ok, "超過 1 MiB 應被拒絕");
    CHECK(!loadPresetFromFile("/nonexistent/x.json").ok, "不存在的檔案");
    // BOM 可接受
    CHECK(loadPresetFromString(std::string("\xEF\xBB\xBF") + kMinimal).ok, "UTF-8 BOM 應可接受");
}

TEST_CASE("預設組｜八段等化器、關閉段落與專業設定往返") {
    const auto first = loadPresetFromString(R"({"format":"elitesand-vocal-chain","version":1,"name":"test","chain":[
        {"type":"eq","bands":[{},{},{},{},{},{},{"type":"highpass","slopeDbPerOct":24},{"enabled":false,"type":"lowpass","frequencyHz":8000}]},
        {"type":"deesser","listen":true},{"type":"echo","pingPong":true},{"type":"reverb","diffusion":0.5},
        {"type":"limiter","preLookaheadMs":3.0,"inputGainDb":4}]})");
    CHECK(first.ok, "%s", first.error.c_str());
    if (!first.ok) return;
    auto copy = loadPresetFromString(presetToJson(first.preset));
    CHECK(copy.ok, "%s", copy.error.c_str());
    if (!copy.ok) return;
    const auto& chain = copy.preset.chain;
    const auto& eq = chain[0].equalizer;
    CHECK(eq.bands[6].type == EqBandType::HighPass && eq.bands[6].slopeDbPerOct == 24, "第七段");
    CHECK(!eq.bands[7].enabled && eq.bands[7].type == EqBandType::LowPass && eq.bands[7].frequencyHz == 8000, "保留關閉的第八段");
    CHECK(chain[1].deEsser.listen && chain[2].echo.pingPong && chain[3].reverb.diffusion == 0.5f, "新參數");
    expandPreLimiter(copy.preset);
    CHECK(chain.size() == 6 && chain[4].limiterConfig.lookaheadMs == 3.0f && chain[4].limiter.inputGainDb == 0.0f &&
          chain.back().limiterConfig.lookaheadMs == 1.5f && chain.back().limiter.inputGainDb == 4.0f, "保護限幅與額外前瞻增益不重複");
}

TEST_CASE("預設組｜超出範圍的數值被夾限並回報警告") {
    const char* text = R"({"format":"elitesand-vocal-chain","version":1,"name":"t","chain":[
        {"type":"highpass","frequencyHz":5,"slopeDbPerOct":17},
        {"type":"compressor","ratio":100,"thresholdDb":-200,"attackMs":0},
        {"type":"eq","bands":[{"type":"bell","frequencyHz":50000,"gainDb":40,"q":0}]},
        {"type":"reverb","decaySec":99,"mix":-1},
        {"type":"limiter","ceilingDb":6,"lookaheadMs":100}]})";
    PresetLoadResult r = loadPresetFromString(text);
    CHECK(r.ok, "%s", r.error.c_str());
    CHECK(r.warnings.size() == 12, "警告數 %zu", r.warnings.size());
    if (r.ok) {
        const auto& c = r.preset.chain;
        CHECK(c[0].highPass.frequencyHz == 20.0f && c[0].highPass.slopeDbPerOct == 18, "高通");
        CHECK(c[1].compressor.ratio == 20.0f && c[1].compressor.thresholdDb == -60.0f && c[1].compressor.attackMs == 0.1f, "壓縮器");
        CHECK(c[2].equalizer.bands[0].frequencyHz == 20000.0f && c[2].equalizer.bands[0].gainDb == 18.0f && c[2].equalizer.bands[0].q == 0.1f, "EQ");
        CHECK(!c[2].equalizer.bands[1].enabled, "沒列出的 EQ 段應關閉");
        CHECK(c[3].reverb.decaySec == 10.0f && c[3].reverb.mix == 0.0f, "殘響");
        CHECK(c[4].limiter.ceilingDb == 0.0f && c[4].limiterConfig.lookaheadMs == 10.0f, "限幅器");
    }
    if (!r.warnings.empty()) METRIC("預設組 警告範例：%s", r.warnings[0].c_str());
}

TEST_CASE("預設組｜隨機變造 20000 次不當掉（壞檔要嘛拒絕、要嘛數值落在範圍內）") {
    const std::string base = readFile(presetPath("singing.json"));
    CHECK(!base.empty(), "找不到 singing.json");
    if (base.empty()) return;
    Rng r(2024);
    int accepted = 0, rejected = 0;
    const char tokens[] = "{}[]\":,-.0123456789eE truefalsnul\\u";
    for (int it = 0; it < 20000; ++it) {
        std::string s = base;
        const int edits = 1 + static_cast<int>(r.next() % 4);
        for (int k = 0; k < edits; ++k) {
            const std::size_t pos = r.next() % (s.size() + 1);
            switch (r.next() % 4) {
                case 0: if (pos < s.size()) s[pos] = tokens[r.next() % (sizeof(tokens) - 1)]; break;
                case 1: if (pos < s.size()) s.erase(pos, 1 + r.next() % 8); break;
                case 2: s.insert(pos, 1, tokens[r.next() % (sizeof(tokens) - 1)]); break;
                default: s.resize(pos); break;
            }
        }
        PresetLoadResult res = loadPresetFromString(s);
        if (res.ok) {
            ++accepted;
            // 接受的預設組必須能建成處理鏈並安全處理一小段訊號
            VocalChain c;
            c.build(res.preset);
            c.prepare(ProcessSpec{48000.0, 64, 2});
            std::vector<float> a(64, 0.3f), b(64, -0.3f);
            float* p[2] = {a.data(), b.data()};
            c.process(p, 2, 64);
            bool finite = true;
            for (float v : a) finite &= std::isfinite(v);
            CHECK(finite, "第 %d 次變造的預設組輸出非有限值", it);
        } else {
            ++rejected;
        }
    }
    METRIC("預設組 隨機變造 20000 次：接受 %d、拒絕 %d、當掉 0", accepted, rejected);
}

TEST_CASE("處理鏈｜延遲加總、同結構可無鎖更新、不同結構要重建") {
    PresetLoadResult a = loadPresetFromFile(presetPath("singing.json"));
    PresetLoadResult b = loadPresetFromFile(presetPath("singing_heavy_reverb.json"));
    PresetLoadResult sp = loadPresetFromFile(presetPath("speech.json"));
    CHECK(a.ok && b.ok && sp.ok && !a.preset.chain.empty(), "無法載入處理鏈測試的預設組");
    if (!a.ok || !b.ok || !sp.ok || a.preset.chain.empty()) return;
    VocalChain c;
    CHECK(c.build(a.preset), "build");
    c.prepare(ProcessSpec{48000.0, 256, 2});
    CHECK(c.latencyFrames() == 80, "唱歌鏈延遲 %d（預期 72 + 8）", c.latencyFrames());
    CHECK(c.updateParams(b.preset), "唱歌 → 唱歌（重殘響）結構相同，應可直接更新");
    CHECK(c.updateParams(sp.preset), "講話與唱歌結構相同（同樣九個效果、同樣順序）");
    Preset other = a.preset;
    other.chain.pop_back();
    CHECK(!c.updateParams(other), "少一個效果應回傳 false");
    other = a.preset;
    other.chain.back().limiterConfig.lookaheadMs = 3.0f;
    CHECK(!c.updateParams(other), "限幅器前瞻改變應回傳 false（延遲會變）");
    c.prepare(ProcessSpec{96000.0, 256, 1});
    CHECK(c.latencyFrames() == 152, "96 kHz 延遲 %d（預期 144 + 8）", c.latencyFrames());
}
