# SPDX-License-Identifier: GPL-2.0-or-later
# 只給 Linux 端對端測試用的假麥克風（不散布）：產生只由擷取時間決定的 timecode 訊號，
# 與引擎模擬裝置的 timecode 同一個公式，讓測試能量出兩條路徑的對齊、空白與重疊。
cmake_minimum_required(VERSION 3.16)
project(es-test-timecode-source LANGUAGES CXX)
find_package(libobs REQUIRED)
add_library(es-test-timecode-source MODULE test_source.cpp)
target_link_libraries(es-test-timecode-source PRIVATE OBS::libobs)
set_target_properties(es-test-timecode-source PROPERTIES PREFIX "")
target_compile_features(es-test-timecode-source PRIVATE cxx_std_17)
