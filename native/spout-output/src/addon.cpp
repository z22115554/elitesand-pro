#include <node_api.h>

#include <d3d11.h>
#include <wrl/client.h>

#include <algorithm>
#include <cctype>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdio>
#include <deque>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "SpoutDX.h"

// 同一個程序要同時送兩路 Spout（文字PV 的前景與後景）。sender 的實作用全域狀態（g_sender），
// 所以把整份實作在兩個 namespace 各編一次：前景＝原本的頂層匯出（行為與以前完全相同），
// 後景＝exports.back，有自己的 D3D 裝置、背景執行緒與狀態。
namespace sender_front {
#include "sender-impl.inc"
}  // namespace sender_front

namespace sender_back {
#include "sender-impl.inc"
}  // namespace sender_back

namespace {

void cleanupAll(void*) {
  sender_front::cleanup(nullptr);
  sender_back::cleanup(nullptr);
}

#define ELITESAND_SENDER_METHODS(ns) \
  { "create", nullptr, ns::createSender, nullptr, nullptr, nullptr, napi_default, nullptr }, \
  { "send", nullptr, ns::sendTexture, nullptr, nullptr, nullptr, napi_default, nullptr }, \
  { "waitForIdle", nullptr, ns::waitForIdle, nullptr, nullptr, nullptr, napi_default, nullptr }, \
  { "getLastProbeSamples", nullptr, ns::getLastProbeSamples, nullptr, nullptr, nullptr, napi_default, nullptr }, \
  { "stop", nullptr, ns::stopSender, nullptr, nullptr, nullptr, napi_default, nullptr }, \
  { "listAdapters", nullptr, ns::listAdapters, nullptr, nullptr, nullptr, napi_default, nullptr }, \
  { "getStatus", nullptr, [](napi_env callbackEnv, napi_callback_info) { return ns::makeStatus(callbackEnv); }, nullptr, nullptr, nullptr, napi_default, nullptr }

napi_value init(napi_env env, napi_value exports) {
  const napi_property_descriptor methods[] = { ELITESAND_SENDER_METHODS(sender_front) };
  napi_define_properties(env, exports, ARRAYSIZE(methods), methods);

  napi_value back;
  napi_create_object(env, &back);
  const napi_property_descriptor backMethods[] = { ELITESAND_SENDER_METHODS(sender_back) };
  napi_define_properties(env, back, ARRAYSIZE(backMethods), backMethods);
  napi_set_named_property(env, exports, "back", back);

  napi_add_env_cleanup_hook(env, cleanupAll, nullptr);
  return exports;
}

#undef ELITESAND_SENDER_METHODS

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
