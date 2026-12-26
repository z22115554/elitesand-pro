# SPDX-License-Identifier: MPL-2.0
# 內建人聲效果器（L2）。由上一層的 CMakeLists.txt 以 add_subdirectory(dsp) 引入，
# 也可以單獨建置：cmake -S native/audio-engine/dsp -B build/dsp
cmake_minimum_required(VERSION 3.16)
if(NOT DEFINED PROJECT_NAME)
  project(ElitesandVocalDsp LANGUAGES CXX)
  include(CTest)
endif()

set(ES_DSP_SANITIZE "" CACHE STRING "address,undefined 或 thread；空字串 = 不開")
option(ES_DSP_WERROR "警告視為錯誤" OFF)
option(ES_DSP_DISABLE_FTZ "不開 FTZ／DAZ（在 x86 上模擬沒有 FTZ 的平台，用來測試明確的 denormal 歸零）" OFF)
if(ES_DSP_DISABLE_FTZ)
  add_compile_definitions(ES_DSP_DISABLE_FTZ=1)
endif()

set(ES_DSP_WARNINGS)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  set(ES_DSP_WARNINGS -Wall -Wextra -Wpedantic -Wshadow)
  # 即時程式庫本身另外開 -Wconversion（工具與測試裡大量的整數→浮點轉換不需要逐一標註）
  set(ES_DSP_LIB_WARNINGS -Wconversion -Wno-sign-conversion)
  if(ES_DSP_WERROR)
    list(APPEND ES_DSP_WARNINGS -Werror)
  endif()
elseif(MSVC)
  set(ES_DSP_WARNINGS /W4)
endif()

if(MSVC)
  add_compile_options(/utf-8)  # 原始碼是 UTF-8（單獨建置 dsp 時也要）
endif()

if(ES_DSP_SANITIZE)
  add_compile_options(-fsanitize=${ES_DSP_SANITIZE} -fno-omit-frame-pointer -g)
  add_link_options(-fsanitize=${ES_DSP_SANITIZE})
endif()

# MinGW 交叉編譯出的 Windows 執行檔靜態連結執行階段，複製到 Windows 上就能直接跑。
if(MINGW)
  add_link_options(-static)
endif()

# 第三方元件（單獨建置 dsp 時也要有；由上一層引入時已存在）
if(NOT TARGET es_signalsmith)
  add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../third_party" "${CMAKE_CURRENT_BINARY_DIR}/third_party")
endif()

# ---- 程式庫（即時處理用） ----
add_library(es_dsp STATIC
  high_pass.cpp
  gate.cpp
  compressor.cpp
  de_esser.cpp
  equalizer.cpp
  reverb.cpp
  limiter.cpp
  fft.cpp
  denoiser.cpp
  doubler.cpp
  saturation.cpp
  echo.cpp
  json.cpp
  preset.cpp
  chain.cpp
  tuner.cpp
)
target_include_directories(es_dsp PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_compile_features(es_dsp PUBLIC cxx_std_17)
# 程式庫本身以 C++20 編譯（Signalsmith Basics 需要）；對外標頭只用 C++17，使用端仍是 C++17。
set_target_properties(es_dsp PROPERTIES CXX_STANDARD 20 CXX_STANDARD_REQUIRED ON CXX_EXTENSIONS OFF)
target_link_libraries(es_dsp PRIVATE es_signalsmith es_airwindows)
target_compile_options(es_dsp PRIVATE ${ES_DSP_WARNINGS} ${ES_DSP_LIB_WARNINGS})
find_package(Threads REQUIRED)
target_link_libraries(es_dsp PUBLIC Threads::Threads)

# ---- 離線工具用（WAV 讀寫、響度量測、測試訊號） ----
add_library(es_dsp_tools STATIC
  tools/audio_file.cpp
  tools/loudness.cpp
  tools/signals.cpp
)
target_include_directories(es_dsp_tools PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/tools")
target_link_libraries(es_dsp_tools PUBLIC es_dsp)
target_compile_options(es_dsp_tools PRIVATE ${ES_DSP_WARNINGS})

add_executable(es-dsp-offline tools/offline.cpp)
target_link_libraries(es-dsp-offline PRIVATE es_dsp_tools)
target_compile_options(es-dsp-offline PRIVATE ${ES_DSP_WARNINGS})

add_executable(es-dsp-bench tools/bench.cpp)
target_link_libraries(es-dsp-bench PRIVATE es_dsp_tools)
target_compile_options(es-dsp-bench PRIVATE ${ES_DSP_WARNINGS})

# ---- 測試 ----
if(BUILD_TESTING)
  add_executable(es-dsp-tests
    tests/test_main.cpp
    tests/test_generic.cpp
    tests/test_filters.cpp
    tests/test_dynamics.cpp
    tests/test_reverb.cpp
    tests/test_limiter.cpp
    tests/test_denoiser.cpp
    tests/test_preset.cpp
    tests/test_new_effects.cpp
    tests/test_tuner.cpp
  )
  target_link_libraries(es-dsp-tests PRIVATE es_dsp_tools)
  target_compile_options(es-dsp-tests PRIVATE ${ES_DSP_WARNINGS})
  target_compile_definitions(es-dsp-tests PRIVATE ES_DSP_PRESET_DIR="${CMAKE_CURRENT_SOURCE_DIR}/presets")
  add_test(NAME es-dsp-tests COMMAND es-dsp-tests)

  # 攔截配置函式，證明 process 路徑不配置記憶體。sanitizer 會自己接管 malloc，所以只在一般建置跑。
  if(NOT ES_DSP_SANITIZE)
    add_executable(es-dsp-alloc-test tests/test_alloc.cpp)
    target_link_libraries(es-dsp-alloc-test PRIVATE es_dsp_tools)
    target_compile_definitions(es-dsp-alloc-test PRIVATE ES_DSP_PRESET_DIR="${CMAKE_CURRENT_SOURCE_DIR}/presets")
    if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
      target_link_options(es-dsp-alloc-test PRIVATE
        -Wl,--wrap=malloc -Wl,--wrap=calloc -Wl,--wrap=realloc -Wl,--wrap=free
        -Wl,--wrap=aligned_alloc -Wl,--wrap=posix_memalign)
      target_compile_definitions(es-dsp-alloc-test PRIVATE ES_DSP_WRAP_MALLOC=1)
    endif()
    add_test(NAME es-dsp-alloc-test COMMAND es-dsp-alloc-test)
  endif()

  # 跨執行緒參數交接（以 ES_DSP_SANITIZE=thread 建置時由 TSan 檢查資料競爭）。
  add_executable(es-dsp-thread-test tests/test_threads.cpp)
  target_link_libraries(es-dsp-thread-test PRIVATE es_dsp_tools)
  target_compile_definitions(es-dsp-thread-test PRIVATE ES_DSP_PRESET_DIR="${CMAKE_CURRENT_SOURCE_DIR}/presets")
  add_test(NAME es-dsp-thread-test COMMAND es-dsp-thread-test)
endif()
