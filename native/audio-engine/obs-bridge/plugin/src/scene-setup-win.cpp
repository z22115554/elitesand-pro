// SPDX-License-Identifier: GPL-2.0-or-later
// Windows-only, on the OBS UI thread. No web server, audio-thread work or scene-file editing.
#include <windows.h>
#include <mmdeviceapi.h>
#include <wrl/client.h>
#include <obs-module.h>
#include <obs-frontend-api.h>
#include <obs.hpp>
#include <util/config-file.h>
#include <plugin-support.h>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLocalServer>
#include <QLocalSocket>
#include <QTimer>
#include <algorithm>
#include <vector>
#include "transport/bridge_layout.h"

const char *es_check_backup(obs_source_t *, const char *, double &, uint64_t &);

namespace {
constexpr auto bridgeId = "elitesand_vocal_bridge_source";
constexpr auto micId = "wasapi_input_capture";
QLocalServer *server = nullptr;
using Microsoft::WRL::ComPtr;

QJsonObject result(const char *code)
{
	return {{"code", code}};
}

QString id(obs_source_t *source)
{
	return QString::fromUtf8(obs_source_get_uuid(source));
}

QString setting(obs_source_t *source, const char *key)
{
	OBSDataAutoRelease settings = obs_source_get_settings(source);
	return QString::fromUtf8(obs_data_get_string(settings, key));
}

// Match win-wasapi's capture default, which can differ from the multimedia default.
QString endpoint(IMMDeviceEnumerator *devices, const QString &key)
{
	ComPtr<IMMDevice> device;
	const HRESULT hr = key == "default"
		? devices->GetDefaultAudioEndpoint(eCapture, eCommunications, &device)
		: devices->GetDevice(reinterpret_cast<const wchar_t *>(key.utf16()), &device);
	DWORD state = 0;
	ComPtr<IMMEndpoint> ep;
	EDataFlow flow;
	LPWSTR raw = nullptr;
	if (FAILED(hr) || FAILED(device.As(&ep)) || FAILED(ep->GetDataFlow(&flow)) || flow != eCapture ||
	    FAILED(device->GetState(&state)) || !(state & DEVICE_STATE_ACTIVE) || FAILED(device->GetId(&raw)))
		return {};
	const QString canonical = QString::fromWCharArray(raw).toLower();
	CoTaskMemFree(raw);
	return canonical;
}

// For a new capture, use only the stream track. Never expand the track mask
// of a microphone that the broadcaster has already routed.
uint32_t streamTrack()
{
	auto cfg = obs_frontend_get_profile_config();
	if (!cfg || qstricmp(config_get_string(cfg, "Output", "Mode"), "Advanced") != 0) return 1;
	const auto index = config_get_int(cfg, "AdvOut", "TrackIndex");
	return index >= 1 && index <= MAX_AUDIO_MIXES ? 1u << (index - 1) : 0;
}

// What is running right now. The panel names these when it asks for a second confirmation.
QJsonArray outputs()
{
	QJsonArray list;
	if (obs_frontend_streaming_active()) list.append("stream");
	if (obs_frontend_recording_active()) list.append("record");
	if (obs_frontend_replay_buffer_active()) list.append("replay");
	if (obs_frontend_virtualcam_active()) list.append("virtualcam");
	return list;
}

// Decided here, on the UI thread, right before the first write: an output may have
// started after the panel last looked. Only an explicit confirmation gets past it.
bool needsConfirm(bool allowLive)
{
	return !allowLive && !outputs().isEmpty();
}

// silent: undoing also removes the only microphone this setup knows about.
QJsonObject liveResult(bool silent = false)
{
	return {{"code", "live"}, {"outputs", outputs()}, {"silent", silent}};
}

struct Inputs {
	std::vector<OBSSource> mics, bridges;
	static bool collect(void *data, obs_source_t *source)
	{
		auto &inputs = *static_cast<Inputs *>(data);
		if (obs_source_removed(source)) return true;
		const auto type = obs_source_get_unversioned_id(source);
		if (qstrcmp(type, micId) == 0) inputs.mics.emplace_back(source);
		if (qstrcmp(type, bridgeId) == 0) inputs.bridges.emplace_back(source);
		return true;
	}
};

bool audible(obs_source_t *source)
{
	return obs_source_active(source) && obs_source_enabled(source) && !obs_source_muted(source) &&
	       obs_source_get_volume(source) > 0 && obs_source_get_monitoring_type(source) == OBS_MONITORING_TYPE_NONE;
}

// Only this plugin's setup action creates a receipt. UUIDs and scene item IDs
// survive renames/restarts, while OBS-generated duplicates receive new IDs.
constexpr auto receiptKey = "elitesand_vocal_setup_v1";
// Further scenes the voice was added to. Kept apart, so a receipt written by an
// older plugin restores as before and an older plugin can still read ours.
constexpr auto scenesKey = "elitesand_vocal_scenes_v1";

QJsonObject readRecord(obs_source_t *source)
{
	OBSDataAutoRelease data = obs_source_get_private_settings(source);
	return QJsonDocument::fromJson(obs_data_get_string(data, receiptKey)).object();
}

QJsonArray readScenes(obs_source_t *source)
{
	OBSDataAutoRelease data = obs_source_get_private_settings(source);
	return QJsonDocument::fromJson(obs_data_get_string(data, scenesKey)).array();
}

QJsonObject settingsOf(obs_source_t *source)
{
	OBSDataAutoRelease settings = obs_source_get_settings(source);
	return QJsonDocument::fromJson(obs_data_get_json(settings)).object();
}

// Snapshot only sources we created. Standby bookkeeping and the property
// page's read-only status are not source edits.
QJsonObject snapshot(obs_sceneitem_t *item)
{
	auto source = obs_sceneitem_get_source(item);
	auto data = settingsOf(source);
	if (qstrcmp(obs_source_get_unversioned_id(source), bridgeId) == 0) {
		data.remove("saved_mixers");
		data.remove("saved_for_uuid");
		data.remove("status");
	}
	OBSDataAutoRelease keys = obs_hotkeys_save_source(source);
	return {{"item", obs_sceneitem_get_id(item)}, {"name", obs_source_get_name(source)},
		{"settings", data}, {"visible", obs_sceneitem_visible(item)}, {"locked", obs_sceneitem_locked(item)},
		{"enabled", obs_source_enabled(source)}, {"muted", obs_source_muted(source)},
		{"tracks", int(obs_source_get_audio_mixers(source))}, {"volume", obs_source_get_volume(source)},
		{"balance", obs_source_get_balance_value(source)}, {"sync", obs_source_get_sync_offset(source)},
		{"flags", int(obs_source_get_flags(source))}, {"monitor", int(obs_source_get_monitoring_type(source))},
		{"pushToTalk", obs_source_push_to_talk_enabled(source)}, {"pushToMute", obs_source_push_to_mute_enabled(source)},
		{"talkDelay", qint64(obs_source_get_push_to_talk_delay(source))},
		{"muteDelay", qint64(obs_source_get_push_to_mute_delay(source))},
		{"hotkeys", keys ? QJsonDocument::fromJson(obs_data_get_json(keys)).object() : QJsonObject{}}};
}

struct Place {
	OBSSource in;
	OBSSceneItem item;
};

std::vector<Place> itemsOf(obs_source_t *container)
{
	std::vector<Place> list;
	if (auto scene = obs_group_or_scene_from_source(container)) {
		obs_scene_enum_items(scene, [](obs_scene_t *owner, obs_sceneitem_t *item, void *param) {
			static_cast<std::vector<Place> *>(param)->push_back({obs_scene_get_source(owner), item});
			return true;
		}, &list);
	}
	return list;
}

// OBS keeps a deleted scene alive while another scene still shows it. Only the
// clean-up looks there (`deleted`), or a removed voice source would linger.
std::vector<OBSSource> containers(bool deleted = false)
{
	std::vector<OBSSource> list;
	obs_enum_all_sources([](void *param, obs_source_t *src) {
		if (obs_group_or_scene_from_source(src)) static_cast<std::vector<OBSSource> *>(param)->emplace_back(src);
		return true;
	}, &list);
	if (!deleted)
		list.erase(std::remove_if(list.begin(), list.end(),
					  [](const OBSSource &src) { return obs_source_removed(src); }), list.end());
	return list;
}

// Every scene and group that directly holds this source.
std::vector<Place> places(obs_source_t *source, bool deleted = false)
{
	std::vector<Place> list;
	for (auto &container : containers(deleted))
		for (auto &place : itemsOf(container))
			if (obs_sceneitem_get_source(place.item) == source) list.push_back(place);
	return list;
}

bool globalAudio(obs_source_t *source)
{
	for (uint32_t i = 0; i < MAX_CHANNELS; ++i) {
		OBSSourceAutoRelease slot = obs_get_output_source(i);
		if (slot == source) return true;
	}
	return false;
}

// Whether showing this scene plays the source, through nested scenes and groups too.
bool plays(obs_source_t *container, obs_source_t *source, bool hidden = false)
{
	for (auto &place : itemsOf(container)) {
		if (!hidden && !obs_sceneitem_visible(place.item)) continue;
		auto child = obs_sceneitem_get_source(place.item);
		if (child == source || plays(child, source, hidden)) return true;
	}
	return false;
}

// Reject references from a second scene, a group, a duplicated item, or a
// global OBS audio slot. Never unlink another part of the scene collection.
bool uniqueItem(obs_source_t *source)
{
	return !globalAudio(source) && places(source).size() == 1;
}

// Was this item added by addScenes()? `key` is "item" for the voice, "mic" for its backup.
bool addedHere(const QJsonArray &scenes, const Place &place, const char *key)
{
	for (const auto &value : scenes) {
		const auto entry = value.toObject();
		if (entry["scene"] == id(place.in) && entry[key].toInteger(-1) == obs_sceneitem_get_id(place.item)) return true;
	}
	return false;
}

// Only for sources this setup created: placing them in more scenes, or deleting the
// first scene, is not an edit to the source itself.
bool unchanged(obs_source_t *source, obs_sceneitem_t *home, const QJsonObject &saved)
{
	if (saved.isEmpty() || obs_source_filter_count(source) || globalAudio(source)) return false;
	if (home) return snapshot(home) == saved;
	const auto where = places(source);
	if (where.empty()) return false;
	auto now = snapshot(where.front().item), then = saved;
	for (auto key : {"item", "visible", "locked"}) {
		now.remove(key);
		then.remove(key);
	}
	return now == then;
}

// The scene that was wired first. It may be another one than the scene on air.
OBSSource homeOf(const QJsonObject &record)
{
	OBSSourceAutoRelease home = obs_get_source_by_uuid(record["scene"].toString().toUtf8().constData());
	return home && obs_scene_from_source(home) && !obs_source_removed(home) ? OBSSource(home.Get()) : OBSSource();
}

obs_sceneitem_t *homeItem(obs_source_t *home, obs_source_t *source)
{
	auto scene = home ? obs_scene_from_source(home) : nullptr;
	return scene ? obs_scene_find_source(scene, obs_source_get_name(source)) : nullptr;
}

// The copies addScenes() made that are still there.
std::vector<OBSSceneItem> additions(obs_source_t *bridge, obs_source_t *mic)
{
	const auto scenes = readScenes(bridge);
	std::vector<OBSSceneItem> list;
	for (auto &place : places(bridge, true))
		if (addedHere(scenes, place, "item")) list.push_back(place.item);
	if (mic)
		for (auto &place : places(mic, true))
			if (addedHere(scenes, place, "mic")) list.push_back(place.item);
	return list;
}

bool restorable(obs_source_t *bridge, obs_source_t *mic, const QJsonObject &record)
{
	// Wired by hand, then shown in more scenes from the panel: only those copies are ours.
	if (bridge && record.isEmpty()) return !additions(bridge, mic).empty();
	if (record.isEmpty() || record["bridge"] != id(bridge) ||
	    record["channel"] != setting(bridge, "channel") || record["backup"] != setting(bridge, "backup_uuid") ||
	    record["backup"] != (mic ? id(mic) : QString())) return false;
	const auto home = homeOf(record);
	auto item = homeItem(home, bridge);
	if (item && record["item"].toInteger(-1) != obs_sceneitem_get_id(item)) return false;
	if (record.contains("newBridge")) {
		if (!unchanged(bridge, item, record["newBridge"].toObject())) return false;
	} else {
		// The user's own source: beyond the first one, only placements made here may exist.
		if (!item || !record["before"].isObject() || globalAudio(bridge)) return false;
		const auto scenes = readScenes(bridge);
		int own = 0;
		for (auto &place : places(bridge)) own += !addedHere(scenes, place, "item");
		if (own != 1) return false;
	}
	if (!mic) return !record.contains("newMic");
	if (qstrcmp(obs_source_get_unversioned_id(mic), micId) != 0 ||
	    setting(mic, "device_id") != record["device"]) return false;
	OBSDataAutoRelease s = obs_source_get_settings(bridge);
	const auto saved = obs_data_get_int(s, "saved_mixers");
	const auto tracks = record["tracks"].toInt(-1);
	if (saved && (saved != tracks || setting(bridge, "saved_for_uuid") != id(mic))) return false;
	if (record.contains("newMic"))
		return !tracks && unchanged(mic, homeItem(home, mic), record["newMic"].toObject());
	const auto current = int(obs_source_get_audio_mixers(mic));
	return tracks > 0 && (current == tracks || (!current && saved == tracks));
}

QJsonObject restore(obs_source_t *bridge, obs_source_t *mic, const QJsonObject &record, bool allowLive)
{
	if (!restorable(bridge, mic, record)) return result(record.isEmpty() ? "no_restore" : "conflict");
	if (needsConfirm(allowLive)) return liveResult(!record.isEmpty() && (!mic || record.contains("newMic")));
	if (record.isEmpty()) {
		obs_frontend_save();
		for (auto &item : additions(bridge, mic)) obs_sceneitem_remove(item);
		OBSDataAutoRelease own = obs_source_get_private_settings(bridge);
		obs_data_erase(own, scenesKey);
		obs_frontend_save();
		return result("restored");
	}
	// Sources created here leave every scene. Of the user's own, only the copies added here.
	const auto scenes = readScenes(bridge);
	std::vector<OBSSceneItem> remove;
	for (auto &place : places(bridge, true))
		if (record.contains("newBridge") || addedHere(scenes, place, "item")) remove.push_back(place.item);
	if (mic)
		for (auto &place : places(mic, true))
			if (record.contains("newMic") || addedHere(scenes, place, "mic")) remove.push_back(place.item);
	obs_frontend_save();
	// Unbind synchronously before removing anything. The bridge returns the
	// original source's tracks via its normal unbind path, even with references held.
	OBSDataAutoRelease settings = obs_source_get_settings(bridge);
	obs_data_set_string(settings, "backup_uuid", "");
	obs_source_update(bridge, nullptr);
	if (mic && int(obs_source_get_audio_mixers(mic)) != record["tracks"].toInt()) {
		obs_data_set_string(settings, "backup_uuid", obs_source_get_uuid(mic));
		obs_source_update(bridge, nullptr);
		return result("conflict");
	}
	OBSDataAutoRelease data = obs_source_get_private_settings(bridge);
	obs_data_erase(data, receiptKey);
	obs_data_erase(data, scenesKey);
	if (!record.contains("newBridge")) {
		const auto before = record["before"].toObject();
		for (auto key : {"backup_uuid", "saved_for_uuid", "saved_mixers"}) {
			if (!before.contains(key)) obs_data_unset_user_value(settings, key);
			else if (before[key].isDouble()) obs_data_set_int(settings, key, before[key].toInteger());
			else obs_data_set_string(settings, key, before[key].toString().toUtf8().constData());
		}
		obs_source_update(bridge, nullptr);
	}
	for (auto &item : remove) obs_sceneitem_remove(item);
	obs_frontend_save();
	return result("restored");
}

// A microphone viewers would hear. The backup counts while it waits with no tracks.
bool openMic(obs_source_t *source, obs_source_t *backup)
{
	return qstrcmp(obs_source_get_unversioned_id(source), micId) == 0 && obs_source_enabled(source) &&
	       !obs_source_muted(source) && obs_source_get_volume(source) > 0 &&
	       (source == backup || obs_source_get_audio_mixers(source));
}

// The one voice source on this channel, or nothing if that is ambiguous.
obs_source_t *findBridge(const Inputs &inputs, const QString &channel)
{
	obs_source_t *bridge = nullptr;
	for (auto &item : inputs.bridges) {
		if (setting(item, "channel") != channel) continue;
		if (bridge) return nullptr;
		bridge = item;
	}
	return bridge;
}

OBSSource backupOf(obs_source_t *bridge)
{
	const auto uuid = bridge ? setting(bridge, "backup_uuid") : QString();
	OBSSourceAutoRelease mic = uuid.isEmpty() ? nullptr : obs_get_source_by_uuid(uuid.toUtf8().constData());
	return mic && !obs_source_removed(mic) ? OBSSource(mic.Get()) : OBSSource();
}

// Read-only. `voice` is whether the scene has an open microphone today: the panel
// never suggests opening one in a scene that was silent on purpose.
QJsonObject listScenes(obs_source_t *program, const QString &channel)
{
	Inputs inputs;
	obs_enum_sources(Inputs::collect, &inputs);
	auto bridge = findBridge(inputs, channel);
	const auto mic = backupOf(bridge);
	QJsonArray list;
	obs_frontend_source_list scenes = {};
	obs_frontend_get_scenes(&scenes);
	for (size_t i = 0; i < scenes.sources.num; ++i) {
		auto source = scenes.sources.array[i];
		bool voice = false;
		for (auto &input : inputs.mics)
			if (openMic(input, mic) && (globalAudio(input) || plays(source, input))) voice = true;
		const char *state = !bridge ? "off" : plays(source, bridge) ? "on" : plays(source, bridge, true) ? "hidden" : "off";
		list.append(QJsonObject{{"id", id(source)}, {"name", obs_source_get_name(source)}, {"state", state}, {"voice", voice}});
	}
	obs_frontend_source_list_free(&scenes);
	return {{"code", "ready"}, {"id", id(program)}, {"scene", obs_source_get_name(program)}, {"scenes", list}};
}

// Show the same voice source, and its backup unless that is global, in more scenes.
// One source in several scenes keeps playing across a scene change.
QJsonObject addScenes(const QString &channel, const QJsonArray &wanted, bool allowLive)
{
	Inputs inputs;
	obs_enum_sources(Inputs::collect, &inputs);
	auto bridge = findBridge(inputs, channel);
	if (!bridge) return result("conflict");
	const auto mic = backupOf(bridge);
	if (!mic && !setting(bridge, "backup_uuid").isEmpty()) return result("check_mic");
	if (wanted.isEmpty() || wanted.size() > 200) return result("invalid");
	std::vector<OBSSource> targets;
	bool active = false;
	for (const auto &value : wanted) {
		OBSSourceAutoRelease source = obs_get_source_by_uuid(value.toString().toUtf8().constData());
		if (!source || obs_source_removed(source) || !obs_scene_from_source(source)) return result("changed");
		active = active || obs_source_active(source);
		targets.emplace_back(source.Get());
	}
	if (active && needsConfirm(allowLive)) return liveResult();
	// A scene used inside another one goes first, so the outer scene inherits it.
	std::vector<OBSSource> ordered, rest;
	for (auto &inner : targets) {
		const bool nested = std::any_of(targets.begin(), targets.end(),
						[&](const OBSSource &outer) { return plays(outer, inner); });
		(nested ? ordered : rest).push_back(inner);
	}
	ordered.insert(ordered.end(), rest.begin(), rest.end());
	const bool withMic = mic && !globalAudio(mic);
	int added = 0;
	QJsonArray skipped;
	obs_frontend_save();
	OBSDataAutoRelease data = obs_source_get_private_settings(bridge);
	for (auto &target : ordered) {
		if (plays(target, bridge)) continue;
		bool busy = plays(target, bridge, true); // Switched off by the user in OBS.
		for (auto &input : inputs.mics)
			if (input.Get() != mic.Get() && openMic(input, nullptr) && plays(target, input)) busy = true;
		for (auto &input : inputs.bridges)
			if (input.Get() != bridge && plays(target, input)) busy = true;
		// Some scene already plays the voice and also shows this one: it would be heard twice there.
		for (auto &outer : containers())
			if (plays(outer, target) && plays(outer, bridge)) busy = true;
		auto scene = obs_scene_from_source(target);
		auto item = busy ? nullptr : obs_scene_add(scene, bridge);
		if (!item) {
			skipped.append(obs_source_get_name(target));
			continue;
		}
		QJsonObject entry{{"scene", id(target)}, {"item", obs_sceneitem_get_id(item)}};
		if (withMic && !plays(target, mic, true))
			if (auto spare = obs_scene_add(scene, mic)) entry["mic"] = obs_sceneitem_get_id(spare);
		// Written after each scene, so a run that stops halfway can still be undone.
		auto scenes = readScenes(bridge);
		scenes.append(entry);
		obs_data_set_string(data, scenesKey, QJsonDocument(scenes).toJson(QJsonDocument::Compact).constData());
		++added;
	}
	obs_frontend_save();
	return {{"code", "added"}, {"added", added}, {"skipped", skipped}};
}

QJsonObject inspectRouting(obs_source_t *program, const QString &channel, bool undo, bool allowLive = false)
{
	Inputs inputs;
	obs_enum_sources(Inputs::collect, &inputs);
	const auto mask = streamTrack();
	int track = 0;
	for (auto bits = mask; bits; bits >>= 1) ++track;
	obs_audio_info info{};
	obs_get_audio_info(&info);
	const auto running = outputs();
	obs_source_t *bridge = nullptr;
	int active = 0, matching = 0;
	for (auto &item : inputs.bridges) {
		if (obs_source_active(item)) ++active;
		if (setting(item, "channel") != channel) continue;
		++matching;
		if (!bridge || obs_source_active(item)) bridge = item;
	}
	const auto uuid = bridge ? setting(bridge, "backup_uuid") : QString();
	OBSSourceAutoRelease mic = uuid.isEmpty() ? nullptr : obs_get_source_by_uuid(uuid.toUtf8().constData());
	bool shared = false;
	for (auto &item : inputs.bridges) {
		if (mic && item.Get() != bridge && setting(item, "backup_uuid") == uuid) shared = true;
	}
	const auto record = bridge ? readRecord(bridge) : QJsonObject{};
	if (undo) {
		if (matching > 1 || shared) return result("conflict");
		return restore(bridge, mic, record, allowLive);
	}

	const bool monitoring = bridge && obs_source_get_monitoring_type(bridge) != OBS_MONITORING_TYPE_NONE;
	bool duplicate = active > 1 || monitoring;
	for (auto &item : inputs.mics) {
		if (!obs_source_active(item) || !obs_source_enabled(item) || obs_source_muted(item) ||
		    obs_source_get_volume(item) <= 0) continue;
		if (obs_source_get_monitoring_type(item) != OBS_MONITORING_TYPE_NONE ||
		    (active && (obs_source_get_audio_mixers(item) & mask))) duplicate = true;
	}
	const char *state = "ok";
	if (matching > 1 || active > 1 || shared) state = "conflict";
	else if (!bridge) state = active ? "wrong_channel" : "missing";
	else if (!obs_source_active(bridge)) state = "inactive";
	else if (obs_source_muted(bridge) || !obs_source_enabled(bridge) || obs_source_get_volume(bridge) <= 0) state = "muted";
	const bool routed = bridge && obs_source_get_monitoring_type(bridge) != OBS_MONITORING_TYPE_MONITOR_ONLY &&
			    (obs_source_get_audio_mixers(bridge) & mask);
	double level = -120.0;
	uint64_t gaps = 0;
	const char *backup = uuid.isEmpty() && bridge ? "none" : "missing";
	QString device;
	if (mic && !obs_source_removed(mic)) {
		if (qstrcmp(obs_source_get_unversioned_id(mic), micId) == 0) {
			device = setting(mic, "device_id");
			if (device == "default") {
				ComPtr<IMMDeviceEnumerator> enumerator;
				if (SUCCEEDED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_INPROC_SERVER,
							      IID_PPV_ARGS(&enumerator))))
					device = endpoint(enumerator.Get(), device);
			}
		}
		if (!obs_source_active(mic)) backup = "inactive";
		else if (obs_source_muted(mic) || !obs_source_enabled(mic) || obs_source_get_volume(mic) <= 0)
			backup = "muted";
		else backup = es_check_backup(bridge, obs_source_get_uuid(mic), level, gaps);
	}
	// api 2: writes accept allowLive / createMic. Older plugins must be reinstalled first.
	return {{"code", "ready"}, {"api", 2}, {"id", id(program)}, {"scene", obs_source_get_name(program)},
		{"live", !running.isEmpty()}, {"outputs", running},
		{"rate", int(info.samples_per_sec)}, {"streamTrack", track}, {"bridge", state}, {"trackOk", routed},
		{"duplicate", duplicate}, {"backup", backup}, {"backupLevelDb", level}, {"backupDevice", device}, {"backupGaps", double(gaps)},
		{"canRestore", matching == 1 && !shared && restorable(bridge, mic, record)},
		{"multi", true}, {"here", !bridge ? "off" : plays(program, bridge) ? "on" : plays(program, bridge, true) ? "hidden" : "off"},
		{"places", bridge ? int(places(bridge).size()) : 0}};
}

QJsonObject setup(const QJsonObject &request)
{
	OBSSourceAutoRelease program = obs_frontend_get_current_scene();
	auto scene = program ? obs_scene_from_source(program) : nullptr;
	if (!scene) return result("no_scene");
	const auto sceneName = QString::fromUtf8(obs_source_get_name(program));
	const auto action = request["action"].toString();
	if (action == "inspect")
		return {{"code", "ready"}, {"scene", sceneName}, {"id", id(program)}};
	const auto channel = request["channel"].toString().toUtf8();
	if (!es::bridge::validChannelName(channel.constData()) || channel.contains('\0')) return result("invalid");
	if (action == "check") return inspectRouting(program, QString::fromUtf8(channel), false);
	if (action == "scenes") return listScenes(program, QString::fromUtf8(channel));
	if (request["id"] != id(program) || request["scene"] != sceneName) return result("changed");
	const bool allowLive = request["allowLive"].toBool();
	if (action == "restore") return inspectRouting(program, QString::fromUtf8(channel), true, allowLive);
	if (action == "add") return addScenes(QString::fromUtf8(channel), request["scenes"].toArray(), allowLive);
	if (action != "setup") return result("invalid");
	const auto primary = request["input"].toString();
	const auto selected = request["backup"].toString();
	const bool exclusive = request["exclusive"].toBool();
	const bool solo = exclusive && request["backup"].isString() && selected.isEmpty();
	if (primary.isEmpty() || (!solo && selected.isEmpty()) || primary == "default" || selected == "default" ||
	    (primary == selected) == exclusive)
		return result("invalid");
	ComPtr<IMMDeviceEnumerator> devices;
	if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_INPROC_SERVER,
				    IID_PPV_ARGS(&devices)))) return result("device");
	const auto backup = solo ? QString() : endpoint(devices.Get(), selected);
	const auto main = endpoint(devices.Get(), primary);
	if ((!solo && backup.isEmpty()) || main.isEmpty() || (main == backup) == exclusive) return result("device");

	Inputs inputs;
	obs_enum_sources(Inputs::collect, &inputs);
	obs_source_t *mic = nullptr, *existing = nullptr;
	for (auto &item : inputs.mics) {
		const auto key = endpoint(devices.Get(), setting(item, "device_id"));
		if (exclusive && key == main) return result("occupied");
		if (!solo && key == backup) {
			if (mic || !audible(item)) return result("check_mic");
			mic = item;
		} else if (obs_source_active(item) && !obs_source_muted(item) && obs_source_get_audio_mixers(item)) {
			return result("other_mic");
		}
	}
	for (auto &item : inputs.bridges) {
		if (setting(item, "channel") == QString::fromUtf8(channel) || obs_source_active(item)) {
			if (existing || !audible(item) || setting(item, "channel") != QString::fromUtf8(channel) ||
			    !obs_scene_find_source(scene, obs_source_get_name(item))) return result("conflict");
			existing = item;
		}
		if (mic && setting(item, "backup_uuid") == id(mic) && existing != item.Get())
			return result("conflict");
	}
	if (existing) {
		const auto bound = setting(existing, "backup_uuid");
		if (!bound.isEmpty())
			return result(mic && bound == id(mic) && obs_source_get_audio_mixers(existing) ? "already" : "conflict");
		if (!obs_source_get_audio_mixers(existing)) return result("conflict");
		if (solo) return result("solo");
		if (!readRecord(existing).isEmpty() || !uniqueItem(existing)) return result("conflict");
	}
	const uint32_t tracks = mic ? obs_source_get_audio_mixers(mic) : streamTrack();
	if (!tracks) return result("check_mic");
	if (!obs_source_get_display_name(micId) || !obs_source_get_display_name(bridgeId)) return result("missing");
	// Adding a second capture of the microphone is the broadcaster's choice, never a silent default.
	if (!mic && !solo && !request["createMic"].toBool()) return result("need_mic");
	if (needsConfirm(allowLive)) return liveResult();
	// Save before attaching. Existing mic filters, volume, mute and original tracks stay
	// under the bridge's normal standby/restore mechanism. Never unmute a source.
	obs_frontend_save();
	OBSSourceAutoRelease created;
	obs_sceneitem_t *added = nullptr;
	if (!mic && !solo) {
		OBSDataAutoRelease settings = obs_data_create();
		obs_data_set_string(settings, "device_id", selected.toUtf8().constData());
		created = obs_source_create(micId, obs_module_text("SetupMic"), settings, nullptr);
		if (!created) return result("failed");
		mic = created;
		// This capture exists solely as the fallback, never as a second live output.
		obs_source_set_audio_mixers(mic, 0);
		added = obs_scene_add(scene, mic);
		if (!added) return result("failed");
	}
	OBSDataAutoRelease settings = obs_data_create();
	obs_data_set_string(settings, "channel", channel.constData());
	obs_data_set_string(settings, "backup_uuid", mic ? obs_source_get_uuid(mic) : "");
	QJsonObject record{{"scene", id(program)}, {"channel", QString::fromUtf8(channel)},
			   {"backup", mic ? id(mic) : QString()}, {"device", mic ? setting(mic, "device_id") : QString()},
			   {"tracks", mic && !added ? int(tracks) : 0}};
	if (added) record["newMic"] = snapshot(added);
	OBSSourceAutoRelease createdBridge;
	auto bridge = existing;
	obs_sceneitem_t *bridgeItem = nullptr;
	if (existing) {
		bridgeItem = obs_scene_find_source(scene, obs_source_get_name(existing));
		const auto prior = settingsOf(existing);
		QJsonObject before;
		for (auto key : {"backup_uuid", "saved_mixers", "saved_for_uuid"})
			if (prior.contains(key)) before[key] = prior[key];
		record["before"] = before;
		obs_source_update(existing, settings);
	} else {
		createdBridge = obs_source_create(bridgeId, obs_module_text("SourceName"), settings, nullptr);
		bridge = createdBridge;
		if (bridge) {
			obs_source_set_audio_mixers(bridge, tracks);
			bridgeItem = obs_scene_add(scene, bridge);
		}
		if (!bridgeItem) {
			if (added) obs_sceneitem_remove(added);
			return result("failed");
		}
		record["newBridge"] = snapshot(bridgeItem);
	}
	record["bridge"] = id(bridge);
	record["item"] = obs_sceneitem_get_id(bridgeItem);
	OBSDataAutoRelease data = obs_source_get_private_settings(bridge);
	obs_data_set_string(data, receiptKey, QJsonDocument(record).toJson(QJsonDocument::Compact).constData());
	obs_frontend_save();
	return result(solo ? "solo" : added ? "created" : "linked");
}

void acceptSetup()
{
	while (auto *socket = server->nextPendingConnection()) {
		socket->setParent(server);
		ULONG session = 0;
		DWORD current = 0;
		if (!GetNamedPipeClientSessionId(reinterpret_cast<HANDLE>(socket->socketDescriptor()), &session) ||
		    !ProcessIdToSessionId(GetCurrentProcessId(), &current) || session != current) {
			socket->abort();
			socket->deleteLater();
			continue;
		}
		socket->setReadBufferSize(65536); // "add" names every chosen scene by UUID.
		QObject::connect(socket, &QLocalSocket::disconnected, socket, &QObject::deleteLater);
		QTimer::singleShot(4000, socket, &QLocalSocket::abort);
		auto handle = [socket] {
			if (socket->property("done").toBool() || !socket->canReadLine()) return;
			socket->setProperty("done", true);
			auto request = QJsonDocument::fromJson(socket->readLine()).object();
			auto response = QJsonDocument(setup(request)).toJson(QJsonDocument::Compact);
			socket->write(response + '\n');
			socket->disconnectFromServer();
		};
		QObject::connect(socket, &QLocalSocket::readyRead, socket, handle);
		handle();
	}
}

void closeServer()
{
	delete server;
	server = nullptr;
}

void frontend(obs_frontend_event event, void *)
{
	if (event == OBS_FRONTEND_EVENT_EXIT || event == OBS_FRONTEND_EVENT_SCRIPTING_SHUTDOWN) closeServer();
	if (event != OBS_FRONTEND_EVENT_FINISHED_LOADING || server) return;
	server = new QLocalServer();
	server->setSocketOptions(QLocalServer::UserAccessOption);
	QObject::connect(server, &QLocalServer::newConnection, server, acceptSetup);
	if (!server->listen(QStringLiteral("Elitesand-Vocal-Setup-v1-%1").arg(GetCurrentProcessId()))) {
		obs_log(LOG_WARNING, "local scene setup unavailable");
		closeServer();
	}
}
} // namespace

void es_setup_start()
{
	obs_frontend_add_event_callback(frontend, nullptr);
}

void es_setup_stop()
{
	obs_frontend_remove_event_callback(frontend, nullptr);
	closeServer();
}
