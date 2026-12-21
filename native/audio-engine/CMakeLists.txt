# SPDX-License-Identifier: MPL-2.0
cmake_minimum_required(VERSION 3.16)
project(ElitesandAudioLab LANGUAGES CXX)

# 原始碼是 UTF-8（無 BOM）。MSVC 預設用系統字碼頁讀檔（繁中 Windows 是 950），
# 中文字串會被讀壞而編譯失敗；只對 MSVC 指定 /utf-8，其他編譯器不受影響。
if(MSVC)
  add_compile_options(/utf-8)
  # A garbled /showIncludes prefix makes Ninja silently reuse objects with
  # stale class layouts. A clean build is safe, incremental builds are not.
  if(CMAKE_GENERATOR MATCHES "^Ninja" AND CMAKE_CL_SHOWINCLUDES_PREFIX MATCHES "[?]")
    message(WARNING "MSVC /showIncludes prefix is corrupted. Use cmake --build <dir> --clean-first. "
      "For incremental builds, configure in a fresh directory using the compiler's console code page "
      "(e.g. chcp 950 for zh-TW), then verify headers with ninja -t deps.")
  endif()
endif()

add_library(audio_lab_core STATIC mixer.cpp)
target_include_directories(audio_lab_core PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_compile_features(audio_lab_core PUBLIC cxx_std_17)

add_executable(elitesand-audio-lab main.cpp wav.cpp)
target_link_libraries(elitesand-audio-lab PRIVATE audio_lab_core)
if(MINGW)
  target_link_options(elitesand-audio-lab PRIVATE -municode)
endif()

include(CTest)
if(BUILD_TESTING)
  add_executable(audio-lab-tests tests.cpp)
  target_link_libraries(audio-lab-tests PRIVATE audio_lab_core)
  add_test(NAME audio-lab-mixer COMMAND audio-lab-tests)
endif()

# 第三方元件（寬鬆授權；見 third_party/CMakeLists.txt）
add_subdirectory(third_party)
# L1 人聲引擎（audio-lab/l1-vocal-engine）
add_subdirectory(engine)
# L2 內建人聲效果器（audio-lab/l2-vocal-dsp）
add_subdirectory(dsp)
# 人聲橋接：引擎送給 OBS 的共享記憶體與外掛端備援核心（audio-lab/obs-bridge）
add_subdirectory(obs-bridge)
