// SPDX-License-Identifier: MPL-2.0
// 讓 airwindows 的外掛原始檔不需要 VST2 SDK 就能編譯的最小替身（本專案自寫，不含任何 VST SDK 程式碼）。
// 只提供那些原始檔用到的型別、常數與成員函式；取樣率由轉接層直接設定。
// 只在 dsp/echo.cpp 這類轉接檔裡、於 airwindows 原始檔之前引入。
#pragma once
#ifndef _USE_MATH_DEFINES
#define _USE_MATH_DEFINES 1  // MSVC：<cmath> 才會提供 M_PI
#endif
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <math.h>
#include <set>
#include <stdint.h>
#include <stdlib.h>
#include <string>
#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define __audioeffect__ 1
typedef int32_t VstInt32;
typedef void* audioMasterCallback;
enum VstPlugCategory { kPlugCategEffect = 1 };
enum { kVstMaxProgNameLen = 24, kVstMaxParamStrLen = 8, kVstMaxVendorStrLen = 64, kVstMaxProductStrLen = 64,
       kVstMaxEffectNameLen = 32 };

class AudioEffect {};
class AudioEffectX : public AudioEffect {
 public:
  AudioEffectX(audioMasterCallback, VstInt32, VstInt32) {}
  virtual ~AudioEffectX() {}
  double esSampleRate = 48000.0;  // 轉接層設定
  float getSampleRate() { return static_cast<float>(esSampleRate); }
  void setNumInputs(VstInt32) {}
  void setNumOutputs(VstInt32) {}
  void setUniqueID(VstInt32) {}
  void canProcessReplacing(bool = true) {}
  void canDoubleReplacing(bool = true) {}
  void programsAreChunks(bool = true) {}
  static void vst_strncpy(char* d, const char* s, int n) {
    std::strncpy(d, s, static_cast<std::size_t>(n));
    d[n] = 0;
  }
  static void float2string(float v, char* t, int n) {
    char buf[32];
    std::snprintf(buf, sizeof buf, "%.4g", static_cast<double>(v));
    vst_strncpy(t, buf, n);
  }
};
