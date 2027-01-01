'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { types } = require('node:util');
const { isPanelUrl } = require('./ai-storage-ipc');
const { createObsInstaller, hasObsKit } = require('./obs-plugin-installer');

// Preserve the native v1 protocol, but the panel cannot choose the executable,
// command envelope (v/id/cmd), settings file, IPC channel or program output.
const fields = new Map(Object.entries({
  obs_guide: [], reveal_obs_plugin: [], install_obs_plugin: [], obs_target: [],
  check_obs_scene: [], restore_obs_scene: ['target','allowLive'],
  list_obs_scenes: [], add_obs_scenes: ['target','scenes','allowLive'],
  setup_obs_scene: ['target','input','backup','exclusive','allowLive','createMic'],
  open: [], shutdown: [], list_devices: [], start: [], stop: [],
  select_devices: ['input', 'inputChannel', 'output'], confirm_unmute: ['generation'],
  mute: ['muted'], bridge_arm: [], bridge_disarm: [], bridge_status: [],
  status: [], health: [], meters: [], get_fx: [], get_chain: [], list_presets: [],
  apply_preset: ['preset', 'presetId'], set_effect: ['index', 'params'],
  set_effect_enabled: ['index', 'enabled'], set_bypass: ['target', 'bypass'],
  set_input_gain: ['db'], select_monitor: ['output', 'lowLatency'],
  start_preview: ['output','retain'], stop_preview: [], stop_preview_input: [], clear_preview: [],
  replay_preview: ['output','preset','gain','loop'],
  update_preview: ['preset','gain','loop'],
  start_monitor: [], stop_monitor: [], set_monitor_mix: ['dry', 'processed', 'wet'],
  select_exclusive: ['output', 'dry'], exclusive_gain: ['dry'], exclusive_music: ['pcm'],
  set_tune: ['mode', 'harmony', 'focus'], tune_melody: ['melody', 'runs', 'first', 'last'],
  tune_clock: ['melody', 'position', 'rate', 'key', 'playing', 'majorPc'],
}));

const musicBytes = 480 * 2 * 2; // 10 ms, 48 kHz stereo s16le
const maxMusicPackets = 8;
const maxClocks = 4;            // unanswered tune_clock updates
const maxMelodyValues = 900 * 3; // [start, length, cents] runs in one message
const sharedMonitorCommands = new Set(['select_monitor', 'start_monitor', 'stop_monitor', 'set_monitor_mix']);

function wasapiId(id) {
  return typeof id === 'string' && /^wasapi:[^\0\r\n]+$/.test(id);
}

function cableName(device) {
  // The capture end of VB-CABLE is named Output, the render end Input / In 16ch.
  const match = device.name?.match(/\b(CABLE(?:-[A-Z])?)\s+(?:Out(?:put)?|In(?:put)?)(?:\s+\d+ch)?\s*\((?:\d+-\s*)?VB-Audio/i);
  return match?.[1].toUpperCase();
}

// Shared monitoring may intentionally route between different virtual cables.
// Match the complete native endpoint labels, including the driver instance.
function sharedCableKey(device, direction) {
  const m = device?.name?.trim().match(/^(CABLE(?:-[A-Z])?)\s+(Out(?:put)?|In(?:put)?)(?:\s+\d+ch)?\s*\(((?:\d+-\s*)?VB-Audio\b[^()]*)\)$/i);
  if (!m || !m[2].toLowerCase().startsWith(direction)) return '';
  return (m[1] + ':' + m[3]).toLowerCase();
}

const deviceReasons = new Set(['device_scan','input_open','output_open','bridge_busy','exclusive_unavailable']);
function fail(code, message = code, deviceReason) {
  const error = { code, message };
  if (code === 'device_error' && deviceReasons.has(deviceReason)) error.deviceReason = deviceReason;
  return { ok: false, error };
}

function validArgs(cmd, args) {
  const allowed = fields.get(cmd);
  if (!allowed || !args || typeof args !== 'object' || Array.isArray(args)
      || Object.keys(args).some(key => !allowed.includes(key))) return false;
  if (['allowLive','createMic'].some(key => Object.hasOwn(args,key) && typeof args[key] !== 'boolean')) return false;
  if (cmd === 'select_devices' && (typeof args.input !== 'string' || !args.input)) return false;
  if (cmd === 'select_monitor' && (typeof args.output !== 'string' || args.output.startsWith('obs-bridge:'))) return false;
  if (cmd === 'start_preview' && Object.hasOwn(args,'retain') &&
      (args.retain !== true || Object.hasOwn(args,'output'))) return false;
  if (cmd === 'replay_preview' || cmd === 'update_preview') {
    const loop = Object.hasOwn(args,'loop'), gain = Object.hasOwn(args,'gain'), preset = Object.hasOwn(args,'preset');
    // A loop-only update preserves the current sound. A new render always
    // supplies a gain (0 without a preset selects the dry take).
    if (cmd === 'update_preview' && !gain && (!loop || preset)) return false;
    if (loop && typeof args.loop !== 'boolean') return false;
    if (gain && (!Number.isFinite(args.gain) || args.gain < -24 || args.gain > 12)) return false;
    if (preset && (!Array.isArray(args.preset?.chain) ||
        !args.preset.chain.length || args.preset.chain.length > 12)) return false;
  }
  if ((cmd === 'start_preview' || cmd === 'replay_preview') && Object.hasOwn(args,'output') &&
      (typeof args.output !== 'string' || !args.output || args.output.startsWith('obs-bridge:'))) return false;
  if (cmd === 'select_exclusive' && !wasapiId(args.output)) return false;
  if ((cmd === 'select_exclusive' || cmd === 'exclusive_gain') &&
      (!Number.isFinite(args.dry) || args.dry < 0 || args.dry > 1)) return false;
  if (cmd === 'exclusive_music') {
    const { pcm } = args;
    return (types.isArrayBuffer(pcm) || (types.isUint8Array(pcm) && types.isArrayBuffer(pcm.buffer))) &&
      pcm.byteLength === musicBytes;
  }
  if (cmd === 'set_tune') return ['off', 'light', 'heavy'].includes(args.mode) &&
    (!Object.hasOwn(args,'harmony') || ['off', 'upper', 'lower'].includes(args.harmony)) &&
    (!Object.hasOwn(args,'focus') || typeof args.focus === 'boolean');
  if (cmd === 'tune_melody') {
    const { melody, runs, first, last } = args;
    return Number.isInteger(melody) && melody >= 1 && melody <= 0xffffffff &&
      typeof first === 'boolean' && typeof last === 'boolean' &&
      Array.isArray(runs) && runs.length <= maxMelodyValues && runs.length % 3 === 0 &&
      Array.from(runs).every(n => Number.isInteger(n) && n >= 0 && n <= 360000);
  }
  if (cmd === 'tune_clock') {
    const within = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
    return Number.isInteger(args.melody) && within(args.melody, 0, 0xffffffff) &&
      within(args.position, -360000, 360000) && within(args.rate, .25, 4) && within(args.key, -24, 24) &&
      typeof args.playing === 'boolean' &&
      (!Object.hasOwn(args,'majorPc') || (Number.isInteger(args.majorPc) && within(args.majorPc, -1, 11)));
  }
  if (cmd === 'set_bypass' && args.target !== 'chain') return false;
  if (cmd === 'set_effect' || cmd === 'set_effect_enabled') {
    if (!Number.isInteger(args.index) || args.index < 0 || args.index >= 12) return false;
  }
  if (cmd === 'confirm_unmute' && (!Number.isSafeInteger(args.generation) || args.generation < 0)) return false;
  try {
    // Use exactly the JSON data model accepted by the engine. Reject cyclic
    // objects, non-finite numbers and oversized presets before opening a pipe.
    return Buffer.byteLength(JSON.stringify(args, (_key, v) => {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new TypeError();
      return v;
    })) <= 64 * 1024;
  } catch {
    return false;
  }
}

function createVocalHost({
  shellRoot, resourcesPath, packagedResourceIntegrity, platform = process.platform, channel = 'main', exists = fs.existsSync,
  now = () => performance.now(),
  reveal = file => require('electron').shell.showItemInFolder(file),
  makeSetup = require('./obs-scene-setup').createObsSetup,
  makeInstaller = createObsInstaller,
  createClient = (options) => {
    // Lazy: the Mac build and installations without the optional component
    // can still open the main panel.
    const { VocalEngineClient } = require('../native/audio-engine/client/vocal-engine-client');
    return new VocalEngineClient(options);
  },
}) {
  const engineDir = resourcesPath
    ? path.join(resourcesPath, 'tools', 'vocal')
    : path.join(shellRoot, 'native', 'audio-engine', 'bin');
  const enginePath = path.join(engineDir, 'elitesand-vocal-engine.exe');
  const kit = resourcesPath ? path.join(engineDir,'obs')
    : path.join(shellRoot,'native','audio-engine','obs-bridge','windows','out');
  const installer = path.join(kit,'install-plugin.cmd');
  const obs = makeInstaller(kit);
  const setup = makeSetup(channel);
  // Incremental updates replace their payload, not optional files omitted
  // by a later release. In a packaged app, the startup-verified manifest
  // decides what this release actually bundles. Development stays file-based.
  const bundled = file => (!resourcesPath ||
    Object.hasOwn(packagedResourceIntegrity?.files || {}, path.relative(resourcesPath,file).split(path.sep).join('/'))) && exists(file);
  const hasInstaller = () => platform === 'win32' && hasObsKit(kit, bundled);
  let client = null;
  let generation = 0;
  let pending = 0;
  let queue = Promise.resolve();
  let devices = null, input = null, activeInput = null, exclusive = null;
  let clocks = 0;

  async function releaseClient() {
    const old = client;
    client = devices = input = activeInput = exclusive = null;
    await old?.close();
  }

  // Audio does not take a slot in the serial control queue. Bound both bursts
  // and outstanding writes so a stalled child cannot hold stop behind its PCM.
  async function sendMusic(pcm) {
    const stream = exclusive;
    if (!client?.ready || !stream?.running || stream.epoch !== generation)
      return fail('not_running', '獨佔監聽尚未啟動或已中斷。');
    const t = now();
    // Normally 100 packets/s. Allow slight clock skew and scheduler jitter.
    stream.credit = Math.min(maxMusicPackets, stream.credit + (t - stream.last) / 9);
    stream.last = t;
    if (stream.credit < 1 || stream.pending >= maxMusicPackets || client.child?.stdin?.writableNeedDrain)
      return fail('busy', '伴奏緩衝已滿。');
    stream.credit--;
    stream.pending++;
    try {
      const result = await client.request('exclusive_music', { pcm: Buffer.from(pcm).toString('base64') });
      if (exclusive !== stream || generation !== stream.epoch) return fail('cancelled');
      return { ok: true, result };
    } catch (e) {
      if (exclusive !== stream || generation !== stream.epoch) return fail('cancelled');
      return fail(e.code || 'engine_error', '伴奏傳送中斷，請重新開啟監聽。');
    } finally {
      stream.pending--;
    }
  }

  // The song position is only true at the moment it was read. Like the backing
  // audio, it must not wait behind a slow control command. The panel keeps one
  // update in flight and sends the latest state next; this is only a ceiling.
  async function sendClock(args) {
    const instance = client, epoch = generation;
    if (!instance?.ready) return fail('not_running', '人聲引擎尚未啟動或已中斷');
    if (clocks >= maxClocks || instance.child?.stdin?.writableNeedDrain) return fail('busy', '引擎忙碌中');
    clocks++;
    try {
      const result = await instance.request('tune_clock', args);
      return epoch === generation ? { ok: true, result } : fail('cancelled');
    } catch (e) {
      return epoch === generation ? fail(e.code || 'engine_error', e.message) : fail('cancelled');
    } finally {
      clocks--;
    }
  }

  async function launch(args) {
    // No unattended restart: a new engine must not re-open the microphone
    // until the user asks, even if the previous engine was on air.
    const instance = createClient({ enginePath, args: ['--settings', 'none', ...args], maxRestarts: 0 });
    try {
      await instance.start();
      return instance;
    } catch (err) {
      // spawn errors don't emit 'exit' if Windows never assigned a PID.
      if (instance.child?.pid) await instance.close();
      throw err;
    }
  }

  async function execute(cmd, args) {
    if (cmd === 'obs_guide') {
      const installer = hasInstaller();
      const pluginState = installer ? await obs.state().catch(()=>'unavailable') : 'missing';
      return {ok:true, result:{channel,installer,pluginState}};
    }
    if (cmd === 'reveal_obs_plugin') {
      if (!hasInstaller()) return fail('plugin_missing','找不到 Windows 版聲嶼人聲外掛安裝檔。');
      reveal(installer);
      return {ok:true,result:{}};
    }
    if (cmd === 'open') {
      if (platform !== 'win32') return fail('unsupported', '目前僅支援 Windows 桌面版');
      if (!bundled(enginePath)) return fail('engine_missing', '找不到人聲引擎');
      if (!client?.ready) {
        devices = input = activeInput = exclusive = null;
        const instance = await launch(['--output', 'obs-bridge', '--bridge-channel', channel, '--bridge-stereo']);
        client = instance;
        instance.on?.('fault', () => {
          if (client === instance && exclusive) void invoke('shutdown');
        });
      }
      return { ok: true, result: { channel } };
    }
    if (cmd === 'shutdown' || (exclusive && cmd === 'stop')) {
      await releaseClient();
      return { ok: true, result: {} };
    }
    if (!client?.ready) return fail('not_running', '人聲引擎尚未啟動或已中斷');
    if (exclusive && (cmd === 'select_devices' || cmd === 'select_exclusive' ||
        sharedMonitorCommands.has(cmd) || (cmd === 'start' && exclusive.running)))
      return fail('invalid_state', '請先關閉獨佔監聽。');
    if (cmd === 'exclusive_gain' && !exclusive?.running)
      return fail('invalid_state', '請先開啟獨佔監聽。');
    if (cmd === 'select_monitor') {
      const cable = sharedCableKey(activeInput, 'out');
      if (cable && cable === sharedCableKey(devices?.outputs?.find(d => d.id === args.output), 'in'))
        return fail('bad_request', '輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。');
    }
    if ((cmd === 'start_preview' || cmd === 'replay_preview') && args.output) {
      // A standalone take may use only a known render endpoint. An active
      // monitor always owns playback, especially in exclusive mode.
      const output = devices?.outputs?.find(d => d.id === args.output);
      if (exclusive || !activeInput || !output || activeInput.id === output.id)
        return fail('bad_request', '請重新選擇試聽輸出裝置。');
      const cable = cableName(activeInput);
      if (cable && cable === cableName(output))
        return fail('bad_request', '試聽輸出和麥克風不能使用同一條虛擬線路。');
    }
    if (cmd === 'list_devices') devices = input = null;
    if (cmd === 'select_devices') {
      input = null;
      args = { ...args, output: 'obs-bridge:' + channel };
    }
    if (cmd === 'select_exclusive') {
      const output = devices?.outputs?.find(d => d.id === args.output);
      if (!wasapiId(input?.id) || !output || input.id === output.id)
        return fail('bad_request', '請重新整理並選擇麥克風與耳機。');
      const cable = cableName(input);
      if (cable && cable === cableName(output))
        return fail('bad_request', '輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。');
    }
    const epoch = generation;
    const result = await client.request(cmd, args);
    if (cmd === 'stop') activeInput = null;
    if (cmd === 'select_devices') input = devices?.inputs?.find(d => d.id === args.input);
    if (cmd === 'select_exclusive') {
      exclusive = { epoch, running: false, pending: 0, credit: maxMusicPackets, last: now() };
    }
    if (cmd === 'start') {
      activeInput = input;
      input = null; // Another exclusive start requires a new explicit selection.
      if (exclusive) {
        if (result.state !== 'running' || result.gate?.fault) {
          await releaseClient();
          return fail('device_error', '無法啟動獨佔監聽。', 'exclusive_unavailable');
        }
        exclusive.running = true;
      }
    }
    if (cmd === 'list_devices') {
      // BridgeBackend intentionally lists only its virtual program output.
      // Query the existing device backend once, without opening any streams.
      let probe;
      try {
        probe = await launch(['--output', 'device', '--no-monitor']);
        const { outputs } = await probe.request('list_devices');
        devices = { inputs: result.inputs, outputs };
        return { ok: true, result: { ...result, outputs } };
      } catch (e) {
        // Only the separate output probe failed. The live program's request
        // above is intentionally outside this catch, even for the same code.
        if (['hello_timeout','protocol_mismatch','engine_exited','not_running','timeout'].includes(e?.code))
          return fail('device_probe_unavailable','無法列出輸出裝置。請稍後按「重新掃描」；若仍失敗，請檢查混音元件。');
        throw e;
      } finally {
        await probe?.close();
      }
    }
    return { ok: true, result };
  }

  // Serialise start/stop with parameter writes. Discard stale requests on
  // navigation, renderer loss, or explicit shutdown before opening a new mic.
  function invoke(cmd, args = {}) {
    if (!validArgs(cmd, args)) return Promise.resolve(fail('bad_request', '無效的人聲引擎指令'));
    // Installing must not hold the engine's stop/mute queue while PowerShell runs.
    if (cmd === 'list_obs_scenes' || cmd === 'add_obs_scenes') {
      if (platform !== 'win32') return Promise.resolve(fail('unsupported'));
      if (cmd === 'list_obs_scenes') return setup({kind:'scenes'}).then(result => ({ok:true,result}));
      const {target,scenes,allowLive} = args;
      if (typeof target !== 'string' || !target || target.length > 4096 || !Array.isArray(scenes) || !scenes.length ||
          scenes.length > 200 || new Set(scenes).size !== scenes.length || !scenes.every(id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id)))
        return Promise.resolve(fail('bad_request','請重新選擇要加入的場景。'));
      return setup({kind:'add',target,scenes:[...scenes],allowLive}).then(result => ({ok:true,result}));
    }
    if (cmd === 'check_obs_scene' || cmd === 'restore_obs_scene') {
      if (platform !== 'win32') return Promise.resolve(fail('unsupported'));
      const restore = cmd === 'restore_obs_scene';
      if (restore && (typeof args.target !== 'string' || !args.target || args.target.length > 4096))
        return Promise.resolve(fail('bad_request','請重新讀取要還原的場景。'));
      return setup(restore ? {kind:'restore',target:args.target,allowLive:args.allowLive} : {kind:'check'}).then(result => ({ok:true,result}));
    }
    if (cmd === 'obs_target' || cmd === 'setup_obs_scene') {
      if (platform !== 'win32') return Promise.resolve(fail('unsupported'));
      const write = cmd === 'setup_obs_scene';
      if (write) {
        const known = id => wasapiId(id) && devices?.inputs?.some(d => d.id === id);
        if (typeof args.target !== 'string' || !args.target || typeof args.exclusive !== 'boolean' ||
            !known(args.input) || !(known(args.backup) || (args.exclusive && args.backup === '')) ||
            args.exclusive !== (args.input !== args.backup) ||
            (activeInput && (args.input !== activeInput.id || args.exclusive !== !!exclusive?.running)))
          return Promise.resolve(fail('bad_request','請確認監聽模式，重新選擇麥克風與備援。'));
      }
      return setup(write ? args : undefined).then(result => ({ok:true,result}));
    }
    if (cmd === 'install_obs_plugin') {
      if (!hasInstaller()) return Promise.resolve(fail('plugin_missing', '此版本未附 OBS 外掛安裝檔。'));
      return obs.install().then(pluginState => ({ok:true,result:{pluginState}}));
    }
    if (cmd === 'exclusive_music') return sendMusic(args.pcm);
    if (cmd === 'tune_clock') return sendClock(args);
    if (cmd === 'stop' && exclusive) cmd = 'shutdown';
    if (cmd === 'shutdown') generation++;
    else if (pending >= 32) return Promise.resolve(fail('busy', '引擎忙碌中'));
    const epoch = generation;
    pending++;
    queue = queue.then(async () => {
      try {
        if (epoch !== generation && cmd !== 'shutdown') return fail('cancelled');
        const reply = await execute(cmd, args);
        if (epoch !== generation && cmd !== 'shutdown') return fail('cancelled');
        return reply;
      } catch (e) {
        // A timed-out setup may have reached the child. Never let another
        // ordinary start reuse the child's exclusive configuration.
        if (cmd === 'select_exclusive' || (cmd === 'start' && exclusive))
          await releaseClient().catch(() => {});
        // A list failure identifies the operation even on an older engine.
        // Never infer the endpoint of a failed start from the diagnostic text.
        const reason = cmd === 'list_devices' ? 'device_scan' : cmd === 'start' ? e.deviceReason : undefined;
        if (e.code === 'device_error' && (cmd === 'start' || cmd === 'list_devices'))
          return fail(e.code, cmd === 'start' ? '無法啟動音訊裝置。' : '無法列出音訊裝置。', reason);
        return fail(e.code || 'engine_error', e.message);
      } finally {
        pending--;
      }
    });
    return queue;
  }

  return {
    invoke,
    close: () => invoke('shutdown'),
    active: () => !!client || pending > 0,
  };
}

function registerVocalIpc({ ipcMain, window, host, port, canAccess }) {
  ipcMain.handle('elitesand:vocal', (event, cmd, args) => {
    if (!canAccess() || window.isDestroyed?.() || event?.sender !== window.webContents ||
        !event.senderFrame || event.senderFrame !== window.webContents.mainFrame ||
        !isPanelUrl(event.senderFrame.url, port)) return fail('forbidden');
    return host.invoke(cmd, args);
  });
  const stop = () => { if (host.active()) void host.close(); };
  window.webContents.on('render-process-gone', stop);
  window.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) stop();
  });
  window.on('closed', stop);
}

module.exports = { createVocalHost, registerVocalIpc };
