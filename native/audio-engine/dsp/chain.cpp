// SPDX-License-Identifier: MPL-2.0
#include "chain.h"

#include <cstring>

namespace es { namespace dsp {

namespace {
template <class T> T* as(EffectNode& n, const char* name) noexcept {
    return std::strcmp(n.typeName(), name) == 0 ? static_cast<T*>(&n) : nullptr;
}
}  // namespace

std::unique_ptr<EffectNode> makeEffect(const EffectSpec& spec) {
    std::unique_ptr<EffectNode> node;
    switch (spec.type) {
        case EffectType::HighPass: node = std::make_unique<HighPass>(); break;
        case EffectType::Gate: node = std::make_unique<Gate>(); break;
        case EffectType::Compressor: node = std::make_unique<Compressor>(); break;
        case EffectType::DeEsser: node = std::make_unique<DeEsser>(); break;
        case EffectType::Equalizer: node = std::make_unique<Equalizer>(); break;
        case EffectType::Reverb: node = std::make_unique<Reverb>(); break;
        case EffectType::Limiter: {
            auto l = std::make_unique<Limiter>();
            l->setConfig(spec.limiterConfig);
            node = std::move(l);
            break;
        }
        case EffectType::Denoiser: node = std::make_unique<Denoiser>(); break;
        case EffectType::Doubler: node = std::make_unique<Doubler>(); break;
        case EffectType::Saturation: node = std::make_unique<Saturation>(); break;
        case EffectType::Echo: node = std::make_unique<Echo>(); break;
    }
    if (node) applySpec(*node, spec);
    return node;
}

bool applySpec(EffectNode& node, const EffectSpec& spec) noexcept {
    switch (spec.type) {
        case EffectType::HighPass: if (auto* p = as<HighPass>(node, "highpass")) { p->setParams(spec.highPass); return true; } break;
        case EffectType::Gate: if (auto* p = as<Gate>(node, "gate")) { p->setParams(spec.gate); return true; } break;
        case EffectType::Compressor: if (auto* p = as<Compressor>(node, "compressor")) { p->setParams(spec.compressor); return true; } break;
        case EffectType::DeEsser: if (auto* p = as<DeEsser>(node, "deesser")) { p->setParams(spec.deEsser); return true; } break;
        case EffectType::Equalizer: if (auto* p = as<Equalizer>(node, "eq")) { p->setParams(spec.equalizer); return true; } break;
        case EffectType::Reverb: if (auto* p = as<Reverb>(node, "reverb")) { p->setParams(spec.reverb); return true; } break;
        case EffectType::Limiter: if (auto* p = as<Limiter>(node, "limiter")) { p->setParams(spec.limiter); return true; } break;
        case EffectType::Denoiser: if (auto* p = as<Denoiser>(node, "denoise")) { p->setParams(spec.denoiser); return true; } break;
        case EffectType::Doubler: if (auto* p = as<Doubler>(node, "doubler")) { p->setParams(spec.doubler); return true; } break;
        case EffectType::Saturation: if (auto* p = as<Saturation>(node, "saturation")) { p->setParams(spec.saturation); return true; } break;
        case EffectType::Echo: if (auto* p = as<Echo>(node, "echo")) { p->setParams(spec.echo); return true; } break;
    }
    return false;
}

bool VocalChain::build(const Preset& preset, std::string* error) {
    std::vector<Entry> fresh;
    for (const auto& s : preset.chain) {
        Entry e{s.type, s.limiterConfig, makeEffect(s)};
        if (!e.node) {
            if (error) *error = "無法建立效果器";
            return false;
        }
        fresh.push_back(std::move(e));
    }
    nodes_ = std::move(fresh);
    return true;
}

void VocalChain::prepare(const ProcessSpec& spec) {
    for (auto& e : nodes_) e.node->prepare(spec);
}

void VocalChain::reset() noexcept {
    for (auto& e : nodes_) e.node->reset();
}

void VocalChain::process(float* const* channels, int numChannels, int numFrames) noexcept {
    for (auto& e : nodes_) e.node->process(channels, numChannels, numFrames);
}

int VocalChain::latencyFrames() const noexcept {
    int sum = 0;
    for (const auto& e : nodes_) sum += e.node->latencyFrames();
    return sum;
}

bool VocalChain::sameStructure(const Preset& preset) const noexcept {
    if (preset.chain.size() != nodes_.size()) return false;
    for (std::size_t i = 0; i < nodes_.size(); ++i) {
        if (preset.chain[i].type != nodes_[i].type) return false;
        if (nodes_[i].type == EffectType::Limiter) {
            const auto& a = preset.chain[i].limiterConfig;
            const auto& b = nodes_[i].limiterConfig;
            if (a.lookaheadMs != b.lookaheadMs || a.truePeak != b.truePeak) return false;
        }
    }
    return true;
}

bool VocalChain::updateParams(const Preset& preset) noexcept {
    if (!sameStructure(preset)) return false;
    for (std::size_t i = 0; i < nodes_.size(); ++i) applySpec(*nodes_[i].node, preset.chain[i]);
    return true;
}

bool VocalChain::setEffectParams(std::size_t index, const EffectSpec& spec) noexcept {
    if (index >= nodes_.size() || nodes_[index].type != spec.type) return false;
    if (spec.type == EffectType::Limiter) {
        const auto& b = nodes_[index].limiterConfig;
        if (spec.limiterConfig.lookaheadMs != b.lookaheadMs || spec.limiterConfig.truePeak != b.truePeak) return false;
    }
    return applySpec(*nodes_[index].node, spec);
}

}}  // namespace es::dsp
