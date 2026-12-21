// SPDX-License-Identifier: MPL-2.0
// miniaudio 的實作單元（miniaudio 本身為 MIT-0／Unlicense，見 third-party-licenses/miniaudio/）。
// 只保留裝置 I/O：關掉解碼、編碼、節點圖、資源管理與高階 engine。
#define MINIAUDIO_IMPLEMENTATION
#define MA_NO_DECODING
#define MA_NO_ENCODING
#define MA_NO_GENERATION
#define MA_NO_RESOURCE_MANAGER
#define MA_NO_NODE_GRAPH
#define MA_NO_ENGINE
#if defined(_WIN32)
#define MA_ENABLE_ONLY_SPECIFIC_BACKENDS
#define MA_ENABLE_WASAPI
#define MA_ENABLE_NULL
#endif
#include "../third_party/miniaudio/miniaudio.h"
