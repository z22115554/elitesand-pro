// SPDX-License-Identifier: MPL-2.0
#include "fx_state.h"

#include <algorithm>
#include <cmath>

#include "engine.h"
#include "es_presets_embedded.h"

namespace es { namespace engine {

const std::vector<BuiltinPreset>& builtinPresets() {
  static const std::vector<BuiltinPreset> list = {
      {"speech", kPresetSpeech},
      {"singing", kPresetSinging},
      {"singing_heavy_reverb", kPresetSingingHeavyReverb},
  };
  return list;
}

namespace {

Json specToJson(const dsp::EffectSpec& s) {
  dsp::Preset p;
  p.name = "x";
  p.chain.push_back(s);
  Json root;
  std::string err;
  if (!parseJson(dsp::presetToJson(p), root, err)) return Json::makeObject();
  const Json* chain = root.get("chain");
  if (!chain || !chain->isArray() || chain->items().empty()) return Json::makeObject();
  return chain->items().front();
}

dsp::EffectSpec liveSpec(const dsp::EffectSpec& spec, bool monitor) {
  if (spec.type == dsp::EffectType::Limiter) return dsp::preLimiter(spec);
  auto out = spec;
  if (!monitor && out.type == dsp::EffectType::Reverb && (!out.enabled() || out.reverb.mix <= 0.0f)) {
    out.reverb.enabled = true;  // 直播旁通時停止輸入，讓殘響自然衰減。
    out.reverb.tailOnly = true;
  }
  return out;
}

bool hasLatency(dsp::EffectType t) { return t == dsp::EffectType::Denoiser || t == dsp::EffectType::Saturation; }

}  // namespace

void FxState::attachProgram(VocalEngine* e, std::function<bool()> audioActive) {
  program_.engine = e;
  program_.audioActive = std::move(audioActive);
  program_.monitor = false;
  if (have_) {
    rebuild(program_);
    pushFinalLimiter();
  }
}

void FxState::attachMonitor(VocalEngine* e, std::function<bool()> audioActive) {
  monitor_.engine = e;
  monitor_.audioActive = std::move(audioActive);
  monitor_.monitor = true;
  if (have_) rebuild(monitor_);
}

bool FxState::included(const Target& t, const dsp::EffectSpec& s) const {
  if (s.type == dsp::EffectType::Limiter) return false;            // 交給最後一級安全限幅
  if (t.monitor && hasLatency(s.type)) return false;               // 監聽走零延遲
  if (hasLatency(s.type) && !s.enabled()) return false;            // 關著的降噪不佔延遲
  return true;
}

int FxState::limiterIndex() const {
  int idx = -1;
  for (std::size_t i = 0; i < preset_.chain.size(); ++i)
    if (preset_.chain[i].type == dsp::EffectType::Limiter) idx = static_cast<int>(i);
  return idx;
}

void FxState::rebuild(Target& t) {
  if (!t.engine) return;
  dsp::Preset built;
  built.name = preset_.name;
  std::vector<int> nodeOf(preset_.chain.size(), -1);
  for (std::size_t i = 0; i < preset_.chain.size(); ++i) {
    if (!included(t, preset_.chain[i])) continue;
    nodeOf[i] = static_cast<int>(built.chain.size());
    built.chain.push_back(liveSpec(preset_.chain[i], t.monitor));
  }
  const int li = limiterIndex();
  if (!t.monitor && li >= 0 && preset_.chain[static_cast<std::size_t>(li)].preLookaheadMs > 0.0f) {
    nodeOf[static_cast<std::size_t>(li)] = static_cast<int>(built.chain.size());
    built.chain.push_back(dsp::preLimiter(preset_.chain[static_cast<std::size_t>(li)]));
  }
  // 結構沒變（例如三個內建預設組之間切換）：只更新參數，L2 的信箱會平滑過去，不必重建
  auto* previous = t.engine->fx().current();
  if (t.built && !t.rebuildPending && previous && previous->chain.sameStructure(built)) {
    t.nodeOf = std::move(nodeOf);
    for (std::size_t i = 0; i < preset_.chain.size(); ++i) pushParams(t, i);
    return;
  }
  std::string err;
  auto bundle = FxHost::build(built, t.monitor, &err);
  if (!bundle) return;  // 預設組已驗證過，不應發生
  const bool active = t.audioActive && t.audioActive();
  if (active && !t.monitor && previous && previous->reverbNode >= 0 && bundle->reverbNode >= 0) {
    // 新鏈暖機期間就停止把說話聲送進舊殘響。
    const auto& room = built.chain[static_cast<std::size_t>(bundle->reverbNode)];
    if (room.reverb.tailOnly) previous->chain.setEffectParams(static_cast<std::size_t>(previous->reverbNode), room);
  }
  if (!t.engine->fx().swap(bundle, active)) {
    t.rebuildPending = true;  // 上一次交換還沒完成：下個 tick 再試
    return;
  }
  t.nodeOf = std::move(nodeOf);
  t.built = true;
  t.rebuildPending = false;
}

void FxState::pushFinalLimiter() {
  if (!program_.engine) return;
  const int li = limiterIndex();
  dsp::LimiterParams p;
  if (li >= 0) p = preset_.chain[static_cast<std::size_t>(li)].limiter;
  program_.engine->setFinalLimiterParams(p);
}

void FxState::pushParams(Target& t, std::size_t specIndex) {
  if (!t.engine || !t.built || t.rebuildPending) return;
  FxBundle* b = t.engine->fx().current();
  if (!b) return;
  const auto& spec = preset_.chain[specIndex];
  const int node = specIndex < t.nodeOf.size() ? t.nodeOf[specIndex] : -1;
  if (node < 0) return;
  b->chain.setEffectParams(static_cast<std::size_t>(node), liveSpec(spec, t.monitor));
  if (spec.type == dsp::EffectType::Reverb && b->wetSend && node == b->reverbNode) {
    dsp::ReverbParams p = spec.reverb;
    const bool on = p.enabled;
    p.enabled = true;
    p.wetOnly = true;
    b->wetSend->setParams(p);
    b->wetSendTarget.store(on ? 1.0f : 0.0f);
  }
}

bool FxState::install(const dsp::Preset& in, const std::string& id, std::vector<std::string>& warnings) {
  dsp::Preset p = in;
  // 補一個關閉的降噪（在高通後面），讓介面可以開關
  bool hasDenoise = false, hasLimiter = false;
  for (const auto& s : p.chain) {
    hasDenoise |= s.type == dsp::EffectType::Denoiser;
    hasLimiter |= s.type == dsp::EffectType::Limiter;
  }
  if (!hasDenoise) {
    dsp::EffectSpec d;
    d.type = dsp::EffectType::Denoiser;
    d.setEnabled(false);
    std::size_t at = 0;
    if (!p.chain.empty() && p.chain[0].type == dsp::EffectType::HighPass) at = 1;
    p.chain.insert(p.chain.begin() + static_cast<std::ptrdiff_t>(at), d);
  }
  if (!hasLimiter) {
    dsp::EffectSpec l;
    l.type = dsp::EffectType::Limiter;
    p.chain.push_back(l);
    warnings.push_back("preset has no limiter; the engine's final safety limiter uses its defaults (-1 dBTP)");
  }
  int limiters = 0;
  for (auto& s : p.chain) {
    if (s.type != dsp::EffectType::Limiter) continue;
    ++limiters;
    s.limiter.enabled = true;
    if (s.limiterConfig.lookaheadMs != 1.5f || !s.limiterConfig.truePeak)
      warnings.push_back("limiter lookahead/truePeak are fixed by the engine (1.5 ms, true peak)");
    s.limiterConfig.lookaheadMs = 1.5f;
    s.limiterConfig.truePeak = true;
    if (s.limiter.ceilingDb > -0.5f) {
      s.limiter.ceilingDb = -0.5f;
      warnings.push_back("limiter ceiling clamped to -0.5 dB (safety maximum)");
    }
  }
  if (limiters > 1) warnings.push_back("only the last limiter in the preset is used (as the final safety stage)");
  preset_ = std::move(p);
  presetId_ = id;
  have_ = true;
  modified_ = false;
  rebuild(program_);
  rebuild(monitor_);
  pushFinalLimiter();
  return true;
}

bool FxState::applyBuiltin(const std::string& id, std::string& err, std::vector<std::string>& warnings) {
  for (const auto& b : builtinPresets())
    if (b.id == id) return applyPresetText(b.text, id, err, warnings);
  err = "unknown preset id";
  return false;
}

bool FxState::applyPresetText(const std::string& text, const std::string& id, std::string& err,
                              std::vector<std::string>& warnings) {
  auto r = dsp::loadPresetFromString(text);
  if (!r.ok) {
    err = r.error;
    return false;
  }
  for (const auto& spec : r.preset.chain) {
    if (spec.type == dsp::EffectType::DeEsser && spec.deEsser.listen) {
      err = "deesser listen is only available during recorded preview";
      return false;
    }
  }
  for (auto& w : r.warnings) warnings.push_back(w);
  return install(r.preset, id, warnings);
}

bool FxState::setEffect(int index, const Json& params, std::string& err, std::vector<std::string>& warnings) {
  if (!have_) {
    err = "no preset loaded";
    return false;
  }
  if (index < 0 || index >= static_cast<int>(preset_.chain.size())) {
    err = "effect index out of range";
    return false;
  }
  if (!params.isObject()) {
    err = "params must be an object";
    return false;
  }
  const std::size_t i = static_cast<std::size_t>(index);
  const dsp::EffectSpec old = preset_.chain[i];
  Json fx = specToJson(old);
  for (const auto& kv : params.members()) {
    if (kv.first == "type") continue;
    fx.set(kv.first, kv.second);
  }
  Json root = Json::makeObject();
  root.set("format", "elitesand-vocal-chain");
  root.set("version", 1);
  root.set("name", "edit");
  Json arr = Json::makeArray();
  arr.push(std::move(fx));
  root.set("chain", std::move(arr));
  auto r = dsp::loadPresetFromString(root.dump());
  if (!r.ok || r.preset.chain.size() != 1) {
    err = r.ok ? "bad effect" : r.error;
    return false;
  }
  for (auto& w : r.warnings) warnings.push_back(w);
  dsp::EffectSpec ns = r.preset.chain[0];
  if (ns.type == dsp::EffectType::DeEsser && ns.deEsser.listen) {
    err = "deesser listen is only available during recorded preview";
    return false;
  }
  if (ns.type == dsp::EffectType::Limiter) {
    if (!ns.enabled()) {
      err = "the final safety limiter cannot be bypassed";
      return false;
    }
    ns.limiterConfig = old.limiterConfig;  // 前瞻固定
    if (ns.limiter.ceilingDb > -0.5f) {
      ns.limiter.ceilingDb = -0.5f;
      warnings.push_back("limiter ceiling clamped to -0.5 dB (safety maximum)");
    }
  }
  preset_.chain[i] = ns;
  modified_ = true;
  if (ns.type == dsp::EffectType::Limiter) {
    if (static_cast<int>(i) == limiterIndex()) {
      if (old.preLookaheadMs != ns.preLookaheadMs) rebuild(program_);
      else if (ns.preLookaheadMs > 0.0f) pushParams(program_, i);
      pushFinalLimiter();
    }
    return true;
  }
  // 結構有沒有變（降噪開關）
  for (Target* t : {&program_, &monitor_}) {
    if (!t->engine) continue;
    if (included(*t, old) != included(*t, ns)) rebuild(*t);
    else pushParams(*t, i);
  }
  return true;
}

bool FxState::setEffectEnabled(int index, bool enabled, std::string& err) {
  Json p = Json::makeObject();
  p.set("enabled", enabled);
  std::vector<std::string> w;
  return setEffect(index, p, err, w);
}

void FxState::setChainBypass(bool b) {
  chainBypass_ = b;
  if (program_.engine) program_.engine->fx().setChainBypass(b);
  if (monitor_.engine) monitor_.engine->fx().setChainBypass(b);
}

int FxState::programChainLatency() const { return program_.engine ? program_.engine->fx().latencyFrames() : 0; }

std::vector<Json> FxState::tick() {
  std::vector<Json> events;
  for (Target* t : {&program_, &monitor_}) {
    if (!t->engine) continue;
    t->engine->fx().collect();
    if (t->rebuildPending) rebuild(*t);
  }
  if (program_.engine) {
    const int lat = program_.engine->fx().latencyFrames() + program_.engine->finalLimiterLatencyFrames();
    if (lat != lastReportedLatency_) {
      if (lastReportedLatency_ >= 0) {
        Json e = Json::makeObject();
        e.set("event", "latency_changed");
        e.set("fxLatencyFrames", program_.engine->fx().latencyFrames());
        e.set("finalLimiterLatencyFrames", program_.engine->finalLimiterLatencyFrames());
        e.set("totalChainLatencyFrames", lat);
        const double sr = program_.engine->outputFormat().sampleRate;
        e.set("totalChainLatencyMs", std::round(lat * 100000.0 / (sr > 0 ? sr : 48000.0)) / 100.0);
        events.push_back(std::move(e));
      }
      lastReportedLatency_ = lat;
    }
  }
  return events;
}

void FxState::settle(VocalEngine* which) {
  for (Target* t : {&program_, &monitor_}) {
    if (!t->engine || t->engine != which) continue;
    t->engine->fx().settle();
    if (t->rebuildPending) rebuild(*t);
  }
}

void FxState::afterConfigure() {
  for (Target* t : {&program_, &monitor_})
    if (t->engine && t->rebuildPending) rebuild(*t);
}

Json FxState::describe() const {
  Json r = Json::makeObject();
  r.set("preset", presetId_);
  r.set("presetName", preset_.name);
  r.set("modified", modified_);
  r.set("chainBypass", chainBypass_);
  Json list = Json::makeArray();
  const int li = limiterIndex();
  for (std::size_t i = 0; i < preset_.chain.size(); ++i) {
    const auto& s = preset_.chain[i];
    Json e = Json::makeObject();
    e.set("index", static_cast<int>(i));
    e.set("type", dsp::effectTypeName(s.type));
    e.set("enabled", s.enabled());
    const bool isFinal = s.type == dsp::EffectType::Limiter && static_cast<int>(i) == li;
    e.set("bypassable", !isFinal);
    e.set("role", isFinal ? "final_safety_limiter"
                          : (s.type == dsp::EffectType::Limiter ? "unused_limiter" : "chain"));
    e.set("structural", hasLatency(s.type) || (isFinal && s.preLookaheadMs > 0.0f));
    e.set("inMonitor", included(monitor_, s));
    e.set("params", specToJson(s));
    list.push(std::move(e));
  }
  r.set("effects", std::move(list));
  if (program_.engine) {
    const double sr = program_.engine->outputFormat().sampleRate > 0 ? program_.engine->outputFormat().sampleRate : 48000.0;
    Json lat = Json::makeObject();
    const int fx = program_.engine->fx().latencyFrames();
    const int fl = program_.engine->finalLimiterLatencyFrames();
    lat.set("chainFrames", fx);
    lat.set("finalLimiterFrames", fl);
    lat.set("totalMs", std::round((fx + fl) * 100000.0 / sr) / 100.0);
    r.set("programLatency", std::move(lat));
  }
  r.set("monitorChainLatencyFrames", 0);
  r.set("notes", "the preset's limiter is the engine's final safety stage (always on, 1.5 ms lookahead, true peak); "
                 "the monitor path excludes the limiter and the denoiser to stay at zero processing latency");
  return r;
}

Json FxState::meters() const {
  Json arr = Json::makeArray();
  if (!program_.engine || !have_) return arr;
  FxBundle* b = const_cast<VocalEngine*>(program_.engine)->fx().current();
  const int li = limiterIndex();
  for (std::size_t i = 0; i < preset_.chain.size(); ++i) {
    Json m = Json::makeObject();
    m.set("index", static_cast<int>(i));
    float gr = 0.0f;
    if (static_cast<int>(i) == li) {
      gr = program_.engine->finalLimiterGainReductionDb();
    }
    if (b && program_.built && !program_.rebuildPending && i < program_.nodeOf.size() && program_.nodeOf[i] >= 0 &&
               static_cast<std::size_t>(program_.nodeOf[i]) < b->chain.size()) {
      gr += b->chain.node(static_cast<std::size_t>(program_.nodeOf[i])).meter().gainReductionDb;
    }
    m.set("grDb", std::round(gr * 10.0) / 10.0);
    arr.push(std::move(m));
  }
  return arr;
}

}}  // namespace es::engine
