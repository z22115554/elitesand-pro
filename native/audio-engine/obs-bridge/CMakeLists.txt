# SPDX-License-Identifier: MPL-2.0
# 人聲橋接：引擎 → 共享記憶體 → OBS 外掛。
#  - es_bridge_transport：共享記憶體版面與兩端（引擎、外掛都用）。MPL-2.0。
#  - es_bridge_core：外掛端的對齊、交叉淡化與備援狀態機（不依賴 libobs）。MPL-2.0。
#  - plugin/：OBS 外掛本體（GPL-2.0-or-later），用 OBS 官方外掛範本的 CMake，另外建置，不在這裡。
add_library(es_bridge_transport STATIC transport/bridge_transport.cpp transport/shm_region_posix.cpp
                                       transport/shm_region_win32.cpp)
target_include_directories(es_bridge_transport PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_compile_features(es_bridge_transport PUBLIC cxx_std_17)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(es_bridge_transport PRIVATE -Wall -Wextra -Wpedantic -Wshadow)
endif()
if(NOT WIN32 AND NOT APPLE)
  target_link_libraries(es_bridge_transport PUBLIC rt)
endif()
set_target_properties(es_bridge_transport PROPERTIES POSITION_INDEPENDENT_CODE ON)

add_library(es_bridge_core STATIC core/failover_mixer.cpp core/raw_ring.cpp)
target_link_libraries(es_bridge_core PUBLIC es_bridge_transport)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(es_bridge_core PRIVATE -Wall -Wextra -Wpedantic -Wshadow)
endif()
set_target_properties(es_bridge_core PROPERTIES POSITION_INDEPENDENT_CODE ON)
find_package(Threads REQUIRED)
target_link_libraries(es_bridge_core PUBLIC Threads::Threads)

# 引擎的「送給 OBS」輸出後端（包住引擎既有的裝置後端）
if(TARGET es_engine_core)
  add_library(es_bridge_engine_output STATIC engine_output/bridge_backend.cpp)
  target_link_libraries(es_bridge_engine_output PUBLIC es_engine_core es_bridge_transport)
  if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(es_bridge_engine_output PRIVATE -Wall -Wextra -Wpedantic -Wshadow)
  endif()
  if(WIN32)
    target_sources(es_bridge_engine_output PRIVATE engine_output/exclusive_route.cpp ../engine/exclusive_device.cpp)
    target_link_libraries(es_bridge_engine_output PUBLIC avrt winmm crypt32 ole32 uuid)
    if(ES_SINGALONG_PROBE AND BUILD_TESTING)
      target_compile_definitions(es_bridge_engine_output PUBLIC ES_SINGALONG_PROBE=1)
    endif()
  endif()
endif()

if(BUILD_TESTING)
  add_executable(es-bridge-tests tests/test_bridge.cpp)
  target_link_libraries(es-bridge-tests PRIVATE es_bridge_core)
  add_test(NAME bridge-transport-and-failover COMMAND es-bridge-tests)
  set_tests_properties(bridge-transport-and-failover PROPERTIES TIMEOUT 1800)
endif()

# 診斷工具：不開 OBS 檢查共享記憶體裡有沒有聲音（擁有者真機驗證也會用到）
add_executable(elitesand-bridge-probe tools/bridge_probe.cpp)
target_link_libraries(elitesand-bridge-probe PRIVATE es_bridge_transport)
if(MINGW)
  target_link_options(elitesand-bridge-probe PRIVATE -static -static-libgcc -static-libstdc++)
endif()
