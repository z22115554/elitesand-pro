# SPDX-License-Identifier: GPL-2.0-or-later
# Elitesand Vocal Bridge：OBS 音訊來源外掛。
# 以 OBS 官方外掛範本（obs-plugintemplate 3e7d7ac3b5342cd7d9b88890b9c70b472d1520fc）為基礎：
# cmake/、CMakePresets.json、buildspec.json、src/plugin-support.* 來自範本（GPL-2.0），
# Windows／macOS 會依 buildspec.json 下載固定版本的 OBS 原始碼與 obs-deps 並驗證 SHA-256。
# Linux 用系統的 libobs 開發檔（例如 Ubuntu 的 libobs-dev）。
cmake_minimum_required(VERSION 3.28...3.30)

include("${CMAKE_CURRENT_SOURCE_DIR}/cmake/common/bootstrap.cmake" NO_POLICY_SCOPE)

project(${_name} VERSION ${_version})

option(ENABLE_FRONTEND_API "Use obs-frontend-api for UI functionality" OFF)
option(ENABLE_QT "Use Qt functionality" OFF)

include(compilerconfig)
include(defaults)
include(helpers)

add_library(${CMAKE_PROJECT_NAME} MODULE)

find_package(libobs REQUIRED)
target_link_libraries(${CMAKE_PROJECT_NAME} PRIVATE OBS::libobs)
if(WIN32)
  find_package(obs-frontend-api REQUIRED)
  find_package(Qt6 REQUIRED COMPONENTS Network)
  target_sources(${CMAKE_PROJECT_NAME} PRIVATE src/scene-setup-win.cpp src/backing-filter.cpp)
  target_compile_definitions(${CMAKE_PROJECT_NAME} PRIVATE QT_NO_KEYWORDS NOMINMAX)
  target_link_libraries(${CMAKE_PROJECT_NAME} PRIVATE OBS::obs-frontend-api Qt6::Network ole32)
endif()

set(ES_BRIDGE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/..")
target_sources(
  ${CMAKE_PROJECT_NAME}
  PRIVATE src/plugin-main.cpp
          src/vocal-bridge-source.cpp
          ${ES_BRIDGE_DIR}/transport/bridge_transport.cpp
          ${ES_BRIDGE_DIR}/transport/shm_region_posix.cpp
          ${ES_BRIDGE_DIR}/transport/shm_region_win32.cpp
          ${ES_BRIDGE_DIR}/core/failover_mixer.cpp
          ${ES_BRIDGE_DIR}/core/raw_ring.cpp
)
target_include_directories(${CMAKE_PROJECT_NAME} PRIVATE "${ES_BRIDGE_DIR}")
target_compile_features(${CMAKE_PROJECT_NAME} PRIVATE cxx_std_17)
if(UNIX AND NOT APPLE)
  target_link_libraries(${CMAKE_PROJECT_NAME} PRIVATE rt)
endif()

set_target_properties_plugin(${CMAKE_PROJECT_NAME} PROPERTIES OUTPUT_NAME ${_name})
