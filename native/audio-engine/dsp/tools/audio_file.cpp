// SPDX-License-Identifier: MPL-2.0
#include "audio_file.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>

namespace es { namespace dsp { namespace tools {

namespace {
std::uint32_t le32(const unsigned char* p) { return p[0] | (p[1] << 8) | (p[2] << 16) | (static_cast<std::uint32_t>(p[3]) << 24); }
std::uint16_t le16(const unsigned char* p) { return static_cast<std::uint16_t>(p[0] | (p[1] << 8)); }
void put32(std::string& s, std::uint32_t v) { for (int i = 0; i < 4; ++i) s += static_cast<char>((v >> (8 * i)) & 0xFF); }
void put16(std::string& s, std::uint16_t v) { s += static_cast<char>(v & 0xFF); s += static_cast<char>(v >> 8); }
constexpr std::size_t kMaxFileBytes = std::size_t{1} << 30;
}  // namespace

bool readWav(const std::string& path, AudioBuffer& out, std::string& error) {
    std::ifstream f(path, std::ios::binary | std::ios::ate);
    if (!f) { error = "無法開啟 " + path; return false; }
    const std::streamoff size = f.tellg();
    if (size < 44 || static_cast<std::size_t>(size) > kMaxFileBytes) { error = "檔案大小不合理"; return false; }
    std::vector<unsigned char> b(static_cast<std::size_t>(size));
    f.seekg(0);
    f.read(reinterpret_cast<char*>(b.data()), size);
    if (!f) { error = "讀取失敗"; return false; }
    if (std::memcmp(b.data(), "RIFF", 4) != 0 || std::memcmp(b.data() + 8, "WAVE", 4) != 0) { error = "不是 RIFF/WAVE"; return false; }
    std::size_t pos = 12;
    int fmtTag = 0, channels = 0, bits = 0, blockAlign = 0;
    std::uint32_t rate = 0;
    bool haveFmt = false;
    const unsigned char* data = nullptr;
    std::size_t dataBytes = 0;
    while (pos + 8 <= b.size()) {
        const std::uint32_t id = le32(&b[pos]);
        std::uint64_t len = le32(&b[pos + 4]);
        const std::size_t body = pos + 8;
        const std::size_t avail = b.size() - body;
        if (std::memcmp(&b[pos], "fmt ", 4) == 0) {
            if (len < 16 || len > avail) { error = "fmt 區塊不完整"; return false; }
            fmtTag = le16(&b[body]);
            channels = le16(&b[body + 2]);
            rate = le32(&b[body + 4]);
            blockAlign = le16(&b[body + 12]);
            bits = le16(&b[body + 14]);
            if (fmtTag == 0xFFFE) {
                if (len < 40) { error = "EXTENSIBLE fmt 不完整"; return false; }
                fmtTag = le16(&b[body + 24]);
            }
            haveFmt = true;
        } else if (std::memcmp(&b[pos], "data", 4) == 0) {
            if (data) { error = "有兩個 data 區塊"; return false; }
            if (len > avail) len = avail;  // 容許被截斷的檔案（例如串流寫到一半）
            data = &b[body];
            dataBytes = static_cast<std::size_t>(len);
        }
        (void)id;
        const std::uint64_t next = body + len + (len & 1);
        if (next > b.size()) break;
        pos = static_cast<std::size_t>(next);
    }
    if (!haveFmt || !data) { error = "缺少 fmt 或 data 區塊"; return false; }
    if (channels < 1 || channels > 8) { error = "只支援 1–8 聲道"; return false; }
    if (rate < 8000 || rate > 384000) { error = "取樣率不合理"; return false; }
    const bool isFloat = fmtTag == 3;
    if (!(fmtTag == 1 || fmtTag == 3)) { error = "只支援 PCM 或 IEEE float"; return false; }
    if (!((fmtTag == 1 && (bits == 16 || bits == 24 || bits == 32)) || (isFloat && (bits == 32 || bits == 64)))) {
        error = "不支援的位元深度";
        return false;
    }
    const int bytes = bits / 8;
    if (blockAlign != bytes * channels) { error = "blockAlign 不一致"; return false; }
    const std::size_t frames = dataBytes / static_cast<std::size_t>(blockAlign);
    if (frames > static_cast<std::size_t>(rate) * 1800) { error = "超過 30 分鐘上限"; return false; }
    out.sampleRate = rate;
    out.resize(channels, frames);
    for (std::size_t i = 0; i < frames; ++i) {
        for (int c = 0; c < channels; ++c) {
            const unsigned char* p = data + (i * channels + c) * bytes;
            float v = 0.0f;
            if (isFloat && bits == 32) { std::memcpy(&v, p, 4); }
            else if (isFloat) { double d; std::memcpy(&d, p, 8); v = static_cast<float>(d); }
            else if (bits == 16) v = static_cast<std::int16_t>(le16(p)) / 32768.0f;
            else if (bits == 24) {
                std::int32_t s = p[0] | (p[1] << 8) | (p[2] << 16);
                if (s & 0x800000) s |= ~0xFFFFFF;
                v = static_cast<float>(s / 8388608.0);
            } else v = static_cast<float>(static_cast<std::int32_t>(le32(p)) / 2147483648.0);
            out.channels[c][i] = v;
        }
    }
    return true;
}

bool writeWav(const std::string& path, const AudioBuffer& in, int bits, std::string& error) {
    if (!(bits == 16 || bits == 24 || bits == 32)) { error = "bits 必須是 16、24 或 32"; return false; }
    const int nch = in.numChannels();
    if (nch < 1) { error = "沒有聲道"; return false; }
    const std::size_t frames = in.frames();
    const int bytes = bits / 8;
    const std::uint64_t dataBytes = static_cast<std::uint64_t>(frames) * nch * bytes;
    if (dataBytes > 0xFFFFFFF0ull - 64) { error = "檔案太大"; return false; }
    std::string s;
    s.reserve(static_cast<std::size_t>(dataBytes) + 64);
    s += "RIFF";
    put32(s, static_cast<std::uint32_t>(36 + dataBytes));
    s += "WAVEfmt ";
    put32(s, 16);
    put16(s, bits == 32 ? 3 : 1);
    put16(s, static_cast<std::uint16_t>(nch));
    put32(s, static_cast<std::uint32_t>(in.sampleRate + 0.5));
    put32(s, static_cast<std::uint32_t>(in.sampleRate + 0.5) * nch * bytes);
    put16(s, static_cast<std::uint16_t>(nch * bytes));
    put16(s, static_cast<std::uint16_t>(bits));
    s += "data";
    put32(s, static_cast<std::uint32_t>(dataBytes));
    for (std::size_t i = 0; i < frames; ++i) {
        for (int c = 0; c < nch; ++c) {
            float v = in.channels[c][i];
            if (!std::isfinite(v)) v = 0.0f;
            if (bits == 32) {
                char tmp[4];
                std::memcpy(tmp, &v, 4);
                s.append(tmp, 4);
            } else if (bits == 16) {
                const long q = std::lround(std::clamp(v, -1.0f, 1.0f) * 32767.0f);
                put16(s, static_cast<std::uint16_t>(static_cast<std::int16_t>(q)));
            } else {
                const long q = std::lround(std::clamp(static_cast<double>(v), -1.0, 1.0) * 8388607.0);
                const std::uint32_t u = static_cast<std::uint32_t>(static_cast<std::int32_t>(q));
                s += static_cast<char>(u & 0xFF);
                s += static_cast<char>((u >> 8) & 0xFF);
                s += static_cast<char>((u >> 16) & 0xFF);
            }
        }
    }
    std::ofstream f(path, std::ios::binary | std::ios::trunc);
    if (!f) { error = "無法寫入 " + path; return false; }
    f.write(s.data(), static_cast<std::streamsize>(s.size()));
    if (!f) { error = "寫入失敗"; return false; }
    return true;
}

}}}  // namespace es::dsp::tools
