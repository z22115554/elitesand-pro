# SPDX-License-Identifier: MPL-2.0
function(es_engine_test name)
  add_executable(${name} ${ARGN})
  target_link_libraries(${name} PRIVATE es_engine_core)
  target_include_directories(${name} PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}")
  target_compile_options(${name} PRIVATE ${ES_ENGINE_WARNINGS})
endfunction()

es_engine_test(es-mix-preview-tests test_mix_preview.cpp)
add_test(NAME engine-mix-preview COMMAND es-mix-preview-tests)
add_test(NAME engine-bridge-layout COMMAND ${CMAKE_COMMAND}
  "-DENGINE=$<TARGET_FILE:elitesand-vocal-engine>" -P "${CMAKE_CURRENT_SOURCE_DIR}/check_bridge_layout.cmake")

# 單次收音分流給耳機和直播。
es_engine_test(es-singalong-tests test_singalong.cpp)
add_test(NAME engine-singalong COMMAND es-singalong-tests)
option(ES_SINGALONG_PROBE "Build the isolated accompaniment/monitor lab" OFF)
if(ES_SINGALONG_PROBE)
  es_engine_test(es-singalong-probe singalong_probe.cpp)
  target_link_libraries(es-singalong-probe PRIVATE es_bridge_transport)
  if(WIN32)
    target_sources(es-singalong-probe PRIVATE singalong_wasapi.cpp)
    target_link_libraries(es-singalong-probe PRIVATE avrt winmm ole32 uuid)
  endif()
endif()

es_engine_test(es-engine-core-tests test_core.cpp)
target_link_libraries(es-engine-core-tests PRIVATE audio_lab_core)
add_test(NAME engine-core COMMAND es-engine-core-tests)

# 手動、靜音的硬體時序測試。使用本機已建置的 PortAudio，不下載、不進產品。
option(ES_DUPLEX_PROBE "Build the optional PortAudio duplex clock probe" OFF)
if(ES_DUPLEX_PROBE)
  find_path(ES_PORTAUDIO_INCLUDE_DIR portaudio.h)
  find_library(ES_PORTAUDIO_LIBRARY NAMES portaudio portaudio_x64 portaudio-2)
  if(NOT ES_PORTAUDIO_INCLUDE_DIR OR NOT ES_PORTAUDIO_LIBRARY)
    message(FATAL_ERROR "ES_DUPLEX_PROBE requires PortAudio headers and library")
  endif()
  es_engine_test(es-duplex-probe duplex_probe.cpp)
  target_include_directories(es-duplex-probe PRIVATE "${ES_PORTAUDIO_INCLUDE_DIR}")
  target_link_libraries(es-duplex-probe PRIVATE "${ES_PORTAUDIO_LIBRARY}")
endif()

es_engine_test(es-engine-drift-soak test_drift.cpp)
add_test(NAME engine-drift-soak-1h COMMAND es-engine-drift-soak)
set_tests_properties(engine-drift-soak-1h PROPERTIES TIMEOUT 3600)

es_engine_test(es-engine-fault-injection test_faults.cpp)
add_test(NAME engine-fault-injection COMMAND es-engine-fault-injection)
set_tests_properties(engine-fault-injection PROPERTIES TIMEOUT 1800)

# 即時路徑無配置／無鎖／無 I/O 的證明：需要 glibc，且不能和 sanitizer 同時用
if(ES_VOCAL_RT_GUARD_TESTS AND CMAKE_SYSTEM_NAME STREQUAL "Linux" AND NOT ES_SANITIZE)
  es_engine_test(es-engine-rt-guard test_rt_guard.cpp)
  target_link_libraries(es-engine-rt-guard PRIVATE es_device_miniaudio ${CMAKE_DL_LIBS})
  target_link_options(es-engine-rt-guard PRIVATE -rdynamic)
  add_test(NAME engine-rt-guard COMMAND es-engine-rt-guard)
endif()

es_engine_test(es-engine-protocol-fuzz test_fuzz.cpp)
add_test(NAME engine-protocol-fuzz COMMAND es-engine-protocol-fuzz)
set_tests_properties(engine-protocol-fuzz PROPERTIES TIMEOUT 1800)

es_engine_test(es-engine-thread-stress test_tsan.cpp)
add_test(NAME engine-thread-stress COMMAND es-engine-thread-stress)

# 試聽範例產生器（不是測試）
es_engine_test(es-vocal-render render_tool.cpp)

# L1＋L2 整合、監聽輸出、設定檔
es_engine_test(es-engine-integration test_integration.cpp)
add_test(NAME engine-integration COMMAND es-engine-integration)
set_tests_properties(engine-integration PROPERTIES TIMEOUT 3600)
