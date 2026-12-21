// SPDX-License-Identifier: MPL-2.0
#include "wav_io.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace es { namespace engine {

namespace {
std::uint32_t le32(const unsigned char* p) {
  return std::uint32_t(p[0]) | (std::uint32_t(p[1]) << 8) | (std::uint32_t(p[2]) << 16) | (std::uint32_t(p[3]) << 24);
}
std::uint16_t le16(const unsigned char* p) { return static_cast<std::uint16_t>(p[0] | (p[1] << 8)); }
void put32(std::FILE* f, std::uint32_t v) {
  unsigned char b[4] = {static_cast<unsigned char>(v), static_cast<unsigned char>(v >> 8),
                        static_cast<unsigned char>(v >> 16), static_cast<unsigned char>(v >> 24)};
  std::fwrite(b, 1, 4, f);
}
void put16(std::FILE* f, std::uint16_t v) {
  unsigned char b[2] = {static_cast<unsigned char>(v), static_cast<unsigned char>(v >> 8)};
  std::fwrite(b, 1, 2, f);
}
}  // namespace

bool readWav(const std::string& path, WavData& out, std::string& error, std::size_t maxFrames) {
  std::FILE* f = std::fopen(path.c_str(), "rb");
  if (!f) {
    error = "cannot open file";
    return false;
  }
  std::vector<unsigned char> file;
  {
    unsigned char buf[65536];
    std::size_t n;
    while ((n = std::fread(buf, 1, sizeof buf, f)) > 0) {
      file.insert(file.end(), buf, buf + n);
      if (file.size() > maxFrames * 32 + 1048576) {
        std::fclose(f);
        error = "file too large";
        return false;
      }
    }
    std::fclose(f);
  }
  if (file.size() < 12 || std::memcmp(file.data(), "RIFF", 4) != 0 || std::memcmp(file.data() + 8, "WAVE", 4) != 0) {
    error = "not a RIFF/WAVE file";
    return false;
  }
  std::uint16_t fmtTag = 0, channels = 0, bits = 0, blockAlign = 0;
  std::uint32_t rate = 0;
  bool haveFmt = false;
  std::size_t off = 12;
  while (off + 8 <= file.size()) {
    const unsigned char* h = file.data() + off;
    const std::uint32_t len = le32(h + 4);
    const std::size_t body = off + 8;
    if (body + len > file.size()) {
      error = "chunk exceeds file";
      return false;
    }
    if (std::memcmp(h, "fmt ", 4) == 0 && len >= 16) {
      const unsigned char* p = file.data() + body;
      fmtTag = le16(p);
      channels = le16(p + 2);
      rate = le32(p + 4);
      blockAlign = le16(p + 12);
      bits = le16(p + 14);
      if (fmtTag == 0xFFFE && len >= 26) fmtTag = le16(p + 24);  // EXTENSIBLE：子格式 GUID 的前兩個位元組
      haveFmt = true;
    } else if (std::memcmp(h, "data", 4) == 0) {
      if (!haveFmt) {
        error = "data before fmt";
        return false;
      }
      if (channels == 0 || channels > 32 || rate < 1000 || rate > 768000 || blockAlign == 0 ||
          blockAlign != channels * (bits / 8)) {
        error = "unsupported format";
        return false;
      }
      const std::size_t frames = len / blockAlign;
      if (frames > maxFrames) {
        error = "too many frames";
        return false;
      }
      out.sampleRate = rate;
      out.channels = channels;
      out.samples.resize(frames * channels);
      const unsigned char* p = file.data() + body;
      for (std::size_t i = 0; i < frames * channels; ++i) {
        float v = 0.0f;
        if (fmtTag == 1 && bits == 16) {
          v = static_cast<float>(static_cast<std::int16_t>(le16(p + i * 2))) / 32768.0f;
        } else if (fmtTag == 1 && bits == 24) {
          const unsigned char* q = p + i * 3;
          std::int32_t s = (std::int32_t(q[0]) << 8) | (std::int32_t(q[1]) << 16) | (std::int32_t(q[2]) << 24);
          v = static_cast<float>(s >> 8) / 8388608.0f;
        } else if (fmtTag == 1 && bits == 32) {
          v = static_cast<float>(static_cast<std::int32_t>(le32(p + i * 4))) / 2147483648.0f;
        } else if (fmtTag == 3 && bits == 32) {
          std::uint32_t u = le32(p + i * 4);
          std::memcpy(&v, &u, 4);
          if (!std::isfinite(v)) v = 0.0f;
        } else {
          error = "unsupported sample encoding";
          return false;
        }
        out.samples[i] = v;
      }
      return true;
    }
    off = body + len + (len & 1u);
  }
  error = "no data chunk";
  return false;
}

WavWriter16::~WavWriter16() { close(); }

bool WavWriter16::open(const std::string& path, std::uint32_t sampleRate, std::uint32_t channels, std::string& error) {
  close();
  f_ = std::fopen(path.c_str(), "wb");
  if (!f_) {
    error = "cannot create output file";
    return false;
  }
  channels_ = channels;
  dataBytes_ = 0;
  std::fwrite("RIFF", 1, 4, f_);
  put32(f_, 0);
  std::fwrite("WAVEfmt ", 1, 8, f_);
  put32(f_, 16);
  put16(f_, 1);
  put16(f_, static_cast<std::uint16_t>(channels));
  put32(f_, sampleRate);
  put32(f_, sampleRate * channels * 2);
  put16(f_, static_cast<std::uint16_t>(channels * 2));
  put16(f_, 16);
  std::fwrite("data", 1, 4, f_);
  put32(f_, 0);
  return true;
}

void WavWriter16::write(const float* x, std::size_t frames) {
  if (!f_) return;
  const std::size_t n = frames * channels_;
  for (std::size_t i = 0; i < n; ++i) {
    float v = std::isfinite(x[i]) ? std::clamp(x[i], -1.0f, 1.0f) : 0.0f;
    put16(f_, static_cast<std::uint16_t>(static_cast<std::int16_t>(std::lround(v * 32767.0f))));
  }
  dataBytes_ += n * 2;
}

bool WavWriter16::close() {
  if (!f_) return true;
  const std::uint32_t bytes = static_cast<std::uint32_t>(std::min<std::uint64_t>(dataBytes_, 0xFFFFFFF0ull));
  std::fseek(f_, 4, SEEK_SET);
  put32(f_, 36 + bytes);
  std::fseek(f_, 40, SEEK_SET);
  put32(f_, bytes);
  const bool ok = std::fclose(f_) == 0;
  f_ = nullptr;
  return ok;
}

}}  // namespace es::engine
