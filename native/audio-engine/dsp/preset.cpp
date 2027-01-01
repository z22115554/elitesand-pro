// SPDX-License-Identifier: MPL-2.0
#include "preset.h"

#include <charconv>
#include <cstdio>
#ifdef _WIN32
#include <filesystem>
#endif
#include <fstream>
#include <set>
#include <sstream>

namespace es { namespace dsp {

namespace {

constexpr const char* kFormat = "elitesand-vocal-chain";
constexpr int kVersion = 1;

struct TypeName { EffectType type; const char* name; };
constexpr TypeName kTypeNames[] = {
    {EffectType::HighPass, "highpass"}, {EffectType::Gate, "gate"},     {EffectType::Compressor, "compressor"},
    {EffectType::DeEsser, "deesser"},   {EffectType::Equalizer, "eq"},  {EffectType::Reverb, "reverb"},
    {EffectType::Limiter, "limiter"},   {EffectType::Denoiser, "denoise"},
    {EffectType::Doubler, "doubler"},   {EffectType::Saturation, "saturation"}, {EffectType::Echo, "echo"},
};

const char* bandTypeName(EqBandType t) {
    switch (t) {
        case EqBandType::LowShelf: return "lowShelf";
        case EqBandType::HighShelf: return "highShelf";
        case EqBandType::HighPass: return "highpass";
        case EqBandType::LowPass: return "lowpass";
        default: return "bell";
    }
}

std::string fmt(double v) {
    char buf[32];
    std::snprintf(buf, sizeof(buf), "%g", v);
    return buf;
}

// ---- 讀取 ----
struct Ctx {
    std::vector<std::string> warnings;
    std::string error;
    bool failed() const { return !error.empty(); }
    void fail(const std::string& path, const std::string& msg) {
        if (error.empty()) error = path + "：" + msg;
    }
};

class Reader {
public:
    Reader(const json::Value& obj, std::string path, Ctx& ctx) : obj_(obj), path_(std::move(path)), ctx_(ctx) {}

    void number(const char* key, float& dst, double lo, double hi) {
        const json::Value* v = take(key);
        if (!v) return;
        if (!v->isNumber()) { ctx_.fail(path_ + "." + key, "必須是數字"); return; }
        double d = v->number;
        if (d < lo || d > hi) {
            const double c = clampv(d, lo, hi);
            ctx_.warnings.push_back(path_ + "." + key + " = " + fmt(d) + " 超出範圍 " + fmt(lo) + "–" + fmt(hi) + "，已夾成 " + fmt(c));
            d = c;
        }
        dst = static_cast<float>(d);
    }
    void boolean(const char* key, bool& dst) {
        const json::Value* v = take(key);
        if (!v) return;
        if (!v->isBool()) { ctx_.fail(path_ + "." + key, "必須是 true 或 false"); return; }
        dst = v->boolean;
    }
    void slope(const char* key, int& dst) {
        const json::Value* v = take(key);
        if (!v) return;
        if (!v->isNumber()) { ctx_.fail(path_ + "." + key, "必須是數字"); return; }
        static const int allowed[] = {6, 12, 18, 24};
        int best = 12;
        double bestDist = 1e300;
        for (int a : allowed) {
            const double dist = std::fabs(v->number - a);
            if (dist < bestDist) { bestDist = dist; best = a; }
        }
        if (bestDist != 0.0)
            ctx_.warnings.push_back(path_ + "." + key + " = " + fmt(v->number) + " 不是 6／12／18／24，已改成 " + std::to_string(best));
        dst = best;
    }
    void bandType(const char* key, EqBandType& dst) {
        const json::Value* v = take(key);
        if (!v) return;
        if (!v->isString()) { ctx_.fail(path_ + "." + key, "必須是字串"); return; }
        if (v->string == "lowShelf") dst = EqBandType::LowShelf;
        else if (v->string == "bell") dst = EqBandType::Bell;
        else if (v->string == "highShelf") dst = EqBandType::HighShelf;
        else if (v->string == "highpass") dst = EqBandType::HighPass;
        else if (v->string == "lowpass") dst = EqBandType::LowPass;
        else ctx_.fail(path_ + "." + key, "必須是 lowShelf、bell、highShelf、highpass 或 lowpass");
    }
    void cutSlope(const char* key, int& dst) {
        const auto* v = take(key);
        if (!v) return;
        if (!v->isNumber() || (v->number != 12 && v->number != 24)) {
            ctx_.fail(path_ + "." + key, "必須是 12 或 24");
            return;
        }
        dst = static_cast<int>(v->number);
    }
    void bands(const char* key, EqBand (&dst)[kEqBands]);

    void ignore(const char* key) { used_.insert(key); }

    void finish() {
        if (ctx_.failed()) return;
        for (const auto& kv : obj_.object)
            if (!used_.count(kv.first)) { ctx_.fail(path_ + "." + kv.first, "不認得的欄位"); return; }
    }

private:
    const json::Value* take(const char* key) {
        used_.insert(key);
        if (ctx_.failed()) return nullptr;
        return obj_.find(key);
    }
    const json::Value& obj_;
    std::string path_;
    Ctx& ctx_;
    std::set<std::string> used_;
};

template <class V> void visitBand(V& v, EqBand& b) {
    v.boolean("enabled", b.enabled);
    v.bandType("type", b.type);
    v.number("frequencyHz", b.frequencyHz, 20.0, 20000.0);
    v.number("gainDb", b.gainDb, -18.0, 18.0);
    v.number("q", b.q, 0.1, 10.0);
    v.cutSlope("slopeDbPerOct", b.slopeDbPerOct);
}

void Reader::bands(const char* key, EqBand (&dst)[kEqBands]) {
    const json::Value* v = take(key);
    if (!v) return;
    if (!v->isArray()) { ctx_.fail(path_ + "." + key, "必須是陣列"); return; }
    if (v->array.size() > static_cast<std::size_t>(kEqBands)) {
        ctx_.fail(path_ + "." + key, "最多 " + std::to_string(kEqBands) + " 段");
        return;
    }
    const EqualizerParams defaults;
    for (int i = 0; i < kEqBands; ++i) {
        dst[i] = defaults.bands[i];
        dst[i].enabled = false;  // 沒列出的段落視為關閉
    }
    for (std::size_t i = 0; i < v->array.size(); ++i) {
        const json::Value& b = v->array[i];
        const std::string p = path_ + "." + key + "[" + std::to_string(i) + "]";
        if (!b.isObject()) { ctx_.fail(p, "必須是物件"); return; }
        dst[i].enabled = true;
        Reader r(b, p, ctx_);
        visitBand(r, dst[i]);
        r.finish();
    }
}

// ---- 每種效果器的欄位表（讀寫共用） ----
template <class V> void visitSpec(V& v, EffectSpec& s) {
    switch (s.type) {
        case EffectType::HighPass: {
            auto& p = s.highPass;
            v.boolean("enabled", p.enabled);
            v.number("frequencyHz", p.frequencyHz, HighPass::kMinFreq, HighPass::kMaxFreq);
            v.slope("slopeDbPerOct", p.slopeDbPerOct);
            break;
        }
        case EffectType::Gate: {
            auto& p = s.gate;
            v.boolean("enabled", p.enabled);
            v.number("thresholdDb", p.thresholdDb, -90.0, 0.0);
            v.number("hysteresisDb", p.hysteresisDb, 0.0, 24.0);
            v.number("rangeDb", p.rangeDb, -90.0, 0.0);
            v.number("ratio", p.ratio, 1.0, 50.0);
            v.number("attackMs", p.attackMs, 0.05, 50.0);
            v.number("holdMs", p.holdMs, 0.0, 2000.0);
            v.number("releaseMs", p.releaseMs, 5.0, 3000.0);
            break;
        }
        case EffectType::Compressor: {
            auto& p = s.compressor;
            v.boolean("enabled", p.enabled);
            v.number("thresholdDb", p.thresholdDb, -60.0, 0.0);
            v.number("ratio", p.ratio, 1.0, 20.0);
            v.number("kneeDb", p.kneeDb, 0.0, 24.0);
            v.number("attackMs", p.attackMs, 0.1, 200.0);
            v.number("releaseMs", p.releaseMs, 5.0, 2000.0);
            v.number("makeupDb", p.makeupDb, -12.0, 24.0);
            break;
        }
        case EffectType::DeEsser: {
            auto& p = s.deEsser;
            v.boolean("enabled", p.enabled);
            v.number("frequencyHz", p.frequencyHz, 2000.0, 12000.0);
            v.number("thresholdDb", p.thresholdDb, -60.0, 0.0);
            v.number("ratio", p.ratio, 1.0, 20.0);
            v.number("maxReductionDb", p.maxReductionDb, 0.0, 24.0);
            v.number("attackMs", p.attackMs, 0.05, 20.0);
            v.number("releaseMs", p.releaseMs, 5.0, 500.0);
            v.boolean("listen", p.listen);
            break;
        }
        case EffectType::Equalizer: {
            auto& p = s.equalizer;
            v.boolean("enabled", p.enabled);
            v.number("outputGainDb", p.outputGainDb, -18.0, 18.0);
            v.bands("bands", p.bands);
            break;
        }
        case EffectType::Reverb: {
            auto& p = s.reverb;
            v.boolean("enabled", p.enabled);
            v.number("preDelayMs", p.preDelayMs, 0.0, Reverb::kMaxPreDelayMs);
            v.number("decaySec", p.decaySec, 0.2, 10.0);
            v.number("hfDecayRatio", p.hfDecayRatio, 0.1, 1.0);
            v.number("lowCutHz", p.lowCutHz, 20.0, 1000.0);
            v.number("highCutHz", p.highCutHz, 1000.0, 20000.0);
            v.number("mix", p.mix, 0.0, 1.0);
            v.number("width", p.width, 0.0, 1.0);
            v.boolean("wetOnly", p.wetOnly);
            v.number("sizeMs", p.sizeMs, 10.0, Reverb::kMaxSizeMs);
            v.number("early", p.early, 0.0, 2.5);
            v.number("modulation", p.modulation, 0.0, 50.0);
            v.number("diffusion", p.diffusion, 0.0, 1.0);
            break;
        }
        case EffectType::Limiter: {
            auto& p = s.limiter;
            v.boolean("enabled", p.enabled);
            v.number("ceilingDb", p.ceilingDb, -24.0, 0.0);
            v.number("releaseMs", p.releaseMs, 1.0, 1000.0);
            v.number("inputGainDb", p.inputGainDb, -12.0, 24.0);
            v.number("lookaheadMs", s.limiterConfig.lookaheadMs, 0.1, 10.0);
            v.boolean("truePeak", s.limiterConfig.truePeak);
            v.number("preLookaheadMs", s.preLookaheadMs, 0.0, 10.0);
            break;
        }
        case EffectType::Denoiser: {
            auto& p = s.denoiser;
            v.boolean("enabled", p.enabled);
            v.number("reductionDb", p.reductionDb, 0.0, 30.0);
            v.number("noiseWindowSec", p.noiseWindowSec, 1.0, 10.0);
            v.boolean("freezeProfile", p.freezeProfile);
            break;
        }
        case EffectType::Doubler: {
            auto& p = s.doubler;
            v.boolean("enabled", p.enabled);
            v.number("mix", p.mix, 0.0, 1.0);
            v.number("depthMs", p.depthMs, 2.0, Doubler::kMaxDepthMs);
            v.number("detuneCents", p.detuneCents, 1.0, 50.0);
            v.number("stereo", p.stereo, 0.0, 1.5);
            break;
        }
        case EffectType::Saturation: {
            auto& p = s.saturation;
            v.boolean("enabled", p.enabled);
            v.number("driveDb", p.driveDb, -12.0, 40.0);
            v.number("toneHz", p.toneHz, 100.0, 20000.0);
            v.number("cutHz", p.cutHz, 20.0, 500.0);
            v.number("mix", p.mix, 0.0, 1.0);
            v.number("outputDb", p.outputDb, -12.0, 12.0);
            break;
        }
        case EffectType::Echo: {
            auto& p = s.echo;
            v.boolean("enabled", p.enabled);
            v.number("timeMs", p.timeMs, 70.0, 1800.0);
            v.number("feedback", p.feedback, 0.0, 0.95);
            v.number("toneHz", p.toneHz, 300.0, 8000.0);
            v.number("flutter", p.flutter, 0.0, 1.0);
            v.boolean("pingPong", p.pingPong);
            v.number("mix", p.mix, 0.0, 1.0);
            break;
        }
    }
}

// ---- 寫出 ----
class Writer {
public:
    explicit Writer(json::Value& obj) : obj_(obj) {}
    void number(const char* key, float& v, double, double) {
        // 以 float 的最短十進位表示寫出，避免 0.707 變成 0.7070000171661377
        char buf[32];
        const auto r = std::to_chars(buf, buf + sizeof(buf), v);
        double d = 0.0;
        std::from_chars(buf, r.ptr, d);
        add(key, json::makeNumber(d));
    }
    void boolean(const char* key, bool& v) {
        // 單聽只供離線試聽，勿將不存在的單聽狀態寫回一般人聲預設。
        if (v || std::string(key) != "listen") add(key, json::makeBool(v));
    }
    void cutSlope(const char* key, int& v) { add(key, json::makeNumber(v)); }
    void slope(const char* key, int& v) { add(key, json::makeNumber(v)); }
    void bandType(const char* key, EqBandType& t) { add(key, json::makeString(bandTypeName(t))); }
    void bands(const char* key, EqBand (&b)[kEqBands]) {
        json::Value arr = json::makeArray();
        int last = -1;
        const EqualizerParams defaults;
        for (int i = 0; i < kEqBands; ++i) {
            const auto& d = defaults.bands[i];
            // 未開啟的尾段也可能保有使用者的設定。
            if (b[i].enabled || b[i].type != d.type || b[i].frequencyHz != d.frequencyHz ||
                b[i].q != d.q || b[i].gainDb != d.gainDb || b[i].slopeDbPerOct != d.slopeDbPerOct) last = i;
        }
        for (int i = 0; i <= last; ++i) {
            json::Value o = json::makeObject();
            Writer w(o);
            visitBand(w, b[i]);
            arr.array.push_back(std::move(o));
        }
        add(key, std::move(arr));
    }

private:
    void add(const char* key, json::Value v) { obj_.object.emplace_back(key, std::move(v)); }
    json::Value& obj_;
};

}  // namespace

const char* effectTypeName(EffectType t) noexcept {
    for (const auto& tn : kTypeNames)
        if (tn.type == t) return tn.name;
    return "?";
}

bool effectTypeFromName(const std::string& name, EffectType& out) noexcept {
    for (const auto& tn : kTypeNames)
        if (name == tn.name) { out = tn.type; return true; }
    return false;
}

bool EffectSpec::enabled() const noexcept {
    switch (type) {
        case EffectType::HighPass: return highPass.enabled;
        case EffectType::Gate: return gate.enabled;
        case EffectType::Compressor: return compressor.enabled;
        case EffectType::DeEsser: return deEsser.enabled;
        case EffectType::Equalizer: return equalizer.enabled;
        case EffectType::Reverb: return reverb.enabled;
        case EffectType::Limiter: return limiter.enabled;
        case EffectType::Denoiser: return denoiser.enabled;
        case EffectType::Doubler: return doubler.enabled;
        case EffectType::Saturation: return saturation.enabled;
        case EffectType::Echo: return echo.enabled;
    }
    return false;
}

void EffectSpec::setEnabled(bool on) noexcept {
    switch (type) {
        case EffectType::HighPass: highPass.enabled = on; break;
        case EffectType::Gate: gate.enabled = on; break;
        case EffectType::Compressor: compressor.enabled = on; break;
        case EffectType::DeEsser: deEsser.enabled = on; break;
        case EffectType::Equalizer: equalizer.enabled = on; break;
        case EffectType::Reverb: reverb.enabled = on; break;
        case EffectType::Limiter: limiter.enabled = on; break;
        case EffectType::Denoiser: denoiser.enabled = on; break;
        case EffectType::Doubler: doubler.enabled = on; break;
        case EffectType::Saturation: saturation.enabled = on; break;
        case EffectType::Echo: echo.enabled = on; break;
    }
}

EffectSpec preLimiter(const EffectSpec& finalLimiter) {
    auto pre = finalLimiter;
    pre.limiterConfig.lookaheadMs = clampv(pre.preLookaheadMs, 0.1f, 10.0f);
    pre.preLookaheadMs = 0.0f;
    pre.limiterConfig.truePeak = true;
    pre.limiter.enabled = true;
    // 只調整前級門檻。切換延遲或整鏈旁通時保留末端的原有補償增益。
    // 末端安全限幅最多只補 +12 dB（engine.cpp）。門檻用同一個上限，否則補償調過 12 之後直播反而變小聲。
    pre.limiter.ceilingDb = clampv(pre.limiter.ceilingDb - std::min(pre.limiter.inputGainDb, 12.0f), -24.0f, 0.0f);
    pre.limiter.inputGainDb = 0.0f;
    return pre;
}

void expandPreLimiter(Preset& preset) {
    if (preset.chain.empty()) return;
    auto& last = preset.chain.back();
    if (last.type != EffectType::Limiter || last.preLookaheadMs <= 0.0f) return;
    auto pre = preLimiter(last);
    last.preLookaheadMs = 0.0f;
    preset.chain.insert(preset.chain.end() - 1, pre);
}

PresetLoadResult loadPresetFromString(const std::string& text) {
    PresetLoadResult out;
    json::ParseResult pr = json::parse(text);
    if (!pr.ok) { out.error = "JSON 語法錯誤：" + pr.error; return out; }
    const json::Value& root = pr.value;
    if (!root.isObject()) { out.error = "最外層必須是物件"; return out; }
    Ctx ctx;
    const json::Value* fmtV = root.find("format");
    if (!fmtV || !fmtV->isString() || fmtV->string != kFormat) { out.error = std::string("format 必須是 \"") + kFormat + "\""; return out; }
    const json::Value* ver = root.find("version");
    if (!ver || !ver->isNumber() || ver->number != kVersion) { out.error = "version 必須是 1"; return out; }
    const json::Value* name = root.find("name");
    if (!name || !name->isString() || name->string.empty() || name->string.size() > 200) { out.error = "name 必須是 1–200 位元組的字串"; return out; }
    out.preset.name = name->string;
    if (const json::Value* d = root.find("description")) {
        if (!d->isString() || d->string.size() > 2000) { out.error = "description 必須是 2000 位元組以內的字串"; return out; }
        out.preset.description = d->string;
    }
    for (const auto& kv : root.object) {
        if (kv.first != "format" && kv.first != "version" && kv.first != "name" && kv.first != "description" && kv.first != "chain") {
            out.error = kv.first + "：不認得的欄位";
            return out;
        }
    }
    const json::Value* chain = root.find("chain");
    if (!chain || !chain->isArray()) { out.error = "chain 必須是陣列"; return out; }
    if (chain->array.empty() || chain->array.size() > static_cast<std::size_t>(kMaxChainLength)) {
        out.error = "chain 必須有 1–" + std::to_string(kMaxChainLength) + " 個效果";
        return out;
    }
    for (std::size_t i = 0; i < chain->array.size(); ++i) {
        const json::Value& e = chain->array[i];
        const std::string path = "chain[" + std::to_string(i) + "]";
        if (!e.isObject()) { out.error = path + "：必須是物件"; return out; }
        const json::Value* t = e.find("type");
        EffectSpec spec;
        if (!t || !t->isString() || !effectTypeFromName(t->string, spec.type)) {
            out.error = path + ".type：必須是 highpass、gate、compressor、deesser、eq、reverb、limiter、denoise、doubler、saturation、echo 之一";
            return out;
        }
        Reader r(e, path, ctx);
        r.ignore("type");
        visitSpec(r, spec);
        r.finish();
        if (ctx.failed()) { out.error = ctx.error; return out; }
        out.preset.chain.push_back(spec);
    }
    for (std::size_t i = 0; i < out.preset.chain.size(); ++i) {
        const auto& s = out.preset.chain[i];
        if (s.type == EffectType::Limiter && i + 1 != out.preset.chain.size())
            ctx.warnings.push_back("chain[" + std::to_string(i) + "]：限幅器不是最後一個效果，後面的效果可能讓輸出超過上限");
        if (s.type == EffectType::Denoiser)
            ctx.warnings.push_back("chain[" + std::to_string(i) + "]：降噪器會固定增加約 10.7 ms 延遲（即使關閉）");
        if (s.type == EffectType::Saturation)
            ctx.warnings.push_back("chain[" + std::to_string(i) + "]：飽和會固定增加 32 個樣本延遲（超取樣濾波器）");
    }
    out.warnings = std::move(ctx.warnings);
    out.ok = true;
    return out;
}

PresetLoadResult loadPresetFromFile(const std::string& path) {
    PresetLoadResult out;
    std::ifstream f;
#ifdef _WIN32
    // CMake and the API use UTF-8. Older Windows CLI callers may pass local code-page bytes.
    try {
        f.open(std::filesystem::path(std::u8string(path.begin(), path.end())), std::ios::binary);
    } catch (const std::system_error&) {
        // Fall back to the native narrow path below if conversion failed.
    }
#endif
    if (!f.is_open()) f.open(path, std::ios::binary);
    if (!f) { out.error = "無法開啟預設組檔案：" + path; return out; }
    std::string text;
    char buf[65536];
    while (f) {
        f.read(buf, sizeof(buf));
        text.append(buf, static_cast<std::size_t>(f.gcount()));
        if (text.size() > json::kMaxInputBytes) { out.error = "預設組檔案超過 1 MiB"; return out; }
    }
    return loadPresetFromString(text);
}

std::string presetToJson(const Preset& preset) {
    json::Value root = json::makeObject();
    root.object.emplace_back("format", json::makeString(kFormat));
    root.object.emplace_back("version", json::makeNumber(kVersion));
    root.object.emplace_back("name", json::makeString(preset.name));
    if (!preset.description.empty()) root.object.emplace_back("description", json::makeString(preset.description));
    json::Value chain = json::makeArray();
    for (EffectSpec s : preset.chain) {
        json::Value o = json::makeObject();
        o.object.emplace_back("type", json::makeString(effectTypeName(s.type)));
        Writer w(o);
        visitSpec(w, s);
        chain.array.push_back(std::move(o));
    }
    root.object.emplace_back("chain", std::move(chain));
    return json::serialize(root, 2);
}

}}  // namespace es::dsp
