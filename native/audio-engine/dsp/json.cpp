// SPDX-License-Identifier: MPL-2.0
#include "json.h"

#include <charconv>
#include <cmath>
#include <cstdint>

namespace es { namespace dsp { namespace json {

const Value* Value::find(const std::string& key) const {
    if (type != Type::Object) return nullptr;
    for (const auto& kv : object)
        if (kv.first == key) return &kv.second;
    return nullptr;
}

Value makeNumber(double d) { Value v; v.type = Value::Type::Number; v.number = d; return v; }
Value makeBool(bool b) { Value v; v.type = Value::Type::Bool; v.boolean = b; return v; }
Value makeString(std::string s) { Value v; v.type = Value::Type::String; v.string = std::move(s); return v; }
Value makeArray() { Value v; v.type = Value::Type::Array; return v; }
Value makeObject() { Value v; v.type = Value::Type::Object; return v; }

namespace {

class Parser {
public:
    explicit Parser(const std::string& t) : s_(t) {}

    bool run(Value& out, std::string& err) {
        skipWs();
        if (!parseValue(out, 0)) { err = where() + error_; return false; }
        skipWs();
        if (pos_ != s_.size()) { error_ = "JSON 結束後還有多餘的內容"; err = where() + error_; return false; }
        return true;
    }

private:
    std::string where() const {
        int line = 1, col = 1;
        for (std::size_t i = 0; i < pos_ && i < s_.size(); ++i) {
            if (s_[i] == '\n') { ++line; col = 1; }
            else if ((static_cast<unsigned char>(s_[i]) & 0xC0) != 0x80) ++col;
        }
        return "第 " + std::to_string(line) + " 行第 " + std::to_string(col) + " 欄：";
    }
    bool fail(const char* msg) { error_ = msg; return false; }
    void skipWs() {
        while (pos_ < s_.size() && (s_[pos_] == ' ' || s_[pos_] == '\t' || s_[pos_] == '\n' || s_[pos_] == '\r')) ++pos_;
    }
    bool literal(const char* word) {
        std::size_t n = 0;
        while (word[n]) ++n;
        if (s_.compare(pos_, n, word) != 0) return fail("無法辨識的值");
        pos_ += n;
        return true;
    }

    bool parseValue(Value& v, int depth) {
        if (depth > kMaxDepth) return fail("巢狀層數超過上限");
        if (pos_ >= s_.size()) return fail("內容提早結束");
        const char c = s_[pos_];
        switch (c) {
            case '{': return parseObject(v, depth);
            case '[': return parseArray(v, depth);
            case '"': v.type = Value::Type::String; return parseString(v.string);
            case 't': v = makeBool(true); return literal("true");
            case 'f': v = makeBool(false); return literal("false");
            case 'n': v = Value{}; return literal("null");
            default:
                if (c == '-' || (c >= '0' && c <= '9')) return parseNumber(v);
                return fail("無法辨識的值");
        }
    }

    bool parseObject(Value& v, int depth) {
        v = makeObject();
        ++pos_;
        skipWs();
        if (pos_ < s_.size() && s_[pos_] == '}') { ++pos_; return true; }
        while (true) {
            skipWs();
            if (pos_ >= s_.size() || s_[pos_] != '"') return fail("物件的鍵必須是字串");
            std::string key;
            if (!parseString(key)) return false;
            for (const auto& kv : v.object)
                if (kv.first == key) return fail("物件裡有重複的鍵");
            skipWs();
            if (pos_ >= s_.size() || s_[pos_] != ':') return fail("鍵後面缺少冒號");
            ++pos_;
            skipWs();
            Value child;
            if (!parseValue(child, depth + 1)) return false;
            v.object.emplace_back(std::move(key), std::move(child));
            if (v.object.size() > 4096) return fail("物件的鍵太多");
            skipWs();
            if (pos_ >= s_.size()) return fail("物件沒有結束");
            if (s_[pos_] == ',') { ++pos_; continue; }
            if (s_[pos_] == '}') { ++pos_; return true; }
            return fail("物件裡缺少逗號或右大括號");
        }
    }

    bool parseArray(Value& v, int depth) {
        v = makeArray();
        ++pos_;
        skipWs();
        if (pos_ < s_.size() && s_[pos_] == ']') { ++pos_; return true; }
        while (true) {
            skipWs();
            Value child;
            if (!parseValue(child, depth + 1)) return false;
            v.array.push_back(std::move(child));
            if (v.array.size() > 65536) return fail("陣列元素太多");
            skipWs();
            if (pos_ >= s_.size()) return fail("陣列沒有結束");
            if (s_[pos_] == ',') { ++pos_; continue; }
            if (s_[pos_] == ']') { ++pos_; return true; }
            return fail("陣列裡缺少逗號或右中括號");
        }
    }

    static void appendUtf8(std::string& out, std::uint32_t cp) {
        if (cp < 0x80) out += static_cast<char>(cp);
        else if (cp < 0x800) { out += static_cast<char>(0xC0 | (cp >> 6)); out += static_cast<char>(0x80 | (cp & 0x3F)); }
        else if (cp < 0x10000) {
            out += static_cast<char>(0xE0 | (cp >> 12));
            out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        } else {
            out += static_cast<char>(0xF0 | (cp >> 18));
            out += static_cast<char>(0x80 | ((cp >> 12) & 0x3F));
            out += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (cp & 0x3F));
        }
    }

    bool hex4(std::uint32_t& out) {
        if (pos_ + 4 > s_.size()) return fail("\\u 跳脫不完整");
        out = 0;
        for (int i = 0; i < 4; ++i) {
            const char h = s_[pos_++];
            out <<= 4;
            if (h >= '0' && h <= '9') out |= static_cast<std::uint32_t>(h - '0');
            else if (h >= 'a' && h <= 'f') out |= static_cast<std::uint32_t>(h - 'a' + 10);
            else if (h >= 'A' && h <= 'F') out |= static_cast<std::uint32_t>(h - 'A' + 10);
            else return fail("\\u 跳脫含非十六進位字元");
        }
        return true;
    }

    bool parseString(std::string& out) {
        ++pos_;  // 開頭的引號
        out.clear();
        while (true) {
            if (pos_ >= s_.size()) return fail("字串沒有結束");
            const unsigned char c = static_cast<unsigned char>(s_[pos_]);
            if (c == '"') { ++pos_; return true; }
            if (c < 0x20) return fail("字串含未跳脫的控制字元");
            if (c == '\\') {
                ++pos_;
                if (pos_ >= s_.size()) return fail("跳脫不完整");
                const char e = s_[pos_++];
                switch (e) {
                    case '"': out += '"'; break;
                    case '\\': out += '\\'; break;
                    case '/': out += '/'; break;
                    case 'b': out += '\b'; break;
                    case 'f': out += '\f'; break;
                    case 'n': out += '\n'; break;
                    case 'r': out += '\r'; break;
                    case 't': out += '\t'; break;
                    case 'u': {
                        std::uint32_t cp;
                        if (!hex4(cp)) return false;
                        if (cp >= 0xD800 && cp <= 0xDBFF) {
                            if (pos_ + 2 > s_.size() || s_[pos_] != '\\' || s_[pos_ + 1] != 'u') return fail("缺少低位代理");
                            pos_ += 2;
                            std::uint32_t lo;
                            if (!hex4(lo)) return false;
                            if (lo < 0xDC00 || lo > 0xDFFF) return fail("低位代理不正確");
                            cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                        } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
                            return fail("單獨的低位代理");
                        }
                        appendUtf8(out, cp);
                        break;
                    }
                    default: return fail("不認得的跳脫字元");
                }
                continue;
            }
            // 驗證 UTF-8
            int len = 0;
            std::uint32_t cp = 0;
            if (c < 0x80) { len = 1; cp = c; }
            else if ((c & 0xE0) == 0xC0) { len = 2; cp = c & 0x1F; }
            else if ((c & 0xF0) == 0xE0) { len = 3; cp = c & 0x0F; }
            else if ((c & 0xF8) == 0xF0) { len = 4; cp = c & 0x07; }
            else return fail("字串不是有效的 UTF-8");
            if (pos_ + static_cast<std::size_t>(len) > s_.size()) return fail("字串不是有效的 UTF-8");
            for (int i = 1; i < len; ++i) {
                const unsigned char cc = static_cast<unsigned char>(s_[pos_ + static_cast<std::size_t>(i)]);
                if ((cc & 0xC0) != 0x80) return fail("字串不是有效的 UTF-8");
                cp = (cp << 6) | (cc & 0x3F);
            }
            if ((len == 2 && cp < 0x80) || (len == 3 && cp < 0x800) || (len == 4 && (cp < 0x10000 || cp > 0x10FFFF)) ||
                (cp >= 0xD800 && cp <= 0xDFFF))
                return fail("字串不是有效的 UTF-8");
            out.append(s_, pos_, static_cast<std::size_t>(len));
            pos_ += static_cast<std::size_t>(len);
        }
    }

    bool parseNumber(Value& v) {
        const std::size_t start = pos_;
        if (s_[pos_] == '-') ++pos_;
        if (pos_ >= s_.size()) return fail("數字不完整");
        if (s_[pos_] == '0') ++pos_;
        else if (s_[pos_] >= '1' && s_[pos_] <= '9') { while (pos_ < s_.size() && s_[pos_] >= '0' && s_[pos_] <= '9') ++pos_; }
        else return fail("數字格式不正確");
        if (pos_ < s_.size() && s_[pos_] == '.') {
            ++pos_;
            if (pos_ >= s_.size() || s_[pos_] < '0' || s_[pos_] > '9') return fail("小數點後缺少數字");
            while (pos_ < s_.size() && s_[pos_] >= '0' && s_[pos_] <= '9') ++pos_;
        }
        if (pos_ < s_.size() && (s_[pos_] == 'e' || s_[pos_] == 'E')) {
            ++pos_;
            if (pos_ < s_.size() && (s_[pos_] == '+' || s_[pos_] == '-')) ++pos_;
            if (pos_ >= s_.size() || s_[pos_] < '0' || s_[pos_] > '9') return fail("指數缺少數字");
            while (pos_ < s_.size() && s_[pos_] >= '0' && s_[pos_] <= '9') ++pos_;
        }
        double d = 0.0;
        const auto r = std::from_chars(s_.data() + start, s_.data() + pos_, d);
        if (r.ec != std::errc() || r.ptr != s_.data() + pos_ || !std::isfinite(d)) return fail("數字超出範圍");
        v = makeNumber(d);
        return true;
    }

    const std::string& s_;
    std::size_t pos_ = 0;
    std::string error_;
};

void escapeString(std::string& out, const std::string& s) {
    out += '"';
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    static const char* hex = "0123456789abcdef";
                    out += "\\u00";
                    out += hex[c >> 4];
                    out += hex[c & 15];
                } else {
                    out += static_cast<char>(c);
                }
        }
    }
    out += '"';
}

void write(std::string& out, const Value& v, int indent, int level) {
    auto nl = [&](int lv) {
        if (indent <= 0) return;
        out += '\n';
        out.append(static_cast<std::size_t>(indent * lv), ' ');
    };
    switch (v.type) {
        case Value::Type::Null: out += "null"; break;
        case Value::Type::Bool: out += v.boolean ? "true" : "false"; break;
        case Value::Type::Number: {
            char buf[64];
            const double d = std::isfinite(v.number) ? v.number : 0.0;
            const auto r = std::to_chars(buf, buf + sizeof(buf), d);
            out.append(buf, r.ptr);
            break;
        }
        case Value::Type::String: escapeString(out, v.string); break;
        case Value::Type::Array: {
            out += '[';
            for (std::size_t i = 0; i < v.array.size(); ++i) {
                if (i) out += ',';
                nl(level + 1);
                write(out, v.array[i], indent, level + 1);
            }
            if (!v.array.empty()) nl(level);
            out += ']';
            break;
        }
        case Value::Type::Object: {
            out += '{';
            for (std::size_t i = 0; i < v.object.size(); ++i) {
                if (i) out += ',';
                nl(level + 1);
                escapeString(out, v.object[i].first);
                out += indent > 0 ? ": " : ":";
                write(out, v.object[i].second, indent, level + 1);
            }
            if (!v.object.empty()) nl(level);
            out += '}';
            break;
        }
    }
}

}  // namespace

ParseResult parse(const std::string& text) {
    ParseResult r;
    if (text.size() > kMaxInputBytes) {
        r.error = "檔案超過 1 MiB 上限";
        return r;
    }
    std::string body = text;
    if (body.size() >= 3 && static_cast<unsigned char>(body[0]) == 0xEF && static_cast<unsigned char>(body[1]) == 0xBB &&
        static_cast<unsigned char>(body[2]) == 0xBF)
        body.erase(0, 3);  // 容許 UTF-8 BOM
    Parser p(body);
    r.ok = p.run(r.value, r.error);
    return r;
}

std::string serialize(const Value& v, int indent) {
    std::string out;
    write(out, v, indent, 0);
    if (indent > 0) out += '\n';
    return out;
}

}}}  // namespace es::dsp::json
