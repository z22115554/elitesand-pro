// SPDX-License-Identifier: MPL-2.0
// 人聲橋接（引擎 → OBS 外掛）的共享記憶體版面，協定 v1。規格見 ../notes/TRANSPORT.txt。
//
// 一個寫入者（引擎）、多個讀取者（OBS 外掛的來源實例）。寫入者永遠不等讀取者：
// 讀取者自己記游標，讀完再檢查資料有沒有在讀的時候被覆寫（序號檢查）。
// 區塊內只放固定大小、與位址無關的欄位（std::atomic 的 32／64 位元整數必須 lock-free），
// 兩個程序可以把它映射在不同位址。
#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>

namespace es { namespace bridge {

constexpr std::uint32_t kMagic = 0x42565345u;  // "ESVB"（little-endian）
constexpr std::uint16_t kVersionMajor = 1;     // 版面不相容的改動才加；名稱也帶這個數字
constexpr std::uint16_t kVersionMinor = 0;     // 只在尾端加欄位或新的旗標
constexpr std::uint32_t kMaxChannels = 2;
constexpr std::uint32_t kCapacityFrames = 16384;  // 2 的次方；48 kHz 約 341 ms
constexpr std::uint32_t kReaderSlots = 8;
constexpr std::size_t kChannelNameMax = 16;  // 頻道名稱：[a-z0-9-]，1–16 字元

// header.status 的位元
enum StatusBits : std::uint64_t {
  kStRunning = 1ull << 0,      // 引擎正在產生音訊
  kStDeliverable = 1ull << 1,  // 音訊是有效的處理後人聲（沒有因故障、停止、控制中斷而被關掉）
  kStUserMuted = 1ull << 2,    // 使用者在聲嶼端靜音（靜音意圖）
  kStMuteKnown = 1ull << 3,    // 這個引擎程序啟動後，父程序明確設定過靜音狀態（kStUserMuted 才有意義）
  kStStopping = 1ull << 4,     // 正在正常結束（不是當掉）
  kStRateMismatch = 1ull << 5, // 有讀取者要求的取樣率與目前不同（引擎下次啟動會改用讀取者的值）
};

// header.armState
enum ArmState : std::uint32_t {
  kArmUnknown = 0,    // 這個引擎程序還沒收到啟用／停用指令（例如剛被重啟）：讀取者沿用自己記住的狀態
  kArmArmed = 1,      // 使用者已啟用（armToken 是這次啟用的識別碼）
  kArmDisarmed = 2,   // 使用者明確停用，或聲嶼正常關閉
};

// 讀取者槽位回報的路徑與狀態（給引擎轉述給聲嶼）
enum ReaderPath : std::uint32_t { kPathRaw = 0, kPathProcessed = 1, kPathToRaw = 2, kPathToProcessed = 3 };
enum ReaderState : std::uint32_t {
  kRsIdle = 0,         // 還沒啟用：走原始麥克風
  kRsWaitingStable = 1,// 已啟用，等引擎穩定
  kRsWaitingQuiet = 2, // 已穩定，等空檔切回
  kRsProcessed = 3,    // 走處理後的人聲
  kRsLockedOut = 4,    // 短時間內失敗太多次：停在原始麥克風，等使用者重新啟用
  kRsNoBackup = 5,     // 沒有設定或找不到備援麥克風來源
};
enum ReaderReason : std::uint32_t {
  kRrNone = 0,
  kRrEngineGone = 1,       // 引擎心跳停止或寫入者消失
  kRrNotDeliverable = 2,   // 引擎回報輸出無效（故障、停止、控制中斷）
  kRrUnderrun = 3,         // 資料來不及（緩衝快用完）
  kRrWriterChanged = 4,    // 換了一個引擎程序
  kRrStopping = 5,         // 引擎正常結束
  kRrLockout = 6,          // 10 分鐘內失敗次數達上限
  kRrRateMismatch = 7,     // 取樣率不同
  kRrDisarmed = 8,         // 使用者停用
};

static_assert(std::atomic<std::uint64_t>::is_always_lock_free, "64-bit atomics must be lock-free for shared memory");
static_assert(std::atomic<std::uint32_t>::is_always_lock_free, "32-bit atomics must be lock-free for shared memory");

struct alignas(64) ReaderSlot {
  std::atomic<std::uint64_t> owner;         // 0 = 空；否則讀取者自選的亂數識別碼
  std::atomic<std::uint64_t> heartbeatNs;   // 讀取者最後更新時間（單調時鐘）
  std::atomic<std::uint64_t> pid;
  std::atomic<std::uint32_t> wantRate;      // 讀取者（OBS）的輸出取樣率
  std::atomic<std::uint32_t> path;          // ReaderPath
  std::atomic<std::uint32_t> state;         // ReaderState
  std::atomic<std::uint32_t> reason;        // ReaderReason（最後一次切到原始麥克風的原因）
  std::atomic<std::uint32_t> failuresRecent;// 最近 10 分鐘的故障切換次數
  std::atomic<std::uint32_t> stableNeededMs;// 目前要求的連續健康時間
  std::atomic<std::uint64_t> failoversTotal;
  std::atomic<std::uint64_t> returnsTotal;
  std::atomic<std::uint64_t> underruns;
  std::atomic<std::uint64_t> lastFailoverNs;
  std::atomic<std::int64_t> alignNs;        // 目前的對齊延遲（內容時間落後現在多少）
  std::atomic<std::uint32_t> muteIntent;    // 1 = 讀取者端判定使用者要靜音
  std::atomic<std::uint32_t> reserved0;
};

struct alignas(64) Header {
  // ---- 寫入者初始化時填、之後不變（讀取者在 writerEpoch 不為 0 後才讀）----
  std::uint32_t magic;
  std::uint16_t versionMajor;
  std::uint16_t versionMinor;
  std::uint32_t headerBytes;
  std::uint32_t totalBytes;
  std::uint32_t capacityFrames;
  std::uint32_t reserved1;
  // ---- 執行期（atomic）----
  std::atomic<std::uint64_t> writerEpoch;   // 0 = 沒有寫入者；每個寫入者程序一個亂數
  std::atomic<std::uint64_t> writerPid;
  std::atomic<std::uint64_t> heartbeatNs;   // 引擎控制執行緒每 10–50 ms 更新（單調時鐘）
  std::atomic<std::uint64_t> writeFrames;   // 這個 epoch 累計寫入的 frame 數（只增不減）
  std::atomic<std::uint64_t> status;        // StatusBits
  std::atomic<std::uint64_t> armToken;      // kArmArmed 時的識別碼（每次啟用都換）
  std::atomic<std::uint32_t> armState;      // ArmState
  std::atomic<std::uint32_t> sampleRate;    // 每個 epoch 開始時設定
  std::atomic<std::uint32_t> channels;      // 1 或 2
  std::atomic<std::uint32_t> blockFrames;   // 寫入者一次寫多少（參考值）
  // 錨點（序號鎖）：frame 編號 anchorFrame 的「擷取時間」是 anchorNs
  std::atomic<std::uint64_t> anchorSeq;
  std::atomic<std::uint64_t> anchorFrame;
  std::atomic<std::uint64_t> anchorNs;
  std::atomic<std::int64_t> latencyNs;      // 引擎估計：麥克風擷取到寫入共享記憶體的延遲
  std::atomic<std::uint64_t> discontinuities; // 寫入者端的不連續（引擎斷音、重設）
  std::atomic<std::uint64_t> engineXruns;
  ReaderSlot readers[kReaderSlots];
};

constexpr std::size_t alignUp(std::size_t v, std::size_t a) { return (v + a - 1) / a * a; }
constexpr std::size_t kHeaderBytes = alignUp(sizeof(Header), 64);
constexpr std::size_t kDataBytes = static_cast<std::size_t>(kCapacityFrames) * kMaxChannels * sizeof(float);
constexpr std::size_t kTotalBytes = kHeaderBytes + kDataBytes;

inline float* dataPtr(Header* h) { return reinterpret_cast<float*>(reinterpret_cast<char*>(h) + kHeaderBytes); }
inline const float* dataPtr(const Header* h) {
  return reinterpret_cast<const float*>(reinterpret_cast<const char*>(h) + kHeaderBytes);
}

// 頻道名稱檢查（1–16 個 [a-z0-9-]）
inline bool validChannelName(const char* s) {
  std::size_t n = 0;
  for (; s[n]; ++n) {
    const char c = s[n];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-')) return false;
    if (n >= kChannelNameMax) return false;
  }
  return n > 0;
}

}}  // namespace es::bridge
