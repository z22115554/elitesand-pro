// SPDX-License-Identifier: MPL-2.0
#pragma once

#include "backing_clock.h"
#include "exclusive_device.h"
#include "singalong.h"
#include "transport/bridge_transport.h"
#include <thread>

namespace es { namespace engine { class Json; }
namespace bridge {
class ExclusiveRoute final : private engine::ExclusiveCallbacks {
 public:
  ExclusiveRoute(engine::VocalEngine& program, const std::string& input, const std::string& output, float dry);
  ~ExclusiveRoute() override { stop(); }
  bool prepare(const std::string& inputId, std::string& error);
  bool start(std::string& error, engine::DeviceFailure& reason);
  void stop();
  bool writeOne(BridgeWriter& writer) noexcept;
  void gain(float dry) { mix_.setDry(dry); }
  bool feed(const std::string& base64);
  void describe(engine::Json& out) const;
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  void setTest(int mode) { test_=mode; }
#endif
 private:
  using Mixer = engine::SingAlong;
  bool shouldStop() const noexcept override;
  void ready() noexcept override { ready_.store(true, std::memory_order_release); }
  void process(const float* in, float* out) noexcept override;
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  int test_=0;
  bool syntheticCheck() const noexcept override { return test_!=0; }
  void onSyntheticBlock(double leadMs,float peak) noexcept override;
  std::atomic<std::uint32_t> checks_{0}, peak_{0};
  std::array<double,12000> leads_{};
#endif
  engine::VocalEngine& program_;
  const std::string input_, output_;
  const float initialDry_;
  Mixer mix_;
  engine::SpscRing<float> music_;
  engine::BackingClock musicClock_;
  std::thread thread_;
  std::atomic<bool> stop_{false}, ready_{false}, ended_{false};
  std::string failure_;
  engine::DeviceFailure failureReason_ = engine::DeviceFailure::exclusiveUnavailable;
  bool buffered_=false;
  std::uint64_t anchor_=0;
  std::atomic<std::uint32_t> received_{0}, heard_{0}, underruns_{0}, trims_{0};
};
}} // namespace es::bridge
