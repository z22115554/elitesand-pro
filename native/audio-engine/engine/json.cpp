// SPDX-License-Identifier: MPL-2.0
#include "json.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace es { namespace engine {

const Json* Json::get(const std::string& key) const noexcept {
  if (type_ != Type::object) return nullptr;
  for (auto it = obj_.rbegin(); it != obj_.rend(); ++it)
    if (it->first == key) return &it->second;
  return nullptr;
}

Json& Json::set(const std::string& key, Json v) {
  if (type_ != Type::object) {
    *this = makeObject();
  }
  for (auto& kv : obj_)
    if (kv.first == key) {
      kv.second = std::move(v);
      return *this;
    }
  obj_.emplace_back(key, std::move(v));
  return *this;
}

Json& Json::push(Json v) {
  if (type_ != Type::array) *this = makeArray();
  arr_.push_back(std::move(v));
  return *this;
}

namespace {

void dumpString(const std::string& s, std::string& out) {
  out.push_back('"');
  for (unsigned char c : s) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char b[8];
          std::snprintf(b, sizeof b, "\\u%04x", c);
          out += b;
        } else {
          out.push_back(static_cast<char>(c));
        }
    }
  }
  out.push_back('"');
}

class Parser {
 public:
  Parser(const std::string& t, const JsonLimits& l) : t_(t), l_(l) {}
  bool parse(Json& out, std::string& err) {
    if (t_.size() > l_.maxBytes) return fail(err, "message too long");
    skipWs();
    if (!value(out, 0, err)) return false;
    skipWs();
    if (p_ != t_.size()) return fail(err, "trailing characters");
    return true;
  }

 private:
  bool fail(std::string& err, const char* m) {
    err = m;
    return false;
  }
  void skipWs() {
    while (p_ < t_.size() && (t_[p_] == ' ' || t_[p_] == '\t' || t_[p_] == '\r' || t_[p_] == '\n')) ++p_;
  }
  bool lit(const char* s) {
    const std::size_t n = std::strlen(s);
    if (t_.compare(p_, n, s) == 0) {
      p_ += n;
      return true;
    }
    return false;
  }
  bool value(Json& out, int depth, std::string& err) {
    if (depth > l_.maxDepth) return fail(err, "nesting too deep");
    if (++items_ > l_.maxItems) return fail(err, "too many values");
    if (p_ >= t_.size()) return fail(err, "unexpected end");
    const char c = t_[p_];
    if (c == '{') return object(out, depth, err);
    if (c == '[') return array(out, depth, err);
    if (c == '"') {
      std::string s;
      if (!string(s, err)) return false;
      out = Json::makeString(std::move(s));
      return true;
    }
    if (lit("true")) { out = Json::makeBool(true); return true; }
    if (lit("false")) { out = Json::makeBool(false); return true; }
    if (lit("null")) { out = Json::makeNull(); return true; }
    if (c == '-' || (c >= '0' && c <= '9')) return number(out, err);
    return fail(err, "unexpected character");
  }
  bool number(Json& out, std::string& err) {
    const std::size_t start = p_;
    if (t_[p_] == '-') ++p_;
    auto digits = [&] {
      const std::size_t s = p_;
      while (p_ < t_.size() && t_[p_] >= '0' && t_[p_] <= '9') ++p_;
      return p_ > s;
    };
    if (p_ < t_.size() && t_[p_] == '0') ++p_;
    else if (!digits()) return fail(err, "bad number");
    if (p_ < t_.size() && t_[p_] == '.') {
      ++p_;
      if (!digits()) return fail(err, "bad number");
    }
    if (p_ < t_.size() && (t_[p_] == 'e' || t_[p_] == 'E')) {
      ++p_;
      if (p_ < t_.size() && (t_[p_] == '+' || t_[p_] == '-')) ++p_;
      if (!digits()) return fail(err, "bad number");
    }
    if (p_ - start > 64) return fail(err, "number too long");
    const std::string tok = t_.substr(start, p_ - start);
    const double d = std::strtod(tok.c_str(), nullptr);
    if (!std::isfinite(d)) return fail(err, "number out of range");
    out = Json::makeNumber(d);
    return true;
  }
  static void appendUtf8(std::string& s, std::uint32_t cp) {
    if (cp < 0x80) s.push_back(static_cast<char>(cp));
    else if (cp < 0x800) {
      s.push_back(static_cast<char>(0xC0 | (cp >> 6)));
      s.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    } else if (cp < 0x10000) {
      s.push_back(static_cast<char>(0xE0 | (cp >> 12)));
      s.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
      s.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    } else {
      s.push_back(static_cast<char>(0xF0 | (cp >> 18)));
      s.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
      s.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
      s.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    }
  }
  bool hex4(std::uint32_t& v) {
    if (p_ + 4 > t_.size()) return false;
    v = 0;
    for (int i = 0; i < 4; ++i) {
      const char c = t_[p_++];
      v <<= 4;
      if (c >= '0' && c <= '9') v |= static_cast<std::uint32_t>(c - '0');
      else if (c >= 'a' && c <= 'f') v |= static_cast<std::uint32_t>(c - 'a' + 10);
      else if (c >= 'A' && c <= 'F') v |= static_cast<std::uint32_t>(c - 'A' + 10);
      else return false;
    }
    return true;
  }
  bool string(std::string& s, std::string& err) {
    ++p_;  // 開頭的引號
    while (true) {
      if (p_ >= t_.size()) return fail(err, "unterminated string");
      if (s.size() > l_.maxStringBytes) return fail(err, "string too long");
      const unsigned char c = static_cast<unsigned char>(t_[p_++]);
      if (c == '"') return true;
      if (c < 0x20) return fail(err, "control character in string");
      if (c != '\\') {
        s.push_back(static_cast<char>(c));
        continue;
      }
      if (p_ >= t_.size()) return fail(err, "bad escape");
      const char e = t_[p_++];
      switch (e) {
        case '"': s.push_back('"'); break;
        case '\\': s.push_back('\\'); break;
        case '/': s.push_back('/'); break;
        case 'b': s.push_back('\b'); break;
        case 'f': s.push_back('\f'); break;
        case 'n': s.push_back('\n'); break;
        case 'r': s.push_back('\r'); break;
        case 't': s.push_back('\t'); break;
        case 'u': {
          std::uint32_t cp;
          if (!hex4(cp)) return fail(err, "bad unicode escape");
          if (cp >= 0xD800 && cp <= 0xDBFF) {
            std::uint32_t lo;
            if (p_ + 2 > t_.size() || t_[p_] != '\\' || t_[p_ + 1] != 'u') return fail(err, "lone surrogate");
            p_ += 2;
            if (!hex4(lo) || lo < 0xDC00 || lo > 0xDFFF) return fail(err, "bad surrogate pair");
            cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
          } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
            return fail(err, "lone surrogate");
          }
          appendUtf8(s, cp);
          break;
        }
        default:
          return fail(err, "bad escape");
      }
    }
  }
  bool array(Json& out, int depth, std::string& err) {
    ++p_;
    out = Json::makeArray();
    skipWs();
    if (p_ < t_.size() && t_[p_] == ']') {
      ++p_;
      return true;
    }
    while (true) {
      skipWs();
      Json v;
      if (!value(v, depth + 1, err)) return false;
      out.push(std::move(v));
      skipWs();
      if (p_ >= t_.size()) return fail(err, "unterminated array");
      if (t_[p_] == ',') { ++p_; continue; }
      if (t_[p_] == ']') { ++p_; return true; }
      return fail(err, "expected , or ]");
    }
  }
  bool object(Json& out, int depth, std::string& err) {
    ++p_;
    out = Json::makeObject();
    skipWs();
    if (p_ < t_.size() && t_[p_] == '}') {
      ++p_;
      return true;
    }
    while (true) {
      skipWs();
      if (p_ >= t_.size() || t_[p_] != '"') return fail(err, "expected key");
      std::string key;
      if (!string(key, err)) return false;
      skipWs();
      if (p_ >= t_.size() || t_[p_] != ':') return fail(err, "expected :");
      ++p_;
      skipWs();
      Json v;
      if (!value(v, depth + 1, err)) return false;
      out.set(key, std::move(v));
      skipWs();
      if (p_ >= t_.size()) return fail(err, "unterminated object");
      if (t_[p_] == ',') { ++p_; continue; }
      if (t_[p_] == '}') { ++p_; return true; }
      return fail(err, "expected , or }");
    }
  }

  const std::string& t_;
  const JsonLimits& l_;
  std::size_t p_ = 0;
  std::size_t items_ = 0;
};

}  // namespace

void Json::dumpTo(std::string& out) const {
  switch (type_) {
    case Type::null: out += "null"; break;
    case Type::boolean: out += b_ ? "true" : "false"; break;
    case Type::number: {
      if (!std::isfinite(n_)) {
        out += "null";
        break;
      }
      char b[32];
      if (std::fabs(n_) < 9.0e15 && n_ == std::floor(n_)) std::snprintf(b, sizeof b, "%.0f", n_);
      else std::snprintf(b, sizeof b, "%.6g", n_);
      out += b;
      break;
    }
    case Type::string: dumpString(s_, out); break;
    case Type::array: {
      out.push_back('[');
      for (std::size_t i = 0; i < arr_.size(); ++i) {
        if (i) out.push_back(',');
        arr_[i].dumpTo(out);
      }
      out.push_back(']');
      break;
    }
    case Type::object: {
      out.push_back('{');
      for (std::size_t i = 0; i < obj_.size(); ++i) {
        if (i) out.push_back(',');
        dumpString(obj_[i].first, out);
        out.push_back(':');
        obj_[i].second.dumpTo(out);
      }
      out.push_back('}');
      break;
    }
  }
}

std::string Json::dump() const {
  std::string s;
  dumpTo(s);
  return s;
}

bool parseJson(const std::string& text, Json& out, std::string& error, const JsonLimits& limits) {
  Parser p(text, limits);
  return p.parse(out, error);
}

}}  // namespace es::engine
