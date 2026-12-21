// SPDX-License-Identifier: GPL-2.0-or-later
// 測試用假麥克風：timecode 正弦（頻率可設），每 100 ms 開頭 2 ms 缺口；每 10 ms 送一個封包，
// 時間戳＝第一個 frame 的擷取時間（os_gettime_ns 時間域）。paused＝模擬裝置拔掉（不再送封包）。
#include <obs-module.h>
#include <media-io/audio-io.h>
#include <util/platform.h>

#include <atomic>
#include <chrono>
#include <cmath>
#include <thread>
#include <vector>

OBS_DECLARE_MODULE()

namespace {
struct TestSource {
	obs_source_t *self = nullptr;
	std::atomic<double> freq{3000.0};
	std::atomic<double> amp{0.5};
	std::atomic<bool> paused{false};
	std::atomic<bool> run{true};
	std::thread th;
};

void loop(TestSource *s)
{
	const double rate = 48000.0;
	const uint64_t t0 = os_gettime_ns();
	uint64_t produced = 0;
	std::vector<float> buf(480);
	while (s->run.load()) {
		const uint64_t now = os_gettime_ns();
		const uint64_t target = (uint64_t)((now - t0) * rate / 1e9);
		while (produced + 480 <= target) {
			const int64_t ts0 = (int64_t)t0 + (int64_t)(produced * 1e9 / rate);
			for (int i = 0; i < 480; ++i) {
				const int64_t tns = ts0 + (int64_t)(i * 1e9 / rate);
				const int64_t inSec = ((tns % 1000000000LL) + 1000000000LL) % 1000000000LL;
				const bool notch = (inSec % 100000000LL) < 2000000LL;
				buf[i] = notch ? 0.0f
					       : (float)(s->amp.load() *
							 std::sin(2 * M_PI * s->freq.load() * (double)inSec / 1e9));
			}
			if (!s->paused.load()) {
				struct obs_source_audio a = {};
				a.data[0] = (const uint8_t *)buf.data();
				a.frames = 480;
				a.speakers = SPEAKERS_MONO;
				a.format = AUDIO_FORMAT_FLOAT;
				a.samples_per_sec = 48000;
				a.timestamp = (uint64_t)ts0;
				obs_source_output_audio(s->self, &a);
			}
			produced += 480;
		}
		std::this_thread::sleep_for(std::chrono::milliseconds(2));
	}
}

const char *getName(void *) { return "ES Test Timecode Mic"; }
void update(void *d, obs_data_t *st)
{
	auto *s = (TestSource *)d;
	s->freq = obs_data_get_double(st, "frequency");
	s->amp = obs_data_get_double(st, "amplitude");
	s->paused = obs_data_get_bool(st, "paused");
}
void *create(obs_data_t *st, obs_source_t *src)
{
	auto *s = new TestSource;
	s->self = src;
	update(s, st);
	s->th = std::thread(loop, s);
	return s;
}
void destroy(void *d)
{
	auto *s = (TestSource *)d;
	s->run = false;
	s->th.join();
	delete s;
}
void defaults(obs_data_t *st)
{
	obs_data_set_default_double(st, "frequency", 3000.0);
	obs_data_set_default_double(st, "amplitude", 0.5);
	obs_data_set_default_bool(st, "paused", false);
}
} // namespace

bool obs_module_load(void)
{
	struct obs_source_info info = {};
	info.id = "es_test_timecode_mic";
	info.type = OBS_SOURCE_TYPE_INPUT;
	info.output_flags = OBS_SOURCE_AUDIO;
	info.get_name = getName;
	info.create = create;
	info.destroy = destroy;
	info.update = update;
	info.get_defaults = defaults;
	obs_register_source(&info);
	return true;
}
