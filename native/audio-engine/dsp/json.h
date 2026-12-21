// SPDX-License-Identifier: MPL-2.0
// 嚴格的小型 JSON 讀寫（RFC 8259）。只在非即時執行緒使用。
// 限制：輸入最多 1 MiB、巢狀最多 32 層、重複的鍵視為錯誤、不接受註解與結尾逗號。
#pragma once

#include <cstddef>
#include <map>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace es { namespace dsp { namespace json {

struct Value {
    enum class Type { Null, Bool, Number, String, Array, Object };
    Type type = Type::Null;
    bool boolean = false;
    double number = 0.0;
    std::string string;
    std::vector<Value> array;
    std::vector<std::pair<std::string, Value>> object;  // 保留順序

    bool isNull() const { return type == Type::Null; }
    bool isBool() const { return type == Type::Bool; }
    bool isNumber() const { return type == Type::Number; }
    bool isString() const { return type == Type::String; }
    bool isArray() const { return type == Type::Array; }
    bool isObject() const { return type == Type::Object; }
    const Value* find(const std::string& key) const;
};

struct ParseResult {
    bool ok = false;
    Value value;
    std::string error;  // 失敗時：「第 L 行第 C 欄：原因」
};

constexpr std::size_t kMaxInputBytes = 1u << 20;
constexpr int kMaxDepth = 32;

ParseResult parse(const std::string& text);
std::string serialize(const Value& v, int indent = 2);

Value makeNumber(double d);
Value makeBool(bool b);
Value makeString(std::string s);
Value makeArray();
Value makeObject();

}}}  // namespace es::dsp::json
