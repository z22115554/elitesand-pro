# SPDX-License-Identifier: MPL-2.0
# 第三方元件（寬鬆授權，原始檔逐位元組照上游；版本、來源、SHA-256 見 third-party-licenses/<名稱>/SOURCE.txt）。
# 一律由我們自己的 CMake 直接編原始檔，不使用上游的建置系統，MSVC／MinGW／GCC／Clang 都一樣。
enable_language(C)

if(NOT TARGET es_libsamplerate)
  # libsamplerate 0.2.2（BSD-2-Clause）：重採樣與漂移補償的轉換核心
  add_library(es_libsamplerate STATIC
    libsamplerate/src/samplerate.c
    libsamplerate/src/src_sinc.c
    libsamplerate/src/src_linear.c
    libsamplerate/src/src_zoh.c)
  target_include_directories(es_libsamplerate
    PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/libsamplerate/include"
    PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/libsamplerate/config")
  target_compile_definitions(es_libsamplerate PRIVATE HAVE_CONFIG_H=1)
  if(MSVC)
    target_compile_definitions(es_libsamplerate PRIVATE _CRT_SECURE_NO_WARNINGS)
    target_compile_options(es_libsamplerate PRIVATE /W0)
  else()
    target_compile_options(es_libsamplerate PRIVATE -w)
    find_library(ES_LIBM m)
    if(ES_LIBM)
      target_link_libraries(es_libsamplerate PUBLIC ${ES_LIBM})
    endif()
  endif()
  set_target_properties(es_libsamplerate PROPERTIES POSITION_INDEPENDENT_CODE ON)
endif()

if(NOT TARGET es_signalsmith)
  # Signalsmith Basics 1.1.0 ＋ Signalsmith DSP 1.7.0（MIT，純標頭）：殘響、加倍（chorus）、飽和（crunch）
  # 需要 C++20；只有 dsp/ 裡引入它們的 .cpp 檔以 C++20 編譯（es_dsp 的 CXX_STANDARD），對外標頭維持 C++17。
  add_library(es_signalsmith INTERFACE)
  target_include_directories(es_signalsmith SYSTEM INTERFACE
    "${CMAKE_CURRENT_SOURCE_DIR}/signalsmith-basics/include"
    "${CMAKE_CURRENT_SOURCE_DIR}/signalsmith-basics/modules/dsp/include")
endif()

if(NOT TARGET es_airwindows)
  # airwindows（MIT）：只帶用到的外掛原始檔；由 dsp/ 的轉接檔在命名空間內 #include 編譯
  add_library(es_airwindows INTERFACE)
  target_include_directories(es_airwindows SYSTEM INTERFACE "${CMAKE_CURRENT_SOURCE_DIR}/airwindows")
endif()
