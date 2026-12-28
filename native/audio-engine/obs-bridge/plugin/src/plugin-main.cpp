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

#include <obs-module.h>
#include <plugin-support.h>

#ifdef _WIN32
void es_register_backing_filter();
void es_setup_start();
void es_setup_stop();
#endif

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE(PLUGIN_NAME, "en-US")

extern "C" void es_register_vocal_bridge_source(void);
extern "C" void es_vocal_bridge_unload(void);

MODULE_EXPORT const char *obs_module_description(void)
{
	return "Receives the processed vocal from the Elitesand vocal engine and falls back to the original microphone automatically.";
}

bool obs_module_load(void)
{
	es_register_vocal_bridge_source();
#ifdef _WIN32
	es_register_backing_filter();
	es_setup_start();
#endif
	obs_log(LOG_INFO, "plugin loaded (version %s)", PLUGIN_VERSION);
	return true;
}

void obs_module_unload(void)
{
#ifdef _WIN32
	es_setup_stop();
#endif
	es_vocal_bridge_unload();
	obs_log(LOG_INFO, "plugin unloaded");
}
