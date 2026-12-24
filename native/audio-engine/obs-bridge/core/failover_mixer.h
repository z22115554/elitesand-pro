// SPDX-License-Identifier: MPL-2.0
// OBS 外掛端的核心：把「處理後人聲（共享記憶體）」與「備援麥克風（使用者既有來源，濾鏡後）」
// 對齊到同一條內容時間軸，依狀態機在兩者之間交叉淡化，並套用使用者的靜音意圖。
// 不依賴 libobs，單元測試可以直接用假的來源驅動。規則與數值見 ../notes/FAILOVER.txt。
//
// 時間：
//  - outTs：送給 OBS 的時間戳（約等於「現在」，連續遞增）。
//  - 內容時間 tC = outTs − align：這個區塊要放「多久以前被麥克風擷取的聲音」。
//    兩條路徑都依擷取時間取樣，所以切換時內容是同一個時刻（不跳、不重複）。
//  - align 只在走原始麥克風、且在空檔切回處理後人聲的那一刻調整。
#pragma once

#include <cstdint>
#include <deque>
#include <string>
#include <vector>

#include "../transport/bridge_transport.h"
#include "raw_ring.h"

namespace es { namespace bridge {

struct MixerConfig {
  std::uint32_t rate = 48000;       // OBS 的輸出取樣率
  std::uint32_t outChannels = 2;    // 1 或 2
  std::uint32_t blockFrames = 240;  // 每次輸出多少（5 ms）
  // 對齊與儲備
  double reserveMs = 60.0;          // OBS-only headroom for writer jitter. Does not buffer the headphone monitor.
  double rawReserveMs = 10.0;
  double initialAlignMs = 75.0;     // 初始值，之後在空檔自動調整
  double minAlignMs = 30.0, maxAlignMs = 250.0;
  double realignSlackMs = 30.0;     // 需要的 align 比目前小超過這麼多才縮短
  // 交叉淡化
  double xfadeToRawMs = 20.0;
  double xfadeToProcMs = 30.0;
  // 健康
  double heartbeatTimeoutMs = 250.0; // 引擎控制心跳超過這麼久沒更新＝引擎不在
  double stallMs = 15.0;             // 寫入位置這麼久沒前進＝停擺（配合緩衝餘量判斷）
  double rawStaleMs = 500.0;         // 備援來源這麼久沒有封包＝沒有聲音可用
  // 切回規則
  double stableMs[3] = {10000.0, 30000.0, 120000.0};  // 最近 10 分鐘第 1、2、3 次以上失敗後要求的連續健康時間
  double failureWindowMs = 600000.0;
  int lockoutCount = 3;              // 最近 10 分鐘失敗達到這個次數就停在原始麥克風
  double quietDb = -45.0;            // 空檔：備援來源的短時能量低於這個值
  double quietWindowMs = 150.0;    // 空檔要連續這麼久
  double quietWaitMs = 4000.0;       // 等空檔的上限，之後照樣交叉淡化切回
  // 靜音
  double muteFadeMs = 5.0, unmuteFadeMs = 10.0;
  // 漂移
  double slipThresholdMs = 1.0;      // 誤差超過這個值就每個區塊插入或丟掉 1 個 frame
  double jumpThresholdMs = 50.0;     // 誤差超過這個值直接跳（走處理後人聲時才會發生，會記錄）
};

// 處理後人聲的來源（BridgeReader，或測試用的假來源）
class ProcessedFeed {
 public:
  virtual ~ProcessedFeed() = default;
  virtual BridgeSnapshot snapshot() = 0;
  // 讀到 dst（交錯 2 聲道），回傳有效 frame 數
  virtual std::uint32_t read(std::uint64_t epoch, std::uint64_t pos, std::uint32_t frames, float* dst,
                             std::uint32_t& channels) = 0;
};

// 外部（OBS 端）提供的靜音資訊
struct ExternalIntent {
  bool backupConfigured = false;  // 使用者有指定備援來源，且該來源存在
  bool backupMuted = false;       // obs_source_muted(備援來源) 或停用
  // 備援來源開了按住說話／按住靜音：這種靜音只看得到封包旗標。不確定時當作有開。
  bool backupPushKeys = true;
};

enum class MixState { raw, toProcessed, processed, toRaw };

struct MixStats {
  MixState state = MixState::raw;
  std::uint32_t readerState = kRsIdle;
  std::uint32_t reason = kRrNone;
  bool armed = false, lockedOut = false, engineMuteLatched = false, muteGate = false;
  double alignMs = 0.0;
  double stableForMs = 0.0, stableNeededMs = 0.0;
  int failuresRecent = 0;
  std::uint64_t failovers = 0, returns = 0, hardCuts = 0, procUnderruns = 0, slips = 0, jumps = 0, rawGapBlocks = 0;
  std::uint64_t lastFailoverNs = 0;      // 決定切換的時間（單調時鐘）
  std::uint64_t lastWriterProgressNs = 0;// 最後一次看到寫入位置前進
  double lastXfadeMs = 0.0;              // 最近一次切到原始麥克風實際用的淡化長度
  double rawLevelDb = -120.0;
  double procAheadMs = 0.0;
};

class FailoverMixer {
 public:
  explicit FailoverMixer(const MixerConfig& cfg = MixerConfig{});
  const MixerConfig& config() const noexcept { return cfg_; }
  void setConfig(const MixerConfig& cfg);  // 會重設時間軸（只在設定改變時用）

  // 下一個區塊是否到期（now ≥ outTs + 區塊長度）。第一次呼叫時建立時間軸。
  bool due(std::uint64_t nowNs);
  // 產生一個區塊（cfg.blockFrames 個 frame），寫到 out（平面格式，cfg.outChannels 個聲道）。
  // 回傳這個區塊的 OBS 時間戳。
  std::uint64_t process(std::uint64_t nowNs, ProcessedFeed& feed, RawRing& raw, const ExternalIntent& ext,
                        float* const* out);

  // 使用者在 OBS 端按「重新啟用」：清掉失敗紀錄與鎖定（需要已經啟用）
  void clearLockout();
  // 使用者在 OBS 端把我們的來源取消靜音：清掉「引擎回報過靜音」的閂鎖
  void clearEngineMuteLatch() { engineMuteLatched_ = false; }
  // 備援來源換了（或剛設定）：重設原始路徑的游標
  void resetRaw() { rawPosValid_ = false; }

  const MixStats& stats() const noexcept { return st_; }
  static const char* stateName(MixState s);

 private:
  std::int64_t msToFrames(double ms) const { return static_cast<std::int64_t>(ms * cfg_.rate / 1000.0 + 0.5); }
  std::int64_t nsToFrames(std::int64_t ns) const;
  void updateArm(const BridgeSnapshot& s, std::uint64_t now);
  bool procHealthy(const BridgeSnapshot& s, std::uint64_t now, std::uint32_t& reason) const;
  std::int64_t procIdealPos(const BridgeSnapshot& s, std::int64_t tC) const;
  std::int64_t alignNeeded(const BridgeSnapshot& s, const RawRing::State& r, std::uint64_t now, bool rawFresh) const;
  std::int64_t rawIdealPos(const RawRing::State& r, std::int64_t tC) const;
  void beginFailover(std::uint64_t now, std::uint32_t reason, std::int64_t availFrames);
  void recordFailure(std::uint64_t now);
  double stableNeeded() const;
  // 依游標讀 n 個 frame，必要時插入／丟掉一個 frame 追上理想位置
  std::uint32_t readProc(ProcessedFeed& feed, const BridgeSnapshot& s, std::int64_t ideal, float* dst);
  std::uint32_t readRaw(const RawRing& raw, const RawRing::State& r, std::int64_t ideal, float* dst);

  MixerConfig cfg_;
  bool started_ = false;
  std::uint64_t outTs0_ = 0, outFrames_ = 0;
  std::int64_t alignNs_ = 0;
  MixState state_ = MixState::raw;
  std::int64_t xfadePos_ = 0, xfadeLen_ = 0;
  // 處理後人聲
  std::uint64_t epoch_ = 0;
  std::uint64_t procPos_ = 0;
  bool procPosValid_ = false;
  std::uint64_t lastW_ = 0;
  std::uint64_t lastWChangeNs_ = 0;
  std::uint64_t discBase_ = 0;
  // 啟用
  bool armed_ = false;
  std::uint64_t armToken_ = 0;
  bool lockedOut_ = false;
  std::deque<std::uint64_t> failures_;
  std::uint64_t stableSince_ = 0;
  std::uint64_t quietWaitStart_ = 0;
  // 備援
  std::uint64_t rawPos_ = 0;
  bool rawPosValid_ = false;
  std::uint64_t rawGen_ = 0;
  double rawLevel_ = 0.0;  // 最近一個區塊的能量
  double quietRunMs_ = 0.0;
  // 靜音
  bool engineMuteLatched_ = false;
  std::uint64_t mutedUntilNs_ = 0;  // 內容時間早於這個值的一律靜音
  std::uint64_t muteRawGeneration_ = 0, seenMuteReleases_ = 0;
  bool muteActiveNow_ = false;
  bool wasMuted_ = false;
  float gate_ = 1.0f;
  float procGain_ = 0.0f;  // 目前處理後路徑的增益（淡化中途也正確）
  float toRawStep_ = 1.0f;
  std::vector<float> procBuf_, rawBuf_;
  MixStats st_;
};

}}  // namespace es::bridge
