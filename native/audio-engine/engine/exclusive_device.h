// SPDX-License-Identifier: MPL-2.0
#pragma once

#include <string>
#include "device.h"

namespace es { namespace engine {

class ExclusiveCallbacks {
 public:
  virtual ~ExclusiveCallbacks() = default;
  virtual bool shouldStop() const noexcept = 0;
  // Called once after silent calibration. All callbacks run on the audio
  // thread and must not block. One packet is 144 interleaved stereo frames.
  virtual void ready() noexcept = 0;
  virtual void process(const float* stereoIn, float* stereoOut) noexcept = 0;
#if defined(ES_SINGALONG_PROBE) && ES_SINGALONG_PROBE
  // Test builds only. The choice is latched once, before opening the devices.
  virtual bool syntheticCheck() const noexcept { return false; }
  virtual void onSyntheticBlock(double /*leadMs*/, float /*peak*/) noexcept {}
#endif
};

// Invoke from a dedicated thread. Uses only the exact wasapi: endpoint IDs.
// Returns true on requested stop. Both endpoints are released before return.
bool runExclusiveDevice(const std::string& inputId, const std::string& outputId,
                        ExclusiveCallbacks& cb, std::string& error, DeviceFailure& reason);

}}  // namespace es::engine
