// SPDX-License-Identifier: GPL-2.0-or-later
// Keep the original OBS timestamps and sync offset. Moving those timestamps
// forward on a live source makes OBS pad the hole with silence.
#include <obs-module.h>
#include <util/platform.h>

#include "../../../engine/backing_delay.h"

#include <atomic>
#include <cstdint>
#include <cstring>
#include <new>

namespace {
constexpr uint64_t leaseNs = 6000000000ULL;

struct Filter {
	obs_source_t *self = nullptr;
	es::engine::BackingDelay pairs[(MAX_AV_PLANES + 1) / 2];
	uint32_t rate = 0, channels = 0, frames = 0, warm = 0;
	uint64_t last = 0;
	std::atomic<uint64_t> until{0};
};

void *create(obs_data_t *, obs_source_t *self)
{
	struct obs_audio_info info = {};
	if (!obs_get_audio_info(&info) || !info.samples_per_sec)
		return nullptr;
	auto *f = new (std::nothrow) Filter;
	if (!f)
		return nullptr;
	f->self = self;
	f->rate = info.samples_per_sec;
	f->channels = static_cast<uint32_t>(get_audio_channels(info.speakers));
	f->frames = (f->rate * 35 + 500) / 1000;
	for (uint32_t p = 0; p < f->channels && p < MAX_AV_PLANES; p += 2)
		f->pairs[p / 2].prepare(f->rate, static_cast<int>(f->frames));
	return f;
}

// An attachment in a saved scene is always inert on load. A running desk
// renews the delay only while the audience hears the processed voice.
void update(void *data, obs_data_t *settings)
{
	auto &f = *static_cast<Filter *>(data);
	const bool on = obs_data_get_int(settings, "delay_ms") == 35;
	obs_data_erase(settings, "delay_ms");
	auto *parent = obs_filter_get_parent(f.self);
	if (!parent || !on) {
		f.until.store(0);
		return;
	}
	const char *kind = obs_source_get_unversioned_id(parent);
	const char *uuid = obs_source_get_uuid(parent);
	if (uuid && kind && (std::strcmp(kind, "wasapi_output_capture") == 0 ||
			     std::strcmp(kind, "wasapi_process_output_capture") == 0) &&
	    std::strcmp(uuid, obs_data_get_string(settings, "target_uuid")) == 0)
		f.until.store(os_gettime_ns() + leaseNs);
	else
		f.until.store(0);
}

obs_audio_data *process(void *data, obs_audio_data *audio)
{
	auto &f = *static_cast<Filter *>(data);
	const uint64_t now = os_gettime_ns();
	// Fill the delay from real samples before fading in. Also do this on
	// resuming a dormant capture so an old tail cannot spill into a new song.
	if (now - f.last > 250000000ULL)
		f.warm = 0;
	f.last = now;
	const bool active = now < f.until.load() && f.warm >= f.frames;
	for (uint32_t p = 0; p < f.channels && p < MAX_AV_PLANES; p += 2) {
		auto *l = reinterpret_cast<float *>(audio->data[p]);
		auto *r = p + 1 < f.channels && p + 1 < MAX_AV_PLANES ? reinterpret_cast<float *>(audio->data[p + 1]) : nullptr;
		if (!l)
			continue;
		auto &delay = f.pairs[p / 2];
		if (!f.warm)
			delay.reset();
		delay.setDelay(active ? static_cast<int>(f.frames) : 0);
		for (uint32_t i = 0; i < audio->frames; ++i) {
			float pair[2];
			delay.next(l[i], r ? r[i] : 0.0f, pair);
			l[i] = pair[0];
			if (r)
				r[i] = pair[1];
		}
	}
	if (f.warm < f.frames)
		f.warm += audio->frames;
	return audio;
}
} // namespace

void es_register_backing_filter()
{
	struct obs_source_info info = {};
	info.id = "elitesand_backing_delay";
	info.type = OBS_SOURCE_TYPE_FILTER;
	info.output_flags = OBS_SOURCE_AUDIO;
	info.get_name = [](void *) { return obs_module_text("BackingDelay"); };
	info.create = create;
	info.update = update;
	info.filter_audio = process;
	info.destroy = [](void *data) { delete static_cast<Filter *>(data); };
	obs_register_source(&info);
}
