/*
Elitesand Vocal Bridge (OBS audio source plugin)
Copyright (C) 2026 Elitesand Pro contributors

This program is free software; you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation; either version 2 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License along
with this program. If not, see <https://www.gnu.org/licenses/>
*/

// 「聲嶼人聲」音訊來源。
//  - 從共享記憶體讀處理後的人聲（引擎寫入）。
//  - 從使用者指定的「備援麥克風」來源取濾鏡後的聲音（audio capture callback，不改它的濾鏡），
//    兩者依擷取時間對齊，由 FailoverMixer 決定走哪一條、何時交叉淡化。
//  - 待命：本來源在直播畫面中（active）時，暫時把備援來源的輸出軌道設為無（記下原值），
//    避免雙重人聲；本來源離開畫面、被刪除、換了備援、外掛卸載時還原。
//    不動備援來源的靜音旗標、音量、濾鏡、同步位移。
//  - 靜音意圖：備援來源的靜音（含按住靜音／按住說話、停用）、本來源的靜音、聲嶼端的靜音，
//    任一成立兩條路徑都靜音。
// 規則與數值見 ../../notes/FAILOVER.txt 與 PLUGIN.txt。

#include <obs-module.h>
#include <media-io/audio-io.h>
#include <util/platform.h>
#include <plugin-support.h>

#include <atomic>
#include <chrono>
#include <cstring>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "core/failover_mixer.h"
#include "transport/bridge_transport.h"

using namespace es::bridge;

namespace {

constexpr const char *kSourceId = "elitesand_vocal_bridge_source";
// 載入時接手待命後，最晚多久確認本來源是否在直播畫面中（不在就還原軌道）。
// 確認是排進 OBS 的 UI 執行緒做的：OBS 載入場景集合（也在 UI 執行緒）完成之前不會執行，
// 所以載入多久都不會在設定直播畫面之前誤判。
constexpr std::uint64_t kTakeoverGraceNs = 3000000000ull;

// 同一個 OBS 程序裡，一個備援來源只能被一個本來源接管（避免兩個實例互相還原軌道）
std::mutex g_ownedMutex;
std::set<std::string> g_owned;

class ReaderFeed final : public ProcessedFeed {
public:
	explicit ReaderFeed(BridgeReader &r) : r_(r) {}
	BridgeSnapshot snapshot() override { return r_.snapshot(); }
	std::uint32_t read(std::uint64_t e, std::uint64_t p, std::uint32_t f, float *d, std::uint32_t &c) override
	{
		return r_.read(e, p, f, d, c);
	}

private:
	BridgeReader &r_;
};

struct VocalBridge;
using BridgePtr = std::shared_ptr<VocalBridge>;

struct VocalBridge : std::enable_shared_from_this<VocalBridge> {
	obs_source_t *self = nullptr;

	// ---- 設定（UI 執行緒寫；工作執行緒讀，用 cfgM 保護）----
	std::mutex cfgM;
	std::string channel = "main";
	std::string wantBackupUuid;

	// ---- 備援來源的綁定（bindM 保護；UI 工作與 destroy 都會碰）----
	std::mutex bindM;
	obs_weak_source_t *backupWeak = nullptr;
	std::string boundUuid;
	std::string boundName;
	std::string bindError; // 給屬性頁顯示
	std::uint32_t savedMixers = 0;
	std::string savedFor; // savedMixers 屬於哪個 uuid
	bool standby = false;
	// 載入時場景檔裡已是待命（軌道 0＋saved_mixers）：直接接手，不先還原。
	// 這時還不知道本來源會不會在直播畫面中（OBS 載入完才設定），等到 takeoverDeadlineNs 再判斷。
	bool takeoverPending = false;
	std::atomic<std::uint64_t> takeoverDeadlineNs{0};
	std::atomic<bool> ignoreMixerSignal{false};
	std::atomic<bool> active{false};
	bool destroyed = false; // bindM 保護；destroy 之後排隊中的 UI 工作什麼都不做

	// ---- 工作執行緒 ----
	std::thread worker;
	std::atomic<bool> run{false};
	BridgeReader reader;
	ReaderFeed feed{reader};
	RawRing raw;
	FailoverMixer mixer;
	std::atomic<bool> reqClearLockout{false};
	std::atomic<bool> reqClearMuteLatch{false};
	std::atomic<bool> reqRebind{false};

	// ---- 給屬性頁的狀態 ----
	std::mutex stM;
	MixStats lastStats;
	uint64_t meterGeneration = 0, lastRead = 0, lastHeard = 0;
	uint32_t loudFrames = 0;
	double heardDb = -120.0;
	bool engineAttached = false;
	bool engineLive = false;
	std::uint32_t engineRate = 0;
	std::uint32_t obsRate = 0;
};

// 外掛卸載時仍存活的實例（卸載時還原所有待命中的備援來源）
std::mutex g_liveMutex;
std::set<VocalBridge *> g_live;

// ---------------------------------------------------------------- 工具

void queueUi(const BridgePtr &b, void (*fn)(VocalBridge &))
{
	struct Task {
		std::weak_ptr<VocalBridge> w;
		void (*fn)(VocalBridge &);
	};
	auto *t = new Task{b, fn};
	obs_queue_task(
		OBS_TASK_UI,
		[](void *p) {
			std::unique_ptr<Task> task(static_cast<Task *>(p));
			if (BridgePtr s = task->w.lock())
				task->fn(*s);
		},
		t, false);
}

obs_source_t *backupStrong(VocalBridge &b)
{
	std::lock_guard<std::mutex> lk(b.bindM);
	return b.backupWeak ? obs_weak_source_get_source(b.backupWeak) : nullptr;
}

void persistSaved(VocalBridge &b)
{
	obs_data_t *s = obs_source_get_settings(b.self);
	obs_data_set_int(s, "saved_mixers", b.savedMixers);
	obs_data_set_string(s, "saved_for_uuid", b.savedFor.c_str());
	obs_data_release(s);
}

// bindM 已持有
void setMixersQuiet(VocalBridge &b, obs_source_t *src, std::uint32_t m)
{
	b.ignoreMixerSignal.store(true);
	obs_source_set_audio_mixers(src, m);
	b.ignoreMixerSignal.store(false);
}

// 依「本來源是否在畫面中」套用或還原待命（bindM 已持有）
void applyStandbyLocked(VocalBridge &b)
{
	if (b.destroyed || !b.backupWeak)
		return;
	obs_source_t *src = obs_weak_source_get_source(b.backupWeak);
	if (!src)
		return;
	const bool want = b.active.load();
	const std::uint32_t cur = obs_source_get_audio_mixers(src);
	if (want)
		b.takeoverPending = false;
	if (!want && b.standby && b.takeoverPending) {
		// 載入時接手的待命：OBS 還沒設定好直播畫面，先不還原（避免還原後又待命造成短暫雙重人聲）
		obs_source_release(src);
		return;
	}
	if (want && !b.standby) {
		// A dedicated standby capture starts with zero tracks. Never give it
		// the previous microphone's saved routing after rebinding.
		if (cur != 0 || (b.savedMixers && b.savedFor != b.boundUuid)) {
			b.savedMixers = cur;
			b.savedFor = b.boundUuid;
			persistSaved(b);
		}
		setMixersQuiet(b, src, 0);
		b.standby = true;
		obs_log(LOG_INFO, "backup '%s' on standby (tracks 0x%x saved)", b.boundName.c_str(), b.savedMixers);
	} else if (!want && b.standby) {
		if (cur == 0 && b.savedMixers != 0 && b.savedFor == b.boundUuid)
			setMixersQuiet(b, src, b.savedMixers);
		b.standby = false;
		obs_log(LOG_INFO, "backup '%s' restored (tracks 0x%x)", b.boundName.c_str(), b.savedMixers);
	}
	obs_source_release(src);
}

void onBackupAudio(void *param, obs_source_t *src, const struct audio_data *d, bool muted)
{
	auto *b = static_cast<VocalBridge *>(param);
	const size_t ch = audio_output_get_channels(obs_get_audio());
	const float *planes[2] = {reinterpret_cast<const float *>(d->data[0]),
				  ch > 1 ? reinterpret_cast<const float *>(d->data[1]) : nullptr};
	b->raw.push(planes, ch > 1 ? 2 : 1, d->frames, d->timestamp, muted, obs_source_get_volume(src));
}

void onBackupMixers(void *param, calldata_t *cd)
{
	auto *b = static_cast<VocalBridge *>(param);
	if (b->ignoreMixerSignal.load())
		return;
	// 使用者在待命期間改了備援來源的軌道：當作新的原值，交給 UI 工作重新套用
	const std::uint32_t m = static_cast<std::uint32_t>(calldata_int(cd, "mixers"));
	if (m == 0)
		return;
	if (BridgePtr s = b->weak_from_this().lock()) {
		auto *source = static_cast<obs_source_t *>(calldata_ptr(cd, "source"));
		if (!source) return;
		struct P {
			std::weak_ptr<VocalBridge> w;
			std::uint32_t m;
			std::string uuid;
		};
		auto *p = new P{s, m, obs_source_get_uuid(source)};
		obs_queue_task(
			OBS_TASK_UI,
			[](void *x) {
				std::unique_ptr<P> pp(static_cast<P *>(x));
				BridgePtr bb = pp->w.lock();
				if (!bb)
					return;
				std::lock_guard<std::mutex> lk(bb->bindM);
				if (bb->destroyed || !bb->standby || !bb->backupWeak || bb->boundUuid != pp->uuid)
					return;
				bb->savedMixers = pp->m;
				bb->savedFor = bb->boundUuid;
				persistSaved(*bb);
				bb->standby = false;
				obs_log(LOG_INFO, "backup tracks changed by user to 0x%x while on standby; standby re-applied", pp->m);
				applyStandbyLocked(*bb);
			},
			p, false);
	}
}

void unbindLocked(VocalBridge &b, bool restore);

void onBackupRemoved(void *param, calldata_t *cd)
{
	auto *b = static_cast<VocalBridge *>(param);
	auto *source = static_cast<obs_source_t *>(calldata_ptr(cd, "source"));
	if (!source)
		return;
	if (BridgePtr s = b->weak_from_this().lock()) {
		// The UI task can run after rebind. Keep this exact source's weak
		// identity alive (not just its UUID), without keeping the source alive.
		using WeakSource = std::unique_ptr<obs_weak_source_t, decltype(&obs_weak_source_release)>;
		WeakSource removed(obs_source_get_weak_source(source), obs_weak_source_release);
		if (!removed)
			return;
		struct P {
			std::weak_ptr<VocalBridge> w;
			WeakSource source;
		};
		auto *p = new P{s, std::move(removed)};
		obs_queue_task(
			OBS_TASK_UI,
			[](void *x) {
				std::unique_ptr<P> pp(static_cast<P *>(x));
				BridgePtr bb = pp->w.lock();
				if (!bb)
					return;
				std::lock_guard<std::mutex> lk(bb->bindM);
				if (bb->destroyed || bb->backupWeak != pp->source.get())
					return;
				obs_log(LOG_WARNING, "backup source '%s' was removed", bb->boundName.c_str());
				unbindLocked(*bb, false);
				bb->bindError = obs_module_text("Status.BackupRemoved");
			},
			p, false);
	}
}

void onSelfMute(void *param, calldata_t *cd)
{
	auto *b = static_cast<VocalBridge *>(param);
	if (!calldata_bool(cd, "muted"))
		b->reqClearMuteLatch.store(true);
}

void unbindLocked(VocalBridge &b, bool restore)
{
	if (!b.backupWeak)
		return;
	obs_source_t *src = obs_weak_source_get_source(b.backupWeak);
	if (src) {
		obs_source_remove_audio_capture_callback(src, onBackupAudio, &b);
		signal_handler_t *sh = obs_source_get_signal_handler(src);
		signal_handler_disconnect(sh, "audio_mixers", onBackupMixers, &b);
		signal_handler_disconnect(sh, "remove", onBackupRemoved, &b);
		if (restore && b.standby && b.savedFor == b.boundUuid && obs_source_get_audio_mixers(src) == 0 && b.savedMixers != 0) {
			setMixersQuiet(b, src, b.savedMixers);
			obs_log(LOG_INFO, "backup '%s' restored (tracks 0x%x)", b.boundName.c_str(), b.savedMixers);
		}
		obs_source_release(src);
	}
	obs_weak_source_release(b.backupWeak);
	b.backupWeak = nullptr;
	b.standby = false;
	b.takeoverPending = false;
	b.takeoverDeadlineNs.store(0);
	{
		std::lock_guard<std::mutex> lk(g_ownedMutex);
		g_owned.erase(b.boundUuid);
	}
	b.boundUuid.clear();
	b.boundName.clear();
	b.raw.reset();
}

// File playback can queue audio far ahead of the capture clock. Packets
// arrive, but no samples may be readable when the microphone fails over.
bool liveAudioInput(obs_source_t *src)
{
	const auto flags = obs_source_get_output_flags(src);
	return obs_source_get_type(src) == OBS_SOURCE_TYPE_INPUT && (flags & OBS_SOURCE_AUDIO) &&
	       !(flags & OBS_SOURCE_CONTROLLABLE_MEDIA) && std::strcmp(obs_source_get_id(src), kSourceId) != 0;
}

// UI 執行緒：讓綁定與設定一致
void rebind(VocalBridge &b)
{
	std::string want;
	{
		std::lock_guard<std::mutex> lk(b.cfgM);
		want = b.wantBackupUuid;
	}
	std::lock_guard<std::mutex> lk(b.bindM);
	if (b.destroyed)
		return;
	if (b.backupWeak && b.boundUuid == want) {
		obs_source_t *s = obs_weak_source_get_source(b.backupWeak);
		if (s) {
			obs_source_release(s);
			applyStandbyLocked(b);
			return;
		}
	}
	unbindLocked(b, true);
	b.bindError.clear();
	if (want.empty())
		return;
	obs_source_t *src = obs_get_source_by_uuid(want.c_str());
	if (!src) {
		b.bindError = obs_module_text("Status.BackupMissing");
		return;
	}
	if (src == b.self || !liveAudioInput(src)) {
		b.bindError = obs_module_text("Status.BackupInvalid");
		// A legacy scene can have an old media source already on standby.
		// Keep ownership of its saved tracks until the user changes the
		// selection. Never silence a new source or unmute one on load.
		const bool savedMedia = src != b.self && (obs_source_get_output_flags(src) & OBS_SOURCE_CONTROLLABLE_MEDIA) &&
					b.savedFor == want && b.savedMixers != 0 && obs_source_get_audio_mixers(src) == 0;
		if (!savedMedia) {
			obs_source_release(src);
			return;
		}
	}
	{
		std::lock_guard<std::mutex> lk2(g_ownedMutex);
		if (g_owned.count(want)) {
			obs_source_release(src);
			b.bindError = obs_module_text("Status.BackupInUse");
			return;
		}
		g_owned.insert(want);
	}
	b.backupWeak = obs_source_get_weak_source(src);
	b.boundUuid = want;
	b.boundName = obs_source_get_name(src);
	// 上次 OBS 結束時若正在待命，場景檔裡存的是 0；直接接手待命（用我們記下的原值），不先還原
	if (b.savedFor == want && obs_source_get_audio_mixers(src) == 0 && b.savedMixers != 0) {
		b.standby = true;
		b.takeoverPending = true;
		b.takeoverDeadlineNs.store(os_gettime_ns() + kTakeoverGraceNs);
		obs_log(LOG_INFO, "backup '%s' standby taken over from saved scene (tracks 0x%x saved)",
			obs_source_get_name(src), b.savedMixers);
	}
	b.raw.reset(); // 混音器看到 generation 改變會自己重設游標
	signal_handler_t *sh = obs_source_get_signal_handler(src);
	signal_handler_connect(sh, "audio_mixers", onBackupMixers, &b);
	signal_handler_connect(sh, "remove", onBackupRemoved, &b);
	obs_source_add_audio_capture_callback(src, onBackupAudio, &b);
	obs_log(LOG_INFO, "backup bound to '%s'", b.boundName.c_str());
	obs_source_release(src);
	applyStandbyLocked(b);
}

// ---------------------------------------------------------------- 工作執行緒

const char *pathOf(MixState s)
{
	return FailoverMixer::stateName(s);
}

void workerMain(VocalBridge *b)
{
	std::uint64_t nextOpen = 0, nextRebind = 0;
	std::string openedChannel;
	MixState lastState = MixState::raw;
	std::uint32_t lastReaderState = 0xffffffffu;
	std::vector<float> l, r;
	while (b->run.load()) {
		const std::uint64_t now = os_gettime_ns();
		std::string ch;
		std::string want;
		{
			std::lock_guard<std::mutex> lk(b->cfgM);
			ch = b->channel;
			want = b->wantBackupUuid;
		}
		// OBS 的輸出格式（使用者改了取樣率時重設時間軸）
		audio_t *audio = obs_get_audio();
		const std::uint32_t rate = audio ? audio_output_get_sample_rate(audio) : 48000;
		const std::uint32_t chans = audio ? (audio_output_get_channels(audio) > 1 ? 2 : 1) : 2;
		if (rate != b->mixer.config().rate || chans != b->mixer.config().outChannels) {
			MixerConfig cfg = b->mixer.config();
			cfg.rate = rate;
			cfg.outChannels = chans;
			cfg.blockFrames = rate / 200; // 5 ms
			b->mixer.setConfig(cfg);
		}
		if (ch != openedChannel) {
			b->reader.close();
			openedChannel = ch;
			nextOpen = 0;
		}
		if (!b->reader.isOpen() && now >= nextOpen) {
			std::string err;
			b->reader.open(ch, err);
			nextOpen = now + 500000000ull;
		}
		if (b->reader.isOpen())
			b->reader.claimSlot(now);
		if (b->reqClearLockout.exchange(false))
			b->mixer.clearLockout();
		if (b->reqClearMuteLatch.exchange(false))
			b->mixer.clearEngineMuteLatch();

		ExternalIntent ext;
		if (obs_source_t *src = backupStrong(*b)) {
			ext.backupConfigured = true;
			ext.backupMuted = obs_source_muted(src) || !obs_source_enabled(src);
			ext.backupPushKeys = obs_source_push_to_talk_enabled(src) || obs_source_push_to_mute_enabled(src);
			obs_source_release(src);
		}
		// 備援來源還沒綁上（OBS 載入順序、來源後來才建立）：每秒請 UI 執行緒試一次
		if (!want.empty() && !ext.backupConfigured && now >= nextRebind) {
			nextRebind = now + 1000000000ull;
			if (BridgePtr s = b->weak_from_this().lock())
				queueUi(s, rebind);
		}
		// 載入時接手的待命：時間到了請 UI 執行緒確認本來源是否在直播畫面中
		{
			std::uint64_t dl = b->takeoverDeadlineNs.load();
			if (dl && now >= dl && b->takeoverDeadlineNs.compare_exchange_strong(dl, 0))
				if (BridgePtr s = b->weak_from_this().lock())
					queueUi(s, [](VocalBridge &bb) {
						std::lock_guard<std::mutex> lk(bb.bindM);
						if (bb.destroyed || !bb.takeoverPending)
							return;
						bb.takeoverPending = false;
						if (!bb.active.load() && obs_source_active(bb.self)) {
							// 已在直播畫面中、activate 回呼還沒到：維持待命（回呼到了也不會改變）
							obs_log(LOG_INFO, "backup '%s' standby kept (source is in program)",
								bb.boundName.c_str());
							return;
						}
						applyStandbyLocked(bb);
					});
		}
		if (b->reqRebind.exchange(false))
			if (BridgePtr s = b->weak_from_this().lock())
				queueUi(s, rebind);

		const std::uint32_t n = b->mixer.config().blockFrames;
		l.resize(n);
		r.resize(n);
		float *planes[2] = {l.data(), r.data()};
		// Count only completed, aligned raw reads. A media source can deliver
		// packets whose timestamps keep the mixer from reading any samples.
		const auto gaps = b->mixer.stats().rawGapBlocks;
		uint32_t processed = 0;
		bool loud = true;
		while (b->mixer.due(now)) {
			const std::uint64_t ts = b->mixer.process(now, b->feed, b->raw, ext, planes);
			processed += n;
			const auto &block = b->mixer.stats();
			loud = loud && !block.muteGate && block.rawLevelDb >= b->mixer.config().quietDb;
			struct obs_source_audio a = {};
			a.data[0] = reinterpret_cast<const uint8_t *>(l.data());
			if (chans > 1)
				a.data[1] = reinterpret_cast<const uint8_t *>(r.data());
			a.frames = n;
			a.speakers = chans > 1 ? SPEAKERS_STEREO : SPEAKERS_MONO;
			a.format = AUDIO_FORMAT_FLOAT_PLANAR;
			a.samples_per_sec = rate;
			a.timestamp = ts;
			obs_source_output_audio(b->self, &a);
		}
		const MixStats &st = b->mixer.stats();
		if (st.state != lastState || st.readerState != lastReaderState) {
			obs_log(LOG_INFO,
				"path=%s state=%u reason=%u armed=%d locked=%d failures10m=%d align_ms=%.1f "
				"xfade_ms=%.1f decided_ns=%llu writer_progress_ns=%llu now_ns=%llu",
				pathOf(st.state), st.readerState, st.reason, st.armed ? 1 : 0, st.lockedOut ? 1 : 0,
				st.failuresRecent, st.alignMs, st.lastXfadeMs, (unsigned long long)st.lastFailoverNs,
				(unsigned long long)st.lastWriterProgressNs, (unsigned long long)now);
			lastState = st.state;
			lastReaderState = st.readerState;
		}
		if (ReaderSlot *slot = b->reader.slot()) {
			slot->wantRate.store(rate, std::memory_order_relaxed);
			const std::uint32_t path = st.state == MixState::processed     ? kPathProcessed
						   : st.state == MixState::toRaw       ? kPathToRaw
						   : st.state == MixState::toProcessed ? kPathToProcessed
										       : kPathRaw;
			slot->path.store(path, std::memory_order_relaxed);
			slot->state.store(st.readerState, std::memory_order_relaxed);
			slot->reason.store(st.reason, std::memory_order_relaxed);
			slot->failuresRecent.store(static_cast<std::uint32_t>(st.failuresRecent), std::memory_order_relaxed);
			slot->stableNeededMs.store(static_cast<std::uint32_t>(st.stableNeededMs), std::memory_order_relaxed);
			slot->failoversTotal.store(st.failovers, std::memory_order_relaxed);
			slot->returnsTotal.store(st.returns, std::memory_order_relaxed);
			slot->underruns.store(st.procUnderruns, std::memory_order_relaxed);
			slot->lastFailoverNs.store(st.lastFailoverNs, std::memory_order_relaxed);
			slot->alignNs.store(static_cast<std::int64_t>(st.alignMs * 1e6), std::memory_order_relaxed);
			slot->muteIntent.store(st.muteGate ? 1u : 0u, std::memory_order_relaxed);
			b->reader.publishHeartbeat(now);
		}
		{
			std::lock_guard<std::mutex> lk(b->stM);
			b->lastStats = st;
			const auto packet = b->raw.state();
			if (packet.generation != b->meterGeneration || !ext.backupConfigured || packet.lastMuted ||
			    st.muteGate || gaps != st.rawGapBlocks || !packet.packets ||
			    now >= packet.lastPacketNs + static_cast<uint64_t>(b->mixer.config().rawStaleMs * 1e6)) {
				b->meterGeneration = packet.generation;
				b->lastRead = b->lastHeard = b->loudFrames = 0;
			} else if (processed) {
				b->lastRead = now;
				// Require 50 ms of non-quiet samples; idle polls do not count.
				const auto required = rate / 20;
				if (!loud) b->loudFrames = 0;
				else if (b->loudFrames < required) b->loudFrames += processed;
				if (b->loudFrames >= required) {
					b->lastHeard = now;
					b->heardDb = st.rawLevelDb;
				}
			}
			const BridgeSnapshot s = b->reader.snapshot();
			b->engineAttached = b->reader.isOpen();
			b->engineLive = s.epoch != 0 && s.heartbeatNs + 500000000ull > now;
			b->engineRate = s.sampleRate;
			b->obsRate = rate;
		}
		std::this_thread::sleep_for(std::chrono::milliseconds(2));
	}
}

// ---------------------------------------------------------------- 來源回呼

struct Holder {
	BridgePtr p;
};

const char *vbGetName(void *)
{
	return obs_module_text("SourceName");
}

void vbUpdate(void *data, obs_data_t *settings)
{
	BridgePtr b = static_cast<Holder *>(data)->p;
	std::string ch = obs_data_get_string(settings, "channel");
	if (!validChannelName(ch.c_str()))
		ch = "main";
	{
		std::lock_guard<std::mutex> lk(b->cfgM);
		b->channel = ch;
		b->wantBackupUuid = obs_data_get_string(settings, "backup_uuid");
	}
	rebind(*b); // update 在 UI 執行緒（或載入時）被呼叫
	// Undo can restore an unbound bridge's original saved routing. Refresh
	// the in-memory copy too, after unbind has returned the current tracks.
	if (!*obs_data_get_string(settings, "backup_uuid")) {
		std::lock_guard<std::mutex> lk(b->bindM);
		if (!b->backupWeak) {
			b->savedMixers = static_cast<std::uint32_t>(obs_data_get_int(settings, "saved_mixers"));
			b->savedFor = obs_data_get_string(settings, "saved_for_uuid");
		}
	}
}

void *vbCreate(obs_data_t *settings, obs_source_t *source)
{
	auto *h = new Holder{std::make_shared<VocalBridge>()};
	VocalBridge &b = *h->p;
	b.self = source;
	b.savedMixers = static_cast<std::uint32_t>(obs_data_get_int(settings, "saved_mixers"));
	b.savedFor = obs_data_get_string(settings, "saved_for_uuid");
	b.raw.setArrivalClock([](void *) { return os_gettime_ns(); }, nullptr);
	signal_handler_connect(obs_source_get_signal_handler(source), "mute", onSelfMute, &b);
	{
		std::lock_guard<std::mutex> lk(g_liveMutex);
		g_live.insert(&b);
	}
	vbUpdate(h, settings);
	b.run.store(true);
	b.worker = std::thread(workerMain, &b);
	return h;
}

void vbDestroy(void *data)
{
	auto *h = static_cast<Holder *>(data);
	VocalBridge &b = *h->p;
	b.run.store(false);
	if (b.worker.joinable())
		b.worker.join();
	signal_handler_disconnect(obs_source_get_signal_handler(b.self), "mute", onSelfMute, &b);
	{
		std::lock_guard<std::mutex> lk(b.bindM);
		unbindLocked(b, true);
		b.destroyed = true;
	}
	{
		std::lock_guard<std::mutex> lk(g_liveMutex);
		g_live.erase(&b);
	}
	b.reader.close();
	delete h;
}

void vbActivate(void *data)
{
	BridgePtr b = static_cast<Holder *>(data)->p;
	b->active.store(true);
	queueUi(b, [](VocalBridge &bb) {
		std::lock_guard<std::mutex> lk(bb.bindM);
		applyStandbyLocked(bb);
	});
}

void vbDeactivate(void *data)
{
	BridgePtr b = static_cast<Holder *>(data)->p;
	b->active.store(false);
	queueUi(b, [](VocalBridge &bb) {
		std::lock_guard<std::mutex> lk(bb.bindM);
		applyStandbyLocked(bb);
	});
}

void vbDefaults(obs_data_t *settings)
{
	obs_data_set_default_string(settings, "channel", "main");
	obs_data_set_default_string(settings, "backup_uuid", "");
}

bool addAudioSource(void *param, obs_source_t *src)
{
	auto *ctx = static_cast<std::pair<obs_property_t *, obs_source_t *> *>(param);
	if (src == ctx->second || !liveAudioInput(src))
		return true;
	obs_property_list_add_string(ctx->first, obs_source_get_name(src), obs_source_get_uuid(src));
	return true;
}

std::string statusText(VocalBridge &b)
{
	MixStats st;
	bool attached, live;
	std::uint32_t er, orate;
	{
		std::lock_guard<std::mutex> lk(b.stM);
		st = b.lastStats;
		attached = b.engineAttached;
		live = b.engineLive;
		er = b.engineRate;
		orate = b.obsRate;
	}
	std::string bindErr, boundName;
	{
		std::lock_guard<std::mutex> lk(b.bindM);
		bindErr = b.bindError;
		boundName = b.boundName;
	}
	std::string s;
	s += obs_module_text("Status.Engine");
	s += live ? obs_module_text("Status.EngineLive") : attached ? obs_module_text("Status.EngineStopped")
								     : obs_module_text("Status.EngineNotFound");
	if (live && er && er != orate) {
		s += "\n";
		s += obs_module_text("Status.RateMismatch");
	}
	s += "\n";
	s += obs_module_text("Status.Backup");
	s += boundName.empty() ? (bindErr.empty() ? obs_module_text("Status.BackupNone") : bindErr) : boundName;
	if (!boundName.empty() && !bindErr.empty())
		s += "\n" + bindErr;
	s += "\n";
	s += obs_module_text("Status.Path");
	switch (st.readerState) {
	case kRsProcessed:
		s += obs_module_text("Status.PathProcessed");
		break;
	case kRsLockedOut:
		s += obs_module_text("Status.PathLockedOut");
		break;
	case kRsNoBackup:
		s += obs_module_text("Status.PathNoBackup");
		break;
	case kRsWaitingQuiet:
		s += obs_module_text("Status.PathWaitingQuiet");
		break;
	case kRsWaitingStable: {
		char buf[160];
		snprintf(buf, sizeof buf, obs_module_text("Status.PathWaitingStable"), st.stableForMs / 1000.0,
			 st.stableNeededMs / 1000.0);
		s += buf;
		break;
	}
	default:
		s += obs_module_text("Status.PathIdle");
	}
	if (st.muteGate) {
		s += "\n";
		s += obs_module_text("Status.Muted");
	}
	char buf[200];
	snprintf(buf, sizeof buf, obs_module_text("Status.Counters"), (unsigned long long)st.failovers,
		 (unsigned long long)st.returns, st.failuresRecent, st.alignMs);
	s += "\n";
	s += buf;
	return s;
}

bool onClearLockout(obs_properties_t *, obs_property_t *, void *data)
{
	static_cast<Holder *>(data)->p->reqClearLockout.store(true);
	return false;
}

bool onRefresh(obs_properties_t *props, obs_property_t *, void *data)
{
	obs_property_t *p = obs_properties_get(props, "status");
	if (p)
		obs_property_set_long_description(p, statusText(*static_cast<Holder *>(data)->p).c_str());
	obs_data_t *s = obs_source_get_settings(static_cast<Holder *>(data)->p->self);
	obs_data_set_string(s, "status", statusText(*static_cast<Holder *>(data)->p).c_str());
	obs_data_release(s);
	return true;
}

obs_properties_t *vbProperties(void *data)
{
	auto *h = static_cast<Holder *>(data);
	obs_properties_t *props = obs_properties_create();
	obs_property_t *list = obs_properties_add_list(props, "backup_uuid", obs_module_text("Backup"),
						       OBS_COMBO_TYPE_LIST, OBS_COMBO_FORMAT_STRING);
	obs_property_list_add_string(list, obs_module_text("BackupNone"), "");
	std::pair<obs_property_t *, obs_source_t *> ctx{list, h ? h->p->self : nullptr};
	obs_enum_sources(addAudioSource, &ctx);
	obs_property_set_long_description(list, obs_module_text("Backup.Help"));
	obs_properties_add_text(props, "channel", obs_module_text("Channel"), OBS_TEXT_DEFAULT);
	obs_property_t *st = obs_properties_add_text(props, "status", obs_module_text("Status"), OBS_TEXT_INFO);
	if (h) {
		obs_data_t *s = obs_source_get_settings(h->p->self);
		obs_data_set_string(s, "status", statusText(*h->p).c_str());
		obs_data_release(s);
	}
	(void)st;
	obs_properties_add_button(props, "refresh", obs_module_text("Refresh"), onRefresh);
	obs_properties_add_button(props, "clear_lockout", obs_module_text("ClearLockout"), onClearLockout);
	obs_properties_add_text(props, "notice", obs_module_text("Notice"), OBS_TEXT_INFO);
	return props;
}

} // namespace

// Report the level already computed from the backup, even while processed
// audio is selected. Never count muted packets or a disconnected ring.
const char *es_check_backup(obs_source_t *source, const char *uuid, double &level, uint64_t &gaps)
{
	std::lock_guard<std::mutex> live(g_liveMutex);
	for (auto *b : g_live) {
		if (b->self != source) continue;
		std::lock_guard<std::mutex> bound(b->bindM);
		if (b->destroyed || !b->backupWeak || b->boundUuid != uuid) return "missing";
		auto packet = b->raw.state();
		const auto now = os_gettime_ns();
		const auto stale = static_cast<uint64_t>(MixerConfig{}.rawStaleMs * 1e6);
		if (!packet.packets || now >= packet.lastPacketNs + stale) return "stale";
		std::lock_guard<std::mutex> stats(b->stM);
		gaps = b->lastStats.rawGapBlocks;
		if (packet.lastMuted || b->lastStats.muteGate) return "muted";
		if (packet.generation != b->meterGeneration || !b->lastRead || now >= b->lastRead + stale)
			return "stale";
		if (b->lastHeard && now < b->lastHeard + 1500000000ull) {
			level = b->heardDb;
			return "signal";
		}
		level = b->lastStats.rawLevelDb;
		return "silent";
	}
	return "missing";
}

extern "C" void es_register_vocal_bridge_source(void)
{
	struct obs_source_info info = {};
	info.id = kSourceId;
	info.type = OBS_SOURCE_TYPE_INPUT;
	info.output_flags = OBS_SOURCE_AUDIO;
	info.get_name = vbGetName;
	info.create = vbCreate;
	info.destroy = vbDestroy;
	info.update = vbUpdate;
	info.get_defaults = vbDefaults;
	info.get_properties = vbProperties;
	info.activate = vbActivate;
	info.deactivate = vbDeactivate;
	info.icon_type = OBS_ICON_TYPE_AUDIO_INPUT;
	obs_register_source(&info);
}

extern "C" void es_vocal_bridge_unload(void)
{
	// 正常情況下來源在卸載前已經被銷毀（destroy 會還原）；這裡只是保險
	std::lock_guard<std::mutex> lk(g_liveMutex);
	for (VocalBridge *b : g_live) {
		std::lock_guard<std::mutex> lk2(b->bindM);
		unbindLocked(*b, true);
	}
}
