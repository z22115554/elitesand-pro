// SPDX-License-Identifier: MPL-2.0
// 控制協定用的最小 JSON：解析（有深度、長度、數量上限，壞輸入只回錯誤不當掉）與輸出。
// 只在控制執行緒使用。
#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace es { namespace engine {

class Json {
 public:
  enum class Type { null, boolean, number, string, array, object };
  Json() = default;
  static Json makeNull() { return Json(); }
  static Json makeBool(bool b) { Json j; j.type_ = Type::boolean; j.b_ = b; return j; }
  static Json makeNumber(double d) { Json j; j.type_ = Type::number; j.n_ = d; return j; }
  static Json makeString(std::string s) { Json j; j.type_ = Type::string; j.s_ = std::move(s); return j; }
  static Json makeArray() { Json j; j.type_ = Type::array; return j; }
  static Json makeObject() { Json j; j.type_ = Type::object; return j; }

  Type type() const noexcept { return type_; }
  bool isNull() const noexcept { return type_ == Type::null; }
  bool isBool() const noexcept { return type_ == Type::boolean; }
  bool isNumber() const noexcept { return type_ == Type::number; }
  bool isString() const noexcept { return type_ == Type::string; }
  bool isArray() const noexcept { return type_ == Type::array; }
  bool isObject() const noexcept { return type_ == Type::object; }
  bool asBool() const noexcept { return b_; }
  double asNumber() const noexcept { return n_; }
  const std::string& asString() const noexcept { return s_; }
  const std::vector<Json>& items() const noexcept { return arr_; }
  const std::vector<std::pair<std::string, Json>>& members() const noexcept { return obj_; }

  // 物件：找不到回傳 nullptr（重複鍵取最後一個）
  const Json* get(const std::string& key) const noexcept;
  // 建構
  Json& set(const std::string& key, Json v);
  Json& set(const std::string& key, const char* v) { return set(key, makeString(v)); }
  Json& set(const std::string& key, const std::string& v) { return set(key, makeString(v)); }
  Json& set(const std::string& key, double v) { return set(key, makeNumber(v)); }
  Json& set(const std::string& key, int v) { return set(key, makeNumber(v)); }
  Json& set(const std::string& key, std::uint64_t v) { return set(key, makeNumber(static_cast<double>(v))); }
  Json& set(const std::string& key, bool v) { return set(key, makeBool(v)); }
  Json& push(Json v);

  std::string dump() const;
  void dumpTo(std::string& out) const;

 private:
  Type type_ = Type::null;
  bool b_ = false;
  double n_ = 0.0;
  std::string s_;
  std::vector<Json> arr_;
  std::vector<std::pair<std::string, Json>> obj_;
};

struct JsonLimits {
  std::size_t maxBytes = 65536;
  int maxDepth = 16;
  std::size_t maxItems = 4096;      // 整份文件的值總數
  std::size_t maxStringBytes = 4096;
};

bool parseJson(const std::string& text, Json& out, std::string& error, const JsonLimits& limits = {});

}}  // namespace es::engine
