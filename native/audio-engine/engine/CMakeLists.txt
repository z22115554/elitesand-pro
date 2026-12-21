# SPDX-License-Identifier: MPL-2.0
# L1 人聲引擎（Elitesand Audio Lab）。與產品隔離：不被 Electron 打包、不被 npm 指令引用。
option(ES_VOCAL_RT_GUARD_TESTS "Build the real-time allocation/lock guard test (Linux glibc only)" ON)

set(ES_ENGINE_WARNINGS)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  set(ES_ENGINE_WARNINGS -Wall -Wextra -Wpedantic -Wshadow)
endif()

# 內建預設組（L2 的 dsp/presets/*.json）在建置時嵌進執行檔，引擎不必另外帶檔案
set(ES_PRESET_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../dsp/presets")
set(ES_PRESET_HDR "${CMAKE_CURRENT_BINARY_DIR}/generated/es_presets_embedded.h")
set(_es_hdr "// 由 CMake 產生，不要手改。來源：native/audio-engine/dsp/presets/\n#pragma once\n")
foreach(_p speech singing singing_heavy_reverb)
  file(READ "${ES_PRESET_DIR}/${_p}.json" _txt)
  string(MAKE_C_IDENTIFIER "${_p}" _id)
  string(REPLACE "_" ";" _parts "${_id}")
  set(_name "")
  foreach(_w IN LISTS _parts)
    string(SUBSTRING "${_w}" 0 1 _f)
    string(TOUPPER "${_f}" _f)
    string(SUBSTRING "${_w}" 1 -1 _r)
    string(APPEND _name "${_f}${_r}")
  endforeach()
  string(APPEND _es_hdr "static const char* const kPreset${_name} = R\"ESPRESET(${_txt})ESPRESET\";\n")
endforeach()
file(GENERATE OUTPUT "${ES_PRESET_HDR}" CONTENT "${_es_hdr}")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
  "${ES_PRESET_DIR}/speech.json" "${ES_PRESET_DIR}/singing.json" "${ES_PRESET_DIR}/singing_heavy_reverb.json")

# 純 C++17 核心（不依賴任何音訊框架）；效果器來自 L2 的 es_dsp
add_library(es_engine_core STATIC
  processors.cpp chain.cpp resampler.cpp drift.cpp engine.cpp session.cpp singalong.cpp mix_preview.cpp
  fx_host.cpp fx_state.cpp lab_settings.cpp
  json.cpp protocol.cpp wav_io.cpp device_sim.cpp)
target_include_directories(es_engine_core PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/generated")
target_compile_features(es_engine_core PUBLIC cxx_std_17)
target_compile_options(es_engine_core PRIVATE ${ES_ENGINE_WARNINGS})
find_package(Threads REQUIRED)
target_link_libraries(es_engine_core PUBLIC Threads::Threads es_dsp es_libsamplerate)

# miniaudio 裝置後端（第一個實體後端）
add_library(es_device_miniaudio STATIC device_miniaudio.cpp win_probe.cpp miniaudio_impl.cpp)
target_link_libraries(es_device_miniaudio PUBLIC es_engine_core)
target_compile_options(es_device_miniaudio PRIVATE $<$<CXX_COMPILER_ID:GNU,Clang>:-w>)
if(WIN32)
  target_link_libraries(es_device_miniaudio PUBLIC ole32 uuid)
else()
  target_link_libraries(es_device_miniaudio PUBLIC ${CMAKE_DL_LIBS} m)
endif()

add_executable(elitesand-vocal-engine main_engine.cpp)
target_link_libraries(elitesand-vocal-engine PRIVATE es_device_miniaudio)
# 「送給 OBS」輸出後端（native/audio-engine/obs-bridge/；--output obs-bridge 才會用到）
target_link_libraries(elitesand-vocal-engine PRIVATE es_bridge_engine_output)
target_compile_options(elitesand-vocal-engine PRIVATE ${ES_ENGINE_WARNINGS})

add_executable(elitesand-vocal-check check_tool.cpp)
target_link_libraries(elitesand-vocal-check PRIVATE es_device_miniaudio)
target_compile_options(elitesand-vocal-check PRIVATE ${ES_ENGINE_WARNINGS})

if(MINGW)
  foreach(t elitesand-vocal-engine elitesand-vocal-check)
    target_link_options(${t} PRIVATE -static -static-libgcc -static-libstdc++)
  endforeach()
endif()

if(BUILD_TESTING)
  add_subdirectory(tests)
endif()
