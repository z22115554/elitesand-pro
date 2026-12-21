// SPDX-License-Identifier: MPL-2.0
// 效果鏈的控制端狀態（控制執行緒）：目前的預設組與每個效果的參數是「唯一的真相」，
// 由這裡分別建出 program 與 monitor 兩條鏈、交給各自的 FxHost。
//
// 與 L2 預設組的對應：
//  - 預設組裡的限幅器不放進效果鏈，而是交給引擎最後一級的安全限幅器（只取上限、釋放、輸入增益；
//    前瞻固定 1.5 ms＋真峰值）。未選額外的 preLookaheadMs 時只付一次前瞻延遲，
//    而且它永遠開啟（整鏈旁通與逐個旁通都碰不到它）。預設組沒有限幅器時補一個預設的。
//  - 降噪（有 512 樣本延遲）關閉時不建進鏈裡，所以平常 program 的效果鏈延遲是 0；
//    打開或關閉降噪是「結構性改變」：另建一條鏈、在區塊邊界安全交換，並回報新的延遲。
//    預設組沒有降噪時，在高通後面補一個關閉的降噪，讓介面可以開關。
//  - monitor 的鏈：不含限幅與降噪（零延遲），另附「只送殘響」副本。
// 參數更新（不改結構）走 L2 的無鎖信箱，下一個區塊生效並平滑。
#pragma once

#include <functional>
#include <memory>
#include <string>
#include <vector>

#include "../dsp/preset.h"
#include "json.h"

namespace es { namespace engine {

class VocalEngine;

struct BuiltinPreset {
  std::string id;
  std::string text;  // 預設組 JSON
};
const std::vector<BuiltinPreset>& builtinPresets();

class FxState {
 public:
  struct Target {
    VocalEngine* engine = nullptr;
    std::function<bool()> audioActive;  // 音訊執行緒正在呼叫 process
    bool monitor = false;
    // 目前建好的結構：每個效果在鏈中的位置（-1 = 不在鏈裡）
    std::vector<int> nodeOf;
    bool built = false;
    bool rebuildPending = false;
  };

  void attachProgram(VocalEngine* e, std::function<bool()> audioActive);
  void attachMonitor(VocalEngine* e, std::function<bool()> audioActive);

  // 套用預設組（內建 id）或完整的預設組 JSON。失敗時狀態不變。
  bool applyBuiltin(const std::string& id, std::string& err, std::vector<std::string>& warnings);
  bool applyPresetText(const std::string& text, const std::string& id, std::string& err,
                       std::vector<std::string>& warnings);
  // 只改參數（params 是效果 JSON 的部分欄位，例如 {"thresholdDb": -20}）；不能改 type。
  bool setEffect(int index, const Json& params, std::string& err, std::vector<std::string>& warnings);
  bool setEffectEnabled(int index, bool enabled, std::string& err);
  void setChainBypass(bool b);
  bool chainBypassed() const noexcept { return chainBypass_; }

  bool hasPreset() const noexcept { return have_; }
  const std::string& presetId() const noexcept { return presetId_; }
  const dsp::Preset& preset() const noexcept { return preset_; }
  std::string presetJson() const { return dsp::presetToJson(preset_); }
  bool modified() const noexcept { return modified_; }

  Json describe() const;
  Json meters() const;
  // 控制迴圈：重試還沒完成的結構交換、收回舊鏈；延遲改變時回傳事件
  std::vector<Json> tick();
  // 某個引擎的裝置停止後呼叫（它的音訊執行緒已停）：把進行中的交換推到終點
  void settle(VocalEngine* which);
  // 引擎（重新）設定格式之後呼叫：補交任何還沒交出去的結構
  void afterConfigure();
  // 回報給控制端的延遲（frames；program 效果鏈本身，不含最後一級限幅）
  int programChainLatency() const;

 private:
  bool install(const dsp::Preset& p, const std::string& id, std::vector<std::string>& warnings);
  void rebuild(Target& t);
  void pushParams(Target& t, std::size_t specIndex);
  void pushFinalLimiter();
  bool included(const Target& t, const dsp::EffectSpec& s) const;
  int limiterIndex() const;

  Target program_, monitor_;
  dsp::Preset preset_;
  std::string presetId_;
  bool have_ = false;
  bool modified_ = false;
  bool chainBypass_ = false;
  int lastReportedLatency_ = -1;
};

}}  // namespace es::engine
