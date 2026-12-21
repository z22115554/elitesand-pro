// SPDX-License-Identifier: MPL-2.0
// Lab 設定檔（JSON）的讀寫。只在控制執行緒使用。
// 寫入是原子的：先寫同資料夾的暫存檔再改名取代，寫到一半當掉也不會留下壞檔。
// 路徑一律是 UTF-8；Windows 上轉成寬字元再開檔，中文路徑可用。
#pragma once

#include <string>

#include "json.h"

namespace es { namespace engine {

constexpr int kLabSettingsVersion = 1;

bool readTextFile(const std::string& path, std::string& out, std::string& error, std::size_t maxBytes = 1u << 20);
bool writeFileAtomic(const std::string& path, const std::string& data, std::string& error);
bool loadLabSettings(const std::string& path, Json& out, std::string& error);
bool saveLabSettings(const std::string& path, const Json& settings, std::string& error);
// 執行檔所在的資料夾（含結尾分隔符；取不到時回傳空字串）
std::string executableDir();

}}  // namespace es::engine
