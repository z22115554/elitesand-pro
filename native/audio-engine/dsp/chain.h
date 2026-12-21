// SPDX-License-Identifier: MPL-2.0
// 人聲效果鏈：依預設組依序串接效果器，本身也是一個 Processor。
//
// 執行緒模型：
//   - build()／prepare()：非即時執行緒，且音訊執行緒此時不能在呼叫 process()（由宿主保證）。
//   - process()／reset()：音訊執行緒；不配置、不上鎖、不做 I/O。
//   - updateParams()／setEffectParams()：任何控制執行緒，隨時可呼叫；參數經無鎖信箱交給音訊執行緒，
//     在下一個區塊開頭生效並平滑。結構（效果種類、順序、限幅器的前瞻設定）不同時回傳 false，
//     這時要在非即時執行緒建一條新鏈、prepare 好，再由宿主在區塊邊界交換。
//   - meter()：任何執行緒（atomic）。
#pragma once

#include "preset.h"

#include <memory>
#include <string>
#include <vector>

namespace es { namespace dsp {

class VocalChain : public Processor {
public:
    bool build(const Preset& preset, std::string* error = nullptr);

    void prepare(const ProcessSpec& spec) override;
    void reset() noexcept override;
    void process(float* const* channels, int numChannels, int numFrames) noexcept override;
    int latencyFrames() const noexcept override;

    bool sameStructure(const Preset& preset) const noexcept;
    bool updateParams(const Preset& preset) noexcept;
    bool setEffectParams(std::size_t index, const EffectSpec& spec) noexcept;

    std::size_t size() const noexcept { return nodes_.size(); }
    EffectType typeAt(std::size_t i) const noexcept { return nodes_[i].type; }
    EffectNode& node(std::size_t i) noexcept { return *nodes_[i].node; }
    const EffectNode& node(std::size_t i) const noexcept { return *nodes_[i].node; }

private:
    struct Entry {
        EffectType type;
        LimiterConfig limiterConfig;
        std::unique_ptr<EffectNode> node;
    };
    std::vector<Entry> nodes_;
};

// 依 spec 建出一個效果器並設定參數（非即時）。
std::unique_ptr<EffectNode> makeEffect(const EffectSpec& spec);
// 把 spec 的參數交給既有效果器（型別必須相符；控制執行緒）。
bool applySpec(EffectNode& node, const EffectSpec& spec) noexcept;

}}  // namespace es::dsp
