// SPDX-License-Identifier: MPL-2.0
// 核心功能與回歸測試：SPSC、平滑、增益、靜音、限幅器、處理鏈、重採樣、JSON、協定、引擎閘。
#include <algorithm>
#include <cmath>
#include <limits>
#include <memory>
#include <string>
#include <vector>

#include "chain.h"
#include "engine.h"
#include "json.h"
#include "mixer.h"  // PR #146 的混音核心（拿來對照舊限幅器）
#include "processors.h"
#include "protocol.h"
#include "resampler.h"
#include "rig.h"
#include "spsc.h"
#include "test_util.h"
#include "win_probe.h"

using namespace es::engine;
using namespace es_test;

namespace {
constexpr double kTwoPi = 6.283185307179586;

double goertzelPower(const std::vector<float>& x, std::size_t start, std::size_t n, double freq, double rate) {
  const double w = kTwoPi * freq / rate;
  const double coeff = 2.0 * std::cos(w);
  double s1 = 0, s2 = 0;
  for (std::size_t i = 0; i < n; ++i) {
    // Hann 視窗
    const double win = 0.5 - 0.5 * std::cos(kTwoPi * static_cast<double>(i) / static_cast<double>(n - 1));
    const double s0 = x[start + i] * win + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

double thdPercent(const std::vector<float>& x, std::size_t start, std::size_t n, double f0, double rate) {
  const double fund = goertzelPower(x, start, n, f0, rate);
  double harm = 0;
  for (int h = 2; h <= 15; ++h) {
    if (f0 * h >= rate / 2) break;
    harm += goertzelPower(x, start, n, f0 * h, rate);
  }
  return 100.0 * std::sqrt(harm / fund);
}

// 測試用處理器：回授延遲（模擬殘響尾巴），記錄 reset 次數
class TailProcessor final : public es::dsp::Processor {
 public:
  void prepare(const es::dsp::ProcessSpec& s) override {
    buf_.assign(static_cast<std::size_t>(s.sampleRate * 0.05) * 2, 0.0f);
    ch_ = s.channels;
  }
  void reset() noexcept override {
    std::fill(buf_.begin(), buf_.end(), 0.0f);
    ++resets;
  }
  void process(float* const* c, int nc, int nf) noexcept override {
    const std::size_t len = buf_.size() / 2;
    for (int i = 0; i < nf; ++i) {
      for (int k = 0; k < nc && k < 2; ++k) {
        float& cell = buf_[static_cast<std::size_t>(k) * len + pos_];
        const float y = c[k][i] + 0.7f * cell;
        cell = y;
        c[k][i] = y;
      }
      pos_ = (pos_ + 1) % len;
    }
  }
  int resets = 0;

 private:
  std::vector<float> buf_;
  std::size_t pos_ = 0;
  int ch_ = 1;
};

// 測試用：回報 N 樣本延遲的純延遲處理器
class DelayProcessor final : public es::dsp::Processor {
 public:
  explicit DelayProcessor(int d) : d_(d) {}
  void prepare(const es::dsp::ProcessSpec& s) override { buf_.assign(static_cast<std::size_t>(d_ * s.channels), 0.0f); ch_ = s.channels; }
  void reset() noexcept override { std::fill(buf_.begin(), buf_.end(), 0.0f); }
  void process(float* const* c, int nc, int nf) noexcept override {
    for (int i = 0; i < nf; ++i) {
      for (int k = 0; k < nc; ++k) {
        float& cell = buf_[static_cast<std::size_t>(k * d_ + p_)];
        const float y = cell;
        cell = c[k][i];
        c[k][i] = y;
      }
      p_ = (p_ + 1) % d_;
    }
  }
  int latencyFrames() const noexcept override { return d_; }

 private:
  int d_;
  int p_ = 0;
  int ch_ = 1;
  std::vector<float> buf_;
};

void setGain(es::dsp::Processor& p, float v) noexcept { static_cast<InputGainProcessor&>(p).setGainDb(v); }

}  // namespace

TEST(spsc_ring_wraps_and_bounds) {
  SpscRing<int> r;
  r.init(5);
  CHECK(r.capacity() == 8);
  int src[20];
  for (int i = 0; i < 20; ++i) src[i] = i;
  CHECK(r.push(src, 6) == 6);
  int dst[20];
  CHECK(r.pop(dst, 4) == 4);
  CHECK(dst[0] == 0 && dst[3] == 3);
  CHECK(r.push(src + 6, 10) == 6);  // 只剩 6 格
  CHECK(r.available() == 8);
  CHECK(r.pop(dst, 20) == 8);
  CHECK(dst[0] == 4 && dst[7] == 11);
  CHECK(r.available() == 0);
  CHECK(r.skip(3) == 0);
}

TEST(smoother_is_monotonic_and_lands_exactly) {
  LinearSmoother s;
  s.prepare(48000, 0.01);
  s.snapTo(0.0f);
  s.setTarget(1.0f);
  float prev = 0.0f;
  bool mono = true;
  for (int i = 0; i < 480; ++i) {
    const float v = s.next();
    if (v < prev) mono = false;
    prev = v;
  }
  CHECK(mono);
  CHECK(s.current() == 1.0f);
  CHECK(!s.isSmoothing());
}

TEST(input_gain_change_has_no_step) {
  InputGainProcessor g;
  g.prepare({48000, 512, 1});
  std::vector<float> x(4800, 0.5f);
  float* p[1] = {x.data()};
  g.process(p, 1, 480);
  CHECK_NEAR(x[479], 0.5, 1e-6);
  g.setGainDb(-20.0f);
  g.process(p + 0, 1, 0);
  float* q[1] = {x.data() + 480};
  g.process(q, 1, 2400);
  double maxStep = 0;
  for (int i = 481; i < 480 + 2400; ++i) maxStep = std::max(maxStep, std::fabs(static_cast<double>(x[i] - x[i - 1])));
  CHECK_MSG(maxStep < 0.001, "max per-sample step %g", maxStep);  // 0.5→0.05 分散在 960 個樣本
  CHECK_NEAR(x[480 + 2399], 0.05, 1e-4);
}

TEST(mute_reaches_exact_zero_and_stays) {
  MuteProcessor m;
  m.prepare({48000, 1024, 2});
  m.setMuted(false);
  m.reset();
  std::vector<float> a(2048, 0.8f), b(2048, -0.8f);
  float* p[2] = {a.data(), b.data()};
  m.process(p, 2, 1024);
  CHECK(a[1023] == 0.8f);
  m.setMuted(true);
  m.process(p, 2, 1024);
  CHECK(a[1023] == 0.0f && b[1023] == 0.0f);
  double maxStep = 0;
  for (int i = 1; i < 1024; ++i) maxStep = std::max(maxStep, std::fabs(static_cast<double>(a[i] - a[i - 1])));
  CHECK(maxStep < 0.01);
  std::fill(a.begin(), a.end(), 0.8f);
  float* p2[2] = {a.data() + 1024, b.data() + 1024};
  m.process(p2, 2, 1024);
  bool allZero = true;
  for (int i = 1024; i < 2048; ++i) allZero = allZero && a[i] == 0.0f;
  CHECK(allZero);
}

TEST(limiter_never_exceeds_ceiling_and_reports_latency) {
  SafetyLimiter lim;
  lim.prepare({48000, 512, 2});
  CHECK(lim.latencyFrames() == 72);
  const float ceil = lim.ceiling();
  std::uint64_t seed = 12345;
  auto rnd = [&] {
    seed = seed * 6364136223846793005ull + 1442695040888963407ull;
    return static_cast<float>((seed >> 33) % 20000) / 10000.0f - 1.0f;
  };
  float maxOut = 0;
  for (int blk = 0; blk < 400; ++blk) {
    float l[512], r[512];
    for (int i = 0; i < 512; ++i) {
      const float burst = (blk % 7 == 3) ? 8.0f : 1.5f;
      l[i] = rnd() * burst;
      r[i] = rnd() * burst * 0.5f;
    }
    if (blk == 11) l[5] = std::numeric_limits<float>::quiet_NaN();
    if (blk == 12) r[9] = std::numeric_limits<float>::infinity();
    float* p[2] = {l, r};
    lim.process(p, 2, 512);
    for (int i = 0; i < 512; ++i) {
      CHECK(std::isfinite(l[i]) && std::isfinite(r[i]));
      maxOut = std::max({maxOut, std::fabs(l[i]), std::fabs(r[i])});
    }
  }
  CHECK_MSG(maxOut <= ceil + 1e-6f, "max %g ceiling %g", maxOut, ceil);
}

TEST(limiter_gain_never_needs_hard_clip) {
  // lookahead 的保證：增益本身就讓樣本 ≤ 上限，硬截斷不需介入（驗證演算法而非保險）
  SafetyLimiter::Settings s;
  s.ceilingDb = -1.0f;
  SafetyLimiter lim(s);
  lim.prepare({48000, 4800, 1});
  std::vector<float> x(48000);
  for (std::size_t i = 0; i < x.size(); ++i)
    x[i] = static_cast<float>(std::sin(kTwoPi * 150.0 * i / 48000.0) * (i % 9000 < 4500 ? 3.0 : 0.4) +
                              0.6 * std::sin(kTwoPi * 2300.0 * i / 48000.0));
  std::vector<float> orig = x;
  float* p[1] = {x.data()};
  for (int off = 0; off < 48000; off += 4800) {
    float* q[1] = {x.data() + off};
    lim.process(q, 1, 4800);
  }
  (void)p;
  float mx = 0;
  for (float v : x) mx = std::max(mx, std::fabs(v));
  CHECK_MSG(lim.hardClipCount() == 0, "hard clip engaged on %llu samples", lim.hardClipCount());
  CHECK(mx <= lim.ceiling() * 1.00001f);
}

TEST(limiter_sustained_overload_distortion_vs_pr146) {
  // 200 Hz 正弦、超過上限約 7 dB、持續 2 秒；比較 THD
  const double rate = 48000, f0 = 200;
  const int n = 96000;
  // 新限幅器（上限 0.9 與 #146 相同）
  SafetyLimiter::Settings s;
  s.ceilingDb = static_cast<float>(20.0 * std::log10(0.9));
  SafetyLimiter lim(s);
  lim.prepare({rate, 256, 1});
  std::vector<float> y(n);
  for (int i = 0; i < n; ++i) y[static_cast<std::size_t>(i)] = static_cast<float>(2.0 * std::sin(kTwoPi * f0 * i / rate));
  for (int off = 0; off < n; off += 256) {
    float* p[1] = {y.data() + off};
    lim.process(p, 1, std::min(256, n - off));
  }
  // PR #146 Mixer：輸入夾在 ±1、增益 ×2 → 2.0 峰值
  audio_lab::Mixer mixer;
  audio_lab::Tracks tracks;
  tracks[0].gain = 2.0f;
  mixer.configure(tracks);
  std::vector<float> old(n);
  audio_lab::Block blk{};
  audio_lab::Output out;
  for (int off = 0; off < n; off += 256) {
    for (int i = 0; i < 256; ++i) {
      const float v = static_cast<float>(std::sin(kTwoPi * f0 * (off + i) / rate));
      blk[static_cast<std::size_t>(i)] = {v, v};
    }
    audio_lab::Inputs in = {&blk, nullptr, nullptr, nullptr};
    mixer.render(in, out, 256);
    for (int i = 0; i < 256; ++i) old[static_cast<std::size_t>(off + i)] = out.program[static_cast<std::size_t>(i)].left;
  }
  const double thdNew = thdPercent(y, 48000, 24000, f0, rate);
  const double thdOld = thdPercent(old, 48000, 24000, f0, rate);
  std::printf("  sustained +7 dB overload @200 Hz: THD new limiter %.2f %% vs PR#146 limiter %.2f %%\n", thdNew, thdOld);
  CHECK(thdNew < thdOld * 0.5);
  CHECK(thdNew < 3.0);
}

TEST(pr146_mixer_smoothed_configuration) {
  // 審查 D-1：增益／mute 改變要平滑；導唱在斜坡期間也絕不進 Program
  audio_lab::Mixer mixer;
  audio_lab::Tracks tracks;
  mixer.configure(tracks);
  audio_lab::Block backing{}, guide{};
  for (auto& f : backing) f = {0.5f, 0.5f};
  for (auto& f : guide) f = {0.5f, 0.5f};
  audio_lab::Inputs in = {&backing, &guide, nullptr, nullptr};
  audio_lab::Output out;
  mixer.render(in, out, 256);
  CHECK_NEAR(out.program[255].left, 0.5, 1e-6);
  tracks[0].gain = 0.1f;
  tracks[1].solo = true;  // 獨奏導唱：Program 應淡到 0，Monitor 只剩導唱
  mixer.configureSmoothed(tracks, 480);
  std::vector<float> prog, mon;
  for (int b = 0; b < 4; ++b) {
    mixer.render(in, out, 256);
    for (int i = 0; i < 256; ++i) {
      prog.push_back(out.program[static_cast<std::size_t>(i)].left);
      mon.push_back(out.monitor[static_cast<std::size_t>(i)].left);
    }
  }
  double maxStep = 0;
  for (std::size_t i = 1; i < prog.size(); ++i) maxStep = std::max(maxStep, std::fabs(static_cast<double>(prog[i] - prog[i - 1])));
  CHECK_MSG(maxStep < 0.002, "program step %g", maxStep);
  CHECK_NEAR(prog.back(), 0.0, 1e-6);
  // Monitor 先前是 1.0（被 #146 限幅器壓到 0.9，50 ms 釋放），多跑一段讓它恢復
  for (int b = 0; b < 60; ++b) mixer.render(in, out, 256);
  CHECK_NEAR(out.monitor[255].left, 0.5, 2e-3);
  bool guideLeak = false;
  for (float v : prog) guideLeak = guideLeak || v > 0.5f + 1e-6f;  // 若導唱漏進 Program 會超過伴奏本身
  CHECK(!guideLeak);
  // configure() 仍是立即生效（離線語意不變）
  tracks[1].solo = false;
  tracks[0].gain = 1.0f;
  mixer.configure(tracks);
  mixer.render(in, out, 1);
  CHECK_NEAR(out.program[0].left, 0.5, 1e-6);
}

TEST(chain_param_handoff_and_bypass_crossfade) {
  ProcessorChain chain;
  CHECK(chain.addSlot("gain", std::make_unique<InputGainProcessor>(), {ParamBinding{"gain_db", -60, 24, 0, &setGain}}) == 0);
  chain.prepare({48000, 512, 1});
  std::vector<float> x(512, 0.5f);
  float* p[1] = {x.data()};
  chain.process(p, 1, 512);
  CHECK_NEAR(x[511], 0.5, 1e-6);
  CHECK(chain.setParam(0, 0, -6.0206f) == ProcessorChain::SetResult::ok);
  CHECK(chain.setParam(0, 0, std::numeric_limits<float>::quiet_NaN()) == ProcessorChain::SetResult::badValue);
  CHECK(chain.setParam(3, 0, 1.0f) == ProcessorChain::SetResult::badSlot);
  CHECK(chain.setParam(0, 7, 1.0f) == ProcessorChain::SetResult::badParam);
  for (int k = 0; k < 4; ++k) {
    std::fill(x.begin(), x.end(), 0.5f);
    chain.process(p, 1, 512);
  }
  CHECK_NEAR(x[511], 0.25, 1e-3);
  // 值會被夾在範圍內
  CHECK(chain.setParam(0, 0, 100.0f) == ProcessorChain::SetResult::ok);
  CHECK(chain.paramValue(0, 0) == 24.0f);
  chain.setParam(0, 0, -6.0206f);
  // 旁通：10 ms 交叉淡化，沒有跳變
  chain.setSlotBypass(0, true);
  std::vector<float> all;
  for (int k = 0; k < 4; ++k) {
    std::fill(x.begin(), x.end(), 0.5f);
    chain.process(p, 1, 512);
    all.insert(all.end(), x.begin(), x.end());
  }
  CHECK_NEAR(all.back(), 0.5, 1e-6);
  double maxStep = 0;
  for (std::size_t i = 1; i < all.size(); ++i) maxStep = std::max(maxStep, std::fabs(static_cast<double>(all[i] - all[i - 1])));
  CHECK_MSG(maxStep < 0.002, "bypass step %g", maxStep);
  // 整鏈旁通
  chain.setSlotBypass(0, false);
  chain.setChainBypass(true);
  for (int k = 0; k < 4; ++k) {
    std::fill(x.begin(), x.end(), 0.5f);
    chain.process(p, 1, 512);
  }
  CHECK_NEAR(x[511], 0.5, 1e-6);
  CHECK(chain.chainBypassed());
}

TEST(chain_bypass_keeps_latency_aligned) {
  // 有延遲的處理器被旁通時，乾聲也延遲同樣長度：脈衝位置不變
  ProcessorChain chain;
  chain.addSlot("d", std::make_unique<DelayProcessor>(37));
  chain.prepare({48000, 256, 1});
  CHECK(chain.latencyFrames() == 37);
  auto impulseAt = [&](bool bypass) {
    chain.setSlotBypass(0, bypass);
    std::vector<float> z(256, 0.0f);
    float* p[1] = {z.data()};
    for (int k = 0; k < 8; ++k) {  // 等淡化完成
      std::fill(z.begin(), z.end(), 0.0f);
      chain.process(p, 1, 256);
    }
    std::fill(z.begin(), z.end(), 0.0f);
    z[10] = 1.0f;
    chain.process(p, 1, 256);
    int at = -1;
    for (int i = 0; i < 256; ++i)
      if (std::fabs(z[static_cast<std::size_t>(i)]) > 0.5f) at = i;
    return at;
  };
  CHECK(impulseAt(false) == 47);
  CHECK(impulseAt(true) == 47);
}

TEST(resampler_converts_rate_accurately) {
  struct Case {
    double in, out;
  } cases[] = {{44100, 48000}, {48000, 44100}, {96000, 48000}, {48000, 48000}, {48000, 96000}};
  for (const auto& c : cases) {
    VarResampler rs;
    rs.prepare(c.in, c.out, 1024);
    const double f = 1000.0;
    std::vector<float> out;
    double ph = 0;
    for (int blk = 0; blk < 200; ++blk) {
      const int n = 480;
      const int need = rs.inputNeeded(n, rs.nominalStep());
      float* w = rs.inputWritePtr();
      for (int i = 0; i < need; ++i) {
        w[i] = static_cast<float>(0.5 * std::sin(ph));
        ph += kTwoPi * f / c.in;
      }
      rs.commitInput(need);
      std::vector<float> o(n);
      CHECK(rs.process(o.data(), n, rs.nominalStep()));
      out.insert(out.end(), o.begin(), o.end());
    }
    // 頻率與失真：1 kHz 應該在輸出取樣率下仍是 1 kHz，雜散低
    const std::size_t start = 8192, len = 32768;
    const double p1k = goertzelPower(out, start, len, f, c.out);
    const double pOff = goertzelPower(out, start, len, f * 1.01, c.out);
    double maxAbs = 0;
    for (std::size_t i = start; i < start + len; ++i) maxAbs = std::max(maxAbs, std::fabs(static_cast<double>(out[i])));
    const double thd = thdPercent(out, start, len, f, c.out);
    std::printf("  %g->%g: amplitude %.4f, off-bin ratio %.2e, THD+alias %.4f %%\n", c.in, c.out, maxAbs, pOff / p1k, thd);
    CHECK_NEAR(maxAbs, 0.5, 0.01);
    CHECK(pOff / p1k < 1e-3);
    CHECK(thd < 0.1);
  }
}

TEST(resampler_rejects_alias_when_downsampling) {
  // 96k → 48k：30 kHz 的成分不得以 18 kHz 混疊回來
  VarResampler rs;
  rs.prepare(96000, 48000, 1024);
  std::vector<float> out;
  double ph = 0;
  for (int blk = 0; blk < 120; ++blk) {
    const int n = 480;
    const int need = rs.inputNeeded(n, rs.nominalStep());
    float* w = rs.inputWritePtr();
    for (int i = 0; i < need; ++i) {
      w[i] = static_cast<float>(0.5 * std::sin(ph));
      ph += kTwoPi * 30000.0 / 96000.0;
    }
    rs.commitInput(need);
    std::vector<float> o(n);
    rs.process(o.data(), n, rs.nominalStep());
    out.insert(out.end(), o.begin(), o.end());
  }
  double rms = 0;
  for (std::size_t i = 8192; i < out.size(); ++i) rms += static_cast<double>(out[i]) * out[i];
  rms = std::sqrt(rms / static_cast<double>(out.size() - 8192));
  std::printf("  30 kHz at 96k -> 48k residual rms %.2e (%.1f dB re 0.354)\n", rms, 20 * std::log10(rms / 0.3536 + 1e-30));
  CHECK(rms < 0.3536 * 1e-4);  // 至少 -80 dB（libsamplerate medium 實測遠低於此）
}

TEST(resampler_exact_feed_with_varying_ratio) {
  // 每個區塊比率不同（±0.5%，引擎上限）：剛好送 inputNeeded() 個樣本就必須產生完整輸出，
  // 而且 bufferedAhead() 要與實際送入、消耗的量一致（漂移迴路靠它量水位）
  const double cases[][2] = {{48000, 48000}, {44100, 48000}, {48000, 44100}, {96000, 48000}};
  for (int q = 0; q < 2; ++q) {
    for (const auto& c : cases) {
      VarResampler rs;
      VarResampler::Settings s;
      s.halfTapsAtUnity = q == 0 ? 16 : 8;
      rs.prepare(c[0], c[1], 4096, s);
      double fedTotal = 0, posTotal = 0;
      bool allComplete = true;
      double maxErr = 0, phaseErr = 0;
      for (int blk = 0; blk < 400; ++blk) {
        const int n = 64 + (blk * 37) % 900;
        const double step = rs.nominalStep() * (1.0 + 0.005 * std::sin(blk * 0.7));
        const int need = rs.inputNeeded(n, step);
        float* w = rs.inputWritePtr();
        for (int i = 0; i < need; ++i) w[i] = static_cast<float>(0.5 * std::sin(kTwoPi * 997.0 * (fedTotal + i) / c[0]));
        rs.commitInput(need);
        fedTotal += need;
        std::vector<float> o(static_cast<std::size_t>(n));
        allComplete = rs.process(o.data(), n, step) && allComplete;
        // 輸出 j 必須對應輸入位置 posTotal + j·step（轉換器內部位置與我們的 Σ step 一致，水位量測才不會偏）
        if (blk > 20)
          for (int j = 0; j < n; ++j)
            phaseErr = std::max(phaseErr, std::fabs(o[static_cast<std::size_t>(j)] -
                                                    0.5 * std::sin(kTwoPi * 997.0 * (posTotal + j * step) / c[0])));
        posTotal += n * step;
        maxErr = std::max(maxErr, std::fabs(rs.bufferedAhead() - (fedTotal - posTotal)));
        CHECK(rs.bufferedAhead() <= rs.halfTaps() + 2.0 * step + 2.0);
      }
      std::printf("  q=%d %g->%g: half=%d complete=%d bufferedAhead err=%.2e, |out - ideal| max %.2e\n", q, c[0], c[1],
                  rs.halfTaps(), allComplete ? 1 : 0, maxErr, phaseErr);
      CHECK(allComplete);
      CHECK(phaseErr < 2e-3);
      CHECK(maxErr < 1e-3);
    }
  }
}

TEST(resampler_quality_variable_ratio) {
  // 44.1k → 48k、比率 ±200 ppm 擺動：1 kHz 的 THD+N 要低於 -110 dB（自寫 Kaiser sinc 只有約 -91 dB）
  VarResampler rs;
  rs.prepare(44100, 48000, 1024);
  std::vector<float> out;
  double ph = 0;
  for (int blk = 0; blk < 300; ++blk) {
    const int n = 480;
    const double step = rs.nominalStep() * (1.0 + 200e-6 * std::sin(blk * 0.02));
    const int need = rs.inputNeeded(n, step);
    float* w = rs.inputWritePtr();
    for (int i = 0; i < need; ++i) {
      w[i] = static_cast<float>(0.5 * std::sin(ph));
      ph += kTwoPi * 1000.0 / 44100.0;
    }
    rs.commitInput(need);
    std::vector<float> o(n);
    CHECK(rs.process(o.data(), n, step));
    out.insert(out.end(), o.begin(), o.end());
  }
  // Blackman–Harris 窗的 Goertzel（未加窗的旁瓣洩漏約 -72 dB，量不到這麼低）
  auto bhPower = [&](double f) {
    const std::size_t start = 16384, len = 65536;
    const double w = kTwoPi * f / 48000.0, cw = 2 * std::cos(w);
    double s1 = 0, s2 = 0;
    for (std::size_t i = 0; i < len; ++i) {
      const double t = kTwoPi * static_cast<double>(i) / static_cast<double>(len - 1);
      const double win = 0.35875 - 0.48829 * std::cos(t) + 0.14128 * std::cos(2 * t) - 0.01168 * std::cos(3 * t);
      const double s0 = static_cast<double>(out[start + i]) * win + cw * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return s1 * s1 + s2 * s2 - cw * s1 * s2;
  };
  const double fund = bhPower(1000.0);
  double harm = 0;
  for (int h = 2; h <= 23; ++h) harm += bhPower(1000.0 * h);
  const double thd = 100.0 * std::sqrt(harm / fund);
  std::printf("  THD+N %.6f %% (%.1f dB)\n", thd, 20 * std::log10(thd / 100 + 1e-30));
  CHECK(thd < 100 * std::pow(10.0, -100.0 / 20.0));
}

TEST(json_roundtrip_and_limits) {
  Json j;
  std::string err;
  // \u4e0d\u7528 raw string\uff1aMSVC \u6703\u5728 raw string \u88e1\u7167\u6a23\u89e3\u8b80 \u\uff08\u4e0d\u5408\u6a19\u6e96\uff09\uff0c\u6e2c\u8a66\u5167\u5bb9\u5c31\u8b8a\u4e86
  CHECK(parseJson("{\"a\":1,\"b\":[true,false,null],\"c\":\"x\\u00e9\\ud83c\\udfb5\\n\",\"d\":-1.5e3}", j, err));
  CHECK(j.get("a")->asNumber() == 1);
  CHECK(j.get("b")->items().size() == 3);
  CHECK(j.get("c")->asString() == "x\xc3\xa9\xf0\x9f\x8e\xb5\n");
  CHECK(j.get("d")->asNumber() == -1500);
  Json k;
  CHECK(parseJson(j.dump(), k, err));
  CHECK(k.dump() == j.dump());
  const char* bad[] = {"", "{", "{\"a\"}", "[1,]", "{\"a\":01}", "\"\\ud800\"", "nul", "1e999", "{\"a\":1}x",
                       "\"\x01\"", "[\"\\q\"]", "-", "1.", "{,}"};
  for (const char* b : bad) CHECK_MSG(!parseJson(b, k, err), "accepted: %s", b);
  std::string deep(200, '[');
  CHECK(!parseJson(deep, k, err));
  std::string longStr = "\"" + std::string(10000, 'a') + "\"";
  CHECK(!parseJson(longStr, k, err));
}

TEST(protocol_rejects_bad_requests) {
  SimBackend sim(toneConfig());
  EngineSession session(sim, [&] { return sim.now(); });
  std::vector<std::string> out;
  Protocol proto(session, [&](const std::string& l) { out.push_back(l); }, &sim);
  auto last = [&] {
    Json j;
    std::string e;
    parseJson(out.back(), j, e);
    return j;
  };
  auto code = [&] {
    Json j = last();
    const Json* er = j.get("error");
    return er && er->get("code") ? er->get("code")->asString() : std::string("ok");
  };
  proto.handleLine("not json");
  CHECK(code() == "parse_error");
  proto.handleLine("[1,2]");
  CHECK(code() == "bad_request");
  proto.handleLine(R"({"v":2,"id":1,"cmd":"status"})");
  CHECK(code() == "protocol_mismatch");
  proto.handleLine(R"({"v":1,"id":1,"cmd":"frobnicate"})");
  CHECK(code() == "unknown_command");
  proto.handleLine(R"({"v":1,"id":"x","cmd":"start"})");
  CHECK(code() == "device_error");
  CHECK(last().get("id")->asString() == "x");
  proto.handleLine(R"({"v":1,"id":2,"cmd":"select_devices","input":"sim:capture"})");
  CHECK(code() == "bad_request");
  proto.handleLine(R"({"v":1,"id":3,"cmd":"select_devices","input":"sim:capture","output":"sim:playback","inputChannel":2.5})");
  CHECK(code() == "bad_request");
  proto.handleLine(R"({"v":1,"id":3,"cmd":"select_devices","input":"sim:capture","output":"sim:playback"})");
  CHECK(code() == "ok");
  proto.handleLine(R"({"v":1,"id":4,"cmd":"confirm_unmute","generation":1})");
  CHECK(code() == "invalid_state");
  proto.handleLine(R"({"v":1,"id":5,"cmd":"set_param","slot":"input_gain","param":"gain_db","value":"loud"})");
  CHECK(code() == "bad_request");
  proto.handleLine(R"({"v":1,"id":6,"cmd":"set_param","slot":"nope","param":"gain_db","value":1})");
  CHECK(code() == "bad_request");
  proto.handleLine(R"({"v":1,"id":7,"cmd":"set_param","slot":"input_gain","param":"gain_db","value":-12})");
  CHECK(code() == "ok");
  proto.handleLine(R"({"v":1,"id":8,"cmd":"mute"})");
  CHECK(code() == "bad_request");
  proto.handleLine(R"({"v":1,"id":9,"cmd":"set_bypass","target":"chain","bypass":true})");
  CHECK(code() == "ok");
  proto.handleLine(R"({"v":1,"id":10,"cmd":"get_chain"})");
  CHECK(code() == "ok");
  CHECK(last().get("result")->get("chainBypass")->asBool());
  proto.handleOversizedLine();
  CHECK(code() == "line_too_long");
}

TEST(protocol_start_requires_generation_confirm) {
  SimBackend sim(toneConfig());
  EngineSession session(sim, [&] { return sim.now(); });
  std::vector<std::string> out;
  Protocol proto(session, [&](const std::string& l) { out.push_back(l); }, &sim);
  auto lastOk = [&] {
    Json j;
    std::string e;
    parseJson(out.back(), j, e);
    return j.get("ok") && j.get("ok")->asBool();
  };
  proto.handleLine(R"({"v":1,"id":1,"cmd":"select_devices","input":"sim:capture","output":"sim:playback"})");
  proto.handleLine(R"({"v":1,"id":2,"cmd":"start"})");
  CHECK(lastOk());
  CHECK(session.awaitingConfirm());
  proto.handleLine(R"({"v":1,"id":3,"cmd":"confirm_unmute","generation":0})");
  CHECK(!lastOk());
  CHECK(session.awaitingConfirm());
  proto.handleLine(R"({"v":1,"id":4,"cmd":"confirm_unmute","generation":1})");
  CHECK(lastOk());
  CHECK(!session.awaitingConfirm());
  proto.handleLine(R"({"v":1,"id":5,"cmd":"stop"})");
  sim.runFor(0.2, [&](double) { proto.tick(); });
  CHECK(session.state() == RunState::stopped);
  proto.handleLine(R"({"v":1,"id":6,"cmd":"start"})");
  CHECK(session.generation() == 2);
  CHECK(session.awaitingConfirm());  // 重啟後回到靜音
  proto.handleLine(R"({"v":1,"id":7,"cmd":"confirm_unmute","generation":1})");
  CHECK(!lastOk());  // 舊的 generation 無效
}

TEST(protocol_failed_start_keeps_fault_generation_without_allowing_confirmation) {
  // 模擬裝置開啟成功，開始串流時卻被拔除或被其他程式占用。
  struct StartFailureBackend final : DeviceBackend {
    SimBackend sim{toneConfig()};
    bool failOpen = false, failStart = false;
    int closes = 0;
    std::string name() const override { return sim.name(); }
    bool listDevices(std::vector<DeviceInfo>& out, std::string& error) override {
      return sim.listDevices(out, error);
    }
    bool open(const StreamRequest& c, const StreamRequest& p, StreamCallbacks* cb, StreamInfo& ci,
              StreamInfo& pi, std::string& error) override {
      if (failOpen) { error = "simulated open failure"; return false; }
      return sim.open(c, p, cb, ci, pi, error);
    }
    bool start(std::string& error) override {
      if (!sim.start(error)) return false;
      if (!failStart) return true;
      // 即使後端失敗前已觸發部分回呼，也不得在安全靜音期間出聲。
      sim.runFor(0.04);
      sim.stop();
      error = "simulated start failure after open";
      return false;
    }
    void stop() override { sim.stop(); }
    void close() override { ++closes; sim.close(); }
  } backend;
  EngineSession session(backend, [&] { return backend.sim.now(); });
  session.engine().setClock([](void* p) noexcept { return static_cast<SimBackend*>(p)->now(); }, &backend.sim);
  session.setGenerationBase(100);
  std::vector<std::string> out;
  Protocol proto(session, [&](const std::string& l) { out.push_back(l); }, &backend.sim);
  OutputStats stats;
  backend.sim.setOutputTap([&](const float* x, std::uint32_t frames, std::uint32_t ch, double) {
    stats.frames += frames;
    for (std::uint32_t i = 0; i < frames * ch; ++i) {
      if (!std::isfinite(x[i])) stats.nonFinite = true;
      else stats.maxAbs = std::max(stats.maxAbs, static_cast<double>(std::fabs(x[i])));
    }
  });
  int id = 0;
  const auto cmd = [&](const std::string& fields) {
    proto.handleLine("{\"v\":1,\"id\":" + std::to_string(++id) + "," + fields + "}");
    Json j;
    std::string e;
    for (auto it = out.rbegin(); it != out.rend(); ++it)
      if (parseJson(*it, j, e) && j.get("type") && j.get("type")->asString() == "response" &&
          j.get("id") && j.get("id")->asNumber() == id)
        return j.get("ok") && j.get("ok")->asBool();
    return false;
  };
  const auto run = [&](double seconds) {
    backend.sim.runFor(seconds, [&](double) { session.heartbeat(); proto.tick(); }, 0.01);
  };
  const auto confirm = [&](std::uint64_t generation) {
    return cmd("\"cmd\":\"confirm_unmute\",\"generation\":" + std::to_string(generation));
  };
  CHECK(cmd(R"("cmd":"select_devices","input":"sim:capture","output":"sim:playback")"));
  CHECK(cmd(R"("cmd":"set_input_gain","db":-6)"));
  backend.failOpen = true;
  CHECK(!cmd(R"("cmd":"start")"));
  CHECK(session.state() == RunState::stopped && session.generation() == 100);
  backend.failOpen = false;
  backend.failStart = true;
  CHECK(!cmd(R"("cmd":"start")"));
  CHECK(session.state() == RunState::stopped && !session.audioActive() && session.generation() == 100);
  CHECK(backend.closes == 1 && !backend.sim.running());
  CHECK(stats.frames > 0 && stats.maxAbs == 0.0 && !stats.nonFinite);
  CHECK(!confirm(100)); // 沒有成功啟動，不能用舊 token 開啟音訊

  backend.failStart = false;
  CHECK(cmd(R"("cmd":"start")"));
  const auto gen = session.generation();
  CHECK(gen == 101 && session.awaitingConfirm());
  CHECK(!confirm(100));
  CHECK(confirm(gen));
  stats.reset();
  run(0.3);
  CHECK(stats.maxAbs > 0.1);
  const double beforeFaultPeak = stats.maxAbs;
  backend.sim.injectCaptureLost();
  run(0.4);
  CHECK(session.state() == RunState::fault && !session.audioActive());
  CHECK(session.lastFault().reason == "input_device_lost");
  backend.failStart = true;
  for (int i = 0; i < 2; ++i) {
    const int closed = backend.closes;
    stats.reset();
    CHECK(!cmd(R"("cmd":"start")"));
    CHECK(session.generation() == gen && session.state() == RunState::fault && !session.audioActive());
    CHECK(session.lastFault().reason == "input_device_lost");
    CHECK_NEAR(proto.statusJson().get("fx")->get("inputGainDb")->asNumber(), -6, 0.01);
    CHECK(backend.closes == closed + 1 && !backend.sim.running());
    CHECK(stats.frames > 0 && stats.maxAbs == 0.0 && !stats.nonFinite);
    CHECK(!confirm(gen));
  }
  backend.failStart = false;
  stats.reset();
  CHECK(cmd(R"("cmd":"start")"));
  CHECK(session.generation() == gen + 1 && session.awaitingConfirm());
  run(0.2);
  CHECK(stats.frames > 0 && stats.maxAbs == 0.0);
  CHECK(!confirm(gen));
  CHECK(confirm(gen + 1));
  stats.reset();
  run(0.3);
  CHECK(stats.maxAbs > 0.1 && !stats.nonFinite);
  CHECK_NEAR(stats.maxAbs, beforeFaultPeak, 0.02);
}

TEST(engine_output_silent_until_confirm_then_audible) {
  Rig rig(toneConfig(44100, 48000));
  CHECK(rig.startDefault());
  rig.run(1.0);
  CHECK(rig.stats.maxAbs == 0.0);
  CHECK(rig.confirm());
  rig.stats.reset();
  rig.run(1.0);
  CHECK_NEAR(rig.stats.maxAbs, 0.3, 0.02);
  CHECK(!rig.stats.nonFinite);
  // 使用者靜音優先
  rig.session.setUserMute(true);
  rig.run(0.1);
  rig.stats.reset();
  rig.run(0.5);
  CHECK(rig.stats.maxAbs == 0.0);
  rig.session.setUserMute(false);
  rig.stats.reset();
  rig.run(0.5);
  CHECK(rig.stats.maxAbs > 0.25);
}

TEST(engine_sanitizes_nan_and_handles_mono_and_multichannel_outputs) {
  for (std::uint32_t outCh : {1u, 2u, 6u}) {
    SimConfig c = toneConfig(48000, 48000);
    c.playbackChannels = outCh;
    c.captureChannels = 2;
    Rig rig(c);
    std::vector<double> chPeak(outCh, 0.0);
    rig.onOutput = [&](const float* x, std::uint32_t f, std::uint32_t ch, double) {
      for (std::uint32_t i = 0; i < f; ++i)
        for (std::uint32_t k = 0; k < ch; ++k) chPeak[k] = std::max(chPeak[k], std::fabs(static_cast<double>(x[i * ch + k])));
    };
    CHECK(rig.startDefault());
    rig.confirm();
    rig.run(0.5);
    rig.sim.injectNaN(9600);
    rig.run(1.0);
    CHECK(!rig.stats.nonFinite);
    CHECK(rig.stats.maxAbs <= 0.9);
    CHECK(chPeak[0] > 0.25);
    if (outCh >= 2) CHECK(chPeak[1] > 0.25);
    for (std::uint32_t k = 2; k < outCh; ++k) CHECK(chPeak[k] == 0.0);
    CHECK(rig.session.state() == RunState::running);
  }
}

TEST(engine_input_channel_selection) {
  SimConfig c = toneConfig();
  c.captureChannels = 2;
  Rig rig(c);
  rig.session.engine().settings().inputChannel = 5;
  std::string e;
  rig.session.selectDevices("sim:capture", "sim:playback", e);
  CHECK(!rig.session.start(e));  // 超出聲道數不可啟動（不默默改用別的聲道）
  rig.session.engine().settings().inputChannel = 1;
  CHECK(rig.session.start(e));
}

TEST(engine_unknown_device_never_falls_back) {
  Rig rig(toneConfig());
  std::string e;
  rig.session.selectDevices("sim:capture", "some-other-output", e);
  CHECK(!rig.session.start(e));
  CHECK(rig.session.state() == RunState::stopped);
}

TEST(engine_fault_resets_tail_processor) {
  Rig rig(toneConfig());
  auto tail = std::make_unique<TailProcessor>();
  TailProcessor* tp = tail.get();
  rig.session.engine().chain().addSlot("tail", std::move(tail));
  CHECK(rig.startDefault());
  rig.confirm();
  rig.run(1.0);
  const int resetsBefore = tp->resets;
  rig.sim.injectCaptureLost();
  rig.run(0.3);
  CHECK(rig.session.state() == RunState::fault);
  CHECK(tp->resets > resetsBefore);  // 淡出後清掉殘響狀態
}

TEST(monitor_uses_supported_shared_period_not_exclusive_minimum) {
  WasapiProbe p;
  p.minimumPeriodMs = 0.5;
  CHECK(monitorSharedPeriod(p) == 128);
  p.haveEnginePeriod = true;
  p.mixSampleRate = 48000;
  p.enginePeriodFundamental = 48;
  p.enginePeriodMin = 96;
  p.enginePeriodMax = 480;
  CHECK(monitorSharedPeriod(p) == 96);
  p.enginePeriodMin = 480;
  CHECK(monitorSharedPeriod(p) == 480);
  CHECK(monitorSharedPeriod(p, true) == 480);
  p.enginePeriodMin = 1;
  p.enginePeriodFundamental = 1;
  CHECK(monitorSharedPeriod(p) == 48);
  CHECK(monitorSharedPeriod(p, true) == 16);
  p.enginePeriodMin = 32;
  CHECK(monitorSharedPeriod(p, true) == 32);
  p.enginePeriodMin = 1;
  p.mixSampleRate = 44100;
  CHECK(monitorSharedPeriod(p) == 45);
  CHECK(monitorSharedPeriod(p, true) == 15);
  p.mixSampleRate = 96000;
  CHECK(monitorSharedPeriod(p, true) == 32);
  p.enginePeriodFundamental = 64;
  CHECK(monitorSharedPeriod(p) == 128);
  CHECK(monitorSharedPeriod(p, true) == 64);
  p.enginePeriodMax = 64;
  CHECK(monitorSharedPeriod(p) == 64);
  p.enginePeriodMin = 192;
  CHECK(monitorSharedPeriod(p) == 128);
  p.enginePeriodFundamental = 0;
  CHECK(monitorSharedPeriod(p) == 128);
}

TEST(sub_ms_backoff_is_local_to_the_monitor_pair) {
  auto cfg = toneConfig();
  cfg.capture.periodFrames = cfg.playback.periodFrames = 32;
  Rig rig(cfg);
  auto& s = rig.session;
  s.settings().lowLatencyCapture = s.settings().lowLatencyPlayback = true;
  CHECK(!s.allowSubMs());  // program
  s.engine().settings().role = EngineRole::monitor;
  s.engine().settings().lowLatencyMonitor = true;
  CHECK(rig.startDefault());
  CHECK(s.allowSubMs());
  rig.run(0.2);
  auto& h = s.engine().healthMutable();
  h.underrunEvents.fetch_add(1);
  s.poll();
  CHECK(s.allowSubMs());
  h.underrunEvents.fetch_add(1);
  s.poll();
  CHECK(!s.allowSubMs());
  CHECK(s.state() == RunState::running);
  s.stop();
  rig.run(0.2);
  std::string error;
  CHECK(s.selectDevices("sim:capture", "sim:playback", error));
  CHECK(!s.allowSubMs());
  CHECK(s.selectDevices("sim:capture", "sim:headphones", error));
  CHECK(s.allowSubMs());
}

TEST(monitor_processed_impulse_budget_across_shared_periods) {
  // Timestamp the first frame of an input packet and locate the processed
  // impulse in the output. Model two queued output packets, as in SimBackend.
  // This checks the data path without using the UI's latency formula.
  struct Case { double rate; int frames; bool withinBudget; };
  for (auto c : {Case{48000, 16, true}, Case{48000, 32, true}, Case{96000, 32, true},
                 Case{44100, 64, true}, Case{48000, 48, true}, Case{48000, 64, true},
                 Case{48000, 96, true}, Case{48000, 128, false}, Case{48000, 480, false},
                 Case{96000, 128, true}}) {
    const int n = c.frames;
    const double period = n / c.rate;
    double worst = 0;
    for (double phase : {0.10, 0.37, 0.90}) {
      VocalEngine e;
      double now = 0;
      e.setClock([](void* p) noexcept { return *static_cast<double*>(p); }, &now);
      e.settings().role = EngineRole::monitor;
      e.settings().directWhenSameRate = true;
      e.settings().lowLatencyMonitor = true;
      e.settings().resamplerHalfTaps = 8;
      e.settings().safetyMarginMs = 1.0;
      e.configure({c.rate, 1, n}, {c.rate, 1, n});
      e.setMonitorMix(0, 1, 0);
      e.chain().setParam(0, 0, -6.0206f);
      e.setGateFlag(kGateSafety, false);
      std::vector<float> in(n), out(n);
      double arrival = -1;
      float peak = 0;
      for (int i = 0; i < 220; ++i) {
        now = (i + 1) * period;
        in[0] = i == 200 ? 0.5f : 0.0f;
        e.onCapture(in.data(), n, 1);
        now += phase * period;
        e.onPlayback(out.data(), n, 1);
        for (int j = 0; j < n; ++j) {
          if (std::fabs(out[j]) <= peak) continue;
          peak = std::fabs(out[j]);
          arrival = now + j / c.rate;
        }
      }
      CHECK(arrival >= 200 * period);
      CHECK(peak > 0.17f && peak < 0.26f);  // -6 dB gain, including sinc filtering
      CHECK(e.health().underrunEvents.load() == 0);
      worst = std::max(worst, 1000 * (arrival - 200 * period + 2 * period));
    }
    std::printf("  processed impulse model %.0f Hz / %d frames, worst of three phases %.2f ms\n", c.rate, n, worst);
    CHECK((worst <= 10.0) == c.withinBudget);
    if (n <= 32) {
      // Also budget a third output packet (miniaudio default).
      CHECK(worst + 1000 * period < (period <= 1.0 / 3000 ? 3.0 : 5.0));
    }
  }
}

TEST(monitor_queue_advances_actual_impulse_and_restores_reserve_after_starvation) {
  // Feed identical 10 ms blocks to both configurations. Locate the impulse in
  // output samples independently of the latency estimate reported by the UI.
  auto measure = [](bool low, double phase) {
    VocalEngine e;
    double now = 0;
    e.setClock([](void* p) noexcept { return *static_cast<double*>(p); }, &now);
    e.settings().role = EngineRole::monitor;
    e.settings().directWhenSameRate = true;
    e.settings().lowLatencyMonitor = low;
    e.settings().safetyMarginMs = 1.0;
    e.configure({48000, 1, 480}, {48000, 1, 480});
    e.setMonitorMix(1, 0, 0);
    e.setGateFlag(kGateSafety, false);
    int offset = -1;
    float in[480] = {}, out[480] = {};
    for (int i = 0; i < 80; ++i) {
      now = i * 0.010;
      in[0] = i == 50 ? 0.5f : 0.0f;
      e.onCapture(in, 480, 1);
      now += phase;
      e.onPlayback(out, 480, 1);
      for (int j = 0; j < 480; ++j)
        if (out[j] > 0.25f) offset = (i - 50) * 480 + j;
    }
    CHECK(offset >= 0);
    CHECK(e.health().underrunEvents.load() == 0);
    for (int i = 0; i < 3; ++i) {
      now += 0.010;
      e.onPlayback(out, 480, 1);
    }
    CHECK(e.health().underrunEvents.load() == 1);
    for (int i = 0; i < 12; ++i) {
      now += 0.010;
      e.onCapture(in, 480, 1);
      e.onPlayback(out, 480, 1);
    }
    CHECK(e.targetFillMs() >= 22.0);
    return offset;
  };
  for (double phase : {0.002, 0.004, 0.007}) {
    const int normal = measure(false, phase);
    const int fast = measure(true, phase);
    CHECK(fast >= 47 && fast <= 49);
    CHECK(normal - fast >= 140);
  }
}

TEST(duplex_monitor_keeps_current_samples_and_safety_gates) {
  for (double rate : {44100.0, 48000.0, 96000.0, 192000.0}) {
    for (int n : {16, 32, 48, 64, 96, 128, 144, 480}) {
      VocalEngine e;
      e.settings().role = EngineRole::monitor;
      e.settings().lowLatencyMonitor = true;
      e.settings().inputChannel = 1;
      CHECK(e.configureDuplexMonitor({rate, 2, n}, {rate, 3, n}));
      CHECK(e.directMode() && e.targetFillMs() == 0 && e.safetyMarginMs() == 0);
      CHECK(e.processingLatencyMs() == 0);
      e.setMonitorMix(0.25f, 0, 0);
      std::vector<float> input(static_cast<std::size_t>(2 * n), 0.5f);
      std::vector<float> output(static_cast<std::size_t>(3 * n), 1.0f);
      auto step = [&] { return e.onDuplex(input.data(), 2, output.data(), 3, static_cast<unsigned>(n)); };
      auto silent = [&] { return std::all_of(output.begin(), output.end(), [](float v){ return v == 0; }); };
      auto settle = [&] {
        for (int k = 0; k < 1 + static_cast<int>(0.08 * rate / n); ++k) CHECK(step());
      };
      settle();
      CHECK(silent() && e.gateClosed());
      e.setGateFlag(kGateSafety, false);
      settle();
      for (int i = 0; i < n; ++i) input[2 * i + 1] = i == n - 1 ? -0.5f : 0.0f;
      CHECK(step());
      for (int i = 0; i < n; ++i) {
        CHECK_NEAR(output[3 * i], i == n - 1 ? -0.125f : 0.0f, 1e-6f);
        CHECK(output[3 * i] == output[3 * i + 1] && output[3 * i + 2] == 0);
      }
      input[1] = 9.0f;
      input[3] = std::numeric_limits<float>::quiet_NaN();
      CHECK(step());
      CHECK_NEAR(output[0], e.settings().monitorCeiling, 1e-6f);
      CHECK(output[3] == 0 && e.health().guardClipSamples.load() == 2);
      CHECK(e.health().inputClipSamples.load() > 0 && e.health().underrunEvents.load() == 0);
      CHECK(e.health().overflowEvents.load() == 0 && e.health().directSlips.load() == 0);
      CHECK(e.health().captureFrames.load() == e.health().playbackFrames.load());
      CHECK(e.health().captureCallbacks.load() == e.health().playbackCallbacks.load());
      e.setGateFlag(kGateUser, true);
      settle();
      CHECK(silent());
      e.arm();
      CHECK((e.gateFlags() & (kGateUser | kGateSafety)) == (kGateUser | kGateSafety));
      e.setGateFlag(kGateUser | kGateSafety, false);
      settle();
      CHECK(!silent());
      e.setGateFlag(kGateFault, true);
      settle();
      CHECK(silent() && e.resetsAfterFade() == 1);
    }
  }
}

TEST(duplex_monitor_split_periods_preserve_order_gain_and_mute) {
  VocalEngine e;
  e.settings().role = EngineRole::monitor;
  const StreamFormat fmt{192000, 2, 80};
  CHECK(e.configureDuplexMonitor(fmt, fmt));
  e.setMonitorMix(0.25f, 0, 0);
  e.setGateFlag(kGateSafety, false);
  float data[160]{};
  for (int i = 0; i < 200; ++i) CHECK(e.onDuplex(data, 2, data, 2, 80));
  // PortAudio may deliver the two sides of a ring wrap separately. Each
  // piece has to produce the current samples even if the buffers alias.
  std::uint32_t offset = 0;
  for (unsigned n : {48u, 32u, 16u, 64u, 1u, 79u, 80u}) {
    for (unsigned i = 0; i < n; ++i) {
      data[i * 2] = static_cast<float>(offset + i) / 1024;
      data[i * 2 + 1] = -0.5f;
    }
    CHECK(e.onDuplex(data, 2, data, 2, n));
    for (unsigned i = 0; i < n; ++i) {
      CHECK(data[i * 2] == static_cast<float>(offset + i) / 4096);
      CHECK(data[i * 2] == data[i * 2 + 1]);
    }
    offset += n;
  }
  CHECK(e.health().captureFrames.load() == 16000 + offset);
  CHECK(e.health().playbackFrames.load() == e.health().captureFrames.load());
  CHECK(e.processingLatencyMs() == 0 && e.health().underrunEvents.load() == 0);
  e.setMonitorMix(0, 1, 0);
  for (int i = 0; i < 160; ++i) {
    std::fill_n(data, 160, 0.25f);
    CHECK(e.onDuplex(data, 2, data, 2, 80));
  }
  CHECK(!e.monitorFxIdle());
  CHECK(!e.onDuplex(nullptr, 2, data, 2, 80));
  CHECK(e.gateClosed());
  std::fill_n(data, 160, 0.25f);
  CHECK(!e.onDuplex(data, 2, data, 2, 80));
  CHECK(std::all_of(data, data + 160, [](float v){ return v == 0; }));
  e.arm();
  CHECK(e.onDuplex(data, 2, data, 2, 80));
  CHECK(e.gateClosed());
}

TEST(duplex_monitor_requires_explicit_matching_blocks_and_fails_silent) {
  VocalEngine e;
  const StreamFormat fmt{48000, 1, 64};
  float in[64], out[128];
  std::fill_n(in, 64, 0.2f);
  CHECK(!e.configureDuplexMonitor(fmt, fmt));  // program 保留原有完整路徑
  e.settings().role = EngineRole::monitor;
  CHECK(!e.configureDuplexMonitor(fmt, {44100, 1, 64}));
  CHECK(!e.configureDuplexMonitor(fmt, {48000, 1, 32}));
  CHECK(!e.configureDuplexMonitor({48000, 1, 0}, {48000, 1, 0}));
  CHECK(!e.configureDuplexMonitor({48000, 1, 65536}, {48000, 1, 65536}));
  CHECK(!e.configureDuplexMonitor(fmt, {48000, 0, 64}));
  CHECK(e.configureDuplexMonitor(fmt, fmt));
  e.onCapture(in, 64, 1);
  std::fill_n(out, 64, 1.0f);
  e.onPlayback(out, 64, 1);
  CHECK(std::all_of(out, out + 64, [](float v){ return v == 0; }));
  CHECK(e.health().captureCallbacks.load() == 0 && e.health().playbackCallbacks.load() == 0);
  for (int fault = 0; fault != 5; ++fault) {
    e.arm();
    e.setGateFlag(kGateSafety, false);
    std::fill_n(out, 128, 1.0f);
    const unsigned frames = fault == 0 ? 65 : (fault == 4 ? 0 : 64);
    const unsigned channels = fault == 1 ? 2 : 1;
    CHECK(!e.onDuplex(fault == 2 ? nullptr : in, fault == 3 ? 0 : 1, out, channels, frames));
    CHECK((e.gateFlags() & kGateFault) != 0);
    CHECK(std::all_of(out, out + frames * channels, [](float v){ return v == 0; }));
    if (frames * channels < 128) CHECK(out[frames * channels] == 1);
    e.setGateFlag(kGateFault, false);
    std::fill_n(out, 64, 1.0f);
    CHECK(!e.onDuplex(in, 1, out, 1, 64));
    CHECK(e.gateClosed() && std::all_of(out, out + 64, [](float v){ return v == 0; }));
    e.arm();
    CHECK(e.onDuplex(in, 1, out, 1, 64));
    CHECK(e.gateClosed() && (e.gateFlags() & kGateSafety));
  }
  e.configure(fmt, fmt);
  CHECK(e.targetFillMs() > 0);
  CHECK(!e.onDuplex(in, 1, out, 1, 64));
  CHECK((e.gateFlags() & kGateFault) == 0);
  e.onCapture(in, 64, 1);
  e.onPlayback(out, 64, 1);
  CHECK(e.health().captureFrames.load() == 64 && e.health().playbackFrames.load() == 64);
}

int main() { return es_test::runAll("engine-core"); }
